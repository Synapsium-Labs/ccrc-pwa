// The window-blur refocus of `useSheetFocus` (ui/src/primitives/sheet.tsx): when the window blurs and an iframe outside
// the topmost open sheet's panel is the active element, the focus goes back to that panel at the NEXT ANIMATION FRAME,
// not in the blur. Each guard is pinned by one case: the frame asks again (the sheet is still the topmost one then), only
// the topmost sheet takes it, a close cancels the queued frame and removes the listener, a plain element or an iframe
// inside the panel is left alone, and a second blur before the frame still makes one focus. The open clause (`isOpen`)
// has no case: the effect runs only while the sheet is open, so its cleanup cancels the frame and removes the listener
// before a closed sheet could be asked, and the topmost test refuses a panel no longer open (measured: with the clause
// deleted all eight cases stay green). The frames are queued by a
// stubbed requestAnimationFrame and run by hand, and the iframe is made active by a stubbed getter, since jsdom would
// not keep a real frame focused against the dialog's trap.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Sheet } from '@ccrc/ui';

const frames = new Map<number, FrameRequestCallback>();
let nextId = 1;
let focusSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  frames.clear();
  nextId = 1;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
    const id = nextId++;
    frames.set(id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => { frames.delete(id); });
  focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const noop = (): void => undefined;
function Sheets({ a, b, frameInside = false }: { a: boolean; b?: boolean; frameInside?: boolean }): ReactNode {
  return (
    <main>
      <iframe title="outside" />
      <button type="button">Outside</button>
      <Sheet open={a} onClose={noop} title="A">
        <button type="button">In A</button>
        {frameInside ? <iframe title="inside" /> : null}
      </Sheet>
      <Sheet open={b === true} onClose={noop} title="B"><button type="button">In B</button></Sheet>
    </main>
  );
}

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const active = (el: Element): void => { vi.spyOn(document, 'activeElement', 'get').mockReturnValue(el); };
const blur = (): void => { act(() => { window.dispatchEvent(new Event('blur')); }); };
/** Run every queued frame; answers the panels the frames focused, by name. */
function runFrames(): HTMLElement[] {
  const before = focusSpy.mock.contexts.length;
  act(() => {
    const queued = [...frames.values()];
    frames.clear();
    for (const cb of queued) cb(0);
  });
  return focusSpy.mock.contexts.slice(before) as HTMLElement[];
}
const panel = (name: string): HTMLElement => screen.getByRole('dialog', { name, hidden: true });
const outsideFrame = (): HTMLElement => screen.getByTitle('outside', { exact: true }) as HTMLElement;

describe('the window-blur refocus of an open sheet', () => {
  it('one open sheet, a frame outside it active: the next frame focuses its panel once', async () => {
    const { rerender } = render(<Sheets a={false} />);
    rerender(<Sheets a />);
    await settle();
    active(outsideFrame());
    blur();
    expect(runFrames()).toEqual([panel('A')]);
  });

  it('two sheets: only the topmost takes the focus', async () => {
    const { rerender } = render(<Sheets a={false} b={false} />);
    rerender(<Sheets a b={false} />);
    await settle();
    const a = panel('A'); // read before B opens: the sheet under another is hidden from the accessible name query
    rerender(<Sheets a b />);
    await settle();
    active(outsideFrame());
    blur();
    const got = runFrames();
    expect(got).toEqual([panel('B')]);
    expect(got).not.toContain(a);
  });

  it('the frame asks again: a sheet opened over it before the frame takes it, the one under does not', async () => {
    const { rerender } = render(<Sheets a={false} b={false} />);
    rerender(<Sheets a b={false} />);
    await settle();
    const a = panel('A');
    active(outsideFrame());
    blur();
    rerender(<Sheets a b />);
    await settle();
    const got = runFrames();
    expect(got).not.toContain(a);
    expect(got).toEqual([]);
  });

  it('closing the sheet cancels the queued frame, even when it is open again before the frame', async () => {
    const { rerender } = render(<Sheets a={false} />);
    rerender(<Sheets a />);
    await settle();
    active(outsideFrame());
    blur();
    rerender(<Sheets a={false} />);
    await settle();
    rerender(<Sheets a />);
    await settle();
    expect(runFrames()).toEqual([]);
  });

  it('closing the sheet removes its listener: a reopened sheet makes one focus for one blur', async () => {
    const { rerender } = render(<Sheets a={false} />);
    rerender(<Sheets a />);
    await settle();
    rerender(<Sheets a={false} />);
    await settle();
    rerender(<Sheets a />);
    await settle();
    active(outsideFrame());
    blur();
    expect(runFrames()).toHaveLength(1);
  });

  it('an element that is not a frame, outside the sheet, is left alone', async () => {
    const { rerender } = render(<Sheets a={false} />);
    rerender(<Sheets a />);
    await settle();
    active(screen.getByText('Outside'));
    blur();
    expect(runFrames()).toEqual([]);
  });

  it('a frame inside the panel is left alone', async () => {
    const { rerender } = render(<Sheets a={false} frameInside />);
    rerender(<Sheets a frameInside />);
    await settle();
    active(screen.getByTitle('inside'));
    blur();
    expect(runFrames()).toEqual([]);
  });

  it('a second blur before the frame still makes one focus', async () => {
    const { rerender } = render(<Sheets a={false} />);
    rerender(<Sheets a />);
    await settle();
    active(outsideFrame());
    blur();
    blur();
    expect(runFrames()).toHaveLength(1);
  });
});
