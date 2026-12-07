// The first-run panel itself, in a real Chrome over the production build (effortless install wave 6, review 5312 F3). No other
// browser fixture answers `GET /api/setup` with a wire (the harness answers `{}`, which the console reads as no wire and
// draws the plain block), so the panel's steps, its New project door and the loading-to-panel order were held in jsdom only.
// This file answers it with a real wire on an empty fleet and measures that the three steps draw, each with its state word,
// that step 2's door is the one name `New project`, and that the page runs nowhere sideways, in both widths of a phone and a desk.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/first-run-panel.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { FIRST_RUN_TEXT, FIRST_RUN_STATE_LABEL } from '../src/fleet/firstRunWords';
import { PROJECT_ADD_TEXT } from '../src/fleet/projectAddWords';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const WIRE = {
  everRan: false, claude: 'done', project: 'open', session: 'open',
  claudeCommand: 'overlord setup --claude', signInArmed: false,
};

const FIXTURE: AppFixture = {
  api: {
    '/api/setup': WIRE,
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [] },
    '/api/feed': { events: [] },
  },
  fleetFrames: [{ type: 'fleet', sessions: [] }, { type: 'coord', coord: { pause: 'clear' } }],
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

describe('the first-run panel, answered with a real wire', () => {
  for (const width of [390, 1280]) {
    it(`at ${width}: the three steps draw with their state words, step 2's door is New project, and nothing runs sideways`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
      try {
        await page.goto(server!.origin + '/fleet');
        const panel = page.getByRole('region', { name: FIRST_RUN_TEXT.pageTitle });
        await panel.waitFor({ timeout: 30_000 });
        for (const t of [FIRST_RUN_TEXT.claudeTitle, FIRST_RUN_TEXT.projectTitle, FIRST_RUN_TEXT.sessionTitle]) {
          expect(await panel.getByRole('heading', { name: t }).count(), t).toBe(1);
        }
        expect(await panel.getByText(FIRST_RUN_STATE_LABEL.done, { exact: true }).count()).toBe(1);
        expect(await panel.getByText(FIRST_RUN_STATE_LABEL.open, { exact: true }).count()).toBe(2);
        expect(await panel.getByText(WIRE.claudeCommand).count()).toBeGreaterThanOrEqual(1);
        expect(await panel.getByRole('button', { name: PROJECT_ADD_TEXT.open }).count(), 'step 2\'s door').toBe(1);
        expect(await page.getByText('No sessions yet').count(), 'the plain block is not drawn beside the panel').toBe(0);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 90_000);
  }
});
