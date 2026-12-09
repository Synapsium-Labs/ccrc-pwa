// The session page's work state (collaboration section 3, Task 10; D-9398; moved into the Overview card in wave 241, spec 2.9),
// in a real Chrome over the production build.
//
// The section lives in the Overview card at every width (the card at a desk, the sheet on a phone), no longer in the chat's
// strips, and it is quiet: a session that keeps no state draws no section and the strips take no height. The card folds the
// section from its heading, folded by default with the phase word as its pill, so the cases open the card (the header's
// Overview button at a desk, the foot handle on a phone) and then the section. The harness answers a session's work-state read
// with the server's own answer for such a session (`noWorkStateAnswer`), so every other browser file that opens a session page
// sees no section (the merge queue found the session page's timers and inline-ask files red when the harness answered `{}`,
// which the section reads as a failed read and says so). A stored goal draws the section, its goal as text under the
// session's-own-words label; a failed read says so once the section is opened. Both skins, both widths, the page never
// scrolls sideways.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/session-work-state.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { WORK_STATE_WORDS, readWorkState, workStateIsEmpty } from '../src/session/workStateWords';
import { resolveChrome } from './harness';
import { noWorkStateAnswer, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })));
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
const WORK_STATE_PATH = `/api/sessions/${SESSION.id}/work-state`;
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
const GOAL = '<b>finish the door</b> **bold**';
const PHASE = 'building';
const KEPT = {
  ...noWorkStateAnswer(SESSION.id),
  printable: true,
  state: {
    ...noWorkStateAnswer(SESSION.id).state, goal: GOAL, phase: PHASE, reason: 'the door is wired', phaseAt: NOW * 1000, updatedAt: NOW * 1000,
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

/** Open the session page with the work-state read answered `status`/`body` (the page's route wins over the harness's), or
 *  by the harness's own default when `answer` is absent. `read` resolves when the read lands. */
async function openSession(view: AppView, answer?: { status: number; body: unknown }) {
  const opened = await openApp(browser!, view, FIXTURE);
  if (answer !== undefined) {
    await opened.page.route(`**${WORK_STATE_PATH}`, (route) =>
      route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }));
  }
  const read = opened.page.waitForResponse((r) => new URL(r.url()).pathname === WORK_STATE_PATH, { timeout: 20_000 });
  await opened.page.goto(`${server!.origin}/s/${SESSION.id}`);
  await opened.page.locator('.chat-strips').waitFor({ state: 'attached', timeout: 20_000 });
  // The read belongs to the card's section, so it lands once the card is in the document (on arrival in a column, after the
  // float or the sheet opens): a case awaits `read` after it opens the card, never before. A case that does not await it must
  // not leave a rejection nobody handles (a timeout, a closed page), so one is attached here; awaiting `read` still throws.
  read.catch(() => undefined);
  return { ...opened, read };
}

const HANDLE = '.chat .overview-handle';
const DOOR = '.chat-head [data-command="toggle-overview"]';
const section = (page: Page) => page.locator('#overview [data-section="work-state"]');
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The card open with its sections drawn: a phone's foot handle opens the sheet; at a desk the column is open on arrival and
 *  the float (closed on arrival) opens by the header's Overview button. */
async function openCard(page: Page, view: AppView): Promise<void> {
  if (onPhone(view)) {
    await page.locator(HANDLE).tap();
    await page.getByRole('dialog', { name: 'Overview', exact: true }).waitFor({ timeout: 20_000 });
  } else if (await page.locator('#overview [data-section="session"]').count() === 0) {
    await page.locator(DOOR).click();
  }
  await page.locator('#overview [data-section="session"]').waitFor({ timeout: 20_000 });
}

/** Nothing work-state-shaped stands in the chat's strips. */
const stripsHoldNoWorkState = (page: Page): Promise<number> =>
  page.locator('.chat-strips').evaluate((el, goal) =>
    el.querySelectorAll('[data-work-state], [data-work-goal], [data-section="work-state"]').length
    + ((el.textContent ?? '').includes(goal) ? 1 : 0), 'finish the door');

describe('the session page\'s work state, in the Overview card (collaboration section 3, Task 10; wave 241)', () => {
  it('the harness answers a session\'s work-state read with a readable, empty view of that session', () => {
    const read = readWorkState(noWorkStateAnswer(SESSION.id));
    expect(read.kind).toBe('read');
    if (read.kind !== 'read') return;
    expect(read.view.sessionId).toBe(SESSION.id);
    expect(workStateIsEmpty(read.view.state)).toBe(true);
    expect(read.view.thread).toEqual({ kind: 'none' });
  });

  for (const view of VIEWS) {
    it(`${named(view)}: no state kept, no section and no height`, async () => {
      const { ctx, page, errors, read } = await openSession(view);
      try {
        await page.waitForTimeout(300);
        expect(await page.locator('[data-work-state]').count()).toBe(0);
        expect(await page.locator('.chat-strips').evaluate((el) => {
          const handle = el.querySelector(':scope > .overview-handle');
          return el.getBoundingClientRect().height - (handle === null ? 0 : handle.getBoundingClientRect().height);
        }), 'the strips take no height but the handle').toBe(0);
        await openCard(page, view);
        await read;
        await page.waitForTimeout(300); // the answer is drawn: still no section
        expect(await page.locator('[data-section="work-state"]').count(), 'no Work state section for a session that keeps none').toBe(0);
        expect(await page.locator('[data-work-state]').count()).toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: a kept goal draws the section in the card, folded with the phase in its heading; opened, the goal as text`, async () => {
      const { ctx, page, errors } = await openSession(view, { status: 200, body: KEPT });
      try {
        await openCard(page, view);
        const s = section(page);
        await s.waitFor({ timeout: 20_000 });
        const heading = s.getByRole('button', { name: `${WORK_STATE_WORDS.title} ${PHASE}`, exact: true });
        expect(await heading.count(), 'the phase word is in the heading button\'s name').toBe(1);
        expect(await heading.getAttribute('aria-expanded'), 'folded by default').toBe('false');
        expect(await s.locator('[data-work-goal]').count(), 'folded: the goal is not drawn').toBe(0);
        await heading.click();
        expect(await heading.getAttribute('aria-expanded')).toBe('true');
        expect(await s.locator('[data-work-goal]').textContent()).toBe(GOAL);
        expect(await s.locator('[data-work-goal] b').count(), 'markup in a goal stays text').toBe(0);
        expect(await s.getByText(WORK_STATE_WORDS.noteLabel).count()).toBe(1);
        expect(await stripsHoldNoWorkState(page), 'nothing work-state-shaped in the strips').toBe(0);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: an error status says the read failed once opened, never "No work state kept yet."`, async () => {
      const { ctx, page, errors } = await openSession(view, { status: 503, body: { ok: false, error: 'unmeasured' } });
      try {
        await openCard(page, view);
        const s = section(page);
        await s.waitFor({ timeout: 20_000 });
        const heading = s.getByRole('button', { name: WORK_STATE_WORDS.title, exact: true });
        if (await heading.getAttribute('aria-expanded') === 'false') await heading.click();
        await s.getByText(WORK_STATE_WORDS.failed).waitFor({ timeout: 20_000 });
        expect(await s.getByText(WORK_STATE_WORDS.empty).count()).toBe(0);
        expect(await stripsHoldNoWorkState(page), 'nothing work-state-shaped in the strips').toBe(0);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
