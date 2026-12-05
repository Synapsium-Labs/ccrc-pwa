// The adaptive dispatch cap at the two doors that charge it (collaboration spec 2026-12-01 section 5.3; plan
// 2026-12-04-overlord-collab-adaptive-cap Tasks 6 and 7, section 5.5's case "Effective cap below the running count"):
// a live row puts the effective cap in force, so a start the cap refuses says `source: 'adaptive'` and the signals that moved
// it, nothing already running is stopped, and no ccd verb is composed; a shadow row changes nothing, so the same start is
// admitted against the ceiling. The refusal's frames are decided in `dispatchDecide.ts` and `advance.ts`.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { capCeiling, capNow, capsMeasured, dispatchRun, sendBackCapCheck, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { advanceGate } from '../src/coord/advance.js';
import { CAP_ADAPTIVE_LANE } from '../../shared/lane-arm.js';
import type { AdaptiveState } from '../src/coord/adaptiveCap.js';
import type { Runner } from '../src/exec.js';
import { configDirFor } from '../src/config.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
const HOUR = 60 * 60 * 1000;

let template = '';
const opened: CoordStore[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-adaptive-dispatch-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const o of opened.splice(0)) { try { o.db.close(); } catch { /* already closed */ } } });

/** A stored row, moved a minute ago by a corroborated pair of signals. */
const row = (over: Partial<AdaptiveState> = {}): AdaptiveState => ({
  effective: 2, ceiling: 8, movedAt: Date.now() - 60_000, move: 'lower', signals: ['memory', 'oom-end'],
  lastLowerAt: Date.now() - 60_000, lastRaiseAt: null, ...over,
});

function fixture() {
  const home = mkTmp('ccrc-adaptive-dispatch-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  /** Every ccd verb the fake io was asked to run. */
  const ccd: string[][] = [];
  const run: Runner = async (_cmd, args) => {
    ccd.push([...args]);
    return { ran: true, code: 0, stdout: args[0] === 'ensure' ? `alive: ${args[1] ?? ''}\n` : '', stderr: '' };
  };
  const base = testDeps(home, run);
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  copyFileSync(template, path.join(home, '.ccrc', 'coord.db'));
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  opened.push(coord);
  const deps: DispatchRunDeps = {
    coord, io: base.io, cfg: base.cfg, runCcd: base.runCcd,
    sendClear: async () => ({ ok: true }),
    configDir: (w: string) => configDirFor(base.cfg, w),
    turnVerdict: async () => 'idle' as const,
    // A lane that has just finished a pass: the stored row is the cap in force (D-9364).
    adaptiveLanePass: () => Date.now(),
  };
  /** A dispatched run holding a slot, its worker busy. */
  const holder = (program: string): number => {
    const o = coord.openRun({ program, title: program, project: PROJECT, wave: 1, waveOf: 1, claimedBy: `c-${program}` }) as { id: number };
    coord.markDispatched(o.id, `demo-${program}`, `${program}-ws`, `ws/${program}`, false, Date.now() - HOUR);
    if (!coord.advance(o.id, 'dispatched', 'test').ok) throw new Error('fixture: holder did not dispatch');
    return o.id;
  };
  const fresh = (): number =>
    (coord.openRun({ program: 'fresh', title: 'f', project: PROJECT, wave: 1, waveOf: 1, claimedBy: 'c-fresh' }) as { id: number }).id;
  /** An idle run, for the send-back door. */
  const parked = (): number => {
    const o = coord.openRun({ program: 'sb', title: 't', project: PROJECT, wave: 1, waveOf: 1, claimedBy: 'c-sb' }) as { id: number };
    coord.markDispatched(o.id, 'demo-sb', 'sb-ws', 'ws/sb', false, Date.now() - HOUR);
    coord.db.prepare('UPDATE runs SET state = ? WHERE id = ?').run('awaiting-review', o.id);
    return o.id;
  };
  // The ceiling is the operator's number; four runs hold slots.
  coord.setCaps({ maxConcurrentWorkers: 8 });
  for (const p of ['a', 'b', 'c', 'd']) holder(p);
  return { coord, deps, ccd, fresh, parked };
}

describe('the adaptive cap at the dispatch door (section 5.5: effective cap below the running count)', () => {
  it('live: a row at 2 with 4 runs working refuses a new dispatch with limit 2 and source adaptive, and composes no ccd verb', async () => {
    const f = fixture();
    f.coord.setAdaptiveCap(row());
    f.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
    expect(capNow(f.coord, f.deps.hostMachine, f.deps.adaptiveLanePass).cap).toBe(2);
    const before = f.ccd.length;
    const out = await dispatchRun(f.deps, f.fresh(), 'go', undefined);
    expect(out).toEqual({ ok: false, kind: 'refused', code: 'cap-concurrency', limit: 2, running: 4, source: 'adaptive', signals: ['memory', 'oom-end'] });
    expect(f.ccd.length, 'no ccd verb was composed by a refused start').toBe(before);
    expect(f.coord.capsUsage().running, 'nothing running was stopped').toBe(4);
  });

  it('live, but the effective cap equals the ceiling: a refusal is the ordinary one, with neither field', async () => {
    const f = fixture();
    f.coord.setCaps({ maxConcurrentWorkers: 4 });
    f.coord.setAdaptiveCap(row({ effective: 4, ceiling: 4, move: 'raise', signals: [] }));
    f.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
    const out = await dispatchRun(f.deps, f.fresh(), 'go', undefined);
    expect(out).toEqual({ ok: false, kind: 'refused', code: 'cap-concurrency', limit: 4, running: 4 });
  });

  it('shadow: the same dispatch is judged against the ceiling, and the reading carries no adaptive field', async () => {
    const f = fixture();
    f.coord.setAdaptiveCap(row());
    // The row is `shadow` as the migration seeds it: the cap in force is the ceiling, the would-be cap rides beside it.
    expect(capNow(f.coord, f.deps.hostMachine, f.deps.adaptiveLanePass)).toMatchObject({ cap: 8, adaptive: { mode: 'shadow', effective: 2, ceiling: 8 } });
    const reading = capsMeasured(f.coord, f.deps.hostMachine, null, false, f.deps.adaptiveLanePass);
    expect(reading.limit).toBe(8);
    expect(reading.overConcurrency).toBeNull();
    expect(reading).not.toHaveProperty('adaptive');
    const out = await dispatchRun(f.deps, f.fresh(), 'go', undefined);
    expect(out.ok === false && out.kind === 'refused' && out.code === 'cap-concurrency', JSON.stringify(out)).toBe(false);
  });

  it('capCeiling answers the cap before the adaptive cap moves anything, whatever the row and the lane say', () => {
    const f = fixture();
    f.coord.setAdaptiveCap(row());
    f.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
    expect(capNow(f.coord, f.deps.hostMachine, f.deps.adaptiveLanePass).cap).toBe(2);
    expect(capCeiling(f.coord, f.deps.hostMachine)).toBe(8);
  });

  it('live, but the lane keeps no row (no pass, or none for over three samples): the door judges against the ceiling (D-9364)', async () => {
    for (const adaptiveLanePass of [undefined, () => null, () => Date.now() - 3 * 60_000 - 1000]) {
      const f = fixture();
      f.coord.setAdaptiveCap(row());
      f.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
      const deps: DispatchRunDeps = { ...f.deps };
      if (adaptiveLanePass === undefined) delete deps.adaptiveLanePass; else deps.adaptiveLanePass = adaptiveLanePass;
      expect(capNow(f.coord, deps.hostMachine, deps.adaptiveLanePass).cap).toBe(8);
      const out = await dispatchRun(deps, f.fresh(), 'go', undefined);
      expect(out.ok === false && out.kind === 'refused' && out.code === 'cap-concurrency', JSON.stringify(out)).toBe(false);
    }
  });
});

describe('the adaptive cap at the send-back door (the advance gate\'s `cap` row)', () => {
  it('live: a send-back to working refuses with the adaptive fields, and the gate\'s frame carries them', async () => {
    const f = fixture();
    f.coord.setAdaptiveCap(row());
    f.coord.setLaneArm(CAP_ADAPTIVE_LANE, 'live', Date.now());
    const id = f.parked();
    const over = await sendBackCapCheck(f.coord, f.deps, id, 'working');
    const gate = advanceGate({ to: 'working', read: () => f.coord.run(id), reviewInFlight: () => null, overConcurrency: over });
    expect(gate.ok).toBe(false);
    if (gate.ok) return;
    expect(gate.refusal).toEqual({ reject: { code: 'cap-concurrency', limit: 2, running: 4, source: 'adaptive', signals: ['memory', 'oom-end'] } });
  });

  it('the gate row spells source and signals only when the thunk carries adaptive, and neither otherwise', () => {
    const idle = { kind: 'work' as const, state: 'merging' as const, sessionId: 'w' };
    const gateOf = (over: () => { limit: number; running: number; adaptive?: { signals: readonly ('memory' | 'oom-end')[] } }) =>
      advanceGate({ to: 'working', read: () => ({ ok: true, run: idle }), reviewInFlight: () => null, overConcurrency: over });
    const withAdaptive = gateOf(() => ({ limit: 2, running: 4, adaptive: { signals: ['memory', 'oom-end'] } }));
    expect(withAdaptive.ok === false && withAdaptive.refusal).toEqual(
      { reject: { code: 'cap-concurrency', limit: 2, running: 4, source: 'adaptive', signals: ['memory', 'oom-end'] } });
    const plain = gateOf(() => ({ limit: 2, running: 4 }));
    expect(plain.ok === false && plain.refusal).toEqual({ reject: { code: 'cap-concurrency', limit: 2, running: 4 } });
    expect(plain.ok === false && 'reject' in plain.refusal && plain.refusal.reject).not.toHaveProperty('source');
  });

  it('shadow: the send-back is judged against the ceiling and is admitted', async () => {
    const f = fixture();
    f.coord.setAdaptiveCap(row());
    const id = f.parked();
    expect((await sendBackCapCheck(f.coord, f.deps, id, 'working'))()).toBeNull();
  });
});
