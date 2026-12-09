// The mockup viewer (native Docs reader, completion plan Task 8, C2; base spec 2026-10-01 5.6.1-5.6.8; rows M5.13-M5.16,
// M5.21, M5.22). The real C1 modules run (pre-scan, parser, planner, loader, build); only the asset reader is a fake
// whose answers each test controls, and `startMockupLoad` is wrapped so a test can hold one attempt's result and
// hand it back after the view has moved on. jsdom does not run a srcdoc, so a frame's `load` events are fired by hand.
// Completion plan Task 9 adds the last describe: what the view publishes for Export. Placeholders only (project `demo`,
// hosts `cdn.example`, `lib.example`, `ext.example`).
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  DOCS_CLASS_CAP, docsApi,
  type DocPin, type DocsEntry, type DocsFileResponse, type DocsPageLocation, type DocsShowOk, type DocsTreeOk,
} from '../../shared/docs';
import { DocsAssetContext, type DocsAssetContextValue } from '../src/docs/DocImage';
import { DocsScreen } from '../src/screens/DocsScreen';
import { MockupView, type MockupMemoryApi, type MockupViewProps } from '../src/docs/MockupView';
import { createFetchQueue } from '../src/docs/fetchQueue';
import type { DocsFileAnswer, DocsLoaders } from '../src/docs/failures';
import type { RangeLoader } from '../src/docs/range/readRange';
import { DOCS_FAILURE_SENTENCE, DOCS_SLOT_SENTENCE, DOCS_VIEW_TEXT, DOC_IMAGE_REFUSED_SENTENCE, EXPORT_TEXT, MOCKUP_TEXT, MOCKUP_VERDICT_SENTENCE, fillSentence } from '../src/docs/docsText';
import { ExportBodyContext, GATE_BODY, type ExportBody, type MockupLoadEnd } from '../src/docs/exportBody';
import { buildMockupSrcdoc, startMockupLoad } from '../src/docs/mockup/load';
import { MOCKUP_MAX_SRCDOC_CHARS } from '../src/docs/mockup/frameCap';
import { memoryHelperScript } from '../src/docs/mockup/memoryHelper';
import type { MemoryBarState } from '../src/docs/mockup/memoryPort';
import type { KeepOpening, MemoryOpening, PageMemoryTarget } from '../src/docs/mockup/memoryWire';
import { DEFAULT_VIEW, branchView } from '../../shared/pageMemory';
import {
  CARD_CLEAR_FAILED, CHANGED_ELSEWHERE_LINE, DROPPED_MESSAGES, EARLIER_VERSION_LINE, MEMORY_BAR_LINE2, UNSAVED_ON_LEAVE, clearSheet, memoryBarLine1, noMemorySentence,
  refusedSentence, waitingSentence,
} from '../src/docs/mockup/memoryWords';
import {
  MOCKUP_AUTO_RENDER_BYTES, MOCKUP_CENSUS_ROW_CAP, MOCKUP_CLICK_GUARD, MOCKUP_CSP, MOCKUP_MAX_ASSET_BYTES, MOCKUP_MAX_ATTRIBUTES, MOCKUP_MAX_DEPTH,
  MOCKUP_MAX_OPEN_FORMATTING, MOCKUP_MAX_TAGS, mockupCsp, metaFor,
} from '../src/docs/mockup/policy';
import type { HttpsOrigin, MockupAssetReader, MockupContext, MockupReadAnswer } from '../src/docs/mockup/ports';
import { HighlighterContext } from '../src/lib/highlighterContext';
import { clearAuthLost, raiseAuthLost } from '../src/lib/auth';
import { navigate, useLocation } from '../src/lib/router';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { BLOB_2, COMMIT_A, COMMIT_B, FP_1, SERVED, draftOf, entry, failedAnswer, fakeLoaders, fileResponse, holder, okTree, treeOk, type FakeLoaders } from './docsFixtures';
import { inThreadContext, inThreadHighlighter } from './highlightTestStore';

vi.mock('../src/docs/mockup/load', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/docs/mockup/load')>();
  return { ...real, startMockupLoad: vi.fn(real.startMockupLoad), buildMockupSrcdoc: vi.fn(real.buildMockupSrcdoc) };
});
// The memory port is stood in for (M2b.3): `defaultSpawn` throws in jsdom, and what the view does with a port is what these cases
// read. Each `openMemoryPort` call is recorded with the opening it was given; `listeners` are the bar's subscribers, which a case
// drives with `emit`, and `unsaved` makes `close` tell them the page was left with changes unsent, as the real port does.
// `settled` is what the port's `settled()` answers: a case that plays a write still on its way sets it before the port closes.
const ports = vi.hoisted(() => ({ opened: [] as unknown[] }));
vi.mock('../src/docs/mockup/memoryPort', () => ({
  memoryPortDeps: () => ({}),
  openMemoryPort: (frame: HTMLIFrameElement, opening: unknown) => {
    const rec = {
      frame, opening, closed: false, unsaved: false, listeners: new Set<(b: unknown) => void>(), answeredListeners: new Set<(a: unknown) => void>(),
      settled: Promise.resolve(),
    };
    ports.opened.push(rec);
    return {
      close: () => {
        if (rec.closed) return;
        if (rec.unsaved) for (const cb of [...rec.listeners]) cb({ kind: 'unsaved-on-leave' });
        rec.closed = true;
      },
      onBar: (cb: (b: unknown) => void) => {
        rec.listeners.add(cb);
        return () => rec.listeners.delete(cb);
      },
      onAnswered: (cb: (a: unknown) => void) => {
        rec.answeredListeners.add(cb);
        return () => rec.answeredListeners.delete(cb);
      },
      settled: () => rec.settled,
    };
  },
}));
interface PortRec {
  readonly frame: HTMLIFrameElement; readonly opening: KeepOpening; closed: boolean; unsaved: boolean; settled: Promise<void>;
  readonly listeners: Set<(b: MemoryBarState) => void>;
  readonly answeredListeners: Set<(a: { readonly prev: number; readonly revision: number }) => void>;
}
const opened = (): PortRec[] => ports.opened as PortRec[];
const emit = (rec: PortRec, bar: MemoryBarState): void => {
  act(() => { for (const cb of [...rec.listeners]) cb(bar); });
};
/** The port tells the view one answer of verdicts (M2b.4). */
const emitAnswered = (rec: PortRec, a: { readonly prev: number; readonly revision: number }): void => {
  act(() => { for (const cb of [...rec.answeredListeners]) cb(a); });
};

/** How many `onAuthRegained` listeners are subscribed now: the real announcer, wrapped only to count (review 2378 F1). */
const authListeners = vi.hoisted(() => ({ live: 0 }));
vi.mock('../src/lib/auth', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/lib/auth')>();
  return {
    ...real,
    onAuthRegained: (fn: () => void): (() => void) => {
      const off = real.onAuthRegained(fn);
      authListeners.live += 1;
      let on = true;
      return () => {
        if (on) {
          on = false;
          authListeners.live -= 1;
        }
        off();
      };
    },
  };
});

const RealDOMParser = DOMParser;
let constructed = 0;

beforeEach(() => {
  constructed = 0;
  ports.opened.length = 0;
  vi.stubGlobal('DOMParser', class extends RealDOMParser {
    constructor() {
      super();
      constructed += 1;
    }
  });
  vi.mocked(startMockupLoad).mockClear();
  vi.mocked(buildMockupSrcdoc).mockClear();
});

afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
});

const enc = new TextEncoder();
const bytesOf = (...n: number[]): Uint8Array<ArrayBuffer> => new Uint8Array(n);
const PAGE: DocsPageLocation & { kind: 'path' } = {
  kind: 'path', project: 'demo', section: 'specs', path: 'm.html', dirSlash: false, ref: null, at: null, view: 'effective', frame: 'inline',
};
const DRAFT_PAGE: DocsPageLocation & { kind: 'path' } = { ...PAGE, ref: { kind: 'bare', name: 'main' } };
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise<void>((r) => { setTimeout(r, 0); });
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function showOf(text: string, size: number = enc.encode(text).byteLength): DocsShowOk {
  return {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 1, source: 'committed', section: 'specs', path: 'm.html', size,
    sha256: 'c'.repeat(64), encoding: 'utf8', text, commit: COMMIT_A,
  };
}

function ctxOf(entries: DocsEntry[], pin?: DocPin, tree?: DocsTreeOk): MockupContext {
  const own: DocPin = pin ?? { kind: 'committed', commit: COMMIT_A, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'm.html' };
  return { project: 'demo', pin: own, tree: tree ?? treeOk({ entries: [entry('specs', 'm.html'), ...entries], drafts: holder() }) };
}

const DRAFT_PIN: DocPin = { kind: 'draft', branch: 'main', head: COMMIT_A, section: 'specs', path: 'm.html', fp: FP_1 };
function draftCtx(entries: DocsEntry[]): MockupContext {
  return ctxOf([], DRAFT_PIN, treeOk({ entries: [entry('specs', 'm.html', { draft: draftOf('modified') }), ...entries], drafts: holder() }));
}
const draftAsset = (path: string): DocsEntry => entry('specs', path, { draft: draftOf('modified') });

interface Deferred { readonly promise: Promise<MockupReadAnswer>; resolve(a: MockupReadAnswer): void }
function deferred(): Deferred {
  let resolve!: (a: MockupReadAnswer) => void;
  const promise = new Promise<MockupReadAnswer>((r) => { resolve = r; });
  return { promise, resolve };
}

/** A reader over fixed answers by path (a path not listed answers three bytes); a gated path waits for its gate. */
function fakeReader(gates: Map<string, Deferred> = new Map()) {
  const calls: DocPin[] = [];
  const reader: MockupAssetReader = {
    read: async (pin) => {
      calls.push(pin);
      const gate = gates.get(pin.path);
      if (gate !== undefined) return gate.promise;
      return { kind: 'ok', bytes: bytesOf(1, 2, 3) };
    },
  };
  return { reader, calls, paths: () => calls.map((c) => c.path) };
}

const DOWNLOAD = <button type="button">Download</button>;
const LOADERS = fakeLoaders().loaders;

interface Setup {
  readonly html: string;
  readonly size?: number;
  readonly context?: MockupContext;
  readonly reader?: MockupAssetReader;
  readonly page?: DocsPageLocation & { kind: 'path' };
  readonly onDraft?: Mock<(n: number) => void>;
  readonly relist?: () => void;
  readonly keyed?: string;
  /** The memory calls (M2b.3). Default: a read the console could not answer, so a scripted opening is `none`. */
  readonly memory?: MockupMemoryApi;
  /** The page's own show answer's `onRef`, which an earlier version's check reads. */
  readonly onRef?: 'contains' | 'not-contained' | 'unmeasured';
  /** The asset context's loaders: the anchor read goes through `file`. */
  readonly loaders?: DocsLoaders;
}

// ---- the memory calls (M2b.3) ----
interface MemoryCall { readonly status: number | null; readonly body: unknown }
const ROOM = { page: 1, project: 1, box: 1 };
const heldCall = (over: Record<string, unknown> = {}): MemoryCall => ({
  status: 200,
  body: {
    ok: true, held: true, values: [{ key: 'tick', value: '1', rev: 2 }], revision: 3, epoch: 1, anchor: null, defaultRef: null,
    room: ROOM, handle: 'h-1', ...over,
  },
});
const NO_ROW: MemoryCall = { status: 200, body: { ok: true, held: false, room: ROOM } };
const FAILED: MemoryCall = { status: 503, body: null };
/** The default: a console that cannot be asked, so a case that is not about memory sees `none` ("could not be checked"). */
const UNCHECKED_API: MockupMemoryApi = {
  readPageMemory: async () => FAILED,
  readPageMemoryRevision: async () => FAILED,
  clearPageMemory: async () => FAILED,
};
/** A memory api over scripted answers; each read is answered by `read(n)` (n counts from 1), and every call is recorded. */
function memoryApi(answers: {
  read?: (n: number) => MemoryCall | Promise<MemoryCall>; clear?: () => MemoryCall | Promise<MemoryCall>;
  /** The revision door (the focus check's), by the count of its calls from 1; default: the held read's own revision 3, epoch 1. */
  revision?: (n: number) => MemoryCall | Promise<MemoryCall>;
} = {}) {
  const reads: unknown[] = [];
  const clears: unknown[] = [];
  const revisions: unknown[] = [];
  const api: MockupMemoryApi = {
    readPageMemory: async (target) => {
      reads.push(target);
      return answers.read === undefined ? NO_ROW : answers.read(reads.length);
    },
    readPageMemoryRevision: async (target) => {
      revisions.push(target);
      return answers.revision === undefined ? { status: 200, body: { ok: true, revision: 3, epoch: 1 } } : answers.revision(revisions.length);
    },
    clearPageMemory: async (form) => {
      clears.push(form);
      return answers.clear === undefined ? { status: 200, body: { ok: true, cleared: 1 } } : answers.clear();
    },
  };
  return { api, reads, clears, revisions };
}

/** A stable assets context per `onDraft` (a new object each render would re-run the view's effects). */
const ASSETS = new WeakMap<object, DocsAssetContextValue>();
function viewOf(s: Setup, onDraft: Mock<(n: number) => void>, queue = createFetchQueue()): ReactNode {
  let assets = ASSETS.get(onDraft);
  if (assets === undefined) {
    assets = { loaders: s.loaders ?? LOADERS, queue, onDraftAsset: onDraft };
    ASSETS.set(onDraft, assets);
  }
  const shown = showOf(s.html, s.size);
  const props: MockupViewProps = {
    show: s.onRef === undefined ? shown : { ...shown, onRef: s.onRef }, context: s.context ?? ctxOf([]), reader: s.reader ?? fakeReader().reader,
    page: s.page ?? PAGE, relist: s.relist ?? (() => {}), download: DOWNLOAD, memoryApi: s.memory ?? UNCHECKED_API,
  };
  return (
    <DocsAssetContext value={assets}>
      <MockupView key={s.keyed ?? 'k'} {...props} />
    </DocsAssetContext>
  );
}

function mount(s: Setup) {
  const onDraft = s.onDraft ?? vi.fn<(n: number) => void>();
  const r = render(viewOf(s, onDraft));
  return {
    ...r, onDraft,
    again: (next: Setup) => r.rerender(viewOf(next, onDraft)),
    frame: (): HTMLIFrameElement | null => r.container.querySelector('iframe'),
  };
}
const frameIn = (c: HTMLElement): HTMLIFrameElement => {
  const f = c.querySelector('iframe');
  if (f === null) throw new Error('no frame');
  return f;
};
const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
/** Opens a fold the way the browser does: `open` set, then its `toggle` event. */
function openFold(c: HTMLElement, selector: string): HTMLElement {
  const d = c.querySelector<HTMLDetailsElement>(selector);
  if (d === null) throw new Error(`no fold ${selector}`);
  d.open = true;
  fireEvent(d, new Event('toggle'));
  return d;
}
const CENSUS = 'details.docs-mockup-census';
const LINKS = 'details.docs-mockup-links';

const doc = (srcdoc: string): Document => new RealDOMParser().parseFromString(srcdoc, 'text/html');

describe('the HTML leaf mounts the viewer (M5.13; the stand-in is gone)', () => {
  const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
  function Routed(p: { readonly loaders: DocsLoaders }): ReactNode {
    const { path, search } = useLocation();
    return <DocsScreen path={path} search={search} loaders={p.loaders} parser={parser} />;
  }
  const fileAs = (text: string): DocsFileAnswer => {
    const r: DocsFileResponse = fileResponse(text);
    return { s: 'ok', value: { ...r, contentClass: 'html', show: { ...r.show, path: 'm.html', size: text.length } } };
  };
  function byPath(tree: DocsTreeOk, files: Record<string, DocsFileAnswer>): FakeLoaders {
    const f = fakeLoaders({ tree: okTree(tree) });
    f.file.mockImplementation(async (_p: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
    return f;
  }

  it.each(['/docs/demo/specs/m.html', '/docs/demo/specs/m.html?ref=main&frame=full'])('%s: the frame, no stand-in sentence', async (url) => {
    const f = byPath(treeOk({ entries: [entry('specs', 'm.html')] }), { 'm.html': fileAs('<p>mock</p>') });
    navigate(url);
    const { container } = render(<Routed loaders={f.loaders} />);
    await waitFor(() => expect(container.querySelector('iframe.docs-mockup-frame')).not.toBeNull());
    expect(screen.queryByText(/HTML mockups open in a later release/)).toBeNull();
    if (!url.includes('frame=full')) expect(screen.getByRole('button', { name: DOCS_VIEW_TEXT.download })).toBeInTheDocument();
    else expect(screen.getByRole('button', { name: MOCKUP_TEXT.close })).toBeInTheDocument();
    expect(frameIn(container).getAttribute('srcdoc')!.startsWith(metaFor(MOCKUP_CSP) + MOCKUP_CLICK_GUARD)).toBe(true);
  });

  it('Export is offered on the screen: disabled "Render the mockup first" over the gate, enabled once the view has a plan, and its sheet builds the snapshot (completion plan Task 9; M5.EX6)', async () => {
    const tree = treeOk({ entries: [entry('specs', 'm.html')] });
    navigate('/docs/demo/specs/m.html');
    const gated = render(<Routed loaders={byPath(tree, { 'm.html': fileAs(`<p>${'x'.repeat(MOCKUP_AUTO_RENDER_BYTES)}</p>`) }).loaders} />);
    const waiting = await screen.findByRole('button', { name: 'Export: Render the mockup first' });
    expect(waiting).toBeDisabled();
    fireEvent.click(button(/^Render mockup · /));
    await waitFor(() => expect(gated.container.querySelector('.docs-export')).toBeEnabled());
    gated.unmount();
    const { container } = render(<Routed loaders={byPath(tree, { 'm.html': fileAs('<p>mock</p><script>x()</script>') }).loaders} />);
    await waitFor(() => expect(container.querySelector('iframe.docs-mockup-frame')).not.toBeNull());
    await waitFor(() => expect(container.querySelector('.docs-export')).toBeEnabled());
    fireEvent.click(container.querySelector('.docs-export')!);
    const save = await screen.findByRole('button', { name: new RegExp(`^Save demo_specs_m\\.html_${COMMIT_A.slice(0, 8)}\\.html \\(\\d+ KiB\\)$`) }, { timeout: 5000 });
    expect(save).toBeInTheDocument();
    expect(screen.getByText(EXPORT_TEXT.mockupCss)).toBeInTheDocument();
  });

  it('a page the pre-scan refuses still offers Export, which saves its source (the plain arm; M5.EX6)', async () => {
    const tree = treeOk({ entries: [entry('specs', 'm.html')] });
    navigate('/docs/demo/specs/m.html');
    const { container } = render(<Routed loaders={byPath(tree, { 'm.html': fileAs('<div>'.repeat(MOCKUP_MAX_DEPTH + 1)) }).loaders} />);
    expect(await screen.findByText(MOCKUP_TEXT.tooComplex)).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('.docs-export')).toBeEnabled());
    fireEvent.click(container.querySelector('.docs-export')!);
    expect(await screen.findByRole('button', { name: /^Save demo_specs_m\.html_/ }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('a listed size over the class cap: the Download-only sentence and Download (X2 P1), no viewer, no file or range request', async () => {
    const big = DOCS_CLASS_CAP.html + 1;
    const f = byPath(treeOk({ entries: [entry('specs', 'm.html', { committed: { kind: 'file', blob: '1'.repeat(40), size: big } })] }), {});
    const rangeCalls: string[] = [];
    const range: RangeLoader = {
      prepare: (target) => { rangeCalls.push(target.pin.path); return new Promise(() => undefined); },
      frame: () => new Promise(() => undefined),
    };
    navigate('/docs/demo/specs/m.html');
    const { container } = render(<Routed loaders={{ ...f.loaders, range }} />);
    expect(await screen.findByText('This file is 2.1 MiB; Docs offers it as a Download.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: DOCS_VIEW_TEXT.download })).toBeInTheDocument();
    expect(rangeCalls).toEqual([]);
    expect(container.querySelector('iframe')).toBeNull();
    expect(f.file).not.toHaveBeenCalled();
    expect(constructed).toBe(0);
  });
});

describe('the size gate (M5.22; base 5.6.2 step 3)', () => {
  it('pins the gate at exactly 1 MiB', () => {
    expect(MOCKUP_AUTO_RENDER_BYTES).toBe(1_048_576);
  });

  it('EXACTLY 1 048 576 bytes renders on open with no tap, one parser', async () => {
    const m = mount({ html: '<p>a</p>', size: 1_048_576 });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByRole('button', { name: /^Render mockup/ })).toBeNull();
    expect(constructed).toBe(1);
  });

  it('1 048 577 bytes shows "Render mockup · …" and constructs no parser until tapped, then one', async () => {
    const m = mount({ html: '<p>a</p>', size: 1_048_577 });
    const go = button(/^Render mockup · /);
    // Base 5.6.2 step 3 says "Render mockup · N KiB" (review M6); 1 048 577 bytes is 1025 KiB, rounded up as `kib` does.
    expect(go.textContent).toBe('Render mockup · 1025 KiB');
    expect(button('Source')).toBeInTheDocument();
    expect(button('Download')).toBeInTheDocument();
    await flush();
    expect(constructed).toBe(0);
    expect(m.frame()).toBeNull();
    fireEvent.click(go);
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(constructed).toBe(1);
    expect(screen.queryByRole('button', { name: /^Render mockup/ })).toBeNull();
  });

  it('a gated page the pre-scan refuses shows the refusal before any tap, with no render control and no parser', async () => {
    mount({ html: '<div>'.repeat(MOCKUP_MAX_DEPTH + 1), size: 1_048_577 });
    expect(screen.getByText(MOCKUP_TEXT.tooComplex)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Render mockup/ })).toBeNull();
    await flush();
    expect(constructed).toBe(0);
  });
});

describe('a pre-scan refusal (M5.22 rendering half)', () => {
  it.each([
    ['too-deep', '<div>'.repeat(MOCKUP_MAX_DEPTH + 1), 'its elements nest too deeply'],
    ['too-many-tags', '<br>'.repeat(MOCKUP_MAX_TAGS + 1), 'it has too many tags'],
    ['too-many-formatting', '<b>'.repeat(MOCKUP_MAX_OPEN_FORMATTING + 1), 'it keeps too many formatting elements open at once'],
    ['too-many-attributes', `<p ${Array.from({ length: MOCKUP_MAX_ATTRIBUTES + 1 }, (_, i) => `a${i}`).join(' ')}>`, 'a tag carries too many attributes'],
    ['foreign-markup', '<svg><desc><b>x</b></desc></svg>', 'it puts markup inside SVG or MathML content'],
  ])('%s: the line, its reason, counts and limits, Source and Download; no render control, frame or census; zero parsers', async (_why, html, reason) => {
    const reads = fakeReader();
    const m = mount({ html, reader: reads.reader });
    expect(screen.getByText(MOCKUP_TEXT.tooComplex)).toBeInTheDocument();
    expect(screen.getByText(`Not rendered: ${reason}.`)).toBeInTheDocument();
    const counts = screen.getByText(/^Measured: depth \d+, \d+ tags, \d+ formatting elements open\./);
    expect(counts.textContent).toContain(`Limits: depth ${MOCKUP_MAX_DEPTH}, ${MOCKUP_MAX_TAGS} tags, ${MOCKUP_MAX_OPEN_FORMATTING} formatting elements open, ${MOCKUP_MAX_ATTRIBUTES} attributes on one tag.`);
    expect(button('Source')).toBeInTheDocument();
    expect(button('Download')).toBeInTheDocument();
    for (const absent of [/^Render mockup/, /Run scripts/, /Load external/, /Full screen/, /New tab/]) {
      expect(screen.queryByRole('button', { name: absent })).toBeNull();
    }
    await flush();
    expect(m.frame()).toBeNull();
    expect(m.container.querySelector('details')).toBeNull();
    expect(constructed).toBe(0);
    expect(reads.calls).toHaveLength(0);
  });

  it('Source on a refused page shows the file as source', async () => {
    mount({ html: '<div>'.repeat(MOCKUP_MAX_DEPTH + 1) });
    fireEvent.click(button('Source'));
    expect(document.querySelector('.code-block, pre.doc-plain')?.textContent).toContain('<div><div>');
  });
});

describe('the frame (M5.13)', () => {
  it('static: sandbox present and empty, no src, name, allow or allowfullscreen; no-referrer; csp equals the meta; meta then click guard first', async () => {
    const m = mount({ html: '<!doctype html><title>t</title><p>hi</p>' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const f = m.frame()!;
    expect(f.hasAttribute('sandbox')).toBe(true);
    expect(f.getAttribute('sandbox')).toBe('');
    for (const a of ['src', 'name', 'allow', 'allowfullscreen']) expect(f.hasAttribute(a), a).toBe(false);
    expect(f.getAttribute('referrerpolicy')).toBe('no-referrer');
    const srcdoc = f.getAttribute('srcdoc')!;
    expect(srcdoc.startsWith(metaFor(MOCKUP_CSP) + MOCKUP_CLICK_GUARD)).toBe(true);
    expect(f.getAttribute('csp')).toBe(MOCKUP_CSP);
    const meta = doc(srcdoc).querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(meta?.getAttribute('content')).toBe(f.getAttribute('csp'));
    expect(f.getAttribute('title')).toBe('Mockup: m.html');
  });

  it('Run scripts remounts the frame scripted (a NEW element), exactly allow-scripts; Stop scripts remounts it static and destroys the old one', async () => {
    const m = mount({ html: '<p>a</p><script>x()</script>' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const first = m.frame()!;
    expect(first.getAttribute('sandbox')).toBe('');
    expect(screen.getByText(MOCKUP_TEXT.scriptsOff)).toBeInTheDocument();
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    // The scripted frame waits for the memory read (M2b.3): the toolbar already reads Stop scripts, the frame is still static.
    await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
    const second = m.frame()!;
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    // The same page with the frame's helper written in (every scripted opening carries it; this one is `none`), and nothing else:
    // the one helper element taken out, the scripted page is the static page byte for byte (review 5332, F7).
    // The builder writes the helper as one script element's text (`load.ts`, `loader.helperText`), so the element is its tags around it.
    const helper = `<script>${memoryHelperScript({ mode: 'none' })}</script>`;
    const scriptedPage = second.getAttribute('srcdoc')!;
    expect(scriptedPage.split(helper).length).toBe(2);
    expect(scriptedPage.replace(helper, () => '')).toBe(first.getAttribute('srcdoc'));
    expect(screen.queryByText(MOCKUP_TEXT.scriptsOff)).toBeNull();
    fireEvent.click(button(MOCKUP_TEXT.stopScripts));
    const third = m.frame()!;
    expect(third).not.toBe(second);
    expect(second.isConnected).toBe(false);
    expect(third.getAttribute('sandbox')).toBe('');
    expect(m.container.querySelectorAll('iframe')).toHaveLength(1);
  });

  it.each([
    ['no scripts at all', '<p>a</p><a href="#x">x</a>', false],
    ['a script element', '<script>1</script>', true],
    ['an on* attribute', '<p onclick="f()">a</p>', true],
    ['a javascript: href', '<a href="javascript:f()">a</a>', true],
    ['a javascript: form action', '<form action="javascript:f()"></form>', true],
    ['a meta refresh', '<meta http-equiv="refresh" content="5">', true],
    ['a script inside svg', '<svg><script>1</script></svg>', true],
  ])('%s: Run scripts is offered only when the page has scripts', async (_n, html, has) => {
    const m = mount({ html });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.runScripts }) !== null).toBe(has);
    expect(screen.queryByText(MOCKUP_TEXT.scriptsOff) !== null).toBe(has);
  });

  it('script and origin choices reset on a new key (a doc or mode change), and nothing is stored and the URL does not move', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const html = '<script>import("https://lib.example/m.js")</script><img src="https://cdn.example/a.png">';
    const m = mount({ html, keyed: 'doc-1' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const url = location.href;
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    await waitFor(() => expect(m.frame()!.getAttribute('csp')).not.toBe(MOCKUP_CSP));
    expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts');
    m.again({ html, keyed: 'doc-2' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.frame()!.getAttribute('sandbox')).toBe('');
    expect(m.frame()!.getAttribute('csp')).toBe(MOCKUP_CSP);
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(location.href).toBe(url);
  });
});

// Wave TW (interactive pages plan; design 2026-12-04 §1.3 row T18 and §6.5): a page whose scripts run can send what it
// shows to a host it names, by a peer connection the frame's policy does not govern. The view says so in one sentence, in
// a note directly under the frame: only inline, only while scripts run, only while a frame is drawn.
describe('scripts can send (wave TW)', () => {
  const SCRIPTED = '<p>a</p><script>x()</script>';
  const sends = (): HTMLElement | null => screen.queryByText(MOCKUP_TEXT.scriptsCanSend);
  /** The control each absence is read against: the same view, inline, with its scripts run over a drawn frame, says it. */
  async function controlSays(): Promise<void> {
    const c = mount({ html: SCRIPTED });
    await waitFor(() => expect(c.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(sends()).not.toBeNull());
    cleanup();
  }

  it('absent with scripts off; under the frame, inline, after Run scripts; absent again after Stop scripts', async () => {
    const m = mount({ html: SCRIPTED });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(sends()).toBeNull();
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(sends()).not.toBeNull());
    const note = sends();
    expect(note).not.toBeNull();
    expect(note!.tagName).toBe('P');
    expect(note!.classList.contains('docs-note')).toBe(true);
    // Directly under the frame: the sentence's paragraph follows the canvas that holds the scripted frame.
    const canvas = note!.previousElementSibling;
    expect(canvas?.classList.contains('docs-mockup-canvas')).toBe(true);
    expect(canvas?.querySelector('iframe')).toBe(m.frame());
    expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts');
    fireEvent.click(button(MOCKUP_TEXT.stopScripts));
    expect(m.frame()!.getAttribute('sandbox')).toBe('');
    expect(sends()).toBeNull();
  });

  it('absent in full screen (frame=full), which offers no Run scripts', async () => {
    await controlSays();
    const m = mount({ html: SCRIPTED, page: { ...PAGE, frame: 'full' } });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.runScripts })).toBeNull();
    expect(sends()).toBeNull();
  });

  it('absent under the over-budget note, with scripts run', async () => {
    await controlSays();
    const html = "<script>fetch('a.json');fetch('b.json');fetch('c.json');</script>";
    const sized = (path: string, blob: string, size: number): DocsEntry => entry('specs', path, { committed: { kind: 'file', blob, size } });
    const MIB = 1024 * 1024;
    const files = [sized('a.json', 'a'.repeat(40), 2 * MIB), sized('b.json', 'b'.repeat(40), 2 * MIB), sized('c.json', 'c'.repeat(40), MIB + 1)];
    const m = mount({ html, context: ctxOf(files) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    expect(await screen.findByText(/^Not rendered: the modules and files this page loads are over the limit/)).toBeInTheDocument();
    expect(m.frame()).toBeNull();
    expect(button(MOCKUP_TEXT.stopScripts)).toBeInTheDocument();
    expect(sends()).toBeNull();
  });

  it('absent under the page-cap note, with scripts run', async () => {
    await controlSays();
    const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
    // A scripted build whose plan cut the script the load wrote in: the view reads it as over the page cap (`loaderUnfit`).
    vi.mocked(buildMockupSrcdoc).mockImplementation((d, assets, extra, scripted) => {
      const built = real.buildMockupSrcdoc(d, assets, extra, scripted);
      if (!scripted || !built.ok) return built;
      const rows = built.plan.rows.map((r) => (r.ref.kind === 'script' ? { ...r, verdict: { v: 'skipped' as const, why: 'over-budget' as const } } : r));
      return { ...built, plan: { ...built.plan, rows } };
    });
    try {
      const m = mount({ html: '<script src="a.js"></script>', context: ctxOf([entry('specs', 'a.js')]) });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      expect(await screen.findByText(/^Not rendered: with its scripts and files written in/)).toBeInTheDocument();
      expect(m.frame()).toBeNull();
      expect(button(MOCKUP_TEXT.stopScripts)).toBeInTheDocument();
      expect(sends()).toBeNull();
    } finally {
      vi.mocked(buildMockupSrcdoc).mockImplementation(real.buildMockupSrcdoc);
    }
  });

  it('absent under the navigated-away note, with scripts run', async () => {
    const m = mount({ html: SCRIPTED });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(sends()).not.toBeNull());
    await flush();
    fireEvent.load(m.frame()!);
    expect(m.frame()).toBeNull();
    expect(screen.getByText(MOCKUP_TEXT.navigatedAway)).toBeInTheDocument();
    expect(button(MOCKUP_TEXT.stopScripts)).toBeInTheDocument();
    expect(sends()).toBeNull();
  });
});

describe('a second load tears the frame down (M5.15; base 5.6.6)', () => {
  it('the first load is the page; the second removes the frame, shows the notice, and nothing remounts until Reload mockup', async () => {
    const m = mount({ html: '<p>a</p>' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const first = m.frame()!;
    // jsdom fires the page's own load by itself: it is the first one, and the view keeps the frame through it.
    await flush();
    expect(m.frame()).toBe(first);
    fireEvent.load(first);
    expect(m.frame()).toBeNull();
    expect(first.isConnected).toBe(false);
    expect(screen.getByText(MOCKUP_TEXT.navigatedAway)).toBeInTheDocument();
    await flush();
    expect(m.frame()).toBeNull();
    fireEvent.click(button(MOCKUP_TEXT.reload));
    expect(m.frame()).not.toBeNull();
    expect(m.frame()).not.toBe(first);
    expect(screen.queryByText(MOCKUP_TEXT.navigatedAway)).toBeNull();
  });

  it('a build published over a showing frame is a NEW element, so a browser never reloads one iframe in place and calls it a navigation (review I1)', async () => {
    // jsdom never reloads a changed srcdoc; a browser does, and fires a second load on the SAME element, which the frame
    // reads as the document navigating away. The view therefore gives each published build its own element.
    let answers = 0;
    const reader: MockupAssetReader = {
      read: async () => {
        answers += 1;
        return answers === 1 ? { kind: 'failed', failure: 'auth' } : { kind: 'ok', bytes: bytesOf(1, 2, 3) };
      },
    };
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    const first = m.frame()!;
    const firstDoc = first.getAttribute('srcdoc');
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(m.frame()!.getAttribute('srcdoc')).not.toBe(firstDoc));
    await flush();
    const second = m.frame()!;
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    // The new element's one load (jsdom fires it by itself) is its page, and the frame stands.
    expect(screen.queryByText(MOCKUP_TEXT.navigatedAway)).toBeNull();
    expect(m.frame()).toBe(second);
  });

  it.each([['static', false], ['scripted', true]])(
    'a re-list whose build is byte-identical keeps the same %s element, so a running frame keeps its state (review 2361 M2)', async (_mode, run) => {
      const reads = fakeReader();
      // A re-list hands the view a NEW context object over the same files: the attempt runs again and builds the same page.
      const setup = (): Setup => ({ html: '<script>document.title = "t"</script><img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
      const m = mount(setup());
      await waitFor(() => expect(m.frame()).not.toBeNull());
      await flush();
      if (run) {
        fireEvent.click(button(MOCKUP_TEXT.runScripts));
        await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
        await flush();
      }
      const first = m.frame()!;
      const firstDoc = first.getAttribute('srcdoc');
      m.again(setup());
      await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
      await flush();
      expect(reads.calls).toHaveLength(2);
      expect(m.frame()).toBe(first);
      expect(first.isConnected).toBe(true);
      expect(first.getAttribute('srcdoc')).toBe(firstDoc);
    },
  );

  it('a re-list whose asset changed but kept its size is a NEW element: the view compares the whole page, never its length (review 2372 F3)', async () => {
    let reads = 0;
    const reader: MockupAssetReader = {
      read: async () => {
        reads += 1;
        return { kind: 'ok', bytes: reads === 1 ? bytesOf(1, 2, 3) : bytesOf(4, 5, 6) };
      },
    };
    const setup = (): Setup => ({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader });
    const m = mount(setup());
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    const first = m.frame()!;
    const firstDoc = first.getAttribute('srcdoc')!;
    m.again(setup());
    await waitFor(() => expect(m.frame()!.getAttribute('srcdoc')).not.toBe(firstDoc));
    await flush();
    expect(reads).toBe(2);
    expect(m.frame()!.getAttribute('srcdoc')!.length, 'the changed page keeps its length').toBe(firstDoc.length);
    expect(m.frame()).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(screen.queryByText(MOCKUP_TEXT.navigatedAway)).toBeNull();
  });

  it('a new context whose assets changed also publishes into a NEW element (review I1)', async () => {
    const reads = fakeReader();
    const gate = (entries: DocsEntry[]): Setup => ({ html: '<img src="a.png"><img src="b.png">', context: ctxOf(entries), reader: reads.reader });
    const m = mount(gate([entry('specs', 'a.png')]));
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    const first = m.frame()!;
    const firstDoc = first.getAttribute('srcdoc');
    m.again(gate([entry('specs', 'a.png'), entry('specs', 'b.png')]));
    await waitFor(() => expect(m.frame()!.getAttribute('srcdoc')).not.toBe(firstDoc));
    await flush();
    expect(m.frame()).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(screen.queryByText(MOCKUP_TEXT.navigatedAway)).toBeNull();
  });

  it('Reload mockup keeps a Load external choice made in this view', async () => {
    const m = mount({ html: '<img src="https://cdn.example/a.png">' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    const csp = mockupCsp(['https://cdn.example' as HttpsOrigin]);
    await waitFor(() => expect(m.frame()!.getAttribute('csp')).toBe(csp));
    await flush();
    fireEvent.load(m.frame()!);
    expect(m.frame()).toBeNull();
    fireEvent.click(button(MOCKUP_TEXT.reload));
    expect(m.frame()!.getAttribute('csp')).toBe(csp);
  });
});

describe('draft and omitted assets tell the truth (M5.14)', () => {
  it('counts DISTINCT draft pins inlined, gives them back on unmount', async () => {
    const html = '<img src="a.png"><img src="a.png"><img src="b.png">';
    const m = mount({ html, context: draftCtx([draftAsset('a.png'), draftAsset('b.png')]), page: DRAFT_PAGE });
    await waitFor(() => expect(screen.getByText('embeds 2 uncommitted assets')).toBeInTheDocument());
    // The badge is drawn in the commit; the effect that reports the count runs after it, so wait for the report too.
    await waitFor(() => expect(m.onDraft.mock.calls.map((c) => c[0])).toEqual([2]));
    m.unmount();
    expect(m.onDraft.mock.calls.map((c) => c[0])).toEqual([2, -2]);
  });

  it('a committed page shows no draft badge and reports no draft assets', async () => {
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByText(/uncommitted asset/)).toBeNull();
    m.unmount();
    expect(m.onDraft).not.toHaveBeenCalled();
  });

  it('omitted rows are counted in "{n} not loaded" and listed in the census with their sentences', async () => {
    const html = [
      '<img src="a.png">', '<img src="missing.png">', '<img src="big.png">', '<img src="/root.png">', '<img src="note.txt">',
      '<iframe src="i.html"></iframe>',
    ].join('');
    const entries = [
      entry('specs', 'a.png'), entry('specs', 'note.txt'),
      entry('specs', 'big.png', { committed: { kind: 'file', blob: '1'.repeat(40), size: DOCS_CLASS_CAP.raster + 1 } }),
    ];
    const m = mount({ html, context: ctxOf(entries) });
    await waitFor(() => expect(screen.getByText('5 not loaded')).toBeInTheDocument());
    const summary = m.container.querySelector('details.docs-mockup-census > summary')!;
    expect(summary.textContent).toBe('Assets and references · 1 loaded · 5 not loaded');
    expect(m.container.querySelector('details.docs-mockup-census li')).toBeNull();
    openFold(m.container, CENSUS);
    const rows = [...m.container.querySelectorAll('details.docs-mockup-census li.docs-mockup-row')].map((r) => r.textContent ?? '');
    const has = (needle: string): boolean => rows.some((r) => r.includes(needle));
    expect(has(DOC_IMAGE_REFUSED_SENTENCE.absent)).toBe(true);
    expect(has(MOCKUP_VERDICT_SENTENCE.skipped['too-large'])).toBe(true);
    expect(has(DOC_IMAGE_REFUSED_SENTENCE['root-relative'])).toBe(true);
    expect(has(MOCKUP_VERDICT_SENTENCE.unsupported.kind)).toBe(true);
    expect(has(MOCKUP_VERDICT_SENTENCE.unsupported.element)).toBe(true);
    expect(has(MOCKUP_VERDICT_SENTENCE.inline)).toBe(true);
  });

  it('a failed asset reads failed in the census and the frame still renders', async () => {
    const reader: MockupAssetReader = { read: async () => ({ kind: 'failed', failure: 'absent-path' }) };
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.getByText('1 not loaded')).toBeInTheDocument();
    openFold(m.container, CENSUS);
    const row = m.container.querySelector('li.docs-mockup-row')!;
    expect(row.textContent).toContain(`failed: ${DOCS_FAILURE_SENTENCE['absent-path']}`);
  });

  it('the conservative-admission note shows only with a class-cap reservation AND an over-budget row', async () => {
    expect(DOCS_CLASS_CAP.raster * 3).toBeGreaterThan(MOCKUP_MAX_ASSET_BYTES);
    const html = '<img src="a.png"><img src="b.png"><img src="c.png">';
    const entries = [entry('specs', 'a.png'), entry('specs', 'b.png'), entry('specs', 'c.png')];
    // A historical page: its size is not the listing's, so each reservation is the class cap, and the third does not fit.
    const old: DocPin = { kind: 'committed', commit: COMMIT_B, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'm.html' };
    const hist = mount({ html, context: ctxOf(entries, old), page: { ...PAGE, at: COMMIT_B } });
    await waitFor(() => expect(hist.frame()).not.toBeNull());
    openFold(hist.container, CENSUS);
    expect(hist.container.querySelector('.docs-mockup-conservative')?.textContent).toBe(MOCKUP_TEXT.conservative);
    cleanup();
    // The same references at listed sizes: nothing is over budget, so no note.
    const listed = mount({ html, context: ctxOf(entries) });
    await waitFor(() => expect(listed.frame()).not.toBeNull());
    openFold(listed.container, CENSUS);
    expect(listed.container.querySelector('.docs-mockup-conservative')).toBeNull();
    cleanup();
    // Class-cap reservations that all fit: no over-budget row, so no note.
    const fits = mount({ html: '<img src="a.png">', context: ctxOf(entries, old), page: { ...PAGE, at: COMMIT_B } });
    await waitFor(() => expect(fits.frame()).not.toBeNull());
    openFold(fits.container, CENSUS);
    expect(fits.container.querySelector('.docs-mockup-conservative')).toBeNull();
  });

  it('a build over the size cap says "Too large to render; use Download." with Source and Download, no frame and no census (D-8662)', async () => {
    const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
    vi.mocked(buildMockupSrcdoc).mockImplementationOnce((d, assets, extra, scripted) => {
      const built = real.buildMockupSrcdoc(d, assets, extra, scripted);
      return { ok: false, why: 'too-large', chars: 9, cap: 8, plan: built.plan };
    });
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]) });
    expect(await screen.findByText(MOCKUP_TEXT.tooLarge)).toBeInTheDocument();
    expect(m.frame()).toBeNull();
    expect(button('Source')).toBeInTheDocument();
    expect(button('Download')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Render mockup/ })).toBeNull();
    expect(m.container.querySelector('details')).toBeNull();
  });

  it('a draft page whose build is too large reports no drafted embeds: the count waits for a page that renders (review M3)', async () => {
    const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
    vi.mocked(buildMockupSrcdoc).mockImplementationOnce((d, assets, extra, scripted) => {
      const built = real.buildMockupSrcdoc(d, assets, extra, scripted);
      return { ok: false, why: 'too-large', chars: 9, cap: 8, plan: built.plan };
    });
    const m = mount({ html: '<img src="a.png">', context: draftCtx([draftAsset('a.png')]), page: DRAFT_PAGE });
    expect(await screen.findByText(MOCKUP_TEXT.tooLarge)).toBeInTheDocument();
    await flush();
    expect(m.onDraft).not.toHaveBeenCalled();
    expect(screen.queryByText(/uncommitted asset/)).toBeNull();
  });
});

describe('Load external (M5.21; base 5.6.4)', () => {
  const html = [
    '<img src="https://cdn.example/a.png">', '<img src="https://127.0.0.1/b.png">', '<img src="http://plain.example/c.png">',
    '<img src="https://localhost/d.png">', '<img src="https://cdn.example/again.png">',
    '<script>import("https://lib.example/m.js")</script>',
  ].join('');

  it('the sheet lists exactly the offered origins; the refused ones stay in the census and are never offered', async () => {
    const m = mount({ html });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button('Load external (2)'));
    const dialog = await screen.findByRole('dialog');
    const items = [...dialog.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(items).toEqual(['https://cdn.example', `https://lib.example ${MOCKUP_TEXT.namedInScript}`]);
    expect(within(dialog).getByText(MOCKUP_TEXT.externalNote)).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/127\.0\.0\.1|localhost|plain\.example/);
    openFold(m.container, CENSUS);
    const rows = [...m.container.querySelectorAll('li.docs-mockup-row')].map((r) => r.textContent ?? '');
    expect(rows.filter((r) => r.includes(MOCKUP_VERDICT_SENTENCE.refusedOrigin))).toHaveLength(3);
    expect(rows.some((r) => r.includes(MOCKUP_TEXT.vendor))).toBe(true);
    const mark = m.container.querySelector('.docs-mockup-mark');
    expect(mark?.textContent).toBe(MOCKUP_TEXT.namedInScript);
  });

  it('Cancel changes nothing; Load rebuilds the frame (a new element, new key) with mockupCsp(origins) in the meta and the csp attribute', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const m = mount({ html });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const first = m.frame()!;
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(m.frame()).toBe(first);
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    const csp = mockupCsp(['https://cdn.example' as HttpsOrigin, 'https://lib.example' as HttpsOrigin]);
    await waitFor(() => expect(m.frame()!.getAttribute('csp')).toBe(csp));
    const second = m.frame()!;
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    const srcdoc = second.getAttribute('srcdoc')!;
    expect(srcdoc.startsWith(metaFor(csp) + MOCKUP_CLICK_GUARD)).toBe(true);
    expect(csp).not.toContain('connect-src');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('no origin to offer: no Load external control', async () => {
    const m = mount({ html: '<img src="https://127.0.0.1/b.png">' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByRole('button', { name: /^Load external/ })).toBeNull();
  });
});

describe('Source (base 5.6.7)', () => {
  it('one CodeBlock on a one-block store: plain first, coloured only when the highlighter answers, never synchronously', async () => {
    const hl = inThreadHighlighter({ hold: true });
    const onDraft = vi.fn<(n: number) => void>();
    const ui = (
      <HighlighterContext value={inThreadContext(hl)}>{viewOf({ html: '<p class="x">a</p>' }, onDraft)}</HighlighterContext>
    );
    const { container } = render(ui);
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
    expect(container.querySelector('.code-block')).toBeNull();
    fireEvent.click(button('Source'));
    expect(container.querySelectorAll('.code-block')).toHaveLength(1);
    expect(container.querySelector('.code-block [class^="hljs-"]')).toBeNull();
    await waitFor(() => expect(hl.calls.length).toBeGreaterThan(0));
    expect(hl.calls).toHaveLength(1);
    expect(hl.calls[0]!.lang).toBe('xml');
    await act(async () => { hl.release(); await flush(); });
    await waitFor(() => expect(container.querySelector('.code-block [class^="hljs-"]')).not.toBeNull());
    fireEvent.click(button('Source'));
    expect(container.querySelector('.code-block')).toBeNull();
  });
});

describe('the census rows and the links list (M5.14; base 5.6.6, 5.6.7)', () => {
  it('a census row shows the cut, escaped reference; its target; its size; a draft chip; and a doc target links in-app', async () => {
    const long = `${'p'.repeat(130)}.png`;
    const html = `<img src="a.png"><img src="${long}"><img src="é.png">`;
    const m = mount({ html, context: draftCtx([draftAsset('a.png')]), page: DRAFT_PAGE });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    openFold(m.container, CENSUS);
    const refs = [...m.container.querySelectorAll('.docs-mockup-ref')].map((e) => e.textContent);
    expect(refs).toEqual(['a.png', 'p'.repeat(120) + '…', 'U+00E9.png']);
    const first = m.container.querySelector('li.docs-mockup-row')!;
    expect(first.querySelector('.docs-mockup-target')?.textContent).toBe('specs/a.png');
    expect(first.querySelector('.docs-mockup-size')?.textContent).toBe('1 KiB');
    expect(first.querySelector('.doc-img-chip')?.textContent).toBe('draft');
    const link = first.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/docs/demo/specs/a.png?ref=main');
    fireEvent.click(link);
    expect(location.pathname + location.search).toBe('/docs/demo/specs/a.png?ref=main');
  });

  it('a class-cap reservation reads "up to {size}"', async () => {
    const old: DocPin = { kind: 'committed', commit: COMMIT_B, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'm.html' };
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')], old), page: { ...PAGE, at: COMMIT_B } });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    openFold(m.container, CENSUS);
    expect(m.container.querySelector('.docs-mockup-size')?.textContent).toBe('up to 2048 KiB');
  });

  it('the links list routes a doc link in-app, an external one through openExternal, and the rest as text', async () => {
    const html = '<a href="other.md">o</a><a href="https://ext.example/p">e</a><a href="#top">f</a><a href="mailto:x@ext.example">m</a><area href="area.md">';
    const m = mount({ html });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const list = m.container.querySelector('details.docs-mockup-links')!;
    expect(list.querySelector('summary')?.textContent).toBe('Links · 5');
    expect(list.querySelector('li')).toBeNull();
    openFold(m.container, LINKS);
    const doc = list.querySelector('a[href="/docs/demo/specs/other.md"]')!;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const ext = list.querySelector('a[href="https://ext.example/p"]') as HTMLAnchorElement;
    expect(ext.getAttribute('target')).toBe('_blank');
    expect(ext.getAttribute('rel')).toBe('noopener noreferrer');
    fireEvent.click(ext);
    expect(open).toHaveBeenCalledWith('https://ext.example/p', '_blank', 'noopener,noreferrer');
    fireEvent.click(doc);
    expect(location.pathname).toBe('/docs/demo/specs/other.md');
    expect(list.querySelector('a[href="/docs/demo/specs/area.md"]')).not.toBeNull();
    const rows = [...list.querySelectorAll('li')];
    const text = (needle: string): Element => rows.find((r) => r.textContent === needle)!;
    expect(text('#top').querySelector('a')).toBeNull();
    expect(text('mailto:x@ext.example').querySelector('a')).toBeNull();
  });
});

describe('the census and links folds draw at most MOCKUP_CENSUS_ROW_CAP rows, then one line saying how many more are not listed', () => {
  const imgs = (n: number): string => Array.from({ length: n }, (_, i) => `<img src="m${i}.png">`).join('');
  const anchors = (n: number): string => Array.from({ length: n }, (_, i) => `<a href="#k${i}">k${i}</a>`).join('');
  const more = (c: HTMLElement, selector: string): string | null => c.querySelector(`${selector} .docs-mockup-more`)?.textContent ?? null;

  it('pins the cap at exactly 500', () => {
    expect(MOCKUP_CENSUS_ROW_CAP).toBe(500);
  });

  it('exactly 500 references: 500 census rows, no extra line, and the summary counts all of them', async () => {
    const m = mount({ html: imgs(500) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.container.querySelector(`${CENSUS} > summary`)?.textContent).toBe('Assets and references · 0 loaded · 500 not loaded');
    openFold(m.container, CENSUS);
    expect(m.container.querySelectorAll(`${CENSUS} li.docs-mockup-row`)).toHaveLength(500);
    expect(more(m.container, CENSUS)).toBeNull();
  });

  it('501 references: 500 census rows in order, then one line that says 1, and the summary still counts all 501', async () => {
    const m = mount({ html: imgs(501) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.container.querySelector(`${CENSUS} > summary`)?.textContent).toBe('Assets and references · 0 loaded · 501 not loaded');
    openFold(m.container, CENSUS);
    const refs = [...m.container.querySelectorAll(`${CENSUS} li.docs-mockup-row .docs-mockup-ref`)].map((r) => r.textContent);
    expect(refs).toHaveLength(500);
    expect(refs[0]).toBe('m0.png');
    expect(refs[499]).toBe('m499.png');
    expect(refs).not.toContain('m500.png');
    expect(more(m.container, CENSUS)).toBe(fillSentence(MOCKUP_TEXT.moreNotListed, { n: 1 }));
    expect(more(m.container, CENSUS)).toBe('1 more not listed');
    expect(m.container.querySelectorAll(`${CENSUS} .docs-mockup-more`)).toHaveLength(1);
  });

  it('a larger page says how many more: 620 references list 500 and the line says 120', async () => {
    const m = mount({ html: imgs(620) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    openFold(m.container, CENSUS);
    expect(m.container.querySelectorAll(`${CENSUS} li.docs-mockup-row`)).toHaveLength(500);
    expect(more(m.container, CENSUS)).toBe('120 more not listed');
    expect(m.container.querySelector(`${CENSUS} > summary`)?.textContent).toBe('Assets and references · 0 loaded · 620 not loaded');
  });

  it('exactly 500 links: 500 rows and no extra line', async () => {
    const m = mount({ html: anchors(500) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.container.querySelector(`${LINKS} > summary`)?.textContent).toBe('Links · 500');
    openFold(m.container, LINKS);
    expect(m.container.querySelectorAll(`${LINKS} li.docs-mockup-row`)).toHaveLength(500);
    expect(more(m.container, LINKS)).toBeNull();
  });

  it('501 links: 500 rows in order, then one line that says 1, and the summary still says 501', async () => {
    const m = mount({ html: anchors(501) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.container.querySelector(`${LINKS} > summary`)?.textContent).toBe('Links · 501');
    openFold(m.container, LINKS);
    const rows = [...m.container.querySelectorAll(`${LINKS} li.docs-mockup-row`)].map((r) => r.textContent);
    expect(rows).toHaveLength(500);
    expect(rows[0]).toBe('#k0');
    expect(rows[499]).toBe('#k499');
    expect(more(m.container, LINKS)).toBe('1 more not listed');
    expect(m.container.querySelectorAll(`${LINKS} .docs-mockup-more`)).toHaveLength(1);
  });

  it('a page under the cap draws its rows and no line in either fold', async () => {
    const m = mount({ html: imgs(3) + anchors(3) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    openFold(m.container, CENSUS);
    openFold(m.container, LINKS);
    expect(m.container.querySelectorAll('.docs-mockup-more')).toHaveLength(0);
  });
});

describe('Full screen, New tab and Close (base 5.6.7)', () => {
  it('Full screen navigates to the frame=full URL', async () => {
    const m = mount({ html: '<p>a</p>' });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.fullScreen));
    expect(location.pathname + location.search).toBe('/docs/demo/specs/m.html?frame=full');
  });

  it('New tab calls window.open with that URL, _blank and noopener,noreferrer', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const m = mount({ html: '<p>a</p>', page: { ...PAGE, ref: { kind: 'bare', name: 'main' } } });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.newTab));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('/docs/demo/specs/m.html?ref=main&frame=full', '_blank', 'noopener,noreferrer');
    expect(location.search).toBe('');
  });

  it('in frame=full, Close goes back when the previous entry is this leaf (the view recorded it), else navigates to the leaf', async () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    // From the leaf: the tap records where it came from, the full-frame view stands on the new entry.
    const inline = mount({ html: '<p>a</p>' });
    await waitFor(() => expect(inline.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.fullScreen));
    inline.unmount();
    const full = mount({ html: '<p>a</p>', page: { ...PAGE, frame: 'full' } });
    await waitFor(() => expect(full.frame()).not.toBeNull());
    expect(full.container.querySelector('.docs-mockup-bar')).not.toBeNull();
    for (const gone of [/Run scripts/, /Full screen/, /New tab/]) expect(screen.queryByRole('button', { name: gone })).toBeNull();
    fireEvent.click(button(MOCKUP_TEXT.close));
    expect(back).toHaveBeenCalledTimes(1);
    expect(location.search).toBe('?frame=full');
    full.unmount();
    // A direct load of the full-frame URL: no recorded leaf, so Close navigates to it.
    history.replaceState(null, '', '/docs/demo/specs/m.html?frame=full');
    const direct = mount({ html: '<p>a</p>', page: { ...PAGE, frame: 'full' } });
    await waitFor(() => expect(direct.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.close));
    expect(back).toHaveBeenCalledTimes(1);
    expect(location.pathname + location.search).toBe('/docs/demo/specs/m.html');
  });
});

describe('the attempt lifecycle (base 5.6.2 step 5; the generation and abort boundary)', () => {
  it('unmount aborts the attempt in flight', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['a.png', gate]]));
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.calls).toHaveLength(1));
    const signal = vi.mocked(startMockupLoad).mock.calls[0]![2];
    expect(signal.aborted).toBe(false);
    m.unmount();
    expect(signal.aborted).toBe(true);
  });

  it('a new context aborts the old attempt and starts a fresh plan from the new context only', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['a.png', gate]]));
    const m = mount({ html: '<img src="a.png"><img src="b.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.paths()).toEqual(['a.png']));
    const firstSignal = vi.mocked(startMockupLoad).mock.calls[0]![2];
    m.again({ html: '<img src="a.png"><img src="b.png">', context: ctxOf([entry('specs', 'b.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.paths()).toEqual(['a.png', 'b.png']));
    expect(firstSignal.aborted).toBe(true);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const html = m.frame()!.getAttribute('srcdoc')!;
    expect(html).toContain('data:image/png;base64,AQID');
    gate.resolve({ kind: 'ok', bytes: bytesOf(9, 9, 9) });
    await flush();
    expect(m.frame()!.getAttribute('srcdoc')).toBe(html);
  });

  it('a late result of an old attempt never publishes into a later one (the generation check, with a loader that ignores abort)', async () => {
    const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
    const heldReader = fakeReader();
    const ctxP = ctxOf([entry('specs', 'a.png')]);
    const html = '<img src="a.png">';
    const outP = new Deferred2();
    const mocked = vi.mocked(startMockupLoad);
    mocked.mockImplementationOnce((plan, rd, signal) => {
      void signal;
      const load = real.startMockupLoad(plan, rd, new AbortController().signal);
      return { result: outP.promise.then(() => load.result), now: load.now };
    });
    const m = mount({ html, context: ctxP, reader: heldReader.reader });
    await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));
    // The next attempt: a context where a.png is not listed, so its build holds no asset.
    m.again({ html, context: ctxOf([]), reader: heldReader.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const before = m.frame()!.getAttribute('srcdoc')!;
    expect(before).not.toContain('data:image/png');
    outP.resolve();
    await flush();
    expect(m.frame()!.getAttribute('srcdoc')).toBe(before);
    expect(before.includes('data:image/png')).toBe(false);
  });

  it('a context that does not open the page (a mid-update leaf) starts nothing and keeps what is shown', async () => {
    const reads = fakeReader();
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const shown = m.frame()!.getAttribute('srcdoc');
    const stale: MockupContext = { ...ctxOf([]), tree: treeOk({ entries: [], drafts: holder() }) };
    m.again({ html: '<img src="a.png">', context: stale, reader: reads.reader });
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(m.frame()!.getAttribute('srcdoc')).toBe(shown);
  });

  it('assets go through the reader it is given and docsApi pins identify them', async () => {
    const reads = fakeReader();
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(reads.calls.map((p) => docsApi.file('demo', p))).toEqual([docsApi.file('demo', reads.calls[0]!)]);
    expect(reads.calls[0]).toMatchObject({ kind: 'committed', commit: COMMIT_A, section: 'specs', path: 'a.png' });
  });
});

describe('re-list, retry and sign-in (D-8660: the view owns them, the loader never relists)', () => {
  const COMMIT_C = 'c'.repeat(40);
  const SERVED_REF = 'refs/remotes/origin/main';
  const HTML = '<link rel="stylesheet" href="s.css"><img src="moved.png"><img src="x.png"><img src="y.png"><img src="z.png">';
  const P_CSS = enc.encode('body{background:url(child.png)}');
  const Q_CSS = enc.encode('body{color:red}');

  /** The listing P read: every asset small, and a child only this listing names (`child.png`). */
  const ctxP = (): MockupContext => ctxOf([
    entry('specs', 's.css'), entry('specs', 'moved.png'), entry('specs', 'x.png'), entry('specs', 'y.png'), entry('specs', 'z.png'),
    entry('specs', 'child.png'),
  ]);
  /** The listing Q reads: a new commit, the moved asset at a new blob, no child, and three 2 MiB images, of which the
   *  third does not fit the 5 MiB budget (P admitted it at 100 bytes). */
  const ctxQ = (commit = COMMIT_B): MockupContext => {
    const big = { kind: 'file' as const, blob: BLOB_2, size: DOCS_CLASS_CAP.raster };
    const pin: DocPin = { kind: 'committed', commit, servedRef: SERVED_REF, section: 'specs', path: 'm.html' };
    return ctxOf([], pin, treeOk({
      commit,
      entries: [
        entry('specs', 'm.html'), entry('specs', 's.css'), entry('specs', 'moved.png', { committed: { kind: 'file', blob: BLOB_2, size: 100 } }),
        entry('specs', 'x.png', { committed: big }), entry('specs', 'y.png', { committed: big }), entry('specs', 'z.png', { committed: big }),
      ],
      drafts: holder(commit),
    }));
  };

  type Script = (pin: DocPin, nth: number) => MockupReadAnswer | Deferred;
  /** A reader whose answer is a function of the pin and how often its path has been read; a `Deferred` is held. */
  function scripted(script: Script) {
    const calls: DocPin[] = [];
    const counts = new Map<string, number>();
    const reader: MockupAssetReader = {
      read: async (pin) => {
        calls.push(pin);
        const nth = (counts.get(pin.path) ?? 0) + 1;
        counts.set(pin.path, nth);
        const a = script(pin, nth);
        return 'promise' in a ? a.promise : a;
      },
    };
    return { reader, calls, paths: () => calls.map((c) => c.path) };
  }
  const OK = (b: Uint8Array<ArrayBuffer> = bytesOf(1, 2, 3)): MockupReadAnswer => ({ kind: 'ok', bytes: b });
  const MOVED: MockupReadAnswer = { kind: 'failed', failure: 'draft-changed' };
  const cssBytes = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);
  const rowOf = (c: HTMLElement, ref: string): string | undefined =>
    [...c.querySelectorAll('li.docs-mockup-row')].find((r) => r.querySelector('.docs-mockup-ref')?.textContent === ref)?.textContent ?? undefined;
  const allRows = (c: HTMLElement): string[] => [...c.querySelectorAll('li.docs-mockup-row .docs-mockup-ref')].map((r) => r.textContent ?? '');

  /** P's stylesheet is held; the first read of the moved asset answers that the draft changed (the movement). */
  function heldPScript(heldCss: Deferred): Script {
    return (pin, nth) => {
      if (pin.path === 's.css') return nth === 1 ? heldCss : OK(cssBytes(Q_CSS));
      if (pin.path === 'moved.png') return nth === 1 ? MOVED : OK();
      return OK();
    };
  }

  it('the first movement aborts attempt P at once, calls relist once, and starts nothing; Q starts from Q alone, and a held P stylesheet resolved after Q starts reaches nobody', async () => {
    const heldCss = deferred();
    const reads = scripted(heldPScript(heldCss));
    const relist = vi.fn<() => void>();
    const m = mount({ html: HTML, context: ctxP(), reader: reads.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    const pSignal = vi.mocked(startMockupLoad).mock.calls[0]![2];
    expect(pSignal.aborted).toBe(true);
    expect(reads.paths()).toEqual(['s.css', 'moved.png']);
    expect(m.frame()).toBeNull();
    await flush();
    expect(relist).toHaveBeenCalledTimes(1);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(reads.paths()).toEqual(['s.css', 'moved.png']);
    // The next context starts Q, a fresh plan from Q's listing, pin and budget.
    const q = ctxQ();
    m.again({ html: HTML, context: q, reader: reads.reader, relist });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
    const qCalls = reads.calls.slice(2);
    expect(qCalls.map((c) => c.path)).toEqual(['s.css', 'moved.png', 'x.png', 'y.png']);
    for (const c of qCalls) expect(c).toMatchObject({ kind: 'committed', commit: COMMIT_B });
    expect(vi.mocked(startMockupLoad).mock.calls[1]![0].context).toBe(q);
    const shown = m.frame()!.getAttribute('srcdoc')!;
    // The held P stylesheet comes back after Q started: its child is uniquely eligible in P's listing only.
    await act(async () => { heldCss.resolve(OK(cssBytes(P_CSS))); await flush(); });
    await flush();
    expect(reads.paths()).not.toContain('child.png');
    expect(reads.calls.slice(2)).toHaveLength(4);
    expect(m.frame()!.getAttribute('srcdoc')).toBe(shown);
    expect(shown).not.toContain('child.png');
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
    expect(relist).toHaveBeenCalledTimes(1);
    // Q's rows and reservations are Q's own: its boundary kept z.png out (P admitted it), and its reservations are Q's sizes.
    openFold(m.container, CENSUS);
    expect(allRows(m.container)).toEqual(['s.css', 'moved.png', 'x.png', 'y.png', 'z.png']);
    expect(rowOf(m.container, 'z.png')).toContain(MOCKUP_VERDICT_SENTENCE.skipped['over-budget']);
    expect(rowOf(m.container, 'x.png')).toContain('2048 KiB');
    expect(rowOf(m.container, 'y.png')).toContain('2048 KiB');
    expect(rowOf(m.container, 'moved.png')).toContain(MOCKUP_VERDICT_SENTENCE.inline);
    expect(m.container.textContent).not.toContain('child.png');
    expect(screen.queryByText(MOCKUP_TEXT.changing)).toBeNull();
  });

  it('the movement aborts P BEFORE the next context arrives: a stylesheet P held is read by nobody, its child is never read, and the view has not published', async () => {
    const heldCss = deferred();
    const reads = scripted(heldPScript(heldCss));
    const relist = vi.fn<() => void>();
    const m = mount({ html: HTML, context: ctxP(), reader: reads.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    await act(async () => { heldCss.resolve(OK(cssBytes(P_CSS))); await flush(); });
    await flush();
    expect(reads.paths()).toEqual(['s.css', 'moved.png']);
    expect(m.frame()).toBeNull();
    expect(screen.getByText(DOCS_VIEW_TEXT.loading)).toBeInTheDocument();
    expect(m.onDraft).not.toHaveBeenCalled();
  });

  it('the first movement shows the changing note with Retry at once: when the re-list brings no new context it is not an endless Loading, and the next attempt clears it (review M4)', async () => {
    const reads = scripted((pin, nth) => (pin.path === 'moved.png' && nth === 1 ? MOVED : OK()));
    const relist = vi.fn<() => void>();
    const html = '<img src="moved.png">';
    const m = mount({ html, context: ctxOf([entry('specs', 'moved.png')]), reader: reads.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument();
    expect(button(MOCKUP_TEXT.retry)).toBeInTheDocument();
    // The re-list's GET failed: no new context arrives, and the note and Retry stay.
    await flush();
    expect(m.frame()).toBeNull();
    expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument();
    expect(button(MOCKUP_TEXT.retry)).toBeInTheDocument();
    // A context that does arrive starts the next attempt, which clears the note.
    m.again({ html, context: ctxQ(), reader: reads.reader, relist });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(screen.queryByText(MOCKUP_TEXT.changing)).toBeNull();
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.retry })).toBeNull();
  });

  it('a movement report of an attempt that is no longer current is ignored (the generation check on the report)', async () => {
    const heldMove = deferred();
    const reads = scripted((pin, nth) => (pin.path === 'moved.png' && nth === 1 ? heldMove : OK()));
    const relist = vi.fn<() => void>();
    const html = '<img src="moved.png">';
    const entries = [entry('specs', 'moved.png')];
    const m = mount({ html, context: ctxOf(entries), reader: reads.reader, relist });
    await waitFor(() => expect(reads.paths()).toEqual(['moved.png']));
    // A new context supersedes the attempt (the held read is still out); then its answer arrives: a stale report.
    m.again({ html, context: ctxQ(), reader: reads.reader, relist });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await act(async () => { heldMove.resolve(MOVED); await flush(); });
    await flush();
    expect(relist).not.toHaveBeenCalled();
    expect(screen.queryByText(MOCKUP_TEXT.changing)).toBeNull();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
  });

  it('a second movement in this view (attempt Q): no second relist and no third attempt, the changing note and Retry; Retry re-lists only, the next context starts the attempt, uncapped', async () => {
    const reads = scripted((pin) => (pin.path === 'moved.png' && pin.kind === 'committed' && pin.commit !== COMMIT_C ? MOVED : OK()));
    const relist = vi.fn<() => void>();
    const html = '<img src="moved.png"><img src="x.png">';
    const entries = [entry('specs', 'moved.png'), entry('specs', 'x.png')];
    const m = mount({ html, context: ctxOf(entries), reader: reads.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    // The first movement already shows the note (review M4); the next attempt clears it, and the second movement brings it back.
    expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument();
    m.again({ html, context: ctxQ(), reader: reads.reader, relist });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await waitFor(() => expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument());
    // The attempt finished: its page shows, the moved row reads failed, and nothing re-listed or started again.
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(relist).toHaveBeenCalledTimes(1);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
    const readsAfterQ = reads.calls.length;
    await flush();
    expect(reads.calls).toHaveLength(readsAfterQ);
    expect(reads.paths()).toEqual(['moved.png', 'x.png', 'moved.png', 'x.png']);
    openFold(m.container, CENSUS);
    expect(rowOf(m.container, 'moved.png')).toContain(`failed: ${DOCS_FAILURE_SENTENCE['draft-changed']}`);
    expect(button(MOCKUP_TEXT.retry)).toBeInTheDocument();
    // Retry: the user's re-list ONLY (review M5): no attempt starts over the stale listing, and nothing reads.
    fireEvent.click(button(MOCKUP_TEXT.retry));
    expect(relist).toHaveBeenCalledTimes(2);
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
    expect(reads.calls).toHaveLength(readsAfterQ);
    expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument();
    // The context the re-list produces starts the attempt; its own movement does not re-list by itself (the automatic one is
    // spent): the note stays, and Retry is uncapped.
    m.again({ html, context: ctxQ(), reader: reads.reader, relist });
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(reads.paths().filter((x) => x === 'moved.png')).toHaveLength(3));
    await waitFor(() => expect(screen.getByText(MOCKUP_TEXT.changing)).toBeInTheDocument());
    await flush();
    expect(relist).toHaveBeenCalledTimes(2);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(3);
    fireEvent.click(button(MOCKUP_TEXT.retry));
    expect(relist).toHaveBeenCalledTimes(3);
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(3);
    // The new context the re-list produces starts another attempt; the note goes with the old attempt.
    m.again({ html, context: ctxQ(COMMIT_C), reader: reads.reader, relist });
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(screen.queryByText(MOCKUP_TEXT.changing)).toBeNull());
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.retry })).toBeNull();
    expect(relist).toHaveBeenCalledTimes(3);
  });

  it('Retry re-lists only: it makes no read until a new context arrives, and then ONE attempt reads (review M5)', async () => {
    const relist = vi.fn<() => void>();
    const html = '<img src="moved.png">';
    const first = ctxOf([entry('specs', 'moved.png')]);
    const moving = scripted((pin, nth) => (pin.path === 'moved.png' && nth === 1 ? MOVED : OK()));
    const n = mount({ html, context: first, reader: moving.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    const readsBefore = moving.calls.length;
    fireEvent.click(button(MOCKUP_TEXT.retry));
    expect(relist).toHaveBeenCalledTimes(2);
    await flush();
    expect(moving.calls).toHaveLength(readsBefore);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    n.again({ html, context: ctxQ(), reader: moving.reader, relist });
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(moving.calls).toHaveLength(readsBefore + 1));
    await waitFor(() => expect(n.frame()).not.toBeNull());
    await flush();
    expect(moving.calls).toHaveLength(readsBefore + 1);
  });

  it('a historical page (page.at set): a movement word is just that row failed; zero relists, no changing note', async () => {
    const reads = scripted(() => ({ kind: 'failed', failure: 'unknown-commit' }));
    const relist = vi.fn<() => void>();
    const old: DocPin = { kind: 'committed', commit: COMMIT_B, servedRef: SERVED_REF, section: 'specs', path: 'm.html' };
    const m = mount({
      html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')], old), page: { ...PAGE, at: COMMIT_B }, reader: reads.reader, relist,
    });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    expect(relist).not.toHaveBeenCalled();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(reads.paths()).toEqual(['a.png']);
    expect(screen.queryByText(MOCKUP_TEXT.changing)).toBeNull();
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.retry })).toBeNull();
    openFold(m.container, CENSUS);
    expect(rowOf(m.container, 'a.png')).toContain(`failed: ${DOCS_FAILURE_SENTENCE['unknown-commit']}`);
  });

  it('sign-in: a row failed with auth reads again in ONE new attempt when sign-in returns; a later auth row subscribes again', async () => {
    let authAnswers = 2;
    const reads = scripted(() => {
      if (authAnswers > 0) { authAnswers -= 1; return { kind: 'failed', failure: 'auth' }; }
      return OK();
    });
    const entries = [entry('specs', 'a.png')];
    const m = mount({ html: '<img src="a.png">', context: ctxOf(entries), reader: reads.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    openFold(m.container, CENSUS);
    expect(rowOf(m.container, 'a.png')).toContain(`failed: ${DOCS_SLOT_SENTENCE.auth}`);
    await flush();
    expect(reads.paths()).toEqual(['a.png']);
    act(() => raiseAuthLost('expired'));
    await flush();
    expect(reads.paths()).toEqual(['a.png']);
    act(() => clearAuthLost());
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(reads.paths()).toEqual(['a.png', 'a.png']));
    // The second attempt answered auth again: its result subscribes again, and one more sign-in is one more attempt.
    await flush();
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(m.container.querySelector('details.docs-mockup-census > summary')?.textContent).toBe('Assets and references · 1 loaded · 0 not loaded'));
    // The result has no auth row now: a further sign-in starts nothing.
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(3);
  });

  it('sign-in starts nothing for a result with no auth row, and nothing after unmount', async () => {
    const reads = scripted(() => ({ kind: 'failed', failure: 'absent-path' }));
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(reads.paths()).toEqual(['a.png']);
    m.unmount();
    cleanup();
    const authReads = scripted(() => ({ kind: 'failed', failure: 'auth' }));
    const n = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: authReads.reader });
    await waitFor(() => expect(n.frame()).not.toBeNull());
    await flush();
    const before = vi.mocked(startMockupLoad).mock.calls.length;
    n.unmount();
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(before);
    expect(authReads.paths()).toEqual(['a.png']);
  });

  // Review 2378 F1: `clearAuthLost` announces once, to the listeners already subscribed, so an attempt listens from its start.
  const isAuthRow = (r: { readonly verdict: { readonly v: string; readonly failure?: unknown } }): boolean =>
    r.verdict.v === 'failed' && r.verdict.failure === 'auth';

  it('a sign-in that completes while the load is still pending, after a read answered auth, reads again in ONE new attempt once the load ends (review 2378 F1)', async () => {
    const before = authListeners.live;
    const held = deferred();
    const reads = scripted((pin, nth) => {
      if (pin.path === 'a.png') return nth === 1 ? { kind: 'failed', failure: 'auth' } : OK();
      return nth === 1 ? held : OK();
    });
    const m = mount({ html: '<img src="a.png"><img src="b.png">', context: ctxOf([entry('specs', 'a.png'), entry('specs', 'b.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.paths()).toEqual(['a.png', 'b.png']));
    await flush();
    // a.png answered auth (the login screen is up), and sign-in completes while b.png is still loading.
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await act(async () => {
      held.resolve(OK());
      await flush();
    });
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(reads.paths()).toEqual(['a.png', 'b.png', 'a.png', 'b.png']));
    await waitFor(() => expect(m.container.querySelector('details.docs-mockup-census > summary')?.textContent).toBe('Assets and references · 2 loaded · 0 not loaded'));
    // The first attempt's result, which held the auth row, built nothing: the view went straight to the new attempt.
    for (const [, result] of vi.mocked(buildMockupSrcdoc).mock.calls) expect(result.plan.rows.some(isAuthRow)).toBe(false);
    // The new attempt's result has no auth row: no listener is left behind, the first attempt's included.
    await flush();
    expect(authListeners.live).toBe(before);
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2);
  });

  it('a sign-in during a load whose result has no auth row starts nothing, and the attempt then holds no listener (review 2378 F1)', async () => {
    const before = authListeners.live;
    const held = deferred();
    const reads = scripted((_pin, nth) => (nth === 1 ? held : OK()));
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.paths()).toEqual(['a.png']));
    expect(authListeners.live, 'the pending attempt listens').toBe(before + 1);
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await act(async () => {
      held.resolve(OK());
      await flush();
    });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(authListeners.live, 'a result with no auth row drops the listener').toBe(before);
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
    expect(reads.paths()).toEqual(['a.png']);
  });

  it('a result with an auth row keeps one listener until sign-in, and unmount drops it (review 2378 F1)', async () => {
    const before = authListeners.live;
    const reads = scripted(() => ({ kind: 'failed', failure: 'auth' }));
    const m = mount({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    expect(authListeners.live).toBe(before + 1);
    // Sign-in: the new attempt's start drops this attempt's listener and subscribes its own, so one listener stands.
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(reads.paths()).toEqual(['a.png', 'a.png']));
    await flush();
    expect(authListeners.live).toBe(before + 1);
    m.unmount();
    expect(authListeners.live).toBe(before);
  });

  it('the first movement drops the aborted attempt\'s listener: a sign-in before the next context starts nothing (review 2378 F1)', async () => {
    const before = authListeners.live;
    const heldCss = deferred();
    const reads = scripted(heldPScript(heldCss));
    const relist = vi.fn<() => void>();
    mount({ html: HTML, context: ctxP(), reader: reads.reader, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    expect(authListeners.live).toBe(before);
    act(() => raiseAuthLost('expired'));
    act(() => clearAuthLost());
    await flush();
    expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(1);
  });

  it('the observing reader passes every answer through unchanged (the port stays read-only, the rows keep the words)', async () => {
    const bytes = bytesOf(7, 8, 9);
    const reads = scripted((pin) => (pin.path === 'a.png' ? OK(bytes) : { kind: 'failed', failure: 'absent-path' }));
    const m = mount({
      html: '<img src="a.png"><img src="b.png">', context: ctxOf([entry('specs', 'a.png'), entry('specs', 'b.png')]), reader: reads.reader,
    });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    expect(m.frame()!.getAttribute('srcdoc')).toContain('data:image/png;base64,BwgJ');
    openFold(m.container, CENSUS);
    expect(rowOf(m.container, 'b.png')).toContain(`failed: ${DOCS_FAILURE_SENTENCE['absent-path']}`);
  });
});

/** A promise a test resolves by hand. */
class Deferred2 {
  readonly promise: Promise<void>;
  resolve!: () => void;
  constructor() {
    this.promise = new Promise<void>((r) => { this.resolve = r; });
  }
}

describe('what the view publishes for Export (completion plan Task 9; M5.EX6)', () => {
  /** A mount under an Export body holder that records every publish, `null` withdrawals included. */
  function publishing(s: Setup) {
    const bodies: Array<ExportBody | null> = [];
    const publish = (b: ExportBody | null): void => { bodies.push(b); };
    const onDraft = vi.fn<(n: number) => void>();
    const wrap = (n: Setup): ReactNode => <ExportBodyContext value={publish}>{viewOf(n, onDraft)}</ExportBodyContext>;
    const r = render(wrap(s));
    return {
      ...r, bodies, again: (n: Setup) => r.rerender(wrap(n)),
      /** What stands now: the last publish, `null` once withdrawn or when nothing was published. */
      current: (): ExportBody | null => bodies.at(-1) ?? null,
      frame: (): HTMLIFrameElement | null => r.container.querySelector('iframe'),
    };
  }
  const mockupOf = (b: ExportBody | null): Extract<ExportBody, { kind: 'mockup' }> => {
    if (b === null || b.kind !== 'mockup') throw new Error(`not a mockup body: ${b === null ? 'null' : b.kind}`);
    return b;
  };
  /** Whether `p` has settled yet, without waiting on it. */
  const isSettled = async (p: Promise<MockupLoadEnd>): Promise<boolean> => {
    const pending = Symbol('pending');
    return (await Promise.race([p, flush().then(() => pending)])) !== pending;
  };

  it('the render gate publishes GATE_BODY; the tap withdraws it and the attempt publishes a mockup body', async () => {
    const m = publishing({ html: '<p>a</p>', size: 1_048_577 });
    expect(m.current()).toBe(GATE_BODY);
    fireEvent.click(button(/^Render mockup · /));
    await waitFor(() => expect(m.current()?.kind).toBe('mockup'));
    expect(m.bodies.slice(0, 3).map((b) => (b === null ? null : b.kind))).toEqual(['gate', null, 'mockup']);
  });

  it('a page the pre-scan refuses publishes its source as a plain body with the refused-export note, over the gate or under it', async () => {
    const html = '<div>'.repeat(MOCKUP_MAX_DEPTH + 1);
    const under = publishing({ html });
    expect(under.current()).toEqual({ kind: 'plain', text: html, note: EXPORT_TEXT.mockupRefused });
    expect(under.frame()).toBeNull();
    under.unmount();
    const over = publishing({ html, size: 1_048_577 });
    expect(over.current()).toEqual({ kind: 'plain', text: html, note: EXPORT_TEXT.mockupRefused });
    expect(over.bodies.some((b) => b !== null && b.kind === 'gate')).toBe(false);
  });

  it('an attempt publishes a mockup body from the moment it has a plan; its settled resolves loaded with the attempt\'s result', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['a.png', gate]]));
    const html = '<img src="a.png">';
    const m = publishing({ html, context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.calls).toHaveLength(1));
    const body = mockupOf(m.current());
    expect(m.frame()).toBeNull();
    expect(body.text).toBe(html);
    expect(body.doc.querySelector('img')?.getAttribute('src')).toBe('a.png');
    expect(body.assets.plan.rows.map((r) => r.verdict.v)).toEqual(['inline']);
    expect(await isSettled(body.assets.settled)).toBe(false);
    gate.resolve({ kind: 'ok', bytes: bytesOf(1, 2, 3) });
    const end = await body.assets.settled;
    if (end.s !== 'loaded') throw new Error('not loaded');
    expect(end.result).toBe(await vi.mocked(startMockupLoad).mock.results[0]!.value.result);
    expect([...end.result.assets.values()].map((a) => [...a.bytes])).toEqual([[1, 2, 3]]);
    await waitFor(() => expect(m.frame()).not.toBeNull());
  });

  it('the published body carries the load as it stands: now() keeps what has loaded and fails what is still loading with the word (review 2361 F2)', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['b.png', gate]]));
    const m = publishing({
      html: '<img src="a.png"><img src="b.png">', context: ctxOf([entry('specs', 'a.png'), entry('specs', 'b.png')]), reader: reads.reader,
    });
    await waitFor(() => expect(reads.calls).toHaveLength(2));
    await flush();
    const body = mockupOf(m.current());
    const at = body.assets.now('timed-out');
    expect(at.plan.rows.map((r) => (r.verdict.v === 'failed' ? r.verdict.failure : r.verdict.v))).toEqual(['inline', 'timed-out']);
    expect([...at.assets.values()].map((a) => [...a.bytes])).toEqual([[1, 2, 3]]);
    gate.resolve({ kind: 'ok', bytes: bytesOf(4) });
    const end = await body.assets.settled;
    if (end.s !== 'loaded') throw new Error('not loaded');
    expect(end.result.assets.size).toBe(2);
    expect(at.assets.size, 'the answer given at the deadline is a copy').toBe(1);
  });

  it('a new attempt publishes its own body, and the superseded attempt\'s settled ends', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['a.png', gate]]));
    const html = '<img src="a.png"><img src="b.png">';
    const m = publishing({ html, context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.calls).toHaveLength(1));
    const first = mockupOf(m.current());
    m.again({ html, context: ctxOf([entry('specs', 'b.png')]), reader: reads.reader });
    await waitFor(() => expect(mockupOf(m.current())).not.toBe(first));
    const second = mockupOf(m.current());
    expect(second.assets).not.toBe(first.assets);
    expect(second.assets.plan.context.tree).not.toBe(first.assets.plan.context.tree);
    expect(await first.assets.settled).toEqual({ s: 'ended' });
    gate.resolve({ kind: 'ok', bytes: bytesOf(9) });
    expect((await second.assets.settled).s).toBe('loaded');
    // The first attempt's end stays ended; a late answer never rewrites it.
    expect(await first.assets.settled).toEqual({ s: 'ended' });
  });

  it('the body changes only with the attempt: a toggle or a re-render of the same props publishes nothing new', async () => {
    const reads = fakeReader();
    // One context and one reader for every render, as the screen's memoised ones are.
    const setup: Setup = { html: '<p>a</p>', reader: reads.reader, context: ctxOf([]) };
    const m = publishing(setup);
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const count = m.bodies.length;
    const body = m.current();
    fireEvent.click(button('Source'));
    m.again(setup);
    await flush();
    expect(m.bodies.length).toBe(count);
    expect(m.current()).toBe(body);
  });

  it('unmounting withdraws the body and ends the attempt\'s settled', async () => {
    const gate = deferred();
    const reads = fakeReader(new Map([['a.png', gate]]));
    const m = publishing({ html: '<img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader: reads.reader });
    await waitFor(() => expect(reads.calls).toHaveLength(1));
    const body = mockupOf(m.current());
    m.unmount();
    expect(m.current()).toBeNull();
    // The cleanup ends it synchronously; the bound only turns a missing end into an assertion, never a hung test.
    const pending = new Promise<'pending'>((r) => { setTimeout(() => r('pending'), 2000); });
    expect(await Promise.race([body.assets.settled, pending])).toEqual({ s: 'ended' });
  });

  it('the folds\' row cap leaves Export alone: the published plan holds every reference, past the cap', async () => {
    const m = publishing({ html: Array.from({ length: MOCKUP_CENSUS_ROW_CAP + 5 }, (_, i) => `<img src="m${i}.png">`).join('') });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    const body = mockupOf(m.current());
    expect(body.assets.plan.rows).toHaveLength(MOCKUP_CENSUS_ROW_CAP + 5);
    const end = await body.assets.settled;
    expect(end.s === 'loaded' ? end.result.plan.rows : []).toHaveLength(MOCKUP_CENSUS_ROW_CAP + 5);
  });

  it('a context that does not open the page (a mid-update leaf) publishes no body', async () => {
    const stale: MockupContext = { ...ctxOf([]), tree: treeOk({ entries: [], drafts: holder() }) };
    const m = publishing({ html: '<p>a</p>', context: stale });
    await flush();
    expect(m.bodies.filter((b) => b !== null)).toEqual([]);
  });

  it('Export waits while the view re-lists: after the first movement and before a new context no body stands, and the new context publishes one (review minor 3)', async () => {
    const relist = vi.fn<() => void>();
    const moved: MockupAssetReader = { read: async () => ({ kind: 'failed', failure: 'unknown-commit' }) };
    const html = '<img src="a.png">';
    const m = publishing({ html, context: ctxOf([entry('specs', 'a.png')]), reader: moved, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    await flush();
    // A body was published for the attempt, and the movement withdrew it: the header reads "Preparing…", not a file whose
    // every asset is a placeholder for an attempt that was aborted.
    expect(m.bodies.some((b) => b !== null && b.kind === 'mockup')).toBe(true);
    expect(m.current()).toBeNull();
    m.again({ html, context: ctxOf([entry('specs', 'a.png')]), reader: fakeReader().reader, relist });
    await waitFor(() => expect(m.current()?.kind).toBe('mockup'));
  });

  it('a good context that changes to one that does not open the page withdraws the body: the attempt\'s cleanup does it (review minor 8)', async () => {
    const html = '<p>a</p>';
    const m = publishing({ html });
    await waitFor(() => expect(m.current()?.kind).toBe('mockup'));
    const stale: MockupContext = { ...ctxOf([]), tree: treeOk({ entries: [], drafts: holder() }) };
    m.again({ html, context: stale });
    await flush();
    // The new context throws `MockupContextMismatch` and starts no attempt, so nothing publishes after the withdrawal.
    expect(m.current()).toBeNull();
    expect(m.bodies.filter((b) => b !== null)).toHaveLength(1);
  });

  it('an attempt the view aborts for a re-list ends its settled, and the re-listed context publishes a body of its own', async () => {
    const relist = vi.fn<() => void>();
    const moved: MockupAssetReader = { read: async () => ({ kind: 'failed', failure: 'unknown-commit' }) };
    const html = '<img src="a.png">';
    const m = publishing({ html, context: ctxOf([entry('specs', 'a.png')]), reader: moved, relist });
    await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
    const first = m.bodies.find((b) => b !== null && b.kind === 'mockup') ?? null;
    expect(await mockupOf(first).assets.settled).toEqual({ s: 'ended' });
    m.again({ html, context: ctxOf([entry('specs', 'a.png')]), reader: fakeReader().reader, relist });
    await waitFor(() => expect(mockupOf(m.current())).not.toBe(first));
    expect((await mockupOf(m.current()).assets.settled).s).toBe('loaded');
  });
});

// Interactive pages plan, Task M2b.3 (design 2026-12-04 §4.1, §5 Figure 3, §5.3, §5.4, §6.5, §7.2): the walls view reads the page's
// memory only after Run scripts, draws no scripted frame until the read has answered, gives every scripted build an opening, opens
// the port for a `keep` opening only, and draws the bar's lines under the frame. The port is stood in for (above); the built page is
// read from `buildMockupSrcdoc`'s calls and from the frame's srcdoc, because a jsdom srcdoc frame runs no script (the browser
// case "every opening runs to its end" is `docs-memory-port.browser.test.ts`).
describe('memory in the walls view (M2b.3)', () => {
  const SCRIPTED = '<p>a</p><script>x()</script>';
  const OUTSIDE = '<script>x()</script><img src="https://cdn.example/a.png">';
  const withVia = (tree: DocsTreeOk, via: DocsTreeOk['ref']['via']): DocsTreeOk => ({ ...tree, ref: { ...tree.ref, via } });
  /** A context whose tree resolved `via` (a branch view needs `origin` or `local`). */
  const viaCtx = (via: DocsTreeOk['ref']['via'], base: MockupContext = ctxOf([])): MockupContext => ({ ...base, tree: withVia(base.tree, via) });
  const VIEW = { view: 'main' };

  /** Clicks Run scripts and waits for the scripted frame. */
  async function runScripts(m: ReturnType<typeof mount>): Promise<HTMLIFrameElement> {
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
    return m.frame()!;
  }
  const scriptedBuilds = () => vi.mocked(buildMockupSrcdoc).mock.calls.filter((c) => c[3] === true);
  const lastOpening = (): MemoryOpening | undefined => scriptedBuilds().at(-1)?.[4];
  const pendingRead = () => {
    let release!: (c: MemoryCall) => void;
    const promise = new Promise<MemoryCall>((r) => { release = r; });
    return { promise, release };
  };

  it('no read with scripts off: the memory is read after Run scripts and not before', async () => {
    const mem = memoryApi();
    const m = mount({ html: SCRIPTED, memory: mem.api });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    await flush();
    expect(mem.reads).toHaveLength(0);
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(mem.reads).toHaveLength(1));
    expect(mem.reads[0]).toEqual({ kind: 'project', project: 'demo', view: ':default', section: 'specs', path: 'm.html' });
  });

  it('no frame before the read answers: the static frame shows with the button already reading Stop scripts, then one scripted frame with the opening the read gives', async () => {
    const gate = pendingRead();
    const mem = memoryApi({ read: () => gate.promise });
    const m = mount({ html: SCRIPTED, memory: mem.api });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(mem.reads).toHaveLength(1));
    await flush();
    expect(button(MOCKUP_TEXT.stopScripts)).toBeInTheDocument();
    expect(m.container.querySelectorAll('iframe')).toHaveLength(1);
    expect(m.container.querySelector('iframe[sandbox="allow-scripts"]')).toBeNull();
    expect(m.frame()!.getAttribute('sandbox')).toBe('');
    expect(scriptedBuilds()).toHaveLength(0);
    expect(opened()).toHaveLength(0);
    expect(screen.queryByText(MEMORY_BAR_LINE2)).toBeNull();
    expect(screen.queryByText(MOCKUP_TEXT.scriptsCanSend)).toBeNull();
    gate.release(NO_ROW);
    await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
    expect(m.container.querySelectorAll('iframe')).toHaveLength(1);
    expect(opened()).toHaveLength(1);
    expect(opened()[0]!.opening).toMatchObject({ mode: 'keep', seed: { epoch: 0, revision: 0, values: [] } });
  });

  it.each([
    ['a failed read', () => FAILED],
    ['no answer (status null)', () => ({ status: null, body: null }) as MemoryCall],
  ])('%s still ends the wait: the frame is drawn with a none opening, never a keep', async (_n, call) => {
    const m = mount({ html: SCRIPTED, memory: memoryApi({ read: call }).api });
    await runScripts(m);
    expect(lastOpening()).toEqual({ mode: 'none' });
    expect(opened()).toHaveLength(0);
  });

  it('a read that rejects ends the wait the same way', async () => {
    const api: MockupMemoryApi = { ...UNCHECKED_API, readPageMemory: () => Promise.reject(new Error('down')) };
    const m = mount({ html: SCRIPTED, memory: api });
    await runScripts(m);
    expect(lastOpening()).toEqual({ mode: 'none' });
  });

  describe('helper on every scripted opening', () => {
    /** The built page's head carries the helper of a `none` opening, no port opened, and the opening's own sentence is said. */
    function noneWith(frame: HTMLIFrameElement, why: Parameters<typeof noMemorySentence>[0]): void {
      expect(frame.getAttribute('srcdoc')).toContain(memoryHelperScript({ mode: 'none' }));
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(opened()).toHaveLength(0);
      expect(screen.getByText(noMemorySentence(why, VIEW))).toBeInTheDocument();
    }

    it('an outside host: none, and no read is made', async () => {
      const mem = memoryApi();
      const m = mount({ html: OUTSIDE, memory: mem.api });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(/^Load external/));
      fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
      noneWith(await runScripts(m), 'outside-host');
      expect(mem.reads).toHaveLength(0);
    });

    it('a draft', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi().api, page: DRAFT_PAGE, context: viaCtx('origin', draftCtx([])) });
      noneWith(await runScripts(m), 'draft');
    });

    it('a local default', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi().api, context: viaCtx('default:local-main') });
      noneWith(await runScripts(m), 'local-default');
    });

    it('an unmeasured one', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => FAILED }).api });
      noneWith(await runScripts(m), 'unmeasured');
    });

    it('an earlier version that is not on its view', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi().api, page: { ...PAGE, at: COMMIT_B }, onRef: 'not-contained' });
      noneWith(await runScripts(m), 'earlier-off-view');
    });

    // A read answered `no-memory-here`: the sentence is the target's kind's (fix round 1 of review 5332, F4, ruled). The walls view
    // builds project targets only, so a default view's is "the default branch changed" and a branch view's is "could not be checked".
    const GONE: MemoryCall = { status: 409, body: { error: 'no-memory-here' } };
    it('a default view whose read is refused no-memory-here: the default branch changed, with Clear', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => GONE }).api });
      noneWith(await runScripts(m), 'default-changed');
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('folder-gone', VIEW))).toBeNull();
    });

    it('a branch view whose read is refused no-memory-here: could not be checked, with Reload', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => GONE }).api, page: DRAFT_PAGE, context: viaCtx('origin') });
      noneWith(await runScripts(m), 'unmeasured');
      expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('folder-gone', VIEW))).toBeNull();
    });
  });

  it('outside host before Run scripts: no seed, no port, no read, and §5.4\'s sentence', async () => {
    const mem = memoryApi({ read: () => heldCall() });
    const m = mount({ html: OUTSIDE, memory: mem.api });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    const frame = await runScripts(m);
    await flush();
    expect(mem.reads).toHaveLength(0);
    expect(opened()).toHaveLength(0);
    expect(lastOpening()).toEqual({ mode: 'none' });
    expect(frame.getAttribute('srcdoc')).not.toContain('"tick"');
    expect(screen.getByText(noMemorySentence('outside-host', VIEW))).toBeInTheDocument();
    expect(screen.getByText(MOCKUP_TEXT.scriptsCanSend)).toBeInTheDocument();
  });

  it('outside host after seed: the frame that loads the host never had a seed or a port', async () => {
    const mem = memoryApi({ read: () => heldCall() });
    const m = mount({ html: OUTSIDE, memory: mem.api });
    const seeded = await runScripts(m);
    expect(opened()).toHaveLength(1);
    expect(seeded.getAttribute('srcdoc')).toContain('"tick"');
    const nonce = opened()[0]!.opening.seed.nonce;
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    await waitFor(() => expect(m.frame()!.getAttribute('csp')).not.toBe(MOCKUP_CSP));
    const hosted = m.frame()!;
    expect(hosted).not.toBe(seeded);
    expect(hosted.getAttribute('sandbox')).toBe('allow-scripts');
    expect(hosted.getAttribute('srcdoc')).toContain(memoryHelperScript({ mode: 'none' }));
    expect(hosted.getAttribute('srcdoc')).not.toContain(nonce);
    expect(hosted.getAttribute('srcdoc')).not.toContain('"tick"');
    // No frame ever drew the chosen origins with a seed or a port: every build that names an origin carries `none`, and no
    // second port was opened.
    const named = scriptedBuilds().filter((c) => c[2].length > 0);
    expect(named.length).toBeGreaterThan(0);
    for (const c of named) expect(c[4]).toEqual({ mode: 'none' });
    expect(opened()).toHaveLength(1);
    expect(opened()[0]!.closed).toBe(true);
    expect(mem.reads).toHaveLength(1);
    expect(screen.getByText(noMemorySentence('outside-host', VIEW))).toBeInTheDocument();
  });

  it.each([
    ['a waiting line', { kind: 'waiting', reason: 'expired' } as MemoryBarState, () => waitingSentence('expired')],
    ['a refusal', { kind: 'refused', why: 'too-fast' } as MemoryBarState, () => refusedSentence('too-fast')],
    ['a port\'s no-memory-here', { kind: 'refused', why: 'no-memory-here' } as MemoryBarState, () => noMemorySentence('default-changed', VIEW)],
  ])('the port\'s state line goes when the opening stops keeping: %s from the keep opening is not shown under the outside host\'s (M2b review 3, carry 6)', async (_n, state, sentence) => {
    const mem = memoryApi({ read: () => heldCall() });
    const m = mount({ html: OUTSIDE, memory: mem.api });
    await runScripts(m);
    emit(opened()[0]!, state);
    expect(screen.getByText(sentence())).toBeInTheDocument();
    fireEvent.click(button(/^Load external/));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    await waitFor(() => expect(m.frame()!.getAttribute('csp')).not.toBe(MOCKUP_CSP));
    expect(opened()[0]!.closed).toBe(true);
    expect(screen.getByText(noMemorySentence('outside-host', VIEW))).toBeInTheDocument();
    expect(screen.queryByText(sentence())).toBeNull();
    expect(screen.queryByRole('button', { name: MOCKUP_TEXT.reload })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('both lines while scripts run with memory: line 1 once a value is kept, line 2 with a seed or a port, TW\'s sentence then absent', async () => {
    const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => heldCall() }).api });
    await runScripts(m);
    expect(screen.getByText(memoryBarLine1(1, 5))).toBeInTheDocument();
    expect(screen.getByText(MEMORY_BAR_LINE2)).toBeInTheDocument();
    expect(screen.queryByText(MOCKUP_TEXT.scriptsCanSend)).toBeNull();
    expect(screen.getByRole('button', { name: clearSheet(1).confirm })).toBeInTheDocument();
    cleanup();
    // Nothing kept yet (no row): line 2 only, no line 1 and no Clear.
    const empty = mount({ html: SCRIPTED, memory: memoryApi({ read: () => NO_ROW }).api });
    await runScripts(empty);
    expect(screen.getByText(MEMORY_BAR_LINE2)).toBeInTheDocument();
    expect(screen.queryByText(/^This page remembers /)).toBeNull();
    expect(screen.queryByRole('button', { name: clearSheet(1).confirm })).toBeNull();
    expect(screen.queryByText(MOCKUP_TEXT.scriptsCanSend)).toBeNull();
  });

  it('the short form only with neither: a none opening shows TW\'s sentence, its own reason and its action, and not line 2', async () => {
    const mem = memoryApi({ read: (n) => (n === 1 ? FAILED : NO_ROW) });
    const m = mount({ html: SCRIPTED, memory: mem.api });
    await runScripts(m);
    expect(screen.getByText(MOCKUP_TEXT.scriptsCanSend)).toBeInTheDocument();
    expect(screen.queryByText(MEMORY_BAR_LINE2)).toBeNull();
    expect(screen.getByText(noMemorySentence('unmeasured', VIEW))).toBeInTheDocument();
    // Reload reads the page's memory again and remounts: the page is checked, so now it keeps.
    fireEvent.click(button(MOCKUP_TEXT.reload));
    await waitFor(() => expect(opened()).toHaveLength(1));
    expect(mem.reads).toHaveLength(2);
    expect(screen.getByText(MEMORY_BAR_LINE2)).toBeInTheDocument();
    expect(screen.queryByText(noMemorySentence('unmeasured', VIEW))).toBeNull();
  });

  it('earlier version: the read-only line and line 2, a seed and no port', async () => {
    const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => heldCall() }).api, page: { ...PAGE, at: COMMIT_B }, onRef: 'contains' });
    const frame = await runScripts(m);
    const opening = lastOpening();
    expect(opening).toMatchObject({ mode: 'read-only', seed: { epoch: 1, revision: 3, values: [['tick', '1', 2]] } });
    expect(frame.getAttribute('srcdoc')).toContain(memoryHelperScript(opening!));
    expect(opened()).toHaveLength(0);
    expect(screen.getByText(EARLIER_VERSION_LINE)).toBeInTheDocument();
    expect(screen.getByText(MEMORY_BAR_LINE2)).toBeInTheDocument();
    expect(screen.queryByText(MOCKUP_TEXT.scriptsCanSend)).toBeNull();
    expect(screen.queryByRole('button', { name: clearSheet(1).confirm })).toBeNull();
  });

  describe('bar inline only', () => {
    const barText = (): boolean => screen.queryByText(MEMORY_BAR_LINE2) !== null || screen.queryByText(MOCKUP_TEXT.scriptsCanSend) !== null;
    const held = (): MockupMemoryApi => memoryApi({ read: () => heldCall() }).api;

    it('control: drawn inline, with a drawn scripted frame', async () => {
      const m = mount({ html: SCRIPTED, memory: held() });
      await runScripts(m);
      expect(barText()).toBe(true);
    });

    it('absent in full screen, which offers no Run scripts and reads nothing', async () => {
      const mem = memoryApi({ read: () => heldCall() });
      const m = mount({ html: SCRIPTED, memory: mem.api, page: { ...PAGE, frame: 'full' } });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      await flush();
      expect(screen.queryByRole('button', { name: MOCKUP_TEXT.runScripts })).toBeNull();
      expect(barText()).toBe(false);
      expect(mem.reads).toHaveLength(0);
    });

    // Closeout wave 115 (C6): a view mounted full has no Run scripts, so `decided` never becomes true there and the case above
    // cannot tell the bar's own `!full` term from its absence. In the app the parent keys the view by its frame, so a view never
    // goes from inline to full; this case pins the term the view itself holds, by changing the frame of ONE mounted view whose
    // scripts already run and whose bar already shows (the same key, so the view's state is kept: no remount).
    it('absent once the same view, scripts run and the bar shown, is re-rendered in full screen', async () => {
      const memory = held();
      const m = mount({ html: SCRIPTED, memory });
      await runScripts(m);
      expect(barText()).toBe(true);
      m.again({ html: SCRIPTED, memory, page: { ...PAGE, frame: 'full' } });
      await flush();
      expect(m.frame()).not.toBeNull();
      expect(screen.queryByRole('button', { name: MOCKUP_TEXT.stopScripts })).toBeNull(); // the toolbar is gone too: it is full
      expect(barText()).toBe(false);
    });

    it('absent under the over-budget note', async () => {
      const html = "<script>fetch('a.json');fetch('b.json');fetch('c.json');</script>";
      const sized = (path: string, blob: string, size: number): DocsEntry => entry('specs', path, { committed: { kind: 'file', blob, size } });
      const MIB = 1024 * 1024;
      const files = [sized('a.json', 'a'.repeat(40), 2 * MIB), sized('b.json', 'b'.repeat(40), 2 * MIB), sized('c.json', 'c'.repeat(40), MIB + 1)];
      const m = mount({ html, context: ctxOf(files), memory: held() });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      expect(await screen.findByText(/^Not rendered: the modules and files this page loads are over the limit/)).toBeInTheDocument();
      expect(m.frame()).toBeNull();
      expect(barText()).toBe(false);
      expect(screen.queryByText(/^This page remembers /)).toBeNull();
    });

    it('absent under the page-cap note', async () => {
      const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
      vi.mocked(buildMockupSrcdoc).mockImplementation((d, assets, extra, scripted, memory) => {
        const built = real.buildMockupSrcdoc(d, assets, extra, scripted, memory);
        if (!scripted || !built.ok) return built;
        const rows = built.plan.rows.map((r) => (r.ref.kind === 'script' ? { ...r, verdict: { v: 'skipped' as const, why: 'over-budget' as const } } : r));
        return { ...built, plan: { ...built.plan, rows } };
      });
      try {
        const m = mount({ html: '<script src="a.js"></script>', context: ctxOf([entry('specs', 'a.js')]), memory: held() });
        await waitFor(() => expect(m.frame()).not.toBeNull());
        fireEvent.click(button(MOCKUP_TEXT.runScripts));
        expect(await screen.findByText(/^Not rendered: with its scripts and files written in/)).toBeInTheDocument();
        expect(m.frame()).toBeNull();
        expect(barText()).toBe(false);
      } finally {
        vi.mocked(buildMockupSrcdoc).mockImplementation(real.buildMockupSrcdoc);
      }
    });

    it('absent under the navigated-away note, and after Stop scripts', async () => {
      const m = mount({ html: SCRIPTED, memory: held() });
      await runScripts(m);
      await flush();
      fireEvent.load(m.frame()!);
      expect(m.frame()).toBeNull();
      expect(screen.getByText(MOCKUP_TEXT.navigatedAway)).toBeInTheDocument();
      expect(barText()).toBe(false);
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(barText()).toBe(false);
      cleanup();
      const n = mount({ html: SCRIPTED, memory: held() });
      await runScripts(n);
      expect(barText()).toBe(true);
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(n.frame()!.getAttribute('sandbox')).toBe('');
      expect(barText()).toBe(false);
    });
  });

  describe('the port\'s state line', () => {
    async function keepOpen(read: MemoryCall = heldCall()) {
      const mem = memoryApi({ read: () => read });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      return { m, mem, rec: opened()[0]! };
    }

    it('too fast: a refused too-fast shows §4.2\'s sentence under the page, with no button', async () => {
      const { rec } = await keepOpen();
      emit(rec, { kind: 'refused', why: 'too-fast' });
      expect(screen.getByText(refusedSentence('too-fast'))).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: MOCKUP_TEXT.reload })).toBeNull();
    });

    it('every refusal says its sentence, and the two that Reload fixes carry Reload', async () => {
      const { rec } = await keepOpen();
      for (const why of ['value-too-large', 'page-full', 'project-full', 'box-full', 'looks-secret', 'not-kept-here', 'not-accepted'] as const) {
        emit(rec, { kind: 'refused', why });
        expect(screen.getByText(refusedSentence(why))).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: MOCKUP_TEXT.reload })).toBeNull();
      }
      // `no-memory-here` is the opening's own §5.3 sentence, by the target's kind (F4): a default view's is the changed default.
      emit(rec, { kind: 'refused', why: 'no-memory-here' });
      expect(screen.getByText(noMemorySentence('default-changed', VIEW))).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('folder-gone', VIEW))).toBeNull();
      for (const why of ['changed-elsewhere', 'cleared-elsewhere'] as const) {
        emit(rec, { kind: 'refused', why });
        expect(screen.getByText(refusedSentence(why))).toBeInTheDocument();
        expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      }
    });

    it('waiting, dropped and saved: the waiting sentence, the dropped sentence, and nothing for a save', async () => {
      const { rec } = await keepOpen();
      emit(rec, { kind: 'waiting', reason: 'expired' });
      expect(screen.getByText(waitingSentence('expired'))).toBeInTheDocument();
      emit(rec, { kind: 'closed-after-drops' });
      expect(screen.getByText(DROPPED_MESSAGES)).toBeInTheDocument();
      expect(screen.queryByText(waitingSentence('expired'))).toBeNull();
      emit(rec, { kind: 'refused', why: 'too-fast' });
      emit(rec, { kind: 'saved' });
      expect(screen.queryByText(refusedSentence('too-fast'))).toBeNull();
    });

    it('Reload after a change elsewhere reads the memory again and remounts with a new port', async () => {
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall() : heldCall({ revision: 9, values: [{ key: 'tick', value: '2', rev: 9 }] })) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const first = await runScripts(m);
      emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(2);
      expect(m.frame()).not.toBe(first);
      expect(opened()[0]!.closed).toBe(true);
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 9, values: [['tick', '2', 9]] });
      expect(opened()[1]!.opening.seed.nonce).not.toBe(opened()[0]!.opening.seed.nonce);
      expect(screen.queryByText(refusedSentence('changed-elsewhere'))).toBeNull();
    });

    it('unsaved on leave: the line outlives the frame after Stop scripts, until the next Run scripts', async () => {
      const { m, rec } = await keepOpen();
      rec.unsaved = true;
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      expect(screen.getByText(UNSAVED_ON_LEAVE)).toBeInTheDocument();
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      expect(screen.queryByText(UNSAVED_ON_LEAVE)).toBeNull();
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      expect(screen.queryByText(UNSAVED_ON_LEAVE)).toBeNull();
    });
  });

  it('a saved event reads the page again for line 1 only: the count moves, the frame and its opening stay, and one read is in flight at most', async () => {
    const gate = pendingRead();
    const mem = memoryApi({
      read: (n) => {
        if (n === 1) return heldCall();
        if (n === 2) return gate.promise;
        return heldCall({ values: [{ key: 'a', value: '1', rev: 2 }, { key: 'b', value: '2', rev: 4 }, { key: 'c', value: '3', rev: 5 }], revision: 5 });
      },
    });
    const m = mount({ html: SCRIPTED, memory: mem.api });
    const frame = await runScripts(m);
    expect(screen.getByText(memoryBarLine1(1, 5))).toBeInTheDocument();
    emit(opened()[0]!, { kind: 'saved' });
    await waitFor(() => expect(mem.reads).toHaveLength(2));
    emit(opened()[0]!, { kind: 'saved' });
    emit(opened()[0]!, { kind: 'saved' });
    await flush();
    expect(mem.reads).toHaveLength(2);
    gate.release(heldCall({ values: [{ key: 'a', value: '1', rev: 2 }, { key: 'b', value: '2', rev: 4 }], revision: 4 }));
    await waitFor(() => expect(mem.reads).toHaveLength(3));
    await waitFor(() => expect(screen.getByText(memoryBarLine1(3, 6))).toBeInTheDocument());
    expect(m.frame()).toBe(frame);
    expect(opened()).toHaveLength(1);
  });

  describe('Clear', () => {
    it('the sheet\'s words, the clear posted as the read\'s handle, then the page reloads empty', async () => {
      const two = heldCall({ values: [{ key: 'a', value: '1', rev: 2 }, { key: 'b', value: '2', rev: 3 }], handle: 'h-7' });
      const mem = memoryApi({ read: (n) => (n === 1 ? two : NO_ROW) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const first = await runScripts(m);
      fireEvent.click(button(clearSheet(2).confirm));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(clearSheet(2).text)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Keep' })).toBeInTheDocument();
      expect(mem.clears).toHaveLength(0);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-7'] }]));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(2);
      expect(m.frame()).not.toBe(first);
      expect(opened()[0]!.closed).toBe(true);
      expect(opened()[1]!.opening.seed).toMatchObject({ epoch: 0, revision: 0, values: [] });
      expect(screen.queryByText(/^This page remembers /)).toBeNull();
    });

    it('Keep closes the sheet and posts nothing', async () => {
      const mem = memoryApi({ read: () => heldCall() });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      fireEvent.click(button('Clear'));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Keep' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(mem.clears).toHaveLength(0);
      expect(opened()).toHaveLength(1);
    });

    it('a page whose read answered no-row offers Clear only once a save has landed, and reads the page again for its handle before posting', async () => {
      const mem = memoryApi({
        read: (n) => (n === 1 ? NO_ROW : n <= 3 ? heldCall({ handle: 'h-9' }) : NO_ROW),
      });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
      emit(opened()[0]!, { kind: 'saved' });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument());
      expect(mem.reads).toHaveLength(2);
      fireEvent.click(button('Clear'));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-9'] }]));
      // One read for the handle before the post, one after it.
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(4);
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 0, values: [] });
      expect(m.frame()).not.toBeNull();
    });

    it('a none opening whose action is Clear (a changed default): its sentence and Clear, and a clear makes the page keep again', async () => {
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall({ defaultRef: 'refs/remotes/origin/other' }) : NO_ROW) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(screen.getByText(noMemorySentence('default-changed', VIEW))).toBeInTheDocument();
      fireEvent.click(button('Clear'));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(clearSheet(1).text)).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-1'] }]));
      await waitFor(() => expect(opened()).toHaveLength(1));
      expect(screen.queryByText(noMemorySentence('default-changed', VIEW))).toBeNull();
      expect(m.frame()!.getAttribute('srcdoc')).toContain(memoryHelperScript(opened()[0]!.opening));
    });

    it('an earlier branch of this name: the anchor is read through the loaders, not-contained gives its sentence and Clear', async () => {
      const answer: DocsFileAnswer = { s: 'ok', value: { ...fileResponse('x'), show: { ...fileResponse('x').show, onRef: 'not-contained' } } };
      const f = fakeLoaders({ file: answer });
      const mem = memoryApi({ read: () => heldCall({ anchor: COMMIT_B }) });
      const m = mount({ html: SCRIPTED, memory: mem.api, page: DRAFT_PAGE, context: viaCtx('origin'), loaders: f.loaders });
      await runScripts(m);
      expect(f.file).toHaveBeenCalledWith('demo', { kind: 'committed', commit: COMMIT_B, servedRef: SERVED, section: 'specs', path: 'm.html' });
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(screen.getByText(noMemorySentence('earlier-branch', VIEW))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
    });

    it('an anchor read that fails is unmeasured, never kept', async () => {
      const f = fakeLoaders();
      f.file.mockRejectedValue(new Error('down'));
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => heldCall({ anchor: COMMIT_B }) }).api, page: DRAFT_PAGE, context: viaCtx('origin'), loaders: f.loaders });
      await runScripts(m);
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(screen.getByText(noMemorySentence('unmeasured', VIEW))).toBeInTheDocument();
    });
  });

  it('a seed that takes the page over the cap: the builder\'s too-large is shown as the page-cap sentence, with Stop scripts still offered', async () => {
    const real = await vi.importActual<typeof import('../src/docs/mockup/load')>('../src/docs/mockup/load');
    vi.mocked(buildMockupSrcdoc).mockImplementation((d, assets, extra, scripted, memory) => {
      const built = real.buildMockupSrcdoc(d, assets, extra, scripted);
      if (!scripted || memory === undefined || !built.ok) return built;
      return { ok: false, why: 'too-large', chars: MOCKUP_MAX_SRCDOC_CHARS + 1, cap: MOCKUP_MAX_SRCDOC_CHARS, plan: built.plan };
    });
    try {
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => heldCall() }).api });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      const note = fillSentence(MOCKUP_TEXT.overPageCap, { chars: MOCKUP_MAX_SRCDOC_CHARS.toLocaleString('en-US') });
      expect(await screen.findByText(note)).toBeInTheDocument();
      expect(m.frame()).toBeNull();
      expect(screen.queryByText(MOCKUP_TEXT.tooLarge)).toBeNull();
      expect(screen.queryByText(MEMORY_BAR_LINE2)).toBeNull();
      expect(opened()).toHaveLength(0);
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
    } finally {
      vi.mocked(buildMockupSrcdoc).mockImplementation(real.buildMockupSrcdoc);
    }
  });

  // Task M2b.4 (design §5.5, §6.3 "Back to the page"): the console's window regaining focus asks the store for the page's revision
  // and epoch, and a move that is not this opening's own batch shows the sentence with Reload. Nothing is pushed into the frame.
  describe('focus check (M2b.4)', () => {
    const focusWindow = async (): Promise<void> => {
      act(() => { window.dispatchEvent(new Event('focus')); });
      await flush();
    };
    const revisionOf = (revision: number, epoch = 1): MemoryCall => ({ status: 200, body: { ok: true, revision, epoch } });
    const changedLine = (): HTMLElement | null => screen.queryByText(CHANGED_ELSEWHERE_LINE);
    /** A keep opening whose seed is the held read's revision 3, epoch 1, with the revision door as `answers.revision` says. */
    async function keepWith(answers: Parameters<typeof memoryApi>[0] = {}, setup: Partial<Setup> = {}) {
      const mem = memoryApi({ read: () => heldCall(), ...answers });
      const m = mount({ html: SCRIPTED, memory: mem.api, ...setup });
      const frame = await runScripts(m);
      return { m, mem, frame, rec: opened()[0]!, srcdoc: frame.getAttribute('srcdoc') };
    }

    it('a revision moved by another hand shows the sentence with Reload, and nothing is pushed into the frame', async () => {
      const { m, mem, frame, srcdoc } = await keepWith({ revision: () => revisionOf(4) });
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(mem.revisions).toEqual([{ kind: 'project', project: 'demo', view: ':default', section: 'specs', path: 'm.html' }]);
      expect(changedLine()).toBeInTheDocument();
      expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      expect(m.frame()).toBe(frame);
      expect(frame.getAttribute('srcdoc')).toBe(srcdoc);
      expect(opened()).toHaveLength(1);
      expect(mem.reads).toHaveLength(1);
    });

    it('the same revision and epoch show nothing', async () => {
      const { mem } = await keepWith();
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(changedLine()).toBeNull();
    });

    it('an epoch moved shows it, though the revision is the same', async () => {
      await keepWith({ revision: () => revisionOf(3, 2) });
      await focusWindow();
      expect(changedLine()).toBeInTheDocument();
    });

    it('a revision moved by this opening\'s own batch does not: an answer whose prev is the known revision, then a focus answering the new one', async () => {
      const { mem, rec } = await keepWith({ revision: () => revisionOf(4) });
      emitAnswered(rec, { prev: 3, revision: 4 });
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(changedLine()).toBeNull();
    });

    it('known follows each own batch: a second answer chained on the first shows nothing, and the focus then sees the last revision as known', async () => {
      const { rec } = await keepWith({ revision: () => revisionOf(6) });
      emitAnswered(rec, { prev: 3, revision: 4 });
      emitAnswered(rec, { prev: 4, revision: 6 });
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(changedLine()).toBeNull();
    });

    it('an answer whose prev is not the known revision shows it at once, with no focus', async () => {
      const { mem, rec } = await keepWith();
      emitAnswered(rec, { prev: 5, revision: 6 });
      expect(changedLine()).toBeInTheDocument();
      expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      expect(mem.revisions).toHaveLength(0);
    });

    it('a read that could not be checked shows nothing, and does not hide a line already shown', async () => {
      const answers: MemoryCall[] = [
        { status: 503, body: null }, { status: null, body: null }, { status: 200, body: { ok: true } }, { status: 401, body: { error: 'unauthenticated' } },
      ];
      const { mem, rec } = await keepWith({ revision: (n) => answers[n - 1] ?? revisionOf(3) });
      for (let i = 0; i < 4; i += 1) {
        await focusWindow();
        expect(changedLine()).toBeNull();
      }
      expect(mem.revisions).toHaveLength(4);
      emitAnswered(rec, { prev: 9, revision: 10 });
      expect(changedLine()).toBeInTheDocument();
      // An unchecked and a same answer after the line is shown leave it.
      await focusWindow();
      expect(mem.revisions).toHaveLength(5);
      expect(changedLine()).toBeInTheDocument();
    });

    it('a read that rejects shows nothing and lets the next focus ask again', async () => {
      const mem = memoryApi({ read: () => heldCall() });
      let calls = 0;
      const api: MockupMemoryApi = {
        ...mem.api,
        readPageMemoryRevision: () => {
          calls += 1;
          return calls === 1 ? Promise.reject(new Error('down')) : Promise.resolve(revisionOf(4));
        },
      };
      const m = mount({ html: SCRIPTED, memory: api });
      await runScripts(m);
      await focusWindow();
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(calls).toBe(2);
      expect(changedLine()).toBeInTheDocument();
    });

    it('a page whose read found no row starts known at revision 0, epoch 0', async () => {
      const { mem } = await keepWith({ read: () => NO_ROW, revision: (n) => (n === 1 ? revisionOf(0, 0) : revisionOf(1, 0)) });
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(changedLine()).toBeInTheDocument();
    });

    it('at most one revision read is in flight: a second focus while one is out asks nothing', async () => {
      const gate = pendingRead();
      const { mem } = await keepWith({ revision: () => gate.promise });
      await focusWindow();
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      gate.release(revisionOf(4));
      await flush();
      expect(changedLine()).toBeInTheDocument();
      await focusWindow();
      expect(mem.revisions).toHaveLength(2);
    });

    it('the race guard: an answer of the console\'s own batch that came while the focus read was out makes that read\'s answer stale, and it is ignored', async () => {
      const gate = pendingRead();
      const { mem, rec } = await keepWith({ revision: () => gate.promise });
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      // The batch moved the revision to 4 while the read (which the server answered before it) is still out; the read says 3.
      emitAnswered(rec, { prev: 3, revision: 4 });
      gate.release(revisionOf(3));
      await flush();
      expect(changedLine()).toBeNull();
      // The next focus, with nothing in between, is read as it answers: 3 is not the known 4.
      await focusWindow();
      expect(mem.revisions).toHaveLength(2);
      expect(changedLine()).toBeInTheDocument();
    });

    it('a focus read still out when Reload is tapped is dropped, and the new opening is checked against its own seed', async () => {
      const gate = pendingRead();
      const mem = memoryApi({
        read: (n) => (n === 1 ? heldCall() : heldCall({ revision: 9 })),
        revision: (n) => (n === 1 ? gate.promise : revisionOf(9)),
      });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      await focusWindow();
      emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
      gate.release(revisionOf(4));
      await flush();
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(mem.revisions).toHaveLength(2);
      expect(changedLine()).toBeNull();
    });

    it('the saved event re-reads line 1 and leaves known alone: only the console\'s own answers and the seed move it', async () => {
      const mem = memoryApi({
        read: (n) => (n === 1 ? heldCall() : heldCall({ revision: 5 })),
        revision: () => revisionOf(5),
      });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'saved' });
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await flush();
      await focusWindow();
      expect(changedLine()).toBeInTheDocument();
    });

    it('the line comes after the port\'s state line, on its own line', async () => {
      const { rec } = await keepWith({ revision: () => revisionOf(4) });
      emit(rec, { kind: 'refused', why: 'too-fast' });
      await focusWindow();
      const state = screen.getByText(refusedSentence('too-fast'));
      const line = changedLine()!;
      expect(state.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(line.parentElement).not.toBe(state.parentElement);
    });

    it('a refusal that carries Reload stands in its place: one Reload, and no changed line beside it', async () => {
      const { rec } = await keepWith({ revision: () => revisionOf(4) });
      emit(rec, { kind: 'refused', why: 'changed-elsewhere' });
      await focusWindow();
      expect(screen.getByText(refusedSentence('changed-elsewhere'))).toBeInTheDocument();
      expect(changedLine()).toBeNull();
      expect(screen.getAllByRole('button', { name: MOCKUP_TEXT.reload })).toHaveLength(1);
      // When the state line moves on to one without Reload, the sentence the focus check found is shown again.
      emit(rec, { kind: 'refused', why: 'too-fast' });
      expect(changedLine()).toBeInTheDocument();
    });

    it('Reload clears it, reads the memory again and remounts with a new port whose seed is the new known', async () => {
      const mem = memoryApi({
        read: (n) => (n === 1 ? heldCall() : heldCall({ revision: 4 })),
        revision: () => revisionOf(4),
      });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const first = await runScripts(m);
      await focusWindow();
      expect(changedLine()).toBeInTheDocument();
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(2);
      expect(m.frame()).not.toBe(first);
      expect(changedLine()).toBeNull();
      // The new opening was seeded at 4: the same revision is no move.
      await focusWindow();
      expect(changedLine()).toBeNull();
    });

    it('no focus read for scripts that are not running, and none once Stop scripts is tapped', async () => {
      const mem = memoryApi({ read: () => heldCall(), revision: () => revisionOf(4) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      await focusWindow();
      expect(mem.revisions).toHaveLength(0);
      await runScripts(m);
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(changedLine()).toBeInTheDocument();
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(changedLine()).toBeNull();
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(changedLine()).toBeNull();
    });

    it('no focus read once the page has navigated away from the frame, and none after the view is gone', async () => {
      const { m, mem } = await keepWith({ revision: () => revisionOf(4) });
      await flush();
      fireEvent.load(m.frame()!);
      expect(m.frame()).toBeNull();
      await focusWindow();
      expect(mem.revisions).toHaveLength(0);
      m.unmount();
      await focusWindow();
      expect(mem.revisions).toHaveLength(0);
    });

    it('no focus read for an earlier version (read-only) or a page that keeps nothing (none)', async () => {
      const early = memoryApi({ read: () => heldCall(), revision: () => revisionOf(4) });
      const a = mount({ html: SCRIPTED, memory: early.api, page: { ...PAGE, at: COMMIT_B }, onRef: 'contains' });
      await runScripts(a);
      expect(lastOpening()?.mode).toBe('read-only');
      await focusWindow();
      expect(early.revisions).toHaveLength(0);
      expect(changedLine()).toBeNull();
      cleanup();
      const none = memoryApi({ read: () => FAILED, revision: () => revisionOf(4) });
      const b = mount({ html: SCRIPTED, memory: none.api });
      await runScripts(b);
      expect(lastOpening()).toEqual({ mode: 'none' });
      await focusWindow();
      expect(none.revisions).toHaveLength(0);
      expect(changedLine()).toBeNull();
    });
  });

  describe('clear elsewhere (M2b.4)', () => {
    it('a save answered cleared-elsewhere shows the refusal sentence with Reload and no changed line; the frame is unchanged until Reload, after which the memory is read again', async () => {
      const mem = memoryApi({
        read: (n) => (n === 1 ? heldCall() : NO_ROW),
        revision: () => ({ status: 200, body: { ok: true, revision: 0, epoch: 2 } }),
      });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const frame = await runScripts(m);
      const srcdoc = frame.getAttribute('srcdoc');
      emit(opened()[0]!, { kind: 'refused', why: 'cleared-elsewhere' });
      act(() => { window.dispatchEvent(new Event('focus')); });
      await flush();
      expect(screen.getByText(refusedSentence('cleared-elsewhere'))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      expect(screen.queryByText(CHANGED_ELSEWHERE_LINE)).toBeNull();
      // No value is pushed into the running frame: the element, its page and its port stand until Reload.
      expect(m.frame()).toBe(frame);
      expect(frame.getAttribute('srcdoc')).toBe(srcdoc);
      expect(opened()).toHaveLength(1);
      expect(mem.reads).toHaveLength(1);
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(2);
      expect(m.frame()).not.toBe(frame);
      expect(opened()[1]!.opening.seed).toMatchObject({ epoch: 0, revision: 0, values: [] });
      expect(screen.queryByText(refusedSentence('cleared-elsewhere'))).toBeNull();
    });
  });

  it('the nonce is 32 lowercase hex characters, drawn fresh for each opening', async () => {
    const mem = memoryApi({ read: () => NO_ROW });
    const m = mount({ html: SCRIPTED, memory: mem.api });
    await runScripts(m);
    emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
    fireEvent.click(button(MOCKUP_TEXT.reload));
    await waitFor(() => expect(opened()).toHaveLength(2));
    const [a, b] = opened().map((r) => r.opening.seed.nonce);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(b).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it('only a keep opening opens a port: the memory prop is never given for read-only or none (M2-M34)', async () => {
    const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => heldCall() }).api, page: { ...PAGE, at: COMMIT_B }, onRef: 'contains' });
    await runScripts(m);
    expect(lastOpening()?.mode).toBe('read-only');
    expect(opened()).toHaveLength(0);
  });

  // ===== Fix round 1 of review 5332 (run 5274): a read is bound to the page it was read for =====

  const COMMIT_ANCHOR = COMMIT_B;
  /** A context over a tree that resolved `ref` (merged over the default tree's), its page at `path`, and the pin the tree gives it. */
  function ctxRef(ref: Partial<DocsTreeOk['ref']>, path = 'm.html'): MockupContext {
    const base = treeOk({ entries: [entry('specs', path)], drafts: holder() });
    const tree: DocsTreeOk = { ...base, ref: { ...base.ref, ...ref } };
    return { project: 'demo', pin: { kind: 'committed', commit: COMMIT_A, servedRef: tree.ref.served, section: 'specs', path }, tree };
  }
  const branchPage = (name: string, path = 'm.html'): DocsPageLocation & { kind: 'path' } => ({ ...PAGE, path, ref: { kind: 'bare', name } });
  const focusNow = async (): Promise<void> => {
    act(() => { window.dispatchEvent(new Event('focus')); });
    await flush();
  };
  const SEED_OLD = [{ key: 'old', value: '1', rev: 2 }];
  const SEED_NEW = [{ key: 'new-a', value: '11', rev: 7 }, { key: 'new-b', value: '22', rev: 8 }];
  /** The new seed's size in bytes (the keys and values, UTF-8), for line 1. */
  const NEW_BYTES = 14;
  const contains: DocsFileAnswer = { s: 'ok', value: { ...fileResponse('x'), show: { ...fileResponse('x').show, onRef: 'contains' } } };
  const memoryLine = (): HTMLElement | null => screen.queryByText(/^This page remembers /);

  describe('a read answers only for the target it was read for (F1)', () => {
    interface Move {
      readonly name: string;
      readonly from: Partial<Setup>;
      readonly to: Partial<Setup>;
      /** What the second read is asked for: the target the page moved to. */
      readonly target: PageMemoryTarget;
      /** The anchor both rows hold (an anchored branch read), or null. */
      readonly anchor: string | null;
    }
    const MOVES: readonly Move[] = [
      {
        name: 'another page', from: {}, to: { page: { ...PAGE, path: 'n.html' }, context: ctxRef({}, 'n.html') }, anchor: null,
        target: { kind: 'project', project: 'demo', view: DEFAULT_VIEW, section: 'specs', path: 'n.html' },
      },
      {
        name: 'another ref',
        from: {},
        to: { page: branchPage('ws/board'), context: ctxRef({ name: 'ws/board', via: 'origin', served: 'refs/remotes/origin/ws/board' }) },
        anchor: null,
        target: { kind: 'project', project: 'demo', view: branchView('ws/board'), section: 'specs', path: 'm.html' },
      },
      {
        name: 'another context for the same target',
        from: { page: branchPage('main'), context: ctxRef({ via: 'origin' }) },
        to: { page: branchPage('main'), context: ctxRef({ via: 'local', served: 'refs/heads/main' }) },
        anchor: COMMIT_ANCHOR,
        target: { kind: 'project', project: 'demo', view: branchView('main'), section: 'specs', path: 'm.html' },
      },
    ];
    const oldRead = (move: Move): MemoryCall => heldCall({ values: SEED_OLD, revision: 3, anchor: move.anchor, handle: 'h-old' });
    function rig(move: Move, first?: Promise<MemoryCall>) {
      const f = fakeLoaders({ file: contains });
      const mem = memoryApi({
        read: (n) => (n === 1 ? (first ?? oldRead(move)) : heldCall({ values: SEED_NEW, revision: 8, anchor: move.anchor, handle: 'h-new' })),
        revision: () => ({ status: 200, body: { ok: true, revision: 8, epoch: 1 } }),
      });
      return { f, mem, setup: (over: Partial<Setup>): Setup => ({ html: SCRIPTED, memory: mem.api, loaders: f.loaders, ...over }) };
    }
    /** The new page's frame is seeded from the new read, line 1 is its count, a focus finds nothing moved and Clear posts its handle. */
    async function expectNewRead(m: ReturnType<typeof mount>, mem: ReturnType<typeof memoryApi>, move: Move): Promise<void> {
      await waitFor(() => expect(opened().at(-1)!.opening.seed.revision).toBe(8));
      const seed = opened().at(-1)!.opening.seed;
      expect(seed).toMatchObject({ epoch: 1, revision: 8, values: [['new-a', '11', 7], ['new-b', '22', 8]] });
      expect(m.frame()!.getAttribute('srcdoc')).toContain(memoryHelperScript(opened().at(-1)!.opening));
      expect(screen.getByText(memoryBarLine1(2, NEW_BYTES))).toBeInTheDocument();
      await focusNow();
      expect(mem.revisions).toEqual([move.target]);
      expect(screen.queryByText(CHANGED_ELSEWHERE_LINE)).toBeNull();
      fireEvent.click(button('Clear'));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-new'] }]));
    }

    it.each(MOVES)('$name, after the first read answered: a new read is made for the new target, and the new frame is seeded from it alone', async (move) => {
      const { mem, setup } = rig(move);
      const m = mount(setup(move.from));
      await runScripts(m);
      const oldNonce = opened()[0]!.opening.seed.nonce;
      expect(opened()[0]!.opening.seed.values).toEqual([['old', '1', 2]]);
      expect(mem.reads).toHaveLength(1);
      const built = vi.mocked(buildMockupSrcdoc).mock.calls.length;
      m.again(setup(move.to));
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      expect(mem.reads[1]).toEqual(move.target);
      await expectNewRead(m, mem, move);
      expect(opened()).toHaveLength(2);
      expect(opened()[0]!.closed).toBe(true);
      expect(m.frame()!.getAttribute('srcdoc')).not.toContain(oldNonce);
      // No scripted page was built for the new page from the old read's seed.
      for (const c of vi.mocked(buildMockupSrcdoc).mock.calls.slice(built).filter((c2) => c2[3] === true)) {
        expect(String(JSON.stringify(c[4]))).not.toContain(oldNonce);
        expect(String(JSON.stringify(c[4]))).not.toContain('"old"');
      }
      expect(mem.reads).toHaveLength(2);
    });

    it.each(MOVES)('$name, before the first read answers: the frame stays static, the old answer is dropped, and a new read is made for the new target', async (move) => {
      const gate = pendingRead();
      const { mem, setup } = rig(move, gate.promise);
      const m = mount(setup(move.from));
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(mem.reads).toHaveLength(1));
      m.again(setup(move.to));
      await flush();
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      gate.release(oldRead(move));
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      expect(mem.reads[1]).toEqual(move.target);
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      await expectNewRead(m, mem, move);
      expect(opened()).toHaveLength(1);
      for (const c of scriptedBuilds()) expect(String(JSON.stringify(c[4]))).not.toContain('"old"');
      expect(mem.reads).toHaveLength(2);
    });
  });

  describe('a re-list under another served ref name is measured again; one that only moves the commit is not (M2b review 2, carry 4)', () => {
    const MASTER = 'refs/remotes/origin/master';
    it('the default view, nothing kept yet, the page\'s bytes unchanged: the memory is read again and the new port keeps under the name now served', async () => {
      const mem = memoryApi();
      const m = mount({ html: SCRIPTED, memory: mem.api, context: ctxRef({}) });
      const first = await runScripts(m);
      expect(opened()[0]!.opening.place).toMatchObject({ kind: 'default', servedRef: SERVED });
      m.again({ html: SCRIPTED, memory: mem.api, context: ctxRef({ served: MASTER, name: 'master' }) });
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(opened()[0]!.closed).toBe(true);
      expect(opened()[1]!.opening.place).toMatchObject({ kind: 'default', servedRef: MASTER });
      expect(m.frame()).not.toBe(first);
    });

    it('a re-list that only moves the commit under the same name keeps the scripted element and its port, and reads nothing more', async () => {
      const mem = memoryApi();
      const m = mount({ html: SCRIPTED, memory: mem.api, context: ctxRef({}) });
      const first = await runScripts(m);
      const moved = ctxRef({ commit: COMMIT_B });
      m.again({ html: SCRIPTED, memory: mem.api, context: { ...moved, pin: { ...moved.pin, commit: COMMIT_B } as MockupContext['pin'] } });
      await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
      await flush();
      expect(m.frame()).toBe(first);
      expect(opened()).toHaveLength(1);
      expect(opened()[0]!.closed).toBe(false);
      expect(mem.reads).toHaveLength(1);
    });
  });

  describe('a read waits for the write the last port still has on its way (M2b review 2, carry 5)', () => {
    it('Reload: no read goes out until the old port\'s write is settled; the frame stays static meanwhile, then opens from the read', async () => {
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall() : heldCall({ revision: 4, values: [{ key: 'tick', value: '2', rev: 4 }] })) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      const write = pendingRead();
      opened()[0]!.settled = write.promise.then(() => undefined);
      emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await flush();
      expect(opened()[0]!.closed).toBe(true);
      expect(mem.reads).toHaveLength(1);
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      write.release({ status: 200, body: null });
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 4, values: [['tick', '2', 4]] });
    });

    it('a re-list whose build differs: the second read waits for the old port\'s write too', async () => {
      let n = 0;
      const reader: MockupAssetReader = {
        read: async () => {
          n += 1;
          return { kind: 'ok', bytes: n === 1 ? bytesOf(1, 2, 3) : bytesOf(4, 5, 6) };
        },
      };
      const mem = memoryApi({ read: () => heldCall() });
      const setup = (): Setup => ({ html: '<script>x()</script><img src="a.png">', context: ctxOf([entry('specs', 'a.png')]), reader, memory: mem.api });
      const m = mount(setup());
      await runScripts(m);
      const write = pendingRead();
      opened()[0]!.settled = write.promise.then(() => undefined);
      m.again(setup());
      await waitFor(() => expect(opened()[0]!.closed).toBe(true));
      await flush();
      expect(mem.reads).toHaveLength(1);
      write.release({ status: 200, body: null });
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await waitFor(() => expect(opened()).toHaveLength(2));
    });
  });

  it('the anchor read asks the loader for the pin of the page the target was read for, even when the page changed while the memory read was out', async () => {
    const gate = pendingRead();
    const f = fakeLoaders({ file: contains });
    const mem = memoryApi({ read: (n) => (n === 1 ? gate.promise : heldCall({ anchor: COMMIT_ANCHOR })) });
    const m = mount({ html: SCRIPTED, memory: mem.api, loaders: f.loaders, page: branchPage('main'), context: ctxRef({ via: 'origin' }) });
    await waitFor(() => expect(m.frame()).not.toBeNull());
    fireEvent.click(button(MOCKUP_TEXT.runScripts));
    await waitFor(() => expect(mem.reads).toHaveLength(1));
    m.again({ html: SCRIPTED, memory: mem.api, loaders: f.loaders, page: branchPage('main', 'n.html'), context: ctxRef({ via: 'origin' }, 'n.html') });
    gate.release(heldCall({ anchor: COMMIT_ANCHOR }));
    await waitFor(() => expect(f.file).toHaveBeenCalledTimes(2));
    expect(f.file.mock.calls.map((c) => c[1])).toEqual([
      { kind: 'committed', commit: COMMIT_ANCHOR, servedRef: SERVED, section: 'specs', path: 'm.html' },
      { kind: 'committed', commit: COMMIT_ANCHOR, servedRef: SERVED, section: 'specs', path: 'n.html' },
    ]);
    await waitFor(() => expect(opened()).toHaveLength(1));
    expect(mem.reads).toHaveLength(2);
    expect(mem.reads[1]).toEqual({ kind: 'project', project: 'demo', view: branchView('main'), section: 'specs', path: 'n.html' });
  });

  describe('a rebuilt frame opens only after a read of its own (F2)', () => {
    const HTML = '<script>x()</script><img src="a.png">';
    const a = (): DocsEntry[] => [entry('specs', 'a.png')];
    const SECOND = { values: [{ key: 'second', value: '22', rev: 9 }], revision: 9 };

    it('a movement re-list that drops the frame and brings a new context: a second read is made, the frame is static until it answers, and is seeded from it', async () => {
      let n = 0;
      const reader: MockupAssetReader = {
        read: async () => {
          n += 1;
          return n === 2 ? { kind: 'failed', failure: 'draft-changed' } : { kind: 'ok', bytes: bytesOf(1, 2, 3) };
        },
      };
      const gate = pendingRead();
      const mem = memoryApi({ read: (k) => (k === 1 ? heldCall({ values: SEED_OLD }) : gate.promise) });
      const relist = vi.fn<() => void>();
      const setup = (): Setup => ({ html: HTML, context: ctxOf(a()), reader, memory: mem.api, relist });
      const m = mount(setup());
      await runScripts(m);
      const firstNonce = opened()[0]!.opening.seed.nonce;
      m.again(setup());
      await waitFor(() => expect(relist).toHaveBeenCalledTimes(1));
      expect(m.frame()).toBeNull();
      expect(mem.reads).toHaveLength(1);
      m.again(setup());
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await flush();
      // The read is out: the page is shown static, and no second port opened over the first read's seed.
      expect(m.frame()).not.toBeNull();
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      expect(m.frame()!.getAttribute('srcdoc')).not.toContain(firstNonce);
      expect(opened()).toHaveLength(1);
      gate.release(heldCall(SECOND));
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      expect(opened()).toHaveLength(2);
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 9, values: [['second', '22', 9]] });
      expect(opened()[1]!.opening.seed.nonce).not.toBe(firstNonce);
      expect(m.frame()!.getAttribute('srcdoc')).toContain(memoryHelperScript(opened()[1]!.opening));
      expect(m.frame()!.getAttribute('srcdoc')).not.toContain(firstNonce);
      expect(mem.reads).toHaveLength(2);
    });

    it('a re-list whose build differs: a second read is made, the frame is static until it answers, and is seeded from it', async () => {
      let n = 0;
      const reader: MockupAssetReader = {
        read: async () => {
          n += 1;
          return { kind: 'ok', bytes: n === 1 ? bytesOf(1, 2, 3) : bytesOf(4, 5, 6) };
        },
      };
      const gate = pendingRead();
      const mem = memoryApi({ read: (k) => (k === 1 ? heldCall({ values: SEED_OLD }) : gate.promise) });
      const setup = (): Setup => ({ html: HTML, context: ctxOf(a()), reader, memory: mem.api });
      const m = mount(setup());
      await runScripts(m);
      const first = m.frame()!;
      const firstNonce = opened()[0]!.opening.seed.nonce;
      m.again(setup());
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await flush();
      expect(n).toBe(2);
      expect(m.frame()).not.toBe(first);
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      expect(m.frame()!.getAttribute('srcdoc')).not.toContain(firstNonce);
      expect(opened()).toHaveLength(1);
      gate.release(heldCall(SECOND));
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      expect(opened()).toHaveLength(2);
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 9, values: [['second', '22', 9]] });
      expect(m.frame()!.getAttribute('srcdoc')).toContain(memoryHelperScript(opened()[1]!.opening));
      expect(m.frame()!.getAttribute('srcdoc')).not.toContain(firstNonce);
      expect(mem.reads).toHaveLength(2);
    });

    it('a re-list whose build is byte-identical keeps the scripted element, its port and its seed, and reads nothing more', async () => {
      const mem = memoryApi({ read: () => heldCall() });
      const setup = (): Setup => ({ html: HTML, context: ctxOf(a()), reader: fakeReader().reader, memory: mem.api });
      const m = mount(setup());
      const first = await runScripts(m);
      const srcdoc = first.getAttribute('srcdoc');
      m.again(setup());
      await waitFor(() => expect(vi.mocked(startMockupLoad)).toHaveBeenCalledTimes(2));
      await flush();
      expect(m.frame()).toBe(first);
      expect(first.getAttribute('srcdoc')).toBe(srcdoc);
      expect(opened()).toHaveLength(1);
      expect(opened()[0]!.closed).toBe(false);
      expect(mem.reads).toHaveLength(1);
    });
  });

  describe('the anchor read\'s answer (F3)', () => {
    const anchored = (file: DocsFileAnswer) => {
      const f = fakeLoaders({ file });
      return mount({
        html: SCRIPTED, memory: memoryApi({ read: () => heldCall({ anchor: COMMIT_ANCHOR }) }).api, page: DRAFT_PAGE, context: viaCtx('origin'),
        loaders: f.loaders,
      });
    };

    it('a pruned anchor (the loader\'s unknown-commit) shows the earlier-branch sentence with Clear, never Reload', async () => {
      await runScripts(anchored(failedAnswer('unknown-commit')));
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(screen.getByText(noMemorySentence('earlier-branch', VIEW))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: MOCKUP_TEXT.reload })).toBeNull();
    });

    it.each([
      ['a client slot (unreachable)', (): DocsFileAnswer => ({ s: 'unreachable' })],
      ['another failure word', (): DocsFileAnswer => failedAnswer('absent-path')],
    ])('%s is could-not-be-checked, with Reload', async (_n, file) => {
      await runScripts(anchored(file()));
      expect(lastOpening()).toEqual({ mode: 'none' });
      expect(screen.getByText(noMemorySentence('unmeasured', VIEW))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: MOCKUP_TEXT.reload })).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('earlier-branch', VIEW))).toBeNull();
    });
  });

  describe('a port refused no-memory-here takes its sentence from the target\'s kind (F4)', () => {
    it('a default view: the default branch changed, with Clear; never the folder sentence', async () => {
      const m = mount({ html: SCRIPTED, memory: memoryApi({ read: () => NO_ROW }).api });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'refused', why: 'no-memory-here' });
      expect(screen.getByText(noMemorySentence('default-changed', VIEW))).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('folder-gone', VIEW))).toBeNull();
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: MOCKUP_TEXT.reload })).toBeNull();
      fireEvent.click(button('Clear'));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('a branch view: could not be checked, with Reload, which reads the memory again; never the folder sentence', async () => {
      const mem = memoryApi({ read: () => NO_ROW });
      const m = mount({ html: SCRIPTED, memory: mem.api, page: DRAFT_PAGE, context: viaCtx('origin') });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'refused', why: 'no-memory-here' });
      expect(screen.getByText(noMemorySentence('unmeasured', VIEW))).toBeInTheDocument();
      expect(screen.queryByText(noMemorySentence('folder-gone', VIEW))).toBeNull();
      expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(mem.reads).toHaveLength(2);
      expect(screen.queryByText(noMemorySentence('unmeasured', VIEW))).toBeNull();
    });

    // N1 of review 5350 (M2b fix round 2): the arm of `stateCarriesReload` for a port's `no-memory-here`. A branch view's sentence
    // carries Reload, so a revision moved elsewhere does not add the changed line and a second Reload beside it (mutant M16, the
    // arm taken out, shows both); a default view's carries Clear, so the changed line, with its Reload, still stands.
    const movedRevision: MemoryCall = { status: 200, body: { ok: true, revision: 4, epoch: 1 } };
    const focusWindow = async (): Promise<void> => {
      act(() => { window.dispatchEvent(new Event('focus')); });
      await flush();
    };
    it('a branch view refused no-memory-here, then a revision moved elsewhere: one sentence and one Reload, never the changed line', async () => {
      const mem = memoryApi({ read: () => heldCall(), revision: () => movedRevision });
      const m = mount({ html: SCRIPTED, memory: mem.api, page: DRAFT_PAGE, context: viaCtx('origin') });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'refused', why: 'no-memory-here' });
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(screen.getByText(noMemorySentence('unmeasured', VIEW))).toBeInTheDocument();
      expect(screen.queryByText(CHANGED_ELSEWHERE_LINE)).toBeNull();
      expect(screen.getAllByRole('button', { name: MOCKUP_TEXT.reload })).toHaveLength(1);
    });

    it('a default view refused no-memory-here, then a revision moved elsewhere: its sentence, and the changed line with its Reload', async () => {
      const mem = memoryApi({ read: () => heldCall(), revision: () => movedRevision });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'refused', why: 'no-memory-here' });
      await focusWindow();
      expect(mem.revisions).toHaveLength(1);
      expect(screen.getByText(noMemorySentence('default-changed', VIEW))).toBeInTheDocument();
      expect(screen.getByText(CHANGED_ELSEWHERE_LINE)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: MOCKUP_TEXT.reload })).toHaveLength(1);
    });
  });

  describe('stale answers (F8)', () => {
    it('Run, Stop, Run with the second read held out: the frame stays static until the second read answers, and is then seeded from the second', async () => {
      const gate = pendingRead();
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall({ values: SEED_OLD }) : gate.promise) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await flush();
      expect(m.frame()!.getAttribute('sandbox')).toBe('');
      expect(opened()).toHaveLength(1);
      expect(screen.queryByText(MEMORY_BAR_LINE2)).toBeNull();
      expect(memoryLine()).toBeNull();
      gate.release(heldCall({ values: SEED_NEW, revision: 8 }));
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      expect(opened()).toHaveLength(2);
      expect(opened()[1]!.opening.seed).toMatchObject({ revision: 8, values: [['new-a', '11', 7], ['new-b', '22', 8]] });
      expect(screen.getByText(memoryBarLine1(2, NEW_BYTES))).toBeInTheDocument();
    });

    it('Run, Stop, Run with the FIRST read still out: its late answer never draws a frame nor moves line 1', async () => {
      const gate = pendingRead();
      const mem = memoryApi({ read: (n) => (n === 1 ? gate.promise : heldCall({ values: SEED_NEW, revision: 8 })) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await waitFor(() => expect(m.frame()).not.toBeNull());
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(mem.reads).toHaveLength(1));
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      const frame = m.frame()!;
      expect(mem.reads).toHaveLength(2);
      expect(screen.getByText(memoryBarLine1(2, NEW_BYTES))).toBeInTheDocument();
      gate.release(heldCall({ values: SEED_OLD, revision: 3, handle: 'h-late' }));
      await flush();
      expect(m.frame()).toBe(frame);
      expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
      expect(opened()).toHaveLength(1);
      expect(opened()[0]!.opening.seed).toMatchObject({ revision: 8 });
      expect(screen.getByText(memoryBarLine1(2, NEW_BYTES))).toBeInTheDocument();
      expect(mem.reads).toHaveLength(2);
    });

    it('Clear while a re-read after a save is out: the held re-read answering after the clear never puts line 1 back', async () => {
      const gate = pendingRead();
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall({ handle: 'h-1' }) : n === 2 ? gate.promise : NO_ROW) });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      await runScripts(m);
      emit(opened()[0]!, { kind: 'saved' });
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      fireEvent.click(button('Clear'));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-1'] }]));
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(memoryLine()).toBeNull();
      gate.release(heldCall({ values: SEED_NEW, revision: 8, handle: 'h-late' }));
      await flush();
      expect(memoryLine()).toBeNull();
      expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
      expect(opened()).toHaveLength(2);
    });
  });

  describe('the bar\'s Clear reads the door\'s answer (F11)', () => {
    async function clearWith(clear: () => MemoryCall | Promise<MemoryCall>, read?: (n: number) => MemoryCall) {
      const mem = memoryApi({ read: read ?? (() => heldCall({ handle: 'h-1' })), clear });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const frame = await runScripts(m);
      return { m, mem, frame };
    }
    const confirm = async (): Promise<void> => {
      fireEvent.click(button('Clear'));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
    };
    const untouched = (m: ReturnType<typeof mount>, mem: ReturnType<typeof memoryApi>, frame: HTMLIFrameElement, reads: number): void => {
      expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument();
      expect(mem.reads).toHaveLength(reads);
      expect(opened()).toHaveLength(1);
      expect(m.frame()).toBe(frame);
    };

    it.each([
      ['refused (403)', (): MemoryCall => ({ status: 403, body: { error: 'forbidden' } })],
      ['not ok (ok: false)', (): MemoryCall => ({ status: 200, body: { ok: false } })],
      ['rejected', (): Promise<MemoryCall> => Promise.reject(new Error('down'))],
    ])('a clear that is %s shows the sentence and makes no new read and no new frame', async (_n, clear) => {
      const { m, mem, frame } = await clearWith(clear);
      await confirm();
      await waitFor(() => expect(mem.clears).toHaveLength(1));
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      await flush();
      untouched(m, mem, frame, 1);
    });

    it('a clear that could not be posted (no handle could be named) shows the sentence too, with nothing posted', async () => {
      const { m, mem, frame } = await clearWith(() => ({ status: 200, body: { ok: true } }), (n) => (n === 1 ? NO_ROW : n === 2 ? heldCall({ handle: 'h-9' }) : NO_ROW));
      emit(opened()[0]!, { kind: 'saved' });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument());
      await confirm();
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      await flush();
      expect(mem.clears).toHaveLength(0);
      untouched(m, mem, frame, 3);
    });

    it('the sentence goes away on Stop, and does not come back with the next Run', async () => {
      const { m } = await clearWith(() => ({ status: 403, body: null }));
      await confirm();
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts'));
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });

    it('the sentence goes away on Reload, and does not come back with the frame Reload opens (M2b review 2, carry 1)', async () => {
      const { m } = await clearWith(() => ({ status: 403, body: null }));
      await confirm();
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      // A refusal that carries Reload: its button is the view's own Reload, which reads the memory again and remounts.
      emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
      fireEvent.click(button(MOCKUP_TEXT.reload));
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(m.frame()!.getAttribute('sandbox')).toBe('allow-scripts');
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });

    it('a clear that is refused and then done: the note shows, then the next Clear removes it and reloads the page empty', async () => {
      const answers: MemoryCall[] = [{ status: 403, body: null }, { status: 200, body: { ok: true } }];
      let calls = 0;
      const mem = memoryApi({ read: (n) => (n === 1 ? heldCall({ handle: 'h-1' }) : NO_ROW), clear: () => answers[calls++]! });
      const m = mount({ html: SCRIPTED, memory: mem.api });
      const first = await runScripts(m);
      await confirm();
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      expect(m.frame()).toBe(first);
      await confirm();
      await waitFor(() => expect(opened()).toHaveLength(2));
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
      expect(m.frame()).not.toBe(first);
      expect(mem.clears).toHaveLength(2);
    });
  });

  describe('the Clear sheet answers for the read it was opened on (M2b review 2, carry 3)', () => {
    const OTHER = { page: { ...PAGE, path: 'n.html' }, context: ctxRef({}, 'n.html') };
    /** A keep opening over a held row of 2 (handle `h-old`); the second read, for the other page, is `second`. */
    function rig(second: Promise<MemoryCall> | MemoryCall, clear?: () => MemoryCall | Promise<MemoryCall>) {
      const two = heldCall({ values: [{ key: 'a', value: '1', rev: 2 }, { key: 'b', value: '2', rev: 3 }], handle: 'h-old' });
      const mem = memoryApi({ read: (n) => (n === 1 ? two : second), clear });
      const setup = (over: Partial<Setup> = {}): Setup => ({ html: SCRIPTED, memory: mem.api, ...over });
      return { mem, setup };
    }

    it('a move while the sheet is open closes it; confirming is then impossible, and nothing is cleared, before or after the new read answers', async () => {
      const gate = pendingRead();
      const { mem, setup } = rig(gate.promise);
      const m = mount(setup());
      await runScripts(m);
      fireEvent.click(button(clearSheet(2).confirm));
      expect(within(await screen.findByRole('dialog')).getByText(clearSheet(2).text)).toBeInTheDocument();
      // Browser Back, in effect: the view now shows another page, and its read is out.
      m.again(setup(OTHER));
      await waitFor(() => expect(mem.reads).toHaveLength(2));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
      gate.release(heldCall({ values: [{ key: 'n', value: '9', rev: 4 }], handle: 'h-new' }));
      await waitFor(() => expect(opened()).toHaveLength(2));
      await flush();
      // The sheet does not come back over the new page with the old page's count.
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByText(clearSheet(2).text)).toBeNull();
      expect(mem.clears).toHaveLength(0);
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });

    it('a Clear confirmed before the move: the old page\'s handle is posted, and its refusal says nothing under the page now shown', async () => {
      const clearGate = pendingRead();
      const { mem, setup } = rig(heldCall({ values: [{ key: 'n', value: '9', rev: 4 }], handle: 'h-new' }), () => clearGate.promise);
      const m = mount(setup());
      await runScripts(m);
      fireEvent.click(button(clearSheet(2).confirm));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-old'] }]));
      m.again(setup(OTHER));
      await waitFor(() => expect(opened()).toHaveLength(2));
      clearGate.release({ status: 403, body: null });
      await flush();
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
      expect(opened()).toHaveLength(2);
      expect(mem.reads).toHaveLength(2);
      expect(mem.clears).toHaveLength(1);
    });

    it('a Clear confirmed before the move and done after it reads nothing again under the page now shown (review 5426, F2)', async () => {
      const clearGate = pendingRead();
      const { mem, setup } = rig(heldCall({ values: [{ key: 'n', value: '9', rev: 4 }], handle: 'h-new' }), () => clearGate.promise);
      const m = mount(setup());
      await runScripts(m);
      fireEvent.click(button(clearSheet(2).confirm));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-old'] }]));
      m.again(setup(OTHER));
      await waitFor(() => expect(opened()).toHaveLength(2));
      clearGate.release({ status: 200, body: { ok: true } });
      // A read the clear asked for would need a render and its effect: give it several turns before saying none went out.
      for (let i = 0; i < 5; i += 1) await act(flush);
      expect(mem.reads).toHaveLength(2);
      expect(opened()).toHaveLength(2);
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });

    // Review 5426, F2: a new read on the SAME page (Reload, Stop then Run) moves the read id but not the page. Its read can answer
    // before the clear lands and seed the frame with what is being cleared, so a done clear must still read the page again, and a
    // refused one must still say so. Only a move to another page silences the clear's answer (the case above).
    const TWO = [{ key: 'a', value: '1', rev: 2 }, { key: 'b', value: '2', rev: 3 }];
    /** Reads 1 and 2 answer the page's row of 2 (the second read answering before the clear lands); every later read, no row. */
    function samePage(clear: () => Promise<MemoryCall>) {
      const mem = memoryApi({ read: (n) => (n <= 2 ? heldCall({ values: TWO, handle: 'h-old' }) : NO_ROW), clear });
      return { mem, m: mount({ html: SCRIPTED, memory: mem.api }) };
    }
    const confirmOnce = async (mem: ReturnType<typeof memoryApi>): Promise<void> => {
      fireEvent.click(button(clearSheet(2).confirm));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(mem.clears).toEqual([{ handles: ['h-old'] }]));
    };
    const reloadSamePage = async (): Promise<void> => {
      // A refusal that carries Reload, so the view's own Reload is on the bar while the clear is out.
      emit(opened()[0]!, { kind: 'refused', why: 'changed-elsewhere' });
      fireEvent.click(button(MOCKUP_TEXT.reload));
      await waitFor(() => expect(opened()).toHaveLength(2));
    };
    const stopThenRun = async (): Promise<void> => {
      fireEvent.click(button(MOCKUP_TEXT.stopScripts));
      fireEvent.click(button(MOCKUP_TEXT.runScripts));
      await waitFor(() => expect(opened()).toHaveLength(2));
    };
    /** The page after a done clear: read again, framed with nothing kept, and no count on the bar. */
    const clearedPage = async (mem: ReturnType<typeof memoryApi>): Promise<void> => {
      await waitFor(() => expect(opened()).toHaveLength(3));
      expect(mem.reads).toHaveLength(3);
      expect(opened()[2]!.opening.seed).toMatchObject({ values: [] });
      expect(memoryLine()).toBeNull();
      expect(screen.queryByRole('button', { name: clearSheet(2).confirm })).toBeNull();
    };

    it.each([
      ['Reload', reloadSamePage],
      ['Stop then Run', stopThenRun],
    ])('a Clear that is done after %s on the same page reads the page again: it does not keep what was cleared (review 5426, F2)', async (_n, again) => {
      const clearGate = pendingRead();
      const { mem, m } = samePage(() => clearGate.promise);
      await runScripts(m);
      await confirmOnce(mem);
      await again();
      // The second read answered before the clear landed: the frame now holds the two values being cleared.
      expect(opened()[1]!.opening.seed).toMatchObject({ values: [['a', '1', 2], ['b', '2', 3]] });
      clearGate.release({ status: 200, body: { ok: true } });
      await clearedPage(mem);
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });

    it('a Clear that is refused after Reload on the same page still shows its sentence (review 5426, F2)', async () => {
      const clearGate = pendingRead();
      const { mem, m } = samePage(() => clearGate.promise);
      await runScripts(m);
      await confirmOnce(mem);
      await reloadSamePage();
      clearGate.release({ status: 403, body: null });
      await waitFor(() => expect(screen.getByText(CARD_CLEAR_FAILED)).toBeInTheDocument());
      await flush();
      expect(mem.reads).toHaveLength(2);
      expect(opened()).toHaveLength(2);
    });

    // Review 5439, F-A: the row a Clear removes is keyed by the target alone (project, view, section, path), never the served ref
    // name. A branch page served from origin and then from its local ref is the same row, so a clear done after that move must
    // read the page again, or the move's own read, which answered before the clear landed, keeps the cleared values on screen.
    it('a Clear that is done after the same page moved only its served ref name reads the page again (review 5439, F-A)', async () => {
      const clearGate = pendingRead();
      const f = fakeLoaders({ file: contains });
      const mem = memoryApi({
        read: (n) => (n <= 2 ? heldCall({ values: TWO, anchor: COMMIT_ANCHOR, handle: 'h-old' }) : NO_ROW),
        clear: () => clearGate.promise,
      });
      const setup = (context: MockupContext): Setup => ({ html: SCRIPTED, memory: mem.api, loaders: f.loaders, page: branchPage('main'), context });
      const m = mount(setup(ctxRef({ via: 'origin' })));
      await runScripts(m);
      await confirmOnce(mem);
      m.again(setup(ctxRef({ via: 'local', served: 'refs/heads/main' })));
      await waitFor(() => expect(opened()).toHaveLength(2));
      // The move's read answered before the clear landed: the frame now holds the two values being cleared.
      expect(opened()[1]!.opening.seed).toMatchObject({ values: [['a', '1', 2], ['b', '2', 3]] });
      clearGate.release({ status: 200, body: { ok: true } });
      await clearedPage(mem);
      expect(screen.queryByText(CARD_CLEAR_FAILED)).toBeNull();
    });
  });

  it('a save whose re-read answers no-row takes line 1 away, and the frame is the same element (F12)', async () => {
    const mem = memoryApi({ read: (n) => (n === 1 ? heldCall() : NO_ROW) });
    const m = mount({ html: SCRIPTED, memory: mem.api });
    const frame = await runScripts(m);
    expect(memoryLine()).toBeInTheDocument();
    emit(opened()[0]!, { kind: 'saved' });
    await waitFor(() => expect(mem.reads).toHaveLength(2));
    await waitFor(() => expect(memoryLine()).toBeNull());
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    expect(m.frame()).toBe(frame);
    expect(opened()).toHaveLength(1);
  });
});
