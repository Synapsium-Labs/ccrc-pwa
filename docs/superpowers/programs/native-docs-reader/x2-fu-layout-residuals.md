# x2-fu-layout-residuals: the layout residuals (wave 72, run 4361)

The task note for wave 72 of the native Docs reader programme, for the coordinator to fold into the ledger. It covers the three items
carried and not built by the parity plan's "Fix round 2, review 4242" (`docs/superpowers/plans/2026-11-18-native-docs-parity.md`), and
the parity spec's §4.2 (Persistence, The control). This is conformance work, with no new deviation.

## How it was checked

The worktree started with no dependencies in any package. Two things blocked a run at first:

- The central test service was degraded, not off. The coordinator held execution (call 2287) until it read healthy, and the tests were
  prepared and reviewed statically in the meantime.
- Once the service read healthy, the test box turned out not to take the app package. The wrapper answers `runs locally` for it.

So every check below ran in the local fleet test slice, through the wrapper (`ccrc test --local`), with the package's own runner and two
workers. The wrapper installed `pwa/` from its lockfile by itself on the first box attempt; `ui/` was installed from its lockfile through
the wrapper on the coordinator's ruling. Nothing else was installed and no browser was downloaded: the browser file runs the Chromium
the session's environment already names.

**The baseline is not the early edit.** A first draft of the product change was written before the hold and reverted on the
coordinator's ruling, so `layoutPref.ts` matched main again. That reverted edit was never run. The red below was measured afterwards, on
the tree whose `layoutPref.ts` matched HEAD (`e18052bf9f`).

## 1. The swap back into default re-offers reader mode (jsdom)

`pwa/test/reader-mode-mount.test.tsx`, describe "layouts: the body and reader mode, under the remount rule": `default-only: a choice of
default made over review, the swap landing, offers reader mode only at the default frame's ready, and entering reads in place with no
second remount (x2-fu-layout-residuals)`.

It runs under the shipped rule, read from the real module (`vi.importActual`) and asserted `default-only` as a CONTROL. It uses the real
body, hook and controller, the file's `bodyRig` stand-in made with neither `keep` nor `pending` (the swap lands), and the readiness the
case controls (`frameReady`). The case passes through these points:

1. The frame stands in `review`, and reader mode is not offered.
2. A choice of default asks the mount for default once.
3. Before the default frame's ready, the published frame names `default` while `live` is `review`, so `offered` and `available()` are
   false, and the `r` command enters nothing and sends no reading.
4. At the default frame's ready, `live` is `default` and reader mode is offered.
5. Entering by the `r` command sets `screens` in place, with `remount` still called once and one mount in all.
6. Leaving sets `off` in place.

The controls it does not replace: hole A (the load fails), hole B (an anchor drops the swap), and the browser row "choosing Default in the
Layout select offers Reader mode".

**Measured.** Green on today's code, with no product change for it: the file passes 71 of 71, and the case alone passes (`-t 'the swap
landing'`, 1 passed, 70 skipped).

**Reversals, measured.** Both were run by the worker in this workspace, for one run each, and removed.

- **The offer ignoring the live layout.** Made from this file's own `readerMode` mock: `readerModeOffered` handed the real decider a
  `live` equal to the requested layout, which drops the "requested and live differ" clause. The new case went red at "the palette and r
  read it as available before the default frame was ready". Hole A, a control on the same mechanism, went red too, and the other 69
  passed. The hook builds `offered` through the real `readerModeDrawn`, which the mock does not reach, so this reversal can redden only the
  `available()` assertion. The two `offered` assertions get no red from it.
- **The ready's republish removed** (fix round 1, on the coordinator's ruling): the `publishFrame()` call taken out of the frame's
  `onReady` in `ReaderFrame.tsx`, as a temporary edit in this tree only, never committed. The case alone went red at "the ready did not
  republish the layout that stands", `expected 'review' to be 'default'`, so `live` stayed `review` after the default frame's ready. The
  run stops at that first failure, so the two `offered` assertions after it were not reached. The first ready still published through
  the mount-landed path, so the edit removed only a swapped frame's republish. The file was restored, and `git status` shows it clean.

## 2. A Layout choice on a `?variant=` visit at 412×915 (browser)

`pwa/browser/reader-layouts.browser.test.ts`, describe "layouts: a Layout choice on a ?variant= visit, through the Layout row in Page
details at 412x915". `open()` gains an optional `other` leaf, listed and served beside the proof document. Without it the fixture is what
it was: one leaf, answered for any path. `open()`'s start-with-retry is lifted into `loadLeaf`, which the row reuses for its new loads.

The row opens `?variant=B` at 412×915 and checks the following:

1. The first frame is in review, and nothing is stored.
2. As a CONTROL, a doc link followed from the frame opens `…/<other>?variant=B`.
3. A new load of the variant address is a new visit.
4. Guided is picked in Page details' Layout select, which first names review.
5. The frame is in guided, the address is unchanged (no rewrite), and the stored pref is `guided`.
6. The same doc link now opens `…/<other>` with no variant, in guided. The wait is for the old frame to detach, so the layout read is the
   new leaf's.
7. A new load of the variant address opens in review again, and the stored choice stays `guided`.

**The earlier non-run, corrected.** The first build left this file unrun, for a reason that did not apply: the Chromium revision the
lockfile's playwright-core pins (1248) is not in the shared cache. But the harness launches the browser the session's environment names
(`CCRC_CHROME`, else `/usr/bin/google-chrome`; `browser/harness.ts#resolveChrome`), never the pinned revision. This box's sessions
already name the cached revision 1243, an executable file, so the file could have run with nothing installed. Review 4415 found this
(F1), and the coordinator ruled it to run.

**Measured** (fix round 1, `CCRC_CHROME` the cached 1243, nothing installed, `ccrc test --local --heavy`, which builds the app first):

- The whole file: 60 passed, 14 skipped (the opt-in and width-gated rows), 139 s.
- The new row alone (`-t`, verbose reporter): passed, in 5.1 s.
- Reversal, run by the worker in this workspace and then removed: `chooseReaderLayout` made not to record where the choice was made.
  The row went red at "a doc link after the choice still carries the visit's variant", and every assertion before it passed (the choice
  still wins at the address; the frame takes it from the listener).

## 3. The console's own Layout write when the read throws (jsdom, red first)

`pwa/test/reader-layouts.test.ts`, describe "the device's layout and the one visit's", three cases:

- `a choice whose read of the prefs throws while the store would take a write leaves the library's object as it was, and the choice still
  holds for this visit`. This is the red-first pin.
- `a choice with nothing stored still writes the layout alone, and a readable object keeps every other field`.
- `a choice whose write is refused while the read works changes nothing stored, and the choice still holds for this visit`.

The file's `afterEach` now resets the address, so a case that fails before its own reset leaves no `?variant=` to the next.

**What the existing smoke case does not pin.** "storage that refuses is read as default and written nowhere, and the listeners still
run" throws on both sides. It shows only that nothing throws and the listeners run. With both sides throwing there is nothing left to
read, so it cannot see what a write did to the stored object. A write that replaced the library's fields passes it, and so does a write
that was skipped.

**What each new case covers.** Only the first new case throws on one side only: the read throws and the write works. The second throws
on neither side; it pins absence and a readable object. The third (the write refused, the read working) passes on main and with the guard
alike, so it characterizes behaviour this change keeps rather than pinning anything it adds.

**Baseline red, measured** (HEAD `e18052bf9f`, `layoutPref.ts` matching it): 1 failed, 35 passed. The red-first case failed at "the prefs
object was written over without being read": the store received `["ccrc:reader:v1:pref:prefs", "{\"layout\":\"guided\"}"]`, the
library's fields replaced by the layout alone. Its two sibling cases passed.

**The change.** In `layoutPref.ts#chooseReaderLayout`, the read goes through the existing measured seam,
`readKey(READER_PREFS_KEY, pageStorage, UNREADABLE)` (`lib/storage.ts`), and the write is skipped when that answers `UNREADABLE`. The
listeners run and the address is recorded as before, so the choice holds for this visit. Nothing stored still writes the layout alone, and
a readable object keeps its other fields. There is no retry, no other store, no remembered copy, and no change to the frame's prefs
policy. The header comment says so.

**Green, measured:** 36 of 36.

**Reversals, measured**, each run by the worker in this workspace and removed:

- **The guard removed.** That is the code on main, and it is the baseline red above.
- **The guard over-tightened** to skip on absence as well (`stored !== UNREADABLE && stored !== null`). Five cases went red:
  - three existing ones: "pref persists per device…", "a choice writes the pref, then calls every listener…" and "storage that
    refuses…";
  - the new red-first case;
  - the new sibling, at "absence was not written".

  Two of them, "storage that refuses…" and the red-first case, failed by a cascade, at their first assertion (`not.toThrow`). The
  existing case "a choice writes the pref, then calls every listener…" failed before its `stops[0]!()` call, so its listener stayed
  subscribed and threw `denied` into the later cases that make reads throw. The new cases call their own `stop()` before their store
  assertions, but after that first one. Restored, green.

## Checks on the final tree

Every run used `ccrc test --local`, with two workers.

| Check | Result |
|---|---|
| `vitest run test/reader-mode-mount.test.tsx test/reader-layouts.test.ts` | 2 files, 107 of 107 passed |
| `tsc --noEmit -p tsconfig.json` in `pwa/` (src, test and browser) | exit 0, no errors |
| `browser/reader-layouts.browser.test.ts`, fix round 1 (`--heavy`, the cached Chromium 1243) | 60 passed, 14 skipped |

**Who runs the reversals.** Every reversal in this note was run by the worker in this workspace, as a temporary edit removed after one
run, and none is owed elsewhere. A reversal is not something a hosted run performs: CI runs the tree as committed. A later reversal of
these pins is a separate act, in a workspace with the dependencies and a browser, the way these were made.

## For the ledger

- No deviation number was taken, and none is needed.
- Paths: `pwa/src/docs/reader/layoutPref.ts`, the three test files, and this note.
- Owed: nothing from this wave. The browser row, its reversal and the `onReady` reversal of item 1 were measured in fix round 1.
- Review 4415 (fix round 1) found the code change correct. Its one important finding (F1, the browser file's non-run) and its four
  advisories are answered here: A1 the `stop()` wording, A2 the `onReady` reversal, A3 what each new case covers, and A4 the count of
  five.
