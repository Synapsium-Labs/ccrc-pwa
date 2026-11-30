// Refined's app bar at a desk (W2 Task S4b, D-5471), in a real Chrome over the production build.
//
// The bar is at its tightest just above the phone break: six lanes with short names, the Inbox and Runs tabs each
// carrying a two-digit badge (the plan's Step 0 fixture), and the Waiting on you tab carrying its widest badge, "99+"
// (desktop-polish PL5a, review 1374 F1: the fit measured without that badge held at 900px until a count drew it, and
// the count is nonzero whenever anything waits on the operator). The bar's line holds no gauges; the lanes row under it, in
// the same header (T2c, D-6329), holds every lane's card (lanes-row.browser.test.ts holds the row at length, with
// seventeen lanes). This file holds the bar itself with its row: at 900, 930, 960, 1000 and 1280 in both palettes, the bar's
// line is whole and holds no card, the row sits under it, every card is whole inside the row with its readings whole
// inside it, and the page does not scroll sideways. Under a coarse pointer every door and every tab in the bar is at least 44 x 44,
// the check counts what it measured (five tabs below 1200 and six from 1200, four doors: the desk has no fleet tab since
// desktop-polish PL10, D-7952, and Flows, a desk place, flows design 2026-11-19 §9, is a tab of this bar from 1200 only, D-9209),
// and every tab carries the tap floor as its minimum width.
// 1000 is the first width with the full padding and gap (carry C, D-7951; review 1379 F1, F5 and F6).
// The coarse pointer is a touch screen: headless Chrome ignores the DevTools protocol's pointer media feature
// (measured), so `openApp` takes `touch`. The strip folds by default (S5b, D-6530) and six lanes fold at every desk width, so
// the case seeds the stored choice expanded and keeps counting all six; the fold itself is lanes-row.browser.test.ts's.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/refined-bar.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, seedStripExpanded, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

// Each width with a mouse and with a touch screen (a coarse pointer at a desk width: a tablet in landscape, a touch
// laptop): the layout half runs under both, the doors' size under the touch screen.
const VIEWS: AppView[] = [false, true].flatMap((touch) => [PHOSPHOR, 'light'].flatMap((theme) =>
  [900, 930, 960, 1000, 1280].map((width) => ({ skin: REFINED, theme, width, touch }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px, ${v.touch === true ? 'touch' : 'mouse'}`;

const nowSec = Math.floor(Date.now() / 1000);
// A hundred open items: with the twelve sessions that ask the operator the Waiting tab counts 112 and prints "99+", the
// widest badge it can draw (`badgePrint` caps at 99).
const item = (id: number): object => ({
  id, program: 'p', runId: null, kind: 'do', title: `Item ${id} title`, why: 'Why.', how: ['Do it.'], options: null,
  neededBy: 'later', soonLabel: null, state: 'open', stale: false, raisedAt: nowSec * 1000 - 60_000, tickedAt: null, closedAt: null,
  answer: null, note: null, secretSlot: null, secretSet: null, history: [{ at: nowSec * 1000 - 60_000, act: 'raise', note: null }],
});
const WAITING = { items: Array.from({ length: 100 }, (_, i) => item(i + 1)), cleared: [], goals: [] };
const NAMES = ['alpha', 'beta', 'gamma', 'delta', 'eps', 'zeta'];
const FIXTURE: AppFixture = {
  api: {
    '/api/waiting': { ok: true, waiting: WAITING },
    '/api/feed': {
      events: Array.from({ length: 12 }, (_, i) => ({
        seq: i + 1, at: Date.now() - i * 1000, kind: 'mail', sessionId: 's', title: 't', body: 'b', runId: null,
      })),
    },
    '/api/accounts': {
      accounts: NAMES.map((_, i) => ({
        wrapper: `w${i}`, five: [100, 88, 76, 40, 30, 20][i], seven: 50, ts: nowSec - 60, fiveResetAt: null, sevenResetAt: null,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      })),
      projected: null,
      roster: NAMES.map((label, i) => ({ id: `w${i}`, label, hue: 'cyan', homeAble: true, hidden: false })),
    },
  },
  fleetFrames: [
    { type: 'waiting', waiting: WAITING },
    // Two-digit badges: twelve sessions wait on the operator, and twelve runs whose coordinator is one of them (T2d, D-6330; D-8049: a session binds one run, so many runs share a coordinator, not a worker).
    { type: 'fleet', sessions: Array.from({ length: 12 }, (_, i) => fleetSession({ id: `s${i}`, project: `proj-${i % 3}`, bucket: 'attention' })) },
    {
      type: 'runs',
      runs: Array.from({ length: 12 }, (_, i) => ({
        id: i + 1, program: 'p', programTitle: 'P', wave: 1, waveOf: 1, project: 'x', homeProject: null, state: 'working', closedAt: null,
        sessionId: 's0', claimedBy: 's0',
      })),
    },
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

describe("Refined's app bar shows nothing cut, and every door is a finger's square under a coarse pointer", () => {
  for (const view of VIEWS) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
      try {
        // Six lanes fold at every desk width here (a folded line holds fewer than six cards), and this case checks all six
        // cards' fit, so the stored choice is expanded; lanes-row.browser.test.ts holds the fold.
        await seedStripExpanded(ctx);
        await page.goto(server!.origin + '/fleet');
        // The lanes and the three badges have landed once the lanes row's cards and the three counted tabs are in place (found by
        // its command, the Waiting tab's word is the same in any bar's state).
        await page.waitForFunction(() => document.querySelectorAll('header.shell-accounts .account-gauge').length === 6
          && document.querySelector('.ref-bar [aria-label="Inbox, 12 waiting for you"]') !== null
          && document.querySelector('.ref-bar [aria-label="Runs, 12 needs you"]') !== null
          && document.querySelector('.ref-bar [data-command="go-waiting"]')?.textContent?.endsWith('99+') === true, undefined, { timeout: 20_000 });
        const faults = await page.evaluate(() => {
          const out: string[] = [];
          // The bar's line holds no card; the lanes row (T2c, D-6329) sits under it, in the header, one card per lane, each
          // whole inside the row.
          const line = document.querySelector<HTMLElement>('header.shell-accounts .ref-bar')!;
          const lineBox = line.getBoundingClientRect();
          if (line.querySelector('.account-gauge, .accounts-strip') !== null) out.push("the bar's line holds lane cards");
          const row = document.querySelector<HTMLElement>('header.shell-accounts .accounts-strip')!;
          const r = row.getBoundingClientRect();
          if (r.top < lineBox.bottom - 0.5) out.push(`the row (top ${r.top}) is not under the bar's line (bottom ${lineBox.bottom})`);
          const cardCount = row.querySelectorAll('.account-gauge').length;
          if (cardCount !== 6) out.push(`${cardCount} cards, not 6`);
          const fresh = line.querySelector<HTMLElement>('.ref-bar-new')!.getBoundingClientRect();
          if (fresh.right > lineBox.right + 0.5 || fresh.right > window.innerWidth + 0.5) out.push('New session is cut');
          for (const g of row.querySelectorAll<HTMLElement>('.account-gauge')) {
            const gr = g.getBoundingClientRect();
            const name = g.querySelector<HTMLElement>('.account-gauge-label')!.textContent;
            if (gr.left < r.left - 0.5 || gr.right > r.right + 0.5) out.push(`${name} sticks out of the row (${gr.left}..${gr.right} in ${r.left}..${r.right})`);
            for (const pct of g.querySelectorAll<HTMLElement>('.acct-pct')) {
              if (pct.getBoundingClientRect().right > gr.right + 0.5 || pct.scrollWidth > pct.clientWidth + 0.5) out.push(`${name}'s ${pct.textContent} is cut`);
            }
          }
          if (document.documentElement.scrollWidth > window.innerWidth + 0.5) out.push('the page scrolls sideways');
          return out;
        });
        expect(faults).toEqual([]);

        if (view.touch !== true) { expect(errors).toEqual([]); return; }
        // Five tabs below 1200 and six from 1200: Flows is a desk place (flows design 2026-11-19 §9) that Refined's bar draws only
        // from 1200 (D-9209); the desk has no fleet tab (PL10).
        const wantTabs = view.width >= 1200 ? 6 : 5;
        const small = await page.evaluate((want) => {
          if (!matchMedia('(pointer: coarse)').matches) return ['the coarse pointer was not emulated'];
          const doors = [...document.querySelectorAll<HTMLElement>('.ref-bar-doors button')];
          const tabs = [...document.querySelectorAll<HTMLElement>('.ref-tabs > *')];
          // The selection's size first (review 1379 F1): a renamed class would otherwise measure nothing and pass.
          const out: string[] = [];
          if (tabs.length !== want) out.push(`${tabs.length} tabs measured, not ${want} (no fleet tab at a desk, PL10; Flows from 1200, D-9209)`);
          if (doors.length !== 4) out.push(`${doors.length} doors measured, not 4 (the bell, search, settings, new session)`);
          // The floor is the tab's own (review 1379 F5): its words and padding clear 44px today, the minimum width keeps it so.
          for (const t of tabs) {
            // `auto` parses to NaN, which no `<` comparison catches: the floor is asserted present, not "not below".
            if (!(parseFloat(getComputedStyle(t).minWidth) >= 44)) out.push(`${t.textContent?.trim() ?? '?'} has no tap floor (min-width ${getComputedStyle(t).minWidth})`);
          }
          return [...out, ...[...doors, ...tabs]
            .map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '?', r: b.getBoundingClientRect() }))
            .filter(({ r }) => r.width < 43.5 || r.height < 43.5)
            .map(({ name, r }) => `${name} is ${Math.round(r.width)} x ${Math.round(r.height)}`)];
        }, wantTabs);
        expect(small).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

// Overlord W1 home, Task 3 (ruled F5, plan question 14): with the Overlord designated, Refined's tabs gain the Overlord's and
// the Fleet's, nothing in the bar is cut, the page does not scroll sideways, and `/fleet` marks the Fleet tab alone.
const FIXTURE_OVERLORD: AppFixture = {
  ...FIXTURE,
  api: {
    ...FIXTURE.api,
    '/health': { ok: true, build: null, caps: ['overlord-v1'] },
    '/api/overlord/designation': {
      ok: true,
      designation: {
        bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
        accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
      },
    },
    '/api/overlord/ladder': {
      ok: true, operatorRung: 'chat', operatorRungSource: 'set', effectiveRung: 'chat', binding: [], latches: [], conditions: [],
      readBy: [], lastChange: null, rungs: [],
    },
  },
};

// The plan's matrix asks a light and a dark palette (review 3319 A6): Daylight at every width, Phosphor (the dark) on both sides
// of the roomy line and at 1280.
const OVERLORD_VIEWS = [
  ...[900, 1000, 1100, 1199, 1200, 1280, 1920].map((width) => ['light', width] as const),
  [PHOSPHOR, 1100], [PHOSPHOR, 1280],
] as const;
describe("Refined's app bar with the Overlord's and the Fleet's tabs", () => {
  for (const [theme, width] of OVERLORD_VIEWS) {
    it(`${theme}, ${width}px: the tabs, nothing cut, no sideways scroll, and /fleet marks the Fleet tab alone`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme, width }, FIXTURE_OVERLORD);
      try {
        await seedStripExpanded(ctx);
        await page.goto(server!.origin + '/fleet');
        await page.waitForSelector('.ref-tabs [data-command="go-fleet"]', { timeout: 20_000 });
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const line = document.querySelector<HTMLElement>('header.shell-accounts .ref-bar')!.getBoundingClientRect();
          const tabs = [...document.querySelectorAll<HTMLElement>('.ref-tabs > [data-command]')];
          const cut = [...tabs, document.querySelector<HTMLElement>('.ref-bar-new')!].filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width === 0 || r.right > line.right + 0.5 || r.right > window.innerWidth + 0.5;
          }).map((el) => el.getAttribute('data-command'));
          return {
            tabs: tabs.map((t) => t.getAttribute('data-command')),
            current: [...document.querySelectorAll('header.shell-accounts [aria-current="page"]')].map((c) => c.getAttribute('data-command')),
            cut, sideways: document.documentElement.scrollWidth - window.innerWidth,
            newName: document.querySelector('.ref-bar-new')!.getAttribute('aria-label') ?? document.querySelector('.ref-bar-new')!.textContent,
            newText: document.querySelector('.ref-bar-new')!.textContent,
            waiting: document.querySelector('.ref-tabs [data-command="go-waiting"]')!.textContent,
          };
        });
        // Under 1200 the bar leaves Flows off, as it does with no Overlord's door (`refinedDeskPlaces`, D-9209): eight tabs cut New
        // session at 900 to 1000.
        expect(m.tabs).toEqual(width < 1200
          ? ['go-overlord', 'go-fleet', 'go-waiting', 'go-inbox', 'go-runs', 'go-accounts', 'go-docs']
          : ['go-overlord', 'go-fleet', 'go-waiting', 'go-inbox', 'go-runs', 'go-flows', 'go-accounts', 'go-docs']);
        expect(m.current, '/fleet marks exactly one tab').toEqual(['go-fleet']);
        expect(m.cut, 'nothing in the bar is cut').toEqual([]);
        expect(m.sideways, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
        // Under 1200 the crowded bar sheds words (`REF_ROOMY_QUERY`): New session is its "+", named, and Waiting its short word.
        // The pins tell the two apart (review 3319 A7): "Waiting on you 99+" also starts with "Waiting ".
        const crowded = width < 1200;
        expect(m.newName).toMatch(/New session/);
        expect(m.newText, 'the "+" alone when crowded, the words when roomy').toBe(crowded ? '+' : '+New session');
        expect(m.waiting!, 'the short word when crowded, the full title when roomy').toMatch(crowded ? /^Waiting (?!on you)/ : /^Waiting on you /);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});
