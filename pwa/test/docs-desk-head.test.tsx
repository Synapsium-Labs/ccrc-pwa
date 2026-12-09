// The desk Docs head (desk-nav plan 2026-11-07, Task B; D-8101). At 600 px and wider a page draws one row (back, the
// crumbs, then the actions, inside `.docs-head-bar`) over one dense truth line, then the plain-view note and "Updated to"
// as before. The actions show an icon and their words: GitHub's visible word is "GitHub" and its name stays "View on
// GitHub"; Share's and Export's words and names are as before. jsdom lays nothing out, so this file holds the markup and
// the names; the stylesheet is docs-desk-css.test.ts's and the pixels are browser/docs-compact-head.browser.test.ts's.
// `atWidth` answers a width query as a real engine would (docs-compact-head.test.tsx#atWidth's form).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DocsScreen } from '../src/screens/DocsScreen';
import { DocsHead } from '../src/docs/DocsHead';
import {
  DESK_DETAILS_TEXT, ROW_GITHUB_MOVE_STAGE, ROW_OPEN_MOVE_STAGE, deskDetailsNoteFor, fullHeadFormFor, githubLeavesRowFor, headLayoutFor, rowStagesFor,
} from '../src/docs/docsHeadWords';
import { PRINT_ROW_TEXT } from '../src/docs/print/printWords';
import { PrintControlContext, type PrintControl } from '../src/docs/print/usePrint';
import { DOCS_HEAD_TEXT, GITHUB_REFUSAL_TEXT, fillSentence, shortCommit } from '../src/docs/docsText';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import type { DocsLoaders } from '../src/docs/failures';
import { parseMarkdown } from '../src/lib/markdownParse';
import { docsRunner, type MarkdownParser } from '../src/lib/markdownRunner';
import { navigate, useLocation } from '../src/lib/router';
import type { DocsVisit } from '../src/docs/useDocsVisit';
import type { DocPin, DocsFailureBody } from '../../shared/docs';
import { ReaderModeContext, type ReaderModeContextValue } from '../src/docs/useReaderMode';
import { READER_MODE_OFF } from '../src/docs/reader/readerMode';
import { READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import {
  COMMIT_A, COMMIT_B, NO_RANGE_VISIT, SERVED, draftOf, entry, fakeLoaders, fileResponse, holder, okTree, pageAt, servingLoader, treeOk,
  treeResponse,
  type FakeLoaders,
} from './docsFixtures';
import { api } from '../src/lib/api';
import { COMMENT_TEXT } from '../src/docs/comments/commentWords';
import { labelInName, shownText } from './labelInName';

/** matchMedia at `width`: a min-width or max-width query answered as an engine at that width answers it. */
function atWidth(width: number, pointer: { readonly coarse?: boolean } = {}): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = q === '(pointer: coarse)' ? pointer.coarse === true
      : (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

function Routed(p: { readonly loaders: DocsLoaders }): ReactNode {
  const { path: at, search } = useLocation();
  return <DocsScreen path={at} search={search} loaders={p.loaders} parser={parser} />;
}

function open(url: string, f: FakeLoaders): ReturnType<typeof render> {
  navigate(url);
  return render(<Routed loaders={f.loaders} />);
}

const head = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('header.docs-head');
  if (el === null) throw new Error('no Docs head');
  return el;
};
const row = (): HTMLElement => {
  const el = head().querySelector<HTMLElement>(':scope > .docs-head-bar');
  if (el === null) throw new Error('no head row');
  return el;
};

/** The class each of the row's children carries, in DOM order. */
const rowOrder = (): string[] => [...row().children].map((c) => c.className.split(' ')[0] ?? '');

/** A ref view of a leaf with a modified draft in the main checkout: it opens the draft and offers the committed version. */
const DRAFT_TREE = treeOk({ entries: [entry('specs', 'a.md', { draft: draftOf('modified') })], drafts: holder() });

/** A committed leaf served from a local branch two commits ahead of origin: GitHub's copy may differ, and nothing else
 *  in the row changes (fix round 1, F1's note-only state). */
function aheadTree(): ReturnType<typeof treeOk> {
  const base = treeOk();
  return {
    ...base,
    ref: { ...base.ref, requested: 'lane-a', served: 'refs/heads/lane-a', name: 'lane-a', side: 'local', via: 'local', relation: 'local-ahead', counterpart: { ref: 'refs/remotes/origin/lane-a', commit: COMMIT_B, ahead: 2, behind: 0, count: 'measured' } },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

/** The leaf `a.md` at its committed pin, and a visit over it with the file slot `file` (a head drawn on its own, with no screen). */
const PIN_A = { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'a.md' } as const;
const visitWith = (file: DocsVisit['file']): DocsVisit => ({
  tree: { s: 'ok', answer: treeResponse(treeOk()), receivedAt: Date.now() },
  file, freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
  ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
});
const headWith = (file: DocsVisit['file']): ReactNode => (
  <DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visitWith(file)} tree={treeOk()} exportBody={null} />
);

// The row's stage probe (`useRowStage`, review 1704 F7 and F9; Task C16, D-8139). jsdom lays nothing out, so a probe
// is counted by its one read of the crumbs' box (`rowFits` reads it once and, finding no box, keeps stage 0), and the
// observers and the font set are stood in for.
describe("the row's stage probe (review 1704 F7, F9)", () => {
  type Resized = (entries: { readonly contentRect: { readonly width: number } }[]) => void;
  let resized: Resized | null = null;
  class FakeResizeObserver {
    constructor(cb: Resized) { resized = cb; }
    observe(): void {}
    disconnect(): void {}
  }
  /** Probes so far: reads of the crumbs' box. */
  function countProbes(): () => number {
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    return () => spy.mock.contexts.filter((el) => (el as Element).classList.contains('docs-crumbs')).length;
  }
  async function settled(): Promise<void> {
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    await new Promise((r) => setTimeout(r, 0));
  }

  it('a row that changes width by less than a pixel is probed again: the guard reads contentRect, not clientWidth (F9)', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const probes = countProbes();
    open('/docs/demo/specs/a.md', fakeLoaders());
    await settled();
    resized!([{ contentRect: { width: 900.25 } }]);
    const before = probes();
    resized!([{ contentRect: { width: 900.75 } }]);
    expect(probes(), 'a 0.5 px change probes').toBe(before + 1);
    resized!([{ contentRect: { width: 900.75 } }]);
    expect(probes(), 'no change, no probe').toBe(before + 1);
  });

  /** A stand-in font set holding `faces` (more can be pushed later), its `loading` listener kept. The event it is fired
   *  with carries what Chromium's carries: an empty `fontfaces` (review 1722 F1). */
  function standInFonts(faces: { status: string; loaded: Promise<void> }[]): { fireLoading: () => void } {
    let onLoading: ((e: { fontfaces: readonly unknown[] }) => void) | null = null;
    const fonts = {
      forEach: (f: (x: unknown) => void) => { for (const face of faces) f(face); },
      addEventListener: (type: string, fn: never) => { if (type === 'loading') onLoading = fn; },
      removeEventListener: () => {},
    };
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    return { fireLoading: () => onLoading!({ fontfaces: [] }) };
  }
  function lateFace(status: string): { face: { status: string; loaded: Promise<void> }; load: () => void } {
    let load!: () => void;
    return { face: { status, loaded: new Promise<void>((r) => { load = r; }) }, load };
  }

  it('a face still unloaded at mount re-probes the row when it loads: a CSS face turns loading only at first layout (F7, review 1722 F1)', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const ui = lateFace('unloaded');
    const done = lateFace('loaded');
    standInFonts([ui.face, done.face]);
    try {
      const probes = countProbes();
      open('/docs/demo/specs/a.md', fakeLoaders());
      await settled();
      const before = probes();
      ui.load();
      await waitFor(() => expect(probes(), 'the face unloaded at mount').toBe(before + 1));
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });

  it('a loading event that names no face scans the set again, and a face is watched once (F7, review 1722 F1)', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const ui = lateFace('loading');
    const mono = lateFace('loading');
    const faces = [ui.face];
    const set = standInFonts(faces);
    try {
      const probes = countProbes();
      open('/docs/demo/specs/a.md', fakeLoaders());
      await settled();
      const before = probes();
      faces.push(mono.face);
      set.fireLoading();
      set.fireLoading();
      ui.load();
      await waitFor(() => expect(probes(), 'the face watched at mount').toBe(before + 1));
      mono.load();
      await waitFor(() => expect(probes(), 'a face that starts loading later').toBe(before + 2));
      await new Promise((r) => setTimeout(r, 0));
      expect(probes(), 'no face probes twice').toBe(before + 2);
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });
});

// Stage 4 (native Docs reader wave 91, item 7): under a coarse pointer alone, View on GitHub leaves the row for the desk Page details
// panel. jsdom lays nothing out, so the row is crowded by stand-ins: the crumbs have a box, and the page's name reads cut for as long as
// View on GitHub is in the row (so a row fits once it has left), which is what the probe reads (`rowFits`).
describe("the row's stage 4: View on GitHub leaves the row for Page details, under a coarse pointer alone (native Docs reader wave 91, item 7)", () => {
  type Resized = (entries: { readonly contentRect: { readonly width: number } }[]) => void;
  let resized: Resized | null = null;
  class FakeResizeObserver {
    constructor(cb: Resized) { resized = cb; }
    observe(): void {}
    disconnect(): void {}
  }
  const rect = (w: number, h: number): DOMRect => ({ left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) });
  const GITHUB_IN_ROW = `a[aria-label="${DOCS_HEAD_TEXT.github}"]`;
  /** Crowds the row. `crowded.now` false: the name is whole at once. `reads()`: reads of the crumbs' box, one per `rowFits`. A runaway probe
   *  ends as a row that is not laid out (after 60 reads), so a loop a case guards against fails its count and never hangs. */
  function crowdRow(): { readonly crowded: { now: boolean }; readonly reads: () => number } {
    let reads = 0;
    const crowded = { now: true };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (!this.classList.contains('docs-crumbs')) return rect(0, 0);
      reads += 1;
      return reads > 60 ? rect(0, 0) : rect(500, 40);
    });
    // The name is cut while View on GitHub, its link or its refusal, is in the row.
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return crowded.now && this.classList.contains('docs-crumb-here')
        && this.closest('.docs-head-bar')?.querySelector(`${GITHUB_IN_ROW}, .docs-action-off`) != null ? 100 : 0;
    });
    return { crowded, reads: () => reads };
  }
  const probe = (width: number): void => { act(() => { resized!([{ contentRect: { width } }]); }); };
  const githubLinks = (): HTMLElement[] => within(head()).queryAllByRole('link', { name: DOCS_HEAD_TEXT.github, hidden: true });
  const OK = { s: 'ok', pin: PIN_A, answer: fileResponse('# A\n'), receivedAt: Date.now() } as DocsVisit['file'];
  const FAILED = { s: 'failed', pin: PIN_A, body: { failure: 'not-found' } } as unknown as DocsVisit['file'];
  const panelOf = (): HTMLElement => head().querySelector<HTMLElement>(':scope > .docs-more-panel')!;
  const openPanel = (): HTMLElement => {
    fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more }));
    return panelOf();
  };

  it('the stages are the order the row tries, by pointer: a fine pointer has four, a coarse pointer a fifth, where GitHub moves', () => {
    expect(rowStagesFor(false)).toEqual([0, 1, 2, 3]);
    expect(rowStagesFor(true)).toEqual([0, 1, 2, 3, 4]);
    expect(ROW_OPEN_MOVE_STAGE).toBe(3);
    expect(ROW_GITHUB_MOVE_STAGE).toBe(4);
    expect(rowStagesFor(false).includes(ROW_GITHUB_MOVE_STAGE), 'a fine pointer never reaches the stage that moves GitHub').toBe(false);
    // The panel's link reads this one answer (review 4798 F9).
    expect(githubLeavesRowFor(false)).toBe(false);
    expect(githubLeavesRowFor(true)).toBe(true);
    expect(rowStagesFor(true).at(-1), 'a coarse pointer keeps GitHub\'s stage last').toBe(ROW_GITHUB_MOVE_STAGE);
  });

  it('under a coarse pointer a crowded row moves GitHub into Page details: out of the row, drawn nowhere while the panel is closed, and first in the open panel', () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    render(headWith(OK));
    const row0 = row();
    expect(within(row0).getAllByRole('link', { name: DOCS_HEAD_TEXT.github }), 'CONTROL: before the probe, GitHub is in the row').toHaveLength(1);
    probe(800);
    expect(within(row0).queryAllByRole('link', { name: DOCS_HEAD_TEXT.github }), 'stage 4: not in the row').toHaveLength(0);
    expect(row0.querySelector(':scope > .docs-actions')?.lastElementChild, 'Page details stays the row\'s last').toBe(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more }));
    expect(githubLinks(), 'closed: nowhere in the head').toHaveLength(0);
    expect([...panelOf().children].filter((c) => !c.classList.contains('docs-comments')).map((c) => c.outerHTML.slice(0, 80)), 'closed: the panel holds the comment root and nothing else').toEqual([]);
    const panel = openPanel();
    const links = githubLinks();
    expect(links, 'open: one link').toHaveLength(1);
    expect(panel.contains(links[0]!), 'in the panel').toBe(true);
    expect(links[0]!.textContent, "the compact panel's words, from the one source").toBe(DOCS_HEAD_TEXT.github);
    expect(links[0]!.classList.contains('docs-action')).toBe(true);
    expect(panel.firstElementChild?.contains(links[0]!), 'first in the panel, before Print and Layout').toBe(true);
    // A wider row again: stage 0, GitHub back in the row and gone from the panel.
    layout.crowded.now = false;
    probe(1400);
    expect(within(row0).getAllByRole('link', { name: DOCS_HEAD_TEXT.github }), 'wide again: in the row').toHaveLength(1);
    expect(githubLinks(), 'wide again: one link in the head').toHaveLength(1);
  });

  it('a failed leaf\'s open panel at stage 4 holds the GitHub link first and then the sentence that says why there is no Print or Comment (item 6)', () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    crowdRow();
    render(headWith(FAILED));
    probe(800);
    const panel = openPanel();
    const link = githubLinks()[0]!;
    const sentence = within(panel).getByText(DESK_DETAILS_TEXT.failed);
    expect(panel.contains(link)).toBe(true);
    expect(link.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING, 'GitHub, then the sentence').toBeTruthy();
    expect(githubLinks(), 'one link').toHaveLength(1);
  });

  it('under a fine pointer the same crowded row keeps GitHub in the row at its last stage, and Page details holds none', () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    crowdRow();
    render(headWith(OK));
    probe(800);
    expect(within(row()).getAllByRole('link', { name: DOCS_HEAD_TEXT.github }), 'in the row').toHaveLength(1);
    const panel = openPanel();
    expect(panel.querySelector('a[target="_blank"]'), 'none in the open panel').toBeNull();
    expect(githubLinks(), 'one link in the head').toHaveLength(1);
  });

  it("GitHub leaving and joining the row is the stage's own move: the probe is not started again by it (no loop)", async () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    render(headWith(OK));
    probe(800);
    await new Promise((r) => setTimeout(r, 0));
    const settled = layout.reads();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(layout.reads(), 'no read after the probe settled').toBe(settled);
    expect(settled, 'one probe: a read for each stage it left').toBeLessThanOrEqual(8);
    expect(githubLinks(), 'GitHub is at stage 4 still').toHaveLength(0);
  });

  // Review 4775 F5: every probe walks the stages from 0, so the panel's link unmounts and the row's mounts, then back. The link
  // rides its own carry (`useFocusCarried`), so a keyboard on the panel's link keeps its place through a probe and a stage move.
  it('a keyboard on the panel\'s View on GitHub keeps its place through a probe, and follows the link back into the row', () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    render(headWith(OK));
    probe(800);
    const panel = openPanel();
    const link = within(panel).getByRole('link', { name: DOCS_HEAD_TEXT.github });
    link.focus();
    expect(document.activeElement).toBe(link);
    probe(801);
    const after = within(panelOf()).getByRole('link', { name: DOCS_HEAD_TEXT.github });
    expect(document.activeElement, 'a probe that ends at stage 4 again: the focus is on the panel\'s link').toBe(after);
    layout.crowded.now = false;
    probe(1400);
    const inRow = within(row()).getByRole('link', { name: DOCS_HEAD_TEXT.github });
    expect(document.activeElement, 'the stage moves back: the focus follows the link into the row').toBe(inRow);
  });

  // x6-f1-fu-desk-github-focus-carry (review 4798): one focus move per probe. Every `focusin` is recorded; jsdom has no screen reader, so
  // the count of moves is the measure. A probe walks the stages from 0, but View on GitHub's place in Page details follows the stage the
  // probe settles at, so the panel's link never unmounts for a trial, and a focus the probe loses is handed on once, when it settles.
  describe('the keyboard keeps its place across the fifth stage: one move per probe', () => {
    let seen: Element[] = [];
    const onFocusIn = (e: Event): void => { seen.push(e.target as Element); };
    beforeEach(() => { seen = []; document.addEventListener('focusin', onFocusIn); });
    afterEach(() => { document.removeEventListener('focusin', onFocusIn); });
    const panelLink = (): HTMLElement => within(panelOf()).getByRole('link', { name: DOCS_HEAD_TEXT.github });
    const rowLink = (): HTMLElement => within(row()).getByRole('link', { name: DOCS_HEAD_TEXT.github });

    it('(a) panel open, focus on the panel link, a width change settles at stage 4 again: no focus move at all', () => {
      atWidth(1280, { coarse: true });
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      crowdRow();
      render(headWith(OK));
      probe(800);
      openPanel();
      const link = panelLink();
      link.focus();
      seen = [];
      probe(801);
      expect(seen, 'no focusin').toEqual([]);
      expect(document.activeElement, 'the same node').toBe(link);
      expect(panelLink(), 'the panel link was never replaced').toBe(link);
    });

    it('(b) focus on the row link, panel open, the row narrows to stage 4: one move, to the panel link', () => {
      atWidth(1280, { coarse: true });
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      const layout = crowdRow();
      layout.crowded.now = false;
      render(headWith(OK));
      probe(1400);
      openPanel();
      rowLink().focus();
      seen = [];
      layout.crowded.now = true;
      probe(800);
      expect(seen).toHaveLength(1);
      expect(seen[0], 'the panel link').toBe(panelLink());
      expect(document.activeElement).toBe(panelLink());
    });

    it('(c) focus on the row link, panel closed, the row narrows to stage 4: one move, to the Page details button', () => {
      atWidth(1280, { coarse: true });
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      const layout = crowdRow();
      layout.crowded.now = false;
      render(headWith(OK));
      probe(1400);
      rowLink().focus();
      seen = [];
      layout.crowded.now = true;
      probe(800);
      const button = screen.getByRole('button', { name: DOCS_HEAD_TEXT.more });
      expect(seen).toHaveLength(1);
      expect(seen[0], 'the door to where the link went').toBe(button);
      expect(document.activeElement, 'never the body').toBe(button);
    });

    it('(d) focus on the panel link, the row widens so GitHub is back in the row: one move, to the row link', () => {
      atWidth(1280, { coarse: true });
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      const layout = crowdRow();
      render(headWith(OK));
      probe(800);
      openPanel();
      panelLink().focus();
      seen = [];
      layout.crowded.now = false;
      probe(1400);
      expect(seen).toHaveLength(1);
      expect(seen[0], 'the row link').toBe(rowLink());
      expect(document.activeElement).toBe(rowLink());
    });
  });

  // Review 4775 F7: on a tree GitHub refuses, the fifth stage moves the refusal into the open panel, and the row holds none of it.
  it('a refused GitHub at stage 4: the refusal reads in the open panel and nowhere in the row', () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    crowdRow();
    const refused = { ...treeOk(), github: { state: 'none' as const } };
    render(<DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visitWith(OK)} tree={refused} exportBody={null} />);
    const off = fillSentence(DOCS_HEAD_TEXT.githubOff, { reason: GITHUB_REFUSAL_TEXT['no-github-origin'] });
    expect(within(row()).getAllByText(off), 'CONTROL: before the probe, the refusal is in the row').toHaveLength(1);
    probe(800);
    expect(within(row()).queryAllByText(off), 'stage 4: not in the row').toHaveLength(0);
    const panel = openPanel();
    expect(within(panel).getAllByText(off), 'in the open panel').toHaveLength(1);
    expect(within(head()).getAllByText(off), 'once in the head').toHaveLength(1);
  });

  // Review 4775 F6, review 4798 F5 (x6-f1-fu-desk-github-coarse-probe): a change made only of GitHub's own nodes (its link becoming its
  // refusal) starts a probe under either pointer: the hook takes a probe's own renders back (`takeRecords`), so no node is marked.
  it.each([
    ['a fine pointer', false],
    ['a coarse pointer', true],
  ])('under %s, a change made only of GitHub\'s own nodes starts a probe', async (_name, coarse) => {
    atWidth(1280, { coarse });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    layout.crowded.now = false;
    const visit = visitWith(OK);
    const page = pageAt('/docs/demo/specs/a.md');
    const view = render(<DocsHead page={page} visit={visit} tree={treeOk()} exportBody={null} />);
    probe(1400);
    await new Promise((r) => setTimeout(r, 0));
    const before = layout.reads();
    view.rerender(<DocsHead page={page} visit={visit} tree={{ ...treeOk(), github: { state: 'none' } }} exportBody={null} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(layout.reads()).toBeGreaterThan(before);
  });

  it('under a coarse pointer, at a stage where GitHub is in the row, the may-differ note appearing alone starts a probe', async () => {
    atWidth(1280, { coarse: true });
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    layout.crowded.now = false;
    const visit = visitWith(OK);
    const page = pageAt('/docs/demo/specs/a.md');
    const view = render(<DocsHead page={page} visit={visit} tree={treeOk()} exportBody={null} />);
    probe(1400);
    await new Promise((r) => setTimeout(r, 0));
    expect(row().querySelector('.docs-action-note'), 'CONTROL: no note yet').toBeNull();
    const before = layout.reads();
    const seen: string[] = [];
    const record = new MutationObserver((rs) => { for (const r of rs) for (const n of [...r.addedNodes, ...r.removedNodes]) seen.push((n as Element).className ?? ''); });
    record.observe(row(), { childList: true, subtree: true, characterData: true });
    // Only the relation changes (the served ref and its commit stay), so GitHub's note is the one change in the row.
    const base = treeOk();
    const noted = { ...base, ref: { ...base.ref, side: 'local' as const, relation: 'local-ahead' as const, counterpart: aheadTree().ref.counterpart } };
    view.rerender(<DocsHead page={page} visit={visit} tree={noted} exportBody={null} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(row().querySelector('.docs-action-note'), 'the note is drawn').not.toBeNull();
    expect(seen, 'the note is the only node the change added or removed in the row').toEqual(['docs-action-note']);
    expect(layout.reads()).toBeGreaterThan(before);
  });
});

// The desk row's watch, pinned before one hook serves both width probes (x6-fu-head-probe-hook-shared, review 4866 F8). The row's
// MutationObserver watches the row's childList, subtree and character data and ignores what lands inside `.docs-crumbs`; a
// probe's own renders are taken back from the observer (`takeRecords`), so the stages' own moves start no other probe. Same stand-ins
// as the stage 4 describe above.
describe("the desk row's probe watch, pinned before one hook serves both probes (x6-fu-head-probe-hook-shared)", () => {
  type Resized = (entries: { readonly contentRect: { readonly width: number } }[]) => void;
  let resized: Resized | null = null;
  class FakeResizeObserver {
    constructor(cb: Resized) { resized = cb; }
    observe(): void {}
    disconnect(): void {}
  }
  const rect = (w: number, h: number): DOMRect => ({ left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) });
  /** Crowds the row: the crumbs have a box and the name reads cut for as long as View on GitHub is in the row (a fine pointer keeps it,
   *  so the probe ends at stage 3). `reads()`: reads of the crumbs' box, one per `rowFits`; a runaway probe ends after 60 reads. */
  function crowdRow(): { readonly reads: () => number } {
    let reads = 0;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (!this.classList.contains('docs-crumbs')) return rect(0, 0);
      reads += 1;
      return reads > 60 ? rect(0, 0) : rect(500, 40);
    });
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('docs-crumb-here')
        && this.closest('.docs-head-bar')?.querySelector(`a[aria-label="${DOCS_HEAD_TEXT.github}"], .docs-action-off`) != null ? 100 : 0;
    });
    return { reads: () => reads };
  }
  const probe = (width: number): void => { act(() => { resized!([{ contentRect: { width } }]); }); };
  const tick = (): Promise<unknown> => new Promise((r) => setTimeout(r, 0));
  const OK = { s: 'ok', pin: PIN_A, answer: fileResponse('# A\n'), receivedAt: Date.now() } as DocsVisit['file'];
  const page = pageAt('/docs/demo/specs/a.md');

  it('(a) a change inside the crumbs starts no probe: the fold button `…` unfolding them is the fold\'s own', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    render(headWith(OK));
    probe(800);
    await tick();
    const more = within(row()).getByRole('button', { name: DOCS_HEAD_TEXT.crumbsMore });
    const before = layout.reads();
    fireEvent.click(more);
    await tick();
    expect(within(row()).queryByRole('button', { name: DOCS_HEAD_TEXT.crumbsMore }), 'CONTROL: the crumbs unfolded').toBeNull();
    expect(layout.reads(), 'no probe').toBe(before);
    // Any other change landing only inside the crumbs.
    const nav = row().querySelector('.docs-crumbs')!;
    nav.append(document.createElement('span'));
    nav.querySelector('li')!.append(document.createTextNode('x'));
    await tick();
    expect(layout.reads(), 'no probe for a node added inside the crumbs').toBe(before);
  });

  it('(b) a change of the row outside the crumbs starts one probe: an action\'s words changing', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    const visit = visitWith(OK);
    const view = render(<DocsHead page={page} visit={visit} tree={treeOk()} exportBody={null} />);
    probe(800);
    await tick();
    // One probe's reads, measured: a width change starts exactly one (review 5530 F8: each change below must cost that, no more).
    const start = layout.reads();
    probe(801);
    await tick();
    const one = layout.reads() - start;
    // The count itself (review 5549 F4): a change that doubles every probe doubles `one` too, so a comparison with a count measured
    // here would stay green. A probe at a fine pointer reads the crumbs' box three times (a read for each stage it leaves).
    expect(one, 'CONTROL: a probe reads the crumbs\' box three times').toBe(3);
    const before = layout.reads();
    // Same row, a different tree: the GitHub action becomes its refusal, whose words differ.
    view.rerender(<DocsHead page={page} visit={visit} tree={{ ...treeOk(), github: { state: 'none' } }} exportBody={null} />);
    await tick();
    expect(layout.reads() - before, 'one probe, never a second').toBe(one);
    // A text change in an action of the row, outside the crumbs, is one too (characterData is watched).
    const settled = layout.reads();
    const text = document.createTextNode('a');
    row().querySelector('.docs-actions')!.append(text);
    await tick();
    const afterAdd = layout.reads();
    expect(afterAdd - settled, 'a node added to the actions: one probe').toBe(one);
    act(() => { text.data = 'b'; });
    await tick();
    expect(layout.reads() - afterAdd, 'character data in the row: one probe').toBe(one);
  });

  it('(c) Open in browser leaving the row at stage 3 is the stage\'s own move: it starts no other probe (no loop)', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const layout = crowdRow();
    render(<DocsHead page={page} visit={visitWith(OK)} tree={treeOk()} exportBody={null} openInBrowserHref="https://example.test/docs/demo/specs/a.md" />);
    const OPEN_IN_ROW = `a.docs-open-in-browser`;
    expect(row().querySelector(OPEN_IN_ROW), 'CONTROL: before the probe, Open in browser is in the row').not.toBeNull();
    probe(800);
    await tick();
    const settled = layout.reads();
    await tick();
    await tick();
    expect(layout.reads(), 'no read after the probe settled').toBe(settled);
    expect(settled, 'one probe: a read for each stage it left').toBeLessThanOrEqual(8);
    expect(row().querySelector(OPEN_IN_ROW), 'Open in browser has left the row').toBeNull();
    expect(head().querySelector('a.docs-open-in-browser'), 'and joined the truth line').not.toBeNull();
  });
});

describe('which head a desk page draws (desk-nav Part B)', () => {
  it('a leaf without reader commands keeps its width-based head; adoption widens headLayoutFor to three arguments', () => {
    const leaf = pageAt('/docs/demo/specs/a.md');
    expect(headLayoutFor(true, leaf, false)).toBe('compact');
    expect(headLayoutFor(false, leaf, false)).toBe('full');
    expect(headLayoutFor.length).toBe(3);
  });

  it('at 412 the compact head is drawn, unchanged: no full row', async () => {
    atWidth(412);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    expect(document.querySelector('.docs-head.docs-compact')).not.toBeNull();
    expect(document.querySelector('.docs-head-bar')).toBeNull();
  });
});

describe('the desk head is one row and one dense line (desk-nav Part B)', () => {
  it("a leaf's head is one row: back, the crumbs, then the actions, inside .docs-head-bar", async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    expect(rowOrder()).toEqual(['docs-back', 'docs-crumbs', 'docs-actions']);
    const actions = row().querySelector('.docs-actions') as HTMLElement;
    expect(within(actions).getByRole('link', { name: DOCS_HEAD_TEXT.github })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: DOCS_HEAD_TEXT.share })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeInTheDocument();
    expect(head().querySelectorAll('.docs-actions'), 'one actions group, in the row').toHaveLength(1);
  });

  it("Page details' panel is the row's next sibling and the truth line follows it (SC5.2)", async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    expect(row().nextElementSibling).toHaveClass('docs-more-panel');
    expect(row().nextElementSibling?.nextElementSibling).toHaveClass('docs-truth');
    expect(head().querySelector(':scope > .docs-truth'), 'the truth line is the head\'s own child').not.toBeNull();
  });

  it("a leaf's Page details (SC5.2): the row's last icon, its panel hidden until pressed, closed by Escape with focus back, and by a page change", async () => {
    atWidth(1280);
    const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md')] })) });
    open('/docs/demo/specs/a.md', f);
    const button = await screen.findByRole('button', { name: DOCS_HEAD_TEXT.more });
    expect(button).toHaveClass('docs-more');
    expect(button.parentElement).toBe(row().querySelector(':scope > .docs-actions'));
    expect(row().querySelector(':scope > .docs-actions')?.lastElementChild, 'the last child of the actions').toBe(button);
    expect(button.textContent, 'an icon only').toBe('');
    expect(button.querySelector('.docs-more-dot'), 'no freshness dot on the desk').toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    const panel = head().querySelector<HTMLElement>(':scope > .docs-more-panel')!;
    expect(button).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('role', 'region');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveAttribute('hidden');
    // Escape inside the panel closes it and returns focus to the button.
    const inside = document.createElement('button');
    panel.appendChild(inside);
    inside.focus();
    fireEvent.keyDown(inside, { key: 'Escape' });
    expect(panel).toHaveAttribute('hidden');
    expect(document.activeElement).toBe(button);
    inside.remove();
    // Escape on the button closes it too.
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(panel).toHaveAttribute('hidden');
    // A page change closes it.
    fireEvent.click(button);
    expect(panel).not.toHaveAttribute('hidden');
    act(() => { navigate('/docs/demo/specs/b.md'); });
    await waitFor(() => expect(head().querySelector(':scope > .docs-more-panel')).toHaveAttribute('hidden'));
    expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })).toHaveAttribute('aria-expanded', 'false');
  });

  describe('a desk Page details with nothing to hold yet says why (native Docs reader wave 91, review 4676 R2)', () => {
    const openPanel = (): HTMLElement => {
      fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more }));
      return head().querySelector<HTMLElement>(':scope > .docs-more-panel')!;
    };
    // Review 5530 F5: while the file loads, Comment is promised only where the path passes the offer's own path test (a
    // lowercase `.md`). `x.markdown` and `X.MD` are Markdown by class, but the offer never draws Comment on them.
    it.each([
      ['x.md', DESK_DETAILS_TEXT.opening],
      ['x.markdown', null],
      ['X.MD', null],
    ])('%s still loading: the open panel says the opening sentence only where Comment will be offered', (name, words) => {
      atWidth(1280);
      render(<DocsHead page={pageAt(`/docs/demo/specs/${name}`)} visit={visitWith({ s: 'loading', pin: PIN_A } as DocsVisit['file'])}
        tree={treeOk()} exportBody={null} />);
      const panel = openPanel();
      if (words === null) {
        for (const w of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(w), w).toBeNull();
      } else {
        expect(within(panel).getByText(words)).toBeTruthy();
      }
    });
    // Review 5549 F3 (the coordinator's ruling): the loading sentence promises Comment only when the size the tree listing holds
    // passes the offer's own size gate (512 KiB), so a listed file between that gate and the Markdown class cap, which opens and then
    // gets no Comment, is told nothing while it loads. Where the listing holds no size, today's sentence stays. Only the loading
    // sentence moves: the failed and the too-large sentences, for the same sizes, are the ones they were.
    const GATE = 524_288;
    const sized = (size: number | null): ReturnType<typeof treeOk> => treeOk({
      entries: [entry('specs', 'a.md', { committed: { kind: 'file', blob: 'c'.repeat(40), size } })],
    });
    const loadingAt = (size: number | null, file: DocsVisit['file'] = { s: 'loading', pin: PIN_A } as DocsVisit['file']): HTMLElement => {
      atWidth(1280);
      render(<DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visitWith(file)} tree={sized(size)} exportBody={null} />);
      return openPanel();
    };
    it.each([
      ['a small file', 100, DESK_DETAILS_TEXT.opening],
      ['exactly the gate', GATE, DESK_DETAILS_TEXT.opening],
      ['no size in the listing', null, DESK_DETAILS_TEXT.opening],
      ['one byte over the gate', GATE + 1, null],
      ['1.5 MiB, under the class cap', 1_572_864, null],
    ])('a listed Markdown file of %s still loading: the open panel says the opening sentence only where Comment will be offered', (_name, size, words) => {
      const panel = loadingAt(size);
      if (words === null) {
        for (const w of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(w), w).toBeNull();
      } else {
        expect(within(panel).getByText(words)).toBeTruthy();
      }
    });
    it('the same sizes, for a file that failed or is too large, say what they said before', () => {
      expect(within(loadingAt(1_572_864, { s: 'failed', pin: PIN_A, body: { failure: 'not-found' } } as unknown as DocsVisit['file']))
        .getByText(DESK_DETAILS_TEXT.failed)).toBeTruthy();
      cleanup();
      expect(within(loadingAt(1_572_864, { s: 'too-large', pin: PIN_A, size: 9_000_000, cap: 2_097_152 } as DocsVisit['file']))
        .getByText(DESK_DETAILS_TEXT['too-large'])).toBeTruthy();
    });
    // Review 5549 F7: since the path test joined `commentable` (review 5530 F5), the failed and the too-large sentences also differ for
    // `x.markdown` and `X.MD`, which are Markdown by class and never offered Comment: they are not told of Comment, and with a Print
    // drawn the too-large file is told nothing. `x.md` is the control.
    it.each([
      ['x.md', DESK_DETAILS_TEXT.failed, DESK_DETAILS_TEXT['too-large']],
      ['x.markdown', DESK_DETAILS_TEXT['failed-no-comment'], DESK_DETAILS_TEXT['too-large-no-print']],
      ['X.MD', DESK_DETAILS_TEXT['failed-no-comment'], DESK_DETAILS_TEXT['too-large-no-print']],
    ])('%s: the open panel says the failed sentence and the too-large sentence that fit what it offers', (name, failed, tooLarge) => {
      const at = (file: DocsVisit['file'], print = false): HTMLElement => {
        atWidth(1280);
        const head = <DocsHead page={pageAt(`/docs/demo/specs/${name}`)} visit={visitWith(file)} tree={treeOk()} exportBody={null} />;
        render(print ? <PrintControlContext value={{ offer: 'print', progress: null, disabledWhy: null, note: null, tooLong: null, press: () => {} }}>{head}</PrintControlContext> : head);
        return openPanel();
      };
      const sentences = Object.values(DESK_DETAILS_TEXT);
      const only = (panel: HTMLElement, words: string): void => {
        expect(within(panel).getByText(words)).toBeTruthy();
        for (const w of sentences.filter((s) => s !== words)) expect(within(panel).queryByText(w), w).toBeNull();
      };
      only(at({ s: 'failed', pin: PIN_A, body: { failure: 'not-found' } } as unknown as DocsVisit['file']), failed);
      cleanup();
      only(at({ s: 'too-large', pin: PIN_A, size: 9_000_000, cap: 2_097_152 } as DocsVisit['file']), tooLarge);
      cleanup();
      const withPrint = at({ s: 'too-large', pin: PIN_A, size: 9_000_000, cap: 2_097_152 } as DocsVisit['file'], true);
      if (name === 'x.md') only(withPrint, DESK_DETAILS_TEXT['too-large-print']);
      else for (const w of sentences) expect(within(withPrint).queryByText(w), `${w}, Print drawn`).toBeNull();
    });
    it('the decider asks the listed size only of the loading sentence', () => {
      expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', false, true, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', false, true, true)).toBe('opening');
      expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', false, true)).toBe('opening');
      expect(deskDetailsNoteFor({ s: 'failed' }, 'markdown', false, true, false)).toBe('failed');
      expect(deskDetailsNoteFor({ s: 'too-large', size: 9_000_000 }, 'markdown', false, true, false)).toBe('too-large');
    });
    it.each([
      ['still loading', { s: 'loading', pin: PIN_A } as DocsVisit['file'], DESK_DETAILS_TEXT.opening],
      ['failed', { s: 'failed', pin: PIN_A, body: { failure: 'not-found' } } as unknown as DocsVisit['file'], DESK_DETAILS_TEXT.failed],
      ['unreachable', { s: 'unreachable', pin: PIN_A } as DocsVisit['file'], DESK_DETAILS_TEXT.failed],
      ['too large', { s: 'too-large', pin: PIN_A, size: 9_000_000, cap: 2_097_152 } as DocsVisit['file'], DESK_DETAILS_TEXT['too-large']],
    ])('%s: the open panel says one sentence, and the closed panel holds nothing but the comment root', (_name, file, words) => {
      atWidth(1280);
      render(headWith(file));
      const panel = head().querySelector<HTMLElement>(':scope > .docs-more-panel')!;
      expect(within(panel).queryByText(words), 'closed: the sentence is not mounted').toBeNull();
      expect([...panel.children].filter((c) => !c.classList.contains('docs-comments')).map((c) => c.outerHTML.slice(0, 80)), 'closed: nothing but the comment root')
        .toEqual([]);
      openPanel();
      expect(within(panel).getByText(words)).toBeTruthy();
    });
    it('the words, one plain sentence each', () => {
      expect(DESK_DETAILS_TEXT).toEqual({
        opening: 'Still opening. Print and Comment appear when the document is here.',
        failed: 'This document did not open, so there is nothing to print or comment on.',
        'failed-no-comment': 'This document did not open, so there is nothing to print.',
        'too-large': 'This document is over the size limit here, so Print and Comment are not offered.',
        'too-large-print': 'This document is over the size limit here, so Comment is not offered.',
        'too-large-no-print': 'This document is over the size limit here, so Print is not offered.',
      });
    });
    // Review 4775 F1: a document read by range (too large for the file route, or a draft pinned by its stat) may still be printed,
    // by parts. The sentence then never says Print is not offered.
    it('a document read by range: the sentence names Print only when no print control is drawn', () => {
      for (const s of ['too-large', 'stat-pinned']) {
        expect(deskDetailsNoteFor({ s, size: 9_000_000 }, 'markdown', false, true), `${s}, no Print`).toBe('too-large');
        expect(deskDetailsNoteFor({ s, size: 9_000_000 }, 'markdown', true, true), `${s}, Print drawn`).toBe('too-large-print');
      }
      expect(deskDetailsNoteFor({ s: 'ok' }, 'markdown', true, true)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', true, true)).toBe('opening');
      expect(deskDetailsNoteFor({ s: 'unreachable' }, 'markdown', true, true)).toBe('failed');
    });
    it('a draft read by range with no print control says the too-large sentence in the open panel', () => {
      atWidth(1280);
      render(headWith({ s: 'stat-pinned', pin: PIN_A, size: 9_000_000 } as DocsVisit['file']));
      expect(within(openPanel()).getByText(DESK_DETAILS_TEXT['too-large'])).toBeTruthy();
    });
    // A Markdown file over the class cap is shown by parts and publishes a print source (`MarkdownParts`), so the Docs screen hands
    // the head a print control (`PrintControlContext`). Here the head is given that control as the screen gives it, and draws the
    // real Print control from it.
    const PRINT: PrintControl = { offer: 'print', progress: null, disabledWhy: null, note: null, tooLong: null, press: () => {} };
    it.each([
      ['too large', { s: 'too-large', pin: PIN_A, size: 9_000_000, cap: 2_097_152 } as DocsVisit['file']],
      ['a draft read by range', { s: 'stat-pinned', pin: PIN_A, size: 9_000_000 } as DocsVisit['file']],
    ])('%s, with Print drawn: the open panel says only Comment is not offered, over the real Print control (review 4775 F1)', (_name, file) => {
      atWidth(1280);
      render(<PrintControlContext value={PRINT}>{headWith(file)}</PrintControlContext>);
      const panel = openPanel();
      const print = within(panel).getByRole('button', { name: PRINT_ROW_TEXT.print });
      const sentence = within(panel).getByText(DESK_DETAILS_TEXT['too-large-print']);
      expect(sentence.compareDocumentPosition(print) & Node.DOCUMENT_POSITION_FOLLOWING, 'the sentence, then Print').toBeTruthy();
      expect(within(panel).queryByText(DESK_DETAILS_TEXT['too-large']), 'never "Print … not offered" over a Print').toBeNull();
    });
    // Review 4798 F1 (the coordinator's ruling): no sentence says a document is still opening or too large while the page shows it
    // whole. A settled page that is not Markdown (an image, a file with no preview) owes none, a PDF the page draws whole owes none,
    // and a Markdown file over the cap, shown by parts, says only that Comment is not offered under the Print its parts publish.
    describe('on the real screen, the sentence only where the document is not shown whole (review 4798 F1)', () => {
      const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255]);
      const noSentence = (panel: HTMLElement): void => {
        for (const words of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(words), words).toBeNull();
      };
      const listed = async (): Promise<void> => {
        await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })).toBeTruthy());
      };
      it('an image leaf, its image drawn: the open panel says nothing of opening', async () => {
        atWidth(1280);
        const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'pic.png')] })) });
        f.raster.mockResolvedValue({ s: 'ok', value: { bytes: PNG, mime: 'image/png' } });
        open('/docs/demo/specs/pic.png', f);
        await listed();
        await waitFor(() => expect(f.raster).toHaveBeenCalled());
        await waitFor(() => expect(document.querySelector('.docs-body img, .docs-leaf img, img')).not.toBeNull());
        noSentence(openPanel());
      });
      it('a file with no preview, its Download drawn: the open panel says nothing of opening', async () => {
        atWidth(1280);
        const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'data.bin')] })) });
        open('/docs/demo/specs/data.bin', f);
        await listed();
        await waitFor(() => expect(screen.getByText(/No preview/)).toBeTruthy());
        noSentence(openPanel());
        expect(f.file, 'nothing more is asked for').not.toHaveBeenCalled();
      });
      it('a PDF over the file cap that the page draws whole (under the inline ceiling): the open panel says nothing of size', async () => {
        atWidth(1280);
        const size = 3_000_000;
        const big = entry('specs', 'doc.pdf', { committed: { kind: 'file', blob: '1'.repeat(40), size } });
        const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), big] })) });
        const pending = new Promise<never>(() => {});
        const loaders: DocsLoaders = { ...f.loaders, range: { prepare: () => pending, frame: () => pending } };
        navigate('/docs/demo/specs/doc.pdf');
        render(<Routed loaders={loaders} />);
        await listed();
        noSentence(openPanel());
        expect(f.file, 'read by range, not by the file route').not.toHaveBeenCalled();
      });
      it("a Markdown file over the cap, shown by parts: the sentence names Comment alone, over the Print its parts publish", async () => {
        atWidth(1280);
        const text = '# Big\n\n' + 'word '.repeat(440_000) + '\n';
        const bytes = new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
        const big = entry('specs', 'big.md', { committed: { kind: 'file', blob: '1'.repeat(40), size: bytes.length } });
        const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), big] })) });
        const loaders: DocsLoaders = { ...f.loaders, range: servingLoader(bytes).loader };
        navigate('/docs/demo/specs/big.md');
        render(<Routed loaders={loaders} />);
        await listed();
        const panel = openPanel();
        const print = await within(panel).findByRole('button', { name: PRINT_ROW_TEXT.print }, { timeout: 15_000 });
        const sentence = within(panel).getByText(DESK_DETAILS_TEXT['too-large-print']);
        expect(sentence.compareDocumentPosition(print) & Node.DOCUMENT_POSITION_FOLLOWING, 'the sentence, then Print').toBeTruthy();
        expect(within(panel).queryByText(DESK_DETAILS_TEXT['too-large'])).toBeNull();
      }, 30_000);
    });
    it('the decider: a too-large or range slot speaks only where the bytes are over the class cap and not drawn whole (review 4798 F1)', () => {
      // A draft pinned by its stat and within its class cap is shown whole (Markdown, text) or is a settled page that is not
      // Markdown: no sentence. A PDF up to the inline ceiling is drawn whole: none either.
      expect(deskDetailsNoteFor({ s: 'stat-pinned', size: 15 }, 'markdown', false, true)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'stat-pinned', size: 15 }, 'text', true, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'stat-pinned', size: 15 }, 'html', false, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'too-large', size: 3_000_000 }, 'pdf', true, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'too-large', size: 5_000_000 }, 'pdf', false, false)).toBe('too-large-no-print');
      expect(deskDetailsNoteFor({ s: 'stat-pinned', size: 3_000_000 }, 'markdown', true, true)).toBe('too-large-print');
      // A settled slot with no read (an image, a class with no preview, a link or a nested repository entry): nothing to arrive.
      expect(deskDetailsNoteFor({ s: 'none' }, 'raster', true, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'none' }, 'other', false, false)).toBeNull();
      expect(deskDetailsNoteFor({ s: 'none' }, 'markdown', false, true)).toBeNull();
    });
    // Review 4822: the sentence is chosen from positive evidence only, and Comment is named only where the page would offer it.
    describe('positive evidence only (review 4822 F1, F2, F3, F4, F8; the ledger)', () => {
      const TOO_LARGE_BODY = { ok: false, failure: 'too-large', size: 9_000_000, blob: 'a'.repeat(40) } as unknown as DocsFailureBody;
      const ABSENT_BODY: DocsFailureBody = { ok: false, failure: 'absent' };
      it('F1: a version page whose file route said too-large reads by range, so its slot is failed with that body: the size limit, not "did not open"', () => {
        const failed = { s: 'failed', body: TOO_LARGE_BODY };
        expect(deskDetailsNoteFor(failed, 'markdown', true, true)).toBe('too-large-print');
        expect(deskDetailsNoteFor(failed, 'markdown', false, true)).toBe('too-large');
        expect(deskDetailsNoteFor(failed, 'text', true, false)).toBeNull();
        expect(deskDetailsNoteFor(failed, 'text', false, false)).toBe('too-large-no-print');
        const small = { s: 'failed', body: { ...TOO_LARGE_BODY, size: 15 } as DocsFailureBody };
        expect(deskDetailsNoteFor(small, 'text', false, false), 'a size within the cap is drawn whole: nothing proved').toBeNull();
        expect(deskDetailsNoteFor({ s: 'failed', body: ABSENT_BODY }, 'markdown', true, true)).toBe('failed');
      });
      it('F2: the over-size sentence says nothing of how the page is shown (whole as text, in parts, or not at all)', () => {
        expect(DESK_DETAILS_TEXT['too-large-print']).not.toMatch(/whole/);
        expect(DESK_DETAILS_TEXT['too-large']).not.toMatch(/whole|show/);
        expect(deskDetailsNoteFor({ s: 'too-large', size: 3_000_000 }, 'markdown', true, true)).toBe('too-large-print');
      });
      it('F3: a loading page that never takes Comment says nothing', () => {
        for (const cls of ['pdf', 'text', 'html', 'svg', 'other'] as const) expect(deskDetailsNoteFor({ s: 'loading' }, cls, false, false), cls).toBeNull();
        expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', false, true)).toBe('opening');
      });
      it('F4: a changed listing is not "still opening"', () => {
        expect(deskDetailsNoteFor({ s: 'changing' }, 'markdown', false, true)).toBeNull();
        expect(deskDetailsNoteFor({ s: 'changing' }, 'markdown', true, false)).toBeNull();
      });
      it('F8: over the cap with no Print, a class that never takes Comment never names it', () => {
        for (const cls of ['svg', 'text'] as const) {
          expect(deskDetailsNoteFor({ s: 'too-large', size: 99_000_000 }, cls, false, false), cls).toBe('too-large-no-print');
          expect(deskDetailsNoteFor({ s: 'too-large', size: 99_000_000 }, cls, true, false), `${cls}, Print drawn`).toBeNull();
        }
      });
      it('the ledger: a Markdown page in a section that takes no comments is never told about Comment', () => {
        expect(deskDetailsNoteFor({ s: 'loading' }, 'markdown', false, false)).toBeNull();
        expect(deskDetailsNoteFor({ s: 'too-large', size: 9_000_000 }, 'markdown', true, false)).toBeNull();
        expect(deskDetailsNoteFor({ s: 'too-large', size: 9_000_000 }, 'markdown', false, false)).toBe('too-large-no-print');
        expect(deskDetailsNoteFor({ s: 'unreachable' }, 'markdown', false, false)).toBe('failed-no-comment');
        expect(deskDetailsNoteFor({ s: 'failed', body: ABSENT_BODY }, 'markdown', false, false)).toBe('failed-no-comment');
      });
      it('no arm said where Comment is not offered names Comment', () => {
        const slots = [
          { s: 'loading' }, { s: 'changing' }, { s: 'failed', body: TOO_LARGE_BODY }, { s: 'unreachable' }, { s: 'too-large', size: 99_000_000 },
          { s: 'stat-pinned', size: 99_000_000 }, { s: 'failed', body: ABSENT_BODY },
        ];
        for (const slot of slots) for (const cls of ['markdown', 'text', 'svg', 'pdf', 'html', 'other'] as const) for (const printDrawn of [false, true]) {
          const note = deskDetailsNoteFor(slot, cls, printDrawn, false);
          if (note !== null) expect(DESK_DETAILS_TEXT[note], `${slot.s} ${cls} ${printDrawn}`).not.toMatch(/Comment|comment/);
        }
      });
      it('on the real screen, a ledger page (a section that takes no comments) loading says nothing, failed says nothing of Comment', () => {
        atWidth(1280);
        const ledgerPin = { ...PIN_A, section: 'programs' } as DocPin;
        const view = render(<DocsHead page={pageAt('/docs/demo/programs/a.md')} visit={visitWith({ s: 'loading', pin: ledgerPin })} tree={treeOk()} exportBody={null} />);
        const panel = openPanel();
        for (const words of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(words), words).toBeNull();
        view.rerender(<DocsHead page={pageAt('/docs/demo/programs/a.md')} visit={visitWith({ s: 'unreachable', pin: ledgerPin } as DocsVisit['file'])} tree={treeOk()} exportBody={null} />);
        expect(within(panel).getByText(DESK_DETAILS_TEXT['failed-no-comment'])).toBeTruthy();
        expect(within(panel).queryByText(DESK_DETAILS_TEXT.failed)).toBeNull();
      });
      it('on the real screen, a text file over the cap with no Print never hears of Comment, and a loading one hears nothing (F3, F8)', () => {
        atWidth(1280);
        const page = pageAt('/docs/demo/specs/notes.txt');
        const view = render(<DocsHead page={page} visit={visitWith({ s: 'stat-pinned', pin: PIN_A, size: 9_000_000 } as DocsVisit['file'])} tree={treeOk()} exportBody={null} />);
        const panel = openPanel();
        expect(within(panel).getByText(DESK_DETAILS_TEXT['too-large-no-print'])).toBeTruthy();
        view.rerender(<DocsHead page={page} visit={visitWith({ s: 'loading', pin: PIN_A })} tree={treeOk()} exportBody={null} />);
        for (const words of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(words), words).toBeNull();
      });
      it('on the real screen, a version page failed with a too-large body says the size limit', () => {
        atWidth(1280);
        const file = { s: 'failed', pin: PIN_A, body: TOO_LARGE_BODY } as unknown as DocsVisit['file'];
        render(headWith(file));
        const panel = openPanel();
        expect(within(panel).getByText(DESK_DETAILS_TEXT['too-large'])).toBeTruthy();
        expect(within(panel).queryByText(DESK_DETAILS_TEXT.failed)).toBeNull();
      });
    });
    it('the sentence leaves when the document arrives, and the focus stays where it was', () => {
      atWidth(1280);
      const view = render(headWith({ s: 'loading', pin: PIN_A }));
      const panel = openPanel();
      expect(within(panel).getByText(DESK_DETAILS_TEXT.opening)).toBeTruthy();
      const button = screen.getByRole('button', { name: DOCS_HEAD_TEXT.more });
      button.focus();
      view.rerender(headWith({ s: 'ok', pin: PIN_A, answer: fileResponse('# A\n'), receivedAt: Date.now() }));
      expect(within(panel).queryByText(DESK_DETAILS_TEXT.opening)).toBeNull();
      expect(document.activeElement).toBe(button);
      expect(panel).not.toHaveAttribute('hidden');
    });
    it('a document that opened says nothing of the kind', () => {
      atWidth(1280);
      render(headWith({ s: 'ok', pin: PIN_A, answer: fileResponse('# A\n'), receivedAt: Date.now() }));
      const panel = openPanel();
      for (const words of Object.values(DESK_DETAILS_TEXT)) expect(within(panel).queryByText(words)).toBeNull();
    });
  });

  it("Comment's mount is inside the desk panel and asks who receives it only once the panel is open (SC5.2)", async () => {
    atWidth(1280);
    const dest = vi.spyOn(api, 'docCommentDestination').mockResolvedValue({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as never);
    vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
    const tree = treeOk();
    const answer = fileResponse('# A\n');
    const visit: DocsVisit = {
      tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
      file: { s: 'ok', pin: { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'a.md' }, answer, receivedAt: Date.now() },
      freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
      ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    };
    render(<DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visit} tree={tree} exportBody={{ kind: 'reader' }} />);
    const panel = head().querySelector<HTMLElement>(':scope > .docs-more-panel')!;
    const comment = within(panel).getByRole('button', { name: new RegExp(COMMENT_TEXT.action), hidden: true });
    expect(comment.closest('.docs-more-panel')).toBe(panel);
    expect(dest).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })); });
    expect(dest).toHaveBeenCalledTimes(1);
  });

  it("another page does not show the last page's comments: the desk's comment root is keyed by the page (review finding A1)", async () => {
    atWidth(1280);
    const rowA = {
      id: 1, project: 'demo', pin: { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'a.md' }, line: 1, lineEnd: 1,
      level: 2, label: 'Intro', programme: 'programme-a', state: 'queued', at: 1, readAt: null, answeredAt: null, erasedAt: null,
      text: 'first page words', answer: null, sentTo: 'lane-a', coordinator: 'lane-a', programmeEnded: false,
    };
    vi.spyOn(api, 'docCommentDestination').mockResolvedValue({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as never);
    const list = vi.spyOn(api, 'docComments').mockResolvedValueOnce({ ok: true, value: { ok: true, comments: [rowA], more: false } } as never);
    const tree = treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md')] });
    const visitOn = (path: string): DocsVisit => ({
      tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
      file: { s: 'ok', pin: { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path }, answer: fileResponse('# T\n'), receivedAt: Date.now() },
      freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
      ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    });
    const headOn = (path: string): ReactNode => (
      <DocsHead page={pageAt(`/docs/demo/specs/${path}`)} visit={visitOn(path)} tree={tree} exportBody={{ kind: 'reader' }} />
    );
    const view = render(headOn('a.md'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })); });
    expect(await screen.findByText('first page words')).toBeTruthy();
    // The other page's list never answers (a read that fails keeps the old rows the same way); its panel is opened again.
    list.mockReturnValue(new Promise(() => {}));
    view.rerender(headOn('b.md'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })); });
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('first page words'), "the first page's comment row is gone").toBeNull();
    expect(screen.queryAllByRole('button', { name: 'Notify the coordinator now' }), "and so is its Notify").toHaveLength(0);
  });

  it("the explicit place reaches the desk composer: its section starts on the heading the page's fragment names (review finding A4)", async () => {
    atWidth(1280);
    vi.spyOn(api, 'docCommentDestination').mockResolvedValue({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as never);
    vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
    const heading = (line: number, label: string, id: string): { id: string; level: number; line: number; lineEnd: number; label: string } => ({ id, level: 2, line, lineEnd: line, label });
    vi.spyOn(docsRunner, 'render').mockResolvedValue({ kind: 'headings', headings: [heading(1, 'Intro', 'intro'), heading(5, 'Plan', 'plan')] } as never);
    const tree = treeOk();
    const visit: DocsVisit = {
      tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
      file: { s: 'ok', pin: { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'a.md' }, answer: fileResponse('# Intro\n\n## Plan\n'), receivedAt: Date.now() },
      freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
      ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    };
    render(<DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visit} tree={tree} exportBody={{ kind: 'reader' }} explicitPlace="plan" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.more })); });
    await screen.findByRole('button', { name: 'Comment' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Comment' })); });
    await screen.findByText('Comment on this section');
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const select = screen.getByLabelText('Section') as HTMLSelectElement;
    expect(select.value, "the select starts on the explicit place's heading, not on Choose a section").toBe('5-5');
    expect(select.selectedOptions[0]?.textContent).toBe('Plan');
  });

  it("a directory's row has no Page details (SC5.2)", async () => {
    atWidth(1280);
    open('/docs/demo/specs/d/', fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'd/x.md')] })) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.copyCommit });
    expect(head().querySelector('.docs-more')).toBeNull();
    expect(head().querySelector('.docs-more-panel')).toBeNull();
  });

  it('the plain-view note and "Updated to" follow it, as before', () => {
    atWidth(1280);
    const tree = treeOk();
    const visit: DocsVisit = {
      tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
      file: { s: 'none' }, freshness: { s: 'idle' }, updatedTo: COMMIT_B, pendingFragment: null,
      ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    };
    render(<DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={visit} tree={tree} plainView />);
    const kids = [...head().children].map((c) => c.className);
    expect(kids).toEqual(['docs-head-bar', 'docs-more-panel', 'docs-truth', 'docs-note', 'docs-updated']);
    expect(head().querySelector('.docs-note')?.textContent).toBe(DOCS_HEAD_TEXT.exportPlainShown);
    expect(head().querySelector('.docs-updated')?.textContent)
      .toBe(fillSentence(DOCS_HEAD_TEXT.updatedTo, { short: shortCommit(COMMIT_B) }));
  });

  it('GitHub shows "GitHub" and is named "View on GitHub" (label in name, D-7897)', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    const gh = await within(await waitFor(() => row())).findByRole('link', { name: DOCS_HEAD_TEXT.github });
    expect(gh.getAttribute('aria-label')).toBe(DOCS_HEAD_TEXT.github);
    expect(gh.querySelector('.docs-action-words')?.textContent).toBe(DOCS_HEAD_TEXT.githubShort);
    expect(DOCS_HEAD_TEXT.githubShort).toBe('GitHub');
    expect(shownText(gh)).toBe('GitHub');
    expect(labelInName(shownText(gh), gh.getAttribute('aria-label') ?? '')).toBe(true);
    expect(gh.querySelector('svg[aria-hidden="true"]'), 'its icon').not.toBeNull();
  });

  it('Share and Export keep their words and names; each draws an icon beside its words', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    for (const name of [DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.export]) {
      const b = within(row()).getByRole('button', { name });
      expect(b.querySelector('.docs-action-words')?.textContent, name).toBe(name);
      expect(shownText(b), name).toBe(name);
      expect(labelInName(shownText(b), b.getAttribute('aria-label') ?? ''), name).toBe(true);
      expect(b.querySelector('svg[aria-hidden="true"]'), name).not.toBeNull();
    }
  });

  it('while the leaf moves to its pin, Share is named Share: <words> and Export: <words>, as their icon forms are (F4)', async () => {
    atWidth(1280);
    const f = fakeLoaders();
    f.file.mockImplementation(() => new Promise(() => {}));
    open('/docs/demo/specs/a.md', f);
    const updating = fillSentence(DOCS_HEAD_TEXT.shareUpdating, { short: shortCommit(treeOk().ref.commit) });
    const share = await within(await waitFor(() => row())).findByRole('button', { name: fillSentence(DOCS_HEAD_TEXT.shareBusy, { state: updating }) });
    expect(share).toBeDisabled();
    expect(shownText(share)).toBe(updating);
    expect(labelInName(shownText(share), share.getAttribute('aria-label') ?? '')).toBe(true);
    expect(within(row()).queryByRole('button', { name: updating }), 'never the bare sentence').toBeNull();
    const exp = within(row()).getByRole('button', { name: fillSentence(DOCS_HEAD_TEXT.exportBusy, { state: updating }) });
    expect(exp).toBeDisabled();
    expect(labelInName(shownText(exp), exp.getAttribute('aria-label') ?? '')).toBe(true);
  });

  it('Open committed version, when offered, sits in the row: an icon beside its words, named as before (F1)', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md?ref=main', fakeLoaders({ tree: okTree(DRAFT_TREE) }));
    const link = await within(await waitFor(() => row())).findByRole('link', { name: DOCS_HEAD_TEXT.openCommitted });
    expect(link.closest('.docs-actions')?.parentElement).toBe(row());
    expect(shownText(link)).toBe(DOCS_HEAD_TEXT.openCommitted);
    expect(link.getAttribute('aria-label')).toBe(DOCS_HEAD_TEXT.openCommitted);
    expect(link.querySelector('.docs-action-words')?.textContent, 'its words hide under the container query').toBe(DOCS_HEAD_TEXT.openCommitted);
    expect(link.querySelector('svg[aria-hidden="true"]'), 'its icon').not.toBeNull();
  });

  it.each([
    ['a local ref ahead of origin', '/docs/demo/specs/a.md?ref=lane-a', aheadTree()],
    ['a modified draft', '/docs/demo/specs/a.md?ref=main', DRAFT_TREE],
  ])("on %s, GitHub's may-differ note is a marker: its words in its title and the link's description, read by a screen reader (F1)", async (_what, url, tree) => {
    atWidth(1280);
    open(url, fakeLoaders({ tree: okTree(tree) }));
    const gh = await within(await waitFor(() => row())).findByRole('link', { name: DOCS_HEAD_TEXT.github });
    const note = await waitFor(() => {
      const n = row().querySelector<HTMLElement>('.docs-action-note');
      if (n === null) throw new Error('no note');
      return n;
    });
    expect(note.getAttribute('title')).toBe(DOCS_HEAD_TEXT.githubMayDiffer);
    expect(note.querySelector('.sr-only')?.textContent, 'its words, for a screen reader').toBe(DOCS_HEAD_TEXT.githubMayDiffer);
    expect(shownText(note), 'only the marker is drawn').toBe('≠');
    expect(note.querySelector('[aria-hidden="true"]')?.textContent).toBe('≠');
    const described = gh.getAttribute('aria-describedby');
    expect(described).toBe(note.id);
    expect(document.getElementById(described ?? '')).toBe(note);
  });

  // Review 1697 F5 (Task C16, D-8139): a touch user has no hover, so a `title` never shows; under a coarse pointer the
  // note draws its words, as the head did before the marker, and the link is still described by them.
  it.each([
    ['a local ref ahead of origin', '/docs/demo/specs/a.md?ref=lane-a', aheadTree()],
    ['a modified draft', '/docs/demo/specs/a.md?ref=main', DRAFT_TREE],
  ])("on %s under a coarse pointer, GitHub's may-differ note shows its words, not a bare marker (review 1697 F5)", async (_what, url, tree) => {
    atWidth(1280, { coarse: true });
    open(url, fakeLoaders({ tree: okTree(tree) }));
    const gh = await within(await waitFor(() => row())).findByRole('link', { name: DOCS_HEAD_TEXT.github });
    const note = await waitFor(() => {
      const n = row().querySelector<HTMLElement>('.docs-action-note');
      if (n === null) throw new Error('no note');
      return n;
    });
    expect(shownText(note), 'its words are drawn').toBe(DOCS_HEAD_TEXT.githubMayDiffer);
    expect(note.textContent, 'no marker').not.toContain('≠');
    expect(gh.getAttribute('aria-describedby')).toBe(note.id);
  });

  it.each([
    ['a project', '/docs/demo'],
    ['a section', '/docs/demo/specs'],
    ['a directory', '/docs/demo/specs/d/'],
  ])('%s draws the same row, its truth line under it', async (_what, url) => {
    atWidth(1280);
    open(url, fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'd/x.md')] })) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.copyCommit });
    expect(rowOrder()).toEqual(['docs-back', 'docs-crumbs', 'docs-actions']);
    expect(row().nextElementSibling).toHaveClass('docs-truth');
  });

  it('the index draws the row with back and the crumbs, and no truth line', async () => {
    atWidth(1280);
    const f = fakeLoaders();
    f.projects.mockImplementation(async () => ({ s: 'unreachable' }));
    open('/docs', f);
    await waitFor(() => expect(rowOrder()).toEqual(['docs-back', 'docs-crumbs']));
    expect(head().querySelector('.docs-truth')).toBeNull();
  });

  it('the via sentence, the one part of the line that may be cut, carries its whole words in its title (F2)', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    const via = head().querySelector<HTMLElement>(':scope > .docs-truth .docs-truth-via');
    expect(via).not.toBeNull();
    expect(via?.textContent).not.toBe('');
    expect(via?.getAttribute('title')).toBe(via?.textContent);
  });

  it.each([
    ['a project', '/docs/demo'],
    ['a section', '/docs/demo/specs'],
    ['a directory', '/docs/demo/specs/d/'],
  ])('below 600 px %s draws the head as main draws it: the crumbs row, the truth line, then the actions in words (F2(b))', async (_what, url) => {
    atWidth(412);
    open(url, fakeLoaders({ tree: okTree(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'd/x.md')] })) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.copyCommit });
    expect(document.querySelector('.docs-full'), 'no desk head below 600 px').toBeNull();
    expect([...head().children].map((c) => c.className)).toEqual(['docs-head-bar', 'docs-truth', 'docs-actions']);
    expect([...row().children].map((c) => c.className.split(' ')[0])).toEqual(['docs-back', 'docs-crumbs']);
    const gh = within(head()).getByRole('link', { name: DOCS_HEAD_TEXT.github });
    expect(gh.textContent, 'main\'s words').toBe(DOCS_HEAD_TEXT.github);
    expect(gh.getAttribute('aria-label')).toBeNull();
    expect(head().querySelector('.docs-action-words')).toBeNull();
  });

  it('fullHeadFormFor: the row at 600 px and wider, main\'s stacked head below it (F2(b))', () => {
    expect(fullHeadFormFor(false)).toBe('row');
    expect(fullHeadFormFor(true)).toBe('stacked');
  });

  it('every crumb that can shorten carries its whole name in its title, the page\'s own included (F5)', async () => {
    atWidth(1280);
    const tree = treeOk({ entries: [entry('specs', 'd/x.md')] });
    open('/docs/demo/specs/d/x.md', fakeLoaders({ tree: okTree(tree) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    const crumbs = [...row().querySelectorAll<HTMLElement>('.docs-crumb, .docs-crumb-here')];
    expect(crumbs.map((c) => c.textContent)).toEqual(['Docs', 'demo', 'specs', 'd', 'x.md']);
    expect(crumbs.map((c) => c.getAttribute('title'))).toEqual(crumbs.map((c) => c.textContent));
  });

  it('GitHub\'s refusal in the row carries its whole words in its title, since the row may cut it (F5)', async () => {
    atWidth(1280);
    const tree = { ...treeOk(), github: { state: 'named' as const, slug: 'not a slug' } };
    open('/docs/demo/specs/a.md', fakeLoaders({ tree: okTree(tree) }));
    const off = await waitFor(() => {
      const el = row().querySelector<HTMLElement>('.docs-actions > .docs-action-off');
      if (el === null) throw new Error('no refusal');
      return el;
    });
    expect(off.textContent).toMatch(/^View on GitHub: /);
    expect(off.getAttribute('title')).toBe(off.textContent);
  });

  it('every fact the truth line says, it still says: the ref, the commit, copy commit, how the ref was chosen and the chip', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md', fakeLoaders());
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    const truth = head().querySelector(':scope > .docs-truth') as HTMLElement;
    for (const part of ['.docs-truth-ref', '.docs-truth-commit', '.docs-copy', '.docs-truth-via', '.docs-truth-source', '.docs-fresh']) {
      expect(truth.querySelector(part), part).not.toBeNull();
    }
  });
});

// Fix round 2 (D-8101): the order in which the row gives way. jsdom lays nothing out, so a fake ResizeObserver reports the
// row once and the page's crumb reads as cut or whole by the stage the row stands at; the pixels are the browser file's.
describe('the desk row gives way in order: the words, then the middle crumbs (fix round 2)', () => {
  const DEEP = treeOk({ entries: [entry('specs', 'd/e/x.md')] });

  /** A ResizeObserver that reports its element once, a microtask after `observe`, as an engine reports a first size. */
  class OnceObserver {
    private readonly cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) { this.cb = cb; }
    observe(): void { queueMicrotask(() => this.cb([], this as unknown as ResizeObserver)); }
    unobserve(): void {}
    disconnect(): void {}
  }

  /** Lays the row out so that the page's name is whole only when `whole(wordsOff, folded)` says so. */
  function layOut(whole: (wordsOff: boolean, folded: boolean) => boolean): void {
    vi.stubGlobal('ResizeObserver', OnceObserver);
    const rowOf = (e: Element): Element | null => e.closest('.docs-head-bar');
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      const r = rowOf(this);
      if (!this.classList.contains('docs-crumb-here') || r === null) return 0;
      return whole(r.getAttribute('data-words') === 'off', r.querySelector('.docs-crumbs-more') !== null) ? 40 : 120;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('docs-crumb-here') ? 60 : 900;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 10, 44));
  }

  it('the crumbs tell docs.css how many are drawn, the `…` button counted: every crumb at a desk, three folded', async () => {
    atWidth(1280);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    const nav = (): HTMLElement => row().querySelector<HTMLElement>('.docs-crumbs')!;
    expect(nav().style.getPropertyValue('--docs-crumbs-n')).toBe('6');
    cleanup();
    atWidth(768);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    expect(row().querySelector('.docs-crumbs-more')).not.toBeNull();
    expect(nav().style.getPropertyValue('--docs-crumbs-n')).toBe('3');
  });

  it('a row that is never measured (no ResizeObserver) keeps the words and every crumb', async () => {
    atWidth(1280);
    vi.stubGlobal('ResizeObserver', undefined);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    expect(row().getAttribute('data-words')).toBeNull();
    expect(row().querySelector('.docs-crumbs-more')).toBeNull();
  });

  it('a name cut by a fraction of a pixel is not whole: its text is measured against its box, past the integer widths', async () => {
    atWidth(1280);
    layOut(() => true);
    // The integer widths agree (whole), but with the words shown the text runs half a pixel past its box, which still
    // draws the ellipsis; with them hidden it fits.
    const rangeRect = vi.fn(function (this: Range) {
      const row = (this.startContainer as Element).closest?.('.docs-head-bar');
      return new DOMRect(0, 0, row?.getAttribute('data-words') === 'off' ? 10 : 10.5, 20);
    });
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: rangeRect });
    try {
      open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
      await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
      await waitFor(() => expect(row().getAttribute('data-words')).toBe('off'));
      expect(row().querySelector('.docs-crumbs-more')).toBeNull();
      expect(rangeRect).toHaveBeenCalled();
    } finally {
      delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
    }
  });

  it.each([
    ['the name is whole with the words', () => true, null, false],
    ['the name is whole only as icons: the words hide first, every crumb still drawn', (off: boolean) => off, 'off', false],
    ['the name is whole only with the crumbs folded: the words hide, then the middle crumbs fold', (off: boolean, folded: boolean) => off && folded, 'off', true],
    ['the name is never whole: the words hide and the crumbs fold, and the rest is the stylesheet\'s', () => false, 'off', true],
  ] as const)('%s', async (_what, whole, words, folded) => {
    atWidth(1280);
    layOut(whole);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    await waitFor(() => expect(row().getAttribute('data-words')).toBe(words));
    await waitFor(() => expect(row().querySelector('.docs-crumbs-more') !== null).toBe(folded));
    // Whatever the stage, each action keeps its name.
    expect(within(row()).getByRole('button', { name: DOCS_HEAD_TEXT.share })).toBeInTheDocument();
    expect(within(row()).getByRole('link', { name: DOCS_HEAD_TEXT.github })).toBeInTheDocument();
  });

  // The fourth stage (native Docs reader wave 73, fix round 2; the coordinator's ruling): when the name is not whole with every
  // action an icon and the crumbs folded, Open in browser leaves the row for the end of the truth line, in its words, before the
  // name gives way. It is the same one anchor at every stage: never two, never none.
  it.each([
    ['the name is whole with the crumbs folded: Open in browser stays in the row', (off: boolean, folded: boolean) => off && folded, 'row'],
    ['the name is never whole: Open in browser moves to the end of the truth line, in its words', () => false, 'truth'],
  ] as const)('%s', async (_what, whole, where) => {
    atWidth(1280);
    layOut(whole);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    await waitFor(() => expect(row().querySelector('.docs-crumbs-more')).not.toBeNull());
    const name = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;
    await waitFor(() => expect(head().querySelectorAll(where === 'row' ? '.docs-head-bar .docs-open-in-browser' : '.docs-truth .docs-open-in-browser')).toHaveLength(1));
    const links = screen.getAllByRole('link', { name });
    expect(links, 'one anchor in the document').toHaveLength(1);
    const a = links[0]!;
    expect(a).toHaveAttribute('href', '/docs/demo/specs/d/e/x.md');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    if (where === 'row') {
      expect(a.closest('.docs-head-bar .docs-actions')).not.toBeNull();
      expect(head().querySelector('.docs-truth .docs-open-in-browser')).toBeNull();
    } else {
      const truth = head().querySelector<HTMLElement>(':scope > .docs-truth')!;
      expect(a.parentElement, 'on the truth line').toBe(truth);
      expect(truth.lastElementChild, 'at its end').toBe(a);
      expect(a.textContent, 'in its words').toBe(DOCS_HEAD_TEXT.openInBrowser + ' ↗');
      expect(row().querySelector('.docs-open-in-browser'), 'none left in the row').toBeNull();
      // The row's other actions stay where they were.
      expect(within(row()).getByRole('button', { name: DOCS_HEAD_TEXT.share })).toBeInTheDocument();
    }
  });

  // The focus carry (native Docs reader wave 75, review 4432 F1 and F2): the focus goes with Open in browser across the stage's
  // own move, the anchor leaving the row and arriving on the truth line (or back) in one commit, and nowhere else. Focus the
  // user put on another control stays there, and an anchor that left for any other reason hands nothing to the next one.
  const OPEN_NAME = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;

  it.each([
    ['Open in browser held the focus when the listing took it away', true],
    ['the control: Open in browser never held the focus', false],
  ] as const)('a navigation that moves no focus, to a listing and back to a document, leaves the focus on back: %s (F1)', async (_what, focusedFirst) => {
    atWidth(1280);
    layOut(() => false);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    await waitFor(() => expect(head().querySelectorAll('.docs-truth .docs-open-in-browser')).toHaveLength(1));
    if (focusedFirst) {
      const a = screen.getByRole('link', { name: OPEN_NAME });
      a.focus();
      expect(document.activeElement, 'the anchor holds the focus').toBe(a);
    }
    // As the browser's Back does: the address changes and nothing moves the focus. A listing has no address to open in a
    // browser, so the anchor goes while it may hold the focus.
    act(() => { navigate('/docs/demo/specs/d/e'); });
    await waitFor(() => expect(head().querySelector('.docs-open-in-browser')).toBeNull());
    const back = within(row()).getByRole('button', { name: DOCS_HEAD_TEXT.back });
    back.focus();
    act(() => { navigate('/docs/demo/specs/d/e/x.md'); });
    await waitFor(() => expect(head().querySelectorAll('.docs-truth .docs-open-in-browser')).toHaveLength(1));
    expect(document.activeElement, 'the focus stays where the user put it').toBe(back);
  });

  /** A ResizeObserver the case drives: it reports the row's width when the case says, as an engine reports a resize. */
  type Report = (entries: { readonly contentRect: { readonly width: number } }[]) => void;
  let report: Report | null = null;
  class DrivenObserver {
    constructor(cb: Report) { report = cb; }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  it.each([
    ['Open in browser holds the focus: the focus goes with it, there and back', 'open'],
    ['Share holds the focus: the focus stays on Share, there and back', 'share'],
  ] as const)('a resize moves Open in browser to the end of the truth line and back. %s (F2)', async (_what, holder) => {
    atWidth(1280);
    let short = false;
    layOut(() => !short);
    vi.stubGlobal('ResizeObserver', DrivenObserver);
    open('/docs/demo/specs/d/e/x.md', fakeLoaders({ tree: okTree(DEEP) }));
    const share = await within(row()).findByRole('button', { name: DOCS_HEAD_TEXT.share });
    await waitFor(() => expect(share).toBeEnabled());
    await waitFor(() => expect(row().querySelectorAll('.docs-open-in-browser')).toHaveLength(1));
    const held = (): Element | null => (holder === 'share' ? share : head().querySelector('.docs-open-in-browser'));
    (held() as HTMLElement).focus();
    expect(document.activeElement, 'wide: the control holds the focus').toBe(held());
    const resize = (width: number, narrow: boolean): void => {
      short = narrow;
      act(() => report!([{ contentRect: { width } }]));
    };
    resize(600, true);
    expect(head().querySelectorAll('.docs-truth .docs-open-in-browser'), 'short: on the truth line').toHaveLength(1);
    expect(row().querySelector('.docs-open-in-browser'), 'short: none in the row').toBeNull();
    expect(document.activeElement, 'short: the focus is where it belongs').toBe(held());
    resize(900, false);
    expect(row().querySelectorAll('.docs-open-in-browser'), 'wide again: in the row').toHaveLength(1);
    expect(head().querySelector('.docs-truth .docs-open-in-browser'), 'wide again: none on the truth line').toBeNull();
    expect(document.activeElement, 'wide again: the focus is where it belongs').toBe(held());
  });
});

// Reader mode's entry on the desk head (native Docs reader, reader-mode plan Task XR1.5, spec 2026-11-20 section 3.1): the FIRST
// action of the row, the word with an icon, an icon after the row's first stage as its neighbours are, drawn only while the
// context offers it (a ready frame outside the plain view). The head is drawn on its own over a stand-in context: the real
// context's offer is `readerModeOffered`'s (reader-mode-policy.test.ts), and the real frame's ready is reader-mode.test.tsx's.
describe('the desk head draws Reader mode (X6 XR1.5)', () => {
  function readerCtx(o: { readonly offered: boolean; readonly enter?: ReaderModeContextValue['enter'] }): ReaderModeContextValue {
    return { state: READER_MODE_OFF, offered: o.offered, enter: o.enter ?? vi.fn() } as unknown as ReaderModeContextValue;
  }
  function leafVisit(): { readonly tree: ReturnType<typeof treeOk>; readonly visit: DocsVisit } {
    const tree = treeOk({ entries: [entry('specs', 'd/e/x.md')] });
    const visit: DocsVisit = {
      tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
      file: { s: 'none' }, freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
      ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    };
    return { tree, visit };
  }
  function drawHead(ctx: ReaderModeContextValue | null, plainView = false): void {
    const { tree, visit } = leafVisit();
    const head = <DocsHead page={pageAt('/docs/demo/specs/d/e/x.md')} visit={visit} tree={tree} plainView={plainView} />;
    render(ctx === null ? head : <ReaderModeContext value={ctx}>{head}</ReaderModeContext>);
  }
  const actions = (): HTMLElement => row().querySelector<HTMLElement>(':scope > .docs-actions')!;

  /** Lays the row out so that the page's name is whole only once the other actions' words are hidden (`words: 'others'`: the
   *  row's first stage, with Reader mode's own word still drawn), or only once Reader mode's word is hidden too (`'all'`: the
   *  next step), or never (`'never'`: the fold). */
  function wholeOnlyAsIcons(words: 'others' | 'all' | 'never' = 'others'): void {
    class OnceObserver {
      private readonly cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) { this.cb = cb; }
      // A first size, as an engine reports one: the row is probed by it (a head drawn on its own has no later change).
      observe(): void {
        queueMicrotask(() => this.cb([{ contentRect: { width: 900 } } as ResizeObserverEntry], this as unknown as ResizeObserver));
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', OnceObserver);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      const r = this.closest('.docs-head-bar');
      if (!this.classList.contains('docs-crumb-here') || r === null) return 0;
      const fits = words === 'never' ? false
        : r.getAttribute('data-words') === 'off' && (words === 'others' || r.getAttribute('data-reader-word') === 'off');
      return fits ? 40 : 120;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('docs-crumb-here') ? 60 : 900;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 10, 44));
  }

  it('desk head: Reader mode leads the actions row, a word at stage 0 and an icon after', async () => {
    atWidth(1280);
    const enter = vi.fn();
    drawHead(readerCtx({ offered: true, enter }));
    const first = actions().firstElementChild as HTMLElement;
    // The first action, ahead of GitHub, Share and Export: the word beside a book's icon, named as it is worded.
    expect(first.tagName).toBe('BUTTON');
    expect(first.getAttribute('aria-label')).toBe(READER_MODE_TEXT.enter);
    // Its word is its own span, `.docs-reader-words`: the row's first stage hides `.docs-action-words`, and this one stays.
    expect(first.querySelector('.docs-reader-words')?.textContent).toBe(READER_MODE_TEXT.enter);
    expect(first.querySelector('.docs-action-words'), 'its word is not the neighbours\' kind').toBeNull();
    expect(shownText(first)).toBe(READER_MODE_TEXT.enter);
    expect(labelInName(shownText(first), first.getAttribute('aria-label') ?? '')).toBe(true);
    expect(first.querySelector('svg[aria-hidden="true"]'), 'its icon').not.toBeNull();
    expect(row().getAttribute('data-words'), 'stage 0 shows the words').toBeNull();
    expect(screen.getByRole('link', { name: DOCS_HEAD_TEXT.github }), 'GitHub follows it').toBeInTheDocument();
    expect(head().querySelectorAll('.docs-actions'), 'one actions group, in the row').toHaveLength(1);
    fireEvent.click(first);
    expect(enter).toHaveBeenCalledTimes(1);
    expect(enter).toHaveBeenCalledWith('button');
    // The row's first stage hides its neighbours' words (`data-words`) and keeps this action's icon, name, place and word.
    cleanup();
    wholeOnlyAsIcons();
    drawHead(readerCtx({ offered: true }));
    await waitFor(() => expect(row().getAttribute('data-words')).toBe('off'));
    const icon = actions().firstElementChild as HTMLElement;
    expect(icon.getAttribute('aria-label')).toBe(READER_MODE_TEXT.enter);
    expect(icon.querySelector('svg[aria-hidden="true"]'), 'the icon stays').not.toBeNull();
    expect(within(row()).getByRole('button', { name: READER_MODE_TEXT.enter })).toBe(icon);
    expect(within(row()).getByRole('link', { name: DOCS_HEAD_TEXT.github }), 'its neighbours keep their names').toBeInTheDocument();
    expect(row().getAttribute('data-reader-word'), 'its own word is still asked for at the first stage').toBeNull();
    expect(row().getAttribute('data-fold')).toBeNull();
  });

  it('desk head: Reader mode keeps its word through the row\'s first stage and gives way at the next, then the crumbs fold', async () => {
    atWidth(1280);
    // The name is whole once the neighbours' words are hidden: the first stage, the word kept.
    wholeOnlyAsIcons('others');
    drawHead(readerCtx({ offered: true }));
    await waitFor(() => expect(row().getAttribute('data-words')).toBe('off'));
    expect(row().getAttribute('data-reader-word'), 'the word is kept').toBeNull();
    expect(row().getAttribute('data-fold')).toBeNull();
    cleanup();
    vi.restoreAllMocks();
    // The name is whole only once Reader mode's word is hidden too: the same first stage, with its word given up.
    wholeOnlyAsIcons('all');
    drawHead(readerCtx({ offered: true }));
    await waitFor(() => expect(row().getAttribute('data-reader-word')).toBe('off'));
    expect(row().getAttribute('data-words')).toBe('off');
    expect(row().getAttribute('data-fold'), 'the crumbs are not folded for a word').toBeNull();
    expect(within(row()).getByRole('button', { name: READER_MODE_TEXT.enter }), 'its name stays').toBeInTheDocument();
    cleanup();
    vi.restoreAllMocks();
    // Nothing fits: the last stage, with the word given up and the crumbs folded.
    wholeOnlyAsIcons('never');
    drawHead(readerCtx({ offered: true }));
    await waitFor(() => expect(row().getAttribute('data-fold')).toBe(''));
    expect(row().getAttribute('data-reader-word')).toBe('off');
    cleanup();
    vi.restoreAllMocks();
    // A row with no Reader mode action behaves as it did: the stage it stops at needs no second try.
    wholeOnlyAsIcons('others');
    drawHead(null);
    await waitFor(() => expect(row().getAttribute('data-words')).toBe('off'));
    expect(row().getAttribute('data-reader-word'), 'no Reader mode action, nothing to give up').toBeNull();
    expect(within(row()).queryByRole('button', { name: READER_MODE_TEXT.enter })).toBeNull();
  });

  it('desk head: every action shown as an icon keeps its name and its tooltip', async () => {
    atWidth(1280);
    // The row's actions on a draft leaf: GitHub, Share, Export, Open committed version and Open in browser (native Docs reader wave
    // 73, last). Each is named, and its name is also its tooltip, so the icon that is left once the words give way still says what it
    // is on hover.
    open('/docs/demo/specs/a.md?ref=main', fakeLoaders({ tree: okTree(DRAFT_TREE) }));
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    const names = (): string[] => [...row().querySelectorAll<HTMLElement>(':scope > .docs-actions > a, :scope > .docs-actions > button')]
      .map((c) => c.getAttribute('aria-label') ?? '');
    expect(names()).toEqual([
      DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.export, DOCS_HEAD_TEXT.openCommitted, DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS,
      DOCS_HEAD_TEXT.more,
    ]);
    for (const c of row().querySelectorAll<HTMLElement>(':scope > .docs-actions > a, :scope > .docs-actions > button')) {
      const name = c.getAttribute('aria-label') ?? '';
      expect(c.querySelector('svg[aria-hidden="true"]'), `${name}: an icon`).not.toBeNull();
      expect(c.getAttribute('title'), `${name}: its tooltip is its name`).toBe(name);
    }
    // Reader mode, the row's first action, the same.
    cleanup();
    drawHead(readerCtx({ offered: true }));
    const reader = actions().firstElementChild as HTMLElement;
    expect(reader.getAttribute('aria-label')).toBe(READER_MODE_TEXT.enter);
    expect(reader.getAttribute('title'), 'Reader mode: its tooltip is its name').toBe(READER_MODE_TEXT.enter);
  });

  it('desk head: no two actions of the row share a glyph', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md?ref=main', fakeLoaders({ tree: okTree(DRAFT_TREE) }));
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    const glyphs = (): string[] => [...row().querySelectorAll<HTMLElement>(':scope > .docs-actions > a, :scope > .docs-actions > button')]
      .map((c) => c.querySelector('svg')?.innerHTML ?? '');
    const drawn = glyphs();
    // GitHub, Share, Export, Open committed version, Open in browser and Page details: six glyphs, each drawn (an empty one would
    // pass the no-twice check below by being alone).
    expect(drawn).toHaveLength(6);
    expect(drawn.filter((g) => g === ''), 'every action draws a glyph').toEqual([]);
    cleanup();
    drawHead(readerCtx({ offered: true }));
    const reader = actions().firstElementChild!.querySelector('svg')!.innerHTML;
    expect(reader, 'Reader mode draws a glyph').not.toBe('');
    expect([...drawn, reader].filter((g, i, all) => all.indexOf(g) !== i), 'no glyph twice').toEqual([]);
  });

  it('desk head: Open in browser is its own glyph in the row, its name its tooltip, and no words there', async () => {
    atWidth(1280);
    open('/docs/demo/specs/a.md?ref=main', fakeLoaders({ tree: okTree(DRAFT_TREE) }));
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    const name = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;
    const link = within(row()).getByRole('link', { name });
    expect(link.parentElement, 'one of the row actions').toBe(row().querySelector(':scope > .docs-actions'));
    expect(link.getAttribute('title'), 'its tooltip is its name').toBe(name);
    expect(link.querySelector('svg[aria-hidden="true"]'), 'an icon').not.toBeNull();
    // In the row it is the glyph alone (fix round 2): its words would take the room its neighbours' words have at 1440 x 900.
    // They show on the truth line, where the row's last stage moves it.
    expect(link.querySelector('.docs-action-words'), 'no words in the row').toBeNull();
    expect(link.textContent, 'nothing drawn but the glyph').toBe('');
    // Its glyph is its own: no other action of the row draws it.
    const glyph = link.querySelector('svg')!.innerHTML;
    const others = [...row().querySelectorAll<HTMLElement>(':scope > .docs-actions > a, :scope > .docs-actions > button')]
      .filter((c) => c !== link).map((c) => c.querySelector('svg')?.innerHTML ?? '');
    expect(others).toHaveLength(5);
    expect(others).not.toContain(glyph);
  });

  it('desk head: no Reader mode on the plain view or before ready', async () => {
    atWidth(1280);
    // The context says what is offered: `false` on the plain view and before the frame is ready.
    drawHead(readerCtx({ offered: false }));
    expect(within(row()).queryByRole('button', { name: READER_MODE_TEXT.enter })).toBeNull();
    cleanup();
    drawHead(readerCtx({ offered: false }), true);
    expect(within(row()).queryByRole('button', { name: READER_MODE_TEXT.enter })).toBeNull();
    expect(head().querySelector('[data-plain-note]'), 'the plain view is the one drawn').not.toBeNull();
    cleanup();
    // No Docs screen around the head: no context, and so no entry.
    drawHead(null);
    expect(within(row()).queryByRole('button', { name: READER_MODE_TEXT.enter })).toBeNull();
    expect(screen.getByRole('link', { name: DOCS_HEAD_TEXT.github })).toBeInTheDocument();
    cleanup();
    // The whole screen with no reader mounted: the frame never ready, so the entry is not drawn.
    open('/docs/demo/specs/a.md', fakeLoaders());
    await waitFor(() => expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.export })).toBeEnabled());
    expect(screen.queryByRole('button', { name: READER_MODE_TEXT.enter })).toBeNull();
  });
});
