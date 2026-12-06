// Adaptive dispatch cap, the policy (collaboration design section 5, plan Task 4). `coord/adaptiveCap.ts` is L1: pure,
// the time an argument. Every case of section 5.5's red table, the raise, idle, floor and formula cases beyond it, and the
// purity scan the caps policy suite carries, applied to this file.
import { describe, it, expect } from 'vitest';
import { identifierReferences } from './scan/parse.js';
import { parsedFile } from './scan/symbols.js';
import {
  ADAPTIVE_COOLDOWN_MS, ADAPTIVE_EVIDENCE_MS, ADAPTIVE_IDLE_CLEAN_MS, ADAPTIVE_LANE_STALE_MS, ADAPTIVE_RAISE_CLEAN_MS, ADAPTIVE_RESTART_MAX_AGE_MS,
  ADAPTIVE_SAMPLE_MS, ADAPTIVE_TEST_WAIT_MS, ADAPTIVE_WINDOW_MS, adaptiveInForce, adaptiveMoveNotice, adaptiveStep, isStallObservation, signalsOf,
  type AdaptiveCapRead, type AdaptiveSample, type AdaptiveState,
} from '../src/coord/adaptiveCap.js';
import { stallDetail } from '../src/coord/stall.js';
import { CAP_SIGNALS, type CapSignal } from '../../shared/runCap.js';

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const GIB = 1024 ** 3;

const CALM: AdaptiveSample = {
  memory: { level: 'ok', headroomBytes: null }, headroomFloorBytes: 0,
  fleet: { at: NOW, sessions: [] }, stalls: { ok: true, rows: [] }, provider: { at: NOW, failures: [] },
  testQueue: { kind: 'measured', waiting: 0, oldestSince: null },
};
const sample = (over: Partial<AdaptiveSample> = {}): AdaptiveSample => ({ ...CALM, ...over });
const stallRow = (sessionId: string | null, arm: 'frozen' | 'dead' | 'quiet', ago = MIN, mode: 'live' | 'shadow' = 'live'): { sessionId: string | null; at: number; detail: string } =>
  ({ sessionId, at: NOW - ago, detail: stallDetail(mode, arm, 1, NOW - ago) });
const oomEnd = (id: string, ago = MIN, cause = 'oom'): { id: string; lastEnd: { at: number; cause: string } } => ({ id, lastEnd: { at: NOW - ago, cause } });
const fired = (s: AdaptiveSample, now = NOW): CapSignal[] => signalsOf(s, now).fired;
const unmeasured = (s: AdaptiveSample, now = NOW): CapSignal[] => signalsOf(s, now).unmeasured;

const rowOf = (over: Partial<AdaptiveState> = {}): AdaptiveState => ({
  effective: 4, ceiling: 8, movedAt: NOW - 20 * MIN, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: NOW - 20 * MIN, lastRaiseAt: null, ...over,
});
const step = (state: AdaptiveState | null, over: Partial<{ fired: readonly CapSignal[]; demand: boolean; ceiling: number; cleanSince: number; now: number; restart: boolean }> = {}) =>
  adaptiveStep(state, { fired: [], demand: false, ceiling: 8, cleanSince: NOW - 3 * 60 * MIN, now: NOW, restart: false, ...over });

describe('the constants', () => {
  it('are the plan\'s', () => {
    expect([ADAPTIVE_SAMPLE_MS, ADAPTIVE_WINDOW_MS, ADAPTIVE_COOLDOWN_MS, ADAPTIVE_RAISE_CLEAN_MS, ADAPTIVE_IDLE_CLEAN_MS,
      ADAPTIVE_RESTART_MAX_AGE_MS, ADAPTIVE_TEST_WAIT_MS, ADAPTIVE_EVIDENCE_MS, ADAPTIVE_LANE_STALE_MS])
      .toEqual([MIN, 15 * MIN, 15 * MIN, 30 * MIN, 60 * MIN, 60 * MIN, 10 * MIN, 5 * MIN, 3 * MIN]);
  });
});

describe('signalsOf: memory', () => {
  it('a calm sample fires and names nothing', () => {
    expect(signalsOf(CALM, NOW)).toEqual({ fired: [], unmeasured: [] });
  });
  it('memory pressure alone fires memory (and only memory)', () => {
    expect(fired(sample({ memory: { level: 'warn', headroomBytes: null } }))).toEqual(['memory']);
    expect(fired(sample({ memory: { level: 'critical', headroomBytes: null } }))).toEqual(['memory']);
  });
  it('both halves of memory, PSI and low headroom together, are ONE signal', () => {
    const s = sample({ memory: { level: 'warn', headroomBytes: 1 * GIB }, headroomFloorBytes: 4 * GIB });
    expect(fired(s)).toEqual(['memory']);
  });
  it('low headroom alone fires; a floor of 0 is off; headroom at the floor is not below it', () => {
    expect(fired(sample({ memory: { level: 'ok', headroomBytes: 1 * GIB }, headroomFloorBytes: 4 * GIB }))).toEqual(['memory']);
    expect(fired(sample({ memory: { level: 'ok', headroomBytes: 1 * GIB }, headroomFloorBytes: 0 }))).toEqual([]);
    expect(fired(sample({ memory: { level: 'ok', headroomBytes: 4 * GIB }, headroomFloorBytes: 4 * GIB }))).toEqual([]);
  });
  it('unmeasured only when both halves are: an unmeasured level beside a measured low headroom still fires', () => {
    expect(signalsOf(sample({ memory: { level: 'unmeasured', headroomBytes: null } }), NOW)).toEqual({ fired: [], unmeasured: ['memory'] });
    expect(signalsOf(sample({ memory: { level: 'unmeasured', headroomBytes: null }, headroomFloorBytes: 4 * GIB }), NOW))
      .toEqual({ fired: [], unmeasured: ['memory'] });
    expect(signalsOf(sample({ memory: { level: 'unmeasured', headroomBytes: 1 * GIB }, headroomFloorBytes: 4 * GIB }), NOW))
      .toEqual({ fired: ['memory'], unmeasured: [] });
    expect(signalsOf(sample({ memory: { level: 'ok', headroomBytes: null }, headroomFloorBytes: 4 * GIB }), NOW))
      .toEqual({ fired: [], unmeasured: [] });
  });
});

describe('signalsOf: oom-end', () => {
  it('an out-of-memory end in the window fires, the 15-minute edge included, and nothing older', () => {
    expect(fired(sample({ fleet: { at: NOW, sessions: [oomEnd('s1', 5 * MIN)] } }))).toEqual(['oom-end']);
    expect(fired(sample({ fleet: { at: NOW, sessions: [oomEnd('s1', ADAPTIVE_WINDOW_MS)] } }))).toEqual(['oom-end']);
    expect(fired(sample({ fleet: { at: NOW, sessions: [oomEnd('s1', ADAPTIVE_WINDOW_MS + 1)] } }))).toEqual([]);
  });
  it('another cause, or no last end, does not fire', () => {
    expect(fired(sample({ fleet: { at: NOW, sessions: [oomEnd('s1', MIN, 'swap-auto'), { id: 's2', lastEnd: null }, { id: 's3' }] } }))).toEqual([]);
  });
  it('no listing, or one older than the evidence age, is unmeasured and never fires', () => {
    expect(signalsOf(sample({ fleet: null }), NOW)).toEqual({ fired: [], unmeasured: ['oom-end'] });
    const old = { at: NOW - ADAPTIVE_EVIDENCE_MS - 1, sessions: [oomEnd('s1')] };
    expect(signalsOf(sample({ fleet: old }), NOW)).toEqual({ fired: [], unmeasured: ['oom-end'] });
    const edge = { at: NOW - ADAPTIVE_EVIDENCE_MS, sessions: [oomEnd('s1')] };
    expect(signalsOf(sample({ fleet: edge }), NOW)).toEqual({ fired: ['oom-end'], unmeasured: [] });
  });
});

describe('signalsOf: stall-burst', () => {
  it('isStallObservation: a stall detail is one; another run event\'s detail, or none, is not (review 4979 F2)', () => {
    expect(isStallObservation(stallDetail('live', 'frozen', 1, NOW))).toBe(true);
    expect(isStallObservation(stallDetail('shadow', 'dead', 2, NOW))).toBe(true);
    expect(isStallObservation('state:working')).toBe(false);
    expect(isStallObservation(null)).toBe(false);
  });
  it('two distinct sessions with a frozen or dead row fire it; frozen and dead both count', () => {
    expect(fired(sample({ stalls: { ok: true, rows: [stallRow('a', 'frozen'), stallRow('b', 'dead')] } }))).toEqual(['stall-burst']);
  });
  it('one session climbing three rungs is still one cause', () => {
    const rows = [1, 2, 3].map((r) => ({ sessionId: 'a', at: NOW - r * MIN, detail: stallDetail('live', 'frozen', r as 1 | 2 | 3, NOW - r * MIN) }));
    expect(fired(sample({ stalls: { ok: true, rows } }))).toEqual([]);
  });
  it('shadow rows count as well as live ones', () => {
    expect(fired(sample({ stalls: { ok: true, rows: [stallRow('a', 'frozen', MIN, 'shadow'), stallRow('b', 'dead', MIN, 'live')] } }))).toEqual(['stall-burst']);
  });
  it('rows it cannot parse, other arms, rows outside the window and rows with no session are ignored', () => {
    const rows = [
      stallRow('a', 'frozen'),
      { sessionId: 'b', at: NOW - MIN, detail: 'transition:working' },
      { sessionId: 'c', at: NOW - MIN, detail: 'stall:frozen:1' },
      stallRow('d', 'quiet'),
      stallRow('e', 'dead', ADAPTIVE_WINDOW_MS + 1),
      stallRow(null, 'dead'),
    ];
    expect(fired(sample({ stalls: { ok: true, rows } }))).toEqual([]);
    expect(fired(sample({ stalls: { ok: true, rows: [...rows, stallRow('f', 'dead', ADAPTIVE_WINDOW_MS)] } }))).toEqual(['stall-burst']);
  });
  it('an unreadable store is unmeasured and never fires', () => {
    expect(signalsOf(sample({ stalls: { ok: false } }), NOW)).toEqual({ fired: [], unmeasured: ['stall-burst'] });
  });
  it('an out-of-memory end whose session also reads dead: one signal, oom-end alone, and nothing else fires', () => {
    const s = sample({ fleet: { at: NOW, sessions: [oomEnd('a')] }, stalls: { ok: true, rows: [stallRow('a', 'dead')] } });
    expect(signalsOf(s, NOW)).toEqual({ fired: ['oom-end'], unmeasured: [] });
    // With another dead session beside it, only the exclusion keeps the pair from reading as a burst of two.
    const pair = sample({ fleet: { at: NOW, sessions: [oomEnd('a')] }, stalls: { ok: true, rows: [stallRow('a', 'dead'), stallRow('b', 'frozen')] } });
    expect(signalsOf(pair, NOW)).toEqual({ fired: ['oom-end'], unmeasured: [] });
    expect(step(null, { fired: fired(pair) })).toEqual({ next: null, move: null });
  });
  it('the exclusion takes out the oom session only: two other dead sessions still make a burst, one does not', () => {
    const fleet = { at: NOW, sessions: [oomEnd('a')] };
    expect(fired(sample({ fleet, stalls: { ok: true, rows: [stallRow('a', 'dead'), stallRow('b', 'dead')] } }))).toEqual(['oom-end']);
    expect(fired(sample({ fleet, stalls: { ok: true, rows: [stallRow('a', 'dead'), stallRow('b', 'dead'), stallRow('c', 'frozen')] } })))
      .toEqual(['oom-end', 'stall-burst']);
  });
  it('an unmeasured listing excludes nothing', () => {
    const rows = [stallRow('a', 'dead'), stallRow('b', 'dead')];
    expect(fired(sample({ fleet: null, stalls: { ok: true, rows } }))).toEqual(['stall-burst']);
  });
});

describe('signalsOf: provider-overload', () => {
  const failing = (account: string, ...ago: number[]) => ({ account, failAts: ago.map((a) => NOW - a) });
  it('failures on two accounts fire it; on one account, however many, do not', () => {
    expect(fired(sample({ provider: { at: NOW, failures: [failing('lane-a', MIN), failing('lane-b', 2 * MIN)] } }))).toEqual(['provider-overload']);
    expect(fired(sample({ provider: { at: NOW, failures: [failing('lane-a', MIN, 2 * MIN), failing('lane-a', 3 * MIN)] } }))).toEqual([]);
  });
  it('only failures inside the window count', () => {
    expect(fired(sample({ provider: { at: NOW, failures: [failing('lane-a', MIN), failing('lane-b', ADAPTIVE_WINDOW_MS + 1)] } }))).toEqual([]);
    expect(fired(sample({ provider: { at: NOW, failures: [failing('lane-a', MIN), failing('lane-b', ADAPTIVE_WINDOW_MS)] } }))).toEqual(['provider-overload']);
  });
  it('no snapshot, or one older than the evidence age, is unmeasured and never fires', () => {
    expect(signalsOf(sample({ provider: null }), NOW)).toEqual({ fired: [], unmeasured: ['provider-overload'] });
    const old = { at: NOW - ADAPTIVE_EVIDENCE_MS - 1, failures: [failing('lane-a', MIN), failing('lane-b', MIN)] };
    expect(signalsOf(sample({ provider: old }), NOW)).toEqual({ fired: [], unmeasured: ['provider-overload'] });
  });
});

describe('signalsOf: test-queue', () => {
  const q = (oldestSince: number | null) => ({ kind: 'measured' as const, waiting: 1, oldestSince });
  it('fires at ten minutes of waiting and not at nine minutes fifty-nine', () => {
    expect(fired(sample({ testQueue: q(NOW - ADAPTIVE_TEST_WAIT_MS) }))).toEqual(['test-queue']);
    expect(fired(sample({ testQueue: q(NOW - ADAPTIVE_TEST_WAIT_MS + 1) }))).toEqual([]);
    expect(fired(sample({ testQueue: q(NOW - 9 * MIN) }))).toEqual([]);
  });
  it('an empty queue does not fire, and an unmeasured one (an older agent) is named and never fires', () => {
    expect(signalsOf(sample({ testQueue: q(null) }), NOW)).toEqual({ fired: [], unmeasured: [] });
    expect(signalsOf(sample({ testQueue: { kind: 'unmeasured', why: 'agent-older' } }), NOW)).toEqual({ fired: [], unmeasured: ['test-queue'] });
  });
});

describe('signalsOf: order', () => {
  it('lists each signal once, in the judging order', () => {
    const s: AdaptiveSample = {
      memory: { level: 'critical', headroomBytes: 1 }, headroomFloorBytes: 4 * GIB,
      fleet: { at: NOW, sessions: [oomEnd('a')] },
      stalls: { ok: true, rows: [stallRow('b', 'dead'), stallRow('c', 'frozen')] },
      provider: { at: NOW, failures: [{ account: 'lane-a', failAts: [NOW - MIN] }, { account: 'lane-b', failAts: [NOW - MIN] }] },
      testQueue: { kind: 'measured', waiting: 2, oldestSince: NOW - 20 * MIN },
    };
    expect(fired(s)).toEqual([...CAP_SIGNALS]);
    expect(unmeasured(s)).toEqual([]);
  });
});

describe('adaptiveStep: lowering (section 5.5)', () => {
  it('memory pressure alone: hold', () => {
    expect(step(null, { fired: ['memory'] })).toEqual({ next: null, move: null });
    expect(step(rowOf(), { fired: ['memory'] })).toEqual({ next: rowOf(), move: null });
  });
  it('PSI and low headroom together, nothing else: one signal, hold', () => {
    const s = sample({ memory: { level: 'warn', headroomBytes: 1 * GIB }, headroomFloorBytes: 4 * GIB });
    expect(step(null, { fired: fired(s) })).toEqual({ next: null, move: null });
  });
  it('memory pressure and an out-of-memory end at 8: halve to 4, recording the signals and the lowering time', () => {
    const r = step(null, { fired: ['memory', 'oom-end'] });
    expect(r.move).toBe('lower');
    expect(r.next).toEqual({ effective: 4, ceiling: 8, movedAt: NOW, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: NOW, lastRaiseAt: null });
  });
  it('the formula: max(1, min(e - 1, ceil(e / 2))) for every e', () => {
    const lowered = (e: number): number | undefined => step(rowOf({ effective: e, ceiling: 16, lastLowerAt: null, movedAt: NOW - MIN }), { ceiling: 16, fired: ['memory', 'oom-end'] }).next?.effective;
    expect([2, 3, 4, 5, 8, 9, 16].map(lowered)).toEqual([1, 2, 2, 3, 4, 5, 8]);
  });
  it('a floor of 1: never below it, and at 1 two signals hold', () => {
    const at1 = rowOf({ effective: 1, lastLowerAt: null, movedAt: NOW - MIN });
    expect(step(at1, { fired: ['memory', 'oom-end'] })).toEqual({ next: at1, move: null });
    expect(step(rowOf({ effective: 2, lastLowerAt: null, movedAt: NOW - MIN }), { fired: ['memory', 'oom-end'] }).next?.effective).toBe(1);
  });
  it('a second pair 5 minutes later: hold; at the 15-minute cooldown, it lowers again', () => {
    const first = step(null, { fired: ['memory', 'oom-end'] }).next as AdaptiveState;
    expect(first.effective).toBe(4);
    const soon = step(first, { fired: ['memory', 'oom-end'], now: NOW + 5 * MIN, cleanSince: NOW + 5 * MIN });
    expect(soon).toEqual({ next: first, move: null });
    const almost = step(first, { fired: ['memory', 'oom-end'], now: NOW + ADAPTIVE_COOLDOWN_MS - 1 });
    expect(almost.move).toBeNull();
    const later = step(first, { fired: ['memory', 'oom-end'], now: NOW + ADAPTIVE_COOLDOWN_MS });
    expect(later.move).toBe('lower');
    expect(later.next).toMatchObject({ effective: 2, lastLowerAt: NOW + ADAPTIVE_COOLDOWN_MS, movedAt: NOW + ADAPTIVE_COOLDOWN_MS });
  });
  it('a raise does not restart the lowering cooldown', () => {
    const s = rowOf({ effective: 4, lastLowerAt: NOW - 40 * MIN, lastRaiseAt: NOW - 2 * MIN, movedAt: NOW - 2 * MIN, move: 'raise', signals: [] });
    expect(step(s, { fired: ['memory', 'oom-end'] }).move).toBe('lower');
  });
  it('signals that fire block every raise', () => {
    const s = rowOf();
    expect(step(s, { fired: ['memory'], demand: true, cleanSince: NOW - 90 * MIN })).toEqual({ next: s, move: null });
  });
  it('does not mutate its input', () => {
    const s = rowOf({ lastLowerAt: null });
    const copy = structuredClone(s);
    step(s, { fired: ['memory', 'oom-end'] });
    expect(s).toEqual(copy);
  });
});

describe('adaptiveStep: climbing back', () => {
  it('with demand: one step after 30 clean minutes, and not at 29', () => {
    const s = rowOf({ effective: 4 });
    expect(step(s, { demand: true, cleanSince: NOW - 29 * MIN })).toEqual({ next: s, move: null });
    const r = step(s, { demand: true, cleanSince: NOW - ADAPTIVE_RAISE_CLEAN_MS });
    expect(r.move).toBe('raise');
    expect(r.next).toEqual({ ...s, effective: 5, movedAt: NOW, move: 'raise', signals: [], lastRaiseAt: NOW });
  });
  it('with demand: at most one raise per 30 minutes', () => {
    const s = rowOf({ effective: 5, lastRaiseAt: NOW - 10 * MIN, movedAt: NOW - 10 * MIN, move: 'raise', signals: [] });
    expect(step(s, { demand: true, cleanSince: NOW - 31 * MIN })).toEqual({ next: s, move: null });
    expect(step({ ...s, lastRaiseAt: NOW - ADAPTIVE_RAISE_CLEAN_MS }, { demand: true, cleanSince: NOW - 31 * MIN }).move).toBe('raise');
  });
  it('idle: one step after 60 clean minutes with no demand, and not at 59', () => {
    const s = rowOf({ effective: 4 });
    expect(step(s, { cleanSince: NOW - 59 * MIN })).toEqual({ next: s, move: null });
    const r = step(s, { cleanSince: NOW - ADAPTIVE_IDLE_CLEAN_MS });
    expect(r.move).toBe('idle-raise');
    expect(r.next).toMatchObject({ effective: 5, move: 'idle-raise', signals: [], lastRaiseAt: NOW, movedAt: NOW });
  });
  it('idle: one step per 60 minutes, measured from the later of the clean start and the last raise', () => {
    const s = rowOf({ effective: 5, lastRaiseAt: NOW - 59 * MIN, movedAt: NOW - 59 * MIN, move: 'idle-raise', signals: [] });
    expect(step(s, { cleanSince: NOW - 3 * 60 * MIN })).toEqual({ next: s, move: null });
    expect(step({ ...s, lastRaiseAt: NOW - 60 * MIN }, { cleanSince: NOW - 3 * 60 * MIN }).move).toBe('idle-raise');
  });
  it('with demand at 31 clean minutes but a raise 10 minutes ago: no raise of either kind', () => {
    const s = rowOf({ effective: 5, lastRaiseAt: NOW - 10 * MIN, movedAt: NOW - 10 * MIN, move: 'raise', signals: [] });
    expect(step(s, { demand: true, cleanSince: NOW - 31 * MIN }).move).toBeNull();
  });
  it('demand ends the idle wait: with demand a clean 30 raises, with none it does not', () => {
    const s = rowOf({ effective: 4 });
    expect(step(s, { demand: false, cleanSince: NOW - 31 * MIN }).move).toBeNull();
    expect(step(s, { demand: true, cleanSince: NOW - 31 * MIN }).move).toBe('raise');
  });
  it('never above the ceiling: at the ceiling nothing moves, and a raise to it stays on it', () => {
    const atCeiling = rowOf({ effective: 8, move: 'raise', signals: [] });
    expect(step(atCeiling, { demand: true, cleanSince: NOW - 3 * 60 * MIN })).toEqual({ next: atCeiling, move: null });
    const near = rowOf({ effective: 7 });
    expect(step(near, { demand: true, cleanSince: NOW - 3 * 60 * MIN }).next?.effective).toBe(8);
  });
  it('an absent row with nothing to do stays absent', () => {
    expect(step(null, { demand: true, cleanSince: NOW - 3 * 60 * MIN })).toEqual({ next: null, move: null });
  });
});

describe('adaptiveStep: the ceiling moves', () => {
  it('at the old ceiling, it follows a raised one (a ceiling move)', () => {
    const s = rowOf({ effective: 8, ceiling: 8, move: 'raise', signals: [] });
    const r = step(s, { ceiling: 10 });
    expect(r.move).toBe('ceiling');
    expect(r.next).toMatchObject({ effective: 10, ceiling: 10, movedAt: NOW, move: 'ceiling', signals: [] });
  });
  it('below the old ceiling, a raised ceiling is recorded and the effective cap stays (no move)', () => {
    const s = rowOf({ effective: 4, ceiling: 8 });
    expect(step(s, { ceiling: 10, cleanSince: NOW })).toEqual({ next: { ...s, ceiling: 10 }, move: null });
  });
  it('a ceiling lowered under the effective cap drops it to the ceiling', () => {
    const s = rowOf({ effective: 6, ceiling: 8 });
    const r = step(s, { ceiling: 3 });
    expect(r.move).toBe('ceiling');
    expect(r.next).toMatchObject({ effective: 3, ceiling: 3, movedAt: NOW, move: 'ceiling' });
  });
  it('a lowered ceiling that leaves the effective cap alone is recorded with no move', () => {
    const s = rowOf({ effective: 4, ceiling: 8 });
    expect(step(s, { ceiling: 6, cleanSince: NOW })).toEqual({ next: { ...s, ceiling: 6 }, move: null });
  });
  it('the move keeps the lowering and raise times, and it is one move a step even when signals fire', () => {
    const s = rowOf({ effective: 6, ceiling: 8, lastLowerAt: NOW - 20 * MIN, lastRaiseAt: NOW - 50 * MIN });
    const r = step(s, { ceiling: 3, fired: ['memory', 'oom-end'] });
    expect(r.move).toBe('ceiling');
    expect(r.next).toMatchObject({ effective: 3, lastLowerAt: NOW - 20 * MIN, lastRaiseAt: NOW - 50 * MIN });
  });
  it('a row older than the restart age goes back to the ceiling, and the next corroborated sample lowers it again', () => {
    const s = rowOf({ effective: 4, ceiling: 8, movedAt: NOW - 2 * 60 * MIN, lastLowerAt: NOW - 2 * 60 * MIN });
    const r = step(s, { fired: ['memory', 'oom-end'] });
    expect(r.move).toBe('ceiling');
    expect(r.next).toMatchObject({ effective: 8, ceiling: 8, movedAt: NOW, lastLowerAt: NOW - 2 * 60 * MIN });
    expect(step(r.next, { fired: ['memory', 'oom-end'], now: NOW + MIN, cleanSince: NOW + MIN }).next?.effective).toBe(4);
  });
});

describe('adaptiveStep: the age reset, at restart or under signals only (D-9358)', () => {
  const aged = (ago: number): AdaptiveState => rowOf({ effective: 4, movedAt: NOW - ago, lastLowerAt: NOW - ago });
  it('at restart a cut 60 minutes old goes to the ceiling, and one a millisecond younger stands', () => {
    expect(step(aged(ADAPTIVE_RESTART_MAX_AGE_MS), { restart: true, cleanSince: NOW })).toMatchObject({ move: 'ceiling', aged: true, next: { effective: 8 } });
    expect(step(aged(ADAPTIVE_RESTART_MAX_AGE_MS - 1), { restart: true, cleanSince: NOW })).toMatchObject({ move: null, next: { effective: 4 } });
  });
  it('under one standing signal a cut 60 minutes old goes to the ceiling (plan Q4), and one a millisecond younger holds', () => {
    expect(step(aged(ADAPTIVE_RESTART_MAX_AGE_MS), { fired: ['memory'], cleanSince: NOW })).toMatchObject({ move: 'ceiling', aged: true, next: { effective: 8 } });
    expect(step(aged(ADAPTIVE_RESTART_MAX_AGE_MS - 1), { fired: ['memory'], cleanSince: NOW })).toMatchObject({ move: null, next: { effective: 4 } });
  });
  it('a ceiling move that follows the operator\'s ceiling is never marked aged, even an hour on and under a signal (review 4979 F3)', () => {
    const raised = step(rowOf({ effective: 8, ceiling: 8, movedAt: NOW - 2 * 60 * MIN }), { ceiling: 12, fired: ['memory'], restart: true });
    expect(raised).toMatchObject({ move: 'ceiling', next: { effective: 12 } });
    expect(raised.aged).toBeUndefined();
    const lowered = step(aged(2 * 60 * MIN), { ceiling: 3, fired: ['memory'], restart: true });
    expect(lowered).toMatchObject({ move: 'ceiling', next: { effective: 3 } });
    expect(lowered.aged).toBeUndefined();
  });
  it('a clean cut is never reset by age: past the hour it takes the idle raise, not the ceiling', () => {
    expect(step(aged(2 * 60 * MIN), { cleanSince: NOW - 2 * 60 * MIN })).toMatchObject({ move: 'idle-raise', next: { effective: 5 } });
  });
  it('with no demand a cut climbs one step an hour back to the ceiling, never jumping to it', () => {
    let row = step(null, { fired: ['memory', 'oom-end'] }).next;
    const moves: string[] = [];
    for (let m = 1; m <= 5 * 60; m++) {
      const r = step(row, { now: NOW + m * MIN, cleanSince: NOW });
      if (r.move !== null) moves.push(`${m} ${r.move} ${r.next?.effective}`);
      row = r.next;
    }
    expect(moves).toEqual(['60 idle-raise 5', '120 idle-raise 6', '180 idle-raise 7', '240 idle-raise 8']);
  });
});

describe('adaptiveStep: a clock that stepped back', () => {
  it('a row stamped in the future counts from now: a hold that returns the re-stamped row', () => {
    const s = rowOf({ effective: 4, movedAt: NOW + 3 * 60 * MIN, lastLowerAt: NOW + 3 * 60 * MIN, lastRaiseAt: NOW + 2 * 60 * MIN });
    expect(step(s, { cleanSince: NOW })).toEqual({ next: { ...s, movedAt: NOW, lastLowerAt: NOW, lastRaiseAt: NOW }, move: null });
  });
  it('after the re-stamp the cooldown counts from now, not from the future stamp', () => {
    const s = rowOf({ effective: 4, movedAt: NOW + 3 * 60 * MIN, lastLowerAt: NOW + 3 * 60 * MIN });
    const held = step(s, { fired: ['memory', 'oom-end'] }).next!;
    expect(held.effective).toBe(4);
    expect(step(held, { fired: ['memory', 'oom-end'], now: NOW + ADAPTIVE_COOLDOWN_MS }).next).toMatchObject({ effective: 2, move: 'lower' });
  });
  it('a row stamped now or earlier is passed through untouched', () => {
    const s = rowOf({ effective: 4, movedAt: NOW, lastLowerAt: NOW, lastRaiseAt: null });
    expect(step(s, { cleanSince: NOW }).next).toBe(s);
  });
});

describe('adaptiveInForce', () => {
  const read = (row: AdaptiveState): AdaptiveCapRead => ({ kind: 'row', row });
  /** The lane's last pass a sample ago: a lane that lives. */
  const LIVE = NOW - MIN;
  it('an absent or unreadable row is the ceiling: null', () => {
    expect(adaptiveInForce({ kind: 'absent' }, 8, true, NOW, LIVE)).toBeNull();
    expect(adaptiveInForce({ kind: 'unreadable', detail: 'fixture' }, 8, true, NOW, LIVE)).toBeNull();
  });
  it('a fresh row stands: its effective cap, its signals and its time, live when armed and shadow when not', () => {
    const row = rowOf({ effective: 4, movedAt: NOW - 10 * MIN });
    expect(adaptiveInForce(read(row), 8, true, NOW, LIVE)).toEqual({ mode: 'live', ceiling: 8, effective: 4, signals: ['memory', 'oom-end'], movedAt: NOW - 10 * MIN });
    expect(adaptiveInForce(read(row), 8, false, NOW, LIVE)).toMatchObject({ mode: 'shadow', effective: 4 });
  });
  it('while the lane lives the row stands whatever its age: only the lane ages a cut (D-9364, review 4979 F1)', () => {
    expect(adaptiveInForce(read(rowOf({ movedAt: NOW - ADAPTIVE_RESTART_MAX_AGE_MS })), 8, true, NOW, LIVE)).toMatchObject({ effective: 4 });
    expect(adaptiveInForce(read(rowOf({ movedAt: NOW - 2 * 60 * MIN })), 8, true, NOW, LIVE)).toMatchObject({ effective: 4 });
  });
  it('a lane with no pass since boot, or whose last pass is more than three samples old, keeps no row: the ceiling', () => {
    const row = read(rowOf({ movedAt: NOW - 10 * MIN }));
    expect(adaptiveInForce(row, 8, true, NOW, null)).toBeNull();
    expect(adaptiveInForce(row, 8, true, NOW, NOW - ADAPTIVE_LANE_STALE_MS - 1)).toBeNull();
    expect(adaptiveInForce(row, 8, true, NOW, NOW - ADAPTIVE_LANE_STALE_MS)).toMatchObject({ effective: 4 });
    // a last pass stamped after `now` (a clock that stepped back) is a lane that lives
    expect(adaptiveInForce(row, 8, true, NOW, NOW + 5 * MIN)).toMatchObject({ effective: 4 });
  });
  it('a ceiling lowered under the effective cap: the effective cap reads the ceiling', () => {
    expect(adaptiveInForce(read(rowOf({ effective: 6, ceiling: 8, movedAt: NOW - MIN })), 3, true, NOW, LIVE)).toMatchObject({ ceiling: 3, effective: 3 });
    expect(adaptiveInForce(read(rowOf({ effective: 4, ceiling: 8, movedAt: NOW - MIN })), 3, true, NOW, LIVE)).toMatchObject({ ceiling: 3, effective: 3 });
  });
  it('a row that sat at its own ceiling follows a raised one; one below it does not', () => {
    expect(adaptiveInForce(read(rowOf({ effective: 8, ceiling: 8, movedAt: NOW - MIN })), 10, true, NOW, LIVE)).toMatchObject({ ceiling: 10, effective: 10 });
    expect(adaptiveInForce(read(rowOf({ effective: 4, ceiling: 8, movedAt: NOW - MIN })), 10, true, NOW, LIVE)).toMatchObject({ ceiling: 10, effective: 4 });
  });
  it('never below 1', () => {
    expect(adaptiveInForce(read(rowOf({ effective: 0, movedAt: NOW - MIN })), 8, true, NOW, LIVE)?.effective).toBe(1);
  });
});

describe('adaptiveMoveNotice', () => {
  const next = (over: Partial<AdaptiveState>): AdaptiveState => rowOf({ movedAt: NOW, ...over });
  it('a lowering names both numbers and the signals; in shadow it says would lower', () => {
    const n = next({ effective: 4, move: 'lower', signals: ['memory', 'oom-end'] });
    expect(adaptiveMoveNotice(8, n, 'live').title).toBe('run cap lowered 8 → 4 (memory, oom-end)');
    expect(adaptiveMoveNotice(8, n, 'shadow').title).toBe('run cap would lower 8 → 4 (memory, oom-end)');
    expect(adaptiveMoveNotice(8, n, 'live').dedupeKey).toBe(`run-cap:adaptive:${NOW}:4`);
  });
  it('a raise, an idle raise and a return to the ceiling', () => {
    expect(adaptiveMoveNotice(4, next({ effective: 5, move: 'raise', signals: [] }), 'live').title).toBe('run cap raised 4 → 5');
    expect(adaptiveMoveNotice(4, next({ effective: 5, move: 'raise', signals: [] }), 'shadow').title).toBe('run cap would raise 4 → 5');
    expect(adaptiveMoveNotice(5, next({ effective: 6, move: 'idle-raise', signals: [] }), 'live').title).toBe('run cap raised 5 → 6');
    expect(adaptiveMoveNotice(4, next({ effective: 8, ceiling: 8, move: 'ceiling', signals: [] }), 'live').title).toBe('run cap back to the ceiling, 8');
    expect(adaptiveMoveNotice(4, next({ effective: 8, ceiling: 8, move: 'ceiling', signals: [] }), 'shadow').title).toBe('run cap would go back to the ceiling, 8');
  });
  it('an age reset says the cut aged out, at restart or while what fired fires, in one and in many; a follow of the ceiling never does (review 4979 F3)', () => {
    const n = next({ effective: 8, ceiling: 8, move: 'ceiling', signals: [] });
    expect(adaptiveMoveNotice(4, n, 'live', []).title).toBe('run cap back to the ceiling, 8 (the cut aged out at restart)');
    expect(adaptiveMoveNotice(4, n, 'shadow', ['memory']).title).toBe('run cap would go back to the ceiling, 8 (the cut aged out while memory fires)');
    const many = adaptiveMoveNotice(4, n, 'live', ['memory', 'provider-overload']);
    expect(many.title).toBe('run cap back to the ceiling, 8 (the cut aged out while memory, provider-overload fire)');
    expect(many.body).toMatch(/^The last cut is an hour old while memory, provider-overload fire, so the cap starts again at the ceiling \(8\)\./);
    // the same move as a follow (no age reset): no cause, whatever fires around it
    expect(adaptiveMoveNotice(4, next({ effective: 12, ceiling: 12, move: 'ceiling', signals: [] }), 'live').title).toBe('run cap back to the ceiling, 12');
    expect(adaptiveMoveNotice(4, n, 'live', []).dedupeKey).toBe(adaptiveMoveNotice(4, n, 'live').dedupeKey);
  });
  it('a ceiling move that is a drop under a lowered ceiling reads plainly, and the body says what the cap does', () => {
    const n = adaptiveMoveNotice(6, next({ effective: 3, ceiling: 3, move: 'ceiling', signals: [] }), 'live');
    expect(n.title).toBe('run cap back to the ceiling, 3');
    expect(n.body).toMatch(/new starts/);
    expect(n.body).toMatch(/stops? no running worker|nothing (running )?is stopped|never stops/i);
  });
  it('the key names the time and the number, so each move is one line', () => {
    const a = adaptiveMoveNotice(8, next({ effective: 4, move: 'lower' }), 'live').dedupeKey;
    const b = adaptiveMoveNotice(4, next({ effective: 2, move: 'lower', movedAt: NOW + 15 * MIN }), 'live').dedupeKey;
    expect(a).not.toBe(b);
  });
  it('a shadow and a live line of one move share the key (one lane writes one of them)', () => {
    const n = next({ effective: 4, move: 'lower' });
    expect(adaptiveMoveNotice(8, n, 'shadow').dedupeKey).toBe(adaptiveMoveNotice(8, n, 'live').dedupeKey);
  });
});

/** The policy is L1 and its own docstring says it takes no clock, no fs, no store. A parse-based scan (`scan/parse.ts`, the
 *  ARCH-06 ratchet's way: it refuses a new literal source pin), so the docstring that NAMES them is no hit, only code is. */
describe('adaptiveCap.ts is the pure module it says it is', () => {
  const FILE = 'server/src/coord/adaptiveCap.ts';
  const parsed = parsedFile(FILE);
  const used = (names: readonly string[]): string[] =>
    identifierReferences(parsed.text, FILE, new Set(names)).map((r) => `${r.name}:${r.line}`);

  it('the scan is over real code, not an empty string', () => {
    expect(parsed.symbols.map((s) => s.name)).toEqual(expect.arrayContaining(['adaptiveStep', 'signalsOf', 'adaptiveInForce', 'adaptiveMoveNotice']));
  });
  it('imports nothing but L0 shared paths and sibling pure modules', () => {
    const specs = parsed.imports.map((e) => e.specifier);
    expect(specs.length).toBeGreaterThan(0);
    for (const s of specs) expect(s, `import of ${s}`).toMatch(/^(?:\.\.\/\.\.\/\.\.\/shared\/[\w.-]+\.js|\.\/[\w.-]+\.js)$/);
    expect(specs, 'the stall parser, reused and not copied').toContain('./stall.js');
    expect(parsed.imports.filter((e) => e.kind !== 'import'), 'no dynamic import, require or re-export').toEqual([]);
  });
  it('has no clock, no fs, no process and no console', () => {
    expect(used(['Date', 'performance', 'setTimeout', 'setInterval', 'queueMicrotask'])).toEqual([]);
    expect(used(['fs', 'readFileSync', 'writeFileSync', 'process', 'console', 'require', 'globalThis'])).toEqual([]);
  });
  it('CONTROL: the scan sees a clock, a console and a process when a source has them', () => {
    const src = 'export const f = () => { console.warn(Date.now(), process.env); };';
    expect(identifierReferences(src, 'x.ts', new Set(['Date', 'console', 'process'])).map((r) => r.name)).toEqual(['console', 'Date', 'process']);
  });
});
