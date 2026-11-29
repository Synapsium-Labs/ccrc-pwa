// The next-step deciders' mutant sets (Overlord W2 home requests A, plan `w2-home-requests.md` Task 1 Step 5; the floors rule
// is D-8217's): `nextStepFor` and `tapTargetOf`, each run against the oracle cases of `../next-step-cases.ts` (written from the
// plan's Table 1 by a reader that did not open the decider) over the mutated copy of server/src/coord/nextStep.ts. Registered in
// mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json. N1 to N11 are the plan's named mutants; the
// rest are this build's (the departures in docs/superpowers/programs/overlord/w2-home-requests-a.md, and one per row).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEXT_STEP_CASES, TAP_TARGET_CASES, type NextStepModule } from '../next-step-cases.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const MODULE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/coord/nextStep.ts');
export const NEXT_STEP_FOR_KEY = 'server/src/coord/nextStep.ts#nextStepFor';
export const TAP_TARGET_OF_KEY = 'server/src/coord/nextStep.ts#tapTargetOf';

const suiteOf = (cases: readonly { name: string; run: (m: NextStepModule) => void }[]) =>
  (m: NextStepModule): Record<string, SuiteCase> => Object.fromEntries(cases.map((c) => [c.name, () => c.run(m)]));

export const NEXT_STEP_FOR_SET: MutantSet<NextStepModule> = {
  modulePath: MODULE,
  suite: suiteOf(NEXT_STEP_CASES),
  mutants: [
    { id: 'N1 land-it on null checks', old: "pr.state.checks !== 'pass') return none('none-obvious');", new: "(pr.state.checks !== 'pass' && pr.state.checks !== null)) return none('none-obvious');" },
    { id: 'N2 the first of several PRs', old: "if (open.length > 1) return none('several-prs');", new: '' },
    { id: 'N3 a step on needs-you', old: "if (input.requestState !== 'in-progress') return none('not-in-progress');", new: "if (input.requestState !== 'in-progress' && input.requestState !== 'needs-you') return none('not-in-progress');" },
    { id: 'N4 unmeasured checks read on', old: "if (pr.state.number === null || pr.state.checks === 'unmeasured') return none('pr-unmeasured');", new: "if (pr.state.number === null) return none('pr-unmeasured');" },
    { id: 'N5 land-it while queued', old: "const LANDABLE_QUEUE: readonly string[] = ['none', 'dequeued'];", new: "const LANDABLE_QUEUE: readonly string[] = ['none', 'dequeued', 'queued'];" },
    { id: 'N6 land-it on queue word absent', old: "['none', 'dequeued'];\n/** The queue words that are no evidence: nothing was asked (`absent`), or asked and not answered (`unmeasured`). */\nconst NO_QUEUE_EVIDENCE: readonly string[] = ['absent', 'unmeasured'];", new: "['none', 'dequeued', 'absent'];\nconst NO_QUEUE_EVIDENCE: readonly string[] = ['unmeasured'];" },
    { id: 'N7 row 2 dropped: an unmeasured sibling ignored', old: "if (input.runs.some((r) => r.pr === 'unmeasured' || !MEASURED_PHASES.includes(r.pr.state.phase))) return none('pr-unmeasured');", new: '' },
    { id: 'N8 land-it on awaiting-review without a review', old: "(run.runState === 'awaiting-review' && reviewAccepted(run.review))", new: "run.runState === 'awaiting-review'" },
    { id: 'N9 an old round accepts', old: '&& latest.closedAt >= enteredReviewAt;', new: '&& latest.closedAt >= 0;' },
    { id: 'N10 a failed review accepts', old: "latest.state === 'done'", new: "(latest.state === 'done' || latest.state === 'failed')" },
    { id: 'N12 a stray request state reads as not in progress', old: "if (!isRequestState(input.requestState)) return none('state-unmeasured');", new: '' },
    { id: 'N13 an unknown run state reads on', old: "if (!isRunState(run.runState) || run.runState === 'unknown') return none('state-unmeasured');", new: "if (!isRunState(run.runState)) return none('state-unmeasured');" },
    { id: 'N14 unmeasured review facts read as pending', old: "if (run.review === 'unmeasured') return none('pr-unmeasured');", new: "if (run.review === 'unmeasured') return none('review-pending');" },
    { id: 'N15 no entry time reads as pending', old: "if (run.runState === 'awaiting-review' && run.review.enteredReviewAt === null) return none('pr-unmeasured');", new: '' },
    { id: 'N16 comments before failing checks', old: "if (pr.state.checks === 'fail') return step('fix-checks');", new: "if (pr.state.checks === 'fail' && input.comments !== 'waiting') return step('fix-checks');" },
    { id: 'N17 unmeasured comments offer a step', old: "if (input.comments === 'waiting') return step('address-comments');", new: "if (input.comments !== 'none') return step('address-comments');" },
    { id: 'N18 a draft can land', old: "if (pr.state.phase !== 'open' || pr.state.checks", new: "if (pr.state.checks" },
    { id: 'N19 unchecked reads as measured', old: "const MEASURED_PHASES: readonly string[] = ['none', 'no-commits', 'open', 'draft', 'merged', 'closed'];", new: "const MEASURED_PHASES: readonly string[] = ['none', 'no-commits', 'open', 'draft', 'merged', 'closed', 'unchecked'];" },
    { id: 'N20 a numberless PR reads on', old: 'if (pr.state.number === null || ', new: 'if (' },
    { id: 'N21 an unmeasured queue reads on', old: "const NO_QUEUE_EVIDENCE: readonly string[] = ['absent', 'unmeasured'];", new: "const NO_QUEUE_EVIDENCE: readonly string[] = ['absent'];" },
    { id: 'N22 review pending reads as nothing obvious', old: "if (run.runState === 'awaiting-review' && !accepted) return none('review-pending');", new: '' },
    { id: 'N23 a done review with no close time accepts', old: '&& latest.closedAt !== null && enteredReviewAt !== null', new: '&& enteredReviewAt !== null' },
    { id: 'N24 merging is not an accept', old: "const accepted = run.runState === 'merging' || ", new: 'const accepted = ' },
    { id: 'N25 no PR reads as nothing obvious', old: "if (open.length === 0) return none('no-pr');", new: "if (open.length === 0) return none('none-obvious');" },
    { id: 'N26 a closed PR counts as open', old: "const OPEN_PHASES: readonly string[] = ['open', 'draft'];", new: "const OPEN_PHASES: readonly string[] = ['open', 'draft', 'closed'];" },
    { id: 'N27 the step carries the wrong run', old: '({ step: s, runId: run.runId, pr: pr.state.number! })', new: '({ step: s, runId: input.runs[0]!.runId, pr: pr.state.number! })' },
  ],
};

export const TAP_TARGET_OF_SET: MutantSet<NextStepModule> = {
  modulePath: MODULE,
  suite: suiteOf(TAP_TARGET_CASES),
  mutants: [
    { id: 'N11 an unresolved coordinator is no-owner', old: "return { ok: false, error: 'no-coordinator', detail: coordinator.unresolved };", new: "return { ok: false, error: 'no-owner', detail: coordinator.unresolved };" },
    { id: 'T1 an ended request is tapped', old: "if (isTerminalRequestState(request.state)) return { ok: false, error: 'no-owner', detail: 'the request has ended' };", new: '' },
    { id: 'T2 an unreadable state is no-owner', old: "return { ok: false, error: 'unmeasured', detail: 'the request carries a state this build cannot read' };", new: "return { ok: false, error: 'no-owner', detail: 'x' };" },
    { id: 'T3 an unowned request is tapped', old: "if (request.owner === null) return { ok: false, error: 'no-owner', detail: 'the request has no owner' };", new: '' },
    { id: 'T4 an absent request is no-owner', old: "if (request === 'absent') return { ok: false, error: 'not-found' };", new: "if (request === 'absent') return { ok: false, error: 'no-owner' };" },
    { id: 'T5 the coordinator before the request', old: "  if (request === 'absent') return { ok: false, error: 'not-found' };\n", new: "  if ('unresolved' in coordinator) return { ok: false, error: 'no-coordinator', detail: coordinator.unresolved };\n  if (request === 'absent') return { ok: false, error: 'not-found' };\n" },
  ],
};

export const NEXT_STEP_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [NEXT_STEP_FOR_KEY]: NEXT_STEP_FOR_SET as MutantSet<never>,
  [TAP_TARGET_OF_KEY]: TAP_TARGET_OF_SET as MutantSet<never>,
};
