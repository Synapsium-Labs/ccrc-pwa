// The overview card's Browser tools switch between a landed write and the fleet frame that shows it, and over a record it
// cannot read (desktop polish wave 240, fix round 1: review 5188 B3 and B4, the coordinator's call 3825).
//
// B3: the route door answers without a fleet frame, so until the next frame the record still carries the old word. The
// switch draws the word it wrote from the moment the write lands until the record carries a word other than the one it
// carried then (the one written, or a different one), and a tap in that window works from the written word. Its note and
// its queued mark speak for the same word, a newly queued one and the reversal of one already waiting alike. No poll, no
// request of its own: the cases count the writes. The in-flight guard is the browser tools suite's, unchanged.
//
// B4, pinned as ruled for this wave: an unreadable record, and a server that does not report the field, draw the switch Off
// and enabled, with the note beside it saying which.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import type { FleetSession } from '../../shared/api';
import { api } from '../src/lib/api';
import { BROWSER_SWITCH_TEXT } from '../src/fleet/browserMcpWords';
import { fleetSession } from './fleetFixture';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';

/** The shell's one updates poll, as the switch reads it: none mounted here, so no box default is known. */
vi.mock('../src/fleet/FleetChrome', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/fleet/FleetChrome')>()),
  useChromeUpdatesIfMounted: () => undefined,
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const route = (fields: Record<string, string>): FleetSession['route'] =>
  ({ fields, degraded: null, inert: [], unreadable: [] } as unknown as FleetSession['route']);
const row = (over: Partial<FleetSession>): FleetSession => fleetSession({ id: 'demo-a', presence: 'alive', ...over });

const header = (session: FleetSession): HeaderHostProps => ({
  session, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn(),
  onOpenTerminal: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(), onMoveAccount: vi.fn(), onArchive: vi.fn(),
  onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(), card: true,
});
const view = (session: FleetSession) => <><ToastHost /><SessionHeaderHost {...header(session)} /></>;
const overview = (): HTMLElement => document.querySelector<HTMLElement>('[data-section="overview"]')!;
const theSwitch = (): HTMLElement => within(overview()).getByRole('switch', { name: 'Browser tools' });
const word = (): string | null | undefined => overview().querySelector('.insp-switch-word')?.textContent;
const note = (): HTMLElement | null => overview().querySelector<HTMLElement>('.insp-switch-note');
const queued = (): string | null | undefined => overview().querySelector('[data-browser-queued]')?.getAttribute('data-browser-queued');

describe('the switch after a landed write, until the record shows it (review 5188 B3)', () => {
  it('draws the written word, enabled, from the moment the write lands until the record carries it', async () => {
    const write = vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    const before = row({ route: route({ browser: 'off' }), browserMcp: 'off' });
    const { rerender } = render(view(before));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(theSwitch());
    await waitFor(() => expect(write).toHaveBeenCalledWith('demo-a', 'browser', 'on'));
    await screen.findByText(BROWSER_SWITCH_TEXT.saved.on);
    // Landed, no frame yet: the record still says off. The switch, its note and the queued mark all speak for the written
    // word: a change waiting for the next start.
    const held = (): void => {
      expect(theSwitch()).toHaveAttribute('aria-checked', 'true');
      expect(theSwitch()).not.toBeDisabled();
      expect(word()).toBe(BROWSER_SWITCH_TEXT.label.on);
      expect(note()?.textContent).toBe('Browser tools are off in this run. Asked: on, at its next restart.');
      expect(theSwitch().getAttribute('aria-describedby')).toBe(note()?.id);
      expect(queued()).toBe('yes');
    };
    held();
    // A frame that does not show it yet (the record unchanged) keeps it.
    rerender(view({ ...before }));
    held();
    // The frame that shows it: drawn from the record now, the same words.
    rerender(view(row({ route: route({ browser: 'on' }), browserMcp: 'off' })));
    held();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('a write that reverses a choice already waiting: the note and the queued mark go with it, before the frame', async () => {
    const write = vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    // The run has on; an earlier choice of off waits for its next start.
    render(view(row({ route: route({ browser: 'off' }), browserMcp: 'on' })));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(note()?.textContent).toBe('Browser tools are on in this run. Asked: off, at its next restart.');
    expect(queued()).toBe('yes');
    fireEvent.click(theSwitch());
    await waitFor(() => expect(write).toHaveBeenCalledWith('demo-a', 'browser', 'on'));
    await screen.findByText(BROWSER_SWITCH_TEXT.saved.on);
    // Asked on, and the run has on: nothing waits, so nothing is said under it.
    expect(theSwitch()).toHaveAttribute('aria-checked', 'true');
    expect(note()).toBeNull();
    expect(theSwitch()).not.toHaveAttribute('aria-describedby');
    expect(queued()).toBe('no');
  });

  it('a tap in that window works from the written word: it writes the other one, and the switch flips back', async () => {
    const write = vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    render(view(row({ route: route({ browser: 'off' }), browserMcp: 'off' })));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'true'));
    await waitFor(() => expect(theSwitch()).not.toBeDisabled());
    fireEvent.click(theSwitch());
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write.mock.calls.map((c) => c[2])).toEqual(['on', 'off']);
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'false'));
    expect(word()).toBe(BROWSER_SWITCH_TEXT.label.off);
  });

  it('the record carrying a different word ends the hold: the switch draws the record', async () => {
    vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    // No field of its own and no box default known: drawn from its run, off.
    const { rerender } = render(view(row({ route: null, browserMcp: 'off' })));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(theSwitch());
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'true'));
    // Another writer's word reached the record first.
    rerender(view(row({ route: route({ browser: 'off' }), browserMcp: 'off' })));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
  });

  it('once the record has shown the write, a later frame with the old word again is drawn as it says', async () => {
    vi.spyOn(api, 'route').mockResolvedValue({ ok: true } as never);
    const { rerender } = render(view(row({ route: route({ browser: 'off' }), browserMcp: 'off' })));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'true'));
    rerender(view(row({ route: route({ browser: 'on' }), browserMcp: 'off' })));
    await act(async () => {});
    // Someone set it back to off: the record's word, not the written one revived.
    rerender(view(row({ route: route({ browser: 'off' }), browserMcp: 'off' })));
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
  });

  it('a write that failed holds nothing: the switch draws the record', async () => {
    vi.spyOn(api, 'route').mockRejectedValue(new Error('offline'));
    render(view(row({ route: route({ browser: 'off' }), browserMcp: 'off' })));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(api.route).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(theSwitch()).not.toBeDisabled());
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
  });
});

describe('a record it cannot read, and a server that does not report it (review 5188 B4, pinned)', () => {
  it('an unreadable record: Off, enabled, and the note says the record could not be read', () => {
    render(view(row({ route: null, browserMcp: 'unreadable' })));
    const sw = theSwitch();
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(sw).not.toBeDisabled();
    const note = overview().querySelector<HTMLElement>('.insp-switch-note')!;
    expect(note.textContent).toBe("This run's browser record could not be read. It follows the box default.");
    expect(sw.getAttribute('aria-describedby')).toBe(note.id);
  });

  it('a server that does not report the field: Off, enabled, and the note says so', () => {
    const s = row({ route: null });
    delete (s as { browserMcp?: unknown }).browserMcp;
    render(view(s));
    const sw = theSwitch();
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(sw).not.toBeDisabled();
    const note = overview().querySelector<HTMLElement>('.insp-switch-note')!;
    expect(note.textContent).toBe('This server does not report browser tools. It follows the box default.');
    expect(sw.getAttribute('aria-describedby')).toBe(note.id);
  });
});
