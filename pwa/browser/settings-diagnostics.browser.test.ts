// Settings' diagnostic-kind doors (Reader lab, Measure highlighting, and since Kit W1 B1 the Kit place), in a real Chrome over
// the production build, at 390 and 1280 in both skins (the library 1.1 take-up plan, Task 9 Step 4; fix round 1, A6). Since
// polish wave 214 the index holds one of them, the Kit place, after the seven section rows (Debug the last, with no status
// line), and Reader lab and Measure highlighting are doors on Settings › Debug, after its cards.
// `test/settings-frame.test.tsx` and `test/settings-debug.test.tsx` hold the rows' order, hrefs and clicks in jsdom; this file
// holds what only an engine can say: in either skin each door draws the shared row's skeleton (its icon, its name, its purpose
// line, its chevron), is at least one tap tall and whole inside its list, carries no status line and no current mark, and
// nothing on the page scrolls sideways.
//
// The app answers from a fixture (`browser/app.ts`): no server, no ccd. Run: `( cd pwa && CCRC_CHROME=<a Chrome or
// Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/settings-diagnostics.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { SETTINGS_INDEX_TEXT } from '../src/fleet/settingsText';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: readonly AppView[] = [390, 1280].flatMap((width) => [
  { skin: REFINED, theme: PHOSPHOR, width }, { skin: INSTRUMENT, theme: 'light', width },
]);
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;
const TAP = 44;
const INDEX_DOORS = ['kit'] as const;
const DEBUG_DOORS = ['reader-lab', 'measure-highlighting'] as const;
type DiagnosticId = (typeof INDEX_DOORS)[number] | (typeof DEBUG_DOORS)[number];

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [] },
    '/api/runs': { runs: [] },
    '/api/claims': [],
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] },
    { type: 'runs', runs: [] },
    { type: 'coord', coord: { pause: 'clear' } },
  ],
};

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

interface Box { left: number; right: number; top: number; bottom: number; height: number }
interface Door {
  id: string; box: Box; icons: number; name: string; purpose: string; status: number; skeleton: number;
  current: string | null; purposeShown: boolean;
}
interface Measured {
  viewport: number; pageScrollWidth: number; pageClientWidth: number; index: Box; order: string[]; doors: Door[];
  /** The Debug section's index row, where the list holds one. */
  debug: { status: number; skeleton: number; purposeShown: boolean } | null;
}

/** What a list of index-row doors measures in the page: the list's box, its rows' order and each diagnostic door. */
function measure(list: Locator): Promise<Measured> {
  return list.evaluate((el): Measured => {
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height };
    };
    const shown = (e: Element | null): boolean => {
      if (e === null) return false;
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const rows = [...el.querySelectorAll('a.settings-index-row')];
    const debug = el.querySelector('a[data-section="debug"]');
    return {
      viewport: window.innerWidth,
      pageScrollWidth: document.documentElement.scrollWidth,
      pageClientWidth: document.documentElement.clientWidth,
      index: box(el),
      order: rows.map((a) => a.getAttribute('data-section') ?? `diagnostic:${a.getAttribute('data-diagnostic') ?? ''}`),
      doors: [...el.querySelectorAll('a[data-diagnostic]')].map((a) => ({
        id: a.getAttribute('data-diagnostic') ?? '',
        box: box(a),
        icons: a.querySelectorAll('svg').length,
        name: a.querySelector('.settings-index-name')?.textContent ?? '',
        purpose: a.querySelector('.settings-index-purpose')?.textContent ?? '',
        purposeShown: shown(a.querySelector('.settings-index-purpose')),
        status: a.querySelectorAll('.settings-index-status').length,
        skeleton: a.querySelectorAll('.skel, [role=status]').length,
        current: a.getAttribute('aria-current'),
      })),
      debug: debug === null ? null : {
        status: debug.querySelectorAll('.settings-index-status').length,
        skeleton: debug.querySelectorAll('.skel, [role=status]').length,
        purposeShown: shown(debug.querySelector('.settings-index-purpose')),
      },
    };
  });
}

/** Each door's shape, whichever list holds it: the shared row's skeleton, one tap tall, whole inside its list and the window. */
function expectDoors(m: Measured): void {
  expect(m.pageScrollWidth, 'the page scrolls sideways').toBeLessThanOrEqual(m.pageClientWidth);
  for (const d of m.doors) {
    const id = d.id as DiagnosticId;
    expect(d.purpose, `${id}: its purpose line`).toBe(SETTINGS_INDEX_TEXT.diagnosticPurpose[id]);
    expect(d.purposeShown, `${id}: the purpose line is drawn`).toBe(true);
    expect(d.icons, `${id}: its icon and its chevron`).toBe(2);
    expect(d.name.length, `${id}: its name`).toBeGreaterThan(0);
    expect(d.status, `${id}: a diagnostic door has no status line`).toBe(0);
    expect(d.skeleton, `${id}: and no status skeleton`).toBe(0);
    expect(d.current, `${id}: never marked as the current section`).toBeNull();
    expect(d.box.height, `${id}: at least one tap tall`).toBeGreaterThanOrEqual(TAP);
    expect(d.box.left, `${id}: starts inside its list`).toBeGreaterThanOrEqual(m.index.left - 0.5);
    expect(d.box.right, `${id}: ends inside its list`).toBeLessThanOrEqual(m.index.right + 0.5);
    expect(d.box.right, `${id}: ends inside the window`).toBeLessThanOrEqual(m.viewport);
  }
}

// Polish wave 214: Reader lab and Measure highlighting are doors on Settings › Debug, after its cards; the index keeps one door,
// the Kit place, after the seven section rows, the last of which is Debug, which draws no status line.
describe("Settings' index: the Kit door after the seven sections, Debug the last with no status line, in both skins", () => {
  for (const view of VIEWS) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
      try {
        await page.goto(server!.origin + '/settings');
        const nav = page.getByRole('navigation', { name: 'Settings sections' });
        await expect.poll(() => nav.locator('a[data-diagnostic]').count(), { timeout: 20_000 }).toBe(INDEX_DOORS.length);
        const m = await measure(nav);
        console.log(`T9-FIGURES settings-diagnostics index ${named(view)} ${JSON.stringify(m.doors.map((d) => ({ id: d.id, h: d.box.height, icons: d.icons })))}`);
        expect(m.order.slice(-INDEX_DOORS.length), 'the Kit door follows the section rows').toEqual(INDEX_DOORS.map((d) => `diagnostic:${d}`));
        const sections = m.order.filter((o) => !o.startsWith('diagnostic:'));
        expect(sections, 'seven section rows before it, Debug the last').toHaveLength(7);
        expect(sections[sections.length - 1]).toBe('debug');
        expect(m.debug, 'the Debug row').not.toBeNull();
        expect(m.debug!.status, 'Debug draws no status line').toBe(0);
        expect(m.debug!.skeleton, 'and no status skeleton').toBe(0);
        expect(m.debug!.purposeShown, 'its purpose line is drawn').toBe(true);
        expectDoors(m);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 120_000);
  }
});

describe('Settings › Debug: the Reader lab and Measure highlighting doors after its cards, in both skins', () => {
  for (const view of VIEWS) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
      try {
        await page.goto(server!.origin + '/settings/debug');
        const doors = page.locator('[data-debug-doors]');
        await expect.poll(() => doors.locator('a[data-diagnostic]').count(), { timeout: 20_000 }).toBe(DEBUG_DOORS.length);
        const m = await measure(doors);
        console.log(`T9-FIGURES settings-diagnostics debug ${named(view)} ${JSON.stringify(m.doors.map((d) => ({ id: d.id, h: d.box.height, icons: d.icons })))}`);
        expect(m.order, 'the two doors, in the note\'s order').toEqual(DEBUG_DOORS.map((d) => `diagnostic:${d}`));
        const lastCard = await page.getByRole('heading', { level: 3 }).last().evaluate((h) => h.getBoundingClientRect().top);
        expect(m.index.top, 'the doors come after the last card').toBeGreaterThan(lastCard);
        expectDoors(m);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 120_000);
  }
});
