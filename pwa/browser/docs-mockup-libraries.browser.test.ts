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
//                                 import map's prefix; and a classic script file whose `import()` names the three.js address
//                                 (fix round 1, F1). The proof that a row used the console's copy is its drawn output. The
//                                 context's route records the CDN requests it sees, and records none for these rows; that is
//                                 supporting evidence only, since a request the policy refuses never reaches it (the frame
//                                 lists no CDN origin) and it can miss one the frame makes while it loads (measured in the F5
//                                 rows below).
//   Mermaid's defaults            (the coordinator's ruling of 2026-12-05 on the front module) the import alone draws;
//                                 `initialize({startOnLoad: true})` draws; with `false` nothing is drawn until the page calls
//                                 `run`, then it draws; the page's theme is kept; a page naming `elk` gets the build's own
//                                 error and the frame goes on.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// browser/docs-mockup-libraries.browser.test.ts )`, through `ccrc test`.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS, type DocPin } from '../../shared/docs';
import { MOCKUP_TEXT, MOCKUP_VERDICT_SENTENCE, fillSentence } from '../src/docs/docsText';
import { MockupFrame, mockupFrameProps } from '../src/docs/MockupFrame';
import { MOCKUP_LISTED_READER, buildMockupSrcdoc, extractMockupRefs, loadMockupAssets } from '../src/docs/mockup/load';
import { parseMockup } from '../src/docs/mockup/parse';
import { planMockupAssets } from '../src/docs/mockup/plan';
import { MOCKUP_CSP, MOCKUP_SANDBOX_SCRIPTED, MOCKUP_SANDBOX_STATIC, metaFor, mockupCspWithThree } from '../src/docs/mockup/policy';
import type { HttpsOrigin, MockupAssetPlan, MockupContext, MockupListedReader } from '../src/docs/mockup/ports';
import { BLOB_1, COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { PAGE_MEMORY_READ_PATH, holdMemoryRead, openApp, serveDist, sharedDist, type DistServer } from './app';
import { onePixelPng, resolveChrome, startOrigins, type Origins } from './harness';

const PROJECT = 'demo';
const SECTION = DOC_SECTION_SLUGS[0]!;
const JSD = 'https://cdn.jsdelivr.net/npm';
const THREE = `${JSD}/three@0.185.1/build/three.module.js`;
const THREE_ADDONS = `${JSD}/three@0.185.1/examples/jsm/`;
const CHART = `${JSD}/chart.js@4.6.1/dist/chart.umd.min.js`;
const D3 = `${JSD}/d3@7.9.2/dist/d3.min.js`;
/** Mermaid's documented module address (its README's ESM example, at the listed version). */
const MERMAID = `${JSD}/mermaid@12.1.0/dist/mermaid.esm.min.mjs`;

/** Pages the host route serves, by id. */
const PAGES = new Map<string, string>();

let browser: Browser;
let origins: Origins;
let dist: string;
let server: DistServer;
let SHELL: string;
const contexts: BrowserContext[] = [];
/** The requests toward a CDN host that the route below saw, from any page of any context: a lower bound, not every request
 *  sent (see the header), so a row reads it as supporting evidence beside its drawn output. */
const cdnRequests: string[] = [];
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com)\//;
/** Watches `ctx` for CDN requests by routing them: a request the frame's policy refuses never reaches the route, and one the
 *  frame makes while it loads may not reach it either (measured in the F5 rows), so what it counts would have left the box, but
 *  not everything that would have is counted; each it sees is cut there. (Chrome may report a refused request to a `request`
 *  listener as well, which counted the unlisted-version control's refused import on one runner and not on another.) */
const watchCdn = async (ctx: BrowserContext): Promise<void> => {
  await ctx.route((u) => CDN.test(u.href), async (route) => { cdnRequests.push(route.request().url()); await route.abort('blockedbyclient'); });
};

const SHELL_META = /<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/i;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  origins = await startOrigins({
    '/frame': (hit) => {
      const id = new URL(hit.path, 'http://x.invalid').searchParams.get('id') ?? '';
      return { headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGES.get(id) ?? '<!doctype html><title>none</title>' };
    },
  });
  dist = sharedDist();
  server = await serveDist(dist);
  const found = SHELL_META.exec(readFileSync(path.join(dist, 'index.html'), 'utf8'));
  if (found === null || !found[0].includes("frame-src 'none'")) throw new Error("the built index.html holds no frame-src 'none' shell meta");
  SHELL = found[0];
  // WebGL in a headless Chrome is SwiftShader's; three.js's renderer needs a WebGL context to draw at all.
  browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  await origins?.close();
});

afterEach(async () => {
  for (const c of contexts.splice(0)) await c.close();
  expect(cdnRequests.splice(0)).toEqual([]); // emptied, so a request the route saw fails its own row and no later one
});

let seq = 0;

const pinOf = (p: string): DocPin => ({ kind: 'committed', commit: COMMIT_A, servedRef: 'refs/remotes/origin/main', section: SECTION, path: p });

interface Built { readonly page: string; readonly plan: MockupAssetPlan }

/** What a row may change about the build: the listed reader (a wrapper that lets a file fail) and the origins the reader has
 *  confirmed through Load external (none unless given). */
interface BuildOptions { readonly listedReader?: MockupListedReader; readonly extra?: readonly HttpsOrigin[] }

/** The page's bytes for the frame, built as the viewer builds them, with `files` as its sibling files (none unless given) and
 *  no listed origin (no Load external): the listed files come from the console's own reader. */
async function build(html: string, files: Readonly<Record<string, string>> = {}, o: BuildOptions = {}): Promise<Built> {
  const parsed = parseMockup(html);
  if (!parsed.ok) throw new Error(`the fixture was refused by the pre-scan: ${JSON.stringify(parsed.prescan)}`);
  const bytes = new Map(Object.entries(files).map(([p, t]) => [p, new TextEncoder().encode(t)]));
  const siblings = [...bytes].map(([p, b]) => entry(SECTION, p, { committed: { kind: 'file', blob: BLOB_1, size: b.byteLength } }));
  const context: MockupContext = { project: PROJECT, pin: pinOf('m.html'), tree: treeOk({ entries: [entry(SECTION, 'm.html'), ...siblings] }) };
  const plan = planMockupAssets(extractMockupRefs(parsed.doc, `${SECTION}/m.html`).refs, context);
  const reader = {
    read: async (pin: DocPin) => {
      const b = bytes.get(pin.path);
      return b === undefined ? { kind: 'failed' as const, failure: 'missing' } : { kind: 'ok' as const, bytes: new Uint8Array(b) };
    },
  };
  const result = await loadMockupAssets(plan, reader, new AbortController().signal, o.listedReader ?? MOCKUP_LISTED_READER);
  const built = buildMockupSrcdoc(parsed.doc, result, o.extra ?? [], true);
  if (!built.ok) throw new Error('the fixture is too large to build');
  return { page: built.page, plan: built.plan };
}

/** The page built, its references' verdicts checked against `verdicts` (each `listed` unless given), then opened in the
 *  production frame (scripted) on a host page with the built shell meta. Answers the frame. */
async function open(
  html: string, verdicts: number | readonly string[] | null, files: Readonly<Record<string, string>> = {}, o: BuildOptions = {},
): Promise<{ readonly page: Page; readonly frame: Frame; readonly built: Built }> {
  const built = await build(html, files, o);
  const want = typeof verdicts === 'number' ? Array.from({ length: verdicts }, () => 'listed') : verdicts;
  if (want !== null) expect(built.plan.rows.map((r) => r.verdict.v)).toEqual(want);
  const frame = renderToStaticMarkup(createElement(MockupFrame, mockupFrameProps(built.page, true, 'Mockup: m.html', () => undefined)));
  return { ...await host(frame), built };
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** A hand-built frame (the controls): no `MockupFrame`, so no attribute the caller does not name. */
const iframeMarkup = (srcdoc: string, csp?: string): string =>
  `<iframe sandbox="${MOCKUP_SANDBOX_SCRIPTED}"${csp === undefined ? '' : ` csp="${esc(csp)}"`} srcdoc="${esc(srcdoc)}"></iframe>`;

/** `frame` in a host page on origin A (with the built shell meta unless `shell` is false), opened in a new context. */
async function host(frame: string, shell = true): Promise<{ readonly page: Page; readonly frame: Frame }> {
  const id = `p${seq += 1}`;
  PAGES.set(id, `<!doctype html><html><head><meta charset="utf-8">${shell ? SHELL : ''}<title>host</title></head><body><div id="host">${frame}</div></body></html>`);
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  contexts.push(ctx);
  await watchCdn(ctx);
  const page = await ctx.newPage();
  await page.goto(`${origins.a}/frame?id=${id}`, { waitUntil: 'load' });  const h = await page.locator('#host iframe').first().elementHandle({ timeout: 15_000 });
  const f = await h?.contentFrame();
  if (f === null || f === undefined) throw new Error('the host has no content frame');
  return { page, frame: f };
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
    expect(out.version).toBe('4.6.1');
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

  it('a dynamic import() of an addon by its bare name through the map\'s prefix resolves to the console\'s copy: a function, and no CDN origin given', async () => {
    // Closeout wave 115 (the open item of LIB-1's note): the argument is never rewritten, so the frame's import map names the bare
    // name; the page's own prefix would have taken it to the CDN, which the frame's policy refuses.
    const { frame, built } = await open(doc(
      `<script type="importmap">{ "imports": { "three": "${THREE}", "three/addons/": "${THREE_ADDONS}" } }</script>`,
      `<script type="module">
import * as THREE from 'three';
const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
const controls = new OrbitControls(new THREE.PerspectiveCamera(), document.body);
window.__out = { type: typeof OrbitControls, target: typeof controls.target };</script>`,
    ), ['listed', 'external', 'listed']);
    expect(built.plan.rows.map((r) => r.ref.raw)).toEqual([THREE, THREE_ADDONS, `${THREE_ADDONS}controls/OrbitControls.js`]);
    expect(await outOf(frame, 'the dynamically imported addon')).toEqual({ type: 'function', target: 'object' });
  });

  it('a classic script file\'s import() of the three.js address resolves to the console\'s copy, whose revision and drawn centre it reads', async () => {
    // LIB-1 fix round 1 (F1): the sibling is a classic script (a relative src, no module type) that takes the module by a
    // literal dynamic import, the usual way a classic script does. The sibling is written as its bytes; the frame's import map
    // names the address.
    const files = { 'scene.js': `import('${THREE}').then((THREE) => {${THREE_SCENE}
window.__out = { revision: THREE.REVISION, centre: [...px] };
});\n` };
    const { frame, built } = await open(doc('', '<script src="scene.js"></script>'), ['inline', 'listed'], files);
    expect(built.plan.rows.map((r) => r.ref.raw)).toEqual(['scene.js', THREE]);
    const out = await outOf<{ revision: string; centre: number[] }>(frame, 'the scene from the classic script');
    expect(out.revision).toBe('185');
    expect(out.centre.slice(0, 3)).toEqual([255, 0, 0]);
  });
});

// Closeout wave 115 (the coordinator's ruling on point 1, F5): the page the console writes for a listed file whose copy failed to
// load, with the host of an UNLISTED file beside it confirmed, keeps no `src` naming that file and maps its imports to null, and
// runs without it. The reader here is the console's own with one file's text rejecting (a chunk that did not load), and the build is given the
// CDN host as a confirmed extra origin. The proof is the written page and the drawn output: the built page holds no `src` naming
// the failed address and its map maps the address to null, and in the frame the classic library is absent, the static import
// does not run and the dynamic import fails. The rest is supporting evidence, not proof of what was fetched:
//   - The context's route records the late unlisted file's request, so the host is open in the row.
//   - The frame's own Resource Timing list, which the page reports, names no listed address. Whether Chrome lists a request the
//     route aborted is not shown here. MEASURED: the route (and a `request` listener) missed, in most runs, a request a
//     sandboxed frame made while it loaded (a script the page named in its markup was downloaded, 5,027 bytes, and neither saw
//     it); the unlisted file is therefore loaded late, after the frame has settled, where the route does see it.
describe('a listed file that failed is written with no src naming it and its imports mapped to null, and runs without it, though its host is confirmed (F5)', () => {
  const PLUGIN = `${JSD}/chartjs-plugin-datalabels@2.2.0/dist/chartjs-plugin-datalabels.min.js`;
  const DOWN = new Set(['dist/chart.umd.min.js', 'build/three.module.min.js']);
  const failing: MockupListedReader = {
    text: (f) => (DOWN.has(f.file) ? Promise.reject(new Error('the chunk did not load')) : MOCKUP_LISTED_READER.text(f)),
    digest: (f) => MOCKUP_LISTED_READER.digest(f),
  };
  const HOST = ['https://cdn.jsdelivr.net' as HttpsOrigin];
  /** What the page reports once the late unlisted script has settled (loaded, or refused by the route): the page's own state and
   *  the names in the frame's Resource Timing list (supporting evidence: it lists no request the policy refused, and whether it
   *  lists one the route aborted is not shown here). */
  interface Report { readonly chart: string; readonly static: string; readonly dynamic: string; readonly resources: readonly string[] }
  const REPORT = `<script>addEventListener('load', () => setTimeout(() => {
  const s = document.createElement('script');
  s.src = '${PLUGIN}';
  s.onload = s.onerror = () => { window.__out = { chart: typeof Chart, static: window.__static ?? 'not-run', dynamic: window.__dynamic ?? 'not-run',
    resources: performance.getEntriesByType('resource').map((e) => e.name) }; };
  document.head.append(s);
}, 800));</script>`;
  const LISTED_ADDRESS = /\/(three|chart\.js)@/;

  it('a classic src, a static module import and a dynamic import of the failed addresses: the page names neither address where it loads, the library is absent and the imports fail', async () => {
    const { frame, built } = await open(doc(
      `<script src="${CHART}" integrity="sha384-abc" crossorigin="anonymous"></script>`,
      `<script type="module">import * as T from '${THREE}'; window.__static = 'loaded';</script>
<script type="module">
let dynamic = 'loaded';
try { await import('${THREE}'); } catch (e) { dynamic = 'failed'; }
window.__dynamic = dynamic;</script>${REPORT}`,
    ), ['listed-failed', 'listed-failed', 'listed-failed'], {}, { listedReader: failing, extra: HOST });
    // The failed Chart.js element is written empty, and the three.js module's imports are mapped to null.
    expect(built.page).not.toContain(`src="${CHART}"`);
    expect(JSON.parse(/<script type="importmap">([^<]*)<\/script>/.exec(built.page)![1]!)).toEqual({ imports: { [THREE]: null } });
    const out = await outOf<Report>(frame, 'the failed libraries\' page');
    expect(out).toMatchObject({ chart: 'undefined', static: 'not-run', dynamic: 'failed' });
    // Supporting evidence (the header says what it does not show): the route saw the unlisted file's request, so the host is
    // open; neither record names a listed address.
    expect(cdnRequests).toContain(PLUGIN);
    expect(cdnRequests.filter((u) => LISTED_ADDRESS.test(u))).toEqual([]);
    expect(out.resources.filter((u) => LISTED_ADDRESS.test(u))).toEqual([]);
    cdnRequests.splice(0);
  });

  it('CONTROL: the same page with the files loading runs the console\'s copies; the route records only the unlisted file, and the frame\'s list names no listed address', async () => {
    const { frame } = await open(doc(
      `<script src="${CHART}"></script>`,
      `<script type="module">import * as T from '${THREE}';
const m = await import('${THREE}');
window.__static = T.REVISION; window.__dynamic = m.REVISION;</script>${REPORT}`,
    ), ['listed', 'listed', 'listed'], {}, { extra: HOST });
    const out = await outOf<Report>(frame, 'the page with both libraries');
    expect(out).toMatchObject({ chart: 'function', static: '185', dynamic: '185' });
    expect(out.resources.filter((u) => LISTED_ADDRESS.test(u))).toEqual([]);
    expect(cdnRequests).toEqual([PLUGIN]);
    cdnRequests.splice(0);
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
    // Mermaid's theme, read on its own so the browser files' theme guard does not take it for a console theme.
    expect(out.theme).toBe('dark');
    expect(out).toMatchObject({ curve: 'step', layout: 'dagre' });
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

// ---- Task LIB.3: the three.js policy builder ------------------------------------------------------------------------------

/** A binary glTF (a `.glb`) with its buffer embedded: one triangle whose material's base colour texture is a 1x1 PNG held in
 *  the file's own binary chunk. three.js's GLTFLoader makes that image a `blob:` URL and reads it with `fetch` in Chrome
 *  (its ImageBitmapLoader), which is the `connect-src` the base policy refuses. Base64, for the fixture page's script. */
function glbBase64(): string {
  const png = onePixelPng();
  const geo = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1]);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ bufferView: 2, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 24 }, { buffer: 0, byteOffset: 60, byteLength: png.length }],
    buffers: [{ byteLength: 60 + png.length }],
  };
  const pad = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const binChunk = pad(Buffer.concat([Buffer.from(geo.buffer), Buffer.from(png)]), 0);
  const chunk = (type: number, body: Buffer): Buffer => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(body.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, body]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, jsonChunk), chunk(0x004e4942, binChunk)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]).toString('base64');
}

/** A `.gltf` whose one buffer is embedded as a `data:` URI (one triangle): GLTFLoader reads it with `fetch` of that URI. */
const GLTF_EMBEDDED = JSON.stringify({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString('base64')}` }],
});

/** The embedded-model page at three.js `version`: the `.glb` parsed from bytes the page holds, then the embedded `.gltf`. */
const modelPage = (version: string): string => doc(
  `<script type="importmap">{ "imports": { "three": "${JSD}/three@${version}/build/three.module.js" } }</script>`,
  `<script type="module">
let out = { glb: 'not-run', gltf: 'not-run' };
try {
  const { GLTFLoader } = await import('${JSD}/three@${version}/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const bytes = Uint8Array.from(atob('${glbBase64()}'), (c) => c.charCodeAt(0));
  const glb = await loader.parseAsync(bytes.buffer, '');
  let map = null;
  glb.scene.traverse((o) => { if (o.isMesh) map = o.material.map; });
  out.glb = map !== null && map.image !== undefined && map.image.width === 1 ? 'textured' : 'no-texture';
  try {
    const gltf = await loader.parseAsync(${JSON.stringify(GLTF_EMBEDDED)}, '');
    let n = 0;
    gltf.scene.traverse((o) => { if (o.isMesh) n = o.geometry.attributes.position.count; });
    out.gltf = n === 3 ? 'loaded' : 'empty';
  } catch (e) { out.gltf = 'refused'; }
} catch (e) { out = { glb: 'no-three', gltf: 'no-three', error: String(e && e.message || e) }; }
window.__out = out;
</script>`,
);

describe('LIB.3: three.js pages read embedded models, by their own policy builder', () => {
  it('embedded model: a .glb\'s embedded texture and a .gltf\'s embedded buffer load under the three.js policy', async () => {
    const { frame } = await open(modelPage('0.185.1'), 2);
    expect(await outOf(frame, 'the models')).toEqual({ glb: 'textured', gltf: 'loaded' });
  });

  it('CONTROL: the same built page held to the base policy loads neither; an unlisted three.js version does not run at all', async () => {
    const built = await build(modelPage('0.185.1'));
    const lead = metaFor(mockupCspWithThree([]));
    expect(built.page.startsWith(lead)).toBe(true);
    const base = metaFor(MOCKUP_CSP) + built.page.slice(lead.length);
    const held = await host(iframeMarkup(base, MOCKUP_CSP));
    expect(await outOf(held.frame, 'the models under the base policy')).toEqual({ glb: 'no-texture', gltf: 'refused' });
    const other = await open(modelPage('0.184.0'), null);
    expect(other.built.plan.rows.some((r) => r.verdict.v === 'listed')).toBe(false);
    expect(other.built.page.startsWith(metaFor(MOCKUP_CSP))).toBe(true);
    expect(await outOf(other.frame, 'the unlisted version')).toMatchObject({ glb: 'no-three', gltf: 'no-three' });
  });

  /** The page that tries fetch, sendBeacon and a WebSocket to origin B, each tagged with `row`, then reports once all three
   *  have settled (the fetch's promise, the socket's close). */
  const leakPage = (row: string, three: boolean): string => doc(three ? `<script type="importmap">{ "imports": { "three": "${THREE}" } }</script>` : '',
    `<script type="module">
${three ? "import * as THREE from 'three'; void THREE;" : ''}
const b = ${JSON.stringify(origins.b)};
const done = { fetch: null, beacon: null, ws: null };
let ws = null;
// Reported once the fetch has settled and the socket has closed, or 2 s after the fetch settled, so a socket that never
// reports cannot hold the row (a first version that waited for the close timed out); the report says the socket's state.
const report = (t0) => {
  if (ws === null || ws.readyState === 3 || performance.now() - t0 > 2000) {
    done.ws = ws === null ? done.ws : 'state ' + ws.readyState;
    window.__out = done;
  } else setTimeout(() => report(t0), 50);
};
try { done.beacon = navigator.sendBeacon(b + '/leak/beacon?row=${row}', 'x') ? 'queued' : 'refused'; } catch { done.beacon = 'threw'; }
try { ws = new WebSocket(b.replace('http', 'ws') + '/leak/ws?row=${row}'); } catch (e) { done.ws = 'threw ' + (e && e.name); }
fetch(b + '/leak/fetch?row=${row}', { mode: 'no-cors' }).then(() => 'answered', () => 'refused').then((v) => { done.fetch = v; report(performance.now()); });
</script>`);

  it('still refused: under the three.js policy fetch, sendBeacon and a WebSocket to a loopback origin reach nothing', async () => {
    // CONTROL first: the same calls in a frame with no policy reach B, and how long they took bounds the window below.
    const control = `c${seq += 1}`;
    const t0 = Date.now();
    const free = await host(iframeMarkup(leakPage(control, false)), false);
    await outOf(free.frame, 'the control\'s calls');
    const reachedOf = (row: string): string[] => origins.hits.filter((h) => h.path.includes(`row=${row}`)).map((h) => h.path.split('?')[0]!);
    const until = Date.now() + 10_000;
    while (!(reachedOf(control).includes('/leak/fetch') && reachedOf(control).includes('/leak/beacon')) && Date.now() < until) {
      await new Promise((r) => { setTimeout(r, 50); });
    }
    expect(reachedOf(control)).toEqual(expect.arrayContaining(['/leak/fetch', '/leak/beacon']));
    const controlMs = Date.now() - t0;

    const row = `r${seq += 1}`;
    const { frame, built } = await open(leakPage(row, true), 1);
    expect(built.page.startsWith(metaFor(mockupCspWithThree([])))).toBe(true);
    const out = await outOf<Record<string, string>>(frame, 'the calls under the three.js policy');
    expect(out.fetch).toBe('refused');
    await new Promise((r) => { setTimeout(r, Math.max(1500, 3 * controlMs)); });
    expect(reachedOf(row)).toEqual([]);
  });

  it('the frame\'s policy: a three.js page\'s frame carries the three.js policy in its csp attribute and its meta; a Chart.js page\'s, the base policy', async () => {
    const metaOf = (f: Frame): Promise<string | null> =>
      f.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? null);
    const three = await open(doc(`<script type="importmap">{ "imports": { "three": "${THREE}" } }</script>`, ''), 1);
    expect(await three.page.locator('#host iframe').getAttribute('csp')).toBe(mockupCspWithThree([]));
    expect(await metaOf(three.frame)).toBe(mockupCspWithThree([]));
    const chart = await open(doc(`<script src="${CHART}"></script>`, ''), 1);
    expect(await chart.page.locator('#host iframe').getAttribute('csp')).toBe(MOCKUP_CSP);
    expect(await metaOf(chart.frame)).toBe(MOCKUP_CSP);
  });
});

// ---- Task LIB.4: a library chunk in the real console -----------------------------------------------------------------------
// The built console served from the run's one production build, its Docs reads answered by this file's route, a Chart.js page
// opened in the real viewer and run with Run scripts. Neither row proves a page opens offline: the page itself is read from
// the console's server (design §3.3's Offline row).

const CHART_PAGE = doc(`<script src="${CHART}"></script>`, `<canvas id="c" width="300" height="200"></canvas><script>${PAINTED_2D}
new Chart(document.getElementById('c'), { type: 'bar', options: { animation: false, responsive: false },
  data: { labels: ['a', 'b', 'c'], datasets: [{ label: 'n', data: [3, 7, 5], backgroundColor: '#2f6f9f' }] } });
window.__out = { painted: painted(document.getElementById('c')) };</script>`);

/** The built chunk that holds Chart.js's text: found by content among the listed chunks, as the built tests find them. */
function chartChunkPath(): string {
  const assets = path.join(dist, 'assets');
  const found = readdirSync(assets).filter((f) => f.startsWith('listed-lib-') && f.endsWith('.js'))
    .filter((f) => readFileSync(path.join(assets, f), 'utf8').includes('Chart.js v4.6.1'));
  if (found.length !== 1) throw new Error(`expected one listed chunk holding Chart.js, found ${JSON.stringify(found)}`);
  return `/assets/${found[0]!}`;
}

describe('LIB.4: a listed library\'s chunk in the console', () => {
  const docsRoute = async (ctx: BrowserContext): Promise<void> => {
    const json = 'application/json; charset=utf-8';
    await ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
      const req = route.request();
      if (req.method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
      const url = new URL(req.url());
      if (url.pathname.endsWith('/tree')) {
        const tree = treeResponse(treeOk({ entries: [entry(SECTION, 'chart.html', { committed: { kind: 'file', blob: BLOB_1, size: Buffer.byteLength(CHART_PAGE) } })] }));
        await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': json }, body: JSON.stringify(tree) });
        return;
      }
      if ((url.searchParams.get('path') ?? '') !== 'chart.html') {
        await route.fulfill({ status: 404, headers: { 'content-type': json }, body: JSON.stringify({ ok: false, failure: 'not-a-file' }) });
        return;
      }
      const show = {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: 'chart.html', size: Buffer.byteLength(CHART_PAGE),
        sha256: '1'.repeat(64), encoding: 'utf8', text: CHART_PAGE, commit: COMMIT_A, blob: BLOB_1, onRef: 'contains',
      };
      await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': json }, body: JSON.stringify({ ok: true, contentClass: 'html', from: 'ccd', show }) });
    });
  };
  const leaf = (): string => `${server.origin}/docs/${PROJECT}/${SECTION}/chart.html`;
  const framed = (page: Page): Promise<void> => page.locator('.docs-mockup[data-state="framed"]').waitFor({ timeout: 60_000 });
  /** Run scripts, then the frame's report once the chart has drawn. The scripted frame is the one with `allow-scripts`: since
   *  M2b the scripted frame opens only once the page's memory read has answered, and until then the static frame stands, so
   *  the first `.docs-mockup-frame` can be the static one that the scripted frame replaces (M2b fix round 2, R3). */
  const scriptedChart = async (page: Page): Promise<{ painted: number }> => {
    const h = await page.locator(`iframe.docs-mockup-frame[sandbox="${MOCKUP_SANDBOX_SCRIPTED}"]`).first().elementHandle({ timeout: 30_000 });
    const f = await h?.contentFrame();
    if (f === null || f === undefined) throw new Error('the viewer has no frame');
    return outOf<{ painted: number }>(f, 'the chart in the viewer');
  };
  const runChart = async (page: Page): Promise<{ painted: number }> => {
    await page.getByRole('button', { name: MOCKUP_TEXT.runScripts }).click();
    return scriptedChart(page);
  };
  /** The census's verdict sentences, once at least one is drawn: `allInnerTexts` does not wait, and the census may draw after
   *  the frame does, so a read straight after the frame could find none (measured once on a loaded runner). */
  const verdicts = async (page: Page): Promise<string[]> => {
    await page.locator('details.docs-mockup-census > summary').click();
    const rows = page.locator('details.docs-mockup-census .docs-mockup-verdict');
    await rows.first().waitFor({ state: 'attached', timeout: 30_000 });
    return rows.allInnerTexts();
  };

  it('a library chunk from the cache with the network cut: the chunk the first run loaded is answered by the worker and the chart draws', async () => {
    const chunk = chartChunkPath();
    const app = await openApp(browser, { width: 1280, skin: REFINED, theme: 'light', serviceWorkers: 'allow' }, { api: {}, fleetFrames: [] });
    contexts.push(app.ctx);
    await watchCdn(app.ctx);
    await docsRoute(app.ctx);
    const chunkAnswers: { readonly viaWorker: boolean; readonly status: number }[] = [];
    app.ctx.on('response', (r) => { if (new URL(r.url()).pathname === chunk) chunkAnswers.push({ viaWorker: r.fromServiceWorker(), status: r.status() }); });
    const { page } = app;
    await page.goto(leaf());
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 });
    await page.reload({ waitUntil: 'load' }); // controlled from the document's first byte
    await framed(page);
    expect((await runChart(page)).painted).toBeGreaterThan(1000);
    expect(await page.evaluate(async (p) => (await (await caches.open('listed-libraries')).match(p)) !== undefined, chunk), 'the runtime rule kept the chunk').toBe(true);

    await app.ctx.setOffline(true);
    const before = chunkAnswers.length;
    await page.reload({ waitUntil: 'load' });
    await framed(page);
    expect((await runChart(page)).painted, 'the chart draws with the network cut').toBeGreaterThan(1000);
    expect(chunkAnswers.slice(before), 'the chunk asked again was answered by the worker\'s cache').toEqual([{ viaWorker: true, status: 200 }]);
    expect(app.errors).toEqual([]);
  }, 180_000);

  it('the census after a failed chunk says the listed-failed load sentence; with the refusal lifted and the console reloaded, the chart draws', async () => {
    const chunk = chartChunkPath();
    const app = await openApp(browser, { width: 1280, skin: REFINED, theme: 'light' }, { api: {}, fleetFrames: [] });
    contexts.push(app.ctx);
    await watchCdn(app.ctx);
    await docsRoute(app.ctx);
    const refuse = (u: URL): boolean => u.pathname === chunk;
    let refused = 0;
    await app.ctx.route(refuse, async (route) => { refused += 1; await route.abort('failed'); });
    const { page } = app;
    await page.goto(leaf());
    await framed(page);
    const sentence = fillSentence(MOCKUP_VERDICT_SENTENCE.listedFailed.load, { library: 'chart.js' });
    expect(await verdicts(page)).toEqual([sentence]);
    expect(refused).toBeGreaterThan(0);

    await app.ctx.unroute(refuse);
    await page.reload({ waitUntil: 'load' });
    await framed(page);
    expect(await verdicts(page)).toEqual([fillSentence(MOCKUP_VERDICT_SENTENCE.listed, { library: 'chart.js', version: '4.6.1' })]);
    expect((await runChart(page)).painted).toBeGreaterThan(1000);
  }, 180_000);

  it('the memory read held: after Run scripts the static frame stands alone, nothing is shown twice, and the scripted frame opens with its chart when the read answers (M2b review 3, carry 8)', async () => {
    const app = await openApp(browser, { width: 1280, skin: REFINED, theme: 'light' }, { api: {}, fleetFrames: [] });
    contexts.push(app.ctx);
    await watchCdn(app.ctx);
    await docsRoute(app.ctx);
    const release = holdMemoryRead(app);
    const { page } = app;
    await page.goto(leaf());
    await framed(page);
    const frames = page.locator('iframe.docs-mockup-frame');
    /** What a person sees of the walls view: its frames' sandbox values and how many canvases, census folds and bars stand. */
    const seen = async () => ({
      sandboxes: await frames.evaluateAll((fs) => fs.map((f) => f.getAttribute('sandbox'))),
      canvases: await page.locator('.docs-mockup-canvas').count(),
      census: await page.locator('details.docs-mockup-census').count(),
      runs: await page.getByRole('button', { name: MOCKUP_TEXT.runScripts }).count(),
      stops: await page.getByRole('button', { name: MOCKUP_TEXT.stopScripts }).count(),
    });
    await page.getByRole('button', { name: MOCKUP_TEXT.runScripts }).click();
    await expect.poll(() => app.events.some((e) => e.kind === 'fulfil-start' && e.path === PAGE_MEMORY_READ_PATH), { timeout: 30_000 }).toBe(true);
    // The chart is asked for while the read is held: a helper that takes the first frame would take the static one here.
    const chart = scriptedChart(page);
    const held = { sandboxes: [MOCKUP_SANDBOX_STATIC], canvases: 1, census: 1, runs: 0, stops: 1 };
    expect(await seen()).toEqual(held);
    await page.waitForTimeout(1500);
    expect(await seen(), 'still one static frame while the read is out').toEqual(held);
    release();
    expect((await chart).painted).toBeGreaterThan(1000);
    expect(await seen()).toEqual({ ...held, sandboxes: [MOCKUP_SANDBOX_SCRIPTED] });
    expect(app.errors).toEqual([]);
  }, 180_000);
});
