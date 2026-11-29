// The request record's follow-on deciders (Overlord W2 done tests B, Task B2; plan
// docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md §7, Tables 5 and 6, DT11). After a move, the move writer asks
// `followOnCandidates` which rows to look at, `followOnAdmit` whether the cascade may go on, and `parentMove` or
// `dependencyMove` what each looked-at row's server move is. The writer then plans and applies each move through the one move
// writer, as actor `server`, under a savepoint (the step itself is the store's, done tests B's second stage).
//
// Ring: L1, context C5 Coordination. Pure: no clock, no I/O, no SQL. Each decider is first match and total. A move is proposed
// only from a state its row of `REQUEST_TRANSITIONS` leaves, so a pass over a row the table cannot move proposes nothing
// (slug `follow-on-moves-only-from-their-rows`), and "answered since it entered `needs-you`" is the request record's one rule,
// `overlordRequests.ts#answeredSinceNeedsYou`, handed in as a word by the reader, never re-derived here.
import {
  isTerminalRequestState, requestTransition, type RequestState,
} from '../../../shared/overlordRequests.js';

/** At most this many follow-on moves in one cascade (DT11): a planted cycle of parents stops here and is logged. */
export const FOLLOW_ON_CAP = 16;

const FOLLOW_ON_ASK_MAP = { parent: true, dependency: true, dependents: true } as const;
/** What the writer asks of a looked-at row: its parent move, its own dependency, or the dependencies of the rows blocked on it. */
export type FollowOnAsk = keyof typeof FOLLOW_ON_ASK_MAP;
export const FOLLOW_ON_ASKS = Object.keys(FOLLOW_ON_ASK_MAP) as FollowOnAsk[];

/** The rows a move makes worth looking at, in the order the writer walks them: the moved row's parent; the moved row itself when
 *  it is a parent, or when it entered `blocked`; and the rows blocked on it when it ended (DT11). */
export function followOnCandidates(moved: {
  readonly id: number; readonly to: RequestState; readonly parentRequestId: number | null; readonly isParent: boolean;
}): readonly { readonly id: number; readonly ask: FollowOnAsk }[] {
  const out: { id: number; ask: FollowOnAsk }[] = [];
  if (moved.parentRequestId !== null) out.push({ id: moved.parentRequestId, ask: 'parent' });
  if (moved.isParent) out.push({ id: moved.id, ask: 'parent' });
  if (moved.to === 'blocked') out.push({ id: moved.id, ask: 'dependency' });
  if (isTerminalRequestState(moved.to)) out.push({ id: moved.id, ask: 'dependents' });
  return out;
}

const FOLLOW_ON_ADMIT_MAP = { go: true, seen: true, capped: true } as const;
export type FollowOnAdmit = keyof typeof FOLLOW_ON_ADMIT_MAP;
export const FOLLOW_ON_ADMITS = Object.keys(FOLLOW_ON_ADMIT_MAP) as FollowOnAdmit[];

/** Whether the cascade looks at one more candidate: `capped` once it has made `FOLLOW_ON_CAP` moves (read first, so the log names
 *  the cap), `seen` for a candidate it already looked at, else `go`. */
export function followOnAdmit(s: { readonly moves: number; readonly seen: boolean }): FollowOnAdmit {
  if (s.moves >= FOLLOW_ON_CAP) return 'capped';
  if (s.seen) return 'seen';
  return 'go';
}

// ------------------------------------------------------------------------------------------------------------------ a parent

/** What the parent's move reads. `answered` is `answeredSinceNeedsYou` over its moves; `answeredAt` the time of the operator's
 *  latest answer on it, null when none; each child's `endedAt` its close time, null while open or unread. */
export interface ParentFacts {
  readonly state: RequestState; readonly takenFrom: RequestState | null;
  readonly answered: boolean; readonly answeredAt: number | null;
  readonly children: readonly { readonly state: RequestState; readonly endedAt: number | null; readonly routed: boolean }[];
}
export type ParentMove =
  | { readonly move: 'needs-you'; readonly reason: 'child-ended' }
  | { readonly move: 'close-parent' | 'start-parent' | 'resume-parent'; readonly reason: null };

type Child = ParentFacts['children'][number];
const endedBadly = (s: RequestState): boolean => s === 'failed' || s === 'dropped';
const leaves = (move: 'needs-you', s: RequestState): boolean => requestTransition(move).from.includes(s);

/** Table 5, first match. A child counts unless it ended other than `done` before the operator's latest answer on the parent, so
 *  an answer settles the children that ended before it; a child with no close time counts (it cannot be shown to be settled). */
export function parentMove(p: ParentFacts): ParentMove | null {
  if (isTerminalRequestState(p.state) || p.takenFrom !== null) return null;
  const counts = (c: Child): boolean =>
    !(endedBadly(c.state) && c.endedAt !== null && p.answeredAt !== null && c.endedAt < p.answeredAt);
  const counting = p.children.filter(counts);
  if (counting.some((c) => endedBadly(c.state)) && leaves('needs-you', p.state)) return { move: 'needs-you', reason: 'child-ended' };
  const answeredNeedsYou = p.state === 'needs-you' && p.answered;
  if (counting.length > 0 && counting.every((c) => c.state === 'done') && (p.state === 'in-progress' || answeredNeedsYou)) {
    return { move: 'close-parent', reason: null };
  }
  if (p.state === 'received' && p.children.some((c) => c.routed)) return { move: 'start-parent', reason: null };
  if (answeredNeedsYou && counting.some((c) => !isTerminalRequestState(c.state))) return { move: 'resume-parent', reason: null };
  return null;
}

// -------------------------------------------------------------------------------------------------------------- a dependency

/** What `dependsOn` names, as the reader read it: the request's state, the programme's stored state with whether it is still
 *  live (not ended) and how many runs it has open, no such row, or a read that failed. Absent and unreadable stay two words. */
export type DependencyTarget =
  | { readonly kind: 'request'; readonly state: RequestState }
  | { readonly kind: 'programme'; readonly state: string; readonly live: boolean; readonly openRuns: number }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable' };
export type DependencyMove =
  | { readonly move: 'unblock'; readonly reason: null }
  | { readonly move: 'needs-you'; readonly reason: 'dependency-ended' };

const ENDED: DependencyMove = { move: 'needs-you', reason: 'dependency-ended' };
const UNBLOCK: DependencyMove = { move: 'unblock', reason: null };

/** Which kind of row a `dependsOn` value names, or null for a value of neither form. */
const dependsOnKind = (v: string): 'request' | 'programme' | null =>
  /^request:./.test(v) ? 'request' : /^programme:./.test(v) ? 'programme' : null;

/** Table 6, first match, for a request in `blocked`. A failed read moves nothing (the next pass measures again), nor does a
 *  target with no row (a request or programme that does not exist: the follow-up notices a request that stops moving), and a target
 *  whose kind is not the one `dependsOn` names moves nothing (slug `dependency-kind-must-match`). "Programme done" is the durable
 *  end, its plan ended with no open run, never the state column alone (F9): any open run, or a live plan, holds. */
export function dependencyMove(d: { readonly dependsOn: string; readonly target: DependencyTarget }): DependencyMove | null {
  const t = d.target;
  if (t.kind === 'unreadable' || t.kind === 'absent') return null;
  if (dependsOnKind(d.dependsOn) !== t.kind) return null;
  if (t.kind === 'request') {
    if (t.state === 'done') return UNBLOCK;
    if (endedBadly(t.state)) return ENDED;
    return null;
  }
  if (t.live || t.openRuns !== 0) return null;
  if (t.state === 'done') return UNBLOCK;
  if (t.state === 'abandoned') return ENDED;
  return null;
}
