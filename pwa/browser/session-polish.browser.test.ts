// The console visual polish, its session-screen pilot (desktop polish wave 219; spec 2026-12-01
// `overlord-console-visual-polish-design`, plan `console-visual-polish-pilot`), measured in a real Chrome over the
// production build.
//
// One stress session (`POLISH_FIXTURE`): a 96-character title, a 120-character project path, an actionable fault (a worker
// stalled at a high context), an open PR, a transcript with an 80-line tool output and a 300-column code block, and a
// 12-line composer draft. Every view (320, 390, 768 and 1280 px, both skins, Phosphor & Ink and light) is measured by
// `measureSessionScreen`: the header's height, the title's and the prose's left edges, every header door's box, and
// whether the page scrolls sideways. The views assert only that it never does; the figures are the pilot's before and
// after (the task note, `docs/superpowers/programs/desktop-polish/visual-polish-pilot.md`).
//
// `CCRC_SHOTS=<a directory>` keeps one picture per view (`polish-<skin>-<theme>-<width>.png`) and writes every view's
// figures to `polish-figures.json` there. Pictures come only from this fixture; none is committed.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/session-polish.browser.test.ts )`.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { DESK_QUERY, INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { fleetSession } from '../test/fleetFixture';
import { servedSocket } from '../test/wirePairing';
import { OVERVIEW_COLUMN_MIN } from '../src/inspector/overviewPlacement';

const THEMES = [PHOSPHOR, 'light'];
const SKINS = [REFINED, INSTRUMENT];
const views = (widths: readonly number[]): AppView[] => SKINS.flatMap((skin) => THEMES.flatMap((theme) =>
  widths.map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

// ---- the fixture: one stress session, neutral names ----------------------------------------------------------------
const NOW_MS = Date.now();
const TS = new Date(NOW_MS - 600_000).toISOString();
/** 96 characters, one hyphenated run: the hardest title to fit, since it breaks only inside itself. */
const TITLE = `ws-a-${'a-long-session-title-'.repeat(5)}`.slice(0, 96);
/** 120 characters. */
const WORKDIR = `/w/project-a/${'deep-folder/'.repeat(10)}`.slice(0, 120);
const SESSION = fleetSession({
  id: 'project-a-ws-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: WORKDIR, workspace: 'ws-a',
  name: TITLE, status: 'busy', bucket: 'working', hookState: 'waiting', started: true,
  // The actionable fault: a busy session at a high context whose last turn boundary is three hours old reads `stalled`.
  ctxPct: 95, statusUpdatedAt: NOW_MS - 3 * 3_600_000,
  model: 'claude-opus-5-5', effort: 'high', branch: 'ws/ws-a',
  pr: {
    phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: null, mergedAt: null, retryAt: null,
  },
});
/** An idle session with no PR: the disabled-door case (Review Focus 4). Idle, so the touch header's `esc` is drawn disabled;
 *  `esc` is the header's one door that is ever disabled. Its PR is not checked yet (`unchecked`): the header draws no PR door
 *  for it, nor for any other PR (desktop polish wave 229). */
const NO_PR = fleetSession({
  ...SESSION, id: 'project-a-ws-b', workspace: 'ws-b', name: 'ws-b', pr: null, status: 'idle', bucket: 'idle', ctxPct: 20,
  statusUpdatedAt: NOW_MS - 60_000,
});

const WIDE_LINE = Array.from({ length: 30 }, (_, i) => `col_${String(i).padStart(4, '0')}`).join(' ').padEnd(300, '=');
const WORDS = ['the', 'header', 'names', 'the', 'session', 'and', 'the', 'transcript', 'is', 'the', 'work'];
const PARAGRAPH = Array.from({ length: 120 }, (_, i) => WORDS[i % WORDS.length]).join(' ') + '.';
const TOOL_OUTPUT = Array.from({ length: 80 }, (_, i) => `line ${String(i + 1).padStart(2, '0')}: checked module-${i + 1}, 12 passed`).join('\n');
const DRAFT = Array.from({ length: 12 }, (_, i) => `draft line ${i + 1}: what to check next`).join('\n');
const backlog = (): object => ({
  type: 'backlog', uuid: 'u-1', offset: 1, file: '/w/t.jsonl', missing: false, searchComplete: true, fileMeasured: true,
  events: [
    { kind: 'user', uuid: 'q1', ts: TS, text: 'Please check the modules and report what you find.' },
    { kind: 'assistant', uuid: 'a1', ts: TS, text: `${PARAGRAPH}\n\n\`\`\`text\n${WIDE_LINE}\n\`\`\`\n\nI will run the checks.` },
    { kind: 'tool_use', uuid: 'u1', ts: TS, toolId: 't1', name: 'Bash', input: JSON.stringify({ command: 'npm run check' }) },
    { kind: 'tool_result', ts: TS, toolId: 't1', text: TOOL_OUTPUT, isError: false },
    { kind: 'assistant', uuid: 'a2', ts: TS, text: PARAGRAPH },
  ],
});

export const POLISH_FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: Math.floor(NOW_MS / 1000), fiveResetAt: null, sevenResetAt: null,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [SESSION, NO_PR] }],
};

// ---- the measure ---------------------------------------------------------------------------------------------------
export interface DoorBox { command: string; x: number; y: number; w: number; h: number }
export interface Figures {
  /** `.chat-head`'s border box height. */
  headHeight: number;
  /** The title's left edge (`.chat-head .chat-title`) and the first assistant paragraph's. */
  titleLeft: number;
  proseLeft: number;
  /** Every header door, by its `data-command` or else its accessible name. */
  doorBoxes: DoorBox[];
  pageOverflowX: boolean;
  /** What the header's fault says (`.chat-head .sess-marker`), so a view says it drew the fault. */
  fault: string | null;
}

export async function measureSessionScreen(page: Page): Promise<Figures> {
  return page.evaluate((): Figures => {
    const head = document.querySelector<HTMLElement>('.chat-head')!;
    const title = head.querySelector<HTMLElement>('.chat-title')!;
    const prose = document.querySelector<HTMLElement>('.chat-item .msg-assist > p');
    const doors = [...head.querySelectorAll<HTMLElement>('.keycap, [data-command]')]
      .filter((el, i, all) => all.indexOf(el) === i && el.getClientRects().length > 0 && !el.matches('.chat-back'));
    const round = (n: number): number => Math.round(n * 100) / 100;
    return {
      headHeight: round(head.getBoundingClientRect().height),
      titleLeft: round(title.getBoundingClientRect().left),
      proseLeft: prose === null ? Number.NaN : round(prose.getBoundingClientRect().left),
      doorBoxes: doors.map((d) => {
        const r = d.getBoundingClientRect();
        return {
          command: d.getAttribute('data-command') ?? d.getAttribute('aria-label') ?? '?',
          x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height),
        };
      }),
      pageOverflowX: document.documentElement.scrollWidth > window.innerWidth + 0.5,
      fault: head.querySelector<HTMLElement>('.sess-marker')?.textContent ?? null,
    };
  });
}

let dist: string | undefined;
let server: DistServer | undefined;
let browser: Browser | undefined;
const figures: Record<string, Figures> = {};

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  const shots = process.env['CCRC_SHOTS'];
  if (shots !== undefined && shots !== '' && Object.keys(figures).length > 0) {
    mkdirSync(shots, { recursive: true });
    writeFileSync(path.join(shots, 'polish-figures.json'), `${JSON.stringify(figures, null, 2)}\n`);
  }
});

/** Open `id`'s session screen at `view` with the transcript loaded, the tool output opened and the draft typed. */
async function openSession(view: AppView, id: string = SESSION.id): Promise<OpenedApp> {
  const opened = await openApp(browser!, view, POLISH_FIXTURE);
  const status = id === NO_PR.id ? 'idle' : 'busy';
  await opened.ctx.routeWebSocket(/\/ws\/session\//, (ws) => {
    servedSocket(ws);
    for (const frame of [backlog(), { type: 'status', status, statusUpdatedAt: null }]) ws.send(JSON.stringify(frame));
  });
  const { page } = opened;
  await page.goto(`${server!.origin}/s/${id}`);
  await page.waitForSelector('.chat-head .keycap', { timeout: 20_000 });
  await page.waitForSelector('.chat-item .msg-assist > p', { timeout: 30_000 });
  // Open the tool output: every closed disclosure in the transcript, pass after pass, since each opened one can show the next
  // (until desktop polish wave 228 Refined nested three: the activity row, the grouped row, then the tool card's own;
  // Instrument two. Since then the fixture's one call is one disclosure in both).
  const closedToggles = page.locator('.chat-item [aria-expanded="false"]');
  for (let pass = 0; pass < 4 && await closedToggles.count() > 0; pass += 1) {
    for (const toggle of await closedToggles.all()) await toggle.click({ timeout: 5_000 });
    await page.waitForTimeout(200);
  }
  // The output is open (review 4645 F9): no transcript disclosure is left closed, and its 80th line is drawn.
  const closed = await page.evaluate(() => [...document.querySelectorAll('.chat-item [aria-expanded="false"]')]
    .map((el) => `${el.tagName}.${el.className} "${(el.textContent ?? '').slice(0, 60)}"`));
  expect(closed, 'a closed disclosure in the transcript').toEqual([]);
  expect(await page.locator('.chat-item').getByText('line 80: checked module-80').count(), 'the 80th line').toBeGreaterThan(0);
  await page.locator('.composer textarea').fill(DRAFT);
  await page.waitForTimeout(600); // the first layout, the fonts and the fleet frame settle
  return opened;
}

const shotsDir = (): string | null => {
  const shots = process.env['CCRC_SHOTS'];
  return shots === undefined || shots === '' ? null : shots;
};

describe('the session screen, measured in every view', () => {
  for (const view of views([320, 390, 768, 1280])) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await measureSessionScreen(page);
        figures[`${view.skin}-${view.theme}-${view.width}`] = m;
        const shots = shotsDir();
        if (shots !== null) {
          mkdirSync(shots, { recursive: true });
          await page.screenshot({ path: path.join(shots, `polish-${view.skin}-${view.theme}-${view.width}.png`) });
        }
        expect(m.pageOverflowX, 'the page scrolls sideways').toBe(false);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

/** Open the overview card where it is closed (the float's header door, the phone's handle) and wait for its sections. */
async function openCard(page: Page): Promise<void> {
  const open = await page.evaluate(() => document.querySelector('#overview[data-open="true"]') !== null);
  if (!open) await page.click(".chat-head [data-command='toggle-overview'], .chat .overview-handle");
  await page.waitForFunction(() => document.querySelectorAll('.overview .insp-section').length >= 2, undefined, { timeout: 20_000 });
  await page.waitForTimeout(400); // the sheet's rise settles
}

/** The card's sections, each with its `data-section` and its top border's width. */
const sectionEdges = (page: Page): Promise<{ section: string; top: number }[]> => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement>('.overview .insp-section')].map((s) => ({
    section: s.dataset['section'] ?? '?', top: parseFloat(getComputedStyle(s).borderTopWidth),
  })));

// Plan Task 3: what is true about the session is quieter than who it is, and the header's title starts on the prose's edge.
describe('metadata quieter than identity; one reading edge; overview labels', () => {
  for (const view of SKINS.flatMap((skin) => [1280, 900].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(`aligns the title with the prose edge at a desk (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await measureSessionScreen(page);
        expect(Math.abs(m.titleLeft - m.proseLeft), `title ${m.titleLeft}, prose ${m.proseLeft}`).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of SKINS.flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(`the crumb and the status are metadata-sized (the 2xs step, 11 px), under the title; the doors' frame is the doors' height (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const probe = document.createElement('i');
          probe.style.cssText = 'position:absolute;font-size:var(--fs-2xs);border:1px solid var(--edge-subtle);column-gap:var(--sp-1)';
          head.appendChild(probe);
          const ps = getComputedStyle(probe);
          const step = { size: ps.fontSize, edge: ps.borderTopColor, gap: ps.columnGap };
          probe.remove();
          const size = (sel: string): string => getComputedStyle(head.querySelector<HTMLElement>(sel)!).fontSize;
          const group = head.querySelector<HTMLElement>('.chat-head-actions')!;
          const gs = getComputedStyle(group);
          const doors = [...group.querySelectorAll<HTMLElement>('.keycap')].map((d) => d.getBoundingClientRect().height);
          return {
            step, crumb: size('.chat-crumb'), status: size('.chat-status .status-line'), title: size('.chat-title-text'),
            frame: group.getBoundingClientRect().height + parseFloat(gs.marginTop) + parseFloat(gs.marginBottom),
            door: Math.max(...doors),
            border: [gs.borderTopWidth, gs.borderRightWidth, gs.borderBottomWidth, gs.borderLeftWidth],
            borderColor: [gs.borderTopColor, gs.borderRightColor, gs.borderBottomColor, gs.borderLeftColor],
            gap: gs.columnGap,
          };
        });
        // Both skins, the size each had on the base (review 4645): Instrument's crumb comes down from the title's size to its
        // metadata step, and neither skin's metadata gets louder. Refined's crumb carries `.ref-session-crumb` too, which the
        // header's two-class rule outranks, so the size does not hang on the sheets' order.
        expect(m.step.size).toBe('11px');
        expect(m.crumb).toBe(m.step.size);
        expect(m.status).toBe(m.step.size);
        expect(parseFloat(m.title)).toBeGreaterThan(parseFloat(m.step.size));
        // The group's margin box is the doors' height, both ways: its hairline and padding are drawn in the header's padding.
        expect(m.frame).toBeCloseTo(m.door, 0);
        // The frame: one hairline in the subtle edge, round doors set the small gap apart.
        expect(m.border).toEqual(['1px', '1px', '1px', '1px']);
        expect(m.borderColor).toEqual(Array(4).fill(m.step.edge));
        expect(m.gap).toBe(m.step.gap);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of SKINS.map((skin) => ({ skin, theme: PHOSPHOR, width: 1440 }))) {
    it(`labels overview sections in sentence case (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        await openCard(page);
        const { cases, quiet } = await page.evaluate(() => {
          const card = document.querySelector<HTMLElement>('.overview')!;
          const probe = document.createElement('i');
          probe.style.cssText = 'position:absolute;color:var(--ink-secondary);font-size:var(--fs-meta)';
          card.appendChild(probe);
          const want = `${getComputedStyle(probe).color} ${getComputedStyle(probe).fontSize}`;
          probe.remove();
          const heads = [...card.querySelectorAll<HTMLElement>('.insp-heading')];
          return {
            // Its case and its tracking: no caps, and the letters at their own spacing (review 4645 F5).
            cases: heads.map((h) => `${h.textContent ?? ''}: ${getComputedStyle(h).textTransform} ${getComputedStyle(h).letterSpacing}`),
            // Each label in the secondary ink at the metadata size.
            quiet: heads.filter((h) => `${getComputedStyle(h).color} ${getComputedStyle(h).fontSize}` !== want).map((h) => h.textContent),
          };
        });
        expect(cases.length).toBeGreaterThan(1);
        for (const c of cases) expect(c).toMatch(/: none normal$/);
        expect(quiet).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // Wave 221 (session overview card wave H, spec §2.7) replaced wave 219's one divider after the doors with a hairline
    // between every section: each section after the first draws one above itself.
    it(`draws a hairline between every section, none above the doors section (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        await openCard(page);
        const edges = await sectionEdges(page);
        expect(edges[0]?.section, 'the doors section comes first').toBe('overview');
        // Not vacuous: at least one boundary. This fixture draws Overview and Session (its PR section, the third, went in
        // wave 232), so the rule above Session and none above the doors are what is measured here.
        expect(edges.length, 'not vacuous: a section after the doors').toBeGreaterThanOrEqual(2);
        const ruled = edges.filter((e) => e.top > 0);
        expect(ruled.map((e) => e.section)).toEqual(edges.slice(1).map((e) => e.section));
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// The card open in each of its places, both skins and both themes (review 4645 F10): the phone's sheet at 390, the float at
// 1100 and the column at 1440. Each view says the card opened where the decider puts it; with `CCRC_SHOTS` it keeps a
// picture, `polish-card-<skin>-<theme>-<width>-<placement>.png`.
describe('the overview card, open in each place', () => {
  const PLACES: Readonly<Record<number, string>> = { 390: 'sheet', 1100: 'float', 1440: 'column' };
  for (const view of views([390, 1100, 1440])) {
    it(`opens as the ${PLACES[view.width]} (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        await openCard(page);
        const placement = await page.evaluate(() => document.querySelector<HTMLElement>('.session-pane')?.dataset['overview'] ?? '?');
        expect(placement).toBe(PLACES[view.width]);
        const shots = shotsDir();
        if (shots !== null) {
          mkdirSync(shots, { recursive: true });
          await page.screenshot({ path: path.join(shots, `polish-card-${view.skin}-${view.theme}-${view.width}-${placement}.png`) });
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

/** Two boxes overlap when they share any area (a shared edge is not an overlap). */
const intersects = (a: DoorBox, b: DoorBox): boolean =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

// Plan Task 4: the plan's Review Focus, one case each.
describe('the pilot holds under the Review Focus', () => {
  // (1) The long title and path at 390: every door on screen, no door over another.
  for (const view of views([390])) {
    it(`(1) at 390 every door is on screen and no two overlap (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await measureSessionScreen(page);
        // Terminal at least (the PR door left the header in desktop polish wave 229 and the More door in wave 232; Refined's
        // phone header has no other).
        expect(m.doorBoxes.length).toBeGreaterThanOrEqual(1);
        expect(m.doorBoxes.map((d) => d.command), 'Terminal is on screen').toContain('open-terminal');
        for (const d of m.doorBoxes) {
          expect(d.x, `${d.command} left`).toBeGreaterThanOrEqual(0);
          expect(d.y, `${d.command} top`).toBeGreaterThanOrEqual(0);
          expect(d.x + d.w, `${d.command} right`).toBeLessThanOrEqual(view.width + 0.5);
        }
        const overlaps = m.doorBoxes.flatMap((a, i) => m.doorBoxes.slice(i + 1).filter((b) => intersects(a, b)).map((b) => `${a.command} × ${b.command}`));
        expect(overlaps).toEqual([]);
        expect(m.pageOverflowX).toBe(false);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // (2) Keyboard focus on each door while the transcript has scrolled under the sticky header: the ring stays inside it.
  for (const view of SKINS.flatMap((skin) => THEMES.map((theme) => ({ skin, theme, width: 1280 })))) {
    it(`(2) a door's focus ring stays inside the header while the transcript scrolls (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        // The list opens at the newest turn, so the transcript scrolls UP, and the case says it moved (review 4645 F2).
        const before = await page.evaluate(() => document.querySelector<HTMLElement>('.chat-scroller')!.scrollTop);
        await page.evaluate(() => { document.querySelector<HTMLElement>('.chat-scroller')!.scrollTop -= 2000; });
        await page.waitForTimeout(300);
        const after = await page.evaluate(() => document.querySelector<HTMLElement>('.chat-scroller')!.scrollTop);
        expect(before, 'the transcript opens scrolled').toBeGreaterThan(0);
        expect(after, 'the transcript scrolled up').toBeLessThan(before);
        // The family (review 4645 F1): exactly the doors at a desk, in order, the overview card's door the group's last (the
        // PR door left the header in desktop polish wave 229, the ⋯ door in wave 232).
        const family = await page.evaluate(() => {
          const group = document.querySelector<HTMLElement>('.chat-head .chat-head-actions')!;
          return {
            doors: [...group.querySelectorAll<HTMLElement>('.keycap')].map((k) => k.getAttribute('data-command') ?? k.getAttribute('aria-label')),
            last: group.lastElementChild?.getAttribute('data-command') ?? null,
          };
        });
        expect(family.doors).toEqual(['open-terminal', 'toggle-overview']);
        expect(family.last).toBe('toggle-overview');
        const doors = page.locator('.chat-head-actions .keycap');
        const count = await doors.count();
        // Into the group from the keyboard: focus the first door, step back out and in again, so the focus is a keyboard one.
        await doors.first().focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        const rings: string[] = [];
        for (let i = 0; i < count; i += 1) {
          if (i > 0) await page.keyboard.press('Tab');
          const r = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement;
            const headEl = document.querySelector<HTMLElement>('.chat-head')!;
            const head = headEl.getBoundingClientRect();
            const cs = getComputedStyle(el);
            const out = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
            const b = el.getBoundingClientRect();
            // The ring is drawn outside the door, over the header's surface: its contrast against that surface (WCAG).
            const lum = (c: string): number => {
              const [r8, g8, b8] = (c.match(/[\d.]+/g) ?? []).map(Number);
              const lin = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
              return 0.2126 * lin(r8 ?? 0) + 0.7152 * lin(g8 ?? 0) + 0.0722 * lin(b8 ?? 0);
            };
            const [hi, lo] = [lum(cs.outlineColor), lum(getComputedStyle(headEl).backgroundColor)].sort((x, y) => y - x);
            return {
              inGroup: el.closest('.chat-head-actions') !== null, focusVisible: el.matches(':focus-visible'), style: cs.outlineStyle,
              name: el.getAttribute('aria-label') ?? '?',
              inside: b.left - out >= head.left - 0.5 && b.right + out <= head.right + 0.5
                && b.top - out >= head.top - 0.5 && b.bottom + out <= head.bottom + 0.5,
              ratio: Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100,
            };
          });
          rings.push(`${r.name}: ${r.inGroup && r.focusVisible && r.style !== 'none' && r.inside && r.ratio >= 3 ? 'ok' : JSON.stringify(r)}`);
        }
        expect(rings.every((r) => r.endsWith(': ok')), rings.join('; ')).toBe(true);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // (3) Text at 200% at a 1280 desk: no sideways page scroll, every door still at least 44 px tall, one header block.
  for (const view of SKINS.flatMap((skin) => THEMES.map((theme) => ({ skin, theme, width: 1280 })))) {
    it(`(3) text at 200% keeps the page and the doors (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        await page.waitForTimeout(500);
        const m = await measureSessionScreen(page);
        expect(m.pageOverflowX, 'the page scrolls sideways').toBe(false);
        // Every door still there and one row of them (review 4645 F7): the family's and nothing lost (the ⋯ door left in
        // desktop polish wave 232).
        const family = m.doorBoxes.filter((d) => d.command !== 'Stop');
        expect(family.map((d) => d.command)).toEqual(['open-terminal', 'toggle-overview']);
        for (const d of m.doorBoxes) expect(d.h, `${d.command} height`).toBeGreaterThanOrEqual(44);
        expect(new Set(family.map((d) => Math.round(d.y))).size, `the doors' tops: ${family.map((d) => d.y).join(', ')}`).toBe(1);
        expect(await page.evaluate(() => document.querySelectorAll('.chat-head').length)).toBe(1);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // (4) A disabled door beside the quiet family. In the header only `esc` is ever disabled (idle, on touch). Disabled keeps
  // today's ground and its own hairline, in the disabled ink; the family's doors draw no hairline of their own and rest in the
  // secondary ink, so the two differ by more than colour.
  for (const view of THEMES.map((theme) => ({ skin: INSTRUMENT, theme, width: 390 }))) {
    it(`(4) a disabled door reads as disabled beside the enabled family (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, NO_PR.id);
      try {
        const m = await page.evaluate(() => {
          const probe = (v: string): string => {
            const p = document.createElement('i');
            p.style.cssText = `position:absolute;color:${v}`;
            document.querySelector('.chat-head')!.appendChild(p);
            const c = getComputedStyle(p).color;
            p.remove();
            return c;
          };
          const pick = (el: HTMLElement): { bg: string; border: string; ink: string; disabled: boolean } => {
            const cs = getComputedStyle(el);
            return { bg: cs.backgroundColor, border: cs.borderTopColor, ink: cs.color, disabled: (el as HTMLButtonElement).disabled };
          };
          const esc = document.querySelector<HTMLElement>('.chat-head .keycap--esc')!;
          const term = document.querySelector<HTMLElement>('.chat-head-actions .keycap--term')!;
          return {
            esc: pick(esc), term: pick(term), escInGroup: esc.closest('.chat-head-actions') !== null,
            surface: probe('var(--bg-surface)'), subtle: probe('var(--edge-subtle)'),
          };
        });
        expect(m.esc.disabled).toBe(true);
        expect(m.term.disabled).toBe(false);
        expect(m.escInGroup).toBe(false);
        // Today's `:disabled` ground and hairline.
        expect(m.esc.bg).toBe(m.surface);
        expect(m.esc.border).toBe(m.subtle);
        // The family's door: at rest on the header's surface (review 4645 F4), no hairline of its own, another ink.
        expect(m.term.bg).toBe(m.surface);
        expect(m.term.border).toBe('rgba(0, 0, 0, 0)');
        expect(m.term.ink).not.toBe(m.esc.ink);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // (5) The card's hairlines in every placement (wave 221: one above every section but the first, where wave 219 drew one
  // after the doors only): the column (1440), the float (1100) and the phone's sheet (390, from the
  // handle), and at each placement boundary and one pixel short of it, the boundaries the decider's own constants give
  // (the desk query's width, and the window whose session pane is `OVERVIEW_COLUMN_MIN` wide).
  const deskMin = Number(/(\d+)px/.exec(DESK_QUERY)![1]);
  for (const skin of SKINS) {
    it(`(5) a hairline between every section in every placement and at each boundary (${skin})`, async () => {
      // The window that gives the column boundary: the first whole window whose pane is `OVERVIEW_COLUMN_MIN` wide. A skin's
      // left side need not be a fixed width (Refined's is not), so the estimate from one window is measured again at the
      // window it names until it holds.
      const paneAt = async (width: number): Promise<number> => {
        const probe = await openSession({ skin, theme: PHOSPHOR, width });
        try {
          return await probe.page.evaluate(() => document.querySelector<HTMLElement>('.session-pane')!.getBoundingClientRect().width);
        } finally {
          await probe.ctx.close();
        }
      };
      let columnMin = Math.ceil(OVERVIEW_COLUMN_MIN + 1440 - await paneAt(1440));
      for (let i = 0; i < 4; i += 1) {
        const pane = await paneAt(columnMin);
        const next = pane >= OVERVIEW_COLUMN_MIN && await paneAt(columnMin - 1) < OVERVIEW_COLUMN_MIN
          ? columnMin : Math.ceil(OVERVIEW_COLUMN_MIN + columnMin - pane) + (pane >= OVERVIEW_COLUMN_MIN ? -1 : 0);
        if (next === columnMin) break;
        columnMin = next;
      }
      const widths = [1440, 1100, 390, columnMin, columnMin - 1, deskMin, deskMin - 1];
      const drawn: string[] = [];
      for (const width of widths) {
        const { ctx, page, errors } = await openSession({ skin, theme: PHOSPHOR, width });
        try {
          await openCard(page);
          const placement = await page.evaluate(() => document.querySelector<HTMLElement>('.session-pane')?.dataset['overview'] ?? '?');
          const edges = await sectionEdges(page);
          const ruled = edges.filter((e) => e.top > 0).map((e) => e.section);
          // Each label is drawn on its card's own ground (the page's at a desk, the sheet's on a phone): no patch of another.
          const patches = await page.evaluate(() => {
            const card = document.querySelector<HTMLElement>('.overview:not(.overview--rail)')!;
            const ground = getComputedStyle(card).backgroundColor;
            return [...card.querySelectorAll<HTMLElement>('.insp-heading')].filter((h) => getComputedStyle(h).backgroundColor !== ground).length;
          });
          const every = edges.slice(1).map((e) => e.section);
          // At least one boundary: Overview and Session, since the fixture's PR section went (wave 232).
          const one = edges[0]?.section === 'overview' && edges.length >= 2 && JSON.stringify(ruled) === JSON.stringify(every)
            && patches === 0;
          drawn.push(`${width} ${placement}: ${one ? 'one' : JSON.stringify({ first: edges[0]?.section, ruled, patches })}`);
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }
      expect(drawn.every((d) => d.endsWith(': one')), drawn.join('; ')).toBe(true);
      // Each boundary and one pixel short of it: the column, then the float; the float at the desk's edge, then the sheet.
      const at = (width: number): string => drawn.find((d) => d.startsWith(`${width} `))?.split(':')[0] ?? '?';
      expect([at(columnMin), at(columnMin - 1), at(deskMin), at(deskMin - 1)]).toEqual([
        `${columnMin} column`, `${columnMin - 1} float`, `${deskMin} float`, `${deskMin - 1} sheet`,
      ]);
    }, 180_000);
  }
});

// ---- the conversation (desktop polish wave 228; spec 2026-12-01 §3.1, R2-B) ------------------------------------------
/** What the transcript's first view measures: the first assistant paragraph's characters on its widest full line (each
 *  character's own box, grouped by the line it sits on, the last line left out as a short one), its box's width and left
 *  edge, the assistant turn's column, the wide fixture's code block, and the opened tool output's well. */
interface Reading {
  chars: number;
  lines: number;
  proseWidth: number;
  proseLeft: number;
  column: number;
  columnLeft: number;
  code: number;
  codeScrolls: boolean;
  well: number;
  stretch: number;
  /** A markdown image's paragraph, as the renderer draws one (a paragraph holding the image's link). */
  image: number;
  pageOverflowX: boolean;
}
async function measureReading(page: Page): Promise<Reading> {
  return page.evaluate((): Reading => {
    const p = document.querySelector<HTMLElement>('.chat-item .msg-assist > p')!;
    const assist = p.closest<HTMLElement>('.msg-assist')!;
    const text = p.firstChild!;
    const s = text.textContent ?? '';
    const range = document.createRange();
    const perLine = new Map<number, string>();
    for (let i = 0; i < s.length; i += 1) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const top = Math.round(r.top);
      perLine.set(top, (perLine.get(top) ?? '') + s[i]);
    }
    // A line's characters are what it shows: the space it breaks at is not one of them.
    const counts = [...perLine.entries()].sort((a, b) => a[0] - b[0]).map(([, line]) => line.trim().length);
    const code = document.querySelector<HTMLElement>('.chat-item .msg-assist .code-block')!;
    const scroller = code.querySelector<HTMLElement>('pre') ?? code;
    const well = document.querySelector<HTMLElement>('.chat-item .tool-activity .well');
    const stretch = document.querySelector<HTMLElement>('.chat-item .tool-activity')!;
    const round = (n: number): number => Math.round(n * 100) / 100;
    // A markdown image as the renderer draws one, a paragraph holding its link (`markdown.tsx`'s `ImageLink`), placed in
    // the reply for the read and taken out again: wider than any pane, so its paragraph's width is the cap it meets.
    const figure = document.createElement('p');
    const link = document.createElement('a');
    link.className = 'msg-img-link';
    const img = document.createElement('img');
    img.className = 'msg-img';
    img.width = 2400;
    img.height = 8;
    img.alt = '';
    link.append(img);
    figure.append(link);
    assist.append(figure);
    const image = round(figure.getBoundingClientRect().width);
    figure.remove();
    return {
      chars: Math.max(...counts.slice(0, -1)),
      lines: counts.length,
      proseWidth: round(p.getBoundingClientRect().width),
      proseLeft: round(p.getBoundingClientRect().left),
      column: round(assist.getBoundingClientRect().width),
      columnLeft: round(assist.getBoundingClientRect().left),
      code: round(code.getBoundingClientRect().width),
      codeScrolls: scroller.scrollWidth > scroller.clientWidth + 1,
      well: well === null ? Number.NaN : round(well.getBoundingClientRect().width),
      stretch: round(stretch.getBoundingClientRect().width),
      image,
      pageOverflowX: document.documentElement.scrollWidth > window.innerWidth + 0.5,
    };
  });
}

describe('the conversation reads at a measure, and one call is one row (wave 228)', () => {
  const reading: Record<string, Reading> = {};
  afterAll(() => {
    const shots = shotsDir();
    if (shots !== null && Object.keys(reading).length > 0) {
      mkdirSync(shots, { recursive: true });
      writeFileSync(path.join(shots, 'reading-figures.json'), `${JSON.stringify(reading, null, 2)}\n`);
    }
  });

  // A tablet's pane (768), wider than the reading edge: the prose holds 72 to 80 characters a line from the column's left
  // edge. At a desk (1280, 1440) the prose reads the skin's chat measure again (wave 237, D-9445: 90ch Refined, 100ch
  // Instrument), 106 to 130 characters a line, or the column where that is narrower (Instrument at 1280, both skins at
  // 1440 beside the overview card's column). The code block, its 300-column line scrolling inside it, and the opened tool
  // output take the whole column.
  for (const view of SKINS.flatMap((skin) => THEMES.flatMap((theme) => [768, 1280, 1440].map((width) => ({ skin, theme, width }))))) {
    const desk = view.width >= 900;
    it(`prose at ${desk ? '106 to 130' : '72 to 80'} characters a line, code and tool output at the column (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await measureReading(page);
        reading[`${view.skin}-${view.theme}-${view.width}`] = m;
        expect(m.lines, 'not vacuous: the paragraph wraps').toBeGreaterThan(3);
        expect(m.chars, JSON.stringify(m)).toBeGreaterThanOrEqual(desk ? 106 : 72);
        expect(m.chars, JSON.stringify(m)).toBeLessThanOrEqual(desk ? 130 : 80);
        if (desk) expect(m.proseWidth, 'the prose is no wider than its column').toBeLessThanOrEqual(m.column + 1);
        else expect(m.proseWidth, 'the prose is narrower than its column').toBeLessThan(m.column - 40);
        expect(Math.abs(m.proseLeft - m.columnLeft), 'the prose starts at the column\'s left edge').toBeLessThanOrEqual(1);
        expect(Math.abs(m.code - m.column), 'the code block takes the column').toBeLessThanOrEqual(1);
        expect(m.codeScrolls, 'the wide line scrolls inside its block').toBe(true);
        // At a desk the prose may reach the column, so the well is held to the stretch less its inset (38 px measured).
        if (desk) expect(m.stretch - m.well, 'the tool output takes the stretch').toBeLessThanOrEqual(40);
        else expect(m.well, 'the tool output takes the stretch').toBeGreaterThan(m.proseWidth);
        expect(Math.abs(m.stretch - m.column), 'the stretch takes the column').toBeLessThanOrEqual(1);
        expect(Math.abs(m.image - m.column), 'an image keeps the column, as code does').toBeLessThanOrEqual(1);
        expect(m.pageOverflowX).toBe(false);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // A pane narrower than the measure: the prose fills its column, as before.
  for (const view of SKINS.flatMap((skin) => [320, 390].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(`prose fills a pane narrower than the measure (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const m = await measureReading(page);
        reading[`${view.skin}-${view.theme}-${view.width}`] = m;
        expect(m.chars).toBeLessThan(72);
        expect(Math.abs(m.proseWidth - m.column), JSON.stringify(m)).toBeLessThanOrEqual(1);
        expect(m.pageOverflowX).toBe(false);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // The fixture's one call: one row, one disclosure, its output in place once that one is opened.
  for (const view of SKINS.flatMap((skin) => THEMES.flatMap((theme) => [390, 1280].map((width) => ({ skin, theme, width }))))) {
    it(`a stretch of one call draws one disclosure row (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view);
      try {
        const stretch = await page.evaluate(() => {
          const box = document.querySelector<HTMLElement>('.chat-item .tool-activity')!;
          const row = box.querySelector<HTMLElement>('.tool-activity-row')!;
          return {
            toggles: [...box.querySelectorAll<HTMLElement>('[aria-expanded]')].map((t) => `${t.className.split(' ')[0]}=${t.getAttribute('aria-expanded')}`),
            row: (row.textContent ?? '').replace(/\s+/g, ' ').trim(),
            rowHeight: row.getBoundingClientRect().height,
          };
        });
        expect(stretch.toggles).toEqual(['tool-activity-row=true']);
        expect(stretch.row).toContain('Ran npm');
        expect(stretch.row).not.toContain('Tool activity');
        // The tap floor holds on the one row.
        expect(stretch.rowHeight).toBeGreaterThanOrEqual(44);
        expect(await page.locator('.chat-item .tool-activity').getByText('line 80: checked module-80').count()).toBeGreaterThan(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// Round 2, row R2-C (desktop polish wave 229; the spec's §3.1): the session's title is one line at every width, in both skins,
// cut with an ellipsis, the whole title on hover (`title`) and once to a screen reader. The header draws no PR door, and
// neither does the ⋯ menu, whatever the PR is: open, none, or not checked yet (the operator, 2026-12-03: nobody opens a PR by
// hand). The overview card's PR section, which showed the PR's state and opened its sheet, went in wave 232: the command
// palette opens the sheet, and the card's Landing section shows where the PR stands. The header's height in every view is
// the first describe's figure (`headHeight`), before and after.
describe('round 2, the session header: one line of title, and no PR door', () => {
  /** A workspace with no PR yet (`none`): the third PR state the header and the menu must not offer a door for. */
  const NONE_PR = fleetSession({
    ...NO_PR, id: 'project-a-ws-c', workspace: 'ws-c', name: 'ws-c',
    pr: { ...SESSION.pr!, phase: 'none', number: null, checks: null, ahead: 0 },
  });
  const HEADER_FIXTURE: AppFixture = { ...POLISH_FIXTURE, fleetFrames: [{ type: 'fleet', sessions: [SESSION, NO_PR, NONE_PR] }] };

  /** Open `id`'s session screen at `view` with the transcript loaded and the fonts ready. */
  async function openHeader(view: AppView, id: string): Promise<OpenedApp> {
    const opened = await openApp(browser!, view, HEADER_FIXTURE);
    await opened.ctx.routeWebSocket(/\/ws\/session\//, (ws) => {
      servedSocket(ws);
      const status = id === SESSION.id ? 'busy' : 'idle';
      for (const frame of [backlog(), { type: 'status', status, statusUpdatedAt: null }]) ws.send(JSON.stringify(frame));
    });
    await opened.page.goto(`${server!.origin}/s/${id}`);
    await opened.page.waitForSelector('.chat-head .keycap', { timeout: 20_000 });
    await opened.page.evaluate(async () => { await document.fonts.ready; });
    await opened.page.waitForTimeout(400);
    return opened;
  }

  for (const view of views([320, 390, 768, 1280])) {
    it(`the long title is one line, cut, whole on hover and once to a screen reader (${named(view)})`, async () => {
      const { ctx, page, errors } = await openHeader(view, SESSION.id);
      try {
        const m = await page.evaluate(() => {
          const h1 = document.querySelector<HTMLElement>('.chat-head .chat-title')!;
          const text = h1.querySelector<HTMLElement>('.chat-title-text')!;
          // Every box the title's text draws, clipped or not: one line draws them all at one top.
          const range = document.createRange();
          range.selectNodeContents(text);
          const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top));
          const cs = getComputedStyle(text);
          // The heading's drawn line: its box less its padding, which on a touch screen grows the title's hit area and not the
          // header (carry G4, desktop polish wave 231: equal padding and negative margin).
          const hs = getComputedStyle(h1);
          return {
            lines: new Set(tops).size, boxes: tops.length,
            height: h1.getBoundingClientRect().height - parseFloat(hs.paddingTop) - parseFloat(hs.paddingBottom),
            lineHeight: parseFloat(getComputedStyle(h1).lineHeight),
            style: `${cs.whiteSpace} ${cs.overflowX} ${cs.textOverflow}`, hover: text.getAttribute('title'),
            // Cut, not merely styled to be: the text is wider than the box that shows it (review fix round 1, F5).
            scroll: text.scrollWidth, client: text.clientWidth,
          };
        });
        expect(m.boxes, 'the title drew its text').toBeGreaterThan(0);
        expect(m.lines, 'the title draws on one line').toBe(1);
        expect(m.scroll, `the title is cut: its text ${m.scroll} px, its box ${m.client} px`).toBeGreaterThan(m.client);
        expect(m.height, `the heading is one line high (${m.lineHeight} px a line)`).toBeLessThan(m.lineHeight * 1.5);
        expect(m.style, 'cut with an ellipsis where it does not fit').toBe('nowrap hidden ellipsis');
        expect(m.hover, 'the whole title on hover').toBe(TITLE);
        // Once to a screen reader: the heading's accessible name (the snapshot's first line; the lines under it are the heading's
        // own content, which that name is computed from) holds the whole title exactly once, and the heading carries no
        // description to repeat it: the hover text sits on the title's own box, not on the heading.
        const snap = await page.locator('.chat-head h1').ariaSnapshot();
        const nameLine = snap.split('\n')[0] ?? '';
        expect(nameLine.split(TITLE).length - 1, snap).toBe(1);
        expect(snap, 'no description on the heading').not.toContain('/description');
        expect(await page.locator('.chat-head h1').evaluate((h) => [h.getAttribute('title'), h.getAttribute('aria-describedby')]))
          .toEqual([null, null]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  const PR_CASES = [['an open PR', SESSION.id], ['a PR not checked yet', NO_PR.id], ['no PR yet', NONE_PR.id]] as const;
  for (const view of SKINS.flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    for (const [what, id] of PR_CASES) {
      // The ⋯ menu is gone (desktop polish wave 232); its acts are the overview card's Overview rows, which hold no PR door.
      it(`no PR door in the header or among the card's Overview rows with ${what} (${named(view)})`, async () => {
        const { ctx, page, errors } = await openHeader(view, id);
        try {
          expect(await page.locator(".chat-head .keycap--pr, .chat-head [data-command='session-pr']").count()).toBe(0);
          // The control: the header drew its doors, and no More door.
          expect(await page.locator(".chat-head [data-command='open-terminal']").count()).toBe(1);
          expect(await page.locator('.chat-head .keycap--more').count()).toBe(0);
          await openCard(page);
          const rows = page.locator(".overview [data-section='overview'] [data-command]");
          await expect.poll(() => rows.count(), { timeout: 10_000 }).toBeGreaterThan(0);
          const items = await rows.evaluateAll((els) => els.map((r) => r.getAttribute('data-command')));
          expect(items, 'the Overview section drew its rows').toContain('open-history');
          expect(items).not.toContain('session-pr');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }

  for (const view of SKINS.map((skin) => ({ skin, theme: PHOSPHOR, width: 1440 }))) {
    // Wave 232 (spec §2.8, the operator's ruling of 2026-12-04): the card has no PR section; the command palette's "Open the
    // pull request" is the PR sheet's one door.
    it(`the card draws no PR section, and the palette opens the PR sheet (${named(view)})`, async () => {
      const { ctx, page, errors } = await openHeader(view, SESSION.id);
      try {
        await openCard(page);
        await page.locator(".overview [data-section='overview']").waitFor({ timeout: 10_000 });
        expect(await page.locator(".overview [data-section='pr']").count(), 'no PR section').toBe(0);
        expect(await page.locator("[data-command='session-pr']").count(), 'no PR door on the page').toBe(0);
        await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
        await page.keyboard.press('Control+k');
        const input = page.getByRole('combobox', { name: 'Command palette' });
        await input.waitFor({ timeout: 10_000 });
        await input.fill('Open the pull request');
        const option = page.getByRole('option').filter({ hasText: 'Open the pull request' }).filter({ hasNotText: 'Find runs matching' });
        await option.first().waitFor({ timeout: 10_000 });
        await option.first().click();
        await page.waitForSelector('.pr-sheet', { timeout: 10_000 });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // Review fix round 1 (F2): a touch screen has no hover, so a cut title is read whole by a tap on it. The title's box is a
  // real button: a tap (a click at a desk), Enter or Space shows the whole title, wrapped, and the next cuts it to one line
  // again, with `aria-expanded` saying which. The header is taller only while the title is open, and back to its height
  // after; the page never scrolls sideways. Another session starts cut. With `CCRC_SHOTS` it keeps a picture of the header
  // closed and open (`polish-title-<skin>-<theme>-<width>-closed.png`, `-open.png`).
  for (const view of SKINS.flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(`a tap on the cut title shows it whole, the next cuts it, and another session starts cut (${named(view)})`, async () => {
      const { ctx, page, errors } = await openHeader(view, SESSION.id);
      const shots = process.env['CCRC_SHOTS'];
      try {
        const read = () => page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const text = head.querySelector<HTMLElement>('.chat-title-text')!;
          const range = document.createRange();
          range.selectNodeContents(text);
          const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top));
          const doc = document.documentElement;
          return {
            tag: text.tagName, expanded: text.getAttribute('aria-expanded'), lines: new Set(tops).size,
            scroll: text.scrollWidth, client: text.clientWidth, head: head.getBoundingClientRect().height,
            sideways: doc.scrollWidth > doc.clientWidth,
          };
        });
        const title = page.locator('.chat-head .chat-title-text');
        // Each act waits for the state it asks for before the case reads the page: React commits the toggle after the event.
        const expanded = (to: 'true' | 'false', what: string): Promise<void> =>
          expect.poll(() => title.getAttribute('aria-expanded'), { message: what, timeout: 5_000 }).toBe(to);
        const press = async (to: 'true' | 'false', what: string): Promise<void> => {
          if (view.width < 900) await title.tap(); else await title.click();
          await expanded(to, what);
        };
        const closed = await read();
        expect(closed.tag, 'the title is a real button').toBe('BUTTON');
        expect(closed.expanded).toBe('false');
        expect(closed.lines, 'cut: one line').toBe(1);
        expect(closed.scroll, 'cut: the text is wider than its box').toBeGreaterThan(closed.client);
        if (shots !== undefined) {
          mkdirSync(shots, { recursive: true });
          await page.locator('.chat-head').screenshot({ path: path.join(shots, `polish-title-${view.skin}-${view.theme}-${view.width}-closed.png`) });
        }

        await press('true', 'a tap opens it');
        const open = await read();
        expect(open.lines, 'open: the whole title, wrapped').toBeGreaterThan(1);
        expect(open.scroll, 'open: nothing of it is cut').toBeLessThanOrEqual(open.client);
        expect(open.head, 'the header grows while the title is open').toBeGreaterThan(closed.head);
        expect(open.sideways, 'no sideways scroll').toBe(false);
        if (shots !== undefined) {
          await page.locator('.chat-head').screenshot({ path: path.join(shots, `polish-title-${view.skin}-${view.theme}-${view.width}-open.png`) });
        }

        await press('false', 'the next tap cuts it');
        const again = await read();
        expect(again.lines).toBe(1);
        expect(again.head, 'and the header is its closed height again').toBeCloseTo(closed.head, 1);

        // The keyboard: Enter opens it, Space cuts it again.
        await title.focus();
        await page.keyboard.press('Enter');
        await expanded('true', 'Enter opens it');
        await page.keyboard.press(' ');
        await expanded('false', 'Space cuts it');

        // Open, then another session, then back: each starts cut.
        await press('true', 'a tap opens it again');
        const go = (id: string): Promise<void> => page.evaluate((to) => {
          history.pushState(null, '', `/s/${to}`);
          dispatchEvent(new PopStateEvent('popstate'));
        }, id);
        await go(NONE_PR.id);
        await page.waitForFunction(() => document.querySelector('.chat-head .chat-title-text')?.getAttribute('title') === 'ws-c');
        expect(await title.getAttribute('aria-expanded'), 'another session starts cut').toBe('false');
        await go(SESSION.id);
        await page.waitForFunction((t) => document.querySelector('.chat-head .chat-title-text')?.getAttribute('title') === t, TITLE);
        expect(await title.getAttribute('aria-expanded'), 'and so does the first, back again').toBe('false');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
