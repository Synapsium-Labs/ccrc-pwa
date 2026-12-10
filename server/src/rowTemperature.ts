/**
 * L1, pure (console speed S1): which registry rows a watcher tick must read in full (`hot`) and which it may take
 * from the previous tick (`cold`). Imports types and `isCleanRecord` (owned by `registry.ts`, the record's writer) only; no fs, no clock (the caller passes `nowMs`).
 *
 * The doctrine is the polarity of `classifyHasSession`: DOUBT READS HOT. A row is cold only when every condition
 * below is positively measured, so a missing previous read, an unclean record, an unknown verdict or no listing at
 * all each make the row hot, never cold.
 */
import { isCleanRecord, type SessionRecord } from './registry.js';

export { isCleanRecord };
import type { SessionVerdict } from './exec.js';

/** A cold row is re-read in full at least this often, whatever its key says. */
export const COLD_ROW_REREAD_MS = 30_000;

/** The registry listing's fingerprint of one row: the sorted names of `<id>.*` entries and, when the agent gave
 *  them, their mtimes in the same order. `times: null` = the agent gave none (names-only key). */
export type RowKey = { names: readonly string[]; times: readonly number[] | null };

/** Names equal; times: both null compare on names alone, one null and one present are NOT equal, both present
 *  compare element-wise. */
export function rowKeyEqual(a: RowKey, b: RowKey): boolean {
  if (a.names.length !== b.names.length) return false;
  for (let i = 0; i < a.names.length; i++) if (a.names[i] !== b.names[i]) return false;
  if (a.times === null && b.times === null) return true;
  if (a.times === null || b.times === null) return false;
  if (a.times.length !== b.times.length) return false;
  for (let i = 0; i < a.times.length; i++) if (a.times[i] !== b.times[i]) return false;
  return true;
}

export type PrevRow = { record: SessionRecord; key: RowKey; readAt: number };

export function rowTemperature(
  prev: PrevRow | undefined,
  verdict: SessionVerdict | null,
  key: RowKey,
  nowMs: number,
): 'hot' | 'cold' {
  if (prev === undefined) return 'hot';
  if (!isCleanRecord(prev.record)) return 'hot';
  if (prev.record.stopped === null && prev.record.archivedAt === null) return 'hot';
  if (verdict?.verdict !== 'gone') return 'hot';
  if (!rowKeyEqual(prev.key, key)) return 'hot';
  const age = nowMs - prev.readAt;
  if (age < 0 || age >= COLD_ROW_REREAD_MS) return 'hot';
  return 'cold';
}

/** With times only: a clean row whose key (names AND mtimes) is unchanged reuses its record even when hot, for less
 *  than `COLD_ROW_REREAD_MS` since its read (a reused row keeps its `readAt`, so a one-off failed field read cannot
 *  stick while the key never changes). A names-only key cannot see a rewrite in place, so it never licenses reuse. */
export function hotRowReuse(prev: PrevRow | undefined, key: RowKey, nowMs: number): boolean {
  if (prev === undefined || key.times === null || prev.key.times === null) return false;
  const age = nowMs - prev.readAt;
  if (age < 0 || age >= COLD_ROW_REREAD_MS) return false;
  return isCleanRecord(prev.record) && rowKeyEqual(prev.key, key);
}

/** How many reads the age bound takes to re-read every row once: `COLD_ROW_REREAD_MS` over the watcher's 2 s tick. */
export const AGED_ROW_PASSES = 15;

export type RowPlan = 'cold' | 'reuse' | 'read';

/**
 * Each row's plan for one registry read (#4408). A row young enough answers `rowTemperature` and `hotRowReuse` as
 * before. A row those would reuse but for its age (its read is `COLD_ROW_REREAD_MS` or more old) is AGED: at most
 * ceil(rows / AGED_ROW_PASSES) aged rows are re-read per read, oldest read first, and the rest keep the answer they
 * would have had while young. The age bound was wall-clock time, so one slow or unlistable tick aged every row at once
 * and the next tick re-read the whole registry, which made that tick slow in turn, and the server never left the loop.
 * Counted in reads instead, it costs the same share of rows per read however far apart the reads are, and every aged
 * row is still re-read within AGED_ROW_PASSES reads (oldest first, and a reuse keeps its `readAt`). A negative age is
 * not aged: that row reads, as before.
 */
export function planRowReads(
  rows: readonly { id: string; prev: PrevRow | undefined; verdict: SessionVerdict | null; key: RowKey }[],
  nowMs: number,
): Map<string, RowPlan> {
  const plan = new Map<string, RowPlan>();
  const aged: { id: string; at: number; young: RowPlan }[] = [];
  for (const { id, prev, verdict, key } of rows) {
    if (rowTemperature(prev, verdict, key, nowMs) === 'cold') plan.set(id, 'cold');
    else if (hotRowReuse(prev, key, nowMs)) plan.set(id, 'reuse');
    else if (prev !== undefined && nowMs - prev.readAt >= COLD_ROW_REREAD_MS) {
      // The same two questions with the age bound alone lifted (asked at the row's own read time).
      const young: RowPlan = rowTemperature(prev, verdict, key, prev.readAt) === 'cold' ? 'cold'
        : hotRowReuse(prev, key, prev.readAt) ? 'reuse' : 'read';
      if (young === 'read') plan.set(id, 'read'); else aged.push({ id, at: prev.readAt, young });
    } else plan.set(id, 'read');
  }
  aged.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const budget = Math.ceil(rows.length / AGED_ROW_PASSES);
  aged.forEach((r, i) => plan.set(r.id, i < budget ? 'read' : r.young));
  return plan;
}
