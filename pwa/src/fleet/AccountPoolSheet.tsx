// Tag an account into a pool, or clear it — the account-side twin of
// PoolSheet.
//
/** Unlike `PoolSheet` (the PROJECT side), this sheet accepts a pool name no
 *  account yet carries. That asymmetry is principled, not accidental: a pool
 *  exists iff some account is in it, so THE ACCOUNT SIDE IS WHERE A POOL IS
 *  CREATED. A free-text name on the project side would strand the project
 *  against a pool with no members; here it is the only way to make one. */
//
// The other deliberate difference from `PoolSheet`: this component does not
// call the API itself. `PoolSheet` owns its own fetch, a per-request
// generation counter and a subscription to the fleet store's `pools` frame,
// because a project's tag can also change out from under an open sheet via
// that live frame. There is no equivalent live frame for account pools in
// this wave — `AccountsScreen` re-measures with the fleet store's 20s
// `GET /api/accounts` poll (C8, D-6440), the same poll every other fact on
// that screen already rides — so the write and its toast/remeasure side effects live
// with the caller (`onSet`), and this component stays a plain, easily-tested
// renderer over whatever `roster`/`current` it is handed. POOL_NAME_RE is
// checked here purely as a courtesy before a request is ever built; the
// server is still the gate (`POST /api/pools/accounts/:id`, Task 7).
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AccountPoolsUnavailableReason, RosterWire } from '../../../shared/api';
import type { AccountPoolWire } from '../../../shared/poolrule';
import { POOL_NAME_RE } from '../../../shared/roster';
import { Button, Sheet, TextInput, TEXT_INPUT_INLINE } from '@overlord/ui';
import { PoolList } from './PoolList';
import { poolOptions } from '../lib/pools';
import './fleet.css';
import { poolAppOlder } from './poolWords';

export interface AccountPoolSheetProps {
  /** `null` while no account row has been selected. */
  account: string | null;
  /** For deriving the roster-declared option buttons (`poolOptions`). */
  roster: readonly RosterWire[];
  /** This account's already-measured pool state — the caller's own
   *  `accountPoolState` read, so the sheet renders what was already
   *  computed rather than a second, possibly differently-timed one. */
  current?: AccountPoolWire;
  /** Item 3 (I1, wave-1 fix round A): true when the fleet-level `pools`
   *  frame MEASURED `accountPools: 'unavailable'` — the deployed `ccd`
   *  predates account pools, so nothing on the fleet reads a tag set from
   *  here yet. `undefined`/`false` covers both "enforced" and "no evidence",
   *  the same no-overclaiming stance `AccountsScreen`'s own `acctPoolDim`
   *  takes: a fleet nobody has measured is not told it is unenforced. The
   *  write below still happens regardless — it is a central `coord.db` row
   *  this server always accepts — this prop only controls whether the
   *  operator is TOLD nothing enforces it yet. */
  unenforced?: boolean;
  /** D-8283: the measured reason beside `unenforced` (`ProjectPoolsWire.accountPoolsReason`). `no-pool-sync` is the
   *  single-box install, where ccd is current and places by the roster's declared pool; `ccd-predates` is an older
   *  ccd; `undefined` (an older server) names no cause. */
  unenforcedReason?: AccountPoolsUnavailableReason;
  open: boolean;
  onClose: () => void;
  /** The pools to WRITE for this account — `[]` clears. The caller performs
   *  the actual `api.setAccountPools` call (and its toast/remeasure), on
   *  the same terms `PoolSheet`'s `onPoolChanged` documents for the project
   *  side, just one level earlier: here the callback IS the write intent,
   *  not a notification after one already happened. */
  onSet: (accountId: string, pools: string[]) => void;
}

/** Review round 1, I4: this used to send `malformed`/`unreadable`/`stale`
 *  all to "This app is older than the fleet; reload" — the wrong remedy for
 *  every one (that sentence is for a genuinely UNRECOGNISED future state,
 *  not any of these three named, current members of `AccountPoolWire`).
 *  Exhaustive over the current five-member union, same reasoning as
 *  `AccountsScreen`'s `acctPoolChip`: the `never` assignment in the default
 *  arm is what makes a sixth member a compile error here. Not producible by
 *  today's server (`resolvedAccountPool` only ever returns
 *  `tagged`/`untagged`), so latent — but an adapter narrows a distinction it
 *  received here just as much as a chip's `word` does. */
const currentCopy = (account: string, current: AccountPoolWire | undefined): string => {
  if (current === undefined) return `This app has not measured ${account}'s pool yet.`;
  switch (current.state) {
    case 'tagged': {
      const carrier = current.origin === 'central' ? '' : ' (the roster default — no central tag is set)';
      return `${account} is in pool ${current.pools[0]}${carrier}.`;
    }
    case 'untagged':
      return `${account} is in no pool — it may serve any project.`;
    case 'malformed':
      return `${account}'s pool tag is malformed and cannot be read as a name.`;
    case 'unreadable':
      return `${account}'s pool tag could not be read — check permissions on the fleet host.`;
    case 'stale':
      return `${account}'s pool projection is stale — the control-plane link may be down.`;
    default: {
      const unhandled: never = current;
      void unhandled;
      return poolAppOlder(account);
    }
  }
};

/** D-8283: the sheet's notice, by the measured reason. The single-box install (`no-pool-sync`) has a current ccd that
 *  places by the roster's declared pool, while the server's forecast and swap check read the central tag, so the
 *  notice says both halves. Exhaustive, so a new reason is a compile error. */
const unenforcedNotice = (reason: AccountPoolsUnavailableReason | undefined): ReactNode => {
  switch (reason) {
    case 'no-pool-sync':
      return (
        <>
          Not applied on this install: it has no pool-sync timer, so a tag set here never reaches <code>ccd</code>,
          which places by the pool the roster declares. The tag is recorded, and the server's forecast and swap check
          use it. Only a Linux <code>--role fleet</code> install runs the timer.
        </>
      );
    case 'ccd-predates':
      return (
        <>
          This fleet's <code>ccd</code> predates account pools — a tag set here is recorded, but
          nothing on the fleet enforces it yet.
        </>
      );
    case undefined:
      return 'A tag set here is recorded, but nothing on the fleet enforces it yet.';
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
};

export function AccountPoolSheet({
  account, roster, current, unenforced, unenforcedReason, open, onClose, onSet,
}: AccountPoolSheetProps): ReactNode {
  const [name, setName] = useState('');

  // A reopened or re-targeted sheet starts the free-text field empty rather
  // than carrying over whatever a previous account or a previous open left
  // typed — the same "scope reset" instinct `PoolSheet` gives its own
  // measured-pool state, simplified: there is no in-flight request state to
  // invalidate here because there is no in-flight request here at all.
  useEffect(() => {
    setName('');
  }, [account, open]);

  if (account === null) return null;

  const options = poolOptions(roster);
  const trimmed = name.trim();
  const validNew = POOL_NAME_RE.test(trimmed);

  // Review round 1, I5: the ONLY prior caller of `create` was this button's
  // own `onClick`, and a disabled `<button>` never dispatches a click at all
  // (browser semantics jsdom reproduces) — so `if (!validNew) return;` had
  // no path that could ever reach it with `validNew` false, and the test
  // asserting "refuses a name off POOL_NAME_RE" was true for a reason that
  // had nothing to do with this line (measured: deleting it left the whole
  // suite green). Enter-to-submit on the text field is a real second caller,
  // not suppressed by the button's `disabled` attribute, so it both closes a
  // small UX gap (a labelled text field beside a button ordinarily submits
  // on Enter) and gives the guard a path a test can actually exercise.
  const create = (): void => {
    if (!validNew) return;
    onSet(account, [trimmed]);
    setName('');
  };

  return (
    <Sheet open={open} onClose={onClose} eyebrow="account pool" title="Which pool is this account in?">
      <p className="sheet-copy">
        {currentCopy(account, current)}{' '}
        An account may serve a project when either side is untagged or the names agree.
      </p>
      {unenforced && (
        <p className="sheet-copy sheet-copy-notice" data-testid="account-pool-unenforced-notice">
          {unenforcedNotice(unenforcedReason)}
        </p>
      )}
      <PoolList
        options={options}
        onPick={(pool) => onSet(account, pool === null ? [] : [pool])}
        noneLabel="no pool set here — defers to the roster's declared default"
      />
      <div className="pool-new-row">
        <label className="pool-new-label" htmlFor="account-pool-new-name">New pool name</label>
        <TextInput
          id="account-pool-new-name"
          /* `font-mono` is this field's own: a pool NAME is an identifier the
             operator matches against `accounts.json`, and the PR title beside
             it is prose. The only declaration the two inline fields did not
             share. */
          className={`pool-new-input ${TEXT_INPUT_INLINE} font-mono`}
          value={name}
          placeholder="pool-name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') create(); }}
        />
        <Button variant="primary" className="pool-new-create" disabled={!validNew} onClick={create}>
          Create
        </Button>
      </div>
    </Sheet>
  );
}
