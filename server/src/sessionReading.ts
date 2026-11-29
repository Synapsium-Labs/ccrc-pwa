// "Is it alive" and "is it idle", read once (consolidation spec K3 and K4; ARCH-47, #782). L1, pure: no clock, no I/O.
//
// `readSession` is the one function over FACTS; who supplies the facts is the caller's. A display surface feeds it the
// tick's reading, a destructive caller feeds it a fresh one-row read at the act (D-1144: the extra listing is paid by
// `readSessionRecord`, which names a listed-but-unassembled row `unmeasurable` itself since D-1145). Only the function
// is shared, never the reading. It imports L0 alone.
//
// THE LIVENESS TRUTH TABLE lives in `test/session-reading-truth-table.test.ts`: one row per input, the same rows driven
// through this function, through `measureClaimant` and through the real `ccd-tmp-sweep` on fixture HOMEs. The sweep's box-side predicate stays
// (it runs without the server); the table records, row by row, whether it protects the session's temp directory, and
// names the rows where that differs from `presence` (it protects any row with a `.hibernated` file, whatever its
// lifecycle, and it knows no heartbeat or tmux). The other readers of
// the old ladders (the deleted `liveStatus`, the fleet frame, `liveRowFor`, `resolve`, `claimProbe`, the dead-coordinator
// predicate) are pinned on the same rows in `test/session-ladders-characterization.test.ts`.
//
// THE SHAPE IS THE SPEC'S (consolidation spec C1, SessionReading): five parts, not one word. `substrate` is whether the
// session's process is there (`present | absent | unmeasurable`), `lifecycle` is the `sessionLifecycle` word, `turn` is
// `busy | idle | shell | unknown` with the `why` of an unknown, `sleep` is `awake | asleep since T`, and `viewer` is
// `none | open | visible`, or `not-fed` while no caller supplies one (the viewer registry is a different fact under the
// same word, renamed by its own ticket; nothing feeds it yet). `presence` stays, but as a DERIVED word over the parts
// (the wire's `alive | asleep | dead | unknown`): it is computed in one place below and holds no fact of its own.
//
// DOUBT IS NEVER DEAD. Only a proven absence (`absent`) and a lifecycle `lifecycleIsDead` names are `dead`; a listed
// row that could not be assembled, an unlistable registry, an id that is not a registry id and a tmux that did not
// answer are `unknown`. A hibernated session whose pane is gone is `asleep`, not dead (D-5242). A lifecycle that reads
// `unmeasurable` with the pane gone is `unknown` too, `why: 'lifecycleDoubt'`. The destructive door answers that one
// doubt `alive` (D-1140, in `measureClaimant`'s switch on `why`): fail-shut is that caller's policy, not the reading's,
// so a display reader of `presence` sees the doubt as a doubt.
import { DEAD_CAUSES, lifecycleIsDead, unmeasuredFields, type DeadCause, type IdentityField, type Presence, type SessionLifecycle } from '../../shared/api.js';

/** What the registry said about the one id: `SingleRead`'s kinds, with `found` spelled `present`. */
export type RowFact = 'present' | 'absent' | 'unmeasurable' | 'unlistable' | 'bad-id';
/** tmux's verdict on the pane, or `null` when it was not asked (a row that is not present is never taken to tmux). */
export type PaneFact = 'live' | 'gone' | 'unknown' | null;
/** The status word, from the status file first and the pane second; `null` when nothing measured it. */
export type TurnFact = 'busy' | 'idle' | 'shell' | null;
/** The viewer registry's word for this session, when a caller has it. */
export type ViewerWord = 'none' | 'open' | 'visible';

export interface SessionFacts {
  readonly row: RowFact;
  readonly pane: PaneFact;
  /** The registry row's lifecycle; read only when the row is present and the pane is gone. */
  readonly lifecycle: SessionLifecycle | null;
  /** When the row's `.hibernated` marker says the session went to sleep (epoch ms); `null` when it carries none. */
  readonly hibernatedAt: number | null;
  readonly turn: TurnFact;
  /** Optional: no caller feeds the viewer yet, and an absent one reads `not-fed`, never `none`. */
  readonly viewer?: ViewerWord;
}

/** The wire word (`Presence` lives in L0 beside `FleetSession.presence`; re-exported for this module's readers). */
export type { Presence };
export type Turn = 'busy' | 'idle' | 'shell' | 'unknown';
/** Which death (`DEAD_CAUSES` and `DeadCause` live in L0, `shared/api.ts`, beside `DEAD_LIFECYCLES`; re-exported here
 *  for this module's readers). */
export { DEAD_CAUSES, type DeadCause };

/** A dead lifecycle as its cause, checked rather than cast: a lifecycle `lifecycleIsDead` names that `DEAD_CAUSES` does
 *  not is a drift between the two lists, and it throws instead of carrying a cause no reader words. */
export function deadCauseOf(lc: SessionLifecycle): DeadCause {
  const cause = DEAD_CAUSES.find((c) => c === lc);
  if (cause === undefined) throw new Error(`readSession: the dead lifecycle ${lc} is not a DeadCause`);
  return cause;
}

/** Whether the session's process is there. `absent` is a proven absence (no row, or a pane tmux says is gone);
 *  `unmeasurable` is every doubt: an unlistable registry, a bad id, a row that could not be assembled, a tmux that did
 *  not answer or was never asked. */
export type Substrate = 'present' | 'absent' | 'unmeasurable';

/** Why the turn reads `unknown` (or that it was measured): the arm of the ladder that decided it. */
export type TurnWhy = 'measured' | 'unmeasured' | 'noRow' | 'noPane' | 'paneUnknown';
export interface TurnReading { readonly word: Turn; readonly why: TurnWhy }

/** Claude Code's status word as a `Turn`, the ONE place the raw word is read (ARCH-50, K4). An exact allowlist of the three
 *  words the live file writes; every other word, and no word, is `unknown`. Each caller then applies its own policy
 *  (`turnSays`), so a word added later is `unknown` to all of them until someone places it. */
export function turnWordOf(raw: string | null): Turn {
  return raw === 'idle' || raw === 'busy' || raw === 'shell' ? raw : 'unknown';
}

/** The four callers' policies over a `Turn`, named by what they do. They diverge on purpose, and the safe error is each
 *  caller's own: mail held for a false busy is the cost the anchored TS read pays, a key typed into a turn is the cost
 *  ccd's unanchored read refuses (consolidation spec K4; the ARCH-24 corpus holds every column). */
export const TURN_POLICIES = ['mail-gate', 'keystroke', 'sleep', 'stall-watch'] as const;
export type TurnPolicy = (typeof TURN_POLICIES)[number];
/** `rest`: the act may go on. `work`: hold, a turn is or may be running. `doubt`: nothing was measured, and the caller
 *  decides whether that persists into a signal. */
export type TurnSays = 'rest' | 'work' | 'doubt';

const POLICY: Readonly<Record<TurnPolicy, Readonly<Record<Turn, TurnSays>>>> = {
  /** Hold unless idle. A `shell` is `idle` relabelled while a background task runs, so mail may go on it; the mail
   *  mode (`turnidle.ts`) still decides whether it does. */
  'mail-gate': { idle: 'rest', shell: 'rest', busy: 'work', unknown: 'work' },
  /** Refuse unless idle, and treat `unknown` as busy: the act types a key or ends a turn. */
  keystroke: { idle: 'rest', shell: 'work', busy: 'work', unknown: 'work' },
  /** Require idle: a `shell` or an `unknown` word holds the sleep. */
  sleep: { idle: 'rest', shell: 'work', busy: 'work', unknown: 'work' },
  /** `idle` and `shell` are at rest; an `unknown` is doubt, which the stall lane holds as unmeasured. */
  'stall-watch': { idle: 'rest', shell: 'rest', busy: 'work', unknown: 'doubt' },
};

export function turnSays(policy: TurnPolicy, word: Turn): TurnSays {
  return POLICY[policy][word];
}

/** The stall lane's reading of a raw status word, by its own policy. A named helper so the lane (`coord/stall.ts`) spells
 *  no policy name: `mail-routes.test.ts` scans `coord/` for quoted kebab words, and a policy name is not a code. */
export function stallWatchSays(raw: string | null): TurnSays {
  return turnSays('stall-watch', turnWordOf(raw));
}

export type SleepReading =
  | { readonly kind: 'awake' }
  /** `since` is the marker's epoch ms. A marker whose stamp cannot be read parses to `null` upstream and is no marker. */
  | { readonly kind: 'asleep'; readonly since: number };

/** `not-fed` is a declared arm, not a measurement: the caller supplied no viewer fact. */
export type ViewerReading = ViewerWord | 'not-fed';

/** Why the presence is what it is, one word per arm of the ladder (a caller words its own sentence from it). */
export type PresenceWhy =
  | 'rowAbsent' | 'rowUnassembled' | 'rowUnlistable' | 'badId'
  | 'paneLive' | 'paneUnknown' | 'hibernated' | 'lifecycleDead' | 'lifecycleAlive' | 'lifecycleDoubt';

export interface SessionReading {
  readonly substrate: Substrate;
  /** The registry row's lifecycle word; `null` when it was not read (no row, or a pane that is live or unanswered). */
  readonly lifecycle: SessionLifecycle | null;
  readonly turn: TurnReading;
  readonly sleep: SleepReading;
  readonly viewer: ViewerReading;
  /** DERIVED from the parts above by `readSession`'s ladder, never a second fact. */
  readonly presence: Presence;
  readonly why: PresenceWhy;
  /** Set exactly when `presence` is `dead`. */
  readonly deadCause: DeadCause | null;
}

interface Verdict {
  readonly presence: Presence;
  readonly why: PresenceWhy;
  readonly substrate: Substrate;
  readonly deadCause?: DeadCause;
  readonly asleep?: true;
}

/** The ladder: facts to presence, one arm per `PresenceWhy`. */
function presenceOf(f: SessionFacts): Verdict {
  switch (f.row) {
    case 'absent': return { presence: 'dead', why: 'rowAbsent', substrate: 'absent', deadCause: 'absent' };
    case 'unmeasurable': return { presence: 'unknown', why: 'rowUnassembled', substrate: 'unmeasurable' };
    case 'unlistable': return { presence: 'unknown', why: 'rowUnlistable', substrate: 'unmeasurable' };
    case 'bad-id': return { presence: 'unknown', why: 'badId', substrate: 'unmeasurable' };
    case 'present': break;
    default: {
      const _x: never = f.row;
      return _x;
    }
  }
  if (f.pane === 'live') return { presence: 'alive', why: 'paneLive', substrate: 'present' };
  // `null` on a present row is a caller that never asked tmux: nothing measured the pane.
  if (f.pane === 'unknown' || f.pane === null) return { presence: 'unknown', why: 'paneUnknown', substrate: 'unmeasurable' };
  const lc = f.lifecycle;
  if (lc === 'stopped' && f.hibernatedAt !== null) return { presence: 'asleep', why: 'hibernated', substrate: 'absent', asleep: true };
  if (lc === null || lc === 'unmeasurable') return { presence: 'unknown', why: 'lifecycleDoubt', substrate: 'absent' };
  if (lifecycleIsDead(lc)) return { presence: 'dead', why: 'lifecycleDead', substrate: 'absent', deadCause: deadCauseOf(lc) };
  return { presence: 'alive', why: 'lifecycleAlive', substrate: 'absent' };
}

/** What one frame row says of whether its session is still there, for a reader that must tell doubt from gone. Four
 *  words, because the two callers (`claimVerdictOf`, the delegation frame's `livenessOf`) answer each one differently.
 *  `doubt` is a row with an identity field unmeasured (D12, whatever else it says), or one whose pane says nothing: tmux
 *  did not answer (`unknown`), or a supervisor still beats over a gone pane (`alive` with lifecycle `restarting`, the one
 *  lifecycle that reads alive with no pane). */
export type RowStanding = 'here' | 'doubt' | 'asleep' | 'gone';

/** The facts `rowStanding` reads, named once so its callers' row types do not spell them again. */
export interface RowStandingFacts {
  readonly presence?: Presence; readonly lifecycle?: SessionLifecycle | null; readonly unmeasured?: readonly IdentityField[];
}

/** A session's measured account, or null when the registry could not read its wrapper. */
export function measuredWrapperOf(row: Pick<RowStandingFacts, 'unmeasured'> & { readonly wrapper: string }): string | null {
  return unmeasuredFields(row).includes('wrapper') ? null : row.wrapper;
}

/** D-6908, on the wire's `presence` rather than the old `status === 'dead'`, which is every pane tmux did not call live.
 *  A row with no `presence` said nothing, and nothing said is doubt (an older row; `shared/api.ts` on `presence`).
 *
 *  `unknown` with lifecycle `unmeasurable` is `gone`, not doubt. It is the ladder's `lifecycleDoubt`: a stamp that will
 *  not parse over a pane tmux proved gone. The ruling keeps exactly two cases, and a torn stamp does not clear itself, so
 *  as doubt it would hold a claim for 8 hours. It stays what it was before D-6908. The row cannot tell that from the same
 *  torn stamp with tmux silent, which therefore reads `gone` too, also as before. */
export function rowStanding(row: RowStandingFacts): RowStanding {
  if (unmeasuredFields(row).length > 0) return 'doubt';
  switch (row.presence) {
    case 'alive': return row.lifecycle === 'restarting' ? 'doubt' : 'here';
    case 'asleep': return 'asleep';
    case 'dead': return 'gone';
    case 'unknown': return row.lifecycle === 'unmeasurable' ? 'gone' : 'doubt';
    case undefined: return 'doubt';
  }
}

const turnOf = (f: SessionFacts): TurnReading => {
  if (f.row !== 'present') return { word: 'unknown', why: 'noRow' };
  if (f.pane === 'gone') return { word: 'unknown', why: 'noPane' };
  if (f.pane !== 'live') return { word: 'unknown', why: 'paneUnknown' };
  return f.turn === null ? { word: 'unknown', why: 'unmeasured' } : { word: f.turn, why: 'measured' };
};

export function readSession(f: SessionFacts): SessionReading {
  const v = presenceOf(f);
  return {
    substrate: v.substrate,
    lifecycle: f.row === 'present' && f.pane === 'gone' ? f.lifecycle : null,
    turn: turnOf(f),
    sleep: v.asleep === true && f.hibernatedAt !== null ? { kind: 'asleep', since: f.hibernatedAt } : { kind: 'awake' },
    viewer: f.viewer ?? 'not-fed',
    presence: v.presence,
    why: v.why,
    deadCause: v.deadCause ?? null,
  };
}
