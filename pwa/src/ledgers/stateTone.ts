// THE ONE STATE-TO-TONE TABLE (spec 2026-12-03 §5: "one tone table for every state word, so a state looks the same on every
// tab"). Ring L1: pure, no store, no component. Moved here whole from `workTreeWords.ts` by desktop polish wave 235, so the Work
// map's pills and the Runs & claims tab's pills read one table; `workTreeWords.ts` keeps no copy and no re-export.
//
// Every state word the screen draws (a ticket's status, an epic's state, a checkpoint's state, a run's state, "stuck" and
// "carried") maps to one of five tones, each an existing status token pair the stylesheets read (`.pw-pill[data-tone]`,
// `programmeWork.css`); the contrast gate rules on each. A word this build does not hold (a newer server's) reads neutral, never
// undefined.
import type { RunState } from '../../../shared/api';
import type { CheckpointState, EpicState, WorkStatus } from '../../../shared/plan';

export const TONES = ['neutral', 'accent', 'success', 'warning', 'danger'] as const;
export type Tone = (typeof TONES)[number];

/** A claim's word as the Runs & claims tab draws it (`claimsTable.ts#claimWord`): the wire's `live` reads `active`. */
export type ClaimWord = 'active' | 'lapsed' | 'released' | 'broken';
type StateWord = WorkStatus | EpicState | CheckpointState | RunState | 'stuck' | 'carried' | ClaimWord;
export const STATE_TONE: Readonly<Record<StateWord, Tone>> = {
  // A ticket's status (`WORK_STATUSES`).
  dropped: 'neutral', closed: 'neutral', done: 'success', 'done-unverified': 'warning', 'left-open': 'neutral',
  'waiting-on-you': 'warning', stuck: 'danger', blocked: 'danger', working: 'accent', 'state-unknown': 'neutral',
  'in-review': 'warning', merging: 'accent', queued: 'accent', 'not-started': 'neutral', failed: 'danger',
  // An epic's state, a checkpoint's state (the words not already above).
  planned: 'neutral', active: 'accent', open: 'neutral', met: 'success',
  // A run's state (the words not already above).
  dispatched: 'accent', 'awaiting-review': 'warning', closing: 'accent', unknown: 'neutral',
  // A ticket carried out of its phase (the status column's word, not a `WorkStatus`).
  carried: 'neutral',
  // A claim's word (wave 235; `active` is above): a lapse is worth a look, a release is ordinary, a break was forced.
  lapsed: 'warning', released: 'neutral', broken: 'danger',
};
export const toneOf = (word: string): Tone => (Object.hasOwn(STATE_TONE, word) ? STATE_TONE[word as StateWord] : 'neutral');
