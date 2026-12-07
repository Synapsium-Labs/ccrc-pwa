// Overlord W2r PR 3, Task 8 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C93, C95): the research
// ask door, `POST /api/overlord/research` of `coord/overlordResearchRoutes.ts`, in shadow, through the REAL gate runner over a real
// fixture `coord.db` (as `overlord-name-pool-doors.test.ts` stands it up), the REAL read runner and a real `OperatorModelStore` on a
// fixture file. Every call that passes the gate and the shape is answered `research-shadow` with an id, and nothing leaves: the
// door holds no fetcher, so the test only reads what was recorded. Fixture names only.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { createHash } from 'node:crypto';
import path from 'node:path';
import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import net from 'node:net';
import tls from 'node:tls';
import { syncBuiltinESMExports } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { fingerprintGeneration, fingerprintRow, SecretMasker, SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { issueActKey } from '../src/continuity/actKeyStore.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { openCoordDb } from '../src/coord/db.js';
import * as gateModule from '../src/coord/overlordGateRun.js';
import type { OverlordGateDeps } from '../src/coord/overlordGateRun.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from '../src/coord/overlordGateStore.js';
import { registerOverlordResearchRoutes } from '../src/coord/overlordResearchRoutes.js';
import { runOverlordRead } from '../src/coord/overlordRead.js';
import type { ShadowAskFacts } from '../src/coord/researchAsk.js';
import type { QuestionFacts } from '../src/coord/researchQuestion.js';
import * as fetchTarget from '../src/coord/researchFetchTarget.js';
import { buildServer } from '../src/server.js';
import type { FleetWatcher } from '../src/watch.js';
import { testDeps } from './helpers.js';
import { CoordStore } from '../src/coord/store.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import type { FleetSession, ProjectRepoWire } from '../../shared/api.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, OP_KEY_HEADER, WITNESS_KEY_HEADER } from '../../shared/continuity-door.js';
import { OVERLORD_RESEARCH_LANE } from '../../shared/lane-arm.js';
import { EGRESS_THROTTLE } from '../../shared/research.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { KEY_ID, PRIVATE, QUESTION, QUESTION_FACTS, SECRET } from './researchCases.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const TOKEN = 'a'.repeat(64);
const BODY = 'lane-a-overlord';
const OTHER = 'lane-b-project-a';
const INC = 'inc-1';
const DESIGNATED: DesignationRead = {
  kind: 'designated', sessionId: BODY, term: 1,
  row: { bound: { sessionId: BODY, generation: INC }, pending: null, term: 1, designatedTerm: 1 },
} as unknown as DesignationRead;
const issuer = (): PrivacyIssuer => {
  let last = 0;
  return { kind: 'ready', issue: (high) => { last = Math.max(high ?? 0, last) + 1; return { ok: true, id: last }; } };
};

let s: CoordStore;
let seq = 0;
beforeAll(() => { s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-research-door-'), '.ccrc', 'coord.db'))); });
afterAll(removeTmpFixtures);
const apps: FastifyInstance[] = [];
const dbs: DatabaseSync[] = [];
const maskers: SecretMasker[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(apps.splice(0).map((a) => a.close()));
  for (const masker of maskers.splice(0)) masker.close();
  for (const db of dbs.splice(0)) if (db.isOpen) db.close();
  s.db.exec('DELETE FROM overlord_fence_refusals');
  s.setLaneArm(OVERLORD_RESEARCH_LANE, 'shadow', 0);
});

/** Mint the Overlord identity's next generation, active, with its own act key. */
function fresh(): { gen: GenRow; key: string } {
  seq += 1;
  const key = createHash('sha256').update(`key-${seq}`).digest('hex');
  const r0 = s.insertStart({ sessionId: BODY, reportId: `rr-${seq}`, uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW + seq, receivedAt: NOW + seq, doorNonceSha256: null });
  if (!r0.ok) throw new Error('start not recorded');
  const live = s.liveGenerations();
  if (!live.ok) throw new Error(live.detail);
  const old = live.rows.find((g) => g.identity === 'overlord');
  const mint: MintInput = { identity: 'overlord', sessionId: BODY, role: 'coordinator', term: 1, rowIncarnation: null, startId: r0.id,
    startReportedAt: NOW + seq, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000 + seq,
    proc: `p${seq}`, now: NOW };
  const m = s.mintGeneration(mint, old === undefined ? null : genExpectOf(old), true);
  if (!m.ok) throw new Error('not minted');
  s.db.prepare("UPDATE continuity_generations SET state = 'active', deadlineAt = NULL WHERE id = ?").run(m.id);
  const after = s.liveGenerations();
  if (!after.ok) throw new Error(after.detail);
  const gen = after.rows.find((g) => g.id === m.id)!;
  const issued = issueActKey(s.db, { generationId: gen.id, nonceSha256: createHash('sha256').update(`n-${seq}`).digest('hex'),
    keySha256: createHash('sha256').update(key, 'utf8').digest('hex'), issuedAt: NOW });
  if (!issued.ok) throw new Error('key not issued');
  return { gen, key };
}

interface Rig {
  app: FastifyInstance;
  db: DatabaseSync;
  gen: GenRow;
  act: () => Record<string, string>;
  lines: () => Record<string, unknown>[];
  questions: () => Record<string, unknown>[];
  refusals: () => Record<string, unknown>[];
  fenceRows: () => number;
}
interface RigOpts {
  words?: readonly string[]; operatorRung?: string; facts?: () => QuestionFacts; laneGate?: string | null; storeUp?: boolean;
  composed?: boolean;
  registeredSecret?: string;
  operatorStorageValue?: string;
  /** What the operator save answers (`ingestSecret`); `not-one-run` unless a case measures otherwise. */
  operatorStorageAnswer?: 'masked' | 'not-one-run';
  storageLookups?: Pick<ShadowAskFacts, 'maskText' | 'registeredSpans'>;
  /** The composed watcher's listed sessions and repo cells (W2r PR 4); none of either unless a case names them. */
  sessions?: readonly Record<string, unknown>[];
  repos?: readonly [string, ProjectRepoWire][];
}
async function rig(o: RigOpts = {}): Promise<Rig> {
  const { gen, key } = fresh();
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-research-door-store-')));
  dbs.push(db);
  const store = new OperatorModelStore(db, issuer());
  const gateDeps: OverlordGateDeps = {
    identity: {
      session: async (sessionId, uuid) => ({ ok: true, sessionId, uuid, actor: { kind: 'session', subject: sessionId } as never }),
      incarnation: async () => ({ kind: 'measured', incarnation: INC }) as never,
    },
    designation: () => DESIGNATED,
    authority: () => ({ kind: 'coherent' }),
    ladder: () => ({ kind: 'read', rung: { rung: 'full', operatorRung: o.operatorRung ?? 'full', binding: [], readBy: [] } }) as never,
    generations: () => s.liveGenerations(),
    continuityLive: () => true,
    cardRead: () => ({ ok: true, read: { current: true } as never }),
    actKey: (g, k) => actKeyFact(s.db, g, k),
    counter: (g, c) => advanceCounterGuarded(s.db, g, c),
    witness: () => ({ kind: 'witnessed', witnessId: 7 }),
    recordWitness: () => true,
    recordFenceRefusal: (r) => { recordFenceRefusal(s.db, r); },
    serverWords: () => o.words ?? ['overlord-v1'],
    now: () => NOW,
  };
  const gate = gateModule.overlordGateRun(gateDeps);
  let app: FastifyInstance;
  if (o.composed) {
    // Keep the real gate over the same fixture facts; buildServer supplies the route's actual masker and facts closures.
    const gateFactory = vi.spyOn(gateModule, 'overlordGateRun').mockReturnValue(gate);
    try {
      const base = testDeps(mkTmp('ccrc-research-server-'));
      const watcher: Pick<FleetWatcher, 'currentFleetListing' | 'currentProjectRepos' | 'stop' | 'serverCapsSettled'> = {
        currentFleetListing: () => ({ sessions: [...(o.sessions ?? [])] as unknown as FleetSession[], listedAt: NOW }),
        // W2r PR 4: the repo cells the research facts read for each listed project's remote (D-9353).
        currentProjectRepos: () => new Map(o.repos ?? []),
        stop: () => {},
        serverCapsSettled: async () => {},
      };
      let masker: SecretMasker | undefined;
      if (o.registeredSecret !== undefined || o.operatorStorageValue !== undefined) {
        masker = new SecretMasker({ db: s.db, token: () => TOKEN });
        maskers.push(masker);
        if (o.registeredSecret !== undefined) {
          expect(masker.ingest({ gen: fingerprintGeneration(TOKEN), rows: [fingerprintRow(TOKEN, 'fixture-slot', o.registeredSecret)] })).toBe(true);
        }
        if (o.operatorStorageValue !== undefined) {
          expect(masker.ingestSecret('operator-secret:prog-a:fixture-slot', o.operatorStorageValue)).toBe(o.operatorStorageAnswer ?? 'not-one-run');
        }
      }
      app = await buildServer({ ...base, mailToken: TOKEN, coord: s, operatorModel: store, masker }, undefined, watcher as FleetWatcher);
    } finally { gateFactory.mockRestore(); }
  } else {
    app = Fastify({ logger: false });
    registerOverlordResearchRoutes(app, {
      mailToken: () => TOKEN, gate,
      readRunner: runOverlordRead({ ledger: store, turn: async () => 'done', now: () => NOW }),
      store: o.storeUp === false ? undefined : store,
      laneArm: () => s.laneArmSetting(OVERLORD_RESEARCH_LANE),
      ...(o.laneGate === undefined ? {} : { laneGate: o.laneGate }),
      facts: () => ({
        question: o.facts === undefined ? QUESTION_FACTS : o.facts(),
        ...(o.storageLookups ?? { maskText: (t) => t.split(SECRET).join('[masked]'), registeredSpans: () => [] }),
      }),
      now: () => NOW,
    });
  }
  apps.push(app);
  await app.ready();
  let counter = 0;
  return {
    app, db, gen,
    act: () => { counter += 1; return { [ACT_KEY_HEADER]: key, [ACT_GENERATION_HEADER]: String(gen.n), [ACT_COUNTER_HEADER]: String(counter), [WITNESS_KEY_HEADER]: 'w-1' }; },
    lines: () => db.prepare('SELECT door, caller, scope, count, outcome, generation FROM read_ledger ORDER BY id').all() as never,
    questions: () => db.prepare('SELECT id, at, generation, opKey, mode, ask, fields, seeds, state, verdicts FROM research_questions ORDER BY id').all() as never,
    refusals: () => db.prepare('SELECT at, door, throttled FROM egress_refusals ORDER BY id').all() as never,
    fenceRows: () => (s.db.prepare('SELECT count(*) AS c FROM overlord_fence_refusals').get() as { c: number }).c,
  };
}

const HEADERS = { 'x-ccrc-mail-token': TOKEN };
const json = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;
const ask = (r: Rig, body: Record<string, unknown> = QUESTION as never, who = BODY, headers: Record<string, string> = r.act()): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'POST', url: '/api/overlord/research', headers: { ...HEADERS, ...headers }, payload: { ...body, byId: who, byUuid: 'u-1' } });
const ABOUT_PRIVATE = { ...QUESTION, ask: `When does ${PRIVATE} publish its next release?` };
const lineFor = (id: unknown, generation: number) => ({
  door: 'research', caller: 'overlord', scope: `question:${id}`, count: 0, outcome: 'research-shadow', generation,
});

describe('the research ask door: the gate first, nothing recorded before it', () => {
  it('no box token, or a wrong one, is 401 before the gate, and nothing is recorded', async () => {
    const r = await rig();
    for (const h of [{}, { 'x-ccrc-mail-token': 'b'.repeat(64) }]) {
      const res = await r.app.inject({ method: 'POST', url: '/api/overlord/research', headers: { ...h, ...r.act() }, payload: { ...QUESTION, byId: BODY, byUuid: 'u-1' } });
      expect(res.statusCode).toBe(REFUSAL_STATUS.unauthenticated);
    }
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('another session is refused not-the-overlord: nothing recorded, nothing counted', async () => {
    const r = await rig();
    const res = await ask(r, ABOUT_PRIVATE, OTHER);
    expect(res.statusCode).toBe(REFUSAL_STATUS['not-the-overlord']);
    expect(json(res)).toMatchObject({ ok: false, error: 'not-the-overlord' });
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('the designated id without its act key (a forged attribution) is refused by the fence: one fence row, nothing else', async () => {
    const r = await rig();
    const res = await ask(r, ABOUT_PRIVATE, BODY, {});
    expect(res.statusCode).toBe(REFUSAL_STATUS['stale-generation']);
    expect(r.fenceRows()).toBe(1);
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('the rung off refuses overlord-off; chat, advise and full are allowed', async () => {
    const off = await rig({ operatorRung: 'off' });
    const res = await ask(off);
    expect(res.statusCode).toBe(REFUSAL_STATUS['overlord-off']);
    expect(off.questions()).toEqual([]);
    for (const rung of ['chat', 'advise', 'full']) {
      const r = await rig({ operatorRung: rung });
      expect((await ask(r)).statusCode, rung).toBe(200);
    }
  });

  it('without overlord-v1 the door answers capability-missing', async () => {
    const r = await rig({ words: ['continuity-v1'] });
    expect((await ask(r)).statusCode).toBe(REFUSAL_STATUS['capability-missing']);
    expect(r.questions()).toEqual([]);
  });
});

describe('the research ask door: the shape', () => {
  it('a malformed question is bad-request after the gate, and nothing is recorded or counted', async () => {
    const r = await rig();
    for (const body of [{ ask: '', fields: [] }, { ...QUESTION, extra: 1 }, { ...QUESTION, fields: 'latest' }]) {
      const res = await ask(r, body);
      expect(res.statusCode).toBe(400);
    }
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('the gate answers before the shape: a malformed question or operation key from a refused caller gets the gate\'s word, never bad-request', async () => {
    const r = await rig();
    const malformed = { ask: '', fields: [] };
    const other = await ask(r, malformed, OTHER);
    expect(json(other)).toMatchObject({ ok: false, error: 'not-the-overlord' });
    const forged = await ask(r, malformed, BODY, {});
    expect(forged.statusCode).toBe(REFUSAL_STATUS['stale-generation']);
    const badKey = await ask(r, QUESTION as never, OTHER, { ...r.act(), [OP_KEY_HEADER]: 'not-a-key' });
    expect(json(badKey)).toMatchObject({ ok: false, error: 'not-the-overlord' });
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('a malformed operation key is bad-request, and nothing is recorded', async () => {
    const r = await rig();
    const res = await ask(r, QUESTION as never, BODY, { ...r.act(), [OP_KEY_HEADER]: 'not-a-key' });
    expect(res.statusCode).toBe(400);
    expect(r.questions()).toEqual([]);
  });

  it('a server that never opened the private store is unavailable', async () => {
    const r = await rig({ storeUp: false });
    expect((await ask(r)).statusCode).toBe(REFUSAL_STATUS.unavailable);
  });
});

describe('the research ask door: recorded in shadow, answered the same', () => {
  it('a passing question is recorded, counts nothing, and is answered research-shadow with its id and one ledger line', async () => {
    const r = await rig();
    const res = await ask(r);
    expect(res.statusCode, res.body).toBe(200);
    const q = r.questions();
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: q[0]!['id'] });
    expect(q).toMatchObject([{ at: NOW, generation: r.gen.n, opKey: null, mode: 'shadow', ask: QUESTION.ask, state: 'recorded' }]);
    expect(JSON.parse(q[0]!['verdicts'] as string)).toEqual({ refused: null, seed: null, addresses: 'unresolved' });
    expect(r.refusals()).toEqual([]);
    expect(r.lines()).toEqual([lineFor(json(res).id, r.gen.n)]);
  });

  it('a refused question is recorded refused with its check word, counts one egress refusal, and is answered the same', async () => {
    const r = await rig();
    const res = await ask(r, ABOUT_PRIVATE);
    expect(res.statusCode).toBe(200);
    const body = json(res);
    expect(Object.keys(body).sort()).toEqual(['answer', 'id', 'ok']);
    expect(body).toMatchObject({ ok: true, answer: 'research-shadow' });
    expect(res.body).not.toContain('private-name');
    expect(r.questions()).toMatchObject([{ state: 'refused' }]);
    expect(JSON.parse(r.questions()[0]!['verdicts'] as string)).toMatchObject({ refused: 'private-name' });
    expect(r.refusals()).toEqual([{ at: NOW, door: 'research', throttled: 0 }]);
    expect(r.lines()).toEqual([lineFor(json(res).id, r.gen.n)]);
  });

  it('the recorded question is masked: a secret in it never reaches the store in the clear', async () => {
    const r = await rig();
    await ask(r, { ...QUESTION, ask: `Is ${SECRET} still valid?` });
    const q = r.questions();
    expect(q[0]!['ask']).toBe('Is [masked] still valid?');
    expect(JSON.stringify(q)).not.toContain(SECRET);
    expect(JSON.parse(q[0]!['verdicts'] as string)).toMatchObject({ refused: 'mask' });
  });

  it.each([['U+1680', ' '], ['U+2028', ' '], ['U+2029', ' '], ['two spaces', '  ']] as const)(
    'uses one lookup space for %s without rewriting ordinary stored text', async (_label, separator) => {
      // Harmless labels at the lookup ports; the route, verdict and private-store transaction are real.
      const r = await rig({ storageLookups: {
        maskText: (text) => text === 'shape marker' ? '[REDACTED]' : text,
        registeredSpans: (text) => text === 'range marker' ? [[0, 12]] : [],
      } });
      const res = await ask(r, {
        ...QUESTION, ask: `shape${separator}marker`, seeds: [],
        fields: [{ name: 'variant', type: 'choice', options: [`range${separator}marker`, 'Keep  this option'] }],
      });
      expect(res.statusCode, res.body).toBe(200);
      const row = r.questions()[0]!;
      expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
      expect({ ...row, fields: JSON.parse(String(row.fields)) }).toMatchObject({
        ask: '[REDACTED]', fields: [{ name: 'variant', type: 'choice', options: ['[REDACTED]', 'Keep  this option'] }], state: 'refused',
      });
      expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
      expect(r.refusals()).toMatchObject([{ door: 'research', throttled: 0 }]);
    },
  );

  it('a retry under the same operation key answers the first id: no second row, no second count', async () => {
    const r = await rig();
    const key = 'c'.repeat(32);
    const first = await ask(r, ABOUT_PRIVATE, BODY, { ...r.act(), [OP_KEY_HEADER]: key });
    const again = await ask(r, ABOUT_PRIVATE, BODY, { ...r.act(), [OP_KEY_HEADER]: key });
    expect(json(again)).toEqual(json(first));
    expect(r.questions()).toHaveLength(1);
    expect(r.questions()[0]).toMatchObject({ opKey: key });
    expect(r.refusals()).toHaveLength(1);
    expect(r.lines()).toEqual([lineFor(json(first).id, r.gen.n), lineFor(json(first).id, r.gen.n)]);
  });

  it('at the throttle a question is recorded refused throttled, its row is marked throttled, and the throttle does not count it', async () => {
    const r = await rig();
    for (let i = 0; i < EGRESS_THROTTLE.refusals; i += 1) r.db.prepare('INSERT INTO egress_refusals (at, door, throttled) VALUES (?, ?, 0)').run(NOW - 60_000 + i, 'research');
    const res = await ask(r);
    expect(json(res)).toMatchObject({ ok: true, answer: 'research-shadow' });
    expect(JSON.parse(r.questions()[0]!['verdicts'] as string)).toMatchObject({ refused: 'throttled' });
    expect(r.refusals().filter((x) => x['throttled'] === 1)).toHaveLength(1);
    // An hour on, the old rows are out of the window and the throttled row is not counted: a passing question is recorded.
    r.db.exec(`UPDATE egress_refusals SET at = ${NOW - EGRESS_THROTTLE.windowMs - 1} WHERE throttled = 0`);
    await ask(r);
    expect(r.questions()[1]).toMatchObject({ state: 'recorded' });
  });

  it('facts that cannot be read answer unmeasured, and nothing is recorded', async () => {
    const r = await rig({ facts: () => { throw new Error('down'); } });
    expect((await ask(r)).statusCode).toBe(REFUSAL_STATUS.unmeasured);
    expect([r.questions(), r.refusals(), r.lines()]).toEqual([[], [], []]);
  });

  it('a ledger line that cannot be written answers write-failed, and no question or count stands without it', async () => {
    const r = await rig();
    r.db.exec("CREATE TRIGGER no_lines BEFORE INSERT ON read_ledger BEGIN SELECT RAISE(ABORT, 'no lines'); END");
    const res = await ask(r, ABOUT_PRIVATE);
    expect(res.statusCode).toBe(REFUSAL_STATUS['write-failed']);
    expect([r.questions(), r.refusals()]).toEqual([[], []]);
  });
});

describe('the shadow ask through the server composition', () => {
  const encodedKey = `%41${KEY_ID.slice(1)}`;
  it.each([
    ['URL userinfo in a seed', 'https://reader:opaque-url-unit@docs.example.org/releases', 'opaque-url-unit', 'seeds'],
    ['a secret assignment in a decoded seed', 'https://docs.example.org/releases?PASSWORD%3Dopaque-decoded-unit', 'opaque-decoded-unit', 'seeds'],
    ['secret assignment in the ask', 'PASSWORD=opaque-assignment-unit', 'opaque-assignment-unit', 'ask'],
    ['Authorization value in an option', 'Authorization: Basic Zml4dHVyZTp1bml0', 'Zml4dHVyZTp1bml0', 'option'],
    ['Cookie value in the ask', 'Cookie: sid=opaque-cookie-unit', 'opaque-cookie-unit', 'ask'],
  ] as const)('refuses %s and stores none of its value', async (_label, text, secret, location) => {
    // These controls are only recognized by the egress profile, not the credential masker.
    expect(SHAPE_ONLY_MASKER.maskText(text)).toBe(text);
    const r = await rig({ composed: true });
    const question = location === 'seeds' ? { ...QUESTION, seeds: [text] }
      : location === 'option' ? { ...QUESTION, fields: [{ name: 'variant', type: 'choice', options: [text] }] }
      : { ...QUESTION, ask: text };
    const res = await ask(r, question);
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: r.questions()[0]?.id });
    expect(r.questions()).toMatchObject([{ state: 'refused' }]);
    const recorded = r.questions()[0]!;
    expect(JSON.parse(String(recorded.verdicts))).toMatchObject(location === 'seeds'
      ? { refused: 'seed', seed: { index: 0, reason: 'secret' } }
      : { refused: 'mask' });
    expect(JSON.stringify(recorded)).not.toContain(secret);
  });

  it.each([
    ['a bare host', `docs.example.org/${encodedKey}`, 'bad-url'],
    ['a path with an invalid escape', `https://docs.example.org/${encodedKey}/%E0`, 'bad-url'],
    ['a fragment with an invalid escape', `https://docs.example.org/x#${encodedKey}%ZZ`, 'bad-url'],
    ['a secret in a path segment removed by normalization', `https://docs.example.org/${encodedKey}/../x`, 'secret'],
    ['a secret in a form-encoded query', 'https://docs.example.org/x?note=Bearer+opaque-bearer-unit', 'secret'],
    ['an authority with no slash', 'https:reader:opaque-url-unit@docs.example.org/x', 'user-part'],
    ['an authority with one slash', 'https:/reader:opaque-url-unit@docs.example.org/x', 'user-part'],
    ['an authority with backslashes', String.raw`https:\\reader:opaque-url-unit@docs.example.org/x`, 'user-part'],
    ['an authority with encoded userinfo', 'https:/reader%40example.org:opaque%2Durl%2Dunit@docs.example.org/x', 'user-part'],
    ['a credential parameter with an encoded name', 'https://docs.example.org/x?s%69g=opaque-signed-unit', 'credential-param'],
  ] as const)('records %s refused without storing any of the seed', async (_label, seed, reason) => {
    const r = await rig({ composed: true });
    const res = await ask(r, { ...QUESTION, seeds: [seed] });
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: r.questions()[0]?.id });
    const row = r.questions()[0]!;
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'seed', seed: { index: 0, reason } });
    expect(JSON.parse(String(row.seeds))).toEqual(['[REDACTED]']);
  });

  it('masks escaped seeds without depending on the number of decoding passes', async () => {
    const r = await rig({ composed: true });
    const risky = `https://docs.example.org/${encodedKey.replaceAll('%', '%25')}`;
    const nested = 'https://docs.example.org/%25252541';
    const opaque = 'https://docs.example.org/%2525252541';
    expect((await ask(r, { ...QUESTION, seeds: [risky, nested, opaque] })).statusCode).toBe(200);
    expect(JSON.parse(String(r.questions()[0]?.seeds))).toEqual(['[REDACTED]', '[REDACTED]', '[REDACTED]']);
  });

  const registered = 'fixturecredentialonlyunit';
  const encoded = `%66${registered.slice(1)}`;
  const split = (separator: string) => `${registered.slice(0, 12)}${separator}${registered.slice(12)}`;
  it.each([
    ['userinfo without slashes in the ask', 'ask', 'See https:reader:opaque-url-unit@docs.example.org/x before answering.', 'See [REDACTED] before answering.'],
    ['userinfo with one slash in an option', 'option', 'See https:/reader:opaque-url-unit@docs.example.org/x', 'See [REDACTED]'],
    ['userinfo with backslashes in an option', 'option', String.raw`See https:\\reader:opaque-url-unit@docs.example.org/x`, 'See [REDACTED]'],
    ['an encoded registered value in a URL in the ask', 'ask', `See https://docs.example.org/${encoded} before answering.`, 'See [REDACTED] before answering.'],
    ['a bare encoded registered value in an option beside an unrelated percent', 'option', `100% complete: ${encoded}`, '100% complete: [REDACTED]'],
    ['a NUL splitting a registered value in the ask', 'ask', `Check ${split('\u0000')}`, 'Check [REDACTED]'],
    ['an ignorable splitting a decoded registered value in an option', 'option', `Check ${split('%E2%80%8B')}`, 'Check [REDACTED]'],
  ] as const)('masks %s in the stored row', async (_label, location, text, stored) => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const question = location === 'ask' ? { ...QUESTION, ask: text }
      : { ...QUESTION, fields: [{ name: 'variant', type: 'choice', options: [text, 'Keep this option'] }] };
    const res = await ask(r, question);
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    if (location === 'ask') expect(row.ask).toBe(stored);
    else expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: [stored, 'Keep this option'] }]);
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
  });

  it.each([
    ['opaque userinfo without slashes', 'demo:reader:opaque-url-unit@docs.example.org/x', 'scheme'],
    ['opaque userinfo with backslashes', String.raw`demo:\\reader:opaque-url-unit@docs.example.org/x`, 'scheme'],
    ['an encoded NUL splitting a registered value', `https://docs.example.org/${split('%00')}`, 'secret'],
    ['a zero-width space splitting a registered value', `https://docs.example.org/${split('​')}`, 'secret'],
  ] as const)('masks a seed with %s in the stored row', async (_label, seed, reason) => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const res = await ask(r, { ...QUESTION, seeds: [seed] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(JSON.parse(String(row.seeds))).toEqual(['[REDACTED]']);
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'seed', seed: { index: 0, reason } });
  });

  it.each([
    ['B1: non-HTTP and opaque schemes', 'ask', 'See ftp:reader:fixture-pw@docs.example.org and demo:reader:fixture-pw@docs.example.org now.', 'See [REDACTED] and [REDACTED] now.'],
    ['B2: quotes inside userinfo', 'option', `See https://reader:fixture'pw@docs.example.org and https://reader:fixture"pw@docs.example.org`, 'See [REDACTED] and [REDACTED]'],
    ['decoded markers across a quote', 'ask', "See demo%3Areader%3Afixture'pw%40docs.example.org now.", 'See [REDACTED] now.'],
    ['an ignorable byte-order mark between userinfo markers', 'ask', 'See demo:reader:fixture﻿pw@docs.example.org now.', 'See [REDACTED] now.'],
    ['B3: bracketed userinfo without slashes', 'ask', 'See [https:reader:fixture-pw@docs.example.org],keep.', 'See [[REDACTED]],keep.'],
    ['B4: malformed UTF-8 beside a valid escape', 'option', `See %ff${encoded},keep.`, 'See [REDACTED]'],
    ['B4: malformed hex escapes', 'ask', 'See %GG,keep.', 'See [REDACTED],keep.'],
    ['B5: two decoding passes for a registered value', 'ask', `Check %25${encoded.slice(1)} now.`, 'Check [REDACTED] now.'],
    ['B5: two decoding passes for userinfo', 'option', 'See https%253Areader:fixture-pw%2540docs.example.org', 'See [REDACTED]'],
    ['B7: glued prefix and tab after a scheme', 'option', 'See 1.https://reader:fixture-pw@docs.example.org and http:\t//reader:fixture-pw@docs.example.org', 'See [REDACTED] and [REDACTED]'],
    ['escapes at different depths', 'ask', 'See %25252541 and %2525252541 now.', 'See [REDACTED] and [REDACTED] now.'],
    ['N2: full-width registered text', 'option', 'Check ｆixturecredentialonlyunit', 'Check [REDACTED]'],
  ] as const)('stores only the masked tokens for %s', async (_label, location, text, stored) => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const question = location === 'ask' ? { ...QUESTION, ask: text }
      : { ...QUESTION, fields: [{ name: 'variant', type: 'choice', options: [text, 'Keep this option'] }] };
    const res = await ask(r, question);
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    if (location === 'ask') expect(row.ask).toBe(stored);
    else expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: [stored, 'Keep this option'] }]);
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
  });

  it.each([
    ['B6: nested userinfo', 'https://docs.example.org/?next=http:reader:fixture-pw@example.org'],
    ['N2: a full-width value in a seed path', 'https://docs.example.org/ｆixturecredentialonlyunit'],
  ])('masks the stored seed for %s', async (_label, seed) => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const res = await ask(r, { ...QUESTION, seeds: [seed] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(JSON.parse(String(row.seeds))).toEqual(['[REDACTED]']);
  });

  it.each([
    ['non-ASCII curly quotes', `“${registered}”`, null],
    ['non-ASCII punctuation', `—${registered}。`, '[REDACTED]'],
    ['a symbol', `★${registered}`, '[REDACTED]'],
    ['an emoji', `🔑${registered}`, '[REDACTED]'],
    ['CJK text', `前${registered}後`, '[REDACTED]'],
    ['letters and digits', `x${registered}7`, '[REDACTED]'],
    ['ASCII punctuation', `x!${registered}`, '[REDACTED]'],
    ['a stripped character', `x​${registered}`, '[REDACTED]'],
    ['a decoded value joined to other letters', `x${encoded}`, '[REDACTED]'],
  ])('masks a registered substring beside %s in stored text', async (_label, token, masked) => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const text = `Check ${token} now.`;
    const stored = masked === null ? '[REDACTED]' : `Check ${masked} now.`;
    const res = await ask(r, { ...QUESTION, ask: text, fields: [{ name: 'variant', type: 'choice', options: [text, 'Keep this option'] }] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(row.ask).toBe(stored);
    expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: [stored, 'Keep this option'] }]);
  });

  const storageLabel = 'fixture storage comparison marker';
  it.each([
    ['doubled gap', 'fixture  storage comparison marker', 'fixture  storage comparison marker'],
    ['both edges', `  ${storageLabel}  `, `  ${storageLabel}  `],
    ['tab gap', 'fixture\tstorage comparison marker', 'fixture storage comparison marker'],
    ['no-break gap', 'fixture storage comparison marker', 'fixture storage comparison marker'],
    ['single-space copy', 'fixture  storage comparison marker', storageLabel],
    ['trimmed copy', `  ${storageLabel}  `, storageLabel],
    ['strip before collapsing gaps', storageLabel, 'fixture ​ storage comparison marker'],
  ])('masks the registered operator fixture in the stored row: %s', async (_label, value, text) => {
    const r = await rig({ composed: true, operatorStorageValue: value });
    const res = await ask(r, { ...QUESTION, ask: text, fields: [{ name: 'variant', type: 'choice', options: [text, 'Keep  this option'] }] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(row.ask).toBe('[REDACTED]');
    expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: ['[REDACTED]', 'Keep  this option'] }]);
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
    expect(r.refusals()).toEqual([{ at: row.at, door: 'research', throttled: 0 }]);
  });

  // F1 (W2r PR 4, call 3615): a padded operator value saved with a character after its padding. The padding is set aside after
  // the fold, so the research row is the unpadded value's; before, it kept the `==`, and the value alone matched no row.
  const padded = 'fixtureoperatorpaddedunit';
  const TOKEN_MASKED = 'Check [REDACTED] now.';
  it.each([
    ['a zero-width space', 'the value', '​', TOKEN_MASKED], ['a zero-width space', 'the padded value', '​', TOKEN_MASKED],
    ['a word joiner', 'the value', '⁠', TOKEN_MASKED], ['a word joiner', 'the padded value', '⁠', TOKEN_MASKED],
    ['a byte-order mark', 'the value', '﻿', TOKEN_MASKED], ['a byte-order mark', 'the padded value', '﻿', TOKEN_MASKED],
    ['a no-break space', 'the value', ' ', TOKEN_MASKED], ['a no-break space', 'the padded value', ' ', TOKEN_MASKED],
    ['a space', 'the value', ' ', TOKEN_MASKED],
    // The exact row (D-9477: unchanged here) is the value with its padding and the space, so it matches across the delimiter
    // after the token and the whole field is masked, failing closed.
    ['a space', 'the padded value', ' ', '[REDACTED]'],
  ] as const)(
    'F1: refuses a padded operator value saved with %s after its padding, asked as %s', async (_label, asked, tail, stored) => {
      const r = await rig({ composed: true, operatorStorageValue: `${padded}==${tail}` });
      const res = await ask(r, { ...QUESTION, ask: `Check ${asked === 'the value' ? padded : `${padded}==`} now.` });
      expect(res.statusCode, res.body).toBe(200);
      const row = r.questions()[0]!;
      expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
      expect(row.ask).toBe(stored);
      expect(row.state).toBe('refused');
      expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
      expect(r.refusals()).toEqual([{ at: row.at, door: 'research', throttled: 0 }]);
    },
  );

  // F2 (W2r PR 4, call 3615): a spaced operator value written with `+`, `_` or `-` for its spaces. The registered lookup's one
  // spelling folds the three to a space on both sides, so no readable copy is stored and the ask is refused and counted.
  const spaced = 'fixture alpha bravo charlie delta';
  const joined = (j: string): string => spaced.replaceAll(' ', j);
  it.each([
    ['a URL query in the ask', 'ask', `See https://docs.example.org/search?q=${joined('+')} now.`],
    ['a joined option', 'option', `--label=${joined('_')}`],
    ['a hyphenated ask', 'ask', `Check ${joined('-')} now.`],
    ['the three joiners mixed', 'ask', 'Check fixture+alpha_bravo-charlie delta now.'],
  ] as const)('F2: refuses a spaced operator value written as %s and stores no readable copy', async (_label, location, text) => {
    const r = await rig({ composed: true, operatorStorageValue: spaced });
    const question = location === 'ask' ? { ...QUESTION, ask: text }
      : { ...QUESTION, fields: [{ name: 'variant', type: 'choice', options: [text, 'Keep this option'] }] };
    const res = await ask(r, question);
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    for (const j of ['+', '_', '-']) expect(JSON.stringify(row)).not.toContain(joined(j));
    expect(JSON.stringify(row)).not.toMatch(/alpha.bravo.charlie/);
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
    expect(r.refusals()).toEqual([{ at: row.at, door: 'research', throttled: 0 }]);
  });

  // F2's whole-field mask for a joined value (review 5230's LC-4, accepted by the coordinator in call 3919): an operator value
  // saved with its own joiners also has the research row of its spaced spelling, so text quoting it as saved matches the
  // registered pass as well as the token, and the whole field is masked, not only the token. Conservative: it fails closed. A
  // value without joiners keeps the token mask (the control).
  it.each([
    ['with its own joiners', 'fixture-joined_operator+value', '[REDACTED]'],
    ['without joiners (the control)', 'fixturejoinedoperatorvalue', 'Check [REDACTED] now.'],
  ] as const)('F2: a saved operator value %s (%s), quoted as saved, is stored as %s', async (_label, value, stored) => {
    // Saved padded with a zero-width space after it, as F1's values are, so the masker takes it as no one run and the stored text
    // is masked by the storage rows alone (a value the masker takes as one run masks the whole field either way). A base64
    // value carries `+`, `-` and `_` like this one.
    const r = await rig({ composed: true, operatorStorageValue: `${value}==​` });
    const res = await ask(r, { ...QUESTION, ask: `Check ${value} now.` });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(row.ask).toBe(stored);
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
  });

  it('F2: refuses a seed carrying a spaced operator value as a URL query, at its index', async () => {
    const r = await rig({ composed: true, operatorStorageValue: spaced });
    const plain = 'https://docs.example.org/plain';
    const res = await ask(r, { ...QUESTION, seeds: [plain, `https://docs.example.org/search?q=${joined('+')}`] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(JSON.parse(String(row.seeds))).toEqual([plain, '[REDACTED]']);
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'seed', seed: { index: 1, reason: 'secret' } });
    expect(r.refusals()).toEqual([{ at: row.at, door: 'research', throttled: 0 }]);
  });

  it('masks the entire stored field when a registered value spans tokens', async () => {
    const value = 'fixturecredential=part.two,tail';
    const r = await rig({ composed: true, registeredSecret: value });
    const text = `Check before${value}after now.`;
    expect((await ask(r, { ...QUESTION, ask: text })).statusCode).toBe(200);
    expect(r.questions()[0]?.ask).toBe('[REDACTED]');
  });

  it.each([['tab', '\t'], ['LF', '\n'], ['CR', '\r'], ['CRLF', '\r\n']] as const)(
    'masks all pieces of a stored userinfo span across %s', async (_label, separator) => {
      const r = await rig({ composed: true });
      const text = `See https://reader:fixture${separator}pw@docs.example.org now.`;
      const res = await ask(r, { ...QUESTION, ask: text, fields: [{ name: 'variant', type: 'choice', options: [text] }] });
      expect(res.statusCode, res.body).toBe(200);
      const row = r.questions()[0]!;
      expect(row.ask).toBe('See [REDACTED] now.');
      expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: ['See [REDACTED] now.'] }]);
    },
  );

  it.each([['space', ' '], ['tab', '\t'], ['LF', '\n'], ['CRLF', '\r\n'], ['control', '\u0001']] as const)(
    'masks a seed containing a literal %s even without userinfo', async (_label, separator) => {
      const r = await rig({ composed: true });
      const res = await ask(r, { ...QUESTION, seeds: [`https://docs.example.org/part${separator}two`] });
      expect(res.statusCode, res.body).toBe(200);
      expect(JSON.parse(String(r.questions()[0]?.seeds))).toEqual(['[REDACTED]']);
    },
  );

  it('masks a whole stored field when independent rewrites match the original', async () => {
    const r = await rig({ composed: true });
    const text = 'See demo:reader:fixture-pw@docs.example.org now.\nAuthorization: Basic Zml4dHVyZTp1bml0';
    expect((await ask(r, { ...QUESTION, ask: text })).statusCode).toBe(200);
    expect(r.questions()[0]?.ask).toBe('[REDACTED]');
  });

  it('masks a normalized header shape that spans whitespace runs', async () => {
    const r = await rig({ composed: true });
    expect((await ask(r, { ...QUESTION, ask: 'Ｂearer abcdef1234567890' })).statusCode).toBe(200);
    expect(r.questions()[0]?.ask).toBe('[REDACTED]');
  });

  it.each([
    ['an escaped token', 'sample%20label'],
    ['a non-printable character inside a token', 'sample￹label'],
    ['a mark that composes under NFKC', 'café'],
  ] as const)('masks %s in every free-text field and rejects it as a field name', async (_label, token) => {
    const r = await rig({ composed: true });
    const question = {
      ...QUESTION, ask: `Check ${token} now.`,
      fields: [{ name: 'variant', type: 'choice', options: [token, 'plain English'] }],
      seeds: [`https://docs.example.org/${token}`, 'https://docs.example.org/plain'],
    };
    const malformed = await ask(r, { ...question, fields: [{ name: token, type: 'text' }] });
    expect(malformed.statusCode).toBe(400);
    expect(r.questions()).toEqual([]);
    const res = await ask(r, question);
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(row.ask).toBe('Check [REDACTED] now.');
    expect(JSON.parse(String(row.fields))).toEqual([{ name: 'variant', type: 'choice', options: ['[REDACTED]', 'plain English'] }]);
    expect(JSON.parse(String(row.seeds))).toEqual(['[REDACTED]', 'https://docs.example.org/plain']);
  });

  it('counts a refusal at the original index of a seed masked only for storage', async () => {
    const r = await rig({ composed: true });
    const plain = 'https://docs.example.org/plain';
    const res = await ask(r, { ...QUESTION, seeds: [plain, 'https://docs.example.org/sample%20label'] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(JSON.parse(String(row.seeds))).toEqual([plain, '[REDACTED]']);
    expect(row.state).toBe('refused');
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'seed', seed: { index: 1, reason: 'secret' } });
    expect(r.refusals()).toMatchObject([{ door: 'research', throttled: 0 }]);
  });

  it('counts a refusal when the registered storage check masks an embedded fixture value', async () => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const res = await ask(r, { ...QUESTION, ask: `Check x${registered}7 now.` });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(json(res)).toEqual({ ok: true, answer: 'research-shadow', id: row.id });
    expect(row).toMatchObject({ ask: 'Check [REDACTED] now.', state: 'refused' });
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
    expect(r.refusals()).toMatchObject([{ door: 'research', throttled: 0 }]);
  });

  it('runs field names through the storage masker and leaves ordinary prose alone', async () => {
    const r = await rig({ composed: true, registeredSecret: registered });
    const text = 'Check reader@example.org for the 100% complete report (https:/docs.example.org/x).';
    const res = await ask(r, { ...QUESTION, ask: text, fields: [{ name: registered, type: 'text' }] });
    expect(res.statusCode, res.body).toBe(200);
    const row = r.questions()[0]!;
    expect(row.ask).toBe(text);
    expect(JSON.parse(String(row.seeds))).toEqual(QUESTION.seeds);
    expect(JSON.parse(String(row.fields))).toEqual([{ name: '[REDACTED]', type: 'text' }]);
    expect(JSON.parse(String(row.verdicts))).toMatchObject({ refused: 'mask' });
  });

  it('reads programme names through the coordination store handed to buildServer', async () => {
    vi.spyOn(s, 'programs').mockReturnValue([{ slug: 'fixture-harbour', title: 'Fixture harbour', state: 'active' }]);
    const r = await rig({ composed: true });
    expect((await ask(r, { ...QUESTION, ask: 'What did fixture-harbour publish?' })).statusCode).toBe(200);
    expect(JSON.parse(String(r.questions()[0]?.verdicts))).toMatchObject({ refused: 'fleet-name' });
  });

  it('reads each listed project\'s remote through the watcher handed to buildServer (W2r PR 4)', async () => {
    const session = { id: 'lane-a-project-a', wrapper: 'lane-a', home: '/home/operatorx/.lane-a', project: 'project-a',
      workdir: '/home/operatorx/work/project-a', workspace: null, branch: null };
    const named = await rig({ composed: true, sessions: [session], repos: [['project-a', { state: 'named', slug: 'acmecorp/widgetry' }]] });
    expect((await ask(named, { ...QUESTION, ask: 'Who maintains widgetry these days?' })).statusCode).toBe(200);
    expect(JSON.parse(String(named.questions()[0]?.verdicts))).toMatchObject({ refused: 'fleet-name' });
    // A listed project the watcher has no cell for leaves the fleet names unmeasured, so even a plain ask refuses.
    const unmeasured = await rig({ composed: true, sessions: [session] });
    expect((await ask(unmeasured)).statusCode).toBe(200);
    expect(JSON.parse(String(unmeasured.questions()[0]?.verdicts))).toMatchObject({ refused: 'fleet-names-unmeasured' });
  });

  it('records a seeded ask without calling the address-half decider', async () => {
    const r = await rig({ composed: true });
    const addressHalf = vi.spyOn(fetchTarget, 'fetchTargetVerdict');
    expect((await ask(r)).statusCode).toBe(200);
    expect(r.questions()).toMatchObject([{ state: 'recorded' }]);
    expect(JSON.parse(String(r.questions()[0]?.verdicts))).toMatchObject({ addresses: 'unresolved' });
    expect(addressHalf).not.toHaveBeenCalled();
  });

  it('records a seeded ask without touching any outbound network entry point', async () => {
    const r = await rig({ composed: true });
    const attempts: string[] = [];
    const refuse = (name: string): never => {
      attempts.push(name);
      throw new Error('an outbound network call was attempted in shadow');
    };
    const patch = (label: string, target: object, methods: readonly string[]): void => {
      for (const method of methods) {
        vi.spyOn(target as Record<string, (...args: never[]) => unknown>, method).mockImplementation(() => refuse(`${label}.${method}`));
      }
    };
    const resolvers = (api: object): string[] => Object.keys(api).filter((key) => /^(?:lookup|resolve|reverse)/.test(key));
    try {
      patch('http', http, ['request', 'get']);
      patch('https', https, ['request', 'get']);
      patch('http2', http2, ['connect']);
      patch('net', net, ['connect', 'createConnection']);
      patch('net.Socket', net.Socket.prototype, ['connect']);
      patch('tls', tls, ['connect']);
      patch('dns', dns, resolvers(dns));
      patch('dns/promises', dnsPromises, resolvers(dnsPromises));
      const resolverMethods = ['resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname', 'resolveMx',
        'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse'];
      patch('dns.Resolver', dns.Resolver.prototype, resolverMethods);
      patch('dns/promises.Resolver', dnsPromises.Resolver.prototype, resolverMethods);
      syncBuiltinESMExports();
      vi.stubGlobal('fetch', () => refuse('fetch'));
      vi.stubGlobal('WebSocket', class { constructor() { refuse('WebSocket'); } });
      vi.stubGlobal('EventSource', class { constructor() { refuse('EventSource'); } });
      const res = await ask(r);
      expect(attempts).toEqual([]);
      expect(res.statusCode, res.body).toBe(200);
      expect(r.questions()).toMatchObject([{ state: 'recorded' }]);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      syncBuiltinESMExports();
    }
  });
});

describe('the research ask door: the row', () => {
  it('while the row stands gated it reads shadow, and the ask is recorded in shadow', async () => {
    const r = await rig();
    s.setLaneArm(OVERLORD_RESEARCH_LANE, 'live', NOW);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await ask(r);
    expect(r.questions()).toMatchObject([{ mode: 'shadow' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a row that reads live with its gate lifted (a test seam) still takes the shadow arm, and says so once', async () => {
    const r = await rig({ laneGate: null });
    s.setLaneArm(OVERLORD_RESEARCH_LANE, 'live', NOW);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await ask(r);
    await ask(r);
    expect(r.questions().map((q) => q['mode'])).toEqual(['shadow', 'shadow']);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('no live research arm'))).toHaveLength(1);
  });
});
