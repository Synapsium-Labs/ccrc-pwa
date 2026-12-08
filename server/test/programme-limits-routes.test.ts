// Programme limits (2026-12-07 spec §2.1, §2.6): the operator's doors. `GET /api/programmes/:slug/limits` is read with a
// session or the box token; the two writes (`POST /api/programmes/:slug/limits`, `POST /api/coord/programme-limits`) take a
// signed-in operator only, never the box token, and each change writes one record-only feed row.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { Bus } from '../src/bus.js';
import type { GateDecision } from '../src/auth/gate.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { DEFAULT_LIMITS } from '../../shared/programme-limits.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
  removeTmpFixtures();
});

const TOKEN = 'box-token-for-tests';
const SESSION: GateDecision = { allow: true, verdict: 'ok', reason: 'session', device: null };
const NO_SESSION: GateDecision = { allow: false, verdict: 'no-session', reason: 'refused', device: null };

const setup = async (o: { authEnabled: boolean; session: boolean }) => {
  const home = mkTmp('ccrc-limits-routes-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const base = testDeps(home);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const deps = { ...base, notifyLog, coord, mailToken: TOKEN, cfg: { ...base.cfg, authEnabled: o.authEnabled } } as Deps;
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), () => (o.session ? SESSION : NO_SESSION),
    { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
  apps.push(app);
  return { app, coord };
};

const L = { reviewSoft: 2, reviewHard: 4, parallelEpics: 2, idleWarnDays: 4, idleCloseDays: 9 };
const postLimits = (app: FastifyInstance, payload: unknown, token = false) => app.inject({
  method: 'POST', url: '/api/programmes/p/limits', payload: payload as Record<string, unknown>,
  headers: token ? { [MAIL_TOKEN_HEADER]: TOKEN } : {},
});
const postMode = (app: FastifyInstance, payload: unknown, token = false) => app.inject({
  method: 'POST', url: '/api/coord/programme-limits', payload: payload as Record<string, unknown>,
  headers: token ? { [MAIL_TOKEN_HEADER]: TOKEN } : {},
});
const feed = (c: CoordStore, title: string) => c.feedEvents(50).filter((e) => e.title === title);

describe('POST /api/programmes/:slug/limits', () => {
  it('the box token alone is refused 403: the limits are the operator\'s', async () => {
    const { app, coord } = await setup({ authEnabled: true, session: false });
    const res = await postLimits(app, L, true);
    expect(res.statusCode).toBe(403);
    expect(coord.programmeLimitsIsDefault('p')).toBe(true);
  });

  it('a signed-in operator sets them, the GET reflects it, and one feed row is written', async () => {
    const { app, coord } = await setup({ authEnabled: true, session: true });
    const res = await postLimits(app, L);
    expect(res.statusCode).toBe(200);
    const got = (await app.inject({ method: 'GET', url: '/api/programmes/p/limits' })).json();
    expect(got).toMatchObject({ ok: true, limits: L, mode: 'shadow', isDefault: false });
    expect(feed(coord, 'programme limits changed')).toHaveLength(1);
    expect(feed(coord, 'programme limits changed')[0]!.body).toContain('p');
  });

  it('with sign-in dark it refuses sign-in-unarmed', async () => {
    const { app } = await setup({ authEnabled: false, session: false });
    const res = await postLimits(app, L);
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('sign-in-unarmed');
  });

  it('an out-of-range body is 400 bad-request naming the field, and nothing is written', async () => {
    const { app, coord } = await setup({ authEnabled: true, session: true });
    const res = await postLimits(app, { ...DEFAULT_LIMITS, reviewHard: 11 });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'bad-request' });
    expect(res.json().detail).toContain('reviewHard');
    expect(coord.programmeLimitsIsDefault('p')).toBe(true);
    expect(feed(coord, 'programme limits changed')).toHaveLength(0);
  });
});

describe('GET /api/programmes/:slug/limits', () => {
  it('reads with the box token', async () => {
    const { app } = await setup({ authEnabled: true, session: false });
    const res = await app.inject({ method: 'GET', url: '/api/programmes/p/limits', headers: { [MAIL_TOKEN_HEADER]: TOKEN } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, limits: DEFAULT_LIMITS, mode: 'shadow', isDefault: true });
    expect(res.json().wouldLast7d['epic-parallel-limit']).toBe(0);
  });

  it('refuses a caller with neither a session nor the box token', async () => {
    const { app } = await setup({ authEnabled: true, session: false });
    expect((await app.inject({ method: 'GET', url: '/api/programmes/p/limits' })).statusCode).toBe(401);
  });
});

describe('GET and POST /api/coord/programme-limits', () => {
  it('the mode follows the same gate: the box token is refused, a session sets it', async () => {
    const off = await setup({ authEnabled: true, session: false });
    expect((await postMode(off.app, { choice: 'on' }, true)).statusCode).toBe(403);
    expect(off.coord.limitsMode()).toBe('shadow');

    const on = await setup({ authEnabled: true, session: true });
    const res = await postMode(on.app, { choice: 'on' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, choice: 'on' });
    expect((await on.app.inject({ method: 'GET', url: '/api/coord/programme-limits' })).json()).toMatchObject({ ok: true, choice: 'on' });
    expect(feed(on.coord, 'programme limits mode changed')).toHaveLength(1);
    // The same choice again changes nothing and writes no second row.
    await postMode(on.app, { choice: 'on' });
    expect(feed(on.coord, 'programme limits mode changed')).toHaveLength(1);
  });

  it('an unknown choice, or any other body, is 400', async () => {
    const { app, coord } = await setup({ authEnabled: true, session: true });
    expect((await postMode(app, { choice: 'bogus' })).statusCode).toBe(400);
    expect((await postMode(app, { choice: 'on', extra: 1 })).statusCode).toBe(400);
    expect(coord.limitsMode()).toBe('shadow');
  });

  it('with sign-in dark the mode refuses sign-in-unarmed', async () => {
    const { app } = await setup({ authEnabled: false, session: false });
    expect((await postMode(app, { choice: 'on' })).json().error).toBe('sign-in-unarmed');
  });
});
