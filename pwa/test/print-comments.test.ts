// Which parts of a Markdown text in parts print as their plain text because of a comment (ticket x2-fu-plain-view-print-comments,
// `printComments.ts#partsInComment`). The rule fails closed, and the cases hold it to its invariant end to end: cut by the real
// cutters (the line cutter at every fourth part size from 24 to 160 bytes in most cases; at every size from 24 to 160 in two of the
// added-lines cases; at one size in the first-part shapes and the other added-lines cases; the block cutter in its own case and in the
// class 12 pin, that one at its sizes and at every size from 6 to 160), or by hand in four cases (an inline opener and its closer,
// `<!-->` after a false opener, two lone carriage return shapes, and the opener that no closer follows), every part prepared by the
// real print render job (the shared library's render in print mode), planned by `printPlanFor`, no part the plan prints as a tree
// shows a word that the whole text's print hides. Each hazard case is also checked to be one: at least one of its parts, printed
// alone, shows such a word, so a case that passes is one the rule had to decide. Eleven cases are no hazard check: the block-cutter
// case (it guards that the block cutter closes and reopens a comment, and that nothing leaks), the opener that no closer follows
// (nothing is hidden), the class 5 case (not a comment), and eight of the nine added-lines cases, which hold instead the parts the
// cutter makes, that no cut splits an opener, or, in the two pins, the token-splitting cuts that are left (wave 124: the cutter's
// added lines no longer leak, and the cases that pinned the leak flipped; each case of the group that is not a pin was red on the
// cutter before its cure).
import { render } from '@synapsium-labs/pinax-lib/render';
import { describe, expect, it } from 'vitest';
import type { PrintNode, PrintTree } from '../src/lib/printAllow';
import { answerRenderJob, type ReaderRenderReply } from '../src/lib/readerRenderJob';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import { partsInComment } from '../src/docs/print/printComments';
import type { PrintPart } from '../src/docs/print/preparePrint';
import { printPlanFor } from '../src/docs/print/printPlan';
import { PRINT_NOT_READY, PRINT_PART_IN_COMMENT } from '../src/docs/print/printWords';
import { partText, splitMarkdownParts, splitMarkdownPartsAt } from '../src/docs/range/mdParts';
import { blocksOf } from './mdPartsJudge';

/** The print tree the render job answers for a Markdown source (its print job, as Print asks it). */
function printOf(md: string): PrintTree {
  let reply: ReaderRenderReply | null = null;
  answerRenderJob({ id: 1, kind: 'render', src: md, print: true }, (r) => { reply = r; });
  const out = (reply as ReaderRenderReply | null)?.outcome;
  if (out?.kind !== 'rendered' || out.printTree === undefined) throw new Error(`no print tree: ${JSON.stringify(out).slice(0, 200)}`);
  return out.printTree;
}

/** The marker words a case plants (`sec` and a number). */
const WORD = /sec\d+/g;

/** The marker words a print tree shows, in its text nodes (iterative: a tree can be deep). */
function treeWords(tree: PrintTree): Set<string> {
  const out = new Set<string>();
  const stack: PrintNode[] = [...tree.nodes];
  for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
    if (x.t === 'text') for (const w of x.v.match(WORD) ?? []) out.add(w);
    else for (const c of x.c) stack.push(c);
  }
  return out;
}

/** The marker words the library's own render of the whole text shows, in print mode. The library, not the render job: the job
 *  refuses a source above the render gate, and a text in parts is above it. */
function wholeWords(text: string): Set<string> {
  const r = render(text, { highlight: false, print: true });
  if (r.outcome !== 'rendered') throw new Error(`the whole did not render: ${r.outcome}`);
  return new Set(r.html.match(WORD) ?? []);
}

/** The print of `text` cut into `texts` (each part's own text, reopen and close lines included), against the whole text's render:
 *  `leaks`, each word a part the plan prints as a tree shows and the whole hides; `alone`, the same for every part printed alone,
 *  whatever the plan does (the hazard the cut makes). */
function judge(text: string, texts: readonly string[]): { leaks: string[]; alone: string[] } {
  const whole = wholeWords(text);
  const hidden = new Set([...(text.match(WORD) ?? [])].filter((w) => !whole.has(w)));
  const prepared: PrintPart[] = texts.map((t) => ({ kind: 'tree', tree: printOf(t) }));
  const plan = printPlanFor({ kind: 'markdown-parts', parts: texts, complete: true, at: 0 }, prepared);
  expect(plan?.notice ?? null, 'the plan prints every part').toBeNull();
  expect(plan?.parts.length).toBe(texts.length);
  const leaks: string[] = [];
  const alone: string[] = [];
  prepared.forEach((p, k) => {
    if (p.kind === 'tree') for (const w of treeWords(p.tree)) if (hidden.has(w)) alone.push(`part ${k}: ${w}`);
  });
  plan?.parts.forEach((p, k) => {
    if (p.kind === 'tree') for (const w of treeWords(p.tree)) if (hidden.has(w)) leaks.push(`part ${k}: ${w}`);
  });
  return { leaks, alone };
}

/** The line cutter (`splitMarkdownParts`) at every fourth part size from 24 to 160 bytes (35 sizes), each cut judged: the leaks with their size, and how
 *  many cuts were a hazard. */
function lineSweep(text: string): { cuts: number; hazards: number; leaks: string[] } {
  let cuts = 0;
  let hazards = 0;
  const leaks: string[] = [];
  for (let max = 24; max <= 160; max += 4) {
    const { parts } = splitMarkdownParts(text, max);
    if (parts.length < 2) continue;
    cuts += 1;
    const j = judge(text, parts.map((p) => partText(text, p)));
    if (j.alone.length > 0) hazards += 1;
    for (const l of j.leaks) leaks.push(`${max} bytes, ${l}`);
  }
  return { cuts, hazards, leaks };
}

/** Each lineSweep holds: some cut is a hazard (the shape needs a decision), and no cut leaks. */
function holdsOnLineCuts(text: string): void {
  const s = lineSweep(text);
  expect(s.cuts, 'the line cutter cuts the shape').toBeGreaterThan(0);
  expect(s.hazards, 'CONTROL: a part printed alone shows a word the whole hides').toBeGreaterThan(0);
  expect(s.leaks, `${s.cuts} cuts`).toEqual([]);
}

/** Paragraphs of filler, each a numbered line and a blank line (a cut candidate between them). */
const filler = (n: number, word = 'filler'): string => Array.from({ length: n }, (_, i) => `${word} ${i}\n\n`).join('');

describe('partsInComment: the rule, unit cases (no grammar is read: no fence, no line, no code)', () => {
  it('marks nothing with no comment, no parts or one part', () => {
    expect(partsInComment(['# A\n', 'text\n', 'more\n'])).toEqual([false, false, false]);
    expect(partsInComment([])).toEqual([]);
    expect(partsInComment(['<!-- open forever\n'])).toEqual([false]);
    expect(partsInComment(['<!-- a -->\n'])).toEqual([false]);
  });

  it('marks a first part that holds a whole comment (it starts where the document does, but alone it can end in another context: a code span)', () => {
    expect(partsInComment(['a\n<!--\nhidden\n-->\nb\n', 'c\n', 'd\n'])).toEqual([true, false, false]);
  });

  it('marks a later part that holds a whole comment (alone, its start may be read in another context: a fence, a list, a code span)', () => {
    expect(partsInComment(['a\n', 'b <!-- c -->\n', 'd\n'])).toEqual([false, true, false]);
  });

  it('marks the part that holds the opener, every part inside the comment and the part that holds the closer', () => {
    expect(partsInComment(['a\n', '<!--\nhidden\n', 'still hidden\n', '-->\nvisible\n', 'after\n'])).toEqual([false, true, true, true, false]);
    expect(partsInComment(['a <!-- sec1\n', 'more --> b\n'])).toEqual([true, true]);
  });

  it('marks nothing for an opener no closer follows anywhere (the whole text shows it as text too)', () => {
    expect(partsInComment(['a\n', '<!--\nhidden\n', 'x\n', 'y\n'])).toEqual([false, false, false, false]);
    expect(partsInComment(['Use `<!--` to open.\n\n', 'prose\n', 'more prose\n'])).toEqual([false, false, false]);
  });

  it('reads no fence: an opener inside one counts, and a closer inside one ends a comment', () => {
    expect(partsInComment(['```\n<!--\n```\n', 'x\n', '```\n-->\n```\n', 'y\n'])).toEqual([true, true, true, false]);
  });

  it('a closer that overlaps an opener (`<!-->`, `<!--->`) never ends the comment that opener may begin', () => {
    // The first opener is inline code, so the library hides nothing from it; the second, `<!-->`, opens an inline comment that runs
    // to the closer three lines on. Ending the scan at `<!-->`'s own dashes would leave part 2 unmarked, inside that comment.
    expect(partsInComment(['x `<!--` y\n', 'z <!--> sec2\n', 'w sec3\n', 'v -->\n', 'u\n'])).toEqual([true, true, true, true, false]);
    expect(partsInComment(['<!---> a\n', 'b\n', 'c -->\n', 'd\n'])).toEqual([true, true, true, false]);
  });

  it('a `-->` after a run of three backticks or tildes on its line ends nothing (a cutter\'s reopen line copies the info string)', () => {
    expect(partsInComment(['<!--\n', '``` x-->\n', 'y\n', '-->\n', 'after\n'])).toEqual([true, true, true, true, false]);
    expect(partsInComment(['<!--\n', '~~~ -->\n', 'y\n', '-->\n', 'after\n'])).toEqual([true, true, true, true, false]);
    // A fence line earlier, on a line of its own, stops no closer.
    expect(partsInComment(['<!--\n```\n', '-->\n', 'y\n'])).toEqual([true, true, false]);
  });

  it('reads an opener and a closer cut in the middle of their own characters', () => {
    expect(partsInComment(['a <!', '-- b\n', 'c\n', 'd -', '-', '> e\n', 'f\n'])).toEqual([true, true, true, true, true, true, false]);
  });

  it('does not read `--` and `>` split by a line break as a closer', () => {
    expect(partsInComment(['<!--\n--\n', '>\n', 'x\n', '-->\n', 'y\n'])).toEqual([true, true, true, true, false]);
  });

  it('reads no line end: a lone carriage return is text to it', () => {
    expect(partsInComment(['a\r<!-- b\r', 'c\r', '--> d\r', 'e\r'])).toEqual([true, true, true, false]);
  });

  it('reads the rest of a line after a closer for another opener, and ignores a closer with no opener', () => {
    expect(partsInComment(['<!-- a\n--> x <!-- b\n', 'z\n', 'w -->\n', 'q\n'])).toEqual([true, true, true, false]);
    expect(partsInComment(['a --> b\n', '-->\n', 'c\n'])).toEqual([false, false, false]);
  });

  it('a comment the block cutter closes at a part\'s end and reopens at the next part\'s start: each of the two parts holds a whole comment', () => {
    expect(partsInComment(['a <!--\nx\n-->\n', '<!--\ny\n-->\nb\n', 'c\n'])).toEqual([true, true, false]);
  });

  it('reads `<!` then `--` with a character between as no opener', () => {
    expect(partsInComment(['<! --\n', '<!-\n', 'x -->\n'])).toEqual([false, false, false]);
  });
});

describe('the print plan prints a marked part as its plain text (printPlanFor), the others as the render job prints them', () => {
  const parts = ['# A\n\n<!-- hidden from here\n', 'hidden text\n-->\n\nshown\n', 'more shown\n'];

  it('the part holding the opener and the part inside the comment are plain, prepared or not; the third prints its real tree', () => {
    const prepared: PrintPart[] = parts.map((t) => ({ kind: 'tree', tree: printOf(t) }));
    // What part 0 printed alone shows: the opener's line as text, which the whole hides.
    expect(treeWords(printOf('sec4 <!-- sec5\n'))).toEqual(new Set(['sec4', 'sec5']));
    const plan = printPlanFor({ kind: 'markdown-parts', parts, complete: true, at: 0 }, prepared);
    expect(plan?.parts).toEqual([
      { kind: 'plain', text: parts[0], why: PRINT_PART_IN_COMMENT },
      { kind: 'plain', text: parts[1], why: PRINT_PART_IN_COMMENT },
      prepared[2],
    ]);
    const notYet = printPlanFor({ kind: 'markdown-parts', parts, complete: true, at: 0 }, [prepared[0]!, null, null]);
    expect(notYet?.parts).toEqual([
      { kind: 'plain', text: parts[0], why: PRINT_PART_IN_COMMENT },
      { kind: 'plain', text: parts[1], why: PRINT_PART_IN_COMMENT },
      { kind: 'plain', text: parts[2], why: PRINT_NOT_READY },
    ]);
  });

  it('a document whose only comment is closed in its first part prints that part plain and the others as before (the cost)', () => {
    const clean = ['# A\n\n<!-- closed -->\n', 'text\n'];
    const prepared: PrintPart[] = clean.map((t) => ({ kind: 'tree', tree: printOf(t) }));
    expect(printPlanFor({ kind: 'markdown-parts', parts: clean, complete: true, at: 1 }, prepared)?.parts).toEqual([
      { kind: 'plain', text: clean[0], why: PRINT_PART_IN_COMMENT },
      prepared[1],
    ]);
  });

  it('a document with no comment prints every part as before', () => {
    const clean = ['# A\n\ntext <!- not one -\n', 'more -> text\n'];
    const prepared: PrintPart[] = clean.map((t) => ({ kind: 'tree', tree: printOf(t) }));
    expect(printPlanFor({ kind: 'markdown-parts', parts: clean, complete: true, at: 1 }, prepared)?.parts).toEqual(prepared);
  });

  it('a Markdown text in one part is never marked', () => {
    const prepared: PrintPart[] = [{ kind: 'tree', tree: printOf(parts.join('')) }];
    expect(printPlanFor({ kind: 'markdown', text: parts.join(''), ready: true }, prepared)?.parts).toEqual(prepared);
  });
});

describe('end to end: no part the plan prints as a tree shows what the whole text hides', { timeout: 600000 }, () => {
  it('F1: the part that holds the opener, at the real part size (a comment of 2.2 MiB, the line cutter)', () => {
    const head = '# Head\n\n';
    const open = '<!--\n';
    const body = 'sec10 line\n'.repeat(Math.ceil((2.2 * 1024 * 1024) / 'sec10 line\n'.length));
    const tail = '-->\n\nvisible sec11\n';
    const text = head + open + body + tail;
    const { parts } = splitMarkdownParts(text, DOCS_RENDER_GATE_BYTES);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    const texts = parts.map((p) => partText(text, p));
    const j = judge(text, texts);
    expect(j.alone.length, 'CONTROL: the part with the opener, alone, prints the hidden lines').toBeGreaterThan(0);
    expect(j.leaks).toEqual([]);
    // Every part that touches the comment, from its opener to its closer, is marked; any other is not.
    const openAt = head.length;
    const closeEnd = head.length + open.length + body.length + 3;
    expect(partsInComment(texts)).toEqual(parts.map((p) => p.start < closeEnd && p.end > openAt));
  });

  it('F1: an inline opener in the first part, its closer in the next', () => {
    const texts = ['a <!-- sec12\n', 'more --> b\n'];
    const j = judge(texts.join(''), texts);
    expect(j.alone.length, 'CONTROL').toBeGreaterThan(0);
    expect(j.leaks).toEqual([]);
  });

  it('F2: a false opener (inline code) and a fence holding `<!-- c -->` before a real comment', () => {
    holdsOnLineCuts('Use `<!--` to open.\n\n```html\n<!-- c -->\n```\n\n<!--\n' + filler(8, 'sec20') + '-->\n' + filler(4));
  });

  it('F2: a paragraph `<!--` with no closer, then a fence holding `-->`, before a real comment', () => {
    holdsOnLineCuts('text <!--\n\n```\n-->\n```\n\n<!--\n' + filler(8, 'sec21') + '-->\n' + filler(4));
  });

  it('F2: `<!-->`, then a fence holding `-->`, before a real comment', () => {
    holdsOnLineCuts('<!-->\n\n```\n-->\n```\n\n<!--\n' + filler(8, 'sec22') + '-->\n' + filler(4));
  });

  it('F2: `<!--` in indented code, then a fence holding `-->`, before a real comment', () => {
    holdsOnLineCuts('    <!--\n\n```\n-->\n```\n\n<!--\n' + filler(8, 'sec23') + '-->\n' + filler(4));
  });

  it('F2: a fence in a quote holding `<!--`, then a fence holding `-->`, before a real comment', () => {
    holdsOnLineCuts('> ```\n> <!--\n> ```\n\n```\n-->\n```\n\n<!--\n' + filler(8, 'sec24') + '-->\n' + filler(4));
  });

  it('F2: `<!-->` after a false opener opens an inline comment the scan must not take as closed', () => {
    const texts = ['x `<!--` y\n', 'z <!--> sec25\n', 'w sec26\n', 'v -->\n', 'u\n'];
    const j = judge(texts.join(''), texts);
    expect(j.alone.length, 'CONTROL').toBeGreaterThan(0);
    expect(j.leaks).toEqual([]);
  });

  it('F3: a fence under a list item, which the item\'s end closes', () => {
    holdsOnLineCuts('- a\n  ```\nb\n\n<!--\n' + filler(8, 'sec30') + '-->\n' + filler(4));
  });

  it('F3: a list item\'s fence whose closer is indented four or five spaces', () => {
    holdsOnLineCuts('- item\n  ```\n  code\n     ```\n\n<!-- hidden\n' + filler(8, 'sec31') + '-->\n' + filler(4));
  });

  it('F3: an unclosed fence that ends with its list item', () => {
    holdsOnLineCuts('- item\n  ```\n  code\n\nnext para\n\n<!--\n' + filler(8, 'sec32') + '-->\n' + filler(4));
  });

  it('F3: front matter holding a fence-looking line', () => {
    holdsOnLineCuts('---\nx: |\n  ```\n---\n\n<!--\n' + filler(8, 'sec33') + '-->\n' + filler(4));
  });

  it('F4: a lone carriage return ends a line for the library (a fence closed, then the opener)', () => {
    for (const texts of [['~~~\r~~~\r<!--\n', 'sec40\n', '--> ok\n'], ['~~~\r~~~\r<!--\r', 'sec41\r', '--> ok\r']]) {
      const j = judge(texts.join(''), texts);
      expect(j.alone.length, `CONTROL ${JSON.stringify(texts)}`).toBeGreaterThan(0);
      expect(j.leaks, JSON.stringify(texts)).toEqual([]);
    }
    holdsOnLineCuts('```\nx\n```\r<!--\n' + filler(8, 'sec42') + '-->\n' + filler(4));
  });

  it('a part read alone in another context than the whole: a fence opened inside a comment, which the cutter reopens after it', () => {
    holdsOnLineCuts('<!--\n```\nx\n-->\n\n' + filler(8) + '<!-- sec50 -->\n\n' + filler(8));
  });

  it('a part read alone in another context: a list item\'s comment indented four columns, which alone is indented code', () => {
    holdsOnLineCuts('- item\n\n' + Array.from({ length: 10 }, (_, i) => `  para ${i}\n\n`).join('') + '    <!-- sec51 -->\n\n'
      + Array.from({ length: 10 }, (_, i) => `  more ${i}\n\n`).join(''));
  });

  it('a part read alone in another context: a code span across a cut, which alone pairs its backticks around a comment', () => {
    holdsOnLineCuts('a `x\n' + Array.from({ length: 10 }, (_, i) => `line ${i}\n`).join('') + 'y` b <!-- sec52 --> `c\n'
      + Array.from({ length: 10 }, (_, i) => `tail ${i}\n`).join(''));
  });

  it('a part read alone in another context: a fence a lone carriage return closed, which the cutter reopens', () => {
    holdsOnLineCuts('```\nx\n```\rafter\n' + filler(8) + '<!-- sec53 -->\n\n' + filler(8));
  });

  it('a reopened fence whose info string holds `-->`, inside a real comment', () => {
    holdsOnLineCuts('```-->\nx\n```\r<!--\n' + filler(8, 'sec54') + '-->\n' + filler(4));
    holdsOnLineCuts('<!--\n```x-->\n\n<!--\n' + filler(8, 'sec55') + '-->\n' + filler(4));
  });

  it('review 5555 F3: a first part that ends inside a backtick run, whose cut-off backtick pairs with an earlier one around a comment', () => {
    const text = '`a <!-- sec70 --> b ```\n\n' + filler(4);
    const texts = splitMarkdownParts(text, 21).parts.map((p) => partText(text, p));
    expect(texts[0], 'the cut takes one backtick of the run').toBe('`a <!-- sec70 --> b `');
    const j = judge(text, texts);
    expect(j.alone, 'CONTROL: the first part alone is a code span showing the comment').toContain('part 0: sec70');
    expect(j.leaks).toEqual([]);
  });

  it('review 5555 F3: a first part cut at a line end inside a paragraph, alone a code span around a comment', () => {
    const text = 'a [`<!-- sec71 -->`\nb ```\n\n' + filler(8);
    const texts = splitMarkdownParts(text, 24).parts.map((p) => partText(text, p));
    expect(texts[0], 'the cut ends the first part at the paragraph\'s first line').toBe('a [`<!-- sec71 -->`\n');
    const j = judge(text, texts);
    expect(j.alone, 'CONTROL: the first part alone is a code span showing the comment').toContain('part 0: sec71');
    expect(j.leaks).toEqual([]);
  });

  it('through the block cutter, which closes a comment larger than a part at the part\'s end and reopens it at the next part\'s start', async () => {
    const text = '# Head\n\n' + filler(3) + '<!--\n' + filler(12, 'sec60') + '-->\n\n' + filler(3) + 'x <!-- sec61 --> y\n\n' + filler(3);
    const { blocks, tailFrom } = await blocksOf(text);
    let pairs = 0;
    for (const max of [60, 80, 120, 160]) {
      const parts = splitMarkdownPartsAt(text, max, blocks, tailFrom).parts;
      expect(parts.length).toBeGreaterThan(1);
      const texts = parts.map((p) => partText(text, p));
      for (let k = 1; k < texts.length; k += 1) if (texts[k - 1]!.endsWith('-->\n') && texts[k]!.startsWith('<!--\n')) pairs += 1;
      expect(judge(text, texts).leaks, `${max} bytes`).toEqual([]);
    }
    expect(pairs, 'the cutter closed and reopened the comment').toBeGreaterThan(0);
  });
});

describe('what the rule leaves unmarked, read from the render', { timeout: 600000 }, () => {
  it('an opener that no closer follows marks nothing: the whole text\'s render shows its text too, as each part alone does', () => {
    const texts = ['a\n\n<!-- sec80 opened\n\n', 'sec81 after it\n\n', 'end sec82\n'];
    const text = texts.join('');
    expect(partsInComment(texts)).toEqual([false, false, false]);
    expect(wholeWords(text), 'the whole shows the opener\'s line and what follows').toEqual(new Set(['sec80', 'sec81', 'sec82']));
    expect(texts.map((t) => [...treeWords(printOf(t))]), 'each part alone shows the same words').toEqual([['sec80'], ['sec81'], ['sec82']]);
    expect(judge(text, texts)).toEqual({ leaks: [], alone: [] });
  });

  it('today\'s behaviour, the line cutter\'s residual class 5 and not this rule\'s: a link reference definition that starts a part cut inside a list item prints as indented code', () => {
    // The shape measured in fix round 1: alone, the part has lost its list item, so the definition's line, indented four columns, is
    // indented code. A cutter that keeps the item's context flips this case on purpose.
    const text = '- item\n\n' + Array.from({ length: 10 }, (_, i) => `  para ${i}\n\n`).join('') + '    [sec90]: http://example.com/x\n\n'
      + Array.from({ length: 10 }, (_, i) => `  more ${i}\n\n`).join('');
    expect(wholeWords(text).has('sec90'), 'the whole hides the definition').toBe(false);
    const s = lineSweep(text);
    const leakingCuts = new Set(s.leaks.map((l) => l.split(',')[0])).size;
    expect(s.leaks.every((l) => l.endsWith(': sec90'))).toBe(true);
    expect({ cuts: s.cuts, leakingCuts }, 'as measured: 30 of the 35 cuts print the definition').toEqual({ cuts: 35, leakingCuts: 30 });
  });
});

describe('the line cutter\'s added lines carry no text past a fence line and stand between the halves of no token the rule needs (wave 124, ticket x2-fu-line-cutter-added-lines-leak-comment-text)', { timeout: 600000 }, () => {
  // Shapes from review 5555 F1 and F2. Until wave 124 these three cases pinned a leak the line cutter made with the lines it adds to
  // a part, which the rule never sees as a token (each measured red against the cured cutter, so they had to flip). The cure is the
  // cutter's (`mdParts.ts`): a fence's reopen line stops its word at a lone carriage return, and a mid-line cut it follows with a close
  // line never lands inside `<!--` (review 5586 F2 closed the last such cut, and pins the two token-splitting cuts that are left, which
  // put no line between a token's halves the rule needs). Each now holds that nothing the whole hides prints, with the parts the
  // cutter makes pinned. The class 12 pin is the block cutter's (review 5586 F7, D-9513).

  it('a fence-looking line in a comment whose info string has a lone carriage return: the reopen line stops at it, so no later part prints the comment text', () => {
    const text = '<!--\n```x\rsec72\n-->\n\n' + filler(12);
    expect(wholeWords(text).has('sec72'), 'the whole hides it').toBe(false);
    const s = lineSweep(text);
    expect(s.cuts, 'the line cutter cuts the shape').toBeGreaterThan(0);
    expect(s.leaks, `${s.cuts} cuts (until wave 124: 97 leaking part-sightings at every fourth size from 24 to 136 bytes, mid-line cuts at 24 and line-end cuts from 28)`).toEqual([]);
    const texts = splitMarkdownParts(text, 24).parts.map((p) => partText(text, p));
    for (const t of texts.slice(2)) expect(t.startsWith('``` x\n'), `a later part reopens with the word alone: ${JSON.stringify(t)}`).toBe(true);
  });

  it('review 5586 F6: a fence-looking line in a comment whose info string starts with a lone carriage return: the reopen line carries no word', () => {
    // The library ends the fence line at the carriage return, so the fence has no info string and `sec82` is the next line, inside the
    // comment. Until this round the cutter trimmed the carriage return away and every later part reopened with ``` sec82.
    const text = '<!--\n```\rsec82\n-->\n\n' + filler(12);
    expect(wholeWords(text).has('sec82'), 'the whole hides it').toBe(false);
    const texts = splitMarkdownParts(text, 24).parts.map((p) => partText(text, p));
    for (const t of texts.slice(2)) expect(t.startsWith('```\n'), `a later part reopens with no word: ${JSON.stringify(t)}`).toBe(true);
    expect(lineSweep(text).leaks).toEqual([]);
  });

  it('an opener cut mid-line inside a fence the cutter believes open: the cut steps back to the opener, so it stays whole', () => {
    const text = '<!--\n```\n-->\n\nxxxxxxxxxxxxxxxxxxxxxxxxxxx <!-- sec73 --> y\n';
    const texts = splitMarkdownParts(text, 40).parts.map((p) => partText(text, p));
    // Until wave 124 the third part ended `<!-` and the fourth began `- sec73`, with fence lines between the halves.
    expect(texts).toEqual(['<!--\n', '```\n-->\n\n```\n', '```\nxxxxxxxxxxxxxxxxxxxxxxxxxxx \n```\n', '```\n<!-- sec73 --> y\n']);
    expect(partsInComment(texts)).toEqual([true, true, false, true]);
    expect(judge(text, texts).leaks, 'until wave 124: part 3 printed sec73').toEqual([]);
  });

  it('an opener and a closer on long lines inside a fence the cutter believes open: at every part size from 24 to 160 bytes no cut splits either, and nothing hidden prints', () => {
    const text = '<!--\n```\n-->\n\n' + 'x'.repeat(50) + ' <!-- sec77\n' + 'y'.repeat(50) + ' sec78 --> z\n\n' + filler(4);
    expect(['sec77', 'sec78'].some((w) => wholeWords(text).has(w)), 'the whole hides both').toBe(false);
    /** Whether `off` falls strictly inside a `<!--` or `-->` of the text. */
    const inToken = (off: number): boolean => [1, 2, 3].some((d) => text.startsWith('<!--', off - d)) || [1, 2].some((d) => text.startsWith('-->', off - d));
    const split = new Set<number>();
    for (let max = 24; max <= 160; max += 1) {
      const { parts } = splitMarkdownParts(text, max);
      for (const p of parts) if (inToken(p.end)) split.add(max);
      expect(judge(text, parts.map((p) => partText(text, p))).leaks, `${max} bytes`).toEqual([]);
    }
    expect([...split], 'sizes whose cut splits a token (until wave 124, among them: 40)').toEqual([]);
  });

  it('review 5561\'s two shapes: a closer cut mid-line with no carriage return, and an opener cut beside a long reopen word, print nothing hidden', () => {
    // F1: the comment's prose printed as an ordinary paragraph (every mark false, part 2 alone `<p>sec79 prose</p>`), at 25 bytes. F2:
    // the trigger is a line that does not fit beside the fence lines the cutter adds (the reopen carries up to 64 bytes of the info
    // word), not only a line longer than the part: at 85 bytes part 2 printed sec80.
    const f1 = '# Doc\n\n<!--\n```\nsec79 code\n```\n\nsec79 prose\n\n```\n' + 'x'.repeat(46) + ' -->\n\nvisible\n';
    const f2 = '<!--\n```' + 'q'.repeat(60) + '\n-->\n\nab <!-- sec80 --> y\n\n' + filler(6);
    for (const [text, max, word] of [[f1, 25, 'sec79'], [f2, 85, 'sec80']] as const) {
      expect(wholeWords(text).has(word), `the whole hides ${word}`).toBe(false);
      const texts = splitMarkdownParts(text, max).parts.map((p) => partText(text, p));
      const j = judge(text, texts);
      expect(j.alone.length, `CONTROL ${word}: a part printed alone shows it`).toBeGreaterThan(0);
      expect(j.leaks, `${word} at ${max} bytes`).toEqual([]);
    }
  });

  it('review 5586 F2: `<!-->` and `<!--->` where a part starts: the step-back never leaves a cut inside the opener, and nothing hidden prints', () => {
    // Until this round, with the opener at a part's start and room for four bytes (four or five for `<!--->`), the cut landed in the
    // `-->` the opener overlaps, the step-back moved it to that `-->`'s start, inside the opener, and stopped there: fence lines went
    // between `<!` and `-->`, the rule saw no opener, and later parts printed sec81 as code (measured red at afa446fd32, 12 cuts inside the opener: at 24,
    // 34, 54 and 74 bytes for `<!-->`, and at 24, 25, 34, 35, 54, 55, 74 and 75 for `<!--->`, info words of 10, 20, 40 and 60 bytes).
    const opener = (text: string, off: number): boolean => [1, 2, 3].some((d) => text.startsWith('<!--', off - d));
    const leaks: string[] = [];
    const openerSplits: string[] = [];
    for (const tok of ['<!-->', '<!--->']) {
      for (const info of [10, 20, 40, 60]) {
        const text = '<!--\n```' + 'w'.repeat(info) + '\n-->\n\nx ' + tok + ' sec81 --> y\n\n' + filler(3);
        expect(wholeWords(text).has('sec81'), 'the whole hides it').toBe(false);
        for (let max = 24; max <= 160; max += 1) {
          const { parts } = splitMarkdownParts(text, max);
          for (const p of parts) if (opener(text, p.end)) openerSplits.push(`${tok} ${info} at ${max}`);
          for (const l of judge(text, parts.map((p) => partText(text, p))).leaks) leaks.push(`${tok} ${info} at ${max}: ${l}`);
        }
      }
    }
    expect(openerSplits, 'cuts inside an opener').toEqual([]);
    expect(leaks).toEqual([]);
  });

  it('the two cuts the line cutter still makes inside a token (pinned, review 5586 F2): neither puts a line between the halves of a token the rule needs', () => {
    // (a) `<!-->` where a part starts, with room for four bytes: the opener stays whole and the cut splits the `-->` it overlaps, which
    // ends nothing the opener begins (the rule's overlap clause).
    const a = '<!--\n```wwwwwwwwww\n-->\n\nx <!--> sec81 --> y\n\n' + filler(3);
    const pa = splitMarkdownParts(a, 24).parts;
    expect(pa.some((p) => p.end === a.indexOf('<!-->') + 4), '(a): a part ends right after the opener, inside its `-->`').toBe(true);
    expect(judge(a, pa.map((p) => partText(a, p))).leaks).toEqual([]);
    // (b) A token where a part starts, with less than four bytes of room beside the reopen line: the cut splits it to make progress, the
    // part then has no close line and the next no reopen, so the halves meet when the rule reads the parts in order.
    const b = '<!--\n```' + 'w'.repeat(20) + '\n-->\n\n<!-- sec81 --> y\n\n' + filler(3);
    const pb = splitMarkdownParts(b, 24).parts;
    const at = b.lastIndexOf('<!--');
    const k = pb.findIndex((p) => p.end > at && p.end < at + 4);
    expect(k, '(b): a part ends inside the opener').toBeGreaterThanOrEqual(0);
    expect([pb[k]!.close, pb[k + 1]!.reopen], '(b): no line between the halves').toEqual([null, null]);
    expect(judge(b, pb.map((p) => partText(b, p))).leaks).toEqual([]);
  });

  it('class 12 of the cutter\'s residuals (pinned, review 5586 F7, D-9513): the block cutter\'s fence step can end a part inside `-->`, and nothing hidden prints', async () => {
    // On a line inside a fence the block cutter cuts, a `-->` right before white space and a fence run: the step that keeps a part's
    // tail from starting with such a run moves the cut back past the white space and one character, into the `-->`. Today's answer is
    // pinned: the split at these sizes (among others: review 5598 M1 measured more from 6 to 400), and no leak. When the split goes, the
    // class has closed and the plan's words change with it. No part of these texts printed alone shows hidden text at any such split,
    // with the rule or without it, so this case does not show the rule is what prevents a leak; that the rule fails closed here (it
    // sees no closer, the opener stays pending, more parts are marked) is by reading (review 5598 F4).
    const line = 'x'.repeat(29) + '--> ```y';
    const closer = (text: string, off: number): boolean => [1, 2].some((d) => text.startsWith('-->', off - d));
    for (const [name, text, sizes] of [
      ['a top-level fence', '`<!--` in code\n\n```\n' + line + '\n```\n\nz <!-- sec92 --> w\n\n' + filler(3), [20, 42]],
      ['a fence in a list item', '`<!--` in code\n\n- item\n\n  ```\n  ' + line + '\n  ```\n\nz <!-- sec92 --> w\n\n' + filler(3), [20, 28, 50]],
    ] as const) {
      expect(wholeWords(text).has('sec92'), `${name}: the whole hides it`).toBe(false);
      const { blocks, tailFrom } = await blocksOf(text);
      for (const max of sizes) {
        const parts = splitMarkdownPartsAt(text, max, blocks, tailFrom).parts;
        expect(parts.some((p) => p.end < text.length && closer(text, p.end)), `${name} at ${max} bytes: a part ends inside \`-->\``).toBe(true);
        expect(judge(text, parts.map((p) => partText(text, p))).leaks, `${name} at ${max} bytes`).toEqual([]);
      }
    }
    // The class's other shape: a token on a line of a fence or a comment the block cutter cuts, in a part with less than four bytes of
    // room beside the lines it adds, so `codePointCut` must split the token to make progress. The room is the part size less the reopen
    // line, which carries the info word, so the sizes grow with that word (review 5598 F5); these texts have none.
    const token = (text: string, off: number): boolean => closer(text, off) || [1, 2, 3].some((d) => text.startsWith('<!--', off - d));
    const tiny: [string, string, number[]][] = [
      ['a fence line that starts with `-->`', '`<!--` in code\n\n```\n-->' + 'x'.repeat(40) + '\n```\n\nz <!-- sec92 --> w\n\n' + filler(3), [6, 10, 11]],
      ['a comment line that starts with `<!--`', '<!--\n' + 'a'.repeat(30) + '\n<!--' + 'x'.repeat(40) + '\nsec92\n-->\n\n' + filler(3), [11, 12, 13]],
    ];
    for (const [name, text, want] of tiny) {
      const { blocks, tailFrom } = await blocksOf(text);
      const got: number[] = [];
      for (let max = 6; max <= 160; max += 1) {
        const parts = splitMarkdownPartsAt(text, max, blocks, tailFrom).parts;
        if (parts.some((p) => p.end < text.length && token(text, p.end))) got.push(max);
        expect(judge(text, parts.map((p) => partText(text, p))).leaks, `${name} at ${max} bytes`).toEqual([]);
      }
      expect(got, `${name}: the sizes whose cut splits a token`).toEqual(want);
    }
  });

  it('a closer after a lone carriage return: no fence line the cutter adds splits it, so the scan sees it and marks the comment\'s parts', () => {
    const text = '# Doc\n\n<!-- sec741\n~~~ y\rsec75\nmore -->\n\n' + filler(12);
    const texts = splitMarkdownParts(text, 24).parts.map((p) => partText(text, p));
    expect(texts.some((t) => t.includes('-->')), 'until wave 124 no part held the closer whole').toBe(true);
    expect(partsInComment(texts).slice(1, 4)).toEqual([true, true, true]);
    expect(judge(text, texts).leaks, 'until wave 124: sec741 and sec75 printed').toEqual([]);
  });
});

describe('the cost of failing closed', () => {
  it('an opener in inline code, then about 4.4 MiB of prose: 0 of 9 parts marked, and 9 of 9 with one closed comment at its end (the same shape as review 5542\'s F5 document)', () => {
    const para = 'Prose with no comment at all, a line of ordinary words to fill the document.\n\n';
    const text = 'Use `<!--` to open.\n\n' + para.repeat(Math.ceil((4.4 * 1048576) / para.length));
    const marked = (t: string): [number, number] => {
      const m = partsInComment(splitMarkdownParts(t, DOCS_RENDER_GATE_BYTES).parts.map((p) => partText(t, p)));
      return [m.filter(Boolean).length, m.length];
    };
    expect(marked(text), 'as written').toEqual([0, 9]);
    expect(marked(text + '<!-- c -->\n'), 'with one closed comment at its end').toEqual([9, 9]);
  });
});
