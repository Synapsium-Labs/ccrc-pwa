// Native Docs reader wave 117 (tracker links): a tracker link is DRAWN inside the real reader frame, measured in a real Chrome over
// the production build. A document's byline names an item (`Item: ABC-12`); the console's docs settings hold a rule named `Item`;
// the parse worker's tracker job fills the rule's template and keeps the link when the frame's href check accepts it; the frame
// (a sandboxed srcdoc iframe the reader mounts) then draws it. The cases match an anchor in the frame's own document by its address
// (any `a` whose href names `tracker.example`; the fixture has no other), not by its class or its place in the byline. jsdom cannot
// show this step, because the frame is a real iframe with its own document.
//
// The CONTROL is a rule whose template the frame can never draw (a user name before the host): no anchor to it is drawn, and the
// document still renders with the item as text. It holds by the frame's own per-link href check alone, so it would pass without
// the Save-side refusal (`checkTrackerRule`, which the tracker job also asks first): it shows the frame draws no such link, not that
// the settings check refused it (the server's tracker tests pin that). Placeholders only (`project-a`, `tracker.example`).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// browser/reader-tracker-links.browser.test.ts )`, through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame } from 'playwright-core';
import { SKINS } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS, docsApi } from '../../shared/docs';
import type { TrackerRule } from '../../shared/docsTrackerRule';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const NAME = 'x-design.md';
const SPEC = `/docs/project-a/specs/${NAME}`;
const BLOB = 'c'.repeat(40);
const TEXT = '# Title\n\n**Spec** · 2026-10-12 · Item: ABC-12\n\nBody words.\n';

const RULE_OK: TrackerRule = { name: 'Item', pattern: '[A-Z]+-[0-9]+', template: 'https://tracker.example/browse/{0}' };
// A user name before the host: the frame's item href check refuses it, and `checkTrackerRule` answers `template-href`.
const RULE_UNDRAWABLE: TrackerRule = { ...RULE_OK, template: 'https://user@tracker.example/browse/{0}' };

let browser: Browser;
let server: DistServer;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** The console with the docs routes of one project answering: the listing holds the spec, the settings read holds `rules`. */
async function open(rules: readonly TrackerRule[]): Promise<OpenedApp> {
  const listing = treeOk({ entries: [entry('specs', NAME, { committed: { kind: 'file', blob: BLOB, size: TEXT.length } })] });
  const app = await openApp(browser, { width: 1280, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const json = 'application/json; charset=utf-8';
    if (url.pathname === docsApi.settings()) {
      await route.fulfill({ status: 200, headers: { 'content-type': json }, body: JSON.stringify({ ok: true, settings: { rules, defaultBranches: {} } }) });
      return;
    }
    let payload: unknown;
    if (url.pathname.endsWith('/tree')) payload = treeResponse(listing);
    else {
      payload = {
        ok: true, contentClass: 'markdown', from: 'ccd', show: {
          v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: NAME,
          size: TEXT.length, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: TEXT, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
        },
      };
    }
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': json }, body: JSON.stringify(payload) });
  });
  return app;
}

/** The reader's frame: the sandboxed srcdoc iframe the reader mounts, once it has a content frame. */
async function readerFrame(app: OpenedApp): Promise<Frame> {
  const h = await app.page.locator('.docs-reader iframe').elementHandle({ timeout: 90_000 });
  const f = await h?.contentFrame();
  if (f === null || f === undefined) throw new Error('the reader iframe has no content frame');
  return f;
}

describe('a tracker link is drawn inside the reader frame', () => {
  it('a rule whose template the frame can draw: the byline item is an anchor to the filled template', async () => {
    const app = await open([RULE_OK]);
    try {
      await app.page.goto(`${server.origin}${SPEC}`, { waitUntil: 'domcontentloaded' });
      const frame = await readerFrame(app);
      // The link arrives after the render, from the tracker job, so it is waited for in the frame, never slept for.
      await frame.waitForFunction(
        () => [...document.querySelectorAll('a')].some((a) => a.getAttribute('href') === 'https://tracker.example/browse/ABC-12'),
        undefined, { timeout: 90_000, polling: 100 });
      const links = await frame.evaluate(() => [...document.querySelectorAll('a')]
        .filter((a) => (a.getAttribute('href') ?? '').includes('tracker.example'))
        .map((a) => ({ href: a.getAttribute('href'), text: a.textContent ?? '', cls: a.className })));
      expect(links, 'one anchor to the filled template').toHaveLength(1);
      expect(links[0]!.href).toBe('https://tracker.example/browse/ABC-12');
      expect(links[0]!.text, 'the anchor holds the item value').toContain('ABC-12');
    } finally {
      await app.ctx.close();
    }
  }, 240_000);

  it('CONTROL: a rule whose template the frame can never draw draws no link, and the document still renders', async () => {
    const app = await open([RULE_UNDRAWABLE]);
    try {
      await app.page.goto(`${server.origin}${SPEC}`, { waitUntil: 'domcontentloaded' });
      const frame = await readerFrame(app);
      await frame.waitForFunction(() => (document.body?.textContent ?? '').includes('Body words'), undefined, { timeout: 90_000, polling: 100 });
      expect(await frame.evaluate(() => (document.body.textContent ?? '').includes('ABC-12')), 'the item shows as text').toBe(true);
      // A link, were one coming, arrives a moment after the body text (the tracker job is awaited before the mount, so this is a
      // bounded extra chance, not a race to win). A pass proves only that no link was drawn within this bound.
      const drawn = await frame.waitForFunction(
        () => [...document.querySelectorAll('a')].some((a) => (a.getAttribute('href') ?? '').includes('tracker.example')),
        undefined, { timeout: 4_000, polling: 100 }).then(() => true, () => false);
      expect(drawn, 'no anchor to tracker.example within the bound').toBe(false);
      expect(await frame.evaluate(() => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '')
        .filter((h) => h.includes('tracker.example'))), 'and none at the end').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);
});
