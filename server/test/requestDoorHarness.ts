// The shared rig of the coordinator's request-door suites (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-coordinator-doors.md Tasks 2 and 3, `request-ack-door.test.ts` and `request-owner-moves.test.ts`). A bare Fastify app with
// `registerRequestRoutes` over a real `coord.db` in a fixture directory, neutral names only (`lane-a`, `project-a`, `prog-a`).
//
// THE DOUBLES. `requireMailToken` is the real `checkMailToken` answered as `registerCoordRoutes` answers it (401 `unauthenticated`).
// `requireAttribution` is a table of valid id to uuid pairs: an id not in it is `unknown-sender`, a wrong uuid is `stale-uuid`, the
// two words and the 403 the real check answers; it yields one macrotask first, so two calls in flight interleave their awaits. The
// masker replaces `SECRET123` with `[masked]`, so a masked text is observable. `now` is fixed. The decision model is a real
// `gatherDecisions` over the fixture `coord.db` with a double adapter (`decisionDouble`), never a network.
//
// SEEDING goes through the request record's own writers inside `tx()` (`planRequestInsertInTx`, `applyRequestInsertInTx`,
// `planRequestMoveInTx`, `applyRequestMoveInTx`), never raw SQL into the request tables. A programme's coordinator is bound the way
// production binds it, by the first `openRun` of the programme.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DECISION_ROW_DEFAULT, type DecisionHostKind, type DecisionRowId, type DecisionRowSide } from '../../shared/decisionModel.js';
import type { DoneTest } from '../../shared/doneTests.js';
import {
  REQUEST_NEXT_MOVE_MS, type RequestActor, type RequestMove, type RequestMoveReason,
} from '../../shared/overlordRequests.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { checkMailToken, MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import type { DecisionAskDeps } from '../src/coord/decisionModelAsk.js';
import type { DecisionCall, DecisionModel, DecisionWireRequest } from '../src/coord/decisionModelPort.js';
import { decisionAskStore } from '../src/coord/decisionModelStore.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, movesOf, planRequestInsertInTx, planRequestMoveInTx, requestById,
  type RequestInsertInput, type RequestMoveInput, type RequestMoveRow, type RequestRow,
} from '../src/coord/overlordRequestStore.js';
import { REQUEST_DOORS_CAP, registerRequestRoutes } from '../src/coord/requestRoutes.js';
import { refuseRoute } from '../src/refuse.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp } from './tmpHelpers.js';

export { REQUEST_DOORS_CAP };

// ---------------------------------------------------------------------------------------------------------------- constants

export const TOKEN = 'b'.repeat(64);
export const TOKEN_HEADERS = { [MAIL_TOKEN_HEADER]: TOKEN };
export const NOW = 1_800_000_000_000;
export const SECRET = 'SECRET123';
export const MASKED = '[masked]';
/** The sessions the attribution double knows: two coordinators and a worker of prog-a that coordinates nothing. */
export const SESSIONS: Readonly<Record<string, string>> = { 'lane-a': 'u-lane-a', 'lane-b': 'u-lane-b', 'lane-w': 'u-lane-w' };
/** The caller's pair, spliced into a body as `ccrc-api` splices it. */
export const as = (who = 'lane-a'): { byId: string; byUuid: string } => ({ byId: who, byUuid: SESSIONS[who] ?? `u-${who}` });
export const DOORS = ['ack', 'decline', 'blocked', 'failed'] as const;
export type Door = (typeof DOORS)[number];
export const MIN_MS = 60_000;
export const PROPOSED: DoneTest = [{ predicate: 'run-closed' }];

const OVERLORD_ID = 'overlord-a';
const WITH_DOORS: ReadonlySet<string> = new Set([REQUEST_DOORS_CAP]);
const WITHOUT_DOORS: ReadonlySet<string> = new Set<string>();

/** One answer, loosely typed: the keys a refusal or the answer may carry. */
export interface Answer {
  ok: boolean; error?: string; detail?: string; capability?: string; path?: string[];
  request?: RequestRow | null; moves?: RequestMoveRow[]; lastMove?: RequestMoveRow | null; [k: string]: unknown;
}
export const answerOf = (res: LightMyRequestResponse): Answer => res.json() as Answer;

// ---------------------------------------------------------------------------------------------------------------- the rig

export interface DecisionDoubleOptions {
  arming?: Partial<Record<DecisionRowId, DecisionRowSide>>;
  host?: HostFact | null;
  /** The adapter's answer to one wire request; absent, a confident yes to every question. */
  answer?: (req: DecisionWireRequest) => DecisionCall | Promise<DecisionCall>;
  /** Throws from `modelFor` or from `ask`, to prove the read-back goes on. */
  throwAt?: 'modelFor' | 'ask';
}
export type HostFact = { kind: DecisionHostKind; endpoint: string; origin: string; modelId: string };
export const LOCAL_HOST: HostFact = { kind: 'local', endpoint: 'http://127.0.0.1:9000/ask', origin: 'http://127.0.0.1:9000', modelId: 'model-a' };
export const HOSTED_HOST: HostFact = { kind: 'hosted', endpoint: 'https://model-host-a.example/ask', origin: 'https://model-host-a.example', modelId: 'model-a' };
export const SHADOW: DecisionRowSide = { ...DECISION_ROW_DEFAULT, mode: 'shadow' };
export const READBACK_SHADOW: Partial<Record<DecisionRowId, DecisionRowSide>> = { 'readback.omits': SHADOW, 'readback.adds': SHADOW };

export interface DecisionDouble {
  deps: DecisionAskDeps;
  /** Every wire request the adapter received. */
  calls: DecisionWireRequest[];
  /** Every adapter `modelFor` built. */
  built: { kind: DecisionHostKind; endpoint: string }[];
  /** `db.isTransaction` at each `ask`: the door asks before its transaction, never inside it (H6). */
  inTxAtAsk: boolean[];
}

const answerAll = (req: DecisionWireRequest): DecisionCall => ({
  ok: true, attempts: 1, ms: 30,
  answer: {
    model: 'model-a',
    answers: Object.fromEntries(Object.entries(req.questions).map(([k, q]) => [k, q.type === 'noul'
      ? { type: 'noul', noul: 0.9 }
      : { type: 'choice', choice: Object.keys(q.criteria as object).sort()[0] ?? '', confidence: 0.9 }])),
  },
} as DecisionCall);

/** The decision model's ports over the fixture `coord.db`: the real store, a fake clock, a double adapter. */
export function decisionDouble(db: DatabaseSync, o: DecisionDoubleOptions = {}): DecisionDouble {
  const ft = fakeTime();
  const d: DecisionDouble = { deps: undefined as never, calls: [], built: [], inTxAtAsk: [] };
  d.deps = {
    store: decisionAskStore(db),
    time: ft.ports,
    arming: (row) => o.arming?.[row] ?? DECISION_ROW_DEFAULT,
    currentLine: () => null,
    host: () => (o.host === undefined ? LOCAL_HOST : o.host),
    keySet: () => true,
    modelFor: (h): DecisionModel => {
      d.built.push(h);
      if (o.throwAt === 'modelFor') throw new Error('the adapter could not be built');
      return {
        kind: h.kind, origin: new URL(h.endpoint).origin,
        ask: async (req) => {
          d.calls.push(req);
          d.inTxAtAsk.push(db.isTransaction);
          if (o.throwAt === 'ask') throw new Error('the model host fell over');
          return o.answer === undefined ? answerAll(req) : o.answer(req);
        },
      };
    },
    egress: () => 'clear',
    stateHash: (state) => createHash('sha256').update(JSON.stringify(state)).digest('hex'),
  };
  return d;
}

export interface RigOptions {
  /** `'doors'` (the default) opens the doors; `'none'` is a server without `overlord-route-v1`; `'production'` leaves `serverCaps` unset. */
  caps?: 'doors' | 'none' | 'production';
  /** False builds the doors with no store, as a server with no `coord.db`. */
  coord?: boolean;
  decisions?: DecisionDoubleOptions | 'absent';
}
export interface Rig {
  app: FastifyInstance;
  coord: CoordStore;
  db: DatabaseSync;
  /** The pairs the attribution double was asked about, in order. */
  attributed: string[];
  decisions: DecisionDouble | null;
  clock: { now: number };
}

let template: string | null = null;
const apps: FastifyInstance[] = [];
const dbs: DatabaseSync[] = [];

/** Closes every app and database a rig opened. Register it with `afterEach`; the fixture directories are removed once, when the
 *  file ends (`tmpHelpers.ts` registers that hook on import), and the migrated template is reused by every test of the file. */
export async function closeRigs(): Promise<void> {
  for (const a of apps.splice(0)) await a.close();
  for (const d of dbs.splice(0)) { try { d.close(); } catch { /* already closed */ } }
}
/** The one `afterEach` of a suite, and the one migration of the template, made in a hook of its own so that no test bears it
 *  (the full schema takes seconds to migrate on a loaded box). */
export const useRigs = (): void => {
  beforeAll(() => { migratedTemplate(); }, 120_000);
  afterEach(closeRigs);
};

function migratedTemplate(): string {
  if (template === null) {
    template = path.join(mkTmp('ccrc-request-doors-template-'), 'coord.db');
    openCoordDb(template).close();
  }
  return template;
}

/** One migrated `coord.db` per test, copied from a template migrated once per file. */
function freshDb(): DatabaseSync {
  const source = migratedTemplate();
  const dir = path.join(mkTmp('ccrc-request-doors-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(source, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  dbs.push(db);
  return db;
}

export async function makeRig(o: RigOptions = {}): Promise<Rig> {
  const db = freshDb();
  const coord = new CoordStore(db);
  const app = Fastify({ logger: false });
  apps.push(app);
  const clock = { now: NOW };
  const attributed: string[] = [];
  const decisions = o.decisions === undefined || o.decisions === 'absent' ? null : decisionDouble(db, o.decisions);
  const requireMailToken = (req: FastifyRequest, reply: FastifyReply, route: string): boolean => {
    if (checkMailToken(TOKEN, req.headers[MAIL_TOKEN_HEADER], route) === 'ok') return true;
    reply.code(401).send({ ok: false, error: 'unauthenticated', detail: `a wrong or missing box token for ${route}` });
    return false;
  };
  const requireAttribution = async (reply: FastifyReply, whoId: string, whoUuid: string, uuidField: 'byUuid'): Promise<boolean> => {
    await new Promise<void>((resolve) => { setImmediate(resolve); });
    attributed.push(`${whoId}/${whoUuid}`);
    const uuid = SESSIONS[whoId];
    if (uuid === undefined) { refuseRoute(reply, 'unknown-sender', { detail: `no registry row for ${whoId}` }); return false; }
    if (uuid !== whoUuid) { refuseRoute(reply, 'stale-uuid', { detail: `${uuidField} does not match the registry` }); return false; }
    return true;
  };
  registerRequestRoutes(app, {
    coord: o.coord === false ? undefined : coord, requireMailToken, requireAttribution,
    masker: { maskText: (t) => t.split(SECRET).join(MASKED) },
    ask: decisions?.deps,
    ...(o.caps === 'production' ? {} : { serverCaps: o.caps === 'none' ? WITHOUT_DOORS : WITH_DOORS }),
    now: () => clock.now,
  });
  await app.ready();
  return { app, coord, db, attributed, decisions, clock };
}

// ---------------------------------------------------------------------------------------------------------------- calls

export const doorUrl = (door: Door, id: number | string): string => `/api/requests/${id}/${door}`;

/** One door call: the box token by default, the caller's pair spliced into an object body. */
export function call(rig: Rig, door: Door, id: number | string, body: unknown, o: { headers?: Record<string, string>; as?: string } = {}):
  Promise<LightMyRequestResponse> {
  const payload = typeof body === 'object' && body !== null && !Array.isArray(body) && o.as !== 'none' ? { ...as(o.as), ...body } : body;
  return rig.app.inject({ method: 'POST', url: doorUrl(door, id), headers: o.headers ?? TOKEN_HEADERS, payload: payload as never });
}

// ---------------------------------------------------------------------------------------------------------------- seeding

/** The programmes the suites use: prog-a led by lane-a and prog-b by lane-b, each bound by its first run. */
export function openProgrammes(rig: Rig): { runA: number; runB: number } {
  const open = (program: string, who: string): number => {
    const r = rig.coord.openRun({ program, title: program.toUpperCase(), project: 'project-a', wave: 1, waveOf: null,
      claimedBy: who, claimedByUuid: SESSIONS[who] ?? null });
    if (!('id' in r)) throw new Error(`openRun refused: ${JSON.stringify(r)}`);
    return r.id;
  };
  return { runA: open('prog-a', 'lane-a'), runB: open('prog-b', 'lane-b') };
}

/** Closes a run through the store's own close (a `planned` run, abandoned), and then, when asked, ends the programme by the one
 *  decision writer: the binding is released by that end alone. */
export function closeRunOf(rig: Rig, runId: number, program: string): void {
  const r = rig.coord.closeRun({ runId, finalState: 'failed', causedBy: 'test', handoffCommit: null, program, viaClosing: false });
  if (!r.ok) throw new Error(`closeRun refused: ${JSON.stringify(r)}`);
}
export function endProgramme(rig: Rig, slug: string): void {
  const d = rig.coord.decideProgramme({ slug, to: 'abandoned', edge: 'ended', actor: { kind: 'operator', id: 'unmeasured' }, why: 'fixture end' }, NOW);
  if (!d.ok) throw new Error(`decideProgramme refused: ${JSON.stringify(d)}`);
}

const ACTOR_ID: Record<RequestActor, string> = { overlord: OVERLORD_ID, owner: 'lane-a', server: 'server', operator: 'acct:operator-a' };
const ACTOR_OF: Partial<Record<RequestMove, RequestActor>> = {
  open: 'overlord', route: 'overlord', 're-relay': 'overlord', 'route-elsewhere': 'overlord', drop: 'overlord', escalate: 'overlord',
  acknowledge: 'owner', counter: 'owner', decline: 'owner', block: 'owner', fail: 'owner',
};

export interface OpenOptions {
  origin?: 'operator' | 'overlord';
  summary?: string;
  /** Root-cited message ids: an operator-origin request cites at least one. */
  cites?: readonly number[];
  at?: number;
}
/** Opens a request through the insert's plan and apply, in one `tx()`; answers its id. */
export function openRequest(rig: Rig, o: OpenOptions = {}): number {
  const cites = (o.cites ?? []).map((messageId) => ({ messageId, sha256: 'a'.repeat(64), root: true }));
  const input: RequestInsertInput = {
    origin: o.origin ?? (cites.length > 0 ? 'operator' : 'overlord'), summary: o.summary ?? 'a fixture request', parentRequestId: null,
    consulted: [], expectedPaths: [], cites, journalHighest: null, actor: 'overlord', actorId: OVERLORD_ID, at: o.at ?? NOW - 10_000,
  };
  return tx(rig.db, () => {
    const p = planRequestInsertInTx(rig.db, input);
    if (!p.ok) throw new Error(`open refused: ${p.why} ${p.detail}`);
    return applyRequestInsertInTx(rig.db, p.plan).row.id;
  });
}

/** One move through the plan and apply, in one `tx()`, as the store's own suite moves a row; a refusal throws. */
export function moveRequest(rig: Rig, id: number, move: RequestMove, over: Partial<RequestMoveInput> = {}): { row: RequestRow; move: RequestMoveRow } {
  const actor = over.actor ?? ACTOR_OF[move] ?? 'server';
  const reason: Partial<Record<RequestMove, RequestMoveReason>> = { 'needs-you': 'two-counters', decline: 'impossible', escalate: 'needs-start' };
  const input: RequestMoveInput = { id, move, actor, actorId: ACTOR_ID[actor], at: NOW - 5_000, expectRevision: null,
    reason: reason[move] ?? null, promiseAt: null, set: {}, ...over };
  return tx(rig.db, () => {
    const p = planRequestMoveInTx(rig.db, input);
    if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
    const a = applyRequestMoveInTx(rig.db, p.plan, null);
    return { row: a.row, move: a.move };
  });
}

/** A request routed to `owner` by the Overlord (open, then `route` with the owner and, if given, the done test). */
export function seedRouted(rig: Rig, o: OpenOptions & { owner?: string; doneTest?: DoneTest } = {}): number {
  const id = openRequest(rig, o);
  moveRequest(rig, id, 'route', { set: { owner: o.owner ?? 'prog-a', ...(o.doneTest === undefined ? {} : { doneTest: o.doneTest }) } });
  return id;
}
/** A routed request its owner has acknowledged: `in-progress`, with its first-news promise an hour on. */
export function seedInProgress(rig: Rig, o: OpenOptions & { owner?: string; by?: string } = {}): number {
  const id = seedRouted(rig, o);
  moveRequest(rig, id, 'acknowledge', { actorId: o.by ?? 'lane-a', promiseAt: NOW + REQUEST_NEXT_MOVE_MS });
  return id;
}
/** An in-progress request its owner blocked on `dependsOn` (`request:<id>` or `programme:<slug>`). */
export function seedBlocked(rig: Rig, id: number, dependsOn: string, by = 'lane-a'): void {
  moveRequest(rig, id, 'block', { actorId: by, set: { dependsOn } });
}

// ---------------------------------------------------------------------------------------------------------------- reading

export const rowOf = (rig: Rig, id: number): RequestRow => {
  const r = requestById(rig.db, id);
  if (r === 'absent') throw new Error(`request ${id} is absent`);
  return r;
};
export const movesOfRequest = (rig: Rig, id: number): readonly RequestMoveRow[] => movesOf(rig.db, id);
/** The sequence lines the `request` kind stamped for one request, oldest first. */
export const sequenceLinesOf = (rig: Rig, id: number): { seq: number; state: string; actor: string; actorKind: string }[] =>
  rig.db.prepare("SELECT seq, state, actor, actorKind FROM overlord_sequence WHERE kind = 'request' AND id = ? ORDER BY seq").all(String(id)) as
    { seq: number; state: string; actor: string; actorKind: string }[];
export const countOf = (rig: Rig, table: string, where = '1 = 1'): number =>
  Number((rig.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number | bigint }).n);
export const countersOf = (rig: Rig, id: number): { at: number; owner: string; proposed: unknown; why: string }[] =>
  JSON.parse(rowOf(rig, id).counters) as { at: number; owner: string; proposed: unknown; why: string }[];

/** Every table's row count, so a test can name exactly the tables a door changed. */
export function tableCounts(rig: Rig): Record<string, number> {
  const names = (rig.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as
    { name: string }[]).map((r) => r.name);
  return Object.fromEntries(names.map((n) => [n, countOf(rig, n)]));
}
export function changedTables(before: Record<string, number>, after: Record<string, number>): string[] {
  return Object.keys(after).filter((k) => before[k] !== after[k]).sort();
}

/** What a refusal must leave untouched: the row, its moves, its sequence lines and every table's count. */
export function snapshot(rig: Rig, id: number): { row: RequestRow | 'absent'; moves: readonly RequestMoveRow[]; lines: unknown[]; counts: Record<string, number> } {
  return { row: requestById(rig.db, id), moves: movesOfRequest(rig, id), lines: sequenceLinesOf(rig, id), counts: tableCounts(rig) };
}

/** A key set of the answer, deep: no mark, band, verdict or decision field anywhere in it (RD12). */
const MARK_KEYS = ['mark', 'marks', 'band', 'verdict', 'decision', 'decisions', 'check', 'checks', 'flag', 'flags', 'p'];
export function markKeysIn(v: unknown, found: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) markKeysIn(x, found);
  else if (typeof v === 'object' && v !== null) {
    for (const [k, x] of Object.entries(v)) { if (MARK_KEYS.includes(k)) found.push(k); markKeysIn(x, found); }
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------------------- the gate suite

/** What a door's gate suite needs: a request that passes the gate, a body that passes it, a body its decider refuses and the
 *  detail it refuses with. */
export interface GateCase {
  door: Door;
  /** Seeds what a good call acts on (a routed or an in-progress request owned by prog-a, led by lane-a) and answers its id. */
  seed: (rig: Rig) => number;
  good: (rig: Rig, id: number) => Record<string, unknown>;
  bad: Record<string, unknown>;
  badDetail: string;
}

/** Figure 1's order, gate by gate (plan RD1), for one door: the box token, the capability word, not configured, the id and the
 *  caller's pair, the body's shape, attribution and then the owner. A refusal at any step writes nothing. */
export function gateSuite(c: GateCase): void {
  describe(`${c.door}: the gate's order (Figure 1)`, () => {
    useRigs();
    const seeded = async (o: RigOptions = {}): Promise<{ rig: Rig; id: number }> => {
      const rig = await makeRig(o);
      openProgrammes(rig);
      return { rig, id: c.seed(rig) };
    };

    it('refuses 401 with no token and with a wrong one, whatever the body says, before the capability word', async () => {
      const { rig, id } = await seeded({ caps: 'none' });
      const before = snapshot(rig, id);
      for (const headers of [{}, { [MAIL_TOKEN_HEADER]: 'e'.repeat(64) }] as Record<string, string>[]) {
        const res = await call(rig, c.door, id, { nonsense: true }, { headers });
        expect(res.statusCode).toBe(401);
        expect(answerOf(res)).toMatchObject({ ok: false, error: 'unauthenticated' });
      }
      expect(snapshot(rig, id)).toEqual(before);
      expect(rig.attributed).toEqual([]);
    });

    it('refuses 501 capability-missing naming the word before the body is read, with a junk body, a junk id and no coordination store', async () => {
      const { rig, id } = await seeded({ caps: 'none', coord: false });
      for (const [url, payload] of [
        [id, { nonsense: true }], [id, '"junk"'], [id, '[1,2,3]'], [id, { ...as(), ...c.good(rig, id) }], ['not-an-id', { junk: 1 }],
      ] as [number | string, unknown][]) {
        const res = await rig.app.inject({ method: 'POST', url: doorUrl(c.door, url), headers: { ...TOKEN_HEADERS, 'content-type': 'application/json' },
          payload: typeof payload === 'string' ? payload : JSON.stringify(payload) });
        expect(res.statusCode, String(url)).toBe(501);
        const a = answerOf(res);
        expect(a).toMatchObject({ ok: false, error: 'capability-missing', capability: REQUEST_DOORS_CAP });
        expect(a.detail).toContain(REQUEST_DOORS_CAP);
      }
      expect(rig.attributed).toEqual([]);
    });

    it('refuses 501 not-configured when the capability is present and the store is not', async () => {
      const { rig } = await seeded({ coord: false });
      const res = await call(rig, c.door, 1, c.good(rig, 1));
      expect(res.statusCode).toBe(501);
      expect(answerOf(res)).toMatchObject({ ok: false, error: 'not-configured' });
      expect(rig.attributed).toEqual([]);
    });

    it.each(['abc', '0', '01', '-3', '1.5', '99999999999999999999'])('refuses a path id of %s 400 bad-request, and asks no attribution', async (bad) => {
      const { rig, id } = await seeded();
      const res = await call(rig, c.door, bad, c.good(rig, id));
      expect(res.statusCode).toBe(400);
      expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-request' });
      expect(rig.attributed).toEqual([]);
    });

    it.each([
      ['no pair', {}], ['a blank byId', { byId: '', byUuid: 'u-lane-a' }], ['a blank byUuid', { byId: 'lane-a', byUuid: '' }],
      ['a numeric byId', { byId: 7, byUuid: 'u-lane-a' }],
    ])('refuses %s 400 bad-request before attribution is asked', async (_name, pair) => {
      const { rig, id } = await seeded();
      const res = await rig.app.inject({ method: 'POST', url: doorUrl(c.door, id), headers: TOKEN_HEADERS, payload: { ...c.good(rig, id), ...pair } as never });
      expect(res.statusCode).toBe(400);
      expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-request' });
      expect(rig.attributed).toEqual([]);
    });

    it('refuses a body its decider rejects with the decider\'s word and detail, before attribution, writing nothing', async () => {
      const { rig, id } = await seeded();
      const before = snapshot(rig, id);
      const res = await call(rig, c.door, id, c.bad);
      expect([400, 413]).toContain(res.statusCode);
      expect(answerOf(res)).toMatchObject({ ok: false, detail: c.badDetail });
      expect(rig.attributed).toEqual([]);
      expect(snapshot(rig, id)).toEqual(before);
    });

    it('refuses a pair attribution does not know 403 unknown-sender, and a stale uuid 403 stale-uuid, writing nothing', async () => {
      const { rig, id } = await seeded();
      const before = snapshot(rig, id);
      const stranger = await call(rig, c.door, id, c.good(rig, id), { as: 'lane-z' });
      expect(stranger.statusCode).toBe(403);
      expect(answerOf(stranger)).toMatchObject({ ok: false, error: 'unknown-sender' });
      const stale = await rig.app.inject({ method: 'POST', url: doorUrl(c.door, id), headers: TOKEN_HEADERS,
        payload: { ...c.good(rig, id), byId: 'lane-a', byUuid: 'u-someone-else' } as never });
      expect(stale.statusCode).toBe(403);
      expect(answerOf(stale)).toMatchObject({ ok: false, error: 'stale-uuid' });
      expect(snapshot(rig, id)).toEqual(before);
    });

    it('judges the body before attribution, and attribution before ownership', async () => {
      const { rig, id } = await seeded();
      const bothBad = await call(rig, c.door, id, c.bad, { as: 'lane-z' });
      expect(answerOf(bothBad).detail).toBe(c.badDetail);
      expect(rig.attributed).toEqual([]);
      // Another programme's coordinator with a stale uuid is told by attribution, not by the owner rule.
      const foreign = await rig.app.inject({ method: 'POST', url: doorUrl(c.door, id), headers: TOKEN_HEADERS,
        payload: { ...c.good(rig, id), byId: 'lane-b', byUuid: 'u-stale' } as never });
      expect(answerOf(foreign)).toMatchObject({ error: 'stale-uuid' });
    });
  });
}
