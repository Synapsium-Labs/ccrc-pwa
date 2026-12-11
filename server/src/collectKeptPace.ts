// Temp-root cleanup spec 2026-12-02 §4.5: A SLOT ONLY ROOT CAN EMPTY IS RETRIED ONCE A DAY. Ring L1, context C4 (Workspace
// Lifecycle): pure and clock-free (`nowMs` is an argument); the collector's pass (`watch.ts`, L4) reads the journal rows and
// acts on these answers only.
//
// A collection whose removal fails on files another uid owns (a container that wrote root-owned files into a bind-mounted
// temp folder) answers `failed quarantine-kept`: ccd keeps the record and its slot for the operator, and the word is
// terminal (`COLLECT_REFUSAL_CLASS`). The lane's own pacing is memory only, so it slowed such an id to at most every four
// hours and then forgot it at every restart: measured, 1,617 failed acts in 30 days on seven slots. The durable fact is the
// journal ccd wrote (`lifecycle_events`, mirrored into coord.db), so the wait is read from it: while an id's NEWEST `collect`
// row is that failure, dated within `COLLECT_KEPT_RETRY_MS`, the id is no candidate. Any newer row of the id (another
// answer, an operator's act) ends the wait at once, and so does the record leaving the population.
//
// LEGITIMATELY DIFFERENT from the lane's own runs (`collectAfterAct`'s terminal run, memory only): that pacing stands, and
// this one only makes the lane slower, never faster, for the one word a person with root has to answer. It decides nothing
// about other words. A loose entry is journalled under its hex, not under a lane id, so no loose id ever waits here.
import { collectAfterAct, collectFirstSighting, type CollectEntry, type CollectStep } from './collectLane.js';

/** How long a slot whose removal failed on what this uid cannot remove waits before it is asked again: one day. */
export const COLLECT_KEPT_RETRY_MS = 24 * 3_600_000;
/** The journal act the collector's rows carry, and the word its kept slot fails with. */
export const COLLECT_KEPT_ACT = 'collect';
const COLLECT_KEPT_WORD = 'quarantine-kept';
/** At most this many of the newest `collect` rows are read in one pass. Past it the oldest rows in the window are cut,
 *  and an id whose failure was cut is asked once early: a retry, never a loss. */
export const COLLECT_KEPT_ROWS_MAX = 5_000;

/** One journal row as this decider reads it (`CoordStore.lifecycleLaneRowsSince`, oldest first). Declared here, by the
 *  consumer: ccd's act and outcome words, the subject, ccd's clock, its token and its one display line. */
export interface CollectKeptRow {
  readonly act: string;
  readonly outcome: string;
  readonly sessionId: string;
  readonly at: number;
  readonly refusal: string | null;
  readonly detail: string | null;
}

/** A kept slot's wait: ccd's failure instant and its line, for the attention item. */
export interface CollectKeptWait { readonly at: number; readonly detail: string }

/** THE WAITS (spec §4.5): each id whose newest `collect` row is `failed quarantine-kept`, dated at or after `nowMs -
 *  COLLECT_KEPT_RETRY_MS`. Rows of other acts are skipped. `null` rows (a journal that could not be read) answer no wait:
 *  the lane then paces as it did before this rule, never faster. */
export function collectKeptWaits(rows: readonly CollectKeptRow[] | null, nowMs: number): ReadonlyMap<string, CollectKeptWait> {
  const newest = new Map<string, CollectKeptRow>();
  for (const r of rows ?? []) if (r.act === COLLECT_KEPT_ACT) newest.set(r.sessionId, r);
  const out = new Map<string, CollectKeptWait>();
  for (const [id, r] of newest) {
    if (r.outcome !== 'failed' || r.refusal !== COLLECT_KEPT_WORD) continue;
    if (!(Number.isFinite(nowMs) && r.at >= nowMs - COLLECT_KEPT_RETRY_MS)) continue;
    out.set(id, { at: r.at, detail: r.detail ?? '' });
  }
  return out;
}

/** The lane's memory for a waiting id it holds no entry for (a restart forgot it): the failure folded into a first
 *  sighting, as the act's own answer folds it, so the attention list shows the slot once, terminal, with ccd's line. */
export const collectKeptEntry = (w: CollectKeptWait, s: CollectStep): CollectEntry =>
  collectAfterAct(collectFirstSighting(s.gen), { kind: 'failed', token: COLLECT_KEPT_WORD, detail: w.detail }, s);
