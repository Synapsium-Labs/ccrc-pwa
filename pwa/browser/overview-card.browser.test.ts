// The session overview card at a desk (session overview card, plan wave B, task B5; spec 2026-11-29 §2.2 and §2.5; the
// coordinator's ruling 1: a column from a session PANE of 1040 px), in a real Chrome over the production build.
//
// What jsdom cannot hold, at 900, 1280, 1440 and 1920 px windows, in both skins, dark (Phosphor) and light:
//   - "placed as the decider says for the pane it measures": the pane's laid-out width, read here, gives the card's place
//     through the same decider (`overviewPlacement`), and the page shows that place;
//   - "the column: open, 320 wide, full height beside the chat, header included": the chat and the card share the pane;
//   - "the float: closed on arrival; opened, 320 wide over the chat's right edge, under the header, above the composer,
//     the chat's width unchanged; Escape closes it and focus returns to the Overview button";
//   - "no sideways page scroll".
// And, from the inspector rail's own Chrome file (desktop polish T3e, D-6385), which this one replaces in the card's terms:
//   - "the column open on every session open": folded for one visit, the next session opens it again;
//   - "the left panel's track widened re-places the card live": no reload, the pane is re-measured;
//   - "folding at the newest turn keeps the reader at the newest turn": the chat widens and the reader stays, and stays
//     again when the card is shown again;
//   - "a float taller than the room above the composer stops above it": a card of thirty tasks and twelve mail rows, every
//     fold opened once (the Tasks section's "show N more" and the Mail strip's head; the case asserts all thirty tasks and
//     twelve mail rows are drawn), so the float's height cap is what keeps the composer clear (fix round 1, review 4487 F6;
//     wave C, C0, review 4502 F-A);
//   - "the Overview button's word sits beside its glyph" at a desk (`chat.css`'s `.chat-head .keycap--overview`), and
//     "under touch emulation it is at least 44 px".
//
// With `CCRC_SHOTS=<dir>` the placement cases save one picture per view (`overview-<skin>-<theme>-<width>.png`, the float's
// opened as `-open`), before their assertions.
//
// The merge queue is this file's arbiter (a pull request's fast run does not run the browser leg). Run:
// `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overview-card.browser.test.ts )`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';
import { OVERVIEW_FLOAT_WIDTH, overviewPlacement } from '../src/inspector/overviewPlacement';

const NOW = 1_792_362_479;
const ID = 'lane-a-project-a-quiet-basin';
const OTHER = 'lane-a-project-a-still-cove';
const row = (id: string, workspace: string) => fleetSession({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: `/w/project-a/${workspace}`,
  workspace, name: workspace, status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high',
});
const EVENTS = longTranscript(60);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;
const frames = (id: string): object[] => [
  backlogFrame(EVENTS),
  { type: 'tasks', tasks: [
    { id: '1', subject: 'build the card', description: 'why', activeForm: 'building the card', status: 'in_progress' },
    { id: '2', subject: 'place it at a desk', description: 'where', activeForm: 'placing it', status: 'pending' },
  ] },
  { type: 'mail', mail: [{
    id: 1, deliveryId: 1, at: NOW * 1000 - 30_000, fromId: 'coordinator', toId: id, runId: 3, kind: 'question',
    subject: 'rebase before you start?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
    lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  }] },
];
// A session whose card is taller than the room above the composer (fix round 1, review 4487 F6): thirty tasks and twelve
// mail rows, every fold opened once (Tasks' "show N more" and the Mail strip's head), so "the float never covers the
// composer" reds when the float's height cap goes.
const TALL = 'lane-a-project-a-long-ridge';
const tallFrames = (id: string): object[] => [
  backlogFrame(EVENTS),
  { type: 'tasks', tasks: Array.from({ length: 30 }, (_, i) => ({
    id: String(i + 1), subject: `step ${i + 1} of the long plan`, description: 'why', activeForm: `doing step ${i + 1}`,
    status: i === 0 ? 'in_progress' : 'pending',
  })) },
  { type: 'mail', mail: Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, deliveryId: i + 1, at: NOW * 1000 - 30_000 - i * 60_000, fromId: 'coordinator', toId: id, runId: 3,
    kind: 'question', subject: `question ${i + 1} for the worker`, artifacts: [], state: 'delivered', attempts: 0,
    lastError: null, lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  })) },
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
  fleetFrames: [{ type: 'fleet', sessions: [row(ID, 'quiet-basin'), row(OTHER, 'still-cove'), row(TALL, 'long-ridge')] }],
  socketFrames: {
    [`/ws/session/${ID}`]: frames(ID), [`/ws/session/${OTHER}`]: frames(OTHER), [`/ws/session/${TALL}`]: tallFrames(TALL),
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

const DOOR = '.chat-head [data-command="toggle-overview"]';

async function openSession(v: AppView, id = ID) {
  const opened = await openApp(browser!, v, FIXTURE);
  await opened.page.goto(`${server!.origin}/s/${id}`);
  await opened.page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  await opened.page.waitForSelector(DOOR, { timeout: 20_000 });
  await opened.page.waitForTimeout(600); // the first paint, the frames and the scroll to the newest turn settle
  return opened;
}

interface Box { left: number; right: number; top: number; bottom: number; width: number }
interface Measure {
  paneWidth: number;
  placement: string | null;
  open: string | null;
  pane: Box; chat: Box; head: Box; composer: Box; card: Box | null;
  strips: number;
  sideScroll: number;
}
const measure = (page: Page): Promise<Measure> => page.evaluate(() => {
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
  };
  const pane = document.querySelector('.session-pane')!;
  const card = document.getElementById('overview');
  return {
    paneWidth: pane.clientWidth,
    placement: pane.getAttribute('data-overview'),
    open: card?.getAttribute('data-open') ?? null,
    pane: box(pane),
    chat: box(pane.querySelector(':scope > .chat')!),
    head: box(document.querySelector('.chat-head')!),
    composer: box(document.querySelector('.composer')!),
    card: card === null ? null : box(card),
    strips: document.querySelectorAll('.chat-strips .task-strip, .chat-strips .mail-strip, .chat-strips .helpers-strip').length,
    sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});
const near = (a: number, b: number, what: string): void => {
  expect(Math.abs(a - b), `${what}: ${a} vs ${b}`).toBeLessThanOrEqual(1);
};
const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots === undefined || shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = [PHOSPHOR, 'light'] as const;
const WIDTHS = [900, 1280, 1440, 1920] as const;

describe.each(SKINS)('the card placed at a desk in %s', (skin) => {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      it(`${theme} at ${width}: placed as the decider says for the pane it measures`, async () => {
        const { ctx, page, errors } = await openSession({ skin, theme, width });
        try {
          await shoot(page, `overview-${skin}-${theme}-${width}`);
          const m = await measure(page);
          expect(m.placement, `the pane is ${m.paneWidth} wide`).toBe(overviewPlacement(true, m.paneWidth));
          expect(m.strips, 'the chat draws no strip at a desk').toBe(0);
          expect(m.sideScroll, 'no sideways page scroll').toBe(0);
          if (m.placement === 'column') {
            expect(m.open, 'the column is open on arrival').toBe('true');
            near(m.card!.width, OVERVIEW_FLOAT_WIDTH, 'the card');
            near(m.card!.right, m.pane.right, "the card's right edge is the pane's");
            near(m.chat.right, m.card!.left, 'the chat ends where the card starts');
            near(m.card!.top, m.pane.top, 'full height: from the top, beside the header');
            near(m.card!.bottom, m.pane.bottom, '…to the foot');
          } else {
            expect(m.placement).toBe('float');
            expect(m.card, 'the float is closed on arrival').toBeNull();
            await page.locator(DOOR).click();
            await page.waitForSelector('#overview[data-open="true"]');
            await page.waitForTimeout(200);
            await shoot(page, `overview-${skin}-${theme}-${width}-open`);
            const o = await measure(page);
            near(o.card!.width, OVERVIEW_FLOAT_WIDTH, 'the float');
            expect(o.card!.right, "within the pane's right edge").toBeLessThanOrEqual(o.pane.right + 1);
            expect(o.card!.top, 'under the header').toBeGreaterThanOrEqual(o.head.bottom - 1);
            expect(o.card!.bottom, 'never over the composer').toBeLessThanOrEqual(o.composer.top + 1);
            near(o.chat.width, m.chat.width, 'the chat does not reflow');
            expect(o.sideScroll, 'no sideways page scroll, open').toBe(0);
            // Escape from the page closes it and focus returns to the Overview button.
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.getElementById('overview') === null);
            expect(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), DOOR), 'focus on the Overview button')
              .toBe(true);
          }
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

describe('the column across visits, the pane and the reader (from the rail file, in the card\'s terms)', () => {
  for (const skin of SKINS) {
    it(`${skin}: folded for one visit, the next session opens the column again`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1920 });
      try {
        expect((await measure(page)).open).toBe('true');
        // The button, not `i`: at a desk the composer takes focus when a session opens, and keeps the key as text.
        await page.locator(DOOR).click();
        await page.waitForSelector('#overview[data-open="false"]');
        // An in-app move to the other session, as the router's own navigation makes one: no reload.
        await page.evaluate((id) => { history.pushState(null, '', `/s/${id}`); dispatchEvent(new PopStateEvent('popstate')); }, OTHER);
        await page.waitForFunction((text) => document.querySelector('.chat-head')?.textContent?.includes(text) === true, 'still-cove');
        await page.waitForSelector('#overview[data-open="true"]', { timeout: 20_000 });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  it("the left panel's track widened re-places the card live, with no reload", async () => {
    const { ctx, page, errors } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1440 });
    try {
      const before = await measure(page);
      expect(before.placement, `a 1440 window's pane (${before.paneWidth}) is a column's`).toBe('column');
      await page.addStyleTag({ content: '.app-shell.ref-frame { grid-template-columns: 600px minmax(0, 1fr) !important; }' });
      await page.waitForFunction(() => document.querySelector('.session-pane')?.getAttribute('data-overview') === 'float');
      const after = await measure(page);
      expect(after.placement).toBe(overviewPlacement(true, after.paneWidth));
      expect(after.paneWidth).toBeLessThan(before.paneWidth);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('folding the column at the newest turn keeps the reader at the newest turn', async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1920 });
    try {
      const reading = (): Promise<{ fromEnd: number; lastVisible: boolean; overflow: number; width: number }> => page.evaluate((text) => {
        const sc = document.querySelector<HTMLElement>('.chat-scroller')!;
        const r = sc.getBoundingClientRect();
        const last = [...document.querySelectorAll<HTMLElement>('.chat-item')].reverse().find((el) => (el.textContent ?? '').includes(text));
        const b = last?.getBoundingClientRect();
        return {
          fromEnd: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight),
          overflow: sc.scrollHeight - sc.clientHeight,
          width: r.width,
          lastVisible: b !== undefined && b.bottom <= r.bottom + 1 && b.top >= r.top - 1,
        };
      }, LAST_TEXT);
      const before = await reading();
      expect(before.overflow, 'the transcript overflows the scroller').toBeGreaterThan(200);
      expect(before.fromEnd, 'at the newest turn to begin with').toBeLessThanOrEqual(4);
      await page.locator(DOOR).click();
      await page.waitForSelector('#overview[data-open="false"]');
      await page.waitForTimeout(500);
      const folded = await reading();
      expect(folded.width, 'the chat widened').toBeGreaterThan(before.width);
      expect(folded.fromEnd, 'still at the newest turn').toBeLessThanOrEqual(4);
      expect(folded.lastVisible).toBe(true);
      // Shown again (fix round 1, review 4487 F7, carried from the retired rail file): the chat narrows back and the reader
      // is still at the newest turn.
      await page.locator(DOOR).click();
      await page.waitForSelector('#overview[data-open="true"]');
      await page.waitForTimeout(500);
      const shown = await reading();
      expect(shown.width, 'the chat narrowed again').toBeLessThan(folded.width);
      expect(shown.fromEnd, 'and shown again, still at the newest turn').toBeLessThanOrEqual(4);
      expect(shown.lastVisible, 'the newest turn is on screen, shown again').toBe(true);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Fix round 1, review 4487 F6: the fixture card above is shorter than the room over the composer, so it could not see the
  // float's height cap go. This card is taller than that room, so the cap is what keeps the composer clear.
  for (const skin of SKINS) {
    it(`${skin}: a float taller than the room above the composer stops above it and scrolls itself`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1280 }, TALL);
      try {
        expect((await measure(page)).placement).toBe('float');
        await page.locator(DOOR).click();
        await page.waitForSelector('#overview[data-open="true"]');
        // Every fold opened once, each by its own door while it is closed: the Tasks section's "show N more"
        // (`.insp-more`, which keeps its class when open, so only a closed one is clicked) and the Mail strip's head.
        const closedFold = '#overview [aria-expanded="false"]:is(.insp-more, .mail-strip-head)';
        for (let i = 0; i < 4; i += 1) {
          const fold = page.locator(closedFold);
          const was = await fold.count();
          if (was === 0) break;
          await fold.first().click();
          await page.waitForFunction((n) => document.querySelectorAll(n.sel).length < n.was, { sel: closedFold, was });
        }
        await page.waitForTimeout(200);
        // Said truly (wave C, C0; review 4502 F-A): every fold is open, so every task and every mail row is drawn.
        const drawn = await page.evaluate(() => ({
          closed: document.querySelectorAll('#overview [aria-expanded="false"]:is(.insp-more, .mail-strip-head)').length,
          tasks: document.querySelectorAll('#overview .insp-tasks > li').length,
          mail: document.querySelectorAll('#overview .mail-strip-row').length,
        }));
        expect(drawn, 'every fold opened once: thirty tasks and twelve mail rows drawn').toEqual({ closed: 0, tasks: 30, mail: 12 });
        const o = await measure(page);
        const content = await page.evaluate(() => document.getElementById('overview')!.scrollHeight);
        expect(content, 'not vacuous: the card is taller than the room above the composer')
          .toBeGreaterThan(o.composer.top - o.head.bottom);
        expect(o.card!.top, 'under the header').toBeGreaterThanOrEqual(o.head.bottom - 1);
        expect(o.card!.bottom, 'never over the composer').toBeLessThanOrEqual(o.composer.top + 1);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

describe('the Overview button', () => {
  it("at 1600 its word sits beside its glyph, open and folded", async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1600 });
    try {
      for (const fold of [false, true]) {
        if (fold) {
          await page.locator(DOOR).click();
          await page.waitForSelector('#overview[data-open="false"]');
        }
        const parts = await page.evaluate((sel) => {
          const door = document.querySelector(sel)!;
          const b = (el: Element | null) => (el === null ? null : el.getBoundingClientRect().toJSON() as DOMRect);
          return { glyph: b(door.querySelector('svg')), word: b(door.querySelector('.keycap-word')) };
        }, DOOR);
        expect(parts.word!.width, `the word is drawn, folded=${fold}`).toBeGreaterThan(0);
        expect(parts.word!.left, `the word starts after the glyph, folded=${fold}`).toBeGreaterThanOrEqual(parts.glyph!.right - 0.5);
        expect(parts.word!.top, `the word is on the glyph's line, folded=${fold}`).toBeLessThan(parts.glyph!.bottom);
      }
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('under touch emulation at 1600 it, and the folded rail\'s door, are at least 44 px', async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1600, touch: true });
    try {
      for (const fold of [false, true]) {
        if (fold) {
          await page.locator(DOOR).tap();
          await page.waitForSelector('#overview[data-open="false"]');
        }
        const doors = fold ? [DOOR, '#overview .overview-unfold'] : [DOOR];
        for (const sel of doors) {
          const b = await page.locator(sel).boundingBox();
          // A laid-out box can read a hair under its CSS size on a loaded runner, so half a pixel is allowed.
          expect(b!.width, `${sel} width, folded=${fold}`).toBeGreaterThanOrEqual(44 - 0.5);
          expect(b!.height, `${sel} height, folded=${fold}`).toBeGreaterThanOrEqual(44 - 0.5);
        }
      }
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
