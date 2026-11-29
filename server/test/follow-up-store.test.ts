// Overlord W2, the follow-up (plan `w2-follow-up.md` Task 3, FU1, FU2, F19): `recordFollowUpInTx`, the request store's one bookkeeping
// writer of the follow-up columns, of `nudges` and of `rungUnmeasuredSince`. Fixture databases in temp dirs only, neutral names.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, planRequestInsertInTx, planRequestMoveInTx, recordFollowUpInTx, requestById,
  type FollowUpWrite, type RequestRow,
} from '../src/coord/overlordRequestStore.js';
import { REQUEST_NEXT_MOVE_MS, type RequestMove } from '../../shared/overlordRequests.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-follow-up-store-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-follow-up-store-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const AT = 1_800_000_000_000;
const HOUR = REQUEST_NEXT_MOVE_MS;

/** A request opened by the Overlord and routed to `project-a`: `routed`, its clock an hour past the route. */
const routed = (db: DatabaseSync): number => tx(db, () => {
  const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [], cites: [],
    journalHighest: null, actor: 'overlord', actorId: 'overlord-a', at: AT });
  if (!p.ok) throw new Error(p.why);
  return applyRequestInsertInTx(db, p.plan).row.id;
});
const move = (db: DatabaseSync, id: number, m: RequestMove, over: { at?: number; reason?: 'two-silent-nudges' | 'needs-start' } = {}): void => {
  const actor = m === 'needs-you' ? 'server' : 'overlord';
  tx(db, () => {
    const p = planRequestMoveInTx(db, { id, move: m, actor, actorId: actor === 'server' ? 'server' : 'overlord-a', at: over.at ?? AT + 10, expectRevision: null,
      reason: over.reason ?? null, promiseAt: null, set: m === 'route' || m === 're-relay' ? { owner: 'project-a' } : {} });
    if (!p.ok) throw new Error(`${m} refused: ${p.why}`);
    applyRequestMoveInTx(db, p.plan, null);
  });
};
const routedRequest = (db: DatabaseSync): number => { const id = routed(db); move(db, id, 'route'); return id; };

const row = (db: DatabaseSync, id: number): RequestRow => { const r = requestById(db, id); if (r === 'absent') throw new Error('absent'); return r; };
/** The row's keys as the lane reads them, and a write against them. */
const keysOf = (r: RequestRow): FollowUpWrite['expect'] => ({ followUpAt: r.followUpAt, nudges: r.nudges, revision: r.revision });
const write = (db: DatabaseSync, id: number, expect: FollowUpWrite['expect'], set: FollowUpWrite['set']) =>
  tx(db, () => recordFollowUpInTx(db, { id, expect, set }));
const sequenceRows = (db: DatabaseSync): number => Number((db.prepare('SELECT count(*) AS n FROM overlord_sequence').get() as { n: number }).n);

describe('recordFollowUpInTx: one write against the row as it was read (the restart key, FU1, F19)', () => {
  it('a write with the row\'s followUpAt, nudges and revision as read applies, and raises no revision and stamps no sequence line', () => {
    const db = openDb();
    const id = routedRequest(db);
    const before = row(db, id);
    const seq = sequenceRows(db);
    expect(before).toMatchObject({ state: 'routed', followUpAt: AT + 10 + HOUR, nudges: 0, followedUpAt: null, followUpReason: null, newsResets: 0,
      newsSeenAt: null, movedAt: null, rungUnmeasuredSince: null });
    const done = write(db, id, keysOf(before), { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack', followUpAt: AT + 3 * HOUR,
      newsResets: 1, newsSeenAt: AT + 5, movedAt: AT + 10, rungUnmeasuredSince: AT + 7 });
    expect(done).toEqual({ ok: true });
    expect(row(db, id)).toMatchObject({ nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack', followUpAt: AT + 3 * HOUR, newsResets: 1,
      newsSeenAt: AT + 5, movedAt: AT + 10, rungUnmeasuredSince: AT + 7, revision: before.revision, state: 'routed' });
    expect(sequenceRows(db)).toBe(seq);
  });

  it('a column left out keeps its stored value, and rungUnmeasuredSince may be cleared to null', () => {
    const db = openDb();
    const id = routedRequest(db);
    expect(write(db, id, keysOf(row(db, id)), { movedAt: AT + 11, rungUnmeasuredSince: AT + 12 })).toEqual({ ok: true });
    const mid = row(db, id);
    expect(write(db, id, keysOf(mid), { rungUnmeasuredSince: null })).toEqual({ ok: true });
    expect(row(db, id)).toMatchObject({ movedAt: AT + 11, rungUnmeasuredSince: null, followUpAt: mid.followUpAt, nudges: 0 });
  });

  it('a second identical write answers moved and changes nothing (the restart key)', () => {
    const db = openDb();
    const id = routedRequest(db);
    const read = keysOf(row(db, id));
    const set = { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack', followUpAt: AT + 3 * HOUR } as const;
    expect(write(db, id, read, set)).toEqual({ ok: true });
    const after = JSON.stringify(row(db, id));
    expect(write(db, id, read, set)).toEqual({ ok: false, why: 'moved' });
    expect(JSON.stringify(row(db, id))).toBe(after);
  });

  it('a move that re-stamped an EQUAL clock between the read and the write answers moved (the revision term)', () => {
    const db = openDb();
    const id = routedRequest(db);
    const read = keysOf(row(db, id));
    move(db, id, 're-relay');                       // the same instant: followUpAt and nudges are what the caller read
    const after = row(db, id);
    expect(after.followUpAt).toBe(read.followUpAt);
    expect(after.nudges).toBe(read.nudges);
    expect(after.revision).toBe(read.revision + 1);
    expect(write(db, id, read, { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' })).toEqual({ ok: false, why: 'moved' });
    expect(row(db, id).nudges).toBe(0);
  });

  it('a child that opened between the read and the write cleared ONLY the parent\'s clock: the write answers moved (the clock term)', () => {
    const db = openDb();
    const id = routedRequest(db);
    const read = keysOf(row(db, id));
    tx(db, () => {   // the parent-clock setter's path: a child's insert clears the parent's clock, with no revision and no count change
      const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a child', parentRequestId: id, consulted: [], expectedPaths: [], cites: [],
        journalHighest: null, actor: 'overlord', actorId: 'overlord-a', at: AT + 20 });
      if (!p.ok) throw new Error(p.why);
      applyRequestInsertInTx(db, p.plan);
    });
    const after = row(db, id);
    expect(after.followUpAt).toBeNull();
    expect(after.nudges).toBe(read.nudges);
    expect(after.revision).toBe(read.revision);
    expect(write(db, id, read, { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' })).toEqual({ ok: false, why: 'moved' });
    expect(row(db, id)).toMatchObject({ followUpAt: null, nudges: 0, followedUpAt: null });
  });

  it('a write that changed nudges ALONE between the read and the write answers moved (the nudges term)', () => {
    const db = openDb();
    const id = routedRequest(db);
    const read = keysOf(row(db, id));
    expect(write(db, id, read, { nudges: 1 })).toEqual({ ok: true });  // the clock and the revision stay what the caller read
    const after = row(db, id);
    expect(after.followUpAt).toBe(read.followUpAt);
    expect(after.revision).toBe(read.revision);
    expect(write(db, id, read, { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' })).toEqual({ ok: false, why: 'moved' });
    expect(row(db, id)).toMatchObject({ nudges: 1, followedUpAt: null });
  });

  it('a row that is not there answers not-found, and a write outside a transaction refuses', () => {
    const db = openDb();
    const id = routedRequest(db);
    expect(write(db, 999, { followUpAt: null, nudges: 0, revision: 0 }, { movedAt: AT })).toEqual({ ok: false, why: 'not-found' });
    expect(recordFollowUpInTx(db, { id, expect: keysOf(row(db, id)), set: { movedAt: AT } })).toEqual({ ok: false, why: 'not-in-transaction' });
    expect(row(db, id).movedAt).toBeNull();
  });
});

describe('recordFollowUpInTx: I12, a clocked state keeps its clock', () => {
  it('setting followUpAt to null on routed answers unclocks-a-clocked-state and writes nothing', () => {
    const db = openDb();
    const id = routedRequest(db);
    const before = JSON.stringify(row(db, id));
    expect(write(db, id, keysOf(row(db, id)), { followUpAt: null })).toEqual({ ok: false, why: 'unclocks-a-clocked-state' });
    expect(JSON.stringify(row(db, id))).toBe(before);
  });

  it('a null clock on an unclocked state is no refusal', () => {
    const db = openDb();
    const id = routedRequest(db);
    move(db, id, 'needs-you', { reason: 'two-silent-nudges' });
    const r = row(db, id);
    expect(r).toMatchObject({ state: 'needs-you', followUpAt: null });
    expect(write(db, id, keysOf(r), { followUpAt: null, movedAt: AT + 20 })).toEqual({ ok: true });
  });
});

describe('recordFollowUpInTx: followedUpAt is written on every follow-up and never reset', () => {
  const followed = (db: DatabaseSync): number => {
    const id = routedRequest(db);
    expect(write(db, id, keysOf(row(db, id)), { nudges: 1, followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' })).toEqual({ ok: true });
    return id;
  };

  it('a follow-up write sets it; a later write of stamps alone, and a streak reset, leave it as it was', () => {
    const db = openDb();
    const id = followed(db);
    expect(row(db, id)).toMatchObject({ followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack', nudges: 1 });
    expect(write(db, id, keysOf(row(db, id)), { movedAt: AT + 3 * HOUR, newsSeenAt: AT + 3 * HOUR, newsResets: 1 })).toEqual({ ok: true });
    expect(row(db, id)).toMatchObject({ followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' });
    expect(write(db, id, keysOf(row(db, id)), { nudges: 0 })).toEqual({ ok: true });
    expect(row(db, id)).toMatchObject({ followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack', nudges: 0 });
  });

  it('a move to needs-you through the move writer leaves it as it was', () => {
    const db = openDb();
    const id = followed(db);
    move(db, id, 'needs-you', { reason: 'two-silent-nudges' });
    expect(row(db, id)).toMatchObject({ state: 'needs-you', followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' });
  });

  it('no input clears it: a null is a bad-field, and so is one set without its reason or reason without it', () => {
    const db = openDb();
    const id = followed(db);
    const keys = keysOf(row(db, id));
    expect(write(db, id, keys, { followedUpAt: null as never, followUpReason: 'no-ack' })).toEqual({ ok: false, why: 'bad-field' });
    expect(write(db, id, keys, { followedUpAt: AT + 4 * HOUR })).toEqual({ ok: false, why: 'bad-field' });
    expect(write(db, id, keys, { followUpReason: 'no-news' })).toEqual({ ok: false, why: 'bad-field' });
    expect(write(db, id, keys, { followedUpAt: null as never })).toEqual({ ok: false, why: 'bad-field' });
    expect(row(db, id)).toMatchObject({ followedUpAt: AT + 2 * HOUR, followUpReason: 'no-ack' });
  });
});

describe('recordFollowUpInTx: a bad input is a bad-field and writes nothing', () => {
  it.each([
    ['a negative count', { nudges: -1 }], ['a fractional count', { newsResets: 1.5 }], ['an empty set', {}], ['a column it does not own', { owner: 'x' }],
    ['a reason it does not know', { followedUpAt: AT, followUpReason: 'because' }], ['a non-number clock', { followUpAt: 'soon' }],
    ['a null movement mark', { movedAt: null }],
  ] as const)('%s', (_name, set) => {
    const db = openDb();
    const id = routedRequest(db);
    const before = JSON.stringify(row(db, id));
    expect(write(db, id, keysOf(row(db, id)), set as never)).toEqual({ ok: false, why: 'bad-field' });
    expect(JSON.stringify(row(db, id))).toBe(before);
  });
});
