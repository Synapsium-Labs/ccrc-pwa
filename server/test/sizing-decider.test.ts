// The sizing decider (effortless install, wave 2, task 1): one pure function derives Overlord's resource settings
// from the machine's memory, cores and swap. `shared/sizing.mjs` is L0 (imports nothing), `deploy/sizing-op.mjs`
// measures the machine and prints or writes the answer.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIZED_KEYS, deriveSizing, sizedEnvText } from '../../shared/sizing.mjs';
import type { Sizing, SizingMachine } from '../../shared/sizing.mjs';

const GIB = 2 ** 30;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

type Measured = Extract<Sizing, { kind: 'measured' }>;
const machine = (memGiB: number, cores: number, swapGiB: number, os: 'linux' | 'darwin'): SizingMachine =>
  ({ memTotalBytes: memGiB * GIB, cores, swapTotalBytes: swapGiB * GIB, os });
const measured = (m: SizingMachine): Measured => {
  const s = deriveSizing(m);
  if (s.kind !== 'measured') throw new Error('expected a measured sizing');
  return s;
};
const valuesOf = (s: Measured): (string | null)[] => SIZED_KEYS.map((k) => s.values[k].value);

const ROWS: [string, number, number, number, 'linux' | 'darwin', (string | null)[]][] = [
  ['4 GiB', 4, 2, 0, 'linux', ['2G', '0', '1G', '2G', '512M', '1', '1', '1', '1']],
  ['16 GiB', 16, 4, 4, 'linux', ['14G', '3G', '1G', '2G', '512M', '1', '1', '1', '1']],
  ['64 GiB', 64, 16, 8, 'linux', ['56G', '8G', '5G', '8G', '2G', '2', '4', '4', '5']],
  ['128 GiB', 128, 32, 8, 'linux', ['112G', '8G', '8G', '12G', '2G', '4', '8', '8', '10']],
  ['large box', 125, 16, 8, 'linux', ['109G', '8G', '8G', '12G', '2G', '2', '4', '4', '5']],
  ['Mac 16 GiB', 16, 8, 0, 'darwin', [null, null, null, null, null, '1', '2', '2', '2']],
  // R1: under 3 GiB there is no room past the reserve, so no memory value is derived and the built-in default stays.
  ['2 GiB (R1)', 2, 2, 1, 'linux', [null, null, null, null, null, '1', '1', '1', '1']],
  ['3 GiB (edge of R1)', 3, 2, 0, 'linux', ['1G', '0', '1G', '1G', '256M', '1', '1', '1', '1']],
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

  it('floors a fractional GiB of memory and of swap', () => {
    const s = measured({ memTotalBytes: 125.9 * GIB, cores: 16, swapTotalBytes: 8.9 * GIB, os: 'linux' });
    expect(valuesOf(s)).toEqual(['109G', '8G', '8G', '12G', '2G', '2', '4', '4', '5']);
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
  const SWEEP: [number, number][] = [];
  for (const mem of [1, 2, 3, 4, 5, 8, 9, 16, 24, 31, 32, 48, 64, 96, 125, 128, 256, 512, 1024]) {
    for (const swap of [0, 1, 4, 16, 64]) SWEEP.push([mem, swap]);
  }

  it('no derived memory value is ever at or above mem', () => {
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      for (const k of SIZED_KEYS.slice(0, 5)) {
        const v = s.values[k].value;
        if (v !== null) expect(toGiB(v), `${k} at ${mem} GiB`).toBeLessThan(mem);
      }
    }
  });

  it('paneMax <= sliceMax and paneHigh <= paneMax on every row', () => {
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      const slice = s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      const pane = s.values.CCRC_PANE_SCOPE_MEMORY_MAX.value;
      const high = s.values.CCRC_PANE_SCOPE_MEMORY_HIGH.value;
      if (slice === null) continue;
      expect(toGiB(pane as string), `pane at ${mem}`).toBeLessThanOrEqual(toGiB(slice));
      expect(toGiB(high as string), `high at ${mem}`).toBeLessThanOrEqual(toGiB(pane as string));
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
    const out = sizedEnvText(measured(machine(64, 16, 8, 'linux')));
    expect(out.endsWith('\n')).toBe(true);
    const ls = out.slice(0, -1).split('\n');
    expect(ls[0]).toBe("# Generated by Overlord's sizing (deploy/sizing-op.mjs); rewritten on every install and update. "
      + 'Pin a value in ccrc.env instead of editing this file.');
    expect(ls[1]).toBe('# machine mem=64GiB cores=16 swap=8GiB os=linux');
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

  it.each([[[]], [['frobnicate']], [['derive', '--bogus']], [['write']], [['write', 'a', 'b']]] as [string[]][])(
    'usage error %j exits 2 with a usage line on stderr', (args) => {
      const r = run(...args);
      expect(r.status).toBe(2);
      expect(r.stdout).toBe('');
      expect(r.stderr).toMatch(/usage/i);
    });
});
