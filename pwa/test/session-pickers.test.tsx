// Routing spec 2026-09-14 §5.3, slice 4, Task 5 — the model/effort pickers'
// write. A tap sends `POST /api/sessions/:id/route` (`api.route`) instead of
// a slash command, and the model/effort chip wears a `queued` badge until the live
// fleet frame reads the write back (or 60s pass with no confirmation). Since wave D of the session overview card the
// chips and their badges are drawn in the overview card's Session section, not in the one-line header, so the cases
// open the card to read them (`inSession`).
//
// The harness is `session-lifecycle.test.tsx`'s own shape: the Virtuoso
// stand-in jsdom needs, and `act`-wrapped `fireEvent`s against a real
// `SessionScreen`. This file additionally mocks `../src/lib/api` — the one
// module `SessionScreen`'s picker calls reach directly, never through the
// session store's own `api` (that only serves the composer's `prompt`/
// `resolve`) — so `route`/`prompt` are both spies this file controls.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FleetSession, RosterWire } from '../../shared/api';
import { fleetSession as baseSession } from './fleetFixture';
import { SessionScreen } from '../src/screens/SessionScreen';
// W2 Task S2d: the session menu's items and the model/effort chips are command doors, run by the one layer
// `app.tsx` mounts above the screen; a case that drives them mounts it beside, as the app does.
import { CommandLayer } from '../src/command/CommandLayer';
import { ToastHost } from '@overlord/ui';
import { createSessionStore, type SessionStore } from '../src/stores/session';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { TEST_ROSTER as BASE_ROSTER } from './rosterFixture';

// The routed cases below read a class back only on a lane whose provider the roster NAMES (D-6334): the shared
// fixture carries none, so an Anthropic lane's `queued` would read not-measurable. These cases name theirs.
const TEST_ROSTER: RosterWire[] = BASE_ROSTER.map((a) => ({ ...a, provider: a.id === 'gpt' ? 'openai' : 'anthropic' }));

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: {
      totalCount: number;
      itemContent: (i: number) => ReactNode;
      computeItemKey?: (i: number) => string | number;
    }) =>
      React.createElement(
        'div',
        { 'data-testid': 'virtuoso' },
        Array.from({ length: props.totalCount }, (_, i) =>
          React.createElement('div', { key: props.computeItemKey?.(i) ?? i }, props.itemContent(i)),
        ),
      ),
  };
});

// `vi.mock`'s factory is hoisted above every top-level statement in this
// file, so the spies it closes over have to be created through `vi.hoisted`
// — a bare `const route = vi.fn()` above this call would still run AFTER the
// factory, and `route` inside it would throw on the temporal-dead-zone read
// (measured: "Cannot access 'route' before initialization").
const { route, prompt } = vi.hoisted(() => ({
  route: vi.fn().mockResolvedValue(undefined),
  prompt: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/api', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/api')>('../src/lib/api');
  return { ...actual, api: { ...actual.api, route, prompt } };
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
  route.mockClear();
  route.mockResolvedValue(undefined);
  prompt.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ID = 'claude:ProjectC';
const fakeSocket = (): WebSocket =>
  ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;

const fleetSession = (patch: Partial<FleetSession> = {}): FleetSession =>
  baseSession({
    id: ID, project: 'ProjectC', workdir: '/root/projects/ProjectC',
    // Non-null model/effort — the card's model and effort chips are drawn for
    // any fleet row (wave 231 fix round, F3; the meta rule, `hasMeta`, gates
    // only the branch chip), with an unread word when nothing is read, and the
    // `queued` badge for a field rides that field's own chip. `Sonnet 5`/`medium`,
    // deliberately neither of the values these tests pick, so a tap is a real
    // change to read back.
    model: 'Sonnet 5', effort: 'medium',
    ...patch,
  });

const makeStore = (): SessionStore =>
  createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt } });

const makeFleet = (patch: Partial<FleetSession> = {}): FleetStore => {
  const store = createFleetStore();
  act(() => { store.setState({ roster: TEST_ROSTER, conn: 'open', sessions: [fleetSession(patch)] }); });
  return store;
};

/** `patch` (routing slice 6, Task 4) seeds the ONE fleet session this screen
 *  renders against — every existing call site passes none, so this stays
 *  `route: null` and every test below it is unaffected. */
const renderScreen = (patch: Partial<FleetSession> = {}): { store: SessionStore; fleet: FleetStore } => {
  const store = makeStore();
  const fleet = makeFleet(patch);
  render(
    <>
      <CommandLayer openNewSession={() => {}} />
      <SessionScreen id={ID} store={store} fleet={fleet} />
      <ToastHost />
    </>,
  );
  act(() => { store.setState({ uuid: 'u1', status: 'idle' }); });
  return { store, fleet };
};

/** The card's Session section: the model and effort chips and their pending marks live there now, not in the one-line
 *  header (wave D). With no `matchMedia` the screen is below the desk, so the card is a sheet, closed on arrival: it is
 *  opened by the foot handle the first time a case reads it (open, the sheet hides the rest of the page from the picker
 *  doors, so the cases open it only to read). */
const sessionSection = (): HTMLElement => {
  // Read through the DOM, not the accessibility tree: since wave 232 a picker opens from the card's own chip, over the
  // card's sheet, which hides that sheet from the tree while the picker is up.
  const inSheet = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"] section[data-section="session"]');
  if (inSheet() === null) fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
  expect(screen.getByRole('dialog', { name: 'Overview', hidden: true })).toBeInTheDocument();
  return inSheet()!;
};
/** The asks the Session chips' pending marks show: "queued" for a local write before any routing record, and since wave 231
 *  (the Routing section gone) the routing line's own words for a field asked and not read back ("asked effort high"). A
 *  mark that only notes the read (the lane sets the field, or its read failed) is not an ask, so it is left out. */
const asks = (): string[] => [...sessionSection().querySelectorAll('.route-queued')]
  .map((m) => m.textContent ?? '')
  .filter((t) => t === 'queued' || t.startsWith('asked '));
/** Every mark the Session section's model and effort chips draw, an ask or not (wave 231: "set by the lane", "routing could
 *  not be read" among them). */
const marksDrawn = (): string[] => [...sessionSection().querySelectorAll('.route-queued')].map((m) => m.textContent ?? '');

/** Live-frame read-back: replaces the one session in the fleet store. */
const updateLive = (fleet: FleetStore, patch: Partial<FleetSession>): void => {
  act(() => { fleet.setState({ sessions: [fleetSession(patch)] }); });
};

/** The pickers open from the card's Session section's model and effort chips (since desktop polish wave 231; the header's
 *  ⋯ menu that also opened them is gone since wave 232). The chip is a command door, so the picker opens over the card's
 *  sheet, as a tap on the chip does in the app. */
const chip = (command: 'session-model' | 'session-effort'): HTMLElement =>
  sessionSection().querySelector<HTMLElement>(`[data-command="${command}"]`)!;

const openEffortSheet = (): void => {
  fireEvent.click(chip('session-effort'));
};

const openModelSheet = (): void => {
  fireEvent.click(chip('session-model'));
};

describe('session pickers write the routing record', () => {
  it('a tap on High calls api.route once, never api.prompt, and renders queued', async () => {
    renderScreen();
    openEffortSheet();
    fireEvent.click(screen.getByRole('button', { name: /^High/ }));

    expect(route).toHaveBeenCalledTimes(1);
    expect(route).toHaveBeenCalledWith(ID, 'effort', 'high');
    expect(prompt).not.toHaveBeenCalled();
    await waitFor(() => expect(asks()).not.toHaveLength(0));
  });

  it('a fleet frame with effort:"high" clears the queued badge', async () => {
    const { fleet } = renderScreen();
    openEffortSheet();
    fireEvent.click(screen.getByRole('button', { name: /^High/ }));
    await waitFor(() => expect(asks()).not.toHaveLength(0));

    updateLive(fleet, { effort: 'high' });
    await waitFor(() => expect(asks()).toHaveLength(0));
  });

  it('a tap on Opus 5 calls api.route(id, "class", "opus"), and clears on model:"Opus 5"', async () => {
    const { fleet } = renderScreen();
    openModelSheet();
    fireEvent.click(screen.getByRole('button', { name: /Opus class/ }));

    expect(route).toHaveBeenCalledWith(ID, 'class', 'opus');
    expect(prompt).not.toHaveBeenCalled();
    await waitFor(() => expect(asks()).not.toHaveLength(0));

    updateLive(fleet, { model: 'Opus 5' });
    await waitFor(() => expect(asks()).toHaveLength(0));
  });

  it('Auto clears on the response — no live frame needed, absence is not readable', async () => {
    renderScreen();
    openEffortSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Auto' }));

    expect(route).toHaveBeenCalledWith(ID, 'effort', 'auto');
    await waitFor(() => expect(asks()).toHaveLength(0));
  });

  it('a read-back that lands while the write is still in flight leaves no orphan timer (fix round 1, finding 1)', async () => {
    vi.useFakeTimers();
    let resolveRoute: (() => void) | undefined;
    route.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveRoute = resolve; }));
    try {
      const { fleet } = renderScreen();
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^High/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(asks()).not.toHaveLength(0);

      // The fleet frame (e.g. `route --apply`'s own pane keystroke) reads
      // the value back WHILE the HTTP request is still unresolved.
      updateLive(fleet, { effort: 'high' });
      expect(asks()).toHaveLength(0);

      // The write resolves after the read-back already cleared it.
      await act(async () => { resolveRoute?.(); await Promise.resolve(); });

      // The orphaned timer must not fire the false "not confirmed" toast for
      // a write that already confirmed.
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.queryByText('Routing queued; the pane has not confirmed it yet')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a second pick before the first resolves cancels the first timer instead of leaking it (fix round 1, finding 1)', async () => {
    vi.useFakeTimers();
    try {
      let resolveFirst: (() => void) | undefined;
      route.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveFirst = resolve; }));
      renderScreen();
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^High/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(asks()).not.toHaveLength(0);

      // A second pick lands before the first HTTP request resolves. `Low`,
      // not `Medium` — the live fixture already carries `effort: 'medium'`,
      // which would satisfy the read-back effect immediately and confound
      // this test's own measurement of the timer, not the write.
      route.mockResolvedValueOnce(undefined);
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^Low/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(route).toHaveBeenLastCalledWith(ID, 'effort', 'low');

      // The first write resolves after being superseded.
      await act(async () => { resolveFirst?.(); await Promise.resolve(); });

      // Only ONE timer should be live: the second pick's. Advancing past 60s
      // without a read-back fires exactly one unconfirmed toast, not a stray
      // one from the abandoned first pick clearing the second's badge early.
      await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
      expect(asks()).not.toHaveLength(0);
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
      expect(asks()).toHaveLength(0);
      expect(screen.getAllByText('Routing queued; the pane has not confirmed it yet')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('after 60s with no read-back, queued clears with the unconfirmed toast', async () => {
    vi.useFakeTimers();
    try {
      renderScreen();
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^High/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(asks()).not.toHaveLength(0);

      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(asks()).toHaveLength(0);
      expect(screen.getByText('Routing queued; the pane has not confirmed it yet')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

// Routing slice 6, Task 4: once `FleetSession.route` rides the wire, the
// pickers' active row and the header's `queued` badge are DERIVED from it —
// no tap, no local timer, no `api.route` call anywhere in this describe
// block. Every test above this one leaves `route: null` (the fixture's own
// default) and is the "route: null, nothing changes" control for these.
describe('the routing record on the wire drives the pickers directly (routing slice 6, Task 4)', () => {
  it('the active row follows the intended record, not the live read-back', () => {
    renderScreen({
      effort: 'medium', // the live pane has not caught up yet
      route: { fields: { effort: 'high' }, degraded: null, inert: [], unreadable: [] },
    });
    openEffortSheet();

    expect(screen.getByRole('button', { name: /^High/ }).className).toContain('opt--selected');
    expect(screen.getByRole('button', { name: /^Medium/ }).className).not.toContain('opt--selected');
    expect(route).not.toHaveBeenCalled();
  });

  it('the queued badge derives from the wire alone — no tap required to show or clear it', () => {
    const { fleet } = renderScreen({
      effort: 'medium',
      route: { fields: { effort: 'high' }, degraded: null, inert: [], unreadable: [] },
    });
    // Mismatch between the intended record and the live read-back: queued,
    // with nobody ever having tapped a row. Since wave 231 the mark says the routing line's words for it.
    expect(asks()).toEqual(['asked effort high']);

    // The pane catches up; the SAME route record rides the next frame.
    act(() => {
      fleet.setState({
        sessions: [fleetSession({
          effort: 'high',
          route: { fields: { effort: 'high' }, degraded: null, inert: [], unreadable: [] },
        })],
      });
    });
    expect(asks()).toHaveLength(0);
  });

  it('an inert field renders its intended value with a marker, and its chip says the lane sets it, never an ask', () => {
    renderScreen({
      effort: 'medium', // still mismatched — would be asked if it weren't inert
      route: { fields: { effort: 'high' }, degraded: null, inert: ['effort'], unreadable: [] },
    });

    // No ask: ccd will never apply this field on the current lane, so nothing is asked and waits; since wave 231 the
    // effort chip's mark says the lane sets it instead (the Routing section's words).
    expect(asks()).toHaveLength(0);
    expect(marksDrawn()).toEqual(['set by the lane']);

    openEffortSheet();
    const high = screen.getByRole('button', { name: /^High/ });
    expect(high.className).toContain('opt--selected');
    expect(high.textContent).toContain('inert on this lane');
  });

  // Wave 232, carry F5 of the card trim review (the coordinator's ruling), through the screen: with no effort read and the
  // lane setting it, the effort door says the lane's word, as the Routing section's effort door did, and says it once (no
  // mark repeating it). RED FIRST: the door read "Effort: set effort, set by the lane, change".
  it('an unread effort the lane sets: the effort door says "set by the lane", once', () => {
    renderScreen({
      effort: null,
      route: { fields: { effort: 'high' }, degraded: null, inert: ['effort'], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);
    expect(marksDrawn()).toEqual([]);
    const door = screen.getByRole('button', { name: 'Effort: set by the lane, change' });
    expect(door.closest('[data-section="session"]')).not.toBeNull();
  });

  // Wave 231 review fix round (A2): the routing record's unreadable field, through the screen, says "routing could not be
  // read" on its own chip, a door whose name says it too; the other chip says nothing of it.
  it('a field the routing record could not read: its chip says "routing could not be read", and its door\'s name too', () => {
    renderScreen({
      effort: 'medium',
      route: { fields: {}, degraded: null, inert: [], unreadable: ['effort'] },
    });
    expect(asks()).toHaveLength(0);
    expect(marksDrawn()).toEqual(['routing could not be read']);
    const door = screen.getByRole('button', { name: 'Effort: medium, routing could not be read, change' });
    expect(door.closest('[data-section="session"]')).not.toBeNull();
    expect(door.querySelector('.route-queued')?.textContent).toBe('routing could not be read');
  });

  // Fix round 1, finding 1: `effort: 'auto'` and `class: 'default'` are
  // ccd's absent-equivalents — `_route_apply_now` types nothing for either,
  // so the pane can never read either back. Both must AGREE unconditionally,
  // never light a permanent badge.
  it('effort:"auto" never lights the badge — ccd types nothing back for it', () => {
    renderScreen({
      effort: 'medium', // the live pane can never read "auto" back, ever
      route: { fields: { effort: 'auto' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);

    openEffortSheet();
    expect(screen.getByRole('button', { name: 'Auto' }).className).toContain('opt--selected');
  });

  it('class:"default" never lights the badge — no model string distinguishes it', () => {
    renderScreen({
      model: 'Sonnet 5', // no model string this row could ever match
      route: { fields: { class: 'default' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);

    openModelSheet();
    expect(screen.getByRole('button', { name: 'Default' }).className).toContain('opt--selected');
  });

  // Fix round 1, finding 1: a routing value naming no row on this wrapper's
  // own option list (a rejected/stale/foreign-build registry value — the
  // registry read behind `route` is deliberately unvalidated) is
  // UNMEASURABLE, not permanently queued: nothing on this pane can ever
  // confirm it, and no picker row highlights it either.
  it('an out-of-vocabulary effort value is unmeasurable, not permanently queued', () => {
    renderScreen({
      effort: 'medium',
      route: { fields: { effort: 'ludicrous' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);

    openEffortSheet();
    for (const name of ['Low', 'Medium', 'High', 'Xhigh', 'Max', 'Ultracode', 'Auto']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}`) }).className).not.toContain('opt--selected');
    }
  });

  it('an out-of-vocabulary class value is unmeasurable, not permanently queued', () => {
    renderScreen({
      model: 'Sonnet 5',
      route: { fields: { class: 'ludicrous' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);

    openModelSheet();
    for (const name of ['Opus class', 'Sonnet class', 'Fable class', 'Haiku class', 'Default']) {
      expect(screen.getByRole('button', { name })).not.toHaveClass('opt--selected');
    }
  });

  // Fix round 2, finding 1 (controller ruling S6-R5): a field this pass
  // could not read (`route.unreadable`) is UNKNOWN — not "never routed".
  // It is ALSO absent from `route.fields` (never both), which already skips
  // the queued badge (no `intended` to compare); the row-level behaviour
  // this pair covers is that an unreadable field must not fall back to the
  // loose live-pane match either — that would light a row on a claim the
  // read never established.
  it('an unreadable effort field renders no active row and no badge, even though the live pane would otherwise match one', () => {
    renderScreen({
      effort: 'high', // would highlight "High" under the ordinary live-match fallback
      route: { fields: {}, degraded: null, inert: [], unreadable: ['effort'] },
    });
    expect(asks()).toHaveLength(0);

    openEffortSheet();
    for (const name of ['Low', 'Medium', 'High', 'Xhigh', 'Max', 'Ultracode', 'Auto']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}`) }).className).not.toContain('opt--selected');
    }
  });

  it('an unreadable class field renders no active row and no badge, even though the live pane would otherwise match one', () => {
    renderScreen({
      model: 'Opus 5', // would highlight "Opus 5" under the ordinary live-match fallback
      route: { fields: {}, degraded: null, inert: [], unreadable: ['class'] },
    });
    expect(asks()).toHaveLength(0);

    openModelSheet();
    for (const name of ['Opus class', 'Sonnet class', 'Fable class', 'Haiku class', 'Default']) {
      expect(screen.getByRole('button', { name })).not.toHaveClass('opt--selected');
    }
  });

  // Whole-branch review M1: `route.degraded` rode the wire with no PWA
  // reader at all — ccd's own record of the class it IS serving because no
  // candidate lane could serve the intended one (spec §5.4's
  // `measured-unservable` arm). The intended class stays the active row (it
  // is still what was asked for, and ccd restores it at the next settle on
  // a lane that can serve it); the served class is said BESIDE it.
  it('the degraded class is named beside the intended one — "serving <class> (share ceiling)"', () => {
    renderScreen({
      model: 'Haiku 4.5', // the pane is serving the degraded class
      route: { fields: { class: 'opus' }, degraded: 'haiku', inert: [], unreadable: [] },
    });
    openModelSheet();

    const opus = screen.getByRole('button', { name: /Opus class/ });
    expect(opus.className).toContain('opt--selected');
    expect(opus.textContent).toContain('serving Haiku class (share ceiling)');
    // On the INTENDED row and nowhere else — the Haiku row is not active and
    // says nothing about itself.
    expect(screen.getByRole('button', { name: /Haiku class$/ }).textContent).not.toContain('share ceiling');
  });

  it('a degraded stamp naming the intended class itself says nothing — "serving Opus 5" beside active Opus 5 is no claim', () => {
    renderScreen({
      model: 'Opus 5',
      route: { fields: { class: 'opus' }, degraded: 'opus', inert: [], unreadable: [] },
    });
    openModelSheet();

    expect(screen.getByRole('button', { name: /Opus class/ }).className).toContain('opt--selected');
    expect(screen.queryByText(/share ceiling/)).not.toBeInTheDocument();
  });

  it('degraded: null renders no note at all — the control', () => {
    renderScreen({
      model: 'Sonnet 5',
      route: { fields: { class: 'opus' }, degraded: null, inert: [], unreadable: [] },
    });
    openModelSheet();

    expect(screen.getByRole('button', { name: /Opus class/ }).className).toContain('opt--selected');
    expect(screen.queryByText(/share ceiling/)).not.toBeInTheDocument();
  });

  it('the note rides the CLASS picker only — `.degraded` is a class, so the effort sheet never shows it', () => {
    renderScreen({
      effort: 'medium',
      route: { fields: { effort: 'high' }, degraded: 'haiku', inert: [], unreadable: [] },
    });
    openEffortSheet();

    expect(screen.getByRole('button', { name: /^High/ }).className).toContain('opt--selected');
    expect(screen.queryByText(/share ceiling/)).not.toBeInTheDocument();
  });

  it('a degraded class field that is ALSO inert says both — two facts, two lines', () => {
    renderScreen({
      model: 'Haiku 4.5',
      route: { fields: { class: 'opus' }, degraded: 'haiku', inert: ['class'], unreadable: [] },
    });
    openModelSheet();

    const opus = screen.getByRole('button', { name: /Opus class/ });
    expect(opus.textContent).toContain('serving Haiku class (share ceiling)');
    expect(opus.textContent).toContain('inert on this lane');
  });

  it('an unreadable class field lights no row, so it names no degradation either', () => {
    // `route.unreadable` naming `class` means nothing is known about the
    // intended class this pass — there is no intended row to put the note
    // beside, and a note floating alone would read as a claim about a class
    // nobody measured.
    renderScreen({
      model: 'Haiku 4.5',
      route: { fields: {}, degraded: 'haiku', inert: [], unreadable: ['class'] },
    });
    openModelSheet();

    expect(screen.queryByText(/share ceiling/)).not.toBeInTheDocument();
  });

  // Fix round 2, finding 2: once `route` rides the wire, it is the WHOLE
  // STORY for every field on this session — a tap must never ALSO arm the
  // local 60s "not confirmed" toast, which would contradict the very
  // sheet/badge the same tap just updated (or, for a field on `route.inert`,
  // promise a confirmation ccd will never send).
  it("a routed session's tap arms no local toast — the wire is the whole story, not the local queued state", async () => {
    vi.useFakeTimers();
    try {
      renderScreen({
        effort: 'high',
        route: { fields: { effort: 'high' }, degraded: null, inert: [], unreadable: [] },
      });
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^Low/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });

      expect(route).toHaveBeenCalledWith(ID, 'effort', 'low');
      // No badge from either source: the wire's own record still agrees
      // (`effort: 'high'` === live `effort: 'high'`) until a NEW frame
      // arrives, and the tap armed no local timer to race it.
      expect(asks()).toHaveLength(0);

      // 60s pass with no fleet frame at all — the false "not confirmed"
      // toast a local timer would have fired must never appear.
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.queryByText('Routing queued; the pane has not confirmed it yet')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a tap on a field the wire already marks inert also arms no local toast", async () => {
    vi.useFakeTimers();
    try {
      renderScreen({
        effort: 'medium',
        route: { fields: { effort: 'high' }, degraded: null, inert: ['effort'], unreadable: [] },
      });
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^Low/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });

      expect(route).toHaveBeenCalledWith(ID, 'effort', 'low');
      expect(asks()).toHaveLength(0);

      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.queryByText('Routing queued; the pane has not confirmed it yet')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

// Whole-branch review #1 fix wave (2026-09-17) — four minors against the
// wire-derived queued badge and the local-timer carve-out.
describe('routing slice 6 whole-branch review fix wave', () => {
  // Item #3: ccd's own `_route_wanted` types the SERVED class into the pane
  // while a degrade stands, never the intended one — so the class arm has
  // to agree on EITHER the intended class's readback or the degraded (served)
  // class's, or the badge can never clear for as long as the degrade lasts.
  it('#3: a degraded session\'s badge clears once the live model matches the SERVED class', () => {
    renderScreen({
      model: 'Opus 5', // serving the degraded class, not the intended fable
      route: { fields: { class: 'fable' }, degraded: 'opus', inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);
  });

  it('#3 control: the same live Opus model queues once `degraded` is dropped', () => {
    renderScreen({
      model: 'Opus 5',
      route: { fields: { class: 'fable' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).not.toHaveLength(0);
  });

  // Item #2: `xhigh` and `ultracode` share the same `live.effort: 'xhigh'`
  // wire value — `ultracode` is a separate boolean. An intended `xhigh`
  // must never read a live ultracode pane's `effort: 'xhigh'` as agreement,
  // mirroring `effortOptions`'s own `!ultracode` guard (models.ts:151-153).
  it('#2: intended xhigh never agrees with a live ultracode pane', () => {
    renderScreen({
      effort: 'xhigh', ultracode: true,
      route: { fields: { effort: 'xhigh' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).not.toHaveLength(0);
  });

  it('#2 control: intended ultracode agrees with the same live ultracode pane', () => {
    renderScreen({
      effort: 'xhigh', ultracode: true,
      route: { fields: { effort: 'ultracode' }, degraded: null, inert: [], unreadable: [] },
    });
    expect(asks()).toHaveLength(0);
  });

  // Item #4: `pick()` decides the local-timer carve-out from `routeInfo` at
  // TAP TIME. A tap on a never-routed session (`route: null`) arms the 60s
  // local toast same as always — but nothing used to disarm it once the
  // session's FIRST routing record showed up on a later fleet frame, even
  // though the wire owns the badge from that point on.
  it('#4: the local 60s toast is disarmed once the wire\'s first routing record arrives, before it would fire', async () => {
    vi.useFakeTimers();
    try {
      const { fleet } = renderScreen(); // route: null at tap time
      openEffortSheet();
      fireEvent.click(screen.getByRole('button', { name: /^High/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(asks()).not.toHaveLength(0);

      // The fleet sweep's first-ever routing record for this session lands
      // before 60s — still disagreeing with the live pane, so it is this
      // effect (not the pre-existing local read-back effect) disarming the
      // timer.
      act(() => {
        fleet.setState({
          sessions: [fleetSession({
            effort: 'medium',
            route: { fields: { effort: 'low' }, degraded: null, inert: [], unreadable: [] },
          })],
        });
      });

      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.queryByText('Routing queued; the pane has not confirmed it yet')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // Item #5: the live `fleet` WS frame is never revived (`stores/fleet.ts`'s
  // `asFleetMsg` casts the raw frame), so an older server's frame can carry
  // `route` non-null with `unreadable` genuinely absent — unlike every test
  // above, which goes through this file's own typed `fleetSession()`
  // fixture and always supplies the array. `routeInfo?.unreadable
  // .includes(...)` alone throws in that case; the fix reads it through one
  // tolerant `routeUnreadable = routeInfo?.unreadable ?? []`.
  it('#5: a live route object missing `unreadable` renders without throwing', () => {
    const rawRoute = { fields: { class: 'opus' }, degraded: null, inert: [] } as unknown as FleetSession['route'];
    expect(() => renderScreen({ model: 'Opus 5', route: rawRoute })).not.toThrow();
    openModelSheet();
    expect(screen.getByRole('button', { name: /Opus class/ }).className).toContain('opt--selected');
  });
});

// D-6334: the header's chip and the inspector's routing line decide "pending" through the one `routeView`, and a class
// is pending only where the lane's provider is known and its readback can be measured.
describe("the header's model chip asks only what the lane can read back (desktop polish T3d)", () => {
  const withLaneProvider = (provider: RosterWire['provider'] | undefined): RosterWire[] =>
    BASE_ROSTER.map((a) => (a.id === 'claude' ? { ...a, ...(provider === undefined ? {} : { provider }) } : a));
  const askedOpus: Partial<FleetSession> = {
    model: 'Sonnet 5',
    route: { fields: { class: 'opus' }, degraded: null, inert: [], unreadable: [] },
  };

  it("the header's model chip shows no queued badge where the rail says nothing is asked", () => {
    for (const provider of [undefined, 'openrouter'] as const) {
      const { fleet } = renderScreen(askedOpus);
      act(() => { fleet.setState({ roster: withLaneProvider(provider) }); });
      expect(asks()).toHaveLength(0);
      cleanup();
    }
  });

  it('control: the same session on an Anthropic lane shows its queued badge', () => {
    const { fleet } = renderScreen(askedOpus);
    act(() => { fleet.setState({ roster: withLaneProvider('anthropic') }); });
    expect(asks()).not.toHaveLength(0);
  });
});

// D-8406: the model sheet names each class's model from the session's lane registry (`GET /api/models/:lane`), never
// from a name the tree spells. The operator's report of 2026-11-13: a gpt-lane session listed four model names its
// lane no longer ran. Here the lane's files answer, and the rows follow them; with no answer, the rows are class names.
describe('the model sheet names its rows from the lane registry (D-8406)', () => {
  const lane = (opus: [string, string]) => ({
    ok: true, lane: 'gpt',
    models: { kind: 'read', classes: {
      fable: { model: 'gpt-6-astra', label: 'GPT-6-Astra' }, opus: { model: opus[0], label: opus[1] },
      sonnet: { model: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' }, haiku: { model: 'gpt-6-luna', label: 'GPT-6 Luna' },
    } },
  });
  const answering = (body: unknown | null): string[] => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('/api/models/')) {
        asked.push(u);
        return body === null ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(body), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }));
    return asked;
  };
  const rowNames = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"] button.opt')).map((b) => b.textContent ?? '');

  it('a gpt session lists the catalogue label of each class\'s registry model, and lights the live one', async () => {
    const asked = answering(lane(['gpt-6.1-sol', 'GPT-6.1-Sol']));
    renderScreen({ wrapper: 'gpt', model: 'gpt-6.1-sol[1m]' });
    openModelSheet();
    await waitFor(() => expect(screen.getByRole('button', { name: /GPT-6\.1-Sol/ })).toBeInTheDocument());
    expect(asked.some((u) => u.endsWith('/api/models/gpt'))).toBe(true);
    for (const name of [/GPT-6-Astra/, /GPT-6\.1-Sol/, /GPT-6\.1 Terra/, /GPT-6 Luna/]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /GPT-6\.1-Sol/ }).className).toContain('opt--selected');
    expect(screen.getByRole('button', { name: /GPT-6\.1-Sol/ }).textContent).toContain('Opus class');
    expect(screen.getByRole('button', { name: /GPT-6-Astra/ }).className).not.toContain('opt--selected');
    // A tap still sends the class alias, whatever the label says.
    fireEvent.click(screen.getByRole('button', { name: /GPT-6 Luna/ }));
    expect(route).toHaveBeenCalledWith(ID, 'class', 'haiku');
  });

  it('a model advance on the lane changes the label with no code change', async () => {
    answering(lane(['gpt-6.2-sol', 'GPT-6.2-Sol']));
    renderScreen({ wrapper: 'gpt', model: 'gpt-6.2-sol' });
    openModelSheet();
    await waitFor(() => expect(screen.getByRole('button', { name: /GPT-6\.2-Sol/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /GPT-6\.1-Sol/ })).toBeNull();
    expect(screen.getByRole('button', { name: /GPT-6\.2-Sol/ }).className).toContain('opt--selected');
  });

  it('a lane whose registry cannot be read lists class names, never a model name', async () => {
    const asked = answering(null);
    renderScreen({ wrapper: 'gpt', model: 'gpt-6.1-sol' });
    openModelSheet();
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    const names = rowNames();
    expect(names.length, 'CONTROL: the sheet has its rows').toBe(4);
    expect(names.map((n) => n.replace(/\s+/g, ' ').trim()))
      .toEqual(['Fable class', 'Opus class', 'Sonnet class', 'Haiku class']);
    expect(names.join(' ')).not.toMatch(/\b(GPT-\d|Opus \d|Sonnet \d|Haiku \d|Fable \d)/);
  });
});

// D-8686 (re-plan R1): which list a lane's pickers show is its roster row's to decide, and the effort sheet offers the
// levels the catalogue lists for the class the session runs. A neutral second lane stands in for a managed Codex lane
// the wrapper fallback does not name.
describe("a managed Codex lane's pickers follow its roster kind (re-plan R1, D-8686)", () => {
  const LANE_B_ROW: RosterWire = {
    id: 'lane-b', label: 'Lane B', hue: 'violet', homeAble: false, hidden: false, pool: null, provider: 'openai',
    kind: 'codex', managed: true, telemetry: 'codex',
  };
  const body = {
    ok: true, lane: 'lane-b',
    models: { kind: 'read', classes: {
      fable: { model: 'model-6-delta', label: 'Delta 6', efforts: null },
      opus: { model: 'model-6.1-gamma', label: 'Gamma 6.1', efforts: ['low', 'medium', 'high', 'xhigh'] },
      sonnet: { model: 'model-6.1-alpha', label: 'Alpha 6.1', efforts: [] },
      haiku: { model: 'model-6-beta', label: 'Beta 6', efforts: ['low', 'medium'] },
    } },
  };
  const renderLaneB = (row: RosterWire, over: Partial<FleetSession> = {}): string[] => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      if (!String(url).includes('/api/models/')) return new Response('{}', { status: 200 });
      asked.push(String(url));
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    const store = makeStore();
    const fleet = createFleetStore();
    act(() => {
      fleet.setState({
        roster: [...TEST_ROSTER, row], conn: 'open',
        sessions: [fleetSession({ wrapper: 'lane-b', model: 'model-6.1-gamma', effort: 'low', ...over })],
      });
    });
    render(
      <>
        <CommandLayer openNewSession={() => {}} />
        <SessionScreen id={ID} store={store} fleet={fleet} />
        <ToastHost />
      </>,
    );
    act(() => { store.setState({ uuid: 'u1', status: 'idle' }); });
    return asked;
  };
  const rowNames = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"] button.opt'))
      .map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim());

  it('the model sheet has the four class rows and no Default row', async () => {
    renderLaneB(LANE_B_ROW);
    openModelSheet();
    await waitFor(() => expect(screen.getByRole('button', { name: /Gamma 6\.1/ })).toBeInTheDocument());
    expect(rowNames(), 'the four class rows').toHaveLength(4);
    expect(screen.queryByRole('button', { name: /^Default/ })).toBeNull();
  });

  it('the effort sheet offers the levels the lit class lists: Xhigh, and neither Max nor Ultracode', async () => {
    const asked = renderLaneB(LANE_B_ROW);
    await waitFor(() => expect(asked.length).toBeGreaterThan(0)); // the screen reads the lane's files when it mounts
    await act(async () => { await Promise.resolve(); });
    openEffortSheet();
    await waitFor(() => expect(screen.getByRole('button', { name: /^Xhigh/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Max/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ultracode/ })).toBeNull();
  });

  // The recorded-only shape (`managed: false`) and the shape an older server sends (no `managed` key at all) both fall
  // back to the wrapper check, which puts `lane-b` on the Anthropic list.
  const { managed: _managed, ...WITHOUT_MANAGED } = LANE_B_ROW;
  it('control: the same row without the managed key gets the Anthropic list, Default, Max and Ultracode', async () => {
    const asked = renderLaneB(WITHOUT_MANAGED);
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    openModelSheet();
    expect(await screen.findByRole('button', { name: /^Default/ })).toBeInTheDocument();
    cleanup();
    const again = renderLaneB(WITHOUT_MANAGED);
    await waitFor(() => expect(again.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    openEffortSheet();
    expect(await screen.findByRole('button', { name: /^Max/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Ultracode/ })).toBeInTheDocument();
  });

  it('control: the recorded-only row (managed false) also gets the Anthropic list', async () => {
    const asked = renderLaneB({ ...LANE_B_ROW, managed: false });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    openModelSheet();
    expect(await screen.findByRole('button', { name: /^Default/ })).toBeInTheDocument();
  });

  // The screen hands the roster row to `routeView`, which decides what the header calls queued. Nothing else on the
  // screen changes when it does not (the lit class, hence the levels, is the same on both lists), so the badge is what
  // measures the wiring.
  describe('the queued badge follows the roster row the screen passes to routeView', () => {
    const route = (fields: NonNullable<FleetSession['route']>['fields']): FleetSession['route'] =>
      ({ fields, degraded: null, inert: [], unreadable: [] });
    /** Opens the model sheet and waits for the lane's read to land (its rows carry the lane's own labels). */
    const readLanded = async (): Promise<void> => {
      openModelSheet();
      await screen.findByRole('button', { name: /Gamma 6\.1/ });
      // The picker opened from the card's chip and took the card's sheet's place (wave 232); shut it, so the marks are
      // read in the card again.
      const open = screen.getAllByTestId('sheet-overlay').length;
      fireEvent.click(screen.getAllByTestId('sheet-overlay').at(-1)!);
      await waitFor(() => expect(screen.queryAllByTestId('sheet-overlay').length).toBeLessThan(open));
    };

    it('a class asked on a managed Codex lane shows queued while the pane runs another class', async () => {
      renderLaneB(LANE_B_ROW, { model: 'model-6-beta', route: route({ class: 'opus' }) });
      await readLanded();
      expect(asks()).not.toHaveLength(0);
    });

    it('an effort the lit class does not list is not queued, and a listed one is', async () => {
      renderLaneB(LANE_B_ROW, { effort: 'low', route: route({ effort: 'max' }) });
      await readLanded();
      expect(asks()).toHaveLength(0);
      cleanup();
      renderLaneB(LANE_B_ROW, { effort: 'low', route: route({ effort: 'high' }) });
      await readLanded();
      expect(asks()).not.toHaveLength(0);
    });
  });
});

// R3b fix round 1, F1 and F3: the model picker's note, through the real screen. The lane read is the one fetch this
// file answers with a body: a never-made lane says it has no registry, an Anthropic lane's absent says nothing (its rows
// are the client's own aliases), and a transient answer says its word. Deleting the note's wiring in `SessionScreen`
// reds the first case; making the Anthropic absent show the note reds the second.
describe('the model picker says why it names no model (R3b)', () => {
  const answerLaneWith = (models: unknown): void => {
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('/api/models/')) {
        const lane = decodeURIComponent(u.split('/api/models/')[1]!.split('?')[0]!);
        return new Response(JSON.stringify({ ok: true, lane, models }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    }));
  };

  it('a lane whose registry was never made: the note says so, above the class rows', async () => {
    answerLaneWith({ kind: 'absent', laneKind: 'never-made' });
    renderScreen({ wrapper: 'gpt' });
    openModelSheet();
    expect((await screen.findByTestId('pick-note')).textContent).toMatch(/no class registry/);
  });

  it('an Anthropic lane\'s absent: no note at all, and the alias rows as always', async () => {
    answerLaneWith({ kind: 'absent', laneKind: 'anthropic' });
    renderScreen();
    openModelSheet();
    expect(await screen.findByRole('button', { name: /Opus class/ })).toBeInTheDocument();
    // let the lane's read land before measuring the note's absence
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('/api/models/claude'))).toBe(true));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId('pick-note')).toBeNull();
  });

  // Fix round 2, N5: the kept-read-plus-word path through the screen. The read on mount names the models; the picker
  // opening asks again and the box is busy, so the rows keep the read's labels and the note says the word beside them.
  // Dropping the screen's transient argument to the note reds this case.
  it('a good read, then busy on opening: the rows keep the models, and the note says the word', async () => {
    const good = { kind: 'read', classes: {
      fable: { model: 'model-6-delta', label: 'Delta 6', efforts: null },
      opus: { model: 'model-6.1-gamma', label: 'Gamma 6.1', efforts: null },
      sonnet: { model: 'model-6.1-alpha', label: 'Alpha 6.1', efforts: null },
      haiku: { model: 'model-6-beta', label: 'Beta 6', efforts: null },
    } };
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (!u.includes('/api/models/')) return new Response('{}', { status: 200 });
      asked.push(u);
      const lane = decodeURIComponent(u.split('/api/models/')[1]!.split('?')[0]!);
      const models = asked.length === 1 ? good : { kind: 'busy' };
      return new Response(JSON.stringify({ ok: true, lane, models }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    renderScreen({ wrapper: 'gpt' });
    await waitFor(() => expect(asked.length).toBe(1)); // the read on mount
    await act(async () => { await Promise.resolve(); });
    openModelSheet();
    await waitFor(() => expect(asked.length).toBe(2)); // the picker opening asks again
    expect((await screen.findByTestId('pick-note')).textContent).toMatch(/busy.*reads the lane again/i);
    expect(screen.getByRole('button', { name: /Gamma 6\.1/ })).toBeInTheDocument();
  });

  // Follow-up transient-beside-kept-answer (item 2): an Anthropic lane's absent rides through a busy. The read on mount is
  // the absent; the picker opening asks again and the box is busy. The absent keeps its lane kind, so the picker adds no
  // note over the alias rows, and the busy does not replace it (if it did, the note would say the box was busy).
  it('an Anthropic absent, then busy on opening: still no note, and the alias rows as always', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (!u.includes('/api/models/')) return new Response('{}', { status: 200 });
      asked.push(u);
      const lane = decodeURIComponent(u.split('/api/models/')[1]!.split('?')[0]!);
      const models = asked.length === 1 ? { kind: 'absent', laneKind: 'anthropic' } : { kind: 'busy' };
      return new Response(JSON.stringify({ ok: true, lane, models }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    renderScreen();
    await waitFor(() => expect(asked.length).toBe(1)); // the read on mount
    await act(async () => { await Promise.resolve(); });
    openModelSheet();
    await waitFor(() => expect(asked.length).toBe(2)); // the picker opening asks again, and the box is busy
    await act(async () => { await Promise.resolve(); });
    expect(await screen.findByRole('button', { name: /Opus class/ })).toBeInTheDocument();
    expect(screen.queryByTestId('pick-note')).toBeNull();
  });

  it('a busy box: the note says the word', async () => {
    answerLaneWith({ kind: 'busy' });
    renderScreen({ wrapper: 'gpt' });
    openModelSheet();
    expect((await screen.findByTestId('pick-note')).textContent).toMatch(/busy.*reads the lane again/i);
  });
});
