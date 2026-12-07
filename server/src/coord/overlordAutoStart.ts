// The start lane's deciders (Overlord spec §3.2.1, C84 and C85; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Tasks 9 and 11). Ring L1, context C3 (Table 11.5 places the start lane there): no fs, no clock, no randomness. The store
// (`overlordAutoStartStore.ts`) gathers the facts and writes what these answer.
//
// THE BOOT VERDICT (C84). Every server boot writes one `response_boots` row, and the lane records the epoch of each boot of a
// build that has the lane. A row between the lane's last recorded boot and this one is a boot of a build WITHOUT the lane (the
// console's rollback, `overlord rollback`, the watchdog's rollback, the fallback deploy script), and while such a build ran the
// consent's guards did not exist; so the consent's `on` record is held, and reads `unconfirmed` until the operator confirms
// again. The epoch is the row's id and the newest row is never deleted, so the comparison is by epoch, never by time.
//
// THE START LANE'S ARM (C85). The start lane may set a lane live only when the confirmed record ticked it, the lane is not spent
// for that record, and the two Live doors' shared rule (`laneArm.ts#laneArmRowRefusal`) passes. A lane already live is marked
// spent without a write, so a lane the operator later sets back to shadow is never armed again under the same record.
import { ANCHOR_SLOT_LANE, laneArmGate, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import type { ConsentLane } from '../../../shared/overlord-consent.js';
import type { AttemptOutcome, DesignationRead, DesignationView, OverlordModelClass } from '../../../shared/overlord-designation.js';
import type { ActorWire } from '../../../shared/overlord-identity.js';
import type { PoolSet } from '../../../shared/poolset.js';
import {
  AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_CAUSE_MAP, AUTOSTART_FAILED_STARTS_MAX, AUTOSTART_GATE_MAP,
  AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_PROBE_EVERY_MS, AUTOSTART_RECOVERIES_MAX, AUTOSTART_STOP_MAP, AUTOSTART_VERDICT_MAP,
  AUTOSTART_WINDOW_MS, isAutoStartGate,
  type AutoStartCause, type AutoStartGate, type AutoStartSignIn, type AutoStartStop, type AutoStartVerdictWord,
} from '../../../shared/overlord-autostart.js';
import { isW1aArmRow } from '../continuity/quiz.js';
import type { PoolAnswerRead } from '../poolrule.js';
import { laneArmRowRefusal, type LaneArmBaseline, type LaneArmRecordCount } from './laneArm.js';
import { consentStartValuesOf, type AutoStartCountsRow, type AutoStartRowSeen, type ConsentRead } from './overlordConsent.js';
import {
  createSteps, DESIGNATE_LANES, laneReadingOf, restartVerdict,
  type DesignateFacts, type OverlordBodyState, type UnarmedLane,
} from './overlordDesignation.js';

/** The boot's facts. `thisEpoch` is this process's own `response_boots` epoch, or `unwritten` when its row could not be
 *  written; `epochs` every `response_boots` epoch the store read, or why it could not; `onOpKey` the consent's `on` record's key,
 *  or null when the consent is not `on`. */
export interface AutoStartBootFacts {
  readonly thisEpoch: number | 'unwritten';
  readonly lastBootEpoch: number | null;
  readonly epochs: { readonly ok: true; readonly epochs: readonly number[] } | { readonly ok: false; readonly detail: string };
  readonly onOpKey: string | null;
}

/** What the boot writes: the epoch the lane records as its own (or none), the record to hold (or none), and lines to log. */
export interface AutoStartBootVerdict {
  readonly record: number | null;
  readonly hold: string | null;
  readonly lines: readonly string[];
}

export function autoStartBootVerdict(f: AutoStartBootFacts): AutoStartBootVerdict {
  const record = f.thisEpoch === 'unwritten' ? null : f.thisEpoch;
  if (f.onOpKey === null) return { record, hold: null, lines: [] };
  // Every arm that cannot tell holds the record: the safe direction is a consent that waits for the operator.
  if (f.thisEpoch === 'unwritten') {
    return { record, hold: f.onOpKey, lines: ['the Overlord\'s start lane: this boot\'s row was not written, so the start consent is held until it is confirmed again'] };
  }
  if (!f.epochs.ok) {
    return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: the boot rows could not be read (${f.epochs.detail}), so the start consent is held until it is confirmed again`] };
  }
  if (f.lastBootEpoch === null) return { record, hold: null, lines: [] };
  if (f.lastBootEpoch >= f.thisEpoch) {
    return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: its last recorded boot (${f.lastBootEpoch}) is not before this one (${f.thisEpoch}), so the start consent is held until it is confirmed again`] };
  }
  const last = f.lastBootEpoch;
  const now = f.thisEpoch;
  const foreign = f.epochs.epochs.filter((e) => e > last && e < now);
  if (foreign.length === 0) return { record, hold: null, lines: [] };
  return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: ${foreign.length} boot(s) of a build without the lane since its last boot, so the start consent is held until it is confirmed again`] };
}

/** The start lane's Live on one lane, under the standing consent actor (the writer checked the actor and read the consent). */
export type LaneArmStartLaneVerdict =
  | { readonly kind: 'not-w1a' }
  | { readonly kind: 'gated'; readonly reason: string }
  | { readonly kind: 'unreadable'; readonly detail: string }
  | { readonly kind: 'baseline-missing' }
  | { readonly kind: 'shadow-record-short'; readonly count: number; readonly min: number }
  | { readonly kind: 'not-ticked' }
  | { readonly kind: 'spent' }
  | { readonly kind: 'mark-spent'; readonly lane: LaneArmLane }
  | { readonly kind: 'write'; readonly lane: LaneArmLane };

/** The start lane's own verdict words: a lane the record did not tick, one already live that is marked spent, the pass writer's
 *  `consent-changed` refusal (`overlordAutoStartStore.ts#recordStartPassInTx`, never sent on the wire), and `no-flag`, Try again
 *  consumed with no tap standing (`overlordAutoStartStore.ts#consumeTryAgainUnderKeyInTx`). A verdict's `kind` or a writer's
 *  `why`, never a refusal sent on the wire: the coordination directory's kebab-token census admits them here. The shared rule's
 *  words (`baseline-missing`, `shadow-record-short`, `lane-gated`) are the lane-arm card's own. The pass's reasons for acting on nothing ride its
 *  `acted.why` too: `no-act` (the verdict is no act, `autoStartActOf`), `no-actor` (the consent actor could not be minted) and
 *  `not-recorded` (the intent write refused, `overlordStartPass.ts`). */
const START_LANE_WORD_MAP = {
  'not-ticked': true, 'mark-spent': true, 'consent-changed': true, 'no-flag': true, 'no-act': true, 'no-actor': true, 'not-recorded': true,
} as const;
const AUTOSTART_KEBABS: ReadonlySet<string> = new Set(
  [AUTOSTART_VERDICT_MAP, AUTOSTART_STOP_MAP, AUTOSTART_CAUSE_MAP, AUTOSTART_GATE_MAP].flatMap((m) => Object.keys(m)).filter((w) => w.includes('-')),
);
/** The lane's own two words and every kebab word of its four maps (`shared/overlord-autostart.ts`): verdicts, stops, causes and
 *  gates, which the decider spells as literals and the lane's reading carries; none is sent as a refusal. */
export const isStartLaneKebab = (word: string): boolean => Object.hasOwn(START_LANE_WORD_MAP, word) || AUTOSTART_KEBABS.has(word);

/** Beside `decideLaneArmPost` and `decideLaneArmCoordLive`, on their shared rule: a W1a row only, never one whose gate stands,
 *  never over an unreadable row, only once the replay quiz's baseline exists, and never below a floored row's shadow record
 *  (`shadow-record-short`); then only a lane the record ticked and not
 *  spent for it; a lane already live is marked spent and not written. `gate` is `laneArmGate(lane)`; a caller passes another only
 *  to drive a gated lane in a test. */
export function decideLaneArmStartLane(i: {
  readonly lane: LaneArmLane; readonly row: LaneArmRowView; readonly baseline: LaneArmBaseline;
  /** The floored rows' shadow record, required by the shared rule (Kit wave 15, review 4868 N3): it changes no answer
   *  while only W1a rows pass the first check, and a row admitted later cannot skip it. */
  readonly recorded: LaneArmRecordCount;
  readonly ticked: boolean; readonly spent: boolean; readonly gate?: string | null;
}): LaneArmStartLaneVerdict {
  if (!isW1aArmRow(i.lane)) return { kind: 'not-w1a' };
  const gate = i.gate === undefined ? laneArmGate(i.lane) : i.gate;
  if (gate !== null) return { kind: 'gated', reason: gate };
  const refused = laneArmRowRefusal(i.lane, i.row, true, i.baseline, i.recorded);
  if (refused !== null) return refused;
  if (!i.ticked) return { kind: 'not-ticked' };
  if (i.spent) return { kind: 'spent' };
  return i.row.live ? { kind: 'mark-spent', lane: i.lane } : { kind: 'write', lane: i.lane };
}

// ── PR 2: the decider (plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`, Tasks 4 to 6) ────────────────────────

/** C86's digest, "unchanged inputs, on a stable measure": a canonical string, compared by equality (open choice 4). It covers the
 *  build pair, the launch profile's digest, the set's MEMBERS (`overlordDesignation.ts#overlordMembers`, sorted), the three lanes'
 *  STORED choices (not whether they are live) and the consent record's key. Servability, sign-out, limits other than `disabled`,
 *  holds and the set's pool order never enter it, so a flapping account never resets the count. */
export function autoStartDigestOf(i: {
  readonly builds: { readonly server: string | null; readonly fleet: string | null };
  readonly profileDigest: string;
  readonly members: readonly string[];
  readonly lanes: readonly LaneArmRowView[];
  readonly consentOpKey: string;
}): string {
  const lanesPart = DESIGNATE_LANES.map((l) => [l, i.lanes.find((v) => v.lane === l)?.stored ?? 'unread']);
  return JSON.stringify(['autostart-digest-v1', i.builds.server, i.builds.fleet, i.profileDigest, [...i.members].sort(), lanesPart, i.consentOpKey]);
}

/** The row's count fields: declared in `overlordConsent.ts` beside `AutoStartRowSeen` (which carries them), re-exported here. */
export type { AutoStartCountsRow };

/** Row 1 under the lane, read without a request (D-9309, slug autostart-signin-without-request): sign-in switched off is `off`,
 *  an origin the account gate classes insecure is `insecure-origin`, and https or loopback is `armed`. "Signed in" needs a person,
 *  and the person was signed in at the consent's confirm. The origin's class is `accounts/gate.ts#accountOriginClass`'s word. */
export function autoStartSignInOf(enabled: boolean, origin: 'https' | 'loopback' | 'insecure'): AutoStartSignIn {
  if (!enabled) return 'off';
  return origin === 'insecure' ? 'insecure-origin' : 'armed';
}

/** The probe's bound (D-9311, slug autostart-shadow-probe): asked at most once a minute, measured from the last ask the lane
 *  recorded (the row's `probeAskedAt`, so a restart keeps the bound). A last ask in the future (a clock stepped back) may not ask. */
export function autoStartMayAskProbe(lastAskedAt: number | null, now: number): boolean {
  return lastAskedAt === null || (now >= lastAskedAt && now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS);
}

/** The wait the record sets after a failed start: plus 5 minutes after the first on a digest, plus 30 after the second, none
 *  after any other count (the third is a stop, not a wait). */
export function autoStartNextTryOf(backoffCount: number, at: number): number | null {
  if (backoffCount === 1) return at + AUTOSTART_BACKOFF_FIRST_MS;
  if (backoffCount === 2) return at + AUTOSTART_BACKOFF_SECOND_MS;
  return null;
}

/** What the lane counts at `now`, from its row (C86). Pure: the clock is `i.now`.
 *  1. An unconsumed Try again (`tryAgainAt`) restarts the back-off, the count and both ceilings from the tap, once.
 *  2. A time counts when it is inside the 24-hour window (exactly 24 hours ago still counts) and after the last consumed tap.
 *  3. The 2-hour rule (`cleared`): a body live for 2 hours clears `backoffCount` and the wait, never the 24-hour lists.
 *  4. A stored `ceiling` or `recoveries` stands whatever the digest; a stored `third` stands only on the same digest; else a stop is
 *     derived: three failed starts in the window are `ceiling`, three on this digest (and not cleared) are `third`.
 *  5. The wait stands on the same digest, uncleared, while `now` is before `nextTryAt`. */
export function autoStartCounts(row: AutoStartCountsRow, i: { readonly now: number; readonly digest: string; readonly tryAgainAt: number | null; readonly liveNow: boolean }): {
  readonly stop: AutoStartStop | null; readonly backoffUntil: number | null; readonly recoveries: number; readonly failed: number;
  readonly tryAgain: boolean; readonly cleared: boolean;
} {
  if (i.tryAgainAt !== null) return { stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: true, cleared: false };
  const tap = row.tryAgainConsumedAt;
  const counts = (t: number): boolean => i.now - t <= AUTOSTART_WINDOW_MS && (tap === null || t > tap);
  const failed = row.failedStarts.filter(counts).length;
  const recoveries = row.recoveries.filter(counts).length;
  const sameDigest = row.digest === i.digest;
  const cleared = i.liveNow && row.wentLiveAt !== null && i.now - row.wentLiveAt >= AUTOSTART_LIVE_CLEARS_MS;
  let stop: AutoStartStop | null = null;
  if (row.stopped === 'ceiling' || row.stopped === 'recoveries') stop = row.stopped;
  else if (row.stopped === 'third' && sameDigest) stop = 'third';
  else if (failed >= AUTOSTART_FAILED_STARTS_MAX) stop = 'ceiling';
  else if (sameDigest && !cleared && row.backoffCount >= AUTOSTART_FAILED_STARTS_MAX) stop = 'third';
  const backoffUntil = sameDigest && !cleared && row.nextTryAt !== null && i.now < row.nextTryAt ? row.nextTryAt : null;
  return { stop, backoffUntil, recoveries, failed, tryAgain: false, cleared };
}

/** What the lane's own columns of `overlord_autostart` hold: the counts and the last pass. No boot or spent fields (those have
 *  their own writers). `autoStartRecordOf` answers the next one; `overlordAutoStartStore.ts#recordStartPassInTx` writes it. */
export interface AutoStartRecord {
  readonly counts: AutoStartCountsRow;
  readonly lastOutcome: AutoStartVerdictWord | null;
  readonly cause: AutoStartCause | null;
  readonly gate: AutoStartGate | null;
  readonly probeAskedAt: number | null;
  readonly attemptId: string | null;
  readonly liveSessionId: string | null;
  readonly liveGeneration: string | null;
}

/** What one pass knows beyond the verdict: the clock, the designation's last attempt, the binding and its body's reading (the
 *  verdict's own `AutoStartFacts.body`: null when nothing is bound), and when the lane asked the probe this pass (null when it
 *  did not). */
export interface AutoStartRecordFacts {
  readonly now: number;
  readonly lastAttempt: DesignationView['lastAttempt'];
  readonly binding: { readonly sessionId: string; readonly generation: string } | null;
  readonly body: OverlordBodyState | null;
  readonly probeAskedAt: number | null;
}

/** The attempt outcomes that are failed starts. `retired` is the operator's, never a failure; PR 3's go-live `consent-off`
 *  counts nowhere (C83), so it is not here. */
const FAILING_OUTCOMES: ReadonlySet<AttemptOutcome> = new Set<AttemptOutcome>(['overlord-sandbox-unmet', 'create-failed', 'deadline-passed', 'authority-unrecorded']);

/** The verdict words of a lane with no standing consent: switched off, or held (`unconfirmed`). Figure 14: off, the lane acts on
 *  nothing; C86 counts the failed starts of a lane acting under the consent (review 4992 F2). Under them the record keeps what it
 *  observes (the word, the cause, the went-live mark) but folds no attempt and no death, and the item function raises nothing, so
 *  the lane switched on again starts from the clean count the off's lift left (D-9343). */
const NOT_UNDER_CONSENT: ReadonlySet<AutoStartVerdictWord> = new Set<AutoStartVerdictWord>(['consent-off', 'unconfirmed']);

/** The body readings that are a death (C86): `asleep` and `gone`, whatever the cause (an operator's Stop is a death; Retire
 *  unbinds, so it never reaches here). `down` is the supervisor's restart bound and `unmeasured` says nothing, so neither is. */
const DEATHS: ReadonlySet<OverlordBodyState['kind']> = new Set<OverlordBodyState['kind']>(['asleep', 'gone']);

/** One failed start folded into the counts at `at` (C86): its time joins the list, `backoffCount` rises on the current digest,
 *  the wait is set from `at`, and the stop is raised. Three in the window are `ceiling`, which is permanent, so it is stored
 *  even when the same failure is also the third on this digest (review 4891 F1); else three on this digest are `third`. A
 *  stored `ceiling` or `recoveries` is never lowered. */
function foldFailedStart(c: AutoStartCountsRow, at: number, now: number): AutoStartCountsRow {
  const failedStarts = [...c.failedStarts, at];
  const backoffCount = c.backoffCount + 1;
  const inWindow = failedStarts.filter((t) => now - t <= AUTOSTART_WINDOW_MS && (c.tryAgainConsumedAt === null || t > c.tryAgainConsumedAt)).length;
  const stopped = c.stopped === 'ceiling' || c.stopped === 'recoveries' ? c.stopped
    : inWindow >= AUTOSTART_FAILED_STARTS_MAX ? 'ceiling' : backoffCount >= AUTOSTART_FAILED_STARTS_MAX ? 'third' : c.stopped;
  return { ...c, failedStarts, backoffCount, nextTryAt: autoStartNextTryOf(backoffCount, at), stopped };
}

/** The record a row holds, or the empty one with no row (PR 3: the lane's writer starts the intent from it when the pass changed
 *  nothing else). */
export function autoStartRecordFromRow(row: Extract<AutoStartRowSeen, { kind: 'row' }> | null): AutoStartRecord {
  return row === null ? {
    counts: NO_COUNTS, lastOutcome: null, cause: null, gate: null, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
  } : {
    counts: row.counts, lastOutcome: row.lastOutcome, cause: row.cause, gate: row.gate, probeAskedAt: row.probeAskedAt,
    attemptId: row.attemptId, liveSessionId: row.liveSessionId, liveGeneration: row.liveGeneration,
  };
}

/** The lane's next stored values, or null when nothing would change (then nothing is written, so `updatedAt` stays). Pure.
 *  1. THE DIGEST. A changed digest starts a fresh count (C86): the pass that first sees it resets `backoffCount`, `nextTryAt` and
 *     a stored `third` with the digest it writes, so the next pass reads no old stop and no old count (review 4891 F2). A stored
 *     `ceiling` or `recoveries`, the window's lists and the went-live mark stay. A pass with no digest keeps the stored one.
 *  2. THE ATTEMPT. The designation's `lastAttempt` is folded once, and only when it names `attemptId`, the session the lane itself
 *     started; another door's attempt is never the lane's failure. A failing outcome is a failed start (`foldFailedStart`). The
 *     id is then cleared, so the same attempt is not folded twice.
 *  3. AN EARLY DEATH (C86; review 4891 F3). The binding last seen live, read dead (`DEATHS`) less than 2 hours after its
 *     went-live mark, is a failed start at this pass's time. The live binding is then forgotten, so the death is counted once,
 *     and a body that comes back up is a new go-live with its own time.
 *  4. WENT LIVE (D-9312, slug autostart-went-live-observed). A binding that differs from the one last seen live, with its body up,
 *     is recorded with its time. It clears a stored `third` ONLY when the binding is the lane's own attempt, and spends that
 *     attempt's id (auto-start PR 3, Task 4): a start that goes live closes the stop's push (C86), but another door's go-live says
 *     nothing about the lane's failures, and a `ceiling` or `recoveries` stands until Try again, Retire or the switch off.
 *  5. THE 2-HOUR RULE. A body live for 2 hours clears `backoffCount` and `nextTryAt`, never the two lists.
 *  6. THE PASS COLUMNS: the verdict's word, cause and gate and the probe time (kept when the pass has none). A `failed` verdict
 *     over no stored stop stores the verdict's stop (a stop the counts derived, or the recoveries' ceiling), so the row never reads
 *     a bare `failed` (review 4903 A5).
 *  Under a verdict with no standing consent (`NOT_UNDER_CONSENT`), 2 and 3 fold nothing: the attempt's id is spent and the dead
 *  binding forgotten all the same, so neither is counted later (review 4992 F2). */
export function autoStartRecordOf(row: Extract<AutoStartRowSeen, { kind: 'row' }> | null, verdict: AutoStartVerdict, f: AutoStartRecordFacts): AutoStartRecord | null {
  const was = autoStartRecordFromRow(row);
  let c: AutoStartCountsRow = was.counts;
  const digest = verdict.digest ?? c.digest;
  if (digest !== c.digest) c = { ...c, backoffCount: 0, nextTryAt: null, stopped: c.stopped === 'third' ? null : c.stopped };
  c = { ...c, digest };
  const counting = !NOT_UNDER_CONSENT.has(verdict.word);
  let attemptId = was.attemptId;
  const la = f.lastAttempt;
  if (la !== null && attemptId !== null && la.sessionId === attemptId && FAILING_OUTCOMES.has(la.outcome)) {
    if (counting) c = foldFailedStart(c, la.at, f.now);
    attemptId = null;
  }
  const bodyUp = f.body?.kind === 'up';
  let liveSessionId = was.liveSessionId;
  let liveGeneration = was.liveGeneration;
  const died = f.body !== null && DEATHS.has(f.body.kind) && f.binding !== null && f.binding.sessionId === liveSessionId
    && f.binding.generation === liveGeneration && c.wentLiveAt !== null && f.now - c.wentLiveAt < AUTOSTART_LIVE_CLEARS_MS;
  if (died) {
    if (counting) c = foldFailedStart(c, f.now, f.now);
    liveSessionId = null;
    liveGeneration = null;
  }
  if (bodyUp && f.binding !== null && (f.binding.sessionId !== liveSessionId || f.binding.generation !== liveGeneration)) {
    const own = was.attemptId !== null && f.binding.sessionId === was.attemptId;
    liveSessionId = f.binding.sessionId;
    liveGeneration = f.binding.generation;
    // The lane's own go-live lifts a stored `third` only (C86: a digest's third failure); `ceiling` and `recoveries` stand until
    // Try again, Retire or the switch off. Its id is spent with it (PR 2's note, carried by PR 3).
    c = { ...c, wentLiveAt: f.now, stopped: own && c.stopped === 'third' ? null : c.stopped };
    if (own) attemptId = null;
  }
  if (bodyUp && c.wentLiveAt !== null && f.now - c.wentLiveAt >= AUTOSTART_LIVE_CLEARS_MS && c.backoffCount > 0) {
    c = { ...c, backoffCount: 0, nextTryAt: null };
  }
  if (verdict.word === 'failed' && c.stopped === null) c = { ...c, stopped: verdict.stop };
  const next: AutoStartRecord = {
    counts: c, lastOutcome: verdict.word, cause: autoStartCauseOf(verdict),
    gate: verdict.word === 'waiting' ? verdict.gate : verdict.word === 'arm' ? 'overlord-lanes-unarmed' : null,
    probeAskedAt: f.probeAskedAt ?? was.probeAskedAt, attemptId, liveSessionId, liveGeneration,
  };
  return sameRecord(was, next) ? null : next;
}

/** Whether a written record is worth one log line, and its words (plan open choice 3 (a); review 4897 A2 and A5). A first write,
 *  or a change of the stored word, stop or gate, answers the word, then the gate a wait names, then the stop the row holds, so a
 *  `ceiling` stored over a `third` under the same word logs, and a wait over a stored stop names both, gate first
 *  (`waiting (auth-off; third)`, review 4903 A1). Any word over a stop names the stop (`live (ceiling)`, review 4903 A3). Any
 *  other write answers null: the counts alone, and the probe's time alone, which while the lane would start is written once a
 *  minute. Pure; the lane's one writer asks it of what it wrote. */
export function autoStartRecordLine(was: AutoStartRecord | null, next: AutoStartRecord): string | null {
  const same = was !== null && was.lastOutcome === next.lastOutcome && was.counts.stopped === next.counts.stopped && was.gate === next.gate;
  if (same) return null;
  const parts = [next.lastOutcome === 'waiting' ? next.gate : null, next.counts.stopped].filter((p): p is NonNullable<typeof p> => p !== null);
  return parts.length === 0 ? `${next.lastOutcome}` : `${next.lastOutcome} (${parts.join('; ')})`;
}

const sameList = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
function sameRecord(a: AutoStartRecord, b: AutoStartRecord): boolean {
  const x = a.counts;
  const y = b.counts;
  return sameList(x.failedStarts, y.failedStarts) && sameList(x.recoveries, y.recoveries) && x.backoffCount === y.backoffCount
    && x.nextTryAt === y.nextTryAt && x.digest === y.digest && x.stopped === y.stopped && x.wentLiveAt === y.wentLiveAt
    && x.tryAgainConsumedAt === y.tryAgainConsumedAt && a.lastOutcome === b.lastOutcome && a.cause === b.cause && a.gate === b.gate
    && a.probeAskedAt === b.probeAskedAt && a.attemptId === b.attemptId && a.liveSessionId === b.liveSessionId && a.liveGeneration === b.liveGeneration;
}

/** The facts the verdict reads (Task 6). The create's own gates come from `DesignateFacts` less what the lane decides itself:
 *  the designation read (re-typed here, for it also drives the bound arms), the probe (the lane keeps its own clock on it), and the
 *  class and set (the consent's or the row's), with the projected home that depends on them (`homeOf`, asked with the decider's
 *  own choice). There is no step-up field: the lane acts under the standing consent, never a tap (Table 3.2a, row 2). */
export interface AutoStartFacts extends Omit<DesignateFacts, 'read' | 'probe' | 'model' | 'accountPools' | 'home'> {
  readonly consent: ConsentRead;
  readonly row: AutoStartRowSeen;
  readonly signIn: AutoStartSignIn;
  readonly authority: { readonly kind: 'coherent' } | { readonly kind: 'rolled-back'; readonly cause: string } | { readonly kind: 'unmeasured'; readonly why: string };
  readonly read: DesignationRead;
  /** The bound body's reading; null when nothing is bound. */
  readonly body: OverlordBodyState | null;
  /** The last probe the lane asked and when; null when it never has. */
  readonly probe: { readonly read: PoolAnswerRead; readonly at: number } | null;
  readonly baseline: LaneArmBaseline;
  /** The floored rows' shadow record (`flowsStore.ts#countShadowSends`), which the shared rule requires of every decider over it
   *  (Kit wave 15, review 4899 F7): row 7 hands it to `decideLaneArmStartLane`. */
  readonly recorded: LaneArmRecordCount;
  /** The caller binds `autoStartDigestOf`'s other inputs (builds, profile digest, lanes, the consent's key). */
  readonly digestOf: (model: OverlordModelClass, set: PoolSet) => string;
  /** The caller binds the door's projection (`projectHome` over the account facts) and the decider asks it with the class and set it
   *  chose, so the choice is made once, here; `null` is no lane placeable, and the create's pick falls back. */
  readonly homeOf: (model: OverlordModelClass, set: PoolSet) => DesignateFacts['home'];
  readonly now: number;
}

/** Every verdict also carries whether an unconsumed Try again stands, and the digest it was decided on (null before one exists). */
interface Carries { readonly tryAgain: boolean; readonly digest: string | null }
export type AutoStartVerdict = Carries & (
  | { readonly word: 'consent-off' }
  | { readonly word: 'unconfirmed'; readonly why: 'never' | 'held' }
  | { readonly word: 'unmeasured'; readonly detail: string }
  | {
    readonly word: 'waiting'; readonly gate: AutoStartGate; readonly detail: string; readonly needs?: readonly string[];
    readonly count?: number; readonly lanes?: readonly UnarmedLane[]; readonly blockedBy?: LaneArmLane;
  }
  | { readonly word: 'pending'; readonly sessionId: string }
  | { readonly word: 'live'; readonly sessionId: string }
  | { readonly word: 'failed'; readonly stop: AutoStartStop }
  | { readonly word: 'backing-off'; readonly until: number }
  | { readonly word: 'probe-due' }
  | { readonly word: 'arm'; readonly lanes: readonly LaneArmLane[]; readonly markSpent: readonly LaneArmLane[] }
  | {
    readonly word: 'start'; readonly wrapper: string; readonly acctorder: string; readonly poolset: string;
    readonly model: OverlordModelClass; readonly accountPools: PoolSet;
  }
  | { readonly word: 'restart'; readonly sessionId: string; readonly endAttempt: string | null }
  | {
    readonly word: 'rebind'; readonly previous: string; readonly wrapper: string; readonly acctorder: string; readonly poolset: string;
    readonly model: OverlordModelClass; readonly accountPools: PoolSet;
  }
);

/** The readiness cause of a verdict (PR 3 reads it): `arm` and `start` are still a wait, `restart` and `rebind` a recovery, every
 *  other word its own. One table keyed by the verdict word, so a new word cannot go unplaced. */
const CAUSE_OF_VERDICT: Readonly<Record<AutoStartVerdictWord, AutoStartCause>> = {
  'consent-off': 'consent-off', unconfirmed: 'unconfirmed', unmeasured: 'unmeasured', waiting: 'waiting', pending: 'pending', live: 'live',
  failed: 'failed', 'backing-off': 'backing-off', 'probe-due': 'probe-due', arm: 'waiting', start: 'waiting', restart: 'recovering', rebind: 'recovering',
};
export const autoStartCauseOf = (v: AutoStartVerdict): AutoStartCause => CAUSE_OF_VERDICT[v.word];

const NO_COUNTS: AutoStartCountsRow = {
  failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null,
};
/** `probeRan` accepts `refused` with code 1 (no such session: the agent ran the verb), so this stands in for a probe the lane has
 *  not got fresh: the create's OTHER gates then decide, and a create that would pass answers `probe-due`, never `capability-missing`. */
const PROBE_STAND_IN: PoolAnswerRead = { kind: 'refused', code: 1 };

type OnConsent = Extract<ConsentRead, { readonly word: 'on' }>;

/** The lane's one verdict, first answer wins (Table 3.2a's door order, Figure 14's states; plan "The verdict"). Pure: `f.now` is
 *  the clock. It decides and never acts: the caller's lane records it and, in a later PR, runs it. */
export function autoStartVerdict(f: AutoStartFacts): AutoStartVerdict {
  const consent = f.consent;
  const early = { tryAgain: false, digest: null } as const;
  // 1. the consent.
  if (consent.word === 'off') return { word: 'consent-off', ...early };
  if (consent.word === 'unconfirmed') return { word: 'unconfirmed', why: consent.why, ...early };
  if (consent.word === 'unmeasured') return { word: 'unmeasured', detail: consent.detail, ...early };
  // 2. a row that cannot be read holds: never a fresh count (departure `autostart-unreadable-row-holds`).
  if (f.row.kind === 'unreadable') return { word: 'unmeasured', detail: `the start lane's row could not be read: ${f.row.detail}`, ...early };
  // 3. the console's sign-in (row 1; row 2's step-up is no input).
  if (f.signIn === 'off') return { word: 'waiting', gate: 'auth-off', detail: 'sign-in is off', ...early };
  if (f.signIn === 'insecure-origin') return { word: 'waiting', gate: 'insecure-origin', detail: 'the console is not served over a secure origin', ...early };
  // 4. the authority journal (row 3).
  if (f.authority.kind === 'rolled-back') return { word: 'waiting', gate: 'authority-rolled-back', detail: f.authority.cause, ...early };
  if (f.authority.kind === 'unmeasured') return { word: 'waiting', gate: 'journal-unreadable', detail: f.authority.why, ...early };
  // 5. the designation (row 4).
  if (f.read.kind === 'unmeasured') return { word: 'unmeasured', detail: `the designation could not be read: ${f.read.why}`, ...early };
  const designation = f.read.row;
  if (designation !== null && designation.pending !== null) return { word: 'pending', sessionId: designation.pending.sessionId, ...early };
  // 6. the class and set, the digest, and the stop. A row never designated takes the consent's class and set (PR 1's ruling on
  //    review 4831 F1), a designated one its own: the one rule, `consentStartValuesOf` (auto-start PR 4, review 5078 F9).
  const on: OnConsent = consent;
  const { model, accountPools: set } = consentStartValuesOf(designation, on.values);
  const digest = f.digestOf(model, set);
  const counts = autoStartCounts(f.row.kind === 'row' ? f.row.counts : NO_COUNTS, {
    now: f.now, digest, tryAgainAt: on.tryAgainAt, liveNow: f.body?.kind === 'up' || f.body?.kind === 'down',
  });
  const carries: Carries = { tryAgain: counts.tryAgain, digest };
  // A bound body that is up, or `down` within the supervisor's restart bound, is live whatever the row's stop says: the stop holds
  // the lane's own acts, and C86's one push closes itself when a start goes live (so `failed` never reads over a live body).
  if (f.read.kind === 'designated' && (f.body?.kind === 'up' || f.body?.kind === 'down')) {
    return { word: 'live', sessionId: f.read.sessionId, ...carries };
  }
  if (counts.stop !== null) return { word: 'failed', stop: counts.stop, ...carries };
  // 7. a bound body that is not live (C87).
  if (f.read.kind === 'designated') {
    const body = f.body;
    if (body === null || body.kind === 'unmeasured') {
      return { word: 'unmeasured', detail: body === null ? 'the bound body was not read' : body.why, ...carries };
    }
    if (body.kind === 'up' || body.kind === 'down') return { word: 'live', sessionId: f.read.sessionId, ...carries };
    if (counts.recoveries >= AUTOSTART_RECOVERIES_MAX) return { word: 'failed', stop: 'recoveries', ...carries };
    if (counts.backoffUntil !== null) return { word: 'backing-off', until: counts.backoffUntil, ...carries };
    if (body.kind === 'gone' && body.cause === 'absent') return nothingBound(f, on, model, set, carries, f.read.sessionId);
    const anchor = f.lanes.find((v) => v.lane === ANCHOR_SLOT_LANE);
    // A lane the door handed no view for reads `unread`, never live: Restart is not asked without the anchor's reading.
    if (anchor === undefined) {
      const lanes: readonly UnarmedLane[] = [{ lane: ANCHOR_SLOT_LANE, reads: 'unread' }];
      return { word: 'waiting', gate: 'overlord-lanes-unarmed', detail: `not live: ${ANCHOR_SLOT_LANE} (unread)`, lanes, ...carries };
    }
    const r = restartVerdict({ sessionId: f.read.sessionId, pending: null }, body, f.now, anchor);
    if (r.ok) return { word: 'restart', sessionId: f.read.sessionId, endAttempt: r.endAttempt, ...carries };
    if (r.error === 'overlord-lanes-unarmed') return { word: 'waiting', gate: 'overlord-lanes-unarmed', detail: r.detail, lanes: r.lanes, ...carries };
    return { word: 'unmeasured', detail: `the restart was refused: ${r.error}`, ...carries };
  }
  // 8. nothing bound.
  if (counts.backoffUntil !== null) return { word: 'backing-off', until: counts.backoffUntil, ...carries };
  return nothingBound(f, on, model, set, carries, null);
}

/** Step 8's create over the class and set, and C87's rebind (`previous` names the bound id whose body is absent). A probe not
 *  fresh stands in as a probe that ran, so the other gates decide first. The caller checked the stop and the back-off. */
function nothingBound(f: AutoStartFacts, consent: OnConsent, model: OverlordModelClass, set: PoolSet, carries: Carries, previous: string | null): AutoStartVerdict {
  // Fresh on both sides (review 4891 A2): an answer stamped after the clock (a clock stepped back) is not fresh, so it never
  // drives a start or a rebind; the lane reads `probe-due` until `autoStartMayAskProbe` lets it ask again.
  const fresh = f.probe !== null && f.probe.read.kind !== 'not-run' && f.now >= f.probe.at && f.now - f.probe.at < AUTOSTART_PROBE_EVERY_MS;
  const v = createSteps({ ...f, probe: fresh && f.probe !== null ? f.probe.read : PROBE_STAND_IN, model, accountPools: set, home: f.homeOf(model, set) });
  switch (v.act) {
    case 'unmeasured': return { word: 'unmeasured', detail: v.why, ...carries };
    case 'refuse-input': return { word: 'waiting', gate: 'bad-request', detail: `the account set cannot be spelled (${v.why})`, ...carries };
    case 'create':
      if (!fresh) return { word: 'probe-due', ...carries };
      return previous === null
        ? { word: 'start', wrapper: v.wrapper, acctorder: v.acctorder, poolset: v.poolset, model, accountPools: set, ...carries }
        : { word: 'rebind', previous, wrapper: v.wrapper, acctorder: v.acctorder, poolset: v.poolset, model, accountPools: set, ...carries };
    case 'refuse':
      if (v.word === 'overlord-lanes-unarmed') return lanesVerdict(f, consent, v.detail, v.lanes ?? [], carries);
      if (!isAutoStartGate(v.word)) return { word: 'unmeasured', detail: `the create refused: ${v.word}`, ...carries };
      return {
        word: 'waiting', gate: v.word, detail: v.detail, ...(v.needs === undefined ? {} : { needs: v.needs }),
        ...(v.count === undefined ? {} : { count: v.count }), ...(v.lanes === undefined ? {} : { lanes: v.lanes }), ...carries,
      };
  }
}

/** Row 7 (C85): for each lane that is not live, the start lane's own decider; any write arms (and marks the live ticked lanes
 *  spent), a missing baseline waits (naming a live lane when the baseline cannot form because one is not in shadow), and the rest
 *  wait on the lanes the create refused. */
function lanesVerdict(f: AutoStartFacts, consent: OnConsent, detail: string, unarmed: readonly UnarmedLane[], carries: Carries): AutoStartVerdict {
  const spentFor = f.row.kind === 'row' && f.row.lanesSpentFor === consent.values.opKey ? f.row.lanesSpent : [];
  const isSpent = (lane: LaneArmLane): boolean => (spentFor as readonly string[]).includes(lane);
  const isTicked = (lane: LaneArmLane): boolean => (consent.values.lanes as readonly string[]).includes(lane);
  const write: LaneArmLane[] = [];
  const markSpent: LaneArmLane[] = [];
  let baselineMissing = false;
  let recordShort: { readonly lane: LaneArmLane; readonly count: number; readonly min: number } | null = null;
  for (const lane of DESIGNATE_LANES) {
    const view = f.lanes.find((v) => v.lane === lane);
    if (laneReadingOf(view) === null) {
      if (isTicked(lane) && !isSpent(lane)) markSpent.push(lane);
      continue;
    }
    if (view === undefined) continue;
    const d = decideLaneArmStartLane({ lane, row: view, baseline: f.baseline, recorded: f.recorded, ticked: isTicked(lane), spent: isSpent(lane) });
    if (d.kind === 'write') write.push(d.lane);
    else if (d.kind === 'baseline-missing') baselineMissing = true;
    // A floored row whose shadow record is short waits, as a missing baseline does (Kit wave 15, review 4899 F7). No lane here is
    // floored today (the decider answers `not-w1a` before the floor for every row `LANE_ARM_RECORD_MIN` names), so this changes
    // no answer yet; a floored lane admitted later waits with its count named rather than being read as merely unarmed.
    else if (d.kind === 'shadow-record-short') recordShort ??= { lane, count: d.count, min: d.min };
  }
  if (write.length > 0) return { word: 'arm', lanes: write, markSpent, ...carries };
  if (baselineMissing) {
    const blocker = DESIGNATE_LANES.find((lane) => laneReadingOf(f.lanes.find((v) => v.lane === lane)) === null);
    return {
      word: 'waiting', gate: 'baseline-missing', detail: 'the replay quiz has no confirmed baseline', ...(blocker === undefined ? {} : { blockedBy: blocker }), ...carries,
    };
  }
  if (recordShort !== null) {
    const short = `${recordShort.lane}'s shadow record holds ${recordShort.count} of ${recordShort.min}`;
    return { word: 'waiting', gate: 'overlord-lanes-unarmed', detail: `${detail}; ${short}`, lanes: unarmed, ...carries };
  }
  return { word: 'waiting', gate: 'overlord-lanes-unarmed', detail, lanes: unarmed, ...carries };
}

// ── PR 3: the acts (plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md`, Task 4) ─────────────────────────────────
//
// The pass decides (`autoStartVerdict`), records (`autoStartRecordOf`), decides again over the counts it just recorded
// (`autoStartActOf`, D-9340), writes the act's intent in the same transaction (`autoStartIntentOf`, D-9341), and only then acts.
// A restart's answer is folded after it (`autoStartRestartOutcomeOf`, review 4992 F1). The failed item follows the stored stop
// (`autoStartItemOf`, D-9344). Every function here is pure.

/** The verdict words that are an act of the lane. */
const ACT_WORD_MAP = { start: true, rebind: true, restart: true, arm: true } as const;
export type AutoStartActWord = keyof typeof ACT_WORD_MAP;
export type AutoStartAct = Extract<AutoStartVerdict, { readonly word: AutoStartActWord }>;
const isAct = (v: AutoStartVerdict): v is AutoStartAct => Object.hasOwn(ACT_WORD_MAP, v.word);

/** The second decision (D-9340, slug autostart-decide-twice; review 4897 A1): an act stands only when the counts the pass just
 *  recorded still let it, read at `now` with no Try again standing (the pass consumed it before it decided). A death or a failed
 *  attempt folded on this pass may have set a wait or a stop the first verdict, made over the row before the fold, could not see;
 *  a restart or rebind also needs a recovery left in the window. `none` names why. */
export type AutoStartActVerdict =
  | { readonly act: 'none'; readonly why: 'no-act' | 'stopped' | 'backing-off' | 'recoveries' }
  | { readonly act: 'act'; readonly verdict: AutoStartAct };
export function autoStartActOf(verdict: AutoStartVerdict, counts: AutoStartCountsRow, now: number): AutoStartActVerdict {
  if (!isAct(verdict)) return { act: 'none', why: 'no-act' };
  const c = autoStartCounts(counts, { now, digest: verdict.digest ?? '', tryAgainAt: null, liveNow: false });
  if (c.stop !== null) return { act: 'none', why: 'stopped' };
  if (c.backoffUntil !== null) return { act: 'none', why: 'backing-off' };
  if ((verdict.word === 'restart' || verdict.word === 'rebind') && c.recoveries >= AUTOSTART_RECOVERIES_MAX) return { act: 'none', why: 'recoveries' };
  return { act: 'act', verdict };
}

/** The act's intent (D-9341, slug autostart-intent-before-act), written in the record's own transaction BEFORE the act: a start
 *  or a rebind names the id the pass minted for the new body as the lane's `attemptId` (so its outcome is the lane's to fold); a
 *  restart or a rebind appends `now` to the recoveries (C86: every restart attempt and every rebind counts, so an act that dies
 *  half way still counts). An arm changes nothing here. The seventh is never asked: the verdict reads `failed` (`recoveries`)
 *  first, and the record stores that stop (review 4903 A5). */
export function autoStartIntentOf(verdict: AutoStartAct, rec: AutoStartRecord, i: { readonly now: number; readonly newId: string }): AutoStartRecord {
  const recovered = (): AutoStartCountsRow => ({ ...rec.counts, recoveries: [...rec.counts.recoveries, i.now] });
  switch (verdict.word) {
    case 'start': return { ...rec, attemptId: i.newId };
    case 'rebind': return { ...rec, attemptId: i.newId, counts: recovered() };
    case 'restart': return { ...rec, counts: recovered() };
    case 'arm': return rec;
  }
}

/** A restart's answer, folded after the act (C86, C87; review 4992 F1): a restart that fails is a failed start, on the back-off and
 *  the 24-hour ceiling as a start's or a rebind's, besides the recovery its intent counted; the binding last seen live is
 *  forgotten, so the dead body is not counted again as a death. A restart that answered ok is the body's new go-live at `now`, on
 *  the binding it restarted, so a body that dies before it has stayed live for 2 hours after it is a failed start too (the record's
 *  rule 3). With no binding read, an ok answer changes nothing. Pure. */
export function autoStartRestartOutcomeOf(rec: AutoStartRecord, i: {
  readonly ok: boolean; readonly binding: { readonly sessionId: string; readonly generation: string } | null; readonly now: number;
}): AutoStartRecord {
  if (!i.ok) return { ...rec, counts: foldFailedStart(rec.counts, i.now, i.now), liveSessionId: null, liveGeneration: null };
  if (i.binding === null) return rec;
  return { ...rec, counts: { ...rec.counts, wentLiveAt: i.now }, liveSessionId: i.binding.sessionId, liveGeneration: i.binding.generation };
}

/** The one item on `failed` (D-9344, slug autostart-failed-item-column): it follows the stored stop. A stop stored with no item
 *  open raises one; an item open with no stop stored (the lane's own go-live lifted a `third`, Try again, Retire or the switch off
 *  lifted it) is settled; anything else touches nothing, so a `third` raised to `ceiling` keeps its one item. A lane with no
 *  standing consent (`NOT_UNDER_CONSENT`, the pass's verdict `word`) raises nothing (review 4992 F2). */
export function autoStartItemOf(stopped: AutoStartStop | null, itemOpen: number | null, word: AutoStartVerdictWord): 'raise' | 'settle' | 'none' {
  if (stopped !== null && itemOpen === null) return NOT_UNDER_CONSENT.has(word) ? 'none' : 'raise';
  if (stopped === null && itemOpen !== null) return 'settle';
  return 'none';
}

/** The item's words for each stop: what stopped and what lifts it. One table keyed by the stop, so a new stop cannot go unworded. */
export const AUTOSTART_FAILED_ITEM_WORDS: Readonly<Record<AutoStartStop, { readonly title: string; readonly why: string }>> = {
  third: {
    title: 'The Overlord\'s start lane stopped: three failed starts on the same setup',
    why: 'The start lane tried to start the Overlord three times without a change to its build, launch profile, accounts, lanes or consent, and each start failed. It will not try again on this setup.',
  },
  ceiling: {
    title: 'The Overlord\'s start lane stopped: three failed starts in 24 hours',
    why: 'Three starts of the Overlord failed inside 24 hours. The start lane will not try again until you ask it to.',
  },
  recoveries: {
    title: 'The Overlord\'s start lane stopped: six recoveries in 24 hours',
    why: 'The start lane tried to restart or replace the Overlord six times inside 24 hours. It will not try a seventh until you ask it to.',
  },
};
/** What the operator can do about any stop. */
export const AUTOSTART_FAILED_ITEM_HOW: readonly string[] = [
  'Open Settings, The Overlord, and read the start lane\'s cause and the last start\'s outcome.',
  'Fix what failed, then press Try again on the automatic start row; or start the Overlord yourself.',
  'Switching the automatic start off, or retiring the Overlord, also clears the stop.',
];

/** Go-live's consent re-check (C83; D-9342, slug autostart-go-live-consent-outcome; plan open choice 1 (a)). An attempt the lane
 *  started, whose pending actor's columns read the lane's own actor (`laneActor`: the server kind with the consent lane's subject,
 *  which only the consent actor records), goes live only while the consent reads `on`; `off`, held (`unconfirmed`) and
 *  `unmeasured` fail it. The operator's attempt goes live whatever the consent reads: it stands on its own step-up (C84). Pure. */
export function goLiveConsentVerdict(pending: ActorWire | undefined, laneActor: ActorWire, consent: ConsentRead['word']): 'go' | 'fail' {
  const lane = pending !== undefined && pending.kind === laneActor.kind && pending.subject === laneActor.subject
    && pending.issuer === laneActor.issuer && pending.strength === laneActor.strength;
  return lane && consent !== 'on' ? 'fail' : 'go';
}
