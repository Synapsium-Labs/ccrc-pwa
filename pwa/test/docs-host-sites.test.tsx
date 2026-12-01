// Every Docs call site that takes the Docs host reaches the host it was given, never the browser adapter by name (the session
// document drawer, build wave 2, Task 2.2 Step 3; spec 2026-11-30 4.2). The residual of build wave 1's review: the source guard
// catches a bare `navigate(`, `location.*` or `history.*` call, but nothing catches a call site that calls
// `BROWSER_DOCS_HOST.follow(...)` (or another member) BY NAME while another host is provided, and `docs-host-provided.test.tsx`
// proves only the screen's own reads, a followed link, the Up action, the visit's opening and a version move. Here each of the
// other call sites is a row: the real `DocsScreen` (or the part, where the screen cannot reach it) is rendered under a fake
// `DocsHost` whose members are spies, provided through `DocsHostContext`, the row acts, and asserts that the act reached the
// fake's member with the right arguments and that no browser history was written (`pushState`, `replaceState`, `back`, `go`).
// The fake's address is not the browser's (the page stands on `/` in jsdom), so a site that reads the address by name reports
// `/` and a row that sees the host's address goes red. Placeholders only: project `demo`.
//
// Mutation table (each break, alone: the site calls `BROWSER_DOCS_HOST.<member>(...)` by name instead of its host; the row or
// rows that go red, measured one break at a time and restored):
//   DocLink.tsx, the fragment arm's `here()` ....................... "DocLink.tsx: a same-page fragment link's explicit place is the host's here()"
//   DocLink.tsx, the fragment arm's drawn `href` ................... the same row (it reads the drawn address too, review F8)
//   DocsTreeView.tsx, DocsPageLink's `follow` ...................... "DocsTreeView.tsx: DocsPageLink follows in the host"
//   DocsTreeView.tsx, RowButton's `follow` ......................... "DocsTreeView.tsx: RowButton follows in the host"
//   DocsIndexView.tsx, the home row's `follow` ..................... "DocsIndexView.tsx: the home row follows in the host"
//   DocImage.tsx, the image button's `follow` ...................... "DocImage.tsx: a loaded image's button follows in the host"
//   DocImage.tsx, the viewer action's `follow` ..................... "DocImage.tsx: a refused image's Open in viewer follows in the host"
//   MockupView.tsx, the full view's mark: `here()` ................. "MockupView.tsx: the full view's mark reads the host's here()..."
//   MockupView.tsx, the full view's mark: `setEntryState` ........... "MockupView.tsx: the full view's mark reads the host's here()..."
//   MockupView.tsx, Close's `entryState` ........................... both "MockupView.tsx: Close, ..." rows
//   MockupView.tsx, Close's `back` ................................. "MockupView.tsx: Close, an entry marked from this leaf, goes back in the host"
//   MockupView.tsx, Close's `follow` ............................... "MockupView.tsx: Close, an entry with no mark, follows to the leaf in the host"
//   MockupView.tsx, Full screen's `follow` ......................... "MockupView.tsx: Full screen follows ..." and the full view's mark row
//   ReaderFrame.tsx, the visit's `doc: here()` ..................... "ReaderFrame.tsx: the visit is opened for the host's here()" (review F8)
//   ReaderFrame.tsx, `onExplicit`'s `here()` ....................... "ReaderFrame.tsx: the visit's onExplicit reports the host's here()"
//   ReaderFrame.tsx, an in-app link's `follow` ..................... "ReaderFrame.tsx: onLink in-app follows in the host"
//   ReaderFrame.tsx, the hash arm's `here()` ....................... "ReaderFrame.tsx: onLink hash reports the host's here() and writes the fragment through the host"
//   ReaderFrame.tsx, the hash arm's `writeFragment` ................ "ReaderFrame.tsx: onLink hash reports the host's here() and writes the fragment through the host"
//   ReaderFrame.tsx, the re-open arm's `here()` .................... "ReaderFrame.tsx: the re-open arm hands the anchor to the visit for the host's here()"
//   readerHistory.ts, `entryOnly`'s `here()` ....................... "readerHistory.ts: the day filter is recorded through the host (entryOnly's here and setEntryState)"
//   readerHistory.ts, `entryOnly`'s `setEntryState` ................ "readerHistory.ts: the day filter is recorded through the host (entryOnly's here and setEntryState)"
//   readerHistory.ts, `entryOnly`'s `entryState` ................... "readerHistory.ts: a mark in the host's entry record is the day filter (entryOnly's entryState)"
//   readerHistory.ts, `useReaderOnly`'s host (the hook reads the browser's) .. all three "readerHistory.ts:" rows
//   readerHistory.ts, `useReaderOnly`'s `onMove` ................... "readerHistory.ts: useReaderOnly subscribes to the host's onMove, ..." and the day filter row
//
// No row of the plan's list is left out. The row "readerHistory.ts: the day filter is recorded..." moves the host's
// address and reports the move to the hook's `onMove` listener instead of remounting the version page: the page's mount runs the
// same `entryOnly(true, host)` read the listener runs, so the read under test is the same call.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DocPin, DocsFileResponse, DocsIndexOk, DocsProjectsResponse, DocsTreeOk } from '../../shared/docs';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import type { Places } from '../src/docs/reader/places';
import { DocsHostContext, type DocsHost } from '../src/docs/docsHost';
import { DOC_IMAGE_TEXT, DOCS_HEAD_TEXT, MOCKUP_TEXT } from '../src/docs/docsText';
import type { DocsFileAnswer, DocsRasterAnswer } from '../src/docs/failures';
import { READER_ONLY_STATE_KEY, resetReaderOnlyForTests, useReaderOnly } from '../src/docs/readerHistory';
import { clearAuthLost } from '../src/lib/auth';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { COMMIT_B, entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';

/** The fragments the visit was handed (`setFragment`: a link's fragment and the page it is for), in order. The wrapper is one
 *  function per original, so the visit's identities, and every effect that depends on them, are as they are unwrapped. */
const handed = vi.hoisted(() => ({ calls: [] as (readonly [string | null, string | undefined])[] }));
vi.mock('../src/docs/useDocsVisit', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/docs/useDocsVisit')>();
  type SetFragment = ReturnType<typeof orig.useDocsVisit>['setFragment'];
  const wrapped = new WeakMap<SetFragment, SetFragment>();
  const recording = (fn: SetFragment): SetFragment => {
    let w = wrapped.get(fn);
    if (w === undefined) {
      w = (fragment, forHref) => { handed.calls.push([fragment, forHref]); fn(fragment, forHref); };
      wrapped.set(fn, w);
    }
    return w;
  };
  return {
    ...orig,
    useDocsVisit: (...a: Parameters<typeof orig.useDocsVisit>) => {
      const v = orig.useDocsVisit(...a);
      return { ...v, setFragment: recording(v.setFragment) };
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

/** A `ReaderDeps` whose mount records its input. `openAt`, given, is the mount's own open-at member (the re-open arm runs only
 *  on a mount that has one). */
function readerSpy(openAt?: (id: string) => void): { readonly reader: ReaderDeps; readonly inputs: ReaderMountInput[] } {
  const inputs: ReaderMountInput[] = [];
  const handle = {
    destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), seed: { hosted: false as const }, follow: vi.fn(),
    ...(openAt === undefined ? {} : { openAt }),
  };
  return {
    inputs,
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => RENDERED),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); return handle as ReaderMount; }),
      images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    },
  };
}

function fileAs(path: string, text: string, contentClass: DocsFileResponse['contentClass'] = 'markdown'): DocsFileAnswer {
  const r = fileResponse(text);
  return { s: 'ok', value: { ...r, contentClass, show: { ...r.show, path, size: text.length } } };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255]);
const okPng = (): DocsRasterAnswer => ({ s: 'ok', value: { bytes: PNG, mime: 'image/png' } });

/** Loaders whose `file` answers by path (an unknown path answers `absent-path`). */
function byPath(tree: DocsTreeOk, files: Readonly<Record<string, DocsFileAnswer>>): FakeLoaders {
  const f = fakeLoaders({ tree: okTree(tree) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
  f.raster.mockImplementation(async () => okPng());
  return f;
}

/** The document most rows read: a link to another document, a fragment link, a loaded image and an html "image". */
const DOC_A = '# A\n\n## Sec\n\n[to b](b.md#part) [here](#sec)\n\n![pic](p.png) ![m](m.html)\n';
const DOC_B = '# B\n';
function docsLoaders(): FakeLoaders {
  return byPath(
    treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md'), entry('specs', 'p.png'), entry('specs', 'm.html')] }),
    { 'a.md': fileAs('a.md', DOC_A), 'b.md': fileAs('b.md', DOC_B), 'm.html': fileAs('m.html', '<p>mock</p>', 'html') },
  );
}

/** A host that is not the browser: every member a spy, its address `at` (which a row may move), its incoming fragment none.
 *  The page stands on `/` in jsdom, so a call that reaches the browser by name answers `/`, not the host's address. */
function fakeHost(at: string) {
  const state = { at, entry: {} as Readonly<Record<string, unknown>>, moves: [] as (() => void)[] };
  const places: Places = { onPlace: vi.fn(), onHash: vi.fn(), host: vi.fn(), end: vi.fn() };
  const host = {
    here: vi.fn<DocsHost['here']>(() => state.at),
    incomingFragment: vi.fn<DocsHost['incomingFragment']>(() => null),
    follow: vi.fn<DocsHost['follow']>(),
    back: vi.fn<DocsHost['back']>(),
    writeFragment: vi.fn<DocsHost['writeFragment']>(),
    entryState: vi.fn<DocsHost['entryState']>(() => state.entry),
    setEntryState: vi.fn<DocsHost['setEntryState']>(),
    onMove: vi.fn<DocsHost['onMove']>((listener) => { state.moves.push(listener); return () => undefined; }),
    openVisit: vi.fn<DocsHost['openVisit']>(() => places),
  };
  return { host, places, state };
}

const AT = '/docs/demo/specs/a.md';
const LEAF_M = '/docs/demo/specs/m.html?ref=main';
const FULL_M = `${LEAF_M}&frame=full`;

/** The browser history's writers, watched: a row asserts none was called after `clear()`. */
function watchHistory() {
  const spies = [
    vi.spyOn(history, 'pushState'), vi.spyOn(history, 'replaceState'), vi.spyOn(history, 'back'), vi.spyOn(history, 'go'),
  ];
  return {
    clear: () => { for (const s of spies) s.mockClear(); },
    expectNone: () => { for (const s of spies) expect(s, 'the browser\'s history is not written').not.toHaveBeenCalled(); },
  };
}

function screenAt(host: DocsHost, o: {
  readonly path?: string; readonly search?: string; readonly loaders?: FakeLoaders; readonly reader?: ReaderDeps | null; readonly extra?: ReactNode;
}): ReactNode {
  return (
    <DocsHostContext value={host}>
      <DocsScreen
        path={o.path ?? AT} search={o.search ?? ''} loaders={(o.loaders ?? docsLoaders()).loaders} parser={parser}
        reader={o.reader ?? null}
      />
      {o.extra}
    </DocsHostContext>
  );
}

const openInBrowser = (): string | null =>
  screen.queryByRole('link', { name: DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS })?.getAttribute('href') ?? null;

/** Renders the real screen at `AT` with the reader mounted (a spy), and answers its mount input. */
async function withReader(host: DocsHost, openAt?: (id: string) => void, extra?: ReactNode) {
  const spy = readerSpy(openAt);
  const view = render(screenAt(host, { reader: spy.reader, extra }));
  await waitFor(() => expect(spy.inputs).toHaveLength(1));
  return { input: spy.inputs[0]!, view };
}

/** The day filter `useReaderOnly` answers at each render. */
const onlySeen: (string | null)[] = [];
function OnlyProbe(): ReactNode {
  onlySeen.push(useReaderOnly());
  return null;
}

/** Tells every listener the fake was given that a move happened (what `onMove`'s subscribers are for). */
function reportMove(moves: readonly (() => void)[]): void {
  act(() => { for (const m of [...moves]) m(); });
}

const DAY = 'c'.repeat(40);

beforeEach(() => {
  handed.calls = [];
  onlySeen.length = 0;
  resetReaderOnlyForTests();
});

afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.restoreAllMocks();
  resetReaderOnlyForTests();
  history.replaceState(null, '', '/');
});

interface Row {
  readonly title: string;
  readonly run: () => Promise<void>;
}

const rows: readonly Row[] = [
  {
    title: 'DocLink.tsx: a same-page fragment link\'s explicit place is the host\'s here()',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      render(screenAt(host, {}));
      const link = await screen.findByRole('link', { name: 'here' });
      // The drawn address too (review F8): the host's address plus the fragment, never the page's (`/#sec`).
      expect(link.getAttribute('href')).toBe(`${AT}#sec`);
      h.clear();
      host.here.mockClear();
      fireEvent.click(link);
      await waitFor(() => expect(openInBrowser()).not.toBeNull());
      // The place reported is the host's address plus the fragment, not the page's (`/`).
      expect(openInBrowser()).toBe(`${AT}#sec`);
      expect(host.here).toHaveBeenCalled();
      h.expectNone();
    },
  },
  {
    title: 'DocsTreeView.tsx: DocsPageLink follows in the host',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      render(screenAt(host, { path: '/docs/demo/nowhere/x.md' }));
      const link = (await screen.findAllByRole('link')).find((a) => a.getAttribute('href') === '/docs')
        ?? (await screen.findByRole('link', { name: /index/i }));
      h.clear();
      fireEvent.click(link);
      expect(host.follow.mock.calls).toEqual([['/docs']]);
      h.expectNone();
    },
  },
  {
    title: 'DocsTreeView.tsx: RowButton follows in the host',
    run: async () => {
      const { host } = fakeHost('/docs/demo/specs');
      const h = watchHistory();
      render(screenAt(host, { path: '/docs/demo/specs' }));
      const row = await screen.findByRole('button', { name: /^b/ });
      h.clear();
      fireEvent.click(row);
      expect(host.follow.mock.calls).toEqual([['/docs/demo/specs/b.md']]);
      h.expectNone();
    },
  },
  {
    title: 'DocsIndexView.tsx: the home row follows in the host',
    run: async () => {
      const { host } = fakeHost('/docs');
      const h = watchHistory();
      const f = docsLoaders();
      const index: DocsIndexOk = {
        v: 1, verb: 'docs-index', ok: true, elapsedMs: 5, unlisted: 0, unwalked: 0, duplicates: [],
        projects: [{
          project: 'demo', state: 'ready', github: { state: 'none' },
          default: { name: 'main', via: 'default:origin-head', commit: COMMIT_B },
          sections: { specs: 2, plans: 0, 'product-design': 0, conventions: 0 },
        }],
      };
      const answer: DocsProjectsResponse = { ok: true, index, cacheAgeMs: 1 };
      f.projects.mockResolvedValue({ s: 'ok', value: answer });
      render(screenAt(host, { path: '/docs', loaders: f }));
      const row = await screen.findByRole('button', { name: /^demo/ });
      h.clear();
      fireEvent.click(row);
      expect(host.follow.mock.calls).toEqual([['/docs/demo']]);
      h.expectNone();
    },
  },
  {
    title: 'DocImage.tsx: a loaded image\'s button follows in the host',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      const { container } = render(screenAt(host, {}));
      await waitFor(() => expect(container.querySelector('button.doc-img-link')).not.toBeNull());
      h.clear();
      fireEvent.click(container.querySelector('button.doc-img-link')!);
      expect(host.follow.mock.calls).toEqual([['/docs/demo/specs/p.png']]);
      h.expectNone();
    },
  },
  {
    title: 'DocImage.tsx: a refused image\'s Open in viewer follows in the host',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      render(screenAt(host, {}));
      const button = await screen.findByRole('button', { name: DOC_IMAGE_TEXT.openViewer });
      h.clear();
      fireEvent.click(button);
      expect(host.follow.mock.calls).toEqual([['/docs/demo/specs/m.html']]);
      h.expectNone();
    },
  },
  {
    title: 'MockupView.tsx: the full view\'s mark reads the host\'s here() and records the mockup\'s from-key in the host\'s entry',
    run: async () => {
      const mockup = byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('m.html', '<p>mock</p>', 'html') });
      const { host, state } = fakeHost(LEAF_M);
      const h = watchHistory();
      const doc = (search: string): ReactNode => screenAt(host, { path: '/docs/demo/specs/m.html', search, loaders: mockup });
      const { container, rerender } = render(doc('?ref=main'));
      await waitFor(() => expect(container.querySelector('.docs-leaf iframe.docs-mockup-frame')).not.toBeNull());
      h.clear();
      // Full screen is the one act that says where the full view came from (module state, spent by the mount that follows).
      fireEvent.click(screen.getByRole('button', { name: MOCKUP_TEXT.fullScreen }));
      expect(host.follow.mock.calls).toEqual([[FULL_M]]);
      // The host moves; the full view mounts at the address the host now answers.
      state.at = FULL_M;
      host.setEntryState.mockClear();
      rerender(doc('?ref=main&frame=full'));
      await waitFor(() => expect(container.querySelector('.docs-mockup[data-frame="full"] iframe')).not.toBeNull());
      await waitFor(() => expect(host.setEntryState).toHaveBeenCalled());
      expect(host.setEntryState.mock.calls).toEqual([[{ ccrcMockupFrom: LEAF_M }]]);
      h.expectNone();
    },
  },
  {
    title: 'MockupView.tsx: Close, an entry marked from this leaf, goes back in the host (entryState read, then back)',
    run: async () => {
      const mockup = byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('m.html', '<p>mock</p>', 'html') });
      const { host, state } = fakeHost(FULL_M);
      state.entry = { ccrcMockupFrom: LEAF_M };
      const h = watchHistory();
      const { container } = render(screenAt(host, { path: '/docs/demo/specs/m.html', search: '?ref=main&frame=full', loaders: mockup }));
      await waitFor(() => expect(container.querySelector('.docs-mockup[data-frame="full"] iframe')).not.toBeNull());
      h.clear();
      host.entryState.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(host.entryState).toHaveBeenCalled();
      expect(host.back).toHaveBeenCalledTimes(1);
      expect(host.follow).not.toHaveBeenCalled();
      h.expectNone();
    },
  },
  {
    title: 'MockupView.tsx: Close, an entry with no mark, follows to the leaf in the host',
    run: async () => {
      const mockup = byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('m.html', '<p>mock</p>', 'html') });
      const { host } = fakeHost(FULL_M);
      const h = watchHistory();
      const { container } = render(screenAt(host, { path: '/docs/demo/specs/m.html', search: '?ref=main&frame=full', loaders: mockup }));
      await waitFor(() => expect(container.querySelector('.docs-mockup[data-frame="full"] iframe')).not.toBeNull());
      h.clear();
      host.entryState.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(host.entryState).toHaveBeenCalled();
      expect(host.follow.mock.calls).toEqual([[LEAF_M]]);
      expect(host.back).not.toHaveBeenCalled();
      h.expectNone();
    },
  },
  {
    title: 'MockupView.tsx: Full screen follows to the full view in the host',
    run: async () => {
      const mockup = byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('m.html', '<p>mock</p>', 'html') });
      const { host } = fakeHost(LEAF_M);
      const h = watchHistory();
      const { container } = render(screenAt(host, { path: '/docs/demo/specs/m.html', search: '?ref=main', loaders: mockup }));
      await waitFor(() => expect(container.querySelector('.docs-leaf iframe.docs-mockup-frame')).not.toBeNull());
      h.clear();
      fireEvent.click(screen.getByRole('button', { name: MOCKUP_TEXT.fullScreen }));
      expect(host.follow.mock.calls).toEqual([[FULL_M]]);
      h.expectNone();
    },
  },
  {
    title: 'ReaderFrame.tsx: the visit is opened for the host\'s here()',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      await withReader(host);
      expect(host.openVisit.mock.calls[0]?.[0].doc, 'the visit\'s document is the host\'s address, not the page\'s').toBe(AT);
      h.expectNone();
    },
  },
  {
    title: 'ReaderFrame.tsx: the visit\'s onExplicit reports the host\'s here()',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      await withReader(host);
      const onExplicit = host.openVisit.mock.calls[0]?.[0].onExplicit;
      expect(onExplicit, 'the frame gives its visit an explicit-place reporter').toBeDefined();
      h.clear();
      act(() => { onExplicit!('sec'); });
      await waitFor(() => expect(openInBrowser()).not.toBeNull());
      expect(openInBrowser()).toBe(`${AT}#sec`);
      h.expectNone();
    },
  },
  {
    title: 'ReaderFrame.tsx: onLink in-app follows in the host',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      const { input } = await withReader(host);
      h.clear();
      act(() => { input.onLink({ kind: 'relative', path: 'b.md', fragment: 'part' }); });
      expect(host.follow.mock.calls).toEqual([['/docs/demo/specs/b.md']]);
      h.expectNone();
    },
  },
  {
    title: 'ReaderFrame.tsx: onLink hash reports the host\'s here() and writes the fragment through the host',
    run: async () => {
      const { host } = fakeHost(AT);
      const h = watchHistory();
      const { input } = await withReader(host, vi.fn());
      h.clear();
      act(() => { input.onLink({ kind: 'fragment', id: 'sec' }); });
      await waitFor(() => expect(openInBrowser()).not.toBeNull());
      expect(openInBrowser()).toBe(`${AT}#sec`);
      expect(host.writeFragment.mock.calls).toEqual([['sec']]);
      h.expectNone();
    },
  },
  {
    title: 'ReaderFrame.tsx: the re-open arm hands the anchor to the visit for the host\'s here()',
    run: async () => {
      const { host } = fakeHost(AT);
      const openAt = vi.fn();
      const h = watchHistory();
      const { input } = await withReader(host, openAt);
      h.clear();
      handed.calls = [];
      act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'sec' }); });
      // The link names this very page with a fragment: the frame is opened again at the anchor, and the visit holds the anchor
      // for the address the host answers (not the page's `/`).
      expect(openAt.mock.calls).toEqual([['sec']]);
      expect(handed.calls).toEqual([['sec', AT]]);
      expect(host.writeFragment.mock.calls).toEqual([['sec']]);
      expect(host.follow).not.toHaveBeenCalled();
      h.expectNone();
    },
  },
  {
    title: 'readerHistory.ts: the day filter is recorded through the host (entryOnly\'s here and setEntryState)',
    run: async () => {
      const version = `${AT}?at=${COMMIT_B}`;
      const { host, state } = fakeHost(AT);
      const h = watchHistory();
      const { input } = await withReader(host, undefined, <OnlyProbe />);
      h.clear();
      act(() => { input.openVersion?.({ sha: COMMIT_B, only: DAY }); });
      expect(host.follow.mock.calls).toEqual([[version]]);
      // The host moves to the version's page; the page that reads the filter hears of the move and takes the pending filter
      // for the address the host answers, writing it into the host's entry (the real page's mount runs the same read).
      state.at = version;
      host.setEntryState.mockClear();
      reportMove(state.moves);
      await waitFor(() => expect(onlySeen.at(-1)).toBe(DAY));
      expect(host.setEntryState.mock.calls).toEqual([[{ [READER_ONLY_STATE_KEY]: DAY }]]);
      h.expectNone();
    },
  },
  {
    title: 'readerHistory.ts: a mark in the host\'s entry record is the day filter (entryOnly\'s entryState)',
    run: async () => {
      const { host, state } = fakeHost(AT);
      state.entry = { [READER_ONLY_STATE_KEY]: DAY };
      const h = watchHistory();
      render(<DocsHostContext value={host}><OnlyProbe /></DocsHostContext>);
      await waitFor(() => expect(onlySeen.at(-1)).toBe(DAY));
      expect(host.entryState).toHaveBeenCalled();
      h.expectNone();
    },
  },
  {
    title: 'readerHistory.ts: useReaderOnly subscribes to the host\'s onMove, and a reported move re-reads its entryState',
    run: async () => {
      const { host, state } = fakeHost(AT);
      const h = watchHistory();
      render(<DocsHostContext value={host}><OnlyProbe /></DocsHostContext>);
      await waitFor(() => expect(host.onMove).toHaveBeenCalledTimes(1));
      expect(typeof host.onMove.mock.calls[0]?.[0]).toBe('function');
      expect(onlySeen.at(-1)).toBeNull();
      // The entry the host moved to carries a day filter: the move the host reports is re-read through the host.
      state.entry = { [READER_ONLY_STATE_KEY]: DAY };
      host.entryState.mockClear();
      reportMove(state.moves);
      await waitFor(() => expect(onlySeen.at(-1)).toBe(DAY));
      expect(host.entryState).toHaveBeenCalled();
      h.expectNone();
    },
  },
];

describe('a provided Docs host reaches every call site wave 1 left unproven, never the browser adapter by name (spec 4.2)', () => {
  it.each(rows.map((r) => [r.title, r.run] as const))('%s', async (_title, run) => { await run(); });
});
