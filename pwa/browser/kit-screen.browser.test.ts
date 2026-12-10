// The Kit place in a real Chrome over the production build (Kit W1 Task B2; `kit/KitScreen.tsx`, route `/kit`). Every read
// the screen makes is answered from a fixture (`/api/kit`, `/api/kit/drift`, `/api/kit/seed`): a seeded store of two packages
// (one carrying a hook), two sources, role layers and one project layer, and a drift answer with a same, a differs and an
// unmeasured row. Neutral names only: the repository is public.
//
// At 390 x 844 (a phone) and 1440 x 900 (a desk):
// - the screen loads from the three reads and draws its parts, and the page throws nothing;
// - nothing scrolls sideways (`scrollWidth - clientWidth` is 0);
// - every drift row is reachable: scrolled into view, it is visible and inside the page;
// - the layer editor's Remove and Add each send the expected PUT body to `/api/kit/layers/role/worker`, and the screen shows
//   the layer the door's answer left.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/kit-screen.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { DriftRow, KitDriftAnswer, KitPackage, KitStoreAnswer } from '../../shared/kit';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const pkg = (name: string, hookEvents: string[] = []): KitPackage => ({
  name, version: '1.2.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: ['skill-a'], agents: [], mcpServers: [], hookEvents },
});
/** A 60-character name with no break opportunity but its `@`, so a chip must wrap it inside the place or overflow. */
const LONG = `${'p'.repeat(51)}-long@market-a`;
const PACKAGES = [pkg('pkg-a@market-a'), pkg('pkg-b@market-a', ['PreToolUse']), pkg(LONG)];

const row = (over: Partial<DriftRow>): DriftRow => ({
  sessionId: 's1', account: 'acct-a', project: 'project-a', role: 'worker', state: 'same', why: null, kit: [], loadsNow: [],
  missing: [], extra: [], homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 }, userSourceLoads: false, ccrcPackage: 'read', ...over,
});
/** Kit W2: a reviewer's pin, quiet when it holds and launched clean, a warning when a package is missing on the fleet box. */
const pinOf = (record: 'ok' | 'package-absent', detail: string | null, mode: 'shadow' | 'live' = 'shadow', check: 'holds' | 'route-unmeasured' = 'holds') => ({ state: 'pinned' as const, check, pin: {
  mode, role: 'reviewer' as const, digest: 'ab12cd34ef56'.padEnd(64, '0'),
  entries: [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: LONG, version: '1.0.0', builtin: false }],
  ccrcVersion: '0123456789ab', at: 1, record, recordDetail: detail } });
const DRIFT: KitDriftAnswer = {
  ok: true, census: { homesRead: 2, homesUnread: 1 }, rolesAt: 1,
  rows: [
    row({ sessionId: 's-same', account: 'acct-a', role: 'reviewer', pin: pinOf('ok', null) }),
    row({ sessionId: 's-differs', account: 'acct-b', state: 'differs', missing: ['pkg-a@market-a', LONG], extra: ['pkg-x@market-a'],
      role: 'reviewer', pin: pinOf('package-absent', LONG), ccrcPackage: 'unreadable' }),
    row({ sessionId: 's-unmeasured', account: null, state: 'unmeasured', why: 'account-unmeasured' }),
    // Kit W2 fix round 1 (review 4464 F2): a live pin whose first launch recorded a refusal (a long package name to stress the line),
    // and one whose route the server could not read. Each is unmeasured with no reason of its own; its `launch` says why.
    row({ sessionId: 's-refused', account: 'acct-c', state: 'unmeasured', role: 'reviewer', pin: pinOf('package-absent', LONG, 'live'),
      launch: { state: 'refused', word: `package-absent:${LONG}` } }),
    row({ sessionId: 's-launch-unmeasured', account: 'acct-d', state: 'unmeasured', role: 'reviewer', pin: pinOf('ok', null, 'live', 'route-unmeasured'),
      launch: { state: 'unmeasured' } }),
  ],
};
/** Kit W4: the credential gateway's record, in shadow, with three long refusal words to stress the line's wrap. */
const gwRow = (outcome: string, kind: 'fleet' | 'hand' = 'hand') => ({
  at: 6, launch: { kind, id: kind === 'hand' ? 'hand-0123456789ab' : 's-same' }, service: 'linear', tool: 'linear_issue', lane: 'shadow' as const, outcome,
});
const GATEWAY: NonNullable<KitStoreAnswer['gateway']> = {
  counts: { live: {}, shadow: { pass: 1, 'launch-credential-unmeasured': 2, 'kit-lacks-service': 2, 'hand-write-refused': 1 } }, since: Date.now() - 3_600_000,
  last: [gwRow('hand-write-refused'), gwRow('kit-lacks-service'), gwRow('pass', 'fleet'), gwRow('kit-lacks-service'),
    gwRow('launch-credential-unmeasured'), gwRow('launch-credential-unmeasured')],
};
const storeOf = (workerPackages: readonly string[]): KitStoreAnswer => ({
  ok: true, seeded: true, seededAt: 5, packages: PACKAGES,
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'git', location: 'org-b/market-b', trusted: false }],
  layers: [
    { scope: 'role', key: 'worker', packages: workerPackages },
    { scope: 'role', key: 'reviewer', packages: ['pkg-a@market-a'] },
    { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a', LONG] },
  ],
  gateway: GATEWAY,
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

/** Inside the place, where the shell's panes (overflow-x hidden) hide an overflow from the document check above: every element
 *  of the place that is wider inside than out, and every chip or item whose right edge is past the place's. */
const overflowInside = (): string[] => {
  const place = document.querySelector<HTMLElement>('[data-kit-place]')!;
  const edge = place.getBoundingClientRect().right + 1;
  const bad: string[] = [];
  for (const el of [place, ...place.querySelectorAll<HTMLElement>('*')]) {
    if (el.getClientRects().length === 0) continue;
    const name = `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').slice(0, 24)}"`;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) bad.push(`scrollWidth ${name}`);
    if (el.matches('.kit-chip, .kit-item, .kit-note, .kit-name') && el.getBoundingClientRect().right > edge) bad.push(`right edge ${name}`);
  }
  return bad;
};

/** What a case answers instead of the seeded fixture (M2): an unseeded store with its preview, a refused read. */
interface KitCase {
  readonly store?: KitStoreAnswer;
  /** The body of `GET /api/kit/seed`; absent: seeded. */
  readonly seed?: unknown;
  /** What `POST /api/kit/seed` answers; absent: ok. */
  readonly apply?: { readonly status: number; readonly body: unknown };
  /** What `GET /api/kit/drift` answers; absent: the fixture's three rows. */
  readonly drift?: { readonly status: number; readonly body: unknown };
  /** What `GET /api/kit/services` answers; absent: one signed-out service (Kit W5). */
  readonly services?: { readonly status: number; readonly body: unknown };
  /** What `GET /api/coord/lane-arm` answers; absent: the OAuth services' row in Shadow (Kit W5). */
  readonly lanes?: unknown;
  /** The selectors that say the screen has drawn. */
  readonly ready?: readonly string[];
}

/** The services read the Kit page makes since Kit W5: one service, signed out, its homes measured. */
const SERVICES = { v: 1, services: [{ service: 'svc-a', host: 'host-a.example.org', adapter: 'svc-a', state: 'signed-out', signedInAt: null,
  expiresAt: null, tools: null, dropped: 0, homes: { n: 1, m: 2, unmeasured: 0 } }] };
/** The Shadow lanes read the Services part makes once on open: the OAuth services' row in Shadow. */
const LANES = { lanes: [{ lane: 'kit-gateway-oauth', stored: 'shadow', live: false, detail: null, updatedAt: 0, imported: null, marker: null }] };

async function openKit(width: number, kase: KitCase = {}) {
  const worker = ['pkg-a@market-a', 'pkg-b@market-a'];
  const fixture: AppFixture = {
    fleetFrames: [{ type: 'fleet', sessions: [] }],
    api: { '/health': { ok: true, build: null, caps: [] } },
  };
  const opened = await openApp(browser!, { skin: 'refined', theme: 'light', width }, fixture);
  const puts: { url: string; method: string; body: unknown }[] = [];
  let stored: readonly string[] = worker;
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // A later route takes precedence over the harness's own: the store answers from what the last PUT left, the others are fixed.
  await opened.ctx.route('**/api/kit', (route) => route.fulfill(json(kase.store ?? storeOf(stored))));
  // The step-up the screen shows after a `step-up-required` refusal reads its options here: no passkey enrolled, so the passphrase arm.
  await opened.ctx.route('**/api/auth/step-up/start', (route) => route.fulfill(json({ allowCredentialIdsB64url: [] })));
  await opened.ctx.route('**/api/kit/drift',(route) => route.fulfill(kase.drift === undefined ? json(DRIFT) : json(kase.drift.body, kase.drift.status)));
  await opened.ctx.route('**/api/kit/services', (route) => route.fulfill(kase.services === undefined ? json(SERVICES) : json(kase.services.body, kase.services.status)));
  await opened.ctx.route('**/api/coord/lane-arm', (route) => route.fulfill(json(kase.lanes === undefined ? LANES : kase.lanes)));
  await opened.ctx.route('**/api/kit/seed', (route) => {
    if (route.request().method() === 'POST') return route.fulfill(json(kase.apply?.body ?? { ok: true, seeded: true }, kase.apply?.status ?? 200));
    return route.fulfill(json(kase.seed ?? { ok: true, seeded: true }));
  });
  await opened.ctx.route('**/api/kit/layers/role/worker', async (route) => {
    const req = route.request();
    const body = JSON.parse(req.postData() ?? 'null') as { packages: string[] };
    puts.push({ url: new URL(req.url()).pathname, method: req.method(), body });
    stored = [...body.packages].sort();
    await route.fulfill(json({ ok: true, widened: false }));
  });
  await opened.page.goto(server!.origin + '/kit');
  for (const sel of kase.ready ?? ['[data-kit-drift-row]', '[data-kit-layer="role:worker"]']) await opened.page.waitForSelector(sel, { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250);
  return { ...opened, puts };
}

const chipsOf = (page: Page): Promise<string[]> =>
  page.$$eval('[data-kit-layer="role:worker"] [data-kit-layer-package]', (els) => els.map((e) => e.getAttribute('data-kit-layer-package') ?? ''));

describe.each([{ width: 390 }, { width: 1440 }])('the Kit screen at $width px', ({ width }) => {
  it('loads from its three reads, scrolls nowhere sideways, reaches every drift row and throws nothing', async () => {
    const { ctx, page, errors } = await openKit(width);
    try {
      expect(await page.evaluate(() => location.pathname)).toBe('/kit');
      expect(await page.$$eval('[data-kit-drift-row]', (r) => r.map((e) => e.getAttribute('data-kit-state')).sort())).toEqual(['differs', 'same', 'unmeasured', 'unmeasured', 'unmeasured']);
      expect(await page.$$eval('[data-kit-package]', (r) => r.length), 'three packages').toBe(3);
      expect(await page.$$eval('[data-kit-source]', (r) => r.length), 'two sources').toBe(2);
      expect(await page.$$eval('[data-kit-hook-warning]', (r) => r.length), 'the hook package carries a warning').toBeGreaterThanOrEqual(1);
      expect(await page.$$eval('[data-kit-layer]', (r) => r.map((e) => e.getAttribute('data-kit-layer'))), 'role layers, then the project layer').toContain('project:project-a');
      expect(await page.$('[data-kit-part="seed"]'), 'a seeded store draws no seed part').toBeNull();
      // Kit W2: each pinned row draws its one pin line, quiet or warning; the unpinned row draws none.
      expect(await page.$$eval('[data-kit-pin]', (r) => r.map((e) => [e.closest('[data-kit-drift-row]')?.getAttribute('data-kit-drift-row'), e.getAttribute('data-kit-pin')]).sort()))
        .toEqual([['s-differs', 'warn'], ['s-launch-unmeasured', 'warn'], ['s-refused', 'warn'], ['s-same', 'quiet']]);
      expect(await page.locator('[data-kit-drift-row="s-same"] [data-kit-pin]').textContent()).toBe('Pinned (shadow) · 2 packages · ab12cd34ef56');
      // Review 4464 F2: a refused and an unmeasured launch each draw their one warned line, and say it in words, with no generic
      // "not measured" beside them (their rows carry no reason of their own); a row with no live pin draws no launch line.
      expect(await page.$$eval('[data-kit-launch]', (r) => r.map((e) => [e.closest('[data-kit-drift-row]')?.getAttribute('data-kit-drift-row'), e.getAttribute('data-kit-launch'), e.className])))
        .toEqual([['s-refused', 'refused', 'kit-warning'], ['s-launch-unmeasured', 'unmeasured', 'kit-warning']]);
      expect(await page.locator('[data-kit-drift-row="s-refused"] [data-kit-launch]').textContent())
        .toBe(`Its launch is refused: a package is not on the fleet box (${LONG})`);
      expect(await page.locator('[data-kit-drift-row="s-launch-unmeasured"] [data-kit-launch]').textContent())
        .toBe('Whether its pin can launch could not be measured: the kit it was minted with could not be read');
      expect(await page.locator('[data-kit-drift-row="s-refused"] [data-kit-why]').count()).toBe(0);
      expect(await page.locator('[data-kit-drift-row="s-launch-unmeasured"] [data-kit-why]').count()).toBe(0);
      expect(await page.locator('[data-kit-drift-row="s-unmeasured"] [data-kit-why]').count()).toBe(1);
      // Review 4421 F4: a package that is not read draws its one warned line under the row, and a row of a read package none.
      expect(await page.$$eval('[data-kit-ccrc-package]', (r) => r.map((e) => [e.closest('[data-kit-drift-row]')?.getAttribute('data-kit-drift-row'), e.className])))
        .toEqual([['s-differs', 'kit-warning']]);
      expect(await page.locator('[data-kit-drift-row="s-differs"] [data-kit-ccrc-package]').textContent())
        .toBe('ccrc\'s own skills are not told apart: their package could not be read on the fleet box.');
      // Kit W4: the credential gateway's record line, drawn once, inside the place (its three refusal words are long).
      const gatewayLine = page.locator('[data-kit-gateway]');
      expect(await gatewayLine.count()).toBe(1);
      expect(await gatewayLine.textContent()).toMatch(/^Gateway \(shadow\): 6 calls since [^,]+, 1 would pass; last refusals: kit-lacks-service ×2, launch-credential-unmeasured ×2, hand-write-refused ×1$/);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place').toEqual([]);
      // M1: a chip's button never wraps its label: nowrap, and every chip button is as tall as the shortest (one line).
      const buttons = await page.$$eval('.kit-chip > button', (bs) => bs.map((b) => ({ ws: getComputedStyle(b).whiteSpace, h: b.getBoundingClientRect().height })));
      expect(buttons.length, 'chips carry buttons').toBeGreaterThan(0);
      expect(buttons.map((b) => b.ws), 'a chip button never wraps its label').toEqual(buttons.map(() => 'nowrap'));
      const oneLine = Math.min(...buttons.map((b) => b.h));
      expect(buttons.filter((b) => b.h > oneLine + 1), 'no chip button is taller than one line').toEqual([]);
      expect(await page.$$eval('[data-kit-layer="project:project-a"] [data-kit-layer-package]', (e) => e.map((x) => x.getAttribute('data-kit-layer-package'))), 'the long name is drawn').toContain(LONG);
      expect(await page.$$eval('[data-kit-names="missing"] .kit-chip', (e) => e.map((x) => x.textContent))).toContain(LONG);
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      for (const id of ['s-same', 's-differs', 's-unmeasured', 's-refused', 's-launch-unmeasured']) {
        const item = page.locator(`[data-kit-drift-row="${id}"]`);
        await item.scrollIntoViewIfNeeded();
        await expect.poll(() => item.isVisible()).toBe(true);
        const box = (await item.boundingBox())!;
        expect(box.x, `${id} starts inside the page`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${id} ends inside the page`).toBeLessThanOrEqual(vw + 0.5);
        expect(box.height, `${id} has a height`).toBeGreaterThan(0);
      }
      const shots = process.env['CCRC_SHOTS'];
      if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/kit-screen-${width}.png`, fullPage: true });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('the layer editor: Remove and Add each send the expected PUT body, and the layer shows the answer', async () => {
    const { ctx, page, errors, puts } = await openKit(width);
    try {
      expect(await chipsOf(page)).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
      await page.click('[data-kit-layer="role:worker"] button[aria-label="Remove pkg-a@market-a from worker"]');
      await expect.poll(async () => (await chipsOf(page)).join(',')).toBe('pkg-b@market-a');
      expect(puts).toEqual([{ url: '/api/kit/layers/role/worker', method: 'PUT', body: { packages: ['pkg-b@market-a'] } }]);
      await page.selectOption('[data-kit-layer="role:worker"] select[aria-label="Add a package to worker"]', 'pkg-a@market-a');
      await page.click('[data-kit-layer="role:worker"] button[aria-label="Add to worker"]');
      await expect.poll(async () => (await chipsOf(page)).join(',')).toBe('pkg-a@market-a,pkg-b@market-a');
      expect(puts.map((p) => p.body)).toEqual([{ packages: ['pkg-b@market-a'] }, { packages: ['pkg-b@market-a', 'pkg-a@market-a'] }]);
      expect(await page.evaluate(sideways), 'sideways scroll after the writes').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place after the writes').toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  // M2: the Seed part of an unseeded store (counts, left-out list, held roles, Apply) and a refused read, drawn and measured.
  const LEFT_OUT = `${'q'.repeat(50)}-left@market-z`;
  const unseededStore: KitStoreAnswer = {
    ok: true, seeded: false, seededAt: null, packages: PACKAGES,
    sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
    layers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a', LONG] }],
  };
  const preview = (held: string[]) => ({
    ok: true, seeded: false, roleLayersHeld: held,
    expect: { homesRead: 3, homesUnread: 2, digest: 'ab'.repeat(32) },
    plan: {
      homesRead: 3, homesUnread: ['acct-c', 'acct-d'], packages: [...PACKAGES, pkg(LEFT_OUT), { ...pkg('pkg-q'), source: '' }], sources: [], roleLayers: [],
      majority: ['pkg-a@market-a', LONG], leftOut: [{ name: LEFT_OUT, reason: 'untrusted-source' }, { name: 'pkg-q', reason: 'untrusted-source' }],
    },
  });
  const seedReady = ['[data-kit-drift-row]', '[data-kit-part="seed"] [data-kit-seed-counts]'] as const;

  it('the Seed part of an unseeded store: counts, left-out list and held roles are drawn, Apply is held and reachable, and nothing overflows', async () => {
    const { ctx, page, errors } = await openKit(width, { store: unseededStore, seed: preview(['worker', 'reviewer']), ready: seedReady });
    try {
      expect(await page.textContent('[data-kit-seed-counts]')).toBe('3 homes read, 2 homes not read (acct-c, acct-d)');
      expect(await page.$$eval('[data-kit-left-out] li', (e) => e.length), 'two left out').toBe(2);
      expect(await page.textContent('[data-kit-left-out]')).toContain(LEFT_OUT);
      expect(await page.textContent('[data-kit-roles-held]')).toContain('worker, reviewer');
      const apply = page.locator('[data-kit-part="seed"] button', { hasText: 'Apply the seed' });
      await apply.scrollIntoViewIfNeeded();
      expect(await apply.isDisabled(), 'Apply is held while a role layer stands').toBe(true);
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      const box = (await apply.boundingBox())!;
      expect(box.x, 'Apply starts inside the page').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, 'Apply ends inside the page').toBeLessThanOrEqual(vw + 0.5);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place').toEqual([]);
      const shots = process.env['CCRC_SHOTS'];
      if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/kit-screen-${width}-unseeded.png`, fullPage: true });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('Apply of an unseeded store asks to confirm it is you, and the confirm fits the page', async () => {
    const { ctx, page, errors } = await openKit(width, {
      store: unseededStore, seed: preview([]), ready: seedReady, apply: { status: 403, body: { ok: false, error: 'step-up-required' } },
    });
    try {
      const apply = page.locator('[data-kit-part="seed"] button', { hasText: 'Apply the seed' });
      await apply.scrollIntoViewIfNeeded();
      expect(await apply.isEnabled()).toBe(true);
      await apply.click();
      await page.waitForSelector('[data-kit-part="seed"] [data-step-up]', { timeout: 20_000 });
      const field = page.locator('[data-kit-part="seed"] [data-step-up]');
      await field.scrollIntoViewIfNeeded();
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      const box = (await field.boundingBox())!;
      expect(box.x, 'the confirm starts inside the page').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, 'the confirm ends inside the page').toBeLessThanOrEqual(vw + 0.5);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place').toEqual([]);
      const shots = process.env['CCRC_SHOTS'];
      if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/kit-screen-${width}-unseeded-confirm.png`, fullPage: true });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a refused read says which read failed in words, drawn inside the page, with the other parts still there', async () => {
    const { ctx, page, errors } = await openKit(width, {
      drift: { status: 503, body: { ok: false, error: 'census-unreadable' } }, ready: ['[data-kit-unread="drift"]', '[data-kit-layer="role:worker"]'],
    });
    try {
      const note = (await page.textContent('[data-kit-unread="drift"]'))!;
      expect(note).toContain('drift');
      expect(note).not.toContain('census-unreadable');
      expect(await page.$$('[data-kit-drift-row]'), 'no drift row is drawn').toHaveLength(0);
      expect(await page.$$('[data-kit-package]'), 'the packages are still drawn').toHaveLength(3);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(await page.evaluate(overflowInside), 'overflow inside the place').toEqual([]);
      const shots = process.env['CCRC_SHOTS'];
      if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/kit-screen-${width}-refused.png`, fullPage: true });
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a refused services read says so in words, and the page draws the rest and throws nothing (Kit W5 landing fix)', async () => {
    const { ctx, page, errors } = await openKit(width, {
      services: { status: 403, body: { ok: false, error: 'auth-off' } }, ready: ['[data-kit-unread="services"]', '[data-kit-layer="role:worker"]'],
    });
    try {
      const note = (await page.textContent('[data-kit-unread="services"]'))!;
      expect(note).toContain('service sign-ins');
      expect(note).not.toContain('auth-off');
      expect(await page.$$('[data-kit-service]'), 'no service row is drawn').toHaveLength(0);
      expect(await page.$$('[data-kit-package]'), 'the packages are still drawn').toHaveLength(3);
      expect(await page.$$('[data-kit-drift-row]'), 'the drift rows are still drawn').toHaveLength(5);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a lane answer with no list of lanes (the shape the page threw on) draws the services and throws nothing (Kit W5 landing fix)', async () => {
    const { ctx, page, errors } = await openKit(width, { lanes: {}, ready: ['[data-kit-service]', '[data-kit-layer="role:worker"]'] });
    try {
      expect(await page.$$('[data-kit-service]'), 'the one service is drawn').toHaveLength(1);
      expect(await page.$$('[data-kit-service-homes]'), 'the fallback line stays: only a Live lane hides it').toHaveLength(1);
      expect(await page.$$('[data-kit-package]'), 'the packages are still drawn').toHaveLength(3);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
