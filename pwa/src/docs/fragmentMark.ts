// The place a Docs fragment names, and what its arrival marks (native Docs reader wave 97, run 4918; plan
// `docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md` §2 and §3). Ring L1: pure decisions over a document
// tree or the library's html, no I/O, no timer and no React. `DocsLeaf.tsx` acts on the plain view's answer (the mark and its
// deadline) and the reader bridge (`reader/bridge.ts`) on the frame's (the opening hash and the flash).
//
// Ids are compared as strings: no selector is ever built from document text, and no document text reaches a class name or a
// style value (the mark is the fixed attribute `ARRIVAL_MARK_ATTR`).

/** How long the mark stays, in milliseconds: the shared library's own flash (`FLASH_MS` in its `enhance/nav.js`), so a mark in
 *  the plain view and one in the reader frame last alike. `docs.css`'s animation names the same span. */
export const FRAGMENT_MARK_MS = 1900;

/** The attribute the plain view's mark sets, with an empty value, on the element `fragmentTarget` names. */
export const ARRIVAL_MARK_ATTR = 'data-arrival-mark';

/** A fragment as the frame matches it: the address bar holds it percent-encoded, and the frame matches decoded ids. Decoded
 *  once; a malformed escape keeps the raw text. The one decoder of a Docs fragment: `fragmentTarget` and the frame's opening
 *  hash both go through it. */
export function decodedOnce(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** The element inside `root` whose id is `fragment` as written, or `fragment` decoded once (`decodedOnce`). The ids are compared
 *  as strings, so no selector is ever built from document text (spec 4.11 names `CSS.escape`; this needs no escaping, and jsdom
 *  has no `CSS`). An empty fragment names nothing. It is also the element the plain view marks: the plain view draws comments as
 *  literal text (spec 2026-10-01 §4.11), so every id it has is carried by the element it names. */
export function fragmentTarget(root: ParentNode, fragment: string): Element | null {
  if (fragment === '') return null;
  const decoded = decodedOnce(fragment);
  for (const el of root.querySelectorAll('[id]')) {
    if (el.id === fragment || el.id === decoded) return el;
  }
  return null;
}

/** The reader frame's arrival (plan §3, option A, D-9348): `hash`, the frame's opening hash (`null`: none, so the stored place
 *  wins), and `flash`, the id the frame is asked to flash at its `ready`, or `null` for none. */
export interface FrameArrival {
  readonly hash: string | null;
  readonly flash: string | null;
}

/** No opening hash and nothing to flash. */
export const NO_ARRIVAL: FrameArrival = { hash: null, flash: null };

/** Every id attribute in the library's html. Its text escapes `"`, so ` id="` occurs only inside a tag. The values are read
 *  as written: the library's ids (heading slugs, footnotes, anchors) hold none of the characters it escapes, and an id that
 *  did would name nothing here, which is the arrival as it was before this wave. */
const ID_ATTR = / id="([^"]*)"/g;
/** How the library writes a comment anchor `<!-- id:key -->`: an empty span, the class first, then the id. */
const ANCHOR_OPEN = '<span class="doc-anchor" id="';
/** A heading's closing tag at the very end of a text, and a heading's opening tag, which carries its id first. */
const HEADING_CLOSE_AT_END = /<\/h([1-6])>$/;
const HEADING_OPEN_ID = /^<h[1-6] id="([^"]*)"/;

/** Decides the frame's arrival at `id` (the fragment decoded once, as the frame matches it) over `html`, the document the
 *  library rendered. `inGrammar` is the library's own fragment grammar (`isFragmentId`), which the caller asks, since only the
 *  bridge imports the library: an id outside it is one the frame refuses. It reads the library's own serialisation as text (the
 *  attribute form above, which the cases over its real `render` pin), so no HTML parser is ever constructed here (`docs-scans`'
 *  clause C1: the parser has one home), nothing is parsed into a document, and no script can run:
 *  - it names nothing there: `id` opens, as before this wave, and nothing flashes;
 *  - it names a comment anchor directly after a heading whose id is in the grammar: the heading's id opens and flashes, so the
 *    frame lands on the heading once and never on the anchor first (D-9348); under a heading whose id is empty or outside the
 *    grammar (a 61-word heading slugs past the grammar's 256), `id` opens, as before, and nothing flashes;
 *  - it names any other comment anchor: `id` opens, as before, and nothing flashes: the frame flashes by id alone, and the block
 *    a lone anchor stands before has no id of its own (none is ever made up). Marking that block waits for the library follow-up;
 *  - it names any other element: `id` opens and flashes, when it is in the grammar.
 *  The first id in document order wins. An empty id is outside the grammar, so it is never flashed (the empty slug of `## ???`
 *  included). */
export function frameArrival(html: string, id: string, inGrammar: (id: string) => boolean): FrameArrival {
  for (const m of html.matchAll(ID_ATTR)) {
    if (m[1] !== id) continue;
    const tagStart = html.lastIndexOf('<', m.index);
    if (!html.startsWith(`${ANCHOR_OPEN}${id}"></span>`, tagStart)) return { hash: id, flash: inGrammar(id) ? id : null };
    const before = html.slice(0, tagStart).trimEnd();
    const close = HEADING_CLOSE_AT_END.exec(before.slice(-5));
    if (close === null) return { hash: id, flash: null };
    const heading = HEADING_OPEN_ID.exec(before.slice(before.lastIndexOf(`<h${close[1]!} `)));
    const headingId = heading === null ? '' : heading[1]!;
    return inGrammar(headingId) ? { hash: headingId, flash: headingId } : { hash: id, flash: null };
  }
  return { hash: id, flash: null };
}
