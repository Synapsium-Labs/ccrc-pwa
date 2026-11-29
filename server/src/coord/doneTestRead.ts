// The one reader of a done-test target (Overlord W2 done tests A; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-done-tests.md §5, index question 13). `readTarget` gathers the rows a bare target names and asks `targetVerdict`; no
// other file reads a run's `closePr` or `prLineage` to decide a predicate (`single-definition/done-test-reader.test.ts`).
// Remaining work B clears its programme edges through it, and done tests B binds a request's test to it.
//
// Ring: L3, context C5 Coordination. It reads through its port alone, decides nothing (the answer is `targetVerdict`'s,
// or `runPrMergedSeen`'s), and reads no clock and no fleet box: only stored columns, and, for `runPrMerged`, the session's
// listed PR its caller hands it.
import type { DonePredicate, DoneTarget, TargetAnswer } from '../../../shared/doneTests.js';
import {
  parseDoneTest, requestAnswer, runPrMergedSeen, targetVerdict, type DoneTestParse, type RequestAnswerFacts, type TargetFacts,
} from './doneTests.js';
import type { CoordStore } from './store.js';

/** What the reader needs of coordination, declared by this consumer: one run, the runs that review it, one item. */
export type TargetReadPort = Pick<CoordStore, 'run' | 'runsReviewing' | 'itemById'>;

/** A throw's class as one word, never its message: a message can carry text a session wrote. */
const thrownWord = (err: unknown): string => {
  const name = err instanceof Error ? err.name : null;
  return name !== null && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(name) ? name : 'thrown';
};

function gather(coord: TargetReadPort, target: DoneTarget): TargetFacts {
  if (target.predicate === 'operator-confirms') {
    const item = coord.itemById(target.itemId);
    return { kind: 'item', item: item === null ? 'absent' : { state: item.state } };
  }
  const read = coord.run(target.runId);
  if (!read.ok) return { kind: 'run', run: 'unreadable' };
  const r = read.run;
  if (r === null) return { kind: 'run', run: 'absent' };
  const run = { state: r.state, kind: r.kind, openedAt: r.openedAt, closeDetail: r.closeDetail ?? null,
    closePr: r.closePr, lineage: r.prLineage };
  if (target.predicate !== 'review-passed') return { kind: 'run', run };
  return { kind: 'run', run, reviews: coord.runsReviewing(target.runId).map((v) => ({ state: v.state })) };
}

/** One bare target's answer. A read that throws (a locked or closed database) is `unmeasured` and holds; a row the store
 *  cannot represent is `unmeasurable`; everything else is Table 3's. */
export function readTarget(coord: TargetReadPort, target: DoneTarget): TargetAnswer {
  let facts: TargetFacts;
  try {
    facts = gather(coord, target);
  } catch (err) {
    facts = { kind: 'threw', why: thrownWord(err) };
  }
  return targetVerdict(target, facts);
}

/** What a request's test needs of coordination, declared by this consumer (done tests B, Task B1; F10): the target reads, plus
 *  request ids A's two readers of a programme's runs and goals modifications that carry a request id. */
export type DoneTestReadPort = TargetReadPort & Pick<CoordStore, 'runsForRequest' | 'modificationsForRequest'>;

/** One predicate of a request's test with its answer. */
export interface DoneTestAnswer { readonly predicate: DonePredicate; readonly answer: TargetAnswer }

/** The stored `doneTest` (JSON text, the relay's) as a value for `parseDoneTest`: text that is not JSON parses as nothing. */
const storedTest = (v: unknown): unknown => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v) as unknown; } catch { return undefined; }
};

/** The facts one predicate reads: its owner's linked work runs (each answered as a bare target by `readTarget`) or its owner's
 *  modifications. A read that throws is caught as `threw`, never folded into "none". */
function requestFacts(coord: DoneTestReadPort, id: number, owner: string | null, predicate: DonePredicate): RequestAnswerFacts {
  if (predicate === 'operator-confirms') return { kind: 'runs', answers: [] };
  if (owner === null) return { kind: 'no-owner' };
  try {
    if (predicate === 'goals-modified') return { kind: 'modifications', mods: coord.modificationsForRequest(id, owner) };
    const runs = coord.runsForRequest(id, owner).filter((r) => r.kind === 'work');
    const bare = (runId: number): DoneTarget => (predicate === 'review-passed' ? { predicate, runId } : { predicate: 'run-closed', runId });
    return { kind: 'runs', answers: runs.map((r) => readTarget(coord, bare(r.id))) };
  } catch (err) {
    return { kind: 'threw', why: thrownWord(err) };
  }
}

/** A request's test and one answer per entry (plan §6, DT6): the stored test parsed by `parseDoneTest`, then each predicate bound
 *  to its CURRENT owner's rows that carry the request's id (another programme's runs with the same id never count), answered by
 *  `requestAnswer`. A test that does not parse has no answers; `doneTestVerdict` reads it as `none`. */
export function readDoneTest(coord: DoneTestReadPort, r: { readonly id: number; readonly owner: string | null; readonly doneTest: unknown }):
  { readonly test: DoneTestParse; readonly answers: readonly DoneTestAnswer[] } {
  const test = parseDoneTest(storedTest(r.doneTest));
  if (!test.ok) return { test, answers: [] };
  return {
    test,
    answers: test.test.map((e) => ({ predicate: e.predicate, answer: requestAnswer(e.predicate, requestFacts(coord, r.id, r.owner, e.predicate)) })),
  };
}

/** A session's PR as the newest fleet listing shows it, with the branch the session is on; null when the listing has no row
 *  for it. The caller reads the listing (this reader reads no fleet box). */
export type SessionPrOf = (sessionId: string) => { phase: string | null; branch: string | null } | null;

/** The drift grace's one question (Linear hierarchy §7.3, wave 4): is this run's PR merged, as its lineage or its session's
 *  listing shows. It gathers the run's lineage, branch and session; `runPrMergedSeen` decides. */
export function runPrMerged(coord: Pick<CoordStore, 'run'>, runId: number, sessionPrOf: SessionPrOf): boolean {
  const read = coord.run(runId);
  if (!read.ok) return runPrMergedSeen({ run: 'unreadable' });
  const r = read.run;
  if (r === null) return runPrMergedSeen({ run: 'absent' });
  return runPrMergedSeen({ run: 'read', lineage: r.prLineage, ownBranch: r.branch, listing: r.sessionId === null ? null : sessionPrOf(r.sessionId) });
}
