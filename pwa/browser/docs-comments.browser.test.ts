// Section comments SC4.4 (plan docs/superpowers/plans/2026-11-30-docs-section-comments.md, Task SC4.4; spec 2026-11-30 §3, §5,
// §10): the Comment action in a real Chrome, over the production build, with the four comment doors answered by a fake server.
// The reader opens at the explicit place (`#part-3`, the fragment the page was opened with), Page details shows Comment, the
// composer opens on that section with who receives it, a send is Queued and the list says so; `owner-changed` keeps the text;
// a document with no owner says why and opens nothing. Each case runs at 412 x 844, the phone the one bar is drawn at, and at a
// phone-born reader widened to 1280 (the one bar persists, so Page details stays reachable; a reader opened at a desk width has
// no Page details, the limit the pull request states). Fixture words only.
//
// Run: `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-comments.browser.test.ts )`,
// through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page, type Route } from 'playwright-core';
import { SKINS } from '@ccrc/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { DOC_COMMENT_REQUEST_ID_RE } from '../../shared/docComments';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SECTION = DOC_SECTION_SLUGS[0]!;
const BLOB = 'd'.repeat(40);
const NAME = 'comments.md';
const PATH = `/docs/demo/${SECTION}/${NAME}`;
const body = (i: number): string => Array.from({ length: 3 }, (_, j) => `Paragraph ${j + 1} of part ${i}.`).join('\n\n');
const DOC = '# Comments\n\nIntro.\n\n' + Array.from({ length: 5 }, (_, i) => `## Part ${i}\n\n${body(i)}\n\n`).join('');
/** The 1-based line of `## Part 3`, the section the reader is taken to. */
const PART3 = DOC.split('\n').indexOf('## Part 3') + 1;
const TEXT = 'A note on **this** part.';

type Phase = 'phone' | 'widened';
const PHASES: readonly Phase[] = ['phone', 'widened'];

let browser: Browser;
let dist: string;
let server: DistServer;
beforeAll(async () => {
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** What the fake comment doors answer, and what they were asked. */
interface Doors {
  destination: { status: number; body: unknown };
  send: { status: number; body: unknown };
  readonly asked: { destination: number; lists: number; sends: unknown[] };
  listed: unknown[];
}

const json = (route: Route, status: number, body: unknown): Promise<void> =>
  route.fulfill({ status, headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });

/** Opens the document at `#part-3` at 412 x 844, waits for the reader's one bar, and widens to 1280 for `widened`. */
async function open(doors: Doors, phase: Phase): Promise<OpenedApp> {
  const size = Buffer.byteLength(DOC);
  const tree = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size } })] });
  const app = await openApp(browser, { width: 412, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const pathname = new URL(route.request().url()).pathname;
    const payload = pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: NAME,
        size, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      },
    };
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
  await app.ctx.route((u) => u.pathname.startsWith('/api/doc-comments'), async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/api/doc-comments/destination') { doors.asked.destination += 1; await json(route, doors.destination.status, doors.destination.body); return; }
    if (u.pathname === '/api/doc-comments' && route.request().method() === 'POST') {
      doors.asked.sends.push(route.request().postDataJSON());
      await json(route, doors.send.status, doors.send.body);
      return;
    }
    if (u.pathname === '/api/doc-comments') { doors.asked.lists += 1; await json(route, 200, { ok: true, comments: doors.listed, more: false }); return; }
    await json(route, 404, { ok: false, error: 'not-found' });
  });
  await app.page.goto(`${server.origin}${PATH}#part-3`, { waitUntil: 'domcontentloaded' });
  await app.page.locator('.docs-head.docs-one-bar').waitFor({ timeout: 90_000 });
  if (phase === 'widened') {
    await app.page.setViewportSize({ width: 1280, height: 900 });
    await app.page.waitForFunction(() => innerWidth === 1280, undefined, { timeout: 10_000 });
    await app.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  return app;
}

/** Opens Page details from the one bar's title. */
async function pageDetails(page: Page): Promise<void> {
  await page.locator('.docs-one-bar .docs-title').click();
  await page.waitForFunction(() => document.querySelector('.docs-one-bar .docs-title')?.getAttribute('aria-expanded') === 'true');
}

const ROW = {
  id: 41, project: 'demo', pin: { kind: 'committed', commit: COMMIT_A, servedRef: 'refs/heads/main', section: SECTION, path: NAME },
  line: PART3, lineEnd: PART3, level: 2, label: 'Part 3', programme: 'programme-a', state: 'queued', at: Date.now(), readAt: null,
  answeredAt: null, erasedAt: null, text: TEXT, answer: null, sentTo: 'lane-a', coordinator: 'lane-a', programmeEnded: false,
};

function doors(): Doors {
  return {
    destination: { status: 200, body: { ok: true, programme: 'programme-a', coordinator: 'lane-a' } },
    send: { status: 200, body: { ok: true, id: 41, programme: 'programme-a', sentTo: 'lane-a', at: Date.now(), replay: false } },
    asked: { destination: 0, lists: 0, sends: [] },
    listed: [],
  };
}

describe('SC4.4: a section comment from the page reader, in a real Chrome', () => {
  it.each(PHASES)('%s: taken to a section, Comment shows who receives it, the send is Queued and listed', async (phase) => {
    const d = doors();
    const app = await open(d, phase);
    try {
      const page = app.page;
      await pageDetails(page);
      const comment = page.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      expect(d.asked.destination, 'the destination is asked before the composer opens').toBeGreaterThan(0);
      await comment.click();
      await page.getByText('Comment on this section').waitFor({ timeout: 30_000 });
      const select = page.getByLabel('Section', { exact: true });
      await expect.poll(() => select.inputValue(), { timeout: 60_000 }).toBe(`${PART3}-${PART3}`);
      expect(await select.locator('option:checked').textContent()).toBe('Part 3');
      await page.getByText('coordinator of programme-a (session lane-a)').waitFor();
      await page.getByPlaceholder('Plain text. 2000 characters at most.').fill(TEXT);
      d.listed = [ROW];
      await page.getByRole('button', { name: 'Send' }).click();
      await page.getByText('Queued: sent to lane-a.').waitFor({ timeout: 30_000 });
      expect(d.asked.sends).toHaveLength(1);
      const sent = d.asked.sends[0] as { requestId: string; project: string; section: unknown; expect: unknown; text: string; pin: { kind: string } };
      expect(sent.requestId).toMatch(DOC_COMMENT_REQUEST_ID_RE);
      expect(sent.project).toBe('demo');
      expect(sent.pin.kind).toBe('committed');
      expect(sent.section).toEqual({ line: PART3, lineEnd: PART3, level: 2 });
      expect(sent.expect).toEqual({ programme: 'programme-a', coordinator: 'lane-a' });
      expect(sent.text).toBe(TEXT);
      await page.keyboard.press('Escape');
      const panel = page.locator('.docs-more-panel');
      await panel.getByText('Comments from this console').waitFor({ timeout: 30_000 });
      expect(await panel.getByText('Queued', { exact: true }).count()).toBe(1);
      expect(await panel.getByText(TEXT, { exact: true }).count(), 'the comment is drawn as typed, not as Markdown').toBe(1);
      expect(await panel.locator('strong').count()).toBe(0);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it.each(PHASES)('%s: owner-changed keeps the text, says nothing was sent and asks the destination again', async (phase) => {
    const d = doors();
    d.send = { status: 409, body: { ok: false, error: 'owner-changed' } };
    const app = await open(d, phase);
    try {
      const page = app.page;
      await pageDetails(page);
      const comment = page.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      const select = page.getByLabel('Section', { exact: true });
      await expect.poll(() => select.inputValue(), { timeout: 60_000 }).toBe(`${PART3}-${PART3}`);
      const box = page.getByPlaceholder('Plain text. 2000 characters at most.');
      await box.fill(TEXT);
      const asked = d.asked.destination;
      await page.getByRole('button', { name: 'Send' }).click();
      await page.getByText('Nothing was sent; your text is kept.', { exact: false }).waitFor({ timeout: 30_000 });
      expect(await box.inputValue()).toBe(TEXT);
      await expect.poll(() => d.asked.destination, { timeout: 30_000 }).toBeGreaterThan(asked);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it.each(PHASES)('%s: a document with no owner says why, and Comment opens nothing', async (phase) => {
    const d = doors();
    d.destination = { status: 409, body: { ok: false, error: 'document-unowned' } };
    const app = await open(d, phase);
    try {
      const page = app.page;
      await pageDetails(page);
      const panel = page.locator('.docs-more-panel');
      await panel.getByText('No programme owns this document.').waitFor({ timeout: 30_000 });
      const comment = panel.getByRole('button', { name: 'Comment', exact: true });
      expect(await comment.isDisabled()).toBe(true);
      await comment.click({ force: true });
      await page.waitForTimeout(300);
      expect(await page.getByText('Comment on this section').count()).toBe(0);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});
