# Effortless install, a follow-up under wave 12 (`sizing-4`): the session slice's step down on update

Plan: `docs/superpowers/plans/2026-12-10-effortless-install-sizing-4.md` (index
`docs/superpowers/plans/2026-12-05-effortless-install.md`). Carries review 5651 of wave 12 (#4668), as ruled in calls
4735, 4736, 4743 and 4745, and fix round 1 on review 5660 (call 4763; C1 ruled in scope by call 4764). Review 5666's
minors, and the items review 5660 carried, were closed by follow-up `bootstrap-4` (call 4784; its note, `bootstrap-4.md`,
lists each). This note records what was built, what was measured, and what the ledger should learn.

## What was built

- **F1, the guard** (`ccd/ccrc#@slice-step-down`). After `_slice_limit` sets the session slice's `MemoryMax` from
  `sized.env`, `_slice_step_down` compares it in bytes (`_slice_bytes`) with the installed drop-in's (`_slice_installed`).
  When it is lower, the slice's use is read once (`_slice_use`), and the drop-in keeps its installed value, with a WARN,
  unless the use plus a margin (the larger of 1G and a tenth of the new cap) fits under the new cap. The use is anon plus
  shmem from the slice's `memory.stat` (call 4745), at the cgroup `systemctl --user show app-claude\x2dsession.slice -p
  ActiveState -p ControlGroup` names (bounded at 10 s); `MemoryCurrent` is not used, because it counts page cache that
  reclaim drops. Three answers, never folded: bytes, `idle` (an inactive slice, which counts as 0) and unmeasured (a failed
  call, no state line, an empty cgroup path, a missing or unreadable `memory.stat`, or a missing or non-numeric field),
  which keeps. Every keep WARN ends with the way out: pin `CCRC_SESSION_SLICE_MEMORY_MAX` in `ccrc.env` to move it now. A
  pin in `ccrc.env` or the environment is never guarded, and a box with no `sized.env` takes no new path (D8, D12). Install,
  update, `deploy.sh agent` and `sizing apply` all render through the same function, so all take the guard.
- **Fix round 1, C1: the installed value's unmeasured shapes keep too.** When the installed drop-in exists but cannot be
  read, or its `MemoryMax=` is one `_slice_installed` refuses (`infinity`, a lower-case unit, two lines), a sized value
  does not move it: its value cannot be re-rendered, so `_slice_step_down` WARNs (ending with the same way out) and
  returns 1, and `_inst_slice_limits` renders nothing, so the drop-in stands as it was, its swap line included.
  `sizing apply` then says it left the drop-in as it stands and that the slice kept the limits its drop-in had. A box with
  no drop-in, or no `sized.env`, takes no new path.
- **Fix round 1, F1: the op's read of the old file.** `deploy/sizing-op.mjs write` reads the old `sized.env` for the
  moved-key lines only when it resolves to a regular file (`statSync` since follow-up `bootstrap-4`, review 5666's M2: it
  was `lstat`, so a link to a regular file printed no lines). A FIFO, a link to one, a dangling link or anything else reads
  as no before: no lines, and the rename replaces it as it did before this branch (a FIFO there had hung install, update
  and `sizing apply`).
- **Fix round 1, S3.** The shared keep WARN ends "a later update or `sizing apply` moves it once that cause is gone",
  since in the unresolvable-percentage arm the use is not the blocker. The same line, so no line was added.
- **F1, `sizing apply`'s words** (`ccd/ccrc-sizing`, call 4745). When the guard keeps, the re-render line names the kept
  `MemoryMax` and says a later update or apply moves it, and the closing line says the slice kept it at the reload and took
  its other limit, never that it took its limits. `_slice_step_down` hands the kept value over in `SLICE_KEPT`.
- **The install fixture's `systemctl`** (`server/test/ccrc-installFixture.ts`, the hunk agreed with its holder, run 5649)
  answers the slice's `show` as an inactive slice, since a fixture box runs no sessions; a case may plant another answer in
  `<home>/fixture-slice-show`. Without it the guard read the fixture's slice as unmeasured, and `ccrc-sizing`'s never-sized
  apply case went red wherever the derived slice is under 24G (the test box, and any 16 GiB runner).
- **F1, the moved keys.** `sizedEnvMoves` (`shared/sizing.mjs`) compares the sized.env before a rewrite with the new
  derivation. `deploy/sizing-op.mjs write` prints one `KEY: from <old> to <new>` line per moved key, with `none` for an
  absent one. `_sizing_write` captures them, and `_inst_sizing` prints them on a rewrite as `install: sizing: …`. Nothing is
  printed when nothing moved. D-9531 says why the comparison lives in the decider file.
- **F2.** D-9529, `sizing-3.md` and the env example's swap key say the session slice's swap is still a quarter of the slice,
  so it moves with it. Two decider rows pin it: 64 GiB with 16 GiB of swap gives 11G (14G before wave 12), and 32 GiB with
  16 GiB of swap gives no line, under the 6G built-in (7G before).
- **F3.** D-9529 and `sizing-3.md`: "the excess is never above today's; an opted-in box of 11 to 16 GiB does lose 1 to 6
  GiB of session slice on its next update; D8 covers boxes that have not opted in".
- **F4.** The env example says the other direction of "pin both or neither" (a session slice pin near the machine's memory,
  beside a derived test cap, sums past the machine less its reserve), and the slice key's paragraph points back to it. That
  paragraph also says what the F1 guard does on an update.
- **F5.** The property is titled "the session slice never exceeds avail". It asserts that directly, and holds the excess
  against the literal built-in 6.
- **m1.** The env example, `_test_knobs`' header and `ccd/ccrc-test`: the test slice keys are read from `ccrc.env`, else
  `sized.env` for the sized keys, else the default, and a session's environment is ignored.
- **m2.** The env example: from 16 to 34 GiB the test cap is the built-in 6G, not derived.
- **m3.** Doctor's graph-sizing WARN names `overlord sizing` and both keys, so a pin keeps the two caps fitting the machine.
- **m4.** `TEST_MEMORY_BUILT_IN_GIB` and `TEST_CPU_BUILT_IN_PERCENT` are read from `TEST_BUILT_INS`' strings, which the
  existing case already holds equal to `ccd/ccrc`'s defaults. The `.d.mts` file needed no change for them, because neither is exported.
- **m5, m6, m7.** `sizing-3.md`: `ccd/ccrc-sizing`'s change in ca795f5b93 (words only), the cores in the 35, 11 to 15, 10
  and 5 GiB rows (the quota's "built-in" holds at those core counts only), and the fix round's red-first record, re-measured
  (below).

## Measurements

- **Red first (F1):** `slice-limits-step-down.test.ts` and its fixture as committed at 6ae9e73c5b, run over the merge base
  c59608fa9d (no guard and no `sizedEnvMoves`): 14 failed / 8 passed of 22. To reproduce: check out c59608fa9d, then
  `git checkout 6ae9e73c5b -- server/test/slice-limits-step-down.test.ts server/test/installTreeFixture.ts`, and run that
  file. Red: use above the cap, use within the margin, the 1G margin floor, the four unmeasured shapes, a lower value in
  another unit, an installed percentage, the three `sizedEnvMoves` cases (the function did not exist), `_inst_sizing` with
  a move, and the real update. Green before and after, as today's behaviour: use below by more than the margin, use at
  exactly the cap less the margin, idle, a lower pin, no `sized.env`, a higher or equal value, nothing installed, and
  `_inst_sizing` with no move. The count first written here, 13 / 9, was taken over a tree no commit names (review 5660,
  R3); this one replaces it.
- **Red first (call 4745's addendum):** with the reader moved to `memory.stat`, the way-out sentence and apply's words, the
  new tests were run against the `ccd/ccrc` and `ccd/ccrc-sizing` before that change: 13 failed / 26 passed of the 39 run
  (the step-down file's 25 cases and `ccrc-sizing`'s 14 apply cases). Red: every case that reads the slice's use through
  the new `show` and `memory.stat` (above, below, page cache, the exact edge, the 1G floor, the four `memory.stat` and
  cgroup unmeasured shapes, another unit, the percentage), the real update's way-out sentence, and the new apply case.
  After it, 39 passed.
- **Mutants of the guard**, each run against the F1 cases and each killed: the margin without its 1G floor (the 1G case),
  `above` turned into `at or above` (the exact-edge and 1G cases), the guard taking pins too (the pin case), and `inactive`
  read as unmeasured (the idle case).
- **m7, re-measured.** Fix round 1's decider tests (at 364cecd5be) were run against the decider before that round (at
  ca795f5b93) in a scratch worktree: 6 failed / 68 passed of 74. Red: the 11, 12 and 15 GiB rows (3G, 4G, 7G), the band-sum
  property (vitest stops at its first failure, 11 GiB; counted over its whole sweep, 25 size and swap pairs fail, 11 to 15
  GiB with each of five swaps), the never-decreasing property, and the terms case (its 12 GiB plateau term). This matches
  the review's count. `sizing-3.md` now records all six.
- **Red first (fix round 1), each case red with its guard deleted or before its fix:** the FIFO case against the op before
  F1 (1 failed of 78: its 10 s bound fired); the F2 case with `_plat_timeout 10` deleted from `_slice_use` (red at its
  18 s bound, the driver ended by it); the F3 case with `[ "$why" != rewritten ]` deleted (a `from none to 88G` line
  printed); the four C1 step-down cases and the apply case before the arm (4 failed of 31, and the apply case's drop-in
  rewritten); and the four C1 step-down cases again with only `_inst_slice_limits`' new `|| return 0` deleted.
- **Growth:** `ccd/ccrc` +40 net code lines against the merge-base (+39 before fix round 1; C1's arm took the one line
  left, at the cap of 40; comments and blanks excluded, measured with the guard's own `codeLines`),
  `ccd/ccrc-doctor-checks` +0, `ccd/ccrc-sizing` +8 (no cap). One trap for the record: the guard's bash stripper reads
  `x << name` as a heredoc opener, so an arithmetic shift by a variable (`$(( n << sh ))`) made the rest of the file count as
  heredoc body (+6110, which `growth-check` reported as `GROWTH_OVER`). The code uses `* 2 ** sh` instead, and
  `growth-check` with `GROWTH_CHECK=1` now passes.
- **Two reds the scoped runs caught.** The first full scoped run had `ccrc-sizing`'s never-sized apply case red (the
  install fixture's `systemctl` did not answer the slice's `show`; fixed by the fixture hunk above). The final batch had
  `ccrc-install-tree`'s "the env file is named once" case red: the keep WARN spelled `~/.ccrc/ccrc.env`; it now names it
  through `BOX_ENV_FILE`.
- **Two more on the first fast run** (at `4024abf0ee`), both whole-tree guards not re-run after that last fix. The settings
  census's C8 (c) refuses a line that names a setting beside `BOX_ENV_FILE`, which the WARN did; the path now sits in the
  `env_at` local on the function's `local` line. The shellcheck ratchet counted a new SC2034 on `SLICE_KEPT`, which only
  `ccd/ccrc-sizing` reads; one `# shellcheck disable=SC2034` line with its reason now sits above its set. No net code line.
- The suites the brief names, and the guards, are listed with their counts in the wave-done.

## For the ledger

- **D-9531** (`moved-keys-owner`): defined in the plan. The comparison is `sizedEnvMoves` in `shared/sizing.mjs`, beside
  the format it reads. The op prints it, and `_inst_sizing` relays it. `sizing apply` keeps its own from-and-to lines,
  which name each value's source.
- The brief said the use is read "with the systemd calls `ccd/ccrc` already makes for the slice". `ccd/ccrc` made none for
  the session slice, as the addendum (call 4745) confirmed. The new call takes the shape `ccd/ccrc-test` uses for
  `ccrctests.slice` (`systemctl --user show <slice> -p …`), bounded by `_plat_timeout`, and reads `memory.stat` under
  `CCRC_CGROUP_ROOT` (default `/sys/fs/cgroup`), the seam `ccd/ccrc-test` already reads `memory.events` through. Not a
  deviation: rule 2 of the plan names the call (call 4745), and its 10 s bound is named there too since follow-up
  `bootstrap-4`. Review 5660 carried S6 (call 4763) rather than ruling it; `bootstrap-4` found no departure, so it takes
  no D-number. The bound has a case that goes red without it (F2), and on both sides since `bootstrap-4` (review 5666, M3).
- `settings-defaults-census.test.ts` (held by run 5649) reads `_inst_sizing`; it stayed green with this change (8 passed),
  so it was not touched.

## Residuals

- **The swap cap is not guarded.** `MemorySwapMax` falls with the slice (F2) and the reload applies it at once. Lowering
  `memory.swap.max` below the slice's current swap use stops further swap-out; it pushes nothing back into memory (corrected
  in fix round 1, C5/S4).
- **What the use leaves out.** The read is anon plus shmem (call 4745). Kernel memory, unevictable pages and zswap count
  against `memory.max` but are outside that read; the margin is their only cover.
- **An unresolvable percentage keeps the installed value.** Pinned since follow-up `bootstrap-4`: `_slice_bytes` reads
  `meminfo` under `CCRC_PROC_ROOT` (the doctor's fixture seam), and a case with no `MemTotal` keeps 100% and WARNs.
- **During a keep, the files and the drop-in differ.** `sized.env` and doctor's `sizing` rows show the new value (88G)
  while the drop-in carries the kept one (109G), until a later update or `sizing apply` moves it. The WARN says which
  value the slice keeps. On a box of about 35 GiB or more, a keep also leaves the kept session cap and the derived test
  cap summing past the machine's memory less its reserve, by up to the test cap (109G and 21G against 109G on the large
  box), until the next update or `sizing apply` (fix round 1, S1).
- **A drop-in left as it stands holds everything it carries** (C1). While its `MemoryMax=` is one the renderer refuses,
  including one below the renderer's floor (`0`, `512M`, a bare number), an update renders nothing there: a swap pin in
  `ccrc.env` and any change to the shipped template wait too, though the WARN names only the memory key. Fixing or
  removing the drop-in, or pinning the memory key, ends it (found by this round's own review pass).
- **A sized line the reader refuses renders the default over a refused drop-in** (review 5762's F1, ruled words only in
  follow-up `bootstrap-4`'s fix round 1). When `sized.env`'s `CCRC_SESSION_SLICE_MEMORY_MAX` line is empty, cannot be
  decided, or the file cannot be read, `_ccrc_knob` refuses it and `KNOB_FROM` is not `sized`, so the step-down gate in
  `_inst_slice_limits` is skipped and the stand arm never runs: `_slice_limit` falls to the 24G default, and that default
  is rendered over an installed drop-in whose `MemoryMax=` the renderer refuses (`infinity`, a lower-case unit, two
  lines). It stays because the gate is the merge base's, unchanged here, and the sizing op never writes an empty key
  line. No test pins it: `slice-limits-step-down.test.ts` covers a refused value that parses
  (`88gb`), and `slice-limits-config.test.ts` covers `6GB`.
- **Removing the drop-in lifts the guard for one update** (review 5666's C, kept by its refuters as advisory). With no
  drop-in, an update takes no new path, so removing a stood drop-in and then updating while the slice's use is above the
  new cap renders the sized value unguarded, as on a box before this branch. The WARN's "fix or remove it" names that way
  out; pinning the memory key does the same knowingly.
- **Carried from review 5660, minors** (each closed by follow-up `bootstrap-4`; its note says how):
  - C4: a moved-key line prints while a keep holds the drop-in, and for a key `ccrc.env` pins, since `sizedEnvMoves`
    compares `sized.env` alone; words only, now said in `ccrc.env.example`'s slice paragraph.
  - C3's narrower mutant: a case now pins a lower value through the environment.
  - R4: the step-down cases read a fixture `meminfo` (`CCRC_PROC_ROOT`), never the real one.
  - R5: a case reads an old `sized.env` that exists but cannot be read (no moved-key lines).
  - R6: the `[ "$was" != "$SLICE_LIMIT" ]` short-circuit is no longer equivalent: an equal percentage with no `MemTotal`
    renders unchanged and quiet only through it.
  - R7: the reset in `_inst_slice_limits` is pinned by a second render in the same shell.
- **m1's manual lines are not changed here:** `docs/manual/README.md` is held by another run. The words to change:
  - about line 1403: "hold for the whole box, so they are read from `ccrc.env` alone (the reader's `file` mode)" becomes
    "hold for the whole box, so they are read from `ccrc.env`, else `sized.env` for the sized keys, else the default (the
    reader's `file` mode); a session's environment is ignored";
  - about line 7827: "read from `~/.ccrc/ccrc.env` alone because the slice is the whole box's" becomes "read from
    `~/.ccrc/ccrc.env`, else `~/.ccrc/sized.env` for the sized keys, else the default, because the slice is the whole
    box's";
  - about line 7835: `CCRC_TEST_HEAVY_SLOTS` "(default 2, also read from `~/.ccrc/ccrc.env` alone; …" becomes "(default
    2, also read from `~/.ccrc/ccrc.env`, else `~/.ccrc/sized.env`; …". `CCRC_TEST_WIDE_FILES` on the line above is not
    sized, so its "alone" is right.
- **A slip:** the first edit to `shared/sizing.d.mts` was an append through a shell heredoc, not the Edit tool the brief
  requires. It was reported, and every later edit went through Edit or Write.
