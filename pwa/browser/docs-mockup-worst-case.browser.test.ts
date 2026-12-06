// The frame's worst case against its render budget (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-
// pages.md`, Task LIB.8; design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §10 item 5). Production
// artefacts only: `parseMockup`, `extractMockupRefs`, `planMockupAssets`, `loadMockupAssets` with the console's listed reader (the
// real library texts, digest-checked), `buildMockupSrcdoc` with M2a's `keep` opening, and `MockupFrame`'s attributes.
//
// Two blocks:
//   the worst case, built            always: the page `worst-case-page.mjs` writes is built through the real planner and builder
//                                    with a full seed. While the cap carries the listed files' and the seed's terms (`GROWN`), it
//                                    answers ok with no row skipped or failed, is at most the cap before any padding (so the
//                                    cap's terms are enough), and pads to the cap exactly. At the cap LIB-2 left after LIB.8's
//                                    miss (D-9485), it answers ok, cut: nothing failed, and a use the cap cannot hold is
//                                    `skipped:over-budget`. Its plain form, built with a `none` opening, fits the reverted cap
//                                    either way (review 5052's F5).
//   the measurement                  only under `CCRC_MEASURE=1` (`measurement.ts#MEASURE`) and while `GROWN`, so CI never times
//                                    it and a reverted cap is never timed again (a miss is never re-run): the base
//                                    (today's worst case, the plain form padded to `MOCKUP_PAGE_SRCDOC_CHARS`, no seed) five
//                                    opens, then the worst case padded to `MOCKUP_MAX_SRCDOC_CHARS` five opens, each timed from
//                                    setting `srcdoc` to the frame's `load`, beside the page's own clock. One WORST-CASE-MEASURE
//                                    line per block. A base median over E4's recorded worst (1 350 ms) means the box is too
//                                    loaded to judge: the verdict is unmeasured and nothing is asserted. Otherwise the worst
//                                    case's median is at most the budget, 2 000 ms.
//
// Run: `( cd pwa && CCRC_MEASURE=1 CCRC_CHROME=<a desktop Chromium full build> ./node_modules/.bin/vitest run --silent=false
// --config vitest.browser.config.ts browser/docs-mockup-worst-case.browser.test.ts )`, through `ccrc test`, alone.
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { DOC_SECTION_SLUGS, DOCS_MAX_DOC_BYTES, type DocPin } from '../../shared/docs';
import { PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES, type PageMemorySeed } from '../../shared/pageMemory';
import { MockupFrame, mockupFrameProps } from '../src/docs/MockupFrame';
import { MOCKUP_MAX_SRCDOC_CHARS } from '../src/docs/mockup/frameCap';
import { buildMockupSrcdoc, extractMockupRefs, loadMockupAssets } from '../src/docs/mockup/load';
import { MEMORY_HELPER_CHARS } from '../src/docs/mockup/memoryHelper';
import type { KeepOpening, MemoryOpening } from '../src/docs/mockup/memoryWire';
import { parseMockup } from '../src/docs/mockup/parse';
import { planMockupAssets } from '../src/docs/mockup/plan';
import {
  MOCKUP_CSP, MOCKUP_MAX_ASSET_BYTES, MOCKUP_MAX_ASSETS, MOCKUP_PAGE_SRCDOC_CHARS, metaFor, mockupCspWithThree,
} from '../src/docs/mockup/policy';
import type { MockupContext } from '../src/docs/mockup/ports';
import { BLOB_1, COMMIT_A, entry, treeOk } from '../test/docsFixtures';
import { sharedDist } from './app';
import { resolveChrome, startOrigins, type Origins } from './harness';
import { MEASURE } from './measurement';
// @ts-expect-error -- `worst-case-page.mjs` is plain JavaScript with no declaration file, so node runs its writer as it is; its
// shape is typed by `WorstCaseGenerator` below.
import * as generator from './worst-case-page.mjs';

/** What `worst-case-page.mjs` exports, as this case reads it. */
interface WorstCaseGenerator {
  readonly WORST_CASE_PAGE_BYTES: number;
  readonly WORST_CASE_ASSETS: number;
  readonly WORST_CASE_ASSET_TOTAL_BYTES: number;
  readonly WORST_CASE_SEED_KEYS: number;
  readonly WORST_CASE_MODULE_ADDRESSES: readonly string[];
  readonly WORST_CASE_CLASSIC_ADDRESSES: readonly string[];
  worstCasePage(opts?: { readonly listed?: boolean; readonly seed?: boolean }): string;
  worstCaseAssets(): Record<string, Uint8Array<ArrayBuffer>>;
  worstCaseSeedEntries(): [string, string][];
}
const {
  WORST_CASE_ASSETS, WORST_CASE_ASSET_TOTAL_BYTES, WORST_CASE_CLASSIC_ADDRESSES, WORST_CASE_MODULE_ADDRESSES, WORST_CASE_PAGE_BYTES,
  WORST_CASE_SEED_KEYS, worstCaseAssets, worstCasePage, worstCaseSeedEntries,
} = generator as WorstCaseGenerator;

const PROJECT = 'demo';
const SECTION = DOC_SECTION_SLUGS[0]!;
/** The budget (the plan's call, stated before anything was measured): the median of five opens, in milliseconds. */
const BUDGET_MS = 2_000;
/** E4's recorded worst (base spec 2026-10-01): a base median over it means the box is too loaded to judge. */
const E4_WORST_MS = 1_350;
const OPENS = 5;

/** The seed of 1 000 keys whose keys and values' JSON texts total 256 KiB (`worst-case-page.mjs`). */
const SEED: PageMemorySeed = {
  nonce: '0123456789abcdef0123456789abcdef', epoch: 1, revision: WORST_CASE_SEED_KEYS,
  values: worstCaseSeedEntries().map(([k, v], i) => [k, JSON.stringify(v), i + 1] as const),
};
const KEEP: KeepOpening = {
  mode: 'keep', target: { kind: 'folder', label: 'lab', section: SECTION, path: 'worst-case.html' }, place: { kind: 'folder' }, seed: SEED,
};

const pinOf = (p: string): DocPin => ({ kind: 'committed', commit: COMMIT_A, servedRef: 'refs/remotes/origin/main', section: SECTION, path: p });

interface Built { readonly page: string; readonly verdicts: readonly string[] }

/** The page built as the viewer builds it, scripted, with its 64 siblings and the console's listed reader. */
async function build(html: string, memory: MemoryOpening | undefined): Promise<Built> {
  const parsed = parseMockup(html);
  if (!parsed.ok) throw new Error(`the page was refused by the pre-scan: ${JSON.stringify(parsed.prescan)}`);
  const files = new Map(Object.entries(worstCaseAssets()));
  const siblings = [...files].map(([p, b]) => entry(SECTION, p, { committed: { kind: 'file', blob: BLOB_1, size: b.byteLength } }));
  const context: MockupContext = { project: PROJECT, pin: pinOf('worst-case.html'), tree: treeOk({ entries: [entry(SECTION, 'worst-case.html'), ...siblings] }) };
  const plan = planMockupAssets(extractMockupRefs(parsed.doc, `${SECTION}/worst-case.html`).refs, context);
  const reader = {
    read: async (pin: DocPin) => {
      const b = files.get(pin.path);
      return b === undefined ? { kind: 'failed' as const, failure: 'missing' } : { kind: 'ok' as const, bytes: new Uint8Array(b) };
    },
  };
  const result = await loadMockupAssets(plan, reader, new AbortController().signal);
  const built = buildMockupSrcdoc(parsed.doc, result, [], true, memory);
  if (!built.ok) throw new Error(`the build was refused: ${built.why}, ${built.chars} characters against ${built.cap}`);
  return { page: built.page, verdicts: built.plan.rows.map((r) => r.verdict.v + ('why' in r.verdict ? `:${String(r.verdict.why)}` : '')) };
}

/** `page` with one inert comment of ASCII filler at the end of its body, so its length is `to` exactly. */
function padTo(page: string, to: number): { readonly page: string; readonly filler: number } {
  const end = page.lastIndexOf('</body>');
  if (end < 0) throw new Error('the built page has no body end');
  const filler = to - page.length - '<!---->'.length;
  if (filler < 0) throw new Error(`the built page (${page.length}) is already past ${to}`);
  return { page: `${page.slice(0, end)}<!--${'x'.repeat(filler)}-->${page.slice(end)}`, filler };
}

const median = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** The cap LIB-2 leaves when LIB.8 misses (review 5052's F5): the page part, the helper with its element and the longer meta. */
const REVERTED = MOCKUP_PAGE_SRCDOC_CHARS + MEMORY_HELPER_CHARS + '<script></script>'.length
  + metaFor(mockupCspWithThree([])).length - metaFor(MOCKUP_CSP).length;
/** Whether the cap carries the listed files' and the seed's terms (LIB.7's grown cap) or is the reverted one. */
const GROWN = MOCKUP_MAX_SRCDOC_CHARS > REVERTED;

let worst: Built;
let plain: Built;

describe('the worst case, built through the real planner and builder (LIB.8)', () => {
  beforeAll(async () => {
    worst = await build(worstCasePage(), KEEP);
    plain = await build(worstCasePage({ listed: false, seed: false }), { mode: 'none' });
  }, 240_000);

  it('the generator\'s figures are the constants they stand for', () => {
    expect(WORST_CASE_PAGE_BYTES).toBe(DOCS_MAX_DOC_BYTES);
    expect(worstCasePage().length).toBe(DOCS_MAX_DOC_BYTES);
    expect(worstCasePage({ listed: false, seed: false }).length).toBe(DOCS_MAX_DOC_BYTES);
    expect(WORST_CASE_ASSETS).toBe(MOCKUP_MAX_ASSETS);
    expect(WORST_CASE_ASSET_TOTAL_BYTES).toBe(MOCKUP_MAX_ASSET_BYTES);
    const assets = Object.values(worstCaseAssets());
    expect(assets).toHaveLength(MOCKUP_MAX_ASSETS);
    expect(assets.reduce((n, b) => n + b.byteLength, 0)).toBe(MOCKUP_MAX_ASSET_BYTES);
    expect(SEED.values).toHaveLength(PAGE_MEMORY_MAX_KEYS);
    const enc = new TextEncoder();
    expect(SEED.values.reduce((n, [k, v]) => n + enc.encode(k).byteLength + enc.encode(v).byteLength, 0)).toBe(PAGE_MEMORY_MAX_PAGE_BYTES);
  });

  it.runIf(GROWN)('answers ok with every listed file written and every asset inlined, and is at most the cap before any padding', () => {
    const listed = WORST_CASE_CLASSIC_ADDRESSES.length + WORST_CASE_MODULE_ADDRESSES.length;
    expect(worst.verdicts.filter((v) => v === 'listed')).toHaveLength(listed);
    expect(worst.verdicts.filter((v) => v === 'inline')).toHaveLength(MOCKUP_MAX_ASSETS);
    expect(worst.verdicts.filter((v) => v.startsWith('skipped') || v.startsWith('listed-failed'))).toEqual([]);
    expect(worst.verdicts).toHaveLength(listed + MOCKUP_MAX_ASSETS);
    expect(worst.page.startsWith(metaFor(mockupCspWithThree([])))).toBe(true);
    expect(worst.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
    const padded = padTo(worst.page, MOCKUP_MAX_SRCDOC_CHARS);
    expect(padded.page.length).toBe(MOCKUP_MAX_SRCDOC_CHARS);
    process.stdout.write(`WORST-CASE-BUILT ${JSON.stringify({ built: worst.page.length, cap: MOCKUP_MAX_SRCDOC_CHARS, filler: padded.filler })}\n`);
  });

  it.runIf(!GROWN)('at the cap LIB-2 left after LIB.8\'s miss, answers ok, cut: nothing failed, and what the cap cannot hold is skipped over budget (D-9485)', () => {
    expect(MOCKUP_MAX_SRCDOC_CHARS).toBe(REVERTED);
    const listed = WORST_CASE_CLASSIC_ADDRESSES.length + WORST_CASE_MODULE_ADDRESSES.length;
    expect(worst.verdicts).toHaveLength(listed + MOCKUP_MAX_ASSETS);
    // Nothing failed, was refused or went missing: each use is written (listed, inline) or cut (skipped over budget).
    expect(worst.verdicts.filter((v) => !['listed', 'inline', 'skipped:over-budget'].includes(v))).toEqual([]);
    expect(worst.verdicts.filter((v) => v === 'skipped:over-budget').length).toBeGreaterThan(0);
    expect(worst.page.length).toBeLessThanOrEqual(MOCKUP_MAX_SRCDOC_CHARS);
    const count = (v: string): number => worst.verdicts.filter((x) => x === v).length;
    process.stdout.write(`WORST-CASE-CUT ${JSON.stringify({
      built: worst.page.length, cap: MOCKUP_MAX_SRCDOC_CHARS, listed: count('listed'), inline: count('inline'), skipped: count('skipped:over-budget'),
    })}\n`);
  });

  it('its plain form, with a none opening, fits the cap a reverted LIB-2 leaves (review 5052\'s F5)', () => {
    expect(plain.verdicts.filter((v) => v === 'inline')).toHaveLength(MOCKUP_MAX_ASSETS);
    expect(plain.verdicts).toHaveLength(MOCKUP_MAX_ASSETS);
    expect(plain.page.length).toBeLessThanOrEqual(REVERTED);
  });
});

describe.runIf(MEASURE && GROWN)('the measurement: the worst case within its render budget (CCRC_MEASURE=1)', () => {
  let browser: Browser;
  let origins: Origins;
  const BUILT = new Map<string, string>();
  let FRAME_ATTRS = '';
  let SHELL = '';

  beforeAll(async () => {
    const executablePath = resolveChrome();
    origins = await startOrigins({
      '/host': () => ({
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: `<!doctype html><html><head><meta charset="utf-8">${SHELL}<title>host</title></head><body><div id="host">${FRAME_ATTRS}</div></body></html>`,
      }),
      '/built': (hit) => ({
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: BUILT.get(new URL(hit.path, 'http://x.invalid').searchParams.get('id') ?? '') ?? '',
      }),
    });
    const found = /<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/i.exec(readFileSync(path.join(sharedDist(), 'index.html'), 'utf8'));
    if (found === null) throw new Error('the built index.html holds no shell meta');
    SHELL = found[0];
    // The production frame's attributes, from a page whose only text is the worst case's own policy meta.
    FRAME_ATTRS = renderToStaticMarkup(createElement(MockupFrame, mockupFrameProps(metaFor(mockupCspWithThree([])), true, 'Mockup: worst-case.html', () => undefined)));
    browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  }, 240_000);

  afterAll(async () => {
    await browser?.close();
    await origins?.close();
  });

  /** One open: a fresh context on the host, the page fetched first, then timed from setting `srcdoc` to the frame's `load`;
   *  and the page's own clock, read from the frame. */
  async function openOnce(id: string): Promise<{ readonly harness: number; readonly page: number | null }> {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    try {
      const page = await ctx.newPage();
      await page.goto(`${origins.a}/host`, { waitUntil: 'load' });
      const harness = await page.evaluate(async (url) => {
        const text = await (await fetch(url)).text();
        const frame = document.querySelector('#host iframe') as HTMLIFrameElement;
        return new Promise<number>((resolve) => {
          let t0 = 0;
          frame.addEventListener('load', () => { resolve(performance.now() - t0); }, { once: true });
          t0 = performance.now();
          frame.srcdoc = text;
        });
      }, `${origins.a}/built?id=${id}`);
      const child = page.frames().find((f) => f !== page.mainFrame());
      const own = child === undefined ? null
        : await child.evaluate(() => (window as unknown as { __worstCaseLoadAt?: number }).__worstCaseLoadAt ?? null).catch(() => null);
      return { harness, page: own };
    } finally {
      await ctx.close();
    }
  }

  async function opens(id: string, page: string): Promise<{ readonly harness: number[]; readonly page: (number | null)[] }> {
    BUILT.set(id, page);
    const out = { harness: [] as number[], page: [] as (number | null)[] };
    for (let i = 0; i < OPENS; i += 1) {
      const one = await openOnce(id);
      out.harness.push(Math.round(one.harness));
      out.page.push(one.page === null ? null : Math.round(one.page));
    }
    return out;
  }

  it('worst case within budget: the base first, then the worst case padded to the cap, five opens each', async () => {
    const loadStart = loadavg();
    // Today's worst case: the plain form with no opening (no helper, as main builds it), padded to the page part.
    const base = padTo((await build(worstCasePage({ listed: false, seed: false }), undefined)).page, MOCKUP_PAGE_SRCDOC_CHARS);
    const baseTimes = await opens('base', base.page);
    const baseMedian = median(baseTimes.harness);
    const baseLine = { block: 'base', chars: base.page.length, filler: base.filler, harness: baseTimes.harness, page: baseTimes.page, median: baseMedian, load: loadStart };
    console.log(`WORST-CASE-MEASURE ${JSON.stringify(baseLine)}`);
    if (baseMedian > E4_WORST_MS) {
      console.log(`WORST-CASE-MEASURE ${JSON.stringify({ verdict: 'unmeasured', why: `base median ${baseMedian} ms over E4's ${E4_WORST_MS} ms`, load: loadavg() })}`);
      return;
    }
    const padded = padTo(worst.page, MOCKUP_MAX_SRCDOC_CHARS);
    expect(padded.page.length).toBe(MOCKUP_MAX_SRCDOC_CHARS);
    const times = await opens('worst', padded.page);
    const harnessMedian = median(times.harness);
    const pageTimes = times.page.filter((t): t is number => t !== null);
    const pageMedian = pageTimes.length === OPENS ? median(pageTimes) : null;
    const agree = pageMedian !== null && Math.abs(pageMedian - harnessMedian) <= Math.max(0.15 * harnessMedian, 150);
    const verdict = harnessMedian <= BUDGET_MS ? 'within' : 'over';
    console.log(`WORST-CASE-MEASURE ${JSON.stringify({
      block: 'worst', built: worst.page.length, chars: padded.page.length, filler: padded.filler, harness: times.harness, page: times.page,
      median: harnessMedian, pageMedian, clocksAgree: agree, verdict, load: loadavg(),
    })}`);
    expect(harnessMedian).toBeLessThanOrEqual(BUDGET_MS);
  }, 900_000);
});
