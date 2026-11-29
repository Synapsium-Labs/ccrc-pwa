// The follow-up's deciders (context C5 Coordination, L1; Overlord W2 follow-up plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-follow-up.md`, Task 2, spec §5.4). Pure: no node:* import, no fs, no SQL and
// no clock; the pass's wall time and the boot's are always arguments. The lane (L4) gathers the facts, asks `followUpStreak` and
// then `followUpDue`, and acts on what they answer through the request store's one bookkeeping writer and its move writer; it
// compares no request state itself.
//
// FIRST MATCH, TOTAL. `followUpDue` reads Table 3 row by row. An unmeasured owner input is skipped and named in the follow-up's
// `skipped`, never read as false; an unmeasured ladder holds (F13), never read as a rung, and parks only after its bound.
import type { Rung } from '../../../shared/overlord-ladder.js';
import {
  FOLLOW_UP_BOOT_GRACE_MS, FOLLOW_UP_BOOT_STEP_MS, FOLLOW_UP_RUNG_HOLD_PASSES, FOLLOW_UP_SILENT_LIMIT, REQUEST_NEWS_EVERY_MS,
  REQUEST_NEXT_MOVE_MS, UNCLOCKED_REQUEST_STATES, isFollowUpReason, isTerminalRequestState,
  type FollowUpReason, type RequestMoveReason, type RequestState,
} from '../../../shared/overlordRequests.js';

/** One input as the gatherer read it: a value, or why it could not be read. Never folded into a value. */
export type FollowUpRead<T> = { readonly kind: 'measured'; readonly value: T } | { readonly kind: 'unmeasured'; readonly why: string };
/** One run linked to the request (request ids A's reader): whether it is open, and its newest act by the store's act rule. */
export interface FollowUpLinkedRun { readonly open: boolean; readonly lastActAt: number | null }

/** What `followUpDue` reads of one request, its owner and the ladder (§5.4's inputs). */
export interface FollowUpFacts {
  readonly state: RequestState; readonly followUpAt: number | null; readonly nudges: number;
  /** The Overlord's effective rung, read once per pass. */
  readonly rung: FollowUpRead<Rung>;
  /** When an unreadable ladder first held this request (FU7); null when no hold stands. */
  readonly rungUnmeasuredSince: number | null;
  /** The lane row's cadence: the hold's bound is `FOLLOW_UP_RUNG_HOLD_PASSES` of it. */
  readonly laneCadenceMs: number;
  readonly coordinatorDead: FollowUpRead<boolean>;
  /** One stall rung recorded twice for a linked run since the streak's movement mark. */
  readonly stallRepeated: FollowUpRead<boolean>;
  readonly linkedRuns: FollowUpRead<readonly FollowUpLinkedRun[]>;
}
/** The owner inputs a follow-up can skip, in the order `followUpDue` reads them. */
export type FollowUpInput = 'coordinatorDead' | 'stallRepeated' | 'linkedRuns';
/** The move reasons the arm itself gives a move to `needs-you` (L0's `REQUEST_MOVE_REASON_MAP` rows). */
export type FollowUpMoveReason = Extract<RequestMoveReason, 'two-silent-nudges' | 'due-unarmed'>;
/** What a due request gets. `none`: not due, or nothing clocks it. `hold`: the ladder is unreadable and its bound not reached;
 *  `stampSince` is the stamp to set, or null to keep the one that stands. */
export type FollowUpAction =
  | { readonly kind: 'none' }
  | { readonly kind: 'hold'; readonly stampSince: number | null }
  | { readonly kind: 'follow-up'; readonly reason: FollowUpReason; readonly skipped: readonly FollowUpInput[] }
  | { readonly kind: 'needs-you'; readonly reason: FollowUpMoveReason; readonly evidence: string };

/** The action kinds, as a declared list (the coordination directory's kebab-token census admits them through `isFollowUpKebab`). */
const FOLLOW_UP_ACTION_KIND_MAP: Record<FollowUpAction['kind'], true> = { none: true, hold: true, 'follow-up': true, 'needs-you': true };

const isClocked = (s: RequestState): boolean => !UNCLOCKED_REQUEST_STATES.includes(s) && !isTerminalRequestState(s);

/** The clock a follow-up, news or movement at `from` sets (FU5): an hour for a request waiting on its next move, a day for one in
 *  progress, and no clock for an unclocked or terminal state. */
export function nextFollowUpAt(state: RequestState, from: number): number | null {
  if (!isClocked(state)) return null;
  if (state === 'in-progress') return from + REQUEST_NEWS_EVERY_MS;
  return from + REQUEST_NEXT_MOVE_MS;
}

const followUp = (reason: FollowUpReason, skipped: readonly FollowUpInput[]): FollowUpAction =>
  ({ kind: 'follow-up', reason, skipped: [...skipped] });
const needsYou = (reason: FollowUpMoveReason, evidence: string): FollowUpAction => ({ kind: 'needs-you', reason, evidence });

/** An open linked run is quiet when it never acted, or its newest act is older than the state's interval (row 11). */
function runQuiet(state: RequestState, run: FollowUpLinkedRun, now: number): boolean {
  if (!run.open) return false;
  if (run.lastActAt === null) return true;
  const quietFrom = nextFollowUpAt(state, run.lastActAt);
  return quietFrom !== null && quietFrom < now;
}

/** Table 3: what a request gets at `now`, first match. */
export function followUpDue(f: FollowUpFacts, now: number): FollowUpAction {
  if (!isClocked(f.state) || f.followUpAt === null) return { kind: 'none' };
  if (now < f.followUpAt) return { kind: 'none' };
  if (f.rung.kind === 'unmeasured') {
    if (f.rungUnmeasuredSince === null) return { kind: 'hold', stampSince: now };
    if (now - f.rungUnmeasuredSince < FOLLOW_UP_RUNG_HOLD_PASSES * f.laneCadenceMs) return { kind: 'hold', stampSince: null };
    return needsYou('due-unarmed', 'rung: unmeasured');
  }
  if (f.rung.value === 'chat' || f.rung.value === 'off') return needsYou('due-unarmed', `rung: ${f.rung.value}`);
  if (f.nudges >= FOLLOW_UP_SILENT_LIMIT) return needsYou('two-silent-nudges', `nudges: ${f.nudges}`);
  if (f.state === 'received' || f.state === 'declined') return followUp('not-routed', []);
  const skipped: FollowUpInput[] = [];
  if (f.coordinatorDead.kind === 'unmeasured') skipped.push('coordinatorDead');
  else if (f.coordinatorDead.value) return followUp('coordinator-dead', skipped);
  if (f.stallRepeated.kind === 'unmeasured') skipped.push('stallRepeated');
  else if (f.stallRepeated.value) return followUp('stall-repeated', skipped);
  if (f.state === 'routed') return followUp('no-ack', skipped);
  if (f.linkedRuns.kind === 'unmeasured') return followUp('no-news', [...skipped, 'linkedRuns']);
  const runs = f.linkedRuns.value;
  if (runs.some((r) => runQuiet(f.state, r, now))) return followUp('run-quiet', skipped);
  if (f.state === 'in-progress' && runs.length === 0) return followUp('no-linked-work', skipped);
  return followUp('no-news', skipped);
}

/** News pushes the clock at most this many times without movement (§5.4: "News resets the clock at most twice"). */
const NEWS_RESET_LIMIT = 2;

/** What `followUpStreak` reads of one request (FU6). `movement` is the latest state- or owner-changing move or linked run act. */
export interface StreakFacts {
  readonly state: RequestState; readonly followUpAt: number | null; readonly movedAt: number | null;
  readonly movement: FollowUpRead<number | null>; readonly newsAt: number | null; readonly newsSeenAt: number | null;
  readonly newsResets: number;
}
/** The streak's stamps after this pass; `nudgesReset` asks the writer to set `nudges` to 0. */
export interface StreakStamps {
  readonly nudgesReset: boolean; readonly movedAt: number | null; readonly newsSeenAt: number | null;
  readonly newsResets: number; readonly followUpAt: number | null;
}

/** The clock pushed to `to`, never pulled in; no clock is invented where none stands or none is due. */
const pushed = (clock: number | null, to: number | null): number | null =>
  (clock === null || to === null ? clock : Math.max(clock, to));

/** FU6: movement later than the mark resets the streak and pushes the clock; news later than the last seen pushes it while fewer
 *  than two news have, and only marks it seen after. An unmeasured movement resets nothing. */
export function followUpStreak(f: StreakFacts): StreakStamps {
  let { movedAt, newsSeenAt, newsResets, followUpAt } = f;
  let nudgesReset = false;
  const moved = f.movement.kind === 'measured' ? f.movement.value : null;
  if (moved !== null && (movedAt === null || moved > movedAt)) {
    nudgesReset = true;
    newsResets = 0;
    movedAt = moved;
    followUpAt = pushed(followUpAt, nextFollowUpAt(f.state, moved));
  }
  if (f.newsAt !== null && (newsSeenAt === null || f.newsAt > newsSeenAt)) {
    newsSeenAt = f.newsAt;
    if (newsResets < NEWS_RESET_LIMIT) {
      newsResets += 1;
      followUpAt = pushed(followUpAt, nextFollowUpAt(f.state, f.newsAt));
    }
  }
  return { nudgesReset, movedAt, newsSeenAt, newsResets, followUpAt };
}

/** The unreadable ladder's stamp a pass starts from (FU7; review 4305 F4, F6): null when the rung is measured (a measured pass
 *  clears it) or when movement reset the streak in this pass (a new streak counts its own unreadable passes); otherwise the stamp
 *  as stored. A parked request is not gathered, so its stamp stays until it is clocked again and moves. */
export function rungStampFrom(f: { readonly rung: FollowUpRead<Rung>; readonly stamp: number | null; readonly streakReset: boolean }):
  number | null {
  return f.rung.kind === 'measured' || f.streakReset ? null : f.stamp;
}

/** FU9: after a server gap, every follow-up that came due by the boot is re-timed, the `i`-th by time then id at the grace plus
 *  `i` steps; one not yet due keeps its time and is not in the answer. */
export function spreadAfterBoot(rows: readonly { readonly id: number; readonly followUpAt: number }[], bootAt: number):
  readonly { readonly id: number; readonly followUpAt: number }[] {
  const due = rows.filter((r) => r.followUpAt <= bootAt);
  const ordered = [...due].sort((a, b) => a.followUpAt - b.followUpAt || a.id - b.id);
  return ordered.map((r, i) => ({ id: r.id, followUpAt: bootAt + FOLLOW_UP_BOOT_GRACE_MS + i * FOLLOW_UP_BOOT_STEP_MS }));
}

/** The coordination directory's kebab-token census admits this file's words through here: the action kinds and L0's follow-up
 *  reasons. The states and the two move reasons are the request record's, admitted by its own guard. */
export const isFollowUpKebab = (word: string): boolean => Object.hasOwn(FOLLOW_UP_ACTION_KIND_MAP, word) || isFollowUpReason(word);
