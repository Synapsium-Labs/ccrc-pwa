// D-8121: browser MCP servers off by default — the console's half. The words module's readers (`browserMcpView`,
// `browserBoxOf`, `browserFleetCount`), the Settings › Automation › Browser tools card, the session's Browser tools switch
// in the overview card (desktop polish wave 232; a sheet until then: its write is `api.route(id, 'browser', …)`, a 501
// said in words) and the New session sheet's Browser field.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import type { BoxSettingName, BoxSettingRowV2, BoxSettingsDocV2, BoxSettingsRead, FleetSession, NodeWire } from '../../shared/api';
import { BOX_SETTING_SPECS, BROWSER_MCP_SERVERS_DEFAULT } from '../../shared/api';
import { ApiError, api } from '../src/lib/api';
import { useFleetStore } from '../src/stores/fleet';
import { BrowserToolsSection } from '../src/fleet/BrowserToolsSection';
import {
  BROWSER_SWITCH_TEXT, BROWSER_TEXT, browserBoxOf, browserCountLine, browserFleetCount, browserLine, browserMcpView,
  browserSwitchNote, browserSwitchOn, browserSwitchWrite,
} from '../src/fleet/browserMcpWords';
import { DOOR_EVENT } from '../src/command/door';
import { PANE_SCOPE_STOP_ANCHOR } from '../src/fleet/paneScopeStopWords';
import { sessionMenu } from '../src/session/sessionMenu';
import { fleetSession } from './fleetFixture';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';
import { node } from './settingsViewFixture';

/** The shell's one updates poll, as the switch reads it (`useChromeUpdatesIfMounted`): none mounted unless a case sets it. */
const chromeUpdates = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('../src/fleet/FleetChrome', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/fleet/FleetChrome')>()),
  useChromeUpdatesIfMounted: () => chromeUpdates.value,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  chromeUpdates.value = undefined;
  act(() => useFleetStore.setState({ sessions: [] }));
});

const route = (fields: Record<string, string>, unreadable: string[] = []): FleetSession['route'] =>
  ({ fields, degraded: null, inert: [], unreadable } as unknown as FleetSession['route']);
const live = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({ presence: 'alive', ...over });

/** A fleet node whose box settings document names the two browser settings as given. */
const fleetNode = (rows: Partial<Record<'CCRC_BROWSER_MCP_DEFAULT' | 'CCRC_BROWSER_MCP_SERVERS', BoxSettingRowV2>> = {}): NodeWire => {
  const settings: BoxSettingRowV2[] = (Object.entries(BOX_SETTING_SPECS) as [BoxSettingName, { cls: string }][])
    .filter(([, t]) => t.cls !== 'omit')
    .map(([key, t]) => rows[key as keyof typeof rows]
      ?? (t.cls === 'is-set' ? { key, state: 'ok', from: 'default' } as const : { key, state: 'ok', value: key === 'CCRC_BROWSER_MCP_DEFAULT' ? 'off' : '1', from: 'default' } as const));
  const doc: BoxSettingsDocV2 = {
    v: 2, at: 1, reader: 'timer', settings, deadline: { plainMs: 1, minMs: 1, maxMs: 1 },
    backups: { state: 'ok', kept: 0, withData: 0, bytes: 0 }, disk: { state: 'ok', availBytes: 1, sizeBytes: 2 },
  };
  return { ...node(), settings: { state: 'ok', doc, ageS: 60, stale: false } as BoxSettingsRead };
};

describe('browserMcpView: what a session asked and what its run applied (D-8121)', () => {
  it('reads the route field, the record, and a change waiting for the next start', () => {
    expect(browserMcpView(live({ route: route({ browser: 'on' }), browserMcp: 'off' }))).toEqual({ asked: 'on', askedUnreadable: false, applied: 'off', next: 'on', queued: true });
    expect(browserMcpView(live({ route: route({ browser: 'off' }), browserMcp: 'off' }))).toMatchObject({ queued: false });
    expect(browserMcpView(live({ route: null, browserMcp: null }))).toEqual({ asked: null, askedUnreadable: false, applied: 'none', next: null, queued: false });
    expect(browserMcpView(live({ route: null }))).toMatchObject({ applied: 'unknown' });   // an older server: no key
    expect(browserMcpView(live({ route: route({ browser: 'maybe' }), browserMcp: 'on' }))).toMatchObject({ asked: null, queued: false });
    expect(browserMcpView(live({ route: route({}, ['browser']), browserMcp: 'on' }))).toMatchObject({ askedUnreadable: true, queued: false });
    expect(browserMcpView(live({ route: route({}, ['browser']), browserMcp: 'on' }), 'off')).toMatchObject({ next: null, queued: false });
  });

  it('a session with no field of its own follows the box default, and a change of it waits for the next start', () => {
    // A pane spawned before ccd managed the servers (`none`) runs them; a default of off is a change at its next start.
    expect(browserMcpView(live({ route: null, browserMcp: null }), 'off')).toMatchObject({ next: 'off', queued: true });
    expect(browserMcpView(live({ route: null, browserMcp: null }), 'on')).toMatchObject({ next: 'on', queued: false });
    // The box default flipped after the pane started.
    expect(browserMcpView(live({ route: null, browserMcp: 'off' }), 'on')).toMatchObject({ next: 'on', queued: true });
    expect(browserMcpView(live({ route: null, browserMcp: 'off' }), 'off')).toMatchObject({ queued: false });
    // Its own field wins over the box default.
    expect(browserMcpView(live({ route: route({ browser: 'on' }), browserMcp: 'on' }), 'off')).toMatchObject({ next: 'on', queued: false });
    expect(browserLine(browserMcpView(live({ route: null, browserMcp: null }), 'off')))
      .toBe('This run started before Overlord managed browser tools, so it has what its account enables. It follows the box default, off, from its next restart.');
  });

  it('says it in one line', () => {
    expect(browserLine(browserMcpView(live({ route: route({ browser: 'on' }), browserMcp: 'off' }))))
      .toBe('Browser tools are off in this run. Asked: on, at its next restart.');
    expect(browserLine(browserMcpView(live({ route: null, browserMcp: 'off' })))).toBe('Browser tools are off in this run. It follows the box default.');
  });
});

describe('browserBoxOf and the count (D-8121)', () => {
  it('reads the fleet node\'s default and whether the list is its own', () => {
    expect(browserBoxOf([fleetNode()])).toEqual({ default: 'off', servers: 'default' });
    expect(browserBoxOf([fleetNode({
      CCRC_BROWSER_MCP_DEFAULT: { key: 'CCRC_BROWSER_MCP_DEFAULT', state: 'ok', value: 'on', from: 'file' },
      CCRC_BROWSER_MCP_SERVERS: { key: 'CCRC_BROWSER_MCP_SERVERS', state: 'ok', from: 'file' },
    })])).toEqual({ default: 'on', servers: 'custom' });
    expect(browserBoxOf([node()])).toEqual({ default: null, servers: null });   // a node that reports no settings
    expect(browserBoxOf([{ ...fleetNode(), role: 'server' }])).toEqual({ default: null, servers: null });
  });

  it('counts the running sessions that run the servers, the ones that predate the record and the ones waiting', () => {
    const c = browserFleetCount([
      live({ id: 'a', browserMcp: 'on' }), live({ id: 'b', browserMcp: 'off' }), live({ id: 'c', browserMcp: null }),
      live({ id: 'd', browserMcp: 'off', route: route({ browser: 'on' }) }),
      fleetSession({ id: 'e', presence: 'asleep', browserMcp: 'on' }),
    ]);
    // A pane with no record runs what its account enables, which the console cannot see: counted apart, never as using.
    expect(c).toEqual({ running: 4, using: 1, queued: 1, unrecorded: 1 });
    expect(browserCountLine(c)).toBe('1 of 4 running sessions uses a browser. 1 more started before Overlord managed browser tools and runs what its account enables. 1 will change at its next start.');
    // With the box default read (off), the unrecorded pane's next start is a change too.
    expect(browserFleetCount([live({ id: 'c', browserMcp: null }), live({ id: 'f', browserMcp: null })], 'off'))
      .toEqual({ running: 2, using: 0, queued: 2, unrecorded: 2 });
  });
});

describe('Settings › Automation › Browser tools (D-8121)', () => {
  it('shows the box default, the default server list and the count; Go to Stop leftovers brings that card into view', () => {
    act(() => useFleetStore.setState({ sessions: [live({ id: 'a', browserMcp: 'on' }), live({ id: 'b', browserMcp: 'off' })] }));
    const target = document.createElement('section');
    target.id = PANE_SCOPE_STOP_ANCHOR;
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    document.body.appendChild(target);
    render(<BrowserToolsSection nodes={[fleetNode()]} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Browser tools' })).toBeInTheDocument();
    expect(screen.getByText(BROWSER_TEXT.defaultOff)).toBeInTheDocument();
    for (const n of BROWSER_MCP_SERVERS_DEFAULT.split(',')) expect(screen.getByText(n)).toBeInTheDocument();
    // `a` follows the box default (off) and its pane runs them: a change at its next start.
    expect(screen.getByText('1 of 2 running sessions uses a browser. 1 will change at its next start.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: BROWSER_TEXT.stopLeftovers }));
    expect(scroll).toHaveBeenCalledTimes(1);
    target.remove();
  });

  it('a box that has not reported the setting says so; a custom list is named, not listed', () => {
    const bare = fleetNode({
      CCRC_BROWSER_MCP_DEFAULT: { key: 'CCRC_BROWSER_MCP_DEFAULT', state: 'unmeasured', why: 'x' },
      CCRC_BROWSER_MCP_SERVERS: { key: 'CCRC_BROWSER_MCP_SERVERS', state: 'ok', from: 'file' },
    });
    render(<BrowserToolsSection nodes={[bare]} />);
    expect(screen.getByText(BROWSER_TEXT.defaultUnknown)).toBeInTheDocument();
    expect(screen.getByText(BROWSER_TEXT.serversCustom)).toBeInTheDocument();
    expect(screen.queryByText('plugin:playwright:playwright')).toBeNull();
  });

  it('before the updates poll answers, the default is a skeleton', () => {
    const { container } = render(<BrowserToolsSection nodes={null} />);
    expect(container.querySelector('[data-browser-default]')?.querySelector('.skeleton, [aria-busy], [class*="skel"]')).not.toBeNull();
  });
});

// DESKTOP POLISH WAVE 232 (spec 2026-11-29 §2.8; the operator, 2026-12-03: "Browser tools is just a switch, doesn't need a
// popup"): the session's Browser tools sheet is gone, and the overview card's Overview section draws one row with a switch.
// RED FIRST on main: no `browserSwitchOn`, `browserSwitchWrite` or `browserSwitchNote`, no switch in the card (its row was a
// door to the sheet), and the card's door opened a dialog.
describe('the switch\'s words (wave 232)', () => {
  it('reads On from what the next start applies, else what the run has, and a tap writes the other word', () => {
    const v = (over: Partial<FleetSession>, dflt: 'on' | 'off' | null = null) => browserMcpView(live(over), dflt);
    expect(browserSwitchOn(v({ route: route({ browser: 'on' }), browserMcp: 'off' }))).toBe(true);   // asked on, waiting
    expect(browserSwitchOn(v({ route: null, browserMcp: 'on' }, 'off'))).toBe(false);                 // follows the box, off
    expect(browserSwitchOn(v({ route: null, browserMcp: 'on' }))).toBe(true);                         // nothing known: the run
    expect(browserSwitchOn(v({ route: null, browserMcp: null }))).toBe(false);                        // no record, nothing known
    expect(browserSwitchWrite(v({ route: route({ browser: 'on' }), browserMcp: 'on' }))).toBe('off');
    expect(browserSwitchWrite(v({ route: route({ browser: 'off' }), browserMcp: 'on' }))).toBe('on');
  });

  it('says a line only when it says something the switch does not', () => {
    const v = (over: Partial<FleetSession>, dflt: 'on' | 'off' | null = null) => browserMcpView(live(over), dflt);
    // What it asked is what its run has: nothing to add.
    expect(browserSwitchNote(v({ route: route({ browser: 'on' }), browserMcp: 'on' }), false)).toBeNull();
    expect(browserSwitchNote(v({ route: route({ browser: 'off' }), browserMcp: 'off' }), false)).toBeNull();
    // A change waiting for the next start.
    expect(browserSwitchNote(v({ route: route({ browser: 'off' }), browserMcp: 'on' }), false))
      .toBe('Browser tools are on in this run. Asked: off, at its next restart.');
    // The box default it follows.
    expect(browserSwitchNote(v({ route: null, browserMcp: 'off' }, 'off'), false)).toBe('Browser tools are off in this run. It follows the box default.');
    // What it asked could not be read; a run that predates the record; an older server.
    expect(browserSwitchNote(v({ route: route({}, ['browser']), browserMcp: 'on' }), false))
      .toBe('Browser tools are on in this run. What it asked for could not be read.');
    expect(browserSwitchNote(v({ route: route({ browser: 'on' }), browserMcp: null }), false))
      .toBe('This run started before Overlord managed browser tools, so it has what its account enables.');
    expect(browserSwitchNote(v({ route: route({ browser: 'on' }) }), false)).toBe('This server does not report browser tools.');
    // A box that cannot take the field, and disabled before the first frame, with the reason.
    expect(browserSwitchNote(v({ route: route({ browser: 'on' }), browserMcp: 'on' }), true)).toBe(BROWSER_SWITCH_TEXT.unsupported);
    expect(browserSwitchNote(null, false)).toBe(BROWSER_SWITCH_TEXT.noRow);
  });
});

describe('the overview card\'s Browser tools switch (wave 232)', () => {
  const header = (session: FleetSession | null): HeaderHostProps => ({
    session, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn(),
    onOpenTerminal: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(), onMoveAccount: vi.fn(), onArchive: vi.fn(),
    onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(), card: true,
    ...(session === null ? { fallback: { title: 'demo-a', wrapper: 'lane-a' } } : {}),
  });
  const mount = (session: FleetSession | null) => render(<><ToastHost /><SessionHeaderHost {...header(session)} /></>);
  const overview = (): HTMLElement => document.querySelector<HTMLElement>('[data-section="overview"]')!;
  const theSwitch = (): HTMLElement => within(overview()).getByRole('switch', { name: 'Browser tools' });

  it('is one row of the Overview section: a real switch named Browser tools, its state said, no sheet behind it', async () => {
    const write = vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    mount(live({ id: 'demo-a', route: route({ browser: 'on' }), browserMcp: 'on' }));
    const sw = theSwitch();
    expect(sw.tagName).toBe('BUTTON');
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveAttribute('data-command', 'session-browser');
    // The row's name is the switch's label: a tap on it reaches the switch.
    const label = within(overview()).getByText(BROWSER_SWITCH_TEXT.title, { selector: 'label' });
    expect(label).toHaveAttribute('for', sw.id);
    // The hover text says what On does and when it applies (the sheet's sublabel and foot).
    expect(sw.getAttribute('title')).toBe(`${BROWSER_SWITCH_TEXT.sublabel.on} ${BROWSER_SWITCH_TEXT.foot}`);
    // Nothing to add: no note, no description.
    expect(overview().querySelector('.insp-switch-note')).toBeNull();
    expect(sw).not.toHaveAttribute('aria-describedby');
    // No Browser tools door or sheet anywhere.
    expect(screen.queryByRole('button', { name: 'Browser tools' })).toBeNull();
    fireEvent.click(sw);
    await waitFor(() => expect(write).toHaveBeenCalledWith('demo-a', 'browser', 'off'));
    expect(write).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText(BROWSER_SWITCH_TEXT.saved.off)).toBeInTheDocument();
  });

  it('a tap on the name writes too, and a second tap while one write is in flight sends nothing', async () => {
    let settle: (v: unknown) => void = () => {};
    const write = vi.spyOn(api, 'route').mockImplementation(() => new Promise((r) => { settle = r; }) as never);
    mount(live({ id: 'demo-a', route: route({ browser: 'off' }), browserMcp: 'off' }));
    fireEvent.click(within(overview()).getByText(BROWSER_SWITCH_TEXT.title, { selector: 'label' }));
    await waitFor(() => expect(write).toHaveBeenCalledWith('demo-a', 'browser', 'on'));
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-busy', 'true'));
    expect(theSwitch()).toBeDisabled();
    act(() => { window.dispatchEvent(new CustomEvent(DOOR_EVENT, { detail: 'session-browser' })); });
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => { settle({ ok: true }); });
    await waitFor(() => expect(theSwitch()).not.toBeDisabled());
  });

  it('a change waiting for the next start is said under the switch, and describes it', () => {
    mount(live({ id: 'demo-a', route: route({ browser: 'off' }), browserMcp: 'on' }));
    const sw = theSwitch();
    expect(sw, 'it shows what the next start applies').toHaveAttribute('aria-checked', 'false');
    const note = overview().querySelector<HTMLElement>('.insp-switch-note')!;
    expect(note.textContent).toBe('Browser tools are on in this run. Asked: off, at its next restart.');
    expect(sw.getAttribute('aria-describedby')).toBe(note.id);
    expect(overview().querySelector('[data-browser-queued]')?.getAttribute('data-browser-queued')).toBe('yes');
  });

  it('a session with no field of its own follows the box default read off the shell\'s one updates poll', () => {
    const updates = vi.spyOn(api, 'updates');
    chromeUpdates.value = { view: { nodes: [fleetNode()] } } as never;
    mount(live({ id: 'demo-a', route: null, browserMcp: 'on' }));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(overview().querySelector('.insp-switch-note')?.textContent)
      .toBe('Browser tools are on in this run. It follows the box default, off, from its next restart.');
    expect(updates, 'no read of its own').not.toHaveBeenCalled();
  });

  it('a box whose ccd does not take the field (501) says so, in a toast and under the switch', async () => {
    vi.spyOn(api, 'route').mockRejectedValue(new ApiError(501, { ok: false, error: 'unsupported' }));
    mount(live({ id: 'demo-a', route: route({ browser: 'on' }), browserMcp: 'on' }));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(api.route).toHaveBeenCalledWith('demo-a', 'browser', 'off'));
    await waitFor(() => expect(overview().querySelector('.insp-switch-note')?.textContent).toBe(BROWSER_SWITCH_TEXT.unsupported));
    expect(await screen.findAllByText(BROWSER_SWITCH_TEXT.unsupported)).toHaveLength(2);
    expect(theSwitch()).toHaveAttribute('aria-checked', 'true');
  });

  it('before the first fleet frame it is disabled, with the reason under it', () => {
    const write = vi.spyOn(api, 'route');
    expect(sessionMenu(null).find((e) => e.id === 'session-browser')?.enabled).toBe(false);
    mount(null);
    const sw = theSwitch();
    expect(sw).toBeDisabled();
    expect(overview().querySelector('.insp-switch-note')?.textContent).toBe(BROWSER_SWITCH_TEXT.noRow);
    act(() => { window.dispatchEvent(new CustomEvent(DOOR_EVENT, { detail: 'session-browser' })); });
    expect(write).not.toHaveBeenCalled();
  });
});
