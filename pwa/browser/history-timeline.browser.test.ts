// The session's History sheet as a vertical timeline (desktop polish wave 230; the session overview card design, section
// 2.8, "History becomes a timeline"), in a real Chrome over the production build. The sheet opens from the session
// header's More menu on a fixture journal of twenty events over three days, with one gap and one disagreement:
//   * one line runs down the left and every event draws a dot on it, its colour by the event's outcome;
//   * a gap draws as a DASHED stretch of the line, with its span in words, never silence;
//   * a disagreement is marked at rest, a small disc in the attention tone on its dot's corner, ringed in the sheet's
//     ground and clear of the line, on a done dot and on a refused dot of its own tone;
//   * a tap, or Enter, opens an event in place, where what was observed and what was declared stand side by side, a
//     disagreement in the attention tone, and the exact time in plain view; the same control folds it again;
//   * the sheet opens scrolled to the newest event with its title still in view; only the timeline scrolls, never the
//     sheet's body, and with everything fitting nothing scrolls; nothing scrolls sideways at a phone or a desk;
//   * on a phone every event's control is at least 44px tall.
// `CCRC_SHOTS=<a directory>` keeps the pictures for the operator (closed, and with one event opened, at 390 and 1280,
// both skins, the Phosphor and the light palette) and the characters the sheet draws at rest; that case asserts nothing
// a build before the timeline lacks, so the same file takes the "before" pictures on main.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/history-timeline.browser.test.ts )`.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })));
const SHOT_VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [PHOSPHOR, 'light'].flatMap((theme) =>
  [390, 1280].map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

// ---- the fixture: one session, neutral names ----------------------------------------------------------------------
const NOW_S = Math.floor(Date.now() / 1000);
const SESSION = {
  id: 'project-a-one', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};

/** Twenty events over three local days, the newest a few minutes ago: two days ago, yesterday, and today, today's spread
 *  between this midnight and now so they stay on today whatever the hour. */
function journal(): { events: unknown[]; gaps: unknown[] } {
  const now = Date.now();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const hour = 3_600_000;
  const todaySpan = Math.max(60_000, now - midnight - 120_000);
  const obsPane = { cg: 'pane', cgraw: '0::/app.slice/tmux-spawn-x.scope', pid: 100, ppid: 1, pane: 'cc-project-a-one', paneWhy: null, tty: true, ssh: null };
  const obsSupervisor = { cg: 'supervisor', cgraw: '0::/app.slice/claude-session@x.service', pid: 1, ppid: 1, pane: null, paneWhy: null, tty: false, ssh: null };
  const decCli = { surface: 'cli', actor: 'the operator', reason: null, crosspool: null };
  const decSup = { surface: 'supervisor', actor: null, reason: null, crosspool: null };
  const rows: [number, string, string, string | null, Record<string, unknown>?][] = [
    [midnight - 2 * day + 9 * hour, 'create', 'done', 'ws-add'],
    [midnight - 2 * day + 9 * hour + 60_000, 'claim', 'done', null],
    [midnight - 2 * day + 9 * hour + 120_000, 'start', 'done', 'start'],
    [midnight - 2 * day + 9 * hour + 180_000, 'supervise', 'done', 'supervise', { obs: obsSupervisor, dec: decSup }],
    [midnight - 2 * day + 13 * hour, 'hold', 'done', 'hold'],
    [midnight - 2 * day + 17 * hour, 'release', 'done', 'release'],
    [midnight - day + 8 * hour, 'swap', 'intent', 'swap'],
    // The disagreement: the supervisor passes no flags, so a `pwa` declaration from it does not corroborate.
    [midnight - day + 8 * hour + 30_000, 'swap', 'done', 'swap', { obs: obsSupervisor, dec: { surface: 'pwa', actor: null, reason: null, crosspool: null } }],
    [midnight - day + 10 * hour, 'hibernate', 'done', 'hibernate'],
    [midnight - day + 12 * hour, 'spawn', 'done', 'respawn'],
    // A second disagreement, on a refused row, whose dot is the mark's own tone: the mark's ring keeps it apart.
    [midnight - day + 15 * hour, 'archive', 'refused', 'ws-archive', { refusal: 'tip-unreadable', obs: obsSupervisor, dec: { surface: 'pwa', actor: null, reason: null, crosspool: null } }],
    [midnight - day + 15 * hour + 60_000, 'archive', 'failed', 'ws-archive'],
    [midnight - day + 20 * hour, 'rename', 'done', 'ws-rename'],
    [midnight + todaySpan * 0.05, 'ensure', 'done', 'ensure'],
    [midnight + todaySpan * 0.2, 'route', 'done', null],
    [midnight + todaySpan * 0.35, 'stop', 'intent', 'stop'],
    [midnight + todaySpan * 0.5, 'stop', 'done', 'stop'],
    [midnight + todaySpan * 0.65, 'start', 'done', 'start'],
    [midnight + todaySpan * 0.8, 'unknown', 'done', null, { badact: 'quarantine' }],
    [midnight + todaySpan, 'archive', 'done', 'ws-archive', { dec: { surface: 'cli', actor: 'the operator', reason: 'merged:#42', crosspool: null } }],
  ];
  const events = rows.map(([at, act, outcome, verb, over], i) => ({
    uid: `${at}.${100 + i}.1`, at: Math.round(at), act, badact: null, outcome, badoutcome: null, id: SESSION.id, tx: null,
    verb, refusal: null, detail: null, truncated: false, obs: obsPane, dec: decCli, meas: null, raw: '{}',
    gen: '1755000000000000000', ingestedAt: Math.round(at) + 500, ...over,
  }));
  const gaps = [{
    at: midnight - day + 3 * hour, gen: '1755000000000000000', reason: 'shrank',
    detail: 'generation shrank below its cursor; re-read from 0', lostFrom: 4_096, lostTo: 6_656,
  }];
  return { events, gaps };
}

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: NOW_S, fiveResetAt: NOW_S + 7_800, sevenResetAt: NOW_S + 259_800,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
    '/api/lifecycle': journal(),
  },
  fleetFrames: [{ type: 'fleet', sessions: [SESSION] }],
};

/** The same session with a journal of four events today, which fits the sheet whole. */
const SHORT: AppFixture = {
  ...FIXTURE,
  api: { ...FIXTURE.api, '/api/lifecycle': { events: (journal().events as unknown[]).slice(-4), gaps: [] } },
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

/** Open the session page, then its History sheet from the overview card's History row (the header's More menu until desktop
 *  polish wave 232; on a phone the card is a sheet, opened by its handle), and wait for the journal to draw. */
async function openHistory(view: AppView, fixture: AppFixture = FIXTURE) {
  const opened = await openApp(browser!, view, fixture);
  await opened.page.goto(`${server!.origin}/s/${SESSION.id}`);
  await opened.page.locator('.chat-strips').waitFor({ state: 'attached', timeout: 20_000 });
  const read = opened.page.waitForResponse((r) => new URL(r.url()).pathname === '/api/lifecycle', { timeout: 20_000 });
  const row = opened.page.locator('[data-section="overview"] [data-command="open-history"] >> visible=true');
  // The card's door: the handle on a phone, the header's Overview door at a desk, only while the card is not open.
  const cardDoor = opened.page.locator('.chat-head [data-command="toggle-overview"], .chat .overview-handle');
  await cardDoor.first().waitFor({ state: 'attached', timeout: 20_000 });
  if (await opened.page.locator('#overview[data-open="true"]').count() === 0) await cardDoor.locator('visible=true').first().click();
  await row.first().waitFor({ timeout: 20_000 });
  await row.first().click();
  await read;
  const sheet = opened.page.locator('.sheet-panel').last();
  await sheet.getByText(/Archived|archived/).last().waitFor({ timeout: 20_000 });
  await opened.page.waitForTimeout(400); // the sheet's own open motion settles
  return { ...opened, sheet };
}

const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The colour a token resolves to inside the timeline, read off a probe, so a check can pin a tone and not only a
 *  difference (review fix round 1, F4). */
const tone = (page: Page, token: string): Promise<string> => page.evaluate((t) => {
  const probe = document.createElement('span');
  probe.style.color = `var(${t})`;
  document.querySelector('.htl')!.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}, token);

describe('the History sheet is a vertical timeline (desktop polish wave 230)', () => {
  for (const view of VIEWS) {
    it(`${named(view)}: a line down the left, a dot per event coloured by its outcome, a gap as a dashed stretch`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const events = sheet.locator('.htl-event');
        expect(await events.count(), 'one row per event').toBe(20);
        // The line: every event row draws its stretch of it, solid, down the left.
        const lines = await events.evaluateAll((els) => els.map((el) => {
          const s = getComputedStyle(el, '::before');
          return { style: s.borderLeftStyle, width: parseFloat(s.borderLeftWidth), height: parseFloat(s.height) };
        }));
        for (const l of lines) {
          expect(l.style, 'an event row draws a solid stretch of the line').toBe('solid');
          expect(l.width).toBeGreaterThan(0);
          expect(l.height).toBeGreaterThan(0);
        }
        // The dots: one per event, a round mark drawn in its tone.
        const dots = await sheet.locator('.htl-event .htl-dot').evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return { w: r.width, h: r.height, colour: s.borderTopColor, radius: s.borderTopLeftRadius, outcome: el.closest('[data-outcome]')?.getAttribute('data-outcome') };
        }));
        expect(dots).toHaveLength(20);
        for (const d of dots) {
          expect(d.w, 'a dot is drawn').toBeGreaterThanOrEqual(8);
          expect(d.h).toBeGreaterThanOrEqual(8);
          expect(d.radius).not.toBe('0px');
        }
        const colourOf = (o: string): string => dots.find((d) => d.outcome === o)!.colour;
        expect(new Set(['done', 'refused', 'failed', 'intent'].map(colourOf)).size, 'four outcomes, four tones').toBe(4);
        // The gap: a dashed stretch of the same line, with its span said.
        const gap = sheet.locator('.htl-gap');
        expect(await gap.count()).toBe(1);
        const gapLine = await gap.evaluate((el) => {
          const s = getComputedStyle(el, '::before');
          return { style: s.borderLeftStyle, height: parseFloat(s.height) };
        });
        expect(gapLine.style, 'the gap is a dashed stretch').toBe('dashed');
        expect(gapLine.height).toBeGreaterThan(16);
        expect(await gap.locator('.htl-sentence').textContent()).toBe("Gap in the box's record · 3 kB lost");
        // A disagreement is marked at rest (review fix round 1, F2): the disagreeing row's control draws a notch in the
        // attention tone beside its dot, and no other row draws one.
        const attention = await tone(page, '--status-attention-text');
        const ground = await tone(page, '--bg-sheet');
        const marks = await sheet.locator('.htl-event').evaluateAll((els) => els.map((el) => {
          const head = el.querySelector('.htl-head')!;
          const s = getComputedStyle(head, '::after');
          const line = getComputedStyle(el, '::before');
          // The mark's ring: the box-shadow's colour and its spread, the last length it names.
          const ring = /^(rgba?\([^)]*\))\s.*?(-?[\d.]+)px$/.exec(s.boxShadow);
          const markLeft = head.getBoundingClientRect().left + parseFloat(s.left) - (ring === null ? 0 : parseFloat(ring[2]!));
          const lineRight = el.getBoundingClientRect().left + parseFloat(line.left) + parseFloat(line.borderLeftWidth);
          return {
            corr: el.getAttribute('data-corr'), outcome: el.getAttribute('data-outcome'),
            drawn: s.content !== 'none' && parseFloat(s.width) > 0, colour: s.borderTopColor,
            ringColour: ring?.[1] ?? null, ringSpread: ring === null ? 0 : parseFloat(ring[2]!), clearsLine: markLeft >= lineRight,
          };
        }));
        const drawn = marks.filter((m) => m.drawn);
        expect(drawn.map((m) => [m.corr, m.outcome]), 'a mark on each disagreement, a done row and a refused one').toEqual([
          ['disagrees', 'done'], ['disagrees', 'refused'],
        ]);
        for (const m of drawn) {
          expect(m.colour, 'the mark is in the attention tone').toBe(attention);
          // Review fix round 2 (F13): a ring of the sheet's own ground keeps the mark apart from its dot, even a dot of
          // the mark's own tone, and the mark with its ring stays off the line.
          expect(m.ringColour, "the mark's ring is drawn in the sheet's ground").toBe(ground);
          expect(m.ringSpread, "the mark's ring is drawn").toBeGreaterThanOrEqual(1);
          expect(m.clearsLine, 'the mark and its ring stay off the line').toBe(true);
        }
        // Day headings, oldest first.
        expect(await sheet.locator('.htl-day').count(), 'three days, three headings').toBe(3);
        expect(await sheet.locator('.htl-day').last().textContent()).toBe('Today');
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        const inner = await sheet.evaluate((el) => {
          const scroller = [...el.querySelectorAll('*')].find((n) => n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).overflowY !== 'visible') ?? el;
          return scroller.scrollWidth - scroller.clientWidth;
        });
        expect(inner, 'the sheet has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: opens scrolled to the newest event, with the sheet's title still in view`, async () => {
      const { ctx, sheet, errors } = await openHistory(view);
      try {
        const seen = await sheet.evaluate((el) => {
          const within = (r: DOMRect, box: DOMRect): boolean => r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
          const last = [...el.querySelectorAll('.htl-event')].pop()!.getBoundingClientRect();
          const timeline = el.querySelector('.htl-scroll')!;
          const body = el.querySelector('.sheet-body')!.getBoundingClientRect();
          const title = [...el.querySelectorAll('h2, [id]')].find((n) => n.textContent === 'What happened here')!.getBoundingClientRect();
          const sheetBody = el.querySelector('.sheet-body')!;
          return {
            newest: within(last, timeline.getBoundingClientRect()) && within(last, body),
            title: title.height > 0 && within(title, body),
            scrolled: timeline.scrollTop,
            overflows: timeline.scrollHeight > timeline.clientHeight + 1,
            bodyOverflow: sheetBody.scrollHeight - sheetBody.clientHeight,
            scrollPadding: parseFloat(getComputedStyle(timeline).scrollPaddingTop) || 0,
          };
        });
        expect(seen.newest, 'the newest event is in view when the sheet opens').toBe(true);
        // Review fix round 1 (F8): the timeline scrolls on its own, so bringing the newest in leaves the title in view.
        expect(seen.title, "the sheet's title is in view when the sheet opens").toBe(true);
        expect(seen.overflows, 'twenty events overflow the timeline at this size').toBe(true);
        expect(seen.scrolled).toBeGreaterThan(0);
        // Review fix round 2 (F12, F15): only the timeline scrolls, the sheet's body never does, and a row brought in
        // by Tab keeps its focus ring's room from the scroller's edge.
        expect(seen.bodyOverflow, "the sheet's body has nothing to scroll").toBe(0);
        expect(seen.scrollPadding, 'the timeline keeps a focus ring of room when it scrolls a row in').toBeGreaterThanOrEqual(3);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: with everything fitting, nothing scrolls, the title in view`, async () => {
      const { ctx, sheet, errors } = await openHistory(view, SHORT);
      try {
        expect(await sheet.locator('.htl-event').count()).toBe(4);
        const seen = await sheet.evaluate((el) => {
          const body = el.querySelector('.sheet-body')!;
          const timeline = el.querySelector('.htl-scroll')!;
          return {
            body: body.scrollHeight - body.clientHeight, timeline: timeline.scrollHeight - timeline.clientHeight,
            scrolled: timeline.scrollTop + body.scrollTop,
          };
        });
        expect(seen, 'neither the sheet nor the timeline has anything to scroll').toEqual({ body: 0, timeline: 0, scrolled: 0 });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: a tap opens an event in place, observed and declared side by side, a disagreement in its own colour; Enter folds it`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const swap = sheet.locator('.htl-event').filter({ has: page.locator('.htl-sentence', { hasText: /^Account swapped$/ }) });
        expect(await swap.count()).toBe(1);
        const head = swap.locator('.htl-head');
        if (view.width < 900) expect((await head.boundingBox())!.height, 'a 44px tap target on a phone').toBeGreaterThanOrEqual(44);
        await head.click();
        expect(await head.getAttribute('aria-expanded')).toBe('true');
        const obs = await swap.locator('.htl-obs').boundingBox();
        const dec = await swap.locator('.htl-dec').boundingBox();
        expect(obs, 'observed is drawn').not.toBeNull();
        expect(dec, 'declared is drawn').not.toBeNull();
        expect(Math.abs(obs!.y - dec!.y), 'observed and declared on one line').toBeLessThan(4);
        expect(obs!.x + obs!.width, 'observed left of declared').toBeLessThanOrEqual(dec!.x + 1);
        const corr = swap.locator('.htl-corr');
        expect(await corr.getAttribute('data-corr')).toBe('disagrees');
        const colours = await page.evaluate(() => {
          const d = document.querySelector<HTMLElement>(".htl-corr[data-corr='disagrees']")!;
          return { corr: getComputedStyle(d).color, ground: getComputedStyle(d).backgroundColor };
        });
        // Pinned to the attention tone itself (review fix round 1, F4): a difference from the sentence's ink alone stays
        // true when the word falls back to the plain tertiary ink.
        expect(colours.corr, 'the disagreement wears the attention tone').toBe(await tone(page, '--status-attention-text'));
        expect(colours.corr).not.toBe(await tone(page, '--ink-tertiary'));
        expect(colours.ground).not.toBe('rgba(0, 0, 0, 0)');
        // The exact time, in plain view once the event is open (F3).
        const when = swap.locator('.htl-detail .htl-when');
        expect(await when.isVisible(), 'the exact time is drawn in the opened event').toBe(true);
        expect(await when.textContent()).toMatch(/^\d\d:\d\d · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
        // Enter on the same control folds it again.
        await head.focus();
        await page.keyboard.press('Enter');
        expect(await head.getAttribute('aria-expanded')).toBe('false');
        expect(await swap.locator('.htl-detail').count()).toBe(0);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // The pictures, and the characters drawn at rest: nothing asserted that the build before the timeline lacks.
  it.skipIf(!process.env.CCRC_SHOTS)('pictures for the operator, closed and with one event opened', async () => {
    const shots = process.env.CCRC_SHOTS!;
    const chars: Record<string, number> = {};
    for (const view of SHOT_VIEWS) {
      const { ctx, page, sheet } = await openHistory(view);
      try {
        const tag = `${view.skin}-${view.theme}-${view.width}`;
        // The characters DRAWN: the sheet's rendered text, less what only a screen reader hears.
        chars[tag] = await sheet.evaluate((el) => {
          const count = (s: string | null | undefined): number => (s ?? '').replace(/\s+/g, '').length;
          const heard = [...el.querySelectorAll('.sr-only')].reduce((n, s) => n + count(s.textContent), 0);
          return count((el as HTMLElement).innerText) - heard;
        });
        await page.screenshot({ path: path.join(shots, `history-${tag}-closed.png`) });
        const head = sheet.locator('.htl-head').filter({ hasText: /Account swapped/ });
        if (await head.count() > 0) {
          await head.first().click();
          await page.waitForTimeout(200);
          await head.first().scrollIntoViewIfNeeded();
        }
        await page.screenshot({ path: path.join(shots, `history-${tag}-opened.png`) });
      } finally {
        await ctx.close();
      }
    }
    writeFileSync(path.join(shots, 'history-characters.json'), `${JSON.stringify(chars, null, 2)}\n`);
  }, 240_000);
}, 60_000);
