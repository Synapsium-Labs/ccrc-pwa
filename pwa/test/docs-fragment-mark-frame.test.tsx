// Wave 97 (run 4918): the reader frame's arrival at a fragment (plan 2026-12-04-docs-fragment-arrival-mark §3, option A,
// D-9348). `ReaderFrame` decides over the html the library rendered, before it mounts: an anchor under a heading opens the frame
// at the heading (one landing, never the anchor first), and the place it opened at is flashed through the mount's `flash`, which
// the bridge holds until the frame's `ready`. The address keeps the fragment as written. Every case injects `render` and `mount`;
// none reaches a worker, the library's host or a server. Placeholders only (`demo`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { render as renderMd } from '@synapsium-labs/pinax-lib/render';
import { DOC_SECTION_SLUGS } from '../../shared/docs';
import { DocsAssetContext, type DocsAssetContextValue } from '../src/docs/DocImage';
import type { DocLinkContextValue } from '../src/docs/DocLink';
import { ReaderFrame, type ReaderDeps } from '../src/docs/ReaderFrame';
import { mountReader, type ReaderMount, type ReaderMountInput } from '../src/docs/reader/bridge';
import type { DocFrame, HostAdapters, mountDocFrame } from '@synapsium-labs/pinax-lib/host';
import type { RenderInput } from '@synapsium-labs/pinax-lib/frame';
import { createFetchQueue } from '../src/docs/fetchQueue';
import { parseMarkdown, type ParseOutcome } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { navigate, replaceFragment } from '../src/lib/router';
import { fakeLoaders, fileResponse, treeOk } from './docsFixtures';

vi.mock('../src/lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/router')>()),
  navigate: vi.fn(),
  replaceFragment: vi.fn(),
}));
vi.mock('../src/docs/share', () => ({ copyText: vi.fn(async () => {}) }));

const LINK: Omit<DocLinkContextValue, 'urls'> = {
  project: 'demo', pageRef: null, pageAt: null, pageVariant: null, view: 'effective', section: DOC_SECTION_SLUGS[0]!, path: 'a.md', tree: treeOk(),
  pageSource: 'committed', onFragment: () => {},
};

/** Two goals, each a heading with a comment anchor under it, and a lone anchor before a paragraph. */
const MD = '# Goals\n\n## Goal one\n<!-- id:g-1 -->\n\nOne.\n\n## Goal two\n<!-- id:g-2 -->\n\nTwo.\n\nIntro.\n\n<!-- id:lone -->\n\nAfter.\n';

function rendered(md: string): ReaderRenderOutcome {
  const r = renderMd(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture not rendered: ${r.outcome}`);
  return {
    kind: 'rendered',
    result: { outcome: 'rendered', html: r.html, meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
    mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
    images: [],
    imagesTruncated: false,
  };
}

interface Harness {
  readonly reader: ReaderDeps;
  readonly inputs: ReaderMountInput[];
  readonly flash: ReturnType<typeof vi.fn<NonNullable<ReaderMount['flash']>>>;
  readonly openAt: ReturnType<typeof vi.fn<NonNullable<ReaderMount['openAt']>>>;
  readonly goto: ReturnType<typeof vi.fn<NonNullable<ReaderMount['goto']>>>;
  readonly focusIfAway: ReturnType<typeof vi.fn<NonNullable<ReaderMount['focusIfAway']>>>;
  readonly consumed: ReturnType<typeof vi.fn<() => void>>;
  readonly parser: MarkdownParser;
}

function harness(md = MD, withFlash = true): Harness {
  const inputs: ReaderMountInput[] = [];
  const flash = vi.fn<NonNullable<ReaderMount['flash']>>();
  const openAt = vi.fn<NonNullable<ReaderMount['openAt']>>();
  const goto = vi.fn<NonNullable<ReaderMount['goto']>>();
  const focusIfAway = vi.fn<NonNullable<ReaderMount['focusIfAway']>>();
  const handle = {
    destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), openAt, goto, focusIfAway, seed: { hosted: false as const }, follow: vi.fn(),
    ...(withFlash ? { flash } : {}),
  };
  const parser = vi.fn<MarkdownParser>(async (): Promise<ParseOutcome> => parseMarkdown('# Formatted', 'docs'));
  return {
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => rendered(md)),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); return handle as ReaderMount; }),
      images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    },
    inputs, flash, openAt, goto, focusIfAway, consumed: vi.fn<() => void>(), parser,
  };
}

function frame(h: Harness, pending: string | null, md = MD): ReactNode {
  const assets: DocsAssetContextValue = { loaders: fakeLoaders().loaders, queue: createFetchQueue(), onDraftAsset: vi.fn() };
  return (
    <DocsAssetContext value={assets}>
      <ReaderFrame
        key="k1" show={fileResponse(md).show} bodyKey="k1" link={{ ...LINK, onFragment: vi.fn() }}
        parser={h.parser} reader={h.reader} pendingFragment={pending} onFragmentConsumed={h.consumed}
      />
    </DocsAssetContext>
  );
}

async function ready(h: Harness): Promise<ReaderMountInput> {
  await waitFor(() => expect(h.inputs.length).toBeGreaterThan(0));
  return h.inputs[h.inputs.length - 1] as ReaderMountInput;
}

async function settled(): Promise<void> {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

beforeEach(() => {
  vi.mocked(navigate).mockClear();
  vi.mocked(replaceFragment).mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the frame\'s arrival at a fragment (wave 97, D-9348)', () => {
  it('an anchor under a heading opens the frame at the HEADING, and the heading is flashed once', async () => {
    const h = harness();
    render(frame(h, 'g-2'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash, 'the frame lands on the heading, never on the anchor first').toBe('goal-two');
    expect(h.flash).toHaveBeenCalledTimes(1);
    expect(h.flash).toHaveBeenCalledWith('goal-two');
    act(() => { input.onReady(); });
    expect(h.flash, 'the ready adds no second flash').toHaveBeenCalledTimes(1);
    expect(h.consumed).toHaveBeenCalledTimes(1);
  });

  it('a heading id opens as written and is flashed', async () => {
    const h = harness();
    render(frame(h, 'goal-one'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('goal-one');
    expect(h.flash).toHaveBeenCalledWith('goal-one');
  });

  it('a lone anchor opens as before and flashes nothing (the frame flashes by id alone)', async () => {
    const h = harness();
    render(frame(h, 'lone'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('lone');
    expect(h.flash).not.toHaveBeenCalled();
  });

  it('CONTROL: a fragment that names nothing opens as before and flashes nothing', async () => {
    const h = harness();
    render(frame(h, 'no-such-place'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('no-such-place');
    expect(h.flash).not.toHaveBeenCalled();
  });

  it('no fragment: no opening hash and no flash', async () => {
    const h = harness();
    render(frame(h, null));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBeNull();
    expect(h.flash).not.toHaveBeenCalled();
  });

  it('the arrival moves nothing else: no focus is taken, no place is gone to, the address is not written', async () => {
    const h = harness();
    render(frame(h, 'g-1'));
    const input = await ready(h);
    await settled();
    act(() => { input.onReady(); });
    expect(h.goto).not.toHaveBeenCalled();
    expect(h.focusIfAway).not.toHaveBeenCalled();
    expect(replaceFragment).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a mount with no flash (the reader lab, an older adapter) lands as before', async () => {
    const h = harness(MD, false);
    render(frame(h, 'g-1'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('goal-one');
    act(() => { input.onReady(); });
    expect(h.consumed).toHaveBeenCalledTimes(1);
  });
});

describe('a link to this very page spelled with its file name (the reopening)', () => {
  it('reopens the frame at the anchor\'s heading and flashes it after openAt; the address keeps the link\'s own spelling', async () => {
    const h = harness();
    render(frame(h, null));
    const input = await ready(h);
    await settled();
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'g-2' }); });
    expect(h.openAt).toHaveBeenCalledWith('goal-two');
    expect(h.flash).toHaveBeenCalledWith('goal-two');
    expect(h.openAt.mock.invocationCallOrder[0]!, 'the flash is asked after openAt, which drops a held command')
      .toBeLessThan(h.flash.mock.invocationCallOrder[0]!);
    expect(replaceFragment).toHaveBeenCalledWith('g-2');
  });

  it('CONTROL: a reopening at a place that names nothing opens as before and flashes nothing', async () => {
    const h = harness();
    render(frame(h, null));
    const input = await ready(h);
    await settled();
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'caf%C3%A9' }); });
    expect(h.openAt).toHaveBeenCalledWith('café');
    expect(h.flash).not.toHaveBeenCalled();
  });
});

describe('the bridge\'s flash (the one adapter over the library\'s mount)', () => {
  it('asks the live frame\'s goto with the id alone, and drops an id outside the library\'s fragment grammar', async () => {
    const goto = vi.fn();
    const live = { update: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), destroy: vi.fn(), command: vi.fn(), closeOverlay: vi.fn(), goto, printFigures: vi.fn() };
    let adapters: HostAdapters | null = null;
    const mount = vi.fn((_el: HTMLElement, o: { document: RenderInput; adapters: HostAdapters }) => { adapters = o.adapters; return live as unknown as DocFrame; });
    const store = { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 };
    const m = await mountReader(document.createElement('div'), {
      document: { result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: 'T', frontList: null } } },
      bytes: 100, docKey: 'demo:sec:a/b.md', title: 'b.md', prefs: { theme: 'auto' },
      onLink: vi.fn(), onHash: vi.fn(), copy: vi.fn(), onReady: vi.fn(), onFallback: vi.fn(), onPlace: vi.fn(),
    }, {
      mount: mount as unknown as typeof mountDocFrame, store: () => store,
      assets: () => Promise.resolve({ guard: 'g', bootstrap: 'b', enhance: 'e', css: 'c' }), mermaid: () => Promise.resolve('M'), e17: 'does-not-hold',
    });
    (adapters as HostAdapters | null)!.onReady!();
    m.flash!('goal-two');
    expect(goto.mock.lastCall, 'the id alone: no `from`, so the library flashes').toEqual(['goal-two']);
    for (const bad of ['bad id', 'a/b', 'x#y', 'a'.repeat(257)]) m.flash!(bad);
    expect(goto, 'an id outside the grammar is dropped, never sent').toHaveBeenCalledTimes(1);
  });
});
