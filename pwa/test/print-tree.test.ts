// The print allow-list and the leaf print trees (X2 P6.1 Step 1; spec 4.6, "The print allow-list"), and print mode (X2 P5.5; spec
// 4.6 rows PR3 to PR8 and PR13 to PR15, and section 6, "Print mode's strip and plan marks"). `printAllow` keeps a hast tree's
// elements and attributes by name and answers plain data; the render cases go through the render job itself, asked for its print
// tree (`answerRenderJob` with `print: true`: the library's print mode with the reader's words and `rules` on, parsed by
// `parseRendered` and passed through the allow-list in the worker), and the class and element lists are held equal to the print
// mode's own vocabulary as the library ships it (`conformance/print/vocabulary.json`), with print mode's output over the
// library's corpus and print fixtures held inside them. Mutation rows M11.46, M11.59, M11.61, M11.62 and M11.74 each name a case here.
import { render } from '@synapsium-labs/pinax-lib/render';
import type { Element, ElementContent, Root } from 'hast';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { leafPrintTree, printOffer } from '../src/docs/print/printTree';
import { PRINT_CLASSES, PRINT_ELEMENTS, PRINT_ID_PREFIX, printAllow, type PrintNode, type PrintTree } from '../src/lib/printAllow';
import { answerRenderJob, type ReaderRenderReply } from '../src/lib/readerRenderJob';
import { printReaderVocabulary } from '../src/lib/readerVocabulary';
import { parseRendered } from '../src/lib/renderTree';

const LIBRARY = path.join(import.meta.dirname, '..', 'node_modules', '@synapsium-labs', 'pinax-lib');
const PRINT_FIXTURES = path.join(LIBRARY, 'conformance', 'print');

/** The library's print-mode vocabulary, as it ships it for a host's allow-list. */
const VOCABULARY = JSON.parse(readFileSync(path.join(PRINT_FIXTURES, 'vocabulary.json'), 'utf8')) as {
  readonly elements: readonly string[]; readonly classes: readonly string[]; readonly families: readonly string[];
};

/** The print tree the render job answers for a Markdown source (its print job: print mode, the reader's words, `rules` on). */
function printOf(md: string): PrintTree {
  let reply: ReaderRenderReply | null = null;
  answerRenderJob({ id: 1, kind: 'render', src: md, print: true }, (r) => { reply = r; });
  const out = (reply as ReaderRenderReply | null)?.outcome;
  if (out?.kind !== 'rendered' || out.printTree === undefined) throw new Error(`fixture: ${JSON.stringify(out)}`);
  return out.printTree;
}

/** One of the library's own print fixtures (`conformance/print/<name>.md`), as the render job prints it. */
const fixture = (name: string): PrintTree => printOf(readFileSync(path.join(PRINT_FIXTURES, `${name}.md`), 'utf8'));

/** Every kept node, in document order (iterative: a tree can be deep). */
function all(t: PrintTree): PrintNode[] {
  const out: PrintNode[] = [];
  const stack: PrintNode[] = [...t.nodes].reverse();
  for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
    out.push(n);
    if (n.t === 'el') for (let i = n.c.length - 1; i >= 0; i--) stack.push(n.c[i] as PrintNode);
  }
  return out;
}

type El = Extract<PrintNode, { t: 'el' }>;
const els = (t: PrintTree, n?: string): El[] => all(t).filter((x): x is El => x.t === 'el' && (n === undefined || x.n === n));
const textOf = (t: PrintTree): string => all(t).map((x) => (x.t === 'text' ? x.v : '')).join('');

const h = (tagName: string, properties: Element['properties'], ...children: ElementContent[]): Element =>
  ({ type: 'element', tagName, properties, children });
const tx = (value: string): ElementContent => ({ type: 'text', value });
const root = (...children: Root['children']): Root => ({ type: 'root', children });

/** Every Markdown source the library's print vocabulary is taken over: its conformance corpus and its print fixtures. */
function vocabularySources(): string[] {
  const out: string[] = [];
  for (const dir of ['corpus', 'print']) {
    const base = path.join(LIBRARY, 'conformance', dir);
    for (const f of readdirSync(base, { recursive: true, encoding: 'utf8' })) if (f.endsWith('.md')) out.push(path.join(base, f));
  }
  return out;
}

/** The element names and the class names of print mode's raw output (before the allow-list) over `sources`, rules on, highlight
 *  as the render job runs it (on) and off, through the hast parser the render job uses. */
function printModeNames(sources: readonly string[]): { elements: Set<string>; classes: Set<string> } {
  const elements = new Set<string>();
  const classes = new Set<string>();
  for (const f of sources) {
    for (const highlight of [true, false]) {
      const r = render(readFileSync(f, 'utf8'), { highlight, print: true, reader: printReaderVocabulary() });
      if (r.outcome !== 'rendered') continue;
      const stack: unknown[] = [parseRendered(r.html)];
      for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
        const node = n as { type: string; tagName?: string; properties?: { className?: unknown }; children?: unknown[] };
        if (node.type === 'element' && node.tagName !== undefined) elements.add(node.tagName);
        if (node.type === 'element' && Array.isArray(node.properties?.className)) for (const c of node.properties.className) classes.add(String(c));
        if (node.children) stack.push(...node.children);
      }
    }
  }
  return { elements, classes };
}

describe('print tree', () => {
  it('print tree: the allow-list drops style, handlers and foreign URLs', () => {
    const t = printAllow(root(
      h('p', { style: 'color:red', onClick: 'alert(1)', onclick: 'alert(2)', dataLine: '3-4', xmlns: 'http://x' }, tx('plain '),
        h('a', { href: 'https://other.example/x', onMouseOver: 'x()' }, tx('away')),
        tx(' '),
        h('a', { href: '#top' }, tx('here')),
        tx(' '),
        h('img', { src: 'https://other.example/p.png', srcSet: 'a.png 1x', alt: 'pic' }),
        tx(' '),
        h('svg', { xmlns: 'http://www.w3.org/2000/svg', onLoad: 'x()' }, h('rect', { style: 'fill:red' }), h('text', {}, tx('in svg'))),
      ),
    ));
    const p = els(t, 'p')[0] as El;
    expect(p.a).toEqual({ dataLine: '3-4' });
    const links = els(t, 'a');
    expect(links[0]?.a).toEqual({ target: 'https://other.example/x' });
    expect(links[0]?.a.href).toBeUndefined();
    expect(links[1]?.a).toEqual({ href: '#docs-print-top' });
    const img = els(t, 'img')[0] as El;
    expect(img.a).toEqual({ alt: 'pic', imgRef: 'https://other.example/p.png' });
    expect(els(t, 'svg')).toEqual([]);
    expect(els(t, 'rect')).toEqual([]);
    expect(textOf(t)).toBe('plain away here  in svg');
    const json = JSON.stringify(t);
    for (const bad of ['style', 'onclick', 'onClick', 'onMouseOver', 'onLoad', 'srcSet', 'srcset', 'xmlns', 'src"']) expect(json).not.toContain(bad);
  });

  it('print tree: details open, sup, sub, kbd and comment anchors are elements', () => {
    const t = printOf([
      '<details>', '<summary>More</summary>', '', 'Inside text', '', '</details>', '',
      'x<sup>2</sup> and H<sub>2</sub>O, press <kbd>Ctrl</kbd>.', '',
      '<!-- id:top -->', '', 'After the anchor.', '',
    ].join('\n'));
    const det = els(t, 'details');
    expect(det).toHaveLength(1);
    expect((det[0] as El).a.open).toBe(true);
    expect(els(t, 'summary')).toHaveLength(1);
    expect(textOf({ nodes: (els(t, 'summary')[0] as El).c })).toBe('More');
    expect(els(t, 'sup').map((e) => textOf({ nodes: e.c }))).toEqual(['2']);
    expect(els(t, 'sub').map((e) => textOf({ nodes: e.c }))).toEqual(['2']);
    expect(els(t, 'kbd').map((e) => textOf({ nodes: e.c }))).toEqual(['Ctrl']);
    const anchor = els(t, 'span').find((e) => e.a.className?.includes('doc-anchor'));
    expect(anchor?.a.id).toBe('docs-print-top');
  });

  it('print tree: every id is prefixed and in-doc links follow', () => {
    const t = printOf(['## Location', '', '<!-- id:top -->', '', 'Back to [the top](#top) and [here](#location).', ''].join('\n'));
    expect(PRINT_ID_PREFIX).toBe('docs-print-');
    const heading = els(t, 'h2')[0] as El;
    expect(heading.a.id).toBe('docs-print-location');
    expect(els(t, 'span').find((e) => e.a.className?.includes('doc-anchor'))?.a.id).toBe('docs-print-top');
    expect(els(t, 'a').map((e) => e.a.href)).toEqual(['#docs-print-top', '#docs-print-location']);
    // Every id in the tree carries the prefix; none lands bare.
    const ids = els(t).flatMap((e) => (e.a.id === undefined ? [] : [e.a.id]));
    expect(ids.length).toBeGreaterThanOrEqual(2);
    for (const id of ids) expect(id.startsWith('docs-print-')).toBe(true);
    // A caller's own prefix replaces the default, links and ids alike.
    const own = printAllow(root(h('h2', { id: 'a' }, tx('A')), h('p', {}, h('a', { href: '#a' }, tx('x')))), { idPrefix: 'p1-' });
    expect(els(own, 'h2')[0]?.a.id).toBe('p1-a');
    expect(els(own, 'a')[0]?.a.href).toBe('#p1-a');
  });

  it('print tree: a class outside the library\'s vocabulary is dropped', () => {
    const t = printAllow(root(
      h('div', { className: ['gh-alert', 'console-sidebar', 'gh-note', 'doc-anchor-x'] }, tx('x')),
      h('p', { className: ['evil'] }, tx('y')),
      h('p', { class: 'gh-tip bad' }, tx('z')),
      h('span', { className: ['task-check', 'bad'] }, tx('☐')),
    ));
    expect(els(t, 'div')[0]?.a.className).toEqual(['gh-alert', 'gh-note']);
    expect(els(t, 'p')[0]?.a.className).toBeUndefined();
    expect('className' in (els(t, 'p')[0] as El).a).toBe(false);
    expect(els(t, 'p')[1]?.a.className).toEqual(['gh-tip']);
    expect(els(t, 'span')[0]?.a.className).toEqual(['task-check']);
    // The two open class families the library names (highlight.js tokens, a fence's language) are not admitted: no stylesheet
    // of the print view reads them, and a `language-` class is named by the document (X2 P5.5, the allow-list stays closed).
    expect(VOCABULARY.families).toEqual(['hljs-', 'language-']);
    const fam = printAllow(root(h('code', { className: ['hljs-keyword', 'language-ts', 'language-docs-print-root', 'hljs'] }, tx('x'))));
    expect(els(fam, 'code')[0]?.a.className).toEqual(['hljs']);
  });

  it('print tree: the class vocabulary equals the classes the library\'s print-mode conformance output emits (rules on)', () => {
    // The library's own statement of print mode's classes, `rules` on (X2 P5.5: re-taken from it, and no further).
    expect([...PRINT_CLASSES].sort()).toEqual([...VOCABULARY.classes].sort());
    expect(Object.isFrozen(PRINT_CLASSES)).toBe(true);
    expect(new Set(PRINT_CLASSES).size).toBe(PRINT_CLASSES.length);
    // And print mode's own output over the corpus and the print fixtures, with ccrc's words, stays inside it (a family's class
    // aside, which the allow-list drops), and reaches the strip's and the plan marks' classes (spec 6).
    const sources = vocabularySources();
    expect(sources.length).toBeGreaterThan(40);
    const { classes } = printModeNames(sources);
    const outside = [...classes].filter((c) => !PRINT_CLASSES.includes(c as never) && !VOCABULARY.families.some((p) => c.startsWith(p)));
    expect(outside).toEqual([]);
    for (const c of ['docreader-print', 'review-strip', 'rs-wait', 'rs-label', 'rs-facts', 'fact', 'cnt', 'sep', 'task-id', 'tmeta', 'step-no', 'who', 'attn', 'yours']) {
      expect(classes.has(c)).toBe(true);
    }
  });

  it('print tree: the element list equals the elements the library\'s print-mode conformance output emits (rules on)', () => {
    expect([...PRINT_ELEMENTS].sort()).toEqual([...VOCABULARY.elements].sort());
    expect(Object.isFrozen(PRINT_ELEMENTS)).toBe(true);
    expect(new Set(PRINT_ELEMENTS).size).toBe(PRINT_ELEMENTS.length);
    const { elements } = printModeNames(vocabularySources());
    expect([...elements].sort()).toEqual([...PRINT_ELEMENTS].sort());
    // A task list's box prints as the text of its box (`span.task-check`), never as an input; an input of any kind is dropped.
    const t = printOf('- [x] done\n- [ ] open\n');
    expect(els(t, 'input')).toEqual([]);
    expect(els(t, 'span').filter((e) => e.a.className?.includes('task-check')).map((e) => textOf({ nodes: e.c }))).toEqual(['☑', '☐']);
    const odd = printAllow(root(h('p', {}, h('input', { type: 'text', value: 'x' }), h('input', { type: 'checkbox', checked: true }), tx('kept'))));
    expect(els(odd, 'input')).toEqual([]);
    expect(textOf(odd)).toBe('kept');
  });

  it('print tree: a table cell\'s alignment survives as align, its style does not', () => {
    const t = printOf('| a | b | c |\n|:--|:-:|--:|\n| 1 | 2 | 3 |\n');
    const heads = els(t, 'th');
    expect(heads.map((e) => e.a.align)).toEqual(['left', 'center', 'right']);
    expect(JSON.stringify(t)).not.toContain('style');
    const hand = printAllow(root(
      h('td', { style: 'text-align:center' }, tx('a')),
      h('td', { style: ' text-align : right ; ' }, tx('b')),
      h('td', { style: 'text-align:center;color:red' }, tx('c')),
      h('td', { style: 'text-align:justify' }, tx('d')),
      h('td', { align: 'RIGHT', style: 'text-align:left' }, tx('e')),
      h('td', { colSpan: 2, rowSpan: '3' }, tx('f')),
      h('td', { colSpan: 0, rowSpan: 1001 }, tx('g')),
      h('td', { colspan: 'x', rowspan: -1 }, tx('h')),
    ));
    expect(els(hand, 'td').map((e) => e.a)).toEqual([
      { align: 'center' }, { align: 'right' }, {}, {}, { align: 'right' }, { colSpan: 2, rowSpan: 3 }, {}, {},
    ]);
  });

  it('print tree: an ordered list keeps its start', () => {
    // Print mode writes no `start` (the library's print mode writes class, id, data-line, open, colspan, rowspan, align, alt, title
    // and href only), where the screen render does; the allow-list restores it from the source line the list's `data-line` names
    // (D-9186), so a list numbered from 3, and one that resumes after a code block, print as the document numbers them.
    const raw = render('3. three\n4. four\n', { highlight: false, print: true });
    expect(raw.outcome === 'rendered' ? raw.html : '').not.toContain('start=');
    const screen = render('3. three\n4. four\n', { highlight: false });
    expect(screen.outcome === 'rendered' ? screen.html : '').toContain('<ol start="3"');
    const t = printOf('3. three\n4. four\n\n- bullet\n');
    expect(els(t, 'ol')[0]?.a.start).toBe(3);
    expect(els(t, 'ul')[0]?.a.start).toBeUndefined();
    const resumed = printOf('1. first\n\n```\ncode\n```\n\n2. second\n3. third\n\npara\n\n> 7) quoted\n\npara\n\n  12. indented\n\npara\n\n1. one\n\npara\n\n0. zero\n');
    expect(els(resumed, 'ol').map((e) => e.a.start)).toEqual([undefined, 2, 7, 12, undefined, 0]);
    // The CRLF form reads the same; a list on its parent's marker line states nothing this reads, and prints from 1 (recorded).
    expect(els(printOf('a\r\n\r\n4. four\r\n'), 'ol').map((e) => e.a.start)).toEqual([4]);
    expect(els(printOf('- 3. nested\n'), 'ol').map((e) => e.a.start)).toEqual([undefined]);
    // Without the source (a hand-built tree, a leaf) nothing is read: only a `start` the tree carries is kept.
    expect(els(printAllow(root(h('ol', { dataLine: '1-1' }))), 'ol')[0]?.a.start).toBeUndefined();
    expect(els(printAllow(root(h('ol', { dataLine: '9-9' })), { source: '5. x\n' }), 'ol')[0]?.a.start).toBeUndefined();
    const hand = printAllow(root(
      h('ol', { start: '0' }), h('ol', { start: -2 }), h('ol', { start: 'x' }), h('ol', { start: 5 }), h('ul', { start: 9 }),
    ));
    expect(els(hand).map((e) => e.a.start)).toEqual([0, undefined, undefined, 5, undefined]);
  });

  it('print tree: an img keeps its ref, never its src', () => {
    const t = printOf('![the alt](pic.png "the title") and ![d](data:image/png;base64,AAAA)\n');
    const imgs = els(t, 'img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0]?.a).toMatchObject({ alt: 'the alt', title: 'the title', imgRef: 'pic.png' });
    for (const i of imgs) expect('src' in i.a).toBe(false);
    expect(JSON.stringify(t)).not.toContain('"src"');
    // A src on any other element is not a ref.
    const other = printAllow(root(h('div', { src: 'x.png' }), h('a', { src: 'y.png', href: '#z' })));
    expect(JSON.stringify(other)).not.toContain('png');
  });

  it('print tree: script and style subtrees print nothing', () => {
    const t = printAllow(root(
      h('p', {}, tx('keep '), h('script', {}, tx('steal()')), h('style', {}, tx('p{}')), tx('this')),
      h('template', {}, h('p', {}, tx('tpl'))), h('noscript', {}, tx('ns')), h('iframe', {}, tx('fr')),
      h('object', {}, tx('ob')), h('embed', {}), h('font', {}, tx(' and font text')), h('del', {}, tx(' struck')),
      { type: 'comment', value: 'gone' }, { type: 'doctype' },
    ));
    expect(textOf(t)).toBe('keep this and font text struck');
    expect(els(t).map((e) => e.n)).toEqual(['p']);
  });

  it('print tree: printAllow never throws on a malformed tree', () => {
    const bad = (x: unknown): PrintTree => printAllow(x as Root);
    expect(bad(null).nodes).toEqual([]);
    expect(bad(undefined).nodes).toEqual([]);
    expect(bad(7).nodes).toEqual([]);
    expect(bad({}).nodes).toEqual([]);
    expect(bad({ type: 'root' }).nodes).toEqual([]);
    expect(bad({ type: 'root', children: 'x' }).nodes).toEqual([]);
    expect(bad({ type: 'root', children: [null, 3, 'x', [], { type: 'text' }, { type: 'text', value: 4 }, { type: 'element' }, { type: 'element', tagName: 7 }] }).nodes).toEqual([]);
    // Properties of the wrong types, or none at all.
    const wrong = bad(root(
      h('p', null as never, tx('a')),
      h('p', { id: 3, className: 7, dataLine: 5, alt: {}, title: [], href: 4, src: 1, colSpan: {}, start: null, align: 9, style: 3 } as never, tx('b')),
      h('a', { href: '#' }, tx('c')),
      h('a', { href: '' }, tx('d')),
      { type: 'element', tagName: 'div', children: [{ type: 'element', tagName: 'p' }] } as never,
      { type: 'element', tagName: 'p', properties: 'x', children: null } as never,
    ));
    expect(els(wrong, 'a').map((e) => e.a)).toEqual([{ target: '#' }, { target: '' }]);
    expect(els(wrong, 'p').slice(0, 2).map((e) => e.a)).toEqual([{}, {}]);
    // A cycle and a throwing getter do not loop or throw.
    const loop = h('div', {});
    loop.children = [loop, tx('x')];
    expect(textOf(bad(root(loop)))).toBe('x');
    const trap = { type: 'element', tagName: 'p', get children(): never { throw new Error('boom'); }, get properties(): never { throw new Error('boom'); } };
    expect(() => bad(root(trap as never))).not.toThrow();
    // 5 000 levels of nesting: the walk is iterative.
    let deep: Element = h('p', {}, tx('bottom'));
    for (let i = 0; i < 5000; i++) deep = h('div', {}, deep);
    const t = bad(root(deep));
    let depth = 0;
    for (let n: PrintNode | undefined = t.nodes[0]; n !== undefined && n.t === 'el'; n = n.c[0]) depth++;
    expect(depth).toBe(5001);
    expect(textOf(t)).toBe('bottom');
  });
});

/** The kept elements of `t` that carry the class `c` (and are named `n`, when given). */
const withClass = (t: PrintTree, c: string, n?: string): El[] => els(t, n).filter((e) => e.a.className?.includes(c) === true);
/** The kept children elements of `e` that carry the class `c`. */
const kids = (e: El, c?: string, n?: string): El[] =>
  e.c.filter((x): x is El => x.t === 'el' && (n === undefined || x.n === n) && (c === undefined || x.a.className?.includes(c) === true));
/** Text of one element, white space as one space. */
const said = (e: El): string => textOf({ nodes: e.c }).replace(/\s+/g, ' ').trim();

describe('print mode (X2 P5.5): the blocks the reader builds on screen print statically, through the same allow-list', () => {
  it('print mode: facts, byline and reading time, the eyebrow, In short and Where things stand boxes, section numbers, status labels, the review strip\'s counts, rule paragraphs with their heads and pills and the rules index print', () => {
    // Every print tree of print mode is one root, `div.docreader-print`, the scope of the library's print stylesheet.
    const title = fixture('title');
    expect(title.nodes.filter((n) => n.t === 'el').map((n) => (n as El).a.className)).toEqual([['docreader-print']]);
    // PR3: the facts panel from the front matter, open.
    const facts = withClass(title, 'doc-facts', 'details');
    expect(facts).toHaveLength(1);
    expect((facts[0] as El).a.open).toBe(true);
    expect(withClass(title, 'facts-body', 'div')).toHaveLength(1);
    // PR4: the byline, with its reading time.
    const byline = withClass(title, 'byline', 'dl');
    expect(byline).toHaveLength(1);
    const rt = withClass(title, 'rt', 'div');
    expect(rt).toHaveLength(1);
    expect(said(rt[0] as El)).toMatch(/^Reading time\s*≈ \d+ min$/);
    // PR13: the eyebrow, its kind labels above the title.
    const eyebrow = withClass(title, 'eyebrow', 'div');
    expect(eyebrow).toHaveLength(1);
    expect(kids(eyebrow[0] as El, undefined, 'span').map(said)).toEqual(['Spec', 'Design', 'Docs']);
    // PR5: the In short and the Where things stand boxes.
    const boxes = fixture('boxes');
    expect(withClass(boxes, 'short', 'div')).toHaveLength(1);
    expect(said(withClass(boxes, 'short', 'div')[0] as El)).toContain('The first point.');
    const callouts = withClass(boxes, 'callout', 'div');
    expect(callouts.map((c) => c.a.className?.filter((x) => x !== 'callout'))).toEqual([['agreed'], ['waiting'], ['later'], ['waiting'], ['other']]);
    // PR6 (section numbers): a numbered heading's number, without its full stop.
    expect(withClass(boxes, 'sec-no', 'span').map(said)).toEqual(['1', 'A2', '4b']);
    // PR7: status labels in a status column's cells.
    const status = fixture('status');
    const pills = withClass(status, 'pill', 'span');
    expect(pills.map((p) => [p.a.className, said(p)])).toEqual([
      [['pill', 'ok'], 'Agreed'], [['pill', 'wait'], 'Pending'], [['pill', 'ok'], 'Done here'], [['pill', 'wait'], 'Open'], [['pill', 'wait'], 'Open'],
    ]);
    for (const p of pills) expect(els(status, 'td').some((td) => all({ nodes: td.c }).includes(p))).toBe(true);
    // PR8 (the counts): the decisions fact, a count per status word.
    const strip = withClass(status, 'review-strip', 'section');
    expect(strip).toHaveLength(1);
    expect(withClass(status, 'cnt', 'span').map(said)).toEqual(['1 agreed', '1 pending']);
    // PR14: rule paragraphs, each with its head and status pills; PR15: the rules index in the facts panel.
    const rules = fixture('rules');
    const paras = withClass(rules, 'rule', 'p');
    expect(paras.length).toBeGreaterThanOrEqual(3);
    for (const p of paras) expect(kids(p, 'rule-head', 'span')).toHaveLength(1);
    expect(paras.some((p) => all({ nodes: p.c }).some((x) => x.t === 'el' && x.a.className?.includes('pill') === true))).toBe(true);
    const index = withClass(rules, 'doc-facts', 'details')[0] as El;
    expect(said(withClass({ nodes: [index] }, 'fs-k', 'span')[0] as El)).toBe('Rules index · 5 rules');
    expect(withClass({ nodes: [index] }, 'rlink', 'div')).toHaveLength(5);
    expect(withClass({ nodes: [index] }, 'rid', 'span').map(said)).toEqual(['AB-ONE', 'AB-TWO', 'AB-THREE', 'CD-4', 'EF-5']);
  });

  it('print mode: the review strip prints its waiting list ("Waiting on you · 3" and three div.rs-wait > ol > li, each item\'s whole text, the one longer than the screen\'s clip whole, and no a), its decisions\' counts in span.cnt, each with its word, and the plan\'s facts ("3 tasks · 21 steps", and its "yours" count) (PR8)', () => {
    const plan = fixture('plan');
    const wait = withClass(plan, 'rs-wait', 'div');
    expect(wait).toHaveLength(1);
    const w = wait[0] as El;
    expect(said(kids(w, 'rs-label', 'p')[0] as El)).toBe('Waiting on you · 3');
    const ol = kids(w, undefined, 'ol');
    expect(ol).toHaveLength(1);
    const items = kids(ol[0] as El, undefined, 'li');
    expect(items.map(said)).toEqual([
      'Pick a name.',
      'Answer the open question about the second option.',
      'Review the long item that runs well past the ninety-two character clip of the screen, so that it prints whole on paper and not cut.',
    ]);
    expect(all({ nodes: [w] }).some((x) => x.t === 'el' && x.n === 'a')).toBe(false);
    const facts = withClass(plan, 'rs-facts', 'p')[0] as El;
    const counts = withClass({ nodes: [facts] }, 'cnt', 'span');
    // Each count is its number and its word, so it reads on a monochrome page.
    for (const c of counts) expect(said(c)).toMatch(/^\d+ [a-z]+$/);
    expect(counts.slice(0, 3).map(said)).toEqual(['2 agreed', '1 pending', '1 rejected']);
    expect(said(facts)).toContain('4 decisions');
    expect(said(facts)).toContain('3 tasks · 21 steps');
    // The yours count is the screen's own, with ccrc's words: ccrc's reader answers to `you` and `operator` (X2 P5.4), so the
    // plan fixture's steps for the operator are the reader's too: 8 yours. The plan's case text says "2 yours", which is the
    // library's default words (`you` alone), pinned beside it so the difference is the words and nothing else.
    expect(said(counts[counts.length - 1] as El)).toBe('8 yours');
    const plain = render(readFileSync(path.join(PRINT_FIXTURES, 'plan.md'), 'utf8'), { print: true, reader: { rules: true } });
    expect(plain.outcome === 'rendered' ? plain.html : '').toContain('<span class="cnt wait">2 yours</span>');
    expect(withClass({ nodes: [facts] }, 'sep', 'span').map(said)).toEqual(['·']);
  });

  it('print mode: each task heading prints its "Task N" chip, its step count in span.task-id span.tmeta, and each step its "Step N" label in span.step-no with its owner in span.who, with no owner\'s bracket or colon printed, every task whole (PR6)', () => {
    const plan = fixture('plan');
    const chips = withClass(plan, 'task-id', 'span');
    expect(chips.map((c) => textOf({ nodes: c.c.filter((x) => x.t === 'text') }))).toEqual(['Task 1', 'Task 2', 'Task 3']);
    expect(chips.map((c) => said(kids(c, 'tmeta', 'span')[0] as El))).toEqual(['6 steps', '7 steps', '8 steps']);
    // Every task whole: 6, 7 and 8 steps, 21 step labels, each "Step N" in its task's order.
    const steps = withClass(plan, 'step-no', 'span');
    expect(steps).toHaveLength(21);
    const numbers = steps.map((s) => textOf({ nodes: s.c.filter((x) => x.t === 'text') }));
    expect(numbers).toEqual([...[1, 2, 3, 4, 5, 6], ...[1, 2, 3, 4, 5, 6, 7], ...[1, 2, 3, 4, 5, 6, 7, 8]].map((k) => `Step ${k}`));
    const owners = steps.flatMap((s) => kids(s, 'who', 'span').map(said));
    expect(owners.length).toBeGreaterThan(5);
    for (const o of owners) expect(o).toMatch(/^[a-z][a-z ]*$/);
    const stepText = steps.map((s) => said(s)).join(' ');
    expect(stepText).not.toMatch(/[()[\]:]/);
    // A step that names the reader is marked for attention.
    expect(withClass(plan, 'attn', 'li').length).toBeGreaterThan(0);
  });

  it('print mode: a figure stays its source in print mode (figure.mermaid-figure > pre.mermaid), for the console to replace with a picture', () => {
    const t = printOf('Words.\n\n```mermaid\nflowchart LR\n A --> B\n```\n\nMore.\n');
    const figs = withClass(t, 'mermaid-figure', 'figure');
    expect(figs).toHaveLength(1);
    expect(kids(figs[0] as El, 'mermaid', 'pre').map(said)).toEqual(['flowchart LR A --> B']);
  });
});

describe('print leaves', () => {
  it('print: an image leaf prints its loaded image through printAllow', () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    const t = leafPrintTree({ kind: 'image', src: svg, name: 'logo.svg' });
    expect(t.nodes).toHaveLength(1);
    const fig = t.nodes[0] as El;
    expect(fig.n).toBe('figure');
    const img = els(t, 'img')[0] as El;
    expect(img.a).toEqual({ alt: 'logo.svg', imgRef: svg });
    expect('src' in img.a).toBe(false);
    expect(textOf({ nodes: (els(t, 'figcaption')[0] as El).c })).toBe('logo.svg');
  });

  it('print: a text leaf holding markup prints it as text in one pre', () => {
    const src = '<b>x</b> & <script>';
    const t = leafPrintTree({ kind: 'text', text: src, name: 'a.txt', part: null });
    expect(t.nodes).toHaveLength(1);
    const pre = t.nodes[0] as El;
    expect(pre.n).toBe('pre');
    expect(pre.c).toEqual([{ t: 'text', v: src }]);
    expect(els(t).map((e) => e.n)).toEqual(['pre']);
    // A text read in parts says which part, as plain text in a paragraph above the pre.
    const part = leafPrintTree({ kind: 'text', text: '<i>', name: 'a.txt', part: { k: 2, n: 5 } });
    expect(part.nodes.map((n) => (n.t === 'el' ? n.n : 'text'))).toEqual(['p', 'pre']);
    expect(textOf({ nodes: [part.nodes[0] as PrintNode] })).toBe('Part 2 of 5');
  });

  it('print: a PDF or an HTML page offers Download to print', () => {
    expect(printOffer('pdf')).toBe('download-to-print');
    expect(printOffer('html')).toBe('download-to-print');
    for (const c of ['markdown', 'raster', 'svg', 'text', 'other'] as const) expect(printOffer(c)).toBe('print');
  });
});
