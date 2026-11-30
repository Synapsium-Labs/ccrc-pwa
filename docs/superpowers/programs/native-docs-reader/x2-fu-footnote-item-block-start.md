# A footnote definition's block starts at its label line (wave 70), task note for the ledger

Run 4356, wave 70, the native Docs reader programme, on `main` at `4fda3c74be`. Ticket `x2-fu-footnote-item-block-start`: the
known leak recorded in `x2-comments-in-parts.md` ("What is left", fix round 1, review 4221 F1) and the window's bound left by
review 4228 F1. This note is what the ledger should learn; the parity plan and the older notes are unchanged.

## The defect, measured

The shared Markdown library draws a footnote definition at the end of the page as `<li id="fnN" class="footnote-item">` with no
line mark; `N` is the reference order, not the label. Measured on the pinned library (1.2.0) with `See[^1].`, a blank line,
`[^1]:` and `    para`: the only mark is the inner paragraph's (line 4). `renderedBlocks` took the definition's block as the span of
its inner marked blocks, so when the definition's first line draws nothing (an empty `[^1]:`, a closed comment, a link reference
definition, a `<details>`, `</details>` or `<summary>` line) the block started at its first DRAWN line, indented four columns: a cut
candidate where a part reads that line as indented code, and where a window's cap lands, so the next window read the comment's
inner lines as blocks. The rendered tree alone cannot say where a definition starts, so the seam needs the source text.

## The cure (`pwa/src/lib/renderTree.ts`)

`renderedBlocks(root, src)` takes the source the html was rendered from (required, not optional: no caller can keep the old start
by leaving it out). A footnote item's block starts at its definition's label line when the marks and the lines say so, and keeps
its first drawn line `F` otherwise:

- the label line is found by scanning up from `F` over blank lines and lines indented four columns or more (a tab runs to the next
  multiple of four), and the first line that is a label line (under four columns of indent, `[^`, one or more characters that are
  neither a space nor `]`, then `]:`, the footnote rule's own test) is the start;
- the scan never crosses a renderer mark: it stops at the floor, the furthest end of any other block that starts before `F`, so a
  label-looking line inside a fence, a code block, a list or a quote is never taken; `F` itself being a label line, a floor at or
  past `F`, or any other line (not blank, under four columns, not a label) keeps `F`;
- a comment draws no mark either, so a label line the scan reaches is refused (`F` kept) when the text from the floor up to it
  holds a comment opener with no closer after it: the label-like line may lie inside that comment (the pre-commit review measured
  `See[^1].`, `[^1]: <!--`, `[^2]: -->`, `    para` starting the block at `[^2]: -->`, inside the comment `[^1]` opened). The
  text decides, as the cutter's conservative rule does;
- the mapping is tied to the item's first marked descendant, never to the reference order (the `li` order) or to an unchecked
  label-like line;
- the line starts are computed once, only when a footnote item exists, and each scan reads only lines in `[floor, F)`, which are
  disjoint across items, so the work is linear in the source. No other rule, budget, window policy or cutter changes.

## Tests

- `pwa/test/render-tree.test.ts`: a new block of cases on the raw block start (the definition's source line, in 0-based lines):
  every non-drawing first line above, a blank line before the content, a tab body, labels of other characters and indented one to
  three spaces, a first line that draws a block (unchanged), reversed reference order (each at its own label), adjacent
  definitions (two blocks), a definition-looking line in a fence and in indented code before a real definition (left alone),
  ambiguity (a label-like line under another block's mark, a plain line between, no label, a label indented four columns, marks
  past the source's end: all keep `F`), a definition whose first line is its first drawn line after an earlier definition that
  draws nothing (it keeps its own label), a label-like line inside a comment the definition opened (keeps `F`, two forms) and a
  comment closed before the label (moves), definitions in a list item and a quote, with a first line that draws a block and one
  that draws nothing (the container's mark covers; the definition merges into it), CRLF and lone CR, and an item with no marked
  descendant (no block). The synthetic cases pass a source.
- `pwa/test/docs-md-parts-comments.test.ts`: the case "md parts footnote: KNOWN LEAK, …" is turned over into "md parts footnote: a
  named definition whose first line draws no block, …, shows none of the comment, and its block starts at its label line": the 11
  known-leak forms plus an unreferenced nested definition on the first line and a reference standing only inside the hidden text,
  at windows of the whole read, 1 024, 2 048 and 3 000 bytes and parts of 400, 700, 2 000 bytes and the gate: no block and no part
  starts inside the definition before the opener, no part shows hidden text, `Public`, `after the comment` and `lorem` show as
  often as in the whole, and the whole read's blocks over the definition start exactly at its label line (none for the nested
  form, which draws nothing there). The case "md parts footnote: adjacent definitions, today's window bound …" now pins that the
  start bound gives the whole read's blocks at windows of 256, 1 024 and 3 000 bytes, its history in the case's comment.

## Red and green, measured

All through the documented test wrapper, foreground, one command a run.

- Red first, render tree: the new cases against the unchanged `renderTree.ts`, 17 of 26 red, each with the start off by the
  expected lines (for example expected 2, received 3); 2 of those 17 were the implementer's own wrong expectations, corrected after.
- Red first, parts: the turned-over case against today's span: `"See[^1].\n\n[^1]:\n    para\n\n    <!--", window 2097152: no block
  starts inside the definition before the opener: expected [ '1976:other' ] to deeply equal []` (the label is at 1 970); the
  adjacent-definitions case: `expected [ [ 23, 29, 'other' ] ] to deeply equal [ [ 17, 29, 'other' ] ]`.
- Red first, the review round: the comment case against the first cure (`[[0,1],[3,5],[6,7]]` where `[[0,1],[4,5],[6,7]]` is
  kept), 1 of 28 red.
- Green: `render-tree` 28 of 28 and `print-tree` 18 of 18 on the final code. The temporary mocked linkage gave
  `docs-md-parts-comments` 50 of 50, a probe only. The production-path checks and reversal are recorded separately below.
- Mutation (Edit tool, each restored, the file run alone): the floor ignored reds only the case of a label-like line under another
  block's mark; the start move removed reds the 15 cases that expect a moved start; the own-label guard removed reds "a definition
  whose first line is its first drawn line keeps it, …"; the past-the-end guard removed first survived (its fixture fell back to
  the same answer), so the fixture was changed and it then reds the ambiguity case (`[ [ 1, 6, 'other' ] ]`); the comment refusal
  disabled, and the closer ignored (any opener refuses), each red the comment case. Restored, 28 of 28.

## Final checks on the linked production path

The blocks job (`pwa/src/lib/readerRenderJob.ts#blocksOutcome`) is the only production caller. It passes the same `src` to the
renderer and to `renderedBlocks`, without changing the render limits. Before linkage, the compile check reported a missing
argument. The real-path batch of `docs-md-parts-comments`, `docs-md-parts-blocks`, `docs-md-parts`, `render-tree`, `print-tree`
and `reader-render-job` reported **188 passed, 4 failed** across the invocation, not for a single file. All four failures were
in `docs-md-parts-comments` (46 of 50 passed). The batch hit the local memory cap and did not finish the render-job file; it is
not a full result for the six files. The separate mocked **50 of 50** was for `docs-md-parts-comments` alone and was not
production-path evidence. The unmocked **50 of 50** below is for that same file after linking the actual caller.

The scoped checks below ran in `pwa/` on `ec6449336432d935c5272b24fb85a6ceabdf9453` plus the one-line caller edit. The last
two rows were follow-ups on the same code with this note also unstaged. Each used `ccrc test --local --` in the foreground,
one file at a time, with two workers for Vitest. The forced-local path printed no separate location footer; exit status and
counts are recorded below. An earlier fallback attempt is not counted.

| Command after the wrapper's `--` | Exit | Result |
|---|---:|---|
| `./node_modules/.bin/tsc --noEmit -p tsconfig.json` | 0 | No diagnostics |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/reader-render-job.test.ts` | 0 | 14 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts-comments.test.ts` | 0 | 50 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/render-tree.test.ts` | 0 | 28 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/print-tree.test.ts` | 0 | 18 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts-blocks.test.ts` | 0 | 45 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts.test.ts` | 0 | 47 passed |

The old combined command was not repeated. Its five completed files now total 188 of 188 across separate runs; the render-job
file also ran alone to completion (14 of 14), for 202 of 202 across all six. No full suite ran.

On the same code plus a temporary change in `renderTree.ts` that bypassed the guarded backward scan, the same parts-and-comments
command exited 1: 48 passed and the two footnote regressions failed. The nondrawing definition started at offset 1,976 instead of
its label at 1,970, and the adjacent-definition span started at line 23 instead of 17 (zero-based). The scan was restored with no
remaining diff in `renderTree.ts`; the same command then exited 0 with all 50 passing again. No mocks were used for these checks.

## START against END (review 4228 F1), in the scoped fixtures

Measured over 16 fixtures (the two adjacent-definition documents, the 13 forms of the parts case and a first line that draws a
block), windows of 256, 1 024, 2 048 and 3 000 bytes and parts of 300 and 700 bytes: 128 runs a bound. The END bound was measured
by a temporary edit of the cutter's cap (the end of the last block before the opener, not its start), restored with its sha256
equal; the cutter is unchanged.

| span | bound | runs showing hidden text (hidden lines) | runs whose blocks or cut differ from the whole read |
|---|---|---|---|
| today's | START | 96 (3 848) | 104 |
| today's | END | 88 (3 528) | 104 |
| cured | START | 0 | 96 |
| cured | END | 0 | 96 |

- With today's span the two bounds differ in 16 runs: the adjacent definitions at windows of 256 and 1 024 (END gives the whole
  read, START does not; neither shows hidden text) and the form `    - <!--` at the same windows (START shows all 40, END none):
  review 4228's observation, reproduced.
- With the cured span the two bounds give the same blocks, cut and visible counts in all 128 runs, and none shows hidden text. The
  bound is therefore kept as it is (START): the difference was the span's, not the bound's. The table was measured on the cure
  before the review round's comment refusal; on the final code the START runs were measured again with one more control (a first
  line that draws a block, then a paragraph: 136 runs): none shows hidden text, and 104 differ from the whole read, the 96 above
  plus that control's 8, each by the definition's one block.
- Preserved visibility against lost blocks, cured span: every visible word (`Public`, `after the comment`, `lorem`, the
  definition's own `para`) shows in the window reads' parts as often as in the whole, in every run. The 96 differing runs each
  differ by exactly one BLOCK, the definition's, which the whole read has and the window read does not (no block of the window read
  is missing from the whole), not by lost text: a window that holds the definition but not the comment's closer caps at the
  definition's label line, and the next window, which starts there, lacks the reference, so it draws no block for the definition;
  its text then joins the unit before and still shows. The fixture whose first line draws a block (`[^1]: note`) does the same in
  all 8 of its runs, before and after the cure: it is how a window treats any definition holding an opener it cannot close. In the whole read's own cut at 300 and 700 bytes a part starts at the label line, apart from the
  reference, and the definition's text does not show (56 runs, `para` 0 where the whole shows 1). That is the cut of any
  definition: a definition whose first line draws a block measures the same before and after the cure (in the whole read's cut at
  300 and 700 bytes its text is 0 against the whole's 1, and 1 in the window reads), so the cure makes these definitions behave as
  ordinary ones.

## Limits and carries, for the ledger

- `pwa/src/docs/range/mdParts.ts`, `foldBlockWindow`'s comment, still calls the indented start "the known leak the header records";
  once the call site lands it is history. That file is outside this wave's files, so the comment is left, for a later wave.
- A library behaviour outside the ticket, measured: in `[^1]:`, `    [^2]: x`, a blank line, `    para`, the outer definition draws
  nothing (its item holds only the back link) and `para` comes out as a top-level paragraph whose mark starts at its indented line,
  so a part that starts there reads it as code. No hidden text is involved; it is recorded, not changed.
- Reviews: one Sonnet pre-commit review of the diff (high effort requested). Its one important finding (the label inside a
  comment) and its two unpinned guards are fixed above; it reported the comment's reference to "the ticket's note" (now a path) and
  no public-repo hygiene hit. A label-like line inside another multi-line block that draws no mark and holds no comment opener is
  not refused; that shape was not measured, and it is named here as the rule's limit.
- The first draft of the `renderTree.ts` change was written by the implementer through a script heredoc, against the brief's
  file-tools rule; every later change went through the Edit tool, and the file was read whole and reviewed after. Recorded as a
  process slip.

## Carried over and published (run 4429, wave 74)

Everything above is run 4356's record, its measurements as that worker took them. Run 4356 finished the fix and left it
unpublished: two local commits and, uncommitted, the caller edit and this note's newer text. Run 4429 carried it over without
changing the fix: a `git merge` of run 4356's branch (tip `ec6449336432d935c5272b24fb85a6ceabdf9453`) into `main` at
`1d089beb23`, then the caller edit and the note's newer text as a second commit, then this section. No other code changed.

**What the three numbers belong to.** The 188 passed and 4 failed is the six-file batch above, counted across the run, not a single
file: the 4 failures were `docs-md-parts-comments` cases, before the caller passed the source, and the render-job file never
finished in that batch. The first 50 of 50 is `docs-md-parts-comments` alone with the source linked in by a temporary mock, a
probe only. The last 50 of 50 is the same file on the production path, after the caller edit. The 188 is therefore the larger
one, and it spans five files (`docs-md-parts-comments` 50, `docs-md-parts-blocks` 45, `docs-md-parts` 47, `render-tree` 28,
`print-tree` 18); run 4429 ran each of them again today, below.

**Run 4429's own checks**, on the merge plus the caller edit (the committed tree whose commit carries this note's newer text,
before this section was added). Each ran in `pwa/` through `ccrc test --local --` in the foreground, one file a run, Vitest with
two workers, the slice's memory pressure read before each run (near zero each time). Installs: `npm ci` from the lockfiles in
`ui/`, then in `pwa/`.

| Command after the wrapper's `--` | Exit | Result |
|---|---:|---|
| `./node_modules/.bin/tsc --noEmit -p tsconfig.json` | 0 | No diagnostics |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/reader-render-job.test.ts` | 0 | 14 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts-comments.test.ts` | 0 | 50 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/render-tree.test.ts` | 0 | 28 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/print-tree.test.ts` | 0 | 18 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts-blocks.test.ts` | 0 | 45 passed |
| `./node_modules/.bin/vitest run --maxWorkers=2 test/docs-md-parts.test.ts` | 0 | 47 passed |

The five files of the 188 give 188 of 188 today, and with the render-job file 202 of 202.

**The reversal.** The guarded backward scan was taken out with the Edit tool (`renderedBlocks` kept each footnote block's first
drawn line instead of calling `noteStart`). `docs-md-parts-comments` then exited 1, 2 failed and 48 passed: the two footnote
cases, "a named definition whose first line draws no block, …" and "adjacent definitions, the window bound …". `render-tree`
exited 1, 16 failed and 12 passed, every failure inside the footnote block of cases ("a footnote definition's block starts at its
label line"). The scan was put back, `git diff` on `renderTree.ts` was empty, and both files ran green again: 50 of 50 and 28 of 28.

**The browser suite**, all 146 files under `pwa/browser/`, with the Chrome the session's environment names (`CCRC_CHROME`), no
browser installed: `./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 --shard=<k>/12` for k = 1 to
12, each a heavy local run. Nine shards were green. Three shards each had one red file, and in each of those three runs the wrapper
reported that the slice's memory cap killed a process (other sessions' tests shared the slice). A run killed for memory is neither
a pass nor a failure, so each red file was run again alone, under the same command with its path in place of the shard:

| File | In its shard | Alone |
|---|---|---|
| `browser/chat-foot.browser.test.ts` | 2 failed, run with OOM kills | 22 passed |
| `browser/docs-review.browser.test.ts` | 1 failed, run with OOM kills | 12 passed |
| `browser/frame-cost.browser.test.ts` | 1 failed, run with OOM kills | 19 passed, 1 expected fail, 42 skipped |

Across the twelve shards: 146 files, 5 226 tests passed, 4 failed in the three files above, 2 expected fails, 90 skipped; with the
three files' runs alone, every browser file is green. None of the three reads the footnote code. An earlier shard of a six-way split
(23 files, 1 366 passed, 18 skipped, exit 0) is not counted, because its file set could not be listed afterwards.

No full server or app hermetic suite ran. The lattice observation above (START against END) is run 4356's measurement in its
scoped fixtures, reported as measured, not as a general conclusion.
