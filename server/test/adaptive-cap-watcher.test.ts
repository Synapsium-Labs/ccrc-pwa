// The adaptive run cap's lane as the watcher wires it (collaboration design 2026-12-01 section 5, plan
// 2026-12-04-overlord-collab-adaptive-cap Task 9; review 4949 F2). `adaptive-cap-lane.test.ts` hands the lane fakes; here a
// real `FleetWatcher` with a real store builds the lane with its live readers, and each reader's source is stubbed at the
// member the watcher reads, so a reader wired to the wrong source, or to a constant, writes the wrong row.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';

const MIN = 60_000;
const NOW = Date.parse('2026-12-04T12:00:00Z');

afterEach(() => { vi.restoreAllMocks(); });

/** The members the watcher's readers ask, as the stubs answer them. */
interface Sources {
  memory: { level: string; headroomBytes: number | null };
  fleet: { listedAt: number; sessions: unknown[] } | null;
  provider: { at: number; failures: { account: string; failAts: number[] }[] } | null;
  testQueue: { kind: 'measured'; waiting: number; oldestSince: number | null };
}

const CALM: Sources = {
  memory: { level: 'ok', headroomBytes: null },
  fleet: { listedAt: NOW, sessions: [] },
  provider: { at: NOW, failures: [] },
  testQueue: { kind: 'measured', waiting: 0, oldestSince: null },
};

/** One watcher pass of the adaptive lane at ceiling 8 over these sources; the row it leaves. */
function passWith(over: Partial<Sources>): ReturnType<CoordStore['adaptiveCapRead']> {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const home = mkTmp('ccrc-adaptive-cap-watcher-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  coord.setCaps({ maxConcurrentWorkers: 8 });
  const deps: Deps = { ...testDeps(home), coord, notifyLog: new NotifyLog(path.join(home, '.ccrc', 'notify.json')) };
  const w = quietAtTestEnd(new FleetWatcher(deps, new Bus(), 2000, path.join(home, 'state-cache.json')));
  const s: Sources = { ...CALM, ...over };
  const inner = w as unknown as {
    pressureLane: { memoryReading: () => unknown; testQueueReading: (at: number) => unknown };
    providerRetry: { failureSnapshot: () => unknown };
    adaptiveCapPass: (now: number) => void;
  };
  vi.spyOn(inner.pressureLane, 'memoryReading').mockReturnValue(s.memory);
  vi.spyOn(inner.pressureLane, 'testQueueReading').mockReturnValue(s.testQueue);
  vi.spyOn(inner.providerRetry, 'failureSnapshot').mockReturnValue(s.provider);
  vi.spyOn(w, 'currentFleetListing').mockReturnValue(s.fleet as never);
  inner.adaptiveCapPass(NOW);
  return coord.adaptiveCapRead();
}

describe('the watcher wires the adaptive lane to its live readers', () => {
  it('memory from the pressure lane, and the out-of-memory end from the fleet listing', () => {
    const row = passWith({
      memory: { level: 'warn', headroomBytes: null },
      fleet: { listedAt: NOW, sessions: [{ id: 'sess-a', lastEnd: { at: NOW - MIN, cause: 'oom' } }] },
    });
    expect(row).toMatchObject({ kind: 'row', row: { effective: 4, ceiling: 8, move: 'lower', signals: ['memory', 'oom-end'] } });
  });

  it('provider failures from the provider ladder\'s snapshot, and the test queue from the pressure lane', () => {
    const row = passWith({
      provider: { at: NOW, failures: [{ account: 'lane-a', failAts: [NOW - MIN] }, { account: 'lane-b', failAts: [NOW - MIN] }] },
      testQueue: { kind: 'measured', waiting: 1, oldestSince: NOW - 11 * MIN },
    });
    expect(row).toMatchObject({ kind: 'row', row: { effective: 4, signals: ['provider-overload', 'test-queue'] } });
  });

  it('the headroom floor from the wake gate\'s config: a slice below it is memory', () => {
    const row = passWith({
      memory: { level: 'ok', headroomBytes: 1 },
      fleet: { listedAt: NOW, sessions: [{ id: 'sess-a', lastEnd: { at: NOW - MIN, cause: 'oom' } }] },
    });
    expect(row).toMatchObject({ kind: 'row', row: { signals: ['memory', 'oom-end'] } });
  });

  it('a calm box writes no row', () => {
    expect(passWith({})).toEqual({ kind: 'absent' });
  });
});
