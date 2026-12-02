# x6-n2-drawer: the session document drawer, build wave 2 (programme wave 80)

The task note for build wave 2 of the session document drawer, for the coordinator to fold into the ledger. Plan:
`docs/superpowers/plans/2026-11-30-docs-session-drawer.md`, "Build wave 2", Tasks 2.0 to 2.8. Spec:
`docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`. Base: `main` at `12d8ed0657` (wave 1, #3940).

## Task 0: the documents, amended before any code

Two commits of their own, before any code:

- Wave 1's leftover words: the position token's absence is a necessary condition only (plan Task 1.2, the real-Chrome
  characterization file's header, the wave 1 note); the wave 1 note's merge sentence (three programme notes; the drawer plan
  is a file of that wave) and its small slips; the provided-host file's first case retitled to what it proves, and its
  teardown also resetting the reader-only state.
- The design's last review's edits, carried as the coordinator accepted them, and what the review of wave 1 left to this
  wave: lost sign-in unmounts the Sheet (spec 7.4; plan Tasks 2.4 to 2.7); what vaul reports about a handle drag (spec 5.2;
  plan Tasks 2.0 and 2.4, from Task 2.0's reading below); a provided host keeps one identity (spec 4.2; plan Task 2.2); the
  call sites wave 1 left unproven (plan Task 2.2 Step 3); a drawer subtree resolves the drawer's host (plan Task 2.5); why
  the reader frame's host-name read and two module-state cells are safe with a drawer (plan, wave 2's preamble); the proof
  lists (spec 6.4 and 11.1); a Close racing a Back (spec 6.4, Later); the scrim in "In short", Figure 3 and the Goal; the
  artifact launch sheet in Figure 6; the held-files tables; two jsdom cases made measurable (plan Task 2.6); the mutant
  anchor's Docs address (plan Task 2.6); the one Back case that leaves the session by design (plan Task 2.7); Task 3.1's
  file list; and review numbers replaced by words in tracked text.

## Task 2.0: what vaul 1.1.2 does (read in `ui/node_modules/vaul/dist/index.mjs`, no code)

Line numbers are that file's. "Up" is vaul's `isDraggingInDirection`.

| Question | Answer | Where |
|---|---|---|
| A tap on `Drawer.Handle`, no snap points | Nothing while `dismissible` (the default); it closes only with `dismissible={false}`. The handle's click waits 120 ms, then `handleCycleSnapPoints` returns. | `handleStartCycle`, `handleCycleSnapPoints` (1547-1563) |
| An upward drag on an untranslated panel | Never starts: `shouldDrag` refuses a drag in the open direction. Root `onDrag` is never called; root `onRelease` is never called (`onRelease` returns at `!swipeAmount`). | `shouldDrag` (1005-1009), `onDrag` (1056), `onRelease` (1229) |
| A downward drag | Root `onDrag(event, fraction)` once `shouldDrag` passes; vaul writes the panel's `translate3d` and the overlay's opacity inline. A release closes on the gesture's average speed over 0.4 px/ms (`VELOCITY_THRESHOLD`) or a quarter of the height (`CLOSE_THRESHOLD`). | `onDrag` (1043-1103), `onRelease` (1231-1271) |
| Order of a close | `closeDrawer` calls `onOpenChange(false)` synchronously, then root `onRelease(event, false)`. A caller that keeps `open` true is left with the panel's transform, the overlay's opacity and the body's `pointer-events: auto`, which vaul never restores. | `closeDrawer` (1173-1177, 884-902) |
| Refusal after open | Drags in the first 500 ms after opening are refused (a bare literal). | `shouldDrag` (988) |
| Pointer capture | `onPress` calls `setPointerCapture` on the pressed element; vaul never releases it or suppresses `click`, so a mouse press and release on the handle is a click whatever moved between them. | `onPress` (968) |
| `handleOnly` | Only `Drawer.Handle` presses and drags; Content's pointer-up still releases, so the handle sits inside Content. The handle is a `div` with `aria-hidden="true"` and no `tabindex`. Caller props are spread after vaul's handlers, so a caller's `onClick`, `onPointerDown` or `onPointerMove` replaces vaul's; capture-phase props are other keys and leave them. | Content (1468, 1500, 1516-1525), `Handle` (1588-1606) |
| Snap points | They translate a full-height panel (`transform` only); nothing writes `height`. | `snapToPoint` (559-587) |
| The scrim | With no snap points the overlay fades in and stays at full opacity; `fadeFromIndex` matters only with snap points. A downward drag fades it inline. | overlay (1395-1402), `onDrag` (1083-1086) |
| `repositionInputs={false}` | Turns off vaul's visual-viewport handler (no inline `height` or `bottom`) and `usePreventScroll`. The Radix modal holds (default `modal`, focus trap, outside pointer events off, `RemoveScroll` on the overlay). | (940, 1115), Radix dialog |
| A height set by style while open | vaul measures the height at press and release and never writes it with `repositionInputs` off. It writes `transform` and `transition` inline from the first drag on, so a height transition in a class is replaced by vaul's inline `transition`. | `onDrag` (1060, 1101), `resetDrawer` (1189-1196) |
| Also | A scrolled ancestor of the handle that is not at its top refuses a drag; the drawer is portalled to the body, so its handle has none. `onAnimationEnd` fires a fixed 500 ms after an open change. | `shouldDrag` (1011-1025), (889-891) |

**What the arm does with it** (spec 5.2 as amended): one `Drawer.Handle` inside the panel, `handleOnly`, `dismissible` left
on. The arm measures every gesture with capture-phase pointer handlers on the handle and takes the tap from the handle's
click, guarded by the movement it measured (its `onClick` replaces vaul's, which does nothing here). At rest, and at a short
window's single stop, it passes no press or move handler, so an upward drag is the arm's alone (to expanded) and a downward
one is vaul's own close. At expanded it passes its own press and move handlers, which replace vaul's, so vaul never presses
there and cannot close; the arm moves to rest on a downward release. Its height transition is carried so vaul's inline
`transition` cannot replace it. This is within the design's last review's remedy (the arm's own pointer reading; vaul keeps
the modal, the portal and the close drag at rest; a movement threshold guards the tap), so no mail was needed before
Task 2.4.

Task 2.0 Step 2 (does the reader keep its place when its frame's height changes) is answered in Task 2.7.

## Task 2.1: the drawer's addresses (`pwa/src/docs/docsDrawerHistory.ts`)

Red first (the module did not exist: the test file failed to resolve it), then 18 passed (18). The typecheck exited 0 and
the ring guards (`server/test/rings/`, 12 files, 135 tests) passed; no ring table needed a row.

## Task 2.2: the drawer adapter (`pwa/src/docs/drawerDocsHost.ts`)

Red first (module not found), then 31 passed. Every case asserts, in a file-level teardown, that no `history` method,
`navigate`, `replaceFragment`, `setPlaceHost`, `setReaderPlaceHost`, `onPop` or `startPlaces` was called. The host is one
object across a re-render and a follow, and a `writeFragment` made before `incomingFragment()` is read answers it. Reviewing
the adapter, one more rule was added red first: each visit forgets only the mount it kept itself, as the page's visit
unregisters only its own host, so a late `end()` of the document before never drops the mount the next document's visit has
kept. The new case was red on the adapter without that rule (1 failed, 31 passed) and green with it: 32 passed (32).

**Step 3, the call sites wave 1 left unproven** (`pwa/test/docs-host-sites.test.tsx`): 17 rows, every one of the plan's 14
sites (the mockup and the day filter split into several rows), each under a fake host of spies with no browser history
written. Each break made one site call `BROWSER_DOCS_HOST.<member>` by name, alone, and was undone before the next; the
source tree's diff was empty after the last:

| Break | Red rows |
|---|---|
| `DocLink`, the fragment arm's `here` | the fragment link (1) |
| `DocsPageLink`'s `follow` | `DocsPageLink` (1) |
| `RowButton`'s `follow` | `RowButton` (1) |
| the index's home row `follow` | the home row (1) |
| `DocImage`, the leaf button's `follow` | the image button (1) |
| `DocImage`, the viewer action's `follow` | Open in viewer (1) |
| the mockup's mark, `here` | the full view's mark (1) |
| the mockup's mark, `setEntryState` | the full view's mark (1) |
| the mockup's Close, `entryState` | both Close rows (2) |
| the mockup's Close, `back` | Close, marked (1) |
| the mockup's Close, `follow` | Close, unmarked (1) |
| the mockup's Full screen, `follow` | Full screen, and the mark (2) |
| `ReaderFrame`, `onExplicit`'s `here` | the explicit place (1) |
| `ReaderFrame`, an in-app link's `follow` | `onLink` in-app (1) |
| `ReaderFrame`, the hash arm's `here` | `onLink` hash (1) |
| `ReaderFrame`, the hash arm's `writeFragment` | `onLink` hash, and the re-open (2) |
| `ReaderFrame`, the re-open's `here` | the re-open (1) |
| `entryOnly`'s `here` | the day filter (1) |
| `entryOnly`'s `setEntryState` | the day filter (1) |
| `entryOnly`'s `entryState` | the mark read, and the move (2) |
| `useReaderOnly`'s host | the day filter, the mark read and the move (3) |
| `useReaderOnly`'s `onMove` | the day filter and the move (2) |

The day-filter row moves the fake's address and fires its move listeners rather than mounting the version page again, which
runs the same read (`entryOnly(true, host)`) the page's mount runs; the file's header says so. With the provided-host and
characterization files, unchanged: 51 passed (17, 8, 26). The typecheck exited 0.

## Task 2.4: the Sheet's `stops` arm (`ui/src/primitives/sheet.tsx`, `pwa/test/sheet-stops.test.tsx`)

Red first: `Tests 49 failed | 4 passed (53)`. That run's module spy on `vaul` could not register (the test setup loads the
design system, and so vaul, before any test file's mock), so the cases that read the handle's props were rewritten as
behavioural ones; then 52 passed (52). Three mutants, each alone, then restored and diffed identical:

| Mutant | Red cases |
|---|---|
| an `onPointerDown: undefined` key passed to the handle at rest (the key's presence replaces vaul's press) | 3 |
| `handleOnly` off and `repositionInputs` on | 4 |
| `returnFocus` read from the open render, not through the ref | 1 |

Every existing Sheet file ran unchanged and passed: `sheet-focus` 17, `sheet-footer` 13, `sheet-full-chrome` 4,
`sheet-handle-only` 5, `sheet-keyboard-once` 2, `sheet-motion` 6, `sheet-ring-room` 2, `sheet-trap-hide` 73,
`sheet-desktop-arm` 18, `tap-targets` 108; `sheet.test-d.tsx` passed in the typecheck. Thirteen design-system guard files
passed (199). The app's typecheck and the design system's `npm test` exited 0. In `server/test/single-definition/`, 1774 of
1775 passed in the batch; the one red, `advance-switches` ("the pin scan parses only the test files that spell a W1a
basename"), passed alone (53 of 53), and this wave touches nothing it reads.

As built (the plan's Task 2.4 says the same): `Sheet` hands a `stops` caller to its own render (`StopsSheet`) and every
other caller to the unchanged body (`PlainSheet`); the arm takes one input beyond the spec's list, `keyboardInset`, because
the design system cannot import the app's keyboard hook; a tap is a gesture of at most 10 px, a stop move a release 40 px
past its press; the height transition is an important `transition-property` listing `transform` and `height`, so vaul's
inline transform transition survives (the height then moves on the motion tokens' spring curve, which Task 2.7 looks at).

## The merge of `main` (the coordinator's direction, after the rebrand's second phase landed)

`origin/main` at `7ce61d5395` merged with no conflict (526 files, the design system's new import name). The lockfiles
changed, so the design system and the app were installed again from them. This wave's new code imports the new name
(`@overlord/ui`); files the sweep skipped keep the old name, which a later sweep owns. After the merge, each passed alone:
`sheet-stops` 52, `drawer-docs-host` 32, `docs-host-sites` 17, `docs-drawer-history` 18, `docs-host-provided` 8,
`sheet-focus` 17, `ui-package-names` 5; the typecheck exited 0.

## Task 2.3: the drawer entry (`pwa/src/session/drawerEntry.ts`, `pwa/src/lib/router.ts#pushHereWith`)

Red first: `drawer-entry` failed to load (the module did not resolve); `router-push-here` 4 failed (4) (`pushHereWith is not a
function`). Then 12 and 4 passed. The decider reads the token alone (two `@ts-expect-error` calls that pass an address, and
its arity); an array state carries no token, as the dispatcher and the push read it. The push keeps the address, drops the
session entry's `docsIdx` and `docsPlace`, is numbered by the synthetic pop above the session entry, runs the subscribers
once and starts no view transition; a refused `pushState` throws to its caller. Unchanged: `router-location` 17,
`reader-places` 129. The typecheck exited 0; `server/test/rings/` (138) and `server/test/single-definition/` (1775) passed.

## Task 2.5: the drawer (`pwa/src/docs/DocsDrawer.tsx` and its words and stylesheet)

`docs-links` was red first on the fragment `href` (6 failed, 58 passed) and green after the `DocLink` change (64). The new
`docs-drawer` file (26 cases) was written after `DocsDrawer.tsx`, so it has no recorded red of its own; its mutants stand in
(a departure from the plan's order, which the coordinator records with no number after the review of wave 2; the plan's Task
2.5 Step 1 says so):

| Mutant | Red cases |
|---|---|
| the drawer's `DocsHostContext` provider removed (a drawer subtree with no provider gets the browser adapter) | 7 of 26, among them "a link followed inside writes no browser history" |
| the reading portal given back on the drawer (`portal` left on) | the external-link sheet's case |
| the give-back ignoring `suspended` | the suspended case (it first passed with no opener; a connected opener was added to the case, which then went red) |

The suspended case moves focus into the drawer first (Expand), then mounts an `autoFocus` field and suspends in one render,
waits for the dialog to be gone, and reads the field as the active element; clearing it renders the Sheet again at the same
address and the expanded stop. Unchanged, each alone: `docs-screen` 142, `docs-own-tab` 71, `reader-mode` 60, `reader-frame`
91, `reader-mode-mount` 71, `docs-host-provided` 8, `docs-host-sites` 17, `docs-host-boundary` 3, `docs-desk-head` 47,
`docs-compact-head` 57, `docs-layout-row` 14, `docs-tab-links` 27. `docs-host-characterization`: 25 of 26; its fragment
click case pins the drawn `href` attribute (`#sec`), which the plan's change of the fragment arm turns into the address plus
the fragment (the same absolute address on the page). That one expectation was put to the coordinator, who ruled that the
plan decides it (one rule for the component, on the page and in the drawer): it was changed alone, with a comment saying the
attribute moved by design, and the file then passed 26 of 26; the real-Chrome characterization file's code and expectations
are unchanged (Task 0 changed its comment lines only, three out and four in, wave 1's leftover words). The
ruling's three conditions: (1) the address includes the query: `docs-links`' same-page table already reads a page opened
with a ref or view query and pins path, query and fragment (its title, which still said "the bare fragment", now says so);
(2) a search of `pwa/src` and `ui/src` (scripts, components and stylesheets) for anything that selects or tests a link by an
href starting with `#` (`href^=`, `[href="#`, `startsWith('#')`, `charAt(0)`, `getAttribute('href')`, an anchor's `.hash`):
two hits read such an href, `lib/printAllow.ts` (the print tree, built from the renderer's own HTML through
`readerRenderJob.ts`, never from the reader's rendered links) and `docs/mockup/exportMockup.ts` with the mockup's click
guard (`mockup/policy.ts`) and census, which read a mockup's own HTML; `review/main.ts` reads the review page's. None reads
`DocLink`'s drawn attribute, so nothing keys on it; (3) Task 2.7 clicks a fragment link on the Docs page itself. The typecheck exited
0; `server/test/rings/` and `server/test/single-definition/` passed (66 files, 1913 tests). A local copy of the adapter's href
splitter in `DocsDrawer.tsx` was folded back onto the adapter's, exported (one splitter).

## Task 2.6: the opener, the session screen and the link seam

The session screen was held by the overview card's wave. Its packet (seven hunks against `main` at `7ce61d5395`, 21 lines
in and 4 out) went to the holder after the two coordinators agreed the terms (the holder's lines win, the second lander
re-places its own), and was applied byte for byte after the holder's yes. Five of the seven hunks only add: the imports, the
opener's provider (two hunks, no re-indent), the region attributes on the `.chat` element and the drawer's mount after
`TerminalDrawer`. The other two remove four of `main`'s lines between them (corrected after the review of fix round 1, which
counted them): the keyboard flag's hunk rewrites the tail of `useKeyboardInsets`' doc comment, its exported signature and its
body, and the hook call's hunk rewrites `const kbInset = useKeyboardInsets();`, which becomes three lines. None of the four is the
overview card wave's (they date from the header and keyboard work), and the keyed `chat` and `OverviewCard` children keep
their order. The drawer's state machine lives in a file
of this wave's own (`pwa/src/session/useSessionDocsDrawer.ts`), so the screen takes one hook call, the opener's provider,
the drawer's mount, the region attributes on the `.chat` element itself and the keyboard flag. `useKeyboardInsets`, the
screen's own wrapper, takes an optional `active` (default true); the shared `lib/keyboard.ts` already took it and is not
edited, so every other caller is unchanged. Ctrl or Cmd+K is one check in `useShortcuts`.

`pwa/test/docs-drawer-seam.test.tsx`: 40 cases, green, written after the code (the same recorded departure as Task 2.5's;
the plan's Task 2.6 Step 1 says so); its mutants, each alone and undone:

| Mutant | Red cases |
|---|---|
| the opener consulted before the Docs host in `useTabLink` | "under a Docs host a plain click follows in the host, not the opener" (1) |
| the close's latch removed | the scrim heard twice, and two closes in one tick (2) |
| the mount step-off's latch removed | the step-off under StrictMode (1) |
| the pop subscriber's `step-off` removed | Forward onto a dead entry (1) |
| the pop subscriber's `close` removed | Back closes with no history call, and Back while suspended (2) |
| the drawer check removed from `useShortcuts` | both Ctrl+K cases (2) |
| the keyboard inset not read as 0 while open | the keyboard case (1) |
| `suspended` forced false | the three sign-in cases (3) |

Two stand-ins: `DocsDrawer` is wrapped through a module mock only to pass its test seam (the screen passes none), and a
session sheet holding one `useTabLink` anchor at a Docs address stands in for "a Docs link inside another open sheet",
because no session sheet draws a Docs anchor in wave 2 (the menu's Docs item is a command, wave 3). The "Escape never
interrupts the turn" case would pass without the drawer too (the interrupt already stands down under any open dialog): a
regression pin with a control, not a drawer red. Unchanged, each alone: `chat-links` 43, `session-flows` 13,
`session-actions-sheet` 77, `docs-tab-links` 27, `docs-own-tab` 71, `command-layer` 65, `ask-shortcuts` 19,
`fleet-characterization` 2, `instrument-shell` 54, `docs-drawer` 26, `header` 107; with the screen's hunks also
`control-census` 13, `role-census` 10, `focus-ring` 11, `tap-targets` 108, `session-screen-refusals` 33,
`session-screen-worktrees` 5. The typecheck exited 0.

## Task 2.7: the browser proof (`pwa/browser/docs-drawer.browser.test.ts`, `pwa/browser/chat-links.browser.test.ts`)

72 cases: the whole battery at 390 px (Refined, light) and 1280 px (Instrument, light), and the opening, stops and scrim cases
also at 390 px Instrument and 1280 px Refined in the dark (Phosphor) theme. `chat-links.browser`: only its document-path case
(it now pins the drawer at the session's branch and an unmoved address) and the header sentence about it changed. It includes
the coordinator's step on the Docs page itself: a same-page fragment link scrolls in place, adds no entry, and its `href`
resolved against the page is the page's address plus the fragment.

The first runs were red on two cases at both widths, and one of them was a real defect of the arm:
- **A mouse drag from expanded lost its release once the pointer crossed into the reader's frame** (the last move seen at
  y=166 with the frame from y=180, no release within 1.5 s; a touch drag and a release over the head were fine). Fixed in the
  arm: the body leaves the hit test while a handle gesture is live, set on the element so no render falls mid-gesture (a
  render through state made vaul measure the panel at expanded, which two existing cases forbid, and they went red until the
  state was replaced by the element). jsdom: two new cases, red on the arm without it (with a third that the same fix
  covers: a cancel or a lost capture ends the gesture), 54 green with it. The browser case is green since.
- **A touch scroll over the frame did nothing** was not a defect: Chrome's synthesized touch scroll gesture scrolls nothing
  in the headless build, not even a plain scroller on a page with no drawer, nor the frame on the Docs page. An override of
  the panel's `touch-action` that seemed to fix it had been read after an earlier mouse-wheel scroll; a detour that set the
  panel's `touch-action` to `auto` was reverted. The case now sends real touch events (`Input.dispatchTouchEvent`): the
  frame scrolls about 1000 px in the drawer, and the stop and the session stay.

Then three runs in a row: 72 passed (72), three times (340 s, 350 s, 389 s); `chat-links.browser` 14, `browser-dist` 21.
Those three runs are the worker's own and were not repeated by the review; the review of wave 2 measured 72 of 72 in one
run of the whole browser suite at `b1efc12d3c`.
Earlier, each alone and with the same code: `docs-host-characterization.browser` 2, `reader-places.browser` 10,
`docs-own-tab.browser` 17, `docs-compact-head.browser` 160 (1 skipped).

Measurements: the rest height is 557 px at 390 px and 594 px at 1280 px (66 % of each viewport, rounded, exactly);
expanded reaches 24 px from the top (`--safe-top` plus `--sp-6`); the height animates on the motion tokens' spring curve and
overshoots by about 5 px each way (5.2 to 5.7 px), a device look. **Task 2.0 Step 2:** the reader keeps its place when the
frame's height changes: from rest to expanded and back after a jump, the frame's scroll stayed at 3559 (390 px) and 3571
(1280 px) with the same top block.

Mutants, each alone and undone:

| Mutant | Red cases |
|---|---|
| the drawer adapter's `follow` calls `navigate` | no other entries (`the entry count: expected 4 to be 3`), open, follow inside, then Back; Open in browser after a followed link; sign-in |
| the pop decider answers `stay` whenever the drawer is open on a session address | open, then Back; open, follow inside, then Back; Back while suspended |

Observed, not this wave's: the plain view's headings carry no ids, so a heading fragment link scrolls nothing there, on the
Docs page and in the drawer alike (the cases use the document's footnote, which has one).

## Task 2.8: the whole suites

On `c25902a265` (the build complete, after the last merge of `main` at `7ce61d5395`), each run through the fleet wrapper with
two workers; memory pressure (some, avg10) 0.00 to 1.78; no run killed.

- jsdom, 8 shards: 746 files, 24733 tests passed, 2 skipped, and **1 failed**: `contrast.test.ts`, "every stylesheet under
  src/ is audited > discovers them from disk rather than from a list" (`expected [ …(64) ] to deeply equal [ …(63) ]`), red
  alone twice: the new `docsDrawer.css` was not on the audit's list. **A real red of this wave**, so the suite line is `red`,
  failure `shallow`. Fixed by listing it (layout only, no colour of its own): 383 passed.
- The design system's `npm test` and the app's typecheck exited 0.
- Browser, 16 shards: 149 files. Three files were red in their shards, none touched by this wave, each green alone:
  `docs-review` (shard 7; its fast-taps restore case timed out at 46 s, a timing case known to be load-sensitive; alone 12),
  `delegation-adopt-card` (shard 10; a focus read that timed out; alone 36), `programme-box` (shard 10; a 20 s selector wait;
  alone 60). Every `sheet-*` browser file (`sheet-desktop-arm`, `sheet-focus-ring`, `sheet-footer`, `sheet-stack-hide`) and
  `refined-bar` passed unchanged.

## For the coordinator to raise, and the follow-ups

- **Device items** (a real phone; jsdom and an emulated touch prove none of these): the handle's drag against the document's
  scroll, the keyboard up in the frame's search, the safe areas, Open in browser from the installed app, and whether the
  5 px spring overshoot of the height reads well.
- **Follow-ups:** `inAppClick` onto the shared `lib/plainClick.ts` once its file is free; every modal sheet hides the sign-in
  cover the way the drawer would have (spec 7.4, outside this programme); the plain view's headings have no ids (above).
- **The stops arm takes the Sheet focus fix's timing (D-9224): done in this wave** (`b52c37c50a`, after the merge below).
  A Sheet opened over another open Sheet moves its focus at Radix's open-autofocus time; `StopsSheet` now passes the hook's
  open-autofocus handler, as the plain Sheet does. Red first: the two new `sheet-stops` cases, a stops sheet opened over an
  open sheet (drawn inside it and beside it) takes the focus and keeps it with the opener not focused again, failed with the
  prevent-only handler (2 failed, 56 passed) and pass with the hook's (58 passed). Their mirror, a plain sheet opened over
  the open stops sheet takes the focus and closing it gives the focus back into it, passed before and after.

## The second merge of `main` (`a2af1d0f24`, the coordinator's conflict ruling)

The hand-off tip `45058ee58d` conflicted with `main` at `a2af1d0f24` (#3957) in `ui/src/primitives/sheet.tsx` only:
`git merge-tree --write-tree --name-only --no-messages HEAD a2af1d0f24` exited 1. The merge commit `936bc800f8` has parents
`45058ee58d` and `a2af1d0f24`. In the focus hook, `main`'s signature, return shape (`{panelRef, openAutoFocus}`),
`overAnOpenLayer` helper and doc stand as `main` has them. Of this wave's lines, these moved onto them:
- the react imports are the union (`useMemo` from `main`; `useState` and the pointer event type from this wave);
- the optional third parameter `returnFocus` and its doc paragraph now sit on `main`'s signature, and the doc paragraph is
  the last paragraph of the hook's doc, above `main`'s helper;
- the effect's deps keep `returnFocus`, on `main`'s `panelRef` line;
- in the merge commit, `StopsSheet` changed only to compile: it destructured `panelRef` from the hook's answer and kept its
  own prevent-only open-autofocus handler. The handler change is the commit of its own above.

Measured on the branch's tree after both commits: the design system's and the app's typechecks exited 0; every `sheet-*`
jsdom file, `docs-drawer`, `docs-drawer-seam`, `docs-drawer-history`, `drawer-docs-host`, `drawer-entry`,
`router-push-here` and `docs-host-sites`, 18 files, 354 passed; `contrast` alone, 383 passed. In real Chrome:
`docs-drawer.browser`, 72 passed. One assertion was added to its external-link case: after that sheet closes over the
drawer, the focus is back in the drawer, never in the session behind. Also in real Chrome, nine files, 225 passed:
`sheet-desktop-arm`, `sheet-focus-ring`, `sheet-footer`, `sheet-stack-hide`, `confirm-focus`, `content-focus-ring`,
`page-head-focus`, `refined-bar` and `chat-links`.

The coordinator's three focus situations:
- A sheet opened over the open drawer and closed gives the focus back into the drawer. Covered in Chrome (the external-link
  sheet) and in jsdom (the mirror cases).
- The drawer opened while a sheet is open: no path in the app reaches it today. The session menu's Docs item runs its
  command and moves the tab (wave 3's), and the session actions sheet's Docs row is the fleet screen's, outside a session.
  The jsdom cases above cover the arm.
- Closing the drawer gives the focus to the link that opened it, or to the chat region. This is unchanged, and covered by
  the drawer browser file's Escape and close cases.

## Fix round 1: the review of wave 2 (`b1efc12d3c`), by the coordinator's rulings

Each finding, and what changed:

- **F1, a refused push.** A browser may refuse `pushState` (a SecurityError; the rate limit this line once named was never
  measured, and build wave 3 dropped it). The hook only logged, so a close
  stepped Back off the session's own entry and a leave replaced it. Now the drawer still opens, with no entry, and a close or
  a leave asks the decider whether the entry shown is the open drawer's (`drawerEntryOnClose`, `drawerEntryOnLeave` in
  `drawerEntry.ts`), read from the entry's token after the push, never from the call returning (it can throw after writing
  the entry). With none on top a close makes no history call and a leave pushes. The browser's own Back in that state leaves
  the session, and the pop closes the drawer with it; the hook's comment says so.
  - Red first, in jsdom: the seam cases for a refused push's Close, Escape and scrim (3) and its leave (1) failed on the old
    hook. The throw-after-written case and the leave control passed before and after.
  - Mutants, each alone: a close that always steps back, 3 red; a leave that always replaces, 1 red.
  - In Chrome, a refused push opens the drawer with no entry, and its Close leaves the history as it was, at both widths. A
    close that always steps back turned it red: the tab left the session for the page before it.
- **F4, a second opening shows its document.** A second opening while the drawer stands shows the new document in the same
  drawer under the same entry, as a follow inside the drawer, and the first opener keeps the give-back.
  - The seam case was red first: the second document was never shown.
  - Mutants: the reuse branch deleted (the reviewer's, which no case caught before), 1 red; the drawer's follow removed,
    1 red; the give-back moved to the second opener, 1 red.
  - No person can reach it before wave 3: the open drawer is modal, and no command consults the opener yet.
- **F2, the order of Tasks 2.5 and 2.6.** Ruled as built, with no number. The plan's Task 2.5 and 2.6 Step 1 and its
  Deviations section say what happened, and the coordinator ledgers it as a departure from the plan's order.
- **F3, the pull request body.** It now says which suites ran at which tip, gives `sheet-stops` as 58 cases, and states vaul's
  real close rule: past about 0.4 px/ms average speed or a quarter of the height.
- **F5, the chat region.**
  - `chat.css` turns base.css's ring off the chat root, as shell.css and fleet.css do. The file is under the overview card's
    next wave's claim, whose holder agreed these seven lines; they were applied byte for byte.
  - A Chrome case (the link gone, Escape) asserts the region takes the focus with `outline-style: none`. It went red with the
    rule removed (`solid`).
  - The label is unchanged: spec §6.3 fixes it ("an accessible name from the session's display name"), so this round
    changes nothing there and tells the coordinator.
- **F6 and F7, the note's words.** Task 2.6 above now gives the session screen's hunks exactly. Task 2.5 says the Chrome
  characterization file's comments changed in Task 0 and nothing else did.
- **F8, the call-site table.**
  - Its DocLink row reads the drawn address too, and a new row, "the visit is opened for the host's here()", holds the reader
    frame's visit document.
  - Each break (the site reading the page's address by name), alone: 1 red in its own row of 18; restored.
- **F10, the mount step-off.** It asks `drawerEntryOnPop`; the hook decides nothing.
- **F11, one rest share.** `SHEET_REST_SHARE` is exported from `@overlord/ui`, and the drawer's too-short test subtracts the
  keyboard's inset as the arm does. A case with a 300 px keyboard on a 768 px window was red first (rest, not expanded).
- **F12, the give-back's middle choice.** The plan's give-back text gains the element focused when the opening mounted.
- **F13, a wait that could not throw.** The Escape case now waits for the reader mount's promise, after which the visit has
  kept the mount.
- **F14, the opener's header.** It says `useTabLink` alone consults the opener today.
- **F15, the suspended Back.** "Back while suspended" asserts the forward step-off as every other close does.
- **F16 and F17, as the reviewer measured.**
  - F16: a Close and a re-open in one task end with the drawer closed and the entry as before the open. The re-open is lost,
    and no person can click inside that window.
  - F17: the three runs of Task 2.7 are the worker's own; the review measured 72 of 72 in one run.
- **F9** stays the recorded follow-up below (`inAppClick` onto `lib/plainClick.ts`).

Measured on the round's tree, through the test slice:
- the design system's and the app's typechecks exit 0;
- in jsdom, every `sheet-*` file, `docs-drawer`, `docs-drawer-seam`, `docs-drawer-history`, `drawer-docs-host`,
  `drawer-entry`, `router-push-here`, `docs-host-sites`, `docs-host-provided`, `docs-host-characterization`, `docs-links`,
  `chat-links`, `session-flows` and `docs-tab-links`: 24 files, 550 passed. `contrast` alone: 383 passed;
- in real Chrome, `docs-drawer.browser`: 76 passed (72 and four new cases: F1 and F5 at both widths). Also
  `content-focus-ring`, `chat-links`, `sheet-desktop-arm`, `sheet-focus-ring`, `sheet-footer`, `sheet-stack-hide`,
  `confirm-focus`, `page-head-focus` and `refined-bar`: 9 files, 225 passed.

## Fix round 2: the merge queue's ejection, a sheet that lost the focus to the reader frame

The merge queue ejected the accepted tip on the browser suite's first shard: at 390 px, refined, light, the case "Escape
closes the external-link sheet first, then the drawer" waited 10 s for the sheet to hold the focus, and it did not. The
same case passed at 1280 px in the same job, and the next case, with the same click, passed at 390 px.

**The cause.** A click in the Docs reader's frame (a sandboxed `srcdoc` frame that Chrome runs in its own process) gives
the frame the focus at its mousedown, and the page hears of that from the browser asynchronously. The two orders, from a
page-side and a frame-side record on one clock:
- **Usually (every passing run):** frame mousedown and focus, then about 1 ms later the page's focusout to no target and
  its window blur, then the frame's click; the frame's link message opens the external-link sheet, Radix fires the
  panel's mount autofocus, and the panel takes the focus (the page's window focus, the panel's focusin, the frame's blur).
- **The failure:** frame mousedown, focus and click; the sheet opens and the panel takes the focus; THEN the page's
  focusout from the panel to no target and its window blur. The browser applied the frame's mousedown focus after the
  page had moved the focus into the sheet. The iframe is the page's active element, and the frame keeps the focus.

Radix's focus trap ignores every focusout with no related target (a tab or window switch looks the same to it), so
nothing took the focus back: the sheet stood open while Escape and Tab went to the frame.

**Not the browser's version.** The queue's browser is Chromium 158.0.8127.36, and the local leg's is Chrome for Testing
153.0.8010.12. Chrome for Testing 158.0.8127.36 was downloaded from its official distribution into the session's temp
root only (`chrome-linux64.zip`, 208062943 bytes, sha256
`dba9cc838e1ce269c33ea68170881127bd15d078fc3ca5891c90802819a4d7c7`; the test driver's own pinned build, 156, was not on
the box) and removed after the measurements. The natural race came once in about 47 runs on 158 and once in about 72 on
153 (CPU throttle at 1, 4, 6 and 20 times, the page's main thread held over the click, fresh sessions of the case's own
steps), and once more on 153 at a new case's first focus check. Every failure showed the second order.

**On `main` without the drawer: yes.** The plain Docs page runs `main`'s own reader frame, `ReaderLinkSheet` and plain
Sheet, which this branch does not change. With the order forced there, the sheet loses the focus the same way. The drawer
only changes when the focus moves into a sheet over an open sheet (D-9224), not whether a late blur can take it.

**Who can meet it.** Anyone whose click in the reader frame opens a sheet while the browser's notice lags behind the
frame's message. A synthetic click leaves the notice about 7 ms. A person's click has its mousedown-to-mouseup gap
first (tens of milliseconds to over a hundred), so for a person the browser must lag beyond that: rare, possible on a busy
device. A pointer user is unaffected. A keyboard user has the sheet open with the keys in the frame. The frame never calls
`focus()` itself (measured).

**Ruled out first** (70 runs on 153 without a failure): the frame taking the focus back by script; the autofocus event not
firing; the "over an open layer" test misreading at the ref; `inert` (only reader mode sets it, and the drawer never uses
it); the drawer's own trap (Radix pauses it before the new panel's autofocus).

**The fix, in the shared hook with its owner's agreement** (`ui/src/primitives/sheet.tsx`, `useSheetFocus`). While a sheet
is open, the hook listens for the window's blur. When the active element is then an iframe outside the panel and this panel
is the topmost open dialog (`topmostLayer`), it focuses the panel again at the next animation frame. It checks the same test
again there, and it never uses the path that records an opener, so the give-back still goes to the opener. A second blur
before that frame replaces it, and the sheet's close cancels it: once per blur, no retry. The open-autofocus timing and the
stacked-sheet focus are untouched. Why the next frame, measured in real Chrome on the forced order:
- the panel focused inside the blur handler, or in a microtask of it: the panel becomes the page's active element, but the
  frame still reads as focused and Escape does not close the sheet;
- at the next animation frame, or in a zero-delay timeout: the frame reads as unfocused and Escape closes it.

The first version focused inside the handler and passed a check that read the page's active element alone. The check now
asks the frame too, which turned that version red, and the next-frame version green.

Every Sheet is modal (both arms mount vaul's `Drawer` with its default; nothing in the app or the design system passes
`modal`), so no sheet lets a person focus a frame outside it on purpose, and the hook never fights such a choice.

**Tests**, in `pwa/browser/docs-drawer.browser.test.ts`:
- **The queue's case** carries a diagnostic, test-only: when the sheet does not hold the focus within the same 10 s poll,
  with no retry, the failure names the page's active element, whether the page and the reader frame each read as focused
  and visible, the frame's active element, and both focus records in order. It caught the first local failure. The sheet
  holds the focus when its element is the page's active one and the frame does not read as focused.
- **Red first, with the order forced:** the external-link sheet over the drawer, and the same sheet over the plain Docs
  page. Once the sheet holds the focus, the frame focuses its link under the test's user activation, which reaches the
  page as the same events as the late notice. Over the drawer, the case then closes the top sheet with Escape, and the
  focus goes back into the drawer under it.
- **Controls:**
  - a frame inside the open drawer keeps the focus a click gave it;
  - after the sheet is cancelled, the drawer's frame keeps a focus it takes;
  - a switch away and back moves no focus. Headless Chrome sends a page no blur on a switch (measured), so the case sends
    the window's blur and focus itself.
- **No "closing" case:** the reader's sheets leave the page in the first animation frame after their close (measured), so
  no sheet outside a frame is ever mounted and closing. The listener also ends with `open`.

**Measured on this tree**, through the test slice, at `f391689ca0` on #3967's branch (the next-frame fix, before the squash;
the commits after it change only this note and move two helpers, below), each of the four counts that follow the typechecks:
- the design system's and the app's typechecks exit 0;
- the queue's case, 50 times on Chrome 158 with the fix: 50 passed (against about 1 in 47 failing without it); the fifty
  ran through a repeat count set on the case in the working tree for that run only, never committed;
- in real Chrome 158, `docs-drawer.browser` whole: 86 passed (76, the forced pair and the three controls at both widths);
- in jsdom, 62 files, 2294 passed: `abandon-sheet` 78, `account-pool-sheet` 16, `add-project-sheet` 42,
  `add-workspace-sheet` 36, `archive-conflict-sheet` 29, `archive-sheet` 53, `artifact-sheet` 57, `chatgpt-sheet` 44,
  `connect-sheet` 41, `dialog-sheet` 161, `docs-drawer-history` 18, `docs-drawer-seam` 48, `docs-drawer` 27,
  `docs-export-sheet` 21, `docs-share-sheet` 24, `drawer-docs-host` 32, `drawer-entry` 17, `drawer-keybar` 153,
  `drawer-model-equals-capture` 72, `drawer-paste` 56, `drawer-synthetic-screens` 38, `drawer-view` 44,
  `drawer-window-sized` 13, `focus-ring` 11, `group-abandon-sheet` 13, `keep-run-sheet` 6, `landing-withdraw-sheet` 20,
  `lift-cap-sheet` 13, `models-sheet-words` 44, `models-sheet` 101, `move-sessions-sheet` 20, `new-session-sheet` 59,
  `overturn-sheet` 14, `overview-card` 35, `overview-handle` 11, `overview-placement` 9, `overview-sections` 37,
  `pool-sheet` 26, `pr-sheet` 66, `quick-confirm-focus` 6, `reap-sheet` 94, `reauth-sheet` 41, `remove-sheet` 11,
  `rename-sheet` 42, `resume-sheet` 54, `secret-field-sheets` 10, `session-actions-sheet` 77, `sheet-desktop-arm` 18,
  `sheet-focus` 17, `sheet-footer` 13, `sheet-full-chrome` 4, `sheet-handle-only` 5, `sheet-keyboard-once` 2,
  `sheet-motion` 6, `sheet-ring-room` 2, `sheet-stacked-focus` 7, `sheet-stops` 58, `sheet-trap-hide` 73,
  `sign-in-sheet` 19, `swap-sheet` 62, `update-move-sheet` 52, `whats-new-sheet` 16;
- in real Chrome 158, 23 files, 467 passed: `abandon-sheet` 24, `add-project-sheet` 7, `archive-claims-sheet` 32,
  `chat-links` 14, `chatgpt-sheet` 32, `confirm-focus` 16, `connect-sheet` 20, `content-focus-ring` 32,
  `drawer-prompt-glyph` 16, `model-sheet-labels` 16, `models-sheet-anthropic` 3, `models-sheet` 8, `overview-card` 24,
  `overview-phone` 8, `page-head-focus` 16, `reauth-sheet` 20, `refined-bar` 29, `remove-sheet` 16,
  `sheet-desktop-arm` 40, `sheet-focus-ring` 32, `sheet-footer` 36, `sheet-stack-hide` 10, `sign-in-sheet` 16.

**The owner's addition.** The two helpers, `overAnOpenLayer` and `topmostLayer`, moved above the hook's long comment ("THE
SHEET OWNS FOCUS"), so the comment sits directly above `useSheetFocus` again. It is a pure move, in a commit of its own:
the lines removed and the lines added are the same lines.

**The drawer's browser file, run alone on the local Chrome 153**, each run building the app from the tree:
- Ten times alone. Run 1 built at `9d2a8f1378`, before the move; runs 2 to 10 built at `acdf6ea434`, after it. The move
  changes nothing that runs.
  - Runs 2 to 10: 86 of 86 each.
  - Run 1: 85 of 86. "Open in browser opens one page… after a jump", at 390 px, waited 30 s for the new page and none
    came. The hook cannot act in that case: the drawer is the only sheet, and the iframe that takes the focus at the
    "part 20" click is inside the drawer's own panel, so the listener returns at its first test. That case passed in the
    other 12 runs, and in every earlier run of this file recorded in this note and in the merge queue's log.
- Three times under a 4-times CPU throttle (set on every page the file opens, through the DevTools protocol), at
  `acdf6ea434`: 86 of 86 each, at about 9 minutes a run against about 7.5 alone.

At the final code (`acdf6ea434`), the design system's and the app's typechecks exit 0, and in jsdom `sheet-stacked-focus`
(7), `sheet-focus` (17) and `sheet-stops` (58) pass. The commits after it change only this note.

**The owner's question: a frame queued, and the tab hidden before it runs.** A view, not a case.
- A hidden tab runs no animation frames, so the refocus waits until the tab is shown again, and then asks its test again
  (the sheet still open, the active element an iframe outside the panel, the topmost open dialog).
- If the sheet closed while hidden, the close cancelled the frame. If anything else took the focus meanwhile, the test
  fails and the frame does nothing.
- If nothing changed, the browser puts the focus back in the reader frame as the tab returns, and the queued animation
  frame then gives it to the sheet. That is the state the sheet should be in.
- (Corrected after the review of fix round 2: a last bullet here said a switch away with the animation frame queued blurs
  the page's window again. It does not: the reader frame holds the focus by then and the page's window is already
  blurred, so the switch blurs the frame's window, and the one queued animation frame waits. At most one animation frame
  per blur of the page's window, with no loop.)

**Four 90-second waits for the drawer's reader**, in about 150 probe runs, apart from the focus:
- two on Chrome 153, in one run where the test slice's memory cap killed a process (CPU x1 and x4);
- one on Chrome 158 at a 6-times CPU throttle;
- one on Chrome 158 whose drawer opened unthrottled, in a run with no memory-cap kill, on a box shared with other
  sessions' test runs.

None was in the queue's log, and none came in the runs after.

## Deviations and notes for the ledger

- No deviation number was needed. Against the plan as merged, these are as-built details the plan now names: the `stops`
  arm's `keyboardInset` input (the design system cannot import the app's keyboard hook); `DocsDrawer`'s `open.token` and
  its test seam, and the drawer holding its own stop; the session screen's state machine in its own file,
  `pwa/src/session/useSessionDocsDrawer.ts`; the body out of the hit test during a handle gesture.
- One ruling of the coordinator's: the fragment link draws the host's address plus the fragment on the page too, so wave
  1's jsdom characterization file changed one expectation (above, Task 2.5).
- One departure from the plan's order, recorded with no number by the coordinator's ruling on the review of wave 2:
  `docs-drawer.test.tsx` (Task 2.5) and `docs-drawer-seam.test.tsx` (Task 2.6) were written after the code, and their
  mutation rows stand as the proof. Fix round 1's new cases ran red first, except its controls (the throw after the
  entry was written, and the leave with the drawer's entry on top), which passed before and after the fix, as controls do
  (corrected after the review of fix round 1).
- Fix round 2 changes the shared sheet focus hook (`useSheetFocus`, whose open-autofocus timing is D-9224's) with its
  owner's agreement, given through the coordinator. The change adds the next-frame refocus and `topmostLayer`; the owner's
  lines are unchanged. The defect it fixes is on `main` without the drawer too.
- The plan and this note are edited by several commits of this branch; the head commit of the push carries `Ledger-Edit:`.
