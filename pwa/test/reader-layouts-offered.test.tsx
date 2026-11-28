// The layouts the console OFFERS are one list (X2 P5.1, D-9177; review 4233, A2): `reader/offeredLayouts.ts`'s `READER_LAYOUTS_OFFERED`,
// apart from `READER_LAYOUTS` (the layouts that are known). The Layout row's options and its lookup, the palette's Layout commands and the
// mount decision (`readerMountLayout`, through the real Docs screen's mount) read it, so holding a layout back is one edit of it. This file
// answers that list with three of the five (`vi.mock`) and reads what each reader then does; the variant map, the page grammar and a stored
// pref's reading stay on the known list. Mutation row: the palette reading `READER_LAYOUTS` again reds the palette case.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DocsHead } from '../src/docs/DocsHead';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import { createReaderProgress } from '../src/docs/readerBar';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import { READER_LAYOUTS_OFFERED } from '../src/docs/reader/offeredLayouts';
import { readReaderLayout, resetReaderLayoutChoiceForTests } from '../src/docs/reader/layoutPref';
import { READER_LAYOUTS, layoutFromVariant, readerMountLayout, type ReaderLayout } from '../src/docs/reader/policy';
import { READER_LAYOUT_TEXT } from '../src/docs/reader/readerModeWords';
import { baseCommands } from '../src/command/commands';
import { NO_READER_PLACES, ReaderModeContext, useReaderMode, type ReaderModeFrame } from '../src/docs/useReaderMode';
import type { DocsVisit } from '../src/docs/useDocsVisit';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import {
  COMMIT_B, NO_RANGE_VISIT, entry, fakeLoaders, okFile, okTree, pageAt, treeOk, treeResponse,
} from './docsFixtures';

vi.mock('../src/lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/router')>()),
  navigate: vi.fn(),
  replaceFragment: vi.fn(),
}));

/** The list the readers read, answered with three of the five: `review` and `guided` held back. */
vi.mock('../src/docs/reader/offeredLayouts', () => ({ READER_LAYOUTS_OFFERED: ['default', 'classic', 'editorial'] }));

const PREFS_KEY = 'ccrc:reader:v1:pref:prefs';
const OFFERED: readonly ReaderLayout[] = ['default', 'classic', 'editorial'];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetReaderLayoutChoiceForTests();
  window.history.replaceState(null, '', '/');
});

/** matchMedia at `width` (a phone's, where Page details holds the Layout row), answered as an engine at that width answers it. */
function atWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = q === '(pointer: coarse)' ? false
      : (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

function fakeFrame(layout: ReaderLayout): ReaderModeFrame {
  return {
    ready: true, layout, live: layout, planned: 'off', focus: vi.fn(), setReading: vi.fn(), command: vi.fn(), title: 'a.md', progress: createReaderProgress(),
  };
}

function leafVisit(tree: ReturnType<typeof treeOk>): DocsVisit {
  return {
    tree: { s: 'ok', answer: treeResponse(tree), receivedAt: Date.now() },
    file: { s: 'loading', pin: { kind: 'committed', commit: COMMIT_B, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'a.md' } },
    freshness: { s: 'idle' }, updatedTo: null, pendingFragment: null,
    ...NO_RANGE_VISIT, retryTree: vi.fn(), retryFile: vi.fn(), refreshManual: vi.fn(), fetchFromOrigin: vi.fn(), setFragment: vi.fn(),
  };
}

/** The head over the real hook, with `frame` published as the body would publish it. */
function Harness(p: { readonly frame: ReaderModeFrame }): ReactNode {
  const { value, container } = useReaderMode({ doc: 'doc-a', plainView: false, places: NO_READER_PLACES });
  const setFrame = value.setFrame;
  const { frame } = p;
  useEffect(() => { setFrame(frame); }, [setFrame, frame]);
  const tree = treeOk({ entries: [entry('specs', 'a.md')] });
  return (
    <ReaderModeContext value={value}>
      <div ref={(el) => { container.setContainer(el); }} />
      <DocsHead page={pageAt('/docs/demo/specs/a.md')} visit={leafVisit(tree)} tree={tree} />
    </ReaderModeContext>
  );
}

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};
const parser: MarkdownParser = async () => parseMarkdown('# Formatted', 'docs');

/** The real Docs screen at `url` over a ready Markdown file, its reader mount recorded: the layout the mount carries is
 *  `readerMountLayout`'s answer over the stored layout and the address. */
function ScreenOf(p: { readonly url: string; readonly inputs: ReaderMountInput[] }): ReactNode {
  const q = p.url.indexOf('?');
  const [setup] = useState(() => ({
    loaders: fakeLoaders({ tree: okTree(treeOk({ commit: COMMIT_B, entries: [entry('specs', 'a.md')] })), file: okFile('# A\n') }).loaders,
    reader: {
      render: async () => RENDERED,
      images: async () => ({ urls: {}, drafts: 0, auth: 0 }),
      mount: async (_el, input) => {
        p.inputs.push(input);
        return { seed: { hosted: false }, follow: vi.fn(), setPrefs: vi.fn(), destroy: vi.fn(), command: vi.fn() } as unknown as ReaderMount;
      },
    } satisfies ReaderDeps,
  }));
  return (
    <DocsScreen
      path={q < 0 ? p.url : p.url.slice(0, q)} search={q < 0 ? '' : p.url.slice(q)} loaders={setup.loaders} parser={parser} reader={setup.reader}
    />
  );
}

describe('the layouts that are offered are one list (A2)', () => {
  it('CONTROL: the list this file answers is a subset of the known layouts, in their order', () => {
    expect([...READER_LAYOUTS_OFFERED]).toEqual([...OFFERED]);
    expect(OFFERED.every((l) => (READER_LAYOUTS as readonly string[]).includes(l))).toBe(true);
    expect([...READER_LAYOUTS], 'the known list is untouched').toEqual(['default', 'classic', 'editorial', 'review', 'guided']);
  });

  it('the real list holds default, whatever else is held back (review 4242, L2-4)', async () => {
    // Reader mode reads in default and the mount floor falls back to it: a list without it would offer a reader nothing to read in.
    // The real module, not this file's three-of-five answer.
    const real = await vi.importActual<typeof import('../src/docs/reader/offeredLayouts')>('../src/docs/reader/offeredLayouts');
    expect(real.READER_LAYOUTS_OFFERED, 'the real offered list lost default').toContain('default');
  });

  it('the Layout row offers the three layouts, and a choice outside them is not taken', () => {
    atWidth(412);
    render(<Harness frame={fakeFrame('classic')} />);
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: READER_LAYOUT_TEXT.label, hidden: true });
    expect([...select.options].map((o) => o.value), 'the options').toEqual([...OFFERED]);
    // A name the list does not offer is no choice: the lookup reads the offered list, so nothing is stored.
    const option = document.createElement('option');
    option.value = 'review';
    select.append(option);
    act(() => { fireEvent.change(select, { target: { value: 'review' } }); });
    expect(window.localStorage.getItem(PREFS_KEY), 'a held-back layout was chosen from the row').toBeNull();
    act(() => { fireEvent.change(select, { target: { value: 'editorial' } }); });
    expect(window.localStorage.getItem(PREFS_KEY), 'an offered layout is chosen').toBe('{"layout":"editorial"}');
  });

  it('the palette offers three Layout commands', () => {
    const ids = baseCommands().filter((c) => c.id.startsWith('reader-layout-')).map((c) => c.id);
    expect(ids).toEqual(OFFERED.map((l) => `reader-layout-${l}`));
  });

  it('the mount decision passes over a layout that is not offered, and answers as before for the rest', () => {
    // A `?variant=B` visit (review) that is held back: the device's layout opens.
    expect(readerMountLayout({ pref: 'classic', visit: layoutFromVariant('B'), chosen: null, readingOn: false })).toBe('classic');
    // A stored `review` that is held back, with no variant: `default`.
    expect(readerMountLayout({ pref: 'review', visit: null, chosen: null, readingOn: false })).toBe('default');
    // The page's own choice, held back: the visit's, then the device's.
    expect(readerMountLayout({ pref: 'classic', visit: 'editorial', chosen: 'guided', readingOn: false })).toBe('editorial');
    expect(readerMountLayout({ pref: 'classic', visit: 'guided', chosen: 'review', readingOn: false })).toBe('classic');
    // Everything else is as before: offered layouts keep their precedence, and reader mode on reads default.
    for (const pref of OFFERED) {
      for (const visit of [null, ...OFFERED]) {
        for (const chosen of [null, ...OFFERED]) {
          expect(readerMountLayout({ pref, visit, chosen, readingOn: false }), `${pref}/${String(visit)}/${String(chosen)}`).toBe(chosen ?? visit ?? pref);
          expect(readerMountLayout({ pref, visit, chosen, readingOn: true }), `reading ${pref}/${String(visit)}/${String(chosen)}`).toBe('default');
        }
      }
    }
  });

  it('the Docs screen mounts the offered layout: ?variant=B with a stored classic mounts classic, a stored review with no variant mounts default', async () => {
    window.localStorage.setItem(PREFS_KEY, '{"layout":"classic"}');
    window.history.replaceState(null, '', '/docs/demo/specs/a.md?variant=B');
    const held: ReaderMountInput[] = [];
    render(<ScreenOf url="/docs/demo/specs/a.md?variant=B" inputs={held} />);
    await waitFor(() => { expect(held).toHaveLength(1); });
    expect(held[0]!.layout, '?variant=B (review, held back) opened the held-back layout').toBe('classic');
    cleanup();
    window.localStorage.setItem(PREFS_KEY, '{"layout":"review"}');
    expect(readReaderLayout(), 'the stored pref is still read on the known list').toBe('review');
    window.history.replaceState(null, '', '/docs/demo/specs/a.md');
    const plain: ReaderMountInput[] = [];
    render(<ScreenOf url="/docs/demo/specs/a.md" inputs={plain} />);
    await waitFor(() => { expect(plain).toHaveLength(1); });
    expect(plain[0]!.layout, 'a stored held-back layout opened').toBe('default');
  });
});
