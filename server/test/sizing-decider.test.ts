// The sizing decider (effortless install, wave 2, task 1): one pure function derives Overlord's resource settings
// from the machine's memory, cores and swap. `shared/sizing.mjs` is L0 (imports nothing), `deploy/sizing-op.mjs`
// measures the machine and prints or writes the answer.
import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PANE_BUILT_INS, SIZED_KEYS, SLICE_BUILT_INS, TEST_BUILT_INS, deriveSizing, sizedEnvMoves, sizedEnvText } from '../../shared/sizing.mjs';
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
  ['4 GiB', 4, 2, 0, 'linux', [null, null, null, null, null, '1', null, null, '1', '1', '1']],
  ['16 GiB (first joint slice)', 16, 4, 4, 'linux', ['8G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['64 GiB', 64, 16, 8, 'linux', ['45G', '8G', null, null, '2G', '2', '11G', '1400%', '4', '4', '5']],
  ['128 GiB', 128, 32, 8, 'linux', ['90G', '8G', '8G', '12G', '2G', '4', '22G', '2800%', '8', '8', '10']],
  ['large box', 125, 16, 8, 'linux', ['88G', '8G', '8G', '12G', '2G', '2', '21G', '1400%', '4', '4', '5']],
  ['Mac 16 GiB', 16, 8, 0, 'darwin', [null, null, null, null, null, '1', null, null, '2', '2', '2']],
  // R1: under 3 GiB there is no room past the reserve, so no memory value is derived and the built-in default stays.
  ['2 GiB (R1)', 2, 2, 1, 'linux', [null, null, null, null, null, '1', null, null, '1', '1', '1']],
  ['3 GiB (edge of R1)', 3, 2, 0, 'linux', [null, null, null, null, null, '1', null, null, '1', '1', '1']],
  ['5 GiB (first slice)', 5, 2, 4, 'linux', ['3G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['96 GiB (pane at its built-ins)', 96, 16, 8, 'linux', ['68G', '8G', '8G', '12G', '2G', '2', '16G', '1400%', '4', '4', '5']],
  // The sizes real machines report, a little under the nominal one; each rounds to the nearest GiB.
  ['3.82 GiB reported', 3.82, 2, 2, 'linux', [null, null, null, null, null, '1', null, null, '1', '1', '1']],
  ['7.75 GiB reported', 7.75, 4, 2, 'linux', ['6G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['15.6 GiB reported', 15.6, 8, 4, 'linux', ['8G', null, null, null, null, '1', null, '700%', '2', '2', '2']],
  ['31.3 GiB reported', 31.3, 16, 8, 'linux', ['21G', null, null, null, null, '1', null, '1400%', '4', '4', '5']],
  ['8 GiB, 8 cores', 8, 8, 0, 'linux', ['6G', null, null, null, null, '1', null, '700%', '2', '2', '2']],
  // D-9529 (amended by call 4729): 10 GiB leaves 8 - 6 = 2 under the 3 GiB floor, so the slice keeps its 8G and nothing
  // is taken; from 11 to 15 GiB the slice is held at that 8G (the plateau), so a larger machine never derives less; from
  // 16 GiB the test runs' 6 GiB comes off in full (14 - 6 = 8), and the joint cap holds.
  ['10 GiB (last kept slice)', 10, 4, 0, 'linux', ['8G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['11 GiB (plateau)', 11, 4, 0, 'linux', ['8G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['12 GiB (plateau)', 12, 4, 0, 'linux', ['8G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['15 GiB (last plateau)', 15, 4, 0, 'linux', ['8G', null, null, null, null, '1', null, null, '1', '1', '1']],
  ['32 GiB, 32 cores', 32, 32, 4, 'linux', ['22G', null, null, null, null, '2', null, '2800%', '8', '8', '10']],
  ['35 GiB (first test cap)', 35, 4, 64, 'linux', ['24G', '6G', null, null, null, '1', '6G', null, '1', '1', '1']],
  // sizing-4 F2: the slice's swap is still a quarter of the slice, so it falls with the reduced slice where the swap is
  // larger than that quarter: 64 GiB with 16 GiB of swap gives 11G (a quarter of 45G; 14G before the test runs took
  // their share), and 32 GiB with 16 GiB of swap gives 5G, under the 6G built-in, so unsized (7G before).
  ['64 GiB, 16 GiB swap (swap follows the slice)', 64, 16, 16, 'linux', ['45G', '11G', null, null, '2G', '2', '11G', '1400%', '4', '4', '5']],
  ['32 GiB, 16 GiB swap (swap under its built-in)', 32, 32, 16, 'linux', ['22G', null, null, null, null, '2', null, '2800%', '8', '8', '10']],
];

const MEMORY_KEYS = [
  'CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX', 'CCRC_PANE_SCOPE_MEMORY_HIGH',
  'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX', 'CCRC_TEST_SLICE_MEMORY_MAX',
] as const;

describe('the table', () => {
  it('SIZED_KEYS is the eleven keys, in order, frozen', () => {
    expect([...SIZED_KEYS]).toEqual([
      'CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX', 'CCRC_PANE_SCOPE_MEMORY_HIGH',
      'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX', 'CCRC_TEST_HEAVY_SLOTS',
      'CCRC_TEST_SLICE_MEMORY_MAX', 'CCRC_TEST_SLICE_CPU_QUOTA', 'CCRC_GRAPH_MAX_WORKERS',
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
    expect(valuesOf(s)).toEqual(['88G', '9G', '8G', '12G', '2G', '2', '22G', '1400%', '4', '4', '5']);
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
    // 64 GiB: a quarter of the 45 GiB slice (64 less 8 reserve, less 11 for the test runs) is 11, so the swap decides.
    const five = measured(machine(64, 4, 5, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX;
    expect(five.value).toBeNull();
    expect(five.term).toBe('the formula gives 5G (the smaller of 5 GiB of swap and a quarter of the 45 GiB slice), '
      + 'below the built-in default of 6G, so the built-in default stays');
    expect(measured(machine(64, 4, 6, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBe('6G');
    // The slice's quarter decides: 27 GiB memory gives a 23 GiB slice, a quarter is 5.
    expect(measured(machine(27, 4, 64, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBeNull();
    // 34 GiB gives a 23 GiB slice, a quarter is 5; 35 gives 24, a quarter is 6.
    expect(measured(machine(34, 4, 64, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBeNull();
    expect(measured(machine(35, 4, 64, 'linux')).values.CCRC_SESSION_SLICE_SWAP_MAX.value).toBe('6G');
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
  it('PANE_BUILT_INS, SLICE_BUILT_INS and TEST_BUILT_INS equal the defaults ccd/ccrc declares', () => {
    const src = readFileSync(path.join(ROOT, 'ccd', 'ccrc'), 'utf8');
    expect(Object.isFrozen(PANE_BUILT_INS)).toBe(true);
    expect(Object.isFrozen(SLICE_BUILT_INS)).toBe(true);
    expect(Object.isFrozen(TEST_BUILT_INS)).toBe(true);
    expect({ ...TEST_BUILT_INS }).toEqual({ CCRC_TEST_SLICE_MEMORY_MAX: '6G', CCRC_TEST_SLICE_CPU_QUOTA: '400%' });
    for (const [key, builtIn] of [
      ...Object.entries(PANE_BUILT_INS), ...Object.entries(SLICE_BUILT_INS), ...Object.entries(TEST_BUILT_INS),
    ]) {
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
      for (const k of MEMORY_KEYS) {
        const v = s.values[k].value;
        if (v !== null) expect(toGiB(v), `${k} at ${mem} GiB`).toBeLessThan(mem);
      }
    }
  });

  // Rule 1, with D-9529's bands (amended by call 4729): the session slice and the test slice sit beside each other, so
  // where the slice can give up the test cap and stay at least the plateau (3 GiB floor + 6 GiB built-in - 1 = 8), the
  // two sum to what is left past the reserve. Under that the test key is unsized: a slice of at most 8 GiB keeps `avail`
  // (5-10 GiB), and a larger one is held at the plateau (11-15 GiB).
  it('the session slice and the test cap sum to the memory past the reserve, by band (rule 1, D-9529)', () => {
    const PLATEAU = 3 + 6 - 1;
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      const whole = Math.round(mem);
      const avail = whole - Math.max(2, Math.ceil(whole / 8));
      const session = s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      const test = s.values.CCRC_TEST_SLICE_MEMORY_MAX.value;
      if (session === null) continue;
      const take = test === null ? 6 : toGiB(test);
      if (avail - take >= PLATEAU) {
        const sum = toGiB(session) + take;
        // Exact equality implies the bound (the sum stays within what is left past the reserve).
        expect(sum, `sum at ${mem} GiB`).toBe(avail);
      } else {
        expect(test, `test cap at ${mem} GiB`).toBeNull();
        expect(toGiB(session), `kept or plateau slice at ${mem} GiB`).toBe(Math.min(avail, PLATEAU));
      }
    }
  });

  // D-9529 as amended by call 4729: a bigger machine never derives a smaller session slice than a smaller one.
  it('the session slice never decreases as memory grows, 3 to 128 GiB', () => {
    let last = 0;
    for (let mem = 3; mem <= 128; mem += 1) {
      const v = measured(machine(mem, 8, 8, 'linux')).values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      const n = v === null ? 0 : toGiB(v);
      expect(n, `session slice at ${mem} GiB`).toBeGreaterThanOrEqual(last);
      last = n;
    }
  });

  // Where the joint cap does not hold, the two caps together exceed what is left past the reserve by no more than they
  // did before sizing derived the test cap: the session slice was `avail` and the test runs had the built-in 6G. So the
  // excess is held against that literal 6, which is the same as the session slice never exceeding `avail` (sizing-4 F5).
  it('the session slice never exceeds avail', () => {
    for (const [mem, swap] of SWEEP) {
      const s = measured(machine(mem, 8, swap, 'linux'));
      const whole = Math.round(mem);
      const avail = whole - Math.max(2, Math.ceil(whole / 8));
      const session = s.values.CCRC_SESSION_SLICE_MEMORY_MAX.value;
      if (session === null) continue;
      const test = s.values.CCRC_TEST_SLICE_MEMORY_MAX.value;
      const effectiveTest = test === null ? 6 : toGiB(test);
      const excess = toGiB(session) + effectiveTest - avail;
      expect(toGiB(session), `session slice at ${mem} GiB`).toBeLessThanOrEqual(avail);
      expect(excess, `excess at ${mem} GiB`).toBeLessThanOrEqual(6);
    }
  });

  it('the test memory key is unsized or at least its 6G built-in (rule 2)', () => {
    for (const [mem, swap] of SWEEP) {
      const v = measured(machine(mem, 8, swap, 'linux')).values.CCRC_TEST_SLICE_MEMORY_MAX.value;
      if (v !== null) expect(toGiB(v), `test cap at ${mem} GiB`).toBeGreaterThanOrEqual(6);
    }
  });

  it('the CPU quota is cores less a reserve, whole cores, unsized under 400% (rules 7, 8)', () => {
    let last = -1;
    for (let cores = 1; cores <= 64; cores += 1) {
      const q = measured(machine(64, cores, 8, 'linux')).values.CCRC_TEST_SLICE_CPU_QUOTA.value;
      const cr = Math.max(1, Math.ceil(cores / 8));
      const formula = (cores - cr) * 100;
      if (formula < 400) expect(q, `${cores} cores`).toBeNull();
      else {
        expect(q, `${cores} cores`).toMatch(/^[1-9][0-9]*%$/);
        const n = Number(q!.slice(0, -1));
        expect(n % 100, `${cores} cores`).toBe(0);
        expect(n, `${cores} cores`).toBeGreaterThanOrEqual(400);
        expect(n, `${cores} cores`).toBeLessThanOrEqual((cores - 1) * 100);
        expect(n, `${cores} cores`).toBe(formula);
      }
      const n = q === null ? 0 : Number(q.slice(0, -1));
      expect(n, `${cores} cores`).toBeGreaterThanOrEqual(last);
      last = n;
    }
  });

  it('neither new key applies on macOS, and says so (rules 4, 9)', () => {
    const s = measured(machine(16, 8, 0, 'darwin'));
    for (const k of ['CCRC_TEST_SLICE_MEMORY_MAX', 'CCRC_TEST_SLICE_CPU_QUOTA'] as const) {
      expect(s.values[k].value).toBeNull();
      expect(s.values[k].term).toBe('not applicable on macOS (no cgroups)');
    }
  });

  it('the CPU weight is never sized (rule 10)', () => {
    expect([...SIZED_KEYS]).not.toContain('CCRC_TEST_SLICE_CPU_WEIGHT');
    expect(sizedEnvText(measured(machine(128, 16, 8, 'linux')))).not.toContain('CPU_WEIGHT');
  });

  it('the terms say how each value was reached (rules 6, 11)', () => {
    const big = measured(machine(125, 16, 8, 'linux')).values;
    expect(big.CCRC_TEST_SLICE_MEMORY_MAX.term).toBe('a fifth of the 109 GiB past the 16 GiB reserve, taken from the session slice');
    expect(big.CCRC_SESSION_SLICE_MEMORY_MAX.term)
      .toBe('125 GiB less a 16 GiB reserve (an eighth of memory, at least 2 GiB), less 21 GiB for the test runs');
    expect(big.CCRC_TEST_SLICE_CPU_QUOTA.term)
      .toBe('16 cores less a 2-core reserve (an eighth of the cores, at least one), at 100% per core');
    const small = measured(machine(16, 4, 4, 'linux')).values;
    expect(small.CCRC_SESSION_SLICE_MEMORY_MAX.term).toBe('16 GiB less a 2 GiB reserve (an eighth of memory, at least 2 GiB), '
      + 'less 6 GiB for the test runs (their built-in cap)');
    expect(small.CCRC_TEST_SLICE_MEMORY_MAX.term).toBe('the formula gives 2G (a fifth of the 14 GiB past the 2 GiB reserve), '
      + 'below the built-in default of 6G, so the built-in default stays');
    expect(small.CCRC_TEST_SLICE_CPU_QUOTA.term).toBe('the formula gives 300% (4 cores less a 1-core reserve, at 100% per core), '
      + 'below the built-in default of 400%, so the built-in default stays');
    const kept = measured(machine(8, 8, 0, 'linux')).values;
    expect(kept.CCRC_SESSION_SLICE_MEMORY_MAX.term).toBe('8 GiB less a 2 GiB reserve (an eighth of memory, at least 2 GiB); '
      + 'too small to also leave the test runs their built-in 6 GiB, so nothing is taken for them, '
      + 'and the joint cap does not hold at this size');
    const plateau = measured(machine(12, 4, 0, 'linux')).values;
    expect(plateau.CCRC_SESSION_SLICE_MEMORY_MAX.term).toBe('12 GiB less a 2 GiB reserve (an eighth of memory, at least 2 GiB), '
      + 'held at 8 GiB, the largest slice a smaller machine keeps, so a larger machine never derives less; '
      + "only 2 GiB is left for the test runs' built-in 6 GiB, so the joint cap does not hold at this size yet");
    const tiny = measured(machine(2, 2, 1, 'linux')).values;
    expect(tiny.CCRC_TEST_SLICE_MEMORY_MAX.term).toBe(tiny.CCRC_SESSION_SLICE_MEMORY_MAX.term);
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
    expect(ls).toHaveLength(2 + 11 * 2);
    SIZED_KEYS.forEach((k, i) => {
      expect(ls[2 + i * 2]).toMatch(new RegExp(`^# term ${k} \\S`));
      expect(ls[3 + i * 2]).toMatch(new RegExp(`^${k}=[0-9]+[GM%]?$`));
    });
    expect(ls.every((l) => l.trim() !== '')).toBe(true);
    expect(out).not.toContain('export');
    expect(out).not.toMatch(/=["']/);
    expect(out).not.toContain('ccrc:generated');
  });

  it('the darwin row omits the six memory keys and the CPU quota', () => {
    const s = measured(machine(16, 8, 0, 'darwin'));
    const out = sizedEnvText(s);
    const nulls = [...MEMORY_KEYS, 'CCRC_TEST_SLICE_CPU_QUOTA'];
    for (const k of nulls) expect(out).not.toContain(k);
    for (const k of ['CCRC_TEST_HEAVY_SLOTS', 'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH']) {
      expect(out).toContain(`\n${k}=`);
    }
    expect(lines(s)).toHaveLength(2 + 4 * 2 + 1);
    expect(out).toContain('os=darwin');
  });

  it('a machine under 3 GiB writes only the four count keys', () => {
    const out = sizedEnvText(measured(machine(2, 2, 0, 'linux')));
    expect(out).not.toContain('CCRC_SESSION_SLICE');
    expect(out).not.toContain('CCRC_TEST_SLICE');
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

  it('derive --json prints one line that parses, with the eleven keys', () => {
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

  it('write prints one line per key the rewrite moved (sizedEnvMoves), and none when the values are the same (sizing-4 F1)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    writeFileSync(target, 'CCRC_SWEEP_BATCH=99\n');
    const j = JSON.parse(run('derive', '--json').stdout) as Sizing;
    if (j.kind !== 'measured') throw new Error('unmeasured');
    const first = run('write', target);
    expect(first.status).toBe(0);
    expect(first.stdout).toBe(sizedEnvMoves('CCRC_SWEEP_BATCH=99\n', j).map((l) => `${l}\n`).join(''));
    expect(first.stdout).toContain(`CCRC_SWEEP_BATCH: from 99 to ${j.values.CCRC_SWEEP_BATCH.value}\n`);
    expect(run('write', target).stdout).toBe('');
  });

  // The op read the old file before the rename and blocked for ever on a FIFO, where it used to replace it. Run bounded,
  // so a regression fails here instead of hanging the suite.
  it('write onto a FIFO finishes, prints no moved-key line and leaves a regular file (sizing-4 fix round 1, F1)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    execFileSync('mkfifo', [target]);
    const r = spawnSync(process.execPath, [OP, 'write', target], { encoding: 'utf8', timeout: 10_000 });
    expect(r.error, 'the op must not block on the FIFO').toBeUndefined();
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(lstatSync(target).isFile()).toBe(true);
    expect(readFileSync(target, 'utf8')).toBe(run('derive').stdout);
    expect(readdirSync(dir)).toEqual(['sized.env']);
  });

  // Review 5666, M2: the old file is read when it RESOLVES to a regular file, so a symlinked sized.env still prints its
  // moved-key lines; the rename replaces the link itself and leaves the file it named alone.
  it('write onto a symlink to a regular file prints the moved-key lines, and the rename replaces the link', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const real = path.join(dir, 'kept.env');
    const target = path.join(dir, 'sized.env');
    writeFileSync(real, 'CCRC_SWEEP_BATCH=99\n');
    symlinkSync(real, target);
    const j = JSON.parse(run('derive', '--json').stdout) as Sizing;
    if (j.kind !== 'measured') throw new Error('unmeasured');
    const r = run('write', target);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`CCRC_SWEEP_BATCH: from 99 to ${j.values.CCRC_SWEEP_BATCH.value}\n`);
    expect(lstatSync(target).isFile()).toBe(true);
    expect(readFileSync(real, 'utf8')).toBe('CCRC_SWEEP_BATCH=99\n');
  });

  // A link to a FIFO resolves to a FIFO: no read, so no block, as for the FIFO itself (the case above).
  it('write onto a symlink to a FIFO finishes and prints no moved-key line', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const fifo = path.join(dir, 'pipe');
    const target = path.join(dir, 'sized.env');
    execFileSync('mkfifo', [fifo]);
    symlinkSync(fifo, target);
    const r = spawnSync(process.execPath, [OP, 'write', target], { encoding: 'utf8', timeout: 10_000 });
    expect(r.error, 'the op must not block on the FIFO behind the link').toBeUndefined();
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(lstatSync(target).isFile()).toBe(true);
  });

  // A dangling link is not absence either: no `from none` line for every key, and the rename replaces the link.
  it('write onto a dangling symlink prints no moved-key line and replaces the link', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    symlinkSync(path.join(dir, 'gone.env'), target);
    const r = run('write', target);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(lstatSync(target).isFile()).toBe(true);
  });

  // Review 5660, R5: an old sized.env that exists but cannot be read is not absence: no moved-key lines (an absent file
  // would print a `from none` line for every key), and the rename replaces it. Root reads it whatever its mode.
  it.skipIf(process.getuid?.() === 0)('write onto an old sized.env that cannot be read prints no moved-key line and replaces it', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sizing-op-test-'));
    const target = path.join(dir, 'sized.env');
    writeFileSync(target, 'CCRC_SWEEP_BATCH=99\n', { mode: 0o000 });
    const r = run('write', target);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(readFileSync(target, 'utf8')).toBe(run('derive').stdout);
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
