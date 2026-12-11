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
import { endOverlordGeneration, genExpectOf, genViewOf, restampOverlordGeneration, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE, generationStep } from '../src/continuity/generationMachine.js';
import { generationsPass, type GenReadings, type GenerationsDeps, type PlannedAct, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { renewalActsOf } from '../src/continuity/renewalWiring.js';
import { heldCallAnswer, heldCallFeeds, preCallVerdict, renewCallHoldsSerialiser, type HeldCall, type PreCallClaims, type PreCallGeneration } from '../src/continuity/renewalPreCall.js';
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
  /** The locks held now, in the order they were taken (fix round 1, F3). */
  readonly held: () => readonly ('serial' | 'queue')[];
  /** Every ccd call the wiring made, with whether the serialiser and the session's queue were held when it was made, and the
   *  locks held then in the order they were taken. */
  readonly calls: { readonly argv: readonly string[]; readonly serial: boolean; readonly queue: boolean; readonly held: readonly string[] }[];
  /** ccd's answers for the calls to come, in order; once used up, a call rolls (`ROLLED`). */
  readonly answers: CcdResult[];
  /** The act's log lines (the wiring logs through `console.warn`). */
  readonly logs: string[];
  /** Called each time a turn asks the session's queue for its turn, with the count since the hook was set (1 = the first),
   *  before that turn is queued: a task it queues runs first (fix round 1, F2). */
  beforeQueueTurn: ((n: number) => void) | null;
  /** Answer the ccd call in flight. */
  answer(r: CcdResult): void;
  gen(): GenRow;
  /** The renew a hard trigger owes the coordinator, planned as the lane plans it; `role` overrides the planned target's role
   *  (only the act reads it), absent the stored row's role is kept (`targetOf`). */
  owedRenew(role?: 'coordinator' | 'overlord'): PlannedAct[];
  /** The renews the next lane pass plans (a retry's), with the stored row's role. */
  renewsNow(): PlannedAct[];
  /** The planned acts through the real wiring, with this world's serialiser and queue. */
  run(planned: readonly PlannedAct[]): ReturnType<ReturnType<typeof renewalActsOf>['run']>;
  claims(): { try: number; answer: string | null }[];
}

/** A coordinator at rest and proven, with a run it claims (so the runs doors have a run to answer), its generation stepped to
 *  `active`; the ccd call is held open until `answer`, or answered at once when `held` is false. With `designated`, the
 *  session is the designated Overlord before its first generation is minted, so that generation's own role is `overlord`. */
function world(held = true, designated = false): World {
  const home = mkTmp('ccrc-renew-off-serial-');
  const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  if (designated) {
    s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
      VALUES (1, '${COORD}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
  }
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
  // The locks held, in the order taken: each wrapper adds its name when its turn begins and takes it out when it ends.
  const heldNow: ('serial' | 'queue')[] = [];
  const holding = async <T>(name: 'serial' | 'queue', fn: () => Promise<T>): Promise<T> => {
    heldNow.push(name);
    try { return await fn(); } finally { heldNow.splice(heldNow.lastIndexOf(name), 1); }
  };
  const serial = <T>(fn: () => Promise<T>): Promise<T> => handle.serial(() => holding('serial', fn));
  const inner = new KeyedQueue();
  let turnsAsked = 0;
  const queue = { run: <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    if (w.beforeQueueTurn !== null) w.beforeQueueTurn(++turnsAsked);
    return inner.run(id, () => holding('queue', fn));
  } } as unknown as KeyedQueue;

  const calls: { argv: readonly string[]; serial: boolean; queue: boolean; held: readonly string[] }[] = [];
  const answers: CcdResult[] = [];
  const logs: string[] = [];
  let answerCall: ((r: CcdResult) => void) | null = null;
  const runCcd = (argv: readonly string[]): Promise<CcdResult> => {
    calls.push({ argv: [...argv], serial: heldNow.includes('serial'), queue: heldNow.includes('queue'), held: [...heldNow] });
    const next = answers.shift();
    if (next !== undefined) return Promise.resolve(next);
    if (!held) return Promise.resolve(ROLLED);
    return new Promise<CcdResult>((r) => { answerCall = r; });
  };
  const wiringDeps = {
    io: {}, cfg: { registryDir: path.join(home, '.cc-sessions') }, tmux: {}, queue, runCcd,
    fleetState: { ccdVerbs: ['hibernate', 'hibernate-fresh'] }, time: t.ports,
  } as unknown as Parameters<typeof renewalActsOf>[0];
  const w: World = {
    s, t, app, handle, serial, serialHeld: () => heldNow.includes('serial'), queue, queueHeld: () => heldNow.includes('queue'),
    held: () => [...heldNow], calls, answers, logs,
    beforeQueueTurn: null,
    answer: (r) => { const a = answerCall; answerCall = null; a?.(r); },
    gen: () => liveRows()[0]!,
    owedRenew: (role) => {
      // Two passes over the hard cap: active to draining, then (drained) draining to checkpointed to clearing, with try 1 owed.
      pass(hardCap);
      t.advance(PERIOD);
      const renews = pass(hardCap).planned.filter((p) => p.act.kind === 'renew');
      expect(renews.map((p) => p.act)).toEqual([{ kind: 'renew', try: 1 }]);
      return renews.map((p) => ({ target: role === undefined ? p.target : { ...p.target, role }, act: p.act }));
    },
    renewsNow: () => pass(hardCap).planned.filter((p) => p.act.kind === 'renew'),
    run: (planned) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')); });
      const wiring = renewalActsOf(wiringDeps, s as never, [], {} as never, async () => ({ ok: false }), serial, new Set());
      return wiring.run(planned).finally(() => warn.mockRestore());
    },
    claims: () => (s.db.prepare('SELECT try, answer FROM continuity_renew_calls ORDER BY try').all() as { try: number; answer: string | null }[])
      .map((r) => ({ try: Number(r.try), answer: r.answer })),
  };
  return w;
}

/** ccd's answer to a renewal whose old conversation came back (exit 7, `unproven`): fed as a failure after the first half, so
 *  the machine retries at once with the next try. */
const UNPROVEN: CcdResult = { ok: false, ran: true, exitCode: 7, stdout: '', stderr: 'unproven', killed: false, signal: null };

/** Try 1 made and answered `unproven`, so the generation is `clearing` on try 2 with the first half taken: the planned try 2. */
async function atTry2(w: World): Promise<PlannedAct[]> {
  w.answers.push(UNPROVEN);
  await w.run(w.owedRenew());
  expect(w.gen()).toMatchObject({ state: 'clearing', attempts: 2, hostEnded: true });
  w.t.advance(1_000);
  const renews = w.renewsNow();
  expect(renews.map((p) => p.act)).toEqual([{ kind: 'renew', try: 2 }]);
  return renews;
}

/** A go-live's restamp of the same body, as the designation store runs it: identity becomes `overlord`, nothing else moves. */
function restampGoLive(w: World): boolean {
  w.s.db.exec('BEGIN IMMEDIATE');
  try {
    const r = restampOverlordGeneration(w.s.db, COORD, 2);
    w.s.db.exec('COMMIT');
    return r.changed;
  } catch (e) { w.s.db.exec('ROLLBACK'); throw e; }
}

/** The checkpoint rows the act stored, by generation. */
const checkpoints = (w: World): number[] =>
  (w.s.db.prepare('SELECT generationId FROM continuity_checkpoints ORDER BY generationId').all() as { generationId: number }[]).map((r) => Number(r.generationId));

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

  it('the coordinator\'s claim and seal run on the serialiser and the session\'s queue, the serialiser taken first', async () => {
    // Fix round 1, F3: the order every other holder takes them in (the sleep lanes, the deps-shed pass), so no inversion.
    const w = world(false);
    const at: { what: string; held: readonly string[] }[] = [];
    const claim = w.s.claimRenewCall.bind(w.s);
    const put = w.s.putCheckpoint.bind(w.s);
    vi.spyOn(w.s, 'claimRenewCall').mockImplementation((k, now) => { at.push({ what: 'claim', held: w.held() }); return claim(k, now); });
    vi.spyOn(w.s, 'putCheckpoint').mockImplementation((cp) => { at.push({ what: 'seal', held: w.held() }); return put(cp); });
    await w.run(w.owedRenew('coordinator'));
    expect(at).toEqual([{ what: 'claim', held: ['serial', 'queue'] }, { what: 'seal', held: ['serial', 'queue'] }]);
    expect(w.calls.map((c) => c.held), 'the call: the queue alone').toEqual([['queue']]);
    await w.app.close();
  });

  it('control (the ruling on T1): the Overlord\'s renew call still holds the serialiser, so a runs door waits for it', async () => {
    const w = world();
    const acts = w.run(w.owedRenew('overlord'));
    await settle();
    expect(w.calls.map((c) => ({ verb: c.argv[0], serial: c.serial, queue: c.queue }))).toEqual([{ verb: 'hibernate', serial: true, queue: true }]);
    expect(w.calls.map((c) => c.held), 'the serialiser taken before the queue (F3)').toEqual([['serial', 'queue']]);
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

  it('control (F9): a designated Overlord\'s generation keeps the serialiser by its stored role, not an overridden target', async () => {
    const w = world(false, true);
    const planned = w.owedRenew();
    expect(planned.map((p) => p.target.role), 'the role the lane read off the stored row (targetOf)').toEqual(['overlord']);
    expect(await w.run(planned)).toMatchObject({ renewed: 1, failed: 0 });
    expect(w.calls.map((c) => c.held)).toEqual([['serial', 'queue']]);
    await w.app.close();
  });
});

describe('the pre-call re-read (wave 360, D-7552\'s step for the renewal)', () => {
  it.each(['coordinator', 'overlord'] as const)('a %s generation retired while the act waited for the serialiser is not renewed, and its claim records refused', async (role) => {
    const w = world(false);
    const planned = w.owedRenew(role);
    const genId = w.gen().id;
    // A door holds the serialiser when the act starts (as Retire does, which ends the body's generation on it).
    let release!: () => void;
    const door = w.handle.serial(async () => { await new Promise<void>((r) => { release = r; }); });
    const acts = w.run(planned);
    await settle();
    expect(retireGeneration(w), 'the door ended the generation').toBe(true);
    const step = vi.spyOn(w.s, 'stepGeneration');
    release();
    await door;
    const r = await acts;
    expect(w.calls, 'no ccd call for a generation that is gone').toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 1, failed: 0 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'refused' }]);
    // F1: a retired generation is never fed; F8: the claim turn re-reads nothing, so its claim and its checkpoint were written
    // onto the row the door had ended (the seal moved after the wait; before wave 360 it ran before it).
    expect(step, 'nothing fed to an ended generation').not.toHaveBeenCalled();
    expect(checkpoints(w), 'the checkpoint stored on the ended row').toEqual([genId]);
    await w.app.close();
  });

  it('a coordinator generation moved by a task queued on its session between the claim\'s turn and the call\'s is not renewed', async () => {
    // Fix round 1, F2: the task is queued once the claim's turn has ended, just before the call's turn is queued, so only a
    // re-read inside the call's own turn sees it (a verdict taken before that turn would call). No door writes a coordinator's
    // generation today: the task stands in for a second writer on the session's queue.
    const w = world(false);
    const planned = w.owedRenew('coordinator');
    w.beforeQueueTurn = (n) => { if (n === 2) void w.queue.run(COORD, async () => { retireGeneration(w); }); };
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
    // the pre-call re-read (and the feed's re-read after it).
    const live = w.s.liveGenerations.bind(w.s);
    const read =vi.spyOn(w.s, 'liveGenerations').mockImplementation(() => (w.claims().length === 1 ? { ok: false, detail: 'store busy' } : live()));
    const r = await w.run(planned);
    expect(w.calls).toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'refused' }]);
    // Fix round 2, F2: the feed's own re-read failed too, so nothing was fed: the log says so, the generation stands where the
    // claim left it, no try is owed (the claim is answered), and the clearing deadline decides: back, on try 1.
    expect(w.logs.some((l) => l.includes("try 1's answer was not fed: the generation could not be read"))).toBe(true);
    read.mockRestore();
    expect(w.gen()).toMatchObject({ state: 'clearing', attempts: 1, hostEnded: false });
    expect(w.renewsNow()).toEqual([]);
    expect(generationStep(genViewOf(w.gen(), true), { kind: 'deadline' }).next.state).toBe('active');
    await w.app.close();
  });

  it('F1: a one-off unreadable store on try 2 holds the call and the try is retried at once, not degraded', async () => {
    const w = world(false);
    const planned = await atTry2(w);
    // The pre-call re-read of try 2 fails once; the feed's re-read after it reads the row.
    const live = w.s.liveGenerations.bind(w.s);
    let blinded = false;
    vi.spyOn(w.s, 'liveGenerations').mockImplementation(() => {
      if (w.claims().length === 2 && !blinded) { blinded = true; return { ok: false, detail: 'store busy' }; }
      return live();
    });
    const r = await w.run(planned);
    expect(w.calls.map((c) => c.argv[0]), 'try 1 only: try 2 was held').toEqual(['hibernate']);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'unproven' }, { try: 2, answer: 'refused' }]);
    expect(w.gen(), 'fed as a ccd refusal is: the next try owed now').toMatchObject({ state: 'clearing', attempts: 3, hostEnded: true });
    expect(w.renewsNow().map((p) => p.act)).toEqual([{ kind: 'renew', try: 3 }]);
    await w.app.close();
  });

  it('F1 and F6: a go-live restamp of the same body between the turns holds try 2, and the try is retried at once', async () => {
    const w = world(false);
    const planned = await atTry2(w);
    // Try 2's claim turn is the run's first queue turn, its call turn the second.
    w.beforeQueueTurn = (n) => { if (n === 2) void w.queue.run(COORD, async () => { expect(restampGoLive(w)).toBe(true); }); };
    const r = await w.run(planned);
    expect(w.calls.map((c) => c.argv[0])).toEqual(['hibernate']);
    expect(r).toMatchObject({ renewed: 0, skipped: 1, failed: 0 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'unproven' }, { try: 2, answer: 'refused' }]);
    expect(w.gen()).toMatchObject({ identity: 'overlord', state: 'clearing', attempts: 3, hostEnded: true });
    await w.app.close();
  });

  it('F4: a held call whose claim answer cannot be written is counted failed and logged', async () => {
    const w = world(false);
    const planned = w.owedRenew('coordinator');
    w.beforeQueueTurn = (n) => { if (n === 2) void w.queue.run(COORD, async () => { retireGeneration(w); }); };
    vi.spyOn(w.s, 'answerRenewCall').mockReturnValue({ ok: false });
    const r = await w.run(planned);
    expect(w.calls).toEqual([]);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: null }]);
    expect(w.logs.some((l) => l.includes("try 1's claim could not be answered"))).toBe(true);
    await w.app.close();
  });

  // Fix round 2, F1: the held feed is keyed to the held try. A task queued between try 2's turns moves the live generation, so
  // the call is held `moved`, and the feed's own re-read finds a generation that is no longer try 2's: nothing is fed to it.
  const moves: readonly [string, (w: World) => void][] = [
    // A pass's step, through the machine: another try's failure takes it to try 3.
    ['to another try', (w) => {
      const g = w.gen();
      const next = generationStep(genViewOf(g, true), { kind: 'host-failed', afterEnd: true }).next;
      expect(w.s.stepGeneration(g.id, genExpectOf(g), next, true, w.t.ports.clock.wall()).changed).toBe(true);
    }],
    // No writer moves only these columns today: the two updates stand in for one that would (each key is checked alone).
    ['to a new episode', (w) => { w.s.db.prepare('UPDATE continuity_generations SET enteredAt = enteredAt + 1 WHERE id = ?').run(w.gen().id); }],
    ['to a state other than clearing', (w) => { w.s.db.prepare("UPDATE continuity_generations SET state = 'degraded' WHERE id = ?").run(w.gen().id); }],
  ];
  it.each(moves)('F1 (round 2): a held try 2 whose generation moved %s between the turns is not fed', async (_name, move) => {
    const w = world(false);
    const planned = await atTry2(w);
    // What the task left, and the steps written after it.
    const seen: { after: GenRow | null; steps: unknown[][] | null } = { after: null, steps: null };
    w.beforeQueueTurn = (n) => {
      if (n === 2) void w.queue.run(COORD, async () => { move(w); seen.after = w.gen(); seen.steps = vi.spyOn(w.s, 'stepGeneration').mock.calls; });
    };
    const r = await w.run(planned);
    expect(w.calls.map((c) => c.argv[0]), 'try 1 only: try 2 was held').toEqual(['hibernate']);
    expect(r).toMatchObject({ renewed: 0, skipped: 1, failed: 0 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'unproven' }, { try: 2, answer: 'refused' }]);
    expect(seen.steps, 'nothing written to the moved generation').toEqual([]);
    expect(seen.after).not.toBeNull();
    expect(w.gen(), 'the moved generation is as the task left it').toEqual(seen.after);
    expect(w.logs.some((l) => l.includes("try 2's answer was not fed: the generation moved on"))).toBe(true);
    await w.app.close();
  });

  it('F1 (round 2): a held try whose feed cannot write its step is counted failed and logged', async () => {
    const w = world(false);
    const planned = await atTry2(w);
    // The identity-only restamp holds try 2 `moved` with its keys unmoved, so the feed reaches the write, which fails.
    w.beforeQueueTurn = (n) => {
      if (n === 2) void w.queue.run(COORD, async () => { expect(restampGoLive(w)).toBe(true); vi.spyOn(w.s, 'stepGeneration').mockReturnValue({ changed: false }); });
    };
    const r = await w.run(planned);
    expect(w.calls.map((c) => c.argv[0])).toEqual(['hibernate']);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'unproven' }, { try: 2, answer: 'refused' }]);
    expect(w.gen()).toMatchObject({ identity: 'overlord', state: 'clearing', attempts: 2, hostEnded: true });
    expect(w.logs.some((l) => l.includes("try 2's answer was not written"))).toBe(true);
    await w.app.close();
  });

  it('F1 (round 2): a held `moved` try whose feed re-read cannot read the generation is counted failed, nothing fed', async () => {
    const w = world(false);
    const planned = await atTry2(w);
    // After the restamp, the first generations read (the pre-call re-read) reads the row and the second (the feed's) fails.
    const live = w.s.liveGenerations.bind(w.s);
    let readsSince = -1;
    vi.spyOn(w.s, 'liveGenerations').mockImplementation(() => {
      if (readsSince >= 0 && ++readsSince === 2) return { ok: false, detail: 'store busy' };
      return live();
    });
    w.beforeQueueTurn = (n) => { if (n === 2) void w.queue.run(COORD, async () => { expect(restampGoLive(w)).toBe(true); readsSince = 0; }); };
    const r = await w.run(planned);
    expect(readsSince, 'the pre-call re-read and the feed\'s').toBeGreaterThanOrEqual(2);
    expect(w.calls.map((c) => c.argv[0])).toEqual(['hibernate']);
    expect(r).toMatchObject({ renewed: 0, skipped: 0, failed: 1 });
    expect(w.claims()).toEqual([{ try: 1, answer: 'unproven' }, { try: 2, answer: 'refused' }]);
    expect(w.gen()).toMatchObject({ identity: 'overlord', state: 'clearing', attempts: 2, hostEnded: true });
    expect(w.logs.some((l) => l.includes("try 2's answer was not fed: the generation could not be read"))).toBe(true);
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

  it('a held call is fed when a read failed or the row moved, never when it is gone or the claim is not its own (F1)', () => {
    const held = (why: HeldCall['why']): HeldCall => ({ go: false, why, detail: 'd' });
    expect(Object.fromEntries((['unread', 'moved', 'gone', 'claim'] as const).map((why) => [why, heldCallFeeds(held(why))])))
      .toEqual({ unread: true, moved: true, gone: false, claim: false });
  });

  it('a held call answers `refused`, its reason saying it was held (F5)', () => {
    expect(heldCallAnswer({ go: false, why: 'gone', detail: 'the generation is no longer live' }))
      .toEqual({ kind: 'refused', reason: 'held before the call: the generation is no longer live' });
  });
});
