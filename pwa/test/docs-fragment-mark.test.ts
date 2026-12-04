// Wave 97 (run 4918): the element an arrival at a Docs fragment marks, and the reader frame's arrival, decided in
// `src/docs/fragmentMark.ts` (plan 2026-12-04-docs-fragment-arrival-mark §2 and §3). Every case reads the html the shared
// library itself renders, so the anchor's place beside its heading is the renderer's, not a hand-written copy.
import { describe, expect, it } from 'vitest';
import { render } from '@synapsium-labs/pinax-lib/render';
import { FRAGMENT_MARK_MS, arrivalMarkOf, fragmentMarkTarget, fragmentTarget, frameArrival } from '../src/docs/fragmentMark';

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

const describeEl = (el: Element | null): string | null => (el === null ? null : `${el.tagName.toLowerCase()}#${el.id}|${(el.textContent ?? '').trim().slice(0, 30)}`);

describe('the element an arrival marks (plan §2)', () => {
  it('a comment anchor directly after a heading marks that heading', () => {
    expect(describeEl(fragmentMarkTarget(body(), 'g-1'))).toBe('h2#goal-one|Goal one');
  });

  it('a heading id marks the heading itself', () => {
    expect(describeEl(fragmentMarkTarget(body(), 'goal-one'))).toBe('h2#goal-one|Goal one');
  });

  it('a lone anchor marks the block directly after it', () => {
    expect(describeEl(fragmentMarkTarget(body(), 'lone'))).toBe('p#|After the lone anchor.');
  });

  it('a run of anchors marks the block after the run, from either', () => {
    expect(describeEl(fragmentMarkTarget(body(), 'twice-a'))).toBe('p#|After two anchors.');
    expect(describeEl(fragmentMarkTarget(body(), 'twice-b'))).toBe('p#|After two anchors.');
  });

  it('an anchor inside a list item marks the item, and one inside a quote marks the quote', () => {
    expect(fragmentMarkTarget(body(), 'in-li')?.tagName).toBe('LI');
    expect(fragmentMarkTarget(body(), 'in-q')?.tagName).toBe('BLOCKQUOTE');
  });

  it('an anchor with nothing after it marks nothing', () => {
    expect(fragmentMarkTarget(body(), 'last')).toBeNull();
  });

  it('a footnote id marks the note', () => {
    const note = fragmentMarkTarget(body(), 'fn1') ?? fragmentMarkTarget(body(), 'fn-1');
    expect(note, 'the library names its note fn1 or fn-1').not.toBeNull();
  });

  it('a percent-encoded fragment finds its decoded id; a malformed escape names nothing; an empty fragment names nothing', () => {
    const b = body();
    const id = b.querySelector('h2:last-of-type')!.id;
    expect(id).not.toBe('');
    expect(fragmentMarkTarget(b, encodeURIComponent(id))?.id).toBe(id);
    expect(fragmentMarkTarget(b, '%E0%A4%A')).toBeNull();
    expect(fragmentMarkTarget(b, '')).toBeNull();
  });

  it('CONTROL: a fragment that names nothing marks nothing', () => {
    expect(fragmentMarkTarget(body(), 'no-such-place')).toBeNull();
  });

  it('a span that only looks like an anchor (it holds text) is marked as itself', () => {
    const b = new DOMParser().parseFromString('<h2 id="h">H</h2><span class="doc-anchor" id="s">x</span>', 'text/html').body;
    expect(arrivalMarkOf(fragmentTarget(b, 's')!)?.id).toBe('s');
  });

  it('the ids are compared as strings: a fragment holding selector syntax is never a selector', () => {
    const b = new DOMParser().parseFromString('<p id="a]b">x</p><p id="c">y</p>', 'text/html').body;
    expect(fragmentMarkTarget(b, 'a]b')?.textContent).toBe('x');
    expect(fragmentMarkTarget(b, '*')).toBeNull();
  });
});

describe('the reader frame\'s arrival (plan §3, option A, D-9348)', () => {
  it('a comment anchor under a heading opens AND flashes the heading, so the frame lands on it once', () => {
    expect(frameArrival(html(), 'g-1')).toEqual({ opening: 'goal-one', flash: 'goal-one' });
  });

  it('a heading id opens as written and flashes itself', () => {
    expect(frameArrival(html(), 'goal-one')).toEqual({ opening: 'goal-one', flash: 'goal-one' });
  });

  it('a lone anchor, one in a list item or a quote, and one with nothing after it open as before and flash nothing', () => {
    for (const id of ['lone', 'twice-a', 'in-li', 'in-q', 'last']) expect(frameArrival(html(), id), id).toEqual({ opening: id, flash: null });
  });

  it('CONTROL: a fragment that names nothing opens as before (decoded once) and flashes nothing', () => {
    expect(frameArrival(html(), 'no-such-place')).toEqual({ opening: 'no-such-place', flash: null });
    expect(frameArrival(html(), 'caf%C3%A9')).toEqual({ opening: 'café', flash: null });
    expect(frameArrival(html(), '%E0%A4%A')).toEqual({ opening: '%E0%A4%A', flash: null });
  });

  it('a percent-encoded anchor under a heading opens the heading by its own id', () => {
    const id = body().querySelector('h2:last-of-type')!.id;
    expect(frameArrival(html(), 'g-2')).toEqual({ opening: id, flash: id });
  });

  it('no script in the html runs while it is read', () => {
    const w = globalThis as { __w97ran?: boolean };
    delete w.__w97ran;
    frameArrival('<script>globalThis.__w97ran = true</script><img src="x" onerror="globalThis.__w97ran = true"><p id="p">p</p>', 'p');
    expect(w.__w97ran).toBeUndefined();
  });
});

describe('the mark\'s span', () => {
  it('is the shared library\'s flash, 1900 ms', () => {
    expect(FRAGMENT_MARK_MS).toBe(1900);
  });
});
