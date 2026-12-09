// The session page's timers (Overlord W1a, timers PR E, Task 13; ask 417; moved into the Overview card in wave 241, spec 2.9), in
// a real Chrome over the production build.
//
// The Timers section lives in the Overview card at every width (the card at a desk, the sheet on a phone), no longer in the
// chat's strips, and the card's frame folds it from its heading (open by default, the pending count as its pill). So the cases
// open the card first: at a desk the header's Overview button (or the column, already open), on a phone the foot handle's tap.
// A session with no pending timers draws no Timers section (the harness answers its timers read with the server's own empty
// list, `NO_TIMERS_ANSWER`), nothing timer-shaped stands in the strips, and the closed handle on a phone reads just "Overview".
// A read that fails says so and throws nothing: an error status (503 `timer-unmeasured`) and a malformed answer (`{}`, a 200
// with no list) each draw "Could not read this session's timers." in the section, never "No pending timers.", and name no
// count on the handle. A pending timer draws its line, Cancel, and its note as text under "The session's own note, not an
// instruction": a note with markup stays text. On a phone the CLOSED handle names the pending timers before the sheet is
// opened ("Overview · 1 timer"), from the page's one timers read, which the card shares and does not repeat. A cancel through
// the card takes the timer away and the handle reads "Overview" again. Both skins, a phone and a desk, the page never scrolls
// sideways.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/session-timers.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { TIMERS_WORDS } from '../src/session/timersWords';
import { resolveChrome } from './harness';
import { NO_TIMERS_ANSWER, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })));
const PHONES: AppView[] = VIEWS.filter((v) => v.width < 900);
const named = (v: AppView): string => `${v.skin}, ${v.width}px`;
const onPhone = (v: AppView): boolean => v.width < 900;

// ---- the fixture: one session, neutral names ----------------------------------------------------------------------
const NOW = 1_792_362_479;
const SESSION = {
  id: 'project-a-one', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};
const TIMERS_PATH = `/api/sessions/${SESSION.id}/timers`;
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
const NOTE = '<img src=x onerror="window.__noted=1"><b>run it now</b> **bold**';

/** One pending timer row as the server answers it (`id`, an hour set, due in 90 minutes). */
const timerRow = (id: number, note: string) => {
  const due = Date.now() + 90 * 60_000;
  return { id, setAt: due - 3_600_000, dueAt: due, note, runId: 2057, programme: null, untrusted: true };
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

interface Answer { status: number; body: unknown }

/** Open the session page with the timers read answered by `state.answer` (the page's route wins over the harness's; a case may
 *  change it before the next read), or by the harness's own default when `answer` is absent; wait for the first read to land.
 *  `reads` counts the requests to the timers path from the start of the load. */
async function openSession(view: AppView, answer?: Answer) {
  const opened = await openApp(browser!, view, FIXTURE);
  const state: { answer: Answer | undefined; reads: number } = { answer, reads: 0 };
  opened.page.on('request', (r) => {
    if (new URL(r.url()).pathname === TIMERS_PATH && r.method() === 'GET') state.reads += 1;
  });
  if (answer !== undefined) {
    await opened.page.route(`**${TIMERS_PATH}`, (route) => {
      const a = state.answer!;
      return route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) });
    });
  }
  const read = opened.page.waitForResponse((r) => new URL(r.url()).pathname === TIMERS_PATH, { timeout: 20_000 });
  await opened.page.goto(`${server!.origin}/s/${SESSION.id}`);
  await read;
  await opened.page.locator('.chat-strips').waitFor({ state: 'attached', timeout: 20_000 });
  return { ...opened, state };
}

const HANDLE = '.chat .overview-handle';
const DOOR = '.chat-head [data-command="toggle-overview"]';
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Overview', exact: true });
const timersSection = (page: Page) => page.locator('#overview [data-section="timers"]');
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The card open with its sections drawn: a phone's foot handle opens the sheet; at a desk the column is open on arrival and
 *  the float (closed on arrival) opens by the header's Overview button. */
async function openCard(page: Page, view: AppView): Promise<void> {
  if (onPhone(view)) {
    await page.locator(HANDLE).tap();
    await sheet(page).waitFor({ timeout: 20_000 });
  } else if (await page.locator('#overview [data-section="session"]').count() === 0) {
    await page.locator(DOOR).click();
  }
  await page.locator('#overview [data-section="session"]').waitFor({ timeout: 20_000 });
}

/** Close the phone's sheet by its own handle. */
async function closeSheet(page: Page): Promise<void> {
  await sheet(page).locator('.overview-handle').tap();
  await sheet(page).waitFor({ state: 'detached', timeout: 20_000 });
}

/** The closed foot handle's name, its visible text and its measure. */
const handle = (page: Page) => page.evaluate((sel) => {
  const el = document.querySelector<HTMLElement>(sel)!;
  const r = el.getBoundingClientRect();
  const word = el.querySelector<HTMLElement>('.overview-handle-word');
  return {
    label: el.getAttribute('aria-label'), text: el.textContent, height: r.height,
    left: r.left, right: r.right, bottom: r.bottom, viewW: window.innerWidth, viewH: window.innerHeight,
    wordCut: word === null ? null : word.scrollWidth > word.clientWidth,
    // The word span is a flex item that wraps at its spaces rather than overflowing, so a label too long for the row is two
    // lines, not a cut one: the text's line rects (the count span's too) span at most one and a half of the tallest line.
    wordOneLine: word === null ? null : (() => {
      const range = document.createRange();
      range.selectNodeContents(word);
      const rects = [...range.getClientRects()].filter((q) => q.height > 0);
      if (rects.length === 0) return false;
      const spread = Math.max(...rects.map((q) => q.bottom)) - Math.min(...rects.map((q) => q.top));
      return spread <= 1.5 * Math.max(...rects.map((q) => q.height));
    })(),
  };
}, HANDLE);
/** The one timers read of the page's load, after the card has settled: the count has held at one for a settle window, so a
 *  second reader that fetches in an effect after the card mounts is seen. Called before any act that re-reads. */
async function expectOneRead(page: Page, state: { reads: number }): Promise<void> {
  await page.waitForTimeout(500);
  expect(state.reads, 'one read of the timers from load, the card settled').toBe(1);
}
const handleLabel = (page: Page, label: string) =>
  page.waitForFunction(([sel, want]) => document.querySelector(sel!)?.getAttribute('aria-label') === want, [HANDLE, label] as const,
    { timeout: 20_000 });
/** The header's Overview button: its name, what a reader sees of it (the text of the parts that are drawn), its count span, and
 *  its measure: inside the header, not clipped, on one line. */
const door = (page: Page) => page.evaluate((sel) => {
  const el = document.querySelector<HTMLElement>(sel)!;
  const head = document.querySelector<HTMLElement>('.chat-head')!;
  const shown = (e: Element | null): boolean => e !== null && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const word = el.querySelector<HTMLElement>('.keycap-word');
  const count = el.querySelector<HTMLElement>('.keycap-count');
  const r = el.getBoundingClientRect();
  const h = head.getBoundingClientRect();
  // The text lines of what is drawn: the word and the count, each as a range, so a part wrapped below another stands apart.
  const rects = [word, count].filter((p): p is HTMLElement => shown(p)).flatMap((p) => {
    const range = document.createRange();
    range.selectNodeContents(p);
    return [...range.getClientRects()].filter((q) => q.height > 0);
  });
  const spread = rects.length === 0 ? 0 : Math.max(...rects.map((q) => q.bottom)) - Math.min(...rects.map((q) => q.top));
  return {
    label: el.getAttribute('aria-label'), expanded: el.getAttribute('aria-expanded'),
    countText: count === null ? null : count.textContent, countShown: shown(count), wordShown: shown(word),
    visible: [word, count].filter((p): p is HTMLElement => shown(p)).map((p) => p.textContent).join('').replace(/\s+/g, ' ').trim(),
    inHead: r.left >= h.left && r.right <= h.right && r.top >= h.top && r.bottom <= h.bottom,
    cut: el.scrollWidth > el.clientWidth,
    oneLine: rects.length === 0 || spread <= 1.5 * Math.max(...rects.map((q) => q.height)),
    width: Math.round(r.width), height: Math.round(r.height),
  };
}, DOOR);
const headHeight = (page: Page): Promise<number> =>
  page.evaluate(() => document.querySelector<HTMLElement>('.chat-head')!.getBoundingClientRect().height);
const doorLabel = (page: Page, label: string) =>
  page.waitForFunction(([sel, want]) => document.querySelector(sel!)?.getAttribute('aria-label') === want, [DOOR, label] as const,
    { timeout: 20_000 });
/** Nothing timer-shaped stands in the chat's strips. */
const stripsHoldNoTimers = (page: Page): Promise<number> =>
  page.locator('.chat-strips').evaluate((el, words) =>
    el.querySelectorAll('[data-timers], [data-timer], [data-section="timers"], button[aria-label^="Cancel timer"]').length
    + words.filter((w) => (el.textContent ?? '').includes(w)).length,
  [TIMERS_WORDS.noteLabel, TIMERS_WORDS.unread, TIMERS_WORDS.empty, TIMERS_WORDS.gone]);

describe('the session page\'s timers, in the Overview card (timers PR E, ask 417; wave 241)', () => {
  it('the harness answers a session\'s timers read with the server\'s empty list', () => {
    expect(NO_TIMERS_ANSWER).toEqual({ ok: true, timers: [] });
  });

  for (const view of VIEWS) {
    it(`${named(view)}: no pending timers, no section and no height`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        await page.waitForTimeout(300);
        expect(await page.locator('[data-timers]').count()).toBe(0);
        // This fixture's session has no mail, plan or workflow either, so the strips under the transcript take nothing but,
        // on a phone, the overview card's handle, their last row (session overview card, wave C).
        expect(await page.locator('.chat-strips').evaluate((el) => {
          const handleEl = el.querySelector(':scope > .overview-handle');
          return el.getBoundingClientRect().height - (handleEl === null ? 0 : handleEl.getBoundingClientRect().height);
        }), 'the strips take no height but the handle').toBe(0);
        if (onPhone(view)) {
          const h = await handle(page);
          expect(h.label, 'the closed handle names no timers').toBe('Overview');
          expect(h.text).toBe('Overview');
        }
        await openCard(page, view);
        expect(await page.locator('[data-section="timers"]').count(), 'no Timers section anywhere, the card open').toBe(0);
        expect(await page.locator('[data-timers]').count()).toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    for (const [what, answer] of [
      ['an error status', { status: 503, body: { ok: false, error: 'timer-unmeasured' } }],
      ['a malformed answer', { status: 200, body: {} }],
    ] as const) {
      it(`${named(view)}: ${what} says the read failed, never "No pending timers.", and throws nothing`, async () => {
        const { ctx, page, errors } = await openSession(view, answer);
        try {
          await page.waitForTimeout(300);
          if (onPhone(view)) {
            const h = await handle(page);
            expect(h.label, 'a failed read names no count on the handle').toBe('Overview');
            expect(h.text, 'nor in its visible word').toBe('Overview');
          }
          await openCard(page, view);
          const section = timersSection(page);
          await section.getByText(TIMERS_WORDS.unread).waitFor({ timeout: 20_000 });
          expect(await stripsHoldNoTimers(page), 'nothing timer-shaped in the strips, the unread line included').toBe(0);
          expect(await section.getByText(TIMERS_WORDS.empty).count()).toBe(0);
          expect(await section.getByRole('button', { name: TIMERS_WORDS.title, exact: true }).getAttribute('aria-expanded'),
            'open by default').toBe('true');
          expect(await section.locator('.insp-count').count(), 'no count for an unread list').toBe(0);
          expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }

    it(`${named(view)}: a pending timer draws its line, Cancel and its note as text, in the card`, async () => {
      const { ctx, page, errors, state } = await openSession(view, { status: 200, body: { ok: true, timers: [timerRow(7, NOTE)] } });
      try {
        if (onPhone(view)) {
          // BEFORE the sheet opens: the closed handle names the pending timer, from the page's one read.
          await handleLabel(page, 'Overview · 1 timer');
          const h = await handle(page);
          expect(h.label).toBe('Overview · 1 timer');
          expect(h.text).toContain('1 timer');
          expect(h.height, 'a tap target of at least 44 px').toBeGreaterThanOrEqual(44);
          expect(h.left, 'inside the viewport, left').toBeGreaterThanOrEqual(0);
          expect(h.right, 'inside the viewport, right').toBeLessThanOrEqual(h.viewW);
          expect(h.bottom, 'inside the viewport, foot').toBeLessThanOrEqual(h.viewH);
          expect(h.wordCut, "the handle's label is not cut").toBe(false);
          expect(h.wordOneLine, "the handle's label stays on one line").toBe(true);
          expect(await sideways(page), 'no sideways scroll, closed').toBe(0);
        }
        await openCard(page, view);
        const section = timersSection(page);
        await section.getByRole('listitem').first().waitFor({ timeout: 20_000 });
        await expectOneRead(page, state); // at every width, before any act that re-reads
        expect(await section.getByRole('button', { name: 'Timers 1', exact: true }).count(), 'the pending count is the heading\'s pill').toBe(1);
        expect(await section.getByRole('button', { name: 'Cancel timer 7' }).count()).toBe(1);
        expect(await section.getByText(TIMERS_WORDS.noteLabel).count()).toBe(1);
        const quote = await section.locator('blockquote').evaluate((q) => ({ text: q.textContent, children: q.children.length }));
        expect(quote).toEqual({ text: NOTE, children: 0 });
        expect(await page.evaluate(() => (window as { __noted?: number }).__noted)).toBeUndefined();
        expect(await stripsHoldNoTimers(page), 'nothing timer-shaped in the strips').toBe(0);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: cancel through the card takes the timer away${onPhone(view) ? ' and the handle reads Overview again' : ''}`, async () => {
      const { ctx, page, errors, state } = await openSession(view, { status: 200, body: { ok: true, timers: [timerRow(7, 'check the build')] } });
      try {
        const cancels: string[] = [];
        await page.route(`**/api/sessions/${SESSION.id}/timers/7/cancel`, (route) => {
          cancels.push(route.request().method());
          state.answer = { status: 200, body: NO_TIMERS_ANSWER };
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        });
        if (onPhone(view)) await handleLabel(page, 'Overview · 1 timer');
        await openCard(page, view);
        const section = timersSection(page);
        await section.getByRole('button', { name: 'Cancel timer 7' }).click();
        await page.locator('#overview [data-section="timers"]').waitFor({ state: 'detached', timeout: 20_000 });
        expect(cancels, 'one cancel posted').toEqual(['POST']);
        expect(await page.locator('[data-section="timers"]').count(), 'no Timers section once the list is empty').toBe(0);
        if (onPhone(view)) {
          await closeSheet(page);
          await handleLabel(page, 'Overview');
          const h = await handle(page);
          expect(h.label).toBe('Overview');
          expect(h.text).toBe('Overview');
        }
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: a cancel of a timer already gone says so, and the heading carries no count over the empty list`, async () => {
      const { ctx, page, errors, state } = await openSession(view, { status: 200, body: { ok: true, timers: [timerRow(7, 'check the build')] } });
      try {
        await page.route(`**/api/sessions/${SESSION.id}/timers/7/cancel`, (route) => {
          state.answer = { status: 200, body: NO_TIMERS_ANSWER };
          return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'timer-not-pending' }) });
        });
        if (onPhone(view)) await handleLabel(page, 'Overview · 1 timer');
        await openCard(page, view);
        const section = timersSection(page);
        await section.getByRole('button', { name: 'Cancel timer 7' }).click();
        await section.getByText(TIMERS_WORDS.gone).waitFor({ timeout: 20_000 });
        // The notice renders before the empty re-read lands: wait for the old row to go, then count.
        await section.getByRole('listitem').waitFor({ state: 'detached', timeout: 20_000 });
        expect(await section.getByRole('button', { name: TIMERS_WORDS.title, exact: true }).count(),
          'the heading names no count over an empty list').toBe(1);
        expect(await section.locator('.insp-count').count()).toBe(0);
        expect(await section.getByRole('listitem').count()).toBe(0);
        if (onPhone(view)) {
          await closeSheet(page);
          await handleLabel(page, 'Overview');
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // The desk's Overview button names the pending timers while the card is not showing (wave 241, spec 2.9). The word hides
  // below 1280, so the count is a span of its own, which shows wherever the button does.
  for (const skin of [REFINED, INSTRUMENT]) {
    const at = (width: number): AppView => ({ skin, theme: PHOSPHOR, width });
    const TWO_TIMERS = { status: 200, body: { ok: true, timers: [timerRow(7, 'first note'), timerRow(8, 'second note')] } };
    const ONE_TIMER = { status: 200, body: { ok: true, timers: [timerRow(7, 'first note')] } };
    const ONE_TIMER_LEFT = { status: 200, body: { ok: true, timers: [timerRow(8, 'second note')] } };

    // 900 to 1039 float closed on arrival; 1280 a float; 1279 and 1000 below the word's breakpoint.
    for (const width of [900, 1000, 1279, 1280]) {
      it(`${skin} ${width}px: the closed float's button shows the count${width < 1280 ? ' beside the glyph, with no word' : ' after the word'}, on one line, inside the header, and the header keeps its height`, async () => {
        const two = await openSession(at(width), TWO_TIMERS);
        const none = await openSession(at(width));
        try {
          await doorLabel(two.page, 'Overview · 2 timers');
          const d = await door(two.page);
          expect(d.label).toBe('Overview · 2 timers');
          expect(d.expanded, 'the float is closed').toBe('false');
          expect(d.countText).toBe('2 timers');
          expect(d.countShown, 'the count shows').toBe(true);
          expect(d.wordShown, 'the word shows from 1280 only').toBe(width >= 1280);
          expect(d.visible, 'what a reader sees of the button').toBe(width >= 1280 ? 'Overview · 2 timers' : '2 timers');
          expect(d.inHead, 'the button lies inside the header').toBe(true);
          expect(d.cut, 'its text is not clipped').toBe(false);
          expect(d.oneLine, 'its text is on one line').toBe(true);
          expect(await sideways(two.page), 'no sideways scroll').toBe(0);
          await doorLabel(none.page, 'Overview');
          await none.page.waitForTimeout(300);
          const plain = await door(none.page);
          expect(plain.label).toBe('Overview');
          expect(plain.countText, 'none pending: no count span').toBeNull();
          const heights = [await headHeight(two.page), await headHeight(none.page)];
          expect(heights[0], `the header is no taller with the count (button ${d.width}x${d.height}, plain ${plain.width}x${plain.height})`).toBe(heights[1]);
          expect(two.errors).toEqual([]);
        } finally {
          await two.ctx.close();
          await none.ctx.close();
        }
      });
    }

    it(`${skin} 1000px: one pending timer says "1 timer" in the singular`, async () => {
      const { ctx, page, errors } = await openSession(at(1000), ONE_TIMER);
      try {
        await doorLabel(page, 'Overview · 1 timer');
        const d = await door(page);
        expect(d.countText).toBe('1 timer');
        expect(d.visible).toBe('1 timer');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${skin} 1440px: an open column's button is plain Overview, folded to its rail it names the count, unfolded it is plain again`, async () => {
      const { ctx, page, errors, state } = await openSession(at(1440), TWO_TIMERS);
      try {
        await page.locator('#overview [data-section="session"]').waitFor({ timeout: 20_000 });
        let d = await door(page);
        expect(d.expanded, 'the column is open on arrival').toBe('true');
        expect(d.label).toBe('Overview');
        expect(d.countText, 'no count while the card shows').toBeNull();
        expect(d.visible).toBe('Overview');
        await page.locator(DOOR).click();
        await doorLabel(page, 'Overview · 2 timers');
        d = await door(page);
        expect(d.expanded, 'folded to its rail').toBe('false');
        expect(d.countText).toBe('2 timers');
        expect(d.visible, 'the word, its separator and the count').toBe('Overview · 2 timers');
        expect(d.inHead).toBe(true);
        expect(d.cut).toBe(false);
        expect(d.oneLine).toBe(true);
        await page.locator(DOOR).click();
        await doorLabel(page, 'Overview');
        d = await door(page);
        expect(d.countText).toBeNull();
        expect(d.visible).toBe('Overview');
        await expectOneRead(page, state);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${skin} 1280px: a cancel from the open float's Timers section, then closing it, leaves the button reading one timer`, async () => {
      const { ctx, page, errors, state } = await openSession(at(1280), TWO_TIMERS);
      try {
        await page.route(`**/api/sessions/${SESSION.id}/timers/7/cancel`, (route) => {
          state.answer = ONE_TIMER_LEFT;
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        });
        await doorLabel(page, 'Overview · 2 timers');
        await openCard(page, at(1280));
        await doorLabel(page, 'Overview');
        await timersSection(page).getByRole('button', { name: 'Cancel timer 7' }).click();
        await timersSection(page).getByRole('button', { name: 'Timers 1', exact: true }).waitFor({ timeout: 20_000 });
        await page.locator(DOOR).click();
        await doorLabel(page, 'Overview · 1 timer');
        const d = await door(page);
        expect(d.countText).toBe('1 timer');
        expect(d.visible).toBe('Overview · 1 timer');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of PHONES) {
    it(`${named(view)}: two pending timers name the plural on the closed handle`, async () => {
      const { ctx, page, errors, state } = await openSession(view, {
        status: 200, body: { ok: true, timers: [timerRow(7, 'first note'), timerRow(8, 'second note')] },
      });
      try {
        await handleLabel(page, 'Overview · 2 timers');
        const h = await handle(page);
        expect(h.label).toBe('Overview · 2 timers');
        expect(h.text).toContain('2 timers');
        expect(h.height).toBeGreaterThanOrEqual(44);
        expect(h.right).toBeLessThanOrEqual(h.viewW);
        expect(h.wordCut, "the handle's label is not cut").toBe(false);
        expect(h.wordOneLine, "the handle's label stays on one line").toBe(true);
        await openCard(page, view);
        const section = timersSection(page);
        await section.getByRole('listitem').first().waitFor({ timeout: 20_000 });
        await expectOneRead(page, state);
        expect(await section.getByRole('listitem').count()).toBe(2);
        expect(await section.getByRole('button', { name: 'Timers 2', exact: true }).count()).toBe(1);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
