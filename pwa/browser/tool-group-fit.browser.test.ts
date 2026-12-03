// Refined's grouped tool rows hold the reading column when opened (D-5475, W2 Task S13b), in a real Chrome over the
// production build.
//
// An opened group shows today's tool cards in `.ref-tool-group-body`, a one-column grid. Its implicit `auto` track
// sized itself to a card's one-line header, so a long Bash command pushed every card in the group past the column and
// gave `.chat-scroller` hundreds of pixels of sideways scroll (926px at 360). jsdom computes no layout, so this file
// holds what Chrome computes: a transcript whose runs include a long command, at 360, 390, 1280 and 1920 in both skins
// and both palettes. Since desktop polish wave 228 no run group stands inside a stretch (one row per call, in both
// skins), so the same fit is measured on the stretch: every tool-activity row opened, then every card's own row — no
// card and no well passes its stretch's right edge (the stretch of one call draws its wells in place, the long command
// among them), the scroller and the page have no sideways scroll, and no page error is thrown.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/tool-group-fit.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [PHOSPHOR, 'light'].flatMap((theme) =>
  [360, 390, 1280, 1920].map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

// ---- the fixture: one session, neutral names ----------------------------------------------------------------------
const NOW = 1_792_362_479;
const SESSION = {
  id: 'project-a-one', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'working',
  unmeasured: [], started: true, child: { kind: 'none' },
};
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: NOW, fiveResetAt: NOW + 7_800, sevenResetAt: NOW + 259_800,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [SESSION] }],
};

const TS = new Date((NOW - 600) * 1000).toISOString();
/** A command wider than any column: a card's header is one line, so this is the input that sized the grid track. */
const LONG_COMMAND = `cd /w/project-a && ${'npm run check-everything-in-the-workspace '.repeat(4)}--reporter=verbose`;
const EVENTS: object[] = [];
let k = 0;
const call = (name: string, input: object): void => {
  k += 1;
  EVENTS.push({ kind: 'tool_use', uuid: `u${k}`, ts: TS, toolId: `t${k}`, name, input: JSON.stringify(input) });
  EVENTS.push({ kind: 'tool_result', ts: TS, toolId: `t${k}`, text: 'ok', isError: false });
};
EVENTS.push({ kind: 'user', uuid: 'q1', ts: TS, text: 'Run the checks.' });
EVENTS.push({ kind: 'assistant', uuid: 'a1', ts: TS, text: 'Reading first, then running them.' });
call('Read', { file_path: '/w/project-a/src/a.ts' });
call('Bash', { command: LONG_COMMAND });
call('Edit', { file_path: '/w/project-a/src/a.ts', old_string: 'a', new_string: 'b' });
EVENTS.push({ kind: 'assistant', uuid: 'a2', ts: TS, text: 'Once more.' });
call('Bash', { command: LONG_COMMAND });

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

describe('an opened tool stretch holds the reading column (D-5475; one row per call since wave 228)', () => {
  for (const view of VIEWS) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
      try {
        await ctx.routeWebSocket(/\/ws\/session\//, (ws) => {
          ws.send(JSON.stringify({
            type: 'backlog', uuid: 'u-1', events: EVENTS, offset: 1, file: '/w/t.jsonl', missing: false,
            searchComplete: true, fileMeasured: true,
          }));
        });
        await page.goto(`${server!.origin}/s/${SESSION.id}`);
        await page.waitForSelector('.chat-item', { timeout: 20_000 });
        // Since desktop polish wave 168 the runs sit inside each stretch's collapsed tool-activity row: open those first.
        const stretches = page.locator('.tool-activity-row');
        for (let i = 0; i < await stretches.count(); i += 1) {
          const row = stretches.nth(i);
          await row.scrollIntoViewIfNeeded();
          if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
        }
        // Since desktop polish wave 228 an opened stretch is one row per call in both skins: no run group inside it.
        expect(await page.locator('.ref-tool-group-row').count(), 'a run group inside a stretch').toBe(0);
        // Open every card's own row, so the long command's input well is drawn too.
        const cards = page.locator('.tool-activity-body .tool-row');
        for (let i = 0; i < await cards.count(); i += 1) {
          const row = cards.nth(i);
          await row.scrollIntoViewIfNeeded();
          if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
        }
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>('.chat-scroller');
          const over = [...document.querySelectorAll<HTMLElement>('.tool-activity')].flatMap((g) => {
            const right = g.getBoundingClientRect().right;
            return [...g.querySelectorAll<HTMLElement>('.tool-activity-body > *, .tool-activity-body .well')]
              .map((c) => Math.round(c.getBoundingClientRect().right - right))
              .filter((d) => d > 1);
          });
          return {
            cards: document.querySelectorAll('.tool-activity-body .toolcard').length,
            // The stretch of one call: its input well, in place, holding the long command.
            oneCallWells: document.querySelectorAll('.tool-activity-call .well').length,
            over,
            scrollerSide: scroller ? scroller.scrollWidth - scroller.clientWidth : -1,
            pageSide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        // The three calls of the first stretch, and the second stretch's one call drawn in place.
        expect(m.cards, 'the opened stretches show their calls').toBe(4);
        expect(m.oneCallWells, 'the stretch of one call shows its wells').toBe(2);
        expect(m.over, 'no card or well passes its stretch').toEqual([]);
        expect(m.scrollerSide, 'the transcript has no sideways scroll').toBe(0);
        expect(m.pageSide, 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
