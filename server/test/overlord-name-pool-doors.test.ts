// The name pool's two Overlord doors (delegated rulings PR 13; plan `docs/superpowers/plans/2026-12-04-dr-name-pool.md` Task 5):
// `GET /api/overlord/name-pool/:askId` and `POST /api/overlord/name-pool` of `coord/overlordNamePoolRoutes.ts`, through the REAL gate
// runner over a real fixture `coord.db` (as `overlord-inbox-routes.test.ts` stands it up), the REAL read runner, a real
// `OperatorModelStore` on a fixture file and the pool's real rows. Fixture names only.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { issueActKey } from '../src/continuity/actKeyStore.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { overlordGateRun, type OverlordGateDeps } from '../src/coord/overlordGateRun.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from '../src/coord/overlordGateStore.js';
import { registerOverlordNamePoolRoutes } from '../src/coord/overlordNamePoolRoutes.js';
import { runOverlordRead } from '../src/coord/overlordRead.js';
import { CoordStore } from '../src/coord/store.js';
import type { PoolListRead } from '../src/face/namePool.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, WITNESS_KEY_HEADER } from '../../shared/continuity-door.js';
import { NAME_POOL_BATCH, NAME_POOL_THEME } from '../../shared/namePool.js';
import { CANARY, PRIVATE_NAMES, entriesOf, entryOf } from '../../shared/private-names.mjs';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const TOKEN = 'a'.repeat(64);
const BODY = 'lane-a-overlord';            // the Overlord's session id
const OTHER = 'lane-b-project-a';          // any other session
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
beforeAll(() => { s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-name-pool-doors-'), '.ccrc', 'coord.db'))); });
afterAll(removeTmpFixtures);
const apps: FastifyInstance[] = [];
const dbs: DatabaseSync[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) if (db.isOpen) db.close();
  await Promise.all(apps.splice(0).map((a) => a.close()));
  s.db.exec('DELETE FROM overlord_fence_refusals; DELETE FROM face_name_pool; DELETE FROM face_name_pool_asks');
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
  act: () => Record<string, string>;
  lines: () => Record<string, unknown>[];
  fenceRows: () => number;
}
interface RigOpts { words?: readonly string[]; operatorRung?: string; list?: () => PoolListRead; coordUp?: boolean }
async function rig(o: RigOpts = {}): Promise<Rig> {
  const { gen, key } = fresh();
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-name-pool-doors-store-')));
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
  const app = Fastify({ logger: false });
  apps.push(app);
  registerOverlordNamePoolRoutes(app, {
    mailToken: () => TOKEN, gate: overlordGateRun(gateDeps),
    readRunner: runOverlordRead({ ledger: store, turn: async () => 'done', now: () => NOW }),
    reads: o.coordUp === false ? undefined : s, list: o.list ?? (() => ({ state: 'none' })), builtIn: PRIVATE_NAMES, now: () => NOW,
  });
  await app.ready();
  let counter = 0;
  return {
    app,
    act: () => { counter += 1; return { [ACT_KEY_HEADER]: key, [ACT_GENERATION_HEADER]: String(gen.n), [ACT_COUNTER_HEADER]: String(counter), [WITNESS_KEY_HEADER]: 'w-1' }; },
    lines: () => db.prepare('SELECT door, caller, scope, count, outcome FROM read_ledger ORDER BY id').all() as never,
    fenceRows: () => (s.db.prepare('SELECT count(*) AS c FROM overlord_fence_refusals').get() as { c: number }).c,
  };
}

const HEADERS = { 'x-ccrc-mail-token': TOKEN };
const json = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;
const read = (r: Rig, askId: number | string, who = BODY, headers: Record<string, string> = r.act()): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'GET', url: `/api/overlord/name-pool/${askId}?byId=${who}&byUuid=u-1`, headers: { ...HEADERS, ...headers } });
const send = (r: Rig, body: Record<string, unknown>, who = BODY, headers: Record<string, string> = r.act()): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'POST', url: '/api/overlord/name-pool', headers: { ...HEADERS, ...headers }, payload: { ...body, byId: who, byUuid: 'u-1' } });

/** Open an ask for `character` through the pool's one writer, and answer its id. */
function openAsk(character: 'dark-lord' | 'orb' = 'dark-lord'): number {
  const a = s.writeNamePool({ op: 'open-ask', character, at: NOW - 1_000 });
  if (!a.ok || a.askId === undefined) throw new Error('no ask');
  return a.askId;
}
const batch = (askId: number, names: { name: string; title: string }[], character = 'dark-lord') => ({ askId, character, names });
const GOOD = [{ name: 'Skarvane', title: 'the Dread' }, { name: 'Kelvane', title: 'of the Long Night' }];
const poolRows = (): number => (s.db.prepare('SELECT count(*) AS c FROM face_name_pool').get() as { c: number }).c;

describe('the name pool doors: the gate first', () => {
  it('no box token, or a wrong one, is 401 before the gate, and nothing is stored', async () => {
    const r = await rig();
    const id = openAsk();
    for (const h of [{}, { 'x-ccrc-mail-token': 'b'.repeat(64) }]) {
      const g = await r.app.inject({ method: 'GET', url: `/api/overlord/name-pool/${id}?byId=${BODY}&byUuid=u-1`, headers: { ...h, ...r.act() } });
      expect(g.statusCode).toBe(REFUSAL_STATUS.unauthenticated);
      const p = await r.app.inject({ method: 'POST', url: '/api/overlord/name-pool', headers: { ...h, ...r.act() }, payload: { ...batch(id, GOOD), byId: BODY, byUuid: 'u-1' } });
      expect(p.statusCode).toBe(REFUSAL_STATUS.unauthenticated);
    }
    expect([poolRows(), r.lines()]).toEqual([0, []]);
  });

  it('another session is refused not-the-overlord on both doors, and nothing is stored', async () => {
    const r = await rig();
    const id = openAsk();
    for (const res of [await read(r, id, OTHER), await send(r, batch(id, GOOD), OTHER)]) {
      expect(res.statusCode).toBe(REFUSAL_STATUS['not-the-overlord']);
      expect(json(res)).toMatchObject({ ok: false, error: 'not-the-overlord' });
    }
    expect([poolRows(), r.lines()]).toEqual([0, []]);
  });

  it('both doors are fenced: the designated id without the act key is stale-generation, one fence row each', async () => {
    const r = await rig();
    const id = openAsk();
    for (const res of [await read(r, id, BODY, {}), await send(r, batch(id, GOOD), BODY, {})]) {
      expect(res.statusCode).toBe(REFUSAL_STATUS['stale-generation']);
    }
    expect(r.fenceRows()).toBe(2);
    expect([poolRows(), r.lines()]).toEqual([0, []]);
  });

  it('the operator\'s rung off refuses both doors overlord-off at the gate', async () => {
    const r = await rig({ operatorRung: 'off' });
    const id = openAsk();
    for (const res of [await read(r, id), await send(r, batch(id, GOOD))]) {
      expect(res.statusCode).toBe(REFUSAL_STATUS['overlord-off']);
      expect(json(res)).toMatchObject({ error: 'overlord-off' });
    }
    expect(poolRows()).toBe(0);
  });

  it('without overlord-v1 both doors answer capability-missing', async () => {
    const r = await rig({ words: ['continuity-v1'] });
    const id = openAsk();
    for (const res of [await read(r, id), await send(r, batch(id, GOOD))]) {
      expect(res.statusCode).toBe(REFUSAL_STATUS['capability-missing']);
    }
  });
});

describe('the name pool read', () => {
  it('serves one open ask: its character, theme, the most names and every name the pool has held, with one ledger line', async () => {
    const r = await rig();
    const first = openAsk();
    expect(s.writeNamePool({ op: 'store-batch', askId: first, character: 'dark-lord', generation: 0, rows: [
      { name: 'Gloamrick', title: 'the Grey', joined: 'Gloamrick the Grey', folded: 'gloamrick the grey' },
    ], dropped: 0, why: null, at: NOW - 900 }).ok).toBe(true);
    const id = openAsk();
    const res = await read(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, askId: id, character: 'dark-lord', theme: NAME_POOL_THEME['dark-lord'], most: NAME_POOL_BATCH, held: ['Gloamrick the Grey'] });
    expect(r.lines()).toEqual([{ door: 'name-pool-read', caller: 'overlord', scope: `ask:${id}`, count: 1, outcome: 'rows' }]);
  });

  it('an id that names no open ask is not-asked, an answered one too, and the line says absent', async () => {
    const r = await rig();
    const res = await read(r, 999);
    expect(res.statusCode).toBe(REFUSAL_STATUS['not-asked']);
    expect(json(res)).toMatchObject({ ok: false, error: 'not-asked' });
    const id = openAsk();
    expect((await send(r, batch(id, GOOD))).statusCode).toBe(200);
    expect((await read(r, id)).statusCode).toBe(REFUSAL_STATUS['not-asked']);
    expect(r.lines().map((l) => l['outcome'])).toEqual(['absent', 'absent']);
  });

  it('a malformed id is bad-request after the gate', async () => {
    const r = await rig();
    expect((await read(r, 'abc')).statusCode).toBe(400);
  });
});

describe('the name pool door', () => {
  it('stores the names that pass, closes the ask, and answers counts only', async () => {
    const r = await rig();
    const id = openAsk();
    const res = await send(r, batch(id, [...GOOD, { name: 'Zz9', title: 'the Bad' }, { name: 'Skarvane', title: 'the Dread' }]));
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, stored: 2, dropped: 2 });
    expect(res.body).not.toMatch(/Skarvane|Kelvane/);
    expect(s.namePoolUnused('dark-lord').map((u) => u.joined)).toEqual(['Skarvane the Dread', 'Kelvane of the Long Night']);
    expect(s.namePoolAsk(id)).toMatchObject({ endedAt: NOW });
  });

  it('no open ask, another ask\'s character or an answered ask is not-asked, and nothing is stored', async () => {
    const r = await rig();
    for (const res of [await send(r, batch(999, GOOD))]) expect(json(res)).toMatchObject({ error: 'not-asked' });
    const id = openAsk();
    const other = await send(r, batch(id, GOOD, 'orb'));
    expect(other.statusCode).toBe(REFUSAL_STATUS['not-asked']);
    expect(poolRows()).toBe(0);
    expect((await send(r, batch(id, GOOD))).statusCode).toBe(200);
    expect(json(await send(r, batch(id, GOOD)))).toMatchObject({ error: 'not-asked' });
  });

  it('more names than an ask allows is too-many, and nothing is stored', async () => {
    const r = await rig();
    const id = openAsk();
    const many = Array.from({ length: NAME_POOL_BATCH + 1 }, (_, i) => ({ name: `Zarvane${'a'.repeat(i)}`, title: 'the Dread' }));
    const res = await send(r, batch(id, many));
    expect(res.statusCode).toBe(REFUSAL_STATUS['too-many']);
    expect(poolRows()).toBe(0);
  });

  it('a second batch for the character within the hour is pool-ceiling', async () => {
    const r = await rig();
    expect((await send(r, batch(openAsk(), GOOD))).statusCode).toBe(200);
    const res = await send(r, batch(openAsk(), [{ name: 'Morvane', title: 'the Dread' }]));
    expect(res.statusCode).toBe(REFUSAL_STATUS['pool-ceiling']);
    expect(json(res)).toMatchObject({ error: 'pool-ceiling' });
    expect(poolRows()).toBe(2);
  });

  it('a private name never enters the pool through the door, a run of separators and a run row included (review 4890 F1, 4898 F1)', async () => {
    // A fixture list under a test key, carrying "Zz-Alpha" as an exact name, "Zz-Delta" as a run row built as the upload door
    // builds one, and the matcher's canary it requires.
    const key = 'k'.repeat(32);
    const entries = [entryOf(CANARY, 'part', key), entryOf('Zz-Alpha', 'exact', key), ...entriesOf('Zz-Delta', 'run', key)];
    const list: PoolListRead = { state: 'list', list: { key, entries }, generation: 2 };
    const r = await rig({ list: () => list });
    const id = openAsk();
    const res = await send(r, batch(id, [{ name: 'Zz-Alpha', title: 'the Dread' }, { name: 'Zz--Alpha', title: 'the Dread' },
      { name: 'Kel Zz', title: 'Alpha' }, { name: 'Zz Delta', title: 'the Dread' }, { name: 'Kel', title: 'Zz--Delta' },
      { name: 'Zz Delta', title: 'Kel' }, { name: 'Skarvane', title: 'the Dread' }]));
    expect(json(res)).toEqual({ ok: true, stored: 1, dropped: 6 });
    expect(s.namePoolUnused('dark-lord').map((u) => u.joined)).toEqual(['Skarvane the Dread']);
  });

  it('an unreadable list stores no name, still closes the ask, and answers every name dropped', async () => {
    const r = await rig({ list: () => ({ state: 'unreadable' }) });
    const id = openAsk();
    const res = await send(r, batch(id, GOOD));
    expect(json(res)).toEqual({ ok: true, stored: 0, dropped: 2 });
    expect(poolRows()).toBe(0);
    expect(s.namePoolAsk(id)).toMatchObject({ endedAt: NOW });
  });

  it('a body outside its shape is bad-request, and a server with no coordination store is unavailable', async () => {
    const r = await rig();
    const id = openAsk();
    expect((await send(r, { askId: id, character: 'dark-lord', names: 'Skarvane' })).statusCode).toBe(400);
    const down = await rig({ coordUp: false });
    expect((await send(down, batch(id, GOOD))).statusCode).toBe(REFUSAL_STATUS.unavailable);
  });
});
