#!/usr/bin/env node
// deploy/sizing-op.mjs — measures this machine and prints or writes what `shared/sizing.mjs` derives from it.
//
//   sizing-op.mjs derive [--json]   no flag: exactly `sizedEnvText(...)` on stdout, which bash reads line-wise;
//                                   --json: `JSON.stringify(sizing)`, one line.
//   sizing-op.mjs write <path>      `sizedEnvText(...)` to `<path>.tmp.<pid>.<hex>` beside the target (exclusive create,
//                                   mode 0644, fsync), then a rename; the temp file is removed on any failure. Then
//                                   one `KEY: from <old> to <new>` line per key that moved (`sizedEnvMoves`) on stdout.
//                                   A target that does not resolve to a regular file (a FIFO, a link to one, a
//                                   dangling link) is read as no before: no lines, and the rename replaces it. A link
//                                   to a regular file is read through (review 5666, M2), and the rename replaces the link.
//
// Exit codes follow ccd/ccrc's table: 0 ok, 2 a usage error, 3 the machine could not be measured (a one-line
// reason on stderr, and `write` writes nothing). The decision is `shared/sizing.mjs`'s; this file only measures
// (memory, cores, `SwapTotal` of /proc/meminfo, 0 swap on macOS) and writes.
import { randomBytes } from 'node:crypto';
import { closeSync, fchmodSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { availableParallelism, cpus, totalmem } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deriveSizing, sizedEnvMoves, sizedEnvText } from '../shared/sizing.mjs';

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
export function coresOf(cpus, parallelism) {
  return cpus.length > 0 ? cpus.length : parallelism();
}

function measure() {
  const os = process.platform;
  return { memTotalBytes: totalmem(), cores: coresOf(cpus(), availableParallelism), swapTotalBytes: readSwapBytes(os), os };
}

/** Whether `p` itself is a symbolic link (false when it cannot be read at all). */
function isLink(p) {
  try { return lstatSync(p).isSymbolicLink(); } catch { return false; }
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
    // An exclusive create of an unpredictable name beside the target, flushed to disk, then the rename.
    // What was there before, for the moved-key lines; absent reads as no file. Only what resolves to a regular file is
    // read (`statSync` follows a link): a FIFO would block the read and a device never end it, so anything else, like any
    // other failure, skips the lines and is left to the rename, as before the lines existed. `lstatSync` beside it keeps a
    // dangling link from reading as absence (which would print a `from none` line for every key).
    let before;
    try { before = statSync(target).isFile() ? readFileSync(target, 'utf8') : undefined; } catch (e) { before = e?.code === 'ENOENT' && !isLink(target) ? null : undefined; }
    const tmp = join(dirname(target), `${basename(target)}.tmp.${process.pid}.${randomBytes(6).toString('hex')}`);
    let fd = -1;
    try {
      fd = openSync(tmp, 'wx', 0o644);
      fchmodSync(fd, 0o644); // the mode no matter the umask
      // The whole buffer: a short write (a file-size limit, a full disk) throws here and never reaches the rename.
      const body = Buffer.from(sizedEnvText(s), 'utf8');
      let done = 0;
      while (done < body.length) {
        const n = writeSync(fd, body, done, body.length - done);
        if (n <= 0) throw new Error('short write');
        done += n;
      }
      fsyncSync(fd);
      closeSync(fd);
      fd = -1;
      renameSync(tmp, target);
    } catch (e) {
      if (fd >= 0) { try { closeSync(fd); } catch { /* already closed */ } }
      try { unlinkSync(tmp); } catch { /* nothing was created, or it is already gone */ }
      return fail(1, `sizing-op: could not write ${target}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (before !== undefined) for (const line of sizedEnvMoves(before, s)) process.stdout.write(`${line}\n`);
    return 0;
  }
  return fail(2, USAGE);
}

// Importing this file runs nothing: `main` runs only when the file is the process's entry. Node resolves symlinks for
// the main module but `process.argv[1]` keeps the path as typed (a release box's tree is reached through a symlinked
// directory), so the entry is compared by the REAL path of argv[1]; any error reading it answers false.
const isEntry = () => {
  try { return process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
};
if (isEntry()) {
  process.exitCode = main(process.argv.slice(2));
}
