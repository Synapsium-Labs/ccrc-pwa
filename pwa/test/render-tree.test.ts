// The render tree (X2 P6.1 Step 0b2): the rendered html, parsed in the worker, and the source blocks its `data-line` marks name.
// `renderedBlocks` is the one reader of those marks, so the Markdown parts cut where the library's own parse cuts. The cases
// render with the library itself (highlight off, as the job does) and read the answer in 0-based source lines, [from, to).
import { render } from '@synapsium-labs/pinax-lib/render';
import { describe, expect, it } from 'vitest';
import { parseRendered, renderedBlocks, renderedHeadings, type MdBlock } from '../src/lib/renderTree';

const blocksOf = (md: string): readonly MdBlock[] => {
  const r = render(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture: ${r.outcome}`);
  return renderedBlocks(parseRendered(r.html), md);
};

/** A block as the cases write it: from, to, kind, and the same of its items. */
const flat = (b: MdBlock): unknown[] => [b.from, b.to, b.kind, ...(b.items === undefined ? [] : [b.items.map(flat)])];

/** The probe document: every shape that has a mark, and the ones that have none. Line numbers (1-based) in the comments. */
const PROBE = [
  '---', 'title: T', '---', // 1-3 front matter
  '# Heading one', // 4
  '', // 5
  'para line one', // 6
  'lazy line', // 7
  '', // 8
  '- item a', // 9
  '  ```ts', // 10
  '  code', // 11
  '  ```', // 12
  '- item b', // 13
  '', // 14
  '```js', // 15
  'x', // 16
  '```', // 17
  '', // 18
  '> quote', // 19
  '> ```', // 20
  '> q code', // 21
  '> ```', // 22
  '', // 23
  '<details>', // 24
  '<summary>Sum</summary>', // 25
  '', // 26
  'inside details', // 27
  '', // 28
  '</details>', // 29
  '', // 30
  'Foot[^1] ref', // 31
  '', // 32
  '[^1]: The note', // 33
  '', // 34
  '<!-- id:anchor -->', // 35
  '', // 36
  '| a | b |', // 37
  '|---|---|', // 38
  '| 1 | 2 |', // 39
  '', // 40
  '    indented code', // 41
  '', // 42
  '- [ ] task', // 43
  '- [x] done', // 44
  '', // 45
  'Setext', // 46
  '------', // 47
  '', // 48
  '***', // 49
  '', // 50
  '> [!NOTE]', // 51
  '> alert text', // 52
  '', // 53
  '```mermaid', // 54
  'flowchart LR', // 55
  '  A-->B', // 56
  '```', // 57
  '',
].join('\n');

describe('render tree', () => {
  it('render tree: the outermost data-line elements are the blocks, in source lines', () => {
    const got = blocksOf(PROBE).map((b) => [b.from, b.to, b.kind]);
    expect(got).toEqual([
      [0, 3, 'other'], //   front matter: the meta list
      [3, 4, 'heading'], // # Heading one
      [5, 7, 'other'], //   a paragraph and its lazy line
      [8, 14, 'list'], //   the list, whose item holds a fence
      [14, 17, 'fence'], // a fence
      [18, 22, 'quote'], // the quote, whose last block is a fence
      [26, 27, 'other'], // the paragraph inside the details lines (the `<details>` and `<summary>` lines carry no mark)
      [30, 31, 'other'], // the paragraph with the footnote reference
      [32, 33, 'other'], // the footnote definition's paragraph, which the renderer puts at the end of the page
      [36, 39, 'other'], // the table (its wrapper and the comment anchor carry no mark)
      [40, 41, 'code'], //  indented code: a bare `pre`
      [42, 45, 'list'], //  the task list
      [45, 47, 'heading'], // the setext heading
      [48, 49, 'other'], // the thematic break
      [50, 52, 'other'], // the alert
      [53, 57, 'fence'], // the Mermaid fence
    ]);
    // Sorted and apart.
    const all = blocksOf(PROBE);
    for (let i = 1; i < all.length; i += 1) expect(all[i]!.from).toBeGreaterThanOrEqual(all[i - 1]!.to);
  });

  it('render tree: a heading of level three or more is an other block, only h1 and h2 are heading', () => {
    expect(blocksOf('### three\n\n#### four\n\n# one\n').map((b) => [b.from, b.to, b.kind])).toEqual([
      [0, 1, 'other'], [2, 3, 'other'], [4, 5, 'heading'],
    ]);
  });

  it('render tree: a list\'s items and a quote\'s blocks are its items', () => {
    const md = [
      '- one', // 1
      '- two', // 2
      '  ```sh', // 3
      '  run', // 4
      '  ```', // 5
      '  tail', // 6
      '- three', // 7
      '', // 8
      '> lead', // 9
      '>', // 10
      '> ```', // 11
      '> q', // 12
      '> ```', // 13
      '>', // 14
      '> - nested', // 15
      '', // 16
      '1. a', // 17
      '2. b', // 18
    ].join('\n') + '\n';
    expect(blocksOf(md).map(flat)).toEqual([
      // The list takes the blank line after its last item; `tail` is the item's own text, not a block.
      [0, 8, 'list', [
        [0, 1, 'other'],
        [1, 6, 'other', [[2, 5, 'fence']]],
        [6, 8, 'other'],
      ]],
      [8, 15, 'quote', [[8, 9, 'other'], [10, 13, 'fence'], [14, 15, 'list']]],
      [16, 18, 'list', [[16, 17, 'other'], [17, 18, 'other']]],
    ]);
  });

  it('render tree: a footnote\'s own blocks are one block, so a part never ends inside a footnote', () => {
    const md = 'See[^n].\n\n[^n]: first para\n\n    second para\n\n    ```js\n    code\n    ```\n\nafter\n';
    const got = blocksOf(md).map((b) => [b.from, b.to, b.kind]);
    expect(got).toEqual([[0, 1, 'other'], [2, 9, 'other'], [10, 11, 'other']]);
  });

  it('render tree: overlapping blocks merge into one', () => {
    const root = parseRendered('<p data-line="1-3">a</p><p data-line="3-4">b</p><h2 data-line="9-9">c</h2><p data-line="2-2">d</p>');
    // 1-3 and 3-4 share line 3, and 2-2 lies inside 1-3 (the tree order is not the source order): one merged block, no items.
    expect(renderedBlocks(root, '').map(flat)).toEqual([[0, 4, 'other'], [8, 9, 'heading']]);
    // A list whose block overlaps a fence is merged too, and takes `other`.
    const merged = parseRendered('<ul data-line="1-5"><li data-line="1-5">x</li></ul><div class="codehilite" data-line="4-6"></div>');
    expect(renderedBlocks(merged, '').map(flat)).toEqual([[0, 6, 'other']]);
  });

  it('render tree: a malformed or missing data-line is ignored, and an element with one is not searched for more', () => {
    const root = parseRendered([
      '<p data-line="x">a</p><p data-line="3-">b</p><p data-line="0-2">c</p><p data-line="5-4">d</p><p>e</p>',
      '<div data-line="7-9"><p data-line="8-8">inner</p></div><section><p data-line="12-12">deep</p></section>',
    ].join(''));
    expect(renderedBlocks(root, '').map((b) => [b.from, b.to, b.kind])).toEqual([[6, 9, 'other'], [11, 12, 'other']]);
  });
});

// A footnote definition is drawn at the end of the page with no mark of its own, so its block was the span of its drawn blocks.
// When its first line draws nothing (an empty `[^1]:`, a comment, a `<details>` line, a link definition), that span began at an
// indented line, and a part cut there reads as indented code. The block now starts at the definition's label line.
describe('a footnote definition\'s block starts at its label line (ticket x2-fu-footnote-item-block-start)', () => {
  const span = (md: string): unknown[] => blocksOf(md).map((b) => [b.from, b.to, b.kind]);
  const FN_HTML = '<section class="footnotes"><ol><li class="footnote-item">';
  const FN_END = '</li></ol></section>';

  // Each: the source, then the blocks. The definition's label line is the second block's `from` (checked against the source).
  const FIRST_LINE_EMPTY: ReadonlyArray<readonly [string, string, unknown[]]> = [
    ['an empty first line', 'See[^1].\n\n[^1]:\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['an empty first line and a blank', 'See[^1].\n\n[^1]:\n\n    para\n\nafter\n', [[0, 1, 'other'], [2, 5, 'other'], [6, 7, 'other']]],
    ['a tab-indented body', 'See[^1].\n\n[^1]:\n\tpara\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a comment first line', 'See[^1].\n\n[^1]: <!-- a -->\n\n    para\n\nafter\n', [[0, 1, 'other'], [2, 5, 'other'], [6, 7, 'other']]],
    ['a link definition first line', 'See[^1].\n\n[^1]: [a]: /u\n\n    para\n\nafter\n', [[0, 1, 'other'], [2, 5, 'other'], [6, 7, 'other']]],
    ['a details first line', 'See[^1].\n\n[^1]: <details>\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a closing details first line', 'See[^1].\n\n[^1]: </details>\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a summary first line', 'See[^1].\n\n[^1]: <summary>x</summary>\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a label of other characters', 'See[^a.b_c-1].\n\n[^a.b_c-1]:\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a label line indented one space', 'See[^1].\n\n [^1]:\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
    ['a label line indented three spaces', 'See[^1].\n\n   [^1]:\n    para\n\nafter\n', [[0, 1, 'other'], [2, 4, 'other'], [5, 6, 'other']]],
  ];
  for (const [name, md, want] of FIRST_LINE_EMPTY) {
    it(`render tree footnote: ${name} starts at the label line`, () => {
      expect(span(md)).toEqual(want);
    });
  }

  it('render tree footnote: a nested definition first: the paragraph the library draws out of the definition starts at its label line (wave 117)', () => {
    // Measured: the outer item holds only its back link, and `para` is drawn as a top-level paragraph whose mark starts on its
    // indented line (line 6, 1-based), while the lines after it are still read as the definition's. Until wave 117 this case pinned
    // that start ([5, 6]) as "nothing to move"; a part that started there read `para`, and a comment opened after it, as code
    // (ticket `x2-fu-footnote-nested-definition-leak`). The block now starts at the definition's label line.
    expect(span('See[^1].\n\n[^1]:\n    [^2]: x\n\n    para\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 6, 'other'], [7, 8, 'other']]);
  });

  it('render tree footnote: a block drawn out of a definition whose label line is inside the block before it joins that block (wave 117)', () => {
    // Measured: with `[^2]` named too, the nested definition draws `x` (line 4, 1-based), whose block starts at `[^1]:`'s label line
    // (its own line is indented four columns, no label), so the scan from `para` reaches that block's end with no label line: the
    // detached paragraph joins it, and no block starts on its indented line.
    expect(span('See[^1][^2].\n\n[^1]:\n    [^2]: x\n\n    para\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 6, 'other'], [7, 8, 'other']]);
    // Measured: with text on the outer label line, the library draws nothing for the outer definition (its item holds only its back
    // link, `a` included), so the scan from `para` finds the label line itself.
    expect(span('See[^1].\n\n[^1]: a\n    [^2]: x\n\n    para\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 6, 'other'], [7, 8, 'other']]);
  });

  it('render tree footnote: detached blocks of every kind start at the label line; indented code and a source with no footnote are untouched (wave 117)', () => {
    // A list, a quote and a heading drawn out of a definition, each on an indented line: the block after `See` starts at the label
    // line (its end is the library's own, a list's taking the blank line after it).
    for (const body of ['    - a', '    > q', '    ## h']) {
      const starts = blocksOf(`See[^1].\n\n[^1]:\n    [^2]: x\n\n${body}\n\nafter\n`).map((b) => b.from);
      expect(starts, JSON.stringify(body)).toEqual([0, 2, 7]);
    }
    // CRLF and a tab give the same lines.
    expect(span('See[^1].\r\n\r\n[^1]:\r\n    [^2]: x\r\n\r\n    para\r\n\r\nafter\r\n')).toEqual([[0, 1, 'other'], [2, 6, 'other'], [7, 8, 'other']]);
    expect(span('See[^1].\n\n[^1]:\n\t[^2]: x\n\n\tpara\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 6, 'other'], [7, 8, 'other']]);
    // Indented code at the top level starts on its indented line, as before: it is code in any part.
    expect(span('See[^1].\n\n[^1]: note\n\nx\n\n    code\n')).toEqual([[0, 1, 'other'], [2, 3, 'other'], [4, 5, 'other'], [6, 7, 'code']]);
    expect(span('para\n\n    code\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 3, 'code'], [4, 5, 'other']]);
  });

  it('render tree footnote: a detached list or quote moved to its label line carries no items, so no part starts between them (wave 117, review 5524 F3)', () => {
    // Measured: the library draws these three items (lines 6 to 8, 1-based) and quote paragraphs on their indented lines. Kept as
    // items, the cutter cut between them and a part began on a later item's indented line, which reads it and the comment after it
    // as code. Moved to the label line, the block is one: a part keeps it whole when it holds an opener, at the cost of size.
    expect(blocksOf('See[^1].\n\n[^1]:\n    [^2]: x\n\n    - aaa\n    - bbb\n    - ccc\n    <!-- SECRET -->\n\nafter\n').map(flat))
      .toEqual([[0, 1, 'other'], [2, 8, 'list'], [10, 11, 'other']]);
    expect(blocksOf('See[^1].\n\n[^1]:\n    [^2]: x\n\n    > aaa\n    >\n    > bbb\n    >\n    > ccc\n    <!-- SECRET -->\n\nafter\n').map(flat))
      .toEqual([[0, 1, 'other'], [2, 10, 'quote'], [12, 13, 'other']]);
    // CONTROL: a list that is not detached keeps its items.
    expect(blocksOf('para\n\n- aaa\n- bbb\n- ccc\n').map(flat)).toEqual([[0, 1, 'other'], [2, 5, 'list', [[2, 3, 'other'], [3, 4, 'other'], [4, 5, 'other']]]]);
  });

  it('render tree footnote: a detached block whose scan meets a line it may not cross joins the block before it, by the floor (wave 117, review 5524 F10)', () => {
    // Measured: the lazy line (line 5, 1-based) is not indented, so the scan from `para` (line 7) stops there with no label line. The
    // floor (the end of `See`'s block) says a block lies before it, so `para` joins that block; with no floor it kept its indented
    // line, where a part reads it, and the comment after it, as code.
    expect(span('See[^1].\n\n[^1]: a\n    [^2]: x\nlazy\n\n    para\n    <!-- SECRET -->\n\nafter\n')).toEqual([[0, 7, 'other'], [9, 10, 'other']]);
  });

  it('render tree footnote: a first line that draws a block is unchanged', () => {
    expect(span('See[^1].\n\n[^1]: note\n\n    para\n\nafter\n')).toEqual([[0, 1, 'other'], [2, 5, 'other'], [6, 7, 'other']]);
  });

  it('render tree footnote: reversed reference order, each block starts at its own label line', () => {
    // The page draws [^2]'s definition first (reference order); the source order is the other way.
    expect(span('See[^2] and [^1].\n\n[^1]:\n    one\n\n[^2]:\n    two\n\nafter\n')).toEqual([
      [0, 1, 'other'], [2, 4, 'other'], [5, 7, 'other'], [8, 9, 'other'],
    ]);
  });

  it('render tree footnote: adjacent definitions stay two blocks, the second starts at its label line', () => {
    expect(span('See[^1][^2].\n\n[^1]: a\n[^2]:\n    b\n')).toEqual([[0, 1, 'other'], [2, 3, 'other'], [3, 5, 'other']]);
  });

  it('render tree footnote: a definition-looking line in a fence or in indented code is left alone', () => {
    const md = '```\n[^1]:\n```\n\n    [^1]:\n\nSee[^1].\n\n[^1]:\n    para\n';
    expect(span(md)).toEqual([[0, 3, 'fence'], [4, 5, 'code'], [6, 7, 'other'], [8, 10, 'other']]);
  });

  it('render tree footnote: ambiguity keeps the first drawn line', () => {
    // (i) the label-like line lies under another block's mark: the scan stops at that block's end.
    const covered = parseRendered(`<pre data-line="1-2">c</pre>${FN_HTML}<p data-line="4-4">x</p>${FN_END}`);
    expect(renderedBlocks(covered, '    c\n[^1]:\n\n    x\n').map((b) => [b.from, b.to, b.kind])).toEqual([[0, 2, 'code'], [3, 4, 'other']]);
    // (ii) a plain unindented line between: not a label, not blank, not indented.
    const plain = parseRendered(`${FN_HTML}<p data-line="3-3">x</p>${FN_END}`);
    expect(renderedBlocks(plain, '[^1]:\nplain\n    x\n').map((b) => [b.from, b.to, b.kind])).toEqual([[2, 3, 'other']]);
    // (iii) no label at all.
    expect(renderedBlocks(plain, 'a\n\n    x\n').map((b) => [b.from, b.to, b.kind])).toEqual([[2, 3, 'other']]);
    // A label indented four columns is code, never the label.
    expect(renderedBlocks(plain, '    [^1]:\n\n    x\n').map((b) => [b.from, b.to, b.kind])).toEqual([[2, 3, 'other']]);
    // A label whose first line is the first drawn line: nothing to move.
    const own = parseRendered(`${FN_HTML}<p data-line="1-1">x</p>${FN_END}`);
    expect(renderedBlocks(own, '[^1]: x\n').map((b) => [b.from, b.to, b.kind])).toEqual([[0, 1, 'other']]);
    // Marks that name a line past the source's end: nothing to read, the span stays (a source whose own lines would otherwise lead
    // a scan to its label line).
    const past = parseRendered(`${FN_HTML}<p data-line="6-6">x</p>${FN_END}`);
    expect(renderedBlocks(past, '    a\n[^1]:\n').map((b) => [b.from, b.to, b.kind])).toEqual([[5, 6, 'other']]);
  });

  it('render tree footnote: a definition whose first line is its first drawn line keeps it, though an earlier definition draws nothing', () => {
    // [^1] draws nothing (a closed comment), so no mark lies between it and [^2]: the scan must not run from [^2]'s own label line.
    expect(span('See[^1][^2].\n\n[^1]: <!-- c -->\n[^2]: x\n')).toEqual([[0, 1, 'other'], [3, 4, 'other']]);
  });

  it('render tree footnote: a label-like line inside a comment the scan cannot see closed before it joins the block before it (wave 124)', () => {
    // The comment carries no mark, so the floor does not cover it; a label-like line inside it is not this definition's label
    // (review of wave 70, measured: the start landed on `[^2]: -->`, inside the comment [^1] opened). Until wave 124 the doubt kept
    // the first drawn line, `    para`, as the block's start ([4, 5] and [5, 6] here), and a part that started there read it, and a
    // comment after it, as code (review 5524 F4: 73 of 120 part sizes showed it). In doubt the block now joins the block before it.
    expect(span('See[^1].\n\n[^1]: <!--\n[^2]: -->\n    para\n\nafter\n')).toEqual([[0, 5, 'other'], [6, 7, 'other']]);
    expect(span('See[^1].\n\n[^1]: <!--\n[^2]: y\n    hidden -->\n    para\n\nafter\n')).toEqual([[0, 6, 'other'], [7, 8, 'other']]);
    // A comment closed before the label is no doubt: the start moves.
    expect(span('See[^1].\n\n<!-- c -->\n[^1]:\n    para\n\nafter\n')).toEqual([[0, 1, 'other'], [3, 5, 'other'], [6, 7, 'other']]);
  });

  it('render tree footnote: a quote holding a nested definition\'s detached block, and detached indented code, start no part on an indented line (wave 124)', () => {
    // Review 5524 F4, the second shape: the library draws `para` out of the nested definition inside the quote, its mark on
    // `>     para`, and kept as the quote's item a part started there and read it, and the comment after it, as code. The quote now
    // carries no items, so it is one unit.
    const quote = blocksOf('> See[^1]\n>\n> [^1]:\n>     [^2]: x\n>\n>     para\n>     <!-- SECRET -->\n').map(flat);
    expect(quote.every((b) => b.length === 3), `no quote item is left: ${JSON.stringify(quote)}`).toBe(true);
    // CONTROL: a quote with no footnote keeps its items.
    expect(blocksOf('> aaa\n>\n> bbb\n').map(flat)).toEqual([[0, 3, 'quote', [[0, 1, 'other'], [2, 3, 'other']]]]);
    // Review 5545 F5: indented code after a detached paragraph is code inside the definition's content, indented eight columns. Its
    // block started on its own line, and a part that started there read the indented comment after it as code. It now joins the
    // block before it, which starts at the label line.
    expect(span('See[^1].\n\n[^1]:\n    [^2]: x\n\n    PARAW para\n\n        CODEW line\n    <!-- SECRET -->\n')).toEqual([[0, 1, 'other'], [2, 8, 'other']]);
    // The cost, pinned: top-level indented code whose own content is indented four columns, in a source with footnotes, joins the
    // block before it too. Code indented four columns is untouched (the case above with `    code`).
    expect(span('See[^1].\n\n[^1]: note\n\nx\n\n        code\n')).toEqual([[0, 1, 'other'], [2, 3, 'other'], [4, 7, 'other']]);
  });

  it('render tree footnote: a definition inside a list item or a quote keeps its span', () => {
    expect(span('- See[^1].\n\n  [^1]: note\n')).toEqual([[0, 3, 'other']]);
    expect(span('> See[^1].\n>\n> [^1]: note\n')).toEqual([[0, 3, 'other']]);
    // A first line that draws nothing, inside the container: the container's mark covers the lines above the first drawn one, so
    // the scan never runs, and the definition's block merges into the container's.
    expect(span('- See[^1].\n\n  [^1]:\n      para\n\nafter\n')).toEqual([[0, 5, 'other'], [5, 6, 'other']]);
    expect(span('> See[^1].\n>\n> [^1]:\n>     para\n\nafter\n')).toEqual([[0, 4, 'other'], [5, 6, 'other']]);
  });

  it('render tree footnote: CRLF and lone CR line ends give the same lines', () => {
    const want = [[0, 1, 'other'], [2, 4, 'other']];
    expect(span('See[^1].\r\n\r\n[^1]:\r\n    para\r\n')).toEqual(want);
    expect(span('See[^1].\r\r[^1]:\r    para\r')).toEqual(want);
  });

  it('render tree footnote: an item with no marked descendant yields no block', () => {
    const root = parseRendered(`${FN_HTML}<p>x</p>${FN_END}`);
    expect(renderedBlocks(root, '[^1]:\n    x\n')).toEqual([]);
  });
});

describe('renderedHeadings (SC4.1)', () => {
  const list = (html: string, src: string): unknown => renderedHeadings(parseRendered(html), src);

  it('keeps a marked heading, with no id as null, and reads the level from the tag', () => {
    expect(list('<h2 id="x" data-line="1-1">X</h2><h3 data-line="3-3">Y</h3>', '## X\n\n### Y\n')).toEqual([
      { id: 'x', level: 2, line: 1, lineEnd: 1, label: 'X' },
      { id: null, level: 3, line: 3, lineEnd: 3, label: 'Y' },
    ]);
  });

  it('skips a heading with a missing or malformed mark', () => {
    expect(list('<h2 id="a" data-line="3-2">A</h2><h2 id="b">B</h2><h2 id="c" data-line="x">C</h2><h2 id="d" data-line="0-1">D</h2>', '## A\n## B\n## C\n## D\n')).toEqual([]);
  });

  it('walks every depth, in document order', () => {
    expect(list('<div><section><h2 id="a" data-line="1-1">A</h2></section></div><h1 id="b" data-line="3-3">B</h1>', '## A\n\n# B\n')).toEqual([
      { id: 'a', level: 2, line: 1, lineEnd: 1, label: 'A' },
      { id: 'b', level: 1, line: 3, lineEnd: 3, label: 'B' },
    ]);
  });

  it('drops a heading whose lines the shared check refuses', () => {
    expect(list('<h2 id="a" data-line="1-1">A</h2>', '### A\n')).toEqual([]);
    expect(list('<h2 id="a" data-line="5-5">A</h2>', '## A\n')).toEqual([]);
  });
});
