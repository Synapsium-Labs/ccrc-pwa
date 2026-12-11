export const SIZED_KEYS: readonly ['CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX',
  'CCRC_PANE_SCOPE_MEMORY_HIGH', 'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX',
  'CCRC_TEST_HEAVY_SLOTS', 'CCRC_TEST_SLICE_MEMORY_MAX', 'CCRC_TEST_SLICE_CPU_QUOTA',
  'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH'];
/** The built-in defaults of the test slice's memory cap and CPU quota (a pinned copy of ccd/ccrc's); never sized below. */
export const TEST_BUILT_INS: Readonly<{ CCRC_TEST_SLICE_MEMORY_MAX: '6G'; CCRC_TEST_SLICE_CPU_QUOTA: '400%' }>;
/** The built-in defaults of the three pane keys (a pinned copy of ccd/ccrc's); a pane key is never sized below them. */
export const PANE_BUILT_INS: Readonly<{ CCRC_PANE_SCOPE_MEMORY_HIGH: '8G'; CCRC_PANE_SCOPE_MEMORY_MAX: '12G';
  CCRC_PANE_SCOPE_SWAP_MAX: '2G' }>;
/** The built-in default of the slice's swap key (a pinned copy of ccd/ccrc's); it is never sized below it. */
export const SLICE_BUILT_INS: Readonly<{ CCRC_SESSION_SLICE_SWAP_MAX: '6G' }>;
export type SizedKey = (typeof SIZED_KEYS)[number];
export interface SizingMachine { memTotalBytes: number; cores: number; swapTotalBytes: number; os: 'linux' | 'darwin' }
/** value is a systemd size ("14G", "512M", "0"), a count ("2") or a CPU quota percentage ("1400%"); null = not written, so the built-in default stays
 *  (not applicable on this OS, or the formula gives less than the floor). term says why. */
export interface SizedValue { value: string | null; term: string }
export type Sizing =
  | { kind: 'measured'; machine: SizingMachine; values: Record<SizedKey, SizedValue> }
  | { kind: 'unmeasured'; why: 'read-failed' };
export function deriveSizing(m: SizingMachine): Sizing;
/** The sized.env body: a generated header, a `# machine …` line, then per applicable key a `# term <KEY> <words>` line and `KEY=value`. */
export function sizedEnvText(s: Extract<Sizing, { kind: 'measured' }>): string;
/** One line per sized key whose value in `oldText` (a sized.env body, or null when there was none) differs from `s`'s,
 *  `KEY: from <old> to <new>` in SIZED_KEYS order, a key with no line reading `none`. Empty when nothing moved. */
export function sizedEnvMoves(oldText: string | null, s: Extract<Sizing, { kind: 'measured' }>): string[];
