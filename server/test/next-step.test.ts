// The next-step decider and its texts (Overlord W2 home requests A, plan `w2-home-requests.md` Task 1, Table 1, HQ1 to HQ6, fix
// round 1 F2, F5, F16). The cases in `./next-step-cases.ts` were written from the plan's table by a reader that did not open the
// decider (the brief's oracle discipline); the mutation floors run the same cases against mutated copies (`./sim/nextStepSets.ts`).
import { describe, expect, it } from 'vitest';
import * as decider from '../src/coord/nextStep.js';
import {
  NEXT_STEP_MAP, NEXT_STEP_NONES, NEXT_STEPS, isNextStep, isNextStepNone, nextStepPrompt,
} from '../../shared/nextSteps.js';
import { NEXT_STEP_CASES, TAP_TARGET_CASES } from './next-step-cases.js';

describe('nextStepFor: Table 1, from the oracle cases', () => {
  for (const c of NEXT_STEP_CASES) it(c.name, () => c.run(decider));
});

describe('tapTargetOf: the tap refusal set (F16), from the oracle cases', () => {
  for (const c of TAP_TARGET_CASES) it(c.name, () => c.run(decider));
});

describe('the three texts (shared/nextSteps.ts)', () => {
  it("the labels are exactly the spec's three (§5.4)", () => {
    expect(NEXT_STEPS.map((s) => NEXT_STEP_MAP[s].label)).toEqual(['Fix the checks', 'Address the comments', 'Land it']);
  });

  it('the prompt names the request, the run and its PR (F2), and says when the PR is not measured', () => {
    expect(nextStepPrompt('land-it', { requestId: 42, runId: 7, pr: 123 })).toBe('Land it (request 42, run 7, PR #123).');
    expect(nextStepPrompt('land-it', { requestId: 42, runId: 7, pr: null })).toBe('Land it (request 42, run 7, PR not measured).');
    expect(nextStepPrompt('fix-checks', { requestId: 42, runId: 7, pr: 123 })).toBe('Fix the checks (request 42, run 7, PR #123).');
  });

  it("each step's prompt starts with its label, and its news is one fixed sentence", () => {
    for (const s of NEXT_STEPS) {
      expect(nextStepPrompt(s, { requestId: 1, runId: 2, pr: 3 }).startsWith(NEXT_STEP_MAP[s].label)).toBe(true);
      expect(NEXT_STEP_MAP[s].news).toMatch(/^The operator asked the owner to [a-z ]+\.$/);
    }
  });

  it('the guards accept exactly their lists', () => {
    for (const s of NEXT_STEPS) expect(isNextStep(s)).toBe(true);
    for (const w of NEXT_STEP_NONES) expect(isNextStepNone(w)).toBe(true);
    for (const v of ['land', 'Land it', '', null, 1, 'toString', '__proto__']) {
      expect(isNextStep(v)).toBe(false);
      expect(isNextStepNone(v)).toBe(false);
    }
  });

  it('the none reasons are Table 1 six, and state-unmeasured (slug next-step-reads-stored-state-words)', () => {
    expect([...NEXT_STEP_NONES].sort()).toEqual(
      ['no-pr', 'none-obvious', 'not-in-progress', 'pr-unmeasured', 'review-pending', 'several-prs', 'state-unmeasured'],
    );
  });
});
