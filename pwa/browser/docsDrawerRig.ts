// The shared half of the session document drawer's browser files (Overlord wave 349, as landing-order wave 1e did for the
// project linking card, D-9026): the session's fixture, the documents, the rig that opens the session in a real Chrome over
// the production build, the reads of the page and the drawer, and the helpers. Not a test file (no `*.browser.test.*` in its
// name, so the browser config does not collect it); `docs-drawer.browser.test.ts` and `docs-drawer-ways-in.browser.test.ts`
// import it. They are two files because vitest runs the cases of one file serially and CI's browser shards each have a fixed
// deadline, while files run in parallel: as one file the drawer's 180 cases took 1,074 s in one full run (47793731294), the
// floor of whichever shard held it. Each file starts Chrome and serves the shared build in its own `beforeAll` and hands both
// to `holdRig`, which `withOriginLinks` and `openSession` read.
import { expect } from 'vitest';
import type { Browser, BrowserContext, CDPSession, Frame, Locator, Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { docsDrawFor, READER_E17_MERMAID } from '../src/docs/reader/policy';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import type { DocsTreeOk } from '../../shared/docs';
import { backlogFrame, openApp, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';

/** The drawer bar's names (wave 93): the words file's. */
export const DRAWER_CLOSE = DRAWER_WORDS.close;
export const DRAWER_EXPAND = DRAWER_WORDS.expand;
export const DRAWER_PREVIOUS = DRAWER_WORDS.previous;

const NOW = Date.now();
const TS = new Date(NOW - 10 * 60_000).toISOString();
export const SID = 'project-a-one';
const SESSION = {
  id: SID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};

export const SPEC = '2026-11-06-x-design.md';
const SPEC_REF = `docs/superpowers/specs/${SPEC}`;
/** The bare reference opens at the session's branch; the written link names its own ref and a fragment. */
export const REF_AT = `/docs/project-a/specs/${SPEC}?ref=ws/one`;
export const WRITTEN = `/docs/project-a/specs/${SPEC}?ref=ws/other#part-5`;
export const OTHER_AT = '/docs/project-a/specs/other.md?ref=ws/one';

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
export const OUTSIDE = 'https://other.example/x';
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
export const BLOB = 'b'.repeat(40);
const FIGURE = '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\n';
/** Forty parts, a figure early, a link to another document, a link out, and a jump from every part. */
export const DOC = '# X design\n\nIntro. See [the other doc](other.md) and [outside](https://example.com/outside). Read the note.[^1]\n\n'
  + Array.from({ length: 40 }, (_, i) => `## Part ${i}\n\nA paragraph of the document. See [part ${(i + 20) % 40}](#part-${(i + 20) % 40}).\n\n`
    + (i === 2 ? FIGURE : '')).join('')
  + 'The last line of the document.\n\n[^1]: The note, at the document\'s end.\n';
const OTHER = '# Other\n\nThe other document.\n\n[back to the first](2026-11-06-x-design.md)\n';
export const TEXTS: Readonly<Record<string, string>> = { [SPEC]: DOC, 'other.md': OTHER };

/** The Chrome and the server the importing file's `beforeAll` started; `withOriginLinks` and `openSession` read them. */
let server: DistServer;
let browser: Browser;
export const holdRig = (b: Browser, s: DistServer): void => { browser = b; server = s; };

// ---- the rig --------------------------------------------------------------------------------------------------------------
export interface Rig {
  readonly app: OpenedApp;
  readonly ctx: BrowserContext;
  readonly page: Page;
  readonly view: AppView;
  /** Sign-in is lost while true: every `/api` read but the sign-in's own answers 401 `no-session`. */
  lost: boolean;
}

const COMPACT_MAX = 600;
export const compact = (v: AppView): boolean => v.width < COMPACT_MAX;

/** The recorder every page of the context runs first: each real popstate's token, position and address, in order. */
const POPS = `(() => {
  window.__pops = [];
  addEventListener('popstate', (e) => {
    const s = e.state && typeof e.state === 'object' ? e.state : null;
    window.__pops.push({ token: s ? (s.docsDrawer ?? null) : null, idx: s ? (s.docsIdx ?? null) : null, href: location.href });
  });
})();`;

/** A link the transcript carries for one case (wave 93's states): its words and its address. */
export interface Link { readonly text: string; readonly href: string }
/** The listing the rig answers by default: the documents in `TEXTS`. */
export const BASE_TREE = treeOk({
  entries: Object.entries(TEXTS).map(([n, t]) => entry('specs', n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
});

/** `BASE_TREE` read fresh, two minutes before it was listed: the plain committed state (`BASE_TREE` was never fetched, a state with
 *  more to say on line two). */
export const FRESH_TREE: DocsTreeOk = {
  ...BASE_TREE,
  freshness: { ...BASE_TREE.freshness, stamp: { okAgeMs: 2 * 60_000, attemptAgeMs: 2 * 60_000, lastOutcome: 'ok', okCommit: COMMIT_A } },
};

/** `tree`: the listing `/api/docs` answers instead of `BASE_TREE`; `links`: links the transcript carries before build wave 3's. */
export async function openSession(view: AppView, o: { height?: number; tree?: DocsTreeOk; links?: readonly Link[] } = {}): Promise<Rig> {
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

export async function withSession(view: AppView, body: (r: Rig) => Promise<void>, o: Parameters<typeof openSession>[1] = {}): Promise<void> {
  const rig = await openSession(view, o);
  try {
    await body(rig);
    expect(rig.app.errors, 'no uncaught error').toEqual([]);
  } finally {
    await rig.ctx.close();
  }
}

/** The session's two links into Docs. */
export const refLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: SPEC_REF });
export const writtenLink = (page: Page): Locator => page.locator('.msg-assist a', { hasText: 'the written link' });

export const PANEL = '[data-sheet-stops]';
export const panel = (page: Page): Locator => page.locator(PANEL);
export const handle = (page: Page): Locator => page.locator(`${PANEL} .sheet-stops-handle`);
export const drawerCount = (page: Page): Promise<number> => page.locator(PANEL).count();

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
export const behind = (page: Page): Promise<Behind> => page.evaluate(() => {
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
export const same = (b: Behind): Omit<Behind, 'length' | 'token'> => {
  const { length: _l, token: _t, ...rest } = b;
  return rest;
};

interface Pop { readonly token: string | null; readonly idx: number | null; readonly href: string }
export const popsOf = (page: Page): Promise<Pop[]> => page.evaluate(() => (window as unknown as { __pops: Pop[] }).__pops);

/** Types a draft, scrolls the transcript to a non-zero place, marks the session screen's node, and reads the baseline. */
export async function prepare(page: Page): Promise<Behind> {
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
export async function drawerReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => document.querySelector('.docs-drawer .docs-reader iframe') !== null && document.querySelector('.docs-drawer .doc-formatting') === null,
    undefined, { timeout: 90_000 },
  );
}

/** vaul refuses a drag in the first 500 ms after the open; the transition is over by then too. */
export const SETTLE_MS = 800;

/** Opens the drawer by a plain click on `link`, waits for the reader, and lets the opening settle. */
export async function openDrawer(page: Page, link: Locator): Promise<void> {
  await link.scrollIntoViewIfNeeded();
  await link.evaluate((a) => { a.setAttribute('data-probe', 'opener'); });
  await link.click();
  await panel(page).waitFor({ timeout: 30_000 });
  await drawerReady(page);
  await page.waitForTimeout(SETTLE_MS);
}

export async function frameOf(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.docs-drawer .docs-reader iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('the drawer\'s reader frame is absent');
  return frame;
}

/** Clicks the link named `name` in the reader frame, asking for the frame again until the link is in it. */
export async function clickInFrame(page: Page, name: string): Promise<void> {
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
export const FOCUS_TRACE = (side: 'page' | 'frame'): string => `(() => {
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
export const focusState = (where: Page | Frame): Promise<FocusState> => where.evaluate(() => {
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
export async function expectSheetHoldsFocus(page: Page, sheet: Locator, frame: Frame): Promise<void> {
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
export async function openFigure(page: Page): Promise<Frame> {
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
export const figureOpen = async (frame: Frame): Promise<boolean> => (await frame.locator('.fig-overlay.open').count()) > 0;

export const frameScroll = async (page: Page): Promise<number> =>
  Math.round(await (await frameOf(page)).evaluate(() => document.scrollingElement?.scrollTop ?? window.scrollY));

interface Geo { readonly top: number; readonly height: number; readonly bottom: number; readonly innerH: number; readonly expandedTop: number; readonly stop: string | null }
/** The panel's box, the window's height, the expanded top (`--safe-top` + `--sp-6`, as the computed length) and the stop word. */
export const geo = (page: Page): Promise<Geo> => page.evaluate(() => {
  const p = document.querySelector('[data-sheet-stops]') as HTMLElement;
  const r = p.getBoundingClientRect();
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:calc(var(--safe-top) + var(--sp-6))';
  document.body.append(probe);
  const expandedTop = parseFloat(getComputedStyle(probe).paddingTop);
  probe.remove();
  return { top: r.top, height: r.height, bottom: r.bottom, innerH: window.innerHeight, expandedTop, stop: p.getAttribute('data-stop') };
});
export const stopOf = async (page: Page): Promise<string | null> => (await geo(page)).stop;
export const REST_SHARE = 0.66;

export async function waitStop(page: Page, want: string): Promise<void> {
  await expect.poll(() => stopOf(page), { timeout: 10_000, message: `the stop becomes ${want}` }).toBe(want);
  await page.waitForTimeout(700); // the height transition
}

/** The drawer's controls by name. */
export const control = (page: Page, name: string): Locator => page.locator(PANEL).getByRole('button', { name, exact: true });

/** Where the handle's middle is. */
export async function handleAt(page: Page): Promise<{ x: number; y: number }> {
  const b = await handle(page).boundingBox();
  if (b === null) throw new Error('the handle has no box');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** How far down from the handle's middle (at the expanded stop) a pointer can go and still be over the head, above the document's
 *  frame: at most 100 px, and at least what a stop's drag needs. */
export async function roomAboveFrame(page: Page): Promise<number> {
  const f = await page.locator('.docs-drawer .docs-reader iframe').boundingBox();
  const h = await handleAt(page);
  const room = Math.min(100, Math.floor(f!.y - h.y - 12));
  if (room < 45) throw new Error(`only ${room} px between the handle and the frame`);
  return room;
}

/** A mouse drag from `from`, `dy` down (negative: up), in `steps` moves. */
export async function mouseDrag(page: Page, from: { x: number; y: number }, dy: number, steps: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy, { steps });
  await page.mouse.up();
}

/** A touch drag from `from`, `dy` down, through the browser's own touch input. */
export async function touchDrag(cdp: CDPSession, from: { x: number; y: number }, dy: number, steps: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i += 1) {
    await new Promise((r) => setTimeout(r, 16));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + (dy * i) / steps }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Waits until no drawer is drawn, then a moment for a late history step. */
export async function goneAfter(page: Page): Promise<void> {
  await expect.poll(() => drawerCount(page), { timeout: 15_000, message: 'the drawer is gone' }).toBe(0);
  await page.waitForTimeout(600);
}

/** The session after a close: the address and position as before, mounted, the token gone, nothing drawn. */
export async function expectBack(page: Page, before: Behind, what: string): Promise<void> {
  await goneAfter(page);
  const now = await behind(page);
  expect(now.href, `${what}: the address is the session's`).toBe(before.href);
  expect(now.idx, `${what}: the entry position is as before the open`).toBe(before.idx);
  expect(now.token, `${what}: the entry shown carries no drawer token`).toBeNull();
  expect(now.mounted, `${what}: the session is still mounted`).toBe(true);
  expect(await drawerCount(page), `${what}: no drawer`).toBe(0);
}

/** After a close the forward entry still carries the dead token, and Forward onto it is stepped off. */
export async function expectForwardSteppedOff(page: Page, before: Behind, token: string, what: string): Promise<void> {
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
export async function openInBrowserHref(page: Page, view: AppView): Promise<string> {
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
export const MAIN: readonly AppView[] = [{ width: 390, skin: REFINED, theme: 'light' }, { width: 1280, skin: INSTRUMENT, theme: 'light' }];
export const CROSS: readonly AppView[] = [{ width: 390, skin: INSTRUMENT, theme: PHOSPHOR }, { width: 1280, skin: REFINED, theme: PHOSPHOR }];
export const named = (v: AppView): string => `${v.width}px, ${v.skin}, ${v.theme}`;
export const T = 180_000;

/** The head's first row, the line pinned while the drawer's body scrolls (wave 93). */
export const FIRST_LINE = `${PANEL} .docs-screen > .docs-head > :first-child`;

// ---- the sign-in cover ----------------------------------------------------------------------------------------------------
/** Loses sign-in: from now every read answers 401 `no-session`; a read is triggered, and the drawer's dialog is awaited gone. */
export async function loseSignIn(rig: Rig): Promise<void> {
  const { page } = rig;
  rig.lost = true;
  // The page's own pollers read again when it comes back online.
  await page.evaluate(() => { window.dispatchEvent(new Event('online')); });
  await page.locator('.login-screen').waitFor({ timeout: 30_000 });
  await expect.poll(() => drawerCount(page), { timeout: 15_000, message: 'the drawer\'s dialog is gone' }).toBe(0);
  await page.waitForTimeout(300);
}

/** Signs in through the cover: the passphrase typed, the form submitted, the cover gone. */
export async function signIn(rig: Rig, typed = false): Promise<void> {
  const { page } = rig;
  const field = page.locator('#ccrc-passphrase');
  if (!typed) {
    await field.waitFor({ timeout: 15_000 });
    await field.fill('a passphrase');
  }
  await page.keyboard.press('Enter');
  await page.locator('.login-screen').waitFor({ state: 'detached', timeout: 30_000 });
}
