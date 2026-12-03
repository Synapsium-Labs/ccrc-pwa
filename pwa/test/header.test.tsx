// Task 8 — SessionHeader (stop keycap gated on busy, live-name fallback),
// the screen-level api.interrupt wiring (incl. the 409 not-busy toast), and
// the visualViewport keyboard-inset hook.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FleetSession } from '../../shared/api';
import { fleetSession as baseSession, hibernatedSession, DEAD_LIFECYCLE } from './fleetFixture';
import { withRunBinding } from './runBindingFixture';
import { Sheet, ToastHost } from '@overlord/ui';
import { api, ApiError } from '../src/lib/api';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';
import { SessionScreen, chatPulsing, useKeyboardInsets } from '../src/screens/SessionScreen';
// W2 Task S2d: the ⋯ menu's items and the header's doors are command doors, run by the one layer `app.tsx` mounts above the
// screen; a case that drives them through `SessionScreen` mounts it beside, as the app does.
import { CommandLayer } from '../src/command/CommandLayer';
import { createFleetStore } from '../src/stores/fleet';
import { createSessionStore } from '../src/stores/session';
import { TEST_ROSTER } from './rosterFixture';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { labelInName, namesWithoutTheirLabel, shownText } from './labelInName';
import { PrKeycap } from '../src/session/PrKeycap';
import { DOOR_EVENT } from '../src/command/door';

/** Run `session-pr` as the overview card's PR section's door does (a door event the one `CommandLayer` runs): the header
 *  has no PR door since desktop polish wave 229. */
const runPrDoor = (): void => {
  act(() => { window.dispatchEvent(new CustomEvent(DOOR_EVENT, { detail: 'session-pr' })); });
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'visualViewport');
});

// (pointer: fine) stub — the one predicate behind both Enter-sends (Composer)
// and the esc keycap's touch-only visibility here. Unstubbed, setup.ts's
// matchMedia shim already answers `false` (touch/coarse).
const stubPointer = (fine: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('pointer: fine') ? fine : false,
    media: q, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, onchange: null,
    dispatchEvent: () => false,
  }));
};

// — fixtures —

const fakeSocket = (): WebSocket =>
  ({
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    close(): void {},
  }) as unknown as WebSocket;

/** A real workspace session id — ccd builds them as `$project-$slug`
 *  (ccd:738) and validates them against `^[A-Za-z0-9._-]+$` on every verb
 *  that takes one. The reap tests below use it for the session, the audit
 *  fixture and the URL alike, because that is the only combination the
 *  server can actually serve (fix round 3, verifier P4). */
const WS_ID = 'ProjectC-quiet-basin';

const fleetSession = (patch: Partial<FleetSession> = {}): FleetSession => (baseSession({ id: 'claude:ProjectC', home: '/home/u', project: 'ProjectC', workdir: '/root/projects/ProjectC', ...patch }));

/** Full HeaderHostProps with no-op callbacks — build it, don't render it,
 *  so tests that need to compose SessionHeader alongside sibling elements
 *  (the Escape-while-typing case) can render for themselves. */
const props = (over: Partial<HeaderHostProps> = {}): HeaderHostProps => ({
  session: fleetSession(),
  status: 'idle',
  statusUpdatedAt: null,
  onInterrupt: vi.fn(),
  onOpenTerminal: vi.fn(),
  onBack: vi.fn(),
  onChangeModel: vi.fn(),
  onChangeEffort: vi.fn(),
  onMoveAccount: vi.fn(),
  onArchive: vi.fn(),
  onRestore: vi.fn(),
  onOpenHistory: vi.fn(),
  onReapWorkspace: vi.fn(),
  roster: TEST_ROSTER,
  ...over,
});

const renderHeader = (over: Partial<HeaderHostProps> = {}): HeaderHostProps => {
  const p = props(over);
  render(<SessionHeaderHost {...p} />);
  return p;
};

/** Open the overview card from the foot handle (the matchMedia shim answers a phone, so the card is the sheet): since wave D
 *  the session's facts other than the title and the status are the card's. Needs a `CommandLayer` mounted, as the app's. */
const openOverview = (): void => {
  const handle = document.querySelector<HTMLElement>('.chat .overview-handle');
  expect(handle, 'the foot handle').not.toBeNull();
  act(() => { fireEvent.click(handle!); });
  expect(screen.getByRole('dialog', { name: 'Overview' })).toBeInTheDocument();
};

// — SessionHeader —

describe('SessionHeader', () => {
  it('keeps the stop keycap disabled while idle', () => {
    const props = renderHeader();
    const stop = screen.getByRole('button', { name: 'Esc (Stop)' });
    expect(stop).toBeDisabled();
    fireEvent.click(stop);
    expect(props.onInterrupt).not.toHaveBeenCalled();
  });

  // LABEL IN NAME (WCAG 2.5.3, D-8383): no story renders the session header, so
  // the stop cap is measured here. It shows `esc`, so its name leads with it.
  it('the stop keycap\'s name leads with the "esc" it shows (label in name, D-8383)', () => {
    renderHeader({ status: 'busy', session: fleetSession({ status: 'busy', bucket: 'working' }) });
    const stop = screen.getByRole('button', { name: 'Esc (Stop)' });
    expect(shownText(stop)).toBe('esc');
    expect(labelInName(shownText(stop), stop.getAttribute('aria-label')!)).toBe(true);
    expect(namesWithoutTheirLabel(document.querySelector('.chat-head')!)).toEqual([]);
  });

  it('enables the stop keycap while busy and fires onInterrupt', () => {
    const props = renderHeader({
      status: 'busy',
      session: fleetSession({ status: 'busy', bucket: 'working' }),
    });
    const stop = screen.getByRole('button', { name: 'Esc (Stop)' });
    expect(stop).toBeEnabled();
    fireEvent.click(stop);
    expect(props.onInterrupt).toHaveBeenCalledOnce();
    // D-5237: the keycap names itself as the interrupt's source.
    expect(props.onInterrupt).toHaveBeenCalledWith('keycap');
    expect(screen.getByText(/working/)).toBeInTheDocument();
  });

  // This header reads the SERVER's bucket, like every fleet surface. It used
  // to OR dialogPending/hookState into an `attention` of its own — a second
  // writer for a fact the wire carries, and the reason one snapshot could say
  // two different things about one session on two screens.
  it('shows the attention word when the server buckets it attention', () => {
    // NEITHER raw signal is set. With `hookState: 'waiting'` in the fixture
    // this passed under the very OR it was written to prove gone — the
    // deleted code would have manufactured the same word from the hook.
    renderHeader({
      session: fleetSession({ dialogPending: false, hookState: null, bucket: 'attention' }),
    });
    expect(screen.getByText('waiting on you')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'waiting on you' })).toBeInTheDocument();
  });

  // The one direction the live stream still outranks the snapshot. Making
  // this header snapshot-first dropped the override entirely, so a session
  // its OWN socket has already reported dead kept pulsing amber "waiting on
  // you" — the header contradicting the stream it is attached to, over the
  // state that asks the reader to act on a process that is gone.
  it('says the session is not running once its own stream reports it dead', () => {
    renderHeader({
      status: 'dead',
      session: fleetSession({ status: 'busy', dialogPending: true, bucket: 'attention' }),
    });
    // D-5545: the word is the card's (`exited`, headerStatusWord); the lamp still speaks `not running`.
    expect(screen.getByText('exited')).toBeInTheDocument();
    expect(screen.queryByText('waiting on you')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'not running' })).toBeInTheDocument();
  });

  it('never lets a dead stream bury an archived workspace\'s own bucket', () => {
    // `ws-archive` STOPS the session, so `dead` is true of every archived
    // row by construction — the override must not fire there, or `cleanup`
    // loses the merge facts the leapfrog bucket exists for.
    renderHeader({
      status: 'dead',
      session: fleetSession({
        status: 'dead', lifecycle: DEAD_LIFECYCLE, archivedAt: 1785300000, bucket: 'cleanup',
        pr: { phase: 'merged', number: 157, url: null, title: null, checks: null,
              checkNames: null, ahead: 0, reason: null, checkedAt: null,
              mergedAt: 1785300000_000, retryAt: null },
      }),
    });
    expect(screen.getByText('merged, ready to clean up')).toBeInTheDocument();
    expect(screen.queryByText('not running')).not.toBeInTheDocument();
  });

  it('does not manufacture the attention treatment from hookState or dialogPending', () => {
    // The mirror of fleet-screen.test.tsx's own "only the server bucket
    // decides": both raw signals set, the bucket says idle, so the header
    // says idle — the server had those same fields and a ladder of evidence
    // this component does not (shared/api.ts's sessionBucket).
    renderHeader({
      session: fleetSession({ dialogPending: true, hookState: 'waiting', bucket: 'idle' }),
    });
    expect(screen.queryByText('waiting on you')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'waiting on you' })).not.toBeInTheDocument();
  });

  it('says finished for a done session, where the fleet row says done', () => {
    // status 'idle' + a finished hook is the `done` bucket (shared/api.ts).
    // Before this read the bucket, the row said `done` under a ✓ labelled
    // `finished` while this header said `idle` under a ○ — same session, same
    // snapshot, same instant.
    renderHeader({
      status: 'idle',
      session: fleetSession({
        status: 'idle', hookState: 'done', bucket: 'done',
        statusUpdatedAt: Date.now() - 3 * 60_000,
      }),
    });
    expect(screen.getByRole('img', { name: 'finished' })).toBeInTheDocument();
    expect(screen.getByText('done · 3m ago')).toBeInTheDocument();
  });

  it('says merged-and-ready for a cleanup session, not "not running"', () => {
    // A merged, archived workspace is `cleanup` — the row wears ♻. The header
    // used to read the raw status and call the same session dead.
    renderHeader({
      status: 'dead',
      session: fleetSession({ status: 'dead', lifecycle: DEAD_LIFECYCLE, archivedAt: 1, bucket: 'cleanup' }),
    });
    expect(screen.getByRole('img', { name: 'merged, ready to clean up' })).toBeInTheDocument();
    expect(screen.getByText('merged, ready to clean up')).toBeInTheDocument();
    expect(screen.queryByText('not running')).not.toBeInTheDocument();
  });

  it('still says not running for a dead session', () => {
    renderHeader({ status: 'dead', session: fleetSession({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' }) });
    expect(screen.getByRole('img', { name: 'not running' })).toBeInTheDocument();
    // D-5545: the word is the card's (`exited`, headerStatusWord); the lamp still speaks `not running`.
    expect(screen.getByText('exited')).toBeInTheDocument();
  });

  it('paints from the live status alone before the fleet snapshot lands', () => {
    // Deep link, no session record yet: there IS no bucket, so the stream's
    // status is translated into the same vocabulary rather than guessed at.
    renderHeader({ session: null, status: 'busy', statusUpdatedAt: Date.now() - 1000,
      fallback: { title: 'ProjectC', wrapper: 'claude' } });
    expect(screen.getByRole('img', { name: 'working' })).toBeInTheDocument();
  });

  it('shows the clean project name, ignoring the auto-derived session name', () => {
    // Even when Claude Code supplies a derived name like "projectc-8f",
    // the header shows the project ("ProjectC"), not the noisy name.
    renderHeader({ session: fleetSession({ name: 'projectc-8f' }) });
    expect(screen.getByRole('heading', { name: 'ProjectC' })).toBeInTheDocument();
    cleanup();
    renderHeader({ session: fleetSession({ name: null }) });
    expect(screen.getByRole('heading', { name: 'ProjectC' })).toBeInTheDocument();
  });

  // Wave D: the lane chip is the overview card's (its Session section), drawn from the same view.
  it('falls back to the id-derived identity before the fleet snapshot lands', () => {
    renderHeader({
      session: null,
      fallback: { title: 'ProjectC', wrapper: 'claude' },
      card: true,
    });
    expect(screen.getByRole('heading', { name: 'ProjectC' })).toBeInTheDocument();
    expect(screen.getByText('team·max')).toBeInTheDocument();
  });

  it('terminal keycap and back chevron fire their callbacks', () => {
    const props = renderHeader();
    fireEvent.click(screen.getByRole('button', { name: 'Terminal' }));
    expect(props.onOpenTerminal).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Back to fleet' }));
    expect(props.onBack).toHaveBeenCalledOnce();
  });

  it('a queued class write still shows the badge when the session has no model yet (fix round 2, finding 4)', () => {
    // The model chip itself only renders when `model !== null` — a freshly
    // spawned session's pane has not printed a model string yet. `effort`
    // set makes `hasMeta` true so the meta row renders at all; `model` stays
    // null so the model chip is absent and the badge has no chip to ride.
    renderHeader({
      session: fleetSession({ model: null, effort: 'medium' }),
      queuedField: 'class',
      card: true,
    });
    expect(screen.getByText('queued')).toBeInTheDocument();
    expect(document.querySelector('.route-queued')).toBeInTheDocument();
  });
});

describe('interrupt control', () => {
  it('renders the esc keycap on touch, where there is no Escape key', () => {
    stubPointer(false);
    render(<SessionHeaderHost {...props({ status: 'busy' })} />);
    expect(screen.getByRole('button', { name: 'Esc (Stop)' })).toBeInTheDocument();
  });

  it('hides the keycap where a real keyboard exists', () => {
    stubPointer(true);
    render(<SessionHeaderHost {...props({ status: 'busy' })} />);
    expect(screen.queryByRole('button', { name: 'Esc (Stop)' })).not.toBeInTheDocument();
  });

  it('binds the physical Escape key in its place', () => {
    // THE test that matters. One asserting only that the cap is hidden would
    // pass a change that silently removes the ability to interrupt.
    stubPointer(true);
    const onInterrupt = vi.fn();
    render(<SessionHeaderHost {...props({ status: 'busy', onInterrupt })} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onInterrupt).toHaveBeenCalled();
    // D-5237: the physical key names itself as the interrupt's source.
    expect(onInterrupt).toHaveBeenCalledWith('escape-key');
  });

  it('does not interrupt an idle session, matching the keycap\'s disabled state', () => {
    stubPointer(true);
    const onInterrupt = vi.fn();
    render(<SessionHeaderHost {...props({ status: 'idle', onInterrupt })} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onInterrupt).not.toHaveBeenCalled();
  });

  it('ignores Escape while typing — it dismisses, it does not interrupt', () => {
    stubPointer(true);
    const onInterrupt = vi.fn();
    render(<><textarea data-testid="box" /><SessionHeaderHost {...props({ status: 'busy', onInterrupt })} /></>);
    const box = screen.getByTestId('box');
    box.focus();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(onInterrupt).not.toHaveBeenCalled();
  });
});

// — SessionScreen wiring —

describe('SessionScreen interrupt wiring', () => {
  const makeStores = () => {
    const store = createSessionStore('claude:ProjectC', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({ sessions: [fleetSession({ status: 'busy' })], conn: 'open' });
    });
    return { store, fleet };
  };

  it('the stop keycap calls api.interrupt with the session id and its source (D-5237)', () => {
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    const { store, fleet } = makeStores();
    render(<SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />);
    act(() => {
      store.setState({ uuid: 'u1', status: 'busy' });
    });
    // The header's keycap, by its place: since W2 Task S7b the composer's send slot is a Stop too (D-5471).
    fireEvent.click(within(document.querySelector<HTMLElement>('.chat-head')!).getByRole('button', { name: 'Esc (Stop)' }));
    expect(spy).toHaveBeenCalledWith('claude:ProjectC', 'keycap');
  });

  it('the composer\'s send slot is Stop while busy and calls api.interrupt with keycap; idle, the slot is Send (W2 Task S7b, D-5471)', () => {
    const spy = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    const { store, fleet } = makeStores();
    render(<SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />);
    act(() => {
      store.setState({ uuid: 'u1', status: 'busy' });
    });
    const head = document.querySelector<HTMLElement>('.chat-head')!;
    const slot = screen.getAllByRole('button', { name: 'Stop' }).filter((b) => !head.contains(b));
    expect(slot).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    fireEvent.click(slot[0]!);
    expect(spy).toHaveBeenCalledWith('claude:ProjectC', 'keycap');
    act(() => {
      store.setState({ status: 'idle' });
      fleet.setState({ sessions: [fleetSession({ status: 'idle' })] });
    });
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Stop' }).filter((b) => !head.contains(b))).toHaveLength(0);
  });

  it('a 409 not-busy answer surfaces as a quiet toast', async () => {
    vi.spyOn(api, 'interrupt').mockRejectedValue(
      new ApiError(409, { ok: false, error: 'not-busy' }),
    );
    const { store, fleet } = makeStores();
    render(
      <>
        <SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />
        <ToastHost />
      </>,
    );
    act(() => {
      store.setState({ uuid: 'u1', status: 'busy' });
    });
    // The header's keycap, by its place: since W2 Task S7b the composer's send slot is a Stop too (D-5471).
    fireEvent.click(within(document.querySelector<HTMLElement>('.chat-head')!).getByRole('button', { name: 'Esc (Stop)' }));
    expect(await screen.findByText(/nothing to stop/)).toBeInTheDocument();
  });
});

// Fix round 1, finding 1: the lab0-in-cyan bug (see SessionScreen.tsx's own
// comment on `acct`) had NO regression coverage — `grep -rn "data-acct"
// pwa/test` returned nothing before this block existed. Pins both the general
// case (a non-cyan account stamps its OWN hue, not cyan) and finding 4's
// companion fix (an unresolved hue stamps 'unknown', never a bare absence
// that would leave `--acct-active` at its cyan default).
describe('SessionScreen account accent (data-acct)', () => {
  const makeStores = (roster: typeof TEST_ROSTER | []) => {
    const store = createSessionStore('claude9:ProjectC', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({
        sessions: [fleetSession({ id: 'claude9:ProjectC', wrapper: 'claude9' })],
        conn: 'open',
        roster,
      });
    });
    return { store, fleet };
  };

  it("stamps the session's own hue — a non-cyan account never renders in claude's cyan", () => {
    const { store, fleet } = makeStores(TEST_ROSTER);
    const { container } = render(
      <SessionScreen id="claude9:ProjectC" store={store} fleet={fleet} />,
    );
    // claude9 -> violet (rosterFixture.ts). Cyan would mean the old
    // string-parsed lookup (or its regression) is back.
    expect(container.querySelector('.chat')).toHaveAttribute('data-acct', 'violet');
  });

  it("stamps 'unknown', never cyan, before the roster has arrived", () => {
    const { store, fleet } = makeStores([]);
    const { container } = render(
      <SessionScreen id="claude9:ProjectC" store={store} fleet={fleet} />,
    );
    expect(container.querySelector('.chat')).toHaveAttribute('data-acct', 'unknown');
  });
});

// Task 7 (board-placement wave 2): the repo label reaches the header THROUGH
// the fleet store's `projects` field, not a prop SessionScreen invents on its
// own — this exercises the store round trip `renderHeader` above cannot.
describe('SessionScreen repo label (board-placement wave 2, Task 7, R3)', () => {
  const makeStores = () => {
    const store = createSessionStore('claude:ProjectC', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({ sessions: [fleetSession({ status: 'idle' })], conn: 'open' });
    });
    return { store, fleet };
  };

  it('renders the repo the store carries for this session\'s project', () => {
    const { store, fleet } = makeStores();
    act(() => {
      fleet.getState().setProjects([
        { name: 'ProjectC', workdir: '/root/projects/ProjectC', repo: { state: 'named', slug: 'example-org/example-repo' } },
      ]);
    });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id="claude:ProjectC" store={store} fleet={fleet} /></>);
    // Wave D: the repo chip is the overview card's, on a phone its sheet's, opened from the foot handle.
    openOverview();
    expect(screen.getByText('example-org/example-repo')).toBeInTheDocument();
    expect(document.querySelector('.chip--repo')).not.toBeNull();
  });

  it('renders no repo chip when the store has never read `/api/projects` (D-3013)', () => {
    const { store, fleet } = makeStores();
    render(<SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />);
    expect(document.querySelector('.chip--repo')).toBeNull();
  });
});

describe('SessionScreen reap wiring (Task 17)', () => {
  it('wires onReapWorkspace to the real ReapSheet, not a no-op', async () => {
    // The line above this test (Task 16's own "Clean up (Task 16) both
    // closes the sheet and hands off to onReapWorkspace") only proves the
    // CALLBACK fires against a mocked onReapWorkspace — it never mounts the
    // real SessionScreen, so `onReapWorkspace={() => setReapOpen(true)}` and
    // the `<ReapSheet open={reapOpen} .../>` mount below it could both be
    // deleted with that suite staying green. This mounts the real screen and
    // checks the real sheet — this session's audit, fetched and rendered.
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/workspace/audit')) {
        return new Response(JSON.stringify({
          // ccd echoes the REQUESTED session id back as the audit's own
          // first field (`cmd_ws_audit`'s `local id=$2`, ccd:3415), and the
          // sheet refuses to render an audit that does not name the session
          // it is describing (final-round F2), so the two must agree.
          //
          // Fix round 3, verifier P4: the previous note here justified the
          // change by calling the old `id: 'demo'` "a response ccd cannot
          // produce" — while substituting 'claude:ProjectC', which ccd
          // cannot produce either. `cmd_ws_audit` validates the id BEFORE
          // doing anything (`[[ $id =~ ^[A-Za-z0-9._-]+$ ]] || die`, ccd:3416)
          // and a colon is not in that class, so that request dies and the
          // route 502s. Both this fixture and the session it describes now use
          // a real workspace session id: ccd builds them as `$project-$slug`
          // (ccd:738), and reap only ever applies to a workspace session.
          id: 'ProjectC-quiet-basin', branch: 'ws/quiet-basin', base: 'origin/main', workdir: '/w/quiet-basin',
          project: 'ProjectC', repo: 'o/r', exists: true, headMatchesRegistry: true, reaping: null,
          dirty: [], ignored: [], ignoredCount: 0, ignoredBytes: 0, sensitive: [], sensitiveFiltered: 0,
          clips: [], stashes: 0, worktreeBytes: 500_000_000, commitsAheadOfBase: 2,
          pr: { number: 7, url: 'u', mergeCommit: 'x', headRefOid: 'y' },
          merge: { proof: 'ancestor', fetchedAt: Math.floor(Date.now() / 1000) },
          transcript: '/t.jsonl', children: [], verdict: 'reapable', detail: '', token: 'q'.repeat(64), sentence: '',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const mergedPr: FleetSession['pr'] = {
      phase: 'merged', number: 42, url: 'u', title: null, checks: null, checkNames: null,
      ahead: 0, reason: null, checkedAt: Date.now(), mergedAt: Date.now(), retryAt: null,
    };
    const store = createSessionStore(WS_ID, { makeSocket: fakeSocket });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({
        sessions: [fleetSession({ id: WS_ID, workspace: 'quiet-basin', archivedAt: 1, pr: mergedPr })],
        conn: 'open',
      });
    });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={WS_ID} store={store} fleet={fleet} /></>);
    runPrDoor();
    fireEvent.click(await screen.findByRole('button', { name: /clean up/i }));
    expect(await screen.findByText('/w/quiet-basin')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Remove quiet-basin/ })).toBeInTheDocument();
  });

  it('completing a reap from the PR sheet hands control back to the fleet', async () => {
    // `onReaped={() => { setReapOpen(false); navigate('/'); }}` — nothing
    // above exercises the SECOND half of that line. A mutant dropping the
    // `navigate('/')` call would leave every other test in this file green:
    // the session that no longer exists would stay on screen.
    history.pushState(null, '', `/s/${WS_ID}`);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/workspace/audit')) {
        return new Response(JSON.stringify({
          // ccd echoes the REQUESTED session id back as the audit's own
          // first field (`cmd_ws_audit`'s `local id=$2`, ccd:3415), and the
          // sheet refuses to render an audit that does not name the session
          // it is describing (final-round F2), so the two must agree.
          //
          // Fix round 3, verifier P4: the previous note here justified the
          // change by calling the old `id: 'demo'` "a response ccd cannot
          // produce" — while substituting 'claude:ProjectC', which ccd
          // cannot produce either. `cmd_ws_audit` validates the id BEFORE
          // doing anything (`[[ $id =~ ^[A-Za-z0-9._-]+$ ]] || die`, ccd:3416)
          // and a colon is not in that class, so that request dies and the
          // route 502s. Both this fixture and the session it describes now use
          // a real workspace session id: ccd builds them as `$project-$slug`
          // (ccd:738), and reap only ever applies to a workspace session.
          id: 'ProjectC-quiet-basin', branch: 'ws/quiet-basin', base: 'origin/main', workdir: '/w/quiet-basin',
          project: 'ProjectC', repo: 'o/r', exists: true, headMatchesRegistry: true, reaping: null,
          dirty: [], ignored: [], ignoredCount: 0, ignoredBytes: 0, sensitive: [], sensitiveFiltered: 0,
          clips: [], stashes: 0, worktreeBytes: 500_000_000, commitsAheadOfBase: 2,
          pr: { number: 7, url: 'u', mergeCommit: 'x', headRefOid: 'y' },
          merge: { proof: 'ancestor', fetchedAt: Math.floor(Date.now() / 1000) },
          transcript: '/t.jsonl', children: [], verdict: 'reapable', detail: '', token: 'q'.repeat(64), sentence: '',
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).includes('/workspace/reap')) {
        return new Response(JSON.stringify({ reaped: 'demo', branch: 'ws/quiet-basin', attic: 2, sentence: '' }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const mergedPr: FleetSession['pr'] = {
      phase: 'merged', number: 42, url: 'u', title: null, checks: null, checkNames: null,
      ahead: 0, reason: null, checkedAt: Date.now(), mergedAt: Date.now(), retryAt: null,
    };
    const store = createSessionStore(WS_ID, { makeSocket: fakeSocket });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({
        sessions: [fleetSession({ id: WS_ID, workspace: 'quiet-basin', archivedAt: 1, pr: mergedPr })],
        conn: 'open',
      });
    });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={WS_ID} store={store} fleet={fleet} /></>);
    runPrDoor();
    fireEvent.click(await screen.findByRole('button', { name: /clean up/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Remove quiet-basin/ }));
    await waitFor(() => expect(location.pathname).toBe('/fleet'));
    // Both halves of the one-liner, not just navigate('/'): a mutant that
    // drops `setReapOpen(false)` alone would still pass the path check above
    // — this render has no router shell to unmount the screen for it, so the
    // sheet itself has to be the witness that it actually closed.
    expect(screen.queryByText('/w/quiet-basin')).not.toBeInTheDocument();
  });
});

// — the substrate gate (spec §4) —

describe('the substrate gate — Archive, Restart and Restore refuse a session nobody can see', () => {
  // Same contract as the actions sheet's gates: one derived fault per render
  // (`substrateFault`), the chip's own `tmux unreachable — <reason>` string in
  // `title`, and the click proven inert — the keycap idiom at the top of this
  // file, aimed at the controls this screen owns (a workspace's Restore is the one ungated: `ws-restore`, not `/ensure`).
  // Workspace lifecycle §5.2: the menu's "Stop session" became "Archive" — stop and archive are one feature. The
  // `esc` keycap (interrupt) is a different control and is pinned unchanged at the top of this file.
  it('disables the Archive menu item under a fault, naming it', async () => {
    const p = renderHeader({ session: fleetSession({ substrate: { at: 1, text: 'x' } }) });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const archive = await screen.findByRole('button', { name: 'Archive' });
    expect(archive).toBeDisabled();
    expect(archive.getAttribute('title')).toContain('x');
    expect(archive.getAttribute('title')).toMatch(/tmux unreachable/);
    fireEvent.click(archive);
    expect(p.onArchive).not.toHaveBeenCalled();
  });

  it('a null substrate leaves the Archive menu item live, and the menu has no Stop session left', async () => {
    const p = renderHeader();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const archive = await screen.findByRole('button', { name: 'Archive' });
    expect(archive).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Stop session/ })).toBeNull();
    fireEvent.click(archive);
    expect(p.onArchive).toHaveBeenCalledOnce();
  });

  it('a put-away MAIN CHECKOUT under a fault: Restore is disabled, names the fault, and a click is inert', async () => {
    // Its Restore is `POST /ensure` — the request the dead banner's Restart refuses under the same fault.
    const p = renderHeader({ session: fleetSession({
      status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead', stoppedBy: { at: Date.now() - 60_000, surface: 'pwa' },
      substrate: { at: 1, text: 'x' } }) });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const restore = await screen.findByRole('button', { name: 'Restore' });
    expect(restore).toBeDisabled();
    expect(restore.getAttribute('title')).toContain('x');
    expect(restore.getAttribute('title')).toMatch(/tmux unreachable/);
    fireEvent.click(restore);
    expect(p.onRestore).not.toHaveBeenCalled();
  });

  it('an archived WORKSPACE under a fault keeps Restore live — ws-restore is not /ensure', async () => {
    const p = renderHeader({ session: fleetSession({
      workspace: 'quiet-basin', status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'archived', archivedAt: 1785300000,
      substrate: { at: 1, text: 'x' } }) });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const restore = await screen.findByRole('button', { name: 'Restore' });
    expect(restore).toBeEnabled();
    expect(restore.getAttribute('title')).toBeNull();
    fireEvent.click(restore);
    expect(p.onRestore).toHaveBeenCalledOnce();
  });

  it('a session already put away offers Restore in Archive\'s place', async () => {
    const p = renderHeader({ session: fleetSession({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'archived', archivedAt: 1785300000 }) });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    expect(p.onRestore).toHaveBeenCalledOnce();
  });

  it("the dead banner's Restart is disabled and never posts /ensure", () => {
    const spy = vi.spyOn(api, 'ensure').mockResolvedValue(undefined);
    const store = createSessionStore('claude:ProjectC', { makeSocket: fakeSocket });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({
        sessions: [fleetSession({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead', substrate: { at: 1, text: 'x' } })],
        conn: 'open',
      });
    });
    render(<SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />);
    const btn = screen.getByRole('button', { name: /Restart session/ });
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toContain('x');
    fireEvent.click(btn);
    expect(spy).not.toHaveBeenCalled();
  });

  it('a fault landing while the archive sheet is already open still blocks the archive', async () => {
    // The menu item's `disabled` cannot cover this: the fleet frame updates
    // LIVE under an open sheet, and the sheet owns its own button — so the
    // send re-reads the fault at the moment of firing, and the refusal is
    // named rather than swallowed.
    const spy = vi.spyOn(api, 'archive').mockResolvedValue(null);
    const store = createSessionStore('claude:ProjectC', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      fleet.setState({ sessions: [fleetSession()], conn: 'open' });
    });
    render(
      <>
        <CommandLayer openNewSession={() => {}} />
        <SessionScreen id="claude:ProjectC" store={store} fleet={fleet} />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    // The sheet is on screen; NOW the snapshot flags the substrate.
    act(() => {
      fleet.setState({ sessions: [fleetSession({ substrate: { at: 1, text: 'x' } })] });
    });
    // The sheet's own confirm button — by wrapper class, since the menu's
    // same-named opener may still be unmounting behind it (the actions-sheet
    // suite's Release idiom).
    // The archive confirm is the danger variant now (D-5099); its hook class follows (D-5449).
    await waitFor(() => expect(document.querySelector('.sheet-footer .btn-danger')).not.toBeNull());
    fireEvent.click(document.querySelector('.sheet-footer .btn-danger')!);
    expect(spy).not.toHaveBeenCalled();
    expect(await screen.findByText(/tmux unreachable — x/)).toBeInTheDocument();
  });
});

// — keyboard discipline —

describe("the session header's crumb", () => {
  it('names the project before the workspace', () => {
    // The title is the session (its row's label); the crumb before it is the project (desktop polish T3c, D-6333).
    const { container } = render(<SessionHeaderHost {...props({ session: fleetSession({
      project: 'project-d', workspace: 'quiet-basin', name: null, branch: 'ws/quiet-basin',
    }) })} />);
    expect(container.querySelector('.chat-crumb')).toHaveTextContent('project-d');
    expect(container.querySelector('.chat-title-text')).toHaveTextContent('ws/quiet-basin');
    expect(container.querySelector('.chat-title')?.textContent).toBe('project-d›ws/quiet-basin');
    // The crumb is drawn first, the separator between, then the title.
    const kids = [...container.querySelector('.chat-title')!.children].map((n) => n.className.split(' ')[0]);
    expect(kids).toEqual(['chat-crumb', 'chat-crumb-sep', 'chat-title-text']);
    // Desktop polish wave 229: the title is cut to one line, so its box carries the whole title on hover (`title`); a screen
    // reader reads the heading's text, the title once, and the heading has no description that would read it again.
    expect(container.querySelector('.chat-title-text')).toHaveAttribute('title', 'ws/quiet-basin');
    const names: string[] = [];
    const descriptions: string[] = [];
    screen.getByRole('heading', {
      level: 1,
      name: (name) => { names.push(name); return true; },
      description: (d) => { descriptions.push(d); return true; },
    });
    expect(names).toHaveLength(1);
    expect(names[0]!.split('ws/quiet-basin').length - 1, names[0]).toBe(1);
    expect(descriptions).toEqual(['']);
  });

  // Desktop polish wave 229, review fix round 1 (F2): on touch there is no hover, so a cut title must be readable whole on
  // the session screen. The title's box is a real button: a tap, a click, Enter or Space shows the whole title, wrapped, and
  // again cuts it to one line; it reports which to a screen reader (`aria-expanded`), and keeps the hover title. A new
  // session starts cut. The browser measures the lines and the header's height (`session-polish`).
  it('the title is a button that shows the whole title and cuts it again, saying which, the hover title kept', () => {
    const session = (workspace: string): FleetSession => fleetSession({
      project: 'project-d', workspace, name: null, branch: `ws/${workspace}` });
    const { rerender } = render(<SessionHeaderHost {...props({ session: session('quiet-basin') })} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    const toggle = within(h1).getByRole('button', { name: 'ws/quiet-basin' });
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).toHaveClass('chat-title-text');
    expect(toggle).toHaveAttribute('title', 'ws/quiet-basin');
    expect(toggle, 'cut at first').toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle, 'whole after a tap').toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(toggle, 'cut again after a second').toHaveAttribute('aria-expanded', 'false');
    // Another session (the same header, given another row) starts cut, whatever the last one showed.
    fireEvent.click(toggle);
    rerender(<SessionHeaderHost {...props({ session: session('still-cove') })} />);
    expect(within(screen.getByRole('heading', { level: 1 })).getByRole('button', { name: 'ws/still-cove' }))
      .toHaveAttribute('aria-expanded', 'false');
  });

  it('the stylesheet wraps the title only while it is open, and rings its focus inside the clipped heading', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { ruleIn, declValue, stripComments } = await import('./cssRule');
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'session', 'chat.css'), 'utf8'));
    expect(declValue(ruleIn(css, '.chat-title'), 'white-space')).toBe('nowrap');
    expect(declValue(ruleIn(css, ".chat-title:has(> .chat-title-text[aria-expanded='true'])"), 'white-space')).toBe('normal');
    expect(declValue(ruleIn(css, ".chat-title > .chat-title-text[aria-expanded='true']"), 'overflow-wrap')).toBe('anywhere');
    // The heading clips (`overflow: hidden`), so a ring drawn outside the button would not show: it is drawn inside.
    expect(declValue(ruleIn(css, '.chat-title-text:focus-visible'), 'outline-offset')).toBe('-2px');
    expect(declValue(ruleIn(css, '.chat-title-text'), 'text-align')).toBe('start');
  });

  it('distinguishes two workspaces of one project — the whole point', () => {
    const { container, unmount } = render(<SessionHeaderHost {...props({ session: fleetSession({
      id: 'a', project: 'demo', workspace: 'quiet-basin', branch: 'ws/quiet-basin' }) })} />);
    expect(container.querySelector('.chat-title-text')).toHaveTextContent('ws/quiet-basin');
    unmount();
    const { container: container2 } = render(<SessionHeaderHost {...props({ session: fleetSession({
      id: 'b', project: 'demo', workspace: 'still-cove', branch: 'ws/still-cove' }) })} />);
    expect(container2.querySelector('.chat-title-text')).toHaveTextContent('ws/still-cove');
  });

  it('shows the project alone for a main checkout', () => {
    const { container } = render(<SessionHeaderHost {...props({ session: fleetSession({
      project: 'demo', workspace: null, name: null, branch: null, id: 'demo' }) })} />);
    expect(screen.getByText('demo')).toBeInTheDocument();
    expect(container.querySelector('.chat-crumb')).toBeNull();
    expect(container.querySelector('.chat-title')?.textContent).toBe('demo');
  });

  it("a main checkout's title is plain text; only a workspace's title, which a rename changes, types in", () => {
    // TypedLabel streams a CHANGED label in; a main checkout's title is its project, which no rename changes, so the
    // header mounts no TypedLabel (and no motion listener) for it: the same mounts as before the title was the label.
    const { container, unmount } = render(<SessionHeaderHost {...props({ session: fleetSession({
      project: 'demo', workspace: null, name: null, branch: null, id: 'demo' }) })} />);
    const plain = container.querySelector('.chat-title-text');
    expect(plain).toHaveTextContent('demo');
    expect(plain).not.toHaveAttribute('role');
    expect(plain?.querySelector('[role]'), 'no TypedLabel inside').toBeNull();
    expect(plain).toHaveAttribute('title', 'demo');
    unmount();
    const { container: ws } = render(<SessionHeaderHost {...props({ session: fleetSession({
      project: 'project-d', workspace: 'quiet-basin', name: null, branch: 'ws/quiet-basin' }) })} />);
    // The typed-in label sits inside the title's box (desktop polish wave 229: the box carries the whole title on hover).
    expect(ws.querySelector('.chat-title-text [role="img"]')).toHaveAttribute('aria-label', 'ws/quiet-basin');
    expect(ws.querySelector('.chat-title-text')).toHaveAttribute('title', 'ws/quiet-basin');
  });

  it('prefers a chosen name over the branch, as the fleet line does', () => {
    render(<SessionHeaderHost {...props({ session: fleetSession({
      project: 'demo', workspace: 'quiet-basin', name: 'refactor-auth', branch: 'ws/quiet-basin' }) })} />);
    expect(screen.getByText('refactor-auth')).toBeInTheDocument();
  });

  // The common case: no chosen `name`, so sessionLabel() falls through to
  // `branch` and the title prints the exact same string the branch metachip
  // would — a few pixels below it. The chip must not repeat it.
  it('suppresses the branch chip when it would repeat the title', () => {
    // With the overview card drawn (wave D: the chip is the card's), so the case reads a chip that could be there.
    const { container } = render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      project: 'demo', workspace: 'quiet-basin', name: null, branch: 'ws/quiet-basin' }) })} />);
    expect(container.querySelector('.chat-title-text')).toHaveTextContent('ws/quiet-basin');
    expect(container.querySelector('.metachip--branch')).toBeNull();
    // Belt and braces: the branch text appears exactly once in the whole
    // header, not zero (that would pass against deleting the chip outright)
    // and not twice (the duplicate this fix removes).
    expect(screen.getAllByText('ws/quiet-basin')).toHaveLength(1);
  });

  // Wave D: the branch chip is the overview card's Session section's, drawn beside the header from the same view.
  it('keeps the branch chip once it differs from the title — two distinct elements', () => {
    const { container } = render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      project: 'demo', workspace: 'quiet-basin', name: 'refactor-auth', branch: 'ws/quiet-basin' }) })} />);
    const title = container.querySelector('.chat-title-text');
    const chip = container.querySelector('.metachip--branch');
    expect(title).toHaveTextContent('refactor-auth');
    expect(chip).toHaveTextContent('ws/quiet-basin');
    expect(title).not.toBe(chip);
    expect(title?.textContent).not.toBe(chip?.textContent);
  });

  it('keeps the branch chip for a main checkout with no crumb at all', () => {
    // No workspace -> no crumb -> nothing for the chip to duplicate; it must
    // render exactly as it always has. (Not the common case in practice —
    // `branch` is usually only parsed for worktree sessions — but the fix
    // must not regress it if it ever occurs.)
    const { container } = render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      project: 'demo', workspace: null, name: null, branch: 'main', id: 'demo' }) })} />);
    expect(container.querySelector('.chat-crumb')).toBeNull();
    expect(container.querySelector('.metachip--branch')).toHaveTextContent('main');
  });
});

// ONE LINE (session overview card, plan wave D, task D2; spec §2.1): the shared header holds the crumb and title, the status
// word and its clock, the row's fault beside it, and the doors (Terminal, ⋯ More, the PR cap only where the session has
// one, `esc` where no Escape key exists); the Overview button is placed by the session screen's card (wave B). Nothing
// else: no meta row, chip, details row, coordination line or Goals key. Refined's chrome is held to the same line in
// `refined-session.test.tsx`.
describe('the one-line header (wave D)', () => {
  const ws = fleetSession({
    id: WS_ID, workspace: 'quiet-basin', model: 'model-x', effort: 'high', branch: 'feat/x', status: 'busy', bucket: 'working',
    limits: { five: 97, seven: 10 }, tasks: { done: 1, total: 4, running: 1, active: null },
  });
  const facts = sessionFacts({ session: ws, now: Date.now(), roster: TEST_ROSTER });

  it('holds the title, the status with its clock, the fault and the doors, and nothing else', () => {
    stubPointer(false);
    renderHeader({ session: ws, status: 'busy', statusUpdatedAt: Date.now() - 35_000, facts, repo: 'example/repo',
      programme: { slug: 'prog-a', title: 'Programme A' } });
    const head = document.querySelector('.chat-head')!;
    // The row's label (`sessionLabel`: no chosen name, so the branch) under its project's crumb.
    expect(head.querySelector('.chat-title')?.textContent).toBe('ProjectC›feat/x');
    expect(head.querySelector('.chat-status .status-line')?.textContent).toMatch(/^working · 00:3\d$/);
    expect(head.querySelector('.chat-status [data-marker="limit"]')?.textContent).toContain('limit 97%');
    const doors = [...head.querySelectorAll('.keycap')].map((k) => k.getAttribute('aria-label'));
    // The spec's order (§2.1's figure; review 4558 F7): Terminal, More, then the Overview button, then `esc`. No PR door
    // (desktop polish wave 229, round 2 row R2-C).
    expect(doors).toEqual(['Terminal', 'More', 'Esc (Stop)']);
    for (const gone of ['.chat-meta', '.chat-facts', '.chat-coord', '.metachip', '.chip', '.keycap--goals', '.chat-details-toggle']) {
      expect(head.querySelector(gone), `${gone} in the header`).toBeNull();
    }
    expect(within(head as HTMLElement).queryByText('model-x')).toBeNull();
    expect(within(head as HTMLElement).queryByText('example/repo')).toBeNull();
    expect(within(head as HTMLElement).queryByRole('button', { name: /^Goals/ })).toBeNull();
  });

  it('a main checkout has no PR cap; a fine pointer has no esc cap; no marker, no fault', () => {
    stubPointer(true);
    const main = fleetSession({ status: 'idle' });
    renderHeader({ session: main, facts: sessionFacts({ session: main, now: Date.now(), roster: TEST_ROSTER }) });
    const head = document.querySelector('.chat-head')!;
    expect([...head.querySelectorAll('.keycap')].map((k) => k.getAttribute('aria-label'))).toEqual(['Terminal', 'More']);
    expect(head.querySelector('.chat-status [data-marker], .chat-status .sess-spawn')).toBeNull();
    expect(head.querySelector('.chat-status .status-line')).not.toBeNull();
  });
});

// The console visual polish's session pilot (desktop polish wave 219, plan Task 2): the header's doors are one action family,
// a group named "Session actions", in the spec's order; `esc`, the interrupt, keeps the outer edge outside it. Every door keeps
// its name, its command and its gate (`data-command` where the door is a command door; More opens the flows' menu).
describe('the header doors are one action family', () => {
  it('groups the header doors as one family, in order', () => {
    stubPointer(false);
    const ws = fleetSession({ id: WS_ID, workspace: 'quiet-basin', status: 'busy', bucket: 'working' });
    renderHeader({ session: ws, status: 'busy' });
    const head = document.querySelector<HTMLElement>('.chat-head')!;
    const group = within(head).getByRole('group', { name: 'Session actions' });
    expect(group.classList.contains('chat-head-actions')).toBe(true);
    const doors = within(group).getAllByRole('button');
    expect(doors.map((d) => d.getAttribute('aria-label'))).toEqual(['Terminal', 'More']);
    expect(doors.map((d) => d.getAttribute('data-command'))).toEqual(['open-terminal', null]);
    // `esc` is drawn on touch, last of the header and outside the family.
    const esc = within(head).getByRole('button', { name: 'Esc (Stop)' });
    expect(group.contains(esc)).toBe(false);
    expect(head.lastElementChild).toBe(esc);
  });
});

// Desktop polish wave 229 (the console visual polish's round 2, row R2-C; the operator, 2026-12-03: "Open PR button at the
// top of the overall session - is useless, nobody is going to be opening PRs manually, get rid of that button completely"):
// the header draws no PR door, at any width and in any PR state, and neither does the ⋯ menu. The overview card's PR
// section still shows the PR's state and opens its sheet (`PrSection`, through `session-pr`).
describe('no PR door in the header or the ⋯ menu', () => {
  const pr = (phase: 'open' | 'none' | 'unknown', number: number | null): FleetSession['pr'] => ({
    phase, number, url: null, title: null, checks: null, checkNames: null, ahead: 0,
    reason: phase === 'unknown' ? 'offline' : null, checkedAt: Date.now(), mergedAt: null, retryAt: null,
  });
  it.each([
    ['an open PR', pr('open', 5)],
    ['no PR yet (none)', pr('none', null)],
    ['a PR not checked yet (null)', null],
    ['a PR read that failed (unknown)', pr('unknown', null)],
  ] as const)('%s: no PR door in the header, at a desk or on a phone, and none in the menu', (_name, state) => {
    for (const fine of [true, false]) {
      stubPointer(fine);
      const { unmount } = render(<SessionHeaderHost {...props({ session: fleetSession({ workspace: 'quiet-basin', pr: state }), status: 'busy' })} />);
      const head = document.querySelector<HTMLElement>('.chat-head')!;
      expect(head.querySelector('.keycap--pr'), 'a PR cap in the header').toBeNull();
      expect(head.querySelector("[data-command='session-pr']"), 'a PR door in the header').toBeNull();
      expect(within(head).queryByLabelText(/pull request/i)).toBeNull();
      // The control: the header did draw its doors.
      expect(within(head).getByRole('button', { name: 'Terminal' })).toBeInTheDocument();
      fireEvent.click(within(head).getByRole('button', { name: 'More' }));
      const ids = Array.from(document.querySelectorAll('.menu-item')).map((r) => r.getAttribute('data-command'));
      expect(ids, 'the menu drew its items').toContain('open-terminal');
      expect(ids).not.toContain('session-pr');
      for (const word of ['Open PR', 'Check PR', 'Retry PR', '#5']) expect(screen.queryByText(word)).toBeNull();
      unmount();
    }
  });

  it('a session whose agent link is down (status dead) has no PR door either', () => {
    render(<SessionHeaderHost {...props({
      status: 'dead',
      session: fleetSession({ workspace: 'quiet-basin', status: 'dead', lifecycle: DEAD_LIFECYCLE, pr: null }),
    })} />);
    expect(document.querySelector('.chat-head .keycap--pr')).toBeNull();
  });

  // The PR sheet stays, and the session's flows still open it on `session-pr`: the overview card's PR section is its door
  // (`PrSection`, which reads the route and the fleet store, `inspector.test.tsx`), and so is the palette's "Open the pull
  // request", which these cases run, since the header's host draws no route.
  const openPrSheet = (): void => {
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    fireEvent.click(screen.getAllByRole('option').find((o) => (o.textContent ?? '').includes('Open the pull request'))!);
  };

  it('opens PrSheet (Task 16) on session-pr', async () => {
    // PrSheet fires a one-shot GET on open; stub it so this stays a unit test rather than reaching a real network.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
    render(<SessionHeaderHost {...props({ session: fleetSession({ workspace: 'quiet-basin', pr: null }) })} />);
    expect(screen.queryByText(/not checked yet/i)).not.toBeInTheDocument();
    openPrSheet();
    expect(await screen.findByText(/not checked yet/i)).toBeInTheDocument();
  });

  it('closes PrSheet (Task 16) via its own scrim, same as any other sheet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
    render(<SessionHeaderHost {...props({ session: fleetSession({ workspace: 'quiet-basin', pr: null }) })} />);
    openPrSheet();
    await screen.findByText(/not checked yet/i);
    fireEvent.click(screen.getByTestId('sheet-overlay'));
    await waitFor(() => expect(screen.queryByText(/not checked yet/i)).not.toBeInTheDocument());
  });

  it('Clean up (Task 16) both closes the sheet and hands off to onReapWorkspace', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
    const onReapWorkspace = vi.fn();
    const mergedPr: FleetSession['pr'] = {
      phase: 'merged', number: 42, url: 'u', title: null, checks: null, checkNames: null,
      ahead: 0, reason: null, checkedAt: Date.now(), mergedAt: Date.now(), retryAt: null,
    };
    render(<SessionHeaderHost {...props({
      onReapWorkspace,
      session: fleetSession({ workspace: 'quiet-basin', archivedAt: 1, pr: mergedPr }),
    })} />);
    openPrSheet();
    fireEvent.click(await screen.findByRole('button', { name: /clean up/i }));
    expect(onReapWorkspace).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('sheet-overlay')).not.toBeInTheDocument());
  });

  it('Terminal comes before the ⋯ cap, as the spec orders the doors, and esc keeps the outer edge', () => {
    // The session overview card's figure (§2.1): Terminal, More, Overview. esc is the interrupt and its position is muscle
    // memory.
    stubPointer(false);
    const { container } = render(<SessionHeaderHost {...props({ session: fleetSession({ workspace: 'quiet-basin' }), status: 'busy' })} />);
    const caps = [...container.querySelectorAll('.chat-head .keycap')].map((n) => n.className.split(' ').find((c) => c.startsWith('keycap--')));
    expect(caps).toEqual(['keycap--term', 'keycap--more', 'keycap--esc']);
  });
});

// Wave D: the archived chip is the overview card's Session section's, drawn beside the header from the same view.
describe('archived chip', () => {
  it('says the session is archived and names the PR', () => {
    render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      workspace: 'quiet-basin', archivedAt: 1785300000,
      pr: { phase: 'merged', number: 42, url: 'u', title: 't', checks: null, checkNames: null,
        ahead: 3, reason: null, checkedAt: 1, mergedAt: 1, retryAt: null },
    }) })} />);
    const chip = screen.getByText('archived · merged #42');
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveClass('chip--archived');
  });

  it('renders no chip for a live session', () => {
    render(<SessionHeaderHost {...props({ card: true, session: fleetSession({ workspace: 'quiet-basin', archivedAt: null }) })} />);
    expect(screen.queryByText(/^archived/)).not.toBeInTheDocument();
  });

  it('says just "archived" when the PR number is not known', () => {
    // Pins the ternary's OTHER branch — the first test above only exercises
    // the "PR known" half, so a mutant collapsing both to one string would
    // survive it.
    render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      workspace: 'quiet-basin', archivedAt: 1785300000, pr: null,
    }) })} />);
    // The archived row is the server's (the fixture's archived rung: pane gone, bucket archived, C7j, D-7468), so the
    // status chip reads "archived" too; the pin is the archived chip's own text.
    const chips = screen.getAllByText('archived').filter((e) => e.classList.contains('chip--archived'));
    expect(chips).toHaveLength(1);
    expect(chips[0]).toBeInTheDocument();
  });

  it('does not derive from pr.phase — a merged PR alone is not an archive', () => {
    // The context this chip exists for: a merged PR whose archive was
    // deferred (session busy, say) must not claim it was archived.
    render(<SessionHeaderHost {...props({ card: true, session: fleetSession({
      workspace: 'quiet-basin', archivedAt: null,
      pr: { phase: 'merged', number: 42, url: 'u', title: 't', checks: null, checkNames: null,
        ahead: 3, reason: null, checkedAt: 1, mergedAt: 1, retryAt: null },
    }) })} />);
    expect(screen.queryByText(/^archived/)).not.toBeInTheDocument();
  });
});

describe('the repo label in the session view (board-placement wave 2, Task 7, R3)', () => {
  // Wave D: the repo chip is the overview card's Session section's.
  it('renders the repo unconditionally when it is known', () => {
    renderHeader({ repo: 'example-org/example-repo', card: true });
    expect(screen.getByText('example-org/example-repo')).toBeInTheDocument();
    expect(document.querySelector('.chip--repo')).not.toBeNull();
  });
  it('renders nothing when it is not — an older server, or a deep link before any fleet read (D-3013)', () => {
    renderHeader({ card: true });
    expect(document.querySelector('.chip--repo')).toBeNull();
  });
});

describe('useKeyboardInsets', () => {
  function Probe(): ReactNode {
    return <div data-testid="inset">{useKeyboardInsets()}</div>;
  }

  it('tracks the visualViewport keyboard overlap as a bottom inset', () => {
    const vv = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      offsetTop: 0,
    });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });

    render(<Probe />);
    expect(screen.getByTestId('inset')).toHaveTextContent(/^0$/);

    act(() => {
      vv.height = window.innerHeight - 320; // keyboard slid up
      vv.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('inset')).toHaveTextContent(/^320$/);

    act(() => {
      vv.height = window.innerHeight; // keyboard dismissed
      vv.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('inset')).toHaveTextContent(/^0$/);
  });
});

describe('the substrate gate — the Move (swap) door refuses too (branch review)', () => {
  // Spec §4 names swap in the destructive list; the actions sheet's opener is
  // gated, and this menu item opens the SAME SwapSheet whose confirm fires
  // api.swap with no check of its own — so an ungated item here was a swap
  // reachable end-to-end with zero gate anywhere.
  it('disables Move to another account under a fault, naming it', async () => {
    const p = renderHeader({ session: fleetSession({ substrate: { at: 1, text: 'x' } }) });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const move = await screen.findByRole('button', { name: /Move to another account/ });
    expect(move).toBeDisabled();
    expect(move.getAttribute('title')).toContain('x');
    expect(move.getAttribute('title')).toMatch(/tmux unreachable/);
    fireEvent.click(move);
    expect(p.onMoveAccount).not.toHaveBeenCalled();
  });

  it('a null substrate leaves Move live', async () => {
    const p = renderHeader();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const move = await screen.findByRole('button', { name: /Move to another account/ });
    expect(move).toBeEnabled();
    fireEvent.click(move);
    expect(p.onMoveAccount).toHaveBeenCalledOnce();
  });
});

// — the header with no frame yet, the hour-long turn, and the menu's own exit —
describe('the header before the first fleet frame lands', () => {
  it('shows the caller’s fallback title and account rather than an empty crumb', () => {
    // A deep link renders this header before any frame has arrived.
    // `SessionScreen` passes `fallback={{ title: project, wrapper }}` — both
    // derived from the id — and those arms had no case: the title would read
    // `…` and the account accent would be blank on a screen that knows both.
    renderHeader({ session: null, fallback: { title: 'ProjectC', wrapper: 'claude' } });
    expect(screen.getByText('ProjectC')).toBeInTheDocument();
  });

  it('and `…` when the caller has no fallback either', () => {
    // The last resort. An empty string here collapses the crumb row and the
    // header jumps when the frame lands.
    renderHeader({ session: null, fallback: undefined });
    expect(screen.getByText('…')).toBeInTheDocument();
  });

  // Review 1078 F1 (desktop polish T3c, D-6333): the fallback exists so the title does not jump when the first frame
  // lands. A fallback title that typed in as a rename when its row arrived, or when the row left, would be that jump:
  // only a rename of a row that is present types in.
  const wsRow = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({
    id: 'project-a-quiet-basin', project: 'project-a', workspace: 'quiet-basin', name: 'tidy-up', branch: 'ws/quiet-basin', ...over,
  });
  const wsFallback = { title: 'ws/quiet-basin', crumb: 'project-a', wrapper: 'claude' };
  const caret = (c: HTMLElement): Element | null => c.querySelector('.chat-head .typed-caret');

  it('the row landing over the fallback draws its title plainly, even where the words differ', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<SessionHeaderHost {...props({ session: null, fallback: wsFallback })} />);
      rerender(<SessionHeaderHost {...props({ session: wsRow(), fallback: wsFallback })} />);
      expect(caret(container), 'no rename typed in').toBeNull();
      expect(container.querySelector('.chat-title-text')).toHaveTextContent('tidy-up');
    } finally { vi.useRealTimers(); }
  });

  it('the row leaving draws the fallback plainly', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<SessionHeaderHost {...props({ session: wsRow(), fallback: wsFallback })} />);
      rerender(<SessionHeaderHost {...props({ session: null, fallback: wsFallback })} />);
      expect(caret(container), 'no rename typed in').toBeNull();
      expect(container.querySelector('.chat-title-text')).toHaveTextContent('ws/quiet-basin');
    } finally { vi.useRealTimers(); }
  });

  // The crumb half (C12 item 2): a fallback whose crumb guessed the project wrong (the longest-prefix split) is
  // corrected by the first frame, and the corrected crumb is drawn, not typed in, as is the guess when the row leaves.
  it('a fallback crumb the row corrects is drawn plainly, arriving and leaving', () => {
    vi.useFakeTimers();
    try {
      const guess = { ...wsFallback, crumb: 'project' };
      const { container, rerender } = render(<SessionHeaderHost {...props({ session: null, fallback: guess })} />);
      expect(container.querySelector('.chat-crumb')).toHaveTextContent('project');
      rerender(<SessionHeaderHost {...props({ session: wsRow(), fallback: guess })} />);
      expect(caret(container), 'no crumb typed in').toBeNull();
      expect(container.querySelector('.chat-crumb')).toHaveTextContent('project-a');
      rerender(<SessionHeaderHost {...props({ session: null, fallback: guess })} />);
      expect(caret(container), 'no crumb typed in as the row leaves').toBeNull();
      expect(container.querySelector('.chat-crumb')?.textContent).toBe('project');
    } finally { vi.useRealTimers(); }
  });

  it('a present row renamed still types its new name in', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<SessionHeaderHost {...props({ session: wsRow({ name: null }) })} />);
      rerender(<SessionHeaderHost {...props({ session: wsRow() })} />);
      expect(caret(container), 'the rename types in').not.toBeNull();
      expect(container.querySelector('.chat-title-text [role="img"]')).toHaveAttribute('aria-label', 'tidy-up');
    } finally { vi.useRealTimers(); }
  });
});

describe('a turn that has been running for over an hour', () => {
  it('counts hours, not 90 minutes', () => {
    // `clock`'s h arm. A turn this long is exactly the one an operator is
    // deciding whether to interrupt, and `90:12` reads as a minute count
    // nobody can place.
    const at = Date.now() - (3600_000 + 12 * 60_000 + 7_000);
    renderHeader({ status: 'busy', statusUpdatedAt: at,
                   session: fleetSession({ status: 'busy', bucket: 'working', bucketSince: at }) });
    expect(screen.getByText(/working · 1:12:0\d/)).toBeInTheDocument();
  });
});

describe('the session menu', () => {
  it('opens, offers History, and closes on the scrim without acting', () => {
    // The menu's own `onClose` was an uncovered function, and so was the
    // History row's handler. A menu that cannot be dismissed is a menu that
    // owns the screen.
    const p = renderHeader();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByText('History'));
    expect(p.onOpenHistory).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByTestId('sheet-overlay'));
    expect(p.onOpenHistory, 'the dismissal acted on the menu').toHaveBeenCalledTimes(1);
    // The FLAG has to come down with the content: vaul closes its own view on
    // a scrim click whatever `onClose` does, and a sheet still told `open`
    // puts itself straight back up. So the claim is that the rows are gone
    // and STAY gone (measured — asserting only the callback left a no-op
    // `onClose` green).
    return waitFor(() => expect(screen.queryByText('History')).toBeNull());
  });
});

describe('the Escape binding ignores every other key', () => {
  it('a keystroke that is not Escape does not interrupt the turn', () => {
    // The handler is on the DOCUMENT while a turn is running, so every
    // keystroke in the app reaches it. Without the key check, typing would
    // kill the turn.
    stubPointer(true);
    const p = props({ status: 'busy' });
    render(<SessionHeaderHost {...p} />);
    fireEvent.keyDown(document, { key: 'a' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(p.onInterrupt, 'an ordinary keystroke interrupted the turn').not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(p.onInterrupt, 'the control: Escape still interrupts').toHaveBeenCalledTimes(1);
  });
});

// `background-aware-working` (D-5231; plan 2026-10-16-working-state-and-interruptions Task 1): the header says what
// the card says about delegated work a main Stop left running, and the chat pulse follows the server's BUCKET, so a
// wedged `busy` the ladder filed `done` stops pulsing and delegated work after a Stop keeps it.
describe('delegated background work (D-5231)', () => {
  const NEUTRAL = 'lane-a:project-a';
  const row = (over: Partial<FleetSession> = {}): FleetSession => baseSession({
    id: NEUTRAL, project: 'project-a', status: 'busy', bucket: 'working', hookState: 'done',
    statusUpdatedAt: Date.now() - 95 * 60_000, background: { count: 2, kinds: ['workflow'] }, ...over,
  });

  it('a working row with background reads `working · 2 in background`, the kinds in the title', () => {
    renderHeader({ status: 'busy', session: row() });
    const line = screen.getByText('working · 2 in background');
    expect(line.getAttribute('title')).toBe('in background: workflow');
  });

  it('the same row with no background keeps the elapsed clock', () => {
    renderHeader({ status: 'busy', session: row({ background: null }) });
    expect(screen.queryByText(/in background/)).not.toBeInTheDocument();
    expect(screen.getByText(/^working · /)).toBeInTheDocument();
  });

  it('a row the ladder filed `done` never shows the background words', () => {
    renderHeader({ status: 'busy', session: row({ bucket: 'done' }) });
    expect(screen.queryByText(/in background/)).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'finished' })).toBeInTheDocument();
    // Nor the kinds in a title: the row's `background` is still set (fleet.ts does not clear it once the live file
    // goes idle after the Stop), so only the `bucket === 'working'` gate keeps a stale title off the done line.
    const line = document.querySelector('.status-line');
    expect(line).not.toBeNull();
    expect(line!.textContent).toMatch(/^done/);
    expect(line!.hasAttribute('title')).toBe(false);
  });

  // The pulse rule is tested directly: `ChatList` renders through Virtuoso, which cannot measure in jsdom, so a
  // SessionScreen render never shows the trailing indicator whatever `busy` is (a vacuous assertion).
  it('the chat does not pulse on a wedged busy row whose bucket is `done`', () => {
    expect(chatPulsing(row({ bucket: 'done', background: null }), 'busy')).toBe(false);
  });

  it('the chat pulses on a busy row the ladder keeps `working` for its delegated work', () => {
    expect(chatPulsing(row(), 'busy')).toBe(true);
  });

  it('the chat pulses on a `working` row while the live word already reads idle (the bucket decides)', () => {
    expect(chatPulsing(row(), 'idle')).toBe(true);
  });

  it('before the snapshot row lands the live word decides, and a dead session never pulses', () => {
    expect(chatPulsing(null, 'busy')).toBe(true);
    expect(chatPulsing(null, 'idle')).toBe(false);
    expect(chatPulsing(row(), 'dead')).toBe(false);
  });
});

// D-5235 (spec 2026-10-16 §5.5; plan Task 5). The desktop Escape binding sits
// on the window, in the bubble phase, so the same keystroke that dismisses a
// sheet (Radix's dismiss, in its document capture listener, preventDefault()s
// without stopping propagation) reached it and interrupted the running turn.
// The operator closed a sheet and lost the turn.
//
// RED FIRST, measured 2026-10-16 against origin/main 0a06ebb9: the sheet case
// and the already-handled case failed (onInterrupt called once each); the
// nothing-open and textarea cases passed before and after, as they should.
//
// MUTATION TABLE (plan Task 5 Step 3; RUN 2026-10-16 on an isolated copy, each
// mutant applied, header + drawer-view run, restored and compared byte for byte;
// the open-dialog rows re-run 2026-10-17 with the window-dispatched case added):
//   the defaultPrevented check removed ......... RED: the already-handled case
//                                                (the sheet case stays green
//                                                through the open-dialog check)
//   the open-dialog check removed .............. RED: the open-sheet,
//                                                window-dispatched case (Radix
//                                                never sees that Escape, so only
//                                                the open-dialog check holds it)
//   both removed ............................... RED: the sheet case, the
//                                                already-handled case, the
//                                                window-dispatched case, and the
//                                                drawer's focus-elsewhere case
//   the textarea skip removed .................. RED: both textarea cases; the
//                                                drawer's terminal-focused case
//                                                stays GREEN (see drawer-view)
//   the textarea skip and both checks removed .. the drawer's terminal-focused
//                                                case is STILL green: xterm's
//                                                `cancel(e, true)` stops the
//                                                keydown's propagation, so it
//                                                never reaches the window
describe('Escape that closes a sheet never interrupts (D-5235)', () => {
  const neutral = baseSession({ id: 'project-a-quiet-basin', project: 'project-a', workdir: '/w' });

  it('a sheet is open with focus on a button inside it: Escape closes the sheet and interrupts nothing', () => {
    stubPointer(true);
    const onClose = vi.fn();
    const p = props({ session: neutral, status: 'busy' });
    render(
      <>
        <SessionHeaderHost {...p} />
        <Sheet open onClose={onClose} title="a sheet"><button type="button">inside</button></Sheet>
      </>,
    );
    const inside = screen.getByRole('button', { name: 'inside' });
    act(() => inside.focus());
    fireEvent.keyDown(inside, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(onClose, 'the control: Escape dismisses the sheet').toHaveBeenCalledTimes(1);
    expect(p.onInterrupt, 'closing the sheet interrupted the turn').not.toHaveBeenCalled();
  });

  it('an Escape something earlier already handled (defaultPrevented) interrupts nothing', () => {
    stubPointer(true);
    const p = props({ session: neutral, status: 'busy' });
    render(<SessionHeaderHost {...p} />);
    // What Radix's dismiss does: a document capture listener that prevents
    // the default and lets the event go on bubbling.
    const handled = (e: Event): void => { e.preventDefault(); };
    document.addEventListener('keydown', handled, { capture: true });
    try {
      fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    } finally {
      document.removeEventListener('keydown', handled, { capture: true });
    }
    expect(p.onInterrupt, 'an already-handled Escape interrupted the turn').not.toHaveBeenCalled();
  });

  it('a sheet is open and an Escape reaches the window without Radix preventing it: nothing is interrupted', () => {
    stubPointer(true);
    const p = props({ session: neutral, status: 'busy' });
    render(
      <>
        <SessionHeaderHost {...p} />
        <Sheet open onClose={vi.fn()} title="a sheet"><button type="button">inside</button></Sheet>
      </>,
    );
    // Dispatched straight on window: Radix's document listener never sees it,
    // so its default is not prevented and only the open-dialog check holds it.
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(p.onInterrupt, 'an Escape with a sheet open interrupted the turn').not.toHaveBeenCalled();
  });

  it('with nothing open, Escape still interrupts, once', () => {
    stubPointer(true);
    const p = props({ session: neutral, status: 'busy' });
    render(<SessionHeaderHost {...p} />);
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(p.onInterrupt).toHaveBeenCalledTimes(1);
  });

  it('with focus in a textarea, Escape does not interrupt (unchanged)', () => {
    stubPointer(true);
    const p = props({ session: neutral, status: 'busy' });
    render(<><textarea data-testid="box" /><SessionHeaderHost {...p} /></>);
    const box = screen.getByTestId('box');
    act(() => box.focus());
    fireEvent.keyDown(box, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(p.onInterrupt).not.toHaveBeenCalled();
  });
});

// `interrupt-and-restart-causes-recorded` (D-5237; plan 2026-10-16-working-state-and-interruptions Task 8): the
// header names a recent process end as the card does, for an hour.
describe('a recent restart is named (D-5237)', () => {
  const row = (over: Partial<FleetSession> = {}): FleetSession => baseSession({
    id: 'lane-a:project-a', project: 'project-a', ...over,
  });
  // Wave D: the restart chip is the overview card's Session section's; the header's fault is the row's marker.
  it('an oom end 3 minutes ago reads `restarted · out of memory · 3m ago`', () => {
    renderHeader({ status: 'idle', card: true, session: row({ lastEnd: { at: Date.now() - 3 * 60_000 - 5_000, cause: 'oom' } }) });
    const chip = screen.getByText('restarted · out of memory · 3m ago');
    expect(chip.closest('[data-restart]')?.getAttribute('data-restart')).toBe('oom');
  });
  it('after an hour, or with no end, nothing', () => {
    renderHeader({ status: 'idle', card: true, session: row({ lastEnd: { at: Date.now() - 61 * 60_000, cause: 'oom' } }) });
    expect(screen.queryByText(/^restarted · /)).not.toBeInTheDocument();
  });
});

// `with-coordinator-state` (D-5296; plan Task 7): the header reads the same
// words as the card, in the calm (idle) tint, and the dialog stays answerable
// from the session screen: the operator can still answer first.
describe('the quiet "with coordinator" state (D-5296)', () => {
  const WC = { kind: 'question' as const, parentId: 'project-a-calm-mesa', since: 4000, notifyAt: 184_000 };
  const held = (over: Partial<FleetSession> = {}): FleetSession => baseSession({
    id: 'project-a-quiet-basin', project: 'project-a', workspace: 'quiet-basin', workdir: '/data/projects/project-a/quiet-basin',
    status: 'idle', hookState: 'waiting', bucket: 'working', bucketSince: 4000, withCoordinator: WC, ...over,
  });

  for (const width of [360, 390, 1280, 1920]) {
    it(`reads "with coordinator · calm-mesa" in the calm tint at ${width} px`, () => {
      window.innerWidth = width;
      window.dispatchEvent(new Event('resize'));
      renderHeader({ session: held(), status: 'idle' });
      const line = document.querySelector('.status-line');
      expect(line?.textContent).toBe('with coordinator · calm-mesa');
      expect(line?.className).toContain('status-line--idle');
      expect(line?.getAttribute('title')).toContain('You can still answer it yourself.');
    });
  }

  // Layout is not measurable in jsdom: the widths above prove the words, and
  // these rules are what the browser measurements (browser/session-header) depend on. The word sits beside the dot;
  // the title column may shrink to the column instead of pushing the name under the keycaps. The name no longer
  // ellipsises (desktop polish T3c, D-6333): it may break inside rather than clip.
  it('the header rules: the word stays beside the dot, and no name is clipped', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { ruleIn, declValue, stripComments } = await import('./cssRule');
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'session', 'chat.css'), 'utf8'));
    // Wave D: the status sits in the header's one line, in `.chat-status` (it was the meta row's first item).
    const name = ruleIn(css, '.chat-status .status-line-name');
    expect(declValue(name, 'overflow-wrap')).toBe('anywhere');
    expect(declValue(name, 'overflow')).toBeNull();
    expect(declValue(name, 'text-overflow')).toBeNull();
    expect(declValue(name, 'white-space')).toBeNull();
    expect(declValue(ruleIn(css, '.chat-status .status-line--coordinator'), 'max-width')).toBe('calc(100% - 8px - var(--sp-2))');
    expect(declValue(ruleIn(css, '.chat-status'), 'min-width')).toBe('0');
    renderHeader({ session: held(), status: 'idle' });
    expect(document.querySelector('.status-line--coordinator .status-line-name')?.textContent).toBe('· calm-mesa');
  });

  it('without the field the header reads the ordinary working word', () => {
    renderHeader({ session: held({ withCoordinator: null }), status: 'idle' });
    expect(document.querySelector('.status-line')?.textContent).not.toContain('with coordinator');
  });

  it('the DialogSheet still opens from the session screen while the parent holds the question', () => {
    const store = createSessionStore('project-a-quiet-basin', {
      makeSocket: fakeSocket,
      api: { prompt: vi.fn().mockResolvedValue(undefined) },
    });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => { fleet.setState({ sessions: [held()], conn: 'open' }); });
    render(<SessionScreen id="project-a-quiet-basin" store={store} fleet={fleet} />);
    act(() => {
      store.setState({
        uuid: 'u1', status: 'idle', askFrameSeen: true,
        dialog: {
          id: 'd-1', title: 'Which branch?',
          options: [{ index: 1, label: 'main' }, { index: 2, label: 'release' }],
          selectedIndex: 1, parsed: true, raw: '❯ 1. main\n  2. release',
        },
      });
    });
    expect(document.querySelector('.status-line')?.textContent).toBe('with coordinator · calm-mesa');
    expect(screen.getByText('Which branch?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /release/ })).toBeInTheDocument();
  });

  // The guard that keeps the words off any bucket but `working`: the server
  // keeps the field on a dead row, or an idle one whose asks row is still held.
  it('a dead row with the field set reads its dead word, never the coordinator words', () => {
    renderHeader({ session: held({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' }), status: 'dead' });
    const line = document.querySelector('.status-line');
    expect(line?.textContent).not.toContain('with coordinator');
    expect(line?.className).not.toContain('status-line--coordinator');
    expect(line?.className).toContain('status-line--dead');
  });

  it('an idle row with the field set reads its idle word, never the coordinator words', () => {
    renderHeader({ session: held({ bucket: 'idle' }), status: 'idle' });
    const line = document.querySelector('.status-line');
    expect(line?.textContent).toMatch(/^idle/);
    expect(line?.className).not.toContain('status-line--coordinator');
  });

  // Review 1078 F7 (desktop polish T3c, D-6333): the branch chip's text had a 22ch cap; it is gone at every width.
  // `declaredValues` reads every rule whose subject is a chip's text, inside a media block or not, so a cap restored
  // at the desk (or below 900) on either skin's header stylesheet reds.
  it("no rule caps a chip's text width, the branch's included, at any width", async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { declaredValues, stripComments } = await import('./cssRule');
    const read = (...p: string[]): string => stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', ...p), 'utf8'));
    const chat = read('session', 'chat.css');
    // The chip's own text rule is still there, so the scan below reads something (a renamed class throws here).
    expect(declaredValues(chat, '.metachip-text', 'overflow-wrap')).toEqual(['anywhere']);
    for (const css of [chat, read('skins', 'refined', 'refined.css')]) {
      for (const sel of ['.metachip-text', '.metachip--branch .metachip-text']) {
        let values: string[] = [];
        try { values = declaredValues(css, sel, 'max-width'); } catch { /* no rule targets it in this sheet */ }
        expect(values.filter((v) => v !== 'none'), `${sel} max-width`).toEqual([]);
      }
      // A cap on the pill itself is the same cap by another door: the text wraps inside it and nothing overflows
      // (C12 item 2). The pill may be held to its row, never to a width of its own.
      for (const sel of ['.metachip', '.metachip--branch']) {
        let values: string[] = [];
        try { values = declaredValues(css, sel, 'max-width'); } catch { /* no rule targets it in this sheet */ }
        expect(values.filter((v) => v !== 'none' && v !== '100%'), `${sel} max-width`).toEqual([]);
      }
    }
  });

  // D-5390, reversed by desktop polish T3c (D-6333): a `<wrapper>-<project>` main-checkout parent keeps its whole id,
  // which at 360 and 390 px is wider than the column. The name no longer ellipsises: it shows whole (breaking inside
  // only when it alone is wider than its row), and the full id stays on `title`.
  it('a long `<wrapper>-<project>` parent is never clipped, the full id on title', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { ruleIn, declValue, stripComments } = await import('./cssRule');
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'session', 'chat.css'), 'utf8'));
    const rule = ruleIn(css, '.chat-status .status-line-name');
    expect(declValue(rule, 'overflow')).toBeNull();
    expect(declValue(rule, 'text-overflow')).toBeNull();
    expect(declValue(rule, 'display')).toBe('inline-block');
    expect(declValue(rule, 'max-width')).toBe('100%');
    renderHeader({ session: held({ withCoordinator: { ...WC, parentId: 'wrapper-two-project-a' } }), status: 'idle' });
    expect(document.querySelector('.status-line-name')?.textContent).toBe('· wrapper-two-project-a');
    expect(document.querySelector('.status-line')?.getAttribute('title')).toContain('wrapper-two-project-a');
  });

  // The chat's working pulse stands down while the parent holds the question,
  // so it agrees with the header's calm tint.
  it('the chat does not pulse while the parent holds the question', () => {
    expect(chatPulsing(held(), 'idle')).toBe(false);
    expect(chatPulsing(held({ withCoordinator: null }), 'idle')).toBe(true);
  });
});

// D-5242 (plan Task 18): the session's own screen never shows "not running" above "Waking…".
describe('the header of a hibernated row (D-5242)', () => {
  const AT = Date.now() - 6 * 3_600_000;
  it('a dead row with hibernatedAt reads `hibernated` with the calm dot, never "not running"', () => {
    renderHeader({ status: 'dead', session: hibernatedSession(AT, { id: 'project-a-quiet-basin', project: 'project-a' }) });
    // D-5545: the card's own words, its age included (`hibernated · 6h`), so the header never says less.
    expect(screen.getByText('hibernated · 6h')).toBeInTheDocument();
    expect(screen.queryByText('not running')).toBeNull();
    const dot = screen.getByRole('img', { name: 'hibernated' });
    expect(dot.className).toMatch(/dot--idle/);
    // The word wears the calm ink too, not the dead tone: colour must not contradict "Waking…" below.
    const line = screen.getByText('hibernated · 6h').closest('.status-line');
    expect(line?.className).toMatch(/status-line--idle/);
    expect(line?.className).not.toMatch(/status-line--dead/);
  });

  it('the stream saying dead over a sleeping row still reads hibernated', () => {
    renderHeader({ status: 'dead', session: hibernatedSession(AT, { id: 'project-a-quiet-basin', project: 'project-a' }) });
    expect(screen.queryByRole('img', { name: 'not running' })).toBeNull();
  });

  it('a dead row without hibernatedAt still reads "exited" (the lamp: "not running")', () => {
    renderHeader({ status: 'dead', session: fleetSession({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' }) });
    // D-5545: the word is the card's (`exited`, headerStatusWord); the lamp still speaks `not running`.
    expect(screen.getByText('exited')).toBeInTheDocument();
    expect(screen.queryByText('hibernated')).toBeNull();
  });
});

// — D-5527: a coordinated workspace says, in words, whose code it works on and who coordinates it —

describe('SessionScreen: the coordination line (D-5527)', () => {
  const CHILD = 'lane-b-project-b-quiet-river';
  const COORD = 'lane-a-project-a';
  const run41 = {
    id: 41, program: 'port-api', programTitle: 'Port the API', wave: 5, waveOf: 7,
    project: 'project-b', homeProject: 'project-b', sessionId: CHILD, workspace: 'quiet-river', branch: null,
    state: 'dispatched', kind: 'work', reviews: null, claimedBy: COORD, resumed: true, clearedAt: null,
    openedAt: 1_800_000_000_000, dispatchStartedAt: null, dispatchedAt: null, closedAt: null, handoffCommit: null,
    items: { done: 0, total: 0 }, unreadMail: 0,
    health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null,
              briefQueued: true, clearError: null, coordKickoffPendingSince: null }, childReclaim: null, reviewCap: null, hadChild: false,
  } as const;
  const mount = (sessions: FleetSession[], runs: readonly (typeof run41)[] = [run41]) => {
    const store = createSessionStore(CHILD, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
    const fleet = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      // A frame as a current server sends it (D-7182, C7d): each session carries the run binding over these runs.
      fleet.setState({ sessions: withRunBinding(sessions, runs), runs: runs.map((r) => ({ ...r })), runsFrameSeen: true, conn: 'open' });
    });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={CHILD} store={store} fleet={fleet} /></>);
    // Wave D: the coordination line and the details are the overview card's (its Programme and Session sections).
    openOverview();
  };
  const child = baseSession({
    id: CHILD, project: 'project-b', workspace: 'quiet-river', role: 'child',
    child: { kind: 'child', runId: 39 }, boardProject: 'project-a',
  });

  // D-5545: the coordination row is clause boxes with NO separator glyph (a wrapped line never starts with a lone
  // `·`); the programme and the coordinator are links, the coordinator with its state; the run number is a detail.
  // The clauses, less the programme's Goals door, which the card's Programme section draws last on the line (wave D).
  const parts = (): string[] => [...document.querySelectorAll('.chat-coord > *:not(.chat-coord-goals)')].map((e) => e.textContent ?? '');
  // The details are drawn in full in the card: no door to open (wave D).
  const openDetails = (): void => { expect(screen.queryByRole('button', { name: 'Session details' })).toBeNull(); };

  it('a cross-project child: whose code, then its programme and its coordinator as links, the run in the details', () => {
    mount([baseSession({ id: COORD, project: 'project-a', name: 'the coordinator', role: 'coordinator' }), child]);
    expect(parts()).toEqual(['works on project-b', '≡port-api · wave 5 of 7', '⤴coordinator the coordinator · idle']);
    for (const p of parts()) expect(p.trimStart().startsWith('·')).toBe(false);
    // The programme's Goals door, last on the line, once.
    expect(document.querySelector('.chat-coord > :last-child')?.classList.contains('chat-coord-goals')).toBe(true);
    expect(document.querySelectorAll('.chat-coord-goals')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Open the run board — port-api · wave 5 of 7' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open the coordinator — the coordinator' })).toBeInTheDocument();
    // ONE sentence with the fleet row's (`runSentence`): a work run "does one wave".
    expect(document.querySelector('.chat-coord')).toHaveAttribute('title',
      'this workspace does one wave of Port the API on project-b’s code for the coordinator; it is stopped or reclaimed when the wave is done');
    openDetails();
    expect(screen.getByText('run #41')).toBeInTheDocument();
  });

  it('a coordinator the fleet does not carry is named by the project it coordinates from, and is no link', () => {
    mount([child]);
    expect(parts()).toEqual(['works on project-b', '≡port-api · wave 5 of 7', 'coordinated from project-a']);
    expect(screen.queryByRole('button', { name: /Open the coordinator/ })).toBeNull();
  });

  it('names the ACTIVE run, never a closed one the store still holds with a higher id', () => {
    const closed = { ...run41, id: 45, wave: 6, state: 'done', closedAt: 1_800_000_100_000 } as unknown as typeof run41;
    mount([baseSession({ id: COORD, project: 'project-a', name: 'the coordinator', role: 'coordinator' }), child], [run41, closed]);
    expect(parts()).toContain('≡port-api · wave 5 of 7');
    openDetails();
    expect(screen.getByText('run #41')).toBeInTheDocument();
    expect(screen.queryByText('run #45')).toBeNull();
  });

  it('a session nobody coordinates has no coordination line — the no-regression baseline', () => {
    mount([baseSession({ id: CHILD, project: 'project-b' })], []);
    expect(document.querySelector('.chat-coord')).toBeNull();
  });
});

describe('the header doors carry words (desktop polish T3c, D-6333)', () => {
  const withPr = (number: number | null, phase: 'open' | 'none' = 'open'): FleetSession => fleetSession({
    workspace: 'quiet-basin', name: 'tidy-up', branch: 'ws/quiet-basin',
    pr: {
      phase, number, url: null, title: null, checks: null, checkNames: null, ahead: 1, reason: null,
      checkedAt: null, mergedAt: null, retryAt: null,
    },
  });

  it('below 900 the doors are glyphs with a title, and the More sheet names each', async () => {
    stubPointer(false);
    const p = props({ session: withPr(5) });
    const { container } = render(<SessionHeaderHost {...p} />);
    const cap = (cls: string): HTMLElement => container.querySelector<HTMLElement>(`.chat-head .${cls}`)!;
    // Each door keeps its accessible name and gains a title; the glyph stays aria-hidden and the word is a span of
    // its own, which the stylesheet shows from 900 only.
    expect(cap('keycap--term')).toHaveAttribute('aria-label', 'Terminal');
    expect(cap('keycap--term')).toHaveAttribute('title', 'Terminal');
    expect(cap('keycap--more')).toHaveAttribute('aria-label', 'More');
    expect(cap('keycap--more')).toHaveAttribute('title', 'More');
    for (const c of ['keycap--term', 'keycap--more']) {
      // The glyph itself (the door's one span that is not its word) is what must stay hidden (review 1078 F4).
      const glyph = cap(c).querySelector(':scope > span:not(.keycap-word)');
      expect(glyph?.textContent).toBe(c === 'keycap--term' ? '>_' : '⋯');
      expect(glyph).toHaveAttribute('aria-hidden', 'true');
      expect(cap(c).querySelector('.keycap-word')?.textContent).toBe(c === 'keycap--term' ? 'Terminal' : 'More');
    }
    // The words are display:none below 900 and shown from it: the stylesheet is what draws them.
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { ruleIn, atBlock, declValue, stripComments } = await import('./cssRule');
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'session', 'chat.css'), 'utf8'));
    expect(declValue(ruleIn(css, '.chat-head .keycap-word'), 'display')).toBe('none');
    expect(declValue(ruleIn(atBlock(css, '@media (min-width: 900px)'), '.chat-head .keycap-word'), 'display')).not.toBe('none');
    // The More sheet lists every door with its word, through the one menu: Terminal among them (wave 229: no PR door).
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const rows = Array.from(document.querySelectorAll('.menu-item'));
    const byCommand = (id: string): Element | undefined => rows.find((r) => r.getAttribute('data-command') === id);
    expect(byCommand('open-terminal')?.querySelector('.menu-label')?.textContent).toBe('Terminal');
    expect(byCommand('session-pr')).toBeUndefined();
    // And they run: Terminal opens the drawer and closes the sheet (review 1078 F5).
    expect(screen.getByTestId('sheet-overlay')).toBeInTheDocument();
    fireEvent.click(byCommand('open-terminal')!);
    expect(p.onOpenTerminal).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('sheet-overlay')).not.toBeInTheDocument());
  });

  // Wave 229: the PR cap is drawn by the overview card's PR section alone, outside `.chat-head`, where it shows its legend
  // (`#5`) and nothing else. The header's word swap for it went with the header's door: the cap carries no word span, and
  // the sheet keeps no header-only PR rule.
  it("the card's PR cap draws its legend alone, and the sheet keeps no header-only PR rule", async () => {
    const { container } = render(<PrKeycap pr={withPr(5).pr} onOpen={() => {}} />);
    const cap = container.querySelector<HTMLElement>('.keycap--pr')!;
    expect(cap.querySelector('.pr-legend')?.textContent).toBe('#5');
    expect(cap.querySelector('.keycap-word')).toBeNull();
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { stripComments } = await import('./cssRule');
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'session', 'chat.css'), 'utf8'));
    expect(css).not.toMatch(/\.chat-head \.keycap--pr/);
    expect(css).not.toMatch(/\.keycap--pr[^{,]*\.keycap-word/);
  });
});
