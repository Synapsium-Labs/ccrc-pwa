// The session document drawer in a real Chrome over the production build (session drawer wave 2, Task 2.7; spec
// 2026-11-30 2.3, 5.2 to 5.4, 6.1 to 6.4, 7.2, 7.4 and 8): a session with a transcript, a document reference and a written
// Docs link in it, the Docs reader answering from fixtures, and the drawer measured as a browser draws it. jsdom computes no
// transform, no layout and no pointer capture, so the stops, the handle's drags, the history entry, the scroll of the session
// behind and the frame's scroll are measured here and nowhere else.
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
//    focus, Open in browser, the external-link sheet's layout, sign-in lost and regained, the browser's own clicks, and the Docs
//    page itself (a same-page fragment link adds no entry, its href is the page's address plus the fragment).
//  - Figures printed as `DRAWER-FIGURE` lines: the rest height, the expanded top, the height transition's overshoot, and
//    whether the reader keeps its place when the frame's height changes (plan Task 2.0 Step 2).
//
// Names are neutral: the repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-drawer.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Frame, type Locator, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { docsDrawFor, oneBarTools, READER_E17_MERMAID } from '../src/docs/reader/policy';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import { DOCS_HEAD_TEXT, DOCS_TOOL_TEXT } from '../src/docs/docsText';
import { READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import { COMMIT_A, COMMIT_B, draftOf, entry, holder, treeOk, treeResponse } from '../test/docsFixtures';
import type { DocsTreeOk } from '../../shared/docs';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { DRAWER_FRAME_TOP_MAX, DRAWER_FRAME_TOP_WORDY_MAX, TAP } from './docsHeadBudgets';
import { resolveChrome } from './harness';

/** The drawer bar's names (wave 93): the words file's. */
const DRAWER_CLOSE = DRAWER_WORDS.close;
const DRAWER_EXPAND = DRAWER_WORDS.expand;
const DRAWER_PREVIOUS = DRAWER_WORDS.previous;

const NOW = Date.now();
const TS = new Date(NOW - 10 * 60_000).toISOString();
const SID = 'project-a-one';
const SESSION = {
  id: SID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};

const SPEC = '2026-11-06-x-design.md';
const SPEC_REF = `docs/superpowers/specs/${SPEC}`;
/** The bare reference opens at the session's branch; the written link names its own ref and a fragment. */
const REF_AT = `/docs/project-a/specs/${SPEC}?ref=ws/one`;
const WRITTEN = `/docs/project-a/specs/${SPEC}?ref=ws/other#part-5`;
const OTHER_AT = '/docs/project-a/specs/other.md?ref=ws/one';

const FILLER = Array.from({ length: 40 }, (_, i) => [
  { kind: 'user', uuid: `u${i}`, ts: TS, text: `Question ${i}: where are we on the plan?` },
  { kind: 'assistant', uuid: `f${i}`, ts: TS, text: `Answer ${i}: the plan is moving, nothing is blocked, and the next step is the review.` },
]).flat();
const EVENTS: object[] = [
  ...FILLER,
  { kind: 'assistant', uuid: 'a-ref', ts: TS, text: `The plan is ${SPEC_REF} and it is ready.` },
  { kind: 'assistant', uuid: 'a-link', ts: TS, text: `A written link: [the written link](${WRITTEN}) is here.` },
];

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a', repo: { state: 'named', slug: 'owner-a/repo-a' } }] },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
    '/api/waiting': { ok: true, waiting: { items: [], cleared: [], goals: [] } },
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 4 }, usage: { running: 0 }, updatedAt: null },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [SESSION] }, { type: 'runs', runs: [] },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
  socketFrames: { [`/ws/session/${SID}`]: [backlogFrame(EVENTS)] },
};

/** Build wave 3's links, appended after the transcript above: an absolute link to this origin's Docs (written as Markdown, and bare
 *  in a user's message), a root-relative one, and another origin's. The origin is the served build's, known only once the server is
 *  up, so the fixture is made per session, never at import. */
const OUTSIDE = 'https://other.example/x';
function withOriginLinks(f: AppFixture, extra: readonly Link[] = []): AppFixture {
  const more = [
    ...extra.map((l, i) => ({ kind: 'assistant', uuid: `a-extra-${i}`, ts: TS, text: `A link: [${l.text}](${l.href}) is here.` })),
    { kind: 'assistant', uuid: 'a-abs', ts: TS, text: `An absolute link: [the absolute link](${server.origin}${OTHER_AT}) is here.` },
    { kind: 'user', uuid: 'u-abs', ts: TS, text: `Bare: ${server.origin}${OTHER_AT}` },
    { kind: 'assistant', uuid: 'a-rel', ts: TS, text: `A root-relative link: [the relative link](${OTHER_AT}) is here.` },
    { kind: 'assistant', uuid: 'a-out', ts: TS, text: `Another origin: [the outside link](${OUTSIDE}) is here.` },
  ];
  return { ...f, socketFrames: { [`/ws/session/${SID}`]: [backlogFrame([...EVENTS, ...more])] } };
}

// ---- the documents -------------------------------------------------------------------------------------------------------
const BLOB = 'b'.repeat(40);
const FIGURE = '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\n';
/** Forty parts, a figure early, a link to another document, a link out, and a jump from every part. */
const DOC = '# X design\n\nIntro. See [the other doc](other.md) and [outside](https://example.com/outside). Read the note.[^1]\n\n'
  + Array.from({ length: 40 }, (_, i) => `## Part ${i}\n\nA paragraph of the document. See [part ${(i + 20) % 40}](#part-${(i + 20) % 40}).\n\n`
    + (i === 2 ? FIGURE : '')).join('')
  + 'The last line of the document.\n\n[^1]: The note, at the document\'s end.\n';
const OTHER = '# Other\n\nThe other document.\n\n[back to the first](2026-11-06-x-design.md)\n';
const TEXTS: Readonly<Record<string, string>> = { [SPEC]: DOC, 'other.md': OTHER };

let server: DistServer;
let browser: Browser;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

// ---- the rig --------------------------------------------------------------------------------------------------------------
interface Rig {
  readonly app: OpenedApp;
  readonly ctx: BrowserContext;
  readonly page: Page;
  readonly view: AppView;
  /** Sign-in is lost while true: every `/api` read but the sign-in's own answers 401 `no-session`. */
  lost: boolean;
}

const COMPACT_MAX = 600;
const compact = (v: AppView): boolean => v.width < COMPACT_MAX;

/** The recorder every page of the context runs first: each real popstate's token, position and address, in order. */
const POPS = `(() => {
  window.__pops = [];
  addEventListener('popstate', (e) => {
    const s = e.state && typeof e.state === 'object' ? e.state : null;
    window.__pops.push({ token: s ? (s.docsDrawer ?? null) : null, idx: s ? (s.docsIdx ?? null) : null, href: location.href });
  });
})();`;

/** A link the transcript carries for one case (wave 93's states): its words and its address. */
interface Link { readonly text: string; readonly href: string }
/** The listing the rig answers by default: the documents in `TEXTS`. */
const BASE_TREE = treeOk({
  entries: Object.entries(TEXTS).map(([n, t]) => entry('specs', n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
});

/** `BASE_TREE` read fresh, two minutes before it was listed: the plain committed state (`BASE_TREE` was never fetched, a state with
 *  more to say on line two). */
const FRESH_TREE: DocsTreeOk = {
  ...BASE_TREE,
  freshness: { ...BASE_TREE.freshness, stamp: { okAgeMs: 2 * 60_000, attemptAgeMs: 2 * 60_000, lastOutcome: 'ok', okCommit: COMMIT_A } },
};

/** `tree`: the listing `/api/docs` answers instead of `BASE_TREE`; `links`: links the transcript carries before build wave 3's. */
async function openSession(view: AppView, o: { height?: number; tree?: DocsTreeOk; links?: readonly Link[] } = {}): Promise<Rig> {
  const app = await openApp(browser, view, withOriginLinks(FIXTURE, o.links));
  const { ctx, page } = app;
  if (o.height !== undefined) await page.setViewportSize({ width: view.width, height: o.height });
  const tree = o.tree ?? BASE_TREE;
  await ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const path = url.searchParams.get('path') ?? '';
    const text = TEXTS[path] ?? OTHER;
    const payload = url.pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path,
        size: Buffer.byteLength(text), sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    };
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
  const rig: Rig = { app, ctx, page, view, lost: false };
  // Registered last, so it answers first: while sign-in is lost every read but the sign-in's own is refused, and the login
  // answers once the box is "signed in" again.
  await ctx.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/auth/login') { rig.lost = false; await route.fulfill({ status: 204 }); return; }
    if (rig.lost && !p.startsWith('/api/auth/')) {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'unauthenticated', verdict: 'no-session' }) });
      return;
    }
    await route.fallback();
  });
  await ctx.addInitScript(POPS);
  await page.goto(`${server.origin}/s/${SID}`);
  await refLink(page).waitFor({ timeout: 30_000 });
  await page.waitForSelector('.composer textarea', { timeout: 30_000 });
  return rig;
}

async function withSession(view: AppView, body: (r: Rig) => Promise<void>, o: Parameters<typeof openSession>[1] = {}): Promise<void> {
  const rig = await openSession(view, o);
  try {
    await body(rig);
    expect(rig.app.errors, 'no uncaught error').toEqual([]);
  } finally {
    await rig.ctx.close();
  }
}

/** The session's two links into Docs. */
const refLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: SPEC_REF });
const writtenLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: 'the written link' });

const PANEL = '[data-sheet-stops]';
const panel = (page: Page): Locator => page.locator(PANEL);
const handle = (page: Page): Locator => page.locator(`${PANEL} .sheet-stops-handle`);
const drawerCount = (page: Page): Promise<number> => page.locator(PANEL).count();

// ---- reading the page ----------------------------------------------------------------------------------------------------
interface Behind {
  readonly href: string;
  readonly scroller: number;
  readonly winY: number;
  readonly draft: string;
  readonly marked: boolean;
  readonly mounted: boolean;
  readonly idx: number | null;
  readonly token: string | null;
  readonly length: number;
}

/** The session and the history, as the page holds them now. */
const behind = (page: Page): Promise<Behind> => page.evaluate(() => {
  const chat = document.querySelector('.chat') as (HTMLElement & { __mark?: string }) | null;
  const s = history.state && typeof history.state === 'object' ? history.state as Record<string, unknown> : null;
  return {
    href: location.href,
    scroller: Math.round(document.querySelector('.chat-scroller')?.scrollTop ?? -1),
    winY: Math.round(window.scrollY),
    draft: document.querySelector<HTMLTextAreaElement>('.composer textarea')?.value ?? '<none>',
    marked: chat?.__mark === 'session-node',
    mounted: chat !== null,
    idx: typeof s?.['docsIdx'] === 'number' ? s['docsIdx'] : null,
    token: typeof s?.['docsDrawer'] === 'string' ? s['docsDrawer'] : null,
    length: history.length,
  };
});

/** What must be equal before an open and after its close: everything but the entry count and the token. */
const same = (b: Behind): Omit<Behind, 'length' | 'token'> => {
  const { length: _l, token: _t, ...rest } = b;
  return rest;
};

interface Pop { readonly token: string | null; readonly idx: number | null; readonly href: string }
const popsOf = (page: Page): Promise<Pop[]> => page.evaluate(() => (window as unknown as { __pops: Pop[] }).__pops);

/** Types a draft, scrolls the transcript to a non-zero place, marks the session screen's node, and reads the baseline. */
async function prepare(page: Page): Promise<Behind> {
  await page.locator('.composer textarea').fill('a draft not yet sent');
  await page.evaluate(() => {
    const chat = document.querySelector('.chat') as HTMLElement & { __mark?: string };
    chat.__mark = 'session-node';
    const sc = document.querySelector('.chat-scroller') as HTMLElement;
    sc.scrollTop = Math.max(1, sc.scrollTop - 60);
  });
  await refLink(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const b = await behind(page);
  expect(b.scroller, 'the transcript is scrolled to a non-zero place').toBeGreaterThan(0);
  expect(b.draft).toBe('a draft not yet sent');
  expect(b.marked).toBe(true);
  return b;
}

/** Ready: the reader frame is up in the drawer and its "Formatting" is gone. */
async function drawerReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => document.querySelector('.docs-drawer .docs-reader iframe') !== null && document.querySelector('.docs-drawer .doc-formatting') === null,
    undefined, { timeout: 90_000 },
  );
}

/** vaul refuses a drag in the first 500 ms after the open; the transition is over by then too. */
const SETTLE_MS = 800;

/** Opens the drawer by a plain click on `link`, waits for the reader, and lets the opening settle. */
async function openDrawer(page: Page, link: Locator): Promise<void> {
  await link.scrollIntoViewIfNeeded();
  await link.evaluate((a) => { a.setAttribute('data-probe', 'opener'); });
  await link.click();
  await panel(page).waitFor({ timeout: 30_000 });
  await drawerReady(page);
  await page.waitForTimeout(SETTLE_MS);
}

async function frameOf(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.docs-drawer .docs-reader iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('the drawer\'s reader frame is absent');
  return frame;
}

/** Clicks the link named `name` in the reader frame, asking for the frame again until the link is in it. */
async function clickInFrame(page: Page, name: string): Promise<void> {
  const end = Date.now() + 60_000;
  for (;;) {
    const link = (await frameOf(page)).getByRole('link', { name, exact: true });
    if (await link.count() > 0) { await link.first().click(); return; }
    if (Date.now() > end) throw new Error(`the link ${name} never appeared in the drawer's frame`);
    await page.waitForTimeout(250);
  }
}

/** The focus record of one page or frame, on one clock (`performance.timeOrigin + performance.now()`): every focusin and
 *  focusout, the window's focus and blur, Radix's mount autofocus event, a dialog's insertion, a visibility change, and in
 *  the frame its mousedown and click. A diagnostic only: it reads, never moves the focus and never cancels an event. */
const FOCUS_TRACE = (side: 'page' | 'frame'): string => `(() => {
  const log = (window.__focusTrace = []);
  const at = () => Math.round(performance.timeOrigin + performance.now());
  const d = (el) => {
    if (!(el instanceof Element)) return String(el);
    const where = el.closest('[data-sheet-stops]') ? '@drawer' : el.closest('[role="dialog"]') ? '@dialog' : '';
    return el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '') + where;
  };
  const put = (...e) => log.push([at(), '${side}', ...e]);
  document.addEventListener('focusin', (e) => put('focusin', d(e.target)), true);
  document.addEventListener('focusout', (e) => put('focusout', d(e.target), 'to ' + d(e.relatedTarget)), true);
  document.addEventListener('focusScope.autoFocusOnMount', (e) => put('autofocus-on-mount', d(e.target)), true);
  document.addEventListener('mousedown', (e) => put('mousedown', d(e.target)), true);
  document.addEventListener('click', (e) => put('click', d(e.target)), true);
  document.addEventListener('visibilitychange', () => put('visibility', document.visibilityState));
  addEventListener('blur', () => put('window-blur'));
  addEventListener('focus', () => put('window-focus'));
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && (n.matches('[role="dialog"]') || n.querySelector('[role="dialog"]'))) put('dialog-added');
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})()`;

interface FocusState { readonly active: string; readonly hasFocus: boolean; readonly visibility: string; readonly trace: readonly (readonly unknown[])[] }
const focusState = (where: Page | Frame): Promise<FocusState> => where.evaluate(() => {
  const a = document.activeElement;
  return {
    active: a ? a.tagName.toLowerCase() + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ')[0] : '') : 'null',
    hasFocus: document.hasFocus(),
    visibility: document.visibilityState,
    trace: (window as unknown as { __focusTrace?: unknown[][] }).__focusTrace ?? [],
  };
});

/** Waits up to 10 s for `sheet` to hold the focus: the page's active element is in it AND the reader frame does not read as
 *  focused. The page's active element alone can say the sheet while the browser still gives the keys to the frame (measured:
 *  a focus moved inside the page's blur handler), so the frame is asked too. On a miss the failure names the page's active
 *  element, whether the page and the reader frame each read as focused and visible, the frame's active element, and both
 *  focus records merged in order. */
async function expectSheetHoldsFocus(page: Page, sheet: Locator, frame: Frame): Promise<void> {
  const end = Date.now() + 10_000;
  for (;;) {
    const inSheet = await sheet.evaluate((el) => el.contains(document.activeElement));
    if (inSheet && !await frame.evaluate(() => document.hasFocus()).catch(() => false)) return;
    if (Date.now() >= end) break;
    await page.waitForTimeout(100);
  }
  const p = await focusState(page);
  const f = await focusState(frame).catch((e: unknown) => ({ active: `unread: ${String(e)}`, hasFocus: false, visibility: '?', trace: [] }));
  const order = [...p.trace, ...f.trace].sort((a, b) => Number(a[0]) - Number(b[0])).map((e) => `  ${e.join(' ')}`);
  expect.fail([
    'the sheet holds the focus (its element active, the frame not focused): it did not within 10 s.',
    `page: active ${p.active}, hasFocus ${p.hasFocus}, ${p.visibility}`,
    `frame: active ${f.active}, hasFocus ${f.hasFocus}, ${f.visibility}`,
    'events (ms since the epoch, side, event):',
    ...order,
  ].join('\n'));
}

/** Draws the first figure when the reader draws on request, then opens it full screen. */
async function openFigure(page: Page): Promise<Frame> {
  const frame = await frameOf(page);
  const figure = frame.locator('figure.mermaid-figure').first();
  const render = figure.locator('.fig-render-btn');
  if (docsDrawFor(READER_E17_MERMAID) === 'on-request' && await render.isVisible()) await render.click();
  await frame.waitForFunction(() => document.querySelector('figure.mermaid-figure')?.getAttribute('data-docreader-draw') === 'drawn',
    undefined, { timeout: 90_000 });
  await figure.getByRole('button', { name: 'Full screen' }).click();
  await frame.locator('.fig-overlay.open').waitFor({ timeout: 10_000 });
  return frame;
}
const figureOpen = async (frame: Frame): Promise<boolean> => (await frame.locator('.fig-overlay.open').count()) > 0;

const frameScroll = async (page: Page): Promise<number> =>
  Math.round(await (await frameOf(page)).evaluate(() => document.scrollingElement?.scrollTop ?? window.scrollY));

interface Geo { readonly top: number; readonly height: number; readonly bottom: number; readonly innerH: number; readonly expandedTop: number; readonly stop: string | null }
/** The panel's box, the window's height, the expanded top (`--safe-top` + `--sp-6`, as the computed length) and the stop word. */
const geo = (page: Page): Promise<Geo> => page.evaluate(() => {
  const p = document.querySelector('[data-sheet-stops]') as HTMLElement;
  const r = p.getBoundingClientRect();
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:calc(var(--safe-top) + var(--sp-6))';
  document.body.append(probe);
  const expandedTop = parseFloat(getComputedStyle(probe).paddingTop);
  probe.remove();
  return { top: r.top, height: r.height, bottom: r.bottom, innerH: window.innerHeight, expandedTop, stop: p.getAttribute('data-stop') };
});
const stopOf = async (page: Page): Promise<string | null> => (await geo(page)).stop;
const REST_SHARE = 0.66;

async function waitStop(page: Page, want: string): Promise<void> {
  await expect.poll(() => stopOf(page), { timeout: 10_000, message: `the stop becomes ${want}` }).toBe(want);
  await page.waitForTimeout(700); // the height transition
}

/** The drawer's controls by name. */
const control = (page: Page, name: string): Locator => page.locator(PANEL).getByRole('button', { name, exact: true });

/** Where the handle's middle is. */
async function handleAt(page: Page): Promise<{ x: number; y: number }> {
  const b = await handle(page).boundingBox();
  if (b === null) throw new Error('the handle has no box');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** How far down from the handle's middle (at the expanded stop) a pointer can go and still be over the head, above the document's
 *  frame: at most 100 px, and at least what a stop's drag needs. */
async function roomAboveFrame(page: Page): Promise<number> {
  const f = await page.locator('.docs-drawer .docs-reader iframe').boundingBox();
  const h = await handleAt(page);
  const room = Math.min(100, Math.floor(f!.y - h.y - 12));
  if (room < 45) throw new Error(`only ${room} px between the handle and the frame`);
  return room;
}

/** A mouse drag from `from`, `dy` down (negative: up), in `steps` moves. */
async function mouseDrag(page: Page, from: { x: number; y: number }, dy: number, steps: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy, { steps });
  await page.mouse.up();
}

/** A touch drag from `from`, `dy` down, through the browser's own touch input. */
async function touchDrag(cdp: CDPSession, from: { x: number; y: number }, dy: number, steps: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i += 1) {
    await new Promise((r) => setTimeout(r, 16));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + (dy * i) / steps }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Waits until no drawer is drawn, then a moment for a late history step. */
async function goneAfter(page: Page): Promise<void> {
  await expect.poll(() => drawerCount(page), { timeout: 15_000, message: 'the drawer is gone' }).toBe(0);
  await page.waitForTimeout(600);
}

/** The session after a close: the address and position as before, mounted, the token gone, nothing drawn. */
async function expectBack(page: Page, before: Behind, what: string): Promise<void> {
  await goneAfter(page);
  const now = await behind(page);
  expect(now.href, `${what}: the address is the session's`).toBe(before.href);
  expect(now.idx, `${what}: the entry position is as before the open`).toBe(before.idx);
  expect(now.token, `${what}: the entry shown carries no drawer token`).toBeNull();
  expect(now.mounted, `${what}: the session is still mounted`).toBe(true);
  expect(await drawerCount(page), `${what}: no drawer`).toBe(0);
}

/** After a close the forward entry still carries the dead token, and Forward onto it is stepped off. */
async function expectForwardSteppedOff(page: Page, before: Behind, token: string, what: string): Promise<void> {
  const n = (await popsOf(page)).length;
  await page.evaluate(() => { history.forward(); });
  await expect.poll(async () => (await popsOf(page)).length, { timeout: 15_000, message: `${what}: Forward and the step-off pop` }).toBeGreaterThanOrEqual(n + 2);
  await page.waitForTimeout(600);
  const pops = (await popsOf(page)).slice(n);
  expect(pops.some((p) => p.token === token), `${what}: Forward reached an entry carrying the dead token`).toBe(true);
  const now = await behind(page);
  expect(now.token, `${what}: the step-off left the token behind`).toBeNull();
  expect(now.idx, `${what}: and returned to the session's entry`).toBe(before.idx);
  expect(now.href).toBe(before.href);
  expect(now.mounted).toBe(true);
  expect(await drawerCount(page), `${what}: Forward opened no drawer`).toBe(0);
}

/** The Open in browser anchor's address, read in the drawer's head (in Page details on a compact head). */
async function openInBrowserHref(page: Page, view: AppView): Promise<string> {
  const link = page.locator(PANEL).getByRole('link', { name: /^Open in browser/ });
  if (compact(view)) {
    await page.locator(`${PANEL} .docs-head.docs-one-bar`).waitFor({ timeout: 60_000 });
    if (await link.count() === 0) await page.locator(`${PANEL} .docs-head .docs-title`).click();
  }
  await link.waitFor({ state: 'visible', timeout: 30_000 });
  const href = (await link.getAttribute('href')) ?? '';
  if (compact(view)) await page.locator(`${PANEL} .docs-head .docs-title`).click();
  return href;
}

// ---- the views ----------------------------------------------------------------------------------------------------------
const MAIN: readonly AppView[] = [{ width: 390, skin: REFINED, theme: 'light' }, { width: 1280, skin: INSTRUMENT, theme: 'light' }];
const CROSS: readonly AppView[] = [{ width: 390, skin: INSTRUMENT, theme: PHOSPHOR }, { width: 1280, skin: REFINED, theme: PHOSPHOR }];
const named = (v: AppView): string => `${v.width}px, ${v.skin}, ${v.theme}`;
const T = 180_000;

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

    it('over the plain Docs page, the same sheet takes the focus back from the reader frame', async () => {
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
const FIRST_LINE = `${PANEL} .docs-screen > .docs-head > :first-child`;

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

it('the reader clears the pin after Collapse from expanded to a short rest stop', async () => {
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

it('the reader clears the pin after a height-only resize while at rest', async () => {
  await withSession(LINE_VIEWS[0]!, async ({ page }) => {
    await openDrawer(page, refLink(page));
    await waitStop(page, 'rest');
    await page.setViewportSize({ width: 320, height: 520 });
    await waitStop(page, 'rest');
    await expectReaderAndBarAtEnd(page, '320×520 after height-only resize');
  }, { height: 568 });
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
it('the version reader and pinned controls are hittable at the end at 360×844, with Page details shut and open', async () => {
  const view = LINE_VIEWS.find((v) => v.width === 360)!;
  await withSession(view, async ({ page }) => {
    await openDrawer(page, page.locator('.msg-assist a', { hasText: VERSION_LINK.text }));
    const title = page.locator(`${FIRST_LINE} .docs-title`);
    const details = page.locator(`${PANEL} .docs-more-panel:not([hidden])`);
    await title.click();
    await details.waitFor({ timeout: 15_000 });
    const frame = page.locator(`${PANEL} .docs-reader iframe`);
    expect((await frame.boundingBox())?.height, 'the tall drawer keeps a 320 px reader with Page details open').toBeCloseTo(320, 0);
    await expectReaderAndBarAtEnd(page, '360×844 version, Page details open');
    await title.click();
    await details.waitFor({ state: 'hidden', timeout: 15_000 });
    await expectReaderAndBarAtEnd(page, '360×844 version, Page details shut');
  }, { height: 844, tree: FRESH_TREE, links: [VERSION_LINK] });
}, T);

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

// ---- the sign-in cover ----------------------------------------------------------------------------------------------------
/** Loses sign-in: from now every read answers 401 `no-session`; a read is triggered, and the drawer's dialog is awaited gone. */
async function loseSignIn(rig: Rig): Promise<void> {
  const { page } = rig;
  rig.lost = true;
  // The page's own pollers read again when it comes back online.
  await page.evaluate(() => { window.dispatchEvent(new Event('online')); });
  await page.locator('.login-screen').waitFor({ timeout: 30_000 });
  await expect.poll(() => drawerCount(page), { timeout: 15_000, message: 'the drawer\'s dialog is gone' }).toBe(0);
  await page.waitForTimeout(300);
}

/** Signs in through the cover: the passphrase typed, the form submitted, the cover gone. */
async function signIn(rig: Rig, typed = false): Promise<void> {
  const { page } = rig;
  const field = page.locator('#ccrc-passphrase');
  if (!typed) {
    await field.waitFor({ timeout: 15_000 });
    await field.fill('a passphrase');
  }
  await page.keyboard.press('Enter');
  await page.locator('.login-screen').waitFor({ state: 'detached', timeout: 30_000 });
}
