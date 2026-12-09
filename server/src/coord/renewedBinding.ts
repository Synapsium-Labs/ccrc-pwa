// L1 policy: does a programme's coordinator binding move to a renewed incarnation of its bound session (#4537)? Pure: it
// imports nothing, reads only what its caller hands it, and decides; the lifecycle store acts (`carryRenewedBindingsInTx`).
//
// THE RULE. A binding names a session id and the uuid of the incarnation that was bound. A renewal, and a `/clear`, keep the
// session id and change the uuid, so the binding goes on naming an incarnation that no longer runs, and the live one is
// refused on its own programme. The binding moves to the new uuid only when the server's own record proves the new
// incarnation continues the bound one: the continuity lane records each generation of a session identity with the uuid it
// started under (`continuity_generations` joined to `continuity_starts`), so the stored uuid must be the uuid of an EARLIER
// generation of the bound session's identity, and the new uuid must be that same identity's live generation. A name match
// alone never moves it: a new incarnation reusing the session id with no recorded generation linking it to the stored uuid is
// handed nothing (the hand-over door's same-heir rule, `CoordStore#reclaimProgrammeInTx`, keeps the same guard).
//
// THE SEAT, NOT THE NAME (fix round 1, F1). For a coordinator the generation's identity IS its session id, and the lane mints
// the next generation for any start under that id, so a line of generations alone cannot tell a continuing seat from a session
// id reused by a new registry row (a workspace removed and added again under the same id). Each generation carries the row
// incarnation it was minted on (`continuity_generations.rowIncarnation`, the row's `CCRC_SESSION_GENERATION`, which ccd mints
// once when the row is created and keeps across every respawn, swap and wake of it). The carry moves the binding only when
// every generation of the identity from the stored uuid's FIRST generation to the live one agrees on it: two different values
// are `row-changed` (fix round 2, R2-F1: the stored uuid's older generations count too, so a null on the newest of them never
// hides an older recorded row; wave 357, fix D: the span itself starts at that first generation, so a generation on another
// row between two resumes of the stored uuid counts as well). A NULL row incarnation never blocks a carry: a start reported
// without one (a pane spawned without the variable, or a generation recorded before the field existed) is read as "not
// recorded", not as another row. That is this rule's residual, exactly: the chain compared (every generation of the identity
// from the stored uuid's first generation to the live one) carries when its recorded row incarnations are all one value, or
// all null, so a re-created row is still carried by the line alone when that chain records no second value. A generation
// before the stored uuid's first is not in it: a null renewal carried earlier ends the compared chain there (review 5468, L1-2).
//
// A resume keeps Claude Code's conversation id and still mints a generation (an account swap, a wake), so the stored uuid may
// begin more than one ended generation of the identity (F2): `from` is the newest of them. A value that differs across the
// stored uuid's own generations is `ambiguous`: the stored uuid under two identities, or under two different non-null row
// incarnations.
//
// A compaction keeps Claude Code's conversation id, so it keeps the uuid and mints no generation: the binding is already the
// live incarnation's, and nothing moves.

/** The binding as stored: the bound session and the uuid of the incarnation that was bound (null: seeded by the migration). */
export interface BindingFact {
  readonly coordinator: string;
  readonly coordinatorUuid: string | null;
}

/** One recorded generation, text-free: its identity, the session it ran in, its place in the identity's line, whether it is
 *  live (not ended), the uuid its start was reported under (`continuity_starts.uuid`), and the registry row incarnation it
 *  was minted on (null: not recorded). */
export interface GenerationFact {
  readonly identity: string;
  readonly sessionId: string;
  readonly term: number;
  readonly n: number;
  readonly live: boolean;
  readonly uuid: string;
  readonly rowIncarnation: string | null;
}

/** Why a binding is left as it is. */
export type RenewedBindingLeave =
  /** A migration-seeded binding with no uuid compares the id alone: nothing is stuck. */
  | 'no-uuid'
  /** The generations could not be read: nothing is decided on a missing record. */
  | 'unread'
  /** The stored uuid is the uuid of the session's live generation already (a compaction, or a carry already made). */
  | 'bound-to-live'
  /** No earlier generation of the bound session was started under the stored uuid: no recorded fact links the two. */
  | 'no-earlier-generation'
  /** The stored uuid's generation has no live successor of the same identity in the bound session. */
  | 'no-live-generation'
  /** More than one live generation of that identity, or the stored uuid under more than one identity or more than one
   *  non-null row incarnation: the record is not one line, and nothing is guessed. */
  | 'ambiguous'
  /** A generation of the identity from the stored uuid's first to the live one was minted on another registry row of the session id: the id
   *  was reused by a re-created row, not continued by the bound seat (F1). */
  | 'row-changed';

export type RenewedBindingVerdict =
  | { readonly kind: 'rebind'; readonly from: string; readonly to: string; readonly identity: string; readonly fromN: number; readonly toN: number }
  | { readonly kind: 'leave'; readonly why: RenewedBindingLeave };

/** Every word `RenewedBindingLeave` holds, derived from a record so a new word is one row. */
const LEAVE_WORDS: Readonly<Record<RenewedBindingLeave, true>> = {
  'no-uuid': true, unread: true, 'bound-to-live': true, 'no-earlier-generation': true, 'no-live-generation': true, ambiguous: true,
  'row-changed': true,
};
export const RENEWED_BINDING_LEAVES = Object.keys(LEAVE_WORDS) as readonly RenewedBindingLeave[];

/** The words this module quotes, for the coordination kebab scan: a leave word rides the verdict's `why`, never a mail or run
 *  refusal. Derived from the record, never kept by hand. */
export const isRenewedBindingLeave = (word: string): word is RenewedBindingLeave =>
  Object.prototype.hasOwnProperty.call(LEAVE_WORDS, word);

const leave = (why: RenewedBindingLeave): RenewedBindingVerdict => ({ kind: 'leave', why });
const before = (a: GenerationFact, b: GenerationFact): boolean => a.term < b.term || (a.term === b.term && a.n < b.n);
/** How many different non-null row incarnations the rows carry: null is "not recorded", never another row. */
const rowsOf = (gs: readonly GenerationFact[]): number =>
  new Set(gs.flatMap((g) => g.rowIncarnation === null ? [] : [g.rowIncarnation])).size;

/**
 * THE decider. `generations` is every recorded generation the caller read for the bound session (any identity, live or
 * ended), or `'unread'`. It answers `rebind` to the live generation's uuid only when:
 * - the stored uuid began one or more ended generations run in the bound session, all of one identity and at most one non-null
 *   row incarnation, and `from` is the newest of them (a resume keeps the uuid and mints again);
 * - that identity has exactly one live generation in the bound session, later in the line than `from`;
 * - every generation of that identity from the stored uuid's first generation to the live one agrees on the row incarnation
 *   (null agrees with any); and
 * - the live generation's uuid differs from the stored one.
 * Anything else is `leave` with its reason. A row of another session never counts, whatever its uuid.
 */
export function renewedBindingOf(binding: BindingFact, generations: readonly GenerationFact[] | 'unread'): RenewedBindingVerdict {
  const stored = binding.coordinatorUuid;
  if (stored === null) return leave('no-uuid');
  if (generations === 'unread') return leave('unread');
  const own = generations.filter((g) => g.sessionId === binding.coordinator);
  if (own.some((g) => g.live && g.uuid === stored)) return leave('bound-to-live');
  const earlier = own.filter((g) => g.uuid === stored);
  if (earlier.length === 0) return leave('no-earlier-generation');
  if (new Set(earlier.map((g) => g.identity)).size > 1 || rowsOf(earlier) > 1) return leave('ambiguous');
  const from = earlier.reduce((a, b) => (before(a, b) ? b : a));
  const live = own.filter((g) => g.live && g.identity === from.identity);
  if (live.length === 0) return leave('no-live-generation');
  if (live.length > 1) return leave('ambiguous');
  const to = live[0]!;
  if (!before(from, to)) return leave('no-live-generation');
  // The compared chain reaches back to the stored uuid's FIRST generation (wave 357, fix D: the header, the task note and §9
  // of the programme lifecycle spec say so), so a generation on another row between two resumes of the stored uuid counts.
  const first = earlier.reduce((a, b) => (before(b, a) ? b : a));
  const span = own.filter((g) => g.identity === from.identity && !before(g, first) && !before(to, g));
  if (rowsOf(span) > 1) return leave('row-changed');
  return { kind: 'rebind', from: stored, to: to.uuid, identity: from.identity, fromN: from.n, toN: to.n };
}
