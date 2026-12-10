import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { FleetStore } from '../src/stores/fleet';
import { createFleetStore } from '../src/stores/fleet';
import { readFirstRunWire, type FirstRunWire } from '../../shared/firstRun';
import { ApiTimeout, READ_TIMEOUT_MS, api, createApi } from '../src/lib/api';
import { SETUP_READ_MS } from '../src/lib/readLimit';
import { FleetChromeProvider } from '../src/fleet/FleetChrome';
import { FleetFlows } from '../src/fleet/FleetFlows';
import { FirstRunPanel, SetupRoute, useFirstRun } from '../src/fleet/FirstRunPanel';
import { currentFirstRunStep, FIRST_RUN_STATE_LABEL, FIRST_RUN_TEXT } from '../src/fleet/firstRunWords';
import { PROJECT_ADD_TEXT } from '../src/fleet/projectAddWords';
import { navigate } from '../src/lib/router';
import { ROUTES } from '../src/lib/routes';
import { TEST_ROSTER } from './rosterFixture';

const makeStore = (): FleetStore =>
  createFleetStore({
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
  });

const wire = (over: Partial<FirstRunWire> = {}): FirstRunWire => ({
  everRan: false, claude: 'done', project: 'open', session: 'unmeasured',
  claudeCommand: 'overlord setup --claude', signInArmed: false, ...over,
});

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'fleetHealth').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'updates').mockReturnValue(new Promise(() => {}));
  vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const mount = (ui: React.ReactNode): FleetStore => {
  const store = makeStore();
  render(<FleetChromeProvider store={store}>{ui}<FleetFlows /></FleetChromeProvider>);
  act(() => { store.setState({ conn: 'open', sessions: [] }); });
  return store;
};

describe('the words module', () => {
  it('the current step is the first that is not done', () => {
    expect(currentFirstRunStep({ claude: 'done', project: 'open', session: 'open' })).toBe('project');
    expect(currentFirstRunStep({ claude: 'unmeasured', project: 'done', session: 'done' })).toBe('claude');
    expect(currentFirstRunStep({ claude: 'done', project: 'done', session: 'unmeasured' })).toBe('session');
    expect(currentFirstRunStep({ claude: 'done', project: 'done', session: 'done' })).toBeNull();
  });
});

describe('FirstRunPanel', () => {
  it('shows each step with its state label', () => {
    mount(<FirstRunPanel wire={wire()} />);
    expect(screen.getByText(FIRST_RUN_TEXT.heading)).toBeInTheDocument();
    for (const t of [FIRST_RUN_TEXT.claudeTitle, FIRST_RUN_TEXT.projectTitle, FIRST_RUN_TEXT.sessionTitle]) {
      expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    }
    expect(screen.getByText(FIRST_RUN_STATE_LABEL.done)).toBeInTheDocument();
    expect(screen.getByText(FIRST_RUN_STATE_LABEL.open)).toBeInTheDocument();
    expect(screen.getByText(FIRST_RUN_STATE_LABEL.unmeasured)).toBeInTheDocument();
  });

  it('dark: shows the command and no button or link on step 1', () => {
    mount(<FirstRunPanel wire={wire({ claude: 'open', signInArmed: false })} />);
    expect(screen.getByText(FIRST_RUN_TEXT.darkLine)).toBeInTheDocument();
    expect(screen.getByText('overlord setup --claude').tagName).toBe('CODE');
    expect(screen.queryByRole('link', { name: FIRST_RUN_TEXT.armedLink })).toBeNull();
    expect(screen.queryByRole('button', { name: FIRST_RUN_TEXT.armedLink })).toBeNull();
    // Step 1's own row holds neither a button nor a link, whatever its name.
    const row = screen.getByText(FIRST_RUN_TEXT.claudeTitle, { selector: 'h3' }).closest('li') as HTMLElement;
    expect(within(row).queryByRole('button')).toBeNull();
    expect(within(row).queryByRole('link')).toBeNull();
  });

  it('armed: step 1 has a door to /accounts and still shows the command that finishes it (D-9471)', () => {
    navigate('/fleet');
    mount(<FirstRunPanel wire={wire({ claude: 'open', signInArmed: true })} />);
    expect(screen.getByText(FIRST_RUN_TEXT.darkLine)).toBeInTheDocument();
    expect(screen.getByText('overlord setup --claude').tagName).toBe('CODE');
    const door = screen.getByRole('button', { name: FIRST_RUN_TEXT.armedLink });
    fireEvent.click(door);
    expect(window.location.pathname).toBe('/accounts');
  });

  it('step 2 opens the Add project sheet through the door\'s one name, New project', async () => {
    mount(<FirstRunPanel wire={wire()} />);
    expect(screen.queryByLabelText(PROJECT_ADD_TEXT.name)).toBeNull();
    const row = screen.getByText(FIRST_RUN_TEXT.projectTitle, { selector: 'h3' }).closest('li') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: PROJECT_ADD_TEXT.open }));
    await waitFor(() => expect(screen.getByLabelText(PROJECT_ADD_TEXT.name)).toBeInTheDocument());
  });

  it('Start your first session opens the new-session flow', async () => {
    mount(<FirstRunPanel wire={wire({ project: 'done' })} />);
    fireEvent.click(screen.getByRole('button', { name: FIRST_RUN_TEXT.startSession }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });

  it('Start your first session opens the new-session flow on the first known project', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [{ name: 'project-a', workdir: '<projects-root>/project-a' } as never] });
    const store = mount(<FirstRunPanel wire={wire({ project: 'done' })} />);
    // The projects plane reads when the fleet's pools arrive (`useProjectRows`); that is how `knownProjects` fills.
    act(() => { store.setState({ roster: TEST_ROSTER, pools: { listed: true, byProject: {}, enforcement: 'enforced' } }); });
    await waitFor(() => expect(api.projects).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole('button', { name: FIRST_RUN_TEXT.startSession }));
    fireEvent.click(await screen.findByRole('button', { name: /team·max/ }));
    expect(await screen.findByRole('button', { name: /^Start project-a on / })).toBeInTheDocument();
  });
});

describe('one name for the page', () => {
  it('the panel is labelled with the page title, and the unavailable line says a server that never answers', () => {
    mount(<FirstRunPanel wire={wire()} />);
    expect(screen.getByRole('region', { name: 'Set up this box' })).toBeInTheDocument();
    expect(ROUTES.find((r) => r.id === 'setup')?.title).toBe(FIRST_RUN_TEXT.pageTitle);
    expect(FIRST_RUN_TEXT.unavailable).toBe('This server does not answer the first-run steps.');
  });
});

describe('SetupRoute', () => {
  it('draws the panel whatever everRan says', async () => {
    vi.spyOn(api, 'setup').mockResolvedValue(wire({ everRan: true }));
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.heading)).toBeInTheDocument();
  });
  it('heads the page with its own h1 in the loading, ready and unavailable states', async () => {
    vi.spyOn(api, 'setup').mockReturnValueOnce(new Promise(() => {}));
    mount(<SetupRoute />);
    expect(screen.getByRole('heading', { level: 1, name: FIRST_RUN_TEXT.pageTitle })).toBeInTheDocument();
    cleanup();
    vi.spyOn(api, 'setup').mockResolvedValue(wire());
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.heading)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: FIRST_RUN_TEXT.pageTitle })).toBeInTheDocument();
    cleanup();
    vi.spyOn(api, 'setup').mockResolvedValue({ absent: true });
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.unavailable)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: FIRST_RUN_TEXT.pageTitle })).toBeInTheDocument();
  });
  it('says the server cannot answer when the read is absent or fails', async () => {
    vi.spyOn(api, 'setup').mockResolvedValue({ absent: true });
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.unavailable)).toBeInTheDocument();
  });
  it('says so on a failure too', async () => {
    vi.spyOn(api, 'setup').mockRejectedValue(new Error('boom'));
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.unavailable)).toBeInTheDocument();
  });
  it('says so on an answer that is not the wire, never drawing steps with no states (fix round 2)', async () => {
    vi.spyOn(api, 'setup').mockResolvedValue({} as never);
    mount(<SetupRoute />);
    expect(await screen.findByText(FIRST_RUN_TEXT.unavailable)).toBeInTheDocument();
    expect(screen.queryByText(FIRST_RUN_TEXT.heading)).toBeNull();
  });
});

describe('useFirstRun keeps a drawn answer through a re-read that fails (fix round 2)', () => {
  const hook = (setup: () => Promise<unknown>) => {
    vi.spyOn(api, 'setup').mockImplementation(setup as never);
    const store = makeStore();
    const wrapper = ({ children }: { children: React.ReactNode }) => <FleetChromeProvider store={store}>{children}</FleetChromeProvider>;
    return renderHook(({ n }: { n: number }) => useFirstRun(n > 0), { initialProps: { n: 0 }, wrapper });
  };
  it('reads again only when the fleet goes from no session to some (and back), not on every count change (wave 6, m2)', async () => {
    const { rerender } = hook(async () => wire());
    await waitFor(() => expect(api.setup).toHaveBeenCalledTimes(1));
    rerender({ n: 1 });
    await waitFor(() => expect(api.setup).toHaveBeenCalledTimes(2));
    rerender({ n: 2 });
    rerender({ n: 7 });
    await act(async () => { await Promise.resolve(); });
    expect(api.setup).toHaveBeenCalledTimes(2);
    rerender({ n: 0 });
    await waitFor(() => expect(api.setup).toHaveBeenCalledTimes(3));
  });
  it.each([['null', null], ['a number', 7], ['a string', 'ok'], ['true', true]])(
    'a 200 whose body is %s is failed, never left on loading (wave 6, F1)', async (_n, body) => {
      const { result } = hook(async () => body);
      await waitFor(() => expect(result.current.kind).toBe('failed'));
    });
  it('a rejected re-read keeps the ready answer, so the panel is not swapped for the plain block under a click', async () => {
    let next: () => Promise<unknown> = async () => wire();
    const { result, rerender } = hook(() => next());
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    next = async () => { throw new Error('boom'); };
    rerender({ n: 1 });
    await waitFor(() => expect(api.setup).toHaveBeenCalledTimes(2));
    // A macrotask, so every microtask of the re-read's settling has run, not one flush's worth (wave 6, m3).
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(result.current).toEqual({ kind: 'ready', wire: wire() });
  });
  it('a malformed re-read keeps it too', async () => {
    let next: () => Promise<unknown> = async () => wire();
    const { result, rerender } = hook(() => next());
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    next = async () => ({});
    rerender({ n: 1 });
    await waitFor(() => expect(api.setup).toHaveBeenCalledTimes(2));
    // A macrotask, so every microtask of the re-read's settling has run, not one flush's worth (wave 6, m3).
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(result.current).toEqual({ kind: 'ready', wire: wire() });
  });
  it('a first answer that fails is failed, and one that is not the wire is failed too', async () => {
    const a = hook(async () => { throw new Error('boom'); });
    await waitFor(() => expect(a.result.current.kind).toBe('failed'));
    a.unmount();
    const b = hook(async () => ({}));
    await waitFor(() => expect(b.result.current.kind).toBe('failed'));
  });
});

describe('a hung first-run read has its own short limit (wave 6, F2)', () => {
  afterEach(() => { vi.useRealTimers(); });
  const hungSetup = () => createApi((() => new Promise<Response>(() => {})) as unknown as typeof fetch).setup();
  it('the read rejects ApiTimeout at SETUP_READ_MS, well under the 20 s every other GET gets', async () => {
    vi.useFakeTimers();
    expect(SETUP_READ_MS).toBeLessThan(READ_TIMEOUT_MS);
    let out: unknown = 'pending';
    hungSetup().then((v) => { out = v; }, (e: unknown) => { out = e; });
    await vi.advanceTimersByTimeAsync(SETUP_READ_MS - 1);
    expect(out).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toBeInstanceOf(ApiTimeout);
  });
  it('the hook shows loading until then and failed after, so the plain block draws and its door is reachable', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'setup').mockImplementation(hungSetup);
    const store = makeStore();
    const wrapper = ({ children }: { children: React.ReactNode }) => <FleetChromeProvider store={store}>{children}</FleetChromeProvider>;
    const { result } = renderHook(() => useFirstRun(false), { wrapper });
    await act(async () => { await vi.advanceTimersByTimeAsync(SETUP_READ_MS - 1); });
    expect(result.current.kind).toBe('loading');
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(result.current.kind).toBe('failed');
  });
});

describe('readFirstRunWire, the console\'s one reader of the answer (fix round 2)', () => {
  it('passes a whole wire, and one carrying a field a newer server added', () => {
    expect(readFirstRunWire(wire())).toEqual(wire());
    expect(readFirstRunWire({ ...wire(), later: 1 })).toEqual(wire());
  });
  it('reads a newer server\'s step word as unmeasured and its command as said (wave 6, m1)', () => {
    expect(readFirstRunWire({ ...wire(), project: 'maybe', claudeCommand: 'overlord setup --later' }))
      .toEqual(wire({ project: 'unmeasured', claudeCommand: 'overlord setup --later' }));
  });
  it.each([
    ['an empty object', {}],
    ['null', null],
    ['an array', [wire()]],
    ['everRan not a boolean', { ...wire(), everRan: 'no' }],
    ['a step that is not a word', { ...wire(), project: 3 }],
    ['a step missing', { ...wire(), session: undefined }],
    ['an empty command', { ...wire(), claudeCommand: '' }],
    ['a command that is not a string', { ...wire(), claudeCommand: 4 }],
    ['signInArmed missing', { ...wire(), signInArmed: undefined }],
  ])('refuses %s', (_name, body) => {
    expect(readFirstRunWire(body)).toBeNull();
  });
});
