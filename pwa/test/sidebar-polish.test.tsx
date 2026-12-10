// The sidebar's status line, whole (desktop polish wave 227; spec 2026-12-01 `overlord-console-visual-polish-design` §3.1,
// row R2-A). The drawn line stays on one line and is cut by an ellipsis where the column is narrow (fleet.css; measured
// in a real Chrome by browser/sidebar-polish.browser.test.ts), so its whole text must reach a reader another way: it is
// the line's `title` (hover) and the row button's `aria-description` (a screen reader hears it after the name). Both are
// `cardStatusLine`'s one string, composed in `sessionFacts.ts` from the facts the card draws. jsdom has no layout, so this
// file pins the words and the two attributes; the browser file pins the one line and the ellipsis.
//
// MUTATION TABLE (RUN on a scratch clone, this file alone; the rows are in the wave's note,
// docs/superpowers/programs/desktop-polish/visual-polish-round-2.md): the line's `title` dropped from SessionMeta, the
// row button's `aria-description` dropped from SessionLine, and the marker left out of `cardStatusLine` each red a case
// here by name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, screen } from '@testing-library/react';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { resetAcks } from '../src/lib/seen';
import { FleetScreen } from '../src/screens/FleetScreen';
import { cardStatusLine, type CardFacts } from '../src/fleet/sessionFacts';
import { renderFleet } from './fleetHost';
import { fleetSession } from './fleetFixture';
import { TEST_ROSTER } from './rosterFixture';

beforeEach(() => {
  window.localStorage.clear();
  resetAcks();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = String(url).includes('/api/accounts') ? { accounts: [], projected: null, roster: TEST_ROSTER }
      : String(url).includes('/api/projects') ? { roots: [], projects: [] } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const HOUR = 3_600_000;

const makeStore = (): FleetStore =>
  createFleetStore({
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
  });

/** The browser file's stress row: a busy worker at 95% context whose last turn boundary is three hours old. */
const stalled = fleetSession({
  id: 'project-a-ws-a', project: 'project-a', workspace: 'ws-a', name: 'ws-a', status: 'busy', bucket: 'working',
  hookState: 'waiting', started: true, ctxPct: 95, statusUpdatedAt: Date.now() - 3 * HOUR,
});

const facts = (status: string, marker: CardFacts['marker']): CardFacts =>
  ({ status: { text: status }, marker }) as unknown as CardFacts;

describe('the status line, whole (desktop polish wave 227)', () => {
  it('cardStatusLine joins the state word and its one marker by a middot, the short form when there is one', () => {
    expect(cardStatusLine(facts('idle', null), null)).toBe('idle');
    expect(cardStatusLine(facts('working', { key: 'stalled', text: 'stalled 3 hours', short: 'stalled 3h' } as never), null))
      .toBe('working · stalled 3h');
    expect(cardStatusLine(facts('working', { key: 'stalled', text: 'stalled 3h' } as never), null)).toBe('working · stalled 3h');
    // A failed spawn's marker is the spawn chip, whose word the caller passes; without one no chip is drawn.
    expect(cardStatusLine(facts('exited', { key: 'spawn', text: 'unused' } as never), 'spawn failed')).toBe('exited · spawn failed');
    expect(cardStatusLine(facts('exited', { key: 'spawn', text: 'unused' } as never), null)).toBe('exited');
  });

  it("the drawn line's title and the row button's description are the same whole line", () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [stalled] }); });
    const button = screen.getByRole('button', { name: 'ws-a' });
    const line = button.closest('.sess-line')!.querySelector<HTMLElement>('.sess-body > .sess-meta:not(.sess-meta--context)');
    expect(line, 'the status line is drawn').not.toBeNull();
    const title = line!.getAttribute('title') ?? '(no title)';
    expect(title, "the line's title").toMatch(/^working · .*stalled 3h$/);
    expect(button.getAttribute('aria-description'), "the row button's description").toBe(title);
    // The name stays the session's name alone: the line is a description, never a second name.
    expect(button).toHaveAccessibleName('ws-a');
  });
});
