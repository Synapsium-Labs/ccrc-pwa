// The Docs host a screen is given reaches its call sites (the session document drawer, build wave 1, Task 1.4; spec 2026-11-30
// 4.2). The characterization files run with the browser adapter as the only host, which behaves exactly as the old bare calls
// did, so they cannot tell a call site that reaches the provided host from one that reaches the browser. Here the real
// `DocsScreen` is rendered under a fake host whose nine members are spies, provided through `DocsHostContext`, and every
// case asserts what reached the fake. Placeholders only: project `demo`.
//
// Mutation table (each break, alone, and the case that goes red):
//   (a) a call site follows through `BROWSER_DOCS_HOST.follow` (DocLink's in-app arm) .... "a link followed in the document"
//   (b) `useFollowLink` ignores the provided host ......................................... "the head's Up action"
//   (c) `ReaderFrame` hands the history start no host (`host: first.docsHost` dropped) .... "a version move"
//   (d) the screen never sets the layout address slot ..................................... "the layout address slot answers"
//   (d') the screen clears the slot on unmount whoever holds it ........................... "clears it only if it is still its own"
//   (e) the screen provides the browser adapter instead of the host it resolved ........... "a link followed in the document",
//                                                       "the head's Up action", "the reader frame opens its visit", "a version move"
//   the redirect's replace without `from: here` ........................................... "a redirect's replace goes to the provided host"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DocPin, DocsTreeOk } from '../../shared/docs';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import type { Places } from '../src/docs/reader/places';
import { DocsHostContext, type DocsHost } from '../src/docs/docsHost';
import { DOCS_HEAD_TEXT } from '../src/docs/docsText';
import type { DocsFileAnswer } from '../src/docs/failures';
import { readerLayoutAddress, setReaderLayoutAddress } from '../src/docs/reader/layoutPref';
import { resetReaderOnlyForTests } from '../src/docs/readerHistory';
import { clearAuthLost } from '../src/lib/auth';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { COMMIT_B, entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};

/** A `ReaderDeps` whose mount records its input. */
function readerSpy(): { readonly reader: ReaderDeps; readonly inputs: ReaderMountInput[] } {
  const inputs: ReaderMountInput[] = [];
  const handle = { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), seed: { hosted: false as const }, follow: vi.fn() };
  return {
    inputs,
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => RENDERED),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); return handle as ReaderMount; }),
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
    'a.md': fileAs('a.md', '# A\n\n## Sec\n\n[to b](b.md)\n'), 'b.md': fileAs('b.md', '# B\n'),
  };
  const f = fakeLoaders({ tree: okTree(tree) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
  return f;
}

/** A host that is not the browser: every member a spy, its address fixed at `at`, its incoming fragment `fragment`. */
function fakeHost(at: string, fragment: string | null = null) {
  const places: Places = { onPlace: vi.fn(), onHash: vi.fn(), host: vi.fn(), end: vi.fn() };
  const host = {
    here: vi.fn<DocsHost['here']>(() => at),
    incomingFragment: vi.fn<DocsHost['incomingFragment']>(() => fragment),
    follow: vi.fn<DocsHost['follow']>(),
    back: vi.fn<DocsHost['back']>(),
    writeFragment: vi.fn<DocsHost['writeFragment']>(),
    entryState: vi.fn<DocsHost['entryState']>(() => ({})),
    setEntryState: vi.fn<DocsHost['setEntryState']>(),
    onMove: vi.fn<DocsHost['onMove']>(() => () => undefined),
    openVisit: vi.fn<DocsHost['openVisit']>(() => places),
  };
  return { host, places };
}

const AT = '/docs/demo/specs/a.md';

/** The real screen at `path`, under `host`. */
function renderUnder(host: DocsHost, path = AT, reader: ReaderDeps | null = null): ReturnType<typeof render> {
  return render(
    <DocsHostContext value={host}>
      <DocsScreen path={path} search="" loaders={docsLoaders().loaders} parser={parser} reader={reader} />
    </DocsHostContext>,
  );
}

afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.restoreAllMocks();
  setReaderLayoutAddress(null);
  resetReaderOnlyForTests();
  history.replaceState(null, '', '/');
});

describe('a provided Docs host reaches the screen\'s call sites, never the browser', () => {
  it('a link followed in the document reaches the provided host\'s follow, not the browser adapter', async () => {
    const { host } = fakeHost(AT);
    const push = vi.spyOn(history, 'pushState');
    renderUnder(host);
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }));
    expect(host.follow.mock.calls).toEqual([['/docs/demo/specs/b.md']]);
    expect(push, 'the browser\'s history is not written').not.toHaveBeenCalled();
  });

  it('the head\'s Up action (useFollowLink) follows in the provided host', async () => {
    const { host } = fakeHost(AT);
    const push = vi.spyOn(history, 'pushState');
    renderUnder(host);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: DOCS_HEAD_TEXT.back }));
    expect(host.follow.mock.calls).toEqual([['/docs/demo/specs']]);
    expect(push).not.toHaveBeenCalled();
  });

  it('the incoming fragment is the provided host\'s: it is the first explicit place', async () => {
    const { host } = fakeHost(AT, 'sec');
    renderUnder(host);
    const name = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;
    await waitFor(() => expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(`${AT}#sec`));
    expect(host.incomingFragment).toHaveBeenCalled();
  });

  it('a redirect\'s replace goes to the provided host with the replace flag and the address it started from', async () => {
    const { host } = fakeHost('/docs/demo/specs/', 'top');
    renderUnder(host, '/docs/demo/specs/');
    await waitFor(() => expect(host.follow).toHaveBeenCalled());
    expect(host.follow.mock.calls).toEqual([['/docs/demo/specs#top', { replace: true, from: '/docs/demo/specs/' }]]);
  });

  it('the reader frame opens its visit through the provided host, at the host\'s address', async () => {
    const { host, places } = fakeHost(AT);
    const spy = readerSpy();
    renderUnder(host, AT, spy.reader);
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    expect(host.openVisit).toHaveBeenCalledTimes(1);
    expect(host.openVisit.mock.calls[0]?.[0]).toMatchObject({ doc: AT });
    expect(spy.inputs[0]!.onHash, 'the frame reports to that visit').toBe(places.onHash);
  });

  it('a version move from the reader follows in the provided host', async () => {
    const { host } = fakeHost(AT);
    const spy = readerSpy();
    const push = vi.spyOn(history, 'pushState');
    renderUnder(host, AT, spy.reader);
    await waitFor(() => expect(spy.inputs).toHaveLength(1));
    act(() => { spy.inputs[0]!.openVersion?.({ sha: COMMIT_B }); });
    expect(host.follow.mock.calls).toEqual([[`${AT}?at=${COMMIT_B}`]]);
    expect(push).not.toHaveBeenCalled();
  });
});

describe('the layout address slot follows the mounted screen\'s host', () => {
  it('the layout address slot answers the provided host\'s address while the screen is mounted, and is cleared with it', async () => {
    const { host } = fakeHost('/docs/demo/specs/a.md?from=the-host');
    const { unmount } = renderUnder(host);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    expect(readerLayoutAddress()?.()).toBe('/docs/demo/specs/a.md?from=the-host');
    unmount();
    expect(readerLayoutAddress()).toBeNull();
  });

  it('the screen clears it only if it is still its own', async () => {
    const { host } = fakeHost(AT);
    const { unmount } = renderUnder(host);
    expect(await screen.findByRole('heading', { name: 'A' })).toBeInTheDocument();
    const other = (): string => '/docs/demo/specs/elsewhere.md';
    setReaderLayoutAddress(other);
    unmount();
    expect(readerLayoutAddress()).toBe(other);
  });
});
