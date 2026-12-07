// The Throne Room, the Overlord's place, in a real Chrome over the production build (Overlord W1 home B, Tasks 4 to 6; plan
// Global Constraints, "Phone first"; review 3998 F1 and F2; Overlord wave 299, where the place became the Overlord's session and
// Start, Open, Rebind, Restart and the ladder moved to Settings › The Overlord, whose own browser file measures them now, "Rebind
// anyway" included). The place is drawn only under `overlord-v1`, so every fixture names the word on `/health` and answers every
// read the place makes: the designation, the ladder (one latch that holds the rung, one condition), the readiness word, the
// portfolio (two programmes), the pools' runway, the accounts, Waiting on you and the programmes read, and the authority guard's
// state.
//
// FIVE STATES OF THE OVERLORD, through one sweep, so every line the place can draw is drawn and measured:
// - `bound`: a bound Overlord whose word is ready, with a latch that holds the rung (its line and link);
// - `restartable`: a bound one whose word is dead with `restartable: true`;
// - `none`: no designation (the sentence that links to where Start lives);
// - `failed-start`: no binding and a failed last attempt (its outcome and the same link);
// - `pending`: an attempt pending its first start.
// In every state the header draws Pause and the gear, and the place draws no Start, Open, Rebind, Restart, rung or Clear.
//
// At 320, 360, 390, 768, 899 and 1280 px, in both skins and in the light and the dark palette (the dark palette's id is
// `PHOSPHOR`; each case asserts the theme the page stamped, so a name the app does not keep can never pass as dark):
// - nothing scrolls sideways, and the page throws nothing;
// - every control of the place is at least 44 px tall and 44 px wide at every phone width (a radio or a checkbox is measured
//   by its label, the hit area; a link inside a sentence is exempt, WCAG 2.2 SC 2.5.8, and is measured inside the page only);
// - the readiness word's status label is drawn in every state, with the state's own word (home C's carried 4b), and reads at
//   4.5:1 or better on the ground drawn behind it, measured in the page; the settle waits for the word itself;
// - THE RAIL OR THE PANEL: at 320, 360, 390 and 768 px the report parts are a panel above the chat, with its toggle at the tap
//   floor; at 1280 px they are a rail beside the chat, with no toggle; at 899 px the shape follows the place's own width against
//   the 52rem threshold (`overlord.css`), which a phone layout of that width passes.
// At 390 px: the panel folds, the fold survives a reload of the page (the device remembers it), and at 1280 px the same stored
// fold leaves the rail open.
// At 320 and 360 px: the portfolio strip's rank control reorders the strip with no sideways scroll, and it is reachable and
// usable by keyboard alone (Tab to a Move button, Enter).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overlord-place.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { LOAD_LINES } from '../../shared/loadLines';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const NOW = Date.now();
const NOW_S = Math.floor(NOW / 1000);

const entry = (slug: string, title: string, position: number) => ({
  slug, title, rank: { position, cls: 'standard', fixedDate: null }, cls: 'standard',
  wip: { working: 1, waiting: 0, queued: 1 }, closedWaves: { days7: 2, days28: 5 },
  cycle: { n: 0, medianMs: null, p85Ms: null }, cycleUnmeasured: 0, oldestOpenMs: 3_600_000, oldestOpenUnmeasured: 0,
  reviewRounds: { rounds: 1, waves: 2 }, ended28: { done: 4, failed: 0, neverStarted: 0 }, waitingOnOperatorMs28: 0,
  itemsUnmeasured: 0, asksUnmeasured: 0, blocking: { items: [], asks: 0 },
});
const crossing = { kind: 'at', atS: NOW_S + 86_400 } as const;

/** Pool names as long as the name rule allows (`POOL_NAME_RE`, 32 characters): the account boxes must wrap, not push the page
 *  sideways. A longer name reads as malformed and is never drawn, so the case would measure nothing. */
const LONG_POOLS = ['pool-a-long-running-programmes-1', 'pool-b-reviews-and-quick-fixes-2'] as const;

const ROW = {
  bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
};
const READY = { word: 'ready', since: NOW - 1_800_000, why: null, until: null, questionsGo: 'operator', restartable: false, strandCause: null };

type BodyState = 'bound' | 'restartable' | 'none' | 'failed-start' | 'pending';
const DESIGNATIONS: Readonly<Record<BodyState, unknown>> = {
  bound: ROW,
  restartable: ROW,
  none: null,
  'failed-start': { ...ROW, bound: null, lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'create-failed', at: NOW - 600_000 } },
  pending: {
    ...ROW, bound: null,
    pending: { sessionId: 'lane-a-overlord', kind: 'designate', deadlineAt: NOW + 600_000, since: NOW - 30_000, actor: 'operator', generation: null },
  },
};
const READINESS: Readonly<Record<BodyState, unknown>> = {
  bound: READY,
  restartable: { ...READY, word: 'dead', why: 'it measures dead', restartable: true },
  none: { ...READY, word: 'absent', since: 0 },
  'failed-start': { ...READY, word: 'absent', since: 0 },
  pending: { ...READY, word: 'absent', since: 0 },
};
/** The readiness word each state's label reads (home C's carried 4b): asserted in every state, so a state that loses its label,
 *  or draws another state's word, is red rather than measured as nothing. */
const WORD: Readonly<Record<BodyState, string>> = {
  bound: 'ready', restartable: 'dead', none: 'absent', 'failed-start': 'absent', pending: 'absent',
};
/** What each state must draw before it is measured: the header's Pause and gear in every one, and each state's own line. */
const HEAD = ['[data-throne-head] .ovl-pause button', '[data-throne-head] [data-throne-settings]'] as const;
const DRAWS: Readonly<Record<BodyState, readonly string[]>> = {
  bound: [...HEAD, '[data-latch-hold="unwitnessed-third"] a[href]'],
  // Review 4713 C: a dead, restartable Overlord says so under the header, with a link to where Restart lives.
  restartable: [...HEAD, '[data-throne-stopped="restart"] a[href]'],
  none: [...HEAD, '[data-throne-start-note="none"] a[href]'],
  'failed-start': [...HEAD, '[data-throne-start-note="failed"] a[href]'],
  pending: [...HEAD],
};

/** A long conversation for the chat's read: `n` operator messages, each long enough to wrap on a phone, so the thread fills its
 *  own scroller and the composer's place is measured under a full thread, not an empty one. */
function longThread(n: number): unknown {
  const text = `${'A message long enough to wrap several times on a phone, with words of ordinary length. '.repeat(3)}`;
  const entries = Array.from({ length: n }, (_, k) => {
    const at = NOW - 3_000_000 + k * 1_000;
    return {
      kind: 'message',
      row: {
        id: k + 1, at, term: 1, state: 'settled', text, cut: false, sha256: 'a'.repeat(64), queuedAt: at, deliveredAt: at, pickedUpAt: at,
        settledAt: at, settledBy: 'acknowledge', spentAt: null, offRecord: false,
      },
      ticks: { lit: { recorded: true, delivery: true, 'picked-up': true, settled: true }, delivery: 'delivered', settledBy: 'acknowledge', unknown: false },
    };
  });
  return {
    v: 1, designation: 'designated', sessionId: 'lane-a-overlord', term: 1, entries,
    messages: { kind: 'read', value: { more: false } }, generations: { kind: 'read', value: { count: 1 } }, readiness: { kind: 'read', value: { oldest: null } },
    replies: { kind: 'read', value: { more: false } }, older: null,
  };
}

function fixtureFor(state: BodyState): AppFixture {
  return {
    fleetFrames: [{ type: 'fleet', sessions: [fleetSession({ id: 'lane-a-overlord', project: 'overlord', bucket: 'idle' })] }],
    api: {
      '/health': { ok: true, build: null, caps: ['overlord-v1'] },
      '/api/overlord/designation': { ok: true, designation: DESIGNATIONS[state] },
      '/api/overlord/ladder': {
        ok: true, operatorRung: 'chat', operatorRungSource: 'set', effectiveRung: 'chat',
        binding: [{ cause: 'unwitnessed-third', kind: 'latch', cap: 'advise', reading: 'standing', known: true }],
        latches: [{ cause: 'unwitnessed-third', cap: 'advise', raisedAt: NOW - 600_000, detail: '', known: true, narrowing: { state: 'done' } }],
        conditions: [{ cause: 'shared-user', reading: 'standing', effect: { kind: 'cap', cap: 'advise' } }],
        readBy: [], lastChange: null,
        rungs: [
          { rung: 'off', available: true, needs: null }, { rung: 'chat', available: true, needs: null },
          { rung: 'advise', available: false, needs: 'overlord-route-v1' }, { rung: 'full', available: false, needs: 'overlord-answer-v1' },
        ],
      },
      '/api/overlord/readiness': READINESS[state],
      '/api/overlord/restore': { ok: true, authority: { kind: 'coherent' } },
      '/api/accounts': {
        accounts: [], projected: null,
        roster: [
          { id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: LONG_POOLS[0], homeAble: true, hidden: false },
          { id: 'lane-b', label: 'lane-b', hue: 'violet', pool: LONG_POOLS[1], homeAble: true, hidden: false },
        ],
      },
      '/api/portfolio': { ok: true, portfolio: { at: NOW, revision: 3, programmes: [entry('prog-a', 'Programme A', 1), entry('prog-b', 'Programme B', 2)] } },
      '/api/pools/runway': {
        ok: true, nowS: NOW_S,
        pools: [
          { pool: 'pool-a', runway: { out: crossing, lines: Object.fromEntries(LOAD_LINES.map((l) => [l, crossing])), earliestReset: { kind: 'none-exhausted' } } },
          { pool: null, runway: { out: { kind: 'unmeasured', why: 'thin' }, lines: Object.fromEntries(LOAD_LINES.map((l) => [l, { kind: 'unmeasured', why: 'thin' }])), earliestReset: { kind: 'unmeasured', why: 'no-sample' } } },
        ],
      },
      '/api/waiting': { ok: true, waiting: { items: [], approvals: [] } },
      '/api/programmes': { programmes: [], closedToday: { operator: 1, sweep: 0, coordinator: 0 }, appliedSince: NOW - 86_400_000 },
    },
  };
}

const SKINS = [REFINED, INSTRUMENT] as const;
/** A phone's bottom inset (a home indicator's height), set on the shell for review 4725 F3's case. */
const INSET_PX = 34;
const WIDTHS = [320, 360, 390, 768, 899, 1280] as const;
/** The widths whose shape the brief pins: a panel below the threshold, a rail above it. 899 px follows the place's width. */
const SHAPE: Readonly<Partial<Record<(typeof WIDTHS)[number], 'panel' | 'rail'>>> = { 320: 'panel', 360: 'panel', 390: 'panel', 768: 'panel', 1280: 'rail' };
/** The threshold, in px, the stylesheet's container query names (52rem at the 16 px root). */
const RAIL_FROM_PX = 52 * 16;
/** The light palette and the dark one, by the ids the app keeps (`@overlord/ui`'s `THEMES`): `PHOSPHOR` is the dark palette. */
const PALETTES = ['light', PHOSPHOR] as const;
const STATES: readonly BodyState[] = ['bound', 'restartable', 'none', 'failed-start', 'pending'];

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

/** What the page measures, in the page: every visible control of the place with its box, the readiness label's contrast on
 *  the nearest opaque ground behind it, and the theme the page stamped (`PHOSPHOR` is applied by removing `data-theme`). */
const measure = (phosphor: string): {
  controls: { name: string; w: number; h: number; left: number; right: number; inline: boolean }[]; vw: number;
  label: { text: string; ratio: number } | null; theme: string; moved: number;
  shape: { place: number; reports: DOMRect; chat: DOMRect; toggle: { w: number; h: number } | null };
} => {
  const rgb = (s: string): number[] => {
    const v = (s.match(/[\d.]+/g) ?? []).map(Number);
    return s.startsWith('color(') ? v.map((n) => n * 255) : v;
  };
  const lum = ([r, g, b]: number[]): number => {
    const ch = (v: number): number => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * ch(r!) + 0.7152 * ch(g!) + 0.0722 * ch(b!);
  };
  const ratio = (el: Element): number => {
    const k = getComputedStyle(el);
    let bg = k.backgroundColor;
    for (let n: Element | null = el; n !== null && /rgba\(.*,\s*0\)$|transparent/.test(bg); n = n.parentElement) bg = getComputedStyle(n).backgroundColor;
    const [a, b] = [lum(rgb(k.color)), lum(rgb(bg))].sort((x, y) => y - x);
    return (a! + 0.05) / (b! + 0.05);
  };
  const place = document.querySelector('[data-overlord-place]')!;
  const controls = [...place.querySelectorAll<HTMLElement>('button, select, input, a[href]')]
    .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
    .map((el) => {
      // A native checkbox or radio sits inside its label, which is the tap target: measure the label.
      const target = (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) ? (el.closest('label') ?? el) : el;
      const box = target.getBoundingClientRect();
      return {
        name: el.getAttribute('aria-label') ?? target.textContent?.trim() ?? el.tagName, w: box.width, h: box.height, left: box.left, right: box.right,
        // A link inside a sentence (a note's link to Settings) is exempt from the tap floor (WCAG 2.2 SC 2.5.8).
        inline: el.closest('.ov-throne-note') !== null,
      };
    });
  // The place's own label: the one-line form beside the Fleet's BuildLine carries the same hook, and comes first in the document
  // at every width, because the fleet column is mounted at every width and only CSS hides it on a phone.
  const word = place.querySelector('[data-readiness-word]');
  const toggle = place.querySelector<HTMLElement>('[data-throne-reports-toggle]');
  const tbox = toggle !== null && toggle.getClientRects().length > 0 ? toggle.getBoundingClientRect() : null;
  return {
    controls,
    vw: document.documentElement.clientWidth,
    label: word === null ? null : { text: word.textContent ?? '', ratio: ratio(word) },
    theme: document.documentElement.getAttribute('data-theme') ?? phosphor,
    moved: place.querySelectorAll('[data-overlord-control], [data-overlord-start-form], [data-ladder-part], [data-rung]').length,
    shape: {
      place: place.getBoundingClientRect().width,
      reports: place.querySelector('[data-throne-reports]')!.getBoundingClientRect().toJSON() as DOMRect,
      chat: place.querySelector('.ov-throne-chat')!.getBoundingClientRect().toJSON() as DOMRect,
      toggle: tbox === null ? null : { w: tbox.width, h: tbox.height },
    },
  };
};

const sideways = (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth;

async function settle(page: Page, drawn: readonly string[]): Promise<void> {
  await page.waitForSelector('[data-overlord-place] [data-readiness-part]', { timeout: 20_000 });
  // The readiness word itself, not only its part (carried 4b): the part draws "Loading…" before the read lands.
  await page.waitForFunction(() => (document.querySelector('[data-overlord-place] [data-readiness-word]')?.textContent ?? '') !== '',
    undefined, { timeout: 20_000 });
  // Attached, not visible: on a phone the report panel may be folded (review 4713 D), and its rows are drawn inside it.
  await page.waitForSelector('[data-overlord-place] [data-portfolio-row]', { state: 'attached', timeout: 20_000 });
  for (const sel of drawn) await page.waitForSelector(`[data-overlord-place] ${sel}`, { timeout: 20_000 });
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.waitForTimeout(250); // the first paint's transitions settle
}

/** `reports: 'open'` (the sweeps') opens the panel by the device's stored choice before the page loads, so the report parts are
 *  drawn and measured at every width; `'device'` leaves the device's default, folded (review 4713 D). */
async function open(skin: string, theme: string, width: number, state: BodyState = 'bound', reports: 'open' | 'device' = 'open') {
  const opened = await openApp(browser!, { skin, theme, width }, fixtureFor(state));
  if (reports === 'open') await opened.page.addInitScript(() => { window.localStorage.setItem('ccrc:overlord-reports:v1', 'open'); });
  await opened.page.goto(server!.origin + '/overlord');
  await settle(opened.page, DRAWS[state]);
  return opened;
}

/** The checks every case makes, at its width: the stamped theme, no sideways scroll, the tap floor on a phone, the label. */
async function check(page: Page, theme: string, width: number, errors: readonly unknown[]): Promise<void> {
  expect(await page.evaluate(() => location.pathname)).toBe('/overlord');
  expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
  const m = await page.evaluate(measure, PHOSPHOR);
  expect(m.theme, 'the palette the page stamped is the one asked for').toBe(theme);
  expect(m.controls.length, 'the place draws its controls').toBeGreaterThanOrEqual(4);
  expect(m.moved, 'no Start, Open, Rebind, Restart, rung or Clear on the place (they are in Settings)').toBe(0);
  // Inside the page too: an overflow inside a clipped scroller widens no document, so the page-level check above cannot see it.
  for (const c of m.controls) {
    expect(c.left, `"${c.name}" starts inside the page`).toBeGreaterThanOrEqual(0);
    expect(c.right, `"${c.name}" ends inside the page`).toBeLessThanOrEqual(m.vw + 0.5);
  }
  if (width < 900) {
    for (const c of m.controls.filter((x) => !x.inline)) {
      expect(c.h, `"${c.name}" is at the tap floor`).toBeGreaterThanOrEqual(44);
      expect(c.w, `"${c.name}" is at the tap floor`).toBeGreaterThanOrEqual(44);
    }
  }
  // The rail or the panel (wave 299): the shape the brief pins at its widths, and the place's own width's at the others.
  const s = m.shape;
  const shape = SHAPE[width as keyof typeof SHAPE] ?? (s.place >= RAIL_FROM_PX ? 'rail' : 'panel');
  expect(s.place >= RAIL_FROM_PX ? 'rail' : 'panel', `the place is ${Math.round(s.place)} px wide`).toBe(shape);
  if (shape === 'rail') {
    expect(s.toggle, 'a rail draws no toggle').toBeNull();
    expect(s.reports.left, 'the rail sits beside the chat, to its right').toBeGreaterThanOrEqual(s.chat.right - 0.5);
    expect(s.reports.top, 'the rail starts level with the chat').toBeLessThanOrEqual(s.chat.top + 0.5);
    expect(s.chat.width, 'the chat keeps the larger share').toBeGreaterThan(s.reports.width);
  } else {
    expect(s.toggle, 'a panel draws its toggle').not.toBeNull();
    expect(s.toggle!.h, 'the toggle is at the tap floor').toBeGreaterThanOrEqual(44);
    expect(s.reports.bottom, 'the panel sits above the chat').toBeLessThanOrEqual(s.chat.top + 0.5);
  }
  // The label is drawn in every state (carried 4b), so its contrast is measured in every one, never skipped.
  expect(m.label, 'the readiness label is drawn').not.toBeNull();
  expect(m.label!.ratio, `the readiness label "${m.label!.text}"`).toBeGreaterThanOrEqual(4.5);
  expect(errors).toEqual([]);
}

describe.each(SKINS)('the Overlord place in %s', (skin) => {
  for (const state of STATES) {
    for (const theme of PALETTES) {
      for (const width of WIDTHS) {
        it(`${state}, at ${width} (${theme}): no sideways scroll, no page error, 44 px controls on a phone, the readiness label at 4.5:1`, async () => {
          const { ctx, page, errors } = await open(skin, theme, width, state);
          try {
            const shots = process.env['CCRC_SHOTS'];
            if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/overlord-place-${skin}-${state}-${theme}-${width}.png`, fullPage: true });
            // Every state draws its readiness word, by the text its read answers (carried 4b).
            expect((await page.evaluate(measure, PHOSPHOR)).label?.text, `${state} draws its readiness word`).toBe(WORD[state]);
            await check(page, theme, width, errors);
          } finally {
            await ctx.close();
          }
        }, 60_000);
      }
    }
  }
});

describe.each(SKINS)('the report panel\'s fold in %s', (skin) => {
  const shown = (): boolean => {
    const body = document.querySelector('[data-throne-reports-body]');
    return body !== null && body.getClientRects().length > 0;
  };
  /** The open panel's scroller (review 4713 D): its height against the viewport's, and whether it scrolls inside itself. */
  const cap = (): { h: number; vh: number; overflowY: string } => {
    const body = document.querySelector<HTMLElement>('[data-throne-reports-body]')!;
    return { h: body.getBoundingClientRect().height, vh: window.innerHeight, overflowY: getComputedStyle(body).overflowY };
  };
  it('at 390: the panel starts folded, opens inside a height cap, the device keeps the choice across a reload, and at 1280 the rail is open whatever it is', async () => {
    const { ctx, page, errors } = await open(skin, 'light', 390, 'bound', 'device');
    try {
      expect(await page.evaluate(shown), 'folded by default: the chat comes first').toBe(false);
      await page.click('[data-throne-reports-toggle]');
      expect(await page.evaluate(shown), 'open').toBe(true);
      expect(await page.getAttribute('[data-throne-reports-toggle]', 'aria-expanded')).toBe('true');
      const c = await page.evaluate(cap);
      expect(c.overflowY, 'the open panel scrolls inside itself').toBe('auto');
      expect(c.h, 'the open panel stays within its cap, 40% of the viewport').toBeLessThanOrEqual(c.vh * 0.4 + 0.5);
      await page.reload();
      await page.waitForSelector('[data-overlord-place] [data-throne-reports-toggle]', { timeout: 20_000 });
      expect(await page.evaluate(shown), 'the choice survives a reload').toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll, open').toBe(0);
      await page.click('[data-throne-reports-toggle]');
      expect(await page.evaluate(shown), 'folded again').toBe(false);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.waitForFunction(() => {
        const t = document.querySelector('[data-throne-reports-toggle]');
        return t !== null && t.getClientRects().length === 0;
      }, undefined, { timeout: 20_000 });
      expect(await page.evaluate(shown), 'the rail is open whatever the panel\'s fold').toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

/** Two animation frames: a late layout change (the header or a note arriving) is re-measured by the place's observer in the frame
 *  after it, so a read of the boxes waits for that frame (review 4741 F4: under load, an unsettled read saw the chat at its
 *  defaults). */
function twoFrames() {
  return new Promise<void>((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
}

/** The chat's boxes on the first screen: the composer and its input, the thread and its newest entry, where the first screen
 *  ends (the phone bar's top below 900 px, else the window's foot), and how far the page and the shell's pane are scrolled. */
function chatFirst() {
  const composer = document.querySelector('[data-overlord-place] .oc-composer')!.getBoundingClientRect();
  const input = document.querySelector('[data-overlord-place] .oc-composer textarea')!.getBoundingClientRect();
  const thread = document.querySelector<HTMLElement>('[data-overlord-place] .oc-thread')!;
  const box = thread.getBoundingClientRect();
  const last = thread.lastElementChild!.getBoundingClientRect();
  const bar = document.querySelector('.shell-phone-nav');
  const foot = bar !== null && bar.getClientRects().length > 0 ? bar.getBoundingClientRect().top : window.innerHeight;
  // The inset the shell resolves (`--safe-bottom`, the bar included), read off a probe on the place.
  const probe = document.createElement('div');
  probe.style.height = 'var(--safe-bottom, 0px)';
  document.querySelector('[data-overlord-place]')!.append(probe);
  const safeBottom = probe.getBoundingClientRect().height;
  probe.remove();
  // The foot of the box that scrolls the place: the shell's detail pane on a desk (a skin may draw a strip under it), the window
  // on a phone.
  const pane = document.querySelector('.shell-detail');
  const paneScrolls = pane !== null && ['auto', 'scroll'].includes(getComputedStyle(pane).overflowY);
  const portBottom = paneScrolls ? pane.getBoundingClientRect().bottom : window.innerHeight;
  return {
    top: composer.top, bottom: composer.bottom, inputBottom: input.bottom, foot, safeBottom, portBottom,
    scrollY: window.scrollY + (document.querySelector('.shell-detail')?.scrollTop ?? 0),
    threadScrolls: thread.scrollHeight > thread.clientHeight, threadTop: box.top, threadBottom: box.bottom, lastBottom: last.bottom,
  };
}

// Review 4713 D, taken by the coordinator: the session is the chat. Under a long thread, on a device that never chose, the composer
// is on the first screen at a phone's width and a desk's, with no scroll of the page. Review 4725 F2 and F3: the chat is sized to
// the first screen, so the thread's foot stops above the composer, and a device's bottom inset is counted once.
describe.each(SKINS)('the chat comes first in %s', (skin) => {
  for (const width of [390, 1280] as const) {
    it(`at ${width}: a long thread, and the composer is on the first screen without scrolling`, async () => {
      const fixture = fixtureFor('bound');
      const opened = await openApp(browser!, { skin, theme: 'light', width }, { ...fixture, api: { ...fixture.api, '/api/overlord/chat': longThread(24) } });
      const { ctx, page, errors } = opened;
      try {
        await page.goto(server!.origin + '/overlord');
        await page.waitForSelector('[data-overlord-place] .oc-chat .oc-msg', { timeout: 20_000 });
        await page.waitForSelector('[data-overlord-place] .oc-composer textarea', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        await page.evaluate(twoFrames);
        const m = await page.evaluate(chatFirst);
        expect(m.threadScrolls, 'the thread is long enough to fill its scroller').toBe(true);
        expect(m.scrollY, 'the page is not scrolled').toBe(0);
        expect(m.top, 'the composer starts on the first screen').toBeGreaterThanOrEqual(0);
        expect(m.bottom, 'the composer ends on the first screen, above the phone bar').toBeLessThanOrEqual(m.foot + 0.5);
        // Review 4725 F2: the chat is sized, never drawn over. The thread ends where the composer starts, and its newest message
        // sits just above the input, on screen.
        expect(m.threadBottom, 'the thread\'s box ends at or above the composer').toBeLessThanOrEqual(m.top + 0.5);
        expect(m.lastBottom, 'the newest message ends at or above the composer').toBeLessThanOrEqual(m.top + 0.5);
        expect(m.lastBottom, 'the newest message is on screen, inside the thread').toBeGreaterThan(m.threadTop);
        expect(m.top - m.lastBottom, 'the newest message sits just above the input').toBeLessThanOrEqual(48);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`at ${width}: a line that appears above the chat after load keeps the newest message on screen above the composer`, async () => {
      const fixture = fixtureFor('bound');
      const opened = await openApp(browser!, { skin, theme: 'light', width }, { ...fixture, api: { ...fixture.api, '/api/overlord/chat': longThread(24) } });
      const { ctx, page, errors } = opened;
      try {
        await page.goto(server!.origin + '/overlord');
        await page.waitForSelector('[data-overlord-place] .oc-chat .oc-msg', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        // A line under the header arrives late (a latch, a stopped Overlord, a banner): the chat starts lower and is shorter. 60 px
        // leaves the chat above its 12rem floor at a phone's 844 px, so the composer stays on the first screen.
        await page.evaluate(() => new Promise((r) => {
          const line = document.createElement('p');
          line.style.height = '60px';
          line.style.margin = '0';
          document.querySelector('[data-throne-slot="notes"]')!.append(line);
          requestAnimationFrame(() => requestAnimationFrame(r));
        }));
        const m = await page.evaluate(chatFirst);
        expect(m.lastBottom, 'the newest message ends at or above the composer').toBeLessThanOrEqual(m.top + 0.5);
        expect(m.lastBottom, 'the newest message is on screen, inside the thread').toBeGreaterThan(m.threadTop);
        expect(m.bottom, 'the composer is still on the first screen').toBeLessThanOrEqual(m.foot + 0.5);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`at ${width}: a bottom inset of ${INSET_PX} px is counted once: the composer ends at its foot, with no band under its input`, async () => {
      const fixture = fixtureFor('bound');
      const opened = await openApp(browser!, { skin, theme: 'light', width }, { ...fixture, api: { ...fixture.api, '/api/overlord/chat': longThread(24) } });
      const { ctx, page, errors } = opened;
      try {
        await page.goto(server!.origin + '/overlord');
        await page.waitForSelector('[data-overlord-place] .oc-composer textarea', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        await page.evaluate(twoFrames);
        const plain = await page.evaluate(chatFirst);
        // A device inset from the first paint, as the shell would resolve it (`--safe-bottom`: the inset, plus the phone bar while
        // it is mounted). The phone bar keeps its place, so the first screen now ends the inset above it.
        await ctx.addInitScript((css) => {
          document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = css;
            document.head.append(style);
          });
        }, `.app-shell { --safe-bottom: calc(${INSET_PX}px + var(--phone-bar-h, 0px)) !important; }`);
        await page.reload();
        await page.waitForSelector('[data-overlord-place] .oc-composer textarea', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        await page.evaluate(twoFrames);
        const inset = await page.evaluate(chatFirst);
        expect(inset.safeBottom - plain.safeBottom, 'the inset is applied').toBeCloseTo(INSET_PX, 0);
        expect(inset.bottom, 'the composer ends at the inset\'s foot').toBeLessThanOrEqual(inset.portBottom - inset.safeBottom + 0.5);
        expect(inset.bottom, 'and not above it: no band under the chat').toBeGreaterThanOrEqual(inset.portBottom - inset.safeBottom - 1);
        expect(inset.bottom - inset.inputBottom, 'no band under the input: its gap is the composer\'s own, as without the inset')
          .toBeCloseTo(plain.bottom - plain.inputBottom, 0);
        expect(inset.lastBottom, 'the newest message still ends above the composer').toBeLessThanOrEqual(inset.top + 0.5);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }

  // Review 4741 F1: on a desk the place scrolls inside the shell's detail pane, a grid row under the accounts strip, and the strip
  // changes height on its own (Show more, telemetry arriving, a banner) while the window and the place do not. The chat is sized
  // from the pane's height, so the pane is observed too: 60 px more strip, and the composer still ends at the pane's foot.
  it('at 1280: the pane shrinks after load (the accounts strip grows 60 px) and the composer still ends at its foot', async () => {
    const fixture = fixtureFor('bound');
    const opened = await openApp(browser!, { skin, theme: 'light', width: 1280 }, { ...fixture, api: { ...fixture.api, '/api/overlord/chat': longThread(24) } });
    const { ctx, page, errors } = opened;
    try {
      await page.goto(server!.origin + '/overlord');
      await page.waitForSelector('[data-overlord-place] .oc-composer textarea', { timeout: 20_000 });
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.evaluate(twoFrames);
      const before = await page.evaluate(chatFirst);
      await page.evaluate(() => {
        const strip = document.querySelector<HTMLElement>('.shell-accounts')!;
        strip.style.paddingTop = `${parseFloat(getComputedStyle(strip).paddingTop) + 60}px`;
      });
      await page.evaluate(twoFrames);
      const after = await page.evaluate(chatFirst);
      expect(after.threadTop - before.threadTop, 'the strip grew: the pane, and the chat in it, start 60 px lower').toBeCloseTo(60, 0);
      expect(after.bottom, 'the composer ends at the pane\'s foot, not below it').toBeLessThanOrEqual(after.portBottom - after.safeBottom + 0.5);
      expect(after.bottom, 'and not above it').toBeGreaterThanOrEqual(after.portBottom - after.safeBottom - 1);
      expect(after.scrollY, 'the pane is not scrolled').toBe(0);
      expect(after.lastBottom, 'the newest message still ends above the composer').toBeLessThanOrEqual(after.top + 0.5);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Auto-start PR 4, Task 13: the start line with Try again on a stopped lane, and the consent's prompt with its confirm. The
// designation answer carries the consent beside the row; the readiness word carries the lane's cause (`start`); the Shadow lanes
// card's read is answered with three lanes in shadow and no baseline, so the confirm lists all three and says the baseline wait.
const CONSENT_POOLS = { pools: ['pool-a'], untagged: false };
const CONSENT_PROPOSAL = { model: 'opus', accountPools: CONSENT_POOLS };
const LANE_ARM_READ = {
  lanes: ['continuity', 'launch-profile', 'anchor-slot'].map((lane) => ({ lane, stored: 'shadow', detail: null, live: false, updatedAt: null, imported: null, marker: null })),
  quizBaseline: { baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' } },
};
type StartState = 'stopped' | 'prompt';
function startFixture(state: StartState): AppFixture {
  const base = fixtureFor(state === 'stopped' ? 'failed-start' : 'none');
  const consent = state === 'stopped'
    ? { read: { word: 'on', values: { model: 'opus', accountPools: CONSENT_POOLS, lanes: [] }, tryAgainPending: false }, proposal: CONSENT_PROPOSAL, startsWith: null }
    : { read: { word: 'unconfirmed', why: 'never' }, proposal: CONSENT_PROPOSAL, startsWith: { ...CONSENT_PROPOSAL, from: 'proposal' } };
  return {
    ...base,
    api: {
      ...base.api,
      '/api/overlord/designation': { ok: true, designation: DESIGNATIONS[state === 'stopped' ? 'failed-start' : 'none'], consent },
      '/api/overlord/readiness': {
        ...(READINESS.none as object),
        ...(state === 'stopped' ? { start: { cause: 'failed', gate: null, until: null, stop: 'third' } } : {}),
      },
      '/api/coord/lane-arm': LANE_ARM_READ,
    },
  };
}

describe.each(SKINS)('the start line and the consent prompt in %s', (skin) => {
  for (const width of [390, 1280] as const) {
    it(`at ${width}: a stopped lane draws the line and Try again (44 px on a phone), and a tap posts {tryAgain:true}`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: 'light', width }, startFixture('stopped'));
      try {
        await page.goto(server!.origin + '/overlord');
        await page.waitForSelector('[data-throne-start-line="failed"] [data-start-line-control="try-again"]', { timeout: 20_000 });
        const line = await page.$eval('[data-throne-start-line]', (el) => el.textContent ?? '');
        expect(line).toContain('Could not start');
        expect(line).toContain('Stopped after three failed starts in a row.');
        expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
        const box = await page.$eval('[data-start-line-control="try-again"]', (el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, right: b.right }; });
        expect(box.right, 'Try again ends inside the page').toBeLessThanOrEqual(width + 0.5);
        if (width < 900) { expect(box.h).toBeGreaterThanOrEqual(44); expect(box.w).toBeGreaterThanOrEqual(44); }
        const posted = page.waitForRequest((r) => r.url().endsWith('/api/overlord/auto-start') && r.method() === 'POST', { timeout: 20_000 });
        await page.click('[data-start-line-control="try-again"]');
        expect((await posted).postDataJSON()).toEqual({ tryAgain: true });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`at ${width}: the unconfirmed consent draws the prompt with its lanes and baseline wait, and Confirm posts on`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: 'light', width }, startFixture('prompt'));
      try {
        await page.goto(server!.origin + '/overlord');
        await page.waitForSelector('[data-throne-consent-prompt] [data-consent-control="confirm"]', { timeout: 20_000 });
        await page.waitForSelector('[data-throne-consent-prompt] [data-consent-baseline-wait="slot"]', { timeout: 20_000 });
        expect(await page.$$eval('[data-throne-consent-prompt] [data-consent-lane]', (ls) => ls.map((l) => l.getAttribute('data-consent-lane')))).toEqual(
          ['continuity', 'launch-profile', 'anchor-slot']);
        expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
        const boxes = await page.$$eval('[data-throne-consent-prompt] button, [data-throne-consent-prompt] label', (els) => els.map((el) => {
          const b = el.getBoundingClientRect();
          return { name: el.textContent?.trim() ?? '', w: b.width, h: b.height, left: b.left, right: b.right };
        }));
        for (const b of boxes) {
          expect(b.left, `"${b.name}" starts inside the page`).toBeGreaterThanOrEqual(0);
          expect(b.right, `"${b.name}" ends inside the page`).toBeLessThanOrEqual(width + 0.5);
          if (width < 900) expect(b.h, `"${b.name}" is at the tap floor`).toBeGreaterThanOrEqual(44);
        }
        const posted = page.waitForRequest((r) => r.url().endsWith('/api/overlord/auto-start') && r.method() === 'POST', { timeout: 20_000 });
        await page.click('[data-consent-control="confirm"]');
        expect((await posted).postDataJSON()).toEqual({
          state: 'on', model: 'opus', accountPools: CONSENT_POOLS, lanes: ['anchor-slot', 'continuity', 'launch-profile'],
        });
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

describe.each(SKINS)('the portfolio strip\'s rank control in %s', (skin) => {
  const order = (): string[] => [...document.querySelectorAll('[data-portfolio-row]')].map((r) => r.getAttribute('data-portfolio-row') ?? '');
  for (const width of [320, 360] as const) {
    it(`at ${width}: a tap reorders the strip with no sideways scroll`, async () => {
      const { ctx, page, errors } = await open(skin, 'light', width);
      try {
        expect(await page.evaluate(order)).toEqual(['prog-a', 'prog-b']);
        await page.click('[aria-label="Move Programme B up"]');
        expect(await page.evaluate(order)).toEqual(['prog-b', 'prog-a']);
        expect(await page.evaluate(sideways), 'sideways scroll after the move').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);

    it(`at ${width}: the rank control is reachable and usable by keyboard alone`, async () => {
      const { ctx, page, errors } = await open(skin, 'light', width);
      try {
        await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
        let reached = false;
        for (let i = 0; i < 200 && !reached; i++) {
          await page.keyboard.press('Tab');
          reached = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Move Programme B up');
        }
        expect(reached, 'Tab reaches "Move Programme B up"').toBe(true);
        await page.keyboard.press('Enter');
        expect(await page.evaluate(order)).toEqual(['prog-b', 'prog-a']);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});
