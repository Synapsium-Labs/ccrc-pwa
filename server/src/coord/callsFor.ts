// "Calls made for you" (Overlord spec §6, "Overlord answers are not also coordinator calls"; Table 11.1c's `callsFor` row; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-reads.md` AR9 to AR11, Table 3, Task A3). Ring L1, context C6: the one
// decider of which coordinator calls and which Overlord answers the operator's lists hold, in what order and for how long.
// Pure: each caller reads the two lists through their own stores (`coordCallsStore.ts`, `overlordActsStore.ts`, both L3) and
// hands them here, so membership, order and window are decided in one place.
//
// THE OVERLORD'S ANSWERS KEEP FIELDS OF THEIR OWN (AR10). A call view's `id` is a `coordinator_calls` id, and the console's
// Seen posts it to `POST /api/calls/:id/seen`; an older console handed an act in that list would mark the coordinator call
// with the act's number Seen. So the answers ride `overlordCalls` and `overlordCallsCleared`, never `calls`. They are empty in
// W2: no answer door ships before W3.
//
// AN UNREAD ACT LIST IS ABSENT, NOT EMPTY. A caller whose act read failed passes `unmeasured`, and the Overlord's fields are
// then left off the answer ("this server could not read them"), never `[]`, which reads as "none". So does a caller on the
// coordinator's arm (`withheld`): the run record answers the box token too, and a coordinator's read carries no act words, as
// the goals read keeps its own calls for the same reason (AR9).
//
// The digest's view (Table 3's third row) is PR B's.
import type { CallView } from '../../../shared/api.js';
import { CLEARED_WINDOW_MS } from '../../../shared/ledgers.js';
import type { OverlordCallView } from '../../../shared/overlordActs.js';
import { CALL_SEEN_WINDOW_MS, callClearedAt, callIsForOperator, callViewOf, clearedCallViewOf, type CallRow } from './coordCalls.js';
import { actCallClearedAt, actIsCallForOperator, overlordCallViewOf, type ActRow } from './overlordActViews.js';

/** The acts a caller read, or why it has none to hand over: `unmeasured`, its read failed; `withheld`, it read none because
 *  the request came on the coordinator's arm (`overlordActViews.ts#actReadArm`), which carries no act words (AR5, AR9). The
 *  Overlord's fields are absent in both cases, and each caller says which it meant. */
export type ActsIn = readonly ActRow[] | 'unmeasured' | 'withheld';
/** A store read's answer as `callsFor` takes it: the rows, or `unmeasured` (the why stays with the caller). */
export const actsInOf = (r: { readonly kind: 'measured'; readonly value: readonly ActRow[] } | { readonly kind: 'unmeasured' }): ActsIn =>
  r.kind === 'measured' ? r.value : 'unmeasured';

/** The coordinator calls' half of the operator's group, as rows: the open big calls (`callIsForOperator`), newest first, and
 *  those that left it inside the cleared window (`callClearedAt`), newest clear first. `calls` is every big call, in any order. */
export function operatorCallRows(calls: readonly CallRow[], now: number): { readonly open: CallRow[]; readonly cleared: CallRow[] } {
  const newest = [...calls].sort((a, b) => b.at - a.at || b.id - a.id);
  const open = newest.filter((r) => callIsForOperator(r, now));
  const cleared = newest
    .map((r) => ({ r, at: callClearedAt(r, now) }))
    .filter((x): x is { r: CallRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS)
    .sort((a, b) => b.at - a.at || b.r.id - a.r.id)
    .map((x) => x.r);
  return { open, cleared };
}

/** How far back the operator's group can reach (AR11): an answer older than the Seen window plus the cleared window can be in
 *  neither list, so the caller's act read starts here. */
export const operatorActsSince = (now: number): number => now - CALL_SEEN_WINDOW_MS - CLEARED_WINDOW_MS;

/** Waiting on you's four lists. */
export interface OperatorCalls {
  readonly calls: CallView[]; readonly callsCleared: CallView[];
  readonly overlordCalls?: OverlordCallView[]; readonly overlordCallsCleared?: OverlordCallView[];
}
/** The run page's two lists. */
export interface RunCalls { readonly calls: CallView[]; readonly overlordCalls?: OverlordCallView[] }

export function callsFor(view: { readonly view: 'operator' }, calls: readonly CallRow[], acts: ActsIn, now: number): OperatorCalls;
export function callsFor(view: { readonly view: 'run'; readonly runId: number }, calls: readonly CallRow[], acts: ActsIn, now: number): RunCalls;
/** Table 3: `operator` is Waiting on you (open and cleared, newest first); `run` is every call naming the run and every answer
 *  whose targets name it, oldest first. */
export function callsFor(view: { readonly view: 'operator' } | { readonly view: 'run'; readonly runId: number },
  calls: readonly CallRow[], acts: ActsIn, now: number): OperatorCalls | RunCalls {
  if (view.view === 'run') {
    const mine = calls.filter((c) => c.runId === view.runId).sort((a, b) => a.at - b.at || a.id - b.id);
    const named = typeof acts === 'string' ? null : acts
      .filter((a) => a.targets.some((t) => t.kind === 'run' && t.id === String(view.runId)))
      .sort((a, b) => a.at - b.at || a.id - b.id);
    return { calls: mine.map(callViewOf), ...(named === null ? {} : { overlordCalls: named.map((a) => overlordCallViewOf(a)) }) };
  }
  const { open, cleared } = operatorCallRows(calls.filter((c) => c.class === 'big'), now);
  const base = { calls: open.map(callViewOf), callsCleared: cleared.map((r) => clearedCallViewOf(r, now)) };
  if (typeof acts === 'string') return base;
  const newest = [...acts].sort((a, b) => b.at - a.at || b.id - a.id);
  const actsOpen = newest.filter((a) => actIsCallForOperator(a, now));
  const actsCleared = newest
    .map((a) => ({ a, at: actCallClearedAt(a, now) }))
    .filter((x): x is { a: ActRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS)
    .sort((x, y) => y.at - x.at || y.a.id - x.a.id);
  return {
    ...base,
    overlordCalls: actsOpen.map((a) => overlordCallViewOf(a)),
    overlordCallsCleared: actsCleared.map((x) => overlordCallViewOf(x.a, x.at)),
  };
}
