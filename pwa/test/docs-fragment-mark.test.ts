// Wave 97 (run 4918): the element a plain view's arrival marks, and the reader frame's arrival, decided in
// `src/docs/fragmentMark.ts` (plan 2026-12-04-docs-fragment-arrival-mark §2 and §3). Every frame case reads the html the shared
// library itself renders, so the anchor's place beside its heading is the renderer's, not a hand-written copy, and asks the
// library's own fragment grammar, as the bridge does.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@synapsium-labs/pinax-lib/render';
import { isFragmentId } from '@synapsium-labs/pinax-lib/frame';
import { FRAGMENT_MARK_MS, decodedOnce, fragmentTarget, frameArrival } from '../src/docs/fragmentMark';

/** One document with a comment anchor in every place the rulings name. */
const MD = [
  '# Title', '',
  '## Goal one', '<!-- id:g-1 -->', '',
  'Para one.', '',
  'Intro para.', '',
  '<!-- id:lone -->', '',
  'After the lone anchor.', '',
  '<!-- id:twice-a -->', '<!-- id:twice-b -->', '',
  'After two anchors.', '',
  '- item', '  <!-- id:in-li -->', '',
  '> quote', '> <!-- id:in-q -->', '',
  '## Café ünïcode', '<!-- id:g-2 -->', '',
  'Text.[^1]', '',
  '[^1]: The note.', '',
  '<!-- id:last -->', '',
].join('\n');

function html(md = MD): string {
  const r = render(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`not rendered: ${r.outcome}`);
  return r.html;
}

function body(md = MD): HTMLElement {
  return new DOMParser().parseFromString(html(md), 'text/html').body;
}

/** The library's own grammar, as the bridge hands it. */
const inGrammar = (id: string): boolean => isFragmentId(id);
/** The frame's arrival at `fragment` as the bridge decides it: the fragment decoded once (the body's one decoder), then read. */
const arrive = (h: string, fragment: string) => frameArrival(h, decodedOnce(fragment), inGrammar);

describe('the element a plain view\'s arrival marks (plan §2)', () => {
  it('the element that carries the id is marked as itself: a heading, a footnote', () => {
    expect(fragmentTarget(body(), 'goal-one')?.tagName).toBe('H2');
    const note = fragmentTarget(body(), 'fn1') ?? fragmentTarget(body(), 'fn-1');
    expect(note, 'the library names its note fn1 or fn-1').not.toBeNull();
  });

  it('a percent-encoded fragment finds its decoded id; a malformed escape names nothing; an empty fragment names nothing', () => {
    const b = body();
    const id = b.querySelector('h2:last-of-type')!.id;
    expect(id).not.toBe('');
    expect(fragmentTarget(b, encodeURIComponent(id))?.id).toBe(id);
    expect(fragmentTarget(b, '%E0%A4%A')).toBeNull();
    expect(fragmentTarget(b, '')).toBeNull();
  });

  it('CONTROL: a fragment that names nothing marks nothing', () => {
    expect(fragmentTarget(body(), 'no-such-place')).toBeNull();
  });

  it('the ids are compared as strings: a fragment holding selector syntax is never a selector', () => {
    const b = new DOMParser().parseFromString('<p id="a]b">x</p><p id="c">y</p>', 'text/html').body;
    expect(fragmentTarget(b, 'a]b')?.textContent).toBe('x');
    expect(fragmentTarget(b, '*')).toBeNull();
  });

  it('an empty fragment names nothing, not an element whose id is empty', () => {
    const b = new DOMParser().parseFromString('<h2 id="">???</h2><p id="p">x</p>', 'text/html').body;
    expect(fragmentTarget(b, '')).toBeNull();
    expect(fragmentTarget(b, 'p')?.textContent, 'CONTROL').toBe('x');
  });

  it('the one decoder: a malformed escape keeps its raw text, which the raw id still finds', () => {
    expect(decodedOnce('caf%C3%A9')).toBe('café');
    expect(decodedOnce('%E0%A4%A')).toBe('%E0%A4%A');
    const b = new DOMParser().parseFromString('<p id="%E0%A4%A">x</p>', 'text/html').body;
    expect(fragmentTarget(b, '%E0%A4%A')?.textContent).toBe('x');
  });
});

describe('the reader frame\'s arrival (plan §3, option A, D-9348)', () => {
  it('a comment anchor under a heading opens AND flashes the heading, so the frame lands on it once', () => {
    expect(arrive(html(), 'g-1')).toEqual({ hash: 'goal-one', flash: 'goal-one' });
  });

  it('a heading id opens as written and flashes itself', () => {
    expect(arrive(html(), 'goal-one')).toEqual({ hash: 'goal-one', flash: 'goal-one' });
  });

  it('a lone anchor, one in a list item or a quote, and one with nothing after it open as before and flash nothing', () => {
    for (const id of ['lone', 'twice-a', 'in-li', 'in-q', 'last']) expect(arrive(html(), id), id).toEqual({ hash: id, flash: null });
  });

  it('CONTROL: a fragment that names nothing opens as before (decoded once) and flashes nothing', () => {
    expect(arrive(html(), 'no-such-place')).toEqual({ hash: 'no-such-place', flash: null });
    expect(arrive(html(), 'caf%C3%A9')).toEqual({ hash: 'café', flash: null });
    expect(arrive(html(), '%E0%A4%A')).toEqual({ hash: '%E0%A4%A', flash: null });
  });

  it('a percent-encoded anchor under a heading opens the heading by its own id', () => {
    const id = body().querySelector('h2:last-of-type')!.id;
    expect(arrive(html(), 'g-2')).toEqual({ hash: id, flash: id });
  });

  it('reads the library\'s own form as text: escaped heading text, a look-alike in code, a footnote, a quote, the first id', () => {
    const md = [
      '## Goal "one" & <two>', '<!-- id:esc -->', '',
      '```', '<h2 id="x"></h2>', '<span class="doc-anchor" id="fake"></span>', '```', '',
      '> ## In a quote', '> <!-- id:quoted -->', '',
      'Text.[^1]', '',
      '## Esc', '<!-- id:esc -->', '',
      '[^1]: The note.', '',
    ].join('\n');
    const h = html(md);
    const escaped = body(md).querySelector('h2')!.id;
    expect(arrive(h, 'esc'), 'the heading before the FIRST anchor with the id').toEqual({ hash: escaped, flash: escaped });
    expect(arrive(h, 'fake'), 'text inside code is escaped: never an id').toEqual({ hash: 'fake', flash: null });
    expect(arrive(h, 'x')).toEqual({ hash: 'x', flash: null });
    const quoted = body(md).querySelector('blockquote h2')!.id;
    expect(arrive(h, 'quoted')).toEqual({ hash: quoted, flash: quoted });
    const note = body(md).querySelector('section.footnotes li')!.id;
    expect(arrive(h, note), 'a footnote flashes itself').toEqual({ hash: note, flash: note });
    expect(arrive(h, '')).toEqual({ hash: '', flash: null });
  });

  it('an anchor under a heading whose slug is empty (`## ???` is `id=""`) opens as before and flashes nothing', () => {
    const h = html('## ???\n<!-- id:q -->\n\nText.\n');
    expect(h, 'the library gives the heading an empty id').toContain('<h2 id=""');
    expect(arrive(h, 'q')).toEqual({ hash: 'q', flash: null });
    expect(arrive(h, ''), 'an empty fragment names nothing, not the empty id').toEqual({ hash: '', flash: null });
  });

  it('an anchor under a heading whose id is outside the fragment grammar opens at the anchor, as before, and flashes nothing', () => {
    // Review 4954 F7: a 61-word heading slugs past the grammar's 256; the frame would seed that hash as none.
    const words = Array.from({ length: 61 }, (_, i) => `word${i}`).join(' ');
    const h = html(`## ${words}\n<!-- id:g-long -->\n\nText.\n`);
    const slug = new DOMParser().parseFromString(h, 'text/html').querySelector('h2')!.id;
    expect(slug.length, 'the heading id is past the grammar').toBeGreaterThan(256);
    expect(isFragmentId(slug)).toBe(false);
    expect(arrive(h, 'g-long')).toEqual({ hash: 'g-long', flash: null });
    expect(arrive(h, slug), 'the heading id itself opens as written, and is not flashed').toEqual({ hash: slug, flash: null });
    expect(arrive(html(), 'g-1'), 'CONTROL: a heading in the grammar is taken').toEqual({ hash: 'goal-one', flash: 'goal-one' });
  });

  it('a heading id written percent-encoded in the address is found by its decoded id, and flashed by it', () => {
    const id = body().querySelector('h2:last-of-type')!.id;
    expect(id, 'the fixture\'s heading id holds letters outside ASCII').not.toBe(encodeURIComponent(id));
    expect(arrive(html(), encodeURIComponent(id))).toEqual({ hash: id, flash: id });
  });

  it('no script in the html runs while it is read', () => {
    const w = globalThis as { __w97ran?: boolean };
    delete w.__w97ran;
    frameArrival('<script>globalThis.__w97ran = true</script><img src="x" onerror="globalThis.__w97ran = true"><p id="p">p</p>', 'p', inGrammar);
    expect(w.__w97ran).toBeUndefined();
  });
});

describe('the mark\'s span', () => {
  it('is the shared library\'s flash, 1900 ms, and the sheet\'s animation runs exactly that span', () => {
    expect(FRAGMENT_MARK_MS).toBe(1900);
    const css = readFileSync(path.join(import.meta.dirname, '..', 'src', 'docs', 'docs.css'), 'utf8');
    const spans = [...css.matchAll(/animation:\s*docs-arrival-mark\s+([\d.]+)s\b/g)].map((m) => Number(m[1]));
    expect(spans, 'one animated rule names the fade').toHaveLength(1);
    expect(Math.round(spans[0]! * 1000), 'docs.css runs the fade over FRAGMENT_MARK_MS').toBe(FRAGMENT_MARK_MS);
  });
});
