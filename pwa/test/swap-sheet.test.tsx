// Wave 3 §3.4, the half that ships. The `prefer` exec grant is DEFERRED —
// `EXEC_COMMANDS` stays `['tmux','ccd']` and `ccd prefer` stays unreachable
// from the server — so a swap made here is genuinely temporary: `ccd swap`
// writes `.wrapper` and never `.home`, and `_auto_swap_check` returns the
// session home the moment home has room (measured live in swap.log, both
// directions, ~15 minutes). This suite pins the sheet SAYING SO. A control
// that quietly undoes itself is worse than one that admits it will.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AccountUsage, FleetSession, ProjectPoolsWire } from '../../shared/api';
import { fleetSession as baseSession, hibernatedSession } from './fleetFixture';
import { useState } from 'react';
import { ToastHost } from '@overlord/ui';
import { SWAP_REFUSALS } from '../../shared/api';
import { api, ApiError, SWAP_REFUSAL_TEXT } from '../src/lib/api';
import { SwapSheet } from '../src/fleet/SwapSheet';
import { leastLoaded } from '../src/fleet/accountPicker';
import { createFleetStore, useFleetStore, type FleetStore } from '../src/stores/fleet';
import { TEST_ROSTER } from './rosterFixture';

afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  // The sheet reads the APP-WIDE fleet store's accounts answer (C8, D-6440), whatever `fleet` store a case hands it.
  useFleetStore.setState({ usage: null, projected: undefined, roster: [] });
});

// `fleetSession` and `storeWith` are MODULE-PRIVATE in
// `pwa/test/lifecycle-ui.test.tsx` — not exported, so they cannot be
// imported. Reproduced here in the same shape.
//
// THE LABELS BELOW ARE READ OFF `TEST_ROSTER`, not off the plan, which named a
// different pair: the fixture resolves `claude` -> "team·max", `claude9` ->
// "team·alt" and `claude-acme` -> "team·b". `home` is an ACCOUNT ID (it is
// `r.home ?? idHomeWrapper(...)` in `server/src/fleet.ts`), which is the whole
// reason it can be turned into a label at all.
const fakeSocket = () => ({ close: () => {}, send: () => {} }) as never;

const fleetSession = (patch: Partial<FleetSession> = {}): FleetSession => (baseSession({ id: 'claude:ProjectC', project: 'ProjectC', workdir: '/root/projects/ProjectC', statusUpdatedAt: Date.now() - 120_000, limits: { five: 62, seven: 71 }, ...patch }));

const storeWith = (sessions: FleetSession[], roster = TEST_ROSTER): FleetStore => {
  const store = createFleetStore({ makeSocket: fakeSocket });
  act(() => { store.setState({ conn: 'open', sessions, roster }); });
  return store;
};

describe('SwapSheet says the move is temporary and names the home account', () => {
  it('names the home account the session will return to', () => {
    const s = fleetSession({ wrapper: 'claude9', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    // The account it is on NOW and the account it goes BACK to are different
    // facts and the sheet must show both — before this task it showed only
    // the first, and the reader had no way to know the second existed.
    // Queried through the copy's own sentence rather than by the bare label:
    // "team·max" is also the text of the `claude` TARGET ROW on this fixture,
    // so a bare `getByText(/team·max/)` would match two elements and pass for
    // the wrong reason.
    const copy = screen.getByText(/Its home account is/i);
    expect(copy.textContent).toContain('team·alt');   // where it is now
    expect(copy.textContent).toContain('team·max');    // home
    expect(copy.textContent).toMatch(/temporary|returns/i);
  });

  it('says it in the CONSEQUENCE too, where the tap actually happens', async () => {
    // The sheet copy is read once; the QuickConfirm consequence is read at the
    // moment of commitment. `QuickConfirm` runs `onConfirm(); onClose();`
    // unconditionally, so this sentence is the last thing shown before an
    // irreversible-looking action that is in fact reversed for you.
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    expect(await screen.findByText(/back to team·max/i)).toBeInTheDocument();
  });

  it('names the HOME account in the copy, not the account being moved away from', () => {
    // The mutant this kills: writing the return sentence off `session.wrapper`
    // instead of `session.home`. On a session that has already been relocated
    // those differ, and the sentence would name the account it is leaving as
    // the one it returns to — precisely backwards, in the case that matters.
    const s = fleetSession({ wrapper: 'claude9', home: 'claude-acme' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    expect(screen.getByText(/home account is team·b/i)).toBeInTheDocument();
  });

  // `SessionScreen` renders this sheet for a session that is NOT in the live
  // fleet snapshot, from a synthetic `{ id, wrapper, project }` row. The plan
  // for this task said both callers pass a whole `FleetSession` and that the
  // widening was free; the build says otherwise, and the state it exposed is
  // the interesting one: nobody measured this session's home account.
  describe('and when the home account was never measured', () => {
    it('still says the move is temporary, and names no account for the return', () => {
      const s = { id: 'demo', wrapper: 'claude', project: 'demo', home: null };
      render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([])} />);
      const copy = screen.getByText(/home account is not known/i);
      expect(copy.textContent).toMatch(/temporary/i);
      // The mutant this kills: defaulting `home` to `wrapper`, which would
      // print the account being moved AWAY from as the one it returns to, in
      // the exact state where nothing was measured. Naming the current account
      // is fine and expected ("runs on team·max now") — it is the RETURN
      // clause that must name nothing.
      expect(copy.textContent).not.toMatch(/home account is team·max/i);
      expect(copy.textContent).not.toMatch(/returns the session to team·max/i);
    });

    it('carries the same admission into the consequence', async () => {
      const s = { id: 'demo', wrapper: 'claude', project: 'demo', home: null };
      render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([])} />);
      fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
      const c = await screen.findByText(/back to its home account/i);
      expect(c.textContent).toMatch(/temporary/i);
    });
  });

  it('still lists every pickable target — honesty is not a restriction', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    for (const label of ['team·alt', 'team·b', 'gpt']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  // The one entry that is NOT a pickable target, and the distinction the test
  // above must not swallow: `gpt` is `homeAble: false` and still offered,
  // because a non-home-able account is still somewhere a session can be SENT
  // on purpose — that is what this sheet is for. A `hidden` entry is
  // different in kind: the roster says it names the Claude Code binary and is
  // not an account at all, so offering it would invite a move onto a lane
  // that holds no login of the operator's.
  it('never offers a hidden entry as a target, while still offering the overflow lane', () => {
    const roster = [...TEST_ROSTER.map((a) => (a.id === 'claude-acme' ? { ...a, hidden: true } : a))];
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s], roster)} />);
    expect(screen.queryByRole('button', { name: /team·b/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /gpt/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
  });
});

// REVIEW FINDING, WAVE 3: the two halves of this wave contradicted each other.
// §3.4 (above) had the sheet promise, unconditionally, that ccrc returns the
// session home "as soon as {home} has room again". §3.3 — EARLIER IN THE SAME
// WAVE, `ccd`'s `_auto_swap_check` — made the AFFINITY arm return early on
// `[[ -e "$REG/$id.hold" ]]`, so for a HELD session nothing brings it home
// until the hold clears. §3.4's whole point was that the sheet should stop
// lying about what a swap does; it started lying a new way instead.
//
// The deciding fact is HOLD-FILE PRESENCE, and the sheet can see exactly that:
// `FleetSession.held` is the `.hold` file's reason string, null when unheld,
// and the server's read is fail-shut (a present-but-unreadable file reads as
// held, carrying `HOLD_UNREADABLE`). Same fact, one measurement, no second
// source of truth.
//
// The RESCUE arm is untouched by §3.3 and deliberately so — a hard-blocked
// held session is still evacuated. None of the copy below claims otherwise:
// it is about the RETURN, which is the only thing the sheet ever promised.
describe('SwapSheet does not promise a held session an automatic return', () => {
  const HOLD = 'program:build8 wave:3/4 run:21';

  it('a HELD session is told the return waits for the hold', () => {
    const s = fleetSession({ wrapper: 'claude9', home: 'claude', held: HOLD });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    const copy = screen.getByText(/Its home account is/i);
    // The promise §3.3 falsified. Not a loose /temporary/ match: the sentence
    // that is false for a held session is the TIMING one.
    expect(copy.textContent).not.toMatch(/returns the session to team·max as soon as/i);
    // And it names the hold, verbatim — the reason string IS the display
    // everywhere else in this build (shared/api.ts on `held`), so a reader who
    // wants to know why can read it here too.
    expect(copy.textContent).toContain(HOLD);
    expect(copy.textContent).toMatch(/until the hold is released/i);
  });

  it('an UNHELD session still gets the promise — the fix narrows, it does not blanket', () => {
    // The other direction, pinned so "just hedge everything" cannot pass. A
    // session with no hold IS returned home on the next affinity tick, and
    // saying so is the whole value §3.4 shipped.
    //
    // BOTH negatives are load-bearing, and the second one was added after the
    // mutation run: hedging every session (treating `held` as unmeasured
    // always) leaves the promise sentence intact INSIDE the hedge, so the
    // positive match below passed a mutant that had made the copy useless.
    // The hedge's own words are what separate the two.
    const s = fleetSession({ wrapper: 'claude9', home: 'claude', held: null });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    const copy = screen.getByText(/Its home account is/i);
    expect(copy.textContent).toMatch(/returns the session to team·max as soon as team·max has room/i);
    expect(copy.textContent).not.toMatch(/until the hold is released/i);
    expect(copy.textContent).not.toMatch(/a program hold defers/i);
    expect(copy.textContent).not.toMatch(/was not measured from here/i);
  });

  it('says it in the CONSEQUENCE too, where the tap actually happens', async () => {
    const s = fleetSession({ wrapper: 'claude9', home: 'claude', held: HOLD });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    // A bare /held/i matches the sheet copy too — it is still mounted under
    // the confirm — so query the phrase only the consequence uses.
    const c = await screen.findByText(/does not move a held session back/i);
    expect(c.textContent).toContain(HOLD);
    // The unheld consequence's exact promise, which must NOT be here.
    expect(c.textContent).not.toMatch(/moves it back to team·max once/i);
  });

  // The third state, and it is the one `SessionScreen` actually produces:
  // `live ?? { id, wrapper, project, home: null }` — no live fleet row, so
  // NOBODY MEASURED the hold. `held: null` would mean "measured, unheld" and
  // would earn the promise; absence means nothing was measured and must not.
  describe('and when nobody measured whether it is held', () => {
    it('hedges rather than promising or refusing', () => {
      const s = { id: 'demo', wrapper: 'claude', project: 'demo', home: 'claude' };
      render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([])} />);
      const copy = screen.getByText(/Its home account is/i);
      expect(copy.textContent).toMatch(/a program hold defers/i);
      expect(copy.textContent).toMatch(/was not measured from here/i);
      // Not laundered into either measured answer.
      expect(copy.textContent).not.toMatch(/until the hold is released/i);
    });

    it('carries the same hedge into the consequence', async () => {
      const s = { id: 'demo', wrapper: 'claude', project: 'demo', home: 'claude' };
      render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([])} />);
      fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
      const c = await screen.findByText(/moves it back to team·max once/i);
      expect(c.textContent).toMatch(/but a program hold defers that/i);
      expect(c.textContent).toMatch(/was not measured from here/i);
    });
  });
});

// ————————————————————————————————————————————————————————————————————————
// PROVENANCE. This sheet is the last reader on the branch that scored a
// telemetry number without asking where it came from.
//
// An account whose rate-limit window has merely ENDED reports `{five: 0}` —
// `server/src/limits.ts` writes that 0 the moment a `resetAt` lapses or a
// sample outlives its own window — and sets `fiveRolledOver`. The 0 is
// INFERRED FROM A TIMESTAMP; nothing observed it. Scored as a measurement it
// is the best number on the fleet, so the account wins `leastLoaded` and wears
// "suggested"; nothing runs on an account nothing is moved to, so no real
// number ever replaces the inferred one and it wins FOREVER. ccd
// (`_limit_score`) and `server/src/limits.ts` (`measured()`) each closed this
// on their own side; this is the third copy of the same decision, and the one
// a human reads while rescuing a wedged session by hand.
//
// NO WIRE CHANGE WAS NEEDED. `GET /api/accounts` already ships the whole
// `AccountUsage` row — both rollover flags, `disabled` and `authDead` — and
// this sheet was already polling it on open and every 20s after, then throwing
// everything away except `a.disabled === true`.
const acct = (over: Partial<AccountUsage>): AccountUsage => ({
  wrapper: 'claude', five: 0, seven: 0, ts: null,
  fiveResetAt: null, sevenResetAt: null,
  fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false, ...over,
});

// ── SINGLE-WINDOW LANES ───────────────────────────────────────────────────
// The third copy of the decision again: a ChatGPT/Codex lane HAS NO 5h window
// (`fiveWindowMinutes: 0`), so `five: null` there means NOT APPLICABLE, not
// unmeasured, and the weekly figure alone is a real score. Before this, such a
// lane could never be ranked at all — and because ccd tied every unrankable
// lane at the same score and broke the tie on roster order, a weekly-CAPPED
// Codex lane could be preferred over a healthy sibling. Measured on the live
// fleet 2026-09-11: gpt at 100% beat gpt7 at 55%.
describe('leastLoaded — a lane with no 5h window', () => {
  it('ranks a weekly-only lane on its weekly figure', () => {
    const rows = [
      acct({ wrapper: 'gpt', five: null, seven: 80, fiveWindowMinutes: 0 }),
      acct({ wrapper: 'gpt7', five: null, seven: 30, fiveWindowMinutes: 0 }),
    ];
    expect(leastLoaded(rows, ['gpt', 'gpt7'])).toBe('gpt7');
  });

  it('ranks an Anthropic lane the statusline writer marked as having no 5h window on its week (D-8120)', () => {
    const rows = [
      acct({ wrapper: 'claude', five: 40, seven: 40 }),
      acct({ wrapper: 'claude-a', five: null, seven: 9, fiveResetAt: 1, fiveWindowMinutes: 0 }),
      acct({ wrapper: 'claude-b', five: null, seven: 3 }),   // one unreported 5h: still unknown, never the emptiest
    ];
    expect(leastLoaded(rows, ['claude', 'claude-a', 'claude-b'])).toBe('claude-a');
  });

  it('does not rank one whose only applicable window is unknown', () => {
    const rows = [acct({ wrapper: 'gpt', five: null, seven: null, fiveWindowMinutes: 0 })];
    expect(leastLoaded(rows, ['gpt'])).toBe(null);
  });

  it('still refuses a half-measured row that never claimed a window shape', () => {
    // The guard this rule narrows, NOT loosens: absent marker = both windows
    // apply, so one known half is still only a lower bound. ccd's own 429
    // exclusion row depends on this staying true.
    const rows = [acct({ wrapper: 'gpt', five: null, seven: 30 })];
    expect(leastLoaded(rows, ['gpt'])).toBe(null);
  });

  it('treats a NON-ZERO width as an ordinary two-window row', () => {
    // The marker is a WIDTH, not a lane flag.
    const rows = [
      acct({ wrapper: 'claude', five: 90, seven: 10, fiveWindowMinutes: 300 }),
      acct({ wrapper: 'claude9', five: 20, seven: 20, fiveWindowMinutes: 300 }),
    ];
    expect(leastLoaded(rows, ['claude', 'claude9'])).toBe('claude9');
  });
});


// The poll's answer, put where the sheet reads it: the app-wide fleet store's `usage` (C8, D-6440: the store is the
// one reader of `GET /api/accounts`, and `useAccountUsage(open)` only reads what it wrote).
const stubAccounts = (accounts: AccountUsage[]): void => {
  act(() => { useFleetStore.setState({ usage: accounts, projected: null, roster: [] }); });
};

/** The sheet, opened on `claude` (team·max), against a fleet store the test
 *  chooses — so a case can put the frame and the poll in deliberate conflict. */
const renderSwap = (sessions: FleetSession[] = []): void => {
  render(
    <SwapSheet
      session={{ id: 'demo', wrapper: 'claude', project: 'demo', home: 'claude' }}
      open
      onClose={vi.fn()}
      fleet={storeWith(sessions)}
    />,
  );
};

describe('SwapSheet does not rank an account on an inferred zero', () => {
  it('never suggests an account whose 5h window merely rolled over', async () => {
    stubAccounts([
      // The magnet: 0% with the flag set. Nothing measured this.
      acct({ wrapper: 'claude9', five: 0, seven: 0, fiveRolledOver: true }),
      // Honestly reporting, and much fuller — it must still win.
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·alt/ })).not.toHaveTextContent('suggested');
  });

  it('never suggests one whose 7d window rolled over either — one elapsed half is enough', async () => {
    // The score is a MAXIMUM, so the ended half bounds the truth only from
    // below: `{five: 4, seven: <ended>}` could really be at 99.
    stubAccounts([
      acct({ wrapper: 'claude9', five: 4, seven: 0, sevenRolledOver: true }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·alt/ })).not.toHaveTextContent('suggested');
  });

  it('still suggests an account MEASURED empty — the fix narrows, it does not refuse every zero', async () => {
    // The other direction, and it is what separates this from "distrust 0".
    // A measured 0 is the best possible target and saying so is the whole
    // point of the tag; only the INFERRED zero is disqualified.
    stubAccounts([
      acct({ wrapper: 'claude9', five: 0, seven: 0 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('suggested'));
    // …and it renders as the measurement it is, not as a reset.
    expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('0%');
    expect(screen.getByRole('button', { name: /team·alt/ })).not.toHaveTextContent('reset');
  });

  it('suggests NOBODY when every candidate is unscoreable — no suggestion beats a wrong one', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', five: 0, seven: 0, fiveRolledOver: true, sevenRolledOver: true }),
      acct({ wrapper: 'claude-acme', five: 0, seven: 30, fiveRolledOver: true }),
      acct({ wrapper: 'gpt', five: null, seven: 12 }),
    ]);
    renderSwap();
    // Wait for the poll before asserting an ABSENCE: every row says "limits
    // unknown" until it lands, so this would otherwise pass against the
    // pre-poll state and measure nothing.
    await waitFor(() => expect(screen.getAllByText(/inferred/)).toHaveLength(3));
    expect(screen.queryByText('suggested')).not.toBeInTheDocument();
    // Not scoring is not hiding: every target is still listed and tappable.
    for (const label of ['team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it('renders a rolled-over window as 0% named as reset and inferred, its track left empty', async () => {
    // R48 (the coordinator's ruling): every window everywhere prints a percentage, through `windowReading`. A
    // rolled-over window prints "0%" and its spoken words say the window reset and the 0% is inferred, so the
    // reading is no longer the word "reset" and a measured 0% is told apart by those words, not by the glyphs.
    // `44`, not a round `40`, so the measured half cannot be mistaken for the other 0%.
    stubAccounts([acct({ wrapper: 'claude9', five: 0, seven: 44, fiveRolledOver: true })]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('0%, inferred: the window reset'));
    // The measured half is untouched — the flags are per-window.
    expect(row).toHaveTextContent('44%');
    // The visible reading node itself is "0%" (not only the row's combined text, which the spoken words also fill).
    const shown = [...row.querySelectorAll('.acct-gauge-pct [aria-hidden="true"]')].map((n) => n.textContent);
    expect(shown).toEqual(['0%']);
    // AND THE TRACK IS LEFT EMPTY on the rolled half — exactly one fill in
    // this row, the honest one. A bar drawn beside an inferred 0% would
    // claim a measurement in the same row, and the width would be a number nobody
    // took: `limits.ts` happens to zero the value when it sets the flag, so a
    // fill would be invisible TODAY, which is precisely why only a DOM count
    // can hold the rule.
    expect(row.querySelectorAll('.limit-fill')).toHaveLength(1);
  });

  it('reads a window nobody measured as "—" even when its rolled-over flag is set (never measured is not zero)', async () => {
    // `value === null` decides first: a window with nothing read has nothing the server could have zeroed, so a
    // flag beside it must not turn it into the inferred "0%". The measured half (44) stays untouched.
    stubAccounts([acct({ wrapper: 'claude9', five: null, seven: 44, fiveRolledOver: true })]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('not measured'));
    expect(row).not.toHaveTextContent('inferred: the window reset');
    const shown = [...row.querySelectorAll('.acct-gauge-pct [aria-hidden="true"]')].map((n) => n.textContent);
    expect(shown).toEqual(['—']);
    expect(row).toHaveTextContent('44%');
  });

  it('prints a measured window rounded and clamped, once, with its track filled', async () => {
    // The measured arm through the real row: `37.6` rounds to 38 and `140` clamps to 100, each printed once in its
    // own reading node (shown and spoken agree, so no `sr-only` twin and no `aria-hidden` glyphs), both tracks filled.
    stubAccounts([acct({ wrapper: 'claude9', five: 37.6, seven: 140 })]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('38%'));
    const readings = [...row.querySelectorAll('.acct-gauge-pct')];
    expect(readings.map((n) => n.textContent)).toEqual(['38%', '100%']);
    for (const n of readings) {
      expect(n.querySelector('.sr-only')).toBeNull();
      expect(n.querySelector('[aria-hidden="true"]')).toBeNull();
    }
    expect(row.querySelectorAll('.limit-fill')).toHaveLength(2);
  });

  it('leaves the track empty for a window nobody measured, flag or no flag', async () => {
    // Beside the case above: the never-measured half draws no fill, so only the measured half (44) does.
    stubAccounts([acct({ wrapper: 'claude9', five: null, seven: 44, fiveRolledOver: true })]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('not measured'));
    expect(row.querySelectorAll('.limit-fill')).toHaveLength(1);
  });
});

// THE RULING, AND THE NINE-MUTATION TABLE THIS REPLACES.
//
// `c35cf90c` shipped this block pinning "an auth-dead lane is never offered".
// That pins the wrong rule, and `_authdead`'s own header in ccd/ccd is the
// adjudication — quoted at the marker's definition, one line below the name:
//
//     NOT `-disabled`. That name is OPERATOR intent … This one is a
//     MEASUREMENT, which can be wrong — so it never joins `_account_ok`, and
//     its two consumers rank-last (`_swap_target`) and skip-scoring
//     (`_ws_least_loaded`) instead. A rescue must always have a destination.
//
// A probe verdict may cost PREFERENCE; it must never cost ELIGIBILITY. Four
// implementations make this one decision — `_swap_target` (sc=101, an
// assignment and deliberately not a `continue`), `_ws_least_loaded` (the
// `condemned` fallback), `projectHome` (the two-tier fallback, D-1954) — and
// this sheet was the only one that inverted it, on the single surface a human
// uses to rescue a session BY HAND, where a false-positive marker cannot
// self-correct (nothing runs on a condemned lane, so nothing refreshes it).
//
// The assertions below are the same nine states, re-pointed at the rule that
// is actually correct. They are not deleted: a guard that pins the wrong rule
// is worse than no guard, and dropping it silently is worse still.
describe('a probe verdict costs preference, never eligibility', () => {
  it('OFFERS an account the health probe measured AUTH-DEAD — a rescue must have a destination', async () => {
    // WAS "never offers". The inverted rule emptied this picker on an
    // all-condemned fleet, which is the one state it exists for.
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('71%'));
    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
  });

  it('marks it in AccountsScreen\'s own words, through AccountsScreen\'s own attribute', async () => {
    // Not a second visual language for a state that already has one: the
    // screen says "sign-in expired on the fleet host" and carries it on
    // `data-disabled`, and this is the same fact on a second surface.
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('sign-in expired on the fleet host'));
    expect(row).toHaveAttribute('data-disabled', 'true');
    // A healthy neighbour carries neither, so the mark is about the lane and
    // not about the row component.
    const healthy = screen.getByRole('button', { name: /team·b/ });
    expect(healthy).toHaveAttribute('data-disabled', 'false');
    expect(healthy).not.toHaveTextContent('sign-in expired');
    // The frozen numbers are still shown — the mark explains them, it does not
    // replace them — and their fills grey out. That was a fleet.css rule
    // selecting `.limit-fill` through `[data-disabled]`; it is LimitBar's own
    // `off` band now, so the claim is asserted where it is actually decided:
    // in the rendered class list, not in a stylesheet this row may not even
    // be under. Stronger than the rule read it replaces, which could pass with
    // the markup never reaching the selector at all.
    expect(row).toHaveTextContent('3%');
    expect(row.querySelectorAll('.limit-fill--off')).toHaveLength(2);
    expect(row.querySelectorAll('.limit-fill--crit, .limit-fill--warn, .limit-fill--ok'))
      .toHaveLength(0);
    expect(healthy.querySelectorAll('.limit-fill--off')).toHaveLength(0);
  });

  it('and the marked row is still TAPPABLE — the mark is the whole cost', async () => {
    // The point of keeping it: `cmd_swap` performs no eligibility check at all
    // ("Manual swaps may target ANY valid wrapper; the pool policy only
    // constrains auto-swaps"), so the human-directed move onto a condemned
    // lane is a supported act, not an accident this sheet has to prevent.
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('sign-in expired on the fleet host'));
    fireEvent.click(row);
    expect(await screen.findByText('Move to team·alt?')).toBeInTheDocument();
  });

  it('never SUGGESTS one — the tag is the preference the verdict DOES cost', async () => {
    // Unchanged in outcome, changed in mechanism: the lane used to be missing
    // from the ranked set because it was missing from the sheet. Now it is on
    // the sheet and `load` refuses to score it — an auth-dead account at 3/4
    // is the emptiest number on this fleet and must still lose.
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·alt/ })).not.toHaveTextContent('suggested');
  });

  it('does not wait for a condemned lane\'s telemetry to age out — a FRESH sample loses too', async () => {
    // The reachable window `condemned`'s docstring names: nothing runs on the
    // lane so nothing refreshes its statusline, but its last sample stays
    // fresh for hours. Here it is the ONLY fully-measured row on the fleet —
    // every other candidate is unscoreable — so a staleness-based fix would
    // still hand it the tag. Nobody wears it instead.
    stubAccounts([
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4, ts: Math.floor(Date.now() / 1000) }),
      acct({ wrapper: 'claude-acme', five: null, seven: null }),
      acct({ wrapper: 'gpt', five: 0, seven: 0, fiveRolledOver: true, sevenRolledOver: true }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('sign-in expired'));
    expect(screen.queryByText('suggested')).not.toBeInTheDocument();
  });

  it('ALL-CONDEMNED still offers every lane — one bad probe run cannot empty this picker', async () => {
    // THE CASE THAT SHIPPED, and the one the old table had no test for: one
    // 401-for-everyone tick from `ccd-account-health` marks every roster
    // account, and the operator opened this sheet to rescue a wedged session
    // onto a picker with no rows, no reason and no rescue. `_ws_least_loaded`
    // and `projectHome` both grew a condemned fallback tier in this same commit
    // range precisely so that cannot happen to `ws-add`.
    stubAccounts([
      acct({ wrapper: 'claude', authDead: true, five: 9, seven: 9 }),
      acct({ wrapper: 'claude9', authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', authDead: true, five: 62, seven: 71 }),
      acct({ wrapper: 'gpt', authDead: true, five: 1, seven: 1 }),
      acct({ wrapper: 'claude-lab0', authDead: true, five: 5, seven: 5 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getAllByText('sign-in expired on the fleet host')).toHaveLength(4));
    for (const label of ['team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    // No recommendation, and no empty-state copy: there is nothing empty here.
    expect(screen.queryByText('suggested')).not.toBeInTheDocument();
    expect(screen.queryByText(/switched off on the fleet host/)).not.toBeInTheDocument();
  });

  it('an OPERATOR\'s kill switch still removes the lane — intent cannot be wrong', async () => {
    // The other direction, and what keeps this fix from becoming "offer
    // everything". `disabled` is a file a human touched; it is not a
    // measurement and it does not get a marked row.
    stubAccounts([
      acct({ wrapper: 'claude9', disabled: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /team·alt/ })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /team·b/ })).toBeInTheDocument();
  });

  it('a lane that is BOTH is removed — the switch decides, the measurement cannot override it', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', disabled: true, authDead: true, five: 3, seven: 4 }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('71%'));
    expect(screen.queryByRole('button', { name: /team·alt/ })).not.toBeInTheDocument();
    expect(screen.queryByText('sign-in expired on the fleet host')).not.toBeInTheDocument();
  });

  it('an OLDER server that omits authDead condemns nothing — absence is not a verdict', async () => {
    // `authDead` is ADDITIVE on the wire (no `FLEET_PROTO` bump), so a server
    // built before it simply omits the key. `=== true`, never truthiness: an
    // omitted field must leave every account rendering exactly as it does
    // today — offered, rankable, and UNMARKED.
    const older: Record<string, unknown> = { ...acct({ wrapper: 'claude9', five: 8, seven: 22 }) };
    delete older.authDead;
    stubAccounts([
      older as unknown as AccountUsage,
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·alt/ })).toHaveTextContent('suggested'));
    expect(screen.getByRole('button', { name: /team·alt/ })).toHaveAttribute('data-disabled', 'false');
    expect(screen.queryByText('sign-in expired on the fleet host')).not.toBeInTheDocument();
  });
});

// An empty list is a sentence, not a silence. Both pickers rendered
// `wrappers.map(...)` into a bare `<div className="acct-list">` with no zero
// branch, so every way of arriving at zero came out as an empty box under the
// words "Pick where it should live meanwhile" — no rows, no reason, no rescue.
// `AccountsStrip` already refuses that three doors down ("checking accounts…" /
// "no accounts reporting" / "all lanes disabled"); this is that rule here.
describe('SwapSheet says WHY it has nothing to offer', () => {
  it('every other lane switched off — named as the operator act it is', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', disabled: true }),
      acct({ wrapper: 'claude-acme', disabled: true }),
      acct({ wrapper: 'gpt', disabled: true }),
      acct({ wrapper: 'claude-lab0', disabled: true }),
    ]);
    renderSwap();
    expect(await screen.findByText(
      'Every other account is switched off on the fleet host — turn one back on from Accounts.',
    )).toBeInTheDocument();
    for (const label of ['team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.queryByRole('button', { name: new RegExp(label) })).not.toBeInTheDocument();
    }
  });

  it('no other lane at all is a DIFFERENT sentence — the two causes never share one silence', () => {
    // A one-account roster: nothing was excluded, there is simply nowhere
    // else. Collapsing this into the "switched off" copy would blame an
    // operator for a fleet that has one account.
    const roster = TEST_ROSTER.filter((a) => a.id === 'claude');
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s], roster)} />);
    expect(screen.getByText('No other account to move this session to yet.')).toBeInTheDocument();
    expect(screen.queryByText(/switched off on the fleet host/)).not.toBeInTheDocument();
  });

  it('a poll that never landed excludes NOTHING and says nothing — fail-open, unchanged', async () => {
    // `useAccountUsage`'s stated posture, and the one thing this round must not
    // turn fail-closed: with no rows, `disabledWrappers` returns `[]`, so every
    // lane is offered and no empty-state copy can fire.
    // The store is left unanswered (its reset state): nothing has landed in it.
    const accounts = vi.spyOn(api, 'accounts').mockRejectedValue(new Error('offline'));
    renderSwap();
    for (const label of ['team·alt', 'team·b', 'gpt', 'team·d']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    // The sheet no longer polls: it only reads the store (C8, D-6440).
    expect(accounts).not.toHaveBeenCalled();
    expect(screen.queryByText(/switched off on the fleet host/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No other account/)).not.toBeInTheDocument();
  });
});

describe('SwapSheet reads one source for one account', () => {
  // THE SEAM THIS CLOSES. The gauges used to come off the live fleet frame
  // (`FleetSession.limits`, `{five, seven}` and no provenance) while
  // eligibility came off `GET /api/accounts` — two sources describing one
  // account, so the sheet could draw a confident bar on the very row it had
  // just refused to score. `server/src/fleet.ts` builds that frame field from
  // `readLimits(...)[wrapper]` and this route builds these rows from the same
  // call, so the frame is a strictly LOSSY copy of the poll: same numbers,
  // minus the flags, minus every account with no live session on it. The poll
  // wins, and these pin that it is the ONLY reader.
  it('ignores the frame\'s number when the poll says that window merely reset', async () => {
    const live = fleetSession({ id: 'claude9:a', wrapper: 'claude9', limits: { five: 1, seven: 1 } });
    stubAccounts([
      acct({ wrapper: 'claude9', five: 0, seven: 0, fiveRolledOver: true }),
      acct({ wrapper: 'claude-acme', five: 62, seven: 71 }),
    ]);
    renderSwap([live]);
    const row = await screen.findByRole('button', { name: /team·alt/ });
    await waitFor(() => expect(row).toHaveTextContent('reset'));
    // The frame's 1% is nowhere on the row, and it did not win the ranking.
    expect(row).not.toHaveTextContent('1%');
    expect(row).not.toHaveTextContent('suggested');
    expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('suggested');
  });

  it('says "limits unknown" for an account the poll has no row for, frame or no frame', async () => {
    // `readLimits` builds a row per `~/.cc-limits/*.json` plus any markered
    // lane and nothing else, so an account telemetry has never mentioned has
    // no row — and the frame's copy of a number the poll never carried is not
    // a second opinion this sheet is entitled to.
    const live = fleetSession({ id: 'claude-lab0:a', wrapper: 'claude-lab0', limits: { five: 5, seven: 5 } });
    stubAccounts([acct({ wrapper: 'claude-acme', five: 62, seven: 71 })]);
    renderSwap([live]);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /team·b/ })).toHaveTextContent('71%'));
    const row = screen.getByRole('button', { name: /team·d/ });
    expect(row).toHaveTextContent('limits unknown');
    expect(row).not.toHaveTextContent('5%');
    expect(row).not.toHaveTextContent('suggested');
  });
});

// Account pools, wave 4, spec §5.10 and §11 row 26. Ruling 4: mismatched
// accounts are hidden by DEFAULT and reachable ON PURPOSE, and a crossing that
// happens on purpose is declared on the wire so the fleet can record it.
describe('SwapSheet and the pool line', () => {
  const pooled = (byId: Record<string, string>) =>
    TEST_ROSTER.map((a) => ({ ...a, pool: byId[a.id] ?? null }));

  const poolStore = (
    sessions: FleetSession[], byId: Record<string, string>, pools: ProjectPoolsWire | null,
  ): FleetStore => {
    const store = createFleetStore({ makeSocket: fakeSocket });
    act(() => { store.setState({ conn: 'open', sessions, roster: pooled(byId), pools }); });
    return store;
  };

  // Typed, so a wrong `state` word is a compile error here rather than a
  // silent `unreadable` that would make half these assertions pass for the
  // wrong reason.
  const tagged = (project: string, name: string): ProjectPoolsWire =>
    ({ listed: true, byProject: { [project]: { state: 'tagged', name } }, enforcement: 'enforced' });

  // `claude` and `claude-acme` are pool-a; `claude9` is pool-b; `claude-lab0`
  // and `gpt` carry no pool. The session runs on `claude`, so the sheet's own
  // filter drops it and the targets are the other four; the project is pool-a,
  // so `claude9` (team·alt) is the one crossing.
  const POOLS = { claude: 'pool-a', claude9: 'pool-b', 'claude-acme': 'pool-a' };

  it('offers only the accounts the project pool admits, and counts the rest behind a disclosure', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, tagged('demo', 'pool-a'))} />);

    expect(screen.getByRole('button', { name: /team·b/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /team·d/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /team·alt/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'show other pools (1)' })).toBeInTheDocument();
  });

  it('preserves a maximum-length crossing pool in the chip name and title', () => {
    const maximumPool = `a${'z'.repeat(31)}`;
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    const pools = { claude: 'pool-a', claude9: maximumPool, 'claude-acme': 'pool-a' };
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], pools, tagged('demo', 'pool-a'))} />);

    fireEvent.click(screen.getByRole('button', { name: 'show other pools (1)' }));
    const poolLabel = `pool · ${maximumPool}`;
    const chip = screen.getByLabelText(poolLabel);
    expect(chip).toHaveAttribute('title', poolLabel);
    expect(chip).toHaveTextContent(poolLabel);
  });

  it('names the crossing in the confirm sentence and posts crossPool on the wire', async () => {
    const swap = vi.spyOn(api, 'swap').mockResolvedValue(undefined);
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, tagged('demo', 'pool-a'))} />);

    fireEvent.click(screen.getByRole('button', { name: 'show other pools (1)' }));
    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
    const consequence = await screen.findByText(/crosses pools/i);
    expect(consequence).toBeInTheDocument();
    expect(consequence.textContent).toContain('pool-b');
    expect(consequence.textContent).toContain('pool-a');

    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(swap).toHaveBeenCalledWith(s.id, 'claude9', { crossPool: true });
  });

  it('an ELIGIBLE pick posts the byte-identical two-argument call', async () => {
    // The mutant this kills: passing `{crossPool: cross}` unconditionally. It
    // would write a `.crosspool` marker on the box for a move nobody declared,
    // and that marker exempts the session from the pool machinery until a
    // retag or a move — a silent, sticky consequence of a plain tap.
    const swap = vi.spyOn(api, 'swap').mockResolvedValue(undefined);
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, tagged('demo', 'pool-a'))} />);

    fireEvent.click(screen.getByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(swap).toHaveBeenCalledWith(s.id, 'claude-acme');
    expect(swap.mock.calls[0]).toHaveLength(2);
  });

  it('offers EVERY available account with no disclosure and one honest note when the pool is not known', () => {
    // Hiding on unknown would be inventing a rule. The note is the whole
    // difference between "these are the available accounts" and "these are the
    // accounts this box could vouch for".
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, null)} />);

    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /show other pools/ })).not.toBeInTheDocument();
    expect(screen.getByText(
      "This project's pool is not known from here, so pool matching does not hide otherwise available accounts.",
    )).toBeInTheDocument();
  });

  it('keeps the unknown-pool note truthful when the roster has no other account', () => {
    const roster = TEST_ROSTER.filter((a) => a.id === 'claude');
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s], roster)} />);

    expect(screen.getByText('No other account to move this session to yet.')).toBeInTheDocument();
    expect(screen.getByText(
      "This project's pool is not known from here, so pool matching does not hide otherwise available accounts.",
    )).toBeInTheDocument();
  });

  it('keeps the unknown-pool note truthful when every alternative is switched off', async () => {
    stubAccounts([
      acct({ wrapper: 'claude9', disabled: true }),
      acct({ wrapper: 'claude-acme', disabled: true }),
      acct({ wrapper: 'gpt', disabled: true }),
      acct({ wrapper: 'claude-lab0', disabled: true }),
    ]);
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, null)} />);

    expect(await screen.findByText(
      'Every other account is switched off on the fleet host — turn one back on from Accounts.',
    )).toBeInTheDocument();
    expect(screen.getByText(
      "This project's pool is not known from here, so pool matching does not hide otherwise available accounts.",
    )).toBeInTheDocument();
  });

  it('says the same on an unreadable tag — nobody decides, so nothing is hidden', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    const pools: ProjectPoolsWire = {
      listed: true, byProject: { demo: { state: 'unreadable' } }, enforcement: 'enforced',
    };
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={poolStore([s], POOLS, pools)} />);

    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /show other pools/ })).not.toBeInTheDocument();
    expect(screen.getByText(
      "This project's pool is not known from here, so pool matching does not hide otherwise available accounts.",
    )).toBeInTheDocument();
  });

  it('shows no disclosure when every account is in the pool — a control for an empty set is noise', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    render(<SwapSheet session={s} open onClose={vi.fn()}
                      fleet={poolStore([s], { claude: 'pool-a' }, tagged('demo', 'pool-a'))} />);
    expect(screen.queryByRole('button', { name: /show other pools/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/pool is not known from here/i)).not.toBeInTheDocument();
  });
});

// D-5240 (spec §5.9): the swap route answers a measured turn `409 session-busy` and an unread one `409 status-unknown`.
// The sheet answers the first with archive's shape, a second consent ("swap anyway") that sends `interrupt: true`, and
// the second with a sentence, never a consent. The confirm arrives AFTER the sheet closed (`move()` closes on the tap,
// as it always has), so it is mounted beside the sheet, keyed to the session it was raised for.
describe('SwapSheet: a busy session asks "swap anyway" (D-5240)', () => {
  const Harness = ({ s, fleet }: { s: FleetSession; fleet: FleetStore }) => {
    const [open, setOpen] = useState(true);
    return (<><ToastHost /><SwapSheet session={s} open={open} onClose={() => setOpen(false)} fleet={fleet} /></>);
  };
  const refused = (error: string) => new ApiError(409, { ok: false, error });

  it('a 409 session-busy shows the confirm, and its primary sends interrupt: true', async () => {
    const swap = vi.spyOn(api, 'swap')
      .mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy))
      .mockResolvedValueOnce(undefined);
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(await screen.findByText("It's working — swap anyway?")).toBeInTheDocument();
    expect(screen.getByText('The turn in progress and its background tasks are lost.')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn.t move|failed/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Swap anyway' }));
    await waitFor(() => expect(swap).toHaveBeenCalledTimes(2));
    expect(swap.mock.calls[0]).toEqual([s.id, 'claude-acme']);
    expect(swap.mock.calls[1]).toEqual([s.id, 'claude-acme', { interrupt: true }]);
  });

  it('a crossing that comes back busy keeps the crossing beside the consent', async () => {
    const swap = vi.spyOn(api, 'swap')
      .mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy))
      .mockResolvedValueOnce(undefined);
    const s = fleetSession({ wrapper: 'claude', home: 'claude', project: 'demo' });
    // The pool suite's `poolStore` shape: `claude9` (team·alt) is the one crossing for a pool-a project.
    const byId: Record<string, string> = { claude: 'pool-a', claude9: 'pool-b', 'claude-acme': 'pool-a' };
    const pools: ProjectPoolsWire = {
      listed: true, byProject: { demo: { state: 'tagged', name: 'pool-a' } }, enforcement: 'enforced' };
    const store = createFleetStore({ makeSocket: fakeSocket });
    act(() => {
      store.setState({ conn: 'open', sessions: [s], roster: TEST_ROSTER.map((a) => ({ ...a, pool: byId[a.id] ?? null })), pools });
    });
    render(<Harness s={s} fleet={store} />);
    fireEvent.click(screen.getByRole('button', { name: /show other pools/ }));
    fireEvent.click(screen.getByRole('button', { name: /team·alt/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Swap anyway' }));
    await waitFor(() => expect(swap).toHaveBeenCalledTimes(2));
    expect(swap.mock.calls[1]).toEqual([s.id, 'claude9', { crossPool: true, interrupt: true }]);
  });

  it('a 409 status-unknown says why in a toast and offers no consent', async () => {
    vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.statusUnknown));
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(await screen.findByText(/status cannot be read, so it will not be moved on a guess/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Swap anyway' })).not.toBeInTheDocument();
  });

  it('a 409 hibernated (D-5242) says it is asleep in a toast and offers no consent', async () => {
    vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.hibernated));
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(await screen.findByText(/It is asleep, so there is nothing running to move/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Swap anyway' })).not.toBeInTheDocument();
  });

  it('the 409 hibernated toast offers Wake, which posts ensure (D-5242)', async () => {
    vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.hibernated));
    const ensure = vi.spyOn(api, 'ensure').mockResolvedValue(undefined);
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Wake' }));
    await waitFor(() => expect(ensure).toHaveBeenCalledWith(s.id));
  });

  it('a hibernated row offers Wake in place of the account list (D-5242)', async () => {
    const ensure = vi.spyOn(api, 'ensure').mockResolvedValue(undefined);
    const s = hibernatedSession(Date.now() - 6 * 3_600_000, { id: 'lane-a-project-a', project: 'project-a', wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    expect(screen.queryByRole('button', { name: /team·b/ })).toBeNull();
    expect(screen.getByText(/asleep/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wake session' }));
    await waitFor(() => expect(ensure).toHaveBeenCalledWith('lane-a-project-a'));
  });

  it('the ask belongs to the session it was raised for: retargeted to another session, it is not shown', async () => {
    const swap = vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy));
    const a = fleetSession({ wrapper: 'claude', home: 'claude' });
    const b = fleetSession({ id: 'claude:other', project: 'other', wrapper: 'claude', home: 'claude' });
    const store = storeWith([a, b]);
    // The actions sheet's shape: one mounted SwapSheet whose `session` prop is retargeted while it stays closed.
    const Retarget = ({ s }: { s: FleetSession }) => {
      const [open, setOpen] = useState(true);
      return (<><ToastHost /><SwapSheet session={s} open={open} onClose={() => setOpen(false)} fleet={store} /></>);
    };
    const { rerender } = render(<Retarget s={a} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(await screen.findByText("It's working — swap anyway?")).toBeInTheDocument();
    rerender(<Retarget s={b} />);
    await waitFor(() => expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Swap anyway' })).not.toBeInTheDocument();
    // Retargeted back to A: the retarget dropped the ask, it does not come back.
    rerender(<Retarget s={a} />);
    await act(async () => {});
    expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument();
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it('a refusal that lands while the sheet shows another session is a toast, and returning to it asks nothing', async () => {
    let reject: (e: unknown) => void = () => {};
    const swap = vi.spyOn(api, 'swap').mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
    const a = fleetSession({ wrapper: 'claude', home: 'claude' });
    const b = fleetSession({ id: 'claude:other', project: 'other', wrapper: 'claude', home: 'claude' });
    const store = storeWith([a, b]);
    const Retarget = ({ s }: { s: FleetSession }) => {
      const [open, setOpen] = useState(true);
      return (<><ToastHost /><SwapSheet session={s} open={open} onClose={() => setOpen(false)} fleet={store} /></>);
    };
    const { rerender } = render(<Retarget s={a} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    // Retargeted to B BEFORE the refusal for A lands.
    rerender(<Retarget s={b} />);
    await act(async () => { reject(refused(SWAP_REFUSALS.sessionBusy)); });
    expect(await screen.findByText(new RegExp(`Couldn.t move ${a.project} — ${SWAP_REFUSAL_TEXT[SWAP_REFUSALS.sessionBusy]}`)))
      .toBeInTheDocument();
    expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument();
    // Back to A: the stale refusal raises no consent.
    rerender(<Retarget s={a} />);
    await act(async () => {});
    expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Swap anyway' })).not.toBeInTheDocument();
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it('a second 409 session-busy after "Swap anyway" is an error toast, never the confirm again', async () => {
    const swap = vi.spyOn(api, 'swap')
      .mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy))
      .mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy));
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Swap anyway' }));
    await waitFor(() => expect(swap).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(new RegExp(`Couldn.t move ${s.project} — ${SWAP_REFUSAL_TEXT[SWAP_REFUSALS.sessionBusy]}`)))
      .toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument();
    expect(swap).toHaveBeenCalledTimes(2);
  });

  it('opening the sheet again drops a standing ask: the operator is choosing afresh', async () => {
    vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy));
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    const store = storeWith([s]);
    const Reopen = () => {
      const [open, setOpen] = useState(true);
      return (<><button type="button" onClick={() => setOpen(true)}>reopen</button>
        <SwapSheet session={s} open={open} onClose={() => setOpen(false)} fleet={store} /></>);
    };
    render(<Reopen />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    expect(await screen.findByText("It's working — swap anyway?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'reopen', hidden: true }));
    await waitFor(() => expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument());
  });

  it('Cancel on the confirm sends nothing more', async () => {
    const swap = vi.spyOn(api, 'swap').mockRejectedValueOnce(refused(SWAP_REFUSALS.sessionBusy));
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<Harness s={s} fleet={storeWith([s])} />);
    fireEvent.click(await screen.findByRole('button', { name: /team·b/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText("It's working — swap anyway?")).not.toBeInTheDocument());
    expect(swap).toHaveBeenCalledTimes(1);
  });
});

// D-8123 (limit-swap-autofix Task 11): the Waiting on you row for a session on a usage limit opens THIS sheet with its
// list narrowed to the accounts that have measured room (`only`). Everything else about the sheet is unchanged.
describe('SwapSheet narrowed to a given set of accounts (`only`)', () => {
  it('offers only the named accounts, and keeps the ordinary list when `only` is absent', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    const { rerender } = render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} only={['claude9']} />);
    expect(screen.getByRole('button', { name: /team·alt/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /team·b/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /gpt/ })).not.toBeInTheDocument();
    rerender(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} />);
    expect(screen.getByRole('button', { name: /team·b/ })).toBeInTheDocument();
  });

  it('an account that is not on the roster\'s pickable list stays unoffered even when named', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} only={['claude9', 'not-an-account']} />);
    expect(screen.getAllByRole('button').filter((b) => /team·|gpt/.test(b.textContent ?? '')).map((b) => b.textContent)).toHaveLength(1);
  });

  it('with nothing left in the narrowed list it says so, in words, rather than rendering nothing', () => {
    const s = fleetSession({ wrapper: 'claude', home: 'claude' });
    render(<SwapSheet session={s} open onClose={vi.fn()} fleet={storeWith([s])} only={[]} />);
    expect(screen.getByText('No account has room right now.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /team·alt/ })).not.toBeInTheDocument();
  });
});
