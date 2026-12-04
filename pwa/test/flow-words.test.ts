// The Flows screen's words for assistive tech (`flows/flowWords.ts`, wave 5a fix round 1, F6).
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/apiError';
import { refusalText } from '../src/lib/refusalWords';
import {
  FLOW_GATE_TEXT, FLOW_SUPERSEDED_KEPT_NOTE, FLOW_SUPERSEDED_NOTE, flowStepNote, flowSupersededUnreadNote, stepButtonName,
} from '../src/flows/flowWords';

// Kit wave 15 PR A: the account gate's refusals of a Flows write, in words, read through `refusalText` (review 4863 F3).
describe("the account gate's words on the Flows page", () => {
  const refused = (code: string): ApiError => new ApiError(403, { ok: false, error: code });
  it('says each gate refusal in words, and is null for any other word', () => {
    for (const w of Object.keys(FLOW_GATE_TEXT)) expect(refusalText(refused(w), FLOW_GATE_TEXT), w).toBe(FLOW_GATE_TEXT[w as keyof typeof FLOW_GATE_TEXT]);
    expect(FLOW_GATE_TEXT['auth-off']).toContain('signed-in operator');
    // step-up-required is the step's, never a sentence; an unrelated word and an inherited key are not the gate's.
    for (const w of ['step-up-required', 'flow-pinned', 'conflict', 'toString']) expect(refusalText(refused(w), FLOW_GATE_TEXT), w).toBeNull();
  });
  it('names the act to press again after the step', () => {
    expect(flowStepNote('Publish')).toBe("Nothing changed yet. Confirm it's you, then press Publish again.");
  });
  it('says a superseded publish published nothing and read the draft again (D-9306)', () => {
    expect(FLOW_SUPERSEDED_NOTE).toMatch(/^Not published: the draft changed/);
    expect(FLOW_SUPERSEDED_NOTE).toContain('read again');
  });
  it('says when typing is kept over a superseded re-read, and when the re-read failed (review 4863 F4)', () => {
    expect(FLOW_SUPERSEDED_KEPT_NOTE).toMatch(/^Not published: the draft changed/);
    expect(FLOW_SUPERSEDED_KEPT_NOTE).toContain('kept, not saved');
    expect(flowSupersededUnreadNote('unavailable')).toBe(
      'Not published: the draft changed since this page read it, and it could not be read again (unavailable). What is on screen is kept.');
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
