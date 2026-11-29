// Overlord W2 done tests B, Task B5 (plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md` §7): the store's read of
// the request measures, `requestMeasuresRead(db, now)`. It reads every move of each request that moved in the window, so a first
// route or a first ending that came before the window is still seen. Fixture databases in temp dirs only, neutral names.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, planRequestInsertInTx, planRequestMoveInTx, requestMeasuresRead,
  type RequestInsertInput, type RequestMoveInput,
} from '../src/coord/overlordRequestStore.js';
import type { RequestActor, RequestMove } from '../../shared/overlordRequests.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-measures-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-measures-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const DAY = 86_400_000;
const MIN = 60_000;
const NOW = 1_800_000_000_000 + 30 * DAY;
const ACTOR_ID: Record<RequestActor, string> = { overlord: 'overlord-a', owner: 'lane-a-project-a', server: 'server', operator: 'acct:operator-a' };
const CLOSE = { closeNote: 'a note' };

const open = (db: DatabaseSync, at: number): number => tx(db, () => {
  const input: RequestInsertInput = { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [],
    cites: [], journalHighest: null, actor: 'overlord', actorId: ACTOR_ID.overlord, at };
  const p = planRequestInsertInTx(db, input);
  if (!p.ok) throw new Error(`open refused: ${p.why}`);
  return applyRequestInsertInTx(db, p.plan).row.id;
});
const ACTOR_OF: Partial<Record<RequestMove, RequestActor>> = {
  route: 'overlord', drop: 'overlord', acknowledge: 'owner', decline: 'owner', confirm: 'operator',
};
const mv = (db: DatabaseSync, id: number, move: RequestMove, at: number, over: Partial<RequestMoveInput> = {}): void => {
  const actor = ACTOR_OF[move] ?? 'server';
  tx(db, () => {
    const p = planRequestMoveInTx(db, { id, move, actor, actorId: ACTOR_ID[actor], at, expectRevision: null, reason: null, promiseAt: null,
      set: {}, ...over });
    if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
    applyRequestMoveInTx(db, p.plan, null);
  });
};
const route = (db: DatabaseSync, id: number, at: number): void => mv(db, id, 'route', at, { set: { owner: 'project-a' } });

describe('requestMeasuresRead', () => {
  it('an empty database answers no-data everywhere, never zero', () => {
    const m = requestMeasuresRead(openDb(), NOW);
    expect(m.from).toBe(NOW - 7 * DAY);
    expect(m.to).toBe(NOW);
    expect(m.m5).toEqual({ readBack: { kind: 'no-data' }, awaitingReadBack: 0, doneShare: { kind: 'no-data' } });
    expect(m.m20).toEqual({
      unverifiedShare: { kind: 'no-data' }, declines: 0, serverNeedsYou: { byReason: {}, unreasoned: 0 },
      reopened: { kind: 'unmeasured', why: 'no-reopen-link' },
    });
  });

  it('a request routed and acknowledged inside the window gives a read-back sample', () => {
    const db = openDb();
    const a = open(db, NOW - 3 * DAY);
    route(db, a, NOW - 2 * DAY);
    mv(db, a, 'acknowledge', NOW - 2 * DAY + 10 * MIN);
    const m = requestMeasuresRead(db, NOW);
    expect(m.m5.readBack).toEqual({ kind: 'measured', medianMs: 10 * MIN, p85Ms: 10 * MIN, samples: 1 });
    expect(m.m5.awaitingReadBack).toBe(0);
    expect(m.m5.doneShare).toEqual({ kind: 'no-data' });
  });

  it('a request routed before the window which closed inside it still counts its closing, from its earlier moves', () => {
    const db = openDb();
    const c = open(db, NOW - 11 * DAY);
    route(db, c, NOW - 10 * DAY);
    mv(db, c, 'acknowledge', NOW - 10 * DAY + MIN);
    mv(db, c, 'close', NOW - 3_600_000, { set: CLOSE });
    const m = requestMeasuresRead(db, NOW);
    expect(m.m5.doneShare).toEqual({ kind: 'measured', share: 1, count: 1, of: 1 });
    // Its route is outside the window: no sample, and it is not waiting for a read-back either.
    expect(m.m5.readBack).toEqual({ kind: 'no-data' });
    expect(m.m5.awaitingReadBack).toBe(0);
  });

  it('an unverified close before the window is the first ending, so a confirm inside it counts nothing again', () => {
    const db = openDb();
    const f = open(db, NOW - 12 * DAY);
    route(db, f, NOW - 11 * DAY);
    mv(db, f, 'acknowledge', NOW - 11 * DAY + MIN);
    mv(db, f, 'close-unverified', NOW - 8 * DAY);
    mv(db, f, 'confirm', NOW - DAY, { set: CLOSE });
    const m = requestMeasuresRead(db, NOW);
    expect(m.m5.doneShare).toEqual({ kind: 'no-data' });
    expect(m.m20.unverifiedShare).toEqual({ kind: 'no-data' });
  });

  it('a mixed week: samples, awaiting, the done and unverified shares, declines and the server\'s needs-you by reason', () => {
    const db = openDb();
    // a: routed and acknowledged after ten minutes.
    const a = open(db, NOW - 3 * DAY);
    route(db, a, NOW - 2 * DAY); mv(db, a, 'acknowledge', NOW - 2 * DAY + 10 * MIN);
    // b: routed, still waiting for its read-back.
    const b = open(db, NOW - 2 * DAY);
    route(db, b, NOW - DAY);
    // c: routed before the window, closed done inside it.
    const c = open(db, NOW - 11 * DAY);
    route(db, c, NOW - 10 * DAY); mv(db, c, 'acknowledge', NOW - 10 * DAY + MIN); mv(db, c, 'close', NOW - 3_600_000, { set: CLOSE });
    // d: dropped inside the window, which is an ending but not a done one.
    const d = open(db, NOW - 2 * DAY);
    mv(db, d, 'drop', NOW - 2 * DAY + 1000, { reason: 'dropped', set: CLOSE });
    // f: its first ending, an unverified close, was before the window; its confirm inside it counts nothing.
    const f = open(db, NOW - 12 * DAY);
    route(db, f, NOW - 11 * DAY); mv(db, f, 'acknowledge', NOW - 11 * DAY + MIN);
    mv(db, f, 'close-unverified', NOW - 8 * DAY); mv(db, f, 'confirm', NOW - DAY, { set: CLOSE });
    // j: routed, then declined: a decline is no read-back, so it is still awaiting one.
    const j = open(db, NOW - 3 * DAY);
    route(db, j, NOW - 2 * DAY); mv(db, j, 'decline', NOW - 2 * DAY + 5000, { reason: 'impossible' });
    // k: acknowledged after two minutes, then the server moved it to needs-you.
    const k = open(db, NOW - 3 * DAY);
    route(db, k, NOW - 2 * DAY); mv(db, k, 'acknowledge', NOW - 2 * DAY + 2 * MIN);
    mv(db, k, 'needs-you', NOW - DAY, { reason: 'two-counters' });
    // e: every move before the window: nothing of it is read.
    const e = open(db, NOW - 16 * DAY);
    route(db, e, NOW - 15 * DAY); mv(db, e, 'acknowledge', NOW - 15 * DAY + MIN); mv(db, e, 'close', NOW - 14 * DAY, { set: CLOSE });

    const m = requestMeasuresRead(db, NOW);
    expect(m.m5.readBack).toEqual({ kind: 'measured', medianMs: 2 * MIN, p85Ms: 10 * MIN, samples: 2 });
    expect(m.m5.awaitingReadBack).toBe(2);
    expect(m.m5.doneShare).toEqual({ kind: 'measured', share: 0.5, count: 1, of: 2 });
    expect(m.m20.unverifiedShare).toEqual({ kind: 'measured', share: 0, count: 0, of: 2 });
    expect(m.m20.declines).toBe(1);
    expect(m.m20.serverNeedsYou).toEqual({ byReason: { 'two-counters': 1 }, unreasoned: 0 });
    expect(m.m20.reopened).toEqual({ kind: 'unmeasured', why: 'no-reopen-link' });
  });
});
