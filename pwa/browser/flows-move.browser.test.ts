// Flows wave 5a in a real Chrome over the production build: a step on the editor's diagram moves by a real pointer drag, by the
// arrow keys, and by a real touch drag in the phone emulation (flows design 2026-11-19 §9, §10 item 5;
// `plans/2026-11-20-flows-w5a.md`; `flows/FlowDiagram.tsx`, `flows/flowEdits.ts#moveBlock`). The builder measured pointer
// capture and touch only in jsdom; this file is the walk that plan owed. Every read is answered from a fixture
// (`/api/flows/1`, the draft's PUT), the flow is the shipped skeleton, and neutral names only: the repository is public.
//
// At 390 x 844 (a phone, touch) and 1440 x 900 (a desk), light and dark:
// - a mouse drag moves the step live, then snaps it to the 8 px grid on release; the click it ends with selects nothing;
// - the focused step shows a focus ring in the accent hue, an arrow key moves it 8 px and Shift with an arrow 40;
// - focus and selection read apart (fix round 1, F1): a selected step's accent edge and a focused step's inner ring, each
//   alone and both on one step, the ring at 3:1 or more on the step's fill;
// - a moved step is an unsaved change, Save draft sends one PUT carrying its place, and nothing publishes;
// - at 390 a touch drag moves the step and neither the page nor the diagram's own box scrolls, and the tap after it selects;
//   a one-finger touchmove on a step is held, and a pinch's touches (its touchstarts and its two-finger moves) are not;
// - nothing scrolls sideways, and the page throws nothing.
// A walk on a real phone is not made here (the task note names it as a known limit).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/flows-move.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { PHOSPHOR } from '@ccrc/ui';
import { skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowBlock, type FlowDoc } from '../../shared/flows';
import { stepButtonName } from '../src/flows/flowWords';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const DOC: FlowDoc = skeletonFlowDoc('Flow A');
const FIRST = DOC.blocks[0]!;
const SECOND = DOC.blocks[1]!;
const SUMMARY = { id: 1, title: 'Flow A', source: null, updatedAt: 1, latestVersion: null };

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

const sideways = (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth;

async function openEditor(width: number, theme: string) {
  const fixture: AppFixture = {
    fleetFrames: [{ type: 'fleet', sessions: [] }],
    api: { '/health': { ok: true, build: null, caps: [] } },
  };
  const opened = await openApp(browser!, { skin: 'refined', theme, width }, fixture);
  const writes: { method: string; path: string; body: unknown }[] = [];
  let draft: FlowDoc = DOC;
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const answer = (): FlowAnswer => ({ flow: SUMMARY, draft: { ok: true, doc: draft }, problems: [], versions: [] });
  await opened.ctx.route('**/api/flows/1', (route) => route.fulfill(json(answer())));
  await opened.ctx.route('**/api/flows/1/**', async (route) => {
    const req = route.request();
    const body: unknown = req.postData() === null ? undefined : JSON.parse(req.postData()!);
    writes.push({ method: req.method(), path: new URL(req.url()).pathname, body });
    if (req.method() === 'PUT') draft = (body as { doc: FlowDoc }).doc;
    await route.fulfill(json({ ok: true, problems: [] }));
  });
  await opened.page.goto(server!.origin + '/flows/1');
  await opened.page.waitForSelector('.flow-movable', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250);
  return { ...opened, writes };
}

const stepOf = (page: Page, b: FlowBlock): Locator => page.getByRole('button', { name: stepButtonName(b), exact: true });

/** A step's two cues as Chrome paints them: the edge (the selected look) and the focus ring inside it, each with its contrast
 *  against the step's own fill (WCAG 2.1 relative luminance), and the accent the theme resolves. */
const cuesOf = (step: Locator) => step.evaluate((g) => {
  const rgb = (c: string): number[] => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const lum = (c: string): number => {
    const [r, gg, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * gg! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  const [edge, ring] = [...g.querySelectorAll('rect')].map((r) => getComputedStyle(r));
  const probe = document.createElement('i');
  probe.style.color = 'var(--accent)';
  document.body.append(probe);
  const accent = getComputedStyle(probe).color;
  probe.remove();
  return {
    accent, edge: edge!.stroke, edgeWidth: edge!.strokeWidth, ring: ring!.stroke, ringWidth: ring!.strokeWidth,
    ringContrast: ring!.stroke === 'none' ? 0 : ratio(ring!.stroke, edge!.fill),
  };
});
const placeOf = async (step: Locator): Promise<string | null> => step.getAttribute('transform');
const at = (x: number, y: number): string => `translate(${x},${y})`;
/** The outline's row for a step: its text starts with the title (a locked step's goes on " · locked"). */
const rowOf = (page: Page, title: string): Locator => page.locator('.flow-step').filter({ hasText: new RegExp(`^${title}`) });

const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

it('the fixture flow keeps every rule, and its first step sits on the grid', () => {
  expect(validateFlow(DOC)).toEqual([]);
  expect(FIRST.at.x % 8).toBe(0);
  expect(FIRST.at.y % 8).toBe(0);
});

describe.each([
  { width: 390, theme: 'light' }, { width: 390, theme: PHOSPHOR },
  { width: 1440, theme: 'light' }, { width: 1440, theme: PHOSPHOR },
])('moving a step at $width px, $theme', ({ width, theme }) => {
  it('a mouse drag moves the step live and snaps it on release; the click it ends with selects nothing', async () => {
    const { ctx, page, errors, writes } = await openEditor(width, theme);
    try {
      const step = stepOf(page, FIRST);
      await step.scrollIntoViewIfNeeded();
      const box = (await step.boundingBox())!;
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 30, cy + 10, { steps: 4 });
      expect(await placeOf(step), 'the drag is drawn live, before the release').toBe(at(FIRST.at.x + 30, FIRST.at.y + 10));
      await page.mouse.move(cx + 61, cy + 27, { steps: 4 });
      await page.mouse.up();
      // 61 → 64 and 27 → 24: the edit snaps to the 8 px grid.
      await expect.poll(() => placeOf(step)).toBe(at(FIRST.at.x + 64, FIRST.at.y + 24));
      expect(await rowOf(page, FIRST.title).getAttribute('aria-pressed'), 'the click a drag ends with selects nothing').toBe('false');
      await expect.poll(() => page.getByText('unsaved changes', { exact: true }).isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shoot(page, `flows-move-drag-${width}-${theme}`);
      const save = page.getByRole('button', { name: 'Save draft' });
      await save.scrollIntoViewIfNeeded();
      await save.click();
      await expect.poll(() => writes.length).toBe(1);
      expect(writes[0]!.method, 'one PUT, nothing published').toBe('PUT');
      expect(writes[0]!.path).toBe('/api/flows/1/draft');
      const saved = (writes[0]!.body as { doc: FlowDoc }).doc;
      expect(saved.blocks.find((b) => b.id === FIRST.id)!.at).toEqual({ x: FIRST.at.x + 64, y: FIRST.at.y + 24 });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a focused step shows its focus ring; arrows move it 8 px, Shift 40; Enter selects it', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, FIRST);
      await step.scrollIntoViewIfNeeded();
      // A key first, so the focus that follows is a keyboard focus (`:focus-visible`), as a Tab would give.
      await page.keyboard.press('Shift');
      await step.focus();
      expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null)).toBe(stepButtonName(FIRST));
      const cues = await cuesOf(step);
      expect(cues.ring, 'the focus ring is drawn in the accent hue').toBe(cues.accent);
      expect(cues.ringWidth).toBe('2px');
      expect(cues.ringContrast, 'the ring clears 3:1 on the step').toBeGreaterThanOrEqual(3);
      expect(cues.edge, 'an unselected step keeps its own edge').not.toBe(cues.accent);
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => placeOf(step)).toBe(at(FIRST.at.x + 8, FIRST.at.y));
      await page.keyboard.press('Shift+ArrowDown');
      await expect.poll(() => placeOf(step)).toBe(at(FIRST.at.x + 8, FIRST.at.y + 40));
      const y = await page.evaluate(() => window.scrollY);
      await page.keyboard.press('ArrowUp');
      await expect.poll(() => placeOf(step)).toBe(at(FIRST.at.x + 8, FIRST.at.y + 32));
      expect(await page.evaluate(() => window.scrollY), 'an arrow on a step moves the step, not the page').toBe(y);
      await shoot(page, `flows-move-keys-${width}-${theme}`);
      await page.keyboard.press('Enter');
      await expect.poll(() => rowOf(page, FIRST.title).getAttribute('aria-pressed')).toBe('true');
      expect(await page.getByText('unsaved changes', { exact: true }).isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('focus and selection read apart: one step selected and another focused, then the selected step focused', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const first = stepOf(page, FIRST);
      const second = stepOf(page, SECOND);
      await first.scrollIntoViewIfNeeded();
      await page.keyboard.press('Shift');
      await first.focus();
      await page.keyboard.press('Enter');   // select the first step
      await expect.poll(() => first.getAttribute('aria-pressed')).toBe('true');
      await page.keyboard.press('Tab');     // and focus the second by the keyboard
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null)).toBe(stepButtonName(SECOND));
      const sel = await cuesOf(first);
      const foc = await cuesOf(second);
      expect(sel.edge, 'the selected step: an accent edge').toBe(sel.accent);
      expect(sel.ring, 'the selected step, not focused: no focus ring').toBe('none');
      expect(foc.edge, 'the focused step, not selected: its own edge').not.toBe(foc.accent);
      expect(foc.ring, 'the focused step: the focus ring').toBe(foc.accent);
      expect(foc.ringContrast).toBeGreaterThanOrEqual(3);
      expect(await second.getAttribute('aria-pressed')).toBe('false');
      await shoot(page, `flows-move-focus-other-${width}-${theme}`);
      await page.keyboard.press('Shift+Tab');   // back to the selected step: both cues at once
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null)).toBe(stepButtonName(FIRST));
      const both = await cuesOf(first);
      expect(both.edge, 'still the selected edge').toBe(both.accent);
      expect(both.ring, 'and the focus ring on it').toBe(both.accent);
      expect(both.ringContrast).toBeGreaterThanOrEqual(3);
      await shoot(page, `flows-move-focus-selected-${width}-${theme}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it.runIf(width < 900)('a touch drag moves the step and scrolls nothing; the tap after it selects', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, FIRST);
      await step.scrollIntoViewIfNeeded();
      const box = (await step.boundingBox())!;
      const [cx, cy] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
      const scrolls = () => page.evaluate(() => ({
        page: window.scrollY,
        diagram: document.querySelector('svg[aria-label="The flow\'s diagram"]')!.parentElement!.scrollLeft,
      }));
      const before = await scrolls();
      // Chrome ignores `touch-action` on an svg's inner elements: without the diagram's own touchstart hold, the browser
      // takes this drag as a pan and sends pointercancel after two moves (measured 2026-12-01), and the step stays put.
      await step.evaluate((g) => {
        const w = window as unknown as { __cancels: number };
        w.__cancels = 0;
        g.addEventListener('pointercancel', () => { w.__cancels += 1; });
      });
      // A real touch, through the DevTools protocol (Playwright's touchscreen only taps).
      const cdp = await ctx.newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await touch('touchStart', cx, cy);
      for (let i = 1; i <= 6; i++) await touch('touchMove', cx + i * 8, cy + i * 4);
      await touch('touchEnd', cx + 48, cy + 24);
      await expect.poll(() => placeOf(step)).toBe(at(FIRST.at.x + 48, FIRST.at.y + 24));
      expect(await page.evaluate(() => (window as unknown as { __cancels: number }).__cancels), 'the browser took no pan').toBe(0);
      expect(await scrolls(), 'the touch moved the step, not the page or the diagram').toEqual(before);
      await shoot(page, `flows-move-touch-${width}-${theme}`);
      // The tap after a touch drag selects: no flag left over from the drag swallows it.
      const second = stepOf(page, SECOND);
      const b2 = (await second.boundingBox())!;
      await page.touchscreen.tap(b2.x + 20, b2.y + 20);
      await expect.poll(() => rowOf(page, SECOND.title).getAttribute('aria-pressed')).toBe('true');
      expect(await placeOf(second), 'a tap is not a move').toBe(at(SECOND.at.x, SECOND.at.y));
      // A pinch is never held: its first finger lands alone, so no touchstart is held, and its two-finger moves reach the
      // browser uncancelled; only a one-finger move of a touch that started on a step is (read after the diagram's own
      // listener, at the window). The zoom itself needs a mobile context this harness does not open; the landing note has
      // the measurement (fix round 1).
      await page.evaluate(() => {
        const w = window as unknown as { __held: string[] };
        w.__held = [];
        for (const t of ['touchstart', 'touchmove']) {
          window.addEventListener(t, (e) => { w.__held.push(`${t}:${(e as TouchEvent).touches.length}:${e.defaultPrevented ? 'held' : 'free'}`); });
        }
      });
      const b1 = (await step.boundingBox())!;
      const [px, py] = [Math.round(b1.x + 30), Math.round(b1.y + 30)];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py, id: 1 }, { x: px + 40, y: py, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: px - 20, y: py, id: 1 }, { x: px + 60, y: py, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      expect(await page.evaluate(() => (window as unknown as { __held: string[] }).__held), 'a pinch on a step: nothing held')
        .toEqual(['touchstart:1:free', 'touchstart:2:free', 'touchmove:2:free']);
      expect(await placeOf(step), 'a pinch is not a drag').toBe(at(FIRST.at.x + 48, FIRST.at.y + 24));
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
