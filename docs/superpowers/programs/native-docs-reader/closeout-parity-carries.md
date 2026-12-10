# closeout-parity-carries: the parts view, the line cutter, print and tracker links (wave 124, run 5578)

The task note for wave 124 of the native Docs reader programme, closeout E, ticket `close-e9-parity-carries`, for the coordinator to
fold into the ledger. It takes eight carries of waves 117 and 118. Read at `main` `b4cab22d44`. The rule they serve: a document too
large to render whole is shown and printed in parts, and a part never shows or prints what the whole render hides (an HTML
comment), and loses no text. Every point ended in one of two states the brief names for a shape: cured with a case that was red on
`main` first, or named as a residual class in the plan with a case that pins today's behaviour. All three issued deviation numbers
are used: D-9508, D-9509 and D-9510, and D-9513, issued for fix round 1. The code was written in the worker's own main thread (no
implementer subagents), so there was no implementer diff to read between points. Fix round 1 (review 5586, the coordinator's call
4584) and fix round 2 (review 5598) are sections of their own below; where one changed what a point's section says, that section
says so. Fix round 2 used no new number.

## The points

| # | Ticket | The finding | The code on `main` | Still holds? | Outcome |
|---|---|---|---|---|---|
| 1 | `x2-fu-parts-view-review2-word-carries` | Review 5545 F4(b): the `tailSpans` comment says a fence read inside a comment makes a stretch "longer, never shorter"; F6: no parts-lattice row pins F10's floor shape; F9: a test comment says the `<!-->` case is kept whole to the next `-->`'s paragraph | The comment, the lattice and the test comment as the review read them | Yes, all three | Fixed, `5779cdcaa1` (the `tailSpans` comment was rewritten again by point 3, once the cure made it true). The merged note's words (F4(a), F7, F8) are under "For the ledger" |
| 2 | `x2-fu-footnote-comment-doubt-and-quote-leaks` | Review 5524 F4: a comment opened on a definition's label line, and a definition nested in a quote with a reference, show a hidden comment at small part sizes; review 5545 F5: indented code drawn out of a definition does too | `renderTree.ts#noteStart` keeps the first drawn line in doubt; a quote keeps its items; `detachedStart` skips code | Yes: each shape shows the hidden comment in a part on `main` (the label line and the quote at 20 bytes, the code's 40 lines at 30 bytes) | Fixed, `ae5c4ce6cf` |
| 3 | `x2-fu-tail-walk-fence-misread` | Review 5545 F1: where the unread tail's walk reads a fence differently from the library, a stretch starts inside the library's fence and a part shows a later comment as code | `BlockCutter.tailSpans` reads fences once, as the line cutter does | Yes: one part shows it at 120 bytes in each of the three shapes | Fixed, `6545eca793`, D-9508 (the coordinator's call 4549: a second fence reading, within five bounds, below) |
| 4 | `x2-fu-footnote-definition-parted-from-reference` | Review 5545 F2: in the unread tail, a stretch that starts at a comment line directly above a definition's label line parts the definition from its reference, and the library drops it; F3: on the block path the same loss wherever the two fall in different parts | The F11 rule refuses a start at the label line only; the block path cuts at block starts | Yes, both | The tail: fixed, `6edb57f509`, D-9509. The block path: a residual, class 11 in the plan, pinned by a case (the coordinator's call 4550) |
| 5 | `x2-fu-line-cutter-added-lines-leak-comment-text` | Review 5555 F1: a fence's reopen line copies a comment's text past a lone carriage return into every later part; F2: a mid-line cut puts fence lines between a token's halves, so the print rule sees no token | `opened` ends the reopen word at a space or a tab; `codePointCut` cuts at any code point | Yes: three print cases pinned the leak | Fixed, `82cc50c9cf`; the three pins flipped |
| 6 | `x2-fu-print-bounds-review3-word-carries` | Review 5561 F1 to F4: the print rule's header and the test file's words about those residuals (what they print, their trigger, the count of hand-cut cases, a message at 24 bytes) | The words as written in wave 118 | Moot after point 5 for the residuals themselves; the counts held | Fixed, written once after point 5, in `82cc50c9cf`. The wave 118 note's words are under "For the ledger" |
| 7 | `x2-fu-print-bounds-part-above-the-cutter-size` | Review 5569 F1: since D-9500 a part can be as large as the unread tail, so "plain parts are bounded by the text budget alone" is untrue; F2: no print case goes through the tail path | `printPlan.ts`'s header and `withinCeiling` say so; D-9503 says so | Yes | Said so, no new bound (a new print bound is not a carry): `aacf2ee3f6`, a print case, a dated addition to D-9503 and dated clauses on class 10 |
| 8 | `x2-fu-tracker-template-pattern-probe` | Review 5524 F7: Save checks a template by one fill, so a template with a placeholder after a percent sign, a capture holding a backslash, or a filled link past 4 096 characters saves and then draws no link | `checkTrackerRule` fills each placeholder with one letter | Yes | Fixed for what the template alone decides, `837e70ff1c`, D-9510; the other two are residuals pinned by cases (the coordinator's call 4551) |

## Point 1, the words

- **F4(b), the `tailSpans` comment.** Rewritten to say the walk can take a line inside the library's fence for one outside it,
  so a stretch can start inside it, shorter, not longer, and a part can show a later hidden comment as code. Point 3 then cured
  that, and the comment now describes the two readings (`BlockCutter.tailSpans`).
- **F6, the lattice row.** `a lazy line stops the scan (the floor)` joins the nested-definition lattice in
  `docs-md-parts-comments.test.ts`. With the floor given to `detachedStart` set to 0: 1 failed of 2 (`parts of 400 … (per part:
  0,0,40,0,0)`).
- **F9, the test comment.** The `<!-->` case's comment now says the rest is the tail's and holds a closer but no opener, so the
  tail's scan keeps nothing whole and the line cutter cuts it as on `main`.

## Point 2, three older footnote shapes

The cause is the same in all three: a part started on an indented line the library drew out of a footnote definition, and alone it
read that line, and a comment after it, as code. The cures are in `pwa/src/lib/renderTree.ts`:

- **A comment opened on the label line.** `noteScan` answers `doubt` where `noteStart` used to keep the first drawn line; in doubt
  the definition's block now joins the block before it (`noteStart`), so no part starts on its drawn line. The render-tree case
  that pinned the old start (`[4, 5]` and `[5, 6]`) flips to the joined block. (Fix round 1, review 5586 F1: with no block before
  it, it kept the drawn line and still leaked; round 1 moved it to the label line at or above the opener, and a block drawn out of
  a definition to the nearest label line above it, either of which can lie inside an earlier closed comment, review 5598 F1. Since
  fix round 2, with no block before it, it starts at line 0, in `noteStart` and `detachedStart` both.)
- **A definition nested in a quote, with a reference.** A quote whose item starts on a line indented four columns after its marks
  (`quoteDetached`) carries no items, so the quote is one unit.
- **Indented code drawn out of a definition.** Code indented eight columns or more, in a source with footnotes, is detached and
  joins the block before it. The cost, pinned by a render-tree case: real top-level indented code whose own content is indented
  four columns, in a source holding `[^`, joins the block before it too (a larger unit, no lost or shown text). Code indented four
  columns is untouched.

Red on `main`: the three parts cases, 3 of 3 (per part `0,1,0,…` at 20 bytes; `0,0,1,…` at 20 bytes; 40 lines at 30 bytes), and 2
of 37 render-tree cases. Each cure removed alone reds its own parts case, 1 of 3 each. The code shape is read at 30, 70, 140, 400
and 700 bytes, LF and CRLF.

## Point 3, the unread tail reads fences twice (D-9508)

The three shapes review 5545 F1 measured, each now a case (red on `main` at 120 bytes, one part showing the hidden word):

- (a) a list item's fence that the library ends with its item at a column-0 fence line;
- (c) one the library closes four or five columns in, followed by such a line;
- (d) a fence line inside a comment, then a fence with a blank line inside it.

The second reading uses the same functions as the first (`converted`, `stateAfter`), read two ways differently: a line left of an
item's content column ends the item's fence and is read again, and a line inside a comment the walk keeps does not move the
reading. A line starts a stretch only where both readings say outside. A third rule was written and taken out: an item's fence
closing up to three columns past the content column. With it removed (and with it kept at zero columns), no case went red, because
the column-0 line after such a closer ends the item, and only a column-0 line can start a stretch. Shape (c) is cured by the
item-end rule.

The coordinator's five bounds (call 4549), each met:

1. A case holds that, over the tail fixtures of the wave 117 block and the new shapes (LF and CRLF, both tail starts), every start
   the walk takes now it took before wave 124, with a control that some start was taken away. Point 4 widened it: every stretch
   kept before lies inside one kept now, with a control that some grew.
2. The work-bound constants did not move, and the existing work-bound cases pass unchanged. The tail walk's work, in characters
   examined per byte of text, measured on `main` and on the branch on the eight work fixtures:

   | Fixture | `main` | Branch |
   |---|---|---|
   | 20 000 small comments | 5.579 | 6.421 |
   | 20 000 openers, one closer far away | 5.857 | 5.857 |
   | 20 000 openers, no closer | 5.750 | 5.750 |
   | 20 000 indented openers | 5.527 | 6.316 |
   | 20 000 fences, each after a comment | 5.630 | 6.445 |
   | 20 000 comments, each opened on a walked line | 5.296 | 5.963 |
   | 20 000 unclosed fences after one opener (the worst) | 8.604 | 8.604 |
   | 20 000 item fences, each after a comment | 5.637 | 6.364 |

   The bound the cases hold is 24. Since fix round 1 (review 5586 F9) the eighth fixture is a case under that bound too: it bounds
   the walk's work on that text and runs the item-end path once, since its fixture holds one list (review 5598 F6). The eight
   figures were measured again on the round's code and did not move.
3. Each shape is a case that reads the drawn parts, red on `main` first (3 of 3). Each rule of the second reading removed alone
   reds its own shape: the item-end rule, (a), 1 of 4; the comment rule, (d), 1 of 4.
4. Two readings are all. No shape measured here fools both. What would stays in class 10 (the plan's dated note of 2026-12-09).
5. D-9508 in the plan says the walk reads fences twice, and why.

## Point 4, a definition parted from its reference (D-9509, class 11)

**The tail.** A start whose paragraph holds a later line beginning `[^` in column 0 (since fix round 1, review 5586 F3, after up to
three spaces or in a quote too) is refused: the stretch starts at the safe line
before it, or, with none since the last stretch ended, joins that stretch. It only grows a stretch (bound 1's case covers it).
Three cases, red on `main` 3 of 3, where the definition showed 0 times at 120 bytes against once in the whole: a one-line comment
above the label line (review 5545 F2's shape), a hidden comment above a 30-line indented definition, and a reference inside the
stretch before. With the rule
removed, 3 of 3 red; with the join branch removed, its own shape red.

**The block path.** A residual, class 11 in the plan's "The cutter's residuals", with a case that pins today's answer (a reference
at the top and a one-line definition after 30 paragraphs: in no part at 60, 200 and 400 bytes). In plain words: a part can show a
footnote's reference with no note, and the whole render and the file hold the note. A cure would have a part carry its references'
definitions, which changes what a part is for the parts view and for print, so it is a design change (the coordinator's call 4550).

## Point 5, the line cutter's added lines (and point 6's words)

Two changes in `pwa/src/docs/range/mdParts.ts`:

- `opened` ends a fence's reopen word at a lone carriage return too, which the library reads as a line end. Past it the info
  string is the next line, and a reopen line that carried it printed that line in every later part.
- `codePointCut` (the mid-line cut every cutter path uses) steps back to the start of a `<!--` or `-->` it would land inside, when
  that start is after the part's start, so no close and reopen line falls between a token's halves. (Fix round 1, review 5586 F2:
  with `<!-->` or `<!--->` at the part's start, the step-back itself landed inside the opener; the tokens that overlap are now one
  span, and the cut goes past the span when it fits. See the round's section for the cuts left inside a token.)

The print cases: the three pins of wave 118 flip, and two join them (every part size from 24 to 160 bytes with both tokens on long
lines inside a fence the cutter believes open; review 5561's F1 and F2 shapes). Red on `main`: 5 of 5. With the reopen word
change alone removed: 2 of 5 (the carriage-return shape and the closer after a carriage return). With the step-back removed: the
mid-line opener case, the long-lines case at 27 bytes, and review 5561's two shapes. With only its `-->` arm removed: the
long-lines case, at 38 bytes, and review 5561's two shapes. (Review 5586 F5: this list named two, then one, and left out the
third case, which only the step-back cures, its closer shape only by the `-->` arm; review 5586 measured 3 of 47 red with the
step-back removed at `afa446fd32`.) Measured again by me on fix round 1's code, the whole print file each time: with the step-back
removed, 5 of 51 (those three, the round's `<!-->` sweep, and its pin of the two cuts left inside a token); with the `-->` arm removed, 3 of 51 (the long-lines case,
review 5561's two shapes, and the round's `<!-->` sweep); with the carriage-return stop removed, 3 of 51 (the two above and the
round's F6 case). The comments file stays 83 of 83 with the step-back removed. The cutter's other test files (the parts, blocks
and fuzz files, and the comments file with wave 64's byte-for-byte digest of documents with no opener) pass unchanged.

Point 6's words, written once after the cure: the print rule's header (`printComments.ts`) no longer lists the cutter's residuals
and says instead what the rule depends on in the line cutter since wave 124; the test file's header counts four hand-cut cases,
says which cases sweep sizes and how, and names the cases that carry no hazard check; the flipped message no longer calls the
24-byte cut a line-end cut (it is a mid-line cut there).

## Point 7, a part above the cutter size

Since D-9500 a comment the unread tail keeps whole is one part as large as the tail. Printed plain (a part holding a comment is
marked), it has no render to be bounded by the render gate or the HTML cap; above the text budget the plan prints the part on
screen alone, and no ceiling holds a single part. So it prints whole. Measured by a case through the tail path: a comment drawn in
a paragraph, 9 437 229 code units, kept as one part and printed alone above the budget under the "too long" sentence. Bounding it
would be a new print bound, which the brief puts outside a carry, so the wave says so: `printPlan.ts`'s header and `withinCeiling`
are corrected in place, D-9503 has a dated addition, and the class 10 notes that still said "the unread tail" have dated clauses
(under Wave P6 and under "The cutter's residuals"). The case is green on `main` too: it pins behaviour, it cures nothing.

## Point 8, tracker links (D-9510)

What the template alone decides, Save decides: a placeholder right after `%` or `%5` (judged on the template's own text with the
other placeholders removed) is refused, `template-percent`, with its own sentence in Settings. Before the change such a template
drew links for some items (`…/%{1}` drew `…/%41` for the item `41`) and links the frame drops for others; after it, it draws none.

Measured first, as the coordinator asked: the settings read parses a stored row by shape only, and the tracker job checks each rule
before it runs it, so a stored rule that Save now refuses is skipped whole, and the settings read and the other rules are unharmed
(a case). Saving the list then names that rule's row until it is fixed or removed, as for every refusal; removing works while
sign-in is dark (an existing case).

Red without the check: 6 of 156 server tracker cases (the five refusals and the stored-rule case); without its `%5` arm, 2 of 156.

Left with the per-link check, which drops that link alone, each pinned by a case: a capture holding a backslash (filled as `%5C`),
and a filled link past 4 096 characters (eight placeholders of a 100-character item of two-byte characters). No limit on
placeholders: the design promises placeholders 0 to 9, and a refusal by the longest fill would turn away templates whose real
fills are short.

**Why no pattern probe was built**, though the ticket's title says "probe the pattern": the design says no rule runs outside the
tracker job, and the server tests a pattern against the empty string only. A probe with sample values, or a read of the pattern's
source, would break one of those promises (the coordinator's call 4551). The checker's comment and the design's rule paragraph
(a dated clause, §4.5) say this.

## Fix round 1 (review 5586, the coordinator's call 4584)

Review 5586 read `afa446fd32` and answered "can land: no" for F1 and F2 (a part showed or printed hidden text, neither cured nor
named) and for F3 to F5 (sentences that said more than the branch). The coordinator ruled each finding; every one reproduced on
this tree before its change. Counts are cases red on `afa446fd32` (or, where the case is new and its cure is a single answer, with
that answer put back), then green.

| Finding | Ruling | What changed | Red, then green |
|---|---|---|---|
| F1, a comment on a label line with no block before the definition | Cure (a) | `labelAbove` in `renderTree.ts`: in doubt with no block before it, a definition's block started at the nearest label line at or above the opener; a block the library draws out of one, with no block before it, at the nearest label line above it. Either can lie inside an earlier closed comment, so fix round 2 replaced it: both start at line 0 (review 5598 F1, below). The source comment that stated the old fallback is corrected | 6 of 6 (the report's text, after a closed comment, after a link reference definition; LF and CRLF; hidden text in part 1 or 2 at 20 bytes), then green at every fifth size from 20 to 200 bytes. The `detachedStart` half: 1 of 1 with its old answer put back (40 hidden lines at 400 bytes; the case's three shapes, LF and CRLF), then green. The control with a block before it stayed green |
| F2 and F4, `<!-->` and `<!--->` at a part's start | Cure | `mdParts.ts#codePointCut`: tokens that overlap are one span (`tokenSpan`); the cut steps back to the span's start when that is past the part's start, else goes past the span when it fits, else keeps the opener whole when its four bytes fit. The print rule's header says what is true of the branch | 1 of 1: 12 cuts inside an opener (`<!-->` at 24, 34, 54 and 74 bytes; `<!--->` at 24, 25, 34, 35, 54, 55, 74 and 75; info words of 10 to 60 bytes), then none, and nothing hidden printed at any size from 24 to 160 |
| F3, a label after spaces or in a quote | Cure (indent and quote, one prefix strip) | `BlockCutter.tailSpans` reads a label line after up to three spaces and any quote marks, in the same pass (`labelAt`), for the refused start and the moved start alike | 3 of 3 (one space, three spaces, `> `; LF and CRLF, both tail starts), then green; the definition before its reference is pinned (class 11) |
| F5, the point 5 mutation lists | Words | Point 5's section, above | Measured again on the round's code, above |
| F6, an info string that starts with a lone carriage return | One-line cure | `opened` trims only spaces and tabs before the word; the comment says the word is the opener's own | 1 of 1 (every later part reopened with ``` sec82), then green |
| F7, the block cutter's fence step inside `-->` | Named: class 12, D-9513 | The plan's class 12 and D-9513, the cutter's header and the print rule's header name it; F2's cure does not close it | A pin, green: the split at 20 and 42 bytes (a top-level fence) and 20, 28 and 50 (a fence in a list item), and the class's other shape, a token that starts a line in a part with under four bytes of room, at 6, 10 and 11 bytes (a fence line) and 11 to 13 (a comment line); no leak at any of them, nor at any size from 6 to 160 for the second shape |
| F8, `tailHolds` in CRLF text | Fix the case | The tail start after the blank line is found in CRLF text too | No result changed: every CRLF arm passed with the right start |
| F9, the eighth work fixture | Make it a case | The linear walk case holds it under the bound of 24 | Its figure is 6.364, measured again |
| F10, the pin's comment | Words | "Class 11" | none |
| F11, the settings sentence | One assertion | The `template-percent` sentence pinned whole, on its own | The sentence shortened: 1 of 6 red; the refusal disabled: 6 of 156 server cases red, the settings file green (it holds the sentence, not the checker) |
| F12, the wave 117 note | Words | Under "For the ledger" | none |

**The cuts left inside a token, measured.** On the line cutter, over five token shapes at a part's start or after text, info
words of 0 to 60 bytes and every part size from 8 to 160 bytes (48 110 cuts): 43 cuts land inside an opener and 408 inside a
closer. None of the 43 and none of 345 of the 408 has a line between the halves: a part with under four bytes of room beside its
reopen line has no close line, and the next part no reopen, so the print rule reads the token whole. The other 63 each split the
`-->` that a whole opener overlaps, after the opener, which ends nothing that opener begins. A case pins one of each. On the
block cutter, class 12 above.

## Fix round 2 (review 5598)

Review 5598 read `41a370d889` and answered "can land: no" for F1, a regression of fix round 1's own F1 cure. F2 to F7 and M1 to
M7 were words, one small case (M4), and one line left (M7). The coordinator's ruling put every one in this round, with the same
fifteen files and no new number.

**F1, a label line inside an earlier closed comment.** Round 1's start for a block with no marked block before it, the nearest
label line at or above the opener (`noteStart`) or above the block (`detachedStart`), could lie inside an earlier closed comment.
A part that started there showed that comment's text as a paragraph. The rule now kept: a block start is never moved to a line
inside a comment. Two ways were measured on the same probe (300 texts, every size from 6 to 120 bytes, 34 500 cuts), and neither
showed hidden text in any part:

| Way | Leaking cuts | Parts | Largest parts, summed (bytes) |
|---|---|---|---|
| Line 0 when no marked block comes before | 0 | 71 956 | 3 830 861 |
| The nearest label line not after an opener left open above it | 0 | 109 178 | 3 081 277 |

Line 0 was taken. Every line above it is unmarked, so a part that starts at the text's start reads it as the whole does, by
construction, whatever the comments above hold; the second way is safe only while its text test agrees with the library about
where a comment ends, and needs a walk of its own to stay linear. Line 0 costs size only: fewer, larger parts, here about a quarter
more bytes in the largest parts. `labelAbove` is gone, and both starts end in one line, `floor > 0 ? floor - 1 : 0`.

The case, in the comments file, holds four inputs, LF and CRLF, every size from 6 to 120 bytes, no part showing the hidden word:
review 5598's block-path input, its draft input and its doubt-arm input (whose code line is a detached block, so `detachedStart`
answers it), and a definition in doubt that reaches `noteStart`'s arm (a link reference definition whose title holds `<!--` draws
no block and puts the label line in doubt). Each has its control with a heading in front. Sizes at which some part shows the
hidden text, of 115:

| Input | `main` `9fecbc0f65` | `afa446fd32` | `41a370d889` | This round |
|---|---|---|---|---|
| The block path, LF / CRLF | 0 / 0 | 0 / 0 | 63 / 71 | 0 / 0 |
| The draft, LF / CRLF | 0 / 0 | 0 / 0 | 81 / 90 | 0 / 0 |
| The doubt arm, LF / CRLF | 0 / 0 | 0 / 0 | 76 / 86 | 0 / 0 |
| A definition in doubt, LF / CRLF | 0 / 0 | 0 / 0 | 72 / 81 | 0 / 0 |
| Each control with a heading in front | 0 | 0 | 0 | 0 |

Red first: on `41a370d889` the first three inputs' cases were red, 6 of 6, and their controls green (the fourth input was found
after the cure, measured on `41a370d889` by the probe as above, and its case reddens with round 1's `noteStart` put back). With the
cure removed (round 1's walk put back in both starts) the comments file is 8 of 99 red, the eight inputs; with it put back in
`detachedStart` alone, 6 of 99 (the first three inputs); in `noteStart` alone, 2 of 99 (the definition in doubt).

The sweep, of my own: six closed comments that hold a label line (in column 0, indented, two labels, the label last, after another
comment, a draft), five ways to the next block (directly, after one or three blank lines, after a link reference definition, after
a plain comment), and eight detached or doubted starts (review 5598's three, the two link-title shapes, round 1's nested
definition after a lazy line and its comment on a label line, and a nested definition indented four columns, which the whole shows
after a comment and is left out), LF and CRLF: 420 texts, every size from 6 to 120 bytes, 48 300 cuts. Leaking cuts: `main` 11 796
and `afa446fd32` 11 796, each in 120 texts, every one of them in the two shapes round 1 cured (60 texts each), which leak there
whatever the comment above; `41a370d889` 19 045, in 232 texts, every one of them in review 5598's three shapes and the two
link-title shapes; this round 0. Every cut has a part whose source holds the hidden word, so the sweep could see a leak.

| Finding | Ruling | What changed | Measured |
|---|---|---|---|
| F1 | Cure, red first | `renderTree.ts#noteStart`, `renderTree.ts#detachedStart`; the header, both comments and the case comments that named `labelAbove` | Above |
| F2 | Words; the code is ticketed | Class 11 and D-9509 in the plan, each a further dated addition; the cutter's header, `tailSpans` and `labelAt` comments. Ticket `x4-fu-parts-tail-list-item-label-and-reopen-word` (epic parity) carries the two losses: a label in a list item under a comment line, and the line cutter's own parting of a definition from its reference in the tail outside every kept stretch. `labelAt` is not widened | Review 5598's figures, in the plan's addition |
| F3 | Words | `renderTree.ts`'s header, and this note's point 2 and its round 1 row | none |
| F4 | Words | Class 12 and D-9513 in the plan, the cutter's header, the print rule's header and the class 12 case's comment: measured, no part printed hidden text at any class 12 split; the case pins the split and its sizes and does not show that the rule is what prevents a leak; the rule failing closed is by reading | none |
| F5 and M1 | Words | "A token on a line"; the sizes grow with the info word; the first way's sizes are among others (the plan, the cutter's header, the case's comment) | Review 5598's figures, in the plan's addition |
| F6 | Words | Point 3, bound 2: the case bounds the walk's work and runs the item-end path once | none |
| F7 | Words | Point 5: 83 of 83 | none |
| M2, M3, M5, M6 | Words | The print case's comment (12 cuts), the reopen word's sentence in the print rule's header, `labelAt`'s comment (it tests `[^` alone), `codePointCut`'s opening sentence | none |
| M4 | A case | A quoted label after a blank line, with the opener on its line, in the tail's label cases | With the walk's start test put back to `startsWith('[^')`, 1 of 100 red, then green |
| M7 | No code | One line under "Met on the way" | none |

## Met on the way, not hunted

- The block cutter's mid-line cut (`BlockCutter`, the loop that keeps a part's tail from starting with a fence-looking run) steps
  back past white space and one character after `codePointCut` answers, and that step could land inside a `-->` that sits right
  before such a run on a line inside a fence it cuts. Not measured; no case. A shape for the cutter's next carry if one is wanted.
  (Fix round 1, review 5586 F7: measured, ruled named, not cured, and now class 12 of the plan with a pin case, D-9513; below.)
- Left (review 5598 M7, ticket `x4-fu-parts-tail-list-item-label-and-reopen-word`): on the line cutter, a fence-looking line inside
  a comment gives later parts a reopen line with the comment's info word, and those parts, marked, print it plain, a word their own
  source does not hold; no new exposure, since the part that holds the comment is marked and prints it plain by design.

## Measured before the push

Each file alone through the fleet test wrapper, two workers, foreground, on the branch's last commit before this note:

- pwa: `docs-md-parts-comments` 72, `render-tree` 37, `print-comments` 47, `print-plain-budget` 6, `docs-settings` 6,
  `docs-md-parts` 47, `docs-md-parts-blocks` 45, `docs-md-parts-fuzz` 2, `reader-render-job` 25, `reader-tracker` 52,
  `print-tree` 18, `doc-comment-heading-lines` 17, `docs-comments-sheet` 95, `docs-comments-words` 73,
  `docs-markdown-parts-fallback` 5, `docs-print-figures` 20, `docs-print` 65, `markdown-purity` 46, `markdown-runner` 90,
  `reader-part-changes` 37: all passed.
- server: `docs-tracker` 156, `docs-settings-routes` 41, `single-definition/docs-ring` 89, `deviation-refs` 35, `anchors` 9,
  `citations` 4: all passed.
- Compile checks: the console (`pwa`, `tsc --noEmit`), the server, and the server's tests (`test/tsconfig.tests.json`, once the
  agent package's dependencies were installed in this worktree; before that, its 8 errors were all in that package): no errors.

Fix round 1, the same way, on the round's code commit:

- pwa: `docs-md-parts-comments` 83, `print-comments` 51, `render-tree` 37, `docs-settings` 6, `docs-md-parts` 47,
  `docs-md-parts-blocks` 45, `docs-md-parts-fuzz` 2, `print-plain-budget` 6, `print-tree` 18, `docs-print` 65,
  `docs-markdown-parts-fallback` 5, `reader-render-job` 25: all passed. `reader-render-job`'s first run timed out one case at
  5 s at a load of about 22; that case took 581 ms alone, and two runs alone passed 25 of 25.
- server: `docs-tracker` 156, `ci-ledger-guard` 32, `deviation-refs` 35 (after one fetch): all passed.
- The console's compile check exits 0.

Fix round 2, the same way, on the round's code commit (round 1's counts in brackets):

- pwa: `docs-md-parts-comments` 100 (83; 16 new for F1, one for M4), `print-comments` 51 (51), `render-tree` 37 (37),
  `docs-settings` 6 (6), `print-plain-budget` 6 (6), `docs-md-parts` 47, `docs-md-parts-blocks` 45, `docs-md-parts-fuzz` 2,
  `docs-markdown-parts-fallback` 5, `reader-render-job` 25, `print-tree` 18: all passed.
- server: `docs-tracker` 156 (156), `ci-ledger-guard` 32 (32), `deviation-refs` 35 (35), `anchors` 9, `citations` 4: all passed.
- The console's compile check exits 0. The ledger guard, run on the branch: passed by the trailer, layout ok. The trial merge
  with `main` `be99ff1712`: clean.

## For the ledger

Corrections of merged notes, which are never edited:

- **`closeout-parts-view-carries.md` (wave 117).**
  - Its residual bullet "Every shape measured here, the review's included, shows no hidden text after fix round 1" overstated it
    (review 5545 F4(a)): the review's F4 shapes were in its own table as still leaking, and the tail's fence misreads leaked.
    Read: "Every tail shape measured here, the review's F1, F2, F5 and F11 included, shows no hidden text after fix round 1; the
    F4 shapes and the fence misreads are open". Wave 124 then closed all of them (points 2 and 3).
  - Its table row "F11, a comment opened on the label line | shows `VISW` 6 times | 6" names round 1's smaller shape; the tree's
    F11 case shows `VISW` 40 times, in the whole and in the parts (review 5545 F7).
  - Its mutation row M117-4 "3 failed" was 8 failed of 61 on the review's run; its row M117-2 omits one failure each in the
    comments file and in the render job's file (review 5545 F8).
  - Its two open footnote shapes (`x2-fu-footnote-comment-doubt-and-quote-leaks`) are closed by wave 124's point 2, with the
    detached indented code of review 5545 F5.
  - Commit `47bb0b6a0f`'s `Ledger-Edit` trailer says it "defines" D-9500; that commit amends it (review 5545 F10). A pushed
    commit is not rewritten.
  - Its "What one fill cannot decide" lists four templates a rule could pass and still fill links the frame drops. Since D-9510
    (wave 124, point 8) Save refuses two of them, `…/a%5{0}` and `…/%{0}` (`template-percent`); the capture's backslash and the
    600-placeholder link stay with the per-link check, each pinned by a case. Its ticket `x2-fu-tracker-template-pattern-probe`
    closed with no read of the pattern: the design forbids one (point 8, "Why no pattern probe was built"; review 5586 F12).
- **`closeout-print-bounds.md` (wave 118).**
  - It says in three places that the two residuals print comment text "as code", and in "What a person sees" that hidden text "no
    longer prints dressed up as ordinary paragraphs". A closer cut printed a comment's prose as an ordinary paragraph (review 5561
    F1).
  - It says the mid-line residual "needs a line longer than the part"; the trigger was a line that does not fit beside the fence
    lines the cutter adds, whose reopen line carries up to 64 bytes (review 5561 F2).
  - It counts three hand-cut cases; there were four (review 5561 F3).
  - Both residuals it names are cured by wave 124's point 5, and their pinning cases flipped.
- **D-numbers.** D-9508, D-9509 and D-9510 are used, each defined once in the parity plan after D-9503. D-9513, issued for fix
  round 1, is used for class 12 and defined once, after D-9510. None is unused.

## What a person sees

- A long document opened in parts no longer shows, in a few unusual layouts around footnotes and code blocks, the text of a
  comment the author hid.
- A footnote whose note sits just under a hidden comment line stays with its reference near the end of a long document, so its
  note is no longer missing from that part. Elsewhere, a part can still show a footnote mark with no note under it when the note
  is far from the mark; the full document and the file have it.
- Printing a long document in parts no longer prints a hidden comment's text in the layouts the reviews found (a line ending in a
  lone carriage return, or a line too long for its part).
- One very large hidden comment near the end of a long document can make one very large part, and printing it prints all of it as
  plain text. That is said now, not changed.
- In Settings, a tracker link template with a placeholder right after a percent sign can no longer be saved, and Settings says why.
  A rule already saved that way stops drawing links; the other rules keep working.
