// AccountsScreen (route `/accounts`, Task 6 of Build 3 PR G) — the expansion
// of the existing /api/accounts pipeline the strip already renders compactly.
// Reuses accounts-strip.test.tsx's own fixture shape and %/reset/— cases
// deliberately: the three-way is the strip's contract, not a new one, and a
// second copy of the fixtures would only let the two drift apart unnoticed.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AccountUsage, FleetSession } from '../../shared/api';
import { fleetSession, DEAD_LIFECYCLE } from './fleetFixture';
import { ToastHost } from '@overlord/ui';
import { AccountsScreen } from '../src/screens/AccountsScreen';
import { ApiError, api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { useFleetStore } from '../src/stores/fleet';
import { atBlock, declValue, ruleIn } from './cssRule';
import { TEST_ROSTER } from './rosterFixture';
import { ACCOUNT_CAPS, type AccountsConnect } from '../../shared/api';
import type { RosterWire } from '../../shared/api';

const fleetCss = readFileSync(path.join(import.meta.dirname, '..', 'src', 'fleet', 'fleet.css'), 'utf8');

const nowSec = Math.floor(Date.now() / 1000);

const acct = (over: Partial<AccountUsage>): AccountUsage => ({
  wrapper: 'claude', five: 0, seven: 0, ts: nowSec - 3600,
  fiveResetAt: null, sevenResetAt: null,
  fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false, ...over,
});

const sess = (over: Partial<FleetSession> = {}): FleetSession => (fleetSession({ workspace: 'quiet-basin', branch: 'ws/quiet-basin', ...over }));

/** Puts a well-formed accounts answer in the app-wide fleet store, where the screen reads it: the store is the one
 *  `/api/accounts` reader and the screen runs no poll (C8, D-6440). A case about a failed, malformed or late answer
 *  drives the store's real read instead (`readAccounts`), so the store's own rule is what it measures. */
const stubAccounts = (
  accounts: AccountUsage[],
  projected: { wrapper: string; score: number } | null = null,
  roster = TEST_ROSTER,
): void => {
  act(() => { useFleetStore.setState({ usage: accounts, projected, roster }); });
};

/** The app-wide store's one read, answered by whatever `api.accounts` spy the case set. */
const readAccounts = async (): Promise<void> => { await act(() => useFleetStore.getState().refreshAccounts()); };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  navigate('/');
  act(() => useFleetStore.setState({
    sessions: [], conn: 'connecting', notices: [], blocked: false,
    usage: null, projected: undefined, roster: [], lanes: null, accountsConnect: null,
  }));
});

// Review fix: `accounts === null` ("no poll has landed yet") used to fall
// through to the same row-rendering path as a landed, empty response — every
// row found `a === null` and printed "last reported —", stating as fact that
// no telemetry has EVER landed when the truth is the screen never got an
// answer. Mirrors the projection line's own three-state discipline a few
// lines up in the component, which this used to be the one place that broke.
describe('AccountsScreen — the waiting state, before any poll answers (review fix)', () => {
  it('never asserts "last reported —" before the first poll resolves', () => {
    // The store before any answer has landed (`usage: null`), asserted on
    // synchronously right after render.
    render(<AccountsScreen />);
    expect(screen.queryByText(/last reported/i)).not.toBeInTheDocument();
    // The house waiting state (Skeleton), not four confident "—" rows.
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0);
  });

  it('stays in the waiting state when /api/accounts fails, rather than reporting on accounts it never heard from', async () => {
    // The reviewer's exact scenario: the fleet host is up but the route
    // 500s (or the PWA opened offline / mid restart). The store's read
    // writes nothing on failure, so `usage` stays `null` for as long as
    // every attempt keeps failing.
    vi.spyOn(api, 'accounts').mockRejectedValue(new Error('fleet host down'));
    render(<AccountsScreen />);
    await readAccounts();
    expect(screen.queryByText(/last reported —/i)).not.toBeInTheDocument();
  });
});

// The narrow exception to the invariant below, and it does not weaken it: that
// one says every ACCOUNT gets a row, and a roster entry the operator declared
// `hidden` is not an account. It exists because `parseRoster` demands exactly
// one `upstream` entry to name the Claude Code binary, and on a box where that
// binary's config dir is driven by another tool the entry holds no login of the
// operator's. Presenting it as an account — with usage bars it can never fill —
// states something false on the one screen whose whole job is "show me my
// accounts".
describe('AccountsScreen — a roster entry the operator declared plumbing', () => {
  it('renders no row for it, while every real account still gets one', async () => {
    const roster = TEST_ROSTER.map((a) => (a.id === 'claude' ? { ...a, hidden: true } : a));
    stubAccounts([acct({ wrapper: 'claude9', five: 12, seven: 4 })], null, roster);
    render(<AccountsScreen />);
    // The real accounts, including the overflow lane and ones telemetry has
    // never mentioned — the invariant below, unchanged.
    expect(await screen.findByText('team·alt')).toBeInTheDocument();
    expect(screen.getByText('team·b')).toBeInTheDocument();
    expect(screen.getByText('gpt')).toBeInTheDocument();
    expect(screen.getByText('team·d')).toBeInTheDocument();
    // The plumbing entry: no row.
    expect(screen.queryByText('team·max')).not.toBeInTheDocument();
  });

  // ABSENCE-PERMITS, the wire rule this field ships under: a PWA talking to a
  // server built before `hidden` existed receives entries without the key, and
  // must render every one of them. `rosterWrapperIds` tests `=== true` for
  // exactly this reason, and truthiness would have been indistinguishable here.
  it('renders every entry when the server omits hidden entirely (older wire)', async () => {
    const older = TEST_ROSTER.map(({ id, label, hue, homeAble }) => ({ id, label, hue, homeAble })) as typeof TEST_ROSTER;
    stubAccounts([acct({ wrapper: 'claude', five: 3, seven: 2 })], null, older);
    render(<AccountsScreen />);
    expect(await screen.findByText('team·max')).toBeInTheDocument();
    expect(screen.getByText('gpt')).toBeInTheDocument();
  });
});

describe('AccountsScreen — every account, never hidden', () => {
  it('renders a row for every known account, including one with no telemetry at all', async () => {
    // Only claude ever reported; claude9/claude-acme/gpt are absent from the
    // wire entirely (never run, never markered) — the strip would simply
    // never show them, but "show me my accounts" means they still get a row.
    stubAccounts([acct({ wrapper: 'claude', five: 12, seven: 4 })]);
    render(<AccountsScreen />);
    expect(await screen.findByText('team·max')).toBeInTheDocument();
    expect(screen.getByText('team·alt')).toBeInTheDocument();
    expect(screen.getByText('team·b')).toBeInTheDocument();
    expect(screen.getByText('gpt')).toBeInTheDocument();
  });

  it('shows a disabled lane greyed with its reason — never drops the row', async () => {
    stubAccounts([
      acct({ wrapper: 'claude', five: 30 }),
      acct({ wrapper: 'claude9', five: null, seven: null, ts: null, disabled: true }),
    ]);
    render(<AccountsScreen />);
    expect(await screen.findByText('team·alt')).toBeInTheDocument();
    // Its word and its source (accounts plan Task A2): Off, "Off on the fleet host".
    const offRow = screen.getByText('team·alt').closest('[data-disabled]') as HTMLElement;
    expect(within(offRow).getByText('Off')).toBeInTheDocument();
    expect(within(offRow).getByText('Off on the fleet host')).toBeInTheDocument();
    // The enabled account carries no such note.
    const claudeRow = screen.getByText('team·max').closest('[data-disabled]');
    expect(claudeRow).toHaveAttribute('data-disabled', 'false');
  });

  // Whole-branch review: `data-disabled` had no CSS consumer at all (the two
  // row-selector assertions above were its only reason to exist) — a lane
  // disabled while its own telemetry sat at crit-red kept a solid red 5h/7d
  // bar forever, since nothing runs on a disabled lane to refresh it. The
  // row's loudest element reported live pressure on an account the same row
  // calls switched off. `limitBand`/`data-band` are untouched on purpose —
  // the frozen reading is real data, not something to hide — only the
  // meter's `off` neutralizes its COLOR.
  it('mutes a disabled lane\'s meter fill even when its frozen reading is crit-red', async () => {
    stubAccounts([acct({ wrapper: 'claude', five: 92, disabled: true })]);
    render(<AccountsScreen />);
    const claudeRow = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(claudeRow).toHaveAttribute('data-disabled', 'true');
    // The band itself still reports crit (the greying is the meter's `off`,
    // not a change to limitBand's own classification). That the fill really
    // is off is meter.test.tsx's case, which replaced this file's read of a
    // fleet.css override the meter made unnecessary (D-5098).
    expect(claudeRow.querySelector(".acct-meter[data-band='crit']")).not.toBeNull();
  });
});

describe('AccountsScreen — the 0%/0% inferred/— three-way (accounts-strip.test.tsx\'s own fixtures)', () => {
  it('shows an inferred zero as 0% named as reset and inferred, a measured zero as 0%, and an unmeasured window as —', async () => {
    stubAccounts([
      acct({
        wrapper: 'claude', five: 0, fiveResetAt: nowSec - 60, fiveRolledOver: true,
        seven: 57, sevenRolledOver: false,
      }),
      acct({
        wrapper: 'claude9', five: 0, fiveResetAt: nowSec + 9000, fiveRolledOver: false,
        seven: null, sevenRolledOver: false,
      }),
    ]);
    render(<AccountsScreen />);
    // Rows are scoped with `within` — the screen also renders claude-acme and
    // gpt as blank (never-reported) rows in the same fixture, each carrying
    // its OWN unmeasured "—", so an unscoped getByText('—') is ambiguous by
    // construction here. That is exactly the "never hides it" behaviour under
    // test elsewhere in this file; this block only asserts the three-way.
    const claudeRow = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    // rolled-over 5h: prints 0% (R48), and its spoken words say the window reset and the 0% is inferred
    expect(within(claudeRow).getByText(/inferred: the window reset/)).toBeInTheDocument();
    expect(within(claudeRow).getByText('0%', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
    expect(within(claudeRow).getByText('57%')).toBeInTheDocument();    // measured 7d

    const claude9Row = screen.getByText('team·alt').closest('[data-disabled]') as HTMLElement;
    expect(within(claude9Row).getByText('0%')).toBeInTheDocument();   // really-measured-at-zero 5h: one node, nothing inferred
    expect(within(claude9Row).queryByText(/inferred/)).toBeNull();
    // Scoped to the meters: the Not checked lamp's glyph is a `—` too, and says something else.
    const claude9Meters = claude9Row.querySelector('.acct-rows') as HTMLElement;
    expect(within(claude9Meters).getByText('—', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();    // never-measured 7d
    expect(within(claude9Row).getByText('not measured')).toBeInTheDocument();
  });
});

describe('AccountsScreen — freshness ("last reported")', () => {
  it('renders the age since the last telemetry sample', async () => {
    stubAccounts([acct({ wrapper: 'claude', ts: nowSec - 2 * 3600 })]);
    render(<AccountsScreen />);
    expect(await screen.findByText(/last reported 2h ago/i)).toBeInTheDocument();
  });

  it('renders — when a sample has never landed', async () => {
    stubAccounts([acct({ wrapper: 'claude', ts: null, five: null, seven: null })]);
    render(<AccountsScreen />);
    // Scoped to claude's row: claude9/claude-acme/gpt never reported at all in
    // this fixture either, so an unscoped query is ambiguous by construction
    // (the exact "never hides it" behaviour under test elsewhere in this file).
    const claudeRow = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(within(claudeRow).getByText(/last reported —/i)).toBeInTheDocument();
  });
});

describe('AccountsScreen — sessions on this account', () => {
  it('lists live sessions whose wrapper matches, and navigates to /s/:id on tap', async () => {
    stubAccounts([acct({ wrapper: 'claude' })]);
    act(() => useFleetStore.setState({
      conn: 'open',
      sessions: [
        sess({ id: 'a', wrapper: 'claude', project: 'alpha', workspace: 'quiet-basin', name: 'alpha work' }),
        sess({ id: 'b', wrapper: 'claude9', project: 'beta', workspace: 'still-cove', branch: 'ws/still-cove' }),
      ],
    }));
    render(<AccountsScreen />);
    const claudeRow = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    const link = within(claudeRow).getByRole('button', { name: 'alpha work' });
    // The other account's session shows up under ITS OWN row (claude9, tested
    // implicitly by the label existing at all) but must not leak into claude's.
    expect(within(claudeRow).queryByText('ws/still-cove')).not.toBeInTheDocument();
    fireEvent.click(link);
    expect(location.pathname).toBe('/s/a');
  });

  // Review fix: `wrapper` alone used to be the whole predicate, so an
  // archived workspace or a session whose tmux is long gone (`status:
  // 'dead'`) rendered as if it were live load on the account — the exact
  // overstatement this screen exists to correct. Rider A §4 says "live
  // sessions"; `useFleetStore().sessions` is the whole registry-backed
  // array, archived rows and all (ArchiveScreen's own `archivedAt !== null`
  // filter is what pulls them out elsewhere).
  it('excludes archived and dead sessions from the count and list — only live load counts', async () => {
    stubAccounts([acct({ wrapper: 'claude' })]);
    act(() => useFleetStore.setState({
      conn: 'open',
      sessions: [
        sess({ id: 'live', wrapper: 'claude', name: 'still running' }),
        sess({ id: 'gone', wrapper: 'claude', name: 'old workspace', archivedAt: 100 }),
        sess({ id: 'dead', wrapper: 'claude', name: 'crashed pane', status: 'dead', lifecycle: DEAD_LIFECYCLE }),
      ],
    }));
    render(<AccountsScreen />);
    const claudeRow = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(within(claudeRow).getByRole('button', { name: 'still running' })).toBeInTheDocument();
    expect(within(claudeRow).queryByText('old workspace')).not.toBeInTheDocument();
    expect(within(claudeRow).queryByText('crashed pane')).not.toBeInTheDocument();
  });
});

describe('AccountsScreen — the projection line', () => {
  it('names the account ccd would land the next workspace on', async () => {
    stubAccounts([acct({ wrapper: 'claude', five: 10 })], { wrapper: 'claude', score: 10 });
    render(<AccountsScreen />);
    expect(await screen.findByText(/next workspace lands on team·max/i)).toBeInTheDocument();
  });

  it('falls back to naming the four HOME_ABLE lanes individually — never "all accounts" — when every one is disabled', async () => {
    stubAccounts([acct({ wrapper: 'claude', disabled: true })], null);
    render(<AccountsScreen />);
    expect(await screen.findByText('Next workspace: team·max, team·alt, team·b and team·d all disabled — nothing can take it'))
      .toBeInTheDocument();
  });
});

describe('AccountsScreen — back control', () => {
  it('has a back affordance like SessionScreen\'s (presence, not pixels)', async () => {
    stubAccounts([acct({ wrapper: 'claude' })]);
    render(<AccountsScreen />);
    const back = screen.getByRole('button', { name: /back to fleet/i });
    fireEvent.click(back);
    expect(location.pathname).toBe('/fleet');
  });
});

// The 44px tap floor for the two new controls this screen adds — the back
// chevron and a session chip. jsdom evaluates no stylesheet (vitest runs
// with `css: false`), so the scrape proves the rule exists off the shared
// token and the render proves the class is still on the element it
// describes; see test/cssRule.ts for why a text scrape is the tool here.
describe('AccountsScreen — tap targets', () => {
  it('.accounts-back is at least one tap tall, off the shared token', () => {
    // The floor is @overlord/ui's `BackButton` now, not a rule in this stylesheet
    // — `min-h-tap` resolves through theme.css's `--spacing-tap: var(--tap-min)`,
    // which theme-bridge.test.ts pins. The render assertion below is the half
    // that still proves the class reaches the element.
    const backButton = readFileSync(
      path.join(import.meta.dirname, '..', '..', 'ui', 'src', 'primitives', 'back-button.tsx'), 'utf8');
    expect(backButton).toContain('min-h-tap');
    expect(backButton).not.toContain('44px');
  });

  it('.accounts-back is the class the rendered back button carries', async () => {
    stubAccounts([acct({ wrapper: 'claude' })]);
    render(<AccountsScreen />);
    expect(screen.getByRole('button', { name: /back to fleet/i })).toHaveClass('accounts-back');
  });

  it('.accounts-session is at least one tap tall, off the shared token', () => {
    expect(declValue(ruleIn(fleetCss, '.accounts-session'), 'min-height')).toBe('var(--tap-min)');
  });

  it('.accounts-session is the class a rendered session chip carries', async () => {
    stubAccounts([acct({ wrapper: 'claude' })]);
    act(() => useFleetStore.setState({
      conn: 'open',
      sessions: [sess({ id: 'a', wrapper: 'claude', name: 'alpha work' })],
    }));
    render(<AccountsScreen />);
    expect(await screen.findByRole('button', { name: 'alpha work' })).toHaveClass('accounts-session');
  });
});

describe('an auth-dead lane', () => {
  it('renders switched off through the SAME data-disabled attribute, not a second one', async () => {
    // The affordance is EXTENDED, deliberately: `.accounts-row[data-disabled]`
    // already carries the greyed fill (fleet.css) and `.accounts-disabled-note`
    // already carries the note's type. A second attribute would mean a second
    // CSS rule, a second selector in every test, and two vocabularies for one
    // idea — "this lane cannot take work".
    stubAccounts([acct({ wrapper: 'claude', authDead: true })]);
    render(<AccountsScreen />);
    const row = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(row).toHaveAttribute('data-disabled', 'true');
  });

  it('says WHY it is off, and says something different from the operator switch', async () => {
    stubAccounts([acct({ wrapper: 'claude', authDead: true })]);
    render(<AccountsScreen />);
    // The one word (accounts plan Task A2): Signed out, from the 401, never the operator switch's Off.
    const row = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(within(row).getByText('Signed out')).toBeInTheDocument();
    expect(within(row).getByText('HTTP 401')).toBeInTheDocument();
    expect(within(row).queryByText(/Off on the fleet host/)).toBeNull();
  });

  it('names BOTH when both are true — an operator switch does not hide a measurement', async () => {
    stubAccounts([acct({ wrapper: 'claude', disabled: true, authDead: true })]);
    render(<AccountsScreen />);
    // Off outranks Signed out, and the card still names the measurement Off would otherwise hide.
    expect(await screen.findByText('Off on the fleet host · also signed out (HTTP 401)')).toBeInTheDocument();
  });

  it('an older server that omits the field renders the lane as normal', async () => {
    // Absence-permits, at the one reader. The offline snapshot and every stale
    // build depend on this: `=== true`, never truthiness.
    stubAccounts([{ ...acct({ wrapper: 'claude' }), authDead: undefined } as unknown as AccountUsage]);
    render(<AccountsScreen />);
    const row = (await screen.findByText('team·max')).closest('[data-disabled]') as HTMLElement;
    expect(row).toHaveAttribute('data-disabled', 'false');
  });
});

// ── THE POOL WRITE, and the roster read that refuses to trust a shape ──
//
// `account-pool-chip.test.tsx` pins what the chip RENDERS. What it does when
// tapped — and what the three answers of `setAccountPools` say — was the last
// uncovered region of this screen (15 statements at 79.72%). Each of those
// three is a different thing to tell the operator: it landed, it landed but
// this box has never heard of the account, or it did not land.
describe('AccountsScreen — tagging an account into a pool', () => {
  // A roster WITH a pool, because `poolOptions` is roster-derived: the list
  // offers only pools an account already belongs to (fleet.css's own note —
  // a free-text pool with no member would strand every constrained session).
  const POOLED = TEST_ROSTER.map((a) => (a.id === 'claude9' ? { ...a, pool: 'pool-a' } : a));

  const open = async (): Promise<void> => {
    stubAccounts([acct({ wrapper: 'claude' })], null, POOLED);
    render(<><AccountsScreen /><ToastHost /></>);
    fireEvent.click(await screen.findByTestId('acct-pool-chip-claude'));
  };

  it('the chip opens the editor rather than writing anything by itself', async () => {
    // A pool tag is a constraint on where work may be placed; a tap that
    // toggled it would be a placement rule changed by a brush of a thumb.
    const set = vi.spyOn(api, 'setAccountPools').mockResolvedValue({ ok: true, epoch: 7 });
    await open();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(set, 'opening the editor is not a write').not.toHaveBeenCalled();
  });

  it('says which pool it landed in', async () => {
    vi.spyOn(api, 'setAccountPools').mockResolvedValue({ ok: true, epoch: 7 });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /pool-a/ }));
    expect(await screen.findByText('claude is now in pool pool-a.')).toBeInTheDocument();
  });

  it('warns when the write landed on a box whose roster has never heard of the account', async () => {
    // `warning: 'unknown-account'` is NOT a failure: the central edge was
    // written and will reach the fleet, but this box cannot show the account
    // it now constrains. Said as an error because the operator's next read of
    // this screen will not reflect what they just did.
    vi.spyOn(api, 'setAccountPools').mockResolvedValue({ ok: true, epoch: 7, warning: 'unknown-account' });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /pool-a/ }));
    expect(await screen.findByText(/does not know that account yet/)).toBeInTheDocument();
  });

  it('says why a refused write was refused, in ccd\'s own words', async () => {
    vi.spyOn(api, 'setAccountPools').mockRejectedValue(
      new ApiError(502, { ok: false, error: 'ccd-failed', stderr: 'pool-edges.log is unwritable' }));
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /pool-a/ }));
    expect(await screen.findByText(/Couldn't set the pool — .*pool-edges\.log is unwritable/))
      .toBeInTheDocument();
  });
});

describe('AccountsScreen — a roster that comes back the wrong shape', () => {
  it('warns, and keeps whatever roster it already had', async () => {
    // `Array.isArray`, not a bare trust: a route answering bare `{}` hands
    // back `r.roster === undefined`, and a screen that assigned it would lose
    // every label, hue and pool chip at once — which reads as a fleet that
    // renamed itself rather than as a read that failed.
    //
    // ON THE FIRST POLL there is nothing to keep, and the assertion says so:
    // the row renders under its WRAPPER ID, because no roster has ever
    // landed. What the guard buys is the SECOND poll, measured below.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(api, 'accounts').mockResolvedValue(
      { accounts: [acct({ wrapper: 'claude' })], projected: null, roster: undefined as never });
    render(<AccountsScreen />);
    await readAccounts();
    expect(await screen.findByText('claude')).toBeInTheDocument();
    expect(warn, 'the one signal a protocol break gets').toHaveBeenCalledWith(
      expect.stringContaining('non-array roster'), expect.anything());
  });

  it('a BAD second poll cannot undo a good first one', async () => {
    // This is what the guard is for. The store re-polls on an interval; one
    // malformed answer mid-session must not strip the labels the operator has
    // been reading for an hour.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const accounts = vi.spyOn(api, 'accounts')
      .mockResolvedValueOnce({ accounts: [acct({ wrapper: 'claude' })], projected: null, roster: TEST_ROSTER })
      .mockResolvedValue({ accounts: [acct({ wrapper: 'claude' })], projected: null, roster: undefined as never });
    render(<AccountsScreen />);
    // The good first read is the screen's own on open (D-7180, W7 C7b Step 3), so the case lets it land.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByText('team·max')).toBeInTheDocument();
    await readAccounts();
    expect(accounts, 'the second, malformed read ran').toHaveBeenCalledTimes(2);
    expect(screen.getByText('team·max'),
      'the label survived a malformed answer, which is the whole of the guard').toBeInTheDocument();
  });
});

// D-5102: the accounts screen stands on the page scaffold.
describe('AccountsScreen on the page scaffold (D-5102)', () => {
  it('renders a PageScaffold with one h1, and Back to the fleet', () => {
    const { container } = render(<AccountsScreen />);
    expect(container.querySelector('[data-page-body]')?.className.split(/\s+/)).toContain('max-w-(--page-max)');
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveAccessibleName('Accounts');
    expect(screen.getByRole('button', { name: 'Back to fleet' })).toBeInTheDocument();
  });
});

// T2c (D-6329, Q14): a lane card opens the screen at its lane, `/accounts?lane=<id>`. The arrival is a PASSIVE effect
// keyed on the lane param and on whether that lane's row exists: the rows render only once the poll lands, and the
// shell's layout-effect pane reset (app.tsx) must run before the scroll, not after it.
describe('AccountsScreen — opens at a lane (?lane=<id>)', () => {
  const rowOf = (id: string): HTMLElement => {
    const el = document.querySelector<HTMLElement>(`.accounts-row[data-lane="${id}"]`);
    expect(el, `the row of lane ${id}`).not.toBeNull();
    return el!;
  };
  /** The elements `scrollIntoView` was called on, in order, with the options it got. */
  const spyScroll = (): { readonly calls: HTMLElement[]; readonly spy: ReturnType<typeof vi.spyOn> } => {
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    return { spy, get calls() { return spy.mock.contexts as HTMLElement[]; } };
  };
  const twoLanes = [acct({ wrapper: 'claude', five: 10, seven: 5 }), acct({ wrapper: 'claude9', five: 20, seven: 6 })];

  it("/accounts?lane=<id> scrolls that lane's row into view and focuses it, once", async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=claude9');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    await act(async () => {});     // the arrival's own state write (the accent edge) lands after the poll's render
    const row = rowOf('claude9');
    expect(scroll.calls).toEqual([row]);
    expect(scroll.spy).toHaveBeenCalledWith({ block: 'start' });
    expect(row).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(row);
    expect(row).toHaveAttribute('data-arrived', 'true');
    expect(rowOf('claude')).not.toHaveAttribute('data-arrived');
    // ONCE: the focus moves on arrival, not on every render. Move it away and re-render the screen (a fleet store
    // change re-renders it); neither the scroll nor the focus comes back.
    (document.activeElement as HTMLElement).blur();
    act(() => useFleetStore.setState({ sessions: [sess()] }));
    expect(scroll.calls).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
  });

  it('focuses without scrolling the page a second time (preventScroll)', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=claude9');
    spyScroll();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('the lane arrives after the poll lands', async () => {
    let land!: (r: Awaited<ReturnType<typeof api.accounts>>) => void;
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise((res) => { land = res; }));
    navigate('/accounts?lane=claude9');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    let read!: Promise<unknown>;
    await act(async () => { read = useFleetStore.getState().refreshAccounts(); await Promise.resolve(); });
    expect(scroll.calls, 'no row yet, so nothing to scroll to').toHaveLength(0);
    expect(document.activeElement).toBe(document.body);
    await act(async () => { land({ accounts: twoLanes, projected: null, roster: TEST_ROSTER }); await read; });
    expect(scroll.calls).toEqual([rowOf('claude9')]);
    expect(document.activeElement).toBe(rowOf('claude9'));
  });

  it('a second ?lane= on the same mount scrolls to the new lane, once', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=claude');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    expect(scroll.calls).toEqual([rowOf('claude')]);
    act(() => { navigate('/accounts?lane=claude9'); });
    expect(scroll.calls).toEqual([rowOf('claude'), rowOf('claude9')]);
    expect(document.activeElement).toBe(rowOf('claude9'));
    expect(rowOf('claude9')).toHaveAttribute('data-arrived', 'true');
    expect(rowOf('claude')).not.toHaveAttribute('data-arrived');
  });

  it('an unknown lane opens the screen at its top and moves no focus', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=no-such-lane');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    expect(scroll.calls).toHaveLength(0);
    expect(document.activeElement).toBe(document.body);
    expect(document.querySelector('[data-arrived]')).toBeNull();
  });

  it('a known lane, then an unknown one, then the first again scrolls to it once more', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=claude');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    await act(async () => {});
    expect(scroll.calls).toEqual([rowOf('claude')]);
    // The unknown lane arrives nowhere, and the record of the first follows the param: no edge left on the old row.
    act(() => { navigate('/accounts?lane=no-such-lane'); });
    expect(document.querySelector('[data-arrived]')).toBeNull();
    expect(scroll.calls).toHaveLength(1);
    // Back to the first: the shell's pane reset has put the pane at the top, so the row must arrive again.
    act(() => { navigate('/accounts?lane=claude'); });
    expect(scroll.calls).toEqual([rowOf('claude'), rowOf('claude')]);
    expect(rowOf('claude')).toHaveAttribute('data-arrived', 'true');
    expect(document.activeElement).toBe(rowOf('claude'));
  });

  // Chat reading Task L review 1606 F6 (desktop-polish Task C14, D-8110): this screen does not hold an arrival across a missing row.
  // A lane removed from the roster and usage while `?lane=` stays open, then restored under the same value, arrives again:
  // one scroll for each stay of the lane. The runs board's old arrival, unlike this Accounts case, was superseded by #2478.
  it('a lane hidden and then restored under the same ?lane= arrives again, once for each stay', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts?lane=claude9');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    await act(async () => {});
    expect(scroll.calls).toHaveLength(1);
    stubAccounts([twoLanes[0]!], null, TEST_ROSTER.filter((a) => a.id !== 'claude9'));
    expect(screen.queryByText('team·alt')).not.toBeInTheDocument();
    expect(document.querySelector('[data-arrived]')).toBeNull();
    expect(scroll.calls).toHaveLength(1);
    stubAccounts(twoLanes);
    await screen.findByText('team·alt');
    await act(async () => {});
    expect(scroll.calls).toEqual([rowOf('claude9'), rowOf('claude9')]);
    expect(rowOf('claude9')).toHaveAttribute('data-arrived', 'true');
  });

  it('the arrived row keeps a mark under forced colours, where the accent edge (a box-shadow) is dropped', () => {
    const forced = atBlock(fleetCss, '@media (forced-colors: active)');
    // Both states: arrived, and arrived while focused (the `:focus` outline reset is more specific than the first).
    for (const sel of ['.accounts-row[data-arrived]', '.accounts-row[data-arrived][tabindex="-1"]:focus']) {
      const rule = ruleIn(forced, sel);
      expect(declValue(rule, 'outline'), sel).toBe('2px solid CanvasText');
      expect(declValue(rule, 'outline-offset'), sel).toBe('-2px');
    }
  });

  it('with no ?lane= nothing scrolls or takes focus, and each row is still a programmatic focus target only', async () => {
    stubAccounts(twoLanes);
    navigate('/accounts');
    const scroll = spyScroll();
    render(<AccountsScreen />);
    await screen.findByText('team·alt');
    expect(scroll.calls).toHaveLength(0);
    expect(document.activeElement).toBe(document.body);
    expect(rowOf('claude')).toHaveAttribute('tabindex', '-1');
  });
});

// The Models act (model-class-advance wave R4, Task 20 as re-planned): the fold's one way into the Models sheet, on a Codex
// lane only (the roster's lane kind, managed or not: F10, the coordinator's ruling, D-8752), stood down under the same rule as its
// neighbours, and the sheet it opens reads the lane through the one hook. Neutral lane ids with rows of their own (F19).
describe('AccountsScreen: the fold\'s Models act', () => {
  const connectOf = (over: Partial<AccountsConnect> = {}): AccountsConnect =>
    ({ accountOps: 'available', gate: 'armed', origin: 'https', caps: [...ACCOUNT_CAPS], stepUpFreshUntil: Date.now() + 3_600_000, ...over });
  const LANES: RosterWire[] = [
    { id: 'lane-a', label: 'lane-a', hue: 'magenta', homeAble: false, hidden: false, pool: null, provider: 'openai', kind: 'codex', managed: true },
    { id: 'lane-b', label: 'lane-b', hue: 'cyan', homeAble: true, hidden: false, pool: null, provider: 'anthropic', kind: 'sign-in' },
    // A Codex lane ccrc only records (an external launcher): its kind is still codex, so its Models act is offered.
    { id: 'lane-c', label: 'lane-c', hue: 'blue', homeAble: false, hidden: false, pool: null, provider: 'openai', kind: 'codex', managed: false },
  ];
  const withLanes = (connect: AccountsConnect | null): void => {
    act(() => useFleetStore.setState({
      conn: 'open', usage: [acct({ wrapper: 'lane-b' }), acct({ wrapper: 'lane-a', five: null, seven: 12 }), acct({ wrapper: 'lane-c', five: null, seven: 3 })],
      roster: LANES, accountsConnect: connect, lanes: {}, sessions: [],
    }));
  };
  const card = (id: string): HTMLElement => document.querySelector(`.accounts-row[data-lane="${id}"]`) as HTMLElement;
  const modelsOf = (id: string): HTMLElement => within(card(id)).getByRole('button', { name: `Models for ${id}` });

  it('is drawn in a Codex lane\'s fold, named for its lane, and in no other lane\'s', async () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    withLanes(connectOf());
    render(<AccountsScreen />);
    expect(modelsOf('lane-a')).toHaveTextContent(/^Models$/);
    expect(within(card('lane-b')).queryByRole('button', { name: /^Models/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Models for / }).map((b) => b.getAttribute('aria-label')).sort())
      .toEqual(['Models for lane-a', 'Models for lane-c']);
  });

  it('is offered on a Codex lane that is NOT managed too (the roster\'s kind gates it, F10)', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    withLanes(connectOf());
    render(<AccountsScreen />);
    expect(card('lane-c')).not.toBeNull();
    expect(modelsOf('lane-c')).toBeEnabled();
  });

  it('is stood down where its neighbours are (a fleet that cannot run account ops), and absent before the gate answers', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    withLanes(connectOf({ accountOps: 'unsupported' }));
    render(<AccountsScreen />);
    expect(modelsOf('lane-a')).toBeDisabled();
    cleanup();
    withLanes(null);
    render(<AccountsScreen />);
    expect(screen.queryByRole('button', { name: /^Models/ })).toBeNull();
  });

  it('opens the sheet for that lane, which reads it once and acts through the api method', async () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const classes = { haiku: 'm-h', sonnet: 'm-s', opus: 'm-o', fable: null };
    const read = vi.spyOn(api, 'laneModels').mockResolvedValue({
      ok: true, lane: 'lane-a', models: { kind: 'read', revertHoldEnds: true, classes: Object.fromEntries(Object.entries(classes).map(([c, m]) => [c, { model: m, label: m, efforts: null }])),
        advance: {
          state: 'ok', detail: null, pending: null,
          classes: Object.fromEntries(Object.keys(classes).map((c) => [c, {
            family: c, hold: null, lastMove: null,
            ...(c === 'opus' ? { previous: { model: 'm-o-before', effort: null }, revertable: true } : { previous: null, revertable: false }),
          }])),
        } },
    });
    const post = vi.spyOn(api, 'laneModelsAct').mockRejectedValue(new ApiError(501, { ok: false, error: 'unsupported' }));
    withLanes(connectOf());
    render(<AccountsScreen />);
    fireEvent.click(modelsOf('lane-a'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[data-frame="models"]')).not.toBeNull();
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Revert the opus class' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Put back and hold' }));
    expect(post).toHaveBeenCalledWith('lane-a', { action: 'revert', class: 'opus' });
    // the act settles by reading the lane again (F1 a), so the GET is asked once at open and once after the act
    await vi.waitFor(() => expect(read.mock.calls.map((c) => c[0])).toEqual(['lane-a', 'lane-a']));
  });
});
