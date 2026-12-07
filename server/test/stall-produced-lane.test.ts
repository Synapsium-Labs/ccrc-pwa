// The produced clock's lane (collaboration 6.1 A; plan 2026-12-05-overlord-collab-produced-clock, Tasks 6 and 7).
// `producedPass` is the one call `judgeStall` makes where it called `stallVerdict` alone. In shadow it answers today's
// verdict from today's input and records, in the feed, where the produced clock would have rung sooner (and where that ring
// would have been false); live it hands the verdict the produced start as data (`StallInput.producedFrom`).
//
// Two idioms. The first block runs the real lane through `sweepStalls` (the rig is `stall-sweep.test.ts`'s, copied: its
// helpers are local to that file): a worker nudged at 1 h 45 min whose turn that read the nudge ended at 1 h 50 min, so
// today's clock restarts there and the produced clock does not. The second block calls `producedPass` on pure inputs
// (`stall-timer-hold.test.ts`'s builders) with a counting IO, for the cases whose point is what is NOT read. The last
// block is Task 7: shadow changes nothing else. Fixtures use neutral ids (this repository is public).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { NotifyLog } from '../src/notifylog.js';
import type { Runner } from '../src/exec.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher, STALL_SWEEP_MS, type StallTick } from '../src/watch.js';
import type { SessionRecord } from '../src/registry.js';
import { localIO, type FleetIO } from '../src/io.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { noteRunTip } from '../src/coord/runTipStore.js';
import * as producedLaneModule from '../src/coord/producedLane.js';
import { producedPass, type ProducedLaneDeps } from '../src/coord/producedLane.js';
import { STALL_CHECK_PREFIX, STALL_REPLY_PREFIX, parseStallDetail, stallCheckMail, stallFacts, stallVerdict } from '../src/coord/stall.js';
import type {
  LiveWordRead, StallArming, StallInput, StallMailRow, StallRunRow, StallTimers, StallW2Facts, StallWorker, TurnMarkRead,
} from '../src/coord/stall.js';
import { STALL_PRODUCED_LANE, LANE_ARM_LANES } from '../../shared/lane-arm.js';
import { TIMER_HOLD_CAP_MS } from '../../shared/continuity-timers.js';
import { WAVE_DONE_SUBJECT, type FleetSession } from '../../shared/api.js';
import * as stall from '../src/coord/stall.js';
import { timerHoldCases } from './sim/timerSets.js';
import { testDeps, withFakeClock } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';

const H = 3_600_000;
const MIN = 60_000;
const WORKER = 'demo-quiet-mesa';
const COORD = 'demo-coordinator';
const UUID = 'a'.repeat(36);
const COORD_UUID = 'c'.repeat(36);
const PID = 4242;
const SHA_A = 'a1'.repeat(20);
const SHA_B = 'b2'.repeat(20);
const BRANCH = `ws/${WORKER}`;

const DISPATCHED_AT = Date.parse('2026-09-28T12:00:00Z');
/** The worker's last mail on the run, which is also the produced clock's start here (its tip row is seeded at it). */
const W = Date.parse('2026-09-28T21:17:43Z');
const NUDGE_AT = W + 105 * MIN;       // a coordinator's nudge, 1 h 45 min after the worker's mail
const STOP_AT = W + 110 * MIN;        // the turn that only read it ended at 1 h 50 min: today's clock restarts here
const PRODUCED_DUE = W + 2 * H;       // the produced clock's r1, a quiet 2 h from the worker's last production
const TODAY_DUE = STOP_AT + 2 * H;
const STARTED_AT = DISPATCHED_AT - 60_000;
const PRIME_AT = DISPATCHED_AT - 2 * H;
const W2_LIVE: readonly string[] = ['stall-watch-live', 'stall-watch-w2-live'];
const WOULD_RING = (runId: number): string => `stall-produced:${runId}:${W}`;
const FALSE_RING = (runId: number): string => `stall-produced-false:${runId}:${W}`;

const at = (ms: number): void => { vi.setSystemTime(ms); };

// ── the sweep rig (stall-sweep.test.ts's idioms) ──────────────────────────────────────────────────────────────────

const seedRegistry = (home: string, id: string, uuid = UUID): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'demo', workdir: '/w/demo', uuid, started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};
const seedLiveState = (home: string, over: Record<string, unknown> = {}): void => {
  const dir = path.join(home, '.claude', 'sessions');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${PID}.json`), JSON.stringify({
    pid: PID, sessionId: UUID, cwd: '/w/demo', name: null, nameSource: null,
    status: 'idle', statusUpdatedAt: STOP_AT, version: '2.1.284', startedAt: STARTED_AT, ...over,
  }));
};
/** The marker in the shape `readTurnMarkMeasured` accepts, with `producedAt` as the hook writes it on a child's line. */
const seedTurnMark = (home: string, over: Record<string, unknown> = {}): void => {
  writeFileSync(path.join(home, '.cc-sessions', `${WORKER}.turn.json`), JSON.stringify({
    v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: STOP_AT, turnAt: STOP_AT - 10 * MIN, stopAt: STOP_AT,
    bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', producedAt: 'none', ...over,
  }));
};
const fleetRow = (id: string, over: Partial<FleetSession> = {}): FleetSession => ({
  hibernatedAt: null,
  id, wrapper: 'claude', home: '/home/u', project: 'demo', workdir: '/w/demo',
  workspace: `${id}-ws`, name: null, title: null, status: 'idle', statusUpdatedAt: STOP_AT, limits: null,
  dialogPending: false, version: null, model: null, effort: null, ultracode: false,
  branch: null, ctxPct: null, paneCols: null, tasks: null, pr: null, archivedAt: null, archivedBytes: null,
  hookState: null, askSummary: null, subagents: null, background: null, lastEnd: null, graphQueries: null, graphGateDenials: null, held: null, bucket: 'idle', bucketSince: null,
  unmeasured: [], statusUnmeasured: false, lifecycle: 'running', stoppedBy: null, swapBlocked: null, stranded: null, limitWait: null, substrate: null,
  started: true, spawnState: null, ask: null, usage: null, boardProject: null, route: null, child: { kind: 'none' }, role: 'coordinator', releasedFrom: null, withCoordinator: null,
  ...over,
});
const regRow = (id: string, over: Partial<SessionRecord> = {}): SessionRecord => ({
  hibernatedAt: null,
  namedByOperator: false, title: null,
  id, wrapper: 'claude', project: 'demo', projectEvidence: 'measured', workdir: '/w/demo', uuid: UUID,
  started: true, home: null, pool: null, lastswap: null,
  workspace: `${id}-ws`, branch: `ws/${id}`, branchEvidence: 'named', base: null,
  prPhase: null, prNumber: null, prCheckedAt: null, archivedAt: null, archivedBytes: null, held: null,
  substrate: null, stopped: null, supervisedAt: null, swapBlocked: null, stranded: null, spawn: null, lastEnd: null, lifecycleUnmeasured: [],
  unmeasured: [], route: null, child: { kind: 'none' },
  ...over,
});
const tickOf = (rows: readonly SessionRecord[] = [regRow(WORKER)]): StallTick => ({
  panePids: new Map(rows.map((r): [string, number | null] => [r.id, PID])), records: rows, refused: new Set(),
});

interface Rig { home: string; coord: CoordStore; w: FleetWatcher; notifyLog: NotifyLog; runId: number; ref: (sha: string) => void; projectsRoot: string }

/** A primed watcher over a fixture HOME: a worker with its run, a Stop at 1 h 50 min after its mail, a nudge before it and a
 *  tip row seeded at the worker's mail. The row is shadow (the seed) unless `live`. */
const rig = async (o: { live?: boolean; over?: Partial<Deps>; tip?: string | null; skipTipRow?: boolean } = {}): Promise<Rig> => {
  const home = mkTmp('ccrc-stall-produced-lane-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const calls: string[][] = [];
  const run: Runner = async (_cmd, args) => {
    calls.push([...args]);
    if (args[0] === 'has-session') return { ran: true as const, code: 0, stdout: '', stderr: '' };
    if (args[0] === 'list-panes') return { ran: true as const, code: 0, stdout: `${PID}\n`, stderr: '' };
    if (args[0] === 'capture-pane') return { ran: true as const, code: 0, stdout: '❯ \n', stderr: '' };
    return { ran: true as const, code: 1, stdout: '', stderr: '' };
  };
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  at(PRIME_AT);
  const base = testDeps(home, run);
  const deps: Deps = { ...base, coord, notifyLog, ...o.over };
  const w = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
  await w.tick();
  seedRegistry(home, WORKER);
  seedLiveState(home);
  seedTurnMark(home);
  const projectsRoot = base.cfg.projectsRoot;
  const refPath = path.join(projectsRoot, 'demo', '.git', 'refs', 'heads', ...BRANCH.split('/'));
  mkdirSync(path.dirname(refPath), { recursive: true });
  const ref = (sha: string): void => { writeFileSync(refPath, `${sha}\n`); };
  if (o.tip !== null) ref(o.tip ?? SHA_A);
  // The run: dispatched, one worker status at W, one nudge at 1 h 45 min.
  at(DISPATCHED_AT);
  const opened = coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 9, waveOf: 9, claimedBy: COORD });
  if (!('id' in opened)) throw new Error(`openRun refused: ${JSON.stringify(opened)}`);
  coord.markDispatched(opened.id, WORKER, `${WORKER}-ws`, BRANCH, false, DISPATCHED_AT);
  const adv = coord.advance(opened.id, 'dispatched', 'coordinator');
  if (!adv.ok) throw new Error(`advance refused: ${JSON.stringify(adv)}`);
  at(W);
  coord.insertMail({ fromId: WORKER, fromUuid: UUID, toId: 'coordinator', runId: opened.id, kind: 'status', subject: 'progress', body: 'b', artifacts: [] });
  at(NUDGE_AT);
  coord.insertMail({ fromId: COORD, fromUuid: COORD_UUID, toId: WORKER, runId: opened.id, kind: 'answer', subject: 'go on', body: 'b', artifacts: [] });
  if (o.skipTipRow !== true) noteRunTip(coord.db, opened.id, SHA_A, W);
  if (o.live === true) coord.setLaneArm(STALL_PRODUCED_LANE, 'live', W);
  return { home, coord, w, notifyLog, runId: opened.id, ref, projectsRoot };
};

const sweep = async (r: Rig, t: number): Promise<void> => {
  at(t);
  await r.w.sweepStalls([fleetRow(WORKER)], W2_LIVE, tickOf());
};
const operatorMail = (coord: CoordStore): { id: number; at: number; toId: string; runId: number | null; subject: string }[] =>
  coord.db.prepare("SELECT id, at, toId, runId, subject FROM mail WHERE fromId = 'operator' ORDER BY id").all() as never;
const stallRows = (coord: CoordStore, runId: number): string[] =>
  coord.runEvents(runId).flatMap((e) => (parseStallDetail(e.detail) === null ? [] : [e.detail as string]));
const feedTitles = (coord: CoordStore): string[] => coord.feedEvents(50).filter((e) => e.kind === 'coord').map((e) => e.title);
const producedFeed = (coord: CoordStore): { title: string; body: string }[] =>
  coord.feedEvents(50).filter((e) => e.kind === 'coord' && e.title.includes('produced clock')).map((e) => ({ title: e.title, body: e.body }));
const mailBodyOf = (coord: CoordStore, id: number): string => (coord.db.prepare('SELECT body FROM mail WHERE id = ?').get(id) as unknown as { body: string }).body;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(PRIME_AT);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the lane in shadow: today\'s answer, and a feed line where the produced clock would have rung sooner', () => {
  it('a nudge then plumbing only: today\'s clock is not due, the produced clock is: one would-ring line with a 1 h 50 min lead, and nothing else', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE - STALL_SWEEP_MS);
    expect(producedFeed(r.coord)).toEqual([]);                      // a minute short of the threshold: no line
    await sweep(r, PRODUCED_DUE);                                    // exactly at it: a line (C14)
    const lines = producedFeed(r.coord);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.title).toContain(`run ${r.runId} would get its first check sooner`);
    expect(lines[0]!.body).toContain('1h 50m sooner');
    expect(r.coord.hasNotice('coord', '', WOULD_RING(r.runId))).toBe(true);
    // what a session or the operator sees is what main shows: no mail, no stall row
    expect(operatorMail(r.coord)).toEqual([]);
    expect(stallRows(r.coord, r.runId)).toEqual([]);
  });

  it('both clocks due at once: today\'s r1 is the answer and no would-ring line is written', async () => {
    const r = await rig();
    await sweep(r, TODAY_DUE);
    expect(operatorMail(r.coord).map((m) => m.toId)).toEqual([WORKER]);
    expect(operatorMail(r.coord)[0]!.subject.startsWith(STALL_CHECK_PREFIX)).toBe(true);
    expect(producedFeed(r.coord)).toEqual([]);
  });

  it('the worker commits ten minutes later: the tip row moves and one false-ring line is written, once', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE);
    expect(producedFeed(r.coord)).toHaveLength(1);
    r.ref(SHA_B);
    await sweep(r, PRODUCED_DUE + 10 * MIN);
    const lines = producedFeed(r.coord);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.title).toContain('would have been a false ring');
    expect(r.coord.hasNotice('coord', '', FALSE_RING(r.runId))).toBe(true);
    expect(r.coord.db.prepare('SELECT tip, seenAt FROM run_tip_seen WHERE runId = ?').get(r.runId)).toEqual({ tip: SHA_B, seenAt: PRODUCED_DUE + 10 * MIN });
    await sweep(r, PRODUCED_DUE + 11 * MIN);
    expect(producedFeed(r.coord)).toHaveLength(2);
  });

  it('the worker resumes by a mail that is not a stall-check reply: the false-ring line is found by the episode it rang in, once (F1)', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE);
    expect(producedFeed(r.coord)).toHaveLength(1);
    at(PRODUCED_DUE + 5 * MIN);                                      // the worker's mail moves the episode key
    r.coord.insertMail({ fromId: WORKER, fromUuid: UUID, toId: 'coordinator', runId: r.runId, kind: 'status', subject: 'progress', body: 'b', artifacts: [] });
    await sweep(r, PRODUCED_DUE + 6 * MIN);
    const lines = producedFeed(r.coord);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.title).toContain('would have been a false ring');
    expect(r.coord.hasNotice('coord', '', FALSE_RING(r.runId))).toBe(true);   // keyed on the would-ring line's episode
    await sweep(r, PRODUCED_DUE + 7 * MIN);
    expect(producedFeed(r.coord)).toHaveLength(2);
  });

  // review 5134 F1: "was r1 sent" is asked on the episode the line rang in. A commit leaves the key alone, so only a mail
  // after r1 can tell that key from the current one: the commonest true ring, the worker answering the check.
  for (const [name, kind, subject] of [
    ['a status mail', 'status', 'progress'],
    ['a stall-check reply', 'answer', `${STALL_REPLY_PREFIX} working, still at it`],
  ] as const) {
    it(`r1 was sent on the line's episode, then the worker answers by ${name}, which moves the key: no false-ring line (F1)`, async () => {
      const r = await rig();
      await sweep(r, PRODUCED_DUE);                                  // the would-ring line, on key W
      await sweep(r, TODAY_DUE);                                     // today's r1, on key W
      expect(operatorMail(r.coord)).toHaveLength(1);
      at(TODAY_DUE + 5 * MIN);
      r.coord.insertMail({ fromId: WORKER, fromUuid: UUID, toId: 'coordinator', runId: r.runId, kind, subject, body: 'b', artifacts: [] });
      await sweep(r, TODAY_DUE + 6 * MIN);
      expect(producedFeed(r.coord).map((l) => l.title.includes('false ring'))).toEqual([false]);
      expect(r.coord.hasNotice('coord', '', FALSE_RING(r.runId))).toBe(false);
    });
  }

  // review 5134 F2: a worker that resumes with a wave-done or a question hands the ball to the coordinator, and the consult
  // gate then never looks again. The search runs on every pass after a would-ring line, whoever holds the ball.
  for (const [name, kind, subject] of [
    ['a wave-done', 'status', WAVE_DONE_SUBJECT],
    ['a question', 'question', 'which base?'],
  ] as const) {
    it(`the worker resumes with ${name}, which hands the ball to the coordinator: the false-ring line is still written, once (F2)`, async () => {
      const r = await rig();
      await sweep(r, PRODUCED_DUE);
      expect(producedFeed(r.coord)).toHaveLength(1);
      at(PRODUCED_DUE + 5 * MIN);
      r.coord.insertMail({ fromId: WORKER, fromUuid: UUID, toId: 'coordinator', runId: r.runId, kind, subject, body: 'b', artifacts: [] });
      await sweep(r, PRODUCED_DUE + 6 * MIN);
      const lines = producedFeed(r.coord);
      expect(lines).toHaveLength(2);
      expect(lines[1]!.title).toContain('would have been a false ring');
      expect(r.coord.hasNotice('coord', '', FALSE_RING(r.runId))).toBe(true);
      await sweep(r, PRODUCED_DUE + 7 * MIN);
      expect(producedFeed(r.coord)).toHaveLength(2);
    });
  }

  it('r1 was sent first (today\'s clock came due), then the worker commits: no false-ring line', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE);                                    // the would-ring line
    await sweep(r, TODAY_DUE);                                       // today's r1 is sent
    expect(operatorMail(r.coord)).toHaveLength(1);
    r.ref(SHA_B);
    await sweep(r, TODAY_DUE + 5 * MIN);
    expect(producedFeed(r.coord).map((l) => l.title.includes('false ring'))).toEqual([false]);
  });

  it('a restart of the server writes neither line twice', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE);
    await sweep(r, PRODUCED_DUE + MIN);                              // still would-ring: the archive is asked first
    expect(producedFeed(r.coord)).toHaveLength(1);
    r.ref(SHA_B);
    await sweep(r, PRODUCED_DUE + 10 * MIN);
    expect(producedFeed(r.coord)).toHaveLength(2);
    // a second watcher over the same coord.db and the same files: the archive is asked first
    const again = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(r.home), coord: r.coord, notifyLog: r.notifyLog }), new Bus(), 2000, path.join(r.home, 'state-cache2.json')));
    at(PRODUCED_DUE + 11 * MIN);
    await again.tick();
    at(PRODUCED_DUE + 12 * MIN);
    await again.sweepStalls([fleetRow(WORKER)], W2_LIVE, tickOf());
    expect(producedFeed(r.coord)).toHaveLength(2);
  });
});

describe('a restart in the middle of the would-ring window', () => {
  it('a second watcher over the same coord.db finds the line and writes none', async () => {
    const r = await rig();
    await sweep(r, PRODUCED_DUE);
    const again = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(r.home), coord: r.coord, notifyLog: r.notifyLog }), new Bus(), 2000, path.join(r.home, 'state-cache3.json')));
    at(PRODUCED_DUE + MIN);
    await again.tick();
    at(PRODUCED_DUE + 2 * MIN);
    await again.sweepStalls([fleetRow(WORKER)], W2_LIVE, tickOf());
    expect(producedFeed(r.coord)).toHaveLength(1);
  });
});

describe('the lane live: r1 from what the worker produced', () => {
  it('the same worker gets r1 at 2 h from its last production, and the body names that start', async () => {
    const r = await rig({ live: true });
    await sweep(r, PRODUCED_DUE - STALL_SWEEP_MS);
    expect(operatorMail(r.coord)).toEqual([]);
    await sweep(r, PRODUCED_DUE);
    const mail = operatorMail(r.coord);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ toId: WORKER, runId: r.runId });
    expect(mail[0]!.subject).toContain('quiet 2h 0m');
    expect(mailBodyOf(r.coord, mail[0]!.id)).toContain('(2h 0m)');
    expect(stallRows(r.coord, r.runId)).toHaveLength(1);
    expect(producedFeed(r.coord)).toEqual([]);                       // live writes no shadow line
  });

  it('an unmeasured tip read: r1 by today\'s clock, and no feed line', async () => {
    const r = await rig({ live: true, tip: null });                  // no loose ref and no packed-refs
    await sweep(r, PRODUCED_DUE);
    expect(operatorMail(r.coord)).toEqual([]);                       // today's clock is not due
    await sweep(r, TODAY_DUE);
    expect(operatorMail(r.coord)).toHaveLength(1);
    expect(operatorMail(r.coord)[0]!.subject).toContain('quiet 2h 0m');   // measured from the Stop, as on main
    expect(producedFeed(r.coord)).toEqual([]);
  });
});

// ── producedPass on pure inputs ───────────────────────────────────────────────────────────────────────────────────

const NOW = Date.parse('2026-11-14T12:00:00Z');
const PWORKER = 'lane-a-project-a';
const PCOORD = 'lane-b-project-a';
const PBRANCH = `ws/${PWORKER}`;
const ARMED: StallArming = { disabled: false, live: true, escalate: true };
const W2: StallArming = { ...ARMED, w2Live: true };
type PresentWorker = Extract<StallWorker, { present: true }>;
type OkMark = Extract<TurnMarkRead, { ok: true }>;

const runRow = (over: Partial<StallRunRow> = {}): StallRunRow => ({
  id: 67, kind: 'work', state: 'working', sessionId: PWORKER, claimedBy: PCOORD, dispatchedAt: NOW - 48 * H,
  program: 'prog-a', wave: 2, waveOf: 3, project: 'project-a', workspace: 'ws-a', ...over,
});
const live = (word: string, since: number | null): LiveWordRead => ({ ok: true, word, since });
const workerAt = (over: Partial<PresentWorker> = {}): PresentWorker => ({
  present: true, unmeasured: false, lifecycle: 'running', limits: { five: 12, seven: 34 }, dialogPending: false, stranded: false,
  swapBlocked: false, live: live('idle', NOW - 10 * MIN), hookAsk: { kind: 'none' }, askRow: { kind: 'none' }, autoContinueHeldAt: null, ...over,
});
const mailRow = (id: number, at: number, fromId: string, toId: string, subject = 'progress'): StallMailRow =>
  ({ id, at, runId: 67, fromId, toId, kind: 'status', subject });
const markOf = (over: Partial<OkMark> = {}): TurnMarkRead => {
  const stopAt = NOW - 10 * MIN;
  return { crons: null, ok: true, sessionId: 'uuid-1', state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10 * MIN, stopAt,
    bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], graceUntil: null, producedAt: 'none', ...over };
};
const w2of = (over: Partial<StallW2Facts> = {}): StallW2Facts =>
  ({ mark: markOf(), hook: { ok: false, reason: 'absent' }, deliveries: [], absentSince: null, deadSince: null, markUnreadableSince: null, ...over });
interface Over { worker?: StallWorker; mail?: readonly StallMailRow[]; arming?: StallArming; timers?: StallTimers; w2?: StallW2Facts; quietMs?: number }
/** A worker whose last mail was two hours ago, a nudge fifteen minutes ago and a Stop ten minutes ago: the produced clock is
 *  due (its start is the mail), today's is not. */
const input = (o: Over = {}): StallInput => {
  const primary = runRow();
  return {
    subject: { primary, runs: [primary] }, worker: o.worker ?? workerAt(),
    mail: o.mail ?? [mailRow(1, NOW - 2 * H, PWORKER, 'coordinator'), mailRow(2, NOW - 15 * MIN, PCOORD, PWORKER, 'go on')],
    notices: [], arming: o.arming ?? W2, coordinationPaused: false, coordinator: null, activation: { kind: 'none' },
    ...(o.timers !== undefined ? { timers: o.timers } : {}), w2: o.w2 ?? w2of(), ...(o.quietMs !== undefined ? { quietMs: o.quietMs } : {}),
  };
};
const pRecord = (over: Partial<SessionRecord> = {}): SessionRecord => regRow(PWORKER, { project: 'project-a', branch: PBRANCH, ...over });
const ptick = (rows: readonly SessionRecord[] = [pRecord()]): StallTick => ({ panePids: new Map(), records: rows, refused: new Set() });

interface Pure { coord: CoordStore; deps: ProducedLaneDeps; reads: string[]; root: string; ref: (sha: string) => void; seen: (at: number) => void }
const pure = (o: { live?: boolean } = {}): Pure => {
  const home = mkTmp('ccrc-stall-produced-pure-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const reads: string[] = [];
  const io = Object.fromEntries(Object.entries(localIO).map(([k, f]) => [k, (...a: unknown[]) => { reads.push(`${k} ${String(a[0])}`); return (f as (...x: unknown[]) => unknown)(...a); }])) as unknown as FleetIO;
  const root = path.join(home, 'projects');
  const refPath = path.join(root, 'project-a', '.git', 'refs', 'heads', ...PBRANCH.split('/'));
  mkdirSync(path.dirname(refPath), { recursive: true });
  const ref = (sha: string): void => { writeFileSync(refPath, `${sha}\n`); };
  ref(SHA_A);
  if (o.live === true) coord.setLaneArm(STALL_PRODUCED_LANE, 'live', NOW - 3 * H);
  return { coord, deps: { io, projectsRoot: root, notifyLog: new NotifyLog(path.join(home, '.ccrc', 'notify.json')) }, reads, root, ref,
    seen: (t) => { noteRunTip(coord.db, 67, SHA_A, t); } };
};
const refReads = (p: Pure): string[] => p.reads.filter((x) => x.includes('/.git/'));

describe('producedPass live: the timer hold keeps today\'s start (C6)', () => {
  const T = TIMER_HOLD_CAP_MS;
  const todayStart = NOW - 10 * MIN;                // the Stop

  it('a pending timer is capped at today\'s start plus the cap, not the produced start\'s', async () => {
    const p = pure({ live: true });
    p.seen(NOW - 2 * H);
    const timers: StallTimers = { earliestPending: { id: 7, dueAt: NOW + 40 * H }, newestFired: null };
    const at1 = todayStart + T - 1;
    const hold = await producedPass(p.deps, p.coord, input({ timers }), ptick(), at1);
    expect(hold.verdict).toEqual({ act: 'hold', why: 'timer' });
    expect(hold.input.producedFrom).toBe(NOW - 2 * H);
    const at2 = todayStart + T;
    const after = await producedPass(p.deps, p.coord, input({ timers }), ptick(), at2);
    expect(after.verdict).toMatchObject({ act: 'notify', arm: 'quiet', rung: 1 });
  });

  it('a timer fired between the produced start and today\'s start holds nothing', async () => {
    const p = pure({ live: true });
    p.seen(NOW - 2 * H);
    const timers: StallTimers = { earliestPending: null, newestFired: { id: 8, dueAt: NOW - 90 * MIN, firedAt: NOW - 90 * MIN } };
    const out = await producedPass(p.deps, p.coord, input({ timers }), ptick(), NOW);
    expect(out.verdict).toMatchObject({ act: 'notify', arm: 'quiet', rung: 1 });
  });

  it('r1\'s held line is the one main writes: the same lines from today\'s start, whichever clock sent r1', async () => {
    const p = pure({ live: true });
    p.seen(NOW - 2 * H);
    const timers: StallTimers = { earliestPending: null, newestFired: { id: 8, dueAt: NOW - 9 * MIN, firedAt: NOW - 9 * MIN } };
    const base = input({ timers });
    const out = await producedPass(p.deps, p.coord, base, ptick(), NOW);
    const held = (i: StallInput): string[] => stallCheckMail(i, stallFacts(i), NOW).body.split('\n').filter((l) => l.startsWith('Held by'));
    expect(held(out.input)).toEqual(held(base));
  });
});

describe('producedPass live: a check answered only by a working reply draws its next r1 one back-off after that check (F2)', () => {
  // The worker's last production is 20 h old. r1 went out 10 min ago and the worker answered `working` with plumbing only:
  // the reply moves the episode key, so r1 is not done for the new key, and the reply is no production.
  const CHECK_AT = NOW - 10 * MIN;
  const loop = (): StallInput => ({
    ...input({
      mail: [
        mailRow(1, NOW - 20 * H, PWORKER, 'coordinator'),
        mailRow(2, CHECK_AT, stall.STALL_SENDER, PWORKER, `${STALL_CHECK_PREFIX} run 67 quiet`),
        mailRow(3, NOW - 9 * MIN, PWORKER, 'coordinator', `${stall.STALL_REPLY_PREFIX} working, still at it`),
      ],
      w2: w2of({ mark: markOf({ producedAt: NOW - 20 * H }) }),
    }),
    notices: [{ mode: 'live', arm: 'quiet', rung: 1, key: NOW - 20 * H, at: CHECK_AT }],
  });

  it('no r1 on the next sweep, and r1 again once one back-off has passed since the check', async () => {
    const p = pure({ live: true });
    p.seen(NOW - 20 * H);
    const i = loop();
    const quietMs = stall.stallBackoff(i).quietMs;
    const next = await producedPass(p.deps, p.coord, i, ptick(), NOW);
    expect(next.verdict).toEqual({ act: 'none' });                  // main's code: a quiet r1 here, on every sweep
    expect(next.input.producedFrom).toBe(CHECK_AT);
    const later = await producedPass(p.deps, p.coord, i, ptick(), CHECK_AT + quietMs);
    expect(later.verdict).toMatchObject({ act: 'notify', arm: 'quiet', rung: 1 });
  });
});

describe('producedPass: a tip store that throws costs the produced clock, never today\'s verdict (F11)', () => {
  for (const liveRow of [false, true]) {
    it(`${liveRow ? 'live' : 'shadow'}: the verdict and the input are today's`, async () => {
      const p = pure({ live: liveRow });
      const store: Parameters<typeof producedPass>[1] = {
        noteRunTip: () => { throw new Error('disk full'); },
        laneArmSetting: (l) => p.coord.laneArmSetting(l),
        hasNotice: (...a) => p.coord.hasNotice(...a),
        recordFeedEvent: (...a) => p.coord.recordFeedEvent(...a),
      };
      const i = input();
      const out = await producedPass(p.deps, store, i, ptick(), NOW);
      expect(out.verdict).toEqual(stallVerdict(i, NOW));
      expect(out.input).toBe(i);
    });
  }
});

describe('producedPass reads no tip unless the produced clock is consulted', () => {
  const cases: [string, () => { input: StallInput; tick?: StallTick }][] = [
    ['a busy worker', () => ({ input: input({ w2: w2of({ mark: markOf({ state: 'working', event: 'PostToolUse', stopAt: null }) }), worker: workerAt({ live: live('busy', NOW - 5 * MIN) }) }) })],
    ['the coordinator\'s ball', () => ({ input: input({ mail: [mailRow(1, NOW - 2 * H, PWORKER, PCOORD, 'wave-done')] }) })],
    ['wave 1\'s ladder (no w2 arming)', () => ({ input: input({ arming: ARMED }) })],
    ['a foreign marker', () => ({ input: input({ w2: w2of({ mark: { ok: false, reason: 'foreign' } }) }) })],
    ['a stale marker', () => ({ input: input({ w2: w2of({ mark: { ok: false, reason: 'stale' } }) }) })],
  ];
  for (const [name, mk] of cases) {
    for (const liveRow of [false, true]) {
      it(`${name}, ${liveRow ? 'live' : 'shadow'}: the verdict is main's, with no tip read and no registry read`, async () => {
        const p = pure({ live: liveRow });
        const c = mk();
        const out = await producedPass(p.deps, p.coord, c.input, c.tick ?? ptick(), NOW);
        expect(out.verdict).toEqual(stallVerdict(c.input, NOW));
        expect(out.input).toBe(c.input);
        expect(p.reads).toEqual([]);
        expect(p.coord.db.prepare('SELECT count(*) AS n FROM run_tip_seen').get()).toEqual({ n: 0 });
      });
    }
  }

  it('the control: a consulted worker reads its ref (the loose file, one read) and no registry directory', async () => {
    const p = pure();
    p.seen(NOW - 2 * H);
    await producedPass(p.deps, p.coord, input(), ptick(), NOW);
    expect(refReads(p)).toHaveLength(1);
    expect(p.reads.filter((x) => x.includes('.cc-sessions'))).toEqual([]);
    expect(p.reads.filter((x) => x.startsWith('readdir'))).toEqual([]);
  });

  it('the ref is read through the tick\'s own row: an unlisted row, or one with no branch, is an unmeasured tip and today\'s verdict', async () => {
    for (const rows of [[], [pRecord({ branch: null, branchEvidence: 'absent' })]] as const) {
      const p = pure({ live: true });
      p.seen(NOW - 2 * H);
      const i = input();
      const out = await producedPass(p.deps, p.coord, i, ptick(rows), NOW);
      expect(out.verdict).toEqual(stallVerdict(i, NOW));
      expect(out.input.producedFrom).toBeUndefined();
      expect(p.reads.filter((x) => x.startsWith('readdir'))).toEqual([]);
    }
  });
});

// ── Task 7: shadow changes nothing else ───────────────────────────────────────────────────────────────────────────

/** Everything a session or the operator can see of a sweep, less the lane's own two feed lines. */
const snapshot = (coord: CoordStore): unknown => ({
  mail: coord.db.prepare('SELECT id, at, fromId, toId, runId, kind, subject, body FROM mail ORDER BY id').all(),
  deliveries: coord.db.prepare('SELECT mailId, toId, state FROM mail_deliveries ORDER BY id').all(),
  events: coord.db.prepare('SELECT runId, at, fromState, toState, detail FROM run_events ORDER BY id').all(),
  feed: feedTitles(coord).filter((t) => !t.includes('produced clock')),
});

describe('shadow changes nothing else (Task 7)', () => {
  /** The lane's own scenarios, each a list of sweep times; the baseline is `stallVerdict` alone, the path main takes. */
  const scenarios: [string, number[]][] = [
    ['would-ring then today\'s r1', [PRODUCED_DUE, TODAY_DUE, TODAY_DUE + 10 * MIN]],
    ['both due at once', [TODAY_DUE]],
    ['a long run through r2', [PRODUCED_DUE, TODAY_DUE, TODAY_DUE + 90 * MIN, TODAY_DUE + 3 * H]],
    ['before either is due', [W + 30 * MIN, W + 100 * MIN]],
  ];
  for (const [name, times] of scenarios) {
    it(`${name}: the mail, the deliveries, run_events and the feed (less its two keys) equal the baseline's`, async () => {
      const real = await rig();
      for (const t of times) await sweep(real, t);
      const withLane = snapshot(real.coord);
      vi.restoreAllMocks();
      vi.spyOn(producedLaneModule, 'producedPass').mockImplementation(async (_d, _s, i, _t, n) => ({ input: i, verdict: stallVerdict(i, n) }));
      const base = await rig();
      for (const t of times) await sweep(base, t);
      expect(snapshot(base.coord)).toEqual(withLane);
      // the lane's own keys exist only when it ran: the baseline wrote none
      expect(producedFeed(base.coord)).toEqual([]);
    });
  }

  it('the shared timerHoldCases still hold on the real module, and every shadow answer equals stallVerdict on the same input', async () => {
    for (const [title, run] of Object.entries(timerHoldCases(stall))) { void title; await run(); }
    const sets: Over[] = [
      {}, { timers: { earliestPending: { id: 7, dueAt: NOW + H }, newestFired: null } },
      { timers: { earliestPending: { id: 7, dueAt: NOW - H }, newestFired: null } },
      { timers: { earliestPending: null, newestFired: { id: 8, dueAt: NOW - 3 * H, firedAt: NOW - H } } },
      { timers: 'unmeasured' }, { arming: ARMED }, { quietMs: H },
    ];
    const p = pure();                                                // one rig: the shadow row is never live, so nothing a pass notes changes the next
    p.seen(NOW - 2 * H);
    for (const o of sets) {
      for (const dt of [-30 * MIN, 0, 20 * MIN, 3 * H, 25 * H]) {
        const i = input(o);
        const out = await producedPass(p.deps, p.coord, i, ptick(), NOW + dt);
        expect(out.verdict).toEqual(stallVerdict(i, NOW + dt));
        expect(out.input).toBe(i);
      }
    }
  });

  it('LANE_ARM_LANES holds stall-produced once, last (the full list is pinned in continuity-generations-store)', () => {
    expect(LANE_ARM_LANES[LANE_ARM_LANES.length - 1]).toBe(STALL_PRODUCED_LANE);
    expect(LANE_ARM_LANES.filter((l) => l === STALL_PRODUCED_LANE)).toHaveLength(1);
    expect(LANE_ARM_LANES.slice(0, -1)).not.toContain(STALL_PRODUCED_LANE);
  });
});
