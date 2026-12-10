# closeout-reader-browser-flakes: the Docs reader's browser cases that fail under load (wave 123, run 5573)

The task note for wave 123 of the native Docs reader programme, closeout E, ticket `close-e8-reader-browser-flakes`, for the
coordinator to fold into the ledger. It takes seven browser cases that went red now and then on a loaded runner and asks, for each,
where the time goes: make it wait for its real condition, or bound it by a measured figure times six with a comment, and weaken no
assertion. Read at `main` `d49bd2bf20` (this branch's base); point 5 is measured against `main` `e045c5f135`, which holds the print
bounds of #4581. Two deviation numbers are used, D-9511 and D-9512, both defined in the W8a plan
(`docs/superpowers/plans/2026-10-31-native-docs-reader-w8a-reader-frame-core.md`). One of them, D-9512, changes the product: the
reader's start watchdog gains a fixed allowance for the frame's own start. The coordinator ruled on the way (calls 4567, 4570, 4583,
4592, 4611, 4612, 4617, 4618, 4642, 4674 and 4675, all 2026-12-09); each ruling is named where it applies. Review run 5626 read the
hand-off at `c23d540e6a`; its fix round 1 has a section of its own ("Fix round 1"), and each point says what it changed.

## Read first: the product change, and the font-wait arm

- **The product change (D-9512, point 1).** The reader's start watchdog is the parse budget plus a fixed 3 s for the frame's own
  start (`READER_BOOT_ALLOWANCE_MS`): 5 s for a document under 64 KiB where it was 2 s, 13 s at 512 KiB where it was 10 s. The
  page's two waits before the mount (the Mermaid text, the faces) keep the parse budget alone, as before (fix round 1, F2).
- **The font-wait arm (D-9511, point 4, call 4611).** The worst case mounts again only when the watchdog removed a frame whose own
  start was unfinished, and a healthy frame can hold its port, idle, while the library's bootstrap waits up to 1.5 s for its faces.
  Three pinned cases in `reader-attempts.test.ts` hold the arm: a frame inside its font wait at the watchdog mounts again; a font
  wait that is over (the bootstrap's faces settled, or 1.5 s after the bootstrap asked for them) counts the idle from its end, so a
  frame idle a second after it is red ("the ready was lost"); and a frame whose bootstrap never asked gets no allowance, its idle
  counting from its port. The wait starts at the bootstrap's own ask, not at the frame's first ask, which is the enhance step's
  (fix round 1, F1).
- **The worst case passed 20 of 20 in a quiet slice** at `c23d540e6a` (both skins, every run on its first mount, ready at most 8.4 s
  after the mount's start against the 13 s watchdog), and the coordinator counted it. The 0 of 8 of the hand-off's busy slice stands
  beside it as the starved reading (point 4). Fix round 1 changed the rule and the page's waits, so the tip has its own reading
  (point 4, "In a quiet slice").

## The approach, written first

Each case is reproduced through `ccrc test`, alone and beside busy loops inside the same test slice (the loops share the slice's CPU
quota, which is what a loaded runner looks like from inside a case). Each diagnosis names where the time went, in the case's own
milliseconds. A refuter (a separate reviewer told to break a diagnosis, not to confirm it) attacked the diagnoses of points 2 and 3
and point 4's rule, twice, before the fixes were written; the coordinator ruled on points 1, 4 and 7. A fix makes the case wait for the condition it means, or, where the bound is the product's, measures it and puts it to the
coordinator. A red keeps its assertion and says more: every changed case's message now names what the page held when it failed.

## The points

| Point | The case | The finding | Outcome |
|---|---|---|---|
| 1 | `reader-mode.browser.test.ts`, the reader's first wait (`open()`, 90 s) | the reader's start watchdog, 2 s for a page under 64 KiB, fired under load and removed the frame, so a wait for "the frame in, Formatting gone" could never pass | **fixed**, `5380bccb51` (the wait ends at the fallback and names the library's reason) and `999414b8d7` (D-9512: the watchdog gains a 3 s boot allowance), with `027b5c246e` keeping the page's waits before the mount on the parse budget (fix round 1, F2). Guard: `reader-policy.test.ts`'s watchdog case red against the old function (1 failed) and red with the allowance at 0 (1 failed); beside busy loops, 1 open in 20 fell back at 2 s, 0 in 40 at 5 s |
| 2 | `reader-mode.browser.test.ts`, the Tab wrap out of the frame's last control | the helper read the focus straight after the press; the console's document takes the focus 3 to 101 ms after the frame's blurs | **fixed**, `27b95258d4`: each press waits until the focus has settled. Guard: the read straight after the press saw the iframe in 2 of 30 runs; with the wait, 40 of 40 (20 alone, 20 beside eight busy loops), each in three presses |
| 3 | `reader-mode.browser.test.ts`, the own-tab row's second entry | the second tap left no click in the page's trail, once in about 100 runs under load | **left**: the cause is not found (the stale input route into the frame was measured and ruled out). `5145c526dd` makes the next red say where the tap went and what the frame heard |
| 4 | `reader-frame.browser.test.ts`, "the worst case renders inside the watchdog" | the frame's own start (one main-thread task of 4.9 to 9.3 s on a shared box) can pass the watchdog on a loaded runner; CI's trend is runner load (call 4583) | **fixed**, `ff7701d976` (D-9511): at most three fresh mounts, another only after a watchdog `timeout` whose frame's own clock shows its start unfinished, and every other end red at once. Guard: the rule's 14 cases (`reader-attempts.test.ts`). Against a stub that repeats any attempt that is not ready below the third (one line after the ready check: `if (attempts.length < READER_ATTEMPTS_MAX) return { verdict: 'repeat', why: 'stub' }`), 11 of 14 are red: the 8 that expect a red on a first attempt, and the 3 that expect a repeat, on its words; the pass, the empty list and the third attempt cannot go red against it (fix round 1, F4). `f38af1f4f8` put the frame's clock in the red. **20 of 20 in a quiet slice** at `c23d540e6a`, every run on its first mount; 0 of 8 in the hand-off runs' busy test slice and red in both skins in the file's whole run there, every attempt removed at the watchdog with the frame's start unfinished (the starved reading). Fix round 1: the font wait starts at the bootstrap's own ask (F1) |
| 5 | `docs-print.browser.test.ts`, "print: over the ceiling, a chosen middle part prints by Ctrl+P and by the row" | a CI run's row tap returned and nothing printed in 120 s, the second of the two 120 s waits. This source asks no figures and every part was prepared, so a press prints inside the tap: the tap reached no press. The likely way: Page details shuts when the head changes, and the head changes at part 2's reader's outcome | **left**: not reproduced on `main` (10 of 10 alone; under load, the 2 runs that reached the tap printed), so no guard. `a8aa57ee1b` opens Page details only once part 2's reader has its outcome, bounds the three waits after the turn by six times measured figures, and makes a red say where the tap went |
| 6 | `use-heard.test.tsx`, the heard-gate scan | it parsed all 839 files under `pwa/src` and walked each tree, where 19 name either flag | **fixed**, `4051ae5291`: a text pre-filter skips a file that names neither flag and holds no `\u` sequence, and the parse reads no JSDoc; 32 to 38 s became 6 to 9 s under the same load. Guard: two escape spellings join the census cases, and without the pre-filter's `\u` arm the case fails (1 failed) |
| 7 | `reader-frame.browser.test.ts`, "a meta with %s does not boot" | the frame refuses the weakened meta and posts its `ready` and its error back to back, so the console is up for one render (11 ms) before it falls back; a wait that took the first `ready` then found no frame | **fixed**, `efccef7913`: the case waits for the fallback, the outcome that is final, within the same 30 s. Guard, under a stimulus that delays the frame's error at the page's port by 300 ms: `main`'s wait red 12 of 12, the new wait green 12 of 12 (call 4592) |

## Point 1: the reader's first wait, and the watchdog's boot allowance (D-9512)

### What was measured

The reader-mode page opens a small document. Beside ten busy loops, 20 bare opens: 19 ready, 0.9 to 1.7 s from the iframe's
insertion to `ready`, and 1 fell back, `ccrc: reader fell back (timeout)`, its frame's first main-thread task alone running 1 723 ms
from 170 ms after the insertion. The library starts its watchdog the moment it inserts the iframe, and for a document under 64 KiB
the watchdog was `DOCS_PARSE_BUDGET_MS`, 2 s. That budget scales with the document's bytes and was set for the render; the frame's
own start (its document's load and the bootstrap before the render) came out of the same 2 s. A fallback removes the iframe, so the
case's wait for "the iframe in, Formatting gone" could never pass, and ran its whole 90 s with nothing to say. The drawer's ready wait
in `docsDrawerRig.ts` is the same wait; that file was held by wave 122, so it is a carry (below).

### The test-side fix

`5380bccb51`: the wait ends at `ready` or at the reader's fallback note, and a fallback throws at once with the reasons the page
logged. A wait that still runs out says whether the iframe and the Formatting line were there.

### The product change (D-9512, call 4570)

`readerWatchdogMs(bytes)` is now `READER_BOOT_ALLOWANCE_MS + DOCS_PARSE_BUDGET_MS(bytes)` (`pwa/src/docs/reader/policy.ts`), the
allowance one named constant beside the reader limits (`pwa/src/lib/readerLimits.ts`), 3 000 ms. The ruling set its value: twice the
slowest small document from insertion to `ready` under load (at least 20 opens alone and 20 loaded), rounded up to a whole second and
held between 3 and 5 s.

| A small document (under 64 KiB), insertion to `ready` | Opens | Ready | Fell back | Fastest | Median | Slowest |
|---|---|---|---|---|---|---|
| before, 2 s bound, alone (mount start to `ready`) | 25 | 25 | 0 | 170 ms | 687 ms | 1 124 ms |
| before, 2 s bound, beside ten busy loops | 20 | 19 | 1 (`timeout`) | 905 ms | 1 103 ms | 1 710 ms |
| after, 5 s bound, alone | 20 | 20 | 0 | 133 ms | 282 ms | 496 ms |
| after, 5 s bound, beside eight busy loops (two batches) | 40 | 40 | 0 | 502 ms | 742 and 806 ms | 1 175 ms |

Twice 1 175 ms, rounded up to a whole second, is 3 s, the floor of the ruled range, so the allowance is 3 000 ms. The "before alone"
row is measured from the mount's start, a little before the insertion, on the reader-mode page's own sweep; the rest from the
insertion. The bound at each end:

| Document | Before | After |
|---|---|---|
| under 64 KiB | 2 s | 5 s |
| 64 KiB | 3 s | 6 s |
| 512 KiB (the largest the gate admits) | 10 s | 13 s |

The 512 KiB figures, insertion side, are point 4's: before, on a shared box, 12 of 18 rows fell back on the watchdog and the passing
ones were ready 5.1 to 10.8 s after the mount's start. After, at 13 s, in a quiet slice at `c23d540e6a`: 20 of 20, both skins, every
run on its first mount, ready 4.6 to 8.4 s after the mount's start (point 4, "In a quiet slice"). In the busy slice of the hand-off
runs none of 30 attempts finished its start inside the 13 s: the starved reading (point 4). Before those, 3 runs alone at 14:56Z on
2026-12-09 passed in both skins, with D-9512 in the working tree before it was committed and with no figures recorded.

Only the frame's watchdog takes the sum (fix round 1, F2; call 4675). The mount's `watchdogMs` is `readerWatchdogMs`; the page's two
waits before the mount, the Mermaid asset's (D-7706) and the faces', come before the iframe exists, so they keep the parse budget
alone, as before. The mount plan (`readerMountPlan`) carries both values, each defined once: `watchdogMs` and `assetWaitMs` (the
reader lab's mounts wait their own 60 s watchdog for both, as before). `reader-faces-deadline.test.ts` and `reader-bridge.test.ts`'s
Mermaid wait case pin the page's wait by value at 2 s for a small document, and `reader-policy.test.ts` pins both values at 0, 64 KiB
and 512 KiB. The browser cases that wait for a fallback by time wait 20 to 90 s for reasons that come at once, and M8.B6, the one that
waits for a `timeout` on a small document, waits 30 s against the new 5 s. No words shown to a reader name the seconds
(`READER_FALLBACK_NOTE`, `DOC_FORMATTING`). The library is untouched.

### What a red means

`reader-mode.browser.test.ts`'s first wait red with "fell back" and a reason: the reader really fell back, and the reason is the
library's. `timeout` there now means the frame's start and render took over 5 s for a small page: a box far slower than measured, or
a frame that hangs. `reader-policy.test.ts`'s watchdog case red: the watchdog's formula or the allowance changed.

## Point 2: the Tab wrap

The press that leaves the frame blurs the frame's document at once, but the console's document is handed the focus 3 to 101 ms later
(30 runs). The helper read the active element straight after the press, saw the iframe in 2 of the 30, and pressed again: from Exit to
the turn control, the CI failure's own figure. Now each press waits until the focus has settled, out (the console's active element is
not the iframe) or in (the frame's document has it), within 10 s. The Shift+Tab row uses the same helper.

**What a red means:** a press whose focus never settled within 10 s throws what it saw; a red on the assertion is a focus that settled
on the wrong control, which is the product's wrap.

## Point 3: the own-tab entry, left

The row's second entry ran out of its 15 s wait in two merge-queue runs (2026-12-03 and 2026-12-06) and once here in about 100 runs
under load: the page's trail held the Exit's landing and then nothing, no click from the second tap. The lead was a stale input route
into the out-of-process frame after full screen (raw mouse moves at the button reached the frame up to 520 ms after an Exit, in 6 of
30 runs), but 45 real taps sent 7 to 490 ms after an Exit (25 alone, 20 beside eight busy loops) all reached the console and none the
frame. So the cause is not found, and the row is left as it is, with a better red (`5145c526dd`).

**What a red means:** the message now says each press and release with its target, every child frame's presses and clicks, when the
last tap was sent and came back, and what the frame heard. A tap the page never heard, with a frame that heard it, is the input route;
a tap neither heard is the driver's.

## Point 4: the worst case (D-9511)

### What was measured

The case opens the largest document the gate admits (512 KiB, 30 images totalling 5 MiB, six Mermaid fences) and asks for `ready`
inside the watchdog. On a shared box, 12 of 18 rows fell back, every one on the watchdog (`timeout`), and in the frame one main-thread
task from its first script ran 4.9 to 9.3 s. The frame's clock (`f38af1f4f8`, extended here) logs, from the iframe's insertion: the
frame's start, DOMContentLoaded and `load`; a beat every 50 ms from its `load` while its main thread is free; the hello that hands it
its port; its font wait; its `ready` post; its script errors; each task over half a second; and, on the page, the iframe's `load`
(where the library hands over the port), the page's receipt of `ready`, and the removal.

### CI's trend (call 4583)

The worst case's figures lines from the daily full runs, first attempt, the browser shard that ran `reader-frame.browser.test.ts`.
`readyMs` is from the mount's start; the watchdog was 10 000 ms from the insertion.

| Daily run | Browser shards | `refined` readyMs | `instrument` readyMs |
|---|---|---|---|
| 2026-11-14 | 3 | 5 286 (one skin then) | |
| 2026-11-16 | 3 | 4 637 | |
| 2026-11-18 | 3 | 5 130 | |
| 2026-11-21 | 3 | 5 005 | |
| 2026-11-24 | 3 | 5 934 | |
| 2026-11-28 | 4 | 4 617 | 4 726 |
| 2026-12-02 | 4 | 7 336 | 7 464 |
| 2026-12-05 | 4 | 4 461 | 4 648 |
| 2026-12-09 | 5 | 8 535 | 8 299 |

November's median is 5 005 ms; 2026-12-09's two read 8 535 and 8 299 ms, 1.68 times it. 2026-12-05 read 4.5 s and 2026-12-09 read
8.5 s with no change to the reader between them, so the runner's load moves this figure by about two times: the coordinator read the
trend as runner load. With D-9512 the 512 KiB bound is the parse budget plus the allowance, 13 s.

### The rule

The case may mount again, at most three fresh mounts in all. The first `ready` passes, every assertion reads that attempt, and the
figures line names the attempt and each earlier attempt's reason. The decision is `readerAttemptVerdict`
(`pwa/browser/reader-attempts.ts`), a pure test-side function. Another mount is tried only when the fallback's reason is `timeout`
alone and the frame's own clock shows its start unfinished:

- no `load` seen;
- a task of the frame's running past the watchdog;
- its main thread busy at the watchdog (no beat in its last 150 ms);
- its font wait still running (below);
- the page's hand-over of the port not yet made;
- a frame holding its port idle for less than a second before the watchdog.

Red at once:

- any other reason, or more than the watchdog's;
- neither `ready` nor the fallback within the wait;
- a timing missing or not a number;
- a removal before the bound (the watchdog started before the insertion);
- a script error in the frame;
- a `ready` the frame posted, or the page received, before the removal: a lost ready is never repeated;
- a frame free a second after the page handed it its port, still without it: the hand-over was lost;
- a frame that held its port and sat idle a second up to the watchdog with nothing left to wait on: the ready was lost (call 4583).

The second's idle span is the same for both arms (`READER_PORT_WAIT_MS`), about six times the slowest hand-over measured alone,
161 ms from the frame's `load` to its hello; the figures did not ask for another.

**A healthy start that holds its port idle (call 4583, point 4).** The library's bootstrap, after its enhance, asks for the reader's
four faces and waits for them, at most 1.5 s, off the main thread, then one zero timeout, and only then posts `ready`. A frame inside
that wait holds its port, is idle on its main thread, and still owes its `ready`. The measured row that showed it (its port at
8 585 ms, beating to 9 974 ms, no `ready` by the watchdog at 10 001 ms) sat idle 1.4 s, inside the 1.5 s. So the port arm counts its
idle from the end of that wait (the bootstrap's faces settled, or 1.5 s after the bootstrap asked for them); a frame inside it is
repeated, not red. This one case was mailed to the coordinator, who accepted the rule as written (call 4611, 2026-12-09). The wait
counts once per mount, and only from the bootstrap's ask the frame was seen to make: a frame that held its port and whose bootstrap
never asked gets no font allowance, and its idle counts from its port (a pinned case). The watch on the frame's font loads is the
browser test's own; nothing in `pwa/src` or the library reads it.

**Which ask starts the wait (fix round 1, F1).** The frame's clock wraps `FontFaceSet.prototype.load`, and two callers in the frame
ask through it. In pinax-lib 1.2.0 the first is the enhance step's relayout (`env.fonts`, two faces, `1em "Docreader Serif"` and
`1em "Docreader Sans"`, no style): it asks early in the long task that builds the page, while enhance runs, and asks again after the
font set's events. The bootstrap's own wait (its list of four faces, normal and italic 400 of the same two families, and a 1.5 s
timer) asks only after `enhance()` returns, all four in one run, then starts its timer there. Before fix round 1 the rule took the
first ask as the wait's start, so a frame still inside the bootstrap's wait, after an enhance whose tail ran over a second, could read
as idle past a wait already over and go red as "the ready was lost", with a wrong "font wait over at" figure. The clock now logs the
first ask, the bootstrap's ask, and when every face of the bootstrap's ask had settled, and the rule reads the bootstrap's only. The
bootstrap's ask is told apart by its italic face: in 1.2.0 the word `italic` is in the frame's bundles only in the bootstrap's list,
and a run of asks (the asks made before the asking code yields) that names one is the bootstrap's. The italic face marks it, rather
than "the last ask before the wait", because the relayout asks again later and a last ask cannot be known when it is made. The
enhance step is synchronous, and the Docs reader draws Mermaid on request, so in 1.2.0 nothing waits between the two asks: a frame
free with its port and no bootstrap ask has no font wait to be inside.

The figures "asked its faces 1.4 to 4.5 s after its insertion" (the busy slice's 30 attempts, below) and "1.9 to 4.5 s" (the starved
box's 24, below) are the frame's first ask, the enhance step's: that is what the clock logged before fix round 1. They do not say when
the bootstrap's wait began. In those 30 attempts no face the frame asked for had settled within the 13 s, while its document's `load`
came in 2 (11.1 and 13.2 s) and the port was never handed over: there the start was starved of CPU, the port arm never applied (no
port), and each attempt was the case's honest red, not a lost ready.

The case's timeout is 360 s, six times the slowest whole case measured (59.3 s).

### On a starved box (call 4618)

The fleet's test runs share one slice of the box, capped at 4 CPUs. The first four runs of the case's twenty (16:04 to 16:23Z),
alone in that slice's heavy queue but beside other sessions' tests, were red in both skins, 8 of 8, each "3 attempts, each removed
by the watchdog with the frame's start unfinished". At 16:23Z the slice held 8 test scopes, its CPU pressure averaged over 60 s was
"some" 71% and "full" 60% (53% over 5 minutes), and since it started it had been throttled in 81% of its periods. In the 24 attempts, the frame
asked for its faces 1.9 to 4.5 s after its insertion and its document's `load` came once; the faces never settled and the port was
never handed over before the 13 s watchdog. Alone on the box earlier the same day, before D-9512, that `load` came at 8.4 s. These eight stand as
the case's loaded evidence; the case was not run beside busy loops, because the slice was the load. They are what a red of this
kind means after this wave: the frame never finished its start inside the watchdog on a starved box, which is the page's honest
fallback, and the message names it. The reader-frame file's one whole run showed the same red in both skins (59 other cases
passed). The case's twenty in a quiet slice did not run: the slice was not quiet for 10 minutes (fewer scopes than its CPUs, or
throttled in under a fifth of its periods) before 18:00Z, so its figures went to the coordinator instead (call 4618).

So the case was handed over not yet proven in a quiet slice (call 4642), and neither the case, its bound nor its attempts were
changed to pass in this slice. These eight stay in this note as the starved reading beside the quiet one below.

### In a quiet slice

At the coordinator's first mail after the push the slice was quiet by call 4618's measure (19:51:41 to 19:52:11Z: 2, then 1 test
scopes, throttled in 5% of 267 periods, "full" pressure 0.49% over 60 s), so the case's twenty ran on the pushed tip, `c23d540e6a`,
with a clean tree and nothing committed, from 19:52:26 to 20:00:40Z: **20 of 20**, 40 of 40 skins, every run green on its first
mount, no earlier attempt. The coordinator counted it as the case's quiet evidence.

| Skin | `readyMs`, fastest | median | slowest | the frame's `load`, fastest | median | slowest | the case, median | slowest |
|---|---|---|---|---|---|---|---|---|
| `refined` | 4 629 ms | 4 841 ms | 8 379 ms | 3 234 ms | 3 386 ms | 6 416 ms | 8.8 s | 13.5 s |
| `instrument` | 4 604 ms | 4 824 ms | 6 146 ms | 3 152 ms | 3 374 ms | 4 907 ms | 8.7 s | 11.7 s |

`readyMs` is from the mount's start, against the 13 s watchdog from the insertion; the frame's `load` is from the insertion. The
slice, read before each run: 0 to 3 test scopes (median 1), fewer than its 4 CPUs every time; throttled in 3 to 52% of its periods
during a run (median 9%), the first four runs at 52, 31, 44 and 36% with 2 or 3 scopes, and 14 of the last 16 under 20%; "full"
pressure 0.3 to 5.3% over 60 s. The slowest `refined` run (8 379 ms) was the first, at 52%.

Fix round 1 changed the rule (F1) and the page's waits before the mount (F2), so the twenty above no longer covers the tip. The
tip's own reading is in the round's wave-done mail, by the coordinator's ruling: after the round's last commit the slice is read
once, and if it is quiet by call 4618's measure the case runs its twenty on the tip; if it is not, CI decides, with the reader-frame
shard run five times on the accepted tip.

### What a red means

The red's first clause says which way it ended, and then every attempt's clock follows. "3 attempts, each removed by the watchdog with
the frame's start unfinished": the box was too slow three times running for a 13 s bound; read each attempt's clock for where its time
went. "the ready was lost" or "the hand-over was lost": a protocol defect between the page and the frame, never load. "the frame
posted ready at …, before the watchdog removed it": the page lost a `ready` the frame sent. "a script error": the frame's own defect.
"the fallback was not the watchdog's alone": the frame failed for a reason of its own.

## Point 5: the chosen middle part's print

### What was measured

Measured last, against `main` at `e045c5f135`, which holds #4581's print bounds. The case opens a document over the print ceiling in
three parts, waits until every part is prepared, turns to part 2, prints twice by Ctrl+P, then opens Page details and taps the Print
row. The CI red (a dispatched full run on 2026-12-09, the case at 139.5 s) was the second 120 s wait: the tap returned at about 19 s
and no print came; the three daily runs before it passed the case in 17.9 to 27.6 s. On `main`,
ten runs alone all passed, the case in 18.0 to 31.6 s, the turn in 82 to 315 ms and the tap printing 308 to 778 ms after it was
sent; each tap's trail held one click, on the Print row, enabled. Under load, 2 runs reached the tap and printed: 1.5 s after it beside
eight busy loops, and 2.3 s after it alone on a box at a load average near 10, where the turn took 388 ms and part 2's reader fell
back 24.6 s after the turn. 7 more went red earlier, at the preparation: 5 of 6 beside the loops and 2 of 3 on that box (below).

Why a tap can reach no press: the source of a document in parts is `markdown-parts`, which asks the frame for no figures, so once every
part is prepared, `usePrint.ts`'s press prints inside the tap, and a press that waits still prints at its own deadline (10 s a part
from the press) unless the source is gone. A tap that returned with no print in 120 s therefore reached no press. The head is drawn
from the reader: the reader's one bar over a ready frame, the compact row otherwise. Page details is keyed on that head
(`usePageDetails`), so it shuts when the head changes, and the head changes when part 2's reader reaches its outcome. A tap aimed at
the row as that lands, between the driver's last look at the row and its mouse events, goes to whatever is under it. That fits the
CI run's 19 s lead (two fast prints, a reader still starting), but it was not reproduced: a held `ready` cannot stand in for it,
because the reader's own watchdog ends any hold before two real prints are done.

### The change

`a8aa57ee1b`. After the second Ctrl+P print the case waits for part 2's reader's outcome, `ready` or the fallback note, and only
then opens Page details, so the head the row is in stands until the tap. The three waits after the turn are each six times the slowest
figure measured, rounded up to a whole second, from the 16 green runs below (call 4617): the turn 5 s (792 ms slowest), and the tap
46 s: 16 s from 2.5 s slowest, on top of the print hook's own deadline for three parts (30 s), which a press that waits for a part
reaches at the latest. The reader's outcome is bounded at 148 s, six times its own time from the turn (24.6 s on `main` under load,
a fallback after a 15 s parse): in these runs the wait, which starts after two real prints, took at most 87 ms, but a run whose
prints end before the reader has started must still reach its outcome. A tap's wait ends at once when the row showed "Preparing part
k of n…" and then stood enabled, or went away, with no print. The figures line on a pass now gives the turn, the outcome with its
wait, and the tap.

### The twenty runs

On this branch, alone, picked by name, two workers, on a box at a load average near 10 with tasks waiting for a CPU 55 to 65% of
the time (other sessions' work): 16 of 20 green, the case 52 to 124 s (CI's daily runs: 18 to 28 s). In the 16, the turn took 408 ms
at the median and 792 ms at the slowest; part 2's reader had its outcome before every tap (12 fallbacks, 4 ready; the wait at most
87 ms); the tap printed 1.5 s after it at the median, 2.5 s at the slowest. The 4 reds are all at the case's first step, before the
turn and before any wait this wave set: Print let a part go at its own wait (below, under what I found and left). These twenty stand
as the case's loaded runs too, and it was not run again beside busy loops (call 4617). The print file ran whole once, alone: 15
passed and 10 skipped, the case at 80 s.

### What a red means

"the turn to part 2 did not land": the part bar did not move; the red gives the head, Page details, the Print row, the frame and the
part line. "the part on screen's reader had neither ready nor its fallback": the reader hung past its own timers, which is the
reader's defect, not the print's. "the row's tap prints" red with "its wait ended with no print": the press waited and its source went
away, a product defect in the print hook. Red with "nothing within": the trail lists every click since the tap was set up, with its
target and whether it was the Print row, and every change of the head and the row; a click on the row with no "Preparing" and no print
is the hook's, and no click on the row is the tap's route. "the worker was ended under a print job (a part let go at its wait)", at
the case's first step: Print let a part go at its own 10 s wait on a busy box, not a wait this wave set (below).

## Point 6: the heard-gate scan

The scan of the console's source for a hand-written heard gate parsed every file under `pwa/src` (839) and walked each tree, though 19
name either flag. Measured in the test slice under the same load, the parse was about 40% of the scan and the census walks the rest.
`4051ae5291` skips, before the parse, a file that names neither flag and holds no `\u` sequence (a unicode escape is the one way an
identifier names a flag without its letters, so such files still go through), and parses without JSDoc. The case went from 32 to 38 s
to 6 to 9 s; its 90 s timeout stays.

**What a red means:** a census case red names a spelling the scan missed; a planted hand-written gate, at the top of `src` and three
folders down, is still refused.

## Point 7: a weakened meta does not boot

### What was measured

The four cases ran 20 times alone, 80 case runs, with 1 red: the `img-src naming origin A` row. A probe recorded every change of the
reader's state in the page; in that run, a frame with "Formatting" at 3 283 ms, `ready` at 3 858.6 ms, the frame removed at 3 869.9 ms
and the fallback note at 3 899.2 ms. The wait polls every 100 ms; it caught the 11 ms of `ready`, and `readerFrame` then waited its
30 s for a frame already gone: the queue run's `TimeoutError`.

Why: the frame's boot gate refuses the meta and sets the frame's state to failed. When the port arrives, the frame posts `ready` and
then `{t:'error'}` back to back: the bridge's protocol, where an error is terminal by itself and `ready` comes first. The host takes the
`ready`, then the error, and React can commit one render between. Nothing booted; no battery ran in a booted frame.

### The fix

The case waits for the fallback, the outcome that is final, within the same 30 s (call 4592). When that wait ends without one, the
red says what the reader is at that moment (none, formatting, ready or fallback), whether a frame is in place, the fallback reasons,
every change of the reader's state on the way with its time, and, if a frame held, what the battery reached in it or why it could not
run. The guard was measured with a temporary stimulus that delays the frame's error at the page's port by 300 ms, removed after:
`main`'s wait (the first outcome) red 12 of 12, the new wait green 12 of 12.

**What a red means:** "after the wait the reader is ready, a frame in place … and it booted: the battery then reached …": a weakened
meta booted, the defect this case is for. "… the battery could not run in it": a frame stood past 30 s without booting, read the
outcomes on the way.

## The hand-off runs (calls 4612, 4617 and 4618)

Each changed case, and every case that reads a helper this wave changed, ran alone 20 times, picked by name, through the fleet test
wrapper with two workers, each run its own turn in the fleet's heavy queue; each changed browser file ran whole once. The fleet's
test runs share one slice of the box capped at 4 CPUs, and on 2026-12-09 other sessions kept it busy: read every 30 s from 16:28Z,
it held 2 to 9 test scopes (median 6), was throttled in a median 99% of its periods, and its "full" CPU pressure over 60 s was 8 to
59%. A twenty that passed in that slice counts as the case's alone and its loaded twenty (call 4618), so no busy loops were added.

| File | Cases | Passes | Median | Slowest | The slice in those runs |
|---|---|---|---|---|---|
| `reader-mode.browser.test.ts` | every case: each opens through `open()`, so each reads its changed wait (25 pass, 1 expected failure and 5 skipped a run) | 20 of 20 each | 2.6 to 8.2 s | 6.3 to 24.5 s | 2 to 8 scopes (median 5), throttled in a median 99% of periods |
| `reader-frame.browser.test.ts` | "a meta with %s does not boot", 4 rows | 20 of 20 each | 3.9 to 4.2 s | 6.0 to 7.0 s | 7 to 9 scopes, throttled in 98 to 100% |
| `reader-frame.browser.test.ts` | "%s: the worst case renders inside the watchdog", 2 skins | 0 of 8 in the busy slice (point 4), the starved reading; the quiet slice did not come by 18:00Z (call 4642) | | | 8 scopes at 16:23Z, "full" pressure 60% |
| `reader-frame.browser.test.ts` | the same, its twenty after the push, at `c23d540e6a` | **20 of 20** (point 4, "In a quiet slice") | 8.8 and 8.7 s | 13.5 and 11.7 s | 0 to 3 scopes (median 1), throttled in a median 9% of periods |
| `docs-print.browser.test.ts` | the chosen middle part | 16 of 20, the 4 reds at Print's own preparation (point 5) | 83.5 s (green) | 124.1 s (green) | before the sampler: the box at a load average near 10, 8 scopes at 16:23Z |

The whole files, once each: `docs-print.browser.test.ts` 15 passed and 10 skipped (357 s); `reader-frame.browser.test.ts` 59
passed and 2 red, the worst case in both skins with point 4's busy-slice red (one attempt's frame `load` at 13 170 ms, just past its
13 s), with 5 to 7 scopes in the slice (415 s); `reader-mode.browser.test.ts` is its twenty above; `docs-compact-head.browser.test.ts`
166 passed and 1 skipped (476 s). The unit files this wave touched or that derive from the watchdog: `reader-attempts.test.ts` 13,
`reader-policy.test.ts` 80, `use-heard.test.tsx` 5, `reader-bridge.test.ts` 105 and `reader-faces-deadline.test.ts` 2, all green.

## Fix round 1 (review run 5626)

Review run 5626 read the hand-off at `c23d540e6a`: it could not land yet, with three Important findings and two Minor, none
Critical. The coordinator ruled the round on 2026-12-09, with the code scan's alert as its first line (call 4674). Nothing in it
changes the worst case's bound or its attempts, the reader library or its pin, a retry setting or a skipped case.

| Item | The finding | The cure | Red first |
|---|---|---|---|
| Code scan | the attempt test's helper built a pattern from each red's expected head and escaped only parentheses and brackets (one high alert, "Incomplete string escaping") | `aa96949da3`: the helper checks the verdict is red and compares the head and the first attempt's opening word for word | a head one digit off fails the case (1 failed); the four heads held no other special character, so no assertion was weaker |
| F1 | the rule took the frame's first font ask as the start of the bootstrap's font wait, and the first is the enhance step's | `52e6138c1b`: the frame's clock logs the bootstrap's own ask (the run of asks that names an italic face) and when its faces settled, and the rule reads those (point 4, "Which ask starts the wait") | a first ask at 6 000 ms before a long task, the bootstrap's at 8 640 ms, the port at 8 800 ms and the watchdog at 10 000 ms: red under the old rule, "the ready was lost (its font wait over at 7500 ms)"; now a repeat, "its font wait running since 8640 ms". The same frame with its bootstrap's faces settled stays red, with the bootstrap's figure |
| F2 | the page's two waits before the mount took the frame's boot allowance too, so the plain view could come up to three allowances later | `027b5c246e`: those waits keep the parse budget alone, carried by the mount plan as `assetWaitMs` beside `watchdogMs`; the reader lab waits its own watchdog for both, as before (point 1, call 4675) | the faces wait pinned by value at 2 s for a small document held the mount past it (expected 1 call, got 0), and the plan had no asset wait; with the Mermaid wait put back on the watchdog, the bridge's Mermaid wait case fails (1 failed). `reader-bridge.test.ts`'s two cases changed by the coordinator's leave |
| F3 | the design's fallback row reads "within the budget", which the watchdog now passes by 3 s | a dated clause beside that row in the design, and one sentence in D-9512 (For the ledger) | words only |
| F4 | "13 of 13 against an always-repeat stub" could not be reproduced | the stub is stated and measured: 11 of 14 (point 4's row in the table) | words only |
| F5 | "with D-9512 in the tree but before this wave's commits" | "in the working tree before it was committed" (point 1) | words only |

The unit files after the round, alone through the fleet test wrapper: `reader-attempts.test.ts` 14, `reader-policy.test.ts` 81,
`reader-bridge.test.ts` 105 and `reader-faces-deadline.test.ts` 2, all green; the console's compile check is clean. One run of the
worst case on `027b5c246e`, from a fresh build, was green in both skins on the first mount, and its clock found the bootstrap's ask
(ms after the insertion, `refined` then `instrument`): the first ask at 851 and 756, the bootstrap's at 2 135 and 2 036, its faces
settled at 4 821 and 4 553, the port at 4 822 and 4 553, and the ready posted at 4 822 and 4 554. The first ask came 1.3 s before the
bootstrap's, the gap F1 is about.

## What I found and left

| Found | Measured | What a person sees | Where it goes |
|---|---|---|---|
| A frame error after the port spends the document's fragment | the order is `ready`, then the error, one render between; it is reached by a boot-gate refusal, a render error and a protocol error, each after the port arrives. The console's `onReady` runs once before its fallback: `ReaderFrame.tsx` spends the fragment there, as its own comment has it ("a fallback raised before ready … keeps it for the plain view's scroll"), and publishes the reader bar for one render | a document opened at an anchor whose frame fails this way opens in the plain view at the top, not at its anchor; the 11 ms of the reader is not seen | ticket `close-fu-reader-fallback-after-ready-keeps-anchor`, for the wave that next holds the fragment and place code (call 4592). Ready before error is the bridge's protocol, so the library is not at fault, and it is untouched |
| The drawer's ready wait is point 1's wait | `docsDrawerRig.ts` waits for "the frame in, Formatting gone" as reader-mode's `open()` did | nothing; a red there runs its whole wait and says little | a carry: give the drawer rig point 1's wait (the rig was held by wave 122 during this wave) |
| The own-tab entry's lost tap | point 3 | nothing | the next red names it |
| The chosen part's lost row tap | point 5 | if the head change is the cause, a tap on Print just as the reader finishes starting does nothing (not measured) | the next red names it |
| Print's preparation on a busy box | point 5's case, at its first step, before the turn: the first part's preparation ran past Print's own wait of 10 s a part (`PRINT_WAIT_MS`, spec 4.6) and the worker was ended under it (`the worker was ended under a print job (a part let go at its wait)`, the log reading `asked 2, trees 0`). On this branch 4 of 20 runs alone, in two bursts, on a box at a load average near 10 with tasks waiting for a CPU 55 to 65% of the time, the case taking 52 to 124 s where CI's daily runs take 18 to 28 s; on `main` at `e045c5f135`, 7 of 9 runs under load. After this wave, a red at that step means Print let a part go at its own wait on a busy box, not a wait this wave set | Print waits its 10 s a part and prints that part as plain text with "This part was not ready in time to print." | ticket `close-fu-print-part-wait-under-load` (closeout). Print's wait, the case's fixture and its assertion that every part was prepared and none let go stay as they are (call 4617) |

## What a later wave must know

- A bump of the reader library's pin rechecks `READER_FONT_WAIT_MS` (`pwa/browser/reader-attempts.ts`, 1 500 ms) against the
  library's own font wait. The constant mirrors pinax-lib 1.2.0's bootstrap, its comment names that version, and nothing fails when
  a later pin changes the figure (call 4611: no guard in this wave).
- The same bump rechecks how the frame's clock finds the bootstrap's font ask (fix round 1, F1; point 4): that the bootstrap's
  wait still asks for an italic face, that no other caller in the frame's bundles asks for one, that the wait's asks are still made
  in one run before its timer starts, and that nothing between `enhance()` and that wait yields on the Docs reader's path. If any of
  these moves, the clock may miss the bootstrap's ask, and the rule then gives a frame idle with its port no font allowance.
  Nothing fails on its own when that happens: a frame that posts `ready` passes either way.

## For the ledger

- D-9511 and D-9512 are defined in the W8a plan's "Deviations found", with dated clauses at Task 5's Decision (6), its watchdog case
  and Task 10's row 12, and one at the plan's E14 measurement, whose "2 s watchdog" is 5 s for that document since D-9512
  (2026-12-09). The W8a results' measurement of the worst case (ready 1.41 to 1.46 s) is left as measured then.
- The rich reader and shared renderer design (`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`)
  carries one dated clause beside §4.6's fallback row ("No `ready` within the budget"): since D-9512 the budget there reads as the
  budget plus the frame's boot allowance, and the page's waits before the mount keep the budget alone. No approved sentence is
  rewritten (fix round 1, F3). D-9512 says the same.
- The review's "points weighed that are not findings" (review run 5626) go to the ledger as written there.
- No merged note is edited.

## What a person sees

The reader takes a moment longer to give up on a frame that never starts: the plain view comes at most 3 s later than before, and
only for such a frame (5 s for an ordinary document, up to 13 s for the largest). The waits before the frame is put on the page, for
the diagrams' code and the reader's faces, are as before. A frame that fails outright still falls back at once, and a reader on a
slow device whose frame was only slow to start now gets the formatted page where it used to get the plain view. The largest
documents can still fall back to the plain view on a slow device, by design: that bound is the product's. On this wave's test
machine, when it was not starved, the largest document formatted inside 13 s in 20 of 20 runs (ready 4.6 to 8.4 s); when it was
starved, it fell back in every run. Everything else in this wave is in the tests: they wait for what they mean, and when they fail,
they say what the page held.
