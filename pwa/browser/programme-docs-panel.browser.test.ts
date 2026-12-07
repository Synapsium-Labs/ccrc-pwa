// The programme screen's key documents panel (desktop polish wave 239) in a real Chrome over the production build, at 390, 900
// and 1280 px, in both skins. `test/programme-docs-panel.test.tsx` and `test/programme-screen.test.tsx` hold its behaviour in
// jsdom (what it reads, when, the fold memory, the words); this file holds what only an engine can say:
//   * its place: under the goals panel, above the tree's heading, folded on arrival, its head at the tap floor;
//   * every state drawn without sideways scroll, folded and open: with keys, empty, unmeasured, failed, and the elsewhere retry
//     (asked once more, in the project the failure names, and drawn from that answer);
//   * every document link and See all at the tap floor, nothing wider than its box;
//   * the keyboard: the head is one stop, Enter folds and opens it with the focus staying there, and the links follow in order;
//   * the Work map tree is not moved by the panel: its width and a ticket row's tracks are the same with the panel open;
//   * a page opened from the panel in the compact drawer: the breadcrumb above the proper title, the file name not repeated.
//
// The app answers from a fixture (`browser/app.ts`), the Docs reader's reads from a route of this file's: no server, no ccd.
// Neutral names only: the repository is public.
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/programme-docs-panel.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS, type DocsProgrammeEntry, type DocsProgrammeOk } from '../../shared/docs';
import { WORK_GROUPS, type WorkGroup, type WorkMapView } from '../../shared/plan';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { itemView, waitingView } from '../test/ledgersFixture';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { TAP } from './docsHeadBudgets';
import { resolveChrome } from './harness';

const SKINS = [REFINED, INSTRUMENT];
const WIDTHS = [390, 900, 1280];
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

const NOW = Date.now();
const DAY = 86_400_000;
const BLOB = 'b'.repeat(40);
const TEXT = '# A design\n\nBody.\n';
const LONG = 'a-deliberately-long-title-without-a-break-that-has-to-wrap-on-a-phone-screen-and-in-a-narrow-column-and-keeps-going';
const SPEC = '2026-12-01-prog-a-design.md';
const PLAN = '2026-12-02-prog-a.md';
const LONG_SPEC = `2026-11-20-${LONG}.md`;
const ZERO = Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;

const ticket = (key: string, title: string, status: WorkMapView['items'][number]['status'], group: WorkGroup): WorkMapView['items'][number] => ({
  key, title, status, group, reason: null, epic: { key: 'epic-a', title: 'Epic A' }, phases: [{ key: 'p1', number: 1, carriedTo: null, carriedFrom: [] }],
  runId: null, wave: null, doneAt: null, itemIds: [], lastFailedRunId: null,
}) as never;
const WORK: WorkMapView = {
  source: 'plan', end: null, verdicts: 'read', counts: { ...ZERO, done: 1, 'in-progress': 1 },
  items: [ticket('t-1', 'Done in the first phase', 'done', 'done'), ticket('t-2', 'Running now', 'working', 'in-progress')],
  phases: [{ key: 'p1', number: 1, title: 'Foundations', summary: '', finish: null, counts: { ...ZERO, done: 1, 'in-progress': 1 }, carried: 0, carriedOut: [],
    wholeEpics: [], items: ['t-1', 't-2'] }],
  notInPhase: [],
  epics: [{ key: 'epic-a', title: 'Epic A', done: 1, total: 2, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, items: ['t-1', 't-2'], checkpoints: [] }],
  initiatives: [], doneWhen: [{ text: 'The panel lists the key documents', proved: false }], beforePlan: null, runs: null,
};
const RUNS = [{
  id: 12, program: 'prog-a', programTitle: 'Programme A', wave: 2, waveOf: 5, project: 'project-a', homeProject: 'project-a', sessionId: 'project-a-w12',
  workspace: 'ws-12', branch: 'ws/12', state: 'working', kind: 'work', reviews: null, claimedBy: 'project-a-coord', resumed: false, clearedAt: null,
  openedAt: NOW - 3_600_000, dispatchStartedAt: null, dispatchedAt: NOW - 3_000_000, closedAt: null, handoffCommit: null, items: { done: 1, total: 4 },
  unreadMail: 0, health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false, clearError: null,
    coordKickoffPendingSince: null }, childReclaim: null, reviewCap: null, hadChild: false,
}];
const FIXTURE: AppFixture = {
  api: {
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: WORK },
    '/api/programmes/prog-a/goals': { ok: true, goals: { program: 'prog-a', specPath: `docs/superpowers/specs/${SPEC}`, inShort: 'A console view of the programme.', inShortAt: NOW - 3 * DAY, modifications: [] } },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }, { name: 'project-b', workdir: '/w/project-b' }] },
    '/api/runs': { runs: RUNS, nextBefore: null }, '/api/claims': [],
    '/api/programmes': {
      ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 },
      programmes: [{ slug: 'prog-a', title: 'Programme A', currentWave: 2, waveOf: 5, claimedBy: 'project-a-coord', coordinatorGone: false,
        waves: { working: 1, waiting: 0, queued: 0, done: 1, failed: 0 }, lastMoveAt: NOW - 2 * 3_600_000, ending: null }],
    },
    '/api/runs/find': { ok: true, exact: null, runs: [], reviewsOf: [], next: null },
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/feed': { events: [] },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] }, { type: 'runs', runs: RUNS }, { type: 'coord', coord: { pause: 'clear' } },
    { type: 'waiting', waiting: waitingView({ items: [itemView({ id: 7, program: 'prog-a' })] }) },
  ],
};

const pe = (over: Partial<DocsProgrammeEntry>): DocsProgrammeEntry => ({
  section: 'specs', path: SPEC, title: null, titleFrom: 'file', key: false, keyRank: null, where: { word: 'default' }, onDefault: 'yes', ...over,
});
/** The programme's list in `project`: with keys, three key documents (a spec, a long-titled spec only on a branch, and a plan on
 *  no branch) beside a plain plan and the ledger; else no key document, under `keyFrom`. */
const listing = (project: string, keys: 'keys' | 'none' | 'unmeasured'): DocsProgrammeOk => ({
  project, slug: 'prog-a', facts: 'recorded',
  ledger: { path: 'prog-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
  keyFrom: keys === 'keys' ? 'heading' : keys, pin: 'used',
  groups: [
    { group: 'Specs', entries: [
      pe({ key: keys === 'keys', keyRank: keys === 'keys' ? 1 : null }),
      pe({ path: LONG_SPEC, key: keys === 'keys', keyRank: keys === 'keys' ? 2 : null, where: { word: 'branch', branch: `ws/${LONG}` }, onDefault: 'no' }),
    ] },
    { group: 'Plans', entries: [
      pe({ section: 'plans', path: PLAN, key: keys === 'keys', keyRank: keys === 'keys' ? 3 : null, where: { word: 'nowhere' }, onDefault: 'no' }),
      pe({ section: 'plans', path: '2026-11-02-older.md' }),
    ] },
    { group: 'Notes', entries: [pe({ section: 'programs', path: 'prog-a.md' })] },
  ],
  count: 5, listed: 5, bounded: { references: false, entries: false, lookups: 0 }, dropped: {},
});

type Scenario = 'keys' | 'empty' | 'unmeasured' | 'failed' | 'elsewhere';
const SCENARIOS: readonly Scenario[] = ['keys', 'empty', 'unmeasured', 'failed', 'elsewhere'];
/** The programme read's answer in each project, per scenario: a status and a body. */
function programmeAnswer(s: Scenario, project: string): { status: number; body: unknown } {
  const ok = (o: DocsProgrammeOk) => ({ status: 200, body: { ok: true, programme: o, cacheAgeMs: null } });
  switch (s) {
    case 'keys': return ok(listing(project, 'keys'));
    case 'empty': return ok(listing(project, 'none'));
    case 'unmeasured': return ok(listing(project, 'unmeasured'));
    case 'failed': return { status: 409, body: { ok: false, failure: 'no-ledger' } };
    case 'elsewhere': return project === 'project-a'
      ? { status: 409, body: { ok: false, failure: 'programme-elsewhere', project: 'project-b' } } : ok(listing(project, 'keys'));
  }
}
/** What the folded head says, and the open panel's first words, per scenario. */
const EXPECT: Readonly<Record<Scenario, { count: string; words: string | null }>> = {
  keys: { count: '5 documents', words: null },
  empty: { count: '5 documents', words: 'No document is marked as key for this programme.' },
  unmeasured: { count: '5 documents', words: 'The key documents could not be read just now. Refresh may find them.' },
  failed: { count: 'not read', words: 'This programme has no ledger to list its documents from.' },
  elsewhere: { count: '5 documents', words: null },
};

let server: DistServer;
let browser: Browser;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

interface Opened { readonly app: OpenedApp; readonly page: Page; readonly reads: string[] }

/** The programme screen of `prog-a` in `view`, the Docs reader's reads answered for `scenario`; resolves once the panel's head
 *  has its answer. `reads` collects every programme read's pathname, in order. */
async function open(view: AppView, scenario: Scenario): Promise<Opened> {
  const app = await openApp(browser, view, FIXTURE);
  const reads: string[] = [];
  const tree = treeOk({
    entries: [entry('programs', 'prog-a.md'), entry('specs', SPEC), entry('specs', LONG_SPEC), entry('plans', '2026-11-02-older.md')]
      .map((e) => ({ ...e, committed: { kind: 'file' as const, blob: BLOB, size: 100 } })),
  });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const head = { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' };
    const project = url.pathname.split('/')[3] ?? '';
    let answer: { status: number; body: unknown };
    if (url.pathname.endsWith('/programme')) { reads.push(url.pathname); answer = programmeAnswer(scenario, project); }
    else if (url.pathname.endsWith('/tree')) answer = { status: 200, body: treeResponse(tree) };
    else if (url.pathname.endsWith('/settings')) answer = { status: 200, body: { ok: true, settings: { rules: [], defaultBranches: {} } } };
    else if (url.pathname.endsWith('/file')) {
      answer = { status: 200, body: { ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: url.searchParams.get('section') ?? 'specs',
        path: url.searchParams.get('path') ?? SPEC, size: TEXT.length, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: TEXT,
        commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      } } };
    } else answer = { status: 404, body: { ok: false } };
    await route.fulfill({ status: answer.status, headers: head, body: JSON.stringify(answer.body) });
  });
  const { page } = app;
  await page.setViewportSize({ width: view.width, height: 1600 });
  await page.goto(`${server.origin}/programmes/prog-a`);
  await page.locator('.pw-docs .pw-fold').waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => {
    const t = document.querySelector('.pw-docs .pw-fold')?.textContent ?? '';
    return t !== '' && !t.includes('reading');
  }, undefined, { timeout: 60_000 });
  await page.locator('.pw-tree').waitFor({ timeout: 60_000 });
  return { app, page, reads };
}

interface Measured {
  readonly viewport: number; readonly pageScroll: number; readonly pageClient: number;
  readonly order: { goalsBottom: number; panelTop: number; panelBottom: number; workHeadTop: number };
  readonly head: { height: number; expanded: string | null; text: string };
  readonly overflow: string[];
  readonly links: { text: string; href: string; height: number; width: number; panelWidth: number }[];
  readonly groups: string[]; readonly words: string | null;
  readonly tree: { width: number; tracks: string };
}

/** One reading of the panel, the page and the tree, in the page. */
const measure = (page: Page): Promise<Measured> => page.evaluate(() => {
  const one = (sel: string): Element => {
    const found = document.querySelector(sel);
    if (found === null) throw new Error(`no ${sel}`);
    return found;
  };
  const panel = one('.pw-docs');
  const head = one('.pw-docs .pw-fold') as HTMLElement;
  const pr = panel.getBoundingClientRect();
  const overflow: string[] = [];
  for (const el of panel.querySelectorAll<HTMLElement>('*')) {
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') overflow.push(el.className || el.tagName);
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > pr.right + 1 || r.left < pr.left - 1)) overflow.push(`${el.className || el.tagName} outside the panel`);
  }
  const row = document.querySelector('.wk-row[data-ticket="t-2"]');
  return {
    viewport: window.innerWidth, pageScroll: document.documentElement.scrollWidth, pageClient: document.documentElement.clientWidth,
    order: {
      goalsBottom: one('.pg-goals').getBoundingClientRect().bottom, panelTop: pr.top, panelBottom: pr.bottom,
      workHeadTop: one('.pw-work-head').getBoundingClientRect().top,
    },
    head: { height: head.getBoundingClientRect().height, expanded: head.getAttribute('aria-expanded'), text: head.textContent ?? '' },
    overflow,
    links: [...panel.querySelectorAll<HTMLAnchorElement>('a')].map((a) => ({
      text: a.textContent ?? '', href: a.getAttribute('href') ?? '', height: a.getBoundingClientRect().height, width: a.getBoundingClientRect().width,
      panelWidth: pr.width,
    })),
    groups: [...panel.querySelectorAll('[data-group]')].map((g) => g.getAttribute('data-group') ?? ''),
    words: panel.querySelector('.pw-docs-note')?.textContent ?? null,
    tree: { width: one('.pw-tree').getBoundingClientRect().width, tracks: row === null ? '' : getComputedStyle(row).gridTemplateColumns },
  };
});

for (const skin of SKINS) {
  for (const width of WIDTHS) {
    const view: AppView = { width, skin, theme: 'light' };
    describe(`the key documents panel, ${named(view)}`, () => {
      for (const scenario of SCENARIOS) {
        it(`${scenario}: folded, then open, in its place, at the tap floor, with no sideways scroll`, async () => {
          const { app, page, reads } = await open(view, scenario);
          try {
            const at = `${named(view)}, ${scenario}`;
            const folded = await measure(page);
            expect(folded.head.expanded, `${at}: folded on arrival`).toBe('false');
            expect(folded.head.text, `${at}: the head`).toContain('Documents');
            expect(folded.head.text, `${at}: the count`).toContain(EXPECT[scenario].count);
            expect(folded.head.height, `${at}: the head at the tap floor`).toBeGreaterThanOrEqual(TAP);
            expect(folded.order.goalsBottom, `${at}: under the goals`).toBeLessThanOrEqual(folded.order.panelTop + 1);
            expect(folded.order.panelBottom, `${at}: above the tree's heading`).toBeLessThanOrEqual(folded.order.workHeadTop + 1);
            expect(folded.pageScroll, `${at}: no sideways scroll, folded`).toBeLessThanOrEqual(folded.pageClient);
            expect(folded.links, `${at}: no link while folded`).toEqual([]);
            expect(reads, `${at}: the reads`).toEqual(scenario === 'elsewhere'
              ? ['/api/docs/project-a/programme', '/api/docs/project-b/programme'] : ['/api/docs/project-a/programme']);

            await page.locator('.pw-docs .pw-fold').click();
            const opened = await measure(page);
            expect(opened.head.expanded, `${at}: open`).toBe('true');
            expect(opened.pageScroll, `${at}: no sideways scroll, open`).toBeLessThanOrEqual(opened.pageClient);
            expect(opened.overflow, `${at}: nothing wider than its box`).toEqual([]);
            expect(opened.order.panelBottom, `${at}: still above the tree's heading`).toBeLessThanOrEqual(opened.order.workHeadTop + 1);
            expect(opened.tree, `${at}: the tree is not moved sideways by the panel`).toEqual(folded.tree);
            for (const l of opened.links) {
              expect(l.height, `${at}: ${l.text} at the tap floor`).toBeGreaterThanOrEqual(TAP);
              expect(l.width, `${at}: ${l.text} inside the panel`).toBeLessThanOrEqual(l.panelWidth);
            }
            if (scenario === 'keys' || scenario === 'elsewhere') {
              const p = scenario === 'keys' ? 'project-a' : 'project-b';
              expect(opened.groups, `${at}: the groups`).toEqual(['Specs', 'Plans']);
              expect(opened.links.map((l) => l.href), `${at}: the links`).toEqual([
                `/docs/${p}/specs/${SPEC}`, `/docs/${p}/specs/${LONG_SPEC}?ref=ws/${LONG}`, `/docs/${p}/programs/prog-a/`,
              ]);
              expect(opened.words, `${at}: no note`).toBeNull();
            } else {
              expect(opened.words, `${at}: the words`).toBe(EXPECT[scenario].words);
              expect(opened.links.map((l) => l.text), `${at}: See all only on an ok answer`)
                .toEqual(scenario === 'failed' ? [] : ['See all 5 documents']);
            }
            expect(app.errors, `${at}: no uncaught error`).toEqual([]);
          } finally {
            await app.ctx.close();
          }
        }, 120_000);
      }
    });
  }
}

describe('the keyboard, in both skins at 1280 px', () => {
  for (const skin of SKINS) {
    it(`${skin}: the head is one stop, Enter opens and folds it with the focus kept, and the links follow in order`, async () => {
      const { app, page } = await open({ width: 1280, skin, theme: 'light' }, 'keys');
      try {
        const head = page.locator('.pw-docs .pw-fold');
        await head.focus();
        await page.keyboard.press('Enter');
        expect(await head.getAttribute('aria-expanded')).toBe('true');
        expect(await page.evaluate(() => document.activeElement?.classList.contains('pw-fold') ?? false), 'focus stays on the head').toBe(true);
        const order: string[] = [];
        for (let i = 0; i < 3; i += 1) {
          await page.keyboard.press('Tab');
          order.push(await page.evaluate(() => document.activeElement?.textContent ?? ''));
        }
        expect(order).toEqual(['prog a design', LONG.replace(/-/g, ' '), 'See all 5 documents']);
        const ring = await page.evaluate(() => {
          const s = getComputedStyle(document.activeElement!);
          return s.outlineStyle !== 'none' || s.boxShadow !== 'none';
        });
        expect(ring, 'the focused link shows a focus mark').toBe(true);
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        expect(await page.evaluate(() => document.activeElement?.classList.contains('pw-fold') ?? false), 'back to the head').toBe(true);
        await page.keyboard.press('Enter');
        expect(await head.getAttribute('aria-expanded')).toBe('false');
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 120_000);
  }
});

describe('a page opened from the panel, in the compact drawer at 390 px', () => {
  const PANEL = '[data-sheet-stops]';
  /** The drawer's head: the breadcrumb's items, the title the drawer draws, and where each sits. */
  const drawerHead = (page: Page) => page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (root === null) throw new Error('no drawer');
    const crumbs = root.querySelector('.docs-crumbs');
    const title = root.querySelector('h1');
    const texts = [...root.querySelectorAll('.docs-crumbs *, h1, .docs-drawer-bar *')]
      .filter((e) => e.children.length === 0).map((e) => (e.textContent ?? '').trim()).filter((t) => t !== '');
    return {
      crumbs: crumbs === null ? null : { bottom: crumbs.getBoundingClientRect().bottom, items: [...crumbs.querySelectorAll('a, span')].map((e) => (e.textContent ?? '').trim()).filter((t) => t !== '') },
      title: title === null ? null : { top: title.getBoundingClientRect().top, text: (title.textContent ?? '').trim() },
      texts,
    };
  }, PANEL);

  for (const skin of SKINS) {
    it(`${skin}: See all opens the programme's list under its breadcrumb, with its proper title, the file name once at most`, async () => {
      const { app, page } = await open({ width: 390, skin, theme: 'light' }, 'keys');
      try {
        await page.locator('.pw-docs .pw-fold').click();
        await page.locator('.pw-docs a', { hasText: 'See all 5 documents' }).click();
        await page.locator(`${PANEL} .docs-programme h1`).waitFor({ timeout: 90_000 });
        await page.waitForTimeout(800);
        expect(new URL(page.url()).pathname, 'the screen stays').toBe('/programmes/prog-a');
        const m = await drawerHead(page);
        console.log(`DOCS-PANEL-DRAWER ${skin} list ${JSON.stringify(m)}`);
        expect(m.crumbs, 'a breadcrumb').not.toBeNull();
        expect(m.title, 'a title').not.toBeNull();
        expect(m.crumbs!.bottom, 'the breadcrumb above the title').toBeLessThanOrEqual(m.title!.top + 1);
        expect(m.texts.filter((t) => t === 'prog-a.md').length, 'the ledger file name at most once').toBeLessThanOrEqual(1);

        await page.keyboard.press('Escape');
        await page.locator(`${PANEL} .docs-programme`).waitFor({ state: 'detached', timeout: 30_000 });
        await page.locator('.pw-docs a', { hasText: 'prog a design' }).click();
        // A document renders in the reader's frame; the drawer's own head is the breadcrumb and its compact bar.
        await page.waitForFunction(() => document.querySelector('.docs-drawer .docs-reader iframe') !== null, undefined, { timeout: 90_000 });
        await page.waitForTimeout(800);
        const spec = await page.evaluate(([sel, file]) => {
          const p = document.querySelector(sel)!;
          const shown: string[] = [];
          const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
            if (!(n.textContent ?? '').includes(file)) continue;
            const el = n.parentElement!;
            const r = el.getBoundingClientRect();
            if (r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden') shown.push(el.className || el.tagName.toLowerCase());
          }
          const crumbs = p.querySelector('.docs-crumbs');
          const bar = p.querySelector('.docs-compact-bar > .docs-title, .docs-compact-bar > .docs-compact-label');
          return {
            shown, crumbsBottom: crumbs === null ? null : crumbs.getBoundingClientRect().bottom,
            title: bar === null ? null : { top: bar.getBoundingClientRect().top, text: (bar.textContent ?? '').trim() },
          };
        }, [PANEL, SPEC] as const);
        console.log(`DOCS-PANEL-DRAWER ${skin} spec ${JSON.stringify(spec)}`);
        expect(spec.shown.length, 'the file name at most once').toBeLessThanOrEqual(1);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }
});
