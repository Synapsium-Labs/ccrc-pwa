// Overlord W2 done tests B, Task B3 (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md §8, DT12): the done-test
// lane, on fixture coordination databases in temp dirs only, neutral names, never the live HOME. A request's `owner` and
// `doneTest` are set by the relay's `route` move (actor overlord), and the owner's `acknowledge` brings it to `in-progress`; a
// run names the request when it opens. Where a case needs a follow-on that did NOT run (a parent whose children are done, a
// request still blocked on an ended dependency), the closing move is applied with a read port that throws, so the move stands
// and its follow-on step rolls back to its savepoint: exactly the state the lane's re-measure exists to find (F11).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import type { DoneTestReadPort } from '../src/coord/doneTestRead.js';
import { runDoneTestBootPass, runDoneTestPass, type DoneTestPassReport } from '../src/coord/doneTestLane.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, FOLLOW_ON_READS, movesOf, planRequestInsertInTx, planRequestMoveInTx, requestById,
  type FollowOnReads,
} from '../src/coord/overlordRequestStore.js';
import type { RequestActor, RequestColumn, RequestMove, RequestMoveReason } from '../../shared/overlordRequests.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const AT = 1_800_000_000_000;
const NOW = AT + 100;
const HEAD = 'c'.repeat(40);
const RUN_CLOSED = [{ predicate: 'run-closed' }];
const ZERO: DoneTestPassReport = { closed: 0, stale: 0, waiting: 0, refused: 0, unreadable: 0, failed: 0, remeasured: 0 };
const SUMMARY_LINE = /^ccrc-server: the done-test lane: closed=\d+ stale=\d+ waiting=\d+ refused=\d+ unreadable=\d+ failed=\d+ remeasured=\d+$/;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });
afterAll(() => removeTmpFixtures());

const sqliteError = (): Error => Object.assign(new Error('database is locked: a session wrote this text'), { name: 'SqliteError' });
/** The follow-on step's read port with every reader throwing: the caller's move stands, its follow-on rolls back. */
const THROWING: FollowOnReads = {
  childrenOf: () => { throw sqliteError(); }, blockedOn: () => { throw sqliteError(); },
  parentFacts: () => { throw sqliteError(); }, dependencyTarget: () => { throw sqliteError(); },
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

const ACTOR_ID: Record<RequestActor, string> = {
  overlord: 'overlord-a', owner: 'lane-a-project-a', server: 'server', operator: 'acct:operator-a',
};

const build = () => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-done-lane-'), 'coord.db')));
  const db: DatabaseSync = coord.db;
  const logs: string[] = [];
  const log = (line: string): void => { logs.push(line); };
  const pass = (reads: DoneTestReadPort = coord): DoneTestPassReport => runDoneTestPass({ db, reads }, NOW, log);
  const boot = (): DoneTestPassReport => runDoneTestBootPass({ db, reads: coord }, NOW, log);

  const open = (parentRequestId: number | null = null, summary = 'a request'): number => tx(db, () => {
    const p = planRequestInsertInTx(db, { origin: 'overlord', summary, parentRequestId, consulted: [], expectedPaths: [], cites: [],
      journalHighest: null, actor: 'overlord', actorId: ACTOR_ID.overlord, at: AT });
    if (!p.ok) throw new Error(`open refused: ${p.why}`);
    return applyRequestInsertInTx(db, p.plan).row.id;
  });
  /** One move through the one writer, with the follow-on step's read port when a double is given. */
  const mv = (id: number, move: RequestMove, actor: RequestActor, over: { set?: Partial<Record<RequestColumn, unknown>>;
    reason?: RequestMoveReason; reads?: FollowOnReads } = {}): void => {
    tx(db, () => {
      const p = planRequestMoveInTx(db, { id, move, actor, actorId: ACTOR_ID[actor], at: AT + 10, expectRevision: null,
        reason: over.reason ?? null, promiseAt: null, set: over.set ?? {} });
      if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
      applyRequestMoveInTx(db, p.plan, null, over.reads ?? FOLLOW_ON_READS);
    });
  };
  /** received -> routed (owner and test set by the relay) -> in-progress (the owner acknowledged). */
  const inProgress = (id: number, owner = 'a', doneTest: unknown = RUN_CLOSED): number => {
    mv(id, 'route', 'overlord', { set: { owner, doneTest, expectedPaths: [] } });
    mv(id, 'acknowledge', 'owner');
    return id;
  };
  const request = (owner = 'a', doneTest: unknown = RUN_CLOSED, summary = 'a request'): number =>
    inProgress(open(null, summary), owner, doneTest);
  /** Ends a request with its follow-on step unable to read, so nothing follows the move. */
  const endQuietly = (id: number, move: 'close' | 'drop' | 'fail'): void => {
    const set = { closeNote: 'a note' };
    if (move === 'drop') mv(id, 'drop', 'overlord', { set, reason: 'dropped', reads: THROWING });
    else if (move === 'fail') mv(id, 'fail', 'owner', { set, reads: THROWING });
    else mv(id, 'close', 'server', { set, reads: THROWING });
  };

  const openRun = (program: string, wave: number, requestId: number): number => {
    const r = coord.openRun({ program, title: program, project: 'project-a', wave, waveOf: null, claimedBy: `lane-${program}`, requestId });
    if (!('id' in r)) throw new Error('openRun refused');
    return r.id;
  };
  const working = (program: string, wave: number, requestId: number): number => {
    const id = openRun(program, wave, requestId);
    const s = `${program}-s${id}`;
    coord.markDispatched(id, s, s, `ws/${s}`, false);
    for (const to of ['dispatched', 'working'] as const) {
      if (!coord.advance(id, to, 'test').ok) throw new Error(`fixture advance to ${to} refused`);
    }
    return id;
  };
  const closeRun = (id: number, program: string, merged: boolean): void => {
    const r = coord.closeRun({ runId: id, finalState: 'done', causedBy: 'coordinator', handoffCommit: null, program, viaClosing: true,
      closePr: { pr: 7, merged, head: HEAD } });
    if (!r.ok) throw new Error(`fixture close refused: ${JSON.stringify(r)}`);
  };
  /** A request of a programme of its own whose one run closed done with a merged PR (one programme per call, so no wave is shared). */
  let programmes = 0;
  const mergedRequest = (doneTest: unknown = RUN_CLOSED, summary = 'a request'): number => {
    const owner = `programme-m${++programmes}`;
    const id = request(owner, doneTest, summary);
    closeRun(working(owner, 1, id), owner, true);
    return id;
  };

  const programme = (slug: string, state: string): void => {
    db.prepare('INSERT INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, ?)').run(slug, slug, state);
  };
  /** As a decided end writes it: an ended state with `planEnd` the same word (`endRecorded`), any other with `planEnd` null. */
  const setProgrammeState = (slug: string, state: string): void => {
    db.prepare('UPDATE programs SET state = ?, planEnd = ? WHERE slug = ?').run(state, ['done', 'abandoned'].includes(state) ? state : null, slug);
  };
  const programmeRun = (slug: string, state: string): void => {
    db.prepare("INSERT INTO runs (program, wave, project, state, openedAt) VALUES (?, 1, 'project-a', ?, 1)").run(slug, state);
  };

  const state = (id: number): string => {
    const r = requestById(db, id);
    if (r === 'absent') throw new Error(`request ${id} absent`);
    return r.state;
  };
  const last = (id: number) => movesOf(db, id).at(-1)!;
  const moveCount = (): number => Number((db.prepare('SELECT count(*) AS n FROM overlord_request_moves').get() as { n: number }).n);
  const snap = (): string => JSON.stringify(['overlord_requests', 'overlord_request_moves', 'overlord_sequence']
    .map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()));
  /** A parent in progress whose two children ended `done` while no follow-on ran. */
  const parentOfDoneChildren = (): { parent: number; children: number[] } => {
    const parent = request();
    const children = [open(parent), open(parent)].map((c) => inProgress(c));
    for (const c of children) endQuietly(c, 'close');
    return { parent, children };
  };
  return { coord, db, logs, pass, boot, open, mv, inProgress, request, endQuietly, working, closeRun, mergedRequest, programme,
    setProgrammeState, programmeRun, state, last, moveCount, snap, parentOfDoneChildren };
};

describe('the done-test lane: a request closes on its test', () => {
  it('(1) a request whose linked run closed done with a merged closePr is done after one pass, closed by the lane', () => {
    const w = build();
    const id = w.mergedRequest();
    expect(w.state(id)).toBe('in-progress');
    const report = w.pass();
    expect(report).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
    expect(w.last(id)).toMatchObject({ move: 'close', actorKind: 'server', actor: 'done-tests', fromState: 'in-progress', toState: 'done',
      reason: null, actId: null });
  });

  it('(1) an open linked run, or a run closed with an unmerged PR, closes nothing', () => {
    const w = build();
    const id = w.request();
    const run = w.working('a', 1, id);
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(id)).toBe('in-progress');
    w.closeRun(run, 'a', false);
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(id)).toBe('in-progress');
    expect(w.logs).toEqual([]);
  });

  it('(1) a request in no state the lane reads (routed, received, blocked) is never judged, even with a merged run', () => {
    const w = build();
    const routed = w.open();
    w.mv(routed, 'route', 'overlord', { set: { owner: 'a', doneTest: RUN_CLOSED, expectedPaths: [] } });
    w.closeRun(w.working('a', 1, routed), 'a', true);
    const received = w.open();
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(routed)).toBe('routed');
    expect(w.state(received)).toBe('received');
  });

  it('(2) run-closed beside operator-confirms closes done-unverified once the run merged, and the next pass leaves it there', () => {
    const w = build();
    const id = w.mergedRequest([{ predicate: 'run-closed' }, { predicate: 'operator-confirms' }]);
    expect(w.pass()).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done-unverified');
    expect(w.last(id)).toMatchObject({ move: 'close-unverified', actorKind: 'server', actor: 'done-tests', fromState: 'in-progress',
      toState: 'done-unverified' });
    const before = w.moveCount();
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(id)).toBe('done-unverified');
    expect(w.moveCount()).toBe(before);
  });

  it('(2) run-closed beside review-passed, with no review run, is pending: the request stays in progress', () => {
    // review-passed is unmeasurable in W2 once a review closed done, and pending while there is none, which is this case.
    const w = build();
    const id = w.mergedRequest([{ predicate: 'run-closed' }, { predicate: 'review-passed' }]);
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(id)).toBe('in-progress');
  });

  it('(2) a test of run-closed alone, set while in progress, closes done on the first pass once the run merged', () => {
    const w = build();
    const id = w.request();
    const run = w.working('a', 1, id);
    expect(w.pass()).toEqual(ZERO);
    w.closeRun(run, 'a', true);
    expect(w.pass()).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
  });

  it('(2) a done-unverified request whose every predicate now passes closes done, and one whose run is still open stays', () => {
    const w = build();
    const id = w.request();
    const run = w.working('a', 1, id);
    w.mv(id, 'close-unverified', 'server');
    expect(w.state(id)).toBe('done-unverified');
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(id)).toBe('done-unverified');
    w.closeRun(run, 'a', true);
    expect(w.pass()).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
    expect(w.last(id)).toMatchObject({ move: 'close', actor: 'done-tests', fromState: 'done-unverified', toState: 'done' });
  });

  it('a stored test that does not parse is counted unreadable and moves nothing', () => {
    const w = build();
    const id = w.mergedRequest('not a list');
    expect(w.pass()).toEqual({ ...ZERO, unreadable: 1 });
    expect(w.state(id)).toBe('in-progress');
  });

  it('(A1) an in-progress request with no done test at all is skipped and not counted, so no line is written for it', () => {
    // A parent `start-parent` brought to in-progress carries no test: its routed child starts it (Table 5 row 4).
    const w = build();
    const parent = w.open();
    w.inProgress(w.open(parent));
    expect(w.state(parent)).toBe('in-progress');
    expect(requestById(w.db, parent)).toMatchObject({ doneTest: null });
    expect(w.pass()).toEqual(ZERO);
    expect(w.pass()).toEqual(ZERO);
    expect(w.logs).toEqual([]);
    expect(w.state(parent)).toBe('in-progress');
  });
});

describe('the done-test lane: a parent with an open child (review 4306 F1)', () => {
  it('a parent routed with a test, then given a child, is not closed by its own merged run while the child is open, writes no line, '
    + 'and closes on Table 5 once the child closes', () => {
    const w = build();
    const parent = w.mergedRequest();                                   // routed with a test, acknowledged, its own run merged
    const child = w.inProgress(w.open(parent));                         // then given a child, still open
    const before = w.moveCount();
    expect(w.pass()).toEqual({ ...ZERO, waiting: 1 });
    expect(w.pass()).toEqual({ ...ZERO, waiting: 1 });                  // held each pass, never refused or logged
    expect(w.logs).toEqual([]);
    expect(w.state(parent)).toBe('in-progress');
    expect(w.moveCount()).toBe(before);
    // The last counting child closes: the follow-on step closes the parent in that transaction (Table 5 row 3, `close-parent`).
    w.mv(child, 'close', 'server', { set: { closeNote: 'a note' } });
    expect(w.state(parent)).toBe('done');
    expect(w.last(parent)).toMatchObject({ move: 'close-parent', actorKind: 'server', actor: 'follow-on' });
    expect(w.pass()).toEqual(ZERO);
  });
});

describe('the done-test lane: a failed read holds, a stale revision is skipped', () => {
  it('(3) a read that throws holds the request with no move and no log line; the next pass, reading normally, closes it', () => {
    const w = build();
    const id = w.mergedRequest();
    const before = w.moveCount();
    let calls = 0;
    const reads = portOf(w.coord, { runsForRequest: (rid, owner) => {
      if (calls++ === 0) throw sqliteError();
      return w.coord.runsForRequest(rid, owner);
    } });
    expect(w.pass(reads)).toEqual(ZERO);
    expect(w.state(id)).toBe('in-progress');
    expect(w.moveCount()).toBe(before);
    expect(w.logs).toEqual([]);
    expect(w.pass(reads)).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
  });

  it('(3, A2) a passed predicate beside a read that throws holds the request (Table 4 row 2); the next pass, reading normally, closes it', () => {
    const w = build();
    const id = w.mergedRequest([{ predicate: 'run-closed' }, { predicate: 'goals-modified' }]);
    const row = requestById(w.db, id);
    if (row === 'absent' || row.owner === null) throw new Error('fixture: the request has no owner');
    w.coord.addModification(row.owner,{ text: 't', ruling: null, itemId: null, pr: null, requestId: id }, AT);
    const before = w.moveCount();
    const throwing = portOf(w.coord, { modificationsForRequest: () => { throw sqliteError(); } });
    expect(w.pass(throwing)).toEqual(ZERO);                               // run-closed passed, goals-modified unmeasured: hold
    expect(w.state(id)).toBe('in-progress');
    expect(w.moveCount()).toBe(before);
    expect(w.logs).toEqual([]);
    expect(w.pass()).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
  });

  it('(4) a request that moved between the lane\'s read and its plan is skipped as stale, and the next pass closes it', () => {
    // The lane reads the open rows, then reads the request's runs, then plans with `expectRevision` set to the revision it read. The
    // double moves the request away and back (an operator's take and hand back, two revisions) inside that second read, once.
    const w = build();
    const id = w.mergedRequest();
    let calls = 0;
    const reads = portOf(w.coord, { runsForRequest: (rid, owner) => {
      if (calls++ === 0) {
        w.mv(id, 'take', 'operator', { reason: 'operator-took-it' });
        w.mv(id, 'hand-back-in-progress', 'operator');
      }
      return w.coord.runsForRequest(rid, owner);
    } });
    const revisionBefore = (requestById(w.db, id) as { revision: number }).revision;
    expect(w.pass(reads)).toEqual({ ...ZERO, stale: 1 });
    expect(w.state(id)).toBe('in-progress');
    expect((requestById(w.db, id) as { revision: number }).revision).toBe(revisionBefore + 2);
    expect(w.logs).toEqual([]);
    expect(w.pass(reads)).toEqual({ ...ZERO, closed: 1 });
    expect(w.state(id)).toBe('done');
  });
});

describe('the done-test lane: the re-measure of blocked requests', () => {
  it('(5) a request blocked on a programme that ended done with no open run is unblocked by the pass', () => {
    const w = build();
    w.programme('programme-a', 'active');
    const id = w.request('a', null);
    w.mv(id, 'block', 'owner', { set: { dependsOn: 'programme:programme-a' } });
    expect(w.state(id)).toBe('blocked');
    w.setProgrammeState('programme-a', 'done');
    const report = w.pass();
    expect(report.remeasured).toBe(1);
    expect(w.state(id)).toBe('in-progress');
    expect(w.last(id)).toMatchObject({ move: 'unblock', actorKind: 'server', fromState: 'blocked', toState: 'in-progress' });
  });

  it('(5) a programme that ended with a run still open holds its dependent blocked', () => {
    const w = build();
    w.programme('programme-a', 'active');
    const id = w.request('a', null);
    w.mv(id, 'block', 'owner', { set: { dependsOn: 'programme:programme-a' } });
    w.setProgrammeState('programme-a', 'done');
    w.programmeRun('programme-a', 'working');
    expect(w.pass().remeasured).toBe(0);
    expect(w.state(id)).toBe('blocked');
  });

  it('(5) a request blocked on a request that is done is unblocked by the pass', () => {
    const w = build();
    const dep = w.request('a', null);
    const id = w.request('b', null);
    w.mv(id, 'block', 'owner', { set: { dependsOn: `request:${dep}` } });
    w.endQuietly(dep, 'close');
    expect(w.state(dep)).toBe('done');
    expect(w.state(id)).toBe('blocked');
    expect(w.pass().remeasured).toBe(1);
    expect(w.state(id)).toBe('in-progress');
    expect(w.last(id)).toMatchObject({ move: 'unblock', actorKind: 'server', actor: 'follow-on' });
  });

  it('(6) a request blocked on a request that was dropped is moved to needs-you, reason dependency-ended', () => {
    const w = build();
    const dep = w.open();
    const id = w.request('b', null);
    w.mv(id, 'block', 'owner', { set: { dependsOn: `request:${dep}` } });
    w.endQuietly(dep, 'drop');
    expect(w.state(dep)).toBe('dropped');
    expect(w.state(id)).toBe('blocked');
    expect(w.pass().remeasured).toBe(1);
    expect(w.state(id)).toBe('needs-you');
    expect(w.last(id)).toMatchObject({ move: 'needs-you', actorKind: 'server', reason: 'dependency-ended', fromState: 'blocked' });
  });

  it('(6) a request blocked on a request that failed, or a programme that was abandoned, is moved to needs-you too', () => {
    const w = build();
    const failed = w.request('a', null);
    const onFailed = w.request('b', null);
    w.mv(onFailed, 'block', 'owner', { set: { dependsOn: `request:${failed}` } });
    w.endQuietly(failed, 'fail');
    w.programme('programme-a', 'active');
    const onProgramme = w.request('c', null);
    w.mv(onProgramme, 'block', 'owner', { set: { dependsOn: 'programme:programme-a' } });
    w.setProgrammeState('programme-a', 'abandoned');
    expect(w.pass().remeasured).toBe(2);
    for (const id of [onFailed, onProgramme]) {
      expect(w.state(id)).toBe('needs-you');
      expect(w.last(id)).toMatchObject({ move: 'needs-you', reason: 'dependency-ended' });
    }
  });
});

describe('the done-test lane: the re-measure of open parents', () => {
  it('(7) a parent whose children all closed done while no follow-on ran is closed by the next pass', () => {
    const w = build();
    const { parent, children } = w.parentOfDoneChildren();
    for (const c of children) expect(w.state(c)).toBe('done');
    expect(w.state(parent)).toBe('in-progress');
    const report = w.pass();
    expect(report.remeasured).toBe(1);
    expect(w.state(parent)).toBe('done');
    expect(w.last(parent)).toMatchObject({ move: 'close-parent', actorKind: 'server', actor: 'follow-on', fromState: 'in-progress',
      toState: 'done' });
  });

  it('(7) a parent with a child still open is left alone', () => {
    const w = build();
    const parent = w.request();
    const done = w.inProgress(w.open(parent));
    w.inProgress(w.open(parent));
    w.endQuietly(done, 'close');
    expect(w.pass()).toEqual(ZERO);
    expect(w.state(parent)).toBe('in-progress');
  });

  it('(8) the boot pass closes such a parent too and returns remeasured of at least one, judging no request\'s test', () => {
    const w = build();
    const { parent } = w.parentOfDoneChildren();
    const merged = w.mergedRequest();
    const report = w.boot();
    expect(report.remeasured).toBeGreaterThanOrEqual(1);
    expect(report).toMatchObject({ closed: 0, stale: 0, waiting: 0, refused: 0, unreadable: 0, failed: 0 });
    expect(w.state(parent)).toBe('done');
    expect(w.state(merged)).toBe('in-progress');
    expect(w.logs).toHaveLength(1);
    expect(w.logs[0]).toMatch(/^ccrc-server: the done-test boot pass: remeasured=\d+ failed=\d+$/);
  });

  it('(8) the boot pass of a database with nothing to re-measure is quiet', () => {
    const w = build();
    w.mergedRequest();
    expect(w.boot()).toEqual(ZERO);
    expect(w.logs).toEqual([]);
  });
});

describe('the done-test lane: a second pass, and what a line says', () => {
  it('(9) a second pass changes nothing: no new move row, no changed request row, no new sequence line', () => {
    const w = build();
    const closes = w.mergedRequest();
    const unverified = w.mergedRequest([{ predicate: 'run-closed' }, { predicate: 'operator-confirms' }]);
    const { parent } = w.parentOfDoneChildren();
    const dep = w.request('a', null);
    const blocked = w.request('b');
    w.mv(blocked, 'block', 'owner', { set: { dependsOn: `request:${dep}` } });
    w.endQuietly(dep, 'close');
    const first = w.pass();
    expect(first.closed).toBe(2);
    expect(first.remeasured).toBe(2);
    expect([w.state(closes), w.state(unverified), w.state(parent), w.state(blocked)])
      .toEqual(['done', 'done-unverified', 'done', 'in-progress']);
    const after = w.snap();
    const moves = w.moveCount();
    expect(w.pass()).toEqual(ZERO);
    expect(w.moveCount()).toBe(moves);
    expect(w.snap()).toBe(after);
    expect(w.boot()).toEqual(ZERO);
    expect(w.snap()).toBe(after);
  });

  it('(10) the summary line carries counts only, and no request text appears in any line', () => {
    const w = build();
    const summary = 'PRIVATE-SUMMARY-WORDS of the operator';
    w.mergedRequest(RUN_CLOSED, summary);
    w.request('a', 'not a list', 'ANOTHER-PRIVATE-SUMMARY');
    w.pass();
    expect(w.logs).toHaveLength(1);
    expect(w.logs[0]).toMatch(SUMMARY_LINE);
    expect(w.logs[0]).toBe('ccrc-server: the done-test lane: closed=1 stale=0 waiting=0 refused=0 unreadable=1 failed=0 remeasured=0');
    for (const line of w.logs) {
      expect(line).not.toContain('PRIVATE');
      expect(line).not.toContain('operator');
      expect(line).not.toContain('run-closed');
      expect(line).not.toContain('not a list');
    }
  });

  it('(10) a pass that did and measured nothing logs no line at all', () => {
    const w = build();
    w.request();
    expect(w.pass()).toEqual(ZERO);
    expect(w.logs).toEqual([]);
  });

  it('(10) a failed read of the open requests is one line naming the error class, never its message', () => {
    const w = build();
    w.request();
    const db = Object.create(w.db, { prepare: { value: () => { throw sqliteError(); } } }) as DatabaseSync;
    const report = runDoneTestPass({ db, reads: w.coord }, NOW, (line) => w.logs.push(line));
    expect(report).toEqual({ ...ZERO, failed: 1 });
    expect(w.logs).toEqual(['ccrc-server: the done-test lane could not read the open requests: SqliteError']);
    expect(w.logs.join('\n')).not.toContain('locked');
  });
});
