// The ledger scanner (programme documents design 2026-12-03 section 5.4; plan Task 2.3): the grammar table row by row,
// the span test and its cases, the key section, the reference cap, and the step bound on every hostile input of the
// design's table. The scanner is L1 and imports nothing, so every option (the six section folders included) is handed in.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_PATH_MAX_BYTES } from '../../shared/docs.js';
import { ledgerScan, type LedgerRawRef, type LedgerScanOptions } from '../src/docs/ledgerScan.js';

/** The six section folders a span may start with: the caller's list, so the programmes folder is not in it. */
const FOLDERS: readonly string[] = [
  'docs/superpowers/specs', 'docs/superpowers/plans', 'docs/product-design', 'docs/conventions', 'docs/vision',
  'docs/promise',
];
const OPTS: LedgerScanOptions = { maxRefs: 5000, titleMax: 200, targetMax: DOCS_PATH_MAX_BYTES, folders: FOLDERS };
const scan = (text: string, o: Partial<LedgerScanOptions> = {}) => ledgerScan(text.split('\n'), { ...OPTS, ...o });
const refsOf = (text: string, o: Partial<LedgerScanOptions> = {}): LedgerRawRef[] => scan(text, o).refs;

const A = 'docs/superpowers/specs/a.md';
const B = 'docs/superpowers/specs/b.md';
/** A span reference as the scanner returns it: the path written relative to the ledger's folder. */
const span = (p: string, key = false): LedgerRawRef => ({ form: 'span', target: `../../../${p}`, key });
const link = (target: string, text: string, key = false): LedgerRawRef => ({ form: 'link', target, text, key });
const tick = (s: string): string => '`' + s + '`';

describe('the span test: one pinned case each (design 5.4)', () => {
  const cases: ReadonlyArray<readonly [string, string, LedgerRawRef[]]> = [
    ['a whole path', tick(A), [span(A)]],
    ['a path with a line number', tick(`${A}:12`), []],
    ['a path with a fragment', tick(`${A}#a`), []],
    ['a glob', tick('docs/superpowers/specs/*.md'), []],
    ['a brace glob', tick('docs/superpowers/specs/{a,b}.md'), []],
    ['two paths joined by a comma', tick(`${A},${B}`), []],
    ['a command', tick(`cat ${A}`), []],
    ['a question mark', tick(`${A}?x=1`), []],
    ['a bracket', tick('docs/superpowers/specs/[a].md'), []],
    ['a `%20` in a name stays literal', tick('docs/superpowers/specs/a%20b.md'), [span('docs/superpowers/specs/a%2520b.md')]],
    ['a space inside a segment', tick('docs/superpowers/specs/a b.md'), []],
    ['a space at the start', '` ' + A + '`', []],
    ['a space at the end', '`' + A + ' `', []],
    ['a `..` segment', tick('docs/superpowers/specs/../plans/a.md'), []],
    ['a `.` segment', tick('docs/superpowers/specs/./a.md'), []],
    ['an empty segment', tick('docs/superpowers/specs//a.md'), []],
    ['a trailing slash', tick('docs/superpowers/specs/'), []],
    ['a folder alone', tick('docs/superpowers/specs'), []],
    ['an upper-case extension is returned (the extension is a later predicate)', tick('docs/superpowers/specs/x.MD'), [span('docs/superpowers/specs/x.MD')]],
    ['an html page is returned', tick('docs/superpowers/specs/y.htm'), [span('docs/superpowers/specs/y.htm')]],
    ['a path outside the six sections', tick('src/docs/a.md'), []],
    ['a sibling folder of a section', tick('docs/superpowers/specs-old/a.md'), []],
    ['a path in the programmes folder is no span reference', tick('docs/superpowers/programs/x.md'), []],
    ['a leading dash in a name is returned (the path gate drops it later)', tick('docs/superpowers/specs/-a.md'), [span('docs/superpowers/specs/-a.md')]],
    ['a non-ASCII name is percent-encoded', tick('docs/vision/café.md'), [span('docs/vision/caf%C3%A9.md')]],
    ['a lone surrogate does not throw and is no reference', tick('docs/vision/a\ud800.md'), []],
    ['a span of two backticks is not counted', '``' + A + '``', []],
    ['a span of three backticks on a line is not counted', '```' + A + '```', []],
    ['an empty span', '``', []],
  ];
  it.each(cases)('%s', (_name, text, expected) => {
    expect(refsOf(text)).toEqual(expected);
  });

  it('each of the six folders passes, and only the caller\'s list decides', () => {
    for (const f of FOLDERS) expect(refsOf(tick(`${f}/a.md`))).toEqual([span(`${f}/a.md`)]);
    expect(refsOf(tick(A), { folders: ['docs/vision'] })).toEqual([]);
    expect(refsOf(tick('docs/vision/a.md'), { folders: ['docs/vision'] })).toEqual([span('docs/vision/a.md')]);
    expect(refsOf(tick('docs/superpowers/programs/x.md'), { folders: [...FOLDERS, 'docs/superpowers/programs'] }))
      .toEqual([span('docs/superpowers/programs/x.md')]);
    expect(refsOf(tick(A), { folders: [] })).toEqual([]);
    expect(refsOf(tick(A), { folders: ['', 'docs/superpowers/specs'] })).toEqual([span(A)]);
  });

  it('a folder that is a prefix of another does not hide the longer one', () => {
    const folders = ['docs', 'docs/deep'];
    expect(refsOf(tick('docs/deep/a.md'), { folders })).toEqual([span('docs/deep/a.md')]);
    expect(refsOf(tick('docs/a.md'), { folders })).toEqual([span('docs/a.md')]);
  });
});

describe('links: the target as written, the text cleaned', () => {
  it('returns a link with its target as written, and keeps x.MD and y.htm', () => {
    expect(refsOf('[one](../../../docs/superpowers/specs/x.MD) and [two](../specs/y.htm)')).toEqual([
      link('../../../docs/superpowers/specs/x.MD', 'one'), link('../specs/y.htm', 'two'),
    ]);
  });
  it('returns a link into the programmes folder as written (a later decision excludes it)', () => {
    expect(refsOf('[other](other.md) [n](../programs/other/n.md)')).toEqual([
      link('other.md', 'other'), link('../programs/other/n.md', 'n'),
    ]);
  });
  it('returns an external link and a fragment as written (a later decision excludes them)', () => {
    expect(refsOf('[x](https://example.com/a.md) [y](a.md#top)')).toEqual([
      link('https://example.com/a.md', 'x'), link('a.md#top', 'y'),
    ]);
  });
  it('a leading dash in a link target is returned', () => {
    expect(refsOf('[x](-a.md)')).toEqual([link('-a.md', 'x')]);
  });
  it('an empty target and an empty text are returned as they are', () => {
    expect(refsOf('[a]() [](b.md)')).toEqual([link('', 'a'), link('b.md', '')]);
  });
  it('a link with a space in its target is not counted', () => {
    expect(refsOf('[a](b c)')).toEqual([]);
    expect(refsOf('[a](b "title")')).toEqual([]);
  });
  it('a link that crosses a line, a reference-style link, an image and an autolink are not counted', () => {
    expect(refsOf('[a](b\nc)')).toEqual([]);
    expect(refsOf('[a\nb](c)')).toEqual([]);
    expect(refsOf('[a][b]\n\n[b]: c.md')).toEqual([]);
    expect(refsOf('![alt](pic.png)')).toEqual([]);
    expect(refsOf('<https://example.com/a.md>')).toEqual([]);
  });
  it('a bracket inside the link text: the last opener wins, and a closed pair inside means no link', () => {
    expect(refsOf('[a [b](t1)](t2)')).toEqual([link('t1', 'b')]);
    expect(refsOf('[see [x] here](t)')).toEqual([]);
  });
  it('a link inside a link\'s target is not read: of `[a](x[b](y)` only the outer one counts', () => {
    expect(refsOf('[a](x[b](y)')).toEqual([link('x[b](y', 'a')]);
  });
  it('a link after one that failed on a space still counts', () => {
    expect(refsOf('[a](x [b](y)')).toEqual([link('y', 'b')]);
  });
  it('an image start before a link does not stop the link', () => {
    expect(refsOf('![a](b.png) [c](d.md)')).toEqual([link('d.md', 'c')]);
  });
  it('link syntax inside a span is not a link', () => {
    expect(refsOf('`[a](b.md)`')).toEqual([]);
    expect(refsOf('`[a` b](c.md)')).toEqual([]);
  });
  it('a link whose `](` falls inside a span is not a link', () => {
    expect(refsOf('[a `b](c.md)` d')).toEqual([]);
  });
  it('a span lying wholly inside a link text belongs to that link and does not count on its own', () => {
    expect(refsOf('[' + tick(A) + '](../specs/a.md)')).toEqual([link('../specs/a.md', A)]);
  });
  it('the same path as a link and as a span: both are returned, in document order', () => {
    const target = `../../../${A}`;
    expect(refsOf(`[the spec](${target}) and ${tick(A)}`)).toEqual([link(target, 'the spec'), span(A)]);
    expect(refsOf(`${tick(A)} then [the spec](${target})`)).toEqual([span(A), link(target, 'the spec')]);
  });
  it('a link text is cleaned: marks, controls and spaces', () => {
    expect(refsOf('[  **Bold**   _em_ `code`\tand\u0001 ​more  ](t)')).toEqual([link('t', 'Bold em code and more')]);
  });
  it('a link text is cut to the title bound with an ellipsis, and the cut never splits a pair', () => {
    expect(refsOf('[abcdefghij](t)', { titleMax: 5 })).toEqual([link('t', 'abcd…')]);
    expect(refsOf('[abcde](t)', { titleMax: 5 })).toEqual([link('t', 'abcde')]);
    expect(refsOf('[abc defg](t)', { titleMax: 5 })).toEqual([link('t', 'abc…')]);
    expect(refsOf('[ab😀cd](t)', { titleMax: 4 })).toEqual([link('t', 'ab…')]);
    expect(refsOf('[abc](t)', { titleMax: 1 })).toEqual([link('t', '…')]);
    expect(refsOf('[abc](t)', { titleMax: 0 })).toEqual([link('t', '')]);
  });
});

describe('the one state across lines: fence, comment, indented code', () => {
  const inside = (open: string, close: string) => `${open}\n${tick(A)}\n[x](y.md)\n${close}\n${tick(B)}`;

  it('a span and a link inside a backtick fence do not count', () => {
    expect(refsOf(inside('```', '```'))).toEqual([span(B)]);
  });
  it('a span inside a tilde fence does not count, and a backtick line does not close it', () => {
    expect(refsOf(inside('~~~', '~~~'))).toEqual([span(B)]);
    expect(refsOf(`~~~\n\`\`\`\n${tick(A)}\n~~~\n${tick(B)}`)).toEqual([span(B)]);
  });
  it('a fence opener with an info string', () => {
    expect(refsOf(inside('```ts', '```'))).toEqual([span(B)]);
    expect(refsOf(inside('   ~~~~ some info `with` ticks', '~~~~'))).toEqual([span(B)]);
  });
  it('a backtick fence whose info string holds a backtick is no fence: the line is read as text', () => {
    expect(refsOf('```js ' + tick(A) + '\n' + tick(B))).toEqual([span(A), span(B)]);
  });
  it('a closer needs the same character and at least the opener\'s run, and only spaces after it', () => {
    expect(refsOf(`\`\`\`\`\n\`\`\`\n${tick(A)}\n\`\`\`\`\n${tick(B)}`)).toEqual([span(B)]);
    expect(refsOf(`\`\`\`\n\`\`\` x\n${tick(A)}\n\`\`\`  \n${tick(B)}`)).toEqual([span(B)]);
    expect(refsOf(`\`\`\`\n~~~\n${tick(A)}\n\`\`\`\n${tick(B)}`)).toEqual([span(B)]);
  });
  it('a closer indented four spaces does not close, and an opener indented four is no fence', () => {
    expect(refsOf(`\`\`\`\n    \`\`\`\n${tick(A)}\n\`\`\`\n${tick(B)}`)).toEqual([span(B)]);
    expect(refsOf(`text\n    \`\`\`\n${tick(A)}`)).toEqual([span(A)]);
  });
  it('a fence left open runs to the end', () => {
    expect(refsOf(`\`\`\`\n${tick(A)}`)).toEqual([]);
  });

  it('a span and a link inside a one-line comment do not count; the text after the closer does', () => {
    expect(refsOf(`<!-- ${tick(A)} [x](y.md) --> ${tick(B)}`)).toEqual([span(B)]);
  });
  it('a comment across lines hides every line up to its closer', () => {
    expect(refsOf(`<!--\n${tick(A)}\n[x](y.md)\n-->\n${tick(B)}`)).toEqual([span(B)]);
    expect(refsOf(`before ${tick(A)} <!-- start\n${tick(A)}\nend --> ${tick(B)}`)).toEqual([span(A), span(B)]);
  });
  it('a comment left open runs to the end', () => {
    expect(refsOf(`<!-- never closed\n${tick(A)}`)).toEqual([]);
  });
  it('a `<!--` mid-line opens a comment, and the text before it is read', () => {
    expect(refsOf(`${tick(A)} text <!-- ${tick(A)} --> ${tick(B)}`)).toEqual([span(A), span(B)]);
  });
  it('a lone backtick inside a comment opens no span past the comment\'s end (review 4834, L2-4)', () => {
    expect(refsOf(`<!-- \`x --> ${tick(A)}`)).toEqual([span(A)]);
  });
  it('a `<!--` inside a span means nothing', () => {
    expect(refsOf(`${tick('<!--')} ${tick(A)}\n${tick(B)}`)).toEqual([span(A), span(B)]);
  });
  it('a `<!--` inside a span that holds a path: the span is not a path, and no comment opens', () => {
    expect(refsOf(`\`x <!-- y\` ${tick(A)}`)).toEqual([span(A)]);
  });
  it('a fence line inside a comment means nothing, and a `<!--` inside a fence means nothing', () => {
    expect(refsOf(`<!--\n\`\`\`\n-->\n${tick(A)}`)).toEqual([span(A)]);
    expect(refsOf(`\`\`\`\n<!--\n\`\`\`\n${tick(A)}`)).toEqual([span(A)]);
  });
  it('a backtick inside a comment means nothing, so a closer between two backticks still ends it', () => {
    expect(refsOf(`<!-- \`a --> b\``)).toEqual([]);
    expect(refsOf(`<!-- \`a --> b\`\n${tick(A)}`)).toEqual([span(A)]);
  });
  it('the review\'s case: a backtick opened inside a comment, then a span after its closer, is one reference', () => {
    expect(refsOf(`<!-- \`x --> ${tick(A)}`)).toEqual([span(A)]);
  });
  it('a `-->` with no comment open means nothing', () => {
    expect(refsOf(`--> ${tick(A)}`)).toEqual([span(A)]);
  });
  it('`--->` closes at its last two dashes, and `<!---->` is a whole comment', () => {
    expect(refsOf(`<!-- x ---> ${tick(A)}`)).toEqual([span(A)]);
    expect(refsOf(`<!----> ${tick(A)}`)).toEqual([span(A)]);
  });
  it('a comment opened inside a link text or target is skipped as a comment', () => {
    expect(refsOf(`[a <!-- c --> b](t)`)).toEqual([link('t', 'a <!-- c --> b')]);
  });

  it('an indented line after a blank line is code: nothing in it or the lines that follow it counts', () => {
    expect(refsOf(`text\n\n    ${tick(A)}\n    [x](y.md)\n\n    more\n${tick(B)}`)).toEqual([span(B)]);
  });
  it('a tab starts indented code too', () => {
    expect(refsOf(`text\n\n\t${tick(A)}\n${tick(B)}`)).toEqual([span(B)]);
  });
  it('an indented line that follows text without a blank line is a continuation and is read', () => {
    expect(refsOf(`text\n    ${tick(A)}`)).toEqual([span(A)]);
  });
  it('an indented line right after a blank line at the start of the ledger is code', () => {
    expect(refsOf(`    ${tick(A)}\n${tick(B)}`)).toEqual([span(B)]);
  });
  it('an indented line after a list item and a blank line is a continuation, not code', () => {
    expect(refsOf(`- item\n\n    ${tick(A)}\n${tick(B)}`)).toEqual([span(A), span(B)]);
    expect(refsOf(`1. item\n   more\n\n    ${tick(A)}`)).toEqual([span(A)]);
  });
  it('an unindented paragraph ends the list, so an indented line after a blank line is code again', () => {
    expect(refsOf(`- item\n\npara\n\n    ${tick(A)}`)).toEqual([]);
  });
  it('indented code ends at the first unindented line', () => {
    expect(refsOf(`\n    ${tick(A)}\n${tick(B)}`)).toEqual([span(B)]);
  });

  it('a blockquote line and a table row are read as text', () => {
    expect(refsOf(`> ${tick(A)}\n| ${tick(B)} | [x](y.md) |`)).toEqual([span(A), span(B), link('y.md', 'x')]);
  });
  it('every line counts: the lines in and out of a ledger agree with the one-state walk', () => {
    const text = ['# T', '', tick(A), '```', tick(B), '```', '<!--', tick(B), '-->', '[x](y.md)'].join('\n');
    expect(refsOf(text)).toEqual([span(A), link('y.md', 'x')]);
  });
});

describe('the key section', () => {
  it('opens at the first top-level `## Key documents`, and its list items are key, in order', () => {
    const s = scan(`# Ledger\n\n## Key documents\n\n- ${tick(A)}\n- [the plan](../plans/p.md)\n\n## Other\n\n- ${tick(B)}`);
    expect(s.keyHeading).toBe(true);
    expect(s.refs).toEqual([span(A, true), link('../plans/p.md', 'the plan', true), span(B, false)]);
  });
  it('no key heading: keyHeading is false and nothing is key', () => {
    const s = scan(`## Documents\n- ${tick(A)}`);
    expect(s.keyHeading).toBe(false);
    expect(s.refs).toEqual([span(A, false)]);
  });
  it('a one-line comment with an id, then the heading and a span under it: both count, the span is key', () => {
    const s = scan(`<!-- id:a -->\n## Key documents\n- ${tick(A)}`);
    expect(s.keyHeading).toBe(true);
    expect(s.refs).toEqual([span(A, true)]);
  });
  it('the markers: `*`, `+`, `1.` and `1)` start a key item, and so does an item indented up to three spaces', () => {
    const items = [`* ${tick(A)}`, `+ ${tick(A)}`, `1. ${tick(A)}`, `12) ${tick(A)}`, `   - ${tick(A)}`];
    for (const item of items) expect(scan(`## Key documents\n${item}`).refs).toEqual([span(A, true)]);
  });
  it('a line that only looks like a marker is no item', () => {
    for (const item of [`-${tick(A)}`, `1.${tick(A)}`, `1234567890. ${tick(A)}`, `${tick(A)}`]) {
      expect(scan(`## Key documents\n${item}`).refs).toEqual([span(A, false)]);
    }
  });
  it('a plain line in the key section is ignored for keys: its reference counts, with key false', () => {
    const s = scan(`## Key documents\nSome words ${tick(A)}\n- ${tick(B)}`);
    expect(s.refs).toEqual([span(A, false), span(B, true)]);
  });
  it('an item\'s indented continuation lines are key, a blank line between them too, an unindented line is not', () => {
    const s = scan(`## Key documents\n- first\n  ${tick(A)}\n\n  ${tick(B)}\nback to words ${tick(A)}\n- [c](c.md)`);
    expect(s.refs).toEqual([span(A, true), span(B, true), span(A, false), link('c.md', 'c', true)]);
  });
  it('a nested item stays key', () => {
    const s = scan(`## Key documents\n- first\n    - ${tick(A)}\n  - ${tick(B)}`);
    expect(s.refs).toEqual([span(A, true), span(B, true)]);
  });
  it('a level-two heading ends it', () => {
    const s = scan(`## Key documents\n- ${tick(A)}\n## Later\n- ${tick(B)}`);
    expect(s.refs).toEqual([span(A, true), span(B, false)]);
  });
  it('a level-one heading ends it (W96-M9)', () => {
    const s = scan(`## Key documents\n- ${tick(A)}\n# Part two\n- ${tick(B)}`);
    expect(s.refs).toEqual([span(A, true), span(B, false)]);
  });
  it('a level-three heading does not end it, and a heading in the key section is not key', () => {
    const s = scan(`## Key documents\n- ${tick(A)}\n### Sub\n- ${tick(B)}\n### [h](h.md)`);
    expect(s.refs).toEqual([span(A, true), span(B, true), link('h.md', 'h', false)]);
  });
  it('a setext heading neither opens nor ends it', () => {
    const opens = scan(`Key documents\n-------------\n- ${tick(A)}`);
    expect(opens.keyHeading).toBe(false);
    expect(opens.refs).toEqual([span(A, false)]);
    const opens2 = scan(`Key documents\n=============\n- ${tick(A)}`);
    expect(opens2.keyHeading).toBe(false);
    const ends = scan(`## Key documents\n- ${tick(A)}\nOther words\n-----\n- ${tick(B)}\nOther\n=====\n- ${tick(A)}`);
    expect(ends.refs).toEqual([span(A, true), span(B, true), span(A, true)]);
  });
  it('only the first heading opens it; a second one ends the first and opens nothing', () => {
    const s = scan(`## Key documents\n- ${tick(A)}\n## Key documents\n- ${tick(B)}`);
    expect(s.keyHeading).toBe(true);
    expect(s.refs).toEqual([span(A, true), span(B, false)]);
  });
  it('a level-one `# Key documents` does not open it', () => {
    const s = scan(`# Key documents\n- ${tick(A)}`);
    expect(s.keyHeading).toBe(false);
    expect(s.refs).toEqual([span(A, false)]);
  });
  it('the text is compared after inline markup and closing marks are stripped, and trimmed', () => {
    for (const h of ['## Key documents', '##  Key documents  ', '## Key documents ##', '## **Key** documents', '## _Key documents_',
      '## `Key` documents', '   ## Key documents', '## [Key documents](x.md)', '##\tKey documents']) {
      expect(scan(`${h}\n- ${tick(A)}`).keyHeading, h).toBe(true);
    }
    for (const h of ['## Key document', '## Key documents later', '## The Key documents', '##Key documents', '### Key documents',
      '## key documents', '## Key documents #x']) {
      expect(scan(`${h}\n- ${tick(A)}`).keyHeading, h).toBe(false);
    }
  });
  it('a heading that is not at the top level does not open it', () => {
    for (const h of ['> ## Key documents', '- ## Key documents', '1. ## Key documents', '    ## Key documents']) {
      expect(scan(`${h}\n- ${tick(A)}`).keyHeading, h).toBe(false);
    }
    expect(scan('```\n## Key documents\n```\n' + `- ${tick(A)}`).keyHeading).toBe(false);
    expect(scan('<!--\n## Key documents\n-->\n' + `- ${tick(A)}`).keyHeading).toBe(false);
    expect(scan('text\n\n    ## Key documents\n').keyHeading).toBe(false);
  });
  it('an item that ends a comment on its own line keeps the key state', () => {
    const s = scan(`## Key documents\n- <!--\n  hidden ${tick(B)}\n  --> ${tick(A)}`);
    expect(s.refs).toEqual([span(A, true)]);
  });
  it('a reference in a heading line counts, with key false', () => {
    const s = scan(`## [Key](k.md)\n## Key documents\n## [h](h.md)`);
    expect(s.refs).toEqual([link('k.md', 'Key', false), link('h.md', 'h', false)]);
  });
});

describe('the reference cap', () => {
  const five = [A, B, 'docs/vision/c.md', 'docs/promise/d.md', 'docs/conventions/e.md'].map(tick).join('\n');
  it('stops at maxRefs references and says so', () => {
    const s = scan(five, { maxRefs: 3 });
    expect(s.refs).toHaveLength(3);
    expect(s.capped).toBe(true);
  });
  it('exactly maxRefs references is not capped', () => {
    const s = scan([A, B, 'docs/vision/c.md'].map(tick).join('\n'), { maxRefs: 3 });
    expect(s.refs).toHaveLength(3);
    expect(s.capped).toBe(false);
    expect(scan(five).capped).toBe(false);
  });
  it('counts links and the spans that pass the test, and not the ones that fail', () => {
    const s = scan(`${tick('nope')} ${tick(`${A}:1`)} [a](x) ${tick(A)} ${tick('glob/*')} [b](y)`, { maxRefs: 3 });
    expect(s.refs).toEqual([link('x', 'a'), span(A), link('y', 'b')]);
    expect(s.capped).toBe(false);
    expect(scan(`[a](x) ${tick(A)} ${tick(`${A}:1`)} [b](y) [c](z)`, { maxRefs: 3 }).capped).toBe(true);
  });
  it('duplicates are not collapsed here', () => {
    const s = scan(`${tick(A)}\n${tick(A)}\n${tick(A)}`, { maxRefs: 2 });
    expect(s.refs).toEqual([span(A), span(A)]);
    expect(s.capped).toBe(true);
  });
  it('a cap of zero is capped by the first reference', () => {
    const s = scan(tick(A), { maxRefs: 0 });
    expect(s.refs).toEqual([]);
    expect(s.capped).toBe(true);
  });
  it('a scan that stops at the cap reads less than the whole', () => {
    const lines = Array.from({ length: 2000 }, () => tick(A));
    const whole = ledgerScan(lines, { ...OPTS, maxRefs: 5000 });
    const cut = ledgerScan(lines, { ...OPTS, maxRefs: 10 });
    expect(cut.steps).toBeLessThan(whole.steps / 10);
  });
});

describe('the link target cap: the path gate\'s own figure, applied early', () => {
  const T = { targetMax: 8 };
  it('a target of exactly targetMax characters is a reference, and one character more is not', () => {
    expect(refsOf('[a](12345678)', T)).toEqual([link('12345678', 'a')]);
    expect(refsOf('[a](123456789)', T)).toEqual([]);
    expect(refsOf('[a](' + 'x'.repeat(DOCS_PATH_MAX_BYTES) + ')')).toHaveLength(1);
    expect(refsOf('[a](' + 'x'.repeat(DOCS_PATH_MAX_BYTES + 1) + ')')).toEqual([]);
  });
  it('an overlong link is skipped and its neighbours still count, in order', () => {
    expect(refsOf('[a](ok) [b](123456789) [c](fine)', T)).toEqual([link('ok', 'a'), link('fine', 'c')]);
  });
  it('overlong links do not use up maxRefs', () => {
    const over = '[x](123456789) ';
    const s = scan(`${over}${over}${over}[a](one) [b](two)`, { ...T, maxRefs: 2 });
    expect(s.refs).toEqual([link('one', 'a'), link('two', 'b')]);
    expect(s.capped).toBe(false);
    // The cap still stops a third good link.
    expect(scan(`${over}[a](one) [b](two) [c](three)`, { ...T, maxRefs: 2 }).capped).toBe(true);
  });
  it('many overlong links across lines cannot push a real link past the reference cap', () => {
    const lines = [...Array.from({ length: 5001 }, () => '[x](123456789)'), '[a](ok)'];
    const s = ledgerScan(lines, { ...OPTS, ...T });
    expect(s.refs).toEqual([link('ok', 'a')]);
    expect(s.capped).toBe(false);
  });
  it('a span is not a link target: targetMax does not touch it', () => {
    expect(refsOf(tick(A), T)).toEqual([span(A)]);
    expect(refsOf(`${tick(A)} [a](123456789)`, T)).toEqual([span(A)]);
  });
  it('a line of overlong links reads no more steps than the same line without the cap', () => {
    const lines = ['[a](123456789) '.repeat(4096)];
    const all = { ...OPTS, maxRefs: Number.MAX_SAFE_INTEGER };
    const capped = ledgerScan(lines, { ...all, ...T }).steps;
    const free = ledgerScan(lines, { ...all, targetMax: Number.MAX_SAFE_INTEGER }).steps;
    expect(capped).toBeLessThan(free);
  });
});

// ---- The step bound (A6) ---------------------------------------------------------------------------------------
const MIB = 1024 * 1024;
const repeat = (unit: string, size: number): string => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
const SPAN_LINK = `- [a](b.md) ${tick(A)}`;
/** Nested list items, one more space of indent each level, each with a link and a span, until `size` characters. */
function nested(size: number): string[] {
  const lines: string[] = [];
  let total = 0;
  for (let level = 0; total < size; level++) {
    const line = ' '.repeat(level) + SPAN_LINK;
    lines.push(line);
    total += line.length;
  }
  return lines;
}
const oneLine = (text: string): string[] => [text];

/** The hostile inputs of the design's bound table (and a few of the scanner's own worst cases), each built at `size`. */
const INPUTS: ReadonlyArray<readonly [string, (size: number) => string[]]> = [
  ['`*a_` repeated', (n) => oneLine(repeat('*a_', n))],
  ['`[a](` repeated', (n) => oneLine(repeat('[a](', n))],
  ['nested list items, each with a link and a span', nested],
  ['one line of `[`', (n) => oneLine('['.repeat(n))],
  ['one line of ``a ``', (n) => oneLine(repeat('`a', n))],
  ['every pass at once: a heading whose one long link text holds spans and emphasis',
    (n) => oneLine('## [' + repeat('*a_ `b` **c** ', n - 8) + '](t)')],
  // The scanner's own worst cases.
  ['a heading of `Key` marks', (n) => oneLine('## ' + repeat('*_', n))],
  ['a heading of `](` pairs', (n) => oneLine('## ' + repeat('](', n))],
  ['whole-path spans', (n) => oneLine(repeat(tick('docs/superpowers/specs/a%20b.md') + ' ', n))],
  ['short links', (n) => oneLine(repeat('[a b](docs/x.md) ', n))],
  ['links with long targets', (n) => oneLine('[a](' + 'x'.repeat(n - 6) + ') ')],
  ['a long link text', (n) => oneLine('[' + 'a '.repeat(n / 2 - 4) + '](t)')],
  ['links failing on a space', (n) => oneLine(repeat('[a](x[b](y ', n))],
  ['links whose text is all marks', (n) => oneLine('[' + '*'.repeat(n - 8) + '](t)')],
  ['unclosed single backticks and double runs', (n) => oneLine(repeat('`a``b ', n))],
  ['comments mid-line', (n) => oneLine(repeat('<!-- a --> `x` <!- ', n))],
  ['an unclosed comment over many short lines', (n) => ['<!--', ...Array.from({ length: n / 4 }, () => 'ab-')]],
  ['many short lines', (n) => Array.from({ length: n / 3 }, () => 'ab')],
  ['many blank lines', (n) => Array.from({ length: n / 2 }, () => '')],
  ['fences around spans', (n) => Array.from({ length: n / 20 }, (_, i) => (i % 3 === 0 ? '```' : i % 3 === 1 ? '`docs/vision/a.md`' : '```'))],
  ['indented code and list continuations', (n) => Array.from({ length: n / 12 }, (_, i) => (i % 4 === 0 ? '' : '    `a` [b](c)'))],
  ['`#` runs and list markers', (n) => [...Array.from({ length: n / 20 }, () => '## Key documents'), '#'.repeat(n / 2), '1234567890'.repeat(n / 20)]],
  ['one long line of `<`', (n) => oneLine('<'.repeat(n))],
  ['one long line of spaces and a link', (n) => oneLine(' '.repeat(n - 8) + '[a](b)')],
];

const charsOf = (lines: readonly string[]): number => lines.reduce((sum, l) => sum + l.length, 0);
const BIG: Partial<LedgerScanOptions> = { maxRefs: Number.MAX_SAFE_INTEGER };

describe('the step bound: at most 9 steps per character plus 2 per line, and linear', () => {
  it.each(INPUTS)('%s, at 2 MiB', (_name, build) => {
    const lines = build(2 * MIB);
    const { steps } = ledgerScan(lines, { ...OPTS, ...BIG });
    expect(steps).toBeLessThanOrEqual(9 * charsOf(lines) + 2 * lines.length);
  });

  it.each(INPUTS)('%s: steps at 2 MiB are at most 2.1 times steps at 1 MiB', (_name, build) => {
    const small = ledgerScan(build(MIB), { ...OPTS, ...BIG }).steps;
    const large = ledgerScan(build(2 * MIB), { ...OPTS, ...BIG }).steps;
    expect(large).toBeLessThanOrEqual(2.1 * small);
  });

  const programs = fileURLToPath(new URL('../../docs/superpowers/programs/', import.meta.url));
  const ledgers = existsSync(programs)
    ? readdirSync(programs).filter((f) => f.endsWith('.md') && statSync(path.join(programs, f)).isFile())
    : [];
  const largest = ledgers.sort((a, b) => statSync(path.join(programs, b)).size - statSync(path.join(programs, a)).size)[0];
  it.skipIf(largest === undefined)('the largest real ledger stays under the bound', () => {
    const lines = readFileSync(path.join(programs, largest!), 'utf8').split(/\r\n|\r|\n/);
    const { steps, refs } = ledgerScan(lines, { ...OPTS, ...BIG });
    expect(steps).toBeLessThanOrEqual(9 * charsOf(lines) + 2 * lines.length);
    expect(refs.length).toBeGreaterThan(0);
  });

  it('a realistic ledger of the largest real one\'s size stays under the bound', () => {
    const block = ['## Key documents', '', `- [Design](../specs/a.md) and ${tick(A)}`, '', '## Waves', '',
      '| Wave | Notes | PR |', '| --- | --- | --- |', `| 1 | [note](x/n.md) ${tick('docs/vision/v.md')} <!-- c --> | #12 |`,
      '', '```', '[x](y.md)', '```', '', '    code `a`', '', 'Words with *emphasis*, _more_ and `spans`.', ''];
    const lines = Array.from({ length: Math.ceil(833_000 / 300) }, () => block).flat();
    const { steps } = ledgerScan(lines, { ...OPTS, ...BIG });
    expect(steps).toBeLessThanOrEqual(9 * charsOf(lines) + 2 * lines.length);
  });

  // The design's bound (9 per character) is loose against what this scanner reads: measured at build 2, no input above
  // passes 4.011 steps per character at 2 MiB. One extra walk of every link's target (W96-M8) stays under 9, so the
  // link-heavy inputs are pinned at their own measured figure plus a quarter step, and every other input at 4.1: a pass
  // that re-reads a target turns one of these red before the design's bound would. Raise a figure only with a new
  // measurement and a reason in the commit.
  const MEASURED_PER_CHAR: Readonly<Record<string, number>> = {
    '`[a](` repeated': 3.25,
    'nested list items, each with a link and a span': 4.011,
    'whole-path spans': 3.5,
    'short links': 3.118,
    'links with long targets': 3.0,
    'a long link text': 3.0,
    'links failing on a space': 3.182,
    'links whose text is all marks': 4.0,
  };
  const ceilingOf = (name: string): number => (MEASURED_PER_CHAR[name] ?? 3.85) + 0.25;
  it.each(INPUTS)('%s, at 2 MiB: at most its measured steps per character (plus a quarter) plus 2 per line', (name, build) => {
    const lines = build(2 * MIB);
    const { steps } = ledgerScan(lines, { ...OPTS, ...BIG });
    expect(steps).toBeLessThanOrEqual(ceilingOf(name) * charsOf(lines) + 2 * lines.length);
  });

  it('counts steps: a scan reads each character at least once', () => {
    const lines = ['## Key documents', `- ${tick(A)} and [b](c.md)`, 'plain words'];
    expect(ledgerScan(lines, OPTS).steps).toBeGreaterThanOrEqual(charsOf(lines));
    expect(ledgerScan([], OPTS)).toEqual({ refs: [], keyHeading: false, capped: false, steps: 0 });
  });
});
