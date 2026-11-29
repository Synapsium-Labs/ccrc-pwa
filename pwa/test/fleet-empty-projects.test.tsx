// Desktop polish wave 206: the projects with no sessions, as each skin's fleet list draws them. The rule has its own
// skin-independent suite (`rollup.test.ts`, "the projects with no sessions"); this one mounts the app at a desk in each
// skin over one fleet (Refined's fleet column; Instrument's table in its project mode, as `instrument-list.test.tsx`
// mounts it, since only a frame places the table), and `FleetCards` alone for the selected-row exception and the
// view-hold key, as `landing-line-hold.test.tsx` does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { INSTRUMENT, REFINED, type SkinId } from '@ccrc/ui';
import type { FleetSession, UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { NO_SESSIONS_FOLD_KEY } from '../src/fleet/foldState';
import { createFleetStore, type FleetState, type FleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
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
  holdKeys.length = 0;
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
const toggle = (): HTMLElement => within(section()!).getByRole('button', { name: /with no sessions$/ });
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
  /** project-z's one row, archived: the operator was reading it when it was archived. */
  const ARCHIVED = sess('z-one', 'project-z', { archivedAt: Math.floor((NOW - HOUR) / 1000) });

  const draw = async (selectedId: string | null, sessions: FleetSession[]) => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [{ name: 'project-a', workdir: '/w/a' }, { name: 'project-z', workdir: '/w/z' }] });
    const store = makeStore();
    act(() => { store.setState({ ...OPEN, sessions }); });
    const view = renderFleet(<FleetCards selectedId={selectedId} onOpen={noop} />, store);
    // project-z's card comes from its own row, so the list needs no `/api/projects` answer; let that read settle.
    await vi.waitFor(() => expect(vi.mocked(api.projects)).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    return { store, view };
  };

  it('a card holding the open session stays in the list while it is open, and moves into the section once it is not', async () => {
    const { view } = await draw('z-one', [FLEET[0]!, ARCHIVED]);
    expect(listedNames()).toContain('project-z');
    expect(section()).toBeNull();
    view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
    expect(listedNames()).not.toContain('project-z');
    expect(toggle().textContent).toContain('1 project with no sessions');
  });

  it('a card in the open section whose row is opened stays in the section, even when a session starts in it, until the selection leaves', async () => {
    const { store, view } = await draw(null, [FLEET[0]!, ARCHIVED]);
    fireEvent.click(toggle());
    expect(sectionNames()).toEqual(['project-z']);
    view.rerender(<FleetCards selectedId="z-one" onOpen={noop} />);
    expect(sectionNames()).toEqual(['project-z']);
    act(() => { store.setState({ sessions: [FLEET[0]!, ARCHIVED, sess('z-two', 'project-z')] }); });
    view.rerender(<FleetCards selectedId="z-one" onOpen={noop} />);
    expect(sectionNames()).toEqual(['project-z']);
    view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
    expect(listedNames()).toContain('project-z');
    expect(section()).toBeNull();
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
