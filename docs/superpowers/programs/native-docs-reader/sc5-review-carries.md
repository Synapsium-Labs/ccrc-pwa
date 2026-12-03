# Section comments: what reviews 4659, 4676, 4679 and 4714 left (native Docs reader, wave 91)

What wave 91 built, what each commit measured, and what was already true on `main`. The plan is
`docs/superpowers/plans/2026-11-30-docs-section-comments.md`; this wave defines D-9281 and D-9282 there and amends D-9262,
D-9264 and D-9266. Every count is a file run alone through the fleet test wrapper, jsdom unless it says Chrome, and a count
over several files says so.

## What a reader can now rely on

- A comment's text is not lost to a closed composer's late answer: a refusal that arrives after the composer closed never
  removes the record of an unknown send, which a later opening may have sent again with the same id (review 4679 F1).
- A tab whose store refuses a write says so in the composer ("This tab cannot keep your text, so it is lost if the composer
  closes."), and the refused write is not taken as written (M3).
- Two project directories that are checkouts of one repository keep two drafts (M4).
- On a new commit, the composer keeps the text only where its section's own bytes are unchanged and the headings above it are
  the same, at the section's new lines if they moved; where more than one section reads the same it asks the person to check
  the section; a send whose outcome was unknown always warns that it may have arrived, and a send on the new commit takes a new
  id (item 8, D-9281). A draft an older build kept is not read.
- A Revoke started in the desk's Page details keeps going when the panel closes: opened again, the list shows it under way, or
  the sentence its failure left, and one page's revoke never shows on another page (item 5).
- An open desk Page details on a document that is still opening, did not open, or is too large to show whole says why there is
  no Comment, and no Print where none is drawn, in one sentence that leaves when the document arrives; a page that shows the
  document whole, or a settled page that is not Markdown, says nothing of the kind (item 6, fix rounds 1 and 2).
- Under a coarse pointer, when the desk row runs out of room, View on GitHub moves into Page details, first in the open panel,
  so the page's name keeps more room; under a mouse nothing changed (item 7, D-9282).
- The README says what a new commit keeps (two sentences, agreed with the run that held the file).

## Step 0: what `main` already did

| Item | On `main` | Pinned by |
|---|---|---|
| 4659 A1, the composer's comment on a moved pin | true: the comment says the composer sends the pin it opened on | a comment; nothing to pin |
| 4659 A2, the moved-pin arm of the asking state | true | `docs-comments-sheet`: "keeps the composer asking while the destination of a moved pin is asked (SC5.0c)" |
| 4659 A3, the purity pin's blind spots | true | `markdown-purity`: the refused list named (`WORDS_REFUSED_NAMED`) and "a relative import the walk cannot map, planted in the words module, is refused"; "the line check's importer match takes a specifier with or without its extension"; "refuses a glob and a variable import() appended to a closure file" |
| 4659 R2, Check again | true (SC5.0d, D-9265) | `docs-comments-sheet`: "offers Check again when the destination asked again fails" and "shows no Check again while the destination is ready" |
| 4676 A3, A4, A6 | true (wave 87's fix round 1) | `docs-composer-back` (b2), (d), (e); `docs-desk-head`: "the explicit place reaches the desk composer" |
| Item 4, the warning kept across a refusal and a reopen | true (SC5.1) | `docs-comments-sheet`: "keeps the warning after a later edited send the server refused (F1)" and "keeps the warning when the composer is closed and opened again on the section (F2)" |

## The commits

| Commit | Item | What it measured |
|---|---|---|
| `836aabd8ec` | 4679 F1, M3, M4, M8, M6 | red first against `main`'s code: words 7 of 48, sheet 17 of 84; green: words 48, sheet 84, composer back 14. Mutations W91-M1 to W91-M4 |
| `c64e35e0a4` | 4714's closed panel, any child; 4679 M5 | green: layout row 15. Mutation W91-M5 (an unguarded child): 1 of 15 |
| `165619f7b1` | item 6 | green: desk head 59. Mutations W91-M10 to W91-M12 |
| `cfe36a41d3` | item 5 | red first: 2 of 35 (cases a and b; c and d passed on the old code and are guards, which W91-M8 and W91-M9 show); green: artifact list 35, layout row 15, screen 142, artifact sheet 57; the screen's request-count case unchanged. Mutations W91-M6 to W91-M9 |
| `dd81db45ac` | item 8, D-9281 | red first: words does not load (the new deciders it calls are absent), sheet 10 of 90; green: words 58, sheet 90, composer back 14. Mutations W91-M13 to W91-M19 |
| `87e0ce607f` | 4659 F3 and R5, 4679 M7, 4714's count | words only |
| `8f83c90e50` | the README's two sentences (D-9281) | words only; the hunk sent to the file's holder first, applied as sent |
| `bca3e1a700` | item 7, D-9282 | red first: desk head 4 of 64; Chrome 4 of the 12 cases aimed at it. Green: desk head 64, layout row 15, compact head 57, control census 13, docs scans 199, tap targets 112; Chrome, the whole compact-head file 166 passed, 1 skipped, and the reader-mode head file 2. Mutations W91-M20 to W91-M24. The seam's figures are in D-9282 |

## The coarse seam, before and after (Chrome, a draft, a coarse pointer, 800 high)

| Skin | Width | Before (D-9266) | After (D-9282) |
|---|---|---|---|
| instrument | 900 | two lines, the whole name (265.2 px) | one line, name 104.9 |
| instrument | 920 | one line, name 64.9 | one line, name 124.9 |
| refined | 900 | one line, name 64.9 | one line, name 124.9 |
| refined | 920 | name 84.9 | name 144.9 |

## What changed in an existing case, and what has no case

- `docs-comments-sheet`, "a late refusal after words typed … keeps the refused send in the record": it now expects the record
  to keep the send's entry, because the composer had closed (F1's rule). Before, the closed composer's refusal dropped it.
- `docs-comments-sheet`, case (c) "opens empty on another version of the document" is replaced by seven cases under "on another
  version of the document, the text comes back only where its section is unchanged" (D-9281).
- M3's second arm, "a refused write is not recorded as written", has no case of its own: no sequence the composer can reach
  tells it apart, since a late answer compares the store with what this sheet last wrote, and after a refused write the store
  holds something else either way. The first arm (the composer says so) is W91-M2.
- The three cases in the sheet file that plant a stored draft now give it its version.
- `docs-compact-head` (Chrome): D-9266's seam block and its two pins are gone; the coarse sweep compares from 900. Three
  standing groups now draw stage 4 at touch widths below 900: at 600 the action words give way first (two words, GitHub in the
  open panel), the full head at 600 (GitHub not in the row), and GitHub's refusal sweep (a missing row sentence is accepted under
  a coarse pointer only, with Open in browser on the truth line).
- Left open: a GitHub link holding the keyboard's focus loses it when stage 4 moves it (Later
  `x6-f1-fu-desk-github-focus-carry`); a listing page under a coarse pointer tries stage 4 and draws it as stage 3. Fix round 1
  carries the first (below).

## Fix round 1 (review 4775)

`main` was merged first (`4bbd6c7e63`, at `38b14005d5`; the merge probe exited 0). The third number issued to this wave stays unused: every ruling amends
D-9281, D-9282 or D-9262's items 5 and 6, and the plan says so in each.

| Commit | Findings | What it measured |
|---|---|---|
| `e7f02a26fe` | F2, F3, F4, F9, F10 | green: words 66, sheet 93, composer back 14. Mutations W91-M25 to W91-M32 |
| `759be9b4b9` | F1, F5, F6, F7, the closed-panel children advisory | green: desk head 72, layout row 15, compact head (jsdom) 57. Mutations W91-M33 to W91-M38 |
| `c0e05314ae` | the failed Revoke's sentence (advisory on item 5) | green: artifact list 38, screen 142, artifact sheet 57. Mutations W91-M39 to W91-M41 |
| `1419ce0a5e` | the Chrome advisories | Chrome: the whole compact-head file 166 passed, 1 skipped. With `COARSE_ROW_STAGES` cut to four stages both coarse sweep cases go red (restored) |

How red was measured: for F2 and F4 the code was changed before the new cases first ran, so their red is the mutation rows
(W91-M25 to W91-M27, W91-M29 and W91-M31), not a run against the old code. Every other new guard's red is its own row too.

What each case pins:
- F1: the decider's four answers for a too-large file and a draft read by range, with Print drawn and without; and the open
  panel drawing "This document is too large to show whole here, so Comment is not offered." with the real Print control under
  it. The case provides the print control to the head itself. (Corrected in fix round 2: the reason given here, that the screen
  publishes a print source only through the reader's blocks job, was wrong; the plain view's parts publish one, and fix round 2
  pins that real path.)
- F2: in the words file, sequence A (a template block under two parts, Part A's edited: Part B's equal block is another
  section, so the text opens empty), sequence B (the chosen block unchanged but farther from the old lines than an equal block
  under the other part: the path still picks the chosen one), the tie (two equal sections under one parent, neither at the old
  lines: the text on the nearest, marked), the old lines winning when another section reads the same, and the older stored
  shape not read. Through `DocComments`: the tie's note in place of the "chosen then" note, and sequence A. (Sequence A and B
  are worded as their cases pin them since fix round 2.)
- F3: a failed headings job leaves the stored draft as it was (the case reads the store after the failure), the box off and
  empty, and "The sections could not be listed."; reopening with a job that succeeds brings the text and its warning back.
- F4: a lone CR and a CRLF count lines as the headings job does.
- F5: the panel's View on GitHub focused at stage 4: a probe that ends at stage 4 again leaves the focus on the panel's link, and
  the stage moving back takes it to the row's link.
- F6: under a fine pointer a change of GitHub's own row nodes starts the probe; under a coarse one (the control) it does not.
- F7: at stage 4 on a tree GitHub refuses, the refusal reads in the open panel and nowhere in the row.
- F8: the SC4 note's mechanism sentence is now exact, and says which case pins what: the Chrome cases pin what the reader sees,
  and only the jsdom sheet case pins the stop. The comments browser file's comment says what its case pins, with no "must".
- F9: row W91-M2 now says the "recorded as written" arm has no guard; the always-true last assertion and its comment are gone.
- F10: after a refused write, the next write that succeeds removes "This tab cannot keep your text, …".
- Advisories: the coarse sweep asserts 900's one line with the name at or above its floor, and GitHub out of the row exactly up
  to 1120 (instrument) or 1100 (refined); the mouse case at 900 shows the panel open before it counts; the desk-head case's
  title matches its body; the closed panel's children are checked; a failed revoke's sentence is forgotten when the person
  leaves the page (the head holds the page's stay), and a revoke that fails after they left stores none.

Left open (each in the plan's Later list):
- A focused row GitHub link moved at stage 4 while Page details is closed loses the focus: no link is drawn then
  (`x6-f1-fu-desk-github-focus-carry`, otherwise done).
- A listing page under a coarse pointer tries stage 4 and draws stage 3 (`x6-f1-fu-desk-listing-coarse-stage`).
- Under a coarse pointer a change of GitHub's own row nodes, the may-differ note's included, starts no probe
  (`x6-f1-fu-desk-github-coarse-probe`).
- The Docs index's unscoped artifact list held no page stay; fix round 2 gives it one, and that Later id is dropped.

## Fix round 2 (review 4798)

`main` was merged first (`f7bb7f57fc`). The third number issued to this wave stays unused: every ruling amends D-9281,
D-9282 or D-9262's items 5 and 6.

| Commit | Findings | What it measured |
|---|---|---|
| `83a5a6cd0c` | F1, F4, F9 | red first: desk head 5 of 77 (the image, the file with no preview and the PDF on the screen, the decider, the old decider case on the new signature); the large Markdown case passed before the change, and its red is W91-M45. Green: desk head 77, layout row 15, compact head (jsdom) 57. Mutations W91-M42 to W91-M45 |
| `2e9368c439` | F2, F3 (b), F10, F11, F7 (1) | red first: sheet 1 of 93 (the tie's close and reopen with the select untouched). Green: words 69, sheet 93, composer back 14. Mutations W91-M46 to W91-M49 |
| `48c085fd2e` | F6 | red first: artifact list 1 of 39. Green: artifact list 39. Mutation W91-M50 |

What each case pins:
- F1: on the real screen at a desk width, an open Page details says no sentence on an image (its image drawn), on a file with
  no preview (its Download drawn, nothing more asked for) and on a PDF over the file cap that the page draws whole (read by
  range, not by the file route); on a Markdown file over the cap, read by range and shown by parts, it says only that Comment
  is not offered, over the Print those parts publish. The decider's answers for each arm are pinned beside them.
- F2: the tie, then a close and a reopen on the same version with the select untouched: the check note again, never "chosen
  then"; a pick of another section and a pick back: no check note; a close and a reopen after the pick: no mark kept.
  `draftNoteFor`'s answers are pinned in the words file.
- F3 (b): the old lines win while another section reads the same, and the mark is set. F3 (a) stays a residual (D-9281).
- F6: a failed Revoke's sentence on the index's list is gone after the index is left and opened again.
- F9: `githubLeavesRowFor`'s two answers; the mark's arm under a fine pointer is W91-M37's.
- F11: two paths that differ only in an outer heading are other sections (W91-M49). F7 (1): a section moved unchanged under
  another parent opens empty; with no path check at all it goes red with sequence A and B and F11's case (words 4 of 69).

What changed in an existing case: the words file's "the old lines win, and needs no check" now expects the mark (F3 (b)); the
artifact list's "a Revoke that fails while the list is unmounted" now uses a page's list held by the page's stay, since
unmounting the index's list is leaving the index; planted drafts in the sheet file carry the mark.

Left open: a Markdown file over the cap whose bytes are not UTF-8 is drawn whole as plain text and still says it is too large to
show whole (D-9262's item 6 amendment); the chosen section edited while an identical one stands moves the text to it unmarked
(D-9281, F3 (a)).
</content>
</invoke>
