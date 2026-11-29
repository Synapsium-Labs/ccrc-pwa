// The follow-up deciders (Overlord W2 follow-up plan, Task 2). The cases live in `followUpCases.ts`, shared with the mutation
// floors (`sim/followUpSets.ts`), and run here against the real module.
import { describe, expect, it } from 'vitest';
import * as followUp from '../src/coord/followUp.js';
import { followUpDueCases, followUpStreakCases, nextFollowUpAtCases, rungStampFromCases, spreadAfterBootCases } from './followUpCases.js';

const SUITES = {
  'followUpDue (Table 3: the rows in their order, the skipped list, the sweep and the four properties)': followUpDueCases,
  'followUpStreak (FU6: movement resets and pushes, news pushes twice, the clock is never pulled in)': followUpStreakCases,
  'nextFollowUpAt (the clock a state carries from an instant)': nextFollowUpAtCases,
  'spreadAfterBoot (FU9: the rows due at the boot, spread after a grace by a step)': spreadAfterBootCases,
  'rungStampFrom (FU7: a measured rung or a streak reset clears the unreadable ladder\'s stamp)': rungStampFromCases,
} as const;

for (const [title, cases] of Object.entries(SUITES)) {
  describe(title, () => {
    for (const [name, run] of Object.entries(cases(followUp))) it(name, run);
  });
}

describe('isFollowUpKebab, the census guard over the follow-up\'s declared words', () => {
  it('takes the action kinds and the seven reasons, and nothing else', () => {
    for (const w of ['none', 'hold', 'follow-up', 'needs-you', 'not-routed', 'coordinator-dead', 'stall-repeated', 'no-ack',
      'run-quiet', 'no-linked-work', 'no-news']) expect(followUp.isFollowUpKebab(w), w).toBe(true);
    for (const w of ['', 'two-silent-nudges', 'due-unarmed', 'in-progress', 'not-a-follow-up-word', 'constructor', '__proto__',
      'toString']) expect(followUp.isFollowUpKebab(w), w).toBe(false);
  });
});
