// The projects with no sessions (desktop polish wave 206), in a real Chrome over the production build: both skins
// (Instrument in its project mode, where it draws the same project cards), at a desk (1440) and on a phone (390), light.
// jsdom lays nothing out, so what is measured here is what the component cases (`fleet-empty-projects.test.tsx`) cannot
// hold: the section after the last card in the laid-out list, its toggle at the tap floor and inside the column, the
// page never running sideways closed or open, and the section's cards drawn as the list's own when it opens.
//
// With `CCRC_SHOTS` set to a directory, each case writes the list as first drawn (`…-initial.png`, before anything is
// asserted, so a run over the sources before this wave keeps the "before" picture), then closed and open.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/fleet-empty-projects.browser.test.ts
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';
import { expectStampedTheme } from './stampedTheme';
import { GROUP_MODE_KEY } from '../src/skins/instrument/FleetTable';

const NOW = Date.now();
const MIN = 60_000;
/** Two projects with a session each, and three known projects with none. */
const LIVE = ['project-a', 'project-b'] as const;
const EMPTY = ['project-e', 'project-f', 'project-g'] as const;

const session = (id: string, project: string): object => ({
  id, wrapper: 'lane-a', home: 'lane-a', project, workdir: `/w/${project}/${id}`,
  workspace: id, name: id, status: 'busy', statusUpdatedAt: NOW - MIN, limits: null, dialogPending: false, version: null,
  model: null, effort: null, ultracode: false, branch: `ws/${id}`, ctxPct: 40, paneCols: null, tasks: null, pr: null,
  archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null, subagents: null, background: null,
  withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'working', bucketSince: NOW - MIN, unmeasured: [],
  started: true, child: { kind: 'none' },
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [...LIVE, ...EMPTY].map((name) => ({ name, workdir: `/w/${name}` })) },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
  },
  fleetFrames: [
    { type: 'fleet', sessions: LIVE.map((p) => session(`lane-a-${p}`, p)) },
    { type: 'runs', runs: [] },
    // The pools frame is what starts the `/api/projects` read, which names the projects with no session.
    { type: 'pools', pools: { listed: true, byProject: {}, enforcement: 'enforced' } },
  ],
};
const TITLE = `${EMPTY.length} projects with no sessions`;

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

async function open(skin: string, width: number): Promise<OpenedApp> {
  const opened = await openApp(browser!, { skin, theme: 'light', width }, FIXTURE);
  await opened.ctx.addInitScript(([key]) => {
    try { localStorage.setItem(key, 'project'); } catch { /* the default mode is then measured, and the section is absent */ }
  }, [GROUP_MODE_KEY] as const);
  await opened.page.goto(server!.origin + '/fleet');
  await expectStampedTheme(opened.page, 'light');
  await opened.page.waitForSelector('.fleet-list .proj-card', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  return opened;
}

const shot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env.CCRC_SHOTS;
  if (shots) await page.screenshot({ path: path.join(shots, `empty-projects-${name}.png`) });
};

/** The visible list's laid-out facts: its children's kinds in order, the section's toggle box, the cards in the section,
 *  and whether anything runs sideways. */
const measure = (page: Page) => page.evaluate(() => {
  const list = [...document.querySelectorAll<HTMLElement>('.fleet-list')].find((el) => el.offsetParent !== null)!;
  const section = list.querySelector<HTMLElement>(':scope > .fleet-no-sessions');
  const t = section?.querySelector<HTMLElement>('.fleet-no-sessions-toggle') ?? null;
  const lr = list.getBoundingClientRect();
  const tr = t?.getBoundingClientRect() ?? null;
  return {
    order: [...list.children].map((c) => (c.classList.contains('fleet-no-sessions') ? 'section'
      : c.querySelector('.proj-card-name')?.textContent ?? c.className)),
    toggle: t === null || tr === null ? null : {
      text: (t.textContent ?? '').trim(), expanded: t.getAttribute('aria-expanded'),
      h: tr.height, left: tr.left - lr.left, right: lr.right - tr.right,
    },
    inSection: [...(section?.querySelectorAll('.proj-card .proj-card-name') ?? [])].map((n) => n.textContent),
    listOverflow: list.scrollWidth - list.clientWidth,
    pageX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});

for (const skin of [REFINED, INSTRUMENT]) {
  describe(`the projects with no sessions, ${skin}`, () => {
    for (const width of [1440, 390]) {
      it(`at ${width}: after every card, closed by default; open, its cards drawn and nothing runs sideways`, async () => {
        const opened = await open(skin, width);
        const { page } = opened;
        try {
          await shot(page, `${skin}-${width}-initial`);
          const toggle = page.getByRole('button', { name: TITLE, exact: true }).first();
          await toggle.waitFor({ timeout: 20_000 });

          const closed = await measure(page);
          expect(closed.order.at(-1), 'the section is the list\'s last row').toBe('section');
          expect([...closed.order].slice(0, -1).sort()).toEqual([...LIVE]);
          expect(closed.toggle).toMatchObject({ text: `▸${TITLE}`, expanded: 'false' });
          expect(closed.toggle!.h, 'the toggle at the tap floor').toBeGreaterThanOrEqual(44);
          expect(closed.toggle!.left, 'inside the column').toBeGreaterThanOrEqual(0);
          expect(closed.toggle!.right, 'inside the column').toBeGreaterThanOrEqual(0);
          expect(closed.inSection).toEqual([]);
          expect([closed.listOverflow, closed.pageX]).toEqual([0, 0]);
          await shot(page, `${skin}-${width}-closed`);

          await toggle.click();
          await expect.poll(() => toggle.getAttribute('aria-expanded')).toBe('true');
          const shown = await measure(page);
          expect(shown.inSection).toEqual([...EMPTY]);
          expect([shown.listOverflow, shown.pageX]).toEqual([0, 0]);
          // Their doors are the list's own: each card keeps its `+`.
          for (const p of EMPTY) {
            expect(await page.getByRole('button', { name: new RegExp(`New workspace on ${p}`, 'i') }).count(), `${p}'s +`).toBe(1);
          }
          await page.locator('.fleet-no-sessions').scrollIntoViewIfNeeded();
          await shot(page, `${skin}-${width}-open`);
          expect(opened.errors).toEqual([]);
        } finally {
          await opened.ctx.close();
        }
      }, 90_000);
    }
  });
}
