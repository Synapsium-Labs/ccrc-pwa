// The session screen's own focus wiring for the overview card's closing acts (desktop polish wave 240, fix round 1: review
// 5188 I1, B1 and B2, the coordinator's call 3825). The opener-return suite drives the helper on markup it builds by hand;
// these cases mount `SessionScreen` with its stores, so each goes red when the screen's wiring is cut:
//   - Move: the row is disabled under the open sheet (a substrate fault arrives), so the sheet's give-back cannot land on it,
//     and the close places the focus on the card ........................ red when the swap close's placement is a no-op;
//   - Archive, the frame before the answer: the row turned into Restore under the open sheet, and the close places the focus
//     on Restore ......................................................... red when the archive close's placement is a no-op;
//   - Archive, the answer before the frame: the close gives the focus back to the Archive row, and the frame that turns it
//     into Restore places it there (B2) .................................. red when the act's kept opener is not armed;
//   - Restore: no sheet opens; the frame that turns it into Archive places the focus there (B1) ... red likewise.
// The same order, measured in a real Chrome at 390, 1280 and 1920 in both skins: `browser/overview-act-focus.browser.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FleetSession } from '../../shared/api';
import { fleetSession as baseSession } from './fleetFixture';
import { SessionScreen } from '../src/screens/SessionScreen';
import { CommandLayer } from '../src/command/CommandLayer';
import { ToastHost } from '@ccrc/ui';
import { createSessionStore } from '../src/stores/session';
import { createFleetStore } from '../src/stores/fleet';
import { TEST_ROSTER } from './rosterFixture';

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: { totalCount: number; itemContent: (i: number) => ReactNode }) =>
      React.createElement('div', { 'data-testid': 'virtuoso' },
        Array.from({ length: props.totalCount }, (_, i) =>
          React.createElement('div', { key: i }, props.itemContent(i)))),
  };
});

const { archive, restore, prompt } = vi.hoisted(() => ({
  archive: vi.fn(),
  restore: vi.fn(),
  prompt: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/api', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/api')>('../src/lib/api');
  return { ...actual, api: { ...actual.api, archive, restore, prompt } };
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
  archive.mockReset().mockResolvedValue({ ok: true, archived: true });
  restore.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const ID = 'lane-a-project-a-quiet-basin';
const fakeSocket = (): WebSocket =>
  ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;

const LIVE: FleetSession = baseSession({
  id: ID, wrapper: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin', workspace: 'quiet-basin',
});
/** The same workspace archived: in the Archived fold, so its card offers Restore where it offered Archive. */
const ARCHIVED: FleetSession = { ...LIVE, status: 'dead', bucket: 'archived', bucketSince: 1, archivedAt: 1 };

function renderScreen(row: FleetSession) {
  const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt } });
  const fleet = createFleetStore();
  act(() => { fleet.setState({ roster: TEST_ROSTER, conn: 'open', sessions: [row] }); });
  render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={ID} store={store} fleet={fleet} /><ToastHost /></>);
  act(() => { store.setState({ uuid: 'u1', status: row.status === 'dead' ? 'dead' : 'idle' }); });
  return { fleet };
}

/** The card's row that runs `command` (below the desk the card is a sheet, opened by its handle). */
function cardRow(command: string): HTMLElement {
  const inCard = (): HTMLElement | null => document.querySelector<HTMLElement>(`[data-section="overview"] [data-command="${command}"]`);
  if (inCard() === null) fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
  return inCard()!;
}

/** Press a row as a keyboard reader does: the focus on it, then its click. */
function pressRow(command: string): void {
  const row = cardRow(command);
  act(() => { row.focus(); });
  expect(document.activeElement).toBe(row);
  fireEvent.click(row);
}

const focusedCommand = (): string | null => {
  const a = document.activeElement;
  return a === null || a === document.body ? 'body' : a.getAttribute('data-command');
};

/** The open sheet whose footer holds `answer`. */
const sheetWith = (answer: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) =>
    [...d.querySelectorAll('button')].some((b) => b.textContent === answer)) ?? null;

describe("the session screen places the focus after the card's closing acts (review 5188 I1, B1, B2)", () => {
  it('Move: a row disabled under the open sheet passes the focus to the card at the close', async () => {
    const { fleet } = renderScreen(LIVE);
    pressRow('session-swap');
    const swapSheet = (): HTMLElement | null =>
      [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => d.textContent?.includes('Move to another account')
        && d.querySelector('[data-section="overview"]') === null) ?? null;
    await waitFor(() => expect(swapSheet()).not.toBeNull());
    act(() => { fleet.setState({ sessions: [{ ...LIVE, substrate: { at: 1, text: 'tmux: no server running' } }] }); });
    await waitFor(() => expect(cardRow('session-swap')).toBeDisabled());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(swapSheet()).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('overview'));
  });

  it('Archive, the frame before the answer: the close places the focus on Restore', async () => {
    let answer!: (v: unknown) => void;
    archive.mockReturnValue(new Promise((r) => { answer = r; }));
    const { fleet } = renderScreen(LIVE);
    pressRow('session-archive');
    await waitFor(() => expect(sheetWith('Archive')).not.toBeNull());
    fireEvent.click([...sheetWith('Cancel')!.querySelectorAll('button')].find((b) => b.textContent === 'Archive')!);
    act(() => { fleet.setState({ sessions: [ARCHIVED] }); });
    await act(async () => { answer({ ok: true, archived: true }); });
    await waitFor(() => expect(sheetWith('Cancel')).toBeNull());
    await waitFor(() => expect(focusedCommand()).toBe('session-restore'));
  });

  it('Archive, the answer before the frame: the frame that turns the row places the focus on Restore', async () => {
    const { fleet } = renderScreen(LIVE);
    pressRow('session-archive');
    await waitFor(() => expect(sheetWith('Cancel')).not.toBeNull());
    fireEvent.click([...sheetWith('Cancel')!.querySelectorAll('button')].find((b) => b.textContent === 'Archive')!);
    await waitFor(() => expect(sheetWith('Cancel')).toBeNull());
    await waitFor(() => expect(focusedCommand(), 'the sheet gave it back to the row').toBe('session-archive'));
    act(() => { fleet.setState({ sessions: [ARCHIVED] }); });
    await waitFor(() => expect(focusedCommand()).toBe('session-restore'));
  });

  it('Restore: the frame that turns the row places the focus on Archive', async () => {
    const { fleet } = renderScreen(ARCHIVED);
    pressRow('session-restore');
    await waitFor(() => expect(restore).toHaveBeenCalledTimes(1));
    act(() => { fleet.setState({ sessions: [LIVE] }); });
    await waitFor(() => expect(focusedCommand()).toBe('session-archive'));
  });

  it('a cancelled archive keeps no opener: a later frame moves nothing', async () => {
    const { fleet } = renderScreen(LIVE);
    pressRow('session-archive');
    await waitFor(() => expect(sheetWith('Cancel')).not.toBeNull());
    fireEvent.click([...sheetWith('Cancel')!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!);
    await waitFor(() => expect(sheetWith('Cancel')).toBeNull());
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    act(() => { fleet.setState({ sessions: [ARCHIVED] }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(focusedCommand()).toBe('body');
  });
});
