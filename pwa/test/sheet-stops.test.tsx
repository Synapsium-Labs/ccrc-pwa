// The Sheet's `stops` arm (session drawer, build wave 2, Task 2.4; spec 2026-11-30 §5.1, §5.2, §6.3, §7.4, §8.2, §8.3): a
// bottom panel at every width with two height stops, one drag target (vaul's `Drawer.Handle`) read by the arm itself, a bar
// with the title, Expand or Collapse, and Close, and a give-back of focus the caller answers at close or unmount.
//
// WHAT JSDOM CAN AND CANNOT SAY. It computes no layout and no transform, so vaul's own drag (the close at rest) cannot be
// driven here (`sheet-handle-only.test.tsx` says why); that is Task 2.7's, in Chrome. What IS measurable is the ARM's own
// reading, which is plain pointer events on the handle: `fireEvent.pointerDown/Move/Up` with `clientY` reach its capture-phase
// handlers. WHETHER VAUL PRESSES is read from what vaul does that the arm never does: vaul's `onPress` measures the panel
// (`getBoundingClientRect`, for its height and width) and takes pointer capture, and its handle's `onPointerMove` calls
// its `onDrag`. At rest the arm passes NO `onPointerDown` or `onPointerMove` key (not even `undefined`), so vaul keeps its
// own and a press measures the panel; at expanded it passes both, which replace vaul's (the handle spreads a caller's
// props after its own), so a whole gesture never measures the panel. A module spy on `vaul` cannot be used here: the
// setup file has loaded `@overlord/ui` (and so vaul) before any test file's `vi.mock` registers.
//
// `repositionInputs` off is read the same way: vaul's visual-viewport handler writes the panel's inline `bottom` and
// `height` while a field has focus, so with it on, a resize of the visual viewport moves the panel's style (the plain
// Sheet below is the positive control), and with it off the style stays the arm's.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sheet, type SheetProps } from '@overlord/ui';

type Stops = Extract<SheetProps, { stops: unknown }>['stops'];
type Stop = Stops['stop'];

const LABELS = { expand: 'Expand it', collapse: 'Collapse it', close: 'Close it' } as const;

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
});
const ORIGINAL_HEIGHT = window.innerHeight;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  Object.defineProperty(window, 'innerHeight', { value: ORIGINAL_HEIGHT, configurable: true, writable: true });
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
});

/** Lets Radix's portal mount and its focus scope settle (both are effects, one of them a timeout). */
const settle = async (): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};

const setInnerHeight = (px: number): void => {
  Object.defineProperty(window, 'innerHeight', { value: px, configurable: true, writable: true });
};
/** A viewport width the test chooses: the desk query is `(min-width: 900px)`. */
const viewport = (width: number): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(min-width: 900px)' ? width >= 900 : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
};

interface Spies { onStop: Mock<(stop: Stop) => void>; onClose: Mock<() => void> }
const stopsOf = (over: Partial<Stops> = {}): { stops: Stops } & Spies => {
  const onStop = vi.fn<(stop: Stop) => void>();
  const onClose = vi.fn<() => void>();
  const stops: Stops = {
    stop: 'rest', onStop, restAllowed: true, labels: LABELS, returnFocus: () => null, keyboardInset: 0, ...over,
  };
  return { stops, onStop, onClose };
};

const renderStops = async (over: Partial<Stops> = {}, title = 'a-doc.md'): Promise<Spies & { stops: Stops; rerender: (next: Partial<Stops>) => void }> => {
  const made = stopsOf(over);
  const ui = (stops: Stops): ReactNode => (
    <Sheet open onClose={made.onClose} title={title} stops={stops}><p>body</p></Sheet>
  );
  const view = render(ui(made.stops));
  await settle();
  return {
    ...made,
    rerender: (next) => { view.rerender(ui({ ...made.stops, ...next })); },
  };
};

const panel = (): HTMLElement => screen.getByRole('dialog');
const handle = (): HTMLElement => document.querySelector<HTMLElement>('[data-vaul-handle]')!;
const overlay = (): HTMLElement => screen.getByTestId('sheet-overlay');

const press = (el: Element, y: number): void => {
  fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: y, isPrimary: true, button: 0, pointerType: 'touch' });
};
const move = (el: Element, y: number): void => {
  fireEvent.pointerMove(el, { pointerId: 1, clientX: 100, clientY: y, isPrimary: true, pointerType: 'touch' });
};
const release = (el: Element, y: number): void => {
  fireEvent.pointerUp(el, { pointerId: 1, clientX: 100, clientY: y, isPrimary: true, pointerType: 'touch' });
};
/** One drag by `dy` px (negative is up), in three steps as a thumb moves. */
const dragBy = (el: Element, dy: number): void => {
  press(el, 400);
  move(el, 400 + dy / 2);
  move(el, 400 + dy);
  release(el, 400 + dy);
};

describe('a bottom panel at every width', () => {
  it.each([390, 1280])('at %i px: the bottom panel, no centred desk arm, no corner close', async (width) => {
    viewport(width);
    await renderStops();
    const p = panel();
    expect(p.className).toContain('bottom-0');
    expect(p.className).toContain('inset-x-0');
    expect(p.className, 'a desk class on the stops panel').not.toContain('min-[900px]');
    expect(document.querySelector('.sheet-close'), 'the desk arm\'s corner close').toBeNull();
    expect(document.querySelector('.sheet-grabber'), 'the decorative grabber').toBeNull();
    expect(p.getAttribute('data-sheet-stops')).not.toBeNull();
  });

  it('the panel and the scrim are on z-sheet, never z-drawer', async () => {
    await renderStops();
    for (const el of [panel(), overlay()]) {
      expect(el.className).toMatch(/(^|\s)z-sheet(\s|$)/);
      expect(el.className).not.toMatch(/(^|\s)z-drawer(\s|$)/);
    }
  });

  it('the scrim is the same at both stops: its normal class and no inline opacity', async () => {
    const v = await renderStops({ stop: 'rest' });
    const rest = overlay().className;
    expect(overlay().style.opacity).toBe('');
    v.rerender({ stop: 'expanded' });
    expect(overlay().className).toBe(rest);
    expect(overlay().style.opacity).toBe('');
    expect(rest).toContain('bg-scrim');
  });

  it('data-stop follows the stop', async () => {
    const v = await renderStops({ stop: 'rest' });
    expect(panel().getAttribute('data-stop')).toBe('rest');
    v.rerender({ stop: 'expanded' });
    expect(panel().getAttribute('data-stop')).toBe('expanded');
  });

  it('a Sheet with no stops carries none of it', async () => {
    render(<Sheet open onClose={() => {}} title="Plain"><p>body</p></Sheet>);
    await settle();
    expect(panel().hasAttribute('data-sheet-stops')).toBe(false);
    expect(panel().hasAttribute('data-stop')).toBe(false);
  });
});

/** How often the panel was measured (`getBoundingClientRect`) while `run` went: vaul's `onPress` measures it and the arm never does. */
const panelMeasures = (run: () => void): number => {
  const el = panel();
  const real = el.getBoundingClientRect.bind(el);
  let n = 0;
  el.getBoundingClientRect = () => { n += 1; return real(); };
  try { run(); } finally { delete (el as Partial<HTMLElement>).getBoundingClientRect; }
  return n;
};
/** The elements vaul captured the pointer on while a drag was dispatched (`sheet-handle-only.test.tsx`'s signal). */
const capturesDuring = (run: () => void): Element[] => {
  const captured: Element[] = [];
  const spy = vi.spyOn(window.HTMLElement.prototype, 'setPointerCapture').mockImplementation(function (this: Element) {
    captured.push(this);
  });
  try { run(); } finally { spy.mockRestore(); }
  return captured;
};
/** A visual viewport 300 px tall under an 800 px window: a keyboard of 500 px, as vaul's handler reads it. */
const keyboardViewport = (): EventTarget => {
  const vv = Object.assign(new EventTarget(), { height: 300, width: 390, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  return vv;
};

describe('vaul is told what the arm needs', () => {
  it('handleOnly: a drag across the body is never claimed (only the handle drags); a plain Sheet\'s panel claims it', async () => {
    const stops = stopsOf().stops;
    render(<Sheet open onClose={() => {}} title="Doc" stops={stops}><p data-testid="content">body</p></Sheet>);
    await settle();
    const claimed = capturesDuring(() => { dragBy(screen.getByTestId('content'), 120); });
    expect(claimed, 'the panel claimed a drag across its content').toEqual([]);
    cleanup();
    render(<Sheet open onClose={() => {}} title="Plain"><p data-testid="content">body</p></Sheet>);
    await settle();
    expect(capturesDuring(() => { dragBy(screen.getByTestId('content'), 120); }), 'the control: a plain panel claims it')
      .toContain(screen.getByTestId('content'));
  });

  it('repositionInputs is off: a keyboard\'s visual viewport moves nothing of the panel\'s style, which a plain Sheet\'s gets', async () => {
    setInnerHeight(800);
    const vv = keyboardViewport();
    const stops = stopsOf({ keyboardInset: 0 }).stops;
    render(<Sheet open onClose={() => {}} title="Doc" stops={stops}><input aria-label="field" /></Sheet>);
    await settle();
    screen.getByLabelText('field').focus();
    const height = panel().style.height;
    act(() => { vv.dispatchEvent(new Event('resize')); });
    expect(panel().style.bottom, 'vaul moved the panel above the keyboard').toBe('0px');
    expect(panel().style.height, 'vaul resized the panel').toBe(height);
    cleanup();
    render(<Sheet open onClose={() => {}} title="Plain"><input aria-label="field" /></Sheet>);
    await settle();
    screen.getByLabelText('field').focus();
    act(() => { vv.dispatchEvent(new Event('resize')); });
    expect(panel().style.bottom, 'the control: vaul repositions a plain Sheet').toBe('500px');
  });
});

describe('the handle is the one drag target', () => {
  it('exactly one, a real Drawer.Handle: hidden from assistive technology, not in the tab order, at least 44 px tall, touch-action none', async () => {
    await renderStops();
    expect(document.querySelectorAll('[data-vaul-handle]')).toHaveLength(1);
    const h = handle();
    expect(h.getAttribute('aria-hidden')).toBe('true');
    expect(h.hasAttribute('tabindex')).toBe(false);
    expect(h.className).toContain('touch-none');
    expect(h.className).toMatch(/h-tap/);
    expect(h.className, 'about the middle third of the panel').toMatch(/w-1\/3/);
  });

  it('the handle is above the bar and no Tab stop reaches it', async () => {
    const user = userEvent.setup();
    await renderStops();
    const stops: Element[] = [];
    for (let i = 0; i < 3; i += 1) {
      await user.tab();
      stops.push(document.activeElement!);
    }
    expect(stops).not.toContain(handle());
    expect(handle().compareDocumentPosition(screen.getByRole('button', { name: LABELS.expand }))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('a tap on the handle', () => {
  it('at rest goes to expanded, and never closes', async () => {
    const v = await renderStops({ stop: 'rest' });
    fireEvent.click(handle());
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('at expanded goes to rest, and never closes', async () => {
    const v = await renderStops({ stop: 'expanded' });
    fireEvent.click(handle());
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('rest');
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('a pointer press and release with no movement, then its click, is a tap', async () => {
    const v = await renderStops({ stop: 'rest' });
    press(handle(), 400);
    release(handle(), 400);
    fireEvent.click(handle());
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
  });

  it('a click after a movement past the tap threshold is a drag\'s end, not a tap', async () => {
    const v = await renderStops({ stop: 'rest' });
    // a small drag (under the 40 px that expands) that is still past the tap threshold: neither a tap nor an expand
    dragBy(handle(), -25);
    fireEvent.click(handle());
    expect(v.onStop).not.toHaveBeenCalled();
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('a movement under the threshold is still a tap, and the next gesture starts clean', async () => {
    const v = await renderStops({ stop: 'rest' });
    dragBy(handle(), -25);
    fireEvent.click(handle());
    expect(v.onStop).not.toHaveBeenCalled();
    press(handle(), 400);
    move(handle(), 404);
    release(handle(), 404);
    fireEvent.click(handle());
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
  });
});

describe('the arm reads the drag itself', () => {
  it('at rest an upward drag past the threshold goes to expanded on release, not before', async () => {
    const v = await renderStops({ stop: 'rest' });
    press(handle(), 400);
    move(handle(), 300);
    expect(v.onStop, 'the stop moved before the release').not.toHaveBeenCalled();
    release(handle(), 300);
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('at rest a short upward drag does nothing', async () => {
    const v = await renderStops({ stop: 'rest' });
    dragBy(handle(), -30);
    expect(v.onStop).not.toHaveBeenCalled();
  });

  it('at rest a downward drag is not the arm\'s: it goes to no stop (vaul\'s close drag is measured in Chrome)', async () => {
    const v = await renderStops({ stop: 'rest' });
    dragBy(handle(), 200);
    expect(v.onStop).not.toHaveBeenCalled();
  });

  it('at expanded a downward drag past the threshold goes to rest, and never closes', async () => {
    const v = await renderStops({ stop: 'expanded' });
    dragBy(handle(), 200);
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('rest');
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('at expanded a short downward drag, and an upward one, do nothing', async () => {
    const v = await renderStops({ stop: 'expanded' });
    dragBy(handle(), 30);
    dragBy(handle(), -200);
    expect(v.onStop).not.toHaveBeenCalled();
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('a cancelled gesture moves no stop', async () => {
    const v = await renderStops({ stop: 'rest' });
    press(handle(), 400);
    move(handle(), 300);
    fireEvent.pointerCancel(handle(), { pointerId: 1, clientX: 100, clientY: 300, isPrimary: true, pointerType: 'touch' });
    release(handle(), 300);
    expect(v.onStop).not.toHaveBeenCalled();
  });

  it('at rest vaul keeps its own press: it measures the panel and takes the pointer, which the arm never does', async () => {
    await renderStops({ stop: 'rest' });
    const captured = capturesDuring(() => {
      expect(panelMeasures(() => { press(handle(), 400); }), 'vaul\'s press did not run: a key replaced it').toBeGreaterThan(0);
    });
    expect(captured).toEqual([handle()]);
  });

  it('at expanded the arm\'s own press and move replace vaul\'s: a whole gesture never measures the panel, and the arm takes the pointer', async () => {
    await renderStops({ stop: 'expanded' });
    const captured = capturesDuring(() => {
      expect(panelMeasures(() => { dragBy(handle(), 200); }), 'vaul pressed at expanded, and could close from there').toBe(0);
    });
    expect(captured).toEqual([handle()]);
  });

  it('the stop is read from the render: vaul\'s press is replaced at expanded and comes back at rest', async () => {
    const v = await renderStops({ stop: 'rest' });
    v.rerender({ stop: 'expanded' });
    expect(panelMeasures(() => { dragBy(handle(), 10); })).toBe(0);
    v.rerender({ stop: 'rest' });
    expect(panelMeasures(() => { press(handle(), 400); })).toBeGreaterThan(0);
  });
});

describe('restAllowed false: one stop, expanded', () => {
  it('no Collapse and no Expand, only the title and Close', async () => {
    await renderStops({ stop: 'expanded', restAllowed: false });
    expect(screen.queryByRole('button', { name: LABELS.collapse })).toBeNull();
    expect(screen.queryByRole('button', { name: LABELS.expand })).toBeNull();
    expect(screen.getByRole('button', { name: LABELS.close })).toBeTruthy();
    expect(panel().getAttribute('data-stop')).toBe('expanded');
  });

  it('a handle tap does nothing, and neither does a drag up or down', async () => {
    const v = await renderStops({ stop: 'expanded', restAllowed: false });
    fireEvent.click(handle());
    dragBy(handle(), -200);
    dragBy(handle(), 200);
    expect(v.onStop).not.toHaveBeenCalled();
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('vaul keeps its press, so its close drag is the one way down', async () => {
    await renderStops({ stop: 'expanded', restAllowed: false });
    expect(panelMeasures(() => { press(handle(), 400); }), 'a key replaced vaul\'s press').toBeGreaterThan(0);
  });

  it('it is expanded even when told rest', async () => {
    await renderStops({ stop: 'rest', restAllowed: false });
    expect(panel().getAttribute('data-stop')).toBe('expanded');
  });
});

describe('the bar: the title, Expand or Collapse, Close', () => {
  it('at rest: the visible title, Expand, Close, in that order, before the body', async () => {
    const v = await renderStops({ stop: 'rest' }, 'a-doc.md');
    const title = screen.getByText('a-doc.md');
    const expand = screen.getByRole('button', { name: LABELS.expand });
    const close = screen.getByRole('button', { name: LABELS.close });
    const body = screen.getByText('body');
    const follows = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(title, expand) && follows(expand, close) && follows(close, body)).toBe(true);
    expect(screen.queryByRole('button', { name: LABELS.collapse })).toBeNull();
    expect(panel().getAttribute('aria-labelledby')).toBe(title.id);
    fireEvent.click(expand);
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
    fireEvent.click(close);
    expect(v.onClose).toHaveBeenCalledTimes(1);
  });

  it('at expanded: Collapse in Expand\'s place, calling onStop with rest', async () => {
    const v = await renderStops({ stop: 'expanded' });
    expect(screen.queryByRole('button', { name: LABELS.expand })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: LABELS.collapse }));
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('rest');
    expect(v.onClose).not.toHaveBeenCalled();
  });

  it('Tab walks Expand then Close, and nothing else is a stop in the bar', async () => {
    const user = userEvent.setup();
    await renderStops({ stop: 'rest' });
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: LABELS.expand }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: LABELS.close }));
  });

  it('each control is a tap target: the design system\'s min-h-tap', async () => {
    await renderStops({ stop: 'rest' });
    for (const name of [LABELS.expand, LABELS.close]) {
      expect(screen.getByRole('button', { name }).className, name).toContain('min-h-tap');
    }
  });

  it('uses the labels it is given', async () => {
    await renderStops({ labels: { expand: 'Larger', collapse: 'Smaller', close: 'Done' } });
    expect(screen.getByRole('button', { name: 'Larger' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });
});

// The caller's bar (native Docs reader wave 93, D-9286): the session drawer draws Expand or Collapse and Close in its own first
// row, so the arm draws no visible bar, keeps the title as the dialog's name, and drops the padding around the handle. A stops
// Sheet without the option is the one above, unchanged: the panel's and the handle's class strings and the bar are pinned here.
describe('bar: \'caller\'', () => {
  const PANEL_DEFAULT = 'rounded-t-xl bg-sheet shadow-sheet px-card pt-2 pb-[var(--safe-bottom)]';
  it('without the option, and with bar: \'sheet\', the arm draws its bar, the panel\'s top padding and the handle\'s margin', async () => {
    for (const over of [{}, { bar: 'sheet' as const }]) {
      await renderStops(over);
      expect(panel().className).toContain(PANEL_DEFAULT);
      expect(handle().className.split(' ')).toContain('mb-1');
      expect(document.querySelector('.sheet-stops-bar')).not.toBeNull();
      expect(screen.getByText('a-doc.md').className).toContain('sheet-title');
      expect(screen.getByRole('button', { name: LABELS.expand })).toBeTruthy();
      expect(screen.getByRole('button', { name: LABELS.close })).toBeTruthy();
      cleanup();
    }
  });

  it('draws no bar and no control of its own: no Expand, Collapse or Close, at either stop', async () => {
    for (const stop of ['rest', 'expanded'] as const) {
      await renderStops({ bar: 'caller', stop });
      expect(document.querySelector('.sheet-stops-bar')).toBeNull();
      for (const name of Object.values(LABELS)) expect(screen.queryByRole('button', { name }), name).toBeNull();
      expect(panel().querySelectorAll('button')).toHaveLength(0);
      cleanup();
    }
  });

  it('keeps the title as the dialog\'s name, visually hidden', async () => {
    await renderStops({ bar: 'caller' }, 'a-doc.md');
    const title = screen.getByText('a-doc.md');
    expect(panel().getAttribute('aria-labelledby')).toBe(title.id);
    expect(screen.getByRole('dialog', { name: 'a-doc.md' })).toBe(panel());
    expect(title.className.split(' ')).toContain('sr-only');
  });

  it('drops the panel\'s top padding and the handle\'s margin, and keeps the handle\'s 44 px hit area and its third', async () => {
    await renderStops({ bar: 'caller' });
    const classes = panel().className.split(' ');
    expect(classes).not.toContain('pt-2');
    expect(classes).toContain('px-card');
    const h = handle().className.split(' ');
    expect(h).not.toContain('mb-1');
    expect(h).toContain('h-tap!');
    expect(h).toContain('w-1/3!');
  });

  it('the handle still reads the stops: a tap moves the stop, and the body comes after it', async () => {
    const v = await renderStops({ bar: 'caller', stop: 'rest' });
    fireEvent.click(handle());
    expect(v.onStop).toHaveBeenCalledExactlyOnceWith('expanded');
    expect(handle().compareDocumentPosition(screen.getByText('body')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the panel is sized by height, never by transform', () => {
  it('rest is 66 % of the visible height, rounded, in px; no transform', async () => {
    setInnerHeight(801);
    await renderStops({ stop: 'rest' });
    expect(panel().style.height).toBe(`${Math.round(0.66 * 801)}px`);
    expect(panel().style.transform).toBe('');
    expect(panel().style.bottom).toBe('0px');
  });

  it('expanded is the viewport less the safe top and --sp-6', async () => {
    setInnerHeight(801);
    await renderStops({ stop: 'expanded' });
    expect(panel().style.height).toBe('calc(100dvh - var(--safe-top) - var(--sp-6) - 0px)');
    expect(panel().style.transform).toBe('');
  });

  it('the stops move the height', async () => {
    setInnerHeight(900);
    const v = await renderStops({ stop: 'rest' });
    const rest = panel().style.height;
    v.rerender({ stop: 'expanded' });
    expect(panel().style.height).not.toBe(rest);
    v.rerender({ stop: 'rest' });
    expect(panel().style.height).toBe(rest);
  });

  it('the keyboard inset lifts the bottom and shrinks both heights', async () => {
    setInnerHeight(800);
    const v = await renderStops({ stop: 'rest', keyboardInset: 300 });
    expect(panel().style.bottom).toBe('300px');
    expect(panel().style.height).toBe(`${Math.round(0.66 * 500)}px`);
    v.rerender({ stop: 'expanded', keyboardInset: 300 });
    expect(panel().style.height).toBe('calc(100dvh - var(--safe-top) - var(--sp-6) - 300px)');
    v.rerender({ stop: 'rest', keyboardInset: 0 });
    expect(panel().style.bottom).toBe('0px');
    expect(panel().style.height).toBe(`${Math.round(0.66 * 800)}px`);
  });

  // Native Docs reader wave 122: the arm provides its rest body's height once, so the Docs drawer's open Page details reads it
  // instead of deriving the rest stop again in its stylesheet.
  it('with the caller\'s bar the panel provides its body\'s height at rest, at both stops, keyboard inset included', async () => {
    setInnerHeight(800);
    const v = await renderStops({ bar: 'caller', stop: 'rest' });
    const restBody = (px: number): string => `calc(${px}px - var(--tap-min) - var(--safe-bottom, 0px))`;
    expect(panel().style.getPropertyValue('--sheet-rest-body')).toBe(restBody(Math.round(0.66 * 800)));
    v.rerender({ stop: 'expanded' });
    expect(panel().style.getPropertyValue('--sheet-rest-body'), 'expanded, still the rest stop\'s').toBe(restBody(Math.round(0.66 * 800)));
    v.rerender({ stop: 'rest', keyboardInset: 300 });
    expect(panel().style.getPropertyValue('--sheet-rest-body')).toBe(restBody(Math.round(0.66 * 500)));
  });

  it('under its own bar the panel provides no rest body height (the bar\'s height is its words\')', async () => {
    setInnerHeight(800);
    await renderStops({ stop: 'rest' });
    expect(panel().style.getPropertyValue('--sheet-rest-body')).toBe('');
  });

  it('follows the window\'s resize while open', async () => {
    setInnerHeight(800);
    await renderStops({ stop: 'rest' });
    expect(panel().style.height).toBe(`${Math.round(0.66 * 800)}px`);
    setInnerHeight(500);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(panel().style.height).toBe(`${Math.round(0.66 * 500)}px`);
  });

  it('follows the visual viewport\'s resize while open', async () => {
    const vv = new EventTarget();
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    setInnerHeight(800);
    await renderStops({ stop: 'rest' });
    setInnerHeight(600);
    act(() => { vv.dispatchEvent(new Event('resize')); });
    expect(panel().style.height).toBe(`${Math.round(0.66 * 600)}px`);
  });

  it('overscroll is contained on the body and the handle; the bottom padding is the safe area', async () => {
    await renderStops();
    expect(document.querySelector('.sheet-body')!.className).toContain('overscroll-contain');
    expect(handle().className).toContain('overscroll-contain');
    expect(panel().className).toContain('pb-[var(--safe-bottom)]');
  });

  it('the height transition is on the panel, important, and lists transform too (vaul\'s inline transition replaces a plain one)', async () => {
    await renderStops();
    expect(panel().className).toContain('[transition-property:transform,height]!');
  });
});

describe('the body during a handle gesture (a frame there would swallow the pointer)', () => {
  const body = (): HTMLElement => document.querySelector<HTMLElement>('.sheet-body')!;

  it('is out of the hit test from the press to the release, and back in after', async () => {
    await renderStops({ stop: 'expanded' });
    expect(body().style.pointerEvents).toBe('');
    fireEvent.pointerDown(handle(), { clientY: 100, pointerId: 1, button: 0 });
    expect(body().style.pointerEvents).toBe('none');
    fireEvent.pointerMove(handle(), { clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(handle(), { clientY: 200, pointerId: 1 });
    expect(body().style.pointerEvents).toBe('');
  });

  it('is back in the hit test after a cancel, and after a lost capture with no release', async () => {
    await renderStops();
    fireEvent.pointerDown(handle(), { clientY: 300, pointerId: 1, button: 0 });
    expect(body().style.pointerEvents).toBe('none');
    fireEvent.pointerCancel(handle(), { pointerId: 1 });
    expect(body().style.pointerEvents).toBe('');
    fireEvent.pointerDown(handle(), { clientY: 300, pointerId: 2, button: 0 });
    expect(body().style.pointerEvents).toBe('none');
    fireEvent(handle(), new Event('lostpointercapture', { bubbles: true }));
    expect(body().style.pointerEvents).toBe('');
  });
});

/** An opener outside the React tree, focused before the sheet opens, and a second element to hand focus to. */
const outside = (): { opener: HTMLButtonElement; target: HTMLButtonElement } => {
  const opener = document.createElement('button');
  opener.textContent = 'opener';
  const target = document.createElement('button');
  target.textContent = 'target';
  document.body.append(opener, target);
  opener.focus();
  return { opener, target };
};

function Toggle({ stops }: { stops: Stops }): ReactNode {
  const [open, setOpen] = useState(true);
  return <Sheet open={open} onClose={() => { setOpen(false); }} title="Doc" stops={stops}><p>body</p></Sheet>;
}

describe('focus at close', () => {
  const coarse = (): void => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }) as unknown as MediaQueryList);
  };

  it('a connected element the caller answers takes the focus', async () => {
    const { target } = outside();
    render(<Toggle stops={stopsOf({ returnFocus: () => target }).stops} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(document.activeElement).toBe(target);
  });

  it('null is the Sheet\'s default: the element active at open', async () => {
    const { opener } = outside();
    render(<Toggle stops={stopsOf({ returnFocus: () => null }).stops} />);
    await settle();
    expect(document.activeElement).not.toBe(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it('\'nothing\' gives no focus back, not even to the opener', async () => {
    const { opener, target } = outside();
    render(<Toggle stops={stopsOf({ returnFocus: () => 'nothing' }).stops} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(document.activeElement).not.toBe(opener);
    expect(document.activeElement).not.toBe(target);
  });

  it('an element that has left the document is no target: the default stands', async () => {
    const { opener, target } = outside();
    render(<Toggle stops={stopsOf({ returnFocus: () => target }).stops} />);
    await settle();
    target.remove();
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it('a text field the caller answers is kept off a phone\'s keyboard: no focus on a coarse pointer', async () => {
    const { opener } = outside();
    const field = document.createElement('input');
    field.type = 'text';
    document.body.append(field);
    render(<Toggle stops={stopsOf({ returnFocus: () => field }).stops} />);
    await settle();
    coarse();
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(document.activeElement).not.toBe(field);
    expect(document.activeElement).not.toBe(opener);
  });

  it('every focus it moves passes preventScroll', async () => {
    const { target } = outside();
    render(<Toggle stops={stopsOf({ returnFocus: () => target }).stops} />);
    await settle();
    const spy = vi.spyOn(target, 'focus');
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await settle();
    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe('focus at the unmount of an open Sheet (no close first)', () => {
  const openSheet = async (stops: Stops): Promise<{ unmount: () => void; opener: HTMLElement }> => {
    const { opener } = outside();
    const view = render(<Sheet open onClose={() => {}} title="Doc" stops={stops}><p>body</p></Sheet>);
    await settle();
    return { unmount: view.unmount, opener };
  };

  it('a connected element the caller answers takes the focus', async () => {
    const target = document.createElement('button');
    document.body.append(target);
    const { unmount } = await openSheet(stopsOf({ returnFocus: () => target }).stops);
    unmount();
    expect(document.activeElement).toBe(target);
  });

  it('null is the default: the element active at open', async () => {
    const { unmount, opener } = await openSheet(stopsOf({ returnFocus: () => null }).stops);
    unmount();
    expect(document.activeElement).toBe(opener);
  });

  it('\'nothing\' gives none back', async () => {
    const { unmount, opener } = await openSheet(stopsOf({ returnFocus: () => 'nothing' }).stops);
    unmount();
    expect(document.activeElement).not.toBe(opener);
  });

  it('is read at that moment: a function that answered an element at open and \'nothing\' by the unmount gives none back', async () => {
    const holder: { answer: HTMLElement | 'nothing' } = { answer: document.createElement('button') };
    document.body.append(holder.answer as HTMLElement);
    const earlier = holder.answer as HTMLElement;
    const { unmount, opener } = await openSheet(stopsOf({ returnFocus: () => holder.answer }).stops);
    holder.answer = 'nothing';
    unmount();
    expect(document.activeElement).not.toBe(earlier);
    expect(document.activeElement).not.toBe(opener);
  });

  it('is read from the LAST render, not the one that opened: a rerender with a new function is the one asked', async () => {
    const { opener, target } = outside();
    const first = stopsOf({ returnFocus: () => target }).stops;
    const view = render(<Sheet open onClose={() => {}} title="Doc" stops={first}><p>body</p></Sheet>);
    await settle();
    view.rerender(<Sheet open onClose={() => {}} title="Doc" stops={{ ...first, returnFocus: () => 'nothing' }}><p>body</p></Sheet>);
    view.unmount();
    expect(document.activeElement).not.toBe(target);
    expect(document.activeElement).not.toBe(opener);
  });
});

// Over an open sheet (D-9224, `sheet-stacked-focus.test.tsx`'s shapes): the open sheet's trap stays live until the new
// dialog's focus scope is on Radix's stack, so the hook moves the focus at the panel's open autofocus event, not at its
// ref. The stops arm takes that timing as the plain Sheet does: the drawer opens over a sheet, and a sheet opens over it.
const plainOver = (shape: 'inside' | 'beside'): (() => ReactNode) => function PlainUnderStops(): ReactNode {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  const drawer = <Sheet open={b} onClose={() => setB(false)} title="B" stops={stopsOf().stops}><button type="button">In B</button></Sheet>;
  return (
    <main>
      <button type="button" onClick={() => setA(true)}>Open A</button>
      <Sheet open={a} onClose={() => setA(false)} title="A">
        <button type="button" onClick={() => setB(true)}>Open B</button>
        {shape === 'inside' ? drawer : null}
      </Sheet>
      {shape === 'beside' ? drawer : null}
    </main>
  );
};
const stopsUnder = (shape: 'inside' | 'beside'): (() => ReactNode) => function StopsUnderPlain(): ReactNode {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  const sheet = <Sheet open={b} onClose={() => setB(false)} title="B"><button type="button">In B</button></Sheet>;
  return (
    <main>
      <button type="button" onClick={() => setA(true)}>Open A</button>
      <Sheet open={a} onClose={() => setA(false)} title="A" stops={stopsOf().stops}>
        <button type="button" onClick={() => setB(true)}>Open B</button>
        {shape === 'inside' ? sheet : null}
      </Sheet>
      {shape === 'beside' ? sheet : null}
    </main>
  );
};
/** Open A, then B from the button in A, with the focus on that button as a tap leaves it. */
const openBoth = async (): Promise<{ openB: HTMLElement; b: HTMLElement; refocused: () => number }> => {
  act(() => { screen.getByRole('button', { name: 'Open A' }).focus(); });
  fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
  await settle();
  const openB = screen.getByRole('button', { name: 'Open B' });
  act(() => { openB.focus(); });
  let count = 0;
  openB.addEventListener('focus', () => { count += 1; });
  fireEvent.click(openB);
  await settle();
  return { openB, b: screen.getByRole('dialog', { name: 'B' }), refocused: () => count };
};

describe('over an open sheet (D-9224)', () => {
  for (const shape of ['inside', 'beside'] as const) {
    it(`a stops sheet opened over an open sheet (${shape} it) takes the focus and keeps it, and the opener is not focused again`, async () => {
      const Shape = plainOver(shape);
      render(<Shape />);
      const { b, refocused } = await openBoth();
      expect(b.contains(document.activeElement), 'the focus is in the stops sheet on top').toBe(true);
      await settle();
      expect(b.contains(document.activeElement), 'and stays there').toBe(true);
      expect(refocused(), 'the opener took the focus again').toBe(0);
    });
    it(`a sheet opened over an open stops sheet (${shape} it) takes the focus, and closing it gives the focus back into the stops sheet`, async () => {
      const Shape = stopsUnder(shape);
      render(<Shape />);
      const { openB, b } = await openBoth();
      expect(b.contains(document.activeElement), 'the focus is in the sheet on top').toBe(true);
      fireEvent.keyDown(b, { key: 'Escape' });
      await settle();
      expect(screen.queryByRole('dialog', { name: 'B' })).toBeNull();
      expect(document.activeElement).toBe(openB);
      expect(screen.getByRole('dialog', { name: 'A' }).contains(document.activeElement)).toBe(true);
    });
  }
});
