// The `Lockup` primitive (the rebrand to Overlord, design 2026-11-29 §2.2, the operator's L1): the character left of
// `> Overlord_`, 1.6 times the type size, centred on the word's box, whose middle is the capitals' midline.
//
// jsdom lays nothing out, so this file holds the structure and the stylesheet's arithmetic; the rendered geometry (the
// character's centre on the whole pixel nearest the capitals' midline, at 20, 40 and 80 px) is measured in a real browser
// by the play tests of `lockup.stories.tsx`'s Bar, Title and Hero stories, and by the visual gate's measurements in the
// built page. Those play tests run in CI's `storybook-a11y` job, which is ADVISORY: not a required check, skipped in the
// merge queue and on a docs-only follow-up push, so a red there does not stop a merge. What gates the merge is this
// file's reading of the stylesheet (the sizes, the 1.6 ratio, the centring, and the 80 px lift inside its own step).
//
// KNOWN LIMIT (review 4408 F5): measured in Chromium at device pixel ratio 1, the offsets are 0.19, 0.38 and -0.25 px at
// 20, 40 and 80 px against a bound of 0.5, so 40 px has 0.125 px of margin. A runner Chromium update (its baseline
// rounding), a Geist Mono update (its cap height or vertical metrics), or `document.fonts.ready` resolving before the 800
// weight has loaded (a fallback face's metrics) could move it past the bound; the play test would then red in that job.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Character, Lockup } from '@overlord/ui';

afterEach(() => { cleanup(); });

const PRIMITIVES = path.join(import.meta.dirname, '..', '..', 'ui', 'src', 'primitives');
const LOCKUP_CSS = readFileSync(path.join(PRIMITIVES, 'lockup.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const WORDMARK_TSX = readFileSync(path.join(PRIMITIVES, 'wordmark.tsx'), 'utf8');

/** Geist Mono's vertical metrics, per 1000 (the font's own `hhea`/`OS/2` tables, `useTypoMetrics` on): what makes the
 *  capitals' midline the middle of a line-height-1 box. */
const ASCENT = 1005;
const DESCENT = 295;
const CAP = 710;
/** Geist Mono's advance, per 1000: every glyph. */
const ADVANCE = 600;

/** A declaration's value in the lockup's sheet, by selector and property. */
function decl(selector: string, prop: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(LOCKUP_CSS);
  const v = m && new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+);`).exec(m[1] ?? '');
  if (!v) throw new Error(`lockup.css has no ${prop} on ${selector}`);
  return v[1]!.trim();
}

/** The body of the sheet's `@media (min-width: <min>px)` rule, its braces balanced. */
function atRuleBody(min: number): string {
  const head = new RegExp(`@media\\s*\\(min-width:\\s*${min}px\\)\\s*\\{`).exec(LOCKUP_CSS);
  if (!head) throw new Error(`lockup.css has no ${min}px step`);
  const start = head.index + head[0].length;
  let depth = 1;
  let i = start;
  for (; i < LOCKUP_CSS.length && depth > 0; i += 1) {
    if (LOCKUP_CSS[i] === '{') depth += 1;
    else if (LOCKUP_CSS[i] === '}') depth -= 1;
  }
  return LOCKUP_CSS.slice(start, i - 1);
}

/** The rules of a block with no nesting, by selector: each rule's declarations, property to value. */
function rulesIn(block: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const m of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls: Record<string, string> = {};
    for (const d of m[2]!.split(';')) {
      const at = d.indexOf(':');
      if (at > 0) decls[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
    out.set(m[1]!.trim().replace(/\s+/g, ' '), decls);
  }
  return out;
}

/** The type size each `min-width` sets for a size, from the stylesheet. */
function stepsOf(size: 'title' | 'hero'): { min: number; t: number }[] {
  const out: { min: number; t: number }[] = [];
  for (const m of LOCKUP_CSS.matchAll(/@media\s*\(min-width:\s*(\d+)px\)\s*\{([\s\S]*?\})\s*\}/g)) {
    if (m[2]!.includes(`[data-lockup='${size}']`)) {
      const t = /--lockup-t:\s*(\d+)px/.exec(m[2]!);
      if (t) out.push({ min: Number(m[1]), t: Number(t[1]) });
    }
  }
  return out;
}

const face = <Character character="dark-lord" mood="neutral" play={false} />;

describe('Lockup', () => {
  it('draws the character first, then the one wordmark arm, in one box', () => {
    const { container } = render(<Lockup face={face} />);
    const lockup = container.querySelector<HTMLElement>('[data-lockup]');
    expect(lockup).not.toBeNull();
    expect(lockup!.getAttribute('data-lockup')).toBe('bar');
    const [first, second] = [...lockup!.children];
    expect(first?.matches('svg.chr')).toBe(true);
    expect(second?.matches('[data-wordmark]')).toBe(true);
    expect(lockup!.children).toHaveLength(2);
    expect(second!.textContent).toBe('>Overlord_');
  });

  it('the character stands out of flow in the lockup\'s left padding, so the lockup\'s baseline is the word\'s', () => {
    // In flow, the picture's bottom edge became the lockup's baseline and lifted it 6.5 px in the fleet head, a row aligned on
    // the text baseline (measured at 500 px by `refined-phone.browser.test.ts`).
    expect(decl('.lockup > :not([data-wordmark])', 'position')).toBe('absolute');
    expect(decl('.lockup > :not([data-wordmark])', 'inset-block-start')).toBe('0');
    expect(decl('.lockup > :not([data-wordmark])', 'inset-inline-start')).toBe('0');
    expect(decl('.lockup', 'position')).toBe('relative');
  });

  it('types only when asked, and names the size it stands at', () => {
    const still = render(<Lockup face={face} size="title" />).container;
    expect(still.querySelector('.wordmark-type')).toBeNull();
    expect(still.querySelector('[data-lockup]')!.getAttribute('data-lockup')).toBe('title');
    cleanup();
    const typed = render(<Lockup face={face} typed size="hero" />).container;
    expect(typed.querySelector('.wordmark-type')).not.toBeNull();
    expect(typed.querySelector('.wordmark-cursor')).not.toBeNull();
  });

  it('a caller may hide the face, and the heading is then named by the word alone', () => {
    render(<h1><Lockup face={<span aria-hidden="true">{face}</span>} typed size="title" /></h1>);
    expect(screen.getByRole('heading', { name: 'Overlord' })).toBeInTheDocument();
  });

  it('the character is 1.6 times the type size, the gap 0.4 times, and the wordmark takes the type size', () => {
    expect(decl('.lockup .chr', 'width')).toBe('calc(var(--lockup-t) * 1.6)');
    expect(decl('.lockup .chr', 'height')).toBe('calc(var(--lockup-t) * 1.6)');
    // The box is the character's height, and its left padding is the character's width and the 0.4 gap: 2 type sizes.
    expect(decl('.lockup', 'min-height')).toBe('calc(var(--lockup-t) * 1.6)');
    expect(decl('.lockup', 'padding-inline-start')).toBe('calc(var(--lockup-t) * 2)');
    expect(decl('.lockup', 'align-items')).toBe('center');
    expect(decl('.lockup', '--wordmark-size')).toBe('var(--lockup-t)');
    expect(decl('.lockup', '--lockup-t')).toBe('20px');
    // The wordmark reads that custom property, so the lockup's layered sheet never has to out-rank a utility.
    expect(WORDMARK_TSX).toContain('text-[length:var(--wordmark-size,var(--fs-xl))]');
  });

  it('every size lands the character on the art\'s whole scales and every offset on a whole pixel', () => {
    const sizes = [20, ...stepsOf('title').map((s) => s.t), ...stepsOf('hero').map((s) => s.t)];
    expect([...new Set(sizes)].sort((a, b) => a - b)).toEqual([20, 40, 80]);
    for (const t of sizes) {
      const chr = t * 1.6;
      expect(chr % 32, `${t}px type: the character is a whole multiple of the 32-cell art`).toBe(0);
      expect([1, 2, 4], `${t}px type`).toContain(chr / 32);
      // Centred on a line-height-1 box: the character's top sits 0.3 times the type size above the word's top.
      expect(Number.isInteger((chr - t) / 2), `${t}px type: the centring offset`).toBe(true);
      expect(Number.isInteger(t * 0.4), `${t}px type: the gap`).toBe(true);
    }
  });

  it('at 80 px the splash lifts its character 1 px, onto the whole pixel nearest the midline, and no other size moves it', () => {
    // Measured in Chromium (review 4400 F5): the centre sits 0.19, 0.38 and 0.75 px below the capitals' midline at 20, 40
    // and 80 px, so only 80 px is nearer the pixel above. The Hero story's play test measures the result. The rule is
    // read INSIDE the 720 px at-rule (review 4408 F2), so a lift moved out of it, a lift of another size, or a lift by
    // another property reds here.
    const LIFT = ".lockup[data-lockup='hero'] > :not([data-wordmark])";
    const step = atRuleBody(720);
    expect(rulesIn(step).get(LIFT), 'the 80 px step lifts the character by one pixel, and only that').toEqual({ 'inset-block-start': '-1px' });
    const elsewhere = LOCKUP_CSS.replace(step, '');
    expect(elsewhere.includes(LIFT), 'no rule outside the 80 px step names the lifted character').toBe(false);
    // Every vertical placement of the character in the sheet: the base's 0, and the 80 px step's lift.
    expect([...LOCKUP_CSS.matchAll(/(?:inset-block-start|top|inset|margin-block-start|margin-top|translate|transform)\s*:\s*([^;]+);/g)]
      .map((m) => m[0].replace(/\s+/g, ' '))).toEqual(['inset-block-start: 0;', 'inset-block-start: -1px;']);
  });

  it("Geist Mono's capitals' midline is the middle of a line-height-1 box, so centring the boxes centres the capitals", () => {
    // Half-leading at line height 1 is (1000 - (ascent + descent)) / 2; the baseline sits that plus the ascent down; the
    // capitals' midline half the cap height above it.
    const baseline = (1000 - (ASCENT + DESCENT)) / 2 + ASCENT;
    expect(baseline - CAP / 2).toBe(500);
    expect(WORDMARK_TSX).toContain('leading-none');
  });

  it('the sign-in and splash sizes step up only where the whole lockup fits, and stay 20px below 384px', () => {
    // The lockup's width in type sizes: the character (1.6), the gap (0.4), the prompt, its 0.4em gap, the eight letters
    // and the cursor, each glyph one advance.
    const width = (t: number): number => t * (1.6 + 0.4 + ADVANCE / 1000 + 0.4 + 8 * ADVANCE / 1000 + ADVANCE / 1000);
    const COVER_PADDING = 24; // `CoverScreen`'s p-6 on each side
    for (const size of ['title', 'hero'] as const) {
      const steps = stepsOf(size);
      expect(steps.length, size).toBeGreaterThan(0);
      for (const { min, t } of steps) {
        expect(width(t), `${size} at ${t}px from ${min}px wide`).toBeLessThanOrEqual(min - 2 * COVER_PADDING);
      }
      expect(Math.min(...steps.map((s) => s.min)), size).toBe(384);
    }
    expect(stepsOf('title').map((s) => s.t)).toEqual([40]);
    expect(stepsOf('hero').map((s) => s.t)).toEqual([40, 80]);
    // At 320 the bar size, 20px, fits with room.
    expect(width(20)).toBeLessThanOrEqual(320 - 2 * COVER_PADDING);
  });
});
