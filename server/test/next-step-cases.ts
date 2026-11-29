// Overlord W2, home requests A (plan w2-home-requests.md, Task 1): the cases over `nextStepFor` and `tapTargetOf`, each over
// hand-built facts. `next-step.test.ts` runs them against the real module and a mutation tester runs them against each mutant, so
// one list of cases is both the suite and the mutation floor's judge.
//
// THE ORACLE. These expectations are written from the decision table alone (first match wins, top to bottom), never from the
// decider's source. The one re-implementation of the table in this file, `expectedAnswer`, is likewise written from the table.
import { expect } from 'vitest';
import { UNCHECKED_PR } from '../../shared/api.js';
import type { PrChecks, PrPhase } from '../../shared/api.js';
import { NEXT_STEPS, NEXT_STEP_NONES } from '../../shared/nextSteps.js';
import type { NextStepNone } from '../../shared/nextSteps.js';
import { REQUEST_STATES, TERMINAL_REQUEST_STATES, OPEN_REQUEST_STATES } from '../../shared/overlordRequests.js';
import type { PrQueue } from '../src/prstate.js';
import type { NextStepInput, NextStepRun, NextStepAnswer } from '../src/coord/nextStep.js';

export interface NextStepModule {
  nextStepFor(input: NextStepInput): NextStepAnswer;
  tapTargetOf(request: { readonly state: string; readonly owner: string | null } | 'absent',
    coordinator: { readonly sessionId: string } | { readonly unresolved: string }):
    { readonly ok: true; readonly sessionId: string }
    | { readonly ok: false; readonly error: 'not-found' | 'unmeasured' | 'no-owner' | 'no-coordinator'; readonly detail?: string };
}
interface Case { readonly name: string; readonly run: (m: NextStepModule) => void }

// ---------------------------------------------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------------------------------------------
type Review = NextStepRun['review'];
type QueueWord = PrQueue | 'absent';
type PrFact = NextStepRun['pr'];

/** The eight PR phases, written out here (the shared list is module-private). */
const EIGHT_PHASES: readonly PrPhase[] = ['unchecked', 'none', 'no-commits', 'open', 'draft', 'merged', 'closed', 'unknown'];
const STRAY_PHASE = 'future-phase' as PrPhase;
const QUEUE_WORDS: readonly QueueWord[] = ['queued', 'dequeued', 'landed', 'none', 'unmeasured', 'absent'];
const CHECKS: readonly PrChecks[] = ['pass', 'fail', 'pending', 'unmeasured', null];
const NINE_RUN_STATES = ['planned', 'dispatched', 'working', 'awaiting-review', 'merging', 'closing', 'done', 'failed', 'unknown'];

const ENTERED = 1000;
const ACCEPTED: Review = { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: 1500 } };
const NO_REVIEW: Review = { enteredReviewAt: ENTERED, latest: null };
const OPEN_REVIEW: Review = { enteredReviewAt: ENTERED, latest: { state: 'working', closedAt: null } };
const FAILED_REVIEW: Review = { enteredReviewAt: ENTERED, latest: { state: 'failed', closedAt: 1500 } };
const OLD_ROUND: Review = { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: 500 } };
const AT_ENTRY: Review = { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: ENTERED } };
const DONE_NULL_CLOSE: Review = { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: null } };
const NEVER_ENTERED: Review = { enteredReviewAt: null, latest: null };
const NEVER_ENTERED_BUT_DONE: Review = { enteredReviewAt: null, latest: { state: 'done', closedAt: 1500 } };

interface RunOpts {
  runId?: number; number?: number | null; phase?: PrPhase; checks?: PrChecks; queue?: QueueWord; runState?: string;
  review?: Review; pr?: PrFact;
}
/** One run; the defaults are a green open PR #123 of run 7, out of the queue, whose run reads `merging` (so it is accepted). */
const mkRun = (o: RunOpts = {}): NextStepRun => ({
  runId: o.runId ?? 7,
  runState: o.runState ?? 'merging',
  pr: o.pr ?? {
    state: {
      ...UNCHECKED_PR, phase: o.phase ?? 'open', number: o.number === undefined ? 123 : o.number,
      checks: o.checks === undefined ? 'pass' : o.checks,
    },
    queue: o.queue ?? 'none',
  },
  review: o.review ?? ACCEPTED,
});
/** A sibling run whose PR is of the given phase and is no open PR (unless the phase says so). */
const sib = (runId: number, phase: PrPhase = 'merged'): NextStepRun =>
  mkRun({ runId, phase, number: 50 + runId, checks: 'pass', queue: 'landed', runState: 'done' });
const inp = (runs: readonly NextStepRun[], comments: NextStepInput['comments'] = 'none', requestState = 'in-progress'): NextStepInput =>
  ({ requestState, runs, comments });
const none = (why: NextStepNone): NextStepAnswer => ({ step: null, why });
const step = (s: 'fix-checks' | 'address-comments' | 'land-it', runId: number, pr: number): NextStepAnswer => ({ step: s, runId, pr });
const c = (name: string, run: (m: NextStepModule) => void): Case => ({ name, run });

// ---------------------------------------------------------------------------------------------------------------------------
// The table, once more, as an independent reader (used only by the exhaustive sweeps)
// ---------------------------------------------------------------------------------------------------------------------------
const MEASURED_PHASES: readonly string[] = ['none', 'no-commits', 'open', 'draft', 'merged', 'closed'];
const isOpenOrDraft = (r: NextStepRun): boolean => r.pr !== 'unmeasured' && (r.pr.state.phase === 'open' || r.pr.state.phase === 'draft');

function expectedAnswer(i: NextStepInput): NextStepAnswer {
  if (!(REQUEST_STATES as readonly string[]).includes(i.requestState)) return none('state-unmeasured'); // row 0
  if (i.requestState !== 'in-progress') return none('not-in-progress'); // row 1
  for (const r of i.runs) { // row 2
    if (r.pr === 'unmeasured' || !MEASURED_PHASES.includes(r.pr.state.phase)) return none('pr-unmeasured');
  }
  const open = i.runs.filter(isOpenOrDraft);
  if (open.length === 0) return none('no-pr'); // row 3
  if (open.length > 1) return none('several-prs'); // row 4
  const run = open[0]!;
  const pr = run.pr;
  if (pr === 'unmeasured') return none('pr-unmeasured'); // unreachable: row 2 held
  if (pr.state.number === null || pr.state.checks === 'unmeasured') return none('pr-unmeasured'); // row 5
  if (pr.state.checks === 'fail') return step('fix-checks', run.runId, pr.state.number); // row 6
  if (i.comments === 'waiting') return step('address-comments', run.runId, pr.state.number); // row 7
  if (pr.state.phase === 'draft' || pr.state.checks !== 'pass') return none('none-obvious'); // row 8
  if (pr.queue === 'absent' || pr.queue === 'unmeasured') return none('pr-unmeasured'); // row 9
  const review = run.review;
  if (review === 'unmeasured') return none('pr-unmeasured'); // row 10
  if (run.runState === 'unknown' || !NINE_RUN_STATES.includes(run.runState)) return none('state-unmeasured'); // row 11
  if (run.runState === 'awaiting-review' && review.enteredReviewAt === null) return none('pr-unmeasured'); // row 12
  const latest = review.latest;
  const accepted = run.runState === 'merging'
    || (run.runState === 'awaiting-review' && review.enteredReviewAt !== null && latest !== null
      && latest.state === 'done' && latest.closedAt !== null && latest.closedAt >= review.enteredReviewAt);
  if (accepted && (pr.queue === 'none' || pr.queue === 'dequeued')) return step('land-it', run.runId, pr.state.number); // row 13
  if (run.runState === 'awaiting-review' && !accepted) return none('review-pending'); // row 14
  return none('none-obvious'); // row 15
}

const validShape = (a: unknown): boolean => {
  if (typeof a !== 'object' || a === null) return false;
  const o = a as Record<string, unknown>;
  if (o.step === null) return typeof o.why === 'string' && (NEXT_STEP_NONES as readonly string[]).includes(o.why);
  return typeof o.step === 'string' && (NEXT_STEPS as readonly string[]).includes(o.step)
    && typeof o.runId === 'number' && typeof o.pr === 'number';
};

/** Runs `fn` over every input, collects the first few disagreements and asserts there are none (one assertion, not one a combination). */
function sweep(m: NextStepModule, inputs: Iterable<NextStepInput>, compare: boolean): void {
  const bad: string[] = [];
  let n = 0;
  for (const input of inputs) {
    n++;
    let got: NextStepAnswer;
    try { got = m.nextStepFor(input); } catch (e) {
      if (bad.length < 5) bad.push(`threw ${String(e)} on ${JSON.stringify(input)}`);
      continue;
    }
    if (!validShape(got)) { if (bad.length < 5) bad.push(`bad shape ${JSON.stringify(got)} on ${JSON.stringify(input)}`); continue; }
    if (compare) {
      const want = expectedAnswer(input);
      if (JSON.stringify(got) !== JSON.stringify(want) && bad.length < 5) {
        bad.push(`got ${JSON.stringify(got)} want ${JSON.stringify(want)} on ${JSON.stringify(input)}`);
      }
    }
  }
  expect(n).toBeGreaterThan(100);
  expect(bad).toEqual([]);
}

const REVIEW_FACTS: readonly Review[] = ['unmeasured', NO_REVIEW, ACCEPTED, OLD_ROUND, NEVER_ENTERED];
const SWEEP_RUN_STATES = ['working', 'awaiting-review', 'merging', 'done', 'unknown', 'reviewing-later'];

function* singleRunInputs(requestStates: readonly string[], comments: readonly NextStepInput['comments'][],
  runStates: readonly string[], queues: readonly QueueWord[]): Generator<NextStepInput> {
  const phases = [...EIGHT_PHASES, STRAY_PHASE];
  for (const requestState of requestStates) {
    for (const phase of phases) {
      for (const checks of CHECKS) {
        for (const queue of queues) {
          for (const runState of runStates) {
            for (const review of REVIEW_FACTS) {
              for (const cm of comments) yield inp([mkRun({ phase, checks, queue, runState, review })], cm, requestState);
            }
          }
        }
      }
    }
  }
}

/** Two runs, each from a list of PR facts: phases, checks, and the two measured-ness extremes. */
function* pairInputs(): Generator<NextStepInput> {
  const variants: RunOpts[] = [];
  for (const phase of [...EIGHT_PHASES, STRAY_PHASE]) for (const checks of ['pass', 'fail', 'unmeasured'] as const) variants.push({ phase, checks });
  variants.push({ pr: 'unmeasured' });
  variants.push({ phase: 'open', number: null });
  variants.push({ phase: 'draft', number: null });
  for (const a of variants) {
    for (const b of variants) {
      for (const cm of ['none', 'waiting', 'unmeasured'] as const) {
        yield inp([
          mkRun({ ...a, runId: 7, ...(a.number === undefined ? { number: 123 } : {}) }),
          mkRun({ ...b, runId: 8, ...(b.number === undefined ? { number: 456 } : {}) }),
        ], cm);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// NEXT_STEP_CASES
// ---------------------------------------------------------------------------------------------------------------------------
const NOT_IN_PROGRESS = REQUEST_STATES.filter((s) => s !== 'in-progress');

/** A base input per step, for the monotonicity cases. */
const STEP_BASES: readonly { readonly name: string; readonly input: NextStepInput; readonly answer: NextStepAnswer }[] = [
  { name: 'fix-checks', input: inp([mkRun({ checks: 'fail' })]), answer: step('fix-checks', 7, 123) },
  { name: 'address-comments', input: inp([mkRun({ checks: 'pending' })], 'waiting'), answer: step('address-comments', 7, 123) },
  { name: 'land-it', input: inp([mkRun()]), answer: step('land-it', 7, 123) },
];

export const NEXT_STEP_CASES: readonly Case[] = [
  // --- Each numbered row, with the minimal input that fails every earlier row -----------------------------------------------
  c('row 0: a request state this build lacks is state-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'none', 'paused-later'))).toEqual(none('state-unmeasured'));
  }),
  c('row 0: a stray request state is state-unmeasured even with no runs', (m) => {
    expect(m.nextStepFor(inp([], 'none', 'paused-later'))).toEqual(none('state-unmeasured'));
    expect(m.nextStepFor(inp([], 'none', ''))).toEqual(none('state-unmeasured'));
  }),
  c('row 0: a stray request state beats an unmeasured run (row 0 before row 2)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ pr: 'unmeasured' })], 'waiting', 'paused-later'))).toEqual(none('state-unmeasured'));
  }),
  c('row 1: a routed request is not-in-progress', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'none', 'routed'))).toEqual(none('not-in-progress'));
  }),
  c('row 1: not-in-progress beats an unmeasured run, no PR and failing checks (row 1 before rows 2, 3, 6)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ pr: 'unmeasured' })], 'none', 'done'))).toEqual(none('not-in-progress'));
    expect(m.nextStepFor(inp([], 'none', 'blocked'))).toEqual(none('not-in-progress'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })], 'waiting', 'needs-you'))).toEqual(none('not-in-progress'));
  }),
  c('row 2: a run whose PR is unmeasured is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ pr: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 2: a run whose PR phase is unknown is pr-unmeasured (not no-pr)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'unknown', checks: null })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 2: a run whose PR phase is unchecked is pr-unmeasured (not no-pr)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'unchecked', checks: null, number: null })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 2: a PR phase word this build lacks is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: STRAY_PHASE })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 2: an unmeasured sibling beside two open PRs is pr-unmeasured (row 2 before row 4)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runId: 1 }), mkRun({ runId: 2, number: 124 }), mkRun({ runId: 3, pr: 'unmeasured' })])))
      .toEqual(none('pr-unmeasured'));
  }),
  c('row 2: an unmeasured sibling beside no open PR is pr-unmeasured (row 2 before row 3)', (m) => {
    expect(m.nextStepFor(inp([sib(1, 'merged'), mkRun({ runId: 2, pr: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 3: no runs at all is no-pr', (m) => {
    expect(m.nextStepFor(inp([]))).toEqual(none('no-pr'));
  }),
  c('row 3: every measured phase but open and draft is no-pr', (m) => {
    for (const phase of ['none', 'no-commits', 'merged', 'closed'] as const) {
      expect(m.nextStepFor(inp([mkRun({ phase })])), phase).toEqual(none('no-pr'));
      expect(m.nextStepFor(inp([mkRun({ phase }), sib(2, 'closed')], 'waiting')), `${phase} + sibling`).toEqual(none('no-pr'));
    }
  }),
  c('row 3: a draft PR is a PR (not no-pr)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft' })]))).toEqual(none('none-obvious'));
  }),
  c('row 4: two open PRs are several-prs', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runId: 1 }), mkRun({ runId: 2, number: 124 })]))).toEqual(none('several-prs'));
  }),
  c('row 4: an open and a draft PR are several-prs', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runId: 1 }), mkRun({ runId: 2, number: 124, phase: 'draft' })]))).toEqual(none('several-prs'));
    expect(m.nextStepFor(inp([mkRun({ runId: 1, phase: 'draft' }), mkRun({ runId: 2, number: 124 })]))).toEqual(none('several-prs'));
  }),
  c('row 4: two drafts are several-prs, and beat failing checks and waiting comments (row 4 before rows 6, 7)', (m) => {
    expect(m.nextStepFor(inp([
      mkRun({ runId: 1, phase: 'draft', checks: 'fail' }), mkRun({ runId: 2, number: 124, phase: 'draft', checks: 'fail' }),
    ], 'waiting'))).toEqual(none('several-prs'));
  }),
  c('row 5: an open PR with no number is pr-unmeasured, even with failing checks and waiting comments (row 5 before rows 6, 7)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ number: null })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ number: null, checks: 'fail' })], 'waiting'))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ number: null, phase: 'draft', checks: 'fail' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 5: an open PR whose checks are unmeasured is pr-unmeasured, even with waiting comments (row 5 before row 7)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'unmeasured' })], 'waiting'))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'unmeasured', phase: 'draft' })], 'waiting'))).toEqual(none('pr-unmeasured'));
  }),
  c('row 6: failing checks offer fix-checks with the run and the PR number', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })]))).toEqual(step('fix-checks', 7, 123));
  }),
  c('row 6: failing checks on a draft offer fix-checks, and beat waiting comments (row 6 before row 7)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail', phase: 'draft' })]))).toEqual(step('fix-checks', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })], 'waiting'))).toEqual(step('fix-checks', 7, 123));
  }),
  c('row 6: failing checks offer fix-checks whatever the queue, the run state and the review facts (row 6 before rows 9 to 12)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail', queue: 'absent', review: 'unmeasured', runState: 'reviewing-later' })])))
      .toEqual(step('fix-checks', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail', queue: 'unmeasured', runState: 'unknown' })]))).toEqual(step('fix-checks', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail', runState: 'awaiting-review', review: NEVER_ENTERED })])))
      .toEqual(step('fix-checks', 7, 123));
  }),
  c('row 7: waiting comments on a green open PR offer address-comments', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'queued' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
  }),
  c('row 7: waiting comments offer address-comments on a draft and on pending or unconfigured checks (row 7 before row 8)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: null })], 'waiting'))).toEqual(step('address-comments', 7, 123));
  }),
  c('row 7: waiting comments beat an unmeasured queue, run state and review (row 7 before rows 9 to 11)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ queue: 'unmeasured' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ review: 'unmeasured' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'unknown' })], 'waiting'))).toEqual(step('address-comments', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: NO_REVIEW })], 'waiting'))).toEqual(step('address-comments', 7, 123));
  }),
  c('row 8: a green draft is none-obvious, whatever the queue and review (row 8 before rows 9, 10, 11)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft', queue: 'absent' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft', queue: 'unmeasured', review: 'unmeasured', runState: 'unknown' })])))
      .toEqual(none('none-obvious'));
  }),
  c('row 8: pending checks are none-obvious, whatever the queue and review', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending', queue: 'unmeasured', review: 'unmeasured', runState: 'unknown' })])))
      .toEqual(none('none-obvious'));
  }),
  c('row 8: no checks configured (null) is none-obvious, whatever the queue and review', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: null })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ checks: null, queue: 'absent', review: 'unmeasured', runState: 'unknown' })])))
      .toEqual(none('none-obvious'));
  }),
  c('row 9: a queue word of absent is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 9: a queue word of unmeasured is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 9: an unmeasured queue beats an unknown run state and an awaiting-review run (row 9 before rows 11, 14)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent', runState: 'unknown' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ queue: 'unmeasured', runState: 'awaiting-review', review: NO_REVIEW })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent', runState: 'working' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 10: unmeasured review facts are pr-unmeasured (a merging run too)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ review: 'unmeasured', runState: 'merging' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ review: 'unmeasured', runState: 'awaiting-review' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 10: unmeasured review facts beat an unknown run state and a working run (row 10 before rows 11, 15)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ review: 'unmeasured', runState: 'unknown' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ review: 'unmeasured', runState: 'working' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('row 11: a run state of unknown is state-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'unknown' })]))).toEqual(none('state-unmeasured'));
  }),
  c('row 11: a run state word this build lacks is state-unmeasured (on the accepted path)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'reviewing-later' })]))).toEqual(none('state-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'reviewing-later', queue: 'dequeued', review: ACCEPTED })]))).toEqual(none('state-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runState: '' })]))).toEqual(none('state-unmeasured'));
  }),
  c('row 12: an awaiting-review run with no entry time is pr-unmeasured, whatever its latest review says', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: NEVER_ENTERED })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: NEVER_ENTERED_BUT_DONE })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: NEVER_ENTERED_BUT_DONE, queue: 'queued' })])))
      .toEqual(none('pr-unmeasured'));
  }),
  c('row 12: a missing entry time does not matter to a run that is not awaiting review', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', review: NEVER_ENTERED })]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'working', review: NEVER_ENTERED })]))).toEqual(none('none-obvious'));
  }),
  c('row 13: a merging run out of the queue is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', queue: 'none' })]))).toEqual(step('land-it', 7, 123));
  }),
  c('row 13: a merging run that was dequeued is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', queue: 'dequeued' })]))).toEqual(step('land-it', 7, 123));
  }),
  c('row 13: an accepted awaiting-review run is land-it for queue none and dequeued', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: ACCEPTED, queue: 'none' })]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: ACCEPTED, queue: 'dequeued' })]))).toEqual(step('land-it', 7, 123));
  }),
  c('row 14: an awaiting-review run that is not accepted is review-pending, whatever the queue word', (m) => {
    for (const queue of ['queued', 'landed', 'none', 'dequeued'] as const) {
      for (const review of [NO_REVIEW, OPEN_REVIEW, FAILED_REVIEW, OLD_ROUND, DONE_NULL_CLOSE]) {
        expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', queue, review })])), `${queue} ${JSON.stringify(review)}`)
          .toEqual(none('review-pending'));
      }
    }
  }),
  c('row 15: a working run is none-obvious, whatever the queue word and review', (m) => {
    for (const queue of ['queued', 'landed', 'none', 'dequeued'] as const) {
      expect(m.nextStepFor(inp([mkRun({ runState: 'working', queue, review: ACCEPTED })])), queue).toEqual(none('none-obvious'));
      expect(m.nextStepFor(inp([mkRun({ runState: 'working', queue, review: NO_REVIEW })])), queue).toEqual(none('none-obvious'));
    }
  }),
  c('row 15: a merging run while queued or landed is none-obvious', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', queue: 'queued' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', queue: 'landed' })]))).toEqual(none('none-obvious'));
  }),
  c('row 15: an accepted awaiting-review run while queued or landed is none-obvious (not review-pending)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: ACCEPTED, queue: 'queued' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: ACCEPTED, queue: 'landed' })]))).toEqual(none('none-obvious'));
  }),
  c('row 15: the other known run states are none-obvious, whatever the queue word', (m) => {
    for (const runState of ['planned', 'dispatched', 'closing', 'done', 'failed']) {
      for (const queue of ['queued', 'landed', 'none', 'dequeued'] as const) {
        expect(m.nextStepFor(inp([mkRun({ runState, queue, review: ACCEPTED })])), `${runState} ${queue}`).toEqual(none('none-obvious'));
      }
    }
  }),

  // --- Request state ---------------------------------------------------------------------------------------------------------
  ...NOT_IN_PROGRESS.map((state) => c(`request state ${state} is not-in-progress, even over a green accepted PR`, (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'none', state))).toEqual(none('not-in-progress'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })], 'waiting', state))).toEqual(none('not-in-progress'));
    expect(m.nextStepFor(inp([], 'none', state))).toEqual(none('not-in-progress'));
  })),
  c('request state in-progress is the only one that offers a step', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'none', 'in-progress'))).toEqual(step('land-it', 7, 123));
    expect((REQUEST_STATES as readonly string[]).filter((s) => m.nextStepFor(inp([mkRun()], 'none', s)).step !== null)).toEqual(['in-progress']);
  }),
  c('request state: the ten words are the open and terminal states together (guard on the vocabulary the cases rest on)', (m) => {
    expect(REQUEST_STATES).toHaveLength(10);
    expect([...OPEN_REQUEST_STATES, ...TERMINAL_REQUEST_STATES].sort()).toEqual([...REQUEST_STATES].sort());
    expect(m.nextStepFor(inp([mkRun()], 'none', 'In-Progress'))).toEqual(none('state-unmeasured'));
    expect(m.nextStepFor(inp([mkRun()], 'none', 'inprogress'))).toEqual(none('state-unmeasured'));
  }),
  c('request state: a stray word is state-unmeasured, not not-in-progress', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'none', 'paused-later'))).toEqual(none('state-unmeasured'));
  }),
  c('run state: a stray word on the accepted path is state-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'reviewing-later' })]))).toEqual(none('state-unmeasured'));
  }),
  c('run state: unknown is state-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'unknown' })]))).toEqual(none('state-unmeasured'));
  }),

  // --- F5, the unmeasured sibling --------------------------------------------------------------------------------------------
  c('F5: a failing open PR beside an unmeasured sibling is pr-unmeasured, not fix-checks', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' }), mkRun({ runId: 8, pr: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runId: 8, pr: 'unmeasured' }), mkRun({ checks: 'fail' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('F5: a green accepted PR beside an unmeasured sibling is pr-unmeasured, not land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun(), mkRun({ runId: 8, pr: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runId: 8, pr: 'unmeasured' }), mkRun()]))).toEqual(none('pr-unmeasured'));
  }),
  c('F5: a sibling of phase unknown or unchecked is as unmeasured as a sibling with no PR reading', (m) => {
    for (const phase of ['unknown', 'unchecked'] as const) {
      expect(m.nextStepFor(inp([mkRun(), mkRun({ runId: 8, phase, checks: null, number: null })])), phase).toEqual(none('pr-unmeasured'));
      expect(m.nextStepFor(inp([mkRun({ checks: 'fail' }), mkRun({ runId: 8, phase, checks: null, number: null })])), phase)
        .toEqual(none('pr-unmeasured'));
      expect(m.nextStepFor(inp([mkRun(), mkRun({ runId: 8, phase, checks: null, number: null })], 'waiting')), phase)
        .toEqual(none('pr-unmeasured'));
    }
  }),
  c('F5: an unmeasured sibling beside a waiting-comments PR is pr-unmeasured, not address-comments', (m) => {
    expect(m.nextStepFor(inp([mkRun(), mkRun({ runId: 8, pr: 'unmeasured' })], 'waiting'))).toEqual(none('pr-unmeasured'));
  }),

  // --- Monotonicity ----------------------------------------------------------------------------------------------------------
  ...STEP_BASES.flatMap((b) => [
    c(`monotonic: the ${b.name} base offers its step`, (m) => {
      expect(m.nextStepFor(b.input)).toEqual(b.answer);
    }),
    c(`monotonic: a second open PR beside the ${b.name} base is several-prs`, (m) => {
      expect(m.nextStepFor({ ...b.input, runs: [...b.input.runs, mkRun({ runId: 8, number: 456 })] })).toEqual(none('several-prs'));
      expect(m.nextStepFor({ ...b.input, runs: [mkRun({ runId: 8, number: 456, phase: 'draft' }), ...b.input.runs] })).toEqual(none('several-prs'));
    }),
    c(`monotonic: an unmeasured sibling beside the ${b.name} base is pr-unmeasured`, (m) => {
      const bad: Partial<RunOpts>[] = [{ pr: 'unmeasured' }, { phase: 'unknown', number: null, checks: null }, { phase: 'unchecked', number: null, checks: null }];
      for (const o of bad) {
        expect(m.nextStepFor({ ...b.input, runs: [...b.input.runs, mkRun({ ...o, runId: 8 })] }), JSON.stringify(o)).toEqual(none('pr-unmeasured'));
      }
    }),
    c(`monotonic: a closed or merged sibling beside the ${b.name} base changes nothing`, (m) => {
      expect(m.nextStepFor({ ...b.input, runs: [sib(3, 'merged'), ...b.input.runs, sib(4, 'closed'), sib(5, 'none'), sib(6, 'no-commits')] }))
        .toEqual(b.answer);
    }),
  ]),
  c('monotonic: changing the checks of the land-it base from pass to unmeasured never offers land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'pass' })]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('monotonic: over every base that offers a step, a second open PR gives several-prs and an unmeasured sibling pr-unmeasured', (m) => {
    const bad: string[] = [];
    let offered = 0;
    for (const phase of ['open', 'draft'] as const) for (const checks of CHECKS) for (const queue of QUEUE_WORDS) {
      for (const runState of SWEEP_RUN_STATES) for (const review of REVIEW_FACTS) for (const cm of ['none', 'waiting', 'unmeasured'] as const) {
        const base = inp([mkRun({ phase, checks, queue, runState, review })], cm);
        if (m.nextStepFor(base).step === null) continue;
        offered++;
        const second = m.nextStepFor({ ...base, runs: [...base.runs, mkRun({ runId: 8, number: 456 })] });
        const third = m.nextStepFor({ ...base, runs: [...base.runs, mkRun({ runId: 8, pr: 'unmeasured' })] });
        const fourth = m.nextStepFor({ ...base, runs: [...base.runs, mkRun({ runId: 8, phase: 'unknown', number: null, checks: null })] });
        const fifth = m.nextStepFor({ ...base, runs: [...base.runs, mkRun({ runId: 8, phase: 'unchecked', number: null, checks: null })] });
        if (JSON.stringify(second) !== JSON.stringify(none('several-prs'))) bad.push(`second open: ${JSON.stringify(second)} on ${JSON.stringify(base)}`);
        for (const x of [third, fourth, fifth]) {
          if (JSON.stringify(x) !== JSON.stringify(none('pr-unmeasured'))) bad.push(`sibling: ${JSON.stringify(x)} on ${JSON.stringify(base)}`);
        }
        if (bad.length >= 5) break;
      }
    }
    expect(offered).toBeGreaterThan(10);
    expect(bad.slice(0, 5)).toEqual([]);
  }),
  c('monotonic: over every base that offers land-it, unmeasured checks never offer land-it', (m) => {
    const bad: string[] = [];
    let landIts = 0;
    for (const queue of QUEUE_WORDS) for (const runState of SWEEP_RUN_STATES) for (const review of REVIEW_FACTS) {
      const base = inp([mkRun({ queue, runState, review })]);
      if (m.nextStepFor(base).step !== 'land-it') continue;
      landIts++;
      const after = m.nextStepFor(inp([mkRun({ queue, runState, review, checks: 'unmeasured' })]));
      if (after.step !== null) bad.push(JSON.stringify(after));
    }
    expect(landIts).toBeGreaterThan(2);
    expect(bad).toEqual([]);
  }),

  // --- The queue word --------------------------------------------------------------------------------------------------------
  c('queue: absent, with everything else green and accepted, is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent', runState: 'merging', review: ACCEPTED })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ queue: 'absent', runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(none('pr-unmeasured'));
  }),
  c('queue: unmeasured, with everything else green and accepted, is pr-unmeasured', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'unmeasured', runState: 'merging', review: ACCEPTED })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ queue: 'unmeasured', runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(none('pr-unmeasured'));
  }),
  c('queue: queued with a merging run is none-obvious', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'queued', runState: 'merging' })]))).toEqual(none('none-obvious'));
  }),
  c('queue: landed with a merging run is none-obvious', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'landed', runState: 'merging' })]))).toEqual(none('none-obvious'));
  }),
  c('queue: dequeued with a merging run is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'dequeued', runState: 'merging' })]))).toEqual(step('land-it', 7, 123));
  }),
  c('queue: none with a merging run is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ queue: 'none', runState: 'merging' })]))).toEqual(step('land-it', 7, 123));
  }),
  c('queue: land-it is offered for exactly the words none and dequeued', (m) => {
    expect(QUEUE_WORDS.filter((q) => m.nextStepFor(inp([mkRun({ queue: q })])).step === 'land-it')).toEqual(['dequeued', 'none']);
  }),

  // --- Land it and review ----------------------------------------------------------------------------------------------------
  c('review: awaiting-review with no review run is review-pending', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: NO_REVIEW })]))).toEqual(none('review-pending'));
  }),
  c('review: awaiting-review with an open review run (state working) is review-pending', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: OPEN_REVIEW })]))).toEqual(none('review-pending'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: ENTERED, latest: { state: 'working', closedAt: 1500 } } })])))
      .toEqual(none('review-pending'));
  }),
  c('review: awaiting-review with a failed review run is review-pending', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: FAILED_REVIEW })]))).toEqual(none('review-pending'));
  }),
  c('review: awaiting-review with a done review closed before the entry is review-pending (an old round)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: OLD_ROUND })]))).toEqual(none('review-pending'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: ENTERED - 1 } } })])))
      .toEqual(none('review-pending'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: 0 } } })])))
      .toEqual(none('review-pending'));
  }),
  c('review: awaiting-review with a done review closed exactly at the entry is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: AT_ENTRY })]))).toEqual(step('land-it', 7, 123));
  }),
  c('review: awaiting-review with a done review closed after the entry is land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: ENTERED, latest: { state: 'done', closedAt: ENTERED + 1 } } })])))
      .toEqual(step('land-it', 7, 123));
  }),
  c('review: awaiting-review with a done review and a null close time is review-pending', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: DONE_NULL_CLOSE })]))).toEqual(none('review-pending'));
  }),
  c('review: an entry time of zero is a time (a done review closed at zero is accepted, an older null is not)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: 0, latest: { state: 'done', closedAt: 0 } } })])))
      .toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: { enteredReviewAt: 0, latest: { state: 'done', closedAt: null } } })])))
      .toEqual(none('review-pending'));
  }),
  c('review: a merging run is land-it with each measured review fact (no review run, failed, old round, null entry)', (m) => {
    for (const review of [NO_REVIEW, FAILED_REVIEW, OLD_ROUND, OPEN_REVIEW, DONE_NULL_CLOSE, NEVER_ENTERED, ACCEPTED]) {
      expect(m.nextStepFor(inp([mkRun({ runState: 'merging', review })])), JSON.stringify(review)).toEqual(step('land-it', 7, 123));
    }
  }),
  c('review: unmeasured review facts are pr-unmeasured for awaiting-review and for merging', (m) => {
    expect(m.nextStepFor(inp([mkRun({ runState: 'awaiting-review', review: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ runState: 'merging', review: 'unmeasured' })]))).toEqual(none('pr-unmeasured'));
  }),
  c('review: a working run is never land-it, whatever its review and queue', (m) => {
    for (const review of [NO_REVIEW, ACCEPTED, AT_ENTRY, OLD_ROUND]) {
      for (const queue of ['none', 'dequeued', 'queued', 'landed'] as const) {
        expect(m.nextStepFor(inp([mkRun({ runState: 'working', review, queue })])).step, `${JSON.stringify(review)} ${queue}`).toBeNull();
      }
    }
  }),
  c('review: only merging and an accepted awaiting-review run ever offer land-it, over every run state and review fact', (m) => {
    const offered: string[] = [];
    for (const runState of [...NINE_RUN_STATES, 'reviewing-later']) {
      for (const [i, review] of ([NO_REVIEW, OPEN_REVIEW, FAILED_REVIEW, OLD_ROUND, AT_ENTRY, ACCEPTED, DONE_NULL_CLOSE, NEVER_ENTERED] as const).entries()) {
        if (m.nextStepFor(inp([mkRun({ runState, review })])).step === 'land-it') offered.push(`${runState}#${i}`);
      }
    }
    // indices into the list above: AT_ENTRY = 4 and ACCEPTED = 5 are the accepted facts; merging is accepted with every fact.
    expect(offered.sort()).toEqual([
      'awaiting-review#4', 'awaiting-review#5',
      'merging#0', 'merging#1', 'merging#2', 'merging#3', 'merging#4', 'merging#5', 'merging#6', 'merging#7',
    ]);
  }),

  // --- Comments --------------------------------------------------------------------------------------------------------------
  c('comments: waiting offers address-comments on a green accepted PR', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'waiting'))).toEqual(step('address-comments', 7, 123));
  }),
  c('comments: waiting with failing checks is fix-checks (row 6 first)', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })], 'waiting'))).toEqual(step('fix-checks', 7, 123));
  }),
  c('comments: waiting does not fire when rows 0 to 5 do (no PR, several PRs, unmeasured PR, unmeasured checks, stray state)', (m) => {
    expect(m.nextStepFor(inp([], 'waiting'))).toEqual(none('no-pr'));
    expect(m.nextStepFor(inp([sib(1)], 'waiting'))).toEqual(none('no-pr'));
    expect(m.nextStepFor(inp([mkRun({ runId: 1 }), mkRun({ runId: 2, number: 124 })], 'waiting'))).toEqual(none('several-prs'));
    expect(m.nextStepFor(inp([mkRun({ pr: 'unmeasured' })], 'waiting'))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'unmeasured' })], 'waiting'))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun({ number: null })], 'waiting'))).toEqual(none('pr-unmeasured'));
    expect(m.nextStepFor(inp([mkRun()], 'waiting', 'routed'))).toEqual(none('not-in-progress'));
    expect(m.nextStepFor(inp([mkRun()], 'waiting', 'paused-later'))).toEqual(none('state-unmeasured'));
  }),
  c('comments: unmeasured never offers address-comments', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending' })], 'unmeasured'))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft' })], 'unmeasured'))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ checks: null })], 'unmeasured'))).toEqual(none('none-obvious'));
  }),
  c('comments: unmeasured does not stop land-it or fix-checks', (m) => {
    expect(m.nextStepFor(inp([mkRun()], 'unmeasured'))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([mkRun({ checks: 'fail' })], 'unmeasured'))).toEqual(step('fix-checks', 7, 123));
  }),
  c('comments: none never offers address-comments', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending' })], 'none'))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun()], 'none')).step).toBe('land-it');
  }),
  c('comments: address-comments is offered for exactly the word waiting, over a pending PR', (m) => {
    expect((['none', 'waiting', 'unmeasured'] as const).filter((cm) => m.nextStepFor(inp([mkRun({ checks: 'pending' })], cm)).step === 'address-comments'))
      .toEqual(['waiting']);
  }),

  // --- Checks and drafts never land ------------------------------------------------------------------------------------------
  c('checks: null (none configured) never offers land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: null })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ checks: null, runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(none('none-obvious'));
  }),
  c('checks: pending never offers land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ checks: 'pending', runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(none('none-obvious'));
  }),
  c('checks: a draft never offers land-it', (m) => {
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([mkRun({ phase: 'draft', runState: 'awaiting-review', review: ACCEPTED })]))).toEqual(none('none-obvious'));
  }),
  c('checks: land-it needs pass: over every checks value and phase, only a green open PR lands', (m) => {
    const landed: string[] = [];
    for (const phase of [...EIGHT_PHASES, STRAY_PHASE]) for (const checks of CHECKS) {
      if (m.nextStepFor(inp([mkRun({ phase, checks })])).step === 'land-it') landed.push(`${phase}/${String(checks)}`);
    }
    expect(landed).toEqual(['open/pass']);
  }),

  // --- A step carries the one open PR's run and number -----------------------------------------------------------------------
  c('carry: the step names run 7 and PR 123, with a merged sibling run beside it', (m) => {
    expect(m.nextStepFor(inp([sib(3, 'merged'), mkRun({ runId: 7, number: 123 }), sib(4, 'closed')]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([sib(3, 'merged'), mkRun({ runId: 7, number: 123, checks: 'fail' }), sib(4, 'closed')])))
      .toEqual(step('fix-checks', 7, 123));
    expect(m.nextStepFor(inp([sib(3, 'merged'), mkRun({ runId: 7, number: 123, checks: 'pending' }), sib(4, 'closed')], 'waiting')))
      .toEqual(step('address-comments', 7, 123));
  }),
  c('carry: the step names another pair (run 4242, PR 9001) wherever the open run stands in the list', (m) => {
    const open = mkRun({ runId: 4242, number: 9001 });
    expect(m.nextStepFor(inp([open, sib(1), sib(2, 'closed')]))).toEqual(step('land-it', 4242, 9001));
    expect(m.nextStepFor(inp([sib(1), open, sib(2, 'closed')]))).toEqual(step('land-it', 4242, 9001));
    expect(m.nextStepFor(inp([sib(1), sib(2, 'closed'), open]))).toEqual(step('land-it', 4242, 9001));
    expect(m.nextStepFor(inp([sib(1), mkRun({ runId: 4242, number: 9001, checks: 'fail' })]))).toEqual(step('fix-checks', 4242, 9001));
    expect(m.nextStepFor(inp([mkRun({ runId: 4242, number: 9001, phase: 'draft', checks: 'fail' }), sib(1)])))
      .toEqual(step('fix-checks', 4242, 9001));
    expect(m.nextStepFor(inp([sib(1), mkRun({ runId: 4242, number: 9001, phase: 'draft' })], 'waiting')))
      .toEqual(step('address-comments', 4242, 9001));
  }),
  c('carry: a closed sibling with failing or unmeasured checks, an unmeasured queue or review, or an unknown run state does not matter', (m) => {
    const noisy: NextStepRun[] = [
      mkRun({ runId: 1, phase: 'closed', number: 51, checks: 'fail', queue: 'landed', runState: 'failed' }),
      mkRun({ runId: 2, phase: 'merged', number: 52, checks: 'unmeasured', queue: 'unmeasured', review: 'unmeasured', runState: 'unknown' }),
      mkRun({ runId: 3, phase: 'none', number: null, checks: null, queue: 'absent', review: 'unmeasured', runState: 'planned' }),
    ];
    expect(m.nextStepFor(inp([...noisy, mkRun({ runId: 7, number: 123 })]))).toEqual(step('land-it', 7, 123));
    expect(m.nextStepFor(inp([...noisy, mkRun({ runId: 7, number: 123, checks: 'fail' })]))).toEqual(step('fix-checks', 7, 123));
  }),
  c('carry: the open run decides the queue, review and run state, not a sibling', (m) => {
    const closedMerging = mkRun({ runId: 1, phase: 'merged', number: 51, queue: 'none', runState: 'merging', review: ACCEPTED });
    expect(m.nextStepFor(inp([closedMerging, mkRun({ runId: 7, number: 123, runState: 'working' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([closedMerging, mkRun({ runId: 7, number: 123, queue: 'queued' })]))).toEqual(none('none-obvious'));
    expect(m.nextStepFor(inp([closedMerging, mkRun({ runId: 7, number: 123, runState: 'awaiting-review', review: NO_REVIEW })])))
      .toEqual(none('review-pending'));
  }),

  // --- Exhaustive sweeps -----------------------------------------------------------------------------------------------------
  c('exhaustive: every request state x phase x checks x queue x run state x review fact answers a valid shape and never throws', (m) => {
    sweep(m, singleRunInputs(
      [...REQUEST_STATES, 'paused-later'], ['none'], ['working', 'merging'], ['none'],
    ), false);
    sweep(m, singleRunInputs(['in-progress'], ['none', 'waiting', 'unmeasured'], SWEEP_RUN_STATES, QUEUE_WORDS), false);
  }),
  c('exhaustive: the whole sweep of one run agrees with the table, read independently', (m) => {
    sweep(m, singleRunInputs(['in-progress'], ['none', 'waiting', 'unmeasured'], SWEEP_RUN_STATES, QUEUE_WORDS), true);
  }),
  c('exhaustive: every request state agrees with the table, read independently', (m) => {
    sweep(m, singleRunInputs([...REQUEST_STATES, 'paused-later', ''], ['none', 'waiting'], ['working', 'merging'], ['none', 'absent']), true);
  }),
  c('exhaustive: every pair of runs (phase x checks, plus unmeasured and numberless PRs) agrees with the table', (m) => {
    sweep(m, pairInputs(), true);
  }),
  c('exhaustive: the planned, dispatched, closing and failed run states agree with the table too', (m) => {
    sweep(m, singleRunInputs(['in-progress'], ['none'], ['planned', 'dispatched', 'closing', 'failed'], QUEUE_WORDS), true);
  }),
  c('exhaustive: an empty run list is no-pr for in-progress with every comments word', (m) => {
    for (const cm of ['none', 'waiting', 'unmeasured'] as const) expect(m.nextStepFor(inp([], cm)), cm).toEqual(none('no-pr'));
  }),
];

// ---------------------------------------------------------------------------------------------------------------------------
// TAP_TARGET_CASES
// ---------------------------------------------------------------------------------------------------------------------------
const COORD = { sessionId: 'lane-a-coordinator' } as const;
const UNRESOLVED = { unresolved: 'the programme has no coordinator' } as const;

export const TAP_TARGET_CASES: readonly Case[] = [
  c('tap: an absent request is not-found', (m) => {
    expect(m.tapTargetOf('absent', COORD)).toMatchObject({ ok: false, error: 'not-found' });
  }),
  c('tap: an absent request with an unresolved coordinator is still not-found (order pinned)', (m) => {
    expect(m.tapTargetOf('absent', UNRESOLVED)).toMatchObject({ ok: false, error: 'not-found' });
  }),
  ...(['done', 'failed', 'dropped'] as const).map((state) => c(`tap: a terminal request (${state}) is no-owner, even with an owner and a coordinator`, (m) => {
    expect(m.tapTargetOf({ state, owner: 'prog-a' }, COORD)).toMatchObject({ ok: false, error: 'no-owner' });
    expect(m.tapTargetOf({ state, owner: null }, COORD)).toMatchObject({ ok: false, error: 'no-owner' });
    expect(m.tapTargetOf({ state, owner: 'prog-a' }, UNRESOLVED)).toMatchObject({ ok: false, error: 'no-owner' });
  })),
  c('tap: the terminal states are exactly done, failed and dropped (guard on the vocabulary the cases rest on)', () => {
    expect([...TERMINAL_REQUEST_STATES].sort()).toEqual(['dropped', 'done', 'failed'].sort());
  }),
  c('tap: an open request with owner null is no-owner (a root not yet routed; an owned parent is tapped to its owner, departure owned-parent-taps-its-owner)', (m) => {
    for (const state of OPEN_REQUEST_STATES) {
      expect(m.tapTargetOf({ state, owner: null }, COORD), state).toMatchObject({ ok: false, error: 'no-owner' });
      expect(m.tapTargetOf({ state, owner: null }, UNRESOLVED), state).toMatchObject({ ok: false, error: 'no-owner' });
    }
  }),
  c('tap: a stray state word is unmeasured, even with an owner and a coordinator', (m) => {
    expect(m.tapTargetOf({ state: 'paused-later', owner: 'prog-a' }, COORD)).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(m.tapTargetOf({ state: 'paused-later', owner: null }, COORD)).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(m.tapTargetOf({ state: 'paused-later', owner: 'prog-a' }, UNRESOLVED)).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(m.tapTargetOf({ state: '', owner: 'prog-a' }, COORD)).toMatchObject({ ok: false, error: 'unmeasured' });
  }),
  c('tap: an owned open request with an unresolved coordinator is no-coordinator, with that reason as its detail', (m) => {
    for (const state of OPEN_REQUEST_STATES) {
      const got = m.tapTargetOf({ state, owner: 'prog-a' }, UNRESOLVED);
      expect(got, state).toMatchObject({ ok: false, error: 'no-coordinator', detail: 'the programme has no coordinator' });
    }
  }),
  c('tap: the detail follows the reason it is given', (m) => {
    expect(m.tapTargetOf({ state: 'in-progress', owner: 'prog-a' }, { unresolved: 'its coordinator is gone' }))
      .toMatchObject({ ok: false, error: 'no-coordinator', detail: 'its coordinator is gone' });
  }),
  c('tap: an owned in-progress request with a coordinator is ok, with that session', (m) => {
    expect(m.tapTargetOf({ state: 'in-progress', owner: 'prog-a' }, COORD)).toMatchObject({ ok: true, sessionId: 'lane-a-coordinator' });
  }),
  c('tap: an owned routed request with a coordinator is ok, with that session', (m) => {
    expect(m.tapTargetOf({ state: 'routed', owner: 'prog-a' }, COORD)).toMatchObject({ ok: true, sessionId: 'lane-a-coordinator' });
  }),
  c('tap: every owned open request with a coordinator is ok, with the coordinator\'s own session', (m) => {
    for (const state of OPEN_REQUEST_STATES) {
      expect(m.tapTargetOf({ state, owner: 'prog-a' }, { sessionId: 'lane-b-coordinator' }), state)
        .toMatchObject({ ok: true, sessionId: 'lane-b-coordinator' });
    }
  }),
  c('tap: an owned request with a resolved coordinator is never an error, for every state but the stray and terminal ones', (m) => {
    const oks = REQUEST_STATES.filter((s) => m.tapTargetOf({ state: s, owner: 'prog-a' }, COORD).ok);
    expect(oks).toEqual([...OPEN_REQUEST_STATES]);
  }),
];
