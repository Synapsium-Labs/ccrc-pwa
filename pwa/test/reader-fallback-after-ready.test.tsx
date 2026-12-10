// A frame that reports ready and then an error (wave 126, `close-fu-reader-fallback-after-ready-keeps-anchor`). Wave 123's reader
// browser cases met it once in 80 runs: the frame posts `ready` and an error back to back. `ready` spends the opening's fragment, so
// the plain view that replaces the frame opened at the document's top, not at the section the link named. The plain view after a
// frame error opens at the place the opening carried, whether the error came before `ready` or after it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import { READER_FALLBACK_NOTE } from '../src/docs/reader/readerText';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { DocsScreen } from '../src/screens/DocsScreen';
import { fakeLoaders, okFile } from './docsFixtures';

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};

/** A reader whose frame double reports nothing by itself: a case posts `ready` and the error through the input it was handed. */
function frameDouble(): { reader: ReaderDeps; inputs: ReaderMountInput[] } {
  const inputs: ReaderMountInput[] = [];
  const handle = { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), openAt: vi.fn(), seed: { hosted: false as const }, follow: vi.fn() };
  return {
    inputs,
    reader: {
      render: async () => RENDERED,
      mount: async (_el, input) => { inputs.push(input); return handle as unknown as ReaderMount; },
      images: async () => ({ urls: {}, drafts: 0, auth: 0 }),
    },
  };
}

async function settled(): Promise<void> {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

// The plain view draws an id for a footnote, not for a heading, so the place the opening names here is a footnote's.
const TEXT = 'Top.[^1]\n\n## Intro\n\nOne.\n\n[^1]: The note.\n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

describe('the plain view after a frame error opens at the place the opening named', () => {
  it.each([
    ['before', false],
    ['after', true],
  ])('an error %s ready: the plain view scrolls the element the fragment names', async (_when, readyFirst) => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
    const d = frameDouble();
    history.pushState(null, '', '/docs/demo/specs/a.md#user-content-fn-1');
    const { container } = render(<DocsScreen
      path="/docs/demo/specs/a.md" search="" loaders={fakeLoaders({ file: okFile(TEXT) }).loaders} parser={parser} reader={d.reader}
    />);
    await waitFor(() => expect(d.inputs.length).toBe(1));
    const input = d.inputs[0] as ReaderMountInput;
    expect(input.document.initialHash).toBe('user-content-fn-1');
    await settled();
    // The frame double: `ready`, then the error, back to back (or the error alone).
    act(() => {
      if (readyFirst) input.onReady();
      input.onFallback('error');
    });
    expect(await screen.findByText(READER_FALLBACK_NOTE)).toBeInTheDocument();
    // The plain view parses the document after the note shows, so wait for its footnote.
    const target = await waitFor(() => {
      const el = container.querySelector('article li#user-content-fn-1');
      expect(el, 'the plain view draws the footnote').not.toBeNull();
      return el;
    });
    await waitFor(() => expect(scroll.mock.contexts).toContain(target));
  });

  it('a frame reopened at a same-page link\'s anchor, then ready, then an error: the plain view scrolls that anchor', async () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
    const d = frameDouble();
    history.pushState(null, '', '/docs/demo/specs/a.md');
    const { container } = render(<DocsScreen
      path="/docs/demo/specs/a.md" search="" loaders={fakeLoaders({ file: okFile(TEXT) }).loaders} parser={parser} reader={d.reader}
    />);
    await waitFor(() => expect(d.inputs.length).toBe(1));
    const input = d.inputs[0] as ReaderMountInput;
    expect(input.document.initialHash).toBeNull();
    await settled();
    act(() => { input.onReady(); });
    // A link to this very page spelled with its file name: the frame is opened again at the anchor, and that frame reports ready.
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'user-content-fn-1' }); });
    await settled();
    act(() => {
      input.onReady();
      input.onFallback('error');
    });
    expect(await screen.findByText(READER_FALLBACK_NOTE)).toBeInTheDocument();
    // The plain view parses the document after the note shows, so wait for its footnote.
    const target = await waitFor(() => {
      const el = container.querySelector('article li#user-content-fn-1');
      expect(el, 'the plain view draws the footnote').not.toBeNull();
      return el;
    });
    await waitFor(() => expect(scroll.mock.contexts).toContain(target));
  });
});

// Two footnotes: the opening names the first, and the reader's later place names the second.
const TWO = 'Top.[^1] More.[^2]\n\n## Intro\n\nOne.\n\n[^1]: The note.\n\n[^2]: The other note.\n';
const FN1 = 'user-content-fn-1';
const FN2 = 'user-content-fn-2';

/** Opens `a.md` at the first footnote and reports the frame ready, so the opening's place is spent. */
async function openedAtFirstThenReady(): Promise<{ input: ReaderMountInput; container: HTMLElement; scroll: ReturnType<typeof vi.spyOn> }> {
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
  const d = frameDouble();
  history.pushState(null, '', `/docs/demo/specs/a.md#${FN1}`);
  const { container } = render(<DocsScreen
    path="/docs/demo/specs/a.md" search="" loaders={fakeLoaders({ file: okFile(TWO) }).loaders} parser={parser} reader={d.reader}
  />);
  await waitFor(() => expect(d.inputs.length).toBe(1));
  const input = d.inputs[0] as ReaderMountInput;
  expect(input.document.initialHash).toBe(FN1);
  await settled();
  act(() => { input.onReady(); });
  await settled();
  return { input, container, scroll };
}

/** The plain view's footnote `id`, once the plain view has drawn it. */
async function footnote(container: HTMLElement, id: string): Promise<Element> {
  expect(await screen.findByText(READER_FALLBACK_NOTE)).toBeInTheDocument();
  return waitFor(() => {
    const el = container.querySelector(`article li#${id}`);
    expect(el, `the plain view draws ${id}`).not.toBeNull();
    return el as Element;
  });
}

// Wave 126 fix round 1 (review 5663, call 4770): the place a fallback after ready hands back follows the reader, and an anchor the
// visit holds for a frame not yet ready is never replaced by an older place.
describe('the plain view after a fallback after ready opens where the reader last was', () => {
  it('F1: a same-page link reopens the frame at a second anchor, which fails before its ready: the second, not the opening', async () => {
    const { input, container, scroll } = await openedAtFirstThenReady();
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: FN2 }); });
    await settled();
    act(() => { input.onFallback('error'); });
    const second = await footnote(container, FN2);
    await waitFor(() => expect(scroll.mock.contexts).toContain(second));
    await settled();
    expect(scroll.mock.contexts, 'the opening\'s place is not handed back over the newer anchor')
      .not.toContain(container.querySelector(`article li#${FN1}`));
  });

  it('F2 (a): a Back onto a jump made from the very top, then the frame fails: the plain view opens at the top', async () => {
    const { input, container, scroll } = await openedAtFirstThenReady();
    act(() => { input.onHash(FN2, { push: true, from: null, inGrammar: true }); });
    await settled();
    act(() => { history.back(); });
    await settled();
    act(() => { input.onFallback('error'); });
    await footnote(container, FN1);
    await settled();
    expect(scroll.mock.contexts, 'no footnote is scrolled: the reader was at the top').toEqual([]);
  });

  it('F2 (b): a jump to a second place, then the frame fails: the plain view opens at the second', async () => {
    const { input, container, scroll } = await openedAtFirstThenReady();
    act(() => { input.onHash(FN2, { push: true, from: 'tok', inGrammar: true }); });
    await settled();
    act(() => { input.onFallback('error'); });
    const second = await footnote(container, FN2);
    await waitFor(() => expect(scroll.mock.contexts).toContain(second));
    await settled();
    expect(scroll.mock.contexts, 'not the opening\'s place').not.toContain(container.querySelector(`article li#${FN1}`));
  });
});
