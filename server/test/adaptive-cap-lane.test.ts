// The adaptive run cap's lane (collaboration design 2026-12-01 section 5, plan 2026-12-04-overlord-collab-adaptive-cap Task 9).
// The policy is pinned in `adaptive-cap-policy.test.ts`; here is what the lane does with it: gather one sample from its
// readers, write the row when the step changed it, write the feed line once per key, and never throw. The store is a real
// `CoordStore` on a temp directory; the readers are fakes.
import { describe, expect, it, vi, afterEach } from 'vitest';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { AdaptiveCapLane, type AdaptiveCapLaneCoord, type AdaptiveCapLaneDeps } from '../src/adaptiveCapLane.js';
import { ADAPTIVE_COOLDOWN_MS, ADAPTIVE_SAMPLE_MS, type AdaptiveSample, type AdaptiveState } from '../src/coord/adaptiveCap.js';
import { ADAPTIVE_CAP_SWEEP_MS, LANE_SCHEDULE } from '../src/laneSchedule.js';
import { capNow } from '../src/coord/dispatch.js';
import { stallDetail } from '../src/coord/stall.js';
import { CAP_ADAPTIVE_LANE } from '../../shared/lane-arm.js';
import { mkTmp } from './tmpHelpers.js';
import { ALL, rel } from './single-definition/helpers.js';

const MIN = 60_000;
const T0 = Date.now();

interface Rig { coord: CoordStore; notifyLog: NotifyLog; deps: AdaptiveCapLaneDeps; sample: { memory: AdaptiveSample['memory']; fleet: AdaptiveSample['fleet'] } }

const rig = (over: Partial<AdaptiveCapLaneDeps> = {}): Rig => {
  const home = mkTmp('ccrc-adaptive-cap-lane-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  coord.setCaps({ maxConcurrentWorkers: 8 });
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  const sample: Rig['sample'] = { memory: { level: 'ok', headroomBytes: null }, fleet: { at: T0, sessions: [] } };
  const deps: AdaptiveCapLaneDeps = {
    coord, notifyLog, hostMachine: undefined,
    memory: () => sample.memory, headroomFloorBytes: () => 0, fleet: () => sample.fleet,
    provider: () => ({ at: T0, failures: [] }), testQueue: () => ({ kind: 'measured', waiting: 0, oldestSince: null }),
    ...over,
  };
  return { coord, notifyLog, deps, sample };
};

/** The two-signal moment: memory pressure and one session whose last end was an out-of-memory kill. */
const strain = (r: Rig, at: number): void => {
  r.sample.memory = { level: 'warn', headroomBytes: null };
  r.sample.fleet = { at, sessions: [{ id: 'sess-a', lastEnd: { at: at - MIN, cause: 'oom' } }] };
};

const feed = (r: Rig): string[] => r.coord.feedEvents(50).filter((e) => e.kind === 'coord').map((e) => e.title);

afterEach(() => { vi.restoreAllMocks(); });

describe('adaptiveCapLane: one pass', () => {
  it('two signals at ceiling 8 write one row (effective 4, lowered) and one feed line; a minute later the same signals write no second line (cooldown)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    strain(r, T0);
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, ceiling: 8, move: 'lower', signals: ['memory', 'oom-end'], movedAt: T0, lastLowerAt: T0 } });
    expect(feed(r)).toEqual(['run cap would lower 8 → 4 (memory, oom-end)']);
    expect(warn.mock.calls.filter((c) => String(c[0]).startsWith('ccrc-server: run cap: '))).toHaveLength(1);

    strain(r, T0 + MIN);
    lane.pass(T0 + MIN);
    expect(feed(r)).toHaveLength(1);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, movedAt: T0 } });
    // and after the cooldown the signals that still stand lower it again, one line more
    strain(r, T0 + ADAPTIVE_COOLDOWN_MS + MIN);
    lane.pass(T0 + ADAPTIVE_COOLDOWN_MS + MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 2 } });
    expect(feed(r)).toHaveLength(2);
  });

  it('a restarted lane writes no feed line twice (the archive is asked before the write)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    strain(r, T0);
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(feed(r)).toHaveLength(1);
    // The same move told again by a fresh lane whose read of the row says absent (the row write landed, the restart lost nothing else).
    const replay: AdaptiveCapLaneCoord = Object.assign(Object.create(r.coord) as CoordStore, { adaptiveCapRead: () => ({ kind: 'absent' as const }) });
    new AdaptiveCapLane({ ...r.deps, coord: replay }, T0).pass(T0);
    expect(feed(r)).toHaveLength(1);
  });

  it('the clean clock restarts at every firing sample: with demand, the raise waits 30 clean minutes from the last signal, not from the cut', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    vi.spyOn(r.coord, 'admissionDemand').mockReturnValue(true);
    strain(r, T0);
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4 } });
    // 20 minutes on, memory pressure alone: one signal, no move, but the box is not clean.
    r.sample.memory = { level: 'warn', headroomBytes: null };
    r.sample.fleet = { at: T0 + 20 * MIN, sessions: [] };
    lane.pass(T0 + 20 * MIN);
    // 35 minutes after the cut but 15 after the last signal: no raise yet.
    r.sample.memory = { level: 'ok', headroomBytes: null };
    r.sample.fleet = { at: T0 + 35 * MIN, sessions: [] };
    lane.pass(T0 + 35 * MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, move: 'lower' } });
    // 30 clean minutes after the last signal: one step up.
    r.sample.fleet = { at: T0 + 50 * MIN, sessions: [] };
    lane.pass(T0 + 50 * MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 5, move: 'raise' } });
  });

  it('in shadow the row is written and the feed line says shadow, and dispatch still uses the ceiling', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    const at = Date.now();
    strain(r, at);
    const lane = new AdaptiveCapLane(r.deps, at);
    lane.pass(at);
    expect(r.coord.adaptiveCapRead().kind).toBe('row');
    expect(feed(r)[0]).toContain('would lower');
    const now = capNow(r.coord, undefined, () => lane.lastPassAt());
    expect(now.cap).toBe(8);
    expect(now.adaptive).toMatchObject({ mode: 'shadow', effective: 4, ceiling: 8 });
  });

  it('live: the line says lowered, and dispatch applies the effective cap', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
    strain(r, Date.now());
    const at = Date.now();
    const lane = new AdaptiveCapLane(r.deps, at);
    lane.pass(at);
    expect(feed(r)[0]).toBe('run cap lowered 8 → 4 (memory, oom-end)');
    expect(capNow(r.coord, undefined, () => lane.lastPassAt()).cap).toBe(4);
  });

  it('an unreadable row writes nothing, and says so once per distinct detail', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    strain(r, T0);
    const write = vi.spyOn(r.coord, 'setAdaptiveCap');
    vi.spyOn(r.coord, 'adaptiveCapRead').mockReturnValue({ kind: 'unreadable', detail: 'the row is damaged' });
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    lane.pass(T0 + MIN);
    expect(write).not.toHaveBeenCalled();
    expect(feed(r)).toEqual([]);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('unreadable'))).toHaveLength(1);
  });

  it('a hold whose ceiling changed writes the row and no feed line', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    // A lowered row (effective 4, recently moved, on cooldown) whose ceiling was 8; the ceiling is now 12.
    const row: AdaptiveState = { effective: 4, ceiling: 8, movedAt: T0 - MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - MIN, lastRaiseAt: null };
    r.coord.setAdaptiveCap(row);
    r.coord.setCaps({ maxConcurrentWorkers: 12 });
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(r.coord.adaptiveCapRead()).toEqual({ kind: 'row', row: { ...row, ceiling: 12 } });
    expect(feed(r)).toEqual([]);
  });

  it('a calm pass with no row writes nothing', () => {
    const r = rig();
    const write = vi.spyOn(r.coord, 'setAdaptiveCap');
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(write).not.toHaveBeenCalled();
    expect(r.coord.adaptiveCapRead()).toEqual({ kind: 'absent' });
  });

  it('the stall rows map each run to its session: two dead sessions on two runs fire stall-burst (with memory, that halves)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    const runOn = (n: number, session: string): number => {
      const run = r.coord.openRun({ program: `p${n}`, title: 'P', project: 'project-a', wave: 1, waveOf: 1, claimedBy: `c${n}` }) as { id: number };
      r.coord.markDispatched(run.id, session, 'ws', 'ws/ws', false);
      expect(r.coord.advance(run.id, 'dispatched', 'test').ok).toBe(true);
      return run.id;
    };
    const a = runOn(1, 'sess-a');
    const b = runOn(2, 'sess-b');
    r.coord.insertStallObservation(a, stallDetail('live', 'dead', 1, T0 - MIN), T0 - MIN);
    r.coord.insertStallObservation(b, stallDetail('live', 'frozen', 1, T0 - MIN), T0 - MIN);
    r.sample.memory = { level: 'critical', headroomBytes: null };
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, signals: ['memory', 'stall-burst'] } });
  });

  it('two stall rows on ONE session do not fire stall-burst', () => {
    const r = rig();
    const run = r.coord.openRun({ program: 'p1', title: 'P', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'c1' }) as { id: number };
    r.coord.markDispatched(run.id, 'sess-a', 'ws', 'ws/ws', false);
    expect(r.coord.advance(run.id, 'dispatched', 'test').ok).toBe(true);
    r.coord.insertStallObservation(run.id, stallDetail('live', 'dead', 1, T0 - MIN), T0 - MIN);
    r.coord.insertStallObservation(run.id, stallDetail('live', 'frozen', 2, T0 - MIN), T0 - MIN);
    r.sample.memory = { level: 'critical', headroomBytes: null };
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(r.coord.adaptiveCapRead()).toEqual({ kind: 'absent' });
  });

  it('a stall row whose run read fails, throws or finds no run makes stall-burst unmeasured, never a row with no session', () => {
    const blindLines = (w: { mock: { calls: unknown[][] } }): string[] =>
      w.mock.calls.map((c) => String(c[0])).filter((s) => s.startsWith('ccrc-server: run cap: unmeasured'));
    const answers: (() => ReturnType<CoordStore['run']>)[] = [
      () => ({ ok: false, kind: 'run-unreadable', detail: 'the runs table is damaged' }) as ReturnType<CoordStore['run']>,
      () => { throw new Error('the database is locked'); },
      () => ({ ok: true, run: null }),
    ];
    for (const answer of answers) {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const r = rig();
      const run = r.coord.openRun({ program: 'p1', title: 'P', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'c1' }) as { id: number };
      r.coord.markDispatched(run.id, 'sess-a', 'ws', 'ws/ws', false);
      expect(r.coord.advance(run.id, 'dispatched', 'test').ok).toBe(true);
      r.coord.insertStallObservation(run.id, stallDetail('live', 'dead', 1, T0 - MIN), T0 - MIN);
      vi.spyOn(r.coord, 'run').mockImplementation(answer);
      new AdaptiveCapLane(r.deps, T0).pass(T0);
      expect(blindLines(warn)).toEqual(['ccrc-server: run cap: unmeasured this sample, so they cannot fire: stall-burst']);
      vi.restoreAllMocks();
    }
  });

  it('a run event that is not a stall observation is never read: its run\'s failed read does not blind stall-burst (review 4979 F2)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    const runOn = (n: number, session: string): number => {
      const run = r.coord.openRun({ program: `p${n}`, title: 'P', project: 'project-a', wave: 1, waveOf: 1, claimedBy: `c${n}` }) as { id: number };
      r.coord.markDispatched(run.id, session, 'ws', 'ws/ws', false);
      expect(r.coord.advance(run.id, 'dispatched', 'test').ok).toBe(true);
      return run.id;
    };
    const a = runOn(1, 'sess-a');
    const b = runOn(2, 'sess-b');
    const other = runOn(3, 'sess-c');
    r.coord.insertStallObservation(a, stallDetail('live', 'dead', 1, T0 - MIN), T0 - MIN);
    r.coord.insertStallObservation(b, stallDetail('live', 'frozen', 1, T0 - MIN), T0 - MIN);
    // Another kind of run event in the same table and window, on a run whose read throws.
    r.coord.insertStallObservation(other, 'review-cap:lifted', T0 - MIN);
    const run = r.coord.run.bind(r.coord);
    const reads = vi.spyOn(r.coord, 'run').mockImplementation((id) => { if (id === other) throw new Error('the database is locked'); return run(id); });
    r.sample.memory = { level: 'critical', headroomBytes: null };
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, signals: ['memory', 'stall-burst'] } });
    expect(reads.mock.calls.map((c) => c[0])).not.toContain(other);
  });

  it('the unmeasured signals are named once per change, and their return is said once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    const lane = new AdaptiveCapLane(r.deps, T0);
    const lines = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((s) => /^ccrc-server: run cap: (unmeasured|every)/.test(s));
    lane.pass(T0);
    expect(lines()).toEqual([]);
    r.sample.fleet = null;
    lane.pass(T0 + MIN);
    lane.pass(T0 + 2 * MIN);
    expect(lines()).toEqual(['ccrc-server: run cap: unmeasured this sample, so they cannot fire: oom-end']);
    r.sample.fleet = { at: T0 + 3 * MIN, sessions: [] };
    lane.pass(T0 + 3 * MIN);
    expect(lines()).toEqual([
      'ccrc-server: run cap: unmeasured this sample, so they cannot fire: oom-end',
      'ccrc-server: run cap: every adaptive signal is measured again',
    ]);
  });

  it('a pass whose readers throw does not throw, and logs', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig({ memory: () => { throw new Error('the pressure reader failed'); } });
    expect(() => new AdaptiveCapLane(r.deps, T0).pass(T0)).not.toThrow();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('the adaptive pass failed (the pressure reader failed)'))).toBe(true);
  });

  it('the clean clock starts at construction: a lowered row does not climb before a clean window from boot', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 + 20 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 + 20 * MIN, lastRaiseAt: null });
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0 + 59 * MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4 } });
    lane.pass(T0 + 61 * MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 5, move: 'idle-raise' } });
  });
});

describe('adaptiveCapLane: the age reset at restart or under signals only (D-9358)', () => {
  it('with no demand a cut climbs one step an hour through the lane, never jumping to the ceiling', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    strain(r, T0);
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    r.sample.memory = { level: 'ok', headroomBytes: null };
    for (let m = 1; m <= 5 * 60; m++) {
      r.sample.fleet = { at: T0 + m * MIN, sessions: [] };
      lane.pass(T0 + m * MIN);
    }
    expect([...feed(r)].sort()).toEqual([
      'run cap would lower 8 → 4 (memory, oom-end)',
      'run cap would raise 4 → 5', 'run cap would raise 5 → 6', 'run cap would raise 6 → 7', 'run cap would raise 7 → 8',
    ].sort());
  });

  it('only the first pass after boot is the restart: an hour-old clean cut goes to the ceiling there, and later climbs instead', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 70 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 70 * MIN, lastRaiseAt: null });
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 8, move: 'ceiling' } });

    const s = rig();
    s.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 10 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 10 * MIN, lastRaiseAt: null });
    const lane = new AdaptiveCapLane(s.deps, T0);
    lane.pass(T0);
    s.sample.fleet = { at: T0 + 55 * MIN, sessions: [] };
    lane.pass(T0 + 55 * MIN);
    expect(s.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, move: 'lower' } });
    s.sample.fleet = { at: T0 + 60 * MIN, sessions: [] };
    lane.pass(T0 + 60 * MIN);
    expect(s.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 5, move: 'idle-raise' } });
  });

  it('a cut aged under a standing signal goes to the ceiling, and its feed line names the signal (spec section 9)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 10 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 10 * MIN, lastRaiseAt: null });
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    r.sample.memory = { level: 'warn', headroomBytes: null };
    r.sample.fleet = { at: T0 + 50 * MIN, sessions: [] };
    lane.pass(T0 + 50 * MIN);
    expect(feed(r)).toEqual(['run cap would go back to the ceiling, 8 (the cut aged out while memory fires)']);
  });

  it('a ceiling the operator raises while a signal fires is a follow: its feed line names no cause (review 4979 F3)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 8, ceiling: 8, movedAt: T0 - 2 * 60 * MIN, move: 'idle-raise', signals: [], lastLowerAt: null, lastRaiseAt: T0 - 2 * 60 * MIN });
    r.coord.setCaps({ maxConcurrentWorkers: 12 });
    r.sample.memory = { level: 'warn', headroomBytes: null };
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(feed(r)).toEqual(['run cap would go back to the ceiling, 12']);
  });

  it('a first pass that throws before its step leaves the restart for the next pass (review 4979 F7)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 70 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 70 * MIN, lastRaiseAt: null });
    const demand = vi.spyOn(r.coord, 'admissionDemand').mockImplementationOnce(() => { throw new Error('the database is locked'); });
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4 } });
    demand.mockRestore();
    lane.pass(T0 + MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 8, move: 'ceiling' } });
    expect(feed(r)).toEqual(['run cap would go back to the ceiling, 8 (the cut aged out at restart)']);
  });

  it('a first pass whose row write throws leaves the restart for the next pass (review 5002 F1)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 70 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 70 * MIN, lastRaiseAt: null });
    const write = vi.spyOn(r.coord, 'setAdaptiveCap').mockImplementationOnce(() => { throw new Error('the database is locked'); });
    const lane = new AdaptiveCapLane(r.deps, T0);
    lane.pass(T0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(lane.lastPassAt(), 'a pass whose write threw does not count').toBeNull();
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 4, move: 'lower' } });
    write.mockRestore();
    lane.pass(T0 + MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 8, move: 'ceiling' } });
    expect(feed(r)).toEqual(['run cap would go back to the ceiling, 8 (the cut aged out at restart)']);
  });
});

describe('adaptiveCapLane: a clock that stepped back', () => {
  it('a clean clock left in the future counts from now, so a raise is not held until the clock catches up', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 10 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 10 * MIN, lastRaiseAt: null });
    vi.spyOn(r.coord, 'admissionDemand').mockReturnValue(true);
    const lane = new AdaptiveCapLane(r.deps, T0 + 3 * 60 * MIN);
    lane.pass(T0);
    r.sample.fleet = { at: T0 + 31 * MIN, sessions: [] };
    lane.pass(T0 + 31 * MIN);
    expect(r.coord.adaptiveCapRead()).toMatchObject({ kind: 'row', row: { effective: 5, move: 'raise' } });
  });

  it('a row stamped in the future is written back re-stamped to now: a hold that writes, with no feed line (review 4979 F6)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = rig();
    const ahead: AdaptiveState = { effective: 4, ceiling: 8, movedAt: T0 + 3 * 60 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 + 3 * 60 * MIN, lastRaiseAt: null };
    r.coord.setAdaptiveCap(ahead);
    const write = vi.spyOn(r.coord, 'setAdaptiveCap');
    new AdaptiveCapLane(r.deps, T0).pass(T0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(r.coord.adaptiveCapRead()).toEqual({ kind: 'row', row: { ...ahead, movedAt: T0, lastLowerAt: T0 } });
    expect(feed(r)).toEqual([]);
  });
});

describe('the cap in force while the lane lives (D-9364, review 4979 F1)', () => {
  /** The cap in force at `t`, read through `capNow` (the clock it reads set to `t`) over the lane's last pass; `null`: no port. */
  const capAt = (r: Rig, lane: AdaptiveCapLane | null, t: number): number => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(t);
    try { return capNow(r.coord, undefined, lane === null ? undefined : () => lane.lastPassAt()).cap; } finally { clock.mockRestore(); }
  };
  /** A rig armed live, so the cap in force is the effective cap while a row stands. */
  const liveRig = (): Rig => { const r = rig(); r.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now()); return r; };
  /** One pass a minute over minutes `from` to `to`: the pair at the minutes in `pair`, memory alone at those in `one`, clean
   *  otherwise. Answers each minute at which the cap in force changed, with the cap, the first minute's included. */
  const walk = (r: Rig, lane: AdaptiveCapLane, from: number, to: number, pair: number[] = [], one: number[] = []): [number, number][] => {
    const changes: [number, number][] = [];
    for (let m = from; m <= to; m++) {
      const t = T0 + m * MIN;
      if (pair.includes(m)) strain(r, t);
      else { r.sample.memory = { level: one.includes(m) ? 'warn' : 'ok', headroomBytes: null }; r.sample.fleet = { at: t, sessions: [] }; }
      lane.pass(t);
      const cap = capAt(r, lane, t);
      if (changes.length === 0 || changes[changes.length - 1]![1] !== cap) changes.push([m, cap]);
    }
    return changes;
  };

  it('a lone signal 50 minutes after the cut: the cut stays in force past the hour until the idle raise (never the ceiling between)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = liveRig();
    expect(walk(r, new AdaptiveCapLane(r.deps, T0), 0, 115, [0], [50])).toEqual([[0, 4], [110, 5]]);
  });

  it('a pair held by the cooldown 10 minutes after the cut: the cut stays in force past the hour until the idle raise', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = liveRig();
    expect(walk(r, new AdaptiveCapLane(r.deps, T0), 0, 75, [0, 10])).toEqual([[0, 4], [70, 5]]);
  });

  it('a restart 10 minutes after the cut: the cut stays in force past its hour until the idle raise', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = liveRig();
    r.coord.setAdaptiveCap({ effective: 4, ceiling: 8, movedAt: T0 - 10 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: T0 - 10 * MIN, lastRaiseAt: null });
    expect(walk(r, new AdaptiveCapLane(r.deps, T0), 0, 65)).toEqual([[0, 4], [60, 5]]);
  });

  it('a lane that has not passed since boot, that stopped passing, or whose passes throw keeps no row: the ceiling', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = liveRig();
    let broken = false;
    r.deps = { ...r.deps, memory: () => { if (broken) throw new Error('the pressure reader failed'); return r.sample.memory; } };
    const lane = new AdaptiveCapLane(r.deps, T0);
    expect(capAt(r, lane, T0), 'no pass since boot').toBe(8);
    strain(r, T0);
    lane.pass(T0);
    expect(lane.lastPassAt()).toBe(T0);
    expect(capAt(r, lane, T0), 'the lane lives').toBe(4);
    expect(capAt(r, null, T0), 'no port').toBe(8);
    expect(capAt(r, lane, T0 + 3 * MIN), 'three samples on').toBe(4);
    expect(capAt(r, lane, T0 + 3 * MIN + 1), 'past three samples').toBe(8);
    broken = true;
    lane.pass(T0 + MIN);
    lane.pass(T0 + 2 * MIN);
    expect(lane.lastPassAt(), 'a pass that threw leaves the stamp').toBe(T0);
    expect(capAt(r, lane, T0 + 4 * MIN), 'passes that throw').toBe(8);
  });
});

describe('the lane\'s place in the tree', () => {
  it('has a schedule row on the policy\'s sample period, one synchronous pass at a time', () => {
    expect(ADAPTIVE_CAP_SWEEP_MS).toBe(ADAPTIVE_SAMPLE_MS);
    expect(LANE_SCHEDULE.find((l) => l.name === 'adaptiveCap')).toMatchObject({ cadenceMs: ADAPTIVE_SAMPLE_MS, clock: 'mono', flight: 'none' });
  });

  it('setAdaptiveCap is called from the lane alone in server/src', () => {
    const callers = ALL.filter((f) => /server\/src\//.test(rel(f))).filter((f) => /\.setAdaptiveCap\(/.test(readFileSync(f, 'utf8'))).map(rel);
    expect(callers).toEqual(['server/src/adaptiveCapLane.ts']);
  });
});
