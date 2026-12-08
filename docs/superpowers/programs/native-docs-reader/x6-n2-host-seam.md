# x6-n2-host-seam: characterize, then the Docs host seam (session drawer build wave 1; programme wave 78)

The task note for build wave 1 of the session document drawer, for the coordinator to fold into the ledger. Plan:
`docs/superpowers/plans/2026-11-30-docs-session-drawer.md`, "Build wave 1", Tasks 1.1 to 1.5. Spec:
`docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`, sections 4 and 11. Nothing a person can see changes:
no drawer, no Sheet arm, no session screen change, no link hook's opener arm (wave 2).

Base: `main` at `8e426171ab`. Commits, in the plan's order: Task 1.1 (jsdom characterization), Task 1.2 (real-Chrome
characterization), Task 1.3 (the guard, red), Task 1.4 (the port, the adapter and the moves), a fix to the Task 1.2 file
(below), one merge of `main` at `0482483665` (which holds this plan and spec), the plan's wave 1 amendments, and this note;
then fix round 1's three commits (the provided-host file and the two repaired characterization cases, the plan's and the
browser file's wording, and this note's corrections).

## What changed

- `pwa/src/docs/docsHost.ts` (new, L4: a type and a React context, imports no adapter): `DocsHost` with its nine members
  exactly as plan Task 1.4 gives them (`here`, `incomingFragment`, `follow`, `back`, `writeFragment`, `entryState`,
  `setEntryState`, `onMove`, `openVisit`), and `DocsHostContext` (default `null`: none provided). The two names it takes
  from `reader/places.ts` (`Places`, `startPlaces`) are a type-only import.
- `pwa/src/docs/browserDocsHost.ts` (new, L4): `BROWSER_DOCS_HOST` forwards each member to the function the reader called
  before, with the same arguments (`follow` passes its options on exactly as given, and calls `navigate(href)` alone when
  it has none), and `useDocsHost()` (the provided host, else `BROWSER_DOCS_HOST`).
- `pwa/src/docs/reader/layoutPref.ts`: `setReaderLayoutAddress(read | null)` and its getter `readerLayoutAddress()`, a module
  slot of `readerLayoutHandle.ts`'s shape. `chooseReaderLayout(layout)` keeps its one argument and records the slot's
  answer, or, empty, today's inline `window.location` read. It imports no adapter.
- `pwa/src/screens/DocsScreen.tsx`: resolves the host with `useDocsHost()`, provides it with `DocsHostContext` around
  everything it renders, sets the layout slot to `() => host.here()` while mounted (cleared on unmount only if still its
  own), and reads the incoming fragment and makes the redirect's replace through the host.
- `ReaderFrame.tsx` (the host on its live ref: the visit, `onLink`'s follow, fragment write and address reads, and the
  history start's host), `DocLink.tsx`, `DocsTreeView.tsx` (`DocsPageLink`, `RowButton`), `DocsIndexView.tsx`,
  `DocImage.tsx`, `MockupView.tsx` (the full view's mark, Close and Full screen), `readerHistory.ts` (`useReaderOnly`
  reads the tree's host; `startReaderHistory` takes `host?`, default `BROWSER_DOCS_HOST`, so no unclaimed test file
  changed), `pwa/src/lib/useTabLink.ts` (`useFollowLink` follows in a provided host, else `navigate`).

**One implementation for one wave.** The repository refuses an interface with one implementation unless it is a port at an
edge. `DocsHost` is one: every member is the browser's Location or History. It lands here with the browser adapter alone
so the move is proved on its own; the drawer's adapter lands in build wave 2 with the drawer that uses it.

## Task 1.1: jsdom characterization (`pwa/test/docs-host-characterization.test.tsx`)

The real `DocsScreen` under the live location. Each act records every History call in order (`pushState`, `replaceState`,
`back`, `go`, with the state and address each was given), then the address (path, search, fragment), the entry's state and
the entries the case added. Visit ids come from a per-case counter (`visit-1`, `visit-2`, ...) through a module mock of
`reader/places` over the real module. The cases, one per row of spec 4.1: the incoming fragment; each redirect (canonical,
ref, slash, owner) with the fragment carried, and the canonical one's `from` guard; `DocLink` plain, modified and fragment
clicks; `ReaderFrame`'s `onLink` in-app, hash and the re-open arm; the visit (its start, a pushed jump, an unpushed scroll
report, a figure, the frame's close); `openVersion`; the day filter written and read back after a pop; a layout choice; the
mockup's Full screen, mark and Close (back, and the push with no mark); the listing row, `DocsPageLink`, the index row, the
image button and the head's Up action; the reader-mode handle; Print's window listeners.

| Run | Tree | Result |
|---|---|---|
| first, with `'FILL'` placeholders | main's code | 2 harness errors of mine (the owner case's wait; the day filter must be a full commit), the rest printed main's values |
| literals in, twice | main's code | 26 passed (26), twice |
| after Task 1.4 | the moved code | 26 passed (26), unchanged file |

No expectation was corrected after the move.

## Task 1.2: real-Chrome characterization (`pwa/browser/docs-host-characterization.browser.test.ts`)

One sequence on the built app at 390 and 1280 px: a load at `#part-5` with the reader ready; a pushed jump, Back,
Forward; a figure opened and closed by the frame (Escape), another opened and closed by Back; a link to another
document and Back; a redirect (a load of the leaf with a trailing slash and a fragment); a layout choice. After each act it
records `history.length`, `history.state` and the address without the origin. Every visit id is normalised to `"<visit>"`,
and the reader library's position token (`docsPlace.from`) to `"<token>"`: the library makes it from a float offset and
the scroll position, which differ across machines and widths, and the merge queue runs the file on another machine at both
widths. Every other key is kept. The two widths recorded the same list, so one literal serves both.

| Run | Tree | Result |
|---|---|---|
| harness fixes (the file route's `path` query; the figure placed in part 25 so it is on screen for a real click) | main's code | red on my harness only |
| first green, then again | main's code | 2 passed (2), twice |
| after Task 1.4 | the moved code | 2 passed (2), twice, unchanged literal |
| in the whole-suite run | the moved code | see Task 1.5 |

## Task 1.3: the source guard (`pwa/test/docs-host-boundary.test.ts`)

It reads every `.ts` and `.tsx` file under `pwa/src/docs/` and `pwa/src/screens/DocsScreen.tsx` with the repository's one
parser (`server/test/scan/parse.ts`), so comments and string literals never count, and fails on a bare use of a pattern
(a call of the function by its own name, a History or Location member on `history` or `location` itself, a `window.` or
`globalThis.` prefix counting as bare). A matcher case pins what is bare and what is not. The four allowances are the plan's,
each with its reason in the test.

Red on main's code at `8e426171ab` (41 hits in 8 files), the guard's own output:

```
src/docs/DocImage.tsx:332 navigate(
src/docs/DocImage.tsx:372 navigate(
src/docs/DocLink.tsx:107 navigate(
src/docs/DocLink.tsx:112 location.pathname
src/docs/DocLink.tsx:112 location.search
src/docs/DocsIndexView.tsx:90 navigate(
src/docs/DocsTreeView.tsx:30 navigate(
src/docs/DocsTreeView.tsx:37 navigate(
src/docs/MockupView.tsx:402 location.pathname
src/docs/MockupView.tsx:402 location.search
src/docs/MockupView.tsx:406 history.replaceState
src/docs/MockupView.tsx:406 history.state
src/docs/MockupView.tsx:433 history.state
src/docs/MockupView.tsx:434 history.back
src/docs/MockupView.tsx:435 navigate(
src/docs/MockupView.tsx:439 navigate(
src/docs/ReaderFrame.tsx:322 startPlaces(
src/docs/ReaderFrame.tsx:323 docNow(
src/docs/ReaderFrame.tsx:325 docNow(
src/docs/ReaderFrame.tsx:461 navigate(
src/docs/ReaderFrame.tsx:464 location.pathname
src/docs/ReaderFrame.tsx:464 location.search
src/docs/ReaderFrame.tsx:465 replaceFragment(
src/docs/ReaderFrame.tsx:473 location.pathname
src/docs/ReaderFrame.tsx:473 location.search
src/docs/readerHistory.ts:115 location.pathname
src/docs/readerHistory.ts:115 location.search
src/docs/readerHistory.ts:126 history.replaceState
src/docs/readerHistory.ts:126 history.state
src/docs/readerHistory.ts:134 history.state
src/docs/readerHistory.ts:147 onPop(
src/docs/readerHistory.ts:311 navigate(
src/screens/DocsScreen.tsx:299 location.hash
src/screens/DocsScreen.tsx:300 location.hash
src/screens/DocsScreen.tsx:301 location.hash
src/screens/DocsScreen.tsx:431 location.pathname
src/screens/DocsScreen.tsx:431 location.search
src/screens/DocsScreen.tsx:436 location.hash
src/screens/DocsScreen.tsx:436 location.hash
src/screens/DocsScreen.tsx:440 location.hash
src/screens/DocsScreen.tsx:440 navigate(
```

It matches the plan's list entry for entry. The allowance case was red too, because `browserDocsHost.ts` did not exist yet.
After Task 1.4: 3 passed (3).

## Task 1.4: the adapter test and the five mutants

`pwa/test/browser-docs-host.test.ts`: red first (the module did not exist), then 11 passed (11): each member forwards to
today's function with today's arguments, `useDocsHost` answers the provided host or the browser adapter, and the layout
slot overrides the recorded address until it is cleared.

The five mutants, each alone on the moved code, the guard run, then restored (the four files' hashes checked equal after):

| Mutant | The guard's hit |
|---|---|
| `navigate(t.href)` back in `DocLink.tsx` | `src/docs/DocLink.tsx:109 navigate(` |
| the fragment report as `window.location.pathname + window.location.search` | `src/docs/DocLink.tsx:114 location.pathname`, `location.search` |
| `history.state` read back in `MockupView.tsx`'s Close | `src/docs/MockupView.tsx:433 history.state` |
| `docNow()` back in `ReaderFrame.tsx`'s visit | `src/docs/ReaderFrame.tsx:327 docNow(` |
| `onPop(sync)` back in `readerHistory.ts` | `src/docs/readerHistory.ts:151 onPop(` |

The existing Docs files, one at a time on the moved code, all passed: `docs-screen` 142, `docs-own-tab` 71, `docs-links` 64,
`reader-frame` 91, `reader-places` 129, `reader-mode-places` 38, `reader-mode` 60, `reader-history` 46,
`reader-history-adapter` 23, `reader-layouts` 36, `docs-layout-row` 14, `docs-print` 65, `docs-tab-links` 27,
`docs-tab-rule` 15, `docs-folders-tab` 8, `docs-desk-head` 43, `docs-compact-head` 57, `docs-one-bar` 29,
`router-location` 17, and beside the list `reader-mode-mount` 71 and `mockup-view` 87. The typecheck
(`tsc --noEmit -p tsconfig.json`, which includes `test` and `browser`) exited 0. The ring guards over the new files
(`server/test/rings/`: totality 11, pwa-rings 10, outward-edges 8, pwa-one-owner 42, exemption-age 4) passed.

## Task 1.5: the whole suites

jsdom, `--shard=i/8`, two workers, on the moved code (729 files: 720 under `pwa/test`, four under `pwa/src/fleet` and five
type tests, as the shard sizes add up):

| Shard | Result |
|---|---|
| 1 | 92 files, 2656 tests passed |
| 2 | 91 files, 4532 passed, 2 skipped |
| 3 | 1 failed: `browser-dist`, a real red from this wave's browser file (it served `serveDist(sharedDist())` in one line; the build guard reads `const dist = sharedDist();` then `serveDist(dist)`). Fixed in its own commit; the file then passed alone (21). Shard 3 again: 1 failed, `highlight-measure`'s R19 case timed out at 5000 ms at load average 8.4; alone, twice, 18 passed (18). A load flake. |
| 4 | 91 files, 3793 passed |
| 5 | 91 files, 2615 passed |
| 6 | 91 files, 2173 passed |
| 7 | 91 files, 2266 passed |
| 8 | 91 files, 3513 passed |

So the suite line is `red` (the first full run after the implementation found the `browser-dist` red), failure `shallow`.

Browser, `--config vitest.browser.config.ts --shard=i/16`, two workers, the session's Chrome, one heavy run at a time:

| Shard | Files | Tests |
|---|---|---|
| 1 | 3 | 529 passed, 12 skipped |
| 2 | 6 | 62 passed |
| 3 | 7 | 93 passed |
| 4 | 8 | 140 passed |
| 5 | 9 | 448 passed |
| 6 | 10 | 218 passed, 1 expected fail, 42 skipped |
| 7 | 10 | 280 passed, 14 skipped |
| 8 | 11 | 477 passed, 6 skipped |
| 9 | 10 | 421 passed, 1 skipped |
| 10 | 10 | 277 passed |
| 11 | 10 | 277 passed, 1 expected fail, 5 skipped |
| 12 | 10 | 325 passed |
| 13 | 11 | 384 passed, 10 skipped |
| 14 | 11 | 318 passed |
| 15 | 11 | 403 passed |
| 16 | 11 | 594 passed |

All 148 files passed on their first run here; no red to re-run (the review's own run of the suite, under its load, saw three
files red in their shards, none touched by this wave, each green alone). Shards 1 to 10 ran before the one merge of `main`,
shards 11 to 16 after it. That merge (the coordinator's direction, to bring this plan and spec in) took `main` at
`0482483665`: five merged pull requests (#3884, #3930, #3923, #3926, #3927), 15 files, namely this drawer's spec and plan, the
section-comments spec and plan, the Docs head's focus-carry fix with its tests, the frame reducer's carries in
`shared/framesReduce.ts` with its test, the agent's dependency bump and three programme notes. None of them is a file of this
wave except the drawer plan, which this wave then amends (below). After the merge, re-run: this wave's browser file three times in a row (2 passed, each time),
`docs-compact-head.browser` (160 passed, 1 skipped), and in jsdom the characterization (26), the guard (3), the adapter
test (11), `docs-desk-head` (47), `docs-compact-head` (57) and `docs-screen` (142); the typecheck exited 0.

## Fix round 1 (the review's four findings, as the coordinator ruled them)

Tests and words only: no moved call site, the port and the adapter are unchanged, and no line the app ships changed.

- **F1, a provided host reaching the call sites.** New `pwa/test/docs-host-provided.test.tsx` (8 cases): the real
  `DocsScreen` under a fake host whose nine members are spies, provided through `DocsHostContext`. A link followed in the
  document reaches the fake's `follow` (so the screen hands its children the host it resolved) and the browser's history is
  not written; the head's Up action (`useFollowLink`) follows in the fake; the incoming fragment is the fake's; a redirect's
  replace reaches the fake; the reader frame opens its visit through the fake at the fake's address and reports to that
  visit; a version move follows in the fake; the layout address slot answers the fake's address while the screen is mounted
  and is cleared at unmount; and the screen clears it only if it is still its own. Each of the review's five breaks, alone,
  then restored (the four source files' hashes checked equal after):

  | Break | Red case(s) |
  |---|---|
  | (a) DocLink's in-app arm follows through `BROWSER_DOCS_HOST.follow` | "a link followed in the document reaches the provided host's follow" |
  | (b) `useFollowLink` ignores the provided host | "the head's Up action (useFollowLink) follows in the provided host" |
  | (c) `ReaderFrame` hands the history start no host | "a version move from the reader follows in the provided host" |
  | (d) the screen never sets the layout address slot | "the layout address slot answers the provided host's address while the screen is mounted, and is cleared with it" |
  | (d') the screen clears the slot on unmount whoever holds it | "the screen clears it only if it is still its own" |
  | (e) the screen provides the browser adapter instead of the host it resolved | the link, Up action, visit and version move cases (4 red) |

- **F3, the `from` option at the call.** The new file pins the redirect's replace at the call: `follow` receives
  `('/docs/demo/specs#top', { replace: true, from: '/docs/demo/specs/' })`; dropping `from: here` turns that case red, then
  restored. The characterization case is kept, retitled for what it proves (the screen's own re-check of the address).
- **F4, the re-open arm.** Its case now mounts a frame with an `openAt` spy, so the arm runs, and records what the visit is
  handed (a transparent wrapper over `useDocsVisit`'s `setFragment`, one function per original, so no identity changes): the
  re-open case records `handed: [['sec', '/docs/demo/specs/a.md']]` and `openAt: [['sec']]`, the plain hash case on the
  same kind of mount `handed: []` and `openAt: []`. Same history calls in both, as before.
- **F2, this note.** Corrected in its sections: 729 files and what the merge of `main` at `0482483665` brought (Task 1.5,
  above); which commit edits the plan and which carries the trailer, and the signature sentence, said against the plan as
  merged (Deviations and notes, below).
- **Words.** The real-Chrome file's header and the plan's Task 1.2 lines no longer say the token is left out during a smooth
  scroll or a pin (that is another function of the library); they say a jump's token can be absent only if no block is in the
  reading band at the top of the viewport, under the bar, which is a necessary condition, not a sufficient one (the library
  still makes a token from a scrolled page with no block in the band). That last clause was added by the drawer's build
  wave 2, with the provided-host file's first case retitled to what it proves and its teardown resetting the reader-only
  state.
- **The layout test reset** (`resetReaderLayoutChoiceForTests`) is unchanged: the new cases clear the slot themselves and
  every screen clears its own at unmount, so no reset needs it, and no app file that imports `layoutPref.ts` was touched.

## Deviations and notes for the ledger

- No deviation number was needed: no scope line was crossed. Against the plan as it was merged, one name is new, the layout
  slot's getter `readerLayoutAddress()`, and one input changed shape: the merged plan already gave the history start a host
  input, and it is now optional with the browser adapter as its default. Both are the last review's corrections, which the
  amended plan now names; the port's nine members are exactly the merged plan's.
- The guard reads with the repository's parser rather than stripping text by hand; the rule it applies is the plan's.
- The plan's wave 1 text is amended for the last review's four corrections (the position token normalised beside the visit
  id; `startReaderHistory`'s host optional with the browser default; per-case visit ids; five mutants, the layout slot's
  getter, and the type-only import), in two commits after the plan reached `main` (`373aa422b4`, and fix round 1's wording
  commit `c5b723db31`). Waves 2 and 3 are not amended.
- The plan is edited by those two commits, neither of which carries a trailer; the
  ledger guard reads the trailer from the branch's head commit only, so the head commit of each push carries
  `Ledger-Edit:`, first the note's (`f5204c9c52`), then fix round 1's last.
- Observed while recording, for wave 2: Back from another document passes over the first visit's places, which ended with
  that visit, to its base entry (the real-Chrome literal's "Back to the first document" step).
