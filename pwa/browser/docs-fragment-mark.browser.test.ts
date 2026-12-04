// Wave 97's arrival mark (native Docs reader, run 4918), in a real Chrome over the production build. STEP 0: a measurement
// probe, printed as `MARK-PROBE` lines; no assertion yet. It reads, at a desk width and a phone width, on the Docs page and in
// the session drawer, in the reader frame and in the plain view, where an arrival at a fragment lands and whether anything is
// marked: a heading's own id, and a comment anchor (`<!-- id:key -->`) on its own line directly under a heading.
//
// Names are neutral: the repository is public.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { SKINS } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const BLOB = 'b'.repeat(40);
const SPEC = 'goals.md';
/** Thirty goals, each a heading with a comment anchor on its own line directly under it, a few paragraphs each, a same-page
 *  link to a later goal, and a footnote at the end (the plain view's one id). */
const DOC = '# Goals\n\nIntro. Read the note.[^1]\n\n'
  + Array.from({ length: 30 }, (_, i) => `## Goal ${i}\n<!-- id:g-${i} -->\n\n`
    + 'A paragraph of the goal, long enough to take a few lines at a phone width. '.repeat(3) + '\n\n'
    + `See [goal ${(i + 10) % 30}](#g-${(i + 10) % 30}) and [heading ${(i + 10) % 30}](#goal-${(i + 10) % 30}).\n\n`).join('')
  + 'The last line.\n\n[^1]: The note, at the end.\n';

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
const drawerFixture = (fragment: string): AppFixture => ({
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
      { kind: 'assistant', uuid: 'a-link', ts: TS, text: `The goal: [the goal link](/docs/project-a/specs/${SPEC}?ref=ws/one#${fragment}) is here.` },
    ])],
  },
});

let browser: Browser;
let server: DistServer;
beforeAll(async () => {
  server = await serveDist(sharedDist());
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

async function routeDocs(app: OpenedApp, section: string): Promise<void> {
  const size = Buffer.byteLength(DOC);
  const tree = treeOk({ entries: [entry(section, SPEC, { committed: { kind: 'file', blob: BLOB, size } })] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    const payload = url.pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section, path: SPEC,
        size, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    };
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
}

/** Every 100 ms for 3 s, in `where` (the frame or the page): the scroll, the heading's and the anchor's top, and every element
 *  carrying `flash` or a class with `mark` in it, with its tag and id. */
const SAMPLE = `(async ({ n }) => {
  const out = [];
  const se = () => document.querySelector('[data-sheet-stops] .sheet-body') ?? document.scrollingElement;
  for (let k = 0; k < 30; k += 1) {
    const h = document.getElementById('goal-' + n);
    const a = document.getElementById('g-' + n);
    const marked = [...document.querySelectorAll('.flash, [class*="mark"]')].filter((e) => !e.classList.contains('h-mark'))
      .map((e) => e.tagName.toLowerCase() + '#' + (e.id || '') + '.' + String(e.className).slice(0, 40));
    out.push({ t: k * 100, y: Math.round(se()?.scrollTop ?? -1), h: h ? Math.round(h.getBoundingClientRect().top) : null,
      a: a ? Math.round(a.getBoundingClientRect().top) : null, aTag: a ? a.tagName.toLowerCase() + '.' + a.className : null,
      aPrev: a?.previousElementSibling ? a.previousElementSibling.tagName.toLowerCase() + '#' + a.previousElementSibling.id : null,
      inner: innerHeight, marked, focus: document.activeElement ? document.activeElement.tagName.toLowerCase() + '#' + document.activeElement.id : null });
    await new Promise((r) => setTimeout(r, 100));
  }
  return out;
})`;

/** STEP 0 only: each reading is appended to the probe file in this run's temp root, so a passing case's reading is kept. */
function note(label: string, o: object): void {
  appendFileSync(join(process.env['TMPDIR'] ?? '.', 'w97-probe.jsonl'), `MARK-PROBE ${label} ${JSON.stringify(o)}\n`);
}

function summarize(label: string, rows: readonly { t: number; y: number; h: number | null; a: number | null; marked: string[] }[], extra: object = {}): void {
  const first = rows[0]!;
  const last = rows.at(-1)!;
  const markedAt = rows.filter((r) => r.marked.length > 0).map((r) => r.t);
  note(label, ({
    ...extra, first: { y: first.y, h: first.h, a: first.a, aTag: (first as { aTag?: unknown }).aTag, aPrev: (first as { aPrev?: unknown }).aPrev, inner: (first as { inner?: unknown }).inner },
    last: { y: last.y, h: last.h, a: last.a, focus: (last as { focus?: unknown }).focus },
    markedFrom: markedAt[0] ?? null, markedTo: markedAt.at(-1) ?? null, marks: [...new Set(rows.flatMap((r) => r.marked))],
  }));
}

async function frameOf(page: Page, scope: string): Promise<Frame> {
  const loc = page.locator(`${scope} .docs-reader iframe`).first();
  await loc.waitFor({ timeout: 90_000 });
  const frame = await (await loc.elementHandle())?.contentFrame();
  if (!frame) throw new Error('reader frame absent');
  await frame.waitForFunction(() => document.getElementById('g-0') !== null || document.getElementById('goal-0') !== null, undefined, { timeout: 90_000 });
  return frame;
}

const VIEWS = [{ width: 1280, name: 'desk' }, { width: 390, name: 'phone' }] as const;

describe('STEP 0 probe: where an arrival at a fragment lands, and whether anything is marked', () => {
  for (const v of VIEWS) {
    for (const frag of ['goal-20', 'g-20']) {
      it(`page, frame, direct load at #${frag}, ${v.name}`, async () => {
        const app = await openApp(browser, { width: v.width, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
        try {
          await routeDocs(app, 'specs');
          await app.page.goto(`${server.origin}/docs/project-a/specs/${SPEC}#${frag}`, { waitUntil: 'domcontentloaded' });
          const frame = await frameOf(app.page, '');
          const rows = await frame.evaluate(`${SAMPLE}({ n: 20 })`) as Parameters<typeof summarize>[1];
          summarize(`page-frame-load ${frag} ${v.name}`, rows, { errors: app.errors.length });
          // A same-page link in the frame, to goal 0 (from goal 20's "See goal 0"), as the reader clicks it.
          const link = frame.locator(`p a[href="#${frag.startsWith('g-') ? 'g-0' : 'goal-0'}"]`).first();
          await link.click();
          const rows2 = await frame.evaluate(`${SAMPLE}({ n: 0 })`) as Parameters<typeof summarize>[1];
          summarize(`page-frame-samepage ${frag} ${v.name}`, rows2, { url: app.page.url().replace(server.origin, '') });
          // Back: the place the link left.
          await app.page.goBack();
          const rows3 = await frame.evaluate(`${SAMPLE}({ n: 20 })`) as Parameters<typeof summarize>[1];
          summarize(`page-frame-back ${frag} ${v.name}`, rows3, { url: app.page.url().replace(server.origin, '') });
        } finally {
          await app.ctx.close();
        }
      }, 180_000);

      it(`page, plain view (no worker), direct load at #${frag}, ${v.name}`, async () => {
        const app = await openApp(browser, { width: v.width, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
        try {
          await app.ctx.addInitScript('delete window.Worker;');
          await routeDocs(app, 'specs');
          await app.page.goto(`${server.origin}/docs/project-a/specs/${SPEC}#${frag}`, { waitUntil: 'domcontentloaded' });
          try {
            await app.page.locator('article.doc-body').first().waitFor({ timeout: 30_000 });
          } catch {
            note(`page-plain-load ${frag} ${v.name} NO-ARTICLE`, { body: (await app.page.evaluate(() => document.body.innerText)).slice(0, 600), errors: app.errors });
            return;
          }
          await app.page.waitForTimeout(300);
          const rows = await app.page.evaluate(`${SAMPLE}({ n: 20 })`) as Parameters<typeof summarize>[1];
          const ids = await app.page.evaluate(() => [...document.querySelectorAll('.docs-screen article [id]')].map((e) => e.tagName.toLowerCase() + '#' + e.id).slice(0, 8));
          const literal = await app.page.evaluate(() => (document.querySelector('.docs-screen article')?.textContent ?? '').includes('id:g-20'));
          summarize(`page-plain-load ${frag} ${v.name}`, rows, { ids, commentShownAsText: literal, frames: await app.page.locator('.docs-reader iframe').count() });
        } finally {
          await app.ctx.close();
        }
      }, 180_000);

      it(`drawer, frame, a session link at #${frag}, ${v.name}`, async () => {
        const app = await openApp(browser, { width: v.width, skin: SKINS[0]!.id, theme: 'light' }, drawerFixture(frag));
        try {
          await routeDocs(app, 'specs');
          await app.page.goto(`${server.origin}/s/${SID}`);
          const link = app.page.locator('.msg-assist a', { hasText: 'the goal link' });
          await link.waitFor({ timeout: 30_000 });
          await link.click();
          const frame = await frameOf(app.page, '[data-sheet-stops]');
          const rows = await frame.evaluate(`${SAMPLE}({ n: 20 })`) as Parameters<typeof summarize>[1];
          summarize(`drawer-frame-link ${frag} ${v.name}`, rows, { errors: app.errors.length });
        } finally {
          await app.ctx.close();
        }
      }, 180_000);
    }
  }
});
