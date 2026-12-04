// Wave 97 (run 4918): the plain view's arrival mark (plan 2026-12-04-docs-fragment-arrival-mark §4). `DocsLeaf`'s one actor
// puts the fixed attribute on the place a fragment names, after the scroll that was already there, and takes it off after
// `FRAGMENT_MARK_MS`; a same-page fragment link's click marks the same way. Focus, scroll and history are as before. The plain
// view's ids are the pipeline's own (footnotes: its headings carry none), so every case arrives at a footnote. Placeholders only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DocsLeaf } from '../src/docs/DocsLeaf';
import { ARRIVAL_MARK_ATTR, FRAGMENT_MARK_MS } from '../src/docs/fragmentMark';
import { pinFor, type DocsVisit } from '../src/docs/useDocsVisit';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { DocsHostContext, type DocsHost } from '../src/docs/docsHost';
import { DocsScreen } from '../src/screens/DocsScreen';
import { NO_RANGE_VISIT, entry, fakeLoaders, fileResponse, okTree, pageAt, treeOk, treeResponse } from './docsFixtures';

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
/** Two notes, and a same-page link to each. */
const DOC = '# B\n\nOne.[^1] Two.[^2]\n\n[to the first](#user-content-fn-1) and [to the second](#user-content-fn-2)\n\n[^1]: The first note.\n[^2]: The second note.\n';
const NOTE_1 = 'article li#user-content-fn-1';

function renderLeaf(over: Partial<DocsVisit> = {}, text = DOC) {
  const tree = treeOk({ entries: [entry('specs', 'b.md')] });
  const page = pageAt('/docs/demo/specs/b.md');
  if (page.kind !== 'path') throw new Error('fixture: not a leaf');
  const pin = pinFor(tree, page);
  if (pin === null || (pin.kind === 'draft' && pin.fp === null)) throw new Error('fixture: no pin');
  const visit: DocsVisit = {
    tree: { s: 'ok', answer: treeResponse(tree), receivedAt: 0 },
    file: { s: 'ok', pin, answer: { ...fileResponse(text), contentClass: 'markdown' }, receivedAt: 0 },
    freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
    ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
    ...over,
  };
  return { visit, ...render(<DocsLeaf visit={visit} tree={tree} page={page} parser={parser} />) };
}

const marked = (c: HTMLElement): string[] => [...c.querySelectorAll(`[${ARRIVAL_MARK_ATTR}]`)].map((e) => e.id);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

describe('a direct load or a link from another page (the visit\'s pending fragment)', () => {
  it('marks the place after the scroll, for FRAGMENT_MARK_MS, and the scroll and the spending are as before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container, visit } = renderLeaf({ pendingFragment: 'user-content-fn-1' });
    await waitFor(() => expect(marked(container)).toEqual(['user-content-fn-1']));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(container.querySelector(NOTE_1));
    expect(visit.setFragment).toHaveBeenCalledWith(null);
    expect(container.querySelector(NOTE_1)!.getAttribute(ARRIVAL_MARK_ATTR), 'a fixed attribute with no value: no document text').toBe('');
    act(() => { vi.advanceTimersByTime(FRAGMENT_MARK_MS - 50); });
    expect(marked(container), 'still marked just before the deadline').toEqual(['user-content-fn-1']);
    act(() => { vi.advanceTimersByTime(60); });
    expect(marked(container), 'gone by itself at the deadline').toEqual([]);
  });

  it('CONTROL: a fragment that names nothing marks nothing and scrolls nothing', async () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container, visit } = renderLeaf({ pendingFragment: 'no-such-place' });
    await waitFor(() => expect(visit.setFragment).toHaveBeenCalledWith(null));
    expect(marked(container)).toEqual([]);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('takes no focus and adds no history entry', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const before = { focus: document.activeElement, length: history.length, href: location.href };
    const { container } = renderLeaf({ pendingFragment: 'user-content-fn-1' });
    await waitFor(() => expect(marked(container)).toEqual(['user-content-fn-1']));
    expect(document.activeElement).toBe(before.focus);
    expect(history.length).toBe(before.length);
    expect(location.href).toBe(before.href);
  });

  it('leaving the leaf takes the mark off at once: no deadline outlives it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container, unmount } = renderLeaf({ pendingFragment: 'user-content-fn-1' });
    await waitFor(() => expect(marked(container)).toEqual(['user-content-fn-1']));
    const note = container.querySelector(NOTE_1)!;
    const timers = vi.getTimerCount();
    unmount();
    expect(note.hasAttribute(ARRIVAL_MARK_ATTR)).toBe(false);
    expect(vi.getTimerCount(), 'the mark\'s deadline was cleared with the leaf').toBe(timers - 1);
  });
});

describe('a same-page fragment link', () => {
  it('marks the place it scrolls to, and a second arrival replaces the mark and restarts its span', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container } = renderLeaf();
    const first = await screen.findByRole('link', { name: 'to the first' });
    const length = history.length;
    fireEvent.click(first);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(marked(container)).toEqual(['user-content-fn-1']);
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByRole('link', { name: 'to the second' }));
    expect(marked(container), 'the second arrival replaces the first').toEqual(['user-content-fn-2']);
    act(() => { vi.advanceTimersByTime(FRAGMENT_MARK_MS - 50); });
    expect(marked(container), 'the second mark runs its own span').toEqual(['user-content-fn-2']);
    fireEvent.click(screen.getByRole('link', { name: 'to the second' }));
    act(() => { vi.advanceTimersByTime(FRAGMENT_MARK_MS - 50); });
    expect(marked(container), 'an arrival at the same place restarts its span').toEqual(['user-content-fn-2']);
    act(() => { vi.advanceTimersByTime(60); });
    expect(marked(container)).toEqual([]);
    expect(history.length, 'no history entry').toBe(length);
  });

  it('CONTROL: a same-page link to nothing marks nothing and leaves a standing mark alone', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container } = renderLeaf({}, DOC.replace('(#user-content-fn-2)', '(#nowhere)'));
    fireEvent.click(await screen.findByRole('link', { name: 'to the first' }));
    expect(marked(container)).toEqual(['user-content-fn-1']);
    fireEvent.click(screen.getByRole('link', { name: 'to the second' }));
    expect(marked(container), 'nothing named: the standing mark stays').toEqual(['user-content-fn-1']);
  });

  it('an arrival at the place already marked takes the mark off, reads the layout once, then marks it again (the fade restarts)', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const { container } = renderLeaf();
    const first = await screen.findByRole('link', { name: 'to the first' });
    fireEvent.click(first);
    const note = container.querySelector(NOTE_1)!;
    const seen: boolean[] = [];
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this === note) seen.push(this.hasAttribute(ARRIVAL_MARK_ATTR));
      return 0;
    });
    fireEvent.click(first);
    expect(seen, 'one layout read of the place, while the mark is off').toEqual([false]);
    expect(marked(container), 'and the mark is back on').toEqual(['user-content-fn-1']);
  });
});

describe('the drawer\'s Previous (the screen\'s arrival count; review 4954 F2, ruled a mark)', () => {
  it('re-arrives at the entry\'s fragment: the place is scrolled to and marked again, as any arrival is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    let incoming: string | null = 'user-content-fn-1';
    const host: DocsHost = {
      here: () => '/docs/demo/specs/b.md', incomingFragment: () => incoming, follow: vi.fn(), back: vi.fn(), writeFragment: vi.fn(),
      entryState: () => ({}), setEntryState: vi.fn(), onMove: () => () => {}, openVisit: () => { throw new Error('no frame here'); },
    };
    const r = fileResponse(DOC);
    const f = fakeLoaders({
      tree: okTree(treeOk({ entries: [entry('specs', 'b.md')] })),
      file: { s: 'ok', value: { ...r, show: { ...r.show, path: 'b.md' } } },
    });
    const at = (arrival: number) => (
      <DocsHostContext value={host}>
        <DocsScreen surface="drawer" path="/docs/demo/specs/b.md" search="" loaders={f.loaders} parser={parser} reader={null} arrival={arrival} />
      </DocsHostContext>
    );
    const { container, rerender } = render(at(0));
    await waitFor(() => expect(marked(container), 'CONTROL: the drawer\'s first arrival marks').toEqual(['user-content-fn-1']));
    act(() => { vi.advanceTimersByTime(FRAGMENT_MARK_MS + 10); });
    expect(marked(container)).toEqual([]);
    const scrolls = scroll.mock.calls.length;
    incoming = 'user-content-fn-2';
    rerender(at(1));
    await waitFor(() => expect(marked(container), 'the Previous marks the place it steps back to').toEqual(['user-content-fn-2']));
    expect(scroll.mock.calls.length, 'one scroll, as before the wave').toBe(scrolls + 1);
    act(() => { vi.advanceTimersByTime(FRAGMENT_MARK_MS + 10); });
    expect(marked(container), 'gone by itself at the deadline').toEqual([]);
  });
});
