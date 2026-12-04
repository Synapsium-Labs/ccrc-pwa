// The adaptive run cap's lane as the watcher wires it (collaboration design 2026-12-01 section 5, plan
// 2026-12-04-overlord-collab-adaptive-cap Task 9; review 4949 F2, review 4979 F4). `adaptive-cap-lane.test.ts` hands the lane
// fakes; here a real `FleetWatcher` with a real store builds the lane with its live readers, and each reader's source is
// stubbed at the member the watcher reads, so a reader wired to the wrong source, or to a constant, writes the wrong row.
// Each value a reader passes on is one only that source holds: the wake gate's floor is not the default, the fleet listing's
// time is not the pass's, and the test queue's answer depends on the time it is asked at. The last case drives the poll
// (`tick`), so the schedule call that runs the pass is run too.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { WAKE_GATE_DEFAULT } from '../src/coord/wakeBudget.js';
import { NotifyLog } from '../src/notifylog.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';

const MIN = 60_000;
const NOW = Date.parse('2026-12-04T12:00:00Z');

afterEach(() => { vi.restoreAllMocks(); });

type TestQueue = { kind: 'measured'; waiting: number; oldestSince: number | null };

/** The members the watcher's readers ask, as the stubs answer them. */
interface Sources {
  memory: { level: string; headroomBytes: number | null };
  fleet: { listedAt: number; sessions: unknown[] } | null;
  provider: { at: number; failures: { account: string; failAts: number[] }[] } | null;
  testQueue: (at: number) => TestQueue;
}

const CALM: Sources = {
  memory: { level: 'ok', headroomBytes: null },
  fleet: { listedAt: NOW, sessions: [] },
  provider: { at: NOW, failures: [] },
  testQueue: () => ({ kind: 'measured', waiting: 0, oldestSince: null }),
};

/** A session whose last end, a minute before `at`, was an out-of-memory kill. */
const oomAt = (at: number): unknown[] => [{ id: 'sess-a', lastEnd: { at: at - MIN, cause: 'oom' } }];

interface Rigged {
  w: FleetWatcher;
  coord: CoordStore;
  pass: (now: number) => void;
  testQueue: ReturnType<typeof vi.fn>;
}

/** A real watcher at ceiling 8 over these sources, with `cfg` laid over the test config. */
function watcherWith(over: Partial<Sources>, cfg: Partial<Deps['cfg']> = {}): Rigged {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const home = mkTmp('ccrc-adaptive-cap-watcher-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  coord.setCaps({ maxConcurrentWorkers: 8 });
  const base = testDeps(home);
  const deps: Deps = { ...base, cfg: { ...base.cfg, ...cfg }, coord, notifyLog: new NotifyLog(path.join(home, '.ccrc', 'notify.json')) };
  const w = quietAtTestEnd(new FleetWatcher(deps, new Bus(), 2000, path.join(home, 'state-cache.json')));
  const s: Sources = { ...CALM, ...over };
  const inner = w as unknown as {
    pressureLane: { memoryReading: () => unknown; testQueueReading: (at: number) => unknown };
    providerRetry: { failureSnapshot: () => unknown };
    adaptiveCapPass: (now: number) => void;
  };
  const testQueue = vi.fn(s.testQueue);
  vi.spyOn(inner.pressureLane, 'memoryReading').mockImplementation(() => s.memory);
  vi.spyOn(inner.pressureLane, 'testQueueReading').mockImplementation(testQueue);
  vi.spyOn(inner.providerRetry, 'failureSnapshot').mockImplementation(() => s.provider);
  vi.spyOn(w, 'currentFleetListing').mockImplementation(() => s.fleet as never);
  return { w, coord, pass: (now) => inner.adaptiveCapPass(now), testQueue };
}

/** One watcher pass of the adaptive lane at `NOW`; the row it leaves. */
function passWith(over: Partial<Sources>, cfg: Partial<Deps['cfg']> = {}): ReturnType<CoordStore['adaptiveCapRead']> {
  const r = watcherWith(over, cfg);
  r.pass(NOW);
  return r.coord.adaptiveCapRead();
}

describe('the watcher wires the adaptive lane to its live readers', () => {
  it('memory from the pressure lane, and the out-of-memory end from the fleet listing', () => {
    const row = passWith({ memory: { level: 'warn', headroomBytes: null }, fleet: { listedAt: NOW, sessions: oomAt(NOW) } });
    expect(row).toMatchObject({ kind: 'row', row: { effective: 4, ceiling: 8, move: 'lower', signals: ['memory', 'oom-end'] } });
  });

  it('the fleet listing\'s own time: a listing older than the evidence bound says nothing, so its out-of-memory end does not fire', () => {
    const stale = NOW - 6 * MIN;
    const row = passWith({ memory: { level: 'warn', headroomBytes: null }, fleet: { listedAt: stale, sessions: oomAt(NOW) } });
    expect(row, 'memory alone moves nothing').toEqual({ kind: 'absent' });
  });

  it('provider failures from the provider ladder\'s snapshot, and the test queue from the pressure lane, asked at the pass\'s time', () => {
    const r = watcherWith({
      provider: { at: NOW, failures: [{ account: 'lane-a', failAts: [NOW - MIN] }, { account: 'lane-b', failAts: [NOW - MIN] }] },
      // a run waiting past the bound only when asked at the pass's own time: asked at any other, nothing waits
      testQueue: (at) => (at === NOW ? { kind: 'measured', waiting: 1, oldestSince: NOW - 11 * MIN } : { kind: 'measured', waiting: 0, oldestSince: null }),
    });
    r.pass(NOW);
    expect(r.testQueue).toHaveBeenCalledWith(NOW);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, signals: ['provider-overload', 'test-queue'] } });
  });

  it('the headroom floor from the wake gate\'s config, not its default: a slice below the configured floor is memory', () => {
    const floor = 2 * WAKE_GATE_DEFAULT.headroomMinBytes;
    const between = { level: 'ok', headroomBytes: Math.round(1.5 * WAKE_GATE_DEFAULT.headroomMinBytes) };
    const configured = passWith({ memory: between, fleet: { listedAt: NOW, sessions: oomAt(NOW) } },
      { wakeGate: { ...WAKE_GATE_DEFAULT, headroomMinBytes: floor } } as Partial<Deps['cfg']>);
    expect(configured).toMatchObject({ kind: 'row', row: { signals: ['memory', 'oom-end'] } });
    // CONTROL: the same slice under the default floor is not low, so the out-of-memory end stands alone and nothing moves.
    expect(passWith({ memory: between, fleet: { listedAt: NOW, sessions: oomAt(NOW) } })).toEqual({ kind: 'absent' });
  });

  it('a calm box writes no row', () => {
    expect(passWith({})).toEqual({ kind: 'absent' });
  });

  it('the poll runs the pass on its schedule row: one tick lowers the cap over the same readers, and the lane\'s stamp is the watcher\'s', async () => {
    const t0 = Date.now();
    const r = watcherWith({ memory: { level: 'warn', headroomBytes: null }, fleet: { listedAt: t0, sessions: oomAt(t0) } });
    expect(r.w.adaptiveLanePass(), 'no pass before the first tick').toBeNull();
    await r.w.tick();
    await new Promise((done) => setImmediate(done));
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, signals: ['memory', 'oom-end'] } });
    expect(r.w.adaptiveLanePass()).toBeGreaterThanOrEqual(t0);
  });
});
