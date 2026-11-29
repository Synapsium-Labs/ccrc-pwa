// A fixture harness for the follow-up's suites (Overlord W2 follow-up, Tasks 4 and 5): a coord.db copied from one migrated
// template, the request store's writers wrapped as one-call helpers, and real runs and run events for a request. Fixture homes in
// temp dirs only, neutral names (`prog-a`, `lane-a`, `project-a`); never the live HOME.
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import { CoordStore } from '../src/coord/store.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, planRequestInsertInTx, planRequestMoveInTx, requestById, type RequestRow,
} from '../src/coord/overlordRequestStore.js';
import { stallDetail } from '../src/coord/stall.js';
import { STALL_ARMS } from '../../shared/stall-watch.js';
import { REQUEST_NEXT_MOVE_MS, type RequestActor, type RequestMove, type RequestMoveReason } from '../../shared/overlordRequests.js';
import { mkTmp } from './tmpHelpers.js';

/** A fixed wall time, and the interval a clocked request waits for its next move. */
export const AT = 1_800_000_000_000;
export const HOUR = REQUEST_NEXT_MOVE_MS;

export interface Fixture { readonly db: DatabaseSync; readonly coord: CoordStore }
const opened: DatabaseSync[] = [];

/** One migrated template: open a database once, close it, and copy it for each test. */
export const makeTemplate = (prefix: string): string => {
  const file = path.join(mkTmp(prefix), 'coord.db');
  openCoordDb(file).close();
  return file;
};
export const openFixture = (template: string): Fixture => {
  const dir = path.join(mkTmp('ccrc-follow-up-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return { db, coord: new CoordStore(db) };
};
export const closeFixtures = (): void => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } };

const ACTOR_ID: Record<RequestActor, string> = { overlord: 'overlord-a', owner: 'lane-a', server: 'server', operator: 'acct:operator-a' };
const ACTOR_OF: Partial<Record<RequestMove, RequestActor>> = {
  open: 'overlord', route: 'overlord', 're-relay': 'overlord', 'route-elsewhere': 'overlord', drop: 'overlord', escalate: 'overlord',
  acknowledge: 'owner', counter: 'owner', decline: 'owner', block: 'owner', fail: 'owner',
  answer: 'operator', 'answer-recorded': 'operator', take: 'operator', 'hand-back-routed': 'operator', 'hand-back-in-progress': 'operator',
  'hand-back-blocked': 'operator', confirm: 'operator', withdraw: 'operator',
};

/** A request opened by the Overlord at `at`: `received`, no owner, its clock an hour on. */
export const insertRequest = (db: DatabaseSync, at: number = AT): number => tx(db, () => {
  const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [], cites: [],
    journalHighest: null, actor: 'overlord', actorId: ACTOR_ID.overlord, at });
  if (!p.ok) throw new Error(`open refused: ${p.why}`);
  return applyRequestInsertInTx(db, p.plan).row.id;
});

/** One move of a request at `at`, by the actor the table gives it (the server's `needs-you` and the rest by default). */
export const moveRequest = (db: DatabaseSync, id: number, move: RequestMove,
  over: { at?: number; reason?: RequestMoveReason; set?: Record<string, unknown> } = {}): RequestRow => tx(db, () => {
  const actor = ACTOR_OF[move] ?? 'server';
  const set = over.set ?? (move === 'route' || move === 're-relay' || move === 'route-elsewhere' ? { owner: 'prog-a' } : {});
  const p = planRequestMoveInTx(db, { id, move, actor, actorId: ACTOR_ID[actor], at: over.at ?? AT + 10, expectRevision: null,
    reason: over.reason ?? null, promiseAt: null, set });
  if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
  return applyRequestMoveInTx(db, p.plan, null).row;
});

/** A request routed to `prog-a` at `at`: `routed`, its clock an hour past the route. */
export const routedRequest = (db: DatabaseSync, at: number = AT): number => {
  const id = insertRequest(db, at);
  moveRequest(db, id, 'route', { at: at + 10 });
  return id;
};

export const requestRow = (db: DatabaseSync, id: number): RequestRow => {
  const r = requestById(db, id);
  if (r === 'absent') throw new Error(`request ${id} absent`);
  return r;
};

/** A run of `program` opened by `claimedBy`, naming `requestId` (the door's own check admits it only for the request's owner),
 *  its opening time set to `openedAt`. */
export const openRunFor = (f: Fixture, requestId: number | null, openedAt: number,
  over: { program?: string; claimedBy?: string; wave?: number } = {}): number => {
  const r = f.coord.openRun({ program: over.program ?? 'prog-a', title: 'T', project: 'project-a', wave: over.wave ?? 1, waveOf: null,
    claimedBy: over.claimedBy ?? 'lane-a', requestId });
  if (!('id' in r)) throw new Error(`openRun refused: ${JSON.stringify(r)}`);
  f.db.prepare('UPDATE runs SET openedAt = ? WHERE id = ?').run(openedAt, r.id);
  return r.id;
};
/** A run names a request another programme owns (the door refuses it, so the fixture writes the column). */
export const nameRequest = (db: DatabaseSync, runId: number, requestId: number): void => {
  db.prepare('UPDATE runs SET requestId = ? WHERE id = ?').run(requestId, runId);
};
export const closeRun = (db: DatabaseSync, runId: number): void => { db.prepare("UPDATE runs SET state = 'done' WHERE id = ?").run(runId); };

/** One `run_events` row. `causedBy` other than `operator` with no stall detail is an ACT by the store's act rule. */
export const runEvent = (db: DatabaseSync, runId: number, at: number, causedBy: string, detail: string | null = null): void => {
  db.prepare('INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)').run(runId, at, 'planned', 'planned', causedBy, detail);
};
/** One stall observation (the stall watch writes them as `operator`-caused rows): rung `rung` of the first arm, with its own key. */
export const stallEvent = (db: DatabaseSync, runId: number, at: number, key: number, rung: 1 | 2 | 3 = 1): void => {
  runEvent(db, runId, at, 'operator', stallDetail('live', STALL_ARMS[0]!, rung, key));
};
