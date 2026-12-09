// A Docs tab in a real Chrome over the production build (desktop polish wave 174). At a desk a Docs route draws the reader
// alone: no fleet column, no accounts strip, no console top bar, in both skins. So at 1280 x 800:
//   - the reader fills the tab: the detail pane starts at the page's left edge (no gutter where the nav column was) and
//     spans the viewport, and nothing scrolls sideways;
//   - the tab bar's one link back is reached by the keyboard right after the skip link, shows a visible focus ring, and
//     is named "Console"; it is an ordinary in-app link (href `/`, no target) that moves this tab to the console;
//   - the tab's title names the document.
// Below the desk width (fix round 1, L1): a tab whose first page was a Docs address stays a Docs tab, so a Docs tab
// resized from 1280 to 640 and back keeps the same reader, opens no fleet socket and scrolls nothing sideways, and a Docs
// address loaded first at 390 x 844 draws the reader alone with no bar above its head and no link back (fix round 3): the
// way back there is the reader's Back, which at the index moves the tab to the console in place. A phone that moves to Docs
// inside the console keeps the console's Docs screen, as before: no tab bar, no link back. No Docs link or command opens a
// new browser tab: from the console, the bar's Docs place and the palette's "Go to Docs" move the same page, and from a Docs
// tab the Console link does, after which Browser Back stays inside the console. The one way to a browser tab is the explicit
// "Open in browser" action in a console document's header (at a desk, and in Page details on a phone): one real anchor that opens
// ONE new tab on this document at the place the reader is on (a `?ref=` query and the fragment carried into the opened page,
// `opener` cut), which draws the quiet Docs tab, and leaves the page it was pressed on a console tab, at its address and its
// scroll (read where the reader really scrolls: its frame's document). Every case prints its figures on a `DOT-FIGURE` line.
//
// No server, no ccd: `/api/docs` answers one leaf from fixtures, as docs-compact-head.browser.test.ts's sessions do.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config
// vitest.browser.config.ts browser/docs-own-tab.browser.test.ts )`, through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@overlord/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const PROJECT = 'demo';
const SECTION = DOC_SECTION_SLUGS[0]!;
const NAME = '2026-11-24-docs-own-tab-design.md';
const BLOB = 'e'.repeat(40);
const paragraph = (i: number): string => `Paragraph ${i + 1}: a document opened beside the session it came from.`;
const DOC = '# Docs in their own tab\n\n'
  + Array.from({ length: 20 }, (_, i) => paragraph(i)).join('\n\n')
  + '\n\n## A later section\n\n'
  + Array.from({ length: 10 }, (_, i) => paragraph(i + 20)).join('\n\n')
  + '\n';
const SIZE = Buffer.byteLength(DOC, 'utf8');
const TREE = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });
const JSON_TYPE = 'application/json; charset=utf-8';
const bodyOf = (value: unknown): Buffer => Buffer.from(JSON.stringify(value), 'utf8');
const DESK = { width: 1280, height: 800 } as const;
const PHONE = { width: 390, height: 844 } as const;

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

/** `/api/docs/demo/tree` answers the one leaf's listing and `/api/docs/demo/file` its Markdown; any other `/api/docs`
 *  request answers 204. Routed after `openApp`'s own `/api` route, so this one answers first. */
async function answerDocs(app: OpenedApp): Promise<void> {
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    const req = route.request();
    if (req.method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const headers = { ...DOCS_RESPONSE_HEADERS, 'content-type': JSON_TYPE };
    if (new URL(req.url()).pathname.endsWith('/tree')) {
      await route.fulfill({ status: 200, headers, body: bodyOf(treeResponse(TREE)) });
      return;
    }
    const show = {
      v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: NAME, size: SIZE,
      sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
    };
    await route.fulfill({ status: 200, headers, body: bodyOf({ ok: true, contentClass: 'markdown', from: 'ccd', show }) });
  });
}

const LEAF = `/docs/${PROJECT}/${SECTION}/${NAME}`;

/** Wait for the Docs screen to draw its leaf (the reader up, or its plain fallback). */
async function leafDrawn(app: { readonly page: Page }): Promise<void> {
  await app.page.waitForFunction(() => document.querySelector('.docs-reader iframe, .doc-plain') !== null, null,
    { timeout: 90_000, polling: 100 });
}

/** The app open at `view` in `skin`, with every fleet socket the page opens counted on `window.__sockets`, loaded at
 *  `first`. */
async function openAt(view: { width: number; height: number }, skin: string, first: string): Promise<OpenedApp> {
  const app = await openApp(browser!, { width: view.width, skin, theme: 'light' }, { api: {}, fleetFrames: [] });
  await app.page.setViewportSize(view);
  await answerDocs(app);
  await app.ctx.addInitScript(() => {
    const Real = window.WebSocket;
    const w = window as unknown as { __sockets: number; WebSocket: typeof WebSocket };
    w.__sockets = 0;
    w.WebSocket = class extends Real {
      constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); w.__sockets += 1; }
    };
  });
  await app.page.goto(`${server!.origin}${first}`, { waitUntil: 'load' });
  return app;
}

/** The leaf loaded first at `view` in `skin`, once the Docs screen has drawn it. */
async function openLeaf(view: { width: number; height: number }, skin: string): Promise<OpenedApp> {
  const app = await openAt(view, skin, LEAF);
  await leafDrawn(app);
  return app;
}

interface DeskFigure {
  readonly nav: number; readonly accounts: number; readonly primary: number; readonly tabBar: number;
  readonly detailLeft: number; readonly detailWidth: number; readonly screenLeft: number; readonly viewport: number;
  readonly scrollX: number; readonly title: string;
}

async function deskFigure(app: OpenedApp): Promise<DeskFigure> {
  return app.page.evaluate(() => {
    const detail = document.querySelector('.shell-detail')!.getBoundingClientRect();
    const docs = document.querySelector('.docs-screen')!.getBoundingClientRect();
    return {
      nav: document.querySelectorAll('.shell-nav').length,
      accounts: document.querySelectorAll('.shell-accounts').length,
      primary: document.querySelectorAll('nav[aria-label="Primary"]').length,
      tabBar: document.querySelectorAll('header.shell-tab-bar').length,
      detailLeft: detail.left, detailWidth: detail.width, screenLeft: docs.left,
      viewport: document.documentElement.clientWidth,
      scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      title: document.title,
    };
  });
}

describe('a Docs tab at a desk, in a real Chrome', () => {
  for (const skin of [REFINED, INSTRUMENT]) {
    it(`${skin} at 1280: the reader alone fills the tab, nothing scrolls sideways, and the title names the document`, async () => {
      const app = await openLeaf(DESK, skin);
      try {
        const f = await deskFigure(app);
        console.log(`DOT-FIGURE ${skin} 1280 ${JSON.stringify(f)}`);
        expect(f.nav).toBe(0);
        expect(f.accounts).toBe(0);
        expect(f.primary).toBe(0);
        expect(f.tabBar).toBe(1);
        expect(f.detailLeft).toBe(0);
        expect(f.detailWidth).toBe(1280);
        expect(f.viewport).toBe(1280);
        // The Docs screen sits in the pane with no column beside it: its left edge is the page's (fix round 1, A6).
        expect(f.screenLeft).toBe(0);
        expect(f.scrollX).toBe(0);
        expect(f.title).toBe(`${NAME} · ${PROJECT} · Docs · Overlord`);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);

    it(`${skin} at 1280: the link back is the keyboard's next stop after the skip link, with a visible ring and its name`, async () => {
      const app = await openLeaf(DESK, skin);
      try {
        // From the frame's first stop, the skip link, the keyboard's next stop is the link back.
        await app.page.focus('.skip-link');
        const first = await app.page.evaluate(() => document.activeElement?.className ?? '');
        await app.page.keyboard.press('Tab');
        const back = await app.page.evaluate(() => {
          const a = document.activeElement as HTMLAnchorElement | null;
          if (a === null) return null;
          const cs = getComputedStyle(a);
          return {
            inBar: a.closest('header.shell-tab-bar') !== null,
            text: a.textContent, href: a.getAttribute('href'), target: a.getAttribute('target'),
            focusVisible: a.matches(':focus-visible'), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth,
            height: a.getBoundingClientRect().height,
          };
        });
        console.log(`DOT-FIGURE ${skin} focus ${first} ${JSON.stringify(back)}`);
        expect(first).toContain('skip-link');
        expect(back).not.toBeNull();
        expect(back!.inBar).toBe(true);
        expect(back!.href).toBe('/');
        expect(back!.target, 'no target: it moves this tab').toBeNull();
        expect(back!.focusVisible).toBe(true);
        // What the note states (fix round 1, A6): a 2px solid ring, and the tap floor, 44px.
        expect(back!.outlineStyle).toBe('solid');
        expect(back!.outlineWidth).toBe('2px');
        expect(back!.height).toBe(44);
        const named = app.page.getByRole('link', { name: 'Console', exact: true });
        expect(await named.count()).toBe(1);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }
});

describe('a Docs tab below the desk width, in a real Chrome', () => {
  for (const skin of [REFINED, INSTRUMENT]) {
    it(`${skin}: resized from 1280 to 640 and back, it stays a Docs tab with the same reader and opens no fleet socket`, async () => {
      const app = await openLeaf(DESK, skin);
      try {
        await app.page.evaluate(() => { (window as unknown as { __reader: Element | null }).__reader = document.querySelector('.docs-screen'); });
        for (const view of [{ width: 640, height: 800 }, DESK]) {
          await app.page.setViewportSize(view);
          await app.page.waitForTimeout(300);
          const f = await app.page.evaluate(() => ({
            docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
            sameReader: document.querySelector('.docs-screen') === (window as unknown as { __reader: Element | null }).__reader,
            phoneBar: document.querySelectorAll('.shell-phone-nav').length,
            nav: document.querySelectorAll('.shell-nav').length,
            sockets: (window as unknown as { __sockets: number }).__sockets,
            scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            title: document.title,
          }));
          console.log(`DOT-FIGURE ${skin} resize ${view.width} ${JSON.stringify(f)}`);
          expect(f.docsTab).toBe('docs');
          expect(f.sameReader).toBe(true);
          expect(f.phoneBar).toBe(0);
          expect(f.nav).toBe(0);
          expect(f.sockets).toBe(0);
          expect(f.scrollX).toBe(0);
          expect(f.title).toBe(`${NAME} · ${PROJECT} · Docs · Overlord`);
        }
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);

    // Fix round 3: below the desk width a Docs tab draws no bar, so the reader's head is the top of the page, as in the
    // console, and a phone keeps its one bar. The way back is the head's Back, which at the index moves to the console here.
    it(`${skin} at 390: a Docs address loaded first draws the reader alone with no bar above its head, and Back at the index moves to the console in place`, async () => {
      const app = await openLeaf(PHONE, skin);
      try {
        const f = await app.page.evaluate(() => ({
          docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
          tabBar: document.querySelectorAll('header.shell-tab-bar').length,
          phoneBar: document.querySelectorAll('.shell-phone-nav').length,
          screenTop: document.querySelector('.shell-detail .docs-screen')?.getBoundingClientRect().top ?? null,
          screen: document.querySelectorAll('.shell-detail .docs-screen').length,
          sockets: (window as unknown as { __sockets: number }).__sockets,
          scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          title: document.title,
        }));
        console.log(`DOT-FIGURE ${skin} 390 first ${JSON.stringify(f)}`);
        expect(f.docsTab).toBe('docs');
        expect(f.tabBar).toBe(0);
        expect(f.phoneBar).toBe(0);
        expect(f.screenTop, 'nothing above the Docs screen').toBe(0);
        expect(f.screen).toBe(1);
        expect(f.sockets).toBe(0);
        expect(f.scrollX).toBe(0);
        expect(f.title).toBe(`${NAME} · ${PROJECT} · Docs · Overlord`);
        expect(await app.page.getByRole('link', { name: /^Console/ }).count(), 'no link back drawn').toBe(0);
        // The index, then its Back: in place, to the console, and no tab opened.
        await app.page.goto(`${server!.origin}/docs`, { waitUntil: 'load' });
        await app.page.getByRole('button', { name: 'Up one level' }).click({ timeout: 30_000 });
        await app.page.waitForFunction(() => location.pathname === '/fleet', undefined, { timeout: 20_000 });
        expect(await app.page.evaluate(() => document.querySelector('.app-shell')?.hasAttribute('data-tab') ?? null), 'the console now').toBe(false);
        expect(app.ctx.pages(), 'no tab opened').toHaveLength(1);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }
});

describe('a Docs page reached inside the console on a phone, in a real Chrome, unchanged', () => {
  for (const skin of [REFINED, INSTRUMENT]) {
    it(`${skin} at 390: the console's Docs screen, with no tab bar, no link back and nothing scrolling sideways`, async () => {
      const app = await openAt(PHONE, skin, '/fleet');
      try {
        await app.page.waitForFunction(() => document.querySelector('.app-shell') !== null, null, { timeout: 90_000, polling: 100 });
        // An in-app move, as `navigate` makes one: a push, then the router's own notice.
        await app.page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, LEAF);
        await leafDrawn(app);
        const f = await app.page.evaluate(() => ({
          tabBar: document.querySelectorAll('header.shell-tab-bar').length,
          docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
          back: [...document.querySelectorAll('a')].filter((a) => (a.textContent ?? '').startsWith('Console')).length,
          screen: document.querySelectorAll('.shell-detail .docs-screen').length,
          drawn: (() => {
            const r = document.querySelector('.shell-detail .docs-screen')?.getBoundingClientRect();
            return r === undefined ? null : { width: r.width, height: r.height };
          })(),
          sockets: (window as unknown as { __sockets: number }).__sockets,
          scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          title: document.title,
        }));
        console.log(`DOT-FIGURE ${skin} 390 in-app ${JSON.stringify(f)}`);
        // The console's one fleet stream: the counter the Docs tab cases read as 0 counts here.
        expect(f.sockets).toBe(1);
        // The reader is drawn, not only mounted: a box the width of the phone.
        expect(f.drawn).not.toBeNull();
        expect(f.drawn!.width).toBe(390);
        expect(f.drawn!.height).toBeGreaterThan(0);
        expect(f.tabBar).toBe(0);
        expect(f.docsTab).toBeNull();
        expect(f.back).toBe(0);
        expect(f.screen).toBe(1);
        expect(f.scrollX).toBe(0);
        expect(f.title).toBe('Overlord');
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }
});

// NO DOCS LINK OPENS A BROWSER TAB. From a console tab, the bar's Docs place (a real anchor at a desk, the phone bar's button
// on a phone) and the palette's "Go to Docs" (a desk) move the SAME page to Docs: no `page` event, the console stays the
// console (no `data-tab`, the tab's mark still reads `console`). From a quiet Docs tab at a desk, the bar's Console link moves
// the same page to the console, and Browser Back returns to the document INSIDE the console, never to the quiet shell.
describe('Docs links keep to one tab, in a real Chrome', () => {
  for (const [label, view] of [['1280', DESK], ['390', PHONE]] as const) {
    const desk = view === DESK;
    for (const how of (desk ? ['the bar’s Docs place', 'the palette’s Go to Docs'] : ['the phone bar’s Docs button']) as readonly string[]) {
      it(`${label}, from the console, by ${how}: this page moves to Docs, no tab opens, and it stays the console`, async () => {
        const app = await openAt(view, REFINED, '/fleet');
        try {
          await app.page.waitForFunction(() => document.querySelector('.app-shell') !== null, null, { timeout: 90_000, polling: 100 });
          await app.page.waitForTimeout(300);
          const newPages: unknown[] = [];
          app.ctx.on('page', (p) => { newPages.push(p); });
          if (how === 'the bar’s Docs place') {
            await app.page.click('nav[aria-label="Primary"] a[href="/docs"]');
          } else if (how === 'the phone bar’s Docs button') {
            await app.page.click('nav.shell-phone-nav button:has-text("Docs")');
          } else {
            await app.page.keyboard.press('Control+k');
            await app.page.waitForTimeout(300);
            await app.page.keyboard.type('Go to Docs');
            await app.page.waitForTimeout(300);
            await app.page.keyboard.press('Enter');
          }
          await app.page.waitForFunction(() => location.pathname === '/docs', undefined, { timeout: 20_000 });
          await app.page.waitForTimeout(500);
          const f = await app.page.evaluate(() => ({
            path: location.pathname,
            docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
            mark: sessionStorage.getItem('ccrc-tab'),
          }));
          console.log(`DOT-FIGURE same-tab ${label} ${how} ${JSON.stringify({ f, newPages: newPages.length, pages: app.ctx.pages().length })}`);
          expect(newPages.length, 'no browser tab opened').toBe(0);
          expect(app.ctx.pages()).toHaveLength(1);
          expect(f.path).toBe('/docs');
          expect(f.docsTab, 'the console draws Docs inside itself').toBeNull();
          expect(f.mark, 'the console still marks its own tab').toBe('console');
        } finally {
          await app.ctx.close();
        }
      }, 180_000);
    }
  }

  it('1280, from a quiet Docs tab, the Console link moves this tab to the console and Browser Back stays inside it', async () => {
    const app = await openLeaf(DESK, REFINED);
    try {
      const newPages: unknown[] = [];
      app.ctx.on('page', (p) => { newPages.push(p); });
      expect(await app.page.evaluate(() => document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null)).toBe('docs');
      await app.page.getByRole('link', { name: 'Console', exact: true }).click();
      // The console's root redirects in place to the fleet.
      await app.page.waitForFunction(() => location.pathname === '/fleet', undefined, { timeout: 20_000 });
      await app.page.waitForFunction(() => document.querySelector('.shell-nav') !== null, undefined, { timeout: 30_000 });
      const toConsole = await app.page.evaluate(() => ({
        path: location.pathname,
        docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
        mark: sessionStorage.getItem('ccrc-tab'),
      }));
      await app.page.goBack();
      await app.page.waitForFunction((p) => location.pathname === p, LEAF, { timeout: 20_000 });
      await app.page.waitForTimeout(500);
      const back = await app.page.evaluate(() => ({
        path: location.pathname,
        docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
        nav: document.querySelectorAll('.shell-nav').length,
      }));
      console.log(`DOT-FIGURE console-link ${JSON.stringify({ toConsole, back, newPages: newPages.length, pages: app.ctx.pages().length })}`);
      expect(newPages.length, 'no browser tab opened').toBe(0);
      expect(app.ctx.pages()).toHaveLength(1);
      expect(toConsole.path).toBe('/fleet');
      expect(toConsole.docsTab, 'the tab is the console now').toBeNull();
      expect(toConsole.mark).toBe('console');
      expect(back.path).toBe(LEAF);
      expect(back.docsTab, 'Browser Back never brings the quiet shell back: the console hosts the document').toBeNull();
      expect(back.nav, 'the console’s own nav is drawn').toBeGreaterThan(0);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});

// OPEN IN BROWSER, FROM A CONSOLE TAB. The console moves in place to the leaf with a `?ref=` query and a fragment (the in-app move
// the cases above make), the header's action is pressed (on a phone, Page details is opened first), and exactly one new page
// opens: on the same document, query and fragment carried into its first address, with no `opener`, drawn as the quiet Docs tab;
// the page it was pressed on stays a console tab and keeps its address and its scroll. The scroll is read in every frame (at a
// desk the shell is a fixed-height box and the reader scrolls inside its frame), must stand below the top before the press (the
// reader opened at the fragment), and must not move. The anchor's guards are read before the press and the rest after it, each
// on its own (`expect.soft`), so a weakened guard names itself: the task note records that pass. A plain Docs link of the
// console opens no page at all.
/** Every scroll reading of `page`, by frame: the page's own document and each frame's (the reader scrolls inside its frame at a
 *  desk, where the shell is a fixed-height box), each as the largest `scrollTop` of its scrolling element and every element in it,
 *  keyed by the frame's order and that element. A frame that cannot be read answers -1. */
async function scrollReadings(page: Page): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [i, frame] of page.frames().entries()) {
    const at = i === 0 ? 'page' : `frame${i}`;
    try {
      const r = await frame.evaluate(() => {
        let top = 0;
        let what = 'none';
        const all: Element[] = [...document.querySelectorAll('*')];
        if (document.scrollingElement !== null) all.unshift(document.scrollingElement);
        for (const el of all) {
          if (el.scrollTop > top) {
            top = el.scrollTop;
            what = el === document.scrollingElement ? 'scrolling-element' : `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
          }
        }
        return { top, what };
      });
      out[`${at}:${r.what}`] = r.top;
    } catch {
      out[at] = -1;
    }
  }
  return out;
}

describe('Open in browser, from a console tab, in a real Chrome', () => {
  const QUERY = '?ref=main';
  const HASH = '#a-later-section';
  for (const [label, view] of [['1280', DESK], ['390', PHONE]] as const) {
    it(`${label}: the action opens this document at its query and fragment in one new quiet tab, and this page stays where it was`, async () => {
      const app = await openAt(view, REFINED, '/fleet');
      try {
        await app.page.waitForFunction(() => document.querySelector('.app-shell') !== null, null, { timeout: 90_000, polling: 100 });
        // The in-app move, as `navigate` makes one: a push, then the router's own notice.
        await app.page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, LEAF + QUERY + HASH);
        await leafDrawn(app);
        if (view === PHONE) {
          // The reader's frame takes ccrc's bar once ready; its title opens Page details, where the action is.
          await app.page.waitForSelector('.docs-head.docs-one-bar', { timeout: 90_000 });
          await app.page.locator('.docs-head .docs-title').click();
        }
        const link = app.page.getByRole('link', { name: /^Open in browser/ });
        await link.waitFor({ state: 'visible', timeout: 30_000 });
        expect(await link.count(), 'exactly one action').toBe(1);
        const anchor = await link.evaluate((a) => ({
          href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: a.textContent,
          inPanel: a.closest('.docs-more-panel') !== null, glyph: a.querySelector('svg[aria-hidden="true"]') !== null,
        }));
        // The anchor's own guards, read before it is pressed, each reported on its own (soft): a weakened one names itself.
        expect.soft(anchor.target, 'target: a new tab').toBe('_blank');
        expect.soft(anchor.rel, 'rel: no opener, no referrer').toBe('noopener noreferrer');
        expect.soft(anchor.href, 'the document with its query and the incoming fragment').toBe(LEAF + QUERY + HASH);
        // The desk row's face is its glyph alone (fix round 2); the panel's is its words and a decorative arrow.
        if (view === PHONE) expect.soft(anchor.text).toBe('Open in browser ↗');
        else expect.soft({ text: anchor.text, glyph: anchor.glyph }).toEqual({ text: '', glyph: true });
        if (view === PHONE) expect.soft(anchor.inPanel, 'in Page details').toBe(true);
        // The reader opened at the fragment, so what really scrolls (the frame's document at a desk) stands below its top.
        await app.page.waitForTimeout(800);
        const before = await app.page.evaluate(() => ({
          href: location.href, docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
        }));
        const scrollBefore = await scrollReadings(app.page);
        const opened: Page[] = [];
        app.ctx.on('page', (p) => { opened.push(p); });
        const popupAsked = app.ctx.waitForEvent('page', { timeout: 30_000 });
        await link.click();
        const popup = await popupAsked;
        await popup.waitForLoadState('domcontentloaded');
        const firstUrl = new URL(popup.url());
        await leafDrawn({ page: popup });
        const tab = await popup.evaluate(() => ({
          opener: window.opener === null,
          at: location.pathname + location.search,
          docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
          nav: document.querySelectorAll('.shell-nav').length,
          sockets: (window as unknown as { __sockets: number }).__sockets,
          actions: [...document.querySelectorAll('a')].filter((a) => (a.textContent ?? '').startsWith('Open in browser')).length,
        }));
        await app.page.waitForTimeout(300);
        const after = await app.page.evaluate(() => ({
          href: location.href, docsTab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null,
        }));
        const scrollAfter = await scrollReadings(app.page);
        console.log(`DOT-FIGURE open-in-browser ${label} ${JSON.stringify({ anchor, firstUrl: firstUrl.pathname + firstUrl.search + firstUrl.hash, tab, before, after, scrollBefore, scrollAfter, newPages: opened.length, pages: app.ctx.pages().length })}`);
        expect.soft(opened, 'exactly one new page').toHaveLength(1);
        expect.soft(app.ctx.pages(), 'this page and the one it opened').toHaveLength(2);
        expect.soft(tab.opener, 'noopener: the new tab has no opener').toBe(true);
        expect.soft(firstUrl.pathname + firstUrl.search + firstUrl.hash, 'the first address of the new tab: query and fragment carried').toBe(LEAF + QUERY + HASH);
        expect.soft(firstUrl.search, 'the query, opened in the browser and not only an attribute').toBe(QUERY);
        expect.soft(tab.at, 'the new tab stays on the document and its query').toBe(LEAF + QUERY);
        expect.soft(tab.docsTab, 'a fresh tab whose first page is a Docs address is the quiet Docs tab').toBe('docs');
        expect.soft(tab.nav).toBe(0);
        expect.soft(tab.sockets, 'no fleet stream in the new tab').toBe(0);
        expect.soft(tab.actions, 'the Docs tab offers no Open in browser').toBe(0);
        expect.soft(before.docsTab, 'the page pressed on is a console tab').toBeNull();
        expect.soft(after.docsTab, 'and is still one').toBeNull();
        expect.soft(after.href, 'the page it was pressed on keeps its address').toBe(before.href);
        // Its scroll: the reading of what really scrolls is measured (non-zero) and unchanged by the press.
        expect.soft(Math.max(...Object.values(scrollBefore)), 'a scroll reading that can change').toBeGreaterThan(0);
        expect.soft(scrollAfter, 'and its scroll').toEqual(scrollBefore);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }

  it('1280: a plain Docs link of the console opens no page: the head’s crumb moves this tab', async () => {
    const app = await openAt(DESK, REFINED, '/fleet');
    try {
      await app.page.waitForFunction(() => document.querySelector('.app-shell') !== null, null, { timeout: 90_000, polling: 100 });
      await app.page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, LEAF);
      await leafDrawn(app);
      // The project crumb of the head: an ordinary in-app Docs anchor.
      const crumb = app.page.locator(`.docs-head a.docs-crumb[href="/docs/${PROJECT}"]`);
      await crumb.waitFor({ state: 'visible', timeout: 30_000 });
      const opened: Page[] = [];
      app.ctx.on('page', (p) => { opened.push(p); });
      await crumb.click();
      await app.page.waitForFunction((p) => location.pathname === p, `/docs/${PROJECT}`, { timeout: 20_000 });
      await app.page.waitForTimeout(500);
      console.log(`DOT-FIGURE plain-docs-link ${JSON.stringify({ newPages: opened.length, pages: app.ctx.pages().length })}`);
      expect(opened, 'no browser tab opened').toHaveLength(0);
      expect(app.ctx.pages()).toHaveLength(1);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});
