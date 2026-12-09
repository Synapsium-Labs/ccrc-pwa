// The line check of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §4; plan SC1.2):
// `headingAtLines` answers whether a heading of the stated level stands at the stated source lines, and the label it
// reads there, with no Markdown parser of its own. The composer and the server run this one function, so the composer
// never offers a section the server refuses. Pure: no I/O.
import { describe, it, expect } from 'vitest';
import {
  DOC_COMMENT_LABEL_MAX, headingAtLines, sourceLines, type DocSectionLines,
} from '../../shared/docComments.js';

const at = (text: string, line: number, lineEnd: number, level: number) =>
  headingAtLines(text, { line, lineEnd, level } satisfies DocSectionLines);
const label = (text: string, line: number, lineEnd: number, level: number): string | null => {
  const r = at(text, line, lineEnd, level);
  return r.ok ? r.label : null;
};

describe('sourceLines splits by the parser line model', () => {
  it('LF, CRLF and a lone CR give the same lines', () => {
    expect(sourceLines('a\nb\nc')).toEqual(['a', 'b', 'c']);
    expect(sourceLines('a\r\nb\r\nc')).toEqual(['a', 'b', 'c']);
    expect(sourceLines('a\rb\rc')).toEqual(['a', 'b', 'c']);
    expect(sourceLines('a\r\n\rb\n')).toEqual(['a', '', 'b', '']);
  });
});

describe('ATX headings', () => {
  it('levels 1 to 6 pass at their line, with the label read from the source', () => {
    for (let level = 1; level <= 6; level++) {
      const text = `intro\n\n${'#'.repeat(level)} Title ${level}\n\nbody`;
      expect(label(text, 3, 3, level), `level ${level}`).toBe(`Title ${level}`);
    }
  });
  it('a tab or the end of the line may follow the markers, and up to three spaces may lead', () => {
    expect(label('##\tTabbed', 1, 1, 2)).toBe('Tabbed');
    expect(label('##', 1, 1, 2)).toBe('');
    expect(label('   ## Three spaces', 1, 1, 2)).toBe('Three spaces');
  });
  it('a closing # run is dropped; a # run with no space before it is text', () => {
    expect(label('## Title ##', 1, 1, 2)).toBe('Title');
    expect(label('## Title #####   ', 1, 1, 2)).toBe('Title');
    expect(label('## C# notes', 1, 1, 2)).toBe('C# notes');
    expect(label('## Title#', 1, 1, 2)).toBe('Title#');
    expect(label('## ##', 1, 1, 2)).toBe('');
  });
  it('refuses seven #, #x, four leading spaces, a quote and a list item', () => {
    expect(at('####### Seven', 1, 1, 6).ok).toBe(false);
    expect(at('#x', 1, 1, 1).ok).toBe(false);
    expect(at('    ## Indented code', 1, 1, 2).ok).toBe(false);
    expect(at('> ## In a quote', 1, 1, 2).ok).toBe(false);
    expect(at('- ## In a list item', 1, 1, 2).ok).toBe(false);
  });
  it('refuses a wrong level, an end before the start, a line past the end, and an ATX span over two lines', () => {
    expect(at('## Two', 1, 1, 3).ok).toBe(false);
    expect(at('## Two', 1, 1, 1).ok).toBe(false);
    expect(at('a\n## Two', 2, 1, 2).ok).toBe(false);
    expect(at('## Two', 2, 2, 2).ok).toBe(false);
    expect(at('## Two\nnext', 1, 2, 2).ok).toBe(false);
  });
  it('refuses lines and levels that are not whole numbers in range', () => {
    for (const s of [
      { line: 0, lineEnd: 0, level: 2 }, { line: -1, lineEnd: 1, level: 2 }, { line: 1.5, lineEnd: 1.5, level: 2 },
      { line: 1, lineEnd: 1, level: 0 }, { line: 1, lineEnd: 1, level: 7 }, { line: Number.NaN, lineEnd: 1, level: 2 },
    ]) expect(headingAtLines('## Two', s).ok, JSON.stringify(s)).toBe(false);
  });
});

describe('Setext headings', () => {
  it('= is level 1 and - is level 2, over one and over two lines', () => {
    expect(label('Title\n=====', 1, 2, 1)).toBe('Title');
    expect(label('Title\n---', 1, 2, 2)).toBe('Title');
    expect(label('A long\ntitle\n===', 1, 3, 1)).toBe('A long title');
    expect(label('A long\ntitle\n  -  \t', 1, 3, 2)).toBe('A long title');
  });
  it('refuses a blank line inside, the wrong level, an underline with text after it, and four leading spaces', () => {
    expect(at('A\n\ntitle\n===', 1, 4, 1).ok).toBe(false);
    expect(at('Title\n===', 1, 2, 2).ok).toBe(false);
    expect(at('Title\n---', 1, 2, 1).ok).toBe(false);
    expect(at('Title\n=== x', 1, 2, 1).ok).toBe(false);
    expect(at('Title\n    ===', 1, 2, 1).ok).toBe(false);
    expect(at('Title\n=-=', 1, 2, 1).ok).toBe(false);
  });
  it('refuses a level other than 1 or 2 even over a valid underline', () => {
    expect(at('Title\n===', 1, 2, 3).ok).toBe(false);
  });
});

describe('line endings', () => {
  it('CRLF and a lone CR give the same answers as LF', () => {
    for (const nl of ['\n', '\r\n', '\r']) {
      const text = ['intro', '', '## Two', '', 'Set', 'ext', '---'].join(nl);
      expect(label(text, 3, 3, 2), JSON.stringify(nl)).toBe('Two');
      expect(label(text, 5, 7, 2), JSON.stringify(nl)).toBe('Set ext');
      expect(at(text, 4, 4, 2).ok, JSON.stringify(nl)).toBe(false);
    }
  });
});

describe('the label', () => {
  it('loses an escape, a C1 control and U+202E, through stripLine', () => {
    expect(label('## a\u001b[31mb\u0085c‮d', 1, 1, 2)).toBe('a [31mb c d');
  });
  it('a line or paragraph separator is no line ending: the heading holds, and the label loses it', () => {
    expect(label('## a b c', 1, 1, 2)).toBe('a b c');
  });
  it('is cut to DOC_COMMENT_LABEL_MAX characters', () => {
    expect(DOC_COMMENT_LABEL_MAX).toBe(200);
    const long = 'x'.repeat(250);
    expect(label(`# ${long}`, 1, 1, 1)).toBe('x'.repeat(200));
    expect([...(label(`# ${'é'.repeat(250)}`, 1, 1, 1) ?? '')]).toHaveLength(200);
  });
});

describe('the stated residual (spec §4): no parser, so a fence is not seen', () => {
  it('a heading-shaped line inside a code fence is accepted when a client names its lines', () => {
    const text = '```\n## Not a heading\n```';
    expect(label(text, 2, 2, 2)).toBe('Not a heading');
  });
});

// D-9219's Setext residual (review 4506 F1, the coordinator's ruling: the words made true, no tighter check): the Setext arm
// checks only that the body lines are non-blank, that the first of them is led by at most three spaces and no tab and starts
// with no quote or list marker (the later groups of this file pin those refusals), and that a valid underline follows them,
// never whether the renderer makes those lines a heading, and a range may start inside a paragraph. Each shape below is accepted with the label it returns,
// so a later tightening shows here as a changed test. The harm is D-9219's: a wrong label on a forging client's own comment,
// through `stripLine`, bounded; the route and the owner do not move.
describe("D-9219's Setext residual: non-blank lines over a valid underline pass, whatever the renderer makes of them", () => {
  it('an ATX line, an underline and a table row, each over an underline', () => {
    expect(label('# Title\n---', 1, 2, 2)).toBe('# Title');
    expect(label('a\n===\n---', 1, 3, 2)).toBe('a ===');
    expect(label('| a |\n---', 1, 2, 2)).toBe('| a |');
  });
  it('a range that starts inside a paragraph passes, its label only the lines named', () => {
    expect(label('a\nb\n===', 2, 3, 1)).toBe('b');
  });
});

// SC1's last review (run 4519, F4, the coordinator's ruling): a Setext body whose FIRST line starts with a quote marker
// or a list marker is refused, as an ATX line that starts with one already is. The reader renders `- Title\n  ---` as a
// heading inside the list item, so without this the composer would offer it with the label `- Title`; now neither the
// composer nor the server takes it. Up to three spaces may stand before the marker, as before an ATX `#`.
describe('a Setext body whose first line starts with a quote or a list marker is refused', () => {
  it.each([
    ['a list item over a rule', '- item\n---', 2],
    ['a quote over a rule', '> quote\n---', 2],
    ['a heading inside a list item (the renderer makes one)', '- Title\n  ---', 2],
    ['an ordered heading inside a list item', '1. Title\n   ===', 1],
    ['a star item', '* item\n---', 2],
    ['a plus item', '+ item\n===', 1],
    ['a paren-ordered item', '12) item\n---', 2],
    ['an empty list item', '-\n===', 1],
    ['a quote with no space', '>quote\n---', 2],
    ['a marker after three spaces', '   - item\n---', 2],
  ])('%s', (_name, text, level) => {
    expect(at(text, 1, 2, level).ok).toBe(false);
  });
  it('only the first body line is asked: a marker on a later body line keeps the residual', () => {
    expect(label('Title\n- more\n===', 1, 3, 1)).toBe('Title - more');
  });
  it('a dash, a plus or a number not followed by a space is no marker', () => {
    expect(label('-dash\n---', 1, 2, 2)).toBe('-dash');
    expect(label('+1 vote\n===', 1, 2, 1)).toBe('+1 vote');
    expect(label('1.5 points\n===', 1, 2, 1)).toBe('1.5 points');
  });
  it('a marker at four spaces is no marker, but the body is indented four: refused by the indent rule below', () => {
    expect(at('    - item\n---', 1, 2, 2).ok).toBe(false);
  });
});

// Review 4546 F1 (the coordinator's ruling: bound it). The Setext arm refuses a body whose FIRST line has four or more
// leading spaces or a tab among its leading whitespace, as the ATX arm already refuses its line, so both arms keep one indent
// rule and the four-space row of spec §4 is true for both. The reader renders `Inside` over `---` on a list item's
// continuation lines at four and at five spaces as a heading inside the item; the composer does not offer it now, and the
// server refuses it. A later body line's indent is not asked, as a paragraph's continuation line may be indented.
describe('a Setext body whose first line is indented four or more, or by a tab, is refused', () => {
  it.each([
    ['a list continuation at four spaces (the renderer makes a heading)', '- item\n\n    Inside\n   ---\n', 3, 4, 2],
    ['a list continuation at five spaces, level 1', '- item\n\n     Inside\n   ===\n', 3, 4, 1],
    ['indented code over an underline', '    code\n===', 1, 2, 1],
    ['a leading tab', '\tTitle\n===', 1, 2, 1],
    ['a tab after two spaces', '  \tTitle\n---', 1, 2, 2],
  ])('%s', (_name, text, line, lineEnd, level) => {
    expect(at(text, line, lineEnd, level).ok).toBe(false);
  });
  it('up to three spaces may lead the first body line, in a list item or not', () => {
    expect(label('   Title\n===', 1, 2, 1)).toBe('Title');
    expect(label('- item\n\n  Inside\n  ---\n', 3, 4, 2)).toBe('Inside');
  });
  it('a later body line may be indented: only the first is asked', () => {
    expect(label('Title\n    more\n===', 1, 3, 1)).toBe('Title more');
  });
});

// A heading on an indented continuation line of a list item (review 4506 F2, the coordinator's ruling): at up to three
// spaces it is an ordinary heading line, so it is accepted; the reader gives it its own line inside the item
// (pwa/test/doc-comment-heading-lines.test.ts). Four or more spaces are refused, even where the renderer makes a heading
// inside a list item (SC1's last review, F5: the reader renders `## Inside` at four and five spaces as a heading in the
// item); the composer does not offer it. The Setext shape keeps the same rule (review 4546 F1, the group above). What is
// neither offered nor accepted is a heading whose own source line starts with a quote or a list marker (the ATX group, and
// the Setext group above).
describe('a heading on an indented continuation line of a list item', () => {
  it('is accepted at two and at three spaces, with its own label', () => {
    expect(label('- item\n\n  ## Inside the item\n', 3, 3, 2)).toBe('Inside the item');
    expect(label('1. item\n\n   ## Inside\n', 3, 3, 2)).toBe('Inside');
  });
  it('is refused at four and at five spaces, though the renderer makes a heading there', () => {
    expect(at('- item\n\n    ## Inside\n', 3, 3, 2).ok).toBe(false);
    expect(at('- item\n\n     ## Inside\n', 3, 3, 2).ok).toBe(false);
  });
});
