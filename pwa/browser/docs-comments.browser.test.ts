// Section comments SC4.4 (plan docs/superpowers/plans/2026-11-30-docs-section-comments.md, Task SC4.4; spec 2026-11-30 §3, §5,
// §10): the Comment action in a real Chrome, over the production build, with the four comment doors answered by a fake server.
// The reader opens at the explicit place (`#part-3`, the fragment the page was opened with), Page details shows Comment, the
// composer opens on that section with who receives it, a send is Queued and the list says so; `owner-changed` keeps the text;
// a document with no owner says why and opens nothing. Each case runs at 412 x 844, the phone the one bar is drawn at, and at a
// phone-born reader widened to 1280 (the one bar persists, so Page details stays reachable; a reader opened at a desk width has
// the desk row's own Page details since SC5.2). Fix round 1 (0c) adds the session drawer at 390 px: Comment in the drawer's Page
// details once the destination answered, the composer above the drawer with the focus in it, and Escape closing the composer
// alone. SC5 adds Escape in the compact row's Page details (SC5.0e) and Back closing the composer first, on the page over a
// jump's place and in the drawer, and after a reload (SC5.3). Fixture words only.
//
// Run: `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-comments.browser.test.ts )`,
// through `ccrc test`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page, type Route } from 'playwright-core';
import { SKINS } from '@ccrc/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS, type DocSectionSlug } from '../../shared/docs';
import { DOC_COMMENT_REQUEST_ID_RE } from '../../shared/docComments';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { backlogFrame, openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SECTION = DOC_SECTION_SLUGS[0]!;
const BLOB = 'd'.repeat(40);
const NAME = 'comments.md';
const PATH = `/docs/demo/${SECTION}/${NAME}`;
// A link back to the top in each part: SC5.3's jump, made from the part the reader stands on.
const body = (i: number): string => `Back to [top ${i}](#comments).\n\n` + Array.from({ length: 3 }, (_, j) => `Paragraph ${j + 1} of part ${i}.`).join('\n\n');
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

/** Answers the Docs reads with `DOC` as `section/name`, and the four comment doors from `doors`. */
async function answerDoors(app: OpenedApp, doors: Doors, section: DocSectionSlug, name: string): Promise<void> {
  const size = Buffer.byteLength(DOC);
  const tree = treeOk({ entries: [entry(section, name, { committed: { kind: 'file', blob: BLOB, size } })] });
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const pathname = new URL(route.request().url()).pathname;
    const payload = pathname.endsWith('/tree') ? treeResponse(tree) : {
      ok: true, contentClass: 'markdown', from: 'ccd', show: {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section, path: name,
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
}

/** Opens the document at `#part-3` at 412 x 844, waits for the reader's one bar, and widens to 1280 for `widened`. */
async function open(doors: Doors, phase: Phase): Promise<OpenedApp> {
  const app = await openApp(browser, { width: 412, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
  await answerDoors(app, doors, SECTION, NAME);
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

  // SC5.0e (review 4659): the compact row's form, through the real head. A reader opened at a desk width keeps its frame's own
  // bar, so narrowing it below 600 px draws the compact row over a ready reader, whose Page details button opens the panel that
  // holds Comment. There an Escape that reached the head would close Page details (`PhoneHead`'s handler acts on an Escape from
  // anywhere in the panel), and the comments component stops the composer's Escape before it. In this real head the sheet's own
  // dismissal (a capture-phase listener on the document) closes the composer first, so this case pins what the reader sees, the
  // composer closed and Page details open, and not that stop, which the jsdom sheet case pins (wave 91 fix round 1, review 4775 F8).
  it('the compact row: Escape closes the composer and leaves Page details open', async () => {
    const d = doors();
    const app = await openApp(browser, { width: 1280, skin: SKINS[0]!.id, theme: 'light', tab: 'console' }, { api: {}, fleetFrames: [] });
    try {
      const page = app.page;
      await answerDoors(app, d, SECTION, NAME);
      await page.goto(`${server.origin}${PATH}#part-3`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => document.querySelector('.docs-head.docs-full') !== null && document.querySelector('.docs-reader iframe') !== null
          && document.querySelector('.doc-formatting') === null,
        undefined, { timeout: 90_000 },
      );
      await page.setViewportSize({ width: 412, height: 844 });
      const more = page.locator('.docs-head.docs-compact:not(.docs-one-bar) .docs-compact-bar .docs-more');
      await more.waitFor({ timeout: 30_000 });
      await more.click();
      await expect.poll(() => more.getAttribute('aria-expanded'), { timeout: 10_000 }).toBe('true');
      const details = page.locator('.docs-compact .docs-more-panel');
      const comment = details.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      const composer = page.getByRole('dialog', { name: 'Comment on this section', exact: true });
      await composer.waitFor({ timeout: 30_000 });
      await composer.getByPlaceholder('Plain text. 2000 characters at most.').fill(TEXT);
      await page.keyboard.press('Escape');
      await expect.poll(() => composer.count(), { timeout: 10_000 }).toBe(0);
      await page.waitForTimeout(400);
      expect(await more.getAttribute('aria-expanded'), 'Escape left Page details open').toBe('true');
      expect(await details.isVisible(), 'the panel is still shown').toBe(true);
      expect(await page.locator('.docs-head.docs-one-bar').count(), 'still the compact row, not the one bar').toBe(0);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  // SC5.3: Back with the composer open closes it and nothing else, whatever place entries stand under it.
  it('Back with the composer open closes it only, over a jump\'s place entry; the next Back returns from the jump', async () => {
    const d = doors();
    const app = await open(d, 'phone');
    try {
      const page = app.page;
      const frameEl = await page.locator('.docs-reader iframe').elementHandle();
      const frame = await frameEl?.contentFrame();
      if (!frame) throw new Error('reader frame absent');
      const scrollY = (): Promise<number> => frame.evaluate(() => Math.round(document.scrollingElement?.scrollTop ?? window.scrollY));
      // A scroll is smooth: read the place once it has stopped moving.
      const settled = async (): Promise<number> => {
        let y = await scrollY();
        for (let i = 0; i < 40; i += 1) {
          await page.waitForTimeout(150);
          const now = await scrollY();
          if (now === y) break;
          y = now;
        }
        return y;
      };
      const y3 = await settled();
      expect(y3, 'the reader stands at Part 3').toBeGreaterThan(100);
      await frame.getByRole('link', { name: 'top 3', exact: true }).click();
      await expect.poll(() => page.url().endsWith('#comments'), { timeout: 30_000 }).toBe(true);
      const place = (): Promise<string | null> => page.evaluate(() => (history.state as { docsPlace?: { kind: string } } | null)?.docsPlace?.kind ?? null);
      expect(await place(), 'a jump place stands under the composer').toBe('jump');
      const y4 = await settled();
      expect(y4, 'the jump moved the reader to the top').toBeLessThan(y3 - 100);
      await pageDetails(page);
      const comment = page.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      const composer = page.getByRole('dialog', { name: 'Comment on this section', exact: true });
      await composer.waitFor({ timeout: 30_000 });
      await page.waitForFunction(() => (history.state as { docComment?: string } | null)?.docComment !== undefined);
      const len = await page.evaluate(() => history.length);

      await page.goBack();
      await expect.poll(() => composer.count(), { timeout: 10_000 }).toBe(0);
      await page.waitForTimeout(400);
      expect(page.url().endsWith('#comments'), 'the address did not move').toBe(true);
      expect(await place(), 'the jump\'s entry is the one shown').toBe('jump');
      expect(Math.abs((await scrollY()) - y4), 'the reader did not scroll').toBeLessThan(5);
      expect(await page.locator('.docs-one-bar .docs-title').getAttribute('aria-expanded'), 'Page details stays open').toBe('true');
      expect(await page.evaluate(() => history.length), 'no entry was added or lost by the close').toBe(len);

      await page.goBack();
      await expect.poll(() => page.url().endsWith('#part-3'), { timeout: 30_000 }).toBe(true);
      await expect.poll(async () => Math.abs((await scrollY()) - y3) < 40, { timeout: 30_000 }).toBe(true);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  // SC5.3: a reload with the composer's entry on top loads the page with no composer; the mount steps off the entry, one Back then
  // leaves the document as it did before, and Comment brings the saved text back.
  it('a reload with the composer open steps off its entry, keeps the text, and the next Back leaves the document', async () => {
    const d = doors();
    const app = await open(d, 'phone');
    try {
      const page = app.page;
      await pageDetails(page);
      const comment = page.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      const composer = page.getByRole('dialog', { name: 'Comment on this section', exact: true });
      await composer.waitFor({ timeout: 30_000 });
      await composer.getByPlaceholder('Plain text. 2000 characters at most.').fill(TEXT);
      await page.waitForFunction(() => (history.state as { docComment?: string } | null)?.docComment !== undefined);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.docs-head.docs-one-bar').waitFor({ timeout: 90_000 });
      expect(await composer.count(), 'the reload shows no composer').toBe(0);
      await page.waitForFunction(() => (history.state as { docComment?: string } | null)?.docComment === undefined, undefined, { timeout: 30_000 });
      expect(page.url().includes(PATH), 'still on the document').toBe(true);
      await pageDetails(page);
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      await composer.waitFor({ timeout: 30_000 });
      expect(await composer.getByPlaceholder('Plain text. 2000 characters at most.').inputValue(), 'the saved text came back').toBe(TEXT);
      await page.keyboard.press('Escape');
      await expect.poll(() => composer.count(), { timeout: 10_000 }).toBe(0);
      await page.waitForFunction(() => (history.state as { docComment?: string } | null)?.docComment === undefined, undefined, { timeout: 30_000 });
      await page.goBack();
      await expect.poll(() => page.url().includes(PATH), { timeout: 30_000 }).toBe(false);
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

// ---- the session drawer (fix round 1, 0c) ----------------------------------------------------------------------------------
// A session's transcript names a document; a plain click opens it in the session drawer at 390 px, below the compact width,
// where the drawer's head is the one bar and its Page details holds Comment. The composer is a second dialog above the drawer.
const DRAWER_SID = 'project-a-one';
const DRAWER_NAME = '2026-11-06-comments-design.md';
const DRAWER_REF = `docs/superpowers/specs/${DRAWER_NAME}`;
const DRAWER_TS = new Date(Date.now() - 10 * 60_000).toISOString();
const DRAWER_FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a', repo: { state: 'named', slug: 'owner-a/repo-a' } }] },
    '/api/runs': { runs: [], nextBefore: null }, '/api/claims': [],
    '/api/waiting': { ok: true, waiting: { items: [], cleared: [], goals: [] } },
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 4 }, usage: { running: 0 }, updatedAt: null },
  },
  fleetFrames: [
    {
      type: 'fleet', sessions: [{
        id: DRAWER_SID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
        workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
        version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
        tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
        subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
        unmeasured: [], started: true, child: { kind: 'none' },
      }],
    },
    { type: 'runs', runs: [] },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
  socketFrames: {
    [`/ws/session/${DRAWER_SID}`]: [backlogFrame([
      { kind: 'user', uuid: 'u-1', ts: DRAWER_TS, text: 'Where is the design?' },
      { kind: 'assistant', uuid: 'a-ref', ts: DRAWER_TS, text: `The design is ${DRAWER_REF} and it is ready.` },
    ])],
  },
};

describe('SC4 fix round 1 (0c): Comment in the session drawer, below the compact width', () => {
  it('390 px: Comment is in the drawer\'s Page details once the destination answers; the composer opens above the drawer with the focus in it; Escape closes the composer alone', async () => {
    const d = doors();
    const app = await openApp(browser, { width: 390, skin: SKINS[0]!.id, theme: 'light' }, DRAWER_FIXTURE);
    try {
      const page = app.page;
      await answerDoors(app, d, 'specs', DRAWER_NAME);
      await page.goto(`${server.origin}/s/${DRAWER_SID}`);
      const ref = page.locator('.msg-assist a', { hasText: DRAWER_REF });
      await ref.waitFor({ timeout: 30_000 });
      await ref.click();
      const drawer = page.locator('[data-sheet-stops]');
      await drawer.waitFor({ timeout: 30_000 });
      await page.waitForFunction(
        () => document.querySelector('.docs-drawer .docs-reader iframe') !== null && document.querySelector('.docs-drawer .doc-formatting') === null,
        undefined, { timeout: 90_000 },
      );
      const title = page.locator('.docs-drawer .docs-one-bar .docs-title');
      await title.click();
      await expect.poll(() => title.getAttribute('aria-expanded'), { timeout: 30_000 }).toBe('true');
      const details = page.locator('.docs-more-panel');
      const comment = details.getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      expect(d.asked.destination, 'Comment is enabled only after the destination answered').toBeGreaterThan(0);

      await comment.click();
      const composer = page.getByRole('dialog', { name: 'Comment on this section', exact: true });
      await composer.waitFor({ timeout: 30_000 });
      await expect.poll(() => composer.evaluate((el) => el.contains(document.activeElement)), { timeout: 10_000 }).toBe(true);
      const box = composer.getByPlaceholder('Plain text. 2000 characters at most.');
      // Polled: the sheet slides in, and until it rests the point may still be over the drawer.
      const onTop = (): Promise<boolean> => box.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit !== null && (hit === el || el.contains(hit));
      });
      await expect.poll(onTop, {
        timeout: 10_000, message: 'the composer is drawn above the drawer: its text box is what a tap at its centre reaches',
      }).toBe(true);
      expect(await drawer.count(), 'the drawer stays open under the composer').toBe(1);

      await page.keyboard.press('Escape');
      await expect.poll(() => composer.count(), { timeout: 10_000 }).toBe(0);
      await page.waitForTimeout(400);
      expect(await drawer.count(), 'Escape left the drawer open').toBe(1);
      expect(await title.getAttribute('aria-expanded'), 'Escape left Page details open').toBe('true');
      expect(await details.count()).toBe(1);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  // SC5.3: Back with the composer open closes it and leaves the drawer; the next Back closes the drawer as before.
  it('390 px: Back with the composer open closes the composer only; the next Back closes the drawer', async () => {
    const d = doors();
    const app = await openApp(browser, { width: 390, skin: SKINS[0]!.id, theme: 'light' }, DRAWER_FIXTURE);
    try {
      const page = app.page;
      await answerDoors(app, d, 'specs', DRAWER_NAME);
      await page.goto(`${server.origin}/s/${DRAWER_SID}`);
      const ref = page.locator('.msg-assist a', { hasText: DRAWER_REF });
      await ref.waitFor({ timeout: 30_000 });
      await ref.click();
      const drawer = page.locator('[data-sheet-stops]');
      await drawer.waitFor({ timeout: 30_000 });
      await page.waitForFunction(
        () => document.querySelector('.docs-drawer .docs-reader iframe') !== null && document.querySelector('.docs-drawer .doc-formatting') === null,
        undefined, { timeout: 90_000 },
      );
      const title = page.locator('.docs-drawer .docs-one-bar .docs-title');
      await title.click();
      await expect.poll(() => title.getAttribute('aria-expanded'), { timeout: 30_000 }).toBe('true');
      const comment = page.locator('.docs-more-panel').getByRole('button', { name: 'Comment', exact: true });
      await expect.poll(() => comment.isEnabled(), { timeout: 30_000 }).toBe(true);
      await comment.click();
      const composer = page.getByRole('dialog', { name: 'Comment on this section', exact: true });
      await composer.waitFor({ timeout: 30_000 });
      await page.waitForFunction(() => (history.state as { docComment?: string; docsDrawer?: string } | null)?.docComment !== undefined);
      const url = page.url();

      await page.goBack();
      await expect.poll(() => composer.count(), { timeout: 10_000 }).toBe(0);
      await page.waitForTimeout(400);
      expect(await drawer.count(), 'Back left the drawer open').toBe(1);
      expect(page.url(), 'the address did not move').toBe(url);
      expect(await page.evaluate(() => (history.state as { docsDrawer?: string } | null)?.docsDrawer !== undefined), 'the drawer\'s entry is the one shown').toBe(true);

      await page.goBack();
      await expect.poll(() => drawer.count(), { timeout: 10_000 }).toBe(0);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);
});
