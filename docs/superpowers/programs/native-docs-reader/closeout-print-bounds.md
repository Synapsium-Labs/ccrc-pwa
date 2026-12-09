# closeout-print-bounds: print within a memory bound (wave 118, run 5486)

The task note for wave 118 of the native Docs reader programme, closeout E, ticket `close-e5-print-bounds`, for the coordinator to fold
into the ledger. It takes three print follow-ups: `x2-fu-print-bounded-sequence` (print every part above the ceiling, one part a
print, within the memory gate), `x2-fu-print-plain-budget` (bound the print of a very large plain text) and
`x2-fu-plain-view-print-comments` (Print from the plain view prints, in parts the line cutter made, text the whole render hides).
Read at `main` `470d585bd1`; the parity plan is the same at `7c5b94d84e` (#4559 merged). Two are fixed; the first is measured and
kept as `main` has it, because no approach passed its gate. One deviation is defined, D-9503; D-9502 was issued and is unused.

## The approach, written first

**Point 1.** The gate is X2 P5.5's, word for word (that note's "Still open"): seven real prints of the frozen 3.4 MiB fixture back to
back, no forced collection, pause or narrower accounting, every section once and in order, no part printed plain, every view emptied,
and the browser's summed resident peak under 4 096 MiB on the hosted runner. The hosted runner has read about 1.3 times this box's
figures (4 940 and 4 976 MiB there against 3 712 to 3 835 here, P5.5), so a change has to read about 3 150 MiB here to be worth a
hosted run. The plan was: rebuild the print cursor (each print holds the next part), measure where the memory goes on this box, and
look for a reduction a person's print would also get. If none reached the bar, stop there and report, never loosen the gate. That is
what happened: the coordinator ruled on one question on the way (below), the ruled runs did not reach the bar, and the cursor is not
shipped.

**Point 2.** Measure the whole print of plain-text files of several sizes; set a bound in characters of text beside the element
ceiling, from those figures; above it, print as above the element ceiling does, under its sentence.

**Point 3.** Never render, alone, a part that begins inside a comment an earlier part opened; print it as its plain text. The cut
itself belongs to wave 117's line cutter (`pwa/src/docs/range/`), which this wave does not touch.

## The points

| Point | The finding | The code on `main` | Still holds? | Outcome |
|---|---|---|---|---|
| `x2-fu-print-bounded-sequence` | above the whole-print ceiling only the part on screen prints; printing every part, one a print, was withdrawn in P5.5 fix round 2 because its gate was red on the hosted runner | `printPlan.ts#withinCeiling` returns the part on screen under `printWords.ts#PRINT_TOO_LONG` | yes | **measured and kept**: no approach passed the gate (below); `main`'s behaviour stays |
| `x2-fu-print-plain-budget` (review 4301 F4) | the ceiling counts elements, and a text file prints as a few elements a part, so any text up to the range read's 64 MiB prints whole | `printPlan.ts#printElementCount` is the only measure | yes | **fixed**, `cd25942b19`, D-9503 |
| `x2-fu-plain-view-print-comments` | a part cut inside a comment, rendered alone, prints the commented text as prose | `printPlan.ts#printPlanFor` renders every prepared part of a `markdown-parts` source as it is | yes | **fixed**, `5efe0eaf30` |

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

One `page.pdf()`-alone run read 3 463 MiB, above about 3 150, so the coordinator's condition cannot be met and point 1 ends here. The
two readings lie within each other's spread on this box, so the media switch is not shown to be where the memory goes.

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

That is about 166 MiB a MiB of text, so a whole print of the range read's 64 MiB would need about 11 GiB. At the bound a whole print
peaks at about 2.8 GiB, under the element ceiling's own measured 3.8 GiB at 115 303 elements (D-9163). `printPlan.ts` gains
`PRINT_WHOLE_MAX_CHARS`, 8 MiB of characters, counted by `printCharCount` over every text node of a prepared tree and every plain part,
before anything mounts. A document in parts above it prints as one above the element ceiling does, under the same sentence; nothing
else changes. The guard: four cases in `pwa/test/print-plain-budget.test.ts`; with the character term removed, 2 of 4 fail (the text
file over the budget, and the Markdown text whose parts print plain).

## Point 3: fixed (`5efe0eaf30`)

The plain view draws a comment as literal text, and the line cutter can cut inside one. Print rendered each part alone through the
library, so a part that began inside a comment printed the commented text as formatted prose. `printComments.ts#partsInComment` (L1)
reads the parts in order, in one linear pass that errs toward "inside": outside a comment a top-level code fence hides `<!--` (a backtick
line whose info string holds a backtick is no fence, as CommonMark says), any other `<!--` opens a comment, and the first `-->` closes
it. `printPlan.ts#printPlanFor` prints every part it marks as that part's plain text under `PRINT_PART_IN_COMMENT`, prepared or not, so
the paper shows what the plain view shows. The block cut never cuts inside a comment, so its parts are never marked. Guards, in
`pwa/test/print-comments.test.ts` (21 cases): the decider answering "never inside" fails 10 of 17 unit and cutter cases; the info-string
rule removed fails its case (1); the plan's use removed fails the plan case (1). A part's own text is printed as it is; whether wave
117's cutter stops cutting inside comments does not change this rule.

## Deviations

- **D-9503**: defined in the parity plan's Deviations found, after D-9186.
- **D-9502**: issued for point 1 and unused; written nowhere else.

## For the ledger

- `x2-fu-print-bounded-sequence` stays open, with this note's measurements; P5.5's "Still open" is unchanged.
- `x2-fu-print-plain-budget` and `x2-fu-plain-view-print-comments`: closed by this wave.
- The P5.5 note's records stand as merged; none of its figures is corrected here.

## What a person sees

Printing a very long document works as before: Print prints the part on screen and says how to print the rest. A plain-text file
bigger than about 8 MiB now prints the same way, one part on screen, instead of trying to print all of it at once, which could stall
or close the tab. And when a long document is shown in parts and a part starts in the middle of a hidden comment, that part prints as
plain text with a sentence saying why, so a print never shows hidden text dressed up as ordinary paragraphs.
