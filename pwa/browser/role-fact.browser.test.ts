// D-8142, D-8817: a coordinator's fleet card wears the role BADGE (the word `coordinator` is its accessible name, not drawn),
// first on its context line, in a real Chrome over the production build. One legible fact at every width: the badge is drawn
// whole (not cut, not wrapped), 16px square, inside its row, on the first line of the context; a long branch beside it keeps the token-shortened form below the desk and its two-line clamp at the
// desk (D-6332), and a child's card never wears it. `test/card-header-facts.test.tsx` holds the model and the markup;
// this file holds the geometry. Measured in Refined's cards and in Instrument's status and project modes, in the Phosphor
// palette and the light theme, at 360, 390, 1280, 1470 and 1920.
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/role-fact.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { GROUP_MODE_KEY } from '../src/skins/instrument/FleetTable';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { withRunBinding } from '../test/runBindingFixture';

const THEMES = [PHOSPHOR, 'light'] as const;
const WIDTHS = [360, 390, 1280, 1470, 1920] as const;
const MODES = [
  { skin: REFINED, mode: 'cards' },
  { skin: INSTRUMENT, mode: 'status' },
  { skin: INSTRUMENT, mode: 'project' },
] as const;
const CASES = MODES.flatMap(({ skin, mode }) => THEMES.flatMap((theme) =>
  WIDTHS.map((width) => ({ view: { skin, theme, width } as AppView, mode }))));
const named = (v: AppView, mode: string): string => `${v.skin}, ${v.theme}, ${v.width}px, ${mode}`;

const PROJECT = 'project-a';
const BRANCH_60 = 'feat/garden-stone-silver-harbor-morning-cedars-quiet-river-run';
const ROSTER = [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: 'pool-a', homeAble: true, hidden: false }];
const row = (ws: string, extra: object = {}): object => ({
  id: `${PROJECT}-${ws}`, wrapper: 'lane-a', home: 'lane-a', project: PROJECT, workdir: `/w/${PROJECT}/${ws}`, workspace: ws,
  name: ws, status: 'busy', statusUpdatedAt: null, limits: null, dialogPending: false, version: null, model: null,
  effort: null, ultracode: false, branch: `ws/${ws}`, ctxPct: null, paneCols: null, tasks: null, pr: null,
  archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null, subagents: null, background: null,
  withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'working', unmeasured: [], started: true,
  child: { kind: 'none' }, role: 'coordinator', ...extra,
});
const PR = { phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
  checkedAt: 1, mergedAt: null, retryAt: null };
const SESSIONS = [
  row('coord-branch', { branch: BRANCH_60 }),
  row('coord-pr', { pr: PR }),
  row('child-branch', { role: 'child', branch: BRANCH_60 }),
  row('selected'),
];
const SELECTED = `${PROJECT}-selected`;
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: ROSTER },
    '/api/projects': { roots: ['/w'], projects: [{ name: PROJECT, workdir: `/w/${PROJECT}` }] },
    '/api/runs': [],
    '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: SESSIONS }],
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

async function boot(view: AppView, mode: string): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
  if (mode === 'project') {
    await ctx.addInitScript((key) => {
      try { localStorage.setItem(key, 'project'); } catch { /* no storage: Instrument opens on status */ }
    }, GROUP_MODE_KEY);
  }
  await page.goto(server!.origin + (view.width >= 900 ? `/s/${SELECTED}` : '/fleet'));
  await page.waitForFunction(([skin, theme]) => {
    const root = document.documentElement;
    return root.getAttribute('data-skin') === skin && (root.getAttribute('data-theme') ?? 'phosphor') === theme;
  }, [view.skin, view.theme] as const, { timeout: 20_000 });
  await page.locator('.sess-line').first().waitFor();
  return { page, errors, close: () => ctx.close() };
}

interface RowRole {
  readonly name: string;
  readonly roles: number;
  readonly label: string;
  readonly text: string;
  readonly width: number;
  readonly cut: boolean;
  readonly inside: boolean;
  readonly oneLine: boolean;
  readonly firstOnLine: boolean;
  readonly contextOneLine: boolean;
}

/** Per row: its name, how many `.sess-role` cells it draws, and the first one's geometry. */
function measure(page: Page): Promise<RowRole[]> {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sess-line')].map((line) => {
    const open = line.querySelector('.sess-open');
    const name = (open?.querySelector('.sr-only') ?? open?.querySelector('.sess-label'))?.textContent ?? '';
    const roles = line.querySelectorAll<HTMLElement>('.sess-role');
    const role = roles[0];
    const ctx = line.querySelector<HTMLElement>('.sess-meta--context');
    const empty = { name, roles: roles.length, label: '', text: '', width: 0, cut: false, inside: true, oneLine: true, firstOnLine: true, contextOneLine: true };
    if (role === undefined || ctx === undefined || ctx === null) return empty;
    const r = role.getBoundingClientRect();
    const l = line.getBoundingClientRect();
    const c = ctx.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(role).lineHeight) || r.height;
    return {
      ...empty,
      label: role.getAttribute('aria-label') ?? '',
      text: role.textContent ?? '',
      width: r.width,
      cut: role.scrollWidth > role.clientWidth + 0.5,
      inside: r.left >= l.left - 0.5 && r.right <= l.right + 0.5 && r.top >= l.top - 0.5 && r.bottom <= l.bottom + 0.5,
      oneLine: r.height <= lh * 1.5,
      // The role is the first cell of the context line: its left edge is the context's, its top the context's first line.
      firstOnLine: Math.abs(r.left - c.left) <= 1 && r.top - c.top <= lh,
      contextOneLine: c.height <= lh * 1.5,
    };
  }));
}

const sideScroll = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

describe('D-8142, D-8817: the card wears the coordinator badge', () => {
  for (const { view, mode } of CASES) {
    it(`a coordinator's card wears the badge whole, a child's does not (${named(view, mode)})`, async () => {
      const { page, errors, close } = await boot(view, mode);
      try {
        const rows = await measure(page);
        for (const name of ['coord-branch', 'coord-pr']) {
          const r = rows.find((x) => x.name === name);
          expect(r, `${name} is drawn`).toBeDefined();
          expect(r!.roles, `${name}: exactly one role cell`).toBe(1);
          expect(r!.label, `${name}: the accessible name`).toBe('coordinator');
          expect(r!.text, `${name}: no visible word`).toBe('');
          expect(r!.width, `${name}: the badge is its icon's 16px`).toBe(16);
          expect(r!.cut, `${name}: the badge is not cut`).toBe(false);
          expect(r!.inside, `${name}: the badge is inside its row`).toBe(true);
          expect(r!.oneLine, `${name}: the badge is on one line`).toBe(true);
          expect(r!.firstOnLine, `${name}: the badge begins the context line`).toBe(true);
        }
        // The PR row and, below the desk, the branch row keep their context on one line (the desk clamps a branch to two, D-6332).
        expect(rows.find((x) => x.name === 'coord-pr')!.contextOneLine, 'the PR context is one line').toBe(true);
        if (view.width < 900) {
          expect(rows.find((x) => x.name === 'coord-branch')!.contextOneLine, 'the branch context is one line').toBe(true);
        }
        const kid = rows.find((x) => x.name === 'child-branch');
        expect(kid, 'the child row is drawn').toBeDefined();
        expect(kid!.roles, 'a child wears no role').toBe(0);
        expect(await sideScroll(page), 'no horizontal overflow').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
});

// D-8834 (C51), after D-8817 (C50): in the session header the badge sits on the TITLE line, right after the session's name,
// sized to the name's text and on its baseline; the details row no longer carries it. Since wave D the header is one line and
// the details row itself lives in the session overview card, so the header holds no details block at all. It is taller than a worker's header only where the name's last line has no room for the glyph, and the
// sweep below measures that (review 2995 F6). A coordinator that holds a programme's run, so its card draws the Goals door, is
// opened at each width in each skin and theme.
const HEAD_NOW = Date.now();
const headRow = (id: string, extra: object = {}): object => ({
  ...row(id, extra), id: `${PROJECT}-${id}`, statusUpdatedAt: HEAD_NOW - 60_000, bucketSince: HEAD_NOW - 60_000, started: true,
});
const HEAD_RUN = {
  id: 301, program: 'billing', programTitle: 'Billing rework', wave: 3, waveOf: 6, project: PROJECT, homeProject: PROJECT,
  sessionId: `${PROJECT}-head-w1`, workspace: 'head-w1', branch: 'ws/head-w1', state: 'working', kind: 'work', reviews: null,
  claimedBy: `${PROJECT}-head-coord`, resumed: false, clearedAt: null, openedAt: HEAD_NOW - 3_600_000, dispatchStartedAt: null,
  dispatchedAt: HEAD_NOW - 3_000_000, closedAt: null, handoffCommit: null, items: { done: 0, total: 0 }, unreadMail: 0,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null, hadChild: false,
};
// The coordinator is a workspace session, as the fleet's coordinators are, so the header draws its project as a crumb before the name.
const HEAD_SESSIONS = [headRow('head-coord', { ctxPct: 40 }), headRow('head-w1', { role: 'child' })];
const HEAD_FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: ROSTER },
    '/api/projects': { roots: ['/w'], projects: [{ name: PROJECT, workdir: `/w/${PROJECT}` }] },
    '/api/runs': [HEAD_RUN], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: withRunBinding(HEAD_SESSIONS as never[], [HEAD_RUN] as never[]) }, { type: 'runs', runs: [HEAD_RUN] }],
};

interface HeadMeasure {
  /** The badge is a node of the title (`.chat-title`) that follows the name's own node (`.chat-title-text`). */
  readonly inTitleAfterName: boolean;
  /** The badge is the title's item right after the name's own box, and it never shrinks: the name is cut first (desktop polish wave 229). */
  readonly nextToName: boolean;
  readonly badgesInHeader: number;
  /** A badge still inside the details (`.chat-facts`). */
  readonly inFacts: boolean;
  readonly badge: { readonly w: number; readonly h: number; readonly top: number; readonly bottom: number; readonly cls: string; readonly text: string } | null;
  /** The name's text: its font size and the box of its last line. */
  readonly name: { readonly fontPx: number; readonly top: number; readonly bottom: number } | null;
  /** The text baseline of the line the badge sits on, from a zero-size inline-block probe placed beside the badge. */
  readonly baseline: number | null;
  /** What the badge's own carrier adds to the header: the height lost when the badge's nearest `.chat-fact` (the details row's
   *  cell, as C50 drew it) or, where it is in the title, the badge itself is hidden. */
  readonly carrierAdds: number | null;
  /** The status line sits under the title with the badge drawn, and beside it with the badge hidden: the badge's width took
   *  the status's room on the title's row (the sweep below calls it the status's own wrap). */
  readonly statusWrap: boolean;
  /** The header still holds a details block (`.chat-meta` or `.chat-facts`): it lives in the overview card now. */
  readonly metaInHeader: boolean;
}

async function measureHead(page: Page): Promise<HeadMeasure> {
  return page.evaluate(() => {
    const head = document.querySelector<HTMLElement>('.chat-head')!;
    const SEL = '[role="img"][aria-label="coordinator"]';
    const title = head.querySelector<HTMLElement>('.chat-title');
    const nameEl = title?.querySelector<HTMLElement>('.chat-title-text') ?? null;
    const anyBadge = head.querySelector<HTMLElement>(SEL);
    const badgeEl = title?.querySelector<HTMLElement>(SEL) ?? null;
    const inTitleAfterName = badgeEl !== null && nameEl !== null
      && (nameEl.compareDocumentPosition(badgeEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const inFacts = head.querySelector('.chat-facts ' + SEL) !== null;
    const nextToName = badgeEl !== null && nameEl !== null && badgeEl.parentElement === title
      && nameEl.nextElementSibling === badgeEl && getComputedStyle(badgeEl).flexShrink === '0';
    const bsvg = badgeEl?.querySelector('svg')?.getBoundingClientRect();
    const br = badgeEl?.getBoundingClientRect();
    const badge = badgeEl === null || bsvg === undefined || br === undefined ? null
      : { w: bsvg.width, h: bsvg.height, top: br.top, bottom: br.bottom, cls: badgeEl.className, text: badgeEl.textContent ?? '' };
    const rects = nameEl === null ? [] : [...nameEl.getClientRects()];
    const last = rects[rects.length - 1];
    const name = nameEl === null || last === undefined ? null
      : { fontPx: parseFloat(getComputedStyle(nameEl).fontSize), top: last.top, bottom: last.bottom };
    // The baseline: a zero-size inline-block sits with its bottom edge on the line's baseline.
    let baseline: number | null = null;
    if (badgeEl !== null) {
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0';
      badgeEl.after(probe);
      baseline = probe.getBoundingClientRect().bottom;
      probe.remove();
    }
    const headH = head.getBoundingClientRect().height;
    let carrierAdds: number | null = null;
    let statusWrap = false;
    if (anyBadge !== null) {
      const carrier = anyBadge.closest<HTMLElement>('.chat-fact') ?? anyBadge;
      const statusBelow = (): boolean => {
        const s = head.querySelector<HTMLElement>('.chat-status');
        return s !== null && title !== null && s.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 0.5;
      };
      const below = statusBelow();
      const saved = carrier.style.display;
      carrier.style.display = 'none';
      carrierAdds = headH - head.getBoundingClientRect().height;
      statusWrap = below && !statusBelow();
      carrier.style.display = saved;
    }
    const metaInHeader = head.querySelector('.chat-meta, .chat-facts') !== null;
    return { inTitleAfterName, nextToName, badgesInHeader: head.querySelectorAll(SEL).length, inFacts, badge, name, baseline, carrierAdds, statusWrap, metaInHeader };
  });
}

describe('D-8834: the header\'s role badge sits on the title line, after the name', () => {
  const measured = new Map<string, Promise<HeadMeasure>>();
  /** One page per view and theme and width, opened by the first case that asks and measured once for the three. */
  const measureView = (skin: string, theme: string, width: number): Promise<HeadMeasure> => {
    const key = `${skin}/${theme}/${width}`;
    const had = measured.get(key);
    if (had !== undefined) return had;
    const made = (async (): Promise<HeadMeasure> => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme, width } as AppView, HEAD_FIXTURE);
      try {
        await page.goto(server!.origin + `/s/${PROJECT}-head-coord`);
        await page.waitForSelector('.chat-head', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        // This coordinator has nothing else to say, so the header draws no details row and no Details door (a phone has none to open).
        expect(await page.getByRole('button', { name: /details/i }).count(), 'no Details door for an empty row').toBe(0);
        expect(await page.locator('.chat-facts').count(), 'no details row for an empty row').toBe(0);
        await page.waitForTimeout(300);
        const m = await measureHead(page);
        expect(errors, 'no page errors').toEqual([]);
        return m;
      } finally {
        await ctx.close();
      }
    })();
    measured.set(key, made);
    return made;
  };
  for (const { skin, theme, width } of [INSTRUMENT, REFINED].flatMap((skin) =>
    THEMES.flatMap((theme) => [360, 1280].map((width) => ({ skin, theme, width }))))) {
    const at = `${skin}, ${theme}, ${width}px`;

    it(`${at}: one badge, inside the title line after the name, and not in the details row`, async () => {
      const m = await measureView(skin, theme, width);
      expect(m.badge, 'the title line draws the badge').not.toBeNull();
      expect(m.badgesInHeader, 'one badge in the whole header').toBe(1);
      expect(m.inTitleAfterName, 'inside the title line, after the name').toBe(true);
      expect(m.nextToName, 'the title\'s item right after the name, which never shrinks').toBe(true);
      expect(m.inFacts, 'not in the details row').toBe(false);
      expect(m.badge?.text, 'no visible word').toBe('');
      expect(m.badge?.cls, 'the card\'s role rule is not on the header badge').not.toContain('sess-role');
    });

    it(`${at}: the name's size, on the name's line and baseline`, async () => {
      const m = await measureView(skin, theme, width);
      expect(m.badge, 'the title line draws the badge').not.toBeNull();
      const name = m.name!;
      expect(name, 'the name is drawn').not.toBeNull();
      expect(m.badge!.w, 'the glyph is the name\'s font size wide').toBeCloseTo(name.fontPx, 0);
      expect(m.badge!.h, 'the glyph is the name\'s font size tall').toBeCloseTo(name.fontPx, 0);
      // It shares the name's line box: the badge's centre is inside the box of the name's last line.
      const centre = (m.badge!.top + m.badge!.bottom) / 2;
      expect(centre, 'the badge\'s centre is inside the name\'s last line box').toBeGreaterThanOrEqual(name.top - 0.5);
      expect(centre, 'the badge\'s centre is inside the name\'s last line box').toBeLessThanOrEqual(name.bottom + 0.5);
      // On the baseline: the icon's bottom edge is on it, lowered by the icon rule's 0.125em and no more.
      expect(m.badge!.bottom - m.baseline!, 'the badge rests on the baseline').toBeGreaterThanOrEqual(-0.5);
      expect(m.badge!.bottom - m.baseline!, 'and drops no more than the icon rule').toBeLessThanOrEqual(name.fontPx * 0.125 + 0.5);
    });

    it(`${at}: the badge adds no line, and the header holds no details row for it to stand in`, async () => {
      const m = await measureView(skin, theme, width);
      // The title is one line (desktop polish wave 229): hiding the badge's carrier changes nothing, so a worker's header of the
      // same name is as tall, but for the status's own wrap, the one case the sweep below allows and caps: where the badge's
      // width takes the status's room on the title's row, the status moves under the title. This fixture's name sits in that
      // band in Refined at 360 since desktop polish wave 232, whose removed ⋯ door gave the title's row its 52 px back (with the
      // badge the title and the status need 236 px of 233; without it, 217). The sweep below holds it at every name length.
      expect(m.carrierAdds, 'the badge has a carrier').not.toBeNull();
      if (!m.statusWrap) expect(Math.abs(m.carrierAdds!), 'the badge adds no height of its own').toBeLessThanOrEqual(0.5);
      else expect(m.carrierAdds!, 'taller by the status\'s row only, never by more than one status row').toBeLessThanOrEqual(24);
      // The C50 comparison (the badge as the first cell of the header's details row) has no subject now: the header is one line and
      // every fact, the details row included, lives in the overview card, so no row is left for the badge to stand alone in.
      expect(m.metaInHeader, 'the header draws no details block: it lives in the overview card').toBe(false);
    });
  }
});

// D-8834, review 2963 F1, desktop polish wave 229: the title is one line, cut with an ellipsis, and the badge is the item after
// the name, which never shrinks. So the badge never sits alone on a line, it is never cut, and a coordinator's header is never
// taller than a worker's (the same header with the badge hidden: the badge is the only difference on the title line, and a
// worker draws none). Before wave 229 the name wrapped and the badge was glued to its last character, so a header was taller
// where the last line had no room for the glyph; the one-line title retires that case. A sweep, not one name: in each view the
// name is replaced in place by names of 1 to 130 characters, as words and as one unbroken token, and at each length the title's
// text sits on one line, the badge's centre is inside that line's box, the badge is drawn whole inside the title, and the
// header is no taller than the worker's, but for the status line's own wrap: where the title's row is too narrow for the title
// and the status, the status wraps under the title (`.chat-title-wrap`, unchanged by wave 229), and the badge's width moves
// that point by a few name lengths. There the header is taller by the status's row, never by a line of the badge's; the sweep
// measures that it is exactly that case and caps how many names it reaches. The text is replaced in the page (the name box's
// own text node), so the markup around it is the app's own.
describe("D-8834: the badge sits on the title's one line, whole, and a coordinator's header is never taller than a worker's (a name-length sweep)", () => {
  for (const { skin, theme, width } of [INSTRUMENT, REFINED].flatMap((skin) =>
    THEMES.flatMap((theme) => [360, 390, 1280].map((width) => ({ skin, theme, width }))))) {
    it(`${skin}, ${theme}, ${width}px: names of 1 to 130 characters, words and one token`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme, width } as AppView, HEAD_FIXTURE);
      try {
        await page.goto(server!.origin + `/s/${PROJECT}-head-coord`);
        await page.waitForSelector('.chat-head', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        await page.waitForTimeout(300);
        const result = await page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const title = head.querySelector<HTMLElement>('.chat-title')!;
          const nameEl = title.querySelector<HTMLElement>('.chat-title-text')!;
          const badge = title.querySelector<HTMLElement>('[role="img"][aria-label="coordinator"]');
          type Fail = { kind: string; len: number; lines: number; inLine: boolean; whole: boolean; extra: number; dbg: string };
          const none = { drawn: false, checked: 0, fails: [] as Fail[], taller: 0 };
          if (badge === null || nameEl.childNodes.length !== 1 || nameEl.firstChild?.nodeType !== Node.TEXT_NODE) return none;
          const nameNode = nameEl.firstChild as Text;
          const WORDS = 'garden stone silver harbor morning cedars quiet river nimble copper lantern meadow willow granite amber falcon ';
          const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789';
          const make = (kind: string, n: number): string => {
            const raw = kind === 'words' ? WORDS.repeat(Math.ceil(n / WORDS.length) + 1).slice(0, n) : TOKEN.repeat(Math.ceil(n / TOKEN.length)).slice(0, n);
            return kind === 'words' ? raw.trimEnd() || 'a' : raw;
          };
          const fails: Fail[] = [];
          let checked = 0;
          let taller = 0;
          const textRects = (): DOMRect[] => {
            const range = document.createRange();
            range.selectNodeContents(nameNode);
            return [...range.getClientRects()].filter((r) => r.width > 0);
          };
          for (const kind of ['words', 'token']) {
            for (let len = 1; len <= 130; len += 1) {
              nameNode.data = make(kind, len);
              const br = badge.getBoundingClientRect();
              const rects = textRects();
              if (rects.length === 0) continue;
              const tops = new Set(rects.map((r) => Math.round(r.top)));
              const top = Math.min(...rects.map((r) => r.top));
              const bottom = Math.max(...rects.map((r) => r.bottom));
              const centre = (br.top + br.bottom) / 2;
              const inLine = centre >= top - 0.5 && centre <= bottom + 0.5;
              const tb = title.getBoundingClientRect();
              // Whole: the glyph is inside the title's box, so the title's clip cuts none of it.
              const whole = br.width > 0 && br.left >= tb.left - 0.5 && br.right <= tb.right + 0.5;
              // The status line wraps under the title where the row is too narrow for both (`.chat-title-wrap`, unchanged): is it on a
              // row of its own?
              const statusBelow = (): boolean => {
                const s = head.querySelector<HTMLElement>('.chat-status');
                return s !== null && s.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 0.5;
              };
              const h = head.getBoundingClientRect().height;
              const below = statusBelow();
              badge.style.display = 'none';
              const hNone = head.getBoundingClientRect().height;
              const belowNone = statusBelow();
              badge.style.display = '';
              const extra = h - hNone;
              // Taller is the status's own wrap, and only that: the badge's width took the status's room on the title's row, so
              // the status moved under the title, where the worker's, a badge narrower, still fits beside it.
              const statusWrap = below && !belowNone;
              checked += 1;
              if (extra > 0.5) taller += 1;
              if (tops.size !== 1 || !inLine || !whole || (extra > 0.5 && !statusWrap)) {
                fails.push({ kind, len, lines: tops.size, inLine, whole, extra: Math.round(extra * 100) / 100, dbg: `badge ${Math.round(br.left)}..${Math.round(br.right)} in ${Math.round(tb.left)}..${Math.round(tb.right)}, head ${h} vs ${hNone}, status below ${below} vs ${belowNone}` });
              }
            }
          }
          return { drawn: true, checked, fails, taller };
        });
        expect(result.drawn, 'the header draws the badge after a name box holding its text alone').toBe(true);
        expect(result.checked, 'every length was measured').toBe(260);
        const shown = result.fails.slice(0, 10).map((f) => `${f.kind}:${f.len}(${f.lines} line(s), ${f.inLine ? 'in line' : 'off the line'}, ${f.whole ? 'whole' : 'cut'}, +${f.extra}px, ${f.dbg})`).join(' | ');
        expect(result.fails.length, `${result.fails.length} of 260 names wrap the title, put the badge off its line, cut it, or make the header taller than a worker's other than by the status's own wrap: ${shown}`).toBe(0);
        // The status's wrap moves by the badge's width: a band of a few name lengths in a view, never more.
        expect(result.taller, 'names where the badge moves the status under the title').toBeLessThanOrEqual(6);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// D-8834: the looks of the session header, for the note and the PR. When `CCRC_SHOTS` names a directory (outside the work
// tree, or the task's `docs/design/…/c51/` folder) and `CCRC_SHOT_TAG` a word (`before` or `after`), each case below also
// writes the coordinator's header there, with its details open, and, below the desk, closed too. Without `CCRC_SHOTS` no case
// is registered, so the suite is unchanged.
const SHOTS = process.env['CCRC_SHOTS'] ?? '';
const SHOT_TAG = process.env['CCRC_SHOT_TAG'] ?? 'after';
if (SHOTS !== '') describe('D-8834: the session header screenshots (opt in)', () => {
  for (const { skin, theme, width } of [INSTRUMENT, REFINED].flatMap((skin) =>
    THEMES.flatMap((theme) => [360, 1280].map((width) => ({ skin, theme, width }))))) {
    it(`${skin}, ${theme}, ${width}px: the coordinator's header`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme, width } as AppView, HEAD_FIXTURE);
      try {
        await page.goto(server!.origin + `/s/${PROJECT}-head-coord`);
        await page.waitForSelector('.chat-head', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        await page.waitForTimeout(300);
        const name = `${SHOT_TAG}-header-${skin}-${theme}-${width}`;
        const toggle = page.getByRole('button', { name: /details/i });
        if (await toggle.count() > 0) {
          await page.locator('.chat-head').screenshot({ path: `${SHOTS}/${name}-closed.png` });
          if ((await toggle.first().getAttribute('aria-expanded')) === 'false') await toggle.first().click();
          await page.waitForTimeout(300);
        }
        await page.locator('.chat-head').screenshot({ path: `${SHOTS}/${name}.png` });
        // A long name, cut in every view (review 2963: the first screenshots all used one 10-character name; since desktop polish
        // wave 229 the title is one line). The name's text is replaced in the page, in the app's own markup: the name box's text node.
        await page.evaluate(() => {
          const nameEl = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
          (nameEl.firstChild as Text).data = 'garden stone silver harbor morning cedars quiet river nimble copper lantern meadow willow granite amber falcon';
        });
        await page.waitForTimeout(200);
        await page.locator('.chat-head').screenshot({ path: `${SHOTS}/${name}-longname.png` });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
