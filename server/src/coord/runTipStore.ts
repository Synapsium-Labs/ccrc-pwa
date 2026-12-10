// `run_tip_seen`: the last branch tip a stall sweep measured for a run, and when it first saw that tip (collaboration 6.1 A,
// the produced clock; plan `docs/superpowers/plans/2026-12-05-overlord-collab-produced-clock.md`, Task 5, D-9386, D-9387).
// Ring L3, context C5, in `limitSamplesStore.ts`'s idiom: every function takes the store's `DatabaseSync` and is
// synchronous. ONE door, `noteRunTip`: it writes the row and answers the time it holds, so the produced lane, its only
// caller, makes no second read. The first sighting of a run counts as produced at `now`:
// once per run, in the safe direction. The table is the tip time's only home. Rows hold a run id, a sha and a time.
import type { DatabaseSync } from 'node:sqlite';

interface Row { tip: string; seenAt: number }

/** Notes the tip a sweep measured: no row inserts `(tip, now)`; a different tip updates both; the same tip writes nothing.
 *  Answers whether a row changed, and the `seenAt` now stored. Throws when the table cannot be written: the caller says so. */
export function noteRunTip(db: DatabaseSync, runId: number, tip: string, now: number): { changed: boolean; seenAt: number } {
  const row = db.prepare('SELECT tip, seenAt FROM run_tip_seen WHERE runId = ?').get(runId) as Row | undefined;
  if (row === undefined) {
    db.prepare('INSERT INTO run_tip_seen (runId, tip, seenAt) VALUES (?, ?, ?)').run(runId, tip, now);
    return { changed: true, seenAt: now };
  }
  if (row.tip === tip) return { changed: false, seenAt: row.seenAt };
  db.prepare('UPDATE run_tip_seen SET tip = ?, seenAt = ? WHERE runId = ?').run(tip, now, runId);
  return { changed: true, seenAt: now };
}
