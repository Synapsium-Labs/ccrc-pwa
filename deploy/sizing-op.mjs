#!/usr/bin/env node
// deploy/sizing-op.mjs — measures this machine and prints or writes what `shared/sizing.mjs` derives from it.
//
//   sizing-op.mjs derive [--json]   no flag: exactly `sizedEnvText(...)` on stdout, which bash reads line-wise;
//                                   --json: `JSON.stringify(sizing)`, one line.
//   sizing-op.mjs write <path>      `sizedEnvText(...)` to `<path>.tmp.<pid>` beside the target, then a rename; mode 0644.
//
// Exit codes follow ccd/ccrc's table: 0 ok, 2 a usage error, 3 the machine could not be measured (a one-line
// reason on stderr, and `write` writes nothing). The decision is `shared/sizing.mjs`'s; this file only measures
// (memory, cores, `SwapTotal` of /proc/meminfo, 0 swap on macOS) and writes.
import { chmodSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, totalmem } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { deriveSizing, sizedEnvText } from '../shared/sizing.mjs';

const USAGE = 'usage: sizing-op.mjs derive [--json] | sizing-op.mjs write <path>';

/** Swap in bytes, or NaN when it cannot be read (the decider then answers unmeasured). */
function readSwapBytes(os) {
  if (os === 'darwin') return 0;
  if (os !== 'linux') return Number.NaN;
  let text;
  try { text = readFileSync('/proc/meminfo', 'utf8'); } catch { return Number.NaN; }
  const m = /^SwapTotal:\s+(\d+)\s+kB\s*$/m.exec(text);
  return m ? Number(m[1]) * 1024 : Number.NaN;
}

/** The machine's logical CPUs. `availableParallelism()` honours the CPU quota of the caller's cgroup, so it would give
 *  the derived counts a value that depends on which slice the op runs in; it is read only when the CPU list is empty
 *  (some containers). */
function coresOf(cpus, parallelism) {
  return cpus.length > 0 ? cpus.length : parallelism();
}

function measure() {
  const os = process.platform;
  return { memTotalBytes: totalmem(), cores: coresOf(cpus(), availableParallelism), swapTotalBytes: readSwapBytes(os), os };
}

function fail(code, line) {
  process.stderr.write(`${line}\n`);
  return code;
}

function main(argv) {
  const [verb, ...rest] = argv;
  if (verb === 'derive' && (rest.length === 0 || (rest.length === 1 && rest[0] === '--json'))) {
    const s = deriveSizing(measure());
    if (s.kind !== 'measured') return fail(3, 'sizing-op: the machine could not be measured (memory, cores or swap unreadable)');
    process.stdout.write(rest.length === 1 ? `${JSON.stringify(s)}\n` : sizedEnvText(s));
    return 0;
  }
  if (verb === 'write' && rest.length === 1 && rest[0] !== '') {
    const target = rest[0];
    const s = deriveSizing(measure());
    if (s.kind !== 'measured') return fail(3, 'sizing-op: the machine could not be measured (memory, cores or swap unreadable)');
    const tmp = join(dirname(target), `${basename(target)}.tmp.${process.pid}`);
    try {
      writeFileSync(tmp, sizedEnvText(s), { mode: 0o644 });
      chmodSync(tmp, 0o644);
      renameSync(tmp, target);
    } catch (e) {
      try { unlinkSync(tmp); } catch { /* nothing was written, or it is already gone */ }
      return fail(1, `sizing-op: could not write ${target}: ${e instanceof Error ? e.message : String(e)}`);
    }
    return 0;
  }
  return fail(2, USAGE);
}

process.exitCode = main(process.argv.slice(2));
