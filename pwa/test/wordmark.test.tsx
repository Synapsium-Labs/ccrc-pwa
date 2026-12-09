// The `Wordmark` primitive (D-5470, the identity core D-5094; the rebrand to Overlord, design 2026-11-29 §2.1): ONE arm,
// `> Overlord_`, the prompt and the cursor in the phosphor, the word in mono at weight 800, one accessible name
// ("Overlord"), and no place between the prompt and the word where a line can break.
//
// What jsdom can and cannot see. vitest runs with `css: false`, so no rule
// reaches `getComputedStyle` here: the prompt's COLOUR is resolved from its
// class list through theme.css's `@theme` map (themeStems.ts), never by
// matching a class string, and the computed colour, family, weight and size
// are read in a real browser by the story's play test
// (`ui/src/primitives/wordmark.stories.tsx`), in both skins.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Wordmark } from '@overlord/ui';
import { checkSheet } from '../../ui/design/make-characters.mjs';
import { colourStems } from './themeStems';

// vitest runs without globals, so RTL's auto-cleanup never registers itself.
afterEach(() => { cleanup(); });

const STEMS = colourStems();

const UI_SRC = path.join(import.meta.dirname, '..', '..', 'ui', 'src');
const WORDMARK_CSS = readFileSync(path.join(UI_SRC, 'primitives', 'wordmark.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first top-level rule whose selector is exactly `sel`. */
function rule(sel: string): string {
  const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(WORDMARK_CSS);
  if (m === null) throw new Error(`wordmark.css has no ${sel} rule`);
  return m[1] ?? '';
}

/** The body of the (last) prefers-reduced-motion block, brace-balanced. */
function reducedBlock(): { body: string; at: number } {
  const ms = [...WORDMARK_CSS.matchAll(/@media[^{]*prefers-reduced-motion[^{]*\{/g)];
  const m = ms[ms.length - 1];
  if (m === undefined) throw new Error('wordmark.css has no prefers-reduced-motion block');
  const open = (m.index ?? 0) + m[0].length - 1;
  let depth = 0;
  for (let i = open; i < WORDMARK_CSS.length; i += 1) {
    if (WORDMARK_CSS[i] === '{') depth += 1;
    else if (WORDMARK_CSS[i] === '}') { depth -= 1; if (depth === 0) return { body: WORDMARK_CSS.slice(open + 1, i), at: m.index ?? 0 }; }
  }
  throw new Error('unbalanced prefers-reduced-motion block');
}

const seconds = (t: string): number => (t.endsWith('ms') ? parseFloat(t) / 1000 : parseFloat(t));

function mark(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('[data-wordmark]');
  if (el === null) throw new Error('no [data-wordmark] element rendered');
  return el;
}

/** The mark's three parts: the prompt, the word and the cursor. */
function parts(container: HTMLElement): { prompt: Element; word: Element; cursor: Element } {
  const el = mark(container);
  const [prompt, group] = [...el.children];
  const [word, cursor] = [...(group?.children ?? [])];
  if (prompt === undefined || word === undefined || cursor === undefined) throw new Error('the mark is not prompt, word, cursor');
  return { prompt, word, cursor };
}

/** The tokens a `text-*` utility on this element resolves to through
 *  theme.css's `@theme` block. A size utility has no colour stem
 *  and drops out; a utility with no console key (`text-accent`, shadcn's) drops
 *  out too, which is the point: it compiles to no console colour. */
function inkTokens(el: Element): string[] {
  return [...el.classList]
    .map((c) => /^text-(.+)$/.exec(c)?.[1])
    .filter((stem): stem is string => stem !== undefined && STEMS.has(stem))
    .map((stem) => STEMS.get(stem) ?? '');
}

describe('Wordmark: one arm, > Overlord_', () => {
  it('renders an aria-hidden > prompt, the word Overlord, then an aria-hidden _ cursor; its accessible text is Overlord', () => {
    const { container } = render(<h1><Wordmark /></h1>);
    const { prompt, word, cursor } = parts(container);
    expect(prompt.textContent).toBe('>');
    expect(prompt.getAttribute('aria-hidden')).toBe('true');
    expect(word.textContent).toBe('Overlord');
    expect(word.getAttribute('aria-hidden')).toBeNull();
    expect(cursor.textContent).toBe('_');
    expect(cursor.getAttribute('aria-hidden')).toBe('true');
    expect(mark(container).textContent).toBe('>Overlord_');
    // The name a heading built from the wordmark gets: the prompt and the cursor are decoration.
    expect(screen.getByRole('heading', { name: 'Overlord' })).toBeInTheDocument();
  });

  it('the prompt and the cursor are painted in the accent, the word in the primary ink', () => {
    const { container } = render(<Wordmark />);
    const { prompt, word, cursor } = parts(container);
    expect(inkTokens(prompt)).toEqual(['var(--accent)']);
    expect(inkTokens(cursor)).toEqual(['var(--accent)']);
    expect(inkTokens(word)).toEqual([]);
    expect(inkTokens(mark(container))).toEqual(['var(--ink-primary)']);
  });

  it('Geist Mono at weight 800, line height 1, 20px unless a lockup sizes it', () => {
    const el = mark(render(<Wordmark />).container);
    expect(el).toHaveClass('font-mono', 'font-extrabold', 'leading-none', 'text-[length:var(--wordmark-size,var(--fs-xl))]');
    expect(el).not.toHaveClass('font-medium');
    expect(el).not.toHaveClass('text-xl');
  });

  it('there is no text node between the prompt and the word, so it cannot wrap there; the cursor is against the word', () => {
    const { container } = render(<Wordmark />);
    const el = mark(container);
    expect([...el.childNodes].map((n) => n.nodeType)).toEqual([Node.ELEMENT_NODE, Node.ELEMENT_NODE]);
    // The space between the prompt and the word is a 0.4em box gap, and the box does not wrap.
    expect(el).toHaveClass('inline-flex', 'whitespace-nowrap', 'gap-[0.4em]');
    // The word and the cursor are one group with no gap and no text node between them.
    const group = el.lastElementChild!;
    expect([...group.childNodes].map((n) => n.nodeType)).toEqual([Node.ELEMENT_NODE, Node.ELEMENT_NODE]);
    expect([...group.classList].some((c) => c.startsWith('gap-'))).toBe(false);
  });

  it("a caller's `whitespace-normal` undoes nowrap", () => {
    const el = mark(render(<Wordmark className="whitespace-normal" />).container);
    expect(el).toHaveClass('whitespace-normal');
    expect(el).not.toHaveClass('whitespace-nowrap');
  });

  it('the old arms are gone: no ❯, no lower-case word, no `mark` prop', () => {
    const el = mark(render(<Wordmark />).container);
    expect(el.textContent).not.toContain('❯');
    expect(el.textContent).not.toContain('ccrc');
    expect(el.textContent).not.toContain('overlord');
    const source = readFileSync(path.join(UI_SRC, 'primitives', 'wordmark.tsx'), 'utf8');
    expect(source).not.toMatch(/mark\?:/);
  });

  it('still by default: every bar draws the word whole and the cursor holding', () => {
    const { container } = render(<Wordmark />);
    expect(container.querySelector('.wordmark-type, .wordmark-cursor')).toBeNull();
  });

  it('typed adds the two classes, to the word and the cursor only (the prompt shows from the first frame), and the stylesheet stills them under reduced motion', () => {
    const { container } = render(<Wordmark typed />);
    const { prompt, word, cursor } = parts(container);
    expect(word).toHaveClass('wordmark-type');
    expect(cursor).toHaveClass('wordmark-cursor');
    expect(prompt.className).not.toMatch(/wordmark-/);
    const { body, at } = reducedBlock();
    expect(body).toContain('.wordmark-type');
    expect(body).toContain('.wordmark-cursor');
    expect(body).toMatch(/animation:\s*none/);
    // Later in the sheet than the rules it governs, so it wins.
    expect(at).toBeGreaterThan(WORDMARK_CSS.indexOf('.wordmark-cursor'));
  });

  it('the word types in 1.2 s in eight steps, once, and the cursor waits for it, then blinks once a second, a hard cut', () => {
    const typing = /animation:\s*wordmark-type\s+(\S+)\s+steps\((\d+)\)/.exec(rule('.wordmark-type'));
    const cursor = /animation:\s*wordmark-cursor\s+(\S+)\s+steps\(1\)\s+(\S+)\s+infinite/.exec(rule('.wordmark-cursor'));
    if (typing === null || cursor === null) throw new Error('the animation shorthands are not as the design spells them');
    expect(seconds(typing[1] ?? '')).toBe(1.2);
    expect(Number(typing[2])).toBe(8);
    expect(seconds(cursor[1] ?? '')).toBe(1);
    expect(seconds(cursor[2] ?? '')).toBe(seconds(typing[1] ?? ''));
    expect(rule('.wordmark-type')).toMatch(/forwards/);
    // Eight characters of Geist Mono: the typed width is exactly the word.
    expect(WORDMARK_CSS).toMatch(/@keyframes wordmark-type\{from\{width:0\}to\{width:8ch\}\}/);
    expect('Overlord'.length).toBe(8);
  });

  it('the typed word clips, with a fallback for a browser that has no overflow: clip', () => {
    // `clip` keeps the word's text baseline beside the cursor (no scroll container). A browser without it (Safari
    // before 16) drops the declaration and keeps the `hidden` before it, so the word still grows inside its box rather
    // than showing whole while the cursor slides across it.
    const decls = rule('.wordmark-type').split(';').map((d) => d.trim()).filter((d) => d.startsWith('overflow:'));
    expect(decls).toEqual(['overflow:hidden', 'overflow:clip']);
  });

  it('wordmark.css keeps the generator\'s rules: no glow, no easing, no longhand, no !important, played once', () => {
    // The same `checkSheet` the generator runs over each drawn `<style>`, with the wordmark's own allow-list: a
    // `text-shadow`, a `filter` or an `animation-*` longhand is outside it.
    const allow = {
      classProps: ['display', 'overflow', 'white-space', 'animation'],
      keyframeProps: ['width', 'opacity'],
      keyframeNames: ['wordmark-type', 'wordmark-cursor'],
    };
    expect(() => checkSheet(WORDMARK_CSS, allow)).not.toThrow();
    for (const extra of ['text-shadow:0 0 6px currentColor', 'box-shadow:0 0 4px currentColor', 'filter:drop-shadow(0 0 4px currentColor)', 'animation-iteration-count:infinite']) {
      const worse = WORDMARK_CSS.replace('.wordmark-cursor{', `.wordmark-cursor{${extra};`);
      expect(worse, extra).not.toBe(WORDMARK_CSS);
      expect(() => checkSheet(worse, allow), extra).toThrow(/refused property/);
    }
    // The keyframe allow-list: a glow keyframes planted beside the wordmark's two is refused by name.
    expect(() => checkSheet(`${WORDMARK_CSS}@keyframes wordmark-glow{from{opacity:1}}`, allow)).toThrow(/refused keyframes/);
    // Played once: the typing's shorthand carries count 1 and `forwards`, and only the cursor loops.
    const type = rule('.wordmark-type').match(/animation:([^;]*)/)?.[1] ?? '';
    expect(type.split(/\s+/)).toEqual(expect.arrayContaining(['1', 'forwards']));
    expect(type).not.toContain('infinite');
    expect(rule('.wordmark-cursor')).toContain('infinite');
    expect([...WORDMARK_CSS.matchAll(/infinite/g)]).toHaveLength(1);
  });
});
