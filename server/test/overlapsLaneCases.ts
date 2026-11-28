// Overlord W2, overlaps PR B, fix round 1 (review 4287 F5): the cases over the overlaps arm's ask step,
// `overlapsLane.ts#askGoalsConflict`, reached through `overlapsPass`. `overlaps-goals-ask.test.ts` runs them against the real
// module and `sim/overlapsSets.ts` against each mutant of the step, so one list is both a suite and the floor's judge. Each
// case builds its own fixture record store and a fake coordination store, and a fake model; no case reaches a network.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { expect, vi } from 'vitest';
import { DECISION_ROW_DEFAULT, type DecisionRowId, type DecisionRowSide } from '../../shared/decisionModel.js';
import type { GoalsView } from '../../shared/ledgers.js';
import { openCoordDb } from '../src/coord/db.js';
import type { DecisionAskDeps } from '../src/coord/decisionModelAsk.js';
import type { DecisionCall, DecisionWireRequest } from '../src/coord/decisionModelPort.js';
import { decisionAskStore } from '../src/coord/decisionModelStore.js';
import type { ClaimHistoryRow, PairMoves, StandingPairRow } from '../src/coord/overlaps.js';
import type * as Lane from '../src/coord/overlapsLane.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp } from './tmpHelpers.js';

export type OverlapsLaneModule = Pick<typeof Lane, 'overlapsPass'>;
export interface OverlapsLaneCase { name: string; run: (m: OverlapsLaneModule) => Promise<void> }

const NOW = 1_786_000_000_000;
const MIN = 60_000;
const ROW: DecisionRowId = 'goals.conflict';
const HOST = { kind: 'local' as const, endpoint: 'http://127.0.0.1:9000/ask', origin: 'http://127.0.0.1:9000', modelId: 'model-a' };

const hist = (claimId: number, program: string, ageMin: number, p: string): ClaimHistoryRow =>
  ({ claimId, project: 'project-a', program, createdAt: NOW - ageMin * MIN, paths: [p] });
/** A, B, A, B, A of two programmes on one path, newest first: one goal-conflict sighting. */
const ababa = (x: string, y: string, base: number, p: string): ClaimHistoryRow[] =>
  [hist(base + 1, x, 50, p), hist(base + 2, y, 40, p), hist(base + 3, x, 30, p), hist(base + 4, y, 20, p), hist(base + 5, x, 10, p)];
/** Two goal-conflict sightings in one pass: prog-a with prog-b, and prog-c with prog-d. */
const TWO = (): ClaimHistoryRow[] => [...ababa('prog-a', 'prog-b', 0, 'server/src/io.ts'), ...ababa('prog-c', 'prog-d', 10, 'server/src/other.ts')]
  .sort((x, y) => y.createdAt - x.createdAt || y.claimId - x.claimId);
const ONE = (): ClaimHistoryRow[] => ababa('prog-a', 'prog-b', 0, 'server/src/io.ts').reverse();

const goals = (slug: string): GoalsView => ({
  program: slug, specPath: null, inShort: 'Some goals.', inShortAt: 1, modifications: [], doneWhen: ['the work lands'],
});

/** The coordination store the pass reads, over `history`; `goalsFor` throws for any slug in `unreadGoals`. */
function coordOf(history: ClaimHistoryRow[], unreadGoals: readonly string[] = []): Lane.OverlapsCoord {
  let standing: StandingPairRow[] = [];
  let nextId = 1;
  return {
    collisionsSince: () => ({ ok: true, rows: [] }),
    claimHistory: () => ({ ok: true, rows: history, cut: false }),
    standingPairs: () => ({ ok: true, rows: standing, unreadable: [] }),
    newestEpisodes: () => ({ ok: true, episodes: new Map(standing.map((r) => [r.key, r.episode])) }),
    programmeLive: () => true,
    programmeHasOpenRun: () => false,
    goalsStamp: (s: string) => `stamp-${s}`,
    bindingsOf: (id: string) => ({ sessionId: id, worker: () => ({ ok: true, siblings: [] }), claimant: () => ({ ok: true, siblings: [] }) }),
    goalsFor: (s: string) => { if (unreadGoals.includes(s)) throw new Error('goals unreadable'); return goals(s); },
    applyPairMoves: (moves: PairMoves, now: number): number[] => {
      standing = [...standing, ...moves.open.map((o) => ({ id: nextId++, key: o.sighting.key, kind: o.sighting.kind, a: o.sighting.a,
        b: o.sighting.b, episode: o.episode, firstSeenAt: now, lastSeenAt: o.sighting.newestAt, evidence: o.sighting.evidence,
        goalsA: o.goalsA, goalsB: o.goalsB, ruled: null }))];
      return moves.open.map((_, i) => i + 1);
    },
  } as unknown as Lane.OverlapsCoord;
}

type Answer = (req: DecisionWireRequest) => DecisionCall;
const ANSWERED: Answer = (req) => ({ ok: true, ms: 5, attempts: 1,
  answer: { model: 'model-a', answers: Object.fromEntries(Object.keys(req.questions).map((k) => [k, { type: 'noul', noul: 0.9 }])) } });
const TIMEOUT: Answer = () => ({ ok: false, outcome: 'unavailable', why: 'timeout', status: null, ms: 2000, attempts: 2 });

/** The one caller's deps over a fresh fixture record store, the row at `mode`, and a fake model answering `answer`. */
function askOf(mode: DecisionRowSide['mode'], answer: Answer): { deps: DecisionAskDeps; sent: DecisionWireRequest[] } {
  const db = openCoordDb(path.join(mkTmp('ccrc-overlaps-lane-cases-'), '.ccrc', 'coord.db'));
  const sent: DecisionWireRequest[] = [];
  const deps: DecisionAskDeps = {
    store: decisionAskStore(db), time: fakeTime().ports,
    arming: (row) => (row === ROW ? { ...DECISION_ROW_DEFAULT, mode } : DECISION_ROW_DEFAULT),
    currentLine: () => null, host: () => HOST, keySet: () => true,
    modelFor: () => ({ kind: 'local', origin: HOST.origin, ask: async (req) => { sent.push(req); return answer(req); } }),
    egress: () => 'clear',
    stateHash: (state) => createHash('sha256').update(JSON.stringify(state)).digest('hex'),
  };
  return { deps, sent };
}

/** Runs one pass and answers the `goals.conflict` warning lines it printed. */
async function passWarns(m: OverlapsLaneModule, coord: Lane.OverlapsCoord, deps: DecisionAskDeps): Promise<string[]> {
  const spy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    await m.overlapsPass({ coord, now: () => NOW, landings: () => new Map(), projectOf: () => 'project-a', radarUnread: () => new Set(), ask: deps });
    return spy.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(ROW));
  } finally {
    spy.mockRestore();
  }
}

export const LANE_ASK_CASES: OverlapsLaneCase[] = [
  {
    name: 'two episodes that time out in one pass: exactly one warning, 2 of 2',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', TIMEOUT);
      expect(await passWarns(m, coordOf(TWO()), deps)).toEqual([
        'ccrc-server: overlaps: goals.conflict: 2 of 2 ask(s) not answered (unavailable 2); no pair moved']);
      expect(sent).toHaveLength(2);
    },
  },
  {
    name: 'one episode timed out and one whose goals cannot be read: one warning, 2 of 2, both words counted',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', TIMEOUT);
      expect(await passWarns(m, coordOf(TWO(), ['prog-c']), deps)).toEqual([
        'ccrc-server: overlaps: goals.conflict: 2 of 2 ask(s) not answered (unavailable 1, unmeasured 1); no pair moved']);
      expect(sent).toHaveLength(1);
    },
  },
  {
    name: 'an episode whose goals cannot be read alone still warns, 1 of 1',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', ANSWERED);
      expect(await passWarns(m, coordOf(ONE(), ['prog-a']), deps)).toEqual([
        'ccrc-server: overlaps: goals.conflict: 1 of 1 ask(s) not answered (unmeasured 1); no pair moved']);
      expect(sent).toHaveLength(0);
    },
  },
  {
    name: 'two answered asks warn nothing',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', ANSWERED);
      expect(await passWarns(m, coordOf(TWO()), deps)).toEqual([]);
      expect(sent).toHaveLength(2);
    },
  },
  {
    name: 'the row off: no call and no warning',
    run: async (m) => {
      const { deps, sent } = askOf('off', ANSWERED);
      expect(await passWarns(m, coordOf(TWO()), deps)).toEqual([]);
      expect(sent).toHaveLength(0);
    },
  },
  {
    name: 'what is sent names no programme and no pair key; the signal carries a 16-character token',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', ANSWERED);
      await passWarns(m, coordOf(ONE()), deps);
      expect(sent).toHaveLength(1);
      const text = JSON.stringify(sent[0]);
      for (const word of ['prog-a', 'prog-b', 'goal-conflict', 'pair:']) expect(text, word).not.toContain(word);
      expect(text).toMatch(/"[0-9a-f]{16}: 2 A, B, A claim round trips within 14 days"/);
    },
  },
  {
    // Fix round 2 (review 4295 A): the guard `ask-plan-never-fails-the-pass`. Its hash port throws while the ask is planned.
    name: 'a hash port that throws while the ask is planned: the moves stand, nothing is asked, one warning, the pass completes',
    run: async (m) => {
      const { deps, sent } = askOf('shadow', ANSWERED);
      const broken: DecisionAskDeps = { ...deps, stateHash: () => { throw new Error('the hash port is down'); } };
      const coord = coordOf(ONE());
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        const result = await m.overlapsPass({ coord, now: () => NOW, landings: () => new Map(), projectOf: () => 'project-a',
          radarUnread: () => new Set(), ask: broken });
        expect(result.opened).toBe(1);
        expect(result.asked).toBe(0);
        expect(spy.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(ROW))).toEqual([
          'ccrc-server: overlaps: goals.conflict: the ask could not be planned; nothing asked, no pair moved']);
      } finally {
        spy.mockRestore();
      }
      const after = coord.standingPairs();
      expect(after.ok && after.rows.map((r) => r.kind)).toEqual(['goal-conflict']);
      expect(sent).toHaveLength(0);
    },
  },
];
