// The Flows screen's words for assistive tech (`flows/flowWords.ts`, wave 5a fix round 1, F6).
import { describe, expect, it } from 'vitest';
import { FLOW_GATE_TEXT, FLOW_SUPERSEDED_NOTE, flowGateText, flowStepNote, stepButtonName } from '../src/flows/flowWords';

// Kit wave 15 PR A: the account gate's refusals of a Flows write, in words.
describe("the account gate's words on the Flows page", () => {
  it('says each gate refusal in words, and is null for any other word', () => {
    for (const w of Object.keys(FLOW_GATE_TEXT)) expect(flowGateText(w), w).toBe(FLOW_GATE_TEXT[w as keyof typeof FLOW_GATE_TEXT]);
    expect(flowGateText('auth-off')).toContain('signed-in operator');
    // step-up-required is the step's, never a sentence; an unrelated word and an inherited key are not the gate's.
    for (const w of ['step-up-required', 'flow-pinned', 'conflict', 'toString']) expect(flowGateText(w), w).toBeNull();
  });
  it('names the act to press again after the step', () => {
    expect(flowStepNote('Publish')).toBe("Nothing changed yet. Confirm it's you, then press Publish again.");
  });
  it('says a superseded publish published nothing and read the draft again (D-9306)', () => {
    expect(FLOW_SUPERSEDED_NOTE).toMatch(/^Not published: the draft changed/);
    expect(FLOW_SUPERSEDED_NOTE).toContain('read again');
  });
});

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
