// The session overview card at a desk (session overview card, plan wave B, task B5; spec 2026-11-29 §2.2 and §2.5; the
// coordinator's ruling 1: a column from a session PANE of 1040 px), in a real Chrome over the production build.
//
// What jsdom cannot hold, at 900, 1280, 1440 and 1920 px windows, in both skins, dark (Phosphor) and light:
//   - "placed as the decider says for the pane it measures": the pane's laid-out width, read here, gives the card's place
//     through the same decider (`overviewPlacement`), and the page shows that place;
//   - "the column: open, a 320 px track, full height beside the chat, header included": the chat and the card share the
//     pane;
//   - "the float: closed on arrival; opened, 320 wide over the chat's right edge, under the header, above the composer,
//     the chat's width unchanged; Escape closes it and focus returns to the Overview button";
//   - "no sideways page scroll".
// And, from the inspector rail's own Chrome file (desktop polish T3e, D-6385), which this one replaces in the card's terms:
//   - "the column open on every session open": folded for one visit, the next session opens it again;
//   - "the left panel's track widened re-places the card live": no reload, the pane is re-measured;
//   - "folding at the newest turn keeps the reader at the newest turn": the chat widens and the reader stays, and stays
//     again when the card is shown again;
//   - "a float taller than the room above the composer stops above it": a card of thirty tasks and twelve mail rows, every
//     fold opened once (the Tasks section's "See all" and every heading folded by default, Mail's among them; the case
//     asserts all thirty tasks and twelve mail rows are drawn), so the float's height cap is what keeps the composer clear
//     (fix round 1, review 4487 F6; wave C, C0, review 4502 F-A);
//   - wave H (spec §2.7): at a desk the card is a panel, rounded with an edge, inset by the spacing scale inside the
//     column's 320 px track (so the chat's box does not move) and from the float's edges;
//   - wave 223 (review 4699 L3-1) and wave 224 (review 4729 N6, N5): a card mail row's icon, its cut sender, its kind and
//     its subject stay on one line, at 11, 39 and 90 characters, in the column at 1440 and in the float at 1280;
//   - "the Overview button's word sits beside its glyph" at a desk (`chat.css`'s `.chat-head .keycap--overview`), and
//     "under touch emulation it is at least 44 px".
//
// With `CCRC_SHOTS=<dir>` the placement cases save one picture per view (`overview-<skin>-<theme>-<width>.png`, the float's
// opened as `-open`), before their assertions.
//
// The merge queue is this file's arbiter (a pull request's fast run does not run the browser leg). Run:
// `( cd pwa && ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overview-card.browser.test.ts )`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { WORK_GROUPS, type WorkEpicView, type WorkMapView } from '../../shared/plan';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { COMMIT_A, entry, treeOk, treeResponse } from '../test/docsFixtures';
import { fleetSession } from '../test/fleetFixture';
import { waitingView } from '../test/ledgersFixture';
import { run } from '../test/rollupFixture';
import { withRunBinding } from '../test/runBindingFixture';
import { OVERVIEW_FLOAT_WIDTH, overviewPlacement } from '../src/inspector/overviewPlacement';

const NOW = 1_792_362_479;
const ID = 'lane-a-project-a-quiet-basin';
const OTHER = 'lane-a-project-a-still-cove';
const row = (id: string, workspace: string) => fleetSession({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: `/w/project-a/${workspace}`,
  workspace, name: workspace, status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high',
});
const EVENTS = longTranscript(60);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;
const frames = (id: string): object[] => [
  backlogFrame(EVENTS),
  { type: 'tasks', tasks: [
    { id: '1', subject: 'build the card', description: 'why', activeForm: 'building the card', status: 'in_progress' },
    { id: '2', subject: 'place it at a desk', description: 'where', activeForm: 'placing it', status: 'pending' },
  ] },
  { type: 'mail', mail: [{
    id: 1, deliveryId: 1, at: NOW * 1000 - 30_000, fromId: 'coordinator', toId: id, runId: 3, kind: 'question',
    subject: 'rebase before you start?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
    lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  }] },
];
// A session whose card is taller than the room above the composer (fix round 1, review 4487 F6): thirty tasks and twelve
// mail rows, every fold opened once (Tasks' "See all" and Mail's heading), so "the float never covers the
// composer" reds when the float's height cap goes.
const TALL = 'lane-a-project-a-long-ridge';
/** Review 4694 F1: a sender id of 90 characters and a path whose one segment is 120 characters with no break in it. */
const LONG_SENDER = 'lane-a-project-a-a-session-whose-name-runs-on-and-on-past-any-id-in-use-on-the-fleet-today'.slice(0, 90);
const LONG_PATH = `/w/project-a/notes/${'abcdefghij'.repeat(12)}.md`;
/** Wave 223 (review 4699 L3-1): a sender of 39 characters, about the longest id in use, where the review's lens put the
 *  wrap threshold. */
const MID_SENDER = 'lane-a-project-a-the-longest-session-id-today'.slice(0, 39);
/** Wave 225 (review 4746 F5, the coordinator's ruling): two senders sharing a long lane and project prefix, which differ
 *  only at their end. The card cuts a sender from the middle, so each keeps its end whole and the two read differently. */
const PAIR_A = 'lane-a-project-a-the-shared-session-prefix-coordinator';
const PAIR_B = 'lane-a-project-a-the-shared-session-prefix-reviewer';
/** Wave 226 (review 4768 F1): a sender with an end that fits the half cap whole, so its head is drawn uncut beside it. */
const SHORT_PAIRED = 'lane-a-reviewer';
/** The card's senders the row-line read names: a short one, about the longest id in use, one far past it, and the pair. */
const ROW_SENDERS = ['coordinator', MID_SENDER, LONG_SENDER, PAIR_A, PAIR_B];
/** The card's senders drawn as a head and an end, cut or not, whose text the sender-text read names. */
const SPLIT_SENDERS = [MID_SENDER, LONG_SENDER, PAIR_A, PAIR_B, SHORT_PAIRED];
const SPLIT_TEXT = SPLIT_SENDERS.map((s) => `${s.length}: one id`);
const ROW_LINES = ROW_SENDERS.map((s) => `${s.length}: one line`);
/** Wave 224 (review 4729 N6, the coordinator's ruling; spec §2.7, each list row is one line): each named sender's card mail
 *  row keeps its icon, its sender, its kind and its subject's first box on one line, the sender cut. Wave 223's measure
 *  (review 4699 L3-1), extended from the sender to the kind and the subject: the icon's middle lies inside each part's box
 *  (a part wrapped below the icon stands a whole line lower, measured 24 px at 1440). Not their tops within a pixel: the
 *  icon is centred on the line, so on one line its top stands 1.8 px off the sender's (measured, both skins). Passed whole
 *  to `page.evaluate`, so it names nothing outside itself; the column and the float both read it (review 4729 N5). */
const rowLines = (senders: string[]): string[] => {
  const card = document.getElementById('overview')!;
  return senders.map((name) => {
    const from = [...card.querySelectorAll<HTMLElement>('.mail-strip-from')].find((e) => e.textContent === name);
    const row = from?.closest('.mail-strip-row');
    const icon = row?.querySelector('.mail-strip-icon');
    if (from === undefined || row == null || icon == null) return `${name.length}: not drawn`;
    const i = icon.getBoundingClientRect();
    const mid = (i.top + i.bottom) / 2;
    const off = (['from', 'kind', 'subject'] as const).flatMap((part) => {
      const el = row.querySelector(`.mail-strip-${part}`);
      if (el === null) return [`${part} not drawn`];
      const b = el.getBoundingClientRect();
      return mid >= b.top && mid <= b.bottom ? [] : [`${part}: icon middle ${(mid - b.top).toFixed(1)} px from its top`];
    });
    // Wave 225 (review 4746 F4): one line is not enough. The subject shares line 1 at any width, down to none, so the start
    // of it must show (at least 3em drawn); and a short sender, narrower than the cap, is never cut, so a cap that shrank
    // below it reds here too, not only in `mail-strip`'s text pin.
    const subject = row.querySelector<HTMLElement>('.mail-strip-subject');
    if (subject !== null) {
      const em = parseFloat(getComputedStyle(subject).fontSize);
      if (subject.clientWidth < 3 * em) off.push(`subject: ${subject.clientWidth} px drawn, under 3em`);
    }
    if (name.length <= 11 && [from, ...from.querySelectorAll<HTMLElement>('*')].some((e) => e.scrollWidth > e.clientWidth)) {
      off.push('a short sender cut');
    }
    return off.length === 0 ? `${name.length}: one line` : `${name.length}: ${off.join(', ')}`;
  });
};
/** Wave 225 (review 4746 F5, the coordinator's ruling): the card cuts a sender from the middle. For each named sender, what
 *  its end shows: `…` when its head is cut, then the end's text when the end is drawn whole inside the sender's box; so two
 *  ids that share a long prefix read differently. Passed whole to `page.evaluate`, as `rowLines` is. */
const senderEnds = (senders: string[]): string[] => {
  const card = document.getElementById('overview')!;
  return senders.map((name) => {
    const from = [...card.querySelectorAll<HTMLElement>('.mail-strip-from')].find((e) => e.textContent === name);
    if (from === undefined) return `${name.length}: not drawn`;
    const end = from.querySelector<HTMLElement>('.mail-strip-from-end');
    const head = from.querySelector<HTMLElement>('.mail-strip-from-head');
    if (end === null || head === null) return `${name.length}: no end kept`;
    const f = from.getBoundingClientRect();
    const e = end.getBoundingClientRect();
    const whole = e.width > 0 && end.scrollWidth <= end.clientWidth && e.left >= f.left - 0.5 && e.right <= f.right + 0.5;
    if (!whole) return `${name.length}: end cut`;
    return `${head.scrollWidth > head.clientWidth ? '…' : ''}${end.textContent ?? ''}`;
  });
};
/** Wave 226 (review 4768 F1, the coordinator's ruling): a sender cut from the middle still reads as one whole id in its
 *  rendered text and in a selection of it. Its head and its end are drawn inline (the head an inline block that takes the
 *  ellipsis), never as two flex items, which the browser makes blocks and so writes a line break between. For each named
 *  sender: its `innerText`, and the text of a selection of its contents, each the whole id with no break inside it.
 *  Passed whole to `page.evaluate`, as `rowLines` is. */
const senderText = (senders: string[]): string[] => {
  const card = document.getElementById('overview')!;
  return senders.map((name) => {
    const from = [...card.querySelectorAll<HTMLElement>('.mail-strip-from')].find((e) => e.textContent === name);
    if (from === undefined) return `${name.length}: not drawn`;
    const range = document.createRange();
    range.selectNodeContents(from);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const selected = selection.toString();
    selection.removeAllRanges();
    const off = [
      ...(from.innerText === name ? [] : [`innerText ${JSON.stringify(from.innerText)}`]),
      ...(selected === name ? [] : [`selection ${JSON.stringify(selected)}`]),
    ];
    return off.length === 0 ? `${name.length}: one id` : `${name.length}: ${off.join(', ')}`;
  });
};
const tallFrames = (id: string): object[] => [
  backlogFrame(EVENTS),
  { type: 'tasks', tasks: Array.from({ length: 30 }, (_, i) => ({
    id: String(i + 1), subject: `step ${i + 1} of the long plan`, description: 'why', activeForm: `doing step ${i + 1}`,
    status: i === 0 ? 'in_progress' : 'pending',
  })) },
  // Subjects long enough to be cut in the card, and one delivery parked, whose status line is long too (fix round 1: the
  // card's open mail list, uncapped, must still stay inside the card); a sender id of 90 characters and an artifact path
  // with one unbroken segment of 120 (fix round 2, review 4694 F1: each made the card scroll sideways).
  { type: 'mail', mail: Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, deliveryId: i + 1, at: NOW * 1000 - 30_000 - i * 60_000,
    fromId: i === 4 ? LONG_SENDER : i === 7 ? MID_SENDER : i === 9 ? PAIR_A : i === 10 ? PAIR_B : i === 11 ? SHORT_PAIRED
      : 'coordinator',
    toId: id,
    runId: 3, kind: 'question', subject: `question ${i + 1} for the worker, a subject long enough to be cut in the card`,
    artifacts: i === 5 ? [LONG_PATH] : [],
    state: i === 1 ? 'queued' : 'delivered', attempts: i === 1 ? 7 : 0, lastError: i === 1 ? 'draft-present' : null,
    ...(i === 1 ? { parkedAt: NOW * 1000 - 120_000 } : {}),
    lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  })) },
];
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: NOW, fiveResetAt: NOW + 7_800, sevenResetAt: NOW + 259_800,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [row(ID, 'quiet-basin'), row(OTHER, 'still-cove'), row(TALL, 'long-ridge')] }],
  socketFrames: {
    [`/ws/session/${ID}`]: frames(ID), [`/ws/session/${OTHER}`]: frames(OTHER), [`/ws/session/${TALL}`]: tallFrames(TALL),
  },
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

const DOOR = '.chat-head [data-command="toggle-overview"]';

async function openSession(v: AppView, id = ID, fixture: AppFixture = FIXTURE) {
  const opened = await openApp(browser!, v, fixture);
  await opened.page.goto(`${server!.origin}/s/${id}`);
  await opened.page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  await opened.page.waitForSelector(v.width < 900 ? '.chat .overview-handle' : DOOR, { timeout: 20_000 });
  await opened.page.waitForTimeout(600); // the first paint, the frames and the scroll to the newest turn settle
  return opened;
}

interface Box { left: number; right: number; top: number; bottom: number; width: number }
interface Measure {
  paneWidth: number;
  placement: string | null;
  open: string | null;
  pane: Box; chat: Box; head: Box; composer: Box; card: Box | null;
  /** The panel's inset (wave H): the column's top margin, or the float's right offset; its radius and its edge's width. */
  inset: number; radius: number; edge: number;
  strips: number;
  sideScroll: number;
}
const measure = (page: Page): Promise<Measure> => page.evaluate(() => {
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
  };
  const pane = document.querySelector('.session-pane')!;
  const card = document.getElementById('overview');
  const cs = card === null ? null : getComputedStyle(card);
  const px = (v: string | undefined): number => (v === undefined ? 0 : Number.parseFloat(v) || 0);
  return {
    inset: cs === null ? 0 : px(cs.position === 'absolute' ? cs.right : cs.marginTop),
    radius: px(cs?.borderTopLeftRadius),
    edge: px(cs?.borderTopWidth),
    paneWidth: pane.clientWidth,
    placement: pane.getAttribute('data-overview'),
    open: card?.getAttribute('data-open') ?? null,
    pane: box(pane),
    chat: box(pane.querySelector(':scope > .chat')!),
    head: box(document.querySelector('.chat-head')!),
    composer: box(document.querySelector('.composer')!),
    card: card === null ? null : box(card),
    strips: document.querySelectorAll('.chat-strips .task-strip, .chat-strips .mail-strip, .chat-strips .helpers-strip').length,
    sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});
const near = (a: number, b: number, what: string): void => {
  expect(Math.abs(a - b), `${what}: ${a} vs ${b}`).toBeLessThanOrEqual(1);
};
const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots === undefined || shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = [PHOSPHOR, 'light'] as const;
const WIDTHS = [900, 1280, 1440, 1920] as const;

// Desktop polish wave 233: 30 eligible goals, plus a dropped one ahead of the finished and empty rows.
// A long unbroken tail makes a title that doesn't yield its width overflow even a desk card.
const LONG_GOAL = `A goal whose title must fit one line ${'long'.repeat(43)}`;
const GOAL_DOC = 'goals.md';
const GOAL_DOC_URL = `/docs/project-a/specs/${GOAL_DOC}`;
const GOAL_DOC_TEXT = '# Programme goals\n\n' + Array.from({ length: 20 }, (_, i) =>
  `Paragraph ${i + 1}. ${'An introduction to the programme. '.repeat(5)}\n\n`).join('')
  + '## Readable session chats\n<!-- id:readable -->\n\n' + 'A paragraph beneath the goal.\n\n'.repeat(60);
const GOAL_BLOB = 'b'.repeat(40);
const GOAL_PLAN = '/api/programmes/prog-a/plan';
const epic = (key: string, title: string, done: number, total: number, dropped = false): WorkEpicView => ({
  key, title, done, total, dropped, url: null, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [],
});
const GOAL_EPICS = [
  epic('readable', 'Readable session chats', 17, 22),
  epic('dropped', 'Dropped goal', 1, 2, true),
  epic('finished', 'Finished goal', 5, 5),
  epic('empty', 'Goal with no tickets', 0, 0),
  epic('long', LONG_GOAL, 1, 3),
  ...Array.from({ length: 26 }, (_, i) => epic(`later-${i}`, `Later goal ${i + 1}`, 0, 1)),
];
const GOAL_WORK: WorkMapView = {
  source: 'plan', end: null, verdicts: 'read', items: [], phases: [], notInPhase: [], epics: GOAL_EPICS, initiatives: [],
  counts: Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as WorkMapView['counts'], doneWhen: [], beforePlan: null, runs: null,
};
const GOAL_COORD = 'lane-a-project-a';
const GOAL_RUNS = [run(7, GOAL_COORD, ID, { program: 'prog-a', programTitle: 'Programme A', project: 'project-a', homeProject: 'project-a' })];
const GOAL_WAITING = waitingView({ goals: [{ program: 'prog-a', specPath: `docs/superpowers/specs/${GOAL_DOC}`,
  inShort: null, inShortAt: null, modifications: [] }] });
const GOAL_FIXTURE = {
  ...FIXTURE,
  api: {
    ...FIXTURE.api,
    '/api/runs': { runs: GOAL_RUNS, nextBefore: null },
    '/api/waiting': { ok: true, waiting: GOAL_WAITING },
    '/api/programmes/prog-a/goals': { ok: true, goals: GOAL_WAITING.goals[0] },
    [GOAL_PLAN]: { ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] }, work: GOAL_WORK },
  },
  fleetFrames: [
    { type: 'fleet', sessions: withRunBinding([row(ID, 'quiet-basin'), fleetSession({ id: GOAL_COORD, wrapper: 'lane-a',
      home: 'lane-a', project: 'project-a', name: 'the coordinator', role: 'coordinator' })], GOAL_RUNS) },
    { type: 'runs', runs: GOAL_RUNS }, { type: 'waiting', waiting: GOAL_WAITING },
  ],
} satisfies AppFixture;

const GOAL_SECTION = '.overview [data-section="programme"]';
async function openProgrammeCard(page: Page, width: number): Promise<void> {
  if (!(await page.locator(GOAL_SECTION).isVisible())) {
    await page.locator(width < 900 ? '.chat .overview-handle' : DOOR).click();
  }
  await page.locator(GOAL_SECTION).waitFor({ timeout: 15_000 });
}

async function routeGoalDoc(app: OpenedApp): Promise<void> {
  const size = Buffer.byteLength(GOAL_DOC_TEXT);
  const tree = treeResponse(treeOk({ entries: [entry('specs', GOAL_DOC, { committed: { kind: 'file', blob: GOAL_BLOB, size } })] }));
  await app.ctx.route((url) => url.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const show = {
      v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: GOAL_DOC,
      size, sha256: GOAL_BLOB.padEnd(64, '0'), encoding: 'utf8', text: GOAL_DOC_TEXT, commit: COMMIT_A, blob: GOAL_BLOB, onRef: 'contains',
    };
    await route.fulfill({ headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify(new URL(route.request().url()).pathname.endsWith('/tree') ? tree : { ok: true, contentClass: 'markdown', from: 'ccd', show }) });
  });
}

describe.each(SKINS)('Programme goals in %s', (skin) => {
  for (const width of [390, 1280]) {
    for (const theme of THEMES) {
      it(`${theme} at ${width}: four goal rows fit; the title yields to the bar and percentage`, async () => {
        const { ctx, page, errors } = await openSession({ skin, theme, width }, ID, GOAL_FIXTURE);
        try {
          await openProgrammeCard(page, width);
          const section = page.locator(GOAL_SECTION);
          const list = section.getByRole('list', { name: 'Goals of Programme A' });
          await list.waitFor({ timeout: 10_000 });
          await page.evaluate(async () => { await document.fonts.ready; });
          await section.scrollIntoViewIfNeeded();
          await shoot(page, `card-goals-${skin}-${theme}-${width}`);
          expect(await section.getByRole('button', { name: /^Goals:/ }).count()).toBe(0);
          expect(await list.getByRole('listitem').count()).toBe(4);
          const rows = await list.getByRole('link').evaluateAll((links) => links.map((link) => {
            const title = link.querySelector<HTMLElement>('.insp-goal-title')!;
            const bar = link.querySelector('.insp-goal-bar')!.getBoundingClientRect();
            const fill = link.querySelector('.insp-goal-fill')!.getBoundingClientRect();
            const pct = link.querySelector('.insp-goal-pct')!.getBoundingClientRect();
            const { width, height, right } = link.getBoundingClientRect();
            return {
              key: link.getAttribute('data-goal'), width, height, barWidth: bar.width, pctWidth: pct.width,
              titleCut: title.scrollWidth > title.clientWidth && getComputedStyle(title).textOverflow === 'ellipsis',
              onRow: title.getBoundingClientRect().right <= bar.left && bar.right <= pct.left && pct.right <= right + 1,
              fill: fill.width,
            };
          }));
          expect(rows.map((r) => r.key)).toEqual(['readable', 'finished', 'empty', 'long']);
          expect(rows.every((r) => r.onRow)).toBe(true);
          expect(rows.at(-1)?.titleCut).toBe(true);
          expect(rows[0]!.barWidth).toBeGreaterThan(0);
          expect(rows.every((r) => r.barWidth === rows[0]!.barWidth && r.pctWidth === rows[0]!.pctWidth)).toBe(true);
          expect(rows[2]!.fill).toBe(0);
          expect(rows[1]!.fill).toBeGreaterThan(rows[0]!.fill);
          expect(rows[1]!.barWidth - rows[1]!.fill).toBeLessThanOrEqual(2);
          if (width === 390) {
            expect(rows.every((r) => Math.min(r.width, r.height) >= 44)).toBe(true);
            expect(await section.evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(380);
          } else {
            const first = list.getByRole('link').nth(0);
            const second = list.getByRole('link').nth(1);
            const ground = (link: typeof first) => link.evaluate((el) => getComputedStyle(el).backgroundColor);
            const rest = await ground(first);
            await first.hover();
            const hover = await ground(first);
            expect(hover).not.toBe(rest);
            expect(await ground(first.locator('.insp-goal-pct'))).toBe(hover);
            expect(await first.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(0);
            await page.mouse.move(0, 0);
            expect(await ground(first)).toBe(rest);
            await first.focus();
            await page.keyboard.press('Tab');
            expect(await second.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
            expect(await ground(second)).toBe(hover);
            expect(await ground(second.locator('.insp-goal-pct'))).toBe(hover);
          }
          expect(await section.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
          expect(await section.getByRole('link', { name: `${LONG_GOAL}, 33%, 1 of 3 tickets done` }).count()).toBe(1);
          const all = section.getByRole('link', { name: 'See all 30 goals on the Work map' });
          await all.click();
          await page.waitForURL('**/programmes/prog-a');
          expect(await page.getByRole('tab', { name: 'Work map' }).getAttribute('aria-selected')).toBe('true');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

it('Programme goals without a pinned spec do not highlight on hover', async () => {
  const waiting = { ...GOAL_WAITING, goals: [] };
  const fixture = {
    ...GOAL_FIXTURE,
    api: { ...GOAL_FIXTURE.api, '/api/waiting': { ok: true, waiting } },
    fleetFrames: [...GOAL_FIXTURE.fleetFrames.filter((frame) => frame.type !== 'waiting'), { type: 'waiting', waiting }],
  } satisfies AppFixture;
  const { ctx, page, errors } = await openSession({ skin: REFINED, theme: 'light', width: 1280 }, ID, fixture);
  try {
    await openProgrammeCard(page, 1280);
    const row = page.locator(`${GOAL_SECTION} span[data-goal="readable"]`);
    const rest = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
    await row.hover();
    expect(await row.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rest);
    expect(await row.evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
}, 60_000);

for (const [width, key, anchored] of [[1280, 'readable', true], [390, 'finished', false]] as const) {
  it(`Programme goals at ${width}: the spec opens ${anchored ? 'marked at its goal' : 'quietly at the top without an anchor'}`, async () => {
    const app = await openSession({ skin: REFINED, theme: 'light', width }, ID, GOAL_FIXTURE);
    try {
      await routeGoalDoc(app);
      await openProgrammeCard(app.page, width);
      const link = app.page.locator(`${GOAL_SECTION} a[data-goal="${key}"]`);
      expect(await link.getAttribute('href', { timeout: 10_000 })).toBe(`${GOAL_DOC_URL}#${key}`);
      const sessionUrl = app.page.url();
      await link.click();
      const doc = app.page.frameLocator('.docs-drawer .docs-reader iframe');
      await doc.getByRole('heading', { name: 'Programme goals', exact: true }).waitFor({ timeout: 30_000 });
      if (anchored) {
        const goal = doc.getByRole('heading', { name: 'Readable session chats', exact: true });
        await expect.poll(() => goal.evaluate((el) => ({
          marked: el.matches('.flash, [data-arrival-mark]'), top: el.getBoundingClientRect().top,
        })).then(({ marked, top }) => marked && top >= 0 && top < 120), { timeout: 10_000 }).toBe(true);
      } else {
        expect(await doc.locator('body').evaluate((body) => body.ownerDocument.scrollingElement?.scrollTop)).toBe(0);
        expect(await doc.locator('.flash, [data-arrival-mark]').count()).toBe(0);
      }
      expect(app.page.url()).toBe(sessionUrl);
      expect(app.errors).toEqual([]);
    } finally {
      await app.ctx.close();
    }
  }, 90_000);
}

describe.each(SKINS)('the card placed at a desk in %s', (skin) => {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      it(`${theme} at ${width}: placed as the decider says for the pane it measures`, async () => {
        const { ctx, page, errors } = await openSession({ skin, theme, width });
        try {
          await shoot(page, `overview-${skin}-${theme}-${width}`);
          const m = await measure(page);
          expect(m.placement, `the pane is ${m.paneWidth} wide`).toBe(overviewPlacement(true, m.paneWidth));
          expect(m.strips, 'the chat draws no strip at a desk').toBe(0);
          expect(m.sideScroll, 'no sideways page scroll').toBe(0);
          if (m.placement === 'column') {
            expect(m.open, 'the column is open on arrival').toBe('true');
            // Wave H (spec §2.7): a panel inset by the spacing scale inside the column's 320 px track, so the chat's box is
            // where it was and the card stands the inset in from every edge of the track.
            expect(m.inset, 'the panel is inset').toBeGreaterThan(0);
            near(m.chat.right, m.pane.right - OVERVIEW_FLOAT_WIDTH, "the chat ends where the card's 320 px track starts");
            near(m.card!.width, OVERVIEW_FLOAT_WIDTH - 2 * m.inset, 'the card, inset on both sides');
            near(m.card!.right, m.pane.right - m.inset, "the card's right edge, the inset in from the pane's");
            near(m.card!.left, m.chat.right + m.inset, "the card's left edge, the inset in from the chat's");
            near(m.card!.top, m.pane.top + m.inset, 'full height: from the top, beside the header, less the inset');
            near(m.card!.bottom, m.pane.bottom - m.inset, '…to the foot, less the inset');
            expect(m.radius, 'the panel is rounded').toBeGreaterThan(0);
            expect(m.edge, 'the panel has an edge').toBe(1);
          } else {
            expect(m.placement).toBe('float');
            expect(m.card, 'the float is closed on arrival').toBeNull();
            await page.locator(DOOR).click();
            await page.waitForSelector('#overview[data-open="true"]');
            await page.waitForTimeout(200);
            await shoot(page, `overview-${skin}-${theme}-${width}-open`);
            const o = await measure(page);
            near(o.card!.width, OVERVIEW_FLOAT_WIDTH, 'the float');
            expect(o.inset, 'the float is inset').toBeGreaterThan(0);
            near(o.card!.right, o.pane.right - o.inset, "the inset in from the pane's right edge");
            expect(o.card!.top, 'under the header, the inset below it').toBeGreaterThanOrEqual(o.head.bottom + o.inset - 1);
            expect(o.radius, 'the float is rounded').toBeGreaterThan(0);
            expect(o.edge, 'the float has an edge').toBe(1);
            expect(o.card!.bottom, 'never over the composer').toBeLessThanOrEqual(o.composer.top + 1);
            near(o.chat.width, m.chat.width, 'the chat does not reflow');
            expect(o.sideScroll, 'no sideways page scroll, open').toBe(0);
            // Escape from the page closes it and focus returns to the Overview button.
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.getElementById('overview') === null);
            expect(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), DOOR), 'focus on the Overview button')
              .toBe(true);
          }
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

describe('the column across visits, the pane and the reader (from the rail file, in the card\'s terms)', () => {
  for (const skin of SKINS) {
    it(`${skin}: folded for one visit, the next session opens the column again`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1920 });
      try {
        expect((await measure(page)).open).toBe('true');
        // The button, not `i`: at a desk the composer takes focus when a session opens, and keeps the key as text.
        await page.locator(DOOR).click();
        await page.waitForSelector('#overview[data-open="false"]');
        // An in-app move to the other session, as the router's own navigation makes one: no reload.
        await page.evaluate((id) => { history.pushState(null, '', `/s/${id}`); dispatchEvent(new PopStateEvent('popstate')); }, OTHER);
        await page.waitForFunction((text) => document.querySelector('.chat-head')?.textContent?.includes(text) === true, 'still-cove');
        await page.waitForSelector('#overview[data-open="true"]', { timeout: 20_000 });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  it("the left panel's track widened re-places the card live, with no reload", async () => {
    const { ctx, page, errors } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1440 });
    try {
      const before = await measure(page);
      expect(before.placement, `a 1440 window's pane (${before.paneWidth}) is a column's`).toBe('column');
      await page.addStyleTag({ content: '.app-shell.ref-frame { grid-template-columns: 600px minmax(0, 1fr) !important; }' });
      await page.waitForFunction(() => document.querySelector('.session-pane')?.getAttribute('data-overview') === 'float');
      const after = await measure(page);
      expect(after.placement).toBe(overviewPlacement(true, after.paneWidth));
      expect(after.paneWidth).toBeLessThan(before.paneWidth);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('folding the column at the newest turn keeps the reader at the newest turn', async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1920 });
    try {
      const reading = (): Promise<{ fromEnd: number; lastVisible: boolean; overflow: number; width: number }> => page.evaluate((text) => {
        const sc = document.querySelector<HTMLElement>('.chat-scroller')!;
        const r = sc.getBoundingClientRect();
        const last = [...document.querySelectorAll<HTMLElement>('.chat-item')].reverse().find((el) => (el.textContent ?? '').includes(text));
        const b = last?.getBoundingClientRect();
        return {
          fromEnd: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight),
          overflow: sc.scrollHeight - sc.clientHeight,
          width: r.width,
          lastVisible: b !== undefined && b.bottom <= r.bottom + 1 && b.top >= r.top - 1,
        };
      }, LAST_TEXT);
      const before = await reading();
      expect(before.overflow, 'the transcript overflows the scroller').toBeGreaterThan(200);
      expect(before.fromEnd, 'at the newest turn to begin with').toBeLessThanOrEqual(4);
      await page.locator(DOOR).click();
      await page.waitForSelector('#overview[data-open="false"]');
      await page.waitForTimeout(500);
      const folded = await reading();
      expect(folded.width, 'the chat widened').toBeGreaterThan(before.width);
      expect(folded.fromEnd, 'still at the newest turn').toBeLessThanOrEqual(4);
      expect(folded.lastVisible).toBe(true);
      // Shown again (fix round 1, review 4487 F7, carried from the retired rail file): the chat narrows back and the reader
      // is still at the newest turn.
      await page.locator(DOOR).click();
      await page.waitForSelector('#overview[data-open="true"]');
      await page.waitForTimeout(500);
      const shown = await reading();
      expect(shown.width, 'the chat narrowed again').toBeLessThan(folded.width);
      expect(shown.fromEnd, 'and shown again, still at the newest turn').toBeLessThanOrEqual(4);
      expect(shown.lastVisible, 'the newest turn is on screen, shown again').toBe(true);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Fix round 1, review 4487 F6: the fixture card above is shorter than the room over the composer, so it could not see the
  // float's height cap go. This card is taller than that room, so the cap is what keeps the composer clear.
  for (const skin of SKINS) {
    it(`${skin}: a float taller than the room above the composer stops above it and scrolls itself`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1280 }, TALL);
      try {
        expect((await measure(page)).placement).toBe('float');
        await page.locator(DOOR).click();
        await page.waitForSelector('#overview[data-open="true"]');
        // Every fold opened once, each by its own door while it is closed: the Tasks section's "See all" (`.insp-more`,
        // which keeps its class when open, so only a closed one is clicked) and every section folded by default, by its
        // heading's button (wave H: Mail among them; the card's Mail has no strip head of its own).
        const closedFold = '#overview [aria-expanded="false"]:is(.insp-more, .insp-fold)';
        for (let i = 0; i < 8; i += 1) {
          const fold = page.locator(closedFold);
          const was = await fold.count();
          if (was === 0) break;
          await fold.first().click();
          await page.waitForFunction((n) => document.querySelectorAll(n.sel).length < n.was, { sel: closedFold, was });
        }
        await page.waitForTimeout(200);
        // Said truly (wave C, C0; review 4502 F-A): every fold is open, so every task and every mail row is drawn.
        const drawn = await page.evaluate(() => ({
          closed: document.querySelectorAll('#overview [aria-expanded="false"]:is(.insp-more, .insp-fold)').length,
          tasks: document.querySelectorAll('#overview .insp-tasks > li').length,
          mail: document.querySelectorAll('#overview .mail-strip-row').length,
        }));
        expect(drawn, 'every fold opened once: thirty tasks and twelve mail rows drawn').toEqual({ closed: 0, tasks: 30, mail: 12 });
        // Wave 223 (review 4699 T3): the float carries the long sender and the long path too, so it reads its own sideways
        // scroll rather than leaning on the column case's.
        expect(await page.evaluate(() => { const c = document.getElementById('overview')!; return c.scrollWidth - c.clientWidth; }),
          'the float does not scroll sideways').toBe(0);
        // Wave 224 (review 4729 N5): the float's rows are one line too, measured rather than read off the column's case.
        expect(await page.evaluate(rowLines, ROW_SENDERS),
          'each float row\'s icon, sender, kind and subject share a line, a 39- and a 90-character sender too')
          .toEqual(ROW_LINES);
        // Wave 225 (review 4746 F5): two senders sharing a long prefix keep their ends whole, so they read differently.
        expect(await page.evaluate(senderEnds, [PAIR_A, PAIR_B]), 'the pair\'s heads cut, their ends whole and different')
          .toEqual(['…-coordinator', '…-reviewer']);
        // Wave 226 (review 4768 F1): each sender drawn as a head and an end reads as the whole id, rendered and selected,
        // and a short one's head is not cut beside its end.
        expect(await page.evaluate(senderText, SPLIT_SENDERS), 'each split sender\'s rendered text and selection are the whole id')
          .toEqual(SPLIT_TEXT);
        expect(await page.evaluate(senderEnds, [SHORT_PAIRED]), 'a short sender\'s head uncut, its end whole').toEqual(['-reviewer']);
        const o = await measure(page);
        const content = await page.evaluate(() => document.getElementById('overview')!.scrollHeight);
        expect(content, 'not vacuous: the card is taller than the room above the composer')
          .toBeGreaterThan(o.composer.top - o.head.bottom);
        expect(o.card!.top, 'under the header').toBeGreaterThanOrEqual(o.head.bottom - 1);
        expect(o.card!.bottom, 'never over the composer').toBeLessThanOrEqual(o.composer.top + 1);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

// Wave H (tasks H2 to H4, spec §2.7), what jsdom cannot hold, in both skins at 1440 (the column) and 1100 (the float; fix
// round 1, review 4681 F2: the sheet at 390 is `overview-phone.browser.test.ts`'s): the fold by a real click and real keys,
// kept across a reload and on the next session; the chat's width unmoved by a section's fold; the chevron by the pointer the
// page has (a touch screen through the harness's own touch context); a window of rows, then See all; a hairline above every
// section but the first; and (the review's split vote) a long column card whose hidden descriptions add no scroll height
// round it.
describe('the sections fold from their headings (wave H)', () => {
  const heading = (name: RegExp) => `#overview .insp-fold:has(.insp-fold-name:text-is("${name.source}"))`;
  const chevron = (page: Page) => page.evaluate(() => getComputedStyle(
    [...document.querySelectorAll('#overview .insp-fold')]
      .find((x) => x.querySelector('.insp-fold-name')?.textContent === 'Mail')!.querySelector('.insp-fold-chevron')!,
  ).visibility);
  const state = (page: Page, name: string) => page.evaluate((n) => {
    const b = [...document.querySelectorAll<HTMLButtonElement>('#overview .insp-fold')]
      .find((x) => x.querySelector('.insp-fold-name')?.textContent === n)!;
    const body = document.getElementById(b.getAttribute('aria-controls')!)!;
    return { expanded: b.getAttribute('aria-expanded'), bodyHeight: body.getBoundingClientRect().height, hidden: body.hidden };
  }, name);
  const chatWidth = (page: Page) => page.evaluate(() => document.querySelector('.session-pane > .chat')!.getBoundingClientRect().width);
  /** Where the card stands at each width this block runs at. */
  const PLACED = { 1440: 'column', 1100: 'float' } as const;
  const FOLD_WIDTHS = [1440, 1100] as const;
  /** The card open with its sections drawn: the column is on arrival, the float (closed on arrival) opens by its door. */
  const openCard = async (page: Page): Promise<void> => {
    if (await page.locator('#overview .insp-fold').count() > 0) return;
    await page.locator(DOOR).click();
    await page.waitForSelector('#overview[data-open="true"] .insp-fold', { timeout: 20_000 });
  };

  for (const skin of SKINS) for (const at of FOLD_WIDTHS) {
    it(`${skin} at ${at}: Mail opens and folds by click, Enter and Space; folded, its heading line only; the chat does not move`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: at });
      try {
        expect((await measure(page)).placement).toBe(PLACED[at]);
        await openCard(page);
        const width = await chatWidth(page);
        expect(await state(page, 'Mail'), 'folded by default').toEqual({ expanded: 'false', bodyHeight: 0, hidden: true });
        await page.locator(heading(/Mail/)).click();
        const open = await state(page, 'Mail');
        expect(open.expanded).toBe('true');
        expect(open.bodyHeight, 'opened, its rows are drawn').toBeGreaterThan(0);
        near(await chatWidth(page), width, 'the chat, Mail opened');
        await page.keyboard.press('Enter');
        expect((await state(page, 'Mail')).expanded, 'Enter folds it').toBe('false');
        await page.keyboard.press('Space');
        expect((await state(page, 'Mail')).expanded, 'Space opens it').toBe('true');
        await page.keyboard.press('Space');
        expect(await state(page, 'Mail')).toEqual({ expanded: 'false', bodyHeight: 0, hidden: true });
        near(await chatWidth(page), width, 'the chat, Mail folded again');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`${skin} at ${at}: a fold is kept across a reload and on the next session opened`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: at });
      try {
        await openCard(page);
        await page.locator(heading(/Mail/)).click();
        await page.locator(heading(/Tasks/)).click();
        expect((await state(page, 'Mail')).expanded).toBe('true');
        expect((await state(page, 'Tasks')).expanded).toBe('false');
        await page.reload();
        await page.waitForSelector(DOOR, { timeout: 20_000 });
        await openCard(page);
        expect((await state(page, 'Mail')).expanded, 'Mail, after a reload').toBe('true');
        expect((await state(page, 'Tasks')).expanded, 'Tasks, after a reload').toBe('false');
        await page.evaluate((id) => { history.pushState(null, '', `/s/${id}`); dispatchEvent(new PopStateEvent('popstate')); }, OTHER);
        await page.waitForFunction((text) => document.querySelector('.chat-head')?.textContent?.includes(text) === true, 'still-cove');
        await page.waitForSelector(DOOR, { timeout: 20_000 });
        await openCard(page);
        expect((await state(page, 'Mail')).expanded, 'Mail, on the next session').toBe('true');
        expect((await state(page, 'Tasks')).expanded, 'Tasks, on the next session').toBe('false');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`${skin} at ${at}: with a mouse the chevron shows under the pointer and on keyboard focus, and is hidden at rest`, async () => {
      const { ctx, page } = await openSession({ skin, theme: PHOSPHOR, width: at });
      try {
        await openCard(page);
        await page.mouse.move(0, 0);
        expect(await chevron(page), 'at rest').toBe('hidden');
        await page.locator(heading(/Mail/)).hover();
        expect(await chevron(page), 'under the pointer').toBe('visible');
        await page.mouse.move(0, 0);
        expect(await chevron(page), 'the pointer gone').toBe('hidden');
        // Keyboard focus: Tab from the heading before Mail's (Tasks) lands on Mail's, which then matches :focus-visible.
        await page.locator(heading(/Tasks/)).focus();
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => document.activeElement?.querySelector('.insp-fold-name')?.textContent === 'Mail');
        expect(await chevron(page), 'on keyboard focus').toBe('visible');
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`${skin} at ${at}: on a touch screen (no hover, a coarse pointer) the chevron always shows`, async () => {
      const { ctx, page } = await openSession({ skin, theme: PHOSPHOR, width: at, touch: true });
      try {
        expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches), 'the page has a touch screen').toBe(true);
        await openCard(page);
        expect(await chevron(page), 'at rest, on a touch screen').toBe('visible');
      } finally {
        await ctx.close();
      }
    }, 60_000);

    // Desktop polish wave 231 (spec §2.8): the Tasks list follows the work. Task 1 of 30 runs, so its window is tasks 1 to 6
    // and one "…" row for the 24 after them; See all draws every task, and Show fewer the window again.
    it(`${skin} at ${at}: Tasks shows its window round the running task, then See all draws every one and Show fewer the window again`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: at }, TALL);
      try {
        await openCard(page);
        const tasks = () => page.evaluate(() => [...document.querySelectorAll('#overview .insp-tasks > li')]
          .map((li) => (li.classList.contains('insp-task-gap') ? li.getAttribute('title') : 'task')));
        const window = ['task', 'task', 'task', 'task', 'task', 'task', '24 more tasks'];
        expect(await tasks()).toEqual(window);
        await page.locator('#overview .insp-more', { hasText: 'See all' }).click();
        expect(await tasks()).toEqual(Array.from({ length: 30 }, () => 'task'));
        await page.locator('#overview .insp-more', { hasText: 'Show fewer' }).click();
        expect(await tasks()).toEqual(window);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  // Review 4681's split vote, settled by measure: a Tasks row's description is visually hidden (`sr-only`, absolutely
  // positioned), so without a containing block of the card's own its box could stand at its static place below a long
  // column card and add scroll height to the pane round it. The column card is a containing block, so it cannot.
  for (const skin of SKINS) {
    it(`${skin} at 1440: a long column card, every fold open, adds no scroll height round it, and its mail stays inside it`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1440 }, TALL);
      try {
        expect((await measure(page)).placement).toBe('column');
        const closedFold = '#overview [aria-expanded="false"]:is(.insp-more, .insp-fold)';
        for (let i = 0; i < 8; i += 1) {
          const fold = page.locator(closedFold);
          const was = await fold.count();
          if (was === 0) break;
          await fold.first().click();
          await page.waitForFunction((n) => document.querySelectorAll(n.sel).length < n.was, { sel: closedFold, was });
        }
        await page.waitForTimeout(200);
        const m = await page.evaluate(({ sender }) => {
          const card = document.getElementById('overview')!;
          const grown: string[] = [];
          for (let el: Element | null = card.parentElement; el !== null; el = el.parentElement) {
            if (el.scrollHeight > el.clientHeight + 1) grown.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${el.scrollHeight}/${el.clientHeight}`);
          }
          // The open mail list has no scroller of its own (review 4681 A5), so nothing may push it wider than the card.
          const right = card.getBoundingClientRect().right - card.clientLeft;
          // Null while Mail is folded (no strip drawn): the measure answers, and `closed` says why.
          const strip = card.querySelector('.mail-strip');
          const from = [...card.querySelectorAll<HTMLElement>('.mail-strip-from')].find((e) => e.textContent === sender);
          return {
            closed: card.querySelectorAll('[aria-expanded="false"]:is(.insp-more, .insp-fold)').length,
            hidden: card.querySelectorAll('.insp-tasks .sr-only').length,
            content: card.scrollHeight, room: card.clientHeight, grown,
            mail: card.querySelectorAll('.mail-strip-row').length,
            wide: [...card.querySelectorAll('.mail-strip, .mail-strip-row, .mail-strip-from, .mail-strip-artifacts')]
              .filter((e) => e.getBoundingClientRect().right > right + 1).length,
            sideways: card.scrollWidth - card.clientWidth,
            // Review 4694 F8: no element of the open mail list scrolls itself (an overflow that scrolls, and more to show
            // than it stands), and the strip stands as tall as its rows.
            scrollers: strip === null ? ['no mail strip drawn'] : [strip, ...strip.querySelectorAll('*')].filter((e) => {
              const s = getComputedStyle(e);
              return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
            }).map((e) => e.className),
            stripTall: strip === null ? 0 : strip.getBoundingClientRect().height,
            // Wave 223 (review 4699 T5): the strip stands round all its rows, top to bottom, so an inner cap that cut them
            // (a max-height with overflow hidden, which scrolls nothing) is caught too, not only a scroller.
            stripHolds: (() => {
              const rows = strip === null ? [] : [...strip.querySelectorAll('.mail-strip-row')];
              if (strip === null || rows.length === 0) return null;
              const s = strip.getBoundingClientRect();
              return s.top <= rows[0]!.getBoundingClientRect().top + 1 && s.bottom >= rows.at(-1)!.getBoundingClientRect().bottom - 1;
            })(),
            // Wave 224 (review 4729 N4): nor does anything between the strip and the card clip it. A box's bounds ignore a
            // clip, so `stripHolds` cannot see one above the strip. Wave 225 (review 4746 F3): the walk goes from the strip
            // up to the card (the card excluded, which scrolls as a whole) and measures a clip itself, whatever made it (a
            // max-height, a fixed height, a section element's own cap): an overflow other than visible with more to show
            // than the box stands.
            clipped: (() => {
              if (strip === null || !card.contains(strip)) return ['no mail strip in the card'];
              const out: string[] = [];
              for (let el: Element | null = strip; el !== null && el !== card; el = el.parentElement) {
                const s = getComputedStyle(el);
                if ((s.overflowX !== 'visible' || s.overflowY !== 'visible') && el.scrollHeight > el.clientHeight + 1) {
                  out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${el.scrollHeight}/${el.clientHeight} ${s.overflowY}`);
                }
              }
              return out;
            })(),
            // Cut from the middle since wave 225: its head takes the ellipsis, so any part of it may be the one cut.
            senderCut: from === undefined ? null : [from, ...from.querySelectorAll<HTMLElement>('*')].some((e) => e.scrollWidth > e.clientWidth),
            paths: card.querySelectorAll('.mail-strip-artifacts li').length,
          };
        }, { sender: LONG_SENDER });
        const lines = await page.evaluate(rowLines, ROW_SENDERS);
        const ends = await page.evaluate(senderEnds, [PAIR_A, PAIR_B, SHORT_PAIRED]);
        const text = await page.evaluate(senderText, SPLIT_SENDERS);
        expect(m.closed, 'every fold opened: nothing is left folded').toBe(0);
        expect(m.hidden, 'not vacuous: hidden descriptions in the card').toBeGreaterThan(4);
        expect(m.content, 'not vacuous: the card is longer than its room').toBeGreaterThan(m.room);
        expect(m.grown, 'no ancestor of the card scrolls taller than it stands').toEqual([]);
        expect(m.mail, 'not vacuous: every mail row drawn').toBe(12);
        expect(m.senderCut, 'not vacuous: the 90-character sender is drawn, and cut').toBe(true);
        expect(m.paths, 'not vacuous: the long artifact path is drawn').toBe(1);
        expect(m.stripTall, 'not vacuous: the open mail list is taller than the chat strip\'s cap (320 px)').toBeGreaterThan(320);
        expect(m.scrollers, 'the open mail list has no inner scroller').toEqual([]);
        expect(m.stripHolds, 'the open mail list stands round every row, no inner cap').toBe(true);
        expect(m.clipped, 'nothing from the strip up to the card clips it').toEqual([]);
        expect(lines, 'each row\'s icon, sender, kind and subject share a line, a 39- and a 90-character sender too')
          .toEqual(ROW_LINES);
        expect(ends, 'the pair\'s heads cut, their ends whole and different (wave 225, review 4746 F5); a short sender\'s head uncut')
          .toEqual(['…-coordinator', '…-reviewer', '-reviewer']);
        expect(text, 'each split sender\'s rendered text and selection are the whole id (wave 226, review 4768 F1)')
          .toEqual(SPLIT_TEXT);
        expect(m.wide, 'no mail row, sender, path list, nor the strip, runs past the card').toBe(0);
        expect(m.sideways, 'the card does not scroll sideways').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  // Review 4694 F8 (and F7's not-measured item): the folded Mail heading's mark as drawn. A parked delivery in the long
  // card: Mail starts folded, and its heading draws the parked mark beside the count, inside the heading's box, on top
  // (nothing covers it), with an ink that is not its ground.
  for (const skin of SKINS) {
    it(`${skin} at 1440: Mail folded, its heading draws the parked mark beside the count, and it is visible`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width: 1440 }, TALL);
      try {
        expect((await measure(page)).placement).toBe('column');
        const mail = page.locator(heading(/Mail/));
        await mail.waitFor({ timeout: 20_000 });
        await mail.scrollIntoViewIfNeeded();
        const r = await page.evaluate(() => {
          const b = [...document.querySelectorAll('#overview .insp-fold')]
            .find((x) => x.querySelector('.insp-fold-name')?.textContent === 'Mail')!;
          const mark = b.querySelector<HTMLElement>('.insp-fold-marks .mail-strip-parked-mark');
          if (mark === null) return null;
          const s = getComputedStyle(mark);
          const box = mark.getBoundingClientRect();
          const head = b.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          // Wave 223 (review 4699 T4): the mark's own opacity is not enough, since a container at opacity 0 leaves it at 1
          // and still hit by `elementFromPoint`: every box from the mark up to the root multiplies in. And its ink is
          // set against the ground round it, the nearest box ABOVE the mark with a background (wave 224, review 4729 N3:
          // the mark's own background, its `--bg-surface` chip, is what `inked` already reads), and is not see-through.
          let opacity = 1;
          for (let el: Element | null = mark; el !== null; el = el.parentElement) {
            opacity *= Number(getComputedStyle(el).opacity);
          }
          let ground = 'rgba(0, 0, 0, 0)';
          for (let el: Element | null = mark.parentElement; el !== null; el = el.parentElement) {
            const bg = getComputedStyle(el).backgroundColor;
            if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { ground = bg; break; }
          }
          // Wave 225 (review 4746 F7): the mark is drawn on its own chip, so its ink is read against the chip, and the chip
          // against the ground round it. A colour's alpha (wave 226, review 4768 F4): the fourth value of `rgba(…)`, or the
          // value after a `/` (`color(… / a)`), else 1, so an opaque `rgb(r, g, b)` reads 1 and never its blue channel.
          const alpha = (c: string): number => {
            const m = /^rgba\((?:[^,()]*,){3}\s*([\d.]+)\s*\)$/.exec(c) ?? /\/\s*([\d.]+)\s*\)$/.exec(c);
            return m === null ? 1 : Number(m[1]);
          };
          const chip = s.backgroundColor;
          return {
            expanded: b.getAttribute('aria-expanded'), text: mark.textContent, drawn: box.width > 4 && box.height > 4,
            shown: s.display !== 'none' && s.visibility === 'visible' && Number(s.opacity) > 0.5,
            seen: opacity > 0.5,
            inside: box.left >= head.left - 1 && box.right <= head.right + 1 && box.top >= head.top - 1 && box.bottom <= head.bottom + 1,
            onTop: hit !== null && (hit === mark || mark.contains(hit)),
            inked: s.color !== s.backgroundColor,
            inkOnChip: alpha(chip) > 0.5 && alpha(s.color) > 0.5 && s.color !== chip,
            chipOnGround: alpha(ground) > 0.5 && chip !== ground,
            colours: `${s.color} on ${chip} on ${ground}`,
          };
        });
        expect(r, 'the folded heading draws a parked mark').not.toBeNull();
        expect(r!.expanded, 'Mail is folded').toBe('false');
        expect(r!.text).toBe('parked');
        expect(await page.locator('#overview').getByRole('button', { name: 'Mail 12 parked', exact: true }).count(), 'beside the count, in the name').toBe(1);
        expect(r, 'drawn, shown, inside the heading, on top, inked').toMatchObject({ drawn: true, shown: true, inside: true, onTop: true, inked: true });
        expect(r, `seen through every container, its ink on its chip, its chip on the ground (${r!.colours})`)
          .toMatchObject({ seen: true, inkOnChip: true, chipOnGround: true });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  for (const skin of SKINS) {
    it(`${skin}: a hairline above every section but the first`, async () => {
      const { ctx, page } = await openSession({ skin, theme: 'light', width: 1920 });
      try {
        const lines = await page.evaluate(() => [...document.querySelectorAll('#overview .insp-section')]
          .map((s) => Number.parseFloat(getComputedStyle(s).borderTopWidth) || 0));
        expect(lines.length, 'not vacuous: several sections').toBeGreaterThan(3);
        expect(lines).toEqual([0, ...lines.slice(1).map(() => 1)]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

describe('the Overview button', () => {
  it("at 1600 its word sits beside its glyph, open and folded", async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1600 });
    try {
      for (const fold of [false, true]) {
        if (fold) {
          await page.locator(DOOR).click();
          await page.waitForSelector('#overview[data-open="false"]');
        }
        const parts = await page.evaluate((sel) => {
          const door = document.querySelector(sel)!;
          const b = (el: Element | null) => (el === null ? null : el.getBoundingClientRect().toJSON() as DOMRect);
          return { glyph: b(door.querySelector('svg')), word: b(door.querySelector('.keycap-word')) };
        }, DOOR);
        expect(parts.word!.width, `the word is drawn, folded=${fold}`).toBeGreaterThan(0);
        expect(parts.word!.left, `the word starts after the glyph, folded=${fold}`).toBeGreaterThanOrEqual(parts.glyph!.right - 0.5);
        expect(parts.word!.top, `the word is on the glyph's line, folded=${fold}`).toBeLessThan(parts.glyph!.bottom);
      }
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('under touch emulation at 1600 it, and the folded rail\'s door, are at least 44 px', async () => {
    const { ctx, page } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 1600, touch: true });
    try {
      for (const fold of [false, true]) {
        if (fold) {
          await page.locator(DOOR).tap();
          await page.waitForSelector('#overview[data-open="false"]');
        }
        const doors = fold ? [DOOR, '#overview .overview-unfold'] : [DOOR];
        for (const sel of doors) {
          const b = await page.locator(sel).boundingBox();
          // A laid-out box can read a hair under its CSS size on a loaded runner, so half a pixel is allowed.
          expect(b!.width, `${sel} width, folded=${fold}`).toBeGreaterThanOrEqual(44 - 0.5);
          expect(b!.height, `${sel} height, folded=${fold}`).toBeGreaterThanOrEqual(44 - 0.5);
        }
      }
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Wave 231 review fix round, F3: the card is about to be the only home of the model and effort doors (wave 232 removes the
// header's menu), so a dead session's card draws both, as the Routing section drew its line for any row: each a door in the
// Session section, drawn, reached by a click at its centre, opening its chooser. With `CCRC_SHOTS` it saves the card
// (`dead-card-<skin>-<theme>.png`). RED FIRST: the meta gate drew neither for a dead session.
const DEAD = 'lane-a-project-a-cold-harbor';
const DEAD_FIXTURE: AppFixture = {
  ...FIXTURE,
  fleetFrames: [{ type: 'fleet', sessions: [row(ID, 'quiet-basin'), { ...row(DEAD, 'cold-harbor'), status: 'dead', bucket: 'dead' }] }],
  socketFrames: { ...FIXTURE.socketFrames, [`/ws/session/${DEAD}`]: frames(DEAD) },
};

describe.each(SKINS)('a dead session\'s card in %s (wave 231 fix round, F3)', (skin) => {
  for (const theme of THEMES) {
    it(`${theme} at 1440: the Session section draws the model and effort doors, each reached and opening its chooser`, async () => {
      const { ctx, page, errors } = await openSession({ skin, theme, width: 1440 }, DEAD, DEAD_FIXTURE);
      try {
        await page.waitForSelector('#overview[data-open="true"] [data-section="session"]', { timeout: 20_000 });
        await shoot(page, `dead-card-${skin}-${theme}`);
        for (const [name, chooser] of [['Model: model-x, change', 'session-model'], ['Effort: high, change', 'session-effort']] as const) {
          const door = page.locator('#overview [data-section="session"]').getByRole('button', { name });
          expect(await door.count(), `${name}: drawn in the card's Session section`).toBe(1);
          expect(await door.getAttribute('data-command')).toBe(chooser);
          const reached = await door.evaluate((b) => {
            b.scrollIntoView({ block: 'center' });
            const r = b.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return r.width > 0 && r.height > 0 && hit !== null && b.contains(hit);
          });
          expect(reached, `${name}: a click at its centre reaches it`).toBe(true);
          await door.click();
          // Its chooser opens: a dialog, closed again by Escape.
          await page.waitForSelector('[role="dialog"][data-state="open"]', { timeout: 10_000 });
          await page.keyboard.press('Escape');
          // The chooser animates out before it leaves: the next door is measured once no dialog is left on the page.
          await page.waitForFunction(() => document.querySelector('[role="dialog"]') === null, null, { timeout: 10_000 });
        }
        expect(errors, 'page errors').toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});
