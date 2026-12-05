// The programme page's Runs section and its head's Resume at every width (the runs rebuild, Task 19, D-8075; spec 2026-11-04
// §8.5, §9.5), in a real Chrome over the production build: 360, 390, 1280, 1470 and 1920 wide, both skins, both themes.
// jsdom cannot lay a column out, so what the page FITS is measured here: no sideways page scroll, no row wider than its box,
// Resume and the closed-waves fold at the tap floor. Since desktop polish wave 234 (spec 2026-12-03 §2) the page is a header
// and three tabs, so the columns of o8 are gone: the header's counters, Refresh and the tabs sit at the tap floor, the tabs
// sit under the header, and the Runs section is the Runs & claims tab's panel, opened by its tab. This fixture's plan answers
// no work; `programme-work-page.browser.test.ts` draws the Work map and measures it. Names are neutral.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/programme-page.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { expectStampedTheme } from './stampedTheme';

const NOW = Date.now();
const H = 3_600_000;
const DAY = 24 * H;
const WIDTHS = [360, 390, 1280, 1470, 1920] as const;
const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = ['light', PHOSPHOR] as const;

const run = (id: number, over: Record<string, unknown> = {}): object => ({
  id, program: 'prog-a', programTitle: 'Programme A with a title long enough to wrap on a phone', wave: 2, waveOf: 5,
  project: 'project-a', homeProject: 'project-a', sessionId: `project-a-w${id}`, workspace: `ws-${id}`, branch: `ws/${id}`,
  state: 'working', kind: 'work', reviews: null, claimedBy: 'project-a-coord', resumed: false, clearedAt: null,
  openedAt: NOW - 3 * H, dispatchStartedAt: null, dispatchedAt: NOW - 2 * H, closedAt: null, handoffCommit: null,
  items: { done: 1, total: 4 }, unreadMail: 0,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null, hadChild: false, ...over,
});

const RUNS = [
  // D-8285: each open row carries its worker heartbeat, one quiet past the frame's quiet time and one inside a turn.
  run(1702, { wave: 2, branch: `ws/${'long-branch-name-'.repeat(8)}end`, workerLastSeen: NOW - 3 * H,
    workerLastTurn: { state: 'done', startedAt: NOW - 4 * H, endedAt: NOW - 3 * H } }),
  run(1703, { wave: 2, kind: 'review', reviews: 1702, state: 'working', workerLastSeen: NOW - 40 * 60_000,
    workerLastTurn: { state: 'working', startedAt: NOW - 40 * 60_000, endedAt: null } }),
  run(1701, { wave: 1, state: 'planned', sessionId: null, workspace: null, dispatchedAt: null,
    stuck: { reason: 'overtaken', cause: null, since: NOW - 12 * DAY, closes: { at: NOW + 20 * H, armed: true } } }),
];

const CLOSED = [1690, 1689].map((id, i) => ({
  ...run(id, { wave: 1, state: i === 0 ? 'done' : 'failed', closedAt: NOW - (i + 1) * DAY, closedBy: i === 0 ? 'coordinator' : 'operator',
    closeDetail: i === 0 ? null : 'abandon:overtaken', sessionId: null, workspace: null, branch: null }),
}));

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': { runs: RUNS, nextBefore: null }, '/api/claims': [],
    '/api/programmes': {
      ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 },
      programmes: [{
        slug: 'prog-a', title: 'Programme A with a title long enough to wrap on a phone', currentWave: 2, waveOf: 5, claimedBy: 'project-a-coord',
        coordinatorGone: true, waves: { working: 1, waiting: 0, queued: 1, done: 1, failed: 1 }, lastMoveAt: NOW - 2 * H, ending: null, stuck: 1,
        pendingClose: [{ reason: 'overtaken', count: 1, soonestAt: NOW + 20 * H, armed: true }],
      }],
    },
    '/api/runs/find': { ok: true, exact: null, runs: CLOSED, reviewsOf: [], next: null },
    '/api/programmes/prog-a/goals': { ok: true, goals: { program: 'prog-a', specPath: null, inShort: null, inShortAt: null, modifications: [] } },
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: false, initiatives: [], epics: [], doneWhen: [] } },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] }, { type: 'runs', runs: RUNS, stallQuietMs: 2 * H },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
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

for (const width of WIDTHS) {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      describe(`the programme page, ${skin} ${theme} at ${width}px`, () => {
        it('fits its rows, keeps the header, the tabs, Resume and the fold at the tap floor, and opens Runs by its tab', async () => {
          const { ctx, page, errors } = await openApp(browser!, { skin, theme, width }, FIXTURE);
          try {
            // The page's clock is the fixture's: "last seen 40m ago" is read against NOW, so a run that crosses a minute boundary
            // after the module loaded (the 1920 cases run last) cannot read "41m" (review 4952 F1b).
            await page.clock.setFixedTime(NOW);
            await page.goto(`${server!.origin}/programmes/prog-a`);
            await expectStampedTheme(page, theme);
            await page.getByRole('tab', { name: /^Runs & claims/ }).click();
            // Since wave 235 the Runs section is the tab's table: live rows `li.prc-row`, closed ones in the Finished fold.
            await page.locator('[data-testid="programme-runs"] li.prc-row').first().waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-facts"] .pv-resume').waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-runs"] .prc-fold').waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-runs"] .prc-fold').click();
            await page.locator('[data-testid="programme-runs"] .prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
            const m = await page.evaluate(() => {
              const probe = document.createElement('div');
              probe.style.cssText = 'position:absolute;visibility:hidden;min-height:var(--tap-min);width:1px';
              document.body.appendChild(probe);
              const tap = probe.getBoundingClientRect().height;
              probe.remove();
              const box = (sel: string): DOMRect => document.querySelector(sel)!.getBoundingClientRect();
              const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="programme-runs"] li.prc-row')]
                .map((li) => ({ overflow: li.scrollWidth - li.clientWidth, right: li.getBoundingClientRect().right, left: li.getBoundingClientRect().left }));
              // D-8285: each heartbeat inside its own row's box, its word whole.
              const seen = [...document.querySelectorAll<HTMLElement>('[data-testid="programme-runs"] li.prc-row .prc-seen')].map((el) => {
                const row = el.closest('li.prc-row')!.getBoundingClientRect();
                const r = el.getBoundingClientRect();
                return { text: el.textContent ?? '', quiet: el.dataset['quiet'], inside: r.left >= row.left - 1 && r.right <= row.right + 1 };
              });
              const heights = (sel: string): number[] => [...document.querySelectorAll<HTMLElement>(sel)].map((el) => el.getBoundingClientRect().height);
              const head = box('.ph-head'), tabs = box('[role="tablist"]'), panel = box('[role="tabpanel"]');
              const wide = [...document.querySelectorAll<HTMLElement>('.ph-head, [role="tablist"], [role="tabpanel"]')]
                .map((el) => el.getBoundingClientRect().right).filter((r) => r > innerWidth + 1);
              return {
                tap, vw: innerWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth, rows,
                resume: box('[data-testid="programme-facts"] .pv-resume').height, fold: box('[data-testid="programme-runs"] .prc-fold').height,
                counters: heights('.ph-counter'), tabs: heights('[role="tab"]'), refresh: box('.ph-refresh').height,
                order: { headB: head.bottom, tabsT: tabs.top, tabsB: tabs.bottom, panelT: panel.top }, wide,
                rowCount: rows.length, seen,
              };
            });
            expect(m.page, 'no sideways page scroll').toBeLessThanOrEqual(0);
            expect(m.rowCount, 'three open rows, two closed waves').toBeGreaterThanOrEqual(5);
            for (const r of m.rows) {
              expect(r.overflow, 'a row fits its box').toBeLessThanOrEqual(1);
              expect(r.right, 'a row ends inside the window').toBeLessThanOrEqual(m.vw + 1);
              expect(r.left).toBeGreaterThanOrEqual(-1);
            }
            expect(m.seen.map((x) => x.text).sort(), 'the two heartbeats').toEqual(['last seen 3h ago · quiet', 'last seen 40m ago · in a turn']);
            expect(m.seen.find((x) => x.quiet === 'true')?.text).toBe('last seen 3h ago · quiet');
            for (const x of m.seen) expect(x.inside, `${x.text} inside its row`).toBe(true);
            expect(m.resume, 'Resume at the tap floor').toBeGreaterThanOrEqual(m.tap - 1);
            expect(m.fold, 'the Finished fold at the tap floor').toBeGreaterThanOrEqual(m.tap - 1);
            // The header, then the tabs, then the one panel, each inside the window; every control at the tap floor.
            expect(m.counters, 'the four counters').toHaveLength(4);
            for (const h of [...m.counters, ...m.tabs, m.refresh]) expect(h, 'a header control or tab at the tap floor').toBeGreaterThanOrEqual(m.tap - 1);
            expect(m.tabs, 'three tabs').toHaveLength(3);
            expect(m.order.tabsT, 'the tabs sit under the header').toBeGreaterThanOrEqual(m.order.headB - 1);
            expect(m.order.panelT, 'the panel sits under the tabs').toBeGreaterThanOrEqual(m.order.tabsB - 1);
            expect(m.wide, 'nothing ends past the window').toEqual([]);
            expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
          } finally {
            await ctx.close();
          }
        });
      });
    }
  }
}
