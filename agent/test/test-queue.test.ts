// Adaptive dispatch cap (collaboration design section 5.2, plan Task 2): the agent's read of the test slots' queue.
// `measureTestQueue` counts the `wait-<pid>` files of `<home>/.cc-sessions/test-slots/` whose pid is alive and names the
// oldest one's modification time. A missing directory is measured (nobody waits); any other read failure is `null`.
// Every read is injected: no case reads the real home, and the liveness probe signals no real process but one (our own).
import { describe, it, expect } from 'vitest';
import { measureTestQueue, TEST_SLOTS_DIR, realTestQueueSeams, type TestQueueSeams } from '../src/testQueue.js';
import { readTestQueue } from '../../shared/pressure.js';

const HOME = '/fixture/home';
const DIR = `${HOME}/.cc-sessions/test-slots`;
const errno = (code: string): Error => Object.assign(new Error(code), { code });

/** A directory of names with file times, and a set of live pids. */
function rig(files: Record<string, number | Error>, live: number[], over: Partial<TestQueueSeams> = {}) {
  const statted: string[] = [];
  const seams: Partial<TestQueueSeams> = {
    readdir: (p) => { if (p !== DIR) throw errno('ENOENT'); return Object.keys(files); },
    stat: (p) => {
      statted.push(p);
      const v = files[p.slice(DIR.length + 1)];
      if (v === undefined) throw errno('ENOENT');
      if (v instanceof Error) throw v;
      return { mtimeMs: v };
    },
    alive: (pid) => live.includes(pid),
    ...over,
  };
  return { seams, statted };
}
const T = 1_800_000_000_000;

describe('measureTestQueue', () => {
  it('the directory is the wrapper\'s slot directory under the agent\'s home', () => {
    expect(TEST_SLOTS_DIR).toBe('.cc-sessions/test-slots');
  });

  it('counts two live waiters and leaves a dead pid out', () => {
    const { seams } = rig({ 'wait-101': T, 'wait-102': T + 5_000, 'wait-103': T - 9_000 }, [101, 102]);
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 2, oldestSince: T });
  });

  it('oldestSince is the oldest COUNTED file by time, in whole ms, never a dead pid\'s older file', () => {
    const { seams } = rig({ 'wait-1': T + 3_000.9, 'wait-2': T + 1_000.5, 'wait-3': T - 50_000 }, [1, 2]);
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 2, oldestSince: T + 1_000 });
  });

  it('an empty directory, and one holding only dead waiters, is nobody waiting', () => {
    expect(measureTestQueue(HOME, rig({}, []).seams)).toEqual({ waiting: 0, oldestSince: null });
    expect(measureTestQueue(HOME, rig({ 'wait-7': T }, []).seams)).toEqual({ waiting: 0, oldestSince: null });
  });

  it('a missing directory is measured: nobody waits', () => {
    const seams: Partial<TestQueueSeams> = { readdir: () => { throw errno('ENOENT'); } };
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 0, oldestSince: null });
  });

  it('any other failure to read the directory is null, never zero', () => {
    for (const code of ['EACCES', 'EIO', 'ENOTDIR']) {
      expect(measureTestQueue(HOME, { readdir: () => { throw errno(code); } }), code).toBeNull();
    }
    expect(measureTestQueue(HOME, { readdir: () => { throw new Error('no code'); } })).toBeNull();
  });

  it('only a name that is exactly wait-<digits> counts, and only those are statted', () => {
    const { seams, statted } = rig({
      'slot-0': T, 'slot-0.who': T, 'wait-5.who': T, 'wait-abc': T, 'wait-': T, 'wait-5x': T, 'xwait-5': T, 'wait-5-6': T, 'wait--5': T,
      'wait-0': T, 'wait-42': T + 10,
    }, [0, 5, 42]);
    // `wait-0` names no pid (signal 0 to pid 0 reaches this process's whole group), so it is never probed or counted.
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 1, oldestSince: T + 10 });
    expect(statted).toEqual([`${DIR}/wait-42`]);
  });

  it('a file that vanishes between the listing and the stat is skipped, not a failure', () => {
    const { seams } = rig({ 'wait-1': errno('ENOENT'), 'wait-2': T }, [1, 2]);
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 1, oldestSince: T });
    const gone = rig({ 'wait-1': errno('ENOENT') }, [1]);
    expect(measureTestQueue(HOME, gone.seams)).toEqual({ waiting: 0, oldestSince: null });
  });

  it('a pid beyond a safe integer is not a pid and is never probed', () => {
    const probed: number[] = [];
    const { seams } = rig({ 'wait-99999999999999999999': T, 'wait-8': T }, [8], { alive: (p) => { probed.push(p); return p === 8; } });
    expect(measureTestQueue(HOME, seams)).toEqual({ waiting: 1, oldestSince: T });
    expect(probed).toEqual([8]);
  });

  it('the answer round-trips through the server\'s one reader', () => {
    const { seams } = rig({ 'wait-1': T, 'wait-2': T + 1 }, [1, 2]);
    expect(readTestQueue({ testQueue: measureTestQueue(HOME, seams) })).toEqual({ kind: 'measured', waiting: 2, oldestSince: T });
    expect(readTestQueue({ testQueue: measureTestQueue(HOME, { readdir: () => { throw errno('EACCES'); } }) })).toEqual({ kind: 'unmeasured', why: 'read-failed' });
    expect(readTestQueue({ testQueue: measureTestQueue(HOME, rig({}, []).seams) })).toEqual({ kind: 'measured', waiting: 0, oldestSince: null });
  });
});

describe('the real liveness probe', () => {
  it('a live pid (our own) is alive; a pid that does not exist is not; a pid we may not signal still is', () => {
    expect(realTestQueueSeams.alive(process.pid)).toBe(true);
    expect(realTestQueueSeams.alive(2 ** 22 + 12345)).toBe(false);
  });

  it('EPERM is alive and ESRCH is not, by the error code', () => {
    const real = process.kill;
    try {
      (process as { kill: unknown }).kill = () => { throw errno('EPERM'); };
      expect(realTestQueueSeams.alive(4242)).toBe(true);
      (process as { kill: unknown }).kill = () => { throw errno('ESRCH'); };
      expect(realTestQueueSeams.alive(4242)).toBe(false);
      (process as { kill: unknown }).kill = () => { throw errno('EINVAL'); };
      expect(realTestQueueSeams.alive(4242)).toBe(false);
    } finally { (process as { kill: unknown }).kill = real; }
  });
});
