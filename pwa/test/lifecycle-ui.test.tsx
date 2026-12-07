// Task 10 — lifecycle UI: NewSessionSheet (account rows with their limits off
// GET /api/accounts — the one source for an account-level fact, see
// `useAccountUsage`; account+project selection arms a confirm that posts the
// exact body), SwapSheet (excludes the current wrapper, suggests the least
// loaded, posts the target through a QuickConfirm), the stop flow (QuickConfirm
// fires api.stop only on confirm), and the header overflow menu ("Change
// model" sends the /model command; the resulting picker rides the normal
// dialog stream). The overflow menu's "Change model"/"Change effort" now
// write the routing record through `api.route` (routing spec §5.3, slice 4,
// Task 5) rather than sending a slash command. The overflow menu itself is gone since desktop polish wave 232: the
// cases press the overview card's controls that took its acts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AccountUsage, FleetSession } from '../../shared/api';
import { fleetSession as baseSession, DEAD_LIFECYCLE } from './fleetFixture';
import { ToastHost } from '@overlord/ui';
import { api, ApiError } from '../src/lib/api';
import { createFleetStore, useFleetStore, type FleetStore } from '../src/stores/fleet';
import { createSessionStore } from '../src/stores/session';
import { NewSessionSheet } from '../src/fleet/NewSessionSheet';
import { SwapSheet } from '../src/fleet/SwapSheet';
import { pickableWrappers } from '../src/fleet/accountPicker';
import { SessionScreen } from '../src/screens/SessionScreen';
// W2 Task S2d: the session menu's items and the model/effort chips are command doors, run by the one layer
// `app.tsx` mounts above the screen; a case that drives them mounts it beside, as the app does.
import { CommandLayer } from '../src/command/CommandLayer';
import { TEST_ROSTER } from './rosterFixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/'); // a case navigates; the location must not leak into the next
  // The pickers read the APP-WIDE fleet store's accounts answer (C8, D-6440), whatever `fleet` store a case hands them.
  useFleetStore.setState({ usage: null, projected: undefined, roster: [] });
});

// — fixtures —

const MIN = 60_000;

const fakeSocket = (): WebSocket =>
  ({
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    close(): void {},
  }) as unknown as WebSocket;

const fleetSession = (patch: Partial<FleetSession> = {}): FleetSession =>
  baseSession({
    id: 'claude:ProjectC',
    // An ACCOUNT ID, not a path. `assembleFleet` writes `r.home ?? idHomeWrapper(...)`
    // (server/src/fleet.ts) and every reader treats it as a wrapper id — SwapSheet
    // now turns it into an account LABEL, which a `/home/u` here would have
    // rendered verbatim into the sheet copy. A fixture that encodes the wrong
    // assumption reads as coverage while measuring nothing. (The shared fixture's
    // own default is `'claude'` for the same reason; this restates it because
    // this file is where the mistake was made.)
    home: 'claude',
    project: 'ProjectC',
    workdir: '/root/projects/ProjectC',
    statusUpdatedAt: Date.now() - 2 * MIN,
    limits: { five: 62, seven: 71 },
    ...patch,
  });

/** Fleet store seeded with two live sessions: claude (62/71) and claude9
 *  (8/22, the least loaded); claude-acme and gpt have no live session. */
const makeFleet = (): FleetStore => {
  const store = createFleetStore({ makeSocket: fakeSocket });
  act(() => {
    store.setState({
      conn: 'open',
      roster: TEST_ROSTER,
      sessions: [
        fleetSession(),
        fleetSession({
          id: 'claude9:project-f',
          wrapper: 'claude9',
          project: 'project-f',
          workdir: '/root/projects/project-f',
          statusUpdatedAt: Date.now() - 30 * MIN,
          limits: { five: 8, seven: 22 },
        }),
      ],
    });
  });
  return store;
};

/** Fleet store seeded with exactly the given sessions — for SwapSheet cases
 *  that need a specific (or empty) fleet rather than makeFleet()'s fixed pair. */
const storeWith = (sessions: FleetSession[]): FleetStore => {
  const store = createFleetStore({ makeSocket: fakeSocket });
  act(() => { store.setState({ conn: 'open', sessions, roster: TEST_ROSTER }); });
  return store;
};

const acct = (over: Partial<AccountUsage>): AccountUsage => ({
  wrapper: 'claude', five: 0, seven: 0, ts: null,
  fiveResetAt: null, sevenResetAt: null,
  fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false, ...over,
});

/** Puts what GET /api/accounts answered into the app-wide fleet store — the one reader of the route (C8, D-6440),
 *  and the ONLY source either picker reads an account's numbers or eligibility from (`useAccountUsage`). */
const stubAccounts = (accounts: AccountUsage[]): void => {
  act(() => {
    useFleetStore.setState({
      usage: accounts,
      projected: { wrapper: 'claude', score: 0 },
      // Carried on the wire since Stage 2a; unread here until Task 7.
      roster: [],
    });
  });
};

const PROJECTS = {
  roots: ['/root/projects'],
  projects: [
    { name: 'project-e', workdir: '/root/projects/project-e' },
    { name: 'project-f', workdir: '/root/projects/project-f' },
    { name: 'ProjectC', workdir: '/root/projects/ProjectC' },
  ],
};

// — NewSessionSheet —

describe('NewSessionSheet', () => {
  // WAS "…and the fleet-store limits". The gauges no longer come off the live
  // fleet frame: `FleetSession.limits` is `{five, seven}` with no provenance,
  // and this sheet was already reading `GET /api/accounts`, which carries the
  // same numbers PLUS the rollover flags that say whether a `0` was measured or
  // merely inferred. One source per fact — see `useAccountUsage`.
  it('renders all five account rows with labels and the polled account limits', async () => {
    stubAccounts([
      acct({ wrapper: 'claude', five: 62, seven: 71 }),
      acct({ wrapper: 'claude9', five: 8, seven: 22 }),
    ]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);

    for (const label of ['team·max', 'team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    // The polled rows ride the accounts they were measured for…
    expect(await screen.findByText('62%')).toBeInTheDocument();
    expect(screen.getByText('71%')).toBeInTheDocument();
    expect(screen.getByText('8%')).toBeInTheDocument();
    expect(screen.getByText('22%')).toBeInTheDocument();
    // …and the accounts telemetry has never mentioned say so instead of faking
    // a gauge. `readLimits` builds a row per `~/.cc-limits/*.json` plus any
    // markered lane and nothing else, so an account that has never run has no
    // row at all — exactly the state this renders.
    expect(screen.getAllByText(/limits unknown/)).toHaveLength(3);
  });

  it('selecting account + project arms the confirm, which posts the exact body', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    const create = vi.spyOn(api, 'createSession').mockResolvedValue(undefined);
    const onClose = vi.fn();
    const fleet = makeFleet();
    render(
      <>
        <NewSessionSheet open onClose={onClose} fleet={fleet} />
        <ToastHost />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));

    // Step 2: the project list arrives; the confirm sits disarmed until a
    // project is chosen.
    const projRow = await screen.findByRole('button', { name: /ProjectC/ });
    expect(screen.getByRole('button', { name: /Choose a project/i })).toBeDisabled();

    fireEvent.click(projRow);
    const confirm = screen.getByRole('button', { name: 'Start ProjectC on team·alt' });
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);
    expect(create).toHaveBeenCalledWith({
      wrapper: 'claude9',
      project: 'ProjectC',
      workdir: '/root/projects/ProjectC',
    });
    // The create answers no id: the sheet closes once the fleet frame lists the new main checkout.
    act(() => {
      fleet.setState({
        sessions: [...fleet.getState().sessions, fleetSession({
          id: 'claude9:ProjectC', wrapper: 'claude9', project: 'ProjectC', workdir: '/root/projects/ProjectC',
        })],
      });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('orders registry projects first, most recently active on top', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    const { container } = render(
      <NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
    await screen.findByRole('button', { name: /ProjectC/ });

    const names = [...container.ownerDocument.querySelectorAll('.proj-name')].map(
      (el) => el.textContent,
    );
    // ProjectC (active 2m ago) → project-f (30m) → project-e (unregistered).
    expect(names).toEqual(['ProjectC', 'project-f', 'project-e']);
  });

  it('a failed start stays open and toasts the ccd stderr', async () => {
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    vi.spyOn(api, 'createSession').mockRejectedValue(
      new ApiError(502, { ok: false, stderr: 'ccd: no such wrapper' }),
    );
    const onClose = vi.fn();
    render(
      <>
        <NewSessionSheet open onClose={onClose} fleet={makeFleet()} />
        <ToastHost />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
    fireEvent.click(await screen.findByRole('button', { name: /ProjectC/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start ProjectC on team·alt' }));

    expect(await screen.findByText(/no such wrapper/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('excludes a disabled account from the new-session picker', async () => {
    // The same bug shape as SwapSheet, one layer up: a kill-switched lane
    // cannot start a session either, so offering it here is just as broken.
    stubAccounts([acct({ wrapper: 'claude' }), acct({ wrapper: 'gpt', disabled: true })]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);

    expect(await screen.findByRole('button', { name: /team·alt/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /gpt/i })).not.toBeInTheDocument();
  });
});

// STEP 1 ANSWERS THE ELIGIBILITY RULING THE SAME WAY THE SWAP PICKER DOES, and
// that is a decision this suite states rather than an accident of the two
// sheets sharing `AccountRow`. A swap is the RESCUE of a wedged session; this
// starts a brand-new one, so "a rescue must always have a destination" does not
// reach it directly. It reaches it by the fleet-side twin: `ws-add` is what
// this sheet is a phone-shaped copy of, and `_ws_least_loaded` grew a
// condemned-lane fallback tier ("letting it empty this function would let one
// bad probe run wedge every `ws-add` on the box"), which `projectHome` mirrors.
// Both of those are AUTOMATIC placement — the stricter setting — so a human
// choosing on purpose cannot be the one barred. The full case is on
// NewSessionSheet.tsx at the seam; these are the states it claims.
describe('NewSessionSheet step 1 — the same eligibility ruling as the swap picker', () => {
  it('offers and MARKS an auth-dead lane, and never lets it be suggested', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('sign-in expired on the fleet host'));
    expect(row).toHaveAttribute('data-disabled', 'true');
    // NewSessionSheet never passes `suggested`, so the tag is absent for a
    // different reason than in SwapSheet — assert the pick instead, which is
    // the fact this sheet actually owns.
    fireEvent.click(row);
    expect(await screen.findByText(/on team·alt — change/)).toBeInTheDocument();
  });

  it('ALL-CONDEMNED still offers every lane — one bad probe run cannot wedge a new session', async () => {
    stubAccounts([
      acct({ wrapper: 'claude', authDead: true }),
      acct({ wrapper: 'claude9', authDead: true }),
      acct({ wrapper: 'claude-acme', authDead: true }),
      acct({ wrapper: 'gpt', authDead: true }),
      acct({ wrapper: 'claude-lab0', authDead: true }),
    ]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);
    await waitFor(() =>
      expect(screen.getAllByText('sign-in expired on the fleet host')).toHaveLength(5));
    for (const label of ['team·max', 'team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(screen.queryByText(/switched off on the fleet host/)).not.toBeInTheDocument();
  });

  it('an operator kill switch still removes the lane here too', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', disabled: true }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /team·alt/ })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /team·b/ })).toBeInTheDocument();
  });

  it('says WHY it is empty when every lane is switched off — never a silent list', async () => {
    // The wedge in its remaining reachable form. The old sheet rendered a bare
    // `<div className="acct-list">` under "Pick the account it runs on".
    stubAccounts([
      acct({ wrapper: 'claude', disabled: true }),
      acct({ wrapper: 'claude9', disabled: true }),
      acct({ wrapper: 'claude-acme', disabled: true }),
      acct({ wrapper: 'gpt', disabled: true }),
      acct({ wrapper: 'claude-lab0', disabled: true }),
    ]);
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    render(<NewSessionSheet open onClose={vi.fn()} fleet={makeFleet()} />);
    expect(await screen.findByText(
      'Every account is switched off on the fleet host — turn one back on from Accounts.',
    )).toBeInTheDocument();
    for (const label of ['team·max', 'team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.queryByRole('button', { name: new RegExp(label) })).not.toBeInTheDocument();
    }
  });
});

describe('NewSessionSheet — a five-minute wait says so', () => {
  /** The sheet, open, with `api.createSession` HANGING — the state the operator is
   *  in for up to five minutes after Task 108 raises the `start`/`enable` budgets.
   *  The promise never settles ON PURPOSE: a resolved stub would unmount the
   *  waiting state before the timer under test could reach it.
   *
   *  Everything is driven with `act(async () => {})` flushes rather than
   *  `findBy*`: this describe runs under fake timers in one of its two tests, and
   *  testing-library's `waitFor` polls on a timer, so a `findBy*` here would be
   *  waiting for a clock nobody is advancing. Both stubbed fetches resolve as
   *  microtasks, which a bare async `act` drains. */
  const renderNewSessionSheetMidStart = (
    createSession: () => Promise<never> = () => new Promise<never>(() => {}),
  ): {
    start: () => Promise<void>;
    clickStart: () => Promise<void>;
    rerender: (open: boolean) => void;
  } => {
    stubAccounts([]);                       // the store's /api/accounts answer, empty
    vi.spyOn(api, 'projects').mockResolvedValue(PROJECTS);
    vi.spyOn(api, 'createSession').mockImplementation(createSession);
    const fleet = makeFleet();
    const view = render(<NewSessionSheet open onClose={() => {}} fleet={fleet} />);
    // The confirm button ONLY — the account and project are already chosen, so
    // this is what a RETRY looks like after a failed start left the sheet open.
    const clickStart = async () => {
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: 'Start ProjectC on team·alt' }),
        );
      });
    };
    return {
      clickStart,
      start: async () => {
        await act(async () => {});          // the project list lands
        fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
        await act(async () => {});
        fireEvent.click(screen.getByRole('button', { name: /ProjectC/ }));
        await clickStart();
      },
      // `open` is the ONE prop the close-reset effect keys on
      // (`if (open) return; … setStarting(false);`), so the helper varies exactly
      // that and nothing else.
      rerender: (open: boolean) =>
        view.rerender(<NewSessionSheet open={open} onClose={() => {}} fleet={fleet} />),
    };
  };

  it('after ~20s the button stops claiming a quick start', async () => {
    // §1.4's budgets raise `start`/`enable` from a flat 90 s to 300 s, so this
    // sheet can now sit for FIVE MINUTES where it used to fail at ninety seconds.
    // `api.createSession` is awaited behind a disabled button with no progress and
    // no cancel; the MINIMUM is that the label says what is happening.
    vi.useFakeTimers();
    try {
      const { start } = renderNewSessionSheetMidStart();   // never-resolving createSession
      await start();
      expect(screen.getByRole('button', { name: /Starting…/ })).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(screen.getByRole('button', { name: /Still starting/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a RETRY after a failed start opens on the quick label again, not mid-sentence', async () => {
    // THE ONE PATH ON WHICH THE SLOW-LABEL RESET IS OBSERVABLE AT ALL, and the
    // reason the closing test below cannot stand in for it: `Sheet` renders
    // through vaul's `Drawer.Portal`, which UNMOUNTS its content at
    // `open={false}` — so a query for the label after a close is null whatever
    // `slow` holds, and deleting BOTH `setSlow(false)` calls leaves that test
    // green (measured). A FAILED start leaves the sheet OPEN with `starting`
    // back to false, which is the transition the clock effect's own
    // `if (!starting) { setSlow(false); … }` arm exists for: without it the
    // very next Start inherits the first attempt's expired clock and greets the
    // operator with "Still starting" before the request has left the browser.
    vi.useFakeTimers();
    try {
      let reject!: (e: unknown) => void;
      const { start, clickStart } = renderNewSessionSheetMidStart(
        () => new Promise<never>((_resolve, rej) => { reject = rej; }),
      );
      await start();
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(screen.getByRole('button', { name: /Still starting/ })).toBeInTheDocument();

      // ccd refuses; the sheet stays open, the button becomes pressable again.
      await act(async () => {
        reject(new ApiError(502, { ok: false, stderr: 'ccd: no such wrapper' }));
      });
      await clickStart();
      expect(screen.getByRole('button', { name: /Starting…/ })).toBeInTheDocument();
      expect(screen.queryByText(/Still starting/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders nothing at all once the sheet is closed', async () => {
    // Deliberately NOT titled as a reset test: this pins the PORTAL, not
    // `setSlow(false)`. It is kept because "a closed sheet leaves no slow label
    // on screen" is the property the operator actually sees, but the reset
    // itself is pinned by the retry test above — see its comment.
    vi.useFakeTimers();
    try {
      const { start, rerender } = renderNewSessionSheetMidStart();
      await start();
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(screen.getByRole('button', { name: /Still starting/ })).toBeInTheDocument();
      act(() => { rerender(false); });
      expect(screen.queryByText(/Still starting/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

// — SwapSheet —

describe('SwapSheet', () => {
  it('lists only the other accounts and marks the least loaded as suggested', async () => {
    // The numbers come off `GET /api/accounts`, not the fleet frame — that is
    // the only source that says whether a `0` was measured or inferred.
    stubAccounts([
      acct({ wrapper: 'claude', five: 62, seven: 71 }),
      acct({ wrapper: 'claude9', five: 8, seven: 22 }),
    ]);
    render(
      <SwapSheet session={fleetSession()} open onClose={vi.fn()} fleet={makeFleet()} />,
    );

    // The current account never appears as a move target.
    expect(screen.queryByText('team·max')).not.toBeInTheDocument();
    for (const label of ['team·alt', 'team·b', 'gpt']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    // claude9 (8/22) is the least loaded of the accounts with measured limits.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('suggested'));
  });

  it('confirming the move posts the target wrapper', async () => {
    const swap = vi.spyOn(api, 'swap').mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <>
        <SwapSheet session={fleetSession()} open onClose={onClose} fleet={makeFleet()} />
        <ToastHost />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
    // W3 §3.4 extended this sentence: the restart is still the headline, and
    // the move's TEMPORARINESS is now stated at the moment of commitment.
    expect(
      screen.getByText(
        'The session restarts under team·alt. Anyone attached is briefly disconnected. ' +
        'This is temporary — ccrc moves it back to team·max once team·max has room.',
      ),
    ).toBeInTheDocument();
    // Nothing fires until the consequence sentence is confirmed.
    expect(swap).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(swap).toHaveBeenCalledWith('claude:ProjectC', 'claude9');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // ADJUDICATION, cross-lane seam round. The ui-tsx lane reported this exact
    // path as leaving a stale confirm on screen ("`move()` calls the sheet's
    // `onClose` and never clears `target`") and proposed `setTarget(null)` in
    // `move()`. It does NOT: `QuickConfirm`'s confirm button runs
    // `onConfirm(); onClose();`, and this sheet's `onClose` for it is
    // `setTarget(null)`. Recorded here so the claim cannot be re-raised from
    // the same reading — the confirm is gone after a confirmed move, and it
    // was gone before this round too.
    expect(screen.queryByText(/The session restarts under/)).not.toBeInTheDocument();
  });

  // ...but the CLASS is real, by a different trigger, and it is reachable.
  //
  // The QuickConfirm is a SIBLING of SwapSheet's outer `Sheet`, not a child, so
  // closing the sheet does not close it. `SessionActionsSheet`'s reset-on-close
  // effect sets `swapOpen = false` whenever the actions sheet is dismissed, and
  // FleetScreen keeps both mounted across that close (its findings 2 and 3) —
  // so the confirm outlives the sheet that raised it, and `move()` closes over
  // whatever `session` is CURRENT when it finally runs.
  describe('the confirm does not outlive the sheet that raised it', () => {
    const A = fleetSession();
    const B = fleetSession({ id: 'claude:other', project: 'other' });

    it('drops a pending confirm when the sheet is closed from outside', () => {
      const fleet = makeFleet();
      const { rerender } = render(
        <>
          <SwapSheet session={A} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
      expect(screen.getByText(/The session restarts under team·alt/)).toBeInTheDocument();
      // The parent closes the sheet while the confirm is up — what the actions
      // sheet's own reset-on-close effect does on every dismissal.
      rerender(
        <>
          <SwapSheet session={A} open={false} onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      expect(screen.queryByText(/The session restarts under/)).not.toBeInTheDocument();
    });

    it('never shows one session’s pending confirm over another session', () => {
      // The consequence, and the reason this is worth a fix rather than a note:
      // `move()` reads the CURRENT `session`, so a confirm raised while
      // browsing A and tapped after switching to B moves B to the account
      // chosen for A. Nothing on screen would say so — the title still names
      // the account, which is the same in both readings.
      const swap = vi.spyOn(api, 'swap').mockResolvedValue(undefined);
      const fleet = makeFleet();
      const { rerender } = render(
        <>
          <SwapSheet session={A} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
      rerender(
        <>
          <SwapSheet session={A} open={false} onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      rerender(
        <>
          <SwapSheet session={B} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      expect(screen.queryByText(/The session restarts under/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Move' })).not.toBeInTheDocument();
      expect(swap).not.toHaveBeenCalled();
    });

    it('drops a pending confirm when the TARGET SESSION changes under it, without closing', () => {
      // Keyed on `session.id` as well as `open`, and this is the fixture that
      // makes that dependency load-bearing rather than decorative: with `[open]`
      // alone every other test here still passes.
      //
      // DISCLOSED: no app path drives this today. Both call sites are modal —
      // `SessionActionsSheet` cannot have its `session` swapped while it is
      // open, and `SessionScreen` is keyed by session id and remounts. So this
      // pins the COMPONENT's contract ("this state belongs to this target"),
      // not a reachable bug. Kept for the reason `_ws_clip_manifest`'s `sort -z`
      // is kept: a property this design depends on must not rest on a caller's
      // current shape merely because today's callers happen to make it hold.
      const fleet = makeFleet();
      const { rerender } = render(
        <>
          <SwapSheet session={A} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
      expect(screen.getByText(/The session restarts under team·alt/)).toBeInTheDocument();
      rerender(
        <>
          <SwapSheet session={B} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      expect(screen.queryByText(/The session restarts under/)).not.toBeInTheDocument();
    });

    it('still arms a confirm normally after the reset — the guard is not a mute', () => {
      // A reset that fired too eagerly would make the sheet unusable rather
      // than safe, and every assertion above would still pass.
      const fleet = makeFleet();
      const { rerender } = render(
        <>
          <SwapSheet session={A} open={false} onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      rerender(
        <>
          <SwapSheet session={A} open onClose={() => {}} fleet={fleet} />
          <ToastHost />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
      expect(screen.getByText(/The session restarts under team·alt/)).toBeInTheDocument();
    });
  });

  // Fix round 3, verifier P7 — the eleventh instance of the measurement
  // forgery class, adjudicated REAL and closed here. `AccountLimits.five` /
  // `.seven` are `number | null`, null meaning THE WINDOW WAS NOT READ, and
  // the ranking scored them `?? 0`. `{five: null, seven: null}` is producible,
  // not hypothetical: `readLimits` writes exactly that for an account whose
  // limits file is missing or unparseable (server/src/limits.ts) and
  // `server/src/fleet.ts` passes it through as a NON-null `limits` object, so
  // the unreadable account scored 0% and was recommended as the emptiest pool
  // — while its own gauges rendered '—'.
  it('never suggests an account whose limits were not read — an unread window is not 0%', async () => {
    stubAccounts([
      acct({ wrapper: 'claude', five: 62, seven: 71 }),   // the current account: excluded as a target
      acct({ wrapper: 'claude9', five: 8, seven: 22 }),
      // The whole limits file failed to read: both windows unknown.
      acct({ wrapper: 'claude-acme', five: null, seven: null }),
    ]);
    render(<SwapSheet session={fleetSession()} open onClose={vi.fn()} fleet={storeWith([])} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·b/ })).not.toHaveTextContent('suggested');
    // And it still says so where the reader can see it, rather than 0%.
    expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('—');
  });

  it('never suggests on a HALF-read account either — max() of one known window is a lower bound', async () => {
    // `{five: 3, seven: null}` scored 3 under `?? 0` and beat a measured 8,
    // while its unread 7-day window could have been at 99. The score is a
    // maximum; one window cannot produce it.
    stubAccounts([
      acct({ wrapper: 'claude', five: 62, seven: 71 }),
      acct({ wrapper: 'claude9', five: 8, seven: 22 }),
      acct({ wrapper: 'claude-acme', five: 3, seven: null }),
    ]);
    render(<SwapSheet session={fleetSession()} open onClose={vi.fn()} fleet={storeWith([])} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·b/ })).not.toHaveTextContent('suggested');
  });

  it('suggests nobody at all when no account has both windows read', async () => {
    stubAccounts([
      acct({ wrapper: 'claude', five: 62, seven: 71 }),
      acct({ wrapper: 'claude9', five: null, seven: null }),
      // claude-acme has no row at all — telemetry has never mentioned it.
    ]);
    render(<SwapSheet session={fleetSession()} open onClose={vi.fn()} fleet={storeWith([])} />);
    // Wait for the poll to land before asserting an ABSENCE, or this passes
    // against the pre-poll state and measures nothing. claude9's row is the
    // sentinel: it has a ROW with both windows unread, so it renders two `—`
    // gauges, which no row renders before the poll arrives (they all say
    // "limits unknown" until then).
    expect(await screen.findAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('suggested')).not.toBeInTheDocument();
    // Every target is still offered and still tappable — not scoring is not
    // hiding.
    for (const label of ['team·alt', 'team·b', 'gpt']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it('excludes a disabled account from the swap picker', () => {
    // The bug a display-only fix leaves behind: the strip stops showing gpt
    // while the picker still offers it as a swap target.
    expect(pickableWrappers(TEST_ROSTER, [], ['gpt'])).not.toContain('gpt');
  });

  it('keeps every account when none is disabled', () => {
    expect(pickableWrappers(TEST_ROSTER, [], [])).toEqual(['claude', 'claude9', 'claude-acme', 'gpt', 'claude-lab0']);
  });

  it('does not offer a disabled account in the rendered picker', async () => {
    stubAccounts([acct({ wrapper: 'claude' }), acct({ wrapper: 'gpt', disabled: true })]);
    render(<SwapSheet session={{ id: 'demo', wrapper: 'claude', project: 'demo', home: 'claude' }}
                      open onClose={() => {}} fleet={storeWith([])} />);
    expect(await screen.findByText('team·alt')).toBeInTheDocument();  // picker rendered
    expect(screen.queryByText('gpt')).not.toBeInTheDocument();
  });

  it('does not poll /api/accounts while the sheet is closed', () => {
    // SwapSheet mounts unconditionally from both its callers (open only
    // toggles the inner vaul Sheet). Since C8 (D-6440) it never polls at all —
    // the fleet store is the one reader of the route — so a closed sheet asks
    // for nothing, even with an answer sitting in the store.
    stubAccounts([acct({ wrapper: 'claude' }), acct({ wrapper: 'gpt', disabled: true })]);
    const accounts = vi.spyOn(api, 'accounts').mockRejectedValue(new Error('the sheet must not call the route'));
    render(<SwapSheet session={{ id: 'demo', wrapper: 'claude', project: 'demo', home: 'claude' }}
                      open={false} onClose={() => {}} fleet={storeWith([])} />);
    expect(accounts).not.toHaveBeenCalled();
  });
});

// — the session's acts (change model / move account / archive): the header's overflow menu until desktop polish wave 232,
// the overview card's controls since —

describe('SessionScreen: the session\'s acts on the overview card', () => {
  const makeStores = () => {
    const store = createSessionStore('claude:ProjectC', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = makeFleet();
    return { store, fleet };
  };

  const renderScreen = () => {
    const { store, fleet } = makeStores();
    render(
      <>
        <CommandLayer openNewSession={() => {}} />
        <SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />
        <ToastHost />
      </>,
    );
    act(() => {
      store.setState({ uuid: 'u1', status: 'idle' });
    });
    return { store, fleet };
  };

  /** The ⋯ menu is gone (desktop polish wave 232): each act is a control of the overview card (the model and effort
   *  chips of its Session section, the closing rows of its Overview section), a sheet below the desk, opened by its
   *  handle. Pressed by selector: an open sheet hides the rest of the page from the role queries. */
  const press = (command: string): void => {
    if (document.querySelector(`[role="dialog"] [data-command="${command}"]`) === null) {
      fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
    }
    fireEvent.click(document.querySelector<HTMLElement>(`[role="dialog"] [data-command="${command}"]`)!);
  };

  // Routing spec 2026-09-14 §5.3, slice 4, Task 5: a picker tap no longer
  // sends a slash command — it writes the routing record through
  // `api.route` and ccd types it into the pane.
  it('"Change model" opens the chooser; picking a model writes the routing record', () => {
    const route = vi.spyOn(api, 'route').mockResolvedValue(undefined);
    const prompt = vi.spyOn(api, 'prompt').mockResolvedValue(undefined);
    renderScreen();

    press('session-model');
    // The chooser is open now — tap a model row.
    fireEvent.click(screen.getByRole('button', { name: /Opus class/ }));
    expect(route).toHaveBeenCalledWith('claude:ProjectC', 'class', 'opus');
    expect(prompt).not.toHaveBeenCalled();
  });

  it('"Change effort" opens the chooser; picking a level writes the routing record', () => {
    const route = vi.spyOn(api, 'route').mockResolvedValue(undefined);
    const prompt = vi.spyOn(api, 'prompt').mockResolvedValue(undefined);
    renderScreen();

    press('session-effort');
    fireEvent.click(screen.getByRole('button', { name: /^Ultracode/ }));
    expect(route).toHaveBeenCalledWith('claude:ProjectC', 'effort', 'ultracode');
    expect(prompt).not.toHaveBeenCalled();
  });

  it('"Move to another account" opens the swap sheet for this session', () => {
    renderScreen();

    press('session-swap');
    // The swap sheet lists target accounts, current excluded.
    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /team·max/ })).not.toBeInTheDocument();
  });

  // Workspace lifecycle §5.2: the header's "Stop session" is now "Archive", one feature for both kinds of row — the
  // confirm reads by case, and the header never stops a session on its own any more.
  it('archive asks for confirmation in the case\'s words and fires api.archive only on confirm — never api.stop', async () => {
    const archive = vi.spyOn(api, 'archive').mockResolvedValue(null);
    const stop = vi.spyOn(api, 'stop').mockResolvedValue(null);
    renderScreen();

    // Cancel path: the sheet closes without archiving anything.
    press('session-archive');
    expect(screen.getByText(
      'It goes offline and folds into Archived. Restore starts it again. It is never deleted.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(archive).not.toHaveBeenCalled();

    // Confirm path.
    press('session-archive');
    // The archive confirm is the danger variant now (D-5099); its hook class follows (D-5449).
    fireEvent.click(document.querySelector('.sheet-footer .btn-danger')!);
    await waitFor(() => expect(archive).toHaveBeenCalledWith(fleetSession().id, {}));
    expect(stop).not.toHaveBeenCalled();
  });

  it.each([
    ['a stopped main checkout is ENSURED — the stop stamp clears and its own registry fields respawn it', 'ensure',
      { status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead', stoppedBy: { at: Date.now() - MIN, surface: 'pwa' } }],
    ['an archived workspace is RESTORED', 'restore',
      { workspace: 'quiet-basin', status: 'dead', lifecycle: DEAD_LIFECYCLE, archivedAt: 1785300000, bucket: 'archived', bucketSince: 1785300000_000 }],
  ] as const)('Restore on the card of a session already put away: %s', async (_label, verb, patch) => {
    const ensure = vi.spyOn(api, 'ensure').mockResolvedValue(undefined);
    const restore = vi.spyOn(api, 'restore').mockResolvedValue(undefined);
    const { fleet } = renderScreen();
    act(() => { fleet.setState({ sessions: [fleetSession(patch as Partial<FleetSession>)] }); });
    press('session-restore');
    expect(document.querySelector('[data-command="session-archive"]')).toBeNull();
    const [called, other] = verb === 'ensure' ? [ensure, restore] : [restore, ensure];
    await waitFor(() => expect(called).toHaveBeenCalledWith(fleetSession().id));
    expect(other).not.toHaveBeenCalled();
  });
});
