// The explicit place of a Docs document (Open in browser): where the reader has been TAKEN, as opposed to where the page has
// scrolled to. Docs-only and tiny (ring L4: a context and pure helpers, no DOM, no storage, no module state).
//
// The reader reports the heading passing the viewport all the time, and `places.onHash` writes it into the address without a
// history entry, so `location.hash` follows ordinary scrolling and cannot say where the reader chose to go. The explicit place is
// what the reader chose: the `#fragment` the page was opened with, a link followed (a document's, with its fragment, or an anchor of
// this one), a jump the frame pushed, and the Back or Forward that returns to one. `DocsScreen` owns the one receiver and the one
// piece of state; `DocLink`, `ReaderFrame` and `places.ts` report to it through `ExplicitPlaceContext`.
//
// A place is held for the address it was given for (`at`, the path and query, no fragment). The header reads it only while `at` is
// the address now shown, and the screen drops it as soon as that stops being so, so a document that was left never gets its place
// back on a later visit, and a document with no target has none. A return is a new arrival, not that place coming back: the Back or
// Forward that returns reports the place its entry names, and the drawer's Previous takes its entry's fragment, as a link would. A
// redirect keeps the place for the document it lands on (`placeAfterRedirect`).
import { createContext } from 'react';

/** Receives an explicit place: `fragment` (as it would stand after '#', joined as-is, the way `replaceFragment` and `jumpEntryUrl`
 *  join ids; null = the document's top / no target) for the document at `forHref` (path + search, no '#'). */
export type ExplicitPlaceReceiver = (fragment: string | null, forHref: string) => void;

/** The screen's receiver. `null`, the default, has one meaning: no Docs screen is above (a link reports to nobody). */
export const ExplicitPlaceContext = createContext<ExplicitPlaceReceiver | null>(null);

/** The place the screen holds: `fragment` for the document at `at`. */
export interface ExplicitPlace {
  readonly fragment: string | null;
  readonly at: string;
}

/** The place for the address `here`, or `null` when none is held for it. The header reads through it, and the screen's effect on
 *  `here` keeps only what it answers (a place for another address is dropped). */
export function placeFor(place: ExplicitPlace | null, here: string): ExplicitPlace | null {
  return place !== null && place.at === here ? place : null;
}

/** The place after the address `from` was replaced by `to`: a place held for `from` is now held for `to`; any other is unchanged. */
export function placeAfterRedirect(place: ExplicitPlace | null, from: string, to: string): ExplicitPlace | null {
  return place !== null && place.at === from ? { fragment: place.fragment, at: to } : place;
}

/** The address Open in browser opens: the document's `pageUrl`, then `#fragment` for an explicit place of this document. An empty
 *  fragment names nothing, so it adds no `#`. */
export function openInBrowserUrl(pageUrl: string, place: ExplicitPlace | null): string {
  return place === null || place.fragment === null || place.fragment === '' ? pageUrl : `${pageUrl}#${place.fragment}`;
}
