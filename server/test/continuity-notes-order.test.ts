// The note doors' order (collaboration section 3, fix round 1 F11; review 5147 F7): each door awaits the caller's registry
// incarnation (`callerIncarnation`) BEFORE its first measure, so everything from the first store read to the write is
// synchronous and no other request runs between a measure and its write. A door that moved the await after its measure
// would read the registry after it had measured: these cases log every registry read and every measure in the order they
// happen, and red on any registry read after the first measure. POST and GET `/notes` and POST `/handover`, through
// `buildServer`, on a registry row with a `.child` mark and on one without. Fixture HOMEs only; neutral names.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { CoordStore } from '../src/coord/store.js';
import type { FleetIO } from '../src/io.js';
import { ID_GATE_TOKEN, appFor, recorder, seedRow, storedRun } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { fakeTime } from './fakeTime.js';

const ID = 'lane-a-project-a';
const COORD = 'lane-b-project-a';
const UUID = '11111111-2222-3333-4444-555555555555';
/** The store reads a note door measures with: the live notes, a revised note, the generations. */
const MEASURES = ['liveNotes', 'noteById', 'liveGenerations'] as const;

let home: string;
let app: FastifyInstance | undefined;
let coord: CoordStore | undefined;
const time = fakeTime();

beforeEach(() => { home = mkTmp('ccrc-notes-order-'); });
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  coord?.db.close();
  coord = undefined;
  removeTmpFixtures();
});

/** The app over a FleetIO that logs each registry read, and a store that logs each measure, into one ordered log. */
async function logged(): Promise<{ a: FastifyInstance; log: string[]; c: CoordStore }> {
  const log: string[] = [];
  const base = testDeps(home, recorder().run);
  const registry = base.cfg.registryDir;
  const io = new Proxy(base.io, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver) as unknown;
      if (typeof v !== 'function') return v;
      return (...args: unknown[]) => {
        if (typeof args[0] === 'string' && args[0].startsWith(registry)) log.push(`registry:${String(prop)}`);
        return (v as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  }) as FleetIO;
  const r = await appFor(home, recorder().run, { time: time.ports, io });
  coord = r.coord;
  for (const m of MEASURES) {
    const f = (r.coord[m] as (...a: unknown[]) => unknown).bind(r.coord);
    Object.assign(r.coord, { [m]: (...args: unknown[]) => { log.push(`measure:${m}`); return f(...args); } });
  }
  await r.app.ready();
  app = r.app;
  return { a: r.app, log, c: r.coord };
}

/** Every registry read came before the door's first measure, and the door did measure. */
function expectIncarnationFirst(log: readonly string[], door: string): void {
  const first = log.findIndex((l) => l.startsWith('measure:'));
  expect(first, `${door} measured nothing: ${log.join(' ')}`).toBeGreaterThanOrEqual(0);
  expect(log.slice(first).filter((l) => l.startsWith('registry:')), `${door}: a registry read after the first measure: ${log.join(' ')}`).toEqual([]);
  expect(log.slice(0, first).some((l) => l.startsWith('registry:')), `${door}: no registry read before the measure`).toBe(true);
}

const H = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
describe.each(['child', 'plain'] as const)('each note door reads the incarnation before its first measure, on a %s row (F11, review 5147 F7)', (variant) => {
  const seed = (c: CoordStore): number => {
    const run = storedRun(c, { state: 'working', sessionId: ID, claimedBy: COORD });
    seedRow(home, ID, { uuid: UUID, project: 'project-a', ...(variant === 'child' ? { child: String(run) } : {}) });
    return run;
  };

  it('POST /notes', async () => {
    const { a, log, c } = await logged();
    const run = seed(c);
    log.length = 0;
    const res = await a.inject({
      method: 'POST', url: `/api/sessions/${ID}/notes`, headers: H,
      payload: { byId: ID, byUuid: UUID, key: { kind: 'run', id: run }, kind: 'thread', waitsOn: 'the review', next: 'rule on it' },
    });
    expect(res.statusCode, res.body).toBe(202);
    expectIncarnationFirst(log, 'POST /notes');
  });

  it('GET /notes', async () => {
    const { a, log, c } = await logged();
    seed(c);
    log.length = 0;
    const res = await a.inject({ method: 'GET', url: `/api/sessions/${ID}/notes?${new URLSearchParams({ byId: ID, byUuid: UUID })}`, headers: H });
    expect(res.statusCode, res.body).toBe(200);
    expectIncarnationFirst(log, 'GET /notes');
  });

  it('POST /handover (refused not-asked here: the order is the same on every answer)', async () => {
    const { a, log, c } = await logged();
    const run = seed(c);
    log.length = 0;
    const res = await a.inject({
      method: 'POST', url: `/api/sessions/${ID}/handover`, headers: H,
      payload: { byId: ID, byUuid: UUID, threads: [{ ref: { kind: 'run', id: run }, waitsOn: '', next: 'land it' }], cautions: [], tone: 'plain' },
    });
    expect(res.statusCode, res.body).toBeGreaterThanOrEqual(200);
    expectIncarnationFirst(log, 'POST /handover');
  });
});
