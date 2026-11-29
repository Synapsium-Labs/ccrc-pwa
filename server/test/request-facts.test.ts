// A request's facts (Overlord W2, home requests A, plan `w2-home-requests.md` Task 2, HQ1, HQ8; F2, F5): the tests of
// `server/src/coord/requestFacts.ts#requestFacts`. Most cases drive plain stub ports; the last `describe` wires the three
// store-shaped ports to a REAL in-memory-style coordination store (a fixture path), so the port shapes are proven to match
// `CoordStore#runsForRequest`, `#runEvents` and `#runsReviewing`. Neutral fixtures only.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type { PrState } from '../../shared/api.js';
import type { LiveSpendReading, LiveSpendRow, PortfolioRun } from '../../shared/portfolio.js';
import type { RunSpendRow } from '../../shared/programmeFacts.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import {
  requestFacts, type RequestFactsPorts, type RequestFactsRequest, type RequestFactsRun, type RequestFacts,
} from '../src/coord/requestFacts.js';
import { spendOfRuns } from '../src/coord/spend.js';
import { nextStepFor } from '../src/coord/nextStep.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';

removeTmpFixturesEachTest();

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_790_000_000_000;

// ── builders ────────────────────────────────────────────────────────────────

const run = (id: number, o: Partial<RequestFactsRun> = {}): RequestFactsRun => ({
  id, program: 'prog-a', wave: o.wave ?? id, kind: 'work', reviews: null, state: 'working', sessionId: `lane-a-project-a-${id}`,
  openedAt: NOW - 20 * DAY, dispatchedAt: NOW - 20 * DAY, closedAt: null, closeDetail: null, ...o,
});
const closedRun = (id: number, o: Partial<RequestFactsRun> = {}): RequestFactsRun =>
  run(id, { state: 'done', closedAt: NOW - HOUR, ...o });

const request = (id: number, o: Partial<RequestFactsRequest> = {}): RequestFactsRequest =>
  ({ id, state: 'in-progress', owner: 'prog-a', ...o });

const PR: PrState = {
  phase: 'open', number: 7, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
  checkedAt: null, mergedAt: null, retryAt: null,
};

const row = (runId: number, state: RunSpendRow['state'], cost: number | null, cls: string | null = 'opus'): RunSpendRow =>
  ({ runId, at: NOW - HOUR, state, cost, class: cls, readAt: NOW - HOUR });
/** A reading that passes every spend test: rendered 10 minutes ago in `conv-1`, its session's newest turn an hour old. */
const reading = (cost: number | null, o: Partial<Extract<LiveSpendReading, { kind: 'reading' }>> = {}): LiveSpendReading => ({
  kind: 'reading', cost, class: 'opus', readAt: NOW - HOUR / 6, sidecarUuid: 'conv-1', conversationUuid: 'conv-1',
  turn: { kind: 'read', turnAt: NOW - HOUR, background: 0 }, ...o,
});
const live = (runId: number, sessionId: string, r: LiveSpendReading): LiveSpendRow =>
  ({ runId, sessionId, reading: r, redispatched: false, resumed: false, clearedAt: null, conversation: 'conv-1' });

type Calls = { runsForRequest: [number, string][]; spendFacts: string[]; runEvents: number[]; runsReviewing: number[]; prOf: string[] };
/** Stub ports with no data, recording every call. `over` replaces any port. */
function stubPorts(over: Partial<RequestFactsPorts> = {}): { ports: RequestFactsPorts; calls: Calls } {
  const calls: Calls = { runsForRequest: [], spendFacts: [], runEvents: [], runsReviewing: [], prOf: [] };
  const ports: RequestFactsPorts = {
    runsForRequest: (id, programme) => { calls.runsForRequest.push([id, programme]); return []; },
    runEvents: (id) => { calls.runEvents.push(id); return []; },
    runsReviewing: (id) => { calls.runsReviewing.push(id); return []; },
    prOf: (sessionId) => { calls.prOf.push(sessionId); return 'unmeasured'; },
    spendFacts: (programme) => { calls.spendFacts.push(programme); return { spend: [], live: [] }; },
    ...over,
  };
  return { ports, calls };
}

/** The answer's facts for one request, failing the test when the answer is not ok. */
function factsOf(ports: RequestFactsPorts, requests: readonly RequestFactsRequest[], id: number): RequestFacts {
  const a = requestFacts(ports, requests, NOW);
  if (!a.ok) throw new Error(`requestFacts answered not ok: ${a.reason}`);
  const f = a.byRequest.get(id);
  if (f === undefined) throw new Error(`no facts for request ${id}`);
  return f;
}

const FLAGS = { attributed: true, coordinatorExcluded: true, classAtClose: true } as const;

// ── which runs a request reads ──────────────────────────────────────────────

describe('requestFacts: a request reads only the runs that carry its id', () => {
  it('two requests of one programme each see their own runs, asked by request id and owner', () => {
    const byRequest: Record<number, RequestFactsRun[]> = { 1: [run(11), run(12)], 2: [run(21)] };
    const { ports, calls } = stubPorts({
      runsForRequest: (id, programme) => { calls.runsForRequest.push([id, programme]); return byRequest[id] ?? []; },
    });
    const reqs = [request(1), request(2)];
    const a = requestFacts(ports, reqs, NOW);
    expect(a.ok).toBe(true);
    expect(calls.runsForRequest).toEqual([[1, 'prog-a'], [2, 'prog-a']]);
    expect(factsOf(ports, reqs, 1).nextStepInput.runs.map((r) => r.runId)).toEqual([11, 12]);
    expect(factsOf(ports, reqs, 2).nextStepInput.runs.map((r) => r.runId)).toEqual([21]);
  });

  it('answers one entry per request, keyed by id', () => {
    const { ports } = stubPorts();
    const a = requestFacts(ports, [request(5), request(9)], NOW);
    if (!a.ok) throw new Error('not ok');
    expect([...a.byRequest.keys()]).toEqual([5, 9]);
  });
});

describe('requestFacts: which runs the decider sees', () => {
  it('open work runs with a session reach nextStepInput.runs, closed runs with no reading and review or sessionless runs stay out, and every linked run reaches the spend sum', () => {
    const runs: RequestFactsRun[] = [
      run(1, { state: 'working' }),                                                   // in
      run(2, { state: 'awaiting-review' }),                                           // in, dispatched, no live row: unmeasured
      closedRun(3),                                                                   // done: out, spend row 4
      closedRun(4, { state: 'failed' }),                                              // failed: out, spend row 1
      closedRun(5, { kind: 'review', reviews: 1 }),                                   // review kind: out, spend row 2
      run(6, { state: 'working', sessionId: null }),                                  // no session: out, dispatched, no live row: unmeasured
      run(7, { state: 'merging' }),                                                   // in, live reading shares a session with nothing
    ];
    const { ports } = stubPorts({
      runsForRequest: () => runs,
      spendFacts: () => ({
        spend: [row(3, 'measured', 4), row(4, 'measured', 1), row(5, 'measured', 2)],
        live: [live(1, 'sess-1', reading(3)), live(7, 'sess-7', reading(0.5, { class: 'sonnet' }))],
      }),
    });
    const f = factsOf(ports, [request(1)], 1);
    expect(f.nextStepInput.runs.map((r) => [r.runId, r.runState])).toEqual([[1, 'working'], [2, 'awaiting-review'], [7, 'merging']]);
    expect(f.spend).toEqual({ total: 10.5, byClass: { opus: 10, sonnet: 0.5 }, runsUnmeasured: 2, ...FLAGS });
  });
});

describe('requestFacts: a closed work run is read when its pull request still reads open (review 4322 F2, option b)', () => {
  /** Readings by session: the closed run 7's PR #10 open, the working run 8's PR #11 open with failing checks. */
  const prBy = (m: Record<string, PrState>): RequestFactsPorts['prOf'] => (sessionId) => {
    const st = m[sessionId];
    return st === undefined ? 'unmeasured' : { state: st, queue: 'none' };
  };
  const open10: PrState = { ...PR, number: 10 };
  const failing11: PrState = { ...PR, number: 11, checks: 'fail' };

  it('a failed run whose PR reads open beside a working run with failing checks: both reach the decider, which answers several-prs (Table 1, row 4)', () => {
    const runs = [closedRun(7, { state: 'failed', sessionId: 's7' }), run(8, { sessionId: 's8' })];
    const { ports } = stubPorts({
      runsForRequest: () => runs,
      prOf: prBy({ s7: open10, s8: failing11 }),
    });
    const f = factsOf(ports, [request(1)], 1);
    expect(f.nextStepInput.runs.map((r) => [r.runId, r.runState])).toEqual([[7, 'failed'], [8, 'working']]);
    expect(f.nextStepInput.runs[0]!.pr).toEqual({ state: open10, queue: 'none' });
    expect(nextStepFor(f.nextStepInput)).toEqual({ step: null, why: 'several-prs' });
  });

  it('a draft PR keeps a done run too', () => {
    const { ports } = stubPorts({
      runsForRequest: () => [closedRun(7, { sessionId: 's7' })],
      prOf: prBy({ s7: { ...PR, phase: 'draft' } }),
    });
    expect(factsOf(ports, [request(1)], 1).nextStepInput.runs.map((r) => r.runId)).toEqual([7]);
  });

  it('a failed run with no reading is dropped, and does not hold the request at pr-unmeasured', () => {
    const runs = [closedRun(7, { state: 'failed', sessionId: 's7' }), run(8, { sessionId: 's8' })];
    const { ports } = stubPorts({ runsForRequest: () => runs, prOf: prBy({ s8: failing11 }) as RequestFactsPorts['prOf'] });
    const f = factsOf(ports, [request(1)], 1);
    expect(f.nextStepInput.runs.map((r) => r.runId)).toEqual([8]);
    expect(nextStepFor(f.nextStepInput)).toEqual({ step: 'fix-checks', runId: 8, pr: 11 });
  });

  it('a done run with a merged PR is dropped, and so are closed and absent PRs', () => {
    for (const phase of ['merged', 'closed', 'none'] as const) {
      const { ports } = stubPorts({
        runsForRequest: () => [closedRun(7, { sessionId: 's7' }), run(8, { sessionId: 's8' })],
        prOf: prBy({ s7: { ...PR, phase, number: 10 }, s8: failing11 }),
      });
      expect(factsOf(ports, [request(1)], 1).nextStepInput.runs.map((r) => r.runId), phase).toEqual([8]);
    }
  });

  it('a closed review run with an open reading still stays out: a review run has no pull request', () => {
    const { ports } = stubPorts({
      runsForRequest: () => [closedRun(7, { kind: 'review', reviews: 8, sessionId: 's7' }), run(8, { sessionId: 's8' })],
      prOf: prBy({ s7: open10, s8: failing11 }),
    });
    expect(factsOf(ports, [request(1)], 1).nextStepInput.runs.map((r) => r.runId)).toEqual([8]);
  });
});

describe('requestFacts: the stored request state and the comments', () => {
  it('passes the stored state word through, including a word this build does not know', () => {
    const { ports } = stubPorts();
    for (const word of ['in-progress', 'received', 'some-future-word']) {
      expect(factsOf(ports, [request(1, { state: word })], 1).nextStepInput.requestState).toBe(word);
    }
  });

  it("answers comments 'unmeasured', always", () => {
    const { ports } = stubPorts({ runsForRequest: () => [run(1)] });
    expect(factsOf(ports, [request(1)], 1).nextStepInput.comments).toBe('unmeasured');
    expect(factsOf(ports, [request(2, { owner: null })], 2).nextStepInput.comments).toBe('unmeasured');
  });
});

// ── a run's pull request ────────────────────────────────────────────────────

describe("requestFacts: a run's pull-request reading", () => {
  it("is 'unmeasured' when the watcher holds none for the session", () => {
    const { ports, calls } = stubPorts({ runsForRequest: () => [run(1, { sessionId: 'lane-a-session-1' })] });
    const f = factsOf(ports, [request(1)], 1);
    expect(f.nextStepInput.runs[0]!.pr).toBe('unmeasured');
    expect(calls.prOf).toEqual(['lane-a-session-1']);
  });

  it("is 'unmeasured' when the read throws, and the other runs keep their readings", () => {
    const { ports } = stubPorts({
      runsForRequest: () => [run(1, { sessionId: 'lane-a-bad' }), run(2, { sessionId: 'lane-a-good' })],
      prOf: (s) => { if (s === 'lane-a-bad') throw new Error('watcher down'); return { state: PR, queue: 'queued' }; },
    });
    const f = factsOf(ports, [request(1)], 1);
    expect(f.nextStepInput.runs.map((r) => r.pr)).toEqual(['unmeasured', { state: PR, queue: 'queued' }]);
  });

  it('passes a reading through unchanged: its state and its queue word', () => {
    for (const queue of ['queued', 'dequeued', 'landed', 'none', 'unmeasured', 'absent'] as const) {
      const { ports } = stubPorts({ runsForRequest: () => [run(1)], prOf: () => ({ state: PR, queue }) });
      const pr = factsOf(ports, [request(1)], 1).nextStepInput.runs[0]!.pr;
      expect(pr).toEqual({ state: PR, queue });
    }
  });
});

// ── a run's review facts ────────────────────────────────────────────────────

describe("requestFacts: a run's review facts", () => {
  const ev = (at: number, fromState: string, toState: string) => ({ at, fromState, toState });
  const reviewOfOnly = (over: Partial<RequestFactsPorts>) => {
    const { ports } = stubPorts({ runsForRequest: () => [run(1, { state: 'awaiting-review' })], ...over });
    return factsOf(ports, [request(1)], 1).nextStepInput.runs[0]!.review;
  };

  it("reports the HIGHER review run id's state and closedAt, whatever the order of the answer", () => {
    const hi = { id: 12, state: 'done', closedAt: 500 };
    const lo = { id: 11, state: 'failed', closedAt: 400 };
    expect(reviewOfOnly({ runsReviewing: () => [hi, lo] })).toEqual({ enteredReviewAt: null, latest: { state: 'done', closedAt: 500 } });
    expect(reviewOfOnly({ runsReviewing: () => [lo, hi] })).toEqual({ enteredReviewAt: null, latest: { state: 'done', closedAt: 500 } });
  });

  it('a higher id that is still open reports its null closedAt, not the older closed review', () => {
    const r = reviewOfOnly({ runsReviewing: () => [{ id: 11, state: 'done', closedAt: 400 }, { id: 12, state: 'working', closedAt: null }] });
    expect(r).toEqual({ enteredReviewAt: null, latest: { state: 'working', closedAt: null } });
  });

  it('a run sent back and advanced again reports the LAST entry into awaiting-review', () => {
    const r = reviewOfOnly({
      runEvents: () => [ev(100, 'working', 'awaiting-review'), ev(200, 'awaiting-review', 'working'), ev(300, 'working', 'awaiting-review')],
    });
    expect(r).toEqual({ enteredReviewAt: 300, latest: null });
  });

  it('a self-loop awaiting-review -> awaiting-review does not move the entry time', () => {
    const r = reviewOfOnly({
      runEvents: () => [ev(100, 'working', 'awaiting-review'), ev(250, 'awaiting-review', 'awaiting-review')],
    });
    expect(r).toEqual({ enteredReviewAt: 100, latest: null });
  });

  it('a run reviewed by nothing reports latest null, not unmeasured', () => {
    const r = reviewOfOnly({ runEvents: () => [ev(100, 'working', 'awaiting-review')], runsReviewing: () => [] });
    expect(r).toEqual({ enteredReviewAt: 100, latest: null });
  });

  it('a run that never entered review reports enteredReviewAt null', () => {
    const r = reviewOfOnly({
      runEvents: () => [ev(10, 'planned', 'dispatched'), ev(20, 'dispatched', 'working')],
      runsReviewing: () => [{ id: 30, state: 'done', closedAt: 90 }],
    });
    expect(r).toEqual({ enteredReviewAt: null, latest: { state: 'done', closedAt: 90 } });
  });

  it("a failed read of the run's events gives 'unmeasured', never latest null; the other runs keep their facts", () => {
    const { ports } = stubPorts({
      runsForRequest: () => [run(1), run(2)],
      runEvents: (id) => { if (id === 1) throw new Error('events unreadable'); return [ev(100, 'working', 'awaiting-review')]; },
      runsReviewing: () => [],
    });
    const runs = factsOf(ports, [request(1)], 1).nextStepInput.runs;
    expect(runs.map((r) => [r.runId, r.review])).toEqual([[1, 'unmeasured'], [2, { enteredReviewAt: 100, latest: null }]]);
  });

  it("a failed read of the run's review runs gives 'unmeasured', never latest null; the other runs keep their facts", () => {
    const { ports } = stubPorts({
      runsForRequest: () => [run(1), run(2)],
      runEvents: () => [ev(100, 'working', 'awaiting-review')],
      runsReviewing: (id) => { if (id === 2) throw new Error('reviews unreadable'); return [{ id: 40, state: 'done', closedAt: 150 }]; },
    });
    const runs = factsOf(ports, [request(1)], 1).nextStepInput.runs;
    expect(runs.map((r) => [r.runId, r.review])).toEqual([
      [1, { enteredReviewAt: 100, latest: { state: 'done', closedAt: 150 } }],
      [2, 'unmeasured'],
    ]);
  });
});

// ── a read that throws, a request with no owner ─────────────────────────────

describe('requestFacts: a failed read of the request answers not-ok, never an empty answer', () => {
  it('runsForRequest that throws answers ok: false, naming the request id and the cause', () => {
    const { ports } = stubPorts({ runsForRequest: () => { throw new Error('runs unreadable'); } });
    expect(requestFacts(ports, [request(7)], NOW)).toEqual({ ok: false, reason: 'request 7: runs unreadable' });
  });

  it('spendFacts that throws answers ok: false, naming the request id and the cause', () => {
    const { ports } = stubPorts({ runsForRequest: () => [run(1)], spendFacts: () => { throw new Error('spend unreadable'); } });
    expect(requestFacts(ports, [request(8)], NOW)).toEqual({ ok: false, reason: 'request 8: spend unreadable' });
  });

  it('one request that cannot be read fails the whole answer, even after a request that could', () => {
    const { ports } = stubPorts({
      runsForRequest: (id) => { if (id === 2) throw new Error('boom'); return [run(1)]; },
    });
    const a = requestFacts(ports, [request(1), request(2)], NOW);
    expect(a).toEqual({ ok: false, reason: 'request 2: boom' });
  });

  it('a non-Error throw is named by its text', () => {
    const { ports } = stubPorts({ runsForRequest: () => { throw 'plain text'; } });
    expect(requestFacts(ports, [request(3)], NOW)).toEqual({ ok: false, reason: 'request 3: plain text' });
  });
});

describe('requestFacts: a request with no owner', () => {
  it('asks no port, and answers no runs and an unmeasured-nothing spend', () => {
    const boom = (): never => { throw new Error('a port was asked'); };
    const { ports, calls } = stubPorts({
      runsForRequest: boom, spendFacts: boom, runEvents: boom, runsReviewing: boom, prOf: boom,
    });
    const a = requestFacts(ports, [request(4, { owner: null, state: 'received' })], NOW);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.byRequest.get(4)).toEqual({
      nextStepInput: { requestState: 'received', runs: [], comments: 'unmeasured' },
      spend: { total: null, byClass: {}, runsUnmeasured: 0, attributed: true, coordinatorExcluded: true, classAtClose: true },
    });
    expect(calls).toEqual({ runsForRequest: [], spendFacts: [], runEvents: [], runsReviewing: [], prOf: [] });
  });

  it('sits beside an owned request without disturbing it', () => {
    const { ports, calls } = stubPorts({ runsForRequest: (id, p) => { calls.runsForRequest.push([id, p]); return id === 2 ? [run(21)] : []; } });
    const reqs = [request(1, { owner: null }), request(2)];
    expect(factsOf(ports, reqs, 1).nextStepInput.runs).toEqual([]);
    expect(factsOf(ports, reqs, 2).nextStepInput.runs.map((r) => r.runId)).toEqual([21]);
    expect(calls.runsForRequest.every(([id]) => id === 2)).toBe(true);
  });
});

// ── spend ───────────────────────────────────────────────────────────────────

describe("requestFacts: what the request cost", () => {
  const spendOf = (runs: readonly RequestFactsRun[], spend: readonly RunSpendRow[], lives: readonly LiveSpendRow[]) => {
    const { ports } = stubPorts({ runsForRequest: () => runs, spendFacts: () => ({ spend, live: lives }) });
    return factsOf(ports, [request(1)], 1).spend;
  };

  it('two closed runs (one measured, one absent) and an open run with a fresh reading: the row and the reading, one unmeasured', () => {
    const s = spendOf([closedRun(1), closedRun(2), run(3)], [row(1, 'measured', 4, 'opus'), row(2, 'absent', null)],
      [live(3, 'sess-3', reading(2.5, { class: 'sonnet' }))]);
    expect(s).toEqual({ total: 6.5, byClass: { opus: 4, sonnet: 2.5 }, runsUnmeasured: 1, ...FLAGS });
  });

  it('an outside row and a closed run with no row are each unmeasured, never 0', () => {
    const s = spendOf([closedRun(1), closedRun(2)], [row(1, 'outside', null)], []);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 2, ...FLAGS });
  });

  it('a session shared by two open runs counts once', () => {
    const s = spendOf([run(1), run(2)], [], [live(1, 'sess-x', reading(3)), live(2, 'sess-x', reading(3))]);
    expect(s).toEqual({ total: 3, byClass: { opus: 3 }, runsUnmeasured: 0, ...FLAGS });
  });

  it('a stale live reading (a turn started after it was rendered) counts as unmeasured', () => {
    const s = spendOf([run(1)], [], [live(1, 'sess-1', reading(3, { turn: { kind: 'read', turnAt: NOW - 60_000, background: 0 } }))]);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 1, ...FLAGS });
  });

  it('the total is null when nothing was measured, never 0', () => {
    const s = spendOf([closedRun(1), run(2)], [row(1, 'absent', null)], [{ ...live(2, 'sess-2', { kind: 'none' }) }]);
    expect(s.total).toBeNull();
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 2, ...FLAGS });
  });

  it('judges a live reading as of the caller\'s now: the same reading is measured at one now and outside the window at an earlier one', () => {
    const { ports } = stubPorts({
      runsForRequest: () => [run(1)],
      spendFacts: () => ({ spend: [], live: [live(1, 'sess-1', reading(3))] }),
    });
    const at = (now: number): RequestFacts => {
      const a = requestFacts(ports, [request(1)], now);
      if (!a.ok) throw new Error('not ok');
      return a.byRequest.get(1)!;
    };
    expect(at(NOW).spend).toEqual({ total: 3, byClass: { opus: 3 }, runsUnmeasured: 0, ...FLAGS });
    expect(at(NOW - 2 * HOUR).spend).toEqual({ total: null, byClass: {}, runsUnmeasured: 1, ...FLAGS });
  });

  it('ONE summation: the request answers exactly what spendOfRuns answers for the same runs, rows and readings', () => {
    const runs: RequestFactsRun[] = [closedRun(1), closedRun(2), run(3), run(4), closedRun(5, { kind: 'review', reviews: 3 }), closedRun(6)];
    const rows = [row(1, 'measured', 4), row(2, 'outside', null), row(5, 'measured', 1.25, 'sonnet')];
    const lives = [live(3, 'sess-x', reading(2)), live(4, 'sess-x', reading(2))];
    const s = spendOf(runs, rows, lives);
    const portfolioRuns: PortfolioRun[] = runs.map((r) => ({
      id: r.id, program: r.program, wave: r.wave, kind: r.kind, reviews: r.reviews, state: r.state, openedAt: r.openedAt,
      dispatchedAt: r.dispatchedAt, closedAt: r.closedAt, closeDetail: null,
    }));
    const direct = spendOfRuns(portfolioRuns, rows, lives, NOW);
    expect({ total: s.total, byClass: s.byClass, runsUnmeasured: s.runsUnmeasured }).toEqual(direct);
    expect(direct).toEqual({ total: 7.25, byClass: { opus: 6, sonnet: 1.25 }, runsUnmeasured: 2 });
    expect(s).toEqual({ ...direct, ...FLAGS });
  });
});

describe('requestFacts: the spend read is asked once per programme', () => {
  it('three requests, two in one programme: one spendFacts call per programme, in order of first sight', () => {
    const { ports, calls } = stubPorts();
    const a = requestFacts(ports, [request(1, { owner: 'prog-a' }), request(2, { owner: 'prog-a' }), request(3, { owner: 'prog-b' }), request(4, { owner: 'prog-a' })], NOW);
    expect(a.ok).toBe(true);
    expect(calls.spendFacts).toEqual(['prog-a', 'prog-b']);
    expect(calls.runsForRequest).toEqual([[1, 'prog-a'], [2, 'prog-a'], [3, 'prog-b'], [4, 'prog-a']]);
  });

  it("each request of the programme is summed over its OWN runs from the programme's one read", () => {
    const rowsOfA = [row(11, 'measured', 4), row(21, 'measured', 9)];
    const byRequest: Record<number, RequestFactsRun[]> = { 1: [closedRun(11)], 2: [closedRun(21)] };
    const { ports, calls } = stubPorts({
      runsForRequest: (id) => byRequest[id] ?? [],
      spendFacts: (p) => { calls.spendFacts.push(p); return { spend: rowsOfA, live: [] }; },
    });
    const a = requestFacts(ports, [request(1), request(2)], NOW);
    if (!a.ok) throw new Error('not ok');
    expect(a.byRequest.get(1)!.spend.total).toBe(4);
    expect(a.byRequest.get(2)!.spend.total).toBe(9);
    expect(calls.spendFacts).toEqual(['prog-a']);
  });
});

// ── over a real coordination store ──────────────────────────────────────────

describe('requestFacts over a real coordination store', () => {
  const build = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-request-facts-'), 'coord.db')));
  const addRequest = (coord: CoordStore, id: number, owner: string): number => {
    coord.db.prepare("INSERT INTO overlord_requests (id, origin, summary, owner, state, openedAt) VALUES (?, 'overlord', 'a request', ?, 'in-progress', 1)").run(id, owner);
    return id;
  };
  /** The three store-shaped ports are the store's own methods, bound and passed through as they are. */
  const portsOver = (coord: CoordStore, over: Partial<RequestFactsPorts> = {}): RequestFactsPorts => ({
    runsForRequest: (id, programme) => coord.runsForRequest(id, programme),
    runEvents: (runId) => coord.runEvents(runId),
    runsReviewing: (runId) => coord.runsReviewing(runId),
    prOf: () => 'unmeasured',
    spendFacts: () => ({ spend: [], live: [] }),
    ...over,
  });
  let waves = 0;
  /** A work run of `programme` that names `requestId`, bound to `sessionId` and walked to `to`. */
  const workRun = (coord: CoordStore, programme: string, requestId: number, sessionId: string, to: readonly ('dispatched' | 'working' | 'awaiting-review')[]): number => {
    waves += 1;
    const opened = coord.openRun({ program: programme, title: programme, project: 'project-a', wave: waves, waveOf: null,
      claimedBy: 'lane-a-coordinator', requestId });
    if (!('id' in opened)) throw new Error(`openRun refused: ${JSON.stringify(opened)}`);
    coord.markDispatched(opened.id, sessionId, sessionId, `ws/${sessionId}`, false, NOW - 20 * DAY);
    for (const state of to) {
      const adv = coord.advance(opened.id, state, 'coordinator');
      if (!adv.ok) throw new Error(`advance to ${state} refused: ${JSON.stringify(adv)}`);
    }
    return opened.id;
  };
  /** The store stamps events with the real clock; make them distinct and ordered so the cases can name times. */
  const restampEvents = (coord: CoordStore, runId: number): number[] => {
    const ids = (coord.db.prepare('SELECT id FROM run_events WHERE runId = ? ORDER BY id').all(runId) as { id: number }[]).map((r) => r.id);
    ids.forEach((id, i) => coord.db.prepare('UPDATE run_events SET at = ? WHERE id = ?').run(1000 * (i + 1), id));
    return ids.map((_, i) => 1000 * (i + 1));
  };
  const reviewRun = (coord: CoordStore, programme: string, reviews: number, state: string, closedAt: number | null): number => {
    waves += 1;
    const opened = coord.openRun({ program: programme, title: programme, project: 'project-a', wave: waves, waveOf: null,
      claimedBy: 'lane-a-coordinator', kind: 'review', reviews });
    if (!('id' in opened)) throw new Error(`openRun refused: ${JSON.stringify(opened)}`);
    coord.db.prepare('UPDATE runs SET state = ?, closedAt = ? WHERE id = ?').run(state, closedAt, opened.id);
    return opened.id;
  };

  it("two requests of one programme each see their own runs through the store's runsForRequest", () => {
    const coord = build();
    const q1 = addRequest(coord, 1, 'prog-a'); const q2 = addRequest(coord, 2, 'prog-a');
    const r1 = workRun(coord, 'prog-a', q1, 'lane-a-s1', ['dispatched', 'working']);
    const r2 = workRun(coord, 'prog-a', q2, 'lane-a-s2', ['dispatched', 'working']);
    const r3 = workRun(coord, 'prog-a', q1, 'lane-a-s3', ['dispatched', 'working']);
    const reqs = [request(q1), request(q2)];
    const ports = portsOver(coord);
    expect(factsOf(ports, reqs, q1).nextStepInput.runs.map((r) => r.runId)).toEqual([r1, r3]);
    expect(factsOf(ports, reqs, q2).nextStepInput.runs.map((r) => r.runId)).toEqual([r2]);
  });

  it('reads review facts through the store: the last entry into review, and the higher review run by id', () => {
    const coord = build();
    const q = addRequest(coord, 1, 'prog-a');
    const w = workRun(coord, 'prog-a', q, 'lane-a-s1', ['dispatched', 'working', 'awaiting-review']);
    const back = coord.advance(w, 'working', 'coordinator');
    if (!back.ok) throw new Error(`send back refused: ${JSON.stringify(back)}`);
    const again = coord.advance(w, 'awaiting-review', 'coordinator');
    if (!again.ok) throw new Error(`advance again refused: ${JSON.stringify(again)}`);
    const times = restampEvents(coord, w);
    const stored = coord.runEvents(w);
    const lastEntry = [...stored].reverse().find((e) => e.toState === 'awaiting-review')!;
    expect(lastEntry.at).toBe(times[times.length - 1]);
    const older = reviewRun(coord, 'prog-a', w, 'failed', 2000);
    const newer = reviewRun(coord, 'prog-a', w, 'done', 3000);
    expect(newer).toBeGreaterThan(older);
    const review = factsOf(portsOver(coord), [request(q)], q).nextStepInput.runs[0]!.review;
    expect(review).toEqual({ enteredReviewAt: lastEntry.at, latest: { state: 'done', closedAt: 3000 } });
  });

  it('a run no review reads reports latest null, and a run that never reached review reports enteredReviewAt null', () => {
    const coord = build();
    const q = addRequest(coord, 1, 'prog-a');
    const w = workRun(coord, 'prog-a', q, 'lane-a-s1', ['dispatched', 'working']);
    restampEvents(coord, w);
    const review = factsOf(portsOver(coord), [request(q)], q).nextStepInput.runs[0]!.review;
    expect(review).toEqual({ enteredReviewAt: null, latest: null });
  });

  it('a closed run, a review run and a run with no session stay out of the decider but reach the spend sum, over the store', () => {
    const coord = build();
    const q = addRequest(coord, 1, 'prog-a');
    const open = workRun(coord, 'prog-a', q, 'lane-a-s1', ['dispatched', 'working']);
    const done = workRun(coord, 'prog-a', q, 'lane-a-s2', ['dispatched', 'working']);
    coord.db.prepare("UPDATE runs SET state = 'done', closedAt = ? WHERE id = ?").run(NOW - HOUR, done);
    const rows = [row(done, 'measured', 4)];
    const ports = portsOver(coord, { spendFacts: () => ({ spend: rows, live: [live(open, 'lane-a-s1', reading(2))] }) });
    const f = factsOf(ports, [request(q)], q);
    expect(f.nextStepInput.runs.map((r) => r.runId)).toEqual([open]);
    expect(f.spend).toEqual({ total: 6, byClass: { opus: 6 }, runsUnmeasured: 0, ...FLAGS });
  });

  it("a store whose request owns no run answers no runs; a request owned by another programme sees none of this one's", () => {
    const coord = build();
    const q = addRequest(coord, 1, 'prog-a');
    workRun(coord, 'prog-a', q, 'lane-a-s1', ['dispatched', 'working']);
    const f = factsOf(portsOver(coord), [request(q, { owner: 'prog-b' })], q);
    expect(f.nextStepInput.runs).toEqual([]);
    expect(f.spend).toEqual({ total: null, byClass: {}, runsUnmeasured: 0, ...FLAGS });
  });
});
