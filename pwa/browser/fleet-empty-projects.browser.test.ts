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
import { INSTRUMENT, REFINED } from '@overlord/ui';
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

    // Review 4384 P1: a card the hand holds moves only once a tap has landed. The operator presses inside the first card,
    // its last row is archived (it stays: the hand is on it), and the operator taps the row of the card below with a real
    // mouse. Nothing may move between the press and the release, and the tap opens that row; the held card goes into the
    // section after.
    it('at 1440: a card the hand holds does not move under the pointer, and the tap on the card below opens its row', async () => {
      const opened = await open(skin, 1440);
      const { page } = opened;
      try {
        await page.getByRole('button', { name: TITLE, exact: true }).first().waitFor({ timeout: 20_000 });
        const [held, below] = (await measure(page)).order;
        const cardOf = (p: string) => page.locator('.fleet-list section.proj-card')
          .filter({ has: page.locator('.proj-card-name', { hasText: new RegExp(`^${p}$`) }) }).first();
        // Two taps on its fold (closed, open again): the operator's hand is in the card, and its rows are drawn as before.
        await cardOf(held!).locator('.proj-card-toggle').click();
        await cardOf(held!).locator('.proj-card-toggle').click();
        await expect.poll(() => cardOf(held!).locator('.sess-open').count()).toBe(1);
        // Its last row is archived (folded out of its live rows), and the row below is a dead one, which ranks after an
        // archived row (`BUCKET_RANK`), so the held card stays above it; the hand keeps it listed.
        opened.send('/ws/fleet', { type: 'fleet', sessions: LIVE.map((p) => ({
          ...session(`lane-a-${p}`, p),
          ...(p === held ? { archivedAt: Math.floor(Date.now() / 1000), bucket: 'archived', status: 'idle' }
            : { bucket: 'dead', status: 'dead' }),
        })) });
        await expect.poll(() => cardOf(held!).locator('.sess-open').count()).toBe(0);
        expect((await measure(page)).order.slice(0, 2)).toEqual([held, below]);
        const row = cardOf(below!).locator('.sess-open').first();
        const box = (await row.boundingBox())!;
        const at = (): Promise<string | null> => page.evaluate(([x, y]) => {
          const el = document.elementFromPoint(x!, y!);
          return el?.closest('.sess-open')?.getAttribute('title') ?? el?.closest('.sess-open')?.textContent ?? null;
        }, [box.x + box.width / 2, box.y + box.height / 2]);
        const aimed = await at();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        // Let any draw the press caused land before the release.
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        expect(await at(), 'nothing moved under the pointer').toBe(aimed);
        await page.mouse.up();
        await expect.poll(() => new URL(page.url()).pathname).toBe(`/s/lane-a-${below}`);
        await expect.poll(async () => (await measure(page)).order.includes(held!)).toBe(false);
      } finally {
        await opened.ctx.close();
      }
    }, 90_000);

    /** The fleet frame with a session started in `project`, beside the two live projects' own. */
    const startedIn = (project: string): object => ({ type: 'fleet', sessions: [
      ...LIVE.map((p) => session(`lane-a-${p}`, p)), session(`lane-a-${project}`, project),
    ] });
    const cardIn = (page: Page, p: string) => page.locator('.fleet-list section.proj-card')
      .filter({ has: page.locator('.proj-card-name', { hasText: new RegExp(`^${p}$`) }) }).first();

    // Review 4387 F1: a right button press ends in no click. It is no press for the hand, so a focus that moves after it
    // acts at once: a card of the open section that focus moved into stays there when a session starts in it.
    it('at 1440: after a right click on a card, a focus moved into a card of the open section holds it', async () => {
      const opened = await open(skin, 1440);
      const { page } = opened;
      try {
        const toggle = page.getByRole('button', { name: TITLE, exact: true }).first();
        await toggle.click();
        await expect.poll(async () => (await measure(page)).inSection).toEqual([...EMPTY]);
        await cardIn(page, LIVE[0]).locator('.proj-card-toggle').click({ button: 'right' });
        const plus = page.getByRole('button', { name: new RegExp(`New workspace on ${EMPTY[0]}`, 'i') });
        await plus.focus();
        opened.send('/ws/fleet', startedIn(EMPTY[0]));
        await expect.poll(() => cardIn(page, EMPTY[0]).locator('.sess-open').count()).toBe(1);
        expect((await measure(page)).inSection).toEqual([...EMPTY]);
        expect(await plus.evaluate((el) => el === document.activeElement), 'focus kept its control').toBe(true);
        expect(opened.errors).toEqual([]);
      } finally {
        await opened.ctx.close();
      }
    }, 90_000);

    // Review 4387 F2: the card a press is down on is held until its tap lands. A session starts in a card of the open
    // section while the operator's press is down on it: nothing moves under the pointer, and the card stays after the tap.
    it('at 1440: a fleet frame while a press is down on a card of the open section moves nothing under the pointer', async () => {
      const opened = await open(skin, 1440);
      const { page } = opened;
      try {
        const toggle = page.getByRole('button', { name: TITLE, exact: true }).first();
        await toggle.click();
        await expect.poll(async () => (await measure(page)).inSection).toEqual([...EMPTY]);
        const head = cardIn(page, EMPTY[0]).locator('.proj-card-toggle');
        const box = (await head.boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const at = (): Promise<string | null> => page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)
          ?.closest('section.proj-card')?.querySelector('.proj-card-name')?.textContent ?? null, [x, y]);
        await page.mouse.move(x, y);
        await page.mouse.down();
        opened.send('/ws/fleet', startedIn(EMPTY[0]));
        await expect.poll(() => cardIn(page, EMPTY[0]).locator('.sess-open').count()).toBe(1);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        expect(await at(), 'nothing moved under the pointer').toBe(EMPTY[0]);
        expect((await measure(page)).inSection).toEqual([...EMPTY]);
        await page.mouse.up();
        await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
        expect((await measure(page)).inSection, 'the tap landed: the hand holds it').toEqual([...EMPTY]);
        expect(opened.errors).toEqual([]);
      } finally {
        await opened.ctx.close();
      }
    }, 90_000);
  });
}
