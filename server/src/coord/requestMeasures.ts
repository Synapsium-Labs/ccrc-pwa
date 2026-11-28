// The request measures (Overlord W2 done tests B, Task B5; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md
// §8, the spec's M5 and M20): from a request's move rows, the time to its first read-back and the share closed `done` (M5), and
// the `done-unverified` share, the declines and the server's own moves to `needs-you` by reason (M20). The store's read hands it
// the moves; the board's W2 parts and the digest read the answer. It adds no route.
//
// Ring: L1, context C5 Coordination. PURE: no clock (`now` is the caller's), no I/O, no SQL. It imports `shared/` and
// `../perf/stats.ts` (K) only, and reads moves by id, never trusting their order. An empty sample answers `no-data`, never 0,
// and "reopened" answers `unmeasured`: nothing records which request a new one reopens (§9, slug `reopened-has-no-link`).
import type { RequestState } from '../../../shared/overlordRequests.js';
import { percentile } from '../perf/stats.js';

/** The measures' window, a week back from `now`, both edges included (the plan names no window; M20 reads within seven days,
 *  slug `measures-window-is-seven-days`). */
export const REQUEST_MEASURES_WINDOW_MS = 7 * 24 * 3_600_000;

/** One move row as the measures read it: the stored words, carried as they are. */
export interface MeasureMove {
  readonly id: number; readonly requestId: number; readonly move: string; readonly actorKind: string;
  readonly toState: string; readonly reason: string | null; readonly at: number;
}
export type Quantiles = { kind: 'measured'; medianMs: number; p85Ms: number; samples: number } | { kind: 'no-data' };
export type Share = { kind: 'measured'; share: number; count: number; of: number } | { kind: 'no-data' };
export interface RequestMeasures {
  from: number; to: number;
  m5: { readBack: Quantiles; awaitingReadBack: number; doneShare: Share };
  m20: {
    unverifiedShare: Share; declines: number;
    serverNeedsYou: { byReason: Readonly<Record<string, number>>; unreasoned: number };
    reopened: { kind: 'unmeasured'; why: 'no-reopen-link' };
  };
}

/** The moves that answer the relay: both are `ccrc-api request ack` (F18). */
const READ_BACK_MOVES: readonly string[] = ['acknowledge', 'counter'];
/** The states a request's first ending can reach; a later `confirm` of an unverified close never counts it again. */
const ENDING_STATES: readonly RequestState[] = ['done', 'done-unverified', 'failed', 'dropped'];

/** The measures' own words: an empty sample, and why "reopened" cannot be measured. A figure's `kind` or `why`, never a
 *  refusal: the coordination directory's kebab-token census admits them here. */
const REQUEST_MEASURES_WORD_MAP = { 'no-data': true, 'no-reopen-link': true } as const;
export const isRequestMeasuresKebab = (word: string): boolean => Object.hasOwn(REQUEST_MEASURES_WORD_MAP, word);

const shareOf = (count: number, of: number): Share => (of === 0 ? { kind: 'no-data' } : { kind: 'measured', share: count / of, count, of });

/** M5 and M20 over the moves, in the window `[now - REQUEST_MEASURES_WINDOW_MS, now]`. A request counts toward the read-back when
 *  its first `route` is in the window, and toward the shares when its first ending is. */
export function requestMeasures(moves: readonly MeasureMove[], now: number): RequestMeasures {
  const from = now - REQUEST_MEASURES_WINDOW_MS;
  const inWindow = (at: number): boolean => at >= from && at <= now;
  const byRequest = new Map<number, MeasureMove[]>();
  for (const m of [...moves].sort((a, b) => a.id - b.id)) {
    const list = byRequest.get(m.requestId) ?? [];
    list.push(m);
    byRequest.set(m.requestId, list);
  }
  const samples: number[] = [];
  let awaiting = 0;
  let endings = 0;
  let done = 0;
  let unverified = 0;
  for (const list of byRequest.values()) {
    const routeAt = list.findIndex((m) => m.move === 'route');
    const route = list[routeAt];
    if (route !== undefined && inWindow(route.at)) {
      const back = list.slice(routeAt + 1).find((m) => READ_BACK_MOVES.includes(m.move));
      if (back === undefined) awaiting += 1;
      else samples.push(Math.max(0, back.at - route.at));
    }
    const ending = list.find((m) => (ENDING_STATES as readonly string[]).includes(m.toState));
    if (ending !== undefined && inWindow(ending.at)) {
      endings += 1;
      if (ending.toState === 'done') done += 1;
      if (ending.toState === 'done-unverified') unverified += 1;
    }
  }
  const windowed = moves.filter((m) => inWindow(m.at));
  const byReason: Record<string, number> = {};
  let unreasoned = 0;
  for (const m of windowed) {
    if (m.move !== 'needs-you' || m.actorKind !== 'server') continue;
    if (m.reason === null) unreasoned += 1;
    else byReason[m.reason] = (Object.hasOwn(byReason, m.reason) ? byReason[m.reason]! : 0) + 1;   // a stored word, never a prototype key
  }
  const readBack: Quantiles = samples.length === 0 ? { kind: 'no-data' }
    : { kind: 'measured', medianMs: percentile(samples, 50), p85Ms: percentile(samples, 85), samples: samples.length };
  return {
    from, to: now,
    m5: { readBack, awaitingReadBack: awaiting, doneShare: shareOf(done, endings) },
    m20: {
      unverifiedShare: shareOf(unverified, endings), declines: windowed.filter((m) => m.move === 'decline').length,
      serverNeedsYou: { byReason, unreasoned }, reopened: { kind: 'unmeasured', why: 'no-reopen-link' },
    },
  };
}
