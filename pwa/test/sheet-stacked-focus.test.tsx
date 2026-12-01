// D-9224 (desktop polish wave 216): a `Sheet` opened while another sheet is open takes the focus, and closing it gives
// the focus back to its opener in the sheet under it. Before the fix the focus hook moved the focus from the new panel's
// callback ref, during the commit, before the new dialog's focus scope had paused the open sheet's trap; that trap saw
// the focus leave its container and pulled it back, so the new sheet never held the focus. Both shapes are measured: the
// second sheet drawn inside the first (the landing line's withdraw sheet inside the project card marker's sheet) and
// beside it (Session actions, then Swap). A single sheet's rules stay `sheet-focus.test.tsx`'s.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Sheet } from '@ccrc/ui';

afterEach(cleanup);
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

function Nested(): ReactNode {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setA(true)}>Open A</button>
      <Sheet open={a} onClose={() => setA(false)} title="A">
        <button type="button" onClick={() => setB(true)}>Open B</button>
        <Sheet open={b} onClose={() => setB(false)} title="B"><button type="button">In B</button></Sheet>
      </Sheet>
    </main>
  );
}
function Siblings(): ReactNode {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setA(true)}>Open A</button>
      <Sheet open={a} onClose={() => setA(false)} title="A">
        <button type="button" onClick={() => setB(true)}>Open B</button>
      </Sheet>
      <Sheet open={b} onClose={() => setB(false)} title="B"><button type="button">In B</button></Sheet>
    </main>
  );
}
/** The second sheet asks for its own first focus (`initialFocus`), as a confirm's Cancel does. */
function NestedInitial(): ReactNode {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <main>
      <button type="button" onClick={() => setA(true)}>Open A</button>
      <Sheet open={a} onClose={() => setA(false)} title="A">
        <button type="button" onClick={() => setB(true)}>Open B</button>
        <Sheet open={b} onClose={() => setB(false)} title="B" initialFocus={cancel}>
          <button type="button">Go</button>
          <button type="button" ref={cancel}>Cancel</button>
        </Sheet>
      </Sheet>
    </main>
  );
}

/** Open A, then B from the button in A, with the focus on that button as a tap leaves it. */
async function openBoth(): Promise<{ openB: HTMLElement; b: HTMLElement }> {
  act(() => { screen.getByRole('button', { name: 'Open A' }).focus(); });
  fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
  await settle();
  const openB = screen.getByRole('button', { name: 'Open B' });
  act(() => { openB.focus(); });
  fireEvent.click(openB);
  await settle();
  return { openB, b: screen.getByRole('dialog', { name: 'B' }) };
}

describe('a sheet opened over an open sheet (D-9224)', () => {
  for (const [shape, Shape] of [['drawn inside it', Nested], ['drawn beside it', Siblings]] as const) {
    it(`${shape}: the new sheet takes the focus`, async () => {
      render(<Shape />);
      const { b } = await openBoth();
      expect(b.contains(document.activeElement), 'the focus is in the sheet on top').toBe(true);
    });
    it(`${shape}: closing it gives the focus back to its opener in the sheet under it`, async () => {
      render(<Shape />);
      const { openB, b } = await openBoth();
      fireEvent.keyDown(b, { key: 'Escape' });
      await settle();
      expect(screen.queryByRole('dialog', { name: 'B' })).toBeNull();
      expect(document.activeElement).toBe(openB);
      expect(screen.getByRole('dialog', { name: 'A' }).contains(document.activeElement)).toBe(true);
    });
  }
  // Fix round 1, F9: over an open sheet the panel's ref moves no focus (`overAnOpenLayer`). Moved there, the focus would
  // leave the open sheet's live trap, which pulls it back to the opener before the autofocus event moves it again, so
  // the opener would take the focus a second time (its focus handlers run again) on its way into the sheet on top.
  for (const [shape, Shape] of [['drawn inside it', Nested], ['drawn beside it', Siblings]] as const) {
    it(`${shape}: the opener under it is not focused again while the new sheet opens`, async () => {
      render(<Shape />);
      act(() => { screen.getByRole('button', { name: 'Open A' }).focus(); });
      fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
      await settle();
      const openB = screen.getByRole('button', { name: 'Open B' });
      act(() => { openB.focus(); });
      let refocused = 0;
      openB.addEventListener('focus', () => { refocused += 1; });
      fireEvent.click(openB);
      await settle();
      expect(screen.getByRole('dialog', { name: 'B' }).contains(document.activeElement)).toBe(true);
      expect(refocused, 'the opener took the focus again').toBe(0);
    });
  }
  it('the new sheet\'s own first focus (initialFocus) is honoured over an open sheet', async () => {
    render(<NestedInitial />);
    await openBoth();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });
});
