// The start lane's row and its one writer (Overlord spec §3.2.1, C84 and C85; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Tasks 9 and 11). Ring L3, context C3. ONE table,
// `overlord_autostart` (no authority value: it is not in `OVERLORD_AUTHORITY_TABLES`), its ONE row (`id = 1`), and the only
// functions that write it: `recordLaneBoot` (the boot record and the held mark, once a boot, from `index.ts`),
// `armLaneUnderConsentInTx` (the spent marks, with the lane's arm), `recordStartPassInTx` (the counts and the last pass, PR 2),
// `recordActIntentInTx` (the same write with the second decision, the intent and the item, PR 3), `recordRestartOutcomeInTx` (a
// restart's answer and the item, after the act, PR 3's review 4992 F1) and `consumeTryAgainInTx` (a Try again consumed, called
// under the consent key by `consumeTryAgainUnderKeyInTx`, PR 3). Its reader is `overlordConsentStore.ts#autoStartRowRead`.
//
// THE ARM UNDER THE CONSENT (C85, D-9293). The writer takes only the consent actor (`isConsentActor`), and reads the consent
// again in its own transaction: the actor's record (`consentRefOf`) must be the one that reads `on` now, so a consent switched
// off, retired, held or confirmed again since the actor was minted refuses it. A spent mark counts only for the record it names
// (`lanesSpentFor`): a new confirm reads every mark cleared.
import type { DatabaseSync } from 'node:sqlite';
import type { LaneArmChoice, LaneArmLane } from '../../../shared/lane-arm.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import { consentRefOf, isConsentActor } from '../auth/attributionIdentity.js';
import {
  AUTOSTART_FAILED_ITEM_HOW, AUTOSTART_FAILED_ITEM_WORDS, autoStartActOf, autoStartBootVerdict, autoStartIntentOf, autoStartItemOf, autoStartRecordFromRow, autoStartRecordLine, autoStartRecordOf,
  autoStartRestartOutcomeOf, decideLaneArmStartLane,
  type AutoStartActVerdict, type AutoStartRecord, type AutoStartRecordFacts, type AutoStartVerdict, type LaneArmStartLaneVerdict,
} from './overlordAutoStart.js';
import type { AutoStartStop, AutoStartVerdictWord } from '../../../shared/overlord-autostart.js';
import { OVERLORD_PROJECT } from '../../../shared/overlord-designation.js';
import type { RaiseItemInput } from './ledgersStore.js';
import { consentKeyOf } from './overlordConsent.js';
import { autoStartRowRead, clearTryAgainInTx, consentRead } from './overlordConsentStore.js';
import { laneArmRowViewOf, type LaneArmBaseline, type LaneArmRead, type LaneArmRecordCount } from './laneArm.js';
import { tx } from './tx.js';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The start lane's boot (C84), right after this process's own `response_boots` row: records this boot's epoch, and holds the
 *  consent's `on` record when a boot of a build without the lane came between. Never throws: answers the lines to log. */
export function recordLaneBoot(db: DatabaseSync, thisEpoch: number | 'unwritten', at: number): string[] {
  try {
    return tx(db, () => {
      const lane = autoStartRowRead(db);
      if (lane.kind === 'unreadable') return [`the Overlord's start lane: its row could not be read (${lane.detail}); its boot was not recorded`];
      const read = consentRead(db);
      let epochs: { ok: true; epochs: number[] } | { ok: false; detail: string };
      try {
        epochs = { ok: true, epochs: (db.prepare('SELECT epoch FROM response_boots').all() as { epoch: number }[]).map((r) => r.epoch) };
      } catch (e) {
        epochs = { ok: false, detail: message(e) };
      }
      const v = autoStartBootVerdict({
        thisEpoch, lastBootEpoch: lane.kind === 'row' ? lane.lastBootEpoch : null, epochs,
        onOpKey: read.word === 'on' ? read.values.opKey : null,
      });
      if (v.record === null && v.hold === null) return [...v.lines];
      const wasHeld = lane.kind === 'row' ? lane.heldOpKey : null;
      const wasEpoch = lane.kind === 'row' ? lane.lastBootEpoch : null;
      db.prepare(
        "INSERT INTO overlord_autostart (id, lastBootEpoch, heldOpKey, lanesSpent, updatedAt) VALUES (1, ?, ?, '[]', ?) "
        + 'ON CONFLICT(id) DO UPDATE SET lastBootEpoch = excluded.lastBootEpoch, heldOpKey = excluded.heldOpKey, updatedAt = excluded.updatedAt',
      ).run(v.record ?? wasEpoch, v.hold ?? wasHeld, at);
      return [...v.lines];
    });
  } catch (e) {
    return [`the Overlord's start lane: its boot could not be recorded (${message(e)})`];
  }
}

export type RecordStartPassInput = {
  readonly consentSeen: string; readonly verdict: AutoStartVerdict; readonly facts: AutoStartRecordFacts; readonly at: number;
};
export type RecordStartPassResult =
  | { readonly ok: true; readonly changed: false; readonly line: null }
  | { readonly ok: true; readonly changed: true; readonly line: string | null }
  | { readonly ok: false; readonly reason: 'consent-changed' | 'unreadable'; readonly detail: string };
export type RecordActIntentInput = RecordStartPassInput & {
  /** The id the pass minted for a body a start or a rebind would make (D-9341): the intent names it as the lane's `attemptId`. */
  readonly newId: string;
};
export type RecordActIntentResult =
  | (Extract<RecordStartPassResult, { ok: true }> & { readonly act: AutoStartActVerdict })
  | Extract<RecordStartPassResult, { ok: false }>;

/** The one `failed` item's two writes (D-9344), handed in by the store's delegation (`ledgersStore.ts#raiseItemCheckedInTx` and
 *  `#settleItemCheckedInTx`), so this module names no other table. Each runs inside the caller's transaction: a raise that throws
 *  rolls the lane's record back with it. The raise carries the push outbox's reach when the pass was given one (the watcher's
 *  item reach, as the readiness item's and the invariant findings' raises do), so the item pushes once, at its raise. */
export interface LaneItemPorts {
  readonly raise: (input: RaiseItemInput, at: number) => number;
  readonly settle: (id: number, note: string, at: number) => void;
}

/** The one `do` item a stop raises (plan "One item on `failed`"): the stop's own words (`AUTOSTART_FAILED_ITEM_WORDS`) and what
 *  lifts it. Raised as `ccrc` and needed `blocking`, so the raise's reach pushes once (C86: "It pushes once"; review 4992 F3): while
 *  the lane recovers a body, C23's dead-body push is held, so this is the one push. */
export function autoStartFailedItemInput(stop: AutoStartStop): RaiseItemInput {
  const w = AUTOSTART_FAILED_ITEM_WORDS[stop];
  return {
    program: OVERLORD_PROJECT, runId: null, raisedBy: 'ccrc', kind: 'do', title: w.title, why: w.why, how: [...AUTOSTART_FAILED_ITEM_HOW],
    options: null, neededBy: 'blocking', soonLabel: null, secretSlot: null,
    // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class. As the readiness item's, what
    // the lane waits on before it starts again is a setup or a sign-in only the operator can give.
    operatorClass: 'O4',
  };
}
/** The settle's note: the stop it waited on is no longer stored (a lift, a new setup or the lane's own go-live). */
export const AUTOSTART_FAILED_ITEM_SETTLED = 'the start lane no longer holds a stop';

/** The lane's own item column (migration 161, provisional and positional, D-9344), read by its one writer: the id of the item the lane raised on its stop, or
 *  null. It is not on `AutoStartRowSeen`: no decider and no reader but this writer needs it. A value that is not an id refuses. */
function failedItemIdRead(db: DatabaseSync): { readonly ok: true; readonly id: number | null } | { readonly ok: false; readonly detail: string } {
  let v: unknown;
  try {
    v = (db.prepare('SELECT failedItemId FROM overlord_autostart WHERE id = 1').get() as { failedItemId: unknown } | undefined)?.failedItemId ?? null;
  } catch (e) {
    return { ok: false, detail: `the lane's item column could not be read: ${message(e)}` };
  }
  if (v === null) return { ok: true, id: null };
  return Number.isSafeInteger(v) && (v as number) > 0 ? { ok: true, id: v as number } : { ok: false, detail: 'failedItemId is not an item id' };
}

/** One pass's record, inside the caller's transaction (the lane's own columns; the boot and spent columns are not touched). The
 *  consent is read again here and its key (`consentKeyOf`) must be the one the pass decided on, so a consent switched off, held or
 *  confirmed again since refuses `consent-changed` and writes nothing. A row that cannot be read refuses `unreadable`. When
 *  `autoStartRecordOf` answers null nothing is written, `updatedAt` included. A write answers `autoStartRecordLine`'s words for
 *  the row it replaced, or null when the write is not worth a log line (review 4897 A2). PR 3's pass records through
 *  `recordActIntentInTx`, which adds the second decision, the intent and the item to this same write. */
export function recordStartPassInTx(db: DatabaseSync, i: RecordStartPassInput): RecordStartPassResult {
  if (!db.isTransaction) throw new Error('recordStartPassInTx: only inside the caller\'s tx()');
  const r = laneWrite(db, i, null);
  return r.ok ? { ok: true, changed: r.changed, line: r.line } as RecordStartPassResult : r;
}

/** One pass's record, its second decision, its act's intent and the lane's one item, in ONE write inside the caller's transaction
 *  (auto-start PR 3, Task 5). The consent and row refusals are `recordStartPassInTx`'s. Then, in order:
 *  1. the record (`autoStartRecordOf`), or the row as it stands when the pass changes nothing;
 *  2. the second decision over the counts just recorded (`autoStartActOf`, D-9340);
 *  3. on `act`, the act's intent (`autoStartIntentOf`, D-9341): the new body's id, a recovery's time;
 *  4. the one item (`autoStartItemOf`, D-9344): raised through `items.raise` when a stop is stored and none is open, settled
 *     through `items.settle` when one is open and no stop is stored, its id written with the row. A raise that throws throws out
 *     of the caller's `tx()`, which rolls the record back with it.
 *  The answer carries `act`; the pass acts on `act` only, after this transaction commits. */
export function recordActIntentInTx(db: DatabaseSync, i: RecordActIntentInput, items: LaneItemPorts): RecordActIntentResult {
  if (!db.isTransaction) throw new Error('recordActIntentInTx: only inside the caller\'s tx()');
  return laneWrite(db, i, { newId: i.newId, items });
}

/** The pass's write of the lane's columns, through its two doors `recordStartPassInTx` and `recordActIntentInTx`. The one SQL write
 *  of those columns is `writeLaneInTx`, which has three doors: these two and `recordRestartOutcomeInTx` (review 5013 S5). */
function laneWrite(db: DatabaseSync, i: RecordStartPassInput, acting: { readonly newId: string; readonly items: LaneItemPorts } | null): RecordActIntentResult {
  const key = consentKeyOf(consentRead(db));
  if (key !== i.consentSeen) return { ok: false, reason: 'consent-changed', detail: `the start consent read ${i.consentSeen} at the pass and reads ${key} now` };
  const row = autoStartRowRead(db);
  if (row.kind === 'unreadable') return { ok: false, reason: 'unreadable', detail: row.detail };
  const item = failedItemIdRead(db);
  if (!item.ok) return { ok: false, reason: 'unreadable', detail: item.detail };
  const was = row.kind === 'row' ? row : null;
  const recorded = autoStartRecordOf(was, i.verdict, i.facts);
  const stands = recorded ?? autoStartRecordFromRow(was);
  const act: AutoStartActVerdict = acting === null ? { act: 'none', why: 'no-act' } : autoStartActOf(i.verdict, stands.counts, i.facts.now);
  const next = acting !== null && act.act === 'act' ? autoStartIntentOf(act.verdict, stands, { now: i.facts.now, newId: acting.newId }) : stands;
  const moved = acting === null ? { move: 'none' as const, failedItemId: item.id } : itemMoveInTx(next, item.id, i.verdict.word, acting.items, i.at);
  if (recorded === null && next === stands && moved.move === 'none') return { ok: true, changed: false, line: null, act };
  writeLaneInTx(db, next, moved.failedItemId, i.at);
  return { ok: true, changed: true, line: autoStartRecordLine(was, next), act };
}

/** The one item's move (`autoStartItemOf`, D-9344) for the record about to be written: raised when a stop is stored and none is
 *  open, settled when one is open and no stop is stored. Answers the move and the item column to write with the row. */
function itemMoveInTx(next: AutoStartRecord, open: number | null, word: AutoStartVerdictWord, items: LaneItemPorts, at: number):
  { readonly move: 'raise' | 'settle' | 'none'; readonly failedItemId: number | null } {
  const move = autoStartItemOf(next.counts.stopped, open, word);
  if (move === 'raise' && next.counts.stopped !== null) return { move, failedItemId: items.raise(autoStartFailedItemInput(next.counts.stopped), at) };
  if (move === 'settle' && open !== null) { items.settle(open, AUTOSTART_FAILED_ITEM_SETTLED, at); return { move, failedItemId: null }; }
  return { move: 'none', failedItemId: open };
}

export type RecordRestartOutcomeInput = {
  readonly consentSeen: string; readonly ok: boolean; readonly binding: { readonly sessionId: string; readonly generation: string } | null;
  readonly at: number;
};
export type RecordRestartOutcomeResult =
  | { readonly ok: true; readonly line: string | null }
  | { readonly ok: false; readonly reason: 'consent-changed' | 'unreadable'; readonly detail: string };

/** A restart's answer, written after the act inside the caller's transaction (C86, C87; review 4992 F1): `autoStartRestartOutcomeOf`
 *  folds a failed restart as a failed start, or marks an ok one the body's go-live, then the one item moves as the pass's own write
 *  moves it, the restart's word standing for the verdict (a stop the fold stored raises the item, with its reach). The consent and
 *  row refusals are `laneWrite`'s: a consent that moved since the pass read it refuses `consent-changed` and folds nothing. */
export function recordRestartOutcomeInTx(db: DatabaseSync, i: RecordRestartOutcomeInput, items: LaneItemPorts): RecordRestartOutcomeResult {
  if (!db.isTransaction) throw new Error('recordRestartOutcomeInTx: only inside the caller\'s tx()');
  const key = consentKeyOf(consentRead(db));
  if (key !== i.consentSeen) return { ok: false, reason: 'consent-changed', detail: `the start consent read ${i.consentSeen} at the pass and reads ${key} now` };
  const row = autoStartRowRead(db);
  if (row.kind === 'unreadable') return { ok: false, reason: 'unreadable', detail: row.detail };
  const item = failedItemIdRead(db);
  if (!item.ok) return { ok: false, reason: 'unreadable', detail: item.detail };
  const was = autoStartRecordFromRow(row.kind === 'row' ? row : null);
  const next = autoStartRestartOutcomeOf(was, { ok: i.ok, binding: i.binding, now: i.at });
  const moved = itemMoveInTx(next, item.id, 'restart', items, i.at);
  writeLaneInTx(db, next, moved.failedItemId, i.at);
  return { ok: true, line: autoStartRecordLine(was, next) };
}

/** The lane's own columns written from a record, with the item column, in the caller's transaction (the lane's one SQL write of
 *  them; the boot and spent columns are not touched). */
function writeLaneInTx(db: DatabaseSync, next: AutoStartRecord, failedItemId: number | null, at: number): void {
  const c = next.counts;
  db.prepare(
    'INSERT INTO overlord_autostart (id, failedStarts, recoveries, backoffCount, nextTryAt, digest, stopped, lastOutcome, cause, gate, probeAskedAt, '
    + 'attemptId, liveSessionId, liveGeneration, wentLiveAt, tryAgainConsumedAt, failedItemId, updatedAt) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET failedStarts = excluded.failedStarts, recoveries = excluded.recoveries, backoffCount = excluded.backoffCount, '
    + 'nextTryAt = excluded.nextTryAt, digest = excluded.digest, stopped = excluded.stopped, lastOutcome = excluded.lastOutcome, cause = excluded.cause, '
    + 'gate = excluded.gate, probeAskedAt = excluded.probeAskedAt, attemptId = excluded.attemptId, liveSessionId = excluded.liveSessionId, '
    + 'liveGeneration = excluded.liveGeneration, wentLiveAt = excluded.wentLiveAt, tryAgainConsumedAt = excluded.tryAgainConsumedAt, '
    + 'failedItemId = excluded.failedItemId, updatedAt = excluded.updatedAt',
  ).run(
    JSON.stringify(c.failedStarts), JSON.stringify(c.recoveries), c.backoffCount, c.nextTryAt, c.digest, c.stopped, next.lastOutcome, next.cause, next.gate,
    next.probeAskedAt, next.attemptId, next.liveSessionId, next.liveGeneration, c.wentLiveAt, c.tryAgainConsumedAt, failedItemId, at,
  );
}

/** Try again consumed by the lane (C86; PR 2's note, review 4891 L3-F3), inside the caller's transaction: only while the consent
 *  reads `on` under the key the pass read (`consentKeyOf`), so a consent that moved since consumes nothing. Then
 *  `consumeTryAgainInTx`. */
export function consumeTryAgainUnderKeyInTx(db: DatabaseSync, i: { readonly consentSeen: string; readonly at: number }):
  { readonly consumed: false; readonly why: 'consent-changed' | 'no-flag' } | { readonly consumed: true; readonly at: number } {
  if (!db.isTransaction) throw new Error('consumeTryAgainUnderKeyInTx: only inside the caller\'s tx()');
  const read = consentRead(db);
  if (read.word !== 'on' || consentKeyOf(read) !== i.consentSeen) return { consumed: false, why: 'consent-changed' };
  const r = consumeTryAgainInTx(db, i.at);
  return r.consumed ? r : { consumed: false, why: 'no-flag' };
}

/** C86's lift by Retire and the switch off (D-9343, slug autostart-lift-clears-lists; open choice 3), inside the caller's
 *  transaction: the stop, the count, the wait and both 24-hour lists are written fresh, and an item the lane raised is settled with
 *  them. Try again's fence (`tryAgainConsumedAt`) and the last pass's words stand. Over a row the reader cannot parse, every column
 *  of the lane's own is written fresh, so the row reads again (D-9346, slug autostart-repair-by-retire; open choice 7: the lift is
 *  the operator's repair, and the pass's unreadable warning names it); the boot and spent columns are not the lane's and are not
 *  touched. Answers whether it wrote. No row: nothing to lift. */
export function liftStopsInTx(db: DatabaseSync, items: LaneItemPorts | undefined, at: number): { readonly lifted: boolean; readonly repaired: boolean } {
  if (!db.isTransaction) throw new Error('liftStopsInTx: only inside the caller\'s tx()');
  const row = autoStartRowRead(db);
  if (row.kind === 'absent') return { lifted: false, repaired: false };
  const item = failedItemIdRead(db);
  if (item.ok && item.id !== null && items !== undefined) items.settle(item.id, AUTOSTART_FAILED_ITEM_SETTLED, at);
  const repaired = row.kind === 'unreadable';
  db.prepare(
    "UPDATE overlord_autostart SET failedStarts = '[]', recoveries = '[]', backoffCount = 0, nextTryAt = NULL, stopped = NULL, failedItemId = NULL, "
    + (repaired ? 'digest = NULL, wentLiveAt = NULL, tryAgainConsumedAt = NULL, lastOutcome = NULL, cause = NULL, gate = NULL, probeAskedAt = NULL, '
      + 'attemptId = NULL, liveSessionId = NULL, liveGeneration = NULL, ' : '')
    + 'updatedAt = ? WHERE id = 1',
  ).run(at);
  return { lifted: true, repaired };
}

/** The operator's Try again, consumed (C86), inside the caller's transaction: the tap's time is recorded as consumed, the count, the
 *  wait and the stop restart from it (never the two lists, which the consumed time fences), and the flag is cleared through
 *  `clearTryAgainInTx` in the same transaction. Built in PR 2 unwired (D-9313); PR 3 wires it: its one caller is
 *  `consumeTryAgainUnderKeyInTx`, which the start pass reaches through the facade under the consent key it read. */
export function consumeTryAgainInTx(db: DatabaseSync, at: number): { readonly consumed: false } | { readonly consumed: true; readonly at: number } {
  if (!db.isTransaction) throw new Error('consumeTryAgainInTx: only inside the caller\'s tx()');
  const flag = (db.prepare('SELECT tryAgainAt FROM overlord_consent WHERE id = 1').get() as { tryAgainAt: number | null } | undefined)?.tryAgainAt ?? null;
  if (flag === null) return { consumed: false };
  db.prepare(
    'INSERT INTO overlord_autostart (id, tryAgainConsumedAt, backoffCount, nextTryAt, stopped, updatedAt) VALUES (1, ?, 0, NULL, NULL, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET tryAgainConsumedAt = excluded.tryAgainConsumedAt, backoffCount = 0, nextTryAt = NULL, stopped = NULL, updatedAt = excluded.updatedAt',
  ).run(flag, at);
  clearTryAgainInTx(db);
  return { consumed: true, at: flag };
}

/** The lane's arm, as the store reads and writes it (`CoordStore.laneArmSetting`, `CoordStore.setLaneArm`), and the replay quiz's
 *  baseline (`quizStore.ts#quizBaselineRead`), handed in by the store's delegation so this module names no other table. */
export interface LaneArmPorts {
  readonly read: (lane: LaneArmLane) => LaneArmRead;
  readonly write: (lane: LaneArmLane, choice: LaneArmChoice, at: number) => void;
  readonly baseline: () => LaneArmBaseline;
  /** The floored rows' shadow record (`flowsStore.ts#countShadowSends`), which the shared rule requires (Kit wave 15). */
  readonly recorded: () => LaneArmRecordCount;
}

export type ArmUnderConsentResult =
  | { readonly ok: true; readonly verdict: LaneArmStartLaneVerdict }
  | { readonly ok: false; readonly reason: 'actor'; readonly detail: string };

/** The start lane's Live on one lane, under the consent actor, inside the caller's transaction (C85): the actor and the consent
 *  checked again here, then the row, the baseline and the marks read, the decider asked, and on `write` the arm and the mark
 *  written; on `mark-spent` the mark only. Any other verdict writes nothing. */
export function armLaneUnderConsentInTx(db: DatabaseSync, ports: LaneArmPorts, i: { lane: LaneArmLane; actor: RecordedActor; at: number }): ArmUnderConsentResult {
  if (!db.isTransaction) throw new Error('armLaneUnderConsentInTx: only inside the caller\'s tx()');
  if (!isConsentActor(i.actor)) return { ok: false, reason: 'actor', detail: 'only the start consent\'s actor arms a lane here' };
  const read = consentRead(db);
  const ref = consentRefOf(i.actor);
  if (read.word !== 'on' || read.values.opKey !== ref) {
    return { ok: false, reason: 'actor', detail: `the start consent no longer stands for this actor (it reads ${read.word})` };
  }
  const opKey = read.values.opKey;
  const lane = autoStartRowRead(db);
  if (lane.kind === 'unreadable') return { ok: true, verdict: { kind: 'unreadable', detail: lane.detail } };
  const spentList = lane.kind === 'row' && lane.lanesSpentFor === opKey ? lane.lanesSpent : [];
  const verdict = decideLaneArmStartLane({
    lane: i.lane, row: laneArmRowViewOf(i.lane, ports.read(i.lane)), baseline: ports.baseline(), recorded: ports.recorded(),
    ticked: (read.values.lanes as readonly string[]).includes(i.lane), spent: (spentList as readonly string[]).includes(i.lane),
  });
  if (verdict.kind !== 'write' && verdict.kind !== 'mark-spent') return { ok: true, verdict };
  if (verdict.kind === 'write') ports.write(i.lane, 'live', i.at);
  const marks = [...new Set([...spentList, i.lane])].sort();
  db.prepare(
    'INSERT INTO overlord_autostart (id, lanesSpent, lanesSpentFor, updatedAt) VALUES (1, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET lanesSpent = excluded.lanesSpent, lanesSpentFor = excluded.lanesSpentFor, updatedAt = excluded.updatedAt',
  ).run(JSON.stringify(marks), opKey, i.at);
  return { ok: true, verdict };
}
