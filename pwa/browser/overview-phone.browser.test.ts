// The session overview card on a phone (session overview card, plan wave C, task C2; spec 2026-11-29 §2.2: "a handle at the
// foot of the session screen, above the composer. A tap on it, or a pull up, opens the card as a sheet ... a pull down or a
// tap on the handle closes it"; the coordinator's rulings on C2, wave 215), in a real Chrome over the production build, at
// 390 x 844 under a touch screen, in both skins, dark (Phosphor) and light, and Instrument at 360 and 438 as well.
//
// What jsdom cannot hold:
//   - "the handle stands above the composer": at least 44 px tall, the chat's width, the strips' last row (the
//     coordinator's ruling on a short phone), shown without scrolling them, right above the composer and below the last
//     transcript row (it covers neither), and the page does not scroll sideways (the short phone is
//     `session-panel-words.browser.test.ts`'s HF2 case);
//   - "a tap opens the sheet": the card's sections, none of the chat's strips, the sheet's own handle first; a tap on that
//     handle closes it, focus back on the foot handle;
//   - "a pull up opens it, a pull down closes it": real touches (the DevTools protocol's touch events, so the pointer
//     events are a finger's), up on the foot handle past `PULL_OPEN_PX`, then down on the open sheet (vaul's own drag);
//     between them Escape closes it and the first Enter on the foot handle opens it again (a pull swallows nothing later);
//   - the chat's strips stay in the chat: tasks, mail and helpers each once there, none in the sheet;
//   - "a tap on the scrim closes it";
//   - "the composer is on screen and focusable once the sheet is closed", after every close.
//
// With `CCRC_SHOTS=<dir>` each case saves `phone-<skin>-<theme>-390.png` (the handle closed) before its assertions, and
// `…-open.png` with the sheet open.
//
// The merge queue is this file's arbiter (a pull request's fast run does not run the browser leg). Run:
// `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overview-phone.browser.test.ts )`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';
import { frame, lease } from '../test/delegationFixture';
import { PULL_OPEN_PX } from '../src/inspector/overviewPlacement';

const NOW = 1_792_362_479;
const ID = 'lane-a-project-a-quiet-basin';
const row = fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/ws-a',
  workspace: 'ws-a', name: 'ws-a', status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high',
});
const EVENTS = longTranscript(60);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;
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
  // One worktree of the session's, so the card draws its Worktrees section (desktop polish wave 231), folded by default: the
  // section the fold cases below drive, as Routing was until it left the card.
  fleetFrames: [{ type: 'fleet', sessions: [row] }, { type: 'delegation', delegation: frame({ leases: [lease({
    leaseId: 'l-a1', parentId: ID, adminRecord: 'agent-a1', canonicalPath: '/w/project-a/.claude/worktrees/agent-a1',
  })] }) }],
  socketFrames: {
    [`/ws/session/${ID}`]: [
      backlogFrame(EVENTS),
      { type: 'tasks', tasks: [
        { id: '1', subject: 'build the handle', description: 'why', activeForm: 'building the handle', status: 'in_progress' },
        { id: '2', subject: 'open the sheet', description: 'how', activeForm: 'opening it', status: 'pending' },
      ] },
      { type: 'mail', mail: [{
        id: 1, deliveryId: 1, at: NOW * 1000 - 30_000, fromId: 'coordinator', toId: ID, runId: 3, kind: 'question',
        subject: 'rebase before you start?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
        lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
      }] },
      // One running helper, so the Helpers strip is drawn and the sheet can be seen to leave it out (fix round 1).
      { type: 'workflows', workflows: [], agents: [{
        id: 'h1', description: 'measure the handle', agentType: 'general-purpose', model: 'Sonnet', effort: 'high',
        state: 'running', startedAt: NOW * 1000 - 60_000, endedAt: null, lastActivityAt: NOW * 1000 - 1_000, tokens: null,
        summary: null, hasReport: false,
      }] },
    ],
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

const HANDLE = '.chat .overview-handle';
const SHEET = '[role="dialog"][data-state="open"]';

async function openSession(v: AppView) {
  const opened = await openApp(browser!, v, FIXTURE);
  await opened.page.goto(`${server!.origin}/s/${ID}`);
  await opened.page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  await opened.page.waitForSelector('.composer textarea', { timeout: 20_000 });
  await opened.page.waitForTimeout(600); // the first paint, the frames and the scroll to the newest turn settle
  return opened;
}

const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots === undefined || shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

interface Box { left: number; right: number; top: number; bottom: number; width: number; height: number }
interface Foot {
  placement: string | null;
  handle: Box | null; chat: Box; composer: Box; strips: Box; lastRow: Box | null; scroller: Box;
  viewport: { width: number; height: number };
  sideScroll: number;
  /** How far the strip area is scrolled, and how much it could scroll. */
  stripsScrolled: number;
}
const foot = (page: Page): Promise<Foot> => page.evaluate((text) => {
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  const handle = document.querySelector('.chat .overview-handle');
  const last = [...document.querySelectorAll<HTMLElement>('.chat-item')].reverse().find((el) => (el.textContent ?? '').includes(text));
  return {
    placement: document.querySelector('.session-pane')?.getAttribute('data-overview') ?? null,
    handle: handle === null ? null : box(handle),
    chat: box(document.querySelector('.session-pane > .chat')!),
    composer: box(document.querySelector('.composer')!),
    strips: box(document.querySelector('.chat-strips')!),
    lastRow: last === undefined ? null : box(last),
    scroller: box(document.querySelector('.chat-scroller')!),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    stripsScrolled: (() => {
      const s = document.querySelector<HTMLElement>('.chat-strips')!;
      return s.scrollTop + Math.max(0, s.scrollHeight - s.clientHeight);
    })(),
  };
}, LAST_TEXT);

/** The composer is on screen and takes the focus. */
async function composerReachable(page: Page, when: string): Promise<void> {
  const f = await foot(page);
  expect(f.composer.top, `${when}: the composer's top is on screen`).toBeGreaterThanOrEqual(0);
  expect(f.composer.bottom, `${when}: the composer's foot is on screen`).toBeLessThanOrEqual(f.viewport.height + 1);
  const focused = await page.evaluate(() => {
    const box = document.querySelector<HTMLTextAreaElement>('.composer textarea')!;
    box.focus();
    return document.activeElement === box;
  });
  expect(focused, `${when}: the composer takes the focus`).toBe(true);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

const focusOnFoot = (page: Page): Promise<boolean> =>
  page.evaluate((sel) => document.activeElement === document.querySelector(sel), HANDLE);

/** A finger's pull from (x, y) by `dy` pixels (negative is up), in steps, through the DevTools protocol's touch events.
 *  A raw touch has no actionability wait, so it first waits until the point's hit target is inside `target` (a closing
 *  sheet's exit, and the page-wide `pointer-events: none` it leaves until it ends, would take the touch otherwise). */
async function pull(page: Page, x: number, y: number, dy: number, target: string): Promise<void> {
  await page.waitForFunction((a) => {
    const hit = document.elementFromPoint(a.x, a.y);
    return hit !== null && hit.closest(a.target) !== null;
  }, { x, y, target }, { timeout: 5_000 });
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  try {
    for (let i = 1; i <= steps; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / steps, id: 1 }] });
      await page.waitForTimeout(16);
    }
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
}

/** The handle stands above the composer: a tap target the chat's width, the strips' last row (the coordinator's ruling on a
 *  short phone), shown without scrolling them on an ordinary phone, right above the composer and below the last transcript
 *  row; no sideways page scroll; the composer on screen and focusable. */
async function handleAboveComposer(page: Page): Promise<void> {
  const f = await foot(page);
  expect(f.placement).toBe('sheet');
  expect(f.handle, 'a handle on a phone').not.toBeNull();
  const h = f.handle!;
  expect(h.height, 'the handle is a tap target').toBeGreaterThanOrEqual(44 - 0.5);
  expect(Math.abs(h.width - f.chat.width), 'the chat\'s width').toBeLessThanOrEqual(1);
  expect(h.bottom, 'wholly above the composer').toBeLessThanOrEqual(f.composer.top + 1);
  expect(Math.abs(h.bottom - f.strips.bottom), 'the strips\' last row, at their foot').toBeLessThanOrEqual(1);
  expect(h.top, 'inside the strips').toBeGreaterThanOrEqual(f.strips.top - 1);
  expect(f.stripsScrolled, 'shown without scrolling the strip area').toBe(0);
  expect(f.composer.top - h.bottom, 'right above the composer').toBeLessThanOrEqual(1);
  expect(h.top, 'below the transcript').toBeGreaterThanOrEqual(f.scroller.bottom - 1);
  expect(f.lastRow, 'the last transcript row is drawn').not.toBeNull();
  expect(f.lastRow!.bottom, 'the last transcript row is above the handle').toBeLessThanOrEqual(h.top + 1);
  expect(f.sideScroll, 'no sideways page scroll').toBe(0);
  await composerReachable(page, 'on arrival');
}

const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = [PHOSPHOR, 'light'] as const;

// Instrument at the phone widths beside 390 (fix round 1, the brief's three widths; Refined's are `refined-phone`'s): the
// handle stands above the composer, a tap opens the sheet, and its own handle closes it with the focus back at the foot.
describe('the overview on a phone in Instrument at 360 and 438', () => {
  for (const width of [360, 438]) {
    for (const theme of THEMES) {
      it(`${theme} at ${width}: the handle above the composer; a tap opens the sheet and its handle closes it`, async () => {
        const { ctx, page, errors } = await openSession({ skin: INSTRUMENT, theme, width });
        try {
          await handleAboveComposer(page);
          await page.locator(HANDLE).tap();
          await page.waitForSelector(SHEET);
          await page.waitForTimeout(500);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
            'no sideways page scroll, open').toBe(0);
          await page.locator(`${SHEET} .overview-handle`).tap();
          await page.waitForFunction((sel) => document.querySelector(sel) === null, SHEET);
          expect(await focusOnFoot(page), 'focus on the foot handle').toBe(true);
          await composerReachable(page, 'closed');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

describe.each(SKINS)('the overview on a phone in %s', (skin) => {
  for (const theme of THEMES) {
    it(`${theme} at 390: the handle above the composer; tap, pull, the sheet's handle, the scrim; the composer reachable after each close`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme, width: 390 });
      try {
        await shoot(page, `phone-${skin}-${theme}-390`);
        await handleAboveComposer(page);

        // A tap opens the sheet.
        await page.locator(HANDLE).tap();
        await page.waitForSelector(SHEET);
        await page.waitForTimeout(500); // vaul's entrance
        await shoot(page, `phone-${skin}-${theme}-390-open`);
        const inSheet = await page.evaluate((sel) => {
          const s = document.querySelector(sel)!;
          return {
            title: s.querySelector('.sheet-title')?.textContent ?? null,
            sections: [...s.querySelectorAll('[data-section]')].map((el) => el.getAttribute('data-section')),
            strips: s.querySelectorAll('.task-strip, .insp-tasks, .mail-strip, .helpers-strip, .helpers-main').length,
            inChat: ['.task-strip', '.mail-strip', '.helpers-strip']
              .map((sel) => document.querySelectorAll(`.chat-strips ${sel}`).length),
            firstButton: s.querySelector('button')?.className ?? null,
            sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        }, SHEET);
        expect(inSheet.title).toBe('Overview');
        expect(inSheet.sections, 'the card\'s sections').toContain('session');
        expect(inSheet.strips, 'tasks, mail and helpers stay out of the sheet').toBe(0);
        expect(inSheet.inChat, 'tasks, mail and helpers each once in the chat').toEqual([1, 1, 1]);
        expect(inSheet.firstButton, 'the sheet opens with its handle').toContain('overview-handle');
        expect(inSheet.sideScroll, 'no sideways page scroll, open').toBe(0);

        // A tap on the sheet's own handle closes it; focus is back on the foot handle.
        await page.locator(`${SHEET} .overview-handle`).tap();
        await page.waitForFunction((sel) => document.querySelector(sel) === null, SHEET);
        expect(await focusOnFoot(page), 'focus on the foot handle after the sheet\'s handle').toBe(true);
        await composerReachable(page, 'closed by the sheet\'s handle');

        // A pull up on the foot handle opens it; a pull down on the sheet closes it.
        const g = (await foot(page)).handle!;
        await pull(page, g.left + g.width / 2, g.top + g.height / 2, -(PULL_OPEN_PX + 28), HANDLE);
        await page.waitForSelector(SHEET);
        await page.waitForTimeout(500);
        // After a finger's pull, Escape closes it and the first Enter on the foot handle opens it again (fix round 1: the
        // pull's mark never swallows the next activation).
        await page.keyboard.press('Escape');
        await page.waitForFunction((sel) => document.querySelector(sel) === null, SHEET, { timeout: 5_000 });
        expect(await focusOnFoot(page), 'focus on the foot handle after Escape').toBe(true);
        await page.keyboard.press('Enter');
        await page.waitForSelector(SHEET, { timeout: 2_000 });
        await page.waitForTimeout(500);
        const panel = await page.evaluate((sel) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return { x: r.left + r.width / 2, top: r.top, height: r.height };
        }, SHEET);
        await pull(page, panel.x, panel.top + 20, Math.round(panel.height * 0.7), SHEET);
        await page.waitForFunction((sel) => document.querySelector(sel) === null, SHEET, { timeout: 5_000 });
        expect(await focusOnFoot(page), 'focus on the foot handle after a pull down').toBe(true);
        await composerReachable(page, 'closed by a pull down');

        // A tap on the scrim (the strip of page above the sheet) closes it.
        await page.locator(HANDLE).tap();
        await page.waitForSelector(SHEET);
        await page.waitForTimeout(500);
        await page.touchscreen.tap(195, 12);
        await page.waitForFunction((sel) => document.querySelector(sel) === null, SHEET, { timeout: 5_000 });
        expect(await focusOnFoot(page), 'focus on the foot handle after the scrim').toBe(true);
        await composerReachable(page, 'closed by the scrim');

        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 90_000);
  }
});

// A SHORT PHONE, 360 x 520 (session overview card, plan wave D, task D3; wave C's short-phone ruling named this wave): the
// header holds its one line, and the foot handle stands above the composer without scrolling the strip area, with the tasks,
// the mail and the helper strips drawn (closed), in both skins. WHAT IT PINS IS THE HEADER'S HEIGHT (review 4558 F6): this
// fixture's details are short, so the handle still fits with the chips and the details back in the header (two mutants
// survived the handle's assertion alone), and the case reds on that only through `SHORT_HEAD_PX` (on the wave's base, with
// its header's details door opened, 110.75 and 85 px). The handle's assertion stays, as the place the reader's room is
// checked. (A strip opened on such a screen still
// yields its height by scrolling the strip area: session-panel-words' HF2 case.)
/** The header at 360 x 520, one line: Back and the doors on the first row, the title and its status on the next in
 *  Instrument, beside the doors in Refined. Measured 87.75 and 61 px on this box's Chromium (wave D). Never raise one: a
 *  taller header is fixed in the stylesheet, or it takes the handle's room again. */
const SHORT_HEAD_PX: Readonly<Record<(typeof SKINS)[number], number>> = { [INSTRUMENT]: 88, [REFINED]: 61.5 };

describe('a short phone, 360 x 520 (wave D)', () => {
  for (const skin of SKINS) {
    it(`${skin}: the header holds its one line's height, and the handle shows above the composer without scrolling the strip area`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 360 }, FIXTURE);
      try {
        await page.setViewportSize({ width: 360, height: 520 });
        await page.goto(`${server!.origin}/s/${ID}`);
        await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
        await page.waitForSelector('.composer textarea', { timeout: 20_000 });
        await page.waitForSelector('.chat-strips .helpers-strip', { timeout: 20_000 });
        await page.waitForTimeout(600);
        await shoot(page, `phone-short-${skin}-360x520`);
        const head = await page.evaluate(() => document.querySelector('.chat-head')!.getBoundingClientRect().height);
        expect(head, `the header's one line (${SHORT_HEAD_PX[skin]} px)`).toBeLessThanOrEqual(SHORT_HEAD_PX[skin]);
        await handleAboveComposer(page);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

// WAVE H IN THE SHEET, at 390 (fix round 1, review 4681 F2; the desk's 1440 and 1100 are `overview-card.browser.test.ts`'s):
// the sections fold from their headings by a tap and by Enter and Space, folded to the heading line only; a fold kept across
// a reload; the chevron by the pointer the page has. The cases fold Session (open by default) and Worktrees (folded; Routing
// until desktop polish wave 231, when it left the card); the sheet folds Programme, PR and Landing too. On a phone the chat keeps its tasks, mail and helpers strips, so the
// sheet draws no Tasks, Mail or Helpers list, and "four rows, then See all" cannot be driven here (the wave H note's Not
// measured list says so; the desk's cases drive it). The
// harness gives every phone width a touch screen, so the mouse case opens a desk-width context and narrows it to 390 x 844
// (the short phone's way), which keeps a fine pointer that can hover.

describe.each(SKINS)('the sheet\'s sections fold from their headings in %s at 390 (wave H)', (skin) => {
  const fold = (name: string) => `${SHEET} .insp-fold:has(.insp-fold-name:text-is("${name}"))`;
  const state = (page: Page, name: string) => page.evaluate((a) => {
    const b = [...document.querySelectorAll<HTMLButtonElement>(`${a.sheet} .insp-fold`)]
      .find((x) => x.querySelector('.insp-fold-name')?.textContent === a.name)!;
    const body = document.getElementById(b.getAttribute('aria-controls')!)!;
    return { expanded: b.getAttribute('aria-expanded'), bodyHeight: body.getBoundingClientRect().height, hidden: body.hidden };
  }, { sheet: SHEET, name });
  const chevron = (page: Page) => page.evaluate((sheet) => getComputedStyle(
    [...document.querySelectorAll(`${sheet} .insp-fold`)]
      .find((x) => x.querySelector('.insp-fold-name')?.textContent === 'Worktrees')!.querySelector('.insp-fold-chevron')!,
  ).visibility, SHEET);
  /** The sheet open, its sections drawn, vaul's entrance over. */
  const openSheet = async (page: Page, by: 'tap' | 'click' = 'tap'): Promise<void> => {
    await (by === 'tap' ? page.locator(HANDLE).tap() : page.locator(HANDLE).click());
    await page.waitForSelector(`${SHEET} .insp-fold`);
    await page.waitForTimeout(500);
  };
  const go = async (page: Page): Promise<void> => {
    await page.goto(`${server!.origin}/s/${ID}`);
    await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
    await page.waitForSelector(HANDLE, { timeout: 20_000 });
    await page.waitForTimeout(600);
  };

  it('Worktrees opens and folds by a tap, Enter and Space; folded, its heading line only', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 390 }, FIXTURE);
    try {
      await go(page);
      await openSheet(page);
      expect(await state(page, 'Worktrees'), 'folded by default').toEqual({ expanded: 'false', bodyHeight: 0, hidden: true });
      await page.locator(fold('Worktrees')).tap();
      const open = await state(page, 'Worktrees');
      expect(open.expanded).toBe('true');
      expect(open.bodyHeight, 'opened, its body is drawn').toBeGreaterThan(0);
      await page.locator(fold('Worktrees')).focus();
      await page.keyboard.press('Enter');
      expect((await state(page, 'Worktrees')).expanded, 'Enter folds it').toBe('false');
      await page.keyboard.press('Space');
      expect((await state(page, 'Worktrees')).expanded, 'Space opens it').toBe('true');
      await page.keyboard.press('Space');
      expect(await state(page, 'Worktrees')).toEqual({ expanded: 'false', bodyHeight: 0, hidden: true });
      expect(await page.locator(SHEET).count(), 'the sheet stays open').toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a fold is kept across a reload', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 390 }, FIXTURE);
    try {
      await go(page);
      await openSheet(page);
      await page.locator(fold('Worktrees')).tap();
      await page.locator(fold('Session')).tap();
      expect((await state(page, 'Worktrees')).expanded).toBe('true');
      expect((await state(page, 'Session')).expanded).toBe('false');
      await page.reload();
      await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
      await page.waitForSelector(HANDLE, { timeout: 20_000 });
      await page.waitForTimeout(600);
      await openSheet(page);
      expect((await state(page, 'Worktrees')).expanded, 'Worktrees, after a reload').toBe('true');
      expect((await state(page, 'Session')).expanded, 'Session, after a reload').toBe('false');
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('on the phone\'s touch screen the chevron always shows', async () => {
    const { ctx, page } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 390 }, FIXTURE);
    try {
      await go(page);
      expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches), 'the page has a touch screen').toBe(true);
      await openSheet(page);
      expect(await chevron(page), 'at rest, on a touch screen').toBe('visible');
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('with a mouse at 390 the chevron shows under the pointer and on keyboard focus, and is hidden at rest', async () => {
    const { ctx, page } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 1100 }, FIXTURE);
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await go(page);
      expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches), 'a mouse').toBe(true);
      expect(await page.evaluate(() => document.querySelector('.session-pane')?.getAttribute('data-overview')), 'the sheet').toBe('sheet');
      await openSheet(page, 'click');
      await page.mouse.move(0, 0);
      expect(await chevron(page), 'at rest').toBe('hidden');
      await page.locator(fold('Worktrees')).hover();
      expect(await chevron(page), 'under the pointer').toBe('visible');
      await page.mouse.move(0, 0);
      expect(await chevron(page), 'the pointer gone').toBe('hidden');
      // Keyboard focus: Tab on from Session's heading, through whatever its body holds, until Worktrees' heading has it.
      await page.locator(fold('Session')).focus();
      for (let i = 0; i < 16; i += 1) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(() => document.activeElement?.querySelector('.insp-fold-name')?.textContent === 'Worktrees')) break;
      }
      expect(await page.evaluate(() => document.activeElement?.querySelector('.insp-fold-name')?.textContent), 'Tab reached Worktrees')
        .toBe('Worktrees');
      expect(await chevron(page), 'on keyboard focus').toBe('visible');
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Desktop polish wave 232 (spec §2.8): on a phone the Overview section's Browser tools row is a real switch, at the 44 px tap
// floor both ways, named by its row; its closing rows (Move to another account, Archive) follow it, each at the floor, Archive in
// the danger tone; nothing scrolls sideways; and the header draws no More door. A tap on the row's name reaches the switch
// (its `<label>`): measured as the hit target of the name's centre being the label, which the browser forwards.
describe.each(SKINS)('the Overview section\'s switch and closing rows on a phone in %s (wave 232)', (skin) => {
  for (const theme of THEMES) {
    it(`${theme} at 390: a named switch and the closing rows, each at the tap floor, no sideways scroll`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme, width: 390 });
      try {
        expect(await page.locator('.chat-head .keycap--more').count(), 'no More door').toBe(0);
        await page.locator(HANDLE).tap();
        await page.waitForSelector(`${SHEET} [data-section="overview"]`);
        await page.waitForTimeout(500);
        const m = await page.evaluate((sheet) => {
          const section = document.querySelector<HTMLElement>(`${sheet} [data-section="overview"]`)!;
          const box = (el: Element | null) => {
            if (el === null) return null;
            const r = el.getBoundingClientRect();
            return { w: r.width, h: r.height, right: r.right };
          };
          const sw = section.querySelector<HTMLElement>('[role="switch"]');
          const label = sw === null ? null : section.querySelector<HTMLLabelElement>(`label[for="${sw.id}"]`);
          const lr = label?.getBoundingClientRect();
          const hit = lr === undefined ? null : document.elementFromPoint(lr.left + lr.width / 2, lr.top + lr.height / 2);
          return {
            sw: box(sw), name: sw?.getAttribute('aria-label') ?? null, checked: sw?.getAttribute('aria-checked') ?? null,
            labelHit: label !== null && hit !== null && label.contains(hit),
            rows: ['session-swap', 'session-archive'].map((c) => ({ c, b: box(section.querySelector(`[data-command="${c}"]`)) })),
            danger: section.querySelector('[data-command="session-archive"]')?.classList.contains('insp-link--danger') ?? false,
            sectionRight: section.getBoundingClientRect().right,
            side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        }, SHEET);
        expect(m.sw, 'the switch is drawn').not.toBeNull();
        expect(m.name).toBe('Browser tools');
        expect(['true', 'false']).toContain(m.checked);
        expect(m.sw!.h, 'the switch at the tap floor, tall').toBeGreaterThanOrEqual(44 - 0.5);
        expect(m.sw!.w, 'the switch at the tap floor, wide').toBeGreaterThanOrEqual(44 - 0.5);
        expect(m.sw!.right, 'inside the section').toBeLessThanOrEqual(m.sectionRight + 0.5);
        expect(m.labelHit, 'the row\'s name takes its own tap').toBe(true);
        for (const { c, b } of m.rows) {
          expect(b, `${c} is drawn`).not.toBeNull();
          expect(b!.h, `${c} at the tap floor`).toBeGreaterThanOrEqual(44 - 0.5);
        }
        expect(m.danger, 'Archive in the danger tone').toBe(true);
        expect(m.side, 'no sideways page scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});
