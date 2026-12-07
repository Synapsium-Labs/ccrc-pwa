// The place a Docs fragment names, marked on arrival (native Docs reader wave 97, run 4918; plan
// `docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md`), in a real Chrome over the production build. jsdom draws no
// frame, no layout and no animation, so where an arrival lands, what the reader sees marked and for how long, and what a mark
// leaves behind are measured here and nowhere else.
//
// What is asserted, at a desk width (1280) and a phone width (390):
//  - The reader frame, on the Docs page and in the session drawer: an arrival at a comment anchor under a heading lands on the
//    heading (the window's top, never above it: D-9348), and the library's flash shows on the heading and goes by itself; a
//    heading id is flashed where it lands; the scroll does not move while the flash shows; no focus is taken, the address keeps
//    the fragment as written and no history entry is added. CONTROL: a fragment that names nothing flashes nothing.
//  - The plain view (a browser with no worker, a short document): the place is tinted with the accent tint and the tint goes by
//    itself; under reduced motion it shows with no fade; print draws none; a same-page link marks the place it scrolls to.
//  - Desk only: the stored reading place after the flash is the arrival's own (a load with no fragment returns there); reduced
//    motion in the frame shows no mark (the known limit, D-9347); the page's Back to an arrival's place marks nothing (the
//    drawer's Previous re-arrives and marks, ruled in review 4954 F2, pinned in jsdom on the screen's arrival path); a same-page link
//    inside the frame to an anchor flashes the anchor's empty span and leaves its heading above the window (a limit of this wave);
//    a document above the render gate marks a heading in its part, and an anchor there opens the first part, as before.
//
// Names are neutral: the repository is public.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-fragment-mark.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { SKINS } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS, type DocSectionSlug } from '../../shared/docs';
import { FRAGMENT_MARK_MS } from '../src/docs/fragmentMark';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const BLOB = 'b'.repeat(40);
const SECTION: DocSectionSlug = 'specs';
const SPEC = 'goals.md';
const SMALL = 'notes.md';
const LARGE = 'large.md';

/** Thirty goals, each a heading with a comment anchor on its own line directly under it, a paragraph, and same-page links to
 *  a later goal's anchor and heading; a lone anchor before the last paragraph. */
const DOC = '# Goals\n\nIntro.\n\n'
  + Array.from({ length: 30 }, (_, i) => `## Goal ${i}\n<!-- id:g-${i} -->\n\n`
    + 'A paragraph of the goal, long enough to take a few lines at a phone width. '.repeat(3) + '\n\n'
    + `See [goal ${(i + 10) % 30}](#g-${(i + 10) % 30}) and [heading ${(i + 10) % 30}](#goal-${(i + 10) % 30}).\n\n`).join('')
  + '<!-- id:lone -->\n\nThe last line.\n';
/** A short document (the plain view parses one of at most 4096 bytes on the main thread when the browser has no worker): its
 *  ids are the pipeline's own, the footnotes, far below a same-page link to each. */
const NOTES = '# Notes\n\nOne.[^1] [to the note](#user-content-fn-1)\n\n'
  + Array.from({ length: 30 }, (_, i) => `Line ${i} of the notes.\n\n`).join('') + '[^1]: The note, at the end.\n';
/** Above the render gate, so it is read in parts, each its own frame: goals of about 24 KiB each. */
const LARGE_TEXT = '# Large\n\n' + Array.from({ length: 30 }, (_, i) => `## Goal ${i}\n<!-- id:g-${i} -->\n\n`
  + `${'A paragraph of the goal that makes the document long. '.repeat(40)}\n\n`.repeat(11)).join('');
const TEXTS: Readonly<Record<string, string>> = { [SPEC]: DOC, [SMALL]: NOTES, [LARGE]: LARGE_TEXT };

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
/** A session whose transcript holds one written Docs link, to `doc` at `fragment`. */
const sessionWith = (doc: string, fragment: string): AppFixture => ({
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
  socketFrames: {
    [`/ws/session/${SID}`]: [backlogFrame([
      { kind: 'assistant', uuid: 'a-link', ts: TS, text: `The goal: [the goal link](/docs/project-a/${SECTION}/${doc}?ref=ws/one#${fragment}) is here.` },
    ])],
  },
});

let browser: Browser;
let server: DistServer;
let dist: string;
beforeAll(async () => {
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** Answers the Docs routes from `TEXTS`, by the path the request names. */
async function routeDocs(app: OpenedApp): Promise<void> {
  const tree = treeOk({
    entries: Object.entries(TEXTS).map(([n, t]) => entry(SECTION, n, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(t) } })),
  });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/tree')) {
      await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(treeResponse(tree)) });
      return;
    }
    const path = url.searchParams.get('path') ?? decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));
    const text = TEXTS[path] ?? DOC;
    const show = {
      v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path,
      size: Buffer.byteLength(text), sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
    };
    await route.fulfill({
      status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ ok: true, contentClass: 'markdown', from: 'ccd', show }),
    });
  });
}

type Width = 1280 | 390;
const WIDTHS: readonly Width[] = [1280, 390];

async function openPage(width: Width, doc: string, fragment: string, o: { noWorker?: boolean; reducedMotion?: boolean } = {}): Promise<OpenedApp> {
  const app = await openApp(browser, { width, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  if (o.noWorker === true) await app.ctx.addInitScript('delete window.Worker;');
  if (o.reducedMotion === true) await app.page.emulateMedia({ reducedMotion: 'reduce' });
  await routeDocs(app);
  await app.page.goto(`${server.origin}/docs/project-a/${SECTION}/${doc}${fragment === '' ? '' : `#${fragment}`}`, { waitUntil: 'domcontentloaded' });
  return app;
}

/** The content of the reader frame that is there once its document shows. A frame replaced between the locate and the read
 *  (an iframe with no content yet, or one detached while it is waited on) is located again, until one stands (review 5001). */
async function readerFrame(page: Page, scope: string): Promise<Frame> {
  const loc = page.locator(`${scope} .docs-reader iframe`.trim()).first();
  const deadline = Date.now() + 90_000;
  let last: unknown = null;
  while (Date.now() < deadline) {
    try {
      await loc.waitFor({ timeout: Math.max(1, deadline - Date.now()) });
      const frame = await (await loc.elementHandle({ timeout: 5_000 }))?.contentFrame();
      if (frame && !frame.isDetached()) {
        await frame.waitForFunction(() => document.querySelector('h1, h2') !== null, undefined, { timeout: 5_000 });
        if (!frame.isDetached()) return frame;
      }
    } catch (error) {
      last = error;
    }
    await page.waitForTimeout(100);
  }
  throw new Error(`the reader frame is absent: ${String(last)}`);
}

interface Sample {
  readonly t: number;
  readonly y: number;
  readonly top: Readonly<Record<string, number | null>>;
  readonly flashed: readonly string[];
  readonly focus: string;
}

/** Every 100 ms for `ms`, in the frame or the page: the scroll, the tops of `ids`, the elements carrying the library's `flash`
 *  (in the frame) or the arrival mark (in the page), and the focused element. */
async function watch(where: Frame | Page, ids: readonly string[], ms: number, scroller: string | null = null): Promise<Sample[]> {
  return where.evaluate(async ({ ids, ms, scroller }) => {
    const out: Sample[] = [];
    const se = (): Element | null => (scroller === null ? document.scrollingElement : document.querySelector(scroller));
    const t0 = performance.now();
    for (;;) {
      const t = Math.round(performance.now() - t0);
      const top: Record<string, number | null> = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        top[id] = el === null ? null : Math.round(el.getBoundingClientRect().top);
      }
      out.push({
        t, y: Math.round(se()?.scrollTop ?? -1), top,
        flashed: [...document.querySelectorAll('.flash, [data-arrival-mark]')].map((e) => `${e.tagName.toLowerCase()}#${e.id}`),
        focus: `${document.activeElement?.tagName.toLowerCase() ?? ''}#${document.activeElement?.id ?? ''}`,
      });
      if (t >= ms) return out;
      await new Promise((r) => setTimeout(r, 100));
    }
  }, { ids, ms, scroller }) as Promise<Sample[]>;
}

/** The times (from the first sample) at which `key` was flashed or marked. */
const flashedAt = (samples: readonly Sample[], key: string): number[] => samples.filter((s) => s.flashed.includes(key)).map((s) => s.t);

/** What an arrival in the frame must look like: `heading` at the window's top (at or just under the frame's bar), flashed at once
 *  and gone by itself, the scroll still, no focus taken. */
function expectFrameArrival(samples: readonly Sample[], heading: string, where: string): void {
  const first = samples[0]!;
  const top = first.top[heading];
  expect(top, `${where}: the heading is drawn`).not.toBeNull();
  expect(top!, `${where}: the heading is at the window's top, not above it (D-9348)`).toBeGreaterThanOrEqual(0);
  expect(top!, `${where}: the heading is at the window's top`).toBeLessThan(120);
  const on = flashedAt(samples, `h2#${heading}`);
  expect(on[0], `${where}: the heading is flashed on arrival`).toBeLessThanOrEqual(300);
  expect(on.at(-1)!, `${where}: the flash goes by itself`).toBeLessThan(FRAGMENT_MARK_MS + 300);
  expect(samples.at(-1)!.flashed, `${where}: nothing is left flashed`).toEqual([]);
  expect(new Set(samples.map((s) => s.y)).size, `${where}: the scroll does not move while the flash shows`).toBe(1);
  expect(new Set(samples.map((s) => s.focus)), `${where}: no focus is taken`).toEqual(new Set(['body#']));
}

describe('the reader frame on the Docs page', () => {
  for (const width of WIDTHS) {
    it(`an arrival at a comment anchor lands on its heading and flashes it, ${width}`, async () => {
      const app = await openPage(width, SPEC, 'g-20');
      try {
        const frame = await readerFrame(app.page, '');
        const length = await app.page.evaluate(() => history.length);
        const samples = await watch(frame, ['goal-20', 'g-20'], 2600);
        expectFrameArrival(samples, 'goal-20', `page ${width}`);
        expect(flashedAt(samples, 'span#g-20'), 'the anchor\'s empty span is not flashed').toEqual([]);
        expect(new URL(app.page.url()).hash, 'the address keeps the fragment as written').toBe('#g-20');
        expect(await app.page.evaluate(() => history.length), 'no history entry').toBe(length);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);

    it(`an arrival at a heading id is flashed where it lands, ${width}`, async () => {
      const app = await openPage(width, SPEC, 'goal-20');
      try {
        const samples = await watch(await readerFrame(app.page, ''), ['goal-20'], 2600);
        expectFrameArrival(samples, 'goal-20', `page ${width}`);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }

  it('CONTROL: a fragment that names nothing flashes nothing and scrolls nothing', async () => {
    const app = await openPage(1280, SPEC, 'no-such-place');
    try {
      const samples = await watch(await readerFrame(app.page, ''), [], 1200);
      expect(samples.flatMap((s) => s.flashed)).toEqual([]);
      expect(samples.every((s) => s.y === 0)).toBe(true);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('the stored reading place after the flash is the arrival\'s own: a load with no fragment returns to the heading', async () => {
    const app = await openPage(1280, SPEC, 'g-20');
    try {
      await watch(await readerFrame(app.page, ''), [], 2600);
      await app.page.goto(`${server.origin}/docs/project-a/${SECTION}/${SPEC}`, { waitUntil: 'domcontentloaded' });
      const again = await watch(await readerFrame(app.page, ''), ['goal-20'], 600);
      const top = again.at(-1)!.top['goal-20']!;
      expect(top, 'the place kept is the heading the arrival landed on').toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(120);
      expect(again.flatMap((s) => s.flashed), 'a return to a kept place is not an arrival: nothing is flashed').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('reduced motion: the frame shows no mark (the known limit, D-9347), and the arrival still lands on the heading', async () => {
    const app = await openPage(1280, SPEC, 'g-20', { reducedMotion: true });
    try {
      const frame = await readerFrame(app.page, '');
      const samples = await watch(frame, ['goal-20'], 400);
      expect(samples[0]!.top['goal-20']!, 'the heading is at the window\'s top, not above it').toBeGreaterThanOrEqual(0);
      expect(samples[0]!.top['goal-20']!, 'the heading is at the window\'s top: the arrival landed').toBeLessThan(120);
      const ground = await frame.evaluate(() => getComputedStyle(document.getElementById('goal-20')!).backgroundColor);
      expect(ground, 'the library\'s sheet stops its flash, which is an animation only').toBe('rgba(0, 0, 0, 0)');
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('the page\'s Back to an arrival\'s place restores it and marks nothing', async () => {
    const app = await openPage(1280, SPEC, 'goal-20');
    try {
      const frame = await readerFrame(app.page, '');
      await watch(frame, [], 2600);
      await frame.locator('p a[href="#goal-0"]').first().click();
      await watch(frame, [], 2600);
      await app.page.goBack();
      const back = await watch(frame, ['goal-20'], 1200);
      expect(back.at(-1)!.top['goal-20']!, 'the place is restored, not above the window').toBeGreaterThanOrEqual(0);
      expect(back.at(-1)!.top['goal-20']!, 'the place is restored: the heading is at the window\'s top').toBeLessThan(120);
      expect(back.flatMap((s) => s.flashed), 'nothing is marked on Previous').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('a limit of this wave: a same-page link inside the frame to an anchor flashes the anchor\'s empty span, its heading stays above', async () => {
    const app = await openPage(1280, SPEC, 'goal-20');
    try {
      const frame = await readerFrame(app.page, '');
      await watch(frame, [], 2600);
      await frame.locator('p a[href="#g-0"]').first().click();
      const samples = await watch(frame, ['goal-0', 'g-0'], 600);
      expect(flashedAt(samples, 'span#g-0').length, 'the library flashes the span it jumped to').toBeGreaterThan(0);
      expect(samples.at(-1)!.top['goal-0']!, 'the heading sits above the window (the library\'s jump; a follow-up)').toBeLessThan(0);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('above the render gate: a heading in a later part is flashed in that part; an anchor there opens the first part, as before', async () => {
    expect(Buffer.byteLength(LARGE_TEXT)).toBeGreaterThan(DOCS_RENDER_GATE_BYTES);
    const heading = await openPage(1280, LARGE, 'goal-25');
    try {
      const samples = await watch(await readerFrame(heading.page, ''), ['goal-25'], 2600);
      expectFrameArrival(samples, 'goal-25', 'a later part');
    } finally {
      await heading.ctx.close();
    }
    const anchor = await openPage(1280, LARGE, 'g-25');
    try {
      const frame = await readerFrame(anchor.page, '');
      const samples = await watch(frame, ['goal-0', 'goal-25'], 1200);
      expect(samples[0]!.top['goal-25'], 'parts are placed by heading ids: the anchor\'s part is not opened').toBeNull();
      expect(samples.flatMap((s) => s.flashed)).toEqual([]);
    } finally {
      await anchor.ctx.close();
    }
  }, 300_000);
});

describe('the reader frame in the session drawer', () => {
  for (const width of WIDTHS) {
    it(`a session link at a comment anchor opens the drawer on its heading and flashes it, ${width}`, async () => {
      const app = await openApp(browser, { width, skin: SKINS[0]!.id, theme: 'light' }, sessionWith(SPEC, 'g-20'));
      try {
        await routeDocs(app);
        await app.page.goto(`${server.origin}/s/${SID}`);
        const link = app.page.locator('.msg-assist a', { hasText: 'the goal link' });
        await link.waitFor({ timeout: 30_000 });
        const at = app.page.url();
        await link.click();
        const samples = await watch(await readerFrame(app.page, '[data-sheet-stops]'), ['goal-20', 'g-20'], 2600);
        expectFrameArrival(samples, 'goal-20', `drawer ${width}`);
        expect(app.page.url(), 'the session\'s address is not moved').toBe(at);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);

    it(`the plain view (no worker): a session link at a note tints it in the drawer, and the tint goes by itself, ${width}`, async () => {
      const app = await openApp(browser, { width, skin: SKINS[0]!.id, theme: 'light' }, sessionWith(SMALL, 'user-content-fn-1'));
      try {
        await app.ctx.addInitScript('delete window.Worker;');
        await routeDocs(app);
        await app.page.goto(`${server.origin}/s/${SID}`);
        const link = app.page.locator('.msg-assist a', { hasText: 'the goal link' });
        await link.waitFor({ timeout: 30_000 });
        const at = app.page.url();
        await link.click();
        await app.page.locator('[data-sheet-stops] article.doc-body').first().waitFor({ timeout: 60_000 });
        const samples = await watch(app.page, ['user-content-fn-1'], 2600);
        const on = flashedAt(samples, 'li#user-content-fn-1');
        expect(on[0], 'marked at once').toBeLessThanOrEqual(300);
        expect(on.at(-1)!, 'gone by itself').toBeLessThan(FRAGMENT_MARK_MS + 300);
        expect(app.page.url(), 'the session\'s address is not moved').toBe(at);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }
});

/** The plain view's marked element, its computed ground and the accent tint of the page. */
const plainMark = (page: Page): Promise<{ marked: string[]; ground: string | null; tint: string; animation: string | null }> => page.evaluate(() => {
  const el = document.querySelector('[data-arrival-mark]');
  const probe = document.createElement('i');
  probe.style.backgroundColor = 'var(--accent-tint)';
  document.body.append(probe);
  const tint = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return {
    marked: [...document.querySelectorAll('[data-arrival-mark]')].map((e) => e.id),
    ground: el === null ? null : getComputedStyle(el).backgroundColor,
    tint,
    animation: el === null ? null : getComputedStyle(el).animationName,
  };
});

describe('the plain view (a browser with no worker)', () => {
  for (const width of WIDTHS) {
    it(`a direct load is tinted at its place, with the accent tint, and the tint goes by itself, ${width}`, async () => {
      const app = await openPage(width, SMALL, 'user-content-fn-1', { noWorker: true });
      try {
        await app.page.locator('article.doc-body').first().waitFor({ timeout: 60_000 });
        const samples = await watch(app.page, ['user-content-fn-1'], 2600);
        const on = flashedAt(samples, 'li#user-content-fn-1');
        expect(on[0], 'marked at once').toBeLessThanOrEqual(300);
        expect(on.at(-1)!, 'gone by itself').toBeLessThan(FRAGMENT_MARK_MS + 300);
        expect(samples.at(-1)!.flashed).toEqual([]);
        expect(samples[0]!.top['user-content-fn-1']!, 'scrolled into view, as before').toBeLessThan(width === 390 ? 844 : 900);
        expect(new Set(samples.map((s) => s.focus)).size, 'no focus is taken').toBe(1);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    }, 180_000);
  }

  it('the mark is the accent tint; under reduced motion it stands with no fade; print draws none', async () => {
    const app = await openPage(1280, SMALL, 'user-content-fn-1', { noWorker: true });
    try {
      await app.page.locator('[data-arrival-mark]').waitFor({ timeout: 60_000 });
      const shown = await plainMark(app.page);
      expect(shown.marked).toEqual(['user-content-fn-1']);
      expect(shown.animation, 'it fades out over its span').toBe('docs-arrival-mark');
      await app.page.emulateMedia({ media: 'print' });
      expect((await plainMark(app.page)).ground, 'print draws no mark').toBe('rgba(0, 0, 0, 0)');
    } finally {
      await app.ctx.close();
    }
    const still = await openPage(1280, SMALL, 'user-content-fn-1', { noWorker: true, reducedMotion: true });
    try {
      await still.page.locator('[data-arrival-mark]').waitFor({ timeout: 60_000 });
      const first = await plainMark(still.page);
      expect(first.animation, 'no fade under reduced motion').toBe('none');
      expect(first.ground, 'the accent tint stands').toBe(first.tint);
      await still.page.waitForTimeout(FRAGMENT_MARK_MS - 600);
      expect((await plainMark(still.page)).ground, 'still the tint, with no fade').toBe(first.tint);
      await still.page.waitForTimeout(900);
      expect((await plainMark(still.page)).marked, 'then gone, at once').toEqual([]);
    } finally {
      await still.ctx.close();
    }
  }, 240_000);

  it('a same-page link marks the place it scrolls to, and adds no history entry', async () => {
    const app = await openPage(1280, SMALL, '', { noWorker: true });
    try {
      const link = app.page.locator('article.doc-body a', { hasText: 'to the note' });
      await link.waitFor({ timeout: 60_000 });
      const length = await app.page.evaluate(() => history.length);
      await link.click();
      const samples = await watch(app.page, ['user-content-fn-1'], 600);
      expect(flashedAt(samples, 'li#user-content-fn-1')[0]).toBeLessThanOrEqual(200);
      expect(await app.page.evaluate(() => history.length)).toBe(length);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it('CONTROL: a fragment that names nothing marks nothing', async () => {
    const app = await openPage(1280, SMALL, 'no-such-place', { noWorker: true });
    try {
      await app.page.locator('article.doc-body').first().waitFor({ timeout: 60_000 });
      const samples = await watch(app.page, [], 800);
      expect(samples.flatMap((s) => s.flashed)).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});
