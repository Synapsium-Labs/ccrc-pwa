// Session helpers H2 (D-8872; spec 2026-11-19-session-helpers-design §4 and §10): the Helpers section's place, in a real
// Chrome over the production build.
//
// What jsdom cannot hold (session overview card, wave B: the card in the session pane holds the section at every desk
// width, in both skins, where the inspector rail held it at 1600 and up in Refined):
//   - "1600: in the card's column, not the chat; folded, nowhere; open again, the card": a 1600 window's session pane is a
//     column's, so the card is open beside the chat and holds the section; folding it for the visit draws it nowhere (the
//     strips do not come back at a desk);
//   - "1280: in the floating card, opened by the button": a 1280 window's pane floats the card, closed, and the chat draws
//     no strip; the Overview button opens the card over the chat's edge with the section in it;
//   - "899: in the strips under the transcript, above the composer": below the desk the strip stays in the chat, at the
//     strip's wide form (line 1 carries the elapsed time from a line of 480);
//   - "360: collapsed it is the head and two lines; open it is at most half the viewport and one scroll body": §10's
//     phone layout, with the head at least 44 px and no sideways page scroll;
//   - review 3072 F6 and F7: at 360 a row's elapsed time is in line 2 and line 1 draws none, at 899 it is on line 1 and
//     line 2 draws none; at either width no fact splits across two lines, and a state with its times wider than the line
//     breaks only between its words, never inside one (review 3099 F2 and F3, session helpers H3);
//   - review 3123 F13 (session helpers HF2, D-8877): in the 1600 px card (320 wide, as the rail was), with a state group wider than its line, the group
//     takes two lines and breaks only between its words, and no fact or word splits. (A separator of line 2 can start a line
//     there: Chrome breaks after any inline block, whatever follows it, which a no-break space cannot close; measured, and
//     recorded by the plan's slug, review 3123 F4.)
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// --maxWorkers=2 browser/helpers-rail.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';
import type { AgentHelperView, WorkflowView } from '../../shared/workflows';

const NOW = 1_792_362_479;
const ID = 'lane-a-project-a-quiet-basin';
const SESSION = fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin',
  workspace: 'quiet-basin', name: 'quiet-basin', status: 'busy', bucket: 'working', model: 'model-x', effort: 'high',
});
const EVENTS = longTranscript(40);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;
const ms = NOW * 1000;
const agent = (id: string, o: Partial<AgentHelperView> = {}): AgentHelperView => ({
  id, description: `Measure the ${id} sources`, agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
  startedAt: ms - 725_000, endedAt: null, lastActivityAt: ms - 20_000, tokens: 41_000, summary: null, hasReport: false, ...o,
});
const workflow: WorkflowView = {
  id: 'wf_00000000-aaa', name: 'review-panel', state: 'running', done: 7, failed: 0, total: 12, phase: 'Verify', phases: ['Build', 'Verify'],
  startedAt: ms - 362_000, endedAt: null, tokens: 2_500_000, tokensUnmeasured: 0, agents: [], agentsOmitted: 0, lastActivityAt: ms - 4_000,
};
const AGENTS: AgentHelperView[] = [
  agent('server'), agent('transcript', { startedAt: ms - 708_000 }), agent('hook'), agent('fleet'),
  agent('panel', { state: 'done', endedAt: ms - 148_000, startedAt: ms - 400_000, summary: 'header facts only', hasReport: true }),
];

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
  socketFrames: {
    [`/ws/session/${ID}`]: [backlogFrame(EVENTS), { type: 'workflows', workflows: [workflow], agents: AGENTS }],
  },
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

const view = (width: number): AppView => ({ skin: REFINED, theme: PHOSPHOR, width });

async function openSession(v: AppView, fixture: AppFixture = FIXTURE) {
  const opened = await openApp(browser!, v, fixture);
  await opened.page.goto(`${server!.origin}/s/${ID}`);
  await opened.page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  // The section is drawn once the helpers frame lands, in the chat's strips or the open card (where it starts folded since
  // wave 221, its heading alone); a closed float draws it nowhere, so there the pane's placement is what is waited for.
  await opened.page.waitForFunction(() => document.querySelector('.helpers-strip, #overview [data-section="helpers"]') !== null
    || document.querySelector('.session-pane[data-overview="float"]') !== null, null, { timeout: 20_000 });
  await opened.page.waitForTimeout(400);
  return opened;
}

/** The card's Helpers section (session overview card, wave B). */
const CARD_HELPERS = '#overview [data-section="helpers"]';

/** Where each running row draws its elapsed time, and every fact, or word of a state group, that the width split across two
 *  lines. A state group itself may take two lines, between its words (review 3099 F2: the coordinator's ruling). */
const lines = (page: Page): Promise<{ line1: boolean[]; line2: boolean[]; split: string[] }> => page.evaluate(() => {
  const shown = (e: Element | null): boolean => e !== null && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('.chat-strips .helpers-strip .helpers-main [data-helper-row]')];
  // A group is an inline block: it spans two lines when its box is taller than one line of its own text.
  const split = [...document.querySelectorAll('.chat-strips .helpers-strip .helper-fact:not(.helper-state), .chat-strips .helpers-strip .helper-state .helper-word')]
    .filter((g) => shown(g) && g.getBoundingClientRect().height > 1.5 * parseFloat(getComputedStyle(g).lineHeight)).map((g) => g.textContent ?? '');
  return {
    line1: rows.map((r) => shown(r.querySelector(':scope > .helper-elapsed'))),
    line2: rows.map((r) => shown(r.querySelector('.helper-elapsed-inline'))),
    split,
  };
});

interface Place { card: boolean; column: boolean; aboveComposer: boolean; sideScroll: number }
const place = (page: Page): Promise<Place> => page.evaluate((cardHelpers) => {
  const composer = document.querySelector('.composer')!.getBoundingClientRect();
  const strip = document.querySelector('.chat-strips .helpers-strip');
  return {
    card: document.querySelector(cardHelpers) !== null,
    column: strip !== null,
    aboveComposer: strip !== null && strip.getBoundingClientRect().bottom <= composer.top + 1,
    sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}, CARD_HELPERS);

describe('the Helpers section\'s place, by width', () => {
  it("1600: in the card's column, not the chat; folded, nowhere; open again, the card", async () => {
    const { ctx, page, errors } = await openSession(view(1600));
    try {
      expect(await page.locator('.session-pane').getAttribute('data-overview')).toBe('column');
      expect(await place(page)).toEqual({ card: true, column: false, aboveComposer: false, sideScroll: 0 });
      // Review 3072 F7 asked that no line 2 run past its row in the 320 card. Since wave 221 (spec §2.7, the coordinator's
      // ruling on the card's helper rows) the card draws no line 2 for the eye at all: the section opens from its heading,
      // and each row is one line, its line 2 visually hidden but read, its whole text in its title.
      await page.locator(`${CARD_HELPERS} .insp-fold`).click();
      await page.waitForFunction((sel) => document.querySelector(`${sel} [data-helper-row]`) !== null, CARD_HELPERS);
      const rows = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} [data-helper-row]`)].map((r) => {
        const what = r.querySelector('.helper-what')!;
        return {
          hidden: r.querySelector('.helper-line2')?.classList.contains('sr-only') === true,
          titled: (r.getAttribute('title') ?? '').length > 0,
          oneLine: what.getBoundingClientRect().height <= 1.5 * parseFloat(getComputedStyle(what).lineHeight),
        };
      }), CARD_HELPERS);
      expect(rows.length, 'running rows drawn').toBeGreaterThan(0);
      for (const r of rows) expect(r).toEqual({ hidden: true, titled: true, oneLine: true });
      await page.locator('.chat-head [data-command="toggle-overview"]').click();
      await page.waitForFunction(() => document.querySelector('#overview[data-open="false"]') !== null);
      await page.waitForTimeout(300);
      expect(await place(page), 'folded: nowhere, and no strip comes back').toEqual({ card: false, column: false, aboveComposer: false, sideScroll: 0 });
      await page.keyboard.press('i');
      await page.waitForFunction(() => document.querySelector('#overview[data-open="true"]') !== null);
      await page.waitForTimeout(300);
      expect(await place(page), 'open again: the card').toEqual({ card: true, column: false, aboveComposer: false, sideScroll: 0 });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('1280: in the floating card, opened by the Overview button; the chat draws no strip', async () => {
    const { ctx, page, errors } = await openSession(view(1280));
    try {
      expect(await page.locator('.session-pane').getAttribute('data-overview')).toBe('float');
      expect(await place(page), 'closed on arrival').toEqual({ card: false, column: false, aboveComposer: false, sideScroll: 0 });
      await page.locator('.chat-head [data-command="toggle-overview"]').click();
      await page.waitForFunction((sel) => document.querySelector(sel) !== null, CARD_HELPERS, { timeout: 20_000 });
      expect(await place(page), 'open: the card').toEqual({ card: true, column: false, aboveComposer: false, sideScroll: 0 });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('899: in the strips under the transcript, above the composer', async () => {
    const { ctx, page, errors } = await openSession(view(899));
    try {
      expect(await place(page)).toEqual({ card: false, column: true, aboveComposer: true, sideScroll: 0 });
      await page.locator('.chat-strips .helpers-strip button[aria-expanded]').first().click();
      await page.waitForTimeout(200);
      const l = await lines(page);
      expect(l.line1.length, 'running rows drawn').toBeGreaterThan(0);
      expect(l.line1.every(Boolean), 'at the desk elapsed is on line 1').toBe(true);
      expect(l.line2.some(Boolean), 'and line 2 draws none').toBe(false);
      expect(l.split, 'no fact splits across lines').toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('360: collapsed, the head and line 1 of the first two running rows; open, one scroll body at most half the viewport', async () => {
    const { ctx, page, errors } = await openSession(view(360));
    try {
      expect(await place(page)).toEqual({ card: false, column: true, aboveComposer: true, sideScroll: 0 });
      const collapsed = await page.evaluate(() => {
        const s = document.querySelector('.chat-strips .helpers-strip')!;
        const head = s.querySelector('button[aria-expanded]')!.getBoundingClientRect();
        const box = s.getBoundingClientRect();
        const glance = [...s.querySelectorAll('[data-helper-glance]')].map((g) => {
          const state = g.querySelector('.helper-glance-state')!.getBoundingClientRect();
          const glyph = g.querySelector('.helper-glyph')!.getBoundingClientRect();
          const what = g.querySelector('.helper-glance-what')!.getBoundingClientRect();
          return {
            right: state.right <= box.right + 1,
            // the glyph leads the line, the description takes the room between it and the state word, on one line
            order: glyph.right <= what.left + 1 && what.right <= state.left + 1,
            roomy: what.width >= box.width / 2,
            oneLine: Math.abs(glyph.top - state.top) < 8 && Math.abs(what.top - state.top) < 8,
          };
        });
        return { head: head.height, glance };
      });
      expect(collapsed.head, 'the head is the tap floor at least').toBeGreaterThanOrEqual(44);
      expect(collapsed.glance).toHaveLength(2);
      for (const g of collapsed.glance) {
        expect(g.right, 'the state word stays visible').toBe(true);
        expect(g.order, 'glyph, then line 1, then the state word').toBe(true);
        expect(g.roomy, 'line 1 has the room left by the glyph and the state word').toBe(true);
        expect(g.oneLine, 'one line').toBe(true);
      }
      await page.locator('.chat-strips .helpers-strip button[aria-expanded]').first().click();
      await page.waitForTimeout(200);
      const opened = await page.evaluate(() => {
        const s = document.querySelector('.chat-strips .helpers-strip')!;
        const rows = s.querySelector('.helpers-rows') as HTMLElement;
        return { height: s.getBoundingClientRect().height, vh: window.innerHeight, scrolls: getComputedStyle(rows).overflowY, rows: s.querySelectorAll('[data-helper-row]').length };
      });
      expect(opened.height).toBeLessThanOrEqual(opened.vh / 2 + 1);
      expect(opened.scrolls).toBe('auto');
      expect(opened.rows).toBeGreaterThanOrEqual(5);
      const l = await lines(page);
      expect(l.line1.length, 'running rows drawn').toBeGreaterThan(0);
      expect(l.line1.some(Boolean), 'on a phone line 1 draws no elapsed').toBe(false);
      expect(l.line2.every(Boolean), 'and line 2 draws it (§10)').toBe(true);
      expect(l.split, 'no fact splits across lines').toEqual([]);
      expect((await place(page)).sideScroll).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

/** A workflow whose state group (running, its phase, its agents, its failures and its times) is wider than the card's line, so
 *  the case below measures what H3's helpers-rail never reached: the 320 column (the rail's, now the card's), and a group
 *  that breaks (review 3123 F13). */
const WIDE_FIXTURE: AppFixture = {
  ...FIXTURE,
  socketFrames: {
    [`/ws/session/${ID}`]: [backlogFrame(EVENTS), { type: 'workflows', agents: AGENTS, workflows: [workflow, {
      ...workflow, id: 'wf_00000000-bbb', name: 'reader-sweep', failed: 2, phase: 'Verify readers', lastActivityAt: ms - 9_000,
    }] }],
  },
};

/** In `root`'s Helpers section: every fact, or word of a state group, that its width split across two lines, and every state
 *  group that took two lines. */
const railLines = (page: Page, root: string): Promise<{ split: string[]; twoLine: string[] }> => page.evaluate((root) => {
  const scope = document.querySelector(root);
  if (scope === null) return { split: ['no section'], twoLine: [] };
  const shown = (e: Element): boolean => getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const tall = (e: Element): boolean => e.getBoundingClientRect().height > 1.5 * parseFloat(getComputedStyle(e).lineHeight);
  const split = [...scope.querySelectorAll('.helper-fact:not(.helper-state), .helper-state .helper-word')]
    .filter((g) => shown(g) && tall(g)).map((g) => g.textContent ?? '');
  const twoLine = [...scope.querySelectorAll('.helper-state')].filter((g) => shown(g) && tall(g)).map((g) => g.textContent ?? '');
  return { split, twoLine };
}, root);

// Review 3123 F13 measured a state group wider than the 320 card's line breaking between its words. Since wave 221 (spec
// §2.7, the coordinator's ruling on the card's helper rows) the card's row is one line and its line 2 is visually hidden,
// so the wide group is read, not drawn: this case now holds that, and that no fact or word the eye sees splits.
describe('the 1600 px card\'s rows (review 3123 F13, session helpers HF2; one line since wave 221)', () => {
  it('the wide row is one line, its state group read but not drawn and in its title; no drawn fact or word splits', async () => {
    const { ctx, page, errors } = await openSession(view(1600), WIDE_FIXTURE);
    try {
      expect(await place(page)).toEqual({ card: true, column: false, aboveComposer: false, sideScroll: 0 });
      // Helpers starts folded (wave 221), and the card shows its first OVERVIEW_ROWS rows; this fixture's six running rows
      // put the wide one past them, so the section is opened from its heading and See all is pressed.
      await page.locator(`${CARD_HELPERS} .insp-fold`).click();
      await page.locator(`${CARD_HELPERS} .insp-more`).click();
      await page.waitForFunction(() => document.querySelector('#overview [data-helper-row="wf_00000000-bbb"]') !== null, null, { timeout: 20_000 });
      const wide = await page.evaluate(() => {
        const r = document.querySelector('#overview [data-helper-row="wf_00000000-bbb"]')!;
        const what = r.querySelector('.helper-what')!;
        return {
          read: r.querySelector('.helper-line2.sr-only')?.textContent?.includes('Verify readers') === true,
          titled: (r.getAttribute('title') ?? '').includes('Verify readers'),
          oneLine: what.getBoundingClientRect().height <= 1.5 * parseFloat(getComputedStyle(what).lineHeight),
        };
      });
      expect(wide).toEqual({ read: true, titled: true, oneLine: true });
      const r = await railLines(page, `${CARD_HELPERS} .helpers-rows`);
      // The hidden line 2 is clipped to one pixel and does not wrap (the pwa's sr-only), so a drawn split would be the eye's.
      expect(r.split, 'no fact or word splits across lines').toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
