// The Overlord's body part and the Throne Room's own lines: their words and their pure deciders (Overlord W1 home B, Task 5; spec
// 2026-11-09 §3.1, §3.2, §4, §6.4; plan `w1-home.md` Task 5; Overlord wave 299). Ring L1: no store, no React, no DOM, no clock and
// no `lib/api.ts`; it imports types, L0 shared vocabulary and other L1 modules only, and `now` is always an argument. `BodyPart.tsx`
// (L4, drawn in Settings › The Overlord since wave 299) and `OverlordPlace.tsx` (L4) draw what these answer and decide nothing.
//
// WHICH CONTROLS A STATE DRAWS is one table (`BODY_CONTROLS`), read by `bodyControlsOf` and by the tests alike:
// - `none` and `failed-start` draw Start (the second as "Start again", with the failed attempt's sentence);
// - `pending` draws no control: a start is in flight, and a second one is the spec's "no second start" (the door refuses it
//   `overlord-attempt-pending`);
// - `bound` draws Open and Rebind, and Restart only when the readiness read's `restartable` is true (F2: never keyed on the
//   word, so a `dead` word with `restartable: false` offers no Restart);
// - `unmeasured` draws no control: a designation that could not be read is not acted on.
// Start is never in the `bound` or `pending` row. A new designation kind without a row is a compile error here.
import {
  ATTEMPT_OUTCOME_MAP, OVERLORD_MODEL_CLASSES,
  type AttemptOutcome, type DesignationView, type OverlordModelClass, type PendingKind,
} from '../../../shared/overlord-designation';
import type { ReadinessDeadWhy, ReadinessWire, ReadinessWord } from '../../../shared/overlord-readiness';
import type { PoolSet } from '../../../shared/poolset';
import { designationStateOf, designationWordOf, type DesignationState } from './homePlace';
import type { ReadState } from './readState';

export type BodyControl = 'start' | 'open' | 'rebind' | 'restart';

/** The controls each designation kind draws, before the readiness read adds Restart to `bound`. */
export const BODY_CONTROLS: Readonly<Record<DesignationState['kind'], readonly BodyControl[]>> = {
  none: ['start'],
  'failed-start': ['start'],
  pending: [],
  bound: ['open', 'rebind'],
  unmeasured: [],
};

/** Whether the door would act, except while the anchor slot is lowered: the readiness read's own `restartable`, from an
 *  answered or stale read; any other read (loading, unmeasured, absent) offers nothing, because nothing unmeasured reads as a
 *  value. Never keyed on the word. */
export function restartableOf(readiness: ReadState<ReadinessWire>): boolean {
  return (readiness.state === 'answered' || readiness.state === 'stale') && readiness.value.restartable === true;
}

/** The controls the part draws for a designation state: the table's row, and Restart after Rebind while `restartable`. */
export function bodyControlsOf(d: DesignationState, readiness: ReadState<ReadinessWire>): readonly BodyControl[] {
  const row = BODY_CONTROLS[d.kind];
  return d.kind === 'bound' && restartableOf(readiness) ? [...row, 'restart'] : row;
}

export const BODY_WORDS = {
  start: 'Start The Overlord',
  startAgain: 'Start again',
  starting: 'Starting…',
  open: 'Open The Overlord',
  rebind: 'Rebind The Overlord',
  rebindAnyway: 'Rebind anyway',
  restart: 'Restart The Overlord',
  working: 'Working…',
  model: 'Model class',
  accounts: 'Accounts it may use',
  untagged: 'Untagged accounts',
  /** Spec §3.1: the forced rebind stops the old session first. */
  forceSentence: 'The old Overlord session does not measure dead. Rebinding anyway stops it first, then starts a replacement.',
  unmeasured: 'The designation could not be read, so nothing here can act on it until it can be.',
  noAccounts: 'Pick at least one pool, or untagged accounts: an empty set serves nothing.',
  waitsForAccounts: 'Start waits for the accounts to load, so the set it sends is the one you see.',
} as const;

// ── Start's two inputs ──

/** The model class the first start offers selected: the cheaper one. `fable` is offered, never the default. */
export const DEFAULT_MODEL_CLASS: OverlordModelClass = 'opus';

const MODEL_CLASS_LABEL: Readonly<Record<OverlordModelClass, string>> = { opus: 'Opus', fable: 'Fable' };

/** The class radios, in the vocabulary's order, so a class the wire gains is a compile error here until it is worded. */
export const MODEL_CLASS_OPTIONS: readonly { readonly value: OverlordModelClass; readonly label: string }[] =
  OVERLORD_MODEL_CLASSES.map((value) => ({ value, label: MODEL_CLASS_LABEL[value] }));

/** The account set the form sends: the roster's pools the operator has not switched off, in the roster's order (`options` is
 *  `poolOptions`' answer), and the yes or no for untagged accounts. The form keeps what was switched OFF, so a pool the roster
 *  gains after the form opened starts on, as the rest do. A name switched off that the roster no longer carries is dropped. */
export function accountSetOf(options: readonly string[], off: readonly string[], untagged: boolean): PoolSet {
  return { pools: options.filter((p) => !off.includes(p)), untagged };
}

/** Whether untagged accounts open ON (slug `first-start-set-every-pool-untagged-off`): off, the spec's default for that field,
 *  while the roster has a pool or has not been heard yet; on only where the heard roster has no pool at all, because then
 *  nothing else could serve. */
export function openingUntaggedOf(options: readonly string[], accountsHeard: boolean): boolean {
  return accountsHeard && options.length === 0;
}

/** The yes or no for untagged accounts the form sends: the operator's own pick once made, else the opening. */
export function untaggedOf(pick: boolean | null, options: readonly string[], accountsHeard: boolean): boolean {
  return pick ?? openingUntaggedOf(options, accountsHeard);
}

/** Why Start cannot send, or null: the accounts read has not landed (the roster is not heard, so no set is the operator's
 *  yet), or the set is empty, which serves nothing and which the door would refuse. */
export type StartGate = { readonly kind: 'waiting' | 'empty'; readonly text: string };
export function startGateOf(set: PoolSet, accountsHeard: boolean): StartGate | null {
  if (!accountsHeard) return { kind: 'waiting', text: BODY_WORDS.waitsForAccounts };
  return set.pools.length === 0 && !set.untagged ? { kind: 'empty', text: BODY_WORDS.noAccounts } : null;
}

/** The label of Start for a state: "Start again" after a failed attempt. */
export function startLabelOf(d: DesignationState): string {
  return d.kind === 'failed-start' ? BODY_WORDS.startAgain : BODY_WORDS.start;
}

/** A designate answer's warning in words. `unknown-pool` names a pool no account carries (the door answers only that one on
 *  main); a warning this build does not know is drawn raw, never swallowed. */
export function designateWarningText(w: { readonly warning: string; readonly pool?: string }): string {
  if (w.warning === 'unknown-pool' && typeof w.pool === 'string') {
    return `No account is in the pool ${w.pool}, so it serves nothing until one is.`;
  }
  return `Warning: ${w.warning}`;
}

// ── what the part says of the row ──

/** The sentence beside the part for a state, or null when the frame's own state word says it all. A designation still
 *  loading says nothing here (the frame says "Loading…"). */
export function bodyLeadOf(d: DesignationState): string | null {
  if (d.kind === 'unmeasured') return d.why === 'loading' ? null : BODY_WORDS.unmeasured;
  return null;
}

/** A failed first start's sentence, one per outcome the wire names; an outcome this build does not know is drawn raw. */
export const ATTEMPT_OUTCOME_TEXT: Readonly<Record<AttemptOutcome, string>> = {
  'overlord-sandbox-unmet': "The last start failed: the session's sandbox check did not hold, so it was stopped.",
  'create-failed': 'The last start failed: the session could not be created.',
  'deadline-passed': 'The last start failed: the session never reported before its deadline.',
  'authority-unrecorded': 'The last start failed: the sandbox check held, but the authority journal would not record it before the deadline.',
  retired: 'The last Overlord was retired while its start was pending.',
  'consent-off': 'The last automatic start was stopped: the start consent was off when it would have gone live.',
};

/** The outcome as a sentence. `ATTEMPT_OUTCOME_MAP` is the wire's vocabulary: a word outside it is drawn raw. */
export function attemptOutcomeText(outcome: string): string {
  return Object.hasOwn(ATTEMPT_OUTCOME_MAP, outcome) ? ATTEMPT_OUTCOME_TEXT[outcome as AttemptOutcome] : `The last start failed (${outcome}).`;
}

// ── the Throne Room's own lines (Overlord wave 299) ──
//
// The Throne Room is the Overlord's session: the chat under a slim header. Start, Open, Rebind, Restart and the ladder live in
// Settings › The Overlord, so the place names where they are and never draws one.

export const THRONE_WORDS = {
  /** The header's name for the Overlord. */
  name: 'The Overlord',
  /** The gear's accessible name. */
  gear: "The Overlord's settings",
  /** What the place's one step-up is for, in "Changing … needs a fresh check": the restore's confirm or the start consent. */
  stepSubject: "the Overlord's records",
  /** The link to the settings screen, inside a sentence. */
  settingsLink: 'Settings › The Overlord',
  /** Before the link, when no Overlord is designated. */
  noneLead: 'Start one in',
  /** Before the link, after a failed first start's outcome. */
  failedLead: 'Start it again in',
  /** A latch's link to its card. */
  latchLink: 'Clear it in Settings',
  /** The report panel's toggle. */
  reports: 'Reports',
} as const;

/** The state word a BOUND Overlord takes from its readiness word (review 4713 C, taken in wave 299's fix round): a bound
 *  designation alone says "running", which is false beside a stopped readiness word, so each readiness word that is not running
 *  says what it is. `null` keeps the designation's own word: ready, unproved, degraded, a dialog, wedged, deaf, saturated, and an
 *  `unmeasured` word, which cannot vouch either way. A full record (review 4725 F6), so a new readiness word is a compile error
 *  here, never a silent "running". */
export const BOUND_READINESS_WORDS: Readonly<Record<ReadinessWord, string | null>> = {
  absent: 'No session is bound to The Overlord.',
  off: 'The Overlord is off.',
  unmeasured: null,
  dead: 'The Overlord has stopped.',
  restarting: 'The Overlord is restarting.',
  renewing: 'The Overlord is renewing.',
  degraded: null,
  stranded: 'The Overlord cannot run.',
  'dialog-open': null,
  wedged: null,
  deaf: null,
  saturated: null,
  unproved: null,
  ready: null,
};

/** The header's state word: the designation's (`designationWordOf`), unless the Overlord is bound and an answered (or stale)
 *  readiness read names a word in `BOUND_READINESS_WORDS`. A readiness read with no answer says nothing over the designation. */
export function placeWordOf(designation: ReadState<DesignationView | null>, readiness: ReadState<ReadinessWire>): string {
  const own = designationWordOf(designation);
  if (designation.state === 'loading' || designationStateOf(designation).kind !== 'bound') return own;
  if (readiness.state !== 'answered' && readiness.state !== 'stale') return own;
  return Object.hasOwn(BOUND_READINESS_WORDS, readiness.value.word) ? BOUND_READINESS_WORDS[readiness.value.word] ?? own : own;
}

/** What the place says of a stopped Overlord (review 4713 C; its words by cause since review 4725 F1). Nothing unless it is bound
 *  and its readiness reads `dead`. Then, first match:
 *  - `pending`: a start or a rebind is pending inside its deadline, so Restart and Rebind both refuse
 *    (`overlord-attempt-pending`): the line says one is under way, and advises neither;
 *  - by the row's `why` (`DEAD_WHY_LINE`): `repeated` for a third restart in the hour (Rebind), `bound` for a body still down
 *    past its restart bound (its supervisor is restarting it, so Restart refuses); any other cause, or a why this build does not
 *    know, is `restart` when Restart would act (`restartableOf`) and `stopped` when it would not.
 *  - a pending record past its deadline still stands until the deadline sweep clears it, and Rebind refuses on any pending record
 *    with no deadline check (review 4741 F2), so while one stands `repeated` is never said: a third restart reads as a cause
 *    then (`restart` or `stopped`, which Restart's own verdict decides, since Restart treats an overdue attempt as over).
 *  Every line points at Settings › The Overlord, where those controls and their refusals live. */
export type StoppedKind = 'restart' | 'repeated' | 'bound' | 'stopped';
export type StoppedNote =
  | { readonly kind: StoppedKind } | { readonly kind: 'pending'; readonly attempt: PendingKind } | null;
/** The readiness words that mean stopped, read through a table (never a literal compared to the word: the refusal ratchet). */
const STOPPED_WORDS: Readonly<Partial<Record<ReadinessWord, true>>> = { dead: true };
/** A dead row's line by its `why`: `cause` defers to `restartable`. A full record over the why words (review 4725 F1), so a new
 *  why is a compile error here until it has a row. */
export const DEAD_WHY_LINE: Readonly<Record<ReadinessDeadWhy, 'repeated' | 'bound' | 'cause'>> = {
  'third-restart': 'repeated',
  'restart-bound': 'bound',
  asleep: 'cause',
  absent: 'cause',
  stopped: 'cause',
  orphan: 'cause',
  'never-started': 'cause',
};
const isDeadWhy = (why: string): why is ReadinessDeadWhy => Object.hasOwn(DEAD_WHY_LINE, why);
export function stoppedNoteOf(d: DesignationState, readiness: ReadState<ReadinessWire>, pending: PendingFacts | null,
  now: number, startLineDrawn: boolean): StoppedNote {
  // While the start line is drawn it is the slot's one line (§4; auto-start PR 4, F8): the lane recovering a bound dead body
  // says "Bringing the Overlord back", so this note's "It has stopped" yields.
  if (startLineDrawn) return null;
  if (d.kind !== 'bound') return null;
  if ((readiness.state !== 'answered' && readiness.state !== 'stale') || STOPPED_WORDS[readiness.value.word] !== true) return null;
  if (pending !== null && now < pending.deadlineAt) return { kind: 'pending', attempt: pending.kind };
  const why = readiness.value.why;
  const line = why !== null && isDeadWhy(why) ? DEAD_WHY_LINE[why] : 'cause';
  if (line === 'bound' || (line === 'repeated' && pending === null)) return { kind: line };
  return { kind: restartableOf(readiness) ? 'restart' : 'stopped' };
}

/** The stopped line's words: the lead before the link and the link to Settings › The Overlord. */
export const STOPPED_LINE_WORDS: Readonly<Record<StoppedKind, { readonly lead: string; readonly link: string }>> = {
  restart: { lead: 'It has stopped:', link: 'Restart it in Settings › The Overlord' },
  repeated: { lead: 'It has stopped, restarting repeatedly:', link: 'Rebind it in Settings › The Overlord' },
  bound: { lead: 'It has been down past its restart bound, and is still being restarted:', link: 'Follow it in Settings › The Overlord' },
  stopped: { lead: 'It has stopped:', link: 'See what can be done in Settings › The Overlord' },
};
const PENDING_UNDER_WAY: Readonly<Record<PendingKind, string>> = { designate: 'a start', rebind: 'a rebind' };
/** The pending line's lead: the attempt under way (a kind this build does not know is "an attempt"), and its link. */
export function pendingStoppedWords(attempt: PendingKind): { readonly lead: string; readonly link: string } {
  const what = Object.hasOwn(PENDING_UNDER_WAY, attempt) ? PENDING_UNDER_WAY[attempt] : 'an attempt';
  return { lead: `It has stopped, and ${what} is under way:`, link: 'Follow it in Settings › The Overlord' };
}

/** What the place says of Start in a state: nothing while an Overlord is bound or starting, or while the read is unanswered (the
 *  header's designation word says it); `none` with no Overlord designated, and `failed` with the failed first start's sentence. */
export type StartNote = { readonly kind: 'none' } | { readonly kind: 'failed'; readonly outcome: string } | null;
export function startNoteOf(d: DesignationState, startLineDrawn: boolean): StartNote {
  // The start line says it instead, with the consent on (F8): the slot holds one line.
  if (startLineDrawn) return null;
  if (d.kind === 'none') return { kind: 'none' };
  if (d.kind === 'failed-start') return { kind: 'failed', outcome: attemptOutcomeText(d.outcome) };
  return null;
}

/** A pending attempt, from the designation read: its session, its kind and its deadline. Null unless an answered (or stale)
 *  read carries one, so a read that failed never draws a deadline. */
export interface PendingFacts { readonly sessionId: string; readonly kind: PendingKind; readonly deadlineAt: number }
export function pendingOf(read: ReadState<DesignationView | null>): PendingFacts | null {
  if (read.state !== 'answered' && read.state !== 'stale') return null;
  const p = read.value?.pending ?? null;
  return p === null ? null : { sessionId: p.sessionId, kind: p.kind, deadlineAt: p.deadlineAt };
}

const PENDING_KIND_TEXT: Readonly<Record<PendingKind, string>> = { designate: 'A start', rebind: 'A rebind' };

/** The pending attempt's line: its kind, the session it created and how long its deadline has left (`now` is the caller's). A
 *  kind this build does not know is drawn raw. */
export function pendingWords(p: PendingFacts, now: number): string {
  const lead = Object.hasOwn(PENDING_KIND_TEXT, p.kind) ? PENDING_KIND_TEXT[p.kind] : `A ${p.kind}`;
  const left = p.deadlineAt - now;
  const rest = left <= 0 ? 'Its deadline has passed.' : `It goes live within ${Math.ceil(left / 60_000)} min, or fails.`;
  return `${lead} is pending on ${p.sessionId}. ${rest}`;
}

// ── refusals ──

/** The refusal word an answer's body carries, or null (a body with no word, or no body). */
export function refusalWordOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const word = (body as { error?: unknown }).error;
  return typeof word === 'string' ? word : null;
}

/** The refusal words that force lifts: `overlord-body-alive` only. A table, read by `Object.hasOwn`, never a comparison of the
 *  word to a literal (the refusal ratchet's rule), so a second word is a row. */
const FORCE_WORDS: Readonly<Record<string, true>> = { 'overlord-body-alive': true };

/** Whether a refused Rebind offers "Rebind anyway": only a word in `FORCE_WORDS`. */
export function offersForce(word: string | null): boolean {
  return word !== null && Object.hasOwn(FORCE_WORDS, word);
}

/** The binding a refused Rebind was refused for: the session and the designation term the store held at that moment. */
export interface ForceOffer { readonly sessionId: string; readonly term: number }

/** The live binding of a designation read (an answered or stale one), or null: no row, no binding, or a read that is not
 *  an answer. Nothing unmeasured reads as a binding. */
function bindingOf(read: ReadState<DesignationView | null>): ForceOffer | null {
  if (read.state !== 'answered' && read.state !== 'stale') return null;
  const row = read.value;
  return row === null || row.bound === null ? null : { sessionId: row.bound.sessionId, term: row.term };
}

/** The offer a refusal makes: the refusal's word is one force lifts and the designation read, as the store held it when the
 *  Rebind was refused, names a binding. Otherwise null (no offer). */
export function forceOfferOf(word: string | null, read: ReadState<DesignationView | null>): ForceOffer | null {
  return offersForce(word) ? bindingOf(read) : null;
}

/** Whether the offer still stands: the current designation read binds the same session at the same term. A binding that moved
 *  (another session, a new term, no binding, or a read that is not an answer) drops it, so a forced rebind is never offered
 *  on a premise the console no longer holds. */
export function forceStands(offer: ForceOffer | null, read: ReadState<DesignationView | null>): boolean {
  const now = bindingOf(read);
  return offer !== null && now !== null && now.sessionId === offer.sessionId && now.term === offer.term;
}

/** Whether a refusal's line is drawn: one that came with an offer goes with it. */
export function refusalStands(cameWithOffer: boolean, offerStands: boolean): boolean {
  return !cameWithOffer || offerStands;
}
