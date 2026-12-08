// The session document drawer (spec 2026-11-30 4.3, 5.3, 5.4, 6.1, 6.3, 7.1-7.4; plan build wave 2, Task 2.5): the real `DocsScreen`
// in the `stops` Sheet, under the drawer's own Docs host, with fixture loaders and a fake reader mount (the shape of
// `docs-host-provided.test.tsx`). Placeholders only: project `demo`.
//
// Mutation table (each break, alone, and the cases that go red):
//   (a) `DocsDrawer` drops its `DocsHostContext` provider (the subtree resolves the browser adapter by default): seven red, "opens at the
//       given address and fragment", "a link followed inside it ... writes no browser history", "the title follows the address",
//       "the fragment arm's href", "Open in browser", "with a figure reported open", "unmounts the Sheet"
//   (b) `DocsScreen` gives `DocsReading` its portal on the drawer (`portal={true}`) ................... "the external-link sheet portals to the body"
//   (c) the give-back ignores `suspended` (`returnFocus` answers the opener, here connected) .......... "unmounts the Sheet, leaves focus on ..."
// WHAT JSDOM CANNOT SAY: layout and stacking. The sizing chain (`docsDrawer.css`), a sheet's panel laid out over the viewport, and
// the scroll containment are Task 2.7's, in Chrome.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocPin, DocsTreeOk } from '../../shared/docs';
import { DocsDrawer, type DocsDrawerOpen, type DocsDrawerTestSeam } from '../src/docs/DocsDrawer';
import { DRAWER_WORDS, drawerTitle } from '../src/docs/docsDrawerWords';
import type { DrawerDocsHost } from '../src/docs/drawerDocsHost';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { DOCS_HEAD_TEXT } from '../src/docs/docsText';
import { DOCS_COMPACT_QUERY } from '../src/docs/DocsHead';
import type { DocsFileAnswer } from '../src/docs/failures';
import { READER_LAYOUT_TEXT, READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import { READER_SHEET_TEXT } from '../src/docs/reader/readerText';
import { readerModeHandle } from '../src/docs/readerModeHandle';
import { setReaderLayoutAddress } from '../src/docs/reader/layoutPref';
import { resetReaderOnlyForTests } from '../src/docs/readerHistory';
import { clearAuthLost } from '../src/lib/auth';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';

// The drawer's host, caught as the drawer builds it, so a case can drive a member the screen's own controls never reach (a follow to
// an address that is not a Docs page). Everything else passes through to the real hook.
const caught = vi.hoisted(() => ({
  host: null as null | { follow(href: string): void; back(): void; writeFragment(id: string | null): void; incomingFragment(): string | null },
}));
vi.mock('../src/docs/drawerDocsHost', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/docs/drawerDocsHost')>();
  return {
    ...real,
    useDrawerDocsHost: (o: Parameters<typeof real.useDrawerDocsHost>[0]): DrawerDocsHost => {
      const r = real.useDrawerDocsHost(o);
      caught.host = r.host;
      return r;
    },
  };
});

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};

/** A `ReaderDeps` whose mount records its input, reports ready, and hands back a handle with a `closeOverlay` spy. */
function readerSpy(): { readonly reader: ReaderDeps; readonly inputs: ReaderMountInput[]; readonly closeOverlay: ReturnType<typeof vi.fn> } {
  const inputs: ReaderMountInput[] = [];
  const closeOverlay = vi.fn();
  const handle = { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), closeOverlay, seed: { hosted: false as const }, follow: vi.fn() };
  return {
    inputs,
    closeOverlay,
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => RENDERED),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); input.onReady(); return handle as unknown as ReaderMount; }),
      images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    },
  };
}

function fileAs(path: string, text: string): DocsFileAnswer {
  const r = fileResponse(text);
  return { s: 'ok', value: { ...r, contentClass: 'markdown', show: { ...r.show, path, size: text.length } } };
}

function docsLoaders(): FakeLoaders {
  const tree: DocsTreeOk = treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md')] });
  const files: Readonly<Record<string, DocsFileAnswer>> = {
    'a.md': fileAs('a.md', '# A\n\n## Sec\n\n[to b](b.md)\n\n[jump](#sec)\n\n[away](https://other.example/x)\n'), 'b.md': fileAs('b.md', '# B\n'),
  };
  const f = fakeLoaders({ tree: okTree(tree) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
  return f;
}

const AT = '/docs/demo/specs/a.md';
const SESSION = '/sessions/s-1';

const calls = { onClose: vi.fn(), onLeave: vi.fn() };

interface HarnessProps {
  readonly href?: string;
  readonly opener?: HTMLElement | null;
  readonly suspended?: boolean;
  readonly fallback?: () => HTMLElement | null;
  readonly again?: string;
  readonly seam: DocsDrawerTestSeam;
}

/** The drawer as the session screen holds it: its own `open`, which a close clears. While `suspended`, a stand-in for the sign-in
 *  cover's field is drawn in the same render, and takes focus as it mounts. */
function Harness(p: HarnessProps): ReactNode {
  const [open, setOpen] = useState<DocsDrawerOpen | null>({ token: 't1', href: p.href ?? AT, opener: p.opener ?? null });
  // A second opening under the same token (the drawer reused): a new `open` object at `again`, as the session's hook makes it.
  const [seenAgain, setSeenAgain] = useState(p.again);
  if (p.again !== seenAgain) {
    setSeenAgain(p.again);
    if (p.again !== undefined) setOpen((o) => (o === null ? o : { ...o, href: p.again! }));
  }
  return (
    <>
      {p.suspended === true && <input data-testid="signin" autoFocus />}
      <DocsDrawer
        open={open} suspended={p.suspended === true}
        onClose={() => { calls.onClose(); setOpen(null); }}
        onLeave={calls.onLeave}
        fallbackFocus={p.fallback ?? (() => null)}
        testSeam={p.seam}
      />
    </>
  );
}

function renderDrawer(over: Partial<HarnessProps> = {}, loaders: FakeLoaders = docsLoaders(), reader: ReaderDeps | null = null) {
  const seam: DocsDrawerTestSeam = { loaders: loaders.loaders, parser, reader };
  const ui = (extra: Partial<HarnessProps>): ReactNode => <Harness seam={seam} {...over} {...extra} />;
  const view = render(ui({}));
  return { ...view, loaders, rerenderWith: (extra: Partial<HarnessProps>) => { view.rerender(ui(extra)); } };
}

beforeEach(() => {
  calls.onClose.mockClear();
  calls.onLeave.mockClear();
  caught.host = null;
  history.replaceState(null, '', SESSION);
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
});

const ORIGINAL_HEIGHT = window.innerHeight;
afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setReaderLayoutAddress(null);
  resetReaderOnlyForTests();
  document.body.replaceChildren();
  Object.defineProperty(window, 'innerHeight', { value: ORIGINAL_HEIGHT, configurable: true, writable: true });
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
  history.replaceState(null, '', '/');
});

const dialogNamed = (name: string): Promise<HTMLElement> => screen.findByRole('dialog', { name });
const openInBrowser = (): HTMLElement => screen.getByRole('link', { name: DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS });

describe('the drawer opens at its address, named by the page', () => {
  it('opens at the given address and fragment, the dialog named by the document\'s file name', async () => {
    renderDrawer({ href: `${AT}#sec` });
    const dialog = await dialogNamed('a.md');
    expect(await within(dialog).findByRole('heading', { name: 'A' })).toBeInTheDocument();
    // The fragment it opened with is the first explicit place (Open in browser carries it).
    await waitFor(() => expect(openInBrowser().getAttribute('href')).toBe(`${AT}#sec`));
    expect(dialog.hasAttribute('data-sheet-stops')).toBe(true);
    expect(dialog.querySelector('[data-docs-drawer]')).not.toBeNull();
    expect(location.pathname, 'the session\'s address is not touched').toBe(SESSION);
  });

  it.each([
    ['a document', '/docs/demo/specs/a.md', 'a.md'],
    ['a document with a query', '/docs/demo/specs/dir/c.md?ref=ws/a', 'c.md'],
    ['a directory', '/docs/demo/specs/dir/', 'dir'],
    ['a section', '/docs/demo/specs', 'specs'],
    ['a project', '/docs/demo', 'demo'],
    ['the index', '/docs', DRAWER_WORDS.fallbackTitle],
    ['an address the reader would refuse', '/not-docs/x', DRAWER_WORDS.fallbackTitle],
  ])('drawerTitle names %s', (_what, address, want) => {
    expect(drawerTitle(address)).toBe(want);
  });

  it('with the bar\'s words from the words file: Expand at rest, then Collapse, then Close', async () => {
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    expect(dialog.getAttribute('data-stop')).toBe('rest');
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.expand }));
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(within(dialog).getByRole('button', { name: DRAWER_WORDS.collapse })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: DRAWER_WORDS.close })).toBeInTheDocument();
  });

  it('opens expanded, with no Collapse, when rest would be under 320 px', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true, writable: true });
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(within(dialog).queryByRole('button', { name: DRAWER_WORDS.expand })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: DRAWER_WORDS.collapse })).toBeNull();
  });

  it('with the keyboard up, rest is too short by the height less the inset, as the arm sizes it: expanded, no Collapse (F11)', async () => {
    // 768 px less a 300 px keyboard leaves 468: rest would be 0.66 x 468 = 309 px, under 320. Without the inset it is 507.
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true, writable: true });
    Object.defineProperty(window, 'visualViewport', {
      value: { height: 468, offsetTop: 0, addEventListener() {}, removeEventListener() {} }, configurable: true,
    });
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await waitFor(() => expect(dialog.style.bottom).toBe('300px'));
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(within(dialog).queryByRole('button', { name: DRAWER_WORDS.collapse })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: DRAWER_WORDS.expand })).toBeNull();
  });

  it('opened with the keyboard up on a window too short for rest, it keeps expanded when the keyboard goes down', async () => {
    // The opening reads the inset before it stores its stop: 768 px less a 300 px keyboard stores expanded, as a window too
    // short at open does, so the keyboard going down leaves the drawer where it opened (Collapse now offered), never at rest.
    const listeners: Array<() => void> = [];
    const vv = { height: 468, offsetTop: 0, addEventListener(_t: string, f: () => void) { listeners.push(f); }, removeEventListener() {} };
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true, writable: true });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await waitFor(() => expect(dialog.style.bottom).toBe('300px'));
    vv.height = 768;
    act(() => { for (const f of listeners) f(); });
    await waitFor(() => expect(dialog.style.bottom).toBe('0px'));
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(within(dialog).getByRole('button', { name: DRAWER_WORDS.collapse })).toBeTruthy();
  });

  it('follows the keyboard: the panel\'s bottom sits on the inset the visual viewport reports', async () => {
    Object.defineProperty(window, 'visualViewport', {
      value: { height: window.innerHeight - 300, offsetTop: 0, addEventListener() {}, removeEventListener() {} }, configurable: true,
    });
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await waitFor(() => expect(dialog.style.bottom).toBe('300px'));
  });
});

describe('the drawer\'s subtree resolves the drawer\'s host', () => {
  it('a link followed inside it follows in the drawer and writes no browser history', async () => {
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await userEvent.click(await within(dialog).findByRole('link', { name: 'to b' }));
    expect(await within(dialog).findByRole('heading', { name: 'B' })).toBeInTheDocument();
    expect(push, 'the browser\'s history is not pushed').not.toHaveBeenCalled();
    expect(replace, 'the browser\'s history is not replaced').not.toHaveBeenCalled();
    expect(location.pathname, 'the session\'s location is unchanged').toBe(SESSION);
  });

  it('a second opening under the same token shows its document and keeps the first one behind it', async () => {
    const view = renderDrawer();
    await dialogNamed('a.md');
    view.rerenderWith({ again: '/docs/demo/specs/b.md' });
    const dialog = await dialogNamed('b.md');
    expect(await within(dialog).findByRole('heading', { name: 'B' })).toBeInTheDocument();
    act(() => { caught.host!.back(); });
    expect(await dialogNamed('a.md'), 'one step back reaches the first document').toBeInTheDocument();
  });

  it('the title follows the address after a followed link', async () => {
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await userEvent.click(await within(dialog).findByRole('link', { name: 'to b' }));
    await dialogNamed('b.md');
    expect(screen.queryByRole('dialog', { name: 'a.md' })).toBeNull();
  });

  it('the fragment arm\'s href is the drawer\'s address plus the fragment, not the session\'s', async () => {
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    const jump = await within(dialog).findByRole('link', { name: 'jump' });
    expect(jump.getAttribute('href')).toBe(`${AT}#sec`);
    expect(location.pathname).toBe(SESSION);
  });

  it('Open in browser is the drawer\'s document: its query and its explicit place', async () => {
    renderDrawer({ href: `${AT}?ref=ws/a#sec` });
    const dialog = await dialogNamed('a.md');
    await within(dialog).findByRole('heading', { name: 'A' });
    await waitFor(() => expect(openInBrowser().getAttribute('href')).toBe(`${AT}?ref=ws/a#sec`));
    // A followed link is the new explicit place, in the drawer's own address.
    await userEvent.click(await within(dialog).findByRole('link', { name: 'to b' }));
    await within(dialog).findByRole('heading', { name: 'B' });
    await waitFor(() => expect(openInBrowser().getAttribute('href')).toBe('/docs/demo/specs/b.md?ref=ws/a'));
  });

  it('a follow to an address that is not a Docs page calls onLeave and changes nothing else', async () => {
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    await within(dialog).findByRole('heading', { name: 'A' });
    act(() => { caught.host!.follow('/sessions/s-2'); });
    expect(calls.onLeave.mock.calls).toEqual([['/sessions/s-2']]);
    expect(screen.getByRole('dialog', { name: 'a.md' })).toBe(dialog);
    expect(screen.getByRole('heading', { name: 'A' })).toBeInTheDocument();
    expect(calls.onClose).not.toHaveBeenCalled();
  });
});

// PREVIOUS (spec 2026-11-30, Waiting on you item 2, the build's default; plan Task 3.3): the drawer's own step back through
// the documents opened in it, in memory, never the browser's history.
describe('Previous', () => {
  const PREVIOUS = 'Previous';
  const previous = (dialog: HTMLElement): HTMLElement | null => within(dialog).queryByRole('button', { name: PREVIOUS });

  it('its word is the words file\'s', () => {
    expect((DRAWER_WORDS as Record<string, string>).previous).toBe(PREVIOUS);
  });

  it('is not offered on open, and its row is not drawn at all (no empty band above the Docs head)', async () => {
    renderDrawer();
    const dialog = await dialogNamed('a.md');
    expect(await within(dialog).findByRole('heading', { name: 'A' })).toBeInTheDocument();
    expect(previous(dialog)).toBeNull();
    expect(dialog.querySelector('.docs-drawer-previous')).toBeNull();
  });

  it('after a link followed inside the drawer, returns to the first document and its place, then is gone; history untouched', async () => {
    renderDrawer();
    let dialog = await dialogNamed('a.md');
    // The reader reports a place in the first document, as a jump inside it would.
    act(() => { caught.host!.writeFragment('sec'); });
    const length = history.length;
    const push = vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back');
    await userEvent.click(await within(dialog).findByRole('link', { name: 'to b' }));
    dialog = await dialogNamed('b.md');
    await userEvent.click(previous(dialog)!);
    dialog = await dialogNamed('a.md');
    expect(caught.host!.incomingFragment(), 'the first document\'s place').toBe('sec');
    expect(previous(dialog), 'nothing left to go back to').toBeNull();
    expect(dialog.querySelector('.docs-drawer-previous'), 'its row is gone, not hidden').toBeNull();
    // Previous held the focus as it left: the focus rests on the drawer's panel, the dialog named by its document, where the
    // drawer put it on open (D-9236's case; the dialog's own focus scope moves it there when a focused child leaves).
    expect(document.activeElement, 'the focus rests on the drawer\'s panel').toBe(dialog);
    expect(history.length).toBe(length);
    expect(push).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(location.pathname).toBe(SESSION);
  });

  // Review 4866 F5: below 600 px the head is drawn again for the page Previous steps to, so the button pressed leaves the document;
  // while there is history left the Previous drawn for the new page takes the focus back, so the keyboard user pressing it twice
  // stays on it. At a desk the same check holds (the control).
  for (const compact of [true, false]) {
    it(`${compact ? 'below 600 px' : 'at a desk width'}: pressed with the focus on it and still drawn after the step, it keeps the focus`, async () => {
      vi.stubGlobal('matchMedia', (q: string) => ({
        matches: compact && q === DOCS_COMPACT_QUERY, media: q, onchange: null,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
      }));
      const tree: DocsTreeOk = treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md'), entry('specs', 'c.md')] });
      const files: Readonly<Record<string, DocsFileAnswer>> = {
        'a.md': fileAs('a.md', '# A\n\n[to b](b.md)\n'), 'b.md': fileAs('b.md', '# B\n\n[to c](c.md)\n'), 'c.md': fileAs('c.md', '# C\n'),
      };
      const loaders = fakeLoaders({ tree: okTree(tree) });
      loaders.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
      renderDrawer({}, loaders);
      let dialog = await dialogNamed('a.md');
      await userEvent.click(await within(dialog).findByRole('link', { name: 'to b' }));
      dialog = await dialogNamed('b.md');
      await userEvent.click(await within(dialog).findByRole('link', { name: 'to c' }));
      dialog = await dialogNamed('c.md');
      const first = previous(dialog)!;
      first.focus();
      await userEvent.keyboard('{Enter}');
      dialog = await dialogNamed('b.md');
      await within(dialog).findByRole('heading', { name: 'B' });
      const second = previous(dialog);
      expect(second, 'one step is left, so Previous is still drawn').not.toBeNull();
      await waitFor(() => { expect(document.activeElement, 'the focus is on Previous').toBe(second); });
      if (compact) expect(second, 'below 600 px the head drew a new Previous (the case is not vacuous)').not.toBe(first);
      // Pressed again, it steps to the first page and leaves: the focus rests on the panel, as before (D-9236).
      await userEvent.keyboard('{Enter}');
      dialog = await dialogNamed('a.md');
      expect(previous(dialog)).toBeNull();
      expect(document.activeElement, 'the focus rests on the drawer\'s panel').toBe(dialog);
    });
  }

  it('the first document opens at its place again: the reader is handed the fragment its entry holds', async () => {
    const spy = readerSpy();
    renderDrawer({}, docsLoaders(), spy.reader);
    let dialog = await dialogNamed('a.md');
    await waitFor(() => expect(spy.inputs.length).toBeGreaterThan(0));
    // The reader reports a place in the first document, as a jump inside it would; then a link opens the second.
    act(() => { caught.host!.writeFragment('sec'); });
    act(() => { caught.host!.follow('/docs/demo/specs/b.md'); });
    dialog = await dialogNamed('b.md');
    const before = spy.inputs.length;
    await userEvent.click(previous(dialog)!);
    await dialogNamed('a.md');
    await waitFor(() => expect(spy.inputs.length).toBeGreaterThan(before));
    expect(spy.inputs.at(-1)!.title).toBe('a.md');
    expect(spy.inputs.at(-1)!.document.initialHash, 'the reader opens the first document at its place').toBe('sec');
  });
});

describe('no reader mode in the drawer', () => {
  it('draws no reader-mode action and no Layout row, and leaves the outside door empty (the page is the control)', async () => {
    // The Layout row is drawn in Page details at the compact width, so the control and the drawer are both measured at a phone's.
    vi.stubGlobal('matchMedia', (q: string) => {
      const max = /max-width:\s*([\d.]+)px/.exec(q);
      const min = /min-width:\s*([\d.]+)px/.exec(q);
      const matches = (min === null || 412 >= Number(min[1])) && (max === null || 412 <= Number(max[1])) && (min !== null || max !== null);
      return { matches, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false };
    });
    const page = readerSpy();
    history.replaceState(null, '', AT);
    const control = render(<DocsScreen path={AT} search="" loaders={docsLoaders().loaders} parser={parser} reader={page.reader} />);
    await waitFor(() => expect(screen.queryByRole('button', { name: READER_MODE_TEXT.enter, hidden: true })).not.toBeNull());
    expect(screen.queryByRole('combobox', { name: READER_LAYOUT_TEXT.label, hidden: true }), 'CONTROL: the page draws the Layout row').not.toBeNull();
    expect(readerModeHandle(), 'CONTROL: the page sets the outside door').not.toBeNull();
    control.unmount();
    expect(readerModeHandle()).toBeNull();

    const drawer = readerSpy();
    renderDrawer({}, docsLoaders(), drawer.reader);
    const dialog = await dialogNamed('a.md');
    await waitFor(() => expect(drawer.inputs).toHaveLength(1));
    // The frame reported ready, as it did on the page: nothing below is the frame not being ready yet.
    expect(within(dialog).queryByRole('button', { name: READER_MODE_TEXT.enter, hidden: true })).toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: READER_LAYOUT_TEXT.label, hidden: true })).toBeNull();
    expect(readerModeHandle()).toBeNull();
  });
});

describe('the sheets inside the drawer', () => {
  const ASK = { kind: 'external', url: 'https://other.example/x', scheme: 'https', host: 'other.example' } as const;

  it('the external-link sheet portals to the body, not inside the drawer', async () => {
    const spy = readerSpy();
    renderDrawer({}, docsLoaders(), spy.reader);
    const drawerDialog = await dialogNamed('a.md');
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    act(() => { spy.inputs[0]!.onLink(ASK); });
    const sheet = await screen.findByRole('dialog', { name: READER_SHEET_TEXT.linkTitle });
    expect(sheet).not.toBe(drawerDialog);
    expect(drawerDialog.contains(sheet), 'the sheet is not inside the drawer\'s dialog').toBe(false);
    expect(sheet.closest('[data-docs-drawer]')).toBeNull();
    expect(sheet.parentElement, 'it is a child of the body').toBe(document.body);
  });

  it('on the page the same sheet is inside the reading container\'s portal (the control)', async () => {
    const spy = readerSpy();
    history.replaceState(null, '', AT);
    const { container } = render(<DocsScreen path={AT} search="" loaders={docsLoaders().loaders} parser={parser} reader={spy.reader} />);
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    act(() => { spy.inputs[0]!.onLink(ASK); });
    const sheet = await screen.findByRole('dialog', { name: READER_SHEET_TEXT.linkTitle });
    expect(container.querySelector('.docs-reading-portal')?.contains(sheet)).toBe(true);
  });
});

describe('Escape (spec 6.1)', () => {
  it('with a figure reported open, the first Escape closes the figure and the next closes the drawer', async () => {
    const spy = readerSpy();
    renderDrawer({}, docsLoaders(), spy.reader);
    await dialogNamed('a.md');
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    // The mount is kept by the visit once the frame has landed (`places.host`), in the frame's continuation of the mount's
    // promise: wait for that promise (the frame's continuation, queued first, has run when this one does), then report the
    // figure once (review F13: a wait whose callback cannot throw never waited).
    await act(async () => { await vi.mocked(spy.reader.mount).mock.results[0]!.value; });
    act(() => { spy.inputs[0]!.onPlace?.('overlay'); });
    await userEvent.keyboard('{Escape}');
    expect(spy.closeOverlay).toHaveBeenCalledTimes(1);
    expect(calls.onClose, 'the drawer stays open').not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'a.md' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(calls.onClose).toHaveBeenCalledTimes(1);
    expect(spy.closeOverlay, 'the figure is not closed twice').toHaveBeenCalledTimes(1);
  });

  it('with no figure open, Escape closes the drawer', async () => {
    renderDrawer();
    await dialogNamed('a.md');
    await userEvent.keyboard('{Escape}');
    expect(calls.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('close and focus (spec 6.3)', () => {
  const button = (label: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = label;
    document.body.append(b);
    return b;
  };

  it('Close calls onClose and gives focus to the opener', async () => {
    const opener = button('opener');
    opener.focus();
    renderDrawer({ opener });
    const dialog = await dialogNamed('a.md');
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.close }));
    expect(calls.onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('with the opener gone from the document, focus goes to fallbackFocus()', async () => {
    const opener = button('opener');
    const fallback = button('fallback');
    opener.focus();
    renderDrawer({ opener, fallback: () => fallback });
    const dialog = await dialogNamed('a.md');
    opener.remove();
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(fallback);
  });

  it('with no opener, focus goes to the element that was focused when the drawer opened', async () => {
    const before = button('before');
    before.focus();
    renderDrawer({ opener: null });
    const dialog = await dialogNamed('a.md');
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(before);
  });
});

describe('a read that fails', () => {
  it('shows the failure view with its Retry, and Retry reads again', async () => {
    const f = docsLoaders();
    f.tree.mockResolvedValueOnce({ s: 'unreachable' });
    renderDrawer({}, f);
    const dialog = await dialogNamed('a.md');
    const retry = await within(dialog).findByRole('button', { name: 'Retry' });
    expect(f.tree).toHaveBeenCalledTimes(1);
    await userEvent.click(retry);
    expect(await within(dialog).findByRole('heading', { name: 'A' })).toBeInTheDocument();
    expect(f.tree).toHaveBeenCalledTimes(2);
  });
});

// THE BAR IN EVERY STATE (native Docs reader wave 93, D-9286; the coordinator's condition 3): the Sheet draws no bar of its own in
// the drawer (`bar: 'caller'`), so the head's first row draws Previous, Expand or Collapse and Close, and an address the reader
// refuses, which draws no head, has the drawer's own row. In every state the drawer can show, at a desk width and below 600 px,
// there is exactly one Close and exactly one Expand or Collapse: never two and never none. Previous is drawn once, only over a
// document stepped forward from.
describe('the bar in every state: one Close, one Expand or Collapse', () => {
  const never = <T,>(): Promise<T> => new Promise<T>(() => {});
  /** Outside folders whose every read waits: the folder's page draws its head before any answer. */
  const waitingFolders = new Proxy({}, {
    get: (_t, k) => (k === 'range' ? { prepare: never, frame: never } : never),
  }) as unknown as NonNullable<DocsDrawerTestSeam['folders']>;
  const withFile = (answer: DocsFileAnswer): FakeLoaders => {
    const f = docsLoaders();
    f.file.mockImplementation(async () => answer);
    return f;
  };
  interface State {
    readonly name: string;
    readonly href: string;
    readonly loaders?: () => FakeLoaders;
    readonly reader?: boolean;
    readonly folders?: boolean;
    /** Waits for the state to be drawn, then may act (a link followed for Previous). */
    readonly ready: (dialog: HTMLElement) => Promise<void>;
    readonly previous?: true;
  }
  const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
  const STATES: readonly State[] = [
    { name: 'a document in the reader', href: AT, reader: true, ready: async (d) => { await within(d).findByTitle('a.md'); } },
    { name: 'a document in the plain view', href: AT, ready: async (d) => { await within(d).findByRole('heading', { name: 'A' }); } },
    {
      name: 'loading: the listing has not answered', href: AT,
      loaders: () => { const f = docsLoaders(); f.tree.mockImplementation(never); return f; }, ready: settle,
    },
    {
      name: 'a failed listing', href: AT,
      loaders: () => { const f = docsLoaders(); f.tree.mockResolvedValue({ s: 'unreachable' }); return f; },
      ready: async (d) => { await within(d).findByRole('button', { name: 'Retry' }); },
    },
    { name: 'a failed read', href: AT, loaders: () => withFile(failedAnswer('unreadable-path')), ready: settle },
    { name: 'a file too large', href: AT, loaders: () => withFile(failedAnswer('too-large')), ready: settle },
    { name: 'a listing', href: '/docs/demo/specs/', ready: settle },
    { name: 'the index', href: '/docs', ready: settle },
    { name: 'an address the reader refuses', href: '/docs/demo/nowhere/a.md', ready: settle },
    { name: 'an outside folder', href: '/docs/~notes/specs/a.md', folders: true, ready: settle },
    {
      name: 'a document open over a Previous', href: AT, previous: true,
      ready: async (d) => {
        await userEvent.click(await within(d).findByRole('link', { name: 'to b' }));
        await within(d).findByRole('heading', { name: 'B' });
      },
    },
  ];
  const compactAt = (compact: boolean): void => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: compact && q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
  };
  for (const compact of [false, true]) {
    it.each(STATES.map((s) => [s.name, s] as const))(`${compact ? 'below 600 px' : 'at a desk width'}: %s`, async (_n, s) => {
      compactAt(compact);
      const loaders = (s.loaders ?? docsLoaders)();
      const seam: DocsDrawerTestSeam = {
        loaders: loaders.loaders, parser, reader: s.reader === true ? readerSpy().reader : null,
        ...(s.folders === true ? { folders: waitingFolders } : {}),
      };
      render(<Harness href={s.href} seam={seam} />);
      const dialog = await screen.findByRole('dialog');
      await s.ready(dialog);
      const named = (name: string): number => within(dialog).queryAllByRole('button', { name }).length;
      expect(named(DRAWER_WORDS.close), 'Close').toBe(1);
      expect(named(DRAWER_WORDS.expand) + named(DRAWER_WORDS.collapse), 'Expand or Collapse').toBe(1);
      expect(named(DRAWER_WORDS.previous), 'Previous').toBe(s.previous === true ? 1 : 0);
    });
  }
});

describe('sign-in lost: suspended (spec 7.4)', () => {
  it('unmounts the Sheet, leaves focus on the sign-in field, keeps the address and the stop, and renders again when cleared', async () => {
    // An opener standing in the document: the give-back would focus it at the Sheet's unmount, were it not told `'nothing'`.
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const view = renderDrawer({ opener });
    const first = await dialogNamed('a.md');
    // Follow in the drawer, so the address to keep is not the opening's, then move focus INTO the drawer (without this the case
    // passes whatever the code does: the trap has nothing to pull focus back to).
    await userEvent.click(await within(first).findByRole('link', { name: 'to b' }));
    const dialog = await dialogNamed('b.md');
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.expand }));
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(dialog.contains(document.activeElement)).toBe(true);

    view.rerenderWith({ suspended: true });
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(document.activeElement, 'the sign-in field has focus, not the opener').toBe(screen.getByTestId('signin'));
    expect(calls.onClose, 'a suspension is not a close').not.toHaveBeenCalled();

    view.rerenderWith({ suspended: false });
    const again = await dialogNamed('b.md');
    expect(again.getAttribute('data-stop'), 'the stop is kept').toBe('expanded');
    expect(await within(again).findByRole('heading', { name: 'B' })).toBeInTheDocument();
  });
});
