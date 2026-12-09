# Three real-Chrome cases that left the merge queue (wave 82), task note for the ledger

Run 4565, wave 82, the native Docs reader programme, ticket `x6-fu-reader-lab-wall-not-measured`, on `main` at `1295134ffe`.
Three of the reader's real-Chrome cases threw other programmes' pull requests out of the merge queue on groups that changed
nothing under the app. Each section below gives what was measured, what is inferred or read from source rather than measured,
how the other candidates were ruled out, the reproduction, what changed, and the commands and counts. Case 1's measured fact is
the count at the door; its mechanism is read from the harness's source and not reproduced. Deviations issued to this wave: D-9232 (reader mode, case 2), defined in the reader-mode
plan's "Deviations found" (`docs/superpowers/plans/2026-11-20-native-docs-reader-mode.md`), and D-9233 (the reader lab,
case 1, proposal B), defined in the reader lab plan's (`docs/superpowers/plans/2026-11-03-native-docs-reader-reader-lab.md`).

The queue runs read: `46645634184`, `46064734386` and `45757945718` (case 1); `46570157893` and `46064734386` (case 2);
`46563511033` (case 3). They were found by scanning the failed browser jobs of the 200 most recent failed `ci.yml` runs
(back to 2026-11-25); no other failure of these cases is in that window.

## Case 1: the reader lab's popup wall read "not measured (the button in the frame was not tapped)"

`pwa/browser/reader-lab.browser.test.ts`, its one case. The result block read `E18 walls: 6 of 7 hold, 1 not measured`, with
`no-popup-top-nav   not measured (the button in the frame was not tapped)`, after a click on the frame's button that did not
throw.

**What is known, in short.** Measured: the door counted 44 against a passing run's 48 in three of three failures, the four
missing being the tap handler's hits, and the tap wait ran out. Not measured: why no tap reached the button. The mechanism
below is read from the harness's source and was not reproduced, so this section names what fits, not a measured cause.

### What was measured

- **The door counted 44 in all three failures; a passing run counts 48.** The difference is exactly the click handler's four
  hits: `popup-null`, `top-read-held` and `top-write-threw`, sent at the tap, and `popup-ran`, sent 300 ms later (the popup
  script in `frameScripts.ts`). Every other probe of the run arrived. So no tap reached the button's document in any of the
  three, not "`popup-ran` alone came late". Passing figures: my local traces, and CI run `46166355490`'s lab job.
- **The run waited out its 30 s tap wait.** On 2026-12-01 the run's own gate figures put the runner at 1.42 times a passing CI
  run (render and mount median 4062 ms against 2856 ms). Scaled that way, an early tap predicts about 55 s for the case and a
  wait run out about 85 s; it took 81 s.
- **The tap's arrival, traced at the door** (the case's door records each request's time): the tap-time hits arrive 195 ms
  after the click starts on a quiet box and 508 ms under a CPU load; `popup-ran` follows 300 ms later; the tap loop's next
  read sees it and the step ends.
- **The lab frame is an out-of-process frame.** In this Chrome (Blink 158), sandboxed frames are process-isolated: the lab
  frame is its own `iframe about:srcdoc` target. A click on its button is dispatched at the page's coordinates, and the browser
  routes it to the frame's process by its own hit test.

### Read from source, not measured

- **Playwright reports a click as done when none of its events reached the target's document.** Playwright 1.64.1's
  hit-target interceptor (`setupHitTargetInterceptor` in `playwright-core`'s bundle) records the first mouse event that
  reaches the target's document and its `stop()` answers `result || "done"`. A click whose events all went elsewhere (the
  parent, or no frame at all) therefore resolves as a success. This is read from the harness's source; it is not reproduced
  in the browser.

### The candidates

- **The hit was sent and lost at the door under the harness's interception: ruled out by improbability, not by a
  measurement.** In three of three failures it would have to lose exactly the handler's four requests while all 44 other
  probes arrived, the frames' early requests included.
- **The click reached the button before the frame's script ran: ruled out.** The script creates the button and adds its click
  listener in one synchronous block, so no button exists without its listener.
- **The tap wait ended near the click and the frame was removed inside the 300 ms before `popup-ran`: not what happened, but
  a real product race.** As framed, it would leave the three tap-time hits counted (44 + 3). To lose all four, the click would
  have to land within the interception round trip before the step's removal, about 32 s after the frame mounted, with a 30 s
  click budget that starts at step 1's text. In the product, though, a person meets the race: the tap loop ends at 30 s, the
  button stays tappable through the step's 2 s settle, and the frame is removed right after the settle's read, so a tap in
  the settle's last 300 ms is received and its report is cut off. The lab then reads "not tapped" for a tap the frame received.
  A second measurement against this candidate (the review's probe, Chrome, a quiet box): a request sent in a frame removed
  0 ms or 2 ms after the tap was lost in 1 and 2 of 18 tries, and from 10 ms none of 18 was lost. Losing the tap's hits that
  way would need a click within about 2 ms of the removal in three of three runs.
- **What fits the measurements:** a click that Playwright reported done although none of its events reached the frame's
  document, so no tap was ever received and the wait ran out. Not reproduced: it would need holding the browser's compositor
  or its hit-test data for the fresh frame, which nothing in the harness exposes. Under a heavier load than the failing runner's
  (gate render and mount median 8590 ms against 4062 ms) the tap landed at once.

### Reproduction

- **The case's signature, by injection (real Chrome):** a listener added in the frame swallows the first click's events at
  the window's capture phase, before Playwright's interceptor sees them, so the click resolves as done and the handler never
  runs. With one tap, as the case had it: `door: 44`, `not measured (the button in the frame was not tapped)`,
  `E18 walls: 6 of 7 hold, 1 not measured`, red at the same assertion as the queue runs. With the confirmed tap below:
  `RLB-T11-RETAP 1 (taps 2, tap counted at the door: yes)`, `door: 48`, `7 of 7 hold`, green. The injection was temporary and
  is not in the tree.
- **The product race, on a fake clock** (`pwa/test/reader-lab-run.test.ts`, "a tap inside the tap wait is received and
  counted…"): one tap swept across the whole popup step in 100 ms steps. Before the fix, taps at 31.7, 31.8 and 31.9 s after
  the frame mounted were received and read "not tapped" (red); after it, none. The sweep's other half (review round 1): every
  tap inside the 30 s wait is received and the wall holds. With the freeze moved to the start of the step (the review's
  mutant), that half is red, all 300 taps inside the wait refused; without the mutant, green. The fake door has no latency, so
  the sweep pins the bound below, not more.
- **The freeze, in real Chrome:** a forced tap inside the settle, made once the door had answered the tap loop's last read,
  reached nothing with the freeze (`door: 44`, "not tapped"); without it the same tap was received and counted (`door: 48`,
  holds).

### What changed

- **The case (proposal A):** it confirms its own precondition. After the tap it waits up to 5 s for the door it owns to
  count any of the frame's tap-time hits (sent at the tap whatever the wall's verdict: `popup-null` or `popup-window`, and
  the four top-read and top-write hits), and taps again while none has arrived, inside the lab's own 30 s tap wait. It
  prints one `RLB-T11-RETAP <n>` line on every run, zero included. If a tap is lost the way the queue runs lost it, the case
  now taps again and the line says how many taps it took. A frame that never receives a tap still reads "not tapped" and the
  case fails. A first tap that cannot be made at all still throws as before. The re-tap path ran zero times in every normal
  run (every count below reads `RLB-T11-RETAP 0`); it was exercised only by deliberate breakage: the swallowed first tap
  above (one re-tap, green), and the review's dead tap handler (five re-taps, red with the lab's own "not tapped").
- **The product (proposal B, D-9233):** `LabFrame` gains `freeze()` (the iframe `inert`, with no pointer events, still
  mounted), and the popup step calls it when the tap wait ends untapped, before the settle, so none is received that the
  removal would cut off. A tap the frame received is counted while its `popup-ran` (sent 300 ms after the tap) reaches the
  door inside the settle less those 300 ms, 1.7 s; in Chrome the tap-time hits reached the door 195 ms after the click on a
  quiet box and 508 ms under a CPU load (above), which leaves margin, but it is a bound, not a guarantee. The lab's words for the
  untapped wall are unchanged. Row `freeze` in `pwa/test/reader-lab-frames.test.ts`; the fakes in `reader-lab-page.test.tsx`
  and `reader-lab-gate.test.ts` gain the method.

## Case 2: the own-tab reader-place case timed out at "step 3, enter again"

`pwa/browser/reader-mode.browser.test.ts`, "reader place: on a Docs page that is the first history entry in its own tab…":
the enter helper's wait for `data-reader-mode` to read `full-screen` ran out its 15 s (twice, 2026-11-27 and 2026-12-01).

### Cause: what was measured, and what is inferred

Exit leaves full screen and steps back. The browser dispatches the exit's `fullscreenchange` at a later rendering step, and the
history landing the case waits for comes first. Measured in Chrome on a quiet box: `exitFullscreen` +0 ms, `popstate`
(index 0) +6 ms, `fullscreenchange` +12 ms. Inferred, not measured: on a loaded box the change arrives after the next Enter's
click, while that entry's full-screen request is still pending (the two queue timeouts' signature; reproduced only by holding
the event, below). The hook's subscription reads `document.fullscreenElement !== container` and stepped `full-screen-lost`,
so reader mode left again, and the grant that followed left full screen while off. The case then waited for a full screen
that never came.

**Why an entry still in the fill can never hold a full screen to lose.** An entry starts as the fill and becomes `full-screen`
only on `full-screen-granted`, which the hook steps when the request's promise resolves. Chrome resolves the request before it
dispatches the entering `fullscreenchange`: measured, `requestFullscreen` +0 ms, the request resolved +3 ms (the hook steps
`full-screen-granted` there), the entering `fullscreenchange` +14 ms with the container in full screen. So any
`fullscreenchange` that reaches an entry still in the fill, with no element in full screen, is not about that entry: it is the
change of an earlier exit. The review measured the same order in Chrome under six exit delays, an Escape and a baseline (the
request resolved 6 to 83 ms after it was made, the entering change 7 to 90 ms after that) and could not make a loss arrive
first. That order is measured in Chrome only; WebKit and Gecko are unmeasured, which is D-9232's residual. If an engine did
deliver a real loss before the grant, the row would swallow it: reader mode stays on as the fill (the same draw, with no
full-screen element) until the person exits with the Exit button, `r` or Esc; a later grant ends nothing.

A person meets this on a janky device by pressing Reader mode within one rendering step of Exit.

### What was ruled out

- **An Enter made while the exit was still pending, with full screen refused:** with the browser's exit held 500 ms, Playwright's
  own actionability check waited (the Reader mode button sat under the full-screen element) and the click landed after the
  exit; full screen was granted.
- **An Enter refused by the exit's landing wait** (`exitLanding`, wave 62): the landing's `popstate` clears it in the same
  task that moves the history index the case waits for.

### Reproduction (real Chrome and jsdom)

The exit's `fullscreenchange` is held before the page hears it (a capture listener on the window) and dispatched again right
after the next click's own handlers, while the new entry's request is pending. Before the fix reader mode ended (`attr`
null), and the permanent row below was red at the enter helper's wait, the queue runs' signature; after it, reader mode stayed
on in full screen. In jsdom, the hook with a fake full screen and the decider row were both red before the fix.

### What changed (D-9232)

- `readerModeStep` (`pwa/src/docs/reader/readerMode.ts`) gains one row: `full-screen-lost` while the entry is still the fill
  changes nothing.
- Tests, red first in a commit of their own: the decider row; the hook ("an earlier exit's fullscreenchange dispatched after a
  new entry's request…"); and a real-Chrome row ("reader place: an Exit's full-screen change that the browser dispatches after
  the next entry's request…") that holds the event as above. Each holds the opposite case too: a full screen the entry was
  granted, then lost, still leaves reader mode (in Chrome, a page-side `document.exitFullscreen()` after the re-entry).
- **The mount test whose setup changed** (`reader-mode-mount.test.tsx`, "reader ops: a toggle that enters ends a settle still
  waiting from the last exit"). Before, it reached an exit's settle by dispatching `fullscreenchange` against an entry that
  never held full screen: its harness has no full-screen API, so the entry stayed the fill. It pinned, and still pins, that an
  entry by the frame's toggle while an exit's settle is armed cancels that settle (`markExitPending(false)`), so the old
  settle never steps back the new reading's place. It now grants full screen first (a fake `requestFullscreen` and
  `fullscreenElement`), with a CONTROL that the entry reads `full-screen`, and then takes it away, as a real loss needs.

## Case 3: after the second Back the page was at `/fleet` where the case expects `/`

`pwa/browser/reader-mode.browser.test.ts`, "reader place: Back from reader mode shows the doc in the normal view, a second Back
leaves it" (2026-12-01, on a `main` with none of the programme's changes).

### Cause, measured

The case's prelude loaded `/` and left it at DOMContentLoaded, before the console's home route replaces `/` with the home place
(`HomeRoute`: the root is designed never to stay in history). The entry below the document therefore still read `/`. The second
Back reloaded it, the case's wait saw `/` for a moment, and the home route's own replace then moved it to `/fleet` before the
case read the address. The case assumed when a Back has finished: it read the address at the first moment it matched, not once
the page landed on had settled. The product has no such assumption: the reader's own steps back stay inside the document's
entries, and a Back below the visit goes to the router.

### Reproduction (real Chrome)

The case's flow, with the home given time to settle after the second Back: the entry below the document read `/`, the address
read `/` at once and `/fleet` three seconds later, so the case's old assertion is red once the home has settled. It is
deterministic by construction: the home route always replaces `/`, its read answering the Fleet even when it fails.

### What changed (the case alone)

The prelude now waits for the home route's replace, so the entry below the document is the one it stays; the case records that
entry (`navigation.entries()`) before entering, with a CONTROL that it is not `/`, and compares the second Back with it.

## Commands and counts

Every run went through the fleet's test wrapper (`ccrc test --`), one file at a time, in the foreground (the proof loop ran
in sequence), with the design system's packages and then the app's installed from their lockfiles, and the Chrome the harness
resolves.

- Browser: `./node_modules/.bin/vitest run --config vitest.browser.config.ts --silent=false browser/reader-lab.browser.test.ts`
  and `… browser/reader-mode.browser.test.ts -t "reader place"`. The filter matches the describe's name, so it runs four rows:
  "reader place: Back from reader mode…" (case 3), "reader place: on a Docs page that is the first history entry in its own
  tab…" (case 2), "reader place: an Exit's full-screen change that the browser dispatches after the next entry's request…"
  (the held-event row), and "reader ops: Esc in the fill, focus in the frame, leaves reader mode" (unchanged by this wave).
- Load: four busy shell loops (`while :; do :; done`, each bounded by `timeout 900`) started beside the command inside the same
  `ccrc test` invocation, so they share the test slice's 4-CPU quota with Chrome, as a 4-core runner is shared.
- jsdom: `test/reader-mode-policy.test.ts`, `test/reader-mode.test.tsx`, `test/reader-mode-mount.test.tsx`,
  `test/reader-mode-places.test.ts` and the eight `test/reader-lab-*` files: 12 files, 361 tests passed, no type errors.
- Compile checks: the app (`tsc --noEmit`, its config covers `src`, `test` and `browser`) and the design system: no errors.
- The deviation guard (`server/test/deviation-refs.test.ts`), after one fetch: 35 passed.

| Runs, on the final tree | Alone, consecutive | With the load |
|---|---|---|
| Case 1, the reader lab file | 10 of 10 green, `RLB-T11-RETAP 0` in each; gate render and mount median 870 to 1825 ms | 3 of 3 green, `RLB-T11-RETAP 0` in each; median 1523 to 1822 ms |
| Cases 2 and 3, the four rows of the "reader place" describe | 10 of 10 green (4 rows each) | 3 of 3 green |
| The whole reader-mode file, once | 25 passed, 1 expected fail and 5 skipped (the file's own markers, none added) | — |

The load as it measured: the loaded lab runs were slower than alone but lighter than the failing queue runner (its gate median
4062 ms); an earlier traced run under the same four spinners measured 8590 ms and its tap still landed at once. The loaded
runs prove the fixed cases under a load, not under the queue's exact conditions. The review then ran them under twelve busy
loops (gate median 6.8 to 13 s, heavier than the failing runner): the lab file 3 of 3 green, `RLB-T11-RETAP 0` in each, and
the three changed rows green in all three runs; the unchanged "reader ops: Esc in the fill" row ran out its 90 s wait for the
reader frame once, in a slice that reported a memory kill.

Review round 1, on the round's tree: the lab file 3 of 3 alone and 1 of 1 loaded, `RLB-T11-RETAP 0` in each; the whole
reader-mode file once (25 passed, 1 expected fail, 5 skipped); the 12 jsdom files, 361 tests. The "Esc in the fill" row alone,
here and on `main` at `26fd3fcb88`: 5 of 5 alone, 3 of 3 under four loops and 3 of 3 under twelve, on each. With the frame
made to report an opened window (a broken wall), the case counted its one tap at once and failed with the wall's own words,
`does not hold (window.open returned a window)`.

Reproductions, red before and green after: case 1 by the swallowed first tap (the case) and the fake-clock sweep (D-9233);
case 2 by the held `fullscreenchange` (the browser row, the hook, the decider); case 3 by the settled home after the second
Back.
