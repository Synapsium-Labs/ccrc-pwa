// The place a Docs fragment names, and the element its arrival marks (native Docs reader wave 97, run 4918; plan
// `docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md` §2 and §3). Ring L1: pure decisions over a document
// tree, no I/O, no timer and no React. `DocsLeaf.tsx` acts on the plain view's answer (the mark and its deadline) and
// `ReaderFrame.tsx` on the frame's (the opening hash and the flash).
//
// Ids are compared as strings, the fragment as written or percent-decoded once: no selector is ever built from document text,
// and no document text reaches a class name or a style value (the mark is the fixed attribute `ARRIVAL_MARK_ATTR`).

/** How long the mark stays, in milliseconds: the shared library's own flash (`FLASH_MS` in its `enhance/nav.js`), so a mark in
 *  the plain view and one in the reader frame last alike. `docs.css`'s animation names the same span. */
export const FRAGMENT_MARK_MS = 1900;

/** The attribute the plain view's mark sets, with an empty value, on the element `fragmentMarkTarget` names. */
export const ARRIVAL_MARK_ATTR = 'data-arrival-mark';

/** The element inside `root` whose id is `fragment`, or `fragment` percent-decoded once. The ids are compared as strings, so
 *  no selector is ever built from document text (spec 4.11 names `CSS.escape`; this needs no escaping, and jsdom has no
 *  `CSS`). An empty fragment names nothing. */
export function fragmentTarget(root: ParentNode, fragment: string): Element | null {
  if (fragment === '') return null;
  let decoded: string | null;
  try {
    decoded = decodeURIComponent(fragment);
  } catch {
    decoded = null;
  }
  for (const el of root.querySelectorAll('[id]')) {
    if (el.id === fragment || el.id === decoded) return el;
  }
  return null;
}

const HEADING = /^H[1-6]$/;

/** A comment anchor as the shared library draws a line `<!-- id:key -->`: an empty `span.doc-anchor` carrying the id. */
function isCommentAnchor(el: Element): boolean {
  return el.tagName === 'SPAN' && el.classList.contains('doc-anchor') && el.childNodes.length === 0;
}

/** The element an arrival at `named` marks (plan §2, the coordinator's rulings of 2026-12-04):
 *  - a comment anchor directly after a heading: that heading;
 *  - a comment anchor inside a list item or a quote: that item or quote (the nearest);
 *  - any other comment anchor: the block directly after it, past any further anchors; none after it (the footnotes the library
 *    draws at the end do not count) is `null`;
 *  - any other element: itself. */
export function arrivalMarkOf(named: Element): Element | null {
  if (!isCommentAnchor(named)) return named;
  const before = named.previousElementSibling;
  if (before !== null && HEADING.test(before.tagName)) return before;
  const holder = named.parentElement?.closest('li, blockquote') ?? null;
  if (holder !== null) return holder;
  let after = named.nextElementSibling;
  while (after !== null && isCommentAnchor(after)) after = after.nextElementSibling;
  // The library draws the footnotes at the document's end, after its rule: they follow the last block on the page, not in the text.
  return after !== null && isFootnoteEnd(after) ? null : after;
}

/** The rule and the section the shared library draws the footnotes in, at the end of the document. */
function isFootnoteEnd(el: Element): boolean {
  return el.classList.contains('footnotes-sep') || el.classList.contains('footnotes');
}

/** The element an arrival at `fragment` marks inside `root`, or `null` when the fragment names nothing there (then nothing is
 *  marked, as nothing is scrolled). */
export function fragmentMarkTarget(root: ParentNode, fragment: string): Element | null {
  const named = fragmentTarget(root, fragment);
  return named === null ? null : arrivalMarkOf(named);
}

/** The reader frame's arrival (plan §3, option A, D-9348): `opening`, the id handed to the frame as its opening hash, and
 *  `flash`, the id the frame is asked to flash at its `ready`, or `null` for none. */
export interface FrameArrival {
  readonly opening: string;
  readonly flash: string | null;
}

/** A fragment as the frame matches it: the address bar holds it percent-encoded, and the frame matches decoded ids. Decoded
 *  once; a malformed escape keeps the raw text (as `fragmentTarget` keeps it). */
export function decodedOnce(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** Decides the frame's arrival at `fragment` over `html`, the document the library rendered (which the host holds before it
 *  mounts the frame), parsed into an inert document (`DOMParser`: no script runs, nothing loads):
 *  - it names nothing there: the decoded fragment opens, as before this wave, and nothing flashes;
 *  - it names a comment anchor directly after a heading with an id: the heading's id opens and flashes, so the frame lands on
 *    the heading once and never on the anchor first (D-9348);
 *  - it names any other comment anchor: the decoded fragment opens, as before, and nothing flashes: the frame flashes by id
 *    alone, and the block a lone anchor marks has none of its own (no id is ever made up);
 *  - it names any other element: the decoded fragment opens and the element's own id flashes. */
export function frameArrival(html: string, fragment: string): FrameArrival {
  const opening = decodedOnce(fragment);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const named = fragmentTarget(doc, fragment);
  if (named === null) return { opening, flash: null };
  const mark = arrivalMarkOf(named);
  if (mark === named) return { opening, flash: named.id };
  if (mark !== null && HEADING.test(mark.tagName) && mark === named.previousElementSibling && mark.id !== '') {
    return { opening: mark.id, flash: mark.id };
  }
  return { opening, flash: null };
}
