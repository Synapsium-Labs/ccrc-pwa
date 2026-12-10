// Where the focus goes when the PR sheet closes. Carry G1 of desktop polish wave 231 (the header wave's review) opened the
// sheet from the overview card's PR section, its Check or Retry door, and pinned that the close never left the focus on the
// body when that door was swapped out under the open sheet. Desktop polish wave 232 removed the PR section (spec 2026-11-29
// §2.8, the operator's ruling of 2026-12-04): the sheet's one door is the command palette's "Open the pull request", so these
// cases open it from there. What they still prove: the card draws no PR door, before the PR has a number or after, and the
// palette opens the sheet in both states. What they no longer can: the focus given back to a door swapped out under the
// sheet. That door was the section's; the palette's opener is its own input, and the close leaves the focus on the body,
// which the last case pins as a known residual (`it.fails`). The case "opened from Retry, the row losing its PR section"
// went with the section: there is no section left to lose, and the generalised return (the opener's section gone, the card
// taking the focus) is pinned on the Archive row and by the opener return suite.
//
// RED FIRST (wave 232), and what each case catches:
//   a PR door drawn in the card again ....................................... "…no PR door in the card…"
//   the residual fixed (the close gives the focus back) ...................... the `it.fails` case reds, to be made plain
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';
import { CommandLayer } from '../src/command/CommandLayer';
import { navigate } from '../src/lib/router';
import { clearScreenCache } from '../src/lib/screenCache';
import { SessionScreen } from '../src/screens/SessionScreen';
import { SkinSetProvider } from '../src/skins/frame';
import { REFINED_SET } from '../src/skins/refined/parts';
import { useFleetStore } from '../src/stores/fleet';
import { createSessionStore } from '../src/stores/session';

const ID = 'lane-a-project-a-quiet-basin';
type Pr = NonNullable<FleetSession['pr']>;
const PR: Pr = {
  phase: 'unchecked', number: null, url: null, title: null, checks: null, checkNames: null, ahead: 1, reason: null,
  checkedAt: null, mergedAt: null, retryAt: null,
} as Pr;
const rowWith = (pr: Partial<Pr>): FleetSession => fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'quiet-basin', model: 'model-x', effort: 'high',
  pr: { ...PR, ...pr },
});

/** A viewport `width` px wide on a fine pointer. */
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

beforeEach(() => {
  stubWidth(1440);
  act(() => navigate(`/s/${ID}`));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  clearScreenCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** The session screen at a desk, its overview card a column (the pane's mount read stood in for), over `row`; answers the
 *  card's Overview section. */
function openScreen(row: FleetSession): HTMLElement {
  act(() => useFleetStore.setState({ conn: 'open', sessions: [row] }));
  const store = createSessionStore(ID, {
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close() {} }) as unknown as WebSocket,
    api: { prompt: async () => {} },
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('session-pane') ? 1400 : 0;
  });
  render(<><CommandLayer openNewSession={() => {}} /><SkinSetProvider set={REFINED_SET}><SessionScreen id={ID} store={store} /></SkinSetProvider></>);
  const section = document.querySelector<HTMLElement>('#overview [data-section="overview"]');
  expect(section, "CONTROL: the card's Overview section").not.toBeNull();
  return section!;
}

/** Run "Open the pull request" from the command palette, and wait for the PR sheet. */
async function openFromPalette(): Promise<void> {
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
  const option = screen.getAllByRole('option').find((o) => (o.textContent ?? '').includes('Open the pull request'));
  expect(option, 'the palette offers the PR sheet').toBeDefined();
  await userEvent.click(option!);
  await screen.findByRole('dialog', { name: /quiet-basin/ });
}

async function closeSheet(): Promise<void> {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('the PR sheet, opened from the command palette, gives the focus back (carry G1; wave 232)', () => {
  it('the card draws no PR door, for a PR with no number or with one', () => {
    openScreen(rowWith({}));
    expect(document.querySelector('#overview [data-section="pr"]'), 'no PR section').toBeNull();
    expect(document.querySelector('#overview [data-command="session-pr"]'), 'no PR door in the card').toBeNull();
    act(() => useFleetStore.setState({ sessions: [rowWith({ phase: 'open', number: 12, checks: 'pass', checkedAt: Date.now() })] }));
    expect(document.querySelector('#overview [data-command="session-pr"]'), 'nor once the PR has a number').toBeNull();
  });

  it('the palette offers the sheet and opens it, for a PR with no number as for one with a number', async () => {
    openScreen(rowWith({}));
    await openFromPalette();
    await closeSheet();
    act(() => useFleetStore.setState({ sessions: [rowWith({ phase: 'open', number: 12, checks: 'pass', checkedAt: Date.now() })] }));
    await openFromPalette();
  });

  // KNOWN RESIDUAL, measured (wave 232), pinned with `it.fails` so the fix reds it and asks for this case to be turned
  // back into a plain one: a sheet the palette opens is opened while the palette's own input holds the focus, so the
  // sheet's give-back goes to that input, gone by the close, and the palette's own give-back (to what had the focus when it
  // opened) does not run, since the open sheet holds the focus then. The close leaves the focus on the body. Measured the
  // same on main for this sheet, which the palette opened there too; the card's section door that hid it is what went.
  it.fails('the PR read while the sheet is open: the close puts the focus back where it stood before the palette', async () => {
    const section = openScreen(rowWith({}));
    const history = within(section).getByRole('button', { name: 'History' });
    history.focus();
    expect(document.activeElement, 'CONTROL: the focus stands on a card row').toBe(history);
    await openFromPalette();
    act(() => useFleetStore.setState({ sessions: [rowWith({ phase: 'open', number: 12, checks: 'pass', checkedAt: Date.now() })] }));
    await closeSheet();
    await waitFor(() => expect(document.activeElement, 'never the body').not.toBe(document.body), { timeout: 1000 });
    expect(document.activeElement).toBe(history);
  });
});
