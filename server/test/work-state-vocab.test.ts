// Collaboration section 3, task 1 (plan 2026-12-05-overlord-collab-work-state): the work state's vocabulary, ring L0.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WORK_STATE_PHASE_MAP, WORK_STATE_PHASES, isWorkStatePhase,
  WORK_STATE_GOAL_MAX, WORK_STATE_REASON_MAX, WORK_STATE_TRIED_KEEP, WORK_STATE_TRIED_WHAT_MAX, WORK_STATE_TRIED_WHY_MAX,
  WORK_STATE_ARTIFACTS_KEEP, WORK_STATE_ARTIFACT_LABEL_MAX, WORK_STATE_ARTIFACT_REF_MAX, WORK_STATE_TRIED_PER_CALL,
  WORK_STATE_ARTIFACTS_PER_CALL, WORK_STATE_HOOK_MAX_BYTES, WORK_STATE_HOOK_PART, WORK_STATE_PREFIX, WORK_STATE_CUT_LINE,
} from '../../shared/work-state.js';
import { REFUSAL_STATUS, WORK_STATE_REFUSALS } from '../../shared/refusal.js';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('the work state vocabulary', () => {
  it('has the eight phase words, each with one plain line', () => {
    expect([...WORK_STATE_PHASES]).toEqual(['reading', 'planning', 'building', 'checking', 'publishing', 'waiting', 'blocked', 'done']);
    for (const p of WORK_STATE_PHASES) expect(WORK_STATE_PHASE_MAP[p].length).toBeGreaterThan(5);
  });

  it('isWorkStatePhase takes only the eight', () => {
    for (const p of WORK_STATE_PHASES) expect(isWorkStatePhase(p)).toBe(true);
    for (const bad of ['', 'Reading', 'idle', 'toString', '__proto__', null, undefined, 3, {}]) expect(isWorkStatePhase(bad)).toBe(false);
  });

  it('holds the limits at the plan numbers', () => {
    expect({
      WORK_STATE_GOAL_MAX, WORK_STATE_REASON_MAX, WORK_STATE_TRIED_KEEP, WORK_STATE_TRIED_WHAT_MAX, WORK_STATE_TRIED_WHY_MAX,
      WORK_STATE_ARTIFACTS_KEEP, WORK_STATE_ARTIFACT_LABEL_MAX, WORK_STATE_ARTIFACT_REF_MAX, WORK_STATE_TRIED_PER_CALL,
      WORK_STATE_ARTIFACTS_PER_CALL, WORK_STATE_HOOK_MAX_BYTES,
    }).toEqual({
      WORK_STATE_GOAL_MAX: 300, WORK_STATE_REASON_MAX: 200, WORK_STATE_TRIED_KEEP: 12, WORK_STATE_TRIED_WHAT_MAX: 160,
      WORK_STATE_TRIED_WHY_MAX: 200, WORK_STATE_ARTIFACTS_KEEP: 16, WORK_STATE_ARTIFACT_LABEL_MAX: 60,
      WORK_STATE_ARTIFACT_REF_MAX: 200, WORK_STATE_TRIED_PER_CALL: 12, WORK_STATE_ARTIFACTS_PER_CALL: 16,
      WORK_STATE_HOOK_MAX_BYTES: 2048,
    });
  });

  it('names the hook part, prefix and cut line', () => {
    expect(WORK_STATE_HOOK_PART).toBe('work-state');
    expect(WORK_STATE_PREFIX).toBe('ccrc-work-state: ');
    expect(WORK_STATE_CUT_LINE.startsWith(WORK_STATE_PREFIX)).toBe(true);
    expect(WORK_STATE_CUT_LINE).toBe("ccrc-work-state: cut to fit; the whole state is on the console's Work state card and in ccrc-api work-state show.");
  });

  it('imports nothing (ring L0: the PWA bundles it)', () => {
    const text = readFileSync(path.join(here, '..', '..', 'shared', 'work-state.ts'), 'utf8');
    expect(text).not.toMatch(/^\s*import\s/m);
    expect(text).not.toMatch(/\brequire\(/);
  });

  it('answers both new refusal words 400 through REFUSAL_STATUS', () => {
    expect(WORK_STATE_REFUSALS).toEqual({ 'phase-needs-reason': 400, 'bad-phase': 400 });
    expect(REFUSAL_STATUS['phase-needs-reason']).toBe(400);
    expect(REFUSAL_STATUS['bad-phase']).toBe(400);
  });
});
