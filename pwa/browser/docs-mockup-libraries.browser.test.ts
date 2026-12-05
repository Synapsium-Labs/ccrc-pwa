// The listed libraries in a real frame (interactive pages plan, wave LIB-1, Task LIB.2; design 2026-12-04 §3.2): a page that
// names a listed library by its public CDN address draws in the console's frame with Run scripts and no Load external,
// from the console's own pinned copy. Production artefacts only: `parseMockup`, `extractMockupRefs`, `planMockupAssets`,
// `loadMockupAssets` with the console's listed reader (`MOCKUP_LISTED_READER`: the real library texts, digest-checked),
// `buildMockupSrcdoc` with no listed origin, and `MockupFrame` through `renderToStaticMarkup`, in a host page that carries
// the built shell meta of the run's one production build. Every fixture page is written for this file.
//
// Rows:
//   each listed address renders   three.js (a scene built in code, drawn by WebGL: canvas pixels read back), Chart.js (a bar
//                                 chart: canvas pixels), D3 (an SVG axis: its ticks), Mermaid (a flowchart by its documented
//                                 module address: an SVG); and the design's own example page, its addon imported through the
//                                 import map's prefix. No request leaves for a CDN in any row (the context counts them).
//   Mermaid's defaults            (the coordinator's ruling of 2026-12-05 on the front module) the import alone draws;
//                                 `initialize({startOnLoad: true})` draws; with `false` nothing is drawn until the page calls
//                                 `run`, then it draws; the page's theme is kept; a page naming `elk` gets the build's own
//                                 error and the frame goes on.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// browser/docs-mockup-libraries.browser.test.ts )`, through `ccrc test`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright-core';
import { DOC_SECTION_SLUGS, type DocPin } from '../../shared/docs';
import { MockupFrame, mockupFrameProps } from '../src/docs/MockupFrame';
import { buildMockupSrcdoc, extractMockupRefs, loadMockupAssets } from '../src/docs/mockup/load';
import { parseMockup } from '../src/docs/mockup/parse';
import { planMockupAssets } from '../src/docs/mockup/plan';
import type { MockupAssetPlan, MockupContext } from '../src/docs/mockup/ports';
import { COMMIT_A, entry, treeOk } from '../test/docsFixtures';
import { sharedDist } from './app';
import { resolveChrome, startOrigins, type Origins } from './harness';

const PROJECT = 'demo';
const SECTION = DOC_SECTION_SLUGS[0]!;
const JSD = 'https://cdn.jsdelivr.net/npm';
const THREE = `${JSD}/three@0.185.1/build/three.module.js`;
const THREE_ADDONS = `${JSD}/three@0.185.1/examples/jsm/`;
const CHART = `${JSD}/chart.js@4.6.2/dist/chart.umd.min.js`;
const D3 = `${JSD}/d3@7.9.2/dist/d3.min.js`;
/** Mermaid's documented module address (its README's ESM example, at the listed version). */
const MERMAID = `${JSD}/mermaid@12.1.0/dist/mermaid.esm.min.mjs`;

/** Pages the host route serves, by id. */
const PAGES = new Map<string, string>();

let browser: Browser;
let origins: Origins;
let SHELL: string;
const contexts: BrowserContext[] = [];
/** Every request any page of any context made to a CDN host, which a listed address must never cause. */
const cdnRequests: string[] = [];

const SHELL_META = /<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/i;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  origins = await startOrigins({
    '/frame': (hit) => {
      const id = new URL(hit.path, 'http://x.invalid').searchParams.get('id') ?? '';
      return { headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGES.get(id) ?? '<!doctype html><title>none</title>' };
    },
  });
  const found = SHELL_META.exec(readFileSync(path.join(sharedDist(), 'index.html'), 'utf8'));
  if (found === null || !found[0].includes("frame-src 'none'")) throw new Error("the built index.html holds no frame-src 'none' shell meta");
  SHELL = found[0];
  // WebGL in a headless Chrome is SwiftShader's; three.js's renderer needs a WebGL context to draw at all.
  browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await origins?.close();
});

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close();
  expect(cdnRequests).toEqual([]);
});

let seq = 0;

const pinOf = (p: string): DocPin => ({ kind: 'committed', commit: COMMIT_A, servedRef: 'refs/remotes/origin/main', section: SECTION, path: p });

interface Built { readonly page: string; readonly plan: MockupAssetPlan }

/** The page's bytes for the frame, built as the viewer builds them, with no sibling files and no listed origin (no Load
 *  external): the listed files come from the console's own reader. */
async function build(html: string): Promise<Built> {
  const parsed = parseMockup(html);
  if (!parsed.ok) throw new Error(`the fixture was refused by the pre-scan: ${JSON.stringify(parsed.prescan)}`);
  const context: MockupContext = { project: PROJECT, pin: pinOf('m.html'), tree: treeOk({ entries: [entry(SECTION, 'm.html')] }) };
  const plan = planMockupAssets(extractMockupRefs(parsed.doc, `${SECTION}/m.html`).refs, context);
  const reader = { read: async () => ({ kind: 'failed' as const, failure: 'missing' }) };
  const result = await loadMockupAssets(plan, reader, new AbortController().signal);
  const built = buildMockupSrcdoc(parsed.doc, result, [], true);
  if (!built.ok) throw new Error('the fixture is too large to build');
  return { page: built.page, plan: built.plan };
}

/** The page built, its references' verdicts checked against `verdicts` (each `listed` unless given), then opened in the
 *  production frame (scripted) on a host page with the built shell meta. Answers the frame. */
async function open(html: string, verdicts: number | readonly string[]): Promise<{ readonly page: Page; readonly frame: Frame; readonly errors: string[] }> {
  const built = await build(html);
  const want = typeof verdicts === 'number' ? Array.from({ length: verdicts }, () => 'listed') : verdicts;
  expect(built.plan.rows.map((r) => r.verdict.v)).toEqual(want);
  const frame = renderToStaticMarkup(createElement(MockupFrame, mockupFrameProps(built.page, true, 'Mockup: m.html', () => undefined)));
  const id = `p${seq += 1}`;
  PAGES.set(id, `<!doctype html><html><head><meta charset="utf-8">${SHELL}<title>host</title></head><body><div id="host">${frame}</div></body></html>`);
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  contexts.push(ctx);
  ctx.on('request', (r) => { if (/^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com)\//.test(r.url())) cdnRequests.push(r.url()); });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${origins.a}/frame?id=${id}`, { waitUntil: 'load' });
  const h = await page.locator('#host iframe').first().elementHandle({ timeout: 15_000 });
  const f = await h?.contentFrame();
  if (f === null || f === undefined) throw new Error('the host has no content frame');
  return { page, frame: f, errors };
}

/** `window.__out` of the frame, polled every 50 ms until it is set, or `ms` pass (then it throws, naming `what`). */
async function outOf<T>(f: Frame, what: string, ms = 30_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await f.evaluate(() => (window as unknown as { __out?: unknown }).__out).catch(() => undefined);
    if (v !== undefined && v !== null) return v as T;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => { setTimeout(r, 50); });
  }
}

const doc = (head: string, body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><title>fixture</title>${head}</head><body>${body}</body></html>`;

/** A canvas's painted pixels, counted in the frame (2D canvases read back with getImageData). */
const PAINTED_2D = `function painted(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) n += 1; return n; }`;

/** A three.js scene built in code: one red box on a blue clear colour, drawn once, the centre pixel read back from WebGL. */
const THREE_SCENE = `
const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
renderer.setSize(200, 150);
renderer.setClearColor(0x0000ff);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 200 / 150, 0.1, 100);
camera.position.z = 3;
scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff0000 })));
renderer.render(scene, camera);
const gl = renderer.getContext();
const px = new Uint8Array(4);
gl.readPixels(100, 75, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
const corner = new Uint8Array(4);
gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, corner);`;

describe('each listed address renders, with Run scripts and no Load external', () => {
  it('three.js: a scene built in code draws (the box red at the centre, the clear colour blue at a corner)', async () => {
    const { frame } = await open(doc(
      `<script type="importmap">{ "imports": { "three": "${THREE}" } }</script>`,
      `<script type="module">import * as THREE from 'three';${THREE_SCENE}
window.__out = { revision: THREE.REVISION, centre: [...px], corner: [...corner] };</script>`,
    ), 1);
    const out = await outOf<{ revision: string; centre: number[]; corner: number[] }>(frame, 'the three.js scene');
    expect(out.revision).toBe('185');
    expect(out.centre.slice(0, 3)).toEqual([255, 0, 0]);
    expect(out.corner.slice(0, 3)).toEqual([0, 0, 255]);
  });

  it('Chart.js: a bar chart draws on its canvas', async () => {
    const { frame } = await open(doc(
      `<script src="${CHART}"></script>`,
      `<canvas id="c" width="300" height="200"></canvas><script>${PAINTED_2D}
new Chart(document.getElementById('c'), { type: 'bar', options: { animation: false, responsive: false },
  data: { labels: ['a', 'b', 'c'], datasets: [{ label: 'n', data: [3, 7, 5], backgroundColor: '#2f6f9f' }] } });
window.__out = { version: Chart.version, painted: painted(document.getElementById('c')) };</script>`,
    ), 1);
    const out = await outOf<{ version: string; painted: number }>(frame, 'the chart');
    expect(out.version).toBe('4.6.2');
    expect(out.painted).toBeGreaterThan(1000);
  });

  it('D3: an SVG axis draws its ticks', async () => {
    const { frame } = await open(doc(
      `<script src="${D3}"></script>`,
      `<svg id="s" width="300" height="40"></svg><script>
const x = d3.scaleLinear().domain([0, 10]).range([10, 290]);
d3.select('#s').append('g').attr('transform', 'translate(0,5)').call(d3.axisBottom(x));
window.__out = { version: d3.version, ticks: document.querySelectorAll('#s .tick').length, paths: document.querySelectorAll('#s path.domain').length };</script>`,
    ), 1);
    const out = await outOf<{ version: string; ticks: number; paths: number }>(frame, 'the axis');
    expect(out.version).toBe('7.9.2');
    expect(out.ticks).toBe(11);
    expect(out.paths).toBe(1);
  });

  it('Mermaid: a flowchart by its documented module address draws, with no layout setting on the page', async () => {
    const { frame } = await open(doc('', `<pre class="mermaid">flowchart TD
  A[Start] --> B[Done]</pre>
<script type="module">import mermaid from '${MERMAID}';
mermaid.initialize({ startOnLoad: true });
const wait = () => document.querySelector('pre.mermaid svg') ? (window.__out = { nodes: document.querySelectorAll('pre.mermaid svg .node').length }) : setTimeout(wait, 50);
wait();</script>`), 1);
    const out = await outOf<{ nodes: number }>(frame, 'the flowchart');
    expect(out.nodes).toBe(2);
  });

  it('the design\'s example page: three.js through its import map, an addon through the prefix, and Chart.js, all draw', async () => {
    const { frame } = await open(doc(
      `<script type="importmap">
{ "imports": {
  "three": "${THREE}",
  "three/addons/": "${THREE_ADDONS}"
} }
</script>
<script src="${CHART}"></script>`,
      `<canvas id="c" width="300" height="200"></canvas><script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
${PAINTED_2D}
${THREE_SCENE}
const controls = new OrbitControls(camera, renderer.domElement);
controls.update();
new Chart(document.getElementById('c'), { type: 'bar', options: { animation: false, responsive: false },
  data: { labels: ['a', 'b'], datasets: [{ label: 'n', data: [2, 4], backgroundColor: '#2f6f9f' }] } });
window.__out = { centre: [...px], controls: typeof controls.target, painted: painted(document.getElementById('c')) };</script>`,
    // The prefix entry stays an external row the census reads as the listed release, never offered by Load external; the
    // addon imported through it is a listed row of its own.
    ), ['listed', 'external', 'listed', 'listed']);
    const out = await outOf<{ centre: number[]; controls: string; painted: number }>(frame, 'the example page');
    expect(out.centre.slice(0, 3)).toEqual([255, 0, 0]);
    expect(out.controls).toBe('object');
    expect(out.painted).toBeGreaterThan(1000);
  });
});

describe('Mermaid\'s defaults in the frame (the front module)', () => {
  const FLOW = '<pre class="mermaid">flowchart LR\n  A --> B</pre>';
  /** A watcher that reports when the diagram has drawn, with the time from the module's start. */
  const DRAWN = `const t0 = performance.now();
const drawn = () => document.querySelector('pre.mermaid svg') !== null;
const report = (extra) => drawn() ? (window.__out = { ms: performance.now() - t0, ...extra(), }) : setTimeout(() => report(extra), 50);`;

  let drawMs = 0;

  it('the import alone draws', async () => {
    const { frame } = await open(doc('', `${FLOW}<script type="module">import mermaid from '${MERMAID}';
${DRAWN}
report(() => ({ layout: mermaid.mermaidAPI.getConfig().layout }));</script>`), 1);
    const out = await outOf<{ ms: number; layout: string }>(frame, 'the diagram (import alone)');
    expect(out.layout).toBe('dagre');
    drawMs = out.ms;
  });

  it('initialize({ startOnLoad: true }) draws', async () => {
    const { frame } = await open(doc('', `${FLOW}<script type="module">import mermaid from '${MERMAID}';
mermaid.initialize({ startOnLoad: true });
${DRAWN}
report(() => ({}));</script>`), 1);
    await outOf(frame, 'the diagram (startOnLoad true)');
  });

  it('initialize({ startOnLoad: false }) draws nothing until the page calls run, then draws', async () => {
    // The window is taken from the positive: three times what the import alone took to draw, and at least 1.5 s.
    const wait = Math.max(1500, 3 * drawMs);
    const { frame } = await open(doc('', `${FLOW}<script type="module">import mermaid from '${MERMAID}';
mermaid.initialize({ startOnLoad: false });
addEventListener('load', () => setTimeout(async () => {
  const before = document.querySelector('pre.mermaid svg') !== null;
  await mermaid.run();
  window.__out = { before, after: document.querySelector('pre.mermaid svg') !== null };
}, ${wait}));</script>`), 1);
    const out = await outOf<{ before: boolean; after: boolean }>(frame, 'the run', 30_000 + wait);
    expect(out).toEqual({ before: false, after: true });
  });

  it('the page\'s theme is kept, and every key the page set', async () => {
    const { frame } = await open(doc('', `${FLOW}<script type="module">import mermaid from '${MERMAID}';
mermaid.initialize({ startOnLoad: true, theme: 'dark', flowchart: { curve: 'step' } });
${DRAWN}
report(() => { const c = mermaid.mermaidAPI.getConfig(); return { theme: c.theme, curve: c.flowchart.curve, layout: c.layout }; });</script>`), 1);
    const out = await outOf<{ theme: string; curve: string; layout: string }>(frame, 'the themed diagram');
    expect(out).toMatchObject({ theme: 'dark', curve: 'step', layout: 'dagre' });
  });

  it('a page naming elk gets the build\'s own error, and the frame goes on', async () => {
    const { frame } = await open(doc('', `${FLOW}<script type="module">import mermaid from '${MERMAID}';
mermaid.initialize({ startOnLoad: false, layout: 'elk' });
let error = null;
try { await mermaid.run(); } catch (e) { error = String(e && e.message || e); }
setTimeout(() => { window.__out = { error, layout: mermaid.mermaidAPI.getConfig().layout, alive: true }; }, 0);</script>`), 1);
    const out = await outOf<{ error: string | null; layout: string; alive: boolean }>(frame, 'the elk page');
    expect(out.layout).toBe('elk');
    // The reader library's build words its own error for the layout it leaves out; the front module rewords nothing.
    expect(out.error).toBe('The ELK layout is not part of this Mermaid build (elkjs is left out), so this diagram cannot be drawn.');
    expect(out.alive).toBe(true);
  });
});
