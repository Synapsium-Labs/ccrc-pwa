// The spend deciders' cases (Overlord W2 home requests A, plan `w2-home-requests.md` Task 2, HQ8, HQ9): `spendOfRuns`, the one
// summation for programmes and requests, and `overlordSpendOf`, the Overlord's own spend. Written once as suite cases over a
// module, so `overlord-spend.test.ts` runs them against the real `server/src/coord/spend.ts` and `sim/spendSets.ts` against each
// textual mutant of it. Neutral fixtures only.
import { expect } from 'vitest';
import type { LiveSpendReading, LiveSpendRow, PortfolioFacts, PortfolioRun, PortfolioW2Facts } from '../../shared/portfolio.js';
import type { RunSpendRow } from '../../shared/programmeFacts.js';
import type { DesignationRead, DesignationView } from '../../shared/overlord-designation.js';
import { portfolioFor } from '../src/coord/portfolio.js';

export type SpendModule = typeof import('../src/coord/spend.js');
export interface SpendCase { readonly name: string; readonly run: (m: SpendModule) => void }

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_790_000_000_000;

let nextId = 1;
const run = (o: Partial<PortfolioRun>): PortfolioRun => ({
  id: o.id ?? nextId++, program: o.program ?? 'prog-a', wave: o.wave ?? 1, kind: o.kind ?? 'work', reviews: o.reviews ?? null,
  state: o.state ?? 'working', openedAt: o.openedAt ?? NOW - 20 * DAY,
  dispatchedAt: o.dispatchedAt === undefined ? NOW - 20 * DAY : o.dispatchedAt,
  closedAt: o.closedAt === undefined ? (o.state === 'done' || o.state === 'failed' ? NOW - HOUR : null) : o.closedAt,
  closeDetail: o.closeDetail ?? null,
});
const closed = (id: number, o: Partial<PortfolioRun> = {}): PortfolioRun => run({ id, state: 'done', ...o });
const open = (id: number, o: Partial<PortfolioRun> = {}): PortfolioRun => run({ id, state: 'working', ...o });
const row = (runId: number, state: RunSpendRow['state'], cost: number | null, cls: string | null = 'opus'): RunSpendRow =>
  ({ runId, at: NOW - HOUR, state, cost, class: cls, readAt: NOW - HOUR });

/** A reading that passes every spend test: rendered 10 minutes ago in `conv-1`, the registry's conversation and the one the run
 *  was dispatched into, its session's newest turn an hour old, no background work. */
const reading = (cost: number | null, o: Partial<Extract<LiveSpendReading, { kind: 'reading' }>> = {}): LiveSpendReading => ({
  kind: 'reading', cost, class: 'opus', readAt: NOW - HOUR / 6, sidecarUuid: 'conv-1', conversationUuid: 'conv-1',
  turn: { kind: 'read', turnAt: NOW - HOUR, background: 0 }, ...o,
});
const live = (runId: number, sessionId: string, r: LiveSpendReading, o: Partial<LiveSpendRow> = {}): LiveSpendRow =>
  ({ runId, sessionId, reading: r, redispatched: false, resumed: false, clearedAt: null, conversation: 'conv-1', ...o });

const VIEW: DesignationView = {
  bound: { sessionId: 'lane-a-overlord', generation: 'g-1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: [], untagged: true }, pastIds: [], actor: 'op-a', lastAttempt: null, stopsOwed: [],
};
const BOUND: DesignationRead = { kind: 'designated', sessionId: 'lane-a-overlord', term: 1, row: VIEW };

const w2 = (o: Partial<PortfolioW2Facts>): PortfolioW2Facts => ({
  seals: [], scored: [], health: [], edges: [], edgeRuns: [], newestDated: [], spend: [], live: [], statements: [], lastMoves: [], ...o,
});

export const SPEND_OF_RUNS_CASES: readonly SpendCase[] = [
  { name: 'two closed runs (one measured, one absent) and an open run with a fresh reading: the row and the reading, one unmeasured', run: (m) => {
    const s = m.spendOfRuns([closed(1), closed(2), open(3)], [row(1, 'measured', 4, 'opus'), row(2, 'absent', null)],
      [live(3, 'sess-3', reading(2.5, { class: 'sonnet' }))], NOW);
    expect(s).toEqual({ total: 6.5, byClass: { opus: 4, sonnet: 2.5 }, runsUnmeasured: 1 });
  } },
  { name: 'an outside row, an unreadable row, a measured row with no cost and a closed run with no row are each unmeasured, never 0', run: (m) => {
    const s = m.spendOfRuns([closed(1), closed(2), closed(3), closed(4)],
      [row(1, 'outside', null), row(2, 'unreadable', 9), row(3, 'measured', null)], [], NOW);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 4 });
  } },
  { name: 'a session shared by two open runs is counted once, and the second run is neither summed again nor unmeasured', run: (m) => {
    const s = m.spendOfRuns([open(1), open(2)], [], [live(1, 'sess-x', reading(3)), live(2, 'sess-x', reading(3))], NOW);
    expect(s).toEqual({ total: 3, byClass: { opus: 3 }, runsUnmeasured: 0 });
  } },
  { name: 'a stale live reading (a turn started after it was rendered) is unmeasured', run: (m) => {
    const s = m.spendOfRuns([open(1)], [],
      [live(1, 'sess-1', reading(3, { turn: { kind: 'read', turnAt: NOW - 60_000, background: 0 } }))], NOW);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 1 });
  } },
  { name: "an open run's reading fails the closed run's tests: redispatched, resumed with no /clear, another dispatch conversation", run: (m) => {
    const s = m.spendOfRuns([open(1), open(2), open(3), open(4)], [], [
      live(1, 's1', reading(3), { redispatched: true }),
      live(2, 's2', reading(3), { resumed: true, clearedAt: null }),
      live(3, 's3', reading(3), { conversation: 'conv-0' }),
      live(4, 's4', reading(3), { resumed: true, clearedAt: NOW - HOUR }),
    ], NOW);
    expect(s).toEqual({ total: 3, byClass: { opus: 3 }, runsUnmeasured: 3 });
  } },
  { name: 'live readings of none, unreadable and not-ready, and an open run with no live row, are each unmeasured', run: (m) => {
    const s = m.spendOfRuns([open(1), open(2), open(3), open(4)], [],
      [live(1, 's1', { kind: 'none' }), live(2, 's2', { kind: 'unreadable' }), live(3, 's3', { kind: 'not-ready' })], NOW);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 4 });
  } },
  { name: 'a run outside the work and review kinds is never summed, closed or open, and a never-dispatched open run is skipped', run: (m) => {
    const other = 'unknown' as PortfolioRun['kind'];
    const s = m.spendOfRuns([closed(1, { kind: other }), open(2, { kind: other }), open(3, { dispatchedAt: null })],
      [row(1, 'measured', 50)], [live(2, 's2', reading(70)), live(3, 's3', reading(90))], NOW);
    expect(s).toEqual({ total: null, byClass: {}, runsUnmeasured: 0 });
  } },
  { name: 'a review run is summed like a work run, and a null class buckets as unknown', run: (m) => {
    const s = m.spendOfRuns([closed(1, { kind: 'review', reviews: 9 }), closed(2)], [row(1, 'measured', 1, null), row(2, 'measured', 2)], [], NOW);
    expect(s).toEqual({ total: 3, byClass: { unknown: 1, opus: 2 }, runsUnmeasured: 0 });
  } },
  { name: "a row of a run not in the list is never summed, and a measured row for an open run is the live reading's, not the row's", run: (m) => {
    const s = m.spendOfRuns([open(1)], [row(1, 'measured', 40), row(99, 'measured', 50)], [live(1, 's1', reading(1))], NOW);
    expect(s).toEqual({ total: 1, byClass: { opus: 1 }, runsUnmeasured: 0 });
  } },
  { name: "one summation: the same runs and rows answer exactly portfolioFor's spend figures", run: (m) => {
    const runs = [closed(1, { wave: 1 }), closed(2, { wave: 2 }), open(3, { wave: 3 }), open(4, { wave: 3 }), closed(5, { wave: 4 })];
    const rows = [row(1, 'measured', 4), row(2, 'outside', null)];
    const lives = [live(3, 'sx', reading(2)), live(4, 'sx', reading(2))];
    const facts: PortfolioFacts = {
      programmes: [{ slug: 'prog-a', title: 'prog-a', createdAt: NOW - 100 * DAY }],
      ranks: [{ program: 'prog-a', position: 1, cls: 'standard', clsRaw: 'standard', fixedDate: null, setAt: NOW - DAY, setBy: 'op-a' }],
      revision: 1, runs, items: [], asks: [], w2: w2({ spend: rows, live: lives }),
    };
    const p = portfolioFor(facts, NOW).programmes[0]!.spend!;
    const s = m.spendOfRuns(runs, rows, lives, NOW);
    expect({ total: p.total, byClass: p.byClass, runsUnmeasured: p.runsUnmeasured }).toEqual(s);
    expect(s).toEqual({ total: 6, byClass: { opus: 6 }, runsUnmeasured: 2 });
  } },
];

export const OVERLORD_SPEND_CASES: readonly SpendCase[] = [
  { name: 'no session bound answers unbound, and a designation that could not be read answers designation-unmeasured', run: (m) => {
    expect(m.overlordSpendOf({ kind: 'not-designated', row: null }, 'not-asked')).toEqual({ kind: 'unmeasured', why: 'unbound' });
    expect(m.overlordSpendOf({ kind: 'unmeasured', why: 'x' }, 'not-asked')).toEqual({ kind: 'unmeasured', why: 'designation-unmeasured' });
  } },
  { name: 'a bound session with no reading, an unreadable one and none yet each answer its own word', run: (m) => {
    expect(m.overlordSpendOf(BOUND, { kind: 'none' })).toEqual({ kind: 'unmeasured', why: 'absent' });
    expect(m.overlordSpendOf(BOUND, { kind: 'unreadable' })).toEqual({ kind: 'unmeasured', why: 'unreadable' });
    expect(m.overlordSpendOf(BOUND, { kind: 'not-ready' })).toEqual({ kind: 'unmeasured', why: 'not-ready' });
  } },
  { name: 'a fresh reading in the current conversation answers measured, for the current generation', run: (m) => {
    expect(m.overlordSpendOf(BOUND, reading(12.5, { class: 'opus' })))
      .toEqual({ kind: 'measured', cost: 12.5, byClass: { opus: 12.5 }, at: NOW - HOUR / 6, scope: 'generation' });
    expect(m.overlordSpendOf(BOUND, reading(3, { class: null }))).toMatchObject({ kind: 'measured', byClass: { unknown: 3 } });
  } },
  { name: 'a reading with no cost figure is absent, never 0', run: (m) => {
    expect(m.overlordSpendOf(BOUND, reading(null))).toEqual({ kind: 'unmeasured', why: 'absent' });
  } },
  { name: 'a stale reading answers stale: a later turn, live background work, an unread marker, another conversation', run: (m) => {
    for (const r of [
      reading(5, { turn: { kind: 'read', turnAt: NOW, background: 0 } }),
      reading(5, { turn: { kind: 'read', turnAt: NOW - HOUR, background: 1 } }),
      reading(5, { turn: { kind: 'unread' } }),
      reading(5, { sidecarUuid: 'conv-old', conversationUuid: 'conv-1' }),
      reading(5, { sidecarUuid: null }),
    ]) expect(m.overlordSpendOf(BOUND, r)).toEqual({ kind: 'unmeasured', why: 'stale' });
  } },
  { name: 'an old reading of the current conversation is still the generation figure (no window)', run: (m) => {
    expect(m.overlordSpendOf(BOUND, reading(1, { readAt: NOW - 30 * DAY, turn: { kind: 'read', turnAt: NOW - 31 * DAY, background: 0 } })))
      .toMatchObject({ kind: 'measured', cost: 1, at: NOW - 30 * DAY });
  } },
];
