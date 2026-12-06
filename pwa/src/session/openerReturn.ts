// Where the focus goes when a sheet closes whose opener has gone (carry G1 of desktop polish wave 231, generalised in wave
// 232). A sheet gives the focus back to its opener; a door in the overview card can be swapped out under the open sheet (the
// Overview section's Archive row, which an archive turns into Restore; the PR section's Check or Retry door, when the PR was
// read, until that section went in wave 232), and the focus then fell to the body. A sheet the command palette opens has the
// palette's own input for its opener, outside the card, so nothing here places its close (a known residual, wave 232's note). `openerNow` reads, as a sheet opens, the card section holding the opener and
// the card. On a close that left the focus unplaced, `returnTarget` names where it goes: the first enabled control the
// opener's section holds now for one of the flow's commands (the opener again, or the row that took its place), else the
// overview card. An opener still on the page took the focus back already, and a focus anywhere else is the reader's, so
// neither is moved (`focusUnplaced`). The same order places the focus after Archive and Restore once the fleet frame has
// turned the row the act ran from (desktop polish wave 240, review 5188 B1 and B2): Restore opens no sheet, and the archive
// sheet closes on its answer, usually before that frame. L4: it reads and moves the DOM's focus, and decides nothing beyond
// that order.
import { OVERVIEW_ID } from '../inspector/overviewTarget';

/** Where a sheet was opened from, read as it opens: the card section holding the opener, and the card. */
export interface Opener { readonly section: HTMLElement | null; readonly card: HTMLElement | null }

/** The opener of a sheet opening now: the focused element's card section and card, or null with the focus on the body. */
export function openerNow(): Opener | null {
  const door = document.activeElement;
  if (!(door instanceof HTMLElement) || door === document.body) return null;
  return { section: door.closest<HTMLElement>('[data-section]'), card: door.closest<HTMLElement>(`#${OVERVIEW_ID}`) };
}

/** Whether a closing sheet left the focus unplaced: on the body, or on the closing sheet's own panel, which kept the focus
 *  the gone opener could not take and leaves the page with it. */
export function focusUnplaced(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active.closest('[role="dialog"][data-state="closed"]') !== null;
}

/** Where the focus goes for a flow whose doors run `commands`: the first enabled one the opener's section holds now, else the
 *  overview card (focusable for the move), else nowhere. */
export function returnTarget(from: Opener, commands: readonly string[]): HTMLElement | null {
  const section = from.section?.isConnected === true ? from.section : null;
  const door = section === null || commands.length === 0
    ? null
    : section.querySelector<HTMLElement>(commands.map((c) => `[data-command="${c}"]:not(:disabled)`).join(', '));
  if (door !== null) return door;
  const card = from.card?.isConnected === true ? from.card : null;
  if (card !== null && !card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
  return card;
}

/** Place the focus after a sheet's close, or after the frame replaced the row an act ran from (Archive and Restore, which
 *  the frame turns into each other): when it is unplaced, on `returnTarget(from, commands)`. */
export function placeAfterClose(from: Opener | null, commands: readonly string[]): void {
  if (from === null || !focusUnplaced()) return;
  returnTarget(from, commands)?.focus({ preventScroll: true });
}
