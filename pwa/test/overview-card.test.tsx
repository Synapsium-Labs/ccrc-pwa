// The overview card placed at a desk (session overview card, plan wave B, tasks B2 to B4; spec 2026-11-29 §2.2 and §2.5;
// the coordinator's ruling 1: the column starts at a session PANE of 1040 px). The whole App in both skins, as
// `skin-switch.test.tsx` renders it, so the frame, the session screen, both headers and the command layer are the real
// ones; the pane's width is the stand-in `clientWidth` and `ResizeObserver` below, never the window's.
//
// RED FIRST, and what each case catches:
//   the card not open on arrival at a column's pane, `i` not folding it ......... "a pane of 1040: the column is open…"
//   the fold stored, or kept across sessions ...................................... "…the next session opens it again…"
//   the fold kept per session id (A, B, A) ......................................... "a column folded on A, then B…"
//   a column decided by the window, or not re-placed when the pane changes ....... "the pane's own width places it…"
//   LIVE CROSSINGS (the coordinator's ruling 1, fix round 1): the column's fold lasts the visit across crossings, and
//   entering the float, by a session's arrival or by the pane crossing 1040 live, starts closed:
//     the column's fold lost after a float was opened ............................. "a folded column comes back folded…"
//     a float re-entered open ...................................................... "an opened float comes back closed…"
//   focus left on the body when the card folds or closes with focus inside it ..... "folding with focus inside the card…",
//                                                                                   "closing a float with focus inside it…"
//   focus left on the body when a column or float crossing takes the card away .... "a column narrowed to a float with the focus…",
//                                                                                   "a float widened to a folded column…"
//   the strips in the chat beside a card that holds them, or twice .............. "the strips leave the chat at a desk…"
//   the toggle or the command offered where no card is placed ..................... "toggle-overview is offered only…"
//   the button with a handler of its own, or its state not said .................. "the Overview button is a door…"
//   the inspector rail still placed in Refined ..................................... "Refined places no inspector…"
//   Escape on an open float stopping the turn (the capture guard removed) ......... "Escape closes an open float and does not interrupt…"
//   Escape no longer interrupting with the float closed ........................... "…with the float closed, Escape still interrupts"
//   the float taking an Escape a dialog above it owns .............................. "Escape with a dialog open over the float…"
//   the float taking an Escape already prevented ................................... "an already-prevented Escape leaves the float open"
//   a click in the chat swallowed (a scrim, preventDefault, stopPropagation) ...... "a press in the chat closes the float and still does…"
//   focus left on the body after Escape ............................................ "…focus goes to the Overview button"
//   hover opening the card ......................................................... "hover opens nothing"
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import type { FleetSession, MailSummary, TaskItem } from '../../shared/api';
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
const { initSkin, setSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');
const { getSessionStore } = await import('../src/stores/session');
const { DOOR_EVENT } = await import('../src/command/door');
const apiModule = await import('../src/lib/api');
const { OVERVIEW_ID } = await import('../src/inspector/overviewTarget');
const { OVERVIEW_COLUMN_MIN } = await import('../src/inspector/overviewPlacement');
const { CommandLayer } = await import('../src/command/CommandLayer');
const { SessionScreen } = await import('../src/screens/SessionScreen');
const { SkinSetProvider } = await import('../src/skins/frame');
const { REFINED_SET } = await import('../src/skins/refined/parts');

/** A viewport `width` px wide on a fine pointer: every `(min-width: Npx)` answers from it. */
function stubWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const matches = (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1]))
      && !q.includes('pointer: coarse');
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

// THE PANE'S WIDTH. jsdom lays nothing out, so the session pane's `clientWidth` (its mount read) and the observer's
// reports (every resize after) are stood in for here; every other element measures 0, as jsdom's do.
let paneWidth = 0;
const observers = new Set<{ cb: ResizeObserverCallback; els: Set<Element> }>();
class PaneObserver {
  readonly self: { cb: ResizeObserverCallback; els: Set<Element> };
  constructor(cb: ResizeObserverCallback) { this.self = { cb, els: new Set() }; observers.add(this.self); }
  observe(el: Element): void { this.self.els.add(el); }
  unobserve(el: Element): void { this.self.els.delete(el); }
  disconnect(): void { observers.delete(this.self); }
}
/** The pane is now `width` wide: every observer of it hears so, as a browser's would. */
function resizePane(width: number): void {
  paneWidth = width;
  for (const o of [...observers]) {
    const pane = [...o.els].find((el) => el.classList.contains('session-pane'));
    if (pane !== undefined) {
      act(() => o.cb([{ target: pane, contentRect: { width, height: 800 } } as unknown as ResizeObserverEntry], {} as ResizeObserver));
    }
  }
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
const OTHER = 'lane-a-project-a-still-cove';
const row = (id: string, workspace: string): FleetSession => fleetSession({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace, model: 'model-x', effort: 'high',
});
const PLAN: TaskItem[] = [
  { id: '1', subject: 'build the card', description: 'why', activeForm: 'building the card', status: 'in_progress' },
];
const MAIL: MailSummary[] = [{
  id: 1, deliveryId: 1, at: Date.now() - 30_000, fromId: 'coordinator', toId: ID, runId: 3, kind: 'question',
  subject: 'rebase before you start?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
  lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
} as MailSummary];

const DOOR = "[data-command='toggle-overview']";
const card = (): HTMLElement | null => document.getElementById(OVERVIEW_ID);
const header = (): HTMLElement => document.querySelector('.chat-head') as HTMLElement;
const button = (): HTMLElement | null => header().querySelector<HTMLElement>(DOOR);
const placed = (): string | null => document.querySelector('.session-pane')?.getAttribute('data-overview') ?? null;
const cardOpen = (): boolean => card()?.getAttribute('data-open') === 'true';
const strips = (): { task: number; mail: number } => ({
  task: document.querySelectorAll('.chat-strips .task-strip').length,
  mail: document.querySelectorAll('.chat-strips .mail-strip').length,
});
const press = (key: string, target: Element = document.body): boolean => fireEvent.keyDown(target, { key });

/** The whole app on a session route, at a window `width` wide holding a session pane `pane` wide, its plan and mail seeded
 *  after the screen has mounted (a mount starts a fresh frame). */
function open(width: number, pane: number, id = ID): void {
  stubWidth(width);
  paneWidth = pane;
  act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID, 'quiet-basin'), row(OTHER, 'still-cove')] }));
  navigate(`/s/${id}`);
  render(<App />);
  seed(id);
}
function seed(id: string): void {
  act(() => {
    getSessionStore(id).setState({ uuid: 'u1', status: 'idle', events: [] });
    getSessionStore(id).getState().apply({ type: 'tasks', tasks: PLAN });
    getSessionStore(id).getState().apply({ type: 'mail', mail: MAIL });
  });
}

// THE LAZY SCREENS, LOADED ONCE (console speed C1): the session screen and Runs load on demand, and this file's
// synchronous cases cannot wait for a chunk.
beforeAll(async () => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('session-pane') ? paneWidth : 0; },
  });
  vi.stubGlobal('WebSocket', QuietSocket);
  stubWidth(1920);
  const quiet = [vi.spyOn(console, 'error').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];
  for (const p of [`/s/${ID}`, '/runs']) {
    act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID, 'quiet-basin')] }));
    navigate(p);
    render(<App />);
    await waitFor(() => expect(document.querySelector('.shell-detail p.shell-placeholder-copy[role="status"]')).toBeNull(),
      { timeout: 15_000 });
    expect(document.querySelector('.shell-detail .render-fallback'), `${p} drew its screen, not the fallback`).toBeNull();
    cleanup();
  }
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  for (const q of quiet) q.mockRestore();
  vi.unstubAllGlobals();
}, 60_000);

// The stand-in is set on HTMLElement over Element's own getter; deleting it lets Element's answer again.
afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
});

beforeEach(() => {
  localStorage.clear();
  initSkin();
  act(() => { setSkin(REFINED); });
  vi.stubGlobal('WebSocket', QuietSocket);
  vi.stubGlobal('ResizeObserver', PaneObserver);
  observers.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  localStorage.clear();
  document.documentElement.removeAttribute('data-skin');
});

const SKINS = [['Refined', REFINED], ['Instrument', INSTRUMENT]] as const;

describe('the column (B3)', () => {
  for (const [name, skin] of SKINS) {
    it(`${name}: a pane of 1040: the column is open on arrival, i folds it to its rail and opens it again, and the next session opens it again`, () => {
      act(() => { setSkin(skin); });
      open(1440, OVERVIEW_COLUMN_MIN);
      // Opening a session marks it seen (`ccrc:seen:<id>`, the screen's own ack), so those keys are set aside.
      const stored = (): string => JSON.stringify(Object.keys(localStorage).filter((k) => !k.startsWith('ccrc:seen:')).sort()
        .map((k) => [k, localStorage.getItem(k)]));
      const before = stored();
      expect(placed()).toBe('column');
      expect(cardOpen(), 'open on arrival').toBe(true);
      // The card is a labelled section inside main, never an aside nested in it.
      expect(card()!.tagName).toBe('SECTION');
      expect(card()!.getAttribute('aria-label')).toBe('Overview');
      expect(card()!.closest('main')).not.toBeNull();
      expect(document.querySelector('main aside')).toBeNull();
      // The pill reads the running task's place over the total (wave 231): the one task runs.
      expect(within(card()!).getByRole('heading', { level: 2, name: 'Tasks 1 / 1' })).toBeInTheDocument();
      expect(button()!.getAttribute('aria-expanded')).toBe('true');

      expect(press('i'), 'the key was taken').toBe(false);
      expect(cardOpen(), 'folded').toBe(false);
      expect(card()!.getAttribute('data-open'), 'a rail stands for it').toBe('false');
      expect(within(card()!).getByRole('button', { name: 'Show the overview' })).toBeInTheDocument();
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
      press('i');
      expect(cardOpen(), 'open again').toBe(true);

      // Folded for this visit only: the next session opens it again.
      press('i');
      expect(cardOpen()).toBe(false);
      act(() => navigate(`/s/${OTHER}`));
      seed(OTHER);
      expect(cardOpen(), 'the next session').toBe(true);
      // Nothing is stored: every key and value is as it was before the folds.
      expect(stored()).toBe(before);
    });
  }

  // The App keys the whole screen by the session id; a screen re-pointed at another session without a remount (its effects
  // allow it, `useWakeOnOpen`) still opens the card afresh, because the card is keyed by the id itself.
  it('a screen re-pointed at another session, with no remount, opens a folded column again', () => {
    stubWidth(1920);
    paneWidth = 1400;
    act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID, 'quiet-basin'), row(OTHER, 'still-cove')] }));
    navigate(`/s/${ID}`);
    const tree = (id: string): ReactElement => (
      <>
        <CommandLayer openNewSession={() => {}} />
        <SkinSetProvider set={REFINED_SET}><SessionScreen id={id} /></SkinSetProvider>
      </>
    );
    const r = render(tree(ID));
    expect(cardOpen()).toBe(true);
    press('i');
    expect(cardOpen(), 'folded').toBe(false);
    act(() => navigate(`/s/${OTHER}`));
    r.rerender(tree(OTHER));
    expect(cardOpen(), 'the same screen, another session: open again').toBe(true);
  });

  // Wave D (it was the coordinator's ruling B of wave 213 until then, with the details in the header): the header keeps
  // one line, and the card's Session section draws the details, so every control and focus path is on the page once, in
  // the card, at every width.
  it("at a column desk the details are drawn once, in the card's Session section; the header holds none", () => {
    open(1920, 1400);
    act(() => useFleetStore.setState({
      sessions: [{ ...row(ID, 'quiet-basin'), held: 'waiting on the schema decision' }, row(OTHER, 'still-cove')],
    }));
    expect(cardOpen()).toBe(true);
    const details = [...document.querySelectorAll('.chat-facts')];
    expect(details, 'the details are drawn once').toHaveLength(1);
    const session = card()!.querySelector('[data-section="session"]');
    expect(session, "the card's Session section").not.toBeNull();
    expect(session!.contains(details[0]!), 'in the Session section').toBe(true);
    expect(session!.textContent).toContain('waiting on the schema decision');
    expect(header().querySelector('.chat-facts, .chat-coord, .metachip, .chat-meta'), 'the header holds none of them').toBeNull();
  });

  it("the folded rail's door opens the column again", () => {
    open(1920, 1400);
    press('i');
    const unfold = within(card()!).getByRole('button', { name: 'Show the overview' });
    act(() => { fireEvent.click(unfold); });
    expect(cardOpen()).toBe(true);
  });

  it("the pane's own width places it, re-measured live: the window's width alone never makes a column", () => {
    // A wide window whose pane is narrow (a wide left panel) floats; the same window's pane grown past 1040 is a column.
    open(1920, OVERVIEW_COLUMN_MIN - 1);
    expect(placed()).toBe('float');
    resizePane(OVERVIEW_COLUMN_MIN);
    expect(placed()).toBe('column');
    expect(cardOpen(), 'a column opens').toBe(true);
    resizePane(900);
    expect(placed()).toBe('float');
    expect(card(), 'a float waits for the button').toBeNull();
  });

  // The coordinator's ruling 1 (fix round 1): the column's fold lasts the visit across live crossings, whatever was done
  // in the float between.
  it('a folded column comes back folded after the pane narrows to a float, the float is opened, and the pane widens', () => {
    open(1920, 1400);
    press('i');
    expect(cardOpen(), 'folded').toBe(false);
    resizePane(900);
    expect(placed()).toBe('float');
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen(), 'the float opened').toBe(true);
    resizePane(1400);
    expect(placed()).toBe('column');
    expect(card()!.getAttribute('data-open'), 'the column comes back folded').toBe('false');
  });

  // Ruling 1 again: entering the float, by a live crossing as by a session's arrival, starts closed.
  it('an opened float comes back closed after the pane widens to a column and narrows again', () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen(), 'the float opened').toBe(true);
    resizePane(1400);
    expect(placed()).toBe('column');
    expect(cardOpen(), 'the column opens').toBe(true);
    resizePane(950);
    expect(placed()).toBe('float');
    expect(card(), 'the float comes back closed').toBeNull();
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
  });

  // The fold lasts one visit, never one session id: back to the first session, the column is open again (A to B to A).
  it('a column folded on A, then B opened, then A opened again: A opens open', () => {
    open(1920, 1400);
    press('i');
    expect(cardOpen(), 'A folded').toBe(false);
    act(() => navigate(`/s/${OTHER}`));
    seed(OTHER);
    expect(cardOpen(), 'B open').toBe(true);
    act(() => navigate(`/s/${ID}`));
    seed(ID);
    expect(cardOpen(), 'A open again').toBe(true);
  });

  // Folding or closing the card with focus inside it unmounts the focused control, so focus goes to the Overview button,
  // never the body: by `i`, by the button, and by the folded rail's own door. With focus elsewhere it moves nowhere.
  it('folding with focus inside the card puts focus on the Overview button, by i, the button and the rail door', () => {
    const inside = (): HTMLElement => {
      const c = card()!.querySelector<HTMLElement>('button, a[href], [tabindex="0"]');
      expect(c, 'a control inside the card').not.toBeNull();
      return c!;
    };
    open(1920, 1400);
    act(() => inside().focus());
    press('i', document.activeElement!);
    expect(cardOpen()).toBe(false);
    expect(document.activeElement, 'i: on the button').toBe(button());

    const unfold = within(card()!).getByRole('button', { name: 'Show the overview' });
    act(() => unfold.focus());
    act(() => { fireEvent.click(unfold); });
    expect(cardOpen()).toBe(true);
    expect(document.activeElement, "the rail's door: on the button").toBe(button());

    act(() => inside().focus());
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen()).toBe(false);
    expect(document.activeElement, 'the button: on the button').toBe(button());

    // Focus elsewhere: the Terminal door keeps it (the More door, which held this place, went in desktop polish wave 232).
    act(() => { fireEvent.click(button()!); });
    const terminal = within(header()).getByRole('button', { name: 'Terminal' });
    act(() => terminal.focus());
    press('i', terminal);
    expect(cardOpen()).toBe(false);
    expect(document.activeElement, 'focus outside the card moves nowhere').toBe(terminal);
  });

  it('closing a float with focus inside it puts focus on the Overview button', () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    const c = card()!.querySelector<HTMLElement>('button, a[href], [tabindex="0"]');
    expect(c, 'a control inside the float').not.toBeNull();
    act(() => c!.focus());
    press('i', c!);
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  // Review 4558 F3: a crossing between the column and the float keeps the header's door, but it can take the card holding the
  // focus away (the float is entered closed; a folded column draws only its rail). The focus then goes to the Overview button,
  // as the phone and desk crossings send it to theirs, once the crossing's task has ended; never to the body. RED FIRST at
  // the wave's first head: the body.
  const inside = (): HTMLElement => {
    const c = card()!.querySelector<HTMLElement>('.overview-sections button, button:not(.overview-unfold)');
    expect(c, 'a control inside the open card').not.toBeNull();
    act(() => c!.focus());
    expect(card()!.contains(document.activeElement), 'the focus is in the card').toBe(true);
    return c!;
  };
  const crossingSettles = (): Promise<void> => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
  it('a column narrowed to a float with the focus in the open column puts it on the Overview button', async () => {
    open(1920, 1400);
    await crossingSettles();
    expect(placed()).toBe('column');
    inside();
    resizePane(900);
    expect(card(), 'the float is entered closed').toBeNull();
    await crossingSettles();
    expect(document.activeElement, 'the Overview button, never the body').toBe(button());
  });

  it('a float widened to a folded column with the focus in the open float puts it on the Overview button', async () => {
    open(1920, 1400);
    await crossingSettles();
    press('i');
    resizePane(900);
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen(), 'the float opened').toBe(true);
    inside();
    resizePane(1400);
    expect(card()!.getAttribute('data-open'), 'the column comes back folded').toBe('false');
    await crossingSettles();
    expect(document.activeElement, 'the Overview button, never the body').toBe(button());
  });

  it('a float widened to an open column with the focus in it leaves the focus where it is', async () => {
    open(1280, 950);
    await crossingSettles();
    act(() => { fireEvent.click(button()!); });
    const c = inside();
    resizePane(1400);
    expect(cardOpen(), 'the column is open').toBe(true);
    await crossingSettles();
    expect(document.activeElement, 'the same control').toBe(c);
  });

  it('the strips leave the chat at every desk width and stay on a phone, each mounted once', () => {
    for (const [width, pane] of [[1920, 1400], [1280, 950], [900, 600]] as const) {
      open(width, pane);
      expect(strips(), `${width}`).toEqual({ task: 0, mail: 0 });
      cleanup();
    }
    open(390, 390);
    expect(placed()).toBe('sheet');
    expect(strips(), 'phone').toEqual({ task: 1, mail: 1 });
    expect(card(), 'no card on a phone until the handle opens its sheet').toBeNull();
    cleanup();
    // At a column the card holds them, once: the strips are nowhere else. Mail starts folded (wave H, D10): its heading
    // holds the count, and opening it draws the strip.
    open(1920, 1400);
    expect(document.querySelectorAll('.mail-strip'), 'folded: not drawn at all').toHaveLength(0);
    fireEvent.click(within(card()!).getByRole('button', { name: 'Mail 1' }));
    expect(within(card()!).getByText('rebase before you start?')).toBeInTheDocument();
    expect(document.querySelectorAll('.mail-strip')).toHaveLength(1);
  });
});

describe('the command and the button (B2)', () => {
  const offered = (): boolean => {
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'overview' } });
    const found = screen.queryByRole('option', { name: /Show or hide the overview/ }) !== null;
    fireEvent.keyDown(box, { key: 'Escape' });
    return found;
  };

  for (const [name, skin] of SKINS) {
    it(`${name}: toggle-overview is offered only while a card is placed; i in the composer stays text; i with no card does nothing`, () => {
      const errors: unknown[] = [];
      const onError = (e: ErrorEvent): void => { errors.push(e.error ?? e.message); };
      window.addEventListener('error', onError);
      try {
        act(() => { setSkin(skin); });
        open(1920, 1400);
        expect(offered(), 'offered at a column').toBe(true);
        const box = screen.getByRole('textbox', { name: 'Message' });
        expect(press('i', box), 'the composer keeps the key').toBe(true);
        expect(cardOpen()).toBe(true);
        cleanup();
        open(1280, 950);
        expect(offered(), 'offered at a float').toBe(true);
        cleanup();
        // A phone (wave C): offered, for the sheet; the handle is its one door and the header draws no button.
        open(390, 390);
        expect(offered(), 'phone').toBe(true);
        expect(header().querySelectorAll(DOOR), 'no header button on a phone').toHaveLength(0);
        expect(document.querySelectorAll(DOOR), 'the handle').toHaveLength(1);
        cleanup();
        // Nowhere placed: off a session route. Not offered, no button, and the key does nothing.
        stubWidth(1920);
        navigate('/runs');
        render(<App />);
        expect(offered(), 'off a session route').toBe(false);
        expect(document.querySelectorAll(DOOR)).toHaveLength(0);
        press('i');
        expect(errors).toEqual([]);
      } finally {
        window.removeEventListener('error', onError);
      }
    });

    it(`${name}: the Overview button is a door to toggle-overview, last of the header's doors, and says its state`, () => {
      act(() => { setSkin(skin); });
      open(1920, 1400);
      const door = button()!;
      expect(door.tagName).toBe('BUTTON');
      expect(door.getAttribute('aria-label')).toBe('Overview');
      expect(door.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
      expect(door.getAttribute('aria-keyshortcuts')).toBe('i');
      expect(door.getAttribute('aria-expanded')).toBe('true');
      expect(door.getAttribute('title')).toBe('Hide the overview');
      // Last of the header's keycaps.
      for (const other of header().querySelectorAll('.keycap')) {
        if (other === door || other.classList.contains('keycap--esc')) continue;
        expect(door.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING, other.className).toBeTruthy();
      }
      // The last of the header's one action family (desktop polish wave 219, review 4645 F1): the group holds exactly the
      // two doors, in order (the PR door left the header in desktop polish wave 229, the More door in wave 232), and this
      // door is its last child.
      const group = header().querySelector<HTMLElement>('.chat-head-actions')!;
      expect(group.getAttribute('role')).toBe('group');
      expect([...group.querySelectorAll('.keycap')].map((k) => k.getAttribute('data-command')))
        .toEqual(['open-terminal', 'toggle-overview']);
      expect(group.lastElementChild).toBe(door);
      // One tap, one door event naming the command: the layer runs it.
      const heard: unknown[] = [];
      const listen = (e: Event): void => { heard.push((e as CustomEvent<string>).detail); };
      window.addEventListener(DOOR_EVENT, listen);
      try {
        act(() => { fireEvent.click(door); });
      } finally {
        window.removeEventListener(DOOR_EVENT, listen);
      }
      expect(heard).toEqual(['toggle-overview']);
      expect(cardOpen()).toBe(false);
      expect(button()!.getAttribute('title')).toBe('Show the overview');
    });
  }

  // A single key skips `when` (`useShortcuts`), so `i` where no card is placed does nothing, and the sheet lists only the
  // keys that act where it is opened (C12 item 13, from the inspector's case).
  it("the shortcuts sheet lists the overview's i where a card is placed, a phone's sheet included, and not off a session", () => {
    const sheet = (): HTMLElement => screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    open(1280, 950);
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
    expect(within(sheet()).getByText('Show or hide the overview')).toBeInTheDocument();
    cleanup();
    open(390, 390);
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
    expect(within(sheet()).getByText('Show or hide the overview'), 'on a phone, i opens the sheet').toBeInTheDocument();
    cleanup();
    stubWidth(1920);
    navigate('/runs');
    render(<App />);
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
    expect(within(sheet()).getByText('Next session'), 'the sheet lists the keys that do act').toBeInTheDocument();
    expect(within(sheet()).queryByText('Show or hide the overview')).toBeNull();
  });

  it("the button's source is a commandDoor with no handler of its own", () => {
    const src = readFileSync(path.join(import.meta.dirname, '..', 'src/inspector/OverviewToggle.tsx'), 'utf8');
    const code = src.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(code).toContain("commandDoor('toggle-overview')");
    expect(code).not.toMatch(/onClick\s*=/);
    expect(code).not.toMatch(/localStorage/);
  });
});

// B3 unplaced Refined's rail; wave F (F2) retired the frame's inspector slot, so there is no aside to be empty.
describe('Refined places no inspector (B3, F2)', () => {
  it("Refined's frame draws no inspector at 1920: no aside, no data-inspector, the card in the main landmark", () => {
    open(1920, 1400);
    expect(screen.queryByRole('complementary', { name: 'Inspector' })).toBeNull();
    expect(document.querySelector('.app-shell')!.hasAttribute('data-inspector')).toBe(false);
    expect(document.querySelector('aside')).toBeNull();
    expect(document.querySelector('main#content #overview')).not.toBeNull();
  });
});

describe('the float (B4)', () => {
  it('a pane of 900 to 1039 floats: closed on arrival, the button opens it, the button closes it', () => {
    for (const pane of [900, OVERVIEW_COLUMN_MIN - 1]) {
      open(1280, pane);
      expect(placed()).toBe('float');
      expect(card(), `${pane}: closed on arrival`).toBeNull();
      expect(button()!.getAttribute('aria-expanded')).toBe('false');
      act(() => { fireEvent.click(button()!); });
      expect(card()!.getAttribute('data-placement')).toBe('float');
      expect(cardOpen()).toBe(true);
      act(() => { fireEvent.click(button()!); });
      expect(card()).toBeNull();
      cleanup();
    }
  });

  it('Escape closes an open float and does not interrupt a busy session; focus goes to the Overview button', () => {
    const interrupt = vi.spyOn(apiModule.api, 'interrupt').mockResolvedValue(undefined as never);
    open(1280, 950);
    act(() => getSessionStore(ID).setState({ status: 'busy' }));
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen()).toBe(true);
    // From the page body, with nothing focused.
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    const ev = press('Escape');
    expect(ev, 'the Escape was prevented').toBe(false);
    expect(card(), 'closed').toBeNull();
    expect(interrupt, 'the turn was not stopped').not.toHaveBeenCalled();
    expect(document.activeElement, 'on the Overview button, never the body').toBe(button());
  });

  it("Escape from the composer closes the float and stays the field's own: not prevented, focus kept", () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    const box = screen.getByRole('textbox', { name: 'Message' });
    act(() => box.focus());
    const ev = press('Escape', box);
    expect(ev, 'the field keeps its Escape').toBe(true);
    expect(card(), 'closed').toBeNull();
    expect(document.activeElement, 'focus stays in the composer').toBe(box);
  });

  // A dialog over the open float takes its own Escape: the float stays open under it, the Escape is left for the dialog.
  it('Escape with a dialog open over the float is the dialog\'s: the float stays open', () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen()).toBe(true);
    // The float's own Move row opens the swap sheet over it (the ⋯ menu that did this went in desktop polish wave 232).
    act(() => { fireEvent.click(card()!.querySelector<HTMLElement>('[data-command="session-swap"]')!); });
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-state'), 'an open dialog').toBe('open');
    press('Escape', dialog);
    expect(cardOpen(), 'the float stays open under the dialog').toBe(true);
  });

  // An Escape something earlier already took (prevented) is not the float's: it stays open.
  it('an already-prevented Escape leaves the float open', () => {
    const first = (e: KeyboardEvent): void => { if (e.key === 'Escape') e.preventDefault(); };
    // Registered before the float opens, so it runs first in the same capture phase on window.
    window.addEventListener('keydown', first, true);
    try {
      open(1280, 950);
      act(() => { fireEvent.click(button()!); });
      expect(cardOpen()).toBe(true);
      press('Escape');
      expect(cardOpen(), 'the float stays open').toBe(true);
    } finally {
      window.removeEventListener('keydown', first, true);
    }
  });

  it('with the float closed, Escape still interrupts a busy session', () => {
    const interrupt = vi.spyOn(apiModule.api, 'interrupt').mockResolvedValue(undefined as never);
    open(1280, 950);
    act(() => getSessionStore(ID).setState({ status: 'busy' }));
    expect(card()).toBeNull();
    press('Escape');
    expect(interrupt).toHaveBeenCalledTimes(1);
  });

  // The More door this case pressed went in desktop polish wave 232: the Terminal door, the header's other door, opens its
  // drawer the same way.
  it('a press in the chat closes the float and still does what it does: the Terminal door opens its drawer', () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    expect(cardOpen()).toBe(true);
    const terminal = within(header()).getByRole('button', { name: 'Terminal' });
    // The pressed control's own pointerdown handler runs: the press was neither stopped on its way down nor prevented.
    const heard = vi.fn();
    terminal.addEventListener('pointerdown', heard);
    const down = fireEvent.pointerDown(terminal);
    terminal.removeEventListener('pointerdown', heard);
    expect(down, 'the press was not prevented').toBe(true);
    expect(heard, 'the press reached the control (not stopped)').toHaveBeenCalledTimes(1);
    expect(card(), 'closed by the press').toBeNull();
    act(() => { fireEvent.click(terminal); });
    expect(screen.getByRole('dialog', { name: 'Terminal' }), 'and the press still opened the drawer').toBeInTheDocument();
  });

  it('a press on the Overview button itself is the toggle, not a press in the chat', () => {
    open(1280, 950);
    act(() => { fireEvent.click(button()!); });
    fireEvent.pointerDown(button()!);
    expect(cardOpen(), 'the press alone does not close it').toBe(true);
    act(() => { fireEvent.click(button()!); });
    expect(card(), 'the click toggles it').toBeNull();
  });

  it('hover opens nothing', () => {
    open(1280, 950);
    for (const el of [header(), button()!]) {
      fireEvent.pointerOver(el);
      fireEvent.pointerEnter(el);
      fireEvent.mouseOver(el);
      fireEvent.mouseEnter(el);
    }
    expect(card()).toBeNull();
  });
});

// THE SHEET ON A PHONE (plan wave C, task C2; the coordinator's rulings on C2, wave 215: Q1 (a) the sheet opens with the
// same handle, expanded, which a tap closes; Q2 (b) the shortcut layer still holds every key under an open dialog, so `i`
// opens the sheet and does nothing under it; Q3 (b) the sheet omits Tasks, Mail and Helpers, which stay in the chat).
//   the sheet missing, untitled, or its sections out of the column's order ......... "a tap on the handle opens the sheet…"
//   tasks, mail or helpers mounted a second time in the sheet ....................... "…each of tasks and mail is mounted once…"
//   the sheet's handle missing, or focus left on the body after it closes ........... "the sheet's own handle closes it…"
//   Escape stopping the turn, or focus not back on the handle ....................... "Escape closes the sheet…"
//   the scrim not closing it ........................................................ "a tap on the scrim closes it…"
//   `i` not opening it, focus not on the handle first, or `i` taken under the sheet .. "i opens the sheet…"
describe('the sheet (C2)', () => {
  const foot = (): HTMLElement => document.querySelector<HTMLElement>('.chat .overview-handle')!;
  const sheet = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Overview' });
  const sectionsOf = (root: ParentNode): string[] =>
    [...root.querySelectorAll('[data-section]')].map((el) => el.getAttribute('data-section')!);
  /** One running subagent, so the session has helpers to draw (fix round 1: the Helpers half of Q3). */
  const seedHelper = (): void => {
    act(() => {
      getSessionStore(ID).getState().apply({ type: 'workflows', workflows: [], agents: [{
        id: 'h1', description: 'Measure h1', agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
        startedAt: Date.now() - 60_000, endedAt: null, lastActivityAt: Date.now() - 1_000, tokens: null, summary: null, hasReport: false,
      }] } as never);
    });
  };

  for (const [name, skin] of SKINS) {
    it(`${name}: a tap on the handle opens the sheet titled Overview with the column's sections in the column's order, less tasks, mail and helpers`, () => {
      act(() => { setSkin(skin); });
      open(1920, 1400);
      seedHelper();
      const column = sectionsOf(card()!);
      expect(column, 'the fixture draws tasks, mail and helpers in the column').toEqual(expect.arrayContaining(['tasks', 'mail', 'helpers']));
      cleanup();
      open(390, 390);
      seedHelper();
      expect(placed()).toBe('sheet');
      expect(sheet(), 'closed on arrival').toBeNull();
      act(() => { fireEvent.click(foot()); });
      const s = sheet();
      expect(s, 'the sheet is open, named by its title').not.toBeNull();
      const body = s!.querySelector<HTMLElement>(`#${OVERVIEW_ID}`)!;
      expect(body.tagName).toBe('SECTION');
      expect(body.getAttribute('aria-label')).toBe('Overview');
      expect(body.getAttribute('data-placement')).toBe('sheet');
      expect(sectionsOf(body), "the column's sections, in its order, less the three the chat holds")
        .toEqual(column.filter((id) => !['tasks', 'mail', 'helpers'].includes(id)));
    });
  }

  it('with the sheet open, each of tasks, mail and helpers is mounted once, in the chat', () => {
    open(390, 390);
    seedHelper();
    act(() => { fireEvent.click(foot()); });
    expect(sheet()).not.toBeNull();
    expect(strips(), 'in the chat').toEqual({ task: 1, mail: 1 });
    expect(document.querySelectorAll('.chat-strips .helpers-strip'), 'helpers in the chat').toHaveLength(1);
    expect(document.querySelectorAll('.task-strip, .insp-tasks'), 'tasks once on the page').toHaveLength(1);
    expect(document.querySelectorAll('.mail-strip'), 'mail once on the page').toHaveLength(1);
    expect(document.querySelectorAll('.helpers-strip, [data-section="helpers"]'), 'helpers once on the page').toHaveLength(1);
    expect(sheet()!.querySelector('.task-strip, .insp-tasks, .mail-strip, .helpers-strip, [data-section="helpers"]'), 'none in the sheet')
      .toBeNull();
  });

  it("the sheet's own handle, first in the sheet, closes it and focus returns to the foot handle", () => {
    open(390, 390);
    act(() => { fireEvent.click(foot()); });
    const inner = within(sheet()!).getByRole('button', { name: 'Overview' });
    expect(inner.classList.contains('overview-handle')).toBe(true);
    expect(inner.getAttribute('aria-expanded')).toBe('true');
    expect(inner.getAttribute('aria-controls')).toBe(OVERVIEW_ID);
    expect(inner.getAttribute('title')).toBe('Hide the overview');
    // First in the sheet: before its title and every section.
    const title = within(sheet()!).getByText('Overview', { selector: 'h2.sheet-title' });
    expect(inner.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING, 'before the title').toBeTruthy();
    act(() => { fireEvent.click(inner); });
    expect(sheet(), 'closed').toBeNull();
    expect(foot().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement, 'focus on the foot handle, never the body').toBe(foot());
  });

  it('Escape closes the sheet and does not interrupt a busy session; focus returns to the foot handle', () => {
    const interrupt = vi.spyOn(apiModule.api, 'interrupt').mockResolvedValue(undefined as never);
    open(390, 390);
    act(() => getSessionStore(ID).setState({ status: 'busy' }));
    act(() => { fireEvent.click(foot()); });
    expect(sheet()).not.toBeNull();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(sheet(), 'closed').toBeNull();
    expect(interrupt, 'the turn was not stopped').not.toHaveBeenCalled();
    expect(document.activeElement).toBe(foot());
  });

  it('a tap on the scrim closes it; focus returns to the foot handle', () => {
    open(390, 390);
    act(() => { fireEvent.click(foot()); });
    act(() => { fireEvent.click(screen.getByTestId('sheet-overlay')); });
    expect(sheet(), 'closed').toBeNull();
    expect(document.activeElement).toBe(foot());
  });

  it('i opens the sheet, the handle taking focus first so a close gives it back there; i under the open sheet does nothing', () => {
    open(390, 390);
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    press('i');
    expect(sheet(), 'i opens it').not.toBeNull();
    // The shortcut layer holds every single key under an open dialog (D-5457): `i` does not close it.
    press('i', document.activeElement ?? document.body);
    expect(sheet(), 'i under the open sheet does nothing').not.toBeNull();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(sheet()).toBeNull();
    expect(document.activeElement, 'the handle, never the body').toBe(foot());
  });
});

// Wave H (spec §2.7): what the card's CSS says, pinned as written, because jsdom applies no hover, no media query and no
// layout. RED FIRST, and what each case catches:
//   a chevron always shown with a mouse, or hidden on a touch screen ........ "the chevron shows on hover and focus…"
//   a chevron hidden by display (the heading moves when it appears) ........ the same case
//   a section that opens or folds with an animation ......................... "no section folds with an animation"
describe("the card's CSS (wave H)", () => {
  const css = readFileSync(path.join(import.meta.dirname, '..', 'src/inspector/overview.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** Each rule's selector list (whitespace folded) and body, in order; a rule inside an at-rule carries its prelude. */
  const rules = (): { at: string; sel: string; body: string }[] => {
    const out: { at: string; sel: string; body: string }[] = [];
    const walk = (text: string, at: string): void => {
      let i = 0;
      while (i < text.length) {
        const open = text.indexOf('{', i);
        if (open === -1) return;
        const head = text.slice(i, open).trim().replace(/\s+/g, ' ');
        let depth = 1;
        let j = open + 1;
        while (j < text.length && depth > 0) {
          if (text[j] === '{') depth += 1;
          else if (text[j] === '}') depth -= 1;
          j += 1;
        }
        const body = text.slice(open + 1, j - 1);
        if (head.startsWith('@')) walk(body, head);
        else out.push({ at, sel: head, body: body.replace(/\s+/g, ' ').trim() });
        i = j;
      }
    };
    walk(css, '');
    return out;
  };
  const visibilityOf = (sel: string, at = ''): string | undefined => rules()
    .filter((r) => r.at === at && r.sel.split(',').map((s) => s.trim()).includes(sel))
    .map((r) => /visibility:\s*([a-z]+)/.exec(r.body)?.[1])
    .find((v) => v !== undefined);

  it('the chevron shows on hover and focus with a fine pointer, and always with a coarse one; hidden by visibility', () => {
    expect(visibilityOf('.overview .insp-fold .insp-fold-chevron'), 'hidden at rest').toBe('hidden');
    expect(visibilityOf('.overview .insp-fold:hover .insp-fold-chevron', '@media (hover: hover)'), 'on hover').toBe('visible');
    expect(visibilityOf('.overview .insp-fold:focus-visible .insp-fold-chevron'), 'on keyboard focus').toBe('visible');
    expect(visibilityOf('.overview .insp-fold .insp-fold-chevron', '@media (hover: none), (pointer: coarse)'), 'touch').toBe('visible');
    // Never `display: none`: the heading would move when the chevron appears.
    for (const r of rules().filter((x) => x.sel.includes('insp-fold-chevron'))) expect(r.body, r.sel).not.toMatch(/display:\s*none/);
  });

  it('no section folds or opens with an animation', () => {
    expect(css).not.toMatch(/\b(transition|animation)\b/);
  });

  // Tasks H3 and H4. RED FIRST, and what each case catches:
  //   a list row that wraps instead of one line cut with an ellipsis ......... "a list row is one line…"
  //   a door row with no highlight under the pointer or on keyboard focus .... "a door row takes a rounded highlight…"
  //   one line after the doors only, or none between the sections ............ "a hairline between every section…"
  //   a card at a desk with square corners, no edge, or no inset ............. "at a desk the card is a panel…"
  const bodyOf = (sel: string, at = ''): string => rules()
    .filter((r) => r.at === at && r.sel.split(',').map((s) => s.trim()).includes(sel))
    .map((r) => r.body).join(' ');
  const oneLine = (body: string): boolean => /white-space:\s*nowrap/.test(body) && /text-overflow:\s*ellipsis/.test(body)
    && /overflow:\s*hidden/.test(body);

  it('a list row is one line cut with an ellipsis: a door label, a task subject, a mail subject, a helper label', () => {
    for (const sel of ['.overview .insp-row-label', '.overview .insp-task-subject', '.overview .mail-strip--rows .mail-strip-subject',
      '.overview .helpers-strip .helper-what']) {
      expect(oneLine(bodyOf(sel)), sel).toBe(true);
    }
  });

  it('a door row takes a rounded highlight under the pointer and on keyboard focus, its ink beside its ground', () => {
    for (const [sel, at] of [['.overview .insp-doors .insp-link:not(:disabled):hover', '@media (hover: hover)'],
      ['.overview .insp-doors .insp-link:focus-visible', '']] as const) {
      expect(bodyOf(sel, at), sel).toMatch(/background:\s*var\(--bg-hover\)/);
      expect(bodyOf(sel, at), sel).toMatch(/color:\s*var\(--ink-primary\)/);
    }
    expect(bodyOf('.overview .insp-doors .insp-link')).toMatch(/border-radius:\s*var\(--r-md\)/);
    expect(bodyOf('.overview .insp-doors .insp-link')).toMatch(/text-decoration:\s*none/);
  });

  it('a hairline between every section, and no other line after the doors', () => {
    expect(bodyOf('.overview .insp-section + .insp-section')).toMatch(/border-top:\s*1px solid var\(--edge-subtle\)/);
    expect(rules().filter((r) => /data-section=.overview.\]/.test(r.sel) && /border/.test(r.body))).toEqual([]);
  });

  it('at a desk the card is a panel: rounded, a subtle edge, inset by the spacing scale, as a column and as a float', () => {
    for (const sel of ['.overview--column', '.overview--float']) {
      const body = bodyOf(sel);
      expect(body, sel).toMatch(/border:\s*1px solid var\(--edge-subtle\)/);
      expect(body, sel).toMatch(/border-radius:\s*var\(--r-lg\)/);
    }
    expect(bodyOf('.overview--column')).toMatch(/margin:\s*var\(--sp-3\)/);
    // Inset inside the column's 320 px track, so the chat's box beside it does not move.
    expect(bodyOf('.overview--column')).toMatch(/width:\s*calc\(320px - 2 \* var\(--sp-3\)\)/);
    expect(bodyOf('.overview--float')).toMatch(/right:\s*var\(--sp-3\)/);
    expect(bodyOf('.overview--float')).toMatch(/top:\s*calc\(var\(--session-head-h\) \+ var\(--sp-3\)\)/);
  });
});
