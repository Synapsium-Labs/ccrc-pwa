// The Docs reader's phone head, measured in a real Chrome over the production build (native Docs reader, the phone-header
// plan of 2026-11-03 and the library 1.1 take-up plan, refinements (f), (g), (j), (k), (l)). The operator's phone, a
// Pixel 10 Pro XL in Chrome on Android, has a CSS viewport of about 412 x 915; on it 311.5 px sat above a reader doc's
// title (measured at the base: the console's part 234.5 and the reader frame's own top 77). On a leaf whose reader frame
// is ready on ccrc's bar, the head is the one bar (back, the title, the reader's tools and the reading line); on a leaf
// the reader does not draw, it is option 1's row; at 600 and wider it is the full head. So, at 412 x 915 with the reader up:
//   - the head is the one bar, and the console's part above the frame (the bar and the gap under it) is at most
//     CONSOLE_PART_MAX px, in either skin;
//   - in either skin (each phone case runs once per skin, AP-7), the title's top is at most ONE_BAR_TITLE_MAX px below the top of the page, the
//     frame draws no bar of its own, and the title is the document's own h1;
//   - every control on the bar is at least one tap (44 x 44), and the bar, the mockup's 1 px divider inside it, is one
//     tap tall (its border box, as getBoundingClientRect reads it), with the 2 px reading line inside its bottom edge;
//   - Quick jump and Contents run the frame's tools from ccrc's own buttons, and the reading line follows the scroll;
//   - the title opens the details panel, and Escape closes it with focus back on the title;
//   - on a draft leaf of a ref view with a long branch name, the ref is cut and the draft badge is whole, inside the title;
//   - on a leaf under a 46-character directory in a ref view, the ref still has room on the first line (the directory
//     gives way first), and the badge is inside the title;
//   - a bar mounted at 412 keeps its tools when the phone turns or the window widens;
//   - on a text leaf, where no reader is drawn, option 1's row stays and its Page details opens the truth line.
// At 599 a ready reader still draws the one bar; at 600 and wider, for a frame mounted there, it is the full head, which desk-nav Part B (D-8101) makes one row
// (back, the crumbs, the actions) over one dense truth line: the title's figure and the head's height at 1280 under a
// mouse, the row on one line, the crumbs giving way before any action's words, the words hidden under the container
// query with each action keeping its name, no sideways scroll, and a touch laptop (1280 x 800 and a phone turned
// sideways, 915 x 412) keeping the 44 px floor; a frame mounted at a desk width keeps its own bar. Every case prints its
// figures on a `PHH-FIGURE` or `L11-FIGURE` line for the plan's Results.
//
// Every case opens its leaf inside the console, as a console tab's reload does (`AppView.tab`): since desktop polish wave
// 174 a Docs address loaded first in a fresh tab is a Docs tab, the reader alone (`isDocsTab`). A Docs tab's own cases
// (`View.tab`) say the same of it: on a phone it draws exactly what the console draws, with no bar above the head; at a desk
// a bar with the link back sits above the head, and the head, given the room the console's Docs pane has, draws the row
// the console draws there (fix round 3).
//
// The figure is the iframe's top in the page plus the doc title's top inside the frame (Playwright's frame evaluation),
// at the frame's scroll 0, once the reader is up ("Formatting…" gone, no fallback note) and both documents' fonts have
// loaded. The title is the LOWEST `h1` reading TITLE, so a heading the reader may draw in its own bar never stands in for
// it. No server, no ccd: `/api/docs` answers one leaf from fixtures, as reader-frame.browser.test.ts's sessions do.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config
// vitest.browser.config.ts browser/docs-compact-head.browser.test.ts )`, through `ccrc test`.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED, SKINS } from '@overlord/ui';
import { DOC_SECTION_SLUGS, DOCS_RESPONSE_HEADERS, type DocSectionSlug } from '../../shared/docs';
import { DOCS_HEAD_TEXT, DOCS_TOOL_TEXT } from '../src/docs/docsText';
import { NEW_TAB_WORDS } from '../src/lib/docTab';
import { READER_FALLBACK_NOTE } from '../src/docs/reader/readerText';
import { READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import { COMMIT_A, COMMIT_B, draftOf, entry, holder, treeOk, treeResponse } from '../test/docsFixtures';
import { openApp, serveDist, sharedDist, type DistServer, type OpenedApp } from './app';
import { CONSOLE_PART_MAX, HEAD_MAX, ONE_BAR_TITLE_MAX, TAP } from './docsHeadBudgets';
import { resolveChrome } from './harness';

const PROJECT = 'demo';
const SECTION = DOC_SECTION_SLUGS[0]!;
const NAME = '2026-10-20-path-identity-design.md';
const TITLE = 'Path identity design';
/** Open in browser's name (native Docs reader wave 73): the console's document head draws it last among the actions, the glyph
 *  alone in the row, and at the row's last stage at the end of the truth line instead, in its words. */
const OPEN_NAME = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;
const BLOB = 'c'.repeat(40);
const DOC = `# ${TITLE}\n\nA path names one document at one ref, so a link means the same thing on every checkout.\n\n`
  + Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} of the body, long enough to wrap on a phone's width.`).join('\n\n')
  + '\n';
const SIZE = Buffer.byteLength(DOC, 'utf8');
/** A branch name long enough to overflow the label's first line at 412 px. */
const LONG_BRANCH = 'ws/a-long-workspace-branch-for-the-phone-header';

/** A parent directory as long as this repository's own plan directories run (46 characters), so the row's first line
 *  holds the directory and nothing else unless the ref is given its own room. */
const LONG_DIR = '2026-10-27-one-long-directory-name-for-the-row';

// The budgets (ONE_BAR_TITLE_MAX, CONSOLE_PART_MAX, TAP, HEAD_MAX) are `docsHeadBudgets.ts`'s, shared with reader-mode-head.browser.test.ts.
const PHONE = { width: 412, height: 915 } as const;
/** Every skin the PWA offers, read from its catalogue: the geometry budgets (AP-7) hold once per skin. */
const SKIN_IDS = SKINS.map((s) => s.id);

/** A plain-text leaf: no reader draws it, so option 1's row stays. `notes.txt` is deliberately not a registered highlight grammar. */
const TEXT_NAME = 'notes.txt';
const TEXT_BODY = 'A plain text leaf, without a registered grammar.\n';
const TEXT_BLOB = 'd'.repeat(40);
const TEXT_SIZE = Buffer.byteLength(TEXT_BODY, 'utf8');
const TEXT_SHA256 = createHash('sha256').update(TEXT_BODY, 'utf8').digest('hex');
const TEXT_TREE = treeOk({ entries: [entry(SECTION, TEXT_NAME, {
  committed: { kind: 'file', blob: TEXT_BLOB, size: TEXT_SIZE },
})] });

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

const JSON_TYPE = 'application/json; charset=utf-8';
const bodyOf = (value: unknown): Buffer => Buffer.from(JSON.stringify(value), 'utf8');

/** The one committed leaf on origin's default branch. */
const COMMITTED_TREE = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });

/** The same document with six h2 sections under its h1. The library builds its contents rail only for a document (its own
 *  check: an h1 and more than two h2) and its quick jump only past four entries, so the two tools (case 5) have something
 *  to open only here; the default document has no section headings. */
const HEADED_DOC = `${DOC}${['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].map((n) => `## The ${n} section\n\nText under the ${n} section.\n`).join('\n')}`;
const HEADED_TREE = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(HEADED_DOC, 'utf8') } })] });

/** A document whose h1 runs far past the one bar's title (fix round 1, F3): 99 characters, several lines in the frame at
 *  412 px and several times the plan's 236-280 px estimate for the title on the bar, so the bar must cut it and the
 *  frame's first line runs under the frame's own Aa if anything does. */
const LONG_TITLE = 'Path identity across every checkout, branch, worktree and served ref of one project\'s documents set';
const LONG_DOC = DOC.replace(`# ${TITLE}`, `# ${LONG_TITLE}`);
/** A document with one Mermaid fence right under its first paragraph (fix round 1, A7), near the top of the trimmed frame
 *  where ccrc's bar sits above it. */
const MERMAID_DOC = DOC.replace('checkout.\n\n', 'checkout.\n\n```mermaid\nflowchart LR\n  A[path] --> B[ref]\n  B --> C[document]\n```\n\n');
const MERMAID_TREE = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(MERMAID_DOC, 'utf8') } })] });
const LONG_TREE = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(LONG_DOC, 'utf8') } })] });

/** The same leaf in a ref view of a long local branch, with a draft over it held by that branch's checkout. */
function draftTree(leaf = NAME): ReturnType<typeof treeOk> {
  const base = treeOk({
    entries: [entry(SECTION, leaf, { committed: { kind: 'file', blob: BLOB, size: SIZE }, draft: draftOf('modified') })],
    drafts: { ...holder(), branch: LONG_BRANCH },
  });
  return {
    ...base,
    ref: { ...base.ref, requested: LONG_BRANCH, served: `refs/heads/${LONG_BRANCH}`, name: LONG_BRANCH, side: 'local', via: 'local' },
  };
}

/** `/api/docs/demo/tree` answers `tree` and `/api/docs/demo/file` the leaf's Markdown; any other `/api/docs` request (a
 *  refresh) answers 204. Routed after `openApp`'s own `/api` route, so this one answers first. */
async function answerDocs(app: OpenedApp, tree = COMMITTED_TREE, leaf = NAME, contentClass: 'markdown' | 'text' = 'markdown', doc = DOC, section: DocSectionSlug = SECTION): Promise<void> {
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    const req = route.request();
    if (req.method() !== 'GET') {
      await route.fulfill({ status: 204 });
      return;
    }
    const headers = { ...DOCS_RESPONSE_HEADERS, 'content-type': JSON_TYPE };
    if (new URL(req.url()).pathname.endsWith('/tree')) {
      await route.fulfill({ status: 200, headers, body: bodyOf(treeResponse(tree)) });
      return;
    }
    const show = contentClass === 'text'
      ? {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: SECTION, path: TEXT_NAME, size: TEXT_SIZE,
        sha256: TEXT_SHA256, encoding: 'utf8', text: TEXT_BODY, commit: COMMIT_A, blob: TEXT_BLOB, onRef: 'contains',
      }
      : {
        v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section, path: leaf, size: Buffer.byteLength(doc, 'utf8'),
        sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: doc, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
      };
    await route.fulfill({ status: 200, headers, body: bodyOf({ ok: true, contentClass, from: 'ccd', show }) });
  });
}

interface View {
  readonly width: number; readonly height: number; readonly skin: string; readonly touch?: boolean;
  /** `fine`: a mouse at any width (the context opens at a desk width, with no touch, and is then resized). */
  readonly pointer?: 'fine';
  /** `docs`: the leaf loads first in a fresh tab, a Docs tab. Absent, it loads inside the console (`AppView.tab`). */
  readonly tab?: 'docs';
}

/** A context at `view` (a touch screen below 900 px, or when `touch` asks; a mouse when `pointer` is `fine`), its
 *  `/api/docs` answering `tree`. */
async function openView(view: View, tree = COMMITTED_TREE, leaf = NAME, contentClass: 'markdown' | 'text' = 'markdown', doc = DOC, section: DocSectionSlug = SECTION): Promise<OpenedApp> {
  const opened = view.pointer === 'fine' ? Math.max(view.width, 900) : view.width;
  const app = await openApp(browser!, {
    width: opened, skin: view.skin, theme: 'light', touch: view.touch, ...(view.tab === 'docs' ? {} : { tab: 'console' as const }),
  }, { api: {}, fleetFrames: [] });
  await app.page.setViewportSize({ width: view.width, height: view.height });
  await answerDocs(app, tree, leaf, contentClass, doc, section);
  return app;
}

/** A context at `view` with the leaf open and the reader up. Throws when the reader fell back to the plain view or never
 *  came up: the figure is about the reader page. One re-open on a fallback, D-7958: the reader's start watchdog (2 s for a
 *  small document then; 5 s since D-9512 added the frame's boot allowance, 2026-12-09) can pass on a loaded runner, so a
 *  `fallback` re-navigates the same page once, and says so on the
 *  console; a second `fallback`, a timeout and every other outcome throw as before. */
async function openLeaf(view: View, tree = COMMITTED_TREE, leaf = NAME, doc = DOC, origin = server!.origin, section: DocSectionSlug = SECTION): Promise<OpenedApp> {
  const app = await openView(view, tree, leaf, 'markdown', doc, section);
  const url = `${origin}/docs/${PROJECT}/${section}/${leaf}`;
  const start = async (): Promise<unknown> => {
    await app.page.goto(url, { waitUntil: 'load' });
    const up = await app.page.waitForFunction((note) => {
      if ([...document.querySelectorAll('.doc-plain-note')].some((n) => n.textContent === note)) return 'fallback';
      return document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null ? 'ready' : null;
    }, READER_FALLBACK_NOTE, { timeout: 90_000, polling: 100 });
    return up.jsonValue();
  };
  let outcome = await start();
  if (outcome === 'fallback') {
    console.warn(`PHH-RETRY ${view.skin} ${view.width}x${view.height}: the reader's start watchdog fell back; opening the leaf once more (D-7958)`);
    outcome = await start();
  }
  if (outcome !== 'ready') throw new Error(`the reader did not come up: ${String(outcome)}`);
  return app;
}

interface Figure {
  readonly head: 'one-bar' | 'compact' | 'full';
  /** `.docs-screen`'s top in the page. */
  readonly screenTop: number;
  /** The reader iframe's top in the page. */
  readonly frameTop: number;
  /** The doc title's top inside the frame. */
  readonly titleInFrame: number;
  /** The frame's own scroll offset when the title was read (0 expected). */
  readonly frameScroll: number;
  /** px above the title: `frameTop + titleInFrame`. */
  readonly above: number;
  /** Whether the frame holds a bar of its own (`.topbar`). */
  readonly frameBar: boolean;
  /** Whether the frame's own Aa button (`.aa-wrap`) overlaps the title's text: recorded, never asserted (the operator's Q2). */
  readonly aaOverTitle: boolean;
}

async function measure(page: Page, title = TITLE): Promise<Figure> {
  const outer = await page.evaluate(async () => {
    await document.fonts.ready;
    const top = (sel: string): number => document.querySelector(sel)?.getBoundingClientRect().top ?? Number.NaN;
    const head: 'one-bar' | 'compact' | 'full' = document.querySelector('.docs-head.docs-one-bar') !== null ? 'one-bar'
      : document.querySelector('.docs-head.docs-compact') === null ? 'full' : 'compact';
    return { head, screenTop: top('.docs-screen'), frameTop: top('.docs-reader iframe') };
  });
  const handle = await page.locator('.docs-reader iframe').elementHandle({ timeout: 30_000 });
  const frame = await handle?.contentFrame();
  if (frame === null || frame === undefined) throw new Error('the reader iframe has no content frame');
  const inner = await frame.evaluate(async (title) => {
    await document.fonts.ready;
    const heads = [...document.querySelectorAll('h1')].filter((h) => h.textContent?.trim() === title);
    const tops = heads.map((h) => h.getBoundingClientRect().top);
    const aa = document.querySelector('.aa-wrap')?.getBoundingClientRect() ?? null;
    const aaOverTitle = aa !== null && heads.some((h) => {
      const range = document.createRange();
      range.selectNodeContents(h);
      return [...range.getClientRects()].some((r) => r.left < aa.right && r.right > aa.left && r.top < aa.bottom && r.bottom > aa.top);
    });
    return { tops, scroll: window.scrollY, frameBar: document.querySelector('.topbar') !== null, aaOverTitle };
  }, title);
  if (inner.tops.length === 0) throw new Error(`no h1 in the frame reads ${title}`);
  const titleInFrame = Math.max(...inner.tops);
  return {
    ...outer, titleInFrame, frameScroll: inner.scroll, above: outer.frameTop + titleInFrame,
    frameBar: inner.frameBar, aaOverTitle: inner.aaOverTitle,
  };
}

/** Waits for the one bar (the reader is ready and was mounted on ccrc's bar), after `openLeaf`. */
async function oneBar(page: Page): Promise<void> {
  await page.waitForSelector('.docs-head.docs-one-bar', { timeout: 30_000 });
}

/** Puts keyboard focus on back once the reader has settled, for a case that presses Tab next (fix round 2 of review
 *  1722's round, D-8139). The shared library's host mount focuses the reader's iframe as it inserts it (its `focus`
 *  adapter, which `reader/bridge.ts` passes as `true`), and that insert comes after Export reads "Export (plain view)":
 *  the frame publishes its export body when it first renders, before its render job, its images and the lazy mount. A
 *  focus on back before the insert is taken by the frame, and Tab then goes on from the frame to the phone bar's first
 *  door ("Fleet", the merge queue's run 42675922760). So this waits for the reader to come up (its iframe in and
 *  "Formatting…" gone) or to fall back to the plain view, focuses back, and waits until back holds the focus. */
async function focusBackSettled(page: Page): Promise<void> {
  await page.waitForFunction((note) => {
    if ([...document.querySelectorAll('.doc-plain-note')].some((n) => n.textContent === note)) return true;
    return document.querySelector('.docs-reader iframe') !== null && document.querySelector('.doc-formatting') === null;
  }, READER_FALLBACK_NOTE, { timeout: 90_000, polling: 100 });
  await page.locator('.docs-full .docs-back').focus();
  await page.waitForFunction(() => document.activeElement?.classList.contains('docs-back') === true, undefined, { timeout: 10_000 });
}

/** Waits for Reader mode's control in the full head's row (X6 XR1.5). It is drawn once the reader's frame is READY, a moment after
 *  the leaf shows, and the row's stage and what it folds depend on it, so a case that measures the row waits for it first. */
async function readerEntryDrawn(page: Page): Promise<void> {
  await page.waitForSelector('.docs-full .docs-actions .docs-reader-mode', { timeout: 90_000 });
}

/** Opens the leaf at `view`, runs `check`, asks that the page threw nothing, and closes the context whatever happens. */
async function at(view: View, check: (app: OpenedApp) => Promise<void>, tree = COMMITTED_TREE, leaf = NAME, section: DocSectionSlug = SECTION): Promise<void> {
  const app = await openLeaf(view, tree, leaf, DOC, server!.origin, section);
  try {
    await check(app);
    expect(app.errors, 'no page error').toEqual([]);
  } finally {
    await app.ctx.close();
  }
}

const GEOMETRY_BASE_DIST = process.env['CCRC_READER_GEOMETRY_BASE_DIST'];
it.runIf(GEOMETRY_BASE_DIST !== undefined)('AP-1 AP-2 AP-7: hosted reading geometry matches the same-library BASE in both skins', async () => {
  const base = await serveDist(GEOMETRY_BASE_DIST!);
  // Same fixture in both builds; title and byline each fit on one line in both sets of faces.
  const doc = HEADED_DOC.replace(`# ${TITLE}\n\n`, `# ${TITLE}\n\n**Spec** · 2026-10-19\n\n`);
  const tree = treeOk({ entries: [entry(SECTION, NAME, { committed: { kind: 'file', blob: BLOB, size: Buffer.byteLength(doc) } })] });
  try {
    const failures: unknown[] = [];
    for (const { id: skin } of SKINS) for (const [width, height] of [[412, 915], [600, 960], [768, 1024], [1280, 800]] as const) {
      const metrics = async (origin: string) => {
        const app = await openLeaf({ skin, width, height }, tree, NAME, doc, origin);
        try {
          const head = await measure(app.page);
          const frame = await (await app.page.locator('.docs-reader iframe').elementHandle())?.contentFrame();
          if (!frame) throw new Error('reader frame absent');
          const { titleLines, bylineLines, ...lengths } = await frame.evaluate((title) => {
            const root = document.querySelector('[data-docreader-root]');
            const h1 = [...(root?.querySelectorAll('h1') ?? [])].find((e) => e.textContent?.trim() === title);
            const byline = root?.querySelector('.byline');
            const prose = [...(root?.querySelectorAll('p') ?? [])].find((e) => e.textContent?.startsWith('A path names one document at one ref'));
            if (!root || !h1 || !byline || !prose || !prose.getClientRects().length) throw new Error('reading geometry fixture absent');
            const bar = root.querySelector('.topbar');
            const probe = document.createElement('div');
            probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--measure);height:var(--gut);padding-left:var(--pad);box-sizing:content-box';
            root.append(probe);
            const cs = getComputedStyle(probe);
            const [measure, gutter, padding] = [cs.width, cs.height, cs.paddingLeft].map(Number.parseFloat);
            probe.remove();
            const rect = (el: Element) => el.getBoundingClientRect();
            const lines = (el: Element) => {
              const range = document.createRange(); range.selectNodeContents(el);
              return new Set([...range.getClientRects()].map((r) => Math.round((r.top + r.bottom) * 5))).size;
            };
            return { barHeight: bar ? rect(bar).height : 0, measure: measure!, gutter: gutter!, padding: padding!,
              rootLeft: parseFloat(getComputedStyle(root).paddingLeft), rootRight: parseFloat(getComputedStyle(root).paddingRight),
              proseSize: parseFloat(getComputedStyle(prose).fontSize), titleHeight: rect(h1).height, bylineHeight: rect(byline).height,
              titleBlock: rect(byline).bottom - rect(h1).top, titleLines: lines(h1), bylineLines: lines(byline.querySelector('dd') ?? byline) };
          }, TITLE);
          expect(app.errors).toEqual([]);
          return { head: head.head, titleLines, bylineLines, lengths: { ...lengths, above: head.above, frameTop: head.frameTop } };
        } finally { await app.ctx.close(); }
      };
      const baseline = await metrics(base.origin);
      const hosted = await metrics(server!.origin);
      const deltas = Object.fromEntries((Object.keys(baseline.lengths) as (keyof typeof baseline.lengths)[]).map((key) =>
        [key, Math.abs(hosted.lengths[key] - baseline.lengths[key])]));
      console.log(`FRAME-GEOMETRY-COMPARISON ${JSON.stringify({ skin, width, height, baseline, hosted, deltas })}`);
      if (baseline.head !== hosted.head || Object.values(deltas).some((n) => !Number.isFinite(n) || n > 1)
        || [baseline, hosted].some((r) => r.titleLines !== 1 || r.bylineLines !== 1)) failures.push({ skin, width, deltas });
    }
    expect(failures, 'same head mode; all lengths within one px; title and byline stay on one line').toEqual([]);
  } finally { await base.close(); }
}, 180_000);

describe('a phone draws the one bar above a ready reader (the take-up plan, refinements (f), (g), (l))', () => {
  it.each(SKIN_IDS)(`412 x 915, %s: the title is at most ${ONE_BAR_TITLE_MAX} px down, ${CONSOLE_PART_MAX} of them the console's`, async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 412x915 ${JSON.stringify(f)}`);
      expect(f.head).toBe('one-bar');
      expect(f.screenTop, 'nothing of the console draws above the Docs screen').toBe(0);
      expect(f.frameScroll, 'the frame is at its top').toBe(0);
      expect(f.frameTop - f.screenTop, 'the bar and the gap under it').toBeLessThanOrEqual(CONSOLE_PART_MAX);
      expect(f.above, 'px above the title').toBeLessThanOrEqual(ONE_BAR_TITLE_MAX);
      expect(f.frameBar, 'the frame draws no bar of its own').toBe(false);
      expect(await page.locator('.docs-title').textContent(), "the title is the document's h1, not the file name").toContain(TITLE);
    });
  }, 120_000);

  // A Docs tab (desktop polish wave 174, fix round 3): below the desk width it places no bar of its own, so a document a
  // phone opens first draws exactly what the console draws, under the same bounds.
  it.each([REFINED, INSTRUMENT])(`412 x 915, %s, a Docs tab: nothing above the Docs screen, the one bar, and the console's bounds`, async (skin) => {
    await at({ ...PHONE, skin, tab: 'docs' }, async ({ page }) => {
      await oneBar(page);
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 412x915 docs-tab ${JSON.stringify(f)}`);
      expect(await page.evaluate(() => document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null), 'a Docs tab').toBe('docs');
      expect(await page.locator('header.shell-tab-bar').count(), 'no tab bar on a phone').toBe(0);
      expect(f.head).toBe('one-bar');
      expect(f.screenTop, 'nothing draws above the Docs screen').toBe(0);
      expect(f.frameScroll, 'the frame is at its top').toBe(0);
      expect(f.frameTop - f.screenTop, 'the bar and the gap under it').toBeLessThanOrEqual(CONSOLE_PART_MAX);
      if (skin === REFINED) {
        expect(f.above, 'px above the title').toBeLessThanOrEqual(ONE_BAR_TITLE_MAX);
        expect(f.frameBar, 'the frame draws no bar of its own').toBe(false);
      }
    });
  }, 120_000);

  it.each(SKIN_IDS)(`412 x 915, %s, a ${LONG_TITLE.length}-character title: the bar cuts it inside the title, the frame's h1 is where the short one is, and aaOverTitle is recorded (fix round 1, F3)`, async (skin) => {
    const app = await openLeaf({ ...PHONE, skin }, LONG_TREE, NAME, LONG_DOC);
    try {
      await oneBar(app.page);
      const f = await measure(app.page, LONG_TITLE);
      const bar = await app.page.evaluate(() => {
        const button = document.querySelector('.docs-one-bar .docs-title')!.getBoundingClientRect();
        const name = document.querySelector<HTMLElement>('.docs-one-bar .docs-compact-name')!;
        const box = name.getBoundingClientRect();
        return { titleW: button.width, nameW: box.width, nameScroll: name.scrollWidth, nameRight: box.right, titleRight: button.right };
      });
      const handle = await app.page.locator('.docs-reader iframe').elementHandle({ timeout: 30_000 });
      const frame = await handle?.contentFrame();
      if (frame === null || frame === undefined) throw new Error('the reader iframe has no content frame');
      // Fix round 2 (A12): aaOverTitle reads false when there is no Aa at all, so the case asks that the frame's own Aa
      // is there and records its box and the h1's first line beside the reading. One sampled title, one wrap point.
      const aa = await frame.evaluate((title) => {
        const box = document.querySelector('.aa-wrap')?.getBoundingClientRect() ?? null;
        const h1 = [...document.querySelectorAll('h1')].find((h) => h.textContent?.trim() === title) ?? null;
        let first: { left: number; right: number; top: number; bottom: number } | null = null;
        if (h1 !== null) {
          const range = document.createRange();
          range.selectNodeContents(h1);
          const r = range.getClientRects()[0];
          if (r !== undefined) first = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }
        return { aa: box === null ? null : { left: box.left, right: box.right, top: box.top, bottom: box.bottom }, first };
      }, LONG_TITLE);
      console.log(`L11-FIGURE ${skin} 412x915 long-title ${JSON.stringify({ chars: LONG_TITLE.length, ...f, ...bar, aaBox: aa.aa, firstLine: aa.first })}`);
      expect(aa.aa, "the frame's own Aa is drawn, so aaOverTitle false is a reading, not an absence").not.toBeNull();
      expect(aa.first, "the h1's first line has a box").not.toBeNull();
      expect(f.head).toBe('one-bar');
      expect(f.frameBar, 'the frame draws no bar of its own').toBe(false);
      expect(f.above, 'px above the title').toBeLessThanOrEqual(ONE_BAR_TITLE_MAX);
      expect(bar.titleW, "the title's room on the bar, against the plan's 280 px estimate").toBeLessThanOrEqual(280);
      expect(bar.nameScroll, 'the long title runs past its room, so the bar cuts it').toBeGreaterThan(bar.nameW);
      expect(bar.nameRight, 'the cut title stays inside the title button').toBeLessThanOrEqual(bar.titleRight + 0.5);
      expect(await app.page.locator('.docs-title').textContent(), "the title is the document's h1").toContain(LONG_TITLE);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS)("412 x 915, %s, a Mermaid fence on the host-bar mount (the on-request arm): its Render control is inside the trimmed frame, below ccrc's bar and reachable, and a tap draws the figure (fix round 1, A7)", async (skin) => {
    expect(MERMAID_DOC).not.toBe(DOC);
    const app = await openLeaf({ ...PHONE, skin }, MERMAID_TREE, NAME, MERMAID_DOC);
    try {
      await oneBar(app.page);
      const handle = await app.page.locator('.docs-reader iframe').elementHandle({ timeout: 30_000 });
      const frame = await handle?.contentFrame();
      if (frame === null || frame === undefined) throw new Error('the reader iframe has no content frame');
      expect(await frame.evaluate(() => document.querySelector('.topbar') !== null), 'the frame is mounted on ccrc\'s bar, with none of its own').toBe(false);
      const button = frame.locator('figure.mermaid-figure .fig-render-btn');
      expect(await button.count(), 'one Render control: the on-request arm').toBe(1);
      expect(await frame.evaluate(() => [...document.querySelectorAll('figure.mermaid-figure')].map((f) => `${f.getAttribute('data-docreader-draw')}:${f.querySelectorAll('svg').length}`)),
        'before the tap nothing is drawn').toEqual(['on-request:0']);
      await button.scrollIntoViewIfNeeded();
      const inFrame = await button.boundingBox();
      const frameBox = await app.page.locator('.docs-reader iframe').boundingBox();
      const barBottom = await app.page.evaluate(() => document.querySelector('.docs-one-bar')!.getBoundingClientRect().bottom);
      if (inFrame === null || frameBox === null) throw new Error('no box for the Render control or the frame');
      const cx = inFrame.x + inFrame.width / 2;
      const cy = inFrame.y + inFrame.height / 2;
      const hit = await app.page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName ?? null, [cx, cy]);
      const place = { control: inFrame, frame: frameBox, barBottom, viewportH: PHONE.height, hit };
      console.log(`L11-FIGURE ${skin} 412x915 mermaid-render ${JSON.stringify(place)}`);
      expect(inFrame.y, 'the control starts below ccrc\'s bar').toBeGreaterThanOrEqual(barBottom);
      expect(inFrame.y, 'and inside the frame').toBeGreaterThanOrEqual(frameBox.y);
      expect(inFrame.x).toBeGreaterThanOrEqual(frameBox.x);
      expect(inFrame.x + inFrame.width, 'the control is not cut at the frame\'s right edge').toBeLessThanOrEqual(frameBox.x + frameBox.width + 0.5);
      expect(inFrame.y + inFrame.height, 'the control is inside the window').toBeLessThanOrEqual(PHONE.height);
      expect(hit, 'nothing of the console covers the control: a tap at its middle lands on the frame').toBe('IFRAME');
      await button.click();
      await frame.waitForFunction(() => {
        const state = document.querySelector('figure.mermaid-figure')?.getAttribute('data-docreader-draw');
        return state === 'drawn' || state === 'failed';
      }, undefined, { timeout: 90_000 });
      expect(await frame.evaluate(() => [...document.querySelectorAll('figure.mermaid-figure')].map((f) => `${f.getAttribute('data-docreader-draw')}:${f.querySelectorAll('svg').length}`)),
        'the tap drew the figure').toEqual(['drawn:1']);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 180_000);

  it.each(SKIN_IDS)('%s, 599 x 915: still the one bar (the compact width ends at 600)', async (skin) => {
    await at({ width: 599, height: 915, skin }, async ({ page }) => {
      await oneBar(page);
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 599x915 ${JSON.stringify(f)}`);
      expect(f.head).toBe('one-bar');
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: the frame does not move when the row becomes the one bar at ready (refinement (f))', async (skin) => {
    // Every animation frame from the page's start records the head's kind and the reader iframe's top whenever either
    // changes, so the row's last top over a mounted frame (before ready) and the one bar's first top (at ready) are
    // both seen, however short "Formatting…" is.
    const app = await openView({ ...PHONE, skin });
    try {
      const { page } = app;
      await page.addInitScript(() => {
        const w = window as unknown as { __swap: { head: string; top: number; formatting: boolean }[] };
        w.__swap = [];
        const tick = (): void => {
          const head = document.querySelector('.docs-head');
          const frame = document.querySelector('.docs-reader iframe');
          if (head !== null && frame !== null) {
            const kind = head.classList.contains('docs-one-bar') ? 'one-bar' : head.classList.contains('docs-compact') ? 'compact' : 'other';
            const top = frame.getBoundingClientRect().top;
            const last = w.__swap[w.__swap.length - 1];
            if (last === undefined || last.head !== kind || last.top !== top) {
              w.__swap.push({ head: kind, top, formatting: document.querySelector('.doc-formatting') !== null });
            }
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${NAME}`, { waitUntil: 'load' });
      await page.waitForSelector('.docs-head.docs-one-bar', { timeout: 90_000 });
      // The selector wait and the recorder are two readers of the same change, with no order between them: the recorder
      // samples on its next animation frame, so it can still lack the one bar when the wait resolves (issue #3754). Wait
      // for the recorder itself to hold a one-bar sample; past the bound the assertions below say what is missing.
      await page.waitForFunction(
        () => (window as unknown as { __swap: { head: string }[] }).__swap.some((s) => s.head === 'one-bar'),
        undefined, { timeout: 5_000 },
      ).catch(() => undefined);
      const samples = await page.evaluate(() => (window as unknown as { __swap: { head: string; top: number; formatting: boolean }[] }).__swap);
      console.log(`L11-FIGURE ${skin} 412x915 swap ${JSON.stringify(samples)}`);
      const before = samples.filter((s) => s.head === 'compact').at(-1);
      const after = samples.find((s) => s.head === 'one-bar');
      expect(before, 'option 1\'s row was drawn over the mounted frame before ready').toBeDefined();
      expect(after, 'the one bar was drawn').toBeDefined();
      expect(Math.abs(after!.top - before!.top), 'the frame\'s top at the swap').toBeLessThanOrEqual(0.5);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: back, the title, Quick jump and Contents, each at least one tap; the bar one tap tall with its divider; the reading line inside it', async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      const row = await page.evaluate(() => {
        const bar = document.querySelector('.docs-one-bar .docs-compact-bar');
        if (bar === null) return null;
        const rect = (e: Element): { w: number; h: number; bottom: number } => {
          const r = e.getBoundingClientRect();
          return { w: r.width, h: r.height, bottom: r.bottom };
        };
        const read = bar.querySelector('.docs-read');
        return {
          bar: rect(bar),
          divider: getComputedStyle(bar).borderBottomWidth,
          buttons: [...bar.querySelectorAll('button')].map((b) => ({
            name: b.classList.contains('docs-title') ? 'title' : b.getAttribute('aria-label') ?? '', text: b.textContent ?? '', ...rect(b),
          })),
          read: read === null ? null : rect(read),
        };
      });
      console.log(`L11-FIGURE ${skin} 412x915 bar ${JSON.stringify(row)}`);
      expect(row, 'the one bar is drawn').not.toBeNull();
      const r = row!;
      // X6 XR1.5 (on purpose): Reader mode is the bar's last control, after Contents.
      expect(r.buttons.map((b) => b.name)).toEqual([DOCS_HEAD_TEXT.back, 'title', DOCS_TOOL_TEXT.jump, DOCS_TOOL_TEXT.contents, READER_MODE_TEXT.enter]);
      expect(r.buttons[1]?.text, 'the title button holds the document title and the Page details words').toContain(TITLE);
      for (const b of r.buttons) {
        expect(b.w, b.name).toBeGreaterThanOrEqual(TAP);
        expect(b.h, b.name).toBeGreaterThanOrEqual(TAP);
      }
      expect(r.bar.h, 'the bar is one tap tall, its divider inside').toBeLessThanOrEqual(TAP + 0.5);
      expect(r.bar.h, 'the bar is a whole tap tall').toBeGreaterThanOrEqual(TAP - 0.5);
      expect(r.divider, 'the mockup\'s 1 px divider').toBe('1px');
      expect(r.read, 'the reading line is drawn').not.toBeNull();
      expect(r.read!.h, 'the reading line is 2 px tall').toBeCloseTo(2, 1);
      expect(Math.abs(r.read!.bottom - r.bar.bottom), 'the line ends at the bar\'s bottom edge').toBeLessThanOrEqual(0.5);

      // The 2 px line and an inset keyboard focus ring (the title's, then the first tool's) share the bar's bottom 2 px. The
      // outline box is the control's box grown by its outline offset and width, and the boxes' intersection is recorded.
      // Which one paints on top is asserted: the line is `pointer-events: none`, so for one hit test it is made hittable,
      // and a hit test follows paint order. The frame is scrolled to its end first, so the line spans the bar.
      const scrolled = await (await page.locator('.docs-reader iframe').elementHandle())!.contentFrame();
      await scrolled!.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForFunction(() => {
        const read = document.querySelector('.docs-one-bar .docs-read')!.getBoundingClientRect().width;
        return Math.abs(read - document.querySelector('.docs-one-bar .docs-compact-bar')!.getBoundingClientRect().width) <= 1;
      }, undefined, { timeout: 2000 });
      await page.locator('.docs-one-bar .docs-back').focus();
      await page.waitForFunction(() => document.activeElement?.classList.contains('docs-back') === true, undefined, { timeout: 10_000 });
      const rings: unknown[] = [];
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press('Tab');
        rings.push(await page.evaluate(() => {
          const a = document.activeElement as HTMLElement;
          const read = document.querySelector('.docs-one-bar .docs-read')!.getBoundingClientRect();
          const b = a.getBoundingClientRect();
          const cs = getComputedStyle(a);
          const grow = Number.parseFloat(cs.outlineOffset) + Number.parseFloat(cs.outlineWidth);
          const out = { top: b.top - grow, bottom: b.bottom + grow, left: b.left - grow, right: b.right + grow };
          const line = document.querySelector<HTMLElement>('.docs-one-bar .docs-read')!;
          line.style.pointerEvents = 'auto';
          const hit = document.elementFromPoint((b.left + b.right) / 2, Math.max(read.top, out.bottom - 1) + 0.25);
          line.style.pointerEvents = '';
          return {
            lineOnTop: hit === line, hitInFocused: hit !== null && a.contains(hit),
            focused: a.className || a.getAttribute('aria-label'), outline: `${cs.outlineStyle} ${cs.outlineWidth} offset ${cs.outlineOffset}`,
            box: { top: b.top, bottom: b.bottom }, outlineBox: out, read: { top: read.top, bottom: read.bottom, left: read.left, right: read.right },
            readOverBox: read.top < b.bottom && read.bottom > b.top && read.left < b.right && read.right > b.left,
            readOverOutline: read.top < out.bottom && read.bottom > out.top && read.left < out.right && read.right > out.left,
          };
        }));
      }
      console.log(`L11-FIGURE ${skin} 412x915 focus-ring ${JSON.stringify(rings)}`);
      const seen = rings as { focused: string; lineOnTop: boolean; hitInFocused: boolean; readOverOutline: boolean }[];
      expect(seen.map((r) => r.focused), 'Tab reaches the title, then the first tool').toEqual(['docs-title', 'docs-tool']);
      for (const ring of seen) {
        expect(ring.readOverOutline, `${ring.focused}: the probe point lies where the line and the ring overlap`).toBe(true);
        expect(ring.lineOnTop, `${ring.focused}: the reading line paints under the focused control's ring`).toBe(false);
        expect(ring.hitInFocused, `${ring.focused}: the focused control paints over the line there`).toBe(true);
      }
      // Opened with a pointer (no keyboard ring), the title paints its pressed ground; the line stays drawn over it.
      await page.locator('.docs-one-bar .docs-title').click();
      await page.waitForFunction(() => document.querySelector('.docs-one-bar .docs-title')?.getAttribute('aria-expanded') === 'true');
      const pressed = await page.evaluate(() => {
        const t = document.querySelector<HTMLElement>('.docs-one-bar .docs-title')!;
        const line = document.querySelector<HTMLElement>('.docs-one-bar .docs-read')!;
        const b = t.getBoundingClientRect();
        const r = line.getBoundingClientRect();
        line.style.pointerEvents = 'auto';
        const hit = document.elementFromPoint((b.left + b.right) / 2, r.top + 1);
        line.style.pointerEvents = '';
        return { focusVisible: t.matches(':focus-visible'), lineOnTop: hit === line, ground: getComputedStyle(t).backgroundColor };
      });
      console.log(`L11-FIGURE ${skin} 412x915 pressed-title ${JSON.stringify(pressed)}`);
      expect(pressed.focusVisible, 'a pointer opened it: no keyboard ring').toBe(false);
      expect(pressed.lineOnTop, 'the reading line stays drawn over an open title\'s pressed ground').toBe(true);
    });
  }, 120_000);

  it.each(SKIN_IDS)("%s, 412 x 915: Quick jump and Contents toggle the frame's tools from ccrc's buttons", async (skin) => {
    const app = await openLeaf({ ...PHONE, skin }, HEADED_TREE, NAME, HEADED_DOC);
    try {
      const { page } = app;
      await page.waitForSelector('.docs-head.docs-one-bar', { timeout: 30_000 });
      const handle = await page.locator('.docs-reader iframe').elementHandle({ timeout: 30_000 });
      const frame = (await handle?.contentFrame())!;
      const tocOpen = (): Promise<boolean> => frame.evaluate(() => document.querySelector('[data-docreader-root]')?.classList.contains('toc-open') === true);
      const inJump = (): Promise<boolean> => frame.evaluate(() => document.querySelector('.jump')?.contains(document.activeElement) === true);
      const contents = page.getByRole('button', { name: DOCS_TOOL_TEXT.contents });
      const jump = page.getByRole('button', { name: DOCS_TOOL_TEXT.jump });
      // #2903: the Quick jump wait timed out about one run in five (fix round 2, item 6, first saw it; its report then
      // read "frame activeElement body; frame hasFocus true" every time). The frame is sandboxed, so Chrome runs it in a
      // process of its own. A press that moved the focus to ccrc's button sent the frame its loss of the focus apart
      // from the command the tap posts; when the loss arrived second, it took the focus back out of Quick jump's field
      // after the dialog had opened (measured: the field's focusin, the dialog's open, then the field's focusout and the
      // frame window's blur and focus). The tools now take no focus on a press (DocsHead's keepFrameFocus). So the case
      // counts every focus a tool takes in ccrc's page over all four taps, and it must stay 0: a press that takes the
      // focus again goes red on every run, in either order of arrival. (The frame's window is not watched for a blur:
      // the library's own Contents close blurs it once as it hands the focus back, even when the press took none.)
      await page.evaluate(() => {
        const w = window as unknown as { __toolFocus: number };
        w.__toolFocus = 0;
        document.addEventListener('focusin', (e) => {
          if (e.target instanceof Element && e.target.closest('.docs-tool') !== null) w.__toolFocus += 1;
        }, true);
      });
      // Each tap is watched from inside the frame: armed before the tap, the watch settles on the first focus change or
      // class change that reaches the state the tap should set (an event, never a timed poll), or on its 5 s bound, which
      // is there only for the report: a watch that runs out prints where the focus is, in the host and in the frame.
      type Want = 'toc-open' | 'toc-closed' | 'in-jump' | 'out-of-jump';
      const say = (el: Element | null): string => el === null ? 'null'
        : `${el.tagName.toLowerCase()}${el.id === '' ? '' : `#${el.id}`}${el.className === '' || typeof el.className !== 'string' ? '' : `.${el.className.trim().split(/\s+/).join('.')}`}${el.getAttribute('aria-label') === null ? '' : `[${el.getAttribute('aria-label')}]`}`;
      const tap = async (button: typeof jump, want: Want): Promise<void> => {
        await frame.evaluate((wanted: Want) => {
          const holds = (): boolean => {
            const open = document.querySelector('[data-docreader-root]')?.classList.contains('toc-open') === true;
            const inField = document.querySelector('.jump')?.contains(document.activeElement) === true;
            return wanted === 'toc-open' ? open : wanted === 'toc-closed' ? !open : wanted === 'in-jump' ? inField : !inField;
          };
          const w = window as unknown as { __tap: Promise<boolean> };
          w.__tap = new Promise<boolean>((resolve) => {
            const watch = new MutationObserver(() => check());
            const settle = (reached: boolean): void => {
              watch.disconnect();
              document.removeEventListener('focusin', soon, true);
              document.removeEventListener('focusout', soon, true);
              resolve(reached);
            };
            const check = (): void => { if (holds()) settle(true); };
            // A focusout is dispatched before the focus has moved, so it checks again once the move is done.
            const soon = (): void => { check(); setTimeout(check, 0); };
            watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
            document.addEventListener('focusin', soon, true);
            document.addEventListener('focusout', soon, true);
            setTimeout(() => settle(holds()), 5000);
          });
        }, want);
        await button.click();
        if (await frame.evaluate(() => (window as unknown as { __tap: Promise<boolean> }).__tap)) return;
        const host = await page.evaluate(`(${say.toString()})(document.activeElement)`).catch(() => 'unreadable');
        const inner = await frame.evaluate(`(${say.toString()})(document.activeElement)`).catch(() => 'unreadable');
        const frameHasFocus = await frame.evaluate(() => document.hasFocus()).catch(() => 'unreadable');
        console.log(`L11-FOCUS-TIMEOUT ${want}: host activeElement ${String(host)}; frame activeElement ${String(inner)}; frame hasFocus ${String(frameHasFocus)}`);
        throw new Error(`the tap did not reach ${want} within 5 s`);
      };
      await tap(contents, 'toc-open');
      expect(await tocOpen(), 'the first tap opens Contents').toBe(true);
      await tap(contents, 'toc-closed');
      expect(await tocOpen(), 'the second tap closes it').toBe(false);
      await tap(jump, 'in-jump');
      expect(await inJump(), 'the first tap puts focus in Quick jump').toBe(true);
      await tap(jump, 'out-of-jump');
      expect(await inJump(), 'the second tap takes it out').toBe(false);
      const toolFocus = await page.evaluate(() => (window as unknown as { __toolFocus: number }).__toolFocus);
      console.log(`L11-FIGURE ${skin} 412x915 tools-focus ${JSON.stringify({ toolFocus })}`);
      expect(toolFocus, 'no press on a tool took the focus in ccrc\'s page, so the frame kept it (#2903)').toBe(0);
      console.log(`L11-FIGURE ${skin} 412x915 tools {"contents":"toggles","jump":"toggles"}`);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS)("%s, 412 x 915: the reading line follows the frame's scroll", async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      const handle = await page.locator('.docs-reader iframe').elementHandle({ timeout: 30_000 });
      const frame = (await handle?.contentFrame())!;
      const widths = (): Promise<{ read: number; bar: number }> => page.evaluate(() => ({
        read: document.querySelector('.docs-one-bar .docs-read')!.getBoundingClientRect().width,
        bar: document.querySelector('.docs-one-bar .docs-compact-bar')!.getBoundingClientRect().width,
      }));
      const top = await widths();
      expect(top.read, 'at the top the line is under 2 % of the bar').toBeLessThan(top.bar * 0.02);
      await frame.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForFunction(() => {
        const read = document.querySelector('.docs-one-bar .docs-read')!.getBoundingClientRect().width;
        const bar = document.querySelector('.docs-one-bar .docs-compact-bar')!.getBoundingClientRect().width;
        return Math.abs(read - bar) <= 1;
      }, undefined, { timeout: 2000 });
      const end = await widths();
      console.log(`L11-FIGURE ${skin} 412x915 reading-line ${JSON.stringify({ top, end })}`);
      expect(Math.abs(end.read - end.bar), 'at the end the line is the bar\'s width').toBeLessThanOrEqual(1);
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: the title opens the details panel; Escape closes it, focus back on the title (refinement (k))', async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      const title = page.locator('.docs-one-bar .docs-title');
      expect(await page.locator('.docs-truth').isVisible(), 'the truth line is behind the tap').toBe(false);
      await title.click();
      expect(await title.getAttribute('aria-expanded')).toBe('true');
      expect(await page.locator('.docs-truth').isVisible()).toBe(true);
      const panel = page.locator('.docs-more-panel');
      expect(await panel.getByRole('link', { name: DOCS_HEAD_TEXT.github }).isVisible(), 'View on GitHub, with its words').toBe(true);
      expect(await panel.getByRole('button', { name: DOCS_HEAD_TEXT.share }).isVisible(), 'Share, with its word').toBe(true);
      expect(await panel.getByRole('button', { name: DOCS_HEAD_TEXT.exportPlainView }).isVisible(), 'Export, with its words').toBe(true);
      // Escape is pressed from inside the open panel, so the panel's own handler and the focus's return to the title are
      // what close it: a click leaves focus on the title, where the title's handler alone would do.
      await panel.getByRole('button', { name: DOCS_HEAD_TEXT.copyCommit }).focus();
      expect(await page.evaluate(() => document.activeElement?.closest('.docs-more-panel') !== null), 'focus is in the panel').toBe(true);
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 412x915 panel-open ${JSON.stringify(f)}`);
      expect(f.frameTop, 'the frame stays under the open panel').toBeGreaterThan(CONSOLE_PART_MAX);
      await page.keyboard.press('Escape');
      expect(await title.getAttribute('aria-expanded')).toBe('false');
      expect(await page.locator('.docs-truth').isVisible()).toBe(false);
      expect(await page.evaluate(() => document.activeElement?.classList.contains('docs-title') ?? false), 'focus is on the title').toBe(true);
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: a draft in a ref view of a long branch; the ref is cut, the draft badge is whole and inside the title (refinement (g))', async (skin) => {
    const app = await openView({ ...PHONE, skin }, draftTree());
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${NAME}?ref=${LONG_BRANCH}`, { waitUntil: 'load' });
      await app.page.waitForFunction(() => document.querySelector('.docs-one-bar .docs-compact-where .docs-badge') !== null, undefined, { timeout: 60_000 });
      const got = await app.page.evaluate(() => {
        const rect = (sel: string): { left: number; right: number; top: number; mid: number } | null => {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          return r === undefined ? null : { left: r.left, right: r.right, top: r.top, mid: (r.top + r.bottom) / 2 };
        };
        const text = document.querySelector('.docs-compact-where-ref');
        const badge = document.querySelector('.docs-one-bar .docs-compact-where .docs-badge');
        return {
          label: rect('.docs-title'), badge: rect('.docs-one-bar .docs-compact-where .docs-badge'), ref: rect('.docs-compact-where-ref'),
          textCut: text === null ? null : text.scrollWidth > text.clientWidth,
          badgeWhole: badge === null ? null : badge.scrollWidth <= badge.clientWidth + 1,
          words: badge?.textContent ?? null,
        };
      });
      console.log(`L11-FIGURE ${skin} 412x915 long-branch-draft ${JSON.stringify(got)}`);
      expect(got.textCut, 'the long ref overflows and is cut').toBe(true);
      expect(got.badgeWhole, 'the badge is not cut').toBe(true);
      expect(got.label).not.toBeNull();
      expect(got.badge).not.toBeNull();
      expect(got.badge!.left).toBeGreaterThanOrEqual(got.label!.left - 0.5);
      expect(got.badge!.right, 'the badge lies inside the title').toBeLessThanOrEqual(got.label!.right + 0.5);
      // The badge stays on the ref's line (the ref's span is in this fixture, so it is the one measured): were the row to
      // stack them, the badge would sit lower and still be inside the title. The two are centred on one line, and the badge
      // is the taller box, so their tops differ by 1.4 px and their centres by none: the centres are compared.
      expect(got.ref).not.toBeNull();
      expect(Math.abs(got.badge!.mid - got.ref!.mid), 'the badge is on the ref\'s line').toBeLessThanOrEqual(1);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: a ref view of a leaf under a 46-character directory still draws the ref, and the badge is inside the title (refinement (g))', async (skin) => {
    const leaf = `${LONG_DIR}/${NAME}`;
    const app = await openView({ ...PHONE, skin }, draftTree(leaf), leaf);
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${leaf}?ref=${LONG_BRANCH}`, { waitUntil: 'load' });
      await app.page.waitForFunction(() => document.querySelector('.docs-one-bar .docs-compact-where-ref') !== null, undefined, { timeout: 60_000 });
      const got = await app.page.evaluate(async () => {
        await document.fonts.ready;
        const box = (sel: string): { left: number; right: number; width: number } | null => {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          return r === undefined ? null : { left: r.left, right: r.right, width: r.width };
        };
        // The separator's own space is drawn: the first character of the ref's text has a box of its own.
        const ref = document.querySelector('.docs-compact-where-ref');
        const first = document.createRange();
        if (ref?.firstChild != null) { first.setStart(ref.firstChild, 0); first.setEnd(ref.firstChild, 1); }
        return {
          label: box('.docs-title'), crumb: box('.docs-compact-where-crumb'), ref: box('.docs-compact-where-ref'),
          badge: box('.docs-one-bar .docs-compact-where .docs-badge'), separatorW: first.getBoundingClientRect().width,
          refText: ref?.textContent ?? null,
        };
      });
      console.log(`L11-FIGURE ${skin} 412x915 long-directory-ref ${JSON.stringify(got)}`);
      expect(got.ref, 'the ref is drawn').not.toBeNull();
      expect(got.ref!.width, 'the ref has room for at least four mono characters').toBeGreaterThan(24);
      expect(got.separatorW, 'the separator\'s space is drawn').toBeGreaterThan(0);
      expect(got.badge).not.toBeNull();
      expect(got.label).not.toBeNull();
      expect(got.badge!.right, 'the badge lies inside the title').toBeLessThanOrEqual(got.label!.right + 0.5);
      expect(got.ref!.right, 'the ref ends before the badge').toBeLessThanOrEqual(got.badge!.left + 0.5);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS)('%s, mounted at 412 x 915, then turned to 915 x 412: the one bar stays, its tools still there (refinement (f))', async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      await page.setViewportSize({ width: 915, height: 412 });
      await page.waitForFunction(() => innerWidth === 915 && innerHeight === 412, undefined, { timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 412x915-then-915x412 ${JSON.stringify(f)}`);
      expect(await page.locator('.docs-head.docs-one-bar').count(), 'the one bar stays').toBe(1);
      expect(await page.getByRole('button', { name: DOCS_TOOL_TEXT.jump }).isVisible(), 'Quick jump is still drawn').toBe(true);
      expect(f.frameBar, 'the frame keeps ccrc\'s bar').toBe(false);
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, mounted at 412 x 915, then widened to 1280 x 915: the phone-born one bar persists without a full row', async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      await oneBar(page);
      await page.setViewportSize({ width: 1280, height: 915 });
      await page.waitForFunction(() => innerWidth === 1280, undefined, { timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const f = await measure(page);
      console.log(`L11-FIGURE ${skin} 412x915-then-1280x915 ${JSON.stringify(f)}`);
      expect(await page.locator('.docs-head.docs-one-bar').count(), 'the one bar persists').toBe(1);
      expect(await page.getByRole('button', { name: DOCS_TOOL_TEXT.jump }).isVisible(), 'Quick jump is still drawn').toBe(true);
      expect(await page.locator('.docs-head.docs-full').count(), 'no full head is mounted').toBe(0);
      expect(await page.locator('.docs-head-bar').count(), 'no full row is mounted').toBe(0);
      expect(f.frameBar, 'the frame still has no bar of its own').toBe(false);
    });
  }, 120_000);
});

describe("option 1's row stays where the reader is not up (refinement (f))", () => {
  /** Opens the text leaf at 412 x 915 (no reader draws it), runs `check`, closes the context whatever happens. */
  async function onText(skin: string, check: (app: OpenedApp) => Promise<void>): Promise<void> {
    const app = await openView({ ...PHONE, skin }, TEXT_TREE, TEXT_NAME, 'text');
    try {
      const fileAnswer = app.page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/file'), { timeout: 30_000 });
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${TEXT_NAME}`, { waitUntil: 'load' });
      await app.page.waitForFunction((body) => document.querySelector('pre.doc-plain')?.textContent === body, TEXT_BODY, { timeout: 30_000 });
      await app.page.waitForSelector('.docs-head.docs-compact', { timeout: 30_000 });
      const answered = (await (await fileAnswer).json()) as { contentClass: string; show: { path: string; blob: string; size: number; sha256: string } };
      expect({ contentClass: answered.contentClass, path: answered.show.path, blob: answered.show.blob, size: answered.show.size, sha256: answered.show.sha256 },
        'the file request was made and its answer agrees with the listed fixture')
        .toEqual({ contentClass: 'text', path: TEXT_NAME, blob: TEXT_BLOB, size: TEXT_SIZE, sha256: TEXT_SHA256 });
      expect(await app.page.locator('.docs-reader iframe').count(), 'no reader iframe').toBe(0);
      expect(await app.page.locator('.docs-head.docs-one-bar').count(), 'not the one bar').toBe(0);
      await check(app);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }

  it.each(SKIN_IDS)('%s, 412 x 915: back, Share, Export and Page details, each at least one tap, on a row one tap tall', async (skin) => {
    await onText(skin, async ({ page }) => {
      const row = await page.evaluate(() => {
        const bar = document.querySelector('.docs-compact-bar');
        if (bar === null) return null;
        const box = (e: Element): { w: number; h: number } => {
          const r = e.getBoundingClientRect();
          return { w: r.width, h: r.height };
        };
        return {
          bar: box(bar),
          divider: getComputedStyle(bar).borderBottomWidth,
          buttons: [...bar.querySelectorAll('button')].map((b) => ({ name: b.getAttribute('aria-label') ?? '', ...box(b) })),
          lines: [...bar.querySelectorAll('.docs-compact-where, .docs-compact-name')].map((e) => box(e).h),
        };
      });
      console.log(`L11-FIGURE ${skin} 412x915 text-row ${JSON.stringify(row)}`);
      expect(row, 'the compact row is drawn').not.toBeNull();
      const r = row!;
      expect(r.buttons.map((b) => b.name).slice(0, 3)).toEqual([DOCS_HEAD_TEXT.back, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.export]);
      expect(r.buttons[3]?.name).toMatch(/^Page details/);
      expect(r.buttons).toHaveLength(4);
      for (const b of r.buttons) {
        expect(b.w, b.name).toBeGreaterThanOrEqual(TAP);
        expect(b.h, b.name).toBeGreaterThanOrEqual(TAP);
      }
      expect(r.bar.h, 'the row is one tap tall, its divider inside').toBeLessThanOrEqual(TAP + 0.5);
      expect(r.bar.h, 'the row is a whole tap tall').toBeGreaterThanOrEqual(TAP - 0.5);
      expect(r.divider, 'the mockup\'s 1 px divider').toBe('1px');
      expect(r.lines.reduce((s, h) => s + h, 0), 'the label\'s two lines fit the row').toBeLessThanOrEqual(TAP);
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: Page details opens the truth line under the row, above the text; Escape closes it, focus back on the button (refinement (d))', async (skin) => {
    await onText(skin, async ({ page }) => {
      const more = page.locator('.docs-compact-bar .docs-more');
      expect(await more.count(), 'Page details is on the row').toBe(1);
      expect(await page.locator('.docs-truth').isVisible(), 'the truth line is behind the tap').toBe(false);
      const bottomOf = (sel: string): Promise<number> => page.evaluate((s) => document.querySelector(s)!.getBoundingClientRect().bottom, sel);
      const closedHeadBottom = await bottomOf('.docs-head');
      await more.click();
      expect(await more.getAttribute('aria-expanded')).toBe('true');
      expect(await page.locator('.docs-truth').isVisible()).toBe(true);
      // Escape is pressed from inside the open panel, so the panel's own handler and the focus's return to the button are
      // what close it: a click leaves focus on the button, where the button's handler alone would do.
      await page.locator('.docs-more-panel').getByRole('button', { name: DOCS_HEAD_TEXT.copyCommit }).focus();
      expect(await page.evaluate(() => document.activeElement?.closest('.docs-more-panel') !== null), 'focus is in the panel').toBe(true);
      expect(await page.locator('.docs-more-panel').getByRole('link', { name: DOCS_HEAD_TEXT.github }).isVisible()).toBe(true);
      const panelBottom = await bottomOf('.docs-more-panel');
      const bodyTop = await page.evaluate(() => document.querySelector('pre.doc-plain')!.getBoundingClientRect().top);
      console.log(`L11-FIGURE ${skin} 412x915 text-panel-open ${JSON.stringify({ closedHeadBottom, panelBottom, bodyTop })}`);
      expect(bodyTop, 'the text begins at or below the open panel').toBeGreaterThanOrEqual(panelBottom - 0.5);
      expect(bodyTop, 'the text is below the closed header').toBeGreaterThan(closedHeadBottom);
      await page.keyboard.press('Escape');
      expect(await more.getAttribute('aria-expanded')).toBe('false');
      expect(await page.locator('.docs-more-panel').isHidden(), 'the panel is hidden').toBe(true);
      expect(await page.evaluate(() => document.activeElement?.classList.contains('docs-more') ?? false), 'focus is on Page details')
        .toBe(true);
    });
  }, 120_000);
});


/** The desk head's figure (desk-nav Part B, D-8101): at 1280 x 800 under a mouse, the doc title's top in the page. The
 *  base measured 378 in Refined, with a head of three 44 px rows and their gaps; the head is now one row and one dense
 *  line, and this tree measured 310 in Instrument and 306 in Refined. The reader frame's own bar (101 px to the title
 *  inside the frame) stays until the library take-up moves it into the head row, so the pin is this tree's figure: the
 *  next 10 px step above 310 (departure b-before-take-up). */
const DESK_TITLE_MAX = 320;
/** The dense line's height under a mouse (`--docs-line-h` inside `@media (pointer: fine)`). */
const DENSE = 28;
/** A leaf three directories down, so the row has middle crumbs to give way. */
const DEEP = `${LONG_DIR}/${NAME}`;
const DEEP_TREE = treeOk({ entries: [entry(SECTION, DEEP, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });

interface Box { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number; readonly height: number; readonly mid: number }
interface Control extends Box { readonly name: string }
interface RowFigure {
  readonly head: Box | null; readonly row: Box | null; readonly truth: Box | null; readonly back: Box | null; readonly here: Box | null;
  readonly commit: Box | null; readonly chip: Box | null; readonly controls: readonly Control[]; readonly truthControls: readonly Control[];
  readonly words: readonly { readonly text: string; readonly shown: boolean; readonly cut: boolean }[];
  /** Reader mode's own word, apart from `words` (the row's first stage hides those and keeps this one). */
  readonly readerWords: readonly { readonly text: string; readonly shown: boolean; readonly cut: boolean }[];
  readonly fine: boolean; readonly scrollW: number; readonly innerW: number; readonly folded: boolean; readonly crumbCut: boolean;
  readonly rowW: number;
}

/** The full head's geometry, read in the page. */
async function rowFigure(page: Page): Promise<RowFigure> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const box = (e: Element | null | undefined): Box | null => {
      if (e === null || e === undefined) return null;
      const b = e.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, mid: (b.top + b.bottom) / 2 };
    };
    const control = (e: Element): Control => ({ name: e.getAttribute('aria-label') ?? e.textContent ?? '', ...box(e)! });
    const head = document.querySelector('.docs-head.docs-full');
    const row = head?.querySelector(':scope > .docs-head-bar') ?? null;
    const truth = head?.querySelector(':scope > .docs-truth') ?? null;
    const shown = (e: Element): boolean => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
    return {
      head: box(head), row: box(row), truth: box(truth), back: box(row?.querySelector('.docs-back')),
      here: box(row?.querySelector('.docs-crumb-here')), commit: box(truth?.querySelector('.docs-truth-commit')),
      chip: box(truth?.querySelector('.docs-fresh')),
      controls: row === null ? [] : [...row.querySelectorAll('button, a')].filter(shown).map(control),
      truthControls: truth === null ? [] : [...truth.querySelectorAll('button')].filter(shown).map(control),
      words: row === null ? [] : [...row.querySelectorAll('.docs-action-words')].map((w) => ({
        text: w.textContent ?? '', shown: shown(w), cut: w.scrollWidth > w.clientWidth + 0.5,
      })),
      // Reader mode's own word (X6 XR1.5): its span is `.docs-reader-words`, which the row's first stage keeps.
      readerWords: row === null ? [] : [...row.querySelectorAll('.docs-reader-words')].map((w) => ({
        text: w.textContent ?? '', shown: shown(w), cut: w.scrollWidth > w.clientWidth + 0.5,
      })),
      fine: matchMedia('(pointer: fine)').matches,
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
      folded: row?.querySelector('.docs-crumbs-more') !== null && row?.querySelector('.docs-crumbs-more') !== undefined,
      crumbCut: row === null ? false : [...row.querySelectorAll('.docs-crumb, .docs-crumb-here')].some((c) => c.scrollWidth > c.clientWidth + 0.5),
      rowW: row?.getBoundingClientRect().width ?? Number.NaN,
    };
  });
}

describe('the desk head (desk-nav Part B)', () => {
  it.each([INSTRUMENT, REFINED])(`1280 x 800, %s: the title is at most ${DESK_TITLE_MAX} px down, the head at most ${HEAD_MAX}`, async (skin) => {
    await at({ width: 1280, height: 800, skin }, async ({ page }) => {
      const f = await measure(page);
      const r = await rowFigure(page);
      const headH = r.truth!.bottom - r.head!.top;
      console.log(`PHH-FIGURE ${skin} 1280x800 desk ${JSON.stringify({ ...f, headH, fine: r.fine })}`);
      expect(f.head).toBe('full');
      expect(r.fine, 'a mouse').toBe(true);
      expect(f.frameScroll, 'the frame is at its top').toBe(0);
      expect(headH, 'the head, from its top to the bottom of the truth line').toBeLessThanOrEqual(HEAD_MAX);
      expect(f.above, 'px above the title').toBeLessThanOrEqual(DESK_TITLE_MAX);
    });
  }, 120_000);

  it.each([INSTRUMENT, REFINED])('1280 x 800, %s: the row is one line, and the truth line one dense line holding its chip and commit', async (skin) => {
    await at({ width: 1280, height: 800, skin }, async ({ page }) => {
      // X6 XR1.5 (on purpose): the row is settled once Reader mode's control is drawn, which is when the frame is ready.
      await readerEntryDrawn(page);
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} 1280x800 row ${JSON.stringify({ row: r.row, truth: r.truth, controls: r.controls.map((c) => [c.name, c.height]), words: r.words, readerWords: r.readerWords })}`);
      // X6 XR1.5 (on purpose): Reader mode leads the actions, after the crumbs and before GitHub. Open in browser is last (wave 73).
      expect(r.controls.map((c) => c.name)).toEqual([DOCS_HEAD_TEXT.back, 'Docs', PROJECT, SECTION, READER_MODE_TEXT.enter, DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView, OPEN_NAME, DOCS_HEAD_TEXT.more]);
      for (const c of [...r.controls, r.here!]) {
        expect(Math.abs(c.mid - r.back!.mid), `${'name' in c ? c.name : 'the page crumb'} on the row's line`).toBeLessThanOrEqual(1);
      }
      expect(r.row!.height, 'the row is one tap tall').toBeLessThanOrEqual(TAP + 0.5);
      // X6 XR1.5 (on purpose; the coordinator's ruling): Reader mode's own word makes the row's first stage the one this row
      // stands at, so GitHub, Share and Export show as icons (each keeping its name, measured above, and its tooltip) and
      // Reader mode keeps its word. Before it, every action showed its words here.
      expect(r.words.map((w) => [w.text, w.shown, w.cut]), "the neighbours' words are hidden").toEqual([
        ['GitHub', false, false], ['Share', false, false], [DOCS_HEAD_TEXT.exportPlainView, false, false],
      ]);
      expect(r.readerWords.map((w) => [w.text, w.shown, w.cut]), 'Reader mode keeps its word').toEqual([[READER_MODE_TEXT.enter, true, false]]);
      expect(r.truth!.height, 'the dense line').toBeLessThanOrEqual(DENSE + 0.5);
      for (const [what, b] of [['the chip', r.chip], ['the commit', r.commit]] as const) {
        expect(b, what).not.toBeNull();
        expect(b!.top, what).toBeGreaterThanOrEqual(r.truth!.top - 0.5);
        expect(b!.bottom, what).toBeLessThanOrEqual(r.truth!.bottom + 0.5);
        expect(b!.left, what).toBeGreaterThanOrEqual(r.truth!.left - 0.5);
        expect(b!.right, what).toBeLessThanOrEqual(r.truth!.right + 0.5);
      }
    });
  }, 120_000);

  it.each(SKIN_IDS)("%s, at 600 the action words give way first (fix round 2): the actions are icons on the crumbs' line, each keeping its name, and the page's name shows", async (skin) => {
    await at({ width: 600, height: 960, skin }, async ({ page }) => {
      await readerEntryDrawn(page);
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} 600x960 deep-row ${JSON.stringify({ rowW: r.rowW, folded: r.folded, crumbCut: r.crumbCut, words: r.words, readerWords: r.readerWords })}`);
      // A touch screen at 600 (wave 91, item 7): the row's fifth stage has taken View on GitHub out of the row, so its icons are Share's
      // and Export's; View on GitHub keeps its name in the open Page details (the cases at 900 and below pin that move).
      expect(r.words.length).toBe(2);
      expect(r.words.some((w) => w.shown), 'no word shows').toBe(false);
      expect(r.folded, 'the middle crumbs are folded').toBe(true);
      expect(r.controls.map((c) => c.name)).toEqual(expect.arrayContaining([DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView]));
      expect(r.controls.map((c) => c.name), 'View on GitHub is not in the row').not.toContain(DOCS_HEAD_TEXT.github);
      await page.locator('.docs-head-bar .docs-actions > .docs-more').click();
      expect(await page.locator('.docs-more-panel').getByRole('link', { name: DOCS_HEAD_TEXT.github }).isVisible(), 'View on GitHub is in the open Page details').toBe(true);
      for (const c of r.controls) expect(Math.abs(c.mid - r.back!.mid), `${c.name} on the row's line`).toBeLessThanOrEqual(1);
      expect(r.here!.right - r.here!.left, "the page's name").toBeGreaterThanOrEqual(TAP);
      expect(r.scrollW, 'no sideways scroll').toBeLessThanOrEqual(r.innerW);
    }, DEEP_TREE, DEEP);
  }, 120_000);

  it.each(SKIN_IDS.flatMap((skin) => ([
    [600, 960, true, false],
    [768, 1024, true, true],
    [1280, 800, false, true],
  ] as const).map(([w, h, folded, github]) => [skin, w, h, folded, github] as const)))('%s, %i x %i: the full head, no sideways scroll; crumbs folded: %s; View on GitHub in the row: %s', async (skin, width, height, folded, githubInRow) => {
    await at({ width, height, skin }, async ({ page }) => {
      await readerEntryDrawn(page);
      const f = await measure(page);
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} ${width}x${height} ${JSON.stringify({ ...f, headH: r.truth!.bottom - r.head!.top, fine: r.fine })}`);
      expect(f.head).toBe('full');
      expect(f.frameBar, 'a frame mounted at a desk width keeps its own bar').toBe(true);
      // SC5.2: the desk row's Page details, exactly one, the last child of the row's actions, drawn whole inside the row.
      expect(await page.locator('.docs-more').count()).toBe(1);
      expect(await page.locator('.docs-head-bar .docs-actions > .docs-more:last-child').count(), 'the last child of the row\'s actions').toBe(1);
      expect(await page.locator('.docs-more').isVisible(), 'Page details is drawn').toBe(true);
      expect(await page.locator('.docs-truth').isVisible()).toBe(true);
      // Wave 91, item 7: a touch screen at 600 is at the row's fifth stage, where View on GitHub is in Page details (open it to see it).
      expect(await page.locator('.docs-head-bar .docs-actions').getByRole('link', { name: DOCS_HEAD_TEXT.github }).count(), 'View on GitHub in the row').toBe(githubInRow ? 1 : 0);
      if (!githubInRow) {
        await page.locator('.docs-head-bar .docs-actions > .docs-more').click();
        expect(await page.locator('.docs-more-panel').getByRole('link', { name: DOCS_HEAD_TEXT.github }).isVisible(), 'View on GitHub in the open Page details').toBe(true);
      }
      expect(r.folded).toBe(folded);
      expect(r.scrollW, 'no sideways scroll').toBeLessThanOrEqual(r.innerW);
    }, DEEP_TREE, DEEP);
  }, 120_000);

  it.each(SKIN_IDS)('%s, 600 x 960 under a mouse: the truth line is dense there too, on at most two lines (its facts wrap rather than clip, F2), and nothing scrolls sideways', async (skin) => {
    await at({ width: 600, height: 960, skin, pointer: 'fine' }, async ({ page }) => {
      const f = await measure(page);
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} 600x960 mouse ${JSON.stringify({ ...f, headH: r.truth!.bottom - r.head!.top, fine: r.fine })}`);
      expect(f.head).toBe('full');
      expect(r.fine, 'a mouse').toBe(true);
      expect(r.truth!.height, 'two dense lines at most').toBeLessThanOrEqual(2 * DENSE + 0.5);
      expect(r.truth!.bottom - r.head!.top, 'the head').toBeLessThanOrEqual(HEAD_MAX + DENSE);
      expect(r.row!.height, 'the row is one line, its actions as icons (fix round 2)').toBeLessThanOrEqual(TAP + 0.5);
      expect(r.scrollW, 'no sideways scroll').toBeLessThanOrEqual(r.innerW);
    }, DEEP_TREE, DEEP);
  }, 120_000);

  it.each(SKIN_IDS)('%s, a row narrower than the container query hides the action words, and each action keeps its name', async (skin) => {
    // No leaf at 600 px or wider has a row under the query's 530 px in either skin, so the head is narrowed here by hand
    // to 500 px: the container query keys on the row's own width, whatever narrows it.
    await at({ width: 1280, height: 800, skin }, async ({ page }) => {
      await readerEntryDrawn(page);
      await page.evaluate(() => { (document.querySelector('.docs-head.docs-full') as HTMLElement).style.width = '500px'; });
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} 1280x800 narrowed-row ${JSON.stringify({ rowW: r.rowW, words: r.words, readerWords: r.readerWords, controls: r.controls.map((c) => c.name) })}`);
      expect(r.rowW).toBeLessThan(530);
      expect(r.words.length).toBe(3);
      expect(r.words.some((w) => w.shown), 'no word shows').toBe(false);
      // X6 XR1.5 (on purpose): the container query hides Reader mode's word at the width where it hid every word before.
      expect(r.readerWords.length).toBe(1);
      expect(r.readerWords.some((w) => w.shown), "Reader mode's word is hidden by the query too").toBe(false);
      expect(r.controls.map((c) => c.name)).toEqual(expect.arrayContaining([DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView]));
    });
  }, 120_000);

  it.each(SKIN_IDS)('%s, 412 x 915: a listing below 600 px draws the head as main draws it, its figure equal to the base (F2(b))', async (skin) => {
    const app = await openView({ width: 412, height: 915, skin }, DEEP_TREE, DEEP);
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${LONG_DIR}/`, { waitUntil: 'load' });
      await app.page.waitForFunction(() => document.querySelector('.docs-head .docs-actions') !== null, undefined, { timeout: 30_000 });
      const got = await app.page.evaluate(async () => {
        await document.fonts.ready;
        const head = document.querySelector('.docs-head');
        const top = (sel: string): number => document.querySelector(sel)?.getBoundingClientRect().top ?? Number.NaN;
        const h = head?.getBoundingClientRect();
        return {
          full: document.querySelector('.docs-full') !== null,
          kids: [...(head?.children ?? [])].map((c) => c.className),
          headTop: h?.top ?? Number.NaN, headH: h?.height ?? Number.NaN,
          bar: top('.docs-head-bar'), truth: top('.docs-truth'), actions: top('.docs-head > .docs-actions'),
        };
      });
      console.log(`PHH-FIGURE ${skin} 412x915 listing ${JSON.stringify(got)}`);
      expect(got.full, 'no desk head below 600 px').toBe(false);
      expect(got.kids).toEqual(['docs-head-bar', 'docs-truth', 'docs-actions']);
      // The base (main at 435773d66) measured this listing's head at 224.5 px, its truth line at 92.5 and its actions at
      // 188.5, from a head top of 8.
      expect({ headH: got.headH, truth: got.truth - got.headTop, actions: got.actions - got.headTop }, 'the base\'s figure')
        .toEqual({ headH: 224.5, truth: 84.5, actions: 180.5 });
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Fix round 1, F2: the states whose truth line is longest. A failed fetch's chip carries its sentence and the last good
  // fetch's age; a diverged local branch carries the relation in the warning tone; a dangling origin/HEAD adds its note.
  // At each width every fact lies wholly inside the head, and the line never scrolls: it wraps rather than clip.
  const FAILED_DEEP = ((): ReturnType<typeof treeOk> => {
    const base = DEEP_TREE;
    const MIN = 60_000;
    return { ...base, freshness: { ...base.freshness, stamp: { okAgeMs: 179 * MIN, attemptAgeMs: 4 * MIN, lastOutcome: 'fetch-transport', okCommit: COMMIT_A } } };
  })();
  const DIVERGED_DEEP = ((): ReturnType<typeof treeOk> => ({
    ...DEEP_TREE,
    ref: { ...DEEP_TREE.ref, requested: 'lane-a', served: 'refs/heads/lane-a', name: 'lane-a', side: 'local', via: 'local', relation: 'diverged', counterpart: { ref: 'refs/remotes/origin/lane-a', commit: COMMIT_B, ahead: 2, behind: 3, count: 'measured' } },
  }))();
  const DANGLING_DEEP = ((): ReturnType<typeof treeOk> => ({
    ...DEEP_TREE,
    ref: { ...DEEP_TREE.ref, via: 'default:origin-main', tried: [{ ref: 'refs/remotes/origin/feat-a', result: 'dangling' }] },
  }))();
  const LONG_LINES = [
    ['a failed fetch', FAILED_DEEP, ''],
    ['a diverged branch', DIVERGED_DEEP, '?ref=lane-a'],
    ['a dangling origin/HEAD', DANGLING_DEEP, ''],
  ] as const;
  const LINE_CASES = LONG_LINES.flatMap(([what, tree, query]) =>
    [INSTRUMENT, REFINED].flatMap((skin) => ([[600, 960], [768, 1024], [1280, 800]] as const).map(([w, h]) => [what, skin, w, h, tree, query] as const)));

  it.each(LINE_CASES)('%s, %s, %i x %i under a mouse: every fact of the truth line lies inside the head, and the line clips nothing (F2)', async (what, skin, width, height, tree, query) => {
    const app = await openView({ width, height, skin, pointer: 'fine' }, tree, DEEP);
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${DEEP}${query}`, { waitUntil: 'load' });
      await app.page.waitForFunction(() => document.querySelector('.docs-full > .docs-truth .docs-fresh') !== null, undefined, { timeout: 30_000 });
      const got = await app.page.evaluate(async () => {
        await document.fonts.ready;
        const head = document.querySelector('.docs-head.docs-full')!.getBoundingClientRect();
        const line = document.querySelector('.docs-full > .docs-truth') as HTMLElement;
        const facts = [...line.children].map((e) => {
          const b = e.getBoundingClientRect();
          return { cls: e.className, text: e.textContent ?? '', left: b.left, right: b.right, top: b.top, bottom: b.bottom, cut: (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 0.5 };
        });
        return {
          head: { left: head.left, right: head.right, top: head.top, bottom: head.bottom },
          lineScroll: line.scrollWidth, lineClient: line.clientWidth, lineH: line.getBoundingClientRect().height, facts,
          classes: facts.map((f) => f.cls),
        };
      });
      console.log(`PHH-FIGURE ${skin} ${width}x${height} long-line ${what} ${JSON.stringify({ lineH: got.lineH, scroll: got.lineScroll, client: got.lineClient })}`);
      expect(got.lineScroll, `${what}: the line does not scroll`).toBe(got.lineClient);
      for (const f of got.facts) {
        expect(f.left, `${f.cls} inside the head`).toBeGreaterThanOrEqual(got.head.left - 0.5);
        expect(f.right, `${f.cls} inside the head`).toBeLessThanOrEqual(got.head.right + 0.5);
        expect(f.top, `${f.cls} inside the head`).toBeGreaterThanOrEqual(got.head.top - 0.5);
        expect(f.bottom, `${f.cls} inside the head`).toBeLessThanOrEqual(got.head.bottom + 0.5);
        if (!f.cls.includes('docs-truth-via')) expect(f.cut, `${f.cls} is never cut`).toBe(false);
      }
      const need = what === 'a failed fetch' ? '.docs-fresh' : what === 'a diverged branch' ? 'docs-truth-relation' : 'docs-truth-dangling';
      expect(got.classes.some((c) => c.includes(need.replace('.', ''))), `${what}: its fact is drawn`).toBe(true);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Fix round 1, F1: the states whose actions are widest. A modified draft opened in a ref view shows GitHub's may-differ
  // marker and Open committed version; a committed leaf served from a local branch ahead of origin shows the marker
  // alone. Whatever the actions take, the page's own name stays visible and at least a tap wide, and every action
  // stays inside the head (on a second line when the row cannot hold them beside the crumbs' floor).
  const DRAFT_DEEP = treeOk({
    entries: [entry(SECTION, DEEP, { committed: { kind: 'file', blob: BLOB, size: SIZE }, draft: draftOf('modified') })],
    drafts: holder(),
  });
  const AHEAD_DEEP = ((): ReturnType<typeof treeOk> => {
    const base = treeOk({ entries: [entry(SECTION, DEEP, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });
    return {
      ...base,
      ref: { ...base.ref, requested: 'lane-a', served: 'refs/heads/lane-a', name: 'lane-a', side: 'local', via: 'local', relation: 'local-ahead', counterpart: { ref: 'refs/remotes/origin/lane-a', commit: COMMIT_B, ahead: 2, behind: 0, count: 'measured' } },
    };
  })();
  /** GitHub's longest refusal (a repository name that cannot be linked), fix round 1, F5. */
  const REFUSED_DEEP = { ...DEEP_TREE, github: { state: 'named' as const, slug: 'not a slug' } };
  const WIDE_STATES = [
    ['a modified draft', DRAFT_DEEP, 'main', '.docs-head-bar .docs-actions a[aria-label="Open committed version"]'],
    ['a local ref ahead of origin', AHEAD_DEEP, 'lane-a', '.docs-head-bar .docs-actions .docs-action-note'],
    ["GitHub's refusal", REFUSED_DEEP, 'main', '.docs-head-bar .docs-actions .docs-action-off'],
  ] as const;
  const WIDE_CASES = WIDE_STATES.flatMap(([what, tree, ref, ready]) =>
    [INSTRUMENT, REFINED].flatMap((skin) => ([[600, 960], [768, 1024], [1280, 800]] as const).map(([w, h]) => [what, skin, w, h, tree, ref, ready] as const)));

  it.each(WIDE_CASES)("%s, %s, %i x %i under a mouse: the page's name stays visible and a tap wide, and every action stays in the head (F1)", async (what, skin, width, height, tree, ref, ready) => {
    const app = await openView({ width, height, skin, pointer: 'fine' }, tree, DEEP);
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${DEEP}?ref=${ref}`, { waitUntil: 'load' });
      await app.page.waitForFunction((sel) => document.querySelector(sel) !== null, ready, { timeout: 30_000 });
      // The widest settled actions: the reader is up, so Export reads "Export (plain view)" (before it, "Export" or a wait).
      await app.page.waitForFunction(() => document.querySelector('.docs-full .docs-export')?.getAttribute('aria-label') === 'Export (plain view)', undefined, { timeout: 90_000 });
      const got = await app.page.evaluate(async () => {
        await document.fonts.ready;
        const r = (e: Element | null): DOMRect | null => e?.getBoundingClientRect() ?? null;
        const head = r(document.querySelector('.docs-head.docs-full'));
        const nav = r(document.querySelector('.docs-full .docs-crumbs'));
        const here = document.querySelector('.docs-full .docs-crumb-here');
        const h = r(here);
        const seen = h === null || nav === null ? 0 : Math.max(0, Math.min(h.right, nav.right) - Math.max(h.left, nav.left));
        const actions = [...document.querySelectorAll('.docs-full .docs-actions > *')].map((e) => {
          const b = e.getBoundingClientRect();
          return { cls: e.className, left: b.left, right: b.right, top: b.top, bottom: b.bottom };
        });
        return {
          head, hereText: here?.textContent ?? '', hereW: h?.width ?? 0, seen, actions,
          rowH: r(document.querySelector('.docs-full > .docs-head-bar'))?.height ?? 0,
          scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
        };
      });
      console.log(`PHH-FIGURE ${skin} ${width}x${height} wide-${ref} ${JSON.stringify({ seen: got.seen, rowH: got.rowH, actions: got.actions.length })}`);
      expect(got.hereText, `${what}: the page's name`).toBe(NAME);
      expect(got.seen, `${what}: the visible width of the page's name`).toBeGreaterThanOrEqual(TAP);
      expect(got.actions.length).toBeGreaterThan(0);
      for (const a of got.actions) {
        expect(a.left, `${a.cls} inside the head`).toBeGreaterThanOrEqual(got.head!.left - 0.5);
        expect(a.right, `${a.cls} inside the head`).toBeLessThanOrEqual(got.head!.right + 0.5);
        expect(a.top, `${a.cls} inside the head`).toBeGreaterThanOrEqual(got.head!.top - 0.5);
        expect(a.bottom, `${a.cls} inside the head`).toBeLessThanOrEqual(got.head!.bottom + 0.5);
      }
      expect(got.scrollW, 'no sideways scroll').toBeLessThanOrEqual(got.innerW);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Fix round 2: the ORDER in which the row gives way when room runs short (desk-nav Part B, D-8101). The action words
  // hide first (each icon keeps its name), then the middle crumbs fold behind `…`, then the page's name shortens to its
  // floor, and only then do the actions wrap onto a second line.
  const DRAFT_LONG = draftTree(DEEP);
  /** Opens `path?ref=` at `view` with `tree`, once the actions have settled (Export reads "Export (plain view)"). */
  async function openRow(view: View, tree: ReturnType<typeof treeOk>, ref: string): Promise<OpenedApp> {
    const app = await openView(view, tree, DEEP);
    await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${DEEP}?ref=${ref}`, { waitUntil: 'load' });
    await app.page.waitForFunction(() => document.querySelector('.docs-full .docs-export')?.getAttribute('aria-label') === 'Export (plain view)', undefined, { timeout: 90_000 });
    // X6 XR1.5 (on purpose): the row is settled once Reader mode's control is drawn, which comes when the reader's frame is
    // READY, a moment after Export reads "(plain view)". Before it the row is one icon narrower, so a sweep begun earlier
    // measured a row that changed under it (the name 32 px narrower at the width where the frame became ready).
    await readerEntryDrawn(app.page);
    return app;
  }
  interface RowState {
    readonly words: boolean; readonly folded: boolean; readonly nameWhole: boolean; readonly seen: number; readonly rowH: number;
    readonly actionsOnLine: boolean; readonly crumbs: readonly { readonly text: string; readonly w: number; readonly inside: boolean }[];
    readonly scrollW: number; readonly innerW: number;
    /** Open in browser (wave 73): how many are drawn in the document, and where the one is ('row', 'truth' or 'none'). */
    readonly open: { readonly n: number; readonly at: 'row' | 'truth' | 'none' };
    /** View on GitHub (wave 91, item 7): how many of its links the ROW draws. A coarse pointer's last stage moves it to Page details. */
    readonly github: number;
  }
  /** The row as laid out now, two frames after any resize. */
  async function rowState(page: Page): Promise<RowState> {
    return page.evaluate(async (githubName) => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const row = document.querySelector('.docs-full > .docs-head-bar')!;
      const nav = row.querySelector('.docs-crumbs')!.getBoundingClientRect();
      const here = row.querySelector('.docs-crumb-here') as HTMLElement;
      const h = here.getBoundingClientRect();
      const actions = row.querySelector('.docs-actions')?.getBoundingClientRect();
      const words = [...row.querySelectorAll('.docs-action-words')];
      return {
        words: words.length > 0 && words.every((w) => getComputedStyle(w).display !== 'none'),
        folded: row.querySelector('.docs-crumbs-more') !== null,
        // To the subpixel: integer scrollWidth and clientWidth agree on a name cut by a fraction, which still draws `…`.
        nameWhole: ((): boolean => { const t = document.createRange(); t.selectNodeContents(here); return t.getBoundingClientRect().width <= h.width + 0.01; })(),
        seen: Math.max(0, Math.min(h.right, nav.right) - Math.max(h.left, nav.left)),
        rowH: row.getBoundingClientRect().height,
        actionsOnLine: actions === undefined || actions.top < nav.bottom - 0.5,
        crumbs: [...row.querySelectorAll('.docs-crumb, .docs-crumb-here, .docs-crumbs-more')].map((c) => {
          const b = c.getBoundingClientRect();
          return { text: c.textContent ?? '', w: b.width, inside: b.left >= nav.left - 0.5 && b.right <= nav.right + 0.5 };
        }),
        scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
        open: ((): RowState['open'] => {
          const all = [...document.querySelectorAll('a.docs-open-in-browser')];
          const one = all[0];
          const at = one === undefined ? 'none' : one.closest('.docs-full > .docs-head-bar') !== null ? 'row'
            : one.closest('.docs-full > .docs-truth') !== null ? 'truth' : 'none';
          return { n: all.length, at };
        })(),
        github: [...row.querySelectorAll('a')].filter((a) => a.getAttribute('aria-label') === githubName).length,
      };
    }, DOCS_HEAD_TEXT.github);
  }
  const SWEEP = Array.from({ length: (1480 - 900) / 20 + 1 }, (_, i) => 900 + 20 * i);

  it.each([INSTRUMENT, REFINED])("the modified draft at 1280 x 800, %s, under a mouse: the action words hide, and the page's whole name shows (fix round 2, item 1)", async (skin) => {
    const app = await openRow({ width: 1280, height: 800, skin, pointer: 'fine' }, DRAFT_DEEP, 'main');
    try {
      const r = await rowState(app.page);
      console.log(`PHH-FIGURE ${skin} 1280x800 draft-name ${JSON.stringify({ seen: r.seen, words: r.words, folded: r.folded, rowH: r.rowH })}`);
      expect(r.words, 'the action words are hidden').toBe(false);
      expect(r.nameWhole, "the page's whole name").toBe(true);
      expect(r.folded, 'every crumb is drawn').toBe(false);
      expect(r.actionsOnLine, 'one row').toBe(true);
      // Under a mouse an icon-only action keeps its icon's own width (16 px and its padding), so the stage widths do not
      // move: the tap-wide icon is the coarse pointer's (review 1704 F3).
      const icons = (await rowFigure(app.page)).controls.filter((c) => ([DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView, DOCS_HEAD_TEXT.openCommitted] as readonly string[]).includes(c.name));
      expect(icons.length).toBe(4);
      for (const c of icons) expect(c.right - c.left, `${c.name} under a mouse`).toBeCloseTo(24, 0);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each([INSTRUMENT, REFINED].flatMap((skin) => ([[600, 960], [768, 1024]] as const).map(([w, h]) => [skin, w, h] as const)))('the modified draft, %s, %i x %i under a mouse: one action row, the actions as icons (fix round 2, item 1)', async (skin, width, height) => {
    const app = await openRow({ width, height, skin, pointer: 'fine' }, DRAFT_DEEP, 'main');
    try {
      const r = await rowState(app.page);
      console.log(`PHH-FIGURE ${skin} ${width}x${height} draft-row ${JSON.stringify({ seen: r.seen, words: r.words, folded: r.folded, rowH: r.rowH })}`);
      expect(r.words, 'the action words are hidden').toBe(false);
      expect(r.actionsOnLine, 'the actions share the crumbs\' line').toBe(true);
      expect(r.rowH, 'one row').toBeLessThanOrEqual(TAP + 0.5);
      expect(r.seen, "the page's name").toBeGreaterThanOrEqual(TAP);
      expect(r.github, 'View on GitHub stays in the row under a mouse, at the narrowest desk widths too (wave 91, item 7)').toBe(1);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Under a coarse pointer too (Task C16, D-8139): there the icons are a tap wide (review 1704 F3) and GitHub's may-differ
  // note draws its words (review 1697 F5), so the row gives way at other widths, never less of the name at a wider one.
  it.each([INSTRUMENT, REFINED].flatMap((skin) => (['a mouse', 'a coarse pointer'] as const).map((pointer) => [skin, pointer] as const)))('the modified draft, %s, under %s, 900 to 1480 px in 20 px steps: a wider window never shows less of the name (fix round 2, item 1)', async (skin, pointer) => {
    const view: View = pointer === 'a mouse' ? { width: 900, height: 800, skin, pointer: 'fine' } : { width: 900, height: 800, skin, touch: true };
    const app = await openRow(view, DRAFT_DEEP, 'main');
    try {
      const seen: [number, number, string][] = [];
      const opens: [number, number, string][] = [];
      const githubsSeen: [number, number][] = [];
      for (const w of SWEEP) {
        await app.page.setViewportSize({ width: w, height: 800 });
        const r = await rowState(app.page);
        githubsSeen.push([w, r.github]);
        seen.push([w, Math.round(r.seen * 10) / 10, `${r.words ? 'w' : 'i'}${r.folded ? 'f' : 'u'}${r.actionsOnLine ? '1' : '2'}`]);
        opens.push([w, r.open.n, r.open.at]);
        // SC5.2: Page details is the row's last icon at every stage: drawn once, the last child of the row's actions, whole and
        // inside the row, never folded, hidden or moved out of it.
        const more = await app.page.evaluate(() => {
          const row = document.querySelector('.docs-full > .docs-head-bar')!.getBoundingClientRect();
          const all = document.querySelectorAll('.docs-more');
          const el = document.querySelector('.docs-full > .docs-head-bar > .docs-actions > .docs-more:last-child');
          if (el === null) return { n: all.length, last: false, visible: false, inside: false };
          const b = el.getBoundingClientRect();
          return {
            n: all.length, last: true, visible: getComputedStyle(el).display !== 'none' && b.width > 0 && b.height > 0,
            inside: b.left >= row.left - 0.5 && b.right <= row.right + 0.5 && b.top >= row.top - 0.5 && b.bottom <= row.bottom + 0.5,
          };
        });
        expect(more, `Page details at ${w}`).toEqual({ n: 1, last: true, visible: true, inside: true });
      }
      console.log(`PHH-FIGURE ${skin} ${pointer === 'a mouse' ? 'fine' : 'coarse'} sweep draft-name ${JSON.stringify(seen)} open ${JSON.stringify(opens)} github ${JSON.stringify(githubsSeen)}`);
      // The name never shrinks as the window widens, from 900 on in every skin and under either pointer. Under a coarse pointer the
      // row's fifth stage (wave 91, item 7) takes View on GitHub's tap out of the row, so the wrap seam that Page details' whole tap
      // had moved up to between 900 and 920 (D-9266) is back below 900 and no pin holds a window apart from the rest.
      for (let i = 1; i < seen.length; i++) {
        expect(seen[i]![1], `the name at ${seen[i]![0]} against ${seen[i - 1]![0]}`).toBeGreaterThanOrEqual(seen[i - 1]![1] - 0.5);
      }
      // View on GitHub (wave 91, item 7): under a mouse it stays in the row at every width, the narrowest included (the stages are
      // unchanged). Under a coarse pointer it leaves the row only at the last stage, after Open in browser has, and is back in the
      // row at the widths where the row fits; at 900, the narrowest, it has left.
      const githubs = githubsSeen;
      if (pointer === 'a mouse') {
        for (const [w, n] of githubs) expect(n, `View on GitHub is in the row at ${w}, under a mouse`).toBe(1);
      } else {
        expect(githubs[0], 'at 900 View on GitHub has left the row').toEqual([900, 0]);
        // The seam at 900 (review 4775, advisory): one line, and the name at least its floor, a whole tap.
        expect(seen[0]![2].endsWith('1'), `at 900 the actions share the crumbs' line (${seen[0]![2]})`).toBe(true);
        expect(seen[0]![1], "at 900 the page's name keeps its floor").toBeGreaterThanOrEqual(TAP);
        for (const [i, [w, n]] of githubs.entries()) {
          if (n === 0) expect(opens[i]![2], `with View on GitHub out of the row at ${w}, Open in browser is on the truth line`).toBe('truth');
        }
        // The boundaries D-9282 states, measured: out of the row up to 1120 px in the instrument skin and 1100 in the refined one,
        // and in the row from the next step on, so it leaves the row once and comes back once.
        const lastOut = skin === INSTRUMENT ? 1120 : 1100;
        for (const [w, n] of githubs) expect(n, `View on GitHub in the row at ${w} (out up to ${lastOut})`).toBe(w <= lastOut ? 0 : 1);
      }
      // Open in browser (wave 73, fix round 2): one anchor at every width, in the row or, at the row's last stage, at the end of the
      // truth line; never two, never none.
      for (const [w, n, at] of opens) {
        expect(n, `one Open in browser at ${w}`).toBe(1);
        expect(at, `drawn in the row or on the truth line at ${w}`).not.toBe('none');
      }
    } finally {
      await app.ctx.close();
    }
  }, 300_000);

  // Wave 91, item 7: the row's fifth stage, under a coarse pointer alone. View on GitHub leaves the row and is drawn inside Page
  // details, in the panel's own words, first in the open panel and one tap away; a closed panel draws none; and once the stage is
  // settled nothing in the row is added or removed again (the probe does not oscillate over its own move).
  it.each([INSTRUMENT, REFINED])('the modified draft, %s, under a coarse pointer at 900: View on GitHub is in the open Page details, first, one tap away, drawn nowhere while it is closed, and the row stays still', async (skin) => {
    const app = await openRow({ width: 900, height: 800, skin, touch: true }, DRAFT_DEEP, 'main');
    try {
      const r = await rowState(app.page);
      console.log(`PHH-FIGURE ${skin} coarse 900 github-moved ${JSON.stringify({ github: r.github, open: r.open, seen: Math.round(r.seen * 10) / 10, actionsOnLine: r.actionsOnLine, rowH: r.rowH })}`);
      expect(r.github, 'not in the row').toBe(0);
      expect(r.open, 'Open in browser moved first, to the truth line').toEqual({ n: 1, at: 'truth' });
      const links = app.page.getByRole('link', { name: DOCS_HEAD_TEXT.github });
      expect(await links.count(), 'closed: drawn nowhere').toBe(0);
      // The probe has settled: the row's own children stay as they are while the page sits (a loop would add and remove View on GitHub).
      const flapped = await app.page.evaluate(async () => {
        const row = document.querySelector('.docs-full > .docs-head-bar')!;
        let n = 0;
        const watch = new MutationObserver((records) => { n += records.length; });
        watch.observe(row, { childList: true, subtree: true, characterData: true });
        await new Promise((res) => setTimeout(res, 600));
        watch.disconnect();
        return n;
      });
      expect(flapped, 'the row changes nothing while it sits').toBe(0);
      const more = app.page.locator('.docs-full > .docs-head-bar .docs-actions > .docs-more');
      await more.click();
      expect(await links.count(), 'open: one link').toBe(1);
      const link = links.first();
      const figure = await link.evaluate((a) => {
        const b = a.getBoundingClientRect();
        const panel = a.closest('.docs-more-panel');
        return {
          text: a.textContent, inPanel: panel !== null, first: panel?.firstElementChild?.contains(a) === true,
          w: b.width, h: b.height, row: a.closest('.docs-head-bar') !== null,
        };
      });
      console.log(`PHH-FIGURE ${skin} coarse 900 github-in-panel ${JSON.stringify(figure)}`);
      expect(figure).toMatchObject({ text: DOCS_HEAD_TEXT.github, inPanel: true, first: true, row: false });
      expect(figure.h, 'a whole tap tall').toBeGreaterThanOrEqual(TAP - 0.5);
      expect(figure.w, 'a whole tap wide').toBeGreaterThanOrEqual(TAP - 0.5);
      expect(await link.isVisible(), 'visible').toBe(true);
      // The keyboard: from Page details the next Tab lands on it, the first control in the panel.
      await more.focus();
      await app.page.keyboard.press('Tab');
      expect(await app.page.evaluate((name) => document.activeElement?.getAttribute('href') !== null && document.activeElement?.textContent === name, DOCS_HEAD_TEXT.github), 'the next Tab after Page details lands on it').toBe(true);
      await app.page.keyboard.press('Escape');
      expect(await links.count(), 'closed again: drawn nowhere').toBe(0);
      expect((await rowState(app.page)).github, 'and not back in the row').toBe(0);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Item 3 of the same wave: the stages under a mouse are unchanged. At 900, the narrowest sweep width, View on GitHub stays in the
  // row, and the open Page details holds none.
  it.each([INSTRUMENT, REFINED])('the modified draft, %s, under a mouse at 900: View on GitHub stays in the row, and the open Page details holds none', async (skin) => {
    const app = await openRow({ width: 900, height: 800, skin, pointer: 'fine' }, DRAFT_DEEP, 'main');
    try {
      expect((await rowState(app.page)).github, 'in the row').toBe(1);
      const more = app.page.locator('.docs-full > .docs-head-bar .docs-actions > .docs-more');
      await more.click();
      // The panel is shown open before its links are counted, so a count of none is a count of an open panel.
      expect(await more.getAttribute('aria-expanded'), 'Page details is open').toBe('true');
      expect(await app.page.locator('.docs-more-panel').isVisible(), 'its panel is shown').toBe(true);
      expect(await app.page.locator('.docs-more-panel').getByRole('link', { name: DOCS_HEAD_TEXT.github }).count(), 'none in the open panel').toBe(0);
      expect(await app.page.getByRole('link', { name: DOCS_HEAD_TEXT.github }).count(), 'one link on the page').toBe(1);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Native Docs reader wave 73, fix round 2 (the coordinator's ruling): at the row's last stage Open in browser leaves the row for
  // the end of the truth line, in its words, so the name keeps its room. It is the same one anchor; the keyboard reaches it after
  // the row's actions; and when the stage changes while it holds the focus, the focus goes with it.
  it.each([INSTRUMENT, REFINED])("the modified draft, %s, under a coarse pointer: at the row's last stage Open in browser ends the truth line, the one anchor, after the row's actions for the keyboard, and the focus moves with it", async (skin) => {
    const app = await openRow({ width: 1480, height: 800, skin, touch: true }, DRAFT_DEEP, 'main');
    try {
      expect((await rowState(app.page)).open, 'wide: in the row').toEqual({ n: 1, at: 'row' });
      await app.page.getByRole('link', { name: OPEN_NAME }).focus();
      await app.page.setViewportSize({ width: 920, height: 800 });
      expect((await rowState(app.page)).open, 'short: on the truth line').toEqual({ n: 1, at: 'truth' });
      const moved = await app.page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        const truth = document.querySelector('.docs-full > .docs-truth')!;
        return {
          focused: a?.classList.contains('docs-open-in-browser') === true, last: truth.lastElementChild === a,
          text: a?.textContent ?? '', target: a?.getAttribute('target'), rel: a?.getAttribute('rel'), name: a?.getAttribute('aria-label'),
          href: a?.getAttribute('href'),
        };
      });
      console.log(`PHH-FIGURE ${skin} coarse 920 open-moved ${JSON.stringify(moved)}`);
      expect(moved.focused, 'the focus moved with it').toBe(true);
      expect(moved).toMatchObject({ last: true, text: DOCS_HEAD_TEXT.openInBrowser + ' ↗', target: '_blank', rel: 'noopener noreferrer', name: OPEN_NAME });
      // The keyboard's order, by real Tabs from the row's last action: what follows is the truth line, and Open in browser comes.
      // SC5.2: the row's last action is Page details, so the order is Page details, then (its panel being closed) the truth line's
      // controls, then Open in browser.
      await app.page.locator('.docs-full > .docs-head-bar .docs-actions > :is(a, button)').last().focus();
      expect(await app.page.evaluate(() => document.activeElement?.classList.contains('docs-more') === true), 'Page details is the row\'s last').toBe(true);
      const passed: string[] = [];
      for (let i = 0; i < 20; i++) {
        await app.page.keyboard.press('Tab');
        const where = await app.page.evaluate(() => {
          const a = document.activeElement;
          if (a === null) return 'none';
          if (a.classList.contains('docs-open-in-browser')) return 'open';
          return a.closest('.docs-full > .docs-truth') !== null ? 'truth' : a.closest('.docs-full > .docs-head-bar') !== null ? 'row' : 'other';
        });
        passed.push(where);
        if (where === 'open' || where === 'other') break;
      }
      console.log(`PHH-FIGURE ${skin} coarse 920 tab-order ${JSON.stringify(passed)}`);
      expect(passed.at(-1), 'Tab reaches it').toBe('open');
      expect(passed.filter((p) => p !== 'truth' && p !== 'open'), 'after the row, through the truth line').toEqual([]);
      // Reached by the keyboard, the anchor shows a focus ring (wave 75, review 4432 A5; the crumbs' ring is the precedent).
      const ring = (): Promise<{ readonly open: boolean; readonly visible: boolean; readonly style: string; readonly width: number; readonly color: string }> =>
        app.page.evaluate(() => {
          const a = document.activeElement as HTMLElement;
          const cs = getComputedStyle(a);
          return {
            open: a.classList.contains('docs-open-in-browser'), visible: a.matches(':focus-visible'), style: cs.outlineStyle,
            width: Number.parseFloat(cs.outlineWidth), color: cs.outlineColor,
          };
        });
      const onLine = await ring();
      // Wide again: back in the row, the focus with it.
      await app.page.setViewportSize({ width: 1480, height: 800 });
      expect((await rowState(app.page)).open, 'wide again: in the row').toEqual({ n: 1, at: 'row' });
      expect(await app.page.evaluate(() => document.activeElement?.classList.contains('docs-open-in-browser') === true), 'the focus came back with it').toBe(true);
      // The row's glyph, reached by one Tab from the row's action before it, shows a focus ring too.
      await app.page.locator('.docs-full > .docs-head-bar .docs-actions > :is(a, button):not(.docs-open-in-browser):not(.docs-more)').last().focus();
      await app.page.keyboard.press('Tab');
      const inRow = await ring();
      console.log(`PHH-FIGURE ${skin} coarse open-focus-ring ${JSON.stringify({ onLine, inRow })}`);
      for (const [where, r] of [['on the truth line', onLine], ['in the row', inRow]] as const) {
        expect(r.open, `${where}: the keyboard is on Open in browser`).toBe(true);
        expect(r.visible, `${where}: it matches :focus-visible`).toBe(true);
        expect(r.style, `${where}: a ring is drawn`).not.toBe('none');
        expect(r.width, `${where}: the ring has a width`).toBeGreaterThan(0);
        expect(r.color, `${where}: the ring has a colour`).not.toBe('rgba(0, 0, 0, 0)');
      }
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // SC5.2: at the row's last stage Open in browser is at the end of the truth line, and Page details' panel follows the row in the
  // DOM, so with the panel OPEN the keyboard goes from Page details into the panel, and only after it to Open in browser.
  it.each([INSTRUMENT, REFINED])("the modified draft, %s, under a coarse pointer, at the row's last stage: with Page details open, the next Tab after it lands inside the panel, not on Open in browser", async (skin) => {
    const app = await openRow({ width: 920, height: 800, skin, touch: true }, DRAFT_DEEP, 'main');
    try {
      expect((await rowState(app.page)).open, 'short: on the truth line').toEqual({ n: 1, at: 'truth' });
      const more = app.page.locator('.docs-full > .docs-head-bar .docs-actions > .docs-more');
      await more.click();
      expect(await more.getAttribute('aria-expanded'), 'open').toBe('true');
      await app.page.waitForFunction(() => document.querySelector('.docs-full > .docs-more-panel :is(button:not([disabled]), select)') !== null);
      await more.focus();
      await app.page.keyboard.press('Tab');
      const where = await app.page.evaluate(() => ({
        inPanel: document.activeElement?.closest('.docs-more-panel') != null,
        onOpen: document.activeElement?.classList.contains('docs-open-in-browser') === true,
      }));
      expect(where, 'the next Tab lands inside the panel').toEqual({ inPanel: true, onOpen: false });
      // Escape from inside the panel closes it and returns the focus to Page details.
      await app.page.keyboard.press('Escape');
      expect(await more.getAttribute('aria-expanded'), 'closed').toBe('false');
      expect(await app.page.evaluate(() => document.activeElement?.classList.contains('docs-more') === true), 'focus is back on Page details').toBe(true);
      // Closed again, the panel is out of the Tab order: the next Tab goes on toward Open in browser.
      await app.page.keyboard.press('Tab');
      expect(await app.page.evaluate(() => document.activeElement?.closest('.docs-more-panel') == null), 'closed: nothing of the panel takes a Tab').toBe(true);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Native Docs reader wave 75 (review 4432 F2): the focus goes with Open in browser only when the anchor held it. Focus the
  // user put on another control stays there when the stage moves the anchor to the truth line and back.
  it.each([INSTRUMENT, REFINED])('the modified draft, %s, under a coarse pointer: with Share holding the focus, Open in browser moves to the truth line and back and the focus stays on Share', async (skin) => {
    const app = await openRow({ width: 1480, height: 800, skin, touch: true }, DRAFT_DEEP, 'main');
    try {
      const onShare = (): Promise<boolean> => app.page.evaluate(() => document.activeElement?.classList.contains('docs-share') === true);
      expect((await rowState(app.page)).open, 'wide: in the row').toEqual({ n: 1, at: 'row' });
      await app.page.locator('.docs-full > .docs-head-bar .docs-share').focus();
      expect(await onShare(), 'wide: Share holds the focus').toBe(true);
      await app.page.setViewportSize({ width: 920, height: 800 });
      expect((await rowState(app.page)).open, 'short: on the truth line').toEqual({ n: 1, at: 'truth' });
      expect(await onShare(), 'short: the focus stayed on Share').toBe(true);
      await app.page.setViewportSize({ width: 1480, height: 800 });
      expect((await rowState(app.page)).open, 'wide again: in the row').toEqual({ n: 1, at: 'row' });
      expect(await onShare(), 'wide again: the focus stayed on Share').toBe(true);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Review 1704 F2 and review 1722 F2 (Task C16, D-8139): in GitHub's refusal state, when the row is short, the action
  // words hide first, then the middle crumbs fold, then the sentence shortens to its 12ch floor (an ellipsis, its whole
  // words in its `title`), and the page's name gives way last. So wherever the name is whole and the words or the
  // unfolded middle crumbs show, the sentence is whole, and a wider window never shows less of the name. Before item 2
  // the sentence never shrank: the actions wrapped onto a line of their own below about 1100 px, and the name dropped
  // from whole to six characters one pixel wider. After item 2 alone the sentence stood at its 12ch stub up to 1500 px
  // while the name and the words showed. From 900 the desk sidebar takes its column, so the row is narrower at 900 (544 px
  // in Instrument) than at 768 (752): the name is monotonic from 900, and whole at 768. Two reasons: the longest
  // (`bad-slug`, 439 px) and a short one (no GitHub origin).
  const REFUSAL_SWEEP = [768, ...Array.from({ length: (1600 - 900) / 20 + 1 }, (_, i) => 900 + 20 * i)];
  const REFUSED_SHORT_DEEP = { ...DEEP_TREE, github: { state: 'none' as const } };
  const REFUSAL_CASES = ([['the longest reason', REFUSED_DEEP], ['a short reason', REFUSED_SHORT_DEEP]] as const)
    .flatMap(([what, tree]) => [INSTRUMENT, REFINED].flatMap((skin) => (['fine', 'coarse'] as const).map((pointer) => [what, skin, pointer, tree] as const)));
  it.each(REFUSAL_CASES)("GitHub's refusal, %s, %s, a %s pointer, at 768 and 900 to 1600 px in 20 px steps: the sentence is whole wherever the name is and the words or the middle crumbs show, and a wider window never shows less of the name (reviews 1704 F2, 1722 F2)", async (_what, skin, pointer, tree) => {
    const view: View = pointer === 'fine' ? { width: 768, height: 800, skin, pointer } : { width: 768, height: 800, skin, touch: true };
    const app = await openRow(view, tree, 'main');
    try {
      const seen: [number, number, string, number][] = [];
      const broken: string[] = [];
      let whole768 = false;
      for (const w of REFUSAL_SWEEP) {
        await app.page.setViewportSize({ width: w, height: 800 });
        const r = await rowState(app.page);
        // Wave 91, item 7: under a coarse pointer the row's fifth stage moves the refusal into Page details, so the row holds none (`null`);
        // a mouse never reaches that stage, so its row holds it at every width.
        const off = await app.page.evaluate(() => {
          const e = document.querySelector('.docs-full > .docs-head-bar .docs-action-off') as HTMLElement | null;
          if (e === null) return null;
          const t = document.createRange();
          t.selectNodeContents(e);
          return { shown: e.getBoundingClientRect().width, text: t.getBoundingClientRect().width };
        });
        if (off === null) {
          expect(pointer, `the refusal left the row at ${w}: only under a coarse pointer`).toBe('coarse');
          expect(r.open.at, `with the refusal out of the row at ${w}, Open in browser is on the truth line`).toBe('truth');
        }
        const offWhole = off === null || off.text <= off.shown + 0.01;
        if (w === 768) whole768 = r.nameWhole;
        seen.push([w, Math.round(r.seen * 10) / 10, `${r.words ? 'w' : 'i'}${r.folded ? 'f' : 'u'}${r.actionsOnLine ? '1' : '2'}`, Math.round(off?.shown ?? 0)]);
        if (r.nameWhole && (r.words || !r.folded) && !offWhole) broken.push(`${w}: the sentence ${Math.round(off?.shown ?? 0)} of ${Math.round(off?.text ?? 0)} px`);
        expect(r.scrollW, `no sideways scroll at ${w}`).toBeLessThanOrEqual(r.innerW);
      }
      console.log(`PHH-FIGURE ${skin} ${pointer} sweep refusal ${tree === REFUSED_DEEP ? 'long' : 'short'} ${JSON.stringify(seen)}`);
      expect(broken, 'the sentence is cut while the name is whole and the words or the middle crumbs show').toEqual([]);
      expect(whole768, "the page's whole name at 768").toBe(true);
      for (let i = 2; i < seen.length; i++) {
        expect(seen[i]![1], `the name at ${seen[i]![0]} against ${seen[i - 1]![0]}`).toBeGreaterThanOrEqual(seen[i - 1]![1] - 0.5);
      }
      const off = await app.page.evaluate(() => {
        const e = document.querySelector('.docs-full > .docs-head-bar .docs-action-off') as HTMLElement;
        return { title: e.title, text: e.textContent ?? '' };
      });
      expect(off.title, 'the sentence keeps its whole words in its title').toBe(off.text);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 300_000);

  const CRUMB_STATES = [
    ["GitHub's refusal", REFUSED_DEEP, 'main'],
    ['a modified draft, deep, on a long branch', DRAFT_LONG, LONG_BRANCH],
    ['a committed deep leaf', DEEP_TREE, 'main'],
  ] as const;
  const CRUMB_CASES = CRUMB_STATES.flatMap(([what, tree, ref]) =>
    [INSTRUMENT, REFINED].flatMap((skin) => (['fine', 'coarse'] as const).map((pointer) => [what, skin, pointer, tree, ref] as const)));

  it.each(CRUMB_CASES)('%s, %s, a %s pointer, 900 to 1480 px in 20 px steps: every drawn crumb is a tap wide and wholly inside the crumbs (fix round 2, item 2)', async (what, skin, pointer, tree, ref) => {
    const view: View = pointer === 'fine' ? { width: 900, height: 800, skin, pointer } : { width: 900, height: 800, skin, touch: true };
    const app = await openRow(view, tree, ref);
    try {
      const log: [number, string, number][] = [];
      for (const w of SWEEP) {
        await app.page.setViewportSize({ width: w, height: 800 });
        const r = await rowState(app.page);
        log.push([w, `${r.words ? 'w' : 'i'}${r.folded ? 'f' : 'u'}${r.actionsOnLine ? '1' : '2'}`, Math.round(Math.min(...r.crumbs.map((c) => c.w)) * 10) / 10]);
        for (const c of r.crumbs) {
          expect(c.w, `${what} at ${w}: ${c.text} is a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
          expect(c.inside, `${what} at ${w}: ${c.text} is wholly inside the crumbs`).toBe(true);
        }
        expect(r.scrollW, `${what} at ${w}: no sideways scroll`).toBeLessThanOrEqual(r.innerW);
      }
      console.log(`PHH-FIGURE ${skin} ${pointer} sweep crumbs ${what} ${JSON.stringify(log)}`);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 300_000);

  // `…` unfolds every crumb: the crumbs' floor is then five crumbs' (their basis counts the crumbs drawn), so the row
  // wraps the actions before any crumb goes under it. The draft whose head is narrowed by hand to 460 px is the case a
  // fixed three-crumb basis clips: three floors and the icons fit one line there, five do not.
  const UNFOLD_CASES = [INSTRUMENT, REFINED].flatMap((skin) => ([
    ['a modified draft, its head 460 px wide', 1280, 800, DRAFT_DEEP, 'main', 460],
    ['a modified draft on a long branch', 768, 1024, DRAFT_LONG, LONG_BRANCH, null],
  ] as const).map(([what, w, h, tree, ref, narrow]) => [what, skin, w, h, tree, ref, narrow] as const));

  it.each(UNFOLD_CASES)('%s, %s, %i x %i under a mouse: `…` unfolds every crumb, and each is still a tap wide and wholly visible, its focus ring too (fix round 2, item 2)', async (what, skin, width, height, tree, ref, narrow) => {
    const app = await openRow({ width, height, skin, pointer: 'fine' }, tree, ref);
    try {
      if (narrow !== null) {
        await app.page.evaluate((w) => { (document.querySelector('.docs-head.docs-full') as HTMLElement).style.width = `${w}px`; }, narrow);
      }
      await app.page.locator('.docs-full .docs-crumbs-more').waitFor({ timeout: 10_000 });
      await app.page.locator('.docs-full .docs-crumbs-more').click();
      const r = await rowState(app.page);
      console.log(`PHH-FIGURE ${skin} ${width}x${height} unfolded ${what} ${JSON.stringify({ crumbs: r.crumbs.map((c) => Math.round(c.w)), rowH: r.rowH, actionsOnLine: r.actionsOnLine })}`);
      expect(r.folded, 'every crumb is drawn').toBe(false);
      expect(r.crumbs.length).toBe(5);
      for (const c of r.crumbs) {
        expect(c.w, `${c.text} is a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
        expect(c.inside, `${c.text} is wholly inside the crumbs`).toBe(true);
      }
      // Keyboard focus on the first crumb, by Tab from back (a programmatic focus may not match :focus-visible): its
      // ring is drawn inside its box, and the box inside the crumbs'.
      await focusBackSettled(app.page);
      await app.page.keyboard.press('Tab');
      const ring = await app.page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        if (!a.classList.contains('docs-crumb')) throw new Error(`Tab from back reached ${a.className}, not the first crumb`);
        const nav = document.querySelector('.docs-full .docs-crumbs')!.getBoundingClientRect();
        const b = a.getBoundingClientRect();
        const cs = getComputedStyle(a);
        const off = Number.parseFloat(cs.outlineOffset) + Number.parseFloat(cs.outlineWidth);
        return {
          text: a.textContent ?? '', inset: off <= 0.5, inside: b.left >= nav.left - 0.5 && b.right <= nav.right + 0.5,
          style: cs.outlineStyle,
        };
      });
      // The class alone holds for any crumb: with the first one out of the Tab order, Tab lands on a later one (review
      // 1725 F4, Task C25). Its words name it, as the deeper cases' first Tab stop does.
      expect(ring.text, 'the first Tab stop after back is the first crumb').toBe(DOCS_HEAD_TEXT.index);
      expect(ring.style, 'a ring is drawn').not.toBe('none');
      expect(ring.inset, 'the ring is drawn inside the crumb').toBe(true);
      expect(ring.inside, 'the crumb is wholly inside the crumbs').toBe(true);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Review 1704 F1 (Task C16, D-8139): a deep path the user unfolds with `…` wraps rather than clip its start, as the
  // compact head's panel does. Five directories are nine crumbs and seven are eleven; their floors (about 563 and 687 px)
  // are wider than the row at 600 (584 px) and at 900 (544 in Instrument, 564 in Refined), where one line clipped "Docs"
  // to nothing. Every crumb is then a tap wide and wholly inside the crumbs, and the first Tab stop after back, "Docs",
  // is seen.
  const deepPath = (dirs: number): string => [...Array.from({ length: dirs }, (_, i) => `dir-${String.fromCharCode(97 + i)}`), NAME].join('/');
  const DEEPER_CASES = [INSTRUMENT, REFINED].flatMap((skin) => ([5, 7] as const).flatMap((dirs) =>
    ([[600, 960], [900, 800]] as const).map(([w, h]) => [skin, dirs, w, h] as const)));

  it.each(DEEPER_CASES)('%s, %i directories, %i x %i under a mouse: the unfolded crumbs wrap, every crumb whole and the first Tab stop seen (review 1704 F1)', async (skin, dirs, width, height) => {
    const path = deepPath(dirs);
    const tree = treeOk({ entries: [entry(SECTION, path, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });
    const app = await openView({ width, height, skin, pointer: 'fine' }, tree, path);
    try {
      await app.page.goto(`${server!.origin}/docs/${PROJECT}/${SECTION}/${path}`, { waitUntil: 'load' });
      await app.page.waitForFunction(() => document.querySelector('.docs-full .docs-export')?.getAttribute('aria-label') === 'Export (plain view)', undefined, { timeout: 90_000 });
      await app.page.locator('.docs-full .docs-crumbs-more').click();
      const r = await rowState(app.page);
      const rows = await app.page.evaluate(() => {
        const nav = document.querySelector('.docs-full .docs-crumbs')!.getBoundingClientRect();
        return [...document.querySelectorAll('.docs-full .docs-crumbs li')].map((li) => {
          const b = li.getBoundingClientRect();
          return { text: li.textContent ?? '', inside: b.left >= nav.left - 0.5 && b.right <= nav.right + 0.5 && b.top >= nav.top - 0.5 && b.bottom <= nav.bottom + 0.5 };
        });
      });
      console.log(`PHH-FIGURE ${skin} ${width}x${height} unfolded-${dirs} ${JSON.stringify({ crumbs: r.crumbs.map((c) => Math.round(c.w)), rowH: r.rowH, actionsOnLine: r.actionsOnLine })}`);
      expect(r.crumbs.length, 'every crumb is drawn').toBe(dirs + 4);
      for (const c of r.crumbs) {
        expect(c.w, `${c.text} is a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
        expect(c.inside, `${c.text} is wholly inside the crumbs`).toBe(true);
      }
      for (const li of rows) expect(li.inside, `${li.text}'s item, separator included, is inside the crumbs`).toBe(true);
      expect(r.scrollW, 'no sideways scroll').toBeLessThanOrEqual(r.innerW);
      await focusBackSettled(app.page);
      await app.page.keyboard.press('Tab');
      const first = await app.page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        const nav = document.querySelector('.docs-full .docs-crumbs')!.getBoundingClientRect();
        const b = a.getBoundingClientRect();
        return { text: a.textContent ?? '', seen: Math.max(0, Math.min(b.right, nav.right) - Math.max(b.left, nav.left)), w: b.width };
      });
      expect(first.text, 'the first Tab stop after back').toBe(DOCS_HEAD_TEXT.index);
      expect(first.seen, 'it is seen whole').toBeGreaterThanOrEqual(first.w - 0.5);
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // Review 1704 F3 (Task C16, D-8139): an action drawn as its icon alone was 24 x 44 under a coarse pointer, where back,
  // the crumbs, `…` and the compact head's icons are 44 wide. On the modified draft at 1280 the words hide, so every action
  // is an icon: each is a tap wide and a tap tall.
  it.each([INSTRUMENT, REFINED])('the modified draft at 1280 x 800, %s, under a coarse pointer: every control in the row is a tap wide and a tap tall, the icons too (review 1704 F3)', async (skin) => {
    const app = await openRow({ width: 1280, height: 800, skin, touch: true }, DRAFT_DEEP, 'main');
    try {
      const r = await rowFigure(app.page);
      const s = await rowState(app.page);
      console.log(`PHH-FIGURE ${skin} 1280x800 touch-draft ${JSON.stringify({ words: s.words, controls: r.controls.map((c) => [c.name, Math.round((c.right - c.left) * 10) / 10, c.height]) })}`);
      expect(r.fine, 'a coarse pointer').toBe(false);
      expect(s.words, 'the action words are hidden').toBe(false);
      expect(r.controls.map((c) => c.name)).toEqual(expect.arrayContaining([DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView, DOCS_HEAD_TEXT.openCommitted]));
      for (const c of r.controls) {
        expect(c.right - c.left, `${c.name} is a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
        expect(c.height, `${c.name} is a tap tall`).toBeGreaterThanOrEqual(TAP - 0.5);
      }
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  // A Docs tab at a desk (desktop polish wave 174, fix round 3). The reader alone takes the window's width, so at 1280 its
  // head has more room than the console's Docs pane gives it there, and the row draws what that room allows (`HeadRow`).
  // It is the same head on the same rule: given the room the console's pane has at 1280 x 800, a Docs tab draws the very row
  // the console draws there.
  it.each([INSTRUMENT, REFINED])("the modified draft, %s, under a mouse: a Docs tab given the console's room at 1280 x 800 draws the console's row", async (skin) => {
    const inConsole = await openRow({ width: 1280, height: 800, skin, pointer: 'fine' }, DRAFT_DEEP, 'main');
    let theirs: RowState;
    let room: { pane: number; row: number };
    try {
      theirs = await rowState(inConsole.page);
      room = await inConsole.page.evaluate(() => ({
        pane: document.querySelector('.shell-detail')!.getBoundingClientRect().width,
        row: document.querySelector('.docs-full > .docs-head-bar')!.getBoundingClientRect().width,
      }));
    } finally {
      await inConsole.ctx.close();
    }
    const tab = await openRow({ width: Math.round(room.pane), height: 800, skin, pointer: 'fine', tab: 'docs' }, DRAFT_DEEP, 'main');
    try {
      expect(await tab.page.evaluate(() => document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null), 'a Docs tab').toBe('docs');
      const ours = await rowState(tab.page);
      const row = await tab.page.evaluate(() => document.querySelector('.docs-full > .docs-head-bar')!.getBoundingClientRect().width);
      console.log(`PHH-FIGURE ${skin} docs-tab console-room ${JSON.stringify({ room, row, words: ours.words, folded: ours.folded, seen: ours.seen })}`);
      expect(Math.abs(row - room.row), `the same room for the row ${JSON.stringify({ room, row })}`).toBeLessThanOrEqual(1);
      const shape = (r: RowState) => ({ words: r.words, folded: r.folded, nameWhole: r.nameWhole, actionsOnLine: r.actionsOnLine });
      expect(shape(ours), "the console's row").toEqual(shape(theirs));
      expect(tab.errors, 'no page error').toEqual([]);
    } finally {
      await tab.ctx.close();
    }
  }, 180_000);

  it.each([INSTRUMENT, REFINED].flatMap((skin) => (['a mouse', 'a coarse pointer'] as const).map((pointer) => [skin, pointer] as const)))('the modified draft at 1280 x 800, %s, a Docs tab under %s: the link back above the head, the head the window\'s width, one row, the whole name, every crumb, every control on the floor', async (skin, pointer) => {
    const view: View = pointer === 'a mouse' ? { width: 1280, height: 800, skin, pointer: 'fine', tab: 'docs' } : { width: 1280, height: 800, skin, touch: true, tab: 'docs' };
    const app = await openRow(view, DRAFT_DEEP, 'main');
    try {
      const got = await app.page.evaluate(() => {
        const box = (sel: string) => { const b = document.querySelector(sel)?.getBoundingClientRect(); return b === undefined ? null : { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
        return { tab: document.querySelector('.app-shell')?.getAttribute('data-tab') ?? null, bar: box('header.shell-tab-bar'), head: box('.docs-full'), pane: box('.shell-detail'), innerW: innerWidth };
      });
      const r = await rowState(app.page);
      const f = await rowFigure(app.page);
      console.log(`PHH-FIGURE ${skin} 1280x800 docs-tab ${pointer} ${JSON.stringify({ ...got, words: r.words, folded: r.folded, seen: r.seen, rowH: r.rowH })}`);
      expect(got.tab, 'a Docs tab').toBe('docs');
      expect(got.bar, 'the tab bar').not.toBeNull();
      expect(got.head!.top, 'the head is under the bar').toBeGreaterThanOrEqual(got.bar!.bottom - 0.5);
      expect(got.pane!.left, 'the pane is the window\'s width').toBeLessThanOrEqual(0.5);
      expect(got.pane!.right, 'the pane is the window\'s width').toBeGreaterThanOrEqual(got.innerW - 0.5);
      // The ruled header (desktop polish wave 177): the bar sits at the top, a tap tall at least, since it holds the link back;
      // the head runs across the window with one gutter on each side, and the gap under the bar is that gutter.
      expect(got.bar!.top, 'the bar is at the top').toBeLessThanOrEqual(0.5);
      expect(got.bar!.bottom - got.bar!.top, 'the bar holds a tap-tall link').toBeGreaterThanOrEqual(TAP - 0.5);
      const gutter = got.head!.left;
      expect(gutter, 'a gutter at the left').toBeGreaterThan(0);
      expect(Math.abs(got.innerW - got.head!.right - gutter), `the same gutter at the right ${JSON.stringify(got)}`).toBeLessThanOrEqual(1);
      expect(Math.abs(got.head!.top - got.bar!.bottom - gutter), `the gap under the bar is the gutter ${JSON.stringify(got)}`).toBeLessThanOrEqual(1);
      // SC5.2 (measured, both pointers, both skins): Page details' icon takes the room the last of the words had at 1280 here, so the
      // row stands at its first stage, the action words hidden (each icon keeping its name), one stage earlier than before; the whole
      // name, every crumb and one line (below) are unchanged.
      expect(r.words, 'the action words fold one stage earlier: the row has no room for them beside Page details').toBe(false);
      expect(r.nameWhole, "the page's whole name").toBe(true);
      expect(r.folded, 'every crumb is drawn').toBe(false);
      expect(r.actionsOnLine, 'one row').toBe(true);
      expect(r.scrollW, 'no sideways scroll').toBeLessThanOrEqual(r.innerW);
      if (pointer === 'a coarse pointer') {
        expect(f.fine, 'a coarse pointer').toBe(false);
        for (const c of f.controls) {
          expect(c.right - c.left, `${c.name} is a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
          expect(c.height, `${c.name} is a tap tall`).toBeGreaterThanOrEqual(TAP - 0.5);
        }
      }
      expect(app.errors, 'no page error').toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 120_000);

  it.each(SKIN_IDS.flatMap((skin) => ([
    [1280, 800],
    [915, 412],
  ] as const).map(([w, h]) => [skin, w, h] as const)))('a touch laptop keeps the floor, %s: %i x %i under a coarse pointer, every control in the row and the truth line one tap tall', async (skin, width, height) => {
    await at({ width, height, skin, touch: true }, async ({ page }) => {
      const f = await measure(page);
      const r = await rowFigure(page);
      console.log(`PHH-FIGURE ${skin} ${width}x${height} touch ${JSON.stringify({ ...f, headH: r.truth!.bottom - r.head!.top, fine: r.fine })}`);
      expect(f.head).toBe('full');
      expect(f.frameBar, 'a frame mounted at this width keeps its own bar').toBe(true);
      expect(r.fine, 'a coarse pointer').toBe(false);
      for (const c of [...r.controls, ...r.truthControls]) expect(c.height, c.name).toBeGreaterThanOrEqual(TAP - 0.5);
      expect(r.truth!.height, 'the line keeps the floor').toBeGreaterThanOrEqual(TAP - 0.5);
    });
  }, 120_000);
});

// Reader mode's entry on the Docs head (reader-mode plan Task XR1.5, spec 2026-11-20 sections 3.1 and 4.6). On a phone the one
// bar draws Reader mode as its last control, one more tool of 44 by 44 px: the bar stays one tap tall, its title stays at most 61
// px down (at 412 wide), and every control keeps the 44 px floor, at 412 x 915 and at 915 x 412 (a bar mounted at 412 and turned),
// and at 360 x 800, the commonest Android width, where a plan's bar holds back, four tools and a title, with no sideways scroll.
// On a desk the row's first action is Reader mode: it keeps its word where the row showed words before, the row stays one line and
// the head at most 80 px at 1280 x 800, 1440 x 900 and 1920 x 1080, and each action says what it shows there.
const PLANS_TREE = treeOk({ entries: [entry('plans', NAME, { committed: { kind: 'file', blob: BLOB, size: SIZE } })] });

interface BarControl { readonly name: string; readonly w: number; readonly h: number; readonly right: number }
interface BarFigure {
  readonly bar: { readonly h: number; readonly w: number };
  readonly controls: readonly BarControl[];
  readonly scrollW: number; readonly innerW: number;
}

/** The one bar's geometry: its buttons in order, the bar's own box, and the page's width against the viewport's. */
async function barFigure(page: Page): Promise<BarFigure> {
  await oneBar(page);
  return page.evaluate(async () => {
    await document.fonts.ready;
    const bar = document.querySelector('.docs-one-bar .docs-compact-bar')!;
    const b = bar.getBoundingClientRect();
    return {
      bar: { h: b.height, w: b.width },
      controls: [...bar.querySelectorAll('button')].map((c) => {
        const r = c.getBoundingClientRect();
        return { name: c.classList.contains('docs-title') ? 'title' : c.getAttribute('aria-label') ?? '', w: r.width, h: r.height, right: r.right };
      }),
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    };
  });
}

function expectWholeTaps(f: BarFigure): void {
  for (const c of f.controls) {
    expect(c.w, `${c.name}: a tap wide`).toBeGreaterThanOrEqual(TAP - 0.5);
    expect(c.h, `${c.name}: a tap tall`).toBeGreaterThanOrEqual(TAP - 0.5);
  }
}

describe('Reader mode on the one bar (X6 XR1.5)', () => {
  // The title's budget is asserted at 412 only. Turned to 915 x 412 the frame draws the library's own wide layout, whose h1 stands
  // lower by its own margins, and the case above that records this figure ('mounted at 412 x 915, then turned to 915 x 412') never
  // asserts it. What Reader mode changes is the bar, so at 915 x 412 the bar's height, the console's part above the frame
  // (CONSOLE_PART_MAX) and every control's floor are asserted, and the title's own 61 px is the phone's.
  it.each(SKIN_IDS)('%s: one bar: with Reader mode the bar stays 44 px and every control at least 44 by 44, at 412 by 915 and 915 by 412, and the title at most 61 px down at 412 by 915', async (skin) => {
    await at({ ...PHONE, skin }, async ({ page }) => {
      for (const [width, height] of [[412, 915], [915, 412]] as const) {
        // The bar mounted at 412 persists when the phone turns, so the second figure is the same bar at 915 x 412.
        await page.setViewportSize({ width, height });
        const f = await barFigure(page);
        const m = await measure(page);
        console.log(`XR15-FIGURE ${skin} ${width}x${height} ${JSON.stringify({ bar: f.bar, controls: f.controls, above: m.above })}`);
        expect(f.controls.map((c) => c.name), `${width}x${height}`).toEqual([
          DOCS_HEAD_TEXT.back, 'title', DOCS_TOOL_TEXT.jump, DOCS_TOOL_TEXT.contents, READER_MODE_TEXT.enter,
        ]);
        expectWholeTaps(f);
        expect(f.bar.h, 'the bar is one tap tall, its divider inside').toBeLessThanOrEqual(TAP + 0.5);
        expect(f.bar.h, 'the bar is a whole tap tall').toBeGreaterThanOrEqual(TAP - 0.5);
        expect(m.frameTop - m.screenTop, 'the bar and the gap under it').toBeLessThanOrEqual(CONSOLE_PART_MAX);
        if (width === 412) expect(m.above, 'px above the title').toBeLessThanOrEqual(ONE_BAR_TITLE_MAX);
        expect(f.scrollW, 'no sideways scroll').toBeLessThanOrEqual(f.innerW);
      }
    });
  }, 180_000);

  it.each(SKIN_IDS)("%s: one bar: at 360 by 800, a plan's bar holds back, four tools and the title with no sideways scroll, every control at least 44 by 44 and the title's tap width at least 44 px", async (skin) => {
    await at({ width: 360, height: 800, skin }, async ({ page }) => {
      const f = await barFigure(page);
      console.log(`XR15-FIGURE ${skin} 360x800 plan ${JSON.stringify(f)}`);
      expect(f.controls.map((c) => c.name)).toEqual([
        DOCS_HEAD_TEXT.back, 'title', DOCS_TOOL_TEXT.jump, DOCS_TOOL_TEXT.contents, DOCS_TOOL_TEXT.outline, READER_MODE_TEXT.enter,
      ]);
      expectWholeTaps(f);
      const title = f.controls.find((c) => c.name === 'title')!;
      expect(title.w, "the title's tap width").toBeGreaterThanOrEqual(TAP);
      // Both halves: the page's width is the viewport's, and the last control ends inside it, so an ancestor that clips
      // cannot hide an overflow.
      expect(f.scrollW, 'no sideways scroll').toBe(f.innerW);
      expect(f.controls.at(-1)!.right, 'the last control ends inside the viewport').toBeLessThanOrEqual(f.innerW);
      expect(f.bar.h, 'the bar is one tap tall').toBeLessThanOrEqual(TAP + 0.5);
    }, PLANS_TREE, NAME, 'plans');
  }, 180_000);
});

/** What the row's actions show and say: their names, whether their words are drawn, their tooltips, and the row's own height. */
interface DeskFigure {
  readonly head: number; readonly rowH: number; readonly mids: readonly { readonly name: string; readonly mid: number }[]; readonly backMid: number;
  readonly actions: readonly { readonly name: string; readonly words: boolean; readonly title: string | null; readonly icon: string }[];
  readonly scrollW: number; readonly innerW: number;
}

/** The full head's row: its controls' names and midlines, the row's height, and the head from its top to the truth line's bottom. */
async function deskFigure(page: Page): Promise<DeskFigure> {
  await readerEntryDrawn(page);
  return page.evaluate(async () => {
    await document.fonts.ready;
    const head = document.querySelector('.docs-head.docs-full')!;
    const row = head.querySelector(':scope > .docs-head-bar')!;
    const truth = head.querySelector(':scope > .docs-truth')!;
    const mid = (e: Element): number => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    const shown = (e: Element | null): boolean => e !== null && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
    return {
      head: truth.getBoundingClientRect().bottom - head.getBoundingClientRect().top,
      rowH: row.getBoundingClientRect().height,
      mids: [...row.querySelectorAll('button, a')].filter((e) => shown(e)).map((c) => ({ name: c.getAttribute('aria-label') ?? c.textContent ?? '', mid: mid(c) })),
      backMid: mid(row.querySelector('.docs-back')!),
      actions: [...row.querySelectorAll(':scope > .docs-actions > a, :scope > .docs-actions > button')].map((c) => ({
        name: c.getAttribute('aria-label') ?? '', words: shown(c.querySelector('.docs-action-words, .docs-reader-words')),
        title: c.getAttribute('title'), icon: c.querySelector('svg')?.innerHTML ?? '',
      })),
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    };
  });
}

/** What the row's five actions show at each desk width (Reader mode, GitHub, Share, Export, Open in browser), measured in the
 *  browser leg on the committed leaf: the word, or the icon alone. At 1280 x 800 Reader mode's word takes the room of its
 *  neighbours' (the row's first stage); at 1440 x 900 and wider every action that has words in the row shows them. Open in browser
 *  (native Docs reader wave 73) is its glyph alone in the row at every width (fix round 2), so the four before it show what they
 *  showed before it was drawn. */
const SHOWS: Readonly<Record<number, readonly ('word' | 'icon')[]>> = {
  1280: ['word', 'icon', 'icon', 'icon', 'icon', 'icon'],
  1440: ['word', 'word', 'word', 'word', 'icon', 'icon'],
  1920: ['word', 'word', 'word', 'word', 'icon', 'icon'],
};

describe('Reader mode on the desk head (X6 XR1.5)', () => {
  const ACTIONS = [READER_MODE_TEXT.enter, DOCS_HEAD_TEXT.github, DOCS_HEAD_TEXT.share, DOCS_HEAD_TEXT.exportPlainView, OPEN_NAME, DOCS_HEAD_TEXT.more];
  it.each([INSTRUMENT, REFINED].flatMap((skin) => ([[1280, 800], [1920, 1080]] as const).map(([w, h]) => [skin, w, h] as const)))(
    '%s: desk head: with Reader mode the row stays one line and the head at most 80 px at 1280 by 800 and 1920 by 1080 (%i x %i)',
    async (skin, width, height) => {
      await at({ width, height, skin, pointer: 'fine' }, async ({ page }) => {
        const f = await deskFigure(page);
        console.log(`XR15-FIGURE ${skin} ${width}x${height} desk ${JSON.stringify(f)}`);
        expect(f.actions.map((a) => a.name), 'Reader mode leads the actions').toEqual(ACTIONS);
        expect(f.actions[0]!.words, 'Reader mode keeps its word').toBe(true);
        for (const c of f.mids) expect(Math.abs(c.mid - f.backMid), `${c.name} on the row's line`).toBeLessThanOrEqual(1);
        expect(f.rowH, 'the row is one tap tall').toBeLessThanOrEqual(TAP + 0.5);
        expect(f.head, 'the head, from its top to the bottom of the truth line').toBeLessThanOrEqual(HEAD_MAX);
        expect(f.scrollW, 'no sideways scroll').toBeLessThanOrEqual(f.innerW);
      });
    }, 180_000,
  );

  // The word's own stage rule (the coordinator's ruling, condition (a)): before Reader mode was drawn the row showed every word at
  // 1280 x 800 and wider, so the Reader mode action ITSELF keeps its word from 1280 up, whatever its neighbours' words do, and its
  // word never comes back at a narrower width once it has gone (the sweep is monotonic).
  it.each([INSTRUMENT, REFINED])('%s: desk head: Reader mode keeps its word at every width from 1280 to 1920, and its word never returns at a narrower one', async (skin) => {
    await at({ width: 1280, height: 800, skin, pointer: 'fine' }, async ({ page }) => {
      await readerEntryDrawn(page);
      const seen: [number, boolean, number][] = [];
      for (const w of Array.from({ length: (1920 - 1000) / 40 + 1 }, (_, i) => 1920 - 40 * i)) {
        await page.setViewportSize({ width: w, height: 800 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const f = await deskFigure(page);
        seen.push([w, f.actions[0]!.words, f.actions.filter((a) => a.words).length]);
        expect(f.rowH, `the row is one line at ${w}`).toBeLessThanOrEqual(TAP + 0.5);
        expect(f.scrollW, `no sideways scroll at ${w}`).toBeLessThanOrEqual(f.innerW);
      }
      console.log(`XR15-FIGURE ${skin} sweep reader-word [width, reader word, words shown] ${JSON.stringify(seen)}`);
      for (const [w, word] of seen) if (w >= 1280) expect(word, `Reader mode shows its word at ${w}`).toBe(true);
      // Widest first: once the word is gone it stays gone at every narrower width.
      let gone = false;
      for (const [w, word] of seen) {
        if (gone) expect(word, `its word does not return at ${w}`).toBe(false);
        if (!word) gone = true;
      }
    });
  }, 300_000);

  // What each action shows at the three desk sizes the plan names. Share, Export and GitHub may be icons where Reader mode's word
  // takes the room (the coordinator's ruling of this wave), but Reader mode itself keeps its word wherever the row showed words
  // before it was drawn, and every action that is an icon keeps its accessible name and its tooltip (`title`, its name) and wears
  // a glyph no other action of the row wears.
  it.each([INSTRUMENT, REFINED].flatMap((skin) => ([[1280, 800], [1440, 900], [1920, 1080]] as const).map(([w, h]) => [skin, w, h] as const)))(
    '%s: desk head: what each action shows at %i x %i: Reader mode keeps its word, every icon keeps its name and tooltip, no two share a glyph',
    async (skin, width, height) => {
      await at({ width, height, skin, pointer: 'fine' }, async ({ page }) => {
        const f = await deskFigure(page);
        console.log(`XR15-FIGURE ${skin} ${width}x${height} shows ${JSON.stringify(f.actions.map((a) => [a.name, a.words ? 'word' : 'icon']))}`);
        expect(f.actions.map((a) => a.name)).toEqual(ACTIONS);
        expect(f.actions.map((a) => a.words ? 'word' : 'icon'), `what each shows at ${width}`).toEqual(SHOWS[width]);
        for (const a of f.actions) {
          expect(a.icon, `${a.name}: a glyph`).not.toBe('');
          expect(a.title, `${a.name}: its tooltip is its name`).toBe(a.name);
        }
        expect(new Set(f.actions.map((a) => a.icon)).size, 'no two actions share a glyph').toBe(f.actions.length);
      });
    }, 180_000,
  );
});
