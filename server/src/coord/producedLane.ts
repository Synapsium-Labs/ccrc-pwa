// L4, context C5 (Coordination). THE PRODUCED CLOCK'S LANE (collaboration design 2026-12-01 section 6.1; plan
// 2026-12-05-overlord-collab-produced-clock, Task 6). `watch.ts#judgeStall` calls `producedPass` where it called
// `stallVerdict` alone. Every decision is `producedClock.ts`'s (the start, the consult gate, the false-ring predicate, the
// two feed lines) or `stall.ts`'s (the verdict); this file READS (the branch tip, through the ref files) and WRITES (the tip
// row, one feed line), and hands the verdict one number as data, `StallInput.producedFrom`.
//
// Shadow: the verdict the lane answers is today's, from today's input, untouched. It runs the verdict a second time with the
// produced start and records in the feed where that second answer is a quiet r1 and today's is not (would have rung sooner),
// and where such a ring would have been false. Live: the second input is the answer, which moves r1's due time and the start
// r1's body names, and nothing else.
//
// The tip is read only where the clock is consulted, from the branch the tick's own registry rows name (`doneBranchFrom`):
// the lane makes no registry read of its own. Anything it cannot read makes the clock `unmeasured` and the verdict today's.
import type { SessionRecord } from '../registry.js';
import type { FleetIO } from '../io.js';
import type { NotifyLog } from '../notifylog.js';
import { notify } from '../notice.js';
import { STALL_PRODUCED_LANE } from '../../../shared/lane-arm.js';
import { doneBranchFrom, doneRunOf } from './fingerprint.js';
import { readBranchTip } from './gitref.js';
import { laneArmRowViewOf } from './laneArm.js';
import type { WatcherCoordPort } from './ports.js';
import {
  producedConsulted, producedFalseRing, producedNotices, producedStart, producedWouldRing, type ProducedNotice, type ProducedTip,
} from './producedClock.js';
import { noteRunTip } from './runTipStore.js';
import {
  rungDoneAt, stallBackoff, stallFacts, stallMarkView, stallR1QuietFrom, stallVerdict, type StallInput, type StallVerdict,
} from './stall.js';

/** What the lane reads and writes through: the ref files, the projects root they sit under, and the feed's ring. */
export interface ProducedLaneDeps {
  readonly io: FleetIO;
  readonly projectsRoot: string;
  readonly notifyLog?: NotifyLog | undefined;
}
/** What the lane asks of the store: `coord.db` for the tip row, the lane row, and the feed archive. */
export type ProducedLaneCoord = Pick<WatcherCoordPort, 'db' | 'laneArmSetting' | 'hasNotice' | 'recordFeedEvent'>;
/** The tick's rows, which are all the lane reads of the registry. */
export interface ProducedLaneTick { readonly records: readonly SessionRecord[] }
export interface ProducedPass { readonly input: StallInput; readonly verdict: StallVerdict }

/** The time the lane first saw the run's branch tip as it stands. Up to three ref reads (`readBranchTip`). */
async function readTip(deps: ProducedLaneDeps, store: ProducedLaneCoord, input: StallInput, tick: ProducedLaneTick, now: number): Promise<ProducedTip> {
  const run = input.subject.primary;
  const resolved = doneBranchFrom(doneRunOf({ sessionId: run.sessionId, project: run.project, branch: null }), { listed: true, records: tick.records });
  if (!resolved.ok) return { kind: 'unmeasured' };
  try {
    const sha = await readBranchTip(deps.io, deps.projectsRoot, run.project, resolved.branch);
    return sha === null ? { kind: 'unmeasured' } : { kind: 'seen', at: noteRunTip(store.db, run.id, sha, now).seenAt };
  } catch {
    return { kind: 'unmeasured' };   // a row that cannot be written is a tip the clock did not measure
  }
}

/** One feed line, once per key: the archive is asked first, so a restart or a repeat writes nothing twice. */
function raise(deps: ProducedLaneDeps, store: ProducedLaneCoord, runId: number, n: ProducedNotice): void {
  if (store.hasNotice('coord', '', n.dedupeKey)) return;
  notify({ notifyLog: deps.notifyLog, coord: store }, { kind: 'coord', sessionId: '', runId, title: n.title, body: n.body },
    'record-only', { dedupeKey: n.dedupeKey, lane: 'stall clock', degraded: 'the produced clock would have rung, feed archive degraded' });
}

/** The verdict the stall lane acts on, and the input it acts on it with (the coordinator re-measure reads it too). */
export async function producedPass(
  deps: ProducedLaneDeps, store: ProducedLaneCoord, input: StallInput, tick: ProducedLaneTick, now: number,
): Promise<ProducedPass> {
  const today: ProducedPass = { input, verdict: stallVerdict(input, now) };
  const facts = stallFacts(input);
  const mark = input.w2?.mark;
  const worker = input.worker;
  if (!producedConsulted(input, facts) || mark === undefined || !mark.ok || worker.present !== true) return today;

  const start = producedStart(input, mark, stallMarkView(mark, worker.live), await readTip(deps, store, input, tick, now));
  if (start === 'unmeasured') return today;
  const produced: StallInput = { ...input, producedFrom: start };
  // A row that is absent or unreadable is not live (`laneArmRowViewOf`), so it runs as shadow.
  if (laneArmRowViewOf(STALL_PRODUCED_LANE, store.laneArmSetting(STALL_PRODUCED_LANE)).live) {
    return { input: produced, verdict: stallVerdict(produced, now) };
  }

  try {
    const run = input.subject.primary;
    const key = facts.episodeKeyMs;
    const notices = producedNotices(run, key, now, stallR1QuietFrom(input, facts) - start);
    if (producedWouldRing(today.verdict, stallVerdict(produced, now))) raise(deps, store, run.id, notices.wouldRing);
    else if (!store.hasNotice('coord', '', notices.falseRing.dedupeKey) && producedFalseRing({
      ringed: store.hasNotice('coord', '', notices.wouldRing.dedupeKey), r1Sent: rungDoneAt(input, 'quiet', 1, key) !== null,
      producedFrom: start, quietMs: stallBackoff(input).quietMs, now,
    })) raise(deps, store, run.id, notices.falseRing);
  } catch (err) {
    // The record is shadow's only output: a failure to write it costs the line, never today's verdict.
    console.warn(`ccrc-server: stall clock: the produced clock's feed line failed (${err instanceof Error ? err.message : String(err)})`);
  }
  return today;
}
