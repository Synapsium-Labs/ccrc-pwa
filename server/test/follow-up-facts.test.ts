// Overlord W2, the follow-up (plan `w2-follow-up.md` Task 4, FU3, FU6, F6, F7): the gatherer, `followUpFactsOf`, and `stallRepeatedSince`.
// A fixture coord.db with real requests, moves, runs and run events; the live word is a stub port, and a throwing port stands for an
// unreadable read. Fixture homes in temp dirs only, neutral names.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Presence } from '../../shared/api.js';
import {
  followUpFactsOf, liveWordOfListing, stallRepeatedSince, type FollowUpGathered, type FollowUpReadPort, type LiveWordPort,
} from '../src/coord/followUpFacts.js';
import type { RowStandingFacts } from '../src/sessionReading.js';
import { followUpLanePortOf } from '../src/coord/followUpLane.js';
import type { FollowUpRead } from '../src/coord/followUp.js';
import { removeTmpFixtures } from './tmpHelpers.js';
import {
  AT, HOUR, closeFixtures, closeRun, insertRequest, makeTemplate, moveRequest, nameRequest, openFixture, openRunFor, requestRow, routedRequest,
  runEvent, stallEvent, type Fixture,
} from './followUpHarness.js';

let template = '';
beforeAll(() => { template = makeTemplate('ccrc-follow-up-facts-template-'); });
afterEach(closeFixtures);
afterAll(() => removeTmpFixtures());

const alive: LiveWordPort = () => ({ kind: 'measured', presence: 'alive' });
const rung: FollowUpRead<'full'> = { kind: 'measured', value: 'full' };
const CADENCE = 60_000;

const readOf = (f: Fixture): FollowUpReadPort => followUpLanePortOf({ coord: f.coord, ladder: () => ({ kind: 'unmeasured', why: 'unused' }) }).read;
const gather = (f: Fixture, over: Partial<FollowUpReadPort> = {}, live: LiveWordPort = alive): readonly FollowUpGathered[] =>
  followUpFactsOf({ ...readOf(f), ...over }, live, rung, CADENCE);
const only = (f: Fixture, over: Partial<FollowUpReadPort> = {}, live: LiveWordPort = alive): FollowUpGathered => {
  const g = gather(f, over, live);
  expect(g).toHaveLength(1);
  return g[0]!;
};
const boom = (): never => { throw new Error('the read failed'); };
const measured = <T>(r: FollowUpRead<T>): T => { if (r.kind !== 'measured') throw new Error(`unmeasured: ${r.why}`); return r.value; };

describe('followUpFactsOf: which requests, and the shape it hands the deciders', () => {
  it('reads the open requests that have a clock, and hands the row, the streak\'s facts and the decider\'s', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const g = only(f);
    expect(g.row.id).toBe(id);
    expect(g.streak).toEqual({ state: 'routed', followUpAt: AT + 10 + HOUR, movedAt: null, movement: { kind: 'measured', value: AT + 10 }, newsAt: null,
      newsSeenAt: null, newsResets: 0 });
    expect(g.due).toMatchObject({ state: 'routed', rung, rungUnmeasuredSince: null, laneCadenceMs: CADENCE });
  });

  it('skips a request with no clock: one the operator took (needs-you) is nothing to follow up', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    moveRequest(f.db, id, 'take', { reason: 'operator-took-it', at: AT + 20 });
    expect(requestRow(f.db, id).followUpAt).toBeNull();
    expect(gather(f)).toEqual([]);
  });

  it('a failed openRequests throws to the lane: the pass is skipped, never read as an empty fleet', () => {
    const f = openFixture(template);
    expect(() => gather(f, { openRequests: boom })).toThrow('the read failed');
  });
});

describe('linked runs: the owner\'s, with their newest act or their opening time', () => {
  it('counts the owner\'s runs and not another programme\'s run that carries the same request id', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const mine = openRunFor(f, id, AT + 100);
    const theirs = openRunFor(f, null, AT + 200, { program: 'prog-b', claimedBy: 'lane-b' });
    nameRequest(f.db, theirs, id);
    runEvent(f.db, theirs, AT + 900, 'coordinator');
    const g = only(f);
    expect(measured(g.due.linkedRuns)).toEqual([{ open: true, lastActAt: AT + 100 }]);
    expect(mine).not.toBe(theirs);
    // Its act is not this streak's movement either.
    expect(measured(g.streak.movement)).toBe(AT + 10);
  });

  it('an open run with no act is sent with its opening time, never null; a closed run is not open', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    openRunFor(f, id, AT + 100);
    const second = openRunFor(f, id, AT + 150, { wave: 2 });
    runEvent(f.db, second, AT + 400, 'coordinator');
    closeRun(f.db, second);
    const runs = measured(only(f).due.linkedRuns);
    expect(runs).toEqual([{ open: true, lastActAt: AT + 100 }, { open: false, lastActAt: AT + 400 }]);
    expect(runs.every((r) => r.lastActAt !== null)).toBe(true);
  });

  it('a request with no owner reads its run inputs unmeasured, with a reason', () => {
    const f = openFixture(template);
    insertRequest(f.db);
    const g = only(f);
    expect(g.due.linkedRuns.kind).toBe('unmeasured');
    expect(g.stalls.kind).toBe('unmeasured');
    expect(g.due.coordinatorDead.kind).toBe('unmeasured');
    // Movement is measured: the open move is the only one, and it changes the state.
    expect(measured(g.streak.movement)).toBe(AT);
  });
});

describe('movement (FU6, F6, F7)', () => {
  it('a linked run\'s act after the movement mark is movement', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const run = openRunFor(f, id, AT + 100);
    runEvent(f.db, run, AT + 5 * HOUR, 'coordinator');
    expect(measured(only(f).streak.movement)).toBe(AT + 5 * HOUR);
  });

  it('a stall observation after the mark is NOT movement, and a raw operator-caused row is not an act either', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const run = openRunFor(f, id, AT + 100);
    runEvent(f.db, run, AT + 2 * HOUR, 'coordinator');
    stallEvent(f.db, run, AT + 5 * HOUR, 1);
    runEvent(f.db, run, AT + 6 * HOUR, 'operator', 'a lane wrote this');
    const g = only(f);
    expect(measured(g.streak.movement)).toBe(AT + 2 * HOUR);
    expect(measured(g.due.linkedRuns)).toEqual([{ open: true, lastActAt: AT + 2 * HOUR }]);
  });

  it('two stall-check observations of one run after the mark read stallRepeated true; one, or two before the mark, do not', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const run = openRunFor(f, id, AT + 100);
    stallEvent(f.db, run, AT + 3 * HOUR, 1);
    const stalls = (): FollowUpGathered['stalls'] => only(f).stalls;
    expect(measured(stalls())).toEqual([{ runId: run, rung: expect.stringMatching(/:1$/) as unknown as string, at: AT + 3 * HOUR }]);
    expect(stallRepeatedSince(stalls(), null)).toEqual({ kind: 'measured', value: false });
    stallEvent(f.db, run, AT + 4 * HOUR, 2);
    expect(stallRepeatedSince(stalls(), null)).toEqual({ kind: 'measured', value: true });
    expect(stallRepeatedSince(stalls(), AT + 2 * HOUR)).toEqual({ kind: 'measured', value: true });
    expect(stallRepeatedSince(stalls(), AT + 3 * HOUR)).toEqual({ kind: 'measured', value: false });
    expect(stallRepeatedSince(stalls(), AT + 4 * HOUR)).toEqual({ kind: 'measured', value: false });
  });

  it('different rungs, or different runs, never add up to a repeat', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const a = openRunFor(f, id, AT + 100);
    const b = openRunFor(f, id, AT + 110, { wave: 2 });
    stallEvent(f.db, a, AT + 3 * HOUR, 1, 1);
    stallEvent(f.db, a, AT + 4 * HOUR, 2, 2);
    stallEvent(f.db, b, AT + 5 * HOUR, 3, 1);
    expect(stallRepeatedSince(only(f).stalls, null)).toEqual({ kind: 'measured', value: false });
  });

  it('stallRepeatedSince keeps an unmeasured read unmeasured', () => {
    expect(stallRepeatedSince({ kind: 'unmeasured', why: 'x' }, null)).toEqual({ kind: 'unmeasured', why: 'x' });
  });

  it('a move that changes the state is movement by ANY actor: the operator, the owner and the server', () => {
    const f = openFixture(template);
    // The operator: took it, then handed it back (a new state with a clock again).
    const byOperator = routedRequest(f.db);
    moveRequest(f.db, byOperator, 'take', { reason: 'operator-took-it', at: AT + 2 * HOUR });
    moveRequest(f.db, byOperator, 'hand-back-routed', { at: AT + 3 * HOUR });
    // The owner: acknowledged it.
    const byOwner = routedRequest(f.db, AT + 100);
    moveRequest(f.db, byOwner, 'acknowledge', { at: AT + 4 * HOUR });
    // The server: unblocked it.
    const byServer = routedRequest(f.db, AT + 200);
    moveRequest(f.db, byServer, 'acknowledge', { at: AT + 210 });
    moveRequest(f.db, byServer, 'block', { at: AT + 220, set: { dependsOn: 'programme:prog-b' } });
    moveRequest(f.db, byServer, 'unblock', { at: AT + 5 * HOUR });
    const movement = new Map(gather(f).map((g) => [g.row.id, measured(g.streak.movement)]));
    expect(movement.get(byOperator)).toBe(AT + 3 * HOUR);
    expect(movement.get(byOwner)).toBe(AT + 4 * HOUR);
    expect(movement.get(byServer)).toBe(AT + 5 * HOUR);
  });

  it('a move that may change the owner is movement though the state stays: a re-relay', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    moveRequest(f.db, id, 're-relay', { at: AT + 2 * HOUR });
    expect(requestRow(f.db, id).state).toBe('routed');
    expect(measured(only(f).streak.movement)).toBe(AT + 2 * HOUR);
  });

  it('a self-loop that changes neither is not movement: the owner\'s counter', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    moveRequest(f.db, id, 'counter', { at: AT + 2 * HOUR, set: { counters: { note: 'a counter' } } });
    expect(requestRow(f.db, id).revision).toBe(2);
    expect(measured(only(f).streak.movement)).toBe(AT + 10);
  });

  it('carries the request\'s own news, news mark and news count to the streak', () => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    f.db.prepare('UPDATE overlord_requests SET lastNewsAt = ?, newsSeenAt = ?, newsResets = ? WHERE id = ?').run(AT + 50, AT + 40, 1, id);
    expect(only(f).streak).toMatchObject({ newsAt: AT + 50, newsSeenAt: AT + 40, newsResets: 1 });
  });
});

describe('the owner\'s coordinator (F13, review 4305 F3 and F8, review 4334 F1: dead only when its row in the current listing stands gone)', () => {
  const COORDINATOR = 'lane-a'; // the harness's run claimant, the programme's coordinator
  const dead: LiveWordPort = () => ({ kind: 'measured', presence: 'dead' });
  const listed = (presence: Presence | undefined, more: Omit<RowStandingFacts, 'presence'> = {}): LiveWordPort =>
    liveWordOfListing({ sessions: [{ id: 'lane-b', presence: 'dead' }, { id: COORDINATOR, presence, ...more }] });
  /** The doubt reason for a row, in the gatherer's words and counts. */
  const doubt = (presence: string, lifecycle: string, fields: number): FollowUpRead<boolean> => ({
    kind: 'unmeasured',
    why: `the coordinator's standing is in doubt: presence ${presence}, lifecycle ${lifecycle}, ${fields} identity fields unmeasured`,
  });
  const setup = (): Fixture => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    openRunFor(f, id, AT + 100);
    return f;
  };

  it('dead: a coordinator whose presence in the current listing is dead reads true', () => {
    expect(only(setup(), {}, listed('dead')).due.coordinatorDead).toEqual({ kind: 'measured', value: true });
  });

  it('asleep: a sleeping coordinator is not dead (mail wakes it); it reads false, as an alive one does', () => {
    const f = setup();
    expect(only(f, {}, listed('asleep')).due.coordinatorDead).toEqual({ kind: 'measured', value: false });
    expect(only(f, {}, listed('alive')).due.coordinatorDead).toEqual({ kind: 'measured', value: false });
  });

  it('unknown: a presence in doubt is unmeasured, never dead and never alive', () => {
    expect(only(setup(), {}, listed('unknown')).due.coordinatorDead).toEqual(doubt('unknown', 'unsaid', 0));
  });

  it('a presence the listing does not say (an older server) is unmeasured too, with its own reason', () => {
    expect(only(setup(), {}, listed(undefined)).due.coordinatorDead).toEqual(doubt('unsaid', 'unsaid', 0));
  });

  it('a row with presence dead and an unmeasured identity field reads unmeasured, never dead (rowStanding: doubt first)', () => {
    expect(only(setup(), {}, listed('dead', { unmeasured: ['uuid'] })).due.coordinatorDead).toEqual(doubt('dead', 'unsaid', 1));
  });

  it('alive with lifecycle restarting reads unmeasured: a supervisor beating over a gone pane is doubt, never here', () => {
    expect(only(setup(), {}, listed('alive', { lifecycle: 'restarting' })).due.coordinatorDead).toEqual(doubt('alive', 'restarting', 0));
  });

  it('unknown over an unmeasurable lifecycle reads dead, as rowStanding rules it gone (a torn stamp over a pane tmux proved gone)', () => {
    expect(only(setup(), {}, listed('unknown', { lifecycle: 'unmeasurable' })).due.coordinatorDead).toEqual({ kind: 'measured', value: true });
  });

  it('no current listing: a tick that could not list the fleet is unmeasured, never the last fleet kept', () => {
    expect(only(setup(), {}, liveWordOfListing(null)).due.coordinatorDead).toEqual({ kind: 'unmeasured', why: 'the fleet has no current listing' });
  });

  it('a coordinator with no row in the current listing reads unmeasured, never alive', () => {
    const read = only(setup(), {}, liveWordOfListing({ sessions: [{ id: 'lane-b', presence: 'dead' }] })).due.coordinatorDead;
    expect(read).toEqual({ kind: 'unmeasured', why: 'the current listing has no row for the coordinator' });
  });

  it('no coordinator (no open claimed run) reads unmeasured, and the live port is not asked', () => {
    const f = openFixture(template);
    routedRequest(f.db);
    let asked = 0;
    const g = only(f, {}, () => { asked += 1; return { kind: 'measured', presence: 'dead' }; });
    expect(g.due.coordinatorDead.kind).toBe('unmeasured');
    expect(asked).toBe(0);
  });

  it('a received request has no owner to ask: unmeasured, and the live port is not asked', () => {
    const f = openFixture(template);
    insertRequest(f.db);
    let asked = 0;
    expect(only(f, {}, () => { asked += 1; return dead(COORDINATOR); }).due.coordinatorDead.kind).toBe('unmeasured');
    expect(asked).toBe(0);
  });
});

describe('a throwing read is THAT input\'s unmeasured, and the others stay measured', () => {
  const setup = (): Fixture => {
    const f = openFixture(template);
    const id = routedRequest(f.db);
    const run = openRunFor(f, id, AT + 100);
    stallEvent(f.db, run, AT + 3 * HOUR, 1);
    return f;
  };
  /** The four inputs' kinds, in a fixed order: coordinator dead, linked runs, stalls, movement. */
  const kinds = (g: FollowUpGathered): string[] => [g.due.coordinatorDead.kind, g.due.linkedRuns.kind, g.stalls.kind, g.streak.movement.kind];

  it('nothing throws: all four measured', () => {
    expect(kinds(only(setup()))).toEqual(['measured', 'measured', 'measured', 'measured']);
  });
  it('the live port throws: only the coordinator input', () => {
    expect(kinds(only(setup(), {}, boom))).toEqual(['unmeasured', 'measured', 'measured', 'measured']);
  });
  it('programmeCoordinator throws: only the coordinator input', () => {
    expect(kinds(only(setup(), { programmeCoordinator: boom }))).toEqual(['unmeasured', 'measured', 'measured', 'measured']);
  });
  it('runEvents throws: only the stalls', () => {
    expect(kinds(only(setup(), { runEvents: boom }))).toEqual(['measured', 'measured', 'unmeasured', 'measured']);
  });
  it('runLastActAt throws: the linked runs and the movement, not the stalls or the coordinator', () => {
    expect(kinds(only(setup(), { runLastActAt: boom }))).toEqual(['measured', 'unmeasured', 'measured', 'unmeasured']);
  });
  it('movesOf throws: only the movement', () => {
    expect(kinds(only(setup(), { movesOf: boom }))).toEqual(['measured', 'measured', 'measured', 'unmeasured']);
  });
  it('runsForRequest throws: everything that needs the runs, and not the coordinator', () => {
    expect(kinds(only(setup(), { runsForRequest: boom }))).toEqual(['measured', 'unmeasured', 'unmeasured', 'unmeasured']);
  });
  it('an unmeasured read carries its reason', () => {
    expect(only(setup(), { runEvents: boom }).stalls).toEqual({ kind: 'unmeasured', why: 'the read failed' });
  });
});
