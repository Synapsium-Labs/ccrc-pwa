// Flows wave 5a in a real Chrome over the production build: a step on the editor's diagram moves by a real pointer drag, by the
// arrow keys, and by a real touch drag in the phone emulation (flows design 2026-11-19 §9, §10 item 5;
// `plans/2026-11-20-flows-w5a.md`; `flows/FlowDiagram.tsx`, `flows/flowEdits.ts#moveBlock`). The builder measured pointer
// capture and touch only in jsdom; this file is the walk that plan owed. Every read is answered from a fixture
// (`/api/flows/1`, the draft's PUT), the flow is the shipped skeleton, and neutral names only: the repository is public.
//
// At 390 x 844 (a phone, touch) and 1440 x 900 (a desk), light and dark:
// - a mouse drag moves the step live, then snaps it to the 8 px grid on release; the click it ends with selects nothing;
// - the focused step shows a ring in the accent hue, an arrow key moves it 8 px and Shift with an arrow 40;
// - a moved step is an unsaved change, Save draft sends one PUT carrying its place, and nothing publishes;
// - at 390 a touch drag moves the step and neither the page nor the diagram's own box scrolls, and the tap after it selects;
// - nothing scrolls sideways, and the page throws nothing.
// A walk on a real phone is not made here (the task note names it as a known limit).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/flows-move.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { PHOSPHOR } from '@ccrc/ui';
import { skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowDoc } from '../../shared/flows';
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

const stepOf = (page: Page, title: string): Locator => page.getByRole('button', { name: `${title}: arrow keys move it` });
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
      const step = stepOf(page, FIRST.title);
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

  it('a focused step shows the accent ring; arrows move it 8 px, Shift 40; Enter selects it', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, FIRST.title);
      await step.scrollIntoViewIfNeeded();
      // A key first, so the focus that follows is a keyboard focus (`:focus-visible`), as a Tab would give.
      await page.keyboard.press('Shift');
      await step.focus();
      expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null)).toBe(`${FIRST.title}: arrow keys move it`);
      const ring = await step.locator('rect').evaluate((r) => {
        const s = getComputedStyle(r);
        const probe = document.createElement('i');
        probe.style.color = 'var(--accent)';
        document.body.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return { stroke: s.stroke, width: s.strokeWidth, accent };
      });
      expect(ring.stroke, 'the focused step is outlined in the accent hue').toBe(ring.accent);
      expect(ring.width).toBe('2px');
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

  it.runIf(width < 900)('a touch drag moves the step and scrolls nothing; the tap after it selects', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, FIRST.title);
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
      const second = stepOf(page, SECOND.title);
      const b2 = (await second.boundingBox())!;
      await page.touchscreen.tap(b2.x + 20, b2.y + 20);
      await expect.poll(() => rowOf(page, SECOND.title).getAttribute('aria-pressed')).toBe('true');
      expect(await placeOf(second), 'a tap is not a move').toBe(at(SECOND.at.x, SECOND.at.y));
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
