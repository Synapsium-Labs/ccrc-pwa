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
