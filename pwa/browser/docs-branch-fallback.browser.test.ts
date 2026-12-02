// Native Docs reader wave 88, Step B7 (spec 2026-12-02 section 4): the address a branch fallback opens, measured in a real Chrome over
// the production build. A document link built from a repository path opens the default view; the page is not in its listing and
// the where read names `ws/a`, so the reader REPLACES the history entry with `?ref=ws/a`. Two things only a real history stack
// shows: Back leaves the page in one step (the redirect added no entry), and the address bar, which is what a copied link is, names
// the ref. Placeholders only (`project-a`, `ws/a`).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// browser/docs-branch-fallback.browser.test.ts )`, through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { SKINS } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const NAME = 'x-design.md';
const SECTION_PAGE = '/docs/project-a/specs';
const SPEC = `${SECTION_PAGE}/${NAME}`;
const BLOB = 'c'.repeat(40);
const TEXT = '# Fallback spec\n\nBody.\n';

let browser: Browser;
let server: DistServer;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** The console with the docs routes of one project answering: the default listing lacks the spec, `ws/a`'s has it, and the where
 *  read names `ws/a` alone. */
async function open(): Promise<OpenedApp> {
  const lacking = treeOk({ entries: [entry('specs', 'a.md')] });
  const having = treeOk({ entries: [entry('specs', NAME, { committed: { kind: 'file', blob: BLOB, size: TEXT.length } })] });
  const app = await openApp(browser, { width: 1280, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    let payload: unknown;
    if (url.pathname.endsWith('/tree')) payload = treeResponse(url.searchParams.get('ref') === 'ws/a' ? having : lacking);
    else if (url.pathname.endsWith('/where')) {
      payload = {
        ok: true, cacheAgeMs: null, where: {
          v: 1, verb: 'docs-where', ok: true, elapsedMs: 5, project: 'project-a', section: 'specs', path: NAME,
          default: { served: 'refs/remotes/origin/main', commit: COMMIT_A, carries: false },
          carriers: [{ name: 'ws/a', served: 'refs/heads/ws/a', commit: COMMIT_A, tip: 200, touched: 100 }], skipped: null,
          counts: { refs: 3, checked: 3, unaddressable: 0, sides: 0, touched: 0 }, bounded: false,
        },
      };
    } else {
      payload = {
        ok: true, contentClass: 'markdown', from: 'ccd', show: {
          v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: NAME,
          size: TEXT.length, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: TEXT, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
        },
      };
    }
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
  return app;
}

describe('a branch fallback is a replace, and its address names the branch', () => {
  it('Back after the redirect leaves the page in one step, and the address carries ?ref=', async () => {
    const app = await open();
    try {
      const page = app.page;
      await page.goto(`${server.origin}${SECTION_PAGE}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('.docs-screen') !== null, undefined, { timeout: 90_000 });
      const lengthBefore = await page.evaluate(() => history.length);

      await page.goto(`${server.origin}${SPEC}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => location.search.includes('ref='), undefined, { timeout: 90_000 });
      const copied = new URL(page.url());
      expect(copied.pathname).toBe(SPEC);
      expect(copied.searchParams.get('ref'), 'the address a person copies names the branch').toBe('ws/a');
      await page.waitForFunction(
        () => (document.querySelector('.docs-redirect-note')?.textContent ?? '').includes('Shown from ws/a.'), undefined, { timeout: 30_000 });
      const lengthAfter = await page.evaluate(() => history.length);
      expect(lengthAfter, 'the typed load is one entry; the redirect replaced it and added none').toBe(lengthBefore + 1);

      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => location.pathname === '/docs/project-a/specs', undefined, { timeout: 30_000 });
      expect(new URL(page.url()).pathname, 'one Back leaves the page, never the failing address').toBe(SECTION_PAGE);
      expect(new URL(page.url()).search).toBe('');
    } finally {
      await app.ctx.close();
    }
  }, 240_000);
});
