// The handle above the composer on a phone (session overview card, plan wave C, task C1; spec 2026-11-29 §2.2: "a handle
// at the foot of the session screen, above the composer. A tap on it, or a pull up, opens the card as a sheet"). The whole
// App, as `overview-card.test.tsx` renders it, so the session screen, the command layer and the card are the real ones; the
// window's width is a `matchMedia` stand-in that tells its listeners when it changes, so a phone can become a desk live.
//
// RED FIRST, and what each case catches:
//   the handle at a desk, or missing on a phone, or not a named door that says its state ... "a phone places the handle…"
//   the handle out of its keyed place (the strips' last row) .............................. "a phone places the handle…"
//   the composer remounted as the handle comes and goes .................................... "…the composer keeps its node…"
//   a sheet re-entered open (written after the code; its mutant stands in for the red) ..... "an open sheet comes back closed…"
//   a tap that does not open ................................................................ "a tap on the handle opens…"
//   a pull's threshold off, a pull that does not capture the pointer, a pull down opening,
//   or the click a pull ends with closing the sheet again ................................. "a pull up of 32 px opens…"
//   the header's Overview button drawn on a phone as well .................................. "…no header button on a phone"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: Record<string, unknown>) => {
      React.useImperativeHandle(props.ref as React.Ref<unknown>, () => ({ scrollToIndex: () => {} }));
      const count = props.totalCount as number;
      const content = props.itemContent as (i: number) => React.ReactNode;
      const keyOf = props.computeItemKey as (i: number) => string | number;
      return React.createElement(
        'div',
        { 'data-testid': 'virtuoso' },
        Array.from({ length: count }, (_, i) => React.createElement('div', { key: keyOf(i), 'data-index': i }, content(i))),
      );
    },
  };
});

const { App } = await import('../src/app');
const { navigate } = await import('../src/lib/router');
const { initSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');
const { getSessionStore } = await import('../src/stores/session');
const { OVERVIEW_ID } = await import('../src/inspector/overviewTarget');
const { PULL_OPEN_PX } = await import('../src/inspector/overviewPlacement');

/** The window's width, and every listener of a query on it, so a change is heard as a browser's would be. */
let width = 390;
type Heard = (e: { matches: boolean; media: string }) => void;
const listeners = new Map<Heard, string>();
function answer(q: string): boolean {
  const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
  const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
  return (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && !q.includes('pointer: coarse');
}
function stubMedia(): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() { return answer(q); }, media: q, onchange: null,
    addEventListener: (_: string, fn: Heard) => { listeners.set(fn, q); },
    removeEventListener: (_: string, fn: Heard) => { listeners.delete(fn); },
    addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
}
function resizeWindow(w: number): void {
  width = w;
  act(() => { for (const [fn, q] of [...listeners]) fn({ matches: answer(q), media: q }); });
}

/** A WebSocket that never connects. */
class QuietSocket extends EventTarget {
  readyState = 0;
  binaryType = 'blob';
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  send(): void {}
  close(): void { this.readyState = 3; }
}

const ID = 'lane-a-project-a-quiet-basin';
const row = (id: string): FleetSession => fleetSession({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'ws-a', model: 'model-x', effort: 'high',
});

const HANDLE = '.chat .overview-handle';
const handle = (): HTMLElement | null => document.querySelector<HTMLElement>(HANDLE);
const sheet = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Overview' });

function open(w: number): void {
  width = w;
  act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID)] }));
  navigate(`/s/${ID}`);
  render(<App />);
  act(() => { getSessionStore(ID).setState({ uuid: 'u1', status: 'idle', events: [] }); });
}

// THE LAZY SCREENS, LOADED ONCE (console speed C1), as `overview-card.test.tsx` loads them.
beforeAll(async () => {
  vi.stubGlobal('WebSocket', QuietSocket);
  stubMedia();
  const quiet = [vi.spyOn(console, 'error').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];
  act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID)] }));
  navigate(`/s/${ID}`);
  render(<App />);
  await waitFor(() => expect(document.querySelector('.shell-detail p.shell-placeholder-copy[role="status"]')).toBeNull(),
    { timeout: 15_000 });
  cleanup();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  for (const q of quiet) q.mockRestore();
  vi.unstubAllGlobals();
}, 60_000);

let captured: number[] = [];
beforeEach(() => {
  localStorage.clear();
  initSkin();
  listeners.clear();
  stubMedia();
  vi.stubGlobal('WebSocket', QuietSocket);
  // jsdom has no pointer capture; the handle's call is recorded here.
  captured = [];
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true, value(this: HTMLElement, id: number) { captured.push(id); },
  });
  Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { configurable: true, value() {} });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  localStorage.clear();
});

afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
  Reflect.deleteProperty(HTMLElement.prototype, 'releasePointerCapture');
});

describe('the handle (C1)', () => {
  it('a phone places the handle above the composer, a door named Overview that says its state; a desk places none, and no header button on a phone', () => {
    open(390);
    const h = handle();
    expect(h, 'a handle on a phone').not.toBeNull();
    expect(h!.tagName).toBe('BUTTON');
    expect(h!.getAttribute('aria-label')).toBe('Overview');
    expect(h!.getAttribute('aria-expanded')).toBe('false');
    expect(h!.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
    expect(h!.getAttribute('data-command')).toBe('toggle-overview');
    expect(h!.getAttribute('title')).toBe('Show the overview');
    // Its keyed place: the strips' last row (the coordinator's ruling on a short phone), so the strips' shrink and scroll
    // covers it, and the strips are the composer's neighbour.
    expect(h!.parentElement?.classList.contains('chat-strips'), 'inside the strips').toBe(true);
    expect(h!.nextElementSibling, 'their last row').toBeNull();
    expect(h!.parentElement!.nextElementSibling?.classList.contains('composer-measure'), 'right above the composer').toBe(true);
    expect(document.querySelectorAll("[data-command='toggle-overview']"), 'the handle is the one door on a phone').toHaveLength(1);
    expect(document.querySelector(".chat-head [data-command='toggle-overview']"), 'no header button').toBeNull();
    cleanup();
    for (const w of [900, 1280, 1920]) {
      open(w);
      expect(handle(), `no handle at ${w}`).toBeNull();
      cleanup();
    }
  });

  it('the composer keeps its node and its text as the handle comes and goes', () => {
    open(390);
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'a draft' } });
    resizeWindow(1280);
    expect(handle(), 'gone at a desk').toBeNull();
    expect(screen.getByRole('textbox', { name: 'Message' }), 'the same node').toBe(box);
    resizeWindow(390);
    expect(handle(), 'back on a phone').not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Message' }), 'the same node again').toBe(box);
    expect(box.value).toBe('a draft');
  });

  it('an open sheet comes back closed after the window widens to a desk and narrows again', () => {
    open(390);
    act(() => { fireEvent.click(handle()!); });
    expect(sheet()).not.toBeNull();
    resizeWindow(1280);
    expect(sheet(), 'no sheet at a desk').toBeNull();
    resizeWindow(390);
    expect(sheet(), 'closed on entry, as the float').toBeNull();
    expect(handle()!.getAttribute('aria-expanded')).toBe('false');
  });

  it('a tap on the handle opens the sheet', () => {
    open(390);
    expect(sheet()).toBeNull();
    act(() => { fireEvent.click(handle()!); });
    expect(sheet(), 'the sheet is open').not.toBeNull();
    expect(handle()!.getAttribute('aria-expanded')).toBe('true');
    expect(handle()!.getAttribute('title')).toBe('Hide the overview');
  });

  it(`a pull up of ${PULL_OPEN_PX} px opens the sheet, with the pointer captured; ${PULL_OPEN_PX - 1} px or a pull down does not, and the click the pull ends with leaves it open`, () => {
    open(390);
    const h = handle()!;
    const y = 700;
    // A pull down, then a pull up one short: closed.
    fireEvent.pointerDown(h, { pointerId: 7, clientY: y });
    expect(captured, 'the pointer is captured on the press').toEqual([7]);
    fireEvent.pointerMove(h, { pointerId: 7, clientY: y + 80 });
    fireEvent.pointerMove(h, { pointerId: 7, clientY: y - (PULL_OPEN_PX - 1) });
    expect(sheet(), `${PULL_OPEN_PX - 1} px up`).toBeNull();
    // The threshold: open.
    act(() => { fireEvent.pointerMove(h, { pointerId: 7, clientY: y - PULL_OPEN_PX }); });
    expect(sheet(), `${PULL_OPEN_PX} px up`).not.toBeNull();
    // Further moves and the release's click do not toggle it again.
    act(() => { fireEvent.pointerMove(h, { pointerId: 7, clientY: y - 200 }); });
    act(() => { fireEvent.pointerUp(h, { pointerId: 7, clientY: y - 200 }); });
    act(() => { fireEvent.click(h); });
    expect(sheet(), 'still open after the pull ends').not.toBeNull();
  });

  it('a pull down from the closed handle opens nothing, and a short press is a tap', () => {
    open(390);
    const h = handle()!;
    fireEvent.pointerDown(h, { pointerId: 3, clientY: 500 });
    fireEvent.pointerMove(h, { pointerId: 3, clientY: 500 + PULL_OPEN_PX * 3 });
    fireEvent.pointerUp(h, { pointerId: 3, clientY: 500 + PULL_OPEN_PX * 3 });
    expect(sheet(), 'a pull down').toBeNull();
    // The next press is a plain tap: its click opens.
    fireEvent.pointerDown(h, { pointerId: 4, clientY: 500 });
    fireEvent.pointerUp(h, { pointerId: 4, clientY: 502 });
    act(() => { fireEvent.click(h); });
    expect(sheet(), 'a tap').not.toBeNull();
  });
});
