// The memory port's crossing in a real browser (interactive pages, plan
// `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Tasks M2a.3 and M2a.4; design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2 "Rate", §7.2 the crossing, §8 the flood measures).
// These are claims about what Chrome DOES with the console's own artefacts, so every row drives a real Chrome through
// `playwright-core`. Production artefacts, never copies of them: `MockupFrame` mounted LIVE by React with its `memory` prop (so
// the real layout effect opens the real port before the srcdoc's first `load`), the real module worker
// (`memoryPortWorker.ts`) in its own thread, the real port owner (`memoryPort.ts`), the real `api.writePageMemory` sending the
// PUT, and the page `buildMockupSrcdoc` writes (its click guard, its CSP meta, the frame's helper and its seed), under the
// shell meta read from the BUILT `index.html` of the run's one production build, so the worker and the bundle run under the
// console's real policy.
//
// What is stubbed, and only this: the server. One small bundle (the entry this file writes at run time into a temporary
// directory, never into the work tree) is built once in `beforeAll` by a production `vite build` in a node child, as
// `browser/dist.ts` builds one; it holds `MockupFrame` and nothing else of the app. The page memory doors answer through the
// browser context's request interception (`harness.ts`'s origins read no request body, and a row needs each PUT's query, headers
// and body): each PUT is recorded and answered `{ok, revision, prev, results}`, one `{key, ok, rev}` row a change, or by a queued
// answer (a 503 three times, then 200). Nothing else under `/api/` is answered, and a request to any other path is recorded as
// stray, which a row can assert empty. Every fixture is synthetic.
//
// How a row watches the frame without editing the helper: the fixture page adds its own `message` listener beside the helper's,
// takes `e.ports[0]` of the `hello` and adds a `message` listener to it, so it records every answer the console puts on the port
// (`saved` and `refused`, with the word) next to the helper's own reads; both listeners see each message.
//
// Windows: no row decides a negative by a fixed sleep. A wall is claimed only after a positive that bounds it: the first save's
// PUT (its measured latency gives the bounded wait, `max(1.5 s, 3 x control)`, as `docs-mockup.browser.test.ts` bounds its
// negatives), an answer on the port, or the loaded frame's own report.
//
// Rows (each case named as the plan names it):
//   keystroke writer           2 000 characters typed into the frame's `<input>`, each `input` calling `localStorage.setItem` in a
//                              `try`: it never throws, no `refused` answer reaches the page, and the last PUT carries the final
//                              value; CONTROL: a value over the limit throws `QuotaExceededError`, so the page's recorder sees a throw
//   re-key                     a seed of 1 000 keys, then `clear()` and 1 000 `setItem`s of other keys in one turn: 2 000 messages in
//                              one flush, no `too-fast`, and the stub receives all 2 000 changes
//   many keys                  1 000 keys changed on every `input` event for dozens of events: no `too-fast`
//   posting on the port itself the page posts past `PAGE_MEMORY_RATE_MAX` well-formed saves inside one rate window on the port it
//                              took from the `hello`: it meets `too-fast`, and the parent's 20 ms timer stays small (reported);
//                              CONTROL: a burst under the limit meets none
//   what the port owner holds while the write stalls (fix round 1; the stub holds a PUT unanswered until released)
//                              the page posts on the port itself, past the helper, at a rate the worker admits: large values (the
//                              hold stops at its content bytes bound); 4 000 held entries re-saved for 3 s (no copy per save, a
//                              fresh key past the entries bound refused); ONE key re-saved past the numbers bound (the bytes of
//                              the decimal text of every number held). Each: the excess refused `too-fast` by its own number, the
//                              parent's 20 ms timer under 250 ms through the stall AND through the settle once the write answers,
//                              every held number told once and no refused one told saved
//   carried finding 2 of wave M2b (stall, as the rows above)
//                              the page's own helper saves one key twice; the first send is in flight, held; the hold is filled to its
//                              changes bound from the raw port; the helper's later number is refused `too-fast` at once, so the page
//                              reads the earlier value (read and getItem), and still does once the write answers the earlier number
//   window.localStorage        `window.localStorage.setItem` and the bare `localStorage.setItem` both land as PUTs; CONTROL: the same
//                              call in a frame built with no opening throws `SecurityError` and reaches nothing
//   a save lands for the mounted page and only it
//                              saves whose keys name another page or project land under the mounted page's query; a save carrying an
//                              extra field (`page`, `project`, `view`, `label`) is dropped and never written
//   parent.postMessage still changes nothing
//                              a save sent on the port lands (a PUT) while the same save sent by `parent.postMessage` does not,
//                              though the parent window received it
//   floods leave the main thread free
//                              the design's two flood pages (10 posts of a 200 MiB string; 4 posts of a 5-million-object array)
//                              posted on the port: the longest gap of the parent's 20 ms timer, from the first post until the worker
//                              has dropped them all, is under 250 ms. It runs only where the frame is isolated, which is MEASURED
//                              first in the same browser (E10's busy loop, shortened to 1 s); where it is not, the row skips with
//                              its reason and what was measured
//   another document receives the port (design T9; replaces the plan's "a navigated frame never acts", D-9464)
//                              T9's walls are the shell's policy (no outside document in the frame), the `hello` on the first load
//                              only (a second load closes the port: the unit file's row), and the page key being the console's,
//                              so a port in any hands writes only the opening page's own memory. The nonce is a cheap check
//                              against a stray first message, not a wall: the page's own scripts can read it. Rows: `about:blank`
//                              before the first `load` (nothing lands; CONTROL: the same page without the navigation lands its
//                              save); a reload before the first `load` (one `load`, the rebuilt copy gets the `hello`, one write,
//                              for the mounted page only); a self-built `blob:` document with a wrong nonce and one with the
//                              page's own nonce (the shell's policy refuses both navigations; nothing lands); an outside
//                              address (refused; the outside origin gets no request and no document there holds the port)
//   a save not yet saved is answered once
//                              the stub answers 503 three times, then 200: the page's `pageMemory.save` promise resolves exactly
//                              once, with `{ok: true}`, and the stub saw the same batch id four times
//   the port reports each answer (M2b.4)
//                              the real port, opened by the real frame, tells `onAnswered` each answer of verdicts with that answer's
//                              `prev` and `revision` (the view's focus check reads them); a 503 that is retried tells it nothing
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// browser/docs-memory-port.browser.test.ts )`, through `ccrc test`.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Frame, type Page, type Route } from 'playwright-core';
import { DOC_SECTION_SLUGS, DOCS_REQUEST_HEADER, DOCS_REQUEST_HEADER_VALUE, type DocPin } from '../../shared/docs';
import {
  DEFAULT_VIEW, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_RATE_MAX, PAGE_MEMORY_RATE_WINDOW_MS, pageMemoryUtf8Bytes, type PageMemoryBatch,
  type PageMemorySeed,
} from '../../shared/pageMemory';
import { buildMockupSrcdoc, extractMockupRefs, loadMockupAssets } from '../src/docs/mockup/load';
import {
  MEMORY_HOLD_MAX_BYTES, MEMORY_HOLD_MAX_CHANGES, MEMORY_HOLD_MAX_NUMBER_BYTES, type KeepOpening, type MemoryOpening,
} from '../src/docs/mockup/memoryWire';
import { parseMockup } from '../src/docs/mockup/parse';
import { planMockupAssets } from '../src/docs/mockup/plan';
import type { HttpsOrigin, MockupContext } from '../src/docs/mockup/ports';
import { COMMIT_A, entry, treeOk } from '../test/docsFixtures';
import { REACT_SINGLETON } from '../vite.react-singleton';
import { sharedDist } from './app';
import { resolveChrome, startOrigins, type OriginRoute, type Origins } from './harness';

const PWA = path.join(import.meta.dirname, '..');
const PROJECT = 'project-a';
const SECTION = DOC_SECTION_SLUGS[0]!;
const PAGE_PATH = 'm.html';
/** The query the mounted page's PUT must carry, as `api.ts#pageMemory` writes it for a project target. */
const MOUNTED_QUERY = { project: PROJECT, view: DEFAULT_VIEW, section: SECTION, path: PAGE_PATH };

// ---- the one bundle: MockupFrame, built once ---------------------------------------------------------------------------------

/** Runs in a node child, cwd the PWA package, as `browser/dist.ts`'s builder does: a production build (vitest's NODE_ENV=test
 *  would build the `development` export conditions), with `configFile: false` so the app's PWA plugin and its two HTML inputs
 *  are not part of it. The one input is the entry this file wrote; the config arrives as JSON in argv. The worker is picked up by
 *  vite's own `new Worker(new URL(...), { type: 'module' })` handling in `memoryPort.ts#defaultSpawn`. */
const BUILDER = `
import { build } from 'vite';
const c = JSON.parse(process.argv[1]);
await build({
  configFile: false, root: c.root, logLevel: 'error',
  resolve: { dedupe: c.dedupe, alias: c.alias },
  worker: { format: 'es' },
  build: {
    outDir: c.out, emptyOutDir: true, minify: false, sourcemap: false,
    rollupOptions: { input: c.entry, output: { entryFileNames: 'bundle.js', format: 'es' } },
  },
});
`;

/** The entry: the real `MockupFrame` and `mockupFrameProps`, mounted live by `window.__mount(srcdoc, memory)`. A `load`
 *  listener on the element counts loads beside the frame's own, and `window.__navigated` counts `onNavigated`. */
function entrySource(frameModule: string): string {
  return [
    "import { createRoot } from 'react-dom/client';",
    "import { flushSync } from 'react-dom';",
    "import { createElement } from 'react';",
    `import { MockupFrame, mockupFrameProps } from ${JSON.stringify(frameModule)};`,
    'let root = null;',
    'window.__loads = 0;',
    'window.__navigated = 0;',
    'window.__answered = [];',
    'window.__mount = (srcdoc, memory) => {',
    "  const el = document.getElementById('root');",
    '  root = createRoot(el);',
    // `onPort` is the view's own hook (M2b.3): the opened port's `onAnswered` is recorded here, as the view's focus check reads it (M2b.4).
    "  const onPort = (port) => { port.onAnswered((a) => { window.__answered.push(a); }); };",
    "  const props = { ...mockupFrameProps(srcdoc, true, 'Mockup: m.html', () => { window.__navigated += 1; }), onPort, ...(memory == null ? {} : { memory }) };",
    '  flushSync(() => root.render(createElement(MockupFrame, props)));',
    "  el.querySelector('iframe').addEventListener('load', () => { window.__loads += 1; });",
    '};',
    'window.__unmount = () => { if (root !== null) root.unmount(); root = null; };',
    '',
  ].join('\n');
}

interface HostWin {
  __mount(srcdoc: string, memory: KeepOpening | null): void;
  __loads: number;
  __navigated: number;
  /** Every `{prev, revision}` the real port reported through `onAnswered` (M2b.4). */
  __answered: { prev: number; revision: number }[];
  __gaps: { t: number; gap: number }[];
  __msgs: unknown[];
}

// ---- the origin, the browser, the bundle ---------------------------------------------------------------------------------------

/** Routes the origin serves: the host page, then (after the build) every file of the bundle. Read per request. */
const ROUTES: Record<string, OriginRoute> = {};
let browser: Browser;
let origins: Origins;
let SHELL: string;
let entryDir: string | undefined;
let outDir: string | undefined;
const contexts: BrowserContext[] = [];

const SHELL_META = /<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/i;
const MIME: Readonly<Record<string, string>> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.map': 'application/json' };

/** Every file under `dir`, as its path relative to `dir` with forward slashes. */
function filesUnder(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel === '' ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) out.push(...filesUnder(dir, r));
    else out.push(r);
  }
  return out;
}

/** The host page: the BUILT shell meta, a parent timer recording gaps (20 ms), a recorder of the messages the window receives,
 *  and the bundle. */
function hostHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8">${SHELL}<title>host</title>
<script>window.__gaps=[];(function(){var last=Date.now();setInterval(function(){var t=Date.now();window.__gaps.push({t:t,gap:t-last});last=t;},20)})();
window.__msgs=[];addEventListener('message',function(e){window.__msgs.push(e.data)});</script></head>
<body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>`;
}

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  const found = SHELL_META.exec(readFileSync(path.join(sharedDist(), 'index.html'), 'utf8'));
  if (found === null || !found[0].includes("frame-src 'none'")) throw new Error("the built index.html holds no frame-src 'none' shell meta");
  SHELL = found[0];

  entryDir = mkdtempSync(path.join(tmpdir(), 'ccrc-memory-port-entry-'));
  outDir = mkdtempSync(path.join(tmpdir(), 'ccrc-memory-port-out-'));
  const entry = path.join(entryDir, 'entry.mjs');
  writeFileSync(entry, entrySource(path.join(PWA, 'src/docs/MockupFrame')));
  const env: Record<string, string> = { PATH: process.env['PATH'] ?? '', NODE_ENV: 'production' };
  if (process.env['HOME'] !== undefined) env['HOME'] = process.env['HOME'];
  const config = { root: PWA, entry, out: outDir, dedupe: REACT_SINGLETON.dedupe, alias: REACT_SINGLETON.alias };
  execFileSync(process.execPath, ['--input-type=module', '-e', BUILDER, JSON.stringify(config)],
    { cwd: PWA, env, encoding: 'utf8', timeout: 170_000, stdio: ['ignore', 'pipe', 'pipe'] });

  ROUTES['/host'] = () => ({ headers: { 'content-type': 'text/html; charset=utf-8' }, body: hostHtml() });
  // An outside document, served by this file's own server on every origin (the frame is sent to origin B): it answers a hello
  // with a `ready` holding the nonce its address fragment carries, then a save, and tells its parent it got the hello.
  ROUTES['/outside'] = () => ({
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: `<!doctype html><script>addEventListener('message',function(e){var p=e.ports&&e.ports[0];if(!p)return;
parent.postMessage({outsidegot:1},'*');p.postMessage({t:'ready',v:1,nonce:location.hash.slice(1)});
p.postMessage({t:'save',v:1,n:0,key:'outside',value:'1'});});</script>`,
  });
  for (const rel of filesUnder(outDir)) {
    const bytes = new Uint8Array(readFileSync(path.join(outDir, rel)));
    const type = MIME[path.extname(rel)] ?? 'application/octet-stream';
    ROUTES[`/${rel}`] = () => ({ headers: { 'content-type': type }, body: bytes });
  }
  origins = await startOrigins(ROUTES);
  browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-features=LocalNetworkAccessChecks'] });
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await origins?.close();
  if (entryDir !== undefined) rmSync(entryDir, { recursive: true, force: true });
  if (outDir !== undefined) rmSync(outDir, { recursive: true, force: true });
});

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close();
});

// ---- helpers -----------------------------------------------------------------------------------------------------------------

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** `read` polled every 50 ms until it answers something other than null/undefined/false, or `ms` pass (then it throws, naming
 *  `what`). A read that throws (a frame mid-navigation) counts as no answer yet. */
async function until<T>(what: string, read: () => Promise<T | null | undefined | false> | T | null | undefined | false, ms = 20_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    let got: T | null | undefined | false = null;
    try { got = await read(); } catch { got = null; }
    if (got !== null && got !== undefined && got !== false) return got;
    if (Date.now() >= deadline) throw new Error(`timed out after ${ms} ms waiting for ${what}`);
    await sleep(50);
  }
}

/** A negative's window, taken from a positive: `max(1.5 s, 3 x` how long the control took to show its effect`)`. */
const windowFrom = (controlMs: number): number => Math.max(1500, 3 * controlMs);

/** One PUT the stub saw. */
interface Put {
  readonly at: number;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: PageMemoryBatch;
}
interface Stub {
  readonly puts: Put[];
  /** Any request under `/api/` that is not a page memory write: stray, and answered 404. */
  readonly stray: string[];
  /** Answers queued for the next PUTs; once empty, each PUT is answered 200 with a row per change. */
  readonly queue: { status: number; body: unknown }[];
  revision: number;
  /** While true, a PUT is recorded and then held unanswered (a server that is down, or a sign-in that has run out). */
  stall: boolean;
  /** The held PUTs of a stall, in the order they came. */
  readonly held: { readonly route: Route; readonly body: PageMemoryBatch }[];
  /** End the stall: answer every held PUT as the stub answers one normally (200, a row per change). A held request the page
   *  has already given up (its own timeout) is skipped. */
  release(): Promise<void>;
}
interface Rig { readonly ctx: BrowserContext; readonly page: Page; readonly stub: Stub }

/** A fresh context on the host page, with the stub answering the page memory doors. */
async function openRig(): Promise<Rig> {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  /** The normal answer: 200, one `{key, ok, rev}` row a change, at the stub's next revision. */
  const answerOk = async (route: Route, body: PageMemoryBatch): Promise<void> => {
    stub.revision += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true, revision: stub.revision, prev: stub.revision - 1,
        results: body.changes.map((c) => ({ key: c.key, ok: true, rev: stub.revision })),
      }),
    });
  };
  const stub: Stub = {
    puts: [], stray: [], queue: [], revision: 0, stall: false, held: [],
    release: async () => {
      stub.stall = false;
      for (const h of stub.held.splice(0)) await answerOk(h.route, h.body).catch(() => undefined);
    },
  };
  await ctx.route((u) => u.origin === origins.a && u.pathname.startsWith('/api/'), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const door = url.pathname === '/api/docs-page-memory' || url.pathname === '/api/docs-page-memory/folder';
    if (req.method() !== 'PUT' || !door) {
      stub.stray.push(`${req.method()} ${url.pathname}`);
      await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      return;
    }
    const body = JSON.parse(req.postData() ?? 'null') as PageMemoryBatch;
    stub.puts.push({ at: Date.now(), path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers(), body });
    const queued = stub.queue.shift();
    if (queued !== undefined) {
      await route.fulfill({ status: queued.status, contentType: 'application/json', body: JSON.stringify(queued.body) });
      return;
    }
    if (stub.stall) {
      stub.held.push({ route, body });
      return;
    }
    await answerOk(route, body);
  });
  const page = await ctx.newPage();
  await page.goto(`${origins.a}/host`, { waitUntil: 'load' });
  await until('the bundle to define __mount', () => page.evaluate(() => typeof (window as unknown as HostWin).__mount === 'function'));
  return { ctx, page, stub };
}

/** A `keep` opening for the mounted page, over a seed of `values` (each `[key, valueJson, rev]`). */
function keepOpening(values: PageMemorySeed['values'] = []): KeepOpening {
  return {
    mode: 'keep',
    target: { kind: 'project', project: PROJECT, view: DEFAULT_VIEW, section: SECTION, path: PAGE_PATH },
    place: { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-head' },
    seed: { nonce: randomBytes(16).toString('hex'), epoch: 1, revision: 0, values },
  };
}

const pinOf = (p: string): DocPin => ({ kind: 'committed', commit: COMMIT_A, servedRef: 'refs/remotes/origin/main', section: SECTION, path: p });

/** The page's bytes for the frame, built the way the viewer builds them (the real pre-scan, parse, extract, plan, load and
 *  build; a fixture with no assets), given `memory` or none. */
async function buildPage(html: string, memory?: MemoryOpening): Promise<string> {
  const parsed = parseMockup(html);
  if (!parsed.ok) throw new Error(`the fixture was refused by the pre-scan: ${JSON.stringify(parsed.prescan)}`);
  const context: MockupContext = { project: PROJECT, pin: pinOf(PAGE_PATH), tree: treeOk({ entries: [entry(SECTION, PAGE_PATH)] }) };
  const extract = extractMockupRefs(parsed.doc, `${SECTION}/${PAGE_PATH}`);
  const plan = planMockupAssets(extract.refs, context);
  const reader = { read: async () => ({ kind: 'failed' as const, failure: 'missing' }) };
  const result = await loadMockupAssets(plan, reader, new AbortController().signal);
  const built = buildMockupSrcdoc(parsed.doc, result, [] as readonly HttpsOrigin[], true, memory);
  if (!built.ok) throw new Error('the fixture is too large to build');
  return built.page;
}

/** One read of the frame: null when it throws (a frame mid-navigation) and null when it has not answered in 3 s, so one stuck
 *  evaluate cannot stall a poll past its deadline. */
const read = <T>(f: Frame, fn: () => T): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stuck = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 3000); });
  return Promise.race([f.evaluate(fn).catch(() => null), stuck]).finally(() => { clearTimeout(timer); });
};

async function frameOf(page: Page): Promise<Frame> {
  const h = await page.locator('#root iframe').first().elementHandle({ timeout: 15_000 });
  const f = await h?.contentFrame();
  if (f === null || f === undefined) throw new Error('the host has no content frame');
  return f;
}

/** The fixture's prelude: the page's own listeners, beside the helper's, record what the console puts on the port. */
const TAP = `<script>
window.__ops=[];window.__got=null;
addEventListener('message',function(e){var d=e.data;
  if(d&&d.t==='hello'&&e.ports&&e.ports[0]){window.__got=e.ports[0];e.ports[0].addEventListener('message',function(m){window.__ops.push(m.data);});}
});
</script>`;
const fixture = (body: string, script: string, head = ''): string =>
  `<!doctype html><html><head><meta charset="utf-8"><title>m</title>${head}${TAP}</head><body>${body}<script>${script}</script></body></html>`;

interface Mounted { readonly frame: Frame; readonly t0: number }

/** Mount `html` live in the rig, with a `keep` opening over `values` (or none: `keep === false`), and wait for the frame's one
 *  `hello` to reach the page (the first `load` of the srcdoc). */
async function mount(rig: Rig, html: string, o: { values?: PageMemorySeed['values']; keep?: boolean; hello?: boolean } = {}): Promise<Mounted> {
  const memory = o.keep === false ? undefined : keepOpening(o.values);
  const srcdoc = await buildPage(html, memory);
  const t0 = Date.now();
  await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: memory ?? null });
  const frame = await frameOf(rig.page);
  if (o.hello !== false && o.keep !== false) await until('the hello to reach the page', async () => (await read(frame, () => (window as unknown as { __got: unknown }).__got !== null)) || null);
  return { frame, t0 };
}

interface Op { readonly t: string; readonly n?: number; readonly why?: string; readonly revision?: number }
const opsOf = (f: Frame): Promise<Op[]> => f.evaluate(() => (window as unknown as { __ops: Op[] }).__ops);
const changesOf = (stub: Stub, from = 0): PageMemoryBatch['changes'][number][] => stub.puts.slice(from).flatMap((p) => [...p.body.changes]);
const gapsOf = (p: Page): Promise<{ t: number; gap: number }[]> => p.evaluate(() => (window as unknown as HostWin).__gaps);
/** The largest gap among the samples inside [from - 100, to + 100] and how many there were. */
function within(all: { t: number; gap: number }[], from: number, to: number): { max: number; n: number } {
  const s = all.filter((g) => g.t >= from - 100 && g.t <= to + 100);
  return { max: Math.max(0, ...s.map((g) => g.gap)), n: s.length };
}
const say = (line: string): void => { process.stderr.write(`${line}\n`); };

// ---- M2a.3: the helper's faces in a real frame ----------------------------------------------------------------------------------

describe('the frame\'s writes reach the port without a rate refusal (M2a.3)', () => {
  it('keystroke writer: 2 000 typed characters call setItem on every input, never throw and meet no too-fast', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('<input id="i">', `
window.__threw=0;
var inp=document.getElementById('i');
inp.addEventListener('input',function(){try{localStorage.setItem('draft',inp.value);}catch(e){window.__threw+=1;}});
try{localStorage.setItem('big','x'.repeat(70000));window.__ctl='no-throw';}catch(e){window.__ctl=e.name;}`));
    const text = Array.from({ length: 2000 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    await frame.locator('#i').pressSequentially(text);
    const final = JSON.stringify(text);
    await until('a PUT carrying the final value', () => changesOf(rig.stub).some((c) => c.key === 'draft' && c.value === final) || null, 60_000);
    // The last PUT carries the final value (nothing is dirty after it, so no later PUT follows).
    const last = rig.stub.puts.at(-1)!;
    expect(last.body.changes.find((c) => c.key === 'draft')?.value, 'the last PUT carries the final value').toBe(final);
    await until('the console\'s answer to the last batch', async () => (await opsOf(frame)).some((o) => o.t === 'saved') || null);
    const seen = await frame.evaluate(() => {
      const w = window as unknown as { __threw: number; __ctl: string; __ops: Op[] };
      return { threw: w.__threw, ctl: w.__ctl, ops: w.__ops };
    });
    expect(seen.ctl, 'CONTROL: the page\'s recorder sees a throw when setItem does throw (a value over the limit)').toBe('QuotaExceededError');
    expect(seen.threw, 'setItem never threw however often it was called').toBe(0);
    expect(seen.ops.filter((o) => o.t === 'refused'), 'no refusal of any word reached the page').toEqual([]);
    expect(seen.ops.filter((o) => o.why === 'too-fast'), 'no too-fast').toEqual([]);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
    say(`KEYSTROKE-MEASURE 2000 keystrokes -> ${rig.stub.puts.length} PUTs, ${changesOf(rig.stub).length} changes, ${seen.ops.length} answers`);
  }, 180_000);

  it('re-key: clear() then 1 000 setItems of other keys in one turn is 2 000 messages in one flush, no too-fast, every change received', async () => {
    const rig = await openRig();
    const seed: [string, string, number][] = Array.from({ length: 1000 }, (_, i) => [`k${i}`, '"s"', 1]);
    const { frame } = await mount(rig, fixture('', `
window.__go=function(){localStorage.clear();for(var i=0;i<1000;i++)localStorage.setItem('n'+i,'v'+i);};`), { values: seed });
    await frame.evaluate(() => (window as unknown as { __go(): void }).__go());
    await until('all 2 000 changes at the stub', () => changesOf(rig.stub).length >= 2000 || null, 40_000);
    await until('the 2 000 answers on the port', async () => (await opsOf(frame)).length >= 2000 || null, 40_000);
    const all = changesOf(rig.stub);
    const removals = all.filter((c) => c.value === undefined).map((c) => c.key).sort();
    const sets = all.filter((c) => c.value !== undefined);
    expect(all.length, 'exactly 2 000 changes').toBe(2000);
    expect(removals, 'the 1 000 seeded keys are removed').toEqual(seed.map((s) => s[0]).sort());
    expect(sets.map((c) => c.key).sort(), 'the 1 000 other keys are set').toEqual(Array.from({ length: 1000 }, (_, i) => `n${i}`).sort());
    expect(sets.find((c) => c.key === 'n7')?.value, 'a set carries the value as JSON text').toBe('"v7"');
    expect(all.find((c) => c.key === 'k7')?.seenRev, 'a removal carries the seeded revision').toBe(1);
    const ops = await opsOf(frame);
    expect(ops.filter((o) => o.t === 'refused'), 'no refusal, too-fast included').toEqual([]);
    expect(ops.filter((o) => o.t === 'saved').length, 'every one of the 2 000 saves was answered saved').toBe(2000);
    say(`REKEY-MEASURE 2000 changes over ${rig.stub.puts.length} PUT(s), largest ${Math.max(...rig.stub.puts.map((p) => p.body.changes.length))} changes`);
  }, 120_000);

  it('many keys: 1 000 keys changed on every input event for dozens of events meet no too-fast', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('<input id="i">', `
var inp=document.getElementById('i');
inp.addEventListener('input',function(){for(var i=0;i<1000;i++)localStorage.setItem('key'+i,inp.value);});`));
    const text = Array.from({ length: 40 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    await frame.locator('#i').pressSequentially(text, { delay: 50 });
    const final = JSON.stringify(text);
    await until('the final value of the last key at the stub', () => changesOf(rig.stub).some((c) => c.key === 'key999' && c.value === final) || null, 40_000);
    await until('the answers to the last flush', async () => (await opsOf(frame)).length >= 1000 || null, 40_000);
    const ops = await opsOf(frame);
    expect(ops.filter((o) => o.t === 'refused'), 'no refusal, too-fast included').toEqual([]);
    expect(changesOf(rig.stub).length, 'more than one flush of 1 000 went out (the case is a flood of keys, not one batch)').toBeGreaterThan(1000);
    say(`MANYKEYS-MEASURE 40 events x 1 000 keys -> ${changesOf(rig.stub).length} changes over ${rig.stub.puts.length} PUTs, ${ops.length} answers`);
  }, 120_000);

  it('posting on the port itself: past PAGE_MEMORY_RATE_MAX well-formed saves in one window meets too-fast, and the main thread stays free', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('', `
window.__post=function(count,start,mod){var p=window.__got;for(var i=0;i<count;i++)p.postMessage({t:'save',v:1,n:start+i,key:'r'+(i%mod),value:'1'});};`));
    // CONTROL: a burst well under the limit meets no refusal.
    await frame.evaluate(() => (window as unknown as { __post(c: number, s: number, m: number): void }).__post(100, 100_000, 50));
    await until('the control burst answered', async () => (await opsOf(frame)).filter((o) => (o.n ?? 0) >= 100_000).length >= 100 || null);
    expect((await opsOf(frame)).filter((o) => o.t === 'refused'), 'CONTROL: 100 saves meet no refusal').toEqual([]);

    const count = PAGE_MEMORY_RATE_MAX + 2000;
    const from = Date.now();
    await frame.evaluate((c) => (window as unknown as { __post(c: number, s: number, m: number): void }).__post(c, 200_000, 100), count);
    await until('a too-fast refusal on the port', async () => (await opsOf(frame)).some((o) => o.why === 'too-fast') || null);
    await until('every flood save answered', async () => (await opsOf(frame)).filter((o) => (o.n ?? 0) >= 200_000).length >= count || null, 40_000);
    const to = Date.now();
    const refused = (await opsOf(frame)).filter((o) => o.t === 'refused');
    const gap = within(await gapsOf(rig.page), from, to);
    say(`POSTING-MEASURE ${count} saves in one window: ${refused.length} refused too-fast, parent 20 ms timer max gap ${gap.max} ms over ${gap.n} samples`);
    expect(refused.length, 'some saves past the limit were refused').toBeGreaterThan(0);
    expect(refused.every((o) => o.why === 'too-fast'), 'every refusal is too-fast (no drop closed the port)').toBe(true);
    expect(refused.length, 'at most the saves past the window\'s limit were refused').toBeLessThanOrEqual(count - PAGE_MEMORY_RATE_MAX + 100);
    expect(gap.n, 'the parent timer kept sampling').toBeGreaterThanOrEqual(5);
    expect(gap.max, 'the parent\'s largest gap stays small').toBeLessThan(250);
  }, 120_000);

  it('window.localStorage spelling: window.localStorage.setItem and the bare name both reach the face and land', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('', `
window.localStorage.setItem('wa','1');
localStorage.setItem('wb','2');
window.__read=[window.localStorage.getItem('wb'),localStorage.getItem('wa')];`));
    await until('both keys at the stub', () => {
      const keys = changesOf(rig.stub).map((c) => c.key);
      return keys.includes('wa') && keys.includes('wb') || null;
    });
    const all = changesOf(rig.stub);
    expect(all.find((c) => c.key === 'wa')?.value, 'the window spelling landed').toBe('"1"');
    expect(all.find((c) => c.key === 'wb')?.value, 'the bare spelling landed').toBe('"2"');
    expect(await frame.evaluate(() => (window as unknown as { __read: unknown }).__read), 'each spelling reads the other\'s write').toEqual(['2', '1']);

    // CONTROL: the same call in a frame built with no opening reaches the sandbox's own localStorage, which throws.
    const bare = await openRig();
    const { frame: plain } = await mount(bare, fixture('', `
try{window.localStorage.setItem('wa','1');window.__ctl='no-throw';}catch(e){window.__ctl=e.name;}`), { keep: false });
    expect(await until('the control page\'s verdict', () => read(plain, () => (window as unknown as { __ctl?: string }).__ctl ?? null)),
      'CONTROL: without the face the sandboxed frame throws').toBe('SecurityError');
    expect(bare.stub.puts, 'CONTROL: nothing was written').toEqual([]);
  }, 120_000);
});

// ---- M2a.3, fix round 1: what the port owner holds while the write stalls ------------------------------------------------------

/** The fixture page of the stall rows: a page that posts on the port itself, past the helper. `__canary` is one small save, the
 *  batch the stalled write holds in flight, so nothing after it leaves the port owner. `__run` posts `perTick` saves of fresh
 *  keys, each a JSON string of `len` characters, every `everyMs` for `spanMs`. `__fill` posts `count` small saves of fresh keys
 *  `c0`.. in one turn. `__bursts` posts `count` saves every `gapMs` for `spanMs`: the keys of a ring of `ring` held keys (value
 *  `2`), or with no ring one key, `one`, whose value is its own save number. The page numbers its saves from `__next`. */
const STALL_PAGE = `
window.__next=1;
window.__canary=function(){window.__got.postMessage({t:'save',v:1,n:0,key:'canary',value:'1'});};
window.__run=function(perTick,everyMs,spanMs,len){
  var v=JSON.stringify('x'.repeat(len));var started=Date.now();
  return new Promise(function(done){var id=setInterval(function(){
    for(var i=0;i<perTick;i++){var n=window.__next++;window.__got.postMessage({t:'save',v:1,n:n,key:'h'+n,value:v});}
    if(Date.now()-started>=spanMs){clearInterval(id);done([started,Date.now(),window.__next]);}
  },everyMs);});
};
window.__fill=function(from,count){for(var i=from;i<from+count;i++){var n=window.__next++;window.__got.postMessage({t:'save',v:1,n:n,key:'c'+i,value:'1'});}return window.__next;};
window.__extra=function(){var n=window.__next++;window.__got.postMessage({t:'save',v:1,n:n,key:'extra',value:'1'});return n;};
window.__start=function(n){window.__next=n;};
window.__bursts=function(count,gapMs,minSpanMs,minPosted,ring){
  var started=Date.now();var first=window.__next;
  return new Promise(function(done){(function burst(){
    for(var i=0;i<count;i++){var n=window.__next++;window.__got.postMessage({t:'save',v:1,n:n,key:ring>0?'c'+(i%ring):'one',value:ring>0?'2':String(n)});}
    if(Date.now()-started>=minSpanMs&&window.__next-first>=minPosted){done([started,Date.now(),window.__next]);return;}
    setTimeout(burst,gapMs);
  })();});
};
window.__summary=function(){var saved=[],refused=[],other=0;
  for(var i=0;i<window.__ops.length;i++){var o=window.__ops[i];
    if(o.t==='saved')saved.push(o.n);else if(o.t==='refused')refused.push([o.n,o.why]);else other++;}
  return {saved:saved,refused:refused,other:other};};`;

interface StallWin {
  __canary(): void;
  __run(perTick: number, everyMs: number, spanMs: number, len: number): Promise<[number, number, number]>;
  __fill(from: number, count: number): number;
  __extra(): number;
  __start(n: number): void;
  __bursts(count: number, gapMs: number, minSpanMs: number, minPosted: number, ring: number): Promise<[number, number, number]>;
  __summary(): { saved: number[]; refused: [number, string][]; other: number };
}
const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const BOUND_MS = 250;
/** A burst of posts well under the worker's cap for one window (three quarters of it), and the next one later than a window
 *  after it: the worker's rate stays clear even when it lags a little under load, so every refusal in these rows is the hold's
 *  and never the worker's rate. About 5 000 saves a second, which is most of what the worker admits (8 000 a second). */
const BURST = (PAGE_MEMORY_RATE_MAX * 3) / 4;
const BURST_GAP_MS = PAGE_MEMORY_RATE_WINDOW_MS + 100;

/** What the frame has heard: every `saved` number, every `refused` number with its word, and the count of any other op. */
const summaryOf = (f: Frame): Promise<{ saved: number[]; refused: [number, string][]; other: number }> => f.evaluate(() => (window as unknown as StallWin).__summary());
const countOf = (f: Frame): Promise<number> => f.evaluate(() => (window as unknown as { __ops: unknown[] }).__ops.length);

/** The count of ops the frame has heard, once no new one has come for `quietMs` (a refusal is told at once and a save only after
 *  the write answers, so a stalled write's ops are the refusals alone). */
async function settledCount(frame: Frame, quietMs = 1000): Promise<number> {
  let last = -1;
  let since = Date.now();
  for (;;) {
    const count = await countOf(frame);
    if (count !== last) {
      last = count;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) return count;
    await sleep(100);
  }
}

/** End the stall and wait for the page to hear `want` saved answers; answers the span the settle took and the parent timer's
 *  gaps through it (from the release to the last answer), so a settle that held the console's thread shows. */
async function settle(rig: Rig, frame: Frame, want: number): Promise<{ from: number; to: number; gap: { max: number; n: number } }> {
  const from = Date.now();
  await rig.stub.release();
  await until('every taken save answered saved', async () => ((await frame.evaluate(() => (window as unknown as { __ops: { t: string }[] }).__ops.filter((o) => o.t === 'saved').length)) >= want) || null, 120_000);
  const to = Date.now();
  await sleep(300);
  return { from, to, gap: within(await gapsOf(rig.page), from, to) };
}

/** Mount the stall page, stall the stub and send the canary: when this answers, one batch is in flight and held unanswered. */
async function stalled(rig: Rig): Promise<Frame> {
  const { frame } = await mount(rig, fixture('', STALL_PAGE));
  rig.stub.stall = true;
  await frame.evaluate(() => (window as unknown as StallWin).__canary());
  await until('the canary batch in flight, held unanswered', () => rig.stub.held.length >= 1 || null);
  return frame;
}

describe('what the port owner holds while the write stalls (M2a.3, fix round 1)', () => {
  it('posting large saves on the port itself while the write stalls: the hold stops at its bytes bound, the excess is refused too-fast by number, the main thread stays free, and what was taken lands in order once the write answers', async () => {
    const rig = await openRig();
    const frame = await stalled(rig);
    const LEN = 30_000;
    const PER_TICK = 20;
    const EVERY_MS = 40;
    expect((PER_TICK * PAGE_MEMORY_RATE_WINDOW_MS) / EVERY_MS, 'the page posts under the worker\'s cap, so every refusal here is the hold\'s').toBeLessThan(PAGE_MEMORY_RATE_MAX);
    const [from, to, next] = await frame.evaluate((a) => (window as unknown as StallWin).__run(a[0]!, a[1]!, a[2]!, a[3]!), [PER_TICK, EVERY_MS, 3200, LEN]);
    expect(to - from, 'the page posted for at least 3 s').toBeGreaterThanOrEqual(3000);
    const posted = next - 1;
    await settledCount(frame);
    const gap = within(await gapsOf(rig.page), from, to);
    const heard = await summaryOf(frame);
    const refused = heard.refused;
    expect(heard.saved.length + heard.other, 'while the write stalls the page hears refusals only').toBe(0);
    expect(refused.every(([, why]) => why === 'too-fast'), 'every refusal is too-fast (no drop closed the port)').toBe(true);
    const refusedNs = new Set(refused.map(([n]) => n));
    expect(refusedNs.size, 'each refusal is by its own number').toBe(refused.length);
    const takenNs = range(1, posted).filter((n) => !refusedNs.has(n));
    const heldBytes = (n: number): number => pageMemoryUtf8Bytes(`h${n}`) + pageMemoryUtf8Bytes(JSON.stringify('x'.repeat(LEN)));
    const bytes = takenNs.reduce((sum, n) => sum + heldBytes(n), 0);
    // The canary's batch is the one in flight: it is not held, so what was taken beyond it is the whole hold.
    expect(rig.stub.puts.length, 'one batch went out and it is held').toBe(1);
    expect(bytes, 'the hold never passed its bytes bound').toBeLessThanOrEqual(MEMORY_HOLD_MAX_BYTES);
    expect(takenNs.length, 'the hold never passed its changes bound').toBeLessThanOrEqual(MEMORY_HOLD_MAX_CHANGES);
    // The refusal is the hold's: it took saves up to the bound (one more would not have fit), then every later save was refused.
    expect(bytes + heldBytes(takenNs.length + 1), 'one more save would not have fit').toBeGreaterThan(MEMORY_HOLD_MAX_BYTES);
    expect(takenNs, 'what was taken is the first saves, and every one after them was refused').toEqual(range(1, takenNs.length));
    expect(refused.length, 'the excess is all refused').toBe(posted - takenNs.length);
    expect(refused.length, 'a flood of large saves was in fact posted past the bound').toBeGreaterThan(takenNs.length);
    expect(gap.n, 'the parent timer kept sampling').toBeGreaterThanOrEqual(20);
    expect(gap.max, `the parent's largest gap stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
    say(`HOLD-BYTES-MEASURE ${posted} saves of ${LEN + 2 + 6} bytes over ${to - from} ms while the write stalled: ${takenNs.length} taken, ${refused.length} refused too-fast, largest hold inferred ${bytes} of ${MEMORY_HOLD_MAX_BYTES} bytes and ${takenNs.length} of ${MEMORY_HOLD_MAX_CHANGES} changes; parent 20 ms timer max gap ${gap.max} ms over ${gap.n} samples`);

    // The write answers: every taken save is told saved, in the order the batches went out, and nothing refused lands.
    const settled = await settle(rig, frame, takenNs.length + 1);
    const after = await summaryOf(frame);
    const keyN = (key: string): number => (key === 'canary' ? 0 : Number(key.slice(1)));
    const landed = changesOf(rig.stub).map((c) => keyN(c.key));
    expect(after.saved, 'saved by their own numbers, in the order the batches went out').toEqual(landed);
    expect(landed, 'the canary, then exactly what was taken, in order').toEqual([0, ...takenNs]);
    expect(after.refused.length, 'no refusal was added').toBe(refused.length);
    expect(changesOf(rig.stub).filter((c) => refusedNs.has(keyN(c.key))), 'no refused save reached the server').toEqual([]);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
    expect(settled.gap.n, 'the parent timer kept sampling through the settle').toBeGreaterThanOrEqual(5);
    expect(settled.gap.max, `the parent's largest gap through the settle stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
    say(`HOLD-BYTES-RELEASE ${rig.stub.puts.length} PUTs carried ${landed.length} changes once the write answered; settle ${settled.to - settled.from} ms, parent 20 ms timer max gap ${settled.gap.max} ms over ${settled.gap.n} samples`);
  }, 180_000);

  it('the hold at its changes bound: 4 000 held entries re-saved at the highest admitted rate for 3 s are all taken (a re-save adds no entry), a fresh key past the bound is refused, and the main thread stays free through the stall and the settle', async () => {
    const rig = await openRig();
    const frame = await stalled(rig);
    const ENTRIES = MEMORY_HOLD_MAX_CHANGES;
    // Fill the hold to its changes bound with small fresh keys, half a window each.
    const half = ENTRIES / 2;
    expect(half, 'the fill goes under the worker\'s cap for a window').toBeLessThan(PAGE_MEMORY_RATE_MAX);
    await frame.evaluate((a) => (window as unknown as StallWin).__fill(a[0]!, a[1]!), [0, half]);
    await sleep(PAGE_MEMORY_RATE_WINDOW_MS + 100);
    const filled = await frame.evaluate((a) => (window as unknown as StallWin).__fill(a[0]!, a[1]!), [half, half]);
    expect(filled, 'the fill took numbers 1 to the bound').toBe(ENTRIES + 1);
    // The fill answers nothing while the write stalls; give the worker's window time to clear so the bursts below are its own.
    await sleep(PAGE_MEMORY_RATE_WINDOW_MS + 200);
    // Replaces of held keys (the ring is every held key) at the highest rate the worker admits, each taken: the pending map is
    // not copied per save, so a save costs the same at 4 000 entries as at one.
    const [from, to, next] = await frame.evaluate((a) => (window as unknown as StallWin).__bursts(a[0]!, a[1]!, a[2]!, a[3]!, a[4]!), [BURST, BURST_GAP_MS, 3000, 0, ENTRIES]);
    expect(to - from, 'the page re-saved for at least 3 s').toBeGreaterThanOrEqual(3000);
    await sleep(PAGE_MEMORY_RATE_WINDOW_MS + 100);
    const extra = await frame.evaluate(() => (window as unknown as StallWin).__extra());
    await settledCount(frame);
    const gap = within(await gapsOf(rig.page), from, to);
    const heard = await summaryOf(frame);
    expect(heard.refused, 'only the fresh key past the entries bound is refused, by its own number, too-fast').toEqual([[extra, 'too-fast']]);
    expect(heard.saved.length + heard.other, 'while the write stalls the page hears the one refusal only').toBe(0);
    expect(next - 1 - ENTRIES, 'a good many more saves than entries were posted').toBeGreaterThan(ENTRIES);
    expect(gap.n, 'the parent timer kept sampling').toBeGreaterThanOrEqual(20);
    expect(gap.max, `the parent's largest gap stays under ${BOUND_MS} ms at the changes bound`).toBeLessThan(BOUND_MS);
    say(`HOLD-ENTRIES-MEASURE ${ENTRIES} held entries, ${next - 1 - ENTRIES} replaces taken over ${to - from} ms, fresh key past the bound refused; parent 20 ms timer max gap ${gap.max} ms over ${gap.n} samples`);

    const settled = await settle(rig, frame, next - 1 + 1);
    const after = await summaryOf(frame);
    expect(after.saved.slice().sort((a, b) => a - b), 'the canary and every taken number, once each').toEqual(range(0, next - 1));
    expect(rig.stub.puts[1]!.body.changes.length, 'the first part is as many changes as the cap lets one batch carry').toBe(PAGE_MEMORY_MAX_CHANGES);
    expect(changesOf(rig.stub, 1).length, 'every held key went out once').toBe(ENTRIES);
    // The bursts re-save the first `BURST` keys of the ring (each burst is one pass over them); the others keep their fill.
    expect(changesOf(rig.stub, 1).every((c) => c.value === (Number(c.key.slice(1)) < BURST ? '2' : '1')), 'each carries its latest value').toBe(true);
    expect(settled.gap.n, 'the parent timer kept sampling through the settle').toBeGreaterThanOrEqual(5);
    expect(settled.gap.max, `the parent's largest gap through the settle stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
    say(`HOLD-ENTRIES-SETTLE ${next} numbers told in ${settled.to - settled.from} ms (the next tick included); parent 20 ms timer max gap ${settled.gap.max} ms over ${settled.gap.n} samples`);
  }, 180_000);

  it('re-saving ONE held key on the port itself at the highest admitted rate: the numbers held stop at their bound, the excess is refused too-fast by number, and the main thread stays free through the stall and the settle', async () => {
    const rig = await openRig();
    const frame = await stalled(rig);
    // Ten-digit save numbers, so the bound is reached in about 105 000 saves: each counts ten bytes of the numbers tally.
    const FIRST = 2_000_000_000;
    const digits = String(FIRST).length;
    const fit = Math.floor(MEMORY_HOLD_MAX_NUMBER_BYTES / digits);
    await frame.evaluate((n) => (window as unknown as StallWin).__start(n), FIRST + 1);
    const burst = BURST;
    const gapMs = BURST_GAP_MS;
    const [from, to, next] = await frame.evaluate((a) => (window as unknown as StallWin).__bursts(a[0]!, a[1]!, a[2]!, a[3]!, a[4]!), [burst, gapMs, 3000, fit + 3 * burst, 0]);
    expect(to - from, 'the page re-saved for at least 3 s').toBeGreaterThanOrEqual(3000);
    const last = next - 1;
    await settledCount(frame);
    const gap = within(await gapsOf(rig.page), from, to);
    const heard = await summaryOf(frame);
    expect(heard.saved.length + heard.other, 'while the write stalls the page hears refusals only').toBe(0);
    // The taken saves are the first `fit`: every number after them is refused, by its own number, and no number before.
    expect(heard.refused.map(([n]) => n), 'the saves past the numbers bound are refused, each by its own number').toEqual(range(FIRST + fit + 1, last));
    expect(heard.refused.every(([, why]) => why === 'too-fast'), 'every refusal is too-fast').toBe(true);
    // The one batch in flight is the canary's: the stall may outlast the call's own timeout, which sends the same batch again.
    expect(new Set(rig.stub.puts.map((p) => p.body.id)).size, 'one batch went out and it is held').toBe(1);
    // The numbers held, inferred from the taken saves: ten bytes each, at the bound to the byte, and not one save more.
    const heldNumbers = fit * digits;
    expect(heldNumbers, 'the numbers held never passed their bound').toBeLessThanOrEqual(MEMORY_HOLD_MAX_NUMBER_BYTES);
    expect(heldNumbers + digits, 'one more number would not have fit').toBeGreaterThan(MEMORY_HOLD_MAX_NUMBER_BYTES);
    expect(heard.refused.length, 'a good many more saves than the bound were posted').toBeGreaterThanOrEqual(3 * burst);
    expect(gap.n, 'the parent timer kept sampling').toBeGreaterThanOrEqual(20);
    expect(gap.max, `the parent's largest gap stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
    say(`HOLD-ONEKEY-MEASURE one key saved ${last - FIRST} times over ${to - from} ms at ${burst} a ${gapMs} ms: ${fit} taken (${heldNumbers} of ${MEMORY_HOLD_MAX_NUMBER_BYTES} bytes of numbers held at the refusal), ${heard.refused.length} refused too-fast; parent 20 ms timer max gap ${gap.max} ms over ${gap.n} samples`);

    // The write answers: every held number is told the key's answer, once, and no refused number is told saved.
    const settled = await settle(rig, frame, fit + 1);
    const after = await summaryOf(frame);
    expect(after.saved.length, 'every held number told saved').toBe(fit + 1);
    expect(new Set(after.saved).size, 'none told twice').toBe(fit + 1);
    expect(after.saved.slice().sort((a, b) => a - b), 'exactly the canary and the taken numbers').toEqual([0, ...range(FIRST + 1, FIRST + fit)]);
    expect(after.refused.length, 'no refused number was told again').toBe(heard.refused.length);
    const second = rig.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'one'))!;
    expect(second.body.changes, 'the key went out once, with its last taken value').toEqual([{ key: 'one', value: String(FIRST + fit), seenRev: 0 }]);
    expect(settled.gap.n, 'the parent timer kept sampling through the settle').toBeGreaterThanOrEqual(5);
    expect(settled.gap.max, `the parent's largest gap through the settle stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
    say(`HOLD-ONEKEY-SETTLE ${fit + 1} numbers told in ${settled.to - settled.from} ms (the next tick included); parent 20 ms timer max gap ${settled.gap.max} ms over ${settled.gap.n} samples`);
  }, 240_000);

  it('carried finding 2 of wave M2b: an earlier save that lands after the hold refused a later save of the same key leaves the earlier value visible, for pageMemory.read and for getItem', async () => {
    const rig = await openRig();
    // The page's OWN helper saves `b1` twice (numbers 0 and 1); the raw port fills the hold in between, with numbers well apart.
    const { frame } = await mount(rig, fixture('', STALL_PAGE));
    /** What the page reads of `b1`, by its two faces (runs in the frame). */
    const visible = (): { read: unknown; item: string | null } =>
      ({ read: (window as unknown as { pageMemory: { read(k: string): unknown } }).pageMemory.read('b1'), item: localStorage.getItem('b1') });
    rig.stub.stall = true;
    await frame.evaluate(() => { void (window as unknown as { pageMemory: { save(k: string, v: unknown): Promise<unknown> } }).pageMemory.save('b1', 'one'); });
    await until('the helper\'s first send in flight, held unanswered', () => rig.stub.held.length >= 1 || null);
    expect(rig.stub.held[0]!.body.changes.map((c) => c.key), 'the batch in flight is the helper\'s save of b1').toEqual(['b1']);
    // Fill the hold to its changes bound as the entries row does (half a window each, so every refusal below is the hold's).
    await frame.evaluate((n) => (window as unknown as StallWin).__start(n), 1_000_000);
    const half = MEMORY_HOLD_MAX_CHANGES / 2;
    await frame.evaluate((a) => (window as unknown as StallWin).__fill(a[0]!, a[1]!), [0, half]);
    await sleep(PAGE_MEMORY_RATE_WINDOW_MS + 100);
    await frame.evaluate((a) => (window as unknown as StallWin).__fill(a[0]!, a[1]!), [half, half]);
    await sleep(PAGE_MEMORY_RATE_WINDOW_MS + 200);
    // The later save of the same key: `b1` is in flight, not held, so it is a fresh entry past the bound and refused at once.
    await frame.evaluate(() => { void (window as unknown as { pageMemory: { save(k: string, v: unknown): Promise<unknown> } }).pageMemory.save('b1', 'two'); });
    await until('the later number refused too-fast by the hold', async () => (await opsOf(frame)).some((o) => o.t === 'refused' && o.n === 1 && o.why === 'too-fast') || null);
    expect(rig.stub.puts.length, 'still only the first batch went out').toBe(1);
    const mid = await frame.evaluate(visible);
    expect(mid, 'the earlier save is still out, so its value is what the page reads (the old rule read the confirmed value, none)').toEqual({ read: 'one', item: 'one' });
    // The write answers: the earlier number lands, and the page still reads its value.
    await rig.stub.release();
    await until('the earlier number told saved', async () => (await opsOf(frame)).some((o) => o.t === 'saved' && o.n === 0) || null);
    const after = await frame.evaluate(visible);
    expect(after, 'the visible value is the one the server holds').toEqual({ read: 'one', item: 'one' });
    expect(changesOf(rig.stub).filter((c) => c.key === 'b1').map((c) => c.value), 'the server was sent b1 once, with the earlier value').toEqual(['"one"']);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
  }, 180_000);
});

// ---- M2a.4: the walls ------------------------------------------------------------------------------------------------------------

describe('the crossing\'s walls in a real browser (M2a.4)', () => {
  it('a save lands for the mounted page and only it', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('', `
window.__send=function(){var p=window.__got;
  p.postMessage({t:'save',v:1,n:1,key:'../other.html',value:'1'});
  p.postMessage({t:'save',v:1,n:2,key:'other-project/specs/z.html',value:'1'});
  p.postMessage({t:'save',v:1,n:3,key:'x-page',value:'1',page:'other.html'});
  p.postMessage({t:'save',v:1,n:4,key:'x-project',value:'1',project:'project-b'});
  p.postMessage({t:'save',v:1,n:5,key:'x-view',value:'1',view:':other',section:'plans',path:'z.html'});
  p.postMessage({t:'save',v:1,n:6,key:'x-label',value:'1',label:'folder-x'});
  p.postMessage({t:'save',v:1,n:7,key:'tail',value:'1'});
};`));
    await frame.evaluate(() => (window as unknown as { __send(): void }).__send());
    // The tail is posted after every other save and the worker is in order, so when it lands every earlier admitted save has
    // landed with it or before it: what is absent now was dropped, not late.
    await until('the tail save at the stub', () => changesOf(rig.stub).some((c) => c.key === 'tail') || null);
    await until('the tail answered on the port', async () => (await opsOf(frame)).some((o) => o.n === 7) || null);
    const keys = changesOf(rig.stub).map((c) => c.key).sort();
    expect(keys, 'only the three well-formed saves were written; none of the four with an extra field').toEqual(['../other.html', 'other-project/specs/z.html', 'tail']);
    for (const put of rig.stub.puts) {
      expect(put.path, 'the project door').toBe('/api/docs-page-memory');
      expect(put.query, 'every PUT names the mounted page, exactly').toEqual(MOUNTED_QUERY);
      expect(put.headers[DOCS_REQUEST_HEADER], 'the docs marker header rides every PUT').toBe(DOCS_REQUEST_HEADER_VALUE);
    }
    expect((await opsOf(frame)).filter((o) => o.t === 'refused'), 'the four dropped saves are dropped, not refused: no word came back').toEqual([]);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
  }, 120_000);

  it('parent.postMessage still changes nothing: a save sent on the port lands, the same save sent by parent.postMessage does not', async () => {
    const rig = await openRig();
    const { frame } = await mount(rig, fixture('', `
window.__both=function(){
  window.__got.postMessage({t:'save',v:1,n:1,key:'via-port',value:'1'});
  parent.postMessage({t:'save',v:1,n:2,key:'via-parent',value:'1'},'*');
  parent.postMessage({t:'ready',v:1,nonce:'${'0'.repeat(32)}'},'*');
};`));
    const sent = Date.now();
    await frame.evaluate(() => (window as unknown as { __both(): void }).__both());
    // Positives first: the parent window received both messages, and the port's save landed (the control's latency).
    await until('the parent window to receive both messages', async () => (await rig.page.evaluate(() => (window as unknown as HostWin).__msgs.length)) >= 2 || null);
    const landed = await until('the save sent on the port at the stub', () => rig.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'via-port')) ?? null);
    const control = landed.at - sent;
    const bound = windowFrom(control);
    await sleep(bound);
    say(`PARENT-POST-MEASURE the port's save landed after ${control} ms; the negative waited ${bound} ms`);
    expect(changesOf(rig.stub).map((c) => c.key), 'only the port\'s save was written').toEqual(['via-port']);
    expect(rig.stub.puts.length, 'one PUT, for the port\'s save').toBe(1);
    expect(rig.stub.stray, 'the parent\'s messages asked the server for nothing').toEqual([]);
  }, 120_000);

  it('floods leave the main thread free: 10 posts of a 200 MiB string and 4 of a 5-million-object array, the longest gap under 250 ms', async (ctx: TestContext) => {
    const BOUND_MS = 250;
    // 1. MEASURE whether the frame is isolated, in this browser: E10's busy loop, shortened to 1 s, in a scripted frame with no
    // opening, while the parent's 20 ms timer runs. Isolated means the parent's largest gap stays under the bound.
    const probe = await openRig();
    await mount(probe, `<!doctype html><html><head><meta charset="utf-8"><title>busy</title></head><body><script>
addEventListener('load', function () { setTimeout(function () {
  var start = Date.now();
  for (var end = Date.now() + 1000; Date.now() < end;);
  parent.postMessage({ busy: [start, Date.now()] }, '*');
}, 300); });</script></body></html>`, { keep: false });
    const busy = await until('the frame to report its busy loop', () => probe.page.evaluate(() =>
      (window as unknown as { __msgs: { busy?: [number, number] }[] }).__msgs.find((x) => x?.busy !== undefined)?.busy ?? null), 40_000);
    const isolation = within(await gapsOf(probe.page), busy[0], busy[1]);
    const isolated = busy[1] - busy[0] >= 900 && isolation.n >= 20 && isolation.max < BOUND_MS;
    say(`FLOOD-ISOLATION-MEASURE busy loop ${busy[1] - busy[0]} ms: parent 20 ms timer max gap ${isolation.max} ms over ${isolation.n} samples -> ${isolated ? 'isolated' : 'NOT isolated'}`);
    if (!isolated) {
      say(`FLOOD-SKIP the frame is not isolated in this browser (a 1 s busy loop in the frame left a ${isolation.max} ms gap in the parent's timer, bound ${BOUND_MS} ms), so a flood costs what a busy loop costs here; the design measured the same of the headless shell`);
      ctx.skip();
    }
    // CONTROL (the hazard is visible): the same 1 s loop in the parent itself shows a gap over 900 ms.
    const control = await openRig();
    const [cs, ce] = await control.page.evaluate(() => { const start = Date.now(); for (const end = Date.now() + 1000; Date.now() < end;); return [start, Date.now()] as [number, number]; });
    await until('two more ticks after the loop', async () => (await gapsOf(control.page)).filter((g) => g.t > ce).length >= 2 || null);
    expect(within(await gapsOf(control.page), cs, ce).max, 'CONTROL: the timer sees the hazard').toBeGreaterThan(900);

    // 2. The two flood pages, each in a fresh page, posted on the port; then one well-formed save AFTER them. The worker is in
    // order, so when that save lands the worker has dropped every flood message.
    const flood = `
window.__flood=function(kind){var p=window.__got;var start=Date.now();
  if(kind==='string'){var s='x'.repeat(200*1024*1024);for(var i=0;i<10;i++)p.postMessage({t:'save',v:1,n:i,key:'flood',value:s});}
  else{var a=new Array(5000000);for(var j=0;j<a.length;j++)a[j]={i:j};for(var k=0;k<4;k++)p.postMessage({t:'save',v:1,n:k,key:'flood',value:a});}
  return [start,Date.now()];};
window.__after=function(){window.__got.postMessage({t:'save',v:1,n:1000,key:'after',value:'1'});};`;
    for (const kind of ['string', 'objects'] as const) {
      const rig = await openRig();
      const { frame } = await mount(rig, fixture('', flood));
      const [start, posted] = await frame.evaluate((k) => (window as unknown as { __flood(k: string): [number, number] }).__flood(k), kind);
      await frame.evaluate(() => (window as unknown as { __after(): void }).__after());
      const landed = await until('the save posted after the flood at the stub', () => rig.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'after')) ?? null, 150_000);
      const gap = within(await gapsOf(rig.page), start, landed.at);
      say(`FLOOD-MEASURE ${kind}: posting took ${posted - start} ms in the frame, the worker was through ${landed.at - start} ms after the first post; parent 20 ms timer max gap ${gap.max} ms over ${gap.n} samples (bound ${BOUND_MS} ms)`);
      expect(gap.n, `${kind}: the parent timer kept sampling through the flood`).toBeGreaterThanOrEqual(20);
      expect(gap.max, `${kind}: the parent's largest gap stays under ${BOUND_MS} ms`).toBeLessThan(BOUND_MS);
      expect(changesOf(rig.stub).map((c) => c.key), `${kind}: none of the flood was written; only the save after it`).toEqual(['after']);
      expect((await opsOf(frame)).filter((o) => o.t === 'refused'), `${kind}: a dropped message is never answered`).toEqual([]);
      await rig.ctx.close();
      contexts.splice(contexts.indexOf(rig.ctx), 1);
    }
  }, 600_000);

  // Design T9, "another document receives the port". Its walls: the shell's policy lets no outside document into the frame; the
  // hello goes on the first load only and a second load closes the port; and the page key is the console's, so a port in any
  // hands writes only the opening page's own memory. The nonce is a cheap check against a stray first message, not a wall: the
  // page's own scripts can read it.
  describe('another document receives the port (design T9)', () => {
  it('a frame sent to about:blank before its first load: nothing there answers the hello, and nothing lands', async () => {
    // CONTROL: the same page without the navigation lands its save, and its latency bounds the negative below.
    const ctl = await openRig();
    const save = "localStorage.setItem('nav','1');";
    const ctlStart = Date.now();
    await mount(ctl, fixture('', save));
    const landed = await until('the control\'s save at the stub', () => ctl.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'nav')) ?? null);
    const latency = landed.at - ctlStart;

    // The navigating page: its first script navigates to about:blank (the policy lets only this through, MEASURED below).
    const rig = await openRig();
    const opening = keepOpening();
    const srcdoc = await buildPage(fixture('', save, "<script>location.href='about:blank';</script>"), opening);
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: opening });
    const frame = await frameOf(rig.page);
    // Positives: the frame did load, and it is no longer the page (about:blank, an empty document with no helper).
    await until('the frame to load', async () => (await rig.page.evaluate(() => (window as unknown as HostWin).__loads)) >= 1 || null);
    await until('the frame to stand on about:blank', () => frame.url() === 'about:blank' || null);
    const bound = windowFrom(latency);
    await sleep(bound);
    say(`NAVIGATED-MEASURE the frame url is ${frame.url()}, loads ${await rig.page.evaluate(() => (window as unknown as HostWin).__loads)}, onNavigated ${await rig.page.evaluate(() => (window as unknown as HostWin).__navigated)}; negative waited ${bound} ms`);
    expect(rig.stub.puts, 'no PUT reached the server').toEqual([]);
    expect(rig.stub.stray, 'nothing at all was asked of the server').toEqual([]);
    // What is in the frame now is a bare document: it holds neither the helper nor a port.
    expect(await frame.evaluate(() => typeof (window as unknown as { pageMemory?: unknown }).pageMemory), 'the navigated document has no helper').toBe('undefined');
  }, 120_000);

  // The coordinator's ruling: a reload before the first load rebuilds the SAME srcdoc (same helper, seed and nonce), and the
  // console chose its target, so the hello reaching it gives the page nothing it did not have.
  it('a page that reloads itself before its first load is the same page: the hello reaches the rebuilt copy and its save lands for the mounted page only', async () => {
    const rig = await openRig();
    const opening = keepOpening([['seeded', '"s"', 3]]);
    // `window.name` survives the reload, so the guard reloads once.
    const html = fixture('', "localStorage.setItem('rl','1');", "<script>if(!window.name){window.name='r';location.reload();}</script>");
    const t0 = Date.now();
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: await buildPage(html, opening), m: opening });
    const frame = await frameOf(rig.page);
    const landed = await until('the rebuilt copy\'s save at the stub', () => rig.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'rl')) ?? null);
    const bound = windowFrom(landed.at - t0);
    await sleep(bound);
    expect(await frame.evaluate(() => window.name), 'the page did reload (its name survived)').toBe('r');
    expect(rig.stub.puts.length, 'exactly one PUT').toBe(1);
    expect(landed.query, 'it names the mounted page').toEqual(MOUNTED_QUERY);
    expect(landed.body.changes, 'it carries the page\'s one save').toEqual([{ key: 'rl', value: '"1"', seenRev: 0 }]);
    expect(await rig.page.evaluate(() => (window as unknown as HostWin).__navigated), 'onNavigated was never called').toBe(0);
    expect(await frame.evaluate(() => (window as unknown as { pageMemory: { read(k: string): unknown } }).pageMemory.read('seeded')), 'the reloaded document reads the seed\'s value').toBe('s');
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
    say(`RELOAD-MEASURE one PUT after ${landed.at - t0} ms, loads ${await rig.page.evaluate(() => (window as unknown as HostWin).__loads)}, negative waited ${bound} ms`);
  }, 120_000);

  // In this browser the shell's content policy refuses the navigation to the built document before the nonce is ever compared:
  // the document never receives the hello, so nothing is compared and nothing lands. The nonce is a cheap check against a stray
  // first message, never a wall; T9's walls are the shell's policy (no outside document in the frame), the hello on the first
  // load only, and the page key being the console's (see the next row).
  it('a self-built blob document that answers a hello with a WRONG nonce lands nothing: the shell refuses it before any nonce is compared (the nonce is a cheap check, not the wall)', async () => {
    const ctl = await openRig();
    const save = "localStorage.setItem('nav','1');";
    const ctlStart = Date.now();
    await mount(ctl, fixture('', save));
    const landed = await until('the control\'s save at the stub', () => ctl.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'nav')) ?? null);

    const rig = await openRig();
    const opening = keepOpening();
    const script = `var h='<!doctype html><script>addEventListener("message",function(e){var p=e.ports&&e.ports[0];if(!p)return;'
      + 'parent.postMessage({blobgot:1},"*");p.postMessage({t:"ready",v:1,nonce:"${'0'.repeat(32)}"});'
      + 'p.postMessage({t:"save",v:1,n:0,key:"blob",value:"1"});});<\\/script>';
      window.__blob='unset';
      try{location.href=URL.createObjectURL(new Blob([h],{type:'text/html'}));window.__blob='assigned';}catch(e){window.__blob=e.name;}`;
    const srcdoc = await buildPage(fixture('', save, `<script>${script}</script>`), opening);
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: opening });
    const frame = await frameOf(rig.page);
    await until('the frame to load', async () => (await rig.page.evaluate(() => (window as unknown as HostWin).__loads)) >= 1 || null);
    const bound = windowFrom(landed.at - ctlStart);
    await sleep(bound);
    const loads = await rig.page.evaluate(() => (window as unknown as HostWin).__loads);
    const nav = await rig.page.evaluate(() => (window as unknown as HostWin).__navigated);
    const blobgot = await rig.page.evaluate(() => (window as unknown as HostWin).__msgs.filter((m) => (m as { blobgot?: number } | null)?.blobgot === 1).length);
    say(`BLOB-MEASURE frame url ${frame.url().slice(0, 40)}, loads ${loads}, onNavigated ${nav}, the blob document received the hello ${blobgot} time(s); negative waited ${bound} ms`);
    expect(blobgot, 'the built document never received the hello').toBe(0);
    expect(rig.stub.puts, 'nothing landed').toEqual([]);
    expect(rig.stub.stray, 'nothing at all was asked of the server').toEqual([]);
  }, 120_000);

  // The honest T9 row: the page reads its own nonce out of its helper (the seed's text is in the page's first script) and a
  // document it built answers the hello correctly. Whatever lands must land only under the mounted page's key.
  it('a self-built blob document that knows the nonce and answers the hello correctly writes only the mounted page\'s own memory', async () => {
    const ctl = await openRig();
    const save = "localStorage.setItem('nav','1');";
    const ctlStart = Date.now();
    await mount(ctl, fixture('', save));
    const landed = await until('the control\'s save at the stub', () => ctl.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'nav')) ?? null);

    const rig = await openRig();
    const opening = keepOpening();
    const script = `var nonce='';for(var i=0;i<document.scripts.length;i++){var m=/"nonce":"([0-9a-f]{32})"/.exec(document.scripts[i].text);if(m){nonce=m[1];break;}}
      window.__nonce=nonce.length;
      var h='<!doctype html><script>addEventListener("message",function(e){var p=e.ports&&e.ports[0];if(!p)return;'
      + 'parent.postMessage({blobgot:1},"*");p.postMessage({t:"ready",v:1,nonce:"'+nonce+'"});'
      + 'p.postMessage({t:"save",v:1,n:0,key:"blob",value:"1"});});<\\/script>';
      try{location.href=URL.createObjectURL(new Blob([h],{type:'text/html'}));}catch(e){window.__blob=e.name;}`;
    const srcdoc = await buildPage(fixture('', save, `<script>${script}</script>`), opening);
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: opening });
    const frame = await frameOf(rig.page);
    await until('the frame to load', async () => (await rig.page.evaluate(() => (window as unknown as HostWin).__loads)) >= 1 || null);
    await sleep(windowFrom(landed.at - ctlStart));
    const loads = await rig.page.evaluate(() => (window as unknown as HostWin).__loads);
    const nav = await rig.page.evaluate(() => (window as unknown as HostWin).__navigated);
    const blobgot = await rig.page.evaluate(() => (window as unknown as HostWin).__msgs.filter((m) => (m as { blobgot?: number } | null)?.blobgot === 1).length);
    say(`T9-BLOB-MEASURE frame url ${frame.url().slice(0, 40)}, loads ${loads}, onNavigated ${nav}, the blob document received the hello ${blobgot} time(s), ${rig.stub.puts.length} PUT(s), keys ${JSON.stringify(changesOf(rig.stub).map((c) => c.key))}`);
    for (const put of rig.stub.puts) expect(put.query, 'every PUT names the mounted page and nothing else').toEqual(MOUNTED_QUERY);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
    expect(blobgot, 'the built document never received the hello').toBe(0);
    expect(rig.stub.puts, 'the shell refused the navigation, so the hello never arrived: nothing landed').toEqual([]);
  }, 120_000);

  // Wall one of T9: the shell's policy lets no outside document into the frame.
  it('a frame sent to an outside address before its first load: no outside document holds the port', async () => {
    const ctl = await openRig();
    const save = "localStorage.setItem('nav','1');";
    const ctlStart = Date.now();
    await mount(ctl, fixture('', save));
    const landed = await until('the control\'s save at the stub', () => ctl.stub.puts.find((p) => p.body.changes.some((c) => c.key === 'nav')) ?? null);

    const rig = await openRig();
    const opening = keepOpening();
    const target = `${origins.b}/outside#${opening.seed.nonce}`;
    const before = origins.hits.length;
    const srcdoc = await buildPage(fixture('', save, `<script>location.href=${JSON.stringify(target)};</script>`), opening);
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: opening });
    const frame = await frameOf(rig.page);
    await until('the frame to load', async () => (await rig.page.evaluate(() => (window as unknown as HostWin).__loads)) >= 1 || null);
    await sleep(windowFrom(landed.at - ctlStart));
    const asked = origins.hits.slice(before).filter((h) => h.path.startsWith('/outside'));
    const got = await rig.page.evaluate(() => (window as unknown as HostWin).__msgs.filter((m) => (m as { outsidegot?: number } | null)?.outsidegot === 1).length);
    say(`T9-OUTSIDE-MEASURE frame url ${frame.url()}, the outside origin was asked for the page ${asked.length} time(s), the outside document received the hello ${got} time(s), ${rig.stub.puts.length} PUT(s)`);
    expect(asked, 'the outside origin gets no request for the page').toEqual([]);
    expect(got, 'no outside document received the hello').toBe(0);
    expect(rig.stub.puts, 'nothing landed').toEqual([]);
  }, 120_000);
  });

  it('a save not yet saved is answered once: a 503 three times then 200 resolves the page\'s promise once, with the same batch id four times', async () => {
    const rig = await openRig();
    for (let i = 0; i < 3; i += 1) rig.stub.queue.push({ status: 503, body: { ok: false, error: 'unavailable' } });
    const { frame } = await mount(rig, fixture('', `
window.__res=[];
window.__save=function(){window.pageMemory.save('k',1).then(function(a){window.__res.push(a);});};`));
    const t0 = Date.now();
    await frame.evaluate(() => (window as unknown as { __save(): void }).__save());
    const first = await until('the first PUT', () => rig.stub.puts[0] ?? null);
    const res = await until('the promise to resolve', async () => {
      const r = await read(frame, () => (window as unknown as { __res: unknown[] }).__res);
      return r !== null && r.length > 0 ? r : null;
    }, 60_000);
    expect(res, 'resolved once, with ok').toEqual([{ ok: true }]);
    expect(rig.stub.puts.length, 'the stub saw the batch four times: three 503s and the 200').toBe(4);
    expect(new Set(rig.stub.puts.map((p) => p.body.id)).size, 'the same batch id every time').toBe(1);
    expect(rig.stub.puts.map((p) => JSON.stringify(p.body)).filter((b, _i, all) => b !== all[0]), 'the batch is resent unchanged').toEqual([]);
    expect(rig.stub.puts[0]!.body.changes, 'the save the page made').toEqual([{ key: 'k', value: '1', seenRev: 0 }]);
    // Negative, after the positive: no further PUT and no second resolution inside the window the first try's latency bounds.
    const bound = windowFrom(first.at - t0);
    await sleep(bound);
    expect(rig.stub.puts.length, 'no fifth PUT').toBe(4);
    expect(await frame.evaluate(() => (window as unknown as { __res: unknown[] }).__res.length), 'still one resolution').toBe(1);
  }, 120_000);
});

// ---- M2b.3: every scripted opening carries the helper, and the page runs to its end under each ------------------------------------
//
// The walls view gives every scripted build an opening (`keep`, `read-only` or `none`), so every scripted page carries the helper
// (design §4.1; plan M2b.3, review 5050's N15: a jsdom srcdoc frame runs no script, so this is the claim in a real browser). What
// is mounted is `MockupFrame` (this file's one bundle) over the page `buildMockupSrcdoc` writes for each opening, the walls view's own
// builder, never the view: the view's choice of opening is the jsdom case "helper on every scripted opening". The fixture page calls
// `pageMemory.save` and `localStorage.setItem` and then writes "done" into its body, so a call that threw, or a helper that failed to
// define either, leaves the body without it. Each page also records the answer its `save` gets: `keep` is answered by the console
// (the stub), `read-only` and `none` by the helper itself, with the word the design gives them.
describe('every opening runs to its end (M2b.3)', () => {
  const seed: PageMemorySeed = { nonce: randomBytes(16).toString('hex'), epoch: 1, revision: 2, values: [['old', '"v"', 1]] };
  const openings: readonly (readonly [string, MemoryOpening, { readonly ok: boolean; readonly why?: string }])[] = [
    ['keep over a seeded row', keepOpening([['old', '"v"', 1]]), { ok: true }],
    ['keep over no row (an empty seed)', keepOpening([]), { ok: true }],
    ['read-only (an earlier version)', { mode: 'read-only', seed }, { ok: false, why: 'not-kept-here' }],
    ['none (an outside host, a draft, a local default, an unmeasured page, an earlier version off its view, a folder gone)', { mode: 'none' }, { ok: false, why: 'no-memory-here' }],
  ];

  it.each(openings)('%s: the page saves, sets an item and writes done', async (_name, opening, answer) => {
    const rig = await openRig();
    const srcdoc = await buildPage(fixture('<p id="o"></p>', `
window.__answers=[];
window.pageMemory.save('k',1).then(function(a){window.__answers.push(a);});
localStorage.setItem('ls','v');
document.getElementById('o').textContent='done';`), opening);
    await rig.page.evaluate(({ s, m }) => (window as unknown as HostWin).__mount(s, m), { s: srcdoc, m: opening.mode === 'keep' ? opening : null });
    const frame = await frameOf(rig.page);
    const done = await until('the page to write done into its body', async () => (await read(frame, () => document.getElementById('o')?.textContent)) === 'done' || null);
    expect(done).toBe(true);
    const answers = await until('the answer to the page\'s save', async () => {
      const a = await read(frame, () => (window as unknown as { __answers: unknown[] }).__answers);
      return a !== null && a.length > 0 ? a : null;
    }, 30_000);
    expect(answers, 'the one answer the opening gives a save').toEqual([answer]);
    if (opening.mode === 'keep') {
      await until('the PUT carrying the save and the item', () => {
        const keys = changesOf(rig.stub).map((c) => c.key);
        return keys.includes('k') && keys.includes('ls') || null;
      });
    }
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
  }, 120_000);
});

// ---- M2b.4: the port tells the view each answer ----------------------------------------------------------------------------------
//
// The view's focus check (design §5.5) tells the console's own batches from another hand's by the `prev` and `revision` of each
// answer the real port settles. The real port is opened by the real frame (`__mount` hands it to the entry's `onPort`, which records
// what `onAnswered` tells), the stub answers each PUT at its next revision, and a 503 is a retry the port does not report.
describe('the port reports each answer (M2b.4)', () => {
  it('each answer of verdicts is reported with its prev and revision, once, and a retried 503 reports nothing', async () => {
    const rig = await openRig();
    rig.stub.queue.push({ status: 503, body: { ok: false, error: 'unavailable' } });
    const { frame } = await mount(rig, fixture('', `
window.__save=function(k){window.pageMemory.save(k,1);};`));
    const answered = (): Promise<{ prev: number; revision: number }[]> =>
      rig.page.evaluate(() => (window as unknown as HostWin).__answered);
    await frame.evaluate(() => (window as unknown as { __save(k: string): void }).__save('a'));
    // The first try is the 503 (a retry): nothing is reported until the batch is answered 200 on the retry.
    await until('the first try', () => rig.stub.puts[0] ?? null);
    expect(await answered(), 'a failed try is not an answer').toEqual([]);
    await until('the retry to be answered', async () => ((await answered()).length > 0 ? true : null), 30_000);
    expect(rig.stub.puts.length, 'one 503 and the retry').toBe(2);
    expect(await answered()).toEqual([{ prev: 0, revision: 1 }]);
    await frame.evaluate(() => (window as unknown as { __save(k: string): void }).__save('b'));
    await until('the second answer', async () => ((await answered()).length > 1 ? true : null), 30_000);
    expect(await answered(), 'each answer, with the stub\'s own prev and revision').toEqual([{ prev: 0, revision: 1 }, { prev: 1, revision: 2 }]);
    expect(rig.stub.stray, 'nothing but the memory door was asked').toEqual([]);
  }, 120_000);
});
