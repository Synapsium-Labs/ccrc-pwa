// Overlord wave 360 (ticket renewal-call-off-serialiser, option D of wave 359's note): the renewal's `renew` call leaves the
// coordination serialiser, as the automatic roll's did (D-7541, D-7552). The act takes its claim and its seal on the
// serialiser and the session's queue; then, in ONE turn of the session's queue, it reads its generation and its claim again
// and makes the call. The Overlord's call keeps the serialiser too (the coordinator's ruling on this wave's T1 question: its
// designation doors act on the body under the serialiser only). Task note:
// `docs/superpowers/programs/overlord/renewal-call-off-serialiser.md`.
//
// Through the real wiring (`renewalActsOf`, `ccdSessionHost`), the real coordination serialiser (`registerCoordRoutes`'
// handle, the `CoordMutex` every runs door takes), a real `KeyedQueue`, a real coord.db and the fake time ports. The ccd call
// is held open until the test answers it, so a "hung" call is a promise, never a timer; nothing here reaches the fleet.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerCoordRoutes, type CoordRoutesHandle } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Bus } from '../src/bus.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { endOverlordGeneration, genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { generationsPass, type GenReadings, type GenerationsDeps, type PlannedAct, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { renewalActsOf } from '../src/continuity/renewalWiring.js';
import { preCallVerdict, renewCallHoldsSerialiser, type PreCallClaims, type PreCallGeneration } from '../src/continuity/renewalPreCall.js';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { CcdResult } from '../src/coord/ports.js';
import type { Runner } from '../src/exec.js';
import type { UsageRead } from '../src/usage.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const PERIOD = 30_000;
const TOKEN = 'wave-360-box-token';

const usage = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
const FREE: DrainRead = { held: false };
/** A coordinator past its hard cap (260k of a 1M window) and drained: its walk goes active, draining, clearing. */
const hardCap: GenReadings = {
  usage: usage(260_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' },
  behind: { kind: 'measured', value: false }, drain: FREE,
};
/** ccd's answer to a renewal that rolled (exit 0). */
const ROLLED: CcdResult = { ok: true, ran: true, exitCode: 0, stdout: `rolled ${COORD}`, stderr: '', killed: false, signal: null };
/** Let every queued continuation run: the routes, the mutex and the queue are promise chains, and no timer is involved. */
const settle = async (): Promise<void> => { for (let i = 0; i < 200; i++) await new Promise((r) => setImmediate(r)); };

interface World {
  readonly s: CoordStore; readonly t: FakeTime; readonly app: FastifyInstance; readonly handle: CoordRoutesHandle;
  /** The serialiser as the wiring is handed it, counting its holders. */
  readonly serial: <T>(fn: () => Promise<T>) => Promise<T>;
  readonly serialHeld: () => boolean;
  readonly queue: KeyedQueue;
  readonly queueHeld: () => boolean;
  /** Every ccd call the wiring made, with whether the serialiser and the session's queue were held when it was made. */
  readonly calls: { readonly argv: readonly string[]; readonly serial: boolean; readonly queue: boolean }[];
  /** Answer the ccd call in flight. */
  answer(r: CcdResult): void;
  gen(): GenRow;
  /** The renew a hard trigger owes the coordinator, planned as the lane plans it, for the role asked (only the act reads it). */
  owedRenew(role: 'coordinator' | 'overlord'): PlannedAct[];
  /** The planned acts through the real wiring, with this world's serialiser and queue. */
  run(planned: readonly PlannedAct[]): ReturnType<ReturnType<typeof renewalActsOf>['run']>;
  claims(): { try: number; answer: string | null }[];
}

/** A coordinator at rest and proven, with a run it claims (so the runs doors have a run to answer), its generation stepped to
 *  `active`; the ccd call is held open until `answer`, or answered at once when `held` is false. */
function world(held = true): World {
  const home = mkTmp('ccrc-renew-off-serial-');
  const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(COORD);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const wall = (): number => t.ports.clock.wall();
  const registry: RegistryFacts[] = [{ id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' } }];
  let reports = 0;
  const start = (uuid: string): void => {
    reports += 1;
    const r = s.insertStart({ sessionId: COORD, reportId: `r-${reports}`, uuid, source: 'startup', model: 'claude-opus-5-5',
      rowIncarnation: 'inc-1', reportedAt: wall(), receivedAt: wall() });
    if (!r.ok) throw new Error('start not recorded');
    registry[0] = { ...registry[0]!, uuid };
  };
  const genDeps: GenerationsDeps = { coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: () => {},
    retried: new Set(), emptyTries: new Map() };
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass = (readings?: GenReadings) => {
    const m = new Map<number, GenReadings>();
    if (readings !== undefined) for (const g of liveRows()) m.set(g.id, readings);
    return generationsPass(genDeps, { registry, readings: m, listedAt: wall() + 1, canRenew: true });
  };
  start(U1);
  pass();
  const g0 = liveRows()[0]!;
  if (!s.stepGeneration(g0.id, genExpectOf(g0), GEN_ACTIVE, true, wall()).changed) throw new Error('not stepped');
  t.advance(PERIOD);

  // The coordination routes over this store: their handle's `serial` is the mutex every runs door takes.
  const noCcd: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
  const base = testDeps(home, noCcd);
  const app = Fastify();
  const handle = registerCoordRoutes(app, { ...base, coord: s, mailToken: TOKEN }, new Bus(), undefined,
    { tmux: base.tmux, queue: base.queue, readAsk: async () => null });
  let serialDepth = 0;
  const serial = <T>(fn: () => Promise<T>): Promise<T> =>
    handle.serial(async () => { serialDepth += 1; try { return await fn(); } finally { serialDepth -= 1; } });
  const inner = new KeyedQueue();
  let queueDepth = 0;
  const queue = { run: <T>(id: string, fn: () => Promise<T>): Promise<T> =>
    inner.run(id, async () => { queueDepth += 1; try { return await fn(); } finally { queueDepth -= 1; } }) } as unknown as KeyedQueue;

  const calls: { argv: readonly string[]; serial: boolean; queue: boolean }[] = [];
  let answerCall: ((r: CcdResult) => void) | null = null;
  const runCcd = (argv: readonly string[]): Promise<CcdResult> => {
    calls.push({ argv: [...argv], serial: serialDepth > 0, queue: queueDepth > 0 });
    if (!held) return Promise.resolve(ROLLED);
    return new Promise<CcdResult>((r) => { answerCall = r; });
  };
  const wiringDeps = {
    io: {}, cfg: { registryDir: path.join(home, '.cc-sessions') }, tmux: {}, queue, runCcd,
    fleetState: { ccdVerbs: ['hibernate', 'hibernate-fresh'] }, time: t.ports,
  } as unknown as Parameters<typeof renewalActsOf>[0];
  return {
    s, t, app, handle, serial, serialHeld: () => serialDepth > 0, queue, queueHeld: () => queueDepth > 0, calls,
    answer: (r) => { const a = answerCall; answerCall = null; a?.(r); },
    gen: () => liveRows()[0]!,
    owedRenew: (role) => {
      // Two passes over the hard cap: active to draining, then (drained) draining to checkpointed to clearing, with try 1 owed.
      pass(hardCap);
      t.advance(PERIOD);
      const renews = pass(hardCap).planned.filter((p) => p.act.kind === 'renew');
      expect(renews.map((p) => p.act)).toEqual([{ kind: 'renew', try: 1 }]);
      return renews.map((p) => ({ target: { ...p.target, role }, act: p.act }));
    },
    run: (planned) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const wiring = renewalActsOf(wiringDeps, s as never, [], {} as never, async () => ({ ok: false }), serial, new Set());
      return wiring.run(planned).finally(() => warn.mockRestore());
    },
    claims: () => (s.db.prepare('SELECT try, answer FROM continuity_renew_calls ORDER BY try').all() as { try: number; answer: string | null }[])
      .map((r) => ({ try: Number(r.try), answer: r.answer })),
  };
}

/** Retire's writer, as the designation store runs it: inside its own transaction (`endOverlordGeneration` opens none). */
function retireGeneration(w: World): boolean {
  w.s.db.exec('BEGIN IMMEDIATE');
  try {
    const r = endOverlordGeneration(w.s.db, COORD, w.t.ports.clock.wall());
    w.s.db.exec('COMMIT');
    return r.changed;
  } catch (e) { w.s.db.exec('ROLLBACK'); throw e; }
}

/** One runs door, as a coordinator reaches it through `ccrc-api`: the box-token open of a new run (`coordMutex.run`). */
const openRunDoor = (w: World) => w.app.inject({ method: 'POST', url: '/api/runs', headers: { 'x-ccrc-mail-token': TOKEN },
  payload: { program: 'prog-b', title: 'T', claimedBy: COORD, homeProject: 'project-a' } });

describe('the renewal\'s call is off the coordination serialiser (wave 360)', () => {
  it('a runs door that takes the coordination mutex completes while a coordinator\'s renew call hangs', async () => {
    const w = world();
    const acts = w.run(w.owedRenew('coordinator'));
    await settle();
    expect(w.calls.map((c) => c.argv[0]), 'the renew call is in flight').toEqual(['hibernate']);
    let settled = false;
    const door = openRunDoor(w).then((r) => { settled = true; return r; });
    await settle();
    expect(settled, 'the door answered while ccd still runs').toBe(true);
    expect((await door).statusCode).not.toBe(401);
    w.answer(ROLLED);
    expect(await acts).toMatchObject({ renewed: 1, failed: 0 });
    await w.app.close();
  });

  it('the coordinator\'s call is made on the session\'s queue and off the serialiser', async () => {
    const w = world(false);
    expect(await w.run(w.owedRenew('coordinator'))).toMatchObject({ renewed: 1 });
    expect(w.calls.map((c) => ({ verb: c.argv[0], serial: c.serial, queue: c.queue }))).toEqual([{ verb: 'hibernate', serial: false, queue: true }]);
    await w.app.close();
  });

  it('the coordinator\'s claim and seal run on the serialiser and the session\'s queue', async () => {
    const w = world(false);
    const at: { what: string; serial: boolean; queue: boolean }[] = [];
    const claim = w.s.claimRenewCall.bind(w.s);
    const put = w.s.putCheckpoint.bind(w.s);
    vi.spyOn(w.s, 'claimRenewCall').mockImplementation((k, now) => { at.push({ what: 'claim', serial: w.serialHeld(), queue: w.queueHeld() }); return claim(k, now); });
    vi.spyOn(w.s, 'putCheckpoint').mockImplementation((cp) => { at.push({ what: 'seal', serial: w.serialHeld(), queue: w.queueHeld() }); return put(cp); });
    await w.run(w.owedRenew('coordinator'));
    expect(at).toEqual([{ what: 'claim', serial: true, queue: true }, { what: 'seal', serial: true, queue: true }]);
    await w.app.close();
  });

  it('control (the ruling on T1): the Overlord\'s renew call still holds the serialiser, so a runs door waits for it', async () => {
    const w = world();
    const acts = w.run(w.owedRenew('overlord'));
    await settle();
    expect(w.calls.map((c) => ({ verb: c.argv[0], serial: c.serial, queue: c.queue }))).toEqual([{ verb: 'hibernate', serial: true, queue: true }]);
    let settled = false;
    const door = openRunDoor(w).then((r) => { settled = true; return r; });
    await settle();
    expect(settled, 'the door waits behind the Overlord\'s call').toBe(false);
    w.answer(ROLLED);
    await acts;
    await door;
    expect(settled).toBe(true);
    await w.app.close();
  });
});

describe('the pre-call re-read (wave 360, D-7552\'s step for the renewal)', () => {
  it.each(['coordinator', 'overlord'] as const)('a %s generation retired while the act waited for the serialiser is not renewed, and its claim records refused', async (role) => {
    const w = world(false);
    const planned = w.owedRenew(role);
    // A door holds the serialiser when the act starts (as Retire does, which ends the body's generation on it).
    let release!: () => void;
    const door = w.handle.serial(async () => { await new Promise<void>((r) => { release = r; }); });
    const acts = w.run(planned);
    await settle();
    expect(retireGeneration(w), 'the door ended the generation').toBe(true);
    release();
    await door;
    const r = await acts;
    expect(w.calls, 'no ccd call for a generation that is gone').toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 1, failed: 0 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'refused' }]);
    await w.app.close();
  });

  it('a coordinator generation moved by a task queued on its session during the act\'s claim is not renewed', async () => {
    // No door writes a coordinator's generation today: the task below stands in for a second writer, and pins that what runs on
    // the session's queue between the claim and the call is seen by the call's own turn.
    const w = world(false);
    const planned = w.owedRenew('coordinator');
    const claim = w.s.claimRenewCall.bind(w.s);
    vi.spyOn(w.s, 'claimRenewCall').mockImplementation((k, now) => {
      void w.queue.run(COORD, async () => { retireGeneration(w); });
      return claim(k, now);
    });
    const r = await w.run(planned);
    expect(w.calls).toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'refused' }]);
    await w.app.close();
  });

  it('a generation that cannot be read in the call\'s turn is not renewed, and the act counts it failed', async () => {
    const w = world(false);
    const planned = w.owedRenew('coordinator');
    // Once the try is claimed, the generations read fails: the claim and the seal read no live row, so the read that fails is
    // the pre-call re-read.
    const live = w.s.liveGenerations.bind(w.s);
    vi.spyOn(w.s, 'liveGenerations').mockImplementation(() => (w.claims().length === 1 ? { ok: false, detail: 'store busy' } : live()));
    const r = await w.run(planned);
    expect(w.calls).toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'refused' }]);
    await w.app.close();
  });

  it('control: an unmoved generation is renewed, its claim answered started', async () => {
    const w = world(false);
    expect(await w.run(w.owedRenew('coordinator'))).toMatchObject({ renewed: 1, skipped: 0, failed: 0 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'started' }]);
    expect(w.gen()).toMatchObject({ state: 'clearing', hostEnded: true, attempts: 1 });
    await w.app.close();
  });
});

describe('the call\'s two rules (L1, `renewalPreCall.ts`)', () => {
  it('only the Overlord\'s call keeps the serialiser (the ruling on T1), for every role there is', () => {
    expect(Object.fromEntries(FLEET_ROLE_NAMES.map((r) => [r, renewCallHoldsSerialiser(r)])))
      .toEqual(Object.fromEntries(FLEET_ROLE_NAMES.map((r) => [r, r === 'overlord'])));
  });

  const T = { genId: 7, identity: COORD, sessionId: COORD, episode: 1000, try: 2 };
  const G = { id: 7, identity: COORD, sessionId: COORD, state: 'clearing', enteredAt: 1000, attempts: 2 };
  const live = (over: Partial<typeof G> = {}): PreCallGeneration => ({ kind: 'live', g: { ...G, ...over } });
  const mine: PreCallClaims = { ok: true, calls: [{ try: 1, answer: 'unreachable' }, { try: 2, answer: null }] };
  const rows: [string, PreCallGeneration, PreCallClaims, ReturnType<typeof preCallVerdict>][] = [
    ['the claimed generation, its try unanswered', live(), mine, { go: true }],
    ['the generation could not be read', { kind: 'unread', detail: 'x' }, mine, { go: false, why: 'unread', detail: 'the generation could not be read (x)' }],
    ['the generation is no longer live', { kind: 'gone' }, mine, { go: false, why: 'gone', detail: 'the generation is no longer live' }],
    ['another generation id', live({ id: 8 }), mine, { go: false, why: 'moved', detail: `the generation is now ${COORD}'s on ${COORD}` }],
    ['a restamped identity', live({ identity: 'overlord' }), mine, { go: false, why: 'moved', detail: `the generation is now overlord's on ${COORD}` }],
    ['another session', live({ sessionId: 'lane-b-project-b' }), mine, { go: false, why: 'moved', detail: `the generation is now ${COORD}'s on lane-b-project-b` }],
    ['no longer clearing', live({ state: 'carded' }), mine, { go: false, why: 'moved', detail: 'the generation moved on (carded, try 2)' }],
    ['another episode', live({ enteredAt: 2000 }), mine, { go: false, why: 'moved', detail: 'the generation moved on (clearing, try 2)' }],
    ['another try', live({ attempts: 3 }), mine, { go: false, why: 'moved', detail: 'the generation moved on (clearing, try 3)' }],
    ['the claims could not be read', live(), { ok: false, detail: 'y' }, { go: false, why: 'unread', detail: 'the claim could not be read (y)' }],
    ['no claim for this try', live(), { ok: true, calls: [{ try: 1, answer: null }] }, { go: false, why: 'claim', detail: 'no claim stands for try 2' }],
    ['this try already answered', live(), { ok: true, calls: [{ try: 2, answer: 'started' }] }, { go: false, why: 'claim', detail: 'try 2 was already answered (started)' }],
  ];
  it.each(rows)('%s', (_name, gen, claims, want) => {
    expect(preCallVerdict(T, gen, claims)).toEqual(want);
  });
});
