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
