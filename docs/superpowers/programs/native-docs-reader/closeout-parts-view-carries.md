# Closeout E: the parts view and tracker links (wave 117, run 5485)

Ticket `close-e4-parts-view-carries`: three carries of the Docs reader's parts view and its tracker links, each read again
against `main` at 470d585bd1 before any change. The code on `main` was the reference, and the library's own render of the whole
document was the judge of what a part may show.

| Point | Ticket | Does the finding still hold on `main`? | Outcome |
|---|---|---|---|
| 1 | `x2-fu-comment-paragraph-shapes` | On the block cutter, no: wave 64's conservative rule keeps every paragraph-drawn comment whole. In the unread tail, yes, and wider than the ticket said. | Block cutter: **already true**, pinned. Unread tail: **fixed** (D-9500). |
| 2 | `x2-fu-footnote-nested-definition-leak` | Yes: 18 of 19 nested shapes showed hidden text. | **Fixed**. The footnote scan's floor is pinned on the production path. |
| 3 | `x2-fu-tracker-links-residuals` | Yes: Save accepted a template the frame can never draw. Review 4300 A3 also still held. | **Fixed** (settings check, ring guard), plus a real-browser case. |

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
  the tail's start, or a line that starts in column 0 after a blank line and is neither dashes nor a definition-list line. A
  column-0 line after a blank line is never inside a list item, a footnote definition or a paragraph.
- **Where it ends:** at the first blank line after the line that holds the first `-->` starting after the opener. With no closer,
  it runs to the tail's end.
- **Overlaps:** an opener with no such line since the last stretch ended joins that stretch.

A stretch larger than a part is one part, whole. It gets the gate's question, past a window if it is larger than one, and this
is the amendment to wave 64's bound that D-9500 records. A tail with no opener is cut byte for byte as before. The same cut
covers a whole text the blocks never read (tailFrom 0) and a tail that starts at dashes.

**The scan's bound.** It is one forward pass. Each character of the tail is read at most once by each of the line walk, the
opener search and the closer search, so the scan is linear in the tail. Its closer search is the one `commentAt` already makes.
A tail with no opener costs one search. The probe case "the tail's scan costs linear work" holds the whole cut at or under
24 times the text's length for four shapes of 20 000 openers: small comments, one far closer, no closer, and indented openers
after blank lines. That is the bound the gap scan's case holds.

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

## Point 2: a block the library draws out of a footnote definition

**The cause.** In `[^1]:`, then `    [^2]: x`, a blank line and `    para`, the nested definition ends the outer one's item, which then
holds only its back link. The library's footnote rule draws `para` as a top-level paragraph whose mark starts on its indented line,
while the lines after it are still read as the definition's. A part cut there read `para`, and a comment opened after it, as code.
Measured on `main`, 18 of 19 shapes showed all 40 hidden lines of the comment after it, at the whole window. The shapes were text
on the label line, both definitions named, no reference, a list, a quote, a heading, a fence, tabs, the opener right after the
paragraph, two paragraphs, three levels, a label indented two spaces, a closed comment on the label line, after another
definition, and two such definitions. Only the shape in a list item was clean. With the cure, none of the 19 shows hidden text.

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

## Point 3: tracker links

**Settings validation, aligned.** The settings checker accepted a template the frame can never draw: white space, a user name
before the host, a backslash or `%5c`, or a hidden or control character. Every link such a rule made was one the tracker job
drops (`isTrackerHref`), so the operator saw no link and no reason. Now `checkTrackerRule` (`shared/docsTrackerRule.ts`) runs the
frame's own href check over the template, with each placeholder filled with a letter, and answers `template-href`.

That one checker is what Save asks (`parseDocsSettingsPut`) and what the tracker job asks before it runs a rule (`readyRule`), so
the two sides agree by construction. Settings shows its own sentence for it. The masker's notice is now refused before the rules
are checked, so a masked template still reads `settings-masked` rather than the new reason.

Red first, 12 of 188 in the server's two tracker files: 10 checker cases and 2 route cases. The masked-notice case then failed
1 until the notice check moved ahead of the rule check. A case holds that every template the checker accepts fills links the
frame draws. The Settings case, which says every checker reason in a sentence of its own, fails 1 of 6 when the new sentence is
removed.

**Real-frame use.** `pwa/browser/reader-tracker-links.browser.test.ts`, written by a Sonnet implementer (high effort) and read
whole before the commit, checks two things:

- a rule's link is drawn inside the real reader frame, in Chrome, over the production build;
- a stored rule whose template the frame cannot draw draws no link, and the document still renders.

The library draws the link as an `a.item-link` in the document's byline, inside the frame's own document, and the cases look
there for an anchor to the filled template.
The measured counts are under "Hand-off checks".

**Review 4300 A3.** The ring guard (`server/test/single-definition/docs-ring.test.ts`) now also sees a dynamic `import()` of the
rule core that names either runner: by destructuring, by a member, or in a `then`. There are control spellings for each, and
for what it must not see. Its control failed first: `expected [] to deeply equal [ 'planted.ts' ]`. A name built at run time is
still not seen, and the guard's header says so.

## Residuals, recorded

- P1's own paths are unchanged: the console with no render job, and the whole-text fallback of a cutter that throws.
- In the unread tail, the rule reads the text, not the parse. An opener the library shows (in code, or unclosed in a paragraph)
  is still kept whole, and with no closer the rest of the tail is one part. `<!-->` in the tail is read as an opener up to the
  next `-->`. This costs size, never shows a hidden word, and is the conservative rule's own cost.
- A block drawn out of a definition whose label line no scan finds within its floor, and with no block before it, keeps its
  start. No such shape was measured.

## Deviations

- **D-9500** is defined in the parity plan, after the last entry of its "Deviations found" (the plan is held by wave 118's claim;
  the line was sent to that worker as a diff first), together with the dated clause in the parity design's §4.3.
- **D-9501** was not used, and is written nowhere else.

## For the ledger

- `x2-fu-footnote-item-block-start.md`, "Limits and carries", says of the nested-definition shape: "No hidden text is involved".
  That is wrong. A comment opened after the detached paragraph is hidden by the whole render and was shown by a part that
  started on the indented line (point 2 above). The note is merged, so it is not edited here.
- The parity plan's class 10 notes and wave 64's Results say the unread tail is P1's. Since wave 117, the tail's comments are
  kept whole (D-9500).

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

## What a person sees

- A very large Markdown document, with a paragraph over 2 MiB that hides a comment, no longer shows the hidden comment in the
  parts view. Where five rendered parts used to show it, one part now asks the size question ("Format anyway" or "Show as text").
  Hidden comments later in such a document stay hidden in the same way.
- A footnote written inside another footnote no longer lets a comment after it show in the parts view.
- In Docs settings, a tracker link template that could never become a link (for example one with a space or a user name before
  the host) is refused at Save, with a sentence that says why, instead of being saved and silently drawing no links.
