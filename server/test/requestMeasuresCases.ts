// The request measures' cases (Overlord W2 done tests B, Task B5; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-done-tests.md §8 "The measures" and Task B5, spec rows M5 and M20), written once as suite cases over a module:
// `request-measures.test.ts` runs them against the real `server/src/coord/requestMeasures.ts`, and `sim/doneTestSets.ts`
// runs them against each named mutant. Every expected number is spelled out here, never read from the code the cases judge.
//
// What the table says, as these cases read it:
//  - The window is [NOW - 7 days, NOW], both edges in; `from` and `to` are those edges.
//  - Moves are read per request in `id` order, whatever order they arrive in.
//  - M5 read-back: a request's first `route` move (lowest id), counted only when its `at` is in the window; its read-back is
//    the first later move (higher id) that is `acknowledge` or `counter`; the sample is max(0, readBack.at - route.at); a
//    routed request with no read-back adds one to `awaitingReadBack`. Median is the nearest-rank 50th percentile and `p85Ms`
//    the nearest-rank 85th: sort ascending, rank = ceil(p/100 * n) clamped to [1, n].
//  - Closings: a request's first ending is its lowest-id move whose `toState` is done, done-unverified, failed or dropped;
//    it counts when its `at` is in the window. `doneShare` = done endings / endings, `unverifiedShare` = done-unverified
//    endings / endings. A later `confirm` never re-counts a request.
//  - M20: declines are `decline` moves in the window; server `needs-you` moves in the window are counted by reason, a null
//    reason in `unreasoned`; reopened is always unmeasured, `no-reopen-link`.
import { expect } from 'vitest';
import type { MeasureMove } from '../src/coord/requestMeasures.js';
import type { SuiteCase } from './sim/mutate.js';

export type MeasuresDeciders = typeof import('../src/coord/requestMeasures.js');

/** A fixed wall millisecond for "now". */
export const NOW = 1_800_000_000_000;
/** Seven days in milliseconds, written out (never the decider's constant). */
export const WEEK = 604_800_000;
/** The window's open edge. */
export const FROM = NOW - WEEK;

interface MoveOpts {
  readonly toState?: string;
  readonly actorKind?: string;
  readonly reason?: string | null;
}

/** One move row: `toState` defaults to a non-ending `open`, the actor to `operator`, the reason to none. */
const mv = (id: number, requestId: number, move: string, at: number, o: MoveOpts = {}): MeasureMove => ({
  id,
  requestId,
  move,
  actorKind: o.actorKind ?? 'operator',
  toState: o.toState ?? 'open',
  reason: o.reason ?? null,
  at,
});

const NO_DATA = { kind: 'no-data' } as const;
const UNREOPENED = { kind: 'unmeasured', why: 'no-reopen-link' } as const;

/** The answer for a window with nothing counted: every part empty. */
const EMPTY = {
  from: FROM,
  to: NOW,
  m5: { readBack: NO_DATA, awaitingReadBack: 0, doneShare: NO_DATA },
  m20: { unverifiedShare: NO_DATA, declines: 0, serverNeedsYou: { byReason: {}, unreasoned: 0 }, reopened: UNREOPENED },
};

/** One request routed at `at` and read back `gap` ms later by `how`: ids start at `id`. */
const routedThenRead = (req: number, id: number, at: number, gap: number, how: 'acknowledge' | 'counter'): MeasureMove[] => [
  mv(id, req, 'route', at),
  mv(id + 1, req, how, at + gap),
];

/** A deterministic shuffle: evens first, then odds, then the lot reversed. */
const shuffled = (xs: readonly MeasureMove[]): MeasureMove[] => {
  const evens = xs.filter((_, i) => i % 2 === 0);
  const odds = xs.filter((_, i) => i % 2 === 1);
  return [...evens, ...odds].reverse();
};

/** Ten requests routed inside the window, read back after these gaps (ms), by ack or counter. Sorted: 1000 .. 10000. */
const TEN: readonly (readonly [number, 'acknowledge' | 'counter'])[] = [
  [7000, 'acknowledge'],
  [1000, 'counter'],
  [4000, 'acknowledge'],
  [10000, 'counter'],
  [2000, 'acknowledge'],
  [6000, 'acknowledge'],
  [3000, 'counter'],
  [9000, 'acknowledge'],
  [5000, 'acknowledge'],
  [8000, 'counter'],
];

const tenMoves = (): MeasureMove[] =>
  TEN.flatMap(([gap, how], i) => routedThenRead(i + 1, 10 * (i + 1), NOW - 3_000_000 + i * 1000, gap, how));

/** A request with one ending move at `at` by `move`, reaching `toState`. */
const ending = (req: number, id: number, move: string, toState: string, at: number): MeasureMove => mv(id, req, move, at, { toState });

export function requestMeasuresCases(m: Pick<MeasuresDeciders, 'requestMeasures'>): Record<string, SuiteCase> {
  const run = m.requestMeasures;
  return {
    'M5: median and 85th percentile of ten read-back gaps (acknowledge and counter alike)': () => {
      // Ten samples 1000..10000: median rank ceil(5) = 5 -> 5000; p85 rank ceil(8.5) = 9 -> 9000.
      const r = run(tenMoves(), NOW);
      expect(r.m5.readBack).toEqual({ kind: 'measured', medianMs: 5000, p85Ms: 9000, samples: 10 });
      expect(r.m5.awaitingReadBack).toBe(0);
    },
    'M5: seven samples put the median at rank 4 and the 85th at rank 6': () => {
      // 1000..7000: median rank ceil(3.5) = 4 -> 4000; p85 rank ceil(5.95) = 6 -> 6000.
      const gaps = [5000, 2000, 7000, 1000, 4000, 6000, 3000];
      const moves = gaps.flatMap((g, i) => routedThenRead(i + 1, 10 * (i + 1), NOW - 1_000_000 + i * 100, g, 'acknowledge'));
      expect(run(moves, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 4000, p85Ms: 6000, samples: 7 });
    },
    'M5: one sample is both the median and the 85th; two samples give ranks 1 and 2': () => {
      const one = routedThenRead(1, 1, NOW - 5000, 1234, 'acknowledge');
      expect(run(one, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 1234, p85Ms: 1234, samples: 1 });
      // Two samples 100 and 900: median rank ceil(1) = 1 -> 100; p85 rank ceil(1.7) = 2 -> 900.
      const two = [...routedThenRead(1, 1, NOW - 5000, 900, 'counter'), ...routedThenRead(2, 3, NOW - 4000, 100, 'acknowledge')];
      expect(run(two, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 100, p85Ms: 900, samples: 2 });
    },
    'M5: a counter is a read-back (a request answered only by a counter has its sample)': () => {
      const r = run(routedThenRead(1, 1, NOW - 5000, 2500, 'counter'), NOW);
      expect(r.m5.readBack).toEqual({ kind: 'measured', medianMs: 2500, p85Ms: 2500, samples: 1 });
      expect(r.m5.awaitingReadBack).toBe(0);
    },
    'M5: the first read-back is the sample, not a later one, and other moves between are skipped': () => {
      const moves = [
        mv(1, 1, 'route', NOW - 50_000),
        mv(2, 1, 'relay', NOW - 49_000),
        mv(3, 1, 'acknowledge', NOW - 48_000),
        mv(4, 1, 'counter', NOW - 40_000),
        mv(5, 1, 'acknowledge', NOW - 30_000),
      ];
      expect(run(moves, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 2000, p85Ms: 2000, samples: 1 });
    },
    'M5: a request routed before the window does not count, read back or not': () => {
      const moves = [...routedThenRead(1, 1, FROM - 1, 500, 'acknowledge'), mv(3, 2, 'route', FROM - 1000)];
      const r = run(moves, NOW);
      expect(r.m5.readBack).toEqual({ kind: 'no-data' });
      expect(r.m5.awaitingReadBack).toBe(0);
    },
    'M5: a route exactly at the window opening counts, and one millisecond before it does not': () => {
      const inside = run(routedThenRead(1, 1, FROM, 500, 'acknowledge'), NOW);
      expect(inside.m5.readBack).toEqual({ kind: 'measured', medianMs: 500, p85Ms: 500, samples: 1 });
      const outside = run(routedThenRead(1, 1, FROM - 1, 500, 'acknowledge'), NOW);
      expect(outside.m5.readBack).toEqual({ kind: 'no-data' });
    },
    'M5: a route exactly at the window closing counts, and one millisecond after it does not': () => {
      expect(run([mv(1, 1, 'route', NOW)], NOW).m5.awaitingReadBack).toBe(1);
      expect(run([mv(1, 1, 'route', NOW + 1)], NOW).m5.awaitingReadBack).toBe(0);
    },
    'M5: the window edges are reported as from and to': () => {
      const r = run([], NOW);
      expect(r.from).toBe(1_799_395_200_000);
      expect(r.to).toBe(1_800_000_000_000);
    },
    'M5: an acknowledge before any route changes nothing (the sample runs from the route to the later read-back)': () => {
      const moves = [
        mv(1, 1, 'acknowledge', NOW - 90_000),
        mv(2, 1, 'route', NOW - 60_000),
        mv(3, 1, 'acknowledge', NOW - 57_000),
      ];
      const r = run(moves, NOW);
      expect(r.m5.readBack).toEqual({ kind: 'measured', medianMs: 3000, p85Ms: 3000, samples: 1 });
      expect(r.m5.awaitingReadBack).toBe(0);
    },
    'M5: an acknowledge before the only route leaves the request awaiting': () => {
      const moves = [mv(1, 1, 'acknowledge', NOW - 90_000), mv(2, 1, 'route', NOW - 60_000)];
      const r = run(moves, NOW);
      expect(r.m5.readBack).toEqual({ kind: 'no-data' });
      expect(r.m5.awaitingReadBack).toBe(1);
    },
    'M5: a second route changes nothing (the first route starts the clock)': () => {
      const moves = [
        mv(1, 1, 'route', NOW - 60_000),
        mv(2, 1, 'route', NOW - 55_000),
        mv(3, 1, 'acknowledge', NOW - 52_000),
      ];
      expect(run(moves, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 8000, p85Ms: 8000, samples: 1 });
    },
    'M5: a first route before the window is not rescued by a second route inside it': () => {
      const moves = [
        mv(1, 1, 'route', FROM - 10),
        mv(2, 1, 'route', FROM + 10),
        mv(3, 1, 'acknowledge', FROM + 20),
      ];
      const r = run(moves, NOW);
      expect(r.m5.readBack).toEqual({ kind: 'no-data' });
      expect(r.m5.awaitingReadBack).toBe(0);
    },
    'M5: a routed request with no read-back is counted awaiting and adds no sample': () => {
      const moves = [
        ...routedThenRead(1, 1, NOW - 9000, 4000, 'acknowledge'),
        mv(3, 2, 'route', NOW - 8000),
        mv(4, 3, 'route', NOW - 7000),
      ];
      const r = run(moves, NOW);
      expect(r.m5.awaitingReadBack).toBe(2);
      expect(r.m5.readBack).toEqual({ kind: 'measured', medianMs: 4000, p85Ms: 4000, samples: 1 });
    },
    'M5: a negative gap (a read-back stamped before its route) reads 0': () => {
      const moves = [mv(1, 1, 'route', NOW - 5000), mv(2, 1, 'acknowledge', NOW - 9000)];
      expect(run(moves, NOW).m5.readBack).toEqual({ kind: 'measured', medianMs: 0, p85Ms: 0, samples: 1 });
    },
    'M5: ids rule over times (a lower-id acknowledge stamped later is before the route, so it is no read-back)': () => {
      const moves = [mv(1, 1, 'acknowledge', NOW - 1000), mv(2, 1, 'route', NOW - 5000)];
      const r = run(moves, NOW);
      expect(r.m5.readBack).toEqual({ kind: 'no-data' });
      expect(r.m5.awaitingReadBack).toBe(1);
    },
    'empty window: no-data for the read-back and both shares, zero counts, reopened unmeasured': () => {
      expect(run([], NOW)).toEqual(EMPTY);
    },
    'a window holding only moves outside it answers the same as an empty one': () => {
      const moves = [
        ...routedThenRead(1, 1, FROM - 5000, 100, 'acknowledge'),
        ending(2, 3, 'close', 'done', FROM - 1),
        mv(4, 3, 'decline', FROM - 2),
        mv(5, 4, 'needs-you', NOW + 1, { actorKind: 'server', reason: 'child-ended' }),
      ];
      expect(run(moves, NOW)).toEqual(EMPTY);
    },
    'M5: the done share over closings (close, close-parent, close-unowned reach done; the rest do not)': () => {
      const moves = [
        ending(1, 1, 'close', 'done', NOW - 1000),
        ending(2, 2, 'close-parent', 'done', NOW - 2000),
        ending(3, 3, 'close-unowned', 'done', NOW - 3000),
        ending(4, 4, 'close-unverified', 'done-unverified', NOW - 4000),
        ending(5, 5, 'fail', 'failed', NOW - 5000),
        ending(6, 6, 'drop', 'dropped', NOW - 6000),
        ending(7, 7, 'withdraw', 'dropped', NOW - 7000),
      ];
      const r = run(moves, NOW);
      // Three of seven endings reach done; one of seven reaches done-unverified.
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 3 / 7, count: 3, of: 7 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 1 / 7, count: 1, of: 7 });
    },
    'M5: every ending counted done leaves the unverified share at zero of that many': () => {
      const moves = [ending(1, 1, 'close', 'done', NOW - 10), ending(2, 2, 'close', 'done', NOW - 20)];
      const r = run(moves, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 1, count: 2, of: 2 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 2 });
    },
    'M5: endings that all fail leave the done share at zero of that many': () => {
      const moves = [ending(1, 1, 'fail', 'failed', NOW - 10), ending(2, 2, 'drop', 'dropped', NOW - 20)];
      expect(run(moves, NOW).m5.doneShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 2 });
    },
    'M5: a request closed unverified then confirmed counts once, as unverified': () => {
      const moves = [
        mv(1, 1, 'route', NOW - 90_000),
        ending(1, 2, 'close-unverified', 'done-unverified', NOW - 50_000),
        ending(1, 3, 'confirm', 'done', NOW - 40_000),
        ending(2, 4, 'close', 'done', NOW - 30_000),
      ];
      const r = run(moves, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 0.5, count: 1, of: 2 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0.5, count: 1, of: 2 });
    },
    'M5: only the first ending counts (a request that failed and was later closed done is one failed ending)': () => {
      const moves = [ending(1, 1, 'fail', 'failed', NOW - 50_000), ending(1, 2, 'close', 'done', NOW - 40_000)];
      const r = run(moves, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 1 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 1 });
    },
    'M5: an ending before the window does not count, and a later confirm inside it does not bring it in': () => {
      const moves = [
        ending(1, 1, 'close-unverified', 'done-unverified', FROM - 5),
        ending(1, 2, 'confirm', 'done', FROM + 5),
        ending(2, 3, 'close', 'done', FROM + 10),
        ending(3, 4, 'fail', 'failed', FROM - 1),
      ];
      const r = run(moves, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 1, count: 1, of: 1 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 1 });
    },
    'M5: an ending exactly at either window edge counts; one millisecond outside does not': () => {
      const edges = [ending(1, 1, 'close', 'done', FROM), ending(2, 2, 'close-unverified', 'done-unverified', NOW)];
      const r = run(edges, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'measured', share: 0.5, count: 1, of: 2 });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0.5, count: 1, of: 2 });
      const out = [ending(1, 1, 'close', 'done', FROM - 1), ending(2, 2, 'close', 'done', NOW + 1)];
      expect(run(out, NOW).m5.doneShare).toEqual({ kind: 'no-data' });
    },
    'M5: moves that do not end a request (an open or answered state) are not closings': () => {
      const moves = [
        mv(1, 1, 'route', NOW - 100),
        mv(2, 1, 'acknowledge', NOW - 90, { toState: 'acknowledged' }),
        mv(3, 1, 'needs-you', NOW - 80, { toState: 'needs-you', actorKind: 'operator' }),
      ];
      const r = run(moves, NOW);
      expect(r.m5.doneShare).toEqual({ kind: 'no-data' });
      expect(r.m20.unverifiedShare).toEqual({ kind: 'no-data' });
    },
    'M20: the unverified share over closings of every kind': () => {
      const moves = [
        ending(1, 1, 'close-unverified', 'done-unverified', NOW - 10),
        ending(2, 2, 'close-unverified', 'done-unverified', NOW - 20),
        ending(3, 3, 'close', 'done', NOW - 30),
        ending(4, 4, 'fail', 'failed', NOW - 40),
      ];
      expect(run(moves, NOW).m20.unverifiedShare).toEqual({ kind: 'measured', share: 0.5, count: 2, of: 4 });
    },
    'M20: declines inside the window are counted, edges included, and outside it are not': () => {
      const moves = [
        mv(1, 1, 'decline', FROM),
        mv(2, 2, 'decline', NOW - 1000),
        mv(3, 3, 'decline', NOW),
        mv(4, 4, 'decline', FROM - 1),
        mv(5, 5, 'decline', NOW + 1),
        mv(6, 6, 'acknowledge', NOW - 500),
      ];
      expect(run(moves, NOW).m20.declines).toBe(3);
    },
    'M20: server moves to needs-you are counted by reason, a null reason in unreasoned': () => {
      const server = { actorKind: 'server' };
      const moves = [
        mv(1, 1, 'needs-you', NOW - 100, { ...server, reason: 'child-ended', toState: 'needs-you' }),
        mv(2, 2, 'needs-you', NOW - 200, { ...server, reason: 'child-ended', toState: 'needs-you' }),
        mv(3, 3, 'needs-you', NOW - 300, { ...server, reason: 'dependency-ended', toState: 'needs-you' }),
        mv(4, 4, 'needs-you', NOW - 400, { ...server, reason: 'two-silent-nudges', toState: 'needs-you' }),
        mv(5, 5, 'needs-you', NOW - 500, { ...server, reason: 'due-unarmed', toState: 'needs-you' }),
        mv(6, 6, 'needs-you', NOW - 600, { ...server, reason: null, toState: 'needs-you' }),
        mv(7, 7, 'needs-you', NOW - 700, { ...server, toState: 'needs-you' }),
      ];
      expect(run(moves, NOW).m20.serverNeedsYou).toEqual({
        byReason: { 'child-ended': 2, 'dependency-ended': 1, 'two-silent-nudges': 1, 'due-unarmed': 1 },
        unreasoned: 2,
      });
    },
    'M20: a needs-you move by an operator or a coordinator is not a server move and is not counted': () => {
      const moves = [
        mv(1, 1, 'needs-you', NOW - 100, { actorKind: 'operator', reason: 'child-ended' }),
        mv(2, 2, 'needs-you', NOW - 200, { actorKind: 'coordinator', reason: 'due-unarmed' }),
        mv(3, 3, 'needs-you', NOW - 300, { actorKind: 'operator', reason: null }),
        mv(4, 4, 'needs-you', NOW - 400, { actorKind: 'server', reason: 'child-ended' }),
      ];
      expect(run(moves, NOW).m20.serverNeedsYou).toEqual({ byReason: { 'child-ended': 1 }, unreasoned: 0 });
    },
    'M20: a server move that is not needs-you, or is outside the window, is not counted': () => {
      const server = { actorKind: 'server', reason: 'child-ended' };
      const moves = [
        mv(1, 1, 'route', NOW - 100, server),
        mv(2, 2, 'needs-you', FROM - 1, server),
        mv(3, 3, 'needs-you', NOW + 1, server),
        mv(4, 4, 'needs-you', FROM, server),
        mv(5, 5, 'needs-you', NOW, { actorKind: 'server', reason: null }),
      ];
      expect(run(moves, NOW).m20.serverNeedsYou).toEqual({ byReason: { 'child-ended': 1 }, unreasoned: 1 });
    },
    'M20: reopened is unmeasured, reason no-reopen-link, whatever the moves': () => {
      expect(run([], NOW).m20.reopened).toEqual({ kind: 'unmeasured', why: 'no-reopen-link' });
      const busy = [...tenMoves(), ending(50, 500, 'close', 'done', NOW - 5), mv(60, 600, 'decline', NOW - 9)];
      expect(run(busy, NOW).m20.reopened).toEqual({ kind: 'unmeasured', why: 'no-reopen-link' });
    },
    'a shuffled input gives the same answer as the sorted one': () => {
      const sorted: MeasureMove[] = [
        mv(1, 1, 'route', NOW - 100_000),
        mv(2, 1, 'acknowledge', NOW - 98_000),
        mv(3, 2, 'route', NOW - 90_000),
        mv(4, 2, 'counter', NOW - 84_000),
        ending(2, 5, 'close', 'done', NOW - 1000),
        mv(6, 3, 'route', NOW - 80_000),
        ending(3, 7, 'close-unverified', 'done-unverified', NOW - 70_000),
        ending(3, 8, 'confirm', 'done', NOW - 60_000),
        mv(9, 4, 'decline', NOW - 50_000),
        mv(10, 4, 'needs-you', NOW - 40_000, { actorKind: 'server', reason: 'child-ended', toState: 'needs-you' }),
        mv(11, 5, 'route', NOW - 30_000),
        ending(5, 12, 'fail', 'failed', NOW - 20_000),
      ];
      // Samples 2000 and 6000: median rank 1, p85 rank 2. Awaiting: requests 3 and 5. Endings: done, unverified, failed.
      const expected = {
        from: FROM,
        to: NOW,
        m5: {
          readBack: { kind: 'measured', medianMs: 2000, p85Ms: 6000, samples: 2 },
          awaitingReadBack: 2,
          doneShare: { kind: 'measured', share: 1 / 3, count: 1, of: 3 },
        },
        m20: {
          unverifiedShare: { kind: 'measured', share: 1 / 3, count: 1, of: 3 },
          declines: 1,
          serverNeedsYou: { byReason: { 'child-ended': 1 }, unreasoned: 0 },
          reopened: { kind: 'unmeasured', why: 'no-reopen-link' },
        },
      };
      expect(run(sorted, NOW)).toEqual(expected);
      expect(run([...sorted].reverse(), NOW)).toEqual(expected);
      expect(run(shuffled(sorted), NOW)).toEqual(expected);
    },
    'a shuffled set of ten routes gives the same median and 85th percentile': () => {
      const moves = tenMoves();
      const expected = { kind: 'measured', medianMs: 5000, p85Ms: 9000, samples: 10 };
      expect(run([...moves].reverse(), NOW).m5.readBack).toEqual(expected);
      expect(run(shuffled(moves), NOW).m5.readBack).toEqual(expected);
    },
  };
}
