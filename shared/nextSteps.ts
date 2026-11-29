// The next-step controls' fixed texts (Overlord spec §5.4, "Standard next steps are one tap", §3.8; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 1, HQ2, HQ4, HQ6). Ring L0, context C5
// (Coordination). It imports nothing, because the PWA bundles it.
//
// ONE TABLE OF STEPS. Each step carries its control's label, the prompt a tap sends and the news line the server stamps on the
// request after a sent tap. The console draws the label, the server composes the prompt (`nextStepPrompt`) and stamps the news:
// a tap can only ever send one of these texts, and never words from its body.
//
// NONE HAS ITS REASON. `nextStepFor` (server/src/coord/nextStep.ts) answers a step or one reason it offers none; an unmeasured
// fact is its own reason, never "nothing to do".

/** The three controls (§5.4). `address-comments` is never offered in W2: no reader measures review comments (HQ2). */
export const NEXT_STEP_MAP = {
  'fix-checks': { label: 'Fix the checks', prompt: 'Fix the checks', news: 'The operator asked the owner to fix the checks.' },
  'address-comments': {
    label: 'Address the comments', prompt: 'Address the comments', news: 'The operator asked the owner to address the comments.',
  },
  'land-it': { label: 'Land it', prompt: 'Land it', news: 'The operator asked the owner to land it.' },
} as const;
export type NextStep = keyof typeof NEXT_STEP_MAP;
export const NEXT_STEPS = Object.keys(NEXT_STEP_MAP) as readonly NextStep[];
export const isNextStep = (v: unknown): v is NextStep => typeof v === 'string' && Object.hasOwn(NEXT_STEP_MAP, v);

/** The one text a tap sends: the step's prompt, then the request, the run and its pull request (HQ4, fix round 1 F2).
 *  `pr: null` (no reading of the run's session at the tap) writes "PR not measured" in the pull request's place. */
export function nextStepPrompt(
  step: NextStep, at: { readonly requestId: number; readonly runId: number; readonly pr: number | null },
): string {
  const pr = at.pr === null ? 'PR not measured' : `PR #${at.pr}`;
  return `${NEXT_STEP_MAP[step].prompt} (request ${at.requestId}, run ${at.runId}, ${pr}).`;
}

/** Why no step is offered (plan Table 1). `state-unmeasured` is the request's or the run's stored state word this build cannot
 *  read (slug `next-step-reads-stored-state-words`); `pr-unmeasured` every pull-request, queue or review fact not measured. */
export const NEXT_STEP_NONE_MAP = {
  'state-unmeasured': 'the request or its run carries a state this build cannot read',
  'not-in-progress': 'the request is not in progress',
  'no-pr': 'no linked run has an open or draft pull request',
  'several-prs': 'more than one linked run has an open or draft pull request',
  'pr-unmeasured': 'a pull request, its checks, its queue or its review is not measured',
  'review-pending': 'its review has not accepted it',
  'none-obvious': 'no standard step fits',
} as const;
export type NextStepNone = keyof typeof NEXT_STEP_NONE_MAP;
export const NEXT_STEP_NONES = Object.keys(NEXT_STEP_NONE_MAP) as readonly NextStepNone[];
export const isNextStepNone = (v: unknown): v is NextStepNone => typeof v === 'string' && Object.hasOwn(NEXT_STEP_NONE_MAP, v);
