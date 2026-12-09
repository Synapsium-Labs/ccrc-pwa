// Skins change the runs column through their tokens and nothing else (the runs rebuild, Task 9a, D-8072; spec §8.1, Q2).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OVERVIEW_COLUMN_MIN, OVERVIEW_FLOAT_WIDTH } from '../src/inspector/overviewPlacement';
import { RUN_COLUMN } from '../src/screens/runColumn';

const read = (p: string): string => readFileSync(resolve(__dirname, '..', p), 'utf8');
const DETAIL = read('src/screens/run-detail.css');
const RUN_CSS = ['src/fleet/fleet.css', 'src/screens/run-detail.css', 'src/screens/run-find.css'].map(read).join('\n');
const ALLOWED = new Set<number>(Object.values(RUN_COLUMN));

describe('the runs column rule', () => {
  it("the runs @container thresholds (fleet.css, run-detail.css, run-find.css) equal RUN_COLUMN", () => {
    const found = [...RUN_CSS.matchAll(/@container\s+runs\s*\(min-width:\s*(\d+)px\)/g)].map((m) => Number(m[1]));
    expect(found.length).toBeGreaterThan(0);
    for (const n of found) expect(ALLOWED.has(n), `${n}px is not a RUN_COLUMN threshold`).toBe(true);
    for (const n of Object.values(RUN_COLUMN)) {
      if (n === RUN_COLUMN.cards) continue; // the cards' form lands in Task 18
      expect(found, `${n}px is used`).toContain(n);
    }
  });
  it('instrument.css and refined.css hold no .run, .stuck or .programme-card rule', () => {
    for (const f of ['src/skins/instrument/instrument.css', 'src/skins/refined/refined.css']) {
      expect(read(f), f).not.toMatch(/\.(run|stuck|programme-card)\b[-\w]*/);
    }
  });
  it("the board's container rule is the only one on its column", () => {
    const decls = [...DETAIL.matchAll(/container-(?:type|name)\s*:[^;]+;/g)].map((m) => m[0]);
    const runs = DETAIL.match(/\.runs-column\s*\{[^}]*\}/)?.[0] ?? '';
    expect(runs).toMatch(/container-type:\s*inline-size/);
    expect(runs).toMatch(/container-name:\s*runs/);
    expect(decls.filter((d) => /container-name:\s*runs/.test(d))).toHaveLength(1);
  });
});

// The overview card's numbers (session overview card, plan wave B, task B1), as `RUN_COLUMN`'s above: CSS cannot import
// them. `overview.css` writes one of them, the card's width (`OVERVIEW_FLOAT_WIDTH`), and no other pixel size along the
// inline axis: every width, inline size, flex basis and grid column it writes in pixels (inside `calc()` and `minmax()`
// too) is that number. It writes no `@container`/`@media` pixel threshold at all, `OVERVIEW_COLUMN_MIN` included: the card's
// place has one decider (`overviewPlacement`), and the CSS keys on its answer (`data-overview`), never on a width.
// (Fix round 1, review 4487 F8: the census admitted 1040, which the file never writes, and read only `width: <n>px`.)
const INLINE_PROPS = /^(?:min-|max-)?(?:width|inline-size)$|^flex(?:-basis)?$|^grid-(?:template|auto)-columns$/;
/** Every pixel number in the inline-axis declarations of `css` (comments stripped), and every pixel threshold. */
function inlinePixels(css: string): { sizes: number[]; thresholds: number[] } {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const sizes: number[] = [];
  for (const m of text.matchAll(/(?:^|[\s;{])([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    if (!INLINE_PROPS.test(m[1]!)) continue;
    for (const px of m[2]!.matchAll(/(-?\d+(?:\.\d+)?)px\b/g)) sizes.push(Number(px[1]));
  }
  const thresholds = [...text.matchAll(/@(?:container|media)[^{]*?(?:min|max)-(?:width|inline-size)\s*:\s*(\d+(?:\.\d+)?)px/g)]
    .map((m) => Number(m[1]));
  return { sizes, thresholds };
}

describe("the overview card's widths", () => {
  const OVERVIEW_CSS = read('src/inspector/overview.css');
  it('every pixel size overview.css writes along the inline axis is OVERVIEW_FLOAT_WIDTH, and it writes no pixel threshold', () => {
    const { sizes, thresholds } = inlinePixels(OVERVIEW_CSS);
    expect(sizes, 'the card writes its width').toContain(OVERVIEW_FLOAT_WIDTH);
    for (const n of sizes) expect(n, `${n}px is not the card's width`).toBe(OVERVIEW_FLOAT_WIDTH);
    expect(thresholds, 'no width threshold: the placement is decided once, in overviewPlacement').toEqual([]);
    expect(OVERVIEW_COLUMN_MIN, 'the pane threshold is a number the CSS never writes').not.toBe(OVERVIEW_FLOAT_WIDTH);
  });

  it('the reader sees every form a stray width could take', () => {
    const sizesOf = (decl: string): number[] => inlinePixels(`.x { ${decl} }`).sizes;
    expect(sizesOf('width: 1040px;')).toEqual([1040]);
    expect(sizesOf('max-inline-size: 300px;')).toEqual([300]);
    expect(sizesOf('flex-basis: 300px;')).toEqual([300]);
    expect(sizesOf('flex: 0 0 300px;')).toEqual([300]);
    expect(sizesOf('grid-template-columns: minmax(0, 1fr) 300px;')).toEqual([300]);
    expect(sizesOf('width: calc(100% - 300px);')).toEqual([300]);
    expect(sizesOf('border-left: 1px solid red;'), 'not an inline size').toEqual([]);
    expect(sizesOf('--session-head-h: 0px;'), 'a custom property is not a size').toEqual([]);
    expect(inlinePixels('@media (min-width: 1040px) { .x { color: red } }').thresholds).toEqual([1040]);
    expect(inlinePixels('@container overview (min-inline-size: 320px) { .x { color: red } }').thresholds).toEqual([320]);
  });
});
