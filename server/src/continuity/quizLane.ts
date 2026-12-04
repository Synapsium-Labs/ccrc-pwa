// L4 delivery, context C3 (Session Conversation): the weekly replay quiz lane (Overlord spec §3.3.9 C52, Table 11.1c "The
// renewal lane, the weekly replay quiz"; W1a, the replay quiz piece, plan `w1a-replay-quiz.md` Task 4; W0-28 ruled B). Its
// rules are L1 (`quiz.ts#quizLaneVerdict`, `quiz.ts#quizItemsToSettle`); this file reads the facts through its port, asks
// the rules, settles and raises.
//
// THE LANE REMINDS, IT NEVER RUNS (slug quiz-lane-reminds-not-runs). History's quiz driver refuses inside a pane; ccrc's own
// weekly timer runs it (`deploy/history-quiz-unattended.mjs`, run 3212), never this lane. Since run 4809 the lane's effects
// are two, both through the ledger's existing server moves (actor `ccrc`): it raises one operator item a week, and only when
// the unattended run's last tick of the week says it is physically blocked (`QUIZ_BLOCKED_WORDS`), the item naming what
// blocks it; and it settles the open quiz items a confirmed run made moot (citing that run) and every blocked item of a week
// that has ended, with or without a confirmed run. It runs no
// process, reads no history file, writes no marker and records no run: `continuity-quiz-lane.test.ts` pins its imports.
// While the record path is absent (`QUIZ_RECORD_READY`, ask 434) it raises nothing.
import type { RaiseItemInput } from '../coord/ledgersStore.js';
import type { LaneArmBaseline } from '../coord/laneArm.js';
import type { LaneArmQuizTick } from '../../../shared/lane-arm.js';
import {
  QUIZ_ITEM_PROGRAMME, quizBlockedTitle, quizItemsToSettle, quizLaneVerdict, type QuizConfirmedRun, type QuizLaneHold, type QuizRead,
} from './quiz.js';
import { utcIsoWeek } from '../time/rules.js';

/** An open item as the settle pass reads it. */
export interface QuizOpenItem { readonly id: number; readonly title: string; readonly raisedBy: string; readonly raisedAt: number }

/** What the lane reads and writes, declared here by its consumer (built by `quizStore.ts#quizLanePortOf`). Each read
 *  answers its failure rather than throwing; `raise` and `settle` throw on a write that failed, and the lane's row catches it. */
export interface QuizLanePort {
  readonly recordReady: boolean;
  /** When each confirmed run was recorded (wall ms). */
  recordedAts(): QuizRead<readonly number[]>;
  /** Whether any recorded run waits for the operator's ruling. */
  pendingWaits(): QuizRead<boolean>;
  baseline(): LaneArmBaseline;
  /** Whether an item with any of these titles was ever raised on the quiz's programme by `ccrc`, in any state. */
  itemRaised(titles: readonly string[]): QuizRead<boolean>;
  /** The unattended run's last tick as it posted it, or null before its first (run 4809). */
  status(): QuizRead<LaneArmQuizTick | null>;
  /** The newest confirmed run, or null when none is (run 4809). */
  latestConfirmed(): QuizRead<QuizConfirmedRun | null>;
  /** The open items on the quiz's programme (run 4809). */
  openItems(now: number): QuizRead<readonly QuizOpenItem[]>;
  raise(input: RaiseItemInput, now: number): number;
  /** Closes one open item as ccrc's own act (the ledger's `settle`), with its note (run 4809). */
  settle(id: number, note: string, now: number): void;
}

export type QuizLaneResult = ({ readonly kind: 'hold'; readonly why: QuizLaneHold } | { readonly kind: 'raised'; readonly id: number; readonly title: string })
  & { readonly settled: readonly number[] };

/** One pass: settle what a confirmed run has made moot, then read, decide and raise at most one item. A hold because a read
 *  failed is logged once, naming each read that failed (review 2121 F2), as the sibling lanes log theirs; so is a settle pass
 *  whose reads failed; no other hold logs. */
export function runQuizLane(port: QuizLanePort, now: number, log: (line: string) => void): QuizLaneResult {
  const settled = settleQuizItems(port, now, log);
  const week = utcIsoWeek(now);
  const recordedAts = port.recordedAts();
  const pendingWaits = port.pendingWaits();
  const baseline = port.baseline();
  const status = port.status();
  const itemRaised = port.itemRaised([quizBlockedTitle(week.key)]);
  const verdict = quizLaneVerdict({ recordReady: port.recordReady, now, week, recordedAts, pendingWaits, baseline, itemRaised, status });
  if (verdict.kind === 'hold') {
    if (verdict.why === 'unmeasured') {
      const failed = ([['recorded runs', recordedAts], ['pending runs', pendingWaits], ['baseline', baseline], ['raised items', itemRaised], ['last tick', status]] as const)
        .flatMap(([what, r]) => (r.ok ? [] : [`${what}: ${r.detail}`]));
      log(`ccrc-server: the quiz lane raised nothing: a read failed (${failed.join('; ')})`);
    }
    return { ...verdict, settled };
  }
  const { title, why, how } = verdict.item;
  const id = port.raise({
    program: QUIZ_ITEM_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do', title, why, how: [...how], options: null,
    // `soon` with no label: nothing pushes, at raise or later (A20); never blocking, since no work stops on one week's run.
    neededBy: 'soon', soonLabel: null, secretSlot: null,
    // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class; why the week's run is blocked
    // on this box is a fact only the operator holds.
    operatorClass: 'O5',
  }, now);
  return { kind: 'raised', id, title, settled };
}

/** Run 4809: settles every open quiz item a confirmed run made moot (`quizItemsToSettle`), citing that run, so the first
 *  confirmed baseline closes the "run the quiz" items standing, and every blocked item of a week that has ended, with or without
 *  a confirmed run. A read that failed settles nothing and logs once. */
function settleQuizItems(port: QuizLanePort, now: number, log: (line: string) => void): readonly number[] {
  const latest = port.latestConfirmed();
  const open = port.openItems(now);
  if (!latest.ok || !open.ok) {
    const failed = ([['newest confirmed run', latest], ['open items', open]] as const).flatMap(([what, r]) => (r.ok ? [] : [`${what}: ${r.detail}`]));
    log(`ccrc-server: the quiz lane settled nothing: a read failed (${failed.join('; ')})`);
    return [];
  }
  const moves = quizItemsToSettle(open.value, latest.value, utcIsoWeek(now).key);
  for (const m of moves) port.settle(m.id, m.note, now);
  return moves.map((m) => m.id);
}
