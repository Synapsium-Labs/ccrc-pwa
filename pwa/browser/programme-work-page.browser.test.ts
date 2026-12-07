// The programme page with its Work map tab (desktop polish wave 234, spec 2026-12-03 §2, §3 and §5's look; before it the Work
// card of programme work map WM4, D-8823, spec 2026-11-16 §5), in a real Chrome over the production build, at 360, 390, 800, 1280,
// 1470 and 1920, in both skins and both themes. `test/programme-screen.test.tsx` and `test/work-map-tab.test.tsx` hold the page's
// behaviour in jsdom (what it reads, keeps, folds and links); this file holds what only an engine can say:
//   * the order: the header, then the tabs, then the one panel; in the Work map tab the goals panel first, the documents slot
//     holding the key documents panel folded to its one head (wave 239), then the tree;
//   * a ticket row's layout follows the tab's card width, not the viewport's (D-8806 `layout-by-the-cards-width`): one column
//     under a 26rem card (360 and 390), two (status | title, the facts under the title) from 26rem, three (status, title, facts)
//     from 43rem; the card is the page's width now, so 800 and every desk width reach the three-column step. Measured as the
//     row's computed grid tracks and the facts' place;
//   * nothing scrolls sideways, and nothing is clipped or cut short: no phase title, epic title, checkpoint or ticket title wider
//     than its box, no ellipsis, with a title of 130 unbroken characters and a long epic and phase title that have to wrap, every
//     fold opened as well as closed.
//
// The app answers from a fixture (`browser/app.ts`): no server, no ccd. Neutral names only: the repository is public.
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/programme-work-page.browser.test.ts
// `CCRC_SHOTS=<a directory>` keeps one picture per view.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { WORK_GROUPS, type WorkGroup, type WorkMapView } from '../../shared/plan';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { itemView, waitingView } from '../test/ledgersFixture';

const THEMES = [PHOSPHOR, 'light'];
const SKINS = [REFINED, INSTRUMENT];
// 800 is the one sampled width between 690 and 900. The windows around the card's 43rem three-column step are sampled on their own
// below (`NEAR_THE_STEP`), where the title's room was short before the step moved from 40rem (review 2956 F2).
const WIDTHS = [360, 390, 800, 1280, 1470, 1920];
/** The one-column windows that put the card just under, and just past, the 43rem three-column step. */
const NEAR_THE_STEP = [690, 700, 715, 719, 725, 731, 740];
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

const NOW = Date.now();
const DAY = 86_400_000;
const LONG = 'a-deliberately-long-title-without-a-break-that-has-to-wrap-on-a-phone-screen-and-in-a-narrow-column-and-keeps-going-on-and-on-to-130';
const ZERO = Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
const EPIC_A = { key: 'epic-a', title: `Epic A ${LONG}` };
const EPIC_B = { key: 'epic-b', title: 'Epic B, the guide' };

type Status = WorkMapView['items'][number]['status'];
const ticket = (key: string, title: string, status: Status, group: WorkGroup, over: Record<string, unknown> = {}): WorkMapView['items'][number] => ({
  key, title, status, group, reason: null, epic: EPIC_A, phases: [], runId: null, wave: null, doneAt: null, itemIds: [], lastFailedRunId: null, ...over,
}) as never;

const ITEMS = [
  ticket('t-1', 'Done in the first phase', 'done', 'done', { doneAt: NOW - 9 * DAY, phases: [{ key: 'p1', number: 1, carriedTo: null, carriedFrom: [] }] }),
  ticket('t-2', `Running ${LONG}`, 'working', 'in-progress', { runId: 12, lastMoveAt: NOW - 3 * 60_000, phases: [{ key: 'p2', number: 2, carriedTo: null, carriedFrom: [] }] }),
  ticket('t-3', 'Carried to the third phase', 'not-started', 'not-started', { epic: EPIC_B, phases: [
    { key: 'p2', number: 2, carriedTo: { key: 'p3', number: 3 }, carriedFrom: [] }, { key: 'p3', number: 3, carriedTo: null, carriedFrom: [{ key: 'p2', number: 2 }] }] }),
  ticket('t-4', 'Needs the operator', 'waiting-on-you', 'waiting-on-you', { epic: EPIC_B, itemIds: [7], phases: [{ key: 'p3', number: 3, carriedTo: null, carriedFrom: [] }] }),
  ticket('t-5', 'Stuck on a review', 'stuck', 'held', { epic: EPIC_B, runId: 13, phases: [{ key: 'p3', number: 3, carriedTo: null, carriedFrom: [] }] }),
];
const WORK: WorkMapView = {
  source: 'plan', end: null, verdicts: 'read', counts: { ...ZERO, done: 1, 'in-progress': 1, 'waiting-on-you': 1, held: 1, 'not-started': 1 }, items: ITEMS,
  phases: [
    { key: 'p1', number: 1, title: 'Foundations', summary: '', finish: { at: NOW - 9 * DAY }, counts: { ...ZERO, done: 1 }, carried: 0, carriedOut: [], wholeEpics: [], items: ['t-1'] },
    { key: 'p2', number: 2, title: `The build, ${LONG}`, summary: 'The second phase builds the card and mounts it on the page.', finish: null, counts: { ...ZERO, 'in-progress': 1 },
      carried: 1, carriedOut: ['t-3'], wholeEpics: [], items: ['t-2', 't-3'] },
    { key: 'p3', number: 3, title: 'The guide', summary: '', finish: null, counts: { ...ZERO, 'waiting-on-you': 1, held: 1, 'not-started': 1 }, carried: 0, carriedOut: [],
      wholeEpics: ['epic-b'], items: ['t-3', 't-4', 't-5'] },
  ],
  notInPhase: [],
  epics: [
    { ...EPIC_A, done: 1, total: 2, url: null, dropped: false, checkpointsMet: 1, checkpointsTotal: 2, items: ['t-1', 't-2'], checkpoints: [
      { key: 'c-1', title: `Checkpoint ${LONG}`, kind: 'acceptance', state: 'met', metAt: NOW - 8 * DAY, evidence: { pr: 88 }, url: null },
      { key: 'c-2', title: 'Operator switches it on', kind: 'operator-act', state: 'open', metAt: null, evidence: null, url: null }] },
    { ...EPIC_B, done: 0, total: 3, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, items: ['t-3', 't-4', 't-5'], checkpoints: [] },
  ],
  initiatives: [], doneWhen: [{ text: 'The card shows the plan', proved: true }, { text: 'Plans are declared', proved: false }], beforePlan: null, runs: null,
};

const RUNS = [{
  id: 12, program: 'prog-a', programTitle: 'Programme A', wave: 2, waveOf: 5, project: 'project-a', homeProject: 'project-a', sessionId: 'project-a-w12',
  workspace: 'ws-12', branch: 'ws/12', state: 'working', kind: 'work', reviews: null, claimedBy: 'project-a-coord', resumed: false, clearedAt: null,
  openedAt: NOW - 3_600_000, dispatchStartedAt: null, dispatchedAt: NOW - 3_000_000, closedAt: null, handoffCommit: null, items: { done: 1, total: 4 },
  unreadMail: 0, health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false, clearError: null,
    coordKickoffPendingSince: null }, childReclaim: null, reviewCap: null, hadChild: false,
}];
const GOALS = {
  program: 'prog-a', specPath: null, inShort: 'A console view of what the programme is building, in a sentence that is long enough to wrap on a phone.',
  inShortAt: NOW - 3 * DAY, modifications: [],
};
const FIXTURE: AppFixture = {
  api: {
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: WORK },
    '/api/programmes/prog-a/goals': { ok: true, goals: GOALS },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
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

interface Box { left: number; right: number; top: number; bottom: number; width: number; height: number }
interface Measured {
  viewport: number; pageScrollWidth: number; pageClientWidth: number;
  root: { scrollWidth: number; clientWidth: number; box: Box };
  head: Box; tabs: Box; panel: Box; goals: Box; tree: Box; slot: Box | null; slotHidden: boolean;
  /** The card's own width, inside its box: what the layout rows switch on. */
  cardWidth: number;
  /** The first ticket row's computed grid tracks, in px: one on a phone, two (status | title, the facts under the title) from a 26rem card,
   *  three (status | title | facts) from a 43rem card. */
  tracks: number[];
  /** A row with facts (t-2): its title and its facts, as boxes, to say where the facts stand against the title (review 2956 F5). */
  placed: { what: Box; facts: Box };
  rem: number;
  /** The width of the plain ticket's `.wk-what` (its title): the room a title has (review 2922 F2). */
  titleTrack: number;
  /** The head's programme icon and its title (WM4 fix round 1): the icon stands on the title's line, as tall as its text. */
  icon: { ico: Box; title: Box; lineHeight: number; fontSize: number; kicker: boolean };
  /** Each epic key's height in lines: more than one means it broke. */
  keyLines: number[];
  headings: { phases: number; foldInEach: boolean };
  ellipsis: string[];
  clipped: string[];
  /** Every phase, epic, checkpoint and ticket title: is it inside the card and as wide as its text needs? */
  titles: { cls: string; overflows: boolean; outside: boolean }[];
}

/** Opens every fold of the tree, a click at a time (each click may draw new folds beneath it), and every evidence disclosure. */
const openAll = async (root: Locator): Promise<void> => {
  for (let i = 0; i < 60; i += 1) {
    const closed = root.locator('.pw-fold[aria-expanded="false"]');
    if ((await closed.count()) === 0) break;
    await closed.first().click();
  }
  expect(await root.locator('.pw-fold[aria-expanded="false"]').count(), 'every fold opened').toBe(0);
  await root.evaluate((r) => { for (const d of r.querySelectorAll('details')) (d as HTMLDetailsElement).open = true; });
};

/** The page's geometry, measured in the page. */
const measure = (root: Element): Measured => {
  const box = (e: Element): Box => {
    const r = e.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  const one = (sel: string): Element => {
    const found = root.querySelector(sel);
    if (found === null) throw new Error(`no ${sel}`);
    return found;
  };
  const card = one('.wk-card.pw-map');
  const cardBox = box(card);
  const row = one('.wk-row[data-ticket="t-2"]');
  const slot = root.querySelector('[data-slot="programme-documents"]');
  return {
    viewport: window.innerWidth,
    pageScrollWidth: document.documentElement.scrollWidth,
    pageClientWidth: document.documentElement.clientWidth,
    root: { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, box: box(root) },
    head: box(one('.ph-head')), tabs: box(one('[role="tablist"]')), panel: box(one('[role="tabpanel"]')),
    goals: box(one('.pg-goals')), tree: box(one('.pw-tree')),
    slot: slot === null ? null : box(slot), slotHidden: slot !== null && (slot as HTMLElement).hidden && slot.childElementCount === 0,
    // The width the card's container query reads: its content box. Since fix round 1 the map panel is inset as the other
    // panels are, so its padding and edge are not part of the room its rows step on.
    cardWidth: (() => { const k = getComputedStyle(card); return card.clientWidth - parseFloat(k.paddingLeft) - parseFloat(k.paddingRight); })(),
    tracks: getComputedStyle(row).gridTemplateColumns.split(' ').map(parseFloat),
    placed: { what: box(one('.wk-row[data-ticket="t-2"] .wk-what')), facts: box(one('.wk-row[data-ticket="t-2"] .wk-facts')) },
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    titleTrack: box(one('.wk-row[data-ticket="t-4"] .wk-what')).width,
    icon: {
      ico: box(one('.pv-head .pv-ico')), title: box(one('.pv-head .pv-title')), lineHeight: parseFloat(getComputedStyle(one('.pv-head .pv-title')).lineHeight),
      fontSize: parseFloat(getComputedStyle(one('.pv-head .pv-title')).fontSize), kicker: root.querySelector('.pv-kicker') !== null,
    },
    // Lines counted from the text's own line boxes (distinct tops), since a computed line height may read `normal`.
    keyLines: [...card.querySelectorAll('.pw-epic > .pw-head .pw-key')].map((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    }),
    headings: {
      phases: card.querySelectorAll('h3.wk-phase-head').length,
      foldInEach: [...card.querySelectorAll('h3.wk-phase-head')].every((h) => h.querySelector('.pw-fold') !== null),
    },
    ellipsis: [...root.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis').map((e) => e.tagName.toLowerCase()),
    // A screen-reader-only word (`.sr-only`, the definition of done's proved mark) is a 1px box by design: clipped on purpose.
    clipped: [...root.querySelectorAll('*')]
      .filter((e) => !e.classList.contains('sr-only'))
      .filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline')
      .map((e) => e.tagName.toLowerCase() + '.' + (e.getAttribute('class') ?? '')),
    titles: [...card.querySelectorAll('.wk-phase-title, .wk-ticket-title, .pw-epic .pw-title, .wk-cp-title')].map((e) => ({
      cls: e.getAttribute('class') ?? '',
      overflows: e.scrollWidth > e.clientWidth + 1,
      outside: box(e).right > cardBox.right + 0.5 || box(e).left < cardBox.left - 0.5,
    })),
  };
};

const open = async (view: AppView, fixture: AppFixture = FIXTURE): Promise<Awaited<ReturnType<typeof openApp>> & { root: Locator }> => {
  const app = await openApp(browser!, view, fixture);
  await app.page.goto(server!.origin + '/programmes/prog-a');
  const root = app.page.locator('.pv[data-program="prog-a"]');
  // The started ticket's path draws open on arrival (the tree's rule), so its row is there without a click.
  await root.locator('.pw-map .wk-row[data-ticket="t-2"]').waitFor({ timeout: 30_000 });
  return { ...app, root };
};

const picture = async (page: Page, root: Locator, width: number, name: string): Promise<void> => {
  const shots = process.env.CCRC_SHOTS;
  if (!shots) return;
  // The shell scrolls inside its own pane, so the picture is taken from a window tall enough to hold the page whole.
  await page.setViewportSize({ width, height: 2600 });
  await root.screenshot({ path: path.join(shots, name) });
};

/** A ticket row's layout by the card's own width, as the stylesheet's two container steps say it (`card-width-steps`): one track below
 *  26rem, two from 26rem (status | title, the facts under it), three from 43rem (status | title | facts); the status track is 6.75rem
 *  and then 7.5rem. */
const STEP_THREE = 43;
const STEP_TWO = 26;
const assertRowLayout = (m: Measured, at: string, width: number): void => {
  const want: readonly [number | null, number] = m.cardWidth >= STEP_THREE * m.rem ? [7.5, 3] : m.cardWidth >= STEP_TWO * m.rem ? [6.75, 2] : [null, 1];
  expect(m.tracks.length, `${at}: a ${Math.round(m.cardWidth)}px card draws ${m.tracks.length} row tracks, not ${want[1]}`).toBe(want[1]);
  if (want[0] !== null) expect(m.tracks[0], `${at}: the status track`).toBeCloseTo(want[0] * m.rem, 0);
  // Where the facts stand (review 2956 F5): in the third track, right of the title, from the three-column step; under the title, level with its
  // left edge, in a two-track row.
  if (want[1] === 3) expect(m.placed.facts.left, `${at}: the facts are not right of the title in a three-track row`).toBeGreaterThanOrEqual(m.placed.what.right - 0.5);
  if (want[1] === 2) {
    expect(m.placed.facts.top, `${at}: the facts are not under the title in a two-track row`).toBeGreaterThanOrEqual(m.placed.what.bottom - 0.5);
    expect(Math.abs(m.placed.facts.left - m.placed.what.left), `${at}: the facts are not under the title's left edge`).toBeLessThan(1);
  }
  // From 800 up a row is never stacked in one column, and since the card is the page's width every such window reaches the
  // three-column step: a sample whose card fell under it would pass the track count above on the wrong layout (review 2956 M6).
  if (width >= 800) expect(m.cardWidth, `${at}: the card no longer reaches the three-column step`).toBeGreaterThanOrEqual(STEP_THREE * m.rem);
};

let phoneTrack: Promise<number> | undefined;
/** The title room at 360, Refined light: the floor every wider window has to keep. Measured once. */
const phoneTitleTrack = (): Promise<number> => {
  phoneTrack ??= (async () => {
    const { ctx, root } = await open({ skin: REFINED, theme: 'light', width: 360 });
    try { await openAll(root); return (await root.evaluate(measure)).titleTrack; } finally { await ctx.close(); }
  })();
  return phoneTrack;
};

// The sample data agrees with itself (review 2956 F4): a row's epic is the epic that lists it, so an epic's count and the rows under it, and every
// picture taken from this data, read the way a real server's data does.
describe('the sample data is consistent (WM7)', () => {
  it('every epic lists the tickets whose tag names it, and only those', () => {
    for (const e of WORK.epics) {
      expect(ITEMS.filter((i) => i.epic?.key === e.key).map((i) => i.key), `epic ${e.key}`).toEqual(e.items);
      expect(e.total, `epic ${e.key}'s total`).toBe(e.items.length);
    }
    expect(WORK.epics.flatMap((e) => e.items).sort(), 'every ticket is listed by one epic').toEqual(ITEMS.map((i) => i.key).sort());
  });
});

describe('the programme page with its Work map tab, per width, skin and theme (wave 234)', () => {
  for (const width of WIDTHS) {
    it(`the width table holds at ${width}px, in both skins and both themes`, async () => {
      for (const skin of SKINS) {
        for (const theme of THEMES) {
          const view: AppView = { skin, theme, width };
          const at = named(view);
          const { ctx, page, errors, root } = await open(view);
          try {
            // As the operator sees it first (the folds as the tree's rule draws them), then with every fold open.
            await picture(page, root, width, `programme-${skin}-${theme}-${width}.png`);
            // The documents slot as it arrives, before any fold is opened: the key documents panel folded to its one head.
            const folded = await root.evaluate((r) => {
              const slot = r.querySelector('[data-slot="programme-documents"]');
              const fold = slot?.querySelector('.pw-fold') ?? null;
              return { expanded: fold?.getAttribute('aria-expanded') ?? null, height: slot === null ? null : slot.getBoundingClientRect().height };
            });
            expect(folded.expanded, `${at}: the documents panel arrives folded`).toBe('false');
            expect(folded.height, `${at}: the folded documents panel is at least one tap-floor head tall`).toBeGreaterThanOrEqual(44);
            expect(folded.height, `${at}: the folded documents panel is one head, shorter than two`).toBeLessThan(2 * 44);
            await openAll(root);
            await picture(page, root, width, `programme-open-${skin}-${theme}-${width}.png`);
            const m = await root.evaluate(measure);

            // No sideways scroll, nothing clipped or cut short.
            expect(m.root.scrollWidth, `${at}: the page root overflows sideways`).toBeLessThanOrEqual(m.root.clientWidth);
            expect(m.pageScrollWidth, `${at}: the page scrolls sideways`).toBeLessThanOrEqual(m.pageClientWidth);
            expect(m.root.box.right, `${at}: the page runs past the viewport`).toBeLessThanOrEqual(m.viewport + 0.5);
            expect(m.ellipsis, `${at}: text is cut short with an ellipsis`).toEqual([]);
            expect(m.clipped, `${at}: an element is wider than its box`).toEqual([]);
            expect(m.titles.length, `${at}: the tree draws its titles`).toBeGreaterThan(8);
            expect(m.titles.filter((t) => t.overflows || t.outside), `${at}: a phase, epic, checkpoint or ticket title is clipped`).toEqual([]);
            expect(m.headings.phases, `${at}: three phase headings`).toBe(3);
            expect(m.headings.foldInEach, `${at}: each phase heading holds its fold`).toBe(true);

            // The page's order, with every fold open: the header, the tabs, the panel; in the Work map tab the goals panel, the
            // documents slot holding the key documents panel (wave 239; its folded height is measured above), the tree.
            expect(m.tabs.top, `${at}: the tabs are not under the header`).toBeGreaterThanOrEqual(m.head.bottom - 0.5);
            expect(m.panel.top, `${at}: the panel is not under the tabs`).toBeGreaterThanOrEqual(m.tabs.bottom - 0.5);
            expect(m.tree.top, `${at}: the tree is not under the goals panel`).toBeGreaterThanOrEqual(m.goals.bottom - 0.5);
            expect(m.slotHidden, `${at}: the documents slot is drawn`).toBe(false);
            expect(m.slot, `${at}: the documents slot`).not.toBeNull();
            expect(m.slot!.top, `${at}: the documents slot is under the goals panel`).toBeGreaterThanOrEqual(m.goals.bottom - 0.5);
            expect(m.slot!.bottom, `${at}: the documents slot is above the tree`).toBeLessThanOrEqual(m.tree.top + 0.5);
            assertRowLayout(m, at, width);
            // The head: the programme icon before the title on the title's own line, sized to its text, and no kicker word.
            expect(m.icon.kicker, `${at}: the head still draws its kicker`).toBe(false);
            expect(m.icon.ico.right, `${at}: the icon is not before the title`).toBeLessThanOrEqual(m.icon.title.left + 0.5);
            expect(Math.abs((m.icon.ico.top + m.icon.ico.bottom) / 2 - (m.icon.title.top + m.icon.title.bottom) / 2), `${at}: the icon is not on the title's line`)
              .toBeLessThanOrEqual(m.icon.lineHeight / 2 + 1);
            expect(m.icon.ico.height, `${at}: the icon is not sized to the title's text`).toBeLessThanOrEqual(m.icon.fontSize * 1.2);
            expect(m.icon.ico.height, `${at}: the icon is not sized to the title's text`).toBeGreaterThanOrEqual(m.icon.fontSize * 0.8);
            // F2 of review 2922: a title has at least the room on a desk that it has on a phone.
            const ref = await phoneTitleTrack();
            expect(m.titleTrack, `${at}: a ticket's title has less room (${Math.round(m.titleTrack)}px) than on a phone (${Math.round(ref)}px)`).toBeGreaterThanOrEqual(ref - 1);
            expect(errors, `${at}: page errors`).toEqual([]);
          } finally {
            await ctx.close();
          }
        }
      }
    }, 300_000);
  }
});

// Review 2956 F2: just under and just past the three-column step, a title keeps at least its phone room.
describe('a ticket\'s title keeps its phone room just under and just past the three-column step (WM7)', () => {
  for (const width of NEAR_THE_STEP) {
    it(`at ${width}px, ${REFINED}, light`, async () => {
      const { ctx, errors, root } = await open({ skin: REFINED, theme: 'light', width });
      try {
        await openAll(root);
        const m = await root.evaluate(measure);
        const ref = await phoneTitleTrack();
        expect(m.titleTrack, `${width}px: a ticket's title has less room (${Math.round(m.titleTrack)}px) than on a phone (${Math.round(ref)}px)`).toBeGreaterThanOrEqual(ref - 1);
        assertRowLayout(m, `${width}px`, width);
        expect(m.pageScrollWidth, `${width}px: the page scrolls sideways`).toBeLessThanOrEqual(m.pageClientWidth);
        expect(errors, 'page errors').toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 120_000);
  }
});

// The page keeps the last view when a re-read comes back unreadable, and says so, at the two ends of the table (spec §5.1; review 2268
// F15). The first read answers the view; the fleet's runs frame then moves this programme's run, the page reads again, and the
// answer is the server's own `unreadable` word.
describe('an unreadable re-read keeps the last view (WM4)', () => {
  for (const width of [360, 1280]) {
    for (const [skin, theme] of [[REFINED, 'light'], [INSTRUMENT, PHOSPHOR]] as const) {
      it(`at ${width}px, ${skin}, ${theme}`, async () => {
        const fixture: AppFixture = { ...FIXTURE, api: { ...FIXTURE.api } };
        const { ctx, page, errors, send, root } = await open({ skin, theme, width }, fixture);
        try {
          (fixture.api as Record<string, unknown>)['/api/programmes/prog-a/plan'] = {
            ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: { unreadable: 'run-unreadable' },
          };
          send('/ws/fleet', { type: 'runs', runs: [{ ...RUNS[0]!, state: 'awaiting-review' }] });
          const note = root.locator('.pw-map .wk-unreadable');
          await note.waitFor({ timeout: 30_000 });
          expect(await note.textContent()).toBe('The work could not be read: the runs could not be read');
          expect(await root.locator('.wk-headline').textContent(), 'the last view is still drawn').toBe('1 of 5 done');
          await openAll(root);
          await picture(page, root, width, `unreadable-${skin}-${theme}-${width}.png`);
          const m = await root.evaluate(measure);
          expect(m.pageScrollWidth, 'the page scrolls sideways').toBeLessThanOrEqual(m.pageClientWidth);
          expect(m.titles.filter((t) => t.overflows || t.outside), 'a title is clipped').toEqual([]);
          expect(errors, 'page errors').toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 120_000);
    }
  }
});

// The same page with titles of ordinary length: what the operator sees first, and the pictures the task note names (`CCRC_SHOTS`).
describe('the page with ordinary titles (WM4)', () => {
  const PLAIN = JSON.parse(JSON.stringify(WORK).replaceAll(LONG, 'with a plain name')) as WorkMapView;
  for (const width of [360, 800, 1280]) {
    for (const theme of ['light', PHOSPHOR]) {
      it(`at ${width}px, ${REFINED}, ${theme}`, async () => {
        const fixture: AppFixture = { ...FIXTURE, api: { ...FIXTURE.api,
          '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: PLAIN } } };
        const app = await open({ skin: REFINED, theme, width }, fixture);
        try {
          await picture(app.page, app.root, width, `plain-${REFINED}-${theme}-${width}.png`);
          await openAll(app.root);
          const m = await app.root.evaluate(measure);
          expect(m.pageScrollWidth, 'the page scrolls sideways').toBeLessThanOrEqual(m.pageClientWidth);
          expect(m.titles.filter((t) => t.overflows || t.outside), 'a title is clipped').toEqual([]);
          // F2 of review 2922: an epic key stays on one line, so it never breaks inside a word.
          // An epic is drawn under each phase that holds its tickets: A in phases 1 and 2, B in phases 2 and 3.
          expect(m.keyLines.length, 'each epic under each of its phases').toBe(4);
          expect(m.keyLines.filter((n) => n !== 1), `at ${width}px an epic key broke across lines`).toEqual([]);
          expect(m.titleTrack, `at ${width}px a title has less room than on a phone`).toBeGreaterThanOrEqual((await phoneTitleTrack()) - 1);
          expect(app.errors, 'page errors').toEqual([]);
        } finally {
          await app.ctx.close();
        }
      }, 120_000);
    }
  }
});
