// The session document drawer in a real Chrome over the production build (session drawer wave 2, Task 2.7; spec
// 2026-11-30 2.3, 5.2 to 5.4, 6.1 to 6.4, 7.2, 7.4 and 8): a session with a transcript, a document reference and a written
// Docs link in it, the Docs reader answering from fixtures, and the drawer measured as a browser draws it. jsdom computes no
// transform, no layout and no pointer capture, so the stops, the handle's drags, the history entry, the scroll of the session
// behind and the frame's scroll are measured here and nowhere else.
//
// Two files (Overlord wave 349): vitest runs the cases of one file serially, and as one file the drawer's 180 cases took
// 1,074 s in one full run, the floor of whichever browser shard held it. This file holds the groups below;
// `docs-drawer-ways-in.browser.test.ts` holds build wave 3's ways in and Previous, the Docs page itself, a frame that takes
// the focus while a sheet is open, the drawer's measures of itself and wave 93's chrome above the document. Both import their
// fixture, rig and helpers from `docsDrawerRig.ts`. No case changed in the move.
//
// Views. The whole battery runs at 390 px in Refined (light) and at 1280 px in Instrument (light); the geometry cases (opening,
// the stops, the scrim) also run in the other two pairings, so both widths are seen in both skins.
//
// What is asserted, by group:
//  - Opening: a document reference opens the drawer at the session's branch; a written root-relative link opens it at its own
//    ref and fragment; the address of the session is never moved.
//  - The session behind: before opening and after closing, the address, the transcript's and the window's scroll, the
//    composer's text and the session screen's own node are equal.
//  - No other entries: one entry while open; mounting, a jump, a figure and a link followed inside add none, and move neither
//    the entry's position (`docsIdx`) nor the address, nor any scroll.
//  - Back and the closes: after each, `docsIdx` and the address are what they were before the open, the session is mounted, the
//    forward entry carries the dead token, and Forward is stepped off. `history.length` is never read after a close.
//  - The stops, the controls, the handle (mouse and touch), the document (selection, a touch scroll, the plain view), Escape and
//    focus, Open in browser, the external-link sheet's layout, sign-in lost and regained, and the browser's own clicks.
//  - Figures printed as `DRAWER-FIGURE` lines: the rest height and the expanded top.
//
// Names are neutral: the repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-drawer.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { serveDist, sharedDist, type DistServer } from './app';
import { resolveChrome } from './harness';
import {
  CROSS, FIRST_LINE, FOCUS_TRACE, MAIN, OTHER_AT, PANEL, REF_AT, REST_SHARE, SETTLE_MS, SID, SPEC, T, WRITTEN, behind,
  clickInFrame, compact, control, drawerCount, drawerReady, expectBack, expectForwardSteppedOff, expectSheetHoldsFocus,
  figureOpen, frameOf, frameScroll, geo, goneAfter, handle, handleAt, holdRig, loseSignIn, mouseDrag, named, openDrawer,
  openFigure, openInBrowserHref, openSession, panel, popsOf, prepare, refLink, roomAboveFrame, same, signIn, stopOf, touchDrag,
  waitStop, withSession, writtenLink,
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

for (const view of [...MAIN, ...CROSS]) {
  describe(`the opening and the stops, ${named(view)}`, () => {
    it('a document reference opens the drawer at the session\'s branch, and the session\'s address stays', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        expect(await refLink(page).getAttribute('href')).toBe(REF_AT);
        await openDrawer(page, refLink(page));
        expect(await page.getByRole('dialog', { name: SPEC }).count(), 'a dialog named by the document').toBe(1);
        expect(await openInBrowserHref(page, view), 'the document at the session\'s branch').toBe(REF_AT);
        const open = await behind(page);
        expect(open.href, 'the address is the session\'s').toBe(before.href);
        expect(open.length, 'one entry more').toBe(before.length + 1);
        expect(open.token, 'the entry carries the drawer\'s token').not.toBeNull();
      });
    }, T);

    // SC5.2: at a desk width the drawer's reader draws the desk head, whose row ends in Page details; opening it shows Comment.
    if (!compact(view)) {
      it('the drawer\'s head has Page details at a desk width, and opening it shows Comment', async () => {
        await withSession(view, async ({ page }) => {
          await prepare(page);
          await openDrawer(page, refLink(page));
          const more = page.locator(`${PANEL} .docs-head.docs-full .docs-head-bar .docs-actions > .docs-more`);
          await more.waitFor({ state: 'visible', timeout: 60_000 });
          expect(await more.getAttribute('aria-label'), 'named Page details').toBe('Page details');
          expect(await more.getAttribute('aria-expanded')).toBe('false');
          await more.click();
          expect(await more.getAttribute('aria-expanded')).toBe('true');
          const comment = page.locator(`${PANEL} .docs-head .docs-more-panel`).getByRole('button', { name: /^Comment/ });
          await comment.waitFor({ state: 'visible', timeout: 30_000 });
          expect(await comment.count(), 'Comment is offered once').toBe(1);
        });
      }, T);
    }

    it('a written root-relative link opens it at its explicit ref and fragment', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, writtenLink(page));
        expect(await openInBrowserHref(page, view), 'the explicit ref and the link\'s fragment').toBe(WRITTEN);
        const frame = await frameOf(page);
        await expect.poll(() => frame.evaluate(() => {
          const r = document.getElementById('part-5')?.getBoundingClientRect();
          return r !== undefined && r.top >= 0 && r.top < window.innerHeight;
        }), { timeout: 15_000, message: 'the fragment\'s heading is in view' }).toBe(true);
        expect((await behind(page)).href).toBe(before.href);
      });
    }, T);

    it('the stops: rest is 66 % of the window, expanded reaches the safe top plus the gap, the session stays dimmed at both', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const dimmed = async (what: string): Promise<void> => {
          const d = await page.evaluate(() => {
            const o = document.querySelector('[data-testid="sheet-overlay"]') as HTMLElement | null;
            if (o === null) return null;
            const r = o.getBoundingClientRect();
            const cs = getComputedStyle(o);
            return {
              opacity: Number(cs.opacity), bg: cs.backgroundColor, covers: r.width >= innerWidth - 1 && r.height >= innerHeight - 1,
              hit: document.elementFromPoint(innerWidth / 2, 2) === o,
            };
          });
          expect(d, `${what}: the scrim is drawn`).not.toBeNull();
          expect(d!.opacity, `${what}: opaque`).toBe(1);
          expect(d!.bg, `${what}: a ground that dims`).not.toMatch(/^(rgba\(0, 0, 0, 0\)|transparent)$/);
          expect(d!.covers, `${what}: over the whole window`).toBe(true);
          expect(d!.hit, `${what}: and what shows above the panel is the scrim`).toBe(true);
        };
        const rest = await geo(page);
        expect(rest.stop).toBe('rest');
        expect(Math.abs(rest.height - Math.round(REST_SHARE * rest.innerH)), `rest height ${rest.height} against ${REST_SHARE * rest.innerH}`).toBeLessThanOrEqual(2);
        expect(Math.abs(rest.bottom - rest.innerH), 'its bottom is the window\'s').toBeLessThanOrEqual(1);
        await dimmed('at rest');
        await control(page, 'Expand').click();
        await waitStop(page, 'expanded');
        const exp = await geo(page);
        expect(Math.abs(exp.top - exp.expandedTop), `expanded top ${exp.top} against --safe-top + --sp-6 ${exp.expandedTop}`).toBeLessThanOrEqual(1);
        expect(Math.abs(exp.bottom - exp.innerH)).toBeLessThanOrEqual(1);
        await dimmed('expanded');
        console.log(`DRAWER-FIGURE ${JSON.stringify({ view: named(view), rest: rest.height, restWant: Math.round(REST_SHARE * rest.innerH), expandedTop: exp.top, expandedTopWant: exp.expandedTop, innerH: rest.innerH })}`);
      });
    }, T);
  });
}

for (const view of MAIN) {
  describe(`the session behind, the entry and the closes, ${named(view)}`, () => {
    it('the session behind is the same before opening and after closing', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        await control(page, 'Close').click();
        await expectBack(page, before, 'Close');
        expect(same(await behind(page)), 'address, both scrolls, the draft, the node').toEqual(same(before));
      });
    }, T);

    it('no other entries: mounting, a jump, a figure, and a link followed inside add none and move nothing', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const open = await behind(page);
        expect(open.length, 'one entry more than before, once mounted').toBe(before.length + 1);
        const steady = async (what: string): Promise<void> => {
          const now = await behind(page);
          expect(now.length, `${what}: the entry count`).toBe(open.length);
          expect(now.idx, `${what}: the entry position`).toBe(open.idx);
          expect(now.href, `${what}: the address`).toBe(open.href);
          expect(now.token, `${what}: the token`).toBe(open.token);
          expect(now.scroller, `${what}: the transcript`).toBe(before.scroller);
          expect(now.winY, `${what}: the window`).toBe(before.winY);
          expect(now.mounted, `${what}: the session`).toBe(true);
        };
        await steady('mounted');
        await clickInFrame(page, 'part 20');
        await page.waitForTimeout(500);
        await steady('a jump');
        const frame = await openFigure(page);
        await page.waitForTimeout(300);
        await steady('a figure opened');
        await page.keyboard.press('Escape');
        await expect.poll(() => figureOpen(frame), { timeout: 10_000 }).toBe(false);
        await steady('a figure closed');
        expect(await drawerCount(page), 'the figure\'s Escape left the drawer').toBe(1);
        await clickInFrame(page, 'the other doc');
        // The history first, so a follow that moved the tab (its address, its entry, its position) is named as that, not as a
        // missing dialog.
        await page.waitForTimeout(1200);
        await steady('a link followed inside');
        await expect.poll(() => page.getByRole('dialog', { name: 'other.md' }).count(), { timeout: 30_000 }).toBe(1);
        await drawerReady(page);
        await steady('a link followed inside, once drawn');
      });
    }, T);

    it('open, then Back: the drawer closes with no step of its own, the session stays, Forward is stepped off', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await page.goBack();
        await expectBack(page, before, 'Back');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'Back');
      });
    }, T);

    it('open, Close, then Back: Back leaves the session as it would without a drawer', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await control(page, 'Close').click();
        await expectBack(page, before, 'Close');
        await expectForwardSteppedOff(page, before, token, 'Close');
        // The step-off came back from the dead entry, so the session's entry is again the one shown; Back leaves it.
        await page.goBack();
        await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 15_000 }).not.toBe(`/s/${SID}`);
        expect(await page.locator('.chat').count(), 'the session is left').toBe(0);
      });
    }, T);

    it('open, follow inside, then Back: Back closes the drawer, not the followed link', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await clickInFrame(page, 'the other doc');
        await expect.poll(() => page.getByRole('dialog', { name: 'other.md' }).count(), { timeout: 30_000 }).toBe(1);
        await drawerReady(page);
        await page.goBack();
        await expectBack(page, before, 'Back after a followed link');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'Back after a followed link');
      });
    }, T);

    it('the scrim closes it, with one step back', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await page.locator('[data-testid="sheet-overlay"]').click({ position: { x: 20, y: 20 } });
        await expectBack(page, before, 'the scrim');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'the scrim');
      });
    }, T);

    it('Escape closes it, focus returns to the link, with one step back', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await control(page, 'Expand').focus();
        await page.keyboard.press('Escape');
        await expectBack(page, before, 'Escape');
        expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-probe') ?? null), 'focus returns to the link').toBe('opener');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'Escape');
      });
    }, T);

    it('a refused push still opens the drawer, with no entry; its Close steps nowhere and the session keeps its own entry (F1)', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        // The browser refuses the drawer's push once, by throwing (a SecurityError), as `pushState` may.
        await page.evaluate(() => {
          const real = history.pushState.bind(history);
          history.pushState = (...args: Parameters<History['pushState']>): void => {
            history.pushState = real;
            void args;
            throw new DOMException('refused', 'SecurityError');
          };
        });
        await openDrawer(page, refLink(page));
        const open = await behind(page);
        expect(open.token, 'no drawer entry was added').toBeNull();
        expect(open.length, 'no entry at all').toBe(before.length);
        const pops = (await popsOf(page)).length;
        await control(page, 'Close').click();
        await expectBack(page, before, 'Close after a refused push');
        expect(same(await behind(page))).toEqual(same(before));
        expect((await behind(page)).length).toBe(before.length);
        expect((await popsOf(page)).length, 'no step back: no pop at all').toBe(pops);
      });
    }, T);

    it('a push that returns without writing an entry still opens the drawer and keeps it open; its Close steps nowhere', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        // `pushState` that does nothing and throws nothing, as a browser that drops the call: the push's own synthetic pop
        // is heard with no drawer entry on top, and the drawer must still read it as its own.
        await page.evaluate(() => {
          (window as unknown as { __backs: number }).__backs = 0;
          const back = history.back.bind(history);
          history.back = (): void => { (window as unknown as { __backs: number }).__backs += 1; back(); };
          history.pushState = (): void => undefined;
        });
        await openDrawer(page, refLink(page));
        await page.waitForTimeout(1000);
        expect(await drawerCount(page), 'the drawer opened and stays open').toBe(1);
        const open = await behind(page);
        expect(open.length, 'no entry was added').toBe(before.length);
        expect(open.token, 'no drawer entry is on top').toBeNull();
        expect(open.href, 'the address is still the session\'s').toBe(before.href);
        const pops = (await popsOf(page)).length;
        await control(page, 'Close').click();
        await expect.poll(() => drawerCount(page), { timeout: 15_000, message: 'Close closed the drawer' }).toBe(0);
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => (window as unknown as { __backs: number }).__backs), 'no step back was asked for').toBe(0);
        const after = await behind(page);
        expect(after.length, 'no entry change').toBe(before.length);
        expect(after.href, 'the session is still shown at its address').toBe(before.href);
        expect(same(after)).toEqual(same(before));
        expect((await popsOf(page)).length, 'no pop at all').toBe(pops);
      });
    }, T);

    it('with the link gone, Escape gives the focus to the chat region, which draws no focus ring around the pane', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        // The link leaves the document while the drawer stands (its transcript row left the virtual list, spec 6.3).
        await page.evaluate(() => { document.querySelector('[data-probe="opener"]')?.remove(); });
        await control(page, 'Expand').focus();
        await page.keyboard.press('Escape');
        await expectBack(page, before, 'Escape with the link gone');
        const at = await page.evaluate(() => {
          const a = document.activeElement as HTMLElement | null;
          const cs = a === null ? null : getComputedStyle(a);
          return {
            chat: a?.classList.contains('chat') === true, role: a?.getAttribute('role') ?? null,
            focusVisible: a?.matches(':focus-visible') === true, outline: cs?.outlineStyle ?? null,
          };
        });
        expect(at.chat, 'the focus is on the chat root').toBe(true);
        expect(at.role).toBe('region');
        // A script focus after a key is `:focus-visible` in Chrome; base.css's page-wide ring is turned off on this root.
        expect(at.focusVisible).toBe(true);
        expect(at.outline, 'no focus ring around the whole chat pane').toBe('none');
      });
    }, T);

    it('a drag of the handle down from rest past a quarter of its height closes it, with one step back', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        const g = await geo(page);
        await mouseDrag(page, await handleAt(page), Math.round(g.height * 0.45), 14);
        await expectBack(page, before, 'a drag');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'a drag');
      });
    }, T);

    it('two closes in one tick step back once', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await page.evaluate(() => {
          const close = [...document.querySelectorAll<HTMLButtonElement>('[data-sheet-stops] button')]
            .find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === 'Close');
          if (close === undefined) throw new Error('no Close control');
          close.click();
          close.click();
        });
        await expectBack(page, before, 'a double close');
        expect(same(await behind(page)), 'one step back: still the session\'s entry, not the one before it').toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'a double close');
      });
    }, T);

    it('Back while suspended closes it; regained, there is no drawer', async () => {
      await withSession(view, async (rig) => {
        const { page } = rig;
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await control(page, 'Expand').click();
        await waitStop(page, 'expanded');
        await loseSignIn(rig);
        await page.goBack();
        await page.waitForTimeout(600);
        await signIn(rig);
        await expectBack(page, before, 'Back while suspended');
        expect(same(await behind(page))).toEqual(same(before));
        await expectForwardSteppedOff(page, before, token, 'Back while suspended');
      });
    }, T);

    it('a reload with the drawer entry on top loads the session with no drawer and steps off it once', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const token = (await behind(page)).token!;
        await page.reload();
        await page.waitForSelector('.composer textarea', { timeout: 30_000 });
        await expect.poll(async () => (await behind(page)).token, { timeout: 15_000, message: 'stepped off the dead entry' }).toBeNull();
        await page.waitForTimeout(600);
        const now = await behind(page);
        expect(now.href).toBe(before.href);
        expect(now.idx, 'on the session\'s own entry, once (one step, not two)').toBe(before.idx);
        expect(await drawerCount(page), 'no drawer').toBe(0);
        expect(now.mounted).toBe(true);
        await expectForwardSteppedOff(page, before, token, 'a reload');
      });
    }, T);
  });

  describe(`the controls and the handle, ${named(view)}`, () => {
    it('Expand, Collapse and Close work by keyboard; Tab never lands on the handle', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const onHandle = (): Promise<boolean> => page.evaluate(() => {
          const a = document.activeElement;
          return a !== null && a.closest('.sheet-stops-handle') !== null;
        });
        expect(await handle(page).getAttribute('aria-hidden'), 'hidden from assistive technology').toBe('true');
        expect(await handle(page).evaluate((h) => (h as HTMLElement).tabIndex), 'not a Tab stop').toBe(-1);
        await control(page, 'Expand').focus();
        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press('Tab');
          expect(await onHandle(), `Tab ${i + 1}`).toBe(false);
        }
        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press('Shift+Tab');
          expect(await onHandle(), `Shift+Tab ${i + 1}`).toBe(false);
        }
        await control(page, 'Expand').focus();
        await page.keyboard.press('Enter');
        await waitStop(page, 'expanded');
        expect(await control(page, 'Collapse').count(), 'Expand became Collapse').toBe(1);
        await control(page, 'Collapse').focus();
        await page.keyboard.press('Enter');
        await waitStop(page, 'rest');
        await control(page, 'Close').focus();
        await page.keyboard.press('Enter');
        await expectBack(page, before, 'Close by keyboard');
      });
    }, T);

    it('a mouse drag on the handle: up from rest expands; down from expanded collapses and never closes; the click that ends a drag is no tap', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        await handle(page).evaluate((h) => {
          const w = window as unknown as { __handleClicks: number };
          w.__handleClicks = 0;
          h.addEventListener('click', () => { w.__handleClicks += 1; }, true);
        });
        const clicked = (): Promise<number> => page.evaluate(() => (window as unknown as { __handleClicks: number }).__handleClicks);
        // A drag past the tap's movement but short of a stop's: nothing moves, and the click that follows is ignored.
        await mouseDrag(page, await handleAt(page), -25, 5);
        await page.waitForTimeout(500);
        expect(await stopOf(page), 'a short drag up from rest moves nothing').toBe('rest');
        expect(await clicked(), 'the drag ended in a click, which was not a tap').toBeGreaterThanOrEqual(1);
        await mouseDrag(page, await handleAt(page), -120, 8);
        await waitStop(page, 'expanded');
        expect(await drawerCount(page)).toBe(1);
        expect(await stopOf(page), 'the click that ended the drag did not toggle it back').toBe('expanded');
        await mouseDrag(page, await handleAt(page), 25, 5);
        await page.waitForTimeout(500);
        expect(await stopOf(page), 'a short drag down from expanded moves nothing').toBe('expanded');
        // Down from expanded, slowly and then quickly, released over the head (see the next case for a release over the
        // document): to rest, never closed.
        const room = await roomAboveFrame(page);
        await mouseDrag(page, await handleAt(page), room, 10);
        await waitStop(page, 'rest');
        expect(await drawerCount(page), 'a drag down from expanded never closes').toBe(1);
        expect(await stopOf(page), 'and the click that ended it did not toggle it back').toBe('rest');
        await mouseDrag(page, await handleAt(page), -120, 8);
        await waitStop(page, 'expanded');
        await mouseDrag(page, await handleAt(page), room, 2);
        await waitStop(page, 'rest');
        expect(await drawerCount(page), 'a quick drag down from expanded never closes').toBe(1);
      });
    }, T);

    // A mouse press on the handle at the expanded stop, dragged down until the pointer is over the reader's frame: the frame is a
    // separate document, so the arm must keep the pointer's moves and its release (at rest vaul drags the panel under the pointer,
    // so the pointer never reaches the frame; at expanded nothing moves under it).
    it('a mouse drag from expanded that ends over the document collapses it, never closing', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        await control(page, 'Expand').click();
        await waitStop(page, 'expanded');
        const frame = (await page.locator('.docs-drawer .docs-reader iframe').boundingBox())!;
        const from = await handleAt(page);
        const dy = Math.round(frame.y + 80 - from.y);
        expect(dy, 'the release is over the frame').toBeGreaterThan(40);
        await mouseDrag(page, from, dy, 12);
        await page.waitForTimeout(800);
        expect(await drawerCount(page), 'never closes').toBe(1);
        expect(await stopOf(page), 'the stop moved to rest').toBe('rest');
      });
    }, T);

    it('a tap on the handle moves between the stops and never closes', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        for (const want of ['expanded', 'rest', 'expanded', 'rest']) {
          await handle(page).click();
          await waitStop(page, want);
          expect(await drawerCount(page), `a tap to ${want} leaves it open`).toBe(1);
        }
      });
    }, T);

    it('a drag on the bar or the head moves nothing', async () => {
      // Mouse drags up (over the session) and touch drags down (a touch stays with the document it began in; a mouse drag out of
      // the head over the frame would lose its release to the frame's own document). Test both rendered rows: the first is the
      // pinned bar, and the truth line scrolls below it. The outer head has no box, and the Sheet title is visually hidden.
      const rows = [['pinned line one', FIRST_LINE], ['truth line below the bar', `${PANEL} .docs-head > [data-line-two]`]] as const;
      const rig = await openSession({ ...view, touch: true });
      try {
        const { page } = rig;
        await prepare(page);
        await openDrawer(page, refLink(page));
        const cdp = await rig.ctx.newCDPSession(page);
        const spot = async (name: string, sel: string): Promise<{ x: number; y: number }> => {
          const { at, hitsRow } = await page.locator(sel).evaluate((row) => {
            const box = row.getBoundingClientRect();
            const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            return { at, hitsRow: box.width > 0 && box.height > 0 && row.contains(document.elementFromPoint(at.x, at.y)) };
          });
          expect(hitsRow, `${name}: the drag starts on the visible row`).toBe(true);
          return at;
        };
        const clearSelection = (): Promise<void> => page.evaluate(() => { window.getSelection()?.removeAllRanges(); });
        for (const [name, sel] of rows) {
          await mouseDrag(page, await spot(name, sel), -200, 8);
          await clearSelection();
          await page.waitForTimeout(400);
          expect(await stopOf(page), `${name}: a mouse drag up from rest`).toBe('rest');
          await touchDrag(cdp, await spot(name, sel), 260, 10);
          await page.waitForTimeout(500);
          expect(await drawerCount(page), `${name}: a touch drag down from rest never closes`).toBe(1);
          expect(await stopOf(page), `${name}: nor moves a stop`).toBe('rest');
        }
        await control(page, 'Expand').click();
        await waitStop(page, 'expanded');
        for (const [name, sel] of rows) {
          await touchDrag(cdp, await spot(name, sel), 260, 10);
          await page.waitForTimeout(500);
          expect(await drawerCount(page), `${name}: expanded, a touch drag down never closes`).toBe(1);
          expect(await stopOf(page), `${name}: nor collapses`).toBe('expanded');
        }
        await cdp.detach();
        expect(rig.app.errors).toEqual([]);
      } finally {
        await rig.ctx.close();
      }
    }, T);

    it('a touch drag on the handle: up expands, down collapses', async () => {
      const rig = await openSession({ ...view, touch: true });
      try {
        const { page } = rig;
        await prepare(page);
        await openDrawer(page, refLink(page));
        const cdp = await rig.ctx.newCDPSession(page);
        await touchDrag(cdp, await handleAt(page), -130, 10);
        await waitStop(page, 'expanded');
        await touchDrag(cdp, await handleAt(page), 150, 10);
        await waitStop(page, 'rest');
        expect(await drawerCount(page), 'a touch drag down from expanded never closes').toBe(1);
        await cdp.detach();
        expect(rig.app.errors).toEqual([]);
      } finally {
        await rig.ctx.close();
      }
    }, T);

    it('a short window opens expanded with no Collapse', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await page.setViewportSize({ width: view.width, height: 400 });
        await page.waitForTimeout(300);
        await refLink(page).scrollIntoViewIfNeeded();
        await openDrawer(page, refLink(page));
        const g = await geo(page);
        expect(g.stop, 'it opens expanded').toBe('expanded');
        expect(await control(page, 'Collapse').count(), 'no Collapse').toBe(0);
        expect(await control(page, 'Expand').count(), 'no Expand').toBe(0);
        await handle(page).click();
        await page.waitForTimeout(600);
        expect(await stopOf(page), 'a tap on the handle does nothing').toBe('expanded');
        expect(await drawerCount(page)).toBe(1);
        await control(page, 'Close').click();
        await goneAfter(page);
        expect((await behind(page)).href).toBe(before.href);
      });
    }, T);
  });

  describe(`the document in the drawer, ${named(view)}`, () => {
    it('at rest the document scrolls to its end with the panel\'s bottom on screen', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await frame.evaluate(() => { document.scrollingElement!.scrollTop = document.scrollingElement!.scrollHeight; });
        await page.waitForTimeout(500);
        const m = await frame.evaluate(() => {
          const se = document.scrollingElement!;
          const last = [...document.querySelectorAll('p')].at(-1)!.getBoundingClientRect();
          return { atEnd: se.scrollTop + se.clientHeight >= se.scrollHeight - 2, lastBottom: last.bottom, innerH: window.innerHeight, lastTop: last.top };
        });
        expect(m.atEnd, 'the frame\'s own scroll reaches its bottom').toBe(true);
        expect(m.lastBottom, 'and the last line is inside the frame\'s window').toBeLessThanOrEqual(m.innerH + 1);
        expect(m.lastTop).toBeGreaterThanOrEqual(0);
        const g = await geo(page);
        expect(g.bottom, 'the panel\'s bottom is on screen').toBeLessThanOrEqual(g.innerH + 1);
        const f = await page.locator('.docs-drawer .docs-reader iframe').boundingBox();
        expect(f!.y + f!.height, 'the frame ends inside the panel').toBeLessThanOrEqual(g.bottom + 1);
      });
    }, T);

    it('a text selection in the frame leaves the stop and the session unchanged', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const open = await behind(page);
        const frame = await frameOf(page);
        await frame.locator('p', { hasText: 'A paragraph of the document.' }).nth(1).click({ clickCount: 3 });
        const selected = await frame.evaluate(() => window.getSelection()?.toString() ?? '');
        expect(selected.length, 'text is selected').toBeGreaterThan(10);
        await page.waitForTimeout(500);
        expect(await stopOf(page)).toBe('rest');
        const now = await behind(page);
        expect(now.length).toBe(open.length);
        expect(now.scroller).toBe(before.scroller);
        expect(await drawerCount(page)).toBe(1);
      });
    }, T);

    it('a touch scroll over the frame scrolls it and leaves the stop and the session unchanged, even at its end', async () => {
      const rig = await openSession({ ...view, touch: true });
      try {
        const { page } = rig;
        const before = await prepare(page);
        const cdp = await rig.ctx.newCDPSession(page);
        await openDrawer(page, refLink(page));
        const box = (await page.locator('.docs-drawer .docs-reader iframe').boundingBox())!;
        const at = { x: box.x + box.width / 2, y: box.y + box.height * 0.75 };
        // Real touch events, not `Input.synthesizeScrollGesture`: Chrome's synthesized touch scroll gesture scrolls nothing in the
        // headless build (not a plain scroller, not the reader on the Docs page), so a case that used it would pass or fail whatever
        // the drawer does.
        const swipeUp = (distance: number): Promise<void> => touchDrag(cdp, at, -distance, 12);
        const y0 = await frameScroll(page);
        await swipeUp(300);
        await page.waitForTimeout(500);
        const y1 = await frameScroll(page);
        expect(y1, `the frame scrolled (${y0} to ${y1})`).toBeGreaterThan(y0 + 50);
        expect(await stopOf(page), 'the stop is unchanged').toBe('rest');
        // To the frame's end, then one more swipe: nothing chains out of the drawer.
        const frame = await frameOf(page);
        await frame.evaluate(() => { document.scrollingElement!.scrollTop = document.scrollingElement!.scrollHeight; });
        await page.waitForTimeout(300);
        await swipeUp(300);
        await page.waitForTimeout(600);
        const now = await behind(page);
        expect(now.scroller, 'the transcript did not move').toBe(before.scroller);
        expect(now.winY, 'the window did not move').toBe(before.winY);
        expect(await stopOf(page)).toBe('rest');
        expect(await drawerCount(page)).toBe(1);
        expect(now.href).toBe(before.href);
        await cdp.detach();
        expect(rig.app.errors).toEqual([]);
      } finally {
        await rig.ctx.close();
      }
    }, T);

    it('in the plain view, a fragment link moves neither the window nor the transcript, and adds no entry', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const open = await behind(page);
        const plain = page.locator(PANEL).getByRole('button', { name: /^Export \(plain view\)/ });
        if (compact(view)) await page.locator(`${PANEL} .docs-head .docs-title`).click();
        await plain.click();
        const link = page.locator(`${PANEL} article a[href$="#part-30"]`).first();
        await link.waitFor({ timeout: 30_000 });
        expect(await page.locator(`${PANEL} .docs-reader iframe`).count(), 'the reader is off: the document is drawn in the console').toBe(0);
        const href = await link.getAttribute('href');
        expect(new URL(href!, 'http://x.invalid/s/p').pathname, 'the fragment link\'s address is the drawer\'s document, not the session\'s').toContain(`/docs/project-a/specs/${SPEC}`);
        // The plain view's headings carry no ids (measured), so a heading link scrolls nothing; the document's footnote does, at its
        // end, far below its reference: the one click that really calls `scrollIntoView` in the drawer.
        const note = page.locator(`${PANEL} article a[href*="fn-1"]`).first();
        const reach = (): Promise<{ top: number; bodyTop: number; bodyBottom: number } | null> => page.evaluate(() => {
          const li = document.querySelector('[data-sheet-stops] article li[id$="fn-1"]');
          const body = document.querySelector('[data-sheet-stops] .sheet-body')!.getBoundingClientRect();
          const r = li?.getBoundingClientRect();
          return r === undefined ? null : { top: r.top, bodyTop: body.top, bodyBottom: body.bottom };
        });
        await note.waitFor({ timeout: 30_000 });
        const unseen = await reach();
        expect(unseen, 'the footnote is drawn in the drawer').not.toBeNull();
        expect(unseen!.top, 'below the drawer\'s window before the click').toBeGreaterThan(unseen!.bodyBottom);
        await note.click();
        await page.waitForTimeout(600);
        const shown = await reach();
        expect(shown!.top, 'scrolled into the drawer\'s body').toBeGreaterThanOrEqual(shown!.bodyTop - 1);
        expect(shown!.top).toBeLessThan(shown!.bodyBottom);
        const now = await behind(page);
        expect(now.winY, 'the window did not move').toBe(before.winY);
        expect(now.scroller, 'the transcript did not move').toBe(before.scroller);
        expect(now.length, 'no entry added').toBe(open.length);
        expect(now.idx).toBe(open.idx);
        expect(now.href, 'the address is the session\'s').toBe(open.href);
        expect(await drawerCount(page)).toBe(1);
      });
    }, T);
  });

  describe(`Escape, focus, Open in browser and the sheet over the drawer, ${named(view)}`, () => {
    it('Escape closes the external-link sheet first, then the drawer; focus returns to the link', async () => {
      await withSession(view, async ({ page }) => {
        const before = await prepare(page);
        await openDrawer(page, refLink(page));
        const frame = await frameOf(page);
        await page.evaluate(FOCUS_TRACE('page'));
        await frame.evaluate(FOCUS_TRACE('frame'));
        await clickInFrame(page, 'outside');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        // Escape in the frame is the frame's own (spec 6.1): the sheet has taken the focus before the key is pressed.
        await expectSheetHoldsFocus(page, sheet, frame);
        await page.keyboard.press('Escape');
        await expect.poll(() => sheet.count(), { timeout: 10_000, message: 'the sheet closed' }).toBe(0);
        expect(await drawerCount(page), 'the first Escape closed the sheet alone').toBe(1);
        // The sheet over the drawer gives the focus back INTO the drawer, never to the session behind it (D-9224).
        await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-sheet-stops]') !== null), { timeout: 10_000, message: 'the focus is back in the drawer' }).toBe(true);
        await control(page, 'Expand').focus();
        await page.keyboard.press('Escape');
        await expectBack(page, before, 'the second Escape');
        expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-probe') ?? null), 'focus returns to the link').toBe('opener');
      });
    }, T);

    it('the external-link sheet is laid out over the viewport, not inside the drawer', async () => {
      await withSession(view, async ({ page }) => {
        await prepare(page);
        await openDrawer(page, refLink(page));
        await clickInFrame(page, 'outside');
        const sheet = page.getByRole('dialog', { name: 'Open this link?' });
        await sheet.waitFor({ timeout: 15_000 });
        await page.waitForTimeout(800);
        const m = await sheet.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {
            left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight,
            insideDrawer: el.closest('[data-sheet-stops]') !== null, inReading: el.closest('.docs-reading-portal') !== null,
            parentIsBody: el.closest('[data-radix-portal], body') !== null && el.closest('.docs-drawer') === null,
            topmost: mid !== null && el.contains(mid),
          };
        });
        expect(m.insideDrawer, 'not a descendant of the drawer').toBe(false);
        expect(m.topmost, 'and drawn above it').toBe(true);
        if (view.width < 900) {
          expect(Math.abs(m.bottom - m.h), `a bottom sheet on the viewport's foot (bottom ${m.bottom} of ${m.h})`).toBeLessThanOrEqual(1);
          expect(m.left, 'across the viewport').toBeLessThanOrEqual(1);
          expect(m.right).toBeGreaterThanOrEqual(m.w - 1);
        } else {
          expect(Math.abs((m.left + m.right) / 2 - m.w / 2), 'a dialog centred across the viewport').toBeLessThanOrEqual(2);
          expect(Math.abs((m.top + m.bottom) / 2 - m.h / 2), 'and down it (not inside the drawer\'s rect)').toBeLessThanOrEqual(2);
        }
        await page.getByRole('button', { name: 'Cancel' }).click();
      });
    }, T);

    for (const how of ['a followed link', 'a jump'] as const) {
      it(`Open in browser opens one page at the drawer's document and place, after ${how}`, async () => {
        await withSession(view, async ({ ctx, page }) => {
          await prepare(page);
          await openDrawer(page, refLink(page));
          if (how === 'a followed link') {
            await clickInFrame(page, 'the other doc');
            await expect.poll(() => page.getByRole('dialog', { name: 'other.md' }).count(), { timeout: 30_000 }).toBe(1);
            await drawerReady(page);
          } else {
            await clickInFrame(page, 'part 20');
            await page.waitForTimeout(700);
          }
          const want = how === 'a followed link' ? OTHER_AT : `${REF_AT}#part-20`;
          const link = page.locator(PANEL).getByRole('link', { name: /^Open in browser/ });
          if (compact(view)) {
            await page.locator(`${PANEL} .docs-head.docs-one-bar`).waitFor({ timeout: 60_000 });
            if (await link.count() === 0) await page.locator(`${PANEL} .docs-head .docs-title`).click();
          }
          await link.waitFor({ state: 'visible', timeout: 30_000 });
          expect(await link.getAttribute('href'), 'the anchor names the document and its place').toBe(want);
          const known = ctx.pages().length;
          const asked = ctx.waitForEvent('page', { timeout: 30_000 });
          await link.click();
          const popup = await asked;
          await popup.waitForLoadState('domcontentloaded');
          const u = new URL(popup.url());
          expect(u.pathname + u.search + u.hash, 'the new page\'s first address').toBe(want);
          await page.waitForTimeout(400);
          expect(ctx.pages().length, 'one page opened').toBe(known + 1);
          expect(await drawerCount(page), 'the drawer stands where it was').toBe(1);
          await popup.close();
        });
      }, T);
    }
  });

  describe(`sign-in and the browser's own clicks, ${named(view)}`, () => {
    it('lost sign-in unmounts the drawer so the sign-in field takes focus; regained, the drawer is back at its address and stop', async () => {
      await withSession(view, async (rig) => {
        const { page } = rig;
        await prepare(page);
        await openDrawer(page, refLink(page));
        await clickInFrame(page, 'the other doc');
        await expect.poll(() => page.getByRole('dialog', { name: 'other.md' }).count(), { timeout: 30_000 }).toBe(1);
        await drawerReady(page);
        await control(page, 'Expand').click();
        await waitStop(page, 'expanded');
        const open = await behind(page);
        const addressBefore = await openInBrowserHref(page, view);
        // Focus goes into the drawer's own bar: the trap would pull it back there once the dialog is open.
        await control(page, 'Collapse').focus();
        await loseSignIn(rig);
        const field = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.id ?? null);
        expect(field, 'the sign-in field is the active element').toBe('ccrc-passphrase');
        await page.locator('#ccrc-passphrase').click({ timeout: 5_000 });
        await page.keyboard.type('a passphrase');
        expect(await page.locator('#ccrc-passphrase').inputValue(), 'the cover takes input').toBe('a passphrase');
        await signIn(rig, true);
        await panel(page).waitFor({ timeout: 30_000 });
        await drawerReady(page);
        await page.waitForTimeout(SETTLE_MS);
        expect(await stopOf(page), 'the same stop').toBe('expanded');
        expect(await page.getByRole('dialog', { name: 'other.md' }).count(), 'the same document').toBe(1);
        expect(await openInBrowserHref(page, view), 'the same address').toBe(addressBefore);
        const back = await behind(page);
        expect(back.token, 'the same entry').toBe(open.token);
        expect(back.idx).toBe(open.idx);
        expect(back.href).toBe(open.href);
      });
    }, T);

    it('a Ctrl click and a middle click on the reference are the browser\'s: a new page, no drawer', async () => {
      await withSession(view, async ({ ctx, page }) => {
        const before = await prepare(page);
        const clicks: readonly [string, { modifiers?: 'Control'[]; button?: 'middle' }][] = [['a Ctrl click', { modifiers: ['Control'] }], ['a middle click', { button: 'middle' }]];
        for (const [what, opts] of clicks) {
          const known = ctx.pages().length;
          const asked = ctx.waitForEvent('page', { timeout: 15_000 });
          await refLink(page).click(opts);
          const opened = await asked;
          await opened.waitForLoadState('domcontentloaded');
          expect(new URL(opened.url()).pathname, `${what}: a page at the document`).toBe(`/docs/project-a/specs/${SPEC}`);
          expect(ctx.pages().length, `${what}: one page more`).toBe(known + 1);
          expect(await drawerCount(page), `${what}: no drawer`).toBe(0);
          expect((await behind(page)).href, `${what}: the session did not move`).toBe(before.href);
          await opened.close();
        }
        expect((await behind(page)).length, 'no entry added').toBe(before.length);
      });
    }, T);
  });
}
