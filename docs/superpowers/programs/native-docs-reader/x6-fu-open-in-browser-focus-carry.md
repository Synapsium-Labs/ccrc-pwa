# x6-fu-open-in-browser-focus-carry: the focus goes with Open in browser across its move, and nowhere else (wave 75, run 4451)

The task note for wave 75 of the native Docs reader programme, for the coordinator to fold into the ledger. It is a follow-up to
wave 73 (#3877, `x6-n1-open-in-browser.md`). It fixes one defect in the desk head's focus carry, which review 4432 found and
reproduced (its F1). It adds the missing pin (F2) and corrects stale sentences (A1, A2, A4, A5, A8, A9). There is no new
behaviour beyond that. The row-stage decision, the observer's filter, the action's address, target and rel, the name-room pin and
the 1440 by 900 words pin are unchanged.

Base: `main` at `ee1c6ce644`.

## The defect (F1)

`useFocusCarried` (`pwa/src/docs/DocsHead.tsx`) armed its carry flag whenever Open in browser's anchor detached while it held
the focus, whatever the cause. Only the next anchor to attach cleared it, so the flag outlived the stage move it was written
for. `HeadRowAndLine` stays mounted across a document, a listing and a document at a desk width. The failing steps were: focus
Open in browser; navigate without moving the focus (the browser's Back) to a listing, where there is no address and the anchor
unmounts; put the focus on another control; open a document. The new anchor mounted and took the focus.

## The fix, and why this one

The review named two directions: clear the flag after the commit, or arm it only when the detach and the attach are one commit.
The fix is the first. One `useLayoutEffect` with no dependency list, inside the hook, clears the flag after every commit of the
hook's caller. React attaches a commit's refs in its layout phase, children before their parents' layout effects. So the new
anchor's ref has already taken the carry when the effect runs, and a carry that no anchor took in that commit is dropped.

- **It covers every move.** The caller, `HeadRowAndLine`, is the one component whose render places the anchor. Its stage
  (`useRowStage`, held there) and the address it passes down decide whether the row or the truth line draws the anchor. So
  every commit that removes or adds an anchor renders it, and runs the effect.
- **The tests can pin it synchronously.** A same-commit check made with a microtask (arm at the detach, disarm in a queued
  microtask) behaves the same in a browser, where each user act is a task of its own. But a jsdom case that navigates and moves
  the focus in one synchronous run would see the flag still armed. The layout effect is decided inside the commit, so the app
  case pins it without timing.
- **The move is carried as before:** both directions, both skins, the browser case unchanged in what it asserts.

## The pins (F2) and the words

- `pwa/test/docs-desk-head.test.tsx` gains two pairs of cases.
  - **The F1 steps:** at the "never whole" layout, focus Open in browser on the truth line, navigate to the directory listing
    with `navigate` (no focus move), focus back, navigate to the document. The focus stays on back. Its control runs the same
    steps without the first focus.
  - **A resize** that moves the anchor to the truth line and back, driven through a stand-in observer. With Share holding the
    focus, the focus stays on Share both ways. With the anchor holding it, the focus goes with the anchor both ways, so this
    file now pins the carry in jsdom too.
- `pwa/browser/docs-compact-head.browser.test.ts`, beside the move case: per skin, Share holds the focus across 1480 to 920 to
  1480, and the focus stays on Share while the anchor moves to the truth line and back.
- **The focus ring (A5).** In the move case, the anchor is reached by real Tabs on the truth line, and by one Tab from the
  row's previous action in the row. Each time it matches `:focus-visible` and draws a ring: a style other than `none`, a width
  above 0 and a colour that is not transparent. This follows the crumbs' ring case in the same file. Measured: solid, 2 px, in
  both places and both skins.
- **Derived words (A4).** The two literal `'Open in browser ↗'` assertions now read `DOCS_HEAD_TEXT.openInBrowser + ' ↗'`.
  The own-tab files' older literals are untouched: another programme holds those files.
- **`docs.css` (A1).** The row's give-way comment lists five steps with the action's move as step 3. The truth line's parts
  list names the anchor at its end.
- **`DocsHead.tsx` (A9).** The comment on `OpenInBrowserAction` no longer says the stacked head draws the action. Only a
  listing draws the stacked head, and a listing has no address.
- **`x6-n1-open-in-browser.md` (A2, A8, A9).** The commit count (five on the branch, squashed on merge), the row's face (the
  glyph alone since fix round 2), the stacked head, and the measured last truth-line widths: 1000 Instrument mouse, 980 Refined
  mouse, 1120 Instrument coarse, 1100 Refined coarse. That edit is to an existing file under `programs/`, which this wave's
  brief asked for, so the head commit carries a `Ledger-Edit` trailer.

## Evidence

Every check ran from `pwa/` through the fleet test wrapper's local option with the package's own tools, one file at a time, two
workers, in the foreground, memory pressure read first (near zero throughout). The app files ran as
`ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 <file>`. The browser files ran as
`ccrc test --local --heavy -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 …`, which builds
the app and drives the cached Chromium the session's environment names. Nothing was installed beyond `npm ci` from the
lockfiles (`ui/` first, then `pwa/`).

| Check | Tree | Result |
|---|---|---|
| `docs-desk-head.test.tsx` + the new cases | `main`'s hook | 1 failed, 46 passed: the F1 case, `expected <a …> to be <button …>`, the anchor took the focus from back. Its control and the resize cases passed. |
| `docs-desk-head.test.tsx` | the fix | 47 passed |
| `browser/docs-compact-head.browser.test.ts`, `-t "Open in browser"` | the fix | 4 passed (the move case and the Share case, each in both skins) |
| typecheck, `pwa` (covers `test/` and `browser/`) | the fix | exit 0 |
| `docs-desk-head`, `docs-compact-head`, `docs-screen`, `docs-desk-css`, `docs-compact-css`, `docs-one-bar`, `docs-own-tab` | the fix | 47, 57, 142, 15, 12, 29, 71 passed |

The browser Share case was written after the fix, so it has no run on `main`. Mutant E below is its red: it is the state that
would pull the focus.

Mutants, each alone and restored with the file tools. The app file was run whole; the browser file was run with
`-t "Open in browser"` (four cases).

| Mutant | App file | Browser file |
|---|---|---|
| (E) the active-element guard removed (carry on every detach) | 3 failed: the Share resize case, and both F1 cases (the probe's own move from the row to the truth line pulled the focus) | 2 failed: the Share case in both skins |
| (F) this wave's fix removed (the layout effect) | 1 failed: the F1 case | 4 passed (no browser case navigates to a listing) |
| (A) the truth line not drawing the moved action | 5 failed: the "never whole" move case, both F1 cases, both resize cases | 4 failed |
| (B) the row still drawing it | 4 failed: the move case ("one anchor": two), the F1 case, both resize cases | 4 failed |
| (C) the focus not carried | 1 failed: the anchor-held resize case | 2 failed: the move case in both skins |
| (D) the observer's move filter removed (a runaway, bounded) | the "never whole" move case under `timeout 150`: killed at 150 s (exit 124), never finished | the move case under `timeout 360`: both skins `Test timed out in 120000ms`, 258 s in all |

## The whole browser suite

Every browser file ran at the fix, as the config's own 16 shards (`--shard=i/16`), one heavy run at a time, two workers, the
memory pressure near zero before each. All 146 files passed in all 16 shards: 5239 tests passed, 90 skipped and 2 expected
failures, which are the suite's own conditional cases (base builds, labs). No file was red, so none was run again alone. The
files the brief names as load-sensitive (lanes-row, the phone panel's, chat foot) are among the 146 the browser folder holds, so
they passed too. The default reporter does not name which shard each file ran in.

| Shard | Files | Tests |
|---|---|---|
| 1 | 3 | 514 passed, 12 skipped |
| 2 | 6 | 198 passed |
| 3 | 7 | 109 passed, 6 skipped |
| 4 | 8 | 241 passed |
| 5 | 9 | 399 passed |
| 6 | 9 | 288 passed, 2 expected fail, 47 skipped |
| 7 | 10 | 238 passed |
| 8 | 10 | 498 passed, 24 skipped |
| 9 | 10 | 337 passed, 1 skipped |
| 10 | 10 | 232 passed |
| 11 | 10 | 297 passed |
| 12 | 10 | 311 passed |
| 13 | 11 | 346 passed |
| 14 | 11 | 239 passed |
| 15 | 11 | 369 passed |
| 16 | 11 | 623 passed |

## For the ledger

- **Deviations.** None defined. No number was used.
- **Not proven here.** The installed PWA and physical devices. The pull request's fast run skips the browser tests, so its green
  is not browser evidence. The local runs above are.
