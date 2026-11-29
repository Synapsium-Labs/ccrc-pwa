// Overlord W2, request ids B (plan w2-request-ids.md RI12, RI13, section 5 Figure 3, Task B3): what `GET /api/mail/:id` and
// `GET /api/mail/inbox` answer for MAIL FROM THE OVERLORD that names a request: the recipient's pane (box token and its
// attributed pair) or a signed-in console is served the envelope with the quote (`attested`) beside it, rendered at fetch
// from the private store; every other caller is refused with its own word. A real server over a fixture HOME, a real
// coordination store and a real private store, neutral names only (`lane-a-project-a`, synthetic list names `zz-alpha`).
//
// THE HEADLINES: the quote's four answers are never folded and an off-the-record message's text appears nowhere; a name on
// the private list withholds its attested line (the request owner's own names are subtracted); the quote is never written
// into `mail` or `mail_deliveries`; and every route that reads an envelope also reads the quote (the census at the end).
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildServer, type Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { Bus } from '../src/bus.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import { CoordStore } from '../src/coord/store.js';
import { renderEnvelope, renderInboxEntry } from '../src/coord/envelope.js';
import { applyRequestInsertInTx, planRequestInsertInTx } from '../src/coord/overlordRequestStore.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { sha256Of } from '../src/operatorModel/messages.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const TOKEN = 'f'.repeat(64);
const UUID = 'a'.repeat(36);
const UUID_OTHER = 'b'.repeat(36);
const COORD = 'lane-a-project-a';
const OTHER = 'lane-a-project-b';
const OVERLORD_SESSION = 'lane-a-overlord';
const PASSPHRASE = 'a test passphrase for the mail fetch suite';
const ORIGIN = 'http://localhost:7788';
const FAST_PARAMS: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const ACTOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
  .operator(gateActorOf('Fixture browser', 'abcdef0123456789'));
const UNAUTH_DETAIL = 'no box token presented — GET /api/mail/:id grants no legacy tolerance';
const NOT_ADDRESSED = { ok: false, error: 'unknown-recipient', detail: 'this delivery is not addressed to the caller' };
const NO_PAIR = { ok: false, error: 'bad-kind', detail: 'fromId and fromUuid are required strings' };

let app: FastifyInstance | undefined;
const dbs: DatabaseSync[] = [];
afterEach(async () => {
  await app?.close(); app = undefined;
  for (const d of dbs.splice(0)) if (d.isOpen) d.close();
});
afterAll(() => removeTmpFixtures());

const seed = (home: string, id: string, uuid: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: '/w/project-a', uuid, started: '1' })) {
    writeFileSync(path.join(reg, `${id}.${k}`), v);
  }
};
const issuer = (): PrivacyIssuer => {
  let last = 0;
  return { kind: 'ready', issue: (hi) => { last = Math.max(hi ?? 0, last) + 1; return { ok: true, id: last }; } };
};

interface Rig {
  home: string; ccrcDir: string; coord: CoordStore; db: DatabaseSync; store: OperatorModelStore; app: FastifyInstance;
  /** The signed-in console's cookie header value, or '' on a box that never signed anyone in. */
  cookie: string; deps: Deps;
  stepUp: () => Promise<void>;
  putList: (rows: readonly { text: string; mode: 'part' | 'exact' }[]) => Promise<void>;
}

/** A server over a fixture HOME. `armed`: sign-in on, one login done (the cookie). `store: false`: no private store in the deps. */
async function rig(o: { armed?: boolean; store?: boolean } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-mail-fetch-overlord-');
  seed(home, COORD, UUID);
  seed(home, OTHER, UUID_OTHER);
  const ccrcDir = path.join(home, '.ccrc');
  mkdirSync(ccrcDir, { recursive: true });
  writeFileSync(path.join(ccrcDir, 'auth.scrypt'), `${await hashLine(PASSPHRASE, FAST_PARAMS, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(ccrcDir, 'coord.db')));
  dbs.push(coord.db);
  const db = openOperatorModelDb(defaultOperatorModelDbPath(home));
  dbs.push(db);
  const store = new OperatorModelStore(db, issuer());
  const base = testDeps(home);
  const deps: Deps = {
    ...base, mailToken: TOKEN, coord, ...(o.store === false ? {} : { operatorModel: store }),
    cfg: { ...base.cfg, ccrcDir, authEnabled: o.armed === true, cookieSecure: false, rpId: 'localhost', origin: ORIGIN },
  };
  const server = await buildServer(deps, new Bus());
  app = server;
  let cookie = '';
  if (o.armed === true) {
    const login = await server.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE },
      headers: { 'user-agent': 'a test phone', origin: ORIGIN } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    cookie = line.slice(0, line.indexOf(';'));
  }
  const stepUp = async (): Promise<void> => {
    const r = await server.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', payload: { passphrase: PASSPHRASE }, headers: { cookie, origin: ORIGIN } });
    expect(r.statusCode, r.body).toBeLessThan(300);
  };
  const putList = async (rows: readonly { text: string; mode: 'part' | 'exact' }[]): Promise<void> => {
    await stepUp();
    const r = await server.inject({ method: 'PUT', url: '/api/overlord/private-names',
      headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, payload: JSON.stringify({ rows }) });
    expect(r.statusCode, r.body).toBeLessThan(300);
  };
  return { home, ccrcDir, coord, db, store, app: server, cookie, deps, stepUp, putList };
}

/** The same HOME's stores under a DARK server (sign-in off), the first server closed. The cookie the armed one minted is
 *  still valid on disk, so a dark box can be shown a REAL session cookie. */
async function reboot(r: Rig): Promise<FastifyInstance> {
  await r.app.close();
  const deps: Deps = { ...r.deps, cfg: { ...r.deps.cfg, authEnabled: false } };
  if (!r.coord.db.isOpen) throw new Error('the first server closed the coordination store: reopen it here');
  app = await buildServer(deps, new Bus());
  return app;
}

/** One operator message recorded in the private store; returns its id. */
const say = (r: Rig, text: string, over: Partial<Parameters<OperatorModelStore['recordMessage']>[0]> = {}): number => {
  const w = r.store.recordMessage({ at: 1_000, sessionId: OVERLORD_SESSION, term: 1, actor: ACTOR, text, mark: true, composedKey: null,
    offRecord: false, ...over });
  if (!w.ok) throw new Error(`${w.error}: ${w.detail}`);
  return w.value.id;
};

/** One request citing `cites` (root), through the real store; `owner` is set the way a take sets it. */
const request = (r: Rig, cites: readonly { messageId: number; sha256: string }[], owner: string | null = null): number => {
  const id = tx(r.coord.db, () => {
    const p = planRequestInsertInTx(r.coord.db, { origin: 'operator', summary: 'a request', parentRequestId: null, consulted: [], expectedPaths: [],
      cites: cites.map((c) => ({ ...c, root: true })), journalHighest: null, actor: 'overlord', actorId: 'overlord-a', at: 1_500 });
    if (!p.ok) throw new Error(`insert refused: ${p.why}`);
    return applyRequestInsertInTx(r.coord.db, p.plan).row.id;
  });
  if (owner !== null) r.coord.db.prepare('UPDATE overlord_requests SET owner = ? WHERE id = ?').run(owner, id);
  return id;
};

/** A mail queued to `toId` from `fromId`, the way `insertSystemMailTx` queues one: the row, the delivery, the stored envelope. */
const queue = (r: Rig, fromId: string, requestId: number | null, kind: 'status' | 'finding' = 'status', toId = COORD, body = 'the relay body') => {
  const subject = 'a relayed request';
  const m = r.coord.insertMail({ fromId, fromUuid: fromId, toId, runId: null, kind, subject, body, artifacts: [], requestId });
  const d = r.coord.queueDelivery(m.id, toId, '', null, null);
  const envelope = renderEnvelope({ id: d.id, fromId, toId, runId: null, program: null, wave: null, waveOf: null, kind, subject, body, artifacts: [] });
  const stamped = r.coord.setDeliveryEnvelope(d.id, envelope);
  if (!stamped.ok) throw new Error(`unstampable: ${stamped.why}`);
  return { mailId: m.id, deliveryId: d.id, envelope };
};

const fetchMail = (a: FastifyInstance, id: number | string, o: { token?: boolean; cookie?: string; pair?: { fromId: string; fromUuid: string } } = {}) =>
  a.inject({ method: 'GET',
    url: `/api/mail/${id}${o.pair === undefined ? '' : `?fromId=${o.pair.fromId}&fromUuid=${o.pair.fromUuid}`}`,
    headers: { ...(o.token === false ? {} : { 'x-ccrc-mail-token': TOKEN }), ...(o.cookie ? { cookie: o.cookie } : {}), origin: ORIGIN } });
const inbox = (a: FastifyInstance, pair: { fromId: string; fromUuid: string }) =>
  a.inject({ method: 'GET', url: `/api/mail/inbox?fromId=${pair.fromId}&fromUuid=${pair.fromUuid}`, headers: { 'x-ccrc-mail-token': TOKEN } });
const PAIR = { fromId: COORD, fromUuid: UUID };
const rows = (r: Rig, table: 'mail' | 'mail_deliveries'): unknown[] => r.coord.db.prepare(`SELECT * FROM ${table} ORDER BY id`).all();

const RELAY_WORDS = 'move the quiet fix into the next wave';

describe('GET /api/mail/:id: who is served the Overlord\'s mail, and the quote beside it', () => {
  it('case 1: the recipient (box token and its attributed pair) gets 200 with the attested quote beside the envelope', async () => {
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({
      ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [{ messageId: mid, at: 1_000, text: RELAY_WORDS }] },
    });
    // The read left one ledger line, as the mail's recipient.
    expect(r.db.prepare("SELECT door, caller, scope FROM read_ledger WHERE door = 'mail-quote'").all())
      .toEqual([{ door: 'mail-quote', caller: 'recipient', scope: `message:${mid}` }]);
  });

  it('case 2: a signed-in console on an ARMED box is served too, with or without the token, and reads as the operator', async () => {
    const r = await rig({ armed: true });
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(r, 'overlord', rid);
    const want = { ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [{ messageId: mid, at: 1_000, text: RELAY_WORDS }] } };
    const noToken = await fetchMail(r.app, d.deliveryId, { token: false, cookie: r.cookie });
    expect(noToken.statusCode).toBe(200);
    expect(noToken.json()).toStrictEqual(want);
    const withToken = await fetchMail(r.app, d.deliveryId, { cookie: r.cookie });
    expect(withToken.statusCode).toBe(200);
    expect(withToken.json()).toStrictEqual(want);
    expect(r.db.prepare("SELECT caller FROM read_ledger WHERE door = 'mail-quote' ORDER BY id").all())
      .toEqual([{ caller: 'operator' }, { caller: 'operator' }]);
    // The recipient's pane is still served on the armed box, as the recipient.
    const pane = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(pane.statusCode).toBe(200);
    expect(pane.json()).toStrictEqual(want);
    // The console arm never widens ORDINARY mail: a cookie alone does not read it.
    const ordinary = queue(r, OTHER, null, 'finding');
    const cookieOnly = await fetchMail(r.app, ordinary.deliveryId, { token: false, cookie: r.cookie });
    expect(cookieOnly.statusCode).toBe(401);
    expect(cookieOnly.json()).toStrictEqual({ ok: false, error: 'unauthenticated', detail: UNAUTH_DETAIL });
  });

  it('case 3: sign-in DARK: no cookie and no token is 401, and so is a cookie with no token (a dark box has no console arm)', async () => {
    const armed = await rig({ armed: true });
    const mid = say(armed, RELAY_WORDS);
    const rid = request(armed, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(armed, 'overlord', rid);
    const dark = await reboot(armed);
    const want401 = { ok: false, error: 'unauthenticated', detail: UNAUTH_DETAIL };
    const bare = await fetchMail(dark, d.deliveryId, { token: false });
    expect(bare.statusCode).toBe(401);
    expect(bare.json()).toStrictEqual(want401);
    // A cookie the armed server really minted (still valid on disk), no token.
    const cookieOnly = await fetchMail(dark, d.deliveryId, { token: false, cookie: armed.cookie });
    expect(cookieOnly.statusCode).toBe(401);
    expect(cookieOnly.json()).toStrictEqual(want401);
    // A junk cookie, no token.
    const junk = await fetchMail(dark, d.deliveryId, { token: false, cookie: 'ccrc_session=not-a-session' });
    expect(junk.statusCode).toBe(401);
    expect(junk.json()).toStrictEqual(want401);
    // The cookie does not stand in for the pair either: token and cookie, no pair, is still the pair refusal.
    const cookieAndToken = await fetchMail(dark, d.deliveryId, { cookie: armed.cookie });
    expect(cookieAndToken.statusCode).toBe(400);
    expect(cookieAndToken.json()).toStrictEqual(NO_PAIR);
    // The pane still reads it on the dark box.
    const pane = await fetchMail(dark, d.deliveryId, { pair: PAIR });
    expect(pane.statusCode).toBe(200);
  });

  it('case 3b: the console arm reads sign-in itself: on a dark box a session check that answers session still serves no quote without the token', async () => {
    // Through `buildServer` a dark box never reports a session (its secret is unread), so the route's own `authEnabled` test is
    // defence in depth; this case registers the routes with a session check that always says yes, which only that test stops.
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const d = queue(r, 'overlord', request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]));
    const bare = Fastify();
    registerCoordRoutes(bare, { ...r.deps, cfg: { ...r.deps.cfg, authEnabled: false } }, new Bus(),
      () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }), { tmux: r.deps.tmux, queue: r.deps.queue, readAsk: async () => null });
    try {
      const res = await fetchMail(bare, d.deliveryId, { token: false });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toStrictEqual({ ok: false, error: 'unauthenticated', detail: UNAUTH_DETAIL });
    } finally { await bare.close(); }
  });

  it('case 4: another session\'s pair is unknown-recipient, no pair is bad-kind, a wrong uuid is the attribution\'s own refusal', async () => {
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(r, 'overlord', rid);
    const other = await fetchMail(r.app, d.deliveryId, { pair: { fromId: OTHER, fromUuid: UUID_OTHER } });
    expect(other.statusCode).toBe(404);
    expect(other.json()).toStrictEqual(NOT_ADDRESSED);
    expect(other.body).not.toContain(RELAY_WORDS);
    const noPair = await fetchMail(r.app, d.deliveryId);
    expect(noPair.statusCode).toBe(400);
    expect(noPair.json()).toStrictEqual(NO_PAIR);
    const onlyId = await fetchMail(r.app, d.deliveryId, { pair: { fromId: COORD, fromUuid: '' } });
    expect(onlyId.statusCode).toBeGreaterThanOrEqual(400);
    expect(onlyId.body).not.toContain(RELAY_WORDS);
    // A wrong uuid is whatever `requireAttribution` answers: the inbox's answer for the same wrong pair, which uses the same check.
    const wrong = await fetchMail(r.app, d.deliveryId, { pair: { fromId: COORD, fromUuid: 'c'.repeat(36) } });
    const sameCheck = await inbox(r.app, { fromId: COORD, fromUuid: 'c'.repeat(36) });
    expect(wrong.statusCode).toBeGreaterThanOrEqual(400);
    expect(wrong.statusCode).toBe(sameCheck.statusCode);
    expect(wrong.json()).toStrictEqual(sameCheck.json());
    expect((wrong.json() as { ok: boolean }).ok).toBe(false);
    expect(wrong.body).not.toContain(RELAY_WORDS);
    // Nothing was read from the private store by any refusal.
    expect(r.db.prepare("SELECT count(*) AS c FROM read_ledger WHERE door = 'mail-quote'").get()).toEqual({ c: 0 });
  });

  it('case 5: an older client\'s fetch of ORDINARY mail (no pair, the token) is served as it was: no attested key', async () => {
    const r = await rig();
    const d = queue(r, OTHER, null, 'finding');
    const res = await fetchMail(r.app, d.deliveryId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({ ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope });
    // Mail from a coordinator that names a request is not under the rule either: served as before, with no quote.
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const named = queue(r, OTHER, rid, 'finding');
    const res2 = await fetchMail(r.app, named.deliveryId);
    expect(res2.statusCode).toBe(200);
    expect(res2.json()).toStrictEqual({ ok: true, id: named.deliveryId, toId: COORD, state: 'queued', envelope: named.envelope });
    expect(res2.body).not.toContain(RELAY_WORDS);
  });
});

describe('the quote\'s lines: four answers, never folded', () => {
  it('case 6: a changed text, a cited id with no row, an off-the-record message and a good one each read as their own line', async () => {
    const r = await rig();
    const good = say(r, RELAY_WORDS);
    const OLD = 'the words as the request cited them';
    const NEW = 'the words after somebody changed the row';
    const changed = say(r, OLD);
    const OFF = 'words the operator sent off the record';
    const off = say(r, OFF, { offRecord: true });
    // The request cited the changed message at the old text's hash; the row then changed under it.
    r.db.prepare('UPDATE operator_messages SET text = ? WHERE id = ?').run(NEW, changed);
    const gone = 9_999;
    const rid = request(r, [
      { messageId: good, sha256: sha256Of(RELAY_WORDS) }, { messageId: changed, sha256: sha256Of(OLD) },
      { messageId: off, sha256: sha256Of(OFF) }, { messageId: gone, sha256: 'd'.repeat(64) },
    ]);
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({
      ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [
        { messageId: good, at: 1_000, text: RELAY_WORDS },
        { messageId: changed, noLongerOnRecord: true },
        { messageId: off, noLongerOnRecord: true },
        { messageId: gone, noLongerOnRecord: true },
      ] },
    });
    // The changed row's old and new text and the off-the-record text appear nowhere in the answer.
    for (const t of [OLD, NEW, OFF]) expect(res.body).not.toContain(t);
    // The inbox renders the same lines.
    const box = await inbox(r.app, PAIR);
    for (const t of [OLD, NEW, OFF]) expect(box.body).not.toContain(t);
  });

  it('case 6: a private store that cannot be read gives unmeasured lines, and the fetch still answers 200', async () => {
    const r = await rig();
    const a = say(r, RELAY_WORDS);
    const b = say(r, 'another sentence of the operator');
    const rid = request(r, [{ messageId: a, sha256: sha256Of(RELAY_WORDS) }, { messageId: b, sha256: sha256Of('another sentence of the operator') }]);
    const d = queue(r, 'overlord', rid);
    r.db.close();
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({
      ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [{ messageId: a, unmeasured: true }, { messageId: b, unmeasured: true }] },
    });
    expect(res.body).not.toContain(RELAY_WORDS);
    const box = await inbox(r.app, PAIR);
    expect(box.statusCode).toBe(200);
    expect(box.json()).toStrictEqual({
      ok: true, remaining: 0, abandoned: 0,
      deliveries: [{ deliveryId: d.deliveryId, text: renderInboxEntry(d.deliveryId, d.envelope),
        attested: { requestId: rid, lines: [{ messageId: a, unmeasured: true }, { messageId: b, unmeasured: true }] } }],
    });
  });

  it('case 6: a server with no private store at all reads every line as unmeasured, never absent', async () => {
    const r = await rig({ store: false });
    const mid = say(r, RELAY_WORDS);   // recorded in a store the server was not given
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({
      ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [{ messageId: mid, unmeasured: true }] },
    });
    expect(res.body).not.toContain(RELAY_WORDS);
  });

  it('a request that cites nothing has no lines, and mail from the Overlord naming no request carries no quote', async () => {
    const r = await rig();
    // A request that cites nothing is one a take of the Overlord's own made: planted as the store's row, with no citation row.
    const rid = 1;
    r.coord.db.prepare("INSERT INTO overlord_requests (id, origin, summary, state, openedAt) VALUES (?, 'overlord', 'a request', 'received', 1500)").run(rid);
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.json()).toStrictEqual({ ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [] } });
    const bare = queue(r, 'overlord', null);
    const res2 = await fetchMail(r.app, bare.deliveryId, { pair: PAIR });
    expect(res2.statusCode).toBe(200);
    expect(res2.json()).toStrictEqual({ ok: true, id: bare.deliveryId, toId: COORD, state: 'queued', envelope: bare.envelope });
  });
});

describe('the fetch-time name check', () => {
  const LIST = [{ text: 'zz-alpha', mode: 'part' as const }, { text: 'zq-bravo-x9', mode: 'exact' as const }];

  it('case 7: a line naming a private name is withheld (its id only, its text nowhere); the request owner\'s own name is rendered', async () => {
    const r = await rig({ armed: true });
    await r.putList(LIST);
    const NAMED = 'hand the zz-alpha plan to the next wave';
    const OTHER_NAME = 'and keep zq-bravo-x9 out of the notes';
    const CLEAN = 'a sentence with no listed name in it';
    const ids = { named: say(r, NAMED), other: say(r, OTHER_NAME), clean: say(r, CLEAN) };
    const cites = [{ messageId: ids.named, sha256: sha256Of(NAMED) }, { messageId: ids.other, sha256: sha256Of(OTHER_NAME) },
      { messageId: ids.clean, sha256: sha256Of(CLEAN) }];

    // A request owned by nobody: the listed names withhold their lines.
    const unowned = request(r, [cites[0]!, cites[2]!]);
    const d1 = queue(r, 'overlord', unowned);
    for (const via of [{ pair: PAIR }, { cookie: r.cookie, token: false }]) {
      const res = await fetchMail(r.app, d1.deliveryId, via);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toStrictEqual({ ok: true, id: d1.deliveryId, toId: COORD, state: 'queued', envelope: d1.envelope,
        attested: { requestId: unowned, lines: [{ messageId: ids.named, withheld: true }, { messageId: ids.clean, at: 1_000, text: CLEAN }] } });
      expect(res.body).not.toContain('zz-alpha');
    }

    // A request whose owner IS the name zz-alpha: its own name is rendered, another listed name still withholds.
    // (The root citation of a message is one request's, so the owned request cites the other messages.)
    const NAMED2 = 'the zz-alpha plan again, in other words';
    const named2 = say(r, NAMED2);
    const owned = request(r, [{ messageId: named2, sha256: sha256Of(NAMED2) }, cites[1]!], 'zz-alpha');
    const d2 = queue(r, 'overlord', owned);
    const res2 = await fetchMail(r.app, d2.deliveryId, { pair: PAIR });
    expect(res2.statusCode).toBe(200);
    expect(res2.json()).toStrictEqual({ ok: true, id: d2.deliveryId, toId: COORD, state: 'queued', envelope: d2.envelope,
      attested: { requestId: owned, lines: [{ messageId: ids.other, withheld: true }, { messageId: named2, at: 1_000, text: NAMED2 }] } });
    expect(res2.body).not.toContain('zq-bravo-x9');

    // The inbox applies the same check. Each relay reserves its quote's ceiling, so each is a page of its own (review 4319 F1):
    // the first page, then the second once the first entry is acked.
    const box = await inbox(r.app, PAIR);
    expect(box.statusCode).toBe(200);
    expect(box.body).not.toContain('zz-alpha');
    const entries = (box.json() as { deliveries: { deliveryId: number; attested?: unknown }[] }).deliveries;
    expect(entries.map((e) => e.deliveryId)).toEqual([d1.deliveryId]);
    expect(entries[0]!.attested).toStrictEqual(
      { requestId: unowned, lines: [{ messageId: ids.named, withheld: true }, { messageId: ids.clean, at: 1_000, text: CLEAN }] });
    const ack = await r.app.inject({ method: 'POST', url: `/api/mail/${d1.deliveryId}/ack`,
      headers: { 'x-ccrc-mail-token': TOKEN, 'content-type': 'application/json' }, payload: JSON.stringify(PAIR) });
    expect(ack.statusCode, ack.body).toBe(200);
    const box2 = await inbox(r.app, PAIR);
    expect(box2.body).not.toContain('zq-bravo-x9');
    const entries2 = (box2.json() as { deliveries: { deliveryId: number; attested?: unknown }[] }).deliveries;
    expect(entries2.map((e) => e.deliveryId)).toEqual([d2.deliveryId]);
    expect(entries2[0]!.attested).toStrictEqual(
      { requestId: owned, lines: [{ messageId: ids.other, withheld: true }, { messageId: named2, at: 1_000, text: NAMED2 }] });
  });

  it('case 7: with no list uploaded every line renders (the only answer that skips the check)', async () => {
    const r = await rig();
    const NAMED = 'hand the zz-alpha plan to the next wave';
    const mid = say(r, NAMED);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(NAMED) }]);
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.json()).toStrictEqual({ ok: true, id: d.deliveryId, toId: COORD, state: 'queued', envelope: d.envelope,
      attested: { requestId: rid, lines: [{ messageId: mid, at: 1_000, text: NAMED }] } });
  });
});

describe('GET /api/mail/inbox: the quote beside the entry', () => {
  it('case 8: the relay\'s entry carries attested beside text; an ordinary entry carries no attested key', async () => {
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const relay = queue(r, 'overlord', rid);
    const ordinary = queue(r, OTHER, null, 'finding');
    const noRequest = queue(r, 'overlord', null);
    const res = await inbox(r.app, PAIR);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({
      ok: true, remaining: 0, abandoned: 0,
      deliveries: [
        { deliveryId: relay.deliveryId, text: renderInboxEntry(relay.deliveryId, relay.envelope),
          attested: { requestId: rid, lines: [{ messageId: mid, at: 1_000, text: RELAY_WORDS }] } },
        { deliveryId: ordinary.deliveryId, text: renderInboxEntry(ordinary.deliveryId, ordinary.envelope) },
        { deliveryId: noRequest.deliveryId, text: renderInboxEntry(noRequest.deliveryId, noRequest.envelope) },
      ],
    });
    for (const e of (res.json() as { deliveries: object[] }).deliveries.slice(1)) expect('attested' in e).toBe(false);
    // Nobody reads another session's mail: the other pair's inbox is empty and quotes nothing.
    const theirs = await inbox(r.app, { fromId: OTHER, fromUuid: UUID_OTHER });
    expect(theirs.statusCode).toBe(200);
    expect(theirs.json()).toStrictEqual({ ok: true, deliveries: [], remaining: 0, abandoned: 0 });
    expect(theirs.body).not.toContain(RELAY_WORDS);
  });
});

describe('GET /api/mail/inbox: the page is cut before anything is quoted (review 4319 F1)', () => {
  const quoteLines = (r: Rig) => r.db.prepare("SELECT scope, caller, outcome FROM read_ledger WHERE door = 'mail-quote' ORDER BY id").all();
  type Page = { deliveries: { deliveryId: number }[]; remaining: number };

  it('case 11: two pages of Overlord entries: the ledger lines are exactly the page\'s quoted messages, and the cut entry reads nothing', async () => {
    const r = await rig();
    const W1 = 'the first relayed words';
    const W2 = 'the second relayed words';
    const m1 = say(r, W1);
    const m2 = say(r, W2);
    const d1 = queue(r, 'overlord', request(r, [{ messageId: m1, sha256: sha256Of(W1) }]));
    const d2 = queue(r, 'overlord', request(r, [{ messageId: m2, sha256: sha256Of(W2) }]));
    const first = await inbox(r.app, PAIR);
    expect(first.statusCode).toBe(200);
    expect((first.json() as Page).deliveries.map((e) => e.deliveryId)).toEqual([d1.deliveryId]);
    expect((first.json() as Page).remaining).toBe(1);
    expect(first.body).not.toContain(W2);
    expect(quoteLines(r)).toEqual([{ scope: `message:${m1}`, caller: 'recipient', outcome: 'rows' }]);
    // The first entry acked, the second page is that entry alone, and only now is its message read.
    const ack = await r.app.inject({ method: 'POST', url: `/api/mail/${d1.deliveryId}/ack`,
      headers: { 'x-ccrc-mail-token': TOKEN, 'content-type': 'application/json' }, payload: JSON.stringify(PAIR) });
    expect(ack.statusCode, ack.body).toBe(200);
    const second = await inbox(r.app, PAIR);
    expect((second.json() as Page).deliveries.map((e) => e.deliveryId)).toEqual([d2.deliveryId]);
    expect((second.json() as Page).remaining).toBe(0);
    expect(quoteLines(r)).toEqual([
      { scope: `message:${m1}`, caller: 'recipient', outcome: 'rows' }, { scope: `message:${m2}`, caller: 'recipient', outcome: 'rows' }]);
  });

  it('case 12: a page whose budget the quote would pass: the Overlord entry waits for the next page, and its message is not read', async () => {
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const ordinary = queue(r, OTHER, null, 'finding', COORD, 'o'.repeat(5000));
    queue(r, 'overlord', request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]));
    const res = await inbox(r.app, PAIR);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({ ok: true, remaining: 1, abandoned: 0,
      deliveries: [{ deliveryId: ordinary.deliveryId, text: renderInboxEntry(ordinary.deliveryId, ordinary.envelope) }] });
    expect(quoteLines(r)).toEqual([]);
  });

  it('case 15: a coordinator\'s mail naming a request is listed with no quote: no attested key, its words nowhere, no ledger line (review 4343 F1)', async () => {
    const r = await rig();
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const named = queue(r, OTHER, rid, 'finding');
    const res = await inbox(r.app, PAIR);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toStrictEqual({ ok: true, remaining: 0, abandoned: 0,
      deliveries: [{ deliveryId: named.deliveryId, text: renderInboxEntry(named.deliveryId, named.envelope) }] });
    expect(res.body).not.toContain(RELAY_WORDS);
    expect(quoteLines(r)).toEqual([]);
  });

  it('case 16: the same mail fetched, by its recipient\'s pair and by a signed-in console, carries no quote and reads nothing (review 4343 F1)', async () => {
    const r = await rig({ armed: true });
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const named = queue(r, OTHER, rid, 'finding');
    const want = { ok: true, id: named.deliveryId, toId: COORD, state: 'queued', envelope: named.envelope };
    const byPair = await fetchMail(r.app, named.deliveryId, { pair: PAIR });
    expect(byPair.statusCode).toBe(200);
    expect(byPair.json()).toStrictEqual(want);
    const byConsole = await fetchMail(r.app, named.deliveryId, { cookie: r.cookie });
    expect(byConsole.statusCode).toBe(200);
    expect(byConsole.json()).toStrictEqual(want);
    expect(byPair.body + byConsole.body).not.toContain(RELAY_WORDS);
    expect(quoteLines(r)).toEqual([]);
  });
});

describe('the name check at the route, as the list reads at each fetch (review 4319 A6)', () => {
  it('case 13: the list changed between two fetches: a line it did not name renders, then is withheld once it does', async () => {
    const r = await rig({ armed: true });
    await r.putList([{ text: 'zz-alpha', mode: 'part' }]);
    const WORDS = 'ask qq-delta about the next wave';
    const mid = say(r, WORDS);
    const d = queue(r, 'overlord', request(r, [{ messageId: mid, sha256: sha256Of(WORDS) }]));
    const before = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect((before.json() as { attested: unknown }).attested).toStrictEqual({ requestId: expect.any(Number), lines: [{ messageId: mid, at: 1_000, text: WORDS }] });
    await r.putList([{ text: 'qq-delta', mode: 'part' }]);
    const after = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(after.statusCode).toBe(200);
    expect((after.json() as { attested: unknown }).attested).toStrictEqual({ requestId: expect.any(Number), lines: [{ messageId: mid, withheld: true }] });
    expect(after.body).not.toContain('qq-delta');
  });

  it('case 14: a list that cannot be read at fetch withholds every attested line, keeps the other lines, and the fetch still answers 200', async () => {
    const r = await rig({ armed: true });
    await r.putList([{ text: 'zz-alpha', mode: 'part' }]);
    const WORDS = 'a sentence with no listed name in it';
    const mid = say(r, WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(WORDS) }, { messageId: 9_999, sha256: sha256Of('gone') }]);
    const d = queue(r, 'overlord', rid);
    r.db.exec('ALTER TABLE private_name_list RENAME TO private_name_list_gone');
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { attested: unknown }).attested).toStrictEqual({ requestId: rid,
      lines: [{ messageId: mid, withheld: true }, { messageId: 9_999, noLongerOnRecord: true }] });
    expect(res.body).not.toContain(WORDS);
  });

  it('case 17: the owner programme\'s home project, looked up by the owner\'s slug, is one of its own names: a line naming it renders (review 4343 F5)', async () => {
    const r = await rig({ armed: true });
    await r.putList([{ text: 'qq-home', mode: 'part' }, { text: 'zz-alpha', mode: 'part' }]);
    r.coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES ('prog-a', 'P', 1, 'active', 'qq-home')").run();
    const HOME_WORDS = 'deploy to qq-home first';
    const OTHER_WORDS = 'then tell zz-alpha';
    const m1 = say(r, HOME_WORDS);
    const m2 = say(r, OTHER_WORDS);
    const rid = request(r, [{ messageId: m1, sha256: sha256Of(HOME_WORDS) }, { messageId: m2, sha256: sha256Of(OTHER_WORDS) }], 'prog-a');
    const d = queue(r, 'overlord', rid);
    const res = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { attested: unknown }).attested).toStrictEqual({ requestId: rid,
      lines: [{ messageId: m1, at: 1_000, text: HOME_WORDS }, { messageId: m2, withheld: true }] });
    expect(res.body).not.toContain(OTHER_WORDS);
  });
});

describe('the quote is rendered, never stored', () => {
  it('case 9: after fetches (recipient and console) and the inbox read, no column of mail or mail_deliveries holds the quoted text, and no row changed', async () => {
    const r = await rig({ armed: true });
    const mid = say(r, RELAY_WORDS);
    const rid = request(r, [{ messageId: mid, sha256: sha256Of(RELAY_WORDS) }]);
    const d = queue(r, 'overlord', rid);
    queue(r, OTHER, null, 'finding');
    const mailBefore = rows(r, 'mail');
    const deliveriesBefore = rows(r, 'mail_deliveries');
    expect(mailBefore.length).toBe(2);
    const a = await fetchMail(r.app, d.deliveryId, { pair: PAIR });
    const b = await fetchMail(r.app, d.deliveryId, { token: false, cookie: r.cookie });
    const c = await inbox(r.app, PAIR);
    for (const res of [a, b, c]) {
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain(RELAY_WORDS);   // the quote was served ...
    }
    expect(rows(r, 'mail')).toStrictEqual(mailBefore);               // ... and the stored rows are exactly as they were
    expect(rows(r, 'mail_deliveries')).toStrictEqual(deliveriesBefore);
    for (const table of ['mail', 'mail_deliveries'] as const) {
      for (const row of rows(r, table)) expect(JSON.stringify(row)).not.toContain(RELAY_WORDS);
    }
  });
});

describe('the census (RI13): every route that reads an envelope also reads the quote', () => {
  it('case 10: the routes of routes.ts that call deliveryEnvelope( or inboxFor( are exactly the two mail readers, and each calls quoteFor( or the inbox page that calls it', () => {
    const src = readFileSync(fileURLToPath(new URL('../src/coord/routes.ts', import.meta.url)), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const reg = /\bapp\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g;
    const marks = [...src.matchAll(reg)].map((m) => ({ at: m.index ?? 0, route: `${m[1]!.toUpperCase()} ${m[3]!}` }));
    expect(marks.length).toBeGreaterThan(20);   // the scan found the file's routes, not nothing
    const chunks = marks.map((m, i) => ({ route: m.route, text: src.slice(m.at, marks[i + 1]?.at ?? src.length) }));
    const readers = chunks.filter((c) => /\bdeliveryEnvelope\(/.test(c.text) || /\binboxFor\(/.test(c.text));
    expect(readers.map((c) => c.route).sort()).toEqual(['GET /api/mail/:id', 'GET /api/mail/inbox']);
    // The inbox reads through `quotedInboxPage(`, which quotes the page's rows through `quoteFor(` (review 4319 F1; its cases
    // and mutant QR11 hold that it quotes nothing the page cuts).
    const without = readers.filter((c) => !/\b(?:quoteFor|quotedInboxPage)\(/.test(c.text)).map((c) => c.route);
    expect(without).toEqual([]);
  });
});
