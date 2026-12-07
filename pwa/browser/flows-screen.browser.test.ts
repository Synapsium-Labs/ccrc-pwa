// The Flows place in a real Chrome over the production build (flows design 2026-11-19 §9, waves 1 and 1b; `flows/FlowsScreen.tsx`,
// routes `/flows` and `/flows/:id`). Every read the screen makes is answered from a fixture (`/api/flows`, `/api/flows/1`): one
// flow, a copy of a template, never published, and the template list. Neutral names only: the repository is public.
//
// At 390 x 844 (a phone) and 1440 x 900 (a desk):
// - the list loads from its read, draws the flow and the template, and the page throws nothing;
// - the editor loads from its read and draws the diagram, the outline and the versions; selecting a step in the outline opens
//   it in the inspector, and every outline step is reachable inside the page;
// - Publish sends one POST to `/api/flows/1/publish` and the screen shows the version the door's answer left;
// - nothing scrolls sideways (`scrollWidth - clientWidth` is 0).
// - wave 2: "Use for new programmes" sends one PUT to `/api/flows/default`, the editor then offers "Stop using…", a pinned
//   flow shows its pin, its delete is refused `flow-pinned` and said in words, and the list marks the default and the pin.
// - wave 3a: a pinned flow's page reads `/api/flows/1/programmes` once and lists each programme with its step and the fact read.
// - wave 3b: a programme's newest reported outcome shows under it, with what the flow would do, said as not acted on.
// Nothing here runs a flow: waves 1 to 3b are definitions, the store, the doors, the editor, sharing, the pin, reads and a
// shadow record.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/flows-screen.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { validateFlow, type FlowAnswer, type FlowDoc, type FlowsListAnswer } from '../../shared/flows';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

/** A small flow that keeps every rule: each protocol step once, every outcome led somewhere, a fix round back to the build. */
const DOC: FlowDoc = {
  schema: 1,
  title: 'Flow A',
  start: 'plan',
  blocks: [
    { id: 'plan', kind: 'instruction', title: 'Write the plan', role: 'coordinator', prompt: 'Write the plan at {{plan.path}}.',
      outcomes: ['done'], at: { x: 24, y: 96 } },
    { id: 'open-wave', kind: 'protocol', title: 'Open the wave', role: 'coordinator', step: 'open-wave', outcomes: ['opened'], at: { x: 264, y: 96 } },
    { id: 'dispatch', kind: 'protocol', title: 'Dispatch the wave', role: 'coordinator', step: 'dispatch', outcomes: ['dispatched'], at: { x: 504, y: 96 } },
    { id: 'build', kind: 'instruction', title: 'Build, test first', role: 'worker', prompt: 'Build the tasks of {{wave.tasks}}, a failing test first.',
      outcomes: ['done'], at: { x: 504, y: 270 } },
    { id: 'verify', kind: 'protocol', title: 'Wave done, re-measured', role: 'coordinator', step: 'verify', outcomes: ['verified'], at: { x: 264, y: 270 } },
    { id: 'review', kind: 'protocol', title: 'Review run', role: 'reviewer', step: 'review', outcomes: ['clean', 'findings'], at: { x: 24, y: 270 } },
    { id: 'merged', kind: 'gate', title: 'PR merged', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' },
      outcomes: ['merged'], at: { x: 24, y: 450 } },
    { id: 'close-wave', kind: 'protocol', title: 'Close the wave', role: 'coordinator', step: 'close-wave', outcomes: ['next-wave', 'last'], at: { x: 264, y: 450 } },
    { id: 'end', kind: 'protocol', title: 'Programme ends', role: 'coordinator', step: 'end', outcomes: [], at: { x: 504, y: 450 } },
  ],
  edges: [
    { from: 'plan', outcome: 'done', to: 'open-wave' },
    { from: 'open-wave', outcome: 'opened', to: 'dispatch' },
    { from: 'dispatch', outcome: 'dispatched', to: 'build' },
    { from: 'build', outcome: 'done', to: 'verify' },
    { from: 'verify', outcome: 'verified', to: 'review' },
    { from: 'review', outcome: 'findings', to: 'build' },
    { from: 'review', outcome: 'clean', to: 'merged' },
    { from: 'merged', outcome: 'merged', to: 'close-wave' },
    { from: 'close-wave', outcome: 'next-wave', to: 'open-wave' },
    { from: 'close-wave', outcome: 'last', to: 'end' },
  ],
};

const SUMMARY = { id: 1, title: 'Flow A', source: { template: 'template-a', version: 1 }, updatedAt: 1, latestVersion: null };
const LIST: FlowsListAnswer = {
  flows: [SUMMARY],
  templates: [{ id: 'template-a', version: 1, title: 'Template A', note: 'A shipped method, for the fixture.', doc: DOC }],
};
const answerOf = (versions: readonly number[]): FlowAnswer => ({
  flow: { ...SUMMARY, latestVersion: versions.at(-1) ?? null },
  draft: { ok: true, doc: DOC }, problems: [], versions: versions.map((version) => ({ version, publishedAt: 1_796_000_000_000 })),
});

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

async function openFlows(width: number, path: string, ready: string) {
  const fixture: AppFixture = {
    fleetFrames: [{ type: 'fleet', sessions: [] }],
    api: { '/health': { ok: true, build: null, caps: [] } },
  };
  const opened = await openApp(browser!, { skin: 'refined', theme: 'light', width }, fixture);
  const posts: string[] = [];
  let versions: number[] = [];
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // A later route takes precedence over the harness's own: the flow answers from what the last publish left.
  await opened.ctx.route('**/api/flows', (route) => route.fulfill(json(LIST)));
  await opened.ctx.route('**/api/flows/1', (route) => route.fulfill(json(answerOf(versions))));
  await opened.ctx.route('**/api/flows/1/publish', async (route) => {
    posts.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    versions = [...versions, versions.length + 1];
    await route.fulfill(json({ ok: true, version: versions.at(-1) }));
  });
  await opened.page.goto(server!.origin + path);
  await opened.page.waitForSelector(ready, { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250);
  return { ...opened, posts };
}

const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

it('the fixture flow keeps every rule, so Publish is offered', () => {
  expect(validateFlow(DOC)).toEqual([]);
});

describe.each([{ width: 390 }, { width: 1440 }])('the Flows screen at $width px', ({ width }) => {
  it('the list loads from its read, draws the flow and the template, scrolls nowhere sideways and throws nothing', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows', 'text=Template A');
    try {
      expect(await page.evaluate(() => location.pathname)).toBe('/flows');
      await expect.poll(() => page.getByText('Flow A', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByRole('button', { name: 'Use template' }).count(), 'one template, one Use template').toBe(1);
      expect(await page.getByRole('button', { name: 'Import a file' }).count()).toBe(1);
      if (width >= 1200) {
        // At a roomy desk the Refined bar draws Flows as a tab, current here (D-8889: a desk place).
        expect(await page.locator('nav[aria-label="Primary"] [aria-current="page"]').textContent()).toBe('Flows');
      }
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      await shoot(page, `flows-list-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('the editor draws the diagram, the outline and the versions; a step opens in the inspector; every step is inside the page', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows/1', '.flow-step');
    try {
      expect(await page.locator('svg[aria-label="The flow\'s diagram"]').count(), 'the diagram is drawn').toBe(1);
      expect(await page.locator('.flow-step').count(), 'one outline row per block').toBe(DOC.blocks.length);
      expect(await page.getByText('Nothing published yet.').isVisible()).toBe(true);
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      const rows = page.locator('.flow-step');
      for (let i = 0; i < DOC.blocks.length; i++) {
        const row = rows.nth(i);
        await row.scrollIntoViewIfNeeded();
        await expect.poll(() => row.isVisible()).toBe(true);
        const box = (await row.boundingBox())!;
        expect(box.x, `step ${i} starts inside the page`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `step ${i} ends inside the page`).toBeLessThanOrEqual(vw + 0.5);
      }
      // By its title line: other rows name it too, in their outcomes ("findings → Build, test first").
      const build = page.locator('.flow-step').filter({ has: page.getByText('Build, test first', { exact: true }) });
      await build.scrollIntoViewIfNeeded();
      await build.click();
      await expect.poll(() => build.getAttribute('aria-pressed')).toBe('true');
      const prompt = page.locator('textarea.flow-prompt');
      await prompt.scrollIntoViewIfNeeded();
      expect(await prompt.inputValue()).toBe('Build the tasks of {{wave.tasks}}, a failing test first.');
      const box = (await prompt.boundingBox())!;
      expect(box.x + box.width, 'the prompt ends inside the page').toBeLessThanOrEqual(vw + 0.5);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shoot(page, `flows-editor-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('Publish sends one POST and the screen shows the version the answer left', async () => {
    const { ctx, page, errors, posts } = await openFlows(width, '/flows/1', '.flow-step');
    try {
      const publish = page.getByRole('button', { name: 'Publish v1' });
      expect(await publish.isEnabled(), 'a flow with no problems can be published').toBe(true);
      await publish.click();
      await expect.poll(() => page.getByText('Published as version 1.').isVisible()).toBe(true);
      expect(posts).toEqual(['POST /api/flows/1/publish']);
      await expect.poll(() => page.getByRole('button', { name: 'Save v1 as a file' }).count()).toBe(1);
      expect(await page.getByRole('button', { name: 'Publish v2' }).count(), 'the next version is offered').toBe(1);
      expect(await page.evaluate(sideways), 'sideways scroll after the publish').toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Kit wave 15 PR A: Publish takes the account gate's step-up. A publish answered `step-up-required` shows the editor's one
  // step (the passphrase arm: the fixture box has no passkey) and says nothing changed; nothing scrolls sideways.
  it('Kit wave 15: a publish answered step-up-required shows the step and says nothing changed', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows/1', '.flow-step');
    try {
      const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const posts: string[] = [];
      await ctx.route('**/api/flows/1/publish', async (route) => {
        posts.push(route.request().method());
        await route.fulfill(json({ ok: false, error: 'step-up-required' }, 403));
      });
      await ctx.route('**/api/auth/step-up/start', (route) => route.fulfill(json({ allowCredentialIdsB64url: [] })));
      await page.getByRole('button', { name: 'Publish v1' }).click();
      await expect.poll(() => page.getByText("Changing this flow needs a fresh check that it's you.").isVisible()).toBe(true);
      expect(await page.getByText("Nothing changed yet. Confirm it's you, then press Publish again.").isVisible()).toBe(true);
      await expect.poll(() => page.getByLabel('Passphrase').isVisible()).toBe(true);
      expect(posts, 'one publish, never re-sent by the step').toEqual(['POST']);
      expect(await page.evaluate(sideways), 'sideways scroll with the step showing').toBe(0);
      await shoot(page, `flows-step-up-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Flows wave 2: the operator names the flow new programmes pin, a pinned flow says so, and its delete is refused in words.
  it('wave 2: Use for new programmes sends one PUT, the default and the pin show, and a pinned flow is not deleted', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows', 'text=Template A');
    try {
      let isDefault = false;
      const puts: unknown[] = [];
      const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const pinned = { ...SUMMARY, latestVersion: 1, pinnedBy: 1 };
      await ctx.route('**/api/flows', (route) => route.fulfill(json({ ...LIST, flows: [pinned], defaultFlowId: isDefault ? 1 : null })));
      await ctx.route('**/api/flows/1', (route) => route.fulfill(route.request().method() === 'DELETE'
        ? json({ ok: false, error: 'flow-pinned', detail: 'pinned by 1 programme' }, 409)
        : json({ ...answerOf([1]), flow: pinned, isDefault })));
      // Since wave 3a a pinned flow's page also asks for the programmes on it.
      await ctx.route('**/api/flows/1/programmes', (route) => route.fulfill(json({ programmes: [] })));
      await ctx.route('**/api/flows/default', async (route) => {
        puts.push(`${route.request().method()} ${route.request().postData()}`);
        isDefault = (JSON.parse(route.request().postData() ?? '{}') as { flowId: unknown }).flowId === 1;
        await route.fulfill(json({ ok: true, defaultFlowId: isDefault ? 1 : null }));
      });
      await page.goto(server!.origin + '/flows/1');
      await page.waitForSelector('.flow-step', { timeout: 20_000 });
      await expect.poll(() => page.getByText('pinned by 1 programme', { exact: true }).isVisible()).toBe(true);
      const use = page.getByRole('button', { name: 'Use for new programmes' });
      await use.scrollIntoViewIfNeeded();
      await use.click();
      await expect.poll(() => page.getByRole('button', { name: 'Stop using for new programmes' }).count()).toBe(1);
      expect(puts).toEqual(['PUT {"flowId":1}']);
      expect(await page.getByText('New programmes pin this flow\'s newest version.').isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll with the default shown').toBe(0);
      await shoot(page, `flows-editor-default-${width}`);
      const del = page.getByRole('button', { name: 'Delete this flow' });
      await del.scrollIntoViewIfNeeded();
      await del.click();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await expect.poll(() => page.getByText('Not deleted: it is pinned by 1 programme, and a pinned flow is kept').isVisible()).toBe(true);
      expect(await page.evaluate(() => location.pathname), 'a refused delete stays on the flow').toBe('/flows/1');
      await page.goto(server!.origin + '/flows');
      await page.waitForSelector('text=Template A', { timeout: 20_000 });
      await expect.poll(() => page.getByText('new programmes', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText('pinned by 1 programme', { exact: true }).isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll in the list').toBe(0);
      await shoot(page, `flows-list-default-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Flows wave 3a: a pinned flow's page lists the programmes on it, each with the step it is on and the run fact read.
  it('wave 3a: a pinned flow lists its programmes, each on its step with the fact it read, and nothing scrolls sideways', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows', 'text=Template A');
    try {
      const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const pinned = { ...SUMMARY, latestVersion: 1, pinnedBy: 2 };
      const reads: string[] = [];
      await ctx.route('**/api/flows/1', (route) => route.fulfill(json({ ...answerOf([1]), flow: pinned })));
      await ctx.route('**/api/flows/1/programmes', async (route) => {
        reads.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
        await route.fulfill(json({ programmes: [
          { slug: 'programme-a', title: 'Programme A', version: 1,
            position: { blockId: 'build', blockTitle: 'Build, test first', why: 'run 12 is working (wave 2 of 3)' } },
          { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' } },
        ] }));
      });
      await page.goto(server!.origin + '/flows/1');
      await page.waitForSelector('.flow-step', { timeout: 20_000 });
      const section = page.getByText('Programmes on this flow', { exact: true });
      await expect.poll(() => section.count()).toBe(1);
      await section.scrollIntoViewIfNeeded();
      await expect.poll(() => page.getByText('Programme A', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText('v1 · Build, test first', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText('run 12 is working (wave 2 of 3)', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText('v1 · not on a step', { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText('before the first wave', { exact: true }).isVisible()).toBe(true);
      expect(reads).toEqual(['GET /api/flows/1/programmes']);
      expect(await page.evaluate(sideways), 'sideways scroll with the programmes shown').toBe(0);
      await shoot(page, `flows-editor-programmes-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Flows wave 3b: a programme's newest reported outcome, and what the flow would do, said as not acted on. The longest line
  // the engine words (`send <role> <block> bytes=<n> missing=<vars>`) wraps inside the page.
  it('wave 3b: the last reported outcome shows under its programme, as not acted on, and nothing scrolls sideways', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows', 'text=Template A');
    try {
      const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const pinned = { ...SUMMARY, latestVersion: 1, pinnedBy: 1 };
      await ctx.route('**/api/flows/1', (route) => route.fulfill(json({ ...answerOf([1]), flow: pinned })));
      await ctx.route('**/api/flows/1/programmes', (route) => route.fulfill(json({ programmes: [
        { slug: 'programme-a', title: 'Programme A', version: 1,
          position: { blockId: 'build', blockTitle: 'Build, test first', why: 'run 12 is working (wave 2 of 3)' },
          lastOutcome: { blockId: 'brainstorm', blockTitle: 'Brainstorm the design', outcome: 'done', nextBlock: 'write-plan',
            wouldSend: 'send coordinator write-plan bytes=1834 missing=spec.path,plan.path', at: 1 } },
      ] })));
      await page.goto(server!.origin + '/flows/1');
      await page.waitForSelector('.flow-step', { timeout: 20_000 });
      const line = page.getByText('Last reported: Brainstorm the design → done; the flow would send coordinator write-plan '
        + 'bytes=1834 missing=spec.path,plan.path', { exact: true });
      await expect.poll(() => line.count()).toBe(1);
      await line.scrollIntoViewIfNeeded();
      expect(await line.isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll with the outcome shown').toBe(0);
      await shoot(page, `flows-editor-outcome-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // Kit wave 15 B6: the entry line and the earlier-report line under a programme's last outcome. The longest entry a hold
  // words (`held missing <vars>`) and a long block title wrap inside the page.
  it('B6: the entry line and the earlier-report line show under the last outcome, and nothing scrolls sideways', async () => {
    const { ctx, page, errors } = await openFlows(width, '/flows', 'text=Template A');
    try {
      const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const pinned = { ...SUMMARY, latestVersion: 1, pinnedBy: 1 };
      await ctx.route('**/api/flows/1', (route) => route.fulfill(json({ ...answerOf([1]), flow: pinned })));
      await ctx.route('**/api/flows/1/programmes', (route) => route.fulfill(json({ programmes: [
        { slug: 'programme-a', title: 'Programme A', version: 1,
          position: { blockId: 'build', blockTitle: 'Build, test first', why: 'run 12 is working (wave 2 of 3)' },
          lastOutcome: { blockId: 'brainstorm', blockTitle: 'Brainstorm the design with the whole team before any plan is written',
            outcome: 'done', nextBlock: 'write-plan', wouldSend: 'send coordinator write-plan bytes=1834 missing=spec.path,plan.path', at: 2,
            entered: 'held missing spec.path plan.path wave.tasks review.report programme.slug run.id',
            prior: { nextBlock: 'write-plan' } } },
      ] })));
      await page.goto(server!.origin + '/flows/1');
      await page.waitForSelector('.flow-step', { timeout: 20_000 });
      const entry = page.getByText('held: missing spec.path plan.path wave.tasks review.report programme.slug run.id', { exact: true });
      const prior = page.getByText('the coordinator then reported Brainstorm the design with the whole team before any plan is written, '
        + 'not where the flow led', { exact: true });
      await expect.poll(() => entry.count()).toBe(1);
      await expect.poll(() => prior.count()).toBe(1);
      await prior.scrollIntoViewIfNeeded();
      expect(await entry.isVisible()).toBe(true);
      expect(await prior.isVisible()).toBe(true);
      expect(await page.evaluate(sideways), 'sideways scroll with the entry and earlier-report lines shown').toBe(0);
      await shoot(page, `flows-editor-entry-${width}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
