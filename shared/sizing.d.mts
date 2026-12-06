export const SIZED_KEYS: readonly ['CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX',
  'CCRC_PANE_SCOPE_MEMORY_HIGH', 'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX',
  'CCRC_TEST_HEAVY_SLOTS', 'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH'];
export type SizedKey = (typeof SIZED_KEYS)[number];
export interface SizingMachine { memTotalBytes: number; cores: number; swapTotalBytes: number; os: 'linux' | 'darwin' }
/** value is a systemd size ("14G", "512M", "0") or a count ("2"); null = not applicable on this OS. term says why. */
export interface SizedValue { value: string | null; term: string }
export type Sizing =
  | { kind: 'measured'; machine: SizingMachine; values: Record<SizedKey, SizedValue> }
  | { kind: 'unmeasured'; why: 'read-failed' };
export function deriveSizing(m: SizingMachine): Sizing;
/** The sized.env body: a generated header, a `# machine …` line, then per applicable key a `# term <KEY> <words>` line and `KEY=value`. */
export function sizedEnvText(s: Extract<Sizing, { kind: 'measured' }>): string;
