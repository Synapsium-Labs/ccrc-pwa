// Programme limits (2026-12-07 spec §2.4): at most `parallelEpics` (3) epics of a programme have a work run in flight at
// once. Over a real coord.db and the real route (`POST /api/runs`), with the plan declared through the plan route.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { planStorePort } from '../src/coord/planStore.js';
import type { Runner } from '../src/exec.js';
import { DEFAULT_LIMITS, type LimitsMode } from '../../shared/programme-limits.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { seedLegacyProgramme } from './helpers/plan.js';

const TOKEN = 'f'.repeat(64);
const COORD = 'coord-a';
const runner: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
const epic = (key: string, waves: number[], over: Record<string, unknown> = {}) => ({
  key, title: `Epic ${key}`, summary: 's', waves, checkpoints: [{ key: `${key}-c1`, title: 'c', kind: 'acceptance' }], ...over,
});
const OPEN = { program: 'prog-a', title: 'Wave', project: 'project-a', wave: 1, waveOf: 9, claimedBy: COORD, homeProject: 'project-a' };
// e1 takes waves 1 and 2, e2 waves 3 and 4, e3..e5 one wave each (waves 5, 6 and 7).
const PLAN = { home: 'project-a', epics: [epic('e1', [1, 2]), epic('e2', [3, 4]), epic('e3', [5]), epic('e4', [6]),
  epic('e5', [7], { tickets: [{ key: 't5', kind: 'work', title: 'T5', project: 'project-a' }] })] };

let app: FastifyInstance | undefined;
afterEach(async () => { if (app) await app.close(); app = undefined; });

interface W { app: FastifyInstance; coord: CoordStore }
const world = async (mode: LimitsMode, plan = true): Promise<W> => {
  const home = mkTmp('ccrc-epic-parallel-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: `/w/${COORD}`, uuid: `u-${COORD}`,
    started: '1', workspace: COORD, branch: `ws/${COORD}`, base: 'origin/main' })) {
    writeFileSync(path.join(home, '.cc-sessions', `${COORD}.${k}`), v);
  }
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  coord.setLimitsMode(mode, 1);
  app = await buildServer({ ...testDeps(home, runner), mailToken: TOKEN, coord, plan: planStorePort(coord.db) });
  const w = { app, coord };
  if (plan) {
    const r = await app.inject({ method: 'POST', url: `/api/programmes/prog-a/plan?byId=${COORD}&byUuid=u-${COORD}`,
      headers: { 'x-ccrc-mail-token': TOKEN }, payload: PLAN as never });
    expect(r.statusCode, r.body).toBe(200);
  } else {
    seedLegacyProgramme(coord.db, 'prog-a', 'project-a', COORD);
  }
  return w;
};
const open = (w: W, wave: number) => w.app.inject({ method: 'POST', url: '/api/runs', headers: { 'x-ccrc-mail-token': TOKEN },
  payload: { claimedByUuid: `u-${COORD}`, ...OPEN, wave } });
const opens = async (w: W, wave: number): Promise<number> => {
  const r = await open(w, wave);
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { id: number }).id;
};
const would = (w: W) => w.coord.db.prepare('SELECT program, door, code, subject FROM programme_limit_would').all();
const inThree = async (w: W) => ({ e1: await opens(w, 1), e2: await opens(w, 3), e3: await opens(w, 5) });

describe('mode on, limit 3, runs in flight in e1, e2 and e3', () => {
  it('a run in e4 is refused epic-parallel-limit, naming e1, e2 and e3', async () => {
    const w = await world('on'); await inThree(w);
    const r = await open(w, 6);
    expect(r.statusCode).toBe(409);
    const body = r.json() as { refused: string; detail: string };
    expect(body.refused).toBe('epic-parallel-limit');
    expect(body.detail).toMatch(/e1, e2, e3/);
    expect(would(w)).toEqual([{ program: 'prog-a', door: 'work-open', code: 'epic-parallel-limit', subject: 'e4' }]);
  });

  it('a second run in e2 opens', async () => {
    const w = await world('on'); await inThree(w);
    await opens(w, 4);
  });

  it('after e3\'s run closes failed, e4 opens', async () => {
    const w = await world('on'); const ids = await inThree(w);
    w.coord.db.prepare("UPDATE runs SET state = 'failed' WHERE id = ?").run(ids.e3);
    await opens(w, 6);
  });

  it('a started ticket in e5 with no open run does not count', async () => {
    const w = await world('on');
    await opens(w, 1); await opens(w, 3);
    w.coord.db.prepare("UPDATE plan_tickets SET state = 'started' WHERE key = 't5'").run();
    await opens(w, 6);
  });

  it('a retried open of an existing run answers the dup', async () => {
    const w = await world('on'); const ids = await inThree(w);
    w.coord.setProgrammeLimits('prog-a', { ...DEFAULT_LIMITS, parallelEpics: 1 }, 'op', 1);
    expect(await opens(w, 5)).toBe(ids.e3);
  });

  it('with the limit lowered to 1, the open runs are untouched and a new run in e1 opens', async () => {
    const w = await world('on'); const ids = await inThree(w);
    w.coord.setProgrammeLimits('prog-a', { ...DEFAULT_LIMITS, parallelEpics: 1 }, 'op', 1);
    const states = w.coord.db.prepare('SELECT id, state FROM runs ORDER BY id').all();
    expect(states.map((s) => (s as { id: number }).id)).toEqual([ids.e1, ids.e2, ids.e3]);
    await opens(w, 2);
    expect(w.coord.db.prepare('SELECT id, state FROM runs WHERE id <= ? ORDER BY id').all(ids.e3)).toEqual(states);
  });

  it('a programme with no plan is never refused', async () => {
    const w = await world('on', false);
    w.coord.setProgrammeLimits('prog-a', { ...DEFAULT_LIMITS, parallelEpics: 1 }, 'op', 1);
    await opens(w, 1); await opens(w, 2); await opens(w, 3);
    expect(would(w)).toEqual([]);
  });
});

describe('mode shadow', () => {
  it('e4 opens and one would-row is recorded', async () => {
    const w = await world('shadow'); await inThree(w);
    await opens(w, 6);
    expect(would(w)).toEqual([{ program: 'prog-a', door: 'work-open', code: 'epic-parallel-limit', subject: 'e4' }]);
  });
});

describe('mode off', () => {
  it('e4 opens and nothing is recorded', async () => {
    const w = await world('off'); await inThree(w);
    await opens(w, 6);
    expect(would(w)).toEqual([]);
  });
});
