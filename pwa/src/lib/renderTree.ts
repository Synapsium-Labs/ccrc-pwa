// The render tree (X2 P6.1 Step 0b2; X2 spec section 4.3, "Markdown in parts"). Ring L1, worker side: the rendered html of the
// shared Markdown library, parsed into a hast tree, and the source blocks its `data-line="a-b"` marks name. It is imported
// statically by `readerRenderJob.ts` (the worker's lazy chunk) and by nothing on the main thread, and it is the ONLY module that
// imports `hast-util-from-html`: the main bundle sees only the `MdBlock` TYPE, so it never loads the parser or the library.
//
// `renderedBlocks` reads the marks and answers each top-level block of the source in 0-based lines, `[from, to)` (the marks are
// 1-based and inclusive). The library marks a block element (a paragraph, a heading, a list and each of its items, a quote, a
// table, a rule, a fence's wrapper, a bare `pre` for indented code), and some elements it draws carry none: the `<details>` and
// `<summary>` lines, the comment anchor, the table's wrapper, the footnote rule and its section. So a block is the OUTERMOST
// element that carries a mark, at any depth: an element with one is recorded and its subtree is not searched for more, and an
// element without one is looked into. A malformed or missing mark is ignored (the element is then looked into). A footnote
// definition's own blocks are taken as one (the renderer draws them at the end of the page, but their lines are where the
// definition is written, and a part cut between two of them would turn an indented paragraph or fence of the definition into
// code). The definition's first DRAWN line is not always its first source line: when the label line draws nothing (an empty
// `[^1]:`, a comment, a `<details>` line, a link definition), the first drawn line is an indented one, and a part that starts
// there reads it as indented code. So `renderedBlocks` takes the source the html was rendered from and moves the block's start
// up to the definition's label line, only when the lines between are blank, indented four columns or more, and not covered by
// another block's mark, and no comment opener before the label line is left unclosed in the text the scan may read (a comment
// draws no mark, so a label-like line inside one would pass the other tests); in doubt the block joins the block before it, so no
// part starts on its drawn line (wave 124, review 5524 F4), and with no block before it the span stays as the marks give it.
//
// The kinds: `h1` and `h2` are `heading` (a part may start at one), `ul` and `ol` are `list`, `blockquote` is `quote`, a fence's
// wrapper (`div.codehilite`, `figure.mermaid-figure`) is `fence`, a bare `pre` is `code`, anything else `other`. A `list`'s
// `items` are its direct `li` elements (each an `other` block whose own `items` are its outermost marked descendants), a
// `quote`'s `items` are its outermost marked descendants, and an item's own items carry no items: one level only. Then the
// blocks are sorted by `from`, and any two that overlap (`b.from < a.to`) merge into one `other` block with no items.
//
// `renderedHeadings` (section comments SC4.1, spec 2026-11-30 section 4) lists the headings a reader may comment on: every `h1` to
// `h6` at any depth whose mark is valid, with its `id`, its level from the tag and its 1-based inclusive source lines (the mark's
// `[from, to)` as `from + 1` and `to`). Each is asked of the shared line check (`headingAtLines`), which refuses a heading the
// server would refuse (one inside a quote or a list item carries its OWN line in the mark, measured in SC1.1); a heading that
// check does not accept is left out, and the label is the check's own, never the rendered text.
import { fromHtml } from 'hast-util-from-html';
import type { Element, ElementContent, Root, RootContent } from 'hast';
import { headingAtSourceLines, sourceLines } from '../../../shared/docHeadingLines';

export type MdBlockKind = 'heading' | 'list' | 'quote' | 'fence' | 'code' | 'other';

/** One block of the rendered source, in 0-based source lines, [from, to). `items`: a list's direct items, or a quote's (or an
 *  item's) own outermost blocks. */
export interface MdBlock { readonly from: number; readonly to: number; readonly kind: MdBlockKind; readonly items?: readonly MdBlock[] }

/** The rendered html as a hast tree (a fragment: no `html`, `head` or `body`). */
export function parseRendered(html: string): Root {
  return fromHtml(html, { fragment: true });
}

const MARK_RE = /^(\d+)-(\d+)$/;

/** The 0-based `[from, to)` lines an element's mark names, or null for a missing or malformed mark (a first line below 1, a
 *  last line before the first, a number past the safe integers). */
function marked(el: Element): { from: number; to: number } | null {
  const v = el.properties?.dataLine;
  if (typeof v !== 'string') return null;
  const m = MARK_RE.exec(v);
  if (m === null) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a) return null;
  return { from: a - 1, to: b };
}

function hasClass(el: Element, name: string): boolean {
  const c = el.properties?.className;
  return Array.isArray(c) && c.includes(name);
}

function kindOf(el: Element): MdBlockKind {
  switch (el.tagName) {
    case 'h1':
    case 'h2': return 'heading';
    case 'ul':
    case 'ol': return 'list';
    case 'blockquote': return 'quote';
    case 'pre': return 'code';
    case 'div': return hasClass(el, 'codehilite') ? 'fence' : 'other';
    case 'figure': return hasClass(el, 'mermaid-figure') ? 'fence' : 'other';
    default: return 'other';
  }
}

type Node = RootContent | ElementContent;

/** The outermost marked elements under `children`, in tree order, pushed to `out`: with their items when `rich` (the top level),
 *  as blocks with none otherwise. A footnote item's own blocks are one block, its start the first drawn line; the block is also
 *  pushed to `notes` (when given) so `renderedBlocks` can move that start to the label line. */
function outermost(children: readonly Node[], out: MdBlock[], rich: boolean, notes?: MdBlock[]): void {
  for (const n of children) {
    if (n.type !== 'element') continue;
    const at = marked(n);
    if (at !== null) { out.push(rich ? blockOf(n, at) : { ...at, kind: kindOf(n) }); continue; }
    if (n.tagName === 'li' && hasClass(n, 'footnote-item')) {
      const inner: MdBlock[] = [];
      outermost(n.children, inner, false);
      if (inner.length > 0) {
        const note: MdBlock = { from: Math.min(...inner.map((b) => b.from)), to: Math.max(...inner.map((b) => b.to)), kind: 'other' };
        out.push(note);
        notes?.push(note);
      }
      continue;
    }
    outermost(n.children, out, rich, notes);
  }
}

/** The block of a marked element: with its items for a list and a quote. */
function blockOf(el: Element, at: { from: number; to: number }): MdBlock {
  const kind = kindOf(el);
  if (kind === 'list') {
    const items: MdBlock[] = [];
    for (const c of el.children) {
      if (c.type !== 'element' || c.tagName !== 'li') continue;
      const li = marked(c);
      if (li === null) continue;
      const own: MdBlock[] = [];
      outermost(c.children, own, false);
      items.push({ ...li, kind: 'other', ...(own.length > 0 ? { items: own } : {}) });
    }
    return { ...at, kind, items };
  }
  if (kind === 'quote') {
    const items: MdBlock[] = [];
    outermost(el.children, items, false);
    return { ...at, kind, ...(items.length > 0 ? { items } : {}) };
  }
  return { ...at, kind };
}

/** The offset where each line of `src` starts: `\r\n`, a lone `\r` and `\n` each end a line (markdown-it's rule). */
function lineStarts(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i += 1) {
    const c = src.charCodeAt(i);
    if (c === 13 && src.charCodeAt(i + 1) === 10) i += 1;
    else if (c !== 13 && c !== 10) continue;
    starts.push(i + 1);
  }
  return starts;
}

/** The columns of a line's leading spaces and tabs (a space is one, a tab runs to the next multiple of four) and the index
 *  where they end. */
function leading(line: string): { cols: number; end: number } {
  let cols = 0;
  let i = 0;
  for (; i < line.length; i += 1) {
    const c = line.charCodeAt(i);
    if (c === 32) cols += 1;
    else if (c === 9) cols += 4 - (cols % 4);
    else break;
  }
  return { cols, end: i };
}

/** Whether a line is a footnote definition's label line, as the library reads one: fewer than four columns of indent, `[^`, one
 *  or more characters that are neither a space nor `]`, then `]:`. */
function isLabelLine(line: string): boolean {
  const { cols, end } = leading(line);
  if (cols >= 4 || !line.startsWith('[^', end)) return false;
  let i = end + 2;
  while (i < line.length && line[i] !== ' ' && line[i] !== ']') i += 1;
  return i > end + 2 && line.startsWith(']:', i);
}

/** Line `k` of `src`, without its line end. */
function lineOf(src: string, starts: readonly number[], k: number): string {
  return src.slice(starts[k]!, k + 1 < starts.length ? starts[k + 1]! : src.length).replace(/[\r\n]+$/, '');
}

/** Where a footnote definition's block starts: its label line when the scan up from the first drawn line `from` finds it, else
 *  `from`. The scan reads only lines in `[floor, from)`, over blank lines and lines indented four columns or more, and stops
 *  at any other line; a label line it reaches is in DOUBT (`{ open }`, the offset of the opener) when the text from `floor` up to
 *  it holds a comment opener with no closer after it. */
function noteScan(src: string, starts: readonly number[], from: number, floor: number): number | { readonly open: number } {
  if (floor >= from || from >= starts.length || isLabelLine(lineOf(src, starts, from))) return from;
  for (let k = from - 1; k >= floor; k -= 1) {
    const line = lineOf(src, starts, k);
    if (isLabelLine(line)) {
      // A comment draws no mark, so the floor does not cover one: a label-like line after an opener that the text from the floor
      // does not close before it may lie inside that comment, not start this definition. The text decides, as the cutter's
      // conservative rule does (an opener with no closer after it in the range is doubt).
      const before = src.slice(starts[floor]!, starts[k]!);
      const open = before.lastIndexOf('<!--');
      return open >= 0 && before.indexOf('-->', open + 4) < 0 ? { open: starts[floor]! + open } : k;
    }
    const { cols, end } = leading(line);
    if (end !== line.length && cols < 4) return from;
  }
  return from;
}

/** Where a block in doubt starts when no marked block comes before it (wave 124, review 5586 F1): the label line of the definition
 *  whose text holds the opener at `open`, the nearest label line at or above the opener's line, else line 0. Every line above
 *  it is unmarked, so the block takes them in and no part starts after the opener. */
function labelAbove(src: string, starts: readonly number[], open: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= open) lo = mid; else hi = mid - 1; }
  for (let k = lo; k >= 0; k -= 1) if (isLabelLine(lineOf(src, starts, k))) return k;
  return 0;
}

/** Where a footnote definition's block starts (`noteScan`): its label line, or its first drawn line `from` when the scan finds none.
 *  In doubt (a label line the scan reached may lie inside a comment), it joins the block before it (wave 124, review 5524 F4): the
 *  answer is a line inside that block, so the merge in `renderedBlocks` makes them one and no part starts on the drawn line, which
 *  a part would read as indented code, a comment after it included. With no block before it, it starts at the label line of the
 *  definition that holds the opener (`labelAbove`, review 5586 F1). */
function noteStart(src: string, starts: readonly number[], from: number, floor: number): number {
  const at = noteScan(src, starts, from, floor);
  if (typeof at === 'number') return at;
  return floor > 0 ? floor - 1 : labelAbove(src, starts, at.open);
}

/** Whether line `k` of `src`, after its quote marks when `quoted` (each `>` with one space or tab after it), is indented `cols`
 *  columns or more and is not blank. At the top level a line indented four columns is indented code, so a top-level block whose mark
 *  starts on one and is not code was drawn out of a footnote definition (`detachedStart`); one indented eight columns is code
 *  inside a definition's content (wave 124, review 5545 F5); and inside a quote the same holds after its marks. */
function indentedLine(src: string, starts: readonly number[], k: number, cols = 4, quoted = false): boolean {
  if (k >= starts.length) return false;
  let line = src.slice(starts[k]!, k + 1 < starts.length ? starts[k + 1]! : src.length).replace(/[\r\n]+$/, '');
  if (quoted) {
    for (let lead = leading(line); lead.cols < 4 && line[lead.end] === '>'; lead = leading(line)) {
      line = line.slice(lead.end + 1);
      if (line[0] === ' ' || line[0] === '\t') line = line.slice(1);
    }
  }
  const lead = leading(line);
  return lead.cols >= cols && lead.end < line.length;
}

/** Where a DETACHED block starts (wave 117, ticket `x2-fu-footnote-nested-definition-leak`). The library's footnote rule can draw a
 *  definition's content at the top level: in `[^1]:`, `    [^2]: x`, a blank line and `    para`, the nested definition ends the
 *  outer one's item, which then holds only its back link, and `para` is drawn as a top-level paragraph whose mark starts on its
 *  indented line, while the lines after it are still read as the definition's (an indented `    <!--` there is a comment, not
 *  code). A part that starts on that line reads it, and every indented line after it, as code, comment included. So such a block
 *  starts where `noteStart` finds its definition's label line; when the scan finds none above its floor (the label line is
 *  inside the block before it, as in `[^1]: a`, `    [^2]: x`, a blank line and `    para`), it joins the block before it (the
 *  answer is a line inside that block, so the merge below makes them one), never starting a part of its own. With no block
 *  before it, it starts at the nearest label line above it, or at the label line of the definition that holds the opener when in
 *  doubt, else at line 0 (`labelAbove`, review 5586 F1). The block's items are dropped (`renderedBlocks`), so no part starts on a later item's indented
 *  line either. Indented code drawn out of a definition is such a block too when its line is indented eight columns or more (wave
 *  124, review 5545 F5: `        code` after a detached paragraph is code inside the definition's content, and a part that started
 *  on it read the indented comment after it as code too). Top-level indented code whose own content is indented four columns, in a
 *  source with footnotes, joins the block before it as well: a cost in size, never a shown comment. */
function detachedStart(src: string, starts: readonly number[], from: number, floor: number): number {
  const at = noteScan(src, starts, from, floor);
  if (typeof at === 'number' && at !== from) return at;
  if (floor > 0) return floor - 1;
  return labelAbove(src, starts, typeof at === 'number' ? starts[from]! : at.open);
}

/** Whether a quote's items must be dropped in a source with footnotes (wave 124, review 5524 F4): one of them starts on a line
 *  indented four columns or more after the quote marks and is not code (eight or more when it is), so the library drew it out of a
 *  definition nested in the quote, and a part that started on it read it, and a comment after it, as code. Without items the quote
 *  is one unit, cut whole when it holds an opener (the conservative rule). */
function quoteDetached(src: string, starts: readonly number[], quote: MdBlock): boolean {
  return (quote.items ?? []).some((it) => indentedLine(src, starts, it.from, it.kind === 'code' ? 8 : 4, true));
}

/** The top-level blocks of a rendered tree, in source order (see the header). `src` is the source the html was rendered from; a
 *  footnote definition's block starts at its label line when the marks and the lines before its first drawn line say so, and a
 *  block the library drew out of a definition never starts on an indented line (`detachedStart`). */
export function renderedBlocks(root: Root, src: string): MdBlock[] {
  let found: MdBlock[] = [];
  const notes: MdBlock[] = [];
  outermost(root.children, found, true, notes);
  found.sort((a, b) => a.from - b.from || a.to - b.to);
  // A detached block comes only from a footnote definition, so a source with no `[^` is read as before, with no line pass.
  const footnotes = notes.length > 0 || src.includes('[^');
  const starts = footnotes ? lineStarts(src) : [];
  const noted = new Set(notes);
  const detached = footnotes ? found.filter((b) => !noted.has(b) && indentedLine(src, starts, b.from, b.kind === 'code' ? 8 : 4)) : [];
  if (notes.length > 0 || detached.length > 0) {
    // reach[i]: the furthest `to` among the first i+1 blocks, so the floor of a note is one lookup: the blocks that start before it.
    const reach: number[] = [];
    for (const b of found) reach.push(Math.max(b.to, reach[reach.length - 1] ?? 0));
    const floorOf = (from: number): number => {
      let lo = 0;
      let hi = found.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (found[mid]!.from < from) lo = mid + 1; else hi = mid; }
      return lo === 0 ? 0 : reach[lo - 1]!;
    };
    // Every floor is read from the blocks as the marks gave them, before any start moves.
    const moved = new Map<MdBlock, MdBlock>();
    for (const note of notes) moved.set(note, { from: noteStart(src, starts, note.from, floorOf(note.from)), to: note.to, kind: 'other' });
    // A detached block keeps its kind and drops its items (review 5524 F3): its items start on indented lines, and a part that began
    // at one read it, and every line after it, as code. With no items no part starts between them; the unit is cut as one, so one
    // that holds an opener is kept whole, at the cost of size (the conservative rule).
    for (const b of detached) moved.set(b, { from: detachedStart(src, starts, b.from, floorOf(b.from)), to: b.to, kind: b.kind });
    found = found.map((b) => moved.get(b) ?? b).sort((a, b) => a.from - b.from || a.to - b.to);
  }
  // A quote that holds a definition's detached block drops its items, as a detached block does (wave 124, `quoteDetached`).
  if (footnotes) found = found.map((b) => (b.kind === 'quote' && b.items !== undefined && quoteDetached(src, starts, b) ?{ from: b.from, to: b.to, kind: b.kind } : b));
  const merged: MdBlock[] = [];
  for (const b of found) {
    const last = merged[merged.length - 1];
    if (last !== undefined && b.from < last.to) merged[merged.length - 1] = { from: last.from, to: Math.max(last.to, b.to), kind: 'other' };
    else merged.push(b);
  }
  return merged;
}

/** One heading a reader may comment on: its `id` (null when the element has none), its level, its 1-based inclusive source lines and
 *  the shared line check's label. */
export interface RenderedHeading { readonly id: string | null; readonly level: number; readonly line: number; readonly lineEnd: number; readonly label: string }

/** The headings of a rendered tree in document order, at every depth, that carry a valid mark and that `headingAtLines` accepts
 *  over `src` (see the header). */
export function renderedHeadings(root: Root, src: string): RenderedHeading[] {
  const out: RenderedHeading[] = [];
  // Split once: a document of the render gate's size holds hundreds of headings, and the check would split it again for each.
  const lines = sourceLines(src);
  const walk = (children: readonly Node[]): void => {
    for (const n of children) {
      if (n.type !== 'element') continue;
      const m = /^h([1-6])$/.exec(n.tagName);
      const mark = m === null ? null : marked(n);
      if (m !== null && mark !== null) {
        const level = Number(m[1]);
        const line = mark.from + 1;
        const lineEnd = mark.to;
        const at = headingAtSourceLines(lines, { line, lineEnd, level });
        if (at.ok) {
          const id = n.properties?.id;
          out.push({ id: typeof id === 'string' ? id : null, level, line, lineEnd, label: at.label });
        }
      }
      walk(n.children);
    }
  };
  walk(root.children);
  return out;
}
