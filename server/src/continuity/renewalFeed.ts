// L1, context C3 (Session Conversation): the renewal act's decisions (Overlord spec §3.3.11 H12 and H13; W1a renewal act
// Task 4). Pure: every reading arrives as an argument. The lane (`generationsLane.ts`, L4) reads the rows and the fleet,
// asks these, feeds `generationStep` what they answer and runs the acts (`renewalActs.ts`, L4); it decides nothing itself.
//
// - `renewalPermit`: may a due generation's renewal start this pass? The host must be able to renew (`hibernate-fresh`), a
//   coordinator must still read as one (the role re-read at the permit, review 2149 F12), a hold-off that stands holds hard
//   triggers too (review 2149 F1: a renewal ccd refused goes back, and its hard trigger waits out the hold-off instead of
//   draining again on the next pass), a coordinator waits for the Overlord (`overlordFirst`, hard renewals included), and a
//   soft trigger waits for `softRenewalMay`. A hard trigger ignores the soft budget and the preconditions.
// - `renewalFeed`: the events one pass feeds a generation, in order. Each is stamped; an event stamped before the state's
//   stored deadline is fed before `deadline`, and one stamped at or after it is not fed at all, so a fact that arrived in
//   time is never lost to a deadline seen on the same pass (m6, slug events-before-the-deadline-first). `deadline` is last.
// - `renewAnswerEvent`: `SessionHost.renew`'s answer as the machine's event, on its side of the receipt's first half: an
//   unknown half (`unreachable`) and an unproven start (`unproven`, ccd's exit 7) count as after it for a retry, never as
//   before (sessionHost.ts's failure contract).
// - `renewOwed`: the try a `clearing` generation still owes a `renew` call for, from the calls the lane claimed: at most one
//   call per (generation, try), so a retry or a restart never starts a second fresh conversation for one try.
// - `actsOfStep`: which of a written step's machine actions the lane acts on, and the degraded item's reason. Holding and
//   releasing deliveries need no act (the mail gate reads `state`); the probe schedule opens rounds itself; a mint ends and
//   mints; and `renew` is owed by `renewOwed`, never run straight off a step, so a retry waits for the next pass and its
//   receipt read.
import { HOLD_OFF_MS, RENEWAL_LANE_PERIOD_MS, type GenerationState, type RenewalTrigger, type TriggerClass } from '../../../shared/continuity.js';
import type { GenAction, GenEvent } from './generationMachine.js';
import { overlordFirst, type OverlordGenerationReading } from './renewalOrder.js';
import type { SoftAnswer, SoftWait } from './softRenewal.js';
import type { RenewalPrompt, RenewResult } from './sessionHost.js';
import type { Reading } from './renewalDue.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import { OPEN_ITEM_STATES, type ItemState } from '../../../shared/ledgers.js';
import { OVERLORD_ITEM_PROGRAMME } from '../../../shared/overlord-sequence.js';
import { STRANDED_ITEM_OF, type StrandedOrigin } from '../coord/incarnationRebindPolicy.js';
import { newestClaimedWorkRuns, type BindingReadPort } from '../coord/bindingReads.js';

/** THE FIRST LINE OF A RENEWED GENERATION, BY ROLE (Overlord W1 door process A2, Task 5): the `INJECTED_PROMPTS` row the
 *  renewal act delivers at `first-prompt` and at `renudge-card`. The Overlord has no shell, so its line names its doors
 *  (`overlord-first-prompt`, which designation A sends to a new body too); every other role reads its card with `ccrc-api`. */
export const FIRST_PROMPT_OF_ROLE: Readonly<Record<FleetRole, RenewalPrompt>> = {
  overlord: 'overlord-first-prompt', auditor: 'renewal-first-prompt', replay: 'renewal-first-prompt',
  researcher: 'renewal-first-prompt', worker: 'renewal-first-prompt', reviewer: 'renewal-first-prompt', coordinator: 'renewal-first-prompt', plain: 'renewal-first-prompt',
};

/** At most this many generations are newly fed by `resumed-long` in one lane pass (wave 357, fix A's bound). Fix A lets the row
 *  fire on a first generation started by a resume, and how many live generations stood past its threshold at the release could
 *  not be read (no read door exposes the generations), so the first passes are safe by construction: a further `resumed-long`
 *  due waits (`resumed-long-bound`) and feeds on a later pass. No other row is bounded: a hard due renews at its session's own
 *  drain, as before. Beside the lane's per-pass batch constants in spirit (`GENERATIONS_START_BATCH`), decided here. */
export const RESUMED_LONG_FEEDS_PER_PASS = 1;

/** Why a due generation's renewal does not start this pass. */
export type PermitWait = 'capability-missing' | 'role-changed' | 'overlord-first' | 'resumed-long-bound' | SoftWait;
export type Permit = { readonly feed: true; readonly cls: TriggerClass } | { readonly feed: false; readonly waitFor: PermitWait };

export interface PermitInputs {
  readonly isCoordinator: boolean;
  /** The trigger's class, as the due record stored it. */
  readonly cls: TriggerClass;
  /** The trigger itself, as the due record stored it (null: a record from before the column; never bounded). */
  readonly why: RenewalTrigger | null;
  /** How many generations `resumed-long` newly fed earlier in this pass (wave 357, fix A's bound). */
  readonly resumedLongFed: number;
  /** `capSupported(…, 'hibernate-fresh')` for the box (Table 11.1d: without it the renewal lane does not run). */
  readonly canRenew: boolean;
  /** The generation is a coordinator's and its role, re-read this pass, no longer reads as one (or could not be read). */
  readonly roleChanged: boolean;
  /** A hold-off stands on the generation's own age (`holdOffStands`): it holds a hard trigger as well as a soft one. */
  readonly holdOff: boolean;
  readonly overlord: OverlordGenerationReading;
  /** `softRenewalMay`'s answer for this generation; read only for a soft trigger. */
  readonly soft: SoftAnswer;
}

/** May the renewal start? The host first, the role, the hold-off, then the Overlord for a coordinator (hard included),
 *  then, for a soft trigger only, the soft answer, and last the per-pass bound on `resumed-long` (wave 357). */
export function renewalPermit(i: PermitInputs): Permit {
  if (!i.canRenew) return { feed: false, waitFor: 'capability-missing' };
  if (i.roleChanged) return { feed: false, waitFor: 'role-changed' };
  if (i.holdOff) return { feed: false, waitFor: 'hold-off' };
  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };
  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };
  if (i.why === 'resumed-long' && i.resumedLongFed >= RESUMED_LONG_FEEDS_PER_PASS) return { feed: false, waitFor: 'resumed-long-bound' };
  return { feed: true, cls: i.cls };
}

/** Does a hold-off stand? Its end and the generation's age on the same observed frame (`softTimesOf`), as
 *  `softRenewalMay` reads them. */
export function holdOffStands(t: { readonly generationAgeObservedMs: number; readonly holdOffUntilObservedMs: number | null }): boolean {
  return t.holdOffUntilObservedMs !== null && t.generationAgeObservedMs < t.holdOffUntilObservedMs;
}

/** One generation's facts at a pass, as the feed reads them. Every time is wall milliseconds. */
export interface FeedFacts {
  /** The effective state and its deadline (`effectiveGeneration`). */
  readonly state: GenerationState;
  readonly deadlineAt: number | null;
  readonly now: number;
  /** A due the permit answered `feed` for (active, or degraded when hard), or null. */
  readonly due: { readonly cls: TriggerClass } | null;
  /** The hold table and the turn marker say the session is drained (measured this pass). */
  readonly drained: boolean;
  /** When this generation's handover note arrived, or null. */
  readonly handoverAt: number | null;
  readonly renudged: boolean;
  /** In `clearing`: when the current try's `renew` was claimed, if its answer was never recorded (a crash between the call
   *  and its answer), or null. */
  readonly unansweredClaimAt: number | null;
  /** The row was switched off while this generation's walk is a live one (review 2149 F13). */
  readonly disarmed: boolean;
  /** In `clearing` (wave 356): when the session's running process started, read this pass (null: not measured), and when this
   *  `clearing` episode began. Absent: not read, which feeds nothing. */
  readonly processStartedAt?: number | null;
  readonly episodeFrom?: number;
  /** In `clearing` (wave 356 fix round 1, F1): the registry's hibernated marker time (`SessionRecord.hibernatedAt`), measured
   *  `null` when the row carries no marker; unmeasured when the row was not read. Absent: not read, which feeds nothing. */
  readonly hibernatedAt?: Reading<number | null>;
}

/** Did no try of this renewal end the session's conversation (wave 356)? `ccd hibernate --roll --fresh` always replaces the
 *  session's process, so a process that started at least one lane period before the `clearing` episode began is still the one
 *  the renewal would have ended, whatever answer was lost: an unreachable answer or a claim never answered, which the machine
 *  counts as after the first half. A process start that was not measured proves nothing.
 *
 *  Unless the roll began (fix round 1, F1): ccd writes the hibernated marker before it stops the unit and kills the pane, so a
 *  ccd that died between the two leaves the old process running with the marker written. A marker from the episode (or the
 *  margin before it) therefore keeps the deadline's degrade and its item; only a marker read and found absent, or one older than
 *  that, lets the kept process count. An unmeasured marker proves nothing, as an unmeasured process start does.
 *
 *  The clocks (m1): the process start and the marker are the FLEET box's epoch times, compared unconverted with the SERVER's
 *  episode start. The margin of one lane period (30 s) assumes the two clocks agree to well within it; a fleet clock lagging by
 *  more reads a restarted process as old, and a marker written in the episode as an earlier sleep. */
export function processKept(processStartedAt: number | null | undefined, episodeFrom: number | undefined,
  hibernatedAt?: Reading<number | null>): boolean {
  return typeof processStartedAt === 'number' && episodeFrom !== undefined && processStartedAt <= episodeFrom - RENEWAL_LANE_PERIOD_MS
    && hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null || hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS);
}

/** The registry row's facts the hibernated marker's reading is decided from: a structural slice of the server's
 *  `SessionRecord`, so this L1 file imports no adapter. */
export interface MarkerRowFacts {
  /** The marker's time, or null: no marker listed, or a listed one that gave no time and had no stop stamp to borrow from. */
  readonly hibernatedAt: number | null;
  /** The lifecycle fields listed but not measured this pass; `stopped` among them means the stop stamp did not read. */
  readonly lifecycleUnmeasured: readonly string[];
  /** A plain field (the marker's read among them) was listed but unreadable this pass. */
  readonly plainFieldUnreadable?: true;
}

/** The hibernated marker's reading for the generations lane's gather (wave 356 fix round 2, F1 and F2): the one decider the
 *  port in `watch.ts` answers through. Measured only when the row's read of the marker was measured; three conditions answer
 *  unmeasured, never "no marker":
 *  - no registry row for the session;
 *  - the stop stamp did not read (`stopped` unmeasured), since the marker's time can be borrowed from it;
 *  - a listed field did not read (`plainFieldUnreadable`). A listed marker whose read failed, with no stop stamp to borrow a
 *    time from, folds to a null time (`hibernatedAtOf` in the registry), and this flag is the record's only trace of it. The flag
 *    is broader than the marker (any plain field that failed to read sets it), and the record carries nothing narrower, so a
 *    row with some other unreadable field reads unmeasured too: wider only toward the safe direction, a kept degrade.
 *  Not covered: a marker that read but whose body gives no time, with no stop stamp, also folds to null with no flag. ccd
 *  writes the marker by a temporary file and a rename, so only a writer of another format leaves such a body. */
export function hibernatedReadingOf(row: MarkerRowFacts | undefined): Reading<number | null> {
  if (row === undefined) return { kind: 'unmeasured', why: 'no registry row' };
  if (row.lifecycleUnmeasured.includes('stopped')) return { kind: 'unmeasured', why: 'stop stamp unreadable' };
  if (row.plainFieldUnreadable === true) return { kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' };
  return { kind: 'measured', value: row.hibernatedAt };
}

/** An event the feed stamped, before ordering. */
interface Stamped { readonly at: number; readonly event: GenEvent }

/** Is a fact stamped `at` in time for a state whose deadline is `deadlineAt`? A state with no deadline takes every fact. */
export function beforeDeadline(at: number, deadlineAt: number | null): boolean {
  return deadlineAt === null || at < deadlineAt;
}

/** A `carded` generation's card read, as the lane feeds it (THE CARD READ): the newest full read by the conversation its start
 *  reported (`cardReadOfStart`), fed as `card-read` with `hashMatches` true only when that read was of the session's current
 *  card; null when there is no read, or when it was made at or after the state's deadline (the deadline wins, m6). One rule for
 *  the lane's feed (`cardReadFeed`) and the probe door's `carded` window (`noRoundAnswer`, which waits only for a matching
 *  event), so the two cannot drift (wave 351, F2). */
export function cardReadEventOf(read: { readonly at: number; readonly current: boolean } | null, deadlineAt: number | null):
  Extract<GenEvent, { kind: 'card-read' }> | null {
  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;
  return { kind: 'card-read', hashMatches: read.current };
}

/** The nudge point of `carded`: its deadline less the lane period (review 1912 F3), never a second stored fact. */
export function nudgeAtOf(deadlineAt: number): number {
  return deadlineAt - RENEWAL_LANE_PERIOD_MS;
}

/** The events of one pass for one generation, in the order they are fed: stamped facts that arrived before the deadline,
 *  oldest first, then `deadline` when it has passed. Facts the state does not take are not stamped at all. */
export function renewalFeed(f: FeedFacts): readonly GenEvent[] {
  // A live walk whose row was switched off ends at once, whatever else this pass read (review 2149 F13).
  if (f.disarmed && RENEWING_STATES.has(f.state)) return [{ kind: 'disarmed' }];
  const stamped: Stamped[] = [];
  if (f.due !== null && (f.state === 'active' || (f.state === 'degraded' && f.due.cls === 'hard'))) {
    stamped.push({ at: f.now, event: { kind: 'due', cls: f.due.cls } });
  }
  if (f.state === 'draining' && f.drained) stamped.push({ at: f.now, event: { kind: 'drained' } });
  // Wave 357, fix H: the handover ask wakes the session, and it writes its note inside the turn the ask started, which undoes the
  // drain `draining` measured. The note is taken only once the session is drained again, so the renew that `clearing` sends
  // at once is never sent into that turn, where ccd's roll refuses `session-busy` and the walk goes back with no restart.
  // Until then the walk waits; its deadline still clears it.
  if (f.state === 'checkpointed' && f.handoverAt !== null && f.drained) stamped.push({ at: f.handoverAt, event: { kind: 'handover' } });
  // No nudge at or after the deadline: the card is not asked of a generation that degrades on this pass (review 2149 F15).
  if (f.state === 'carded' && !f.renudged && f.deadlineAt !== null && f.now >= nudgeAtOf(f.deadlineAt) && f.now < f.deadlineAt) {
    stamped.push({ at: nudgeAtOf(f.deadlineAt), event: { kind: 'nudge-due' } });
  }
  // A try claimed and never answered is an unknown half, which counts as after the first half (the port's contract; review
  // 2149 F6): fed at the deadline, stamped when it was claimed, so the deadline then degrades rather than going back.
  if (f.state === 'clearing' && f.unansweredClaimAt !== null && f.deadlineAt !== null && f.now >= f.deadlineAt) {
    stamped.push({ at: f.unansweredClaimAt, event: { kind: 'host-failed', afterEnd: true } });
  }
  const events = stamped.filter((s) => beforeDeadline(s.at, f.deadlineAt)).sort((a, b) => a.at - b.at).map((s) => s.event);
  // Wave 356: at the clearing deadline the half is measured again, after every answer, so the deadline reads what it finds.
  if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(f.processStartedAt, f.episodeFrom, f.hibernatedAt)) {
    events.push({ kind: 'host-kept' });
  }
  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push({ kind: 'deadline' });
  return events;
}

/** `renew`'s answer as the machine's event (the port's failure contract): `started` is the receipt's first half; an
 *  answer that touched nothing fails before it; `wake-failed` gives up at once, since ccd put the old conversation back to
 *  sleep and a retry would find no pane (review 2149 F5); every other answer fails after it, or leaves the half unknown,
 *  which a retry treats as after it. */
export function renewAnswerEvent(r: RenewResult): GenEvent {
  switch (r.kind) {
    case 'started': return { kind: 'host-ended' };
    case 'refused': case 'kill-failed': case 'capability-missing': return { kind: 'host-failed', afterEnd: false };
    case 'wake-failed': return { kind: 'host-gave-up' };
    case 'wake-unrestored': case 'unproven': case 'unreachable': return { kind: 'host-failed', afterEnd: true };
    default: { const never: never = r; return never; }
  }
}

/** The try a generation owes a `renew` call for: its current try (`attempts`) while it is `clearing` and no call was
 *  claimed for that try; otherwise null. */
export function renewOwed(state: GenerationState, attempts: number, claimedTries: readonly number[]): number | null {
  if (state !== 'clearing' || attempts < 1) return null;
  return claimedTries.includes(attempts) ? null : attempts;
}

/** One act the lane takes for a generation: the port's calls, the system mail, the checkpoint, the item and the hold-off. */
export type RenewalAct =
  | { readonly kind: 'renew'; readonly try: number }
  | { readonly kind: 'first-prompt' }
  | { readonly kind: 'renudge-card' }
  | { readonly kind: 'ask-handover' }
  | { readonly kind: 'assemble-checkpoint' }
  // `refused` (review 5778 F3): a refusal before the call degraded it, so the role's refusal how lines are the true ones.
  | { readonly kind: 'raise-item'; readonly why: string; readonly about?: ItemAbout; readonly refused?: true }
  | { readonly kind: 'set-hold-off' }
  // Wave 356: a late proof settles the stay's renewal item while it is open (`itemsToSettle`), with the proof in words.
  | { readonly kind: 'settle-item'; readonly why: string }
  | { readonly kind: 'spot-probe' }
  // The start probe race (wave 350): a start round still unanswered a lane period after it opened (`startNoticeOf`), announced
  // by the spot round's notice, once a round. The renewing gate lets it through in `probing` (`renewalHoldsMail`).
  | { readonly kind: 'start-probe'; readonly roundId: string }
  // The PreCompact arm's route field (the renewal hand-offs, Task 6): planned only on a change, live only.
  | { readonly kind: 'precompact-field'; readonly value: 'refuse' | 'allow' };

/** What an item says the session is doing now: the `renew` answer the renewal ended on, when it was one that left the
 *  session other than on its current conversation (review 2149 F5), or a stop that did not end it (exit 6, F4). */
export type ItemAbout = 'wake-failed' | 'wake-unrestored' | 'unproven' | 'unreachable' | 'kill-failed';

/** The item's sentence for where the session stands, by `about` (review 2149 F5): true for exits 4, 5, 6 and 7. `degraded` is
 *  the role's own sentence for what `degraded` means for it (`RenewalItemHome.degraded`, review 5778 F3): it stands in for the
 *  sentence of a session left on its current conversation, and follows every other one. */
export function itemStandsWords(about: ItemAbout | undefined, degraded?: string): string {
  if (degraded === undefined) return sessionStandsWords(about);
  return about === undefined ? degraded : `${sessionStandsWords(about)} ${degraded}`;
}
function sessionStandsWords(about: ItemAbout | undefined): string {
  switch (about) {
    case 'wake-failed': return 'ccd could not start the fresh conversation and put the session back to sleep on its old one, so it sleeps until mail or an open screen wakes it.';
    case 'wake-unrestored': return 'ccd could not start the fresh conversation or bring the old one back, so the session may have no conversation running.';
    case 'unproven': return 'ccd could not prove the fresh start and put the old conversation back, so it keeps working on its old conversation.';
    case 'unreachable': return 'ccd\'s answer could not be read, so where the session stands is not known.';
    case 'kill-failed': return 'ccd stopped its unit and wrote its hibernated marker, but could not end the conversation (exit 6), so its pane may run unsupervised.';
    case undefined: return 'It keeps working on its current conversation and its card.';
    default: { const never: never = about; return never; }
  }
}

/** The `renew` answers an item names (`ItemAbout`), or undefined for one that leaves the session where it was. */
export function itemAboutOf(answer: string | null): ItemAbout | undefined {
  return answer === 'wake-failed' || answer === 'wake-unrestored' || answer === 'unproven' || answer === 'unreachable'
    || answer === 'kill-failed' ? answer : undefined;
}

/** The acts a `renew` answer asks for besides its event (review 2149 F4): exit 6 stopped the unit and wrote the marker
 *  without ending the conversation, so the operator is told, whatever the generation steps to. */
export function answerActs(answer: RenewResult): readonly RenewalAct[] {
  return answer.kind === 'kill-failed' ? [{ kind: 'raise-item', why: 'ccd could not end its conversation', about: 'kill-failed' }] : [];
}

/** Why a step into `degraded` degraded, in plain words, from the state it left and the event that moved it. */
export function degradeWhy(from: GenerationState, event: GenEvent): string {
  if (event.kind === 'probes') return 'its second probe round failed';
  if (event.kind === 'host-gave-up') return 'ccd could not wake the fresh conversation';
  if (event.kind === 'disarmed') return 'the continuity row was switched off during the renewal';
  // Wave 361: the refusal's own words, which step refused and its detail (`renewalPreCall.ts#refusedBeforeCallEvent`).
  if (event.kind === 'refused-before-call') return event.why;
  if (event.kind !== 'deadline') return `${event.kind} in ${from}`;
  switch (from) {
    case 'draining': return 'it did not drain before the deadline, and it was never proven';
    case 'checkpointed': return 'its checkpoint was not taken before the deadline';
    case 'clearing': return 'no fresh conversation was proven before the clearing deadline';
    case 'carded': return 'the fresh conversation did not read its card before the deadline';
    case 'probing': return 'its probes were not passed before the deadline';
    default: return `the ${from} deadline passed`;
  }
}

/** A step's `raise-item` act: its why, the `renew` answer it follows (`about`, F5) and whether a refusal before the call
 *  degraded it (`refused`, review 5778 F3); an unset field is left out. */
const raiseOf = (why: string, about: ItemAbout | undefined, refused: boolean): RenewalAct =>
  ({ kind: 'raise-item', why, ...(about === undefined ? {} : { about }), ...(refused ? { refused: true as const } : {}) });

/** The acts a written step asks for (the header): its machine actions, less those the lane takes no act for. A step into
 *  `degraded` sets the hold-off too, so a hard trigger that still stands waits it out rather than draining again on the
 *  next pass: an unproven generation ccd refused, one whose wake failed, one that never drained (review 2149 F1, slug
 *  hold-off-bounds-a-failed-hard-renewal). `about` is the `renew` answer the step's renewal last had, which the item's
 *  words follow (F5). */
export function actsOfStep(actions: readonly GenAction[], from: GenerationState, event: GenEvent, about?: ItemAbout): readonly RenewalAct[] {
  const out: RenewalAct[] = [];
  for (const a of actions) {
    if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off') out.push({ kind: a });
    else if (a === 'raise-item') out.push(raiseOf(degradeWhy(from, event), about, event.kind === 'refused-before-call'));
    else if (a === 'settle-item' && event.kind === 'late-proof') out.push({ kind: 'settle-item', why: lateProofWords(event.readAt, event.passedAt) });
  }
  if (actions.includes('raise-item') && !actions.includes('set-hold-off')) out.push({ kind: 'set-hold-off' });
  return out;
}

/** The renewal item's title up to its reason, which also finds an open one already raised for the same generation; exit 6's
 *  item (review 2149 F4) has its own, so neither stands in for the other. */
export function renewalItemPrefix(sessionId: string, n: number, about?: ItemAbout): string {
  return `Renewal of ${sessionId} (generation ${n}) ${about === 'kill-failed' ? 'stopped its unit' : 'degraded'}`;
}

/** The generation a renewal item is about, read back from its title (`renewalItemPrefix`), or null when the title is not one
 *  of `sessionId`'s renewal items (D-9495, review A3). Read only on an item `isDegradedRenewalItem` holds is the server's
 *  own, so the title is the server's spelling. */
export function renewalItemGenerationOf(sessionId: string, title: string): number | null {
  const head = `Renewal of ${sessionId} (generation `;
  if (!title.startsWith(head)) return null;
  const rest = title.slice(head.length);
  const close = rest.indexOf(')');
  const digits = close < 0 ? '' : rest.slice(0, close);
  if (!/^[1-9][0-9]{0,8}$/.test(digits)) return null;
  const n = Number(digits);
  return title.startsWith(renewalItemPrefix(sessionId, n)) || title.startsWith(renewalItemPrefix(sessionId, n, 'kill-failed')) ? n : null;
}

/** The `soonLabel` the server writes on a degraded renewal's item (`renewalActs.ts#raiseDegraded`), the one spelling. */
export const RENEWAL_ITEM_SOON_LABEL = 'renewal';

/** Where a role's degraded renewal item is raised, and how it reads (wave 361): on the programme of the coordinator's newest
 *  claimed work run, labelled `renewal`, so its tick moves the coordinator's binding (D-9495, `isDegradedRenewalItem`); on the
 *  Overlord's items programme (`OVERLORD_ITEM_PROGRAMME`, where its readiness items stand) with no label, so its tick is a plain
 *  tick: the Overlord holds no programme binding a tick could move; or nowhere, for a role with no item (`null`). A `Record`
 *  over the role, so a new role is a compile error until its row says where its item goes. */
/** `how` is the item's how lines; `refusedHow`, where a role has one, replaces them for a refusal before the call (review 5778
 *  F3: a refusal's remedy is not a failed probe round's); `degraded`, the role's sentence for what `degraded` means for it
 *  (`itemStandsWords`). */
export type RenewalItemHome =
  | { readonly kind: 'claimed-programme'; readonly soonLabel: string; readonly how: readonly string[]; readonly refusedHow?: readonly string[]; readonly degraded?: string }
  | { readonly kind: 'programme'; readonly programme: string; readonly soonLabel: string | null; readonly how: readonly string[];
    readonly refusedHow?: readonly string[]; readonly degraded?: string };
/** The hold-off a degrade sets, in the item's words: the permit refuses every due inside it, the operator's Renew now included. */
const HOLD_OFF_WORDS = `${HOLD_OFF_MS / 60_000} minutes`;
export const RENEWAL_ITEM_HOME: Readonly<Record<FleetRole, RenewalItemHome | null>> = {
  coordinator: { kind: 'claimed-programme', soonLabel: RENEWAL_ITEM_SOON_LABEL,
    how: ['Open the session and check that it is working.', 'Nothing else is needed while it works: its next hard trigger renews it again.'] },
  // The Overlord's `degraded` is the chat rung (§3.3.11, the ladder reads it as standing): no holds and no acts.
  overlord: { kind: 'programme', programme: OVERLORD_ITEM_PROGRAMME, soonLabel: null,
    degraded: 'The Overlord is degraded to the chat rung: it holds nothing and takes no acts until it renews.',
    how: ['Read the reason above: it names what stopped the renewal.',
      `Use Renew now from its session menu to try again. A Renew now within ${HOLD_OFF_WORDS} of this item waits until that hold-off ends. Its next hard trigger renews it too.`],
    refusedHow: ['Fix what the reason names: its binding, or its account set or model class in Settings › The Overlord.',
      `Then use Renew now from its session menu. A Renew now within ${HOLD_OFF_WORDS} of the refusal waits until that hold-off ends.`,
      `Until it renews, no soft trigger renews it. A hard trigger that still stands (such as its hard cap, its account outside its set, its class unservable, its account load or model drift) tries again once every ${HOLD_OFF_WORDS}, and holds its deliveries while it drains.`] },
  auditor: null, replay: null, researcher: null, worker: null, reviewer: null, plain: null,
};

/** The programme a role's degraded renewal item is raised, looked up and settled on (`RENEWAL_ITEM_HOME`), or undefined for a
 *  role with none or a coordinator whose claimed programme could not be read. `claimed` reads the coordinator's newest claimed
 *  work run's programme, and is asked only for that home. */
export function renewalItemProgramme(role: FleetRole, claimed: () => string | undefined): string | undefined {
  const home = RENEWAL_ITEM_HOME[role];
  if (home === null) return undefined;
  return home.kind === 'programme' ? home.programme : claimed();
}

/** The one reader of a generation's item programme (review 5778 F6): `renewalItemProgramme`, its claimed read the programme
 *  of the coordinator's newest claimed work run (`newestClaimedWorkRuns`, a pure read over the store's port). The acts' raise
 *  and settle and the lane's standing check all ask it; the lane may import this file, which imports nothing that sends. */
export function itemProgrammeOf(coord: Pick<BindingReadPort, 'bindingRunsOf' | 'run'>, g: { readonly role: FleetRole; readonly identity: string }): string | undefined {
  return renewalItemProgramme(g.role, () => {
    const runs = newestClaimedWorkRuns(coord, g.identity);
    return runs.ok ? runs.runs[0]?.program : undefined;
  });
}

/** The `soonLabel` of the item the rebind raises for a binding it leaves behind (D-9495, review G1 (b)). Never
 *  `RENEWAL_ITEM_SOON_LABEL`: that item is no degraded renewal's (`isDegradedRenewalItem`), so its tick is a plain tick and
 *  moves no binding. */
export const STRANDED_ITEM_SOON_LABEL = 'hand over';

/** The title of that item, which is also its key: one Hand over item per programme and bound conversation, ever
 *  (`generationsLane.ts#raiseStrandedItems`), so a later pass, a restart or a dismiss never raises it again. The neutral
 *  item has its own title, and both can stand for one binding (`uncheckedItemTitle`). */
export function strandedItemTitle(slug: string, sessionId: string, uuid: string): string {
  return `Programme ${slug} is still bound to an earlier conversation of ${sessionId} (${uuid})`;
}

/** Does the server's item for a binding left behind stand (D-9495, reviews G1 (b) and H2)? It does when an item with exactly
 *  this title, raised by the server (`ccrc`, its raise event's actor), exists in ANY state: open, ticked, done, dismissed or
 *  withdrawn, so a later pass, a restart or a dismiss never raises it again. An item the coordinator raised with the same title
 *  never stands for it: the bound session cannot quiet the server's ask by raising a look-alike first. */
export function strandedItemStands(items: readonly { readonly title: string; readonly origin: string | null }[], title: string): boolean {
  return items.some((i) => i.origin === 'ccrc' && i.title === title);
}

/** Whether a binding a rebind left behind raises its item on this pass: only once the generation's walk, as the pass reads
 *  it (`effectiveGeneration`), has ended, `active` or `degraded`. Live, the rebind is asked only at go-live and for an `active`
 *  generation, so it holds there; in shadow every live generation is asked on every pass, and a shadow walk still in flight (a
 *  mint is `carded` on the shadow column) gives its conversation the walk's seconds to read its card before the operator is
 *  asked. */
export function strandedRaisesAt(state: GenerationState): boolean {
  return state === 'active' || state === 'degraded';
}

/** The `soonLabel` of the NEUTRAL item the rebind raises for a binding it leaves behind whose workspace it could not check
 *  (the security review's ruling: `STRANDED_ITEM_OF`'s `check`). Never `STRANDED_ITEM_SOON_LABEL`: it recommends no Hand over. */
export const UNCHECKED_ITEM_SOON_LABEL = 'check first';

/** The title of that neutral item, which is also its key: one neutral item per programme and bound conversation, ever, as
 *  there is one Hand over item (`strandedItemStands` is asked with the title being raised). The two titles differ, so both
 *  kinds can stand for one binding when what the server can show changes between passes: a neutral item raised while the
 *  start had no row incarnation, then the Hand over item once a later generation shows the binding on the registry's
 *  current row (or the other way round). Each says what was shown when it was raised; neither moves anything. */
export function uncheckedItemTitle(slug: string, sessionId: string, uuid: string): string {
  return `Check which workspace programme ${slug}'s binding to ${sessionId} (${uuid}) belongs to`;
}

/** Why a binding was left behind, per the policy's origin (`StrandedOrigin`), as the item says it. Keyed by the type, so a new
 *  origin is a compile error until it has its words. */
const STRANDED_BECAUSE: Readonly<Record<StrandedOrigin, (slug: string) => string>> = {
  'unproven': (slug) => `${slug} is still bound to an earlier conversation of the same workspace that never read its card`,
  'unrecorded': (slug) => `${slug} is still bound to an earlier conversation that no generation of its workspace records`,
  'own-card-unread': (slug) => `its current conversation has not read its card, and ${slug} is still bound to an earlier conversation of the same workspace`,
  'no-incarnation': (slug) => `its start recorded no workspace incarnation, and ${slug} is still bound to an earlier conversation`,
  'lineage-unreadable': (slug) => `the record of its conversations could not be read, and ${slug} is still bound to another conversation`,
};

/** The item a binding left behind raises (D-9495, review G1 (b), the security review's ruling): its title (the key), label
 *  and words, by the policy's origin (`StrandedBinding`). `hand-over` (a binding shown to be of the row the registry holds now)
 *  says how to mend it: Hand over to the same session takes its current conversation (`incarnationRebindPolicy.ts#identityPathUuid`).
 *  `check` says only that the server could not check which workspace the binding belongs to, names the programme and the
 *  session, and asks the operator to check before changing the coordinator: it never recommends Hand over, because the bound
 *  conversation may be another workspace's that reused the id. Any start can leave one, so the words name none. */
export function strandedItemOf(slug: string, sessionId: string, uuid: string, origin: StrandedOrigin):
  { readonly kind: 'hand-over' | 'check'; readonly title: string; readonly soonLabel: string; readonly why: string; readonly how: string[] } {
  if (STRANDED_ITEM_OF[origin] === 'hand-over') {
    return {
      kind: 'hand-over', title: strandedItemTitle(slug, sessionId, uuid), soonLabel: STRANDED_ITEM_SOON_LABEL,
      why: `${sessionId} is in a new conversation, but ${STRANDED_BECAUSE[origin](slug)}, so it `
        + `cannot be proven to be the same coordinator and was not moved. Until it is moved, every call ${sessionId} makes for ${slug} is refused.`,
      how: ['Open the session and check that it is the coordinator of this programme.',
        `Then use Hand over on the programme's page and hand ${slug} to ${sessionId}: its current conversation keeps the programme.`],
    };
  }
  return {
    kind: 'check', title: uncheckedItemTitle(slug, sessionId, uuid), soonLabel: UNCHECKED_ITEM_SOON_LABEL,
    why: `${sessionId} is in a new conversation, but ${STRANDED_BECAUSE[origin](slug)} (${uuid}). The server could not check `
      + `which workspace that conversation belongs to: it may be another workspace that used the session id ${sessionId} before. `
      + `Nothing was moved, and calls for ${slug} from ${sessionId}'s current conversation are refused.`,
    how: [`Check which workspace conversation ${uuid} belonged to (its session's history or transcript) before you change ${slug}'s coordinator.`,
      'Dismiss this item once you have checked.'],
  };
}

/** Is this item the server-minted item of a degraded renewal (D-9495)? Keyed on its ORIGIN, the
 *  actor of its `raise` event, which only the server writes as `ccrc` (a coordinator's raise is `coordinator`), and on the fields
 *  the server's raise sets: a `do` item with no action, labelled `renewal`, raised in the renewed session's name. Never on its
 *  title or text: a session can raise an item that reads the same, and its raise is its own. */
export function isDegradedRenewalItem(i: {
  readonly origin: 'operator' | 'coordinator' | 'ccrc' | null; readonly kind: string; readonly soonLabel: string | null;
  readonly action: unknown; readonly raisedBy: string;
}): boolean {
  return i.origin === 'ccrc' && i.kind === 'do' && i.action === null && i.soonLabel === RENEWAL_ITEM_SOON_LABEL && i.raisedBy !== '';
}

/** Where a degraded generation's item stands, as the lane read it: one stands (`renewalItemStanding`), none does on a
 *  programme it claims, or no programme to raise one on (another role, or none claimed or readable). */
export type ItemStanding = 'stands' | 'none' | 'no-programme';

/** One renewal item as the store holds it, in any state: what `renewalItemStanding` reads of it. `closedAt` is when it was
 *  closed (done, dismissed or withdrawn), or null while it waits. */
export interface RenewalItemRead {
  readonly title: string; readonly state: ItemState; readonly raisedAt: number; readonly closedAt: number | null;
}

/** Does a renewal item stand for this generation's current stay in its state (wave 352, slug degraded-item-stands-for-its-stay)?
 *  It does when an item with the prefix was raised in the stay (at or after `stay`, the time the generation entered the state
 *  it holds), in ANY state: an item the operator ticked and the coordinator confirmed, or one the operator dismissed or the
 *  coordinator withdrew, closes the stay's ask, and the lane never raises it again for the same stay. An item from an earlier
 *  stay stands for this one while it is still open or checking (one open item per generation, the renewal act's to keep), and
 *  once it is closed during this stay (closed at or after `stay`): an answer covers the stay that is still degraded when it is
 *  given (fix round 1 of wave 352, F1). A stay with none of these is owed its item, so a raise a crash or a throwing raise lost
 *  is raised on a later pass (review 2149 F3), and a generation that degrades again after its item was answered raises its own
 *  new one. The one decider of the fact: the lane's standing act and the act's own check before it raises both ask it. */
export function renewalItemStanding(items: readonly RenewalItemRead[], prefix: string, stay: number): boolean {
  return items.some((i) => i.title.startsWith(prefix)
    && (i.raisedAt >= stay || OPEN_ITEM_STATES.includes(i.state) || (i.closedAt !== null && i.closedAt >= stay)));
}

/** The words a settled renewal item carries (wave 356): what proved the generation after it degraded. */
export function lateProofWords(readAt: number, passedAt: number): string {
  return `The server proved the session itself after the renewal degraded: its conversation read its current card by `
    + `${new Date(readAt).toISOString()} and passed a start round at ${new Date(passedAt).toISOString()}, so it is working again.`;
}

/** The items a late proof settles (wave 356): the stay's degraded renewal items that still wait on the operator, `open` only.
 *  Never one the operator ticked (`checking`), answered, dismissed or that is done, and never exit 6's item, whose prefix
 *  (`stopped its unit`) the degraded prefix does not match. A settled item is `done`, raised in the stay, so it still stands for
 *  that stay (`renewalItemStanding`, the one decider of standing, which this does not replace). */
export function itemsToSettle<I extends RenewalItemRead>(items: readonly I[], prefix: string): readonly I[] {
  return items.filter((i) => i.title.startsWith(prefix) && i.state === 'open');
}

/** The acts a live generation's state asks for on every pass, whatever stepped (review 2149 F3): a `degraded` one's item,
 *  while it has a programme and no item stands for its stay (`renewalItemStanding`), so an item a crash or a throwing raise
 *  lost is raised on a later pass. With no programme there is nothing to raise: the step's own item act logged that once. */
export function standingActs(state: GenerationState, item: ItemStanding): readonly RenewalAct[] {
  return state === 'degraded' && item === 'none' ? [{ kind: 'raise-item', why: 'its renewal did not complete' }] : [];
}

/** The handover ask's subject (the gate lets it through while the note is asked for) and its body (notes review 2039 F11). */
export const RENEWAL_HANDOVER_SUBJECT = 'handover';
export const RENEWAL_HANDOVER_BODY = 'Your renewal is starting. Write your handover note now with `ccrc-api note handover`.';
/** The spot round's notice (ask 415): one system mail telling the session to answer its round. */
export const SPOT_PROBE_SUBJECT = 'probe';
export const SPOT_PROBE_BODY = 'A probe round is open for you. Answer it with `ccrc-api probe`.';
/** The Overlord's forms of the two mails (door process B1, carrying door A2's ruling `card-body-still-names-ccrc-api`): it has
 *  no shell, so they name its doors, as its first line does; every other role keeps the `ccrc-api` form. */
export const OVERLORD_HANDOVER_BODY = 'Your renewal is starting. Write your handover note now with your note handover door.';
export const OVERLORD_SPOT_PROBE_BODY = 'A probe round is open for you. Answer it with your probe door.';
/** Each role's handover ask body and spot round body, chosen as `FIRST_PROMPT_OF_ROLE` chooses the first line. */
export const RENEWAL_MAIL_OF_ROLE: Readonly<Record<FleetRole, { readonly handover: string; readonly spotProbe: string }>> = {
  overlord: { handover: OVERLORD_HANDOVER_BODY, spotProbe: OVERLORD_SPOT_PROBE_BODY },
  auditor: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  replay: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  researcher: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  worker: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  reviewer: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  coordinator: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
  plain: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY },
};

/** The states whose deliveries the mail gate holds (`renewing`): from `draining` to `probing` (A3). */
export const RENEWING_STATES: ReadonlySet<GenerationState> = new Set<GenerationState>(['draining', 'checkpointed', 'clearing', 'carded', 'probing']);

/** The states the handover ask is let through in: the ones that ask for the note and wait for it (review 2149 F10), so an
 *  undelivered ask never reaches the fresh conversation. */
const HANDOVER_STATES: ReadonlySet<GenerationState> = new Set<GenerationState>(['draining', 'checkpointed']);

/** Does the renewal hold this delivery? Only while the recipient's generation's `state` column (never `shadowState`: shadow
 *  holds nothing, slug gate-reads-state-only) is renewing, and never the two notices that ask for what the renewal waits on:
 *  the handover ask, the operator's mail with the subject `handover`, while the note is asked for, and the probe notice, the
 *  operator's mail with the subject `probe`, in `probing`, where the start round waits on the session (wave 350, the start
 *  probe race: before it, every delivery in `probing` was held, so a start round the session missed was never announced). A
 *  delivery whose mail row could not be read is held: an unread origin is neither notice. */
export function renewalHoldsMail(state: GenerationState | undefined, origin: { readonly fromId: string; readonly subject: string } | null): boolean {
  if (state === undefined || !RENEWING_STATES.has(state)) return false;
  if (origin === null || origin.fromId !== 'operator') return true;
  if (HANDOVER_STATES.has(state) && origin.subject === RENEWAL_HANDOVER_SUBJECT) return false;
  return !(state === 'probing' && origin.subject === SPOT_PROBE_SUBJECT);
}

/** A handover note belongs to the walk it was written in (slug handover-belongs-to-its-renewal): the notes door keeps one note
 *  per generation, and a note written in a later walk replaces an earlier walk's (wave 357, fix F), but a later walk that writes
 *  none still holds the earlier walk's note. The walk's `handover` event takes it only when it was written since the generation
 *  entered `checkpointed`. */
export function handoverSince(handoverAt: number | null, checkpointedSince: number): number | null {
  return handoverAt !== null && handoverAt >= checkpointedSince ? handoverAt : null;
}

/** Where the seal's window opens: at the walk's stored entry into `checkpointed` (`entry`, `continuity_generations.checkpointedAt`,
 *  migration 170), or, when the generation entered it before that column existed, after its newest earlier renewal episode
 *  (`episode`, the time an earlier walk entered `clearing`; `earlier` null when no earlier walk claimed a call). */
export type SealWindow = { readonly kind: 'entry'; readonly at: number } | { readonly kind: 'episode'; readonly earlier: number | null };

/** The checkpoint an act seals takes the note only when it was written in this walk. The window opens at the walk's own entry
 *  into `checkpointed`, which the notes door's `since` reads too, so a note of an earlier walk, claimed or not, is outside it
 *  (wave 358: the episode form sealed an earlier walk's note when no walk since had claimed a renew call). The window has no
 *  end: a note is written only in `checkpointed`, so every note of this walk is at or after its entry, however late the
 *  deadline beat that left `checkpointed` came (wave 357 fix round 1, F2, call 4621).
 *  The fallback, for a walk that entered `checkpointed` before migration 170 and so has no stored entry: wave 357's episode
 *  form. An earlier walk's note is older than its own episode, and this walk entered `checkpointed` after that episode, so it
 *  still never drops a note of this walk; it can seal an earlier walk's note when no walk since claimed a call, as before. */
export function handoverInRenewal(handoverAt: number, window: SealWindow): boolean {
  if (window.kind === 'entry') return handoverAt >= window.at;
  return window.earlier === null || handoverAt > window.earlier;
}
