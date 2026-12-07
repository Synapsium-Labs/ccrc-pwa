# Wave 346, the merge queue's browser shards: two timing flakes

Base: main `532824d789`. No deviation number was allocated for this wave; what the ledger should learn is below.

Two queue runs on 2026-12-06 each dropped one pull request (one that touches no `pwa/` file) on one browser case:

1. `browser/reader-mode.browser.test.ts`, the XR1.3 own-tab row ("on a Docs page that is the first history entry in its
   own tab, ..."): its second entry timed out waiting for reader mode's attribute to read `full-screen` (15 s).
2. `browser/delegation-adopt-card.browser.test.ts`, finding 3 at instrument, light, 1280 px: its own self-check, "the
   poll that read off landed after the sheet had gone: this row measures nothing".

## How the load was made

Busy loops beside the run, inside the fleet's test slice (4 CPUs), reproduced neither case: they slow every process
alike, while the queue's reds come from a slow page against the wall clock. What did reproduce case 2 is Chrome's own
throttle of the page's main thread (`Emulation.setCPUThrottlingRate` over a CDP session): CSS animations still run on
the wall clock, and the page's scripts, its fetches' handlers and React run slower. The local Chrome is 153; the queue's
is 158, so case 1 was also run on Chrome for Testing 158.0.8127.88.

## Case 2: the sheet's exit is held until the poll's answer is in (fixed)

The row asks that a poll reading off lands while the confirm sheet is still leaving. The sheet leaves the document at
its exit animation's end (Radix's presence waits for `animationend`), on the wall clock; the poll is a re-read whose
round trip runs through the page and the test's route handler. On a slow page the round trip outlasted the exit.

The row now pauses the sheet's animations as its exit begins (the dialog's `data-state` turning `closed`, seen by a
mutation observer in a microtask, before any frame is drawn) and plays them on once the off has landed. The poll then
lands inside the exit at any speed, and everything the row asserts after it is unchanged. A new CONTROL asks that an
animation was held, so a hold that catches nothing reads red, not green.

| Load (page CPU throttle) | Hold | Reds |
|---|---|---|
| 6 times | off (the old row) | 4 of 20, then 30 of 40 (20 of 20 at 1280 px, 10 of 20 at 390 px) |
| 6 times | on | 0 of 20, then 0 of 40 |
| 10 times | on | 0 of 40 |
| busy loops (3), no throttle | off (the old row) | 0 of 40 |

Mutation: with the hold switched off, the CONTROL is red in every case where the old self-check passed (10 of 10).

## Case 1: not reproduced; the entry now says what the page saw

About 200 local runs of the row (or of a probe built on its steps), none red:

| Load | Runs | Reds |
|---|---|---|
| busy loops 3 / 8, Chrome 153 | 20 / 20 | 0 / 0 |
| 20 copies at once, busy loops 3 | 20 | 0 |
| the whole file plus its shard neighbours (role-fact, docs-review), 30 repeats | 30 | 0 |
| page CPU throttled 6 / 20 times | 20 / 15 | 0 / 0 |
| Chrome 158, busy loops 3 | 20 | 0 |

Three causes were measured and ruled out:

- The tap refused while the exit's step back is still landing (the hook's exit-landing wait, which React is not told
  of): `navigation.currentEntry` changes in the same task as the `popstate` that clears the wait (6 of 6), so the
  test's read of the entry cannot fall between them.
- A second entry made while Chrome's exit from full screen is still in progress: an entry made at the step back's very
  landing, in the same gesture, came before the exit's `fullscreenchange` in 6 of 8 runs (the order wave 82's
  synthetic row stands in for, D-9232), and all 8 reached full screen on Chrome 158.
- Load alone, in the shapes above.

So no timing in the row was changed. `enter()` now installs a trail once per page (full-screen changes and refusals,
history landings, clicks, each with the full-screen element, reader mode's attribute and the entry), with no user
gesture, and each of its three waits throws, when it runs out, what the page shows then and that trail, with the
timeout as the cause. Reader mode's attribute alone tells a tap that entered nothing (`null`) from full screen never
granted (`fill`). Mutation: the first wait made to wait for a value that never comes threw the page's state and trail.

The next queue red on this row should be read from that message before anything is changed.
