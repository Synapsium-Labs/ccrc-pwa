// Overlord wave 359 (ticket renewal-hung-act-deadline): a characterization of today's lane, not a fix. The generations lane
// runs one flight at a time (`laneSchedule.ts`'s `generations` row: `skip`, no `staleAfterMs`), and a flight is the pass and
// then its acts, one after another (`watch.ts#sweepGenerations`, `renewalActs.ts#runRenewalActs`). So while one `renew`
// call hangs, no pass runs, and every deadline that falls due meanwhile is judged only by the first pass after the call
// returns. These cases pin how late, through the real lane row, the real pass and the real acts, on the fake clock, with a
// host whose `renew` hangs for the bound of one renewal call over the agent link and then answers.
//
// The hang is the CALL's worst bound only: the runner's bound for `hibernate --roll` (`timeoutMsFor`) and the client's slack
// over it (the agent usually answers at the bound itself, 5 s sooner; see `HUNG_CALL_MS`).
// What can wait ahead of the call (the coordination serialiser and the session's queue, `renewalWiring.ts#renewalHostOf`'s
// `around`) adds to it in the live lane and is not modelled here; the task note
// (`docs/superpowers/programs/overlord/renewal-hung-act-deadline.md`) sums the chain. Green on today's code. What this suite
// guards is the row's one-flight rule: a row whose flights may overlap (`flight: 'none'`) turns the late rows red. Its
// `flight` is the pass and then the acts, as `sweepGenerations` composes them; it does not run `sweepGenerations` itself, so a
// change that splits judgement from the acts there (a second row, an act queue) leaves this suite green until its flight is
// rewritten to drive the real sweep.
// A real coord.db, the fake time ports, a fake registry and a fake port; nothing here reaches the fleet.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE, type GenView } from '../src/continuity/generationMachine.js';
import { generationsPass, type EmptyTries, type GenReadings, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import type { DeliverResult, ReceiptRead, RenewalPrompt, RenewResult, SessionHost } from '../src/continuity/sessionHost.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import { LaneRunner } from '../src/laneRunner.js';
import { CLIENT_TIMEOUT_SLACK_MS, timeoutMsFor } from '../src/remote/runner.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { RENEWAL_LANE_PERIOD_MS, STATE_DEADLINE_S } from '../../shared/continuity.js';
import { fakeTime, FAKE_T0 } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const A = 'lane-a-project-a';   // the coordinator whose renewal hangs
const B = 'lane-b-project-b';   // another coordinator, in a timed state whose deadline falls inside the hang
const UA = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const UB = '33333333-3333-4333-8333-333333333333';
/** The watcher's tick (`FleetWatcher`'s default `intervalMs`): the lane runner is asked on every tick and runs when due. */
const TICK_MS = 2_000;
/** One renewal call's worst bound over the agent link. The runner keys `hibernate --roll` to its own row (300 s), and the agent
 *  clamps its exec there too: when its `execFile` kills ccd and the pipes close, the agent answers at about 300 s (`killed`,
 *  which the adapter reads as `unreachable`). When that answer does not come (ccd outlives the SIGTERM, or a child of it holds
 *  its pipes open), the server gives up on the request at the row plus the slack, answering `ran: false` (`timeout`), which
 *  the adapter reads as `unreachable` too. The hang here is that worst case, 305 s. */
const HUNG_CALL_MS = timeoutMsFor('ccd', ['hibernate', A, '--roll', '--fresh']) + CLIENT_TIMEOUT_SLACK_MS;

const usage = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
const FREE: DrainRead = { held: false };
/** A coordinator past its hard cap (260k of a 1M window) and drained: its walk goes active, draining, clearing. */
const hardCap: GenReadings = {
  usage: usage(260_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' },
  behind: { kind: 'measured', value: false }, drain: FREE,
};

type Timed = 'draining' | 'checkpointed' | 'clearing' | 'carded' | 'probing';
interface Step { readonly id: number; readonly from: string; readonly to: string; readonly at: number }

/** The world: the store, the clock, a lane runner on the real `generations` row, and a host whose `renew` of A hangs. */
function world(hang: { answer: RenewResult; landsStart: boolean } | null) {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-hung-act-'), '.ccrc', 'coord.db')));
  s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active'), ('prog-b', 'Q', 1, 'active')");
  const run = s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES (?, 1, 2, ?, 'working', ?, 1, 'work')");
  run.run('prog-a', 'project-a', A);
  run.run('prog-b', 'project-b', B);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const wall = (): number => t.ports.clock.wall();
  const registry: RegistryFacts[] = [
    { id: A, uuid: UA[0]!, lane: 'lane-a', child: { kind: 'none' } },
    { id: B, uuid: UB, lane: 'lane-b', child: { kind: 'none' } },
  ];
  let reports = 0;
  const start = (sessionId: string, uuid: string): number => {
    reports += 1;
    const r = s.insertStart({ sessionId, reportId: `r-${reports}`, uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: 'inc-1',
      reportedAt: wall(), receivedAt: wall() });
    if (!r.ok) throw new Error('start not recorded');
    const i = registry.findIndex((x) => x.id === sessionId);
    registry[i] = { ...registry[i]!, uuid };
    return r.id;
  };

  // Every committed step, with the time the lane wrote it: a judgement's time is its step's `now`.
  const steps: Step[] = [];
  const coord = new Proxy(s, {
    get(target, prop) {
      if (prop === 'stepGeneration') {
        return (...a: Parameters<CoordStore['stepGeneration']>) => {
          const r = target.stepGeneration(...a);
          if (r.changed) steps.push({ id: a[0], from: a[1].state, to: (a[2] as GenView).state, at: a[4] });
          return r;
        };
      }
      const v: unknown = Reflect.get(target, prop, target);
      return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(target) : v;
    },
  });

  // The hung call: answered by the tick loop once the clock reaches its end. Every other call answers at once.
  const hung: Array<{ due: number; answer: () => void }> = [];
  const renews: Array<{ id: string; at: number }> = [];
  const host: SessionHost = {
    async renew(id: string): Promise<RenewResult> {
      renews.push({ id, at: wall() });
      if (id !== A || hang === null) { start(id, id === A ? UA[1]! : '44444444-4444-4444-8444-444444444444'); return { kind: 'started' }; }
      return new Promise<RenewResult>((resolve) => {
        hung.push({ due: wall() + HUNG_CALL_MS, answer: () => { if (hang.landsStart) start(A, UA[1]!); resolve(hang.answer); } });
      });
    },
    async deliver(_id: string, _p: RenewalPrompt): Promise<DeliverResult> { return { kind: 'sent' }; },
    async contextUsage(): Promise<never> { throw new Error('not read by the acts'); },
    async receipt(): Promise<ReceiptRead> { return { kind: 'none' }; },
  };

  const deps: GenerationsDeps = { coord, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: () => {}, retried: new Set<number>(),
    emptyTries: new Map() as EmptyTries };
  const live = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const genOf = (id: string): GenRow => live().find((g) => g.identity === id)!;
  const pass = (readings: (g: GenRow) => GenReadings | undefined) => {
    const m = new Map<number, GenReadings>();
    for (const g of live()) { const r = readings(g); if (r !== undefined) m.set(g.id, r); }
    return generationsPass(deps, { registry, readings: m, listedAt: wall() + 1, canRenew: true });
  };
  const actsMemo = new Set<string>();
  // One flight as `sweepGenerations` runs it: the pass, then (live) its acts, awaited inside the flight.
  const flight = async (): Promise<void> => {
    const p = pass((g) => (g.identity === A ? hardCap : undefined));
    if (p.live && p.planned.length > 0) {
      await runRenewalActs({ coord, host, now: wall, log: () => {}, memo: actsMemo, mail: () => true }, p.planned);
    }
  };
  const lanes = new LaneRunner(t.ports.clock, undefined, () => {});
  const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise<void>((r) => { setImmediate(r); }); };
  /** One watcher tick: the clock moves, a hung call whose end has come answers, and the lane is asked to run. */
  const tick = async (): Promise<void> => {
    t.advance(TICK_MS);
    for (const h of hung.splice(0).filter((x) => { if (x.due <= wall()) return true; hung.push(x); return false; })) h.answer();
    await settle();
    void lanes.run('generations', flight);
    await settle();
  };

  // Both coordinators minted and proven, as a server that has run a while holds them.
  start(A, UA[0]!); start(B, UB);
  pass(() => undefined);
  for (const g of live()) if (!s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, wall()).changed) throw new Error('not stepped');
  return { s, t, wall, steps, renews, live, genOf, lanes, flight, tick, settle };
}
type World = ReturnType<typeof world>;

/** Put B in `state`, entered so that its deadline falls `afterMs` after the lane's next pass (the deadline is set once on entry,
 *  so it is placed as the entry would have placed it). `clearing` stands as a try already answered and waiting for its start. */
function placeB(w: World, state: Timed, deadlineAt: number): GenRow {
  const g = w.genOf(B);
  const enteredAt = deadlineAt - STATE_DEADLINE_S[state] * 1_000;
  const clearing = state === 'clearing';
  w.s.db.prepare("UPDATE continuity_generations SET state = ?, walk = 'live', walkClass = 'hard', enteredAt = ?, deadlineAt = ?, attempts = ?, hostEnded = ? WHERE id = ?")
    .run(state, enteredAt, deadlineAt, clearing ? 1 : 0, clearing ? 1 : 0, g.id);
  if (clearing) {
    const key = { generationId: g.id, episode: enteredAt, try: 1 };
    if (!w.s.claimRenewCall(key, enteredAt).ok) throw new Error('claim');
    w.s.answerRenewCall(key, 'started');
  }
  return w.genOf(B);
}

/** Run ticks until `until` (relative to the first lane pass). */
async function runTo(w: World, base: number, until: number): Promise<void> {
  while (w.wall() - base < until) await w.tick();
}

/** The first pass after the hung call, and how late it judged B's `state` deadline. */
async function lateness(state: Timed, hang: boolean): Promise<{ judgedAt: number; late: number; to: string; renewAt: number }> {
  const w = world(hang ? { answer: { kind: 'unreachable', detail: 'timeout' }, landsStart: false } : null);
  // P1 at base: A active and due goes draining. P2 one lane period later: A drained goes clearing, and its renew is called.
  void w.lanes.run('generations', w.flight);
  await w.settle();
  const base = w.wall();
  expect(w.genOf(A).state).toBe('draining');
  // B's deadline falls 1 ms after P2 reads the clock, the latest the pass before the hang can just miss it.
  const b = placeB(w, state, base + RENEWAL_LANE_PERIOD_MS + 1);
  await runTo(w, base, RENEWAL_LANE_PERIOD_MS);
  expect(w.genOf(A).state).toBe('clearing');
  await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 4 * TICK_MS);
  // The step that leaves the state (carded's re-nudge at its nudge point is a step that keeps it).
  const judged = w.steps.find((x) => x.id === b.id && x.from === state && x.to !== state);
  if (judged === undefined) throw new Error(`B's ${state} deadline was never judged`);
  return { judgedAt: judged.at - base, late: judged.at - b.deadlineAt!, to: judged.to, renewAt: w.renews.find((r) => r.id === A)!.at - base };
}

describe('a hung renew delays every deadline judged after it (wave 359, today\'s lane pinned)', () => {
  it('the worst bound of one renewal call over the agent link is 305 s: the runner\'s 300 s row for --roll and the client\'s 5 s slack', () => {
    expect(HUNG_CALL_MS).toBe(305_000);
    // The renewal's call is keyed on the flag, as the roll's is; without it a hibernate keeps the flat 90 s default.
    expect(timeoutMsFor('ccd', ['hibernate', A])).toBe(90_000);
  });

  // Each timed state on another generation, with its deadline 1 ms after the pass that starts the hung call. With no hang the
  // next pass, one lane period later, judges it; with the hang the first pass after the call's answer does.
  const ROWS: ReadonlyArray<readonly [Timed, string]> = [
    ['draining', 'active'], ['checkpointed', 'clearing'], ['clearing', 'degraded'], ['carded', 'degraded'], ['probing', 'degraded'],
  ];
  for (const [state, to] of ROWS) {
    it(`${state} (${STATE_DEADLINE_S[state]} s): judged one lane period late with no hang, and 305 s plus up to one tick late behind the hung call (1 s on this grid)`, async () => {
      const calm = await lateness(state, false);
      expect(calm).toMatchObject({ to, late: RENEWAL_LANE_PERIOD_MS - 1, judgedAt: 2 * RENEWAL_LANE_PERIOD_MS, renewAt: RENEWAL_LANE_PERIOD_MS });
      const hung = await lateness(state, true);
      // The call starts at P2 (30 s) and answers at 335 s; the tick at 336 s finds the flight over and the lane due. The 1 s
      // past the answer is this grid's phase (the answer falls between ticks); live it is anywhere below one tick.
      expect(hung).toMatchObject({ to, judgedAt: RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 1_000, renewAt: RENEWAL_LANE_PERIOD_MS });
      expect(hung.late).toBe(HUNG_CALL_MS + 1_000 - 1);
      // Whatever the state's own seconds, the lateness is the hang's, not the state's: draining's 120 s and carded's 45 s alike.
      expect(hung.late).toBeGreaterThan(STATE_DEADLINE_S[state] * 1_000);
    });
  }

  it('no pass runs while the call hangs: every tick in between is refused by the lane\'s one flight', async () => {
    const w = world({ answer: { kind: 'unreachable', detail: 'timeout' }, landsStart: false });
    void w.lanes.run('generations', w.flight);
    await w.settle();
    const base = w.wall();
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS);   // P2: the call starts
    const before = w.steps.length;
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS - TICK_MS);
    expect(w.steps.length).toBe(before);
    expect(w.lanes.inFlight('generations')).not.toBeNull();
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + TICK_MS);
    expect(w.lanes.inFlight('generations')).toBeNull();
  });

  it('the renewal\'s own generation: a call that outlasts clearing\'s 90 s is judged only after it returns, and a timeout then degrades it', async () => {
    const w = world({ answer: { kind: 'unreachable', detail: 'timeout' }, landsStart: false });
    void w.lanes.run('generations', w.flight);
    await w.settle();
    const base = w.wall();
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS);
    const a = w.genOf(A);
    expect(a).toMatchObject({ state: 'clearing', attempts: 1, hostEnded: false });
    expect(a.deadlineAt! - base).toBe(RENEWAL_LANE_PERIOD_MS + STATE_DEADLINE_S.clearing * 1_000);   // 120 s
    // At 120 s, and at every tick to the call's end, nothing is judged: the generation still reads clearing, try 1.
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS - TICK_MS);
    expect(w.genOf(A)).toMatchObject({ state: 'clearing', attempts: 1, hostEnded: false });
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 4 * TICK_MS);
    const mine = w.steps.filter((x) => x.id === a.id && x.at > base + RENEWAL_LANE_PERIOD_MS);
    // The call ends 215 s past the deadline and the act feeds its answer at the 336 s tick, 216 s past it (the act's compare-and-set reads state, episode and try, and no
    // deadline): `unreachable` is a failure after the first half, so clearing again with try 2 owed. The pass at the next tick
    // then judges the deadline: the half stands (no process reading here), so it degrades rather than going back.
    expect(mine.map((x) => [x.from, x.to, x.at - base])).toEqual([
      ['clearing', 'clearing', RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 1_000],
      ['clearing', 'degraded', RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 1_000],
    ]);
    expect(mine[1]!.at - a.deadlineAt!).toBe(HUNG_CALL_MS - STATE_DEADLINE_S.clearing * 1_000 + 1_000);   // 216 s late
    // The owed try 2 is never made: the deadline moved the generation out of clearing first.
    expect(w.renews.filter((r) => r.id === A)).toHaveLength(1);
  });

  it('the renewal\'s own generation: a call that succeeds late is honoured, past its deadline, and the fresh start renews it', async () => {
    const w = world({ answer: { kind: 'started' }, landsStart: true });
    void w.lanes.run('generations', w.flight);
    await w.settle();
    const base = w.wall();
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS);
    const a = w.genOf(A);
    await runTo(w, base, RENEWAL_LANE_PERIOD_MS + HUNG_CALL_MS + 4 * TICK_MS);
    // `started` is fed as the first half (host-ended) at the 336 s tick, 216 s past the deadline; the start it landed then mints n=2 at the next pass,
    // which ends n=1 as renewed before its deadline is read.
    expect(w.s.db.prepare('SELECT outcome FROM continuity_generations WHERE id = ?').get(a.id)).toEqual({ outcome: 'renewed' });
    expect(w.genOf(A)).toMatchObject({ n: 2, state: 'carded' });
    expect(w.steps.filter((x) => x.id === a.id).map((x) => x.to)).not.toContain('degraded');
  });
});
