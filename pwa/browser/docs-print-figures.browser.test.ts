// @vitest-environment node
// Print stage 2's browser leg (X2 P5.5; spec 2026-11-18 4.6 "Stage 2, drawn figures"; plan Task P5.5).
//
// Lab PRINT-L1 (Step 0, measured before any build; `CCRC_MEASURE=1`, nothing asserted): the pinned library's own print run, the frame
// drawing each Mermaid figure again for print and handing it over as PNG text (`DocFrame.printFigures()` and `onPrintFigure`), timed
// on desktop Chromium at a desktop and a phone width, then each PNG checked, decoded and re-encoded on a console canvas as the console
// will (the decode and the re-encode timed too). The page is a bare one on a loopback origin that loads the library's own host module
// (`dist/host`, which imports only its own files), so this measures the library's draw and nothing of ccrc's wiring, which does not
// exist yet. The documents: thirty figures (the plan's lab), twenty-four (the most the library's Mermaid gate admits in one document,
// `MERMAID_GATE_DEFAULTS.maxFences`) and six; each figure is one of the reader lab's six real-shaped figures, in turn.
//
// Run: `( cd pwa && CCRC_MEASURE=1 CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config
// vitest.browser.config.ts browser/docs-print-figures.browser.test.ts )`, through `ccrc test`.
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { loadavg } from 'node:os';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { chromium, type Browser, type BrowserContextOptions } from 'playwright-core';
import { render, scanRefs } from '@synapsium-labs/pinax-lib/render';
import { mermaidGate } from '@synapsium-labs/pinax-lib/frame';
import { LAB_FIGURES } from '../src/readerLab/fixtures';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import { READER_HTML_MAX_BYTES } from '../src/lib/readerLimits';
import { MEASURE } from './measurement';
import { resolveChrome, startOrigins, type Origins } from './harness';

const require_ = createRequire(import.meta.url);
/** The library's package root, found through its own package.json export. */
const LIB_ROOT = dirname(require_.resolve('@synapsium-labs/pinax-lib/package.json'));
const LIB_DIST = join(LIB_ROOT, 'dist');

/** A Markdown document of `count` figures, each under its own heading with a line of words, the lab's six figures in turn. */
function figuresDoc(count: number): string {
  const parts = [`# Print lab: ${count} figures\n\n`];
  for (let k = 0; k < count; k += 1) parts.push(`## Figure ${k + 1}\n\nWords before figure ${k + 1}.\n\n`, LAB_FIGURES[k % LAB_FIGURES.length] as string);
  return parts.join('');
}

/** The render input the host mounts, made in this node process by the library's own `render` and `scanRefs`. */
function renderInputOf(src: string): { result: unknown; scan: unknown } {
  const r = render(src, { maxBytes: DOCS_RENDER_GATE_BYTES, maxHtmlBytes: READER_HTML_MAX_BYTES });
  if (r.outcome !== 'rendered') throw new Error(`render: ${r.outcome}`);
  const refs = scanRefs(src, { maxBytes: DOCS_RENDER_GATE_BYTES });
  return { result: { outcome: r.outcome, html: r.html, meta: { title: r.meta.title, frontList: r.meta.frontList } }, scan: { mermaid: refs.mermaid } };
}

function asset(rel: string): string {
  return readFileSync(join(LIB_ROOT, 'assets', rel), 'utf8');
}

const LAB_PAGE = '<!doctype html><meta charset="utf-8"><title>print lab</title><body style="margin:0">'
  + '<div id="host" style="width:100%;height:700px"></div>'
  + '<script type="module">import { mountDocFrame } from "/lib/host/index.js"; window.__lab = { mountDocFrame };</script></body>';

let browser: Browser | undefined;
let origins: Origins | undefined;

/** Serves the library's `dist` under `/lib/` (JavaScript only, inside `dist`), and the lab page. */
function libRoutes(): Record<string, (h: { path: string }) => { status?: number; headers: Record<string, string>; body: string }> {
  const routes: Record<string, (h: { path: string }) => { status?: number; headers: Record<string, string>; body: string }> = {
    '/lab.html': () => ({ headers: { 'content-type': 'text/html; charset=utf-8' }, body: LAB_PAGE }),
  };
  const add = (dir: string): void => {
    for (const name of readdirJs(join(LIB_DIST, dir))) {
      const file = join(LIB_DIST, dir, name);
      routes[`/lib/${dir}/${name}`] = () => ({ headers: { 'content-type': 'text/javascript; charset=utf-8' }, body: readFileSync(file, 'utf8') });
    }
  };
  for (const dir of ['host', 'frame', 'enhance', 'render', 'conformance', 'highlight']) add(dir);
  return routes;
}

function readdirJs(dir: string): string[] {
  return readdirSync(dir).filter((n) => n.endsWith('.js') && normalize(join(dir, n)).startsWith(LIB_DIST + sep));
}

beforeAll(async () => {
  if (!MEASURE) return;
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true, args: ['--enable-precise-memory-info'] });
  origins = await startOrigins(libRoutes());
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await origins?.close();
});

/** One print run's reading. */
interface RunReading {
  readonly figures: number;
  readonly gateInline: boolean;
  readonly mountToReadyMs: number | null;
  readonly fallback: string | null;
  readonly commandAnswered: string;
  readonly arrived: number;
  readonly n: number | null;
  readonly firstMs: number | null;
  readonly lastMs: number | null;
  readonly gapsMs: { readonly median: number | null; readonly max: number | null };
  readonly pngBytes: { readonly min: number | null; readonly median: number | null; readonly max: number | null; readonly total: number };
  readonly sides: { readonly maxW: number | null; readonly maxH: number | null };
  readonly checkMs: { readonly median: number | null; readonly max: number | null; readonly total: number };
  readonly longTasks: { readonly count: number; readonly maxMs: number; readonly totalMs: number };
  readonly heapMiB: { readonly before: number; readonly after: number };
}

const VIEWS: Readonly<Record<'desktop' | 'phone', BrowserContextOptions>> = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
};

/** Mounts `count` figures' document, waits for `ready`, asks for the print run and reads every figure handed over, each checked,
 *  decoded and re-encoded on a canvas of the page (the console's side). `cpu`: a CDP CPU throttling rate (1 for none). */
async function oneRun(view: 'desktop' | 'phone', count: number, cpu: number): Promise<RunReading> {
  if (browser === undefined || origins === undefined) throw new Error('no browser');
  const ctx = await browser.newContext(VIEWS[view]);
  try {
    const page = await ctx.newPage();
    await page.goto(`${origins.a}/lab.html`);
    await page.waitForFunction(() => (window as unknown as { __lab?: unknown }).__lab !== undefined);
    if (cpu !== 1) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    }
    const src = figuresDoc(count);
    const input = renderInputOf(src);
    const refs = scanRefs(src, { maxBytes: DOCS_RENDER_GATE_BYTES });
    const gate = mermaidGate(refs.mermaid);
    const assets = {
      guard: asset('frame/guard.js'), bootstrap: asset('frame/bootstrap.js'), enhance: asset('frame/enhance.js'), css: asset('frame/reader.css'),
      ...(gate.inline ? { mermaid: asset('mermaid/mermaid.frame.js') } : {}),
    };
    const reading = await page.evaluate(async ({ doc, assets, count, gateInline }) => {
      type Fig = { i: number; n: number; png: string };
      const w = window as unknown as { __lab: { mountDocFrame: (el: HTMLElement, o: unknown) => { printFigures(): void; destroy(): void } } };
      const now = (): number => performance.now();
      const long: number[] = [];
      try {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(e.duration); }).observe({ type: 'longtask', buffered: false });
      } catch { /* no long-task timing in this engine */ }
      const heap = (): number => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
      const heapBefore = heap();
      let ready = false;
      let fallback: string | null = null;
      const got: { i: number; n: number; at: number; bytes: number; w: number; h: number; checkMs: number }[] = [];
      let tCmd = 0;
      const checks: Promise<void>[] = [];
      const check = async (f: Fig, at: number): Promise<void> => {
        const t0 = now();
        const bin = atob(f.png);
        const bytes = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k += 1) bytes[k] = bin.charCodeAt(k);
        const dv = new DataView(bytes.buffer);
        const hw = dv.getUint32(16);
        const hh = dv.getUint32(20);
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext('2d')?.drawImage(bmp, 0, 0);
        bmp.close();
        await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
        got.push({ i: f.i, n: f.n, at, bytes: bytes.length, w: hw, h: hh, checkMs: now() - t0 });
      };
      const t0 = now();
      let readyAt: number | null = null;
      const el = document.getElementById('host') as HTMLElement;
      const frame = w.__lab.mountDocFrame(el, { document: doc, adapters: {
        assets, watchdogMs: 120000, mermaidDraw: 'on-request', title: 'print lab', focus: false,
        onReady: () => { ready = true; readyAt = now() - t0; },
        onFallback: (r: string) => { fallback = r; },
        onPrintFigure: (f: Fig) => { checks.push(check(f, now() - tCmd)); },
      } });
      const until = async (p: () => boolean, ms: number): Promise<boolean> => {
        const end = now() + ms;
        while (!p()) { if (now() > end) return false; await new Promise((r) => setTimeout(r, 25)); }
        return true;
      };
      await until(() => ready || fallback !== null, 120000);
      let commandAnswered = 'not asked';
      if (ready) {
        tCmd = now();
        try { frame.printFigures(); commandAnswered = 'asked'; } catch (e) { commandAnswered = `threw ${String(e)}`; }
        // Every figure that will come, or 60 s, or 15 s with nothing at all (the gate kept Mermaid out).
        await until(() => checks.length >= Math.min(count, 64), gateInline ? 60000 : 15000);
        await Promise.all(checks);
      }
      frame.destroy();
      return { readyAt, fallback, commandAnswered, got, long, heapBefore, heapAfter: heap() };
    }, { doc: input, assets, count, gateInline: gate.inline });
    const sorted = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);
    const med = (xs: number[]): number | null => (xs.length === 0 ? null : (sorted(xs)[Math.floor((xs.length - 1) / 2)] as number));
    const max = (xs: number[]): number | null => (xs.length === 0 ? null : Math.max(...xs));
    const ats = reading.got.map((g) => g.at).sort((a, b) => a - b);
    const gaps = ats.slice(1).map((a, k) => a - (ats[k] as number));
    const r1 = (x: number | null): number | null => (x === null ? null : Math.round(x));
    return {
      figures: count,
      gateInline: gate.inline,
      mountToReadyMs: r1(reading.readyAt),
      fallback: reading.fallback,
      commandAnswered: reading.commandAnswered,
      arrived: reading.got.length,
      n: reading.got[0]?.n ?? null,
      firstMs: r1(ats[0] ?? null),
      lastMs: r1(ats[ats.length - 1] ?? null),
      gapsMs: { median: r1(med(gaps)), max: r1(max(gaps)) },
      pngBytes: {
        min: reading.got.length === 0 ? null : Math.min(...reading.got.map((g) => g.bytes)), median: med(reading.got.map((g) => g.bytes)),
        max: max(reading.got.map((g) => g.bytes)), total: reading.got.reduce((s, g) => s + g.bytes, 0),
      },
      sides: { maxW: max(reading.got.map((g) => g.w)), maxH: max(reading.got.map((g) => g.h)) },
      checkMs: { median: r1(med(reading.got.map((g) => g.checkMs))), max: r1(max(reading.got.map((g) => g.checkMs))), total: Math.round(reading.got.reduce((s, g) => s + g.checkMs, 0)) },
      longTasks: { count: reading.long.length, maxMs: Math.round(max(reading.long) ?? 0), totalMs: Math.round(reading.long.reduce((s, x) => s + x, 0)) },
      heapMiB: { before: Math.round(reading.heapBefore / 1048576), after: Math.round(reading.heapAfter / 1048576) },
    };
  } finally {
    await ctx.close();
  }
}

describe.runIf(MEASURE)('lab PRINT-L1: the library\'s print run, timed (CCRC_MEASURE=1; one PRINT-L1 line each, nothing asserted)', () => {
  const RUNS = 3;
  const rows: { view: 'desktop' | 'phone'; count: number; cpu: number }[] = [
    { view: 'desktop', count: 30, cpu: 1 },
    { view: 'desktop', count: 24, cpu: 1 },
    { view: 'phone', count: 24, cpu: 1 },
    { view: 'phone', count: 24, cpu: 4 },
    { view: 'desktop', count: 6, cpu: 1 },
    { view: 'phone', count: 6, cpu: 4 },
  ];
  for (const row of rows) {
    it(`PRINT-L1 ${row.view} ${row.count} figures, cpu x${row.cpu}`, async () => {
      for (let k = 0; k < RUNS; k += 1) {
        const load = loadavg()[0];
        const r = await oneRun(row.view, row.count, row.cpu);
        const line = `PRINT-L1 ${JSON.stringify({ ...row, run: k + 1, load: Math.round((load ?? 0) * 10) / 10, ...r })}`;
        console.log(line);
        // The runner keeps a passing case's console to itself: `CCRC_LAB_OUT` names a file (in the session's temp root) to append to.
        const out = process.env['CCRC_LAB_OUT'];
        if (out !== undefined && out !== '') appendFileSync(out, line + '\n');
      }
    }, 600_000);
  }
});

describe.runIf(!MEASURE)('the lab is measured only when asked', () => {
  it('has nothing to assert without CCRC_MEASURE=1', () => {});
});
