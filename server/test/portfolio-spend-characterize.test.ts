// Overlord W2, home requests A: a CHARACTERIZATION of the portfolio's spend answers, green on the code that holds the
// summation in `portfolio.ts#spendEntry`. A later commit moves that summation (the closed runs' measured rows, each open run's
// live reading once per session, and `runsUnmeasured`) into a module of its own; `portfolioFor`'s answers must not move by one
// figure. Each case pins the WHOLE `spend` object of an entry, as today's code answers it, through `portfolioFor` alone.
// A move commit changes this file's imports only.
import { describe, expect, it } from 'vitest';
import type {
  LiveSpendReading, LiveSpendRow, PortfolioEntry, PortfolioFacts, PortfolioRun, PortfolioW2Facts, RankRow,
} from '../../shared/portfolio.js';
import type { RunSpendRow } from '../../shared/programmeFacts.js';
import { portfolioFor } from '../src/coord/portfolio.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_790_000_000_000;

type Spend = NonNullable<PortfolioEntry['spend']>;

const prog = (slug: string) => ({ slug, title: `Title of ${slug}`, createdAt: NOW - 100 * DAY });
const rank = (program: string, position = 1): RankRow =>
  ({ program, position, cls: 'standard', clsRaw: 'standard', fixedDate: null, setAt: NOW - DAY, setBy: 'op-a' });

let nextId = 1;
const run = (o: Partial<PortfolioRun>): PortfolioRun => ({
  id: o.id ?? nextId++, program: o.program ?? 'prog-a', wave: o.wave ?? 1, kind: o.kind ?? 'work', reviews: o.reviews ?? null,
  state: o.state ?? 'working', openedAt: o.openedAt ?? NOW - 20 * DAY,
  dispatchedAt: o.dispatchedAt === undefined ? NOW - 20 * DAY : o.dispatchedAt,
  closedAt: o.closedAt === undefined ? (o.state === 'done' || o.state === 'failed' ? NOW - HOUR : null) : o.closedAt,
  closeDetail: o.closeDetail ?? null,
});
const closed = (id: number, wave: number, o: Partial<PortfolioRun> = {}): PortfolioRun => run({ id, wave, state: 'done', ...o });
const open = (id: number, wave: number, o: Partial<PortfolioRun> = {}): PortfolioRun => run({ id, wave, state: 'working', ...o });

const w2 = (o: Partial<PortfolioW2Facts> = {}): PortfolioW2Facts => ({
  seals: [], scored: [], health: [], edges: [], edgeRuns: [], newestDated: [], spend: [], live: [], statements: [], lastMoves: [], ...o,
});
const spendRow = (runId: number, state: RunSpendRow['state'], cost: number | null, cls: string | null = 'opus'): RunSpendRow =>
  ({ runId, at: NOW - HOUR, state, cost, class: cls, readAt: NOW - HOUR });
const measured = (runId: number, cost: number, cls: string | null = 'opus'): RunSpendRow => spendRow(runId, 'measured', cost, cls);

/** A reading that passes every spend test against `liveRow`'s defaults: rendered 10 minutes ago in `conv-1`, the registry's
 *  conversation and the one the run was dispatched into, its session's newest turn an hour old, no background work. */
const reading = (cost: number | null, o: Partial<Extract<LiveSpendReading, { kind: 'reading' }>> = {}): LiveSpendReading => ({
  kind: 'reading', cost, class: 'opus', readAt: NOW - HOUR / 6, sidecarUuid: 'conv-1', conversationUuid: 'conv-1',
  turn: { kind: 'read', turnAt: NOW - HOUR, background: 0 }, ...o,
});
const liveRow = (runId: number, sessionId: string, r: LiveSpendReading, o: Partial<LiveSpendRow> = {}): LiveSpendRow =>
  ({ runId, sessionId, reading: r, redispatched: false, resumed: false, clearedAt: null, conversation: 'conv-1', ...o });

const facts = (runs: PortfolioRun[], w: Partial<PortfolioW2Facts>, o: Partial<PortfolioFacts> = {}): PortfolioFacts => ({
  programmes: [prog('prog-a')], ranks: [rank('prog-a')], revision: 1, runs, items: [], asks: [], w2: w2(w), ...o,
});
const spendOf = (f: PortfolioFacts, slug = 'prog-a'): Spend => {
  const e = portfolioFor(f, NOW).programmes.find((p) => p.slug === slug);
  if (e === undefined) throw new Error(`no entry for ${slug}`);
  if (e.spend === undefined) throw new Error(`no spend for ${slug}`);
  return e.spend;
};

const FLAGS = { attributed: true, coordinatorExcluded: true, classAtClose: true } as const;
const ZERO: Spend = { total: null, byClass: {}, perWaveMedian: null, wavesMeasured: 0, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS };
const zeroWith = (o: Partial<Spend>): Spend => ({ ...ZERO, ...o });

describe('portfolioFor spend: characterization of the summation', () => {
  it('1. closed work and review runs sum by class, a null class buckets as unknown', () => {
    const runs = [
      closed(1, 1), closed(2, 1, { kind: 'review', reviews: 1 }), closed(3, 2), closed(4, 3), closed(5, 4, { kind: 'review', reviews: 4 }),
    ];
    const spend = spendOf(facts(runs, { spend: [
      measured(1, 10, 'opus'), measured(2, 5, 'opus'), measured(3, 3, 'sonnet'), measured(4, 2, null), measured(5, 1.5, 'sonnet'),
    ] }));
    expect(spend).toEqual({
      total: 21.5, byClass: { opus: 15, sonnet: 4.5, unknown: 2 }, perWaveMedian: 3.5,
      wavesMeasured: 3, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS,
    });
  });

  it('2. closed runs with absent, outside, unreadable, missing and cost-null rows are each unmeasured; total stays null', () => {
    const runs = [closed(1, 1), closed(2, 2), closed(3, 3), closed(4, 4), closed(5, 5)];
    const spend = spendOf(facts(runs, { spend: [
      spendRow(1, 'absent', null), spendRow(2, 'outside', null), spendRow(3, 'unreadable', null), spendRow(5, 'measured', null),
    ] }));
    expect(spend).toEqual(zeroWith({ wavesUnmeasured: 5, runsUnmeasured: 5 }));
  });

  it('2b. a measured row for a run outside the programme is ignored, and a row of an outside run never fills a missing one', () => {
    const spend = spendOf(facts([closed(1, 1)], { spend: [measured(999, 50)] }));
    expect(spend).toEqual(zeroWith({ wavesUnmeasured: 1, runsUnmeasured: 1 }));
  });

  it('3. a run of a kind outside work and review is skipped, closed and open', () => {
    const runs = [
      closed(1, 1), closed(2, 1, { kind: 'unknown' as PortfolioRun['kind'] }),
      open(3, 2, { kind: 'unknown' as PortfolioRun['kind'] }),
    ];
    const spend = spendOf(facts(runs, {
      spend: [measured(1, 4), measured(2, 100)],
      live: [liveRow(3, 'sess-3', reading(200))],
    }));
    expect(spend).toEqual({ total: 4, byClass: { opus: 4 }, perWaveMedian: 4, wavesMeasured: 1, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS });
  });

  describe('4. an open dispatched run', () => {
    it('with a fresh reading that passes every test is summed', () => {
      const spend = spendOf(facts([open(1, 1)], { live: [liveRow(1, 'sess-1', reading(7.25))] }));
      expect(spend).toEqual(zeroWith({ total: 7.25, byClass: { opus: 7.25 } }));
    });

    it('a null class on the reading buckets as unknown', () => {
      const spend = spendOf(facts([open(1, 1)], { live: [liveRow(1, 'sess-1', reading(2, { class: null }))] }));
      expect(spend).toEqual(zeroWith({ total: 2, byClass: { unknown: 2 } }));
    });

    it('an open review run is summed the same way', () => {
      const spend = spendOf(facts([open(1, 1, { kind: 'review', reviews: 9 })], { live: [liveRow(1, 'sess-1', reading(3))] }));
      expect(spend).toEqual(zeroWith({ total: 3, byClass: { opus: 3 } }));
    });

    it('a row in run_spend for an open run is not read, and a stale one never adds to the live figure', () => {
      const spend = spendOf(facts([open(1, 1)], { spend: [measured(1, 99)], live: [liveRow(1, 'sess-1', reading(1))] }));
      expect(spend).toEqual(zeroWith({ total: 1, byClass: { opus: 1 } }));
    });

    const unmeasuredCases: [string, LiveSpendRow | null][] = [
      ['reading none', liveRow(1, 'sess-1', { kind: 'none' })],
      ['reading unreadable', liveRow(1, 'sess-1', { kind: 'unreadable' })],
      ['reading not-ready', liveRow(1, 'sess-1', { kind: 'not-ready' })],
      ['a reading with a null cost', liveRow(1, 'sess-1', reading(null))],
      ['a reading from before the dispatch', liveRow(1, 'sess-1', reading(5, { readAt: NOW - 21 * DAY }))],
      ['a reading beyond the grace after now', liveRow(1, 'sess-1', reading(5, { readAt: NOW + DAY }))],
      ['a turn started after the render', liveRow(1, 'sess-1', reading(5, { turn: { kind: 'read', turnAt: NOW - HOUR / 6 + 1, background: 0 } }))],
      ['background work live at the render', liveRow(1, 'sess-1', reading(5, { turn: { kind: 'read', turnAt: NOW - HOUR, background: 1 } }))],
      ['a turn marker that could not vouch', liveRow(1, 'sess-1', reading(5, { turn: { kind: 'unread' } }))],
      ['a sidecar conversation that is not the registry\'s', liveRow(1, 'sess-1', reading(5, { sidecarUuid: 'conv-2' }))],
      ['a null sidecar conversation', liveRow(1, 'sess-1', reading(5, { sidecarUuid: null, conversationUuid: null }))],
      ['a run dispatched into another conversation', liveRow(1, 'sess-1', reading(5), { conversation: 'conv-0' })],
      ['a run dispatched with no conversation measured', liveRow(1, 'sess-1', reading(5), { conversation: null })],
      ['a redispatched session', liveRow(1, 'sess-1', reading(5), { redispatched: true })],
      ['a resumed session with no clear', liveRow(1, 'sess-1', reading(5), { resumed: true, clearedAt: null })],
      ['no live row', null],
    ];
    it.each(unmeasuredCases)('%s: unmeasured, never 0', (_name, live) => {
      const spend = spendOf(facts([open(1, 1)], { live: live === null ? [] : [live] }));
      expect(spend).toEqual(zeroWith({ runsUnmeasured: 1 }));
    });

    it('a resumed session whose clear committed is summed', () => {
      const spend = spendOf(facts([open(1, 1)], { live: [liveRow(1, 'sess-1', reading(6), { resumed: true, clearedAt: NOW - 2 * HOUR })] }));
      expect(spend).toEqual(zeroWith({ total: 6, byClass: { opus: 6 } }));
    });

    it('a reading rendered inside the grace after now is summed', () => {
      const spend = spendOf(facts([open(1, 1)], { live: [liveRow(1, 'sess-1', reading(6, { readAt: NOW + 60_000 }))] }));
      expect(spend).toEqual(zeroWith({ total: 6, byClass: { opus: 6 } }));
    });

    it('a turn that started exactly at the render, and a null turn time, are fresh', () => {
      const a = spendOf(facts([open(1, 1)], { live: [liveRow(1, 's', reading(2, { turn: { kind: 'read', turnAt: NOW - HOUR / 6, background: 0 } }))] }));
      const b = spendOf(facts([open(1, 1)], { live: [liveRow(1, 's', reading(2, { turn: { kind: 'read', turnAt: null, background: 0 } }))] }));
      expect(a).toEqual(zeroWith({ total: 2, byClass: { opus: 2 } }));
      expect(b).toEqual(zeroWith({ total: 2, byClass: { opus: 2 } }));
    });
  });

  describe('5. two open runs sharing one session', () => {
    it('count the session once, and the second run is neither summed again nor unmeasured', () => {
      const spend = spendOf(facts([open(1, 1), open(2, 2)], {
        live: [liveRow(1, 'sess-1', reading(10)), liveRow(2, 'sess-1', reading(10))],
      }));
      expect(spend).toEqual(zeroWith({ total: 10, byClass: { opus: 10 } }));
    });

    it('the first run in run order is the one counted when the two readings differ', () => {
      const spend = spendOf(facts([open(1, 1), open(2, 2)], {
        live: [liveRow(1, 'sess-1', reading(10, { class: 'opus' })), liveRow(2, 'sess-1', reading(30, { class: 'sonnet' }))],
      }));
      expect(spend).toEqual(zeroWith({ total: 10, byClass: { opus: 10 } }));
      const flipped = spendOf(facts([open(2, 2), open(1, 1)], {
        live: [liveRow(1, 'sess-1', reading(10, { class: 'opus' })), liveRow(2, 'sess-1', reading(30, { class: 'sonnet' }))],
      }));
      expect(flipped).toEqual(zeroWith({ total: 30, byClass: { sonnet: 30 } }));
    });

    it('a first run that fails a test is unmeasured, and the second, which passes, is counted', () => {
      const spend = spendOf(facts([open(1, 1), open(2, 2)], {
        live: [liveRow(1, 'sess-1', reading(10), { redispatched: true }), liveRow(2, 'sess-1', reading(12))],
      }));
      expect(spend).toEqual(zeroWith({ total: 12, byClass: { opus: 12 }, runsUnmeasured: 1 }));
    });

    it('a second run that fails a test is unmeasured even after the session was counted', () => {
      const spend = spendOf(facts([open(1, 1), open(2, 2)], {
        live: [liveRow(1, 'sess-1', reading(10)), liveRow(2, 'sess-1', reading(10), { redispatched: true })],
      }));
      expect(spend).toEqual(zeroWith({ total: 10, byClass: { opus: 10 }, runsUnmeasured: 1 }));
    });

    it('two different sessions are both summed', () => {
      const spend = spendOf(facts([open(1, 1), open(2, 2)], {
        live: [liveRow(1, 'sess-1', reading(10)), liveRow(2, 'sess-2', reading(4, { class: 'sonnet' }))],
      }));
      expect(spend).toEqual(zeroWith({ total: 14, byClass: { opus: 10, sonnet: 4 } }));
    });
  });

  it('6. an open run never dispatched is skipped: neither summed nor unmeasured', () => {
    const spend = spendOf(facts([open(1, 1, { dispatchedAt: null, state: 'planned' })], { live: [liveRow(1, 'sess-1', reading(10))] }));
    expect(spend).toEqual(ZERO);
    const none = spendOf(facts([open(1, 1, { dispatchedAt: null, state: 'planned' })], {}));
    expect(none).toEqual(ZERO);
  });

  it('6b. a dispatched open run in another open state (dispatched, awaiting-review) is judged like a working one', () => {
    const spend = spendOf(facts([open(1, 1, { state: 'dispatched' }), open(2, 2, { state: 'awaiting-review' })], {
      live: [liveRow(1, 'sess-1', reading(3)), liveRow(2, 'sess-2', reading(4))],
    }));
    expect(spend).toEqual(zeroWith({ total: 7, byClass: { opus: 7 } }));
  });

  it('7. mixed closed and open runs across two programmes: each entry is pinned and nothing leaks across', () => {
    const runs = [
      closed(1, 1, { program: 'prog-a' }), closed(2, 1, { program: 'prog-a', kind: 'review', reviews: 1 }),
      closed(3, 2, { program: 'prog-a' }),
      open(4, 3, { program: 'prog-a' }), open(5, 4, { program: 'prog-a' }),
      closed(6, 1, { program: 'prog-b' }), closed(7, 2, { program: 'prog-b' }),
      open(8, 3, { program: 'prog-b' }),
    ];
    const f = facts(runs, {
      spend: [measured(1, 10), measured(2, 2, 'sonnet'), spendRow(3, 'outside', null), measured(6, 100, 'sonnet'), measured(7, 20, null)],
      live: [
        liveRow(4, 'sess-a', reading(5)), liveRow(5, 'sess-a2', reading(5), { redispatched: true }),
        liveRow(8, 'sess-b', reading(50, { class: 'sonnet' })),
      ],
    }, { programmes: [prog('prog-a'), prog('prog-b')], ranks: [rank('prog-a', 1), rank('prog-b', 2)] });
    expect(spendOf(f, 'prog-a')).toEqual({
      total: 17, byClass: { opus: 15, sonnet: 2 }, perWaveMedian: 12, wavesMeasured: 1, wavesUnmeasured: 1, runsUnmeasured: 2, ...FLAGS,
    });
    expect(spendOf(f, 'prog-b')).toEqual({
      total: 170, byClass: { sonnet: 150, unknown: 20 }, perWaveMedian: 20, wavesMeasured: 2, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS,
    });
  });

  it('7b. a session shared by open runs of two programmes is counted in each programme (the once-per-session set is per entry)', () => {
    const runs = [open(1, 1, { program: 'prog-a' }), open(2, 1, { program: 'prog-b' })];
    const f = facts(runs, { live: [liveRow(1, 'sess-x', reading(8)), liveRow(2, 'sess-x', reading(8))] },
      { programmes: [prog('prog-a'), prog('prog-b')], ranks: [rank('prog-a', 1), rank('prog-b', 2)] });
    expect(spendOf(f, 'prog-a')).toEqual(zeroWith({ total: 8, byClass: { opus: 8 } }));
    expect(spendOf(f, 'prog-b')).toEqual(zeroWith({ total: 8, byClass: { opus: 8 } }));
  });

  describe('8. the per-wave median and wave counts', () => {
    it('a wave sums its work run and its review runs, and the median is nearest-rank over the measured waves', () => {
      const runs = [
        closed(1, 1), closed(2, 1, { kind: 'review', reviews: 1 }), closed(3, 1, { kind: 'review', reviews: 1 }),
        closed(4, 2), closed(5, 3), closed(6, 4),
      ];
      const spend = spendOf(facts(runs, { spend: [
        measured(1, 4), measured(2, 1), measured(3, 1), measured(4, 8), measured(5, 2), spendRow(6, 'absent', null),
      ] }));
      // waves: 1 -> 6, 2 -> 8, 3 -> 2; wave 4 has no measured row. Median of [2, 6, 8] is 6.
      expect(spend).toEqual({
        total: 16, byClass: { opus: 16 }, perWaveMedian: 6, wavesMeasured: 3, wavesUnmeasured: 1, runsUnmeasured: 1, ...FLAGS,
      });
    });

    it('a wave whose review run has no row is unmeasured as a wave, though its work run is summed', () => {
      const runs = [closed(1, 1), closed(2, 1, { kind: 'review', reviews: 1 }), closed(3, 2)];
      const spend = spendOf(facts(runs, { spend: [measured(1, 4), measured(3, 9)] }));
      expect(spend).toEqual({
        total: 13, byClass: { opus: 13 }, perWaveMedian: 9, wavesMeasured: 1, wavesUnmeasured: 1, runsUnmeasured: 1, ...FLAGS,
      });
    });

    it('a run closed before the 28-day window is summed in the total but is no wave of the median', () => {
      const runs = [closed(1, 1), closed(2, 2, { closedAt: NOW - 40 * DAY })];
      const spend = spendOf(facts(runs, { spend: [measured(1, 3), measured(2, 100)] }));
      expect(spend).toEqual({
        total: 103, byClass: { opus: 103 }, perWaveMedian: 3, wavesMeasured: 1, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS,
      });
    });

    it('a failed work run closed in the window counts as a wave', () => {
      const runs = [closed(1, 1, { state: 'failed' }), closed(2, 2)];
      const spend = spendOf(facts(runs, { spend: [measured(1, 5), measured(2, 7)] }));
      expect(spend).toEqual({
        total: 12, byClass: { opus: 12 }, perWaveMedian: 5, wavesMeasured: 2, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS,
      });
    });

    it('open runs summed from a live reading are never a wave of the median', () => {
      const spend = spendOf(facts([closed(1, 1), open(2, 2)], { spend: [measured(1, 3)], live: [liveRow(2, 'sess-2', reading(40))] }));
      expect(spend).toEqual({
        total: 43, byClass: { opus: 43 }, perWaveMedian: 3, wavesMeasured: 1, wavesUnmeasured: 0, runsUnmeasured: 0, ...FLAGS,
      });
    });
  });

  describe('9. nothing to sum', () => {
    it('a programme with no runs in the facts is not listed, so it has no entry and no spend', () => {
      const view = portfolioFor(facts([], {}), NOW);
      expect(view.programmes).toEqual([]);
    });

    it('a listed programme whose only run is an unknown kind answers the zero spend object', () => {
      expect(spendOf(facts([open(1, 1, { kind: 'unknown' as PortfolioRun['kind'] })], {}))).toEqual(ZERO);
    });

    it('a listed programme with an open run and empty w2 lists counts the dispatched run unmeasured', () => {
      expect(spendOf(facts([open(1, 1)], {}))).toEqual(zeroWith({ runsUnmeasured: 1 }));
    });

    it('a listed programme with a closed run and empty w2 lists counts it unmeasured, as a wave too', () => {
      expect(spendOf(facts([closed(1, 1)], {}))).toEqual(zeroWith({ runsUnmeasured: 1, wavesUnmeasured: 1 }));
    });
  });
});
