# Wave 343, macOS legs I: the last reds before the stable promotion

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md` (its "second measurement" rules: no file in two PRs, a
red-first test for a product defect, never a darwin skip, a timeout raised only with a measured reason). Base: main
`8c54e7df77`. The measurement is macos.yml run 47581060500 on main `2ec0bc9003`, read once from its failed-job logs. No
deviation number was allocated with the brief; the one product defect below is `D-9458`, which the coordinator minted
for it.

## What the third measurement showed, row by row

| Row | Mac | Linux | Verdict | Change |
|---|---|---|---|---|
| test-macos 5/12, the step's 45 minutes | the shard was still finishing files one second before the cut (`collect-latch` passed at 00:00:36, the cut at 00:00:37); the ccd-prstate lines are from 23:31, half an hour earlier | n/a | capacity, not a hang | `macosFull` plans up to 16 shards |
| testbox-box-update, "an updater ended in mid-drain" | `expected 1 to be +0` on the lock: the request was withdrawn, the lock still held | green, but red with a slow `systemctl list-units` | **product defect** | the exit chain unlocks the open file with `flock -u` |
| ccrc-update-kept, "arm 1 whose own gate fails hands arm 2 the NEW tree" | ran to its end in 63.6 s, past its 60 (its sibling "arm 1 whose own gate fails points ~/ccrc back" took 44.8 s there) | 42.8 s | slow, not a hang | the suite's Darwin deadline (D-8398) |
| ccrc-update-flip-backups, P4 | ran to its end in 70.1 s, past its 60 (P1 2.1 s, P3 1.9 s, P18 43.8 s) | 33.2 s | slow, not a hang | the suite's Darwin deadline (D-8398) |
| artifacts-content, "no response writes into a body under way" | cut at its 90 s (its siblings 26 ms) | 0.1 s | **a hang, cause unmeasured** | the wait is bounded and names the server's state |
| typecheck-tests, the server tests' compile and the `--listFiles` exclusion case | ran to their end in 135.5 s and 154.9 s, past their 120 (this wave's Mac run 47604201830) | green | slow, not a hang | the suite's Darwin deadline (D-8398) |

The sixth row was missed by the first read. On run 47581060500 the same two cases were red. They were in shard 5, whose
45-minute cut came before the failure summary printed, and the shard's per-file line (`12 tests | 2 failed`) was read
only as part of the cut. This wave's own Mac run, with shard 5 finishing in 35.7 minutes, printed them.

The Test step of each shard (minutes): 37.0, 31.7, 38.8, 36.2, 45.2 (cut), 36.1, 21.1, 40.9, 37.8, 34.6, 38.3, 34.7. 432.4
in all, a mean of 36.0, and the longest 1.254 times the mean (the first round wrote 452 and 1.2, two errors that cancel;
the review re-added the twelve, and the ci-shards case now derives both from them). The plan job did pack by the Mac's own times (the
`testtimes-macos` artifact of run 47472632919), so the spread is what a packed plan leaves.

## The second round: what the wave's second Mac run showed

The coordinator asked for one more round (call 3744) after this wave's second Mac run, macos.yml run 47628446721 on
`1074270848`. In that run, the six rows above were green. Two shards were red, and a third case came within 4 s of its bound.

| Row | Mac | Linux | Verdict | Change |
|---|---|---|---|---|
| mutation-floors, the worker's heap | "Reached heap limit", Mark-Compact at about 1941 MB, in both of this wave's Mac runs (507 s and 476 s) | green | the Mac runner's default heap, which Node sizes from its memory; nothing in the step set one | `NODE_OPTIONS=--max-old-space-size=4096` on the Test step, and a step before it that prints the runner's memory |
| ccrc-install-role and ccrc-install-units, the fleet install on a pty | `expected -1 to be +0`: the fixture's own 19 s pty guard killed both runs, at 19.2 s and 19.7 s, while they were still in doctor's checks; one install alone took 18 to 22 s there | green | slow, not a hang | the D-8398 Darwin deadline on the guard (`runInstallTty`) |
| ccrc-install-role, "floor: written by the LAST step" | three installs ran to their end in 62.0 s, past their 60 | green, 29.2 s | slow, not a hang | the D-8398 Darwin deadline, which the install-tree pin (final review F4) now accepts beside `scaled` |
| the compile suite's helpers case | 116.3 s against its 120 | green | slow, not a hang | the D-8398 Darwin deadline, as on its two siblings |

The install fixture and the install-tree pin belong to another run's claims (#4430). Their holder agreed, by peer packet,
that this PR carries the two hunks exactly as sent, and each side resolves its own sync when it lands. The pin was
measured red on this branch with the floor case's new bound and without its hunk, and green with it.

## The third round: the hung-boot bound (D-9459)

The wave's third Mac run, macos.yml run 47646290434 on `0d0d2f41ec`, was green on 15 of 16 test shards; the heap,
install and helpers rows above held there. Shard 15 was red on one case, which the coordinator then gave this PR (call
3780).

| Row | Mac | Linux | Verdict | Change |
|---|---|---|---|---|
| boot, "a hung ccd (sleep 600 ...) does not delay listen" | `boot took 8203 ms against a hung ccd, over the 8000 ms bound`; 8084 ms red in the first Mac run, 6988 ms green in the second; its hang check passed all three times | green, 6.5 s | slow, not a hang | the D-8398 Darwin deadline on `HUNG_BOOT_BOUND_MS` (24 s on darwin) and on the wait before it, `HANG_GUARD_MS` (60 s), which must stay past the bound |

The bound alone would have turned a control red on the Mac. The control "the verdict goes red when boot awaits a race
with a 10s sleep" proves the bound sees a long await, but the race ends at about 10 s, when the caps read's own timeout
kills that call: under a 24 s bound. Run on Linux with the darwin factor forced, that control failed on the hang check
alone, with no failure from the bound. The control is now an awaited sleep that kills nothing, 2 s past the bound in force:
10 s on Linux, as before, and 26 s on darwin.

| Measurement | Result |
|---|---|
| the file on Linux | 9 of 9 green; the sleep control 12.2 s |
| the file's boot rows with the darwin factor forced (one run, then reverted) | 6 of 6 green; the sleep control red as it must be, in 28.1 s |
| the old race control under the forced darwin bound | red: only the hang check failed, the bound did not |
| the bound check removed | the sleep control red; the other three controls green, since they judge the hang check |

The hang check is unchanged on every platform. The gap, in plain words: on darwin the bound does not catch an await
under about 22 s that kills nothing. The hang check still sees any boot that outlasts the caps read's 10 s timeout (the
bound-removed row above failed on it too), so what darwin misses is such an await that ends before that timeout. An
await before the caps read starts delays the read itself, so no call is killed and the bound alone sees it: on darwin
the gap there is up to about 22 s (the review's F3).

## The lock (D-9458)

`deploy/testbox/bin/box-update` takes the box's update lock on a descriptor every child it starts inherits. The drain's
`sleep` already ran with the descriptor closed, but any other call in flight when the updater is ended (the drain's
`systemctl list-units`, a report write) outlives it and keeps a copy, so the lock stays held until that call ends. The Mac
is slow enough to catch one. The new case makes the window on any box: a `list-units` slowed to 4 seconds, the updater
ended one second into it.

The fix is one exit arm, `_tbu_release`, added the moment the lock is taken. It withdraws the drain request (the lease that
was its own arm before) and then runs `flock -u` on the descriptor. `flock -u` unlocks the open file itself, which every
copy shares, so no process the updater started keeps the lock once it is gone. The request goes first, so a next updater
that takes the lock never has its own request removed. flock's stdout goes to /dev/null (Homebrew's flock and a closed
stdout, wave 342).

The review (F1) found the other side of that unlock: it frees the lock for every copy, so an updater whose own pid is
signalled alone (not its unit's cgroup) could leave a writer it started, a stage copy or a dependency install, running
with the lock free, writing into the next act's stage. On main that writer's copy kept the lock held, and a next updater
deferred. `_tbu_release` now ends this shell's descendants first, with the watcher's own `_tbu_kill_tree` (TERM, sent
and not awaited, so the unlock still frees a copy a dying call holds). The new case slows the drain request's write and
signals the updater while it runs. Measured: red without the kill (`{ free: true, live: true }`, the lock free beside
the live writer); green with it, the writer gone; and green on main's close-only release, by the other arm (the lock
held, a next updater deferred, exit 3), where the drain's read-only case is red as before.

Review 5180 carried two points on those cases (wave 348). F1: once the kill was in, no case reddened without `flock -u`,
because the TERM ends the slowed call before the test reads the lock, so its copy of the descriptor is gone either way.
The unlock still matters for a descendant that outlives the TERM, and a new case makes one: the test driver's
`TBS_DEAF` knob has the drain's `list-units` ignore TERM (it and the sleep it starts) for 8 seconds. The case reads the
call live first, so it cannot pass on a call that already ended, then reads the lock; only the unlock frees it. A1: the
signalled-alone case's late-file arm proved nothing, since the exit chain removes the work directory, where the write's
source lives, before the release runs, so an orphan finds no source and writes nothing with or without the kill. The arm
is gone. The live writer is the evidence, read against two seconds of wall clock rather than a count of process-list
reads, and the slowed write lasts 8 seconds, not 4. The slow line now names the drain request's write alone (the
driver's `TBS_SLOW` prefix is a glob), because slowing every install of the act took the case's wait for the writer past
its bound when the case ran alone on a fresh box (measured: `expected false to be true` on the writer, 4 of 4).

## The artifacts hang, as far as Linux could take it

The case writes a 768 KiB first half and holds the rest, then sends bytes Node cannot parse (a chunk extension past its
limit) on the same socket, and waits for the server to close it. Linux's loopback takes the whole first half at once
(the server socket reads `wrote 788400` at the send), so the server is never under backpressure when the bad bytes come.
A Mac's smaller loopback buffers would leave the server waiting for a drain, and Node's HTTP server pauses reading a
socket whose writer needs a drain when the next request's head arrives. Six Linux variants (the bad bytes in pieces,
the client reading in slow bursts, the client stopped while the head arrived, the rest sent only after the drain) all
closed, in 24 ms to 4 s, so that theory does not yet explain a wait that never ends. Nothing in the product is changed
for it.

What changed is the test: the wait for the close is bounded at 10 s (30 s on darwin by the D-8398 factor), and a
connection still open then fails with the server socket's state at the send and at the bound: paused for backpressure,
needs a drain, bytes queued, written and read, destroyed. No assertion changed. The next Mac run that meets the hang names
its cause in that line; a fix is a wave of its own, cut from it.

## Mutation rows

| Mutant | Expected | Measured |
|---|---|---|
| `_tbu_release` without its `flock -u` line | the TERM-ignoring case ("an updater ended while a call of its drain ignores the TERM", wave 348) reds on the lock | red, `expected 1 to be +0` (the Mac's own words), 3 of 3; the slow-call case is green on this mutant since the kill was added (review 5180 F1), so the TERM-ignoring case is the one that pins the line |
| the release arm never added | both mid-drain cases red on the request | red, `expected true to be false`, twice |
| `_tbu_release` without its `_tbu_kill_tree` line (review F1) | the signalled-alone case reds: the lock free beside a live writer | red, `expected { free: true, live: true } to not deeply equal` that; re-measured in wave 348 with the wall-clock read: 3 of 3 alone and once in the whole file |
| the bad bytes never sent (artifacts) | the bounded wait fails with the state, not a hang | red at 10.1 s, the message naming the state |
| `macosFull.max` back at 12 | the PROFILES pin, the 16-shard case and the measured-spread case red | not run as a mutant; the measured-spread case asserts inside itself that a 12-shard plan passes the 45-minute step at the measured spread |

## Not changed, for the ledger

- The artifacts hang's cause is unmeasured; the bounded case is the instrument.
- Wall clock: 16 shards over the organisation's five macOS slots is about four waves of about 30 minutes, near the two
  hours 12 shards took (23:11 to 01:04 on run 47581060500).
