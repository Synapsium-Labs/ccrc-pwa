// Overlord W2 done tests B, Task B1 (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md §6, Table 4):
// runs the oracle cases of `doneTestVerdict` and `requestAnswer` in `doneTestCases.ts` against the real deciders in
// `server/src/coord/doneTests.ts`, then `readDoneTest` over a fixture coordination database. The same oracle cases run
// against each named mutant of the deciders in the mutation set.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import * as deciders from '../src/coord/doneTests.js';
import { readDoneTest, type DoneTestReadPort } from '../src/coord/doneTestRead.js';
import type { DoneTestAnswer } from '../src/coord/doneTestRead.js';
import { doneTestVerdictCases, laneMoveOfCases, readDoneTestCases, requestAnswerCases, word } from './doneTestCases.js';
import { mkTmp } from './tmpHelpers.js';

describe('doneTestVerdict: Table 4, first match and total', () => {
  for (const [name, run] of Object.entries(doneTestVerdictCases(deciders))) it(name, run);
});

describe('requestAnswer: one predicate of a request, over its linked rows', () => {
  for (const [name, run] of Object.entries(requestAnswerCases(deciders))) it(name, run);
});

const HEAD = 'c'.repeat(40);
const RUN_CLOSED = '[{"predicate":"run-closed"}]';

const build = () => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-done-request-'), 'coord.db')));
  const request = (id: number, owner: string | null, doneTest: string | null = RUN_CLOSED): number => {
    coord.db.prepare(
      'INSERT INTO overlord_requests (id, origin, summary, owner, state, doneTest, openedAt) '
      + "VALUES (?, 'overlord', 'a request', ?, 'received', ?, 1)",
    ).run(id, owner, doneTest);
    return id;
  };
  /** `openRun` checks the request inside its transaction: a run names only a request its programme owns when it opens. */
  const ownedBy = (id: number, owner: string | null): void => {
    coord.db.prepare('UPDATE overlord_requests SET owner = ? WHERE id = ?').run(owner, id);
  };
  const open = (program: string, wave: number, requestId?: number): number => {
    const r = coord.openRun({ program, title: program, project: 'project-a', wave, waveOf: null, claimedBy: `lane-${program}`,
      ...(requestId === undefined ? {} : { requestId }) });
    if (!('id' in r)) throw new Error('openRun refused');
    return r.id;
  };
  const working = (program: string, wave: number, requestId?: number): number => {
    const id = open(program, wave, requestId);
    const s = `${program}-s${id}`;
    coord.markDispatched(id, s, s, `ws/${s}`, false);
    for (const to of ['dispatched', 'working'] as const) {
      if (!coord.advance(id, to, 'test').ok) throw new Error(`fixture advance to ${to} refused`);
    }
    return id;
  };
  const close = (id: number, program: string, closePr: { pr: number; merged: boolean; head: string } | null): void => {
    const r = coord.closeRun({ runId: id, finalState: 'done', causedBy: 'coordinator', handoffCommit: null, program,
      viaClosing: true, closePr });
    if (!r.ok) throw new Error(`fixture close refused: ${JSON.stringify(r)}`);
  };
  const modification = (program: string, requestId: number, pr: number | null): number =>
    coord.addModification(program, { text: 't', ruling: null, itemId: null, pr, requestId }, 1);
  return { coord, request, ownedBy, open, working, close, modification };
};

/** A port over a real store with some readers replaced: a store's methods live on its prototype, so none is spread. */
const portOf = (coord: CoordStore, over: Partial<DoneTestReadPort>): DoneTestReadPort => ({
  run: (id) => coord.run(id),
  runsReviewing: (id) => coord.runsReviewing(id),
  itemById: (id) => coord.itemById(id),
  runsForRequest: (id, owner) => coord.runsForRequest(id, owner),
  modificationsForRequest: (id, owner) => coord.modificationsForRequest(id, owner),
  ...over,
});
const sqliteError = (): Error => Object.assign(new Error('database is locked: a session wrote this text'), { name: 'SqliteError' });
const words = (answers: readonly DoneTestAnswer[]): string[] => answers.map((a) => `${a.predicate}=${word(a.answer)}`);
const BOTH = '[{"predicate":"run-closed"},{"predicate":"pr-merged"}]';
const GOALS = '[{"predicate":"goals-modified"}]';

describe('readDoneTest: a request\'s stored test over its owner\'s rows', () => {
  it('(1) a review run carrying the request id is not a linked run: with no work run the request reads no linked run (A7)', () => {
    const b = build();
    b.request(1, 'a', BOTH);
    const work = b.working('a', 1);                                       // the work run the review reads, carrying no request id
    const review = b.coord.openRun({ program: 'a', title: 'a', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a',
      kind: 'review', reviews: work, requestId: 1 });
    expect('id' in review, JSON.stringify(review)).toBe(true);
    expect(b.coord.runsForRequest(1, 'a').map((r) => r.kind)).toEqual(['review']);   // the reader's read returns it
    const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: BOTH });
    expect(words(got.answers)).toEqual(['run-closed=pending:no-linked-run', 'pr-merged=pending:no-linked-run']);
  });

  it('(1) the owner\'s work run carrying the request id, closed done with a merged closePr, passes run-closed and pr-merged', () => {
    const b = build();
    b.request(1, 'a', BOTH);
    const id = b.working('a', 1, 1);
    b.close(id, 'a', { pr: 7, merged: true, head: HEAD });
    const r = b.coord.db.prepare('SELECT id, owner, doneTest FROM overlord_requests WHERE id = 1').get() as
      { id: number; owner: string; doneTest: string };
    const got = readDoneTest(b.coord, r);
    expect(got.test).toEqual({ ok: true, test: [{ predicate: 'run-closed' }, { predicate: 'pr-merged' }] });
    expect(words(got.answers)).toEqual(['run-closed=passed:pr-7', 'pr-merged=passed:pr-7']);
  });

  it('(1) an open linked run is pending, and one closed with an unmerged PR is pending on its ended word', () => {
    const b = build();
    b.request(1, 'a');
    const id = b.working('a', 1, 1);
    const ask = (): string[] => words(readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED }).answers);
    expect(ask()).toEqual([`run-closed=pending:run-${id}-working`]);
    b.close(id, 'a', { pr: 8, merged: false, head: HEAD });
    expect(ask()).toEqual(['run-closed=pending:pr-8-not-merged']);
  });

  it('(2) another programme\'s run carrying the same request id does not count', () => {
    const b = build();
    b.request(1, 'b');
    const other = b.working('b', 1, 1);
    b.close(other, 'b', { pr: 7, merged: true, head: HEAD });
    b.ownedBy(1, 'a');
    expect(words(readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED }).answers)).toEqual(['run-closed=pending:no-linked-run']);
    expect(words(readDoneTest(b.coord, { id: 1, owner: 'b', doneTest: RUN_CLOSED }).answers)).toEqual(['run-closed=passed:pr-7']);
  });

  it('(2) a run of the owner that carries no request id, or another request\'s id, does not count either', () => {
    const b = build();
    b.request(1, 'a'); b.request(2, 'a');
    const none = b.working('a', 1);
    b.close(none, 'a', { pr: 7, merged: true, head: HEAD });
    const another = b.working('a', 2, 2);
    b.close(another, 'a', { pr: 9, merged: true, head: HEAD });
    expect(words(readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED }).answers)).toEqual(['run-closed=pending:no-linked-run']);
  });

  it('(3) a modification naming a PR counts only once mergedAt is set; one with no PR counts at once', () => {
    const b = build();
    b.request(1, 'a', GOALS);
    b.open('a', 1);
    const named = b.modification('a', 1, 41);
    const ask = (): string[] => words(readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: GOALS }).answers);
    expect(ask()).toEqual([`goals-modified=pending:modification-${named}-unmerged`]);
    expect(b.coord.markModificationsMerged('a', 41, 500)).toBe(1);
    expect(ask()).toEqual([`goals-modified=passed:modification-${named}`]);

    const c = build();
    c.request(1, 'a', GOALS);
    c.open('a', 1);
    const askC = (): string[] => words(readDoneTest(c.coord, { id: 1, owner: 'a', doneTest: GOALS }).answers);
    expect(askC()).toEqual(['goals-modified=pending:no-modification']);
    const bare = c.modification('a', 1, null);
    expect(askC()).toEqual([`goals-modified=passed:modification-${bare}`]);
  });

  it('(3) another programme\'s modification of the same request id does not count', () => {
    const b = build();
    b.request(1, 'a', GOALS);
    b.open('a', 1); b.open('b', 1);
    b.modification('b', 1, null);
    const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: GOALS });
    expect(words(got.answers)).toEqual(['goals-modified=pending:no-modification']);
  });

  it('(4) a stored test that is not JSON, or null, has no answers and does not parse', () => {
    const b = build();
    b.request(1, 'a');
    b.working('a', 1, 1);
    for (const stored of ['not json{', '', null, undefined, 'null', '{"predicate":"run-closed"}']) {
      const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: stored });
      expect(got.test.ok, String(stored)).toBe(false);
      expect(got.test).toEqual({ ok: false, why: 'not-a-list' });
      expect(got.answers).toEqual([]);
    }
    const empty = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: '[]' });
    expect(empty.test).toEqual({ ok: false, why: 'empty' });
    expect(empty.answers).toEqual([]);
    const unknown = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: '[{"predicate":"merged"}]' });
    expect(unknown.test).toEqual({ ok: false, why: 'unknown-predicate' });
    expect(unknown.answers).toEqual([]);
  });

  it('(5) an owner of null is pending no-owner for run predicates and goals-modified', () => {
    const b = build();
    b.request(1, null);
    const three = '[{"predicate":"run-closed"},{"predicate":"pr-merged"},{"predicate":"goals-modified"}]';
    const got = readDoneTest(b.coord, { id: 1, owner: null, doneTest: three });
    expect(words(got.answers)).toEqual(['run-closed=pending:no-owner', 'pr-merged=pending:no-owner', 'goals-modified=pending:no-owner']);
  });

  it('(6) a port whose runsForRequest throws gives unmeasured with the error class, never its message', () => {
    const b = build();
    b.request(1, 'a');
    const port = portOf(b.coord, { runsForRequest: () => { throw sqliteError(); } });
    const got = readDoneTest(port, { id: 1, owner: 'a', doneTest: BOTH });
    expect(words(got.answers)).toEqual(['run-closed=unmeasured:SqliteError', 'pr-merged=unmeasured:SqliteError']);
    expect(JSON.stringify(got.answers)).not.toContain('locked');
  });

  it('(6) a throw that is not an Error is the word thrown, and a throw of modificationsForRequest is unmeasured too', () => {
    const b = build();
    b.request(1, 'a', GOALS);
    const aPort = portOf(b.coord, { runsForRequest: () => { throw 'secret text'; } });
    const a = readDoneTest(aPort, { id: 1, owner: 'a', doneTest: RUN_CLOSED });
    expect(words(a.answers)).toEqual(['run-closed=unmeasured:thrown']);
    const mPort = portOf(b.coord, { modificationsForRequest: () => { throw sqliteError(); } });
    const m = readDoneTest(mPort, { id: 1, owner: 'a', doneTest: GOALS });
    expect(words(m.answers)).toEqual(['goals-modified=unmeasured:SqliteError']);
  });

  it('(6) a run read that throws is unmeasured, and the verdict holds', () => {
    const b = build();
    b.request(1, 'a');
    b.working('a', 1, 1);
    const port = portOf(b.coord, { run: () => { throw sqliteError(); } });
    const got = readDoneTest(port, { id: 1, owner: 'a', doneTest: RUN_CLOSED });
    expect(words(got.answers)).toEqual(['run-closed=unmeasured:SqliteError']);
    expect(deciders.doneTestVerdict(got.test, got.answers.map((x) => x.answer), 'lane')).toBe('hold');
  });

  it('(7) operator-confirms is unmeasurable no-linked-item, and one measured predicate beside it still parses', () => {
    const b = build();
    b.request(1, 'a');
    const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: '[{"predicate":"operator-confirms"},{"predicate":"run-closed"}]' });
    expect(got.test.ok).toBe(true);
    expect(words(got.answers)).toEqual(['operator-confirms=unmeasurable:no-linked-item', 'run-closed=pending:no-linked-run']);
  });

  it('(8) the stored test is JSON text, parsed to its predicates in order', () => {
    const b = build();
    b.request(1, 'a');
    const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED });
    expect(got.test).toEqual({ ok: true, test: [{ predicate: 'run-closed' }] });
    expect(got.answers.map((x) => x.predicate)).toEqual(['run-closed']);
  });

  it('end to end: the run-closed-only test of case 1 is a close at the lane', () => {
    const b = build();
    b.request(1, 'a');
    const id = b.working('a', 1, 1);
    b.close(id, 'a', { pr: 7, merged: true, head: HEAD });
    const got = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED });
    expect(deciders.doneTestVerdict(got.test, got.answers.map((x) => x.answer), 'lane')).toBe('close');
  });

  it('end to end: an open run is none, and a test that does not parse is none', () => {
    const b = build();
    b.request(1, 'a');
    b.working('a', 1, 1);
    const open = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: RUN_CLOSED });
    expect(deciders.doneTestVerdict(open.test, open.answers.map((x) => x.answer), 'lane')).toBe('none');
    const bad = readDoneTest(b.coord, { id: 1, owner: 'a', doneTest: 'not json{' });
    expect(deciders.doneTestVerdict(bad.test, bad.answers.map((x) => x.answer), 'lane')).toBe('none');
  });
});

describe('laneMoveOf: the lane\'s move on a verdict', () => {
  for (const [name, run] of Object.entries(laneMoveOfCases(deciders))) it(name, run);
});

describe('readDoneTest reads only the owner\'s work runs (review 4306 A7)', () => {
  for (const [name, run] of Object.entries(readDoneTestCases({ readDoneTest }))) it(name, run);
});
