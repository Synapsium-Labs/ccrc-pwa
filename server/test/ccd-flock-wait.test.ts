// The compaction lock's flock, on both userlands (macOS legs H, wave 342).
//
// `_compact_lock_acquire <id> <wait>` takes the row's lock through `_compact_lock_flock`, its one flock call: a wait of 0
// is `flock -n`, any other is `flock -w <wait>`, and flock's stdout goes to /dev/null. Homebrew's flock (macOS) refuses
// `-w 0` with EX_USAGE and turns a closed stdout into exit 1, so `-w 0` or a bare stdout read a free lock as refused there
// (Mac run 47510370319, ccd-inflight's generation read). These rows run the REAL functions in a fixture HOME
// (`makeCcdHarness`) with `flockShim.ts`'s Homebrew-shaped flock first on PATH, so a Linux run shows the Mac's answer.
// Mutation rows: `-w "$1"` for both arms reds the try and argv rows; dropping `>/dev/null` reds the closed-stdout row;
// a new `flock -w "$VAR"` whose wait can be 0 reds the scan.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ccdSource, type CcdHarness } from './ccdWsHelpers.js';
import { plantHomebrewFlock } from './flockShim.js';

const ID = 'lane-a-project-a';
let h: CcdHarness;
let shim: string;
let log: string;
beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-flock-wait-');
  shim = `PATH="${plantHomebrewFlock(path.join(h.home, 'brewflock'))}:$PATH";`;
  log = path.join(h.home, 'flock-argv');
});
afterEach(() => { h.cleanup(); });

const lockFile = (): string => path.join(h.home, '.cc-sessions', `.${ID}.compactions.lock`);
/** The acquire under the shim, then its rc and the lock's state as a stranger's `flock -n` sees it. */
const acquire = (wait: string, pre = '', redirect = ''): string => h.sh(`${shim} ${pre}
( _compact_lock_acquire ${ID} ${wait} ${redirect}; rc=$?; echo "rc=$rc fd=\${COMPACT_LOCK_FD:-none}" >> "$HOME/acq" ); cat "$HOME/acq"`,
{ FLOCK_SHIM_LOG: log });
const argv = (): string[] => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n').filter(Boolean);
const HOLD = `exec 9>>"$REG/.${ID}.compactions.lock"; command flock -n 9 || echo HOLD-FAILED;`;

describe('the compaction lock under Homebrew\'s flock', () => {
  it('a wait of 0 is a try: the free lock is taken, a held one is refused at once, and flock was asked -n', () => {
    expect(acquire('0')).toMatch(/^rc=0 fd=\d+$/m);
    expect(argv().filter((a) => a.startsWith('-n ') || a.startsWith('-w '))).toEqual([expect.stringMatching(/^-n \d+$/)]);
    fs.rmSync(path.join(h.home, 'acq'));
    const t0 = Date.now();
    const out = acquire('0', HOLD);
    expect(out).not.toContain('HOLD-FAILED');
    expect(out).toMatch(/^rc=1 fd=none$/m);
    expect(Date.now() - t0, 'a try never waits').toBeLessThan(20_000);
    expect(fs.existsSync(lockFile())).toBe(true);
  });
  it('any other wait is -w <wait>', () => {
    expect(acquire('3')).toMatch(/^rc=0 fd=\d+$/m);
    expect(argv().filter((a) => a.startsWith('-n ') || a.startsWith('-w '))).toEqual([expect.stringMatching(/^-w 3 \d+$/)]);
  });
  it('a closed stdout is not contention: the free lock is taken with stdout closed, at a wait of 0 and of 3', () => {
    expect(acquire('0', '', '>&-')).toMatch(/^rc=0 fd=\d+$/m);
    fs.rmSync(path.join(h.home, 'acq'));
    expect(acquire('3', '', '>&-')).toMatch(/^rc=0 fd=\d+$/m);
  });
});

describe('every bounded flock in ccd passes a wait that can be 0 only through the one helper', () => {
  const src = ccdSource();   // ccd with its libraries spliced in, so a flock moved into a library is scanned too
  const lines = src.split('\n');
  const fnBody = (name: string): string => {
    const at = src.indexOf(`\n${name}() {`);
    expect(at, `${name} is defined`).toBeGreaterThan(-1);
    const rest = src.slice(at + 1);
    return rest.slice(0, rest.indexOf('\n}\n') + 3);
  };
  it('the helper spells -n for 0 and -w otherwise, each with stdout to /dev/null, and the acquire calls it', () => {
    const helper = fnBody('_compact_lock_flock');
    expect(helper).toContain('flock -n "$2" >/dev/null');
    expect(helper).toContain('flock -w "$1" "$2" >/dev/null');
    const acq = fnBody('_compact_lock_acquire').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(acq).toContain('_compact_lock_flock "$wait" "$fd"');
    expect(acq).not.toMatch(/\bflock -w\b/);
  });
  it('outside the helper, every flock -w passes a positive literal or a constant assigned one', () => {
    const helper = fnBody('_compact_lock_flock');
    const consts = new Map<string, number>();
    for (const m of src.matchAll(/^([A-Z][A-Z0-9_]*)=([0-9]+)\b/gm)) consts.set(m[1]!, Number(m[2]));
    const bad: string[] = [];
    let seen = 0;
    lines.forEach((l, i) => {
      if (/^\s*#/.test(l) || !/\bflock -w\b/.test(l) || helper.includes(l)) return;
      seen += 1;
      const m = /\bflock -w ("?\$\{?([A-Z][A-Z0-9_]*)\}?"?|[0-9]+(?:\.[0-9]+)?)\s/.exec(l);
      const ok = m !== null && (m[2] !== undefined ? (consts.get(m[2]) ?? 0) > 0 : Number(m[1]) > 0);
      if (!ok) bad.push(`ccd source line ${i + 1}: ${l.trim()}`);
    });
    expect(seen, 'the scan saw the bounded flocks').toBeGreaterThan(0);
    expect(bad, 'a wait that can be 0 goes through _compact_lock_flock, which spells it -n').toEqual([]);
  });
});
