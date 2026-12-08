# w89: the external-link sheet over the drawer gives the focus back to the frame (wave 89, run 4731)

The task note for wave 89 of the native Docs reader programme, for the coordinator to fold into the ledger. It fixes a
product race that one case of the drawer's browser file caught by chance.

## The three sightings

One case of `pwa/browser/docs-drawer.browser.test.ts`, in the group "a frame that takes the focus while a sheet is open":
"the external-link sheet over the drawer takes the focus back from the reader frame, and the drawer under it does not". In
each sighting only its last assertion failed: "the focus is back on the drawer's reader frame, the sheet's opener: expected
false to be true". Every other case of the file was green.

| Run | Job | Where |
|---|---|---|
| 46978302953 | 143811936023 | 390 refined light and 1280 instrument light |
| 46996866205 (merge queue) | 143878524635 | 390 refined light |
| 47017469290 | 143950471134 | 390 refined light |

The failed case took about 16 s each time, against about 6 s when it passed in the same jobs: the 10 s poll on its last
line ran out. Its earlier assertions passed, so the sheet held the focus both before and after the frame took it. None of
the three logs carries a focus record of the failure, because the case printed one only when the sheet failed to hold the
focus. It now prints one on this assertion too.

## The cause, as measured

A click in the reader frame, a cross-process frame, reaches the page as two reports that can arrive in either order. One
is the frame's focus, which it took at its own mousedown. The other is its link message, which opens the sheet. The shared
sheet records its opener as the element active at its open (`useSheetFocus`, `ui/src/primitives/sheet.tsx`), and gives the
focus back to that opener when it closes. When the link message came first, the active element at the open was the
drawer's panel (`div.sheet-panel`). The sheet then took the focus back from the frame when the late report arrived, as
built. But a close gave the focus to the panel, not to the frame. A person who clicks a link in the reader and cancels the
sheet loses their place in the frame.

Measured in the box's Chrome by a new case, which fires the frame's link with no focus move (the element's own `click()`
inside the frame, the frame not focused), lets the sheet open, then has the frame take the focus:

- before the fix: red 20 of 20 at 390 and 20 of 20 at 1280. The active element when the link fired and after the close was
  the drawer's panel each time;
- after the fix: green 20 of 20 at each width.

Two refuters attacked the diagnosis and the fix. The cause holds. Their one caveat: the CI failures are this order by
inference, since none of the three logs printed a record. The fix's two changes are from their reports: go through the
bridge, and skip the move while a sheet is open.

## What changed

- **The bridge** (`pwa/src/docs/reader/bridge.ts`): a mount gains `focusIfAway()`. It gives the page's focus to the live
  iframe without scrolling (`preventScroll`), unless the iframe already holds it. It does nothing after `destroy`. Unlike
  `focus()`, it never blurs an iframe that holds the focus, so the frame's own active element stays.
- **The reader** (`pwa/src/docs/ReaderFrame.tsx`): one place, `askFromFrame`, opens a sheet from a frame message. It calls
  `focusIfAway()` first, then sets the sheet, in the same task, so no rendered frame shows the sheet with the old opener.
  Two sheets go through it: the link sheet and the copy sheet. The copy-failed sheet does not: it opens later, after the
  clipboard refused. The shared sheet is unchanged, and its one opener rule now reads the frame in either order.
- **Not while a sheet is open.** The sheet on top holds the focus, and the group's existing cases pin that. A focus moved
  under its live trap is pulled back at once. In Chrome, a focus moved that way can leave the panel active while the
  browser still gives the keys to the frame (the sheet's own window-blur comment records this). So a second frame message
  while a sheet is open moves no focus.
- **Only frame messages.** These are the bridge's `onLink` and `copy` adapters, which the frame library calls only for its
  own frame's messages. A message that opens no sheet (a link routed in-app, a refused link) moves no focus, and nor does a
  message any other window posts.

## The tests

- **Chrome** (`pwa/browser/docs-drawer.browser.test.ts`), in the group, at 390 and at 1280:
  - the forced late order (above), with the page's, the drawer's and the frame's scroll positions unchanged while the
    sheet is open, and the page's and the drawer's after the close;
  - the keyboard path: a link reached and opened with Enter inside the frame, which already holds the page's focus. No
    focus moves on the page before the sheet takes it, and after Cancel the frame is the page's active element. Inside the
    frame, the active element after Cancel is the one it held while the sheet was open;
  - the existing case keeps its assertions, and its last one now prints both focus records on a miss. The group's header
    says what is now true; its "about 1 in 47 to 72 runs" is gone.
- **jsdom** (`pwa/test/reader-frame.test.tsx`): the frame is given the focus once, before the sheet is in the page, for a
  link and for a copy. No focus moves for a second link while the sheet is open, for a copy the clipboard refuses, for a
  link routed in-app, for a refused link, or for a link-shaped message from another window.
- **jsdom** (`pwa/test/reader-bridge.test.ts`): `focusIfAway` focuses an iframe that does not hold the focus, without
  scrolling. It calls neither `focus` nor `blur` on one that does, and does nothing after `destroy`.

## Mutation rows

| Mutant | What goes red |
|---|---|
| `askFromFrame` never calls `focusIfAway` | the forced case, at 390 and 1280 ("active at the link: div.sheet-panel"); the jsdom cases that expect one call |
| `askFromFrame` calls the bridge's `focus()` (blur first) | the keyboard case, at 390 and 1280: a page focusin and focusout on the iframe before the sheet's own focusin |

## Deviations

- **D-9277**: the race and its fix, defined in `docs/superpowers/plans/2026-11-30-docs-session-drawer.md`. That plan's
  focus rules gain one line.
- **D-9278**: measured, not changed. When the sheet of a link opened with the keyboard opens, Chrome takes the frame's own
  focus off the link: the frame records a focusout from the link with no related target, then its window's blur, about
  5 ms after the Enter and before any give-back. After Cancel the frame holds the page's focus, but its own active element
  is its body. This is the same with and without D-9277's change. The coordinator ruled the brief's fourth condition down
  to what was measured. Putting the link back is the reader library's to do; the coordinator files that follow-up.

## Counts

All runs are in the box's Chrome, through the fleet test wrapper, before the push. The box's load average was 13 to 26.

- **The forced case, 20 times at each width:** 40 of 40 red before the fix, and 40 of 40 green after it.
- **The keyboard case, 10 times at each width:** 20 of 20 green.
- **The drawer file alone, 120 cases a run:**
  - five complete runs: four were 120 of 120;
  - one was 119 of 120. The miss was "Open in browser opens one page at the drawer's document and place, after a
    jump", at 390: the popup page did not appear within 30 s. That path follows a fragment link in the frame and opens
    no sheet, so it never reaches the change. The case alone, 5 times at each width: 10 of 10;
  - one more run was cut short when the test slice's memory cap killed its worker, with 112 of 120 passed. It is not
    counted.
- **The comments and compact-head browser files, once:** 173 passed, 1 skipped (the skip was already there).
- **jsdom:** 243 of 243, across `reader-frame`, `reader-bridge`, `docs-drawer` and `sheet-blur-refocus`.
- **Compile checks:** `tsc --noEmit` is clean in `pwa` and in `ui`.
