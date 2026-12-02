# Section comments SC5: whole on every width (native Docs reader, wave 87)

What wave 87 built, what each commit measured, and what it leaves. The plan is
`docs/superpowers/plans/2026-11-30-docs-section-comments.md` (Wave SC5); the deviations it defines are D-9262 to D-9266.
Every count below is one file run alone through the fleet test wrapper, jsdom unless it says Chrome (the box's Chrome over
the production build).

## What a reader can now do

- At every width the reader has Page details. On the desk it is the last icon of the head's row, and it opens a panel under
  the row with Print, Layout, Comment and the document's artifacts (D-9262).
- With the composer open, the browser's Back closes the composer and nothing else, on the page and in the session drawer; the
  next Back does what it did before. A reload with the composer's entry on top lands on the page with the composer closed, and
  one Back leaves the page as before (D-9263).
- The text is kept in the tab as it is typed, with its section, per version of the document, and comes back when the composer
  is opened again (D-9264).
- The second-comment warning outlives a refusal of a later send and a close and reopen (SC5.1, inside D-9264).
- A failed destination re-ask under an open composer offers **Check again** (D-9265).

## The commits, in order

| Commit | Task | What it measured |
|---|---|---|
| `ac7362d1a8` | plan, spec §3 | words only |
| `58a83f3d06` | SC5.0a, the comment doors' census pin | 111 passed; 1 failed of 111 with one door's name taken out of the repository instructions' bullet (restored, the file unchanged) |
| `5aa4005d56` | SC5.0a, the note of wave 86's sentences | words only |
| `ae85ee0a53` | SC5.0c (A3), the purity pin's refused list and the importer match; one stale comment | 46 passed; 1 failed of 46 with an empty named list |
| `651a6d993a` | SC5.1, the unknown outcome kept | sheet 52 (2 failed of 52 with the record cleared on any refusal and left out of the draft); words 38 |
| `66e73bf4d8` | SC5.0c (A1, A2), the sheet's pin comment and a moved pin kept asking | sheet 53; 1 failed of 53 with the effect's asking line deleted |
| `13ea829519` | SC5.0d, Check again and the re-ask keyed on the destination's own query | red first: sheet 2 failed, words 1 failed; green: sheet 56, words 38, control census 13, tap targets 110, literal census 5 |
| `81b7376791` | SC5.0e, Escape in the compact row's Page details | Chrome 1 passed; see "A mutation that stayed green" |
| `0f0d71beb5` | SC5.4, the draft kept while typing | red first: sheet 8 failed, words 3 failed; green: sheet 65, words 40; with the draft written only after a send's answer: 3 failed of 65 |
| `a88cecce5c` | SC5.2, the desk row's Page details | jsdom: desk head 50, compact head 57, one bar 29, screen 142, compact css 12, print 85, layout row 14, control census 13, tap targets 112. Chrome: drawer 116, print 16 (16 skipped), comments 8, reader-mode head 2, compact head's sweep rows 12. With the desk entry removed: 5 desk-head cases and the control-list rows red |
| `c250b14e07` | SC5.3, Back closes the composer first | red first: places 18 failed of 153, drawer entry 3 of 21, the new composer-back file 8 of 9; green: places 153, drawer entry 21, push-here 5, composer back 11, sheet 65, drawer history 18, drawer 33, drawer host 32, the six reader-mode files 261. Rule C1 removed: places 10 and composer back 4 red |
| `f5c207e4d0` | SC5.3, the history acts moved to the history writer | the Docs host seam's guard green (red on the first full run, below) |

## The hand-off runs

At `f5c207e4d0`'s code:

| Run | Result |
|---|---|
| The whole pwa suite (jsdom) | 757 files, 25149 passed, 2 skipped |
| Chrome, the compact head | 162 passed, 1 skipped |
| Chrome, the comments file, three runs | 11 of 11, 11 of 11, 11 of 11 |
| Chrome, the drawer | 116 of 116 |
| The pwa typecheck | clean |
| The deviation refs, the anchors, the citations, the box-token census, the public text | green |

The first full run of the pwa suite was red on one guard: the Docs host seam's (`pwa/test/docs-host-boundary.test.ts`), because
the comment root read and wrote the History object itself. `f5c207e4d0` moved those acts beside the drawer's writer in
`router.ts`; the composer's entry is a browser entry on every Docs host, as the drawer's own entry is (D-9263).

## Rulings this wave asked for

- **The coarse-pointer sweep seam (D-9266).** Page details' whole tap under a coarse pointer moves the row's last give-way seam
  (the actions wrap only once the name is at its floor) from below 900 px to between 900 and 920 px in the instrument skin. The
  coordinator ruled: start that one sweep's comparison at 920, pin what 900 draws (the actions on a second line and the whole
  name), and write the cost down; it amends the rule "move the stage boundary, not the name" for the last stage only, where no
  boundary is left to move. Measured at 900: two lines and the whole name (265.2 px); at 920: one line and the name at its
  floor (64.9 px), then 20 px more each step up to 264.9 px at 1120. The refined skin and the mouse rows did not move. Later:
  `x6-f1-fu-desk-last-stage-name-room`.
- **The Docs tab at 1280.** The action words fold one stage earlier: Chrome measured no room for them beside the icon. The whole
  name (265.2 px) and every crumb still show, on one line (44 px under a mouse, 66 under a coarse pointer).
- **Layout in the desk panel.** In, under the same drawn rule; no give-way row or budget moved. The ticket
  `x2-fu-desk-layout-control` is repaid: Layout is in Page details at every width, the desk's included (D-9180's line says so).

## Notes for the ledger

- **No budget moved.** No number in `pwa/browser/docsHeadBudgets.ts` changed.
- **Check again is not in the census.** It is the design system's `Button`, as the composer's Send and Close are, and neither
  the control census nor the tap budgets classify that component, so neither moved (D-9265).
- **A page load reads the artifact list once more on the desk.** A desk leaf now mounts the panel (closed), and its artifact
  list reads once on mount, as the phone head's always did: the screen's one-visit case counts four requests where it counted
  three, one of them the artifact list (D-9262).
- **A mutation that stayed green.** The 0e case passes in Chrome with the comment root's Escape stop removed: in the real head
  the sheet's own Escape dismissal runs at the document's capture phase, and the composer is gone before the key bubbles to the
  panel. The stop holds where a parent sees the key first (the jsdom stand-in) and stays; the case pins what the reader sees.
- **What Forward onto a dead composer entry at the top does.** A browser cannot drop a forward entry, so a Forward onto the
  closed composer's entry at the top of history steps straight back off it: the press changes nothing, and no later Back is
  wasted on a dead entry (D-9263).
- **A drawer closed under an open composer** was not reached in a case: the composer is a modal sheet over the drawer. If it
  happens, the root going away steps nothing, the drawer's own close steps off, and the entry left behind is skipped.

## Process slips, said once

- Three file edits went around the file tools: one Python rewrite of `commentWords.ts` (SC5.4), one `sed -i` on `DocsHead.tsx`
  (SC5.2, a type rename) and one on `pwa/browser/docs-comments.browser.test.ts` (SC5.3, a fragment rename). Each result was read
  in review and is what an Edit would have written.
- SC5.2's jsdom cases were written with the code, not before it. Its first run after the code was red in 7 desk-head, 3 compact
  head, 3 screen, 1 print, 2 layout-row and 1 tap-target cases (the old pins), and 25 Chrome compact-head cases; the mutation
  above is its red proof.
