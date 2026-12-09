// The Docs head inside the session drawer, and outside it (native Docs reader wave 93, D-9286, D-9287; spec 2026-11-30 §7.1 as
// amended). The drawer's states and its one Close are `docs-drawer.test.tsx`'s; line two's decision is `docs-drawer-policy.test.ts`'s.
// Here: (1) with no drawer every head form draws exactly the DOM it drew before wave 93, pinned by a snapshot file per form that was
// written against the head before this wave's wiring and never re-written; (2) in the drawer every form draws Previous first and
// Expand or Collapse and Close last in its first row; (3) in the drawer line two leaves out what says nothing new, and each word it
// leaves out is read at the top of Page details.
//
// Mutation table (each break, alone, and the cases that go red):
//   (a) `TruthLine` always marks itself line two (`data-line-two`) ..................... every "with no drawer" case whose head has a line
//   (b) a form's first row drops `DrawerBarLead` (the desk row's) ...................... "in the drawer, at a desk: ... a document"
//   (c) `TruthLine` ignores `lineTwo` (the whole line in the drawer) ................... "line two leaves out ..." (desk and phone)
//   (d) the desk Page details draws no truth line in the drawer ......................... "... each at the top of Page details" (desk)
//   (e) the phone label keeps the served ref in the drawer .............................. "below 600 px: the label names no ref ..."
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DocsHead } from '../src/docs/DocsHead';
import { DrawerBarContext, type DrawerBar } from '../src/docs/drawerBar';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import { DOCS_HEAD_TEXT, RELATION_SENTENCE, VIA_SENTENCE } from '../src/docs/docsText';
import { DOCS_STALE_MS, parseDocsPage, isDocsFolderLocation, type DocsTreeOk } from '../../shared/docs';
import { createReaderProgress, type ReaderBar } from '../src/docs/readerBar';
import { pinFor, type DocsVisit, type FileSlot, type RangeOpened } from '../src/docs/useDocsVisit';
import { NO_RANGE_VISIT, draftOf, entry, fileResponse, holder, pageAt, treeOk, treeResponse } from './docsFixtures';

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** matchMedia at `width`: a min-width or max-width query answered as an engine at that width answers it, under a fine pointer. */
function atWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = q === '(pointer: coarse)' ? false
      : (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

function visitOf(tree: DocsTreeOk | null, over: Partial<DocsVisit> = {}): DocsVisit {
  return {
    tree: tree === null ? { s: 'loading' } : { s: 'ok', answer: treeResponse(tree), receivedAt: NOW },
    file: { s: 'none' }, freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null, ...NO_RANGE_VISIT,
    retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(), ...over,
  } as DocsVisit;
}

/** A committed leaf whose bytes are read (`ok`), so the truth line has its size. */
function readLeaf(tree: DocsTreeOk, url: string): FileSlot {
  const pin = pinFor(tree, pageAt(url));
  if (pin === null) throw new Error('fixture: nothing opens');
  if (pin.kind === 'draft' && pin.fp === null) throw new Error('fixture: a stat-pinned draft is read by range, not as a file');
  return { s: 'ok', pin, answer: fileResponse('# A'), receivedAt: NOW };
}

/** The default view: origin/HEAD resolved, local and origin agree. */
const PLAIN = treeOk({ entries: [entry('specs', 'a.md')] });
/** A ref asked for and served from origin, local agreeing: "you asked for main, showing origin's" says nothing new beside the ref. */
const ASKED = (() => {
  const t = treeOk({ entries: [entry('specs', 'a.md')] });
  return { ...t, ref: { ...t.ref, via: 'origin' as const, requested: 'main', relation: 'equal' as const } };
})();
/** A stat-pinned draft, read by range: its source stays on line two and its read time moves. */
const STAT = treeOk({ drafts: holder(), entries: [entry('specs', 'a.md', { draft: draftOf('modified', { fp: null, size: 9, mtimeNs: '1700000000000000000' }) })] });
const READ_AT = Date.UTC(2026, 10, 30, 11, 58, 0);

const bar = (over: Partial<DrawerBar> = {}): DrawerBar => ({
  previous: vi.fn(), previousFocus: false, stop: { at: 'rest', toggle: vi.fn() }, close: vi.fn(), compact: false, ...over,
});
const readerBar = (): ReaderBar => ({ title: 'Doc title', command: vi.fn(), progress: createReaderProgress() });

/** The forms of the head, each at the width that draws it. */
interface Form { readonly name: string; readonly file: string; readonly width: number; readonly node: () => ReactNode }
const FORMS: readonly Form[] = [
  { name: 'a document at a desk', file: 'desk-leaf', width: 1280,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visitOf(PLAIN, { file: readLeaf(PLAIN, '/docs/demo/specs/a.md') })} tree={PLAIN} /> },
  { name: 'a document asked by ref at a desk', file: 'desk-asked', width: 1280,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/a.md?ref=main')} visit={visitOf(ASKED, { file: readLeaf(ASKED, '/docs/demo/specs/a.md?ref=main') })} tree={ASKED} /> },
  { name: 'a listing at a desk', file: 'desk-listing', width: 1280,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/')} visit={visitOf(PLAIN)} tree={PLAIN} /> },
  { name: 'a listing below 600 px (the stacked head)', file: 'stacked-listing', width: 390,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/')} visit={visitOf(PLAIN)} tree={PLAIN} /> },
  { name: 'a document loading below 600 px (the compact crumbs)', file: 'compact-loading', width: 390,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visitOf(null)} tree={null} /> },
  { name: 'a document below 600 px (the compact row)', file: 'phone-row', width: 390,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/a.md?ref=main')} visit={visitOf(ASKED, { file: readLeaf(ASKED, '/docs/demo/specs/a.md?ref=main') })} tree={ASKED} /> },
  { name: 'a document below 600 px on the reader\'s one bar', file: 'phone-one-bar', width: 390,
    node: () => <DocsHead page={pageAt('/docs/demo/specs/a.md?ref=main')} visit={visitOf(ASKED, { file: readLeaf(ASKED, '/docs/demo/specs/a.md?ref=main') })} tree={ASKED} readerBar={readerBar()} /> },
  { name: 'an outside folder\'s page', file: 'folder', width: 1280,
    node: () => {
      const parsed = parseDocsPage('/docs/~notes/specs/a.md', '');
      if (!parsed.ok || !isDocsFolderLocation(parsed.loc)) throw new Error('fixture: not a folder page');
      return <DocsHead page={parsed.loc} folderTime="1700000000000000000" />;
    } },
];

const head = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('header.docs-head');
  if (el === null) throw new Error('no Docs head');
  return el;
};

/** The head's HTML with React's generated ids (`_r_0_`, from a counter the file's cases share) renumbered in the order they
 *  first appear, so a snapshot holds whether its case runs alone or after others, and an id and its references still pair. */
const stableIds = (html: string): string => {
  const seen = new Map<string, string>();
  return html.replace(/_r_[0-9a-z]+_/g, (id) => {
    if (!seen.has(id)) seen.set(id, `rid-${seen.size + 1}`);
    return seen.get(id)!;
  });
};

describe('with no drawer: the head is the one it was before wave 93', () => {
  for (const f of FORMS) {
    it(`${f.name}`, async () => {
      atWidth(f.width);
      render(f.node());
      await expect(stableIds(head().outerHTML)).toMatchFileSnapshot(`./__snapshots__/docs-head-page/${f.file}.html`);
      expect(document.querySelector('.docs-drawer-tail, .docs-drawer-previous, [data-line-two]')).toBeNull();
    });
  }
});

it('a late font moves an icon out of the drawer title’s way without resizing the row', async () => {
  atWidth(390);
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
  let loaded!: () => void;
  const face = { status: 'loading', loaded: new Promise<void>((resolve) => { loaded = resolve; }) };
  const fonts = Object.assign(new EventTarget(), { forEach: (visit: (f: typeof face) => void) => visit(face) });
  const original = Object.getOwnPropertyDescriptor(document, 'fonts');
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  const icons = () => head().querySelectorAll('.docs-compact-bar > .docs-tool');
  const rect = HTMLElement.prototype.getBoundingClientRect;
  let available = 0;
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (!this.matches('.docs-compact-bar > .docs-title')) return rect.call(this);
    // Only the name's measured room changes, and giving up one icon makes room for a whole tap again.
    return new DOMRect(0, 0, face.status === 'loaded' && icons().length === available ? 32 : 60, 44);
  });
  try {
    render(<DrawerBarContext value={bar({ compact: true })}>{FORMS[6]!.node()}</DrawerBarContext>);
    available = icons().length;
    expect(available).toBeGreaterThan(0);
    const last = icons()[available - 1]!.getAttribute('aria-label');
    await act(async () => { face.status = 'loaded'; loaded(); });
    expect(icons()).toHaveLength(available - 1);
    fireEvent.click(head().querySelector('.docs-title')!);
    expect(head().querySelector('.docs-more-panel:not([hidden]) .docs-moved-icons > button')?.getAttribute('aria-label')).toBe(last);
  } finally {
    cleanup();
    geometry.mockRestore();
    if (original === undefined) Reflect.deleteProperty(document, 'fonts');
    else Object.defineProperty(document, 'fonts', original);
  }
});

// The give-way's watch, pinned before one hook serves both width probes (x6-fu-head-probe-hook-shared, review 4866 F8). Its
// ResizeObserver compares the row's contentRect width; its MutationObserver watches the row's own children only (childList, no subtree).
// The give-way's own icon moves start nothing because the hook takes its probe's own records back, not by a filter (review 5530 F6).
// A probe is counted by its reads of the title's box, `fits`' one read.
describe("the drawer's give-way watch, pinned before one hook serves both probes (x6-fu-head-probe-hook-shared)", () => {
  type Resized = (entries: { readonly contentRect: { readonly width: number } }[]) => void;
  let resized: Resized | null = null;
  class FakeResizeObserver {
    constructor(cb: Resized) { resized = cb; }
    observe(): void {}
    disconnect(): void {}
  }
  const tick = (): Promise<unknown> => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const resize = (width: number): void => { act(() => { resized!([{ contentRect: { width } }]); }); };
  const icons = (): NodeListOf<Element> => head().querySelectorAll('.docs-compact-bar > .docs-tool');
  /** `reads()`: reads of the title's box. `roomWith`: when set, the title is too narrow while more than that many icons stay in the row. */
  function measure(): { readonly reads: () => number; roomWith: number | null } {
    const state = { reads: () => reads, roomWith: null as number | null };
    let reads = 0;
    const rect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (!this.matches('.docs-compact-bar > .docs-title')) return rect.call(this);
      reads += 1;
      return new DOMRect(0, 0, state.roomWith !== null && icons().length > state.roomWith ? 30 : 60, 44);
    });
    return state;
  }
  const mount = (over: Partial<DrawerBar> = {}): ReturnType<typeof render> => {
    atWidth(390);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const view = render(<DrawerBarContext value={bar({ compact: true, ...over })}>{FORMS[6]!.node()}</DrawerBarContext>);
    return view;
  };

  it('(d) a width change probes again, the same width again does not (the contentRect compare)', () => {
    const m = measure();
    mount();
    const before = m.reads();
    resize(300);
    expect(m.reads(), 'a new width probes').toBe(before + 1);
    resize(300);
    expect(m.reads(), 'the same width does not').toBe(before + 1);
    resize(300.5);
    expect(m.reads(), 'a half pixel does').toBe(before + 2);
  });

  it('(e) a part that is not one of the give-way\'s icons joining the row starts a probe: Previous', async () => {
    const m = measure();
    const view = mount({ previous: null });
    resize(300);
    await tick();
    const before = m.reads();
    expect(head().querySelector('.docs-drawer-previous'), 'CONTROL: no Previous yet').toBeNull();
    view.rerender(<DrawerBarContext value={bar({ compact: true, previous: vi.fn() })}>{FORMS[6]!.node()}</DrawerBarContext>);
    await tick();
    expect(head().querySelector('.docs-drawer-previous'), 'CONTROL: Previous joined the row').not.toBeNull();
    expect(m.reads()).toBe(before + 1);
    view.rerender(<DrawerBarContext value={bar({ compact: true, previous: null })}>{FORMS[6]!.node()}</DrawerBarContext>);
    await tick();
    expect(head().querySelector('.docs-drawer-previous'), 'CONTROL: Previous left the row').toBeNull();
    expect(m.reads(), 'leaving probes too').toBe(before + 2);
  });

  it('(f) the give-way\'s own icon moves start no other probe (no loop)', async () => {
    const m = measure();
    mount();
    const all = icons().length;
    expect(all).toBeGreaterThan(0);
    m.roomWith = all - 1;
    resize(300);
    await tick();
    expect(icons(), 'CONTROL: an icon left the row for Page details').toHaveLength(all - 1);
    const settled = m.reads();
    await tick();
    await tick();
    expect(m.reads(), 'no read after the probe settled').toBe(settled);
    expect(settled, 'one probe: a read for each count it tried').toBeLessThanOrEqual(all + 3);
  });

  // Review 5530 F6: the give-way's own moves are taken back by the shared hook after its probe, so the watch needs no filter of its
  // own icons; and an icon replaced outside a probe is a real change of the row, which starts one probe, and then it settles.
  it('(h) an icon replaced outside a probe starts one probe, and the row settles', async () => {
    const m = measure();
    mount();
    resize(300);
    await tick();
    const original = icons()[0]!;
    const clone = original.cloneNode(true) as Element;
    const before = m.reads();
    act(() => { original.replaceWith(clone); });
    await tick();
    expect(m.reads(), 'one probe for the replaced icon').toBe(before + 1);
    // Put React's own node back: a second change of the row, a second probe.
    act(() => { clone.replaceWith(original); });
    await tick();
    expect(m.reads(), 'one probe for putting it back').toBe(before + 2);
    await tick();
    await tick();
    expect(m.reads(), 'settled: no read after the probes').toBe(before + 2);
  });

  it('(g) a change below the row\'s children starts none: the title\'s own content', async () => {
    const m = measure();
    mount();
    resize(300);
    await tick();
    const before = m.reads();
    const title = head().querySelector<HTMLElement>('.docs-compact-bar > .docs-title')!;
    act(() => {
      title.append(document.createElement('span'));
      title.firstChild!.textContent = 'renamed';
    });
    await tick();
    expect(m.reads()).toBe(before);
  });
});

describe('in the drawer: Previous first, Expand and Close last, in the first row of every form', () => {
  for (const f of FORMS) {
    for (const compact of [false, true]) {
      it(`${compact ? 'below 600 px' : 'at a desk'}: ${f.name}`, () => {
        atWidth(f.width);
        render(<DrawerBarContext value={bar({ compact })}>{f.node()}</DrawerBarContext>);
        const row = head().firstElementChild;
        expect(row?.firstElementChild?.className).toContain('docs-drawer-previous');
        expect(row?.lastElementChild?.className).toContain('docs-drawer-tail');
        expect(document.querySelectorAll('.docs-drawer-close')).toHaveLength(1);
        expect(document.querySelectorAll(`[aria-label="${DRAWER_WORDS.expand}"], .docs-drawer-stop`)).toHaveLength(1);
      });
    }
  }
});

/** Line two's text, and Page details' first truth line's, once Page details is open. */
function lines(): { readonly two: HTMLElement; readonly details: () => HTMLElement } {
  const two = document.querySelector<HTMLElement>('.docs-truth[data-line-two]');
  if (two === null) throw new Error('no line two');
  return {
    two,
    details: () => {
      const more = document.querySelector<HTMLElement>('.docs-more');
      if (more === null) throw new Error('no Page details');
      fireEvent.click(more);
      const top = document.querySelector<HTMLElement>('.docs-more-panel:not([hidden]) .docs-truth:not([data-line-two])');
      if (top === null) throw new Error('no truth line in Page details');
      return top;
    },
  };
}

describe('in the drawer: line two leaves out what says nothing new; each is at the top of Page details', () => {
  it('at a desk: the default view moves its via sentence, "committed" and the size', () => {
    atWidth(1280);
    render(<DrawerBarContext value={bar()}>{FORMS[0]!.node()}</DrawerBarContext>);
    const { two, details } = lines();
    expect(two.querySelector('.docs-truth-ref')).not.toBeNull();
    expect(two.querySelector('.docs-truth-commit')).not.toBeNull();
    expect(two.querySelector('.docs-copy')).not.toBeNull();
    expect(two.querySelector('.docs-fresh')).not.toBeNull();
    for (const gone of ['.docs-truth-via', '.docs-truth-source', '.docs-truth-size']) expect(two.querySelector(gone), gone).toBeNull();
    const top = details();
    expect(top.textContent).toContain(VIA_SENTENCE['default:origin-head']);
    expect(top.textContent).toContain(DOCS_HEAD_TEXT.sourceCommitted);
    expect(top.querySelector('.docs-truth-size')).not.toBeNull();
  });

  it('at a desk: a ref served as asked moves its via sentence and "local and origin agree"', () => {
    atWidth(1280);
    render(<DrawerBarContext value={bar()}>{FORMS[1]!.node()}</DrawerBarContext>);
    const { two, details } = lines();
    expect(two.querySelector('.docs-truth-via')).toBeNull();
    expect(two.querySelector('.docs-truth-relation')).toBeNull();
    const top = details();
    expect(top.querySelector('.docs-truth-via')).not.toBeNull();
    expect(top.textContent).toContain(RELATION_SENTENCE.equal);
  });

  it('at a desk: a draft read by range keeps its source and moves the time it was read', () => {
    atWidth(1280);
    // A draft opens only in a ref view (spec 4.3).
    const page = pageAt('/docs/demo/specs/a.md?ref=main');
    const pin = pinFor(STAT, page);
    if (pin === null) throw new Error('fixture: nothing opens');
    const visit = visitOf(STAT, { file: { s: 'stat-pinned', pin, size: 9 }, rangeOpened: { pin, readAt: READ_AT } as RangeOpened });
    render(<DrawerBarContext value={bar()}><DocsHead page={page} visit={visit} tree={STAT} /></DrawerBarContext>);
    const { two, details } = lines();
    expect(two.querySelector('.docs-truth-source')).not.toBeNull();
    expect(two.querySelector('.docs-truth-read')).toBeNull();
    expect(details().querySelector('.docs-truth-read')).not.toBeNull();
  });

  it('a listing has no Page details, so its line is the whole line', () => {
    atWidth(1280);
    render(<DrawerBarContext value={bar()}>{FORMS[2]!.node()}</DrawerBarContext>);
    expect(document.querySelector('[data-line-two]')).toBeNull();
    expect(document.querySelector('.docs-truth .docs-truth-via')).not.toBeNull();
  });

  // Review 4866, the coordinator's ruling on F2: below 600 px a FRESH read's chip on line two is its refresh icon alone, named and
  // titled by its words; the words stay in Page details' whole line. Not fresh, or at a desk, the chip keeps its words.
  const FRESH = ((): DocsTreeOk => {
    const t = treeOk({ entries: [entry('specs', 'a.md')] });
    return { ...t, freshness: { ...t.freshness, stamp: { okAgeMs: 120_000, attemptAgeMs: 120_000, lastOutcome: 'ok', okCommit: t.ref.commit } } };
  })();
  const chips = (): { two: HTMLElement; whole: HTMLElement } => ({
    two: document.querySelector<HTMLElement>('.docs-truth[data-line-two] .docs-fresh')!,
    whole: document.querySelector<HTMLElement>('.docs-more-panel .docs-truth:not([data-line-two]) .docs-fresh')!,
  });
  it('below 600 px: a fresh read\'s chip on line two is its refresh icon, named and titled by its words; Page details keeps the words', () => {
    atWidth(390);
    const url = '/docs/demo/specs/a.md';
    render(
      <DrawerBarContext value={bar({ compact: true })}>
        <DocsHead page={pageAt(url)} visit={visitOf(FRESH, { file: readLeaf(FRESH, url) })} tree={FRESH} />
      </DrawerBarContext>,
    );
    const { two, whole } = chips();
    const words = whole.textContent ?? '';
    expect(words, 'the whole line says the age in words').toMatch(/^fetched .+ ago ↻$/);
    expect(two.querySelector('svg'), 'line two draws the icon').not.toBeNull();
    expect((two.textContent ?? '').trim(), 'and no words').toBe('');
    expect(two.getAttribute('aria-label'), 'named by its words').toBe(words);
    expect(two.getAttribute('title'), 'titled by its words').toBe(words);
  });
  it('below 600 px: a chip that is not fresh keeps its words on line two', () => {
    atWidth(390);
    render(<DrawerBarContext value={bar({ compact: true })}>{FORMS[5]!.node()}</DrawerBarContext>);
    const { two } = chips();
    expect(two.querySelector('svg')).toBeNull();
    expect(two.textContent).toBe(DOCS_HEAD_TEXT.freshNever);
  });
  it('a successful fetch one second below the freshness threshold is still an icon on the phone', () => {
    atWidth(390);
    vi.setSystemTime(NOW + DOCS_STALE_MS - 120_000 - 1_000);
    const url = '/docs/demo/specs/a.md';
    render(<DrawerBarContext value={bar({ compact: true })}>
      <DocsHead page={pageAt(url)} visit={visitOf(FRESH, { file: readLeaf(FRESH, url) })} tree={FRESH} />
    </DrawerBarContext>);
    const { two } = chips();
    expect(two.dataset['state']).toBe('ok');
    expect(two.querySelector('svg')).not.toBeNull();
    expect(two.textContent).toBe('');
  });
  it('an old successful fetch becomes words on the phone at the existing freshness threshold', () => {
    atWidth(390);
    // The fetch was fresh when listed; the elapsed time since listing is part of the age.
    vi.setSystemTime(NOW + DOCS_STALE_MS - 120_000);
    const url = '/docs/demo/specs/a.md';
    render(<DrawerBarContext value={bar({ compact: true })}>
      <DocsHead page={pageAt(url)} visit={visitOf(FRESH, { file: readLeaf(FRESH, url) })} tree={FRESH} />
    </DrawerBarContext>);
    const { two, whole } = chips();
    expect(two.querySelector('svg')).toBeNull();
    expect(two.dataset['state']).toBe('ok');
    expect(two.textContent).toBe(whole.textContent);
    expect(two.textContent).toMatch(/^fetched 10m ago ↻$/);
  });
  it('at a desk: a fresh read\'s chip on line two keeps its words', () => {
    atWidth(1280);
    const url = '/docs/demo/specs/a.md';
    render(
      <DrawerBarContext value={bar()}>
        <DocsHead page={pageAt(url)} visit={visitOf(FRESH, { file: readLeaf(FRESH, url) })} tree={FRESH} />
      </DrawerBarContext>,
    );
    const two = document.querySelector<HTMLElement>('.docs-truth[data-line-two] .docs-fresh')!;
    expect(two.querySelector('svg')).toBeNull();
    expect(two.textContent).toMatch(/^fetched .+ ago ↻$/);
  });

  for (const f of [FORMS[5]!, FORMS[6]!]) {
    it(`below 600 px: the label names no ref, line two does, and Page details holds the rest (${f.name})`, () => {
      atWidth(390);
      render(<DrawerBarContext value={bar({ compact: true })}>{f.node()}</DrawerBarContext>);
      expect(document.querySelector('.docs-compact-where-ref')).toBeNull();
      const two = document.querySelector<HTMLElement>('.docs-compact > .docs-truth[data-line-two]');
      expect(two?.querySelector('.docs-truth-ref')?.textContent).toContain('main');
      expect(two?.querySelector('.docs-truth-via')).toBeNull();
      const panel = document.querySelector<HTMLElement>('.docs-more-panel');
      expect(panel?.querySelector('.docs-truth:not([data-line-two]) .docs-truth-via')).not.toBeNull();
      expect(panel?.querySelector('.docs-truth:not([data-line-two])')?.textContent).toContain(RELATION_SENTENCE.equal);
    });
  }
});
