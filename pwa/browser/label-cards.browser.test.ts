// The label cards on Waiting on you in a real Chrome (Overlord W2, the label queue, the console piece): the section follows the
// operator's own items and is collapsed behind them, one tap answers, a refusal says why, and at 360 px, in both skins and both
// themes, the opened section, its cards and their answer buttons fit without sideways scroll, every button meets the tap floor
// and nothing is cut. jsdom lays nothing out, so what fits is measured here, over the production build. Names are neutral: the
// repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/label-cards.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const NOW = Date.now();
const MIN = 60_000;
/** An unbroken token, longer than a phone is wide: a rule that loses its wrapping lets it run past its box. */
const TOKEN = `sha256:${'0123456789abcdef'.repeat(6)}`;
const LONG_OPTION = 'The programme that already holds the request and its follow-up work, so nothing is handed over twice';

const card = (id: number, over: object = {}): object => ({
  id, row: 'relay.method', question: `Was relaying request ${id} this way the right call?`,
  fields: [
    { name: 'Request', quoted: true, text: `Please look at the failing build at ${TOKEN} before the next wave starts, and say what broke.` },
    { name: 'Sessions', quoted: false, text: ['lane-a-worker', 'lane-b-reviewer', 'lane-a-coordinator'] },
  ],
  answers: ['yes', 'no', 'not-sure'], pickedAt: NOW - 30 * MIN, week: '2026-W48', ...over,
});
const CHOICE = card(2, {
  row: 'programme.pick', question: 'Which programme should take this request?',
  answers: [{ option: LONG_OPTION }, { option: 'prog-b' }, 'none', 'not-sure'],
});
const labels = (cards: readonly object[], open = cards.length): object => ({
  ok: true, cards, open, heldBack: 0, pickedThisWeek: cards.length, week: '2026-W48', skipped: { absent: 0, unmeasured: 0, noReader: 0 },
});

const waiting = {
  items: [{ id: 1, program: 'prog-a', runId: null, kind: 'do', title: 'A blocking thing', why: 'A plain sentence.', how: ['Open Settings.'],
    options: null, recommended: null, recommendedWhy: null, neededBy: 'blocking', soonLabel: null, state: 'open', stale: false,
    raisedAt: NOW - 20 * MIN, tickedAt: null, closedAt: null, answer: null, note: null, secretSlot: null, secretSet: null,
    history: [{ at: NOW - 20 * MIN, act: 'raise', note: null }] }],
  cleared: [], goals: [],
};
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/runs': [], '/api/claims': [], '/api/waiting': { ok: true, waiting },
  },
  fleetFrames: [{ type: 'fleet', sessions: [] }, { type: 'runs', runs: [] }, { type: 'waiting', waiting }],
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

interface Doors { readonly posts: { path: string; body: unknown }[]; reads: number }

/** The two label doors, answered by the case: each read takes the next answer (the last repeats), each answer `answer(path)`. */
async function labelDoors(ctx: BrowserContext, reads: readonly object[], answer: (path: string) => { status: number; body: unknown }): Promise<Doors> {
  const doors: Doors = { posts: [], reads: 0 };
  // Registered after the harness's own `/api` route, so it answers first for these two paths.
  await ctx.route((url) => url.pathname === '/api/labels' || url.pathname.startsWith('/api/labels/'), async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'POST') {
      doors.posts.push({ path, body: req.postDataJSON() as unknown });
      const a = answer(path);
      await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) });
      return;
    }
    const body = reads[Math.min(doors.reads, reads.length - 1)];
    doors.reads += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return doors;
}

const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Whether every element the selector matches lies inside the viewport's width, has a box, and shows its whole text. */
const allFit = (page: Page, selector: string): Promise<string[]> => page.evaluate((sel) => {
  const bad: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const r = el.getBoundingClientRect();
    const k = getComputedStyle(el);
    if (r.width <= 0 || r.left < -0.5 || r.right > innerWidth + 0.5) bad.push(`${sel} outside: ${el.textContent}`);
    if (k.textOverflow === 'ellipsis' || el.scrollWidth > el.clientWidth + 1) bad.push(`${sel} cut: ${el.textContent}`);
  }
  return bad;
}, selector);

/** The answer buttons whose box is below the tap floor (the token's own value, read from the page). */
const belowFloor = (page: Page): Promise<string[]> => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.height = 'var(--tap-min)';
  document.body.appendChild(probe);
  const floor = probe.getBoundingClientRect().height;
  probe.remove();
  return [...document.querySelectorAll<HTMLElement>('.lq-answer, .lq-sum')]
    .filter((b) => b.getBoundingClientRect().height + 0.5 < floor).map((b) => `${b.textContent} ${b.getBoundingClientRect().height} < ${floor}`);
});

describe.each([REFINED, INSTRUMENT])('the label cards in %s', (skin) => {
  for (const theme of ['light', PHOSPHOR]) {
    it(`at 360 in ${theme}: after the items, collapsed, and when opened the cards and their buttons fit and meet the tap floor`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme, width: 360 }, FIXTURE);
      try {
        await labelDoors(ctx, [labels([card(1), CHOICE])], () => ({ status: 200, body: { ok: true, changed: true } }));
        await page.goto(`${server!.origin}/waiting`);
        await page.waitForSelector('.lq', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        expect(await page.evaluate(() => {
          const item = document.querySelector('[data-item="1"]');
          const sec = document.querySelector('.lq');
          return item !== null && sec !== null && (item.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        }), 'the section follows the item').toBe(true);
        expect(await page.evaluate(() => (document.querySelector('.lq') as HTMLDetailsElement).open), 'collapsed behind the item').toBe(false);
        expect(await page.textContent('.lq-sum')).toBe('Help The Overlord learn (2)');
        await page.click('.lq-sum');
        await page.waitForSelector('[data-card="2"] .lq-answer', { state: 'visible' });
        expect(await sideways(page), 'sideways scroll with the section open').toBe(0);
        const bad = [
          ...await allFit(page, '.lq-card'), ...await allFit(page, '.lq-answer'), ...await allFit(page, '.lq-q'), ...await allFit(page, '.lq-quote'),
        ];
        expect(bad).toEqual([]);
        expect(await belowFloor(page)).toEqual([]);
        expect(await page.locator('[data-card="2"] .lq-answer').allTextContents()).toEqual([LONG_OPTION, 'prog-b', 'None of these', 'Not sure']);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe('answering in a real Chrome', () => {
  it('one tap answers: one request with the answer, and the card leaves', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 360 }, FIXTURE);
    try {
      const doors = await labelDoors(ctx, [labels([card(1), card(3)]), labels([card(3)])], () => ({ status: 200, body: { ok: true, changed: true } }));
      await page.goto(`${server!.origin}/waiting`);
      await page.waitForSelector('.lq', { timeout: 20_000 });
      await page.click('.lq-sum');
      await page.locator('[data-card="1"] .lq-answer[data-answer="yes"]').click();
      await page.waitForSelector('[data-card="1"]', { state: 'detached', timeout: 20_000 });
      expect(doors.posts).toEqual([{ path: '/api/labels/1', body: { answer: 'yes' } }]);
      await page.waitForFunction(() => document.querySelector('.lq-sum')?.textContent === 'Help The Overlord learn (1)');
      expect(await page.locator('[data-card="3"]').count()).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

  it('a refusal says why: row-changed removes the card with its sentence, write-failed keeps the card and says so on it', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: PHOSPHOR, width: 360 }, FIXTURE);
    try {
      // The read after the answer no longer lists card 1, as the server's would not. It carries one unmeasured card, so its quiet
      // sentence on screen shows that read has landed.
      const after = { ...labels([card(3)]), open: 2, skipped: { absent: 0, unmeasured: 1, noReader: 0 } };
      const doors = await labelDoors(ctx, [labels([card(1), card(3)]), after], (path) => (path.endsWith('/1')
        ? { status: 409, body: { ok: false, error: 'row-changed' } }
        : { status: 503, body: { ok: false, error: 'write-failed' } }));
      await page.goto(`${server!.origin}/waiting`);
      await page.waitForSelector('.lq', { timeout: 20_000 });
      await page.click('.lq-sum');
      const readsBefore = doors.reads;
      await page.locator('[data-card="1"] .lq-answer[data-answer="no"]').click();
      await page.waitForSelector('[data-card="1"]', { state: 'detached', timeout: 20_000 });
      // After the read the answer started has landed, card 1 is still gone and its sentence still stands.
      await expect.poll(() => doors.reads, { timeout: 20_000 }).toBeGreaterThan(readsBefore);
      await page.waitForSelector('.lq-more', { timeout: 20_000 });
      expect(await page.textContent('.lq-more')).toBe('1 card could not be read just now. It comes back on a later read.');
      expect(await page.textContent('.lq-sum')).toBe('Help The Overlord learn (2)');
      expect(await page.locator('[data-card="1"]').count()).toBe(0);
      expect(await page.textContent('.lq-gone')).toBe('This card was withdrawn: its question was switched off or changed.');
      await page.locator('[data-card="3"] .lq-answer[data-answer="yes"]').click();
      await page.waitForSelector('[data-card="3"] .lq-note', { timeout: 20_000 });
      expect(await page.textContent('[data-card="3"] .lq-note')).toBe('The server could not save the answer. Try again.');
      expect(await page.locator('[data-card="3"] .lq-answer').evaluateAll((bs) => bs.every((b) => !(b as HTMLButtonElement).disabled))).toBe(true);
      expect(await sideways(page)).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
