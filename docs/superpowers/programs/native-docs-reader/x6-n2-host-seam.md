# x6-n2-host-seam: characterize, then the Docs host seam (session drawer build wave 1; programme wave 78)

The task note for build wave 1 of the session document drawer, for the coordinator to fold into the ledger. Plan:
`docs/superpowers/plans/2026-11-30-docs-session-drawer.md`, "Build wave 1", Tasks 1.1 to 1.5. Spec:
`docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`, sections 4 and 11. Nothing a person can see changes:
no drawer, no Sheet arm, no session screen change, no link hook's opener arm (wave 2).

Base: `main` at `8e426171ab`. Commits, in the plan's order: Task 1.1 (jsdom characterization), Task 1.2 (real-Chrome
characterization), Task 1.3 (the guard, red), Task 1.4 (the port, the adapter and the moves), a fix to the Task 1.2 file
(below), one merge of `main` at `0482483665` (which holds this plan and spec), the plan's wave 1 amendments, and this note.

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

jsdom, `--shard=i/8`, two workers, on the moved code (720 files):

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

All 148 files passed on their first run; no red to re-run. Shards 1 to 10 ran before the one merge of `main` (the coordinator's
direction, to bring this plan and spec in at `b1d235e456`; it also brought the Docs head's focus-carry fix), shards 11 to 16
after it. After the merge, re-run: this wave's browser file three times in a row (2 passed, each time),
`docs-compact-head.browser` (160 passed, 1 skipped), and in jsdom the characterization (26), the guard (3), the adapter
test (11), `docs-desk-head` (47), `docs-compact-head` (57) and `docs-screen` (142); the typecheck exited 0.

## Deviations and notes for the ledger

- No deviation number was needed: no scope line was crossed and no signature in the plan changed.
- The guard reads with the repository's parser rather than stripping text by hand; the rule it applies is the plan's.
- The plan's wave 1 text is amended for the last review's four corrections (the position token normalised beside the visit
  id; `startReaderHistory`'s host optional with the browser default; per-case visit ids; five mutants, the layout slot's
  getter, and the type-only import), in a commit of its own after the plan reached `main`. Waves 2 and 3 are not amended.
- This note's head commit carries a `Ledger-Edit:` trailer because that commit of this branch edits the plan file.
- Observed while recording, for wave 2: Back from another document passes over the first visit's places, which ended with
  that visit, to its base entry (the real-Chrome literal's "Back to the first document" step).
