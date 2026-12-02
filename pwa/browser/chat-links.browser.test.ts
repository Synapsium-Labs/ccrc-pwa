// Names in chat open their objects (chat reading Task L, D-8062; spec 2026-11-06 section 4), in a real Chrome over the
// production build, at 1280 and 390 in Refined. One assistant message names a run, an item, a document and a PR. Following
// `run 1527` opens that run's page (`/runs/1527`); `item 340` opens the item; the document path
// opens the Docs drawer over the session, at every width, at the session's branch (`?ref=ws/one`), with the session's own
// address unmoved (session drawer wave 2; `docs-drawer.browser.test.ts` holds the drawer's own proof); `#651` opens a new page
// with no opener. The jsdom suites
// (test/chat-links.test.tsx, chat-refs.test.ts, runs-open.test.tsx) pin the markup and the decisions; this file holds the
// whole path through the shell's router, its pane reset and a real popup. Names are neutral: the repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/chat-links.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';

const NOW = Date.now();
const MIN = 60_000;

const SESSION = {
  id: 'project-a-one', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'working',
  unmeasured: [], started: true, child: { kind: 'none' },
};

const run = (id: number, workspace: string): object => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: 2, waveOf: 5, project: 'project-a', homeProject: 'project-a',
  sessionId: null, workspace, branch: `ws/${workspace}`, state: 'working', kind: 'work', reviews: null,
  claimedBy: 'project-a-coord', resumed: false, clearedAt: null, openedAt: NOW - 3_600_000, dispatchStartedAt: null,
  dispatchedAt: NOW - 3_000_000, closedAt: null, handoffCommit: null, items: { done: 0, total: 0 }, unreadMail: 0,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null,
});
/** Enough runs ahead of 1527 that its row starts below the fold at 390: the arrival has to scroll. Run 12 is a small id the
 *  console holds, so "run 12" links only through the held ids `SessionScreen` passes (review 1586 F5). */
const RUNS = [...Array.from({ length: 24 }, (_, i) => run(1500 + i, `ws-${i}`)), run(1527, 'ws-target'), run(12, 'ws-small')];

const ITEM = {
  id: 340, program: 'prog-a', runId: null, kind: 'do', title: 'Item 340 title', why: 'Why this is needed.',
  how: ['Open Settings.'], options: null, recommended: null, recommendedWhy: null, neededBy: 'soon', soonLabel: null,
  state: 'open', stale: false, raisedAt: NOW - 20 * MIN, tickedAt: null, closedAt: null, answer: null, note: null,
  secretSlot: null, secretSet: null, history: [{ at: NOW - 20 * MIN, act: 'raise', note: null }],
};
/** A small id the console holds only in its cleared trail: "item 41" links only through it (review 1586 F5). */
const CLEARED = {
  ...ITEM, id: 41, title: 'Item 41 title', state: 'done', tickedAt: NOW - 10 * MIN, closedAt: NOW - 10 * MIN,
  history: [{ at: NOW - 20 * MIN, act: 'raise', note: null }, { at: NOW - 10 * MIN, act: 'tick', note: null }],
};
const WAITING = { items: [ITEM], cleared: [CLEARED], goals: [] };

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }],
    },
    '/api/projects': {
      roots: ['/w'],
      projects: [{ name: 'project-a', workdir: '/w/project-a', repo: { state: 'named', slug: 'owner-a/repo-a' } }],
    },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
    // The run's page (`/runs/1527`) reads these five; a real server answers each in this shape.
    '/api/runs/1527/record': { ok: true, run: RUNS[24], events: [], reviewedBy: [], olderEvents: 0 },
    '/api/runs/1527': { ok: true, run: RUNS[24], spend: { measured: false, reason: 'no-sweep' } },
    '/api/runs/1527/items': { ok: true, items: [] },
    '/api/runs/1527/signals': { ok: true, signals: { signals: { suite: { ok: false, why: 'absent' }, failure: { ok: false, why: 'absent' } } } }, '/api/waiting': { ok: true, waiting: WAITING },
    // The board's caps dial reads this; an empty answer would stop the board.
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 4 }, usage: { running: 1 }, updatedAt: null },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [SESSION] }, { type: 'runs', runs: RUNS }, { type: 'waiting', waiting: WAITING },
    // The pools frame starts the projects read (`useProjectRows`), which carries the project's measured repository.
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
};

const TS = new Date(NOW - 10 * MIN).toISOString();
const TEXT = 'Waiting on run 1527 and item 340. The plan is docs/superpowers/specs/2026-11-06-x-design.md, merged in #651.';
/** Held small ids, and names written as a link's text (review 1586 F1 and F5). */
const HELD = 'Held: run 12 and item 41. See [`run 1526`](/runs) and [`#652`](https://example.com/x).';
/** An image written as a link's text (review 1597 F1): the link is its one anchor. */
const SHOT = 'Shot: [![run 1527](https://example.com/y.png)](https://example.com/shot).';
const EVENTS: object[] = [
  { kind: 'user', uuid: 'u1', ts: TS, text: 'Where are we?' },
  { kind: 'assistant', uuid: 'a1', ts: TS, text: TEXT },
  { kind: 'assistant', uuid: 'a2', ts: TS, text: HELD },
  { kind: 'assistant', uuid: 'a3', ts: TS, text: SHOT },
];
/** A 1x1 transparent PNG, so the image in `SHOT` loads without the network. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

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

/** The session's chat at `width`, its message drawn. */
async function openChat(width: number): Promise<OpenedApp> {
  const opened = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
  await opened.ctx.route('https://example.com/**', (r) => (r.request().url().endsWith('.png')
    ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG })
    : r.fulfill({ status: 200, contentType: 'text/html', body: '<p>page</p>' })));
  await opened.ctx.routeWebSocket(/\/ws\/session\//, (ws) => {
    ws.send(JSON.stringify({
      type: 'backlog', uuid: 'u-1', events: EVENTS, offset: 1, file: '/w/t.jsonl', missing: false,
      searchComplete: true, fileMeasured: true,
    }));
  });
  await opened.page.goto(`${server!.origin}/s/${SESSION.id}`);
  await opened.page.getByText('Waiting on', { exact: false }).first().waitFor({ timeout: 20_000 });
  return opened;
}

/** The chat with its second message, the held ids and the names written as a link's text, drawn too. */
async function openHeld(width: number): Promise<OpenedApp> {
  const opened = await openChat(width);
  await opened.page.getByText('Held:', { exact: false }).first().waitFor({ timeout: 20_000 });
  return opened;
}

/** The chat's link whose text is `name`. */
const link = (page: Page, name: string) => page.locator('.msg-assist a', { hasText: name });

const here = (page: Page): Promise<string> => page.evaluate(() => location.pathname + location.search);

for (const width of [1280, 390]) {
  describe(`names in chat open their objects, Refined at ${width}px (D-8062)`, () => {
    it('run 1527 opens the run\'s page', async () => {
      const { ctx, page, errors } = await openChat(width);
      try {
        const a = link(page, 'run 1527');
        await a.scrollIntoViewIfNeeded();
        await a.click();
        await page.waitForFunction(() => location.pathname === '/runs/1527', undefined, { timeout: 20_000 });
        // The page of one run, not the board: the board's rows and its search box are not drawn.
        await page.getByRole('heading', { name: /Run 1527/ }).first().waitFor({ timeout: 20_000 });
        expect(await page.locator('.run-row').count()).toBe(0);
        expect(await here(page)).toBe('/runs/1527');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it('item 340 opens the item', async () => {
      const { ctx, page, errors } = await openChat(width);
      try {
        const a = link(page, 'item 340');
        await a.scrollIntoViewIfNeeded();
        await a.click();
        await page.waitForSelector('.wi', { timeout: 20_000 });
        expect(await here(page)).toBe('/waiting/340');
        await page.getByText('Item 340 title').first().waitFor({ timeout: 20_000 });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // A plain click on a document in a session opens the Docs drawer over it, at every width (session drawer wave 2: the
    // session's own address is unmoved, the drawer is one history entry on it, and no page opens; the one way to a browser tab is
    // the reader's explicit Open in browser). The drawer reads the document at the session's branch.
    it('a document path opens the Docs drawer over the session at the session\'s branch', async () => {
      const { ctx, page } = await openChat(width);
      try {
        const file = '2026-11-06-x-design.md';
        const text = '# X design\n\nA short document.\n';
        const tree = treeOk({ entries: [entry('specs', file, { committed: { kind: 'file', blob: 'b'.repeat(40), size: Buffer.byteLength(text) } })] });
        await ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
          const payload = new URL(route.request().url()).pathname.endsWith('/tree') ? treeResponse(tree) : {
            ok: true, contentClass: 'markdown', from: 'ccd', show: {
              v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: file,
              size: Buffer.byteLength(text), sha256: 'b'.repeat(64), encoding: 'utf8', text, commit: COMMIT_A, blob: 'b'.repeat(40), onRef: 'contains',
            },
          };
          await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
        });
        const a = link(page, `docs/superpowers/specs/${file}`);
        const at = `/docs/project-a/specs/${file}?ref=ws/one`;
        expect(await a.getAttribute('href')).toBe(at);
        await a.scrollIntoViewIfNeeded();
        const before = await page.evaluate(() => ({ href: location.href, length: history.length }));
        const opened: Page[] = [];
        ctx.on('page', (p) => { opened.push(p); });
        await a.click();
        await page.locator('[data-sheet-stops]').waitFor({ timeout: 20_000 });
        await page.waitForFunction(() => document.querySelector('.docs-drawer .docs-reader iframe') !== null
          && document.querySelector('.docs-drawer .doc-formatting') === null, undefined, { timeout: 90_000 });
        expect(await page.getByRole('dialog', { name: file }).count(), 'a dialog named by the document').toBe(1);
        const now = await page.evaluate(() => ({ href: location.href, length: history.length }));
        expect(now.href, 'this tab\'s address is unmoved: still the session').toBe(before.href);
        expect(await here(page)).toBe(`/s/${SESSION.id}`);
        expect(now.length, 'the drawer is one entry on it').toBe(before.length + 1);
        expect(await page.locator('.chat').count(), 'the session stays mounted under it').toBe(1);
        // The drawer's document and branch: the Open in browser anchor's address (in Page details on a compact head).
        const open = page.locator('[data-sheet-stops]').getByRole('link', { name: /^Open in browser/ });
        if (width < 600) {
          await page.locator('[data-sheet-stops] .docs-head.docs-one-bar').waitFor({ timeout: 60_000 });
          if (await open.count() === 0) await page.locator('[data-sheet-stops] .docs-head .docs-title').click();
        }
        await open.waitFor({ state: 'visible', timeout: 30_000 });
        expect(await open.getAttribute('href'), 'the document, at the session\'s branch').toBe(at);
        await page.waitForTimeout(500);
        expect(opened, 'no page opened').toHaveLength(0);
        expect(ctx.pages(), 'one page in the context').toHaveLength(1);
      } finally {
        await ctx.close();
      }
    }, 120_000);

    it('a held small run and a cleared item link through the ids the console holds', async () => {
      const { ctx, page, errors } = await openHeld(width);
      try {
        expect(await link(page, 'run 12').getAttribute('href')).toBe('/runs/12');
        const a = link(page, 'item 41');
        expect(await a.getAttribute('href')).toBe('/waiting/41');
        await a.scrollIntoViewIfNeeded();
        await a.click();
        await page.getByText('Item 41 title').first().waitFor({ timeout: 20_000 });
        expect(await here(page)).toBe('/waiting/41');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it('a name written as a link\'s text draws that link alone, and one click does the link\'s one thing', async () => {
      const { ctx, page, errors } = await openHeld(width);
      try {
        const nested = await page.evaluate(() => document.querySelectorAll('.msg-assist a a').length);
        expect(nested, 'no link inside a link').toBe(0);
        const pr = link(page, '#652');
        expect(await pr.count()).toBe(1);
        expect(await pr.getAttribute('href')).toBe('https://example.com/x');
        const board = link(page, 'run 1526');
        expect(await board.count()).toBe(1);
        expect(await board.getAttribute('href')).toBe('/runs');
        let popups = 0;
        page.on('popup', () => { popups += 1; });
        await board.scrollIntoViewIfNeeded();
        await board.click();
        await page.waitForFunction(() => location.pathname === '/runs', undefined, { timeout: 20_000 });
        expect(await here(page), 'the link\'s own address, never the name\'s').toBe('/runs');
        expect(popups).toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it('an image written as a link\'s text draws inside that one anchor, and one click opens one page', async () => {
      const { ctx, page, errors } = await openChat(width);
      try {
        await page.getByText('Shot:', { exact: false }).first().waitFor({ timeout: 20_000 });
        const nested = await page.evaluate(() => document.querySelectorAll('.msg-assist a a').length);
        expect(nested, 'no link inside a link').toBe(0);
        const shot = page.locator('.msg-assist a[href="https://example.com/shot"]');
        expect(await shot.count()).toBe(1);
        const img = shot.locator('img.msg-img');
        expect(await img.getAttribute('src')).toBe('https://example.com/y.png');
        expect(await page.locator('.msg-assist a[href="https://example.com/y.png"]').count(), 'the image has no anchor of its own').toBe(0);
        const popups: string[] = [];
        page.on('popup', (p) => { popups.push(p.url()); });
        await img.scrollIntoViewIfNeeded();
        const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 20_000 }), img.click()]);
        await popup.waitForLoadState('domcontentloaded');
        await page.waitForTimeout(300);
        expect(popups, 'one click opens one page, the link\'s').toEqual(['https://example.com/shot']);
        expect(await here(page), 'the app stays on the session').toBe(`/s/${SESSION.id}`);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it('#651 opens a new page with no opener', async () => {
      const { ctx, page, errors } = await openChat(width);
      try {
        await ctx.route('https://github.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>issue</p>' }));
        const a = link(page, '#651');
        expect(await a.getAttribute('href')).toBe('https://github.com/owner-a/repo-a/issues/651');
        await a.scrollIntoViewIfNeeded();
        const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 20_000 }), a.click()]);
        await popup.waitForLoadState('domcontentloaded');
        expect(popup.url()).toBe('https://github.com/owner-a/repo-a/issues/651');
        expect(await popup.evaluate(() => window.opener === null)).toBe(true);
        expect(await here(page), 'the app stays on the session').toBe(`/s/${SESSION.id}`);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  });
}
