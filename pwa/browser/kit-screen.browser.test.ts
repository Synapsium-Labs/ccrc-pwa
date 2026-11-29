// The Kit place in a real Chrome over the production build (Kit W1 Task B2; `kit/KitScreen.tsx`, route `/kit`). Every read
// the screen makes is answered from a fixture (`/api/kit`, `/api/kit/drift`, `/api/kit/seed`): a seeded store of two packages
// (one carrying a hook), two sources, role layers and one project layer, and a drift answer with a same, a differs and an
// unmeasured row. Neutral names only: the repository is public.
//
// At 390 x 844 (a phone) and 1440 x 900 (a desk):
// - the screen loads from the three reads and draws its parts, and the page throws nothing;
// - nothing scrolls sideways (`scrollWidth - clientWidth` is 0);
// - every drift row is reachable: scrolled into view, it is visible and inside the page;
// - the layer editor's Remove and Add each send the expected PUT body to `/api/kit/layers/role/worker`, and the screen shows
//   the layer the door's answer left.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/kit-screen.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { DriftRow, KitDriftAnswer, KitPackage, KitStoreAnswer } from '../../shared/kit';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const pkg = (name: string, hookEvents: string[] = []): KitPackage => ({
  name, version: '1.2.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: ['skill-a'], agents: [], mcpServers: [], hookEvents },
});
/** A 60-character name with no break opportunity but its `@`, so a chip must wrap it inside the place or overflow. */
const LONG = `${'p'.repeat(51)}-long@market-a`;
const PACKAGES = [pkg('pkg-a@market-a'), pkg('pkg-b@market-a', ['PreToolUse']), pkg(LONG)];

const row = (over: Partial<DriftRow>): DriftRow => ({
  sessionId: 's1', account: 'acct-a', project: 'project-a', role: 'worker', state: 'same', why: null, kit: [], loadsNow: [],
  missing: [], extra: [], homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 }, userSourceLoads: false, ...over,
});
const DRIFT: KitDriftAnswer = {
  ok: true, census: { homesRead: 2, homesUnread: 1 }, rolesAt: 1,
  rows: [
    row({ sessionId: 's-same', account: 'acct-a' }),
    row({ sessionId: 's-differs', account: 'acct-b', state: 'differs', missing: ['pkg-a@market-a', LONG], extra: ['pkg-x@market-a'] }),
    row({ sessionId: 's-unmeasured', account: null, state: 'unmeasured', why: 'account-unmeasured' }),
  ],
};
const storeOf = (workerPackages: readonly string[]): KitStoreAnswer => ({
  ok: true, seeded: true, seededAt: 5, packages: PACKAGES,
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'git', location: 'org-b/market-b', trusted: false }],
  layers: [
    { scope: 'role', key: 'worker', packages: workerPackages },
    { scope: 'role', key: 'reviewer', packages: ['pkg-a@market-a'] },
    { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a', LONG] },
  ],
});

let dist: string | undefined;
let server: DistServer | undefined;
let browser: Browser | undefined;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const sideways = (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth;

/** Inside the place, where the shell's panes (overflow-x hidden) hide an overflow from the document check above: every element
 *  of the place that is wider inside than out, and every chip or item whose right edge is past the place's. */
const overflowInside = (): string[] => {
  const place = document.querySelector<HTMLElement>('[data-kit-place]')!;
  const edge = place.getBoundingClientRect().right + 1;
  const bad: string[] = [];
  for (const el of [place, ...place.querySelectorAll<HTMLElement>('*')]) {
    if (el.getClientRects().length === 0) continue;
    const name = `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').slice(0, 24)}"`;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) bad.push(`scrollWidth ${name}`);
    if (el.matches('.kit-chip, .kit-item, .kit-note, .kit-name') && el.getBoundingClientRect().right > edge) bad.push(`right edge ${name}`);
  }
  return bad;
};

async function openKit(width: number) {
  const worker = ['pkg-a@market-a', 'pkg-b@market-a'];
  const fixture: AppFixture = {
    fleetFrames: [{ type: 'fleet', sessions: [] }],
    api: { '/health': { ok: true, build: null, caps: [] } },
  };
  const opened = await openApp(browser!, { skin: 'refined', theme: 'light', width }, fixture);
  const puts: { url: string; method: string; body: unknown }[] = [];
  let stored: readonly string[] = worker;
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  // A later route takes precedence over the harness's own: the store answers from what the last PUT left, the others are fixed.
  await opened.ctx.route('**/api/kit', (route) => route.fulfill(json(storeOf(stored))));
  await opened.ctx.route('**/api/kit/drift', (route) => route.fulfill(json(DRIFT)));
  await opened.ctx.route('**/api/kit/seed', (route) => route.fulfill(json({ ok: true, seeded: true })));
  await opened.ctx.route('**/api/kit/layers/role/worker', async (route) => {
    const req = route.request();
    const body = JSON.parse(req.postData() ?? 'null') as { packages: string[] };
    puts.push({ url: new URL(req.url()).pathname, method: req.method(), body });
    stored = [...body.packages].sort();
    await route.fulfill(json({ ok: true, widened: false }));
  });
  await opened.page.goto(server!.origin + '/kit');
  await opened.page.waitForSelector('[data-kit-drift-row]', { timeout: 20_000 });
  await opened.page.waitForSelector('[data-kit-layer="role:worker"]', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250);
  return { ...opened, puts };
}

const chipsOf = (page: Page): Promise<string[]> =>
  page.$$eval('[data-kit-layer="role:worker"] [data-kit-layer-package]', (els) => els.map((e) => e.getAttribute('data-kit-layer-package') ?? ''));

describe.each([{ width: 390 }, { width: 1440 }])('the Kit screen at $width px', ({ width }) => {
  it('loads from its three reads, scrolls nowhere sideways, reaches every drift row and throws nothing', async () => {
    const { ctx, page, errors } = await openKit(width);
    try {
      expect(await page.evaluate(() => location.pathname)).toBe('/kit');
      expect(await page.$$eval('[data-kit-drift-row]', (r) => r.map((e) => e.getAttribute('data-kit-state')).sort())).toEqual(['differs', 'same', 'unmeasured']);
      expect(await page.$$eval('[data-kit-package]', (r) => r.length), 'three packages').toBe(3);
      expect(await page.$$eval('[data-kit-source]', (r) => r.length), 'two sources').toBe(2);
      expect(await page.$$eval('[data-kit-hook-warning]', (r) => r.length), 'the hook package carries a warning').toBeGreaterThanOrEqual(1);
      expect(await page.$$eval('[data-kit-layer]', (r) => r.map((e) => e.getAttribute('data-kit-layer'))), 'role layers, then the project layer').toContain('project:project-a');
      expect(await page.$('[data-kit-part="seed"]'), 'a seeded store draws no seed part').toBeNull();
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place').toEqual([]);
      expect(await page.$$eval('[data-kit-layer="project:project-a"] [data-kit-layer-package]', (e) => e.map((x) => x.getAttribute('data-kit-layer-package'))), 'the long name is drawn').toContain(LONG);
      expect(await page.$$eval('[data-kit-names="missing"] .kit-chip', (e) => e.map((x) => x.textContent))).toContain(LONG);
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      for (const id of ['s-same', 's-differs', 's-unmeasured']) {
        const item = page.locator(`[data-kit-drift-row="${id}"]`);
        await item.scrollIntoViewIfNeeded();
        await expect.poll(() => item.isVisible()).toBe(true);
        const box = (await item.boundingBox())!;
        expect(box.x, `${id} starts inside the page`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${id} ends inside the page`).toBeLessThanOrEqual(vw + 0.5);
        expect(box.height, `${id} has a height`).toBeGreaterThan(0);
      }
      const shots = process.env['CCRC_SHOTS'];
      if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/kit-screen-${width}.png`, fullPage: true });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('the layer editor: Remove and Add each send the expected PUT body, and the layer shows the answer', async () => {
    const { ctx, page, errors, puts } = await openKit(width);
    try {
      expect(await chipsOf(page)).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
      await page.click('[data-kit-layer="role:worker"] button[aria-label="Remove pkg-a@market-a from worker"]');
      await expect.poll(async () => (await chipsOf(page)).join(',')).toBe('pkg-b@market-a');
      expect(puts).toEqual([{ url: '/api/kit/layers/role/worker', method: 'PUT', body: { packages: ['pkg-b@market-a'] } }]);
      await page.selectOption('[data-kit-layer="role:worker"] select[aria-label="Add a package to worker"]', 'pkg-a@market-a');
      await page.click('[data-kit-layer="role:worker"] button[aria-label="Add to worker"]');
      await expect.poll(async () => (await chipsOf(page)).join(',')).toBe('pkg-a@market-a,pkg-b@market-a');
      expect(puts.map((p) => p.body)).toEqual([{ packages: ['pkg-b@market-a'] }, { packages: ['pkg-b@market-a', 'pkg-a@market-a'] }]);
      expect(await page.evaluate(sideways), 'sideways scroll after the writes').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place after the writes').toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
