# x6-n2-entries: the session document drawer, build wave 3 (programme wave 84)

The task note for build wave 3 of the session document drawer, the remaining ways in, for the coordinator to fold into the
ledger. Plan: `docs/superpowers/plans/2026-11-30-docs-session-drawer.md`, "Build wave 3", Tasks 3.1 to 3.4. Spec:
`docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`. Base: `main` at `d4511b0d71` (wave 2, #3967). Every
check ran through the fleet test wrapper's local option, one file or one group at a time, in the foreground, two workers.
Real Chrome here is the box's Chrome for Testing 153.0.8010.12; the merge queue's is 158, which this wave did not run.

## Task 0: what wave 2's last two reviews carried

Each item is a commit of its own, red first, or a pin of code that already behaved, said as such. How "red first" was
measured: the case was written and run in the working tree over the code before its fix, and failed with the message quoted
here; the fix then followed and the commit holds both, so in the branch's history a test and its fix land together, and the
red is reproduced by putting a commit's tests over its parent's source.

**1. Pins of the sheet focus hook's window-blur refocus** (`pwa/test/sheet-blur-refocus.test.tsx`, new, beside the owner's
stacked-sheet focus file; the owner's yes, through the coordinator, for the new file as it is). Eight jsdom cases: animation
frames are queued by a stubbed `requestAnimationFrame` and run by hand, an iframe is made the active element by a stubbed
getter (jsdom would not keep a real frame focused against the dialog's trap), and only the focus calls the frames make are
counted. At `cc22aec622` (the file's own commit; the sheet file is the same there as at `d4511b0d71`): 8 of 8; with the owner's
stacked-sheet and single-sheet focus files, unchanged, 32 of 32. Each guard
deleted alone in a scratch copy of the sheet file, run, restored (the final restore: diff empty, 8 of 8):

| Guard deleted alone | Cases red |
|---|---|
| the re-ask inside the frame (the frame focuses the panel captured at the blur) | 3 only (a second sheet opened between the blur and the frame) |
| the topmost test | 2 and 3 (two sheets open: only the top one refocuses) |
| the cancel on close | 4 only (the sheet closed and reopened between the blur and the frame) |
| the listener's removal on close | 5 only (closed, reopened, one blur: one focus) |
| the iframe clause | 6 only (a plain element outside the sheet active) |
| the open clause (`isOpen`) | none |
| the inside-the-panel test | 7 only (an iframe inside the panel active) |
| the in-handler cancel | 8 only (two blurs before the frame: one focus) |

The re-ask and the cancel are told apart, which the last review could not do: case 3 needs the re-ask (no close, so no
cancel), case 4 the cancel (the reopened sheet passes the re-ask again). The open clause has no case, and the file's header
says why in one measured sentence: the effect runs only while the sheet is open, so its cleanup cancels the frame and removes
the listener before a closed sheet could be asked, and the topmost test refuses a panel no longer open. Measured on the way:
a panel under another open sheet is hidden from the accessibility tree, so the cases read it with `hidden: true`.

**2. The hook's doc comment** (`ui/src/primitives/sheet.tsx`, comment only). The two sentences that said the hook moves the
focus "on exactly two events" and "never again while open" now carry the owner's wording, given through the coordinator for
this change: three points only, on open, on close, and back from a frame outside the sheet when the window blurs. Four lines
in, three out, every one a comment line; the design system's compile check exits 0.

**3. The packet.** Both diffs against `main` at `d4511b0d71` went to the coordinator before either file was edited, and the
sheet file was claimed before its edit. Nothing else in it changed.

**4. Wave 2's browser file** (in a scratch copy at `84850cba7c`, Chrome 153; picked as `4a0cac1bd7`):
- The switch-away control can now fail: before the made-up window blur and focus it moves the focus to the body (a focusout
  with no related target, which the sheet's trap lets go), and asserts nothing moves. With the hook's iframe clause deleted it
  goes red at both widths ("no focusin or focusout on the page across the switch: expected 1 to be +0"); restored, green. A
  child of the sheet (its Cancel) cannot make it fail: with it active the hook returns at its frame test, and with the frame
  clause deleted at its inside-the-panel test next, as the case says (the order corrected after the review of this wave).
- The Escape tail of the forced drawer case names the opener it expects: the drawer's own reader frame, which the external-link
  sheet records as its opener.
- The two frame controls are one case: a frame inside the open drawer keeps the focus a click gave it, and again after the
  sheet is cancelled and the frame takes the focus.
- `openDocsPage` became `withDocsPage(view, body)`: the route, the page load and the 90 s wait for the reader run inside the
  try that closes the context.
- Runs, in that scratch copy with the change: the focus describe, 8 passed; with the Docs page's describe, restored, 10 passed.
  The Escape tail's new assertion has no recorded red of its own; it was green on its first run.

**5. From the review of wave 2's first fix round.**
- A push that returns without writing an entry (no browser measured does this; the shape is answered all the same): the
  router's own pop after the push showed the session's entry, which the decider read as Back leaving the drawer, so the tap
  did nothing. The decider now has a row for the push's own pop (`stay`, whatever is shown) and the hook marks its push while
  it runs. Red first: the seam case (the drawer never appeared) and the decider's row (`expected 'close' to be 'stay'`);
  green after. Measured on the way: the router numbers the session's unnumbered entry on that pop (`docsIdx`), which is
  harmless, so the case reads the token and `history.length`, not the state object. The real-Chrome case (the page's
  `pushState` made a no-op before the tap) was written after its code (`c1ebb9f9e8`), in the scratch copy at `84850cba7c`,
  and picked as `78936d8405`: it went red at both widths only by the mutant of the hook answering `own: false` (the drawer
  closed at the push's own pop, so its panel never showed), and green restored there: its describe, 28 passed.
- The entry keeps the first opening's give-back across a second opening, a `null` one (a command's) included. Red first
  (`expected <a> to be null`), green after.
- A second opening keeps the first document one step behind it: a pin of code that already did so, written after it; with the
  drawer's follow of a second opening made a replace, it goes red alone (at `f01dfc9e6f`: 78 other drawer and seam cases
  green); restored.
- The opening's stop reads the keyboard's inset before it stores it: `keyboardInsetNow` (`pwa/src/lib/keyboard.ts`) is the
  one reading, which the inset hook now follows too. A drawer opened with the keyboard up on a window too short for rest
  stored rest and dropped to it when the keyboard went down; it now stores expanded. Red first (`expected 'rest' to be
  'expanded'`).
- `SHEET_REST_SHARE` is registered in the skin census's `NOT_A_SKIN` (a number, not a class). Red first (`expected 'Sheet'
  to be undefined`).
- Words: the decider's and the hook's comments no longer name a browser rate limit; the hook's header says a close or a
  leave touches history only when the drawer's entry is on top, and what the browser's own Back costs after a refused push
  (the unsent text goes with the screen; on a first entry Back leaves the tab or the app); the entry table's titles print its
  answers; wave 2's note and the plan count the session screen's hunks as five that only add, Task 0's comment change as
  three lines out and four in, and the red-first claims less the two controls.

**6. Wave 2's note.** The hidden-tab view's last bullet is corrected in place (the switch blurs the reader frame's window,
not the page's, and the one queued animation frame waits), and "the frame" there is now "the queued animation frame". The
four counts of fix round 2 name the head they ran at, `f391689ca0`, and the fifty runs say they were repeated through a count
set in the working tree for that run only.

## Task 3.1: absolute links to this origin's Docs (`pwa/src/lib/sameOriginDocs.ts`)

`sameOriginDocsHref(text, origin)`, ring L1, answers the root-relative address (path, query, fragment) of an absolute `http:`
or `https:` URL on exactly `origin` (scheme, host and port), with no user info, whose path is a Docs page; `null` for anything
else. The chat's link arm (`markdown.tsx`) asks it after `routedHref`, and `linkify` (`MessageBubble.tsx`) for a bare URL,
before the external fallback. Red first: the function's table (the module absent), four chat-link cases (a Markdown link, a
GFM autolink and a bare URL in a user message, each still external; a modified click prevented by the old external arm),
and the seam case (the href still absolute). Another origin's Docs-shaped link stays external before and after (controls).

## Task 3.2: the session menu's item and the session-docs command (`pwa/src/lib/useTabLink.ts#useFollowLink`)

`useFollowLink` asks, in `useTabLink`'s order, the Docs host, then the session's drawer opener for a Docs address (with no
element: a command hands over none), then the tab. Red first: the hook's opener case, the menu item, the palette's command and
the command run as a door (the overview card's path). The host case and the Up action's case (under a spy opener, the head's
"Up one level" inside an open drawer stays in it, the spy unasked, the entry unchanged) were green before, as the order's
controls; with the opener asked before the host, both go red; restored. The menu item's focus at close was red after the hook
changed: the drawer read "the element focused at its opening" in its first render, while the focus was still on the menu
item that then left, so the close fell back to the chat region. It reads it in its mount effect now: the menu, closing in the
same commit, gives the focus back to its button in its own effect's cleanup, which runs first. The cases are in
`docs-drawer-seam.test.tsx`, which mounts the drawer with fixture loaders; `session-flows.test.tsx` runs unchanged. The
fleet's action sheet's Docs row still moves the tab (`session-docs-link.test.tsx`, unchanged). The ten files around it
(seam, drawer, session flows, command layer, the actions sheet, session docs link, Docs tab links, the Docs page's own tab,
chat links, the host's sites), at `2fb4c8b1ed`: 446 passed; the app's compile check exits 0.

## Task 3.3: Previous (`pwa/src/docs/DocsDrawer.tsx`), D-9236

Previous is the drawer's own step back through the documents opened in it, in memory: the adapter's `canGoBack` and
`goBack`. The spec drew it in the drawer's bar; that bar is the shared sheet's, with no place for a control of the caller's,
and this wave changes the sheet no further than its comment, so it is the body's first row, directly under the bar and above
the Docs head (D-9236, the coordinator's number for this departure; the spec now says so). Its word is `DRAWER_WORDS.previous`
and its name the plain word: the adapter exposes no address before the current one, so naming the target would widen it. No
row is drawn when there is nothing to go back to. Red first: its word, and the case that a link followed inside the drawer
offers Previous, which returns to the first document and its place and is then gone, with no history call.

The focus when Previous leaves while it holds it: it rests on the drawer's panel (the dialog, named by its document), where
the drawer puts it on open, never on the body. That is the dialog's own focus scope (its observer moves the focus to the
panel when a focused child leaves the document), not code of the drawer's: a give-back of the drawer's own, written first,
changed nothing when deleted, so it was removed. The cases were green on first run for that reason; with the row kept
mounted and hidden instead of removed, both go red (the row still in the document). The real-Chrome cases are under Task 3.4.

## Task 3.4: the browser proof (`pwa/browser/docs-drawer.browser.test.ts`)

New cases, each at 390 px and 1280 px, green on their first run (the code they prove was already in):
- Links in the transcript (the session fixture now carries four more messages, built per session since the absolute ones
  need the test server's origin): an absolute link to this origin's Docs as a Markdown link and bare in a user message, and a
  root-relative one, each opening one drawer on a plain click (the address bar unchanged, one entry added, the drawer's token
  on it) and one new page at that address on a Ctrl-click, with no drawer and this page unmoved; another origin's link opens
  exactly one new page (routed to a stub) and no drawer. 7 cases a width.
- The session menu's Docs item and the palette's command: the drawer opens named `project-a` (the session's Docs page, not a
  document), the address bar unchanged, one entry added; Close gives the focus back to the menu's ⋯ button. 2 a width.
- The head's "Up one level" inside the drawer: the title goes from the document to `specs`, and the drawer, the address bar,
  `history.length`, the entry's position and its token are unchanged. 1 a width.
- Previous (D-9236): while it shows, the Docs head keeps its width and height and sits wholly below its row; on open and after
  the last step back no row is in the document and the gap between the drawer's body and the Docs head is the same (within
  1 px) as on open (it is the Docs screen's own padding, 8 px at the desk); Previous pressed from the keyboard, as it leaves,
  leaves the page's active element on the drawer's panel with the page focused, never the body, then the row is gone, the
  title is the first document's and `history.length` is as before the follow. 3 a width. With the row kept mounted and hidden
  instead of removed, all three go red at both widths (the focus case: "the page's active element is the drawer's panel,
  never the body: expected false to be true"; Chrome moves the focus off a hidden element to the body and nothing returns
  it); restored, green.

## The whole suites, at `0431dd7689` (the head before this note's last commit, which changes only this note)

- The app's jsdom suite, its first full run after the last code commit, in 12 shards: 753 files, 24,901 passed, 2 skipped.
  An earlier pass of four shards overlapped the browser subagent's temporary hidden-row mutant in the drawer and was
  discarded. Separately, `contrast`'s "the GATE, not just this file" case timed out at its 5 s default twice in a run of its
  file while the box's three heavy test slots were full; it passed in the whole suite.
- The design system's and the app's compile checks exit 0; the server's document guards (`deviation-refs`, `anchors`,
  `citations`): 48 passed.
- The whole browser suite, Chrome for Testing 153.0.8010.12, in 16 shards one at a time, two workers: 151 files, 5,412
  passed, 90 skipped, 2 expected failures. Shard 13's first run lost `waiting-controls.browser` to the test slice's memory
  cap (a kill, not a result: 10 of its 11 files passed); its re-run passed whole, 11 files, 378 passed, 6 skipped.
- The drawer's browser file three times in a row (each run both widths): 112 of 112 each (454 s, 453 s, 508 s), with none of
  the known load cases.
- Before them, its first whole run after Task 3.4's cases: 111 of 112. The miss was the existing case "Open in browser opens
  one page at the drawer's document and place, after a jump" at 1280 px, its 90 s wait for the drawer's reader, while the
  box's three heavy slots held other sessions' runs; alone it passed 4 of 4. Its record is the timeout of that wait, the
  reader not ready within 90 s; no further trace was taken. No wait was changed. The thirty-second miss at 390 px in the same
  family, which wave 2 recorded, did not recur.

## The hand-off

One fetch at the hand-off: `main` at `cbd740c62c`, five commits past the base, none touching a file of this branch; the merge
probe against it exits 0, so nothing was merged, and the suites above stand at `0431dd7689`. The session menu's ⋯ button and
its Docs item, which the new cases click, are unchanged there.

## Fix round 1: the review of `920284f468`, by the coordinator's rulings

Each item a commit of its own; the counts below name their commit.

- **F1, Previous's place** (`45a1176ff8`, then the browser case `4ebda49391`). The case that said Previous returns "to the
  first document and its place" read back only what the drawer's list stored: the Docs screen reads the incoming fragment
  once, at its mount, so the document opened from its top. Wired: the drawer raises a count after each step of Previous, and
  the screen, at each rise, honours the host's incoming fragment again through the same function its mount uses (the
  visit's held fragment and the explicit place), so the reader is handed the entry's place. The page never passes the count.
  `pwa/src/screens/DocsScreen.tsx` is held by the section comments' fourth wave; the edit was packeted to the coordinator
  (16 lines against `main` at `cbd740c62c`), made by its yes under the holder's claim, plus one comment it asked for: a
  screen that mounts with the count already raised (a suspended drawer coming back after a Previous) runs both effects, and
  the second writes the same fragment and place, which changes nothing. Red first in jsdom: the spy reader's mount input
  ("the reader opens the first document at its place: expected null to be 'sec'"). In real Chrome at both widths, written
  after the code: the section jumped to (`part 20`) is in the frame's view after Previous and the frame is not at its top;
  with the count held back it goes red at both widths ("Previous opens the first document at its place: expected false to
  be true"), restored green. At `45a1176ff8` the nine Docs page and drawer files (the host's boundary, characterization,
  provided host and sites, the screen, the Docs tab's own, Docs tab links, the seam, the drawer): 388 passed; the app's
  compile check exits 0.
- **F2**: the PR body's proof sentence says the jsdom cases carry the reds, the real-Chrome pins were green first, and which
  of them have mutants.
- **F3** (`baadeea019`): words only, no number: the spec's 6.4 table gains the push's own pop (Stay, whatever is shown) and
  its sentence on what the decider reads; the plan's Review Focus 2 and Task 2.3's interface and test step; the decider's
  header line.
- **A1** (`4145596f3c`): intended, and said in the spec's 3.1 row L4 and the same-origin file's header: a recognised absolute
  address behaves as a root-relative Docs link on every surface, a chat with no drawer included.
- **A2** (`2226db6b6a`): a drawer the palette opened, closed: the palette runs the command before it closes, so the drawer
  reads the palette's own input as the element focused at its opening, which then leaves, and the close falls back to the
  session's named region. The comment says so and a seam case pins it: green on its first run; with the drawer's fallback
  removed the focus went to the body (red); restored.
- **A3, A4** (`94e967fe7a`): this note names the commit for each count, says how red first was measured, labels the refused
  push's real-Chrome case as written after its code and red by its mutant, and says the Escape tail has no recorded red.
- **A5** (`13df3cfa1e`): the switch-away control's comment and this note give the hook's two tests in their order (the frame
  test first).
- **A6** (`5c32e600a8`): wave 2's note says `f391689ca0` is a head of #3967's branch before the squash.
- **A7, A9** (`00f92469c8`): the plan's hunk sentence split as built (three lines in the keyboard flag's hunk, the fourth in
  the hook call's); D-9236's entry takes the em-dash, so the deviation guard reads it (the server's document guards: 48
  passed).
- **A8** (`764410e159`): two test comments and wave 2's note no longer name a browser rate limit.
- **A10**: accepted as it stands (the library's move, its mutant in place of a red).

**This round's runs**, real Chrome for Testing 153.0.8010.12, at `5c32e600a8` with the browser case in the working tree (the
next commit, `4ebda49391`, adds only it): the drawer's file three times in a row, 114 of 114, 114 of 114 and 113 of 114. The
one red in run 3 was "Up one level keeps the drawer open" at 390 px, `page.evaluate: Target crashed` after 1.1 s, while other
sessions' heavy runs shared the box; alone it passed at both widths, and nothing was changed. The sheet and focus files once
(`sheet-desktop-arm`, `sheet-focus-ring`, `sheet-footer`, `sheet-stack-hide`, `confirm-focus`, `content-focus-ring`,
`page-head-focus`, `overview-phone`): 8 files, 190 passed.

**The review's own runs** recorded the thirty-second miss once in its seven runs of the "Open in browser opens one page" family,
at 390 px after a followed link (`browserContext.waitForEvent: Timeout 30000ms exceeded while waiting for event "page"`); it did
not show in this round's runs. No wait was changed.

**The hand-off of this round**: one fetch, `main` at `bc5c616a08`, the merge probe from a variable exits 0, no landed file is one
of this branch's, nothing merged, so the whole suites stand as above with this round's targeted runs.

## Deviations and notes for the ledger

- **D-9236**, defined in the plan's deviations section: Previous is drawn directly under the drawer's bar, not in it. Moving
  it into the bar needs a slot in the shared sheet, its owner's to add.
- Order: item 4 and the real-Chrome case of item 5 were built in a scratch copy at a Task 0 head, alongside Task 3.1, and
  picked onto the branch before it; nothing of Task 3.1 was in their builds.
- The plan and wave 2's note are edited by this branch; the head commit of the push carries `Ledger-Edit:`.
