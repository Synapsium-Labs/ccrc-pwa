// A `flock` with Homebrew's measured shape, for the Linux suite (macOS legs H, wave 342).
//
// macOS has no `flock` of its own; the boxes and the macOS CI legs install Homebrew's (0.4.0), which differs from
// util-linux's in two ways the second macOS measurement met:
//   1. A wait of 0 is a usage error. `flock -w 0 <fd>` exits 64 (EX_USAGE) without trying the lock, so a caller
//      that spells "never wait" as `-w 0` is refused every time, never answered. util-linux takes `-w 0` as a try.
//   2. A closed stdout turns its exit status into 1 at exit, after it took the lock, so a caller whose stdout is
//      closed reads a held lock as contention.
// The shim stands first on a fixture PATH and puts both differences in front of the real `flock`, so a Linux run
// shows what a Mac run shows. When `FLOCK_SHIM_LOG` is set it appends its arguments there, one call a line.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** The real `flock` this test process's PATH selects, as an absolute path. */
export const realFlock = (): string => execFileSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).trim();

/** Writes `<dir>/flock`, the Homebrew-shaped shim, and answers `dir` (put it first on the fixture PATH). */
export const plantHomebrewFlock = (dir: string): string => {
  const real = realFlock();
  if (!path.isAbsolute(real) || real.includes("'")) throw new Error(`no usable real flock on PATH: ${real}`);
  fs.mkdirSync(dir, { recursive: true });
  const body = [
    '#!/bin/sh',
    '[ -n "${FLOCK_SHIM_LOG:-}" ] && echo "$*" >> "$FLOCK_SHIM_LOG"',
    'prev=',
    'for a in "$@"; do',
    '  case "$prev:$a" in -w:0|--timeout:0|--wait:0) echo "flock: invalid timeout: 0" >&2; exit 64 ;; esac',
    '  case "$a" in -w0|--timeout=0|--wait=0) echo "flock: invalid timeout: 0" >&2; exit 64 ;; esac',
    '  prev=$a',
    'done',
    // An open stdout: the real flock, unchanged. A closed one (the dup fails): the real flock, then 1 for its 0.
    `if (exec 3>&1) 2>/dev/null; then exec '${real}' "$@"; fi`,
    `'${real}' "$@"; rc=$?`,
    '[ "$rc" -eq 0 ] && exit 1',
    'exit "$rc"',
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(dir, 'flock'), body, { mode: 0o755 });
  return dir;
};
