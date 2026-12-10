// The Work map tab with 240 tickets (desktop polish wave 234; plan section 7's "200+ tickets" row; spec 2026-12-03 §3), in a real
// Chrome over the production build, at 1280 and 390. A 240-ticket fixture in 5 phases and 24 epics; each act is read with
// `performance.now()` from the act to the second animation frame after it (the frame the act's render is painted in), with a
// long-task observer running. The plan's targets are a mount under 200 ms and a fold toggle or one typed filter character under
// 50 ms; the assertions are bounded generously so a loaded runner never flakes (mount under 1000 ms, a toggle and a typed character
// under 250 ms, no long task over 200 ms). Each run prints its numbers (`work-tree perf`), which the task note records against the
// targets. The mount is the tab's own: the page opens, Runs & claims is selected, and the act is the tap on the Work map tab.
// Neutral names only: the repository is public.
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/programme-work-tree.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { WORK_GROUPS, type WorkGroup, type WorkMapView } from '../../shared/plan';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const NOW = Date.now();
const DAY = 86_400_000;
const PHASES = 5;
const EPICS = 24;
const TICKETS = 240;
const ZERO = Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
type Item = WorkMapView['items'][number];
const CYCLE: readonly [Item['status'], WorkGroup][] = [
  ['done', 'done'], ['working', 'in-progress'], ['not-started', 'not-started'], ['waiting-on-you', 'waiting-on-you'], ['stuck', 'held'], ['done', 'done'],
];

/** 240 tickets, ten to an epic, the 24 epics spread over the 5 phases in order. */
function bigWork(): WorkMapView {
  const epicOf = (n: number): number => Math.floor(n / (TICKETS / EPICS));
  const phaseOf = (e: number): number => Math.min(PHASES - 1, Math.floor(e / Math.ceil(EPICS / PHASES)));
  const items: Item[] = Array.from({ length: TICKETS }, (_, n) => {
    const [status, group] = CYCLE[n % CYCLE.length]!;
    const e = epicOf(n);
    const p = phaseOf(e);
    return {
      key: `t-${n + 1}`, title: `Ticket ${n + 1}, a title of an ordinary length`, status, group, reason: null,
      epic: { key: `epic-${e + 1}`, title: `Epic ${e + 1}` }, phases: [{ key: `p${p + 1}`, number: p + 1, carriedTo: null, carriedFrom: [] }],
      runId: null, wave: null, doneAt: status === 'done' ? NOW - DAY : null, itemIds: [], lastFailedRunId: null,
    } as never;
  });
  const count = (xs: Item[]): Record<WorkGroup, number> => xs.reduce((c, i) => ({ ...c, [i.group]: c[i.group] + 1 }), { ...ZERO });
  const epics = Array.from({ length: EPICS }, (_, e) => {
    const mine = items.filter((i) => i.epic?.key === `epic-${e + 1}`);
    return {
      key: `epic-${e + 1}`, title: `Epic ${e + 1}`, done: mine.filter((i) => i.status === 'done').length, total: mine.length, url: null, dropped: false,
      checkpointsMet: 0, checkpointsTotal: 0, items: mine.map((i) => i.key), checkpoints: [],
    };
  });
  const phases = Array.from({ length: PHASES }, (_, p) => {
    const mine = items.filter((i) => i.phases[0]!.key === `p${p + 1}`);
    return { key: `p${p + 1}`, number: p + 1, title: `Phase ${p + 1}`, summary: '', finish: null, counts: count(mine), carried: 0, carriedOut: [], wholeEpics: [],
      items: mine.map((i) => i.key) };
  });
  return { source: 'plan', end: null, verdicts: 'read', counts: count(items), items, phases, notInPhase: [], epics, initiatives: [], doneWhen: [], beforePlan: null, runs: null } as never;
}

const WORK = bigWork();
const FIXTURE: AppFixture = {
  api: {
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: WORK },
    '/api/programmes/prog-a/goals': { ok: true, goals: { program: 'prog-a', specPath: null, inShort: null, inShortAt: null, modifications: [] } },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
    '/api/programmes': {
      ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 },
      programmes: [{ slug: 'prog-a', title: 'Programme A', currentWave: 2, waveOf: 5, claimedBy: 'project-a-coord', coordinatorGone: false,
        waves: { working: 0, waiting: 0, queued: 0, done: 1, failed: 0 }, lastMoveAt: NOW - 3_600_000, ending: null }],
    },
    '/api/runs/find': { ok: true, exact: null, runs: [], reviewsOf: [], next: null },
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/feed': { events: [] },
  },
  fleetFrames: [{ type: 'fleet', sessions: [] }, { type: 'runs', runs: [] }, { type: 'coord', coord: { pause: 'clear' } }],
};

const MOUNT_BOUND = 1000;
const ACT_BOUND = 250;
const LONG_TASK_BOUND = 200;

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

type Act = 'open-work-tab' | 'toggle-epic' | 'type-filter';
/** Runs one named act in the page and answers the milliseconds from it to the second frame after it, and the long tasks seen meanwhile. */
const timed = (page: Page, act: Act): Promise<{ ms: number; longTasks: number[] }> => page.evaluate(async (which) => {
  const w = window as unknown as { __longTasks: number[] };
  w.__longTasks.length = 0;
  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
  const find = <T extends Element>(sel: string): T => {
    const el = document.querySelector<T>(sel);
    if (el === null) throw new Error(`no ${sel}`);
    return el;
  };
  const tab = which === 'open-work-tab' ? [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.startsWith('Work map')) : null;
  const fold = which === 'toggle-epic' ? find<HTMLElement>('.pw-map .pw-epic .pw-fold') : null;
  const input = which === 'type-filter' ? find<HTMLInputElement>('.pw-map input[type="search"]') : null;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const t0 = performance.now();
  if (tab) tab.click();
  if (fold) fold.click();
  if (input) { setValue.call(input, 't'); input.dispatchEvent(new Event('input', { bubbles: true })); }
  await frame();
  await frame();
  const ms = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 50)); // a long task is reported after it ends
  return { ms, longTasks: [...w.__longTasks] };
}, act);

describe('the Work map tab with 240 tickets (plan section 7)', () => {
  for (const width of [1280, 390]) {
    it(`mounts, folds and filters inside its bounds at ${width}px`, async () => {
      const app = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
      try {
        await app.page.addInitScript(() => {
          const w = window as unknown as { __longTasks: number[] };
          w.__longTasks = [];
          new PerformanceObserver((list) => { for (const e of list.getEntries()) w.__longTasks.push(e.duration); }).observe({ type: 'longtask', buffered: true });
        });
        await app.page.goto(server!.origin + '/programmes/prog-a');
        const root = app.page.locator('.pv[data-program="prog-a"]');
        await root.locator('.pw-map .pw-tree').waitFor({ timeout: 30_000 });
        expect(await root.locator('.pw-map [data-epic]').count(), 'the tree draws the epics of its open phases').toBeGreaterThan(0);
        await app.page.getByRole('tab', { name: /^Runs & claims/ }).click();
        await root.locator('.pw-map').waitFor({ state: 'detached', timeout: 30_000 });

        const mount = await timed(app.page, 'open-work-tab');
        expect(await root.locator('.pw-map .pw-tree').count(), 'the act mounted the tree').toBe(1);
        const toggle = await timed(app.page, 'toggle-epic');
        const typed = await timed(app.page, 'type-filter');
        expect(await root.locator('.pw-map input[type="search"]').inputValue(), 'the character reached the filter').toBe('t');

        const longest = Math.max(0, ...mount.longTasks, ...toggle.longTasks, ...typed.longTasks);
        console.log(`work-tree perf ${width}px: mount ${mount.ms.toFixed(1)} ms (target 200), toggle ${toggle.ms.toFixed(1)} ms (target 50), `
          + `typed ${typed.ms.toFixed(1)} ms (target 50), longest task ${longest.toFixed(1)} ms`);
        expect(mount.ms, 'mount to settled').toBeLessThan(MOUNT_BOUND);
        expect(toggle.ms, 'a fold toggle').toBeLessThan(ACT_BOUND);
        expect(typed.ms, 'one typed filter character').toBeLessThan(ACT_BOUND);
        expect(longest, 'no long task past its bound').toBeLessThan(LONG_TASK_BOUND);
        expect(app.errors, 'page errors').toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 120_000);
  }
});
