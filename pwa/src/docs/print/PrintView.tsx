// The print view (X2 P6.1 Step 1; X2 spec section 4.6, "How" and "The threat: document markup in the console"). Ring L4: a React
// component, built the way Export builds its file, "as React, never as strings" (`export/buildExport.tsx`): every value from a
// document enters as a prop or a child, so it is escaped, and no string is ever parsed as HTML here. Nothing in this folder uses
// React's raw-HTML prop (`docs-print.test.tsx` scans every file here for it by name).
//
// The tree it draws is a `PrintTree` the worker's allow-list already made (`lib/printAllow.ts`: the element names, the attributes
// and the classes it keeps are closed lists), and this view only ever creates an element whose tag name is in `PRINT_ELEMENTS`
// and gives it the props `PrintAttrs` has a slot for: `className` joined, `id`, `data-line`, `open`, `colSpan`, `rowSpan`,
// `align` (the attribute, never `style`: this view sets no `style` at all), `alt`, `title`, `start`, and `href` only when the
// tree kept one, which is an in-document fragment. What the tree could not keep, this view decides here:
//   - an `img` takes `src` only from `images`, the URLs the page already loaded, keyed by the tree's `imgRef`; with none it
//     prints its alt text in brackets, as text;
//   - an `a` that carries a `target` (a link the tree did not keep as a link) prints its text, and then ` (<url>)` as text when
//     `linkTarget(target)` answers one: a doc link's address, or nothing for a link the console does not print;
//   - a task item's box is the text the library wrote for it (`span.task-check`, X2 P5.5: print mode writes no `input`);
//   - a Mermaid figure (`figure.mermaid-figure`) prints as the picture `figures` holds for it, a `blob:` URL of the bytes the console
//     re-encoded (X2 P5.5, stage 2), in place of its `pre.mermaid` source; with none it prints its source and the note
//     "This figure is shown as its source." under it.
// The view draws, in order: the drafts banner when one is given (a `p.docs-print-banner`, from `export/provenance.ts#exportProvenance`,
// so a printed draft is never mistaken for a committed doc), then each part: a `tree` part node by node, a `plain` part as its
// `why` in `p.docs-print-note` and its text in one `pre`. A part after the first is in a `div.docs-print-part`, which the print
// stylesheet starts on a new page. When `line` is set (Ctrl+P before the tree is ready, or a PDF or an HTML page, which print from
// their file) the view holds that one line in a `p` and nothing else. Keys are positions.
//
// The library's print stylesheet (X2 P5.5, spec 4.6 row PR11): print mode writes every tree under one root, `div.docreader-print`,
// and the library ships its print sheet with every rule scoped under that class (`assets/print.css`: the light palette, 11 pt
// text, figures, code and table rows kept whole, the strip's separators muted). The view draws it as one `style` element BESIDE
// `div.docs-print-view`, so it lives in the print root only (`printMount.ts`) and goes when the view goes; its text is a React
// child of `style`, a CSS text the bundle carries (`printSheet.ts`, its one home), never anything from a document.
import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { PRINT_SHEET } from './printSheet';
import type { PrintAttrs, PrintNode } from '../../lib/printAllow';
import type { PrintPart } from './preparePrint';
import { PRINT_FIGURE_SOURCE_NOTE } from './printWords';

export interface PrintViewProps {
  readonly parts: readonly PrintPart[];
  /** The drafts banner (`exportProvenance`'s `banner`), or `null` for a committed doc. */
  readonly banner: string | null;
  /** The URLs the page already loaded, by the `imgRef` a render image carries. */
  readonly images: ReadonlyMap<string, string>;
  /** The text a link's raw target prints after the link's text: its address, or `null` for a link that prints no address. */
  readonly linkTarget: (raw: string) => string | null;
  /** The one line the view holds instead of the document, or `null`. */
  readonly line: string | null;
  /** Said at the top of the view, after the banner, when the document is too long to print whole and `parts` is the part on screen
   *  (`printPlan.ts`, the whole-print ceiling); absent or `null`: nothing to say. */
  readonly notice?: string | null;
  /** The Mermaid figures that print as pictures (X2 P5.5, `printPlan.ts#figurePicturesOf`): each figure node of the trees to the
   *  `blob:` URL of the picture the console re-encoded; a figure not in it prints its source under `PRINT_FIGURE_SOURCE_NOTE`. */
  readonly figures?: ReadonlyMap<PrintNode, string>;
}

interface Env {
  readonly images: ReadonlyMap<string, string>;
  readonly linkTarget: (raw: string) => string | null;
  readonly figures: ReadonlyMap<PrintNode, string>;
}

const NO_FIGURES: ReadonlyMap<PrintNode, string> = new Map();

/** The text of some nodes, iteratively. */
function textOfNodes(nodes: readonly PrintNode[]): string {
  let out = '';
  const stack: PrintNode[] = [...nodes].reverse();
  for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
    if (n.t === 'text') { out += n.v; continue; }
    for (let i = n.c.length - 1; i >= 0; i -= 1) stack.push(n.c[i] as PrintNode);
  }
  return out;
}

/** A Mermaid figure (`figure.mermaid-figure`, print mode's figure as its source): drawn as its picture, its `pre.mermaid` source
 *  replaced by one `img` of the `blob:` URL (and its caption kept), or else as its source with the note under it. */
function FigureView({ node, env }: { readonly node: Extract<PrintNode, { t: 'el' }>; readonly env: Env }): ReactElement {
  const url = env.figures.get(node);
  if (url === undefined || !url.startsWith('blob:')) {
    return createElement('figure', propsOf(node.a), ...childrenOf(node.c, env),
      createElement('p', { key: 'note', className: 'docs-print-figure-note' }, PRINT_FIGURE_SOURCE_NOTE));
  }
  // Its text alternative: the figure's caption, or "Figure" when it has none.
  const caption = node.c.find((c): c is Extract<PrintNode, { t: 'el' }> => c.t === 'el' && c.n === 'figcaption');
  const alt = caption === undefined ? 'Figure' : textOfNodes(caption.c).trim() || 'Figure';
  const kids = node.c.map((c, i) => (c.t === 'el' && c.n === 'pre' && c.a.className?.includes('mermaid') === true
    ? createElement('img', { key: i, src: url, alt })
    : createElement(PrintNodeView, { key: i, node: c, env })));
  return createElement('figure', propsOf(node.a), ...kids);
}

/** The element's props from what the allow-list kept (see the header). No `style`, no handler, ever. */
function propsOf(a: PrintAttrs): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  if (a.id !== undefined) p['id'] = a.id;
  if (a.className !== undefined && a.className.length > 0) p['className'] = a.className.join(' ');
  if (a.dataLine !== undefined) p['data-line'] = a.dataLine;
  if (a.open === true) p['open'] = true;
  if (a.colSpan !== undefined) p['colSpan'] = a.colSpan;
  if (a.rowSpan !== undefined) p['rowSpan'] = a.rowSpan;
  if (a.align !== undefined) p['align'] = a.align;
  if (a.alt !== undefined) p['alt'] = a.alt;
  if (a.title !== undefined) p['title'] = a.title;
  if (a.start !== undefined) p['start'] = a.start;
  if (a.href !== undefined) p['href'] = a.href;
  return p;
}

/** The elements that take no children. */
const VOID: ReadonlySet<string> = new Set(['br', 'hr', 'img']);

/** One node of a print tree, drawn as its own component so React walks a deep tree iteratively. */
function PrintNodeView({ node, env }: { readonly node: PrintNode; readonly env: Env }): ReactElement | string {
  if (node.t === 'text') return node.v;
  const { n, a } = node;
  if (n === 'figure' && a.className?.includes('mermaid-figure') === true) return createElement(FigureView, { node, env });
  if (n === 'img') {
    const url = a.imgRef === undefined ? undefined : env.images.get(a.imgRef);
    if (url === undefined) return createElement(Fragment, null, `[${a.alt !== undefined && a.alt !== '' ? a.alt : 'image'}]`);
    return createElement('img', { ...propsOf(a), src: url });
  }
  const kids = VOID.has(n) ? [] : childrenOf(node.c, env);
  const el = createElement(n, propsOf(a), ...kids);
  if (n === 'a' && a.target !== undefined) {
    const to = env.linkTarget(a.target);
    if (to !== null) return createElement(Fragment, null, el, ` (${to})`);
  }
  return el;
}

function childrenOf(nodes: readonly PrintNode[], env: Env): ReactNode[] {
  return nodes.map((c, i) => createElement(PrintNodeView, { key: i, node: c, env }));
}

function PartView({ part, env }: { readonly part: PrintPart; readonly env: Env }): ReactElement {
  if (part.kind === 'plain') {
    return createElement(Fragment, null,
      createElement('p', { className: 'docs-print-note' }, part.why),
      createElement('pre', null, part.text));
  }
  return createElement(Fragment, null, ...childrenOf(part.tree.nodes, env));
}

/** The print view (see the header). */
export function PrintView(p: PrintViewProps): ReactElement {
  if (p.line !== null) return <div className="docs-print-view"><p className="docs-print-line">{p.line}</p></div>;
  const env: Env = { images: p.images, linkTarget: p.linkTarget, figures: p.figures ?? NO_FIGURES };
  return (
    <>
      <style>{PRINT_SHEET}</style>
      <div className="docs-print-view">
        {p.banner === null ? null : <p className="docs-print-banner">{p.banner}</p>}
        {p.notice == null ? null : <p className="docs-print-notice">{p.notice}</p>}
        {p.parts.map((part, k) => (
          <div key={k} className={k === 0 ? undefined : 'docs-print-part'}>
            <PartView part={part} env={env} />
          </div>
        ))}
      </div>
    </>
  );
}
