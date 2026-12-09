// Native Docs reader, completion plan Task 7 (C1): the DOM extractor, the reader adapter and the bounded loader
// (`load.ts`; base spec 2026-10-01 5.6.3's element table, Budgets and Loader bullets, as amended for D-8659 and D-8660;
// rows M5.12 and the plan's NDR-C1-T7-N1..N5). Every nested-discovery row goes through the REAL `extractCssRefs`,
// `loadMockupAssets` and `extendMockupAssetPlan`, never a hand-fed discovery list. Placeholders only.
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOCS_CLASS_CAP, contentClass, docsApi, type DocPin, type DocsEntry } from '../../shared/docs';
import { EXPORT_MISSING_SENTENCE } from '../src/docs/docsText';
import { createFetchQueue, DOCS_PWA_FETCH_CONCURRENCY } from '../src/docs/fetchQueue';
import { loaderUnfit, originsOf } from '../src/docs/mockup/census';
import { buildMockupSnapshot } from '../src/docs/mockup/exportMockup';
import { MOCKUP_MAX_SRCDOC_CHARS } from '../src/docs/mockup/frameCap';
import { LISTED_FILES, type ListedFile } from '../src/docs/mockup/libraries';
import {
  MOCKUP_MODULE_ID_PREFIX, buildMockupSrcdoc, extractMockupRefs, loadMockupAssets, mockupAssetReader, planMockupPage, startMockupLoad,
} from '../src/docs/mockup/load';
import { MEMORY_HELPER_MARK, memoryHelperScript } from '../src/docs/mockup/memoryHelper';
import type { KeepOpening, MemoryOpening } from '../src/docs/mockup/memoryWire';
import { MOCKUP_MERMAID_BUILD_KEY, MOCKUP_MERMAID_FRONT, MOCKUP_MERMAID_FRONT_CHARS } from '../src/docs/mockup/modules';
import { MOCKUP_FETCH_SHIM_MARK } from '../src/docs/mockup/shim';
import { parseMockup } from '../src/docs/mockup/parse';
import { extendMockupAssetPlan, planMockupAssets } from '../src/docs/mockup/plan';
import {
  MOCKUP_CLICK_GUARD, MOCKUP_CSP, MOCKUP_MAX_ASSET_BYTES, metaFor, mockupCsp, mockupCspWithThree,
} from '../src/docs/mockup/policy';
import type {
  HttpsOrigin, MockupAssetPlan, MockupAssetReader, MockupContext, MockupListedReader, MockupReadAnswer, MockupRef,
} from '../src/docs/mockup/ports';
import { COMMIT_A, COMMIT_B, FP_1, SERVED, draftOf, entry, fakeLoaders, failedAnswer, holder, treeOk } from './docsFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

const MIB = 1024 * 1024;
const B = MOCKUP_MAX_ASSET_BYTES;
const enc = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);
const bytesOf = (n: number): Uint8Array<ArrayBuffer> => new Uint8Array(n).fill(7);
const PAGE_BASE = 'specs/m.html' as const;

/** A tick of the event loop, enough for every settled promise to run its continuations. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise<void>((r) => { setTimeout(r, 0); });
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

interface Deferred { readonly promise: Promise<MockupReadAnswer>; resolve(a: MockupReadAnswer): void }
function deferred(): Deferred {
  let resolve!: (a: MockupReadAnswer) => void;
  const promise = new Promise<MockupReadAnswer>((r) => { resolve = r; });
  return { promise, resolve };
}

/** A reader over `replies` (by path); a path in `gates` waits for its gate. Records every call, and the peak of reads
 *  in flight at once. A path with no reply fails `not-found`. */
function fakeReader(replies: Record<string, Uint8Array<ArrayBuffer> | string | { failed: string }>, gates: Map<string, Deferred> = new Map()) {
  const calls: DocPin[] = [];
  let inflight = 0;
  let peak = 0;
  const reader: MockupAssetReader = {
    read: async (pin) => {
      calls.push(pin);
      inflight += 1;
      peak = Math.max(peak, inflight);
      try {
        const gate = gates.get(pin.path);
        if (gate !== undefined) return await gate.promise;
        const r = replies[pin.path];
        if (r === undefined) return { kind: 'failed', failure: 'not-found' };
        if (typeof r === 'string') return { kind: 'ok', bytes: enc(r) };
        if ('failed' in r) return { kind: 'failed', failure: r.failed };
        return { kind: 'ok', bytes: r };
      } finally {
        inflight -= 1;
      }
    },
  };
  return { reader, calls, paths: () => calls.map((c) => c.path), inflight: () => inflight, peak: () => peak };
}

const sized = (path: string, size: number, over: Partial<DocsEntry> = {}): DocsEntry =>
  entry('specs', path, { committed: { kind: 'file', blob: '1'.repeat(40), size }, ...over });

function ctxOf(entries: DocsEntry[], pinCommit: string = COMMIT_A): MockupContext {
  const pin: DocPin = { kind: 'committed', commit: pinCommit, servedRef: SERVED, section: 'specs', path: 'm.html' };
  return { project: 'demo', pin, tree: treeOk({ entries: [entry('specs', 'm.html'), ...entries], drafts: holder() }) };
}

const root = (raw: string, kind: MockupRef['kind'] = 'image'): MockupRef => ({ key: `r:${raw}`, raw, basePath: PAGE_BASE, kind, depth: 0 });
const signal = (): AbortSignal => new AbortController().signal;
const rawsOf = (p: MockupAssetPlan): string[] => p.rows.map((r) => r.ref.raw);
const verdictsOf = (p: MockupAssetPlan): string[] => p.rows.map((r) => r.verdict.v);
const rowOf = (p: MockupAssetPlan, raw: string) => p.rows.find((r) => r.ref.raw === raw)!;
const assetId = (pin: DocPin): string => docsApi.file('demo', pin);

// ---------------------------------------------------------------------------------------------------------------
describe('extractMockupRefs: the element table, in DOM order (base 5.6.3)', () => {
  const HTML = `<!doctype html><html><head>
<link rel="stylesheet" href="a.css">
<link rel="icon" href="fav.ico">
<style>.s{background:url(s1.png)}</style>
<script src="x.js"></script><script type="module" src="m.mjs"></script>
<script>import('https://cdn.example/lib.js')</script>
<script type="importmap">{"imports":{"x":"data:text/javascript,1"}}</script>
<base href="/x/"><meta http-equiv="refresh" content="5">
</head><body style="background:url(b.png)">
<img src="i.png" srcset="s1.png 1x, s2.png 2x">
<picture><source srcset="p.webp"><img src="q.png"></picture>
<video poster="v.png" src="v.mp4"><source src="v2.mp4"><track src="t.vtt"></video>
<input type="image" src="in.png"><input type="text" src="not-an-image.png">
<svg><image href="h.png" xlink:href="xh.png"/><filter><feImage href="fe.png"/></filter></svg>
<a href="l.html">l</a><map><area href="ar.html"></map>
<iframe src="f.html"></iframe><object data="o.swf"></object><embed src="e.swf"><form action="/x"></form>
</body></html>`;

  function extract(html: string = HTML) {
    const parsed = parseMockup(html);
    if (!parsed.ok) throw new Error('refused');
    return { doc: parsed.doc, ex: extractMockupRefs(parsed.doc, PAGE_BASE) };
  }

  it('lists page-level references in DOM order with their kinds, depth 0 and the page as the base', () => {
    const { ex } = extract();
    expect(ex.refs.map((r) => [r.raw, r.kind])).toEqual([
      ['a.css', 'css'], ['s1.png', 'image'], ['x.js', 'script'], ['m.mjs', 'module'], ['b.png', 'image'],
      ['i.png', 'image'], ['s1.png', 'image'], ['s2.png', 'image'], ['p.webp', 'image'], ['q.png', 'image'],
      ['v.png', 'image'], ['in.png', 'image'], ['h.png', 'image'], ['xh.png', 'image'], ['fe.png', 'image'],
    ]);
    for (const r of ex.refs) {
      expect(r.depth).toBe(0);
      expect(r.basePath).toBe(PAGE_BASE);
    }
  });

  it('keys are unique and deterministic: the same page gives the same keys, a clone too', () => {
    const { doc, ex } = extract();
    const keys = ex.refs.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(extractMockupRefs(doc, PAGE_BASE).refs.map((r) => r.key)).toEqual(keys);
    expect(extractMockupRefs(doc.cloneNode(true) as Document, PAGE_BASE).refs.map((r) => r.key)).toEqual(keys);
  });

  it('a and area are never references', () => {
    const { ex } = extract();
    expect(ex.refs.map((r) => r.raw)).not.toContain('l.html');
    expect(ex.refs.map((r) => r.raw)).not.toContain('ar.html');
    expect(ex.unsupported.map((u) => u.element)).not.toContain('a');
  });

  it('the unsupported elements are a separate list for the viewer\'s census, never references', () => {
    const { ex } = extract();
    expect(ex.unsupported.map((u) => u.element)).toEqual([
      'link', 'script[type=importmap]', 'base', 'meta[http-equiv=refresh]', 'video[src]', 'source[src]', 'track[src]',
      'iframe', 'object', 'embed', 'form[action]',
    ]);
    expect(new Set(ex.unsupported.map((u) => u.key)).size).toBe(ex.unsupported.length);
    for (const raw of ['fav.ico', 'v.mp4', 'v2.mp4', 't.vtt', 'f.html', 'o.swf', 'e.swf', 'not-an-image.png']) {
      expect(ex.refs.map((r) => r.raw)).not.toContain(raw);
    }
  });

  it('returns inline script text for the origin census, never as a reference', () => {
    const { ex } = extract();
    expect(ex.scriptTexts).toEqual(["import('https://cdn.example/lib.js')"]);
    expect(ex.refs.map((r) => r.raw)).not.toContain('https://cdn.example/lib.js');
  });

  it('a link whose rel holds the stylesheet token is css, among other tokens too', () => {
    const { ex } = extract('<link rel="alternate stylesheet" href="b.css"><link rel="STYLESHEET" href="c.css"><link rel="preload" href="d.css">');
    expect(ex.refs.map((r) => [r.raw, r.kind])).toEqual([['b.css', 'css'], ['c.css', 'css']]);
    expect(ex.unsupported.map((u) => u.element)).toEqual(['link']);
  });

  it('srcset is taken candidate by candidate, commas inside a URL kept; a candidate that fails to parse is dropped and listed', () => {
    const { ex } = extract('<img srcset="a.png 1x, data:image/png;base64,AAA 2x, b.png 100w, c.png 5q, d.png">');
    expect(ex.refs.map((r) => r.raw)).toEqual(['a.png', 'data:image/png;base64,AAA', 'b.png', 'd.png']);
    expect(ex.dropped).toEqual([{ element: 'img[srcset]', text: 'c.png 5q' }]);
  });

  it('style elements and style attributes go through the CSS scan at depth 0 relative to the page, in text order', () => {
    const { ex } = extract('<style>@import "i.css"; @font-face{src:url(f.woff2)} .a{background:url(b.png)}</style><p style="background:url(c.png)">x</p>');
    expect(ex.refs.map((r) => [r.raw, r.kind, r.depth, r.basePath])).toEqual([
      ['i.css', 'css', 0, PAGE_BASE], ['f.woff2', 'font', 0, PAGE_BASE], ['b.png', 'image', 0, PAGE_BASE], ['c.png', 'image', 0, PAGE_BASE],
    ]);
  });

  it('an SVG style element is scanned like an HTML one, at depth 0 relative to the page, and apply rewrites its text', () => {
    const { doc, ex } = extract('<svg><style>.a{background:url(s.png)} @font-face{src:url(f.woff2)}</style><rect style="fill:url(#g);background:url(r.png)"/></svg>');
    expect(ex.refs.map((r) => [r.raw, r.kind, r.depth, r.basePath])).toEqual([
      ['s.png', 'image', 0, PAGE_BASE], ['f.woff2', 'font', 0, PAGE_BASE], ['#g', 'image', 0, PAGE_BASE], ['r.png', 'image', 0, PAGE_BASE],
    ]);
    ex.apply(new Map([[ex.refs[0]!.key, 'data:A']]));
    expect(doc.querySelector('svg style')!.textContent).toBe('.a{background:url(data:A)} @font-face{src:url(f.woff2)}');
  });

  it('an SVG script element\'s text goes to the census list, like an HTML inline script', () => {
    const { ex } = extract("<svg><script>import('https://cdn.example/lib.js')</script></svg><script>import('https://other.example/x.js')</script>");
    expect(ex.scriptTexts).toEqual(["import('https://cdn.example/lib.js')", "import('https://other.example/x.js')"]);
    expect(ex.refs).toEqual([]);
  });

  // Closeout wave 115 (LIB-1 review 1, F4): the census strips only the listed addresses the console writes in. An inline module
  // whose text holds `<!--` is left as written, so its listed import is demoted to `html-comment` and its address stays in the
  // census text, where Load external still offers its host; a literal dynamic import (no site) keeps its listed row and is stripped.
  it('an inline module holding <!-- that imports a listed address: the row is html-comment and the census text still holds the address', () => {
    const three = 'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js';
    const html = `<script type="module">/* <!-- */ import * as T from '${three}';</script>`;
    const { doc, ex } = extract(html);
    expect(ex.refs.map((r) => [r.raw, r.unread])).toEqual([[three, 'html-comment']]);
    expect(planMockupPage(doc, PAGE_BASE, ctxOf([])).plan.rows[0]!.verdict).toEqual({ v: 'unsupported', why: 'html-comment' });
    expect(ex.scriptTexts).toEqual([`/* <!-- */ import * as T from '${three}';`]);
  });

  it('adopts nothing into the live document', () => {
    const adopt = vi.spyOn(document, 'adoptNode');
    const imp = vi.spyOn(document, 'importNode');
    const { doc } = extract();
    expect(adopt).not.toHaveBeenCalled();
    expect(imp).not.toHaveBeenCalled();
    expect(doc).not.toBe(document);
    expect(document.querySelector('img[src="i.png"]')).toBeNull();
  });

  it('apply writes a replacement at each reference\'s own site: an attribute, one srcset candidate, a style text, an svg href', () => {
    const { doc, ex } = extract();
    const keyOf = (raw: string, n = 0): string => ex.refs.filter((r) => r.raw === raw)[n]!.key;
    ex.apply(new Map([
      [keyOf('i.png'), 'data:A'], [keyOf('s1.png', 1), 'data:B,C'], [keyOf('b.png'), 'data:D'], [keyOf('xh.png'), 'data:E'],
      [keyOf('h.png'), 'data:F'],
    ]));
    expect(doc.querySelector('img')!.getAttribute('src')).toBe('data:A');
    expect(doc.querySelector('img')!.getAttribute('srcset')).toBe('data:B,C 1x, s2.png 2x');
    expect(doc.body.getAttribute('style')).toBe('background:url(data:D)');
    const image = doc.querySelector('svg image')!;
    expect(image.getAttribute('href')).toBe('data:F');
    expect(image.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('data:E');
    // The style element's own token was not named: its text is as written.
    expect(doc.querySelector('style')!.textContent).toBe('.s{background:url(s1.png)}');
  });

  it('apply on a srcset replaces only the named candidates and keeps separators and descriptors', () => {
    const { doc, ex } = extract('<img srcset="  a.png 1x ,b.png 2x,\n c.png 3x">');
    ex.apply(new Map([[ex.refs[1]!.key, 'data:x,y']]));
    expect(doc.querySelector('img')!.getAttribute('srcset')).toBe('  a.png 1x ,data:x,y 2x,\n c.png 3x');
  });

  it('apply on a style element and a style attribute rewrites only the chosen tokens', () => {
    const { doc, ex } = extract('<style>.a{background:url(a.png)} .b{background:url(b.png)}</style><p style="background:url(c.png)"></p>');
    ex.apply(new Map([[ex.refs[1]!.key, 'data:B'], [ex.refs[2]!.key, 'data:C']]));
    expect(doc.querySelector('style')!.textContent).toBe('.a{background:url(a.png)} .b{background:url(data:B)}');
    expect(doc.querySelector('p')!.getAttribute('style')).toBe('background:url(data:C)');
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('mockupAssetReader: the existing Docs loaders and the screen\'s queue (no HTTP client of its own)', () => {
  const pin = (path: string): DocPin => ({ kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path });

  it('a raster path reads through loaders.raster, with the queue\'s job signal; every other path through loaders.file', async () => {
    const f = fakeLoaders();
    f.raster.mockResolvedValueOnce({ s: 'ok', value: { bytes: bytesOf(5), mime: 'image/png' } });
    f.file.mockResolvedValueOnce({
      s: 'ok',
      value: {
        ok: true, contentClass: 'text', from: 'ccd',
        show: { v: 1, verb: 'docs-show', ok: true, elapsedMs: 1, source: 'committed', section: 'specs', path: 's.css', size: 4, sha256: 'c'.repeat(64), encoding: 'utf8', text: 'a{b}' },
      },
    });
    const queue = createFetchQueue();
    const run = vi.spyOn(queue, 'run');
    const reader = mockupAssetReader('demo', f.loaders, queue);
    const ac = new AbortController();
    expect(await reader.read(pin('i.png'), ac.signal)).toEqual({ kind: 'ok', bytes: bytesOf(5) });
    expect(f.raster).toHaveBeenCalledTimes(1);
    expect(f.file).not.toHaveBeenCalled();
    expect(f.raster.mock.calls[0]![0]).toBe('demo');
    expect(f.raster.mock.calls[0]![1]).toEqual(pin('i.png'));
    const a = await reader.read(pin('s.css'), ac.signal);
    expect(a).toEqual({ kind: 'ok', bytes: enc('a{b}') });
    expect(f.file).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
    expect(f.file.mock.calls[0]![2]).toBeInstanceOf(AbortSignal);
  });

  it('a base64 file answer is decoded to its bytes; an answer with no bytes is a failed malformed-answer', async () => {
    const f = fakeLoaders();
    const show = { v: 1 as const, verb: 'docs-show' as const, ok: true as const, elapsedMs: 1, source: 'committed' as const, section: 'specs' as const, path: 'f.woff2', size: 3, sha256: 'c'.repeat(64) };
    f.file.mockResolvedValueOnce({ s: 'ok', value: { ok: true, contentClass: 'other', from: 'ccd', show: { ...show, encoding: 'base64', b64: btoa('\u0001\u0002\u0003') } } });
    f.file.mockResolvedValueOnce({ s: 'ok', value: { ok: true, contentClass: 'other', from: 'ccd', show: { ...show, encoding: 'base64' } } });
    const reader = mockupAssetReader('demo', f.loaders, createFetchQueue());
    expect(await reader.read(pin('f.woff2'), signal())).toEqual({ kind: 'ok', bytes: Uint8Array.from([1, 2, 3]) });
    expect(await reader.read(pin('f.woff2'), signal())).toEqual({ kind: 'failed', failure: 'malformed-answer' });
  });

  it('a not-ok answer keeps its word whole: a docs failure word, else the client slot word', async () => {
    const f = fakeLoaders();
    const answers = [
      failedAnswer('draft-changed'), failedAnswer('worktree-moved'), failedAnswer('unknown-commit'), failedAnswer('a-word-from-a-newer-server'),
      { s: 'auth' as const }, { s: 'unreachable' as const }, { s: 'no-docs-route' as const },
      { s: 'unexpected-response' as const, status: 502, contentType: 'text/html' },
    ];
    for (const a of answers) f.file.mockResolvedValueOnce(a);
    const reader = mockupAssetReader('demo', f.loaders, createFetchQueue());
    const got: string[] = [];
    for (let i = 0; i < answers.length; i += 1) {
      const r = await reader.read(pin('s.css'), signal());
      got.push(r.kind === 'failed' ? r.failure : r.kind);
    }
    expect(got).toEqual(['draft-changed', 'worktree-moved', 'unknown-commit', 'a-word-from-a-newer-server', 'auth', 'unreachable', 'no-docs-route', 'unexpected-response']);
    f.raster.mockResolvedValueOnce({ s: 'auth' });
    expect(await reader.read(pin('i.png'), signal())).toEqual({ kind: 'failed', failure: 'auth' });
  });

  it('makes no request of its own and one call per read: no retry, no relist', async () => {
    const fetchSpy = vi.fn(() => { throw new Error('the reader fetched'); });
    vi.stubGlobal('fetch', fetchSpy);
    const f = fakeLoaders();
    f.file.mockResolvedValue(failedAnswer('draft-changed'));
    const reader = mockupAssetReader('demo', f.loaders, createFetchQueue());
    await reader.read(pin('s.css'), signal());
    expect(f.file).toHaveBeenCalledTimes(1);
    expect(f.tree).not.toHaveBeenCalled();
    expect(f.refresh).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('an aborted signal rejects with its reason and starts no read', async () => {
    const f = fakeLoaders();
    const ac = new AbortController();
    ac.abort(new Error('gone'));
    const reader = mockupAssetReader('demo', f.loaders, createFetchQueue());
    await expect(reader.read(pin('i.png'), ac.signal)).rejects.toThrow('gone');
    expect(f.raster).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('loadMockupAssets: the loader (plan Task 7 RED loader; D-8660)', () => {
  it('reads every admitted pin once, at most two at a time (peak exactly 2, never 3), in row order', async () => {
    const names = ['a.png', 'b.png', 'c.png', 'd.png', 'e.png', 'f.png'];
    const gates = new Map(names.map((n) => [n, deferred()] as const));
    const f = fakeReader(Object.fromEntries(names.map((n) => [n, 'PNG'])), gates);
    const ctx = ctxOf(names.map((n) => sized(n, 3)));
    const done = loadMockupAssets(planMockupAssets(names.map((n) => root(n)), ctx), f.reader, signal());
    await flush();
    expect(DOCS_PWA_FETCH_CONCURRENCY).toBe(2);
    expect(f.paths()).toEqual(['a.png', 'b.png']);
    expect(f.inflight()).toBe(2);
    for (const n of names) {
      gates.get(n)!.resolve({ kind: 'ok', bytes: enc('PNG') });
      await flush();
      expect(f.inflight()).toBeLessThanOrEqual(2);
    }
    const result = await done;
    expect(f.peak()).toBe(2);
    expect(f.paths()).toEqual(names);
    expect(verdictsOf(result.plan)).toEqual(names.map(() => 'inline'));
    expect(result.actualBytes).toBe(18);
  });

  it('on abort it starts no further read and rejects with the signal\'s reason', async () => {
    const names = ['a.png', 'b.png', 'c.png', 'd.png'];
    const gates = new Map(names.map((n) => [n, deferred()] as const));
    const f = fakeReader({}, gates);
    const ac = new AbortController();
    const done = loadMockupAssets(planMockupAssets(names.map((n) => root(n)), ctxOf(names.map((n) => sized(n, 3)))), f.reader, ac.signal);
    const settled = done.then(() => 'resolved', (e: unknown) => e);
    await flush();
    expect(f.paths()).toEqual(['a.png', 'b.png']);
    const reason = new Error('unmounted');
    ac.abort(reason);
    expect(await settled).toBe(reason);
    gates.get('a.png')!.resolve({ kind: 'ok', bytes: enc('PNG') });
    gates.get('b.png')!.resolve({ kind: 'ok', bytes: enc('PNG') });
    await flush();
    expect(f.paths()).toEqual(['a.png', 'b.png']);
  });

  it('an already-aborted signal starts no read at all', async () => {
    const f = fakeReader({ 'a.png': 'PNG' });
    const ac = new AbortController();
    ac.abort(new DOMException('aborted', 'AbortError'));
    await expect(loadMockupAssets(planMockupAssets([root('a.png')], ctxOf([sized('a.png', 3)])), f.reader, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.calls).toEqual([]);
  });

  it('a duplicate loads once, and both rows share its bytes', async () => {
    const f = fakeReader({ 'a.png': 'PNG' });
    const plan = planMockupAssets([root('a.png'), { ...root('./a.png'), key: 'dup' }], ctxOf([sized('a.png', 3)]));
    const result = await loadMockupAssets(plan, f.reader, signal());
    expect(f.paths()).toEqual(['a.png']);
    expect(result.plan.rows).toHaveLength(2);
    expect(result.assets.size).toBe(1);
    expect(result.actualBytes).toBe(3);
    expect(result.plan.reservedBytes).toBe(3);
  });

  it('assets are keyed by the pin\'s own API URL and hold the table MIME with the bytes', async () => {
    const f = fakeReader({ 'a.png': 'PNG' });
    const result = await loadMockupAssets(planMockupAssets([root('a.png')], ctxOf([sized('a.png', 3)])), f.reader, signal());
    const pin = f.calls[0]!;
    expect([...result.assets.keys()]).toEqual([assetId(pin)]);
    expect(result.assets.get(assetId(pin))).toEqual({ mime: 'image/png', bytes: enc('PNG') });
  });

  it.each(['draft-changed', 'worktree-moved', 'worktree-gone', 'unknown-commit'])(
    'a %s on an asset is that row\'s failed word, with one read: no relist, no retry, no replan', async (word) => {
      const f = fakeReader({ 'a.png': { failed: word }, 'b.png': 'PNG' });
      const initial = planMockupAssets([root('a.png'), root('b.png')], ctxOf([sized('a.png', 3), sized('b.png', 3)]));
      const result = await loadMockupAssets(initial, f.reader, signal());
      expect(rowOf(result.plan, 'a.png').verdict).toEqual({ v: 'failed', failure: word });
      expect(rowOf(result.plan, 'a.png').size).toEqual({ kind: 'listed', bytes: 3 });
      expect(rowOf(result.plan, 'b.png').verdict.v).toBe('inline');
      expect(f.paths()).toEqual(['a.png', 'b.png']);
      expect(result.plan.context).toBe(initial.context);
      expect(result.plan.reservedBytes).toBe(6);
    });

  it('unknown-commit on a historical context fails directly: no other read, no switch to the latest commit', async () => {
    const f = fakeReader({ 'a.png': { failed: 'unknown-commit' } });
    const initial = planMockupAssets([root('a.png')], ctxOf([sized('a.png', 3)], COMMIT_B));
    const result = await loadMockupAssets(initial, f.reader, signal());
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({ kind: 'committed', commit: COMMIT_B });
    expect(rowOf(result.plan, 'a.png').verdict).toEqual({ v: 'failed', failure: 'unknown-commit' });
    expect(rowOf(result.plan, 'a.png').size).toEqual({ kind: 'class-cap', bytes: DOCS_CLASS_CAP.raster });
  });

  it('auth stays failed with its own word, never missing', async () => {
    const f = fakeReader({ 'a.png': { failed: 'auth' } });
    const result = await loadMockupAssets(planMockupAssets([root('a.png')], ctxOf([sized('a.png', 3)])), f.reader, signal());
    expect(rowOf(result.plan, 'a.png').verdict).toEqual({ v: 'failed', failure: 'auth' });
    expect(result.assets.size).toBe(0);
  });

  it('bytes over the reservation are failed size-mismatch, never in assets, counted in actualBytes beside an unchanged reservedBytes', async () => {
    const f = fakeReader({ 'a.png': bytesOf(150), 'b.png': bytesOf(100) });
    const result = await loadMockupAssets(planMockupAssets([root('a.png'), root('b.png')], ctxOf([sized('a.png', 100), sized('b.png', 100)])), f.reader, signal());
    expect(rowOf(result.plan, 'a.png').verdict).toEqual({ v: 'failed', failure: 'size-mismatch' });
    expect(rowOf(result.plan, 'a.png').size).toEqual({ kind: 'listed', bytes: 100 });
    expect(rowOf(result.plan, 'b.png').verdict.v).toBe('inline');
    expect([...result.assets.keys()]).toEqual([assetId(f.calls[1]!)]);
    expect(result.actualBytes).toBe(250);
    expect(result.plan.reservedBytes).toBe(200);
  });

  it('a historical admission reserves the class cap: a reply smaller AND larger than the tip\'s listed size is accepted, one over the cap is failed', async () => {
    const cap = DOCS_CLASS_CAP.raster;
    const ctx = ctxOf([sized('small.png', 10), sized('big.png', 10), sized('over.png', 10)], COMMIT_B);
    const f = fakeReader({ 'small.png': bytesOf(3), 'big.png': bytesOf(5000) });
    const result = await loadMockupAssets(planMockupAssets([root('small.png')], ctx), f.reader, signal());
    expect(rowOf(result.plan, 'small.png').verdict.v).toBe('inline');
    expect(rowOf(result.plan, 'small.png').size).toEqual({ kind: 'class-cap', bytes: cap });
    const bigger = await loadMockupAssets(planMockupAssets([root('big.png')], ctx), f.reader, signal());
    expect(rowOf(bigger.plan, 'big.png').verdict.v).toBe('inline');
    expect(bigger.assets.size).toBe(1);
    const f2 = fakeReader({ 'over.png': bytesOf(cap + 1) });
    const over = await loadMockupAssets(planMockupAssets([root('over.png')], ctx), f2.reader, signal());
    expect(rowOf(over.plan, 'over.png').verdict).toEqual({ v: 'failed', failure: 'size-mismatch' });
    expect(over.assets.size).toBe(0);
    expect(over.actualBytes).toBe(cap + 1);
    expect(over.plan.reservedBytes).toBe(cap);
  });

  it('a reader that rejects rejects the load with that error (a defect or an abort), and starts nothing further', async () => {
    const calls: string[] = [];
    const reader: MockupAssetReader = {
      read: async (pin) => {
        calls.push(pin.path);
        throw new Error('defect');
      },
    };
    const names = ['a.png', 'b.png', 'c.png'];
    await expect(loadMockupAssets(planMockupAssets(names.map((n) => root(n)), ctxOf(names.map((n) => sized(n, 3)))), reader, signal())).rejects.toThrow('defect');
    await flush();
    expect(calls.length).toBeLessThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('startMockupLoad: the load as it stands, read at Export\'s deadline (C2 fix round 1, review 2361 F2)', () => {
  const wordsOf = (p: MockupAssetPlan): string[] => p.rows.map((r) => (r.verdict.v === 'failed' ? r.verdict.failure : r.verdict.v));

  it('now() keeps every row read so far and fails each admitted row not yet read with the word; the load runs on and ends as before', async () => {
    const names = ['a.png', 'b.png', 'c.png'];
    const gates = new Map(names.map((n) => [n, deferred()] as const));
    const f = fakeReader({}, gates);
    const load = startMockupLoad(planMockupAssets(names.map((n) => root(n)), ctxOf(names.map((n) => sized(n, 3)))), f.reader, signal());
    await flush();
    gates.get('a.png')!.resolve({ kind: 'ok', bytes: enc('PNG') });
    await flush();
    expect(f.paths()).toEqual(['a.png', 'b.png', 'c.png']);
    const at = load.now('timed-out');
    expect(wordsOf(at.plan)).toEqual(['inline', 'timed-out', 'timed-out']);
    expect([...at.assets.keys()]).toEqual([assetId(f.calls[0]!)]);
    expect(at.actualBytes).toBe(3);
    // The load runs on: the rest answer, and its end holds them all, read once each.
    gates.get('b.png')!.resolve({ kind: 'ok', bytes: enc('PNG') });
    gates.get('c.png')!.resolve({ kind: 'ok', bytes: enc('PNG') });
    const result = await load.result;
    expect(wordsOf(result.plan)).toEqual(['inline', 'inline', 'inline']);
    expect(result.assets.size).toBe(3);
    expect(f.paths()).toEqual(names);
    // The answer given at the deadline is a copy: what loaded later never reaches it.
    expect(at.assets.size).toBe(1);
    expect(wordsOf(at.plan)).toEqual(['inline', 'timed-out', 'timed-out']);
  });

  it('a read that already failed keeps its own word, one past its reservation is size-mismatch, and only the read still open takes the word', async () => {
    const f = fakeReader({ 'a.png': { failed: 'unreachable' }, 'b.png': bytesOf(5) }, new Map([['c.png', deferred()]]));
    const load = startMockupLoad(
      planMockupAssets([root('a.png'), root('b.png'), root('c.png')], ctxOf([sized('a.png', 3), sized('b.png', 3), sized('c.png', 3)])),
      f.reader, signal(),
    );
    await flush();
    expect(wordsOf(load.now('timed-out').plan)).toEqual(['unreachable', 'size-mismatch', 'timed-out']);
    expect(load.now('timed-out').assets.size).toBe(0);
  });

  it('a row the load never admitted keeps its own verdict; loadMockupAssets answers the same load\'s end', async () => {
    const f = fakeReader({ 'a.png': 'PNG' });
    const plan = planMockupAssets([root('a.png'), root('https://ext.example/x.png')], ctxOf([sized('a.png', 3)]));
    const load = startMockupLoad(plan, f.reader, signal());
    expect(wordsOf(load.now('timed-out').plan)).toEqual(['timed-out', plan.rows[1]!.verdict.v]);
    expect(wordsOf((await load.result).plan)).toEqual(['inline', plan.rows[1]!.verdict.v]);
    expect(wordsOf((await loadMockupAssets(plan, fakeReader({ 'a.png': 'PNG' }).reader, signal())).plan)).toEqual(['inline', plan.rows[1]!.verdict.v]);
  });
});

describe('nested discovery through the real CSS scan, the real loader and extendMockupAssetPlan (NDR-C1-T7-N1..N5)', () => {
  // N1: two root stylesheets; reply-completion order must not change what is admitted.
  async function twoSheets(releaseFirst: 'p0.css' | 'p1.css') {
    const entries = [
      sized('p0.css', 40), sized('p1.css', 40), sized('f.png', MIB), sized('c0.png', 2 * MIB), sized('c1.png', 2 * MIB),
    ];
    const gates = new Map([['p0.css', deferred()], ['p1.css', deferred()]]);
    const f = fakeReader({ 'f.png': 'PNG', 'c0.png': 'PNG', 'c1.png': 'PNG' }, gates);
    const initial = planMockupAssets([root('p0.css', 'css'), root('p1.css', 'css'), root('f.png')], ctxOf(entries));
    const done = loadMockupAssets(initial, f.reader, signal());
    await flush();
    expect(f.paths()).toEqual(['p0.css', 'p1.css']);
    const other = releaseFirst === 'p0.css' ? 'p1.css' : 'p0.css';
    const css = (n: string): string => (n === 'p0.css' ? 'a{background:url(c0.png)}' : 'a{background:url(c1.png)}');
    gates.get(releaseFirst)!.resolve({ kind: 'ok', bytes: enc(css(releaseFirst)) });
    await flush();
    gates.get(other)!.resolve({ kind: 'ok', bytes: enc(css(other)) });
    const result = await done;
    return { result, f, initial };
  }

  it('N1: reversing the completion order of P0 and P1 gives the identical admitted row, pin and reservation order under a tight budget', async () => {
    const forward = await twoSheets('p0.css');
    const reversed = await twoSheets('p1.css');
    const shape = (p: MockupAssetPlan) => p.rows.map((r) => [r.ref.raw, r.verdict.v, r.size?.bytes ?? null]);
    expect(shape(reversed.result.plan)).toEqual(shape(forward.result.plan));
    // Parents in row order: P0's child is fed first, so it takes the budget; P1's does not fit.
    expect(shape(forward.result.plan)).toEqual([
      ['p0.css', 'inline', 40], ['p1.css', 'inline', 40], ['f.png', 'inline', MIB],
      ['c0.png', 'inline', 2 * MIB], ['c1.png', 'skipped', null],
    ]);
    expect(forward.result.plan.reservedBytes).toBe(40 + 40 + MIB + 2 * MIB);
    expect(reversed.result.plan.reservedBytes).toBe(forward.result.plan.reservedBytes);
    expect(reversed.f.paths()).not.toContain('c1.png');
    expect(reversed.f.paths()).toContain('c0.png');
  });

  // N2: token order within one parent.
  const sheetFixtures: Array<[string, string, string[]]> = [
    ['font before image',
      '@import "i.css"; @font-face { font-family: example; src: url("a.woff2") } .hero { background-image: url("a.png") }',
      ['i.css', 'a.woff2', 'a.png']],
    ['image before font',
      '@import "i.css"; .hero { background-image: url("a.png") } @font-face { font-family: example; src: url("a.woff2") }',
      ['i.css', 'a.png', 'a.woff2']],
  ];
  it.each(sheetFixtures)('N2: %s keeps token occurrence order at the same depth and parent (never sorted by kind)', async (_name, css, order) => {
    const entries = [sized('p0.css', css.length), sized('i.css', 0), sized('a.woff2', 10), sized('a.png', 10)];
    const f = fakeReader({ 'p0.css': css, 'i.css': '', 'a.woff2': 'F', 'a.png': 'P' });
    const result = await loadMockupAssets(planMockupAssets([root('p0.css', 'css')], ctxOf(entries)), f.reader, signal());
    expect(rawsOf(result.plan)).toEqual(['p0.css', ...order]);
    expect(result.plan.rows.slice(1).every((r) => r.ref.depth === 1 && r.verdict.v === 'inline')).toBe(true);
    // Reservations are admitted in the same order, so the plan's own sum does not depend on kind.
    expect(f.paths()).toEqual(['p0.css', ...order]);
  });

  it('exact-pin, listing and draft-withheld outcomes of nested references are decided against the captured context, which the result keeps', async () => {
    const css = 'a{background:url(ok.png)} b{background:url(gone.png)} c{background:url(held.png)} d{background:url(absent.png)}';
    const pin: DocPin = { kind: 'draft', branch: 'main', head: COMMIT_A, section: 'specs', path: 'm.html', fp: FP_1 };
    const tree = treeOk({
      entries: [
        entry('specs', 'm.html', { draft: draftOf('modified') }),
        sized('s.css', css.length),
        sized('ok.png', 10, { draft: draftOf('modified', { fp: 'e'.repeat(64), size: 20 }) }),
        sized('gone.png', 10, { draft: draftOf('deleted', { fp: null }) }),
        sized('held.png', 10, { draft: draftOf('modified', { fp: null }) }),
      ],
      drafts: holder(),
    });
    const ctx: MockupContext = { project: 'demo', pin, tree };
    const initial = planMockupAssets([root('s.css', 'css')], ctx);
    const f = fakeReader({ 's.css': css, 'ok.png': 'PNG' });
    const result = await loadMockupAssets(initial, f.reader, signal());
    expect(result.plan.context).toBe(initial.context);
    expect(result.plan.context).toBe(ctx);
    expect(rowOf(result.plan, 'ok.png').verdict).toMatchObject({ v: 'inline', draft: true, size: 20, pin: { kind: 'draft', fp: 'e'.repeat(64) } });
    expect(rowOf(result.plan, 'gone.png').verdict).toEqual({ v: 'missing', why: 'deleted-in-worktree' });
    expect(rowOf(result.plan, 'held.png').verdict).toEqual({ v: 'missing', why: 'draft-withheld' });
    expect(rowOf(result.plan, 'absent.png').verdict).toEqual({ v: 'missing', why: 'absent-at-commit' });
    expect(f.paths()).toEqual(['s.css', 'ok.png']);
  });

  // N3: duplicates, failed or not.
  it('N3: a root failure rediscovered in CSS causes exactly one read and one reservation, both rows failed with its word', async () => {
    const css = 'a{background:url(r.png)}';
    const entries = [sized('r.png', 700), sized('p.css', css.length)];
    const gates = new Map([['p.css', deferred()]]);
    const f = fakeReader({ 'r.png': { failed: 'unreachable' } }, gates);
    const initial = planMockupAssets([root('r.png'), root('p.css', 'css')], ctxOf(entries));
    const done = loadMockupAssets(initial, f.reader, signal());
    await flush();
    expect(f.paths()).toEqual(['r.png', 'p.css']);
    gates.get('p.css')!.resolve({ kind: 'ok', bytes: enc(css) });
    const result = await done;
    expect(f.paths().filter((p) => p === 'r.png')).toHaveLength(1);
    const rows = result.plan.rows.filter((r) => r.ref.raw === 'r.png');
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.verdict).toEqual({ v: 'failed', failure: 'unreachable' });
      expect(r.size).toEqual({ kind: 'listed', bytes: 700 });
    }
    expect(result.plan.reservedBytes).toBe(700 + css.length);
    expect(result.assets.size).toBe(1);
  });

  it('N3: a duplicate pin across root and CSS that succeeded is also read and reserved once', async () => {
    const css = 'a{background:url(r.png)}';
    const f = fakeReader({ 'r.png': 'PNG', 'p.css': css });
    const result = await loadMockupAssets(planMockupAssets([root('r.png'), root('p.css', 'css')], ctxOf([sized('r.png', 3), sized('p.css', css.length)])), f.reader, signal());
    expect(f.paths().filter((p) => p === 'r.png')).toHaveLength(1);
    expect(result.plan.reservedBytes).toBe(3 + css.length);
    expect(result.actualBytes).toBe(3 + css.length);
  });

  // N4 / N5: reservations never shrink or recycle, through the real extension.
  const INITIAL_TOTAL = B - 1024;
  async function recycle(imageAnswer: MockupReadAnswer) {
    const css = 'a{background:url("child.png")}';
    const sheetListed = INITIAL_TOTAL - 8192 - 4 * MIB;
    const entries = [sized('img.png', 8192), sized('s.css', sheetListed), sized('f1.png', 2 * MIB), sized('f2.png', 2 * MIB), sized('child.png', 2048)];
    const gates = new Map([['img.png', deferred()], ['s.css', deferred()]]);
    const f = fakeReader({ 'f1.png': 'F', 'f2.png': 'F', 'child.png': 'C' }, gates);
    const initial = planMockupAssets([root('img.png'), root('s.css', 'css'), root('f1.png'), root('f2.png')], ctxOf(entries));
    // Before any reply: the admitted reservations total exactly B - 1024, fewer than 64 rows, each within its class cap.
    expect(initial.reservedBytes).toBe(INITIAL_TOTAL);
    expect(initial.rows.length).toBeLessThan(64);
    expect(initial.rows.every((r) => r.verdict.v === 'inline' && r.size !== null && r.size.bytes <= DOCS_CLASS_CAP[contentClass(r.ref.raw)])).toBe(true);
    expect(rowOf(initial, 'img.png').size).toEqual({ kind: 'listed', bytes: 8192 });
    const done = loadMockupAssets(initial, f.reader, signal());
    await flush();
    expect(f.paths()).toEqual(['img.png', 's.css']);
    gates.get('img.png')!.resolve(imageAnswer);
    await flush();
    gates.get('s.css')!.resolve({ kind: 'ok', bytes: enc(css) });
    const result = await done;
    return { result, f, initial };
  }

  it('N4: a smaller successful reply returns nothing to the budget, so the next over-budget nested row is skipped with zero reads', async () => {
    const { result, f, initial } = await recycle({ kind: 'ok', bytes: bytesOf(4096) });
    expect(rowOf(result.plan, 'img.png').verdict.v).toBe('inline');
    expect(rowOf(result.plan, 'img.png').size).toEqual({ kind: 'listed', bytes: 8192 });
    expect(result.actualBytes).toBeGreaterThanOrEqual(4096);
    expect(result.plan.reservedBytes).toBe(initial.reservedBytes);
    expect(result.plan.reservedBytes).toBe(INITIAL_TOTAL);
    // (B - 1024) + 2048 > B: the child does not fit, and nothing recycled 4096 bytes to make it fit.
    expect(rowOf(result.plan, 'child.png').verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(rowOf(result.plan, 'child.png').size).toBeNull();
    expect(f.paths()).not.toContain('child.png');
    expect(INITIAL_TOTAL + 2048).toBeGreaterThan(B);
  });

  it('N5: a failed reply returns nothing to the budget, so the next over-budget nested row is skipped with zero reads', async () => {
    const { result, f, initial } = await recycle({ kind: 'failed', failure: 'unreachable' });
    expect(rowOf(result.plan, 'img.png').verdict).toEqual({ v: 'failed', failure: 'unreachable' });
    expect(rowOf(result.plan, 'img.png').size).toEqual({ kind: 'listed', bytes: 8192 });
    expect(result.plan.reservedBytes).toBe(initial.reservedBytes);
    expect(result.plan.reservedBytes).toBe(INITIAL_TOTAL);
    expect(rowOf(result.plan, 'child.png').verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(rowOf(result.plan, 'child.png').size).toBeNull();
    expect(f.paths()).not.toContain('child.png');
  });

  it('the sum of the admitted rows\' reservations is plan.reservedBytes after loading, whatever the replies', async () => {
    const { result } = await recycle({ kind: 'ok', bytes: bytesOf(10) });
    const seen = new Set<string>();
    let sum = 0;
    for (const r of result.plan.rows) {
      if (r.size === null || seen.has(r.ref.raw)) continue;
      seen.add(r.ref.raw);
      sum += r.size.bytes;
    }
    expect(sum).toBe(result.plan.reservedBytes);
  });
});

describe('a rewritten plan keeps its basis, admitted pins and row indexes (fix round 2, review run 2281 F7)', () => {
  it('the plans loadMockupAssets and buildMockupSrcdoc return extend as the plan they were given: a duplicate is admitted once', async () => {
    const parsed = parseMockup('<!doctype html><img src="a.png"><img src="b.png">');
    if (!parsed.ok) throw new Error('fixture refused by the pre-scan');
    const plan = planMockupAssets(extractMockupRefs(parsed.doc, PAGE_BASE).refs, ctxOf([sized('a.png', 3), sized('b.png', 5)]));
    const loaded = await loadMockupAssets(plan, fakeReader({ 'a.png': 'PNG', 'b.png': 'GIF89' }).reader, signal());
    const built = buildMockupSrcdoc(parsed.doc, loaded, [], false);
    if (!built.ok) throw new Error('the build was refused');
    for (const p of [loaded.plan, built.plan]) {
      expect(p.basis).toBe(plan.basis);
      expect([...p.admitted]).toEqual([...plan.admitted]);
      expect([...p.admitted.values()].map((at) => p.rows[at]!.ref.raw)).toEqual(['a.png', 'b.png']);
      const next = extendMockupAssetPlan(p, [{ ...root('b.png'), key: 'dup-after-load' }]);
      expect(next.reservedBytes).toBe(p.reservedBytes);
      expect(next.admitted.size).toBe(2);
      expect(next.rows.at(-1)).toMatchObject({ verdict: { v: 'inline' }, size: { kind: 'listed', bytes: 5 } });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Interactive pages plan, LIB.2 (design 2026-12-04 §3.2): a listed address is written in from the console's own copy, checked
// against its digest first. Small stand-in texts, with their digests computed here, play the listed files: the reader is the
// load's port (`MockupListedReader`), so the real chunks are not needed to prove what the build does with a text.
describe('LIB.2: a listed library written in', () => {
  const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
  const file = (f: string): ListedFile => LISTED_FILES.find((x) => x.file === f)!;
  const JS = 'data:text/javascript;base64,';
  const decodeJs = (url: string | undefined): string => {
    expect(url?.startsWith(JS)).toBe(true);
    return new TextDecoder().decode(Uint8Array.from(atob(url!.slice(JS.length)), (c) => c.charCodeAt(0)));
  };
  const CDN = 'https://cdn.jsdelivr.net/npm';
  const THREE = `${CDN}/three@0.185.1/build/three.module.js`;
  const CHART = `${CDN}/chart.js@4.6.1/dist/chart.umd.min.js`;
  const MERMAID_UNPKG = 'https://unpkg.com/mermaid@12.1.0/dist/mermaid.esm.mjs';
  const MERMAID_NAME = file('mermaid/mermaid.mjs').mapName!;
  const TEXTS: Record<string, string> = {
    'build/three.core.min.js': "export const REVISION = '185';\nexport class Scene {}\n",
    'build/three.module.min.js': "import { REVISION, Scene } from './three.core.min.js';\nexport { REVISION, Scene };\n",
    'examples/jsm/controls/OrbitControls.js': "import { Scene } from 'three';\nexport class OrbitControls {}\n",
    'dist/chart.umd.min.js': 'window.Chart = function Chart() {};\n',
    'mermaid/mermaid.mjs': 'const m = { initialize() {}, run() {}, startOnLoad: false };\nexport { m as default };\n',
  };

  /** A listed reader over `texts`: `wrong` files answer a digest their text does not have; `down` files' chunks do not load. */
  function listedReader(texts: Record<string, string>, o: { wrong?: readonly string[]; down?: readonly string[]; upper?: boolean } = {}) {
    const asked: string[] = [];
    const reader: MockupListedReader = {
      text: async (f) => {
        asked.push(f.file);
        if (o.down?.includes(f.file)) throw new Error('the chunk did not load');
        const t = texts[f.file];
        if (t === undefined) throw new Error(`no text for ${f.file}`);
        return t;
      },
      digest: async (f) => {
        const d = sha256(`${texts[f.file] ?? ''}${o.wrong?.includes(f.file) === true ? 'x' : ''}`);
        return o.upper === true ? d.toUpperCase() : d;
      },
    };
    return { reader, asked };
  }

  /** The page through the real pipeline, as the viewer runs it, with `files` as its siblings and `texts` as the listed files. */
  async function listedRun(
    html: string,
    o: {
      texts?: Record<string, string>; wrong?: readonly string[]; down?: readonly string[]; upper?: boolean;
      files?: Record<string, string>; extra?: readonly HttpsOrigin[];
    } = {},
  ) {
    const parsed = parseMockup(html);
    if (!parsed.ok) throw new Error('refused by the pre-scan');
    const files = o.files ?? {};
    const ctx = ctxOf(Object.entries(files).map(([p, t]) => sized(p, enc(t).byteLength)));
    const { extract, plan } = planMockupPage(parsed.doc, PAGE_BASE, ctx);
    const lr = listedReader(o.texts ?? TEXTS, o);
    const result = await loadMockupAssets(plan, fakeReader(files).reader, signal(), lr.reader);
    const build = buildMockupSrcdoc(parsed.doc, result, o.extra ?? [], true);
    const out = new DOMParser().parseFromString(build.ok ? build.page : '', 'text/html');
    const mapEl = out.querySelector('script[type=importmap]');
    const map = (mapEl === null ? null : JSON.parse(mapEl.textContent ?? '')) as { imports: Record<string, string>; integrity?: Record<string, string> } | null;
    return { extract, plan, result, build, out, map, asked: lr.asked };
  }
  const builtRow = (r: Awaited<ReturnType<typeof listedRun>>, raw: string) => {
    if (!r.build.ok) throw new Error('the build was refused');
    return r.build.plan.rows.find((x) => x.ref.raw === raw)!;
  };

  it('a classic script is written inline: its element keeps no src and no integrity, and holds the checked text', async () => {
    const r = await listedRun(`<!doctype html><html><head><script src="${CHART}" integrity="sha384-abc" crossorigin="anonymous"></script></head><body></body></html>`);
    expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed', file: file('dist/chart.umd.min.js') });
    const scripts = [...r.out.querySelectorAll('script')].filter((s) => s.textContent === TEXTS['dist/chart.umd.min.js']);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.hasAttribute('src')).toBe(false);
    expect(scripts[0]!.hasAttribute('integrity')).toBe(false);
    expect(scripts[0]!.hasAttribute('crossorigin')).toBe(false); // meaningless on an inline script (closeout wave 115, F5)
    expect(r.asked).toEqual(['dist/chart.umd.min.js']);
  });

  it('wrong digest: a text whose digest differs answers listed-failed and writes nothing', async () => {
    const r = await listedRun(`<!doctype html><html><head><script src="${CHART}" integrity="sha384-abc"></script></head><body></body></html>`, {
      wrong: ['dist/chart.umd.min.js'],
    });
    expect(r.result.plan.rows[0]!.verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why: 'digest' });
    expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why: 'digest' });
    const page = r.build.ok ? r.build.page : '';
    expect(page).not.toContain('window.Chart');
    // Closeout wave 115 (the coordinator's ruling on point 1, F5): the failed file's element is written empty, never kept with
    // its src, so a confirmed host cannot make the browser fetch the address unchecked (the F5 cases below).
    expect([...r.out.querySelectorAll('script[src]')].find((s) => s.getAttribute('src') === CHART)).toBeUndefined();
    expect(page).not.toContain('sha384-abc');
  });

  // Closeout wave 115 (LIB-1 review 1, F11): nothing unchecked is answered where this origin cannot hash, and the compare of
  // the digest is case-insensitive.
  it('no crypto.subtle on this origin: a listed file reads listed-failed digest and nothing is written for it', async () => {
    vi.stubGlobal('crypto', { subtle: undefined });
    try {
      const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body></body></html>`);
      expect(r.result.plan.rows[0]!.verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why: 'digest' });
      expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why: 'digest' });
      expect(r.build.ok && r.build.page).not.toContain('window.Chart');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a digest in upper-case hex still checks: the file is written in', async () => {
    const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body></body></html>`, { upper: true });
    expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed', file: file('dist/chart.umd.min.js') });
    expect(r.build.ok && r.build.page).toContain('window.Chart');
  });

  it('a chunk that does not load answers listed-failed load and writes nothing', async () => {
    const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body></body></html>`, { down: ['dist/chart.umd.min.js'] });
    expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why: 'load' });
    expect(r.build.ok && r.build.page).not.toContain('window.Chart');
  });

  // Closeout wave 115 (the coordinator's rulings on point 1, F5, calls 4372, 4452 and 4477): once a listed file has failed on a
  // page (its copy could not be loaded or checked), whatever hosts the reader confirmed, the built page holds (a) no `script`,
  // HTML or SVG, and no `link` of any `rel` that names it, and (b) a null import map entry (which the browser answers as
  // blocked) for every specifier the planner read for its address and every bare name the page's prefix keys resolve to it.
  // The state: the listed file failed, the page also names an UNLISTED file on the same CDN host (which Load external offers),
  // and the build is given that host as a confirmed extra origin. Outside the rule, each a stated limit: an image, a font, CSS
  // that is not a `link` and a fetch keep their elements; an import in a script the planner does not read is left as written;
  // an HTML `script` `src`, a specifier and a map value are matched by exact text; what a page's own script builds at run time
  // (design T13).
  describe('a listed file that failed: no script or link names it and every import the planner read of it is nulled, though its host is confirmed (F5)', () => {
    const HOST = ['https://cdn.jsdelivr.net' as HttpsOrigin];
    const FONT = `${CDN}/three@0.185.1/examples/jsm/loaders/FontLoader.js`;
    const PLUGIN = `${CDN}/chartjs-plugin-datalabels@2.2.0/dist/chartjs-plugin-datalabels.min.js`;
    const ORBIT = 'examples/jsm/controls/OrbitControls.js';
    const ORBIT_URL = `${CDN}/three@0.185.1/${ORBIT}`;
    const DESIGN_MAP = '<script type="importmap">{ "imports": {\n'
      + `  "three": "${THREE}",\n  "three/addons/": "${CDN}/three@0.185.1/examples/jsm/"\n} }</script>`;
    /** Both reasons a listed file fails: its chunk does not load (`load`), its text does not match its digest (`digest`). */
    const REASONS = [['load', 'down'], ['digest', 'wrong']] as const;
    const failing = (why: 'load' | 'digest', files: string[]) => (why === 'load' ? { down: files, extra: HOST } : { wrong: files, extra: HOST });
    const importsOf = (r: Awaited<ReturnType<typeof listedRun>>) => (r.map?.imports ?? {}) as Record<string, string | null>;
    /** The specifier is blocked in the written map: present, and JSON null. */
    const isBlocked = (r: Awaited<ReturnType<typeof listedRun>>, specifier: string): boolean => {
      const imports = importsOf(r);
      return Object.prototype.hasOwnProperty.call(imports, specifier) && imports[specifier] === null;
    };
    const srcsNaming = (r: Awaited<ReturnType<typeof listedRun>>, address: string): Element[] =>
      [...r.out.querySelectorAll('script')].filter((s) => s.getAttribute('src') === address);

    it.each(REASONS)('%s: a classic <script src> of a failed listed file is written empty: no src, no integrity, no crossorigin, no text', async (why) => {
      const r = await listedRun(`<!doctype html><html><head><script src="${CHART}" integrity="sha384-abc" crossorigin="anonymous"></script>`
        + `<script src="${PLUGIN}"></script></head><body></body></html>`, failing(why, ['dist/chart.umd.min.js']));
      expect(builtRow(r, CHART).verdict).toEqual({ v: 'listed-failed', file: file('dist/chart.umd.min.js'), why });
      expect(builtRow(r, PLUGIN).verdict).toMatchObject({ v: 'external' });
      expect(srcsNaming(r, CHART)).toEqual([]);
      const page = r.build.ok ? r.build.page : '';
      expect(page).not.toContain(`src="${CHART}"`);
      expect(page).not.toContain('sha384-abc');
      // The unlisted file's own element is as the page wrote it: its fetch is the reader's confirmed choice.
      expect(srcsNaming(r, PLUGIN)).toHaveLength(1);
      // The emptied element is still there (the page's script order is kept), and holds nothing.
      const scripts = [...r.out.querySelectorAll('script')].filter((s) => !s.hasAttribute('src') && !s.hasAttribute('type'));
      expect(scripts.filter((s) => s.textContent === '').length).toBeGreaterThanOrEqual(1);
      expect(scripts.some((s) => s.hasAttribute('crossorigin'))).toBe(false);
    });

    it.each(REASONS)('%s: a module <script src> of a failed listed file is written empty too', async (why) => {
      const r = await listedRun(`<!doctype html><html><head><script type="module" src="${THREE}" integrity="sha384-c" crossorigin></script>`
        + `<script type="module" src="${FONT}"></script></head><body></body></html>`, failing(why, ['build/three.module.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(srcsNaming(r, THREE)).toEqual([]);
      expect(r.build.ok && r.build.page).not.toContain('sha384-c');
      // The emptied element survives: a module script with no `src` and no text (the page's script order is kept).
      expect([...r.out.querySelectorAll('script')].filter((s) => s.getAttribute('type') === 'module' && !s.hasAttribute('src') && s.textContent === '')).toHaveLength(1);
      expect(srcsNaming(r, FONT)).toHaveLength(1);
    });

    it.each(REASONS)('%s: an inline module\'s static import of the address is mapped to null, and its text stays as written', async (why) => {
      const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">import * as T from '${THREE}';\n`
        + `import { FontLoader } from '${FONT}';</script></body></html>`, failing(why, ['build/three.module.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(r, THREE)).toBe(true);
      expect(isBlocked(r, FONT)).toBe(false);
      expect([...r.out.querySelectorAll('script[type=module]')].map((s) => s.textContent).join('\n')).toContain(`from '${THREE}'`);
    });

    it.each(REASONS)('%s: a literal dynamic import() of the address is mapped to null', async (why) => {
      const r = await listedRun(`<!doctype html><html><head></head><body><script>window.go = () => import('${THREE}');\n`
        + `window.font = () => import('${FONT}');</script></body></html>`, failing(why, ['build/three.module.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(r, THREE)).toBe(true);
      expect(isBlocked(r, FONT)).toBe(false);
    });

    it.each(REASONS)('%s: an addon imported through the page\'s prefix is mapped to null by the bare name the page wrote', async (why) => {
      const r = await listedRun(`<!doctype html><html><head>${DESIGN_MAP}</head><body><script type="module">\n`
        + "import * as THREE from 'three';\nimport { OrbitControls } from 'three/addons/controls/OrbitControls.js';\n"
        + "import { FontLoader } from 'three/addons/loaders/FontLoader.js';</script></body></html>", failing(why, [ORBIT]));
      expect(builtRow(r, ORBIT_URL).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(builtRow(r, FONT).verdict).toMatchObject({ v: 'external' });
      expect(isBlocked(r, 'three/addons/controls/OrbitControls.js')).toBe(true);
      // The unlisted addon through the same prefix is the reader's to confirm: not blocked, resolved by the page's prefix.
      expect(isBlocked(r, 'three/addons/loaders/FontLoader.js')).toBe(false);
      expect(importsOf(r)['three/addons/']).toBe(`${CDN}/three@0.185.1/examples/jsm/`);
      // three.js itself is held, so the page's own name for it stands.
      expect(importsOf(r).three?.startsWith(JS)).toBe(true);
    });

    it.each(REASONS)('%s: a literal dynamic import() of the addon by its bare name through the prefix is mapped to null by that name', async (why) => {
      const r = await listedRun(`<!doctype html><html><head>${DESIGN_MAP}</head><body><script type="module">`
        + `const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');</script></body></html>`, failing(why, [ORBIT]));
      expect(builtRow(r, ORBIT_URL).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(r, 'three/addons/controls/OrbitControls.js')).toBe(true);
    });

    it.each(REASONS)('%s: the page\'s own map entry for a failed listed address is not written, so its name resolves to nothing', async (why) => {
      const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}","font":"${FONT}"}}</script></head>`
        + "<body><script type=\"module\">import * as T from 'three';</script></body></html>", failing(why, ['build/three.module.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      const imports = importsOf(r);
      expect(imports.three ?? null).toBeNull();
      expect(Object.values(imports)).not.toContain(THREE);
      expect(imports.font).toBe(FONT);
    });

    it.each(REASONS)('%s: a sibling module\'s static import of the address is mapped to null, and a classic sibling\'s dynamic import too', async (why) => {
      const module = await listedRun('<!doctype html><html><head><script type="module" src="./m.js"></script></head><body></body></html>', {
        ...failing(why, ['build/three.module.min.js']), files: { 'm.js': `import * as T from '${THREE}';\nexport { T };\n` },
      });
      expect(builtRow(module, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(module, THREE)).toBe(true);
      const classic = await listedRun(SIBLING_PAGE, { ...failing(why, ['build/three.module.min.js']), files: SIBLING });
      expect(builtRow(classic, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(classic, THREE)).toBe(true);
    });

    it('a block the cap cannot hold is the cut: the row is skipped over-budget, as a listed row\'s write is', async () => {
      // The block is charged as any build entry is (a new map, its key and `null`), so a page that fits only without it is cut.
      const html = (pad: number): string => `<!doctype html><html><head></head><body><!--${'x'.repeat(pad)}--><script type="module">import * as T from '${THREE}';</script></body></html>`;
      const fits = await listedRun(html(0), failing('load', ['build/three.module.min.js']));
      expect(isBlocked(fits, THREE)).toBe(true);
      const fitsChars = fits.build.ok ? fits.build.page.length : 0;
      const over = await listedRun(html(MOCKUP_MAX_SRCDOC_CHARS - fitsChars + 50), failing('load', ['build/three.module.min.js']));
      if (!over.build.ok) throw new Error('the build was refused');
      expect(builtRow(over, THREE).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
      expect(isBlocked(over, THREE)).toBe(false);
      // The reference then stands unblocked, so with scripts run the page is not framed at all (`loaderUnfit`).
      expect(loaderUnfit(over.result.plan.rows, over.build.plan.rows)).toBe('page');
      expect(over.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
    }, 120_000); // a page of the cap's own size, a few seconds a build

    // Closeout wave 115 (calls 4452 and 4477): the forms the rule above covers beyond a `src` and a read import, each for both
    // reasons with a control where nothing failed, and the forms outside it that keep their elements.
    type Run = Awaited<ReturnType<typeof listedRun>>;
    /** The elements of kind `tag` in the built page with an attribute (any namespace) whose value is exactly `address`. */
    const naming = (r: Run, address: string, tag: string): Element[] =>
      [...r.out.querySelectorAll(tag)].filter((el) => [...el.attributes].some((a) => a.value === address));
    const rowsNaming = (r: Run, raw: string) => (r.build.ok ? r.build.plan.rows : []).filter((x) => x.ref.raw === raw);

    // F1: an SVG `script`'s `href` or `xlink:href` is a reference the browser fetches once the host is confirmed.
    const SVG_FORMS = [
      ['href', (a: string): string => `<svg><script href="${a}"></script></svg>`],
      ['xlink:href', (a: string): string => `<svg xmlns:xlink="http://www.w3.org/1999/xlink"><script xlink:href="${a}"></script></svg>`],
    ] as const;

    it.each(REASONS)('%s: an SVG <script> naming a failed listed address by href or by xlink:href loses that attribute', async (why) => {
      for (const [form, svg] of SVG_FORMS) {
        const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body>${svg(CHART)}</body></html>`,
          failing(why, ['dist/chart.umd.min.js']));
        expect(builtRow(r, CHART).verdict, form).toMatchObject({ v: 'listed-failed', why });
        expect(naming(r, CHART, '*'), form).toEqual([]);
        // Only the attribute goes: the element, and so the page's markup, stays.
        expect(r.out.querySelectorAll('svg script'), form).toHaveLength(1);
      }
    });

    it.each(SVG_FORMS)('control, %s: the same file not failed keeps its SVG <script> attribute as written', async (form, svg) => {
      const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body>${svg(CHART)}</body></html>`, { extra: HOST });
      expect(builtRow(r, CHART).verdict).toMatchObject({ v: 'listed' });
      expect(naming(r, CHART, 'svg script'), form).toHaveLength(1);
    });

    // F2: a `link` that is not a stylesheet is kept as written (the census still lists it), so its request would leave.
    const LINKS = `<link rel="modulepreload" href="${THREE}"><link rel="preload" as="script" href="${CHART}"><link rel="prefetch" href="${CHART}">`;
    const LINK_PAGE = `<!doctype html><html><head><script src="${CHART}"></script><script type="module" src="${THREE}"></script>${LINKS}`
      + `<link rel="preload" as="script" href="${PLUGIN}"></head><body></body></html>`;

    it.each(REASONS)('%s: a modulepreload, a preload as script and a prefetch link naming a failed listed address are removed', async (why) => {
      const r = await listedRun(LINK_PAGE, failing(why, ['dist/chart.umd.min.js', 'build/three.module.min.js']));
      expect(builtRow(r, CHART).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(naming(r, THREE, 'link')).toEqual([]);
      expect(naming(r, CHART, 'link')).toEqual([]);
      // An unlisted address's link is the reader's to confirm: it stays as written.
      expect(naming(r, PLUGIN, 'link')).toHaveLength(1);
      expect(r.out.querySelectorAll('link')).toHaveLength(1);
    });

    it.each(REASONS)('%s: a file that failed as an import of another listed file loses a link and an SVG <script> attribute naming it', async (why) => {
      // three.js's module imports its core file; the core fails, so the module's row is listed-failed with the core's word, and the
      // core itself, named by no row of its own, is blocked through the loader's own record.
      const CORE = `${CDN}/three@0.185.1/build/three.core.min.js`;
      const r = await listedRun(`<!doctype html><html><head><script type="module" src="${THREE}"></script><link rel="modulepreload" href="${CORE}">`
        + `</head><body><svg><script href="${CORE}"></script></svg></body></html>`, failing(why, ['build/three.core.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(naming(r, CORE, '*')).toEqual([]);
      expect(r.out.querySelectorAll('svg script')).toHaveLength(1);
    });

    it('control: the same links with nothing failed stay as written', async () => {
      const r = await listedRun(LINK_PAGE, { extra: HOST });
      expect(builtRow(r, CHART).verdict).toMatchObject({ v: 'listed' });
      expect(naming(r, THREE, 'link')).toHaveLength(1);
      expect(naming(r, CHART, 'link')).toHaveLength(2);
      expect(r.out.querySelectorAll('link')).toHaveLength(4);
    });

    // Fix round 2 (call 4477), F1: every `link` naming a failed listed address goes, whatever its rel list holds. A stylesheet
    // link keeps its census row, which reads `listed-failed`, since its element is gone.
    const STYLE_LINKS = [
      ['stylesheet', `<link rel="stylesheet" href="${CHART}">`],
      ['stylesheet modulepreload', `<link rel="stylesheet modulepreload" href="${CHART}">`],
      [' Stylesheet preload', `<link rel=" Stylesheet preload" as="script" href="${CHART}">`],
    ] as const;
    const styleRows = (r: Run, raw: string) => rowsNaming(r, raw).filter((x) => x.ref.kind === 'css');
    const stylePage = (link: string): string =>
      `<!doctype html><html><head><script src="${CHART}"></script>${link}<script src="${PLUGIN}"></script></head><body></body></html>`;

    it.each(REASONS)('%s: a link whose rel list holds stylesheet, alone or with a preload, naming a failed listed address is removed, its row listed-failed', async (why) => {
      for (const [rel, link] of STYLE_LINKS) {
        const r = await listedRun(stylePage(link), failing(why, ['dist/chart.umd.min.js']));
        expect(naming(r, CHART, 'link'), rel).toEqual([]);
        expect(styleRows(r, CHART).map((x) => x.verdict.v), rel).toEqual(['listed-failed']);
      }
    });

    it('control: the same stylesheet links with nothing failed stay as written, their rows external', async () => {
      for (const [rel, link] of STYLE_LINKS) {
        const r = await listedRun(stylePage(link), { extra: HOST });
        expect(naming(r, CHART, 'link'), rel).toHaveLength(1);
        expect(styleRows(r, CHART).map((x) => x.verdict.v), rel).toEqual(['external']);
      }
    });

    // F2: a `link` and an SVG `script` are resolved as a browser resolves them, and a browser drops the `#fragment` before it
    // requests the file, so the fragment is dropped before the address is recognised.
    const FRAGMENT_LINK = `<!doctype html><html><head><script type="module" src="${THREE}"></script><link rel="modulepreload" href="${THREE}#x"></head>`
      + '<body></body></html>';
    const FRAGMENT_SVG = `<!doctype html><html><head><script src="${CHART}"></script></head><body><svg><script href="${CHART}#x"></script></svg>`
      + `<svg xmlns:xlink="http://www.w3.org/1999/xlink"><script xlink:href="${CHART}#x"></script></svg></body></html>`;

    it.each(REASONS)('%s: a modulepreload link naming a failed listed address with #x is removed', async (why) => {
      const r = await listedRun(FRAGMENT_LINK, failing(why, ['build/three.module.min.js']));
      expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(naming(r, `${THREE}#x`, 'link')).toEqual([]);
    });

    it.each(REASONS)('%s: an SVG <script> naming a failed listed address with #x by href or xlink:href loses that attribute', async (why) => {
      const r = await listedRun(FRAGMENT_SVG, failing(why, ['dist/chart.umd.min.js']));
      expect(builtRow(r, CHART).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(naming(r, `${CHART}#x`, '*')).toEqual([]);
      expect(r.out.querySelectorAll('svg script')).toHaveLength(2);
    });

    it('control: the same link and SVG <script>s with #x and nothing failed stay as written', async () => {
      const link = await listedRun(FRAGMENT_LINK, { extra: HOST });
      expect(naming(link, `${THREE}#x`, 'link')).toHaveLength(1);
      const svg = await listedRun(FRAGMENT_SVG, { extra: HOST });
      expect(naming(svg, `${CHART}#x`, 'svg script')).toHaveLength(2);
    });

    // F3 of fix round 2: a reference that cannot run or preload the file (an image, an SVG image) keeps its element, so its row
    // stays `external` and Export answers for it as main does.
    const IMAGE_PAGE = `<!doctype html><html><head><script src="${CHART}"></script></head><body><img src="${CHART}">`
      + `<svg><image href="${CHART}"></image></svg></body></html>`;
    const exportAlt = (html: string, r: Run): string | null => {
      const parsed = parseMockup(html);
      if (!parsed.ok) throw new Error('refused by the pre-scan');
      const snap = buildMockupSnapshot(parsed.doc, r.result);
      return new DOMParser().parseFromString(snap.html, 'text/html').querySelector('img')?.getAttribute('alt') ?? null;
    };

    it.each(REASONS)('%s: an <img> and an SVG <image> naming a failed listed address keep their elements and rows external; Export answers external', async (why) => {
      const r = await listedRun(IMAGE_PAGE, failing(why, ['dist/chart.umd.min.js']));
      expect(builtRow(r, CHART).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(rowsNaming(r, CHART).filter((x) => x.ref.kind === 'image').map((x) => x.verdict.v)).toEqual(['external', 'external']);
      expect(r.result.plan.rows.filter((x) => x.ref.kind === 'image').map((x) => x.verdict.v)).toEqual(['external', 'external']);
      expect(naming(r, CHART, 'img')).toHaveLength(1);
      expect(naming(r, CHART, 'image')).toHaveLength(1);
      expect(exportAlt(IMAGE_PAGE, r)).toBe(EXPORT_MISSING_SENTENCE.external);
    });

    it('control: the same image page with nothing failed: rows external, elements kept, Export answers external', async () => {
      const r = await listedRun(IMAGE_PAGE, { extra: HOST });
      expect(rowsNaming(r, CHART).filter((x) => x.ref.kind === 'image').map((x) => x.verdict.v)).toEqual(['external', 'external']);
      expect(naming(r, CHART, 'img')).toHaveLength(1);
      expect(exportAlt(IMAGE_PAGE, r)).toBe(EXPORT_MISSING_SENTENCE.external);
    });

    // F3: a listed address named as the other kind is `external` while nothing failed (Chart.js's and D3's UMD builds also run as
    // modules, so a browser may run it), and once the same file has failed the loader makes it `listed-failed` too.
    const offeredJsdelivr = (r: Run) => originsOf(r.result.plan.rows, [], 'console.example').offered.filter((o) => o.origin === 'https://cdn.jsdelivr.net');

    it.each(REASONS)('%s: a classic file imported as a module, after the same file failed as a classic script, is mapped to null and not offered', async (why) => {
      const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body><script type="module">import '${CHART}';</script></body></html>`,
        failing(why, ['dist/chart.umd.min.js']));
      expect(r.result.plan.rows.map((x) => x.verdict.v)).toEqual(['listed-failed', 'listed-failed']);
      expect(rowsNaming(r, CHART).map((x) => x.verdict.v)).toEqual(['listed-failed', 'listed-failed']);
      expect(isBlocked(r, CHART)).toBe(true);
      expect(offeredJsdelivr(r)).toEqual([]);
    });

    it.each(REASONS)('%s: a module file named by a classic <script src>, after the same file failed as a module, is written empty and not offered', async (why) => {
      const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">import * as T from '${THREE}';</script>`
        + `<script src="${THREE}" integrity="sha384-k"></script></body></html>`, failing(why, ['build/three.module.min.js']));
      expect(r.result.plan.rows.map((x) => x.verdict.v)).toEqual(['listed-failed', 'listed-failed']);
      expect(rowsNaming(r, THREE).map((x) => x.verdict.v)).toEqual(['listed-failed', 'listed-failed']);
      expect(srcsNaming(r, THREE)).toEqual([]);
      expect(r.build.ok && r.build.page).not.toContain('sha384-k');
      // The element survives, written empty, and the import is blocked.
      expect([...r.out.querySelectorAll('script')].filter((s) => !s.hasAttribute('src') && !s.hasAttribute('type') && s.textContent === '')).toHaveLength(1);
      expect(isBlocked(r, THREE)).toBe(true);
      expect(offeredJsdelivr(r)).toEqual([]);
    });

    it.each(REASONS)('%s: a module <script src> of a classic file, after the same file failed as a classic script, is written empty', async (why) => {
      const r = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script><script type="module" src="${CHART}"></script></head><body></body></html>`,
        failing(why, ['dist/chart.umd.min.js']));
      expect(rowsNaming(r, CHART).map((x) => x.verdict.v)).toEqual(['listed-failed', 'listed-failed']);
      expect(srcsNaming(r, CHART)).toEqual([]);
      expect(offeredJsdelivr(r)).toEqual([]);
    });

    it('control: the same pages with nothing failed keep the mismatch row external, and offer the host', async () => {
      const chart = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body><script type="module">import '${CHART}';</script></body></html>`,
        { extra: HOST });
      expect(chart.result.plan.rows.map((x) => x.verdict.v)).toEqual(['listed', 'external']);
      expect(isBlocked(chart, CHART)).toBe(false);
      expect(offeredJsdelivr(chart)).toHaveLength(1);
      const three = await listedRun(`<!doctype html><html><head></head><body><script type="module">import * as T from '${THREE}';</script><script src="${THREE}"></script></body></html>`,
        { extra: HOST });
      expect(three.result.plan.rows.map((x) => x.verdict.v)).toEqual(['listed', 'external']);
      expect(srcsNaming(three, THREE)).toHaveLength(1);
      expect(offeredJsdelivr(three)).toHaveLength(1);
    });

    // F4(a): a module script whose text holds `<!--` has its static imports left as written and given no row of their own, so a
    // bare name that the page's prefix key resolves to a failed file would still resolve to the CDN. The block is written under the
    // bare name too. The file fails here through another reference, which names the address in full.
    const COMMENTED = "<script type=\"module\">/* <!-- */ import 'three/addons/controls/OrbitControls.js';</script>";

    it.each(REASONS)('%s: a bare name through the page\'s prefix that a commented module imports is mapped to null once the file failed, the prefix stays', async (why) => {
      const r = await listedRun(`<!doctype html><html><head>${DESIGN_MAP}</head><body><script type="module">import '${ORBIT_URL}';</script>`
        + `${COMMENTED}</body></html>`, failing(why, [ORBIT]));
      expect(builtRow(r, ORBIT_URL).verdict).toMatchObject({ v: 'listed-failed', why });
      expect(isBlocked(r, 'three/addons/controls/OrbitControls.js')).toBe(true);
      expect(importsOf(r)['three/addons/']).toBe(`${CDN}/three@0.185.1/examples/jsm/`);
      // A name through the prefix that no failed file resolves to is not blocked.
      expect(isBlocked(r, 'three/addons/loaders/FontLoader.js')).toBe(false);
    });

    it('control: the same page with nothing failed writes no null entry', async () => {
      const r = await listedRun(`<!doctype html><html><head>${DESIGN_MAP}</head><body><script type="module">import '${ORBIT_URL}';</script>`
        + `${COMMENTED}</body></html>`, { extra: HOST });
      expect(builtRow(r, ORBIT_URL).verdict).toMatchObject({ v: 'listed' });
      expect(Object.values(importsOf(r)).includes(null)).toBe(false);
      expect(isBlocked(r, 'three/addons/controls/OrbitControls.js')).toBe(false);
    });
  });

  it('integrity removed: no integrity on a substituted reference, none in the map for a replaced address, one for another stays', async () => {
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}"},`
      + `"integrity":{"${THREE}":"sha384-a","https://cdn.example/x.js":"sha384-b"}}</script>`
      + `<script type="module" src="${THREE}" integrity="sha384-c"></script>`
      + '<script src="https://cdn.example/y.js" integrity="sha384-d"></script></head><body></body></html>');
    expect(builtRow(r, THREE).verdict).toMatchObject({ v: 'listed' });
    const scripts = [...r.out.querySelectorAll('script[src]')];
    const three = scripts.find((s) => (s.getAttribute('src') ?? '').startsWith(JS));
    expect(three).toBeDefined();
    expect(three!.hasAttribute('integrity')).toBe(false);
    expect(scripts.find((s) => s.getAttribute('src') === 'https://cdn.example/y.js')?.getAttribute('integrity')).toBe('sha384-d');
    expect(r.map?.integrity).toEqual({ 'https://cdn.example/x.js': 'sha384-b' });
  });

  it('relative imports: three.module\'s ./three.core.min.js resolves through the frame\'s import map', async () => {
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}"}}</script></head>`
      + '<body><script type="module">import * as THREE from \'three\';</script></body></html>');
    const module = decodeJs(r.map?.imports.three);
    expect(module).toContain("from 'three/build/three.core.min.js'");
    expect(module).not.toContain('./three.core.min.js');
    expect(decodeJs(r.map?.imports['three/build/three.core.min.js'])).toBe(TEXTS['build/three.core.min.js']);
    // The core build is read because the module imports it, though the page never names it.
    expect(new Set(r.asked)).toEqual(new Set(['build/three.module.min.js', 'build/three.core.min.js']));
  });

  it('an addon imported through the prefix gets its bare three from the page\'s own entry, which is the listed module', async () => {
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}",`
      + `"three/addons/":"${CDN}/three@0.185.1/examples/jsm/"}}</script></head><body><script type="module">`
      + "import { OrbitControls } from 'three/addons/controls/OrbitControls.js';</script></body></html>");
    expect(Object.keys(r.map!.imports)).toEqual(['three', 'three/addons/', 'three/build/three.core.min.js', 'three/addons/controls/OrbitControls.js']);
    expect(r.map!.imports['three/addons/']).toBe(`${CDN}/three@0.185.1/examples/jsm/`);
    expect(decodeJs(r.map!.imports['three/addons/controls/OrbitControls.js'])).toBe(TEXTS['examples/jsm/controls/OrbitControls.js']);
  });

  // Closeout wave 115 (the open item of LIB-1's note): a literal dynamic import of a bare name through the page's prefix key. Its
  // argument is never rewritten, so the frame's import map gets an entry keyed by that bare name (an exact key beats the page's
  // prefix key), whose value is the console's copy, and no CDN origin is needed.
  const ORBIT = 'three/addons/controls/OrbitControls.js';
  const ORBIT_URL = `${CDN}/three@0.185.1/examples/jsm/controls/OrbitControls.js`;
  const PREFIX_MAP = `<script type="importmap">{"imports":{"three":"${THREE}","three/addons/":"${CDN}/three@0.185.1/examples/jsm/"}}</script>`;

  it('a literal dynamic import of a bare name through the prefix: the map gets an entry keyed by the name, the import stays as written', async () => {
    const r = await listedRun(`<!doctype html><html><head>${PREFIX_MAP}</head><body><script type="module">`
      + `const { OrbitControls } = await import('${ORBIT}');</script></body></html>`);
    expect(builtRow(r, ORBIT_URL).verdict).toEqual({ v: 'listed', file: file('examples/jsm/controls/OrbitControls.js') });
    expect(decodeJs(r.map!.imports[ORBIT])).toBe(TEXTS['examples/jsm/controls/OrbitControls.js']);
    // The page's own names stand beside it, and no entry is keyed by the address: the name is what the page wrote.
    expect(r.map!.imports['three/addons/']).toBe(`${CDN}/three@0.185.1/examples/jsm/`);
    expect(r.map!.imports.three?.startsWith(JS)).toBe(true);
    expect(r.map!.imports[ORBIT_URL]).toBeUndefined();
    expect([...r.out.querySelectorAll('script[type=module]')].map((s) => s.textContent).join('\n')).toContain(`import('${ORBIT}')`);
    expect(r.asked).toContain('examples/jsm/controls/OrbitControls.js');
  });

  it('a classic sibling script\'s dynamic import of the same bare name works too: the entry is keyed by the name, the sibling is unchanged', async () => {
    const app = `window.go = () => import('${ORBIT}');\n`;
    const r = await listedRun(`<!doctype html><html><head>${PREFIX_MAP}<script src="./app.js"></script></head><body></body></html>`, { files: { 'app.js': app } });
    expect(builtRow(r, ORBIT_URL).verdict).toEqual({ v: 'listed', file: file('examples/jsm/controls/OrbitControls.js') });
    expect(decodeJs(r.map!.imports[ORBIT])).toBe(TEXTS['examples/jsm/controls/OrbitControls.js']);
    expect(decodeJs([...r.out.querySelectorAll('script[src]')].map((s) => s.getAttribute('src') ?? undefined).find((s) => s?.startsWith(JS)))).toBe(app);
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBeNull();
  });

  it('a dynamic bare import the cap cannot hold is the cut: skipped over-budget, never module-depth, and the page fits', async () => {
    const big = `export class OrbitControls {}\n/*${'a'.repeat(MOCKUP_MAX_SRCDOC_CHARS)}*/\n`;
    const r = await listedRun(`<!doctype html><html><head>${PREFIX_MAP}</head><body><script type="module">`
      + `const { OrbitControls } = await import('${ORBIT}');</script></body></html>`, { texts: { ...TEXTS, 'examples/jsm/controls/OrbitControls.js': big } });
    expect(r.result.plan.rows.find((x) => x.ref.raw === ORBIT_URL)!.verdict).toMatchObject({ v: 'listed' });
    expect(builtRow(r, ORBIT_URL).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBe('page');
    expect(r.map!.imports[ORBIT]).toBeUndefined();
    expect(r.build.ok && r.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
  }, 120_000); // a page of the cap's own size, a few seconds a build

  it('a module whose import did not check is not written, and says the import\'s word', async () => {
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}"}}</script></head><body></body></html>`, {
      wrong: ['build/three.core.min.js'],
    });
    expect(builtRow(r, THREE).verdict).toEqual({ v: 'listed-failed', file: file('build/three.module.min.js'), why: 'digest' });
    expect(r.map?.imports).toEqual({});
  });

  it('listed text is charged: a page that fits alone, with too little room left for Chart.js, keeps it out, and loaderUnfit says page', async () => {
    const html = `<!doctype html><html><head><script src="${CHART}"></script></head><body></body></html>`;
    const fits = await listedRun(html);
    expect(builtRow(fits, CHART).verdict).toMatchObject({ v: 'listed' });
    expect(loaderUnfit(fits.result.plan.rows, fits.build.plan.rows)).toBeNull();
    const big = 'x'.repeat(MOCKUP_MAX_SRCDOC_CHARS);
    const over = await listedRun(html, { texts: { ...TEXTS, 'dist/chart.umd.min.js': big } });
    expect(over.build.ok).toBe(true);
    expect(builtRow(over, CHART).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(loaderUnfit(over.result.plan.rows, over.build.plan.rows)).toBe('page');
    expect(over.build.ok && over.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
    expect([...over.out.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))).toContain(CHART);
  });

  it('a listed module both a page src and imported is charged for each write', async () => {
    // A module whose data: URL is about 0.8 of the cap: one write fits, a second does not.
    const text = `export const X = 1;\n/*${'a'.repeat(Math.floor(MOCKUP_MAX_SRCDOC_CHARS * 0.6))}*/\n`;
    const r = await listedRun(`<!doctype html><html><head><script type="module" src="${THREE}"></script></head><body>`
      + `<script type="module">import * as T from '${THREE}';</script></body></html>`, { texts: { ...TEXTS, 'build/three.module.min.js': text } });
    if (!r.build.ok) throw new Error('the build was refused');
    expect(r.build.plan.rows.map((x) => x.verdict.v)).toEqual(['listed', 'skipped']);
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBe('page');
    expect(r.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
  });

  // LIB-1 fix round 1 (F1): a classic sibling script (a relative src, no module type) that takes a listed module by a literal
  // dynamic import. The sibling is written as its bytes, as before; the frame's import map names the address.
  const SIBLING = { 'app.js': `window.go = () => import('${THREE}');\n` };
  const SIBLING_PAGE = '<!doctype html><html><head><script src="./app.js"></script></head><body></body></html>';

  it('a classic sibling\'s import() of a listed module: the planner and the build both say listed, and the map names the address', async () => {
    const r = await listedRun(SIBLING_PAGE, { files: SIBLING });
    const three = file('build/three.module.min.js');
    expect(r.result.plan.rows.find((x) => x.ref.raw === THREE)!.verdict).toEqual({ v: 'listed', file: three });
    expect(builtRow(r, THREE).verdict).toEqual({ v: 'listed', file: three });
    // The entry is the checked module, its own import rewritten to the core build's entry, which is written too.
    expect(decodeJs(r.map?.imports[THREE])).toContain("from 'three/build/three.core.min.js'");
    expect(decodeJs(r.map?.imports['three/build/three.core.min.js'])).toBe(TEXTS['build/three.core.min.js']);
    // The sibling itself is unchanged: inline, its bytes as written, the argument still the address.
    expect(builtRow(r, './app.js').verdict).toMatchObject({ v: 'inline' });
    const src = r.out.querySelector('script[src]')?.getAttribute('src') ?? undefined;
    expect(decodeJs(src)).toBe(SIBLING['app.js']);
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBeNull();
  });

  it('a classic sibling\'s listed import the cap cannot hold is the cap\'s cut: skipped over-budget, never module-depth', async () => {
    const big = `export const X = 1;\n/*${'a'.repeat(MOCKUP_MAX_SRCDOC_CHARS)}*/\n`;
    const r = await listedRun(SIBLING_PAGE, { files: SIBLING, texts: { ...TEXTS, 'build/three.module.min.js': big } });
    expect(r.result.plan.rows.find((x) => x.ref.raw === THREE)!.verdict).toMatchObject({ v: 'listed' });
    expect(builtRow(r, THREE).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(builtRow(r, './app.js').verdict).toMatchObject({ v: 'inline' });
    expect(r.map).toBeNull();
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBe('page');
    expect(r.build.ok && r.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
  });

  it('a classic sibling refused because the cut came before it: its listed import still reads the cap\'s word, never module-depth', async () => {
    // LIB-1 fix round 2: Chart.js's text alone fills the cap, so the cut is set before the sibling is reached and the
    // sibling itself is refused. The cut must come from a listed text: a sibling over the asset budget is cut at plan time.
    const html = `<!doctype html><html><head><script src="${CHART}"></script><script src="./app.js"></script></head><body></body></html>`;
    const r = await listedRun(html, { files: SIBLING, texts: { ...TEXTS, 'dist/chart.umd.min.js': 'x'.repeat(MOCKUP_MAX_SRCDOC_CHARS) } });
    expect(r.result.plan.rows.find((x) => x.ref.raw === THREE)!.verdict).toMatchObject({ v: 'listed' });
    expect(builtRow(r, CHART).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(builtRow(r, THREE).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    // The sibling's own row: refused with the cut's word too (closeout wave 115, LIB-1 review 3, F1).
    expect(builtRow(r, './app.js').verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(loaderUnfit(r.result.plan.rows, r.build.plan.rows)).toBe('page');
  });

  it('a listed module named by the page\'s own map entry is charged: with too little room left it is cut, and the page fits', async () => {
    // LIB-1 fix round 1 (F2): the entry's rewrite is the only place that module's data: URL joins the running total.
    const html = `<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}"}}</script></head><body></body></html>`;
    const fits = await listedRun(html);
    expect(builtRow(fits, THREE).verdict).toMatchObject({ v: 'listed' });
    const big = `export const X = 1;\n/*${'a'.repeat(MOCKUP_MAX_SRCDOC_CHARS)}*/\n`;
    const over = await listedRun(html, { texts: { ...TEXTS, 'build/three.module.min.js': big } });
    if (!over.build.ok) throw new Error('the build was refused');
    expect(builtRow(over, THREE).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(loaderUnfit(over.result.plan.rows, over.build.plan.rows)).toBe('page');
    expect(over.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
    expect(over.map?.imports.three).toBeUndefined();
  });

  it('a page whose own map gives the library\'s name to something else: the import keeps the address, the map names it, the page\'s entry stands', async () => {
    // Closeout wave 115 (LIB-1 review 1, F10): the branch of `listedUse` for a name the page's map already holds for another file.
    const other = 'https://cdn.example/not-listed/three.js';
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"${other}"}}</script></head>`
      + `<body><script type="module">import * as T from '${THREE}';</script></body></html>`);
    expect(builtRow(r, THREE).verdict).toEqual({ v: 'listed', file: file('build/three.module.min.js') });
    const script = [...r.out.querySelectorAll('script[type=module]')].map((s) => s.textContent).join('\n');
    expect(script).toContain(`import * as T from '${THREE}'`);
    expect(script).not.toContain("from 'three'");
    expect(r.map!.imports[THREE]?.startsWith(JS)).toBe(true);
    expect(r.map!.imports.three).toBe(other);
  });

  // The Mermaid front module (the coordinator's ruling of 2026-12-05 on Mermaid's defaults).
  it('Mermaid: the page\'s address names the front module and the checked build sits under the second key: both entries', async () => {
    const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">import mermaid from '${MERMAID_UNPKG}';</script></body></html>`);
    expect(builtRow(r, MERMAID_UNPKG).verdict).toMatchObject({ v: 'listed' });
    expect(Object.keys(r.map!.imports).sort()).toEqual([MOCKUP_MERMAID_BUILD_KEY, MERMAID_NAME].sort());
    expect(decodeJs(r.map!.imports[MERMAID_NAME])).toBe(MOCKUP_MERMAID_FRONT);
    expect(decodeJs(r.map!.imports[MOCKUP_MERMAID_BUILD_KEY])).toBe(TEXTS['mermaid/mermaid.mjs']);
    // The page's import is rewritten to the module's name; its spelling of the address is gone from the script.
    const script = [...r.out.querySelectorAll('script[type=module]')].map((s) => s.textContent).join('\n');
    expect(script).toContain(`import mermaid from '${MERMAID_NAME}'`);
  });

  it('Mermaid: when the build\'s digest does not check, exactly one entry is written, the null block of the address, and the reference is listed-failed', async () => {
    const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">import mermaid from '${MERMAID_UNPKG}';</script></body></html>`, {
      wrong: ['mermaid/mermaid.mjs'],
    });
    expect(builtRow(r, MERMAID_UNPKG).verdict).toEqual({ v: 'listed-failed', file: file('mermaid/mermaid.mjs'), why: 'digest' });
    // The only entry is the block of the address the page wrote (F5): null, so nothing resolves to it.
    expect(r.map).toEqual({ imports: { [MERMAID_UNPKG]: null } });
    expect(r.build.ok && r.build.page).not.toContain(MOCKUP_MERMAID_BUILD_KEY);
    expect([...r.out.querySelectorAll('script[type=module]')].map((s) => s.textContent).join('\n')).toContain(MERMAID_UNPKG);
  });

  it('Mermaid: a build too large for the frame writes neither entry, so the front module never stands without its build', async () => {
    const big = `const m = {};\nexport { m as default };\n/*${'b'.repeat(MOCKUP_MAX_SRCDOC_CHARS)}*/\n`;
    const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">import mermaid from '${MERMAID_UNPKG}';</script></body></html>`, {
      texts: { ...TEXTS, 'mermaid/mermaid.mjs': big },
    });
    expect(builtRow(r, MERMAID_UNPKG).verdict).toEqual({ v: 'skipped', why: 'over-budget' });
    expect(r.map).toBeNull();
    expect(r.build.ok && r.build.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
  });

  it('Mermaid: a page map entry and a dynamic import of its address both name the front module', async () => {
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"mermaid":"${MERMAID_NAME}"}}</script></head>`
      + `<body><script type="module">import mermaid from 'mermaid'; const m2 = () => import('${MERMAID_UNPKG}');</script></body></html>`);
    expect(decodeJs(r.map!.imports.mermaid)).toBe(MOCKUP_MERMAID_FRONT);
    expect(decodeJs(r.map!.imports[MERMAID_UNPKG])).toBe(MOCKUP_MERMAID_FRONT);
    expect(decodeJs(r.map!.imports[MOCKUP_MERMAID_BUILD_KEY])).toBe(TEXTS['mermaid/mermaid.mjs']);
    // The build is written once, whatever the number of names the front module has.
    // (The front module is base64 in its data: URL, so the key's one plain spelling is the map's own entry.)
    expect((r.build.ok ? r.build.page : '').split(MOCKUP_MERMAID_BUILD_KEY)).toHaveLength(2);
  });

  it('Mermaid: the second key is equalled by no listed address, and no page asset can take it', async () => {
    for (const f of LISTED_FILES) {
      expect(f.mapName).not.toBe(MOCKUP_MERMAID_BUILD_KEY);
      for (const s of f.spellings) expect(`${CDN}/${f.library}@${f.version}/${s}`).not.toBe(MOCKUP_MERMAID_BUILD_KEY);
    }
    const files: Record<string, string> = {};
    for (let i = 0; i < 12; i += 1) files[`m${i}.js`] = `export default ${i};\n`;
    const imports = Object.keys(files).map((p, i) => `import v${i} from './${p}';`).join('\n');
    const r = await listedRun(`<!doctype html><html><head></head><body><script type="module">${imports}\nimport mermaid from '${MERMAID_UNPKG}';</script></body></html>`, { files });
    const keys = Object.keys(r.map!.imports);
    expect(keys.filter((k) => k.startsWith(MOCKUP_MODULE_ID_PREFIX) && k !== MOCKUP_MERMAID_BUILD_KEY)).toHaveLength(12);
    expect(keys.filter((k) => k === MOCKUP_MERMAID_BUILD_KEY)).toHaveLength(1);
    expect(decodeJs(r.map!.imports[MOCKUP_MERMAID_BUILD_KEY])).toBe(TEXTS['mermaid/mermaid.mjs']);
  });

  it('Mermaid: a page whose own map names the second key does not take it: the build\'s entry wins', async () => {
    // LIB-1 fix round 1 (F6).
    const r = await listedRun(`<!doctype html><html><head><script type="importmap">{"imports":{"${MOCKUP_MERMAID_BUILD_KEY}":`
      + '"https://cdn.example/other.js"}}</script></head><body><script type="module">'
      + `import mermaid from '${MERMAID_UNPKG}';</script></body></html>`);
    expect(builtRow(r, MERMAID_UNPKG).verdict).toMatchObject({ v: 'listed' });
    expect(decodeJs(r.map!.imports[MOCKUP_MERMAID_BUILD_KEY])).toBe(TEXTS['mermaid/mermaid.mjs']);
    expect(decodeJs(r.map!.imports[MERMAID_NAME])).toBe(MOCKUP_MERMAID_FRONT);
    expect(Object.values(r.map!.imports)).not.toContain('https://cdn.example/other.js');
  });

  // Task LIB.3: the three.js builder is chosen by the plan.
  it('chosen by the plan: the three.js policy only when a listed three.js row is in the plan', async () => {
    const pageOf = (r: Awaited<ReturnType<typeof listedRun>>): string => (r.build.ok ? r.build.page : '');
    const extra = ['https://cdn.example' as HttpsOrigin];
    const three = `<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE}"}}</script></head><body></body></html>`;
    for (const x of [[], extra]) {
      const r = await listedRun(three, { extra: x });
      expect(pageOf(r).startsWith(metaFor(mockupCspWithThree(x)) + MOCKUP_CLICK_GUARD)).toBe(true);
    }
    const chart = await listedRun(`<!doctype html><html><head><script src="${CHART}"></script></head><body></body></html>`, { extra });
    expect(pageOf(chart).startsWith(metaFor(mockupCsp(extra)) + MOCKUP_CLICK_GUARD)).toBe(true);
    // An unlisted three.js version is an external row, not listed: the page keeps the base policy.
    const other = await listedRun(three.replace('three@0.185.1', 'three@0.184.0'));
    expect(other.plan.rows.map((r) => r.verdict.v)).toEqual(['external']);
    expect(pageOf(other).startsWith(metaFor(MOCKUP_CSP) + MOCKUP_CLICK_GUARD)).toBe(true);
    expect(pageOf(other)).not.toContain('connect-src');
  });

  it('Mermaid: the front module\'s text is pinned, and its length is the derived constant', () => {
    expect(MOCKUP_MERMAID_FRONT).toBe(
      "import m from '#mockup/mermaid-build';\n"
      + "const fill = (o) => { const c = o ?? {}; return { ...c, layout: c.layout ?? 'dagre', state: { ...(c.state ?? {}), layout: c.state?.layout ?? 'dagre' } }; };\n"
      + 'm.initialize(fill({}));\n'
      + 'm.startOnLoad = true;\n'
      + 'const initialize = (o) => m.initialize(fill(o));\n'
      + "export default new Proxy(m, { get: (t, k) => (k === 'initialize' ? initialize : Reflect.get(t, k)) });\n",
    );
    expect(MOCKUP_MERMAID_FRONT_CHARS).toBe(MOCKUP_MERMAID_FRONT.length);
    expect(MOCKUP_MERMAID_FRONT).not.toMatch(/</);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Interactive pages plan, M2a.3 (design 2026-12-04 §3.3 "Budget", §4.1, §7.2, §8 row T5; mutation rows M2-M18 and M2-M19): a
// scripted build given an opening writes the frame's helper as the first element of the page's head, charged in the build's
// base; a seed is written by `scriptJson` alone.
describe('M2a.3: the memory helper written into the page', () => {
  const NONCE = '0123456789abcdef0123456789abcdef';
  const KEEP: KeepOpening = {
    mode: 'keep',
    target: { kind: 'project', project: 'project-a', view: ':default', section: 'specs', path: 'm.html' },
    place: { kind: 'default', servedRef: 'abc123', servedVia: 'main' },
    seed: { nonce: NONCE, epoch: 2, revision: 7, values: [['a', '{"n":1}', 3], ['b', '"two"', 7]] },
  };
  const READ_ONLY: MemoryOpening = { mode: 'read-only', seed: { nonce: NONCE, epoch: 2, revision: 7, values: [['a', '1', 3]] } };
  const NONE: MemoryOpening = { mode: 'none' };
  const PREFIX = (): string => metaFor(MOCKUP_CSP) + MOCKUP_CLICK_GUARD + '<!doctype html>';
  const comment = (chars: number): string => `<!--${'x'.repeat(Math.max(0, chars - 7))}-->`;
  const SCRIPT_WRAP = '<script></script>'.length;

  /** The page through the real pipeline, as the viewer runs it, built for `scripted` with `memory`. */
  async function memoryBuild(html: string, memory?: MemoryOpening, scripted = true, files: Record<string, string> = {}) {
    const parsed = parseMockup(html);
    if (!parsed.ok) throw new Error('refused by the pre-scan');
    const ctx = ctxOf(Object.entries(files).map(([p, t]) => sized(p, enc(t).byteLength)));
    const { plan } = planMockupPage(parsed.doc, PAGE_BASE, ctx);
    const result = await loadMockupAssets(plan, fakeReader(files).reader, signal());
    const build = buildMockupSrcdoc(parsed.doc, result, [], scripted, memory);
    const page = build.ok ? build.page : '';
    return { build, page, out: new DOMParser().parseFromString(page, 'text/html') };
  }
  const FETCHER = '<!doctype html><html><head><script>fetch(\'data.json\');</script></head><body><p>x</p></body></html>';
  const scriptsOf = (d: Document): string[] => [...d.querySelectorAll('script')].map((s) => s.textContent ?? '');

  it('helper on every given opening: written as the head\'s first element, after the unchanged prefix and before the fetch shim', async () => {
    for (const memory of [KEEP, READ_ONLY, NONE]) {
      const r = await memoryBuild(FETCHER, memory, true, { 'data.json': '{}' });
      const text = memoryHelperScript(memory);
      expect(r.page.startsWith(PREFIX())).toBe(true);
      expect(r.page.slice(PREFIX().length)).toMatch(/^<html[^>]*><head><script>/);
      const afterPrefix = r.page.slice(PREFIX().length);
      const open = afterPrefix.indexOf('<script>') + '<script>'.length;
      expect(afterPrefix.slice(open).startsWith(MEMORY_HELPER_MARK)).toBe(true);
      expect(afterPrefix.slice(open, open + text.length)).toBe(text);
      expect(afterPrefix.indexOf(MEMORY_HELPER_MARK)).toBeLessThan(afterPrefix.indexOf(MOCKUP_FETCH_SHIM_MARK));
      // The click guard is the page's first script, then the helper, then the fetch shim, then the page's own.
      const scripts = scriptsOf(r.out);
      expect(scripts[0]).toBe(MOCKUP_CLICK_GUARD.slice('<script>'.length, -'</script>'.length));
      expect(scripts[1]).toBe(text);
      expect(scripts[2]!.startsWith(MOCKUP_FETCH_SHIM_MARK)).toBe(true);
      expect(scripts).toHaveLength(4);
    }
    // The none opening carries no seed, and the others carry theirs.
    expect(memoryHelperScript(NONE)).toContain('"s":null');
    expect(memoryHelperScript(KEEP)).toContain(NONCE);
  });

  it('helper on every given opening: a build given none writes no helper, as on main, and a static build given one writes none', async () => {
    const plain = await memoryBuild(FETCHER, undefined, true, { 'data.json': '{}' });
    expect(plain.page).not.toContain(MEMORY_HELPER_MARK);
    for (const memory of [KEEP, READ_ONLY, NONE]) {
      const staticBuild = await memoryBuild(FETCHER, memory, false, { 'data.json': '{}' });
      expect(staticBuild.page).toBe(plain.page);
    }
    // The same page with no sibling to fetch: the helper is the head's first script after the guard.
    const bare = await memoryBuild('<!doctype html><html><head></head><body></body></html>', NONE);
    expect(scriptsOf(bare.out)).toEqual([MOCKUP_CLICK_GUARD.slice('<script>'.length, -'</script>'.length), memoryHelperScript(NONE)]);
  });

  describe('the helper and seed are charged (review 5052 F3)', () => {
    const CAP = MOCKUP_MAX_SRCDOC_CHARS;
    const html = (pad: string): string => `<!doctype html><html><head></head><body>${pad}<p>x</p></body></html>`;
    /** A page whose build with no opening is exactly `length` characters. */
    async function pageOfLength(length: number): Promise<string> {
      const empty = await memoryBuild(html(comment(7)));
      if (!empty.build.ok) throw new Error('the build was refused');
      return html(comment(7 + length - empty.page.length));
    }

    // Carried finding 13 of wave M2b, decided: nothing reserves the helper's room. A page within the helper's characters of the
    // cap builds with no opening (static, or before Run scripts) and is `too-large` once a scripted build gives it one, which the
    // walls view shows as its page-cap sentence (`mockup-view`). This case pins both halves.
    it('a page that fits alone, by less than its helper, answers too-large whole when given the opening, its chars counting the helper and the seed', async () => {
      const page = await pageOfLength(CAP - 10);
      const alone = await memoryBuild(page);
      expect(alone.build.ok && alone.page.length).toBe(CAP - 10);
      for (const memory of [KEEP, READ_ONLY, NONE]) {
        const r = await memoryBuild(page, memory);
        const charge = memoryHelperScript(memory).length + SCRIPT_WRAP;
        expect(r.build.ok).toBe(false);
        expect(r.build).toMatchObject({ ok: false, why: 'too-large', chars: CAP - 10 + charge, cap: CAP });
        expect(r.build.ok ? '' : r.build.plan.rows).toEqual(alone.build.plan.rows);
      }
      // No seed entry is dropped to make it fit: the figure counts the whole seed, and a smaller seed is a smaller figure.
      const emptied: KeepOpening = { ...KEEP, seed: { ...KEEP.seed, values: [] } };
      const small = await memoryBuild(page, emptied);
      const whole = await memoryBuild(page, KEEP);
      if (small.build.ok || whole.build.ok) throw new Error('the page was built');
      expect(whole.build.chars - small.build.chars).toBe(memoryHelperScript(KEEP).length - memoryHelperScript(emptied).length);
    }, 120_000); // each build here is a page of the cap's own size, a couple of seconds a build

    it('a page that leaves exactly the helper\'s room is built, to the character at the cap', async () => {
      for (const memory of [KEEP, NONE]) {
        const charge = memoryHelperScript(memory).length + SCRIPT_WRAP;
        const page = await pageOfLength(CAP - charge);
        const r = await memoryBuild(page, memory);
        expect(r.build.ok).toBe(true);
        expect(r.page.length).toBe(CAP);
        expect(scriptsOf(r.out)[1]).toBe(memoryHelperScript(memory));
        const over = await memoryBuild(await pageOfLength(CAP - charge + 1), memory);
        expect(over.build).toMatchObject({ ok: false, why: 'too-large' });
      }
    }, 120_000);

    // Brief point 4 of wave M2b: a seed that takes a page over the cap is the builder's `too-large`, never cut, and the walls view
    // shows its page-cap sentence for it.
    it('a seed that takes a page which fits seedless over the cap is too-large, never cut', async () => {
      const seedless: KeepOpening = { ...KEEP, seed: { nonce: NONCE, epoch: 0, revision: 0, values: [] } };
      const room = memoryHelperScript(seedless).length + SCRIPT_WRAP;
      const page = await pageOfLength(CAP - room);
      expect((await memoryBuild(page, seedless)).build.ok).toBe(true);
      const charge = memoryHelperScript(KEEP).length + SCRIPT_WRAP;
      expect(charge).toBeGreaterThan(room);
      const seeded = await memoryBuild(page, KEEP);
      expect(seeded.build).toMatchObject({ ok: false, why: 'too-large', chars: CAP - room + charge, cap: CAP });
    }, 120_000);
  });

  it('a seed no byte can end (design T5): hostile keys and values add exactly one script, the helper, and read back exactly', async () => {
    const hostile = ['</script>', '<!--', '<script', '-->', ' ', ' ', '"\\', '</SCRIPT x>'];
    const values = hostile.map((h, i): readonly [string, string, number] => [`k${i}${h}`, JSON.stringify(`v${i}${h}${h}`), i + 1]);
    const memory: KeepOpening = { ...KEEP, seed: { nonce: NONCE, epoch: 1, revision: 9, values } };
    const without = await memoryBuild(FETCHER, undefined, true, { 'data.json': '{}' });
    const withSeed = await memoryBuild(FETCHER, memory, true, { 'data.json': '{}' });
    const before = scriptsOf(without.out);
    const after = scriptsOf(withSeed.out);
    expect(after).toHaveLength(before.length + 1);
    expect(after.slice(0, 1)).toEqual(before.slice(0, 1));
    expect(after.slice(2)).toEqual(before.slice(1));
    expect(withSeed.out.querySelectorAll('body script')).toHaveLength(0);
    const helper = after[1]!;
    expect(helper).toBe(memoryHelperScript(memory));
    // Run in a realm of its own, the text reads every value back exactly.
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    try {
      const win = frame.contentWindow as unknown as { eval(t: string): unknown; TextEncoder?: typeof TextEncoder; pageMemory: { read(k: string): unknown } };
      if (win.TextEncoder === undefined) win.TextEncoder = TextEncoder;
      win.eval(helper);
      for (const [key, valueJson] of values) expect(win.pageMemory.read(key)).toBe(JSON.parse(valueJson));
    } finally {
      frame.remove();
    }
  });
});
