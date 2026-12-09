// Which parts begin inside an HTML comment an earlier part opened (ticket x2-fu-plain-view-print-comments): the unit cases of
// `partsInComment`, the print plan's use of it (`printPlanFor`), and one case through the real line cutter whose expectation comes
// from the comment's own offsets.
import { describe, expect, it } from 'vitest';
import { partsInComment } from '../src/docs/print/printComments';
import type { PrintPart } from '../src/docs/print/preparePrint';
import { printPlanFor } from '../src/docs/print/printPlan';
import { PRINT_NOT_READY, PRINT_PART_IN_COMMENT } from '../src/docs/print/printWords';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import { partText, splitMarkdownParts } from '../src/docs/range/mdParts';

describe('partsInComment', () => {
  it('marks nothing when there is no comment', () => {
    expect(partsInComment(['# A\n', 'text\n', 'more\n'])).toEqual([false, false, false]);
  });

  it('marks nothing for no parts and a lone part', () => {
    expect(partsInComment([])).toEqual([]);
    expect(partsInComment(['<!-- open forever\n'])).toEqual([false]);
  });

  it('marks nothing when a comment opens and closes inside one part', () => {
    expect(partsInComment(['a\n<!--\nhidden\n-->\nb\n', 'c\n', 'd\n'])).toEqual([false, false, false]);
  });

  it('marks the parts after the opener up to the one holding the closer (the closer part itself is marked)', () => {
    expect(partsInComment(['a\n', '<!--\nhidden\n', 'still hidden\n', '-->\nvisible\n', 'after\n'])).toEqual([false, false, true, true, false]);
  });

  it('marks every later part while the comment stays open', () => {
    expect(partsInComment(['a\n', '<!--\nhidden\n', 'x\n', 'y\n'])).toEqual([false, false, true, true]);
  });

  it('reads `<!--` inside a top-level backtick fence as text, not an opener', () => {
    expect(partsInComment(['```\n<!--\n```\n', 'next\n', 'more\n'])).toEqual([false, false, false]);
  });

  it('reads `<!--` inside a tilde fence as text, not an opener', () => {
    expect(partsInComment(['~~~md\n<!-- not a comment\n~~~\n', 'next\n'])).toEqual([false, false]);
  });

  it('closes a fence only on a fence line of the same character and at least the same length', () => {
    expect(partsInComment(['````\n```\n<!--\n', 'next\n'])).toEqual([false, false]);
    expect(partsInComment(['~~~\n```\n<!--\n', 'next\n'])).toEqual([false, false]);
    expect(partsInComment(['```\n<!--\n```\n<!--\n', 'next\n'])).toEqual([false, true]);
    expect(partsInComment(['```\n<!--\n``` x\n<!--\n', 'next\n'])).toEqual([false, false]);
  });

  it('carries a fence across parts', () => {
    expect(partsInComment(['```\n', '<!--\n', 'x\n', '```\n', '<!--\n', 'y\n'])).toEqual([false, false, false, false, false, true]);
  });

  it('ends a comment at a `-->` that sits on a fence line, because a fence line inside a comment is comment text', () => {
    expect(partsInComment(['<!--\n```\n', 'x\n', '-->\n```\n', 'y\n'])).toEqual([false, true, true, false]);
    expect(partsInComment(['<!--\n```\n-->\n', 'x\n'])).toEqual([false, false]);
  });

  it('counts an inline `<!--` in a paragraph (conservative)', () => {
    expect(partsInComment(['some text <!-- aside\n', 'rest of aside\n', '--> done\n', 'x\n'])).toEqual([false, true, true, false]);
  });

  it('reads the rest of a line after a closer for another opener', () => {
    expect(partsInComment(['<!-- a\n--> x <!-- b\n', 'z\n', 'w -->\n', 'q\n'])).toEqual([false, true, true, false]);
  });

  it('ignores a `-->` with no opener', () => {
    expect(partsInComment(['a --> b\n', '-->\n', 'c\n'])).toEqual([false, false, false]);
  });

  it('reads an opener and a closer cut in the middle of their own characters', () => {
    expect(partsInComment(['a <!', '-- b\n', 'c\n', 'd -', '-', '> e\n', 'f\n'])).toEqual([false, false, true, true, true, true, false]);
  });

  it('does not close a comment on `--` and `>` split by a line break', () => {
    expect(partsInComment(['<!--\n--\n', '>\n', 'x\n'])).toEqual([false, true, true]);
  });

  it('reads a line that begins with inline code in triple backticks as prose, not a fence, so a later opener still counts', () => {
    // CommonMark: a backtick fence's info string holds no backtick, so ```a``` opens no fence. Read as a fence, every later `<!--`
    // would be hidden from the scan: the leak direction.
    expect(partsInComment(['```a``` and text\n\n<!-- hidden\n', 'still hidden\n', '-->\nafter\n'])).toEqual([false, true, true]);
    expect(partsInComment(['```js <!-- `x`\n', 'still hidden\n', '-->\n'])).toEqual([false, true, true]);
    // A real fence with an info string keeps hiding its `<!--`.
    expect(partsInComment(['```js title\n<!-- in code\n```\n', 'after\n'])).toEqual([false, false]);
  });

  it('does not read `<!` plus `--` with a character between as an opener', () => {
    expect(partsInComment(['<! --\n', '<!-\n', 'x\n'])).toEqual([false, false, false]);
  });
});

describe('the print plan prints a part that begins inside a comment as its plain text (printPlanFor)', () => {
  const tree = (v: string): PrintPart => ({ kind: 'tree', tree: { nodes: [{ t: 'el', n: 'p', a: {}, c: [{ t: 'text', v }] }] } });
  const parts = ['# A\n\n<!-- hidden from here\n', 'hidden text\n-->\n\nshown\n', 'more shown\n'];

  it('the part that begins inside the comment is plain, under its sentence, prepared or not; the others print their trees', () => {
    const prepared = [tree('A'), tree('rendered alone: hidden text'), tree('more shown')];
    const plan = printPlanFor({ kind: 'markdown-parts', parts, complete: true, at: 0 }, prepared);
    expect(plan?.parts).toEqual([prepared[0], { kind: 'plain', text: parts[1], why: PRINT_PART_IN_COMMENT }, prepared[2]]);
    const notYet = printPlanFor({ kind: 'markdown-parts', parts, complete: true, at: 0 }, [prepared[0]!, null, null]);
    expect(notYet?.parts).toEqual([prepared[0], { kind: 'plain', text: parts[1], why: PRINT_PART_IN_COMMENT }, { kind: 'plain', text: parts[2], why: PRINT_NOT_READY }]);
  });

  it('a document with no part inside a comment prints as before', () => {
    const clean = ['# A\n\n<!-- closed -->\n', 'text\n'];
    const prepared = [tree('A'), tree('text')];
    expect(printPlanFor({ kind: 'markdown-parts', parts: clean, complete: true, at: 1 }, prepared)?.parts).toEqual(prepared);
  });

  it('a Markdown text in one part is never marked (there is no earlier part)', () => {
    const prepared = [tree('whole')];
    expect(printPlanFor({ kind: 'markdown', text: parts.join(''), ready: true }, prepared)?.parts).toEqual(prepared);
  });
});

describe('partsInComment through the real line cutter', () => {
  it('marks exactly the parts that begin inside a comment cut across many parts', () => {
    const head = '# Head\n\n';
    const open = '<!--\n';
    const body = 'hidden line\n'.repeat(Math.ceil((2.2 * 1024 * 1024) / 'hidden line\n'.length));
    const tail = '-->\n\nvisible after\n';
    const text = head + open + body + tail;
    const openStart = head.length;
    const closeStart = head.length + open.length + body.length;
    const { parts } = splitMarkdownParts(text, DOCS_RENDER_GATE_BYTES);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    // A part begins inside the comment when its first character comes after the `<!--` and no later than the `-->`'s last character.
    const expected = parts.map((p) => p.start >= openStart + 4 && p.start <= closeStart + 2);
    expect(expected.some(Boolean)).toBe(true);
    expect(expected[0]).toBe(false);
    expect(partsInComment(parts.map((p) => partText(text, p)))).toEqual(expected);
  });
});
