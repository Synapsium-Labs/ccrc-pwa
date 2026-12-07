// Instrument's desk toggle row, measured in a real Chrome over the production build (T2f, D-6371; review 1117, F1).
// The row is FleetTable's `<div className="flex … flex-wrap …">`: the Status / Project radiogroup and, in project mode at a
// desk, the class chooser. jsdom has no layout, so the jsdom suites (test/fleet-class-chooser.test.tsx,
// test/instrument-list.test.tsx) pin the classes and the structure; this file holds what they cannot:
//   (a) at 900 and 1280, under a fine and a coarse pointer, in status mode and in project mode at 100% text, the row is
//       one height, `--row-h` (32 fine, 44 coarse), so the toggle does not move when the mode changes; the chooser is
//       UNDER the row, never overlapping the radiogroup or New project; no option's words are cut. Changed claim (desktop
//       polish wave 182, the coordinator's ruling A): the chooser was on the row until New project joined it, and the
//       three do not fit the column's one line. A case per width (900, 1280, 1440) and pointer holds the row's, the
//       switch's and New project's boxes equal across the two modes, and the chooser's line on the head block's `--sp-2`;
//   (b) at 1280 (the 340 px list column) in project mode at 150% and 200% text, the chooser wraps BELOW the radiogroup
//       instead of running under it, the radiogroup spans the row, no option is cut, and nothing scrolls sideways.
//
// Desktop polish wave 227 (spec 2026-12-01 §3.1, R2-A): the chooser is the design system's popover trigger, not a select,
// and its line under the head row is the bucket counts' line, which it opens; what this file holds of it is unchanged.
//
// A new file, because the desk file (instrument-desk.browser.test.ts) was another task's claim when this was written.
// One theme (phosphor) is enough: the geometry is the same in both, the colours differ.
//
// TEXT SCALING is on the px TOKENS, as ask-inline.browser.test.ts does: the app's sizes are `--fs-*` px tokens, so
// the root font-size does nothing to them. Every one of them is read from the computed style and set to base * z / 100 px.
//
// The behaviour holds at HEAD, so the red is shown by mutation (each run on the working tree, then restored from a saved
// copy and sha-checked), this file alone, run with -t as named:
// MUTATION TABLE (T2f review 1117 F1; RUN):
//   `flex-wrap` removed from the row wrapper in FleetTable ... (b) "the chooser wraps below the radiogroup at 150% and 200% text": `fine pointer, 150%: the chooser wrapped below the radiogroup: expected 109 to be greater than or equal to 142` (touch: `… expected 109 to be greater than or equal to 152.5`)
//   the radiogroup's `flex-auto` made `flex-1` ................ (b) the same cases: the same two messages (the chooser stays at top 109, beside the radiogroup)
//   `className="min-h-row"` removed from the chooser in FleetTable  (a) "the row is one height in both modes, under a fine pointer": `project mode: the row is --row-h, as in status mode: expected 44 to be 32` (fine pointer at 900 and 1280; the touch cases stay green, where `--row-h` is 44)
//   the text scaling made a no-op (the test's own `setProperty` skipped) ... (b): `fine pointer, 150%: the options' font size, scaled from 13px: expected 13 to be close to 19.5` (and touch): the scaling is asserted to take, so a token that fails to scale cannot pass for a wrapped row
// MUTATION TABLE (desktop polish Task C12 item 18, review 1124 A-2 and A-4; RUN):
//   `.ins-toggle { flex: 0 0 60px; max-width: 60px }` (the group narrower than its options, which run under the
//     chooser) ... all 8 RED, first `status mode: options whose words are cut` (the group clips its options), and the
//     overlap with each option's own box; the file before C12 kept its 4 (a) cases green under it (the group's own box
//     and each option's own scrollWidth cannot see it)
//   a page error thrown when FleetTable loads ... all 8 RED: `page errors: expected [ 'c12 mutant: a page error', … ]`
// The fixed 600 ms and 300 ms pauses are a measured settle now (`settleRow`: the fonts, then three animation frames
// with the same boxes), and 150% and 200% are a case each.
//
//   CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-toggle-row.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { GROUP_MODE_KEY } from '../src/skins/instrument/FleetTable';

const session = (ws: string, project: string, bucket: string, status: string): object => ({
  id: `${project}-${ws}`, wrapper: 'lane-a', home: 'lane-a', project, workdir: `/w/${project}/${ws}`,
  workspace: ws, name: ws, status, statusUpdatedAt: null, limits: null, dialogPending: false, version: null, model: null,
  effort: null, ultracode: false, branch: `ws/${ws}`, ctxPct: 40, paneCols: null, tasks: null, pr: null, archivedAt: null,
  archivedBytes: null, held: null, hookState: null, askSummary: null, subagents: null, background: null,
  withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket, unmeasured: [], started: true,
  child: { kind: 'none' },
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{
    type: 'fleet',
    sessions: [
      session('review-wave', 'project-a', 'attention', 'idle'), session('desk-pass', 'project-a', 'working', 'busy'),
      session('words-pass', 'project-b', 'working', 'busy'), session('tidy-run', 'project-b', 'done', 'idle'),
    ],
  }],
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

type Mode = 'status' | 'project';
const TOKENS = ['--fs-2xs', '--fs-xs', '--fs-sm', '--fs-md', '--fs-base', '--fs-lg', '--fs-xl', '--fs-2xl', '--fs-input'];

/** Open the fleet at `width` in `mode` (seeded before the first paint), the text at `zoom` per cent, and measure the row. */
async function measure(width: number, touch: boolean, mode: Mode, zoom = 100) {
  const opened = await openApp(browser!, { skin: INSTRUMENT, theme: PHOSPHOR, width, touch }, FIXTURE);
  const { ctx, page, errors } = opened;
  try {
    await ctx.addInitScript(([key, value]) => {
      try { localStorage.setItem(key!, value!); } catch { /* no storage: the app opens on status */ }
    }, [GROUP_MODE_KEY, mode]);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(server!.origin + '/fleet');
    await page.waitForSelector('.shell-nav [role="radiogroup"]', { timeout: 20_000 });
    await settleRow(page);
    if (zoom !== 100) await scaleText(page, zoom);
    const m = await page.evaluate(() => {
      const box = (el: Element): { left: number; right: number; top: number; bottom: number; width: number; height: number } => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const group = document.querySelector<HTMLElement>('.shell-nav [role="radiogroup"]')!;
      const row = group.parentElement!;
      // The chooser is the design system's popover trigger since desktop polish wave 227 (a select before it).
      const choosers = [...document.querySelectorAll<HTMLElement>('.shell-nav .class-chooser')];
      const nav = document.querySelector<HTMLElement>('.shell-nav')!;
      const gb = box(group);
      const cb = choosers[0] === undefined ? null : box(choosers[0]);
      const options = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
      const hits = (a: ReturnType<typeof box>, b: ReturnType<typeof box>): boolean =>
        !(a.left >= b.right - 0.5 || a.right <= b.left + 0.5 || a.top >= b.bottom - 0.5 || a.bottom <= b.top + 0.5);
      // Desktop polish wave 182 (the coordinator's ruling A): New project rides the head row in both modes, and in project
      // mode the chooser has a line of its own under it, so the head row is the same in both modes.
      const doorEl = row.querySelector<HTMLElement>('.fleet-new-project');
      const db = doorEl === null ? null : box(doorEl);
      // The chooser's line: the column's child that holds it, and the first drawn sibling after that line.
      let line: Element | null = choosers[0] ?? null;
      while (line !== null && line.parentElement !== row.parentElement) line = line.parentElement;
      let next = line?.nextElementSibling ?? null;
      // Skip what is not drawn: an empty box, and the bucket counts' screen-reader note (`.sr-only`, one pixel).
      while (next !== null && (next.getBoundingClientRect().height === 0 || next.matches('.sr-only'))) next = next.nextElementSibling;
      const sp = (name: string): number => {
        const probe = document.createElement('div');
        probe.style.cssText = `position:absolute;visibility:hidden;height:var(${name})`;
        document.body.appendChild(probe);
        const h = probe.getBoundingClientRect().height;
        probe.remove();
        return h;
      };
      return {
        row: box(row), door: db, sp1: sp('--sp-1'), sp2: sp('--sp-2'),
        chooserLine: line === null ? null : box(line), afterChooserLine: next === null ? null : box(next),
        rowHeight: box(row).height, rowWidth: box(row).width, group: gb, chooser: cb, choosers: choosers.length,
        inRow: choosers[0] !== undefined && row.contains(choosers[0]),
        inGroup: choosers[0] !== undefined && group.contains(choosers[0]),
        // The chooser against the radiogroup's box AND each option's own box: the group may be narrower than its
        // options (`.ins-toggle` has `min-width: 0`), so an option can run under the chooser outside the group's box.
        overlap: cb !== null && [gb, ...options.map(box), ...(db === null ? [] : [db])].some((b) => hits(cb, b)),
        // An option is cut when its own words overflow it, or when the group clips the options it holds.
        cutOptions: [
          ...options.filter((o) => o.scrollWidth > o.clientWidth).map((o) => o.textContent),
          ...(group.scrollWidth > group.clientWidth + 0.5 ? ['(the radiogroup clips its options)'] : []),
        ],
        // The non-vacuity floor: the options the two checks above read, and the size their words are drawn at.
        radios: group.querySelectorAll('[role="radio"]').length,
        optionFont: parseFloat(getComputedStyle(group.querySelector<HTMLElement>('[role="radio"]') ?? group).fontSize),
        rowH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-h')),
        pageSideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        navSideScroll: nav.scrollWidth - nav.clientWidth,
      };
    });
    return { ...m, errors: [...errors] };
  } finally {
    await ctx.close();
  }
}

/** Wait for the fonts, then until the row, the radiogroup and the chooser hold the same boxes over three animation
 *  frames in a row: a measured settle, not a fixed pause (review 1124, A-4), so a late font swap is waited out. */
async function settleRow(page: Page): Promise<void> {
  const settled = await page.evaluate(async () => {
    await document.fonts.ready;
    const key = (): string => ['.shell-nav [role="radiogroup"]', '.shell-nav .class-chooser'].map((sel) => {
      const el = document.querySelector(sel);
      const r = el?.getBoundingClientRect();
      const row = el?.parentElement?.getBoundingClientRect();
      return r === undefined ? '-' : [r.left, r.top, r.width, r.height, row?.width, row?.height].join(',');
    }).join('|');
    let last = '';
    let same = 0;
    for (let i = 0; i < 300 && same < 3; i += 1) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const k = key();
      same = k === last ? same + 1 : 0;
      last = k;
    }
    return same >= 3;
  });
  if (!settled) throw new Error('the toggle row did not settle (harness failure, not a layout result)');
}

async function scaleText(page: Page, zoom: number): Promise<void> {
  await page.evaluate(([tokens, z]) => {
    const root = document.documentElement;
    for (const t of tokens as string[]) {
      const base = parseFloat(getComputedStyle(root).getPropertyValue(t));
      if (Number.isFinite(base)) root.style.setProperty(t, `${base * (z as number) / 100}px`);
    }
  }, [TOKENS, zoom] as const);
  await settleRow(page);
}

describe("Instrument's desk toggle row, in a real Chrome", () => {
  for (const [pointer, touch, expected] of [['fine pointer', false, 32], ['touch', true, 44]] as const) {
    for (const width of [900, 1280]) {
      it(`the row is one height in both modes, under a ${pointer} at ${width}`, async () => {
        const status = await measure(width, touch, 'status');
        const project = await measure(width, touch, 'project');
        expect(status.rowH, '`--row-h` as the page computes it').toBe(expected);
        expect(project.rowH).toBe(expected);
        expect(status.rowHeight, 'status mode: the row is --row-h').toBe(status.rowH);
        expect(project.rowHeight, 'project mode: the row is --row-h, as in status mode').toBe(status.rowHeight);
        expect([status.radios, project.radios], 'the toggle\'s two options, in each mode').toEqual([2, 2]);
        expect(status.choosers, 'status mode has no chooser on the row').toBe(0);
        expect(project.choosers, 'project mode has the one chooser').toBe(1);
        // Changed claim (desktop polish wave 182, ruling A): the chooser is UNDER the head row, never on it and never
        // overlapping it; it was on the row before New project joined the row.
        expect(project.inRow, 'the chooser is not on the head row').toBe(false);
        expect(project.chooser!.top, 'the chooser is under the head row').toBeGreaterThanOrEqual(project.row.bottom - 0.5);
        expect(project.inGroup, 'the chooser is inside the radiogroup').toBe(false);
        expect(project.overlap, 'the chooser overlaps the radiogroup').toBe(false);
        expect(project.chooser!.height, 'the chooser is as tall as the row').toBe(project.rowH);
        expect(status.cutOptions, 'status mode: options whose words are cut').toEqual([]);
        expect(project.cutOptions, 'project mode: options whose words are cut').toEqual([]);
        expect([...status.errors, ...project.errors], 'page errors').toEqual([]);
      }, 120_000);
    }
  }

  // Desktop polish wave 182 (ruling A, condition 2): the head row is one box in both modes, and the switch and New project
  // do not move when the mode changes; the chooser's line sits on the column's inset with the head block's `--sp-2` above
  // and below it (condition 1).
  for (const [pointer, touch] of [['fine pointer', false], ['touch', true]] as const) {
    for (const width of [900, 1280, 1440]) {
      it(`the head row, the switch and New project hold one box in both modes, the chooser's line on the rhythm, under a ${pointer} at ${width}`, async () => {
        const status = await measure(width, touch, 'status');
        const project = await measure(width, touch, 'project');
        const near = (a: { left: number; top: number; width: number; height: number }, b: typeof a, what: string): void => {
          for (const k of ['left', 'top', 'width', 'height'] as const) expect(Math.abs(a[k] - b[k]), `${what}: ${k} in status ${a[k]}, in project ${b[k]}`).toBeLessThanOrEqual(0.5);
        };
        near(status.row, project.row, 'the head row');
        near(status.group, project.group, 'the switch');
        expect(status.door, 'New project on the head row in status mode').not.toBeNull();
        expect(project.door, 'New project on the head row in project mode').not.toBeNull();
        near(status.door!, project.door!, 'New project');
        expect(project.chooserLine, "the chooser's line").not.toBeNull();
        expect(Math.abs(project.chooserLine!.left - project.row.left), "the chooser's line starts on the head row's inset").toBeLessThanOrEqual(0.5);
        expect(Math.abs(project.chooser!.left - project.row.left), 'the chooser starts on the inset').toBeLessThanOrEqual(0.5);
        expect(project.chooser!.top - project.row.bottom, 'the gap above the chooser is --sp-2').toBeCloseTo(project.sp2, 0);
        // Since desktop polish wave 227 the chooser opens the bucket counts' line, so the gap under it is that line's, the
        // table's --sp-1 to the first card, as on main (the chooser's own line padded itself to --sp-2; it is gone).
        expect(project.afterChooserLine, 'something is drawn under the chooser').not.toBeNull();
        expect(project.afterChooserLine!.top - project.chooserLine!.bottom, "the gap under the chooser's line is the bucket counts' --sp-1").toBeCloseTo(project.sp1, 0);
        expect([...status.errors, ...project.errors], 'page errors').toEqual([]);
      }, 120_000);
    }
  }

  // One case per text size, so a red at 150% does not hide 200% (review 1124, A-4).
  for (const [pointer, touch] of [['fine pointer', false], ['touch', true]] as const) {
    for (const zoom of [150, 200]) {
      it(`the chooser wraps below the radiogroup at ${zoom}% text, under a ${pointer} at 1280`, async () => {
        const base = await measure(1280, touch, 'project');
        const m = await measure(1280, touch, 'project', zoom);
        const at = `${pointer}, ${zoom}%`;
        // The scaling took: the options' words are drawn at the scaled size, so a token that failed to scale cannot
        // pass for a row that wraps.
        expect(m.radios, `${at}: the toggle's two options`).toBe(2);
        expect(m.optionFont, `${at}: the options' font size, scaled from ${base.optionFont}px`).toBeCloseTo(base.optionFont * zoom / 100, 0);
        expect(m.choosers, `${at}: one chooser`).toBe(1);
        expect(m.chooser!.top, `${at}: the chooser wrapped below the radiogroup`).toBeGreaterThanOrEqual(m.group.bottom - 0.5);
        expect(m.group.width, `${at}: the radiogroup spans the row`).toBeGreaterThanOrEqual(m.rowWidth - 1);
        expect(m.overlap, `${at}: the chooser overlaps the radiogroup`).toBe(false);
        expect(m.cutOptions, `${at}: options whose words are cut`).toEqual([]);
        expect(m.pageSideScroll, `${at}: the page scrolls sideways`).toBeLessThanOrEqual(0);
        expect(m.navSideScroll, `${at}: the list column scrolls sideways`).toBeLessThanOrEqual(0);
        expect([...base.errors, ...m.errors], `${at}: page errors`).toEqual([]);
      }, 180_000);
    }
  }
});
