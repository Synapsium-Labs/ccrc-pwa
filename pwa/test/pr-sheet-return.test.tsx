// Carry G1 of desktop polish wave 231 (the header wave's review): the overview card's PR section opens the PR sheet from its
// Check or Retry door, and the sheet gives the focus back to its opener on close. When the fleet row changes while the sheet
// is open (the PR is read, so the numberless row's door is swapped for the PR cap), that opener has left the page, and the
// focus fell to the body. `SessionFlows` now keeps the section the sheet was opened from, and on a close that left the focus
// on the body it puts it on that section's PR door as it stands now, else (the section went: it is drawn only with its door)
// on the overview card.
//
// RED FIRST, and what each case catches:
//   the sheet's give-back alone, the door swapped under it ....... "…the close puts the focus on the PR cap…"
//   the same from Retry, the row losing its PR section .......... "…on the overview card"
//   a give-back the Sheet already made, moved again ............... "CONTROL: an opener still on the page…"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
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

/** The session screen at a desk, its overview card a column (the pane's mount read stood in for), over `row`. */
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
  const section = document.querySelector<HTMLElement>('#overview [data-section="pr"]');
  expect(section, "the card's PR section").not.toBeNull();
  return section!;
}

async function closeSheet(): Promise<void> {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('the PR sheet gives the focus back to a door that survives (carry G1)', () => {
  it('opened from Check, the PR read while the sheet is open: the close puts the focus on the PR cap, never the body', async () => {
    const section = openScreen(rowWith({}));
    const check = within(section).getByRole('button', { name: 'Check' });
    await userEvent.click(check);
    await screen.findByRole('dialog');
    act(() => useFleetStore.setState({ sessions: [rowWith({ phase: 'open', number: 12, checks: 'pass', checkedAt: Date.now() })] }));
    expect(check.isConnected, 'the Check door was swapped out').toBe(false);
    await closeSheet();
    const cap = section.querySelector<HTMLElement>('[data-command="session-pr"]');
    expect(cap, 'the PR cap stands in the section now').not.toBeNull();
    expect(document.activeElement).toBe(cap);
  });

  it('opened from Retry, the row losing its PR section: the close puts the focus on the overview card', async () => {
    const section = openScreen(rowWith({ phase: 'unknown', reason: 'offline', retryAt: Date.now() + 60_000 }));
    await userEvent.click(within(section).getByRole('button', { name: 'Retry' }));
    await screen.findByRole('dialog');
    // Read again as a workspace with no PR yet: the section draws no door now (`none` draws nothing at all).
    act(() => useFleetStore.setState({ sessions: [rowWith({ phase: 'none' })] }));
    await closeSheet();
    expect(document.querySelector('#overview [data-section="pr"]'), 'the PR section went with its door').toBeNull();
    expect(document.activeElement, 'never the body').not.toBe(document.body);
    expect(document.activeElement).toBe(document.getElementById('overview'));
  });

  it('CONTROL: an opener still on the page takes the focus back, as the sheet gives it', async () => {
    const section = openScreen(rowWith({}));
    const check = within(section).getByRole('button', { name: 'Check' });
    await userEvent.click(check);
    await screen.findByRole('dialog');
    await closeSheet();
    expect(document.activeElement).toBe(check);
  });
});
