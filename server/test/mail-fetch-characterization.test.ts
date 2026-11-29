// CHARACTERIZATION: what `GET /api/mail/:id` and `GET /api/mail/inbox` answer TODAY for ordinary mail (no request id,
// an ordinary session sender). Green on the tree before a change that must not alter these answers, so such a change is
// caught. Whole bodies are compared with `toStrictEqual`; generated values (ids, the stored envelope) are read back
// from the store, never hard-coded, but the body is still compared whole.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import type { Deps } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { renderInboxEntry } from '../src/coord/envelope.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const TOKEN = 'f'.repeat(64);
const UUID = 'a'.repeat(36);
const SENDER = 'lane-a-project-a';
const RECIPIENT = 'lane-a-project-a-peer';

const seed = (home: string, id: string, uuid = UUID): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'project-a', workdir: '/w/project-a', uuid, started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

const open = async (over: Partial<Deps> = {}) => {
  const home = mkTmp('ccrc-mail-fetch-char-');
  seed(home, SENDER);
  seed(home, RECIPIENT);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home);
  const app = await buildServer({ ...base, mailToken: TOKEN, coord, ...over });
  return { app, coord, home, base };
};

const ORDINARY = { fromId: SENDER, fromUuid: UUID, toId: RECIPIENT, kind: 'finding',
                   subject: 'an ordinary subject', body: 'an ordinary body', artifacts: [] };

/** One ordinary mail through the real ingress; returns the one queued delivery as the store holds it. */
const ingest = async (app: FastifyInstance, coord: CoordStore) => {
  const res = await app.inject({ method: 'POST', url: '/api/mail',
    headers: { 'x-ccrc-mail-token': TOKEN }, payload: ORDINARY });
  expect(res.statusCode).toBe(202);
  const due = coord.dueDeliveries(Date.now(), 60_000);
  expect(due.length).toBe(1);
  return due[0]!;
};

const fetchMail = (app: FastifyInstance, id: number | string, token: string | null = TOKEN, query = '') =>
  app.inject({ method: 'GET', url: `/api/mail/${id}${query}`,
    headers: token === null ? {} : { 'x-ccrc-mail-token': token } });

const inbox = (app: FastifyInstance, q: string, token: string | null = TOKEN) =>
  app.inject({ method: 'GET', url: `/api/mail/inbox${q}`,
    headers: token === null ? {} : { 'x-ccrc-mail-token': token } });

describe('characterization: GET /api/mail/:id', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('no box token: 401 with the exact legacy-refusal body', async () => {
    const w = await open(); app = w.app;
    const d = await ingest(app, w.coord);
    const res = await fetchMail(app, d.id, null);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toStrictEqual({
      ok: false, error: 'unauthenticated',
      detail: 'no box token presented — GET /api/mail/:id grants no legacy tolerance',
    });
  });

  it('a wrong box token: 401 with the exact wrong-token body', async () => {
    const w = await open(); app = w.app;
    const d = await ingest(app, w.coord);
    const res = await fetchMail(app, d.id, 'wrong');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toStrictEqual({ ok: false, error: 'unauthenticated', detail: 'wrong box token' });
  });

  it.each(['abc', '0', '01'])('a box token and the malformed id %s: 400 bad-request, nothing else', async (id) => {
    const w = await open(); app = w.app;
    const res = await fetchMail(app, id);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({ ok: false, error: 'bad-request' });
  });

  it('a box token and an id with no delivery: 404 not-found, nothing else', async () => {
    const w = await open(); app = w.app;
    const res = await fetchMail(app, 999999);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toStrictEqual({ ok: false, error: 'not-found' });
  });

  it('a real delivery of ordinary mail: 200 and exactly { ok, id, toId, state, envelope }', async () => {
    const w = await open(); app = w.app;
    const d = await ingest(app, w.coord);
    const res = await fetchMail(app, d.id);
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['envelope', 'id', 'ok', 'state', 'toId']);
    expect(body).toStrictEqual({ ok: true, id: d.id, toId: RECIPIENT, state: 'queued', envelope: d.envelope });
    // The stored envelope is the verbatim render of THIS mail: nothing in it names a request.
    expect(d.envelope).toContain(`from: ${SENDER}`);
    expect(d.envelope).toContain(`to: ${RECIPIENT}`);
    expect(d.envelope).toContain('kind: finding');
    expect(d.envelope).toContain('subject: an ordinary subject');
    expect(d.envelope).toContain('an ordinary body');
    expect(d.envelope).not.toMatch(/request/i);
  });

  it('a query ?fromId=x&fromUuid=y on ordinary mail is ignored: answered exactly as without it', async () => {
    const w = await open(); app = w.app;
    const d = await ingest(app, w.coord);
    const plain = await fetchMail(app, d.id);
    const withQuery = await fetchMail(app, d.id, TOKEN, '?fromId=x&fromUuid=y');
    expect(withQuery.statusCode).toBe(200);
    expect(withQuery.statusCode).toBe(plain.statusCode);
    expect(withQuery.body).toBe(plain.body);
    expect(withQuery.json()).toStrictEqual({ ok: true, id: d.id, toId: RECIPIENT, state: 'queued', envelope: d.envelope });
    // and a query changes no refusal either
    const noToken = await fetchMail(app, d.id, null, '?fromId=x&fromUuid=y');
    expect(noToken.statusCode).toBe(401);
    expect(noToken.json()).toStrictEqual({
      ok: false, error: 'unauthenticated',
      detail: 'no box token presented — GET /api/mail/:id grants no legacy tolerance',
    });
  });

  it('with sign-in ARMED, no token and no cookie: 401 exactly as on a dark box', async () => {
    const dark = await open();
    const darkDelivery = await ingest(dark.app, dark.coord);
    const darkRes = await fetchMail(dark.app, darkDelivery.id, null);
    await dark.app.close();

    const base = testDeps(mkTmp('ccrc-mail-fetch-char-cfg-'));
    const armed = await open({ cfg: { ...base.cfg, authEnabled: true } }); app = armed.app;
    expect(armed.base.cfg.authEnabled).not.toBe(true);   // the harness's own default is dark
    // A queued ordinary delivery put in the store directly: the armed server's ingress is not the subject here.
    const m = armed.coord.insertMail({ fromId: SENDER, fromUuid: UUID, toId: RECIPIENT, runId: null,
                                       kind: 'finding', subject: 'an ordinary subject', body: 'an ordinary body', artifacts: [] });
    const d = armed.coord.queueDelivery(m.id, RECIPIENT, 'pending');
    const res = await fetchMail(app, d.id, null);
    expect(res.statusCode).toBe(401);
    expect(res.statusCode).toBe(darkRes.statusCode);
    expect(res.json()).toStrictEqual(darkRes.json());
    expect(res.json()).toStrictEqual({
      ok: false, error: 'unauthenticated',
      detail: 'no box token presented — GET /api/mail/:id grants no legacy tolerance',
    });
  });
});

describe('characterization: GET /api/mail/inbox', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('the recipient\'s attributed pair and one queued ordinary mail: 200, whole body, entries with exactly deliveryId and text', async () => {
    const w = await open(); app = w.app;
    const d = await ingest(app, w.coord);
    const res = await inbox(app, `?fromId=${RECIPIENT}&fromUuid=${UUID}`);
    expect(res.statusCode).toBe(200);
    const body = res.json() as { deliveries: Record<string, unknown>[] };
    expect(Object.keys(body).sort()).toEqual(['abandoned', 'deliveries', 'ok', 'remaining']);
    expect(body.deliveries.length).toBe(1);
    expect(Object.keys(body.deliveries[0]!).sort()).toEqual(['deliveryId', 'text']);
    expect(body).toStrictEqual({
      ok: true,
      deliveries: [{ deliveryId: d.id, text: renderInboxEntry(d.id, d.envelope) }],
      remaining: 0,
      abandoned: 0,
    });
    expect(body.deliveries[0]!.text).toContain('an ordinary body');
    expect(body.deliveries[0]!.text).toContain(`delivery: ${d.id}`);
  });

  it('no pair: 400 bad-kind with its exact detail', async () => {
    const w = await open(); app = w.app;
    const res = await inbox(app, '');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({ ok: false, error: 'bad-kind', detail: 'fromId and fromUuid are required strings' });
  });

  it('only fromId, no fromUuid: the same exact refusal', async () => {
    const w = await open(); app = w.app;
    const res = await inbox(app, `?fromId=${RECIPIENT}`);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({ ok: false, error: 'bad-kind', detail: 'fromId and fromUuid are required strings' });
  });
});
