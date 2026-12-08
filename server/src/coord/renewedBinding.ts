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
// A compaction keeps Claude Code's conversation id, so it keeps the uuid and mints no generation: the binding is already the
// live incarnation's, and nothing moves.

/** The binding as stored: the bound session and the uuid of the incarnation that was bound (null: seeded by the migration). */
export interface BindingFact {
  readonly coordinator: string;
  readonly coordinatorUuid: string | null;
}

/** One recorded generation, text-free: its identity, the session it ran in, its place in the identity's line, whether it is
 *  live (not ended), and the uuid its start was reported under (`continuity_starts.uuid`). */
export interface GenerationFact {
  readonly identity: string;
  readonly sessionId: string;
  readonly term: number;
  readonly n: number;
  readonly live: boolean;
  readonly uuid: string;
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
  /** More than one live generation of that identity, or the stored uuid on more than one generation: the record is not
   *  one line, and nothing is guessed. */
  | 'ambiguous';

export type RenewedBindingVerdict =
  | { readonly kind: 'rebind'; readonly from: string; readonly to: string; readonly identity: string; readonly fromN: number; readonly toN: number }
  | { readonly kind: 'leave'; readonly why: RenewedBindingLeave };

/** Every word `RenewedBindingLeave` holds, derived from a record so a new word is one row. */
const LEAVE_WORDS: Readonly<Record<RenewedBindingLeave, true>> = {
  'no-uuid': true, unread: true, 'bound-to-live': true, 'no-earlier-generation': true, 'no-live-generation': true, ambiguous: true,
};
export const RENEWED_BINDING_LEAVES = Object.keys(LEAVE_WORDS) as readonly RenewedBindingLeave[];

/** The words this module quotes, for the coordination kebab scan: a leave word rides the verdict's `why`, never a mail or run
 *  refusal. Derived from the record, never kept by hand. */
export const isRenewedBindingLeave = (word: string): word is RenewedBindingLeave =>
  Object.prototype.hasOwnProperty.call(LEAVE_WORDS, word);

const leave = (why: RenewedBindingLeave): RenewedBindingVerdict => ({ kind: 'leave', why });
const before = (a: GenerationFact, b: GenerationFact): boolean => a.term < b.term || (a.term === b.term && a.n < b.n);

/**
 * THE decider. `generations` is every recorded generation the caller read for the bound session (any identity, live or
 * ended), or `'unread'`. It answers `rebind` to the live generation's uuid only when:
 * - the stored uuid is the start uuid of exactly one generation, an ended one, run in the bound session;
 * - that generation's identity has exactly one live generation in the bound session, later in the line; and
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
  if (earlier.length > 1) return leave('ambiguous');
  const from = earlier[0]!;
  const live = own.filter((g) => g.live && g.identity === from.identity);
  if (live.length === 0) return leave('no-live-generation');
  if (live.length > 1) return leave('ambiguous');
  const to = live[0]!;
  if (!before(from, to)) return leave('no-live-generation');
  return { kind: 'rebind', from: stored, to: to.uuid, identity: from.identity, fromN: from.n, toN: to.n };
}
