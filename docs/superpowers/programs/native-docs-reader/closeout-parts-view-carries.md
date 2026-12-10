# Closeout E: the parts view and tracker links (wave 117, run 5485)

Ticket `close-e4-parts-view-carries`: three carries of the Docs reader's parts view and its tracker links, each read again
against `main` at 470d585bd1 before any change. The code on `main` was the reference, and the library's own render of the whole
document was the judge of what a part may show.

| Point | Ticket | Does the finding still hold on `main`? | Outcome |
|---|---|---|---|
| 1 | `x2-fu-comment-paragraph-shapes` | On the block cutter, no: wave 64's conservative rule keeps every paragraph-drawn comment whole. In the unread tail, yes, and wider than the ticket said. | Block cutter: **already true**, pinned. Unread tail: **fixed** (D-9500), with fix round 1's fences, walked openers and label lines. |
| 2 | `x2-fu-footnote-nested-definition-leak` | Yes: 17 of the 18 nested cases (17 shapes and CRLF) showed hidden text. | **Fixed** for a detached paragraph, list, quote, heading or fence (fix round 1: a list or quote of two or more items too). **Open**, older than this wave: a comment opened on the label line itself, and a nested definition in a quote, ticket `x2-fu-footnote-comment-doubt-and-quote-leaks`. Both scan floors are pinned on the production path. |
| 3 | `x2-fu-tracker-links-residuals` | Yes: Save accepted a template the frame can never draw. Review 4300 A3 also still held. | **Fixed** for what the template itself decides (settings check, ring guard), plus a real-browser case. A capture's own content is still decided per link only: ticket `x2-fu-tracker-template-pattern-probe`. |

## Point 1: a comment the library draws inside a paragraph

**What was measured on `main`.** The shapes were a closer with text after it, text before the opener, `<!-->` and `<!--->`
after text, an opener indented four columns or by a tab under a paragraph, a lazy opener, a setext heading, lines indented as
code, two comments in one paragraph, a comment longer than a window, and a closer followed by each of eight white-space
characters that the library's strip and the cutter weigh differently. There were 31 shapes, read at the whole window and at
windows of 256, 1 024, 2 048 and 3 000 bytes, each cut at 200, 400, 700 and 2 000 bytes. On the block cutter, no part showed
hidden text: wave 64's rule (`holdsOpener`, `p1OrWhole` in `pwa/src/docs/range/mdParts.ts`) keeps such a paragraph whole. That
part of the ticket was **already true**. A new case pins it across the windows: the describe "a top-level comment the library
draws inside a paragraph (wave 117, …)" in `pwa/test/docs-md-parts-comments.test.ts`, with 21 shapes and CRLF and lone-CR line
ends.

**The leak that remained: the unread tail.** A paragraph larger than the blocks window (2 MiB) ends the blocks read where it
starts. The rest of the text, the unread tail, was the line cutter's (P1), and P1 cut a comment there at its line ends. Measured
on `main`: a 2 340 055-byte document whose paragraph holds 180 000 hidden lines showed every one of them across five parts at the
gate. A block comment in the same place showed none, because the blocks read stops there (wave 64's `commentAt`).

**The coordinator's ruling (2026-12-08): option A.** Keep the paragraph whole to its end and give it the gate's own question.
Before fixing the rule's reach, one more measurement was asked for: comments that lie wholly in the tail, after the first
one. With a 2.3 MB first paragraph, the line cutter showed hidden text for:

- a second oversized paragraph comment: 52 428 and 7 572 lines in two parts;
- an oversized block comment with blank lines inside: 29 217 and 30 783;
- a comment in a list item, blank lines inside: 24 721 and 35 279;
- filler, then a block comment: 515 and 29 485.

A small comment that fit in one part showed none, by chance. So the rule applies to **every comment of the tail**, a block's as
well as a paragraph's, not only the first paragraph.

**The cure.** The new code is `BlockCutter.tailParts` and `BlockCutter.tailSpans` in `pwa/src/docs/range/mdParts.ts`. The tail is
P1's between its comments. Each comment opener of the tail (read from the text, in code or not, as the conservative rule reads one)
is kept whole with its context, in a stretch:

- **Where it starts:** the latest line, at or before the opener's line, where a part reads the text as the whole does. That is
  the tail's start, or a line outside every fenced block that starts in column 0 after a blank line, and is neither dashes, a
  definition-list line nor a footnote definition's label line (`[^`). A column-0 line after a blank line is never inside a list
  item, a footnote definition or a paragraph. The fence state is the line cutter's own (`stateAfter`): backtick and tilde fences,
  at the top level or in a container.
- **Where it ends:** at the first blank line outside every fenced block after the line that holds its last closer: the first `-->`
  starting after an opener, where an opener after a closer, on any line the stretch walks, gets its own closer. With no closer, it
  runs to the tail's end.
- **Overlaps:** an opener with no such line since the last stretch ended joins that stretch.

The fence state is read from every line, inside a comment too. Where a comment holds a line that opens a fence, the walk may
read a fence the library does not; the stretch then runs on until that fence closes and a blank line follows. That costs size,
never a shorter stretch.

A stretch larger than a part is one part, whole. It gets the gate's question, past a window if it is larger than one, and this
is the amendment to wave 64's bound that D-9500 records. A tail with no opener is cut byte for byte as before. The same cut
covers a whole text the blocks never read (tailFrom 0) and a tail that starts at dashes.

**The scan's bound.** It is one forward pass. Each line of the tail is read once by the walk and its fence state, and the
opener and closer searches only move forward, so the scan is linear in the tail. A tail with no opener costs one search. Two
probe cases, "the tail's scan costs linear work" and "the walk stays linear with fences and openers on walked lines", hold the
whole cut at or under 24 times the text's length. That is the bound the gap scan's case holds. Measured after fix round 1, the
work over the text's length was:

| Shape (20 000 of each) | Ratio |
|---|---|
| small comments | 5.58 |
| openers, one closer far away | 5.86 |
| openers, no closer | 5.75 |
| indented openers, each after a blank line | 5.53 |
| fences, each after a comment | 5.63 |
| comments, each opened on a walked line | 5.30 |
| unclosed fences after one opener | 8.60 |

**Red first** (the new tail case, measured before the cure): `text after the closer, parts of 524288: no part shows hidden text
(per part: 0,40329,40329,40329,40329,8684): expected 170000 to be +0`. The case then covers ten shapes at the gate and at
100 000 bytes: text after the closer, text before the opener, at the text's start, a tail that starts at dashes, a later
paragraph comment, a later block comment with blank lines, a later comment in a nested list item, a later opener indented four
columns, a later small comment, and a second comment with no line to start at since the first. Each case checks that no part
shows hidden text, and that the visible words show as often as in the whole.

**Cases turned over, each with its history in a comment.** Four cases pinned "the tail is the line cutter's":

- the largest part kept whole is a blocks window;
- text before the first block, and the same text as the tail;
- the tail after a closed top-level comment (its closer-with-text, `<!-->` and long-closer-line arms);
- one byte past the closer line's fit.

The dashes case's byte-for-byte equality with `main` (review 4221 F2) now holds for a text with no opener only, because its
fixture's tail holds one. `coverByRule` lets a whole part start with the blank line that keeps it off front matter.

**Mutation rows** (Edit tool, the comments file run alone, restored with its sha256 equal to 968f3366f9e0…):

| Row | Mutation | Result |
|---|---|---|
| M117-4 | `tailParts` answers P1 for the whole tail | The cut `main` makes; red as measured first. |
| M117-5 | The start rule admits an indented line | 1 failed: `a later comment in a nested list item, parts of 524288 … (per part: 0,0,0,30000,0)`. |
| M117-6 | An opener with no line to start at opens its own stretch | 1 failed: `a second comment with no line to start at since the first, parts of 524288 … (0,0,0,30000,0)`. |

That shape was added after M117-6 first stayed green: the second comment was small enough to be packed with the stretch before it.

**Fix round 1 (review 5524, the coordinator's call 4443).** The first cure read text where the parse decides, and the review
measured four shapes that still showed or lost text:

- **F1**, a regression of this wave: a stretch could start at a column-0 line inside a fenced block. Its part then read the
  fence's closing line as an opener, and a hidden comment after it as code.
- **F5**, a regression of this wave: a stretch could end at a blank line inside a fenced block. The line cutter's parts after it
  started inside the fence, so code and text were swapped.
- **F2**: after a closer, an opener on a walked line was never searched. A block comment that starts there and holds a blank line
  was cut by the line cutter.
- **F11**: a stretch that started at a footnote definition's label line parted the definition from its reference, and the library
  dropped its text.

The walk now carries the line cutter's fence state, refuses label lines, and searches every opener after a closer (the bullets
above). A new describe, "the unread tail reads fences, walked openers and footnote labels as the library does (wave 117, review
5524)", reads each shape at two tail starts (synthetic blocks after `para`, and offset 0, the incremental cutter's `finish`) and
six part sizes from 120 to 400 bytes, against the library's render of the whole.

Red first, before the fix, 4 of the 5 new cases failed:

- F1: `` ``` "\n", tail from 6, parts of 120: no part shows "SECRETW" (per part: 0,0,0,0,1,0,0): expected 1 to be +0 ``.
- F5: `` ``` "\n", tail from 6, parts of 120: "CODEW" stands in code as often as in the whole: expected +0 to be 20 ``.
- F2: `the report's shape, tail from 6, parts of 120: no part shows "SECRETW" (per part: 0,0,0,9,9,9,3,0): expected 30 to be +0`.
- F11 failed once its definition was larger than every part size (a smaller one was packed beside its reference):
  `a comment opened on the label line, tail from 6, parts of 120: "VISW" shows as often as in the whole: expected +0 to be 40`.

The linear-work case passed before and after. One F2 shape was replaced after the fix: an opener after a closer on the same line
of a paragraph is not hidden by the whole render, so it proved nothing. Its replacement, a block comment on the line after
another's closer, has the report shape's cause. Red is shown by the M117-9 row and the M117-4 row below, which stop at the
report's shape, the first in the list.

After the fix, the file passed 61 of 61. Its coverage helper now lets a whole part begin with a blank line only at the one offset
its caller names, a tail that starts at dashes (F14), and the `<!-->` and long-closer-line cuts are pinned exactly (F6): `f` cuts
into parts of 14, 192, 192 and 106 bytes, with none above the size, and `g` into the intro, the comment to its closer line
(the one part above the size), and the rest.

**Mutation rows, re-run after fix round 1** (Edit tool, the comments file run alone, restored to sha256 a76f902aa277… of the fixed
code; the comments of the code were edited after, nothing else):

| Row | Mutation | Result |
|---|---|---|
| M117-4 | `tailParts` answers P1 for the whole tail | 3 failed: the unread tail (`text after the closer, parts of 524288 … (0,40329,40329,40329,40329,8684)`), F2 (`(0,0,9,9,9,3,0)`) and F11 (`expected 33 to be 40`). F1 and F5 pass: the line cutter draws them as the whole does, which is why they were regressions. |
| M117-5 | The start rule admits an indented line | 1 failed: `a later comment in a nested list item, parts of 524288 … (0,0,0,30000,0)`. |
| M117-6 | An opener with no line to start at opens its own stretch | 1 failed: `a second comment with no line to start at since the first, parts of 524288 … (0,0,0,30000,0)`. |
| M117-7 | The start rule ignores the fence state | 1 failed: F1, `(per part: 0,0,0,0,1,0,0)`. |
| M117-8 | The end rule ignores the fence state | 1 failed: F5, `"CODEW" stands in code as often as in the whole: expected +0 to be 20`. |
| M117-9 | Openers on walked lines are not searched (the next one from the stretch's end, as before) | 1 failed: F2, `(per part: 0,0,0,9,9,9,3,0)`. |
| M117-10 | A label line may start a stretch | 1 failed: F11, `expected +0 to be 40`. |

## Point 2: a block the library draws out of a footnote definition

**The cause.** In `[^1]:`, then `    [^2]: x`, a blank line and `    para`, the nested definition ends the outer one's item, which then
holds only its back link. The library's footnote rule draws `para` as a top-level paragraph whose mark starts on its indented line,
while the lines after it are still read as the definition's. A part cut there read `para`, and a comment opened after it, as code.
Measured on `main`, 17 of the 18 cases (17 shapes and CRLF) showed all 40 hidden lines of the comment after it, at the whole
window. The shapes were the review's, text on the label line, both definitions named, no reference, a list, a quote, a heading,
a fence, tabs, the opener right after the paragraph, two paragraphs, three levels, a label indented two spaces, a closed comment
on the label line, after another definition, and two such definitions, with CRLF. Only the shape in a list item was clean. With
the cure, none of the 18 shows hidden text. The list and the quote there have one item each; for two or more, see fix round 1
below.

**Fix round 1 (review 5524 F3, F10).** The first cure moved only a detached block's start. A detached list or quote of two or more
items kept its items, whose starts are indented lines, and the cutter cut between them. A part that began on a later item read
it, and the comment after it, as code. Measured by the review on `main` and on the first cure alike, three indented items of 30
characters and a comment after them showed it at part sizes 30 to 130. Now a detached block drops its items (`renderedBlocks`),
so it is cut as one unit, and one that holds an opener is kept whole, at the cost of size. A list that is not detached keeps
its items. The lattice gained five shapes, a list of two items, a list of three, a loose list, and a quote of two and of three.
Red first: `a list of two items, window 2097152, parts of 400: no part shows hidden text (per part: 0,0,0,40,0,0): expected 40
to be +0`. `render-tree` failed its new case too, the items still carried. The floor given to `detachedStart`, which no case held,
is now pinned on the render tree and on the production path, by a block that joins the block before it only by its floor: a lazy
line stops its scan (`render job: blocks: a detached block that finds no label line joins the block before it, by the floor, on
the real render`). It passed before the fix: it is a pin. M117-12 below shows it red without the floor.

Two shapes in the same area are older than this wave and stay open (F4, ticket `x2-fu-footnote-comment-doubt-and-quote-leaks`).
One is a comment opened on the definition's label line itself, whose doubt keeps the drawn line as the block's start; a
render-tree case pins that start. The other is a nested definition in a quote with a reference. Both are under "Measured after
fix round 1" below.

**The cure.** It is `detachedStart` in `pwa/src/lib/renderTree.ts`. A block that is not a footnote note, not code, and whose
first line is indented four columns or more, in a source that has footnotes, starts at its definition's label line (the note's
own scan, `noteStart`, within the same floor). When the block before it holds the label line, it joins that block. A source with
no `[^` is read as before, with no line pass.

**Red first:**

- The parts lattice (describe "a block the library draws out of a footnote definition (wave 117, …)", 17 shapes and CRLF, at four
  windows and four part sizes) failed 2 of 2 on `main`: `the review's shape, window 2097152, parts of 400: no part shows hidden
  text (per part: 0,0,40,0,0): expected 40 to be +0`.
- `pwa/test/render-tree.test.ts` failed 3 cases on `main`, for example `"    - a": expected [ +0, 5, 7 ] to deeply equal
  [ +0, 2, 7 ]`.
- The case that pinned `[5, 6]` as "nothing to move" is turned over, with its history.

**The floor, pinned on the production path** (review 4438 F5). The case `render job: blocks: the footnote start scan stops at
another block's mark, on the real render` in `pwa/test/reader-render-job.test.ts` asks the render job itself, which is what
`readerRenderJob.ts`'s blocks answer runs. It passes on `main` too: it is a pin, not a fix.

**Mutation rows** (restored with sha256 760515fd48…):

| Row | Mutation | Result |
|---|---|---|
| M117-1 | The note scan's floor set to 0 | `reader-render-job`: 1 failed of 24, `expected [ [ +0, 1 ], [ 2, 6 ] ] to deeply equal [ [ +0, 1 ], [ 2, 4 ], [ 4, 6 ] ]`. |
| M117-2 | `detachedStart` never joins the block before it | `render-tree`: 1 failed of 34. The parts lattice: `both definitions named, window 2097152, parts of 400 … (0,0,40,0,0)`. |
| M117-3 | Detached blocks not moved | `render-tree`: 3 failed of 34. The parts lattice: 2 failed. |

Re-run after fix round 1 (restored to sha256 7700ea42cf86… of the fixed code):

| Row | Mutation | Result |
|---|---|---|
| M117-1 | The note scan's floor set to 0 | `reader-render-job`: 1 failed of 25, the same assertion. |
| M117-2 | `detachedStart` never joins the block before it | `render-tree`: 2 failed of 36 (the join and the floor case). The parts lattice: `both definitions named, window 2097152, parts of 400 … (0,0,40,0,0)`. |
| M117-3 | Detached blocks not moved | `render-tree`: 5 failed of 36. The parts lattice: 2 failed (`the review's shape … (0,0,40,0,0)` and CRLF). |
| M117-11 | A detached block keeps its items | `render-tree`: 1 failed of 36. The parts lattice: `a list of two items, window 2097152, parts of 400 … (0,0,0,40,0,0)`. |
| M117-12 | The floor given to `detachedStart` set to 0 | `render-tree`: 1 failed of 36, `expected [ [ +0, 1, 'other' ], …(2) ] to deeply equal [ [ +0, 7, 'other' ], …(1) ]`. `reader-render-job`: 1 failed of 25, `expected [ [ +0, 1 ], [ 6, 7 ], [ 9, 10 ] ] to deeply equal [ [ +0, 7 ], [ 9, 10 ] ]`. |

**Measured after fix round 1, the report's shapes by shape.** Each was read against the library's render of the whole and then
cut. The tail shapes were read at both tail starts (after `para`, and offset 0) at 120, 200, 300 and 400 bytes, F11 at 60, 120
and 200. The footnote shapes were read through the library's blocks.

| Shape | Whole | Parts |
|---|---|---|
| F1, a stretch that would start in a backtick fence (LF) | hides `SECRETW` | 0 at every size and start |
| F1, the same in a tilde fence with CRLF | hides it | 0 |
| F2, `x <!-- a -->` then a block comment `<!-- b` with a blank line | hides it | 0 |
| F2, a fence, a paragraph comment, a fence and a block comment | hides it | 0 |
| F5, `CODEW` in code / `TEXTW` in code | 20 / 0 | 20 / 0 at every size and start |
| F11, a comment opened on the label line | shows `VISW` 6 times | 6 |
| F3, three detached list items, the comment after them | hides `SECRET` | 0 at 30, 45, 60, 80, 100 and 130 bytes |
| F3, a detached quote of three | hides it | 0 at the same sizes |
| F3, a detached loose list of three | hides it | 0 at the same sizes |
| F4, a comment opened on the label line (open) | hides it | 1 at 20, 30, 40 and 60 bytes; 0 at 80 and 120 |
| F4, a nested definition in a quote (open) | hides it | 1 at 25, 30, 35, 40 and 60 bytes; 0 at 120 |

## Point 3: tracker links

**Settings validation, aligned.** The settings checker accepted a template the frame can never draw: white space, a user name
before the host, a backslash or `%5c`, or a hidden or control character. Every link such a rule made was one the tracker job
drops (`isTrackerHref`), so the operator saw no link and no reason. Now `checkTrackerRule` (`shared/docsTrackerRule.ts`) runs the
frame's own href check over the template, with each placeholder filled with a letter, and answers `template-href`.

That one checker is what Save asks (`parseDocsSettingsPut`) and what the tracker job asks before it runs a rule (`readyRule`), so
the two sides agree on every rule: what Save refuses, the job never runs. Settings shows its own sentence for it. The masker's
notice is now refused before the rules are checked, so a masked template still reads `settings-masked` rather than the new reason.

**What one fill cannot decide** (review 5524 F7). The check fills each placeholder with one letter, so it decides what the
template itself does to every link, not what a real capture puts there. A rule that passes it can still fill links the frame's
per-link check drops, so the operator sees no link for those values. The review measured four such templates:

- `https://t.example/a%5{0}` with the pattern `c[0-9]+`: the link `…/a%5c12` holds an encoded backslash;
- `https://t.example/%{0}` with `5c[0-9]+`: the same;
- `https://t.example/{0}` with `[A-Z]+\\[0-9]+`: the capture's backslash, encoded `%5C`;
- a template of 600 placeholders with a long value: the link passes the href's length bound.

Main accepted these and more, so this is not worse than before. No link leaves the frame's rules in any of them. A check that
reads the pattern is ticket `x2-fu-tracker-template-pattern-probe`. The code comment and the case's name say the same.

Red first, 12 of 188 in the server's two tracker files: 10 checker cases and 2 route cases. The masked-notice case then failed
1 until the notice check moved ahead of the rule check. A case holds that every template the checker accepts fills links the
frame draws. The Settings case, which says every checker reason in a sentence of its own, fails 1 of 6 when the new sentence is
removed.

**Real-frame use.** `pwa/browser/reader-tracker-links.browser.test.ts`, written by a Sonnet implementer (high effort) and read
whole before the commit, checks two things:

- a rule's link is drawn inside the real reader frame, in Chrome, over the production build;
- a stored rule whose template the frame cannot draw draws no link, and the document still renders.

The cases match an anchor in the frame's own document by its address (any `a` whose href names the tracker's host; the fixture
has no other), not by its class or its place in the byline (review 5524 F13). The control holds by the frame's own per-link check
alone: it would pass without the Save-side refusal, and the positive case passes on `main` too (F12). So the file shows what the
ticket asked, that the link is drawn inside the real frame and an undrawable one is not, and the server's tracker cases show
that Save refuses such a template. The measured counts are under "Hand-off checks".

**Review 4300 A3.** The ring guard (`server/test/single-definition/docs-ring.test.ts`) now also sees a dynamic `import()` of the
rule core that names either runner: by destructuring, by a member, or in a `then`. There are control spellings for each, and
for what it must not see. Its control failed first: `expected [] to deeply equal [ 'planted.ts' ]`. A name built at run time is
still not seen, and the guard's header says so.

## Residuals, recorded

- P1's own paths are unchanged: the console with no render job, and the whole-text fallback of a cutter that throws.
- In the unread tail, the rule reads openers and closers from the text, and fences as the line cutter does, not from the parse.
  An opener the library shows (in code, or unclosed in a paragraph) is still kept whole, and with no closer the rest of the tail
  is one part. `<!-->` in the tail is read as an opener up to the next `-->`. A fence the walk reads inside a comment keeps the
  stretch open until it closes. These cost size. Every shape measured here, the review's included, shows no hidden text after
  fix round 1; a construct the line cutter's fence state does not model is not measured.
- A block drawn out of a definition whose label line no scan finds within its floor, and with no block before it, keeps its
  start. No such shape was measured.
- Two footnote shapes still show hidden text at small part sizes, older than this wave: a comment opened on a definition's
  label line, and a nested definition in a quote with a reference (the table above; ticket
  `x2-fu-footnote-comment-doubt-and-quote-leaks`).
- A tracker rule's capture can still make a link the frame drops, for the four templates above (ticket
  `x2-fu-tracker-template-pattern-probe`).
- Lone CR line ends: the line cutter cuts mid-line there, so a visible word reads 19 of 20 times in each such shape the review
  tried. That is older line-cutter behaviour, outside this wave.

## Deviations

- **D-9500** is defined in the parity plan, after the last entry of its "Deviations found" (the plan is held by wave 118's claim;
  the line was sent to that worker as a diff first), together with the dated clause in the parity design's §4.3. Fix round 1 made
  its sentence on where a stretch starts and ends untrue, so the entry carries one dated addition (2026-12-09) after it; the
  plan's holder said yes to that diff first. The design's clause stays true as written: it says a comment is kept whole with what
  holds it, not how the stretch is found.
- One number was used.

## For the ledger

- `x2-fu-footnote-item-block-start.md`, "Limits and carries", says of the nested-definition shape: "No hidden text is involved".
  That is wrong. A comment opened after the detached paragraph is hidden by the whole render and was shown by a part that
  started on the indented line (point 2 above). The note is merged, so it is not edited here.
- The parity plan's class 10 notes and wave 64's Results say the unread tail is P1's. Since wave 117, the tail's comments are
  kept whole (D-9500).
- Two tickets from fix round 1, by the coordinator's call 4443: `x2-fu-footnote-comment-doubt-and-quote-leaks` (review 5524 F4,
  both shapes, no code changed here) and `x2-fu-tracker-template-pattern-probe` (review 5524 F7's check of the pattern).

## Hand-off checks

Each file was run alone through the fleet test wrapper, two workers, in the foreground. The box was under heavy load the
whole time, with load averages between 6 and 60. A file that missed was run again alone, and then run on a clean checkout of
`main`.

| File | Result on this branch | On `main` |
|---|---|---|
| `pwa/test/render-tree.test.ts` | 34 passed | not needed |
| `pwa/test/reader-render-job.test.ts` | 24 passed | not needed |
| `pwa/test/docs-md-parts-comments.test.ts` | 56 passed | not needed |
| `pwa/test/docs-md-parts.test.ts` | 47 passed | not needed |
| `pwa/test/docs-md-parts-fuzz.test.ts` | 2 passed | not needed |
| `pwa/test/docs-md-parts-blocks.test.ts` | 44 of 45. `linear work on a long text` timed out. | The same case timed out: 44 of 45. |
| `pwa/test/reader-part-changes.test.ts` | 36 of 37. `a 64 MiB pair is aligned …` timed out at 5 s. | The same case timed out: 36 of 37. |
| `pwa/test/docs-settings.test.tsx` | 6 passed | not needed |
| `pwa/test/reader-tracker.test.ts` | 52 passed | not needed |
| `server/test/docs-tracker.test.ts` | 147 passed | not needed |
| `server/test/docs-settings-routes.test.ts` | 41 passed | not needed |
| `server/test/single-definition/docs-ring.test.ts` | 88 of 89. The export census timed out at 20 s. | The same case timed out. |
| `pwa/browser/reader-tracker-links.browser.test.ts` | 2 passed, under the browser config as it is. | new |
| `pwa/browser/reader-frame.browser.test.ts` | 59 of 61 on the second run (55 of 61 on the first, at a higher load). The two misses are `refined` and `instrument: the worst case renders inside the watchdog`. | The same two cases failed the same way: `expected 'fallback' to be 'ready'`. |

**The two reader-frame misses.** That worst-case document holds no `[^`, so the render tree's new pass never runs for it. It is
exactly the gate's size, so it is one part, and the tail cut never runs for it either. The browser config's own build timed out
under this load, so the reader-frame runs served one production build made beforehand by the same builder. `main`'s run served
its own build, made the same way, and failed the same two cases with the same answer.

**Mutation of the new browser case.** With `isTrackerHref` answering false, the case that expects a link failed: the frame
waited 90 s and drew no anchor. The control stayed green: 1 failed and 1 passed of 2.

**Guards:**

- Passed on this branch:
  - The ledger guard, with its layout arm.
  - `public-text`, `ownership`, `dtbd`, `citations` and `deviation-refs`, all passed.
  - `browser-dist` 21, `delegation-words` 18 and `hibernate-census` 13, all passed.
  - No two tracked paths differ only in case.
  - The pwa compile check exited 0.
- Timed out on this branch and on `main` alike:
  - `anchors`, 1 case at 20 s.
  - `growth-caps`, 1 case.
  - `growth-check`, 2 or 3 cases at 20 s.

  Their other cases passed. No growth-capped file is touched here.
- `topology-clean` timed out at 60 s in its first run and was killed in its second. It has no local verdict; CI's run is the
  arbiter.

**Fix round 1 checks** (2026-12-09, at the round's tip, each file alone through the fleet test wrapper, two workers, in the
foreground, load averages between 6 and 21):

| File | Result |
|---|---|
| `pwa/test/docs-md-parts-comments.test.ts` | 61 passed (56 before the round, and 5 new) |
| `pwa/test/render-tree.test.ts` | 36 passed (2 new) |
| `pwa/test/reader-render-job.test.ts` | 25 passed (1 new) |
| `pwa/test/docs-md-parts.test.ts` | 47 passed |
| `pwa/test/docs-md-parts-fuzz.test.ts` | 2 passed |
| `pwa/test/docs-md-parts-blocks.test.ts` | 45 passed (`linear work on a long text` passed this time) |
| `pwa/test/docs-settings.test.tsx` | 6 passed |
| `server/test/docs-tracker.test.ts` | 147 passed |
| `server/test/docs-settings-routes.test.ts` | 41 passed |
| `server/test/single-definition/docs-ring.test.ts` | 88 of 89 in two runs: the export census timed out at 20 s, as it did on `main` in the first round's run. This round changes nothing it reads but a code comment. |
| `pwa/browser/reader-tracker-links.browser.test.ts` | 2 passed, once, under the browser config as it is (its own build). |
| The pwa compile check | exit 0, on its second run. The first was killed by the test slice's shared memory cap. |
| Guards: `public-text`, `ownership`, `dtbd`, `citations`, `deviation-refs`, `anchors` | 20, 15, 1, 4, 35 and 9 passed (`anchors` passed this time). |

## What a person sees

- A very large Markdown document, with a paragraph over 2 MiB that hides a comment, no longer shows the hidden comment in the
  parts view. Where five rendered parts used to show it, one part now asks the size question ("Format anyway" or "Show as text").
  Hidden comments later in such a document stay hidden in the same way.
- A footnote written inside another footnote no longer lets a comment after it show in the parts view, whether what follows the
  inner footnote is a paragraph, a list or a quote. Two rarer footnote shapes still can, at small part sizes (a comment opened on
  the footnote's own first line, and a nested footnote inside a quote); they are ticketed.
- In such a very large document, a fenced code block or a footnote near a hidden comment no longer swaps code and text, shows the
  comment as code, or drops the footnote's text in the parts view.
- In Docs settings, a tracker link template that could never become a link (for example one with a space or a user name before
  the host) is refused at Save, with a sentence that says why, instead of being saved and silently drawing no links.
