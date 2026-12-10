// The reader frame's caps, declared once (native Docs reader, W8a Task 4; the rich-docs spec's (amended 2026-10-31) A6 and
// section 4.3's "Rendered HTML" row, the W8a plan's refinement (m)). Ring L1: this file imports nothing, so the render job in the
// parse worker's lazy chunk and the main thread's reader files can both read it.
// The caps: `READER_HTML_MAX_BYTES`, `READER_BLOCKS_MAX_BYTES` and `READER_BLOCKS_HTML_MAX_BYTES` (the blocks read of the Markdown
// parts' cutter, X2 P6.1 Step 0b2), `READER_IMAGE_BUDGET_BYTES`, `READER_STORE_PREFIX`, `READER_COPY_WRITE_MAX_BYTES`
// (M8.19: the most text the reader writes to the clipboard without asking), `READER_DOC_KEY_MAX_UNITS` (A15/G7:
// the longest per-doc key) and `READER_COPY_SHEET_MARKERS_MAX` (the most hidden characters the copy sheet names); and Print stage 2's
// four caps on the frame's drawn figures (X2 P5.5, the parity plan's Global Constraints): `PRINT_FIGURE_PNG_MAX_BYTES`,
// `PRINT_FIGURE_SIDE_MAX_PX`, `PRINT_FIGURES_MAX` and `PRINT_FIGURES_TOTAL_MAX_BYTES`.
// `READER_IMAGE_BUDGET_BYTES` equals the shared Markdown library's own image budget and section 4.3's 5 MiB; Task 10
// may lower it by measurement. Nothing else restates these values. The tracker job's two clocks, `TRACKER_MATCH_BUDGET_MS`
// and `TRACKER_ACK_DEADLINE_MS` (X2 P5.2), are declared here for the same reason, and so is the frame's boot allowance,
// `READER_BOOT_ALLOWANCE_MS` (D-9512), the fixed part of the reader's start watchdog.

/** The most UTF-8 bytes of rendered html the reader accepts for one page (4 MiB). The render job passes it as the
 *  library's `maxHtmlBytes`; a page past it is `not-rendered` `output-over-limit`. */
export const READER_HTML_MAX_BYTES = 4194304;

/** The largest source, in UTF-8 bytes, the render job reads the BLOCKS of (2 MiB, four render gates; X2 P6.1 Step 0b2). The
 *  Markdown parts' cutter asks for a window of a gate and doubles it while one block runs past it, up to this: a block longer than
 *  this is not cut at the library's boundaries but by the line cutter, so the job's work for one ask stays bounded. */
export const READER_BLOCKS_MAX_BYTES = 2097152;

/** The most UTF-8 bytes of rendered html a blocks read accepts (10 MiB): it covers a window of `READER_BLOCKS_MAX_BYTES` of the
 *  shapes that draw the most html for their size, measured: a table 4.4 times its size, a list 3.4, dense mixed Markdown under 3
 *  (a window of one-character paragraphs draws about ten times, and is refused, which the runner's budget would time out parsing
 *  anyway). A render's own cap (`READER_HTML_MAX_BYTES`, 4 MiB) is for one gate; the blocks read takes windows up to four. The html
 *  is parsed and dropped in the worker, and only the blocks go back. */
export const READER_BLOCKS_HTML_MAX_BYTES = 10485760;

/** The most bytes of image data the reader holds for one page (5 MiB). */
export const READER_IMAGE_BUDGET_BYTES = 5242880;

/** The prefix of every storage key the reader frame owns. */
export const READER_STORE_PREFIX = 'ccrc:reader:v1:';

/** The most UTF-8 bytes of text the reader writes to the clipboard without asking (64 KiB, M8.19). It is the shared
 *  Markdown library's own copy cap (`BRIDGE_LIMITS.copyMaxBytes`, pinned equal by `reader-policy.test.ts`), and the
 *  library refuses an over-cap copy before the adapter is asked, so ccrc's arm for more (the copy sheet) is a backstop
 *  and not a path a live frame takes. */
export const READER_COPY_WRITE_MAX_BYTES = 65536;

/** The most UTF-16 code units a per-doc key (`project:section:path`) may have (A15/G7); a longer one has no per-doc state. */
export const READER_DOC_KEY_MAX_UNITS = 1024;

/** The most hidden characters the copy sheet NAMES in the text it shows (§4.4); that is all it bounds. A hidden
 *  character past it is still replaced in place, by a short marker with no name, and the sheet says how many there are.
 *  The sheet's size is bounded by the text's own, which the library caps at `READER_COPY_WRITE_MAX_BYTES`, so a hostile
 *  page cannot make the named markers (about 30 characters each) outgrow it. */
export const READER_COPY_SHEET_MARKERS_MAX = 64;

/** The frame's boot allowance (D-9512): the fixed part of the Docs reader's start watchdog, which is this plus the Docs parse
 *  budget (`readerWatchdogMs`). It covers the frame's own start, its document's load and boot before the render, which the
 *  byte-scaled budget never counted and which costs a small document most of its margin. Measured on 2026-12-09 with it in
 *  place, a small document from the iframe's insertion to `ready`: at most 496 ms in 20 opens alone, at most 1 175 ms in 40
 *  beside eight busy loops. Twice that, rounded up to a whole second, is under 3 s, so this is the floor of the 3 to 5 s
 *  the coordinator's ruling allows (call 4570). */
export const READER_BOOT_ALLOWANCE_MS = 3000;

/** The reader lab's watchdog for its own timed mounts (the reader lab plan, refinement (k)): Mermaid drawn on open is
 *  inside it, so a slow phone's draw is timed rather than cut off. Never the Docs reader's: `readerMountPlan` gives it to
 *  the `lab-draw` profile only. Within the library's own ceiling of 120 000 ms. */
export const READER_LAB_DRAW_WATCHDOG_MS = 60000;

/** The tracker job's budget (X2 P5.2): the most time the worker may take to match a document's item values, from the worker's
 *  acknowledgement of the job, so a cold worker's chunk load is not charged to the match. Past it the runner terminates the
 *  worker and the job answers `timeout`; the document stays rendered and its items stay text. */
export const TRACKER_MATCH_BUDGET_MS = 250;

/** The most time from the console's request for a tracker job to the worker's acknowledgement of it (X2 P5.2); time queued
 *  behind another job counts. Past it the job answers `timeout` (a queued job is removed unposted, a posted one's worker is
 *  terminated), and the document stays rendered with its items as text. */
export const TRACKER_ACK_DEADLINE_MS = 2000;

/** The most bytes one drawn figure's PNG may be, for print (1 MiB; X2 P5.5). A size is the PNG's bytes, computed from its base64
 *  text's length and padding before any decode (`docs/print/figureRun.ts`). The library's wire cap equals it (a test pins both). */
export const PRINT_FIGURE_PNG_MAX_BYTES = 1048576;

/** The most pixels either side of a drawn figure may have, for print (X2 P5.5): read from the PNG's IHDR header before any decode,
 *  and checked again against the decoded image (`docs/print/printFigures.ts#checkFigurePng`). */
export const PRINT_FIGURE_SIDE_MAX_PX = 2048;

/** The most drawn figures one print run may carry (X2 P5.5): the largest `n` of a figure the console takes. */
export const PRINT_FIGURES_MAX = 64;

/** The most bytes all the drawn figures of one print run may be together (16 MiB; X2 P5.5), each counted as its latest copy, from
 *  its base64 text's length before any decode. */
export const PRINT_FIGURES_TOTAL_MAX_BYTES = 16777216;
