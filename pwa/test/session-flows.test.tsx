// The session's flows, lifted above its chrome (W2 Task S2d, D-5466).
//
// The session's sheets (the ⋯ menu until desktop polish wave 232, and the PR sheet) are `SessionFlows`' or the screen's,
// hosted by `SessionScreen`; the desktop Escape interrupt is
// `useEscapeInterrupt`, called once by `SessionScreen`. So a skin switch that replaces the session's chrome keeps an
// open sheet, a skin whose chrome is not `SessionHeader` still interrupts on Escape, and neither holds behaviour.
//
// "The chrome" here is `SessionHeader`, mocked to render either the real header or nothing, so a case can unmount
// it under a mounted `SessionScreen` exactly as a skin switch to another chrome would.
//
// RED FIRST, measured on the task's base (origin/main 3cbc76c7d): the suite did not compile there (no
// `SessionFlows`, no `useEscapeInterrupt`). With the imports stubbed to the base's shape, every case was red: the
// menu and the PR sheet unmounted with the header, and with no header mounted Escape interrupted nothing.
//
// MUTATION TABLE (plan Task S2d Step 3; RUN, each mutant applied to a git-archive copy, this suite run alone):
//   the Escape effect left inside SessionHeader ........ "Escape interrupts a busy turn with no SessionHeader mounted"
//   menuOpen moved back into SessionHeader ............. "the ⋯ menu stays open when the header unmounts" (that case
//                                                         is the swap sheet's since wave 232, when the menu went)
//   the open-dialog guard dropped from the hook ........ "Escape does nothing while a dialog is open…"
//   a menu item with its own onClick ................... "every ⋯ menu item carries data-command…" (every act's
//                                                         control since wave 232)
//   (extra) the target's run-time gate re-check dropped . "a command run from a stale list still meets the gate…"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { Sheet } from '@overlord/ui';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';

const chrome = vi.hoisted(() => ({ mounted: true }));

vi.mock('../src/session/SessionHeader', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/session/SessionHeader')>();
  return {
    ...real,
    SessionHeader: (p: Parameters<typeof real.SessionHeader>[0]) =>
      (chrome.mounted ? createElement(real.SessionHeader, p) : null),
  };
});

const { api } = await import('../src/lib/api');
const { CommandLayer } = await import('../src/command/CommandLayer');
const { baseCommands } = await import('../src/command/commands');
const { DOOR_EVENT } = await import('../src/command/door');
const { SessionScreen } = await import('../src/screens/SessionScreen');
const { useSessionCommandTarget } = await import('../src/session/SessionFlows');
const { sessionMenu } = await import('../src/session/sessionMenu');
const { createFleetStore } = await import('../src/stores/fleet');
const { createSessionStore } = await import('../src/stores/session');

const ID = 'project-a-quiet-basin';
const S: FleetSession = fleetSession({ id: ID, project: 'project-a', workspace: 'quiet-basin', branch: 'ws/quiet-basin' });

const stubPointer = (fine: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('pointer: fine') ? fine : false,
    media: q, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, onchange: null,
    dispatchEvent: () => false,
  }));
};

const fakeSocket = (): WebSocket =>
  ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;

/** `SessionScreen` with the command layer beside it, as `app.tsx` mounts them; `rerender` swaps the chrome. */
function mount(status: 'idle' | 'busy' = 'idle', extra: ReactNode = null): { rerender: (extra?: ReactNode) => void } {
  const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
  const fleet = createFleetStore({ makeSocket: fakeSocket });
  act(() => { fleet.setState({ sessions: [{ ...S, status }], conn: 'open' }); });
  const tree = (more: ReactNode): ReactNode => (
    <>
      <CommandLayer openNewSession={() => {}} />
      <SessionScreen id={ID} store={store} fleet={fleet} />
      {more}
    </>
  );
  const r = render(tree(extra));
  act(() => { store.setState({ uuid: 'u1', status }); });
  return { rerender: (more = extra) => r.rerender(tree(more)) };
}

/** Replace the chrome with one that renders nothing, as a switch to another skin's chrome would. */
function unmountChrome(r: { rerender: () => void }): void {
  chrome.mounted = false;
  r.rerender();
}

afterEach(() => {
  cleanup();
  chrome.mounted = true;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the session flows outlive the chrome that opened them', () => {
  // The chrome's absence is read from the mount itself (`.chat-head`), never through a role query: an open modal
  // sheet hides the rest of the page from the accessibility tree, so a role query answers null with the header
  // still mounted (desktop polish wave 229, review fix round 1). Each case checks the header is there first.
  // The ⋯ menu is gone (desktop polish wave 232); its last flows open from the overview card's rows, and the sheet they open
  // is the screen's, so it outlives the chrome as the menu did.
  it('the swap sheet, opened by the card\'s Move row\'s command, stays open when the header unmounts', () => {
    const r = mount();
    expect(document.querySelector('.chat-head'), 'the chrome is mounted').not.toBeNull();
    act(() => { window.dispatchEvent(new CustomEvent(DOOR_EVENT, { detail: 'session-swap' })); });
    const sheet = screen.getByRole('dialog', { name: /Move/ });
    expect(sheet).toHaveAttribute('data-state', 'open');
    unmountChrome(r);
    expect(document.querySelector('.chat-head'), 'the chrome is gone').toBeNull();
    expect(sheet.isConnected, 'the sheet is the same node').toBe(true);
    expect(sheet).toHaveAttribute('data-state', 'open');
  });

  it('the PR sheet stays open when the header unmounts', () => {
    const r = mount();
    expect(document.querySelector('.chat-head'), 'the chrome is mounted').not.toBeNull();
    // The command palette runs `session-pr` (no PR door in the header since desktop polish wave 229, nor in the card since 232).
    act(() => { window.dispatchEvent(new CustomEvent(DOOR_EVENT, { detail: 'session-pr' })); });
    const sheet = screen.getByRole('dialog', { name: /quiet-basin/ });
    unmountChrome(r);
    expect(document.querySelector('.chat-head'), 'the chrome is gone').toBeNull();
    expect(sheet.isConnected).toBe(true);
    expect(sheet).toHaveAttribute('data-state', 'open');
  });
});

describe('the Escape interrupt is the session screen\'s', () => {
  it('Escape interrupts a busy turn with no SessionHeader mounted', () => {
    stubPointer(true);
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    chrome.mounted = false;
    mount('busy');
    expect(document.querySelector('.chat-head'), 'no header is mounted').toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(ID, 'escape-key');
  });

  it('Escape does nothing while a dialog is open, or when the event\'s default is prevented (D-5235)', () => {
    stubPointer(true);
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    chrome.mounted = false;
    const r = mount('busy', <Sheet open onClose={() => {}} title="Something open">body</Sheet>);
    // An Escape that reaches the window without Radix preventing it, with a dialog open: nothing interrupted.
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(spy, 'an Escape with a dialog open interrupted the turn').not.toHaveBeenCalled();
    // Nothing open, but something earlier already handled this Escape.
    r.rerender(null);
    const stop = (e: KeyboardEvent): void => e.preventDefault();
    document.addEventListener('keydown', stop, { capture: true });
    try {
      fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    } finally {
      document.removeEventListener('keydown', stop, { capture: true });
    }
    expect(spy, 'an already-handled Escape interrupted the turn').not.toHaveBeenCalled();
    // The control: nothing open, nothing handled — Escape interrupts, once.
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('the live status wins over the fleet snapshot: Escape interrupts a turn the stream calls busy, once', () => {
    // The fleet still files the session idle; the stream already says busy. The screen reads `liveStatus`, so the
    // turn is interruptible now, not when the next snapshot catches up. (The inverse is the snapshot-only mutant.)
    stubPointer(true);
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    chrome.mounted = false;
    const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => { fleet.setState({ sessions: [{ ...S, status: 'idle' }], conn: 'open' }); });
    render(<SessionScreen id={ID} store={store} fleet={fleet} />);
    act(() => { store.setState({ uuid: 'u1', status: 'busy' }); });
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(spy).toHaveBeenCalledTimes(1);
    // And the other way round: a stream that says idle overrules a snapshot still filed busy.
    spy.mockClear();
    act(() => { fleet.setState({ sessions: [{ ...S, status: 'busy' }], conn: 'open' }); });
    act(() => { store.setState({ status: 'idle' }); });
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(spy, 'a snapshot still filed busy interrupted an idle stream').not.toHaveBeenCalled();
  });

  it('a coarse pointer has no Escape binding: the keycap is the control there (unchanged)', () => {
    stubPointer(false);
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    chrome.mounted = false;
    mount('busy');
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('the session\'s acts are registry commands', () => {
  // The ⋯ menu is gone (desktop polish wave 232): each act the menu held is a control in the header or the overview card
  // (`SESSION_ACT_HOMES`), and each is still a command door. Below the desk the card is a sheet, opened by its handle.
  it('every act the session offers is a control carrying data-command, and runs the same command as the palette', () => {
    mount();
    const ids = new Set(baseCommands().map((c) => c.id));
    const offered = sessionMenu(S).map((e) => e.id);
    expect(offered.length, 'the session offers acts').toBeGreaterThanOrEqual(5);
    const doors: string[] = [];
    const heard = (e: Event): void => { doors.push((e as CustomEvent<string>).detail); };
    const control = (id: string): HTMLButtonElement | null => {
      if (document.querySelector(`[data-command="${id}"]`) === null) {
        fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
      }
      return document.querySelector<HTMLButtonElement>(`[data-command="${id}"]`);
    };
    window.addEventListener(DOOR_EVENT, heard);
    try {
      for (const id of offered) {
        expect(ids.has(id), `${id} is a registry command`).toBe(true);
        // By selector: a follow-up sheet the previous act opened hides the page from the role queries.
        const c = control(id);
        expect(c, `${id} is drawn`).not.toBeNull();
        if (c!.disabled) continue;
        doors.length = 0;
        fireEvent.click(c!);
        expect(doors, `${id}: its click asked the layer to run it`).toEqual([id]);
      }
    } finally {
      window.removeEventListener(DOOR_EVENT, heard);
    }
    // Every act opens its own flow on the real screen, one after another: measured at about 5 s under the slice's load.
  }, 20_000);

  it('the palette offers the menu\'s commands on a session and runs the same flow: History opens the history pane', () => {
    mount();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Show history' } });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: /What happened here/ })).toHaveAttribute('data-state', 'open');
  });

  it('the palette never offers what the menu shows disabled: under a substrate fault there is no swap and no archive', () => {
    const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => { fleet.setState({ sessions: [{ ...S, substrate: { at: 1, text: 'x' } }], conn: 'open' }); });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={ID} store={store} fleet={fleet} /></>);
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const offered = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(offered.some((t) => t.includes('Show history')), 'the control: a session command is offered').toBe(true);
    expect(offered.some((t) => t.includes('Move to another account'))).toBe(false);
    expect(offered.some((t) => t.includes('Archive this session'))).toBe(false);
  });

  it('a main checkout has no PR: the palette does not offer "Open the pull request"', () => {
    const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => { fleet.setState({ sessions: [{ ...S, workspace: null, branch: 'main' }], conn: 'open' }); });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={ID} store={store} fleet={fleet} /></>);
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const offered = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(offered.some((t) => t.includes('Show history')), 'the control: a session command is offered').toBe(true);
    expect(offered.some((t) => t.includes('Open the pull request'))).toBe(false);
  });

  // The header draws no PR door (desktop polish wave 229), nor the overview card (wave 232); the palette offers the sheet for
  // a workspace (`hasPrCap`, the one gate), its one door.
  it('a workspace session offers "Open the pull request" in the palette, and its header draws no PR door', () => {
    mount();
    expect(document.querySelector('.chat-head .keycap--pr, .chat-head [data-command="session-pr"]')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const offered = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(offered.some((t) => t.includes('Open the pull request'))).toBe(true);
  });

  it('a command run from a stale list still meets the gate: under a fault, running session-swap opens no swap sheet', () => {
    const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => { fleet.setState({ sessions: [{ ...S, substrate: { at: 1, text: 'x' } }], conn: 'open' }); });
    let target: ReturnType<typeof useSessionCommandTarget> = null;
    function Probe(): ReactNode { target = useSessionCommandTarget(); return null; }
    render(<><Probe /><SessionScreen id={ID} store={store} fleet={fleet} /></>);
    expect(target, 'the screen published its target').not.toBeNull();
    act(() => { target!.run('session-swap'); });
    expect(screen.queryByRole('dialog'), 'a swap sheet opened past the substrate gate').toBeNull();
    act(() => { target!.run('open-history'); });
    expect(screen.getByRole('dialog', { name: /What happened here/ }), 'the control: an ungated item runs').toBeTruthy();
  });

  it('off a session screen no session command is offered', () => {
    render(<CommandLayer openNewSession={() => {}} />);
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const offered = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(offered.some((t) => t.includes('Show history') || t.includes('Change model'))).toBe(false);
  });
});
