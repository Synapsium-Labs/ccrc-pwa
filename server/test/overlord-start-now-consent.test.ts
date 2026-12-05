// Start now records the consent (Overlord auto-start PR 4, plan `docs/superpowers/plans/2026-12-05-overlord-auto-start-pr4.md` Task 4;
// D-9292, D-9429, review 5078 F10). The designate door over a real `CoordStore` on a fixture coord db, a fake gate, a fake body and a
// fake authority journal. A body that carries `lanes` appends one `authority-consent` `on` record AFTER the body is made (never
// before, never on the `fleetFailed` arm, never on a refusal), through the consent door's own verdict and the consent store's one
// writer; a body with no `lanes` records nothing. A refused consent write leaves the pending row and the body standing.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerOverlordRoutes, type OverlordBody, type OverlordRouteDeps } from '../src/coord/overlordRoutes.js';
import { DESIGNATE_LANES } from '../src/coord/overlordDesignation.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend, AuthorityAppendError } from '../src/coord/overlordAuthorityJournal.js';
import type { OverlordAuthorityMove } from '../src/coord/overlordAuthority.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { refuseRoute } from '../src/refuse.js';
import { DESIGNATE_CCD_WORDS } from '../../shared/overlord-designation.js';
import { fakeTime } from './fakeTime.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const GEN = '11111111-2222-3333-4444-555555555555';
const PAYLOAD = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } };
const LANES = ['anchor-slot', 'continuity'];
const ANSWER = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
} as const;
const HEALTHY = Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay'].map((id) => [id, limit()]).concat([['lane-off', limit({ disabled: true })]]));

let template = '';
const opened: DatabaseSync[] = [];
const apps: FastifyInstance[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-start-now-consent-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } }
});
afterAll(() => removeTmpFixtures());

interface Journal extends AuthorityAppender { seen: OverlordAuthorityMove[]; refuseConsent: AuthorityAppendError | null }
function journalOf(): Journal {
  const j: Journal = {
    seen: [], refuseConsent: null,
    appendInTx(_db, entry): AuthorityAppend {
      j.seen.push(entry);
      if (entry.kind === 'authority-consent' && j.refuseConsent !== null) return { ok: false, error: j.refuseConsent, detail: `refused: ${j.refuseConsent}` };
      return { ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend;
    },
  };
  return j;
}

interface Rig {
  app: FastifyInstance; db: DatabaseSync; coord: CoordStore; journal: Journal; log: string[];
  body: { createFails: boolean }; order: string[]; gate: { mode: 'pass' | 'auth-off' };
}
async function rig(): Promise<Rig> {
  const dir = path.join(mkTmp('ccrc-start-now-consent-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const coord = new CoordStore(db);
  for (const lane of DESIGNATE_LANES) coord.setLaneArm(lane, 'live', 1);
  const journal = journalOf();
  const log: string[] = []; const order: string[] = [];
  const control = { createFails: false };
  const gateState = { mode: 'pass' as 'pass' | 'auth-off' };
  const gate = ((_req, reply) => {
    if (gateState.mode !== 'pass') { void refuseRoute(reply, gateState.mode); return { pass: false }; }
    return { pass: true, actor: gateActorOf('device-a', 'abcdef0123456789'), sessionIdHash: 'abcdef0123456789' };
  }) as AccountGate;
  // The order the writers ran in: a consent record is seen by the journal, the body's create by this log.
  const realAppend = journal.appendInTx.bind(journal);
  journal.appendInTx = (d, entry) => { order.push(entry.kind); return realAppend(d, entry); };
  const body: OverlordBody = {
    ensureProject: async () => { log.push('ensureProject'); return { ok: true }; },
    create: async (_slug, id) => {
      log.push('create'); order.push('create');
      return control.createFails ? { ok: false, created: 'no', detail: 'the fleet refused the create' } as never : { ok: true, generation: GEN, id } as never;
    },
    writeSet: async () => { log.push('writeSet'); return { ok: true }; },
    writeClass: async () => { log.push('writeClass'); return { ok: true }; },
    clearProfile: async () => { log.push('clearProfile'); return { ok: true }; },
    poolAnswer: async () => { log.push('poolAnswer'); return ANSWER; },
    keepAwake: async (_id, state) => { log.push(`keepAwake-${state}`); return { ok: true, foreign: [] }; },
    ensure: async () => { log.push('ensure'); return { ok: true }; },
    stop: async () => { log.push('stop'); return { ok: true, absent: false }; },
  };
  const time = fakeTime();
  const app = Fastify({ logger: false });
  registerOverlordRoutes(app, {
    gate, identity: attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }),
    serial: (fn) => fn(), coord, journal, body, host: { deliver: async () => ({ kind: 'sent' }) } as unknown as OverlordRouteDeps['host'],
    clock: time.ports.clock, entropy: time.ports.entropy, dec: () => null,
    facts: {
      ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed', roster: () => ROSTER,
      limits: async () => HEALTHY, shares: async () => ({ kind: 'absent' }), authority: () => ({ kind: 'coherent' }),
    },
  });
  await app.ready();
  apps.push(app);
  return { app, db, coord, journal, log, body: control, order, gate: gateState };
}

const post = (r: Rig, payload: unknown) => r.app.inject({ method: 'POST', url: '/api/overlord/designate', payload: payload as object });
const consentRow = (r: Rig): Record<string, unknown> | undefined => r.db.prepare('SELECT * FROM overlord_consent').get() as Record<string, unknown> | undefined;
const consentMoves = (r: Rig) => r.journal.seen.filter((m) => m.kind === 'authority-consent');
const desRow = (r: Rig): Record<string, unknown> | undefined => r.db.prepare('SELECT * FROM overlord_designation').get() as Record<string, unknown> | undefined;

describe('a start whose body carries lanes records the consent after the body (D-9292, F10)', () => {
  it('appends one authority-consent on record with the form\'s class, set and lanes, and the consent reads on', async () => {
    const r = await rig();
    const res = await post(r, { ...PAYLOAD, lanes: LANES });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, state: 'pending', consent: { recorded: true } });
    expect(consentMoves(r)).toEqual([expect.objectContaining({
      kind: 'authority-consent', state: 'on', modelClass: 'opus', accountSet: PAYLOAD.accountPools, lanes: LANES,
    })]);
    expect(consentRow(r)).toMatchObject({ state: 'on', model: 'opus', lanes: JSON.stringify(LANES), actorKind: 'operator' });
    expect(r.coord.consentRead()).toMatchObject({ word: 'on', values: { model: 'opus', accountPools: PAYLOAD.accountPools, lanes: LANES } });
  });

  it('records after the pending designation and after the body is made, never before', async () => {
    const r = await rig();
    await post(r, { ...PAYLOAD, lanes: LANES });
    const at = (k: string): number => r.order.indexOf(k);
    expect(at('create')).toBeGreaterThan(-1);
    expect(at('authority-account-set')).toBeLessThan(at('create'));
    expect(at('authority-consent')).toBeGreaterThan(at('create'));
  });

  it('an empty lanes list records the consent with no lane; the record has a fresh key each time', async () => {
    const r = await rig();
    expect((await post(r, { ...PAYLOAD, lanes: [] })).json()).toMatchObject({ consent: { recorded: true } });
    expect(consentMoves(r)).toEqual([expect.objectContaining({ lanes: [] })]);
    expect(consentRow(r)).toMatchObject({ lanes: '[]' });
  });

  it('the record\'s class and set are the form\'s even over a consent already on with other values', async () => {
    const r = await rig();
    r.db.prepare("INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, actor, actorKind, actorIssuer, actorStrength, updatedAt) "
      + "VALUES (1, 'on', 'op-seed', 'fable', '{\"pools\":[\"pool-z\"],\"untagged\":false}', '[]', 'device:device-a', 'operator', 'account-gate', 'operator', 1)").run();
    await post(r, { model: 'opus', accountPools: PAYLOAD.accountPools, lanes: ['continuity'] });
    expect(consentRow(r)).toMatchObject({ state: 'on', model: 'opus', lanes: JSON.stringify(['continuity']) });
    expect(consentRow(r)?.['opKey']).not.toBe('op-seed');
  });

  it('a start by hand over a consent the operator switched off turns it on again with a fresh key (C83, C84: "it records the consent too")', async () => {
    const r = await rig();
    r.db.prepare("INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, actor, actorKind, actorIssuer, actorStrength, updatedAt) "
      + "VALUES (1, 'off', 'op-off', 'opus', '{\"pools\":[\"pool-a\"],\"untagged\":false}', '[]', 'device:device-a', 'operator', 'account-gate', 'operator', 1)").run();
    expect(r.coord.consentRead()).toMatchObject({ word: 'off' });
    expect((await post(r, { ...PAYLOAD, lanes: [] })).json()).toMatchObject({ consent: { recorded: true } });
    expect(r.coord.consentRead()).toMatchObject({ word: 'on', values: { model: PAYLOAD.model, accountPools: PAYLOAD.accountPools, lanes: [] } });
    expect(consentRow(r)?.['opKey']).not.toBe('op-off');
    expect(consentMoves(r)).toEqual([expect.objectContaining({ state: 'on', lanes: [] })]);
  });
});

describe('a start that records nothing', () => {
  it('a body with no lanes records no consent and answers no consent key', async () => {
    const r = await rig();
    const res = await post(r, PAYLOAD);
    expect(res.statusCode).toBe(200);
    expect('consent' in (res.json() as object)).toBe(false);
    expect(consentMoves(r)).toEqual([]);
    expect(consentRow(r)).toBeUndefined();
  });

  it('the fleetFailed arm records none: the pending row stands, the create failed, no consent record or row', async () => {
    const r = await rig();
    r.body.createFails = true;
    const res = await post(r, { ...PAYLOAD, lanes: LANES });
    expect(res.json()).toMatchObject({ ok: false, error: 'fleetFailed' });
    expect(consentMoves(r)).toEqual([]);
    expect(consentRow(r)).toBeUndefined();
    expect(r.order).not.toContain('authority-consent');
  });

  it('a refused designate records none: a bad body, a gate refusal and a refusal of the verdict', async () => {
    const r = await rig();
    expect((await post(r, { ...PAYLOAD, lanes: ['continuity', 'anchor-slot'] })).statusCode).toBe(400);
    r.gate.mode = 'auth-off';
    expect((await post(r, { ...PAYLOAD, lanes: LANES })).statusCode).toBeGreaterThanOrEqual(400);
    r.gate.mode = 'pass';
    for (const lane of DESIGNATE_LANES) r.coord.setLaneArm(lane, 'shadow', 2);
    const res = await post(r, { ...PAYLOAD, lanes: LANES });
    expect(res.json()).toMatchObject({ ok: false, error: 'overlord-lanes-unarmed' });
    expect(consentMoves(r)).toEqual([]);
    expect(consentRow(r)).toBeUndefined();
    expect(desRow(r)).toBeUndefined();
  });

  it('a start over a standing designation (overlord-exists) records none', async () => {
    const r = await rig();
    expect((await post(r, PAYLOAD)).statusCode).toBe(200);
    const again = await post(r, { ...PAYLOAD, lanes: LANES });
    expect(again.json()).toMatchObject({ ok: false, error: 'overlord-exists' });
    expect(consentMoves(r)).toEqual([]);
  });
});

describe('a refused consent write leaves the start standing (F10)', () => {
  it('the second append failing answers consent recorded false with the word and detail, the pending row and the body standing', async () => {
    const r = await rig();
    r.journal.refuseConsent = 'journal-append';
    const res = await post(r, { ...PAYLOAD, lanes: LANES });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true, state: 'pending', consent: { recorded: false, word: 'journal-unreadable', detail: expect.stringContaining('journal-append') },
    });
    expect(desRow(r)).toMatchObject({ pendingKind: 'designate' });
    expect(r.log).toContain('create');
    expect(consentRow(r)).toBeUndefined();
    expect(r.coord.consentRead()).toMatchObject({ word: 'unconfirmed', why: 'never' });
  });

  it('a recorded consent answers exactly recorded true', async () => {
    const r = await rig();
    expect((await post(r, { ...PAYLOAD, lanes: LANES })).json().consent).toEqual({ recorded: true });
  });
});
