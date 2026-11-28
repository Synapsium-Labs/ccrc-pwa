// The print allow-list (X2 P6.1 Step 1; X2 spec section 4.6, "The print allow-list"). Ring L1. It RUNS in the worker: the render job
// (the parse worker's lazy chunk) imports it statically and calls it on the parsed render output. It is ALSO imported on the main
// thread, by `docs/print/printTree.ts` (the leaf builders pass their small hand-built trees through it: no document, no parse) and
// by the print view's types. It imports NOTHING at runtime (`import type` from `hast` only; no html parser, which only
// `renderTree.ts` imports, in the worker chunk), so the main bundle carries the allow-list and never the parser. It is pure and
// total: it reads a hast tree and answers a `PrintTree`, and it never throws, whatever the tree holds.
//
// What it is. The print view is built from the shared Markdown library's own render output: the worker parses that html into a
// hast tree (`renderTree.ts#parseRendered`) and this module keeps only what the allow-list admits, as plain data (strings,
// numbers, booleans, arrays), so the tree survives a structured clone across the worker boundary. The console then builds the
// view from the tree with React, every value a prop or a child, so no string from the document is ever parsed as HTML in the
// console's document. The allow-list is the wall a string input needs; it keeps elements and attributes BY NAME, and a name it
// does not know is dropped.
//
// The rule (spec 4.6). An element whose name is in `PRINT_ELEMENTS` is kept with only these attributes:
//   - `id`, prefixed (`PRINT_ID_PREFIX`), and every in-document `#x` link rewritten to `#` + prefix + `x`, so no id the document
//     chose lands bare in the console's document (no named-global clobbering, no `getElementById` collision);
//   - `class`, only the names in `PRINT_CLASSES`, so a document cannot match the console's own styles;
//   - `data-line` (`a-b`), `open` (a `details` always prints open), `colspan` and `rowspan` (integers 1 to 1000), `align`, `alt`
//     and `title`, and `start` on `ol`;
//   - `href` on `a` only as an in-document fragment; any other `href` is dropped and its raw text kept as `target`, so the
//     console decides later whether a target prints, never this tree;
//   - an `img`'s `src` is never kept: its raw value is kept as `imgRef`, which the console maps to a URL it already loaded, or
//     else prints the alt text.
// Every other attribute is dropped: `style`, every `on*` handler, `srcset`, `src` (except as `imgRef`), `xmlns`, anything.
// An element NOT in the list is dropped and its children are processed in its place, so its subtree's text is kept. Comments and
// doctypes are dropped. `svg` and `math` elements (any namespace) are dropped, their text kept, and so is every element inside one.
//
// The two lists' source (X2 P5.5). The print tree is the library's PRINT MODE (`render` with `print: true`, the reader's words and
// `rules` on, `readerRenderJob.ts`), and `PRINT_ELEMENTS` and `PRINT_CLASSES` are exactly the `elements` and the `classes` of
// print mode's vocabulary as the library ships it for a host's allow-list (`@synapsium-labs/pinax-lib` 1.2.0,
// `conformance/print/vocabulary.json`, taken over its corpus and its print fixtures with `rules` on), no more and no fewer:
// `print-tree.test.ts` holds each equal to that file, and holds print mode's own output over the same sources inside them, so a
// library bump that adds an element or a class turns that suite red until this file is widened to the new output and no further.
// The vocabulary's two open class FAMILIES (`hljs-`, highlight.js token classes, and `language-`, a fence's language) are not
// admitted: no stylesheet of the print view reads them (the library's print sheet styles none, the console's none), and a
// `language-` class carries a name the document chose. So the class list stays closed; a code block prints its text uncoloured.
// Print mode writes a task's box as the text of its box (`span.task-check`), never as an input, so `input` is in no list and an
// `input` of any kind is dropped (P6.1 kept a task checkbox, disabled).
//
// Departures from the spec's prose, each deliberate; the library's OUTPUT governs, as the two equality tests say:
//   1. The element list is the vocabulary's 39 names, not the prose list. The prose names `del`; the library writes strikethrough
//      as `s`, so `s` is in and `del` is out (a `del` the document smuggled in is dropped, its text kept). The output holds no
//      `ins`, `mark` or `cite`, so none is listed; and no `input` (above).
//   2. `start` (an ordered list's first number) is an attribute the library writes and the prose does not name; it is kept on `ol`.
//      Print mode writes no `start` (D-9186), so a list the document numbers from 3, or that resumes after a code block, would print
//      from 1. Given the source the render was made from (`o.source`, the render job's own text), an `ol` with no `start` takes the
//      number its first line states (the line its `data-line` names, read after any quote marks and indentation: digits, then `.` or
//      `)`); a line that states none, or 1, leaves it as print mode wrote it. A nested list whose first item shares a line with its
//      parent's item shares that `data-line`, so it reads the FIRST marker on the line: under a bullet (`- 3. x`) or a `1.` it reads
//      none and prints from 1; under another number (`2. 3. x`, `2. > 3. x`) it takes the parent's number, 2, not its own. Lines are
//      split at `\n` only, where markdown-it also ends one at a lone `\r`, so in a source with lone `\r` line ends the line read may not
//      be the list's (review 4301 A1).
//   3. The spec keeps the text of any dropped element. This is stricter for `script`, `style`, `template`, `noscript`, `iframe`,
//      `object` and `embed`: their whole subtree is dropped, text included, because the text of those is code, not prose.
//   4. Table alignment arrives from the library as `style="text-align:center"`; `style` is never kept, so an alignment that is
//      exactly one `text-align: left|center|right` declaration becomes `align` (an `align` attribute, if present, wins).
//   5. `colspan`, `rowspan`, `start` and `href` are bounded and typed as above (spec: by name only), and `href` and `target` are
//      read on `a` only; on any other element they are dropped.
import type { Element, Root } from 'hast';

/** The elements the print view admits: exactly the 39 of the library's print-mode vocabulary (header, departure 1). */
export const PRINT_ELEMENTS = Object.freeze([
  'a', // a link: an in-document fragment, or its target printed as text
  'blockquote', // a quote
  'br', // a hard line break
  'code', // inline code and a fence's code
  'dd', // a definition
  'details', // a collapsible block (printed open)
  'div', // a callout, a code wrapper, a table wrapper, a figure's stage
  'dl', // a definition list
  'dt', // a definition term
  'em', // emphasis
  'figcaption', // a figure's caption
  'figure', // a figure (a Mermaid source, an image)
  'h1', // a heading
  'h2', // a heading
  'h3', // a heading
  'h4', // a heading
  'h5', // a heading
  'h6', // a heading
  'hr', // a thematic break
  'img', // an image: its ref, never its src
  'kbd', // a key
  'li', // a list item
  'ol', // an ordered list
  'p', // a paragraph
  'pre', // preformatted text
  's', // strikethrough (the library's spelling of the prose's `del`)
  'section', // the footnotes section
  'span', // a comment anchor and an inline wrapper
  'strong', // strong emphasis
  'sub', // a subscript
  'summary', // a details' summary line
  'sup', // a superscript and a footnote reference
  'table', // a table
  'tbody', // a table body
  'td', // a table cell
  'th', // a table header cell
  'thead', // a table head
  'tr', // a table row
  'ul', // a bulleted list
] as const);

/** The classes the print view admits: exactly the 71 of the library's print-mode vocabulary (header), its two open families aside. */
export const PRINT_CLASSES = Object.freeze([
  'agreed', // a Where things stand box: agreed
  'attn', // a step that names the reader
  'byline', // the byline's list of facts
  'callout', // a Where things stand box
  'class_', // a highlight.js sub-scope (a class name)
  'cnt', // one status word's count in the review strip
  'codehilite', // a highlighted fence's wrapper
  'constant_', // a highlight.js sub-scope (a constant)
  'contains-task-list', // a list holding task items
  'doc-anchor', // a comment anchor's span
  'doc-facts', // the facts panel from the front matter
  'docreader-print', // print mode's one root, the scope of its stylesheet
  'escape_', // a highlight.js sub-scope (an escape)
  'eyebrow', // the kind labels above the title
  'fact', // one fact of the review strip
  'facts-body', // the facts panel's body
  'footnote-backref', // a footnote's way back
  'footnote-item', // one footnote
  'footnote-ref', // a footnote reference
  'footnotes', // the footnotes section
  'footnotes-list', // the footnotes' list
  'footnotes-sep', // the rule above the footnotes
  'fs-k', // the facts panel's summary words
  'function_', // a highlight.js sub-scope (a function)
  'gh-alert', // a callout
  'gh-alert-title', // a callout's title line
  'gh-caution', // a callout kind
  'gh-important', // a callout kind
  'gh-note', // a callout kind
  'gh-tip', // a callout kind
  'gh-warning', // a callout kind
  'hljs', // a highlighted fence's code
  'info', // a status word's kind: information
  'inherited__', // a highlight.js sub-scope (an inherited name)
  'invoke__', // a highlight.js sub-scope (a call)
  'language_', // a highlight.js sub-scope (a language name)
  'later', // a Where things stand box: later
  'mermaid', // a Mermaid fence's source
  'mermaid-figure', // a Mermaid figure
  'no', // a status word's kind: no
  'ok', // a status word's kind: ok
  'other', // a Where things stand box of another heading
  'pill', // a status label
  'pill-wrap', // a status label with words after it
  'prompt_', // a highlight.js sub-scope (a prompt)
  'review-strip', // the review strip
  'rid', // a rule's id
  'rlink', // one rule of the rules index
  'rs-facts', // the review strip's facts
  'rs-label', // "Waiting on you · N"
  'rs-wait', // the review strip's waiting list
  'rt', // the byline's reading time
  'rtitle', // a rule's title in the rules index
  'rule', // a rule paragraph
  'rule-head', // a rule paragraph's head
  'sec-no', // a numbered heading's number
  'sep', // the review strip's separator
  'short', // the In short box
  'solo', // a byline whose one fact is its reading time
  'step-no', // a step's "Step N" label
  'table-wrapper', // the scroll wrapper of a table
  'task', // a plan's task
  'task-check', // a task item's box, as text
  'task-id', // a task heading's "Task N" chip
  'task-list-item', // a task item
  'tmeta', // a task chip's step count or owner
  'wait', // a status word's kind: waiting
  'waiting', // a Where things stand box: waiting on you
  'who', // a step's owner
  'wide', // a byline fact that takes the whole width
  'yours', // a count or an owner that is the reader's
] as const);

/** A tag the print view admits. */
export type PrintTag = (typeof PRINT_ELEMENTS)[number];

/** The attributes a kept element carries. Every key is optional; a key is present only when the allow-list admitted it. */
export interface PrintAttrs {
  id?: string;
  className?: readonly string[];
  dataLine?: string;
  open?: true;
  colSpan?: number;
  rowSpan?: number;
  align?: 'left' | 'center' | 'right';
  alt?: string;
  title?: string;
  start?: number;
  href?: string;
  /** The raw `href` the tree did not keep as a link: the console decides whether it prints. */
  target?: string;
  /** An `img`'s raw `src`: the console maps it to a URL it already loaded, or prints the alt text. */
  imgRef?: string;
}

/** One node of a print tree: plain data, so it survives a structured clone. */
export type PrintNode =
  | { readonly t: 'text'; readonly v: string }
  | { readonly t: 'el'; readonly n: PrintTag; readonly a: PrintAttrs; readonly c: readonly PrintNode[] };

/** A print tree: the nodes of a document, or of a leaf. */
export interface PrintTree { readonly nodes: readonly PrintNode[] }

/** The prefix of every id in the print view. */
export const PRINT_ID_PREFIX = 'docs-print-';

const ELEMENT_SET: ReadonlySet<string> = new Set(PRINT_ELEMENTS);
const CLASS_SET: ReadonlySet<string> = new Set(PRINT_CLASSES);
/** Elements dropped with their whole subtree, text included (header, departure 3). */
const DROP_WHOLE: ReadonlySet<string> = new Set(['script', 'style', 'template', 'noscript', 'iframe', 'object', 'embed']);
/** Elements that open a foreign namespace: dropped, and so is every element inside, their text kept. */
const FOREIGN: ReadonlySet<string> = new Set(['svg', 'math']);

const DATA_LINE_RE = /^\d+-\d+$/;
const UINT_RE = /^\d+$/;
const ALIGN_STYLE_RE = /^\s*text-align\s*:\s*(left|center|right)\s*;?\s*$/i;
/** An ordered list item's marker at the start of a source line, after any quote marks and indentation: up to nine digits, then `.`
 *  or `)`, then white space or the line's end (CommonMark's ordered list marker). */
const OL_MARKER_RE = /^(?:[ \t]*>)*[ \t]*(\d{1,9})[.)](?=[ \t]|$)/;

/** The source a print render was made from, read by line only for an `ol` print mode wrote without its `start` (D-9186). */
interface SourceLines {
  /** The number the first line of `dataLine` (`a-b`, 1-based) states as an ordered list's marker, when it is not 1; else `null`. */
  startOf(dataLine: string): number | null;
}

/** The lines of `src`, found lazily: the line starts are measured on the first ask, in one pass. */
function sourceLines(src: string): SourceLines {
  let starts: number[] | null = null;
  return {
    startOf(dataLine) {
      const first = Number(dataLine.slice(0, dataLine.indexOf('-')));
      if (!Number.isSafeInteger(first) || first < 1) return null;
      if (starts === null) {
        starts = [0];
        for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
      }
      const from = starts[first - 1];
      if (from === undefined) return null;
      const to = first < starts.length ? (starts[first] as number) - 1 : src.length;
      const m = OL_MARKER_RE.exec(src.slice(from, Math.min(to, from + 256)));
      if (m === null) return null;
      const n = Number(m[1]);
      return n === 1 ? null : n;
    },
  };
}

/** The element's properties by lower-cased name without hyphens (`dataLine`, `data-line` and `DATALINE` are one key), so a tree
 *  from the parser (`className`, `colSpan`) and a hand-built one (`class`, `colspan`) read the same. Never throws. */
function propsOf(el: object): Map<string, unknown> {
  const out = new Map<string, unknown>();
  let p: unknown;
  try { p = (el as { properties?: unknown }).properties; } catch { return out; }
  if (typeof p !== 'object' || p === null) return out;
  let keys: string[];
  try { keys = Object.keys(p); } catch { return out; }
  for (const k of keys) {
    let v: unknown;
    try { v = (p as Record<string, unknown>)[k]; } catch { continue; }
    out.set(k.toLowerCase().replace(/-/g, ''), v);
  }
  return out;
}

/** An unsigned integer from a number or a digit string, or null. */
function uint(v: unknown): number | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? v : null;
  if (typeof v === 'string' && UINT_RE.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null; }
  return null;
}

/** The class names of a `class` value (an array, as the parser gives, or a string), kept when in the vocabulary. */
function classesOf(v: unknown): string[] {
  const names = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s+/) : [];
  const out: string[] = [];
  for (const n of names) if (typeof n === 'string' && CLASS_SET.has(n) && !out.includes(n)) out.push(n);
  return out;
}

function alignOf(p: Map<string, unknown>): 'left' | 'center' | 'right' | null {
  const a = p.get('align');
  if (typeof a === 'string') {
    const l = a.trim().toLowerCase();
    if (l === 'left' || l === 'center' || l === 'right') return l;
  }
  const s = p.get('style');
  if (typeof s === 'string') {
    const m = ALIGN_STYLE_RE.exec(s);
    if (m !== null) return (m[1] as string).toLowerCase() as 'left' | 'center' | 'right';
  }
  return null;
}

/** The attributes the allow-list keeps for one element of the list. */
function attrsOf(name: PrintTag, p: Map<string, unknown>, idPrefix: string, source: SourceLines | null): PrintAttrs {
  const a: PrintAttrs = {};
  const cls = classesOf(p.get('classname') ?? p.get('class'));
  const id = p.get('id');
  if (typeof id === 'string' && id !== '') a.id = idPrefix + id;
  if (cls.length > 0) a.className = cls;
  const line = p.get('dataline');
  if (typeof line === 'string' && DATA_LINE_RE.test(line)) a.dataLine = line;
  if (name === 'details') a.open = true;
  const cs = uint(p.get('colspan'));
  if (cs !== null && cs >= 1 && cs <= 1000) a.colSpan = cs;
  const rs = uint(p.get('rowspan'));
  if (rs !== null && rs >= 1 && rs <= 1000) a.rowSpan = rs;
  const al = alignOf(p);
  if (al !== null) a.align = al;
  const alt = p.get('alt');
  if (typeof alt === 'string') a.alt = alt;
  const title = p.get('title');
  if (typeof title === 'string') a.title = title;
  if (name === 'ol') {
    const s = uint(p.get('start'));
    if (s !== null) a.start = s;
    else if (source !== null && a.dataLine !== undefined) {
      // Print mode writes no `start` (D-9186): the number the list's first line states, when that line states one.
      const from = source.startOf(a.dataLine);
      if (from !== null) a.start = from;
    }
  }
  if (name === 'a') {
    const h = p.get('href');
    if (typeof h === 'string') {
      if (h.length > 1 && h.startsWith('#')) a.href = `#${idPrefix}${h.slice(1)}`;
      else a.target = h;
    }
  }
  if (name === 'img') { const s = p.get('src'); if (typeof s === 'string') a.imgRef = s; }
  return a;
}

/** One unit of the walk: visit a node and append what it yields to `out`, or leave an element (so the cycle guard forgets it). */
type Step =
  | { readonly k: 'visit'; readonly node: unknown; readonly out: PrintNode[]; readonly foreign: boolean }
  | { readonly k: 'leave'; readonly node: object };

/** Push `children` onto the stack so they pop in document order. */
function pushChildren(stack: Step[], el: object, out: PrintNode[], foreign: boolean): void {
  let kids: unknown;
  try { kids = (el as { children?: unknown }).children; } catch { return; }
  if (!Array.isArray(kids)) return;
  for (let i = kids.length - 1; i >= 0; i--) stack.push({ k: 'visit', node: kids[i], out, foreign });
}

/** The print tree of a hast tree under the allow-list (see the header). Pure and total: it never throws, whatever the tree holds
 *  (a property of the wrong type, an element with no properties, a cycle, a child that is not a node), and it is iterative, so a
 *  tree nested 5 000 levels deep cannot overflow the stack. */
export function printAllow(root: Root, o?: { idPrefix?: string; source?: string }): PrintTree {
  const idPrefix = typeof o?.idPrefix === 'string' ? o.idPrefix : PRINT_ID_PREFIX;
  const source = typeof o?.source === 'string' ? sourceLines(o.source) : null;
  const nodes: PrintNode[] = [];
  const stack: Step[] = [];
  const onPath = new Set<object>();
  try {
    pushChildren(stack, root as unknown as object, nodes, false);
    for (let s = stack.pop(); s !== undefined; s = stack.pop()) {
      if (s.k === 'leave') { onPath.delete(s.node); continue; }
      const n = s.node;
      if (typeof n !== 'object' || n === null) continue;
      const type = (n as { type?: unknown }).type;
      if (type === 'text') {
        const v = (n as { value?: unknown }).value;
        if (typeof v === 'string' && v !== '') s.out.push({ t: 'text', v });
        continue;
      }
      if (type === 'root') { pushChildren(stack, n, s.out, s.foreign); continue; }
      if (type !== 'element') continue;
      if (onPath.has(n)) continue;
      const tagRaw = (n as Element).tagName;
      const name = typeof tagRaw === 'string' ? tagRaw.toLowerCase() : '';
      if (DROP_WHOLE.has(name)) continue;
      onPath.add(n);
      stack.push({ k: 'leave', node: n });
      const foreign = s.foreign || FOREIGN.has(name);
      const attrs = !foreign && ELEMENT_SET.has(name) ? attrsOf(name as PrintTag, propsOf(n), idPrefix, source) : null;
      // Not kept: its children in its place, so its text is kept.
      if (attrs === null) { pushChildren(stack, n, s.out, foreign); continue; }
      const el: PrintNode = { t: 'el', n: name as PrintTag, a: attrs, c: [] };
      s.out.push(el);
      pushChildren(stack, n, el.c as PrintNode[], foreign);
    }
  } catch {
    // Total by contract: a tree that defeats the reads above (a getter that throws, a proxy) yields what was built so far.
  }
  return { nodes };
}
