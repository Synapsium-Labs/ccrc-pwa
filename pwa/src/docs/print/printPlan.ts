// What Print draws from what is published and prepared (X2 P6.1 Step 1, part B; spec 4.6). Ring L1: pure decisions, no I/O, no
// DOM, no clock. `usePrint` (L4) holds the state and the listeners; every question it asks of them is answered here.
//
// A source is `prepared` one slot per part: a `PrintPart` once its tree (or its plain reason) is in, `null` while it is not.
//   - a Markdown text is one part, prepared by the worker once the frame is `ready`;
//   - a Markdown text in parts has one slot a part, prepared in order once the cut is whole;
//   - a text leaf and an image leaf are drawn at once from the console's own builders (`leafPrintTree`: no worker, nothing to wait for);
//   - a PDF or an HTML page prints one line and no document.
// The plan is `{ parts, line, notice }`: the print view's inputs. `null`: nothing is published, so there is no print view and the
// browser prints the page as it is. With nothing prepared at all the plan is the one line "Docs is preparing this page for
// print; print again in a moment."; a part not yet prepared, beside a prepared one, prints as its plain text under
// `PRINT_NOT_READY`.
//
// THE WHOLE-PRINT CEILING (D-9163, amended by X2 P5.5). A document in parts prints every part in ONE print (PL3) while the prepared
// trees hold at most `PRINT_WHOLE_MAX_ELEMENTS` elements; above it, every part still prints, ONE PART A PRINT: a print holds one part,
// the part on screen first, and the print after it the next part (`nextPrintPart`, the first after the last), with `notice` saying which
// part this is and which the next print holds, so Print is never a silent short print and never the tap that kills the tab. The measure
// is counted here, from what is prepared, before anything mounts; which part comes next is `usePrint`'s state, decided here.
import type { DocListPin, DocPin, DocsPageLocation, DocsTreeOk } from '../../../../shared/docs';
import type { PrintNode } from '../../lib/printAllow';
import type { DocLinkContextValue } from '../DocLink';
import { docLinkTarget } from '../docsLinks';
import { exportProvenance } from '../export/provenance';
import type { DocsVisit } from '../useDocsVisit';
import type { PrintPart } from './preparePrint';
import type { PrintSource } from './printSource';
import { leafPrintTree } from './printTree';
import { PRINT_HTML_LINE, PRINT_NOT_READY, PRINT_PDF_LINE, PRINT_PREPARING_LINE, printByPart, printNextPart } from './printWords';

/** One slot a part; `null` while the part is not prepared. */
export type Prepared = readonly (PrintPart | null)[];

/** The most elements a whole print mounts: 120 000 (D-9163). Measured on the browser leg: the 3.4 MiB fixture's whole print is 7 parts and
 *  367 866 elements, heap 425 MiB mounted and a resident peak of 5.5 to 6 GiB, which the 6 GiB test slice kills in most runs; the cost
 *  scales with the elements, about 54 000 a render gate (2 parts, about 110 000 elements, 140 MiB mounted, peak about 3.0 GiB; 4 parts,
 *  about 216 000, 258 MiB, about 4.1 GiB). So Print must never be the tap that kills the tab: at or below this a document prints every
 *  part in one print (PL3); above it, one part a print (`printByPart`). Kept by X2 P5.5 (D-9163's entry): printed one part a print, the
 *  same 3.4 MiB fixture's seven parts printed in turn at 1.3 to 1.7 s each with the browser's resident peak 2.4 GiB over all seven, so
 *  one part a print carries every document, and no ceiling the one-print measurements carry (3.8 GiB at 115 303, 4.1 GiB at about
 *  216 000) is worth its cost on a phone. */
export const PRINT_WHOLE_MAX_ELEMENTS = 120000;

export interface PrintPlan {
  readonly parts: readonly PrintPart[];
  /** The one line the view holds instead of a document, or `null`. */
  readonly line: string | null;
  /** Said at the top of the view and below the Print row when the document is too long to print at once (`parts` is then one part,
   *  `part`), else `null`. */
  readonly notice: string | null;
  /** Over the ceiling, the one part this print holds: `k` (0-based) of `n`; `null` when the print holds the whole document. */
  readonly part: { readonly k: number; readonly n: number } | null;
}

/** The elements (`el` nodes) of the trees among `parts`: the measure of a whole print's weight. Iterative; a plain part holds none. */
export function printElementCount(parts: readonly (PrintPart | null)[]): number {
  let n = 0;
  for (const part of parts) {
    if (part === null || part.kind !== 'tree') continue;
    const stack: PrintNode[] = [...part.tree.nodes];
    for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
      if (x.t !== 'el') continue;
      n += 1;
      for (const c of x.c) stack.push(c);
    }
  }
  return n;
}

/** How many parts the source prints as: a Markdown text one, a text its parts, the others none to wait for. */
export function printTotal(source: PrintSource): number {
  switch (source.kind) {
    case 'markdown': return 1;
    case 'markdown-parts': return source.parts.length;
    case 'text': return source.parts.length;
    case 'image': return 1;
    case 'download-to-print': return 0;
  }
}

/** Whether the source's trees come from the worker (and so wait for it); a text or an image leaf draws at once. */
export function fromWorker(source: PrintSource): boolean {
  return source.kind === 'markdown' || source.kind === 'markdown-parts';
}

/** Whether the source can be asked of the worker yet: a Markdown text once its frame is ready, parts once the cut is whole. */
export function prepStarted(source: PrintSource): boolean {
  return source.kind === 'markdown' ? source.ready : source.kind === 'markdown-parts' ? source.complete && source.parts.length > 0 : true;
}

/** What the worker is asked to prepare, and what its answer is kept under (review 4116, A2: `usePrint` reads this, so the gate is
 *  `prepStarted`'s alone): a Markdown text's text, the parts' array itself (a new cut is a new array, and starts again); `null`
 *  while there is nothing for the worker to prepare (no source, a source drawn at once, or one `prepStarted` holds back). */
export function prepKeyOf(source: PrintSource | null): string | readonly string[] | null {
  if (source === null || !fromWorker(source) || !prepStarted(source)) return null;
  return source.kind === 'markdown' ? source.text : source.kind === 'markdown-parts' ? source.parts : null;
}

/** The trees of a text or an image leaf, drawn at once; `null` for any other source. */
export function leafPrepared(source: PrintSource): readonly PrintPart[] | null {
  if (source.kind === 'image') return [{ kind: 'tree', tree: leafPrintTree({ kind: 'image', src: source.src, name: source.name }) }];
  if (source.kind !== 'text') return null;
  const n = source.parts.length;
  return source.parts.map((text, i) => ({
    kind: 'tree' as const, tree: leafPrintTree({ kind: 'text', text, name: source.name, part: n > 1 ? { k: i + 1, n } : null }),
  }));
}

/** Whether everything the source will give is prepared, so Print has nothing left to wait for. */
export function prepSettled(source: PrintSource, prepared: Prepared): boolean {
  if (!fromWorker(source)) return true;
  const n = printTotal(source);
  return prepStarted(source) && n > 0 && prepared.length >= n && prepared.slice(0, n).every((p) => p !== null);
}

/** The part Print is waiting for, 1-based, and how many there are: the first not prepared. */
export function printProgress(source: PrintSource, prepared: Prepared): { readonly k: number; readonly n: number } {
  const n = Math.max(1, printTotal(source));
  const done = prepared.findIndex((p) => p === null);
  const have = done === -1 ? prepared.length : done;
  return { k: Math.min(n, have + 1), n };
}

/** The view's inputs for what is published and prepared; `null` when nothing is published (no print view is mounted). `next`: over the
 *  ceiling, the part the last print said comes next (`nextPrintPart`), or `null` to start from the part on screen. */
export function printPlanFor(source: PrintSource | null, prepared: Prepared, next: number | null = null): PrintPlan | null {
  if (source === null) return null;
  if (source.kind === 'download-to-print') {
    return { parts: [], line: source.cls === 'pdf' ? PRINT_PDF_LINE : PRINT_HTML_LINE, notice: null, part: null };
  }
  const leaf = leafPrepared(source);
  if (leaf !== null) return withinCeiling(source, leaf, next);
  const texts = source.kind === 'markdown' ? [source.text] : source.kind === 'markdown-parts' ? source.parts : [];
  if (!texts.some((_, k) => (prepared[k] ?? null) !== null)) return { parts: [], line: PRINT_PREPARING_LINE, notice: null, part: null };
  return withinCeiling(source, texts.map((text, k): PrintPart => prepared[k] ?? { kind: 'plain', text, why: PRINT_NOT_READY }), next);
}

/** Every part, in one print, when the whole print is at most `PRINT_WHOLE_MAX_ELEMENTS` elements (PL3); above it ONE part a print (D-9163
 *  as X2 P5.5 amended it): `next`, the part the last print said comes next, or else the part on screen (`source.at`), with the
 *  sentence that says which and what the next print holds, decided here before anything mounts. A source with one part has no part to
 *  choose, so it is never held to the ceiling: one part, a one-part Markdown text or any part printed alone, is bounded by the render
 *  gate and the HTML cap its render ran under, not by this count (review 4301 A2). */
function withinCeiling(source: PrintSource, parts: readonly PrintPart[], next: number | null): PrintPlan {
  if ((source.kind === 'markdown-parts' || source.kind === 'text') && parts.length > 1 && printElementCount(parts) > PRINT_WHOLE_MAX_ELEMENTS) {
    const n = parts.length;
    const k = Math.min(Math.max(0, next ?? source.at), n - 1);
    return { parts: [parts[k] as PrintPart], line: null, notice: printByPart(k + 1, n), part: { k, n } };
  }
  return { parts, line: null, notice: null, part: null };
}

/** The part on screen of a source read in parts (0-based); 0 for any other. */
export function partOnScreen(source: PrintSource | null): number {
  return source !== null && (source.kind === 'markdown-parts' || source.kind === 'text') ? source.at : 0;
}

/** The parts a source prints as, as an identity: a new document, or a new cut of the same one, is a new array. `null` for a source
 *  that is not read in parts. */
export function partsOf(source: PrintSource | null): readonly string[] | null {
  return source !== null && (source.kind === 'markdown-parts' || source.kind === 'text') ? source.parts : null;
}

/** The part the print after `part` holds: the next one, the first after the last; `null` for a print that held the whole document. */
export function nextPrintPart(part: { readonly k: number; readonly n: number } | null): number | null {
  return part === null ? null : (part.k + 1) % part.n;
}

/** Over the ceiling, the part the next print holds, as the print before it left it: for one document's parts (`partsOf`) and one part
 *  on screen. `usePrint` holds it; every reading of it goes through `nextPartOf`. */
export interface PrintCursor {
  readonly parts: readonly string[];
  readonly at: number;
  readonly k: number;
}

/** The part the next print holds for `source` (0-based), or `null` to start from the part on screen: a cursor counts only for the very
 *  document and part on screen it was left for, so another document, a new cut, or the reader on another part starts again. */
export function nextPartOf(cursor: PrintCursor | null, source: PrintSource | null): number | null {
  const parts = partsOf(source);
  return cursor !== null && parts !== null && cursor.parts === parts && cursor.at === partOnScreen(source) ? cursor.k : null;
}

/** The cursor a print of one part (`part`, the view's) leaves for `source`: the next part; `null` after a print of the whole document.
 *  A print the reader cancelled moves it on too (the browser tells Docs of no difference); the sentence below the row says which part
 *  the next print holds, and turning to a part starts from it. */
export function cursorAfter(part: { readonly k: number; readonly n: number } | null, source: PrintSource | null): PrintCursor | null {
  const parts = partsOf(source);
  const k = nextPrintPart(part);
  return parts === null || k === null ? null : { parts, at: partOnScreen(source), k };
}

/** The sentence below the Print row: over the ceiling, which part the next print holds; else `null`. */
export function printRowNote(plan: PrintPlan | null): string | null {
  return plan?.part == null ? null : printNextPart(plan.part.k + 1, plan.part.n);
}

/** Whether Print has what its press asked the frame for (X2 P5.5): no run asked (`asked` null: no figure can come, or the source has
 *  no frame), or the source's figures speak of that very run and it is settled. A `settled` left from an earlier run never counts. */
export function figuresSettled(source: PrintSource | null, asked: number | null): boolean {
  if (asked === null || source === null || source.kind !== 'markdown' || source.figures === undefined) return true;
  return source.figures.run === asked && source.figures.settled;
}

/** The figures a print view draws as pictures (X2 P5.5): each Mermaid figure of the trees (`figure.mermaid-figure`, in document order)
 *  mapped to the `blob:` picture the frame's run gave its index. Only for a Markdown text the frame shows whole (one part, a tree),
 *  and only when the run's count is the tree's figure count, so a picture can never print in another figure's place; any other
 *  figure prints as its source, under its note. */
export function figurePicturesOf(parts: readonly PrintPart[], source: PrintSource | null): ReadonlyMap<PrintNode, string> {
  const out = new Map<PrintNode, string>();
  if (source === null || source.kind !== 'markdown' || source.figures === undefined || parts.length !== 1) return out;
  const part = parts[0] as PrintPart;
  if (part.kind !== 'tree') return out;
  const figures: PrintNode[] = [];
  const stack: PrintNode[] = [...part.tree.nodes].reverse();
  for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
    if (n.t !== 'el') continue;
    if (n.n === 'figure' && n.a.className?.includes('mermaid-figure') === true) { figures.push(n); continue; }
    for (let i = n.c.length - 1; i >= 0; i -= 1) stack.push(n.c[i] as PrintNode);
  }
  const { pictures, n } = source.figures;
  if (n === null || n !== figures.length) return out;
  figures.forEach((f, k) => {
    const url = pictures.get(k);
    if (url !== undefined && url.startsWith('blob:')) out.set(f, url);
  });
  return out;
}

/** Whether a prepared part is a part that was let go at its wait (`preparePartsPrint`): it printed as plain text under
 *  `PRINT_NOT_READY`, and the next press asks the worker for it again. */
export function isNotReady(part: PrintPart | null | undefined): boolean {
  return part !== null && part !== undefined && part.kind === 'plain' && part.why === PRINT_NOT_READY;
}

/** The pin the page opened: the range read's for a document read by range (a stat-pinned draft's carries its snapshot digest), else
 *  the file slot's, else `listed`, the listing's pin (`pinFor`'s; a raster leaf has no file slot). `null`: nothing opened, or a draft
 *  with no fingerprint (its bytes were not read). */
export function openedPinOf(visit: Pick<DocsVisit, 'file' | 'rangeOpened'>, listed: DocListPin | null): DocPin | null {
  if (visit.rangeOpened !== null) return visit.rangeOpened.pin;
  if (visit.file.s === 'ok') return visit.file.pin;
  return listed === null || (listed.kind === 'draft' && listed.fp === null) ? null : listed;
}

/** The drafts banner Print draws at the top: `exportProvenance`'s for the pin the page opened, by Export's own decision, so a
 *  printed draft is never mistaken for a committed doc. `null`: a committed doc, or a page that opened nothing. */
export function bannerFor(i: {
  readonly page: DocsPageLocation | null; readonly tree: DocsTreeOk | null; readonly listed: DocListPin | null;
  readonly visit: Pick<DocsVisit, 'file' | 'rangeOpened'>;
}): string | null {
  const { page, tree, visit } = i;
  if (page === null || tree === null || page.kind !== 'path') return null;
  const pin = openedPinOf(visit, i.listed);
  if (pin === null) return null;
  const readAt = visit.rangeOpened?.readAt ?? (visit.file.s === 'ok' ? visit.file.receivedAt : 0);
  const show = visit.file.s === 'ok' ? visit.file.answer.show : null;
  return exportProvenance({ tree, page, pin, show, exportedAt: readAt, readAt, plainView: false }).banner;
}

/** What a printed link adds after its words: a doc link's in-app target (`docLinkTarget`'s decision) as an absolute address on
 *  `origin`, and nothing for any other link (an external one, a repo file, a refused one). `link` null: no page, so none. */
export function printLinkTarget(link: DocLinkContextValue | null, origin: string): (raw: string) => string | null {
  return (raw) => {
    if (link === null) return null;
    const t = docLinkTarget(link, raw);
    return t.kind === 'in-app' ? origin + t.href + (t.fragment === null ? '' : '#' + t.fragment) : null;
  };
}

/** The URLs the trees' images print from: the frame's own for a ref it loaded, else what `loaded` answers (the page's registry of
 *  images it already loaded, `printImages.ts`), else none: a ref in neither is not here, and prints its alt text. Never the ref
 *  itself, so a document cannot make the print load a URL it chose. */
export function imagesFor(
  refs: readonly string[], frame: Readonly<Record<string, string>> | undefined, loaded: (ref: string) => string | null,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const ref of refs) {
    if (frame !== undefined && Object.hasOwn(frame, ref)) { out.set(ref, frame[ref] as string); continue; }
    const url = loaded(ref);
    if (url !== null) out.set(ref, url);
  }
  return out;
}

/** Every distinct `imgRef` a part's tree holds, in document order. Iterative. */
export function imgRefsOf(parts: readonly PrintPart[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (part.kind !== 'tree') continue;
    const stack: PrintNode[] = [...part.tree.nodes].reverse();
    for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
      if (n.t !== 'el') continue;
      const ref = n.a.imgRef;
      if (ref !== undefined && !seen.has(ref)) { seen.add(ref); out.push(ref); }
      for (let i = n.c.length - 1; i >= 0; i -= 1) stack.push(n.c[i] as PrintNode);
    }
  }
  return out;
}
