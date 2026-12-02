// Temp-root cleanup spec 2026-12-02 §4.6: the census lane's read warning says what it is. Measured: every warning in a
// week came 2 to 3 s after a server start, before the fleet link was up, and a later failure stayed silent until the next
// restart (`warnOnce`). Now no read failure is said before the link has been up once since start, and after that a reason
// is said at most once an hour, with how many reads failed. L4 logging only: nothing decides differently.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FleetIO } from '../src/io.js';
import { localIO } from '../src/io.js';
import { TMP_SWEEP_READ_WARN_MS, TmpCensusBeat, newTmpSweepLaneState, runTmpSweepCensusLane } from '../src/tmpSweepLane.js';
import { mkTmp } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); });

const T0 = 1_790_000_000_000;
/** An io whose every census read fails with `reason` ('unreadable' or 'absent'). */
const failing = (reason: { current: 'unreadable' | 'absent' }): FleetIO => ({
  ...localIO,
  lstatMeasured: async () => ({ ok: false, reason: reason.current }),
} as FleetIO);
const warned = () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  return (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('tmp-sweep census'));
};

describe('runTmpSweepCensusLane — the read warning', () => {
  it('says nothing before the fleet link has been up once', async () => {
    const lines = warned();
    const deps = { io: failing({ current: 'unreadable' }), ccrcDir: mkTmp('ccrc-census-warn-'), coord: undefined };
    const state = newTmpSweepLaneState();
    await runTmpSweepCensusLane({ ...deps, linkSeen: false, nowMs: T0 }, state, null);
    expect(lines()).toEqual([]);
    await runTmpSweepCensusLane({ ...deps, linkSeen: true, nowMs: T0 + 1 }, state, null);
    expect(lines()).toEqual(['ccrc-server: tmp-sweep census: the census could not be read (unreadable): 1 failed read since the fleet link was first up']);
  });

  it('then says each reason at most once an hour, with the count since it was last said', async () => {
    const lines = warned();
    const deps = { io: failing({ current: 'unreadable' }), ccrcDir: mkTmp('ccrc-census-warn-'), coord: undefined, linkSeen: true };
    const state = newTmpSweepLaneState();
    for (let i = 0; i < 4; i += 1) await runTmpSweepCensusLane({ ...deps, nowMs: T0 + i * 60_000 }, state, null);
    expect(lines()).toHaveLength(1);
    await runTmpSweepCensusLane({ ...deps, nowMs: T0 + TMP_SWEEP_READ_WARN_MS }, state, null);
    expect(lines()).toEqual([
      'ccrc-server: tmp-sweep census: the census could not be read (unreadable): 1 failed read since the fleet link was first up',
      'ccrc-server: tmp-sweep census: the census could not be read (unreadable): 4 failed reads since the last warning',
    ]);
  });

  it('an absent census is never said', async () => {
    const lines = warned();
    const deps = { io: failing({ current: 'absent' }), ccrcDir: mkTmp('ccrc-census-warn-'), coord: undefined, linkSeen: true, nowMs: T0 };
    await runTmpSweepCensusLane(deps, newTmpSweepLaneState(), null);
    expect(lines()).toEqual([]);
  });
});

describe('TmpCensusBeat — whether the link has been up', () => {
  const beat = (fleetMode: 'remote' | 'local', fleetState: { connected: boolean }) => {
    const ccrcDir = mkTmp('ccrc-census-beat-');
    return new TmpCensusBeat(() => ({ io: failing({ current: 'unreadable' }), cfg: { ccrcDir, fleetMode } as never,
      coord: undefined, fleetState: fleetState as never }));
  };

  it('remote: silent while the link has not connected, said once it has', async () => {
    const lines = warned();
    const link = { connected: false };
    const b = beat('remote', link);
    await b.pass(null);
    expect(lines()).toEqual([]);
    link.connected = true;
    await b.pass(null);
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain('(unreadable)');
  });

  it('local: the link is the box itself, up from the start', async () => {
    const lines = warned();
    await beat('local', { connected: false }).pass(null);
    expect(lines()).toHaveLength(1);
  });
});
