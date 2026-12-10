// The session header names the session, shows every chip whole, and its doors carry words (desktop polish T3c,
// D-6333), in a real Chrome over the production build.
//
// What jsdom cannot hold: at 360, 390, 899, 900, 1280 and 1920 in both skins and both palettes, a workspace session
// with EVERY chip (a long branch, a long model id, a coordinator) and a main checkout show no chip text ellipsized and
// no chip text running out of its pill (wrapped, in the overview card since wave D); from 900 the header's three doors show their words beside the glyph, below 900 they stay glyphs at 44 px;
// and Instrument's interim header (the shared `SessionHeader`) at 1280 and at 900 is no taller than its one line measures
// (65.5 and 84 px since the overview card's wave D; 108.25 and 201 before it). Since wave D the header
// is one line (the title, the status and the row's fault, the doors) and the chips are the overview card's, which the
// ellipsis case opens and reads with the header.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/session-header.browser.test.ts )`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const THEMES = [PHOSPHOR, 'light'];
const SKINS = [REFINED, INSTRUMENT];
const views = (widths: number[]): AppView[] => SKINS.flatMap((skin) => THEMES.flatMap((theme) =>
  widths.map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

/** Instrument's interim header (the shared `SessionHeader`) at 1280, fixture below, with `WS_DESK`: the `.chat-head` border
 *  box's height in CSS px. It was the BASE's (47b5704e2, 2026-10-27, before any T3c source edit): 108.25 px in both palettes.
 *  RE-PINNED BY WAVE D, as 900 was (review 4558 F4): the header is one line, the status on the title's line, measured
 *  65 px in both palettes on this box's Chromium, held at 65.5; the base's figure would let a chip row come back unseen.
 *  Never raise it: a taller header is fixed in the stylesheet. */
const HEAD_1280_PX = 65.5;
/** The same header at exactly 900, where the detail pane is narrowest and the worded doors squeeze the chip column:
 *  measured 187.63 px in both palettes at 2ca0659b5 (139.63 on the base). The coordinator accepted that growth; this
 *  bound stops it creeping (review 1078 F2). Never raise it: a taller header is fixed in the stylesheet.
 *  RAISED ONCE, BY RULING (the coordinator's ruling A, session overview card wave B, 2026-11-30): the Overview button is
 *  the header's new door and the only door to the floating card at that width; glyph-only below 1280, it brought the header
 *  to 200.8 px in both palettes, and 201 held until wave D.
 *  RE-PINNED BY WAVE D (the header is one line; its chips, details and coordination line are the overview card's): measured
 *  83.31 px in both palettes on this box's Chromium (the title, with the long `with coordinator · …` status wrapping under
 *  it in the narrowest pane, beside the doors), and 65 px at 1280, where the status sits on the title's line. */
const HEAD_900_PX = 84;

// ---- the fixture: neutral names -----------------------------------------------------------------------------------
const NOW = 1_792_362_479;
const LONG_BRANCH = 'ws/quiet-basin-a-long-branch-name-that-no-rail-holds-in-one-piece';
const LONG_MODEL = 'claude-opus-5-5-with-a-very-long-model-identifier-20261027';
const WS = fleetSession({
  id: 'project-a-quiet-basin', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin',
  workspace: 'quiet-basin', name: 'quiet-basin', status: 'busy', bucket: 'working', model: LONG_MODEL, effort: 'high',
  branch: LONG_BRANCH, ctxPct: 40,
  withCoordinator: { kind: 'question', parentId: 'project-a-coordinator-with-a-long-name-id', since: NOW, notifyAt: NOW + 600_000 },
  pr: {
    phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: null, mergedAt: null, retryAt: null,
  },
});
/** The height case's session: every chip too, with a branch past the old 22-character cap but one a desk's row can hold
 *  (the stress session above wraps its row by design, so it cannot pin a height). */
const WS_DESK = fleetSession({
  ...WS, id: 'project-a-header-height', workspace: 'header-height', name: 'header-height',
  model: 'claude-opus-5-5-20261027', branch: 'ws/header-names-the-session',
});
const MAIN = fleetSession({
  id: 'lane-a-project-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a',
  workspace: null, name: null, status: 'idle', bucket: 'idle', model: LONG_MODEL, effort: 'high', branch: LONG_BRANCH,
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [WS, MAIN, WS_DESK] }],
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

async function openSession(view: AppView, id: string) {
  const opened = await openApp(browser!, view, FIXTURE);
  await opened.page.goto(`${server!.origin}/s/${id}`);
  // The status (from the fleet frame) and the doors: since wave D the header's one line, and the chips are the card's.
  await opened.page.waitForSelector('.chat-head .status-line', { timeout: 20_000 });
  await opened.page.waitForSelector('.chat-head .keycap--term', { timeout: 20_000 });
  await opened.page.waitForTimeout(500); // the first paint's transitions and the fleet frame settle
  return opened;
}

/** Open the overview card where it is closed (the float's header button at a narrower desk, the foot handle on a phone; a
 *  column is open on arrival), and wait for its Session section's chips. */
async function openCard(page: Page): Promise<void> {
  const open = await page.evaluate(() => document.querySelector('#overview[data-open="true"]') !== null);
  if (!open) await page.click(".chat-head [data-command='toggle-overview'], .chat .overview-handle");
  await page.waitForFunction(() => document.querySelectorAll('#overview [data-section="session"] .metachip-text').length >= 2,
    undefined, { timeout: 20_000 });
  await page.waitForTimeout(400); // the sheet's rise settles
}

// Since wave D the header keeps the title, the crumb and the status, and the chips are the overview card's Session section's:
// the case opens the card and reads the header and the card together, so no chip leaves the rule by moving. Since desktop
// polish wave 229 the session's title is one line, cut with an ellipsis, by design: its box (`.chat-title-text`) is the one
// text the header cuts, and the case checks it is the only one (review fix round 1, F8).
describe('no chip text is ellipsized, in the header or in the overview card; the session title alone is cut', () => {
  for (const view of views([360, 390, 899, 900, 1280, 1920])) {
    for (const session of [WS, MAIN]) {
      it(`${named(view)}, ${session.workspace === null ? 'a main checkout' : 'a workspace'}`, async () => {
        const { ctx, page, errors } = await openSession(view, session.id);
        try {
          await openCard(page);
          const faults = await page.evaluate(() => {
            const out: string[] = [];
            const texts = document.querySelectorAll<HTMLElement>(
              '.chat-head .status-line, .chat-head .status-line-lead, .chat-head .status-line-name, '
              + '.chat-head .chat-crumb, #overview .metachip-text, #overview [data-section="session"] .chip',
            );
            // The title's box is the header's one ellipsis: any other text in the header that clips with one is a fault.
            const cuts = [...document.querySelectorAll<HTMLElement>('.chat-head *')]
              .filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && getComputedStyle(e).overflowX !== 'visible')
              .map((e) => e.className.toString().split(' ')[0]);
            if (cuts.join(' ') !== 'chat-title-text') out.push(`the header's ellipses are [${cuts.join(', ')}], not the title's alone`);
            for (const el of texts) {
              const name = `${el.className.toString().split(' ')[0]} "${(el.textContent ?? '').slice(0, 24)}"`;
              const cs = getComputedStyle(el);
              if (el.scrollWidth > el.clientWidth + 1) out.push(`${name}: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
              if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible') out.push(`${name}: ellipsis with clipping`);
              // The text stays inside the pill (or the status strip) that holds it.
              const box = el.matches('.metachip-text') ? el.closest<HTMLElement>('.metachip')
                : el.matches('.status-line-name, .status-line-lead') ? el.closest<HTMLElement>('.status-line') : null;
              if (box !== null) {
                const r = el.getBoundingClientRect();
                const b = box.getBoundingClientRect();
                if (r.right > b.right + 1 || r.left < b.left - 1) out.push(`${name}: runs out of its box (${Math.round(r.right)} > ${Math.round(b.right)})`);
              }
            }
            if (texts.length < 4) out.push(`only ${texts.length} chip texts were found`);
            // A wrapped header, or an open card, never scrolls the page sideways.
            if (document.documentElement.scrollWidth > window.innerWidth + 0.5) out.push('the page scrolls sideways');
            return out;
          });
          expect(faults).toEqual([]);
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});

describe('the doors carry words at the desk and stay glyphs on a phone', () => {
  for (const view of views([900, 1280, 1920])) {
    it(`Terminal shows its word, and there is no More door and no PR door (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS.id);
      try {
        const m = await page.evaluate(() => {
          const word = (sel: string): { text: string; width: number } => {
            const w = document.querySelector<HTMLElement>(`.chat-head ${sel} .keycap-word`);
            return { text: w?.innerText ?? '', width: Math.round(w?.getBoundingClientRect().width ?? 0) };
          };
          return {
            term: word('.keycap--term'), label: document.querySelector('.chat-head .keycap--term')?.getAttribute('aria-label'),
            more: document.querySelectorAll('.chat-head .keycap--more, .chat-head [aria-label="More"]').length,
            pr: document.querySelectorAll('.chat-head .keycap--pr').length,
          };
        });
        expect(m.term.text, 'Terminal').toBe('Terminal');
        expect(m.term.width).toBeGreaterThan(0);
        // The header's ⋯ menu is gone at every width (desktop polish wave 232): each of its acts has a home on the page.
        expect(m.more, 'no More door in the header').toBe(0);
        // The header's PR door is gone (desktop polish wave 229); the command palette opens the PR sheet (wave 232).
        expect(m.pr, 'no PR door in the header').toBe(0);
        // The accessible name stays what it was.
        expect(m.label).toBe('Terminal');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of views([360, 390, 899])) {
    it(`below 900 the doors are glyphs, each at least 44 px, each keeping its accessible name (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS.id);
      try {
        const m = await page.evaluate(() => {
          const caps = [...document.querySelectorAll<HTMLElement>('.chat-head .keycap')].filter((c) => c.getClientRects().length > 0);
          return {
            shown: [...document.querySelectorAll<HTMLElement>('.chat-head .keycap-word')].filter((w) => w.getClientRects().length > 0).length,
            sizes: caps.map((c) => [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)]),
            // The Terminal door's hover words, as the More door's were checked beside it before wave 232.
            titles: caps.filter((c) => c.classList.contains('keycap--term')).map((c) => c.getAttribute('title')),
            names: caps.map((c) => c.getAttribute('aria-label')),
          };
        });
        expect(m.shown, 'no door word is drawn').toBe(0);
        // The ⋯ door is gone (desktop polish wave 232): every glyph door left keeps its accessible name, Terminal among them.
        expect(m.names, 'Terminal is drawn').toContain('Terminal');
        expect(m.names, 'no More door').not.toContain('More');
        for (const n of m.names) expect(n, 'each glyph door is named').toBeTruthy();
        for (const [w, h] of m.sizes) {
          expect(w).toBeGreaterThanOrEqual(44);
          expect(h).toBeGreaterThanOrEqual(44);
        }
        for (const t of m.titles) expect(t).toBeTruthy();
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// CARRY G4 (desktop polish wave 231, the header wave's review): the title's button is one line of `--fs-base` at
// `--lh-tight`, about 18.75 px tall. On a coarse pointer its hit area grows, not the drawn header: equal padding and negative
// margin on the button alone (review fix round 2 moved them off the heading, which clips only sideways there), up by the 4 px
// row gap to the doors row (Instrument below 900 px; Refined has more room above) and down into the header's bottom padding.
// Measured at 390 in both skins and palettes against the same page with the button's two declarations taken away: the closed
// header is no taller, the title's box is about 16 px taller and a tap just under its drawn line lands on it, where no status
// wrapped under the title covers that point (wave 232: the status takes its own taps, the case after this one), and every
// door above still takes its own tap. RED FIRST: without the rule the box is the drawn line's height.
describe("the title's hit area on a phone grows, not the header (carry G4)", () => {
  for (const view of views([390])) {
    it(`taller than the drawn title, the closed header no taller, the doors still reachable (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS_DESK.id);
      try {
        const m = await page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const title = head.querySelector<HTMLElement>('.chat-title-text')!;
          const doors = [...head.querySelectorAll<HTMLElement>('.chat-back, .keycap--term, [data-command="toggle-overview"]')]
            .filter((d) => d.getClientRects().length > 0);
          const reach = doors.map((d) => {
            const r = d.getBoundingClientRect();
            const hit = (y: number): boolean => { const e = document.elementFromPoint(r.left + r.width / 2, y); return e !== null && d.contains(e); };
            return { door: d.className, mid: hit(r.top + r.height / 2), bottom: hit(r.bottom - 1) };
          });
          const tr = title.getBoundingClientRect();
          // Just under the drawn line (the heading's own box, which clips only sideways), at a point no status covers: a status
          // wrapped under the title takes its own taps (review 4935 F1, the case below), so the title's reach is measured in
          // the row gap above it, or beside it.
          const y = head.querySelector<HTMLElement>('.chat-title')!.getBoundingClientRect().bottom + 2;
          const sr = head.querySelector<HTMLElement>('.chat-status')?.getBoundingClientRect() ?? null;
          const covered = (x: number): boolean => sr !== null && x >= sr.left - 1 && x <= sr.right + 1 && y >= sr.top - 1 && y <= sr.bottom + 1;
          const xs = [tr.left + 4, tr.left + tr.width / 2, tr.right - 4].filter((x) => !covered(x));
          const under = xs.length === 0 ? null : document.elementFromPoint(xs[0]!, y);
          const now = { head: head.getBoundingClientRect().height, hit: tr.height };
          const off = document.createElement('style');
          off.textContent = '.chat-title > .chat-title-text { padding-block: 0 !important; margin-block: 0 !important; }';
          document.head.append(off);
          const drawn = { head: head.getBoundingClientRect().height, hit: title.getBoundingClientRect().height };
          off.remove();
          return {
            coarse: matchMedia('(pointer: coarse)').matches, now, drawn, reach, uncovered: xs.length,
            underTitle: under !== null && title.contains(under),
          };
        });
        expect(m.uncovered, 'CONTROL: some point just under the drawn line is no status\'s').toBeGreaterThan(0);
        expect(m.coarse, 'a phone has a coarse pointer').toBe(true);
        expect(m.drawn.hit, 'the drawn title is one short line').toBeLessThan(20);
        expect(Math.abs(m.now.head - m.drawn.head), 'the closed header is no taller').toBeLessThan(0.5);
        expect(m.now.hit, 'the hit box is taller by the gap above and the padding below').toBeGreaterThanOrEqual(m.drawn.hit + 15.5);
        expect(m.underTitle, 'a tap just under the drawn line lands on the title').toBe(true);
        expect(m.reach.length, 'the doors row is measured').toBeGreaterThan(0);
        for (const r of m.reach) expect([r.door, r.mid, r.bottom]).toEqual([r.door, true, true]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// CARRY F1 AND F2 OF REVIEW 4935 (desktop polish wave 232): where the title's row is too narrow for the title and the status,
// the status wraps under the title (`.chat-title-wrap`), inside the reach of the title's grown hit area (the case above). The
// status is not a control, but it is what is drawn there, so it takes its own taps: on a coarse pointer it paints above the
// title's button (chat.css). Measured on a phone in both skins and palettes: the title's text is replaced in place by longer
// names until the status sits on a row of its own, then every row of the status's top 8 px (the button's reach below the
// drawn line is 12 px, the row gap 4) is hit-tested where the status and the title button overlap. RED FIRST: without
// the rule, some of those taps land on the title button in both skins, at both widths and in both palettes.
describe('a status wrapped under the title takes its own taps on a phone (review 4935 F1, F2)', () => {
  for (const view of views([360, 390])) {
    it(`the status's top rows reach the status, not the title (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS_DESK.id);
      try {
        const m = await page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const title = head.querySelector<HTMLElement>('.chat-title')!;
          const nameEl = title.querySelector<HTMLElement>('.chat-title-text')!;
          const status = head.querySelector<HTMLElement>('.chat-status');
          // The name's first text node, wherever it sits (a renamed session's title is a typed label, a span inside the button).
          const nameNode = document.createTreeWalker(nameEl, NodeFilter.SHOW_TEXT).nextNode() as Text | null;
          if (status === null || nameNode === null) return { wrapped: false, len: -1, overlap: false, misses: [] as string[], probed: 0 };
          const WORDS = 'garden stone silver harbor morning cedars quiet river nimble copper lantern meadow willow granite amber falcon ';
          let len = 0;
          const below = (): boolean => status.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 0.5;
          while (!below() && len < 130) { len += 1; nameNode.data = WORDS.repeat(2).slice(0, len).trimEnd() || 'a'; }
          if (!below()) return { wrapped: false, len, overlap: false, misses: [] as string[], probed: 0 };
          const sr = status.getBoundingClientRect();
          const tr = nameEl.getBoundingClientRect();
          // Instrument's crumb can sit to the left of the title button. Probe where both boxes actually reach.
          const left = Math.max(sr.left, tr.left);
          const right = Math.min(sr.right, tr.right);
          const overlap = right > left + 1 && tr.bottom > sr.top + 1;
          const x = left + Math.min(4, (right - left) / 2);
          const misses: string[] = [];
          let probed = 0;
          for (let dy = 0.5; dy < Math.min(8, sr.height); dy += 1) {
            const at = document.elementFromPoint(x, sr.top + dy);
            probed += 1;
            if (at === null || !status.contains(at)) misses.push(`${dy}px: ${at === null ? 'nothing' : `${at.tagName}.${at.className}`}`);
          }
          return { wrapped: true, len, overlap, misses, probed };
        });
        expect(m.wrapped, `the status wraps under a name of ${m.len} characters`).toBe(true);
        expect(m.overlap, 'CONTROL: the sampled status overlaps the title button').toBe(true);
        expect(m.probed, 'the status\'s top rows are probed').toBeGreaterThanOrEqual(7);
        expect(m.misses, 'every probed row of the status is the status\'s').toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe("Instrument's interim header at 1280 and at 900 is no taller than its one line", () => {
  const ceilings: { width: number; px: (theme: string) => number; why: string }[] = [
    { width: 1280, px: () => HEAD_1280_PX, why: 'one line' },
    { width: 900, px: () => HEAD_900_PX, why: 'one line' },
  ];
  for (const { width, px, why } of ceilings) {
    for (const theme of THEMES) {
      it(`${width}px, ${theme}`, async () => {
        const { ctx, page, errors } = await openSession({ skin: INSTRUMENT, theme, width }, WS_DESK.id);
        try {
          const h = await page.evaluate(() => document.querySelector<HTMLElement>('.chat-head')!.getBoundingClientRect().height);
          expect(h, `.chat-head height at ${width} in ${theme} (${why} ${px(theme)})`).toBeLessThanOrEqual(px(theme));
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});

// THE BEFORE AND AFTER PICTURES (session overview card, plan wave D, task D3): with `CCRC_SHOTS=<dir>` this case saves the
// session screen of the workspace session at 390, 900 and 1440, in both skins and both palettes
// (`header-<skin>-<theme>-<width>.png`), the same views over `main` and over the branch. Without it the case only holds that
// each view draws its header.
describe('the header, pictured at 390, 900 and 1440', () => {
  for (const view of views([390, 900, 1440])) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openSession(view, WS_DESK.id);
      try {
        expect(await page.evaluate(() => document.querySelector('.chat-head') !== null)).toBe(true);
        const shots = process.env['CCRC_SHOTS'];
        if (shots !== undefined && shots !== '') {
          mkdirSync(shots, { recursive: true });
          await page.screenshot({ path: path.join(shots, `header-${view.skin}-${view.theme}-${view.width}.png`) });
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
