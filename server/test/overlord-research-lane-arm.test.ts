// Overlord W2r PR 3, Task 7 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C95): the
// `overlord-research` row of the Shadow lanes card. Seeded shadow by the research migration, gated by a static
// text until the research lane's last pull request: Live refuses `lane-gated` with that text and writes nothing; with the gate
// lifted through the decider's seam, Live without a signed-in operator is `sign-in-unarmed`; Shadow, the one-tap off, is never
// refused, dark included. The card's door (`POST /api/coord/lane-arm`) on a bare Fastify, as `lane-arm-route.test.ts` stands it up.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Bus } from '../src/bus.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import { decideLaneArmPost, laneArmRowViewOf } from '../src/coord/laneArm.js';
import { LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT, OVERLORD_RESEARCH_LANE, TURN_REPORT_LANE, laneArmGate, laneArmLive } from '../../shared/lane-arm.js';
import { RESEARCH_PROJECT } from '../../shared/research.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => { while (apps.length) await apps.pop()!.close(); });

const SIGNED_IN: GateDecision = { allow: true, verdict: 'ok', reason: 'session', device: null };
const setup = async (o: { auth?: boolean; session?: GateDecision } = {}) => {
  const home = mkTmp('ccrc-research-lane-arm-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home);
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled: o.auth ?? true }, coord };
  const session = o.session ?? SIGNED_IN;
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), () => session, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
  apps.push(app);
  return { app, coord };
};
const post = (app: FastifyInstance, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/coord/lane-arm', payload });
const LANE = OVERLORD_RESEARCH_LANE;
const NO_BASELINE = { ok: true, exists: false, at: null } as const;

describe('the overlord-research row (C95)', () => {
  it('is the research project\'s name, the row after the turn report, gated with its static text, and never live while gated', () => {
    expect(LANE).toBe(RESEARCH_PROJECT);
    // Appended after the turn report's row; a later row (the produced clock's, collaboration 6.1 A) appends after it.
    expect(LANE_ARM_LANES.indexOf(LANE)).toBe(LANE_ARM_LANES.indexOf(TURN_REPORT_LANE) + 1);
    expect(LANE_ARM_SHADOW_LOGS[LANE]).toBeNull();
    const gate = laneArmGate(LANE);
    expect(gate).not.toBeNull();
    expect(gate).toBe(LANE_ARM_TEXT.rows[LANE].gate);
    expect(gate).toMatch(/history store skips the research project/);
    expect(gate).toMatch(/history door refuses it/);
    expect(laneArmLive('live', gate)).toBe(false);
    expect(laneArmLive('live', null)).toBe(true);
  });

  it('a fresh database seeds it shadow, never written', async () => {
    const { coord } = await setup();
    expect(coord.laneArmSetting(LANE)).toEqual({ kind: 'row', choice: 'shadow', updatedAt: 0, importedAt: null, imported: null });
  });

  it('Live is refused lane-gated with the gate text, signed in or not, and the row stays shadow', async () => {
    for (const o of [{}, { auth: false }, { auth: true, session: NO_SESSION }]) {
      const { app, coord } = await setup(o);
      const res = await post(app, { lane: LANE, choice: 'live', confirm: `${LANE}:shadow:0` });
      expect(res.statusCode).toBe(REFUSAL_STATUS['lane-gated']);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ ok: false, error: 'lane-gated', detail: laneArmGate(LANE) });
      expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
    }
  });

  it('with the gate lifted through the decider\'s seam, Live without a signed-in operator is sign-in-unarmed', async () => {
    const { coord } = await setup();
    const row = laneArmRowViewOf(LANE, coord.laneArmSetting(LANE));
    expect(decideLaneArmPost({ request: { lane: LANE, choice: 'live' }, row, signedIn: false, baseline: NO_BASELINE, gate: null }))
      .toEqual({ kind: 'sign-in-unarmed' });
    expect(decideLaneArmPost({ request: { lane: LANE, choice: 'live' }, row, signedIn: true, baseline: NO_BASELINE, gate: null }))
      .toMatchObject({ kind: 'confirm' });
    // And with the gate standing the gate answers first, whoever asks.
    expect(decideLaneArmPost({ request: { lane: LANE, choice: 'live' }, row, signedIn: false, baseline: NO_BASELINE }))
      .toEqual({ kind: 'gated', reason: laneArmGate(LANE) });
  });

  it('Shadow, the one-tap off, is accepted dark and armed without a session', async () => {
    for (const o of [{ auth: false }, { auth: true, session: NO_SESSION }]) {
      const { app, coord } = await setup(o);
      const res = await post(app, { lane: LANE, choice: 'shadow' });
      expect(res.statusCode).toBe(200);
      expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow' });
    }
  });

  it('a row stored live reads shadow while its gate stands: the door\'s reading', async () => {
    const { coord } = await setup();
    coord.setLaneArm(LANE, 'live', 9);
    expect(laneArmRowViewOf(LANE, coord.laneArmSetting(LANE))).toMatchObject({ stored: 'live', live: false });
    expect(laneArmRowViewOf(LANE, coord.laneArmSetting(LANE), null)).toMatchObject({ stored: 'live', live: true });
  });
});
