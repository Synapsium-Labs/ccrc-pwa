// Whether the right-side inspector is shown (desktop polish T3e, D-6385): one choice per device and one derived fact.
//
// THE RAIL IS UNPLACED (session overview card, plan wave B): the overview card in the session pane holds what the rail
// held, Refined's set places no inspector, and the command target slot moved to `overviewTarget.ts` with
// `toggle-overview`. What is left here is read by the frame's `data-inspector` alone until wave F retires the choice and
// its storage key.
//
// THE CHOICE is `ccrc-inspector` in `localStorage`, and only the exact word `hidden` hides: absent, any other value and
// storage that throws all read as shown, so a first visit, a private window and a value a later build writes all draw
// the rail. The write goes through the storage port's guard (`lib/storage.ts`, D-7190), which is what lets storage that
// refuses still toggle for the page; it just will not survive a reload. The choice is applied in memory first, as `setSkin`'s is, but with the catch the order
// changes nothing (measured under C12: writing first stays green). Nothing else reads or writes the key.
//
// THE SHOWN FACT is `useInspectorShown()`: the rail's width AND the choice. The rail (unplaced) and the frame's
// `data-inspector` attribute read it; `SessionScreen`'s strips rule reads the overview card's placement instead
// (`overviewHoldsStrips`, wave B).
import { useSyncExternalStore } from 'react';
import { readKey, writeKey } from '../lib/storage';
import { useMediaQuery } from '../lib/useMediaQuery';
import { INSPECTOR_QUERY } from './useInspectorSession';

/** The stored choice's key: the one place it is written. */
export const INSPECTOR_STORAGE_KEY = 'ccrc-inspector';

/** The word stored for a hidden rail; the only value that hides. */
const HIDDEN = 'hidden';

/** Is the stored choice "hidden"? Only the exact word is; absent, unknown and unreadable storage are not. Storage
 *  throws in a private window and in previews, so the read is guarded: a failure is "no choice", which is shown. */
export function storedInspectorHidden(): boolean {
  return readKey(INSPECTOR_STORAGE_KEY) === HIDDEN;
}

/** The choice in force for this page: the stored one until a person makes one, then theirs. `null` until first read. */
let memory: boolean | null = null;
const choiceListeners = new Set<() => void>();

/** The choice now: hidden or not. */
export function inspectorHidden(): boolean {
  memory ??= storedInspectorHidden();
  return memory;
}

/** Apply a choice now, tell every subscriber, and remember it. The port's guarded write is what keeps storage that
 *  throws from stopping the toggle: the rail is still hidden or shown for the page. */
export function setInspectorHidden(hidden: boolean): void {
  memory = hidden;
  for (const l of [...choiceListeners]) l();
  writeKey(INSPECTOR_STORAGE_KEY, hidden ? HIDDEN : 'shown'); // refused: the page keeps the choice anyway
}

/** Forget this page's copy, as a fresh page load would: the next read asks storage again. For tests only: a reload
 *  keeps storage and loses this. */
export function resetInspectorChoiceForTests(): void {
  memory = null;
  for (const l of [...choiceListeners]) l();
}

function subscribeChoice(l: () => void): () => void {
  choiceListeners.add(l);
  return () => { choiceListeners.delete(l); };
}

/** The stored choice, live: re-renders when it is made. Server-side and before any choice it reads shown. */
export function useInspectorHidden(): boolean {
  return useSyncExternalStore(subscribeChoice, inspectorHidden, () => false);
}

/** THE shown fact: the skin may place the rail at this width (`INSPECTOR_QUERY`) and nobody hid it. Whether the SET
 *  has an inspector part is the caller's own check (`ShellFrame`, `SessionScreen`): a skin that places none is never
 *  "shown". */
export function useInspectorShown(): boolean {
  const wide = useMediaQuery(INSPECTOR_QUERY);
  const hidden = useInspectorHidden();
  return wide && !hidden;
}
