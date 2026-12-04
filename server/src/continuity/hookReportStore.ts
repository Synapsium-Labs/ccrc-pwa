// L3 adapter, context C3 (Session Conversation): `continuity_hook_reports`, the session hook's reports (Overlord spec §3.6 H1,
// Table 11.1e; plan `w1-door-process.md` Task 7). ONE WRITER: `insertHookReport` (the report door), which also deletes this
// table's rows past their keep, in the same transaction (witness rows past `WITNESS_KEEP_MS`, every other kind past
// `REPORT_KEEP_MS`, each by the server's `receivedAt`). `picked-up` is never a row: it is a move of the operator's message
// through the private store's one writer. Reads keep "unmeasured" apart from "none": a missing table or a stored value that
// does not narrow answers `ok: false` with its detail, never an empty list. Nothing here decides; the reads are
// the readers' of Task 9 (gates B's witness check) and the card's. The witness key is a call digest, never logged here.
import type { DatabaseSync } from 'node:sqlite';
import {
  REPORT_KEEP_MS, WITNESS_KEEP_MS, isModelSwitchHow, type HookReport, type ModelSwitchHow,
} from '../../../shared/continuity-reports.js';
import type { WitnessRecord } from '../coord/overlordGate.js';
import { uncountedRetries } from './hookReports.js';

/** A write's answer: the row's value, or why not. Never a throw. */
export type HookStoreWrite<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: 'write-failed'; readonly detail: string };
/** A read's answer: the value, or the read's failure. An empty list is a measured value; a failure is never one. */
export type HookStoreRead<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly detail: string };

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const readFailed = (e: unknown): { ok: false; detail: string } => ({ ok: false, detail: `continuity_hook_reports read failed: ${msg(e)}` });

/** The report's columns: key, agentId, detail. */
function columnsOf(r: HookReport): readonly [string | null, string | null, string | null] | null {
  switch (r.kind) {
    case 'witness': return [r.key, r.agentId, r.tool];
    case 'reader-start': return [r.agentId, null, r.agentType];
    case 'reader-stop': return [r.agentId, null, null];
    case 'readers-clear': return [null, null, null];
    case 'model-switch': return [null, null, JSON.stringify({ how: r.how, from: r.from, to: r.to })];
    case 'picked-up': return null;
    // The Overlord's reply (the chat's PR B) is recorded in the private store, never here: its text must not reach coord.db.
    case 'reply': return null;
    // Collaboration G (design 2026-12-01 §8): a deny keys on its arm and a loop on its fingerprint; neither keeps a command.
    case 'deny': return [r.arm, null, JSON.stringify({ tool: r.tool, rule: r.rule })];
    case 'loop': return [r.fp, null, JSON.stringify({ n: r.n, source: r.source, tool: r.tool, firstAt: r.firstAt, lastAt: r.lastAt })];
    // The door answers a turn-end with no act in G (§2.2): never a row.
    case 'turn-end': return null;
  }
}

const NOT_A_ROW: Partial<Record<HookReport['kind'], string>> = {
  reply: 'a reply report is recorded in the private store, never a row',
  'picked-up': 'a picked-up report is a move of the message, never a row',
  'turn-end': 'a turn-end report is answered with no act, never a row',
};

/** THE TABLE'S ONE WRITER (the report door). Inserts one row (never a `picked-up`, a `reply` or a `turn-end`) and, in the same transaction, deletes the rows past their keep. */
export function insertHookReport(db: DatabaseSync, sessionId: string, report: HookReport, receivedAt: number): HookStoreWrite<{ id: number }> {
  const cols = columnsOf(report);
  if (cols === null) {
    return { ok: false, error: 'write-failed', detail: NOT_A_ROW[report.kind] ?? `a ${report.kind} report is never a row` };
  }
  const [key, agentId, detail] = cols;
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("DELETE FROM continuity_hook_reports WHERE receivedAt < CASE kind WHEN 'witness' THEN ? ELSE ? END")
        .run(receivedAt - WITNESS_KEEP_MS, receivedAt - REPORT_KEEP_MS);
      const res = db.prepare('INSERT INTO continuity_hook_reports (sessionId, kind, key, agentId, detail, at, receivedAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(sessionId, report.kind, key, agentId, detail, report.at, receivedAt);
      db.exec('COMMIT');
      return { ok: true, value: { id: Number(res.lastInsertRowid) } };
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* the original failure is the answer */ }
      throw e;
    }
  } catch (e) {
    return { ok: false, error: 'write-failed', detail: `continuity_hook_reports write failed: ${msg(e)}` };
  }
}

export interface WitnessRow { readonly id: number; readonly agentId: string | null; readonly at: number; readonly receivedAt: number }
export type ReaderEvent =
  | { readonly id: number; readonly kind: 'reader-start'; readonly agentId: string; readonly agentType: string | null; readonly at: number; readonly receivedAt: number }
  | { readonly id: number; readonly kind: 'reader-stop'; readonly agentId: string; readonly at: number; readonly receivedAt: number }
  | { readonly id: number; readonly kind: 'readers-clear'; readonly at: number; readonly receivedAt: number };
export interface ModelSwitchRow {
  readonly id: number; readonly how: ModelSwitchHow; readonly from: string | null; readonly to: string | null; readonly at: number; readonly receivedAt: number;
}

interface Raw { id: number; kind: string; key: string | null; agentId: string | null; detail: string | null; at: number; receivedAt: number }
const COLS = 'id, kind, key, agentId, detail, at, receivedAt';

/** Every witness row of the session for this key within the keep, newest first. */
export function witnessesFor(db: DatabaseSync, sessionId: string, key: string, now?: number): HookStoreRead<WitnessRow[]> {
  try {
    const floor = now === undefined ? 0 : now - WITNESS_KEEP_MS;
    const rows = db.prepare(`SELECT ${COLS} FROM continuity_hook_reports WHERE sessionId = ? AND kind = 'witness' AND key = ? AND receivedAt >= ? ORDER BY receivedAt DESC, id DESC`)
      .all(sessionId, key, floor) as unknown as Raw[];
    return { ok: true, value: rows.map((r) => ({ id: r.id, agentId: r.agentId, at: r.at, receivedAt: r.receivedAt })) };
  } catch (e) {
    return readFailed(e);
  }
}

/** The kinds the readers' lane reads, spelled once (collaboration G, spec 2026-12-01 §8): an allow list, so a kind stored for
 *  another reader (`deny`, `loop`, or one a later piece adds) never reaches `readersRunning`. */
export const READER_EVENT_KINDS = ['reader-start', 'reader-stop', 'readers-clear'] as const satisfies readonly ReaderEvent['kind'][];
const READER_KINDS_SQL = READER_EVENT_KINDS.map((k) => `'${k}'`).join(', ');

/** The session's reader-start, reader-stop and readers-clear rows received at or after `since`, oldest first. Only those
 *  kinds are selected (`READER_EVENT_KINDS`); a selected row whose agent id does not narrow makes the whole read unmeasured. */
export function readerEventsSince(db: DatabaseSync, sessionId: string, since: number): HookStoreRead<ReaderEvent[]> {
  try {
    const rows = db.prepare(`SELECT ${COLS} FROM continuity_hook_reports WHERE sessionId = ? AND kind IN (${READER_KINDS_SQL}) AND receivedAt >= ? ORDER BY receivedAt, id`)
      .all(sessionId, since) as unknown as Raw[];
    const out: ReaderEvent[] = [];
    for (const r of rows) {
      const base = { id: r.id, at: r.at, receivedAt: r.receivedAt };
      if (r.kind === 'readers-clear') out.push({ ...base, kind: 'readers-clear' });
      else if (r.kind === 'reader-stop' && r.key !== null) out.push({ ...base, kind: 'reader-stop', agentId: r.key });
      else if (r.kind === 'reader-start' && r.key !== null) out.push({ ...base, kind: 'reader-start', agentId: r.key, agentType: r.detail });
      else return { ok: false, detail: `continuity_hook_reports row ${r.id} (${r.kind}) does not narrow` };
    }
    return { ok: true, value: out };
  } catch (e) {
    return readFailed(e);
  }
}

/** The session's model-switch rows received at or after `since`, oldest first; a detail that does not narrow is unmeasured. */
export function modelSwitchesSince(db: DatabaseSync, sessionId: string, since: number): HookStoreRead<ModelSwitchRow[]> {
  try {
    const rows = db.prepare(`SELECT ${COLS} FROM continuity_hook_reports WHERE sessionId = ? AND kind = 'model-switch' AND receivedAt >= ? ORDER BY receivedAt, id`)
      .all(sessionId, since) as unknown as Raw[];
    const out: ModelSwitchRow[] = [];
    for (const r of rows) {
      let d: unknown;
      try { d = JSON.parse(r.detail ?? ''); } catch { d = null; }
      const o = (typeof d === 'object' && d !== null ? d : {}) as Record<string, unknown>;
      const s = (v: unknown): string | null | undefined => (v === null ? null : typeof v === 'string' ? v : undefined);
      if (!isModelSwitchHow(o['how']) || s(o['from']) === undefined || s(o['to']) === undefined) {
        return { ok: false, detail: `continuity_hook_reports row ${r.id} (model-switch) does not narrow` };
      }
      out.push({ id: r.id, how: o['how'], from: s(o['from'])!, to: s(o['to'])!, at: r.at, receivedAt: r.receivedAt });
    }
    return { ok: true, value: out };
  } catch (e) {
    return readFailed(e);
  }
}

// THE WITNESS CHECKS (Overlord W1 door process B1, plan Task 9; gates B's runner calls these through `witnessPorts.ts`).
// `continuity_witness_checks` has ONE WRITER, `recordWitnessCheck`, which also deletes this table's rows older than
// `REPORT_KEEP_MS` in the same transaction. A `used` row carries its witness id, and the column is UNIQUE, so a witness is
// spent once: a second use is REFUSED (never a throw, and apart from a write that failed). An `unwitnessed` row carries a null
// witness id and its reason. The door a check came from and the witness key are not stored: the key is a call digest, and the
// table has no door column. Reads keep unmeasured apart from none, as every read in this file does.
// Since W2 act rows A (migration 141) a check also keeps the call's operation key (`opKey`, NULL for a call with none): the key
// a `used` witness was spent under, or the key of an `unwitnessed` call, so a retry under the same key reads `retried` and the
// latch's count leaves the first `retried` of each key out (`unwitnessedCountedSince`).

/** One witness check, as the table keeps it. */
export interface WitnessCheckInput {
  readonly sessionId: string; readonly generationId: number; readonly outcome: WitnessRecord['outcome'];
  readonly witnessId: number | null; readonly why: string | null; readonly at: number;
  /** The call's well-formed operation key, or null (absent: null). */
  readonly opKey?: string | null;
}
/** `refused`: the witness was already used (the UNIQUE column). `write-failed`: anything else. */
export type WitnessCheckWrite =
  | { readonly ok: true; readonly value: { readonly id: number } }
  | { readonly ok: false; readonly error: 'refused' | 'write-failed'; readonly detail: string };

/** THE TABLE'S ONE WRITER. */
export function recordWitnessCheck(db: DatabaseSync, c: WitnessCheckInput): WitnessCheckWrite {
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM continuity_witness_checks WHERE at < ?').run(c.at - REPORT_KEEP_MS);
      const res = db.prepare('INSERT INTO continuity_witness_checks (sessionId, generationId, witnessKey, witnessId, outcome, why, at, opKey) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)')
        .run(c.sessionId, c.generationId, c.witnessId, c.outcome, c.why, c.at, c.opKey ?? null);
      db.exec('COMMIT');
      return { ok: true, value: { id: Number(res.lastInsertRowid) } };
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* the original failure is the answer */ }
      throw e;
    }
  } catch (e) {
    const detail = `continuity_witness_checks write failed: ${msg(e)}`;
    return { ok: false, error: /UNIQUE constraint failed: continuity_witness_checks\.witnessId/.test(msg(e)) ? 'refused' : 'write-failed', detail };
  }
}

const checksFailed = (e: unknown): { ok: false; detail: string } => ({ ok: false, detail: `continuity_witness_checks read failed: ${msg(e)}` });

/** Which of these witness ids already have a `used` check. An empty list is a measured empty set. */
export function usedWitnesses(db: DatabaseSync, ids: readonly number[]): HookStoreRead<ReadonlySet<number>> {
  if (ids.length === 0) return { ok: true, value: new Set() };
  try {
    const rows = db.prepare(`SELECT witnessId FROM continuity_witness_checks WHERE witnessId IN (${ids.map(() => '?').join(', ')})`)
      .all(...ids) as unknown as { witnessId: number }[];
    return { ok: true, value: new Set(rows.map((r) => r.witnessId)) };
  } catch (e) {
    return checksFailed(e);
  }
}

/** The operation key each of these used witnesses was spent under (null: spent with no key). An id with no `used` check is
 *  absent from the map. An empty list is a measured empty map. */
export function witnessesSpentUnder(db: DatabaseSync, ids: readonly number[]): HookStoreRead<ReadonlyMap<number, string | null>> {
  if (ids.length === 0) return { ok: true, value: new Map() };
  try {
    const rows = db.prepare(`SELECT witnessId, opKey FROM continuity_witness_checks WHERE witnessId IN (${ids.map(() => '?').join(', ')})`)
      .all(...ids) as unknown as { witnessId: number; opKey: string | null }[];
    return { ok: true, value: new Map(rows.map((r) => [r.witnessId, typeof r.opKey === 'string' ? r.opKey : null])) };
  } catch (e) {
    return checksFailed(e);
  }
}

/** The latch's count (W2 act rows A): the session's `unwitnessed` checks at or after `since` (`unwitnessedSince`, its SQL kept),
 *  less the first `retried` check under each operation key, as `uncountedRetries` (L1) decides over every `retried` check the
 *  table keeps for the session, oldest first. Zero is a measured count; a failed read of either is unmeasured. */
export function unwitnessedCountedSince(db: DatabaseSync, sessionId: string, since: number): HookStoreRead<number> {
  const all = unwitnessedSince(db, sessionId, since);
  if (!all.ok) return all;
  try {
    const retried = db.prepare("SELECT opKey, at FROM continuity_witness_checks WHERE sessionId = ? AND outcome = 'unwitnessed' AND why = 'retried' ORDER BY id")
      .all(sessionId) as unknown as { opKey: string | null; at: number }[];
    return { ok: true, value: all.value - uncountedRetries(retried, since) };
  } catch (e) {
    return checksFailed(e);
  }
}

/** The session's `unwitnessed` checks at or after `since`. Zero is a measured count. */
export function unwitnessedSince(db: DatabaseSync, sessionId: string, since: number): HookStoreRead<number> {
  try {
    const row = db.prepare("SELECT COUNT(*) AS n FROM continuity_witness_checks WHERE sessionId = ? AND outcome = 'unwitnessed' AND at >= ?")
      .get(sessionId, since) as unknown as { n: number };
    return { ok: true, value: Number(row.n) };
  } catch (e) {
    return checksFailed(e);
  }
}

/** A generation's start, by the server's clock: the start row's `receivedAt`, the one every witness window reads. An absent row is unmeasured. */
export function startReceivedAtOf(db: DatabaseSync, startId: number): HookStoreRead<number> {
  try {
    const row = db.prepare('SELECT receivedAt FROM continuity_starts WHERE id = ?').get(startId) as unknown as { receivedAt: number } | undefined;
    return row === undefined ? { ok: false, detail: `no start row ${startId}` } : { ok: true, value: row.receivedAt };
  } catch (e) {
    return { ok: false, detail: `continuity_starts read failed: ${msg(e)}` };
  }
}

/** The session's model switches received at or after its generation's start, both by the SERVER's clock: the floor is the start
 *  row's `receivedAt`, never the hook's `startReportedAt`, so a hook clock ahead of the server's cannot hide a switch from the
 *  off-model condition (fail closed). A start row that is missing or unreadable is a failed read, never an empty list. */
export function modelSwitchesSinceStart(db: DatabaseSync, sessionId: string, startId: number): HookStoreRead<ModelSwitchRow[]> {
  const start = startReceivedAtOf(db, startId);
  return start.ok ? modelSwitchesSince(db, sessionId, start.value) : start;
}

/** The session's reader events received at or after its generation's start, with that floor (`since`), both by the SERVER's
 *  clock, as `modelSwitchesSinceStart` reads the switches (renewal readings PR E: `readersRunning` takes the floor as the
 *  generation's start). A start row that is missing or unreadable is a failed read, never an empty list. */
export function readerEventsSinceStart(db: DatabaseSync, sessionId: string, startId: number): HookStoreRead<{ readonly since: number; readonly events: ReaderEvent[] }> {
  const start = startReceivedAtOf(db, startId);
  if (!start.ok) return start;
  const events = readerEventsSince(db, sessionId, start.value);
  return events.ok ? { ok: true, value: { since: start.value, events: events.value } } : events;
}
