// Temp-root cleanup spec 2026-12-02 §7, THE STOP'S SERVER HALF: its decisions. Ring L1, context C4 (Workspace
// Lifecycle): pure and clock-free (`nowMs` is an argument). The lane (`collectNewClassStopLane.ts`, L4) reads the facts and
// acts on these answers only; the executor's hold (`coord/collectTempRoot.ts#collectOpenRunHold`) asks `collectNewClassHolds`.
//
// The relaxed checkout rule (classes D and E, `ccd/ccd#_ws_leaf_checkout_one`) ships live with an automatic stop in two
// halves. The BOX half is ccd's: a project worktree record naming an entry D or E passed writes `$REG/leaf-newclass-stop`, and
// while that file stands ccd answers D and E as before. The SERVER half, here:
// - the box latch, listed in the registry, is a cause the operator is told of (one Waiting on you item, one push);
// - two causes of the server's own, read from ccd's journal of the collector's acts since the server's latch was last
//   cleared, and at most a day back: a collection that MOVED A LEAF BACK after its move (a `refused` row that closes an
//   intent, so it carries a `tx`) for an in-use or containment reason twice; or a refusal word the collector does not know;
// - the server's latch is kept in its own one-row table (`collect_new_class_stop`; the switch's row has one writer), and
//   while it stands the executor HOLDS every root whose audit says only the relaxed rule released it (`newClass`). The
//   Live tap in Settings clears it, and the box latch too (the operator's ruling of 2026-12-10): the Live door reads the
//   latch's bytes and has ccd remove it only while they are unchanged (`collectNewClassBoxClear`). The item settles once
//   the next pass's listing measures both clear.
import { collectRefusalBlocks } from './collectLane.js';
import { TEMP_CLEANUP_STOP_VERB } from '../../shared/ledgers.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { WAITING_URL } from './pushOutbox.js';
import type { RaiseItemInput } from './coord/ledgersStore.js';

/** ccd's latch file in the session registry (`ccd/ccd#_ws_leaf_newclass_check`, its one writer). */
export const COLLECT_NEW_CLASS_BOX_LATCH = 'leaf-newclass-stop';
/** How far back the server's causes are counted, at most. */
export const COLLECT_NEW_CLASS_WINDOW_MS = 24 * 3_600_000;
/** At most this many of the newest `collect` rows are read in one pass. */
export const COLLECT_NEW_CLASS_ROWS_MAX = 5_000;
/** The journal act the collector's rows carry. */
export const COLLECT_NEW_CLASS_ACT = 'collect';
/** A move back for these words, twice in the window, is a cause: something used the leaf, or its containment or identity
 *  could not be proven once it was in its slot (`ccd/ccd#_ws_collect_reprove`, and the removal's own refusal). */
const MOVED_BACK_WORDS: readonly string[] = ['in-use', 'containment-unproven'];
const MOVED_BACK_TIMES = 2;
const TITLE = 'Temp-root cleanup fell back to the strict rule';

/** The server's latch as the store reads it: clear (with the instant it was last cleared, or null when never set), stopped
 *  (with its cause and instant), or a read that failed. */
export type CollectNewClassStopRead =
  | { readonly kind: 'clear'; readonly since: number | null }
  | { readonly kind: 'stopped'; readonly cause: string; readonly at: number }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** One journal row as this decider reads it (`CoordStore.lifecycleLaneRowsSince`, oldest first). Declared by the consumer. */
export interface CollectNewClassRow {
  readonly act: string;
  readonly outcome: string;
  readonly at: number;
  readonly refusal: string | null;
  readonly tx: string | null;
}

/** Does the hold stand for a root only the relaxed rule released? While the server's latch stands, and while it cannot be
 *  read (toward slower). */
export const collectNewClassHolds = (stored: CollectNewClassStopRead): boolean => stored.kind !== 'clear';

/** The server's own cause in the rows dated at or after `sinceMs`, or null: an unknown refusal word first, then the
 *  move-backs. */
export function collectNewClassCause(rows: readonly CollectNewClassRow[], sinceMs: number): string | null {
  const mine = rows.filter((r) => r.act === COLLECT_NEW_CLASS_ACT && r.outcome === 'refused' && r.at >= sinceMs);
  const unknown = mine.find((r) => r.refusal !== null && collectRefusalBlocks(r.refusal));
  if (unknown !== undefined) return `ccd answered the temp-root collector with a word it does not know (${unknown.refusal ?? ''})`;
  const back = mine.filter((r) => r.tx !== null && r.refusal !== null && MOVED_BACK_WORDS.includes(r.refusal));
  if (back.length < MOVED_BACK_TIMES) return null;
  const words = [...new Set(back.map((r) => r.refusal))].join(', ');
  return `a collection moved a temp root back after its move ${back.length} times within a day (${words})`;
}

/** The box latch's cause, in the item's words. */
export const COLLECT_NEW_CLASS_BOX_CAUSE = 'ccd on the fleet box found a project worktree recorded under a temp root the '
  + 'relaxed checkout rule would have removed';

/** What one pass does (spec §7).
 *  - `write`: a server cause to latch now (the stored latch is clear and the rows give one), or null.
 *  - `causes`: the causes standing, for the item; null when the box listing or the stored latch could not be read, so
 *    nothing is raised or settled on it. An unreadable journal reads as no new cause. */
export interface CollectNewClassStopPass { readonly write: string | null; readonly causes: readonly string[] | null }
export function collectNewClassStop(i: {
  readonly boxLatch: boolean | null;
  readonly stored: CollectNewClassStopRead;
  readonly rows: readonly CollectNewClassRow[] | null;
  readonly nowMs: number;
}): CollectNewClassStopPass {
  let write: string | null = null;
  if (i.stored.kind === 'clear' && i.rows !== null && Number.isFinite(i.nowMs)) {
    write = collectNewClassCause(i.rows, Math.max(i.nowMs - COLLECT_NEW_CLASS_WINDOW_MS, i.stored.since ?? Number.NEGATIVE_INFINITY));
  }
  if (i.boxLatch === null || i.stored.kind === 'unreadable') return { write, causes: null };
  const server = i.stored.kind === 'stopped' ? i.stored.cause : write;
  return { write, causes: [...(i.boxLatch ? [COLLECT_NEW_CLASS_BOX_CAUSE] : []), ...(server === null ? [] : [server])] };
}

/** The box latch as the Live door read it: absent, its bytes' SHA-256, or a read that failed. */
export type CollectNewClassBoxRead =
  | { readonly kind: 'absent' } | { readonly kind: 'bytes'; readonly digest: string } | { readonly kind: 'unreadable'; readonly detail: string };
/** What the Live door does about the box latch: nothing (absent), the clear on that digest, or nothing with a reason. */
export type CollectNewClassBoxClear =
  | { readonly kind: 'none' } | { readonly kind: 'clear'; readonly digest: string } | { readonly kind: 'cannot'; readonly why: string };
/** The box latch's clear on a confirmed Live: composed only for a latch measured present on a box whose ccd has the form. */
export function collectNewClassBoxClear(read: CollectNewClassBoxRead, canClear: boolean): CollectNewClassBoxClear {
  if (read.kind === 'absent') return { kind: 'none' };
  if (read.kind === 'unreadable') return { kind: 'cannot', why: `its stop file could not be read (${read.detail})` };
  return canClear ? { kind: 'clear', digest: read.digest }
    : { kind: 'cannot', why: 'its ccd cannot clear its stop: update the fleet box' };
}

/** The one Waiting on you item and its one push. The push's key names the item, so a later stop pushes again. */
export function collectNewClassItemOf(causes: readonly string[]): RaiseItemInput {
  const how = ['Look at what the cause names before you resume.',
    'Tap Live for the temp-root collector in Settings: it clears both stops, the server’s and the fleet box’s, and the '
      + 'cleanup then takes the roots only the relaxed rule releases again. The item settles once neither stands; if it '
      + 'stays, tap Live again.'];
  return {
    program: OVERLORD_PROJECT, runId: null, raisedBy: 'ccrc', kind: 'do', title: TITLE,
    why: causes.map((c) => `${TITLE}: ${c}.`).join(' '), how, options: null,
    // `soon` with no label: the item pushes nothing itself; the lane sends the one push.
    neededBy: 'soon', soonLabel: null, secretSlot: null, action: { verb: TEMP_CLEANUP_STOP_VERB },
  };
}

export const collectNewClassPushOf = (causes: readonly string[], itemId: number):
  { title: string; body: string; dedupeKey: string; url: string } => ({
  title: TITLE,
  body: `${causes.map((c) => `${TITLE}: ${c}.`).join(' ')} Tap Live in Settings to resume once you have looked.`,
  dedupeKey: `temp-cleanup-stop:${itemId}`, url: WAITING_URL,
});

/** The pass's item moves: settle every open stop item once no cause stands; raise one while causes stand and none is
 *  open (an open item stands for the whole episode, whatever cause joins it); nothing while the causes are unmeasured. */
export function collectNewClassMoves(causes: readonly string[] | null, open: readonly number[]):
  { readonly settle: readonly number[]; readonly raise: boolean } {
  if (causes === null) return { settle: [], raise: false };
  if (causes.length === 0) return { settle: open, raise: false };
  return { settle: [], raise: open.length === 0 };
}

/** The note an open item settles with. */
export const COLLECT_NEW_CLASS_SETTLED = 'Temp-root cleanup is back on the relaxed rule: neither stop stands.';
