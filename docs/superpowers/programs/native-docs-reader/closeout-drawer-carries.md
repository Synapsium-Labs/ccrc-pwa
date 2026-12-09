# Closeout E, the Docs drawer's carries (task note for the ledger)

Run 5572, wave 122 of the native Docs reader programme (ticket `close-e7-drawer-carries`). Eight points the drawer's reviews
left as tickets, each read against `main` at `d49bd2bf20` before anything moved. The code on `main` wins over a review's words.
Each point is **fixed** (a commit of its own; a new guard shown red without its fix, the failing count below), **already true**
(cited), **measured and kept**, or **left** (with the reason). Two deviations were issued for the wave, and both are used:
D-9506 (Previous's focus ask lapses) and D-9507 (the Sheet provides its rest body's height), each defined in the session
drawer plan's Deviations found.

## What each point became

| # | Point (ticket, review) | Still true on `main`? | Outcome | Where |
|---|---|---|---|---|
| 1a | The fresh 360×844 version drawer with Page details shut is checked at the end of its scroll (`x6-fu-drawer-compact-review6-carries`, 5042 A1) | yes: the reorder of wave 93's round 5 dropped it | fixed | the 360×844 version case: the frame's 320 px is asserted, then the end check runs, before Page details opens |
| 1b | A stop change with no resize before it (5042 A2's V4) | yes: no case | fixed | a new case at 320×568: opened at rest, Expand, a link followed inside the frame, Collapse, then the end check |
| 1c | The Collapse row and title credit the Collapse alone (5042 A2) | yes | fixed (title); the row is in a merged note | the case's title says the window was resized while expanded first; the w93 note's row is listed for the ledger |
| 2a | D-9362's dated clause: the dialog reads the name, line one the crumb (5055 F1) | no | already true | programme documents design 4.2, the clause dated 2026-12-08 (review 5055); its sketches' clause under 6.2 |
| 2b | Four case titles and a case for line one's words (5055 F1) | yes | fixed | `docs-drawer-programme.test.tsx`: `barName` reads both the dialog's name and line one's visible heading; four titles say which |
| 2c | "line two" on a listing (5055 A1) | in the test, yes; in the design, no | fixed (test); already true (design) | the tab-order case's title and message say "the rest of the head"; the design's 6.4 clause dated 2026-12-08 |
| 2d | Two stale comments (5055 A2) | `DocsDrawer.tsx`'s, yes; `DocsScreen.tsx`'s, yes | fixed (the drawer's); left (the screen's) | `DocsDrawer.tsx`: the programme answer names the dialog only; `DocsScreen.tsx` is not this wave's file (below) |
| 2e | Previous's focus after Previous by the keyboard and a followed link (5055, out of scope, recorded) | yes, measured below | fixed (D-9506) | `DocsDrawer.tsx`, the focus ask with its two lapses; five real-browser cases (below) |
| 3 | A case below 128 px of room that reds when the reader's floor goes or changes (`x6-fu-drawer-reader-floor-8rem-case`, 5038 A1) | yes: no case | fixed | a new case at 844×240 expanded: the measured room is 120 px, the frame keeps 128 |
| 4 | The Sheet provides its rest body's height once and the drawer reads it (`x6-fu-drawer-details-cap-rest-height`) | yes: D-9286's residual | fixed (D-9507) | cases pinned today's cap first (a commit of its own), then the move (a commit of its own) |
| 5 | Whether a resize across the phone width pulls the focus back to Previous (`x6-fu-drawer-previous-refocus-resize`) | yes, from a desk width | fixed with 2e (D-9506) | measured below; the resize case pins where the focus lands |
| 6a | The in-app no-focus case is masked by the open copy-failed sheet (4750 F1) | yes | fixed | `reader-frame.test.tsx`: the sheet is closed, then the in-app link is sent |
| 6b | A fragment link's no-focus case (4750 F1) | yes: none | fixed | a new case in the same group |
| 6c | A Docs page close case in the real browser (4750 F2) | yes | fixed | the plain Docs page case closes the sheet and finds the focus back on its frame |
| 6d | The another-window case is vacuous (4750 F4) | yes | fixed (its title and comment) | it now says what it shows; the origin check is the frame library's, pinned in the real-browser reader frame file |
| 6e | F3's mutation rows go in a note (4750 F3) | yes | fixed | rows below |
| 7a | The real-browser place case cannot tell the entry's fragment from the library's stored position (4643 F1) | yes | fixed | the case removes every stored reading position before Previous |
| 7b | m1: the explicit place's words (4643) | spec: no; code comment: yes | already true (spec); left (code) | drawer design's table row, fixed by wave 114; `DocsScreen.tsx` and `explicitPlace.ts` are not this wave's files |
| 7c | m5: the palette's comment (4643) | yes | fixed | `DocsDrawer.tsx`: the palette runs the command and closes in one handler, one batched commit; its layer leaves later and its give-back waits on a timeout |
| 7d | m7: Figure 7's caption and 6.4's row (4643) | spec: no; code: yes | already true (spec); fixed (code) | drawer design, fixed by wave 114; `drawerEntry.ts`'s header (item 9 below) |
| 7e | m8: Previous's `arrival` prop (4643) | no | already true | drawer design, the bullet under the bar's three; drawer plan, Task 3.3's "Also as built (2026-12-08, review 4643 m8)" |
| 7f | m10: two merged notes' wording (4643) | yes | left for the ledger | already listed in `closeout-documents-pass.md`'s For the ledger |
| 7g | The Previous measurement written into a note (4643 F1) | — | fixed | below |
| 8a | Closeout item 7: `DocsDrawer.tsx`'s two comments | yes | fixed | as 2d and 7c |
| 8b | Closeout item 9: `drawerEntry.ts`'s header line | yes | fixed | it reads the tokens and, for a pop, whether it is the push's own; the 149-character line is reflowed |
| 8c | Closeout item 10: two case titles, `barName` and the design clause | titles and `barName`, yes; the clause, no | fixed; already true | as 2b and 2c. The clause the item calls "section 7.1" is the programme design's 6.4 sentence quoting the drawer design's 7.1 |

## Previous and the focus (D-9506)

The written rule stays: Previous pressed with the focus on it keeps the focus while there is still history (review 4866 F5).
The drawer held that ask for as long as the step's arrival count stood, so any Previous drawn for the same step took the focus
again. Measured in Chrome on `main`'s build, two steps of history, Previous pressed by Enter:

| Then | 390 px | 1280 px |
|---|---|---|
| A link followed inside the frame (a click on the link; the order is below, fix round 2) | the focus is on the new page's Previous | on the drawer's panel |
| The focus moved to Close, then a resize across the phone width and back | 390 → 800 → 390: stays on Close | 1280 → 390: pulled to Previous, and stays there back at 1280 |
| Control, no Previous pressed: focus on Close, the same resize | stays on Close (the same element) | falls to the panel (Close is a new element when the head takes its phone form) |

**The lapse rule.** The ask lapses at the first of: (a) a follow to another address than the one the step showed; (b) a
focusin on the page that lands anywhere but Previous or the panel (review 5615 F2). A click into the reader frame gives the page
no focusin (the frame is another process: the page sees a focusout and a window blur), and a click on ordinary text of the panel
focuses the panel, so neither lapses the ask (review 5595 F1). A click on a heading or note the drawer makes focusable by script
(`tabIndex` -1: the programme's name, the artifact list's heading, the plain-view note) focuses that element and lapses it: read
from the code (review 5615 F1), not measured, and no case. It is read in the drawer alone; nothing in the Sheet or the Docs
screen moved for it (the coordinator's call 4547).

After the change: a follow made from inside the frame, with the page's focus on the frame, leaves the focus on the panel at both
widths, checked at once and 1.5 s later; at 1280 by the dialog's own focus scope once the frame is gone, at 390 because the lapse
keeps the phone head's new Previous from taking it. A follow that reaches the page with its focus still on Previous lands
otherwise at 1280 (the two orders, below). The resize leaves it
where it lands with no Previous at all: on Close from 390, on the panel from 1280. The coordinator's bound asked for Close after
the 1280 → 390 → 1280 resize; the control shows Close is replaced by the head's phone form even with no Previous, so keeping it
there needs another owner of the focus, beyond the lapse. The case pins the measured landing (never Previous: Close from 390,
the panel from 1280), and the coordinator accepted it as pinned and ticketed the rest (call 4579, below).

Cases, real browser, `main`'s build then the change's: the follow case red at 390 (`expected 'previous' to be 'panel'`) and
green; the resize case red at 1280 (`at 390 px … expected 'previous' to be 'panel'`) and green. The group then had six cases,
the existing keep-the-focus cases among them, green at both widths with the change (6 of 6 each, the first build's measurement).
With the cases fix rounds 1 and 2 added it has seven at 390 and nine at 1280; their runs are in the hand-off.

**Two landings the lapse does not reach (review 5595 F1 and F2, the coordinator's call 4614).** Measured in Chrome on a build of
`main` at `e045c5f135` and on a build of this branch, two steps of history, Previous by Enter at 1280:

| Then | `main` | this branch |
|---|---|---|
| A click into the document's text, then a resize to 390 | the focus is on Previous | the focus is on Previous |
| Tab away from Previous and Shift+Tab back to it, then a resize to 390 | the focus is on Previous | the focus is on the panel |

The first is `main`'s own landing, unchanged: the click gives the page no focusin, so the ask stands, and the phone head's new
Previous takes the focus out of the document. The second is a loss against `main`: the Tab away lapses the ask, the Shift+Tab
back raises nothing (only a new press of Previous does), so the phone head's new Previous does not take the focus, and it falls
to the panel. The coordinator accepted it for this wave (call 4614): there is no second press, so it is outside the written rule;
the focus stays in the dialog; and it is the landing call 4579 accepted for Close. Two cases pin both landings as today's, not as
the wanted end, each message naming the ticket `close-fu-drawer-previous-focus-ask-gaps`: beside the resize case in the drawer's
second real-browser file (the ways-in file), in the desktop view only, because both start at 1280, where the head is drawn in its
desktop form; the head's change of form is a media query the jsdom file cannot drive truthfully. On `main`'s build the first is
green and the second red (`expected 'previous' to be 'panel'`); on this branch's build both are green.

**The follow's two orders (fix round 2, the coordinator's calls 4655 and 4659).** The one full CI run on `178fbfae21` failed the
follow case at 1280 at its first read: `0 ms after the follow … expected 'previous' to be 'panel'`. It was the first run of
the case on CI, which skips the browser suite on a pull request. A focus record on the page (every focusin and focusout, each
`focus()` call with its caller, the active element sampled every frame, and the frame's and Previous's insertions and
removals) showed a race in the case. A click on the link takes the page's focus to the frame at the press, and the follow
removes that frame at the release. Locally the page heard the focus first, 5 to 6 ms before the frame went (4 of 4), and the
dialog's own focus scope then put the focus on the panel. When the follow reaches the page first, the focus never leaves
Previous. A script's click inside the frame, which moves no focus, forces that order. Measured in Chrome, two steps of history,
Previous by Enter, then the follow back to the first document, read at once and 1.5 s later:

| Order | Width | this branch | `main` at `e045c5f135` |
|---|---|---|---|
| the page hears the frame take the focus first (a click on the link) | 1280 | the panel (4 of 4) | the panel (the first measurement above) |
| the follow reaches the page first (a script's click in the frame) | 1280 | Previous (2 of 2) | Previous (2 of 2) |
| the follow reaches the page first | 390 | the panel (2 of 2) | Previous: the panel, then the new Previous 12 to 47 ms later (2 of 2) |

At 1280 Previous is the same element throughout, never drawn again for the page, so in the second order it keeps the focus it
never lost. Nothing moves it there, and the ask plays no part: that is `main`'s own landing, unchanged. A person's click puts the
focus in the frame at the press and follows at the release, and a keyboard follow starts with the focus in the frame, so that
order is the rig's, not a person's. No product line changed for it (call 4659). The cases now:

- The follow case drives a person's order: a click on the document's text, a bounded wait (`FRAME_FOCUS_MS`, 5 s) until the
  page's active element is the reader frame, then the link. It holds the panel at both widths, at once and at 1.5 s. Its comment
  and messages say what gives the landing at each width: the dialog's focus scope at 1280, the lapse at 390.
- A new case beside it drives the other order: the link fired by a script click inside the frame while the focus is on Previous.
  It holds the panel at 390, where `main`'s new Previous took the focus: the deterministic proof of the address arm. At 1280 it
  holds Previous, as on `main`: today's landing, not the wanted end, under `close-fu-drawer-previous-focus-ask-gaps`.
- The click-into-the-document case uses the same frame wait (`focusIntoDocument`), unchanged in meaning.
- `activeIs` names the reader frame by its tag (`iframe`) where it answered an empty string (review 5615 F7). No assertion
  compares against that answer, so none changes meaning.

Every other focus read in the ways-in file that follows a move the page does not make itself, re-read for the same race. None
has it. The sheet cases over the reader frame wait for the focus with bounded polls (`expectSheetHoldsFocus`,
`expectFocusBackOnFrame`, `drawerFrameActive` polled), and two of them drive both orders on purpose. The plain-view and
short-reader cases that follow a link in the frame read geometry, not the focus. The keyboard cases move the focus inside the
page, where the read cannot come first. No case in the file now clicks a link in the frame and reads the focus without the
frame wait, except the new case, which fires the link with no focus move by design.

## Mutation rows

Each one change, measured once, restored by hand before the next.

| Case | Mutation | Result |
|---|---|---|
| 1b, Collapse with no resize | the Sheet body is not observed (`resized.observe(body)` removed) | red: line one 281 px below the frame's top bound of 240.5 |
| 1a, fresh 360×844 | the reader's minimum a flat `8rem` | red: the fresh reader is 210 px, not 320. The red is the frame-height assertion this wave added before the end check; the case stops there, so its older assertion with Page details open did not run, and that it catches the same mutant is by reading the code (review 5595 F4, review 5615 F4). The end check with Page details shut has no row of its own: this mutation does not show it catching anything the case did not already catch |
| 3, the floor | the floor removed (`min(room, 20rem)`) | red: the frame is 120 px, not 128 |
| 3, the floor | the floor changed to `6rem` | red: the frame is 120 px, not 128 |
| 7a, Previous's place | the count held back (`arrival={0}`), stored positions cleared | red at 390 and 1280 (`expected false to be true`), 2 of 2 |
| 2b, line one's words | line one draws the slug with spaces for hyphens | 5 of 16 red |
| 6a and 6b | the reader's in-app and fragment branches call the guarded focus-if-away | 2 of 98 red (the in-app case, the fragment case) |
| 4, the provided height | the panel does not spread `--sheet-rest-body` | 1 of 65 red |
| 2e and 5, D-9506 (fix round 2) | both lapses removed: the ask clears only at a new arrival, and the focusin listener is not added | 4 of the group's 16 red: the follow case at 390 and the no-focus-move case at 390 (`0 ms after the follow … expected 'previous' to be 'panel'`), the resize case at 1280 and the Tab-away case (`at 390 px … expected 'previous' to be 'panel'`). Green: the follow case at 1280 and the no-focus-move case at 1280, whose landings the lapse does not give (the dialog's focus scope, and a Previous that never lost the focus), and the click-into-the-document case, whose landing is `main`'s. The two 390 reds came on a second run; in the first, both stopped at a setup wait before any focus read |

The two cases of point 4 that pin the cap (390×844 and 320×568, at rest and expanded) were green on the code as it was, and
green after the move; they are pins of a figure, not guards of a fix.

**The Previous measurement (4643 F1).** In real Chrome, with the count held back and every stored reading position removed
before Previous, the first document opened at its top at both widths: red, 2 of 2. With the count, the section the jump went to
is in view again: green. The stored position can no longer stand in for the entry's place.

**Review 4750 F3's rows, as the reviewer measured them at `5d45fe4c`** (they belonged in wave 89's note, which lists two):

| Mutation | jsdom | Real browser |
|---|---|---|
| (a) `preventScroll` dropped in the bridge's focus-if-away | red (1, the call spy) | green (the focus group 12 of 12): the scroll equalities do not prove the option |
| (b) the "no sheet open" skip dropped | red (1, a second link while a sheet is open) | green (12 of 12) |
| (c) the call deferred by a zero timeout after the sheet's state | red (3) | green (the forced case, once at each width) |
| swapping the call and the sheet's state in the handler | green (an equivalent mutant) | green |

## Point 4: the rest body's height

The open Page details panel is held to the body the rest stop shows, at both stops. The drawer's stylesheet derived that height
again (the Sheet's share of the dynamic viewport, less the tap height and the safe bottom) and left out the keyboard inset the
Sheet subtracts (D-9286's residual). The stops arm now provides it once, `--sheet-rest-body` on the panel, with the caller's bar
only; the drawer reads it, and its two properties `--docs-drawer-rest-share` and `--docs-drawer-details-cap` are gone. Under the
arm's own bar nothing is provided, and no other screen uses the stops arm, so no other screen changes. With the keyboard up the
cap now shrinks with the rest stop.

## Left for another wave

- `pwa/src/screens/DocsScreen.tsx`, the comment near the programme answer (5055 A2, closeout item 7): "hands it to its bar's
  `drawerTitle`" is untrue since the bar is the caller's; `drawerTitle` names the hidden dialog only.
- `pwa/src/screens/DocsScreen.tsx`, the comment on the place a left document gets back, and `explicitPlace.ts`'s header (4643 m1,
  closeout item 8): Previous is a return that takes the entry's fragment, so "a document that was left never gets its place back
  on a later visit" needs that exception.
- Keeping Close's focus across a resize from a desk width to a phone width: ticket `close-fu-drawer-close-focus-across-head-forms`
  (the coordinator's call 4579). The control on `main`, with no Previous pressed: focus on Close, a resize from 1280 to 390, and
  the focus falls to the panel, because the head's phone form draws a new Close; from 390 to 800 and back Close is the same
  element and keeps it. The resize case pins the panel landing as `main`'s behaviour, not as the wanted end state; its title and
  its 1280 message say so and name the ticket (review 5595 F5).
- Previous's focus ask, its gaps: ticket `close-fu-drawer-previous-focus-ask-gaps` (review 5595 F1 to F3, the coordinator's
  call 4614; review 5615 F1 and the follow's order, calls 4650 and 4659).
  - F1: a click into the reader frame lapses nothing, so after Previous by Enter at 1280 a resize to 390 still moves the focus
    out of the document onto Previous, as on `main` (measured above; a case pins the frame click). A click on ordinary text of
    the panel lapses nothing either; a click on a heading or note the drawer makes focusable by script does lapse the ask (read
    from the code, review 5615 F1; not measured, no case).
  - The follow that reaches the page with its focus still on Previous (fix round 2): at 1280 Previous is not drawn again and
    keeps the focus, as on `main` (measured above; a case pins it as today's landing). A person's click and a keyboard follow
    do not make that order.
  - F2, a loss against `main`: after Previous by Enter at 1280, Tab away and Shift+Tab back to Previous, a resize to 390 leaves
    the focus on the panel, where `main` kept it on Previous (measured above; a case pins it).
  - F3: the address arm also lapses the ask at the Docs screen's own redirect, so the head drawn below 600 px for the
    redirected page would not take the focus where `main`'s ask survived. Not measured; no case.

## For the ledger: merged notes, not edited here

- `w93-drawer-compact.md`, the mutation row "The reader top clears the pin at scroll end after Collapse to short rest" (5042 A2):
  the height was raised while expanded before the Collapse, so the row reads as Collapse after a resize; a Collapse with no resize
  is the new case of point 1b.
- `w93-drawer-compact.md`, the sentence naming `--docs-drawer-rest-share`: gone with D-9507; the cap reads the Sheet's
  `--sheet-rest-body`.
- `w89-drawer-sheet-focus.md` line 74, "a link-shaped message from another window" among the no-focus cases (4750 F4): that case
  reaches no code of the reader; it is no proof of the origin check, which is the frame library's.
- `w89-drawer-sheet-focus.md`'s mutation table lists two rows; review 4750 F3's rows are above.
- `x6-n2-entries.md` line 197, "with the count held back it goes red at both widths" (4643 m6): true as stated only since this wave
  clears the stored positions (above).

## What a person sees

- In the session drawer, after pressing Previous with the keyboard, the focus no longer jumps back onto Previous when they follow
  a link to another document from inside the document on a phone-width window, or when they move it to another control of the
  drawer and then resize the window; it stays there, or rests on the drawer. A link to a place in the same document (a fragment) does
  not count as such a follow (review 5615 F6). After a click into the document, a resize to a phone width still moves the focus onto Previous, as before. And if they Tab away from Previous and back before resizing to a phone width, the focus now rests on the drawer, where
  it used to stay on Previous.
- On a phone with the keyboard up, an open Page details panel in the drawer is held to the space the drawer actually shows.
- Nothing else they see changes: the other points add checks, correct comments and record measurements.
