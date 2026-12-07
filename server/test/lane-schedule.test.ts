// D-5862 (ARCH-68 #803; spec 2026-10-19 K11, §2.3's clock row): `LANE_SCHEDULE` is the one table of the watcher's
// cadences, and `LaneRunner` (behind `FleetWatcher.runLane`) is the one place a lane is throttled, kept to a single
// flight and caught. The rows here pin the table's own rules and the runner's four flight modes on an injected clock;
// `lane-beats-characterization.test.ts` pins the same four beats through `tick`.
import { RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { TIMER_LANE_PERIOD_MS } from '../../shared/continuity-timers.js';
import { OUTBOX_SEND_DEADLINE_MS } from '../../shared/push-outbox.js';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { INVARIANT_TABLE_SWEEP_MS, LANE_SCHEDULE, OUTBOX_LANE_PERIOD_MS, RESPONSES_LANE_PERIOD_MS, laneRow, type LaneRow } from '../src/laneSchedule.js';
import { LaneRunner } from '../src/laneRunner.js';
import { callsIn, symbolOf } from './scan/symbols.js';
import { CATALOGUE_POLL_INTERVAL_MS, SERVER_CAPS_WRITE_MS, CHILD_RECLAIM_SWEEP_MS } from '../src/laneSchedule.js';
import { HIBERNATE_SWEEP_MS, STOP_DONE_SWEEP_MS, DRIFT_SWEEP_MS, USAGE_SWEEP_MS, DECISION_ANCHOR_PERIOD_MS, LABEL_LANE_PERIOD_MS, QUIZ_LANE_PERIOD_MS } from '../src/laneSchedule.js';
import { LAUNCH_PROFILE_LANE_ROW } from '../src/continuity/profileLane.js';
import { MAIL_HOLD_LANE_ROW } from '../src/coord/mailHoldLane.js';
import { ADVISOR_COUNT_LANE_ROW } from '../src/continuity/advisorLane.js';
import { MAILHOLD_RENEW_UNDER_S } from '../../shared/mailHold.js';
import { parsedFile, sourceOfSymbol } from './scan/symbols.js';

const SRC = path.join(import.meta.dirname, '..', 'src');
const text = (rel: string): string => readFileSync(path.join(SRC, rel), 'utf8');
/** A file's declarations and import edges, read through scan/parse.ts (ARCH-06: a pin keyed on a binding, not a line). */
const parsed = (rel: string) => parsedFile(path.join(SRC, rel));
/** The initialiser of `rel`'s one binding `name`, or null when the file declares none. */
const initOf = (rel: string, name: string): string | null => {
  const found = parsed(rel).bindings.filter((b) => b.name === name);
  if (found.length > 1) throw new Error(`${rel} declares ${name} ${found.length} times`);
  return found[0]?.init ?? null;
};
/** True when `rel` re-exports `name` from `specifier` (`export { name } from '…'`). */
const reExports = (rel: string, name: string, specifier: string): boolean =>
  parsed(rel).imports.some((e) => e.kind === 'export-from' && e.specifier === specifier && e.names.includes(name));

/** The safety intervals that are NOT cadences (spec K11): a lane's cadence is never derived from one of these. */
const SAFETY_CONSTANTS = [
  'CHILD_RECLAIM_STALL_MS', 'COLLECT_AUDIT_STALL_MS', 'DELEGATION_RECOVERY_RETRY_MS', 'PR_SWEEP_STUCK_MS',
  'MAIL_REPLAY_MS', 'MAIL_BACKOFF_MS', 'PR_BACKOFF_MS',
];

const row = (over: Partial<LaneRow> & Pick<LaneRow, 'name'>): LaneRow => ({
  cadenceMs: 1000, derivedFrom: null, clock: 'wall', flight: 'none', warnKey: null, ...over,
});

/** A runner over test rows with a clock the test moves by hand. */
function rig(rows: LaneRow[], warn: (m: string) => void = () => {}) {
  const t = { wall: 1_000_000, mono: 5_000 };
  const runner = new LaneRunner({ wall: () => t.wall, mono: () => t.mono }, rows, warn);
  return { t, runner };
}

function deferred<T = void>() {
  let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

describe('LANE_SCHEDULE — the table', () => {
  it('every row has a unique name and a positive finite cadence', () => {
    const names = LANE_SCHEDULE.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const r of LANE_SCHEDULE) {
      expect(Number.isFinite(r.cadenceMs) && r.cadenceMs > 0, `${r.name}'s cadence`).toBe(true);
      expect(['mono', 'wall']).toContain(r.clock);
      expect(['skip', 'join', 'join-rerun', 'none']).toContain(r.flight);
    }
  });

  it('every derivedFrom names a constant that exists, with a reason', () => {
    for (const r of LANE_SCHEDULE) {
      if (r.derivedFrom === null) continue;
      const named = LANE_SCHEDULE.find((o) => o.name === r.derivedFrom!.name);
      // Declared here, or imported here by name from the one module that declares it (the generations row's
      // RENEWAL_LANE_PERIOD_MS, whose home is shared/continuity.ts beside the observed step cap it bounds).
      const declared = new RegExp(`export const ${r.derivedFrom.name}\\b`).test(text('laneSchedule.ts'))
        || new RegExp(`^import \\{[^}]*\\b${r.derivedFrom.name}\\b[^}]*\\} from `, 'm').test(text('laneSchedule.ts'));
      expect(named !== undefined || declared, `${r.name} is derived from ${r.derivedFrom.name}, which exists nowhere`).toBe(true);
      expect(r.derivedFrom.reason.length, `${r.name}'s derivation carries no reason`).toBeGreaterThan(0);
    }
  });

  it('a shared cadence has one home, here, and its old home re-exports it rather than declaring a second copy', () => {
    expect(initOf('laneSchedule.ts', 'CATALOGUE_POLL_INTERVAL_MS')).toBe('30 * 60_000');
    expect(initOf('laneSchedule.ts', 'SERVER_CAPS_WRITE_MS')).toBe('60_000');
    const table = initOf('laneSchedule.ts', 'LANE_SCHEDULE') ?? '';
    expect(table).toMatch(/cadenceMs: CATALOGUE_POLL_INTERVAL_MS\b/);
    expect(table).toMatch(/cadenceMs: SERVER_CAPS_WRITE_MS\b/);
    expect(initOf('update/catalogue.ts', 'CATALOGUE_POLL_INTERVAL_MS'), 'catalogue.ts declares a second copy').toBeNull();
    expect(reExports('update/catalogue.ts', 'CATALOGUE_POLL_INTERVAL_MS', '../laneSchedule.js')).toBe(true);
    expect(initOf('update/serverCaps.ts', 'SERVER_CAPS_WRITE_MS'), 'serverCaps.ts declares a second copy').toBeNull();
    expect(reExports('update/serverCaps.ts', 'SERVER_CAPS_WRITE_MS', '../laneSchedule.js')).toBe(true);
    expect(text('watch.ts'), 'the watcher holds a cadence of its own').not.toMatch(/\b(?:CAPS_REFRESH_MS|UPDATE_INVENTORY_MS|UPDATE_CATALOGUE_MS)\s*=/);
    expect(laneRow('catalogue').cadenceMs).toBe(CATALOGUE_POLL_INTERVAL_MS);
    expect(laneRow('serverCaps').cadenceMs).toBe(SERVER_CAPS_WRITE_MS);
  });

  it('no row\'s cadence is a safety constant', () => {
    for (const r of LANE_SCHEDULE) {
      expect(SAFETY_CONSTANTS, `${r.name} takes its cadence from a safety interval`).not.toContain(r.derivedFrom?.name);
    }
    const table = initOf('laneSchedule.ts', 'LANE_SCHEDULE') ?? '';
    for (const s of SAFETY_CONSTANTS) expect(table, `${s} is a row`).not.toMatch(new RegExp(`cadenceMs: ${s}\\b`));
  });

  it('a staleAfterMs rides a skip row only, and the four beats of this PR are the rows named', () => {
    for (const r of LANE_SCHEDULE) if (r.staleAfterMs !== undefined) expect(r.flight).toBe('skip');
    expect(LANE_SCHEDULE.map((r) => r.name)).toEqual(expect.arrayContaining(['caps', 'catalogue', 'inventory', 'serverCaps']));
    expect(laneRow('inventory').flight).toBe('join-rerun');
    expect(laneRow('serverCaps').flight).toBe('join');
  });
});

describe('LaneRunner — the throttle', () => {
  it('runs on the first call, then throttles on the row\'s cadence, at the boundary', async () => {
    const { t, runner } = rig([row({ name: 'caps' })]);
    const fn = vi.fn(async () => 1);
    await runner.run('caps', fn);
    expect(runner.run('caps', fn)).toBeNull();
    t.wall += 999;
    expect(runner.run('caps', fn)).toBeNull();
    t.wall += 1;
    await runner.run('caps', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('stamps before it awaits: a second call during the first\'s await is throttled', async () => {
    const { runner } = rig([row({ name: 'caps' })]);
    const gate = deferred();
    const fn = vi.fn(() => gate.promise);
    const first = runner.run('caps', fn);
    expect(first).not.toBeNull();
    expect(runner.run('caps', fn), 'a tick landing mid-run ran the lane again').toBeNull();
    gate.resolve();
    await first;
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('reads the row\'s own clock', async () => {
    const { t, runner } = rig([row({ name: 'caps', clock: 'mono' })]);
    const fn = vi.fn(async () => {});
    await runner.run('caps', fn);
    t.wall += 10_000;                                   // the wall clock does not move a mono row
    expect(runner.run('caps', fn)).toBeNull();
    t.mono += 1000;
    await runner.run('caps', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('returns the lane\'s promise without awaiting it for its caller: a caller that does not await it is not delayed', async () => {
    const { runner } = rig([row({ name: 'caps' })]);
    const never = new Promise<void>(() => {});
    const p = runner.run('caps', () => never);
    expect(p).toBeInstanceOf(Promise);
    expect(runner.inFlight('caps')).not.toBeNull();
  });

  it('a synchronous throw becomes a rejection, not a throw out of the caller', async () => {
    const { runner } = rig([row({ name: 'caps' })]);
    const p = runner.run('caps', () => { throw new Error('boom'); });
    await expect(p).rejects.toThrow('boom');
  });
});

describe('LaneRunner — kick, stamp, restamp', () => {
  it('kick makes the next call run', async () => {
    const { runner } = rig([row({ name: 'caps' })]);
    const fn = vi.fn(async () => {});
    await runner.run('caps', fn);
    expect(runner.run('caps', fn)).toBeNull();
    runner.kick('caps');
    await runner.run('caps', fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('stamp pushes the beat back as a run would', async () => {
    const { t, runner } = rig([row({ name: 'caps' })]);
    t.wall += 5000;
    runner.stamp('caps');
    expect(runner.run('caps', async () => {}), 'an on-demand stamp did not defer the beat').toBeNull();
    t.wall += 1000;
    expect(runner.due('caps')).toBe(true);
  });

  it('restamp moves the stamp to the decision clock, and the next call is throttled from there', async () => {
    const { t, runner } = rig([row({ name: 'caps', clock: 'mono' })]);
    const gate = deferred();
    const first = runner.run('caps', () => gate.promise);
    t.mono += 900;                                      // a slow gather
    runner.restamp('caps');
    gate.resolve();
    await first;
    t.mono += 500;                                      // 1400 from the start, 500 from the decision
    expect(runner.run('caps', async () => {}), 'a slow gather re-stamps from the decision').toBeNull();
    t.mono += 500;
    expect(runner.due('caps')).toBe(true);
  });

  it('inFlight answers the run in flight, then null', async () => {
    const { runner } = rig([row({ name: 'caps', flight: 'join' })]);
    expect(runner.inFlight('caps')).toBeNull();
    const gate = deferred();
    const p = runner.run('caps', () => gate.promise)!;
    expect(runner.inFlight('caps')).toBe(p);
    gate.resolve();
    await p;
    expect(runner.inFlight('caps')).toBeNull();
  });
});

describe('LaneRunner — the four flight modes', () => {
  it('skip: a call during a run is refused', async () => {
    const { t, runner } = rig([row({ name: 'pr', flight: 'skip', cadenceMs: 10 })]);
    const gate = deferred();
    const fn = vi.fn(() => gate.promise);
    const first = runner.run('pr', fn);
    t.wall += 100;
    expect(runner.run('pr', fn), 'a due call during a run started a second').toBeNull();
    gate.resolve();
    await first;
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('none: runs overlap', async () => {
    const { t, runner } = rig([row({ name: 'caps', flight: 'none', cadenceMs: 10 })]);
    const gate = deferred();
    const fn = vi.fn(() => gate.promise);
    runner.run('caps', fn);
    t.wall += 100;
    runner.run('caps', fn);
    expect(fn).toHaveBeenCalledTimes(2);
    gate.resolve();
  });

  it('join: a call during a run hands back the same promise and starts nothing', async () => {
    const { runner } = rig([row({ name: 'serverCaps', flight: 'join' })]);
    const gate = deferred<string>();
    const fn = vi.fn(() => gate.promise);
    const a = runner.runNow('serverCaps', fn);
    const b = runner.runNow('serverCaps', fn);
    expect(b, 'a second caller started a second run').toBe(a);
    gate.resolve('x');
    await expect(a).resolves.toBe('x');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('join-rerun: joiners queue exactly one rerun, however many come', async () => {
    const { runner } = rig([row({ name: 'inventory', flight: 'join-rerun' })]);
    const gate = deferred();
    const fn = vi.fn(() => gate.promise);
    const again = vi.fn();
    const first = runner.runNow('inventory', fn);
    for (let i = 0; i < 3; i++) { runner.runNow('inventory', fn); runner.requestRerun('inventory', again); }
    expect(fn).toHaveBeenCalledTimes(1);
    expect(again).not.toHaveBeenCalled();
    gate.resolve();
    await first;
    await Promise.resolve();
    expect(again, 'joiners during a run did not cause exactly one rerun').toHaveBeenCalledTimes(1);
  });

  it('join-rerun: a request while nothing runs queues nothing; on a join row it queues nothing at all', async () => {
    const { runner } = rig([row({ name: 'inventory', flight: 'join-rerun' }), row({ name: 'serverCaps', flight: 'join' })]);
    const again = vi.fn();
    runner.requestRerun('inventory', again);
    const gate = deferred();
    const joined = runner.runNow('serverCaps', () => gate.promise);
    runner.requestRerun('serverCaps', again);
    gate.resolve();
    await joined;
    await Promise.resolve();
    expect(again).not.toHaveBeenCalled();
  });

  it('a staleAfterMs row abandons a stuck run, and the old run cannot clear the new run', async () => {
    const { t, runner } = rig([row({ name: 'pr', flight: 'skip', cadenceMs: 10, staleAfterMs: 1000 })]);
    const oldGate = deferred();
    const newGate = deferred();
    const old = runner.run('pr', () => oldGate.promise)!;
    t.wall += 500;
    expect(runner.run('pr', () => newGate.promise), 'abandoned a run that was not stuck').toBeNull();
    t.wall += 600;
    const fresh = runner.run('pr', () => newGate.promise);
    expect(fresh, 'a stuck run was not abandoned').not.toBeNull();
    oldGate.resolve();
    await old;
    expect(runner.inFlight('pr'), 'the late run cleared the new run\'s flight').toBe(fresh);
    newGate.resolve();
    await fresh;
    expect(runner.inFlight('pr')).toBeNull();
  });
});

describe('LaneRunner — the catch', () => {
  it('a row with a warnKey catches a rejection with its sentence, and the next call runs', async () => {
    const said: string[] = [];
    const { t, runner } = rig([row({ name: 'catalogue', warnKey: 'ccrc-server: the lane rejected', cadenceMs: 10 })], (m) => said.push(m));
    await expect(runner.run('catalogue', async () => { throw new Error('nope'); })).resolves.toBeUndefined();
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^ccrc-server: the lane rejected: Error: nope/);
    t.wall += 10;
    const fn = vi.fn(async () => {});
    await runner.run('catalogue', fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('a row with no warnKey hands the rejection back to its caller, whose own catch decides', async () => {
    const said: string[] = [];
    const { runner } = rig([row({ name: 'caps' })], (m) => said.push(m));
    await expect(runner.run('caps', async () => { throw new Error('nope'); })).rejects.toThrow('nope');
    expect(said).toEqual([]);
  });

  it('runNow refuses a skip row: an on-demand caller needs a run to join', () => {
    const { runner } = rig([row({ name: 'pr', flight: 'skip' })]);
    expect(() => runner.runNow('pr', async () => {})).toThrow(/skip row/);
  });

  it('runNow refuses a row that warns: an on-demand caller owns its own rejection', () => {
    const { runner } = rig([row({ name: 'catalogue', warnKey: 'x' })]);
    expect(() => runner.runNow('catalogue', async () => {})).toThrow(/warnKey/);
  });
});

describe('the nine sweep lanes outside coordination (D-5862, PR 1b)', () => {
  const NINE: Array<[string, number]> = [
    ['tasks', 10_000], ['usage', 60_000], ['pr', 120_000], ['names', 10_000], ['divergences', 60_000],
    ['lifecycle', 5_000], ['readiness', 600_000], ['ledgerReconcile', 900_000], ['ledgerFloor', 3_600_000],
  ];

  it.each(NINE)('the %s row exists, on the monotonic clock (OA-C4), at %i ms', (name, cadenceMs) => {
    const r = laneRow(name);
    expect(r.cadenceMs).toBe(cadenceMs);
    expect(r.clock).toBe('mono');
    expect(r.derivedFrom).toBeNull();
  });

  it('only the PR sweep is single-flight, abandoning a stuck run at the backoff ceiling, and it carries both cadences', () => {
    const pr = laneRow('pr');
    expect(pr.flight).toBe('skip');
    expect(pr.staleAfterMs).toBe(900_000);
    expect(pr.activeCadenceMs).toBe(30_000);
    for (const [name] of NINE) if (name !== 'pr') expect(laneRow(name).flight, `${name} has no guard today`).toBe('none');
  });

  it('each cadence has one home, here: the watcher declares none of them', () => {
    const w = text('watch.ts');
    for (const c of ['TASK_SWEEP_MS', 'USAGE_SWEEP_MS', 'NAME_SWEEP_MS', 'DIVERGENCE_SWEEP_MS', 'LC_SWEEP_MS', 'READINESS_SWEEP_MS',
      'LEDGER_FLOOR_SWEEP_MS', 'LEDGER_RECONCILE_SWEEP_MS', 'PR_SWEEP_MS', 'PR_SWEEP_ACTIVE_MS', 'PR_SWEEP_STUCK_MS', 'PR_BACKOFF_MAX_MS']) {
      expect(w, `${c} is declared a second time in watch.ts`).not.toMatch(new RegExp(`const ${c}\\s*=\\s*[0-9]`));
      expect(text('laneSchedule.ts'), `${c} is declared nowhere here`).toMatch(new RegExp(`export const ${c}\\b`));
    }
  });

  it('the watcher keeps no clock or guard of these lanes', () => {
    const w = text('watch.ts');
    for (const f of ['lastTaskSweep', 'lastUsageSweep', 'lastPrSweep', 'prSweepStartedAt', 'lastNameSweep', 'lastDivergenceSweep',
      'lastLifecycleSweep', 'lastReadinessSweep', 'lastLedgerFloor', 'lastLedgerReconcile']) {
      expect(w, `${f} is still a field of the watcher`).not.toMatch(new RegExp(`\\b${f}\\b`));
    }
  });

  it('due(name, true) reads a row\'s active cadence; a row without one ignores the flag', () => {
    const { t, runner } = rig([row({ name: 'pr', cadenceMs: 120, activeCadenceMs: 30 }), row({ name: 'plain', cadenceMs: 120 })]);
    runner.stamp('pr'); runner.stamp('plain');
    t.wall += 30;
    expect(runner.due('pr')).toBe(false);
    expect(runner.due('pr', true)).toBe(true);
    expect(runner.due('plain', true), 'a row with no active cadence ran early').toBe(false);
    t.wall += 90;
    expect(runner.due('pr')).toBe(true);
  });

  it('a run is abandoned at exactly staleAfterMs, not a millisecond later', async () => {
    const { t, runner } = rig([row({ name: 'pr', flight: 'skip', cadenceMs: 10, staleAfterMs: 1000 })]);
    const first = deferred();
    void runner.run('pr', () => first.promise);
    t.wall += 999;
    expect(runner.run('pr', async () => {}), 'abandoned a run younger than the ceiling').toBeNull();
    t.wall += 1;
    const fn = vi.fn(async () => {});
    await runner.run('pr', fn);
    expect(fn, 'did not abandon a run at the ceiling').toHaveBeenCalledTimes(1);
    first.resolve();
  });
});

describe('the nine coordination lanes (D-5862, PR 2; the block-wake lane, D-8126)', () => {
  const ROWS: Array<[string, string, string]> = [
    ['claimRenew', 'mono', 'none'], ['claimLapse', 'mono', 'none'], ['stalls', 'mono', 'skip'], ['blockWakes', 'mono', 'skip'], ['idleNudge', 'mono', 'skip'],
    ['mail', 'mono', 'none'], ['asks', 'mono', 'none'], ['approvalPrune', 'mono', 'none'], ['digestBeat', 'mono', 'none'],
  ];

  it('each lane is a row on the monotonic clock (OA-C4), with the flight it has today', () => {
    for (const [name, clock, flight] of ROWS) {
      expect(laneRow(name).clock, `${name}'s clock`).toBe(clock);
      expect(laneRow(name).flight, `${name}'s flight`).toBe(flight);
    }
  });

  it('runSync runs the body once the cadence has elapsed on the row\'s clock, stamps that reading, and answers whether it ran', () => {
    const { t, runner } = rig([row({ name: 'beat', cadenceMs: 100, clock: 'mono' })]);
    const fn = vi.fn();
    t.mono = 1_000;
    expect(runner.runSync('beat', fn), 'a first beat').toBe(true);
    t.mono = 1_099;
    expect(runner.runSync('beat', fn), 'a beat inside the cadence').toBe(false);
    t.mono = 1_100;
    expect(runner.runSync('beat', fn), 'a beat at the cadence').toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('runSync takes the row\'s clock; a throw spends the slot and reaches the caller', () => {
    const { t, runner } = rig([row({ name: 'beat', cadenceMs: 100 })]);
    const boom = vi.fn(() => { throw new Error('body failed'); });
    expect(() => runner.runSync('beat', boom)).toThrow('body failed');
    expect(runner.runSync('beat', boom), 'a failed beat did not spend its slot').toBe(false);
    t.wall += 100;
    expect(() => runner.runSync('beat', boom)).toThrow('body failed');
    expect(boom).toHaveBeenCalledTimes(2);
  });

  it('a startsDue row is due at a clock reading of 0, and a plain wall row (stamp 0) is not due before its cadence', () => {
    const { t, runner } = rig([
      row({ name: 'due', cadenceMs: 100, startsDue: true }), row({ name: 'plain', cadenceMs: 100 }),
      row({ name: 'boot', cadenceMs: 100, clock: 'mono' }),
    ]);
    t.wall = 0;
    expect(runner.runSync('due', () => {})).toBe(true);
    t.wall = 50;
    expect(runner.runSync('plain', () => {})).toBe(false);
    t.mono = 0;
    expect(runner.runSync('boot', () => {}), 'a monotonic row at its boot reading').toBe(true);
  });

  it('kick returns a row to due inside its cadence on the monotonic clock', () => {
    const { t, runner } = rig([row({ name: 'due', cadenceMs: 100, clock: 'mono', startsDue: true })]);
    t.mono = 10_000;
    expect(runner.runSync('due', () => {})).toBe(true);
    expect(runner.runSync('due', () => {}), 'a second beat at the same reading').toBe(false);
    runner.kick('due');
    expect(runner.runSync('due', () => {})).toBe(true);
  });

  // D-8197: no caller hands in a clock reading. A synchronous lane is timed on its row's own clock (the monotonic one
  // for all four synchronous lanes), never on a wall reading a caller took.
  it('runSync and runLaneSync take no clock reading (D-8197)', () => {
    expect(LaneRunner.prototype.runSync.length, 'runSync\'s parameters').toBe(2);
    expect(sourceOfSymbol(path.join(SRC, 'laneRunner.ts'), 'LaneRunner.runSync')).not.toMatch(/\bnow\b/);
    expect(sourceOfSymbol(path.join(SRC, 'watch.ts'), 'FleetWatcher.runLaneSync')).not.toMatch(/\bnow\b/);
  });
});

describe('the declared derivations are references, never a second literal', () => {
  it('the stall watch\'s cadence is the claim lanes\' constant, by reference', () => {
    expect(initOf('laneSchedule.ts', 'STALL_SWEEP_MS')).toBe('CLAIM_SWEEP_MS');
    expect(laneRow('stalls').derivedFrom?.name).toBe('CLAIM_SWEEP_MS');
    expect(laneRow('stalls').cadenceMs).toBe(laneRow('claimRenew').cadenceMs);
  });

  it('the digest beat and the approval prune are named rows, not bare literals in the watcher', () => {
    const digest = sourceOfSymbol(path.join(SRC, 'watch.ts'), 'FleetWatcher.sweepDigest')
      + sourceOfSymbol(path.join(SRC, 'watch.ts'), 'FleetWatcher.digestBeat');
    expect(digest).not.toMatch(/-\s*this\.lastDigestBeat/);
    expect(sourceOfSymbol(path.join(SRC, 'watch.ts'), 'FleetWatcher.sweepApprovals')).not.toMatch(/86_400_000/);
    expect(laneRow('digestBeat').cadenceMs).toBe(60_000);
    expect(laneRow('approvalPrune').cadenceMs).toBe(86_400_000);
  });

  // Landing order wave 4b, fix round 1 (R3, G1b and G1c). The radar lane reads a probe file per project, so its beat is a
  // minute and a pass still in flight is skipped, not joined. Literals on purpose, never `LANDING_RADAR_SWEEP_MS`: a test
  // that read the exported constant would move with a mutation of it.
  it('the landing radar lane is the 60 s, skip-while-in-flight row', () => {
    const r = laneRow('landingRadar');
    expect(r.cadenceMs).toBe(60_000);
    expect(r.flight).toBe('skip');
  });
});

describe('the four reclaim lanes (D-5862, PR 3)', () => {
  const ROWS: Array<[string, string, string]> = [
    ['childReclaim', 'mono', 'none'], ['collect', 'mono', 'skip'], ['archivedExpiry', 'mono', 'skip'], ['deadCoordinator', 'mono', 'join'],
  ];

  it('each lane is a row at the census\'s cadence, on the clock it throttles on today, with the flight it has today', () => {
    for (const [name, clock, flight] of ROWS) {
      expect(laneRow(name).cadenceMs, `${name}'s cadence`).toBe(CHILD_RECLAIM_SWEEP_MS);
      expect(laneRow(name).clock, `${name}'s clock`).toBe(clock);
      expect(laneRow(name).flight, `${name}'s flight`).toBe(flight);
      expect(laneRow(name).warnKey, `${name} hands its rejection to tick's own catch`).toBeNull();
    }
  });

  it('the census\'s cadence has one home, here, and the watcher re-exports it; the three siblings follow it by reference', () => {
    expect(initOf('laneSchedule.ts', 'CHILD_RECLAIM_SWEEP_MS')).toBe('60_000');
    // A second declaration in the watcher would clash with its import of this one (tsc), so only the re-export is read here.
    for (const name of ['collect', 'archivedExpiry', 'deadCoordinator']) expect(laneRow(name).derivedFrom?.name, name).toBe('childReclaim');
    expect(laneRow('childReclaim').derivedFrom).toBeNull();
  });

  it('the collector\'s observation interval is the census cadence, by reference, in this module', () => {
    expect(initOf('laneSchedule.ts', 'COLLECT_OBSERVE_INTERVAL_MS')).toBe('CHILD_RECLAIM_SWEEP_MS');
  });

  it('the seal and the collector\'s and child reclaim\'s restamp go through the runner (the fields are gone: the ratchet in single-definition counts them)', () => {
    const watch = path.join(SRC, 'watch.ts');
    const called = (sym: string): string[] => callsIn(symbolOf(watch, sym)).flatMap((c) => (c.name === null ? [] : [c.name]));
    expect(called('FleetWatcher.sealDeadCoordinatorBreakerNow')).toContain('inFlight');
    expect(called('FleetWatcher.sealDeadCoordinatorBreaker')).toContain('inFlight');
    expect(called('FleetWatcher.collectPass')).toContain('restamp');
    expect(called('FleetWatcher.childReclaimPass')).toContain('restamp');
  });

  it('restamp takes the decision clock\'s own reading when handed one', () => {
    const { t, runner } = rig([row({ name: 'x', clock: 'mono', cadenceMs: 100 })]);
    runner.stamp('x');
    t.mono += 50;
    runner.restamp('x', 5_040);
    t.mono = 5_139;
    expect(runner.due('x'), 'the stamp was not the handed reading').toBe(false);
    t.mono = 5_140;
    expect(runner.due('x')).toBe(true);
  });
});

describe('every throttle is on the monotonic clock (OA-C4, ruled (a) on #803)', () => {
  it('no row of LANE_SCHEDULE is on the wall clock: 73 of 73 are monotonic (the adaptive run cap\'s sample, collaboration §5; the section comments\' erase lane, D-9227; the fleet-ticket lane, D-9206; the follow-up lane, Overlord W2 §5.4; the act journal\'s head-signing lane, Overlord W2 act journal A; the done-test lane, Overlord W2 done tests B; the label lane, Overlord W2 label queue; the Overlord readiness lane, Overlord §6.4; the authority witness lane, Overlord W1 §7.6; the limit sampler, Overlord W1 serviceability B; the sequence retention lane, Overlord §10.4; the Overlord inbox wake, W1 inbox Task 4; the coordinator advisor count lane, D-8971; the disk-lane stall alert, D-8955; the coordinator skill rollout mail, D-8126 A9-3; the block-wake lane, D-8126; the Linear plan sync, D-8182; the Linear drift pass, D-8183; the Linear migration, D-8186; the disk alarm, the tmp census and the stale-archive arm are rows, D-7895; the stuck verdict pass, D-8071; the run-close lane, D-8077; the case lane, Overlord §10.5; the generations lane, Overlord §3.3.11; the launch-profile lane, Overlord §3.6; the timers lane, Overlord §3.3.12; the quiz lane, Overlord §3.3.9; the push outbox lane, Overlord §6.7; the response lane, Overlord §4.3; the overlaps arm, Overlord §5.5; the forecast lane, Overlord §5.6; the decision anchors lane, Overlord W2; the skill self-install lane, D-8126; the mailhold projection, mid-turn mail PR 4; the admission wake, D-6095)', () => {
    expect(LANE_SCHEDULE.filter((r) => r.clock === 'wall').map((r) => r.name), 'a throttle on Date.now()').toEqual([]);
    expect(LANE_SCHEDULE.filter((r) => r.clock === 'mono')).toHaveLength(73);
  });

  it('the runner throttles a monotonic row on the monotonic reading: a wall step back runs it at its cadence, a step forward never early', () => {
    const { t, runner } = rig([row({ name: 'lane', cadenceMs: 100, clock: 'mono' })]);
    expect(runner.due('lane'), 'a first run').toBe(true);
    runner.stamp('lane');
    t.wall -= 3_600_000; t.mono += 100;
    expect(runner.due('lane'), 'a wall step back held a monotonic row').toBe(true);
    runner.stamp('lane');
    t.wall += 3_600_000;
    expect(runner.due('lane'), 'a wall step forward ran a monotonic row early').toBe(false);
  });

  it('runSync on a monotonic row throttles on the monotonic reading', () => {
    const { t, runner } = rig([row({ name: 'beat', cadenceMs: 100, clock: 'mono' })]);
    const fn = vi.fn();
    expect(runner.runSync('beat', fn)).toBe(true);
    t.wall += 1_000_000;
    expect(runner.runSync('beat', fn), 'the wall clock moved a monotonic row').toBe(false);
    t.mono += 100;
    expect(runner.runSync('beat', fn)).toBe(true);
  });
});

// D-7045 (ARCH-43, C4e): the two sleep lanes' clocks are rows, their own describe (the reclaim lanes' table asserts the
// child census's cadence for every row it lists, so a 5-minute row there would red). Each keeps its own cadence, starts
// due, refuses a second run while one is in flight, and catches its own failure with its own sentence (no warnKey).
describe('the two sleep lanes (ARCH-43)', () => {
  const SLEEP: Array<[string, number]> = [['sleepRunDone', STOP_DONE_SWEEP_MS], ['sleepIdleHours', HIBERNATE_SWEEP_MS]];

  it.each(SLEEP)('%s is a row at its own cadence, on the monotonic clock, one run at a time, its catch its own', (name, ms) => {
    const r = laneRow(name);
    expect(r.cadenceMs, `${name}'s cadence`).toBe(ms);
    expect(r.clock, `${name}'s clock`).toBe('mono');
    expect(r.flight, `${name}'s flight`).toBe('skip');
    expect(r.warnKey, `${name} keeps its own catch sentence`).toBeNull();
    expect(r.derivedFrom).toBeNull();
  });

  it('the cadences are 60 s and 5 min, declared here and re-exported by their policies', () => {
    expect([STOP_DONE_SWEEP_MS, HIBERNATE_SWEEP_MS]).toEqual([60_000, 5 * 60_000]);
    expect(reExports('stopDone.ts', 'STOP_DONE_SWEEP_MS', './laneSchedule.js')).toBe(true);
    expect(reExports('coord/hibernate.ts', 'HIBERNATE_SWEEP_MS', '../laneSchedule.js')).toBe(true);
  });

  it('each starts due, and each row is its own flight: one lane in flight never refuses the other', async () => {
    const rows = SLEEP.map(([name]) => laneRow(name));
    const { runner } = rig([...rows]);
    expect(rows.map((r) => runner.due(r.name))).toEqual([true, true]);
    const held = deferred();
    const first = runner.run('sleepRunDone', () => held.promise);
    expect(first).not.toBeNull();
    const other = runner.run('sleepIdleHours', () => 'ran');
    expect(other, 'the other lane runs while the first is in flight').not.toBeNull();
    expect(await other).toBe('ran');
    held.resolve();
    await first;
  });
});

describe('the generations lane row (Overlord spec §3.3.11, Table 11.1c "The renewal lane")', () => {
  it('rides the renewal lane\'s period by reference, the period the observed step cap is computed from, and skips an overlap', () => {
    expect(laneRow('generations')).toMatchObject({
      cadenceMs: RENEWAL_LANE_PERIOD_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the generations lane failed', derivedFrom: { name: 'RENEWAL_LANE_PERIOD_MS' },
    });
  });
});

describe('the launch-profile lane row (Overlord spec §3.6 H1, W1a launch profiles PR B)', () => {
  it('rides the usage lane\'s cadence by reference, skips an overlap and names its warning; the lane names its own row', () => {
    expect(LAUNCH_PROFILE_LANE_ROW).toBe('launchProfile');
    expect(laneRow(LAUNCH_PROFILE_LANE_ROW)).toMatchObject({
      cadenceMs: USAGE_SWEEP_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the launch-profile lane failed', derivedFrom: { name: 'USAGE_SWEEP_MS' },
    });
  });
});

describe('the coordinator advisor count row (plan 2026-11-23-coordinator-advisor PR C, D-8971)', () => {
  it('rides the usage lane\'s cadence by reference, skips an overlap and names its warning; the lane names its own row', () => {
    expect(ADVISOR_COUNT_LANE_ROW).toBe('advisorCount');
    expect(laneRow(ADVISOR_COUNT_LANE_ROW)).toMatchObject({
      cadenceMs: USAGE_SWEEP_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the advisor count lane failed', derivedFrom: { name: 'USAGE_SWEEP_MS' },
    });
  });
});

describe('the mailhold projection row (mid-turn mail plan Task 4.3)', () => {
  it('beats at the mail lane\'s cadence by reference, skips an overlap, abandons a pass older than 60 s and names its warning', () => {
    expect(MAIL_HOLD_LANE_ROW).toBe('mailHold');
    expect(laneRow(MAIL_HOLD_LANE_ROW)).toEqual({
      name: 'mailHold', cadenceMs: 10_000, clock: 'mono', flight: 'skip', staleAfterMs: 60_000,
      warnKey: 'ccrc-server: the mailhold lane failed', derivedFrom: { name: 'MAIL_SWEEP_MS', reason: expect.any(String) },
    });
    // A stuck pass is abandoned well inside the renewal margin, so one wedged write never lets a held lease lapse.
    expect(laneRow(MAIL_HOLD_LANE_ROW).staleAfterMs!).toBeLessThan(MAILHOLD_RENEW_UNDER_S * 1000);
  });
  it('sits right after the mail row', () => {
    const names = LANE_SCHEDULE.map((r) => r.name);
    expect(names.indexOf('mailHold')).toBe(names.indexOf('mail') + 1);
  });
});

describe('the inbox wake row (Overlord W1 inbox piece, Task 4)', () => {
  it('beats at the mail lane\'s cadence by reference, skips an overlap and names its warning', () => {
    expect(laneRow('inboxWake')).toEqual({
      name: 'inboxWake', cadenceMs: 10_000, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the inbox wake lane failed', derivedFrom: { name: 'MAIL_SWEEP_MS', reason: expect.any(String) },
    });
    expect(laneRow('inboxWake').cadenceMs).toBe(laneRow('mail').cadenceMs);
  });
});

describe('the push outbox lane row (Overlord spec §6.7, Table 11.1c; W1 push outbox Task 4)', () => {
  it('drains every 30 s, one pass at a time, abandons a pass older than two send deadlines, and names its warning', () => {
    expect(laneRow('pushOutbox')).toEqual({
      name: 'pushOutbox', cadenceMs: OUTBOX_LANE_PERIOD_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
      staleAfterMs: 2 * OUTBOX_SEND_DEADLINE_MS, warnKey: 'ccrc-server: the push outbox lane failed',
    });
    expect(OUTBOX_LANE_PERIOD_MS).toBe(30_000);
  });
});

describe('the response lane row (Overlord spec §4.3, Table 11.1c, Table 11.5; W1 responses B Task 7)', () => {
  it('runs every ten minutes, one pass at a time, abandons a pass older than two periods, and names its warning', () => {
    expect(laneRow('responses')).toEqual({
      name: 'responses', cadenceMs: RESPONSES_LANE_PERIOD_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
      staleAfterMs: 2 * RESPONSES_LANE_PERIOD_MS, warnKey: 'ccrc-server: the responses lane failed',
    });
    expect(RESPONSES_LANE_PERIOD_MS).toBe(600_000);
  });
});

describe('the timers lane row (Overlord spec §3.3.12, Table 11.1c)', () => {
  it('runs once a minute on its own period, one pass at a time, and names its warning', () => {
    expect(laneRow('timers')).toEqual({
      name: 'timers', cadenceMs: TIMER_LANE_PERIOD_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the timers lane failed', derivedFrom: null,
    });
    expect(TIMER_LANE_PERIOD_MS).toBe(60_000);
  });
});

describe('the sequence retention lane row (Overlord spec §10.4, Table 11.5b)', () => {
  it('runs hourly, one pass at a time, on the monotonic throttle, and names its warning', () => {
    expect(laneRow('sequenceRetention')).toEqual({
      name: 'sequenceRetention', cadenceMs: 3_600_000, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the sequence retention lane failed', derivedFrom: null,
    });
  });
});

describe('the section comments\' erase lane row (spec 2026-11-30 §9; D-9227)', () => {
  it('runs hourly, one pass at a time, on the monotonic throttle, and names its warning', () => {
    expect(laneRow('docCommentsErase')).toEqual({
      name: 'docCommentsErase', cadenceMs: 3_600_000, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the doc comments erase lane failed', derivedFrom: null,
    });
  });
});

describe('the invariant monitor\'s row (Overlord spec §10.4, Table 11.1c)', () => {
  it('runs each minute, one pass at a time, on the monotonic throttle, and names its warning; the table sweep is ten minutes', () => {
    expect(laneRow('invariants')).toEqual({
      name: 'invariants', cadenceMs: 60_000, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the invariant monitor failed', derivedFrom: null,
    });
    expect(INVARIANT_TABLE_SWEEP_MS).toBe(600_000);
  });
});

describe('the Overlord readiness lane\'s row (Overlord spec §6.4, C23, H20; plan w1-readiness.md Task 3)', () => {
  // Literals, not the constant: a test reading OVERLORD_READINESS_SWEEP_MS would move with a mutation of it.
  it('runs every ten seconds, one pass at a time, abandons a pass stuck past a minute, on the monotonic throttle, and names its warning', () => {
    expect(laneRow('overlordReadiness')).toEqual({
      name: 'overlordReadiness', cadenceMs: 10_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 60_000,
      warnKey: 'ccrc-server: the Overlord readiness lane failed',
    });
  });
});

describe('the overlaps arm row (Overlord spec §5.5 and §5.6, Table 11.1c; W2 plan w2-overlaps.md Task 4)', () => {
  // The radar's minute as a literal, the radar row's reason above: a test reading the constant would move with a mutation of it.
  it('rides the landing radar\'s cadence, skips an overlap, abandons a stuck pass and names its warning', () => {
    expect(laneRow('overlaps')).toMatchObject({
      cadenceMs: 60_000, clock: 'mono', flight: 'skip', staleAfterMs: 5 * 60_000,
      warnKey: 'ccrc-server: the overlaps arm failed', derivedFrom: { name: 'landingRadar' },
    });
  });
});

describe('the case lane row (Overlord spec §10.5, Table 11.1c)', () => {
  it('rides the drift reconciler\'s cadence by reference, skips an overlap and names its warning', () => {
    expect(laneRow('cases')).toMatchObject({
      cadenceMs: DRIFT_SWEEP_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the case lane failed', derivedFrom: { name: 'DRIFT_SWEEP_MS' },
    });
  });
});

describe('the skill self-install lane row (D-8126, wave A7-5)', () => {
  it('looks every 15 s, one pass at a time, abandons a pass older than five minutes, and names its warning', () => {
    expect(laneRow('skillInstall')).toEqual({
      name: 'skillInstall', cadenceMs: 15_000, derivedFrom: null, clock: 'mono', flight: 'skip',
      staleAfterMs: 300_000, warnKey: 'ccrc-server: the skill self-install lane failed',
    });
  });
});

describe('the decision anchors lane row (Overlord W2, plan w2-decision-model.md Task 9, Table 11.1c)', () => {
  it('looks once a day on the quiz lane\'s period by reference, skips an overlap and names its warning', () => {
    expect(laneRow('decisionAnchors')).toEqual({
      name: 'decisionAnchors', cadenceMs: DECISION_ANCHOR_PERIOD_MS, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the decision anchors lane failed',
      derivedFrom: { name: 'QUIZ_LANE_PERIOD_MS', reason: expect.any(String) },
    });
    // The day as a literal, the quiz row's reason above: a test reading the constant would move with a mutation of it.
    expect(DECISION_ANCHOR_PERIOD_MS).toBe(86_400_000);
    expect(DECISION_ANCHOR_PERIOD_MS).toBe(QUIZ_LANE_PERIOD_MS);
  });
  it('ends the lane table with limitSamples, decisionAnchors and authorityWitness in that order', () => {
    expect(LANE_SCHEDULE.slice(-3).map((row) => row.name)).toEqual(['limitSamples', 'decisionAnchors', 'authorityWitness']);
  });
});

describe('the label lane row (Overlord W2, plan w2-label-queue.md Task 4, LQ1)', () => {
  it('looks once a day on the quiz lane\'s period by reference, due at boot, skips an overlap and names its warning', () => {
    expect(laneRow('labelQueue')).toEqual({
      name: 'labelQueue', cadenceMs: LABEL_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', startsDue: true,
      warnKey: 'ccrc-server: the label lane failed',
      derivedFrom: { name: 'QUIZ_LANE_PERIOD_MS', reason: 'the pick is keyed on the week, and a daily look keeps a restart from skipping one' },
    });
    // The day as a literal, as the anchors row does: a test reading the constant would move with a mutation of it.
    expect(LABEL_LANE_PERIOD_MS).toBe(86_400_000);
    expect(LABEL_LANE_PERIOD_MS).toBe(QUIZ_LANE_PERIOD_MS);
  });
});

describe('the follow-up lane row (Overlord W2, plan w2-follow-up.md Task 5, FU10, C65)', () => {
  it('looks once a minute on the monotonic clock in a row of its own, skips an overlap and names its warning', () => {
    expect(laneRow('followUps')).toEqual({
      name: 'followUps', cadenceMs: 60_000, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the follow-up lane failed', derivedFrom: null,
    });
    // Never the timers row (C65): a follow-up is not a timer, so the two rows are two rows.
    expect(LANE_SCHEDULE.filter((r) => r.name === 'followUps' || r.name === 'timers')).toHaveLength(2);
  });
});

describe('the fleet-ticket lane row (D-9206)', () => {
  it('has the landed reader\'s shape: the PR lane\'s beat, skip, the PR lane\'s stuck age, its own warning', () => {
    const landed = laneRow('landed')!;
    expect(laneRow('fleetTickets')).toEqual({ ...landed, name: 'fleetTickets', warnKey: 'ccrc-server: the fleet ticket lane failed' });
  });
});

describe('the authority witness lane row (Overlord W1 authority journal, plan Task 6)', () => {
  it('looks once a minute on the monotonic clock, skips an overlap, abandons a pass older than 30 s (twice the 15 s deadline of the op), and names its warning', () => {
    expect(laneRow('authorityWitness')).toEqual({
      name: 'authorityWitness', cadenceMs: 60_000, derivedFrom: null, clock: 'mono', flight: 'skip',
      staleAfterMs: 30_000, warnKey: 'ccrc-server: authority witness lane failed',
    });
  });
});
