import type { CapAdaptiveMove, CapAdaptiveNow, CapSignal } from '../../../shared/runCap.js';
import { CAP_SIGNALS } from '../../../shared/runCap.js';
import type { TestQueueReading } from '../../../shared/pressure.js';
import { parseStallDetail } from './stall.js';

/**
 * The adaptive dispatch cap's policy (collaboration design 2026-12-01 section 5, plan
 * 2026-12-04-overlord-collab-adaptive-cap Task 4). L1, context C5 (Coordination): pure decisions, no clock, no `fs`, no
 * store, no `reply`. Time is an argument, every reading arrives as a value, and the module imports only L0 (`shared/`)
 * and `./stall.js` (the one parser of a stall observation's detail). `adaptive-cap-policy.test.ts` pins that by scanning
 * this file's code.
 *
 * Three decisions, each a function of its inputs:
 *  - `signalsOf` reads one sample and says which of the five congestion signals fire and which could not be measured.
 *    A signal whose reading is unmeasured never fires. One cause counts once: the memory pressure level and low
 *    headroom are one `memory`; a session counted under `oom-end` is not counted again under `stall-burst`.
 *  - `adaptiveStep` moves the stored effective cap: it halves only when two or more signals agree, climbs back one step
 *    per clean window, follows the ceiling, and never leaves 1 to the ceiling. It returns the next row and the move, and
 *    writes nothing: the lane (L4) owns the row.
 *  - `adaptiveInForce` reads the stored row at one moment, while the lane that keeps it lives: what the caps view shows
 *    and what `capNowOf` applies.
 *
 * The cap governs STARTS. Nothing here stops, resumes or refuses anything: the refusal is the existing
 * `cap-concurrency` at dispatch.
 */

// ── the constants ────────────────────────────────────────────────────────────────────────────────────────────

/** One sample a minute: the lane's cadence (`laneSchedule.ts`), named here so the windows below read in samples. */
export const ADAPTIVE_SAMPLE_MS = 60_000;
/** How far back `oom-end`, `stall-burst` and `provider-overload` look. */
export const ADAPTIVE_WINDOW_MS = 15 * 60_000;
/** The least time between two lowerings. */
export const ADAPTIVE_COOLDOWN_MS = 15 * 60_000;
/** Clean time (no signal at all) before a raise while a coordinator waits for admission, and the least time between two. */
export const ADAPTIVE_RAISE_CLEAN_MS = 30 * 60_000;
/** Clean time before a raise with no demand, and the least time between two (plan Q11). */
export const ADAPTIVE_IDLE_CLEAN_MS = 60 * 60_000;
/** A stored cut whose last move is this old or older goes back to the ceiling at the lane's first pass after boot and while
 *  any signal fires (`adaptiveStep`, D-9358); a clean one stands and climbs. */
export const ADAPTIVE_RESTART_MAX_AGE_MS = 60 * 60_000;
/** How old the lane's last finished pass may be while the stored row is the cap in force: three samples. Older, or no pass
 *  since boot, and the lane is not keeping the row: the cap in force is the ceiling (`adaptiveInForce`, D-9364). */
export const ADAPTIVE_LANE_STALE_MS = 3 * ADAPTIVE_SAMPLE_MS;
/** How long a test run waits for a slot before `test-queue` fires. */
export const ADAPTIVE_TEST_WAIT_MS = 10 * 60_000;
/** How old the fleet listing, or the stall pass's provider snapshot, may be and still say anything. */
export const ADAPTIVE_EVIDENCE_MS = 5 * 60_000;

// ── the sample ───────────────────────────────────────────────────────────────────────────────────────────────

/** One minute's readings, as the lane gathers them. Each is a plain value; this module reads nothing. */
export interface AdaptiveSample {
  /** `pressure.ts#memoryReadingOf`'s answer, as it stands (its return type is structurally this one). */
  readonly memory: { readonly level: 'ok' | 'warn' | 'critical' | 'unmeasured'; readonly headroomBytes: number | null };
  /** The wake gate's configured headroom floor in bytes; 0 is off. */
  readonly headroomFloorBytes: number;
  /** The watcher's last fleet listing and its time (`FleetSession` satisfies the session shape), or `null` when it has none. */
  readonly fleet: {
    readonly at: number;
    readonly sessions: readonly { readonly id: string; readonly lastEnd?: { readonly at: number; readonly cause: string } | null }[];
  } | null;
  /** The stall watch's observations since the window began, each with its run's session, or `{ ok: false }` when the store read failed. */
  readonly stalls:
    | { readonly ok: true; readonly rows: readonly { readonly sessionId: string | null; readonly at: number; readonly detail: string }[] }
    | { readonly ok: false };
  /** The provider ladder's last pass: each judged session's account and the failure times its marker carried, or `null` before any pass. */
  readonly provider: {
    readonly at: number;
    readonly failures: readonly { readonly account: string; readonly failAts: readonly number[] }[];
  } | null;
  readonly testQueue: TestQueueReading;
}

/** The signals that fired in a sample, and the ones whose reading could not be taken. Each signal appears at most once, in
 *  `CAP_SIGNALS` order, and never in both lists. */
export interface CapSignalsRead { readonly fired: CapSignal[]; readonly unmeasured: CapSignal[] }

type Verdict = 'fired' | 'clear' | 'unmeasured';

/** The stall arms that make a session a `stall-burst` member. */
const BURST_ARMS: readonly string[] = ['frozen', 'dead'];
/** The last-end cause the out-of-memory killer leaves in `$REG/<id>.lastend`. */
const OOM_CAUSE = 'oom';

const inWindow = (at: number, now: number): boolean => now - at <= ADAPTIVE_WINDOW_MS;

/** What `oom-end` counts: the verdict, and the sessions it counted (which `stall-burst` leaves out). */
function oomEnds(s: AdaptiveSample, now: number): { verdict: Verdict; counted: ReadonlySet<string> } {
  if (s.fleet === null || now - s.fleet.at > ADAPTIVE_EVIDENCE_MS) return { verdict: 'unmeasured', counted: new Set() };
  const counted = new Set<string>();
  for (const x of s.fleet.sessions) {
    if (x.lastEnd != null && x.lastEnd.cause === OOM_CAUSE && inWindow(x.lastEnd.at, now)) counted.add(x.id);
  }
  return { verdict: counted.size > 0 ? 'fired' : 'clear', counted };
}

function memoryVerdict(s: AdaptiveSample): Verdict {
  const level = s.memory.level;
  const pressure = level === 'warn' || level === 'critical';
  const floorOn = s.headroomFloorBytes > 0;
  const headroom = s.memory.headroomBytes;
  const low = floorOn && headroom !== null && headroom < s.headroomFloorBytes;
  if (pressure || low) return 'fired';
  // Unmeasured only when both halves are: a half that is off (floor 0) or has no figure says nothing.
  const headroomSays = floorOn && headroom !== null;
  return level === 'unmeasured' && !headroomSays ? 'unmeasured' : 'clear';
}

/** Whether a run event is a stall observation, the only kind `stall-burst` reads. The lane reads a row's run for these alone,
 *  so a failed read of an unrelated run's event never blinds the signal (review 4979 F2). */
export const isStallObservation = (detail: string | null): boolean => parseStallDetail(detail) !== null;

function stallBurstVerdict(s: AdaptiveSample, now: number, excluded: ReadonlySet<string>): Verdict {
  if (!s.stalls.ok) return 'unmeasured';
  const sessions = new Set<string>();
  for (const row of s.stalls.rows) {
    if (row.sessionId === null || excluded.has(row.sessionId) || !inWindow(row.at, now)) continue;
    const parsed = parseStallDetail(row.detail);
    if (parsed !== null && BURST_ARMS.includes(parsed.arm)) sessions.add(row.sessionId);
  }
  return sessions.size >= 2 ? 'fired' : 'clear';
}

function providerVerdict(s: AdaptiveSample, now: number): Verdict {
  if (s.provider === null || now - s.provider.at > ADAPTIVE_EVIDENCE_MS) return 'unmeasured';
  const accounts = new Set<string>();
  for (const f of s.provider.failures) if (f.failAts.some((t) => inWindow(t, now))) accounts.add(f.account);
  return accounts.size >= 2 ? 'fired' : 'clear';
}

function testQueueVerdict(s: AdaptiveSample, now: number): Verdict {
  const q = s.testQueue;
  if (q.kind === 'unmeasured') return 'unmeasured';
  return q.oldestSince !== null && now - q.oldestSince >= ADAPTIVE_TEST_WAIT_MS ? 'fired' : 'clear';
}

/** Which of the five signals fire in this sample, at `now`. */
export function signalsOf(sample: AdaptiveSample, now: number): CapSignalsRead {
  const oom = oomEnds(sample, now);
  const verdicts: Record<CapSignal, Verdict> = {
    memory: memoryVerdict(sample),
    'oom-end': oom.verdict,
    'stall-burst': stallBurstVerdict(sample, now, oom.counted),
    'provider-overload': providerVerdict(sample, now),
    'test-queue': testQueueVerdict(sample, now),
  };
  return {
    fired: CAP_SIGNALS.filter((k) => verdicts[k] === 'fired'),
    unmeasured: CAP_SIGNALS.filter((k) => verdicts[k] === 'unmeasured'),
  };
}

// ── the stored row, and the step ─────────────────────────────────────────────────────────────────────────────

/** The stored row (`adaptive_cap_state`): where the effective cap stands, the ceiling it was last measured against, and
 *  when and why it last moved. `lastLowerAt` and `lastRaiseAt` are the rate limits' clocks, `null` when never. */
export interface AdaptiveState {
  readonly effective: number;
  readonly ceiling: number;
  readonly movedAt: number;
  readonly move: CapAdaptiveMove;
  readonly signals: readonly CapSignal[];
  readonly lastLowerAt: number | null;
  readonly lastRaiseAt: number | null;
}

/** What the lane takes from one sample to decide a step. `cleanSince` is the time of the last sample any signal fired in (the
 *  lane's own clock, set to the boot time at restart: plan Q3); `demand` is whether a coordinator waits for admission;
 *  `restart` is true on the lane's first pass after boot, when spec 5.2's restart rule applies. */
export interface AdaptiveStepInput {
  readonly fired: readonly CapSignal[];
  readonly demand: boolean;
  readonly ceiling: number;
  readonly cleanSince: number;
  readonly now: number;
  readonly restart: boolean;
}

/** A step's answer. `next` is the row to store: `null` while there is no row and nothing to put in one, otherwise the row as
 *  it stands after the step. `move` is the act the step made, `null` for a hold. A hold can still return a changed `next`, with
 *  no move, in two cases: the row's ceiling brought up to date, and a row stamped in the future re-stamped to now (a clock that
 *  stepped back). The lane writes whenever `next` differs from what it passed. `aged` marks a `ceiling` move that is an age
 *  reset (an hour-old cut put back at restart or under signals), never one that follows the operator's ceiling (review 4979 F3). */
export interface AdaptiveStepResult { readonly next: AdaptiveState | null; readonly move: CapAdaptiveMove | null; readonly aged?: true }

/** `max(1, min(e - 1, ceil(e / 2)))`: half, and at least one step, never below 1. */
const loweredFrom = (e: number): number => Math.max(1, Math.min(e - 1, Math.ceil(e / 2)));

/** A row put to the ceiling by a `ceiling` move: the rate clocks stay, the signals clear. */
const atCeiling = (row: AdaptiveState, ceiling: number, now: number, aged = false): AdaptiveStepResult =>
  ({ next: { ...row, effective: ceiling, ceiling, movedAt: now, move: 'ceiling', signals: [] }, move: 'ceiling', ...(aged ? { aged: true } : {}) });

/** One step of the effective cap. An absent row (`null`) is a cap at the ceiling that never moved. One move at most a step. */
export function adaptiveStep(stored: AdaptiveState | null, input: AdaptiveStepInput): AdaptiveStepResult {
  const { fired, demand, ceiling, cleanSince, now } = input;
  // A clock that stepped back leaves the row's stamps in the future, and a negative elapsed time would hold the cut and its
  // cooldown until the clock caught up: such a stamp counts from now (a hold that returns the re-stamped row).
  const back = (t: number | null): number | null => (t !== null && t > now ? now : t);
  const state: AdaptiveState | null = stored === null || (stored.movedAt <= now && back(stored.lastLowerAt) === stored.lastLowerAt
    && back(stored.lastRaiseAt) === stored.lastRaiseAt) ? stored
    : { ...stored, movedAt: Math.min(stored.movedAt, now), lastLowerAt: back(stored.lastLowerAt), lastRaiseAt: back(stored.lastRaiseAt) };
  const row: AdaptiveState = state ?? { effective: ceiling, ceiling, movedAt: now, move: 'ceiling', signals: [], lastLowerAt: null, lastRaiseAt: null };
  let held: AdaptiveState | null = state;

  if (state !== null) {
    // The ceiling first. At the old ceiling the cap follows a raised one; above a lowered one it drops to it.
    if (state.effective === state.ceiling && ceiling !== state.ceiling) return atCeiling(state, ceiling, now);
    if (state.effective > ceiling) return atCeiling(state, ceiling, now);
    // A cut whose last move is an hour old: at restart, and while any signal fires (a cut held by standing signals, plan Q4),
    // the cap starts at the ceiling, and the next corroborated sample lowers it again from there. A clean cut is never reset
    // by age: it stays in force and idle recovery climbs it one step an hour (spec 5.2, D-9358, D-9364).
    const aged = now - state.movedAt >= ADAPTIVE_RESTART_MAX_AGE_MS && state.effective !== ceiling;
    if (aged && (input.restart || fired.length > 0)) return atCeiling(state, ceiling, now, true);
    // A raised or lowered ceiling the cap sits below: remembered, no move.
    if (state.ceiling !== ceiling) held = { ...state, ceiling };
  }

  const hold: AdaptiveStepResult = { next: held, move: null };

  if (fired.length >= 2) {
    if (row.effective <= 1) return hold;
    if (row.lastLowerAt !== null && now - row.lastLowerAt < ADAPTIVE_COOLDOWN_MS) return hold;
    return {
      next: { ...row, effective: loweredFrom(row.effective), ceiling, movedAt: now, move: 'lower', signals: [...fired], lastLowerAt: now },
      move: 'lower',
    };
  }
  if (fired.length > 0 || row.effective >= ceiling) return hold;

  const sinceRaise = row.lastRaiseAt === null ? Number.POSITIVE_INFINITY : now - row.lastRaiseAt;
  const clean = now - cleanSince;
  const move: CapAdaptiveMove | null =
    demand ? (clean >= ADAPTIVE_RAISE_CLEAN_MS && sinceRaise >= ADAPTIVE_RAISE_CLEAN_MS ? 'raise' : null)
      : (clean >= ADAPTIVE_IDLE_CLEAN_MS && sinceRaise >= ADAPTIVE_IDLE_CLEAN_MS ? 'idle-raise' : null);
  if (move === null) return hold;
  return { next: { ...row, effective: Math.min(ceiling, row.effective + 1), ceiling, movedAt: now, move, signals: [], lastRaiseAt: now }, move };
}

// ── the cap in force ─────────────────────────────────────────────────────────────────────────────────────────

/** The stored row as the store answers it: three conditions a caller handles differently, so three kinds (no overloaded null). */
export type AdaptiveCapRead =
  | { readonly kind: 'absent' }
  | { readonly kind: 'row'; readonly row: AdaptiveState }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** The adaptive block at `now`, or `null` when the cap in force is just the ceiling: no row, an unreadable one, or a lane that
 *  is not keeping the row (`lanePassAt`, the end of its last pass, is `null` or more than `ADAPTIVE_LANE_STALE_MS` old: a lane
 *  that died or has not run since boot). While the lane lives the stored row stands whatever its age: only the lane ages a
 *  row (`adaptiveStep`, D-9358), so the row, its feed line and the cap in force agree (D-9364, review 4979 F1). The effective
 *  cap is clamped to the ceiling, and a row that sat at its own stored ceiling follows a new one. `mode` is `live` iff `armed`. */
export function adaptiveInForce(read: AdaptiveCapRead, ceiling: number, armed: boolean, now: number, lanePassAt: number | null): CapAdaptiveNow | null {
  if (read.kind !== 'row') return null;
  if (lanePassAt === null || now - lanePassAt > ADAPTIVE_LANE_STALE_MS) return null;
  const row = read.row;
  const effective = row.effective >= row.ceiling ? ceiling : Math.min(row.effective, ceiling);
  return { mode: armed ? 'live' : 'shadow', ceiling, effective: Math.max(1, effective), signals: row.signals, movedAt: row.movedAt };
}

// ── the feed line ────────────────────────────────────────────────────────────────────────────────────────────

/** One move's feed line (record only). `from` is the effective cap before the move, `next` the row the move wrote. `aged` is
 *  `null` unless the move is an age reset (`AdaptiveStepResult.aged`), and then the signals firing at it (none: at restart).
 *  In shadow the line says what the cap WOULD do. An age reset says so and names what fired, so the shadow week counts the
 *  sawtooth (spec section 9); a move that only follows the operator's ceiling never does (review 4979 F3). The key names the
 *  time and the number, so a move is one line however often it is told. */
export function adaptiveMoveNotice(from: number, next: AdaptiveState, mode: 'shadow' | 'live', aged: readonly CapSignal[] | null = null): { title: string; body: string; dedupeKey: string } {
  const would = mode === 'shadow';
  const to = next.effective;
  const arrow = `${from} → ${to}`;
  let title: string;
  let why: string;
  switch (next.move) {
    case 'lower':
      title = `run cap ${would ? 'would lower' : 'lowered'} ${arrow} (${next.signals.join(', ')})`;
      why = `Two or more signs of a strained box agreed (${next.signals.join(', ')}), so the cap ${would ? 'would be' : 'is'} halved.`;
      break;
    case 'raise':
      title = `run cap ${would ? 'would raise' : 'raised'} ${arrow}`;
      why = `Nothing has been wrong for 30 minutes and a coordinator is waiting for a slot, so the cap ${would ? 'would go' : 'goes'} up one step.`;
      break;
    case 'idle-raise':
      title = `run cap ${would ? 'would raise' : 'raised'} ${arrow}`;
      why = `Nothing has been wrong for an hour, so the cap ${would ? 'would go' : 'goes'} up one step.`;
      break;
    case 'ceiling': {
      const when = aged === null ? '' : aged.length === 0 ? 'at restart' : `while ${aged.join(', ')} ${aged.length === 1 ? 'fires' : 'fire'}`;
      title = `run cap ${would ? 'would go back to' : 'back to'} the ceiling, ${to}${aged === null ? '' : ` (the cut aged out ${when})`}`;
      why = aged === null ? `The cap ${would ? 'would follow' : 'follows'} the ceiling (${next.ceiling}).`
        : `The last cut is an hour old ${when}, so the cap ${would ? 'would start' : 'starts'} again at the ceiling (${next.ceiling}).`;
      break;
    }
  }
  const effect = would
    ? 'Shadow only: new starts still use the ceiling.'
    : 'It limits new starts only; nothing running is stopped.';
  return { title, body: `${why} ${effect}`, dedupeKey: `run-cap:adaptive:${next.movedAt}:${to}` };
}
