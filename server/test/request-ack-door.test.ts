// Overlord W2, the coordinator's request doors (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-coordinator-doors.md, Task 2
// Step 1): the `ack` door, the read-back. A real handler over a real `coord.db` in a fixture directory, a double decision model,
// neutral names (`lane-a`, `prog-a`). `requestDoorHarness.ts` holds the rig.
//
// COVERED: the gate's order (RD1, Figure 1) through the shared gate suite; the four shapes of `request-not-yours` (RD3), each with one
// detail shape that names no other programme; accept (RD5); counter and the owner's second counter (RD6, RD7), the re-relay that
// keeps the count and the new owner whose first counter stays routed; a forced plan-2 refusal rolling apply 1 back (RD7, the one
// seam below); a stale revision and an ack on a request that is not `routed` (RD8); the decision model's flags, recorded only and
// shown to no coordinator (RD12).
//
// THE ONE SEAM. Plan 2 of the owner's second counter cannot refuse in a correct build: nothing else runs inside the transaction. So
// the only way to reach the door's rollback is a store double: `vi.mock` wraps `planRequestMoveInTx` of the request record's store
// so that, while `forced.on` is set, a `needs-you` plan answers a refusal. Every other plan, and every apply, is the real one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVER_CAPS } from '../../shared/api.js';
import {
  call, answerOf, changedTables, countOf, countersOf, gateSuite, makeRig, markKeysIn, moveRequest, MASKED, MIN_MS, NOW,
  openProgrammes, openRequest, PROPOSED, READBACK_SHADOW, HOSTED_HOST, REQUEST_DOORS_CAP, rowOf, movesOfRequest, seedInProgress, seedRouted, SECRET,
  sequenceLinesOf, snapshot, TOKEN_HEADERS, useRigs, type Rig, type RigOptions,
} from './requestDoorHarness.js';

const forced = vi.hoisted(() => ({ on: false }));
vi.mock('../src/coord/overlordRequestStore.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/coord/overlordRequestStore.js')>();
  return {
    ...real,
    planRequestMoveInTx: ((db: Parameters<typeof real.planRequestMoveInTx>[0], m: Parameters<typeof real.planRequestMoveInTx>[1]) =>
      (forced.on && m.move === 'needs-you' ? { ok: false, why: 'bad-field', row: null, lastMove: null } : real.planRequestMoveInTx(db, m))
    ) as typeof real.planRequestMoveInTx,
  };
});
afterEach(() => { forced.on = false; vi.restoreAllMocks(); });
useRigs();

const ACCEPT = (revision: number, over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ revision, outcome: 'We will do it this week', doneTest: 'accept', firstNewsIn: 90, ...over });
const COUNTER = (revision: number, over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ revision, outcome: 'We can do part of it', doneTest: { counter: { proposed: PROPOSED, why: 'The rest is outside our goals' } }, ...over });

async function rigged(o: RigOptions = {}): Promise<Rig> {
  const rig = await makeRig(o);
  openProgrammes(rig);
  return rig;
}

// The gate: RD1's order, shared with the other three doors.
gateSuite({
  door: 'ack',
  seed: (rig) => seedRouted(rig),
  good: (rig, id) => ACCEPT(rowOf(rig, id).revision),
  bad: { outcome: 'x', doneTest: 'accept', firstNewsIn: 5 },
  badDetail: 'revision',
});

describe('ack: the capability word, with no override', () => {
  it('is the server\'s own words, so the doors answer capability-missing until the word ships', async () => {
    const rig = await makeRig({ caps: 'production' });
    openProgrammes(rig);
    const id = seedRouted(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision));
    const open = (SERVER_CAPS as readonly string[]).includes(REQUEST_DOORS_CAP);
    expect(res.statusCode === 501 && answerOf(res).error === 'capability-missing').toBe(!open);
  });
});

describe('ack: a request that is not the caller\'s (RD3)', () => {
  async function shapes(): Promise<{ rig: Rig; id: number; cases: [string, string, number][] }> {
    const rig = await rigged();
    const id = seedRouted(rig, { owner: 'prog-a' });
    // An unowned request: opened and never routed, so no owner.
    const received = openRequest(rig);
    return { rig, id, cases: [['an unknown id', 'lane-a', 99_999], ['an unowned request', 'lane-a', received],
      ['another programme\'s coordinator', 'lane-b', id], ['a worker of the owning programme', 'lane-w', id]] };
  }

  it('answers 403 request-not-yours with one detail shape for an unknown id, an unowned request, a foreign coordinator and a worker', async () => {
    const { rig, cases } = await shapes();
    for (const [name, who, id] of cases) {
      const before = snapshot(rig, id);
      const res = await call(rig, 'ack', id, ACCEPT(1), { as: who });
      expect(res.statusCode, name).toBe(403);
      const a = answerOf(res);
      expect(Object.keys(a).sort(), name).toEqual(['detail', 'error', 'ok']);
      expect(a, name).toMatchObject({ ok: false, error: 'request-not-yours', detail: `request ${id} is not this programme's` });
      // No other programme is named, and nothing about the request is told.
      expect(res.body, name).not.toMatch(/prog-[ab]/);
      expect(snapshot(rig, id), name).toEqual(before);
    }
  });

  it('makes no decision-model call for a request that is not the caller\'s', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW } });
    const id = seedRouted(rig, { cites: [41], doneTest: PROPOSED });
    for (const who of ['lane-b', 'lane-w']) await call(rig, 'ack', id, COUNTER(1), { as: who });
    await call(rig, 'ack', 99_999, COUNTER(1));
    expect(rig.decisions!.built).toEqual([]);
    expect(rig.decisions!.calls).toEqual([]);
  });

  it('reads a request owner\'s uuid: the right id with a stale uuid is attribution\'s word, never the owner rule\'s', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const res = await rig.app.inject({ method: 'POST', url: `/api/requests/${id}/ack`, headers: TOKEN_HEADERS,
      payload: { ...ACCEPT(1), byId: 'lane-a', byUuid: 'u-old-incarnation' } as never });
    expect(answerOf(res).error).toBe('stale-uuid');
  });
});

describe('ack: accept (RD5)', () => {
  it('moves routed to in-progress with the promise, the masked outcome as news, one move row, one sequence line and no act row', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'ack', id, ACCEPT(revision, { outcome: `On it, with ${SECRET} noted` }));
    expect(res.statusCode, res.body).toBe(200);
    const a = answerOf(res);
    expect(Object.keys(a).sort()).toEqual(['moves', 'ok', 'request']);
    const row = rowOf(rig, id);
    expect(a.request).toEqual(row);
    expect(row).toMatchObject({ state: 'in-progress', followUpAt: NOW + 90 * MIN_MS, news: `On it, with ${MASKED} noted`, lastNewsAt: NOW,
      revision: revision + 1, owner: 'prog-a' });
    expect(a.moves).toHaveLength(1);
    expect(a.moves![0]).toMatchObject({ move: 'acknowledge', fromState: 'routed', toState: 'in-progress', actorKind: 'owner', actor: 'lane-a',
      actId: null, revision: revision + 1, at: NOW, reason: null });
    expect(movesOfRequest(rig, id)).toHaveLength(before.moves.length + 1);
    expect(movesOfRequest(rig, id).at(-1)).toEqual(a.moves![0]);
    const lines = sequenceLinesOf(rig, id);
    expect(lines).toHaveLength(before.lines.length + 1);
    expect(lines.at(-1)).toMatchObject({ state: 'in-progress', actor: 'lane-a', actorKind: 'session' });
    expect(countOf(rig, 'overlord_acts')).toBe(0);
    expect(changedTables(before.counts, snapshot(rig, id).counts)).toEqual(['overlord_request_moves', 'overlord_sequence']);
  });

  it.each([[1, 1], [10_080, 10_080]])('promises first news in %i minutes as a follow-up of now plus that many minutes', async (minutes) => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision, { firstNewsIn: minutes }));
    expect(res.statusCode).toBe(200);
    expect(rowOf(rig, id).followUpAt).toBe(NOW + minutes * MIN_MS);
  });

  it('refuses a first news past seven days 400 bad-request first-news-in, writing nothing', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision, { firstNewsIn: 10_081 }));
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ error: 'bad-request', detail: 'first-news-in' });
    expect(snapshot(rig, id)).toEqual(before);
  });
});

describe('ack: counter (RD6, RD7)', () => {
  it('stays routed, appends the entry with its owner, the parsed proposal and the masked why, and stamps the masked outcome as news', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'ack', id, COUNTER(revision, { outcome: `Part of it, ${SECRET}`,
      doneTest: { counter: { proposed: PROPOSED, why: `Needs ${SECRET} first` } } }));
    expect(res.statusCode, res.body).toBe(200);
    const row = rowOf(rig, id);
    expect(row).toMatchObject({ state: 'routed', revision: revision + 1, news: `Part of it, ${MASKED}`, lastNewsAt: NOW });
    expect(countersOf(rig, id)).toEqual([{ at: NOW, owner: 'prog-a', proposed: PROPOSED, why: `Needs ${MASKED} first` }]);
    const a = answerOf(res);
    expect(a.moves).toHaveLength(1);
    expect(a.moves![0]).toMatchObject({ move: 'counter', fromState: 'routed', toState: 'routed', actorKind: 'owner', actor: 'lane-a', actId: null });
    expect(movesOfRequest(rig, id)).toHaveLength(before.moves.length + 1);
    // A self-loop changes no state word, so it stamps no sequence line.
    expect(sequenceLinesOf(rig, id)).toEqual(before.lines);
    expect(countOf(rig, 'overlord_acts')).toBe(0);
  });

  it('stores the parsed test, never the caller\'s object', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision, {
      doneTest: { counter: { proposed: [{ predicate: 'run-closed' }, { predicate: 'pr-merged' }], why: 'More than one fact' } } }));
    expect(res.statusCode).toBe(200);
    expect(countersOf(rig, id)[0]!.proposed).toEqual([{ predicate: 'run-closed' }, { predicate: 'pr-merged' }]);
  });

  it('moves the owner\'s second counter to needs-you in the same transaction: counter then needs-you with two-counters', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    expect((await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision))).statusCode).toBe(200);
    const mid = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'ack', id, COUNTER(revision, { outcome: 'Still only part of it' }));
    expect(res.statusCode, res.body).toBe(200);
    const a = answerOf(res);
    expect(a.moves).toHaveLength(2);
    const [first, second] = a.moves!;
    expect(first).toMatchObject({ move: 'counter', fromState: 'routed', toState: 'routed', actorKind: 'owner', actor: 'lane-a', revision: revision + 1 });
    expect(second).toMatchObject({ move: 'needs-you', fromState: 'routed', toState: 'needs-you', reason: 'two-counters', actorKind: 'server',
      actor: 'server', actId: null });
    // The second was planned on the revision the first apply returned.
    expect(second!.revision).toBe(first!.revision + 1);
    const row = rowOf(rig, id);
    expect(row).toMatchObject({ state: 'needs-you', revision: revision + 2, followUpAt: null, news: 'Still only part of it' });
    expect(a.request).toEqual(row);
    expect(countersOf(rig, id)).toHaveLength(2);
    expect(movesOfRequest(rig, id)).toHaveLength(mid.moves.length + 2);
    const lines = sequenceLinesOf(rig, id);
    expect(lines).toHaveLength(mid.lines.length + 1);
    expect(lines.at(-1)).toMatchObject({ state: 'needs-you', actor: 'server', actorKind: 'server' });
  });

  it('answers an ack on the needs-you request bad-transition not-from, writing nothing', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    const before = snapshot(rig, id);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision));
    expect(res.statusCode).toBe(409);
    expect(answerOf(res)).toMatchObject({ error: 'bad-transition', detail: 'not-from' });
    expect(snapshot(rig, id)).toEqual(before);
  });

  it('keeps the owner\'s count across a re-relay to the same owner: the next counter after it is the second', async () => {
    const rig = await rigged();
    const id = seedRouted(rig, { doneTest: PROPOSED });
    await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    moveRequest(rig, id, 're-relay', { set: { owner: 'prog-a', doneTest: [{ predicate: 'pr-merged' }] } });
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    expect(res.statusCode, res.body).toBe(200);
    expect(answerOf(res).moves!.map((m) => m.move)).toEqual(['counter', 'needs-you']);
    expect(rowOf(rig, id).state).toBe('needs-you');
  });

  it('starts a new owner at none after a route elsewhere: its first counter stays routed, its second moves to needs-you', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    // prog-a counters once, then declines; the Overlord routes the request elsewhere.
    expect((await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision))).statusCode).toBe(200);
    const decline = await call(rig, 'decline', id, { revision: rowOf(rig, id).revision, reason: 'impossible' });
    expect(decline.statusCode, decline.body).toBe(200);
    moveRequest(rig, id, 'route-elsewhere', { set: { owner: 'prog-b' } });
    expect(rowOf(rig, id)).toMatchObject({ state: 'routed', owner: 'prog-b' });
    // The previous owner no longer owns it.
    const old = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    expect(old.statusCode).toBe(403);
    expect(answerOf(old).error).toBe('request-not-yours');
    // The new owner's first counter stays routed, though the list already holds prog-a's entry.
    const first = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision), { as: 'lane-b' });
    expect(first.statusCode, first.body).toBe(200);
    expect(answerOf(first).moves!.map((m) => m.move)).toEqual(['counter']);
    expect(rowOf(rig, id).state).toBe('routed');
    expect(countersOf(rig, id).map((e) => e.owner)).toEqual(['prog-a', 'prog-b']);
    const second = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision), { as: 'lane-b' });
    expect(answerOf(second).moves!.map((m) => m.move)).toEqual(['counter', 'needs-you']);
    expect(rowOf(rig, id).state).toBe('needs-you');
  });

  it('answers a new owner the whole row as built: the earlier owner\'s counter entries stay, and only its own are counted (review 4327 N1)', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    expect((await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision))).statusCode).toBe(200);
    const decline = await call(rig, 'decline', id, { revision: rowOf(rig, id).revision, reason: 'impossible', note: 'Not ours' });
    expect(decline.statusCode, decline.body).toBe(200);
    moveRequest(rig, id, 'route-elsewhere', { set: { owner: 'prog-b' } });
    const first = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision), { as: 'lane-b' });
    expect(first.statusCode, first.body).toBe(200);
    const a = answerOf(first);
    // The plan's answer is the row and its moves: the whole row, as stored.
    expect(a.request).toEqual(rowOf(rig, id));
    // The earlier owner's entry stays in the row the new owner is answered, beside its own.
    const entries = JSON.parse((a.request as { counters: string }).counters) as { owner: string }[];
    expect(entries.map((e) => e.owner)).toEqual(['prog-a', 'prog-b']);
    // Only the current owner's entries are counted: one, so this counter stays routed.
    expect(a.moves!.map((m) => m.move)).toEqual(['counter']);
    expect((a.request as { state: string }).state).toBe('routed');
  });

  it('rolls apply 1 back and answers 500 when plan 2 refuses, writing nothing (the store double)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rig = await rigged();
    const id = seedRouted(rig);
    await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    const before = snapshot(rig, id);
    forced.on = true;
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision, { outcome: `Second, ${SECRET}` }));
    expect(res.statusCode).toBe(500);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'internal' });
    expect(answerOf(res).detail).toContain(`request ${id}`);
    expect(res.body).not.toContain(SECRET);
    // The first counter's apply was rolled back with the rest: row, moves, entries, news, lines and every table's count.
    expect(snapshot(rig, id)).toEqual(before);
    expect(countersOf(rig, id)).toHaveLength(1);
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain(`request ${id}`);
    expect(logged).toContain('rolled back');
    expect(logged).not.toContain(SECRET);
    forced.on = false;
    // And the door is whole again: the same call now succeeds.
    expect((await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision))).statusCode).toBe(200);
  });
});

describe('ack: the revision and the state (RD8)', () => {
  it.each([['one behind', -1], ['one ahead', 1], ['far behind', -50]])('refuses a revision %s 409 bad-transition stale-revision, with the row and its last move, writing nothing', async (_n, delta) => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'ack', id, ACCEPT(Math.max(0, rowOf(rig, id).revision + delta)));
    expect(res.statusCode).toBe(409);
    const a = answerOf(res);
    expect(a).toMatchObject({ ok: false, error: 'bad-transition', detail: 'stale-revision' });
    expect(a.request).toEqual(rowOf(rig, id));
    expect(a.lastMove).toEqual(movesOfRequest(rig, id).at(-1));
    expect(a.lastMove).toMatchObject({ move: 'route', toState: 'routed' });
    expect(snapshot(rig, id)).toEqual(before);
  });

  it('refuses the revision the coordinator read after the Overlord re-relayed the request, and takes the row it was handed', async () => {
    const rig = await rigged();
    const id = seedRouted(rig, { doneTest: PROPOSED });
    const read = rowOf(rig, id).revision;
    moveRequest(rig, id, 're-relay', { set: { owner: 'prog-a', doneTest: [{ predicate: 'pr-merged' }] } });
    const before = snapshot(rig, id);
    const stale = await call(rig, 'ack', id, ACCEPT(read));
    expect(stale.statusCode).toBe(409);
    expect(answerOf(stale)).toMatchObject({ error: 'bad-transition', detail: 'stale-revision' });
    expect(snapshot(rig, id)).toEqual(before);
    const fresh = await call(rig, 'ack', id, ACCEPT((answerOf(stale).request as { revision: number }).revision));
    expect(fresh.statusCode, fresh.body).toBe(200);
    expect(rowOf(rig, id).state).toBe('in-progress');
  });

  it('judges the revision before the state: a stale revision on an in-progress request is stale-revision', async () => {
    const rig = await rigged();
    const id = seedInProgress(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision - 1));
    expect(answerOf(res)).toMatchObject({ error: 'bad-transition', detail: 'stale-revision' });
  });

  it('answers an ack on an in-progress request bad-transition not-from, with the row and its last move, writing nothing', async () => {
    const rig = await rigged();
    const id = seedInProgress(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision));
    expect(res.statusCode).toBe(409);
    const a = answerOf(res);
    expect(a).toMatchObject({ error: 'bad-transition', detail: 'not-from' });
    expect(a.request).toEqual(rowOf(rig, id));
    expect(a.lastMove).toMatchObject({ move: 'acknowledge' });
    expect(snapshot(rig, id)).toEqual(before);
  });

  it('answers a second accept bad-transition: the first moved the request out of routed', async () => {
    const rig = await rigged();
    const id = seedRouted(rig);
    const revision = rowOf(rig, id).revision;
    expect((await call(rig, 'ack', id, ACCEPT(revision))).statusCode).toBe(200);
    const again = await call(rig, 'ack', id, ACCEPT(revision));
    expect(again.statusCode).toBe(409);
    expect(answerOf(again)).toMatchObject({ error: 'bad-transition', detail: 'stale-revision' });
  });
});

// The read-back's `request` field and ref are the request's cited message ids (the catalogue's `request` field is required in
// `fields`, and an empty list is an empty field), read through the store's reader of every citation.
describe('ack: the decision model, recorded and shown to no coordinator (RD12)', () => {
  /** An operator-origin request citing message 41, with a done test: the read-back's `request` and `doneTest` fields. */
  const seeded = (rig: Rig): number => seedRouted(rig, { cites: [41], doneTest: PROPOSED });
  const records = (rig: Rig): { row: string; hostKind: string; refs: string; inline: string | null }[] =>
    rig.db.prepare('SELECT row, hostKind, refs, inline FROM decision_records ORDER BY row').all() as
      { row: string; hostKind: string; refs: string; inline: string | null }[];
  const reservedTotal = (rig: Rig): number =>
    Number((rig.db.prepare('SELECT COALESCE(SUM(reserved), 0) AS n FROM decision_days').get() as { n: number | bigint }).n);
  const noMarks = (a: ReturnType<typeof answerOf>): void => {
    expect(Object.keys(a).sort()).toEqual(['moves', 'ok', 'request']);
    expect(markKeysIn(a)).toEqual([]);
    expect(JSON.stringify(a)).not.toMatch(/verdict|\bband\b|readback\.(omits|adds)/);
  };

  it('with no decision model at all asks nothing and the ack moves', async () => {
    const rig = await rigged({ decisions: 'absent' });
    const id = seeded(rig);
    const before = snapshot(rig, id);
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    expect(res.statusCode, res.body).toBe(200);
    noMarks(answerOf(res));
    expect(changedTables(before.counts, snapshot(rig, id).counts)).toEqual(['overlord_request_moves']);
  });

  it('with both read-back rows off makes no model call, builds no adapter and records nothing', async () => {
    const rig = await rigged({ decisions: {} });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    expect(res.statusCode, res.body).toBe(200);
    expect(rig.decisions!.built).toEqual([]);
    expect(rig.decisions!.calls).toEqual([]);
    expect(records(rig)).toEqual([]);
    expect(countOf(rig, 'decision_days')).toBe(0);
    noMarks(answerOf(res));
  });

  it('on a local host in shadow records one answer for each row, with the catalogue\'s fields and the session text under quoted, and no inbox row', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW } });
    const id = seeded(rig);
    const before = snapshot(rig, id);
    const revision = rowOf(rig, id).revision;
    const res = await call(rig, 'ack', id, COUNTER(revision, { outcome: `Part of it ${SECRET}`,
      doneTest: { counter: { proposed: PROPOSED, why: `Needs ${SECRET} first` } } }));
    expect(res.statusCode, res.body).toBe(200);
    const d = rig.decisions!;
    // One request to the model for each row, both asked before the transaction.
    expect(d.calls).toHaveLength(2);
    expect(d.inTxAtAsk).toEqual([false, false]);
    expect(records(rig).map((r) => [r.row, r.hostKind])).toEqual([['readback.adds', 'local'], ['readback.omits', 'local']]);
    // A private-state row keeps its refs only: the cited message ids, and the request and revision answered.
    for (const r of records(rig)) {
      expect(JSON.parse(r.refs)).toEqual({ request: ['41'], readback: `request:${id}@${revision}` });
      expect(r.inline).toBeNull();
    }
    // The wire: the outcome, the why and the proposal go only under `quoted`, masked; the done test is a plain fact.
    for (const wire of d.calls) {
      const state = Object.values(wire.state as Record<string, unknown>);
      const quoted = state.filter((v): v is { quoted: string[] } => typeof v === 'object' && v !== null && 'quoted' in v);
      expect(quoted).toHaveLength(1);
      expect(quoted[0]!.quoted).toEqual([`Part of it ${MASKED}`, `Needs ${MASKED} first`, JSON.stringify(PROPOSED)]);
      expect(state).toContain(JSON.stringify(PROPOSED));
      expect(JSON.stringify(wire)).not.toContain(SECRET);
      expect(Object.keys(wire.questions).join()).not.toContain('Part of it');
    }
    // The flag shows nowhere: no act, no inbox row, no mail, only the request's own rows and the model's records.
    expect(changedTables(before.counts, snapshot(rig, id).counts)).toEqual(['decision_days', 'decision_records', 'overlord_request_moves']);
    noMarks(answerOf(res));
  });

  it('on a local host in shadow asks an accept\'s outcome alone under quoted', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW } });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision, { outcome: 'On it' }));
    expect(res.statusCode, res.body).toBe(200);
    expect(rig.decisions!.calls).toHaveLength(2);
    for (const wire of rig.decisions!.calls) {
      const quoted = Object.values(wire.state as Record<string, unknown>).filter((v) => typeof v === 'object' && v !== null && 'quoted' in v);
      expect(quoted).toEqual([{ quoted: ['On it'] }]);
    }
    expect(rowOf(rig, id).state).toBe('in-progress');
    noMarks(answerOf(res));
  });

  it('on a hosted host in shadow is not asked: no call, no record, and the ack moves', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW, host: HOSTED_HOST } });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision));
    expect(res.statusCode, res.body).toBe(200);
    expect(rig.decisions!.calls).toEqual([]);
    expect(records(rig)).toEqual([]);
    expect(countOf(rig, 'decision_days')).toBe(0);
    expect(rowOf(rig, id).counters).not.toBe('[]');
    noMarks(answerOf(res));
  });

  it.each([['the adapter throws on ask', 'ask'], ['the adapter cannot be built', 'modelFor']] as const)('goes on with the read-back when %s, and logs the ids alone', async (_n, throwAt) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW, throwAt } });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, COUNTER(rowOf(rig, id).revision, { outcome: `About ${SECRET}` }));
    expect(res.statusCode, res.body).toBe(200);
    expect(rowOf(rig, id).counters).not.toBe('[]');
    expect(records(rig)).toEqual([]);
    expect(reservedTotal(rig)).toBe(0);
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain(`request door ack: request ${id}`);
    expect(logged).toContain('decision ask failed');
    expect(logged).not.toContain('About');
    noMarks(answerOf(res));
  });

  it('records an unmeasured answer as the model\'s own miss and the ack still moves', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW,
      answer: () => ({ ok: false, outcome: 'unavailable', why: 'server-error', status: 503, ms: 900, attempts: 2 }) } });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision));
    expect(res.statusCode, res.body).toBe(200);
    expect(rig.decisions!.calls).toHaveLength(2);
    expect(records(rig)).toEqual([]);
    expect(rowOf(rig, id).state).toBe('in-progress');
    noMarks(answerOf(res));
  });

  it('asks before the transaction: a model asked inside one would throw, so the record exists and the ack moves', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW } });
    const id = seeded(rig);
    await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision));
    expect(rig.db.isTransaction).toBe(false);
    expect(rig.decisions!.inTxAtAsk.every((x) => !x)).toBe(true);
    expect(records(rig)).toHaveLength(2);
  });

  it('answers a refusal with no marks either', async () => {
    const rig = await rigged({ decisions: { arming: READBACK_SHADOW } });
    const id = seeded(rig);
    const res = await call(rig, 'ack', id, ACCEPT(rowOf(rig, id).revision + 3));
    expect(res.statusCode).toBe(409);
    expect(markKeysIn(answerOf(res))).toEqual([]);
  });
});
