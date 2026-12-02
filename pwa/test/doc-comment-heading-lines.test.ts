// SC1.1 characterization of the comments-on-a-section plan (docs/superpowers/plans/2026-11-30-docs-section-comments.md,
// Task SC1.1 step 1): how the reader library numbers a heading, pinned as it is today and green on main. A comment on a
// section will name the heading's source line, so this is what the numbering really is: each heading element's tag, its `id`
// and its `data-line="a-b"` mark (1-based, inclusive), read from the library's html the way the render job reads it
// (`render` with highlight off, then `parseRendered`). A `// differs from the source line` comment marks a value that is not
// the line the heading starts on in the input; none of the cases below needed one when measured. A `MEASURED` comment marks
// where the library differs from the spec's reading of it (a heading in a quote carries its own line).
import { render } from '@synapsium-labs/pinax-lib/render';
import { describe, expect, it } from 'vitest';
import type { Element, ElementContent, Root, RootContent } from 'hast';
import { parseRendered, renderedHeadings, type RenderedHeading } from '../src/lib/renderTree';

interface Found { readonly tag: string; readonly id: string | null; readonly line: string | null; readonly container: string | null }
type Node = Root | RootContent | ElementContent;

/** Every h1..h6 of `md`'s rendering, in order, with the mark of the element that holds it (null at the top level). */
function headings(md: string): Found[] {
  const r = render(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture: ${r.outcome}`);
  const out: Found[] = [];
  const walk = (n: Node, parent: Element | null): void => {
    if (n.type === 'element') {
      if (/^h[1-6]$/.test(n.tagName)) {
        const id = n.properties?.id;
        const line = n.properties?.dataLine;
        const c = parent === null ? null : `${parent.tagName}[${String(parent.properties?.dataLine ?? '')}]`;
        out.push({ tag: n.tagName, id: typeof id === 'string' ? id : null, line: typeof line === 'string' ? line : null, container: c });
      }
      for (const c of n.children) walk(c, n);
    } else if ('children' in n) {
      for (const c of n.children) walk(c, parent);
    }
  };
  walk(parseRendered(r.html), null);
  return out;
}

const top = (tag: string, id: string, line: string): Found => ({ tag, id, line, container: null });
// MEASURED: the heading carries its OWN line (3-3), not its container's start; the spec read it as the container's line.
// The shared line check refuses the `> ## …` source line either way (`shared/docHeadingLines.ts#headingAtLines`).
const MEASURED_QUOTE: Found[] = [{ tag: 'h2', id: 'in-quote', line: '3-3', container: 'blockquote[1-3]' }];
// MEASURED: the third item and its heading both carry line 3; the list (`ul`) around them starts at 1.
const MEASURED_LIST: Found[] = [{ tag: 'h2', id: 'in-item', line: '3-3', container: 'li[3-3]' }];

describe('SC1.1: the library numbers a heading by the line it starts on', () => {
  it('ATX headings: levels 1, 2 (with a closing # run) and 3 carry their own line', () => {
    expect(headings('# One\n\n## Two ##\n\n### Three\n')).toEqual([
      top('h1', 'one', '1-1'), top('h2', 'two', '3-3'), top('h3', 'three', '5-5'),
    ]);
  });

  it('Setext headings: a two-line one spans its lines and the underline, a one-line one too', () => {
    // The mark runs to the underline's line; the start is the title's first line (1 and 5).
    expect(headings('Title\nmore\n===\n\nOne\n---\n')).toEqual([
      top('h1', 'titlemore', '1-3'), top('h2', 'one', '5-6'),
    ]);
  });

  it('YAML front matter: the heading is numbered in the file\'s own lines, the front matter counted', () => {
    expect(headings('---\ntitle: x\n---\n\n# A\n')).toEqual([top('h1', 'a', '5-5')]);
  });

  it('CRLF line endings number the same lines as LF', () => {
    expect(headings('---\r\ntitle: x\r\n---\r\n\r\n# A\r\n\r\n## B\r\n')).toEqual([top('h1', 'a', '5-5'), top('h2', 'b', '7-7')]);
  });

  it('lone CR line endings number the same lines as LF', () => {
    expect(headings('---\rtitle: x\r---\r\r# A\r\r## B\r')).toEqual([top('h1', 'a', '5-5'), top('h2', 'b', '7-7')]);
  });

  it('a heading in a block quote carries its own line, and so does the quote around it', () => {
    expect(headings('> ## In quote\n')).toEqual([{ tag: 'h2', id: 'in-quote', line: '1-1', container: 'blockquote[1-1]' }]);
  });

  it('a heading in a list item carries its own line, and so does the item around it', () => {
    expect(headings('- ## In item\n')).toEqual([{ tag: 'h2', id: 'in-item', line: '1-1', container: 'li[1-1]' }]);
  });

  it('a heading lower in a quote or a list: the heading\'s mark against its container\'s, measured where the two differ', () => {
    // The one-line cases above cannot tell the heading's own line from its container's: here the heading stands on line 3.
    expect(headings('> intro\n>\n> ## In quote\n')).toEqual(MEASURED_QUOTE);
    expect(headings('- first\n- second\n- ## In item\n')).toEqual(MEASURED_LIST);
  });

  it('a heading on an indented continuation line of a list item carries its own line inside the item', () => {
    // Review 4506 F2: the shared line check accepts this heading at two or three spaces, so the reader must give it its own
    // line for the composer to offer it; measured, it does.
    expect(headings('- item\n\n  ## Inside the item\n')).toEqual([{ tag: 'h2', id: 'inside-the-item', line: '3-3', container: 'li[1-3]' }]);
    expect(headings('1. item\n\n   ## Inside\n')).toEqual([{ tag: 'h2', id: 'inside', line: '3-3', container: 'li[1-3]' }]);
  });

  it('a repeated title: the second id takes the slugger\'s -1 suffix, each keeps its own line', () => {
    expect(headings('## Same\n\n## Same\n')).toEqual([top('h2', 'same', '1-1'), top('h2', 'same-1', '3-3')]);
  });
});

/** `renderedHeadings` over the library's own html for `md`, as the headings job reads it. */
function listed(md: string): RenderedHeading[] {
  const r = render(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture: ${r.outcome}`);
  return renderedHeadings(parseRendered(r.html), md);
}
const entry = (id: string, level: number, line: number, lineEnd: number, label: string): RenderedHeading => ({ id, level, line, lineEnd, label });

describe('SC4.1: renderedHeadings lists the headings the shared line check accepts', () => {
  it('ATX headings: levels 1 to 3 with their lines and labels', () => {
    expect(listed('# One\n\n## Two ##\n\n### Three\n')).toEqual([entry('one', 1, 1, 1, 'One'), entry('two', 2, 3, 3, 'Two'), entry('three', 3, 5, 5, 'Three')]);
  });

  it('Setext headings: the lines run to the underline, the label joins the title lines', () => {
    expect(listed('Title\nmore\n===\n\nOne\n---\n')).toEqual([entry('titlemore', 1, 1, 3, 'Title more'), entry('one', 2, 5, 6, 'One')]);
  });

  it('front matter is counted in the lines', () => {
    expect(listed('---\ntitle: x\n---\n\n# A\n')).toEqual([entry('a', 1, 5, 5, 'A')]);
  });

  it('CRLF and lone CR number the same lines', () => {
    expect(listed('---\r\ntitle: x\r\n---\r\n\r\n# A\r\n\r\n## B\r\n')).toEqual([entry('a', 1, 5, 5, 'A'), entry('b', 2, 7, 7, 'B')]);
    expect(listed('---\rtitle: x\r---\r\r# A\r\r## B\r')).toEqual([entry('a', 1, 5, 5, 'A'), entry('b', 2, 7, 7, 'B')]);
  });

  it('a repeated title: two entries with the slugger\'s ids', () => {
    expect(listed('## Same\n\n## Same\n')).toEqual([entry('same', 2, 1, 1, 'Same'), entry('same-1', 2, 3, 3, 'Same')]);
  });

  it('a heading in a quote or a list item is left out, a top-level one beside it is kept', () => {
    expect(listed('> ## In quote\n')).toEqual([]);
    expect(listed('- ## In item\n')).toEqual([]);
    expect(listed('> intro\n>\n> ## In quote\n')).toEqual([]);
    expect(listed('- first\n- second\n- ## In item\n')).toEqual([]);
    expect(listed('# Top\n\n> ## In quote\n')).toEqual([entry('top', 1, 1, 1, 'Top')]);
  });

  it('a heading on an indented continuation line of a list item is kept', () => {
    expect(listed('- item\n\n  ## Inside the item\n')).toEqual([entry('inside-the-item', 2, 3, 3, 'Inside the item')]);
  });
});
