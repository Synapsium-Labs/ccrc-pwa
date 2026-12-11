// The reader's saved reading position across a link and a return, in a real Chrome over the production build (native Docs reader
// wave 126, ticket `x6-n2-fu-previous-reading-position`). A long document is scrolled part way down by an ordinary scroll (no jump),
// a link in it opens another document, and the person returns: by the page's Back on the Docs page, by Previous in the session
// drawer. Measured first: on the page the position survives; in the drawer it was removed within about 200 ms of the link, because
// the drawer takes the outgoing frame's element out of the document while the library's mount is still live, and the frame's last
// save, finding no anchor there, writes no place. Names are neutral.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-reading-position.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { SKINS } from '@overlord/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { READER_STORE_PREFIX } from '../src/lib/readerLimits';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SECTION = DOC_SECTION_SLUGS[0]!;
const BLOB = 'b'.repeat(40);
/** Forty parts; part 25 carries a link to the other document. */
const LONG = '# Long\n\n' + Array.from({ length: 40 }, (_, i) => `## Part ${i}\n\n`
  + `${'A paragraph of the document, long enough to take a few lines on a phone. '.repeat(3)}`
  + (i === 25 ? 'See [the other document](other.md).' : '') + '\n\n').join('');
const OTHER = '# Other\n\nA short document.\n';

let browser: Browser;
let server: DistServer;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

const SID = 'project-a-one';
const TS = new Date(Date.now() - 10 * 60_000).toISOString();
const SESSION = {
  id: SID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};
/** A session whose message links the long document, for the drawer. */
const DRAWER: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'demo', workdir: '/w/demo', repo: { state: 'named', slug: 'owner-a/repo-a' } }] },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
    '/api/waiting': { ok: true, waiting: { items: [], cleared: [], goals: [] } },
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 4 }, usage: { running: 0 }, updatedAt: null },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [SESSION] }, { type: 'runs', runs: [] },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
  socketFrames: {
    [`/ws/session/${SID}`]: [backlogFrame([
      { kind: 'user', uuid: 'u1', ts: TS, text: 'Where is it?' },
      { kind: 'assistant', uuid: 'a1', ts: TS, text: `It is [the long document](/docs/demo/${SECTION}/long.md).` },
    ])],
  },
};

const PANEL = '[data-sheet-stops]';

async function open(width: number, drawer = false): Promise<OpenedApp> {
  const files: Record<string, string> = { 'long.md': LONG, 'other.md': OTHER };
  const tree = treeOk({
    entries: Object.entries(files).map(([n, t]) => entry(SECTION, n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
  });
  const app = await openApp(browser, { width, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, drawer ? DRAWER : { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const head = { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' };
    if (url.pathname.endsWith('/tree')) { await route.fulfill({ status: 200, headers: head, body: JSON.stringify(treeResponse(tree)) }); return; }
    const path = url.searchParams.get('path') ?? decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));
    const text = files[path] ?? OTHER;
    await route.fulfill({ status: 200, headers: head, body: JSON.stringify({
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path,
        size: Buffer.byteLength(text), sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    }) });
  });
  if (drawer) {
    await app.page.goto(`${server.origin}/s/${SID}`);
    const link = app.page.locator('.msg-assist a', { hasText: 'the long document' });
    await link.waitFor({ timeout: 30_000 });
    await link.click();
    await app.page.locator(`${PANEL} .docs-reader iframe`).waitFor({ timeout: 90_000 });
    await ready(app.page, 'Long');
    return app;
  }
  await app.page.goto(`${server.origin}/docs/demo/${SECTION}/long.md`, { waitUntil: 'domcontentloaded' });
  await ready(app.page, 'Long');
  return app;
}

async function ready(page: Page, title: string): Promise<void> {
  await page.waitForFunction(() => document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null,
    undefined, { timeout: 90_000 });
  const frame = await frameOf(page);
  await frame.waitForFunction((t) => document.querySelector('h1')?.textContent?.includes(t) === true, title, { timeout: 90_000 });
  await page.waitForTimeout(800);
}

async function frameOf(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.docs-reader iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('reader frame absent');
  return frame;
}

/** The frame's scroll and the part whose heading is nearest the top of its window (the last one at or above it). */
const where = (frame: Frame): Promise<{ y: number; part: string | null }> => frame.evaluate(() => {
  const se = document.scrollingElement;
  const y = Math.round(se?.scrollTop ?? window.scrollY);
  let part: string | null = null;
  for (const h of document.querySelectorAll('[id^="part-"]')) if (h.getBoundingClientRect().top <= 120) part = h.id;
  return { y, part };
});

/** The long document's saved reading position in the console's storage (the reader's store), or null when none is stored. */
const position = (page: Page): Promise<string | null> => page.evaluate((prefix) => {
  for (const s of [localStorage, sessionStorage]) {
    for (let i = 0; i < s.length; i += 1) {
      const k = s.key(i)!;
      if (k.startsWith(prefix) && k.endsWith('long.md:pos')) return s.getItem(k);
    }
  }
  return null;
}, READER_STORE_PREFIX);

/** A jump to part 5 through a link in the document, then an ordinary scroll on to part 25, and the library's debounced save. */
async function readToPart25(page: Page, frame: Frame, jump: boolean): Promise<void> {
  if (jump) {
    await frame.evaluate(() => {
      const a = document.createElement('a'); a.href = '#part-5'; a.textContent = 'to part 5';
      document.querySelector('h1')!.after(a);
    });
    await frame.getByRole('link', { name: 'to part 5', exact: true }).click();
    await page.waitForTimeout(1500);
  }
  await frame.evaluate(() => { document.getElementById('part-25')!.scrollIntoView({ block: 'start' }); });
  await page.waitForTimeout(2500); // the library saves the reading position on scroll, debounced
}

describe.each([1280, 390])('the saved reading position across a link and a return, at %i px', (width) => {
  it.each([false, true])('the Docs page (a jump first: %s): Back opens the document where it was read, and the position stays stored', async (jump) => {
    const app = await open(width);
    try {
      const { page } = app;
      let frame = await frameOf(page);
      await readToPart25(page, frame, jump);
      expect((await where(frame)).part, 'the scroll reached part 25').toBe('part-25');
      expect(await position(page), 'stored before the link').not.toBeNull();
      await frame.getByRole('link', { name: 'the other document', exact: true }).click();
      await page.waitForFunction(() => location.pathname.endsWith('/other.md'), undefined, { timeout: 30_000 });
      await ready(page, 'Other');
      expect(await position(page), 'stored while away').not.toBeNull();
      await page.goBack();
      await page.waitForFunction(() => location.pathname.endsWith('/long.md'), undefined, { timeout: 30_000 });
      await ready(page, 'Long');
      await page.waitForTimeout(1500);
      frame = await frameOf(page);
      expect((await where(frame)).part, 'Back opens at part 25').toBe('part-25');
      expect(await position(page), 'stored after').not.toBeNull();
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);

  it('the drawer: Previous opens the document where it was read, and the position stays stored while away', async () => {
    const app = await open(width, true);
    try {
      const { page } = app;
      let frame = await frameOf(page);
      await readToPart25(page, frame, false);
      expect((await where(frame)).part, 'the scroll reached part 25').toBe('part-25');
      expect(await position(page), 'stored before the link').not.toBeNull();
      await frame.getByRole('link', { name: 'the other document', exact: true }).click();
      const previous = page.locator(PANEL).getByRole('button', { name: 'Previous', exact: true });
      await previous.waitFor({ timeout: 30_000 });
      await ready(page, 'Other');
      expect(await position(page), 'stored while away').not.toBeNull();
      await previous.click();
      await ready(page, 'Long');
      await page.waitForTimeout(1500);
      frame = await frameOf(page);
      expect((await where(frame)).part, 'Previous opens at part 25').toBe('part-25');
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);
});
