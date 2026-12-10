// The whole print's text budget (D-9503, ticket x2-fu-print-plain-budget): a text file, or a document whose parts print plain, is
// weighed by its text, in UTF-16 code units, which the element ceiling does not see. At or below `PRINT_WHOLE_MAX_CHARS` every part
// prints in one print; above it, as above the element ceiling, under the same sentence.
import { describe, expect, it } from 'vitest';
import type { PrintPart } from '../src/docs/print/preparePrint';
import { PRINT_WHOLE_MAX_CHARS, PRINT_WHOLE_MAX_ELEMENTS, printCharCount, printElementCount, printPlanFor } from '../src/docs/print/printPlan';
import type { PrintSource } from '../src/docs/print/printSource';
import { PRINT_NOT_READY, PRINT_PART_IN_COMMENT, PRINT_TOO_LONG } from '../src/docs/print/printWords';
import { partText, splitMarkdownPartsAt } from '../src/docs/range/mdParts';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';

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

  it('a part above the cutter size, through the unread tail: a comment kept whole is one part, which prints plain and alone, and no bound here holds it (wave 124, review 5569 F1, F2)', () => {
    // D-9500 keeps a comment of the unread tail whole with its context, so one part can be as large as the tail (up to the range
    // read). The budget weighs the whole print, so above it the plan prints the part on screen alone; a part alone is held to no
    // ceiling, and a part printed plain has no render to be bounded by the render gate or the HTML cap. So this part prints all of
    // its text, above the budget: the plan says so (printPlan.ts's header), and this case pins it.
    const hidden = 'hidden comment line\n'.repeat(Math.ceil((PRINT_WHOLE_MAX_CHARS + MiB) / 20));
    // A comment the library draws inside a paragraph (D-9500's measured shape): a top-level block comment is still closed and reopened.
    const text = `para\n\nLead text <!--\n${hidden}--> tail text\n\nafter the comment\n\n` + 'more prose.\n\n'.repeat(40);
    const cut = splitMarkdownPartsAt(text, DOCS_RENDER_GATE_BYTES, [{ start: 0, end: 4, kind: 'other' }], 6).parts;
    const parts = cut.map((p) => partText(text, p));
    const big = parts.findIndex((t) => t.includes(hidden));
    expect(big, 'the comment is kept whole in one part').toBeGreaterThanOrEqual(0);
    expect(parts[big]!.length, 'that part is larger than the cutter size and than the budget').toBeGreaterThan(PRINT_WHOLE_MAX_CHARS);
    // The first part prepared (a tree), as the print job does it in order; the comment's part is marked, so it prints plain prepared or not.
    const tiny: PrintPart = { kind: 'tree', tree: { nodes: [{ t: 'el', n: 'p', a: {}, c: [{ t: 'text', v: 'para' }] }] } };
    const plan = printPlanFor({ kind: 'markdown-parts', parts, complete: true, at: big }, [tiny]);
    expect(plan?.notice).toBe(PRINT_TOO_LONG);
    expect(plan?.parts).toEqual([{ kind: 'plain', text: parts[big], why: PRINT_PART_IN_COMMENT }]);
    expect(printCharCount(plan?.parts ?? []), 'the part printed alone is above the budget').toBeGreaterThan(PRINT_WHOLE_MAX_CHARS);
  });
});
