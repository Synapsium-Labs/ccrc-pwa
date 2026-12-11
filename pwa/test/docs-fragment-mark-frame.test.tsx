// Wave 97 (run 4918): the reader frame's arrival at a fragment (plan 2026-12-04-docs-fragment-arrival-mark §3, option A,
// D-9348). `ReaderFrame` hands the bridge the fragment decoded once, as before the wave; the bridge decides the arrival over the
// html the library rendered, with the library's own grammar: an anchor under a heading opens the frame at the heading (one landing,
// never the anchor first), and the place it opened at is flashed by the library's `goto(id)` at the `ready` of the frame that
// opened there. The flash travels with the opening (review 4954 F1, F13): never sent to a frame that is about to go, never dropped
// by a remount or a held command before `ready`. Every case injects the library's `mount`; none reaches a worker, the library's host
// or a server. Placeholders only (`demo`).
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { render as renderMd } from '@synapsium-labs/pinax-lib/render';
import { DOC_SECTION_SLUGS } from '../../shared/docs';
import { DocsAssetContext, type DocsAssetContextValue } from '../src/docs/DocImage';
import type { DocLinkContextValue } from '../src/docs/DocLink';
import { ReaderFrame, type ReaderDeps } from '../src/docs/ReaderFrame';
import { mountReader, type ReaderMount, type ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderLayout } from '../src/docs/reader/policy';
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

function htmlOf(md: string): string {
  const r = renderMd(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture not rendered: ${r.outcome}`);
  return r.html;
}
const HTML = htmlOf(MD);

function rendered(md: string): ReaderRenderOutcome {
  return {
    kind: 'rendered',
    result: { outcome: 'rendered', html: htmlOf(md), meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
    mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
    images: [],
    imagesTruncated: false,
  };
}

/** One library frame as the bridge sees it: its `goto` (the flash is `goto(id)` with no `from`) and its `destroy`. */
interface LibFrame {
  readonly goto: Mock<(id: string, from?: string) => void>;
  readonly destroy: Mock<() => void>;
}

const STUB_ASSETS = { guard: 'g', bootstrap: 'b', enhance: 'e', css: 'c' };

/** The real `mountReader` over an injected library `mount`. The live layout's texts load at once; any other layout's are held
 *  until `release` (or `fail`, which rejects them), so a swap can be caught while it loads. `ready(n)` is frame `n`'s own `ready`.
 *  `html` replaces the two-goal fixture's rendered html. */
async function bridge(o: { hash?: string; onPlace?: boolean; layout?: ReaderLayout; html?: string } = {}) {
  const initial = o.layout ?? 'default';
  const frames: LibFrame[] = [];
  const opened: { document: RenderInput; adapters: HostAdapters }[] = [];
  const mount = vi.fn((_el: HTMLElement, opts: { document: RenderInput; adapters: HostAdapters }) => {
    opened.push(opts);
    const f = {
      goto: vi.fn(), destroy: vi.fn(), setReading: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), update: vi.fn(), command: vi.fn(),
      closeOverlay: vi.fn(), printFigures: vi.fn(),
    };
    frames.push(f);
    return f as unknown as DocFrame;
  });
  const held = new Map<ReaderLayout, { resolve: () => void; reject: () => void }>();
  const el = document.createElement('div');
  document.body.append(el);
  const m = await mountReader(el, {
    document: {
      result: { outcome: 'rendered', html: o.html ?? HTML, meta: { title: 'T', frontList: null } },
      ...(o.hash === undefined ? {} : { initialHash: o.hash }),
    },
    bytes: 100, docKey: 'demo:sec:a/b.md', title: 'b.md', prefs: { theme: 'auto' },
    onLink: vi.fn(), onHash: vi.fn(), copy: vi.fn(), onReady: vi.fn(), onFallback: vi.fn(),
    ...(o.onPlace === false ? {} : { onPlace: vi.fn() }),
    ...(initial === 'default' ? {} : { layout: initial }),
  }, {
    mount: mount as unknown as typeof mountDocFrame, store: () => null, mermaid: () => Promise.resolve('M'), e17: 'does-not-hold',
    assets: (layout) => (layout === initial
      ? Promise.resolve(layout === 'default' ? STUB_ASSETS : { ...STUB_ASSETS, enhance: `e:${layout}`, layoutCss: `css:${layout}` })
      : new Promise((resolve, reject) => {
        held.set(layout, {
          resolve: () => resolve(layout === 'default' ? STUB_ASSETS : { ...STUB_ASSETS, enhance: `e:${layout}`, layoutCss: `css:${layout}` }),
          reject: () => reject(new Error(`the ${layout} texts did not load`)),
        });
      })),
  });
  return {
    m, frames,
    /** Each frame's opening hash, in mount order (`null` for none). */
    hashes: (): (string | null)[] => opened.map((x) => x.document.initialHash ?? null),
    /** Each frame's layout texts, in mount order: the enhance text it was mounted with (`e` for default, `e:<layout>` else). */
    texts: (): (string | undefined)[] => opened.map((x) => x.adapters.assets?.enhance),
    ready: (n: number): void => { opened[n]!.adapters.onReady!(); },
    release: (l: ReaderLayout): void => { held.get(l)!.resolve(); },
    fail: (l: ReaderLayout): void => { held.get(l)!.reject(); },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the bridge\'s arrival: where a frame opens and what it flashes (the real bridge)', () => {
  it('an anchor under a heading opens the frame at the HEADING; the flash waits for that frame\'s ready (the hold)', async () => {
    const b = await bridge({ hash: 'g-2' });
    expect(b.hashes(), 'the frame lands on the heading, never on the anchor first').toEqual(['goal-two']);
    expect(b.frames[0]!.goto, 'nothing is sent before ready: the library drops a command then').not.toHaveBeenCalled();
    b.ready(0);
    expect(b.frames[0]!.goto.mock.calls, 'the id alone, no `from`: the library flashes it').toEqual([['goal-two']]);
  });

  it('a heading id opens as written and is flashed; a lone anchor, a place that names nothing and no hash flash nothing', async () => {
    const heading = await bridge({ hash: 'goal-one' });
    heading.ready(0);
    expect(heading.hashes()).toEqual(['goal-one']);
    expect(heading.frames[0]!.goto.mock.calls).toEqual([['goal-one']]);
    for (const hash of ['lone', 'no-such-place', undefined]) {
      const b = await bridge(hash === undefined ? {} : { hash });
      b.ready(0);
      expect(b.hashes(), String(hash)).toEqual([hash ?? null]);
      expect(b.frames[0]!.goto, String(hash)).not.toHaveBeenCalled();
    }
  });

  it('a mount with no `onPlace` (the reader lab) opens at the heading and sends no goto', async () => {
    const b = await bridge({ hash: 'g-1', onPlace: false });
    b.ready(0);
    expect(b.hashes()).toEqual(['goal-one']);
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
  });

  // Wave 126 (D-9533): a command held before ready moves the reader away from the arrival, so flashing the arrival first would mark
  // the place being left. The held command replaces the flash.
  it('a Back held before ready replaces the flash: the Back alone', async () => {
    const b = await bridge({ hash: 'g-2' });
    b.m.goto!('goal-one', 'token');
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
    b.ready(0);
    expect(b.frames[0]!.goto.mock.calls, 'no flash of the place being left').toEqual([['goal-one', 'token']]);
  });

  // Review 5663 F3: a held command the frame refuses moves nothing, so the frame stands at its arrival, which is marked as it is with
  // nothing held.
  it('a held Back the frame refuses: the arrival is flashed after it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = await bridge({ hash: 'g-2' });
    b.frames[0]!.goto.mockImplementation((_id: string, from?: string) => { if (from !== undefined) throw new Error('refused'); });
    b.m.goto!('goal-one', 'token');
    b.ready(0);
    expect(b.frames[0]!.goto.mock.calls, 'the refused Back, then the flash of the arrival').toEqual([['goal-one', 'token'], ['goal-two']]);
  });

  it('a frame replaced before its ready hands its opening and its flash to the frame that replaces it', async () => {
    // Review 4954 F13: a layout chosen while the first frame loads remounts before its ready.
    const b = await bridge({ hash: 'g-2' });
    b.m.remount!({ layout: 'review' });
    b.release('review');
    await vi.waitFor(() => { expect(b.frames).toHaveLength(2); });
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.hashes(), 'the new frame opens where the first was going').toEqual(['goal-two', 'goal-two']);
    b.ready(0);
    expect(b.frames[0]!.goto, 'the frame that went is sent nothing, even by its late ready').not.toHaveBeenCalled();
    expect(b.frames[1]!.goto, 'nothing before the new frame\'s ready').not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto.mock.calls).toEqual([['goal-two']]);
    // CONTROL: a frame replaced after its ready hands nothing on: the next one opens with no hash, so the stored place wins.
    b.m.remount!({ layout: 'default' });
    await vi.waitFor(() => { expect(b.frames).toHaveLength(3); });
    b.ready(2);
    expect(b.hashes()[2]).toBeNull();
    expect(b.frames[2]!.goto).not.toHaveBeenCalled();
  });

  it('a same-page reopening opens a new frame at the anchor\'s heading and flashes it at THAT frame\'s ready', async () => {
    const b = await bridge();
    b.ready(0);
    b.m.openAt!('g-1');
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
    expect(b.hashes()).toEqual([null, 'goal-one']);
    expect(b.frames[1]!.goto).not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto.mock.calls).toEqual([['goal-one']]);
  });

  it('a reopening that rides reader mode\'s swap into default: the old frame gets no command, the new frame flashes', async () => {
    // Review 4954 F1, the behaviour lens's probe: {"oldFrameGoto":[["goal-two"]],"oldFrameDestroyed":1,
    // "newFrameInitialHash":"goal-two","newFrameGoto":[]} before the fix; here the old frame's goto is empty and the new frame's is not.
    const b = await bridge({ layout: 'review' });
    b.ready(0);
    b.m.remount!({ layout: 'default', reading: 'screens' });
    b.m.openAt!('g-2');
    expect(b.frames, 'the anchor rides the swap: nothing is mounted yet').toHaveLength(1);
    expect(b.frames[0]!.goto, 'the frame about to go is sent nothing').not.toHaveBeenCalled();
    b.release('default');
    await vi.waitFor(() => { expect(b.frames).toHaveLength(2); });
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.frames[0]!.goto, 'the old frame never flashed').not.toHaveBeenCalled();
    expect(b.hashes()[1], 'the swap opens at the heading').toBe('goal-two');
    expect(b.frames[1]!.goto).not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto.mock.calls, 'the new frame flashes at its own ready').toEqual([['goal-two']]);
  });

  it('a riding anchor whose swap does not mount opens in the live layout and is flashed once at that frame\'s ready', async () => {
    // Review 5001 A1: both arms of the swap that does not mount (`keepFrame`), one rig each.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The swap dropped: a request for the layout the frame already carries.
    const dropped = await bridge({ layout: 'review' });
    dropped.ready(0);
    dropped.m.remount!({ layout: 'default', reading: 'screens' });
    dropped.m.openAt!('g-2');
    const kept = vi.fn();
    dropped.m.remount!({ layout: 'review', onKept: kept });
    expect(kept).toHaveBeenCalledTimes(1);
    expect(dropped.frames, 'the anchor opens now').toHaveLength(2);
    // Review 5017 B2 (wave 126): the layout the new frame is mounted in is read, not only promised by the title.
    expect(dropped.m.layout, 'the live layout stays the one the frame carries').toBe('review');
    expect(dropped.texts()[1], 'the new frame is mounted with the live layout\'s texts').toBe('e:review');
    expect(dropped.frames[0]!.goto, 'the frame that went is sent nothing').not.toHaveBeenCalled();
    expect(dropped.hashes()[1]).toBe('goal-two');
    expect(dropped.frames[1]!.goto, 'nothing before its ready').not.toHaveBeenCalled();
    dropped.ready(1);
    expect(dropped.frames[1]!.goto.mock.calls).toEqual([['goal-two']]);
    // The texts failing to load.
    const failed = await bridge({ layout: 'review' });
    failed.ready(0);
    failed.m.remount!({ layout: 'default', reading: 'screens' });
    failed.m.openAt!('g-1');
    failed.fail('default');
    await vi.waitFor(() => { expect(failed.frames).toHaveLength(2); });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(failed.m.layout, 'texts that did not load leave the live layout as it was').toBe('review');
    expect(failed.texts()[1], 'the new frame is mounted with the live layout\'s texts').toBe('e:review');
    expect(failed.frames[0]!.goto).not.toHaveBeenCalled();
    expect(failed.hashes()[1]).toBe('goal-one');
    expect(failed.frames[1]!.goto).not.toHaveBeenCalled();
    failed.ready(1);
    expect(failed.frames[1]!.goto.mock.calls).toEqual([['goal-one']]);
  });

  it('an anchor under a heading whose id is outside the library\'s grammar opens at the anchor and sends no goto', async () => {
    // Review 5001 G1: the bridge hands the arrival the library's own grammar. A 61-word heading slugs past its 256 characters, so
    // the frame would seed that hash as none; the anchor opens as before, and nothing is flashed.
    const words = Array.from({ length: 61 }, (_, i) => `word${i}`).join(' ');
    const b = await bridge({ html: htmlOf(`## ${words}\n<!-- id:g-long -->\n\nText.\n`), hash: 'g-long' });
    expect(b.hashes()).toEqual(['g-long']);
    b.ready(0);
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
  });
});

interface Harness {
  readonly reader: ReaderDeps;
  readonly inputs: ReaderMountInput[];
  readonly openAt: ReturnType<typeof vi.fn<NonNullable<ReaderMount['openAt']>>>;
  readonly goto: ReturnType<typeof vi.fn<NonNullable<ReaderMount['goto']>>>;
  readonly focusIfAway: ReturnType<typeof vi.fn<NonNullable<ReaderMount['focusIfAway']>>>;
  readonly consumed: ReturnType<typeof vi.fn<() => void>>;
  readonly parser: MarkdownParser;
}

function harness(md = MD): Harness {
  const inputs: ReaderMountInput[] = [];
  const openAt = vi.fn<NonNullable<ReaderMount['openAt']>>();
  const goto = vi.fn<NonNullable<ReaderMount['goto']>>();
  const focusIfAway = vi.fn<NonNullable<ReaderMount['focusIfAway']>>();
  const handle = {
    destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), openAt, goto, focusIfAway, seed: { hosted: false as const }, follow: vi.fn(),
  };
  const parser = vi.fn<MarkdownParser>(async (): Promise<ParseOutcome> => parseMarkdown('# Formatted', 'docs'));
  return {
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => rendered(md)),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); return handle as ReaderMount; }),
      images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    },
    inputs, openAt, goto, focusIfAway, consumed: vi.fn<() => void>(), parser,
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

describe('the body hands the bridge the fragment; the arrival is the bridge\'s', () => {
  beforeEach(() => {
    vi.mocked(navigate).mockClear();
    vi.mocked(replaceFragment).mockClear();
  });

  it('through the real bridge: the frame opens at the anchor\'s heading and flashes it at its ready, moving nothing else', async () => {
    const h = harness();
    const frames: LibFrame[] = [];
    const opened: { document: RenderInput; adapters: HostAdapters }[] = [];
    const lib = vi.fn((_el: HTMLElement, o: { document: RenderInput; adapters: HostAdapters }) => {
      opened.push(o);
      const f = { goto: vi.fn(), destroy: vi.fn(), setReading: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), update: vi.fn(), command: vi.fn(), closeOverlay: vi.fn() };
      frames.push(f);
      return f as unknown as DocFrame;
    });
    const reader: ReaderDeps = {
      ...h.reader,
      mount: (el, input) => mountReader(el, input, {
        mount: lib as unknown as typeof mountDocFrame, store: () => null, mermaid: () => Promise.resolve('M'), e17: 'does-not-hold',
        assets: () => Promise.resolve(STUB_ASSETS),
      }),
    };
    render(frame({ ...h, reader }, 'g-2'));
    await waitFor(() => expect(opened).toHaveLength(1));
    await settled();
    expect(opened[0]!.document.initialHash).toBe('goal-two');
    expect(frames[0]!.goto).not.toHaveBeenCalled();
    act(() => { opened[0]!.adapters.onReady!(); });
    expect(frames[0]!.goto.mock.calls).toEqual([['goal-two']]);
    expect(h.consumed, 'the fragment is spent at the ready, as before').toHaveBeenCalledTimes(1);
    expect(replaceFragment, 'the address keeps the fragment as written').not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a direct arrival hands the fragment decoded once, and sends no goto and takes no focus of its own', async () => {
    const h = harness();
    render(frame(h, 'g-2'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('g-2');
    act(() => { input.onReady(); });
    expect(h.goto).not.toHaveBeenCalled();
    expect(h.focusIfAway).not.toHaveBeenCalled();
    expect(h.consumed).toHaveBeenCalledTimes(1);
  });

  it('a link to this very page spelled with its file name reopens at the fragment decoded once; the address keeps its spelling', async () => {
    const h = harness();
    render(frame(h, null));
    const input = await ready(h);
    await settled();
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'g-2' }); });
    expect(h.openAt.mock.calls).toEqual([['g-2']]);
    expect(replaceFragment).toHaveBeenCalledWith('g-2');
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'caf%C3%A9' }); });
    expect(h.openAt.mock.lastCall).toEqual(['café']);
  });
});
