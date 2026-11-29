// Overlord W2 done tests B, Task B2 (plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md` §7, Step 1): the follow-on
// step of the request store, on fixture databases. After a caller's move, `applyRequestMoveInTx` makes the parent and dependency
// moves it causes (as actor `server`, with no act), inside the same transaction and under a savepoint. Each case opens its own
// database in a temp dir, with neutral names, never the live HOME.
//
// The plan's throwing-read case says "the act journal and the database agree". The act journal is not on `main` yet, so these
// cases pin the database side only (the caller's move stands, the step's own rows are rolled back); the journal side waits for it.
//
// A note on the cap case: a parent has no parent of its own (a child never has children) and an unblocked request is `in-progress`,
// so no chain of moves reaches 16 by itself. The reachable way past the cap is a fan: one request ends and 18 blocked requests wait on it.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, blockedOn, blockedRequests, childrenOf, FOLLOW_ON_READS, movesOf, openParents,
  planRequestInsertInTx, planRequestMoveInTx, requestById, type FollowOnReads, type RequestInsertInput, type RequestMoveInput,
  type RequestRow,
} from '../src/coord/overlordRequestStore.js';
import { REQUEST_NEXT_MOVE_MS, type RequestActor, type RequestMove } from '../../shared/overlordRequests.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-follow-on-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } }
});
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-follow-on-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const AT = 1_800_000_000_000;
const ACTOR_ID: Record<RequestActor, string> = { overlord: 'overlord-a', owner: 'lane-a-project-a', server: 'server', operator: 'acct:operator-a' };
const CLOSE = { closeNote: 'a note' };
const HOUR = REQUEST_NEXT_MOVE_MS;

// ---------------------------------------------------------------------------------------------------------------- helpers

const insertInput = (over: Partial<RequestInsertInput> = {}): RequestInsertInput => ({
  origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [], cites: [], journalHighest: null,
  actor: 'overlord', actorId: ACTOR_ID.overlord, at: AT, ...over,
});
const open = (db: DatabaseSync, over: Partial<RequestInsertInput> = {}): number => tx(db, () => {
  const p = planRequestInsertInTx(db, insertInput(over));
  if (!p.ok) throw new Error(`open refused: ${p.why}`);
  return applyRequestInsertInTx(db, p.plan).row.id;
});

const OWNER_MOVES: readonly RequestMove[] = ['acknowledge', 'counter', 'decline', 'block', 'fail'];
const OVERLORD_MOVES: readonly RequestMove[] = ['route', 're-relay', 'route-elsewhere', 'drop', 'escalate'];
const OPERATOR_MOVES: readonly RequestMove[] = ['answer', 'answer-recorded', 'take', 'confirm', 'withdraw'];
const moveInput = (id: number, move: RequestMove, over: Partial<RequestMoveInput> = {}): RequestMoveInput => {
  const actor: RequestActor = over.actor ?? (OWNER_MOVES.includes(move) ? 'owner' : OVERLORD_MOVES.includes(move) ? 'overlord'
    : OPERATOR_MOVES.includes(move) ? 'operator' : 'server');
  return { id, move, actor, actorId: ACTOR_ID[actor], at: AT + 10, expectRevision: null, reason: null, promiseAt: null, set: {}, ...over };
};
/** Plan and apply one move in one transaction, with the follow-on step's read port when a double is given. */
const mv = (db: DatabaseSync, id: number, move: RequestMove, over: Partial<RequestMoveInput> = {}, actId: number | null = null,
  reads: FollowOnReads = FOLLOW_ON_READS) => tx(db, () => {
  const p = planRequestMoveInTx(db, moveInput(id, move, over));
  if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
  return applyRequestMoveInTx(db, p.plan, actId, reads);
});

/** received -> routed -> in-progress, the owner having acknowledged. */
const toInProgress = (db: DatabaseSync, id: number): void => {
  mv(db, id, 'route', { set: { owner: 'project-a' } });
  mv(db, id, 'acknowledge');
};
const blockOn = (db: DatabaseSync, id: number, dependsOn: string) => {
  toInProgress(db, id);
  return mv(db, id, 'block', { set: { dependsOn } });
};
const rowOf = (db: DatabaseSync, id: number): RequestRow => {
  const r = requestById(db, id);
  if (r === 'absent') throw new Error(`request ${id} absent`);
  return r;
};
const stateOf = (db: DatabaseSync, id: number): string => rowOf(db, id).state;
const lastMove = (db: DatabaseSync, id: number) => movesOf(db, id).at(-1)!;
const requestLines = (db: DatabaseSync) => db.prepare("SELECT * FROM overlord_sequence WHERE kind = 'request' ORDER BY seq").all() as
  { seq: number; kind: string; id: string; state: string; actor: string; actorKind: string; at: number }[];
const warnSpy = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);
const warned = (spy: ReturnType<typeof warnSpy>): string[] => spy.mock.calls.map((c) => String(c[0]));
/** A programme row. An ended state carries its decided end (`planEnd` the same word) unless `planEnd` is given: null is a kept
 *  end, one the operator has not decided. */
const programme = (db: DatabaseSync, slug: string, state: string, planEnd: string | null = ['done', 'abandoned'].includes(state) ? state : null): void => {
  db.prepare('INSERT INTO programs (slug, title, createdAt, state, planEnd) VALUES (?, ?, 1, ?, ?)').run(slug, slug, state, planEnd);
};
const programmeRun = (db: DatabaseSync, slug: string, state: string): void => {
  db.prepare("INSERT INTO runs (program, wave, project, state, openedAt) VALUES (?, 1, 'project-a', ?, 1)").run(slug, state);
};

// ------------------------------------------------------------------------------------------------------- a parent follows

describe('the follow-on step: a parent', () => {
  it('a child\'s route starts its received parent in the same transaction (Table 5 row 4, start-parent), read through parentFactsOf (A3)', () => {
    const db = openDb();
    const p = open(db);
    const c = open(db, { parentRequestId: p });
    expect(stateOf(db, p)).toBe('received');
    const routed = mv(db, c, 'route', { set: { owner: 'project-a' } });
    expect(routed.followOns).toEqual([{ id: p, move: 'start-parent', seq: expect.any(Number) }]);
    expect(stateOf(db, p)).toBe('in-progress');
    expect(lastMove(db, p)).toMatchObject({ move: 'start-parent', actorKind: 'server', actor: 'follow-on', fromState: 'received',
      toState: 'in-progress', actId: null });
    // A second child's route finds the parent already started: nothing follows.
    const c2 = open(db, { parentRequestId: p });
    expect(mv(db, c2, 'route', { set: { owner: 'project-a' } }).followOns).toEqual([]);
  });

  it('closing the last counting child closes its in-progress parent in the same transaction, with one request line each', () => {
    const db = openDb();
    const p = open(db); toInProgress(db, p);
    const c = open(db, { parentRequestId: p }); toInProgress(db, c);
    const pBefore = rowOf(db, p);
    const linesBefore = requestLines(db).length;

    // The same transaction: an abort after the apply takes both rows back.
    expect(() => tx(db, () => {
      const plan = planRequestMoveInTx(db, moveInput(c, 'close', { set: CLOSE }));
      if (!plan.ok) throw new Error(plan.why);
      expect(applyRequestMoveInTx(db, plan.plan, 77).followOns).toHaveLength(1);
      throw new Error('abort');
    })).toThrow('abort');
    expect(stateOf(db, c)).toBe('in-progress');
    expect(requestById(db, p)).toEqual(pBefore);
    expect(requestLines(db)).toHaveLength(linesBefore);

    const r = mv(db, c, 'close', { set: CLOSE }, 77);
    expect(r.row.state).toBe('done');
    expect(r.followOns).toEqual([{ id: p, move: 'close-parent', seq: expect.any(Number) }]);
    expect(requestById(db, p)).toMatchObject({ state: 'done', closedAt: AT + 10, revision: 3, followUpAt: null });
    expect(lastMove(db, p)).toMatchObject({ move: 'close-parent', actorKind: 'server', actor: 'follow-on', fromState: 'in-progress',
      toState: 'done', reason: null, actId: null, revision: 3, at: AT + 10 });
    expect(lastMove(db, c)).toMatchObject({ move: 'close', actId: 77 });
    const lines = requestLines(db);
    expect(lines).toHaveLength(linesBefore + 2);
    expect(lines.slice(-2)).toEqual([
      { seq: r.seq, kind: 'request', id: String(c), state: 'done', actor: 'server', actorKind: 'server', at: AT + 10 },
      { seq: r.followOns[0]!.seq, kind: 'request', id: String(p), state: 'done', actor: 'follow-on', actorKind: 'server', at: AT + 10 },
    ]);
  });

  it('a child that fails moves its in-progress parent to needs-you with the reason child-ended', () => {
    const db = openDb();
    const p = open(db); toInProgress(db, p);
    const c1 = open(db, { parentRequestId: p }); toInProgress(db, c1);
    const c2 = open(db, { parentRequestId: p }); toInProgress(db, c2);
    const r = mv(db, c1, 'fail', { set: CLOSE });
    expect(r.followOns).toEqual([{ id: p, move: 'needs-you', seq: expect.any(Number) }]);
    expect(stateOf(db, p)).toBe('needs-you');
    expect(stateOf(db, c2)).toBe('in-progress');
    expect(lastMove(db, p)).toMatchObject({ move: 'needs-you', actorKind: 'server', actor: 'follow-on', fromState: 'in-progress',
      toState: 'needs-you', reason: 'child-ended', actId: null });
  });

  it('the operator\'s answer-recorded on that needs-you parent, with another child still open, resumes it', () => {
    const db = openDb();
    const p = open(db); toInProgress(db, p);
    const c1 = open(db, { parentRequestId: p }); toInProgress(db, c1);
    const c2 = open(db, { parentRequestId: p }); toInProgress(db, c2);
    mv(db, c1, 'fail', { set: CLOSE, at: AT + 20 });
    expect(stateOf(db, p)).toBe('needs-you');
    const r = mv(db, p, 'answer-recorded', { at: AT + 100 });
    expect(r.followOns).toEqual([{ id: p, move: 'resume-parent', seq: expect.any(Number) }]);
    expect(stateOf(db, p)).toBe('in-progress');
    const moves = movesOf(db, p).slice(-2);
    expect(moves[0]).toMatchObject({ move: 'answer-recorded', actorKind: 'operator' });
    expect(moves[1]).toMatchObject({ move: 'resume-parent', actorKind: 'server', actor: 'follow-on', fromState: 'needs-you',
      toState: 'in-progress', reason: null, at: AT + 100 });
  });
});

// ---------------------------------------------------------------------------------------------------- a dependency follows

describe('the follow-on step: a dependency', () => {
  it('a request that enters blocked on a request already done is unblocked in the same transaction', () => {
    const db = openDb();
    const d = open(db);
    mv(db, d, 'close-unowned', { set: CLOSE });
    expect(stateOf(db, d)).toBe('done');
    const r = open(db);
    const blocked = blockOn(db, r, `request:${d}`);
    expect(blocked.row.state).toBe('blocked');                                     // the caller's move's own row, as its move row
    expect(blocked.move).toMatchObject({ move: 'block', toState: 'blocked' });
    expect(blocked.followOns).toEqual([{ id: r, move: 'unblock', seq: expect.any(Number) }]);
    const moves = movesOf(db, r).slice(-2);
    expect(moves.map((m) => [m.move, m.actorKind, m.toState])).toEqual([['block', 'owner', 'blocked'], ['unblock', 'server', 'in-progress']]);
    expect(requestById(db, r)).toMatchObject({ state: 'in-progress', dependsOn: `request:${d}`, revision: 4 });
  });

  it('a dependency that is dropped moves its blocked dependent to needs-you with the reason dependency-ended', () => {
    const db = openDb();
    const d = open(db);
    const r = open(db);
    expect(blockOn(db, r, `request:${d}`).followOns).toEqual([]);
    expect(stateOf(db, r)).toBe('blocked');
    const dropped = mv(db, d, 'drop', { reason: 'dropped', set: CLOSE });
    expect(dropped.followOns).toEqual([{ id: r, move: 'needs-you', seq: expect.any(Number) }]);
    expect(stateOf(db, r)).toBe('needs-you');
    expect(lastMove(db, r)).toMatchObject({ move: 'needs-you', actorKind: 'server', actor: 'follow-on', fromState: 'blocked',
      toState: 'needs-you', reason: 'dependency-ended', actId: null });
  });

  it('a dependency that ends done unblocks its blocked dependents, oldest first', () => {
    const db = openDb();
    const d = open(db);
    const r1 = open(db); const r2 = open(db);
    blockOn(db, r1, `request:${d}`); blockOn(db, r2, `request:${d}`);
    const closed = mv(db, d, 'close-unowned', { set: CLOSE });
    expect(closed.followOns.map((f) => [f.id, f.move])).toEqual([[r1, 'unblock'], [r2, 'unblock']]);
    expect([stateOf(db, r1), stateOf(db, r2)]).toEqual(['in-progress', 'in-progress']);
  });

  // The programme's durable end is its end decided (`endRecorded`: the state ended and `planEnd` the same word) AND no open run
  // (`runFactsOf`), never the state column alone (plan Table 6, F9). On this tree a programme's state ends only by decision, so
  // a programme between two waves is one that is not ended; a kept end (`planEnd` null) is the column alone.
  const PROGRAMME_ROWS: readonly { name: string; state: string | null; planEnd?: string | null; runs: readonly string[]; to: string; move: string | null; reason?: string }[] = [
    { name: 'active, no run (between waves)', state: 'active', runs: [], to: 'blocked', move: null },
    { name: 'done, no run, its end kept and not decided (planEnd null)', state: 'done', planEnd: null, runs: [], to: 'blocked', move: null },
    { name: 'abandoned, no run, its end kept (planEnd null)', state: 'abandoned', planEnd: null, runs: [], to: 'blocked', move: null },
    { name: 'done, no run, its record naming another end', state: 'done', planEnd: 'abandoned', runs: [], to: 'blocked', move: null },
    { name: 'paused, no run', state: 'paused', runs: [], to: 'blocked', move: null },
    { name: 'active with an open run', state: 'active', runs: ['working'], to: 'blocked', move: null },
    { name: 'done with an open run', state: 'done', runs: ['working'], to: 'blocked', move: null },
    { name: 'abandoned with an open run', state: 'abandoned', runs: ['dispatched'], to: 'blocked', move: null },
    { name: 'no such programme', state: null, runs: [], to: 'blocked', move: null },
    { name: 'done, no run', state: 'done', runs: [], to: 'in-progress', move: 'unblock' },
    { name: 'done, its runs closed', state: 'done', runs: ['done', 'failed'], to: 'in-progress', move: 'unblock' },
    { name: 'abandoned, no run', state: 'abandoned', runs: [], to: 'needs-you', move: 'needs-you', reason: 'dependency-ended' },
  ];
  for (const row of PROGRAMME_ROWS) {
    it(`a request blocked on a programme: ${row.name} leaves it ${row.to}`, () => {
      const db = openDb();
      if (row.state !== null) programme(db, 'programme-a', row.state, ...(row.planEnd === undefined ? [] : [row.planEnd]));
      for (const s of row.runs) programmeRun(db, 'programme-a', s);
      const r = open(db);
      const blocked = blockOn(db, r, 'programme:programme-a');
      expect(blocked.followOns.map((f) => f.move)).toEqual(row.move === null ? [] : [row.move]);
      expect(stateOf(db, r)).toBe(row.to);
      if (row.reason !== undefined) expect(lastMove(db, r)).toMatchObject({ move: row.move, reason: row.reason, actorKind: 'server' });
    });
  }
});

// ------------------------------------------------------------------------------------------------- the cap, refusals, throws

describe('the follow-on step: the cap, a refused plan and a throwing read', () => {
  it('stops at 16 follow-on moves and logs capped; the caller\'s move stands and the next requests stay blocked', () => {
    const db = openDb();
    const warn = warnSpy();
    const d = open(db);
    const dependents = Array.from({ length: 18 }, () => open(db));
    for (const r of dependents) blockOn(db, r, `request:${d}`);
    const linesBefore = requestLines(db).length;
    const r = mv(db, d, 'close-unowned', { set: CLOSE });
    expect(r.row.state).toBe('done');
    expect(r.followOns).toHaveLength(16);
    expect(r.followOns.map((f) => [f.id, f.move])).toEqual(dependents.slice(0, 16).map((id) => [id, 'unblock']));
    expect(dependents.slice(0, 16).map((id) => stateOf(db, id))).toEqual(Array(16).fill('in-progress'));
    expect(dependents.slice(16).map((id) => stateOf(db, id))).toEqual(['blocked', 'blocked']);
    expect(requestLines(db)).toHaveLength(linesBefore + 1 + 16);
    const capped = warned(warn).filter((l) => l.includes('capped'));
    expect(capped).toEqual([`ccrc-server: request follow-on: request ${d} cascade capped at 16 moves`]);
  });

  it('a follow-on the table refuses is logged and leaves the caller\'s move written', () => {
    const db = openDb();
    const warn = warnSpy();
    const p = open(db);
    const c = open(db, { parentRequestId: p });
    // A read double that says the parent is in-progress with a done child, while its row is still `received`: `close-parent`
    // does not leave `received`, so the planner refuses it.
    const reads: FollowOnReads = {
      ...FOLLOW_ON_READS,
      parentFacts: () => ({ state: 'in-progress', takenFrom: null, answered: false, answeredAt: null,
        children: [{ state: 'done', endedAt: AT, routed: true }] }),
    };
    const r = mv(db, c, 'close-unowned', { set: CLOSE }, null, reads);
    expect(r.row.state).toBe('done');
    expect(r.followOns).toEqual([]);
    expect(requestById(db, p)).toMatchObject({ state: 'received', revision: 0 });
    expect(movesOf(db, p)).toHaveLength(1);
    expect(warned(warn)).toContain(`ccrc-server: request follow-on: request ${p} close-parent refused: not-from`);
    expect(lastMove(db, c)).toMatchObject({ move: 'close-unowned', toState: 'done' });
  });

  it('THE THROWING READ (F3): the caller\'s move commits, the follow-on is empty and rolled back, and a rolled back line is logged', () => {
    const db = openDb();
    const warn = warnSpy();
    const p = open(db); toInProgress(db, p);
    const c = open(db, { parentRequestId: p }); toInProgress(db, c);
    const pBefore = rowOf(db, p);
    const pMoves = movesOf(db, p).length;
    const linesBefore = requestLines(db).length;
    const reads: FollowOnReads = { ...FOLLOW_ON_READS, childrenOf: () => { throw new Error('boom: a private message'); } };
    const r = mv(db, c, 'close', { set: CLOSE }, 5, reads);
    expect(r.row.state).toBe('done');
    expect(r.followOns).toEqual([]);
    expect(db.isTransaction).toBe(false);
    expect(stateOf(db, c)).toBe('done');
    expect(lastMove(db, c)).toMatchObject({ move: 'close', actId: 5 });
    // Only the parent's clock moved, and the caller's own move did that (F2: its last open child ended), outside the savepoint.
    expect(requestById(db, p)).toEqual({ ...pBefore, followUpAt: AT + 10 + HOUR });
    expect(movesOf(db, p)).toHaveLength(pMoves);
    expect(requestLines(db)).toHaveLength(linesBefore + 1);
    const lines = warned(warn);
    expect(lines).toEqual([`ccrc-server: request follow-on: request ${c} rolled back: Error`]);
    expect(lines.join('\n')).not.toContain('boom');
  });

  it('a throw AFTER one follow-on move was applied rolls that move back too, while the caller\'s move stands', () => {
    const db = openDb();
    const warn = warnSpy();
    const p = open(db); toInProgress(db, p);
    const c = open(db, { parentRequestId: p }); toInProgress(db, c);
    const pBefore = rowOf(db, p);
    const pMoves = movesOf(db, p).length;
    const linesBefore = requestLines(db).length;
    // The walk: the parent closes (move 1), then `blockedOn` is asked for the parent (call 1) and for the child (call 2, throws).
    let calls = 0;
    const reads: FollowOnReads = {
      ...FOLLOW_ON_READS,
      blockedOn: (d, id) => { calls += 1; if (calls === 2) throw new Error('second read fails'); return FOLLOW_ON_READS.blockedOn(d, id); },
    };
    const r = mv(db, c, 'close', { set: CLOSE }, null, reads);
    expect(calls).toBe(2);
    expect(r.row.state).toBe('done');
    expect(r.followOns).toEqual([]);
    expect(stateOf(db, c)).toBe('done');
    expect(requestById(db, p)).toEqual({ ...pBefore, followUpAt: AT + 10 + HOUR });
    expect(stateOf(db, p)).toBe('in-progress');
    expect(movesOf(db, p)).toHaveLength(pMoves);
    expect(requestLines(db)).toHaveLength(linesBefore + 1);
    expect(warned(warn)).toEqual([`ccrc-server: request follow-on: request ${c} rolled back: Error`]);
    expect(db.isTransaction).toBe(false);
  });
});

// ----------------------------------------------------------------------------------------------------------- the four readers

describe('the follow-on readers', () => {
  it('childrenOf: the children of one request, oldest first, and none for a request without', () => {
    const db = openDb();
    const p = open(db);
    const other = open(db);
    const c1 = open(db, { parentRequestId: p }); const c2 = open(db, { parentRequestId: p });
    open(db, { parentRequestId: other });
    expect(childrenOf(db, p).map((r) => r.id)).toEqual([c1, c2]);
    expect(childrenOf(db, c1)).toEqual([]);
    expect(childrenOf(db, 999)).toEqual([]);
  });

  it('blockedOn: only requests in blocked whose dependsOn names that request', () => {
    const db = openDb();
    const d = open(db); const done = open(db); const elsewhere = open(db);
    mv(db, done, 'close-unowned', { set: CLOSE });
    const r1 = open(db); const r2 = open(db); const unblocked = open(db); const other = open(db); const onProgramme = open(db);
    programme(db, 'programme-a', 'active');
    blockOn(db, r1, `request:${d}`); blockOn(db, r2, `request:${d}`);
    blockOn(db, unblocked, `request:${done}`);          // unblocked at once; its dependsOn column stays
    blockOn(db, other, `request:${elsewhere}`);
    blockOn(db, onProgramme, 'programme:programme-a');
    expect(stateOf(db, unblocked)).toBe('in-progress');
    expect(requestById(db, unblocked)).toMatchObject({ dependsOn: `request:${done}` });
    expect(blockedOn(db, d).map((r) => r.id)).toEqual([r1, r2]);
    expect(blockedOn(db, done)).toEqual([]);
    expect(blockedOn(db, elsewhere).map((r) => r.id)).toEqual([other]);
    expect(blockedOn(db, 999)).toEqual([]);
  });

  it('openParents: open parents only, never a closed parent, a child or a request with no children', () => {
    const db = openDb();
    const childless = open(db);
    const p1 = open(db); const p2 = open(db);
    const c1 = open(db, { parentRequestId: p1 });
    toInProgress(db, p2);
    const c2 = open(db, { parentRequestId: p2 }); toInProgress(db, c2);
    mv(db, c2, 'close', { set: CLOSE });                // closes p2 by the follow-on step
    expect(stateOf(db, p2)).toBe('done');
    expect(openParents(db).map((r) => r.id)).toEqual([p1]);
    expect(openParents(db).map((r) => r.id)).not.toContain(childless);
    expect(openParents(db).map((r) => r.id)).not.toContain(c1);
  });

  it('blockedRequests: every request in blocked, whatever it waits on, oldest first', () => {
    const db = openDb();
    programme(db, 'programme-a', 'active');
    const d = open(db);
    const r1 = open(db); const r2 = open(db); const moving = open(db); const idle = open(db);
    blockOn(db, r1, `request:${d}`);
    blockOn(db, r2, 'programme:programme-a');
    toInProgress(db, moving);
    expect(blockedRequests(db).map((r) => r.id)).toEqual([r1, r2]);
    expect(blockedRequests(db).every((r) => r.state === 'blocked')).toBe(true);
    expect(blockedRequests(db).map((r) => r.id)).not.toContain(idle);
  });
});
