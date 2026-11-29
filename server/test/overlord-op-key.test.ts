// Overlord W2, act rows A part two (plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md` §5, Table 3, Tasks A4
// and A5): the operation key through the real gate runner. A real fixture coord.db holds the act key, the counter, the fence
// refusals and the act rows; the act rows are written by the act store's one writer through a journal double (the writers have no
// production caller: this file is not in `server/src`). The lookup is the composed port (`overlordCeilingWiring.ts#opKeyPort`) over
// the real store unless a case binds a double. Neutral names, fixture homes only.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { actKeyOf, issueActKey } from '../src/continuity/actKeyStore.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { overlordGateRun, type OverlordGateDeps, type WitnessCheck } from '../src/coord/overlordGateRun.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from '../src/coord/overlordGateStore.js';
import { opKeyPort } from '../src/coord/overlordCeilingWiring.js';
import { writeActInTx, type ActJournalPort, type ActWrite } from '../src/coord/overlordActsStore.js';
import * as opKeyModule from '../src/coord/overlordOpKey.js';
import { heldKeyAnswer, opCallSha256 } from '../src/coord/overlordOpKey.js';
import { insertHookReport, unwitnessedCountedSince } from '../src/continuity/hookReportStore.js';
import { witnessPorts } from '../src/continuity/witnessPorts.js';
import { DOOR_WITNESS_CAP } from '../src/ccdargv.js';
import { NO_LADDER_AUTHORITY } from '../src/coord/overlordAuthorityJournal.js';
import type { WitnessVerdict } from '../src/coord/overlordGate.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, OP_KEY_HEADER, WITNESS_KEY_HEADER } from '../../shared/continuity-door.js';
import { heldKeyAnswerCases, opCallSha256Cases, opKeyLookedCases, opKeyVerdictCases } from './sim/overlordOpKeySets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { allowFor } from './actCases.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import * as mayAct from '../src/coord/overlordMayAct.js';

const NOW = 1_800_000_000_000;
const BODY = 'lane-a-overlord';
const INC = 'inc-1';
const DESIGNATED = {
  kind: 'designated', sessionId: BODY, term: 1,
  row: { bound: { sessionId: BODY, generation: INC }, pending: null, term: 1, designatedTerm: 1 },
} as unknown as DesignationRead;
const WITNESSED: WitnessVerdict = { kind: 'witnessed', witnessId: 7 };
const K1 = '0123456789abcdef0123456789abcdef';
const K2 = 'fedcba9876543210fedcba9876543210';
const CALL = { byId: BODY, byUuid: 'u-1', note: 'x' };

describe('the deciders: the shared oracles (the mutation floor runs the same cases)', () => {
  for (const cases of [opKeyVerdictCases, opKeyLookedCases, heldKeyAnswerCases, opCallSha256Cases]) {
    for (const [name, fn] of Object.entries(cases(opKeyModule))) it(name, fn);
  }
});

let s: CoordStore;
let seq = 0;
beforeAll(() => { s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-opkey-'), '.ccrc', 'coord.db'))); });
afterAll(removeTmpFixtures);
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const t of ['overlord_fence_refusals', 'continuity_witness_checks', 'continuity_hook_reports', 'overlord_acts', 'overlord_sequence']) s.db.exec(`DELETE FROM ${t}`);
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

const hex = (t: string): string => createHash('sha256').update(t).digest('hex');
/** The overlord identity's next live, active generation with its own act key. */
function fresh(): { gen: GenRow; key: string; startAt: number } {
  seq += 1;
  const key = hex(`key-${seq}`);
  const startAt = NOW + seq;
  const r0 = s.insertStart({ sessionId: BODY, reportId: `rk-${seq}`, uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: startAt, receivedAt: startAt, doorNonceSha256: null });
  if (!r0.ok) throw new Error('start not recorded');
  const live = s.liveGenerations();
  if (!live.ok) throw new Error(live.detail);
  const old = live.rows.find((g) => g.identity === 'overlord');
  const mint: MintInput = { identity: 'overlord', sessionId: BODY, role: 'coordinator', term: 1, rowIncarnation: null, startId: r0.id,
    startReportedAt: startAt, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 5_000 + seq,
    proc: `pk${seq}`, now: NOW };
  const m = s.mintGeneration(mint, old === undefined ? null : genExpectOf(old), true);
  if (!m.ok) throw new Error('not minted');
  s.db.prepare("UPDATE continuity_generations SET state = 'active' WHERE id = ?").run(m.id);
  const after = s.liveGenerations();
  if (!after.ok) throw new Error(after.detail);
  const gen = after.rows.find((g) => g.id === m.id)!;
  const issued = issueActKey(s.db, { generationId: gen.id, nonceSha256: hex(`kn-${seq}`), keySha256: hex(key), issuedAt: NOW });
  if (!issued.ok) throw new Error('key not issued');
  return { gen, key, startAt };
}
const storedCounter = (g: GenRow): number => {
  const r = actKeyOf(s.db, g.id);
  if (!r.ok || r.value === 'none') throw new Error('no row');
  return r.value.counter;
};

/** A journal double that runs the apply inside its call, as the act journal will. */
const JOURNAL: ActJournalPort = {
  appendInTx(_db, records, apply) {
    try { apply(); } catch (e) { return { ok: false, error: 'journal-append', detail: e instanceof Error ? e.message : String(e) }; }
    return { ok: true, sequence: records.length };
  },
};
let target = 100;
/** One act row, as a door would write it after the gate passed: its op key, door and call hash, under the session's generation,
 *  with a fresh allow the may-act decider minted for exactly that write (#3759: the writer refuses one it did not mint, and each
 *  allow is spent once), as the act store suite mints its own. */
function actInput(o: { gen: GenRow; opKey: string; door: string; id?: string; body?: unknown; session?: string; naturalId?: number }): ActWrite {
  const naturalId = o.naturalId ?? ++target;
  const base: Omit<ActWrite, 'allow'> = {
    kind: 'acknowledge', effect: null, programme: null, cell: 'allow', state: 'done', target: { kind: 'message', id: naturalId, revision: 0 },
    targets: [{ kind: 'message', id: String(naturalId), revision: 0 }],
    requestId: null, widens: null, opens: null, summary: 'acknowledged', why: 'read', authority: 'own', actor: serverActorOf('lane-a'),
    identityStrength: 'attributed', isolation: 'shared-user', fence: { term: 1, generationId: o.gen.id, model: null, lane: null },
    op: { key: o.opKey, door: o.door, callSha256: opCallSha256(o.door, { door: o.door, id: o.id ?? '7' }, o.body ?? CALL)!, sessionId: o.session ?? BODY },
    checks: [], journalHighest: null,
  };
  const allow = allowFor(mayAct, { act: base.kind, effect: base.effect, programme: null, cell: base.cell,
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId });
  return { ...base, allow };
}
function writeAct(o: Parameters<typeof actInput>[0]): { id: number } {
  const w = tx(s.db, () => writeActInTx(s.db, JOURNAL, actInput(o), NOW));
  if (!w.ok) throw new Error(`the fixture act was not written: ${w.error}`);
  return { id: w.act.id };
}

interface Rig { app: FastifyInstance; witnessCalls: () => number; checks: WitnessCheck[]; lookups: () => number }
async function rig(over: Partial<OverlordGateDeps> = {}): Promise<Rig> {
  let witnessCalls = 0;
  let lookups = 0;
  const checks: WitnessCheck[] = [];
  const real = opKeyPort(s);
  const deps: OverlordGateDeps = {
    identity: {
      session: async (sessionId, uuid) => ({ ok: true, sessionId, uuid, actor: { kind: 'session', subject: sessionId } as never }),
      incarnation: async () => ({ kind: 'measured', incarnation: INC }) as never,
    },
    designation: () => DESIGNATED,
    authority: () => ({ kind: 'coherent' }),
    ladder: () => ({ kind: 'read', rung: { rung: 'full', operatorRung: 'full', binding: [], readBy: [] } }),
    generations: () => s.liveGenerations(),
    continuityLive: () => true,
    cardRead: () => ({ ok: true, read: { current: true } as never }),
    actKey: (g, k) => actKeyFact(s.db, g, k),
    counter: (g, c) => advanceCounterGuarded(s.db, g, c),
    witness: () => { witnessCalls += 1; return WITNESSED; },
    recordWitness: (c) => { checks.push(c); return true; },
    recordFenceRefusal: (r) => { recordFenceRefusal(s.db, r); },
    serverWords: () => ['continuity-v1', 'timers-v1', 'overlord-v1'],
    now: () => NOW + 900,
    opKey: (sid, gid, k) => { lookups += 1; return real(sid, gid, k); },
    ...over,
  };
  const run = overlordGateRun(deps);
  const app = Fastify({ logger: false });
  apps.push(app);
  app.post('/gate/:door/:id', async (req, reply) => {
    const g = await run(req, reply, (req.params as { door: string }).door, { sessionId: BODY, uuid: 'u-1', uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    return { ok: true, gate: g.kind };
  });
  // A test door that writes its act after the gate passed, as act doors will (no production caller exists): the writer's two
  // holder answers mapped through `heldKeyAnswer` (F8).
  app.post('/race/:door/:id', async (req, reply) => {
    const door = (req.params as { door: string }).door;
    const g = await run(req, reply, door, { sessionId: BODY, uuid: 'u-1', uuidField: 'byUuid' });
    if (g.kind !== 'pass' || g.generation === null) return reply;
    const q = req.query as { natural?: string };
    const live = s.liveGenerations();
    const gen = live.ok ? live.rows.find((r) => r.id === g.generation!.id)! : (null as never);
    const w = tx(s.db, () => writeActInTx(s.db, JOURNAL, actInput({ gen, opKey: String(req.headers[OP_KEY_HEADER]), door, id: (req.params as { id: string }).id,
      body: req.body, naturalId: q.natural === undefined ? undefined : Number(q.natural) }), NOW));
    if (w.ok) return { ok: true, act: w.act };
    if (w.error === 'op-key-taken' || w.error === 'natural-key-taken') {
      const a = heldKeyAnswer({ error: w.error, holder: w.holder });
      return a.kind === 'replay' ? { ok: true, replayed: true, act: a.act } : reply.code(409).send({ ok: false, error: a.word, detail: a.detail });
    }
    return reply.code(500).send({ ok: false, error: w.error });
  });
  await app.ready();
  return { app, witnessCalls: () => witnessCalls, checks, lookups: () => lookups };
}
const headers = (gen: GenRow, key: string, counter: number, opKey?: string): Record<string, string> => ({
  [ACT_KEY_HEADER]: key, [ACT_GENERATION_HEADER]: String(gen.n), [ACT_COUNTER_HEADER]: String(counter), [WITNESS_KEY_HEADER]: 'w'.repeat(64),
  ...(opKey === undefined ? {} : { [OP_KEY_HEADER]: opKey }),
});
const post = (r: Rig, door: string, h: Record<string, string>, body: unknown = CALL, id = '7', route = 'gate') =>
  r.app.inject({ method: 'POST', url: `/${route}/${door}/${id}`, headers: h, payload: body as never });
const json = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;
const fenceRows = (): string[] => (s.db.prepare('SELECT why FROM overlord_fence_refusals ORDER BY id').all() as { why: string }[]).map((f) => f.why);

describe('Table 3 through the runner', () => {
  it('row 1: a door that looks no key up ignores any key, well-formed or not, and acts as today', async () => {
    const { gen, key } = fresh();
    const r = await rig();
    for (const [door, c] of [['card-record', 1], ['timer-set', 2], ['inbox', 3]] as const) {
      const res = await post(r, door, headers(gen, key, c, door === 'timer-set' ? 'NOT-A-KEY' : K1));
      expect(res.statusCode, door).toBe(200);
      expect(json(res)).toEqual({ ok: true, gate: 'pass' });
    }
    expect(r.lookups()).toBe(0);
    expect(r.checks.map((c) => c.outcome)).toEqual(['used', 'used', 'used']);
  });
  it('row 2: an act door with a key and no row under it passes, spends its witness and records the key on the check', async () => {
    const { gen, key } = fresh();
    const r = await rig();
    const res = await post(r, 'acknowledge', headers(gen, key, 1, K1));
    expect(json(res)).toEqual({ ok: true, gate: 'pass' });
    expect(r.lookups()).toBe(1);
    expect(r.checks.map((c) => [c.outcome, c.opKey])).toEqual([['used', K1]]);
    expect(storedCounter(gen)).toBe(1);
  });
  it('an absent header reads none with NO store read, even when the lookup would throw', async () => {
    const { gen, key } = fresh();
    const r = await rig({ opKey: () => { throw new Error('the store is gone'); } });
    const res = await post(r, 'acknowledge', headers(gen, key, 1));
    expect(json(res)).toEqual({ ok: true, gate: 'pass' });
    expect(r.checks.map((c) => [c.outcome, c.opKey])).toEqual([['used', null]]);
  });
  it('row 3: an unread lookup refuses 502 unmeasured at 7k, records no fence refusal and no witness, and reads no witness', async () => {
    for (const port of [() => { throw new Error(`boom ${K1}`); }, () => ({ kind: 'unmeasured' as const, why: 'table gone' })]) {
      const { gen, key } = fresh();
      const r = await rig({ opKey: port });
      const res = await post(r, 'acknowledge', headers(gen, key, 1, K1));
      expect(res.statusCode).toBe(502);
      expect(json(res)).toMatchObject({ ok: false, error: 'unmeasured', step: '7k' });
      expect(res.body).not.toContain(K1);   // a thrown lookup's message never reaches the detail
      expect(r.checks).toEqual([]);
      expect(r.witnessCalls()).toBe(0);
      expect(fenceRows()).toEqual([]);
      expect(storedCounter(gen)).toBe(0);
    }
  });
  it('no store open: the stated default refuses a presented key, and passes a call with none', async () => {
    const { gen, key } = fresh();
    const r = await rig({ opKey: undefined });
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1, K1)))).toMatchObject({ error: 'unmeasured', step: '7k' });
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1)))).toEqual({ ok: true, gate: 'pass' });
  });
  it('a malformed key at an act door refuses 400 bad-request at 7k, never naming it, and reads nothing', async () => {
    for (const bad of ['NOT-A-KEY', K1.toUpperCase(), `${K1}0`, 'a'.repeat(64)]) {
      const { gen, key } = fresh();
      const r = await rig();
      const res = await post(r, 'acknowledge', headers(gen, key, 1, bad));
      expect(res.statusCode, bad).toBe(400);
      expect(json(res)).toMatchObject({ ok: false, error: 'bad-request', step: '7k' });
      expect(res.body).not.toContain(bad);
      expect(r.lookups()).toBe(0);
      expect(r.witnessCalls()).toBe(0);
    }
  });
  it('row 4: a hit with the same door, parameters and body replays the stored act: no witness read or spent, the counter advanced', async () => {
    const { gen, key } = fresh();
    const { id } = writeAct({ gen, opKey: K1, door: 'acknowledge' });
    const r = await rig();
    const res = await post(r, 'acknowledge', headers(gen, key, 1, K1));
    expect(res.statusCode).toBe(200);
    expect(json(res)).toMatchObject({ ok: true, replayed: true, act: { id, kind: 'acknowledge', state: 'done' } });
    expect(r.witnessCalls()).toBe(0);
    expect(r.checks).toEqual([]);
    expect(storedCounter(gen)).toBe(1);
  });
  it('a replay whose counter is not above refuses at step 7 as a fork', async () => {
    const { gen, key } = fresh();
    writeAct({ gen, opKey: K1, door: 'acknowledge' });
    const r = await rig();
    expect(json(await post(r, 'acknowledge', headers(gen, key, 2, K1)))).toMatchObject({ replayed: true });
    const res = await post(r, 'acknowledge', headers(gen, key, 2, K1));
    expect(res.statusCode).toBe(409);
    expect(json(res)).toMatchObject({ error: 'stale-generation', step: '7' });
    expect(fenceRows()).toEqual(['fork']);
  });
  it('row 5: one key with another body, another door or another :id refuses 409 op-key-reused and writes nothing', async () => {
    const { gen, key } = fresh();
    const { id } = writeAct({ gen, opKey: K1, door: 'acknowledge' });
    const r = await rig();
    const cases: [string, unknown, string][] = [['acknowledge', { ...CALL, note: 'y' }, '7'], ['notes-write', CALL, '7'], ['acknowledge', CALL, '8']];
    let c = 0;
    for (const [door, body, target] of cases) {
      c += 1;
      const res = await post(r, door, headers(gen, key, c, K1), body, target);
      expect(res.statusCode, `${door} ${target}`).toBe(409);
      expect(json(res)).toMatchObject({ ok: false, error: 'op-key-reused', step: '7k', detail: expect.stringContaining(`act ${id}`) });
      expect(res.body).not.toContain(K1);
    }
    expect(r.checks).toEqual([]);
    expect(r.witnessCalls()).toBe(0);
    expect(storedCounter(gen)).toBe(0);
    expect(fenceRows()).toEqual([]);
  });
});

describe('the scope: the session and the generation the fence has just proven', () => {
  it('a key another session used reads none here', async () => {
    const { gen, key } = fresh();
    writeAct({ gen, opKey: K1, door: 'acknowledge', session: 'lane-b-overlord' });
    const r = await rig();
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1, K1)))).toEqual({ ok: true, gate: 'pass' });
  });
  it('a key this session used in an earlier generation reads none in the new one', async () => {
    const first = fresh();
    writeAct({ gen: first.gen, opKey: K1, door: 'acknowledge' });
    const { gen, key } = fresh();
    const r = await rig();
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1, K1)))).toEqual({ ok: true, gate: 'pass' });
  });
  it('a stale generation refuses at step 7 whatever the key reads: a hit, a reuse, a malformed key or an unread lookup', async () => {
    const old = fresh();
    writeAct({ gen: old.gen, opKey: K1, door: 'acknowledge' });
    const { key } = fresh();
    for (const [opKey, port] of [[K1, undefined], ['NOT-A-KEY', undefined], [K1, () => { throw new Error('x'); }]] as const) {
      const r = await rig(port === undefined ? {} : { opKey: port });
      const res = await post(r, 'acknowledge', headers(old.gen, key, 1, opKey));
      expect(json(res)).toMatchObject({ error: 'stale-generation', step: '7' });
    }
  });
});

describe('a race past the lookup: the writer\'s two holder answers (F8)', () => {
  it('op-key-taken answers the holder as a replay; natural-key-taken refuses act-key-taken (409) naming the holder', async () => {
    const { gen, key } = fresh();
    // The lookup missed the row a concurrent call wrote: bind a lookup that reads none.
    const r = await rig({ opKey: () => ({ kind: 'none' }) });
    const held = writeAct({ gen, opKey: K1, door: 'acknowledge', naturalId: 41 });
    const replay = await post(r, 'acknowledge', headers(gen, key, 1, K1), CALL, '7', 'race');
    expect(json(replay)).toMatchObject({ ok: true, replayed: true, act: { id: held.id } });
    const taken = await r.app.inject({ method: 'POST', url: '/race/acknowledge/7?natural=41', headers: headers(gen, key, 2, K2), payload: CALL });
    expect(taken.statusCode).toBe(409);
    expect(json(taken)).toEqual({ ok: false, error: 'act-key-taken', detail: `act ${held.id} already holds this act's natural key` });
  });
});

describe('the retried witness, with the real witness store (plan question 4; known limit: no door writes an act row in W2)', () => {
  it('a write that passed and lost its answer, retried with the same key, is refused unwitnessed (retried) and not counted the first time; a third send is counted', async () => {
    const { gen, key, startAt } = fresh();
    let n = 0;
    const ports = witnessPorts({ coord: s, fleetState: () => ({ ccdVerbs: [DOOR_WITNESS_CAP] }), journal: NO_LADDER_AUTHORITY,
      clock: { wall: () => NOW + 900 }, entropy: { hex: () => { n += 1; return String(n).padStart(32, '0'); } }, push: () => {} });
    const r = await rig(ports);
    const wk = 'w'.repeat(64);
    if (!insertHookReport(s.db, BODY, { kind: 'witness', key: wk, tool: 'mcp__door__acknowledge', agentId: null, at: startAt }, startAt).ok) throw new Error('witness');
    // The first send passes (the door would act; in W2 it writes no act row, so the lookup of its key will read none).
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1, K1)))).toEqual({ ok: true, gate: 'pass' });
    // The transport's one retry: same key, same witness, the counter one above.
    const retry = await post(r, 'acknowledge', headers(gen, key, 2, K1));
    expect(retry.statusCode).toBe(409);
    expect(json(retry)).toMatchObject({ ok: false, error: 'unwitnessed', step: '7a', detail: 'no matching hook report: retried' });
    expect(unwitnessedCountedSince(s.db, BODY, 0)).toEqual({ ok: true, value: 0 });
    // The same key and witness presented again: a replay of the retry, counted.
    expect(json(await post(r, 'acknowledge', headers(gen, key, 3, K1)))).toMatchObject({ error: 'unwitnessed', detail: 'no matching hook report: retried' });
    expect(unwitnessedCountedSince(s.db, BODY, 0)).toEqual({ ok: true, value: 1 });
    // Another key on the same used witness reads used, counted.
    expect(json(await post(r, 'acknowledge', headers(gen, key, 4, K2)))).toMatchObject({ error: 'unwitnessed', detail: 'no matching hook report: used' });
    expect(unwitnessedCountedSince(s.db, BODY, 0)).toEqual({ ok: true, value: 2 });
  });
  // Departure `witness-gets-the-key-at-every-fenced-write`: a no-act door (a timer write) looks no key up, but its witness is
  // still handed the call's well-formed key. Review 4336's mutant (the key handed to the witness at act doors only) reds here.
  it('at timer-set, a no-act door, a retry under the same key also reads retried, its first not counted, with the key on both checks', async () => {
    const { gen, key, startAt } = fresh();
    let n = 0;
    const ports = witnessPorts({ coord: s, fleetState: () => ({ ccdVerbs: [DOOR_WITNESS_CAP] }), journal: NO_LADDER_AUTHORITY,
      clock: { wall: () => NOW + 900 }, entropy: { hex: () => { n += 1; return String(n).padStart(32, '0'); } }, push: () => {} });
    const r = await rig(ports);
    const wk = 'w'.repeat(64);
    if (!insertHookReport(s.db, BODY, { kind: 'witness', key: wk, tool: 'mcp__door__timer_set', agentId: null, at: startAt }, startAt).ok) throw new Error('witness');
    expect(json(await post(r, 'timer-set', headers(gen, key, 1, K1)))).toEqual({ ok: true, gate: 'pass' });
    const retry = await post(r, 'timer-set', headers(gen, key, 2, K1));
    expect(retry.statusCode).toBe(409);
    expect(json(retry)).toMatchObject({ ok: false, error: 'unwitnessed', step: '7a', detail: 'no matching hook report: retried' });
    expect(retry.body).not.toContain(K1);
    expect(unwitnessedCountedSince(s.db, BODY, 0)).toEqual({ ok: true, value: 0 });
    expect(r.lookups()).toBe(0);   // the lookup itself still ignores the key at a no-act door
    const stored = s.db.prepare('SELECT outcome, opKey FROM continuity_witness_checks ORDER BY id').all() as { outcome: string; opKey: string | null }[];
    expect(stored.map((c) => [c.outcome, c.opKey])).toEqual([['used', K1], ['unwitnessed', K1]]);
  });
  // Review 4347 F1 (fix round 2, departure `retry-prefers-its-own-spent-witness`): a call refused at step 8 leaves its witness
  // unspent; a later call with the same input (so the same witness key) passes under a fresh key and loses its answer. The retry
  // of that call must read retried and apply nothing, never take the refused call's witness.
  it('a refused call leaves an unspent witness; the retry of a later passed call with the same input reads retried and applies nothing', async () => {
    const { gen, key, startAt } = fresh();
    let n = 0;
    let cardCurrent = false;
    const ports = witnessPorts({ coord: s, fleetState: () => ({ ccdVerbs: [DOOR_WITNESS_CAP] }), journal: NO_LADDER_AUTHORITY,
      clock: { wall: () => NOW + 900 }, entropy: { hex: () => { n += 1; return String(n).padStart(32, '0'); } }, push: () => {} });
    const r = await rig({ ...ports, cardRead: () => ({ ok: true, read: { current: cardCurrent } as never }) });
    const wk = 'w'.repeat(64);
    const report = (at: number): void => {
      if (!insertHookReport(s.db, BODY, { kind: 'witness', key: wk, tool: 'mcp__door__acknowledge', agentId: null, at }, at).ok) throw new Error('witness');
    };
    const K3 = '00112233445566778899aabbccddeeff';
    report(startAt);
    // Call A: refused at step 8; its witness was read, never spent, and the counter did not move.
    expect(json(await post(r, 'acknowledge', headers(gen, key, 1, K1)))).toMatchObject({ ok: false, error: 'card-unread' });
    cardCurrent = true;
    report(startAt + 1);
    // Call B: the same input, a fresh key; it passes and spends the newest unspent witness, its own.
    expect(json(await post(r, 'acknowledge', headers(gen, key, 2, K2)))).toEqual({ ok: true, gate: 'pass' });
    expect(storedCounter(gen)).toBe(2);
    // B's answer is lost, and the door process re-sends it under K2: retried, and nothing passes.
    const retry = await post(r, 'acknowledge', headers(gen, key, 3, K2));
    expect(retry.statusCode).toBe(409);
    expect(json(retry)).toMatchObject({ ok: false, error: 'unwitnessed', step: '7a', detail: 'no matching hook report: retried' });
    expect(storedCounter(gen)).toBe(2);
    expect(unwitnessedCountedSince(s.db, BODY, 0)).toEqual({ ok: true, value: 0 });
    // A's witness still stands unspent: a first send under a key that has spent nothing still takes it.
    expect(json(await post(r, 'acknowledge', headers(gen, key, 4, K3)))).toEqual({ ok: true, gate: 'pass' });
  });
});
// Every act door's handler stops on a replay as on a refusal: `overlord-gate-census.test.ts` owns that check (the stop form), over
// the doors the derived rule names.
