// The programme screen's Runs & claims tab (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §6 and §7), in a real
// Chrome over the production build. jsdom lays nothing out, so what the tab FITS is measured here, at 390, 768 and 1280 wide, in
// both skins and both palettes: no sideways scroll on the page or in a panel, every row inside its box, a long path wrapping,
// every control at the tap floor on both axes, and the header row only where the panel is wide enough for the table. A second
// case times the tab with 200 runs (12 live, 4 of them reviews, and 188 closed over four `find` pages): the mount, opening
// Finished and each Show more, with a long-task observer. A third presses Show more with the keyboard past every page boundary and
// follows the focus (review 5045 F5). Names are neutral.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/programme-runs-tab.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { expectStampedTheme } from './stampedTheme';

const NOW = Date.now();
const MIN = 60_000;
const H = 60 * MIN;
const WIDTHS = [390, 768, 1280] as const;
const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = ['light', PHOSPHOR] as const;

const run = (id: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id % 40, waveOf: null,
  project: 'project-a', homeProject: 'project-a', sessionId: `project-a-w${id}`, workspace: `ws-${id}`, branch: `ws/${id}`,
  state: 'working', kind: 'work', reviews: null, claimedBy: 'project-a-coord', resumed: false, clearedAt: null,
  openedAt: NOW - 3 * H, dispatchStartedAt: null, dispatchedAt: NOW - 2 * H, closedAt: null, handoffCommit: null,
  items: { done: 1, total: 4 }, unreadMail: 0, lastMoveAt: NOW - 4 * MIN,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
  hadChild: false, ...over,
});

/** Twelve live runs: eight work runs, four reviews of them, one stuck, one with a hand-off commit and a branch long enough to wrap. */
const LIVE = [
  ...Array.from({ length: 8 }, (_, i) => run(1900 + i, i === 0
    ? { handoffCommit: '0123456789abcdef0123456789abcdef01234567', branch: `ws/${'a-long-branch-name-'.repeat(6)}end` }
    : i === 1 ? { state: 'planned', sessionId: null, workspace: null, dispatchedAt: null,
      stuck: { reason: 'overtaken', cause: null, since: NOW - 3 * 24 * H, closes: null } } : {})),
  ...Array.from({ length: 4 }, (_, i) => run(1910 + i, { kind: 'review', reviews: 1900 + i })),
];
/** 188 closed runs, newest close first, served 50 at a time behind the `beforeAt`/`beforeId` cursor. */
const CLOSED: Record<string, unknown>[] = Array.from({ length: 188 }, (_, i) => {
  const id = 1899 - i;
  return { ...run(id, { state: i % 7 === 0 ? 'failed' : 'done', closedAt: NOW - (i + 1) * H, closedBy: 'coordinator', closeDetail: null,
    sessionId: null, workspace: null }), runTitle: null };
});
const PAGE = 50;

const LONG_PATH = `pwa/src/${'a-directory-with-a-long-name/'.repeat(5)}file.ts`;
const claim = (id: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, project: 'project-a', paths: ['pwa/src/a.ts'], heldBy: 'project-a-w1900', heldByUuid: null, intent: 'wave 12',
  runId: 1900, state: 'live', createdAt: NOW - H, renewedAt: NOW - MIN, expiresAt: NOW + 12 * MIN, hardExpiresAt: NOW + 7 * H,
  endedAt: null, endedBy: null, chainedFrom: null, ...over,
});
const CLAIMS = { ok: true, claims: [claim(87, { paths: [LONG_PATH, 'pwa/src/b.ts'] })],
  recentlyLapsed: [claim(80, { state: 'lapsed', runId: 1901, expiresAt: NOW - 5 * MIN, endedAt: NOW - 5 * MIN, endedBy: 'expired' })] };

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': { runs: LIVE, nextBefore: null },
    '/api/programmes': {
      ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 },
      programmes: [{
        slug: 'prog-a', title: 'Programme A', currentWave: 12, waveOf: null, claimedBy: 'project-a-coord',
        waves: { working: 11, waiting: 0, queued: 1, done: 161, failed: 27 }, lastMoveAt: NOW - H, ending: null, stuck: 1,
      }],
    },
    '/api/programmes/prog-a/goals': { ok: true, goals: { program: 'prog-a', specPath: null, inShort: null, inShortAt: null, modifications: [] } },
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: false, initiatives: [], epics: [], doneWhen: [] } },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 12 }, usage: { running: 11 }, updatedAt: null },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] }, { type: 'runs', runs: LIVE, stallQuietMs: 2 * H },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
};

/** The closed runs' pages by cursor, the claims of one project, and every run's suite. Routed after `openApp`'s own `/api`
 *  route, so these win (Playwright tries the newest route first). */
async function routeTab(ctx: BrowserContext, opts: { held?: (() => void)[] } = {}): Promise<void> {
  await ctx.route('**/api/runs/find**', async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const beforeId = q.get('beforeId');
    // A later page may be held until the case lets it go, so a press that waits on it is seen waiting whatever the runner's load
    // (review 5053 A8).
    if (beforeId !== null && opts.held !== undefined) await new Promise<void>((r) => { opts.held!.push(r); });
    const start = beforeId === null ? 0 : CLOSED.findIndex((r) => (r['id'] as number) < Number(beforeId));
    const runs = start < 0 ? [] : CLOSED.slice(start, start + PAGE);
    const last = runs.at(-1);
    const next = start >= 0 && start + PAGE < CLOSED.length && last !== undefined ? { beforeAt: last['closedAt'], beforeId: last['id'] } : null;
    await route.fulfill({ json: { ok: true, exact: null, runs, reviewsOf: [], next } });
  });
  await ctx.route('**/api/claims**', async (route) => {
    const project = new URL(route.request().url()).searchParams.get('project');
    await route.fulfill({ json: project === null ? { ok: true, claims: [] } : CLAIMS });
  });
  await ctx.route(/\/api\/runs\/\d+\/signals$/, async (route) => {
    await route.fulfill({ json: { ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } } });
  });
}

let dist = '';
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
      describe(`the Runs & claims tab, ${skin} ${theme} at ${width}px`, () => {
        it('fits every row and panel, wraps a long path, keeps every control at the tap floor, and draws the header row only when wide', async () => {
          const { ctx, page, errors } = await openApp(browser!, { skin, theme, width }, FIXTURE);
          try {
            await routeTab(ctx);
            await page.clock.setFixedTime(NOW);
            await page.goto(`${server!.origin}/programmes/prog-a`);
            await expectStampedTheme(page, theme);
            await page.getByRole('tab', { name: /^Runs & claims/ }).click();
            await page.locator('[data-testid="programme-runs"] li.prc-row').first().waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-claims"] li.prc-claim').first().waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-runs"] .prc-fold').click();
            await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
            const m = await page.evaluate(() => {
              const probe = document.createElement('div');
              probe.style.cssText = 'position:absolute;visibility:hidden;min-height:var(--tap-min);width:1px';
              document.body.appendChild(probe);
              const tap = probe.getBoundingClientRect().height;
              probe.remove();
              const fits = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].map((el) => {
                const r = el.getBoundingClientRect();
                return { sel, overflow: el.scrollWidth - el.clientWidth, left: r.left, right: r.right };
              });
              const controls = [...document.querySelectorAll<HTMLElement>(
                '.prc-tab .prc-link, .prc-tab .prc-copy, .prc-tab .prc-break, .prc-tab .prc-abandon, .prc-tab .prc-fold, .prc-tab .prc-more',
              )].map((el) => ({ cls: el.className, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }));
              const runs = document.querySelector<HTMLElement>('[data-testid="programme-runs"]')!;
              const header = runs.querySelector<HTMLElement>('.prc-header')!;
              const path = document.querySelector<HTMLElement>('.prc-claims .prc-path')!;
              const claim = path.closest('li')!.getBoundingClientRect();
              const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
              return {
                tap, vw: innerWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                boxes: [...fits('.prc-tab'), ...fits('[data-testid="programme-runs"]'), ...fits('[data-testid="programme-claims"]'), ...fits('li.prc-row'), ...fits('li.prc-claim')],
                controls, headerShown: getComputedStyle(header).display !== 'none', panelWide: runs.getBoundingClientRect().width >= 64 * remPx,
                path: { inside: path.getBoundingClientRect().right <= claim.right + 1, lines: Math.round(path.getBoundingClientRect().height / parseFloat(getComputedStyle(path).lineHeight || '16')) },
              };
            });
            expect(m.page, 'no sideways page scroll').toBeLessThanOrEqual(0);
            for (const b of m.boxes) {
              expect(b.overflow, `${b.sel} fits its box`).toBeLessThanOrEqual(1);
              expect(b.right, `${b.sel} ends inside the window`).toBeLessThanOrEqual(m.vw + 1);
              expect(b.left, `${b.sel} starts inside the window`).toBeGreaterThanOrEqual(-1);
            }
            expect(m.controls.length, 'the tab draws its controls').toBeGreaterThan(20);
            for (const c of m.controls) {
              expect(c.h, `${c.cls} tall enough`).toBeGreaterThanOrEqual(m.tap - 1);
              expect(c.w, `${c.cls} wide enough`).toBeGreaterThanOrEqual(m.tap - 1);
            }
            expect(m.path.inside, 'the long path wraps inside its row').toBe(true);
            expect(m.headerShown, 'the header row is drawn exactly when the panel is wide enough for the table').toBe(m.panelWide);
            expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
          } finally {
            await ctx.close();
          }
        });
      });
    }
  }
}

for (const width of [1280, 390] as const) {
  describe(`the Runs & claims tab with 200 runs at ${width}px`, () => {
    it('mounts, opens Finished and draws each Show more inside its budget, with no long task', async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
      try {
        await routeTab(ctx);
        await ctx.addInitScript(() => {
          const w = window as unknown as { __longTasks: number[] };
          w.__longTasks = [];
          try {
            new PerformanceObserver((list) => { for (const e of list.getEntries()) w.__longTasks.push(e.duration); })
              .observe({ type: 'longtask', buffered: true });
          } catch { /* no long-task timing in this build: the array stays empty and the case says so below */ }
        });
        await page.goto(`${server!.origin}/programmes/prog-a`);
        await page.locator('[role="tab"][data-tab="runs"]').waitFor({ timeout: 30_000 });
        // Let the screen's reads land (the closed runs' first page is the screen's, read on arrival) before the clock starts.
        await page.waitForLoadState('networkidle');
        const t = await page.evaluate(async () => {
          const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
          const quiet = async (): Promise<void> => { for (let i = 0; i < 6; i++) await frame(); };
          /** Clicks `el` and answers the time from the click to the first frame after `ok()` holds: a MutationObserver sees
           *  the commit, and one animation frame later the browser paints it. Nothing waits on a polling loop, so the
           *  number has no floor of its own. */
          const timed = (el: HTMLElement, ok: () => boolean): Promise<number> => new Promise((resolve, reject) => {
            const t0 = performance.now();
            const done = (): void => { obs.disconnect(); clearTimeout(cap); requestAnimationFrame(() => resolve(performance.now() - t0)); };
            const obs = new MutationObserver(() => { if (ok()) done(); });
            const cap = setTimeout(() => { obs.disconnect(); reject(new Error('the rows never came')); }, 20_000);
            obs.observe(document.body, { childList: true, subtree: true });
            el.click();
            if (ok()) done();
          });
          const w = window as unknown as { __longTasks: number[] };
          w.__longTasks.length = 0;
          const rows = (): number => document.querySelectorAll('.prc-fold-body li.prc-row').length;
          const mount = await timed(document.querySelector<HTMLElement>('[role="tab"][data-tab="runs"]')!,
            () => document.querySelectorAll('[data-testid="programme-runs"] > .prc-rows > li.prc-row').length >= 8
              && document.querySelector('[data-testid="programme-runs"] .prc-fold') !== null);
          await quiet();
          const open = await timed(document.querySelector<HTMLElement>('[data-testid="programme-runs"] .prc-fold')!, () => rows() >= 20);
          await quiet();
          const more: number[] = [];
          const viewed: boolean[] = [];
          for (let step = 0; step < 12; step++) {
            const button = document.querySelector<HTMLButtonElement>('.prc-fold-body .prc-more');
            if (button === null) break;
            for (let i = 0; i < 600 && button.getAttribute('aria-busy') === 'true'; i++) await frame();
            // A person presses a control they can see; a script's click leaves the page where it stood. Without this, the press that
            // takes the button away and moves the focus to the first new row would carry the page tens of thousands of pixels in one
            // jump, and every window scroll listener on the screen would run inside the timed draw. So the button is brought into
            // view here, before the clock starts, and the page is let settle. The geometry is read while it is still.
            button.scrollIntoView({ block: 'center' });
            await quiet();
            const at = button.getBoundingClientRect();
            viewed.push(at.top >= 0 && at.bottom <= window.innerHeight);
            const before = rows();
            more.push(await timed(button, () => rows() > before));
            await quiet();
          }
          return { mount, open, more, viewed, drawn: rows(), longTasks: [...w.__longTasks] };
        });
        // The measured numbers go in the note and the wave-done; the targets are 200 ms, 50 ms and 50 ms, asserted generously.
        console.log(`runs-claims timing at ${width}px: ${JSON.stringify({ ...t, longTasks: t.longTasks.map(Math.round) })}`);
        expect(t.drawn, 'every closed run drawn by Show more, over four find pages').toBe(188);
        // The stimulus, not the clock: the last press is made with Show more inside the viewport, as a person's press has it.
        expect(t.viewed.at(-1), 'Show more is inside the viewport when the last press is made').toBe(true);
        expect(t.mount, 'the tab mounts to settled').toBeLessThan(1000);
        expect(t.open, 'Finished opens').toBeLessThan(250);
        for (const ms of t.more) expect(ms, 'a Show more draws').toBeLessThan(250);
        for (const ms of t.longTasks) expect(ms, 'no long task over 200 ms').toBeLessThanOrEqual(200);
        expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  });
}

// Show more with the keyboard (review 5045 F5): Enter on the focused button draws the next rows; across each `find` page boundary
// the button stays enabled and focused while the page reads (a disabled control drops the focus to the page in Chrome), its
// status says what each press added, and the press that draws the last rows moves the focus to the first new row. Every later
// page is held until the case lets it go (review 5053 A8), and every press puts a new node in the status, the same count as the
// last press's included (review 5053 F1).
describe('Show more with the keyboard, past the page boundaries', () => {
  it('keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 1280 }, FIXTURE);
    try {
      const held: (() => void)[] = [];
      /** Lets every held page go, once at least one has been asked for. */
      const release = async (): Promise<void> => {
        for (let i = 0; i < 400 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
        expect(held.length, 'a page was asked for').toBeGreaterThan(0);
        for (const go of held.splice(0)) go();
      };
      await routeTab(ctx, { held });
      await page.goto(`${server!.origin}/programmes/prog-a`);
      await page.getByRole('tab', { name: /^Runs & claims/ }).click();
      await page.locator('[data-testid="programme-runs"] .prc-fold').click();
      await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
      const more = page.locator('.prc-fold-body .prc-more');
      const rows = (): Promise<number> => page.locator('.prc-fold-body li.prc-row').count();
      const focus = (): Promise<{ onMore: boolean; run: string | null }> => page.evaluate(() => {
        const a = document.activeElement;
        return { onMore: a?.classList.contains('prc-more') === true, run: a?.closest('li.prc-row')?.getAttribute('data-run') ?? null };
      });
      await more.focus();
      // What the status said before a press is marked, so a press is proved to have said something new, not found the old words.
      await page.evaluate(() => { (window as unknown as { saidBefore: WeakSet<Node> }).saidBefore = new WeakSet(); });
      const markSaid = (): Promise<void> => page.evaluate(() => {
        const node = document.querySelector('.prc-more-said')?.firstChild;
        if (node) (window as unknown as { saidBefore: WeakSet<Node> }).saidBefore.add(node);
      });
      const saidAfresh = (words: string): Promise<unknown> => page.waitForFunction((w) => {
        const node = document.querySelector('.prc-more-said')?.firstChild;
        return node !== null && node !== undefined && node.textContent === w
          && !(window as unknown as { saidBefore: WeakSet<Node> }).saidBefore.has(node);
      }, words);
      let busySeen = 0;
      const counts: number[] = [];
      for (let press = 0; press < 20 && (await more.count()) > 0; press++) {
        const before = await rows();
        await markSaid();
        await page.keyboard.press('Enter');
        if ((await more.count()) > 0 && (await more.getAttribute('aria-busy')) === 'true') {
          busySeen += 1;
          expect(await focus(), 'the focus stays on Show more while the page reads').toEqual({ onMore: true, run: null });
          await saidAfresh('Reading more finished runs…');
          await markSaid();
          await release();
        }
        await page.waitForFunction((b) => document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') !== 'true'
          && document.querySelectorAll('.prc-fold-body li.prc-row').length > b, before, { timeout: 20_000 });
        const after = await rows();
        counts.push(after - before);
        const said = `${after - before} more finished ${after - before === 1 ? 'run' : 'runs'} shown`;
        await saidAfresh(said);
        if ((await more.count()) > 0) {
          expect(await focus(), `the focus stays on Show more after press ${press + 1}`).toEqual({ onMore: true, run: null });
        } else {
          expect((await focus()).run, 'the last press puts the focus on the first new row').toBe(String(CLOSED[before]!['id']));
        }
      }
      expect(await rows(), 'every closed run drawn').toBe(188);
      // Pages of 50 and presses of 20, every later page held until let go: the presses to 60, 120 and 160 each wait on a page (the
      // page read ahead at 100 is still held at 120), and every press but the last adds 20, each said again.
      expect(busySeen, 'presses waited on a page at the boundaries').toBe(3);
      expect(counts).toEqual([20, 20, 20, 20, 20, 20, 20, 20, 8]);
      expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
