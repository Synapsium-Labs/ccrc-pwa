// D-8274 (worktree economy spec 2026-10-28 R-6): THE SHADOW LANES CARD'S RULES. L1 policy: pure and clock-free (`at` is an
// argument), no I/O and no store. The route (`routes.ts`, L4) reads the rows, hands them here and sends the answer; the
// store (`CoordStore.importLaneArmMarker`) asks `decideLaneArmImport` inside its own transaction; the watcher hands the
// import the registry listing it already holds. The vocabulary and the wire are L0's (`shared/lane-arm.ts`).
//
// A lane is live when, and only when, its row's stored choice is exactly `live` and its gate is open (`laneArmRowViewOf`,
// `laneArmLive`). Every other read (a token this build does not know, a lost row, a read that failed, a gated row) is
// shadow, so doubt never arms a lane.
import {
  LANE_ARM_CONFIRM_MAX, LANE_ARM_LANES, LANE_ARM_MARKER, LANE_ARM_RECORD_MIN, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT, ROSTER_CARD_LANE, isLaneArmChoice, isLaneArmImport, isLaneArmLane,
  laneArmGate, laneArmLive,
  type LaneArmChoice, type LaneArmConfirmRequired, type LaneArmImport, type LaneArmLane, type LaneArmQuizPending, type LaneArmQuizTick, type LaneArmQuizView,
  type LaneArmRequest, type LaneArmRowView, type LaneArmView,
} from '../../../shared/lane-arm.js';
import { isW1aArmRow } from '../continuity/quiz.js';

/** One row as the store read it (`CoordStore.laneArmSetting`), declared here by its consumer: the raw stored token, its
 *  write time and the import's columns, a lost row, or a read that failed. */
export type LaneArmRead =
  | {
    readonly kind: 'row'; readonly choice: unknown; readonly updatedAt: number | null;
    readonly importedAt: number | null; readonly imported: unknown;
  }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** The one reading of a row, for the route's view, the runs reply and the hook alike: live only on an exact `live`, while
 *  the row's gate is open (`laneArmLive`; review 2006 N1). `gate` is `laneArmGate(lane)`; a caller passes another only to
 *  drive a gated lane's live path in a test or the simulator. */
export function laneArmRowViewOf(lane: LaneArmLane, read: LaneArmRead, gate: string | null = laneArmGate(lane)): LaneArmRowView {
  const marker = LANE_ARM_MARKER[lane] ?? null;
  if (read.kind === 'absent') return { lane, stored: 'absent', detail: null, live: false, updatedAt: null, imported: null, marker };
  if (read.kind === 'unreadable') {
    return { lane, stored: 'unreadable', detail: read.detail, live: false, updatedAt: null, imported: null, marker };
  }
  const stored = isLaneArmChoice(read.choice) ? read.choice : 'unknown';
  const imported = read.importedAt !== null && isLaneArmImport(read.imported) ? { result: read.imported, at: read.importedAt } : null;
  return { lane, stored, detail: null, live: laneArmLive(stored, gate), updatedAt: read.updatedAt, imported, marker };
}

/** The replay quiz's two reads the card shows (plan `2026-11-17-overlord-quiz-record.md` §6), declared here by their consumer:
 *  the confirmed baseline with its date (`quizStore.ts#quizBaselineRead`) and the pending runs (`quizStore.ts#quizPendingRead`),
 *  each a value or why it failed. */
export interface LaneArmQuizReads {
  readonly baseline: { readonly ok: true; readonly exists: true; readonly at: number } | { readonly ok: true; readonly exists: false; readonly at: null }
    | { readonly ok: false; readonly detail: string };
  readonly pending: { readonly ok: true; readonly runs: readonly LaneArmQuizPending[] } | { readonly ok: false; readonly detail: string };
  /** The confirmed baseline's run id (review 3232 F1e: the card's Withdraw names it), or null when none was read. */
  readonly baselineId?: number | null;
  /** The unattended run's last tick (run 3212; `quizStore.ts#quizStatusRead`), or no row yet, or why the read failed. */
  readonly status?: { readonly ok: true; readonly row: LaneArmQuizTick | null } | { readonly ok: false; readonly detail: string };
}

/** The card's quiz block: the baseline recorded with its date, not yet, or unreadable (never folded into "not yet"), the
 *  pending runs as read, oldest first, and, when the status was read, the unattended run's last tick (none yet, the tick, or
 *  unreadable, never folded into "none"). */
export function laneArmQuizViewOf(q: LaneArmQuizReads): LaneArmQuizView {
  const baseline: LaneArmQuizView['baseline'] = !q.baseline.ok
    ? { state: 'unreadable', detail: q.baseline.detail }
    : q.baseline.exists ? { state: 'recorded', at: q.baseline.at, ...(typeof q.baselineId === 'number' ? { id: q.baselineId } : {}) } : { state: 'not-yet' };
  const pending: LaneArmQuizView['pending'] = q.pending.ok ? { ok: true, runs: [...q.pending.runs] } : { ok: false, detail: q.pending.detail };
  if (q.status === undefined) return { baseline, pending };
  const s = q.status;
  const unattended: NonNullable<LaneArmQuizView['unattended']> = !s.ok ? { state: 'unreadable', detail: s.detail }
    : s.row === null ? { state: 'none' }
      : { state: 'reported', week: s.row.week, act: s.row.act, outcome: s.row.outcome, word: s.row.word, detail: s.row.detail, account: s.row.account, at: s.row.at };
  return { baseline, pending, unattended };
}

/** Every row of the card, in `LANE_ARM_LANES` order, and the quiz block when its reads are given. */
export function laneArmViewOf(read: (lane: LaneArmLane) => LaneArmRead, quiz?: LaneArmQuizReads): LaneArmView {
  const lanes = LANE_ARM_LANES.map((lane) => laneArmRowViewOf(lane, read(lane)));
  return quiz === undefined ? { lanes } : { lanes, quizBaseline: laneArmQuizViewOf(quiz) };
}

/** What `GET /api/runs` carries to the session hook for the roster card (`RUNS_ROSTER_CARD_FIELD`): `live` or `shadow`,
 *  or null (the field is left out) when the row could not be read, which the hook reads as shadow. */
export function rosterCardFieldOf(read: LaneArmRead): LaneArmChoice | null {
  if (read.kind !== 'row') return null;
  return laneArmRowViewOf(ROSTER_CARD_LANE, read).live ? 'live' : 'shadow';
}

/** The shadow record a row's card names, where it has one. */
export const laneArmShadowLog = (lane: LaneArmLane): string | null => LANE_ARM_SHADOW_LOGS[lane];

/** The key a Live confirm binds: the row's stored choice and write time as the server read them. A write in between
 *  changes it, so a sheet opened over an older row is asked again with the newer facts. */
export const laneArmConfirmKey = (row: LaneArmRowView): string => `${row.lane}:${row.stored}:${row.updatedAt ?? 'none'}`;

/** The detail of an unreadable row whose read gave none, written once: the door's refusal and a switch item's raise say it. */
export const LANE_ARM_UNREADABLE_DETAIL = 'the row could not be read';

/** The POST's body, read: `{lane, choice}` plus an optional string `confirm`, and nothing else. */
export function decideLaneArmBody(body: unknown):
  { readonly ok: true; readonly request: LaneArmRequest } | { readonly ok: false; readonly detail: string } {
  const refuse = { ok: false, detail: "the body is {lane, choice:'shadow'|'live', confirm?} and nothing else" } as const;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return refuse;
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b);
  if (keys.some((k) => k !== 'lane' && k !== 'choice' && k !== 'confirm')) return refuse;
  if (!isLaneArmLane(b.lane) || !isLaneArmChoice(b.choice)) return refuse;
  if (b.confirm !== undefined && (typeof b.confirm !== 'string' || b.confirm.length === 0 || b.confirm.length > LANE_ARM_CONFIRM_MAX)) return refuse;
  return { ok: true, request: { lane: b.lane, choice: b.choice, ...(b.confirm === undefined ? {} : { confirm: b.confirm }) } };
}

/** Whether the replay quiz's baseline row exists (`continuity/quizStore.ts#quizBaselineRead`), or the read failed: never
 *  folded into `exists: false`. Declared here, by its consumer. */
export type LaneArmBaseline = { readonly ok: true; readonly exists: boolean } | { readonly ok: false; readonly detail: string };

/** The count of a floored row's shadow record (`LANE_ARM_RECORD_MIN`; Kit wave 15, plan `2026-12-03-kit-flows-engine-live.md`
 *  Decision 4): for `flows-engine`, the shadow rows whose recorded verdict is a send (`flowsStore.ts#countShadowSends`), or why
 *  it could not be read, which refuses as unreadable and is never folded into zero. Declared here, by its consumer. */
export type LaneArmRecordCount = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly detail: string };

/** The POST's verdict, in the collector door's order, after one of its own: Live is refused while the row's gate stands
 *  (review 2003 F3: the lane cannot go live yet, whoever asks); Live is refused while sign-in is dark (arming needs a
 *  signed-in operator); an unreadable row is refused (nothing is written over a read that failed); Live on a W1a row
 *  (`W1A_ARM_ROWS`) is refused until the replay quiz's baseline exists (W0-28, slug arming-waits-for-the-baseline), and
 *  refused as unreadable when that could not be read; a Live whose key is missing or no longer matches the row answers 409
 *  with the facts; anything else is written. Shadow never asks. */
export type LaneArmPostVerdict =
  | { readonly kind: 'gated'; readonly reason: string }
  | { readonly kind: 'sign-in-unarmed' }
  | { readonly kind: 'unreadable'; readonly detail: string }
  | { readonly kind: 'baseline-missing' }
  | { readonly kind: 'shadow-record-short'; readonly count: number; readonly min: number }
  | { readonly kind: 'confirm'; readonly body: LaneArmConfirmRequired }
  | { readonly kind: 'write'; readonly lane: LaneArmLane; readonly choice: LaneArmChoice };

/** THE TWO LIVE DOORS' SHARED RULES (review 3232 F7): an unreadable row refuses whatever the choice, and Live on a W1a row
 *  waits for the replay quiz's baseline (an unreadable baseline refuses as unreadable, never as missing). The card's door and
 *  the coordinator's both ask it, so a new rule here reaches both; what stays apart is legitimately different: the card asks
 *  a signed-in operator and a confirm key, the coordinator's door is reached only after the box token, attribution and
 *  ownership, and refuses every row the baseline does not gate. The Overlord's start lane asks it too
 *  (`overlordAutoStart.ts#decideLaneArmStartLane`, auto-start PR 1).
 *
 *  THE RECORD FLOOR (Kit wave 15, Decision 4; review 4868 N3): Live on a row `LANE_ARM_RECORD_MIN` names is refused
 *  `shadow-record-short` while its shadow record holds fewer than that floor, and as unreadable when the count could not be
 *  read. The kind is the refusal word itself, as `baseline-missing` is, so `coord/` names no second word for it.
 *  `recorded` is REQUIRED here, and so in every decider over this rule, so no door can reach Live without the count. */
export function laneArmRowRefusal(lane: LaneArmLane, row: LaneArmRowView, live: boolean, baseline: LaneArmBaseline, recorded: LaneArmRecordCount):
  | { readonly kind: 'unreadable'; readonly detail: string } | { readonly kind: 'baseline-missing' }
  | { readonly kind: 'shadow-record-short'; readonly count: number; readonly min: number } | null {
  if (row.stored === 'unreadable') return { kind: 'unreadable', detail: row.detail ?? LANE_ARM_UNREADABLE_DETAIL };
  if (live && isW1aArmRow(lane)) {
    if (!baseline.ok) return { kind: 'unreadable', detail: `${LANE_ARM_TEXT.baselineUnreadable}: ${baseline.detail}` };
    if (!baseline.exists) return { kind: 'baseline-missing' };
  }
  const min = LANE_ARM_RECORD_MIN[lane];
  if (live && min !== undefined) {
    if (!recorded.ok) return { kind: 'unreadable', detail: `${LANE_ARM_TEXT.recordUnreadable}: ${recorded.detail}` };
    if (recorded.value < min) return { kind: 'shadow-record-short', count: recorded.value, min };
  }
  return null;
}

/** `gate` is `laneArmGate(request.lane)`; a caller passes another only to drive a gated lane's live path in a test. */
export function decideLaneArmPost(i: {
  readonly request: LaneArmRequest; readonly row: LaneArmRowView; readonly signedIn: boolean; readonly baseline: LaneArmBaseline;
  /** The floored rows' shadow record (`laneArmRowRefusal`'s record floor), required. */
  readonly recorded: LaneArmRecordCount;
  readonly gate?: string | null;
}): LaneArmPostVerdict {
  const { request, row } = i;
  const gate = i.gate === undefined ? laneArmGate(request.lane) : i.gate;
  if (request.choice === 'live' && gate !== null) return { kind: 'gated', reason: gate };
  if (request.choice === 'live' && !i.signedIn) return { kind: 'sign-in-unarmed' };
  const refused = laneArmRowRefusal(request.lane, row, request.choice === 'live', i.baseline, i.recorded);
  if (refused !== null) return refused;
  if (request.choice === 'live') {
    const key = laneArmConfirmKey(row);
    if (request.confirm !== key) {
      return { kind: 'confirm', body: {
        ok: false, error: 'confirm-required', lane: request.lane, confirmKey: key,
        facts: { stored: row.stored, updatedAt: row.updatedAt, shadowLog: laneArmShadowLog(request.lane) },
      } };
    }
  }
  return { kind: 'write', lane: request.lane, choice: request.choice };
}

/** The coordinator's Live on a W1a row (run 3212; `continuity/quizRoutes.ts`'s `POST /api/continuity/quiz-baseline/live`),
 *  decided after the door's token, attribution and ownership checks. The card's door takes Live from a signed-in operator
 *  only; this one is the programme coordinator's, and only for what the baseline gates: a W1a row (`W1A_ARM_ROWS`) only,
 *  never one whose gate stands, never over an unreadable row, and only once a confirmed baseline exists (an unreadable
 *  baseline refuses as unreadable, never as missing). It asks no confirm key: the coordinator acts on the baseline's mail.
 *  `gate` is `laneArmGate(lane)`; a caller passes another only to drive a gated lane in a test. */
export type LaneArmCoordLiveVerdict =
  | { readonly kind: 'not-w1a' }
  | { readonly kind: 'gated'; readonly reason: string }
  | { readonly kind: 'unreadable'; readonly detail: string }
  | { readonly kind: 'baseline-missing' }
  | { readonly kind: 'shadow-record-short'; readonly count: number; readonly min: number }
  | { readonly kind: 'write'; readonly lane: LaneArmLane };
/** `recorded` is required though this door admits only W1a rows, none of them floored today: a row it ever admits cannot
 *  skip the record floor (review 4868 N3). */
export function decideLaneArmCoordLive(i: {
  readonly lane: LaneArmLane; readonly row: LaneArmRowView; readonly baseline: LaneArmBaseline;
  readonly recorded: LaneArmRecordCount; readonly gate?: string | null;
}): LaneArmCoordLiveVerdict {
  if (!isW1aArmRow(i.lane)) return { kind: 'not-w1a' };
  const gate = i.gate === undefined ? laneArmGate(i.lane) : i.gate;
  if (gate !== null) return { kind: 'gated', reason: gate };
  return laneArmRowRefusal(i.lane, i.row, true, i.baseline, i.recorded) ?? { kind: 'write', lane: i.lane };
}

/** The feed row's body for a change, or null when the stored choice did not move. */
export function laneArmChangeLine(before: LaneArmRowView, after: LaneArmRowView, actor: string): string | null {
  if (before.stored === after.stored) return null;
  return `${before.lane}: ${before.stored} -> ${after.stored}; by ${actor}`;
}

/** THE ONE-TIME IMPORT of a row's retired marker (R-6), decided inside the store's transaction. Null: nothing to do (the
 *  import already ran, or there is no row to record it on). Otherwise the result to record, and whether the row is set
 *  Live: only when the marker stood AND the row was never written (`updatedAt` 0, the seed), so a choice the operator
 *  already made here is never overturned by a file. */
export function decideLaneArmImport(read: LaneArmRead, stood: boolean):
  { readonly result: LaneArmImport; readonly setLive: boolean } | null {
  if (read.kind !== 'row' || read.importedAt !== null) return null;
  if (!stood) return { result: 'absent', setLive: false };
  return read.updatedAt === 0 ? { result: 'stood', setLive: true } : { result: 'stood-kept', setLive: false };
}

/** The feed row's body when the import set a row Live, naming the file. */
export const laneArmImportLine = (lane: LaneArmLane, marker: string, result: LaneArmImport): string =>
  result === 'stood'
    ? `${lane}: set live from the standing ${marker} marker; the marker is no longer read and can be removed`
    : `${lane}: the ${marker} marker stood but the row had already been set, so it was kept; the marker is no longer read and can be removed`;
