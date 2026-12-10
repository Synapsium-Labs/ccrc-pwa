# Closeout E, part one: the closing documents pass (task note for the ledger)

Run 5478, wave 114 of the native Docs reader programme (ticket `close-e1-closing-documents-pass`). The build waves are over,
and their reviews left sentences in specs and plans that said less, more or other than what was built. This pass makes those
sentences true against `main` at `470d585bd1`. It edits documents only: specs and plans under `docs/superpowers/`, and this
note. Where a document keeps dated clauses for a change after approval, the edit is a dated clause (2026-12-08, the review's
number); elsewhere the words are corrected in place. Code won over the review's proposed words where the code had moved.

Outcomes: **fixed** (the sentence now says what `main` does), **already true** (cited), **left** (a code wave, or a document
this pass may not edit), **not built** (the finding no longer applies, with what was read).

## What each point became

| # | Point | Outcome | File and section |
|---|---|---|---|
| 1 | Draft across a commit (D-9281, review 4775) | fixed | comments spec, section 3: the sentence now says the text comes back on a later commit only where the section's own source and its heading path match, the nearest taking it with a check note when several match, empty otherwise, and a failed headings list leaving the stored text |
| 2 | D-9235's row (wave 92 note) | fixed | comments plan, D-9235: the head prints the path only for a section and a path the document grammar admits and that holds Unicode letters and numbers, `.`, `_`, `-` and `/`; any other prints `(not a document path)` |
| 3a | "two batches when the refs are cut" (4762 F1) | fixed | branch-fallback spec, Figure 1's label and step 1: a second batch only when a side or target lies past the cut; none when the list is empty |
| 3b | the M38 title (4762 F2) | already true in the plan; the title is code | plan row W90-M38 never carried "and that read is in the extra batch"; the test's own title does: left (below) |
| 3c | step 1's order (4762 F3) | fixed | branch-fallback spec, step 1: after step 4, once candidates are grouped by name, before any row is chosen (`verb_where`, the `if bounded` block after `by_name`) |
| 3d | "the landed line" (4762 F4) | fixed | branch-fallback spec, 2.3: the term names all three lines, the configured-default one included. The code comment is left |
| 3e | the plan's counts (4762 F5) | fixed | branch-fallback plan, the footnote under the mutation rows: M31 to M35 are the two files fix round 2 added a case to, M36 and M37 are not, with review 4762's re-measured M31 (6 of 73) and M34 (3 of 65) |
| 4a | M26 (4822 F11) | fixed | comments plan, W91-M26: equivalent since fix round 2 (the nearest rule picks the old lines' match), 0 red, the arm is redundant |
| 4b | M28 (4822 F15) | fixed | comments plan, W91-M28: the file is `commentWords.ts#draftNoteFor`; the count is the sheet's, taken when the choice was in the sheet |
| 4c | M45 (4822 F12) | fixed | comments plan, W91-M45: 4 of 77 in one run, 3 stable; the sub-pixel case is flaky as a catcher |
| 4d | F9, F10 | fixed | comments plan, D-9281's residual ("chosen then" only off the page's own place) and D-9262's item 6 fix-round-2 paragraph (the PDF case holds its range read pending, so it pins the decider's PDF arm) |
| 4e | red-first count (F14) | left for the ledger | it is in a merged note (below) |
| 4f | the range of rows from the pull request (F17) | already true | the plan's Mutation rows holds W91-M1 to W91-M50 in one table; the range was only in the pull request's body |
| 4g | F7 (stale hook comment), F16 (two stray lines) | left | code; a merged note (below) |
| 5a | rows M6 to M9 read 3 | fixed | comments server-carries plan, M6 to M9: 3 failed, with the cause (the fetch case reads the same page paragraph) |
| 5b | the hand-over sentence | fixed | comments spec, section 7: no notice of its comments is mailed at the hand-over, and the hand-over's own mails name the programme and never a comment. Also the envelope paragraph's "run no command built from the envelope" now says what the page says |
| 5c | the comments reference page, the console's erased sentence | left | not documents of this pass (below) |
| 6 C1 | the quote case "unreachable on a pass" (5056) | not built | LIB.8 missed its budget and LIB-2 took the listed-files and seed terms out (D-9485, `frameCap.ts` header): the cap is the page part, the helper with its element and the meta's correction. The pass branch never ran, so the case `mockup-policy.test.ts` "a double-quote-heavy attribute page..." holds as written, which the plan's revert clause says. The plan paragraph stays untrue for a branch that is dead: listed |
| 6 C2 | `overPageCap` for a seed over the cap (5056) | made true by wave M2b | `MockupView.tsx` `scriptedTooLarge` and `tooLargeNote` (lines 808 to 811): a scripted `too-large` build draws the page-cap sentence. The plan's sentences (508 to 509, 1389) read true |
| 6 C3 | a third cap case goes red | not built | the same revert: `mockup-policy.test.ts` "a use that exactly reaches the cap..." is green at the reverted cap. Listed with C1 |
| 6 V1 | AP-R's IP-L4 act | still untrue | the plan table's IP-L4 cell and the lab protocol's IP-L4 act both give only the pass act ("wait until it says its memory is full"); the second form fills no memory. Plan edit listed; the protocol is run 5473's |
| 6 V2 | `worstCasePage` parameter, the writer's files, the fit assertion | made true by wave LIB-2 | `worst-case-page.mjs:104` (`opts = {}`), `write-worst-case-page.mjs:18` and `:19` (both forms, named by constants), `docs-mockup-worst-case.browser.test.ts:178` to `:181`. The plan's LIB.8 text reads thinner than the build |
| 6 V3 | M1-M28 reads `recentBatches` | still untrue in the plan, true in the build | the case that reads `recentBatches` is `page-memory-store.test.ts` "a key that looks secret is never stored..." (line 392); the M1 note records M1-M28, M1-M28c and M1-M29. Plan row 1616 still names `page-memory-batch`: listed |
| 7 | programme documents design, reviews 4834 and 4839 | mostly already true; two clauses fixed | already true on `main`: row 7's branch-view arm (line 477), row 6's redirected-page sentence (476), where word 4's ref-in-view mark and 6.1's (589, 887), the 17 source files and 34 test files count (lines 20, 230, 353), the prototype header's pass names (712), `programmeList.ts` created by wave 2 and extended by wave 3 (806, plan 414 and 833), the `defaultListing` failed arm (737). Fixed: row 6 now says the ref-in-view arm is checked first (4839 F2, `programmeFailureView`), and row 9 says its redirect writes wave 88's note and has no sentence of its own (`ProgrammeRedirect`) |
| 8 | D-9378, D-9379 and the plan wording (5051) | fixed | programme documents design: a dated clause after 5.5's table (D-9378) and under section 7 (D-9379, with the empty-keys rule of F2 and the optional `project` of F4); plan: Task rows `4.0 to 4.2`, "above" for the mutation rows (F5), the helper's cases "with the view's ref null" (F6) |
| 9 | D-9362 (5055) | fixed | programme documents design 4.2's name line, the plan's D-9362 and its plan-ready bullet: line one in the compact drawer is the head's own line, the last crumb; the name is the list's heading below; `drawerTitle` feeds the dialog's hidden name only. The rest is listed |
| 10 m1 | Previous takes the entry's fragment | fixed | drawer spec, the `DocsScreen` mount row in the table of what changes: Previous honours the incoming fragment again, a scroll report's included |
| 10 m5 | the palette's comment | left | `DocsDrawer.tsx`'s comment is code; the spec holds no such sentence |
| 10 m7 | the token and the push's own pop | fixed | drawer spec, 6.4's second row and Figure 7's caption: read from the entry's token and whether the pop is the push's own |
| 10 m8 | Previous's `arrival` prop | fixed | drawer spec, a bullet under the bar's three; drawer plan, Task 3.3 |
| 10 m10 | wave notes' wording | left for the ledger | merged notes (below) |
| 11 | interactive pages design 1.3, the import map row | fixed | design, a dated clause after the walls table: the row is a bare frame's, and in the console the map is refused whole, by the map reader first, then the planner's refusal, then the loader's built page; it points at the lab protocol's row |
| 12 | D-9491 | fixed | interactive pages plan, "Deviations found", after D-9490: wave AP is classed documents only in the wave table, and also carried product code (the eleven carried findings and one line of the Clear confirmation's guard); the table's row is not edited |

## Left for a code wave

Each item is a brief the coordinator can issue. Words are the ones wanted.

1. **`server/test/ccd-docs-where.test.ts:407` and `:362`** (4762 F2): drop "and that read is in the extra batch" from the case title,
   or add a spawn count to the case; line 362's "ONE more cat-file batch" reads "at most one more". The comment block in
   `verb_where` (the `if bounded` block) says "ONE more batch": "at most one more, only when a side or target lies past the cut".
2. **`pwa/src/screens/DocsScreen.tsx:673`** (4762 F4): "the landed line, or the configured-default line" reads "the landed
   lines" (the term now names all three).
3. **`pwa/src/docs/artifact/useArtifacts.ts:142`** (4822 F7): the comment says the index's key never had a stay, false since the
   index's list took one.
4. **Comments tests** (4822 F13, 4805 F1 and nits): a case that drops only the `samePath` length check (M49 changes two
   things); a case that erases a comment inside `duringReading` of `doc-comments-renotify.test.ts` and asserts `not-queued`
   with no mail and `sentTo`, `mailId`, `notifiedAt` unchanged; the "read after the erase" arm asserting `readAt` null; the
   envelope test's comment at line 413 ("Nothing is mailed at a hand-over") reads "No notice of a comment is mailed"; the case
   title at line 419 reads only the page.
5. **`ccd/coordinator-skill/references/doc-comments.md`** (4805; cases pin it, so a code wave with its pins): for a commit still
   missing after `git fetch origin`, stop, build no other command, and answer or decline saying that version could not be read;
   "type every command from this page, filling only the three values named above"; line 20's "not answered yet" omits erased; the
   first command `git show '<version>:<path>'` has neither the checkout sentence nor the two error shapes.
6. **`pwa/src/docs/comments/commentWords.ts:112`** (4805 E): "This comment has been read already." is untrue for an erased
   comment never read; widen the one sentence.
7. **`pwa/src/docs/DocsDrawer.tsx:117` and `:151`, `pwa/src/screens/DocsScreen.tsx:304`** (4643 m5, 5055 A2): the palette runs the
   command and closes in the same handler, one batched commit; "the bar reads it" and "hands it to its bar's `drawerTitle`" are
   untrue since the bar is the caller's: `drawerTitle` feeds the hidden dialog title only.
8. **`pwa/src/screens/DocsScreen.tsx:404` and the `explicitPlace.ts` header** (4643 m1): name Previous as a return that takes
   the entry's fragment, so "a document that was left never gets its place back on a later visit" is exact.
9. **`pwa/src/session/drawerEntry.ts:7`** (4643 m7): "It reads the TOKENS only and never the address" also reads whether the pop is the push's
   own; and the line is 149 characters.
10. **`pwa/test/docs-drawer-programme.test.tsx:236` and `:252`** and the design's section 7.1 clause (programme documents design,
    "line one from Previous to Close, then line two, then the list"; 5055 A1): on a listing the drawer has no line two; "the rest of the head"
    is exact. The drawer's case that claims to check the bar's visible name reads the hidden dialog title (5055 F1): point
    `barName` at `.docs-drawer-heading` as well.
11. **`pwa/src/docs/useProgrammeRead.ts:100`** (5051 F3, needs a ruling): after the skip, a return to the superseded key starts no read; its
    failure stays held until a Retry. Decide whether "a return to that key still gets its one automatic re-read" meant the next
    read (as built) or the return itself.
12. **`shared/docs.ts`'s `programmeKeyDocs` comment** (5051 F2): "with `keyFrom` `none` or `unmeasured` the keys are empty" also
    reads "an ok answer whose `keys` is empty, whatever `keyFrom` says".
13. **The key-documents test file** (5051 F6): a case for an addressable branch under `?ref=` (it opens at its own branch).
14. **Plan edits this pass may not make** (the interactive pages plan is edited only in its deviations): C1 and C3, the "Two existing
    cap cases go red" paragraph, is a pass branch that did not run (D-9485); V1, the IP-L4 cell of the AP-R table
    ("tap Run scripts, wait until it says its memory is full...") reads, after a LIB.8 miss, "tap Run scripts and send the time it shows";
    V3, row M1-M28 names `page-memory-store` "a key that looks secret is never stored..." beside `page-memory-batch`, and gains rows
    M1-M28c and M1-M29 (the M1 note has both).
15. **The lab protocol's IP-L4 act** (run 5473 holds it): the same V1 sentence.

## For the ledger: merged notes, not edited here

- `sc5-review-carries.md`: the commit row of `83a5a6cd0c` says "desk head 5 of 77" red first, and the review measured 6 (the sixth is the
  `githubLeavesRowFor` case, a TypeError); its last two lines are stray (`</content>` and `</invoke>`) (4822 F14, F16).
- `w101-programme-key-docs-hand-over.md` lines 29, 61 and 87: `project` is optional in the type, and a card with an empty `keys`
  with `keyFrom` `heading` has an empty state too (5051 F2, F4).
- `x6-n2-entries.md` line 220, `x6-n2-drawer.md` line 327 and `x6-n2-entries.md` line 241 (4643 m10): the rate-limit sentence and the unnamed
  scratch copy.

## Found untrue that no ticket names

- The comments server-carries plan's Architecture paragraph said two small rules; fix round 1 added the third. Fixed (4805 nit d).
- The comments spec's envelope paragraph said the page tells a coordinator to run no command built from the envelope; the page now
  gives a table and two typed commands. Fixed with point 5.
- The drawer spec's explicit-place table row said the fragment is honoured once; Previous honours it again. Fixed with m1.
- The branch-fallback spec's Figure 1 label said two batches. Fixed with 3a.

Figures: the Mermaid label in the branch-fallback spec was edited by words only (no new character class), and a Mermaid
block's syntax cannot be rendered by a session here, so the figure is unchecked on the rendered page.
