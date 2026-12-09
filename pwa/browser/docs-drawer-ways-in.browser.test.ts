// The session document drawer in a real Chrome over the production build, the second of its two browser files (Overlord wave
// 349): build wave 3's remaining ways in (links in the transcript to this console's Docs, the session's own ways into its Docs,
// the head's Up action) and Previous; the Docs page itself (a same-page fragment link adds no entry, its href is the page's
// address plus the fragment); a frame that takes the focus while a sheet is open; the drawer's measures of itself, printed as
// `DRAWER-FIGURE` lines (the height transition's overshoot, and whether the reader keeps its place when the frame's height
// changes, plan Task 2.0 Step 2); and wave 93's chrome above the document (one or two lines, line one pinned while the body
// scrolls, line two on a phone in the wordy states). `docs-drawer.browser.test.ts` holds the rest and describes the drawer;
// both import their fixture, rig and helpers from `docsDrawerRig.ts`. The cases are in two files because vitest runs the
// cases of one file serially: as one file they took 1,074 s in one full run, the floor of whichever browser shard held it.
// No case changed in the move.
//
// Names are neutral: the repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-drawer-ways-in.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame, type Locator, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { oneBarTools } from '../src/docs/reader/policy';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import { DOCS_HEAD_TEXT, DOCS_TOOL_TEXT } from '../src/docs/docsText';
import { READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import { COMMIT_A, COMMIT_B, draftOf, entry, holder, treeOk, treeResponse } from '../test/docsFixtures';
import type { DocsTreeOk } from '../../shared/docs';
import { openApp, serveDist, sharedDist, type AppView, type DistServer, type OpenedApp } from './app';
import { DRAWER_FRAME_TOP_MAX, DRAWER_FRAME_TOP_WORDY_MAX, TAP } from './docsHeadBudgets';
import { resolveChrome } from './harness';
import {
  BASE_TREE, BLOB, DOC, DRAWER_CLOSE, DRAWER_EXPAND, DRAWER_PREVIOUS, FIRST_LINE, FOCUS_TRACE, FRESH_TREE, MAIN, OTHER_AT, OUTSIDE,
  PANEL, SETTLE_MS, SPEC, T, TEXTS, behind, clickInFrame, compact, control, drawerCount, drawerReady, expectBack,
  expectSheetHoldsFocus, focusState, frameOf, frameScroll, geo, holdRig, named, openDrawer, panel, prepare, refLink, waitStop,
  withSession, type Link,
} from './docsDrawerRig';

let server: DistServer;
let browser: Browser;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
  holdRig(browser, server);
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

// ---- build wave 3: the remaining ways in, and Previous --------------------------------------------------------------------
const absoluteLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: 'the absolute link' });
const bareLink = (page: Page): Locator => page.locator('.msg-user a[href*="/docs/"]');
const relativeLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: 'the relative link' });
const outsideLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: 'the outside link' });
/** The drawer's reader shows a document; the name a page without a document gives it is read from the dialog. */
const dialogCount = (page: Page, name: string): Promise<number> => page.getByRole('dialog', { name, exact: true }).count();

/** Waits for the drawer's head to be drawn, for a page that has no reader frame (the project's Docs page). */
async function drawerHeadReady(page: Page): Promise<void> {
  await panel(page).waitFor({ timeout: 30_000 });
  await page.locator('.docs-drawer .docs-head').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(SETTLE_MS);
}

for (const view of MAIN) {
  describe(`links in the transcript to this console's Docs, ${named(view)}`, () => {
    const links: readonly (readonly [string, (p: Page) => Locator])[] = [
      ['an absolute link written as Markdown', absoluteLink],
      ['a bare absolute link in a user\'s message', bareLink],
      ['a root-relative link', relativeLink],
    ];
    for (const [what, find] of links) {
      it(`${what}: a plain click opens the drawer, with the address unchanged and one entry more`, async () => {
        await withSession(view, async ({ page }) => {
          const before = await prepare(page);
          await openDrawer(page, find(page));
          expect(await drawerCount(page), 'one drawer').toBe(1);
          expect(await dialogCount(page, 'other.md'), 'named by the document the link names').toBe(1);
          const open = await behind(page);
          expect(open.href, 'the address bar is the session\'s').toBe(before.href);
          expect(open.length, 'the drawer\'s one entry').toBe(before.length + 1);
          expect(open.token, 'the entry carries the drawer\'s token').not.toBeNull();
        });
      }, T);

      it(`${what}: a Ctrl click opens one new page at that address and no drawer, and this page stays`, async () => {
        await withSession(view, async ({ ctx, page }) => {
          const before = await prepare(page);
          const known = ctx.pages().length;
          const asked = ctx.waitForEvent('page', { timeout: 15_000 });
          await find(page).scrollIntoViewIfNeeded();
          await find(page).click({ modifiers: ['Control'] });
          const opened = await asked;
          await opened.waitForLoadState('domcontentloaded');
          const u = new URL(opened.url());
          expect(u.origin, 'this console\'s origin').toBe(server.origin);
          expect(u.pathname + u.search, 'at the link\'s address').toBe(OTHER_AT);
          await page.waitForTimeout(400);
          expect(ctx.pages().length, 'one page more').toBe(known + 1);
          expect(await drawerCount(page), 'no drawer here').toBe(0);
          const now = await behind(page);
          expect(now.href, 'this page did not move').toBe(before.href);
          expect(now.length, 'no entry added').toBe(before.length);
          expect(now.mounted).toBe(true);
          await opened.close();
        });
      }, T);
    }

    it('a link to another origin: a plain click opens exactly one new page and no drawer', async () => {
      await withSession(view, async ({ ctx, page }) => {
        const before = await prepare(page);
        await ctx.route('https://other.example/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>elsewhere</p>' }));
        const known = ctx.pages().length;
        const asked = ctx.waitForEvent('page', { timeout: 20_000 });
        await outsideLink(page).scrollIntoViewIfNeeded();
        await outsideLink(page).click();
        const opened = await asked;
        await opened.waitForLoadState('domcontentloaded');
        expect(opened.url(), 'the link\'s own address').toBe(OUTSIDE);
        await page.waitForTimeout(400);
        expect(ctx.pages().length, 'exactly one page more').toBe(known + 1);
        expect(await drawerCount(page), 'no drawer').toBe(0);
        const now = await behind(page);
        expect(now.href, 'this page did not move').toBe(before.href);
        expect(now.length, 'no entry added').toBe(before.length);
        await opened.close();
      });
    }, T);
  });

  describe(`the session's own ways into its Docs, ${named(view)}`, () => {
    const AT_NAME = 'project-a';

    it('the overview card\'s Docs row opens the drawer at the session\'s Docs page, the address unchanged; Close returns the focus to the row', async () => {
      await withSession(view, async ({ page }) => {
        // The header's ⋯ menu is gone (desktop polish wave 232): the session's Docs is the card's row. On a phone the card
        // is a sheet, opened by its handle above the composer; at 1280 a float, opened by the header's Overview door.
        const row = page.locator('[data-section="overview"] [data-command="session-docs"]');
        const cardDoor = page.locator('.chat-head [data-command="toggle-overview"], .chat .overview-handle');
        await cardDoor.first().waitFor({ state: 'attached', timeout: 20_000 });
        if (await page.locator('#overview[data-open="true"]').count() === 0) await cardDoor.locator('visible=true').first().click();
        await row.waitFor({ timeout: 20_000 });
        const before = await prepare(page);
        await row.click();
        await drawerHeadReady(page);
        expect(await drawerCount(page), 'one drawer').toBe(1);
        expect(await dialogCount(page, AT_NAME), 'named by the project\'s page, not a document').toBe(1);
        const open = await behind(page);
        expect(open.href, 'the address bar is the session\'s').toBe(before.href);
        expect(open.length, 'the drawer\'s one entry').toBe(before.length + 1);
        await control(page, 'Close').click();
        await expectBack(page, before, 'Close after the card\'s Docs row');
        await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-command') ?? null),
          { timeout: 10_000, message: 'the focus is on the card\'s Docs row' }).toBe('session-docs');
      });
    }, T);

    it('the palette\'s "Open this session\'s docs" opens the drawer at the session\'s Docs page, the address unchanged', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await page.keyboard.press('Control+k');
        const box = page.getByRole('combobox');
        await box.fill('Open this session\'s docs');
        await page.keyboard.press('Enter');
        await drawerHeadReady(page);
        expect(await drawerCount(page), 'one drawer').toBe(1);
        expect(await dialogCount(page, AT_NAME), 'named by the project\'s page, not a document').toBe(1);
        const open = await behind(page);
        expect(open.href, 'the address bar is the session\'s').toBe(before.href);
        expect(open.length, 'the drawer\'s one entry').toBe(before.length + 1);
      });
    }, T);
  });

  describe(`the head's Up action inside the drawer, ${named(view)}`, () => {
    it('Up one level keeps the drawer open, names the level above, and leaves the address bar and the history alone', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        expect(await dialogCount(page, SPEC), 'the document first').toBe(1);
        const open = await behind(page);
        const up = page.locator(PANEL).getByRole('button', { name: 'Up one level', exact: true });
        await up.waitFor({ state: 'visible', timeout: 30_000 });
        await up.click();
        await expect.poll(() => dialogCount(page, SPEC), { timeout: 15_000, message: 'the title is no longer the document\'s' }).toBe(0);
        await expect.poll(() => dialogCount(page, 'specs'), { timeout: 15_000, message: 'the title is the level above (the section)' }).toBe(1);
        expect(await drawerCount(page), 'the drawer stays open').toBe(1);
        const now = await behind(page);
        expect(now.href, 'the address bar').toBe(before.href);
        expect(now.length, 'history.length').toBe(open.length);
        expect(now.idx, 'the entry position').toBe(open.idx);
        expect(now.token, 'the token').toBe(open.token);
      });
    }, T);
  });

  describe(`Previous in the drawer, ${named(view)}`, () => {
    interface Band {
      readonly head: { readonly top: number; readonly height: number; readonly width: number };
      readonly drawerTop: number;
      readonly prev: { readonly top: number; readonly bottom: number; readonly right: number } | null;
      /** The head's first row (line one, wave 93) and back's left edge in it. */
      readonly row: { readonly top: number; readonly bottom: number; readonly backLeft: number };
    }
    const readBand = (page: Page): Promise<Band> => page.evaluate(() => {
      const d = document.querySelector('.docs-drawer')!.getBoundingClientRect();
      const head = document.querySelector('.docs-drawer .docs-head')!;
      const r = head.firstElementChild!.getBoundingClientRect();
      const rows = [...head.children].map((el) => el.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
      if (r.width === 0 || r.height === 0) throw new Error('the head has no rendered first row');
      // The head is boxless: compare the span of its rendered rows, not a constant zero-size outer rectangle.
      const top = Math.min(...rows.map((box) => box.top));
      const bottom = Math.max(...rows.map((box) => box.bottom));
      const left = Math.min(...rows.map((box) => box.left));
      const right = Math.max(...rows.map((box) => box.right));
      const back = head.querySelector('.docs-back')!.getBoundingClientRect();
      const p = document.querySelector('.docs-drawer .docs-drawer-previous')?.getBoundingClientRect();
      return {
        head: { top, height: bottom - top, width: right - left }, drawerTop: d.top,
        prev: p === undefined ? null : { top: p.top, bottom: p.bottom, right: p.right },
        row: { top: r.top, bottom: r.bottom, backLeft: back.left },
      };
    });
    /** The band once three reads 300 ms apart agree: the head draws its one-bar form late on a phone. */
    async function settledBand(page: Page): Promise<Band> {
      await page.locator(FIRST_LINE).waitFor({ timeout: 60_000 });
      let last = JSON.stringify(await readBand(page));
      let same = 0;
      const end = Date.now() + 15_000;
      while (same < 3 && Date.now() < end) {
        await page.waitForTimeout(300);
        const now = JSON.stringify(await readBand(page));
        same = now === last ? same + 1 : 0;
        last = now;
      }
      return JSON.parse(last) as Band;
    }
    const previousButton = (page: Page): Locator => page.locator(PANEL).getByRole('button', { name: 'Previous', exact: true });
    async function follow(page: Page): Promise<void> {
      await clickInFrame(page, 'the other doc');
      await expect.poll(() => dialogCount(page, 'other.md'), { timeout: 30_000 }).toBe(1);
      await drawerReady(page);
      await previousButton(page).waitFor({ timeout: 15_000 });
    }
    /** The gap between the drawer's body content's top and the head's: the Docs screen's own padding, and a Previous row's band if one stood. */
    const gap = (b: Band): number => b.head.top - b.drawerTop;

    // Wave 93 (D-9286; spec 7.1 as amended) moved Previous from a row of its own into the head's first row, before back: the case
    // that pinned the row above the head now pins it on line one, with the head's top and height as before.
    it('shows after a link followed inside, on the head\'s first row before back; the head keeps its top and height', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const first = await settledBand(page);
        expect(first.prev, 'no Previous on open').toBeNull();
        await follow(page);
        const second = await settledBand(page);
        expect(second.prev, 'Previous is drawn').not.toBeNull();
        expect(second.head.width, 'the head\'s width is as before').toBeCloseTo(first.head.width, 0);
        expect(second.head.height, 'the head\'s height is as before (spec 7.1)').toBeCloseTo(first.head.height, 0);
        expect(second.head.top, 'the head\'s top is as before').toBeCloseTo(first.head.top, 0);
        expect(second.prev!.top, 'Previous is on the head\'s first row').toBeGreaterThanOrEqual(second.row.top - 0.5);
        expect(second.prev!.bottom, 'Previous is on the head\'s first row').toBeLessThanOrEqual(second.row.bottom + 0.5);
        expect(second.prev!.right, 'Previous comes before back').toBeLessThanOrEqual(second.row.backLeft + 0.5);
      });
    }, T);

    it('no Previous row on open and again after the last step back, and the head\'s top is where it was (no empty band)', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const first = await settledBand(page);
        expect(first.prev, 'no row on open').toBeNull();
        expect(await page.locator('.docs-drawer-previous').count(), 'no row element on open').toBe(0);
        // The Docs screen's own padding above its head (8 px at the desktop width, measured) is part of the measure, so the
        // gap is compared with itself, never with 0.
        await follow(page);
        await previousButton(page).click();
        await expect.poll(() => dialogCount(page, SPEC), { timeout: 30_000, message: 'the first document again' }).toBe(1);
        await drawerReady(page);
        const back = await settledBand(page);
        expect(await page.locator('.docs-drawer-previous').count(), 'no row element after the last step back').toBe(0);
        expect(back.prev).toBeNull();
        expect(Math.abs(gap(back) - gap(first)), `the head's top against the body's top, as on open (${gap(first)} then ${gap(back)})`).toBeLessThanOrEqual(1);
      });
    }, T);

    it('Previous opens the first document at its place: a section jumped to is in view again, not the top', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const place = (): Promise<{ top: number | null; inner: number; scrollY: number }> => frameOf(page).then((f) => f.evaluate(() => {
          const h = document.getElementById('part-20');
          return { top: h === null ? null : h.getBoundingClientRect().top, inner: window.innerHeight, scrollY: window.scrollY };
        }));
        await clickInFrame(page, 'part 20');
        await expect.poll(async () => { const p = await place(); return p.top !== null && p.top >= 0 && p.top < p.inner; }, { timeout: 15_000, message: 'the jump put part 20 in view' }).toBe(true);
        await follow(page);
        // The reader library keeps each document's reading position in the page's storage (`<namespace>:pos:<key>`) and restores
        // it when a frame opens with no hash. Every stored position is removed once the first document is gone, so the place
        // Previous opens at can only be the entry's own (review 4643 F1), never a position the library saved in time.
        const positions = (): Promise<string[]> => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(':pos:')));
        await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes(':pos:')) localStorage.removeItem(k); });
        expect(await positions(), 'no stored reading position is left').toEqual([]);
        await previousButton(page).click();
        await expect.poll(() => dialogCount(page, SPEC), { timeout: 30_000, message: 'the first document again' }).toBe(1);
        await drawerReady(page);
        await expect.poll(async () => {
          const p = await place();
          return p.top !== null && p.top >= 0 && p.top < p.inner && p.scrollY > 0;
        }, { timeout: 15_000, message: 'Previous opens the first document at its place' }).toBe(true);
      });
    }, T);

    it('Previous by the keyboard: the focus rests on the drawer\'s panel as the row leaves, the first document is back, history.length is unchanged', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        await follow(page);
        const lengthAfterFollow = (await behind(page)).length;
        await previousButton(page).focus();
        await page.keyboard.press('Enter');
        // FIRST: where the focus is, before anything else is read.
        const at = (): Promise<{ onPanel: boolean; active: string; hasFocus: boolean }> => page.evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]:has([data-docs-drawer])');
          const a = document.activeElement;
          return {
            onPanel: dialog !== null && a === dialog, hasFocus: document.hasFocus(),
            active: a === document.body ? 'body' : a === null ? 'null' : a.tagName.toLowerCase() + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ')[0] : ''),
          };
        });
        await expect.poll(async () => (await at()).onPanel, { timeout: 5_000, message: 'the page\'s active element is the drawer\'s panel, never the body' }).toBe(true);
        const held = await at();
        expect(held.active, 'not the body').not.toBe('body');
        expect(held.hasFocus, 'the panel holds the browser\'s focus (document.hasFocus())').toBe(true);
        expect(await page.locator('.docs-drawer-previous').count(), 'the row is gone').toBe(0);
        expect(await dialogCount(page, SPEC), 'the title is the first document\'s').toBe(1);
        expect((await behind(page)).length, 'history.length is as before the follow').toBe(lengthAfterFollow);
      });
    }, T);

    // Previous pressed with the focus on it asks the Previous drawn for the page it stepped to to take the focus, which is
    // what keeps a keyboard in place below 600 px. The ask lapses at the first follow to another address and at the first focusin
    // on the page that lands anywhere but Previous or the panel (wave 122, D-9506): before, a later Previous drawn for the same
    // step took the focus again (measured at 390 after a follow, and after a resize from 1280 to 390 with the focus on Close). A
    // click into the reader frame lapses nothing (the page gets no focusin); the two cases at the end of this group pin that, and
    // the loss after a Tab away and back.
    const activeIs = (page: Page): Promise<string> => page.evaluate(() => {
      const a = document.activeElement;
      if (a === null || a === document.body) return 'body';
      if (a.matches('[data-sheet-stops]')) return 'panel';
      if (a.closest('.docs-drawer-previous') !== null) return 'previous';
      // The reader frame has no label and no text of its own: its tag names it (review 5615 F7).
      return a.getAttribute('aria-label') ?? (a.textContent?.trim() || a.tagName.toLowerCase());
    });
    /** How long a click in the document has for the page to hear that the reader frame took the focus. */
    const FRAME_FOCUS_MS = 5_000;
    /** A person's click in the document: the press gives the reader frame the focus, and the case waits until the page has heard
     *  it (the frame is the page's active element) before it goes on. */
    async function focusIntoDocument(page: Page): Promise<void> {
      await (await frameOf(page)).getByText('The other document.', { exact: true }).click();
      await expect.poll(() => activeIs(page), { timeout: FRAME_FOCUS_MS, message: 'the click put the focus in the reader frame' }).toBe('iframe');
    }
    /** The first document, the other one, then the first again: two steps of history, so Previous stays after one step. */
    async function twoSteps(page: Page): Promise<void> {
      await prepare(page);
      await openDrawer(page, refLink(page));
      await follow(page);
      await clickInFrame(page, 'back to the first');
      await expect.poll(() => dialogCount(page, SPEC), { timeout: 30_000 }).toBe(1);
      await drawerReady(page);
      await previousButton(page).waitFor({ timeout: 15_000 });
      await page.waitForTimeout(SETTLE_MS);
    }
    async function previousByKeyboard(page: Page): Promise<void> {
      await previousButton(page).focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => dialogCount(page, 'other.md'), { timeout: 30_000, message: 'Previous stepped back' }).toBe(1);
      await drawerReady(page);
      await expect.poll(() => activeIs(page), { timeout: 10_000, message: 'Previous kept the focus (review 4866 F5)' }).toBe('previous');
    }

    // A follow made from inside the frame, in a person's order: the click on the document gives the frame the focus at the press,
    // and the page hears it before the link is followed (wave 122 fix round 2: a click on the link alone let the follow reach the
    // page first on CI's runner, the other order, which the next case pins). The follow removes the frame that held the focus,
    // and the dialog's own focus scope puts it on the panel. At 1280 that is the whole of it: Previous is the same element
    // throughout, and the landing is the same without the lapse. At 390 the phone head draws a new Previous for the page; the
    // follow lapses the ask (D-9506), so that Previous does not take the focus, as it did on main.
    it('after Previous by the keyboard, a link followed from inside the frame, with the focus in the frame, leaves the focus on the panel, never on Previous', async () => {
      await withSession(view, async ({ page }) => {
        await twoSteps(page);
        await previousByKeyboard(page);
        await focusIntoDocument(page);
        await clickInFrame(page, 'back to the first');
        await expect.poll(() => dialogCount(page, SPEC), { timeout: 30_000, message: 'the link was followed' }).toBe(1);
        await drawerReady(page);
        await previousButton(page).waitFor({ timeout: 15_000 });
        for (const ms of [0, 1_500]) {
          await page.waitForTimeout(ms);
          expect(await activeIs(page), compact(view)
            ? `${ms} ms after the follow: on the panel, not on the Previous the phone head drew for the page (the ask lapsed at the follow)`
            : `${ms} ms after the follow: on the panel, where the dialog's focus scope put it once the frame that held it was gone`).toBe('panel');
        }
      });
    }, T);

    // The other order, which neither a person's click nor a keyboard follow makes: the link activated with no focus move (a
    // script's click inside the frame), so the follow reaches the page while its focus is still on Previous (measured on the
    // builds of main and of this branch, wave 122 fix round 2). At 1280 Previous is never drawn again, so it keeps the focus it
    // never lost, as on main: today's landing, not the wanted end (`close-fu-drawer-previous-focus-ask-gaps`). At 390 the phone
    // head draws a new Previous for the page, and the follow lapses the ask, so it does not take the focus and the dialog's
    // focus scope puts it on the panel. Main's new Previous took it: this arm reddens without the lapse whatever the timing.
    it('after Previous by the keyboard, a link in the frame activated with no focus move: the panel at 390 (the ask lapsed at the follow), Previous at 1280 as on main (today\'s landing, not the wanted end)', async () => {
      await withSession(view, async ({ page }) => {
        await twoSteps(page);
        await previousByKeyboard(page);
        const frame = await frameOf(page);
        await frame.getByRole('link', { name: 'back to the first', exact: true }).first().waitFor({ timeout: 60_000 });
        expect(await activeIs(page), 'the focus is on Previous as the link fires').toBe('previous');
        const fired = await frame.evaluate((name) => {
          const a = [...document.querySelectorAll('a')].find((x) => x.textContent?.trim() === name);
          a?.click();
          return a !== undefined;
        }, 'back to the first');
        expect(fired, 'the link was clicked by a script inside the frame').toBe(true);
        await expect.poll(() => dialogCount(page, SPEC), { timeout: 30_000, message: 'the link was followed' }).toBe(1);
        await drawerReady(page);
        await previousButton(page).waitFor({ timeout: 15_000 });
        for (const ms of [0, 1_500]) {
          await page.waitForTimeout(ms);
          expect(await activeIs(page), compact(view)
            ? `${ms} ms after the follow: on the panel, not on the Previous the phone head drew for the page (the ask lapsed at the follow; main's took it)`
            : `${ms} ms after the follow: still on Previous, which kept the focus it never lost, as on main; today's landing, not the wanted end (close-fu-drawer-previous-focus-ask-gaps)`).toBe(compact(view) ? 'panel' : 'previous');
        }
      });
    }, T);

    // Where a resize leaves the focus with no Previous pressed at all (measured on main, wave 122): from a phone width up to 800 and
    // back, Close is the same element and keeps it; from 1280 down to 390 the head is drawn in its phone form, Close is a new
    // element, and the focus falls to the panel, and stays there back at 1280. The case holds Previous to that: it never takes it.
    // The panel landing is main's own behaviour, not the wanted end state: keeping Close's focus across the head's forms is the
    // ticket `close-fu-drawer-close-focus-across-head-forms` (the coordinator's call 4579).
    it('after Previous by the keyboard and the focus moved on to Close, a resize across the phone width and back never puts it on Previous: Close from 390, the panel from 1280 (the phone head draws a new Close; today\'s landing, not the wanted end)', async () => {
      await withSession(view, async ({ page }) => {
        await twoSteps(page);
        await previousByKeyboard(page);
        const close = control(page, DRAWER_CLOSE);
        await close.focus();
        expect(await activeIs(page)).toBe(DRAWER_CLOSE);
        const size = page.viewportSize()!;
        const expected = compact(view) ? DRAWER_CLOSE : 'panel';
        for (const width of [compact(view) ? 800 : 390, size.width]) {
          await page.setViewportSize({ width, height: size.height });
          await page.waitForTimeout(2_000);
          expect(await activeIs(page), compact(view)
            ? `at ${width} px the focus stays on Close (the same element), never on Previous`
            : `at ${width} px the focus is on the panel, never on Previous: the phone head drew a new Close, as on main with no Previous; today's landing, not the wanted end (close-fu-drawer-close-focus-across-head-forms)`).toBe(expected);
        }
      });
    }, T);

    // Two landings the ask's lapse does not reach, pinned as they are today, not as the wanted end: the ticket
    // `close-fu-drawer-previous-focus-ask-gaps` (review 5595 F1 and F2, the coordinator's call 4614). Both start at 1280, where
    // the head is drawn in its desktop form, so they run in the desktop view only.
    if (!compact(view)) {
      const toPhone = async (page: Page): Promise<void> => {
        await page.setViewportSize({ width: 390, height: page.viewportSize()!.height });
        await page.waitForTimeout(2_000);
      };

      // A click into the reader frame gives the page no focusin (the frame is another process: the page sees a focusout and a
      // window blur), so the ask does not lapse there, and the phone head's Previous takes the focus out of the document. As on main.
      it('after Previous by the keyboard at 1280, a click into the document and a resize to 390 put the focus on Previous, as on main (today\'s landing, not the wanted end)', async () => {
        await withSession(view, async ({ page }) => {
          await twoSteps(page);
          await previousByKeyboard(page);
          await focusIntoDocument(page);
          await toPhone(page);
          expect(await activeIs(page), 'at 390 px the phone head\'s Previous took the focus out of the document: today\'s landing, as on main, not the wanted end (close-fu-drawer-previous-focus-ask-gaps)').toBe('previous');
        });
      }, T);

      // Tab away lapses the ask and Shift+Tab back raises nothing, so the phone head's new Previous does not take the focus and it
      // falls to the panel. Main kept it on Previous: a loss against main, accepted for this wave (call 4614).
      it('after Previous by the keyboard at 1280, Tab away and Shift+Tab back to Previous, then a resize to 390 put the focus on the panel, where main kept Previous (today\'s landing, not the wanted end)', async () => {
        await withSession(view, async ({ page }) => {
          await twoSteps(page);
          await previousByKeyboard(page);
          await page.keyboard.press('Tab');
          await expect.poll(() => activeIs(page), { timeout: 5_000, message: 'Tab moved the focus off Previous' }).not.toBe('previous');
          await page.keyboard.press('Shift+Tab');
          await expect.poll(() => activeIs(page), { timeout: 5_000, message: 'Shift+Tab brought it back to Previous' }).toBe('previous');
          await toPhone(page);
          expect(await activeIs(page), 'at 390 px the focus is on the panel: the phone head drew a new Previous that does not take it, where main kept the focus on Previous; today\'s landing, not the wanted end (close-fu-drawer-previous-focus-ask-gaps)').toBe('panel');
        });
      }, T);
    }
  });
}

// ---- the Docs page itself -----------------------------------------------------------------------------------------------
/** Runs `body` on the Docs page at the document, with no session and no drawer, once its reader frame is up. The whole open
 *  (the route, the goto and the wait for the reader) runs inside the try that closes the context, so a reader that never comes
 *  up leaves nothing open. */
async function withDocsPage(view: AppView, body: (app: OpenedApp) => Promise<void>): Promise<void> {
  const app = await openApp(browser, { ...view, tab: 'console' }, { api: {}, fleetFrames: [] });
  try {
    const { page, ctx } = app;
    const tree = treeOk({ entries: [entry('specs', SPEC, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(DOC) } })] });
    await ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
      const url = new URL(route.request().url());
      const payload = url.pathname.endsWith('/tree') ? treeResponse(tree) : {
        ok: true, contentClass: 'markdown', from: 'ccd', show: {
          v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: SPEC,
          size: Buffer.byteLength(DOC), sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
        },
      };
      await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
    });
    await page.goto(`${server.origin}/docs/project-a/specs/${SPEC}?ref=ws/one`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null, undefined, { timeout: 90_000 });
    await body(app);
  } finally {
    await app.ctx.close();
  }
}

for (const view of MAIN) {
  describe(`the Docs page, ${named(view)}`, () => {
    it('a same-page fragment link in the plain view scrolls in place, adds no entry, and its href is the page\'s address plus the fragment', async () => {
      await withDocsPage(view, async (app) => {
        const { page } = app;
        if (compact(view)) await page.locator('.docs-head .docs-title').click();
        await page.getByRole('button', { name: /^Export \(plain view\)/ }).click();
        const link = page.locator('.docs-screen a[href$="#part-30"]').first();
        await link.waitFor({ timeout: 30_000 });
        const where = await page.evaluate(() => ({ at: location.origin + location.pathname + location.search, length: history.length, y: window.scrollY }));
        const href = await link.getAttribute('href');
        expect(await link.evaluate((a) => new URL(a.getAttribute('href')!, location.href).href), 'the href resolves to the page\'s own address plus the fragment')
          .toBe(`${where.at}#part-30`);
        expect(href, 'drawn as the address plus the fragment, not a bare fragment').not.toBe('#part-30');
        // The plain view's headings carry no ids (measured), so a heading link has nothing to scroll to; the document's one footnote
        // does (`#user-content-fn-1`), at its end, far below the reference, so its click really scrolls.
        const note = page.locator('.docs-screen article a[href*="fn-1"]').first();
        const noteTarget = page.locator('.docs-screen article li[id$="fn-1"]').first();
        await note.waitFor({ timeout: 30_000 });
        expect(await note.evaluate((a) => new URL(a.getAttribute('href')!, location.href).href), 'the note\'s href resolves the same way')
          .toMatch(new RegExp(`^${where.at.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}#`));
        const topBefore = await noteTarget.evaluate((li) => li.getBoundingClientRect().top);
        expect(topBefore, 'the footnote is below the window before the click').toBeGreaterThan(innerHeightOf(view));
        await note.click();
        await page.waitForTimeout(600);
        const after = await page.evaluate(() => ({ length: history.length, at: location.origin + location.pathname + location.search + location.hash }));
        expect(after.length, 'no history entry added').toBe(where.length);
        expect(after.at, 'the address does not move: the click scrolls in place').toBe(where.at);
        const top = await noteTarget.evaluate((li) => li.getBoundingClientRect().top);
        expect(top, 'the footnote is scrolled into the window (its top at the window\'s, to a pixel)').toBeGreaterThanOrEqual(-1);
        expect(top, 'in place').toBeLessThan(innerHeightOf(view));
        expect(app.errors).toEqual([]);
      });
    }, T);
  });
}
const innerHeightOf = (v: AppView): number => (v.width < 900 ? 844 : 900);

// ---- a frame that takes the focus while a sheet is open -------------------------------------------------------------------
// A click in the reader frame (a cross-process frame) gives the frame the focus at its mousedown, and the page hears of it
// from the browser later. Usually that is before the frame's link message has opened the external-link sheet; when it is
// after, the page's blur lands on the open sheet (a focusout with no related target, then the window's blur, with the iframe
// as the active element), which Radix's trap lets go. These cases force that order: the frame takes the focus after the
// sheet holds it, through focus() inside the frame under the test's user activation, which reaches the page as the same
// events the late notice does.
// The late notice also decided the sheet's opener (wave 89): the sheet records the element active at its open, which was
// then the drawer's panel, so a close gave the focus to the panel, not the frame (the first case's last assertion, red in
// three full runs in about five hours). The reader now gives the frame the page's focus before a frame message opens a sheet
// (`ReaderFrame`'s `askFromFrame`, the bridge's `focusIfAway`), so the opener is the frame in either order; the forced case
// below fires the frame's link with no focus at all, and is red without that.

/** The frame focuses its link named `name`, as the browser does at a mousedown in it; answers the frame's active element. */
const frameTakesFocus = (frame: Frame, name: string): Promise<string> => frame.evaluate((n) => {
  const a = [...document.querySelectorAll<HTMLElement>('a')].find((x) => x.textContent === n);
  a?.focus();
  return document.activeElement?.tagName.toLowerCase() ?? 'null';
}, name);

/** Whether the page's active element is the drawer's reader frame. */
const drawerFrameActive = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.activeElement?.matches('.docs-drawer .docs-reader iframe') ?? false);

/** Waits up to 10 s for the drawer's reader frame to be the page's active element after a sheet over it closed. On a miss the
 *  failure names `what`, the page's and the frame's active elements, and both focus records merged in order (`FOCUS_TRACE`,
 *  when the case installed it), as `expectSheetHoldsFocus` does. */
async function expectFocusBackOnFrame(page: Page, frame: Frame, what: string): Promise<void> {
  const end = Date.now() + 10_000;
  for (;;) {
    if (await drawerFrameActive(page)) return;
    if (Date.now() >= end) break;
    await page.waitForTimeout(100);
  }
  const p = await focusState(page);
  const f = await focusState(frame).catch((e: unknown) => ({ active: `unread: ${String(e)}`, hasFocus: false, visibility: '?', trace: [] }));
  const order = [...p.trace, ...f.trace].sort((a, b) => Number(a[0]) - Number(b[0])).map((e) => `  ${e.join(' ')}`);
  expect.fail([
    `${what}: it did not within 10 s.`,
    `page: active ${p.active}, hasFocus ${p.hasFocus}, ${p.visibility}`,
    `frame: active ${f.active}, hasFocus ${f.hasFocus}, ${f.visibility}`,
    'events (ms since the epoch, side, event):',
    ...order,
  ].join('\n'));
}

/** Every scroll position a focus could move, as one string: the page's scroller, each element of the page scrolled off its
 *  start or able to scroll (the drawer's panel and its body among them, but nothing inside another dialog, the sheet over the
 *  drawer), and, unless `frame` is false, the drawer's reader frame's own scroll. */
const scrollsOf = async (page: Page, frame = true): Promise<string> => {
  const own = await page.evaluate(() => {
    const out: string[] = [`page ${Math.round(document.scrollingElement?.scrollTop ?? 0)}`];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const d = el.closest('[role="dialog"]');
      if (d !== null && !d.matches('[data-sheet-stops]') && d.querySelector('[data-sheet-stops]') === null) continue;
      if (el.scrollTop !== 0 || el.scrollLeft !== 0 || el.scrollHeight > el.clientHeight + 1) {
        out.push(`${el.tagName.toLowerCase()}.${typeof el.className === 'string' ? el.className.split(' ')[0] : ''} ${Math.round(el.scrollTop)},${Math.round(el.scrollLeft)}`);
      }
    }
    return out.join('; ');
  });
  return frame ? `${own}; frame ${await frameScroll(page)}` : own;
};

/** The frame's link named `name` is activated with no mousedown and no focus (an element's own `click()`), so the frame's
 *  link message reaches the page while the page's focus is where it was: the late order, forced. Answers whether the frame's
 *  document read as focused when it sent the click. */
const frameClicksUnfocused = (frame: Frame, name: string): Promise<boolean> => frame.evaluate((n) => {
  const a = [...document.querySelectorAll<HTMLElement>('a')].find((x) => x.textContent === n);
  if (!a) throw new Error(`the link ${n} is not in the frame`);
  const had = document.hasFocus();
  a.click();
  return had;
}, name);

for (const view of MAIN) {
  describe(`a frame that takes the focus while a sheet is open, ${named(view)}`, () => {
    it('the external-link sheet over the drawer takes the focus back from the reader frame, and the drawer under it does not', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await page.evaluate(FOCUS_TRACE('page'));
        await frame.evaluate(FOCUS_TRACE('frame'));
        await clickInFrame(page, 'outside');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        expect(await frameTakesFocus(frame, 'outside'), 'the frame took the focus').toBe('a');
        // Two sheets are open: the one on top holds it, never the drawer's panel under it.
        await expectSheetHoldsFocus(page, sheet, frame);
        // Closed, the top sheet still gives the focus back to its opener inside the drawer under it.
        await page.keyboard.press('Escape');
        await expect.poll(() => sheet.count(), { timeout: 10_000, message: 'the sheet closed' }).toBe(0);
        expect(await drawerCount(page), 'the drawer stays').toBe(1);
        // The sheet recorded the drawer's own reader frame as its opener (the frame held the focus when the link opened it).
        await expectFocusBackOnFrame(page, frame, 'the focus is back on the drawer\'s reader frame, the sheet\'s opener');
      });
    }, T);

    it('the sheet a frame\'s link opened before the page heard the frame took the focus gives the focus back to that frame', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await page.evaluate(FOCUS_TRACE('page'));
        await frame.evaluate(FOCUS_TRACE('frame'));
        // The link appears once the frame has drawn its document.
        await frame.getByRole('link', { name: 'outside', exact: true }).first().waitFor({ timeout: 60_000 });
        expect(await drawerFrameActive(page), 'before: the page\'s focus is outside the frame').toBe(false);
        const opened = await page.evaluate(() => {
          const a = document.activeElement;
          return a ? a.tagName.toLowerCase() + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ')[0] : '') : 'null';
        });
        const before = await scrollsOf(page);
        const beforeOutside = await scrollsOf(page, false);
        expect(await frameClicksUnfocused(frame, 'outside'), 'the frame did not hold the focus when its link fired').toBe(false);
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        expect(await scrollsOf(page), 'the focus given to the frame scrolled nothing: the page, the drawer and the frame stand').toBe(before);
        // Then the frame's notice: the frame takes the focus, as the browser's late report of the mousedown delivers it.
        expect(await frameTakesFocus(frame, 'outside'), 'the frame took the focus').toBe('a');
        await expectSheetHoldsFocus(page, sheet, frame);
        await page.keyboard.press('Escape');
        await expect.poll(() => sheet.count(), { timeout: 10_000, message: 'the sheet closed' }).toBe(0);
        expect(await drawerCount(page), 'the drawer stays').toBe(1);
        await expectFocusBackOnFrame(page, frame, `the focus is back on the reader frame whose link opened the sheet (active at the link: ${opened})`);
        // The frame's own scroll is left out here: the case's own focus inside it, standing in for the notice, may scroll it.
        expect(await scrollsOf(page, false), 'and after the close: the page and the drawer stand').toBe(beforeOutside);
      });
    }, T);

    it('a link opened with Enter inside the frame, which holds the focus: no focus moves before the sheet, and after Cancel the frame has it', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await page.evaluate(FOCUS_TRACE('page'));
        await frame.evaluate(FOCUS_TRACE('frame'));
        await frame.getByRole('link', { name: 'outside', exact: true }).first().waitFor({ timeout: 60_000 });
        expect(await frameTakesFocus(frame, 'outside'), 'the frame\'s link has the frame\'s focus').toBe('a');
        await expectFocusBackOnFrame(page, frame, 'before Enter: the page has heard that the frame holds the focus');
        // A fresh page record from here: what the page's focus does between the Enter and the sheet's insertion.
        await page.evaluate(FOCUS_TRACE('page'));
        await page.keyboard.press('Enter');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        // The page's focus record up to the sheet's own focusin (its panel takes the focus as it mounts; the record's
        // `dialog-added` comes from a mutation observer, after it): nothing before that, since the frame held the page's focus.
        const moves = (await focusState(page)).trace.filter((e) => e[2] === 'focusin' || e[2] === 'focusout');
        const own = moves.findIndex((e) => e[2] === 'focusin' && String(e[3]).endsWith('@dialog'));
        expect(own, 'the sheet\'s own focusin is on the page\'s record').toBeGreaterThanOrEqual(0);
        expect(moves.slice(0, own).map((e) => e.join(' ')),
          'no focus moved on the page before the sheet took it: the frame held it, so nothing was asked of it').toEqual([]);
        const frameActive = (): Promise<string> => frame.evaluate(() => {
          const a = document.activeElement;
          return a instanceof HTMLAnchorElement ? a.textContent ?? '' : a?.tagName.toLowerCase() ?? 'null';
        });
        // Chrome takes the frame's own focus off its link when the sheet takes the page's (a focusout with no related target in
        // the frame, at the sheet's open: measured, with and without this wave's change), so the frame's element while the sheet
        // is open is what Cancel gives the focus back to inside it. The give-back moves nothing inside the frame.
        const whileOpen = await frameActive();
        await sheet.getByRole('button', { name: 'Cancel' }).click();
        await sheet.waitFor({ state: 'detached', timeout: 15_000 });
        expect(await drawerCount(page), 'the drawer stays').toBe(1);
        await expectFocusBackOnFrame(page, frame, 'after Cancel the reader frame is the page\'s active element');
        const trace = (await focusState(frame)).trace.map((e) => e.join(' ')).join(' | ');
        expect(await frameActive(), `inside the frame, the element it held while the sheet was open (frame events: ${trace})`).toBe(whileOpen);
      });
    }, T);

    it('over the plain Docs page, the same sheet takes the focus back from the reader frame and gives it back to that frame at its close', async () => {
      await withDocsPage(view, async (app) => {
        const { page } = app;
        const frame = await (await page.locator('.docs-reader iframe').elementHandle())?.contentFrame();
        if (!frame) throw new Error('the Docs page\'s reader frame is absent');
        await page.evaluate(FOCUS_TRACE('page'));
        await frame.evaluate(FOCUS_TRACE('frame'));
        const end = Date.now() + 60_000;
        for (;;) {
          const link = frame.getByRole('link', { name: 'outside', exact: true });
          if (await link.count() > 0) { await link.first().click(); break; }
          if (Date.now() > end) throw new Error('the link outside never appeared in the Docs page\'s frame');
          await page.waitForTimeout(250);
        }
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        expect(await frameTakesFocus(frame, 'outside'), 'the frame took the focus').toBe('a');
        await expectSheetHoldsFocus(page, sheet, frame);
        // The give-back on the Docs page itself, as the drawer's cases check it (review 4750 F2).
        await page.keyboard.press('Escape');
        await expect.poll(() => sheet.count(), { timeout: 10_000, message: 'the sheet closed' }).toBe(0);
        await expect.poll(() => page.evaluate(() => document.activeElement?.matches('.docs-reader iframe') ?? false),
          { timeout: 10_000, message: 'the focus is back on the Docs page\'s reader frame whose link opened the sheet' }).toBe(true);
        expect(app.errors).toEqual([]);
      });
    }, T);

    // No "closing" case: the reader's sheets leave the page in the first animation frame after their close (measured), so
    // no sheet outside a reader frame is ever mounted and closing; the drawer, the one sheet here with an exit, holds its frame.
    it('a frame inside the open drawer keeps the focus a click gave it, and again after the sheet is cancelled and the frame takes the focus', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await frame.getByRole('heading', { name: 'Part 1', exact: true }).click();
        await expect.poll(() => drawerFrameActive(page), { timeout: 10_000, message: 'the click gave the frame the focus' }).toBe(true);
        await page.waitForTimeout(1000);
        expect(await drawerFrameActive(page), 'the frame keeps it').toBe(true);
        expect(await frame.evaluate(() => document.hasFocus()), 'the frame reads as focused').toBe(true);
        await clickInFrame(page, 'outside');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        await sheet.getByRole('button', { name: 'Cancel' }).click();
        await sheet.waitFor({ state: 'detached', timeout: 15_000 });
        expect(await frameTakesFocus(frame, 'outside'), 'the frame took the focus').toBe('a');
        await page.waitForTimeout(1000);
        expect(await drawerFrameActive(page), 'the frame keeps it: the drawer, open alone again, holds its own frame').toBe(true);
      });
    }, T);

    // Headless Chrome sends the page no blur and no focus when another page is brought to the front (measured), so the case
    // sends the window's blur and focus itself, as a switch away and back delivers them. The page's active element is the BODY
    // for it: with the sheet's own element, or a child of it (Cancel), active, the hook returns at its frame test (that element
    // is no frame), and with the frame clause deleted its "inside the panel" test returns next, so such a case passes with or
    // without the frame clause. With the body active, nothing after the frame test stops the hook, so only the frame clause keeps
    // it from moving the focus to the panel.
    it('a switch away and back with the sheet open and the body active moves no focus', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await clickInFrame(page, 'outside');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await expectSheetHoldsFocus(page, sheet, frame);
        const held = (): Promise<string> => page.evaluate(() => {
          const a = document.activeElement;
          return a ? a.tagName.toLowerCase() + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ')[0] : '') : 'null';
        });
        // A focusout with no related target: the sheet's trap lets it go, so the focus rests on the body.
        await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
        expect(await page.evaluate(() => document.activeElement === document.body), 'the body is active before the switch').toBe(true);
        const before = await held();
        await page.evaluate(FOCUS_TRACE('page'));
        await page.evaluate(() => { dispatchEvent(new FocusEvent('blur')); });
        await page.waitForTimeout(300);
        await page.evaluate(() => { dispatchEvent(new FocusEvent('focus')); });
        await page.waitForTimeout(300);
        const trace = await page.evaluate(() => (window as unknown as { __focusTrace: unknown[][] }).__focusTrace);
        expect(trace.filter((e) => e[2] === 'window-blur' || e[2] === 'window-focus').length, 'the switch was delivered').toBe(2);
        expect(trace.filter((e) => e[2] === 'focusin' || e[2] === 'focusout').length, 'no focusin or focusout on the page across the switch').toBe(0);
        expect(await held(), 'the same element holds the focus: still the body').toBe(before);
        expect(await page.evaluate(() => document.activeElement === document.body), 'the body, not the sheet\'s panel').toBe(true);
      });
    }, T);
  });
}

// ---- measures that report, never gate ------------------------------------------------------------------------------------
for (const view of MAIN) {
  describe(`what the drawer measures about itself, ${named(view)}`, () => {
    it('the height transition between the stops (overshoot), and whether the reader keeps its place when the height changes', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const sample = (ms: number): Promise<number[]> => page.evaluate((span) => new Promise<number[]>((resolve) => {
          const p = document.querySelector('[data-sheet-stops]') as HTMLElement;
          const out: number[] = [];
          const t0 = performance.now();
          const tick = (): void => {
            out.push(p.getBoundingClientRect().height);
            if (performance.now() - t0 < span) requestAnimationFrame(tick);
            else resolve(out);
          };
          tick();
        }), ms);
        const rest = (await geo(page)).height;
        // Where does the reader stand: its scroll and the heading nearest its top.
        const reading = async (): Promise<{ y: number; top: string | null; share: number }> => (await frameOf(page)).evaluate(() => {
          const se = document.scrollingElement!;
          const h = [...document.querySelectorAll('h2')].find((x) => x.getBoundingClientRect().top >= 0);
          return { y: Math.round(se.scrollTop), top: h?.id ?? null, share: Math.round(1000 * se.scrollTop / Math.max(1, se.scrollHeight)) / 1000 };
        });
        await clickInFrame(page, 'part 20');
        await page.waitForTimeout(800);
        const atRest = await reading();
        const up = sample(1600);
        await control(page, 'Expand').click();
        const upHeights = await up;
        const expanded = (await geo(page)).height;
        await page.waitForTimeout(400);
        const atExpanded = await reading();
        const down = sample(1600);
        await control(page, 'Collapse').click();
        const downHeights = await down;
        await page.waitForTimeout(400);
        const backAtRest = await reading();
        const over = Math.max(0, Math.max(...upHeights) - expanded);
        const under = Math.max(0, rest - Math.min(...downHeights));
        console.log(`DRAWER-FIGURE ${JSON.stringify({
          view: named(view), rest, expanded, overshootUpPx: Math.round(over * 10) / 10, undershootDownPx: Math.round(under * 10) / 10,
          samplesUp: upHeights.length, samplesDown: downHeights.length, atRest, atExpanded, backAtRest,
        })}`);
        expect(upHeights.at(-1), 'the transition ends at the stop').toBeCloseTo(expanded, 0);
        expect(downHeights.at(-1)).toBeCloseTo(rest, 0);
      });
    }, T);
  });
}

// ---- the chrome above the document (wave 93) -------------------------------------------------------------------------------
/** Line one and line two, as the browser lays them out (wave 93): the rows above the frame (each visible part of the head, or of
 *  the drawer's own bar row, grouped by its top), the visible copies of the file name, and the bar's controls with their boxes. A
 *  copy is visible when it has a box over 1 px both ways (the dialog's hidden name is 1 px and clipped). */
interface LineOne {
  readonly frameTop: number;
  readonly rows: number;
  /** Each part above the frame, its class, its top from the panel's and its height: a row that wraps inside itself is one part,
   *  so its height, not the count of rows, is what shows it. */
  readonly parts: readonly { readonly cls: string; readonly top: number; readonly height: number }[];
  readonly names: readonly string[];
  readonly panelRight: number;
  /** The phone's title or label (the one bar's title, the row's label), its width; `null` at a desk. */
  readonly titleWidth: number | null;
  /** The phone row's own icons left on it, and those moved to the top of Page details (D-9288), each by name, in DOM order. */
  readonly rowIcons: readonly string[];
  readonly movedIcons: readonly string[];
  readonly controls: readonly {
    readonly name: string; readonly text: string; readonly left: number; readonly right: number; readonly top: number;
    readonly width: number; readonly height: number;
  }[];
}
const lineOne = (page: Page, file: string): Promise<LineOne> => page.evaluate((name) => {
  const p = document.querySelector('[data-sheet-stops]') as HTMLElement;
  const pr = p.getBoundingClientRect();
  const frame = p.querySelector('.docs-reader iframe');
  const frameTop = frame === null ? Number.POSITIVE_INFINITY : frame.getBoundingClientRect().top - pr.top;
  const parts = [...p.querySelectorAll('.docs-head > *, .docs-drawer > .docs-drawer-bar')]
    .map((el) => ({ cls: el.className, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.height > 1 && r.width > 1 && r.bottom - pr.top <= frameTop + 0.5);
  const tops: number[] = [];
  for (const { r } of parts) if (!tops.some((t) => Math.abs(t - r.top) < 4)) tops.push(r.top);
  const names: string[] = [];
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    if (!(n.textContent ?? '').includes(name)) continue;
    const el = n.parentElement!;
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden') names.push(el.className || el.tagName.toLowerCase());
  }
  const controls = [...p.querySelectorAll<HTMLElement>('button, a')].filter((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom - pr.top <= frameTop + 0.5;
  }).map((b) => {
    const r = b.getBoundingClientRect();
    const text = (b.textContent ?? '').trim();
    return { name: b.getAttribute('aria-label') ?? text, text, left: r.left, right: r.right, top: r.top - pr.top, width: r.width, height: r.height };
  });
  const title = p.querySelector('.docs-compact-bar > .docs-title, .docs-compact-bar > .docs-compact-label');
  const iconNames = (sel: string): string[] => [...p.querySelectorAll<HTMLElement>(sel)].map((b) => b.getAttribute('aria-label') ?? '');
  return {
    frameTop, rows: tops.length, names, panelRight: pr.right, controls,
    parts: parts.map(({ cls, r }) => ({ cls, top: r.top - pr.top, height: r.height })),
    titleWidth: title === null ? null : title.getBoundingClientRect().width,
    rowIcons: iconNames('.docs-compact-bar > .docs-tool, .docs-compact-bar > .docs-share, .docs-compact-bar > .docs-export, .docs-compact-bar > .docs-reader-mode'),
    movedIcons: iconNames('.docs-moved-icons > button'),
  };
}, file);

/** The one bar's own tools for a spec, in the bar's order (`oneBarTools`), by name: the icons the drawer's give-way may move. The
 *  drawer's documents are specs, and the drawer offers no Reader mode, so these are the bar's whole set there. */
const ONE_BAR_ICONS: readonly string[] = oneBarTools('specs').map((t) => DOCS_TOOL_TEXT[t]);
const LINE_VIEWS: readonly AppView[] = [
  { width: 320, skin: REFINED, theme: 'light' }, { width: 360, skin: REFINED, theme: 'light' }, { width: 390, skin: REFINED, theme: 'light' },
  { width: 900, skin: INSTRUMENT, theme: 'light' }, { width: 1280, skin: INSTRUMENT, theme: 'light' },
];
for (const view of LINE_VIEWS) {
  describe(`the drawer's chrome on one or two lines (wave 93), ${named(view)}`, () => {
    // The plain committed state, read fresh: the state the frame-top budget is for (review 4866, the ruling on F2). Below 600 px its
    // chip on line two is the refresh icon, so line two is one row with the branch readable; the states with more to say are below.
    it('the frame sits under the budget, with at most two rows above it, the file name drawn once, and the bar on line one', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        for (const withPrevious of [false, true]) {
          if (withPrevious) {
            await clickInFrame(page, 'the other doc');
            await drawerReady(page);
            await control(page, DRAWER_PREVIOUS).waitFor({ timeout: 30_000 });
            await page.waitForTimeout(SETTLE_MS);
          }
          const file = withPrevious ? 'other.md' : SPEC;
          const at = `${withPrevious ? 'with' : 'without'} Previous`;
          const m = await lineOne(page, file);
          console.log(`DRAWER-LINES ${JSON.stringify({ view: named(view), withPrevious, frameTop: m.frameTop, rows: m.rows, parts: m.parts, names: m.names, titleWidth: m.titleWidth, rowIcons: m.rowIcons, movedIcons: m.movedIcons, controls: m.controls.map((c) => `${c.name}@${Math.round(c.left)}+${Math.round(c.width)}/${Math.round(c.top)}`) })}`);
          expect(m.frameTop, `${at}: the frame's top`).toBeLessThanOrEqual(DRAWER_FRAME_TOP_MAX[compact(view) ? 'phone' : 'desk']);
          expect(m.rows, `${at}: rows above the frame`).toBeLessThanOrEqual(2);
          for (const part of m.parts) expect(part.height, `${at}: ${part.cls} is one line, not wrapped`).toBeLessThanOrEqual(TAP + 4);
          if (compact(view)) {
            expect(m.names.length, `${at}: the file name at most once`).toBeLessThanOrEqual(1);
            await expectBranchFloor(page, at);
          } else expect(m.names, `${at}: the file name once, as the last crumb`).toEqual(['docs-crumb-here']);
          const one = (name: string) => m.controls.filter((c) => c.name === name);
          expect(one(DRAWER_CLOSE), `${at}: one Close`).toHaveLength(1);
          expect(one(DRAWER_EXPAND), `${at}: one Expand`).toHaveLength(1);
          expect(one(DRAWER_PREVIOUS), `${at}: Previous`).toHaveLength(withPrevious ? 1 : 0);
          const close = one(DRAWER_CLOSE)[0]!;
          const expand = one(DRAWER_EXPAND)[0]!;
          const back = one(DOCS_HEAD_TEXT.back)[0];
          // The three never fold: on line one, inside the panel, each a whole tap; Close the last control on that line.
          for (const c of [close, expand, ...one(DRAWER_PREVIOUS)]) {
            expect(Math.abs(c.top - close.top), `${at}: ${c.name} on Close's line`).toBeLessThan(2);
            expect(c.right, `${at}: ${c.name} inside the panel`).toBeLessThanOrEqual(m.panelRight + 0.5);
            expect(c.height, `${at}: ${c.name}'s height`).toBeGreaterThanOrEqual(TAP);
            expect(c.width, `${at}: ${c.name}'s width`).toBeGreaterThanOrEqual(TAP);
          }
          // Nothing else on the two lines gives way below a control either: every control above the frame is inside the panel, and on
          // a phone, where every one is a tap, none is narrower or shorter than one (the one bar's title is a control: it opens Page
          // details).
          for (const c of m.controls) {
            expect(c.right, `${at}: ${c.name} inside the panel`).toBeLessThanOrEqual(m.panelRight + 0.5);
            if (compact(view)) {
              expect(c.width, `${at}: ${c.name}'s width`).toBeGreaterThanOrEqual(TAP);
              expect(c.height, `${at}: ${c.name}'s height`).toBeGreaterThanOrEqual(TAP);
            }
          }
          const onLine = m.controls.filter((c) => Math.abs(c.top - close.top) < 2);
          expect(Math.max(...onLine.map((c) => c.right)), `${at}: Close is last on line one`).toBe(close.right);
          if (withPrevious) {
            const previous = one(DRAWER_PREVIOUS)[0]!;
            expect(Math.min(...onLine.map((c) => c.left)), `${at}: Previous is first on line one`).toBe(previous.left);
            if (back !== undefined) expect(previous.right, `${at}: Previous before back`).toBeLessThanOrEqual(back.left + 0.5);
          }
          // Copy (D-9288, the 320 px ruling): its icon below 600 px, named and titled by its word; its word at 600 and wider.
          const copy = one(DOCS_HEAD_TEXT.copyCommit);
          expect(copy, `${at}: one copy on line two`).toHaveLength(1);
          expect(copy[0]!.text, `${at}: copy's face`).toBe(compact(view) ? '' : DOCS_HEAD_TEXT.copyCommit);
          if (compact(view)) {
            // The phone's give-way (D-9288): the row's own icons, those left on it then those moved, are the bar's whole set in its
            // order; each moved one is at the top of Page details, one tap away.
            expect([...m.rowIcons, ...m.movedIcons], `${at}: the row's icons, kept then moved, in the row's order`).toEqual(ONE_BAR_ICONS);
            if (m.movedIcons.length > 0) {
              const title = page.locator(`${PANEL} .docs-compact-bar > .docs-title`);
              await title.click();
              const top = await page.evaluate(() => {
                const panelEl = document.querySelector('.docs-drawer .docs-more-panel:not([hidden])');
                const first = panelEl?.firstElementChild;
                return first?.classList.contains('docs-moved-icons') === true
                  ? [...first.querySelectorAll('button')].map((b) => ({ name: b.getAttribute('aria-label') ?? '', h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width }))
                  : null;
              });
              expect(top?.map((b) => b.name), `${at}: the moved icons open Page details, in the row's order`).toEqual(m.movedIcons);
              for (const b of top ?? []) expect(Math.min(b.h, b.w), `${at}: ${b.name} in Page details is a whole tap`).toBeGreaterThanOrEqual(TAP);
              await title.click();
            }
          }
        }
        // At 320 Previous takes the title's room: something must have moved, so the case above read Page details.
        if (view.width === 320) expect((await lineOne(page, 'other.md')).movedIcons.length, 'at 320 with Previous an icon moved').toBeGreaterThan(0);
      }, { tree: FRESH_TREE });
    }, T);

    if (compact(view)) {
      it('the Docs page outside the drawer: the phone head is the one main draws (no give-way, copy in its word)', async () => {
        await withDocsPage(view, async ({ page }) => {
          // The reader frame is ready before the head's one bar has its tools (review 4866 F3): wait for the bar's tools, then read once.
          await page.waitForFunction((want) => {
            const have = [...document.querySelectorAll<HTMLElement>('.docs-compact-bar > .docs-tool')].map((b) => b.getAttribute('aria-label') ?? '');
            return want.every((w) => have.includes(w));
          }, [...ONE_BAR_ICONS], { timeout: 30_000 });
          const seen = await page.evaluate((readerEnter) => ({
            moved: document.querySelectorAll('.docs-moved-icons').length,
            drawer: document.querySelectorAll('.docs-drawer-tail, .docs-drawer-previous, [data-line-two]').length,
            // The bar's tools only: the page may also offer Reader mode, its last control, which the drawer does not.
            icons: [...document.querySelectorAll<HTMLElement>('.docs-compact-bar > .docs-tool')].map((b) => b.getAttribute('aria-label') ?? '')
              .filter((n) => n !== readerEnter),
            copy: (document.querySelector('.docs-more-panel .docs-copy')?.textContent ?? '').trim(),
          }), READER_MODE_TEXT.enter);
          expect(seen.moved, 'no icon moves on the page').toBe(0);
          expect(seen.drawer, 'nothing of the drawer').toBe(0);
          expect(seen.icons, 'every tool on the bar').toEqual(ONE_BAR_ICONS);
          expect(seen.copy, 'copy in its word').toBe(DOCS_HEAD_TEXT.copyCommit);
        });
      }, T);
    }
  });
}

// ---- line one stays on screen; line two wraps on a phone (wave 93, review 4866 F1, F2) ----------------------------------------
/** A listing long enough to scroll the drawer's body: `TEXTS`' documents and sixty notes. */
const LONG_LISTING = treeOk({
  entries: [
    ...Object.entries(TEXTS).map(([n, t]) => entry('specs', n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
    ...Array.from({ length: 60 }, (_, i) => entry('specs', `note-${String(i).padStart(2, '0')}.md`, { committed: { kind: 'file', blob: BLOB, size: 100 } })),
  ],
});

/** The bar's controls drawn in the panel (Previous, Expand or Collapse, Close), each with whether its box is inside the body's
 *  visible box and whether it is what is painted at its own middle (nothing scrolled over it), and how far the body scrolled. */
interface BarInView {
  readonly scrolled: number;
  readonly controls: readonly { readonly name: string; readonly inside: boolean; readonly onTop: boolean }[];
}
const barInView = (page: Page, names: readonly string[]): Promise<BarInView> => page.evaluate((want) => {
  const p = document.querySelector('[data-sheet-stops]')!;
  const body = p.querySelector('.sheet-body') as HTMLElement;
  const b = body.getBoundingClientRect();
  const controls = want.flatMap((name) => [...p.querySelectorAll<HTMLElement>('button')]
    .filter((x) => (x.getAttribute('aria-label') ?? (x.textContent ?? '').trim()) === name)
    .map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        name,
        inside: r.width > 0 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5 && r.left >= b.left - 0.5 && r.right <= b.right + 0.5,
        onTop: hit !== null && el.contains(hit),
      };
    }));
  return { scrolled: body.scrollTop, controls };
}, names);

/** Scrolls the drawer's body to its end and lets it settle. */
async function scrollBodyToEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const body = document.querySelector('[data-sheet-stops] .sheet-body') as HTMLElement;
    body.scrollTop = body.scrollHeight;
  });
  await page.waitForTimeout(400);
}

/** The three are on screen, unscrolled-over, after the body scrolled to its end: never vacuous (the body did scroll, and each control
 *  is found once). */
function expectBarInView(seen: BarInView, at: string): void {
  expect(seen.scrolled, `${at}: the body scrolled`).toBeGreaterThan(100);
  for (const name of [DRAWER_PREVIOUS, DRAWER_CLOSE]) expect(seen.controls.filter((c) => c.name === name), `${at}: one ${name}`).toHaveLength(1);
  expect(seen.controls.filter((c) => c.name === DRAWER_EXPAND || c.name === DRAWER_WORDS.collapse), `${at}: one Expand or Collapse`).toHaveLength(1);
  for (const c of seen.controls) {
    expect(c.inside, `${at}: ${c.name} inside the body's visible box`).toBe(true);
    expect(c.onTop, `${at}: ${c.name} not scrolled over`).toBe(true);
  }
}

const STICKY_VIEWS = LINE_VIEWS.filter((v) => v.width !== 360);

async function expectScrolledBehind(part: Locator, line: Locator): Promise<void> {
  const box = await part.boundingBox();
  const pinned = await line.boundingBox();
  expect(box, 'scrolling chrome is drawn').not.toBeNull();
  expect(pinned, 'line one is drawn').not.toBeNull();
  expect(box!.y + box!.height, 'the extra chrome scrolled behind line one').toBeLessThanOrEqual(pinned!.y + pinned!.height + 0.5);
}

async function openLongListing(page: Page): Promise<void> {
  await openDrawer(page, refLink(page));
  const up = page.locator(PANEL).getByRole('button', { name: 'Up one level', exact: true });
  await up.waitFor({ timeout: 30_000 });
  await up.click();
  await page.locator(PANEL).getByText('note 59', { exact: true }).waitFor({ timeout: 30_000 });
  await control(page, DRAWER_PREVIOUS).waitFor({ timeout: 30_000 });
}

async function showPlainView(page: Page, view: AppView): Promise<void> {
  if (compact(view)) await page.locator(`${PANEL} .docs-head .docs-title`).click();
  await page.locator(PANEL).getByRole('button', { name: /^Export \(plain view\)/ }).click();
  await page.locator(`${PANEL} article a[href$="#part-30"]`).first().waitFor({ timeout: 30_000 });
}

async function expectBelowLine(page: Page, target: Locator): Promise<void> {
  const line = await page.locator(FIRST_LINE).boundingBox();
  const box = await target.boundingBox();
  expect(line, 'the pinned line is drawn').not.toBeNull();
  expect(box, 'the target is drawn').not.toBeNull();
  expect(box!.y, 'the target starts below the pinned line').toBeGreaterThanOrEqual(line!.y + line!.height - 0.5);
  expect(box!.y, 'the target is onscreen').toBeLessThan((await geo(page)).bottom);
}

/** Start at Close without resetting the body's scroll. Check every forward Tab in the scrolling head, not just the first stop. */
async function expectHeadTabsInView(page: Page): Promise<void> {
  await scrollBodyToEnd(page);
  expect(await page.locator(`${PANEL} .sheet-body`).evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  await control(page, DRAWER_CLOSE).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  const visited = new Set<number>();
  while (true) {
    await page.keyboard.press('Tab');
    const step = await page.locator(`${PANEL} .docs-head`).evaluate((head) => {
      const target = document.activeElement;
      if (!(target instanceof HTMLElement) || !head.contains(target) || head.firstElementChild?.contains(target)) return null;
      const i = Array.from(head.querySelectorAll('*')).indexOf(target);
      const r = target.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const b = head.closest('.sheet-body')!.getBoundingClientRect();
      const lineBottom = head.firstElementChild!.getBoundingClientRect().bottom;
      return { i, name: target.getAttribute('aria-label') ?? target.textContent?.trim(),
        visible: r.height > 0 && r.top >= Math.max(b.top, lineBottom) - 0.5 && r.bottom <= b.bottom + 0.5,
        hit: hit !== null && target.contains(hit) };
    });
    if (step === null) break;
    expect(visited.has(step.i), `${step.name}: Tab advances`).toBe(false);
    visited.add(step.i);
    expect(step.visible, `${step.name}: focused control is visible below the pin`).toBe(true);
    expect(step.hit, `${step.name}: focused control is hittable at its own point`).toBe(true);
  }
  expect(visited.size, 'Tab reached the scrolling head controls').toBeGreaterThan(0);
}

for (const view of STICKY_VIEWS) {
  describe(`line one stays on screen while the body scrolls (wave 93), ${named(view)}`, () => {
    for (const form of ['listing', 'plain view with Page details open'] as const) {
      it(`forward Tab reveals every control below Close on a ${form}, at both stops`, async () => {
        await withSession(view, async ({ page }) => {
          if (form === 'listing') await openLongListing(page);
          else {
            await openDrawer(page, refLink(page));
            await showPlainView(page, view);
            const details = page.locator(`${PANEL} .docs-head [aria-controls][aria-expanded]`).first();
            if (await details.getAttribute('aria-expanded') === 'false') await details.click();
            await page.locator(`${PANEL} .docs-more-panel:not([hidden])`).waitFor({ timeout: 15_000 });
          }
          await expectHeadTabsInView(page);
          await control(page, DRAWER_EXPAND).click();
          await waitStop(page, 'expanded');
          await expectHeadTabsInView(page);
        }, { tree: form === 'listing' ? LONG_LISTING : FRESH_TREE });
      }, T);
    }

    it('keyboard focus on a listing row moves it below the pinned line', async () => {
      await withSession(view, async ({ page }) => {
        await openLongListing(page);
        const rows = page.locator(`${PANEL} .docs-rows .docs-row`);
        const target = rows.nth(22);
        const after = rows.nth(23);
        await after.focus();
        expect(await after.evaluate((el) => el === document.activeElement), 'the next row holds focus before Shift+Tab').toBe(true);
        await target.evaluate((el) => {
          const body = el.closest<HTMLElement>('.sheet-body')!;
          body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 2;
        });
        await page.keyboard.press('Shift+Tab');
        expect(await target.evaluate((el) => el === document.activeElement)).toBe(true);
        await expectBelowLine(page, target);
      }, { tree: LONG_LISTING });
    }, T);

    it('a plain view fragment back-reference lands below the pinned line', async () => {
      await withSession(view, async ({ page }) => {
        await openDrawer(page, refLink(page));
        await showPlainView(page, view);
        const article = page.locator(`${PANEL} article`);
        await article.locator('a[href$="fn-1"]').first().click();
        const back = article.locator('a[href*="fnref"]').first();
        const id = (await back.getAttribute('href'))!.split('#').at(-1)!;
        await back.click();
        await expectBelowLine(page, article.locator(`[id="${id}"]`));
      });
    }, T);
    it('a listing: Previous, Expand and Close stay inside the panel\'s visible box at the end of a long listing', async () => {
      await withSession(view, async ({ page }) => {
        await openLongListing(page);
        const expanded = view.width === 320 || view.width === 900;
        if (expanded) {
          await control(page, DRAWER_EXPAND).click();
          await waitStop(page, 'expanded');
        }
        const body = page.locator(`${PANEL} .sheet-body`);
        const head = body.locator('.docs-head');
        const line = page.locator(FIRST_LINE);
        // Both belong to the head, not its pin: a long listing must be able to scroll them away.
        const scrolling = head.locator('.docs-crumbs, .docs-truth, .docs-actions');
        expect(await scrolling.count(), 'crumbs, status and actions were drawn').toBeGreaterThanOrEqual(3);
        await scrollBodyToEnd(page);
        expectBarInView(await barInView(page, [DRAWER_PREVIOUS, expanded ? DRAWER_WORDS.collapse : DRAWER_EXPAND, DRAWER_CLOSE]), 'a listing');
        for (const part of await scrolling.all()) await expectScrolledBehind(part, line);
        console.log(`DRAWER-PIN ${named(view)}: ${(await line.boundingBox())!.height}px`);
      }, { tree: LONG_LISTING });
    }, T);

    it('the plain view: Previous, Expand and Close stay inside the panel\'s visible box at the document\'s end, Page details shut and open', async () => {
      await withSession(view, async ({ page }) => {
        await openDrawer(page, page.locator('.msg-assist a', { hasText: 'the relative link' }));
        await clickInFrame(page, 'back to the first');
        await drawerReady(page);
        await control(page, DRAWER_PREVIOUS).waitFor({ timeout: 30_000 });
        await showPlainView(page, view);
        const details = page.locator(`${PANEL} .docs-head`).getByRole('button', { name: new RegExp(`^${DOCS_HEAD_TEXT.more}`) });
        const open = async (): Promise<boolean> => page.locator(`${PANEL} .docs-more-panel:not([hidden])`).count().then((n) => n > 0);
        const line = page.locator(FIRST_LINE);
        const two = page.locator(`${PANEL} .docs-head > [data-line-two]`);
        if (await open()) await details.click();
        await scrollBodyToEnd(page);
        expectBarInView(await barInView(page, [DRAWER_PREVIOUS, DRAWER_EXPAND, DRAWER_CLOSE]), 'the plain view, Page details shut');
        await expectScrolledBehind(two, line);
        await details.click();
        await page.locator(`${PANEL} .docs-more-panel:not([hidden])`).waitFor({ timeout: 15_000 });
        await scrollBodyToEnd(page);
        expectBarInView(await barInView(page, [DRAWER_PREVIOUS, DRAWER_EXPAND, DRAWER_CLOSE]), 'the plain view, Page details open');
        await expectScrolledBehind(two, line);
      });
    }, T);
  });
}

async function expectReaderAndBarAtEnd(page: Page, at: string): Promise<void> {
  await scrollBodyToEnd(page);
  const line = page.locator(FIRST_LINE);
  const frame = page.locator(`${PANEL} .docs-reader iframe`);
  const boxes = await line.evaluate((el) => {
    const body = el.closest<HTMLElement>('.sheet-body')!;
    return { top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom,
      bodyTop: body.getBoundingClientRect().top, scroll: body.scrollTop };
  });
  expect(boxes.scroll, `${at}: the body did scroll`).toBeGreaterThan(0);
  expect(boxes.top, `${at}: line one is at the top of the body`).toBeCloseTo(boxes.bodyTop, 0);
  const points = await line.locator('button:not(:disabled), a[href]').evaluateAll((controls) => controls.map((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { name: el.getAttribute('aria-label') ?? el.textContent?.trim(), hit: hit !== null && el.contains(hit) };
  }));
  expect(points.map((p) => p.name)).toContain(DRAWER_CLOSE);
  for (const p of points) expect(p.hit, `${at}: ${p.name} can be pressed at its own point`).toBe(true);
  const box = (await frame.boundingBox())!;
  expect(boxes.bottom, `${at}: line one clears the frame`).toBeLessThanOrEqual(box.y + 0.5);
  expect(await frame.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return document.elementFromPoint(box.left + box.width / 2, box.top + 2) === el;
  }), `${at}: the reader's top is hittable`).toBe(true);
  console.log(`DRAWER-READER-PIN ${at}: scroll ${boxes.scroll}px, pin bottom ${boxes.bottom - boxes.bodyTop}px, frame top ${box.y - boxes.bodyTop}px`);
}

for (const view of STICKY_VIEWS.filter(compact)) {
  it(`${named(view)}: the reader and the pinned controls are hittable at the end in a 480 px tall phone window`, async () => {
    await withSession(view, async ({ page }) => {
      await openDrawer(page, page.locator('.msg-assist a', { hasText: 'the relative link' }));
      await clickInFrame(page, 'back to the first');
      await drawerReady(page);
      await control(page, DRAWER_PREVIOUS).waitFor({ timeout: 30_000 });
      await expectReaderAndBarAtEnd(page, `${view.width}×480`);
    }, { height: 480 });
  }, T);
}

const SHORT_READER_VIEWS = [
  { width: 320, height: 568, skin: REFINED, stop: 'rest' },
  { width: 1280, height: 600, skin: INSTRUMENT, stop: 'rest' },
  { width: 844, height: 390, skin: INSTRUMENT, stop: 'expanded' },
] as const;
for (const { width, height, skin, stop } of SHORT_READER_VIEWS) {
  it(`the short reader clears the pin at the end at ${width}×${height} ${stop}`, async () => {
    await withSession({ width, skin, theme: 'light' }, async ({ page }) => {
      await openDrawer(page, refLink(page));
      await waitStop(page, stop);
      await expectReaderAndBarAtEnd(page, `${width}×${height} ${stop}`);
    }, { height });
  }, T);
}

// The window is resized while expanded before the Collapse: the short opening has no rest stop. The red without the body's
// observation is the Collapse's (review 5042 A2: with the room forced right after the resize, the Collapse alone still reds).
it('the reader clears the pin after Collapse to a short rest stop, the window resized while expanded first', async () => {
  await withSession({ width: 844, skin: INSTRUMENT, theme: 'light' }, async ({ page }) => {
    await openDrawer(page, refLink(page));
    await waitStop(page, 'expanded');
    // The short opening has no rest stop. Make Collapse available without reopening the drawer.
    await page.setViewportSize({ width: 844, height: 520 });
    await waitStop(page, 'expanded');
    await control(page, DRAWER_WORDS.collapse).click();
    await waitStop(page, 'rest');
    await expectReaderAndBarAtEnd(page, '844×520 after Collapse');
  }, { height: 390 });
}, T);

// A stop change with no resize before it (review 5042 A2's V4): opened at rest, Expand, then a link followed inside the frame,
// which replaces the head's row, so the drawer measures its room again at the expanded stop; Collapse must measure it again.
it('the reader clears the pin after Collapse with no resize: opened at rest, Expand, a link followed inside, Collapse', async () => {
  await withSession(LINE_VIEWS[0]!, async ({ page }) => {
    await openDrawer(page, page.locator('.msg-assist a', { hasText: 'the relative link' }));
    await waitStop(page, 'rest');
    await control(page, DRAWER_EXPAND).click();
    await waitStop(page, 'expanded');
    await clickInFrame(page, 'back to the first');
    await expect.poll(() => page.getByRole('dialog', { name: SPEC, exact: true }).count(), { timeout: 30_000 }).toBe(1);
    await drawerReady(page);
    await control(page, DRAWER_PREVIOUS).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(SETTLE_MS);
    await control(page, DRAWER_WORDS.collapse).click();
    await waitStop(page, 'rest');
    await expectReaderAndBarAtEnd(page, '320×568 after Expand, a follow and Collapse');
  }, { height: 568 });
}, T);

it('the reader clears the pin after a height-only resize while at rest', async () => {
  await withSession(LINE_VIEWS[0]!, async ({ page }) => {
    await openDrawer(page, refLink(page));
    await waitStop(page, 'rest');
    await page.setViewportSize({ width: 320, height: 520 });
    await waitStop(page, 'rest');
    await expectReaderAndBarAtEnd(page, '320×520 after height-only resize');
  }, { height: 568 });
}, T);

// The reader's lower floor (D-9286): below 8rem of room the frame keeps 8rem, the overlap at the end its stated residual. At
// 844×240 the drawer opens expanded (no rest stop) on a body of about 172 px, so the room is under 128 px (review 5038 A1).
it('below 128 px of room the reader keeps its 8rem floor: 844×240 expanded', async () => {
  await withSession({ width: 844, skin: INSTRUMENT, theme: 'light' }, async ({ page }) => {
    await openDrawer(page, refLink(page));
    await waitStop(page, 'expanded');
    const room = await page.locator(`${PANEL} .sheet-body`).evaluate((el) => parseFloat(el.style.getPropertyValue('--docs-drawer-reader-room')));
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(room, 'the measured room is under 8rem').toBeLessThan(8 * rem);
    expect(room, 'the room was measured').toBeGreaterThan(0);
    const frame = page.locator(`${PANEL} .docs-reader iframe`);
    expect((await frame.boundingBox())?.height, 'the frame keeps its 8rem floor').toBeCloseTo(8 * rem, 0);
  }, { height: 240 });
}, T);

it('forward Tab into the short reader reveals its top row under the pin at 320×568 rest', async () => {
  await withSession(LINE_VIEWS[0]!, async ({ page }) => {
    await openDrawer(page, refLink(page));
    await waitStop(page, 'rest');
    const frame = await frameOf(page);
    // On a phone the console owns the bar, so the first row inside the reader is the document heading.
    const topRow = frame.getByRole('heading', { level: 1, name: 'X design', exact: true });
    await topRow.waitFor({ timeout: 30_000 });
    const close = control(page, DRAWER_CLOSE);
    await close.focus();
    for (let tabs = 0; tabs < 30 && !(await drawerFrameActive(page)); tabs++) {
      await page.keyboard.press('Tab');
      expect(await close.evaluate((el) => el === document.activeElement), 'Tab does not wrap to Close before reaching the frame').toBe(false);
    }
    expect(await drawerFrameActive(page), 'native forward Tab entered the reader').toBe(true);
    await expectBelowLine(page, topRow);
    // Chromium can scroll back up on entry when it focuses Reading settings. Also check the end position with this same
    // keyboard focus held, so the case catches occlusion there regardless of where native scrolling chooses to stop.
    await scrollBodyToEnd(page);
    expect(await drawerFrameActive(page), 'keyboard focus is still in the reader at the end').toBe(true);
    const reader = page.locator(`${PANEL} .docs-reader iframe`);
    await expectBelowLine(page, topRow);
    const row = (await topRow.boundingBox())!;
    const point = { x: row.x + row.width / 2, y: row.y + 2 };
    expect(await reader.evaluate((el, p) => document.elementFromPoint(p.x, p.y) === el, point),
      'the reader top row can be hit through the drawer').toBe(true);
    expect(await topRow.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 2));
    }), 'the hit inside the frame reaches the reader top row').toBe(true);
  }, { height: 568 });
}, T);

it('an address the drawer refuses still has exactly one visible stop control and Close', async () => {
  const link = { text: 'the refused Docs address', href: '/docs/project-a/nowhere/a.md' };
  await withSession(STICKY_VIEWS[1]!, async ({ page }) => {
    await page.locator('.msg-assist a', { hasText: link.text }).click();
    const fallback = page.locator(`${PANEL} .docs-drawer-bar`);
    await fallback.getByRole('button', { name: DRAWER_CLOSE }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(SETTLE_MS);
    expect(await page.locator(`${PANEL} .docs-head`).count()).toBe(0);
    const seen = await barInView(page, [DRAWER_EXPAND, DRAWER_CLOSE]);
    expect(seen.controls).toEqual([
      { name: DRAWER_EXPAND, inside: true, onTop: true }, { name: DRAWER_CLOSE, inside: true, onTop: true },
    ]);
  }, { links: [link] });
}, T);

/** A branch must have at least twelve zero widths of room in the actual typeface used to display it. */
async function expectBranchFloor(page: Page, at: string): Promise<void> {
  const ref = page.locator(`${PANEL} .docs-compact > .docs-truth[data-line-two] > .docs-truth-ref`);
  const { actual, floor } = await ref.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position: absolute; visibility: hidden; inline-size: 12ch;';
    el.append(probe);
    const floor = probe.getBoundingClientRect().width;
    probe.remove();
    return { floor, actual: el.getBoundingClientRect().width };
  });
  expect(floor, '12ch can be measured').toBeGreaterThan(0);
  expect(actual, `${at}: the served branch keeps its 12ch floor`).toBeGreaterThanOrEqual(floor - 0.5);
}

/** The states with more to say on line two: each a listing the rig answers and the link that opens it. */
const WORDY_DRAFT = ((): DocsTreeOk => {
  const base = treeOk({
    entries: Object.entries(TEXTS).map(([n, t]) => entry('specs', n, {
      committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) }, ...(n === SPEC ? { draft: draftOf('modified') } : {}),
    })),
    drafts: { ...holder(), branch: 'ws/one' },
  });
  return {
    ...base, freshness: FRESH_TREE.freshness,
    ref: { ...base.ref, requested: 'ws/one', served: 'refs/heads/ws/one', name: 'ws/one', side: 'local', via: 'local' },
  };
})();
const OLD_FETCH_MS = 30 * 24 * 60 * 60_000;
const WORDY_OLD: DocsTreeOk = {
  ...FRESH_TREE,
  freshness: { ...FRESH_TREE.freshness, stamp: { okAgeMs: OLD_FETCH_MS, attemptAgeMs: OLD_FETCH_MS, lastOutcome: 'ok', okCommit: COMMIT_A } },
};
const WORDY_FAILED: DocsTreeOk = {
  ...BASE_TREE,
  freshness: { ...BASE_TREE.freshness, stamp: { okAgeMs: 179 * 60_000, attemptAgeMs: 4 * 60_000, lastOutcome: 'fetch-transport', okCommit: COMMIT_A } },
};
const WORDY_DISAGREES: DocsTreeOk = {
  ...FRESH_TREE,
  ref: {
    ...FRESH_TREE.ref, requested: 'ws/one', served: 'refs/heads/ws/one', name: 'ws/one', side: 'local', via: 'local', relation: 'diverged',
    counterpart: { ref: 'refs/remotes/origin/ws/one', commit: COMMIT_B, ahead: 2, behind: 3, count: 'measured' },
  },
};
const VERSION_LINK: Link = { text: 'the version link', href: `/docs/project-a/specs/${SPEC}?ref=ws/one&at=${COMMIT_B}` };
it('the version reader and pinned controls are hittable at the end at 360×844: fresh with Page details shut, then open, then shut again', async () => {
  const view = LINE_VIEWS.find((v) => v.width === 360)!;
  await withSession(view, async ({ page }) => {
    await openDrawer(page, page.locator('.msg-assist a', { hasText: VERSION_LINK.text }));
    const title = page.locator(`${FIRST_LINE} .docs-title`);
    const details = page.locator(`${PANEL} .docs-more-panel:not([hidden])`);
    const frame = page.locator(`${PANEL} .docs-reader iframe`);
    // The fresh drawer first, never toggled, Page details shut (review 5042 A1): its first measurement. The height is asserted
    // before the scroll, so a lower minimum reds here and not on the scroll's precondition.
    expect((await frame.boundingBox())?.height, 'the fresh tall drawer keeps a 320 px reader').toBeCloseTo(320, 0);
    await expectReaderAndBarAtEnd(page, '360×844 version, fresh, Page details shut');
    await title.click();
    await details.waitFor({ timeout: 15_000 });
    expect((await frame.boundingBox())?.height, 'the tall drawer keeps a 320 px reader with Page details open').toBeCloseTo(320, 0);
    await expectReaderAndBarAtEnd(page, '360×844 version, Page details open');
    await title.click();
    await details.waitFor({ state: 'hidden', timeout: 15_000 });
    await expectReaderAndBarAtEnd(page, '360×844 version, Page details shut');
  }, { height: 844, tree: FRESH_TREE, links: [VERSION_LINK] });
}, T);

// The open Page details panel is held to the body the rest stop shows, at both stops, so its words stay reachable on a short
// window (D-9286's cap). Pinned by figure before the cap's height came from the Sheet (wave 122, ticket
// `x6-fu-drawer-details-cap-rest-height`): the panel's maximum equals the Sheet body's height at rest.
for (const { width, height } of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  it(`the open Page details panel is capped at the rest stop's body height, at rest and expanded, ${width}×${height}`, async () => {
    await withSession({ width, skin: REFINED, theme: 'light' }, async ({ page }) => {
      await openDrawer(page, refLink(page));
      await waitStop(page, 'rest');
      await page.locator(`${FIRST_LINE} .docs-title`).click();
      const details = page.locator(`${PANEL} .docs-more-panel:not([hidden])`);
      await details.waitFor({ timeout: 15_000 });
      const read = (): Promise<{ cap: number; body: number }> => details.evaluate((el) => ({
        cap: parseFloat(getComputedStyle(el).maxBlockSize),
        body: el.closest<HTMLElement>('.sheet-body')!.clientHeight,
      }));
      const atRest = await read();
      expect(atRest.cap, 'the cap is a length').toBeGreaterThan(0);
      expect(Math.abs(atRest.cap - atRest.body), `at rest the cap (${atRest.cap}) is the body's height (${atRest.body})`).toBeLessThanOrEqual(1);
      await control(page, DRAWER_EXPAND).click();
      await waitStop(page, 'expanded');
      const expanded = await read();
      expect(expanded.body, 'the expanded body is taller').toBeGreaterThan(atRest.body);
      expect(expanded.cap, 'expanded, the cap is still the rest stop\'s body height').toBeCloseTo(atRest.cap, 0);
    }, { height });
  }, T);
}

interface Wordy { readonly name: string; readonly tree: DocsTreeOk; readonly link?: Link; readonly fact: string }
const WORDY: readonly Wordy[] = [
  { name: 'a draft', tree: WORDY_DRAFT, fact: '.docs-truth-source' },
  { name: 'a version page', tree: FRESH_TREE, link: VERSION_LINK, fact: '.docs-hint-link' },
  { name: 'never fetched', tree: BASE_TREE, fact: '.docs-fresh[data-state="never"]' },
  { name: 'a failed fetch', tree: WORDY_FAILED, fact: '.docs-fresh[data-state="failed"]' },
  { name: 'an old successful fetch', tree: WORDY_OLD, fact: '.docs-fresh[data-state="ok"]:not(:has(svg))' },
  { name: 'an asked ref that disagrees with origin', tree: WORDY_DISAGREES, fact: '.docs-truth-relation' },
];

/** Line two on a phone, as laid out: its box, whether anything in it is cut or scrolls, the served ref's width, and whether the body
 *  can be panned sideways. */
const lineTwoOf = (page: Page, fact: string): Promise<{
  height: number; scroll: number; client: number; refWidth: number; bodyPan: number; fact: boolean;
  parts: readonly { cls: string; left: number; right: number }[]; panelLeft: number; panelRight: number;
}> => page.evaluate((factSel) => {
  const p = document.querySelector('[data-sheet-stops]')!;
  const pr = p.getBoundingClientRect();
  const line = p.querySelector('.docs-compact > .docs-truth[data-line-two]') as HTMLElement;
  const body = p.querySelector('.sheet-body') as HTMLElement;
  const ref = line.querySelector('.docs-truth-ref') as HTMLElement | null;
  return {
    height: line.getBoundingClientRect().height, scroll: line.scrollWidth, client: line.clientWidth,
    refWidth: ref === null ? 0 : ref.getBoundingClientRect().width, bodyPan: body.scrollWidth - body.clientWidth,
    fact: line.querySelector(factSel) !== null,
    parts: [...line.children].map((e) => ({ cls: e.className, left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right })),
    panelLeft: pr.left, panelRight: pr.right,
  };
}, fact);

for (const view of LINE_VIEWS.filter(compact)) {
  describe(`line two on a phone in the wordy states (wave 93, review 4866 F2), ${named(view)}`, () => {
    for (const s of WORDY) {
      it(`${s.name}: line two wraps rather than clip, every control inside the panel, the branch readable, nothing panned`, async () => {
        await withSession(view, async ({ page }) => {
          await openDrawer(page, s.link === undefined ? refLink(page) : page.locator('.msg-assist a', { hasText: s.link.text }));
          await page.waitForFunction(() => document.querySelector('[data-sheet-stops] .docs-compact > .docs-truth[data-line-two]') !== null, undefined, { timeout: 30_000 });
          await page.evaluate(async () => { await document.fonts.ready; });
          const two = await lineTwoOf(page, s.fact);
          const m = await lineOne(page, SPEC);
          console.log(`DRAWER-WORDY ${JSON.stringify({ view: named(view), state: s.name, frameTop: m.frameTop, lineTwoH: Math.round(two.height), refWidth: Math.round(two.refWidth), pan: two.bodyPan, scroll: two.scroll - two.client, parts: two.parts.map((x) => `${x.cls}:${Math.round(x.right - x.left)}`) })}`);
          expect(two.fact, `${s.name}: its fact is on line two`).toBe(true);
          expect(two.scroll, `${s.name}: line two does not scroll`).toBeLessThanOrEqual(two.client + 0.5);
          expect(two.bodyPan, `${s.name}: the body is not panned sideways`).toBeLessThanOrEqual(0.5);
          await expectBranchFloor(page, s.name);
          if (s.tree === WORDY_OLD) expect(await page.locator(`${PANEL} [data-line-two] .docs-fresh`).textContent()).toMatch(/^fetched 30d ago/);
          for (const part of two.parts) {
            expect(part.left, `${s.name}: ${part.cls} inside the panel`).toBeGreaterThanOrEqual(two.panelLeft - 0.5);
            expect(part.right, `${s.name}: ${part.cls} inside the panel`).toBeLessThanOrEqual(two.panelRight + 0.5);
          }
          const copy = two.parts.find((x) => x.cls.split(' ').includes('docs-copy'));
          expect(copy === undefined ? 0 : copy.right - copy.left, `${s.name}: copy on line two, a whole tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
          for (const c of m.controls) expect(c.right, `${s.name}: ${c.name} inside the panel`).toBeLessThanOrEqual(m.panelRight + 0.5);
          expect(m.frameTop, `${s.name}: the frame's top, the wordy states' ceiling`).toBeLessThanOrEqual(DRAWER_FRAME_TOP_WORDY_MAX);
        }, { tree: s.tree, ...(s.link === undefined ? {} : { links: [s.link] }) });
      }, T);
    }
  });
}
