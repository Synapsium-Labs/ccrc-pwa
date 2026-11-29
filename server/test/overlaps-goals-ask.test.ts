// Overlord W2 overlaps B, plan w2-overlaps.md Task 6: `goals.conflict` in shadow. The overlaps arm's pass over a small fake
// coordination store, with the decision model's REAL one caller (`gatherDecisions`) over a real record store in a fixture
// home and a fake model, so a case reads the arm, its gating decider and the caller's records together. No test reaches a
// network or a real model. The gating rules themselves are judged case by case in `overlaps-b-deciders.test.ts`.
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DECISION_ROW_DEFAULT, type DecisionRowId, type DecisionRowSide,
} from '../../shared/decisionModel.js';
import type { GoalsView } from '../../shared/ledgers.js';
import { openCoordDb } from '../src/coord/db.js';
import type { DecisionAskDeps } from '../src/coord/decisionModelAsk.js';
import type { DecisionCall, DecisionWireRequest } from '../src/coord/decisionModelPort.js';
import { decisionAskStore } from '../src/coord/decisionModelStore.js';
import type { CollisionRow } from '../src/coord/claimCollisions.js';
import { GOALS_ASK_TOKEN_HEX, type ClaimHistoryRow, type PairMoves, type StandingPairRow } from '../src/coord/overlaps.js';
import { overlapsPass, type OverlapsCoord, type OverlapsPassDeps } from '../src/coord/overlapsLane.js';
import { LANE_ASK_CASES } from './overlapsLaneCases.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_786_000_000_000;
const MIN = 60_000;
const IO = 'server/src/io.ts';
const ROW: DecisionRowId = 'goals.conflict';
const KEY = 'goal-conflict:prog-a:prog-b';
const KEY_CD = 'goal-conflict:prog-c:prog-d';
const HOST = { kind: 'local' as const, endpoint: 'http://127.0.0.1:9000/ask', origin: 'http://127.0.0.1:9000', modelId: 'model-a' };
const side = (mode: DecisionRowSide['mode']): DecisionRowSide => ({ ...DECISION_ROW_DEFAULT, mode });
/** The caller's hash port, as `index.ts` builds it over a state; the test's own stand-in. */
const hash = (state: unknown): string => createHash('sha256').update(JSON.stringify(state)).digest('hex');
/** The signal's token for an episode of a key, as the arm builds it through the caller's hash port. */
const token = (key: string, episode: number): string => hash(`pair:${key}#${episode}`).slice(0, GOALS_ASK_TOKEN_HEX);

let db: DatabaseSync;
beforeEach(() => { db = openCoordDb(path.join(mkTmp('ccrc-overlaps-ask-'), '.ccrc', 'coord.db')); });
afterEach(() => { vi.restoreAllMocks(); removeTmpFixtures(); });
const records = (): { refs: string; inline: string }[] =>
  db.prepare('SELECT refs, inline FROM decision_records ORDER BY id').all() as unknown as { refs: string; inline: string }[];

const hist = (claimId: number, program: string, ageMin: number): ClaimHistoryRow =>
  ({ claimId, project: 'project-a', program, createdAt: NOW - ageMin * MIN, paths: [IO] });
/** A, B, A, B, A on one path, newest first as the store answers: one goal-conflict sighting of prog-a and prog-b. */
const ababa = (): ClaimHistoryRow[] =>
  [hist(1, 'prog-a', 50), hist(2, 'prog-b', 40), hist(3, 'prog-a', 30), hist(4, 'prog-b', 20), hist(5, 'prog-a', 10)].reverse();
/** The same of prog-c and prog-d on another path, beside it: a second goal-conflict sighting in the same pass. */
const cdcdc = (): ClaimHistoryRow[] =>
  [hist(11, 'prog-c', 50), hist(12, 'prog-d', 40), hist(13, 'prog-c', 30), hist(14, 'prog-d', 20), hist(15, 'prog-c', 10)]
    .map((r) => ({ ...r, paths: ['server/src/other.ts'] })).reverse();

// Each programme's goals in words that name no programme, so a case can tell the goals' own text from a slug that leaked.
const GOAL_WORDS: Record<string, string> = {
  'prog-a': 'Ship the reader.', 'prog-b': 'Retire the reader.', 'prog-c': 'Widen the queue.', 'prog-d': 'Narrow the queue.',
};
const goals = (slug: string): GoalsView => ({
  program: slug, specPath: null, inShort: GOAL_WORDS[slug] ?? 'Other goals.', inShortAt: 1, modifications: [], doneWhen: ['the work lands'],
});

interface Fake {
  coord: OverlapsCoord; standing: StandingPairRow[]; applied: PairMoves[]; history: ClaimHistoryRow[]; collisions: CollisionRow[];
  goalsThrows: boolean;
}
function fake(): Fake {
  let nextId = 100;
  const newest = new Map<string, number>();   // every episode ever opened, closed ones included, as the table keeps them
  const f: Fake = { coord: undefined as never, standing: [], applied: [], history: ababa(), collisions: [], goalsThrows: false };
  const impl: OverlapsCoord = {
    collisionsSince: () => ({ ok: true, rows: f.collisions }),
    claimHistory: () => ({ ok: true, rows: f.history, cut: false }),
    standingPairs: () => ({ ok: true, rows: f.standing, unreadable: [] }),
    newestEpisodes: () => {
      for (const r of f.standing) newest.set(r.key, Math.max(newest.get(r.key) ?? 0, r.episode));
      return { ok: true, episodes: new Map(newest) };
    },
    programmeLive: () => true,
    programmeHasOpenRun: () => false,
    goalsStamp: (s: string) => `stamp-${s}`,
    bindingsOf: (id: string) => ({ sessionId: id, worker: () => ({ ok: true, siblings: [] }), claimant: () => ({ ok: true, siblings: [] }) }),
    goalsFor: (s: string) => { if (f.goalsThrows) throw new Error('goals unreadable'); return goals(s); },
    applyPairMoves: (moves: PairMoves, now: number): number[] => {
      f.applied.push(moves);
      for (const c of moves.close) f.standing = f.standing.filter((r) => r.id !== c.id);
      for (const r of moves.refresh) f.standing = f.standing.map((x) => (x.id === r.id ? { ...x, lastSeenAt: r.lastSeenAt, evidence: r.evidence } : x));
      return moves.open.map((o) => {
        const id = nextId++;
        f.standing.push({ id, key: o.sighting.key, kind: o.sighting.kind, a: o.sighting.a, b: o.sighting.b, episode: o.episode,
          firstSeenAt: now, lastSeenAt: o.sighting.newestAt, evidence: o.sighting.evidence, goalsA: o.goalsA, goalsB: o.goalsB, ruled: null });
        return id;
      });
    },
  } as unknown as OverlapsCoord;
  f.coord = impl;
  return f;
}

/** The one caller's deps over the fixture store, with a fake model whose answer each case picks. */
function askDeps(o: { mode?: DecisionRowSide['mode'] | 'throw'; answer?: (req: DecisionWireRequest) => DecisionCall | Promise<DecisionCall> } = {}) {
  const calls: DecisionWireRequest[] = [];
  const ft = fakeTime();
  const deps: DecisionAskDeps = {
    store: decisionAskStore(db), time: ft.ports,
    arming: (row) => { if (o.mode === 'throw') throw new Error('row unreadable'); return row === ROW ? side(o.mode ?? 'shadow') : DECISION_ROW_DEFAULT; },
    currentLine: () => null, host: () => HOST, keySet: () => true,
    modelFor: () => ({ kind: 'local', origin: HOST.origin, ask: async (req) => {
      calls.push(req);
      if (o.answer !== undefined) return o.answer(req);
      return { ok: true, answer: { model: 'model-a', answers: Object.fromEntries(Object.keys(req.questions).map((k) => [k, { type: 'noul', noul: 0.9 }])) }, ms: 5, attempts: 1 };
    } }),
    egress: () => 'clear',
    stateHash: hash,
  };
  return { deps, calls };
}
const pass = (f: Fake, ask?: DecisionAskDeps): Promise<Awaited<ReturnType<typeof overlapsPass>>> =>
  overlapsPass({ coord: f.coord, now: () => NOW, landings: () => new Map(), projectOf: () => 'project-a', radarUnread: () => new Set(),
    ...(ask === undefined ? {} : { ask }) } satisfies OverlapsPassDeps);
const warns = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

describe('the overlaps arm asks goals.conflict in shadow (Task 6)', () => {
  it('a new goal-conflict episode is asked once while the row reads shadow, with both goals; nothing sent names a programme or the verdict', async () => {
    const f = fake();
    const { deps, calls } = askDeps({ mode: 'shadow' });
    const r = await pass(f, deps);
    expect(r).toMatchObject({ opened: 1, asked: 1 });
    expect(calls).toHaveLength(1);
    // One request carries both orders: the state once, and the two questions naming its opaque labels in swapped order.
    expect(Object.keys(calls[0]!.questions)).toHaveLength(2);
    const sent = JSON.stringify(calls[0]);
    expect(sent).toContain('Ship the reader.');
    expect(sent).toContain('Retire the reader.');
    expect(sent).toContain('Done when: the work lands');
    // Review 4287 F1 (call 2150): no slug, no pair key and no kind word reach the model, in either order.
    for (const word of ['prog-a', 'prog-b', KEY, 'pair:', 'goal-conflict', 'overlap']) expect(sent, word).not.toContain(word);
    // What keeps one record per episode is a fixed-length token of the key and the episode, which names neither.
    expect(sent).toContain(`${token(KEY, 1)}: 2 A, B, A claim round trips within 14 days`);
    const rec = records();
    expect(rec).toHaveLength(1);
    expect(JSON.parse(rec[0]!.refs)).toEqual({ a: 'prog-a', b: 'prog-b' });   // the slugs ride the refs, which are not sent
    expect(JSON.parse(rec[0]!.inline)).toMatchObject({ signal: `${token(KEY, 1)}: 2 A, B, A claim round trips within 14 days` });
  });

  it('the next pass refreshes the episode and asks nothing; a new episode under armed is asked once more', async () => {
    const f = fake();
    const shadow = askDeps({ mode: 'shadow' });
    await pass(f, shadow.deps);
    const again = await pass(f, shadow.deps);
    expect(again).toMatchObject({ opened: 0, refreshed: 1, asked: 0 });
    expect(shadow.calls).toHaveLength(1);
    // The episode closes (here the row is simply gone, as a lapse leaves it), and the next sighting opens episode 2.
    f.standing = [];
    const armed = askDeps({ mode: 'armed' });
    const third = await pass(f, armed.deps);
    expect(third).toMatchObject({ opened: 1, asked: 1 });
    expect(armed.calls).toHaveLength(1);
    const sent2 = JSON.stringify(armed.calls[0]);
    expect(sent2).toContain(`${token(KEY, 2)}: `);
    expect(sent2).not.toContain(token(KEY, 1));
    expect(records()).toHaveLength(2);   // a new episode is a new state: its own record
  });

  it('while the row reads off, or its read throws, no call is made and no record written; the pass still applies its moves', async () => {
    for (const mode of ['off', 'throw'] as const) {
      const f = fake();
      const { deps, calls } = askDeps({ mode });
      const r = await pass(f, deps);
      expect(r, mode).toMatchObject({ opened: 1, asked: 0 });
      expect(calls, mode).toHaveLength(0);
      expect(records(), mode).toHaveLength(0);
      expect(f.applied, mode).toHaveLength(1);
    }
  });

  it('with no ask deps (a test, a script) the pass asks nothing and reads no goals', async () => {
    const f = fake();
    f.goalsThrows = true;   // a goals read would warn
    const warn = warns();
    expect(await pass(f)).toMatchObject({ opened: 1, asked: 0 });
    expect(warn).not.toHaveBeenCalled();
  });

  it('an overlap opened by the pass, and a ruled episode seen again, are never asked', async () => {
    const f = fake();
    f.standing = [{ id: 1, key: KEY, kind: 'goal-conflict', a: 'prog-a', b: 'prog-b', episode: 1, firstSeenAt: NOW - 60 * MIN,
      lastSeenAt: NOW - 60 * MIN, evidence: { sources: ['claim-history'], paths: [IO], pathsCut: false, claimIds: [1], prs: [], triples: 2, hotPaths: [] },
      goalsA: 'stamp-prog-a', goalsB: 'stamp-prog-b', ruled: { choice: 'both-stand', at: NOW - 30 * MIN, by: 'op-a' } }];
    f.history = ababa();
    // A refused claim of prog-c against a hold of prog-d: the pass opens an overlap, which is never the row's to ask.
    f.collisions = [{ id: 1, at: NOW - 5 * MIN, project: 'project-a', path: IO, claimedPath: IO, requesterId: 'lane-b-project-a',
      requesterRun: 2, requesterProgram: 'prog-c', holderClaimId: 7, holderId: 'lane-a-project-a', holderRun: 1, holderProgram: 'prog-d' }];
    const { deps, calls } = askDeps({ mode: 'shadow' });
    expect(await pass(f, deps)).toMatchObject({ opened: 1, asked: 0 });
    expect(f.applied[0]!.open.map((o) => o.sighting.key)).toEqual(['overlap:prog-c:prog-d']);
    expect(calls).toHaveLength(0);
  });

  /** An answer whose first order says p and whose second says q: two that disagree read as unsure. */
  const orders = (p: number, q: number) => (req: DecisionWireRequest): DecisionCall => ({ ok: true, ms: 5, attempts: 1,
    answer: { model: 'model-a', answers: Object.fromEntries(Object.keys(req.questions).map((k, i) => [k, { type: 'noul', noul: i === 0 ? p : q }])) } });
  it.each([
    ['yes', orders(0.95, 0.95)], ['no', orders(0.05, 0.05)], ['unsure (the two orders disagree)', orders(0.9, 0.1)],
  ] as const)('an answer of %s leaves the pair row as the moves left it, and warns nothing', async (_w, answer) => {
    const f = fake();
    const warn = warns();
    const { deps, calls } = askDeps({ mode: 'shadow', answer });
    await pass(f, deps);
    expect(calls).toHaveLength(1);
    expect(f.applied).toHaveLength(1);
    expect(f.standing).toHaveLength(1);
    expect(f.standing[0]).toMatchObject({ key: KEY, episode: 1, ruled: null });
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('goals.conflict'))).toEqual([]);
  });

  it('a malformed answer (another model) leaves the pair row as the moves left it, and is warned once by its word', async () => {
    const f = fake();
    const warn = warns();
    const { deps } = askDeps({ mode: 'shadow', answer: () => ({ ok: true, ms: 5, attempts: 1, answer: { model: 'model-b', answers: {} } }) });
    await pass(f, deps);
    expect(f.standing).toHaveLength(1);
    expect(f.standing[0]).toMatchObject({ key: KEY, episode: 1, ruled: null });
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('goals.conflict'))).toEqual([
      'ccrc-server: overlaps: goals.conflict: 1 of 1 ask(s) not answered (malformed 1); no pair moved',
    ]);
  });

  it('two episodes that time out in one pass give exactly one warning, 2 of 2 (review 4287 F5)', async () => {
    const f = fake();
    f.history = [...ababa(), ...cdcdc()].sort((x, y) => y.createdAt - x.createdAt || y.claimId - x.claimId);
    const warn = warns();
    const { deps, calls } = askDeps({ mode: 'shadow', answer: () => ({ ok: false, outcome: 'unavailable', why: 'timeout', status: null, ms: 2000, attempts: 2 }) });
    expect(await pass(f, deps)).toMatchObject({ opened: 2, asked: 2 });
    expect(calls).toHaveLength(2);
    expect(f.standing.map((r) => r.key).sort()).toEqual([KEY, KEY_CD]);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('goals.conflict'))).toEqual([
      'ccrc-server: overlaps: goals.conflict: 2 of 2 ask(s) not answered (unavailable 2); no pair moved',
    ]);
  });

  it('a timed-out call and a rejected one each warn once a pass, change no row, and the moves still stand', async () => {
    for (const shape of ['timeout', 'reject'] as const) {
      const f = fake();
      const warn = warns();
      const { deps } = askDeps({ mode: 'shadow', answer: () => {
        if (shape === 'reject') throw new Error('model down');
        return { ok: false, outcome: 'unavailable', why: 'timeout', status: null, ms: 2000, attempts: 2 };
      } });
      const r = await pass(f, deps);
      expect(r, shape).toMatchObject({ opened: 1, asked: 1 });
      expect(f.standing, shape).toHaveLength(1);
      const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('goals.conflict'));
      expect(lines, shape).toHaveLength(1);
      expect(lines[0], shape).toMatch(/^ccrc-server: overlaps: goals\.conflict: 1 of 1 ask\(s\) not answered \(/);
      warn.mockRestore();
    }
  });

  it('a goals read that throws asks nothing for that episode and is counted in the one warning', async () => {
    const f = fake();
    f.goalsThrows = true;
    const warn = warns();
    const { deps, calls } = askDeps({ mode: 'shadow' });
    expect(await pass(f, deps)).toMatchObject({ opened: 1, asked: 0 });
    expect(calls).toHaveLength(0);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('goals.conflict'))).toEqual([
      'ccrc-server: overlaps: goals.conflict: 1 of 1 ask(s) not answered (unmeasured 1); no pair moved',
    ]);
  });
});

// The same cases judge the ask step's mutant set (`sim/overlapsSets.ts#ASK_GOALS_CONFLICT_SET`, review 4287 F5).
describe('the ask step\'s cases, against the real lane', () => {
  for (const c of LANE_ASK_CASES) it(c.name, () => c.run({ overlapsPass }));
});
