# closeout-print-bounds: print within a memory bound (wave 118, run 5486)

The task note for wave 118 of the native Docs reader programme, closeout E, ticket `close-e5-print-bounds`, for the coordinator to fold
into the ledger. It takes three print follow-ups: `x2-fu-print-bounded-sequence` (print every part above the ceiling, one part a
print, within the memory gate), `x2-fu-print-plain-budget` (bound the print of a very large plain text) and
`x2-fu-plain-view-print-comments` (Print from the plain view prints, in parts the line cutter made, text the whole render hides).
Read at `main` `470d585bd1`; the parity plan is the same at `7c5b94d84e` (#4559 merged). Two are fixed; the first is measured and
kept as `main` has it, because no approach passed its gate. One deviation number is used, D-9503. Review 5542 read the first round
and found point 3's rule unsound; fix round 1 replaced it (point 3 below) and corrected the words of points 1 and 2. Review 5555
read fix round 1 and found three line-cutter shapes that still leaked; fix round 2 closed one in the rule (the first part) and names
the other two as the line cutter's residuals, pinned by cases.

## The approach, written first

**Point 1.** The gate is X2 P5.5's (that note's "Still open", here in paraphrase: "frozen" and the place of "on the hosted runner"
are this note's words): seven real prints of the frozen 3.4 MiB fixture back to
back, no forced collection, pause or narrower accounting, every section once and in order, no part printed plain, every view emptied,
and the browser's summed resident peak under 4 096 MiB on the hosted runner. The hosted runner has read about 1.3 times this box's
figures (4 940 and 4 976 MiB there against 3 712 to 3 835 here, P5.5), so a change has to read about 3 150 MiB here to be worth a
hosted run. The plan was: rebuild the print cursor (each print holds the next part), measure where the memory goes on this box, and
look for a reduction a person's print would also get. If none reached the bar, stop there and report, never loosen the gate. That is
what happened: the coordinator ruled on one question on the way (below), the ruled runs did not reach the bar, and the cursor is not
shipped.

**Point 2.** Measure the whole print of plain-text files of several sizes; set a bound in characters of text beside the element
ceiling, from those figures; above it, print as above the element ceiling does, under its sentence.

**Point 3.** Never render, alone, a part that could show what the whole text's render hides because of a comment; print it as its
plain text. The cut itself belongs to the cutters (`pwa/src/docs/range/`), which this wave does not touch.

## The points

| Point | The finding | The code on `main` | Still holds? | Outcome |
|---|---|---|---|---|
| `x2-fu-print-bounded-sequence` | above the whole-print ceiling only the part on screen prints; printing every part, one a print, was withdrawn in P5.5 fix round 2 because its gate was red on the hosted runner | `printPlan.ts#withinCeiling` returns the part on screen under `printWords.ts#PRINT_TOO_LONG` | yes | **measured and kept**: no approach passed the gate (below); `main`'s behaviour stays |
| `x2-fu-print-plain-budget` (review 4301 F4) | the ceiling counts elements, and a text file prints as a few elements a part, so any text up to the range read's 64 MiB prints whole | `printPlan.ts#printElementCount` is the only measure | yes | **fixed**, `cd25942b19`, D-9503 |
| `x2-fu-plain-view-print-comments` | a part cut inside a comment, rendered alone, prints the commented text as prose | `printPlan.ts#printPlanFor` renders every prepared part of a `markdown-parts` source as it is | yes | **fixed**, `5efe0eaf30`, its rule replaced in fix round 1 |

## Point 1: measured and kept

### What was built and measured

The cursor was rebuilt, as part 4 of P5.5 had it, with two sentences in the print words ("this is part k of n"; "the next print is
part k of n"), its jsdom cases (67 of 67 green in `docs-print.test.tsx`; the cursor's move removed, the two cases that pin it red) and
the browser cases moved to it. All of it is withdrawn from this branch: none of it is in a commit.

### Where the memory goes (fleet box, Chromium 153)

| Arrangement, reader frame present unless said | Summed browser peak over seven prints | Note |
|---|---|---|
| the cursor, the gate case as on P5.5's branch (the helper's media switch, then `page.pdf()`) | 3 499 to 3 611 MiB | the reader frame's renderer grows from about 535 to 1 100 to 1 500 MiB, the main renderer from about 560 to 1 500 to 1 900 |
| the same, the reader iframe set `display: none` in screen media before the prints | 3 014 MiB | the frame's renderer stays at 536; a diagnosis only, since nothing in the product knows a print is coming before `beforeprint` |
| the same, a `content-visibility` print sheet | 3 351 MiB | |
| the same, the print render without code highlighting (53 687 elements a part become 35 015) | 3 581 MiB | no gain in one run; it would also change the printed page, so it was dropped |

Memory dumps of the main renderer: about 210 MiB of live Blink objects a mounted part view, the largest being layout fragments and
text-shaping results, and earlier views and their layout garbage not yet collected between back-to-back prints (the Blink heap
476 MiB after the first print, 1 219 MiB by the fifth). The view's elements are the document's own content, and the gate forbids
forcing or waiting for a collection.

### The question ruled on the way (the coordinator's call 4419)

The harness's print helper switches the page to print media before `page.pdf()`. While the print root is still empty, the console and
the reader frame are then laid out under print media, before `beforeprint` mounts the view and the print sheet hides them. A person's
print (Ctrl+P, or `page.pdf()` alone, which fires `beforeprint` first) never takes that step. P5.5's two red hosted runs were measured
with it. The coordinator ruled that the gate case may print with `page.pdf()` alone, on five conditions: only that case changes; the
case proves the reader frame started (not the load fallback), one `beforeprint` and one `afterprint` a print, and no console or frame
word in the first PDF; the accounting does not narrow; three local runs at or below about 3 150 MiB before any push; and this record.

### The ruled runs, side by side (2026-12-09, a build of the code to ship, the same fixture, the reader frame present)

| Print | Peak, MiB | Peak after each print, MiB | Each print, ms |
|---|---|---|---|
| `page.pdf()` alone | 3 463 | 2 448, 2 708, 3 125, 3 432, 3 432, 3 432, 3 463 | 5 674 to 6 986 |
| `page.pdf()` alone | 2 915 | 2 376, 2 483, 2 890, 2 912, 2 912, 2 912, 2 915 | 7 818 to 10 977 |
| the media switch, then `page.pdf()` | 3 212 | 2 553, 2 907, 2 907, 3 212, 3 212, 3 212, 3 212 | 15 030 to 22 598 |
| the media switch, then `page.pdf()` | 3 949 | 2 555, 3 363, 3 818, 3 818, 3 939, 3 939, 3 949 | 10 065 to 16 382 |

In all four every other assertion held: seven parts of 525, 501 (five) and 402 pages, every section once and in order, no part plain,
seven views added and seven removed, one `beforeprint` and one `afterprint` a print, no console chrome word (17 looked for) and no
frame word in the first PDF read whole. Ten more runs measured nothing, and the case refused each, as it should: six because the
reader frame fell back to the plain view (the rich view's formatting budget, on a box whose shared test memory other runs held), four
because a part's 10 s print wait ended the worker before every part was prepared. Before these, one `page.pdf()`-alone run passed
every assertion, the 4 096 MiB one included, but its figures were not kept (a passing case's console line is dropped, and the run's
line file was not yet set), and eight runs measured nothing for the same two reasons.

One `page.pdf()`-alone run read 3 463 MiB, above about 3 150. The condition is read as "every run counts": the cursor ships only
if the runs read at or below about 3 150 MiB, so one run above it fails the condition whatever later runs read, and point 1 ends
here. The two arrangements' spreads overlap (`page.pdf()` alone 2 915 to 3 463 MiB, mean 3 189; the media switch 3 212 to 3 949,
mean 3 581), so the media switch is not shown to be where the memory goes.

### Not measured

- Any run on the hosted runner: nothing was pushed for it.
- A third `page.pdf()`-alone run with the frame present: the box did not give one before the stop, and one more could not lower the
  3 463 already read.
- Firefox, Safari and the phones, as before.

## Point 2: fixed (`cd25942b19`, D-9503)

The whole print of a plain-text file, one print, a browser of its own, summed browser resident memory (fleet box, Chromium 153):

| Text | Parts | Peak, MiB | Above the open page, MiB | Print, s |
|---|---|---|---|---|
| 4 MiB | 3 | 2 111 | 952 | 19 |
| 16 MiB | 9 | 4 173 | 2 949 | 104 |
| 4 MiB, again, at the bound's run | 3 | 2 095 | 1 066 | 30 |
| 7.9 MiB (8 283 750 bytes), just under the bound | 4 | 2 834 | 1 646 | 72 |

Each run is an ASCII text file. Between the 4 and 16 MiB rows the peak rises about 166 MiB for each MiB of text ((2 949 - 952) / 12,
a slope, not a ratio: the rows' own peaks above the open page are, in table order, 238, 184, 266 and 208 MiB a MiB), so a whole print of the range
read's 64 MiB would need about 11.8 GiB (2 111 + 166.4 x 60 MiB). At the bound a whole print peaked at 2 834 MiB: about 1 GiB under
the element ceiling's own measured 3.8 GiB at 115 303 elements (D-9163), and, at the hosted runner's measured factor of about 1.3,
about 3 684 MiB against the 4 096 MiB gate. `printPlan.ts` gains `PRINT_WHOLE_MAX_CHARS`, 8 * 1 048 576 UTF-16 code units
(`String.length`, about 8 MiB for ASCII text), counted by `printCharCount` over every text node of a prepared tree and every plain
part, before anything mounts. A document in parts above it prints as one above the element ceiling does, under the same sentence;
nothing else changes.

Limits, named. Parts are cut by UTF-8 bytes and counted in code units, so multi-byte text passes with more bytes: a 2 MiB part of
3-byte characters is 2 097 150 bytes and 699 050 units, so 11 such parts and most of a twelfth, just under 24 MiB of file, print
whole (12 full parts do not: their "Part k of 12" lines, which the budget counts, take them 139 units over), and that cost is
unmeasured. Text of 2-byte or 4-byte characters passes with more bytes than ASCII text too, about 16 MiB. It loosens nothing against `main`, which
bounded a text file by nothing short of the 64 MiB read. The two bounds are checked separately: a part printed plain (not ready, or
marked for a comment) holds no element, so plain parts are bounded by the text budget alone, and a document near both bounds at once
(about 120 000 elements and 8 MiB of text) is unmeasured. These measurements cannot be re-run from the tree: no committed browser case
or lab prints a text file whole (`pwa/browser/` is untouched, as ruled).

The guard: five cases in `pwa/test/print-plain-budget.test.ts`. With the text term removed, 3 of 5 fail (the text file over the
budget, the case exactly at the budget, and the Markdown text whose parts print plain); with its `>` made `>=`, exactly 1 fails (the
case at the budget, which prints whole at exactly 8 * 1 048 576 units and holds to the part on screen one unit over).

## Point 3: fixed (`5efe0eaf30`, its rule replaced in fix round 1, its first-part exemption removed in fix round 2)

The plain view draws a comment as literal text, and the cutters can cut inside one. Print rendered each part alone through the
library, so a part could print commented text as formatted prose. `printPlan.ts#printPlanFor` prints every part the rule marks as
that part's plain text under `PRINT_PART_IN_COMMENT`, prepared or not.

**The first round's rule was unsound** (review 5542, F1 to F4). It read fences and comments with a state machine of its own and
marked only a part that began inside a comment, so: the part holding the opener was never marked (the wave's own 2.2 MiB fixture
printed "hidden line" in its part 1, and its test pinned that as correct); a false opener (`<!--` in inline code, a quote, indented
code, `<!-->`) turned into a false close at a `-->` inside a fence, hiding every later opener; fences the library ends or never opens
(under a list item, front matter) stayed open; and a lone carriage return was no line end. Its sentence and this note also said "a
part that begins inside a comment" of parts it marked for other reasons, and that the block cut's parts were never marked, which
was untrue (they reach the same source). This note said the decider answering "never inside" failed 10 of 17 cases; it failed 12 of
21 (10 of the 17 unit cases, the cutter case and the plan case).

**The rule now** (`printComments.ts#partsInComment`, L1) fails closed and reads no grammar: no fence block, no code, no list, no
quote, only `<!--`, `-->` and one lexical shape on a closer's line. Read in order as one text: an opener is pending until a closer that
starts after its four characters ends it; a cut is open when an opener is pending there and a closer that may end it comes later,
and both parts beside it are marked; a part that holds an opener with a closer after it is marked too, the first part included; and
a `-->` after a run of three backticks or tildes on its line ends nothing. The library hides a comment from its opener up to the
first `-->` after it at the latest (`blockComment` and `safeInlineHtml`), so no hidden span crosses an unmarked cut, and every other
span lies in a marked part. The invariant: no part the plan leaves unmarked shows, rendered alone, text of a comment the whole render
hides. It holds through the block cutter in everything measured (review 5555 ran about 74 000 generated texts through it and found
no leak), and through the line cutter except the two residuals below ("Residuals of the line cutter's added lines"). Beside them,
one that is not a comment and not this rule's (below, "Not a comment").

**Fix round 2: the first part** (review 5555 F3). Round 1 left the first part unmarked when a comment closed inside it, because it
starts where the whole text does. It can end differently: a cut that takes one backtick of a run (`` `a <!-- c --> b ``` `` cut after
its first backtick of three) or a line-end cut inside a paragraph (`` a [`<!-- c -->` `` then `` b ``` ``) leaves a first part that,
alone, is a code span around the comment, which the whole text's render hides. The clause now starts at the first part (the
coordinator's ruling, call 4497). The two shapes are cases, cut by the real line cutter at 21 and 24 bytes, and both fail on round
1's rule. The cost: a first part that holds a closed comment prints plain. It marked nothing else: on the cases as they stood, only
the three that pinned the exemption changed (a unit case, the block-cutter unit case, whose first part holds a whole comment, and
the plan case), and each now pins the cost.

**Why not the narrower rule the fix round recommended** (mark a part when a comment is open at its start or at its end). Measured
end to end, it still leaks in every F3 shape and in four more where a part alone is read in another context than in the whole: a
fence the cutter reopens after a comment that held its opener line, a list item's comment indented four columns (alone, indented
code), a code span whose first backtick the cut took away, and a fence a lone carriage return closed. In each the comment closes
inside the part, so no cut is open; alone, its text shows. Hence the clause that marks a part holding a whole comment, which closes
those eight (and, from fix round 2, the two first-part shapes above). Without the fence-run clause two shapes leak, both a cutter's reopen line that copies `-->` from the opener's
info string: a fence a lone carriage return closed for the library, and a fence whose opener line a comment held. Without the
overlap rule, `<!-->` after a false opener leaks the inline comment it opens. The coordinator accepted this wider rule (call 4474).
And an opener that no closer follows marks nothing, because the whole render shows its text too, as each part alone does; a case
renders the whole and each part for that shape.

**Tests**, `pwa/test/print-comments.test.ts`, 45 cases. The end-to-end cases cut each shape with the real line cutter, at every
fourth part size from 24 to 160 bytes (35 sizes) or at one size (the first-part shapes and the pins), with the block cutter for its
own case and at the real part size for the 2.2 MiB fixture, or by hand in three cases (an inline opener and its closer, `<!-->`
after a false opener, and two lone carriage return shapes). They prepare every part with the real print render job, plan it with
`printPlanFor`, and check that no part printed as a tree shows a marker word the whole text's render hides. Each hazard case also
checks that some part printed alone does show one. Three cases are no hazard check: the block-cutter case (it guards that the block
cutter closes and reopens a comment, and that nothing leaks; review 5555 found no part of it shows a hidden word alone), the opener
that no closer follows (nothing is hidden), and the class 5 case (not a comment). The three residual pins assert today's leak.

Counts on the 45 cases. On fix round 1's rule (at `d85f8b39a2`), 5 fail: the two first-part shapes and the three cases that
pinned the exemption. Removal checks on the rule now: the rule answering "never marked", 36 fail; the clause for a part holding a
whole comment removed, 14; the fence-run clause removed, 2; the overlap rule (`<!-->` ending what it may begin) removed, 2; the
plan's use removed, 23. (On fix round 1's 39 cases: 32 failed on the first round's rule, and the five removals failed 29, 10, 2, 2
and 19; review 5555 reproduced each.)

**The cost of failing closed.** A part is marked whenever a comment, or text that only looks like one, may be involved, and a first
part that holds a closed comment is marked; a marked part prints as plain text, as the plain view shows it, so only its formatting
is lost. A document of the same shape as review 5542's F5 document (`` Use `<!--` to open. ``, then about 4.4 MiB of prose, no
comment): 9 parts at the real part size, none marked, before and after fix round 2 (the first round marked all but the first). The
same document with one closed comment added at its end: 9 of 9 marked, because the inline-code opener stays pending until that
closer. Both counts are pinned by a case. That over-marking stays.

**Its cost in time** (F6). The rule holds no line and no copy of the text, only a few numbers a part. Measured side by side in one
run on the fleet box (load 13 to 20): a 30 MiB single line behind `~~~ `, the first round's rule 3.2 to 4.0 s and +524 to 529 MiB
of heap, the new one 0.88 to 0.92 s and 0 MiB; 30 MiB of plain text or prose, about 1 s each, either rule.

**Residuals of the line cutter's added lines** (review 5555 F1 and F2). Two shapes still print comment text, as code, in a part the
rule leaves unmarked. Both are made by lines the line cutter adds to a part (its fence close and reopen lines), which the rule never
reads as tokens, and the fix is the cutter's (`mdParts.ts`, outside this wave; ticket `x2-fu-line-cutter-added-lines-leak-comment-text`,
filed by the coordinator). A rule that guessed at added lines would be the second grammar round 1 removed (call 4497). A case pins
each as today's behaviour, so the cutter's fix flips it on purpose.

- **A fence reopened past a lone carriage return.** A comment holds a fence-looking line whose info string has a lone carriage
  return (`` ```x\rsec72 ``, the `\r` a lone carriage return). The cutter reopens the fence in every later part with the info string's first word, which runs past the
  carriage return, so those parts hold the comment's text and no token; alone, the carriage return ends the reopen line and the word
  prints as code. Line-end cuts are enough. Review 5555 measured it at the real part size (5 parts; parts 3 and 4 print it) and at 29
  of 30 sizes from 24 to 136 bytes. Pinned on `<!--`, that line, `-->` and twelve filler paragraphs: it leaks at every fourth size
  from 24 to 136 bytes (29 sizes, 97 leaking part-sightings), and each leaking part begins with the added reopen line.
- **A token cut mid-line inside a fence the cutter believes open.** The cutter puts a line end, a close line and a reopen line
  between the token's two halves (`<!-` and `-`), so the scan never reads the token. An opener cut so leaves a later comment
  unmarked; a closer cut so leaves its opener with no closer, so nothing is marked. It needs a line longer than the part, or a lone
  carriage return before the closer. Review 5555 measured the opener cut at 40 bytes, and at the real part size with a line of
  524 275 bytes, and the closer cut at 24 bytes. Pinned on the review's two small shapes: the opener cut at 40 bytes (4 parts, marks
  `[true, true, false, false]`, part 3 prints the comment), and the closer cut at 24 bytes (no part holds the closer whole, nothing
  is marked, and later parts print the comment).

**Not a comment.** One more residual is left beside the invariant, and it is not this rule's: a link reference definition prints as
indented code when a part the line cutter cut inside a list item starts with it (alone, the part has lost its item), as the parts
view shows it. Measured on one shape (a list item, ten paragraphs indented two columns, a definition indented four columns, ten
more paragraphs) at every fourth part size from 24 to 160 bytes: 30 of the 35 cuts print the definition. It is the line cutter's residual
class 5 (`mdParts.ts`, and the parity plan's "The cutter's residuals"); a case pins it as today's behaviour, so a cutter fix flips
it on purpose. The coordinator carries it under class 5; a rule that read list context would be the second grammar this round
removed.

**A reader beside `pwa/src/docs/range/`.** It is legitimately different, not a second parser: the cutters decide where a part
ends, this decides how a part prints, and it reads no grammar. It depends on one thing in the cutters as they are: a `-->` a cutter
adds at a part's end is followed by `<!--` at the next part's start (the comment cutter's close and reopen lines). The end-to-end
cases, the block cutter's among them, guard that.

## Deviations

- **D-9503**: defined in the parity plan's Deviations found, after D-9186; its words corrected in fix round 1 (UTF-16 code units,
  the slope, the margin, the limits).

## For the ledger

- `x2-fu-print-bounded-sequence` stays open, with this note's measurements; P5.5's "Still open" is unchanged.
- `x2-fu-print-plain-budget` and `x2-fu-plain-view-print-comments`: closed by this wave. Left as named above: the text budget's
  cost for multi-byte text and for a document near both bounds is unmeasured; two line-cutter shapes print comment text as code
  through lines the cutter adds (ticket `x2-fu-line-cutter-added-lines-leak-comment-text`, the coordinator's); a link reference
  definition at the start of a part cut inside a list item prints as indented code, as the parts view shows it (not a comment).
- The P5.5 note's records stand as merged; none of its figures is corrected here.

## What a person sees

Printing a very long document works as before: Print prints the part on screen and says how to print the rest. A plain-text file
bigger than about 8 MiB of plain English text (more, for text in other scripts) now prints the same way, one part on screen,
instead of trying to print all of it at once, which could stall or close the tab. And when a long document is shown in parts and a
part may hold a hidden comment, or start or end inside one, that part prints as plain text with a sentence saying why, so a hidden
comment's text no longer prints dressed up as ordinary paragraphs. A part that only looks as if it might, such as one after a
`<!--` written in code, prints as plain text too. Two rare shapes can still print a hidden comment's text, as code: a comment
holding a stray carriage return on a fence-looking line, and a comment marker cut in the middle of a line longer than a part (about
512 KiB); the fix for both belongs to the part cutter.
