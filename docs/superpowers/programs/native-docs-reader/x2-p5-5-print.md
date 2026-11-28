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

## Part 2: print mode

**What was built.**

- **The render job asks for print mode.** A job with `print: true` renders with the library's `print: true` and the reader's own
  words with `rules` on (`readerRenderJob.ts`; the words from `lib/readerVocabulary.ts#printReaderVocabulary`), same pre-scan, same
  caps, one render a job; its tree is that html through the allow-list in the worker, as before. So the print view now holds the
  blocks the reader builds on screen: the facts panel, the byline with its reading time, the eyebrow, the In short and Where things
  stand boxes, section numbers, status labels, the review strip (its waiting list, its counts and a plan's facts), a plan's task
  chips and step labels, rule paragraphs and the rules index (spec 4.6 rows PR3 to PR8 and PR13 to PR15), all inside one
  `div.docreader-print`.
- **One set of words.** The reader's addressees (`you`, `operator`) and qualifiers moved from `docs/reader/policy.ts` to
  `lib/readerVocabulary.ts` (L1, imports nothing, so the worker chunk may read it); the policy imports them and re-exports
  `READER_QUALIFIERS`, so `reader-flags.test.ts` stays green unchanged (the move's characterization). The frame's
  `features.vocabulary` and print mode read one set, so print counts as the screen does.
- **The allow-list re-taken.** `PRINT_ELEMENTS` (39) and `PRINT_CLASSES` (71) are exactly the `elements` and `classes` of the
  library's print-mode vocabulary as it ships it for a host (`conformance/print/vocabulary.json`); the two equality cases now read
  that file, and also render the library's corpus and print fixtures in print mode with `rules` on (highlight on and off) and hold
  every element and class of the output inside the lists. Measured: the output's elements equal the list; its classes are the list
  less five (`constant_`, `escape_`, `invoke__`, `language_`, `solo`), which come from inputs outside the corpus (highlight.js
  scopes, a byline whose one fact is its reading time), so "inside" is the held direction and the file is the equality.
- **The scoped print stylesheet.** `PrintView` draws the library's `assets/print.css` (every rule under `.docreader-print`, which a
  case checks) as one `style` element beside `div.docs-print-view`, inside the print root only: mounted with the view, gone with it,
  never in `head`, never inside the view.

**Choices, and where the landed code differs from the plan's text.**

- **The class families are not admitted.** The vocabulary file names two open families, `hljs-` (highlight.js token classes) and
  `language-` (a fence's language). Neither is read by any stylesheet the print view loads (the library's print sheet styles none,
  the console's none), and a `language-` class carries a name the document chose, so the class list stays closed and a code block
  prints uncoloured. The plan's text names the element list and the class vocabulary; the families are a third list it does not name.
- **No `input`.** Print mode writes a task's box as the text of its box (`span.task-check`), so `input` is in no list; the allow-list's
  checkbox arm and the view's are removed, and an `input` of any kind is dropped. P6.1's cases that held a disabled checkbox now hold
  the text box.
- **"2 yours" is "8 yours" here.** The plan's PR8 case text ("3 tasks · 21 steps", "2 yours") was written against the library's
  default words, where only `you` names the reader. ccrc's reader answers to `you` and `operator` (X2 P5.4), so on the library's
  plan fixture the screen and print both count 8 steps yours; the case asserts 8 through the render job and pins the default's 2
  beside it, so the difference is the words and nothing else.
- **An ordered list's start, restored from the source (D-9186).** Print mode writes no `start` (its attributes are class, id,
  data-line, open, colspan, rowspan, align, alt, title and href), so a list the document numbers from 3, or one that resumes after a
  code block, as a plan's steps do, would print from 1, where stage 1 (the screen render) kept it. The review of this part called
  that an important regression. The allow-list now takes the render job's own source (`printAllow(tree, { source })`): an `ol`
  with no `start` takes the number its first line states (the line its `data-line` names, after any quote marks and indentation:
  one to nine digits, then `.` or `)`), and a line that states none, or 1, leaves it as print mode wrote it. Still lost: a list
  whose first item shares a line with its parent's marker (`- 3. x`), pinned. The library writing `start` in print mode is a
  follow-up for the library.
- **The print job's html is print mode's.** P6.1 called the print job "the reader's render exactly"; it is now the same render with
  print mode on. Nothing reads a print job's `html` but the tree; its `meta` is the screen render's (a case holds that).

**Cases** (red before the render job asked for print mode: the four print-mode cases of `print-tree.test.ts`, and the task box and
stylesheet cases of `docs-print.test.tsx`): `print mode: facts, byline and reading time, the eyebrow, In short and Where things stand
boxes, section numbers, status labels, the review strip's counts, rule paragraphs with their heads and pills and the rules index
print` (one assertion per row, on the library's own print fixtures); `print mode: the review strip prints its waiting list (…) (PR8)`;
`print mode: each task heading prints its "Task N" chip, … every task whole (PR6)`; `print mode: a figure stays its source in print
mode`; `print mode: the library's scoped print stylesheet is loaded under the print root only`; the two equality cases, renamed for
print mode. Cases that read the print root's whole text read the view's now (`printedText()`), since the sheet's text is in the root.

**Mutation rows** (each made with the Edit tool, its one file run alone, restored with the sha256 of all four files equal):

| Row | Mutation | Red case(s) |
|---|---|---|
| M11.74 | `rs-wait`, `cnt`, `tmeta`, `step-no` and `who` dropped from `PRINT_CLASSES` | `print tree: the class vocabulary equals the classes the library's print-mode conformance output emits (rules on)`; `print mode: facts, byline and reading time, …` (`expected [] to deeply equal [ '1 agreed', '1 pending' ]`); `print mode: the review strip prints its waiting list (…) (PR8)` (`expected [] to have a length of 1 but got +0`); `print mode: each task heading prints its "Task N" chip, … (PR6)` |
| W68-2a | the print job renders without print mode (`render(src, false ? … : …)`) | `print tree: the element list equals …`; `print tree: an ordered list keeps its start`; the three `print mode:` block cases |
| W68-2b | print mode's words with `rules` off | `print mode: facts, byline and reading time, …` (`expected 0 to be greater than or equal to 3`: no rule paragraph) |
| W68-2c | print mode's addressees `['you']` alone, not the frame's | `print mode: the review strip prints its waiting list (…) (PR8)` (`expected '2 yours' to be '8 yours'`) |
| W68-2d | the view without the print sheet | `print mode: the library's scoped print stylesheet is loaded under the print root only` (`expected [] to have a length of 1 but got +0`) |
| W68-2e | the print sheet inside `div.docs-print-view` | twelve cases of `docs-print.test.tsx`, among them the stylesheet case, `print view: a tree from a hostile render prints no script, style, handler or foreign href` (`expected <style></style> to be null`) and `print: a draft prints the drafts banner from exportProvenance, a committed doc none` |
| W68-2f | the render job hands the allow-list no source (`printAllow(…, {})`) | `print tree: an ordered list keeps its start` (`expected undefined to be 3`) |
| W68-2g | a list whose first line states 1 gets `start` 1 | `print tree: an ordered list keeps its start` (`expected [ 1, 2, 7, 12, 1, +0 ] to deeply equal [ undefined, 2, 7, 12, undefined, +0 ]`) |

**Deviations.** D-9185 (the allow-list as print mode writes it: the vocabulary file's lists, the families closed, no `input`, "8
yours") and D-9186 (an ordered list's `start` from the source), defined in the plan with this part's commit.

**Review of part 2** (one Opus call over the part's diff; it read every changed file's diff and the new files whole, the library's
print sheet, vocabulary and print-mode attribute list; its context said effort 15, though high was asked). No way for a document to
reach the console: it searched the console's and the design system's stylesheets for all 50 new class names (only `callout`,
`class_` and `function_` appear, each scoped under a chat or well class that cannot reach the print root, a child of `body`), and
read the sheet (every rule under `.docreader-print`, no `@import`, no `url(`). Important, both taken: the lost `start` (now
restored, D-9186); the departures recorded only in the note (now D-9185 and D-9186). Minor, taken: `printedText()` now holds the
root's shape (the sheet and one view, or one view holding its one line, and nothing else); the render-job case states the words
literally and compares the answer's Mermaid counts and image refs too; the vocabulary sweep renders with the job's own words. Minor,
recorded: the five classes outside the corpus output (D-9185). Nits, recorded: the `{ addressees, qualifiers }` object is built in
the policy and in the vocabulary module (the tracker-links wave is changing the policy's builder; folding the two is for whoever
lands second); an inline `style` relies on the console setting no `style-src`, which it does not.

**Shared files.** `readerRenderJob.ts`, `policy.ts`, `markdown-purity.test.ts` and `markdown-worker-built.test.ts` are in the
tracker-links wave's claim (run 4288); each hunk went to its holder first and was agreed (their answer: apply on this branch; the
second to land folds the print render's words with their item words into one options object).
