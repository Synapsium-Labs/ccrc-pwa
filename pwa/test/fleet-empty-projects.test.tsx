// Desktop polish wave 206: the projects with no sessions, as each skin's fleet list draws them. The rule has its own
// skin-independent suite (`rollup.test.ts`, "the projects with no sessions"); this one mounts the app at a desk in each
// skin over one fleet (Refined's fleet column; Instrument's table in its project mode, as `instrument-list.test.tsx`
// mounts it, since only a frame places the table), and `FleetCards` alone for the selected-row exception and the
// view-hold key, as `landing-line-hold.test.tsx` does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { INSTRUMENT, REFINED, type SkinId } from '@overlord/ui';
import type { ReactNode } from 'react';
import type { FleetSession, UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { useFleetChrome } from '../src/fleet/FleetChrome';
import { NO_SESSIONS_FOLD_KEY, resetLandingLineOpen } from '../src/fleet/foldState';
import type { LandingCardState } from '../src/fleet/landingLineView';
import { LINE_TITLE, SHEET_DONE } from '../src/fleet/landingWords';
import type { AddOutcome } from '../src/fleet/useProjectRows';
import { createFleetStore, type FleetState, type FleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
import { NONE, deferred, e as entry, onlyView, stateOf, withdrawn } from './landingLineFixture';
import { HOUR, NOW, sess } from './rollupFixture';

const { App } = await import('../src/app');
const { navigate } = await import('../src/lib/router');
const { initSkin, setSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');
const { api } = await import('../src/lib/api');
const { resetAcks } = await import('../src/lib/seen');
const { GROUP_MODE_KEY } = await import('../src/skins/instrument/FleetTable');

/** A desk: the frame places each skin's list column. */
function stubDesk(): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width: 900px') || q.includes('pointer: fine'),
    media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
}

const holdKeys = vi.hoisted((): string[] => []);
vi.mock('../src/fleet/useHoldView', async (load) => {
  const real = await load<typeof import('../src/fleet/useHoldView')>();
  return { useHoldView: (...args: Parameters<typeof real.useHoldView>): void => { holdKeys.push(args[1]); real.useHoldView(...args); } };
});
// Each card's landing line as a case sets it (empty unless a case says so), as `landing-line-hold.test.tsx` mocks it.
const lines = vi.hoisted(() => ({ states: new Map<string, unknown>() as ReadonlyMap<string, unknown>, reload: (): void => {} }));
vi.mock('../src/fleet/useLandingLines', () => ({ LANDING_LINE_POLL_MS: 60_000, useLandingLines: () => lines }));

const makeStore = (): FleetStore => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
});

/** The projects `/api/projects` lists: two with sessions below, two with none. */
const KNOWN = ['project-a', 'project-b', 'project-e', 'project-f'];

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-skin');
  initSkin();
  resetAcks();
  resetLandingLineOpen();
  holdKeys.length = 0;
  lines.states = new Map();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  stubDesk();
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: KNOWN.map((name) => ({ name, workdir: `/w/${name}` })) });
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
  act(() => useFleetStore.setState({ sessions: [], runs: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  act(() => { setSkin(REFINED); });
  window.localStorage.clear();
});

const FLEET: FleetSession[] = [
  sess('quiet-one', 'project-a', { statusUpdatedAt: NOW - 3 * HOUR, bucketSince: NOW - 3 * HOUR }),
  sess('busy-one', 'project-b', { status: 'busy', bucket: 'working', bucketSince: NOW - HOUR }),
];

/** An open fleet with its frames seen; the pools frame is what starts the `/api/projects` read (`useProjectRows`). */
const OPEN: Partial<FleetState> = {
  conn: 'open', fleetFrameSeen: true, runsFrameSeen: true, runs: [],
  pools: { listed: true, byProject: {}, enforcement: 'enforced' },
};

/** The app at a desk in `skin` over `sessions`, once `/api/projects` has landed: each skin's own fleet list, Instrument's
 *  table in `mode` (project unless a case says status). */
async function mount(skin: SkinId, sessions: FleetSession[] = FLEET, mode: 'project' | 'status' = 'project'): Promise<FleetStore> {
  act(() => { setSkin(skin); });
  if (skin === INSTRUMENT) window.localStorage.setItem(GROUP_MODE_KEY, mode);
  act(() => { useFleetStore.setState({ ...OPEN, sessions }); });
  navigate('/');
  render(<App />);
  await vi.waitFor(() => expect(vi.mocked(api.projects)).toHaveBeenCalled());
  if (mode === 'project') await screen.findByRole('button', { name: /with no sessions$/ });
  return useFleetStore;
}

const list = (): HTMLElement => document.querySelector<HTMLElement>('.fleet-list')!;
const section = (): HTMLElement | null => list().querySelector<HTMLElement>(':scope > .fleet-no-sessions');
const toggle = (): HTMLElement => section()!.querySelector<HTMLElement>(':scope > .fleet-no-sessions-toggle')!;
/** The names of the cards drawn in the list itself, and in the section. */
const listedNames = (): string[] => [...list().querySelectorAll(':scope > .proj-card .proj-card-name')].map((n) => n.textContent ?? '');
const sectionNames = (): string[] => [...(section()?.querySelectorAll('.proj-card .proj-card-name') ?? [])].map((n) => n.textContent ?? '');

describe.each([REFINED, INSTRUMENT] as const)('the projects with no sessions in the %s fleet list', (skin) => {
  it('the section\'s position: one disclosure after every other card', async () => {
    await mount(skin);
    // The skin's own list: Instrument's table in its project mode, Refined's column with no table.
    expect(list().closest('.ins-table')?.getAttribute('data-mode') ?? null).toBe(skin === INSTRUMENT ? 'project' : null);
    expect(list().lastElementChild).toBe(section());
    expect(listedNames().sort()).toEqual(['project-a', 'project-b']);
  });

  it('its default: collapsed, its cards not drawn', async () => {
    await mount(skin);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(sectionNames()).toEqual([]);
    expect(screen.queryByText('project-e')).toBeNull();
  });

  it('the count in its title: what it holds and how many', async () => {
    await mount(skin);
    expect(toggle().textContent).toContain('2 projects with no sessions');
  });

  it('open, it draws those projects\' cards as the list does, and their + still starts a session', async () => {
    await mount(skin);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(sectionNames()).toEqual(['project-e', 'project-f']);
    fireEvent.click(within(section()!).getByRole('button', { name: /New workspace on project-e/i }));
    expect(await screen.findByText('Add a workspace to project-e')).toBeInTheDocument();
  });

  it('its stored choice: kept per device in the fold set, across a remount', async () => {
    await mount(skin);
    fireEvent.click(toggle());
    expect(JSON.parse(window.localStorage.getItem('ccrc.fleet-folded.v1') ?? '[]')).toEqual([NO_SESSIONS_FOLD_KEY]);
    cleanup();
    await mount(skin);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle());
    expect(JSON.parse(window.localStorage.getItem('ccrc.fleet-folded.v1') ?? '[]')).toEqual([]);
  });

  it('a storage that refuses still toggles for the page', async () => {
    await mount(skin);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage refused'); });
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(sectionNames()).toEqual(['project-e', 'project-f']);
  });

  it('a project leaves the section the moment a session appears in it, and comes back when the last goes', async () => {
    const store = await mount(skin);
    act(() => { store.setState({ sessions: [...FLEET, sess('e-one', 'project-e')] }); });
    expect(listedNames()).toContain('project-e');
    expect(toggle().textContent).toContain('1 project with no sessions');
    act(() => { store.setState({ sessions: FLEET }); });
    expect(listedNames()).not.toContain('project-e');
    expect(toggle().textContent).toContain('2 projects with no sessions');
  });

  // Review 4387 F2, F3: with view transitions off (reduced motion, or a browser with none, as here), opening a row draws
  // the selection inside the click's own handler, before the hand's zero timeout. The press holds the card it is on until
  // then, so a pointer tap on an archived row of a card in the open section opens that row and the card stays there, as
  // Enter does with focus on the row.
  it('a pointer tap on an archived row of a card in the open section opens it, and the card stays in the section', async () => {
    const zOne = sess('z-one', 'project-z', { archivedAt: Math.floor((NOW - HOUR) / 1000) });
    await mount(skin, [...FLEET, zOne]);
    fireEvent.click(toggle());
    expect(sectionNames()).toContain('project-z');
    const card = [...section()!.querySelectorAll<HTMLElement>('section.proj-card')]
      .find((c) => c.querySelector('.proj-card-name')?.textContent === 'project-z')!;
    // Its project has no live member, so its card is rolled up (D-6088): open it, then its Archived fold.
    expect(within(card).queryByRole('button', { name: /archived \(1\)/i })).toBeNull();
    fireEvent.click(card.querySelector<HTMLElement>('.proj-card-toggle')!);
    fireEvent.click(within(card).getByRole('button', { name: /archived \(1\)/i }));
    const row = within(card).getByText('z-one');
    fireEvent.pointerDown(row);
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(location.pathname).toBe('/s/z-one');
    // The selection has drawn; the hand's timeout has not run yet.
    expect(sectionNames()).toContain('project-z');
    expect(row.isConnected).toBe(true);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(sectionNames()).toContain('project-z');
    expect(listedNames()).not.toContain('project-z');
  });
});

describe('Instrument\'s Status view', () => {
  it('draws no project list, so no section', async () => {
    await mount(INSTRUMENT, FLEET, 'status');
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector('.ins-table')?.getAttribute('data-mode')).toBe('status');
    expect(document.querySelector('.fleet-no-sessions')).toBeNull();
    expect(document.querySelector('.proj-card')).toBeNull();
  });
});

describe('the selected row (D-6090) and the view-hold key', () => {
  const noop = (): void => {};
  /** The rows a case's taps opened, in order. */
  const opened: string[] = [];
  const onOpen = (id: string): void => { opened.push(id); };
  /** project-z's one row, archived: the operator was reading it when it was archived. */
  const ARCHIVED = sess('z-one', 'project-z', { archivedAt: Math.floor((NOW - HOUR) / 1000) });

  /** `FleetCards` alone, over `sessions`, with `known` from `/api/projects` once it lands, and `extra` drawn beside it. */
  const draw = async (
    selectedId: string | null, sessions: FleetSession[], known: string[] = ['project-a', 'project-z'], extra: ReactNode = null,
  ) => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: known.map((name) => ({ name, workdir: `/w/${name}` })) });
    opened.length = 0;
    const store = makeStore();
    act(() => { store.setState({ ...OPEN, sessions }); });
    const view = renderFleet(<><FleetCards selectedId={selectedId} onOpen={onOpen} />{extra}</>, store);
    await vi.waitFor(() => expect(vi.mocked(api.projects)).toHaveBeenCalled());
    await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
    const redraw = (id: string | null): void => { view.rerender(<><FleetCards selectedId={id} onOpen={onOpen} />{extra}</>); };
    return { store, view, redraw };
  };
  const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); }); };
  /** A control inside `project`'s card, wherever it is drawn. */
  const plusOf = (project: string): HTMLElement => screen.getByRole('button', { name: new RegExp(`New workspace on ${project}`, 'i') });
  /** Focus leaves every card for the page, as a tap on nothing does. */
  const leave = async (): Promise<void> => {
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await settled();
  };
  const settled = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  /** A stacked sheet's focus settles after a timer (`sheet-stacked-focus.test.tsx`'s settle). */
  const stackSettle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
  /** A pointer tap with no focus call, as a browser that does not focus on a press sends it: press, release, click. */
  const tap = async (el: HTMLElement): Promise<void> => {
    fireEvent.pointerDown(el);
    fireEvent.pointerUp(el);
    fireEvent.click(el);
    await settled();
  };
  /** `project`'s card head toggle, wherever the card is drawn. */
  const headOf = (project: string): HTMLElement => [...document.querySelectorAll('section.proj-card')]
    .find((c) => c.querySelector('.proj-card-name')?.textContent === project)!.querySelector<HTMLElement>('.proj-card-toggle')!;

  it('a card holding the open session stays in the list while it is open, and moves into the section once it is not', async () => {
    const { redraw } = await draw('z-one', [FLEET[0]!, ARCHIVED]);
    expect(listedNames()).toContain('project-z');
    expect(section()).toBeNull();
    redraw(null);
    expect(listedNames()).not.toContain('project-z');
    expect(toggle().textContent).toContain('1 project with no sessions');
  });

  // Review 4380 F1: the hold honours the last place only for the card that held the same open session on the last draw.
  it('the selection arriving before its row (the New session sheet\'s named path): the card is drawn in the list once its row lands', async () => {
    const { store, redraw } = await draw(null, [FLEET[0]!], ['project-a', 'project-b']);
    expect(sectionNames()).toEqual([]);
    expect(toggle().textContent).toContain('1 project with no sessions');
    // The sheet navigates on the answer: the id is open before any row carries it.
    redraw('b-new');
    act(() => { store.setState({ sessions: [FLEET[0]!, sess('b-new', 'project-b', { archivedAt: Math.floor(NOW / 1000) })] }); });
    redraw('b-new');
    expect(listedNames()).toContain('project-b');
    expect(section()).toBeNull();
  });

  it('a deep link to a session newer than the snapshot: the card is drawn in the list once its row lands', async () => {
    const { store, redraw } = await draw('z-new', [FLEET[0]!, ARCHIVED]);
    expect(listedNames()).not.toContain('project-z');
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-new', 'project-z', { archivedAt: Math.floor(NOW / 1000) })] }); });
    redraw('z-new');
    expect(listedNames()).toContain('project-z');
  });

  // Review 4380 F2, F3: a card does not move between the list and the section while focus is inside it or a sheet opened
  // from it is open; it moves on the first draw after the last hold lets go (review 4384 A1: here, focus and then the
  // selection, which the card also holds once its row is opened).
  it('a card in the open section that focus is in stays there when its row is opened and a session starts in it, and moves once focus and the selection have both left it', async () => {
    const { store, redraw } = await draw(null, [FLEET[0]!, ARCHIVED]);
    fireEvent.click(toggle());
    act(() => { plusOf('project-z').focus(); });
    redraw('z-one');
    expect(sectionNames()).toEqual(['project-z']);
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    redraw('z-one');
    expect(sectionNames()).toEqual(['project-z']);
    await leave();
    redraw('z-one');
    expect(sectionNames()).toEqual(['project-z']);
    redraw(null);
    expect(listedNames()).toContain('project-z');
    expect(section()).toBeNull();
  });

  // Review 4384 E2: a tap alone names the hand (WebKit moves no focus on a press of a button). Review 4387 F5: it is the
  // tap, press then click, not the press alone.
  it('a pointer tap on a card\'s control, with no focus moved, puts the hand on that card', async () => {
    const { store, redraw } = await draw(null, [FLEET[0]!, ARCHIVED]);
    fireEvent.click(toggle());
    await tap(headOf('project-z'));
    expect(document.activeElement).toBe(document.body);
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    redraw(null);
    expect(sectionNames()).toEqual(['project-z']);
  });

  // Review 4387 F1: a press that never ends in a click leaves the hand as if there had been no press, so a focus that
  // moves after it acts at once. Only the primary button's press counts; every other ends with no click.
  const pressWithNoClick: ReadonlyArray<readonly [string, (el: HTMLElement) => Promise<void>]> = [
    ['a right button press (its context menu, no click)', async (el) => {
      fireEvent.pointerDown(el, { button: 2 }); fireEvent.contextMenu(el, { button: 2 }); fireEvent.pointerUp(el, { button: 2 });
    }],
    ['a middle button press (an auxclick, no click)', async (el) => {
      fireEvent.pointerDown(el, { button: 1 }); fireEvent.pointerUp(el, { button: 1 });
      fireEvent(el, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    }],
    ['a ctrl press of the primary button (a context menu, no click)', async (el) => {
      fireEvent.pointerDown(el, { button: 0, ctrlKey: true }); fireEvent.contextMenu(el, { button: 0, ctrlKey: true });
      fireEvent.pointerUp(el, { button: 0, ctrlKey: true });
    }],
    ['a mouse press released with no click (a disabled control, a release outside the window)', async (el) => {
      fireEvent.pointerDown(el, { pointerType: 'mouse' }); fireEvent.pointerUp(el, { pointerType: 'mouse' });
      await settled();
    }],
    ['a touch press released with no click after the tap wait', async (el) => {
      fireEvent.pointerDown(el, { pointerType: 'touch' }); fireEvent.pointerUp(el, { pointerType: 'touch' });
      await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    }],
    ['a press while the window loses focus', async (el) => {
      fireEvent.pointerDown(el); fireEvent.blur(window);
    }],
  ];
  it.each(pressWithNoClick)('%s on one card, then a focus moved into a card of the open section: the hand is on that card at once', async (_, press) => {
    const { store, redraw } = await draw(null, [FLEET[0]!, ARCHIVED]);
    fireEvent.click(toggle());
    await press(headOf('project-a'));
    const plus = plusOf('project-z');
    act(() => { plus.focus(); });
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    redraw(null);
    expect(sectionNames()).toEqual(['project-z']);
    expect(plus.isConnected).toBe(true);
    expect(document.activeElement).toBe(plus);
  });

  // Review 4384 P1: a card the hand held moves on the first draw after a tap has landed, never between the press and its
  // click, so nothing moves under the pointer.
  const BUSY = { status: 'busy', bucket: 'working', bucketSince: NOW - HOUR } as const;
  const twoCards = [sess('y-one', 'project-y', BUSY), sess('x-one', 'project-x', BUSY)];
  // Y's last row archived; X's row dead, which ranks after an archived row (`BUCKET_RANK`), so Y stays the card above.
  const archiveY = [
    sess('y-one', 'project-y', { archivedAt: Math.floor(NOW / 1000), bucket: 'archived' }),
    sess('x-one', 'project-x', { status: 'dead', bucket: 'dead', statusUpdatedAt: NOW - 60_000, bucketSince: NOW - 60_000 }),
  ];

  it('archive the last row of a listed card from inside it, then tap a row in the card below: the tap opens that row, and the card moves after it', async () => {
    const { store } = await draw(null, twoCards, ['project-x', 'project-y']);
    await tap(screen.getByText('y-one'));
    act(() => { store.setState({ sessions: archiveY }); });
    expect(listedNames()).toEqual(['project-y', 'project-x']);
    const row = screen.getByText('x-one');
    fireEvent.pointerDown(row);
    // The press is down: nothing has moved under it.
    expect(listedNames()).toContain('project-y');
    expect(row.isConnected).toBe(true);
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(opened).toEqual(['y-one', 'x-one']);
    await settled();
    expect(listedNames()).not.toContain('project-y');
    expect(listedNames()).toContain('project-x');
  });

  it('a touch scroll that starts on another card changes nothing: the held card stays, and the first tap after it lands', async () => {
    const { store } = await draw(null, twoCards, ['project-x', 'project-y']);
    await tap(screen.getByText('y-one'));
    act(() => { store.setState({ sessions: archiveY }); });
    const row = screen.getByText('x-one');
    // The browser takes the touch for a scroll and cancels the press.
    fireEvent.pointerDown(row);
    fireEvent.pointerCancel(row);
    await settled();
    expect(listedNames()).toContain('project-y');
    fireEvent.pointerDown(row);
    expect(listedNames()).toContain('project-y');
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(opened).toEqual(['y-one', 'x-one']);
    await settled();
    expect(listedNames()).not.toContain('project-y');
  });

  // Review 4387 F4: Chrome's order, where the press moves focus onto the pressed button before its click. The focus that
  // arrives during the press waits for the tap like the press itself, so the held card does not move under the pointer.
  it('a press that moves focus onto the pressed row before its click (Chrome\'s order): nothing moves until the tap lands', async () => {
    const { store } = await draw(null, twoCards, ['project-x', 'project-y']);
    await tap(screen.getByText('y-one'));
    act(() => { store.setState({ sessions: archiveY }); });
    const row = screen.getByText('x-one');
    const button = row.closest('button')!;
    fireEvent.pointerDown(row);
    act(() => { button.focus(); });
    await settled();
    expect(document.activeElement).toBe(button);
    expect(listedNames()).toEqual(['project-y', 'project-x']);
    expect(row.isConnected).toBe(true);
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(opened).toEqual(['y-one', 'x-one']);
    await settled();
    expect(listedNames()).toEqual(['project-x']);
  });

  // Review 4387 F1: a press that ends with no click is as if there had been none, so its own card says nothing.
  it('a mouse press on another card released with no click names no card: the card the hand is on stays held', async () => {
    const { store } = await draw(null, twoCards, ['project-x', 'project-y']);
    await tap(screen.getByText('y-one'));
    act(() => { store.setState({ sessions: archiveY }); });
    const row = screen.getByText('x-one');
    fireEvent.pointerDown(row, { pointerType: 'mouse' });
    fireEvent.pointerUp(row, { pointerType: 'mouse' });
    await settled();
    act(() => { store.setState({ sessions: [...archiveY] }); });
    expect(listedNames()).toEqual(['project-y', 'project-x']);
    expect(opened).toEqual(['y-one']);
  });

  // Review 4387 F2: the card a press is down on is held until its tap lands, beside the card the hand is already on.
  it('a fleet frame between the press and its click: the pressed card and the card the hand is on both stay, and the tap lands', async () => {
    const yArchived = sess('y-one', 'project-y', { archivedAt: Math.floor(NOW / 1000), bucket: 'archived' });
    const { store } = await draw(null, [sess('y-one', 'project-y', BUSY), ARCHIVED], ['project-y', 'project-z']);
    await tap(screen.getByText('y-one'));
    act(() => { store.setState({ sessions: [yArchived, ARCHIVED] }); });
    fireEvent.click(toggle());
    expect([listedNames(), sectionNames()]).toEqual([['project-y'], ['project-z']]);
    const head = headOf('project-z');
    fireEvent.pointerDown(head);
    // A session starts in project-z while the press is down: nothing moves under it.
    act(() => { store.setState({ sessions: [yArchived, ARCHIVED, sess('z-two', 'project-z', BUSY)] }); });
    expect([listedNames(), sectionNames()]).toEqual([['project-y'], ['project-z']]);
    expect(head.isConnected).toBe(true);
    fireEvent.pointerUp(head);
    fireEvent.click(head);
    await settled();
    // The tap landed: the hand is on project-z alone, and project-y goes by its sources.
    expect(listedNames()).toEqual([]);
    expect(sectionNames().sort()).toEqual(['project-y', 'project-z']);
  });

  it('withdrawing the last landing entry of a listed project with no sessions: the sheet\'s answer and its focus survive', async () => {
    const only = entry(104, { project: 'project-e' });
    lines.states = new Map<string, LandingCardState>([['project-e', stateOf(onlyView([only], { project: 'project-e' }))]]);
    vi.spyOn(api, 'landingWithdraw').mockResolvedValue(withdrawn(only));
    const { redraw } = await draw(null, [FLEET[0]!], ['project-a', 'project-e']);
    expect(listedNames()).toContain('project-e');
    // Desktop polish wave 216: the card draws the line's marker, which opens the line in a sheet.
    const marker = screen.getByRole('button', { name: 'Landing line of project-e: 1 in the landing line' });
    act(() => { marker.focus(); });
    fireEvent.click(marker);
    const lineSheet = screen.getByRole('dialog', { name: 'Landing line of project-e' });
    const region = within(lineSheet).getByRole('region', { name: 'Landing line of project-e' });
    fireEvent.click(within(region).getByRole('button', { name: LINE_TITLE }));
    const door = within(region).getByRole('button', { name: 'Withdraw #104 from project-e\'s landing line' });
    act(() => { door.focus(); });
    fireEvent.click(door);
    // The stacked sheet's focus moves at its open autofocus event (D-9224), so the case lets a timer pass, as
    // `sheet-stacked-focus.test.tsx` does, before it reads where the focus is.
    await stackSettle();
    const dialog = screen.getByRole('dialog', { name: 'Withdraw #104?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    // The re-read answers no open entry.
    lines.states = new Map<string, LandingCardState>([['project-e', NONE]]);
    redraw(null);
    expect(screen.getByRole('dialog', { name: 'Withdraw #104?' }).textContent).toContain(SHEET_DONE(104));
    // Wave 216: the withdraw sheet stacks over the line's sheet and holds the focus (D-9224; fix round 1, F2).
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(listedNames()).toContain('project-e');
    // Done: the line's sheet stays open and says the line is empty, and the focus the line gives back lands inside that
    // sheet, never on the marker behind its scrim (fix round 1, F1); closing the sheet gives the focus to the card, whose
    // marker went with the line; the card moves into the section once focus leaves it.
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw #104?' })).getByRole('button', { name: 'Done' }));
    await stackSettle();
    expect((document.activeElement as HTMLElement | null)?.isConnected).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Landing line of project-e' }).contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Landing line of project-e' }).textContent).toContain('Nothing is in the landing line now.');
    expect(listedNames()).toContain('project-e');
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Landing line of project-e' }), { key: 'Escape' });
    await flush();
    expect(screen.queryByRole('dialog', { name: 'Landing line of project-e' })).toBeNull();
    expect(document.activeElement?.closest('section.proj-card')?.querySelector('.proj-card-name')?.textContent).toBe('project-e');
    redraw(null);
    expect(listedNames()).toContain('project-e');
    await leave();
    redraw(null);
    expect(listedNames()).not.toContain('project-e');
  });

  it('the + on a project in the open section: the add sheet\'s focus return finds its opener', async () => {
    const answer = deferred<{ named: false }>();
    vi.spyOn(api, 'workspaceAdd').mockReturnValue(answer.promise as never);
    await draw(null, [FLEET[0]!], ['project-a', 'project-e']);
    fireEvent.click(toggle());
    act(() => { plusOf('project-e').focus(); });
    fireEvent.click(plusOf('project-e'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await flush();
    await act(async () => { answer.resolve({ named: false }); });
    await flush();
    expect(screen.queryByText('Add a workspace to project-e')).toBeNull();
    expect(document.activeElement).toBe(plusOf('project-e'));
    expect(sectionNames()).toEqual(['project-e']);
  });

  // Review 4380 F4 and F3: the rule's extras as FleetCards feeds them, rendered; and one tap moves a card once.
  it('an open landing entry keeps a project with no sessions in the list; once the entry is gone it goes into the section', async () => {
    lines.states = new Map<string, LandingCardState>([['project-e', stateOf(onlyView([entry(104, { project: 'project-e' })], { project: 'project-e' }))]]);
    const { redraw } = await draw(null, [FLEET[0]!], ['project-a', 'project-e']);
    expect(listedNames()).toContain('project-e');
    lines.states = new Map<string, LandingCardState>([['project-e', NONE]]);
    redraw(null);
    expect(listedNames()).not.toContain('project-e');
  });

  /** The chrome's own add, called as the New session sheet calls it: no card's sheet, no focus in a card. */
  const adder: { add: ((p: string) => Promise<AddOutcome>) | null } = { add: null };
  function AddProbe(): ReactNode { adder.add = useFleetChrome().projects.addWorkspace; return null; }

  it('the + in flight keeps the card listed, and an answer before the frame keeps it listed until the row lands (one move)', async () => {
    const answer = deferred<{ named: false }>();
    vi.spyOn(api, 'workspaceAdd').mockReturnValue(answer.promise as never);
    const { store } = await draw(null, [FLEET[0]!], ['project-a', 'project-e'], <AddProbe />);
    expect(listedNames()).not.toContain('project-e');
    let added: Promise<AddOutcome> | null = null;
    act(() => { added = adder.add!('project-e'); });
    expect(listedNames()).toContain('project-e');
    await act(async () => { answer.resolve({ named: false }); await added; });
    expect(listedNames()).toContain('project-e');
    act(() => { store.setState({ sessions: [FLEET[0]!, sess('e-one', 'project-e')] }); });
    expect(listedNames()).toContain('project-e');
    // The bridge ended with the row: once the row goes, the card goes back into the section.
    act(() => { store.setState({ sessions: [FLEET[0]!] }); });
    expect(listedNames()).not.toContain('project-e');
  });

  it('a failed add puts the card back into the section', async () => {
    const answer = deferred<{ named: false }>();
    vi.spyOn(api, 'workspaceAdd').mockReturnValue(answer.promise as never);
    await draw(null, [FLEET[0]!], ['project-a', 'project-e'], <AddProbe />);
    let added: Promise<AddOutcome> | null = null;
    act(() => { added = adder.add!('project-e'); });
    expect(listedNames()).toContain('project-e');
    await act(async () => { answer.reject(new Error('refused')); await added; });
    expect(listedNames()).not.toContain('project-e');
  });

  // Review 4380 A3: the title counts only the cards in the section that hold nothing live.
  it('the title does not count a card the hold keeps in the section while a session runs in it', async () => {
    const { store, redraw } = await draw(null, [FLEET[0]!, ARCHIVED], ['project-a', 'project-f', 'project-z']);
    fireEvent.click(toggle());
    expect(toggle().textContent).toContain('2 projects with no sessions');
    act(() => { plusOf('project-z').focus(); });
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    redraw(null);
    // The tree's order: the card with a live row ranks first.
    expect(sectionNames().sort()).toEqual(['project-f', 'project-z']);
    // Review 4384 T1: the held card is named apart, so no number is false.
    expect(toggle().textContent).toContain('1 project with no sessions, 1 in use');
  });

  it('the title at zero: the only card in the section is held there with a session running, and the title says so', async () => {
    const { store, redraw } = await draw(null, [FLEET[0]!, ARCHIVED]);
    fireEvent.click(toggle());
    expect(toggle().textContent).toContain('1 project with no sessions');
    act(() => { plusOf('project-z').focus(); });
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    redraw(null);
    expect(sectionNames()).toEqual(['project-z']);
    expect(toggle().textContent).toContain('1 project in use');
    expect(toggle().textContent).not.toMatch(/\d+ projects? with no sessions/);
  });

  it('the hold key carries the section\'s members and its fold, and a fleet with no such project keeps today\'s key', async () => {
    const { store, view } = await draw(null, [FLEET[0]!, ARCHIVED]);
    expect(holdKeys.at(-1)).toMatch(/\|#no-sessions:closed:project-z$/);
    fireEvent.click(toggle());
    expect(holdKeys.at(-1)).toMatch(/\|#no-sessions:open:project-z$/);
    act(() => { store.setState({ sessions: [FLEET[0]!, sess('z-two', 'project-z')] }); });
    view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
    expect(holdKeys.at(-1)).not.toContain('#no-sessions');
  });
});
