// Overlord W2, the coordinator's request doors (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-coordinator-doors.md, Task 3
// Step 1): the `decline`, `blocked` and `failed` doors. A real handler over a real `coord.db` in a fixture directory, neutral names
// (`lane-a`, `prog-a`). `requestDoorHarness.ts` holds the rig; `request-ack-door.test.ts` holds the `ack` door and the read-back.
//
// COVERED. decline (RD8, RD9): each of the four reasons carried on the move row, an unknown reason, `duplicateOf` with another
// reason, the note as the news line (led by the duplicate it names), a stale revision. blocked (RD10, RD11): `request:<id>` and
// `programme:<slug>`, an unknown reference, a cycle in each shape the plan names (itself, its own programme, two requests, through
// another programme, the R1 and R2 case through the blocking request's own programme) answering 409 and writing nothing, an ended
// dependency accepted, and two racing calls that would close a cycle between them. failed: the close note, `closedAt`, a missing
// note. All three: the gate's order (the shared gate suite), the four shapes of `request-not-yours` and RD13, after the programme's
// last run closes.
//
// RD13 AND THE LIFECYCLE (reported). The plan reads the owner test as "an open run the session claims". Since programme lifecycle W1
// (D-8983) `claimsProgramme` reads the programme's stored binding, and a run's close no longer releases it: only a decision that ends
// the programme does. So the cases below pin both: after the last run closes AND the programme ends, each door answers
// `request-not-yours`; after a run close alone the binding stands and the doors still answer.
import { describe, expect, it } from 'vitest';
import {
  answerOf, call, changedTables, closeRunOf, countOf, endProgramme, gateSuite, makeRig, markKeysIn, MASKED, moveRequest, NOW,
  openProgrammes, openRequest, rowOf, movesOfRequest, SECRET, seedBlocked, seedInProgress, seedRouted, sequenceLinesOf, snapshot,
  useRigs, type Door, type Rig,
} from './requestDoorHarness.js';
import { REQUEST_BOUNDS } from '../../shared/overlordRequests.js';

useRigs();

async function rigged(): Promise<Rig & { runA: number; runB: number }> {
  const rig = await makeRig();
  return { ...rig, ...openProgrammes(rig) };
}

const DECLINE = (rig: Rig, id: number, over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ revision: rowOf(rig, id).revision, reason: 'impossible', ...over });
const BLOCK = (dependsOn: string): Record<string, unknown> => ({ dependsOn });

// The gate: RD1's order, shared with the ack door.
gateSuite({ door: 'decline', seed: (rig) => seedRouted(rig), good: (rig, id) => DECLINE(rig, id), bad: { revision: 1, reason: 'because' }, badDetail: 'reason' });
gateSuite({ door: 'blocked', seed: (rig) => seedInProgress(rig), good: () => BLOCK('programme:prog-b'), bad: { dependsOn: 'later' }, badDetail: 'depends-on' });
gateSuite({ door: 'failed', seed: (rig) => seedInProgress(rig), good: () => ({ note: 'We could not finish it' }), bad: {}, badDetail: 'note' });

// ---------------------------------------------------------------------------------------------------------------- decline

describe('decline (RD8, RD9)', () => {
  it.each(['outside-goals', 'goal-conflict', 'impossible', 'duplicate'])('moves routed to declined with %s on the move row, one move row and one sequence line, and no act row', async (reason) => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'decline', id, { revision, reason });
    expect(res.statusCode, res.body).toBe(200);
    const a = answerOf(res);
    expect(Object.keys(a).sort()).toEqual(['moves', 'ok', 'request']);
    expect(markKeysIn(a)).toEqual([]);
    expect(a.request).toEqual(rowOf(rig, id));
    expect(rowOf(rig, id)).toMatchObject({ state: 'declined', revision: revision + 1, owner: 'prog-a', news: null, closedAt: null });
    expect(a.moves).toHaveLength(1);
    expect(a.moves![0]).toMatchObject({ move: 'decline', fromState: 'routed', toState: 'declined', reason, actorKind: 'owner', actor: 'lane-a',
      actId: null, revision: revision + 1, at: NOW });
    expect(movesOfRequest(rig, id)).toHaveLength(before.moves.length + 1);
    const lines = sequenceLinesOf(rig, id);
    expect(lines).toHaveLength(before.lines.length + 1);
    expect(lines.at(-1)).toMatchObject({ state: 'declined', actor: 'lane-a', actorKind: 'session' });
    expect(countOf(rig, 'overlord_acts')).toBe(0);
    expect(changedTables(before.counts, snapshot(rig, id).counts)).toEqual(['overlord_request_moves', 'overlord_sequence']);
  });

  it.each([
    ['an unknown word', { reason: 'because' }, 'reason'], ['no reason', { reason: undefined }, 'reason'], ['a number', { reason: 3 }, 'reason'],
    ['the move word that is not a decline reason', { reason: 'two-counters' }, 'reason'],
    ['a duplicateOf with another reason', { reason: 'impossible', duplicateOf: 4 }, 'duplicate-of-not-allowed'],
    ['a duplicateOf that is not an id', { reason: 'duplicate', duplicateOf: 0 }, 'duplicate-of'],
    ['a duplicateOf that is not a number', { reason: 'duplicate', duplicateOf: 'four' }, 'duplicate-of'],
    ['a revision that is not a count', { revision: -1 }, 'revision'], ['a blank note', { note: '   ' }, 'note'],
  ])('refuses %s 400 bad-request %s, writing nothing', async (_n, over, detail) => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'decline', id, DECLINE(rig, id, over));
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-request', detail });
    expect(snapshot(rig, id)).toEqual(before);
  });

  it('refuses a note over 600 characters, counted after masking, 413 too-large, and takes one of exactly 600', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const over = await call(rig, 'decline', id, DECLINE(rig, id, { note: 'n'.repeat(601) }));
    expect(over.statusCode).toBe(413);
    expect(answerOf(over)).toMatchObject({ error: 'too-large', detail: 'note' });
    // 600 characters after masking: the secret is replaced by a shorter marker before the bound is judged.
    const ok = await call(rig, 'decline', id, DECLINE(rig, id, { note: SECRET.repeat(70) }));
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('becomes the news line: the masked note alone, or led by "duplicate of request <id>" when the duplicate is named', async () => {
    const rig = await rigged();
    const plain = seedRouted(rig);
    expect((await call(rig, 'decline', plain, DECLINE(rig, plain, { note: `Out of scope, see ${SECRET}` }))).statusCode).toBe(200);
    expect(rowOf(rig, plain)).toMatchObject({ news: `Out of scope, see ${MASKED}`, lastNewsAt: NOW });
    const dup = seedRouted(rig);
    expect((await call(rig, 'decline', dup, DECLINE(rig, dup, { reason: 'duplicate', duplicateOf: plain, note: `Same ask as before ${SECRET}` }))).statusCode).toBe(200);
    expect(rowOf(rig, dup).news).toBe(`duplicate of request ${plain}: Same ask as before ${MASKED}`);
    const bare = seedRouted(rig);
    expect((await call(rig, 'decline', bare, DECLINE(rig, bare, { reason: 'duplicate', duplicateOf: plain }))).statusCode).toBe(200);
    expect(rowOf(rig, bare).news).toBe(`duplicate of request ${plain}`);
    // A duplicateOf is not checked against the store: a request that is not there is no oracle.
    const ghost = seedRouted(rig);
    expect((await call(rig, 'decline', ghost, DECLINE(rig, ghost, { reason: 'duplicate', duplicateOf: 88_888 }))).statusCode).toBe(200);
    expect(rowOf(rig, ghost).news).toBe('duplicate of request 88888');
  });

  it('writes no news when there is neither a note nor a duplicate', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    await call(rig, 'decline', id, DECLINE(rig, id));
    expect(rowOf(rig, id)).toMatchObject({ news: null, lastNewsAt: null });
  });

  it.each([['one behind', -1], ['one ahead', 1]])('refuses a revision %s 409 bad-transition stale-revision, with the row and its last move, writing nothing', async (_n, delta) => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'decline', id, DECLINE(rig, id, { revision: rowOf(rig, id).revision + delta }));
    expect(res.statusCode).toBe(409);
    const a = answerOf(res);
    expect(a).toMatchObject({ ok: false, error: 'bad-transition', detail: 'stale-revision' });
    expect(a.request).toEqual(rowOf(rig, id));
    expect(a.lastMove).toEqual(movesOfRequest(rig, id).at(-1));
    expect(snapshot(rig, id)).toEqual(before);
  });

  it.each([['in-progress', (rig: Rig) => seedInProgress(rig)], ['declined', (rig: Rig) => { const i = seedRouted(rig); moveRequest(rig, i, 'decline'); return i; }]])(
    'answers a decline of a request that is %s bad-transition not-from, writing nothing', async (_n, seed) => {
      const rig = await rigged();
      const id = seed(rig);
      const before = snapshot(rig, id);
      const res = await call(rig, 'decline', id, DECLINE(rig, id));
      expect(res.statusCode).toBe(409);
      expect(answerOf(res)).toMatchObject({ error: 'bad-transition', detail: 'not-from' });
      expect(snapshot(rig, id)).toEqual(before);
    });
});

// ---------------------------------------------------------------------------------------------------------------- blocked

/** Two in-progress requests, R1 owned by prog-a (lane-a) and R2 owned by prog-b (lane-b). */
function pair(rig: Rig): { r1: number; r2: number } {
  return { r1: seedInProgress(rig), r2: seedInProgress(rig, { owner: 'prog-b', by: 'lane-b' }) };
}

describe('blocked (RD10, RD11)', () => {
  it('blocks on request:<id>: in-progress to blocked, dependsOn stored, one move row and one sequence line', async () => {
    const rig = await rigged();
    const { r1, r2 } = pair(rig);
    const before = snapshot(rig, r1);
    const revision = rowOf(rig, r1).revision;
    const res = await call(rig, 'blocked', r1, BLOCK(`request:${r2}`));
    expect(res.statusCode, res.body).toBe(200);
    const a = answerOf(res);
    expect(Object.keys(a).sort()).toEqual(['moves', 'ok', 'request']);
    expect(a.request).toEqual(rowOf(rig, r1));
    expect(rowOf(rig, r1)).toMatchObject({ state: 'blocked', dependsOn: `request:${r2}`, revision: revision + 1, followUpAt: null });
    expect(a.moves).toHaveLength(1);
    expect(a.moves![0]).toMatchObject({ move: 'block', fromState: 'in-progress', toState: 'blocked', actorKind: 'owner', actor: 'lane-a', actId: null,
      reason: null, revision: revision + 1, at: NOW });
    const lines = sequenceLinesOf(rig, r1);
    expect(lines).toHaveLength(before.lines.length + 1);
    expect(lines.at(-1)).toMatchObject({ state: 'blocked', actor: 'lane-a' });
    expect(countOf(rig, 'overlord_acts')).toBe(0);
    expect(changedTables(before.counts, snapshot(rig, r1).counts)).toEqual(['overlord_request_moves', 'overlord_sequence']);
  });

  it('blocks on programme:<slug> and stores it', async () => {
    const rig = await rigged();
    const { r1 } = pair(rig);
    const res = await call(rig, 'blocked', r1, BLOCK('programme:prog-b'));
    expect(res.statusCode, res.body).toBe(200);
    expect(rowOf(rig, r1)).toMatchObject({ state: 'blocked', dependsOn: 'programme:prog-b' });
  });

  it.each([['an unknown request', 'request:99999'], ['an unknown programme', 'programme:prog-zzz']])('refuses %s 400 reference-unknown, writing nothing', async (_n, dependsOn) => {
    const rig = await rigged();
    const { r1 } = pair(rig);
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK(dependsOn));
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'reference-unknown', detail: `${dependsOn} names no request or programme` });
    expect(snapshot(rig, r1)).toEqual(before);
  });

  it.each([['request:abc'], ['request:0'], ['request:01'], ['programme:'], ['programme:Not A Slug'], ['task:3'], ['']])('refuses a dependsOn of %j 400 depends-on', async (dependsOn) => {
    const rig = await rigged();
    const { r1 } = pair(rig);
    const res = await call(rig, 'blocked', r1, BLOCK(dependsOn));
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ error: 'bad-request', detail: 'depends-on' });
  });

  it('refuses a request waiting on itself 409 dependency-cycle, naming no path, writing nothing', async () => {
    const rig = await rigged();
    const { r1 } = pair(rig);
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK(`request:${r1}`));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toEqual({ ok: false, error: 'dependency-cycle', detail: 'the dependency would close a cycle' });
    expect(snapshot(rig, r1)).toEqual(before);
  });

  it('refuses a request waiting on its own programme 409 dependency-cycle, writing nothing', async () => {
    const rig = await rigged();
    const { r1 } = pair(rig);
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK('programme:prog-a'));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toEqual({ ok: false, error: 'dependency-cycle', detail: 'the dependency would close a cycle' });
    expect(snapshot(rig, r1)).toEqual(before);
  });

  it('refuses a two-request cycle: R2 waits on R1, so R1 may not wait on R2', async () => {
    const rig = await rigged();
    const { r1, r2 } = pair(rig);
    seedBlocked(rig, r2, `request:${r1}`, 'lane-b');
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK(`request:${r2}`));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toEqual({ ok: false, error: 'dependency-cycle', detail: 'the dependency would close a cycle' });
    expect(snapshot(rig, r1)).toEqual(before);
  });

  it('refuses a cycle through another programme: R2 of prog-b waits on R1, so R1 may not wait on prog-b', async () => {
    const rig = await rigged();
    const { r1, r2 } = pair(rig);
    seedBlocked(rig, r2, `request:${r1}`, 'lane-b');
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK('programme:prog-b'));
    expect(res.statusCode).toBe(409);
    // The cycle runs through another programme's request, and the answer names neither it nor its programme (H23).
    expect(answerOf(res)).toEqual({ ok: false, error: 'dependency-cycle', detail: 'the dependency would close a cycle' });
    expect(res.body).not.toContain(`request:${r2}`);
    expect(snapshot(rig, r1)).toEqual(before);
  });

  it('refuses the R1 and R2 case through the blocking request\'s own programme, writing nothing', async () => {
    const rig = await rigged();
    // R1 (owner P = prog-a, in-progress); R2 (owner Q = prog-b) blocked on programme:P; P blocks R1 on request:R2.
    const { r1, r2 } = pair(rig);
    seedBlocked(rig, r2, 'programme:prog-a', 'lane-b');
    const before = snapshot(rig, r1);
    const res = await call(rig, 'blocked', r1, BLOCK(`request:${r2}`));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toEqual({ ok: false, error: 'dependency-cycle', detail: 'the dependency would close a cycle' });
    expect(snapshot(rig, r1)).toEqual(before);
    expect(rowOf(rig, r1).state).toBe('in-progress');
  });

  it('accepts a long chain with no cycle: R1 waits on R3, which waits on R2, which waits on nothing', async () => {
    const rig = await rigged();
    const { r1, r2 } = pair(rig);
    const r3 = seedInProgress(rig, { owner: 'prog-b', by: 'lane-b' });
    seedBlocked(rig, r3, `request:${r2}`, 'lane-b');
    const res = await call(rig, 'blocked', r1, BLOCK(`request:${r3}`));
    expect(res.statusCode, res.body).toBe(200);
    expect(rowOf(rig, r1)).toMatchObject({ state: 'blocked', dependsOn: `request:${r3}` });
  });

  it('accepts a dependency that has already ended: a failed request, and an ended programme', async () => {
    const rig = await rigged();
    const { r1, r2 } = pair(rig);
    moveRequest(rig, r2, 'fail', { actorId: 'lane-b', set: { closeNote: 'gave up' } });
    expect(rowOf(rig, r2).state).toBe('failed');
    const onRequest = await call(rig, 'blocked', r1, BLOCK(`request:${r2}`));
    expect(onRequest.statusCode, onRequest.body).toBe(200);
    // The door's own move is the block; done tests B's follow-on step (DT11) then carries a request blocked on one that ended
    // badly to needs-you in the same transaction, as RD10 leaves to it.
    expect(answerOf(onRequest).moves!.map((m) => m.move)).toEqual(['block']);
    expect(rowOf(rig, r1)).toMatchObject({ state: 'needs-you', dependsOn: `request:${r2}` });
    expect(movesOfRequest(rig, r1).map((m) => [m.move, m.reason]).slice(-2)).toEqual([['block', null], ['needs-you', 'dependency-ended']]);
    const r4 = seedInProgress(rig);
    endProgramme(rig, 'prog-b');
    const onProgramme = await call(rig, 'blocked', r4, BLOCK('programme:prog-b'));
    expect(onProgramme.statusCode, onProgramme.body).toBe(200);
    expect(rowOf(rig, r4).dependsOn).toBe('programme:prog-b');
  });

  it('answers a block of a request that is not in-progress bad-transition not-from, writing nothing', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'blocked', id, BLOCK('programme:prog-b'));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toMatchObject({ error: 'bad-transition', detail: 'not-from' });
    expect(answerOf(res).request).toEqual(rowOf(rig, id));
    expect(snapshot(rig, id)).toEqual(before);
  });

  describe('two racing calls that would close a cycle between them', () => {
    const races: [string, (rig: Rig, r1: number, r2: number) => Promise<unknown>[]][] = [
      ['request against request', (rig, r1, r2) => [call(rig, 'blocked', r1, BLOCK(`request:${r2}`)), call(rig, 'blocked', r2, BLOCK(`request:${r1}`), { as: 'lane-b' })]],
      ['request against its programme', (rig, r1, r2) => [call(rig, 'blocked', r1, BLOCK('programme:prog-b')), call(rig, 'blocked', r2, BLOCK(`request:${r1}`), { as: 'lane-b' })]],
      ['programme against programme', (rig, r1, r2) => [call(rig, 'blocked', r1, BLOCK('programme:prog-b')), call(rig, 'blocked', r2, BLOCK('programme:prog-a'), { as: 'lane-b' })]],
    ];
    it.each(races)('%s: one move and one dependency-cycle', async (_n, fire) => {
      const rig = await rigged();
      const { r1, r2 } = pair(rig);
      const before = countOf(rig, 'overlord_request_moves', "move = 'block'");
      const both = (await Promise.all(fire(rig, r1, r2))) as Awaited<ReturnType<typeof call>>[];
      // Both passed attribution, each across a macrotask, before either transaction ran.
      expect(rig.attributed).toHaveLength(2);
      expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(both.map((r) => answerOf(r).error).filter((e) => e !== undefined)).toEqual(['dependency-cycle']);
      expect(countOf(rig, 'overlord_request_moves', "move = 'block'") - before).toBe(1);
      expect(countOf(rig, 'overlord_requests', "state = 'blocked'")).toBe(1);
      expect(countOf(rig, 'overlord_requests', "state = 'in-progress'")).toBe(1);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------- failed

describe('failed', () => {
  it('moves in-progress to failed with the masked note as the close note, closedAt set, one move row and one sequence line', async () => {
    const rig = await rigged();
    const id = seedInProgress(rig);
    const before = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'failed', id, { note: `The build kept failing: ${SECRET}` });
    expect(res.statusCode, res.body).toBe(200);
    const a = answerOf(res);
    expect(Object.keys(a).sort()).toEqual(['moves', 'ok', 'request']);
    expect(a.request).toEqual(rowOf(rig, id));
    expect(rowOf(rig, id)).toMatchObject({ state: 'failed', closeNote: `The build kept failing: ${MASKED}`, closedAt: NOW, followUpAt: null,
      revision: revision + 1 });
    expect(a.moves).toHaveLength(1);
    expect(a.moves![0]).toMatchObject({ move: 'fail', fromState: 'in-progress', toState: 'failed', actorKind: 'owner', actor: 'lane-a', actId: null,
      reason: null, revision: revision + 1 });
    const lines = sequenceLinesOf(rig, id);
    expect(lines).toHaveLength(before.lines.length + 1);
    expect(lines.at(-1)).toMatchObject({ state: 'failed', actor: 'lane-a' });
    expect(countOf(rig, 'overlord_acts')).toBe(0);
    expect(changedTables(before.counts, snapshot(rig, id).counts)).toEqual(['overlord_request_moves', 'overlord_sequence']);
  });

  it.each([['no note', {}, 400, 'bad-request'], ['a blank note', { note: '  ' }, 400, 'bad-request'], ['a note that is not text', { note: 7 }, 400, 'bad-request'],
    ['a note over 600 characters', { note: 'n'.repeat(601) }, 413, 'too-large']])('refuses %s with its word and the detail note, writing nothing', async (_n, body, status, error) => {
    const rig = await rigged();
    const id = seedInProgress(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'failed', id, body);
    expect(res.statusCode).toBe(status);
    expect(answerOf(res)).toMatchObject({ ok: false, error, detail: 'note' });
    expect(snapshot(rig, id)).toEqual(before);
  });

  it('takes a note of exactly the store\'s close-note bound, and answers one character more too-large, never 500 (review 4327 A1)', async () => {
    const rig = await rigged();
    const over = seedInProgress(rig);
    const before = snapshot(rig, over);
    const longer = await call(rig, 'failed', over, { note: 'n'.repeat(REQUEST_BOUNDS.closeNoteChars + 1) });
    expect(longer.statusCode).toBe(413);
    expect(answerOf(longer)).toMatchObject({ ok: false, error: 'too-large', detail: 'note' });
    expect(snapshot(rig, over)).toEqual(before);
    const id = seedInProgress(rig);
    const note = 'n'.repeat(REQUEST_BOUNDS.closeNoteChars);
    const res = await call(rig, 'failed', id, { note });
    expect(res.statusCode, res.body).toBe(200);
    expect(rowOf(rig, id)).toMatchObject({ state: 'failed', closeNote: note });
  });

  it('answers a failure of a routed request bad-transition not-from, writing nothing', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'failed', id, { note: 'Could not do it' });
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toMatchObject({ error: 'bad-transition', detail: 'not-from' });
    expect(snapshot(rig, id)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------------------------- all three

/** For each door: how to seed a request it may act on, and a body it accepts. */
const DOORS: { door: Exclude<Door, 'ack'>; seed: (rig: Rig) => number; body: (rig: Rig, id: number) => Record<string, unknown> }[] = [
  { door: 'decline', seed: (rig) => seedRouted(rig), body: (rig, id) => DECLINE(rig, id) },
  { door: 'blocked', seed: (rig) => seedInProgress(rig), body: () => BLOCK('programme:prog-b') },
  { door: 'failed', seed: (rig) => seedInProgress(rig), body: () => ({ note: 'Could not do it' }) },
];

describe.each(DOORS)('$door: a request that is not the caller\'s, and the programme\'s end (RD3, RD13)', ({ door, seed, body }) => {
  it('answers 403 request-not-yours with one detail shape for an unknown id, an unowned request, a foreign coordinator and a worker', async () => {
    const rig = await rigged();
    const id = seed(rig);
    const received = openRequest(rig);
    for (const [name, who, target] of [['an unknown id', 'lane-a', 99_999], ['an unowned request', 'lane-a', received],
      ['another programme\'s coordinator', 'lane-b', id], ['a worker of the owning programme', 'lane-w', id]] as [string, string, number][]) {
      const before = snapshot(rig, target);
      const res = await call(rig, door, target, body(rig, id), { as: who });
      expect(res.statusCode, name).toBe(403);
      const a = answerOf(res);
      expect(Object.keys(a).sort(), name).toEqual(['detail', 'error', 'ok']);
      expect(a, name).toMatchObject({ ok: false, error: 'request-not-yours', detail: `request ${target} is not this programme's` });
      expect(res.body, name).not.toMatch(/prog-[ab]/);
      expect(snapshot(rig, target), name).toEqual(before);
    }
  });

  it('answers request-not-yours once the programme\'s last run has closed and the programme has ended', async () => {
    const rig = await rigged();
    const id = seed(rig);
    closeRunOf(rig, rig.runA, 'prog-a');
    endProgramme(rig, 'prog-a');
    const before = snapshot(rig, id);
    const res = await call(rig, door, id, body(rig, id));
    expect(res.statusCode).toBe(403);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'request-not-yours', detail: `request ${id} is not this programme's` });
    expect(snapshot(rig, id)).toEqual(before);
  });

  // PLAN DEPARTURE (reported): the plan says a closed last run makes the answer `request-not-yours` (RD13). Since D-8983 a run's
  // close does not release the coordinator's binding, so the owner test, which reads the binding, still holds the caller.
  it('still holds the coordinator after the last run closes alone, since only a decision ends a programme (D-8983)', async () => {
    const rig = await rigged();
    const id = seed(rig);
    closeRunOf(rig, rig.runA, 'prog-a');
    const res = await call(rig, door, id, body(rig, id));
    expect(res.statusCode, res.body).toBe(200);
  });

  it('takes the first move only once: the same call again is bad-transition', async () => {
    const rig = await rigged();
    const id = seed(rig);
    const b = body(rig, id);
    expect((await call(rig, door, id, b)).statusCode).toBe(200);
    const again = await call(rig, door, id, b);
    expect(again.statusCode).toBe(409);
    expect(answerOf(again).error).toBe('bad-transition');
  });
});
