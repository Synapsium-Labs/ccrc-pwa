// The programme list in a real Chrome over the production build (native Docs reader, W98 build 3, Task 3.5; design 2026-12-03
// section 6, sketches 1 and 2): a one-segment folder page of `programs` whose listing holds the programme's ledger draws
// `ProgrammeListView` from the programme read, on the Docs page and inside a session's document drawer, at 1280, 900 and 390 px.
// jsdom lays nothing out and keeps no real history stack, so what is measured here is what only a browser shows: the list's groups
// and marks are drawn, nothing is wider than its box (no sideways scroll), the focus the list returns to after a row was opened
// (the drawer's Previous focuses that row; the page's Back focuses the heading), and each mark's contrast on the ground it is
// drawn on, in every skin and in light and Phosphor (2 of the 12 palettes; the palette contrast check holds the classes' inks in
// every palette).
//
// The list: a key spec; a plan on `ws/a` (marked "on ws/a" and "not on the default branch"); a plan on a long branch whose name
// cannot break (no hyphen or space), whose mark must wrap at 390 px; a plan nowhere (a switched-off row); the ledger and a task
// note under Notes. Names are neutral (the repository is public).
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-programme-list.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { PHOSPHOR, SKINS } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS, type DocsProgrammeEntry, type DocsProgrammeOk } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { resolveChrome } from './harness';

const NOW = Date.now();
const TS = new Date(NOW - 10 * 60_000).toISOString();
const SID = 'project-a-one';
const SESSION = {
  id: SID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};

const LIST = '/docs/project-a/programs/programme-a/';
const SPEC = '2026-12-01-a-design.md';
const PLAN = '2026-12-02-a-plan.md';
const OLD_PLAN = '2026-11-20-old-plan.md';
/** A plan on a long branch whose name has no hyphen or space (slashes, underscores and dots only), so its "on {branch}" mark
 *  has no break opportunity of its own: at 390 px it must wrap inside the row, not push the page sideways (review 5010, F1). */
const LONG_PLAN = '2026-12-03-b-plan.md';
const LONG_BRANCH = 'ws/programme_a/long_branch_name.with_no_hyphen_or_space.never_breaks';
const SPEC_HREF = `/docs/project-a/specs/${SPEC}`;
const BLOB = 'b'.repeat(40);
const TEXT = '# A design\n\nBody.\n';

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a', repo: { state: 'named', slug: 'owner-a/repo-a' } }] },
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
      { kind: 'user', uuid: 'u1', ts: TS, text: 'Where is the programme?' },
      { kind: 'assistant', uuid: 'a1', ts: TS, text: `The list is [the programme list](${LIST}) and it is ready.` },
    ])],
  },
};

const pe = (over: Partial<DocsProgrammeEntry>): DocsProgrammeEntry => ({
  section: 'specs', path: SPEC, title: null, titleFrom: 'file', key: false, keyRank: null,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});

/** The answer: Specs (the key spec), Plans (one on `ws/a`, one on the long branch, one nowhere), Notes (the ledger and a task
 *  note). */
const LISTING: DocsProgrammeOk = {
  project: 'project-a', slug: 'programme-a', facts: 'recorded',
  ledger: { path: 'programme-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
  keyFrom: 'heading', pin: 'used',
  groups: [
    { group: 'Specs', entries: [pe({ key: true, keyRank: 1 })] },
    { group: 'Plans', entries: [
      pe({ section: 'plans', path: PLAN, where: { word: 'branch', branch: 'ws/a' }, onDefault: 'no' }),
      pe({ section: 'plans', path: LONG_PLAN, where: { word: 'branch', branch: LONG_BRANCH }, onDefault: 'no' }),
      pe({ section: 'plans', path: OLD_PLAN, where: { word: 'nowhere' }, onDefault: 'no' }),
    ] },
    { group: 'Notes', entries: [
      pe({ section: 'programs', path: 'programme-a.md' }),
      pe({ section: 'programs', path: 'programme-a/task-1.md' }),
    ] },
  ],
  count: 6, listed: 6, bounded: { references: false, entries: false, lookups: 0 }, dropped: {},
};

let server: DistServer;
let browser: Browser;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** A long list (wave 126, review 5010 A5): the key spec and 120 more specs, so a phone scrolls far down the page to reach the
 *  last rows. */
const LONG_COUNT = 120;
const longSpec = (i: number): string => `2026-11-${String(1 + (i % 28)).padStart(2, '0')}-long-${String(i).padStart(3, '0')}.md`;
const LONG_LISTING: DocsProgrammeOk = {
  ...LISTING,
  groups: [
    { group: 'Specs', entries: [pe({ key: true, keyRank: 1 }), ...Array.from({ length: LONG_COUNT }, (_, i) => pe({ path: longSpec(i) }))] },
    ...LISTING.groups.slice(1),
  ],
  count: 6 + LONG_COUNT, listed: 6 + LONG_COUNT,
};

async function open(view: AppView, listing: DocsProgrammeOk = LISTING) {
  const app = await openApp(browser, view, FIXTURE);
  const tree = treeOk({
    entries: [
      entry('programs', 'programme-a.md'), entry('programs', 'programme-a/task-1.md'),
      ...listing.groups[0]!.entries.map((e) => entry('specs', e.path)),
    ].map((e) => ({ ...e, committed: { kind: 'file' as const, blob: BLOB, size: 100 } })),
  });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const head = { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' };
    let payload: unknown;
    if (url.pathname.endsWith('/tree')) payload = treeResponse(tree);
    else if (url.pathname.endsWith('/programme')) payload = { ok: true, programme: listing, cacheAgeMs: null };
    else if (url.pathname.endsWith('/settings')) payload = { ok: true, settings: { rules: [], defaultBranches: {} } };
    else if (url.pathname.endsWith('/file')) {
      payload = {
        ok: true, contentClass: 'markdown', from: 'ccd', show: {
          v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: url.searchParams.get('section') ?? 'specs',
          path: url.searchParams.get('path') ?? SPEC, size: TEXT.length, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: TEXT,
          commit: COMMIT_A, blob: BLOB, onRef: 'contains',
        },
      };
    } else { await route.fulfill({ status: 404, headers: head, body: JSON.stringify({ ok: false }) }); return; }
    await route.fulfill({ status: 200, headers: head, body: JSON.stringify(payload) });
  });
  return app;
}

const PANEL = '[data-sheet-stops]';

/** The drawer, opened by a plain click on the session's written link to the list; resolves once the list is drawn. */
async function openDrawer(page: Page): Promise<void> {
  await page.goto(`${server.origin}/s/${SID}`);
  const link = page.locator('.msg-assist a', { hasText: 'the programme list' });
  await link.waitFor({ timeout: 30_000 });
  await link.click();
  await page.locator(`${PANEL} .docs-programme h1`).waitFor({ timeout: 90_000 });
  await page.waitForTimeout(800); // the opening's transition, and vaul's first 500 ms
}

async function openPage(page: Page): Promise<void> {
  await page.goto(`${server.origin}${LIST}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.docs-screen .docs-programme h1').waitFor({ timeout: 90_000 });
}

/** What the list draws and whether it fits, read in the page. `scope` is the surface's root: the drawer's panel or the page's
 *  `.docs-screen`. The boxes measured are the list, the surface's column and, in the drawer, its body and the panel. */
async function drawn(page: Page, scope: string) {
  return page.evaluate((root) => {
    const list = document.querySelector(`${root} .docs-programme`)!;
    const boxes = [list, ...(root === '[data-sheet-stops]'
      ? [document.querySelector('[data-sheet-stops] .docs-drawer')!, document.querySelector(root)!]
      : [document.querySelector('.docs-screen')!])];
    const vw = innerWidth;
    return {
      groups: [...list.querySelectorAll('h2')].map((h) => h.textContent ?? ''),
      badges: [...list.querySelectorAll('.docs-badge')].map((b) => b.textContent ?? ''),
      links: list.querySelectorAll('a.docs-row').length,
      off: [...list.querySelectorAll('div.docs-row.docs-row-off')].map((r) => r.querySelector('.docs-row-note:last-child')?.textContent ?? ''),
      overflow: boxes.map((b) => ({ cls: (b as HTMLElement).className, over: b.scrollWidth - b.clientWidth })),
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rowsOutside: [...list.querySelectorAll('.docs-row')].filter((r) => r.getBoundingClientRect().right > vw + 1).length,
    };
  }, scope);
}

async function expectDrawn(page: Page, scope: string): Promise<void> {
  const m = await drawn(page, scope);
  // The sideways scroll measured, for the task note (review 5010, F1: before and after the list's marks could wrap).
  console.log(`SIDEWAYS ${scope} at ${await page.evaluate(() => innerWidth)} px: page ${m.page}; ${m.overflow.map((b) => `${b.cls.split(' ')[0]} ${b.over}`).join(', ')}`);
  expect(m.groups, 'the groups, each with its count').toEqual(['Specs 1', 'Plans 3', 'Notes 2']);
  expect(m.badges, 'the marks').toEqual(expect.arrayContaining(['Key', 'on ws/a', `on ${LONG_BRANCH}`, 'not on the default branch']));
  expect(m.links, 'five rows open').toBe(5);
  expect(m.off, 'the switched-off row carries its note').toEqual(['Not on any branch of this repository.']);
  for (const b of m.overflow) expect(b.over, `no sideways scroll in .${b.cls}`).toBeLessThanOrEqual(0);
  expect(m.page, 'no sideways page scroll').toBeLessThanOrEqual(0);
  expect(m.rowsOutside, 'no row ends outside the window').toBe(0);
}

const focusedHref = (page: Page): Promise<string | null> => page.evaluate(() => {
  const a = document.activeElement;
  return a !== null && a.matches('a.docs-row') ? a.getAttribute('href') : null;
});

const WIDTHS = [1280, 900, 390] as const;
/** Refined on the phone and the tablet, Instrument on the desk, as the drawer's own file pairs them. */
const skinAt = (w: number): string => SKINS[w >= 1280 ? 1 : 0]!.id;

describe.each(WIDTHS)('the programme list at %i px', (width) => {
  const view: AppView = { width, skin: skinAt(width), theme: 'light', tab: 'console' };

  it('on the page: groups and marks drawn, nothing wider than its box, Back focuses the heading', async () => {
    const app = await open(view);
    try {
      const { page } = app;
      await openPage(page);
      await expectDrawn(page, '.docs-screen');
      await page.locator(`.docs-programme a.docs-row[href="${SPEC_HREF}"]`).click();
      await page.waitForFunction((p) => location.pathname === p, SPEC_HREF, { timeout: 30_000 });
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.locator('.docs-screen .docs-programme h1').waitFor({ timeout: 90_000 });
      await page.waitForFunction(() => document.activeElement === document.querySelector('.docs-programme h1'), undefined, { timeout: 30_000 });
      expect(await focusedHref(page), 'the heading, not the row').toBeNull();
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);

  it('in the drawer: groups and marks drawn, nothing wider than its box, Previous focuses the row opened', async () => {
    const app = await open(view);
    try {
      const { page } = app;
      await openDrawer(page);
      await expectDrawn(page, PANEL);
      await page.locator(`${PANEL} .docs-programme a.docs-row[href="${SPEC_HREF}"]`).click();
      const previous = page.locator(PANEL).getByRole('button', { name: 'Previous', exact: true });
      await previous.waitFor({ timeout: 30_000 });
      await page.locator(`${PANEL} .docs-programme`).waitFor({ state: 'detached', timeout: 30_000 });
      await previous.click();
      await page.locator(`${PANEL} .docs-programme h1`).waitFor({ timeout: 30_000 });
      await page.waitForFunction((h) => document.activeElement?.getAttribute('href') === h, SPEC_HREF, { timeout: 30_000 });
      expect(await focusedHref(page), 'the row that was opened').toBe(SPEC_HREF);
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);
});

// ---- the heading Back focuses is in view (wave 126, review 5010 A5) ---------------------------------------------------------------
// Review 5010 A5 measured at 390 px: scrolled to a row far down (scrollY 5244), opened, Back: focus on the heading at the top while the
// window stayed scrolled there. The heading Back focuses must be in the window, at every width.
describe.each(WIDTHS)('a long list at %i px', (width) => {
  it('Back from a row far down focuses the heading, and the heading is in view', async () => {
    const app = await open({ width, skin: skinAt(width), theme: 'light', tab: 'console' }, LONG_LISTING);
    try {
      const { page } = app;
      await openPage(page);
      const last = `/docs/project-a/specs/${longSpec(LONG_COUNT - 1)}`;
      const row = page.locator(`.docs-programme a.docs-row[href="${last}"]`);
      await row.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => scrollY);
      await row.click();
      await page.waitForFunction((p) => location.pathname === p, last, { timeout: 30_000 });
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.locator('.docs-screen .docs-programme h1').waitFor({ timeout: 90_000 });
      await page.waitForFunction(() => document.activeElement === document.querySelector('.docs-programme h1'), undefined, { timeout: 30_000 });
      await page.waitForTimeout(500); // whatever the browser restores of the scroll lands first
      const m = await page.evaluate(() => {
        const r = document.querySelector('.docs-programme h1')!.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, height: innerHeight, y: scrollY };
      });
      console.log(`BACK-FOCUS ${width} px: scrolled to ${before} before the row; after Back y ${m.y}, heading ${m.top}..${m.bottom} of ${m.height}`);
      expect(m.top, 'the heading is not above the window').toBeGreaterThanOrEqual(0);
      expect(m.bottom, 'the heading is not below the window').toBeLessThanOrEqual(m.height);
      expect(await focusedHref(page), 'the heading, not the row').toBeNull();
      expect(app.errors, 'no uncaught error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 240_000);
});

// ---- contrast ------------------------------------------------------------------------------------------------------------------
/** The lowest ratio of each mark's ink on the ground it is drawn on, in the page: the badge and the note (the off row's, and
 *  the small word above the heading, which shares its class). The ground is the element's own and its ancestors' backgrounds
 *  composited from the nearest opaque one down; `color-mix()` answers `color(srgb r g b / a)` in 0 to 1. */
function minRatios(root: string): { badge: number; note: number; badges: number; notes: number } {
  const parse = (s: string): [number, number, number, number] => {
    const v = (s.match(/[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    const k = s.startsWith('color(') ? 255 : 1;
    return [v[0]! * k, v[1]! * k, v[2]! * k, v[3] ?? 1];
  };
  const lum = (c: number[]): number => {
    const ch = (x: number): number => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * ch(c[0]!) + 0.7152 * ch(c[1]!) + 0.0722 * ch(c[2]!);
  };
  const ground = (el: Element): number[] => {
    const layers: number[][] = [];
    for (let n: Element | null = el; n !== null; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3]! > 0) layers.push(c);
      if (c[3]! >= 1) break;
    }
    let out = [255, 255, 255];
    for (const c of layers.reverse()) out = [0, 1, 2].map((i) => c[i]! * c[3]! + out[i]! * (1 - c[3]!));
    return out;
  };
  const ratio = (el: Element): number => {
    const [a, b] = [lum(parse(getComputedStyle(el).color)), lum(ground(el))].sort((x, y) => y - x);
    return (a! + 0.05) / (b! + 0.05);
  };
  const lowest = (els: Element[]): number => Math.min(...els.map(ratio));
  const badges = [...document.querySelectorAll(`${root} .docs-programme .docs-badge`)];
  const notes = [...document.querySelectorAll(`${root} .docs-programme .docs-row-note`)];
  return { badge: lowest(badges), note: lowest(notes), badges: badges.length, notes: notes.length };
}

const THEMES = ['light', PHOSPHOR] as const;

describe.each(SKINS.map((s) => s.id))('the marks\' contrast in %s', (skin) => {
  for (const theme of THEMES) {
    it(`${theme}: the badge and the note are at least 4.5:1, on the page and in the drawer`, async () => {
      const app = await open({ width: 1280, skin, theme, tab: 'console' });
      try {
        const { page } = app;
        await openDrawer(page);
        const inDrawer = await page.evaluate(minRatios, PANEL);
        await openPage(page);
        const onPage = await page.evaluate(minRatios, '.docs-screen');
        console.log(`CONTRAST ${skin} ${theme} drawer badge ${inDrawer.badge.toFixed(2)} note ${inDrawer.note.toFixed(2)}; page badge ${onPage.badge.toFixed(2)} note ${onPage.note.toFixed(2)}`);
        for (const [where, m] of [['drawer', inDrawer], ['page', onPage]] as const) {
          expect(m.badges, `${where}: badges measured`).toBeGreaterThanOrEqual(3);
          expect(m.notes, `${where}: notes measured (the off row's and the small word)`).toBeGreaterThanOrEqual(2);
          expect(m.badge, `${where}: badge`).toBeGreaterThanOrEqual(4.5);
          expect(m.note, `${where}: note`).toBeGreaterThanOrEqual(4.5);
        }
        expect(app.errors, 'no uncaught error').toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 240_000);
  }
});
