// The session hook's cost suites read one measure: the CPU a child run spent. Moved here from
// `session-hook-prune-deny.test.ts`, whose cases still pin it (`the cost measure is the work a run did`), so that
// `session-hook-approval-deny.test.ts` reads the same measure rather than a copy (hook cost under load,
// docs/superpowers/programs/overlord/hook-cost-under-load.md).
//
// D-8334: the cost cases measure work, never wall time. On a loaded merge-queue shard the wall time of one jq
// run swung by seconds (a small run relatively quick, a large one relatively slow) and a doubling ratio read 4.18x
// against a 4.04x bound while the current program was faster than the original at both sizes. A process queued for a
// CPU accrues no CPU time, so the CPU the run itself spent (user plus system, as bash's `times` reports it for the
// children it waited on) is one invocation's cost with the queueing taken out. It is still one invocation, jq's
// startup included, so the FD8 ruling's shape and its bounds are unchanged: only what is read off the clock is.
//
// D-8354: the input reaches the run from a FILE, never through `spawnSync`'s `input`. On macOS a detached `spawnSync`
// (which `spawnSyncGroup` is) that writes a 128 KB `input` into the child's stdin socket now and then delivers every
// byte and never the end of input: in 8 of 6000 such runs of `cat` on a hosted macOS runner the child had read all
// 131 161 bytes and sat in `read(2)` on its stdin while node waited in `kevent`, until the timeout (none in 6000
// attached runs). The daily run's red, one jq run past the 120 s timeout with nothing on its stderr beside a normal
// 64 KB case, is inferred to be that hang from its matching symptoms. A regular file ends where it ends, so the run's
// CPU, the thing measured, is unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { expect } from 'vitest';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { scaled } from './timeScale.js';

export type CpuRun = { status: number | null; stdout: string; stderr: string; cpuMs: number };
/** `argv` run once under bash, `input` on its stdin (from a file): its status, its own output, and the CPU time it spent. */
export const childCpu = (argv: readonly string[], input: string, timeoutMs = scaled(120_000)): CpuRun => {
  const dir = mkTmp('ccrc-cpurun-');
  const file = path.join(dir, 'stdin');
  fs.writeFileSync(file, input);
  const fd = fs.openSync(file, 'r');
  // `times`' second line is the waited children's user and system time; it goes to stderr, after the run's own.
  // In a process group of its own (#896), so a timeout takes the jq it waits on with it.
  let r: ReturnType<typeof spawnSyncGroup>;
  try {
    r = spawnSyncGroup('bash', ['-c', '"$@"; s=$?; times >&2; exit $s', 'bash', ...argv],
      { stdio: [fd, 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26, timeout: timeoutMs, env: { ...process.env, LC_ALL: 'C' } });
  } finally {
    fs.closeSync(fd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const lines = (r.stderr ?? '').replace(/\n$/, '').split('\n');
  const m = /^(\d+)m(\d+(?:\.\d+)?)s (\d+)m(\d+(?:\.\d+)?)s$/.exec(lines.at(-1) ?? '');
  expect(m, `bash's times line, after ${JSON.stringify(r.stderr)}${r.error === undefined ? '' : `: ${String(r.error)}`}`).not.toBeNull();
  const [, um, us, sm, ss] = m as RegExpExecArray;
  const cpuMs = Math.round((Number(um) * 60 + Number(us) + Number(sm) * 60 + Number(ss)) * 1000);
  const own = lines.slice(0, -2).join('\n');
  return { status: r.status, stdout: r.stdout ?? '', stderr: own === '' ? '' : `${own}\n`, cpuMs };
};

/** The faster of each side over `rounds` interleaved pairs, the reference first in every pair (hook cost under load).
 * One sample of a side read a single load spike as cost: a merge-queue shard read the approval deny's assignments
 * ratio at 3.95x, about 1.6 times its quiet value. The faster of several, taken alternately, needs every sample of the measured
 * side to be slowed before it reads slow, while a real regression slows every one of them. Pure but for `time`, so a
 * case pins its order, its count and its cells with stand-ins and no CPU spent. */
export const fasterOfInterleaved = <T>(rounds: number, reference: T, measured: T, time: (side: T) => number):
{ referenceMs: number; measuredMs: number; pairs: Array<[number, number]> } => {
  expect(rounds, 'at least one pair').toBeGreaterThan(0);
  const pairs = Array.from({ length: rounds }, (): [number, number] => [time(reference), time(measured)]);
  return {
    referenceMs: Math.min(...pairs.map((p) => p[0])),
    measuredMs: Math.min(...pairs.map((p) => p[1])),
    pairs,
  };
};
