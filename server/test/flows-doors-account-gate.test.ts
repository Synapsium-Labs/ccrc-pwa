// Kit wave 15 PR A (`flows-doors-account-gate`, plan 2026-12-03 Decision 5): the Flows writes ask the account gate, through
// the real doors (`server/src/flows/routes.ts`), the real gate (`accounts/gate.ts`) and a real coord.db in a fixture home.
// The gate's two outside reads are doubles: the session question answers by the cookie, and the step-up passes only a
// cookie the test has stepped up. Each case names the guard it goes red for.
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createAccountGate } from '../src/accounts/gate.js';
import { parseCookies, SESSION_COOKIE } from '../src/auth/cookie.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { decideDefault } from '../src/flows/doors.js';
import { registerFlowsRoutes } from '../src/flows/routes.js';
import { findTemplate } from '../src/flows/templates.js';
import { refuseRoute } from '../src/refuse.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const CONSOLE = 'https://console.example.test';
const COOKIE = `${SESSION_COOKIE}=session-a`;

let apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; steppedUp: Set<string> }

function rig(o: { enabled?: boolean } = {}): Rig {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-gate-'), '.ccrc', 'coord.db')));
  const steppedUp = new Set<string>();
  const gate = createAccountGate({
    enabled: o.enabled ?? true, origin: CONSOLE,
    sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) !== undefined
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    fleetState: () => ({ ccdVerbs: [] }),
    stepUp: {
      requireRecentAssertion: () => (req, reply) => {
        const t = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
        if (t !== undefined && steppedUp.has(t)) return false;
        void refuseRoute(reply, 'step-up-required');
        return true;
      },
    },
  });
  const app = Fastify({ logger: false });
  registerFlowsRoutes(app, { coord, gate, now: () => 1_000 });
  apps.push(app);
  return { app, coord, steppedUp };
}

/** A published copy of the shipped template, made through the store (no door), so a case starts from a flow it did not
 *  have to write through the gate under test. */
function seedPublished(coord: CoordStore): number {
  const t = findTemplate('ccrc');
  if (t === undefined) throw new Error('the ccrc template is not shipped');
  const id = coord.createFlow(t.doc, { template: t.id, version: t.version }, 1);
  const done = coord.publishFlow(id, t.doc, 2);
  if (!done.ok) throw new Error('the seed did not publish');
  return id;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
async function call(r: Rig, method: Method, url: string, payload?: object, cookie?: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await r.app.inject({
    method, url, ...(payload === undefined ? {} : { payload }), headers: cookie === undefined ? {} : { cookie },
  });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
}

/** The five writes, each with a body that would succeed past the gate. */
const writes = (id: number): readonly (readonly [Method, string, object | undefined])[] => [
  ['POST', '/api/flows', { template: 'ccrc' }],
  ['PUT', `/api/flows/${id}/draft`, { doc: findTemplate('ccrc')!.doc }],
  ['POST', `/api/flows/${id}/publish`, { doc: findTemplate('ccrc')!.doc }],
  ['PUT', '/api/flows/default', { flowId: id }],
  ['DELETE', `/api/flows/${id}`, undefined],
];

/** What a write could have moved: the flows, their versions, and the default. */
const snapshot = (coord: CoordStore): string => {
  const list = coord.listFlows();
  if (!list.ok) throw new Error(list.detail);
  return JSON.stringify({ flows: list.value, def: coord.readDefaultFlow() });
};

describe('the Flows writes ask the account gate (Kit wave 15 PR A)', () => {
  // Red when any write loses its gate call: that write then acts dark and the store moves.
  it('each of the five writes refuses auth-off while sign-in is dark, and the store is unchanged', async () => {
    const r = rig({ enabled: false });
    const id = seedPublished(r.coord);
    const before = snapshot(r.coord);
    for (const [method, url, payload] of writes(id)) {
      const got = await call(r, method, url, payload, COOKIE);
      expect(got.status, `${method} ${url}`).toBe(501);
      expect(got.body, `${method} ${url}`).toMatchObject({ ok: false, error: 'auth-off' });
    }
    expect(snapshot(r.coord)).toBe(before);
  });

  // Red when any write loses its gate call: with sign-in armed and no session, that write would act.
  it('each of the five writes refuses unauthenticated with no session, and the store is unchanged', async () => {
    const r = rig();
    const id = seedPublished(r.coord);
    const before = snapshot(r.coord);
    for (const [method, url, payload] of writes(id)) {
      const got = await call(r, method, url, payload);
      expect(got.status, `${method} ${url}`).toBe(401);
      expect(got.body, `${method} ${url}`).toMatchObject({ ok: false, error: 'unauthenticated' });
    }
    expect(snapshot(r.coord)).toBe(before);
  });

  // Red when publish's step-up is dropped: a session that has not stepped up would publish version 2.
  it('publish refuses step-up-required without a fresh step-up, and publishes with one', async () => {
    const r = rig();
    const id = seedPublished(r.coord);
    const shown = { doc: findTemplate('ccrc')!.doc };
    const refused = await call(r, 'POST', `/api/flows/${id}/publish`, shown, COOKIE);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ ok: false, error: 'step-up-required' });
    expect(r.coord.readFlow(id)).toMatchObject({ ok: true, value: { versions: [{ version: 1 }] } });
    r.steppedUp.add('session-a');
    expect(await call(r, 'POST', `/api/flows/${id}/publish`, shown, COOKIE)).toEqual({ status: 200, body: { ok: true, version: 2 } });
  });

  // Red when the default's second ask loses its step-up (D-9305): a session that has not stepped up would set the default.
  it('setting the default to a flow refuses step-up-required without a fresh step-up, and sets it with one', async () => {
    const r = rig();
    const id = seedPublished(r.coord);
    const refused = await call(r, 'PUT', '/api/flows/default', { flowId: id }, COOKIE);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ ok: false, error: 'step-up-required' });
    expect(r.coord.readDefaultFlow()).toBeNull();
    r.steppedUp.add('session-a');
    expect(await call(r, 'PUT', '/api/flows/default', { flowId: id }, COOKIE)).toEqual({ status: 200, body: { ok: true, defaultFlowId: id } });
    expect(r.coord.readDefaultFlow()).toBe(id);
  });

  // Red when the widen rule moves or flips (review 4863 F8a): the default door's step-up is decided in L1, and the route
  // only acts on `widens`.
  it('decideDefault says a named flow widens and a cleared default does not', () => {
    expect(decideDefault({ flowId: 7 })).toEqual({ ok: true, flowId: 7, widens: true });
    expect(decideDefault({ flowId: null })).toEqual({ ok: true, flowId: null, widens: false });
    expect(decideDefault({ flowId: 0 })).toMatchObject({ ok: false, refusal: 'bad-request' });
  });

  // Red when a step-up is added to a narrowing or a draft: each of these would then answer step-up-required.
  it('a new flow, a draft, clearing the default and a delete pass with a session and no step-up', async () => {
    const r = rig();
    const id = seedPublished(r.coord);
    r.coord.setDefaultFlow(id);
    const made = await call(r, 'POST', '/api/flows', { template: 'ccrc' }, COOKIE);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const draft = await call(r, 'PUT', `/api/flows/${id}/draft`, { doc: findTemplate('ccrc')!.doc }, COOKIE);
    expect(draft.status, JSON.stringify(draft.body)).toBe(200);
    expect(await call(r, 'PUT', '/api/flows/default', { flowId: null }, COOKIE)).toEqual({ status: 200, body: { ok: true, defaultFlowId: null } });
    expect(await call(r, 'DELETE', `/api/flows/${made.body['id'] as number}`, undefined, COOKIE)).toEqual({ status: 200, body: { ok: true } });
  });

  // Wave 8's refusal stands behind the gate (plan Decision 7): red when the gate's pass skips the pinned check.
  it('a delete of a flow a programme pins still answers flow-pinned behind the gate, and deletes nothing', async () => {
    const r = rig();
    const id = seedPublished(r.coord);
    r.coord.setDefaultFlow(id);
    r.coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'lane-a-project-a' });
    const del = await call(r, 'DELETE', `/api/flows/${id}`, undefined, COOKIE);
    expect(del).toEqual({ status: 409, body: { ok: false, error: 'flow-pinned', detail: 'pinned by 1 programme' } });
    expect(r.coord.readFlow(id)).toMatchObject({ ok: true, value: { versions: [{ version: 1 }] } });
  });

  // Red when a read gains the gate: it would then answer auth-off dark.
  it('the four reads answer while sign-in is dark, with no session', async () => {
    const r = rig({ enabled: false });
    const id = seedPublished(r.coord);
    for (const url of ['/api/flows', `/api/flows/${id}`, `/api/flows/${id}/versions/1`, `/api/flows/${id}/programmes`]) {
      expect((await call(r, 'GET', url)).status, url).toBe(200);
    }
  });
});
