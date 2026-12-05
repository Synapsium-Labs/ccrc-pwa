// L4, context C5 (Coordination). The adaptive dispatch cap's lane (collaboration design 2026-12-01 section 5, plan
// 2026-12-04-overlord-collab-adaptive-cap Task 9): once a minute it gathers one `AdaptiveSample` from readers it is
// handed, asks `coord/adaptiveCap.ts` which signals fire (`signalsOf`) and what the stored effective cap does about them
// (`adaptiveStep`), and ACTS on the answer: the row (`CoordStore.setAdaptiveCap`, whose one caller is this file), the
// feed line on a move, one log line. Every decision is `adaptiveCap.ts`'s; this file gathers and writes.
//
// Why a lane of its own and not the pressure lane grown: `pressureLane.ts` HOLDS readings (host pressure, the test
// queue) and records them; this lane is the one owner of a different fact, the adaptive cap row, and decides and
// writes it from several readers at once. Folding the two would give the readings' holder a writer's job.
//
// The clean clock (`cleanSince`) is in memory and starts at the lane's construction (plan Q3): a restart is clean from
// boot, so a lowered cap climbs no sooner than a clean window after it. So is the end of the last pass (`lastPassAt`,
// D-9364): the stored row is the cap in force only while this lane keeps it, and that stamp is how the reader knows.
import type { AdaptiveSample } from './coord/adaptiveCap.js';
import { adaptiveMoveNotice, adaptiveStep, isStallObservation, signalsOf, ADAPTIVE_WINDOW_MS, type AdaptiveState } from './coord/adaptiveCap.js';
import type { WatcherCoordPort } from './coord/ports.js';
import { laneArmRowViewOf } from './coord/laneArm.js';
import { capCeiling, type HostMachinePort } from './coord/dispatch.js';
import { CAP_ADAPTIVE_LANE } from '../../shared/lane-arm.js';
import type { NotifyLog } from './notifylog.js';
import { notify } from './notice.js';

/** What the lane asks of the store: its row, its demand, the stall rows and their runs, the feed archive, and the three
 *  members the ceiling (`dispatch.ts#capCeiling`) is read through. */
export type AdaptiveCapLaneCoord = Pick<WatcherCoordPort,
  'adaptiveCapRead' | 'setAdaptiveCap' | 'admissionDemand' | 'stallObservationsSince' | 'run' | 'hasNotice' | 'recordFeedEvent'
  | 'caps' | 'capMode' | 'laneArmSetting'>;

/** Every reading the sample is made of, as a function so a test hands fakes and the watcher hands the live ones. */
export interface AdaptiveCapLaneDeps {
  readonly coord: AdaptiveCapLaneCoord;
  readonly notifyLog?: NotifyLog | undefined;
  /** The host's size, which the automatic ceiling derives from (`dispatch.ts#capNow`). */
  readonly hostMachine: HostMachinePort | undefined;
  readonly memory: () => AdaptiveSample['memory'];
  /** The wake gate's headroom floor in bytes (0: off), from the one config reader. */
  readonly headroomFloorBytes: () => number;
  readonly fleet: () => AdaptiveSample['fleet'];
  readonly provider: () => AdaptiveSample['provider'];
  readonly testQueue: (at: number) => AdaptiveSample['testQueue'];
}

/** Whether two rows are the same row, field by field (the signals as a list). */
function sameRow(a: AdaptiveState, b: AdaptiveState): boolean {
  return a.effective === b.effective && a.ceiling === b.ceiling && a.movedAt === b.movedAt && a.move === b.move
    && a.lastLowerAt === b.lastLowerAt && a.lastRaiseAt === b.lastRaiseAt
    && a.signals.length === b.signals.length && a.signals.every((s, i) => s === b.signals[i]);
}

export class AdaptiveCapLane {
  /** The time of the last sample a signal fired in, or the lane's construction (plan Q3). In memory. */
  private cleanSince: number;
  /** The unreadable-row detail last warned of, so the same detail is said once. */
  private warnedUnreadable: string | null = null;
  /** The unmeasured signals last named in the log (`, `-joined; empty: all measured, which boot assumes). */
  private saidUnmeasured = '';
  /** Whether a step has run and its row been written since boot: the first is the restart step (spec 5.2's restart rule,
   *  D-9358; review 5002 F1). */
  private stepped = false;
  /** The end of the last pass that ran without throwing, or `null` before the first (D-9364). In memory. */
  private passedAt: number | null = null;

  constructor(private readonly deps: AdaptiveCapLaneDeps, now: number = Date.now()) {
    this.cleanSince = now;
  }

  /** The end of the last pass that did not throw (the `now` it ran at), or `null` before the first: the cap in force reads
   *  the stored row only while this is recent (`adaptiveCap.ts#adaptiveInForce`, D-9364). */
  lastPassAt(): number | null { return this.passedAt; }

  /** The stall observations of the window, each mapped to its run's session (null when the run has no session yet). Only
   *  stall observations are read (`isStallObservation`): the table carries other run events, whose runs are never read
   *  here (review 4979 F2). One `run` read per distinct run. A run read that fails, throws or finds no run makes the whole
   *  read unmeasured, never a row with no session: `stall-burst` then reads unmeasured, not clear. */
  private stallsOf(now: number): AdaptiveSample['stalls'] {
    const read = this.deps.coord.stallObservationsSince(now - ADAPTIVE_WINDOW_MS);
    if (!read.ok) return { ok: false };
    const sessions = new Map<number, string | null>();
    const rows: { sessionId: string | null; at: number; detail: string }[] = [];
    for (const o of read.rows) {
      if (o.detail === null || !isStallObservation(o.detail)) continue;
      if (!sessions.has(o.runId)) {
        let r: ReturnType<AdaptiveCapLaneCoord['run']>;
        try { r = this.deps.coord.run(o.runId); } catch { return { ok: false }; }
        if (!r.ok || r.run === null) return { ok: false };
        sessions.set(o.runId, r.run.sessionId);
      }
      rows.push({ sessionId: sessions.get(o.runId)!, at: o.at, detail: o.detail });
    }
    return { ok: true, rows };
  }

  /** One sample's pass. Never throws: a failure is logged and the next minute asks again. A pass that threw leaves the
   *  last-pass stamp where it was, so a lane that keeps failing stops holding the cap below the ceiling (D-9364). */
  pass(now: number): void {
    try {
      this.step(now);
      this.passedAt = now;
    } catch (err) {
      console.warn(`ccrc-server: run cap: the adaptive pass failed (${err instanceof Error ? err.message : String(err)}); asked again next minute`);
    }
  }

  private step(now: number): void {
    const { coord } = this.deps;
    const read = coord.adaptiveCapRead();
    if (read.kind === 'unreadable') {
      // Fail open to today: the cap in force is the ceiling, and a row this lane could not read is never written over.
      if (read.detail !== this.warnedUnreadable) {
        this.warnedUnreadable = read.detail;
        console.warn(`ccrc-server: run cap: the adaptive cap row is unreadable (${read.detail}); the cap stays at its ceiling and the row is left as it is`);
      }
      return;
    }
    this.warnedUnreadable = null;
    const state = read.kind === 'row' ? read.row : null;

    const sample: AdaptiveSample = {
      memory: this.deps.memory(),
      headroomFloorBytes: this.deps.headroomFloorBytes(),
      fleet: this.deps.fleet(),
      stalls: this.stallsOf(now),
      provider: this.deps.provider(),
      testQueue: this.deps.testQueue(now),
    };
    const { fired, unmeasured } = signalsOf(sample, now);
    // A firing sample restarts the clean clock; so does a clock that stepped back past it (a negative clean time).
    if (fired.length > 0 || this.cleanSince > now) this.cleanSince = now;
    // An unmeasured signal never fires, so a blind sample looks clean (spec 5.2): name the blind ones, once per change.
    const blind = unmeasured.join(', ');
    if (blind !== this.saidUnmeasured) {
      this.saidUnmeasured = blind;
      console.warn(blind === '' ? 'ccrc-server: run cap: every adaptive signal is measured again'
        : `ccrc-server: run cap: unmeasured this sample, so they cannot fire: ${blind}`);
    }

    // The restart is spent only by a step whose row was written: a throw while its inputs are read (review 4979 F7) or
    // while the row is written (review 5002 F1) leaves it for the next pass.
    const { next, move, aged } = adaptiveStep(state, {
      fired, demand: coord.admissionDemand(), ceiling: capCeiling(coord, this.deps.hostMachine), cleanSince: this.cleanSince, now, restart: !this.stepped,
    });
    if (next !== null && (state === null || !sameRow(state, next))) coord.setAdaptiveCap(next);
    this.stepped = true;
    if (next === null || move === null) return;

    const mode = laneArmRowViewOf(CAP_ADAPTIVE_LANE, coord.laneArmSetting(CAP_ADAPTIVE_LANE)).live ? 'live' : 'shadow';
    const n = adaptiveMoveNotice(state?.effective ?? next.ceiling, next, mode, aged === true ? fired : null);
    // Once per key: the archive is asked before the write, so a restart or a repeat of the same move writes nothing twice.
    if (!coord.hasNotice('coord', '', n.dedupeKey)) {
      notify({ notifyLog: this.deps.notifyLog, coord }, { kind: 'coord', sessionId: '', runId: null, title: n.title, body: n.body },
        'record-only', { dedupeKey: n.dedupeKey, lane: 'run cap', degraded: 'the adaptive cap moved, feed archive degraded' });
    }
    console.warn(`ccrc-server: run cap: ${n.title}`);
  }
}
