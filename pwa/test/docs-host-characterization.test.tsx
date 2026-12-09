// Characterization of every place the Docs screen and its reader read the address or write history (the session document
// drawer, build wave 1, Task 1.1; spec 2026-11-30 4.1). These cases pin what `main` does today, through the real `DocsScreen`
// mounted under the live location as the app's `docs` arm mounts it, and they run unchanged after the reader's address reads
// and history writes move behind one host (`docs/docsHost.ts`): a case that goes red after the move is behaviour that moved.
//
// What is recorded, per act: every History call in the order it was made (`pushState`, `replaceState`, `back`, `go`), with the
// state and address each was given; then the address the page stands on (path, search and fragment, never the origin), the
// entry's state and how many entries the case added. Visit ids come from a per-case counter (`visit-1`, `visit-2`, ...) through a
// module mock of `reader/places` over the real module, so a case with two visits pins two ids, as a real browser has them.
// Placeholders only: projects `demo`, `a` and `b`, branch `ws/a`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type {
  DocPin, DocsFileResponse, DocsIndexOk, DocsProjectsResponse, DocsTreeOk,
} from '../../shared/docs';
import type { DocsSettingsResponse } from '../../shared/docsTracker';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { DOCS_HEAD_TEXT, MOCKUP_TEXT } from '../src/docs/docsText';
import type { DocsAnswer, DocsFileAnswer, DocsRasterAnswer } from '../src/docs/failures';
import { readerModeHandle } from '../src/docs/readerModeHandle';
import { resetReaderOnlyForTests, useReaderOnly } from '../src/docs/readerHistory';
import { chooseReaderLayout, readerLayoutChosenAt, resetReaderLayoutChoiceForTests } from '../src/docs/reader/layoutPref';
import { clearAuthLost } from '../src/lib/auth';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { resetPopstateForTests } from '../src/lib/popstate';
import { navigate, useLocation } from '../src/lib/router';
import { COMMIT_B, entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';

/** The visit ids this case has handed out: a per-case counter, reset before every case. */
const visits = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/docs/reader/places', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/docs/reader/places')>();
  return {
    ...orig,
    startPlaces: (o: Parameters<typeof orig.startPlaces>[0]) => orig.startPlaces({ ...o, newVisitId: () => `visit-${++visits.n}` }),
  };
});

/** Every fragment the visit was handed (`setFragment`: a link's fragment and the page it is for), in order. The wrapper is
 *  one function per original, so the visit's identities, and every effect that depends on them, are as they are unwrapped. */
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

/** Parses in this thread, as the worker would. */
const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};

/** A `ReaderDeps` whose mount records its input and whose render answers a fixed outcome. `openAt`, given, is the mount's own
 *  open-at member (the re-open arm runs only on a mount that has one). */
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

/** The screen under the live location, as the app's `docs` arm mounts it (one mount across navigations). */
function Routed(p: {
  readonly f: FakeLoaders; readonly reader?: ReaderDeps | null;
  readonly readSettings?: (signal: AbortSignal) => Promise<DocsAnswer<DocsSettingsResponse>>;
}): ReactNode {
  const { path, search } = useLocation();
  return (
    <DocsScreen path={path} search={search} loaders={p.f.loaders} parser={parser} reader={p.reader ?? null} readSettings={p.readSettings} />
  );
}

/** The day filter `useReaderOnly` answers at each render, for the case that reads it back after a pop. */
const onlySeen: (string | null)[] = [];
function OnlyProbe(): ReactNode {
  onlySeen.push(useReaderOnly());
  return null;
}

/** A file answer of `contentClass` for `path`. */
function fileAs(path: string, text: string, contentClass: DocsFileResponse['contentClass'] = 'markdown'): DocsFileAnswer {
  const r = fileResponse(text);
  return { s: 'ok', value: { ...r, contentClass, show: { ...r.show, path, size: text.length } } };
}

/** A PNG's magic and two bytes of body. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255]);
const okPng = (): DocsRasterAnswer => ({ s: 'ok', value: { bytes: PNG, mime: 'image/png' } });

/** Loaders whose `file` answers by path (an unknown path answers `absent-path`). */
function byPath(tree: DocsTreeOk, files: Readonly<Record<string, DocsFileAnswer>>): FakeLoaders {
  const f = fakeLoaders({ tree: okTree(tree) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
  f.raster.mockImplementation(async () => okPng());
  return f;
}

/** The document most cases read: headings, a link to another document, a fragment link and an image. */
const DOC_A = '# A\n\n## Sec\n\n[to b](b.md#part) [here](#sec)\n\n![pic](p.png)\n';
const DOC_B = '# B\n\n## Part\n';
function docsLoaders(): FakeLoaders {
  return byPath(treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md'), entry('specs', 'p.png')] }), {
    'a.md': fileAs('a.md', DOC_A), 'b.md': fileAs('b.md', DOC_B),
  });
}

// ---- The recorder ------------------------------------------------------------------------------------------------------

/** Every History call of the act, in order: `push <url> <state>`, `replace <url or -> <state>`, `back`, `go <n>`. */
let calls: string[] = [];
/** `history.length` when the case started. */
let startLength = 0;

const json = (v: unknown): string => JSON.stringify(v ?? null);

/** Wraps the four History calls so each is recorded, in order, then made. */
function recordHistory(): void {
  const proto = History.prototype;
  vi.spyOn(history, 'pushState').mockImplementation((s: unknown, t: string, u?: string | URL | null) => {
    calls.push(`push ${String(u ?? '-')} ${json(s)}`);
    proto.pushState.call(history, s, t, u);
  });
  vi.spyOn(history, 'replaceState').mockImplementation((s: unknown, t: string, u?: string | URL | null) => {
    calls.push(`replace ${u === undefined || u === null ? '-' : String(u)} ${json(s)}`);
    proto.replaceState.call(history, s, t, u);
  });
  vi.spyOn(history, 'back').mockImplementation(() => { calls.push('back'); proto.back.call(history); });
  vi.spyOn(history, 'go').mockImplementation((n?: number) => { calls.push(`go ${String(n)}`); proto.go.call(history, n); });
}

interface Step {
  readonly calls: readonly string[];
  /** Path, search and fragment: never the origin. */
  readonly at: string;
  readonly state: unknown;
  /** Entries this case added so far. */
  readonly added: number;
}

/** A step as a literal: the address, the entries added, the entry's state, then the calls. */
const S = (at: string, added: number, state: unknown, ...c: string[]): Step => ({ calls: c, at, state, added });
/** The tab's numbering of the entry the page stands on (`docsIdx`, written by the one pop dispatcher). */
const idx = (n: number): { docsIdx: number } => ({ docsIdx: n });
/** The dispatcher numbering the entry the page stands on: a replace of the state alone. */
const stamp = (n: number): string => `replace - ${json(idx(n))}`;
/** A push of `url` with no state: `navigate`'s. */
const push = (url: string): string => `push ${url} null`;
/** A replace of the address with `state`. */
const replace = (url: string, state: unknown): string => `replace ${url} ${json(state)}`;

/** What the act did, then a fresh start for the next one. */
function step(): Step {
  const s: Step = {
    calls, at: location.pathname + location.search + location.hash, state: history.state ?? null, added: history.length - startLength,
  };
  calls = [];
  return s;
}

/** Lets a traversal (`back`, `go`) land and its pop run. */
async function traversal(): Promise<void> {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

const here = (): string => location.pathname + location.search;
const openInBrowser = (): string | null =>
  screen.queryByRole('link', { name: DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS })?.getAttribute('href') ?? null;

/** Puts the tab at `url` without recording it, as a load would: a new entry with no state, so the entries after it (a case
 *  before this one may have stepped back) are dropped and `added` counts from here. */
function loadAt(url: string): void {
  History.prototype.pushState.call(history, null, '', url);
  startLength = history.length;
  calls = [];
}

beforeEach(() => {
  resetPopstateForTests();
  resetReaderOnlyForTests();
  resetReaderLayoutChoiceForTests();
  sessionStorage.clear();
  visits.n = 0;
  onlySeen.length = 0;
  handed.calls = [];
  calls = [];
  recordHistory();
});

afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe('the screen: the incoming fragment and the redirects (spec 4.1)', () => {
  it('a load\'s #fragment is honoured once and is the first explicit place; nothing is written', async () => {
    loadAt('/docs/demo/specs/a.md#sec');
    render(<Routed f={docsLoaders()} />);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    expect({ ...step(), open: openInBrowser() })
      .toEqual({ ...S('/docs/demo/specs/a.md#sec', 0, idx(0), stamp(0)), open: '/docs/demo/specs/a.md#sec' });
  });

  it('canonical: replaced, the fragment carried', async () => {
    loadAt('/docs/demo/specs/#top');
    render(<Routed f={docsLoaders()} />);
    await waitFor(() => expect(here()).toBe('/docs/demo/specs'));
    expect(step()).toEqual(S('/docs/demo/specs#top', 0, idx(0), stamp(0), replace('/docs/demo/specs#top', idx(0))));
  });

  // The screen's own re-check of the address, as its queued replace runs, drops it here; this case does not reach the `from`
  // option the replace carries, which `docs-host-provided.test.tsx` pins at the call.
  it('canonical: a queued replace does not land once the address moved before it ran (the screen\'s re-check)', async () => {
    loadAt('/docs/demo/specs/');
    vi.useFakeTimers({ toFake: ['queueMicrotask'] });
    try {
      render(<Routed f={docsLoaders()} />);
      history.replaceState(null, '', '/docs/other#current');
      await act(async () => { vi.runAllTicks(); });
    } finally {
      vi.useRealTimers();
    }
    // The one replace after the stamp is this case's own move of the address; the screen's queued replace never ran.
    expect(step()).toEqual(S('/docs/other#current', 0, null, stamp(0), replace('/docs/other#current', null)));
  });

  it('ref: a gone configured branch is replaced by the Git default, the fragment carried', async () => {
    loadAt('/docs/b/specs?ref=gone#sec');
    const f = fakeLoaders();
    f.tree.mockImplementation(async (_project, ref) => ref === null
      ? okTree(treeOk({ entries: [entry('specs', 'a.md')] })) : failedAnswer('unresolved-ref'));
    const readSettings = vi.fn(async (): Promise<DocsAnswer<DocsSettingsResponse>> =>
      ({ s: 'ok', value: { ok: true, settings: { rules: [], defaultBranches: { b: 'gone' } } } }));
    render(<Routed f={f} readSettings={readSettings} />);
    await waitFor(() => expect(here()).toBe('/docs/b/specs'));
    expect(step()).toEqual(S('/docs/b/specs#sec', 0, idx(0), stamp(0), replace('/docs/b/specs#sec', idx(0))));
  });

  it('slash: a leaf reached with a slash is replaced by the slash-less form, the fragment carried', async () => {
    loadAt('/docs/demo/specs/a.md/#sec');
    render(<Routed f={docsLoaders()} />);
    await waitFor(() => expect(here()).toBe('/docs/demo/specs/a.md'));
    expect(step()).toEqual(S('/docs/demo/specs/a.md#sec', 0, idx(0), stamp(0), replace('/docs/demo/specs/a.md#sec', idx(0))));
  });

  it('owner: a linked worktree is replaced by its owner\'s page, the fragment carried', async () => {
    loadAt('/docs/b/specs/x.md#sec');
    const f = fakeLoaders();
    f.tree.mockImplementation(async (project: string) =>
      project === 'b' ? failedAnswer('linked-worktree', { owner: 'a', branch: 'ws/a' }) : okTree(treeOk({ entries: [entry('specs', 'x.md')] })));
    render(<Routed f={f} />);
    await waitFor(() => expect(here()).toBe('/docs/a/specs/x.md?ref=ws/a'));
    expect(step()).toEqual(S('/docs/a/specs/x.md?ref=ws/a#sec', 0, idx(0), stamp(0), replace('/docs/a/specs/x.md?ref=ws/a#sec', idx(0))));
  });
});

describe('DocLink (spec 4.1)', () => {
  it('an in-app plain click pushes one entry and names the explicit place', async () => {
    loadAt('/docs/demo/specs/a.md');
    render(<Routed f={docsLoaders()} />);
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }));
    expect(await screen.findByRole('heading', { name: 'B' })).toBeInTheDocument();
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    expect({ ...step(), open: openInBrowser() }).toEqual({
      ...S('/docs/demo/specs/b.md', 1, idx(1), stamp(0), push('/docs/demo/specs/b.md'), stamp(1)), open: '/docs/demo/specs/b.md#part',
    });
  });

  it('a modified click is the browser\'s: nothing is written', async () => {
    loadAt('/docs/demo/specs/a.md');
    render(<Routed f={docsLoaders()} />);
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }), { ctrlKey: true });
    expect(step()).toEqual(S('/docs/demo/specs/a.md', 0, idx(0), stamp(0)));
  });

  it('a fragment click writes no entry, names this page\'s place, and draws its href as today', async () => {
    loadAt('/docs/demo/specs/a.md');
    render(<Routed f={docsLoaders()} />);
    const link = await screen.findByRole('link', { name: 'here' });
    fireEvent.click(link);
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    // The drawn attribute moved by design in the drawer's build wave 2 (spec 2026-11-30 §5.4): the host's address plus the
    // fragment, on the page and in the drawer alike. On the page it resolves to the same absolute address `#sec` did.
    expect({ ...step(), href: link.getAttribute('href'), open: openInBrowser() })
      .toEqual({ ...S('/docs/demo/specs/a.md', 0, idx(0), stamp(0)), href: '/docs/demo/specs/a.md#sec', open: '/docs/demo/specs/a.md#sec' });
  });
});

describe('the reader frame: its links, its visit and its version move (spec 4.1)', () => {
  async function mounted(openAt?: (id: string) => void): Promise<{ readonly input: ReaderMountInput; readonly spy: ReturnType<typeof readerSpy> }> {
    const spy = readerSpy(openAt);
    loadAt('/docs/demo/specs/a.md');
    render(<Routed f={docsLoaders()} reader={spy.reader} />);
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    return { input: spy.inputs[0]!, spy };
  }

  it('the visit starts on the numbered entry the page stands on and writes nothing more', async () => {
    await mounted();
    expect(step()).toEqual(S('/docs/demo/specs/a.md', 0, idx(0), stamp(0)));
  });

  it('onLink in-app: pushed, the explicit place named', async () => {
    const { input } = await mounted();
    step();
    act(() => { input.onLink({ kind: 'relative', path: 'b.md', fragment: 'part' }); });
    await waitFor(() => expect(here()).toBe('/docs/demo/specs/b.md'));
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    expect({ ...step(), open: openInBrowser() }).toEqual({
      ...S('/docs/demo/specs/b.md', 1, idx(1), push('/docs/demo/specs/b.md'), stamp(1)), open: '/docs/demo/specs/b.md#part',
    });
  });

  it('onLink hash: the fragment replaced in place, the explicit place named; the frame is not opened again', async () => {
    const openAt = vi.fn();
    const { input } = await mounted(openAt);
    step();
    handed.calls = [];
    act(() => { input.onLink({ kind: 'fragment', id: 'sec' }); });
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    expect({ ...step(), open: openInBrowser(), handed: handed.calls, openAt: openAt.mock.calls }).toEqual({
      ...S('/docs/demo/specs/a.md#sec', 0, idx(0), replace('#sec', idx(0))), open: '/docs/demo/specs/a.md#sec', handed: [], openAt: [],
    });
  });

  it('onLink to this page with a fragment (the re-open arm, on a mount that can open at an anchor): the fragment replaced in '
    + 'place, the anchor handed to the visit for this address, and the frame opened again at it', async () => {
    const openAt = vi.fn();
    const { input } = await mounted(openAt);
    step();
    handed.calls = [];
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'sec' }); });
    await waitFor(() => expect(openInBrowser()).not.toBeNull());
    expect({ ...step(), open: openInBrowser(), handed: handed.calls, openAt: openAt.mock.calls }).toEqual({
      ...S('/docs/demo/specs/a.md#sec', 0, idx(0), replace('#sec', idx(0))), open: '/docs/demo/specs/a.md#sec',
      // The anchor goes to the visit for the address the page stands on (the fragment report), and the frame opens at it.
      handed: [['sec', '/docs/demo/specs/a.md']], openAt: [['sec']],
    });
  });

  it('a pushed jump, an unpushed scroll report, a figure and its close by the frame', async () => {
    const { input } = await mounted();
    step();
    const out: Step[] = [];
    act(() => { input.onHash('sec', { push: true, from: 'token-1', inGrammar: true }); });
    out.push(step());
    act(() => { input.onHash('sec2'); });
    out.push(step());
    act(() => { input.onPlace?.('overlay'); });
    out.push(step());
    act(() => { input.onPlace?.('overlay-closed'); });
    await traversal();
    out.push(step());
    const jump = { ...idx(1), docsPlace: { visit: 'visit-1', seq: 1, kind: 'jump', id: 'sec', from: 'token-1' } };
    const figure = { ...idx(2), docsPlace: { visit: 'visit-1', seq: 2, kind: 'overlay' } };
    expect(out).toEqual([
      S('/docs/demo/specs/a.md#sec', 1, jump, `push /docs/demo/specs/a.md#sec ${json(jump)}`),
      S('/docs/demo/specs/a.md#sec2', 1, jump, replace('#sec2', jump)),
      // A figure's entry is pushed at `location.href`, the whole address (`places.ts`'s `pushEntry` default).
      S('/docs/demo/specs/a.md#sec2', 2, figure, `push ${location.origin}/docs/demo/specs/a.md#sec2 ${json(figure)}`),
      S('/docs/demo/specs/a.md#sec2', 2, jump, 'back'),
    ]);
  });

  it('a version move (openVersion) pushes the version\'s address', async () => {
    const { input } = await mounted();
    step();
    act(() => { input.openVersion?.({ sha: COMMIT_B }); });
    await waitFor(() => expect(location.search).toContain('at='));
    const version = `/docs/demo/specs/a.md?at=${COMMIT_B}`;
    expect(step()).toEqual(S(version, 1, idx(1), push(version), stamp(1)));
  });

  /** A day filter: the library names a day by its last commit, so it is a full commit too (`readerVersionMove`). */
  const DAY = 'c'.repeat(40);

  it('the day filter is written to the entry the version opens and read back after a pop', async () => {
    const spy = readerSpy();
    loadAt('/docs/demo/specs/a.md');
    render(<><Routed f={docsLoaders()} reader={spy.reader} /><OnlyProbe /></>);
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    step();
    const out: Step[] = [];
    act(() => { spy.inputs[0]!.openVersion?.({ sha: COMMIT_B, only: DAY }); });
    await waitFor(() => expect(location.search).toContain('at='));
    await waitFor(() => expect(onlySeen.at(-1)).toBe(DAY));
    out.push(step());
    act(() => { navigate('/docs/demo/specs/b.md'); });
    await waitFor(() => expect(onlySeen.at(-1)).toBeNull());
    out.push(step());
    act(() => { history.back(); });
    await traversal();
    await waitFor(() => expect(onlySeen.at(-1)).toBe(DAY));
    out.push(step());
    const version = `/docs/demo/specs/a.md?at=${COMMIT_B}`;
    const filtered = { ...idx(1), ccrcReaderOnly: DAY };
    expect(out).toEqual([
      S(version, 1, filtered, push(version), stamp(1), `replace - ${json(filtered)}`),
      S('/docs/demo/specs/b.md', 2, idx(2), push('/docs/demo/specs/b.md'), stamp(2)),
      // The `back` is this case's own act; the page writes nothing on the pop and reads the filter back from the entry.
      S(version, 2, filtered, 'back'),
    ]);
  });
});

describe('the layout choice records the address (spec 4.1)', () => {
  it('a choice made on a Docs page records that page\'s path and search, and writes no history', async () => {
    loadAt('/docs/demo/specs/a.md?variant=classic#sec');
    render(<Routed f={docsLoaders()} />);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    step();
    act(() => { chooseReaderLayout('editorial'); });
    expect({ ...step(), chosenAt: readerLayoutChosenAt() })
      .toEqual({ ...S('/docs/demo/specs/a.md?variant=classic#sec', 0, idx(0)), chosenAt: '/docs/demo/specs/a.md?variant=classic' });
  });
});

describe('the mockup\'s return (spec 4.1)', () => {
  const mockupLoaders = (): FakeLoaders =>
    byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('m.html', '<p>mock</p>', 'html') });

  it('Full screen pushes, the full view marks its entry, and Close goes back to the leaf', async () => {
    loadAt('/docs/demo/specs/m.html?ref=main');
    const { container } = render(<Routed f={mockupLoaders()} />);
    await waitFor(() => expect(container.querySelector('.docs-leaf iframe.docs-mockup-frame')).not.toBeNull());
    step();
    const out: Step[] = [];
    fireEvent.click(screen.getByRole('button', { name: MOCKUP_TEXT.fullScreen }));
    await waitFor(() => expect(container.querySelector('.docs-mockup[data-frame="full"] iframe')).not.toBeNull());
    out.push(step());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await traversal();
    await waitFor(() => expect(container.querySelector('.docs-leaf iframe.docs-mockup-frame')).not.toBeNull());
    out.push(step());
    const leaf = '/docs/demo/specs/m.html?ref=main';
    const full = `${leaf}&frame=full`;
    const marked = { ...idx(1), ccrcMockupFrom: leaf };
    expect(out).toEqual([
      S(full, 1, marked, push(full), stamp(1), `replace - ${json(marked)}`),
      S(leaf, 1, idx(0), 'back'),
    ]);
  });

  it('a full view loaded directly has no mark: Close pushes the leaf', async () => {
    loadAt('/docs/demo/specs/m.html?ref=main&frame=full');
    const { container } = render(<Routed f={mockupLoaders()} />);
    await waitFor(() => expect(container.querySelector('.docs-mockup[data-frame="full"] iframe')).not.toBeNull());
    step();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(container.querySelector('.docs-leaf iframe.docs-mockup-frame')).not.toBeNull());
    const leaf = '/docs/demo/specs/m.html?ref=main';
    expect(step()).toEqual(S(leaf, 1, idx(1), push(leaf), stamp(1)));
  });
});

describe('the listings, the image and the head (spec 4.1)', () => {
  it('a listing\'s row button pushes', async () => {
    loadAt('/docs/demo/specs');
    render(<Routed f={docsLoaders()} />);
    const row = await screen.findByRole('button', { name: /^b/ });
    step();
    fireEvent.click(row);
    expect(await screen.findByRole('heading', { name: 'B' })).toBeInTheDocument();
    expect(step()).toEqual(S('/docs/demo/specs/b.md', 1, idx(1), push('/docs/demo/specs/b.md'), stamp(1)));
  });

  it('a page link (DocsPageLink) pushes on a plain click, and a modified click writes nothing', async () => {
    loadAt('/docs/demo/nowhere/x.md');
    render(<Routed f={docsLoaders()} />);
    const link = (await screen.findAllByRole('link')).find((a) => a.getAttribute('href') === '/docs')
      ?? (await screen.findByRole('link', { name: /index/i }));
    step();
    const out: Step[] = [];
    fireEvent.click(link, { ctrlKey: true });
    out.push(step());
    fireEvent.click(link);
    await waitFor(() => expect(here()).toBe('/docs'));
    out.push(step());
    expect(out).toEqual([S('/docs/demo/nowhere/x.md', 0, idx(0)), S('/docs', 1, idx(1), push('/docs'), stamp(1))]);
  });

  it('the index\'s project row pushes', async () => {
    loadAt('/docs');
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
    render(<Routed f={f} />);
    const row = await screen.findByRole('button', { name: /^demo/ });
    step();
    fireEvent.click(row);
    await waitFor(() => expect(here()).toBe('/docs/demo'));
    expect(step()).toEqual(S('/docs/demo', 1, idx(1), push('/docs/demo'), stamp(1)));
  });

  it('a loaded image\'s button pushes its own page', async () => {
    loadAt('/docs/demo/specs/a.md');
    const { container } = render(<Routed f={docsLoaders()} />);
    await waitFor(() => expect(container.querySelector('button.doc-img-link')).not.toBeNull());
    step();
    fireEvent.click(container.querySelector('button.doc-img-link')!);
    await waitFor(() => expect(here()).not.toBe('/docs/demo/specs/a.md'));
    expect(step()).toEqual(S('/docs/demo/specs/p.png', 1, idx(1), push('/docs/demo/specs/p.png'), stamp(1)));
  });

  it('the head\'s Up action pushes the page above', async () => {
    loadAt('/docs/demo/specs/a.md');
    render(<Routed f={docsLoaders()} />);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    step();
    fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.back }));
    await waitFor(() => expect(here()).toBe('/docs/demo/specs'));
    expect(step()).toEqual(S('/docs/demo/specs', 1, idx(1), push('/docs/demo/specs'), stamp(1)));
  });
});

describe('the screen\'s outside doors (spec 4.1)', () => {
  it('the reader-mode handle is set while the screen is mounted and cleared with it', async () => {
    loadAt('/docs/demo/specs/a.md');
    const { unmount } = render(<Routed f={docsLoaders()} />);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    const whileMounted = readerModeHandle() !== null;
    unmount();
    expect({ whileMounted, after: readerModeHandle() }).toEqual({ whileMounted: true, after: null });
  });

  it('Print\'s window listeners are added with the screen and removed with it', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const printKinds = (m: typeof add): string[] =>
      m.mock.calls.map((c) => String(c[0])).filter((k) => k === 'beforeprint' || k === 'afterprint');
    loadAt('/docs/demo/specs/a.md');
    const { unmount } = render(<Routed f={docsLoaders()} />);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    const added = printKinds(add);
    const removedBefore = printKinds(remove).length;
    unmount();
    expect({ added, removedBefore, removed: printKinds(remove) })
      .toEqual({ added: ['beforeprint', 'afterprint'], removedBefore: 0, removed: ['beforeprint', 'afterprint'] });
  });
});
