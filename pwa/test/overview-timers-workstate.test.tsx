// Timers and Work state are sections of the Overview card, and the phone handle names the pending timer count (wave 241;
// spec 2.9, rows 3b and 5b of the 2.3 table, the amended 2.5 bullet). The whole App in both skins, as `overview-card.test.tsx`
// renders it, so the session screen, the command layer, the card, its sheet and the handle are the real ones; the pane's
// width is the stand-in `clientWidth` and `ResizeObserver` below. The two reads are stubbed on `api` (`sessionTimers`,
// `workState`), never on `fetch`, so every case says exactly what the server answered. Neutral names only.
//
// RED FIRST, and what each case catches:
//   a strip left in the chat, at any width ........................................ "(a) the chat's strips hold neither…"
//   the card missing a section, or drawing it out of the spec's order ............. "(b) the card draws Work state…"
//   a default fold other than the spec's (Work state folded, Timers open) ......... "(c) Work state starts folded…"
//   a pill that is not the phase word / the pending count, or lost while folded .... "(d) the headings carry…"
//   a section drawn with nothing to show, or a failed read drawn as empty ......... "(e) drawn only with something…"
//   the handle's name not following the count, or naming a count nobody measured .. "(f) the closed handle names…"
//   a second read (the section's own, a re-read on opening the sheet), or the read
//   living only while the card is mounted ........................................... "(g) ONE read…"
//   a cancel that does not re-read, or a handle that keeps the old count ........... "(h) a cancel from the card…"
//   the desk header's Overview button not naming the count while the card is not showing, naming one while it is open or
//   unmeasured, or reading the timers itself ......................................... "the desk button (i)"
//   the session page's Work state card (moved from work-state-mounts.test.tsx) ..... see that file's case
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';
import { runRow } from './ledgersFixture';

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
const { api, ApiError } = await import('../src/lib/api');
const { OVERVIEW_ID } = await import('../src/inspector/overviewTarget');
const { WORK_STATE_WORDS } = await import('../src/session/workStateWords');
const { TIMERS_WORDS } = await import('../src/session/timersWords');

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

// THE PANE'S WIDTH, as `overview-card.test.tsx` stands it in: jsdom lays nothing out.
let paneWidth = 0;
class PaneObserver {
  constructor(_cb: ResizeObserverCallback) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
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
const GOAL = 'ship the card sections';
const REASON = 'the sections move in one piece';
const row = (id: string): FleetSession => fleetSession({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'quiet-basin', model: 'model-x', effort: 'high',
});

const timerRow = (id: number, minutes: number, note: string): Record<string, unknown> =>
  ({ id, setAt: Date.now(), dueAt: Date.now() + minutes * 60_000, note, runId: 41, programme: null });
const ONE = [timerRow(7, 90, 'check the build')];
const TWO = [timerRow(7, 90, 'check the build'), timerRow(8, 120, 'look at the review')];
const timersBody = (timers: Record<string, unknown>[]): unknown => ({ ok: true, timers });
const stateBody = (goal: string | null, phase: string | null): unknown => ({
  sessionId: ID, run: null, printable: goal !== null, thread: { kind: 'none' },
  state: { goal, phase, reason: phase === null ? null : REASON, phaseAt: null, tried: [], artifacts: [], updatedAt: goal === null ? null : 1, unreadable: 0 },
});

type TimersStub = Record<string, unknown>[] | 'failed' | 'loading';
type StateStub = 'kept' | 'empty' | 'failed';
/** What the server answers to the two reads, stubbed on `api` before the screen mounts. */
function reads(timers: TimersStub, state: StateStub): { timers: MockInstance<typeof api.sessionTimers>; state: MockInstance<typeof api.workState> } {
  const t = vi.spyOn(api, 'sessionTimers');
  if (timers === 'loading') t.mockReturnValue(new Promise(() => {}));
  else if (timers === 'failed') t.mockResolvedValue({});
  else t.mockResolvedValue(timersBody(timers));
  const s = vi.spyOn(api, 'workState');
  if (state === 'failed') s.mockRejectedValue(new Error('no'));
  else s.mockResolvedValue(state === 'kept' ? stateBody(GOAL, 'building') : stateBody(null, null));
  return { timers: t, state: s };
}

const DOOR = "[data-command='toggle-overview']";
const card = (): HTMLElement | null => document.getElementById(OVERVIEW_ID);
const header = (): HTMLElement => document.querySelector('.chat-head') as HTMLElement;
const button = (): HTMLElement | null => header().querySelector<HTMLElement>(DOOR);
const foot = (): HTMLElement => document.querySelector<HTMLElement>('.chat .overview-handle')!;
const sheet = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Overview' });
const sectionsOf = (root: ParentNode): string[] =>
  [...root.querySelectorAll('[data-section]')].map((el) => el.getAttribute('data-section')!);
const heading = (root: ParentNode, name: RegExp | string): HTMLElement => within(root as HTMLElement).getByRole('button', { name });

/** Let the stubbed reads answer and the state they set render. */
const settle = (): Promise<void> => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });

/** The whole app on the session route, a window `width` wide holding a pane `pane` wide, with a programme (so Programme
 *  draws), a plan and mail (so Tasks and Mail draw at a desk). The reads are stubbed by the caller first. */
function open(width: number, pane: number): void {
  stubWidth(width);
  paneWidth = pane;
  act(() => useFleetStore.setState({
    conn: 'open', sessions: [row(ID)], runs: [runRow({ id: 41, program: 'programme-a', claimedBy: ID })],
  }));
  navigate(`/s/${ID}`);
  render(<App />);
  act(() => {
    getSessionStore(ID).setState({ uuid: 'u1', status: 'idle', events: [] });
    getSessionStore(ID).getState().apply({
      type: 'tasks', tasks: [{ id: '1', subject: 'build the card', description: 'why', activeForm: 'building the card', status: 'in_progress' }],
    });
  });
}

// The three placements. A float opens from the header's Overview button, a phone's sheet from the foot handle.
const PLACEMENTS = [['phone', 390, 390], ['desk column', 1920, 1400], ['desk float', 1280, 950]] as const;
function openCard(kind: string): HTMLElement {
  if (kind === 'phone') act(() => { fireEvent.click(foot()); });
  else if (kind === 'desk float') act(() => { fireEvent.click(button()!); });
  const el = kind === 'phone' ? sheet()!.querySelector<HTMLElement>(`#${OVERVIEW_ID}`) : card();
  expect(el, `${kind}: the card is open`).not.toBeNull();
  return el!;
}

beforeAll(async () => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('session-pane') ? paneWidth : 0; },
  });
  vi.stubGlobal('WebSocket', QuietSocket);
  stubWidth(1920);
  const quiet = [vi.spyOn(console, 'error').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];
  act(() => useFleetStore.setState({ conn: 'open', sessions: [row(ID)] }));
  navigate(`/s/${ID}`);
  render(<App />);
  await waitFor(() => expect(document.querySelector('.shell-detail p.shell-placeholder-copy[role="status"]')).toBeNull(),
    { timeout: 15_000 });
  expect(document.querySelector('.shell-detail .render-fallback'), 'the session screen drew, not the fallback').toBeNull();
  cleanup();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  for (const q of quiet) q.mockRestore();
  vi.unstubAllGlobals();
}, 60_000);

afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
});

beforeEach(() => {
  localStorage.clear();
  initSkin();
  act(() => { setSkin(REFINED); });
  vi.stubGlobal('WebSocket', QuietSocket);
  vi.stubGlobal('ResizeObserver', PaneObserver);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], runs: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  localStorage.clear();
  document.documentElement.removeAttribute('data-skin');
});

const SKINS = [['Refined', REFINED], ['Instrument', INSTRUMENT]] as const;

describe('the strips (a)', () => {
  for (const [skin, theme] of SKINS) {
    for (const [kind, width, pane] of PLACEMENTS) {
      it(`${skin}, ${kind}: (a) the chat's strips hold neither Timers nor Work state, though both are pending`, async () => {
        act(() => { setSkin(theme); });
        reads(TWO, 'kept');
        open(width, pane);
        await settle();
        const strips = document.querySelector('.chat-strips')!;
        expect(strips, 'the strips stand').not.toBeNull();
        expect(strips.querySelector('[data-section="timers"], [data-timers]'), 'no Timers in the strips').toBeNull();
        expect(strips.querySelector('[data-section="work-state"], [data-work-state]'), 'no Work state in the strips').toBeNull();
        openCard(kind);
        await settle();
        const chat = document.querySelector('.chat')!;
        expect(chat.contains(card()), 'the card is outside the chat').toBe(false);
        expect(chat.querySelector('[data-timers], [data-work-state], [data-section="timers"], [data-section="work-state"]')).toBeNull();
        expect(chat.textContent).not.toMatch(/Work state|Timers/);
      });
    }
  }
});

describe('the card (b, c, d, e)', () => {
  for (const [skin, theme] of SKINS) {
    for (const [kind, width, pane] of PLACEMENTS) {
      it(`${skin}, ${kind}: (b) the card draws Work state right after Programme and Timers after Tasks, or last on a phone`, async () => {
        act(() => { setSkin(theme); });
        reads(TWO, 'kept');
        open(width, pane);
        await settle();
        const ids = sectionsOf(openCard(kind));
        await settle();
        const now = sectionsOf(kind === 'phone' ? sheet()!.querySelector(`#${OVERVIEW_ID}`)! : card()!);
        expect(now.length).toBeGreaterThanOrEqual(ids.length);
        // The Landing slot's section depends on a read of its own; the order is judged without it.
        const order = now.filter((id) => id !== 'landing-line');
        expect(order.indexOf('programme'), 'Programme draws').toBeGreaterThan(-1);
        expect(order.indexOf('work-state'), 'Work state right after Programme').toBe(order.indexOf('programme') + 1);
        // The fixture gives the session no worktree facts and no mail, so Worktrees and Mail draw nothing; the sections that
        // draw are in the spec's order (Doors, Session, Programme, Work state, Tasks, Timers).
        if (kind === 'phone') {
          expect(order, 'a phone: no tasks, mail or helpers; Timers last').toEqual(
            ['overview', 'session', 'programme', 'work-state', 'timers'],
          );
        } else {
          expect(order, 'a desk: Timers right after Tasks').toEqual(
            ['overview', 'session', 'programme', 'work-state', 'tasks', 'timers'],
          );
          expect(order.indexOf('timers'), 'Timers immediately after Tasks').toBe(order.indexOf('tasks') + 1);
        }
      });
    }

    it(`${skin}: (c) Work state starts folded and Timers open, with its timer and its Cancel; a click on Work state opens it`, async () => {
      act(() => { setSkin(theme); });
      reads(ONE, 'kept');
      open(1920, 1400);
      await settle();
      const c = card()!;
      const work = heading(c, /^Work state/);
      expect(work.getAttribute('aria-expanded')).toBe('false');
      expect(c.querySelector('[data-work-goal]'), 'a folded body is not drawn').toBeNull();
      const timers = heading(c, /^Timers/);
      expect(timers.getAttribute('aria-expanded')).toBe('true');
      expect(c.querySelector('[data-timer="7"]'), 'the timer row').not.toBeNull();
      expect(within(c).getByRole('button', { name: 'Cancel timer 7' })).toBeVisible();
      act(() => { fireEvent.click(work); });
      expect(work.getAttribute('aria-expanded')).toBe('true');
      expect(within(c).getByText(GOAL)).toBeInTheDocument();
    });

    it(`${skin}: (d) the headings carry the phase word and the pending count, the phase while the section is folded`, async () => {
      act(() => { setSkin(theme); });
      reads(TWO, 'kept');
      open(1920, 1400);
      await settle();
      const c = card()!;
      expect(heading(c, /^Work state/).getAttribute('aria-expanded'), 'folded, its pill still read').toBe('false');
      expect(heading(c, /^Work state/).textContent).toMatch(/building/);
      expect(heading(c, /^Timers/)).toHaveAccessibleName('Timers 2');
      expect(heading(c, /^Work state/)).toHaveAccessibleName('Work state building');
    });

    it(`${skin}: (e) drawn only with something to show: no timer and no state draw neither`, async () => {
      act(() => { setSkin(theme); });
      reads([], 'empty');
      open(1920, 1400);
      await settle();
      expect(sectionsOf(card()!)).not.toContain('timers');
      expect(sectionsOf(card()!)).not.toContain('work-state');
    });

    it(`${skin}: (e) a failed timers read draws Timers with its line and no pill; a failed work-state read draws its line and no pill`, async () => {
      act(() => { setSkin(theme); });
      reads('failed', 'failed');
      open(1920, 1400);
      await settle();
      const c = card()!;
      const timers = heading(c, /^Timers/);
      expect(timers).toHaveAccessibleName('Timers');
      expect(timers.getAttribute('aria-expanded'), 'open by default').toBe('true');
      expect(within(c).getByText(TIMERS_WORDS.unread)).toBeInTheDocument();
      const work = heading(c, /^Work state/);
      expect(work).toHaveAccessibleName('Work state');
      act(() => { fireEvent.click(work); });
      expect(within(c).getByText(WORK_STATE_WORDS.failed)).toBeInTheDocument();
    });
  }
});

describe('the handle (f, g, h)', () => {
  const stored = (): string | null => foot().getAttribute('aria-label');

  it('(f) the closed handle names the pending timers: two, one, none, a failed read and a read still in flight', async () => {
    for (const [timers, label, visible] of [
      [TWO, 'Overview · 2 timers', '2 timers'],
      [ONE, 'Overview · 1 timer', '1 timer'],
      [[], 'Overview', null],
      ['failed', 'Overview', null],
      ['loading', 'Overview', null],
    ] as const) {
      reads(timers as TimersStub, 'empty');
      open(390, 390);
      await settle();
      expect(stored(), JSON.stringify(timers)).toBe(label);
      const word = foot().querySelector('.overview-handle-word')!;
      expect(word.getAttribute('aria-hidden')).toBe('true');
      if (visible === null) {
        expect(word.textContent).toBe('Overview');
        expect(foot().querySelector('.overview-handle-count')).toBeNull();
      } else {
        expect(word.textContent).toBe(label);
        expect(foot().querySelector('.overview-handle-count')!.textContent).toContain(visible);
      }
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("(f) the open sheet's own handle stays Overview, with the count pending", async () => {
    reads(TWO, 'empty');
    open(390, 390);
    await settle();
    act(() => { fireEvent.click(foot()); });
    const inner = within(sheet()!).getByRole('button', { name: 'Overview' });
    expect(inner.classList.contains('overview-handle')).toBe(true);
    expect(inner.getAttribute('aria-label')).toBe('Overview');
    expect(inner.querySelector('.overview-handle-count, .overview-handle-word')).toBeNull();
  });

  it('(g) ONE read: on a phone the count is on the handle before the sheet ever opens, and opening and closing it reads nothing more', async () => {
    const { timers } = reads(TWO, 'kept');
    open(390, 390);
    await settle();
    expect(sheet(), 'the sheet is closed, so the card is not in the document').toBeNull();
    expect(card()).toBeNull();
    expect(stored(), 'the handle already says how many').toBe('Overview · 2 timers');
    expect(timers).toHaveBeenCalledTimes(1);
    expect(timers).toHaveBeenCalledWith(ID);
    act(() => { fireEvent.click(foot()); });
    await settle();
    const s = sheet()!;
    expect(s.querySelector('[data-timer="7"]'), "the card's section draws the same read").not.toBeNull();
    expect(timers, 'opened: the sheet shares the read').toHaveBeenCalledTimes(1);
    act(() => { fireEvent.click(within(s).getByRole('button', { name: 'Overview' })); });
    await settle();
    expect(sheet()).toBeNull();
    expect(stored()).toBe('Overview · 2 timers');
    expect(timers, 'closed again').toHaveBeenCalledTimes(1);
  });

  it('(g) ONE read: at a desk, a column and a float opened and closed read the timers once', async () => {
    for (const [width, pane] of [[1920, 1400], [1280, 950]] as const) {
      const { timers } = reads(TWO, 'kept');
      open(width, pane);
      await settle();
      if (width === 1280) {
        act(() => { fireEvent.click(button()!); });
        await settle();
        act(() => { fireEvent.click(button()!); });
        await settle();
      }
      expect(timers, `${width}`).toHaveBeenCalledTimes(1);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("(h) a cancel from the card's Timers section re-reads, and the handle's count follows through the shared read", async () => {
    const { timers } = reads(TWO, 'empty');
    timers.mockReset();
    timers.mockResolvedValueOnce(timersBody(TWO)).mockResolvedValue(timersBody([TWO[1]!]));
    const cancel = vi.spyOn(api, 'cancelSessionTimer').mockResolvedValue({ ok: true });
    open(390, 390);
    await settle();
    expect(stored()).toBe('Overview · 2 timers');
    act(() => { fireEvent.click(foot()); });
    const s = sheet()!;
    act(() => { fireEvent.click(within(s).getByRole('button', { name: 'Cancel timer 7' })); });
    await settle();
    expect(cancel).toHaveBeenCalledWith(ID, 7);
    expect(timers, 'the cancel re-read the list').toHaveBeenCalledTimes(2);
    expect(s.querySelector('[data-timer="7"]'), 'the row is gone').toBeNull();
    expect(s.querySelector('[data-timer="8"]')).not.toBeNull();
    // The foot handle reads "Overview" while the sheet is open (it shows the open state too); closed, it names the count.
    act(() => { fireEvent.click(within(s).getByRole('button', { name: 'Overview' })); });
    await settle();
    expect(sheet()).toBeNull();
    expect(stored(), 'the handle follows the shared read').toBe('Overview · 1 timer');
    expect(timers, 'closing the sheet read nothing more').toHaveBeenCalledTimes(2);
  });

  // Review of Task 2, minor 2: a notice standing over an empty list keeps the section drawn, but the pill is the pending
  // count only while one is pending, as the handle is silent at 0.
  it('(h) a notice standing over an empty list keeps the Timers section and draws no count in its heading', async () => {
    const { timers } = reads(ONE, 'empty');
    timers.mockReset();
    timers.mockResolvedValueOnce(timersBody(ONE)).mockResolvedValue(timersBody([]));
    vi.spyOn(api, 'cancelSessionTimer').mockRejectedValue(new ApiError(409, { ok: false, error: 'timer-not-pending' }));
    open(1920, 1400);
    await settle();
    const c = card()!;
    expect(heading(c, /^Timers/)).toHaveAccessibleName('Timers 1');
    act(() => { fireEvent.click(within(c).getByRole('button', { name: 'Cancel timer 7' })); });
    await settle();
    expect(within(c).getByText(TIMERS_WORDS.gone), 'the notice stands').toBeInTheDocument();
    expect(c.querySelector('[data-timer]'), 'over an empty list').toBeNull();
    expect(heading(c, /^Timers/), 'no "Timers 0"').toHaveAccessibleName('Timers');
    expect(c.querySelector('[data-section="timers"] .insp-count')).toBeNull();
  });
});

// Spec 2.9, "Nor at a desk": while the card is not showing (a float closed, or the column folded to its rail) the header's
// Overview button carries the pending count beside its name, in its accessible name too, from the page's one read; open, or
// with none pending or none measured, it is plain "Overview" and draws no count.
describe('the desk button (i)', () => {
  const DESK = [['float closed', 1280, 950], ['column folded to its rail', 1920, 1400]] as const;
  const countSpan = (): Element | null => button()!.querySelector('.keycap-count');
  /** Fold a column to its rail by the button (an open column's button folds it). */
  const foldColumn = (): void => { act(() => { fireEvent.click(button()!); }); };

  for (const [skin, theme] of SKINS) {
    for (const [kind, width, pane] of DESK) {
      const closed = (): void => { if (kind === 'column folded to its rail') foldColumn(); };

      it(`${skin}, ${kind}: (i) the button names two pending timers, in its accessible name and its visible text`, async () => {
        act(() => { setSkin(theme); });
        reads(TWO, 'empty');
        open(width, pane);
        await settle();
        closed();
        expect(button()!.getAttribute('aria-expanded')).toBe('false');
        expect(button()).toHaveAccessibleName('Overview · 2 timers');
        expect(button()!.textContent).toContain('Overview');
        expect(countSpan()!.textContent).toBe('2 timers');
        expect(countSpan()!.getAttribute('aria-hidden')).toBe('true');
      });

      it(`${skin}, ${kind}: (i) the button names one pending timer in the singular`, async () => {
        act(() => { setSkin(theme); });
        reads(ONE, 'empty');
        open(width, pane);
        await settle();
        closed();
        expect(button()).toHaveAccessibleName('Overview · 1 timer');
        expect(countSpan()!.textContent).toBe('1 timer');
      });

      for (const [what, stub] of [['none pending', [] as Record<string, unknown>[]], ['a failed read', 'failed'], ['a read in flight', 'loading']] as const) {
        it(`${skin}, ${kind}: (i) ${what} leaves the button plain Overview with no count span`, async () => {
          act(() => { setSkin(theme); });
          reads(stub as TimersStub, 'empty');
          open(width, pane);
          await settle();
          closed();
          expect(button()).toHaveAccessibleName('Overview');
          expect(countSpan()).toBeNull();
          expect(button()!.textContent).toBe('Overview');
        });
      }
    }

    for (const [kind, width, pane] of [['float open', 1280, 950], ['column open', 1920, 1400]] as const) {
      it(`${skin}, ${kind}: (i) with the card showing the button is plain Overview and the count is the section's alone`, async () => {
        act(() => { setSkin(theme); });
        reads(TWO, 'empty');
        open(width, pane);
        await settle();
        if (kind === 'float open') act(() => { fireEvent.click(button()!); });
        expect(card(), 'the card is showing').not.toBeNull();
        expect(button()!.getAttribute('aria-expanded')).toBe('true');
        expect(button()).toHaveAccessibleName('Overview');
        expect(countSpan(), 'no count span while open').toBeNull();
        expect(button()!.textContent).toBe('Overview');
        expect(heading(card()!, /^Timers/)).toHaveAccessibleName('Timers 2');
      });
    }

    it(`${skin}: (i) a cancel from the Timers section at a float: the button reads one timer once the card closes again`, async () => {
      act(() => { setSkin(theme); });
      const { timers } = reads(TWO, 'empty');
      timers.mockReset();
      timers.mockResolvedValueOnce(timersBody(TWO)).mockResolvedValue(timersBody([TWO[1]!]));
      vi.spyOn(api, 'cancelSessionTimer').mockResolvedValue({ ok: true });
      open(1280, 950);
      await settle();
      expect(button()).toHaveAccessibleName('Overview · 2 timers');
      act(() => { fireEvent.click(button()!); });
      const c = card()!;
      act(() => { fireEvent.click(within(c).getByRole('button', { name: 'Cancel timer 7' })); });
      await settle();
      expect(card()!.querySelector('[data-timer="7"]'), 'the row is gone').toBeNull();
      expect(button(), 'open: plain Overview').toHaveAccessibleName('Overview');
      act(() => { fireEvent.click(button()!); });
      await settle();
      expect(card()).toBeNull();
      expect(button()).toHaveAccessibleName('Overview · 1 timer');
      expect(countSpan()!.textContent).toBe('1 timer');
      expect(timers, 'the cancel read once more, closing read nothing').toHaveBeenCalledTimes(2);
    });
  }

  it('(i) ONE read: the button, the card opened and closed, and a column folded and unfolded read the timers once each', async () => {
    for (const [width, pane] of [[1280, 950], [1920, 1400]] as const) {
      const { timers } = reads(TWO, 'kept');
      open(width, pane);
      await settle();
      expect(button(), `${width}: the button names the count`).toHaveAccessibleName(width === 1280 ? 'Overview · 2 timers' : 'Overview');
      for (let i = 0; i < 2; i += 1) {
        act(() => { fireEvent.click(button()!); });
        await settle();
      }
      expect(button()).toHaveAccessibleName(width === 1280 ? 'Overview · 2 timers' : 'Overview');
      expect(timers, `${width}`).toHaveBeenCalledTimes(1);
      expect(timers).toHaveBeenCalledWith(ID);
      cleanup();
      vi.restoreAllMocks();
    }
  });
});
