// Spec §14 row 8 (#1444, D-7670, R4; plan task LK2): the one rate service, every clause that needs no proxy route.
// The budgets are held against `LINEAR_QUOTA`; the lanes never borrow; a route takes its worst case and gives back the
// rest; Linear's own refusal (a 429, or `RATELIMITED` on a 200 or a 400) closes the slot until its wait and nothing
// reaches the fake until then; tokenless callers of the cookie routes spend only the request lane; an absent service
// calls Linear for nothing; and the composition root builds the one instance every caller receives. The tokenless
// and neighbour clauses that drive the proxy landed with the proxy (LK9), the Settings clause with the Settings routes
// (LK11); the proxy's clauses, then the Settings routes', are at the end of this file. Nothing here reaches the network: `fetch` is the injected seam, and the clock is the test's.
import { describe, it, expect, afterEach } from 'vitest';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINEAR_ADD_SLOT, registerLinearRoutes } from '../src/linear/routes.js';
import { resolveTitle } from '../src/linear/resolve.js';
import { LEGACY_SLOT, type LinearSlotRef } from '../src/linear/store.js';
import type { LinearRefresher } from '../src/linear/refresher.js';
import { LINEAR_KEY_FILE } from '../src/linear/connection.js';
import type { FetchLike } from '../src/linear/client.js';
import {
  LINEAR_LANE_CALLS_PER_HOUR, LINEAR_QUOTA, LINEAR_RESTART_SHARE, LINEAR_SESSION_BUDGET, LINEAR_SLOT_CALLS_PER_HOUR,
  LinearRateService, type LinearRateAsk, type LinearRateTake,
} from '../src/linear/rate.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { actorOf } from '../src/accounts/audit.js';
import { buildServer } from '../src/server.js';
import { WS_TITLE_CAP, WS_TITLE_VERB, WS_WRAPPER_CAP } from '../src/ccdargv.js';
import { testDeps } from './helpers.js';
import { RATELIMITED_ERRORS, linearAnswer, type LinearAnswer } from './linearFetchFake.js';
import { linearServicesFake } from './linearServicesFake.js';
import { callsIn, symbolOf } from './scan/symbols.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { WS, proxyRig, seedLegacy, seedSlot, who as proxyWho, type ProxyRig } from './linearProxyRig.js';
import { WORKSPACES, settingsRig } from './linearSettingsRig.js';

removeTmpFixturesEachTest();

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..', 'src');
const KEY = 'lin_api_ratefixture';
const T0 = 1_800_000_000_000;
const HOUR = 3_600_000;
const SLOT_A: LinearSlotRef = { source: 'file', id: '00000000-0000-4000-8000-00000000000a' };
const SLOT_B: LinearSlotRef = { source: 'file', id: '00000000-0000-4000-8000-00000000000b' };

const issueOk = (title = 'Fix the login flow'): LinearAnswer =>
  linearAnswer({ ok: true, status: 200, json: async () => ({ data: { issue: { identifier: 'ENG-1234', title } } }) });
const viewerOk = (): LinearAnswer =>
  linearAnswer({ ok: true, status: 200, json: async () => ({ data: { viewer: { name: 'user-a' }, organization: { name: 'team-a' } } }) });

/** A service on a clock the test moves. */
const clocked = (): { rate: LinearRateService; refresher: LinearRefresher; clock: { now: number } } => {
  const clock = { now: T0 };
  const fx = linearServicesFake({ clock: () => clock.now });
  return { rate: fx.rate, refresher: fx.refresher, clock };
};

/** Takes `ask` until the service refuses (or a bound no budget reaches), never settling: how many it granted, and the
 *  refusal that stopped it. */
const drain = (rate: LinearRateService, ask: LinearRateAsk, bound = 5_000): { n: number; stop: LinearRateTake } => {
  for (let n = 0; n < bound; n += 1) {
    const t = rate.take(ask);
    if (!t.ok) return { n, stop: t };
  }
  throw new Error(`drain: ${bound} grants and no refusal`);
};

describe('the budgets, held against LINEAR_QUOTA (spec §1.2a, §6.7)', () => {
  it("LINEAR_QUOTA is Linear's published quota for an API key", () => {
    expect(LINEAR_QUOTA).toEqual({ requestsPerHour: 2_500, complexityPerHour: 3_000_000, maxQueryComplexity: 10_000 });
  });

  it('a slot is 2,000 calls an hour, under the user\'s 2,500 with at least 500 left over', () => {
    expect(LINEAR_SLOT_CALLS_PER_HOUR).toBe(2_000);
    expect(LINEAR_QUOTA.requestsPerHour - LINEAR_SLOT_CALLS_PER_HOUR).toBeGreaterThanOrEqual(500);
  });

  it('the five lanes are 1,400, 100, 200, 200 and 100, and sum to the slot', () => {
    expect(LINEAR_LANE_CALLS_PER_HOUR).toEqual({ proxy: 1_400, request: 100, floor: 200, sync: 200, migration: 100 });
    const sum = Object.values(LINEAR_LANE_CALLS_PER_HOUR).reduce((a, b) => a + b, 0);
    expect(sum).toBe(LINEAR_SLOT_CALLS_PER_HOUR);
  });

  it('a session is 150 an hour, 20 a minute and 50 writes: under a tenth of the slot', () => {
    expect(LINEAR_SESSION_BUDGET).toEqual({ callsPerHour: 150, callsPerMinute: 20, writesPerHour: 50 });
    expect(LINEAR_SESSION_BUDGET.callsPerHour).toBeLessThan(LINEAR_SLOT_CALLS_PER_HOUR / 10);
  });

  it('after a restart each lane starts at a quarter: 350, 25, 50, 50 and 25, so 500 for the slot', () => {
    expect(LINEAR_RESTART_SHARE).toBe(0.25);
    const { rate } = clocked();
    const got = {
      proxy: drain(rate, { lane: 'proxy', slot: SLOT_A, calls: 1 }).n,
      request: drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n,
      floor: drain(rate, { lane: 'floor', slot: SLOT_A, calls: 1 }).n,
      sync: drain(rate, { lane: 'sync', slot: SLOT_A, calls: 1 }).n,
      migration: drain(rate, { lane: 'migration', slot: SLOT_A, calls: 1 }).n,
    };
    expect(got).toEqual({ proxy: 350, request: 25, floor: 50, sync: 50, migration: 25 });
    expect(Object.values(got).reduce((a, b) => a + b, 0)).toBe(500);
  });
});

describe('the sync and migration lanes (D-8180)', () => {
  it('the five lanes sum to the slot', () => {
    expect(Object.values(LINEAR_LANE_CALLS_PER_HOUR).reduce((a, b) => a + b, 0)).toBe(LINEAR_SLOT_CALLS_PER_HOUR);
  });
  it('a spent migration lane never takes from sync or proxy', () => {
    const { rate } = clocked();
    drain(rate, { lane: 'migration', slot: SLOT_A, calls: 1 });
    expect(rate.take({ lane: 'sync', slot: SLOT_A, calls: 1 }).ok).toBe(true);
    expect(rate.take({ lane: 'proxy', slot: SLOT_A, calls: 1 }).ok).toBe(true);
  });
  it('the migration lane is the smallest write lane', () => {
    expect(LINEAR_LANE_CALLS_PER_HOUR.migration).toBeLessThan(LINEAR_LANE_CALLS_PER_HOUR.sync);
  });
});

describe('the lanes (spec §6.7)', () => {
  it('no lane borrows from another: an empty request lane leaves the proxy lane and the floor whole', () => {
    const { rate } = clocked();
    const spent = drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 });
    expect(spent.n).toBe(25);
    expect(spent.stop).toEqual({ ok: false, detail: 'workspace', retryAfterS: 36 });
    expect(drain(rate, { lane: 'proxy', slot: SLOT_A, calls: 1 }).n).toBe(350);
    expect(drain(rate, { lane: 'floor', slot: SLOT_A, calls: 1 }).n).toBe(50);
    // And the proxy lane, once empty, takes nothing from the request lane as it refills.
    expect(rate.take({ lane: 'request', slot: SLOT_A, calls: 1 }).ok).toBe(false);
  });

  it('each lane refills evenly, and never past its size: 1,400 an hour for the proxy lane', () => {
    const { rate, clock } = clocked();
    drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 });
    clock.now += 36_000;   // 100 an hour is one call every 36 seconds
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(1);
    clock.now += 2 * HOUR;
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(100);
    expect(drain(rate, { lane: 'proxy', slot: SLOT_A, calls: 1 }).n).toBe(1_400);
    expect(drain(rate, { lane: 'floor', slot: SLOT_A, calls: 1 }).n).toBe(200);
  });

  it('each slot has its own buckets, the legacy slot under its own fixed key', () => {
    const { rate } = clocked();
    drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 });
    expect(drain(rate, { lane: 'request', slot: SLOT_B, calls: 1 }).n).toBe(25);
    expect(drain(rate, { lane: 'request', slot: LEGACY_SLOT, calls: 1 }).n).toBe(25);
  });

  it('a route takes its worst case before its first call and gives back what it did not spend', () => {
    const { rate } = clocked();
    const t = rate.take({ lane: 'request', slot: SLOT_A, calls: 2 });
    if (!t.ok) throw new Error('refused');
    rate.settle(t.grant, { spent: 1, closeForS: null });
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(24);
  });

  it('a grant is settled once: a second settle gives nothing back', () => {
    const { rate } = clocked();
    const t = rate.take({ lane: 'request', slot: SLOT_A, calls: 2 });
    if (!t.ok) throw new Error('refused');
    rate.settle(t.grant, { spent: 0, closeForS: null });
    rate.settle(t.grant, { spent: 0, closeForS: null });
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(25);
  });

  it('a worst case larger than what is left is refused whole, and takes nothing', () => {
    const { rate } = clocked();
    for (let i = 0; i < 24; i += 1) rate.take({ lane: 'request', slot: SLOT_A, calls: 1 });
    expect(rate.take({ lane: 'request', slot: SLOT_A, calls: 2 })).toMatchObject({ ok: false, detail: 'workspace' });
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(1);
  });
});

describe('the per-session bucket (spec §6.7: fairness, not a wall)', () => {
  const proxyAs = (id: string, write = false): LinearRateAsk => ({ lane: 'proxy', slot: SLOT_A, calls: 1, session: { id, write } });

  it('twenty in a minute, then rate-limited session; another session is not charged for it', () => {
    const { rate } = clocked();
    const a = drain(rate, proxyAs('session-a'));
    expect(a.n).toBe(20);
    expect(a.stop).toMatchObject({ ok: false, detail: 'session' });
    expect(drain(rate, proxyAs('session-b')).n).toBe(20);
  });

  it('150 an hour: at a pace the minute bucket never limits, the hour stops it', () => {
    const { rate, clock } = clocked();
    let n = 0;
    let stop: LinearRateTake | null = null;
    while (stop === null && n < 1_000) {
      const t = rate.take(proxyAs('session-a'));
      if (t.ok) n += 1; else stop = t;
      clock.now += 3_000;   // one call every three seconds: the minute's twenty refill as fast as they are spent
    }
    expect(stop).toMatchObject({ ok: false, detail: 'session' });
    const elapsedS = (clock.now - T0) / 1000;
    // A full bucket of 150, plus what refilled while it was spent (150 an hour, one every 24 s), and no more.
    expect(n).toBeGreaterThanOrEqual(150);
    expect(n).toBeLessThanOrEqual(150 + Math.ceil(elapsedS / 24));
  });

  it('50 writes an hour, counted apart from the calls', () => {
    const { rate, clock } = clocked();
    let n = 0;
    let stop: LinearRateTake | null = null;
    while (stop === null && n < 1_000) {
      const t = rate.take(proxyAs('session-a', true));
      if (t.ok) n += 1; else stop = t;
      clock.now += 3_000;
    }
    expect(stop).toMatchObject({ ok: false, detail: 'session' });
    expect(n).toBeGreaterThanOrEqual(50);
    expect(n).toBeLessThanOrEqual(50 + Math.ceil((clock.now - T0) / 1000 / 72));
    // Reads by the same session still run.
    expect(rate.take(proxyAs('session-a')).ok).toBe(true);
  });

  it('ids of thirty neighbours give at most the slot\'s proxy lane, and never the request lane or the floor', () => {
    const { rate } = clocked();
    let n = 0;
    for (let s = 0; s < 30; s += 1) n += drain(rate, proxyAs(`neighbour-${s}`)).n;
    expect(n).toBe(350);
    expect(drain(rate, { lane: 'request', slot: SLOT_A, calls: 1 }).n).toBe(25);
    expect(drain(rate, { lane: 'floor', slot: SLOT_A, calls: 1 }).n).toBe(50);
  });
});

// ── THE ROUTES: the preview read, the legacy Check again and Connect, through one service ──

interface Rig {
  app: FastifyInstance;
  dir: string;
  rate: LinearRateService;
  clock: { now: number };
  calls: { n: number };
  answer: (a: LinearAnswer) => void;
}

const refusingGate: AccountGate = (_req, reply) => { void reply.code(403).send({ ok: false, error: 'auth-off' }); return { pass: false }; };
const passingGate: AccountGate = () => ({ pass: true, actor: actorOf('a test phone', ''), sessionIdHash: '' });

let open: FastifyInstance | null = null;
afterEach(async () => { await open?.close(); open = null; });

async function rig(o: { rate?: 'absent'; refresher?: 'absent'; gate?: AccountGate; key?: boolean } = {}): Promise<Rig> {
  const dir = mkTmp('ccrc-linear-rate-');
  if (o.key !== false) writeFileSync(path.join(dir, LINEAR_KEY_FILE), `${KEY}\n`, { mode: 0o600 });
  const { rate, refresher, clock } = clocked();
  const calls = { n: 0 };
  let next: LinearAnswer = issueOk();
  const f: FetchLike = async () => { calls.n += 1; return next; };
  const app = Fastify({ logger: false });
  registerLinearRoutes(app, {
    ccrcDir: dir, gate: o.gate ?? refusingGate, rate: o.rate === 'absent' ? null : rate,
    refresher: o.refresher === 'absent' ? null : refresher, fetch: f, now: () => clock.now,
  });
  await app.ready();
  open = app;
  return { app, dir, rate, clock, calls, answer: (a) => { next = a; } };
}
const resolve = (r: Rig): Promise<LightMyRequestResponse> => r.app.inject({ method: 'GET', url: '/api/linear/resolve?ref=ENG-1234' });
const check = (r: Rig): Promise<LightMyRequestResponse> => r.app.inject({ method: 'POST', url: '/api/linear/connection/check' });
const connect = (r: Rig): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'PUT', url: '/api/linear/connection', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ key: KEY }) });
const body = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;

describe("Linear's own refusal closes the slot until its wait (spec §6.7)", () => {
  const limited = (wait: string | null): LinearAnswer[] => {
    const headers: Record<string, string> = wait === null ? {} : { 'retry-after': wait };
    return [
      linearAnswer({ ok: false, status: 429, headers, json: async () => ({}) }),
      linearAnswer({ ok: true, status: 200, headers, json: async () => ({ data: { issue: null }, ...RATELIMITED_ERRORS }) }),
      linearAnswer({ ok: false, status: 400, headers, json: async () => RATELIMITED_ERRORS }),
    ];
  };

  it('a 429, and RATELIMITED on a 200 and a 400: closed until Retry-After, and no call reaches the fake until then', async () => {
    for (const refusal of limited('120')) {
      const r = await rig();
      r.answer(refusal);
      expect(body(await resolve(r))).toMatchObject({ source: 'offline', reason: 'rate-limited' });
      expect(r.calls.n).toBe(1);
      r.answer(issueOk());
      // A title lookup and a Check again, ccrc's own calls, are refused locally while it is closed.
      expect(body(await resolve(r))).toMatchObject({ source: 'offline', reason: 'rate-limited' });
      const refused = await check(r);
      expect(refused.statusCode).toBe(429);
      expect(refused.headers['retry-after']).toBe('120');
      expect(body(refused)).toEqual({ ok: false, error: 'rate-limited', detail: 'linear', retryAfterS: 120 });
      // The floor of the same slot is closed too.
      expect(r.rate.take({ lane: 'floor', slot: LEGACY_SLOT, calls: 1 })).toMatchObject({ ok: false, detail: 'linear' });
      r.clock.now += 119_000;
      expect(body(await check(r))).toMatchObject({ error: 'rate-limited', detail: 'linear', retryAfterS: 1 });
      expect(r.calls.n).toBe(1);
      r.clock.now += 1_000;
      expect(body(await resolve(r))).toMatchObject({ source: 'linear', title: 'ENG-1234 - Fix the login flow' });
      expect(r.calls.n).toBe(2);
      await r.app.close();
      open = null;
    }
  });

  it('with no Retry-After it is closed until X-RateLimit-Requests-Reset, an epoch in milliseconds (FX), and for sixty seconds with neither', async () => {
    // A mutant that reads the millisecond epoch as seconds (or as a wait) holds it to 3,600 s, so the slot is still
    // closed at +90 s and this row is red.
    const r = await rig();
    r.answer(linearAnswer({ ok: false, status: 429, headers: { 'x-ratelimit-requests-reset': String(T0 + 90_000) }, json: async () => ({}) }));
    await resolve(r);
    r.answer(issueOk());
    r.clock.now += 89_000;
    expect(body(await resolve(r))).toMatchObject({ reason: 'rate-limited' });
    expect(r.calls.n).toBe(1);
    r.clock.now += 1_000;
    expect(body(await resolve(r))).toMatchObject({ source: 'linear' });
    expect(r.calls.n).toBe(2);

    // RATELIMITED on a 200: the same reset rule, and the Check again is refused locally with the time left.
    r.answer(linearAnswer({ ok: true, status: 200, headers: { 'x-ratelimit-requests-reset': String(r.clock.now + 30_000) }, json: async () => RATELIMITED_ERRORS }));
    expect(body(await resolve(r))).toMatchObject({ reason: 'rate-limited' });
    expect(r.calls.n).toBe(3);
    const refused = await check(r);
    expect(body(refused)).toMatchObject({ error: 'rate-limited', detail: 'linear', retryAfterS: 30 });
    expect(refused.headers['retry-after']).toBe('30');
    r.clock.now += 30_000;

    r.answer(linearAnswer({ ok: false, status: 429, json: async () => ({}) }));
    await resolve(r);
    r.answer(issueOk());
    r.clock.now += 59_000;
    expect(body(await resolve(r))).toMatchObject({ reason: 'rate-limited' });
    r.clock.now += 1_000;
    expect(body(await resolve(r))).toMatchObject({ source: 'linear' });
  });

  it('a Retry-After of 99,999 seconds is held to 3,600', async () => {
    const r = await rig();
    r.answer(limited('99999')[0]!);
    await resolve(r);
    r.answer(issueOk());
    r.clock.now += 3_599_000;
    expect(body(await resolve(r))).toMatchObject({ reason: 'rate-limited' });
    r.clock.now += 1_000;
    expect(body(await resolve(r))).toMatchObject({ source: 'linear' });
    expect(r.calls.n).toBe(2);
  });

  it("a Check again that Linear refuses closes the slot for the title lookups too", async () => {
    const r = await rig();
    r.answer(limited('30')[1]!);
    expect((await check(r)).statusCode).toBe(200);   // the view, stored as unreachable (row 13)
    r.answer(issueOk());
    expect(body(await resolve(r))).toMatchObject({ reason: 'rate-limited' });
    expect(r.calls.n).toBe(1);
  });

  it('a closed slot closes no other slot', () => {
    const { rate } = clocked();
    const t = rate.take({ lane: 'request', slot: SLOT_A, calls: 1 });
    if (!t.ok) throw new Error('refused');
    rate.settle(t.grant, { spent: 1, closeForS: 300 });
    expect(rate.take({ lane: 'proxy', slot: SLOT_A, calls: 1 })).toEqual({ ok: false, detail: 'linear', retryAfterS: 300 });
    expect(rate.take({ lane: 'proxy', slot: SLOT_B, calls: 1 }).ok).toBe(true);
    expect(rate.take({ lane: 'proxy', slot: LEGACY_SLOT, calls: 1 }).ok).toBe(true);
  });
});

describe('tokenless callers of the cookie routes spend only the request lane (spec §6.7, §6.9)', () => {
  it('150 previews, then 10 Check agains: past the lane the title is offline and the check is rate-limited workspace', async () => {
    // `registerLinearRoutes` alone: no sign-in gate and no cookie, as on a box whose gate is unarmed.
    const r = await rig();
    const sources: string[] = [];
    for (let i = 0; i < 150; i += 1) sources.push(String(body(await resolve(r))['source']));
    expect(sources.filter((s) => s === 'linear')).toHaveLength(25);
    expect(sources.slice(25).every((s) => s === 'offline')).toBe(true);
    expect(body(await resolve(r))).toMatchObject({ source: 'offline', reason: 'rate-limited' });
    r.answer(viewerOk());
    for (let i = 0; i < 10; i += 1) {
      const res = await check(r);
      expect(res.statusCode).toBe(429);
      expect(res.headers['retry-after']).toBe('36');
      expect(body(res)).toEqual({ ok: false, error: 'rate-limited', detail: 'workspace', retryAfterS: 36 });
    }
    expect(r.calls.n).toBe(25);
    // A background refresh's floor and the proxy's lane are untouched.
    expect(drain(r.rate, { lane: 'floor', slot: LEGACY_SLOT, calls: 1 }).n).toBe(50);
    expect(drain(r.rate, { lane: 'proxy', slot: LEGACY_SLOT, calls: 1 }).n).toBe(350);
  });

  it('seventeen sessions spending the proxy lane leave a title lookup and a Check again running', async () => {
    const r = await rig();
    for (let s = 0; s < 17; s += 1) drain(r.rate, { lane: 'proxy', slot: LEGACY_SLOT, calls: 1, session: { id: `session-${s}`, write: false } });
    expect(r.rate.take({ lane: 'proxy', slot: LEGACY_SLOT, calls: 1 }).ok).toBe(true);   // 340 of 350 spent
    expect(body(await resolve(r))).toMatchObject({ source: 'linear' });
    r.answer(viewerOk());
    expect((await check(r)).statusCode).toBe(200);
    expect(r.calls.n).toBe(2);
  });

  it('the legacy Connect, account-gated, is charged to the floor and never to the request lane', async () => {
    const r = await rig({ gate: passingGate });
    drain(r.rate, { lane: 'request', slot: LEGACY_SLOT, calls: 1 });
    r.answer(viewerOk());
    expect((await connect(r)).statusCode).toBe(200);
    expect(r.calls.n).toBe(1);
    expect(drain(r.rate, { lane: 'floor', slot: LEGACY_SLOT, calls: 1 }).n).toBe(49);
    const refused = await connect(r);
    expect(body(refused)).toEqual({ ok: false, error: 'rate-limited', detail: 'workspace', retryAfterS: 18 });
    expect(r.calls.n).toBe(1);
  });
});

describe('an absent rate service calls Linear for nothing (D-7684)', () => {
  it('the preview is the offline title, Check again and Connect answer linear-unavailable, and the fake sees no call', async () => {
    const r = await rig({ rate: 'absent', gate: passingGate });
    expect(body(await resolve(r))).toEqual({ kind: 'named', slug: 'eng-1234', title: 'ENG-1234', source: 'offline', reason: 'rate-limited' });
    const c = await check(r);
    expect(c.statusCode).toBe(503);
    expect(body(c)).toEqual({ ok: false, error: 'linear-unavailable' });
    const before = readdirSync(r.dir).sort();
    const p = await connect(r);
    expect(p.statusCode).toBe(503);
    expect(body(p)).toEqual({ ok: false, error: 'linear-unavailable' });
    expect(readdirSync(r.dir).sort()).toEqual(before);
    // The two routes that never call Linear are unchanged.
    expect((await r.app.inject({ method: 'GET', url: '/api/linear/connection' })).statusCode).toBe(200);
    expect(r.calls.n).toBe(0);
  });

  it('an absent refresher: Check again answers linear-unavailable with no call; the preview and the Connect are unchanged', async () => {
    const r = await rig({ refresher: 'absent', gate: passingGate });
    const c = await check(r);
    expect(c.statusCode).toBe(503);
    expect(body(c)).toEqual({ ok: false, error: 'linear-unavailable' });
    expect(r.calls.n).toBe(0);
    expect(body(await resolve(r))).toMatchObject({ source: 'linear' });
    expect(r.calls.n).toBe(1);
  });

  it('resolveTitle with no service answers the offline title and makes no call', async () => {
    const dir = mkTmp('ccrc-linear-rate-');
    writeFileSync(path.join(dir, LINEAR_KEY_FILE), `${KEY}\n`, { mode: 0o600 });
    let n = 0;
    const f: FetchLike = async () => { n += 1; return issueOk(); };
    expect(await resolveTitle('ENG-1234', { key: 'ENG', num: '1234', titleSlug: null }, { ccrcDir: dir, rate: null, fetch: f }))
      .toEqual({ title: 'ENG-1234', source: 'offline', reason: 'rate-limited' });
    expect(n).toBe(0);
  });

  it('a box with no key asks the service nothing: not-configured, and the request lane is whole', async () => {
    const r = await rig({ key: false });
    expect(body(await resolve(r))).toMatchObject({ source: 'offline', reason: 'not-configured' });
    expect(drain(r.rate, { lane: 'request', slot: LEGACY_SLOT, calls: 1 }).n).toBe(25);
  });
});

describe('one instance (spec §6.7: "nothing else holds a bucket")', () => {
  // Keyed on symbols and parsed calls (`scan/symbols.ts`), never on a file's text: the census follows the code as it moves.
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);
  const argsOf = (file: string, symbol: string, callee: string): string[] =>
    callsIn(symbolOf(file, symbol)).filter((c) => c.name === callee).map((c) => c.args.map((a) => a.text).join(', '));

  it('the service is constructed once in server/src, by the composition root', () => {
    const builders = walk(SRC).filter((f) => /\bnew LinearRateService\(/.test(readFileSync(f, 'utf8')));
    expect(builders.map((f) => path.relative(SRC, f))).toEqual(['index.ts']);
  });

  it('buildServer passes it through, possibly absent, to the legacy routes and both direct title calls', () => {
    const SERVER = path.join(SRC, 'server.ts');
    const routes = argsOf(SERVER, 'buildServer', 'registerLinearRoutes');
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatch(/\brate: deps\.linearRate \?\? null\b/);
    const titles = argsOf(SERVER, 'buildServer', 'resolveTitle');
    expect(titles).toHaveLength(2);
    for (const t of titles) expect(t).toMatch(/\brate: deps\.linearRate \?\? null\b/);
  });

  it("the preview passes the route's own service to resolveName", () => {
    const calls = argsOf(path.join(SRC, 'linear', 'routes.ts'), 'registerLinearRoutes', 'resolveName');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/\brate: opts\.rate\b/);
  });

  it('through buildServer, the preview, the create and the rename all spend the one service handed in Deps', async () => {
    const ID = 'project-a-quiet-basin';
    const deps = testDeps(undefined, async () => ({ ran: true, code: 0, stdout: '', stderr: '' }));
    mkdirSync(deps.cfg.ccrcDir, { recursive: true });
    writeFileSync(path.join(deps.cfg.ccrcDir, LINEAR_KEY_FILE), `${KEY}\n`, { mode: 0o600 });
    mkdirSync(deps.cfg.registryDir, { recursive: true });
    writeFileSync(path.join(deps.cfg.registryDir, `${ID}.uuid`), 'a'.repeat(36));
    const { rate } = clocked();
    let n = 0;
    const app = await buildServer({
      ...deps,
      fleetState: { connected: true, downSince: null, ccdVerbs: ['ws-add', WS_TITLE_CAP, WS_WRAPPER_CAP, WS_TITLE_VERB], rosterFp: null, build: null },
      linear: { fetch: async () => { n += 1; return issueOk(); } },
      linearRate: rate,
    });
    open = app;
    // Spend the request lane on the very instance handed in: every one of the three must now be refused locally.
    drain(rate, { lane: 'request', slot: LEGACY_SLOT, calls: 1 });
    const preview = await app.inject({ method: 'GET', url: '/api/linear/resolve?ref=ENG-1234' });
    expect(body(preview)).toMatchObject({ source: 'offline', reason: 'rate-limited' });
    const create = await app.inject({ method: 'POST', url: '/api/projects/project-a/workspaces', payload: { name: 'ENG-1234' } });
    expect(body(create)).toMatchObject({ ok: true, title: 'ENG-1234' });
    const rename = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/title`, payload: { title: 'ENG-1234' } });
    expect(body(rename)).toMatchObject({ ok: true, title: 'ENG-1234' });
    expect(n).toBe(0);
  });
});

// ── THE PROXY (plan task LK9): row 8's clauses that drive the twelve routes ──

describe('the proxy spends the slot\'s proxy lane, keyed by the attributed session (spec §6.7, §6.9; LK9)', () => {
  let proxy: ProxyRig | null = null;
  afterEach(async () => { await proxy?.close(); proxy = null; });

  it('a session at its limit gets rate-limited session with Retry-After, and another session is not charged for it', async () => {
    const clock = { now: T0 };
    proxy = await proxyRig({ via: 'direct', clock: () => clock.now });
    await seedSlot(proxy.ccrcDir, 'a');
    for (let i = 0; i < LINEAR_SESSION_BUDGET.callsPerMinute; i += 1) expect((await proxy.call('issue')).statusCode).toBe(200);
    const limited = await proxy.call('issue');
    expect([limited.statusCode, body(limited)['error'], body(limited)['detail']]).toEqual([429, 'rate-limited', 'session']);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await proxy.call('issue', { as: proxyWho('project-a-other-session') })).statusCode, 'one bucket per session').toBe(200);
    expect(proxy.calls).toHaveLength(LINEAR_SESSION_BUDGET.callsPerMinute + 1);
  });

  it('ids of ninety neighbours give at most the slot\'s 1,400 proxy calls an hour; a title lookup and a refresh still run', async () => {
    const clock = { now: T0 };
    proxy = await proxyRig({ via: 'direct', clock: () => clock.now });
    await seedSlot(proxy.ccrcDir, 'a');
    clock.now = T0 + HOUR;                       // an hour after the restart: every lane full
    let granted = 0;
    let stop: Record<string, unknown> | null = null;
    // Two routes, so the outer limiter's 1,200 a minute a route (the server's bound, not Linear's) is never the wall.
    for (let s = 0; s < 90 && stop === null; s += 1) {
      for (let i = 0; i < LINEAR_SESSION_BUDGET.callsPerMinute; i += 1) {
        const res = await proxy.call(s % 2 === 0 ? 'issue' : 'comments', { as: proxyWho(`project-a-neighbour-${s}`) });
        if (res.statusCode === 200) { granted += 1; continue; }
        stop = body(res);
        break;
      }
    }
    expect(granted).toBe(LINEAR_LANE_CALLS_PER_HOUR.proxy);
    expect(stop).toMatchObject({ error: 'rate-limited', detail: 'workspace' });
    // The request lane and the floor are untouched: a title lookup calls Linear, and so does a background refresh.
    const before = proxy.calls.length;
    const t = await resolveTitle('AAA-12', { key: 'AAA', num: '12', titleSlug: null }, {
      ccrcDir: proxy.ccrcDir, rate: proxy.fx.rate, fetch: proxy.fetch,
    });
    expect(t.source).toBe('linear');
    proxy.fx.refresher.queueDirectory({ source: 'file', id: WS.a.id });
    await proxy.fx.refresher.idle();
    expect(proxy.calls.slice(before).map((c) => c.op)).toEqual(['Issue', 'DirectoryStates', 'DirectoryLabels', 'DirectoryProjects', 'DirectoryUsers', 'ProjectStatuses', 'InitiativesProbe']);
  }, 120_000);

  it('seventeen sessions spending the proxy lane leave the legacy slot\'s title lookups and Check again running', async () => {
    const ids = Array.from({ length: 17 }, (_, i) => `project-a-session-${i}`);
    proxy = await proxyRig({ sessions: ids, clock: () => T0 });
    await seedLegacy(proxy.ccrcDir, 'b', { learned: true });
    for (const id of ids) {
      for (let i = 0; i < LINEAR_SESSION_BUDGET.callsPerMinute; i += 1) {
        const res = await proxy.call('issue', { ref: 'BBB-1', as: proxyWho(id) });
        expect(res.statusCode, res.body).toBe(200);
      }
    }
    const before = proxy.calls.length;
    const preview = await proxy.app.inject({ method: 'GET', url: '/api/linear/resolve?ref=BBB-1' });
    expect(body(preview)).toMatchObject({ source: 'linear' });
    const again = await proxy.app.inject({ method: 'POST', url: '/api/linear/connection/check' });
    expect(again.statusCode, again.body).toBe(200);
    expect(proxy.calls.slice(before).map((c) => c.op)).toEqual(['Issue', 'KeyCheck']);
  });

  it('tokenless, cookieless callers on an unarmed box spend only the request lane: the proxy lane and the floor hold', async () => {
    const clock = { now: T0 };
    proxy = await proxyRig({ authEnabled: false, clock: () => clock.now });
    await seedLegacy(proxy.ccrcDir, 'b', { learned: true });
    clock.now = T0 + HOUR;                       // every lane full
    let online = 0;
    for (let i = 0; i < 150; i += 1) {
      const res = await proxy.app.inject({ method: 'GET', url: '/api/linear/resolve?ref=BBB-1' });
      if (body(res)['source'] === 'linear') online += 1;
    }
    expect(online).toBe(LINEAR_LANE_CALLS_PER_HOUR.request);
    for (let i = 0; i < 10; i += 1) {
      const res = await proxy.app.inject({ method: 'POST', url: '/api/linear/connection/check' });
      expect([res.statusCode, body(res)['error'], body(res)['detail']]).toEqual([429, 'rate-limited', 'workspace']);
    }
    // …and the same tokenless caller reaches no proxy route at all.
    expect((await proxy.call('issue', { ref: 'BBB-1', token: null })).statusCode).toBe(401);
    // A background refresh still runs from the floor, and a tokened proxy call from the proxy lane, which is whole.
    const before = proxy.calls.length;
    proxy.fx.refresher.queueDirectory(LEGACY_SLOT);
    await proxy.fx.refresher.idle();
    expect(proxy.calls.slice(before).map((c) => c.op)).toEqual(['DirectoryStates', 'DirectoryLabels', 'DirectoryProjects', 'DirectoryUsers', 'ProjectStatuses', 'InitiativesProbe']);
    expect((await proxy.call('issue', { ref: 'BBB-1' })).statusCode).toBe(200);
    expect(drain(proxy.fx.rate, { lane: 'proxy', slot: LEGACY_SLOT, calls: 1 }).n).toBe(LINEAR_LANE_CALLS_PER_HOUR.proxy - 1);
  });

  it('a call that resolves first takes two from every bucket and gives back the one it did not spend', async () => {
    const clock = { now: T0 };
    proxy = await proxyRig({ via: 'direct', clock: () => clock.now, respond: (c) => (c.op === 'ResolveIssue' ? { body: { data: { issue: null } } } : null) });
    await seedSlot(proxy.ccrcDir, 'a');
    expect(body(await proxy.call('comment', { ref: 'AAA-12' }))['error']).toBe('not-found');
    // One call was made; the second is back in the lane: 350 at the restart, less the one.
    expect(drain(proxy.fx.rate, { lane: 'proxy', slot: { source: 'file', id: WS.a.id }, calls: 1 }).n).toBe(349);
  });
});

describe('one instance, the proxy among its receivers (spec §6.7; LK9)', () => {
  it('buildServer passes the one service, possibly absent, to the proxy routes too', () => {
    const SERVER = path.join(SRC, 'server.ts');
    const build = symbolOf(SERVER, 'buildServer');
    const calls = callsIn(build).filter((c) => c.name === 'registerLinearProxyRoutes');
    expect(calls).toHaveLength(1);
    // Kit W4: the deps are built once as a constant that the credential gateway's entry calls share; the scan reads its
    // initializer, so the one service is still what the proxy routes are handed.
    const arg = calls[0]!.args[1]!.text;
    const proxied = /^[A-Za-z_$][\w$]*$/.test(arg)
      ? new RegExp(`const ${arg}\\b[^=]*=\\s*\\{([\\s\\S]*?)\\n  \\};`).exec(build.text)?.[1] ?? `(no const ${arg} in buildServer)`
      : arg;
    expect(proxied).toMatch(/\brate: deps\.linearRate \?\? null\b/);
    expect(proxied).toMatch(/\brefresher: deps\.linearRefresher \?\? null\b/);
    // …and every in-process caller of the entry is handed that same constant, never a second set of services.
    if (arg !== proxied) {
      const entries = callsIn(build).filter((c) => c.name === 'linearProxyAnswer').map((c) => c.args[0]?.text);
      expect(entries, 'an in-process Linear caller built its own deps').toEqual(entries.map(() => arg));
    }
  });

});

describe('the Settings routes spend the floor, and the one service (spec §6.7, §10.1; LK11)', () => {
  it('add and check are charged to the floor: an empty request lane and an empty proxy lane stop neither; an empty floor stops each, with no call', async () => {
    const clock = { now: T0 };
    const s = await settingsRig({ clock: () => clock.now });
    try {
      await s.stamp();
      const a: LinearSlotRef = { source: 'file', id: WS.a.id };
      for (const slot of [a, LINEAR_ADD_SLOT]) {
        drain(s.fx.rate, { lane: 'request', slot, calls: 1 });
        drain(s.fx.rate, { lane: 'proxy', slot, calls: 1 });
      }
      expect((await s.req('POST', WORKSPACES, { key: WS.a.key })).statusCode).toBe(200);
      await s.fx.refresher.idle();
      expect((await s.req('POST', `${WORKSPACES}/${WS.a.id}/check`)).statusCode).toBe(200);
      await s.fx.refresher.idle();
      // The slot's floor starts at 50: the add's directory refresh took six calls (the four collections, the project statuses, the initiatives probe), the check one, its directory six.
      expect(drain(s.fx.rate, { lane: 'floor', slot: a, calls: 1 }).n).toBe(50 - 6 - 1 - 6);
      const n = s.calls.length;
      const checked = await s.req('POST', `${WORKSPACES}/${WS.a.id}/check`);
      expect([checked.statusCode, JSON.parse(checked.body)]).toEqual([429, { ok: false, error: 'rate-limited', detail: 'workspace', retryAfterS: 18 }]);
      // The add's key check is charged to the floor of a key not yet named by its workspace (D-7741): its one page here.
      expect(drain(s.fx.rate, { lane: 'floor', slot: LINEAR_ADD_SLOT, calls: 1 }).n).toBe(49);
      const added = await s.req('POST', WORKSPACES, { key: WS.b.key });
      expect([added.statusCode, JSON.parse(added.body)['error']]).toEqual([429, 'rate-limited']);
      expect(s.calls.length, 'a refused act called Linear').toBe(n);
    } finally {
      await s.close();
    }
  });

  it('the add\'s bucket is no workspace\'s: Linear ids are version-4 UUIDs, and it is the nil UUID', () => {
    expect(LINEAR_ADD_SLOT).toEqual({ source: 'file', id: '00000000-0000-0000-0000-000000000000' });
    expect(WS.a.id[14]).toBe('4');
  });

  it('buildServer passes the one service and the one refresher, possibly absent, to the Settings routes', () => {
    const SERVER = path.join(SRC, 'server.ts');
    const settings = callsIn(symbolOf(SERVER, 'buildServer')).filter((c) => c.name === 'registerLinearWorkspaceRoutes')
      .map((c) => c.args.map((a) => a.text).join(', '));
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatch(/\brate: deps\.linearRate \?\? null\b/);
    expect(settings[0]).toMatch(/\brefresher: deps\.linearRefresher \?\? null\b/);
  });
});
