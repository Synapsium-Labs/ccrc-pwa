// L1, context C3 (Session Conversation): the renewal call's two decisions about its turn (Overlord wave 360, option D of
// wave 359's task note; the roll's D-7541 and D-7552 for the renewal). Pure: the act (`renewalActs.ts#renew`, L4) reads, and
// orders its reads and its call; these rules say whether the call keeps the coordination serialiser, and whether the
// generation and the claim it read just before the call are still the ones it claimed for. Wave 361 adds the step before the
// claim, the Overlord's write-set (`RenewalActsDeps.beforeRenew`): which step refused, whether the refusal lasts, and the event
// that feeds it to the machine (`refusedBeforeCallEvent`).
import type { FleetRole } from '../../../shared/fleetRoles.js';
import type { GenEvent } from './generationMachine.js';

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

/** A call the rule held. */
export type HeldCall = Extract<PreCallVerdict, { go: false }>;

/**
 * The answer a held call records on its claim and feeds the machine: `renew`'s own `refused` ("nothing was touched", the
 * word ccd's exit 3 gives), so the claim never reads as a call whose answer was lost, and the try is fed as a refusal is,
 * `host-failed` before the first half (`renewAnswerEvent`). The word also covers "held before the call, no call made"
 * (wave 360 fix round 1, F5); the reason says which.
 */
export function heldCallAnswer(v: HeldCall): { readonly kind: 'refused'; readonly reason: string } {
  return { kind: 'refused', reason: `held before the call: ${v.detail}` };
}

/**
 * Is a held call's try fed to the machine (wave 360 fix round 1, F1, the coordinator's ruling (a))? A read that could not
 * be made and a row that moved are: the feed re-reads the generation and feeds only the same live try (`clearing`, the
 * episode and the try the claim was made on), so a hold costs the try no more than a ccd refusal does, and a generation that
 * ended or moved to another try is left alone there. A generation gone from the live rows (retired, ended) is never fed, and
 * neither is a claim that is not this try's unanswered one: that try's answer is not this act's to give.
 */
export const heldCallFeeds = (v: HeldCall): boolean => v.why === 'unread' || v.why === 'moved';

// ── The step before the claim (wave 361) ─────────────────────────────────────────────────────────────────────────────

/** The steps of the Overlord's write-set before a renew call (`overlordRoutes.ts#overlordLanePortOf`), each with its words: the
 *  account facts read, the designation's set (`renewalSetOf`), then the route record's set and class writes. A `Record`, so a
 *  new step is a compile error until it has its words. */
export const BEFORE_RENEW_STEP_WORDS = {
  facts: 'the account facts could not be read',
  designation: 'the designation gave no set to write',
  'set-write': 'the set was not written',
  'class-write': 'the model class was not written',
} as const;
export type BeforeRenewStep = keyof typeof BEFORE_RENEW_STEP_WORDS;
/** Whether a word is one of those steps: the guard the coordination code census admits them through (a step rides the
 *  write-set's answer and the act's log line, never a mail or run code). Derived from the map, so it never drifts. */
export const isBeforeRenewStep = (tok: string): tok is BeforeRenewStep => Object.prototype.hasOwnProperty.call(BEFORE_RENEW_STEP_WORDS, tok);

/** The write-set's answer: written, or which step refused, its detail, and whether the refusal lasts (`lasting`): no retry
 *  heals it until the operator or the designation changes (no Overlord bound or another bound, a set that does not spell, an
 *  empty ordered list, a write ccd refused). A refusal that does not last is a read that failed or a write whose answer was
 *  lost, which the next renewal may find healed. */
export type BeforeRenewAnswer =
  | { readonly ok: true }
  | { readonly ok: false; readonly step: BeforeRenewStep; readonly detail: string; readonly lasting: boolean };
export type BeforeRenewRefusal = Extract<BeforeRenewAnswer, { ok: false }>;

/** Does a refused route write last? A write ccd answered and refused, or one the deployed ccd cannot make, does; one whose call
 *  did not run or whose answer was lost (`lost`, `overlordBody.ts#setRoute`) does not. */
export const writeRefusalLasts = (a: { readonly lost?: true }): boolean => a.lost !== true;

/** The refusal's words, which the degraded item carries: the step and its detail. */
export const beforeRenewWords = (r: BeforeRenewRefusal): string =>
  `the renewal was refused before its call: ${BEFORE_RENEW_STEP_WORDS[r.step]} (${r.detail})`;

/**
 * The machine's event for a try the write-set refused, which the act feeds keyed to that try, as it feeds a held call: a
 * lasting refusal degrades the generation once; a passing one fails as a ccd refusal does, before the first half.
 */
export const refusedBeforeCallEvent = (r: BeforeRenewRefusal): GenEvent =>
  ({ kind: 'refused-before-call', lasting: r.lasting, why: beforeRenewWords(r) });
