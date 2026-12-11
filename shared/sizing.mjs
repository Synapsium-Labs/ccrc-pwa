// shared/sizing.mjs — one pure decider that derives Overlord's resource settings from a machine's memory, cores and
// swap (effortless install, wave 2). L0: it imports nothing, reads no clock and no process, so a caller measures the
// machine (`deploy/sizing-op.mjs`) and this file only decides.
//
// Work in GiB, with `mem = round(floor(memTotalBytes / MiB) / 1024)`: memory is measured in MiB and rounded to the
// nearest GiB, so a VM that reports 3.82 GiB is the 4 GiB row; swap is rounded the same way (a "2 GiB" swap file
// reports a few kB short). One helper (`wholeGiB`) rounds both, here and in `sizedEnvText`'s `# machine` line. On Linux:
//   reserve   = max(2, ceil(mem / 8))                 (kept for the host, never emitted)
//   avail     = mem - reserve
//   testMax   = floor(avail / 5)                       the test slice's memory cap; sized only when mem >= 3 and it is
//                                                      at least the built-in 6G (`TEST_BUILT_INS`), else null
//   take      = testMax when sized, else the built-in 6    what the test runs take from the session slice
//   plateau   = 3 + 6 - 1 = 8                           the largest slice the small-machine rule keeps: the slice's
//                                                      3 GiB floor plus the test runs' built-in 6, less one
//   sliceMax  = max(avail - take, min(avail, plateau))  the session slice's memory ceiling; unsized (null) under 3 GiB,
//                                                      one run's budget. The two caps are derived together, since the
//                                                      test slice sits beside the session slice. Three bands (D-9529):
//                                                      up to 10 GiB the slice keeps `avail` and nothing is taken; from
//                                                      11 to 15 GiB it is held at the plateau, so a larger machine never
//                                                      derives a smaller slice, and the joint cap does not hold yet;
//                                                      from 16 GiB up it is `avail - take`, and the joint cap holds.
//   quota     = (cores - max(1, ceil(cores / 8))) * 100 %   the test slice's CPU quota; sized only on Linux and only
//                                                      when at least the built-in 400%. Its CPU weight is never sized.
//   sliceSwap = min(swap GiB, floor(sliceMax / 4))     unsized when the slice is, and when it gives under the
//                                                      built-in 6G (`SLICE_BUILT_INS`), as for the pane keys
//   paneMax   = min(clamp(floor(mem / 8), 2, 12), sliceMax)
//   paneHigh  = max(1, floor(paneMax * 2 / 3))
//   paneSwap  = min(2048, paneMax * 256) M
// The three pane keys are never sized below the built-in defaults (`PANE_BUILT_INS`: 8G, 12G, 2G): where the formula
// gives less, the key is null, there is no line in sized.env and the built-in applies. Pane high stays below pane max
// by the formulas, comparing effective values. A machine under 3 GiB derives no memory key (R1): no derived memory
// value is ever at or above `mem`. On macOS there are no cgroups, so the memory keys and the CPU quota are null too.
// The counts (test slots, graph workers and budget, sweep batch) come from cores (and memory, for slots) on both
// systems.
//
// A reading that is not a finite positive memory size, a finite positive integer core count, or a finite
// non-negative swap size, and any other `os`, is `unmeasured`: the caller writes nothing rather than a guess.

const MIB = 2 ** 20;

/** The built-in defaults of the three pane keys, in MiB. An L0 file cannot read ccd/ccrc's bash table, so this is a
 *  copy; `server/test/sizing-decider.test.ts` pins it equal to the defaults ccd/ccrc declares. */
export const PANE_BUILT_INS = Object.freeze({
  CCRC_PANE_SCOPE_MEMORY_HIGH: '8G', CCRC_PANE_SCOPE_MEMORY_MAX: '12G', CCRC_PANE_SCOPE_SWAP_MAX: '2G',
});

/** The built-in default of the slice's swap key (a pinned copy of ccd/ccrc's, as above); it is never sized below it. */
export const SLICE_BUILT_INS = Object.freeze({ CCRC_SESSION_SLICE_SWAP_MAX: '6G' });
const SLICE_SWAP_BUILT_IN_GIB = 6;

/** The built-in defaults of the test slice's two keys (a pinned copy of ccd/ccrc's `_test_knobs`, as above); neither is
 *  ever sized below it. The slice's CPU weight is never sized. */
export const TEST_BUILT_INS = Object.freeze({ CCRC_TEST_SLICE_MEMORY_MAX: '6G', CCRC_TEST_SLICE_CPU_QUOTA: '400%' });
/** The two as numbers, read from those strings, so the copy is written once ('6G' is 6 GiB, '400%' is 400). */
const TEST_MEMORY_BUILT_IN_GIB = Number.parseInt(TEST_BUILT_INS.CCRC_TEST_SLICE_MEMORY_MAX, 10);
const TEST_CPU_BUILT_IN_PERCENT = Number.parseInt(TEST_BUILT_INS.CCRC_TEST_SLICE_CPU_QUOTA, 10);
/** The session slice's floor: one run's budget. Under it the slice is unsized. */
const SLICE_FLOOR_GIB = 3;
/** The largest slice the small-machine rule keeps (D-9529): a slice of `avail` that could not also leave the test runs
 *  their built-in without falling under the floor. A larger machine's slice is never derived below it. */
const SLICE_PLATEAU_GIB = SLICE_FLOOR_GIB + TEST_MEMORY_BUILT_IN_GIB - 1;

/** Bytes as whole GiB: measured in MiB, rounded to the nearest GiB. */
const wholeGiB = (bytes) => Math.round(Math.floor(bytes / MIB) / 1024);

/** The eleven keys the sizing derives, in the order the generated file writes them. */
export const SIZED_KEYS = Object.freeze([
  'CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX',
  'CCRC_PANE_SCOPE_MEMORY_HIGH', 'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX',
  'CCRC_TEST_HEAVY_SLOTS', 'CCRC_TEST_SLICE_MEMORY_MAX', 'CCRC_TEST_SLICE_CPU_QUOTA',
  'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH',
]);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isPositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** @returns {{ value: string | null, term: string }} */
const sized = (value, term) => ({ value, term });

/**
 * @param {{ memTotalBytes: number, cores: number, swapTotalBytes: number, os: 'linux' | 'darwin' }} m
 */
export function deriveSizing(m) {
  const swapOk = typeof m?.swapTotalBytes === 'number' && Number.isFinite(m.swapTotalBytes) && m.swapTotalBytes >= 0;
  if (!m || !isPositive(m.memTotalBytes) || !isPositive(m.cores) || !Number.isInteger(m.cores) || !swapOk
    || (m.os !== 'linux' && m.os !== 'darwin')) {
    return { kind: 'unmeasured', why: 'read-failed' };
  }
  const mem = wholeGiB(m.memTotalBytes);
  const swap = wholeGiB(m.swapTotalBytes);
  const cores = m.cores;

  // The test slice's CPU quota: whole cores less an eighth kept for the host, at 100% per core (Linux sizes it only).
  const coreReserve = Math.max(1, Math.ceil(cores / 8));
  const quota = (cores - coreReserve) * 100;
  const quotaOk = quota >= TEST_CPU_BUILT_IN_PERCENT;

  const workers = clamp(Math.floor(cores / 4), 1, 8);
  const counts = {
    CCRC_TEST_HEAVY_SLOTS: sized(String(clamp(Math.min(Math.floor(cores / 8), Math.floor(mem / 16)), 1, 8)),
      `the smaller of ${cores} cores / 8 and ${mem} GiB / 16, clamped to 1-8`),
    CCRC_GRAPH_MAX_WORKERS: sized(String(workers), `${cores} cores / 4, clamped to 1-8`),
    CCRC_GRAPH_BUDGET: sized(String(workers), `${cores} cores / 4, clamped to 1-8`),
    CCRC_SWEEP_BATCH: sized(String(clamp(Math.floor(cores / 3), 1, 10)), `${cores} cores / 3, clamped to 1-10`),
  };

  /** @type {Record<string, { value: string | null, term: string }>} */
  let memory;
  if (m.os === 'darwin') {
    const why = 'not applicable on macOS (no cgroups)';
    memory = {
      CCRC_SESSION_SLICE_MEMORY_MAX: sized(null, why),
      CCRC_SESSION_SLICE_SWAP_MAX: sized(null, why),
      CCRC_PANE_SCOPE_MEMORY_HIGH: sized(null, why),
      CCRC_PANE_SCOPE_MEMORY_MAX: sized(null, why),
      CCRC_PANE_SCOPE_SWAP_MAX: sized(null, why),
      CCRC_TEST_SLICE_MEMORY_MAX: sized(null, why),
      CCRC_TEST_SLICE_CPU_QUOTA: sized(null, why),
    };
  } else {
    const reserve = Math.max(2, Math.ceil(mem / 8));
    const avail = mem - reserve;
    // The test slice sits beside the session slice, so the two caps are derived together: the test cap takes a fifth of
    // `avail` (its built-in 6 GiB when the formula gives less), and the session slice gives up what it takes.
    // Where that would leave the slice under its floor (5-10 GiB machines; ruled, D-9529), the slice keeps `avail` and
    // nothing is taken; above them it is never derived below the largest slice so kept (the plateau, 11-15 GiB machines,
    // D-9529 as amended by call 4729), so a larger machine never derives a smaller slice.
    const testFormula = Math.floor(avail / 5);
    const testSized = mem >= 3 && testFormula >= TEST_MEMORY_BUILT_IN_GIB;
    const testTake = testSized ? testFormula : TEST_MEMORY_BUILT_IN_GIB;
    const jointSlice = avail - testTake;
    const sliceMax = Math.max(jointSlice, Math.min(avail, SLICE_PLATEAU_GIB));
    const band = sliceMax === jointSlice ? 'joint' : sliceMax === avail ? 'kept' : 'plateau';
    const paneMax = Math.min(clamp(Math.floor(mem / 8), 2, 12), sliceMax);
    const paneHigh = Math.max(1, Math.floor((paneMax * 2) / 3));
    const paneSwapM = Math.min(2048, paneMax * 256);
    const small = `${mem} GiB is too small to derive a memory limit (machine under 3 GiB), so the built-in default stays`;
    const sliceOk = mem >= 3 && sliceMax >= SLICE_FLOOR_GIB;
    const sliceWhy = mem < 3 ? small
      : `the formula gives ${sliceMax} GiB, under 3 GiB (one run's budget), so the built-in default stays`;
    const below = (formula, builtIn) => `the formula gives ${formula}, below the built-in default of ${builtIn}, `
      + 'so the built-in default stays';
    const pane = (key, formulaMiB, text, builtInMiB, term) => (mem >= 3 && formulaMiB >= builtInMiB
      ? sized(text, term)
      : sized(null, mem < 3 ? small : below(text, PANE_BUILT_INS[key])));
    const sliceSwap = Math.min(swap, Math.floor(sliceMax / 4));
    const sliceBase = `${mem} GiB less a ${reserve} GiB reserve (an eighth of memory, at least 2 GiB)`;
    const sliceTerm = band === 'joint'
      ? `${sliceBase}, less ${testTake} GiB for the test runs${testSized ? '' : ' (their built-in cap)'}`
      : band === 'kept'
        ? `${sliceBase}; too small to also leave the test runs their built-in ${TEST_MEMORY_BUILT_IN_GIB} GiB, `
          + 'so nothing is taken for them, and the joint cap does not hold at this size'
        : `${sliceBase}, held at ${SLICE_PLATEAU_GIB} GiB, the largest slice a smaller machine keeps, so a larger machine `
          + `never derives less; only ${avail - SLICE_PLATEAU_GIB} GiB is left for the test runs' built-in `
          + `${TEST_MEMORY_BUILT_IN_GIB} GiB, so the joint cap does not hold at this size yet`;
    memory = {
      CCRC_SESSION_SLICE_MEMORY_MAX: sliceOk ? sized(`${sliceMax}G`, sliceTerm) : sized(null, sliceWhy),
      CCRC_TEST_SLICE_MEMORY_MAX: testSized
        ? sized(`${testFormula}G`,
          `a fifth of the ${avail} GiB past the ${reserve} GiB reserve, taken from the session slice`)
        : sized(null, mem < 3 ? small
          : below(`${testFormula}G (a fifth of the ${avail} GiB past the ${reserve} GiB reserve)`,
            TEST_BUILT_INS.CCRC_TEST_SLICE_MEMORY_MAX)),
      CCRC_TEST_SLICE_CPU_QUOTA: quotaOk
        ? sized(`${quota}%`,
          `${cores} cores less a ${coreReserve}-core reserve (an eighth of the cores, at least one), at 100% per core`)
        : sized(null, below(`${quota}% (${cores} cores less a ${coreReserve}-core reserve, at 100% per core)`,
          TEST_BUILT_INS.CCRC_TEST_SLICE_CPU_QUOTA)),
      CCRC_SESSION_SLICE_SWAP_MAX: !sliceOk
        ? sized(null, mem < 3 ? small : 'the slice is unsized, so its swap is too')
        : sliceSwap >= SLICE_SWAP_BUILT_IN_GIB
          ? sized(`${sliceSwap}G`, `the smaller of ${swap} GiB of swap and a quarter of the ${sliceMax} GiB slice`)
          : sized(null, m.swapTotalBytes === 0
            ? `no swap on this machine, below the built-in default of ${SLICE_BUILT_INS.CCRC_SESSION_SLICE_SWAP_MAX}, `
              + 'so the built-in default stays'
            : below(`${sliceSwap}G (the smaller of ${swap} GiB of swap and a quarter of the ${sliceMax} GiB slice)`,
              SLICE_BUILT_INS.CCRC_SESSION_SLICE_SWAP_MAX)),
      CCRC_PANE_SCOPE_MEMORY_HIGH: pane('CCRC_PANE_SCOPE_MEMORY_HIGH', paneHigh * 1024, `${paneHigh}G`, 8192,
        `two thirds of the ${paneMax} GiB pane limit, at least 1 GiB`),
      CCRC_PANE_SCOPE_MEMORY_MAX: pane('CCRC_PANE_SCOPE_MEMORY_MAX', paneMax * 1024, `${paneMax}G`, 12288,
        `an eighth of memory, clamped to 2-12 GiB, and never above the ${sliceMax} GiB slice`),
      CCRC_PANE_SCOPE_SWAP_MAX: pane('CCRC_PANE_SCOPE_SWAP_MAX', paneSwapM, paneSwapM === 2048 ? '2G' : `${paneSwapM}M`, 2048,
        `256 MiB per GiB of the ${paneMax} GiB pane limit, at most 2 GiB`),
    };
  }

  const all = { ...memory, ...counts };
  const values = {};
  for (const k of SIZED_KEYS) values[k] = all[k];
  return {
    kind: 'measured',
    machine: { memTotalBytes: m.memTotalBytes, cores: m.cores, swapTotalBytes: m.swapTotalBytes, os: m.os },
    values,
  };
}

/** The sized.env body: a generated header, a `# machine …` line, then per applicable key a term line and `KEY=value`. */
export function sizedEnvText(s) {
  const mem = wholeGiB(s.machine.memTotalBytes);
  const swap = wholeGiB(s.machine.swapTotalBytes);
  const lines = [
    "# Generated by Overlord's sizing (deploy/sizing-op.mjs); rewritten on every install and update. "
      + 'Pin a value in ccrc.env instead of editing this file.',
    `# machine mem=${mem}GiB cores=${s.machine.cores} swap=${swap}GiB os=${s.machine.os}`,
  ];
  for (const k of SIZED_KEYS) {
    const v = s.values[k];
    if (v.value === null) continue;
    lines.push(`# term ${k} ${v.term}`, `${k}=${v.value}`);
  }
  return `${lines.join('\n')}\n`;
}

/** What a rewrite moved (sizing-4 F1): one `KEY: from <old> to <new>` line per sized key whose `KEY=` line in `oldText`
 *  (the sized.env body before the rewrite, or null) differs from `s`'s value, in SIZED_KEYS order; a key with no line,
 *  on either side, reads `none`. Empty when nothing moved. `deploy/sizing-op.mjs write` prints them, and `_inst_sizing`
 *  relays them on a rewrite: the one owner of the comparison, beside the format it reads (D-9531). */
export function sizedEnvMoves(oldText, s) {
  const was = new Map();
  for (const line of (oldText ?? '').split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0 && !line.startsWith('#')) was.set(line.slice(0, eq), line.slice(eq + 1));
  }
  return SIZED_KEYS.flatMap((k) => {
    const from = was.get(k) ?? 'none';
    const to = s.values[k].value ?? 'none';
    return from === to ? [] : [`${k}: from ${from} to ${to}`];
  });
}
