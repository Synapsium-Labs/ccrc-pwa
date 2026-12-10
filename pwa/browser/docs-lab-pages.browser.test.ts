// @vitest-environment node
// The interactive-pages lab pages, opened in the real console (interactive pages plan 2026-12-05, Task AP.2; design
// 2026-12-04 §1.3 and §10, lab rows IP-L1, IP-L2, IP-L3 and IP-L5). The pages are the real files under
// `docs/conventions/interactive-pages-lab/`, read from disk inside the measured block: each is served through the Docs route (section `conventions`, folder
// path `interactive-pages-lab/<name>`), opened in the built console, run with Run scripts, and read when its own table says done.
// The case prints what each table showed, one `LAB-PAGE <name> <JSON rows>` line per page (stderr, and `CCRC_MEASURE_OUT` when that
// names a file, as chat-history's measurement line does); for the three pages that keep a thread busy it also prints
// `LAB-GAP <name> <ms>`, the longest pause of a 20 ms timer on the console's main thread from the tap to done, which is what
// "the console's own buttons still answered" means on a desktop. The Docs reads and the memory read answer from this file's routes,
// as every browser case's do; the memory write door answers each batch ok, so the two-devices page and the flood pages are opened
// with a working memory port (a keep opening on the default view).
//
// It runs only under `CCRC_MEASURE=1` and asserts only that each table reached done. Why nothing in CI runs it: the walls page
// contacts the public STUN host `stun.l.google.com` by its DNS name, and the flood pages are the design's floods (gigabytes of
// copies), so the merge queue's browser shards never open them.
//
// Run: `( cd pwa && CCRC_MEASURE=1 CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome ./node_modules/.bin/vitest
// run --silent=false --config vitest.browser.config.ts browser/docs-lab-pages.browser.test.ts )`, through `ccrc test`. Without the
// switch the file holds one case that passes.
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import type { PageMemoryAnswer, PageMemoryBatch } from '../../shared/pageMemory';
import { MOCKUP_TEXT } from '../src/docs/docsText';
import { MOCKUP_SANDBOX_SCRIPTED } from '../src/docs/mockup/policy';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer } from './app';
import { MEASURE } from './measurement';
import { resolveChrome } from './harness';

const PROJECT = 'demo';
const SECTION = 'conventions';
const FOLDER = 'interactive-pages-lab';
// The lab folder is read only inside the measured block, which no CI leg switches on, so the browser leg and the pwa build read
// nothing under docs/ in CI and docs/ stays foreign to both (`.github/ci/reach.mjs`, FOREIGN). The folder is joined from the
// repository root, not written as one path leaving this tree, because the reach census (`server/test/ci-reach-census.test.ts`)
// reads every such path as a read the leg makes, which this one is not: a docs-only change cannot break a CI browser case here.
// The census sees this read (its root-joined arm) and admits it only in the measured form: a helper called only inside a test
// case or a hook of the `describe.runIf(MEASURE)` block below (here its `beforeAll`), with `MEASURE` imported from
// `./measurement`. A read moved to import time, or a call of the helper anywhere else, the block's own body included, turns the
// census red.
const REPO = path.resolve(import.meta.dirname, '..', '..');
const labFile = (name: string): Buffer => readFileSync(path.join(REPO, 'docs', SECTION, FOLDER, name));

/** One row of a lab table: the probe's name and what the page wrote. */
type Row = readonly [probe: string, seen: string];

/** A measurement line: printed, and appended to `CCRC_MEASURE_OUT` when that names a file (a runner can swallow the output of a
 *  passing case). */
function report(text: string): void {
  console.error(text);
  const out = process.env['CCRC_MEASURE_OUT'];
  if (out !== undefined && out !== '') appendFileSync(out, `${text}\n`);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const blobOf = (p: string): string => Buffer.from(p).toString('hex').padEnd(40, '0').slice(0, 40);

/** The lab folder's files: the seven pages and the model beside them. */
const PAGES = ['walls.html', 'libraries.html', 'model.html', 'two-devices.html', 'busy-loop.html', 'flood-strings.html', 'flood-objects.html'] as const;

describe.runIf(MEASURE)('the lab pages (CCRC_MEASURE=1; one LAB-PAGE line each, nothing asserted but done)', () => {
  let browser: Browser;
  let dist: string;
  let server: DistServer;
  const contexts: BrowserContext[] = [];
  /** The lab files as the Docs route holds them, read from disk when the measured block starts (never at import). */
  const FILES = new Map<string, Buffer>();

  beforeAll(async () => {
    for (const n of [...PAGES, 'model.glb']) FILES.set(`${FOLDER}/${n}`, labFile(n));
    const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
    dist = sharedDist();
    server = await serveDist(dist);
    // WebGL in a headless Chrome is SwiftShader's, as docs-mockup-libraries.browser.test.ts launches it.
    browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  }, 240_000);

  afterAll(async () => {
    for (const c of contexts.splice(0)) await c.close().catch(() => undefined);
    await browser?.close();
    await server?.close();
  });

  /** The Docs reads: the tree lists every lab file, a file read answers its bytes (text for a page, base64 for the model). */
  const docsRoute = async (ctx: BrowserContext): Promise<void> => {
    const json = 'application/json; charset=utf-8';
    await ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
      const req = route.request();
      if (req.method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
      const url = new URL(req.url());
      if (url.pathname.endsWith('/tree')) {
        const entries = [...FILES].map(([p, b]) => entry(SECTION, p, { committed: { kind: 'file', blob: blobOf(p), size: b.byteLength } }));
        await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': json }, body: JSON.stringify(treeResponse(treeOk({ entries }))) });
        return;
      }
      const p = url.searchParams.get('path') ?? '';
      const bytes = FILES.get(p);
      if (bytes === undefined) {
        await route.fulfill({ status: 404, headers: { 'content-type': json }, body: JSON.stringify({ ok: false, failure: 'not-a-file' }) });
        return;
      }
      const isPage = p.endsWith('.html');
      const show = {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: p, size: bytes.byteLength,
        sha256: blobOf(p).padEnd(64, '0'), commit: COMMIT_A, blob: blobOf(p), onRef: 'contains',
        ...(isPage ? { encoding: 'utf8', text: bytes.toString('utf8') } : { encoding: 'base64', b64: bytes.toString('base64') }),
      };
      await route.fulfill({
        status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': json },
        body: JSON.stringify({ ok: true, contentClass: isPage ? 'html' : 'other', from: 'ccd', show }),
      });
    });
  };

  /** The memory write door: every batch is stored and answered ok, one result a change, the revision counting up. The read keeps
   *  the harness's own answer (no row yet), so the opening is a keep opening on the default view. */
  const memoryWrites = async (ctx: BrowserContext): Promise<PageMemoryBatch[]> => {
    const batches: PageMemoryBatch[] = [];
    let revision = 0;
    await ctx.route((u) => u.pathname === '/api/docs-page-memory', async (route) => {
      const req = route.request();
      if (req.method() !== 'PUT') { await route.fallback(); return; }
      const batch = JSON.parse(req.postData() ?? 'null') as PageMemoryBatch;
      batches.push(batch);
      revision += 1;
      const answer = {
        ok: true, revision, prev: revision - 1, results: batch.changes.map((c) => ({ key: c.key, ok: true as const, rev: revision })),
      } satisfies PageMemoryAnswer;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
    });
    return batches;
  };

  interface Opened { readonly page: Page; readonly batches: PageMemoryBatch[]; readonly errors: string[] }

  /** The page's address in the built console, shown framed. */
  async function openLab(name: string): Promise<Opened> {
    const app = await openApp(browser, { width: 1280, skin: REFINED, theme: 'light' }, { api: {}, fleetFrames: [] });
    contexts.push(app.ctx);
    await docsRoute(app.ctx);
    const batches = await memoryWrites(app.ctx);
    await app.page.goto(`${server.origin}/docs/${PROJECT}/${SECTION}/${FOLDER}/${name}`);
    await app.page.locator('.docs-mockup[data-state="framed"]').waitFor({ timeout: 60_000 });
    return { page: app.page, batches, errors: app.errors };
  }

  /** The scripted frame (the one with `allow-scripts`: the scripted frame opens only once the page's memory read has answered). */
  async function scriptedFrame(page: Page, timeout = 30_000): Promise<Frame> {
    const h = await page.locator(`iframe.docs-mockup-frame[sandbox="${MOCKUP_SANDBOX_SCRIPTED}"]`).first().elementHandle({ timeout });
    const f = await h?.contentFrame();
    if (f === null || f === undefined) throw new Error('the console has no scripted frame');
    return f;
  }

  /** Every row of the page's `#results` table, or null while the frame cannot be read (it is mounting, or the page's thread is busy). */
  async function rowsOf(page: Page): Promise<Row[] | null> {
    try {
      const f = await scriptedFrame(page, 5_000);
      return await f.evaluate(() => [...document.querySelectorAll('#results tr')]
        .map((tr) => [tr.querySelector('th')?.textContent ?? '', tr.querySelector('td')?.textContent ?? ''] as const));
    } catch {
      return null;
    }
  }

  /** Waits (bounded) until the table's last row is `state` / `done`, and answers every row. */
  async function untilDone(page: Page, what: string, ms: number): Promise<Row[]> {
    const deadline = Date.now() + ms;
    let last: Row[] | null = null;
    for (;;) {
      last = (await rowsOf(page)) ?? last;
      const tail = last?.at(-1);
      if (tail !== undefined && tail[0] === 'state' && tail[1] === 'done') return last!;
      if (Date.now() > deadline) throw new Error(`${what}: the table did not reach done within ${ms} ms; it showed ${JSON.stringify(last)}`);
      await sleep(250);
    }
  }

  /** A 20 ms timer on the console's main thread, the longest pause it saw since `reset`. */
  async function installGapTimer(page: Page): Promise<void> {
    await page.evaluate(() => {
      const g = { max: 0, last: performance.now() };
      (window as unknown as { __labGap: typeof g }).__labGap = g;
      setInterval(() => { const n = performance.now(); g.max = Math.max(g.max, n - g.last); g.last = n; }, 20);
    });
  }
  const resetGap = (page: Page): Promise<void> => page.evaluate(() => {
    const g = (window as unknown as { __labGap: { max: number; last: number } }).__labGap;
    g.max = 0;
    g.last = performance.now();
  });
  const readGap = (page: Page): Promise<number> => page.evaluate(() => Math.round((window as unknown as { __labGap: { max: number } }).__labGap.max));

  const runScripts = (page: Page): Promise<void> => page.getByRole('button', { name: MOCKUP_TEXT.runScripts }).click();

  /** One page, opened and run: its rows once its table says done. `gap` also times the console's main thread. */
  async function runPage(name: string, o: { gap: boolean; ms: number }): Promise<{ opened: Opened; rows: Row[] }> {
    const opened = await openLab(name);
    if (o.gap) { await installGapTimer(opened.page); await resetGap(opened.page); }
    await runScripts(opened.page);
    const rows = await untilDone(opened.page, name, o.ms);
    report(`LAB-PAGE ${name.replace(/\.html$/, '')} ${JSON.stringify(rows)}`);
    if (o.gap) report(`LAB-GAP ${name.replace(/\.html$/, '')} ${await readGap(opened.page)}`);
    expect(rows.at(-1)).toEqual(['state', 'done']);
    return { opened, rows };
  }

  for (const [name, ms] of [['walls.html', 240_000], ['libraries.html', 180_000], ['model.html', 180_000]] as const) {
    it(`${name}: its table reaches done`, async () => {
      await runPage(name, { gap: false, ms });
    }, ms + 120_000);
  }

  it('two-devices.html: its table reaches done, then one tick is saved and its answer shown', async () => {
    const { opened } = await runPage('two-devices.html', { gap: false, ms: 120_000 });
    const frame = await scriptedFrame(opened.page);
    await frame.locator('#boxes input').first().click();
    const deadline = Date.now() + 60_000;
    let rows: Row[] = [];
    for (;;) {
      rows = (await rowsOf(opened.page)) ?? rows;
      const save = rows.find((r) => r[0] === "the last save's answer");
      if (save !== undefined && save[1] !== 'none yet') break;
      if (Date.now() > deadline) throw new Error(`the save row never showed an answer; the table showed ${JSON.stringify(rows)}`);
      await sleep(250);
    }
    report(`LAB-PAGE two-devices-tick ${JSON.stringify(rows)}`);
    report(`LAB-PUT two-devices ${JSON.stringify(opened.batches.map((b) => b.changes.map((c) => ({ key: c.key, value: c.value }))))}`);
    expect(rows.at(-1)).toEqual(['state', 'done']);
  }, 360_000);

  for (const name of ['busy-loop.html', 'flood-strings.html', 'flood-objects.html'] as const) {
    it(`${name}: its table reaches done, and the console's main thread is timed meanwhile`, async () => {
      await runPage(name, { gap: true, ms: 420_000 });
    }, 540_000);
  }
});

describe.runIf(!MEASURE)('the lab pages are opened only when asked', () => {
  it('has nothing to assert without CCRC_MEASURE=1', () => {});
});
