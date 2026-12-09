import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { SPAWN_STALL_MS, type FleetSession, type NodeWire, type ProjectPoolsWire, type ProjectRow, type RunSummary, type UpdatesView } from '../../shared/api';
import { fleetSession, DEAD_LIFECYCLE } from './fleetFixture';
import { withRunBinding } from './runBindingFixture';
import { createFleetStore, useFleetStore, type FleetStore } from '../src/stores/fleet';
import { ApiError, api } from '../src/lib/api';
import { ack, loadAcks, resetAcks } from '../src/lib/seen';
import { navigate } from '../src/lib/router';
import { FleetScreen } from '../src/screens/FleetScreen';
import { renderFleet } from './fleetHost';
import { SkinSetProvider } from '../src/skins/frame';
import { REFINED_SET } from '../src/skins/refined/parts';
import { AccountsStrip } from '../src/fleet/AccountsStrip';
import { ToastHost } from '@overlord/ui';
import { TEST_ROSTER } from './rosterFixture';
import { activity, frame, lease, unowned } from './delegationFixture';
import { clearScreenCache } from '../src/lib/screenCache';

// foldState.ts persists to localStorage — clear it so one test's fold can
// never leak into the next's initial (expanded) expectation. `resetAcks` for
// the watermark's half: seen.ts holds its map for the document's lifetime and
// never re-reads storage (that is what stops a refused write being rolled
// back a tick later), so clearing the key alone leaves one test's acks
// clearing the next test's badges.
beforeEach(() => {
  window.localStorage.clear();
  resetAcks();
  FleetSocket.instances = [];
  // The screen's one /api/updates poll (UpdateIndicator, centralised-update §13)
  // answers NOTHING by default, so no case here issues a real fetch for it and
  // no update line appears in a case that is not about one — a second status region
  // would make the mark-seen case's bare getByRole('status') (`:2246`) ambiguous. A case
  // about the update line re-spies with its own answer.
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// — fixtures —

const MIN = 60_000;

/** Stubs the real `fetch` (not the `api` module) so a request runs through
 *  the actual `ApiError` construction — this is the only way to exercise the
 *  `body.stderr` vs `body.error` translation that `apiErrorText` handles and
 *  a raw `err.message` does not. Mirrors the server's real 502 shape for a
 *  failed lifecycle route (`{ ok: false, stderr }`, no `error` key).
 *
 *  Unlike the sibling helper in session-card.test.tsx, this mounts the full
 *  FleetScreen tree, where other reads call fetch on mount too: the fleet
 *  store's `connect()` reads /api/accounts, the test host's
 *  `FleetChromeProvider` polls /api/fleet/health (its /api/updates poll
 *  starts too, but this file spies `api.updates` to a promise that never
 *  settles, so that one never reaches fetch), `HotFilesStrip` reads
 *  /api/claims, and the banner stack's own `usePasskeyStatus()` reads
 *  /api/auth/status once and hands it to `PasskeyNotice` as a prop.
 *  (`AccountsStrip` reads the store since C8, D-6440, and `FleetHostBanner`
 *  takes its health as a prop, as it did before C8; neither fetches.) A Response
 *  body can only be read once. A single shared `mockResolvedValue(response)`
 *  would let the first of those consume the body, leaving later callers
 *  (our click) with an empty, already-read stream — so this hands back a
 *  fresh Response per call instead. */
const stubFetch502 = (stderr: string): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ ok: false, stderr }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  );
};

/** A real `AccountsResponse` for `GET /api/accounts` — the reap-flow fetch
 *  stubs below used to fall through to a bare `new Response('{}')` for it
 *  (a wire shape the server never sends, since `accounts`/`projected`/
 *  `roster` are none of them optional). The fleet store's one accounts poll
 *  hits this route on every FleetScreen mount (its `connect()` reads it at
 *  once; AccountsStrip reads the store and fetches nothing, C8, D-6440), so
 *  those guards were load-bearing for this suite rather than a production-only
 *  boundary check (fix round 1). */
const accountsRoute = (): Response =>
  new Response(JSON.stringify({ accounts: [], projected: null, roster: TEST_ROSTER }), {
    status: 200, headers: { 'content-type': 'application/json' },
  });

const session = (over: Partial<FleetSession> = {}): FleetSession => (fleetSession({ id: 'claude:ProjectC', home: '/home/u', project: 'ProjectC', workdir: '/home/u/projects/ProjectC', statusUpdatedAt: Date.now() - 2 * MIN, limits: { five: 10, seven: 40 }, version: '2.1.0', ...over }));

/** Store whose ReconnectingSocket gets an inert fake — connect() is harmless. */
const makeStore = (): FleetStore =>
  createFleetStore({
    makeSocket: () =>
      ({
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        close(): void {},
      }) as unknown as WebSocket,
  });

class FleetSocket {
  static instances: FleetSocket[] = [];

  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;

  constructor() {
    FleetSocket.instances.push(this);
  }

  close(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  message(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }

  drop(): void {
    this.onclose?.(new Event('close') as CloseEvent);
  }
}

const makeLiveStore = (roster = TEST_ROSTER): FleetStore => createFleetStore({
  makeSocket: () => new FleetSocket() as unknown as WebSocket,
  catchUp: async () => ({ events: [], epoch: 'test', seq: 0, resync: false }),
  fetchFeed: async () => ({ events: [] }),
  fetchAccounts: async () => ({ accounts: [], projected: null, roster }),
});

const latestFleetSocket = (): FleetSocket => {
  const socket = FleetSocket.instances[FleetSocket.instances.length - 1];
  if (socket === undefined) throw new Error('no fleet socket');
  return socket;
};

/** A frame as a current server sends it (D-7182, C7d): seeded sessions carry the run binding the server sends over the
 *  runs the store holds once the patch lands (`runBindingFixture.ts`). */
const seed = (store: FleetStore, patch: Partial<ReturnType<FleetStore['getState']>>): void => {
  act(() => {
    store.setState(patch.sessions === undefined ? patch
      : { ...patch, sessions: withRunBinding(patch.sessions, patch.runs ?? store.getState().runs) });
  });
};

/** Desktop polish wave 206: a project with no live row (archived rows only, or none) sits in the section of projects
 *  with no sessions, closed by default; this opens it. */
const openNoSessions = (): void => {
  const t = document.querySelector<HTMLElement>('.fleet-no-sessions-toggle');
  if (t !== null && t.getAttribute('aria-expanded') === 'false') fireEvent.click(t);
};

/** D-6088: a project with no live member is rolled up by default; a case about what its body holds opens it first,
 *  as the operator would, with the card's own ▾. */
const expandProject = (project: string): void => {
  const cardOf = (): Element | undefined => [...document.querySelectorAll('.proj-card')]
    .find((c) => c.querySelector('.proj-card-name')?.textContent === project);
  // Wave 206: a card not in the list may be in the section of projects with no sessions.
  if (cardOf() === undefined) openNoSessions();
  const card = cardOf();
  const toggle = card?.querySelector<HTMLElement>('.proj-card-toggle');
  if (!toggle) throw new Error(`no card toggle for ${project}`);
  fireEvent.click(toggle);
};

/** D-6088: a coordinator's two or more workers fold into one line; a case about the workers' own rows opens it
 *  through the stored per-device preference, before mount. */
const openWorkersOf = (coordinatorId: string): void => {
  window.localStorage.setItem('ccrc.fleet-rollup.v1', JSON.stringify({ projects: {}, openChildren: [coordinatorId] }));
};

// — FleetScreen —

describe('FleetScreen', () => {
  it('renders a card per session with account label and status word', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      roster: TEST_ROSTER,
      sessions: [
        session({
          id: 'claude:ProjectC',
          status: 'busy',
          bucket: 'working',
          statusUpdatedAt: Date.now() - 4 * MIN,
        }),
        session({
          id: 'claude9:project-f',
          wrapper: 'claude9',
          project: 'project-f',
          status: 'idle',
        }),
      ],
    });

    // Both cards, titled by project, with jargon-free account labels. The
    // account label also appears once in the accounts strip, so allow multiples.
    expect(screen.getByText('ProjectC')).toBeInTheDocument();
    expect(screen.getByText('project-f')).toBeInTheDocument();
    // D-5545: the account lane left the card (a header fact now).

    // Status is dot + word, never dot alone. SessionLine (unlike the SessionCard
    // it replaces) carries no relative timestamp — that's cut, not moved.
    expect(screen.getByRole('img', { name: 'working' })).toBeInTheDocument();
    expect(screen.getByText('working')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'idle' })).toBeInTheDocument();
    expect(screen.getByText('idle')).toBeInTheDocument();
  });

  it('opens the roster-derived pool picker from a project card', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({
      roots: [],
      projects: [{
        name: 'demo', workdir: '/demo', pool: { state: 'tagged', name: 'pool-a' },
        placement: { kind: 'unmeasurable' },
      }],
    });
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      roster: TEST_ROSTER.map((account) => ({
        ...account,
        pool: account.id === 'claude' ? 'pool-a' : null,
      })),
      pools: {
        listed: true,
        byProject: { demo: { state: 'tagged', name: 'pool-a' } },
        enforcement: 'enforced',
      },
      sessions: [session({ project: 'demo' })],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'project pool pool-a' }));

    expect(screen.getByRole('heading', { name: 'Which pool runs this project?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'pool pool-a' })).toBeInTheDocument();
  });

  it('shows the attention badge when a dialog is pending', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [session({ dialogPending: true, bucket: 'attention' })] });

    // The attention SENTENCE is gone from the line (SessionLine.tsx) — it
    // becomes the dot plus the bare word "waiting". The badge now lives twice:
    // once on the line's own lamp, once on the project header (proj-card-attn),
    // which is what lets a fold never hide it.
    expect(screen.getByText('waiting')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'waiting on you' })).toHaveLength(2);
  });

  // Task 6 deleted SessionLine's defensive client-side OR of
  // `hookState === 'waiting'` into dialogPending — the server already folds
  // that into `bucket` (shared/api.ts's `sessionBucket`), and the client no
  // longer re-derives it. A session the default fixture calls `idle` reads
  // `idle`, even with a hook actively reporting `waiting`.
  it('does not render the waiting treatment from hookState alone — only the server bucket decides', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ dialogPending: false, hookState: 'waiting', bucket: 'idle' })],
    });

    expect(screen.queryByText('waiting')).not.toBeInTheDocument();
    expect(screen.getByText('idle')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'waiting on you' })).not.toBeInTheDocument();
  });

  it('renders the subagent chip on the line when the hook reports subagents running', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ subagents: [{ name: 'reviewer', startedAt: 1 }] })],
    });

    // D-5545: the subagent disclosure is a header fact; the card is a glance.
    expect(screen.queryByLabelText('1 subagent')).toBeNull();
  });

  it('shows the muted ask summary line under a waiting session', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ hookState: 'waiting', askSummary: 'Deploy now?' })],
    });

    // D-5545: the question is the header's; the card's marker says `needs you` on an attention row.
    expect(screen.queryByText('Deploy now?')).toBeNull();
  });

  it("shows a persistent offline banner when conn is 'down', keeping last-known cards", () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'down', sessions: [session()] });

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
    expect(screen.getByText('ProjectC')).toBeInTheDocument();
  });

  // An empty pane through an outage: the socket's reconnect loop reads `connecting` for each attempt and `down` when it
  // closes, and on a real network an attempt to an unreachable host stays `connecting` for seconds. The pane keeps
  // saying the link is down for the whole outage, the attempt's state whatever it is.
  describe('the offline banner on an empty pane through an outage', () => {
    const offlineBanner = (): HTMLElement | null =>
      screen.queryAllByRole('status').find((el) => el.textContent === 'Reconnecting…') ?? null;
    /** The page's `online` event: the store nudges its socket, which starts the next attempt at once. */
    const nextAttempt = (): void => { act(() => { window.dispatchEvent(new Event('online')); }); };

    it("keeps 'Reconnecting…' in both `down` and each later `connecting` attempt, and drops it on `open`", () => {
      const store = makeLiveStore();
      renderFleet(<FleetScreen store={store} />);
      act(() => {
        latestFleetSocket().open();
        latestFleetSocket().message({ type: 'fleet', sessions: [] });
      });
      expect(store.getState().conn).toBe('open');
      expect(offlineBanner()).toBeNull();

      act(() => { latestFleetSocket().drop(); });
      expect(store.getState().conn).toBe('down');
      expect(offlineBanner(), 'down').not.toBeNull();

      nextAttempt();
      expect(store.getState().conn).toBe('connecting');
      expect(store.getState().sessions).toEqual([]);
      expect(offlineBanner(), 'the attempt after the loss').not.toBeNull();
      expect(screen.queryByText('Last known state — connecting…')).toBeNull();

      // The attempt fails and the next one starts: still said.
      act(() => { latestFleetSocket().drop(); });
      expect(offlineBanner(), 'down again').not.toBeNull();
      nextAttempt();
      expect(store.getState().conn).toBe('connecting');
      expect(offlineBanner(), 'the second attempt').not.toBeNull();

      // The link is back: the banner goes, and a later attempt is a fresh outage's again.
      act(() => { latestFleetSocket().open(); });
      expect(store.getState().conn).toBe('open');
      expect(offlineBanner()).toBeNull();
      store.getState().disconnect();
    });

    it('a cold start that has not yet failed shows no banner, as before', () => {
      const store = makeLiveStore();
      renderFleet(<FleetScreen store={store} />);
      expect(store.getState().conn).toBe('connecting');
      expect(offlineBanner()).toBeNull();
      expect(screen.queryByText('Last known state — connecting…')).toBeNull();
      expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(3);
      store.getState().disconnect();
    });

    it("a cold start whose first attempt failed keeps 'Reconnecting…' through the next attempt", () => {
      const store = makeLiveStore();
      renderFleet(<FleetScreen store={store} />);
      act(() => { latestFleetSocket().drop(); });
      expect(store.getState().conn).toBe('down');
      expect(offlineBanner()).not.toBeNull();
      nextAttempt();
      expect(store.getState().conn).toBe('connecting');
      expect(offlineBanner()).not.toBeNull();
      store.getState().disconnect();
    });

    it("with sessions held, an attempt after the loss still says 'Last known state — connecting…' and only that", () => {
      const store = makeLiveStore();
      renderFleet(<FleetScreen store={store} />);
      act(() => { latestFleetSocket().open(); });
      seed(store, { sessions: [session()] });
      act(() => { latestFleetSocket().drop(); });
      expect(offlineBanner()).not.toBeNull();
      expect(screen.queryByText('Last known state — connecting…')).toBeNull();
      nextAttempt();
      expect(store.getState().conn).toBe('connecting');
      expect(screen.getByText('Last known state — connecting…')).toBeInTheDocument();
      expect(offlineBanner()).toBeNull();
      store.getState().disconnect();
    });
  });

  it('renders the first-run block when the fleet is empty and connected', async () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [] });

    // Drawn once the first-run read settles (fix round 2); it fails here, so the plain block.
    expect(await screen.findByText('No sessions yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a session' })).toBeInTheDocument();
  });

  it('renders 3 skeleton cards while connecting with nothing known', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    // untouched store: conn 'connecting', no sessions
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(3);
  });

  // Review fix: AccountsStrip is the app's only door to /accounts (Task 6).
  // It used to sit inside the populated arm only, so a phone that had never
  // started a session — the first-run block is exactly what a brand-new
  // fleet renders — had no accounts strip and so no way to reach /accounts
  // at all. Same gap in the loading branch: a fleet mid-first-connect also
  // rendered no strip.
  it('renders the accounts strip in the first-run block, not just the populated fleet', async () => {
    // The strip reads the app-wide fleet store's accounts answer, which that store's one poll writes (C8, D-6440).
    act(() => {
      useFleetStore.setState({
        usage: [{ wrapper: 'claude', five: 0, seven: 0, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false }],
      });
    });
    onTestFinished(() => { useFleetStore.setState({ usage: null }); });
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [] });

    expect(await screen.findByText('No sessions yet')).toBeInTheDocument();
    // With a lane to show, the strip is a group of lane doors (T2c, D-6329): found by its lane card. jsdom is a phone here,
    // where the bottom bar holds the Accounts place and the strip draws no All accounts (desktop-polish PL10, review 1466 F3).
    await waitFor(() => expect(document.querySelector('.accounts-strip .account-gauge')).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'All accounts' })).toBeNull();
  });

  it('renders the accounts strip during the initial skeleton load, not just once sessions are known', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    // untouched store: conn 'connecting', no sessions — same state as the
    // skeleton test above. jsdom is a phone here: the bottom bar's Accounts door is the door, so the strip draws no
    // placeholder (desktop-polish PL10, review 1466 F3, the ruling on 15104); at the desk the placeholder is the door.
    expect(screen.queryByRole('link', { name: 'account usage — open accounts' })).toBeNull();
    cleanup();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('min-width: 900px'), media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    onTestFinished(() => { vi.unstubAllGlobals(); });
    renderFleet(<FleetScreen store={makeStore()} />);
    expect(screen.getByRole('link', { name: 'account usage — open accounts' })).toBeInTheDocument();
  });

  // Desktop-polish PL10 (D-7952; the coordinator's ruling of 2026-11-04, leave 14832): the phone's bottom bar is the phone's one
  // navigation, so the fleet head draws no door to a place the bar holds (Docs, the Accounts place, the Inbox's mail), and
  // keeps the doors the bar lacks, Settings and the bell. The bar's doors, with no sessions too, are `test/phone-bar.test.tsx`'s.
  it('the fleet head draws no Docs, Account or Mail door; Settings and the bell stay', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    for (const sessions of [[], [session({ id: 'claude:ask-a', bucket: 'attention' })]]) {
      seed(store, { conn: 'open', sessions, fleetFrameSeen: true });
      const head = document.querySelector<HTMLElement>('.fleet-head-right')!;
      expect(within(head).queryByRole('button', { name: /^(Docs|Account|Mail)\b/ })).toBeNull();
      expect(head.querySelector('.docs-door, .accounts-door, .mail-badge')).toBeNull();
      // Settings is always drawn.
      expect(within(head).getByRole('button', { name: /^Settings/ })).toBeInTheDocument();
    }
    // The bell is drawn where the browser offers push (`pushSupported`), which jsdom does not: offered here, it stays in the
    // head (review 1466 F19: the case's name says so).
    cleanup();
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'default' });
    Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration: async () => undefined }, configurable: true });
    onTestFinished(() => { vi.unstubAllGlobals(); delete (navigator as { serviceWorker?: unknown }).serviceWorker; });
    const pushing = makeStore();
    renderFleet(<FleetScreen store={pushing} />);
    seed(pushing, { conn: 'open', sessions: [], fleetFrameSeen: true });
    expect(within(document.querySelector<HTMLElement>('.fleet-head-right')!).getByRole('button', { name: /^Notifications (on|off)$/ })).toBeInTheDocument();
  });

  // The runs line says what it counts (T2d, D-6330): "N active" is the runs in `ACTIVE_RUN_STATES`, "N open" is what
  // is left when none is active but some are open.
  it('Runs · active counts dispatched, working and unknown only', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session()],
      runs: [
        runRow({ id: 1, state: 'dispatched' }),
        runRow({ id: 2, state: 'working' }),
        runRow({ id: 3, state: 'unknown' }),
        runRow({ id: 4, state: 'planned' }),
      ],
      runsFrameSeen: true,
    });
    expect(screen.getByRole('button', { name: /^Runs · 3 active$/ })).toHaveClass('fleet-runs-row');
    seed(store, { runs: [runRow({ id: 4, state: 'planned' }), runRow({ id: 5, state: 'awaiting-review' })] });
    expect(screen.getByRole('button', { name: /^Runs · 2 open$/ })).toHaveClass('fleet-runs-row');
  });

  it('renders notices as dismissible banners', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session()],
      notices: [{ id: 1, message: 'ProjectC moved to team·alt' }],
    });

    expect(screen.getByText('ProjectC moved to team·alt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('ProjectC moved to team·alt')).not.toBeInTheDocument();
  });

  describe('project-specific placement refresh', () => {
    const projectRows = (projects: ProjectRow[]) => Promise.resolve({ roots: [], projects });

    it('loads placements after the first pools frame and matches each row to its project card', async () => {
      vi.spyOn(api, 'projects').mockImplementation(() => projectRows([
        { name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude9', score: 9 } },
        { name: 'beta', workdir: '/beta', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude', score: 18 } },
      ]));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' }), session({ id: 'b', project: 'beta' })],
      });

      expect(await screen.findByRole('button', { name: 'New workspace on alpha — team·alt, 91% free' }))
        .toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'New workspace on beta — team·max, 82% free' }))
        .toBeInTheDocument();
    });

    // Task 7 (board-placement wave 2): `refreshProjects` also lifts the last
    // successful read onto the fleet store itself (`setProjects`), not just
    // this screen's own component-local `projectRows` — the session view
    // reads it from THERE, with no round trip of its own, so a ready read
    // that never reaches the store would leave that view permanently blind.
    it('writes the last successful read onto the fleet store too, not just this screen\'s own rows', async () => {
      vi.spyOn(api, 'projects').mockResolvedValue({
        roots: [],
        projects: [{ name: 'alpha', workdir: '/alpha', repo: { state: 'named', slug: 'o/alpha' } }],
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      await waitFor(() => expect(store.getState().projects?.[0]?.name).toBe('alpha'));
    });

    it('a malformed /api/projects answer never reaches the store\'s projects', async () => {
      // Through the REAL adapter: fetch answers a 200 `{}` for the project list only.
      const asked = vi.fn();
      vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
        if (url.startsWith('/api/projects')) {
          asked();
          return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
        }
        return url === '/api/accounts' ? Promise.resolve(accountsRoute()) : new Promise<Response>(() => {});
      }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, { conn: 'open', roster: TEST_ROSTER, pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
      await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(store.getState().projects).toBeNull();
    });

    it('skips the null-state cold-load sweep, then refreshes for each pools frame only', async () => {
      const projects = vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      expect(projects).not.toHaveBeenCalled();

      seed(store, { conn: 'open' });
      expect(projects).not.toHaveBeenCalled();
      seed(store, { pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(1));
      seed(store, { pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
    });

    it('refreshes on visible-page return, but never while hidden, on focus, or with elapsed time', async () => {
      vi.useFakeTimers();
      try {
        const projects = vi.spyOn(api, 'projects').mockReturnValue(new Promise(() => {}));
        const store = makeStore();
        seed(store, { pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
        renderFleet(<FleetScreen store={store} />);
        expect(projects).toHaveBeenCalledTimes(1);
        act(() => {
          vi.advanceTimersByTime(120_000);
          window.dispatchEvent(new Event('focus'));
        });
        expect(projects).toHaveBeenCalledTimes(1);

        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(projects).toHaveBeenCalledTimes(1);

        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(projects).toHaveBeenCalledTimes(2);
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });

    it('coalesces an equal reconnect pools frame with an unresolved visible refresh', async () => {
      vi.useFakeTimers();
      try {
        let resolveInitial!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        let resolveVisible!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        const projects = vi.spyOn(api, 'projects')
          .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve; }))
          .mockImplementationOnce(() => new Promise((resolve) => { resolveVisible = resolve; }));
        const store = makeLiveStore();
        renderFleet(<FleetScreen store={store} />);
        const pools = { listed: true as const, byProject: {}, enforcement: 'enforced' as const };

        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });
        expect(projects).toHaveBeenCalledTimes(1);
        await act(async () => {
          resolveInitial({ roots: [], projects: [] });
          await Promise.resolve();
        });

        act(() => {
          latestFleetSocket().drop();
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(projects).toHaveBeenCalledTimes(2);
        act(() => { vi.advanceTimersByTime(500); });
        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });

        expect(projects).toHaveBeenCalledTimes(2);
        await act(async () => {
          resolveVisible({ roots: [], projects: [] });
          await Promise.resolve();
        });
        store.getState().disconnect();
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });

    it('coalesces a recursively reordered equal reconnect pools frame with an unresolved visible refresh', async () => {
      vi.useFakeTimers();
      try {
        let resolveInitial!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        const projects = vi.spyOn(api, 'projects')
          .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve; }))
          .mockImplementationOnce(() => new Promise(() => {}));
        const store = makeLiveStore();
        renderFleet(<FleetScreen store={store} />);
        const pools: ProjectPoolsWire = {
          listed: true,
          byProject: {
            alpha: { state: 'tagged', name: 'pool-a' },
            beta: { state: 'tagged', name: 'pool-b' },
          },
          enforcement: 'enforced',
        };
        // Every object is fresh. The equal reconnect changes insertion order at
        // the frame, map, and each nested project-pool level.
        const reordered: ProjectPoolsWire = {
          enforcement: 'enforced',
          byProject: {
            beta: { name: 'pool-b', state: 'tagged' },
            alpha: { name: 'pool-a', state: 'tagged' },
          },
          listed: true,
        };

        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });
        expect(projects).toHaveBeenCalledTimes(1);
        await act(async () => {
          resolveInitial({ roots: [], projects: [] });
          await Promise.resolve();
        });

        act(() => {
          latestFleetSocket().drop();
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(projects).toHaveBeenCalledTimes(2);
        act(() => { vi.advanceTimersByTime(500); });
        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools: reordered });
        });

        expect(projects).toHaveBeenCalledTimes(2);
        store.getState().disconnect();
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });

    it('refreshes immediately for a changed reconnect pools frame during a visible refresh', async () => {
      vi.useFakeTimers();
      try {
        let resolveInitial!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        const projects = vi.spyOn(api, 'projects')
          .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve; }))
          .mockImplementation(() => new Promise(() => {}));
        const store = makeLiveStore();
        renderFleet(<FleetScreen store={store} />);
        const pools = { listed: true as const, byProject: {}, enforcement: 'enforced' as const };

        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });
        await act(async () => {
          resolveInitial({ roots: [], projects: [] });
          await Promise.resolve();
        });
        expect(projects).toHaveBeenCalledTimes(1);

        act(() => {
          latestFleetSocket().drop();
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(projects).toHaveBeenCalledTimes(2);
        act(() => { vi.advanceTimersByTime(500); });
        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({
            type: 'pools',
            pools: {
              listed: true,
              byProject: { alpha: { state: 'tagged', name: 'pool-a' } },
              enforcement: 'enforced',
            },
          });
        });

        expect(projects).toHaveBeenCalledTimes(3);

        act(() => {
          latestFleetSocket().message({ type: 'pools', pools });
        });
        expect(projects).toHaveBeenCalledTimes(4);
        store.getState().disconnect();
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });

    it('refreshes after a successful workspace add, but not after a failed one', async () => {
      const projects = vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
      const add = vi.spyOn(api, 'workspaceAdd')
        .mockResolvedValueOnce({ named: false })
        .mockRejectedValueOnce(new ApiError(502, { ok: false, stderr: 'refused' }));
      const store = makeStore();
      renderFleet(<><FleetScreen store={store} /><ToastHost /></>);
      seed(store, {
        conn: 'open',
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(1));

      fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      // A success closes the sheet.
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Add workspace' })).not.toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
      await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByText(/refused/)).toBeInTheDocument());
      expect(projects).toHaveBeenCalledTimes(2);
    });

    it('carries the row pool into the opened sheet when the pools frame disagrees', async () => {
      vi.spyOn(api, 'projects').mockResolvedValue({
        roots: [],
        projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
          placement: { kind: 'none', pool: 'pool-a' },
        }],
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude9' ? 'pool-b' : 'pool-a',
        })),
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-a' } },
          enforcement: 'enforced',
        },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      const poolChip = await screen.findByLabelText('project pool pool-b');
      expect(poolChip).toHaveTextContent('pool-b');
      const add = screen.getByRole('button', { name: /New workspace on alpha/ });
      expect(add.getAttribute('aria-label')).toContain('nothing in pool pool-b is placeable');
      expect(add.getAttribute('aria-label')).not.toContain('pool-a');

      fireEvent.click(poolChip);
      const sheet = screen.getByRole('dialog', { name: 'Which pool runs this project?' });
      expect(sheet).toHaveTextContent('alpha is in pool pool-b.');
      expect(sheet).not.toHaveTextContent('alpha is in pool pool-a.');
    });

    it('remeasures the selected route pool while its sheet remains open', async () => {
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
          placement: { kind: 'none', pool: 'pool-a' },
        }] })
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
          placement: { kind: 'none', pool: 'pool-b' },
        }] });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude9' ? 'pool-b' : 'pool-a',
        })),
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-a' } },
          enforcement: 'enforced',
        },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      fireEvent.click(await screen.findByLabelText('project pool pool-a'));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      seed(store, {
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-b' } },
          enforcement: 'enforced',
        },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      // The chip's own update commits before this screen's passive effects run,
      // so waiting on the chip alone would read the sheet a beat too early —
      // and pass against an unfixed screen for the wrong reason.
      await act(async () => { await Promise.resolve(); });

      expect(screen.getByLabelText('project pool pool-b')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-b.');
    });

    it('keeps the last route-measured pool when the project vanishes from a refresh, rather than falling to the frame', async () => {
      // D-2722. The frame here says pool-a and the route says pool-b, so a
      // selection cleared on the `missing` read is visible as the FRAME's
      // answer rather than as emptiness — and `projectPoolOf` would fabricate
      // `untagged` ("every account may serve it") for a project the frame had
      // never listed at all, which is the constraint-lifting direction.
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
          placement: { kind: 'none', pool: 'pool-b' },
        }] })
        .mockResolvedValueOnce({ roots: [], projects: [] });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude9' ? 'pool-b' : 'pool-a',
        })),
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-a' } },
          enforcement: 'enforced',
        },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      fireEvent.click(await screen.findByLabelText('project pool pool-b'));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-b.');

      // An agent-link drop answers 200 with an empty list — `/api/projects` has
      // no 503 arm — while the same outage emits a changed frame that drives
      // this very refresh. The session keeps the card on screen.
      seed(store, {
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-a' }, beta: { state: 'untagged' } },
          enforcement: 'enforced',
        },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      await act(async () => { await Promise.resolve(); });

      const sheet = screen.getByRole('dialog', { name: 'Which pool runs this project?' });
      expect(sheet).toHaveTextContent('alpha is in pool pool-b.');
      expect(sheet).not.toHaveTextContent('alpha is in pool pool-a.');
      // The card stops claiming a pool, which is correct — the route no longer
      // measures one. The sheet must not answer from the frame in its place.
      expect(screen.queryByLabelText(/project pool/)).not.toBeInTheDocument();
    });

    it('replaces a settled write read-back with a later route pool while the sheet remains open', async () => {
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
          placement: { kind: 'unmeasurable' },
        }] })
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
          placement: { kind: 'none', pool: 'pool-a' },
        }] })
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
          placement: { kind: 'none', pool: 'pool-b' },
        }] });
      vi.spyOn(api, 'setProjectPool').mockResolvedValue({
        ok: true,
        pool: { state: 'tagged', name: 'pool-a' },
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude9' ? 'pool-b' : 'pool-a',
        })),
        pools: {
          listed: true,
          byProject: { alpha: { state: 'untagged' } },
          enforcement: 'enforced',
        },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      fireEvent.click(await screen.findByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      }));
      fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByLabelText('project pool pool-a')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      seed(store, {
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-b' } },
          enforcement: 'enforced',
        },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(3));
      await act(async () => { await Promise.resolve(); });

      expect(screen.getByLabelText('project pool pool-b')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-b.');
    });

    it('freezes the selected route pool during the sheet exit animation', async () => {
      const getComputedStyle = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElt) => {
        const styles = getComputedStyle(element, pseudoElt);
        if (element instanceof HTMLElement && element.hasAttribute('data-vaul-drawer')) {
          Object.defineProperty(styles, 'animationName', {
            configurable: true,
            get: () => element.dataset.state === 'closed' ? 'slideToBottom' : 'slideFromBottom',
          });
        }
        return styles;
      });
      let resolveRefresh!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
          placement: { kind: 'none', pool: 'pool-a' },
        }] })
        .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude9' ? 'pool-b' : 'pool-a',
        })),
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-a' } },
          enforcement: 'enforced',
        },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      fireEvent.click(await screen.findByLabelText('project pool pool-a'));
      seed(store, {
        pools: {
          listed: true,
          byProject: { alpha: { state: 'tagged', name: 'pool-b' } },
          enforcement: 'enforced',
        },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      fireEvent.click(screen.getByTestId('sheet-overlay'));
      await act(async () => {
        resolveRefresh({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
          placement: { kind: 'none', pool: 'pool-b' },
        }] });
      });

      const closingSheet = document.querySelector<HTMLElement>('.sheet-panel');
      expect(closingSheet).not.toBeNull();
      expect(closingSheet).toHaveTextContent('alpha is in pool pool-a.');
      expect(closingSheet).not.toHaveTextContent('alpha is in pool pool-b.');
    });

    it('refreshes route-coherent pool and placement after a successful pool write', async () => {
      const projects = vi.spyOn(api, 'projects').mockResolvedValue({
        roots: [],
        projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
          placement: { kind: 'unmeasurable' },
        }],
      });
      vi.spyOn(api, 'setProjectPool').mockResolvedValue({
        ok: true,
        pool: { state: 'tagged', name: 'pool-a' },
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : null,
        })),
        pools: { listed: true, byProject: { alpha: { state: 'untagged' } }, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      fireEvent.click(await screen.findByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      }));
      fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));

      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');
    });

    it('keeps the write response visible while the coherent refresh is pending', async () => {
      let resolveRefresh!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
            placement: { kind: 'unmeasurable' },
          }],
        })
        .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
      vi.spyOn(api, 'setProjectPool').mockResolvedValue({
        ok: true,
        pool: { state: 'tagged', name: 'pool-a' },
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : null,
        })),
        pools: { listed: true, byProject: { alpha: { state: 'untagged' } }, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      const poolChip = await screen.findByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      });
      fireEvent.click(poolChip);
      fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      await act(async () => {
        resolveRefresh({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
            placement: { kind: 'unmeasurable' },
          }],
        });
      });
    });

    it('keeps the successful-write bridge while its route refresh remains unresolved', async () => {
      let resolveWriteRefresh!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
            placement: { kind: 'unmeasurable' },
          }],
        })
        .mockImplementationOnce(() => new Promise((resolve) => { resolveWriteRefresh = resolve; }));
      vi.spyOn(api, 'setProjectPool').mockResolvedValue({
        ok: true,
        pool: { state: 'tagged', name: 'pool-a' },
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : 'pool-b',
        })),
        pools: { listed: true, byProject: { alpha: { state: 'untagged' } }, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });

      const poolChip = await screen.findByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      });
      fireEvent.click(poolChip);
      fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      fireEvent.click(screen.getByTestId('sheet-overlay'));
      fireEvent.click(screen.getByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      }));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      await act(async () => {
        resolveWriteRefresh({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
            placement: { kind: 'unmeasurable' },
          }],
        });
      });
    });

    it('lets a successful write win until its own remeasurement settles, then lets a later route measurement win', async () => {
      let resolveEarlier!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      let resolveWriteRefresh!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockImplementationOnce(() => new Promise((resolve) => { resolveEarlier = resolve; }))
        .mockResolvedValueOnce({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
            placement: { kind: 'unmeasurable' },
          }],
        })
        .mockImplementationOnce(() => new Promise((resolve) => { resolveWriteRefresh = resolve; }))
        .mockResolvedValueOnce({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
            placement: { kind: 'unmeasurable' },
          }],
        });
      vi.spyOn(api, 'setProjectPool').mockResolvedValue({
        ok: true,
        pool: { state: 'tagged', name: 'pool-a' },
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : 'pool-b',
        })),
        pools: { listed: true, byProject: { alpha: { state: 'untagged' } }, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(1));

      // A changed frame starts the current route read while the initial one is
      // still in flight. Its ready row opens the write path; that older request
      // must not settle and clear the later write bridge.
      seed(store, {
        pools: { listed: true, byProject: { alpha: { state: 'tagged', name: 'pool-a' } }, enforcement: 'enforced' },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      const initialPool = await screen.findByRole('button', {
        name: 'Set pool — no project pool — any account may serve this project',
      });
      fireEvent.click(initialPool);
      fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(3));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      await act(async () => {
        resolveEarlier({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
            placement: { kind: 'unmeasurable' },
          }],
        });
      });
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-a.');

      await act(async () => {
        resolveWriteRefresh({
          roots: [],
          projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
            placement: { kind: 'unmeasurable' },
          }],
        });
      });
      fireEvent.click(screen.getByTestId('sheet-overlay'));
      seed(store, {
        pools: { listed: true, byProject: { alpha: { state: 'tagged', name: 'pool-b' } }, enforcement: 'enforced' },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(4));
      fireEvent.click(await screen.findByLabelText('project pool pool-b'));
      expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
        .toHaveTextContent('alpha is in pool pool-b.');
    });

    it('clears a successful-write bridge when its refresh settles after an equal reconnect frame is skipped', async () => {
      vi.useFakeTimers();
      try {
        let resolveInitial!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        let resolveWriteRefresh!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
        const projects = vi.spyOn(api, 'projects')
          .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve; }))
          .mockImplementationOnce(() => new Promise(() => {}))
          .mockImplementationOnce(() => new Promise((resolve) => { resolveWriteRefresh = resolve; }));
        vi.spyOn(api, 'setProjectPool').mockResolvedValue({
          ok: true,
          pool: { state: 'tagged', name: 'pool-a' },
        });
        const roster = TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : 'pool-b',
        }));
        const store = makeLiveStore(roster);
        renderFleet(<FleetScreen store={store} />);
        seed(store, {
          conn: 'open',
          roster,
          sessions: [session({ id: 'a', project: 'alpha' })],
        });
        const pools = {
          listed: true as const,
          byProject: { alpha: { state: 'untagged' as const } },
          enforcement: 'enforced' as const,
        };

        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });
        await act(async () => {
          resolveInitial({ roots: [], projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' },
            placement: { kind: 'unmeasurable' },
          }] });
        });
        expect(projects).toHaveBeenCalledTimes(1);

        act(() => {
          latestFleetSocket().drop();
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(projects).toHaveBeenCalledTimes(2);

        fireEvent.click(screen.getByRole('button', {
          name: 'Set pool — no project pool — any account may serve this project',
        }));
        fireEvent.click(screen.getByRole('button', { name: 'pool pool-a' }));
        await act(async () => { await Promise.resolve(); });
        expect(projects).toHaveBeenCalledTimes(3);
        expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
          .toHaveTextContent('alpha is in pool pool-a.');

        // The visibility request remains unresolved while the write refresh is
        // active. Its equal reconnect frame is coalesced, not turned into a
        // fourth request that could hide which request owns bridge settlement.
        act(() => { vi.advanceTimersByTime(650); });
        expect(FleetSocket.instances).toHaveLength(2);
        act(() => {
          latestFleetSocket().open();
          latestFleetSocket().message({ type: 'pools', pools });
        });
        expect(projects).toHaveBeenCalledTimes(3);

        await act(async () => {
          resolveWriteRefresh({ roots: [], projects: [{
            name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-b' },
            placement: { kind: 'unmeasurable' },
          }] });
        });
        fireEvent.click(screen.getByTestId('sheet-overlay'));
        fireEvent.click(screen.getByLabelText('project pool pool-b'));
        expect(screen.getByRole('dialog', { name: 'Which pool runs this project?' }))
          .toHaveTextContent('alpha is in pool pool-b.');
        store.getState().disconnect();
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    });
    it('makes no account claim while a cold project read is pending or after it fails', async () => {
      let reject!: (error: Error) => void;
      vi.spyOn(api, 'projects').mockImplementation(
        () => new Promise((_resolve, fail) => { reject = fail; }),
      );
      vi.spyOn(api, 'accounts').mockResolvedValue({
        accounts: [], projected: { wrapper: 'claude', score: 18 }, roster: TEST_ROSTER,
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });
      expect(screen.getByRole('button', { name: 'New workspace on alpha' })).toBeInTheDocument();
      await act(async () => { reject(new Error('offline')); });
      expect(screen.getByRole('button', {
        name: 'New workspace on alpha — placement check failed; reopen ccrc to retry',
      })).toBeInTheDocument();
    });

    it('retains the ready pool chip and off-pool cue throughout an unresolved or failed remeasurement', async () => {
      let rejectRefresh!: (error: Error) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [{
          name: 'alpha', workdir: '/alpha', pool: { state: 'tagged', name: 'pool-a' },
          placement: { kind: 'projected', wrapper: 'claude9', score: 9 },
        }] })
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRefresh = reject; }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        roster: TEST_ROSTER.map((account) => ({
          ...account,
          pool: account.id === 'claude' ? 'pool-a' : 'pool-b',
        })),
        pools: { listed: true, byProject: { alpha: { state: 'tagged', name: 'pool-a' } }, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha', wrapper: 'claude9' })],
      });

      expect(await screen.findByLabelText('project pool pool-a')).toBeInTheDocument();
      expect(screen.getByText('off-pool')).toBeInTheDocument();
      seed(store, { pools: { listed: true, byProject: { alpha: { state: 'tagged', name: 'pool-b' } }, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(screen.getByLabelText('project pool pool-a')).toBeInTheDocument();
      expect(screen.getByText('off-pool')).toBeInTheDocument();

      await act(async () => { rejectRefresh(new Error('offline')); });
      expect(screen.getByLabelText('project pool pool-a')).toBeInTheDocument();
      expect(screen.getByText('off-pool')).toBeInTheDocument();
    });

    it('retains a prior account claim while a remeasurement is pending and after it fails', async () => {
      let rejectRefresh!: (error: Error) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockResolvedValueOnce({ roots: [], projects: [
          { name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude9', score: 9 } },
        ] })
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRefresh = reject; }));
      vi.spyOn(api, 'accounts').mockResolvedValue({
        accounts: [], projected: { wrapper: 'claude', score: 18 }, roster: TEST_ROSTER,
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [session({ id: 'a', project: 'alpha' })],
      });
      expect(await screen.findByRole('button', {
        name: 'New workspace on alpha — team·alt, 91% free',
      })).toBeInTheDocument();

      seed(store, { pools: { listed: true, byProject: { alpha: { state: 'tagged', name: 'pool-a' } }, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('button', {
        name: 'New workspace on alpha — team·alt, 91% free',
      })).toBeInTheDocument();

      await act(async () => { rejectRefresh(new Error('offline')); });
      expect(screen.getByRole('button', {
        name: 'New workspace on alpha — team·alt, 91% free',
      })).toBeInTheDocument();
    });

    it('distinguishes a missing row from an old-server row that omitted placement', async () => {
      vi.spyOn(api, 'projects').mockResolvedValue({
        roots: [], projects: [{ name: 'legacy', workdir: '/legacy' }],
      });
      vi.spyOn(api, 'accounts').mockResolvedValue({
        accounts: [], projected: { wrapper: 'claude', score: 18 }, roster: TEST_ROSTER,
      });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
        sessions: [
          session({ id: 'a', project: 'legacy' }),
          session({ id: 'b', project: 'missing' }),
        ],
      });

      expect(await screen.findByRole('button', {
        name: 'New workspace on legacy — team·max, 82% free',
      })).toBeInTheDocument();
      expect(screen.getByRole('button', {
        name: 'New workspace on missing — project absent from the latest placement check; reload ccrc',
      })).toBeInTheDocument();
    });

    it('keeps the newest placement when overlapping refreshes resolve out of order', async () => {
      let resolveFirst!: (value: { roots: string[]; projects: ProjectRow[] }) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
        .mockResolvedValueOnce({ roots: [], projects: [
          { name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude9', score: 9 } },
        ] });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        sessions: [session({ id: 'a', project: 'alpha' })],
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(1));
      seed(store, { pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(await screen.findByRole('button', { name: 'New workspace on alpha — team·alt, 91% free' }))
        .toBeInTheDocument();
      await act(async () => { resolveFirst({ roots: [], projects: [
        { name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude', score: 18 } },
      ] }); });
      expect(screen.getByRole('button', { name: 'New workspace on alpha — team·alt, 91% free' }))
        .toBeInTheDocument();
    });

    it('keeps the newest placement when an older refresh rejects late', async () => {
      let rejectFirst!: (error: Error) => void;
      const projects = vi.spyOn(api, 'projects')
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFirst = reject; }))
        .mockResolvedValueOnce({ roots: [], projects: [
          { name: 'alpha', workdir: '/alpha', pool: { state: 'untagged' }, placement: { kind: 'projected', wrapper: 'claude9', score: 9 } },
        ] });
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', roster: TEST_ROSTER,
        sessions: [session({ id: 'a', project: 'alpha' })],
        pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(1));
      seed(store, { pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
      await waitFor(() => expect(projects).toHaveBeenCalledTimes(2));
      expect(await screen.findByRole('button', { name: 'New workspace on alpha — team·alt, 91% free' }))
        .toBeInTheDocument();
      await act(async () => { rejectFirst(new Error('stale failure')); });
      expect(screen.getByRole('button', { name: 'New workspace on alpha — team·alt, 91% free' }))
        .toBeInTheDocument();
    });
  });

  it('renders a card for a known project with no session on it, once /api/projects lands (R5)', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [
      { name: 'ProjectC', workdir: '/home/u/projects/ProjectC' },
      { name: 'ghost', workdir: '/home/u/projects/ghost' },
    ] });
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [session()], pools: { listed: true, byProject: {}, enforcement: 'enforced' } });
    // Desktop polish wave 206: the known project with no session is a card in the section of projects with no sessions,
    // after every other card and closed by default; open, its card is drawn there.
    const names = (): (string | null)[] => [...document.querySelectorAll('.proj-card-name')].map((n) => n.textContent);
    const toggle = await screen.findByRole('button', { name: '1 project with no sessions' });
    expect(names()).toEqual(['ProjectC']);
    fireEvent.click(toggle);
    expect(names()).toEqual(['ProjectC', 'ghost']);
  });

  it('creates a workspace on the tapped project', async () => {
    const calls: string[] = [];
    vi.spyOn(api, 'workspaceAdd').mockImplementation(async (p: string) => {
      calls.push(p);
      return { named: false };
    });
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha' }),
        session({ id: 'b', project: 'alpha', workspace: 'quiet-mesa' }),
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
    // Tapping + asks; it creates nothing until the sheet's own confirm (named workspaces S7).
    expect(calls).toEqual([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(calls).toEqual(['alpha']));
  });

  it('surfaces a failure in the sheet, which stays open, rather than a silent no-op', async () => {
    vi.spyOn(api, 'workspaceAdd').mockRejectedValue(new ApiError(502, { ok: false, stderr: 'no origin/HEAD' }));
    const store = makeStore();
    renderFleet(
      <>
        <FleetScreen store={store} />
        <ToastHost />
      </>,
    );
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha' }),
        session({ id: 'b', project: 'alpha', workspace: 'quiet-mesa' }),
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/no origin\/HEAD/));
    expect(screen.getByRole('button', { name: 'Add workspace' })).toBeInTheDocument();
  });

  it('offers a + on a project holding a single session', () => {
    // Every one of the nine live projects holds exactly one session, so a +
    // that only exists on grouped headers exists nowhere at all.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [session({ id: 'a', project: 'solo' })] });

    expect(screen.getByRole('button', { name: /New workspace on solo/i })).toBeInTheDocument();
  });

  it('disables a + while its own ws-add is in flight, per project', async () => {
    // ccd now REFUSES a second concurrent ws-add per project
    // (`busy: another ws-add for <project> is in flight`), so this in-flight state
    // is a courtesy that saves a round trip — see FleetScreen's own note. It is no
    // longer the only thing standing between a double-tap and two worktrees.
    let release!: () => void;
    const add = vi.spyOn(api, 'workspaceAdd').mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ named: false }); }),
    );
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha' }), session({ id: 'b', project: 'beta' })],
    });

    const alpha = screen.getByRole('button', { name: /New workspace on alpha/i });
    const beta = screen.getByRole('button', { name: /New workspace on beta/i });
    fireEvent.click(alpha);
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(alpha).toBeDisabled());
    // The sheet's own confirm stands down too: a second tap there cannot send a second request.
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();

    // A second tap on the same project is refused…
    fireEvent.click(alpha);
    expect(add).toHaveBeenCalledTimes(1);
    // …while another project's + is untouched: the guard is per project.
    expect(beta).not.toBeDisabled();

    await act(async () => { release(); });
    await waitFor(() => expect(alpha).not.toBeDisabled());
  });

  it('re-enables the + after a FAILED ws-add, so a refusal is not a dead button', async () => {
    let reject!: (e: Error) => void;
    vi.spyOn(api, 'workspaceAdd').mockImplementation(
      () => new Promise((_resolve, r) => { reject = r; }),
    );
    const store = makeStore();
    renderFleet(
      <>
        <FleetScreen store={store} />
        <ToastHost />
      </>,
    );
    seed(store, { conn: 'open', sessions: [session({ id: 'a', project: 'alpha' })] });

    const plus = screen.getByRole('button', { name: /New workspace on alpha/i });
    fireEvent.click(plus);
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(plus).toBeDisabled());
    await act(async () => { reject(new Error('no origin/HEAD')); });
    await waitFor(() => expect(plus).not.toBeDisabled());
    // The confirm is armed again, with the sentence for a request that never answered.
    expect(await screen.findByRole('button', { name: 'Add workspace' })).toBeEnabled();
  });

  it("surfaces ccd's stderr from a real 502, not a generic request-failed message", async () => {
    // Goes through the REAL fetch → ApiError path (unlike the mocked-api test
    // above), which is the only way to observe the body.stderr vs body.error
    // translation that apiErrorText performs and a raw err.message does not.
    stubFetch502('no origin/HEAD — run: git -C /repo remote set-head origin -a');
    const store = makeStore();
    renderFleet(
      <>
        <FleetScreen store={store} />
        <ToastHost />
      </>,
    );
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha' }),
        session({ id: 'b', project: 'alpha', workspace: 'quiet-mesa' }),
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() =>
      expect(screen.getByText(/origin\/HEAD — run: git -C \/repo remote set-head/))
        .toBeInTheDocument());
    expect(screen.queryByText(/request failed/)).toBeNull();
  });

  it('keeps a project folded across a remount', async () => {
    // The whole reason fold state left useState: navigating into a session and
    // back re-expanded everything.
    const store = makeStore();
    const first = renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [session({ id: 'a', project: 'alpha' })] });

    await userEvent.click(screen.getByRole('button', { expanded: true }));
    first.unmount();

    renderFleet(<FleetScreen store={store} />);
    // The project's fold, by its name: the class chooser's trigger is a closed popover's button too (aria-expanded false,
    // desktop polish wave 227).
    expect(screen.getByRole('button', { name: /alpha/, expanded: false })).toBeInTheDocument();
  });

  // Whole-branch review, findings 2/3/5: the actions sheet used to be fed a
  // FleetSession captured at tap time (FleetScreen held `actionsFor` as the
  // session itself) and unmounted the instant it closed (nulling the session
  // in the same commit that flipped `open`). That both popped the sheet out
  // of existence instead of letting vaul animate its exit, AND froze whatever
  // the line looked like at tap time even if the fleet moved on.
  describe('actions sheet lifecycle', () => {
    it('keeps the limit note current with a live fleet update (Finding 5)', async () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [session({
          id: 'a', project: 'alpha', workspace: 'quiet-mesa',
          limits: { five: 10, seven: 10 },
        })],
      });

      fireEvent.click(screen.getByRole('button', { name: /actions for quiet-mesa/i }));
      expect(screen.queryByText(/limit near/i)).not.toBeInTheDocument();

      // The SAME id, a fresh limits snapshot — the sheet is still open.
      seed(store, {
        sessions: [session({
          id: 'a', project: 'alpha', workspace: 'quiet-mesa',
          limits: { five: 90, seven: 10 },
        })],
      });

      expect(await screen.findByText(/5h limit near/i)).toBeInTheDocument();
    });

    it(
      'closes over its last snapshot when its session vanishes, and never leaks ' +
      'swapOpen to the next session tapped (Findings 2, 3, 5)',
      async () => {
        const store = makeStore();
        renderFleet(<FleetScreen store={store} />);
        seed(store, {
          conn: 'open',
          sessions: [
            session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa' }),
            session({ id: 'b', project: 'beta', workspace: 'brave-elm' }),
          ],
        });

        fireEvent.click(screen.getByRole('button', { name: /actions for quiet-mesa/i }));
        fireEvent.click(screen.getByRole('button', { name: /swap account/i }));
        expect(screen.getByText(/pick where it should live/i)).toBeInTheDocument();

        // Session a is gone from the fleet entirely — nothing left to act on.
        seed(store, { sessions: [session({ id: 'b', project: 'beta', workspace: 'brave-elm' })] });

        // The sheet (and its stacked SwapSheet) close rather than freezing open
        // on stale data forever.
        await waitFor(() =>
          expect(screen.queryByText(/pick where it should live/i)).not.toBeInTheDocument());

        // A stale swapOpen would show SwapSheet already stacked on the very
        // next session tapped, rather than the plain actions list.
        fireEvent.click(screen.getByRole('button', { name: /actions for brave-elm/i }));
        expect(screen.getByRole('button', { name: /restart session/i })).toBeInTheDocument();
        expect(screen.queryByText(/pick where it should live/i)).not.toBeInTheDocument();
      },
    );
  });

  describe('the guarded reap flow (Task 17)', () => {
    const wsAudit = {
      id: 'a', branch: 'ws/quiet-mesa', base: 'origin/main', workdir: '/w/alpha/quiet-mesa',
      project: 'alpha', repo: 'o/r', exists: true, headMatchesRegistry: true, reaping: null,
      dirty: [], ignored: [], ignoredCount: 0, ignoredBytes: 0, sensitive: [], sensitiveFiltered: 0,
      clips: [], stashes: 0, worktreeBytes: 900_000_000, commitsAheadOfBase: 1,
      pr: { number: 9, url: 'u', mergeCommit: 'x', headRefOid: 'y' },
      merge: { proof: 'ancestor', fetchedAt: Math.floor(Date.now() / 1000) },
      transcript: '/t.jsonl', children: [], verdict: 'reapable', detail: '', token: 'z'.repeat(64), sentence: '',
    };

    it("the fleet line's Clean up workspace… opens the REAL ReapSheet for THAT session", async () => {
      // SessionActionsSheet's own suite (session-actions-sheet.test.tsx) only
      // proves the button calls `onReap(id)` against a spy — it never mounts
      // FleetScreen, so `onReap={setReapId}` and the `<ReapSheet .../>` mount
      // fed by `sessions.find((sn) => sn.id === reapId)` could both be gutted
      // with that suite staying green. This drives the real tap-through and
      // checks the real sheet fetched THIS session's audit.
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (String(url).includes('/workspace/audit')) {
          return new Response(JSON.stringify(wsAudit), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (String(url).includes('/api/accounts')) return accountsRoute();
        if (String(url).includes('/api/projects')) {
          return new Response(JSON.stringify({ roots: [], projects: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [session({
          id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 1785300000,
          // The archived BUCKET, which is what puts it behind the sub-fold —
          // groupFleet splits on `bucket`, not on `archivedAt` (a merged
          // workspace has both and belongs on the live list under Cleanup).
          bucket: 'archived',
        })],
      });

      // Archived (Task 18): folded out of the live list by default, so its
      // row — and the ··· that opens this sheet — only reaches the DOM once
      // the Archived (1) sub-fold is expanded. Its project has no live member, so it is rolled up first (D-6088).
      expandProject('alpha');
      fireEvent.click(screen.getByRole('button', { name: /archived \(1\)/i }));
      fireEvent.click(screen.getByRole('button', { name: /actions for quiet-mesa/i }));
      fireEvent.click(screen.getByText(/clean up workspace/i));

      expect(await screen.findByText('/w/alpha/quiet-mesa')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: /Remove quiet-mesa/ })).toBeInTheDocument();
    });

    it('completing a reap closes the sheet — `onReaped={() => setReapId(null)}` is not dead wiring', async () => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (String(url).includes('/workspace/audit')) {
          return new Response(JSON.stringify(wsAudit), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (String(url).includes('/workspace/reap')) {
          return new Response(JSON.stringify({ reaped: 'a', branch: 'ws/quiet-mesa', attic: 1, sentence: '' }),
            { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (String(url).includes('/api/accounts')) return accountsRoute();
        if (String(url).includes('/api/projects')) {
          return new Response(JSON.stringify({ roots: [], projects: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [session({
          id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 1785300000,
          // The archived BUCKET, which is what puts it behind the sub-fold —
          // groupFleet splits on `bucket`, not on `archivedAt` (a merged
          // workspace has both and belongs on the live list under Cleanup).
          bucket: 'archived',
        })],
      });

      // Archived (Task 18): see the sibling test above for why this fold has
      // to open first.
      expandProject('alpha');
      fireEvent.click(screen.getByRole('button', { name: /archived \(1\)/i }));
      fireEvent.click(screen.getByRole('button', { name: /actions for quiet-mesa/i }));
      fireEvent.click(screen.getByText(/clean up workspace/i));
      fireEvent.click(await screen.findByRole('button', { name: /Remove quiet-mesa/ }));

      await waitFor(() => expect(screen.queryByText('/w/alpha/quiet-mesa')).not.toBeInTheDocument());
    });

    it('offers no Clean up workspace… button before the workspace is archived', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: null })],
      });
      fireEvent.click(screen.getByRole('button', { name: /actions for quiet-mesa/i }));
      expect(screen.queryByText(/clean up workspace/i)).not.toBeInTheDocument();
    });

    // Pre-merge fix round, finding 17-F1: FleetScreen keeps ONE ReapSheet
    // mounted and swaps which session it targets (`sessions.find((sn) =>
    // sn.id === reapId)`) — `load()`'s missing `setAudit(null)` meant that
    // instant re-render still showed the PREVIOUS target's audit (path,
    // bytes, token) alongside the NEW target's slug. Demonstrated exactly as
    // measured: "Remove bravo · 1.2 GB" — bravo's slug, alpha's stale bytes
    // — rendered together with alpha's still-visible "/w/ALPHA" row. The
    // real hazard: a tap there would call
    // `api.workspaceReap('bravo-id', <alpha's token>)` — one session's stale
    // token posted to another session's endpoint. `_ws_fingerprint` hashes
    // `id=`, so ccd would refuse `state-changed`, fail-closed — but display
    // integrity is this sheet's entire job.
    it('clears the stale audit — and its token — the instant the reap target switches to a different session', async () => {
      const alphaAudit = { ...wsAudit, id: 'alpha-id', workdir: '/w/ALPHA', worktreeBytes: 1_200_000_000, token: 'a'.repeat(64) };
      let resolveBravoAudit!: (r: Response) => void;
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (String(url).includes('/sessions/alpha-id/workspace/audit')) {
          return new Response(JSON.stringify(alphaAudit), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (String(url).includes('/sessions/bravo-id/workspace/audit')) {
          // Bravo's fresh audit is deliberately held pending — the fix must
          // clear alpha's stale audit the instant the target changes, not
          // leave it rendered under bravo's identity until this resolves.
          return new Promise<Response>((resolve) => { resolveBravoAudit = resolve; });
        }
        if (String(url).includes('/api/accounts')) return accountsRoute();
        if (String(url).includes('/api/projects')) {
          return new Response(JSON.stringify({ roots: [], projects: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      }));
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [
          session({ id: 'alpha-id', project: 'omega', workspace: 'alpha', archivedAt: 1785300000, bucket: 'archived' }),
          session({ id: 'bravo-id', project: 'omega', workspace: 'bravo', archivedAt: 1785300000, bucket: 'archived' }),
        ],
      });

      expandProject('omega');
      fireEvent.click(screen.getByRole('button', { name: /archived \(2\)/i }));
      fireEvent.click(screen.getByRole('button', { name: /actions for alpha/i }));
      fireEvent.click(screen.getByText(/clean up workspace/i));
      expect(await screen.findByText('/w/ALPHA')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Remove alpha · 1.2 GB' })).toBeInTheDocument();

      // Back out to the fleet list (both the actions sheet and the reap
      // sheet are stacked open at this point) and switch to bravo's own
      // reap flow — the ReapSheet component instance persists underneath,
      // so its `audit` state carries over unless `load()` clears it.
      let overlays = screen.queryAllByTestId('sheet-overlay');
      while (overlays.length > 0) {
        // `noUncheckedIndexedAccess`: the loop guard already proves an
        // element exists at this index.
        fireEvent.click(overlays[overlays.length - 1]!);
        overlays = screen.queryAllByTestId('sheet-overlay');
      }
      fireEvent.click(screen.getByRole('button', { name: /actions for bravo/i }));
      fireEvent.click(screen.getByText(/clean up workspace/i));

      expect(screen.queryByText('/w/ALPHA')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Remove bravo/ })).not.toBeInTheDocument();
      expect(screen.getByText('Checking…')).toBeInTheDocument();

      resolveBravoAudit(new Response(JSON.stringify({
        ...wsAudit, id: 'bravo-id', workdir: '/w/BRAVO', worktreeBytes: 500_000_000, token: 'b'.repeat(64),
      }), { status: 200, headers: { 'content-type': 'application/json' } }));
      expect(await screen.findByText('/w/BRAVO')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Remove bravo · 500 MB' })).toBeInTheDocument();
    });
  });
});

// — bucket sections (Task 6) —
//
// "Above the project cards" — a chip per non-empty bucket, counts read from
// the SAME `sessions` array the project cards below iterate, so the head can
// never disagree with its own rows.
describe('bucket sections', () => {
  it('renders one section per non-empty bucket, in BUCKET_ORDER (Working above Idle, OA-C14 (a), D-7188), and none for an empty one', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention' }),
        session({ id: 'b', project: 'beta', bucket: 'working' }),
        session({ id: 'c', project: 'gamma', bucket: 'idle' }),
      ],
    });

    const heads = screen.getAllByText(/^(Needs you|Working|Done|Idle|Cleanup|Archived|Exited)$/);
    expect(heads.map((h) => h.textContent)).toEqual(['Needs you', 'Working', 'Idle']);
    // No section rendered for a bucket with zero members.
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(screen.queryByText('Cleanup')).not.toBeInTheDocument();
    expect(screen.queryByText('Exited')).not.toBeInTheDocument();
  });

  it('counts from the same array the rows render, not a second tally', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'working' }),
        session({ id: 'b', project: 'beta', bucket: 'working' }),
        session({ id: 'c', project: 'gamma', bucket: 'working' }),
      ],
    });

    const head = screen.getByText('Working').closest('.bucket-head') as HTMLElement;
    expect(within(head).getByText('3')).toBeInTheDocument();
  });

  it('shows no unseen badge or Mark-all-seen control when nothing is unseen', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'idle' })],
    });

    const head = screen.getByText('Idle').closest('.bucket-head') as HTMLElement;
    expect(within(head).queryByRole('button', { name: /^mark all seen, .+$/i })).not.toBeInTheDocument();
  });

  it('badges an unseen session in a badged bucket, with a Mark all seen control', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: Date.now() })],
    });

    const head = screen.getByText('Needs you').closest('.bucket-head') as HTMLElement;
    expect(within(head).getByLabelText('1 new')).toBeInTheDocument();
    expect(within(head).getByRole('button', { name: /^mark all seen, .+$/i })).toBeInTheDocument();
  });

  // `working`/`idle` are never badged, even with a fresh bucketSince — only
  // attention/done/cleanup ask for a human (pwa/src/lib/seen.ts's `BADGED`).
  it('never badges a working or idle session, however fresh', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'working', bucketSince: Date.now() })],
    });

    const head = screen.getByText('Working').closest('.bucket-head') as HTMLElement;
    expect(within(head).queryByRole('button', { name: /^mark all seen, .+$/i })).not.toBeInTheDocument();
  });

  // T3a (D-6331): one bucket vocabulary, and the Exited chip is quiet. A session that has exited asks nothing of the
  // operator, so its chip carries no unseen badge (`seen.ts`'s BADGED holds only attention, done and cleanup) and
  // draws in the quiet style, which the chip's `data-quiet` marker selects; Needs you keeps its weight.
  it('Exited carries no unseen badge, and the chips read Needs you', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    const now = Date.now();
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: now }),
        session({ id: 'd', project: 'beta', status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead', bucketSince: now }),
      ],
    });

    const needs = screen.getByText('Needs you').closest('.bucket-head') as HTMLElement;
    expect(within(needs).getByLabelText('1 new')).toHaveTextContent('1 new');
    expect(needs).not.toHaveAttribute('data-quiet');

    const exited = screen.getByText('Exited').closest('.bucket-head') as HTMLElement;
    expect(exited).toHaveAttribute('data-quiet');
    expect(exited.querySelector('.bucket-head-unseen')).toBeNull();
    expect(within(exited).queryByLabelText(/^\d+ new$/)).not.toBeInTheDocument();
    expect(within(exited).queryByRole('button', { name: /mark all/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Attention')).not.toBeInTheDocument();
    expect(screen.queryByText('Dead')).not.toBeInTheDocument();
  });

  // T3a (D-6331): the counts once per screen. A skin whose `FleetList` part draws its own groups carries the counts
  // itself (Instrument's group heads), so the screen draws no chips above it; a set with no such part (Refined, or no
  // frame at all) keeps the chips as today. A part fact, never a skin name: this stub is a set, not a skin.
  it("with a skin's FleetList part, the screen draws no bucket chips; without one it does", () => {
    const StubList = (): ReactNode => <div data-testid="stub-list" />;
    const sessions = [session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: Date.now() })];

    const store = makeStore();
    const withPart = renderFleet(
      <SkinSetProvider set={{ ...REFINED_SET, FleetList: StubList }}>
        <FleetScreen store={store} />
      </SkinSetProvider>,
      store,
    );
    seed(store, { conn: 'open', sessions });
    expect(screen.getByTestId('stub-list')).toBeInTheDocument();
    expect(withPart.container.querySelector('.bucket-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: /^mark all seen, .+$/i })).not.toBeInTheDocument();
    withPart.unmount();

    const bare = makeStore();
    const without = renderFleet(
      <SkinSetProvider set={REFINED_SET}>
        <FleetScreen store={bare} />
      </SkinSetProvider>,
      bare,
    );
    seed(bare, { conn: 'open', sessions });
    expect(without.container.querySelector('.bucket-bar')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Mark all seen, Needs you' })).toBeInTheDocument();
  });

  it('clicking Mark all seen acks every session in THAT bucket, and only that bucket', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: Date.now() }),
        session({ id: 'b', project: 'beta', bucket: 'done', bucketSince: Date.now() }),
      ],
    });

    const attnHead = screen.getByText('Needs you').closest('.bucket-head') as HTMLElement;
    fireEvent.click(within(attnHead).getByRole('button', { name: /^mark all seen, .+$/i }));

    // The acked bucket's badge is gone…
    expect(within(attnHead).queryByLabelText(/^\d+ new$/)).not.toBeInTheDocument();
    // …the untouched bucket's is not.
    const doneHead = screen.getByText('Done').closest('.bucket-head') as HTMLElement;
    expect(within(doneHead).getByLabelText('1 new')).toBeInTheDocument();
  });

  it('the ack survives a remount — it is written through to localStorage, not held only in state', () => {
    const bucketSince = Date.now() - 60_000; // fixed instant, strictly before the click below
    const store = makeStore();
    const first = renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince })],
    });
    fireEvent.click(screen.getByRole('button', { name: /^mark all seen, .+$/i }));
    first.unmount();

    // Same session, same bucketSince — a stale in-memory `acks` (never
    // reloaded from localStorage on this fresh mount) would still show the
    // control, since nothing else in this render path re-acks it.
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince })],
    });
    expect(screen.queryByRole('button', { name: /^mark all seen, .+$/i })).not.toBeInTheDocument();
  });

  it('prunes an acked session that has since left the fleet — the map does not grow unbounded', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'gone', project: 'alpha', bucket: 'attention', bucketSince: Date.now() })],
    });
    fireEvent.click(screen.getByRole('button', { name: /^mark all seen, .+$/i }));
    expect(loadAcks()).toHaveProperty('gone');

    // A fresh snapshot that no longer includes 'gone' — the effect prunes it.
    seed(store, { sessions: [session({ id: 'still-here', project: 'beta', bucket: 'idle' })] });
    expect(loadAcks()).not.toHaveProperty('gone');
  });
});

// — archived footer row (Task 19) —
//
// DEVIATION from the brief's Test: list, which names only
// server/test/fleet.test.ts and the new pwa/test/archive-screen.test.tsx:
// the footer row and its /archive wiring live in FleetScreen.tsx (in the
// brief's own Modify list) and had zero behavioural coverage otherwise — a
// mutant deleting the `> 0` guard, swapping `navigate('/archive')` for a
// no-op, or breaking the count/byte interpolation would have shipped green.
// See task-19-report.md.
describe('archived footer row', () => {
  afterEach(() => navigate('/'));

  it('reads Archived on disk · count · total bytes across every project, and routes to /archive on tap', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: 1_200_000_000 }),
        session({ id: 'b', project: 'beta', workspace: 'still-cove', archivedAt: 200, archivedBytes: 1_100_000_000 }),
      ],
    });
    const row = screen.getByRole('button', { name: /archived on disk · 2 · 2\.3 gb/i });
    fireEvent.click(row);
    expect(location.pathname).toBe('/archive');
  });

  it('totals only what it actually knows — an unmeasured archive contributes nothing, never a fabricated 0 GB', () => {
    // The measurement rule (deviation 10, this task's ledger item): a manifest
    // that never wrote (or half-wrote) worktreeBytes must not silently sink
    // the fleet total, and the row itself must not claim "0 B" for archived-
    // but-unmeasured — both would argue against a cleanup that would free
    // real space.
    //
    // Fix round 3, verifier P3: "1.2 GB" alone was still a forgery — it is
    // the measured PART presented as the total, and nothing on screen said a
    // second workspace went uncounted. The name is asserted whole (anchored
    // both ends) because the old, unqualified text is a prefix of the new one
    // and a loose regex would match either.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: 1_200_000_000 }),
        session({ id: 'b', project: 'beta', workspace: 'still-cove', archivedAt: 200, archivedBytes: null }),
      ],
    });
    expect(screen.getByRole('button', { name: /^archived on disk · 2 · 1\.2 gb \+ 1 unmeasured$/i })).toBeInTheDocument();
  });

  it('states no size at all when every archived workspace went unmeasured — never a confident "0 B"', () => {
    // The pure forgery case: three archives, no manifest read on any of them,
    // rendered as a stated total of zero for work that may be gigabytes.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: null }),
        session({ id: 'b', project: 'beta', workspace: 'still-cove', archivedAt: 200, archivedBytes: null }),
        session({ id: 'c', project: 'beta', workspace: 'far-shore', archivedAt: 300, archivedBytes: null }),
      ],
    });
    expect(screen.getByRole('button', { name: /^archived on disk · 3 · size unknown$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /0 B/ })).not.toBeInTheDocument();
  });

  it('does not render when nothing in the fleet is archived', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: null })],
    });
    expect(screen.queryByRole('button', { name: /^archived on disk ·/i })).not.toBeInTheDocument();
  });

  it('renders for exactly one archived workspace too — the guard is count > 0, not > 1', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: 1_200_000_000 })],
    });
    expect(screen.getByRole('button', { name: /archived on disk · 1 · 1\.2 gb/i })).toBeInTheDocument();
  });

  // H4 fix round 1 (review 2966 F5, the coordinator's ruling): the foot's one Archived row is also the door to the Archive's
  // section "Work no session owns", so it draws when that section has something to show, even with nothing archived. The same
  // row, the same door (`/archive`), and words that say what is there; it adds no row and no control.
  describe('the same row is the door to work no session owns', () => {
    const owned = { unowned: [unowned({ adminRecord: 'agent-u1' }), unowned({ adminRecord: 'agent-u2' })] };
    const archivedTwo = [
      session({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: 1_200_000_000 }),
      session({ id: 'b', project: 'beta', workspace: 'still-cove', archivedAt: 200, archivedBytes: 1_100_000_000 }),
    ];

    it('archived only: the words are what they were', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, { conn: 'open', sessions: archivedTwo, delegation: frame({}) });
      expect(screen.getByRole('button', { name: /^archived on disk · 2 · 2\.3 gb$/i })).toBeInTheDocument();
    });

    it('unowned work only: draws with nothing archived, says what is there, and routes to /archive', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, { conn: 'open', sessions: [session({ id: 'a', project: 'alpha', workspace: null })], delegation: frame(owned) });
      const row = screen.getByRole('button', { name: /^work no session owns · 2$/i });
      expect(screen.queryByRole('button', { name: /archived on disk/i })).not.toBeInTheDocument();
      fireEvent.click(row);
      expect(location.pathname).toBe('/archive');
    });

    it('counts a worktree of two unlisted sessions too, and says one as one', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open', sessions: [session({ id: 'a', project: 'alpha', workspace: null })],
        delegation: frame({ leases: [lease({ parentId: 'gone-a', via: 'gone-b', group: 'offline-coordinator' })] }),
      });
      expect(screen.getByRole('button', { name: /^work no session owns · 1$/i })).toBeInTheDocument();
    });

    // HF2 (review 2988 F8): "one row", not one line: the row draws its halves as two boxes joined by a `·` after a no-break
    // space, so a narrow row breaks between them (measured in a real Chrome, `archive-unowned.browser.test.ts`).
    it('both: one row says both, its halves joined by " · "', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, { conn: 'open', sessions: archivedTwo, delegation: frame(owned) });
      expect(screen.getAllByRole('button', { name: /^archived on disk/i })).toHaveLength(1);
      expect(screen.getByRole('button', { name: /^archived on disk · 2 · 2\.3 gb\u00A0· work no session owns · 2$/i })).toBeInTheDocument();
    });

    it('draws nothing for neither, for no frame, and for a lease a listed session owns', () => {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, { conn: 'open', sessions: [session({ id: 'a', project: 'alpha', workspace: null })], delegation: null });
      expect(screen.queryByRole('button', { name: /work no session owns/i })).not.toBeInTheDocument();
      seed(store, { delegation: frame({ leases: [lease({ parentId: 'a', via: null })] }) });
      expect(screen.queryByRole('button', { name: /work no session owns/i })).not.toBeInTheDocument();
    });
  });
});

// — AccountsStrip —
//
// Was filed under a `describe('SessionCard', ...)` block alongside three
// tests that rendered <SessionCard> directly. SessionCard is retired (see
// SessionLine.tsx); those three were dropped as redundant with coverage that
// already exists for its replacement:
//   - "opens the session when tapped" → session-line.test.tsx
//     ("opens the session on tap")
//   - "renders the dead card muted with restart affordances" → the dead/exited
//     state is covered by session-line.test.tsx ("reads exited when dead");
//     the restart affordance itself by session-actions-sheet.test.tsx
//     ("restarts through api.ensure") and chat.test.tsx.
//   - "a session card no longer renders its own limit bars" → superseded by
//     session-line.test.tsx's own limit-bar-free rendering (SessionLine never
//     had card-style limit bars to begin with).
// This test never rendered <SessionCard> — it renders <AccountsStrip />
// directly — so it survives, renamed to match what it actually tests.
describe('AccountsStrip', () => {
  it('renders account usage from /api/accounts with a reset countdown, independent of sessions', async () => {
    // One frozen clock for the fixture and the strip's `useNow`: a live clock let the second tick between the two
    // reads under CI load, so the 5 h window read "1h 59m" and the row failed on time, not on behaviour.
    const nowMs = 1_800_000_000_500;
    vi.spyOn(Date, 'now').mockReturnValue(nowMs);
    const nowSec = Math.floor(nowMs / 1000);
    // The strip reads a fleet store's accounts answer (C8, D-6440): this one's read, made once before the mount.
    const store = createFleetStore({ fetchAccounts: async () => ({
      accounts: [
        // gpt has NO active session, yet still shows — telemetry-driven.
        { wrapper: 'gpt', five: 8, seven: 8, ts: nowSec, fiveResetAt: nowSec + 2 * 3600, sevenResetAt: nowSec + 3 * 86400, fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false },
      ],
      // gpt is not home-able, so the projection names an Anthropic account
      // regardless of what telemetry exists — see `projectHome` in limits.ts,
      // which filters `roster.homeAble`.
      projected: { wrapper: 'claude', score: 0 },
      roster: [],
    }) });
    await act(() => store.getState().refreshAccounts());
    render(<AccountsStrip store={store} />);
    // one account gauge → two meters (5h + 7d)
    await screen.findByText('gpt');
    expect(document.querySelectorAll('.acct-fill')).toHaveLength(2);
    // reset countdown rendered ("2h" for the 5h window)
    expect(screen.getByText(/↻\s*2h/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

// — the head count, and acks arriving from another screen —
//
// Both are the same bug in two places: a second answer to a question the wire
// already answers, and a first answer that never reaches the screen.
describe('the head count', () => {
  it('reads "waiting" from the bucket, so it cannot contradict the chip below it', () => {
    // A hook wrote `waiting`, then the tmux session was killed: fleet.ts still
    // ORs the stale hook state into `dialogPending`, while the server's bucket
    // ladder checks `status === 'dead'` first. Three surfaces on one screen —
    // this head, the bucket chip, the row — must give ONE answer.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', status: 'dead', lifecycle: DEAD_LIFECYCLE, dialogPending: true, bucket: 'dead' })],
    });

    expect(screen.getByText('0 sessions')).toBeInTheDocument(); // an exited session is not counted, and nothing waits
    expect(screen.getByText('Exited')).toBeInTheDocument();
    expect(screen.getByText('exited')).toBeInTheDocument();
    expect(screen.queryByText(/waiting/)).not.toBeInTheDocument();
  });

  it('still says how many are waiting when the server says any are', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention' }),
        session({ id: 'b', project: 'beta', bucket: 'idle' }),
      ],
    });
    expect(screen.getByText('2 sessions · 1 waiting')).toBeInTheDocument();
  });
});

describe('an ack written by another screen', () => {
  it('clears this screen\'s badge with no new fleet snapshot', () => {
    // THE shipped path: SessionScreen acks on mount (`/s/<id>`), this screen is
    // never unmounted (app.tsx keeps it as the desktop sidebar), and a fleet
    // that has not changed emits no snapshot (watch.ts's lastJson guard) — so
    // nothing here re-reads localStorage. A merged-and-archived session's wire
    // record never changes again, so its badge used to survive until a reload.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({
        id: 'a', project: 'alpha', bucket: 'cleanup',
        bucketSince: Date.now() - MIN, archivedAt: Date.now() - MIN,
      })],
    });

    const head = (): HTMLElement => screen.getByText('Cleanup').closest('.bucket-head') as HTMLElement;
    expect(within(head()).getByLabelText('1 new')).toBeInTheDocument();

    // Exactly what SessionScreen's mount effect calls — same module, other screen.
    act(() => {
      ack('a', Date.now());
    });

    expect(within(head()).queryByLabelText(/^\d+ new$/)).not.toBeInTheDocument();
    expect(within(head()).queryByRole('button', { name: /^mark all seen, .+$/i })).not.toBeInTheDocument();
    // The section itself stays: the session is still in the cleanup bucket,
    // it is only no longer NEW.
    expect(within(head()).getByText('1')).toBeInTheDocument();
  });
});

// — the bucket bar's three repairs (whole-branch review, findings 1, 5 and 6)
//
// One fixture, the review's own: a project holding a merged-and-archived
// workspace (the `cleanup` bucket, with the merge facts the leapfrog bucket
// exists to surface) and a plainly-archived one.
describe('a chip never names rows that are not on the screen', () => {
  const merged = (): FleetSession => session({
    id: 'wt-merged', project: 'P', workspace: 'wt-merged',
    status: 'dead', lifecycle: DEAD_LIFECYCLE, archivedAt: 1785300000, archivedBytes: 1_200_000_000,
    pr: { phase: 'merged', number: 157, url: null, title: null, checks: null, checkNames: null,
          ahead: 0, reason: null, checkedAt: null, mergedAt: 1785300000_000, retryAt: null },
    bucket: 'cleanup', bucketSince: 1785300000_000,
  });
  const plain = (): FleetSession => session({
    id: 'wt-plain', project: 'P', workspace: 'wt-plain',
    status: 'dead', lifecycle: DEAD_LIFECYCLE, archivedAt: 1785300000, bucket: 'archived', bucketSince: 1785300000_000,
  });

  const seedBoth = (): FleetStore => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [merged(), plain()] });
    return store;
  };

  it('renders the Cleanup chip\'s row, with its merge facts, without expanding anything', () => {
    // The defect: `groupFleet` split on `archivedAt`, which is true of a
    // cleanup row too, so the chip counted `Cleanup 1` and offered "Mark all
    // seen" for a row that rendered nowhere — its word, its PR number and its
    // reclaimable size reachable only by opening a fold named after a
    // DIFFERENT bucket.
    seedBoth();
    const cleanupChip = screen.getByText('Cleanup').closest('.bucket-head') as HTMLElement;
    expect(cleanupChip.querySelector('.bucket-head-count')).toHaveTextContent('1');

    // No fold expanded, and yet:
    expect(screen.getByText('merged')).toBeInTheDocument();
    expect(screen.getByText('PR #157')).toBeInTheDocument(); // D-5545: the row's one context fact
    // D-5545: the reclaimable size is a header fact; the row's one context fact is its PR.
    expect(screen.queryByText('1.2 GB')).toBeNull();
    expect(screen.getByRole('img', { name: 'merged, ready to clean up' })).toBeInTheDocument();
  });

  it('leaves exactly the Archived chip\'s members behind the fold, at the same count', () => {
    seedBoth();
    const archivedChip = screen.getByText('Archived').closest('.bucket-head') as HTMLElement;
    expect(archivedChip.querySelector('.bucket-head-count')).toHaveTextContent('1');
    // The fold used to read `Archived (2)` under a chip reading `Archived 1`.
    expect(screen.getByRole('button', { name: /^archived \(1\)$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /archived \(2\)/i })).not.toBeInTheDocument();
  });

  it('a STOPPED main checkout sits behind the Archived fold while the Exited chip still counts it (workspace lifecycle §5.2)', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [plain(), session({
      id: 'claude-P', project: 'P', workspace: null, status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead',
      stoppedBy: { at: 1785300000_000, surface: 'pwa' },
    })] });
    const exitedChip = screen.getByText('Exited').closest('.bucket-head') as HTMLElement;
    expect(exitedChip.querySelector('.bucket-head-count')).toHaveTextContent('1');
    const archivedChip = screen.getByText('Archived').closest('.bucket-head') as HTMLElement;
    expect(archivedChip.querySelector('.bucket-head-count')).toHaveTextContent('1');
    // The fold holds both — the archived workspace and the stopped main checkout (its project rolled up, D-6088).
    expandProject('P');
    expect(screen.getByRole('button', { name: /^archived \(2\)$/i })).toBeInTheDocument();
    // …and the footer stays the WORKSPACE archive list (`archivedAt`): a main checkout has none, so it counts one.
    expect(screen.getByRole('button', { name: /^archived on disk · 1 · /i })).toBeInTheDocument();
  });

  it('does not put a third, larger count under the same noun', () => {
    // The footer covers the DISK set — everything with an archivedAt, merged
    // ones included, which is what makes its byte figure honest — so it is
    // legitimately 2 while both bucket surfaces say 1. It must therefore not
    // be spelled as the bare word the other two use.
    seedBoth();
    expect(screen.getByRole('button', { name: /^archived on disk · 2 · 1\.2 gb \+ 1 unmeasured$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^archived · 2/i })).not.toBeInTheDocument();
  });

  // Finding 5. Every ack control was the bare string "Mark all seen". NVDA's
  // Elements List, JAWS's button list and the VoiceOver rotor all list
  // controls by name alone, outside their containing group, so N unseen
  // buckets produced N indistinguishable entries — and picking the wrong one
  // silently clears the badge on the session Claude is still blocked on.
  it('names each ack control by its bucket, so a control list can tell them apart', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    const now = Date.now();
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: now }),
        session({ id: 'b', project: 'beta', bucket: 'done', bucketSince: now }),
        session({ id: 'c', project: 'gamma', bucket: 'cleanup', bucketSince: now, archivedAt: 1 }),
      ],
    });

    const names = screen.getAllByRole('button', { name: /mark all/i })
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(names).toEqual(expect.arrayContaining([
      'Mark all seen, Needs you', 'Mark all seen, Done', 'Mark all seen, Cleanup',
    ]));
  });

  // The chips are a `role="group"`, not a labelled <section>. A labelled
  // section is a `region` LANDMARK, and up to seven of them named after
  // buckets — none containing any of that bucket's sessions — turns the
  // landmark rotor into that many dead ends.
  it('adds no landmark per bucket', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention' }),
        session({ id: 'b', project: 'beta', bucket: 'idle' }),
      ],
    });
    // The fleet column itself is the one region (W2 Task S2b: the detail is the one main); no bucket adds another.
    expect(screen.queryAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Fleet']);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')))
      .toEqual(['Needs you', 'Idle']);
  });

  // Finding 6. "Mark all seen" destroys the element that was activated — both
  // it and the badge live inside `{unseenCount > 0 && …}` — so without a
  // transfer the browser drops focus to <body> and the next Tab restarts at
  // the top of the document, and a screen-reader user is told nothing at all.
  it('moves focus to the chip and announces the ack, instead of dropping to body', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: Date.now() }),
        session({ id: 'b', project: 'beta', bucket: 'attention', bucketSince: Date.now() }),
      ],
    });

    const chip = screen.getByText('Needs you').closest('.bucket-head') as HTMLElement;
    const btn = within(chip).getByRole('button', { name: /^mark all seen, .+$/i });
    // fireEvent.click never establishes focus, which is why the suite never
    // exercised this path — focus it the way a keyboard user's Tab would.
    btn.focus();
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);

    expect(within(chip).queryByRole('button', { name: /mark all/i })).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(within(chip).getByText('Needs you'));
    // The bucket bar's region, named by its text: since wave 19 (D-5124) the screen has a status region of its own
    // for the stale sentence, always mounted so an announcement lands in a live region that already exists.
    expect(screen.getByText('Needs you: 2 marked seen', { selector: '[role="status"]' })).toBeInTheDocument();
  });

  // Finding 4's screen-level half: the ack stamp is floored against the
  // episode's own start, so a device whose clock runs behind the fleet host
  // can still clear a badge. Before that, the chip kept its count and the
  // button kept sitting there doing visibly nothing.
  it('clears the badge even when this device\'s clock is behind the fleet host', () => {
    const serverNow = Date.now() + 90_000; // the host is 90s ahead of us
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'a', project: 'alpha', bucket: 'attention', bucketSince: serverNow })],
    });

    fireEvent.click(screen.getByRole('button', { name: /^mark all seen, .+$/i }));

    const chip = screen.getByText('Needs you').closest('.bucket-head') as HTMLElement;
    expect(within(chip).queryByLabelText(/^\d+ new$/)).not.toBeInTheDocument();
    expect(within(chip).queryByRole('button', { name: /mark all/i })).not.toBeInTheDocument();
  });
});

// ── Task 4: the programme tree reaches the fleet card ───────────────────────
//
// `nestFleet` decides the shape (nestFleet.test.ts) and `ProjectCard` draws it
// (project-card.test.tsx). What is left, and only measurable here, is the WIRE:
// the `runs` frame this screen already reads for its footer count has to reach
// the cards, scoped to each card's own project, with a tick that follows the
// content the way `SessionHeader`/`ToolCard` do it. Without this, both suites
// above stay green over a screen that renders a flat list forever.

const RUN_FROZEN = 1_800_000_000_499;

const runRow = (over: Partial<RunSummary> = {}): RunSummary => ({
  id: 1, program: 'build9b', programTitle: 'Build 9b', wave: 1, waveOf: 3,
  project: 'ProjectC', homeProject: null, sessionId: null, workspace: null, branch: null,
  state: 'dispatched', kind: 'work', reviews: null,
  claimedBy: 'claude:ProjectC', resumed: false, clearedAt: null,
  openedAt: RUN_FROZEN - 1_000_000, dispatchStartedAt: null, dispatchedAt: null,
  closedAt: null, handoffCommit: null, items: { done: 0, total: 0 },
  unreadMail: 0,
  // F7's per-run health facts. All-clear, deliberately: every case in this file
  // predates the warn row and must keep rendering exactly as it did.
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0,
            lastRejectCode: null, briefQueued: true, clearError: null,
            coordKickoffPendingSince: null }, childReclaim: null, reviewCap: null, hadChild: false, ...over,
});

describe('the programme tree on the fleet screen', () => {
  it('brackets a worker under the coordinator that owns its run', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:ProjectC', workspace: 'quiet-mesa' }),
        session({ id: 'claude:worker', workspace: 'still-cove' }),
      ],
      runs: [runRow({ id: 10, sessionId: 'claude:worker' })],
      runsFrameSeen: true,
    });
    const nested = document.querySelectorAll('.proj-nest');
    expect(nested).toHaveLength(1);
    expect(nested[0]?.querySelector('.sess-label')?.textContent).toBe('still-cove');
  });

  it('scopes each card to its OWN project’s runs — a bracket never crosses cards', () => {
    // The run names a coordinator on a different project. Both sessions are on
    // screen, so a screen that handed every card every run would draw an edge
    // between two cards; the tree is per card, and the child stays flat.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa' }),
        session({ id: 'claude:worker', project: 'beta', workspace: 'still-cove' }),
      ],
      runs: [runRow({ id: 10, project: 'beta', sessionId: 'claude:worker', claimedBy: 'claude:coord' })],
      runsFrameSeen: true,
    });
    expect(document.querySelector('.proj-nest')).toBeNull();
    expect(screen.getByText('still-cove')).toBeInTheDocument();
  });

  it('renders a spawn in flight as a pending child, and ticks its clock every second', () => {
    // The cadence follows the CONTENT (`SessionHeader`/`ToolCard`'s idiom): a
    // readout rendered to the second on a 30s tick is the "board that never
    // moves" this build exists to end, one screen over.
    vi.useFakeTimers({ now: RUN_FROZEN });
    try {
      const store = makeStore();
      renderFleet(<FleetScreen store={store} />);
      seed(store, {
        conn: 'open',
        sessions: [session({ id: 'claude:ProjectC', workspace: 'quiet-mesa' })],
        runs: [runRow({ id: 12, wave: 2, state: 'planned', dispatchStartedAt: RUN_FROZEN - 42_000 })],
        runsFrameSeen: true,
      });
      expect(screen.getByText('spawning a worker')).toBeInTheDocument();
      expect(screen.getByText('0:42')).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(3_000); });
      expect(screen.getByText('0:45')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // ── the tick is a GATE, and nothing was measuring it ──────────────────────
  //
  // This screen asks `useNow(1_000, anyDispatchPending(activeRuns))`, and the
  // second argument is the whole claim: NO timer at all in the ordinary case,
  // which is how the fleet screen has always behaved and what keeps a
  // twenty-row list off a permanent one-second re-render loop. Nothing
  // measured it — dropping the gate to a bare `useNow(1_000)` left the full
  // package GREEN, 74 files / 1900 tests (measured, Task 4's review round), so
  // a standing interval could ship in silence. The pin below is the twin of
  // `runs-screen.test.tsx`'s "asks for the slow cadence when no row is
  // spawning", and it is here for the reason stated there: an affordance that
  // is always on is not a gate.

  /** Every interval FleetScreen's tree asks the timer for during one mount,
   *  in ms.
   *
   *  THE ADAPTATION against the runs-screen twin, which asserts on the whole
   *  recorded array: that tree is single-interval, and this one is not. One
   *  mount records seven, measured: the fleet store's one /api/accounts poll
   *  (20_000, which this screen's `connect()` starts); the test host's
   *  `FleetChromeProvider`, whose `useFleetHealth` (15_000, the one
   *  /api/fleet/health poll) and `useUpdatesView` (60_000, the one
   *  /api/updates poll, read by UpdateIndicator) the screen reads; a
   *  `useNow(30_000)` each in `AccountsStrip`, `FleetHostBanner` and
   *  `HotFilesStrip`; and `HotFilesStrip`'s own /api/claims poll (30_000).
   *  None of them is what this gate decides — so the instrument is the
   *  PRESENCE of `1_000` among the recorded intervals, not their sequence.
   *  Measured across `pwa/src`: no other timer in this tree has a 1_000 ms
   *  period (the nearest neighbour is `TypedLabel`'s 28 ms typing timer), so a
   *  recorded 1_000 is `useNow`'s and nobody else's.
   *
   *  `mockRestore()` BEFORE `useRealTimers()`, deliberately — the note travels
   *  with the harness: the spy wraps the FAKE `setInterval`, and unwinding the
   *  other way round hands the global back the fake after the fake clock has
   *  already been uninstalled, leaking a timer into the NEXT file rather than
   *  failing in this one. */
  const ticksOf = (mount: () => void): number[] => {
    vi.useFakeTimers({ now: RUN_FROZEN });
    const spy = vi.spyOn(globalThis, 'setInterval');
    try {
      mount();
      return spy.mock.calls.map((c) => Number(c[1]));
    } finally {
      spy.mockRestore();
      vi.useRealTimers();
      cleanup();
    }
  };

  /** One mount of the screen with these runs on the single card's project —
   *  the same seed the cases above use, minus the assertions. */
  const withRuns = (runs: RunSummary[]) => (): void => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'claude:ProjectC', workspace: 'quiet-mesa' })],
      runs,
      runsFrameSeen: true,
    });
  };

  it('asks for the one-second tick only while something is spawning — both directions, or it is not a gate', () => {
    expect(ticksOf(withRuns([]))).not.toContain(1_000);
    expect(ticksOf(withRuns([runRow({ id: 12, state: 'planned', dispatchStartedAt: null })])))
      .not.toContain(1_000);
    // The case a gate reading the FIELD instead of asking `dispatchWindow`
    // would fail: the stamp SURVIVES success (§Design — a measurement, never
    // cleared), so such a gate would tick once a second for every run this
    // fleet has ever dispatched, forever, over a card with nothing to narrate.
    expect(ticksOf(withRuns([runRow({
      id: 12, state: 'dispatched', dispatchStartedAt: RUN_FROZEN - 42_000, dispatchedAt: RUN_FROZEN - 1_000,
    })]))).not.toContain(1_000);
    // And the direction that pays for the timer: a spawn in flight is a
    // second-granular readout, so the card gets a second-granular clock.
    expect(ticksOf(withRuns([runRow({ id: 12, state: 'planned', dispatchStartedAt: RUN_FROZEN - 42_000 })])))
      .toContain(1_000);
    // The wedge keeps it too — the pending child still renders its own elapsed
    // span to the second and the run is still `planned`: the window has not
    // closed, it has gone bad.
    expect(ticksOf(withRuns([runRow({ id: 12, state: 'planned', dispatchStartedAt: RUN_FROZEN - SPAWN_STALL_MS })])))
      .toContain(1_000);
  });

  it('does not render a pending child for a dispatched run whose stamp merely survived', () => {
    // §Design: the stamp is a MEASUREMENT and is never cleared, so `state` is
    // the whole of what ends this row. A card that keyed on the timestamp
    // alone would claim every worker on the fleet is still being spawned.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [session({ id: 'claude:ProjectC', workspace: 'quiet-mesa' })],
      runs: [runRow({ id: 12, state: 'dispatched', dispatchStartedAt: Date.now() - 42_000 })],
      runsFrameSeen: true,
    });
    expect(document.querySelector('.proj-pending')).toBeNull();
  });

  it('gives each card the runs whose HOME is that project and whose work is elsewhere', () => {
    // The wire, and only measurable here: the card cannot compute this list (it
    // is a fact about runs on OTHER projects, which its own `runs` filter has
    // already excluded by construction) and `nestFleet` must never see it.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa' }),
        session({ id: 'claude:worker', project: 'beta', workspace: 'still-cove' }),
        // Neither this run's home nor its work: a third card that must stay
        // silent. Without it, `alpha`/`beta` alone cannot tell "runHomeProject
        // equals g.project" apart from "runHomeProject is merely non-null" —
        // both clauses agree on those two cards, and only a card that is
        // NEITHER catches a filter that dropped the equality (M1).
        session({ id: 'claude:gamma-worker', project: 'gamma', workspace: 'far-bank' }),
      ],
      runs: [runRow({
        id: 40, program: 'build9b', wave: 2, waveOf: 3,
        project: 'beta', homeProject: 'alpha',
        sessionId: 'claude:worker', claimedBy: 'claude:coord',
      })],
      runsFrameSeen: true,
    });
    // The HOME card (alpha) says where the wave went…
    const cards = [...document.querySelectorAll('.proj-card')];
    const alpha = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'alpha');
    expect(alpha, 'no card for alpha').toBeTruthy();
    expect(alpha!.querySelector('.proj-abroad-line')?.textContent).toContain('build9b');
    expect(alpha!.querySelector('.proj-abroad-line')?.textContent).toContain('beta');
    // …and the WORKING card (beta) does not: its own row is where that wave is.
    const beta = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'beta');
    expect(beta!.querySelector('.proj-abroad')).toBeNull();
    // D-5545: no second line under beta's row any more — the orphan marker rides the row, and only for a
    // coordinator the frame has measured (the home clause is in its title; see the case below).
    expect(beta!.querySelector('.proj-crossing')).toBeNull();
    // …and a card that is neither the home nor the work says nothing at all.
    const gamma = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'gamma');
    expect(gamma, 'no card for gamma').toBeTruthy();
    expect(gamma!.querySelector('.proj-abroad')).toBeNull();
  });

  it('brackets a cross-repo worker under its coordinator ON THE COORDINATOR\'S CARD — the run follows the row (Task 4)', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa' }),
        session({ id: 'claude:worker', project: 'beta', workspace: 'still-cove', boardProject: 'alpha' }),
      ],
      runs: [runRow({ id: 40, project: 'beta', homeProject: 'alpha', sessionId: 'claude:worker', claimedBy: 'claude:coord' })],
      runsFrameSeen: true,
    });
    const cards = [...document.querySelectorAll('.proj-card')];
    const alpha = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'alpha')!;
    const beta = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'beta')!;
    // The edge is drawn on alpha…
    expect(alpha.querySelectorAll('.proj-nest')).toHaveLength(1);
    expect(alpha.querySelector('.proj-nest .sess-label')?.textContent).toBe('still-cove');
    // …with no orphan marker (the coordinator IS on this card) and NO abroad
    // line (the worker renders here — stating the run twice is the defect §6 names)…
    expect(alpha.querySelector('.proj-crossing')).toBeNull();
    expect(alpha.querySelector('.proj-abroad')).toBeNull();
    // …and beta, emptied, says where its work went, as text with no control — once opened: with no live member
    // of its own it is rolled up (D-6088).
    expandProject('beta');
    expect(beta.querySelector('.sess-line')).toBeNull();
    const line = beta.querySelector('.proj-elsewhere-line')!;
    expect(line.textContent).toBe('1 workspace under alpha');
    expect(line.closest('button, a')).toBeNull();
    expect(line.querySelector('button, a')).toBeNull();
  });

  it('threads coordOf/frameSeen down to the marker — a coordinator measured dead reaches the operator (Task 8 fix round 1, Finding 1)', () => {
    // D-3009: `coordOf` must be a FLEET-WIDE lookup, not the card's own
    // `g.sessions` — the coordinator sits on alpha's card while the marker is
    // drawn on beta's. Nothing in project-card.test.tsx alone can catch a
    // regression at the wiring site (it passes the props directly), so this
    // case mounts the whole screen and seeds the store the way `coordinatorPresence`
    // actually needs: a dead-measured session fleet-wide, and BOTH frame-seen
    // flags true.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa', status: 'dead', bucket: 'dead', lifecycle: 'orphan' }),
        session({ id: 'claude:worker', project: 'beta', workspace: 'still-cove', boardProject: null }),
      ],
      runs: [runRow({ id: 42, project: 'beta', sessionId: 'claude:worker', claimedBy: 'claude:coord' })],
      runsFrameSeen: true,
      fleetFrameSeen: true,
    });
    const cards = [...document.querySelectorAll('.proj-card')];
    const beta = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'beta')!;
    // D-5545: the marker rides the row (`data-marker`), no longer a `.proj-crossing` line under it.
    const marker = beta.querySelector('[data-marker="coordinator-gone"]')!;
    expect(marker.getAttribute('title')).toContain('reclaim');
    // …and in the TEXT, which is the half a phone can read (final fix round):
    // the wiring case owns this too, because `data-presence` reaching the
    // marker proves nothing about the sentence beside it.
    expect(marker.textContent).toContain('coordinator gone');
  });

  it('a pending spawn reaches its COORDINATOR\'s card, not the wave\'s — the null-session arm of runCard', () => {
    // TWO CARDS, because one card cannot tell the two rules apart (final fix
    // round): the coordinator renders on `alpha` and the wave's own project is
    // `beta`, so routing by `run.project` puts the phantom on beta as a depth-0
    // orphan spawn and routing by the coordinator puts it inside alpha, nested
    // under the row it belongs to. With `project: 'alpha'` — the old fixture —
    // both rules answer alpha and the case is blind.
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa' }),
        // An unrelated row, only so `beta` HAS a card to be empty of phantoms:
        // the card set is a union over sessions, and the wave's own project
        // earns no card by being named on a run.
        session({ id: 'claude:bystander', project: 'beta', workspace: 'still-cove' }),
      ],
      runs: [runRow({ id: 41, project: 'beta', state: 'planned', dispatchStartedAt: RUN_FROZEN - 1_000, sessionId: null, claimedBy: 'claude:coord' })],
      runsFrameSeen: true,
    });
    const cards = [...document.querySelectorAll('.proj-card')];
    const alpha = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'alpha')!;
    const beta = cards.find((c) => c.querySelector('.proj-card-name')?.textContent === 'beta')!;
    expect(beta).not.toBeUndefined();
    const pending = alpha.querySelector('.proj-pending')!;
    expect(pending).not.toBeNull();
    // INSIDE alpha, and nested — the phantom sits under its coordinator, which
    // is exactly where the worker will render once it binds.
    expect(pending.closest('.proj-nest')).not.toBeNull();
    expect(beta.querySelector('.proj-pending')).toBeNull();
  });

  it('gives a single-project programme no abroad line at all', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'claude:coord', project: 'alpha', workspace: 'quiet-mesa' }),
        session({ id: 'claude:worker', project: 'alpha', workspace: 'still-cove' }),
      ],
      runs: [runRow({
        id: 41, project: 'alpha', homeProject: 'alpha',
        sessionId: 'claude:worker', claimedBy: 'claude:coord',
      })],
      runsFrameSeen: true,
    });
    expect(document.querySelector('.proj-abroad')).toBeNull();
    expect(document.querySelector('.proj-crossing')).toBeNull();
  });
});

// ── centralised update management W3, Task 6: the door to /settings ─────────
//
// The `.accounts-door` pin's twin (auth-door.test.tsx:174-187): the door is
// only ever useful where it is mounted, so it is found INSIDE the screen that
// hosts it, in the header's control cluster, with a visible word beside the
// glyph — an icon-only gear would be as undiscoverable as the strip D-161
// replaced. The file-level afterEach does not reset the route, so this
// describe does, like `archived footer row` above.
describe('the door to /settings (centralised update management §13)', () => {
  afterEach(() => navigate('/'));

  it('sits in the fleet header, says what it is, and routes to /settings', () => {
    renderFleet(<FleetScreen store={makeStore()} />);
    const door = screen.getByRole('button', { name: 'Settings — updates and notifications' });
    expect(door.closest('.fleet-head-right')).not.toBeNull();
    expect(door).toHaveClass('settings-door');
    expect(door.textContent).toMatch(/settings/i);
    fireEvent.click(door);
    expect(location.pathname).toBe('/settings');
  });
});

// ── centralised-update W3: the screen's one /api/updates poll ───────────────
//
// UpdateIndicator reads the shell's one poll (`useFleetChrome().updates`), as the
// banners do. The count is the pin — an indicator that self-polled beside the
// screen's own poll would be a second request per minute, and a second
// opinion about the inventory on one screen.

describe('the update indicator on the fleet screen', () => {
  const stampOf = (version: string) => ({
    sha: 'bd2bf57a91c3e0d4f6a8b2c5e7d9f1a3b5c7e9d1', ref: 'main', builtAt: '2026-09-20T12:00:00Z', dirty: false, version,
  });
  const nodeOf = (nodeId: string, role: 'fleet' | 'server'): NodeWire => ({
    nodeId, role, label: role, os: 'linux',
    current: stampOf('v0.0.7'), stampRead: 'ok', installState: 'complete', provenance: 'verified',
    caps: ['update-gate'], agentOps: role === 'server' ? null : [], highestVersion: 'v0.0.7', previousVersion: null,
    measuredAt: Date.now() - MIN, reachable: true, unreachableSince: null,
    channel: 'stable', desiredTag: 'v0.0.9', resolveDetail: null,
    request: null, report: null,
    update: { state: 'idle', target: null, startedAt: null, detail: null },
  });
  const updatesNewer = (): UpdatesView => ({
    catalogue: { lastOkAt: Date.now() - 4 * MIN, lastError: null },
    releases: [],
    nodes: [
      nodeOf('0b6e1c62-7a4f-4d0e-9c1a-3f2d5e8a9b10', 'fleet'),
      nodeOf('5f3a9d21-2c8b-4e6f-a1d7-8b0c4e2f6a93', 'server'),
    ],
    intent: [],
  });

  it('polls /api/updates ONCE for the whole screen and the indicator reads the answer', async () => {
    const updates = vi.spyOn(api, 'updates').mockResolvedValue(updatesNewer());
    renderFleet(<FleetScreen store={makeStore()} />);
    expect(await screen.findByText('↑ v0.0.9 available')).toBeInTheDocument();
    expect(updates).toHaveBeenCalledTimes(1);
  });

  it('shows no update indicator while /api/updates has not answered', () => {
    renderFleet(<FleetScreen store={makeStore()} />);
    expect(document.querySelector('.update-indicator')).toBeNull();
  });

  it("threads the screen's own fleetHealth into the indicator's title — a genuinely local box states its lone both row's version (fix round 2, item 3)", async () => {
    // The coordinator's own wording asked for a REMOTE health answer here,
    // naming an unreachable/unread fleet row beside a both server row. That
    // exact shape cannot discriminate the wiring under this fix: item 3
    // ALSO rules that an UNKNOWN health (the prop's default, when omitted)
    // reads as remote — so `health={fleetHealth}` present-and-remote and
    // absent-and-defaulting-to-null-treated-as-remote compute the identical
    // `remoteSides`, and an EXPLICIT separate fleet-role row (even a
    // degraded one) is found by `versionSides` and `remoteSides` alike,
    // discriminating neither picker (both already-established facts, this
    // wave and the one before it). The one case that CAN observe whether
    // `health={fleetHealth}` is really wired through is a genuinely LOCAL
    // fleet with a LONE both row: wired, the title correctly states its
    // version (D-3301's local fallback); unwired, it would default to
    // "unknown" and read as remote (item 3's own safe default), wrongly
    // showing a dash for a real, single-box install. Reported to the
    // coordinator as a substitution in the fix report.
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'local', connected: true, downSince: null });
    vi.spyOn(api, 'updates').mockResolvedValue({
      catalogue: { lastOkAt: Date.now() - 4 * MIN, lastError: null },
      releases: [],
      nodes: [nodeOf('5f3a9d21-2c8b-4e6f-a1d7-8b0c4e2f6a93', 'server')].map((n) => ({ ...n, role: 'both' })),
      intent: [],
    });
    renderFleet(<FleetScreen store={makeStore()} />);
    const door = await screen.findByRole('button', { name: 'Update v0.0.9 available, open Settings › Updates' });
    expect(door).toHaveAttribute('title', 'v0.0.9 is out on stable — fleet and server are on v0.0.7.');
  });
});

// ── centralised-update W3 Task 12: both skew readers on the screen's one poll ─
//
// BuildLine and FleetHostBanner's skew arm moved together from the health
// route's stamp pair onto NodeWire[] (spec §14), and wave 33 retired the pair from
// the wire. The pin is the SCREEN: both read the one /api/updates answer Task 11
// threads down, and the health answer carries only the agreement word.

describe('BuildLine and the skew banner read the screen\'s one /api/updates poll', () => {
  const stampOf = (sha: string, version: string) => ({
    sha, ref: 'release', builtAt: '2026-09-20T12:00:00Z', dirty: false, version,
  });
  const rowOf = (nodeId: string, role: 'fleet' | 'server', sha: string, version: string, desiredTag: string): NodeWire => ({
    nodeId, role, label: role, os: 'linux',
    current: stampOf(sha, version), stampRead: 'ok', installState: 'complete', provenance: 'verified',
    caps: ['update-gate'], agentOps: role === 'server' ? null : [], highestVersion: version, previousVersion: null,
    measuredAt: Date.now() - MIN, reachable: true, unreachableSince: null,
    channel: 'stable', desiredTag, resolveDetail: null,
    request: null, report: null,
    update: { state: 'idle', target: null, startedAt: null, detail: null },
  });

  it('both readers name the inventory\'s versions — the health answer carries only the word', async () => {
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({
      mode: 'remote', connected: true, downSince: null, roster: 'agreed', build: 'skewed',
    });
    const view: UpdatesView = {
      catalogue: { lastOkAt: Date.now() - 4 * MIN, lastError: null },
      releases: [],
      nodes: [
        rowOf('0b6e1c62-7a4f-4d0e-9c1a-3f2d5e8a9b10', 'fleet', 'bd2bf57a91c3e0d4f6a8b2c5e7d9f1a3b5c7e9d1', 'v0.0.7', 'v0.0.9'),
        rowOf('5f3a9d21-2c8b-4e6f-a1d7-8b0c4e2f6a93', 'server', '2985b9d1000000000000000000000000000000000', 'v0.0.9', 'v0.0.9'),
      ],
      intent: [],
    };
    const updates = vi.spyOn(api, 'updates').mockResolvedValue(view);
    renderFleet(<FleetScreen store={makeStore()} />);
    await waitFor(() =>
      expect(document.querySelector('.build-line')?.textContent).toBe('fleet v0.0.7 → v0.0.9 · server v0.0.9'));
    expect(screen.getByText(/run different builds/i)).toHaveTextContent('fleet v0.0.7 (bd2bf57a) · server v0.0.9 (2985b9d1).');
    expect(updates).toHaveBeenCalledTimes(1);
  });
});

// ── fix round 1 (F11, item 6): a malformed /api/updates ELEMENT is dropped,
// never a reason to blank the whole screen (pwa/src has no error boundary) ──

describe('a malformed /api/updates element does not blank the fleet screen (F11)', () => {
  const stampOf = (version: string) => ({
    sha: 'bd2bf57a91c3e0d4f6a8b2c5e7d9f1a3b5c7e9d1', ref: 'main', builtAt: '2026-09-20T12:00:00Z', dirty: false, version,
  });
  const nodeOf = (nodeId: string, role: 'fleet' | 'server'): NodeWire => ({
    nodeId, role, label: role, os: 'linux',
    current: stampOf('v0.0.7'), stampRead: 'ok', installState: 'complete', provenance: 'verified',
    caps: ['update-gate'], agentOps: role === 'server' ? null : [], highestVersion: 'v0.0.7', previousVersion: null,
    measuredAt: Date.now() - MIN, reachable: true, unreachableSince: null,
    channel: 'stable', desiredTag: 'v0.0.9', resolveDetail: null,
    request: null, report: null,
    update: { state: 'idle', target: null, startedAt: null, detail: null },
  });

  it('renders BuildLine and the update indicator over the well-formed rows, dropping a null node and one with no string sha', async () => {
    const goodFleet = nodeOf('0b6e1c62-7a4f-4d0e-9c1a-3f2d5e8a9b10', 'fleet');
    const goodServer = nodeOf('5f3a9d21-2c8b-4e6f-a1d7-8b0c4e2f6a93', 'server');
    const badSha = { ...goodFleet, nodeId: '11111111-1111-1111-1111-111111111111', current: { ...goodFleet.current, sha: undefined } };
    const raw = {
      catalogue: { lastOkAt: Date.now() - 4 * MIN, lastError: null },
      releases: [],
      nodes: [null, badSha, goodFleet, goodServer],
      intent: [],
    };
    vi.spyOn(api, 'updates').mockResolvedValue(raw as unknown as UpdatesView);
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderFleet(<FleetScreen store={makeStore()} />);
    expect(await screen.findByText('↑ v0.0.9 available')).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.build-line')?.textContent).toContain('fleet v0.0.7'));
    expect(document.querySelector('.build-line')?.textContent).toContain('server v0.0.7');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('Archive all in the Released fold (workspace lifecycle spec §5.1)', () => {
  const rel = (closedAt: number, child = false) =>
    ({ runId: closedAt, program: 'lifecycle', programTitle: null, claimedBy: 'coord', closedAt, child });

  it('opens on its own key, confirms once, archives each non-child row with its id alone, and reports in one toast', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
    const archive = vi.spyOn(api, 'archive')
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('busy: a turn is in progress'));
    const store = makeStore();
    renderFleet(<><FleetScreen store={store} /><ToastHost /></>);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a-one', project: 'alpha', workspace: 'one', bucket: 'idle', releasedFrom: rel(300) }),
        session({ id: 'a-two', project: 'alpha', workspace: 'two', bucket: 'idle', releasedFrom: rel(200) }),
        session({ id: 'a-kid', project: 'alpha', workspace: 'kid', bucket: 'idle', releasedFrom: rel(100, true) }),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: /released \(3\)/i }));
    expect(window.localStorage.getItem('ccrc.fleet-folded.v1')).toContain('alpha::released');
    fireEvent.click(screen.getByRole('button', { name: 'Archive all 2 released workspaces in alpha' }));
    expect(archive).not.toHaveBeenCalled();                       // the confirm comes first
    expect(await screen.findByText(/2 of them still have a live pane, which is stopped/)).toBeInTheDocument();
    // Every archive starts the seven days (workspace lifecycle spec §5.2, §11 item 2): the bulk confirm promises no
    // more than the single one does (wave 3b).
    expect(screen.getByText(/Restore brings any of them back; once automatic cleanup is on, each is cleaned up seven days after its archive\./)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Archive 2' }));
    await waitFor(() => expect(archive).toHaveBeenCalledTimes(2));
    expect(archive.mock.calls).toEqual([['a-one'], ['a-two']]);
    // The child was handed to the loop and skipped by it, so "skipped" agrees with the card's own note.
    expect(await screen.findByText('Archived 1, skipped 1, refused 1: a-two — busy: a turn is in progress')).toBeInTheDocument();
    // A refusal's toast carries an action, which keeps it up until it is read.
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    // And the button comes back: the in-flight mark is cleared when the loop ends. (No frame arrived, so the store
    // still holds both rows the loop sent.)
    expect(await screen.findByRole('button', { name: 'Archive all 2 released workspaces in alpha' })).toBeEnabled();
  });

  it('archives a PLACED row from the card it renders on', async () => {
    // The in-flight guard itself is pinned by archive-all-guard.test.tsx: here the real sheet unmounts after the first click.
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
    const archive = vi.spyOn(api, 'archive').mockResolvedValue(null);
    const store = makeStore();
    renderFleet(<><FleetScreen store={store} /><ToastHost /></>);
    seed(store, {
      conn: 'open',
      sessions: [
        // Rendered on `alpha`'s card, though its own project is `beta`.
        session({ id: 'b-one', project: 'beta', boardProject: 'alpha', workspace: 'one', bucket: 'idle', releasedFrom: rel(300) }),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: /released \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive all 1 released workspace in alpha' }));
    const go = await screen.findByRole('button', { name: 'Archive 1' });
    fireEvent.click(go);
    expect(await screen.findByText('Archived 1, skipped 0, refused 0.')).toBeInTheDocument();
    expect(archive.mock.calls).toEqual([['b-one']]);
    // A SECOND loop on the same card runs: the in-flight guard is released when the first one ends.
    fireEvent.click(await screen.findByRole('button', { name: 'Archive all 1 released workspace in alpha' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive 1' }));
    await waitFor(() => expect(archive.mock.calls).toEqual([['b-one'], ['b-one']]));
  });

  it('re-reads each row from the NEWEST frame: a row that starts a turn mid-loop is skipped, not archived', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
    const store = makeStore();
    const archive = vi.spyOn(api, 'archive').mockImplementation(async (id: string) => {
      // The first archive lands while `a-two` starts working: the next read must see the new frame.
      if (id === 'a-one') {
        seed(store, { sessions: [
          session({ id: 'a-two', project: 'alpha', workspace: 'two', bucket: 'working', releasedFrom: rel(200) }),
        ] });
      }
      return null;
    });
    renderFleet(<><FleetScreen store={store} /><ToastHost /></>);
    seed(store, {
      conn: 'open',
      sessions: [
        session({ id: 'a-one', project: 'alpha', workspace: 'one', bucket: 'idle', releasedFrom: rel(300) }),
        session({ id: 'a-two', project: 'alpha', workspace: 'two', bucket: 'idle', releasedFrom: rel(200) }),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: /released \(2\)/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive all 2 released workspaces in alpha' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive 2' }));
    expect(await screen.findByText('Archived 1, skipped 1, refused 0.')).toBeInTheDocument();
    expect(archive.mock.calls).toEqual([['a-one']]);
  });
});

// ── centralised-update programme wave 14, R15: the halt on the home screen ───
// The operator's 2026-10-05 12:12 screenshot: two banners, neither naming the halt, and the only Ack in Settings.
// On the real screen, with the screen's ONE poll: the halt banner names the failed node and acks it in place, the skew
// banner points at the halt, and the Ack re-polls the screen. (Update all lives in Settings › Updates now, which
// disables it with its reason: settings-screen.test.tsx and update-halt-controls.test.tsx.)
describe('the halt on the fleet screen (programme wave 14, R15)', () => {
  const FLEET = '0b6e1c62-7a4f-4d0e-9c1a-3f2d5e8a9b10';
  const SERVER = '5f3a9d21-2c8b-4e6f-a1d7-8b0c4e2f6a93';
  const rowOf = (nodeId: string, role: 'fleet' | 'server', version: string, update: NodeWire['update']): NodeWire => ({
    nodeId, role, label: role, os: 'linux',
    current: { sha: (role === 'fleet' ? 'b' : 'c').repeat(40), ref: 'main', builtAt: '2026-10-05T12:00:00Z', dirty: false, version },
    stampRead: 'ok', installState: 'complete', provenance: 'verified',
    caps: ['detach', 'update-gate', 'rollback'], agentOps: role === 'server' ? null : ['update'], highestVersion: version, previousVersion: null,
    measuredAt: Date.now() - MIN, reachable: true, unreachableSince: null,
    channel: 'stable', desiredTag: role === 'server' ? null : 'v0.0.84', resolveDetail: null,
    request: null, report: null, update,
  });
  const halted = (): UpdatesView => ({
    catalogue: { lastOkAt: Date.now() - 4 * MIN, lastError: null },
    releases: [],
    nodes: [
      rowOf(FLEET, 'fleet', 'v0.0.78', { state: 'failed', target: 'v0.0.84', startedAt: Date.now() - 10 * MIN, detail: 'gate: unit not up' }),
      rowOf(SERVER, 'server', 'v0.0.84', { state: 'idle', target: 'v0.0.84', startedAt: null, detail: 'done: v0.0.84' }),
    ],
    intent: [{ scope: '*', channel: 'stable', pinnedTag: null, auto: 'stable', notify: 'off', setAt: 1, setBy: 'pwa' }],
  });

  it('names the halt, points the skew banner at it, and acks in place', async () => {
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null, roster: 'agreed', build: 'skewed' });
    const updates = vi.spyOn(api, 'updates').mockResolvedValue(halted());
    const ack = vi.spyOn(api, 'ackUpdateNode').mockResolvedValue({ ok: true, node: halted().nodes[0]! });
    renderFleet(<FleetScreen store={makeStore()} />);
    const ackButton = await screen.findByRole('button', { name: 'Ack fleet' });
    expect(document.querySelector('.halt-banner-node-text')?.textContent).toBe('fleet: failed (last tried v0.0.84) — gate: unit not up');
    // Two banners apply (the skew and the halt), so the stack (W2 Task S2c) folds nothing, and the release is a
    // quiet line, not a third banner: the fleet screen holds no Update all.
    expect(screen.queryByRole('button', { name: /^\d+ more banners?$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Update all' })).toBeNull();
    expect(document.querySelector('.update-indicator')).not.toBeNull();
    await waitFor(() => expect(screen.getByText(/run different builds/i)).toHaveTextContent('Nothing moves until fleet is acknowledged — tap Ack on it in the halt banner; auto-install then moves the lagging box.'));
    expect(document.body.textContent).not.toContain('ccrc rollout');
    // The banners' order on the screen: the sticky host banner, then the halt.
    // Identified by hook class, not by the whole className: the host banner is
    // the Banner primitive now, so its class string is a cva's output and
    // asserting it verbatim would pin utilities this test has no claim on.
    // The claim is the ORDER of the two.
    const order = [...document.querySelectorAll('.banner, .halt-banner')]
      .map((e) => ['halt-banner'].find((c) => e.classList.contains(c)) ?? 'banner');
    expect(order).toEqual(['banner', 'halt-banner']);
    expect(updates, 'one poll for the whole screen').toHaveBeenCalledTimes(1);
    fireEvent.click(ackButton);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ack' }));   // through AckConfirm (D-5507)
    await waitFor(() => expect(updates).toHaveBeenCalledTimes(2));
    expect(ack.mock.calls).toEqual([[FLEET]]);
  });

  it('after the ack, with auto on, the skew banner points at the console\'s own move — the screen hands it the intent', async () => {
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null, roster: 'agreed', build: 'skewed' });
    const acked = halted();
    acked.nodes[0] = { ...acked.nodes[0]!, update: { state: 'idle', target: 'v0.0.84', startedAt: null, detail: 'acknowledged by the operator' } };
    vi.spyOn(api, 'updates').mockResolvedValue(acked);
    renderFleet(<FleetScreen store={makeStore()} />);
    await waitFor(() => expect(screen.getByText(/run different builds/i))
      .toHaveTextContent('Auto-install is on and the console can move the lagging box — follow the move in Settings.'));
    expect(document.querySelector('.halt-banner')).toBeNull();
  });

  it('an Ack with no answer holds through a failed re-poll and re-arms on the next good read of the same lease', async () => {
    // `until`, not `waitFor`: an earlier case in this file leaves `setInterval` as a fake-clock wrapper (measured:
    // `String(setInterval)` reads `clock[method].apply`, and `vi.useRealTimers()` does not clear it), and `waitFor`
    // polls on `setInterval`, so it would check once and never again. `setTimeout` is real.
    const until = async (check: () => void): Promise<void> => {
      for (let i = 0; i < 100; i++) {
        try { check(); return; } catch { /* not yet */ }
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      }
      check();
    };
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null, roster: 'agreed', build: 'skewed' });
    // `halted()` builds a NEW object per call, so each good read is a fresh view; the failed re-poll keeps the last one.
    const updates = vi.spyOn(api, 'updates')
      .mockImplementationOnce(() => Promise.resolve(halted()))
      .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      .mockImplementation(() => Promise.resolve(halted()));
    const ack = vi.spyOn(api, 'ackUpdateNode').mockRejectedValue(new TypeError('Failed to fetch'));
    renderFleet(<FleetScreen store={makeStore()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ack fleet' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ack' }));   // through AckConfirm (D-5507)
    await until(() => expect(updates).toHaveBeenCalledTimes(2));
    await until(() => expect(screen.getByRole('button', { name: 'Ack fleet' })).toBeDisabled());
    expect(ack).toHaveBeenCalledTimes(1);
    // The third read, through the hook's own door: the page becoming visible.
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await until(() => expect(updates).toHaveBeenCalledTimes(3));
    await until(() => expect(screen.getByRole('button', { name: 'Ack fleet' })).not.toBeDisabled());
  });

  // Centralised-update wave 19, R24(b): a later poll failed, so every update surface on the screen is showing the
  // last answer that landed, and each says so once, in the update plane's own sentence. Assistive tech hears it once,
  // from the screen's one status region (D-5124). A screen that never had an answer says nothing of the kind: there
  // is no "last answer" to mark.
  it('wave 19, R24(b): after a failed later poll every update surface says it is the last answer, once each, announced once; with no answer ever, none does', async () => {
    const until = async (check: () => void): Promise<void> => {   // the case above says why not waitFor
      for (let i = 0; i < 100; i++) {
        try { check(); return; } catch { /* not yet */ }
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      }
      check();
    };
    const STALE = 'The latest read failed — this is the last answer that landed.';
    const count = (el: Element | null): number => (el?.textContent ?? '').split(STALE).length - 1;
    const exposed = (): number => {   // text nodes carrying the sentence outside any aria-hidden subtree
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n = 0;
      for (let t = w.nextNode(); t !== null; t = w.nextNode()) {
        if ((t.textContent ?? '').includes(STALE) && t.parentElement?.closest('[aria-hidden="true"]') == null) n++;
      }
      return n;
    };
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null, roster: 'agreed', build: 'skewed' });
    const updates = vi.spyOn(api, 'updates')
      .mockImplementationOnce(() => Promise.resolve(halted()))
      .mockImplementation(() => Promise.reject(new Error('offline')));
    renderFleet(<FleetScreen store={makeStore()} />);
    await screen.findByRole('button', { name: 'Ack fleet' });
    await until(() => expect(screen.getByText(/run different builds/i)).toBeInTheDocument());
    expect(count(document.body), 'the first read landed: nothing is stale yet').toBe(0);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await until(() => expect(updates).toHaveBeenCalledTimes(2));
    await until(() => expect(count(document.querySelector('.halt-banner'))).toBe(1));
    expect(count(document.querySelector('.banner')), 'the skew banner').toBe(1);
    expect(count(document.querySelector('.update-indicator')), 'the release line').toBe(1);
    expect(count(document.querySelector('.build-line')), 'the build line').toBe(1);
    expect(count(document.body), 'four surfaces shown, and the one announcement').toBe(5);
    expect(exposed(), 'said to assistive tech once').toBe(1);
    expect(screen.getByText(/run different builds/i), 'and the skew arm no longer vouches for auto').toHaveTextContent('then run ccrc rollout');
    cleanup();
    // The second half starts from a first visit with nothing kept: the first half's answer stays in the screen cache
    // (console speed C2), and a remount would draw it as the last answer that landed.
    clearScreenCache();
    vi.spyOn(api, 'updates').mockRejectedValue(new Error('offline'));
    renderFleet(<FleetScreen store={makeStore()} />);
    await until(() => expect(document.querySelector('.build-line')).not.toBeNull());
    expect(count(document.body), 'no answer ever landed: nothing to call the last one').toBe(0);
  });
});

// — D-5527: a coordinator's dispatched child from ANOTHER project nests under it, on its card, and says whose code
// it works on; its label names the programme and wave, never a bare run number. Neutral names (public repo). —

describe('cross-project nesting on the fleet screen (D-5527)', () => {
  const seedCross = (store: FleetStore): void => seed(store, {
    conn: 'open',
    sessions: [
      session({ id: 'lane-a-project-a', project: 'project-a', workspace: null, name: 'the coordinator', role: 'coordinator' }),
      session({ id: 'lane-a-project-a-still-pond', project: 'project-a', workspace: 'still-pond', role: 'child',
                child: { kind: 'child', runId: 40 }, boardProject: 'project-a' }),
      // Minted by run 39 (wave 4), resumed by run 41 for wave 5; the server placed it on its coordinator's card.
      session({ id: 'lane-b-project-b-quiet-river', project: 'project-b', workspace: 'quiet-river', role: 'child',
                child: { kind: 'child', runId: 39 }, boardProject: 'project-a' }),
      session({ id: 'lane-b-project-b', project: 'project-b', workspace: null }),
    ],
    runs: [
      runRow({ id: 40, program: 'tidy-docs', programTitle: 'Tidy the docs', wave: 1, waveOf: 2, project: 'project-a',
               homeProject: 'project-a', sessionId: 'lane-a-project-a-still-pond', claimedBy: 'lane-a-project-a' }),
      runRow({ id: 41, program: 'port-api', programTitle: 'Port the API', wave: 5, waveOf: 7, project: 'project-b',
               homeProject: 'project-b', sessionId: 'lane-b-project-b-quiet-river', claimedBy: 'lane-a-project-a', resumed: true }),
    ],
    runsFrameSeen: true,
  });
  const card = (name: string): Element =>
    [...document.querySelectorAll('.proj-card')].find((c) => c.querySelector('.proj-card-name')?.textContent === name)!;

  it('nests the child under its coordinator inside the coordinator’s project card, beside a same-project child', () => {
    openWorkersOf('lane-a-project-a');
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seedCross(store);
    const nested = [...card('project-a').querySelectorAll('.proj-nest .sess-label')].map((e) => e.textContent);
    expect(nested).toEqual(['still-pond', 'quiet-river']);
    expect([...card('project-b').querySelectorAll('.sess-line .sess-label')].map((e) => e.textContent)).toEqual(['lane-b-project-b']);
    expect(card('project-b').querySelector('.proj-elsewhere-line')?.textContent).toBe('1 workspace under project-a');
  });

  it('the cross-project child names its project, and only it does', () => {
    openWorkersOf('lane-a-project-a');
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seedCross(store);
    const chips = [...document.querySelectorAll('.sess-workson')];
    expect(chips.map((c) => c.textContent)).toEqual(['works on project-b']);
    expect(chips[0]!.closest('.sess-line')?.querySelector('.sess-label')?.textContent).toBe('quiet-river');
    expect(chips[0]!.querySelector('svg')).not.toBeNull();
    // Inside the row button, so it rides the accessible name.
    expect(screen.getByRole('button', { name: /^quiet-river.*works on.*project-b$/ })).toBeInTheDocument();
  });

  it('each child names its programme and wave — the CURRENT wave of a resumed workspace — and no run number', () => {
    openWorkersOf('lane-a-project-a');
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seedCross(store);
    const labels = [...document.querySelectorAll('.sess-child')].map((e) => e.textContent);
    expect(labels).toEqual(['tidy-docs · wave 1 of 2', 'port-api · wave 5 of 7']);
    expect(document.querySelector('.sess-child')?.getAttribute('title'))
      .toBe('this workspace does one wave of Tidy the docs for the coordinator; it is stopped or reclaimed when the wave is done');
  });
});

describe('the predicted-conflict chip renders after the claimed-files strip (landing order wave 5a; 4b F4 a)', () => {
  it('puts the chip after the strip in the document, and outside it', async () => {
    const T = Date.now();
    vi.spyOn(api, 'claims').mockResolvedValue({ claims: [{
      id: 1, project: 'ProjectC', paths: ['src/a.ts'], heldBy: 'lane-a-proj-a-alpha', heldByUuid: null, intent: '',
      runId: 3, state: 'live', createdAt: T - 60_000, renewedAt: T - 60_000, expiresAt: T + 40 * 60_000,
      hardExpiresAt: T + 8 * 3_600_000, endedAt: null, endedBy: null, chainedFrom: null,
    }] });
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', roster: TEST_ROSTER, sessions: [session({ landing: {
      at: new Date(T - 30_000).toISOString().replace(/\.\d{3}Z$/, 'Z'), pr: 12, head: 'abc1234', baseRef: 'main',
      base: { state: 'clean' }, paired: true, conflicts: [], unmeasuredWith: [],
      cut: { heads: false, pairs: false, unbound: false },
    } })] });
    const strip = await screen.findByRole('region', { name: 'Claimed files' }, { timeout: 5000 });
    const chip = screen.getByRole('status', { name: /No predicted conflicts in 1 measured PR/ });
    expect(strip.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING, 'the chip renders after the strip').not.toBe(0);
    expect(strip.contains(chip), 'the chip is not inside the strip').toBe(false);
  });
});

// Delegation broker wave 4, PR2 Task 2.7: the `delegation` frame's marks on `.fleet-list`. W4-U27, the older
// server's screen against the base's own render, is `older-server-render.test.tsx` (review 1029's F1).
describe('the fleet list\'s delegation marks (delegation broker wave 4)', () => {
  // Review 1029's F2, end to end, now that the list draws no delegation row (D-8782): the frame as the socket carries it,
  // words this build has never heard of included, through the store and the real `fleetTree`, reaches no row of any card.
  // Desktop polish C48: the operator's ruling of 2026-11-19, a session's agent, workflow, worktree and an unowned tree are
  // noise on the left panel; the card draws the session row only.
  const cardText = (project: string): string => {
    const c = [...document.querySelectorAll<HTMLElement>('.proj-card')].find((el) => el.querySelector('.proj-card-name')?.textContent === project);
    if (c === undefined) throw new Error(`no ${project} card`);
    return c.textContent ?? '';
  };
  const sendFrame = (sessions: object[], delegation: object): void => {
    act(() => {
      const s = latestFleetSocket();
      s.open();
      s.message({ type: 'fleet', sessions });
      s.message({ type: 'delegation', delegation });
    });
  };

  it('C48 (D-8782): a card whose session has an agent, a workflow, a worktree and an unowned tree draws the session row and nothing of them', () => {
    const store = makeLiveStore();
    renderFleet(<FleetScreen store={store} />);
    sendFrame([session({ id: 'coord-a', project: 'project-a', workdir: '/work/project-a', status: 'busy', bucket: 'working' })], frame({
      activities: [activity({ activityId: 'a-agent', displayName: 'map the tree' }),
        activity({ activityId: 'a-flow', sourceKind: 'workflow', displayName: 'nightly sweep' })],
      leases: [lease({ leaseId: 'l-1', sourceKind: 'raw' })],
      unowned: [unowned()],
    }));
    const list = document.querySelector<HTMLElement>('.fleet-list')!;
    // Positive controls: the frame was read (it marks the list measured) and the session row is drawn.
    expect(list.getAttribute('data-delegation')).toBe('measured');
    expect(cardText('project-a')).toContain('coord-a');
    expect(list.querySelectorAll('.proj-work')).toHaveLength(0);
    expect(list.querySelectorAll('.proj-group-toggle')).toHaveLength(0);
    const named = [...list.querySelectorAll('*')].flatMap((el) => [el.getAttribute('aria-label'), el.getAttribute('title')])
      .filter((x): x is string => x !== null);
    expect(`${list.textContent} ${named.join(' ')}`).not.toMatch(/map the tree|nightly sweep|not confirmed|worktree|Unowned work|agent-u1|Keep worktree|Not delegated/);
  });

  it('C48 (D-8782): an offline coordinator\'s work draws no group header and no row, and a frame of future words changes nothing', () => {
    const store = makeLiveStore();
    renderFleet(<FleetScreen store={store} />);
    sendFrame([session({ id: 'coord-a', project: 'project-a', workdir: '/work/project-a', status: 'busy', bucket: 'working' })], {
      asOf: '2026-10-26T10:10:00.000Z',
      activities: [
        { ...activity({ activityId: 'a-group', displayName: 'regroup' }), group: 'future-group', futureField: 1 },
        { ...activity({ activityId: 'a-words', displayName: 'reword' }), placement: 'future-placement', liveness: 'future-liveness' },
      ],
      leases: [
        { ...lease({ leaseId: 'l-raw', sourceKind: 'raw' }), group: 'future-group', liveness: 'future-liveness', workspace: 'future-workspace' },
        { ...lease({ leaseId: 'l-gone', parentId: 'coord-gone' }), group: 'offline-coordinator' },
      ],
      unowned: [{ ...unowned({ adminRecord: 'u-future' }), workspace: 'future-workspace' }],
    });
    const list = document.querySelector<HTMLElement>('.fleet-list')!;
    expect(cardText('project-a')).toContain('coord-a');
    expect(list.querySelectorAll('.proj-work')).toHaveLength(0);
    expect(list.textContent).not.toMatch(/Offline coordinator|Unowned work|regroup|reword|u-future|unrecognised|session not listed/);
  });

  it('C48 review 2864 F1 (D-8782): an activity whose session the list does not carry draws no foot group and no row, with or without the frame', () => {
    const store = makeLiveStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => {
      const s = latestFleetSocket();
      s.open();
      s.message({ type: 'fleet', sessions: [session({ id: 'coord-a', project: 'project-a', status: 'busy', bucket: 'working' })] });
      s.message({ type: 'delegation', delegation: frame({ activities: [
        activity({ activityId: 'a-gone', parentId: 'coord-gone', displayName: 'map the tree', liveness: 'stale' }),
        activity({ activityId: 'a-here', parentId: 'coord-a', displayName: 'read the plan' }),
      ] }) });
    });
    const list = document.querySelector<HTMLElement>('.fleet-list')!;
    // Positive controls: the frame was read, and the listed session's row is drawn.
    expect(list.getAttribute('data-delegation')).toBe('measured');
    expect(cardText('project-a')).toContain('coord-a');
    expect(within(list).queryByRole('button', { name: /session not listed/ })).toBeNull();
    expect(list.querySelectorAll('.proj-work, .proj-group-toggle, .fleet-unlisted')).toHaveLength(0);
    expect(list.textContent).not.toMatch(/map the tree|read the plan|coord-gone|not listed|not confirmed|stop not seen/);
    expect(list.hasAttribute('data-delegation-unplaced')).toBe(false);
    // Withdrawn, the list is marked unavailable and still draws nothing of them.
    act(() => latestFleetSocket().message({ type: 'delegation', delegation: null }));
    expect(list.getAttribute('data-delegation')).toBe('unavailable');
    expect(list.querySelectorAll('.proj-work, .proj-group-toggle, .fleet-unlisted')).toHaveLength(0);
  });

  const cardIn = (project: string): HTMLElement => {
    const c = [...document.querySelectorAll<HTMLElement>('.proj-card')].find((el) => el.querySelector('.proj-card-name')?.textContent === project);
    if (c === undefined) throw new Error(`no ${project} card`);
    return c;
  };
  const cellsOf = (root: Element): (string | null)[][] =>
    [...root.querySelectorAll('.proj-work')].map((r) => [...r.querySelectorAll('.proj-work-part')].map((p) => p.textContent));

  it('VIS-U3 (D-8782): an archived or released parent is still listed: its entries are no row on its card and no group', () => {
    const store = makeLiveStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => {
      const s = latestFleetSocket();
      s.open();
      s.message({ type: 'fleet', sessions: [
        session({ id: 'coord-a', project: 'project-a', workdir: '/work/project-a', status: 'busy', bucket: 'working' }),
        session({ id: 'coord-arch', project: 'project-a', workdir: '/work/project-a-old', name: 'old coordinator', archivedAt: Date.now() - 60 * MIN }),
        session({ id: 'w-rel', project: 'project-a', workspace: 'w-rel', workdir: '/work/project-a/.ws/w-rel', name: 'released worker',
          releasedFrom: { runId: 9, program: 'port-api', programTitle: null, claimedBy: 'coord-a', closedAt: Date.now() - MIN, child: true } }),
      ] });
      s.message({ type: 'delegation', delegation: frame({ activities: [
        activity({ activityId: 'a-arch', parentId: 'coord-arch', displayName: 'old work' }),
        activity({ activityId: 'a-rel', parentId: 'w-rel', displayName: 'released work' }),
      ] }) });
    });
    const list = document.querySelector<HTMLElement>('.fleet-list')!;
    expect(within(list).queryByRole('button', { name: /session not listed/ })).toBeNull();
    // D-8782: a listed parent's entries are no row on its card, so no offline group is drawn for them either; the session's own
    // details name them.
    expect(cardIn('project-a').textContent).not.toMatch(/Offline coordinator|old work|released work/);
    expect(cellsOf(cardIn('project-a'))).toEqual([]);
    expect(within(list).queryByRole('button', { name: /Offline coordinator/ })).toBeNull();
  });

  it('VIS-U4 (D-8782): an unchanged frame re-sent changes no word, and a parent that leaves the fleet takes its entries to no row of the list', () => {
    const store = makeLiveStore();
    renderFleet(<FleetScreen store={store} />);
    const coordA = session({ id: 'coord-a', project: 'project-a', workdir: '/work/project-a', status: 'busy', bucket: 'working' });
    const coordB = session({ id: 'coord-b', project: 'project-a', workdir: '/work/project-a-b', status: 'busy', bucket: 'working' });
    const w = frame({ activities: [
      activity({ activityId: 'a-gone', parentId: 'coord-gone', displayName: 'map the tree', liveness: 'stale' }),
      activity({ activityId: 'a-b', parentId: 'coord-b', displayName: 'read the plan' }),
    ] });
    act(() => {
      const s = latestFleetSocket();
      s.open();
      s.message({ type: 'fleet', sessions: [coordA, coordB] });
      s.message({ type: 'delegation', delegation: w });
    });
    const list = (): HTMLElement => document.querySelector<HTMLElement>('.fleet-list')!;
    const none = (): void => {
      expect(list().querySelectorAll('.proj-work, .proj-group-toggle, .fleet-unlisted')).toHaveLength(0);
      expect(list().textContent).not.toMatch(/map the tree|read the plan|session not listed/);
    };
    expect(list().getAttribute('data-delegation')).toBe('measured');
    none();
    const before = list().innerHTML;
    const banners = document.querySelectorAll('.banner, .halt-banner').length;
    act(() => latestFleetSocket().message({ type: 'delegation', delegation: w }));
    expect(list().innerHTML).toBe(before);
    expect(document.querySelectorAll('.banner, .halt-banner')).toHaveLength(banners);
    // coord-b leaves the fleet list: its entry is in no row of the list, and no region takes it.
    act(() => latestFleetSocket().message({ type: 'fleet', sessions: [coordA] }));
    expect(list().getAttribute('data-delegation')).toBe('measured');
    none();
  });
});

describe('the empty fleet and the first-run panel (effortless install wave 10)', () => {
  const setupWire = (everRan: boolean) => ({
    everRan, claude: 'open', project: 'open', session: 'open', claudeCommand: 'overlord setup --claude', signInArmed: false,
  });
  const stubSetup = (answer: () => Response): void => {
    vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
      if (String(url).includes('/api/setup')) return answer();
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    }));
  };
  const mountEmpty = (): void => {
    const store = createFleetStore({ makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket });
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [], roster: TEST_ROSTER }); });
  };
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('draws the panel, not "No sessions yet", while nothing has ever run', async () => {
    stubSetup(() => json(setupWire(false)));
    mountEmpty();
    expect(await screen.findByText('Overlord is installed.')).toBeInTheDocument();
    expect(screen.queryByText('No sessions yet')).toBeNull();
  });
  it('keeps "No sessions yet" once a session has run', async () => {
    stubSetup(() => json(setupWire(true)));
    mountEmpty();
    expect(await screen.findByText('No sessions yet')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
  });
  it('does not bring the panel back when the session that ran leaves the list', async () => {
    let ever = false;
    let reads = 0;
    stubSetup(() => { reads += 1; return json(setupWire(ever)); });
    const store = createFleetStore({ makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket });
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [], roster: TEST_ROSTER }); });
    expect(await screen.findByText('Overlord is installed.')).toBeInTheDocument();
    // A session appears (the person started one from the panel).
    act(() => { store.setState({ conn: 'open', sessions: [session({ id: 'first-one', project: 'project-a', workdir: '/work/project-a' })], roster: TEST_ROSTER }); });
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    await waitFor(() => expect(reads).toBeGreaterThanOrEqual(2));
    // The session leaves the list while the server now says a session has run.
    ever = true;
    const readsBefore = reads;
    act(() => { store.setState({ conn: 'open', sessions: [], roster: TEST_ROSTER }); });
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    await waitFor(() => expect(reads).toBeGreaterThan(readsBefore));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    expect(screen.getByText('No sessions yet')).toBeInTheDocument();
  });
  // Fix round 2 (the merge queue's browser run): an empty block drawn before the read settles was replaced by the panel under
  // a click on its New project door. While the read is in flight the list's loading cards stand instead, so whichever block
  // the answer decides is the first and only one drawn.
  it('draws the loading cards and no door while the first-run read is in flight, then one block with the New project door', async () => {
    let settle: (r: Response) => void = () => undefined;
    stubSetup(() => new Promise<Response>((done) => { settle = done; }) as unknown as Response);
    mountEmpty();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(3);
    expect(screen.queryByText('No sessions yet')).toBeNull();
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
    await act(async () => { settle(json(setupWire(false))); });
    expect(await screen.findByText('Overlord is installed.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New project' })).toBeInTheDocument();
    expect(screen.queryAllByRole('status', { name: 'Loading' })).toHaveLength(0);
  });
  it('reads an answer that is not the wire as unavailable: the plain block, with its New project door', async () => {
    stubSetup(() => json({}));
    mountEmpty();
    expect(await screen.findByText('No sessions yet')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    expect(screen.getByRole('button', { name: 'New project' })).toBeInTheDocument();
  });
  it.each([404, 500])('keeps "No sessions yet" when /api/setup answers %i', async (status) => {
    stubSetup(() => json({ error: 'x' }, status));
    mountEmpty();
    expect(await screen.findByText('No sessions yet')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Overlord is installed.')).toBeNull();
    expect(screen.getByText('No sessions yet')).toBeInTheDocument();
  });
});
