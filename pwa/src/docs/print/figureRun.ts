// One print run's figures, as the console takes them (X2 P5.5; spec 2026-11-18 4.6 "Stage 2, drawn figures", its caps and "The
// threat: frame-made bytes entering the console"). Ring L1: pure decisions over the figure's text and the run's state; no decode, no
// DOM, no clock. A figure is `{ i, n, png }` as the frame hands it over (`png` base64 text), and nothing of it is decoded here.
//
// `acceptFigure(run, figure)` decides, in this order, each from the text alone and before any work proportional to it:
//   1. its place: `i` and `n` integers, `0 <= i < n`, and one `n` a run (the run's first figure sets it): else `place`;
//   2. `n` at most `PRINT_FIGURES_MAX`: else `count`;
//   3. the PNG signature, from the text's first characters (`PNG_B64_SIGNATURE`): else `not-png`;
//   4. its size, the PNG's bytes, from the text's length and padding (`sizeOfBase64Length`), at most `PRINT_FIGURE_PNG_MAX_BYTES`:
//      else `too-large` (a text whose length cannot be base64 is `not-png`);
//   5. the run's total with this figure, at most `PRINT_FIGURES_TOTAL_MAX_BYTES`, the latest copy of an index replacing the earlier
//      (a figure the frame sends again for the same index counts once): else `over-total`;
//   6. only then, the text's alphabet (canonical base64, a scan bounded by step 4): else `not-png`.
// An accepted figure answers the run with it and its size; the caller then checks the picture itself (`printFigures.ts`).
//
// Why the console counts what the library's host parser already counts (the "legitimately different" reason, CLAUDE.md): the caps
// bound what THE CONSOLE decodes and keeps, and the console is the security boundary they protect; the library is a pinned
// dependency whose parser this repository does not own, so the console states its own wall, at the plan's constants
// (`readerLimits.ts`, pinned equal to the library's wire caps by `docs-print-figures.test.ts`).
import {
  PRINT_FIGURE_PNG_MAX_BYTES, PRINT_FIGURES_MAX, PRINT_FIGURES_TOTAL_MAX_BYTES,
} from '../../lib/readerLimits';

/** A PNG file's eight-byte signature as the first characters of its base64 text. */
export const PNG_B64_SIGNATURE = 'iVBORw0KGgo';

/** A figure as the frame hands it over: `i` of `n`, `png` the base64 text of a PNG. */
export interface PrintFigure {
  readonly i: number;
  readonly n: number;
  readonly png: string;
}

/** One run as the console has taken it: its count (`null` before its first figure), each index's size, and their total. */
export interface FigureRun {
  readonly n: number | null;
  readonly sizes: ReadonlyMap<number, number>;
  readonly total: number;
}

export const EMPTY_FIGURE_RUN: FigureRun = Object.freeze({ n: null, sizes: new Map<number, number>(), total: 0 });

export type FigureRefusal = 'place' | 'count' | 'not-png' | 'too-large' | 'over-total';

export type FigureVerdict =
  | { readonly ok: true; readonly run: FigureRun; readonly bytes: number }
  | { readonly ok: false; readonly why: FigureRefusal };

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/** The bytes base64 text of this length and padding decodes to, from its length alone; `null` when no base64 text has this length.
 *  Reads the last two characters, nothing else. */
export function sizeOfBase64Length(b64: string): number | null {
  if (b64.length % 4 !== 0) return null;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return (b64.length / 4) * 3 - pad;
}

/** Whether `b64` is canonical base64 text (the standard alphabet, padding at the end only). A scan of the text: call it after a cap. */
export function isBase64(b64: string): boolean {
  return BASE64_RE.test(b64);
}

/** The bytes a PNG's base64 text decodes to, or `null` when the text is not base64 (its length or its alphabet). */
export function pngSizeOfBase64(b64: string): number | null {
  const size = sizeOfBase64Length(b64);
  return size === null || !isBase64(b64) ? null : size;
}

/** The console's decision on one figure of `run` (see the header). Never decodes. */
export function acceptFigure(run: FigureRun, f: PrintFigure): FigureVerdict {
  const { i, n } = f;
  if (!Number.isInteger(i) || !Number.isInteger(n) || i < 0 || i >= n) return { ok: false, why: 'place' };
  if (n > PRINT_FIGURES_MAX) return { ok: false, why: 'count' };
  if (run.n !== null && run.n !== n) return { ok: false, why: 'place' };
  if (typeof f.png !== 'string' || !f.png.startsWith(PNG_B64_SIGNATURE)) return { ok: false, why: 'not-png' };
  const bytes = sizeOfBase64Length(f.png);
  if (bytes === null) return { ok: false, why: 'not-png' };
  if (bytes > PRINT_FIGURE_PNG_MAX_BYTES) return { ok: false, why: 'too-large' };
  const total = run.total - (run.sizes.get(i) ?? 0) + bytes;
  if (total > PRINT_FIGURES_TOTAL_MAX_BYTES) return { ok: false, why: 'over-total' };
  if (!isBase64(f.png)) return { ok: false, why: 'not-png' };
  const sizes = new Map(run.sizes);
  sizes.set(i, bytes);
  return { ok: true, run: { n, sizes, total }, bytes };
}
