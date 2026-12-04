// The Flows screen's words for assistive tech (flows design 2026-11-19 §9, wave 5a), and for the account gate's answers
// to a Flows write (Kit wave 15 PR A). Ring L1: pure, no store, no DOM.
import type { FlowBlock } from '../../../shared/flows';
import { KIND_WORD } from './flowEdits';

/** The account gate's refusals of a Flows write, said in words after "Not saved:", "Not published:" and the like. Since Kit
 *  wave 15 every Flows write asks the gate, so a dark console refuses each one `auth-off`. `step-up-required` is not here:
 *  the screen shows the step for it (`flowStepNote`). Keyed by code for `refusalText`, the one code-to-text reader
 *  (ARCH-13b; review 4863 F3). */
export const FLOW_GATE_TEXT: Readonly<Record<'auth-off' | 'unauthenticated' | 'insecure-origin' | 'step-up-locked', string>> = {
  'auth-off': 'sign-in is off on this console, and only a signed-in operator can change a flow',
  'unauthenticated': 'you are not signed in, and only a signed-in operator can change a flow',
  'insecure-origin': 'this console is not served over HTTPS, so it refuses every change to a flow',
  'step-up-locked': "Confirm it's you is locked on this device after too many tries; sign out and sign in again",
};

/** The note beside the step when an act was refused `step-up-required`: nothing was changed, and the act is pressed again
 *  after the check (the step never sends it by itself, `useStepUp`'s rule). */
export const flowStepNote = (act: string): string => `Nothing changed yet. Confirm it's you, then press ${act} again.`;

/** A publish refused `superseded` (D-9306): the stored draft is no longer the one on screen, so nothing was published and the
 *  page reads the draft again. */
export const FLOW_SUPERSEDED_NOTE =
  'Not published: the draft changed since this page read it. It has been read again; check it, then publish.';

/** The publish refusals the editor answers by reading the draft again, keyed by code for `refusalText` (ARCH-13b: never a
 *  literal comparison of the code). */
export const FLOW_PUBLISH_REREAD_TEXT: Readonly<Record<'superseded', string>> = { superseded: FLOW_SUPERSEDED_NOTE };

/** A `superseded` publish whose re-read came back while text typed since the request left was on screen (review 4863 F4):
 *  the typed text stays, unsaved, over the stored draft that was read. */
export const FLOW_SUPERSEDED_KEPT_NOTE =
  'Not published: the draft changed since this page read it. What you typed since is kept, not saved; saving it replaces the stored draft.';

/** A `superseded` publish whose re-read failed: the editor keeps what is on screen and says the draft changed. */
export const flowSupersededUnreadNote = (why: string): string =>
  `Not published: the draft changed since this page read it, and it could not be read again (${why}). What is on screen is kept.`;

/** A movable step's accessible name: the step's own text (its kind, whether it is ccrc's locked one, its title and its role),
 *  then how to move it. The button's name replaces its children's text, so everything the step shows is said here. */
export function stepButtonName(b: Pick<FlowBlock, 'kind' | 'title' | 'role'>): string {
  const locked = b.kind === 'protocol' ? ', locked' : '';
  return `${b.title}, ${KIND_WORD[b.kind].toLowerCase()}${locked}, ${b.role}: arrow keys move it`;
}
