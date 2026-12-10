# closeout-programme-documents-and-place: the programme list, the fragment mark and the reader's place (wave 126, run 5645)

The task note for wave 126 of the native Docs reader programme, closeout E, ticket `close-e11-programme-documents-and-place`,
for the coordinator to fold into the ledger. It takes nine points: seven follow-up tickets of the programme documents list, the
fragment mark and Open in browser; the reader fallback after ready (`close-fu-reader-fallback-after-ready-keeps-anchor`); and
three comments the closing documents pass left (its items 2, 7 and 8, the Docs screen's part). Read at `main` `2997bc30ac`;
`main` was merged in twice, as each held file's wave merged (`28e19bf4a0` after #4627, `37cb930902` after #4653), with no
conflict. The code on `main` wins over a review's words: each row says what `main` does before saying what changed.

## The points

| # | Point | The finding | Outcome |
|---|---|---|---|
| 1 | `x6-n2-fu-programme-list-page-answer-race` | the page-answer case read the newest answer right after the listing appeared and could see null | **already true**: wave 109 made both page-answer assertions wait (`docs-programme-list-view.test.tsx`, "is null before the listing, the programme's name once it is one, …") |
| 2 | `x6-n2-fu-programme-docs-b4-review1-carries` (review 5051 F1 to F6, and the closing pass's items 11 to 13) | a skipped key's return read, empty keys, the re-ask's optional project, the branch word under `?ref=`, the dated design clauses | **fixed** in code (`d4fb70b6a3`, `2826d3bb96`); the dated clauses **already true** (design §5.5 and §7, both amended 2026-12-08); the plan's wording (F5) **already true**; no deviation number |
| 3 | `x6-n2-fu-programme-docs-review5-carries` (review 4839 F1, F2) | the design's test count label; row 6's ref-in-view arm ordered first, with a pin | **already true**: `programmeList.ts#programmeFailureView` checks that arm first and a mutant that moves it later reds 2 of 144; the design's row 6 carries its dated clause and its "In short" names the count as build 1's |
| 4 | `x6-n2-fu-programme-list-back-focus-in-view` (review 5010 A5) | after Back on a phone the heading is focused but out of sight | **fixed**, `e7c838974d` |
| 5 | `x6-n2-fu-fragment-mark-review-carries` | the held Back's flash, the 600 to 700 px bar hold, the lone anchor, the kept-frame case | kept-frame case **fixed**, `bae939fbe2`; bar hold and lone anchor **left, with the reason** (the library's, call 4723); held Back **fixed**, `5d1eab4035` (D-9533), a refused one flashed in fix round 1 (review 5663 F3) |
| 6 | `x6-fu-open-in-browser-back-place` (review 4425 F1, A1) | Open in browser after a link, a jump and Back opens the document's top; a Back of several entries below the visit's base | **fixed**, `b438340194` (F1), `fff67cfe58` and `ed4633286c` (A1) |
| 7 | `close-fu-reader-fallback-after-ready-keeps-anchor` | a frame that posts ready and then an error falls back to the plain view at the top | **fixed**, `f5d065052c`, corrected in fix round 1 (review 5663 F1, F2) |
| 8 | `x6-n2-fu-previous-reading-position` | the saved reading position is lost when a document is left | **measured**: on the Docs page it survives; in the drawer it was removed, **fixed**, `77324d09e9` |
| 9 | closing documents pass, items 2, 7 and 8 | three comments on the Docs screen that said less than the code does | **fixed**, `9510e63057` |

## Point 1: already true

Wave 109 (#4431) made both page-answer assertions of the case `waitFor` the newest answer. The case reads the same at `main`
`2997bc30ac`, and the list's view file is green alone (62 of 62 at this branch's tip).

## Point 2: the return read fixed, the keys and branch cased, the clauses already written

**The return read (`d4fb70b6a3`).** The coordinator's ruling on review 5051 F3: a return to a key whose automatic re-read was
skipped reads it at once, and that read is the key's one automatic re-read. On `main` the return started no read: the skipped
key's failure stayed held, with Retry offered and no timer pending, and the kept re-read came only after a Retry failed again.
`useProgrammeRead.ts` now marks a key whose timer fired while another key was shown; when that key is the one asked again and its
held entry is unchanged, the hook reads it once. A spent re-read, a manual plan and no plan stay held until Retry, as before.

- Red first: the new case failed on `main`'s hook (1 failed, 3 passed in its block); with the fix the file is 62 of 62.
- Mutation rows, measured at this tip:

| Row | Mutant | Red |
|---|---|---|
| W101-M2 | the timer skips a superseded key but keeps its `retried` mark | 1 of 62 |
| W126-M1 | a return reads any held failure, its re-read spent or not | 7 of 62 |
| W126-M2 | the read on a return leaves the key's automatic re-read unspent | 1 of 62 |

**The keys and the branch word (`2826d3bb96`).** `shared/docs.ts`'s helper comment now says an ok answer's keys can be empty
whatever `keyFrom` says (F2). Two cases in `docs-programme-key-docs.test.ts`: the branch word under a view's ref, an addressable
branch opening at its own branch (F6), and `keyFrom` `heading` with no key. 21 of 21; row W126-M3 (`programmeEntryOpensAt` opens a
branch that cannot be a link at the view's ref) reds 1 of 165 across the helper's and the list's files.

**The clauses.** Already on `main`: the design's §5.5 has the dated clause for D-9378 after its table, and §7 has the one for
D-9379 with F2's empty-keys rule and F4's optional `project` (both "Amended 2026-12-08"). The design names no automatic re-read,
so the return read changes no sentence of it and takes no clause. Point 2 uses no deviation number; D-9533, issued for it, defines
point 5's held Back clause instead (the coordinator's ruling).

**The plan's wording (review 5051 F5): already true.** On `main` the programme documents plan's build table names build 4's tasks
`4.0 to 4.2` (its row `| 4 | 4.0 to 4.2 | Named under Build 4 | build 3 merged |`), and both of build 4's mutation-row lines point
to "the Mutation rows section above" (`**Mutation rows:** W101-M1, W101-M2 …` and `**Mutation rows:** W101-M3 to W101-M9 …`).

**The plan's return-read sentence.** Task 4.0 says the skipped key's re-read comes on "a later read of it, after a return". Fix
round 1 adds a dated clause beside it (2026-12-10), and the approved sentence is not rewritten.

## Point 3: already true

`programmeList.ts#programmeFailureView` checks row 6's ref-in-view arm before the redirect arm; a mutant that moves it after reds
2 of 144 in the list's files. The design's row 6 says so in its dated clause (2026-12-08, review 4839 F2), and its "In short" says
the 17 source and 34 test files are build 1's.

## Point 4: the heading in view after Back on a phone (`e7c838974d`)

On a phone, Back to the programme list restores the window's scroll far down the list after the page is drawn, so the focused
heading sat out of sight. `ProgrammeListView.tsx`'s focus effect now brings the heading into view one frame after it focuses it,
and only while it still has focus.

- A new browser case in `docs-programme-list.browser.test.ts`, "a long list at %i px": a list of 126 entries, Back from a row far
  down, then the heading must be focused and inside the window.
- Red first at 390 px: the heading at −4942 to −4919.5 px of an 844 px window, the window scrolled to 5169 (1 failed; 1280 and
  900 passed). With the fix: 3 of 3, three runs.
- Without the frame's wait (scrolled at once): still red at 390, because the browser's scroll restore comes after it. The wait
  is the cure, not a nicety.
- After the fix: the list's view file 62 of 62, the drawer's programme file 16 of 16.

## Point 5: the fragment mark's carries

**The kept-frame case (`bae939fbe2`, review 5017 B2).** The case now asserts the layout the new frame is mounted in (`review`)
and the text it was handed. 12 of 12; a probe that keeps the old frame's layout reds 1 of 12.

**The bar hold, 600 to 700 px: left, with the reason.** Measured on the Docs page at 650 px, two of two runs alike: opened at a
section (flashed), a 400 px scroll left the bar shown at every look from 100 ms to 2.2 s, and a second scroll hid it. Opened at a
place that does not exist (no flash), one 400 px scroll hid the bar within 100 ms. So after an arrival the reader's first scroll
does not hide the bar; the next one does. The hold is the reader library's (its navigation holds the bar on a jump by id), and the
coordinator ruled it the library's (call 4723): ticket `x2-fu-goto-by-id-flash-without-bar-hold`. No console workaround.

**The lone anchor: left, with the reason.** The library's too (call 4723): ticket `x2-fu-opening-hash-flash-reduced-motion`, its
part that takes a heading for a comment anchor.

**The held Back (`5d1eab4035`, D-9533).** On `main` a frame opened at an arrival that marks was flashed at its `ready`, and a
command the console held for that `ready` (a Back or a Forward decided before it) was sent after the flash, as the rich reader
design's `goto` row says ("before any held command"). The held command moves the reader away from the arrival, so the flash
marked the place being left. `bridge.ts`'s ready handler now flashes only when nothing is held; with a command held, the frame is
sent that command alone.

- The fragment mark test's held-Back case, which pinned the flash then the Back, now expects the Back alone. Red first on the
  bridge as it was: 1 failed, 11 passed. With the cure: 12 of 12. The bridge as it was is the mutant: it is the red-first run.
- The design carries a dated clause directly after its message table (the row sits inside it), naming the row's words it
  replaces; D-9533 is defined in the programme documents plan's Deviations found, as the coordinator ruled.
- Every file that mounts the bridge, run alone with the cure and point 8's fix: 30 files, all green (the reader bridge's 105, the
  reader frame's 98, the Docs drawer's 57, reader mode's 71, among them).
- **A refused held command (fix round 1, review 5663 F3).** With a command held the flash was skipped, and a frame that refuses
  that command neither moves nor flashes: it stood at its arrival, unmarked. The bridge's `deliver` now says whether the frame took
  the command, and the ready handler flashes the arrival after a refused one, as it does with nothing held. A new case in the
  fragment mark test (a held Back the frame refuses: the Back, then the flash) is red at `b385e392a7`, 1 of 13, and 13 of 13 with
  the cure. D-9533's entry gains that clause.

## Point 6: Open in browser after Back

**F1 (`b438340194`).** After a link to a section of another document, a jump and Back, Open in browser opened that document's
top: Back returned to an entry with no place of its own, and the explicit place was empty. `places.ts`'s `backPlace` now falls back
to the place the visit opened at (`opening`, which `ReaderFrame.tsx` passes as its pending fragment) when the entry has no place.
Two cases in `docs-own-tab.test.tsx`, under "through the rich reader": a link to a section, a jump, Back gives the section the link
named (and Forward the jump's); a document opened with no place, a jump, Back gives the top. 73 of 73; with the fallback removed,
1 failed of 73. The drawer's design already says Open in browser opens the current document and place, so no clause is needed.

**A1 (`fff67cfe58`, `ed4633286c`).** A Back of several entries that lands below the visit's base was decided as the reader's own
and kept the Docs screen showing under the previous screen's address. `historyPlaces.ts`'s `decidePop` now routes it: a Back with
no place to an index below the base is the router's. Three table rows and one dispatcher case over real history in
`reader-places.test.ts`: red first 2 of 156; with the fix 157 of 157; the mutant (the new rule removed) 3 of 157.

## Point 7: the fallback after ready keeps the anchor (`f5d065052c`)

On `main` the frame's `ready` spends the opening's fragment (`ReaderFrame.tsx`, its `onReady`), and a fallback raised before
`ready` keeps it for the plain view's scroll. A frame that reports ready and then an error, back to back, as wave 123 met once in 80
runs, left the plain view at the document's top. The cure is the body's, not the bridge's: the body keeps the place a `ready` spent
(the opening's fragment, or the anchor a same-page link reopened the frame at), and its fallback hands that place back to the visit,
as a link's fragment is handed, so the plain view scrolls there.

- A new file, `reader-fallback-after-ready.test.tsx`, over the real Docs screen and plain view with a frame double that posts
  `ready` and the error through its input: an error before ready, an error after ready, and a same-page reopening that is ready and
  then fails. Red first on `main`'s body: the error after ready failed (1 of 2; the case before ready passed). That figure was
  taken before the file's last commit, which made each case wait for the plain view's footnote (that wait was itself a CI red).
  The clean figure, at `b385e392a7` with the hand-back line removed, is 2 of 3 red (review 5663 F8).
- With the fix, 3 of 3. Mutants: the opening's fragment not kept, 1 of 3 red; the reopened anchor not kept, 1 of 3 red.

**Fix round 1 (review 5663 F1, F2; call 4770).** The kept place was the place the last `ready` spent, handed back at every
fallback after ready. Two faults followed:
- **F1, a regression against `main`.** It was handed back even when the visit held a newer anchor. Opened at one footnote, ready,
  a same-page link to a second: the frame reopened at the second failed before its own ready, and the hand-back replaced the
  second with the first. `main` opened the plain view at the second.
- **F2.** It was never refreshed by a jump, a Back, a Forward or a go to the top made after the `ready`, so the plain view opened
  at the opening's place. Back onto a jump made from the very top opened the first footnote where `main` opened the top (a
  regression). After a jump to a second place, it opened at the first, where `main` opened the top (wrong both ways).

The cure is one variable in `ReaderFrame.tsx`, `keptPlace`. As the coordinator ruled, it follows the reader's last explicit place:
- the `ready`'s spent place;
- then each place the visit reports through `onExplicit`: `null` for the top, and for a place no link can name;
- the fallback hands it back only while no same-page anchor is held for a frame not yet ready.

- Three cases in the same file, each red at `b385e392a7`:
  - F1: the second footnote, not the first;
  - F2 (a): no footnote scrolled after Back to the top;
  - F2 (b): the second footnote after a jump.

  All three failed together, 3 failed and 3 passed. With the cure the file is 6 of 6.
- Mutants:
  - the newer-anchor check removed: F1 alone red, 1 of 6;
  - the kept place not following `onExplicit`: both F2 cases red, 2 of 6.
- The reader frame's older case on a fallback after a same-page reopening asserted the fragment call with a called-with check,
  which a later overriding call still meets. It now asserts the last call, and a new case beside it hands the first frame a
  fragment. With the newer-anchor check removed, that case is red, 1 of 99; with the cure, 99 of 99.
- At that commit, the reader frame's file 97 of 97, the fragment mark's 12 of 12 and the own tab's 73 of 73; after both merges
  of `main`, 3 of 3 and the reader frame's 98 of 98 (wave 122 added one case).
- A limit measured on the way, not this point's: the plain view draws ids for footnotes, not for headings, so a fallback, before
  ready or after, lands on a footnote's place and not a heading's. The cases use a footnote for that reason.

## Point 8: the reader's saved position

**Measured first** (2026-12-10, Chrome for Testing in the shared cache, the branch at `e7c838974d`). A 40-part document with a
link to another document in part 25; scrolled to part 25 by ordinary scrolling, a 2.5 s wait, the link followed, then a return.

| Surface | Width | Return | Opens at | The saved position |
|---|---|---|---|---|
| Docs page | 1280 | Back | part 25 (y 5579, as before), 3 of 3 | stored before, while away and after |
| Docs page | 390 | Back | part 25 (y 6814, as before), 3 of 3 | stored throughout |
| Docs page, a jump to part 5 first | both | Back | part 25 | stored throughout; the address after Back has no fragment |
| Drawer | 1280 and 390 | Previous | the top (y 0) | present before, **gone while away** |
| Drawer, a jump to part 5 first | 1280 and 390 | Previous | part 5 (the entry's fragment) | gone while away |

**The cause, traced.** About 150 to 230 ms after the link is followed in the drawer, the console's store port receives a write of
the position with no value, which removes it. At that moment the outgoing frame's element is no longer in the document: the drawer
has removed it while the library's mount over it is still live. The library saves on page hide; in a detached frame it finds no
anchor, so it writes no place. On the Docs page no such write comes, and the position survives.

**The cure (`77324d09e9`)** is in the console, not the library. `lib/storage.ts`, the store port's one owner, gains
`writesWhile(port, open)`: writes and removals only while `open()` answers true, asked at each one; reads and the enumeration pass
either way. The bridge hands the library its store through it, open while the mount's element is on the page. This is one step
past the brief's bound, which said to fix only in the console's own bridge: the gate is in the store port's file, not the
bridge's. The coordinator accepted it (call 4770): a gate on the port's writes belongs with the port's owner.

- The real-browser case, `docs-reading-position.browser.test.ts` (new; the measurement above, made into assertions): the Docs page
  at both widths, with and without a jump, and the drawer with no jump at both widths. Red first: 2 failed (the drawer at 1280 and
  390, "stored while away"), 4 passed. With the fix: 6 of 6 (86 s). With the gate always open: 2 of 6 red again.
- `writesWhile`'s unit case in `storage-port.test.ts`: red first (1 of 13, not a function); 13 of 13; with the removal ungated,
  1 of 13 red.
- The bridge's case in `w7-storage-keys.test.ts`, beside the store prefix case: once the mount's element is removed, a write and a
  removal reach no store and a read still does. With the gate always open, 1 of 27 red. The store prefix case mounted into an
  element never put on the page; it now puts it there, as every real mount is.
- Previous onto an entry with a fragment still opens at that fragment and marks it: point 8 does not change that, and no design
  promised otherwise. The drawer design's "Previous and the place" (wave 84) only says Previous honours the entry's fragment, so this
  fix changes no design's words. A frame opened with no fragment is flashed nothing, so Previous to where the
  person was reading marks nothing.
- The W7 PWA census pins every storage-shaped type in `lib/storage.ts` by name; it now names `writesWhile` beside
  `rewritingWrites` (`470c7ba2e1`): red 1 of 55 before, 55 of 55 with it.
- The new browser file is not in `browser/slowFirst.ts`'s `FILE_MS`: that table holds CI's measured times, and a file it does not
  name is dealt at the table's median.

## Point 9: three comments (`9510e63057`)

- `DocsScreen.tsx`'s line under the not-found view names all three landed lines (on the default branch, on a branch, and a
  configured default branch that is gone).
- Its `onProgrammePage` comment says the drawer's title names the sheet's hidden dialog title, not the bar the reader sees.
- `explicitPlace.ts` and the screen's place comment say a return (Back, Forward, the drawer's Previous) is a new arrival, not the
  left place coming back.

## For the ledger

- The wave 101 hand-over note says the re-ask's project is a string (review 5051 F4): it is optional in the type
  (`DocsFailureContext.project`) and the server always sets it on `programme-elsewhere`; without it the card shows the failure and
  does not re-ask. Its empty state keyed on `keyFrom` (F2) is too narrow: an ok answer with empty `keys` is the empty state whatever
  `keyFrom` says. The design's §7 clause has both; the note is not edited.
- The programme documents plan's build 4 says the skipped key's re-read comes on "a later read of it, after a return": since this
  wave it is the read on the return itself. Fix round 1 puts a dated clause beside it in the plan.
- Merged documents D-9533 made false (listed, not edited):
  - the wave 97 fragment arrival note, `w97-fragment-arrival-mark.md`: its limit "A Back inside a frame's load window (review
    5001 A3, ruled: keep the order)" pins the flash, then the Back;
  - its plan, `2026-12-04-docs-fragment-arrival-mark.md`:
    - the arrival is flashed at the frame's `ready` "before any held command";
    - mutation row M25 ("the flash comes before a command held for the same `ready`");
    - review row A3 ("ruled: the order stays").

  Since wave 126, a held command replaces the flash, and a refused one is followed by it.
- The wave 97 note's "no visible effect at either width" for the bar hold is wrong: at 650 px the first scroll after an arrival
  does not hide the bar (point 5).
- Mutation rows W126-M1 to W126-M3 (point 2) are measured at this branch's tip.
- D-9533 was issued for point 2, which needs no number; by the coordinator's ruling it defines point 5's held Back clause.

## What a person sees

- On a phone, Back to a programme's list puts its heading in view, focused, not 5 000 px above the window.
- Returning to a programme key reads it again at once, once, when its read failed on its own (not on a Retry) and its automatic
  re-read came due while another key was shown. Any other failed key waits for Retry, as before.
- Open in browser after a link to a section, a jump and Back opens that section, not the document's top; a Back past the start of
  the reader's visit shows the screen the address names.
- A document whose rich view fails just after it is up shows the plain view where the reader last was: the place the link named,
  or a place they jumped to or went Back to since, or the top if that is where they went. Its limit: the plain view opens at a
  footnote's place, but a link to a section heading still opens at the top, because the plain view draws no heading ids. That limit
  is ticketed as `close-fu-plain-view-opens-at-heading`.
- In the session drawer, following a link and pressing Previous opens the first document where the person was reading, not at
  its top. Previous onto an entry with a fragment (a jump, say) still opens at that place and marks it, as before; no design
  promised otherwise.
- A Back pressed while a document is still opening no longer flashes the place it is leaving; it just goes back. If the reader
  cannot take that Back, the place the document opened at is flashed, as before.
