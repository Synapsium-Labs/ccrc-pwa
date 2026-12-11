// L1, context C3 (Session Conversation): the renewal call's two decisions about its turn (Overlord wave 360, option D of
// wave 359's task note; the roll's D-7541 and D-7552 for the renewal). Pure: the act (`renewalActs.ts#renew`, L4) reads, and
// orders its reads and its call; these rules say whether the call keeps the coordination serialiser, and whether the
// generation and the claim it read just before the call are still the ones it claimed for.
import type { FleetRole } from '../../../shared/fleetRoles.js';

/**
 * Does this role's renewal call keep the coordination serialiser across the call? Only the Overlord's (the coordinator's
 * ruling on wave 360's T1 question). Its designation doors (retire, rebind, restart, and the Settings writes of its set) act
 * on its body under the serialiser only, never on the body's session queue, so the serialiser is what keeps them from
 * racing ccd's roll of that body. Every other role's call runs on its session's queue alone: whatever else acts on its
 * process is on that queue too, or never waited for the serialiser (the stop and archive doors' ccd calls). Once the
 * designation's body acts take the body's queue, this answers false for the Overlord too.
 */
export const renewCallHoldsSerialiser = (role: FleetRole): boolean => role === 'overlord';

/** What the call claimed for: the target's generation, identity and session, and the renewal's episode and try. */
export interface PreCallTarget {
  readonly genId: number; readonly identity: string; readonly sessionId: string;
  readonly episode: number; readonly try: number;
}

/** The generation read in the call's own turn: live (its fields the rule compares), gone (no longer live), or unread. */
export type PreCallGeneration =
  | { readonly kind: 'live'; readonly g: {
    readonly id: number; readonly identity: string; readonly sessionId: string; readonly state: string;
    readonly enteredAt: number; readonly attempts: number;
  } }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unread'; readonly detail: string };

/** The renewal's calls read in the same turn (`renewCallsOf` for the target's generation and episode), or unread. */
export type PreCallClaims =
  | { readonly ok: true; readonly calls: readonly { readonly try: number; readonly answer: string | null }[] }
  | { readonly ok: false; readonly detail: string };

/** The call goes ahead, or it does not, and why: `gone` and `moved` are the generation's, `claim` the claim row's, `unread` a
 *  read that failed (never "unchanged"). */
export type PreCallVerdict =
  | { readonly go: true }
  | { readonly go: false; readonly why: 'gone' | 'moved' | 'claim' | 'unread'; readonly detail: string };

/**
 * The pre-call re-read's rule. The call goes ahead only when the generation is still live and is still the one the claim
 * was made on (same id, identity and session, `clearing`, the same episode and try: the after-call `reread`'s test, plus the
 * identity a go-live's restamp moves), and the claim for this try stands, still unanswered.
 */
export function preCallVerdict(t: PreCallTarget, gen: PreCallGeneration, claims: PreCallClaims): PreCallVerdict {
  if (gen.kind === 'unread') return { go: false, why: 'unread', detail: `the generation could not be read (${gen.detail})` };
  if (gen.kind === 'gone') return { go: false, why: 'gone', detail: 'the generation is no longer live' };
  const g = gen.g;
  if (g.id !== t.genId || g.identity !== t.identity || g.sessionId !== t.sessionId) {
    return { go: false, why: 'moved', detail: `the generation is now ${g.identity}'s on ${g.sessionId}` };
  }
  if (g.state !== 'clearing' || g.enteredAt !== t.episode || g.attempts !== t.try) {
    return { go: false, why: 'moved', detail: `the generation moved on (${g.state}, try ${g.attempts})` };
  }
  if (!claims.ok) return { go: false, why: 'unread', detail: `the claim could not be read (${claims.detail})` };
  const mine = claims.calls.find((c) => c.try === t.try);
  if (mine === undefined) return { go: false, why: 'claim', detail: `no claim stands for try ${t.try}` };
  if (mine.answer !== null) return { go: false, why: 'claim', detail: `try ${t.try} was already answered (${mine.answer})` };
  return { go: true };
}
