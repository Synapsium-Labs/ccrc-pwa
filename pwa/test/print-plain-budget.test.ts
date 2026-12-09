// The whole print's text budget (D-9503, ticket x2-fu-print-plain-budget): a text file, or a document whose parts print plain, is
// weighed by its text, in UTF-16 code units, which the element ceiling does not see. At or below `PRINT_WHOLE_MAX_CHARS` every part
// prints in one print; above it, as above the element ceiling, under the same sentence.
import { describe, expect, it } from 'vitest';
import type { PrintPart } from '../src/docs/print/preparePrint';
import { PRINT_WHOLE_MAX_CHARS, PRINT_WHOLE_MAX_ELEMENTS, printCharCount, printElementCount, printPlanFor } from '../src/docs/print/printPlan';
import type { PrintSource } from '../src/docs/print/printSource';
import { PRINT_NOT_READY, PRINT_TOO_LONG } from '../src/docs/print/printWords';

const MiB = 1048576;
/** A text file's parts, as `SourceParts` cuts them: `n` parts of `each` characters (lines of 64). */
const textParts = (n: number, each: number): string[] =>
  Array.from({ length: n }, (_, i) => `${String(i + 1).padStart(63, '-')}\n`.repeat(Math.ceil(each / 64)).slice(0, each));

describe('print: the whole print\'s text budget (printPlan.PRINT_WHOLE_MAX_CHARS, D-9503)', () => {
  it('the budget is 8 * 1 048 576 UTF-16 code units, and the count reads every text node of a tree and a plain part\'s whole text', () => {
    expect(PRINT_WHOLE_MAX_CHARS).toBe(8 * MiB);
    const tree: PrintPart = { kind: 'tree', tree: { nodes: [{ t: 'el', n: 'ul', a: {}, c: [{ t: 'el', n: 'li', a: {}, c: [{ t: 'text', v: 'abc' }] }] }, { t: 'text', v: 'de' }] } };
    expect(printCharCount([tree, null, { kind: 'plain', text: 'fghij', why: 'w' }])).toBe(10);
  });

  it('a text file within the budget prints whole', () => {
    // Four parts a little under 2 MiB: each leaf's "Part k of n" line is text the budget counts too (its tree holds that and the text).
    const parts = textParts(4, 2 * MiB - 1024);
    const source: PrintSource = { kind: 'text', parts, name: 'big.txt', at: 1 };
    const plan = printPlanFor(source, []);
    expect(plan?.parts).toHaveLength(4);
    expect(plan?.notice).toBeNull();
  });

  it('a text file over the budget prints the part on screen and says so (its elements far under the ceiling)', () => {
    const parts = textParts(5, 2 * MiB);
    const source: PrintSource = { kind: 'text', parts, name: 'big.txt', at: 2 };
    const whole = printPlanFor({ ...source, parts: parts.slice(0, 1) }, []);
    expect(printElementCount(whole?.parts ?? []) * 5, 'the element ceiling alone would print it whole').toBeLessThan(PRINT_WHOLE_MAX_ELEMENTS);
    const plan = printPlanFor(source, []);
    expect(plan?.parts).toHaveLength(1);
    expect(plan?.notice).toBe(PRINT_TOO_LONG);
    expect(printCharCount(plan?.parts ?? [])).toBeLessThanOrEqual(2 * MiB + 4096);
  });

  it('exactly at the budget a document prints whole, and one code unit over it prints the part on screen ("at most")', () => {
    // A prepared part of one character and three plain parts: the count is exactly the parts' lengths.
    const tiny: PrintPart = { kind: 'tree', tree: { nodes: [{ t: 'el', n: 'p', a: {}, c: [{ t: 'text', v: 'x' }] }] } };
    const rest = PRINT_WHOLE_MAX_CHARS - 1;
    const parts = ['x', 'a'.repeat(Math.floor(rest / 3)), 'b'.repeat(Math.floor(rest / 3)), 'c'.repeat(rest - 2 * Math.floor(rest / 3))];
    const source: PrintSource = { kind: 'markdown-parts', parts, complete: true, at: 0 };
    const at = printPlanFor(source, [tiny]);
    expect(printCharCount(at?.parts ?? [])).toBe(PRINT_WHOLE_MAX_CHARS);
    expect(at?.parts).toHaveLength(4);
    expect(at?.notice).toBeNull();
    const over = printPlanFor({ ...source, parts: [...parts.slice(0, 3), `${parts[3]!}c`] }, [tiny]);
    expect(over?.parts).toEqual([tiny]);
    expect(over?.notice).toBe(PRINT_TOO_LONG);
  });

  it('a Markdown text in parts whose parts print plain is weighed by their text too', () => {
    const parts = textParts(5, 2 * MiB);
    const source: PrintSource = { kind: 'markdown-parts', parts, complete: true, at: 0 };
    const tiny: PrintPart = { kind: 'tree', tree: { nodes: [{ t: 'el', n: 'p', a: {}, c: [{ t: 'text', v: 'x' }] }] } };
    const plan = printPlanFor(source, [tiny]);
    expect(plan?.parts).toEqual([tiny]);
    expect(plan?.notice).toBe(PRINT_TOO_LONG);
    const under = printPlanFor({ ...source, parts: parts.slice(0, 4) }, [tiny]);
    expect(under?.parts).toEqual([tiny, ...parts.slice(1, 4).map((text) => ({ kind: 'plain', text, why: PRINT_NOT_READY }))]);
    expect(under?.notice).toBeNull();
  });
});
