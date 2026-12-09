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
// Fix round 1 (review 4523), each red against the round's code before its fix:
//   a pull's mark left set after a finger's release, swallowing the next activation ........ "after a finger's pull…"
//   a pull not tied to its pointer: a second finger, a right press, a cancel ............... "a pull is the primary pointer's…"
//   the focus left on the body when a desk takes the handle or the open sheet away ......... "widening to a desk…"
//   `i` announced on the open sheet's handle, or not on the closed one; the card's name
//   pointing elsewhere than the float's button does ......................................... "the closed handle announces i…"
// Wave D (review 4536's carries), red on main where said; the rest are held by the review's mutants:
//   a widening that moves a focus that was never on the card (red on main: the body) ...... "widening … or on nothing…"
//   the move made over a focus the reader put elsewhere meanwhile (the body check) ......... "a focus the reader puts…"
//   a move left over after crossing back (the timer's cleanup) ............................. "crossing back to the phone…"
//   a narrowing that drops a focus on the header's button or the float (red on main) ....... "narrowing a desk to a phone…"
//   a pull ended by a cancel that keeps its mark (up-only clearing) ......................... "a pull that opened … cancel…"
//   a lost pointer capture that leaves the pull running (red on main) ...................... "a lost pointer capture…"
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
const headerButton = (): HTMLElement | null => document.querySelector<HTMLElement>(".chat-head [data-command='toggle-overview']");

/** A finger's or a mouse's pointer events on `el`: the primary pointer, main button, unless `init` says otherwise (jsdom's
 *  `PointerEvent` is not primary by default, a browser's first pointer is). */
const P = { isPrimary: true, button: 0 };
const down = (el: HTMLElement, init: Record<string, unknown>): boolean => fireEvent.pointerDown(el, { ...P, ...init });
const move = (el: HTMLElement, init: Record<string, unknown>): boolean => fireEvent.pointerMove(el, { ...P, ...init });
const up = (el: HTMLElement, init: Record<string, unknown>): boolean => fireEvent.pointerUp(el, { ...P, ...init });
/** Let the task a release came in end, as a browser does before the next key press. */
const nextTask = (): Promise<void> => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });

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
    down(h, { pointerId: 7, clientY: y });
    expect(captured, 'the pointer is captured on the press').toEqual([7]);
    move(h, { pointerId: 7, clientY: y + 80 });
    move(h, { pointerId: 7, clientY: y - (PULL_OPEN_PX - 1) });
    expect(sheet(), `${PULL_OPEN_PX - 1} px up`).toBeNull();
    // The threshold: open.
    act(() => { move(h, { pointerId: 7, clientY: y - PULL_OPEN_PX }); });
    expect(sheet(), `${PULL_OPEN_PX} px up`).not.toBeNull();
    // Further moves and the click a mouse's release brings, in the release's task, do not toggle it again.
    act(() => { move(h, { pointerId: 7, clientY: y - 200 }); });
    act(() => { up(h, { pointerId: 7, clientY: y - 200 }); });
    act(() => { fireEvent.click(h, { detail: 1 }); });
    expect(sheet(), 'still open after the pull ends').not.toBeNull();
  });

  it('a pull down from the closed handle opens nothing, and a short press is a tap', () => {
    open(390);
    const h = handle()!;
    down(h, { pointerId: 3, clientY: 500 });
    move(h, { pointerId: 3, clientY: 500 + PULL_OPEN_PX * 3 });
    up(h, { pointerId: 3, clientY: 500 + PULL_OPEN_PX * 3 });
    expect(sheet(), 'a pull down').toBeNull();
    // The next press is a plain tap: its click opens.
    down(h, { pointerId: 4, clientY: 500 });
    up(h, { pointerId: 4, clientY: 502 });
    act(() => { fireEvent.click(h, { detail: 1 }); });
    expect(sheet(), 'a tap').not.toBeNull();
  });

  it("after a finger's pull opens the sheet and Escape closes it, the next activation of the handle opens it at once", async () => {
    open(390);
    const h = handle()!;
    // A finger's pull past the slop: no click follows its release.
    down(h, { pointerId: 9, clientY: 700 });
    act(() => { move(h, { pointerId: 9, clientY: 700 - PULL_OPEN_PX - 28 }); });
    act(() => { up(h, { pointerId: 9, clientY: 700 - PULL_OPEN_PX - 28 }); });
    expect(sheet(), 'the pull opened it').not.toBeNull();
    await nextTask();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(sheet(), 'Escape closed it').toBeNull();
    expect(document.activeElement, 'focus on the foot handle').toBe(handle());
    // Enter or Space on a button is a click with no press before it (detail 0): the first one opens.
    act(() => { fireEvent.click(handle()!, { detail: 0 }); });
    expect(sheet(), 'the first activation opens it').not.toBeNull();
  });

  it("a pull is the primary pointer's, pressed with the main button: a second finger, a right press and a cancel start, move and end nothing", () => {
    open(390);
    const h = handle()!;
    // A second finger lands below the first, pulls up past the threshold from its own press and from the first finger's,
    // and lifts: nothing opens, and the first finger's pull still stands.
    down(h, { pointerId: 1, clientY: 700 });
    down(h, { pointerId: 2, isPrimary: false, clientY: 760 });
    move(h, { pointerId: 2, isPrimary: false, clientY: 700 - PULL_OPEN_PX });
    expect(sheet(), "the second finger's pull").toBeNull();
    up(h, { pointerId: 2, isPrimary: false, clientY: 700 - PULL_OPEN_PX });
    expect(captured, "only the first finger's pointer is captured").toEqual([1]);
    act(() => { move(h, { pointerId: 1, clientY: 700 - PULL_OPEN_PX }); });
    expect(sheet(), "the first finger's pull opens it").not.toBeNull();
    act(() => { up(h, { pointerId: 1, clientY: 700 - PULL_OPEN_PX }); });
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(sheet()).toBeNull();
    // A right press (a mouse in a narrow window) starts no pull.
    down(h, { pointerId: 5, button: 2, clientY: 700 });
    move(h, { pointerId: 5, button: 2, clientY: 600 });
    expect(sheet(), 'a right press').toBeNull();
    up(h, { pointerId: 5, button: 2, clientY: 600 });
    // A cancelled pointer (the browser took the gesture) ends its pull: a later move of the same id opens nothing.
    down(h, { pointerId: 6, clientY: 700 });
    fireEvent.pointerCancel(h, { ...P, pointerId: 6, clientY: 700 });
    move(h, { pointerId: 6, clientY: 600 });
    expect(sheet(), 'after a cancel').toBeNull();
  });

  it('the closed handle announces i and the open sheet\'s handle does not; the card\'s name points as the float\'s button does', () => {
    open(390);
    expect(handle()!.getAttribute('aria-keyshortcuts'), 'the closed handle').toBe('i');
    // Closed, the card is not in the document: tolerated beside aria-expanded="false", as the float's button.
    expect(handle()!.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
    expect(document.getElementById(OVERVIEW_ID), 'no card while closed').toBeNull();
    act(() => { fireEvent.click(handle()!); });
    const inner = sheet()!.querySelector<HTMLElement>('.overview-handle')!;
    expect(inner.hasAttribute('aria-keyshortcuts'), "the open sheet's handle: i does nothing under it").toBe(false);
    expect(handle()!.hasAttribute('aria-keyshortcuts'), 'the foot handle while the sheet is open').toBe(false);
    // Open, both name the card, and it is the sheet's.
    for (const h of [inner, handle()!]) expect(h.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
    expect(sheet()!.contains(document.getElementById(OVERVIEW_ID)), "the sheet's card").toBe(true);
    cleanup();
    // The float's button at a desk, closed: the same rule.
    open(1280);
    expect(headerButton(), "the header's button at a desk").not.toBeNull();
    expect(headerButton()!.getAttribute('aria-expanded')).toBe('false');
    expect(headerButton()!.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
    expect(document.getElementById(OVERVIEW_ID), 'no floating card while closed').toBeNull();
  });

  for (const state of ['open', 'closed'] as const) {
    it(`widening to a desk with the sheet ${state} and the focus in it puts the focus on the Overview button, never the body`, async () => {
      open(390);
      await nextTask(); // the arrival's own focus (the composer's, on a session switch) settles first
      if (state === 'open') {
        act(() => { fireEvent.click(handle()!); });
        const inner = sheet()!.querySelector<HTMLElement>('.overview-handle')!;
        act(() => { inner.focus(); });
        expect(document.activeElement, "focus on the sheet's handle").toBe(inner);
      } else {
        act(() => { handle()!.focus(); });
        expect(document.activeElement, 'focus on the foot handle').toBe(handle());
      }
      resizeWindow(1280);
      expect(sheet(), 'no sheet at a desk').toBeNull();
      await nextTask();
      expect(headerButton(), "the header's button").not.toBeNull();
      expect(document.activeElement, 'the Overview button, never the body').toBe(headerButton());
    });
  }
});

// Review 4536's carries on the phone (wave D, ticket overview-card-phone-review-4536-carries).
describe('the crossings and the pull, carried (D0)', () => {
  const composer = (): HTMLTextAreaElement => document.querySelector<HTMLTextAreaElement>('.chat textarea')!;
  const blur = (): void => { act(() => { (document.activeElement as HTMLElement | null)?.blur(); }); };

  it('widening to a desk with the focus in the composer, or on nothing, leaves it where it was', async () => {
    open(390);
    await nextTask();
    act(() => { composer().focus(); });
    resizeWindow(1280);
    await nextTask();
    expect(document.activeElement, 'the composer keeps the focus').toBe(composer());
    resizeWindow(390);
    await nextTask();
    blur();
    expect(document.activeElement, 'nothing focused').toBe(document.body);
    resizeWindow(1280);
    await nextTask();
    expect(headerButton(), "the header's button").not.toBeNull();
    expect(document.activeElement, 'a focus on nothing is not moved to the button').toBe(document.body);
  });

  it('a focus the reader puts somewhere before the crossing settles stays there', async () => {
    open(390);
    await nextTask();
    act(() => { handle()!.focus(); });
    resizeWindow(1280);
    act(() => { composer().focus(); });
    await nextTask();
    expect(document.activeElement, 'the composer, never taken back to the button').toBe(composer());
  });

  it('crossing back to the phone before the move happens cancels it', async () => {
    open(390);
    await nextTask();
    act(() => { handle()!.focus(); });
    resizeWindow(1280);
    resizeWindow(390);
    await nextTask();
    expect(handle(), 'the foot handle again').not.toBeNull();
    expect(document.activeElement, 'no move left over from the first crossing').toBe(document.body);
  });

  for (const where of ['the header\'s Overview button', 'the open float'] as const) {
    it(`narrowing a desk to a phone with the focus on ${where} puts it on the foot handle`, async () => {
      open(1280);
      await nextTask();
      act(() => { fireEvent.click(headerButton()!); });
      if (where === 'the open float') {
        const card = document.getElementById(OVERVIEW_ID)!;
        expect(card.getAttribute('data-placement'), 'the float').toBe('float');
        const control = card.querySelector<HTMLElement>('button')!;
        act(() => { control.focus(); });
        expect(card.contains(document.activeElement), 'focus inside the float').toBe(true);
      } else {
        act(() => { headerButton()!.focus(); });
        expect(document.activeElement).toBe(headerButton());
      }
      resizeWindow(390);
      expect(headerButton(), 'no header button on a phone').toBeNull();
      await nextTask();
      expect(document.activeElement, 'the foot handle, never the body').toBe(handle());
    });
  }

  it('narrowing a desk to a phone with the focus in the composer leaves it there', async () => {
    open(1280);
    await nextTask();
    act(() => { composer().focus(); });
    resizeWindow(390);
    await nextTask();
    expect(document.activeElement).toBe(composer());
  });

  it('a pull that opened the sheet and ends in a cancel clears its mark: the next activation is not swallowed', async () => {
    open(390);
    const h = handle()!;
    down(h, { pointerId: 9, clientY: 700 });
    act(() => { move(h, { pointerId: 9, clientY: 700 - PULL_OPEN_PX - 8 }); });
    expect(sheet(), 'the pull opened it').not.toBeNull();
    act(() => { fireEvent.pointerCancel(h, { ...P, pointerId: 9, clientY: 700 - PULL_OPEN_PX - 8 }); });
    await nextTask();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(sheet(), 'Escape closed it').toBeNull();
    act(() => { fireEvent.click(handle()!, { detail: 0 }); });
    expect(sheet(), 'the first activation opens it').not.toBeNull();
  });

  it('a lost pointer capture ends the pull as a cancel does: a later move of that pointer opens nothing', () => {
    open(390);
    const h = handle()!;
    down(h, { pointerId: 4, clientY: 700 });
    fireEvent.lostPointerCapture(h, { ...P, pointerId: 4, clientY: 700 });
    act(() => { move(h, { pointerId: 4, clientY: 700 - PULL_OPEN_PX - 8 }); });
    expect(sheet(), 'after the capture was lost').toBeNull();
  });
});
