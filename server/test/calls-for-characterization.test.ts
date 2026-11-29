// Characterization of the three readers of `coordinator_calls` (Overlord W2, act reads): the waiting view's `calls` and
// `callsCleared`, the run page's `calls` (`GET /api/runs/:id/record`) and the digest's `big-call` lines and `totals.calls`.
// Green on the code as it stands, so a later move of the three onto one pure decider proves it changed nothing, byte for
// byte. Exact literals, a fixed clock, order pinned as well as content. Neutral names only (prog-a, lane-a, project-a).
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { waitingViewOf } from '../src/coord/ledgersRoutes.js';
import { buildDigest } from '../src/coord/digest.js';
import type { NewCall } from '../src/coord/coordCalls.js';
import { ID_GATE_TOKEN, recorder } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = Date.parse('2026-11-20T12:00:00Z');
const H = 3_600_000;
const D = 24 * H;
/** A GitHub-token-shaped string: 36 alphanumerics after the `ghp_` head. The masker must never let it through. */
const TOKEN = `ghp_${'a1B2c3D4e5F6g7H8i9J0'}${'k1L2m3N4o5P6q7R8'}`;

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
  removeTmpFixtures();
});

const call = (over: Partial<NewCall>): NewCall => ({
  class: 'routine', runId: null, question: 'Which fixture name?', options: ['demo-w1', 'demo-w2'], chosen: 'demo-w1',
  why: 'The shorter name reads better.', reversible: true, wakeOn: null, ...over,
});

interface Seeded { coord: CoordStore; app: FastifyInstance; runId: number; ids: Record<string, number> }

/** Seven calls on prog-a, all through the store's own writers, at fixed times before NOW. */
async function seed(): Promise<Seeded> {
  const home = mkTmp('ccrc-calls-char-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const runId = (coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
  const ids: Record<string, number> = {};
  ids['routine'] = coord.insertCall('prog-a', 'coord-a', call({ runId }), 'build-1', NOW - 5 * H);
  ids['bigRun'] = coord.insertCall('prog-a', 'coord-a', call({
    class: 'big', runId, question: `Use the token ${TOKEN} for the push?`, options: ['yes', `no, keep ${TOKEN}`],
    chosen: `Used ${TOKEN}`, why: 'Nothing else could push.', reversible: false,
  }), 'build-1', NOW - 4 * H);
  ids['block'] = coord.insertCall('prog-a', 'coord-a', call({
    class: 'block', runId, question: null, options: null, chosen: 'Parked the thread', why: 'Disk is full.', wakeOn: 'disk',
  }), 'build-1', NOW - 3 * H);
  ids['seen'] = coord.insertCall('prog-a', 'coord-a', call({ class: 'big', question: 'Seen call?', chosen: 'Seen choice', why: 'Seen why.', reversible: false }), 'build-1', NOW - 2 * D);
  ids['overturned'] = coord.insertCall('prog-a', 'coord-b', call({ class: 'big', question: 'Overturned call?', chosen: 'Overturned choice', why: 'Overturned why.', reversible: false }), 'build-1', NOW - 3 * D);
  ids['old'] = coord.insertCall('prog-b', 'coord-b', call({ class: 'big', question: 'Old call?', chosen: 'Old choice', why: 'Old why.', reversible: false }), 'build-1', NOW - 8 * D);
  ids['bigOpen'] = coord.insertCall('prog-b', 'coord-b', call({ class: 'big', question: null, options: null, chosen: 'Plain choice', why: 'Plain why.', reversible: true }), null, NOW - 1 * H);
  expect(coord.markCallSeen(ids['seen']!, NOW - 1 * D)).toBe('seen');
  coord.overturnCallTx(ids['overturned']!, `Wrong, do not use ${TOKEN}`, NOW - 12 * H);
  return { coord, app, runId, ids };
}

describe('coordinator_calls readers, as they stand', () => {
  it('the waiting view: open big calls newest first, cleared ones by clearedAt newest first, texts masked', async () => {
    const s = await seed();
    const w = waitingViewOf(s.coord, NOW, () => 'alive', () => ({ kind: 'unmeasured' }));
    expect({ calls: w.calls, callsCleared: w.callsCleared }).toEqual(EXPECTED_WAITING);
  });

  it('the run page GET /api/runs/:id/record: every class that names the run, oldest first, texts masked', async () => {
    const s = await seed();
    const res = await s.app.inject({ method: 'GET', url: `/api/runs/${s.runId}/record` });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { calls: unknown }).calls).toEqual(expectedRunCalls(s.runId));
  });

  it('the digest: only big calls in the window are lines, oldest first, with the totals', async () => {
    const s = await seed();
    const built = buildDigest(s.coord, NOW - 9 * D, NOW + H);
    if (!built.ok) throw new Error(built.detail);
    expect(built.digest.lines.filter((l) => l.rowKind === 'call')).toEqual(EXPECTED_DIGEST_LINES);
    expect(built.digest.totals.calls).toBe(5);
  });
});

const OPT = ['demo-w1', 'demo-w2'];

const EXPECTED_WAITING = {
  calls: [
    { id: 7, program: 'prog-b', runId: null, madeBy: 'coord-b', class: 'big', question: null, options: null, chosen: 'Plain choice', why: 'Plain why.', reversible: true, wakeOn: null, at: NOW - 1 * H, seenAt: null, overturnedAt: null, overturnNote: null },
    { id: 2, program: 'prog-a', runId: 1, madeBy: 'coord-a', class: 'big', question: 'Use the token [REDACTED] for the push?', options: ['yes', 'no, keep [REDACTED]'], chosen: 'Used [REDACTED]', why: 'Nothing else could push.', reversible: false, wakeOn: null, at: NOW - 4 * H, seenAt: null, overturnedAt: null, overturnNote: null },
  ],
  callsCleared: [
    { id: 5, program: 'prog-a', runId: null, madeBy: 'coord-b', class: 'big', question: 'Overturned call?', options: OPT, chosen: 'Overturned choice', why: 'Overturned why.', reversible: false, wakeOn: null, at: NOW - 3 * D, seenAt: null, overturnedAt: NOW - 12 * H, overturnNote: 'Wrong, do not use [REDACTED]', clearedAt: NOW - 12 * H },
    { id: 6, program: 'prog-b', runId: null, madeBy: 'coord-b', class: 'big', question: 'Old call?', options: OPT, chosen: 'Old choice', why: 'Old why.', reversible: false, wakeOn: null, at: NOW - 8 * D, seenAt: null, overturnedAt: null, overturnNote: null, clearedAt: NOW - 1 * D },
    { id: 4, program: 'prog-a', runId: null, madeBy: 'coord-a', class: 'big', question: 'Seen call?', options: OPT, chosen: 'Seen choice', why: 'Seen why.', reversible: false, wakeOn: null, at: NOW - 2 * D, seenAt: NOW - 1 * D, overturnedAt: null, overturnNote: null, clearedAt: NOW - 1 * D },
  ],
};

const expectedRunCalls = (runId: number): unknown => [
  { id: 1, program: 'prog-a', runId, madeBy: 'coord-a', class: 'routine', question: 'Which fixture name?', options: OPT, chosen: 'demo-w1', why: 'The shorter name reads better.', reversible: true, wakeOn: null, at: NOW - 5 * H, seenAt: null, overturnedAt: null, overturnNote: null },
  { id: 2, program: 'prog-a', runId, madeBy: 'coord-a', class: 'big', question: 'Use the token [REDACTED] for the push?', options: ['yes', 'no, keep [REDACTED]'], chosen: 'Used [REDACTED]', why: 'Nothing else could push.', reversible: false, wakeOn: null, at: NOW - 4 * H, seenAt: null, overturnedAt: null, overturnNote: null },
  { id: 3, program: 'prog-a', runId, madeBy: 'coord-a', class: 'block', question: null, options: null, chosen: 'Parked the thread', why: 'Disk is full.', reversible: true, wakeOn: 'disk', at: NOW - 3 * H, seenAt: null, overturnedAt: null, overturnNote: null },
];

const line = (id: number, coordinator: string, at: number, text: string, answer: string, reason: string, corrected: boolean) =>
  ({ rowKind: 'call', id, kind: 'big-call', at, coordinator, childId: '', text, tool: null, class: null, answer, reason, corrected });

const EXPECTED_DIGEST_LINES = [
  line(6, 'coord-b', NOW - 8 * D, 'Old call?', 'Old choice', 'Old why.', false),
  line(5, 'coord-b', NOW - 3 * D, 'Overturned call?', 'Overturned choice', 'Overturned why.', true),
  line(4, 'coord-a', NOW - 2 * D, 'Seen call?', 'Seen choice', 'Seen why.', false),
  line(2, 'coord-a', NOW - 4 * H, 'Use the token [REDACTED] for the push?', 'Used [REDACTED]', 'Nothing else could push.', false),
  line(7, 'coord-b', NOW - 1 * H, '', 'Plain choice', 'Plain why.', false),
];
