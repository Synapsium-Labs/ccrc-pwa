// Overlord W2, overlaps PR B (plan w2-overlaps.md, Tasks 6 and 7, questions 1, 12 and 13): the cases over
// `goalsConflictAsks`, `pairRulingVerdict`, `pairsForOperator`, `pairRateOf` and `pairOperatorAnswer`, each over
// hand-built facts. `overlaps-b-deciders.test.ts` runs them against the real module and the mutant sets against each
// mutant, so one list of cases is both the suite and the mutation floor's judge. The expected answers come from the
// plan's rules, written without reading the implementation. Rulings of the coordinator folded in: an ask's signal is
// `<tokenOf(key, episode)>: <n> A, B, A claim round trips within <days> days` (no `pair:` prefix, no raw key, no slug;
// `goalsConflictAsks` takes `tokenOf` as its fourth argument), and `pairRulingVerdict` answers `unreadable` (not
// `unrulable`) for a standing row this build cannot read; `unrulable` stays for a readable overlap row.
import { expect, vi } from 'vitest';
import {
  pairKeyOf, GOAL_CONFLICT_WINDOW_DAYS, PAIR_RATE_WEEKS, type PairEvidence, type PairKind,
} from '../../shared/programmeFacts.js';
import type * as Overlaps from '../src/coord/overlaps.js';
import type { StandingPairRow, PairMoves } from '../src/coord/overlaps.js';

export type OverlapsBModule = Pick<typeof Overlaps,
  'goalsConflictAsks' | 'pairRulingVerdict' | 'pairsForOperator' | 'pairRateOf' | 'pairOperatorAnswer'>;
export interface OverlapsBCase { name: string; run: (m: OverlapsBModule) => void }

type Open = PairMoves['open'][number];
type Row = 'off' | 'shadow' | 'armed' | 'unreadable';
type Goals = { readonly inShort: string | null; readonly doneWhen: readonly string[] | null } | 'unmeasured';

const DAY = 24 * 3_600_000;

const evidence = (triples = 2): PairEvidence => ({
  sources: ['claim-history'], paths: [], pathsCut: false, claimIds: [], prs: [], triples, hotPaths: [],
});

function entry(kind: PairKind, x: string, y: string, episode = 1, triples = kind === 'goal-conflict' ? 2 : 0): Open {
  const key = pairKeyOf(kind, x, y);
  const [a, b] = x < y ? [x, y] : [y, x];
  return {
    sighting: { key, kind, a, b, evidence: evidence(triples), newestAt: 1000 },
    episode, goalsA: null, goalsB: null,
  };
}

function goalsMap(m: Record<string, Goals>): (slug: string) => Goals {
  return (slug) => m[slug] ?? 'unmeasured';
}
const GOALS: Record<string, Goals> = {
  'prog-a': { inShort: 'Ship A', doneWhen: ['A one', 'A two'] },
  'prog-b': { inShort: 'Ship B', doneWhen: ['B one'] },
  'prog-c': { inShort: 'Ship C', doneWhen: null },
};

function row(kind: PairKind, x: string, y: string, episode: number, over: Partial<StandingPairRow> = {}): StandingPairRow {
  const [a, b] = x < y ? [x, y] : [y, x];
  return {
    id: episode, key: pairKeyOf(kind, x, y), kind, a, b, episode, firstSeenAt: 1000, lastSeenAt: 2000,
    evidence: evidence(kind === 'goal-conflict' ? 2 : 0), goalsA: null, goalsB: null, ruled: null, ...over,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// goalsConflictAsks

const tok = (key: string, episode: number): string => `T<${key}#${episode}>`;

const OPENED_ONE = [entry('goal-conflict', 'prog-a', 'prog-b')];

const POOL: Open[] = [
  entry('goal-conflict', 'prog-a', 'prog-b', 1),
  entry('goal-conflict', 'prog-b', 'prog-c', 2),
  entry('goal-conflict', 'prog-a', 'prog-x', 3),
  entry('overlap', 'prog-a', 'prog-b', 1),
  entry('overlap', 'prog-b', 'prog-c', 1),
];
const SUBSETS: Open[][] = [];
for (let mask = 0; mask < 1 << POOL.length; mask++) SUBSETS.push(POOL.filter((_, i) => (mask >> i) & 1));

export const ASK_CASES: OverlapsBCase[] = [
  ...(['off', 'unreadable'] as const).map((r): OverlapsBCase => ({
    name: `${r}: no asks, unmeasured 0, goalsOf never called, whatever opened holds`,
    run: (m) => {
      const spy = vi.fn(goalsMap(GOALS));
      expect(m.goalsConflictAsks(OPENED_ONE, r, spy, tok)).toEqual({ asks: [], unmeasured: 0 });
      expect(spy).not.toHaveBeenCalled();
      const spy2 = vi.fn((): Goals => 'unmeasured');
      expect(m.goalsConflictAsks(OPENED_ONE, r, spy2, tok)).toEqual({ asks: [], unmeasured: 0 });
      expect(spy2).not.toHaveBeenCalled();
      expect(m.goalsConflictAsks([], r, spy, tok)).toEqual({ asks: [], unmeasured: 0 });
    },
  })),
  ...(['off', 'unreadable'] as const).map((r): OverlapsBCase => ({
    name: `${r}: tokenOf is never called`,
    run: (m) => {
      const tspy = vi.fn(tok);
      m.goalsConflictAsks(OPENED_ONE, r, goalsMap(GOALS), tspy);
      m.goalsConflictAsks(SUBSETS[SUBSETS.length - 1]!, r, goalsMap(GOALS), tspy);
      expect(tspy).not.toHaveBeenCalled();
    },
  })),
  ...(['shadow', 'armed'] as const).flatMap((r): OverlapsBCase[] => [
    {
      name: `${r}: one ask for a goal-conflict entry`,
      run: (m) => {
        const res = m.goalsConflictAsks(OPENED_ONE, r, goalsMap(GOALS), tok);
        expect(res.unmeasured).toBe(0);
        expect(res.asks).toHaveLength(1);
        expect(res.asks[0]?.key).toBe('goal-conflict:prog-a:prog-b');
      },
    },
    {
      name: `${r}: an empty opened gives nothing`,
      run: (m) => {
        expect(m.goalsConflictAsks([], r, goalsMap(GOALS), tok)).toEqual({ asks: [], unmeasured: 0 });
      },
    },
    {
      name: `${r}: an overlap entry gives no ask and is not counted, goalsOf not asked for it`,
      run: (m) => {
        const spy = vi.fn((): Goals => 'unmeasured');
        expect(m.goalsConflictAsks([entry('overlap', 'prog-a', 'prog-b')], r, spy, tok)).toEqual({ asks: [], unmeasured: 0 });
        expect(spy).not.toHaveBeenCalled();
      },
    },
  ]),
  {
    name: 'ask: key, episode, refs, exact fields and signal',
    run: (m) => {
      const e = entry('goal-conflict', 'prog-a', 'prog-b', 3, 2);
      const res = m.goalsConflictAsks([e], 'armed', goalsMap(GOALS), tok);
      expect(res.asks).toEqual([{
        key: 'goal-conflict:prog-a:prog-b',
        episode: 3,
        fields: {
          a: 'Ship A\nDone when: A one\nDone when: A two',
          b: 'Ship B\nDone when: B one',
          signal: `T<goal-conflict:prog-a:prog-b#3>: 2 A, B, A claim round trips within ${GOAL_CONFLICT_WINDOW_DAYS} days`,
        },
        refs: { a: 'prog-a', b: 'prog-b' },
      }]);
    },
  },
  {
    name: 'ask: signal text carries the triples count and the window of 14 days',
    run: (m) => {
      const e = entry('goal-conflict', 'prog-a', 'prog-b', 1, 5);
      const res = m.goalsConflictAsks([e], 'shadow', goalsMap(GOALS), tok);
      expect(res.asks[0]?.fields.signal).toBe('T<goal-conflict:prog-a:prog-b#1>: 5 A, B, A claim round trips within 14 days');
    },
  },
  {
    name: 'ask: the signal is the token and the round-trip text only, no slug and no kind word',
    run: (m) => {
      const e = entry('goal-conflict', 'prog-a', 'prog-b', 1, 2);
      const res = m.goalsConflictAsks([e], 'armed', goalsMap(GOALS), () => 'abc123');
      const signal = res.asks[0]?.fields.signal;
      expect(signal).toBe(`abc123: 2 A, B, A claim round trips within ${GOAL_CONFLICT_WINDOW_DAYS} days`);
      expect(signal).not.toContain('prog-a');
      expect(signal).not.toContain('prog-b');
      expect(signal).not.toContain('goal-conflict');
      expect(signal).not.toContain('pair:');
    },
  },
  {
    name: 'tokenOf is called with (key, episode) exactly once per ask made',
    run: (m) => {
      const tspy = vi.fn(tok);
      const opened = [
        entry('goal-conflict', 'prog-a', 'prog-b', 6),
        entry('goal-conflict', 'prog-a', 'prog-x', 2),     // prog-x unmeasured
        entry('overlap', 'prog-b', 'prog-c', 1),
      ];
      const res = m.goalsConflictAsks(opened, 'armed', goalsMap(GOALS), tspy);
      expect(res.asks).toHaveLength(1);
      expect(res.unmeasured).toBe(1);
      expect(tspy).toHaveBeenCalledTimes(1);
      expect(tspy).toHaveBeenCalledWith('goal-conflict:prog-a:prog-b', 6);
    },
  },
  {
    name: 'ask: two episodes of one key never share a signal',
    run: (m) => {
      const res = m.goalsConflictAsks(
        [entry('goal-conflict', 'prog-a', 'prog-b', 1), entry('goal-conflict', 'prog-a', 'prog-b', 2)],
        'armed', goalsMap(GOALS), tok);
      expect(res.asks.map((a) => a.fields.signal)).toEqual([
        'T<goal-conflict:prog-a:prog-b#1>: 2 A, B, A claim round trips within 14 days',
        'T<goal-conflict:prog-a:prog-b#2>: 2 A, B, A claim round trips within 14 days',
      ]);
      expect(res.asks.map((a) => a.episode)).toEqual([1, 2]);
    },
  },
  {
    name: 'ask: the fields come from goalsOf of a and of b (a is the sighting a)',
    run: (m) => {
      const res = m.goalsConflictAsks([entry('goal-conflict', 'prog-b', 'prog-c')], 'armed', goalsMap(GOALS), tok);
      expect(res.asks[0]?.refs).toEqual({ a: 'prog-b', b: 'prog-c' });
      expect(res.asks[0]?.fields.a).toBe('Ship B\nDone when: B one');
      expect(res.asks[0]?.fields.b).toBe('Ship C');
    },
  },
  {
    name: 'ask: inShort null is left out; empty and null doneWhen add nothing',
    run: (m) => {
      const g: Record<string, Goals> = {
        'prog-a': { inShort: null, doneWhen: ['only item'] },
        'prog-b': { inShort: 'Line', doneWhen: [] },
      };
      const res = m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], 'armed', goalsMap(g), tok);
      expect(res.asks[0]?.fields.a).toBe('Done when: only item');
      expect(res.asks[0]?.fields.b).toBe('Line');
    },
  },
  {
    name: 'ask: both null gives the empty string',
    run: (m) => {
      const g: Record<string, Goals> = {
        'prog-a': { inShort: null, doneWhen: null },
        'prog-b': { inShort: null, doneWhen: [] },
      };
      const res = m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], 'armed', goalsMap(g), tok);
      expect(res.asks[0]?.fields.a).toBe('');
      expect(res.asks[0]?.fields.b).toBe('');
    },
  },
  {
    name: 'unmeasured on a gives no ask and counts one',
    run: (m) => {
      const g: Record<string, Goals> = { 'prog-b': GOALS['prog-b']! };
      expect(m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], 'armed', goalsMap(g), tok))
        .toEqual({ asks: [], unmeasured: 1 });
    },
  },
  {
    name: 'unmeasured on b gives no ask and counts one',
    run: (m) => {
      const g: Record<string, Goals> = { 'prog-a': GOALS['prog-a']! };
      expect(m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], 'shadow', goalsMap(g), tok))
        .toEqual({ asks: [], unmeasured: 1 });
    },
  },
  {
    name: 'both unmeasured still counts one for the entry',
    run: (m) => {
      expect(m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], 'armed', () => 'unmeasured', tok))
        .toEqual({ asks: [], unmeasured: 1 });
    },
  },
  {
    name: 'mixed entries: asks in opened order, overlaps skipped, unmeasured counted per entry',
    run: (m) => {
      const opened = [
        entry('goal-conflict', 'prog-b', 'prog-c', 4),
        entry('overlap', 'prog-a', 'prog-b'),
        entry('goal-conflict', 'prog-a', 'prog-x', 1),     // prog-x unmeasured
        entry('goal-conflict', 'prog-a', 'prog-b', 2),
        entry('overlap', 'prog-a', 'prog-c'),
        entry('goal-conflict', 'prog-a', 'prog-y', 9),     // prog-y unmeasured
      ];
      const res = m.goalsConflictAsks(opened, 'armed', goalsMap(GOALS), tok);
      expect(res.unmeasured).toBe(2);
      expect(res.asks.map((a) => [a.key, a.episode])).toEqual([
        ['goal-conflict:prog-b:prog-c', 4],
        ['goal-conflict:prog-a:prog-b', 2],
      ]);
    },
  },
  {
    name: 'goalsOf is asked for a and b of a goal-conflict entry under shadow and armed',
    run: (m) => {
      for (const r of ['shadow', 'armed'] as const) {
        const spy = vi.fn(goalsMap(GOALS));
        m.goalsConflictAsks([entry('goal-conflict', 'prog-a', 'prog-b')], r, spy, tok);
        expect(spy).toHaveBeenCalledWith('prog-a');
        expect(spy).toHaveBeenCalledWith('prog-b');
      }
    },
  },
  {
    name: 'monotonicity: off -> shadow never removes an ask (every subset)',
    run: (m) => {
      const gf = goalsMap(GOALS);
      for (const s of SUBSETS) {
        const off = m.goalsConflictAsks(s, 'off', gf, tok).asks.map((a) => a.key + '#' + a.episode);
        const sh = m.goalsConflictAsks(s, 'shadow', gf, tok).asks.map((a) => a.key + '#' + a.episode);
        for (const k of off) expect(sh).toContain(k);
      }
    },
  },
  {
    name: 'monotonicity: shadow and armed answer the same for every subset',
    run: (m) => {
      const gf = goalsMap(GOALS);
      for (const s of SUBSETS) expect(m.goalsConflictAsks(s, 'armed', gf, tok)).toEqual(m.goalsConflictAsks(s, 'shadow', gf, tok));
    },
  },
  {
    name: 'monotonicity: adding an overlap entry never adds an ask or an unmeasured count',
    run: (m) => {
      const gf = goalsMap(GOALS);
      for (const s of SUBSETS) {
        for (const r of ['off', 'shadow', 'armed', 'unreadable'] as const satisfies readonly Row[]) {
          const base = m.goalsConflictAsks(s, r, gf, tok);
          const more = m.goalsConflictAsks([...s, entry('overlap', 'prog-a', 'prog-c', 7)], r, gf, tok);
          expect(more).toEqual(base);
        }
      }
    },
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// pairRulingVerdict

const K = pairKeyOf('goal-conflict', 'prog-a', 'prog-b');
const KO = pairKeyOf('overlap', 'prog-a', 'prog-b');
const NONE = { rows: [] as StandingPairRow[], unreadable: [] as { key: string }[] };

export const RULING_CASES: OverlapsBCase[] = [
  {
    name: '1: nothing anywhere for the key is missing',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, NONE, new Map())).toEqual({ ok: false, why: 'missing' });
    },
  },
  {
    name: '1: rows and newest of other keys never change it',
    run: (m) => {
      const standing = {
        rows: [row('goal-conflict', 'prog-a', 'prog-c', 1), row('overlap', 'prog-a', 'prog-b', 1)],
        unreadable: [{ key: pairKeyOf('goal-conflict', 'prog-b', 'prog-c') }],
      };
      const newest = new Map([['goal-conflict:prog-a:prog-c', 1], [KO, 4]]);
      expect(m.pairRulingVerdict(K, 1, standing, newest)).toEqual({ ok: false, why: 'missing' });
    },
  },
  {
    name: '2: an unreadable entry for the key is unreadable',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [], unreadable: [{ key: K }] }, new Map()))
        .toEqual({ ok: false, why: 'unreadable' });
    },
  },
  {
    name: '2: an unreadable entry wins over newest having the key',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [], unreadable: [{ key: K }] }, new Map([[K, 3]])))
        .toEqual({ ok: false, why: 'unreadable' });
    },
  },
  {
    name: '2: an unreadable entry wins over a readable standing row of the right episode',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [row('goal-conflict', 'prog-a', 'prog-b', 1)], unreadable: [{ key: K }] }, new Map([[K, 1]])))
        .toEqual({ ok: false, why: 'unreadable' });
    },
  },
  {
    name: '2 comes before 5: an unreadable entry beside a readable overlap row of the same key and episode is unreadable',
    run: (m) => {
      expect(m.pairRulingVerdict(KO, 1, { rows: [row('overlap', 'prog-a', 'prog-b', 1)], unreadable: [{ key: KO }] }, new Map([[KO, 1]])))
        .toEqual({ ok: false, why: 'unreadable' });
    },
  },
  {
    name: '2: an unreadable entry among others still matches by key',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [], unreadable: [{ key: KO }, { key: K }] }, new Map()))
        .toEqual({ ok: false, why: 'unreadable' });
    },
  },
  {
    name: '2: an unreadable entry of another key does not make this key unreadable',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [], unreadable: [{ key: KO }] }, new Map()))
        .toEqual({ ok: false, why: 'missing' });
    },
  },
  {
    name: '3: only closed episodes (newest has the key, no standing row) is changed with standing null',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 2, NONE, new Map([[K, 2]]))).toEqual({ ok: false, why: 'changed', standing: null });
      expect(m.pairRulingVerdict(K, 1, NONE, new Map([[K, 5]]))).toEqual({ ok: false, why: 'changed', standing: null });
    },
  },
  {
    name: '3: a standing row of another key does not stand in',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [row('goal-conflict', 'prog-a', 'prog-c', 1)], unreadable: [] }, new Map([[K, 1]])))
        .toEqual({ ok: false, why: 'changed', standing: null });
    },
  },
  {
    name: '4: a standing row of another episode is changed with its episode (older asked)',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 1, { rows: [row('goal-conflict', 'prog-a', 'prog-b', 3)], unreadable: [] }, new Map([[K, 3]])))
        .toEqual({ ok: false, why: 'changed', standing: 3 });
    },
  },
  {
    name: '4: and when a newer episode is asked than the standing one',
    run: (m) => {
      expect(m.pairRulingVerdict(K, 9, { rows: [row('goal-conflict', 'prog-a', 'prog-b', 3)], unreadable: [] }, new Map([[K, 3]])))
        .toEqual({ ok: false, why: 'changed', standing: 3 });
    },
  },
  {
    name: '4 comes before 5: an overlap row of another episode is changed, not unrulable',
    run: (m) => {
      expect(m.pairRulingVerdict(KO, 1, { rows: [row('overlap', 'prog-a', 'prog-b', 2)], unreadable: [] }, new Map([[KO, 2]])))
        .toEqual({ ok: false, why: 'changed', standing: 2 });
    },
  },
  {
    name: '5: an overlap row of the asked episode is unrulable',
    run: (m) => {
      expect(m.pairRulingVerdict(KO, 1, { rows: [row('overlap', 'prog-a', 'prog-b', 1)], unreadable: [] }, new Map([[KO, 1]])))
        .toEqual({ ok: false, why: 'unrulable' });
    },
  },
  {
    name: '6: a goal-conflict row of the asked episode is ok with the row',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 2);
      expect(m.pairRulingVerdict(K, 2, { rows: [r], unreadable: [] }, new Map([[K, 2]]))).toEqual({ ok: true, row: r });
    },
  },
  {
    name: '6: already ruled is still ok (a re-rule is allowed)',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 2, { ruled: { choice: 'a-first', at: 5, by: 'op-a' } });
      expect(m.pairRulingVerdict(K, 2, { rows: [r], unreadable: [] }, new Map([[K, 2]]))).toEqual({ ok: true, row: r });
    },
  },
  {
    name: '6: a row ruled unreadable is still ok too',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 1, { ruled: 'unreadable' });
      expect(m.pairRulingVerdict(K, 1, { rows: [r], unreadable: [] }, new Map([[K, 1]]))).toEqual({ ok: true, row: r });
    },
  },
  {
    name: '6: it returns the row of the key among rows of other keys',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 1);
      const rows = [row('goal-conflict', 'prog-a', 'prog-c', 1), r, row('overlap', 'prog-a', 'prog-b', 1)];
      expect(m.pairRulingVerdict(K, 1, { rows, unreadable: [{ key: 'goal-conflict:prog-b:prog-c' }] }, new Map([[K, 1]])))
        .toEqual({ ok: true, row: r });
    },
  },
  {
    name: 'a standing row with no newest entry still answers by the row (rows decide 3 to 6)',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 1);
      expect(m.pairRulingVerdict(K, 1, { rows: [r], unreadable: [] }, new Map())).toEqual({ ok: true, row: r });
    },
  },
  {
    name: 'a standing row with no newest entry is not missing (rule 1 needs all three absent)',
    run: (m) => {
      const r = row('goal-conflict', 'prog-a', 'prog-b', 4);
      expect(m.pairRulingVerdict(K, 1, { rows: [r], unreadable: [] }, new Map()))
        .toEqual({ ok: false, why: 'changed', standing: 4 });
    },
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// pairsForOperator

const RULED = { choice: 'both-stand', at: 1, by: 'op-a' } as const;
const ids = (rs: readonly StandingPairRow[]) => rs.map((r) => r.id);
const mk = (id: number, kind: PairKind, x: string, y: string, over: Partial<StandingPairRow> = {}): StandingPairRow =>
  row(kind, x, y, 1, { id, ...over });
const perms = (xs: StandingPairRow[]): StandingPairRow[][] =>
  xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));

export const ORDER_CASES: OverlapsBCase[] = [
  {
    name: 'an empty input gives an empty array',
    run: (m) => {
      expect(m.pairsForOperator([])).toEqual([]);
    },
  },
  {
    name: 'goal conflicts come before overlaps whatever the other keys say',
    run: (m) => {
      const rs = [
        mk(1, 'overlap', 'prog-a', 'prog-b', { firstSeenAt: 1 }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 9000, ruled: RULED }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([2, 1]);
    },
  },
  {
    name: 'within a kind unruled (null) come before ruled',
    run: (m) => {
      const rs = [
        mk(1, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 1, ruled: RULED }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-c', { firstSeenAt: 500, ruled: null }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([2, 1]);
    },
  },
  {
    name: 'an unreadably ruled row counts as not readably ruled: before ruled ones, and level with null ones',
    run: (m) => {
      const rs = [
        mk(1, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 1, ruled: RULED }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-c', { firstSeenAt: 600, ruled: 'unreadable' }),
        mk(3, 'goal-conflict', 'prog-b', 'prog-c', { firstSeenAt: 500, ruled: null }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([3, 2, 1]);
    },
  },
  {
    name: 'the ruled split is inside the kind: a ruled goal conflict precedes an unruled overlap',
    run: (m) => {
      const rs = [
        mk(1, 'overlap', 'prog-a', 'prog-b', { firstSeenAt: 1, ruled: null }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 2, ruled: RULED }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([2, 1]);
    },
  },
  {
    name: 'then firstSeenAt ascending',
    run: (m) => {
      const rs = [
        mk(1, 'overlap', 'prog-a', 'prog-b', { firstSeenAt: 300 }),
        mk(2, 'overlap', 'prog-a', 'prog-c', { firstSeenAt: 100 }),
        mk(3, 'overlap', 'prog-b', 'prog-c', { firstSeenAt: 200 }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([2, 3, 1]);
    },
  },
  {
    name: 'then key ascending when firstSeenAt ties',
    run: (m) => {
      const rs = [
        mk(1, 'goal-conflict', 'prog-b', 'prog-c', { firstSeenAt: 100 }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-c', { firstSeenAt: 100 }),
        mk(3, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 100 }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([3, 2, 1]);
    },
  },
  {
    name: 'firstSeenAt outranks key',
    run: (m) => {
      const rs = [
        mk(1, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 200 }),
        mk(2, 'goal-conflict', 'prog-b', 'prog-c', { firstSeenAt: 100 }),
      ];
      expect(ids(m.pairsForOperator(rs))).toEqual([2, 1]);
    },
  },
  {
    name: 'a full mix in every input order gives one answer',
    run: (m) => {
      const rs = [
        mk(1, 'goal-conflict', 'prog-a', 'prog-b', { firstSeenAt: 50, ruled: RULED }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-c', { firstSeenAt: 90 }),
        mk(3, 'goal-conflict', 'prog-b', 'prog-c', { firstSeenAt: 90 }),
        mk(4, 'overlap', 'prog-a', 'prog-b', { firstSeenAt: 10, ruled: RULED }),
        mk(5, 'overlap', 'prog-a', 'prog-c', { firstSeenAt: 20, ruled: 'unreadable' }),
        mk(6, 'overlap', 'prog-b', 'prog-c', { firstSeenAt: 15 }),
      ];
      const want = [2, 3, 1, 6, 5, 4];
      // 720 permutations of six rows: every one must sort to the same list
      for (const p of perms(rs)) expect(ids(m.pairsForOperator(p))).toEqual(want);
    },
  },
  {
    name: 'returns a new array and does not mutate the input',
    run: (m) => {
      const rs = [
        mk(1, 'overlap', 'prog-a', 'prog-b', { firstSeenAt: 300 }),
        mk(2, 'goal-conflict', 'prog-a', 'prog-c', { firstSeenAt: 100 }),
      ];
      const before = [...rs];
      const out = m.pairsForOperator(rs);
      expect(out).not.toBe(rs);
      expect(rs).toEqual(before);
      expect(rs.map((r) => r.id)).toEqual([1, 2]);
      expect(out.map((r) => r.id)).toEqual([2, 1]);
    },
  },
  {
    name: 'the rows themselves are passed through, not copied into other shapes',
    run: (m) => {
      const r = mk(1, 'overlap', 'prog-a', 'prog-b');
      expect(m.pairsForOperator([r])[0]).toEqual(r);
    },
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// pairRateOf

const NOW = 100 * DAY + 12_345;
const at = (days: number) => NOW - days * DAY;           // exactly `days` whole days old
const rate = (m: OverlapsBModule, rows: { kind: string; firstSeenAt: number }[]) => m.pairRateOf(rows, NOW);
const opened = (r: ReturnType<OverlapsBModule['pairRateOf']>) => r.map((w) => [w.opened.overlap, w.opened['goal-conflict']]);

export const RATE_CASES: OverlapsBCase[] = [
  {
    name: 'no rows: PAIR_RATE_WEEKS entries, newest week first, both kind keys at 0',
    run: (m) => {
      const r = rate(m, []);
      expect(PAIR_RATE_WEEKS).toBe(4);
      expect(r).toHaveLength(PAIR_RATE_WEEKS);
      for (let i = 0; i < PAIR_RATE_WEEKS; i++) {
        expect(r[i]).toEqual({ weekEndsAt: NOW - i * 7 * DAY, opened: { overlap: 0, 'goal-conflict': 0 } });
      }
    },
  },
  {
    name: 'weekEndsAt steps back one week per entry',
    run: (m) => {
      const r = rate(m, []);
      expect(r[0]?.weekEndsAt).toBe(NOW);
      expect(r[1]?.weekEndsAt).toBe(NOW - 7 * DAY);
      expect(r[3]?.weekEndsAt).toBe(NOW - 3 * 7 * DAY);
    },
  },
  {
    name: 'age 0 is in the newest week',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: NOW }]))).toEqual([[1, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'an age under a day (a partial day) is still the newest week',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: NOW - DAY + 1 }]))).toEqual([[0, 1], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'day 6 is the newest week, day 7 the second',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(6) }]))).toEqual([[1, 0], [0, 0], [0, 0], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(7) }]))).toEqual([[0, 0], [1, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: '6 days and 23 hours still floors to day 6',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: NOW - 7 * DAY + 1 }]))).toEqual([[1, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'day 13 second week, day 14 third week, day 20 third, day 21 fourth',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: at(13) }]))).toEqual([[0, 0], [0, 1], [0, 0], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: at(14) }]))).toEqual([[0, 0], [0, 0], [0, 1], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: at(20) }]))).toEqual([[0, 0], [0, 0], [0, 1], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: at(21) }]))).toEqual([[0, 0], [0, 0], [0, 0], [0, 1]]);
    },
  },
  {
    name: 'day 27 is the fourth week, day 28 is counted nowhere',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(27) }]))).toEqual([[0, 0], [0, 0], [0, 0], [1, 0]]);
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(28) }]))).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(400) }]))).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'a negative age (firstSeenAt after now) is counted nowhere',
    run: (m) => {
      expect(opened(rate(m, [{ kind: 'overlap', firstSeenAt: NOW + 1 }]))).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
      expect(opened(rate(m, [{ kind: 'goal-conflict', firstSeenAt: NOW + 3 * DAY }]))).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'an unknown kind is counted nowhere and adds no key',
    run: (m) => {
      const r = rate(m, [{ kind: 'mystery', firstSeenAt: at(1) }, { kind: '', firstSeenAt: at(8) }]);
      expect(opened(r)).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
      for (const w of r) expect(Object.keys(w.opened).sort()).toEqual(['goal-conflict', 'overlap']);
    },
  },
  {
    name: 'an inherited Object property name as kind is not a kind',
    run: (m) => {
      const r = rate(m, [{ kind: 'toString', firstSeenAt: at(1) }, { kind: '__proto__', firstSeenAt: at(1) }]);
      expect(opened(r)).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'both kind keys are present at 0 in every week even when only one kind occurs',
    run: (m) => {
      const r = rate(m, [{ kind: 'overlap', firstSeenAt: at(2) }]);
      for (const w of r) expect(Object.keys(w.opened).sort()).toEqual(['goal-conflict', 'overlap']);
      expect(r[1]?.opened).toEqual({ overlap: 0, 'goal-conflict': 0 });
    },
  },
  {
    name: 'counts per kind and per week for a mix',
    run: (m) => {
      const rows = [
        { kind: 'overlap', firstSeenAt: at(0) }, { kind: 'overlap', firstSeenAt: at(3) }, { kind: 'goal-conflict', firstSeenAt: at(5) },
        { kind: 'overlap', firstSeenAt: at(9) }, { kind: 'goal-conflict', firstSeenAt: at(10) }, { kind: 'goal-conflict', firstSeenAt: at(12) },
        { kind: 'overlap', firstSeenAt: at(15) },
        { kind: 'goal-conflict', firstSeenAt: at(25) }, { kind: 'goal-conflict', firstSeenAt: at(26) },
        { kind: 'overlap', firstSeenAt: at(30) },          // outside
        { kind: 'overlap', firstSeenAt: NOW + DAY },       // future
        { kind: 'nope', firstSeenAt: at(1) },              // unknown kind
      ];
      expect(opened(rate(m, rows))).toEqual([[2, 1], [1, 2], [1, 0], [0, 2]]);
    },
  },
  {
    name: 'rows with the same firstSeenAt are each counted (no dedupe)',
    run: (m) => {
      expect(opened(rate(m, [
        { kind: 'overlap', firstSeenAt: at(1) }, { kind: 'overlap', firstSeenAt: at(1) }, { kind: 'overlap', firstSeenAt: at(1) },
      ]))).toEqual([[3, 0], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'extra fields on a row (a closed one) change nothing: closed rows count like any other',
    run: (m) => {
      const closed = { kind: 'goal-conflict', firstSeenAt: at(2), closedAt: at(1), closedWhy: 'lapsed' };
      expect(opened(rate(m, [closed]))).toEqual([[0, 1], [0, 0], [0, 0], [0, 0]]);
    },
  },
  {
    name: 'every whole-day age from 0 to 31 lands in the week floor(day/7) or nowhere',
    run: (m) => {
      for (let d = 0; d < 32; d++) {
        const want = Math.floor(d / 7);
        const got = opened(rate(m, [{ kind: 'overlap', firstSeenAt: at(d) }]));
        for (let w = 0; w < PAIR_RATE_WEEKS; w++) expect(got[w]).toEqual([w === want ? 1 : 0, 0]);
      }
    },
  },
  {
    name: 'the answer does not depend on the order of the rows',
    run: (m) => {
      const rows = [
        { kind: 'overlap', firstSeenAt: at(0) }, { kind: 'goal-conflict', firstSeenAt: at(8) }, { kind: 'overlap', firstSeenAt: at(16) },
      ];
      expect(rate(m, [...rows].reverse())).toEqual(rate(m, rows));
    },
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// pairOperatorAnswer

export const ANSWER_CASES: OverlapsBCase[] = [
  {
    name: 'null for no ruling',
    run: (m) => {
      expect(m.pairOperatorAnswer(null)).toBeNull();
    },
  },
  {
    name: "null for 'unreadable'",
    run: (m) => {
      expect(m.pairOperatorAnswer('unreadable')).toBeNull();
    },
  },
  {
    name: 'both-stand is false',
    run: (m) => {
      expect(m.pairOperatorAnswer({ choice: 'both-stand', at: 1, by: 'op-a' })).toBe(false);
    },
  },
  {
    name: 'a-first is true',
    run: (m) => {
      expect(m.pairOperatorAnswer({ choice: 'a-first', at: 1, by: 'op-a' })).toBe(true);
    },
  },
  {
    name: 'b-first is true',
    run: (m) => {
      expect(m.pairOperatorAnswer({ choice: 'b-first', at: 1, by: 'op-a' })).toBe(true);
    },
  },
  {
    name: 'at and by never matter',
    run: (m) => {
      expect(m.pairOperatorAnswer({ choice: 'both-stand', at: 0, by: '' })).toBe(false);
      expect(m.pairOperatorAnswer({ choice: 'a-first', at: 999_999, by: 'op-a' })).toBe(true);
    },
  },
];
