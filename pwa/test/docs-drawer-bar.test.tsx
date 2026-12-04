// The session document drawer's bar (native Docs reader wave 93, D-9286, D-9288): Previous, Expand or Collapse and Close, which the
// head draws in its first row inside the drawer. Where the bar goes when no head is drawn is `docs-drawer-policy.test.ts`'s; the
// drawer as a whole, every state's one Close and one Expand or Collapse, is `docs-drawer.test.tsx`'s and the browser file's.
//
// Mutation table (each break, alone, and the cases that go red):
//   (a) `BarButton` ignores `compact` (words below 600 too) ........................... "below 600 px Previous and Expand draw icons ..."
//   (b) Previous takes the head's back glyph (a left chevron) ......................... "Previous's glyph is a step back, never the back chevron"
//   (c) Expand and Collapse are two buttons (a keyed swap) .............................. "a keyboard that pressed Expand keeps the focus ..."
//   (d) `DrawerBarTail` draws a Close with no context (a no-op bar) ..................... "outside the drawer the lead and the tail draw nothing"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ICONS, type IconNode } from '../../ui/src/icons/lucide';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import { DrawerBarContext, DrawerBarLead, DrawerBarTail, useDrawerBar, type DrawerBar } from '../src/docs/drawerBar';

afterEach(() => { cleanup(); });

const barOf = (over: Partial<DrawerBar> = {}): DrawerBar => ({
  previous: vi.fn(), previousFocus: false, stop: { at: 'rest', toggle: vi.fn() }, close: vi.fn(), compact: false, ...over,
});

/** The lead and the tail as a head draws them, under the drawer's context. */
function drawBar(bar: DrawerBar, which: 'both' | 'lead' | 'tail' = 'both'): void {
  render(
    <DrawerBarContext value={bar}>
      {which !== 'tail' && <DrawerBarLead />}
      {which !== 'lead' && <DrawerBarTail />}
    </DrawerBarContext>,
  );
}

/** The path data an icon draws, to tell one glyph from another. */
const glyph = (el: Element): string => [...el.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join('|');
const glyphOf = (name: keyof typeof ICONS): string =>
  (ICONS[name] as readonly IconNode[]).filter(([t]) => t === 'path').map(([, a]) => a['d']).join('|');

describe('the lead and the tail', () => {
  it('at a desk width: Previous, Expand, Close, each by its word, Close last', () => {
    drawBar(barOf());
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names).toEqual([DRAWER_WORDS.previous, DRAWER_WORDS.expand, DRAWER_WORDS.close]);
    expect(screen.getByRole('button', { name: DRAWER_WORDS.previous }).textContent).toBe(DRAWER_WORDS.previous);
    expect(screen.getByRole('button', { name: DRAWER_WORDS.expand }).textContent).toBe(DRAWER_WORDS.expand);
  });

  it('below 600 px Previous and Expand draw icons, each named and titled by its word', () => {
    drawBar(barOf({ compact: true }));
    for (const word of [DRAWER_WORDS.previous, DRAWER_WORDS.expand]) {
      const b = screen.getByRole('button', { name: word });
      expect(b.textContent, word).toBe('');
      expect(b.getAttribute('title'), word).toBe(word);
      expect(b.querySelector('svg'), word).not.toBeNull();
    }
    expect(glyph(screen.getByRole('button', { name: DRAWER_WORDS.expand }))).toBe(glyphOf('maximize-2'));
  });

  it('Previous\'s glyph is a step back, never the back chevron', () => {
    drawBar(barOf({ compact: true }), 'lead');
    const g = glyph(screen.getByRole('button', { name: DRAWER_WORDS.previous }));
    expect(g).toBe(glyphOf('undo-2'));
    expect(g).not.toBe(glyphOf('chevron-right'));
  });

  it('at expanded: Collapse in Expand\'s place, its own glyph below 600 px', () => {
    drawBar(barOf({ stop: { at: 'expanded', toggle: vi.fn() }, compact: true }), 'tail');
    expect(screen.queryByRole('button', { name: DRAWER_WORDS.expand })).toBeNull();
    expect(glyph(screen.getByRole('button', { name: DRAWER_WORDS.collapse }))).toBe(glyphOf('minimize-2'));
  });

  it('no Previous with nothing to go back to; no Expand or Collapse with no rest stop; Close always', () => {
    drawBar(barOf({ previous: null, stop: null }));
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([DRAWER_WORDS.close]);
  });

  it('outside the drawer the lead and the tail draw nothing', () => {
    const { container } = render(<><DrawerBarLead /><DrawerBarTail /></>);
    expect(container.innerHTML).toBe('');
  });

  it('each control calls its own act', async () => {
    const user = userEvent.setup();
    const bar = barOf();
    drawBar(bar);
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.previous }));
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.expand }));
    await user.click(screen.getByRole('button', { name: DRAWER_WORDS.close }));
    expect(bar.previous).toHaveBeenCalledTimes(1);
    expect(bar.stop?.toggle).toHaveBeenCalledTimes(1);
    expect(bar.close).toHaveBeenCalledTimes(1);
  });

  it('every control is a tap target', () => {
    for (const compact of [false, true]) {
      drawBar(barOf({ compact }));
      for (const b of screen.getAllByRole('button')) expect(b.className, `${b.getAttribute('aria-label') ?? b.textContent}`).toContain('min-h-tap');
      cleanup();
    }
  });

  it('a keyboard that pressed Expand keeps the focus on the control that replaced it', async () => {
    const user = userEvent.setup();
    function Live(): ReactNode {
      const [at, setAt] = useState<'rest' | 'expanded'>('rest');
      const bar = barOf({ stop: { at, toggle: () => { setAt((s) => (s === 'rest' ? 'expanded' : 'rest')); } } });
      return <DrawerBarContext value={bar}><DrawerBarTail /></DrawerBarContext>;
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
