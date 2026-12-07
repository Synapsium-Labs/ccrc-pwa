// D-9334. L3 adapter: the agent's read of the test slots' queue, for the adaptive run cap's `test-queue` signal
// (collaboration design 2026-12-01 section 5.2). It answers WHAT IT READ and decides nothing: whether a wait is long
// enough to count is `server/src/coord/adaptiveCap.ts`'s, and the reply's one reader is `shared/pressure.ts#readTestQueue`.
//
// The test wrapper (`ccd/ccrc-test`, `_tacquire`) queues a heavy run that finds every slot held by creating
// `<home>/.cc-sessions/test-slots/wait-<pid>` (locked, and written when the run starts waiting; removed when it starts or
// ends), so one such file is one run waiting and its modification time is when it began. A file left by a run that died
// without removing it is no waiter, so a name counts only while its pid answers signal 0. `slot-<n>` and the `.who` notes
// beside them are not waiters and are never read. No spawn and no write: a `readdir`, a `stat` per counted name and a
// signal-0 probe per pid.
//
// Three conditions, kept apart (an adapter keeps every distinction it receives): a directory that does not exist is
// MEASURED (nobody has ever queued: `{ waiting: 0, oldestSince: null }`); a directory that cannot be read is `null`
// (unmeasured, never zero); a file that vanishes between the listing and its stat is a waiter that just started, and is
// skipped.
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { TestQueueWire } from '../../shared/pressure.js';

/** The slot directory, relative to the home (the wrapper's own `SLOT_DIR`). */
export const TEST_SLOTS_DIR = '.cc-sessions/test-slots';

/** Every read this measure makes, so a test injects the answer. */
export interface TestQueueSeams {
  readdir(p: string): string[];
  stat(p: string): { mtimeMs: number };
  /** Whether `pid` names a process that exists: signal 0 reaches it, or is refused for permission (`EPERM`). */
  alive(pid: number): boolean;
}

export const realTestQueueSeams: TestQueueSeams = {
  readdir: (p) => readdirSync(p),
  stat: (p) => statSync(p),
  alive: (pid) => {
    try { process.kill(pid, 0); return true; } catch (e) { return (e as { code?: unknown }).code === 'EPERM'; }
  },
};

const WAIT_NAME = /^wait-([0-9]{1,15})$/;

/** The queue as it stands, or `null` when the directory cannot be read. Never throws. */
export function measureTestQueue(home: string, given: Partial<TestQueueSeams> = {}): TestQueueWire | null {
  const seams = { ...realTestQueueSeams, ...given };
  const dir = path.join(home, TEST_SLOTS_DIR);
  let names: string[];
  try { names = seams.readdir(dir); } catch (e) {
    return (e as { code?: unknown }).code === 'ENOENT' ? { waiting: 0, oldestSince: null } : null;
  }
  let waiting = 0;
  let oldestSince: number | null = null;
  for (const name of names) {
    const m = WAIT_NAME.exec(name);
    if (m === null) continue;
    const pid = Number(m[1]);
    // Pid 0 is no process: signal 0 to it would reach this process's whole group, so it is never probed.
    if (pid < 1 || !seams.alive(pid)) continue;
    let mtimeMs: number;
    try { mtimeMs = seams.stat(path.join(dir, name)).mtimeMs; } catch { continue; }
    if (!Number.isFinite(mtimeMs) || mtimeMs < 0) continue;
    const since = Math.floor(mtimeMs);
    waiting += 1;
    if (oldestSince === null || since < oldestSince) oldestSince = since;
  }
  return { waiting, oldestSince };
}
