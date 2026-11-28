# X2 P5.5: Print stage 2 (run 4289, wave 68)

Task P5.5 of the parity plan (`docs/superpowers/plans/2026-11-18-native-docs-parity.md`): the library's print mode, drawn figures, and
the part-by-part print D-9163 left to this task. Read at `main` `d84e856e27` (the layouts wave #3705 and comments in parts #3687
merged). Library `@synapsium-labs/pinax-lib` 1.2.0, the pin unchanged. This note is the wave's full record; the plan's Results
section "Wave P5.5" is the summary the ledger needs.

## Step 0: lab PRINT-L1 (before any build)

**What was measured.** The pinned library's own print run: the frame draws each Mermaid figure again for print (HTML labels off),
rasterises it and hands it over as PNG text (`DocFrame.printFigures()`, then `onPrintFigure({ i, n, png })` once a figure), timed
from the command; and, on the console's side, each PNG's header read, decoded with `createImageBitmap`, drawn on a canvas and
re-encoded with `toBlob`, as part 3 does (that cost timed too). The page is a bare one on a loopback origin that loads the
library's own host module, so this is the library's draw and the console's decode, not ccrc's wiring, which did not exist yet.
The documents are made of the reader lab's six real-shaped figures in turn (`readerLab/fixtures.ts#LAB_FIGURES`), each under a
heading and a line of words. The frame is mounted with Mermaid drawn on request (`mermaidDraw: 'on-request'`), the Docs reader's
mode today (`policy.ts#docsDrawFor` while the recorded E17 reading does not hold), so nothing was drawn on screen before the print
run, and "command to first" includes starting the diagram module. Desktop Chromium (the fleet box's Playwright Chromium,
headless), three runs a row, load 4.2 to 5.3. Desktop: 1280 by 800 at scale 1. Phone width: 412 by 915 at scale 2.625, mobile
and touch emulated; "cpu x4" slows the console page's main thread four times through CDP. The console's check is wall-clock time
of asynchronous work (`createImageBitmap` and `toBlob` run mostly off the main thread), not main-thread cost; it reads the header
by hand and skips the signature and the decoded-size checks, which are cheap. The case is
`browser/docs-print-figures.browser.test.ts`, its describe "lab PRINT-L1", run only with `CCRC_MEASURE=1`.

| Document | View | Figures handed over | Command to first / last | Gap between figures, median / worst | PNG bytes, median / largest / all | Largest side | Console check, decode and re-encode, median / worst / all | Console long tasks | Ready after mount |
|---|---|---|---|---|---|---|---|---|---|
| 30 figures | desktop | 0 of 30 | none came (15 s) | | | | | none | 77 to 79 ms |
| 24 figures | desktop | 24 of 24 | 70 to 77 / 1 661 to 1 676 ms | 43 to 45 / 595 to 622 ms | 174 999 / 304 476 / 4 909 940 | 2 048 px | 8 / 17 to 20 / 242 to 247 ms | none | 200 to 219 ms |
| 24 figures | phone width | 24 of 24 | 68 to 72 / 1 651 to 1 675 ms | 43 to 44 / 619 to 623 ms | the same | 2 048 px | 9 to 10 / 17 / 241 to 244 ms | none | 198 to 200 ms |
| 24 figures | phone width, cpu x4 | 24 of 24 | 73 to 80 / 1 665 to 1 698 ms | 45 to 49 / 591 to 618 ms | the same | 2 048 px | 32 to 33 / 63 to 114 / 827 to 935 ms | none | 306 to 314 ms |
| 6 figures | desktop | 6 of 6 | 66 to 71 / 281 to 302 ms | 42 to 44 / 53 to 56 ms | 174 999 / 304 476 / 1 227 485 | 2 048 px | 8 / 16 to 17 / 60 to 61 ms | none | 195 to 198 ms |
| 6 figures | phone width, cpu x4 | 6 of 6 | 74 to 77 / 297 to 323 ms | 47 to 57 / 53 to 59 ms | the same | 2 048 px | 25 / 54 to 61 / 202 to 217 ms | none | 305 to 318 ms |

**What it says.**

- **A 30-figure document draws no figure.** The library's Mermaid gate admits at most 24 fences a document
  (`MERMAID_GATE_DEFAULTS.maxFences`; it also bounds each fence's and all fences' characters), so a document with 30 has no
  diagram engine in its frame at all: on screen its figures are their source, and the frame registers no print handler, so the
  host's `printFigures()` posts its command (it does not throw) and nothing answers. So it prints every figure as its source,
  under the note, after Print's wait. The lab's 30-figure row therefore measures nothing of the draw, and the most a document can
  ask the print run for is 24, which is the row that measures it. `PRINT_FIGURES_MAX` (64) is the wire's cap and never the
  binding one while the gate stands.
- **In line.** Twenty-four figures arrive within 1.7 s of the command, on both widths, well inside `PRINT_WAIT_MS` (10 s). The
  PNGs are 0.11 to 0.30 MB each and 4.9 MB for 24, a third of `PRINT_FIGURES_TOTAL_MAX_BYTES`; the largest side seen is 2 048 px
  (the library draws at twice a figure's size and shrinks it to fit 2 048; the lines record the largest side only). The
  console's check, decode and re-encode takes about 8 ms a figure (about 33 ms with the console's main thread slowed four times),
  and no long task was seen on the console's page.
- **The frame's pace is about 11 figures a second, not 16.** The one long gap of the 24-figure rows (591 to 623 ms) is not a
  slow figure: the six-figure document holds every one of the six figures and its worst gap is 53 to 59 ms. It is the frame's own
  send pacing: its bootstrap lets 16 messages a window (`frameMaxPerWindow`) less the 4 kept for copy (`frameCopyMaxPerWindow`),
  so 12 figures go in the first window of about 1.1 s and the 13th waits for the next. The 12th lands at about 554 ms and the
  13th at about 1 170 ms, as measured. Spec 4.6 says "at most 16 figures a second, so 64 figures take about 4 s"; at this pace
  64 would take about 5.9 s, still inside `PRINT_WAIT_MS`, and the gate keeps a document at 24, about 1.7 s. The pace is the
  library's, not ccrc's; recorded here and in the plan's Results, and the arrival case models both paces.
- **The phone rows are widths, not phones.** The CPU slowdown reached the console's page (its decode grew four times) and barely
  the frame's draw (the six-figure document's last figure 5 to 10 % later, plausibly the slowed page taking the messages later):
  the sandboxed frame runs in a renderer of its own, which the page's CDP session does not throttle. So a phone's own draw is
  unmeasured here; it is the coordinator's device item.
- **Mermaid drawn after `ready`** (the Docs reader's mode once E17 holds) shares the diagram queue between the screen's draw and a
  print run, so a Print pressed soon after a page opens may wait behind the screen's figures. Not measured: this lab is on
  request.

**Review of Step 0** (one Opus call over the lab's diff; it read both files whole and checked every cell of the table against the
lab's lines; its context said effort 15, though high was asked). One important finding, fixed: the note called the 0.6 s gap one
slow figure, where it is the frame's send pacing (the bullet above, with the arithmetic). Minor, fixed: with the gate closed the
frame registers no print handler (not "the run starts"); "every figure is at the side cap" was more than the lines show; the
draw mode is named; the phone rows' slight slowing and the check's wall-clock nature are said. It also noted that the console
runs the same Mermaid gate itself (`bridge.ts`), so it can know that no figure will come and not wait for one: part 3 uses that.
