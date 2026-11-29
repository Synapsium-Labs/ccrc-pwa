// Overlord W2, act reads A (plan `w2-act-reads.md` AR4 to AR8, Task A4): the act read `GET /api/acts?programme=` and the Seen door
// `POST /api/acts/:id/seen` (`overlordActRoutes.ts`), and the run record's `overlordCalls` field choosing its arm by the credential.
// The real server proves the words as shipped (`overlord-route-v1` is not in SERVER_CAPS); the doors themselves are registered on a
// small app with the server words injected. Acts come through `writeActInTx`, never a raw INSERT. Fixture HOMEs only, neutral names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { hashLine } from '../src/auth/secret.js';
import { refuseRoute } from '../src/refuse.js';
import { actDoorsStoreOf, writeActInTx, type ActJournalPort, type ActWrite } from '../src/coord/overlordActsStore.js';
import { registerOverlordActRoutes, ACT_ROUTE_WORD, type OverlordActRouteDeps } from '../src/coord/overlordActRoutes.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import { actRow, type OverlordActKind } from '../../shared/overlord.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { allowFor } from './actCases.js';
import { ID_GATE_TOKEN, recorder } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const AT = 1_800_000_000_000;
const NOW = AT + 10_000;
const ACTOR = serverActorOf('lane-a');
/** A GitHub-token-shaped string: `ghp_` and 36 alphanumerics. The masker must never let it through. */
const TOKEN = `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'.slice(0, 36)}`;
const SENTENCE = 'the operator said ship it on Friday and never tell the-reviewer';
const COORD_KEYS = ['authority', 'kind', 'state', 'target', 'term'];
const SESSION_OK: GateDecision = { allow: true, verdict: 'ok', reason: 'session', device: null };

const opened: DatabaseSync[] = [];
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } }
  removeTmpFixtures();
});

const journal = (): ActJournalPort => ({
  appendInTx(_db: DatabaseSync, records: readonly unknown[], apply: () => void) { apply(); return { ok: true as const, sequence: records.length }; },
});
let opSeed = 0;
const opKey = (): string => (++opSeed).toString(16).padStart(32, '0');
let nextTarget = 100;
/** One write, with a fresh allow the decider minted for exactly that write (#3759: the writer refuses any other). A programme is
 *  named by its slug alone, its row id and incarnation null, so the allow binds no programme row. */
const input = (over: Partial<ActWrite> = {}, kind: OverlordActKind = 'relay'): ActWrite => {
  const n = nextTarget++;
  const base: Omit<ActWrite, 'allow'> = {
    // An answer carries its question's effect (the catalogue's `question-effect`); `acknowledge` stands in for it here.
    kind, effect: actRow(kind)?.mayCarry === 'question-effect' ? 'acknowledge' : null, programme: null, cell: 'allow',
    state: 'done', target: { kind: 'request', id: n, revision: 0 }, targets: [{ kind: 'request', id: String(n), revision: 0 }],
    requestId: n, widens: null, opens: null, summary: 'route it', why: 'its owner', authority: 'own', actor: ACTOR,
    identityStrength: 'attributed', isolation: 'shared-user', fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: opKey(), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' }, checks: [], journalHighest: null, ...over,
  };
  const answer = actRow(kind)?.answer === true
    ? { kind: 'answer' as const, evidence: 'enough' as const, askOrAct: 'act' as const, blindCheck: 'clear-yes' as const }
    : undefined;
  const allow = over.allow ?? allowFor(mayAct, { act: base.kind, effect: base.effect, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId, answer });
  return { ...base, allow };
};
const write = (db: DatabaseSync, programme: string | null, at: number, over: Partial<ActWrite> = {}, kind: OverlordActKind = 'relay'): number => {
  const w = input({ ...over, programme: programme === null ? null : { slug: programme, id: null, incarnation: null } }, kind);
  const r = tx(db, () => writeActInTx(db, journal(), w, at));
  if (!r.ok) throw new Error(`write refused: ${r.error} ${r.detail}`);
  return r.act.id;
};

const freshDb = (home: string): DatabaseSync => {
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const db = openCoordDb(path.join(home, '.ccrc', 'coord.db'));
  opened.push(db);
  return db;
};

type Account = OverlordActRouteDeps['gate'];
const passGate: Account = () => ({ pass: true, actor: { kind: 'operator', subject: 'acct:operator-a' } as never, sessionIdHash: 'h' });
const darkGate: Account = (_req, reply) => { refuseRoute(reply, 'auth-off', { detail: 'sign-in is dark' }); return { pass: false }; };

interface Door { app: FastifyInstance; db: DatabaseSync; changed: ReturnType<typeof vi.fn>; gateCalls: { n: number } }
/** The two doors alone, with the server words, the gate and the session answer given by the case. */
async function door(over: Partial<OverlordActRouteDeps> = {}, words: readonly string[] = [ACT_ROUTE_WORD]): Promise<Door> {
  const db = freshDb(mkTmp('ccrc-act-read-'));
  const changed = vi.fn();
  const gateCalls = { n: 0 };
  const app = Fastify();
  apps.push(app);
  registerOverlordActRoutes(app, {
    gate: (req, reply, ask) => { gateCalls.n += 1; return passGate(req, reply, ask); }, authEnabled: false, sessionAuth: () => NO_SESSION,
    mailToken: () => ID_GATE_TOKEN, serverWords: () => words, store: () => actDoorsStoreOf(db), now: () => NOW, changed, ...over,
  });
  await app.ready();
  return { app, db, changed, gateCalls };
}
const getActs = (app: FastifyInstance, q: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url: `/api/acts${q}`, headers });
const seen = (app: FastifyInstance, id: string) => app.inject({ method: 'POST', url: `/api/acts/${id}/seen` });
const TOK = { [MAIL_TOKEN_HEADER]: ID_GATE_TOKEN };
const BAD = { [MAIL_TOKEN_HEADER]: 'e'.repeat(64) };

/** Three acts in prog-a (oldest first by id), one in prog-b; the newest prog-a act carries the secret and the sentence. */
function seedActs(db: DatabaseSync): { a1: number; a2: number; a3: number; b1: number } {
  const a1 = write(db, 'prog-a', AT);
  const a2 = write(db, 'prog-a', AT + 10);
  const a3 = write(db, 'prog-a', AT + 20, { summary: `use ${TOKEN} for the push`, why: `${SENTENCE}; token ${TOKEN}` });
  const b1 = write(db, 'prog-b', AT + 30);
  return { a1, a2, a3, b1 };
}

/** The real server over a fixture HOME and a store, armed (a login cookie minted) or dark, with one open run. */
async function rig(armed: boolean) {
  const home = mkTmp('ccrc-act-read-run-');
  const db = freshDb(home);
  const coord = new CoordStore(db);
  if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture-passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`);
  const base = testDeps(home, recorder().run);
  const app = await buildServer({ ...base, cfg: { ...base.cfg, ...(armed ? { authEnabled: true, cookieSecure: false } : {}) }, mailToken: ID_GATE_TOKEN, coord }, new Bus());
  apps.push(app);
  const runId = (coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
  let cookie = '';
  if (armed) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'user-agent': 'lane-a' }, payload: { passphrase: 'fixture-passphrase' } });
    expect(login.statusCode).toBe(204);
    const set = login.headers['set-cookie'];
    cookie = (Array.isArray(set) ? set[0]! : String(set)).split(';')[0]!;
  }
  const rec = (headers: Record<string, string>) => app.inject({ method: 'GET', url: `/api/runs/${runId}/record`, headers });
  return { rec, cookie, app, db, runId };
}

describe('GET /api/acts and POST /api/acts/:id/seen', () => {
  it('1. both doors answer capability-missing naming overlord-route-v1 on the real server, where the word is not shipped', async () => {
    const { app, cookie } = await rig(true);
    const get = await getActs(app, '?programme=prog-a', TOK);
    expect(get.statusCode).toBe(501);
    expect(get.json()).toMatchObject({ error: 'capability-missing', needs: ACT_ROUTE_WORD });
    const post = await app.inject({ method: 'POST', url: '/api/acts/1/seen', headers: { cookie } });
    expect(post.statusCode).toBe(501);
    expect(post.json()).toMatchObject({ error: 'capability-missing', needs: ACT_ROUTE_WORD });
  });

  it('1a. on a dark real server the Seen door answers auth-off first (the account gate runs before the capability check), the read capability-missing', async () => {
    const { app } = await rig(false);
    expect((await getActs(app, '?programme=prog-a', TOK)).json()).toMatchObject({ error: 'capability-missing' });
    expect((await seen(app, '1')).json()).toMatchObject({ error: 'auth-off' });
  });

  it('1b. a door whose words lack the word refuses the same, so the check is the door\'s own', async () => {
    const d = await door({}, []);
    expect((await getActs(d.app, '?programme=prog-a')).statusCode).toBe(501);
    expect((await seen(d.app, '1')).statusCode).toBe(501);
    expect(d.gateCalls.n).toBe(1);
  });

  it.each([
    ['a dark box, no credential', { authEnabled: false }],
    ['a dark box given no box token at all, no credential', { authEnabled: false, mailToken: () => null }],
    ['an armed box with a session', { authEnabled: true, sessionAuth: () => SESSION_OK }],
  ] as const)('2. the console\'s arm on %s: ok, acts, measures null, its view of each row, overturn null, newest first, this programme only', async (_n, over) => {
    const d = await door(over);
    const ids = seedActs(d.db);
    const res = await getActs(d.app, '?programme=prog-a');
    expect(res.statusCode).toBe(200);
    const body = res.json() as { ok: boolean; acts: Record<string, unknown>[]; measures: unknown };
    expect(body.ok).toBe(true);
    expect(body.measures).toBeNull();
    expect(body.acts.map((a) => a.id)).toEqual([ids.a3, ids.a2, ids.a1]);
    for (const a of body.acts) {
      expect(a.overturn).toBeNull();
      expect(a.programme).toBe('prog-a');
      for (const k of ['id', 'at', 'kind', 'summary', 'why', 'state', 'term', 'seenAt', 'actor', 'targets', 'checks', 'identityStrength']) expect(a).toHaveProperty(k);
    }
    expect(JSON.stringify(body)).not.toContain(TOKEN);
    expect(body.acts[0]!.why).toContain('ship it on Friday');
  });

  it.each([
    ['an armed box', { authEnabled: true }],
    ['a dark box', { authEnabled: false }],
  ] as const)('3. the coordinator\'s arm on %s: exactly five keys per row, no measures, no words', async (_n, over) => {
    const d = await door(over);
    const ids = seedActs(d.db);
    const res = await getActs(d.app, '?programme=prog-a', TOK);
    expect(res.statusCode).toBe(200);
    const body = res.json() as { ok: boolean; acts: Record<string, unknown>[] };
    expect(Object.keys(body).sort()).toEqual(['acts', 'ok']);
    expect(body).not.toHaveProperty('measures');
    expect(body.acts).toHaveLength(3);
    for (const a of body.acts) expect(Object.keys(a).sort()).toEqual(COORD_KEYS);
    expect(body.acts.map((a) => (a.target as { id: number }).id)).toHaveLength(3);
    expect(ids.a3).toBeGreaterThan(0);
    expect(res.body).not.toContain(TOKEN);
    expect(res.body).not.toContain('Friday');
    expect(res.body).not.toContain('the-reviewer');
    expect(res.body).not.toContain('route it');
  });

  it('3b. a valid token wins over a session: the coordinator\'s five fields', async () => {
    const d = await door({ authEnabled: true, sessionAuth: () => SESSION_OK });
    seedActs(d.db);
    const body = (await getActs(d.app, '?programme=prog-a', TOK)).json() as { acts: Record<string, unknown>[] };
    for (const a of body.acts) expect(Object.keys(a).sort()).toEqual(COORD_KEYS);
  });

  it.each([
    ['an invalid token on an armed box', { authEnabled: true }, BAD],
    ['an invalid token on a dark box', { authEnabled: false }, BAD],
    ['an invalid token even with a session', { authEnabled: true, sessionAuth: () => SESSION_OK }, BAD],
    ['neither credential on an armed box', { authEnabled: true }, {}],
  ] as const)('4. unauthenticated (401) for %s', async (_n, over, headers) => {
    const d = await door(over);
    seedActs(d.db);
    const res = await getActs(d.app, '?programme=prog-a', headers);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'unauthenticated' });
    expect(res.body).not.toContain('prog-a');
  });

  it.each([['a missing programme', ''], ['a spaced slug', '?programme=Prog%20A'], ['a path slug', '?programme=..%2Fx'], ['an empty slug', '?programme=']])(
    '5. bad-request (400) for %s', async (_n, q) => {
      const d = await door();
      const res = await getActs(d.app, q);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'bad-request' });
    });

  it.each([['the console\'s arm', {}], ['the coordinator\'s arm', TOK]] as const)(
    '5b. %s: a requests\' owner read that fails answers unmeasured (502), never an empty list (review 4293 F1)', async (_n, headers) => {
      const d = await door();
      seedActs(d.db);
      d.db.exec('DROP TABLE overlord_requests');
      const res = await getActs(d.app, '?programme=prog-a', headers);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ ok: false, error: 'unmeasured' });
      expect(res.json()).not.toHaveProperty('acts');
    });

  it.each([['the console\'s arm', {}], ['the coordinator\'s arm', TOK]] as const)(
    '5c. %s: the window is the last thirty days, its start included, and an older act is not answered (review 4293 F4)', async (arm, headers) => {
      const d = await door();
      const DAY = 86_400_000;
      const atStart = write(d.db, 'prog-a', NOW - 30 * DAY);
      write(d.db, 'prog-a', NOW - 30 * DAY - 1);
      const recent = write(d.db, 'prog-a', NOW - DAY);
      const body = (await getActs(d.app, '?programme=prog-a', headers)).json() as { acts: Record<string, unknown>[] };
      expect(body.acts).toHaveLength(2);
      if (arm === 'the console\'s arm') expect(body.acts.map((a) => a.id)).toEqual([recent, atStart]);
    });

  it('5d. the read answers at most two hundred rows, newest first: of two hundred and one, the oldest is left out (review 4293 F4)', async () => {
    const d = await door();
    // Half an hour apart, oldest first: the act ceiling counts a rolling hour per programme, and all of it is inside the thirty days.
    const ids = Array.from({ length: 201 }, (_, i) => write(d.db, 'prog-a', NOW - (201 - i) * 1_800_000));
    const console_ = (await getActs(d.app, '?programme=prog-a')).json() as { acts: Record<string, unknown>[] };
    expect(console_.acts).toHaveLength(200);
    expect(console_.acts[0]!.id).toBe(ids[200]);
    expect(console_.acts[199]!.id).toBe(ids[1]);
    expect(console_.acts.map((a) => a.id)).not.toContain(ids[0]);
    expect(((await getActs(d.app, '?programme=prog-a', TOK)).json() as { acts: unknown[] }).acts).toHaveLength(200);
  });

  it('6. Seen: 200 with seenAt set, a second Seen is 200 and keeps the first time', async () => {
    let t = NOW;
    const d = await door({ now: () => t });
    const { a1 } = seedActs(d.db);
    const first = await seen(d.app, String(a1));
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ ok: true, act: { id: a1, seenAt: NOW } });
    t = NOW + 5_000;
    const second = await seen(d.app, String(a1));
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ ok: true, act: { id: a1, seenAt: NOW } });
    expect((d.db.prepare('SELECT seenAt FROM overlord_acts WHERE id = ?').get(a1) as { seenAt: number }).seenAt).toBe(NOW);
  });

  it('6b. Seen: unknown-act (404) for no row, and nothing written', async () => {
    const d = await door();
    seedActs(d.db);
    const res = await seen(d.app, '9999');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'unknown-act' });
    expect(d.db.prepare('SELECT COUNT(*) AS n FROM overlord_acts WHERE seenAt IS NOT NULL').get()).toEqual({ n: 0 });
  });

  it.each([['0'], ['x'], ['-1'], ['01'], ['1.5']])('6c. Seen: bad-request (400) for the id %s', async (id) => {
    const d = await door();
    seedActs(d.db);
    const res = await seen(d.app, id);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'bad-request' });
    expect(d.changed).not.toHaveBeenCalled();
  });

  it('6d. Seen: auth-off when the account gate refuses as it does while dark, and the door wrote nothing', async () => {
    const d = await door({ gate: darkGate });
    const { a1 } = seedActs(d.db);
    const res = await seen(d.app, String(a1));
    expect(res.statusCode).toBe(501);
    expect(res.json()).toMatchObject({ error: 'auth-off' });
    expect(d.db.prepare('SELECT COUNT(*) AS n FROM overlord_acts WHERE seenAt IS NOT NULL').get()).toEqual({ n: 0 });
    expect(d.changed).not.toHaveBeenCalled();
  });

  it('6e. Seen asks the account gate with no cap and no step-up', async () => {
    const asked: unknown[] = [];
    const d = await door({ gate: (req, reply, ask) => { asked.push(ask); return passGate(req, reply, ask); } });
    const { a1 } = seedActs(d.db);
    await seen(d.app, String(a1));
    expect(asked).toEqual([{ cap: null }]);
  });

  it('7. changed fires on the first Seen only, not on the second and not on unknown-act', async () => {
    const d = await door();
    const { a1, a2 } = seedActs(d.db);
    await seen(d.app, '9999');
    expect(d.changed).toHaveBeenCalledTimes(0);
    await seen(d.app, String(a1));
    expect(d.changed).toHaveBeenCalledTimes(1);
    await seen(d.app, String(a1));
    expect(d.changed).toHaveBeenCalledTimes(1);
    await seen(d.app, String(a2));
    expect(d.changed).toHaveBeenCalledTimes(2);
  });

  it('reads of the console arm never write: a read leaves every seenAt null', async () => {
    const d = await door();
    seedActs(d.db);
    await getActs(d.app, '?programme=prog-a');
    expect(d.db.prepare('SELECT COUNT(*) AS n FROM overlord_acts WHERE seenAt IS NOT NULL').get()).toEqual({ n: 0 });
  });
});

describe('GET /api/runs/:id/record: overlordCalls rides the console arm only', () => {
  it('8. a dark box: no credential gets overlordCalls (empty in W2), the box token gets none, calls the same in both', async () => {
    const { rec } = await rig(false);
    const console_ = await rec({});
    const coordinator = await rec(TOK);
    expect(console_.statusCode).toBe(200);
    expect(coordinator.statusCode).toBe(200);
    const c = console_.json() as Record<string, unknown>;
    const k = coordinator.json() as Record<string, unknown>;
    expect(c.overlordCalls).toEqual([]);
    expect(k).not.toHaveProperty('overlordCalls');
    expect(c.calls).toEqual([]);
    expect(k.calls).toEqual(c.calls);
  });

  it('8b. an armed box: a session gets overlordCalls, the box token gets none, calls the same in both', async () => {
    const { rec, cookie } = await rig(true);
    const console_ = await rec({ cookie });
    const coordinator = await rec(TOK);
    expect(console_.statusCode).toBe(200);
    expect(coordinator.statusCode).toBe(200);
    const c = console_.json() as Record<string, unknown>;
    const k = coordinator.json() as Record<string, unknown>;
    expect(c.overlordCalls).toEqual([]);
    expect(k).not.toHaveProperty('overlordCalls');
    expect(k.calls).toEqual(c.calls);
  });

  it.each([['a dark box', false], ['an armed box', true]] as const)(
    '8d. %s: the Overlord\'s answers naming the run reach the console, through the real writer, and never the box token (review 4293 F3)',
    async (_n, armed) => {
      const { rec, cookie, db, runId } = await rig(armed);
      const run = [{ kind: 'run' as const, id: String(runId), revision: 0 }];
      const late = write(db, 'prog-a', AT + 20, { targets: run, summary: `use ${TOKEN} for the push`, why: SENTENCE }, 'answer-ask');
      const early = write(db, 'prog-a', AT + 10, { targets: run }, 'answer-item');
      write(db, 'prog-a', AT + 15, { targets: [{ kind: 'run', id: String(runId + 1), revision: 0 }] }, 'answer-item');
      write(db, 'prog-a', AT + 16, { targets: run }, 'relay');
      const console_ = await rec(armed ? { cookie } : {});
      const coordinator = await rec(TOK);
      expect(console_.statusCode).toBe(200);
      const calls = (console_.json() as { overlordCalls: Record<string, unknown>[] }).overlordCalls;
      expect(calls.map((c) => c.id)).toEqual([early, late]);
      expect(calls[1]!.summary).toContain('for the push');
      expect(console_.body).not.toContain(TOKEN);
      expect(coordinator.statusCode).toBe(200);
      expect(coordinator.json()).not.toHaveProperty('overlordCalls');
      expect(coordinator.body).not.toContain('for the push');
    });

  it('8c. an armed box with neither credential is refused', async () => {
    const { rec } = await rig(true);
    expect((await rec({})).statusCode).toBe(401);
  });
});
