// Overlord W2, the decision model's state reads for a message and a mail (ticket `decision-model-state-reads-for-message-and-mail`;
// plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-decision-model.md, question 7 and Task 9; the label queue's known limit,
// docs/superpowers/programs/overlord/w2-label-queue-a.md). The adapter's cases (`decisionStateReadsCases.ts`, also the mutant set's
// judge) against the real module; the pin that the label store's own use of the one-row mail read keeps no text
// (`labelQueueStore.ts#labelRefFactsOf`). The console rule for the adapter is the operator-message census's rule 5. No real store,
// HOME or network.
import { describe, expect, it } from 'vitest';
import { labelRefFactsOf } from '../src/coord/labelQueueStore.js';
import * as StateReads from '../src/operatorModel/decisionStateReads.js';
import { MAIL_MARKER, STATE_READS_CASES, mail } from './decisionStateReadsCases.js';

describe('the adapter: a readback case rebuilt from its message and its mail', () => {
  for (const c of STATE_READS_CASES) it(c.name, () => c.run(StateReads));
});

describe('the label store\'s own use of the mail read keeps no text (pin, W2 state reads)', () => {
  it('labelRefFactsOf answers a mail ref with one word: the body the read returned is not in its answer', () => {
    const ml = mail();
    const facts = labelRefFactsOf(undefined, ml);
    const answers = [facts.found('mail', 10), facts.found('mail', 11)];
    expect(answers).toEqual(['present', 'absent']);
    expect(ml.calls).toEqual([10, 11]);
    expect(JSON.stringify(answers)).not.toContain(MAIL_MARKER);
  });

  it('a mail read that throws, with the body in its message, answers unmeasured and the message goes nowhere', () => {
    expect(labelRefFactsOf(undefined, mail({ throws: true })).found('mail', 10)).toBe('unmeasured');
  });
});
