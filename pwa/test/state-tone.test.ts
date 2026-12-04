// The one state-to-tone table (desktop polish wave 234; spec 2026-12-03 §5), moved whole into its own module by wave 235 so the
// Runs & claims tab reads it beside the Work map. Every state word the screen draws (a ticket's status, an epic's state, a
// checkpoint's state, a run's state) has exactly one of five tones, so a state looks the same on every row and every tab.
import { describe, expect, it } from 'vitest';
import { CHECKPOINT_STATES, EPIC_STATES, WORK_STATUSES } from '../../shared/plan';
import type { RunState } from '../../shared/api';
import { STATE_TONE, TONES, toneOf } from '../src/ledgers/stateTone';

const RUN_STATES: readonly RunState[] = ['planned', 'dispatched', 'working', 'awaiting-review', 'merging', 'closing', 'done', 'failed', 'unknown'];

describe('the one state-to-tone table', () => {
  it('gives every ticket status, epic state, checkpoint state and run state one of the five tones', () => {
    for (const w of [...WORK_STATUSES, ...EPIC_STATES, ...CHECKPOINT_STATES, ...RUN_STATES, 'stuck', 'carried']) {
      expect(TONES, w).toContain(STATE_TONE[w as keyof typeof STATE_TONE]);
    }
    expect(TONES).toEqual(['neutral', 'accent', 'success', 'warning', 'danger']);
  });

  it('done and met are success, working is accent, waiting and review are warning, failed, stuck and blocked are danger', () => {
    expect(['done', 'met'].map(toneOf)).toEqual(['success', 'success']);
    expect(['working', 'active', 'dispatched'].map(toneOf)).toEqual(['accent', 'accent', 'accent']);
    expect(['waiting-on-you', 'in-review', 'awaiting-review', 'done-unverified'].map(toneOf)).toEqual(['warning', 'warning', 'warning', 'warning']);
    expect(['failed', 'stuck', 'blocked'].map(toneOf)).toEqual(['danger', 'danger', 'danger']);
    expect(['not-started', 'open', 'planned', 'dropped', 'closed', 'left-open'].map(toneOf)).toEqual(Array(6).fill('neutral'));
  });

  it('a claim reads active as accent, lapsed as warning, released as neutral and broken as danger (wave 235)', () => {
    expect(['active', 'lapsed', 'released', 'broken'].map(toneOf)).toEqual(['accent', 'warning', 'neutral', 'danger']);
  });

  it('a word this build does not hold reads neutral, never undefined', () => {
    expect(toneOf('retired-later')).toBe('neutral');
    expect(toneOf('constructor')).toBe('neutral');
  });
});
