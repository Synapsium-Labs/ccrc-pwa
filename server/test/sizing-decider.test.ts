// The sizing decider (effortless install, wave 2, task 1): one pure function derives Overlord's resource settings
// from the machine's memory, cores and swap. `shared/sizing.mjs` is L0 (imports nothing), `deploy/sizing-op.mjs`
// measures the machine and prints or writes the answer.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PANE_BUILT_INS, SIZED_KEYS, SLICE_BUILT_INS, deriveSizing, sizedEnvText } from '../../shared/sizing.mjs';
import type { Sizing, SizingMachine } from '../../shared/sizing.mjs';

const GIB = 2 ** 30;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

type Measured = Extract<Sizing, { kind: 'measured' }>;
const machine = (memGiB: number, cores: number, swapGiB: number, os: 'linux' | 'darwin'): SizingMachine =>
  ({ memTotalBytes: Math.round(memGiB * GIB), cores, swapTotalBytes: Math.round(swapGiB * GIB), os });
const measured = (m: SizingMachine): Measured => {
  const s = deriveSizing(m);
  if (s.kind !== 'measured') throw new Error('expected a measured sizing');
  return s;
};
const valuesOf = (s: Measured): (string | null)[] => SIZED_KEYS.map((k) => s.values[k].value);

const ROWS: [string, number, number, number, 'linux' | 'darwin', (string | null)[]][] = [
  // A slice under 3 GiB stays unsized (and its swap with it); a pane key below its built-in stays unsized.
  ['4 GiB', 4, 2, 0, 'linux', [null, null, null, null, null, '1', '1', '1', '1']],
  ['16 GiB', 16, 4, 4, 'linux', ['14G', null, null, null, null, '1', '1', '1', '1']],
  ['64 GiB', 64, 16, 8, 'linux', ['56G', '8G', null, null, '2G', '2', '4', '4', '5']],
  ['128 GiB', 128, 32, 8, 'linux', ['112G', '8G', '8G', '12G', '2G', '4', '8', '8', '10']],
  ['large box', 125, 16, 8, 'linux', ['109G', '8G', '8G', '12G', '2G', '2', '4', '4', '5']],
  ['Mac 16 GiB', 16, 8, 0, 'darwin', [null, null, null, null, null, '1', '2', '2', '2']],
  // R1: under 3 GiB there is no room past the reserve, so no memory value is derived and the built-in default stays.
  ['2 GiB (R1)', 2, 2, 1, 'linux', [null, null, null, null, null, '1', '1', '1', '1']],
  ['3 GiB (edge of R1)', 3, 2, 0, 'linux', [null, null, null, null, null, '1', '1', '1', '1']],
  ['5 GiB (first slice)', 5, 2, 4, 'linux', ['3G', null, null, null, null, '1', '1', '1', '1']],
  ['96 GiB (pane at its built-ins)', 96, 16, 8, 'linux', ['84G', '8G', '8G', '12G', '2G', '2', '4', '4', '5']],
  // The sizes real machines report, a little under the nominal one; each rounds to the nearest GiB.
  ['3.82 GiB reported', 3.82, 2, 2, 'linux', [null, null, null, null, null, '1', '1', '1', '1']],
  ['7.75 GiB reported', 7.75, 4, 2, 'linux', ['6G', null, null, null, null, '1', '1', '1', '1']],
  ['15.6 GiB reported', 15.6, 8, 4, 'linux', ['14G', null, null, null, null, '1', '2', '2', '2']],
  ['31.3 GiB reported', 31.3, 16, 8, 'linux', ['27G', '6G', null, null, null, '1', '4', '4', '5']],
];

describe('the table', () => {
  it('SIZED_KEYS is the nine keys, in order, frozen', () => {
    expect([...SIZED_KEYS]).toEqual([
      'CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX', 'CCRC_PANE_SCOPE_MEMORY_HIGH',
      'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX', 'CCRC_TEST_HEAVY_SLOTS', 'CCRC_GRAPH_MAX_WORKERS',
      'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH',
    ]);
    expect(Object.isFrozen(SIZED_KEYS)).toBe(true);
  });

  it.each(ROWS)('%s', (_label, mem, cores, swap, os, expected) => {
    const s = measured(machine(mem, cores, swap, os));
    expect(valuesOf(s)).toEqual(expected);
    expect(s.machine).toEqual(machine(mem, cores, swap, os));
  });

  it('rounds a fractional GiB of memory and of swap to the nearest', () => {
    const s = measured({ memTotalBytes: 125.9 * GIB, cores: 16, swapTotalBytes: 8.9 * GIB, os: 'linux' });
    expect(valuesOf(s)).toEqual(['110G', '9G', '8G', '12G', '2G', '2', '4', '4', '5']);
    // Just under the half rounds down.
    const d = measured({ memTotalBytes: 3.49 * GIB, cores: 2, swapTotalBytes: 0.49 * GIB, os: 'linux' });
    expect(sizedEnvText(d).split('\n')[1]).toBe('# machine mem=3GiB cores=2 swap=0GiB os=linux');
  });

  it('the machine line of sized.env and the derivation round alike', () => {
    const s = measured(machine(3.82, 2, 1.6, 'linux'));
    expect(sizedEnvText(s).split('\n')[1]).toBe('# machine mem=4GiB cores=2 swap=2GiB os=linux');
  });

  it('the slice swap says "no swap" only for a machine that reports none, and neither is written', () => {
    const none = measured(machine(16, 4, 0, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX;
    expect(none.value).toBeNull();
    expect(none.term).toBe('no swap on this machine, below the built-in default of 6G, so the built-in default stays');
    const tiny = measured({ ...machine(16, 4, 0, 'linux'), swapTotalBytes: 100 * 2 ** 20 }).values.CCRC_SESSION_SLICE_SWAP_MAX;
    expect(tiny.value).toBeNull();
    expect(tiny.term).not.toContain('no swap');
    expect(tiny.term).toContain('below the built-in default of 6G');
  });

  it('the slice swap is never sized below its 6G built-in: 5 GiB stays unsized, 6 GiB is written', () => {
    // 64 GiB: a quarter of the 56 GiB slice is 14, so the swap decides.
    const five = measured(machine(64, 4, 5, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX;
    expect(five.value).toBeNull();
    expect(five.term).toBe('the formula gives 5G (the smaller of 5 GiB of swap and a quarter of the 56 GiB slice), '
      + 'below the built-in default of 6G, so the built-in default stays');
    expect(measured(machine(64, 4, 6, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBe('6G');
    // The slice's quarter decides: 27 GiB memory gives a 23 GiB slice, a quarter is 5.
    expect(measured(machine(27, 4, 64, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBeNull();
    expect(measured(machine(31, 4, 64, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBe('6G');
  });

  it('a pane key below its built-in is unsized and says why; equal to it is sized', () => {
    const s = measured(machine(16, 4, 4, 'linux'));
    expect(s.values.CCRC_PANE_SCOPE_MEMORY_MAX.value).toBeNull();
    expect(s.values.CCRC_PANE_SCOPE_MEMORY_MAX.term).toBe(
      'the formula gives 2G, below the built-in default of 12G, so the built-in default stays');
    expect(measured(machine(96, 4, 4, 'linux')).values.CCRC_PANE_SCOPE_MEMORY_MAX.value).toBe('12G');
  });

  it('an unsized slice leaves its swap unsized with it', () => {
    const s = measured(machine(4, 4, 4, 'linux'));
    expect(s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value).toBeNull();
    expect(s.values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBeNull();
  });

  // An L0 file cannot read ccd/ccrc's bash table, so the built-ins are a copy; this pin is the reason it is legitimate.
  it('PANE_BUILT_INS and SLICE_BUILT_INS equal the defaults ccd/ccrc declares for the pane keys and the slice swap', () => {
    const src = readFileSync(path.join(ROOT, 'ccd', 'ccrc'), 'utf8');
    expect(Object.isFrozen(PANE_BUILT_INS)).toBe(true);
    expect(Object.isFrozen(SLICE_BUILT_INS)).toBe(true);
    for (const [key, builtIn] of [...Object.entries(PANE_BUILT_INS), ...Object.entries(SLICE_BUILT_INS)]) {
      const m = new RegExp(`^\\s*_ccrc_knob ${key} (\\S+) file;`, 'm').exec(src);
      expect(m, `${key} has a default in ccd/ccrc`).not.toBeNull();
      expect(m![1], key).toBe(builtIn);
    }
  });
});

describe('the boundaries', () => {
  it.each([
    ['memory 0', { ...machine(16, 4, 0, 'linux'), memTotalBytes: 0 }],
    ['memory NaN', { ...machine(16, 4, 0, 'linux'), memTotalBytes: Number.NaN }],
    ['memory negative', { ...machine(16, 4, 0, 'linux'), memTotalBytes: -GIB }],
    ['memory Infinity', { ...machine(16, 4, 0, 'linux'), memTotalBytes: Number.POSITIVE_INFINITY }],
    ['cores 0', machine(16, 0, 0, 'linux')],
    ['cores NaN', machine(16, Number.NaN, 0, 'linux')],
    ['cores fractional', machine(16, 2.5, 0, 'linux')],
    ['swap NaN', machine(16, 4, Number.NaN, 'linux')],
    ['swap negative', { ...machine(16, 4, 0, 'linux'), swapTotalBytes: -1 }],
    ['an os that is neither', { ...machine(16, 4, 0, 'linux'), os: 'win32' as unknown as 'linux' }],
  ])('%s is unmeasured', (_label, m) => {
    expect(deriveSizing(m)).toEqual({ kind: 'unmeasured', why: 'read-failed' });
  });

  it('sizes a machine with memory under a GiB without a memory value', () => {
    const s = measured({ memTotalBytes: 0.5 * GIB, cores: 1, swapTotalBytes: 0, os: 'linux' });
    expect(valuesOf(s).slice(0, 5)).toEqual([null, null, null, null, null]);
  });

  const toGiB = (v: string): number => {
    const n = Number(v.replace(/[GM]$/, ''));
    return v.endsWith('M') ? n / 1024 : n;
  };
  // Every whole GiB from 1 to 1024, and a few reported (non-whole) sizes, each with several swap sizes.
  const SWEEP: [number, number][] = [];
  const sizes = [...Array.from({ length: 1024 }, (_, i) => i + 1), 3.82, 7.75, 15.6, 31.3, 62.7, 125.4, 0.5, 2.49, 2.5];
  for (const mem of sizes) for (const swap of [0, 1, 2, 4, 64]) SWEEP.push([mem, swap]);

  it('no derived memory value is ever at or above mem', () => {
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      for (const k of SIZED_KEYS.slice(0, 5)) {
        const v = s.values[k].value;
        if (v !== null) expect(toGiB(v), `${k} at ${mem} GiB`).toBeLessThan(mem);
      }
    }
  });

  it('a pane key is unsized or at least its built-in, and the slice unsized or at least 3G', () => {
    const builtIn = (v: string): number => toGiB(v);
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      for (const [k, b] of Object.entries(PANE_BUILT_INS)) {
        const v = s.values[k as keyof typeof PANE_BUILT_INS].value;
        if (v !== null) expect(toGiB(v), `${k} at ${mem} GiB`).toBeGreaterThanOrEqual(builtIn(b));
      }
      const slice = s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      if (slice !== null) expect(toGiB(slice), `slice at ${mem} GiB`).toBeGreaterThanOrEqual(3);
      else expect(s.values.CCRC_SESSION_SLICE_SWAP_MAX.value, `slice swap at ${mem} GiB`).toBeNull();
      const sw = s.values.CCRC_SESSION_SLICE_SWAP_MAX.value;
      if (sw !== null) {
        expect(toGiB(sw), `slice swap at ${mem} GiB`)
          .toBeGreaterThanOrEqual(toGiB(SLICE_BUILT_INS.CCRC_SESSION_SLICE_SWAP_MAX));
      }
    }
  });

  it('the effective pane high is below the effective pane max on every row', () => {
    const eff = (v: string | null, b: string): number => toGiB(v ?? b);
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      const max = eff(s.values.CCRC_PANE_SCOPE_MEMORY_MAX.value, PANE_BUILT_INS.CCRC_PANE_SCOPE_MEMORY_MAX);
      const high = eff(s.values.CCRC_PANE_SCOPE_MEMORY_HIGH.value, PANE_BUILT_INS.CCRC_PANE_SCOPE_MEMORY_HIGH);
      expect(high, `high at ${mem} GiB`).toBeLessThan(max);
      const slice = s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      if (slice !== null && s.values.CCRC_PANE_SCOPE_MEMORY_MAX.value !== null) {
        expect(max, `pane at ${mem} GiB`).toBeLessThanOrEqual(toGiB(slice));
      }
    }
  });

  it('every term is non-empty, darwin null rows included', () => {
    for (const [, mem, cores, swap, os] of ROWS) {
      const s = measured(machine(mem, cores, swap, os));
      for (const k of SIZED_KEYS) expect(s.values[k].term.trim().length, `${k} at ${mem} ${os}`).toBeGreaterThan(0);
    }
  });

  it('is deterministic: the same machine twice gives the same answer', () => {
    expect(deriveSizing(machine(64, 16, 8, 'linux'))).toEqual(deriveSizing(machine(64, 16, 8, 'linux')));
  });
});

describe('sizedEnvText', () => {
  const lines = (s: Measured): string[] => sizedEnvText(s).split('\n');

  it('writes the header, the machine line, and a term then KEY=value per applicable key', () => {
    const out = sizedEnvText(measured(machine(128, 16, 8, 'linux')));
    expect(out.endsWith('\n')).toBe(true);
    const ls = out.slice(0, -1).split('\n');
    expect(ls[0]).toBe("# Generated by Overlord's sizing (deploy/sizing-op.mjs); rewritten on every install and update. "
      + 'Pin a value in ccrc.env instead of editing this file.');
    expect(ls[1]).toBe('# machine mem=128GiB cores=16 swap=8GiB os=linux');
    expect(ls).toHaveLength(2 + 9 * 2);
    SIZED_KEYS.forEach((k, i) => {
      expect(ls[2 + i * 2]).toMatch(new RegExp(`^# term ${k} \\S`));
      expect(ls[3 + i * 2]).toMatch(new RegExp(`^${k}=[0-9]+[GM]?$`));
    });
    expect(ls.every((l) => l.trim() !== '')).toBe(true);
    expect(out).not.toContain('export');
    expect(out).not.toMatch(/=["']/);
    expect(out).not.toContain('ccrc:generated');
  });

  it('the darwin row omits the five null keys', () => {
    const s = measured(machine(16, 8, 0, 'darwin'));
    const out = sizedEnvText(s);
    for (const k of SIZED_KEYS.slice(0, 5)) expect(out).not.toContain(k);
    for (const k of SIZED_KEYS.slice(5)) expect(out).toContain(`\n${k}=`);
    expect(lines(s)).toHaveLength(2 + 4 * 2 + 1);
    expect(out).toContain('os=darwin');
  });

  it('a machine under 3 GiB writes only the four count keys', () => {
    const out = sizedEnvText(measured(machine(2, 2, 0, 'linux')));
    expect(out).not.toContain('CCRC_SESSION_SLICE');
    expect(out).toContain('CCRC_SWEEP_BATCH=1\n');
  });
});

describe('shared/sizing.mjs is the pure module it says it is', () => {
  const SRC = readFileSync(path.join(ROOT, 'shared', 'sizing.mjs'), 'utf8');
  const code = (): string => SRC
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

  it('the scan is over real code, not an empty string', () => {
    expect(code()).toContain('export function deriveSizing');
    expect(code().replace(/\s/g, '').length).toBeGreaterThan(400);
  });
  it('imports nothing, not even node:*', () => {
    expect(code()).not.toMatch(/\bimport\b/);
    expect(code()).not.toMatch(/\brequire\s*\(/);
  });
  it('has no clock and no process', () => {
    expect(code()).not.toMatch(/\bDate\b/);
    expect(code()).not.toMatch(/\bprocess\b/);
  });
});

describe('deploy/sizing-op.mjs', () => {
  const OP = path.join(ROOT, 'deploy', 'sizing-op.mjs');
  const run = (...args: string[]) => spawnSync(process.execPath, [OP, ...args], { encoding: 'utf8' });

  it('derive --json prints one line that parses, with the nine keys', () => {
    const r = run('derive', '--json');
    expect(r.status).toBe(0);
    expect(r.stdout.endsWith('\n')).toBe(true);
    expect(r.stdout.trimEnd().split('\n')).toHaveLength(1);
    const j = JSON.parse(r.stdout) as Sizing;
    expect(j.kind).toBe('measured');
    if (j.kind === 'measured') expect(Object.keys(j.values)).toEqual([...SIZED_KEYS]);
  });

  it('derive without --json prints exactly sizedEnvText of what --json measured', () => {
    const j = JSON.parse(run('derive', '--json').stdout) as Sizing;
    if (j.kind !== 'measured') throw new Error('unmeasured');
    // The machine is the same between two runs a moment apart, bar free-memory noise, which sizing never reads.
    expect(run('derive').stdout).toBe(sizedEnvText(j));
  });

  it('write <path> writes sizedEnvText at mode 0644 and leaves no temp file', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    const r = run('write', target);
    expect(r.status).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe(run('derive').stdout);
    expect(statSync(target).mode & 0o777).toBe(0o644);
    expect(readdirSync(dir)).toEqual(['sized.env']);
  });

  // The core count is the machine's logical CPUs, as memory is the machine's memory: `availableParallelism()` honours the
  // CPU quota of the caller's cgroup (14 of 16 inside a session slice), so the derived counts would depend on the route.
  it('counts the machine\'s logical CPUs, not the caller\'s cgroup quota', () => {
    const src = readFileSync(OP, 'utf8');
    const m = /\bfunction coresOf\(([^)]*)\)\s*\{([\s\S]*?)\n\}/.exec(src);
    expect(m, 'coresOf is the one place the core count is decided').not.toBeNull();
    // The primary count is os.cpus().length; availableParallelism() is read only as the fallback for an empty list.
    expect(m![2]).toMatch(/cpus\.length\s*>\s*0\s*\?\s*cpus\.length\s*:\s*parallelism\(\)/);
    expect(src).toMatch(/cores:\s*coresOf\(cpus\(\),\s*availableParallelism\)/);
    expect(src).not.toMatch(/cores:\s*availableParallelism\(\)/);
  });

  // The behaviour, with stubs: importing the op runs nothing (no exit code set, nothing written), and the count is the
  // CPU list's length unless the list is empty.
  it('coresOf: 16 CPUs and a parallelism of 14 gives 16; an empty list gives 14', async () => {
    const before = process.exitCode;
    const op = (await import(pathToFileURL(OP).href)) as { coresOf: (cpus: unknown[], parallelism: () => number) => number };
    expect(process.exitCode).toBe(before);
    expect(op.coresOf(new Array(16).fill({}), () => 14)).toBe(16);
    expect(op.coresOf([], () => 14)).toBe(14);
  });

  it('write onto a path the rename cannot replace exits 1, names the target and leaves no temp file', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    mkdirSync(target); // the temp file is created, then the rename onto a directory fails
    const r = run('write', target);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`could not write ${target}`);
    expect(r.stderr.trimEnd().split('\n')).toHaveLength(1);
    expect(readdirSync(dir)).toEqual(['sized.env']);
  });

  // Node resolves symlinks for the main module, argv[1] keeps the typed path: a release box reaches the op through a
  // symlinked tree. The temp helpers realpath their dirs, so the link path is built here and never resolved.
  it('derive through a symlinked repository root prints what the real path prints', () => {
    const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'sizing-op-link-')));
    const link = path.join(dir, 'tree');
    symlinkSync(ROOT, link);
    const viaLink = spawnSync(process.execPath, [path.join(link, 'deploy', 'sizing-op.mjs'), 'derive'], { encoding: 'utf8' });
    expect(viaLink.status).toBe(0);
    expect(viaLink.stdout.startsWith("# Generated by Overlord's sizing")).toBe(true);
    expect(viaLink.stdout).toBe(run('derive').stdout);
  });

  // A short write is made by a preloaded stub of fs.writeSync, not by a file-size limit: the derived text is under
  // 1024 bytes on a big machine (unsized keys write no line), so `ulimit -f 1` could not cut it and the case would pass
  // vacuously there. The stub takes at most 10 bytes a call ('trickle'), or 10 bytes once and then 0 ('stall').
  const stubbed = (mode: 'trickle' | 'stall', target: string) => {
    const stub = path.join(mkdtempSync(path.join(tmpdir(), 'sizing-op-stub-')), 'short-write.mjs');
    writeFileSync(stub, [
      "import fs from 'node:fs';",
      "import { syncBuiltinESMExports } from 'node:module';",
      'const real = fs.writeSync;',
      'let calls = 0;',
      'fs.writeSync = (fd, buf, off, len) => {',
      `  calls += 1;`,
      `  if ('${mode}' === 'stall' && calls > 1) return 0;`,
      '  return real(fd, buf, off, Math.min(len, 10));',
      '};',
      'syncBuiltinESMExports();',
      '',
    ].join('\n'));
    return spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, OP, 'write', target], { encoding: 'utf8' });
  };

  it('a write that stalls part way exits 1, leaves the target as it was and leaves no temp file', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    writeFileSync(target, 'KEEP=me\n');
    expect(Buffer.byteLength(run('derive').stdout)).toBeGreaterThan(10); // the stub cuts at 10 bytes
    const r = stubbed('stall', target);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`could not write ${target}`);
    expect(readFileSync(target, 'utf8')).toBe('KEEP=me\n');
    expect(readdirSync(dir)).toEqual(['sized.env']);
  });

  it('a write that returns short each time is repeated until the whole text is written', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    const r = stubbed('trickle', target);
    expect(r.status).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe(run('derive').stdout);
    expect(readdirSync(dir)).toEqual(['sized.env']);
  });

  it('the temp name beside the target is unpredictable: pid plus random hex', () => {
    const src = readFileSync(OP, 'utf8');
    expect(src).toMatch(/openSync\(tmp, 'wx'/);
    expect(src).toMatch(/randomBytes\(\d+\)\.toString\('hex'\)/);
    expect(src).toMatch(/fsyncSync\(fd\)/);
  });

  it.each([[[]], [['frobnicate']], [['derive', '--bogus']], [['write']], [['write', 'a', 'b']]] as [string[]][])(
    'usage error %j exits 2 with a usage line on stderr', (args) => {
      const r = run(...args);
      expect(r.status).toBe(2);
      expect(r.stdout).toBe('');
      expect(r.stderr).toMatch(/usage/i);
    });
});
