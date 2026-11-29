// The next step a request offers, and where a tap on it goes (Overlord spec §5.4, §3.8; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 1, Table 1, HQ1 to HQ5, fix round 1 F2, F5, F16).
// Ring L1, context C5 (Coordination). PURE: no `fs`, no store, no clock. It imports `shared/` and one type from `../prstate.ts`
// (the merge-queue word, type only, as `./landing.ts` takes it; slug `next-step-queue-type-from-prstate`).
//
// ONLY FROM MEASURED FACTS. `nextStepFor` answers a step from the request's state and its linked runs, first match of Table 1.
// Any fact it cannot read answers a reason of its own (`state-unmeasured`, `pr-unmeasured`), never "nothing to do": a sibling
// run whose pull request is not measured could be a second open one, so that row runs before the single-PR rows (F5).
//
// THE TAP'S REFUSAL SET. `tapTargetOf` decides whether a tap can be addressed at all (F16); the L4 tap only calls it. It never
// re-runs `nextStepFor`: the operator chose the step (HQ5).
import { isRequestState, isTerminalRequestState } from '../../../shared/overlordRequests.js';
import { isRunState, type PrState } from '../../../shared/api.js';
import { isNextStep, isNextStepNone, type NextStep, type NextStepNone } from '../../../shared/nextSteps.js';
import { NEXT_STEP_TAP_REFUSALS } from '../../../shared/refusal.js';
import type { PrQueue } from '../prstate.js';

/** The next steps' words as this directory's files spell them (the steps and the none reasons, L0's maps, and the tap's two
 *  refusal words), for the coordination directory's kebab-token census. Each rides an answer's `step`, `why` or a tap's
 *  refusal, never a mail or run code. */
export const isNextStepKebab = (word: string): boolean =>
  isNextStep(word) || isNextStepNone(word) || Object.hasOwn(NEXT_STEP_TAP_REFUSALS, word);

/** One linked run, as the facts reader measured it. `runState` is the stored word (a word this build lacks is carried). */
export interface NextStepRun {
  readonly runId: number;
  readonly runState: string;
  /** Its session's pull-request reading and queue word, or `unmeasured` when the watcher holds no reading for it. */
  readonly pr: { readonly state: PrState; readonly queue: PrQueue | 'absent' } | 'unmeasured';
  /** When the run last entered `awaiting-review` (null: never), and its latest review run (null: none), or `unmeasured` (F2). */
  readonly review: {
    readonly enteredReviewAt: number | null;
    readonly latest: { readonly state: string; readonly closedAt: number | null } | null;
  } | 'unmeasured';
}

export interface NextStepInput {
  /** The request's stored state word. */
  readonly requestState: string;
  readonly runs: readonly NextStepRun[];
  /** Review comments waiting on the one pull request. W2 always passes `unmeasured` (HQ2). */
  readonly comments: 'waiting' | 'none' | 'unmeasured';
}

export type NextStepAnswer =
  | { readonly step: NextStep; readonly runId: number; readonly pr: number }
  | { readonly step: null; readonly why: NextStepNone };

/** The phases a measured reading can carry; anything else (`unknown`, `unchecked`, a word this build lacks) is not measured. */
const MEASURED_PHASES: readonly string[] = ['none', 'no-commits', 'open', 'draft', 'merged', 'closed'];
/** The phases of a pull request that is open: the one list, which the facts reader's keep rule imports (review 4342, D). */
export const OPEN_PHASES: readonly string[] = ['open', 'draft'];
/** The queue words that leave the pull request landable: measured, and not in the queue or landed by it. */
const LANDABLE_QUEUE: readonly string[] = ['none', 'dequeued'];
/** The queue words that are no evidence: nothing was asked (`absent`), or asked and not answered (`unmeasured`). */
const NO_QUEUE_EVIDENCE: readonly string[] = ['absent', 'unmeasured'];

const none = (why: NextStepNone): NextStepAnswer => ({ step: null, why });

/** Did the run's latest review accept the round it is in: a `done` review closed at or after the run last entered review. */
function reviewAccepted(review: Exclude<NextStepRun['review'], 'unmeasured'>): boolean {
  const { enteredReviewAt, latest } = review;
  return latest !== null && latest.state === 'done' && latest.closedAt !== null && enteredReviewAt !== null
    && latest.closedAt >= enteredReviewAt;
}

/** Table 1, first match. */
export function nextStepFor(input: NextStepInput): NextStepAnswer {
  if (!isRequestState(input.requestState)) return none('state-unmeasured');
  if (input.requestState !== 'in-progress') return none('not-in-progress');
  if (input.runs.some((r) => r.pr === 'unmeasured' || !MEASURED_PHASES.includes(r.pr.state.phase))) return none('pr-unmeasured');
  const open = input.runs.filter((r) => r.pr !== 'unmeasured' && OPEN_PHASES.includes(r.pr.state.phase));
  if (open.length === 0) return none('no-pr');
  if (open.length > 1) return none('several-prs');
  const run = open[0]!;
  const pr = run.pr as Exclude<NextStepRun['pr'], 'unmeasured'>;
  if (pr.state.number === null || pr.state.checks === 'unmeasured') return none('pr-unmeasured');
  const step = (s: NextStep): NextStepAnswer => ({ step: s, runId: run.runId, pr: pr.state.number! });
  if (pr.state.checks === 'fail') return step('fix-checks');
  if (input.comments === 'waiting') return step('address-comments');
  if (pr.state.phase !== 'open' || pr.state.checks !== 'pass') return none('none-obvious');
  if (NO_QUEUE_EVIDENCE.includes(pr.queue)) return none('pr-unmeasured');
  if (run.review === 'unmeasured') return none('pr-unmeasured');
  if (!isRunState(run.runState) || run.runState === 'unknown') return none('state-unmeasured');
  if (run.runState === 'awaiting-review' && run.review.enteredReviewAt === null) return none('pr-unmeasured');
  const accepted = run.runState === 'merging' || (run.runState === 'awaiting-review' && reviewAccepted(run.review));
  if (LANDABLE_QUEUE.includes(pr.queue) && accepted) return step('land-it');
  if (run.runState === 'awaiting-review' && !accepted) return none('review-pending');
  return none('none-obvious');
}

/** Where a tap goes (HQ5, F16): an owned, open request whose owner's coordinator was resolved. A request this build cannot read
 *  the state of is `unmeasured`, never `no-owner`; an ended one, a parent and an unrouted one have no owner to prompt. */
export function tapTargetOf(
  request: { readonly state: string; readonly owner: string | null } | 'absent',
  coordinator: { readonly sessionId: string } | { readonly unresolved: string },
): { readonly ok: true; readonly sessionId: string }
  | { readonly ok: false; readonly error: 'not-found' | 'unmeasured' | 'no-owner' | 'no-coordinator'; readonly detail?: string } {
  if (request === 'absent') return { ok: false, error: 'not-found' };
  if (!isRequestState(request.state)) return { ok: false, error: 'unmeasured', detail: 'the request carries a state this build cannot read' };
  if (isTerminalRequestState(request.state)) return { ok: false, error: 'no-owner', detail: 'the request has ended' };
  if (request.owner === null) return { ok: false, error: 'no-owner', detail: 'the request has no owner' };
  if ('unresolved' in coordinator) return { ok: false, error: 'no-coordinator', detail: coordinator.unresolved };
  return { ok: true, sessionId: coordinator.sessionId };
}
