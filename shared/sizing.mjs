// shared/sizing.mjs — one pure decider that derives Overlord's resource settings from a machine's memory, cores and
// swap (effortless install, wave 2). L0: it imports nothing, reads no clock and no process, so a caller measures the
// machine (`deploy/sizing-op.mjs`) and this file only decides.
//
// Work in GiB, with `mem = floor(memTotalBytes / GiB)`. On Linux:
//   reserve   = max(2, ceil(mem / 8))                 (kept for the host, never emitted)
//   sliceMax  = mem - reserve                          the session slice's memory ceiling
//   sliceSwap = min(floor(swap GiB), floor(sliceMax / 4))
//   paneMax   = min(clamp(floor(mem / 8), 2, 12), sliceMax)
//   paneHigh  = max(1, floor(paneMax * 2 / 3))
//   paneSwap  = min(2048, paneMax * 256) M
// A machine under 3 GiB has no room past the reserve (sliceMax < 1), so every memory key is null there and the
// built-in default stays (R1): no derived memory value is ever at or above `mem`. On macOS there are no cgroups, so
// the five memory keys are null too. The counts (test slots, graph workers and budget, sweep batch) come from cores
// (and memory, for slots) on both systems.
//
// A reading that is not a finite positive memory size, a finite positive integer core count, or a finite
// non-negative swap size, and any other `os`, is `unmeasured`: the caller writes nothing rather than a guess.

const GIB = 2 ** 30;

/** The nine keys the sizing derives, in the order the generated file writes them. */
export const SIZED_KEYS = Object.freeze([
  'CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX',
  'CCRC_PANE_SCOPE_MEMORY_HIGH', 'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX',
  'CCRC_TEST_HEAVY_SLOTS', 'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH',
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
  const mem = Math.floor(m.memTotalBytes / GIB);
  const swap = Math.floor(m.swapTotalBytes / GIB);
  const cores = m.cores;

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
    };
  } else {
    const reserve = Math.max(2, Math.ceil(mem / 8));
    const sliceMax = mem - reserve;
    if (sliceMax < 1) {
      const why = `${mem} GiB is too small to derive a memory limit (machine under 3 GiB), so the built-in default stays`;
      memory = {
        CCRC_SESSION_SLICE_MEMORY_MAX: sized(null, why),
        CCRC_SESSION_SLICE_SWAP_MAX: sized(null, why),
        CCRC_PANE_SCOPE_MEMORY_HIGH: sized(null, why),
        CCRC_PANE_SCOPE_MEMORY_MAX: sized(null, why),
        CCRC_PANE_SCOPE_SWAP_MAX: sized(null, why),
      };
    } else {
      const sliceSwap = Math.min(swap, Math.floor(sliceMax / 4));
      const paneMax = Math.min(clamp(Math.floor(mem / 8), 2, 12), sliceMax);
      const paneHigh = Math.max(1, Math.floor((paneMax * 2) / 3));
      const paneSwapM = Math.min(2048, paneMax * 256);
      memory = {
        CCRC_SESSION_SLICE_MEMORY_MAX: sized(`${sliceMax}G`,
          `${mem} GiB less a ${reserve} GiB reserve (an eighth of memory, at least 2 GiB)`),
        CCRC_SESSION_SLICE_SWAP_MAX: sized(sliceSwap === 0 ? '0' : `${sliceSwap}G`,
          swap === 0 ? 'no swap on this machine'
            : `the smaller of ${swap} GiB of swap and a quarter of the ${sliceMax} GiB slice`),
        CCRC_PANE_SCOPE_MEMORY_HIGH: sized(`${paneHigh}G`, `two thirds of the ${paneMax} GiB pane limit, at least 1 GiB`),
        CCRC_PANE_SCOPE_MEMORY_MAX: sized(`${paneMax}G`,
          `an eighth of memory, clamped to 2-12 GiB, and never above the ${sliceMax} GiB slice`),
        CCRC_PANE_SCOPE_SWAP_MAX: sized(paneSwapM === 2048 ? '2G' : `${paneSwapM}M`,
          `256 MiB per GiB of the ${paneMax} GiB pane limit, at most 2 GiB`),
      };
    }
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
  const mem = Math.floor(s.machine.memTotalBytes / GIB);
  const swap = Math.floor(s.machine.swapTotalBytes / GIB);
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
