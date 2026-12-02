// The Flows screen's words for assistive tech (`flows/flowWords.ts`, wave 5a fix round 1, F6).
import { describe, expect, it } from 'vitest';
import { stepButtonName } from '../src/flows/flowWords';

describe("a movable step's accessible name", () => {
  it("keeps the step's own text and says when it is ccrc's locked one", () => {
    expect(stepButtonName({ kind: 'protocol', title: 'Open the wave', role: 'coordinator' }))
      .toBe('Open the wave, protocol, locked, coordinator: arrow keys move it');
  });
  it('says nothing of a lock on a step the operator owns', () => {
    expect(stepButtonName({ kind: 'instruction', title: 'Build it', role: 'worker' }))
      .toBe('Build it, instruction, worker: arrow keys move it');
    expect(stepButtonName({ kind: 'gate', title: 'Approve', role: 'operator' })).not.toContain('locked');
  });
});
