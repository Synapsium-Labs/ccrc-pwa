// Where the keyboard focus rests after the overview card's Archive and Restore, in a real Chrome over the production build
// (desktop polish wave 240, fix round 1: review 5188 B1 and B2, the coordinator's call 3825). Both rows are replaced under
// the act: the fleet frame that shows the session put away turns Archive into Restore, and the one that shows it restored
// turns Restore into Archive. React then mounts a new row in the old one's place, and the focus the old row held falls to
// the body unless the screen places it.
//
// The order this file measures (B2): the archive door answers after its `ccd` run and pushes no frame of its own
// (`server/src/archiveAct.ts`), so the frame that turns the row comes later, from the fleet poll. Each case drives that
// order through the app's own socket (`send('/ws/fleet', …)`): the answer first, then the frame; and, for Archive, the frame
// first, under an answer held back (`answerAfter`). Each case reads the focus after the sheet closes and again after the
// frame, at 390, 1280 and 1920, in both skins: on the row that took the old one's place, never the body.
//
// The merge queue is this file's arbiter (a pull request's fast run does not run the browser leg). Run:
// `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overview-act-focus.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const NOW = Date.now();
const ID = 'lane-a-project-a-quiet-basin';
const ARCHIVE = `/api/sessions/${ID}/archive`;
const RESTORE = `/api/sessions/${ID}/restore`;
const EVENTS = longTranscript(6);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;

const LIVE = fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin',
  workspace: 'quiet-basin', name: 'quiet-basin', status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high',
});
/** The same workspace archived, as the fleet frame after `ws-archive` draws it: in the Archived fold (`inArchivedFold`). */
const ARCHIVED = { ...LIVE, status: 'dead', bucket: 'archived', bucketSince: NOW, archivedAt: NOW };

const fixture = (row: object): AppFixture => ({
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
    [ARCHIVE]: { ok: true, archived: true },
    [RESTORE]: { ok: true },
  },
  fleetFrames: [{ type: 'fleet', sessions: [row] }],
  socketFrames: { [`/ws/session/${ID}`]: [backlogFrame(EVENTS)] },
});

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

/** The command of the focused control, or `body` when the focus is on the body. */
const focused = (page: Page): Promise<string> => page.evaluate(() => {
  const a = document.activeElement;
  return a === null || a === document.body ? 'body' : (a.getAttribute('data-command') ?? a.id ?? a.tagName);
});

/** Open the session and its card (at 390 a sheet, opened by its handle; at 1280 a float, by the header's Overview door; at
 *  1920 a column, open on arrival), and wait for the row that runs `command`. */
async function openCard(v: AppView, row: object, command: string) {
  const opened = await openApp(browser!, v, fixture(row));
  const { page } = opened;
  await page.goto(`${server!.origin}/s/${ID}`);
  await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  const cardDoor = page.locator('.chat-head [data-command="toggle-overview"], .chat .overview-handle');
  await cardDoor.first().waitFor({ state: 'attached', timeout: 20_000 });
  if (await page.locator('#overview[data-open="true"]').count() === 0) await cardDoor.locator('visible=true').first().click();
  await page.locator(`[data-section="overview"] [data-command="${command}"]`).waitFor({ timeout: 20_000 });
  return opened;
}

/** Press the row by keyboard, as a reader who relies on the focus does. */
async function pressRow(page: Page, command: string): Promise<void> {
  await page.locator(`[data-section="overview"] [data-command="${command}"]`).focus();
  await page.keyboard.press('Enter');
}

/** The archive sheet: the dialog with a Cancel answer. Not by its Archive button: at 390 the card is a dialog too, and its
 *  Archive row carries the same name. */
const archiveSheet = (page: Page) => page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Cancel', exact: true }) });

const T = 120_000;
const SKINS = [{ skin: REFINED, label: 'Refined' }, { skin: INSTRUMENT, label: 'Instrument' }] as const;

describe('the focus after Archive and Restore rests on the row in the old one\'s place (review 5188 B1, B2)', () => {
  for (const { skin, label } of SKINS) {
    for (const width of [390, 1280, 1920]) {
      const v: AppView = { width, skin, theme: PHOSPHOR };

      it(`${label} at ${width}: Archive, the answer before the frame — Restore takes the focus when the frame turns the row`, async () => {
        const { ctx, page, send, errors } = await openCard(v, LIVE, 'session-archive');
        try {
          await pressRow(page, 'session-archive');
          const sheet = archiveSheet(page);
          await sheet.waitFor({ timeout: 20_000 });
          await sheet.getByRole('button', { name: 'Archive', exact: true }).click();
          await sheet.waitFor({ state: 'detached', timeout: 20_000 });
          await page.waitForTimeout(300);
          const afterClose = await focused(page);
          send('/ws/fleet', { type: 'fleet', sessions: [ARCHIVED] });
          await page.locator('[data-section="overview"] [data-command="session-restore"]').waitFor({ timeout: 20_000 });
          await expect.poll(() => focused(page), { timeout: 5_000, message: `after the close: ${afterClose}` }).toBe('session-restore');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, T);

      it(`${label} at ${width}: Archive, the frame before the answer — Restore takes the focus at the close`, async () => {
        const { ctx, page, send, answerAfter, errors } = await openCard(v, LIVE, 'session-archive');
        try {
          let release!: () => void;
          answerAfter(ARCHIVE, new Promise<void>((r) => { release = r; }));
          await pressRow(page, 'session-archive');
          const sheet = archiveSheet(page);
          await sheet.waitFor({ timeout: 20_000 });
          await sheet.getByRole('button', { name: 'Archive', exact: true }).click();
          send('/ws/fleet', { type: 'fleet', sessions: [ARCHIVED] });
          await page.locator('[data-section="overview"] [data-command="session-restore"]').waitFor({ state: 'attached', timeout: 20_000 });
          release();
          await sheet.waitFor({ state: 'detached', timeout: 20_000 });
          await expect.poll(() => focused(page), { timeout: 5_000 }).toBe('session-restore');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, T);

      it(`${label} at ${width}: Restore, the answer before the frame — Archive takes the focus when the frame turns the row`, async () => {
        const { ctx, page, send, errors } = await openCard(v, ARCHIVED, 'session-restore');
        try {
          await pressRow(page, 'session-restore');
          await page.waitForTimeout(300); // the answer lands; nothing else moves until the frame
          const afterAnswer = await focused(page);
          send('/ws/fleet', { type: 'fleet', sessions: [LIVE] });
          await page.locator('[data-section="overview"] [data-command="session-archive"]').waitFor({ timeout: 20_000 });
          await expect.poll(() => focused(page), { timeout: 5_000, message: `after the answer: ${afterAnswer}` }).toBe('session-archive');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, T);
    }
  }
});
