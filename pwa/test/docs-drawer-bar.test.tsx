// The session document drawer's bar (native Docs reader wave 93, D-9286, D-9288): Previous, Expand or Collapse and Close, which the
// head draws in its first row inside the drawer, and the one place that decides where the bar goes when no head is drawn. The
// drawer as a whole, every state's one Close and one Expand or Collapse, is `docs-drawer.test.tsx`'s and the browser file's.
//
// Mutation table (each break, alone, and the cases that go red):
//   (a) `drawerBarHome` answers `'head'` for every address ........................... "an address the reader refuses keeps the bar in the drawer"
//   (b) `BarButton` ignores `compact` (words below 600 too) ........................... "below 600 px Previous and Expand draw icons ..."
//   (c) Previous takes the head's back glyph (a left chevron) ......................... "Previous's glyph is a step back, never the back chevron"
//   (d) Expand and Collapse are two buttons (a keyed swap) .............................. "a keyboard that pressed Expand keeps the focus ..."
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ICONS } from '../../ui/src/icons/lucide';
import { DRAWER_WORDS, drawerBarHome } from '../src/docs/docsDrawerWords';
import { DrawerBarContext, DrawerBarLead, DrawerBarTail, useDrawerBar, type DrawerBar } from '../src/docs/drawerBar';

afterEach(() => { cleanup(); });

const barOf = (over: Partial<DrawerBar> = {}): DrawerBar => ({
  previous: vi.fn(), stop: { at: 'rest', toggle: vi.fn() }, close: vi.fn(), ...over,
});

/** The path data an icon draws, to tell one glyph from another. */
const glyph = (el: Element): string => [...el.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join('|');
const glyphOf = (name: keyof typeof ICONS): string => ICONS[name].filter(([t]) => t === 'path').map(([, a]) => a['d']).join('|');

describe('drawerBarHome: where the bar goes', () => {
  it.each([
    '/docs/demo/specs/a.md', '/docs/demo/specs/a.md?ref=ws/one', '/docs/demo/specs/', '/docs/demo', '/docs', '/docs/~notes/specs/a.md',
  ])('%s parses, so the head draws the bar', (address) => {
    expect(drawerBarHome(address)).toBe('head');
  });

  it.each(['/elsewhere', '/docs/demo/nowhere/a.md'])('an address the reader refuses keeps the bar in the drawer: %s', (address) => {
    expect(drawerBarHome(address)).toBe('drawer');
  });
});

describe('the lead and the tail', () => {
  it('at a desk width: Previous, Expand, Close, each by its word, Close last', () => {
    const bar = barOf();
    render(<><DrawerBarLead bar={bar} compact={false} /><DrawerBarTail bar={bar} compact={false} /></>);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names).toEqual([DRAWER_WORDS.previous, DRAWER_WORDS.expand, DRAWER_WORDS.close]);
    expect(screen.getByRole('button', { name: DRAWER_WORDS.previous }).textContent).toBe(DRAWER_WORDS.previous);
    expect(screen.getByRole('button', { name: DRAWER_WORDS.expand }).textContent).toBe(DRAWER_WORDS.expand);
  });

  it('below 600 px Previous and Expand draw icons, each named and titled by its word', () => {
    const bar = barOf();
    render(<><DrawerBarLead bar={bar} compact /><DrawerBarTail bar={bar} compact /></>);
    for (const word of [DRAWER_WORDS.previous, DRAWER_WORDS.expand]) {
      const b = screen.getByRole('button', { name: word });
      expect(b.textContent, word).toBe('');
      expect(b.getAttribute('title'), word).toBe(word);
      expect(b.querySelector('svg'), word).not.toBeNull();
    }
    expect(glyph(screen.getByRole('button', { name: DRAWER_WORDS.expand }))).toBe(glyphOf('maximize-2'));
  });

  it('Previous\'s glyph is a step back, never the back chevron', () => {
    render(<DrawerBarLead bar={barOf()} compact />);
    const g = glyph(screen.getByRole('button', { name: DRAWER_WORDS.previous }));
    expect(g).toBe(glyphOf('undo-2'));
    expect(g).not.toBe(glyphOf('chevron-right'));
  });

  it('at expanded: Collapse in Expand\'s place, its own glyph below 600 px', () => {
    const bar = barOf({ stop: { at: 'expanded', toggle: vi.fn() } });
    render(<DrawerBarTail bar={bar} compact />);
    expect(screen.queryByRole('button', { name: DRAWER_WORDS.expand })).toBeNull();
    expect(glyph(screen.getByRole('button', { name: DRAWER_WORDS.collapse }))).toBe(glyphOf('minimize-2'));
  });

  it('no Previous with nothing to go back to; no Expand or Collapse with no rest stop; Close always', () => {
    const bar = barOf({ previous: null, stop: null });
    render(<><DrawerBarLead bar={bar} compact={false} /><DrawerBarTail bar={bar} compact={false} /></>);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([DRAWER_WORDS.close]);
  });

  it('each control calls its own act', async () => {
    const user = userEvent.setup();
    const bar = barOf();
    render(<><DrawerBarLead bar={bar} compact={false} /><DrawerBarTail bar={bar} compact={false} /></>);
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.previous }));
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.expand }));
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.close }));
    expect(bar.previous).toHaveBeenCalledTimes(1);
    expect(bar.stop?.toggle).toHaveBeenCalledTimes(1);
    expect(bar.close).toHaveBeenCalledTimes(1);
  });

  it('every control is a tap target', () => {
    for (const compact of [false, true]) {
      const bar = barOf();
      render(<><DrawerBarLead bar={bar} compact={compact} /><DrawerBarTail bar={bar} compact={compact} /></>);
      for (const b of screen.getAllByRole('button')) expect(b.className, `${b.getAttribute('aria-label') ?? b.textContent}`).toContain('min-h-tap');
      cleanup();
    }
  });

  it('a keyboard that pressed Expand keeps the focus on the control that replaced it', async () => {
    const user = userEvent.setup();
    function Live(): ReactNode {
      const [at, setAt] = useState<'rest' | 'expanded'>('rest');
      const bar = barOf({ stop: { at, toggle: () => { setAt((s) => (s === 'rest' ? 'expanded' : 'rest')); } } });
      return <DrawerBarTail bar={bar} compact={false} />;
    }
    render(<Live />);
    const expand = screen.getByRole('button', { name: DRAWER_WORDS.expand });
    expand.focus();
    await user.keyboard('{Enter}');
    const collapse = screen.getByRole('button', { name: DRAWER_WORDS.collapse });
    expect(collapse).toBe(expand);
    expect(document.activeElement).toBe(collapse);
  });
});

describe('the context', () => {
  it('reads null outside the drawer and the drawer\'s bar inside it', () => {
    const seen: (DrawerBar | null)[] = [];
    function Probe(): ReactNode { seen.push(useDrawerBar()); return null; }
    const bar = barOf();
    render(<><Probe /><DrawerBarContext value={bar}><Probe /></DrawerBarContext></>);
    expect(seen).toEqual([null, bar]);
  });
});
