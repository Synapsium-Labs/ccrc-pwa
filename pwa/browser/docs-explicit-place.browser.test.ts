// SC1.1 characterization (docs-section-comments plan, docs/superpowers/plans/2026-11-30-docs-section-comments.md, Task SC1.1
// step 2): the "explicit place" of a Docs document, measured in a real Chrome over the production build. The reader library
// calls the host's `onHash` on navigation only (a click in the contents, the jump dialog, the strip, j/k); plain scrolling
// reports progress, not a heading. The console keeps the last such place as the explicit place (`explicitPlace.ts`).
//
// What is observable from the page without editing any source: `history.pushState` / `replaceState` calls (an init script
// wraps them: `places.onHash` pushes an entry for a navigation and only replaces the fragment otherwise), `location.hash`,
// `history.state.docsPlace` (the entry a push wrote), and the header's "Open in browser" href, which is built from the
// explicit place (`openInBrowserUrl`). The host's `onHash` itself has no hook outside the bundle, so it is read through those.
//
// Act 1: scroll past three headings with plain scrolling. Act 2: click one heading in the contents.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config
// vitest.browser.config.ts browser/docs-explicit-place.browser.test.ts )`, through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { SKINS } from '@ccrc/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SECTION = DOC_SECTION_SLUGS[0]!;
const BLOB = 'c'.repeat(40);
const NAME = 'explicit-place.md';
const PATH = `/docs/demo/${SECTION}/${NAME}`;
const body = (i: number): string => Array.from({ length: 6 }, (_, j) => `Paragraph ${j + 1} of part ${i}: text that fills the page so the document scrolls.`).join('\n\n');
/** An h1 and eight `##` headings (Part 0 .. Part 7), each with enough body to scroll the page past several. */
const DOC = '# Explicit place\n\nIntro.\n\n' + Array.from({ length: 8 }, (_, i) => `## Part ${i}\n\n${body(i)}\n\n`).join('');

let browser: Browser;
let dist: string;
let server: DistServer;
beforeAll(async () => {
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** Serves the one document and opens it in the console, with every `pushState` / `replaceState` call recorded on `window.__hist`. */
async function open(): Promise<OpenedApp> {
  const size = Buffer.byteLength(DOC);
  const tree = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size } })] });
  const app = await openApp(browser, { width: 1280, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const pathname = new URL(route.request().url()).pathname;
    const payload = pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: NAME,
        size, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    };
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
  await app.ctx.addInitScript(() => {
    const w = window as unknown as { __hist: string[] };
    w.__hist = [];
    for (const m of ['pushState', 'replaceState'] as const) {
      const real = history[m].bind(history);
      history[m] = (s: unknown, t: string, u?: string | URL | null) => { w.__hist.push(`${m} ${String(u ?? '')}`); real(s, t, u); };
    }
  });
  await app.page.goto(`${server.origin}${PATH}`, { waitUntil: 'domcontentloaded' });
  await app.page.waitForFunction(() => document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null,
    undefined, { timeout: 90_000 });
  return app;
}

interface Seen {
  /** The `pushState` / `replaceState` calls since the page loaded, with their address. */
  readonly calls: readonly string[];
  readonly hash: string;
  /** The place the last push wrote into `history.state`, or null. */
  readonly place: { readonly kind: string; readonly id?: string; readonly seq: number; readonly from?: string } | null;
  readonly length: number;
  /** The href of every "Open in browser" anchor: it carries the explicit place's fragment, if one is held. */
  readonly open: readonly (string | null)[];
}

const seen = (page: Page): Promise<Seen> => page.evaluate(() => ({
  calls: (window as unknown as { __hist: string[] }).__hist.slice(),
  hash: location.hash,
  place: history.state?.docsPlace ?? null,
  length: history.length,
  open: [...document.querySelectorAll('a')]
    .filter((a) => (a.textContent ?? '').startsWith('Open in browser') || (a.getAttribute('aria-label') ?? '').startsWith('Open in browser'))
    .map((a) => a.getAttribute('href')),
}));

async function frameOf(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.docs-reader iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('reader frame absent');
  return frame;
}

describe('SC1.1: what makes the explicit place of a document', () => {
  it('plain scrolling past three headings sets no place; one click in the contents sets it to that heading', async () => {
    const app = await open();
    try {
      const page = app.page;
      const frame = await frameOf(page);
      await page.waitForTimeout(1500); // the reader settles, and its own start-up address write (if any) is behind us
      const start = await seen(page);
      expect(start.hash, 'opened with no fragment').toBe('');
      expect(start.place, 'no place pushed at start').toBeNull();
      expect(start.open, 'Open in browser names the document alone').toEqual([PATH]);

      // Act 1: plain scrolling, in steps, past Part 0 .. Part 5 (the page ends well beyond the last y).
      for (const y of [600, 1400, 2400, 3400]) {
        await frame.evaluate((top) => { (document.scrollingElement ?? document.documentElement).scrollTop = top; }, y);
        await page.waitForTimeout(700);
      }
      const scrolled = await frame.evaluate(() => Math.round(document.scrollingElement?.scrollTop ?? 0));
      expect(scrolled, 'the reader really scrolled, past several headings').toBeGreaterThan(2000);
      const afterScroll = await seen(page);
      console.log(`EXPLICIT-PLACE after scrolling ${JSON.stringify(afterScroll)}`);
      // Every address write, push or replace, is the same list as before the scroll: scrolling reported no heading and
      // moved neither the address nor history nor the explicit place.
      expect(afterScroll.calls, 'no onHash reached the address while scrolling').toEqual(start.calls);
      expect(afterScroll.hash).toBe('');
      expect(afterScroll.place, 'no jump entry').toBeNull();
      expect(afterScroll.length, 'no history entry').toBe(start.length);
      expect(afterScroll.open, 'no explicit place: Open in browser still names the document alone').toEqual([PATH]);

      // Act 2: one heading chosen in the contents. The frame's Contents control opens the list when the rail is not drawn.
      const link = frame.locator('.doc-toc a[href="#part-7"]').first();
      if (!(await link.isVisible())) await frame.locator('.toc-btn').click();
      await link.waitFor({ state: 'visible', timeout: 10_000 });
      await link.click();
      await page.waitForFunction(() => location.hash === '#part-7', undefined, { timeout: 15_000 });
      await page.waitForTimeout(500);
      const afterClick = await seen(page);
      console.log(`EXPLICIT-PLACE after the click ${JSON.stringify(afterClick)}`);
      expect(afterClick.calls.slice(start.calls.length), 'one pushed entry naming that heading, and nothing else')
        .toEqual([`pushState ${PATH}#part-7`]);
      expect(afterClick.hash).toBe('#part-7');
      expect(afterClick.place).toMatchObject({ kind: 'jump', id: 'part-7', seq: 1 });
      expect(typeof afterClick.place?.from, 'with the library\'s position token for where the reader came from').toBe('string');
      expect(afterClick.length, 'one more history entry').toBe(start.length + 1);
      expect(afterClick.open, 'the explicit place is that heading: Open in browser names it').toEqual([`${PATH}#part-7`]);
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});
