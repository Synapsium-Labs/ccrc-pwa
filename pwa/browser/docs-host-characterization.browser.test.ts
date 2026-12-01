// The complete history state of a Docs visit in real Chrome (the session document drawer, build wave 1, Task 1.2; spec 2026-11-30
// 4.1 and 11.1): one sequence of acts on the built app, at a phone width and at a desk width, recorded after each act and
// asserted whole against a literal written from the first run on `main`. The same file runs unchanged after the reader's
// address reads and history writes move behind one host (`docs/docsHost.ts`), so a different list is behaviour that moved.
//
// The recorder keeps `history.length`, `history.state` and the address (path, search and fragment, never the origin) after each
// act. Two values in the state are normalised, and every other key is kept as it is:
// - every visit id becomes "<visit>": a visit id is random per visit (`reader/places.ts`, `randomVisitId`);
// - the reader library's position token (`docsPlace.from`, which `places.ts` keeps from the frame's jump report) becomes "<token>":
//   the library makes it from the anchor's float offset and the scroll position (`tokenOf` in its enhance module), which differ
//   across machines, fonts and widths. A jump's token can be absent only if no block is in the reading band at the top of the
//   viewport, under the bar: a necessary condition, not a sufficient one (the library still makes a token from a scrolled page
//   with no block in the band). This document, opened at a part, always has a block there. The merge queue runs this file on
//   another machine at both widths, so the literal holds only the token's presence, never its text.
// The origin is never recorded because `serveDist` listens on port 0, so the port changes every run.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { SKINS } from '@ccrc/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS, type ReaderLayout } from '../../shared/docs';
import { docsDrawFor, READER_E17_MERMAID } from '../src/docs/reader/policy';
import { READER_LAYOUT_TEXT, readerLayoutCommandTitle } from '../src/docs/reader/readerModeWords';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SECTION = DOC_SECTION_SLUGS[0]!;
const BLOB = 'b'.repeat(40);
const FIGURE = '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\n';
/** A document with headings to jump between, a link to another document, and a figure in part 25, where the jump lands, so it
 *  is on screen when it is opened (a real click, never a synthetic one: Chrome's Back skips an entry pushed with no activation). */
const DOC = '# Places\n\nA short document with a figure. See [the other doc](other.md).\n\n'
  + Array.from({ length: 40 }, (_, i) => `## Part ${i}\n\nA paragraph of the document. See [part ${(i + 20) % 40}](#part-${(i + 20) % 40}).\n\n`
    + (i === 25 ? FIGURE : '')).join('');
const OTHER = '# Other\n\nThe other document.\n';
/** Below this width the head is compact and the Layout row is in Page details; from it the palette makes the choice. */
const FULL_HEAD_MIN = 600;

let browser: Browser;
let server: DistServer;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** Serves `places.md` and `other.md`, and opens `places.md` at `fragment` in the console at `width`. */
async function open(width: number, fragment: string): Promise<OpenedApp> {
  const texts: Readonly<Record<string, string>> = { 'places.md': DOC, 'other.md': OTHER };
  const tree = treeOk({
    entries: Object.entries(texts).map(([n, t]) => entry(SECTION, n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
  });
  const app = await openApp(browser, { width, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    // The file route names the document in its `path` query (`DOCS_API`'s file URL).
    const path = url.searchParams.get('path') ?? '';
    const text = texts[path] ?? OTHER;
    const size = Buffer.byteLength(text);
    const payload = pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path,
        size, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    };
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
  await app.page.goto(`${server.origin}/docs/demo/${SECTION}/places.md${fragment}`, { waitUntil: 'domcontentloaded' });
  await ready(app.page);
  return app;
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null,
    undefined, { timeout: 90_000 });
}

async function frameOf(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.docs-reader iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('reader frame absent');
  return frame;
}

/** Evaluates `expression` in the console's page with NO user gesture, so a read never activates the page it reads
 *  (`reader-places.browser.test.ts`'s reason). */
async function quietEval<T>(page: Page, expression: string): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false });
    if (r.exceptionDetails !== undefined) throw new Error(`quietEval threw: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value as T;
  } finally {
    await cdp.detach();
  }
}

/** One recorded moment: the entry count, the entry's state (normalised) and the address with no origin. */
interface Recorded { readonly length: number; readonly state: unknown; readonly at: string }

/** The recorder, run in the page: every visit id to "<visit>" and the position token to "<token>", every other key kept. */
const RECORD = `(() => {
  const norm = (s) => {
    if (s === null || typeof s !== 'object' || Array.isArray(s)) return s === undefined ? null : s;
    const o = { ...s };
    if (o.docsPlace !== null && typeof o.docsPlace === 'object') {
      const p = { ...o.docsPlace };
      if ('visit' in p) p.visit = '<visit>';
      if ('from' in p) p.from = '<token>';
      o.docsPlace = p;
    }
    return o;
  };
  return { length: history.length, state: norm(history.state), at: location.pathname + location.search + location.hash };
})()`;

/** The recording once it has held still for three reads in a row, 200 ms apart (an act's pops and replaces have landed). */
async function settled(page: Page, what: string): Promise<Recorded> {
  const until = Date.now() + 20_000;
  let last = '';
  let same = 0;
  for (;;) {
    const r = await quietEval<Recorded>(page, RECORD);
    const s = JSON.stringify(r);
    same = s === last ? same + 1 : 0;
    last = s;
    if (same >= 2) return r;
    if (Date.now() > until) throw new Error(`${what}: the history never held still (last ${s})`);
    await page.waitForTimeout(200);
  }
}

/** Polls `read` until it answers true. */
async function until(page: Page, read: () => Promise<boolean>, what: string): Promise<void> {
  const end = Date.now() + 20_000;
  while (!(await read())) {
    if (Date.now() > end) throw new Error(`${what}: never true`);
    await page.waitForTimeout(100);
  }
}

/** Draws the first figure when the reader draws on request, then opens it full screen through its "Full screen" button. */
async function openFigure(page: Page): Promise<Frame> {
  const frame = await frameOf(page);
  const figure = frame.locator('figure.mermaid-figure').first();
  // A figure on screen may already be drawing; its Render button is shown only while it waits for a request.
  const render = figure.locator('.fig-render-btn');
  if (docsDrawFor(READER_E17_MERMAID) === 'on-request' && await render.isVisible()) await render.click();
  await frame.waitForFunction(() => document.querySelector('figure.mermaid-figure')?.getAttribute('data-docreader-draw') === 'drawn',
    undefined, { timeout: 90_000 });
  await figure.getByRole('button', { name: 'Full screen' }).click();
  await frame.locator('.fig-overlay.open').waitFor({ timeout: 10_000 });
  return frame;
}
const figureOpen = async (frame: Frame): Promise<boolean> => (await frame.locator('.fig-overlay.open').count()) > 0;

/** Clicks the link named `name` in the reader frame, asking for the frame again until the link is in it (a frame can be swapped
 *  while the reader settles). */
async function clickInFrame(page: Page, name: string): Promise<void> {
  const end = Date.now() + 60_000;
  for (;;) {
    const link = (await frameOf(page)).getByRole('link', { name, exact: true });
    if (await link.count() > 0) { await link.first().click(); return; }
    if (Date.now() > end) {
      const f = await frameOf(page);
      const seen = await f.evaluate(() => document.body?.innerText.slice(0, 200) ?? '');
      throw new Error(`the link ${name} never appeared in the reader frame (its text: ${JSON.stringify(seen)})`);
    }
    await page.waitForTimeout(250);
  }
}

/** Chooses `layout` the way the width offers it: the Layout row in Page details below the full head, the palette from it. */
async function chooseLayout(page: Page, width: number, layout: ReaderLayout): Promise<void> {
  const select = page.getByRole('combobox', { name: READER_LAYOUT_TEXT.label, exact: true });
  if (width < FULL_HEAD_MIN) {
    if (await select.count() === 0) {
      const opener = page.locator('.docs-head button.docs-more, .docs-head button.docs-title').first();
      if ((await opener.getAttribute('aria-expanded')) !== 'true') await opener.click();
      await select.waitFor({ state: 'visible', timeout: 10_000 });
    }
    await select.selectOption({ label: READER_LAYOUT_TEXT.names[layout] });
    return;
  }
  const title = readerLayoutCommandTitle(layout);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.keyboard.press('Control+k');
  const input = page.getByRole('combobox', { name: 'Command palette' });
  await input.waitFor({ timeout: 10_000 });
  await input.fill(title);
  const option = page.getByRole('option').filter({ hasText: title }).filter({ hasNotText: 'Find runs matching' });
  await option.first().waitFor({ timeout: 10_000 });
  await option.first().click();
  await input.waitFor({ state: 'detached', timeout: 10_000 });
}

/** Every act of the sequence, each with the recording after it. */
async function sequence(width: number): Promise<{ readonly steps: readonly (readonly [string, Recorded])[]; readonly errors: readonly string[] }> {
  const app = await open(width, '#part-5');
  const page = app.page;
  const steps: [string, Recorded][] = [];
  const take = async (what: string): Promise<void> => { steps.push([what, await settled(page, what)]); };
  try {
    await take('load with a fragment, the reader ready');

    // Part 5's own paragraph links to part 25.
    await clickInFrame(page, 'part 25');
    await until(page, async () => page.url().endsWith('#part-25'), 'the jump');
    await take('a pushed jump');
    await page.goBack();
    await until(page, async () => page.url().endsWith('#part-5'), 'Back from the jump');
    await take('Back');
    await page.goForward();
    await until(page, async () => page.url().endsWith('#part-25'), 'Forward to the jump');
    await take('Forward');

    let frame = await openFigure(page);
    await take('a figure opened');
    await page.keyboard.press('Escape');
    await until(page, async () => !(await figureOpen(frame)), 'the figure closed by the frame');
    await take('the figure closed by the frame');
    frame = await openFigure(page);
    await take('another figure opened');
    await page.goBack();
    await until(page, async () => !(await figureOpen(frame)), 'the figure closed by Back');
    await take('the figure closed by Back');

    await clickInFrame(page, 'the other doc');
    await until(page, async () => page.url().includes('/other.md'), 'the other document');
    await ready(page);
    await take('a link to another document');
    await page.goBack();
    await until(page, async () => page.url().includes('/places.md'), 'Back to the first document');
    await ready(page);
    await take('Back to the first document');

    await page.goto(`${server.origin}/docs/demo/${SECTION}/places.md/#part-3`, { waitUntil: 'domcontentloaded' });
    await until(page, async () => !page.url().includes('places.md/'), 'the redirect');
    await ready(page);
    await take('a redirect (a non-canonical address)');

    await chooseLayout(page, width, 'editorial');
    await ready(page);
    await take('a layout choice');
    return { steps, errors: [...app.errors] };
  } finally {
    await app.ctx.close();
  }
}

const DOC_AT = `/docs/demo/${SECTION}/places.md`;
const OTHER_AT = `/docs/demo/${SECTION}/other.md`;
/** One recording, as the literal spells it. */
const rec = (length: number, at: string, state: Record<string, unknown>): Recorded => ({ length, at, state });
/** The jump's entry: a place of the visit, its position token present. */
const JUMP = { docsIdx: 1, docsPlace: { visit: '<visit>', seq: 1, kind: 'jump', id: 'part-25', from: '<token>' } };
const figure = (n: number): Record<string, unknown> => ({ docsIdx: n, docsPlace: { visit: '<visit>', seq: n, kind: 'overlay' } });

/** Written from the first run on `main` at 8e426171ab (this file's first green run, both widths alike), before any call site
 *  moved behind the host. */
const EXPECTED: readonly (readonly [string, Recorded])[] = [
  ['load with a fragment, the reader ready', rec(2, `${DOC_AT}#part-5`, { docsIdx: 0 })],
  ['a pushed jump', rec(3, `${DOC_AT}#part-25`, JUMP)],
  ['Back', rec(3, `${DOC_AT}#part-5`, { docsIdx: 0 })],
  ['Forward', rec(3, `${DOC_AT}#part-25`, JUMP)],
  ['a figure opened', rec(4, `${DOC_AT}#part-25`, figure(2))],
  ['the figure closed by the frame', rec(4, `${DOC_AT}#part-25`, JUMP)],
  ['another figure opened', rec(4, `${DOC_AT}#part-25`, figure(3))],
  ['the figure closed by Back', rec(4, `${DOC_AT}#part-25`, JUMP)],
  ['a link to another document', rec(4, OTHER_AT, { docsIdx: 4 })],
  // Back from the other document passes over the first visit's places, which ended with that visit, to its base entry.
  ['Back to the first document', rec(4, `${DOC_AT}#part-5`, { docsIdx: 0 })],
  // A load: the entries after the one it was made from are dropped, and the redirect replaces the loaded entry.
  ['a redirect (a non-canonical address)', rec(3, `${DOC_AT}#part-3`, { docsIdx: 5 })],
  ['a layout choice', rec(3, `${DOC_AT}#part-3`, { docsIdx: 5 })],
];

for (const width of [390, 1280]) {
  describe(`the history state of a Docs visit, at ${width} px`, () => {
    it('every act\'s length, state and address', async () => {
      const { steps, errors } = await sequence(width);
      expect(errors, 'no uncaught error').toEqual([]);
      expect(steps).toEqual(EXPECTED);
    }, 300_000);
  });
}
