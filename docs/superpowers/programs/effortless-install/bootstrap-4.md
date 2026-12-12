# Effortless install, follow-up `bootstrap-4` (numbered wave 8 of 12): the minor points of four reviews

Run 5761. Closes the minor points of review 5659 (on #4678), reviews 5660 and 5666 (on #4680), review 5760 (on #4724,
merged) and A4, as the coordinator's brief lists them. Plans touched: the sizing-4 plan
(`docs/superpowers/plans/2026-12-10-effortless-install-sizing-4.md`) and the bundles-3 plan
(`docs/superpowers/plans/2026-12-10-effortless-install-bundles-3.md`), words only. The index and the programme ledger
are not edited. This note is the checklist: every item by its review and id, and what was done with it.

**Deviations:** none. D-9532 was issued to this follow-up for one departure; none arose, so it is unused (S6 below was
measured against the plan's rule 2 and is not a departure).

## Review 5760 (#4724)

- **N1, fixed.** The go-on line no longer claims the tree's age or a doctor verdict. It now reads `install.sh: ccrc install
  exited <n> but wrote its completed-install record in this run, so its spine completed — going on to the setup and the
  final doctor`. install.sh's header and step 8 comments say what the arm proves and no more (a closing doctor that dies by
  its own exit or a signal reaches it too). The manual (around its line 884, claimed and ruled yes by the coordinator) and
  `bootstrap-2.md` item 9 say the same. The test pin `WENT_ON` matches the whole line. Red first `25c7f0c526` (4 failed,
  7 passed on the old line), fix `0d0d8ec7e1`, docs `2c2513bc27`.
  The wave 8 plan's step 8 (around its line 65) and its D-9573 entry (around its line 188) still carry the age wording:
  N1 does not name them, and the brief forbids no edit there but asks none, so they are left for the ledger's fold.
- **N2, fixed.** Runbook step 12c names the consent question (`install.sh: proceed with this plan? [y/N]`), which `--yes`
  skips. Step 12f's reinstall passes `--yes` and says why it converges with no prompts. `runbook-holds.test.ts` gains two
  cases, which read the question off `_bs_consent`'s `printf` and pin 12f's command. Red first `e0ff7e8f16` (2 failed),
  fix `4fb7ccc944` (30 of 30).
- **N3, N4: out of scope** (the brief). N3 is the index's Review focus 1, which a wave may not edit. N4 is #4724's merged
  body.
- **N5, fixed (words).** install.sh's `_bs_grant_end` comment and `bootstrap-2.md` item 1 say a standing passwordless sudo
  rule is not ours to end: under one, the children can still run sudo without a prompt, and this script makes no sudo call
  after the packages step. Commits `0d0d8ec7e1`, `2c2513bc27`.
- **N6, fixed (words).** `_bs_record_id`'s comment says absence is `_bs_installed`'s answer, so a record under an
  unsearchable directory reads `absent`; rc 1 only when `ls` cannot read the identity of a record that tests present.
  `_bs_record_written`'s comment and D-9573's sentence in `bootstrap-2.md` are narrowed to match. Commits `0d0d8ec7e1`,
  `2c2513bc27`.

## A4: the runbook's 12b on a fork

**Chose: say so.** Step 12b's sentence on a fork (set `CCRC_RELEASE_BASE_URL`) now covers the `install.sh --release`
commands of 12c and 12f too. The script's built-in repository is not changed, so the runbook names the variable instead
of passing the fork through. Commit `4fb7ccc944`. The second half of A4 (a box already on the private Node still reads
the plan line naming `ccrc update --private-node`) stays as `bootstrap-2.md` records it: the line is true there.

## Review 5659 (#4678)

All carried items are comments, notes and one test's platform gate; none changes behaviour.

- **F1, fixed.** The engine library's UTF-8 residual now describes v249's mechanism: the start job fails, `systemd-run`
  exits non-zero, and `_ge_start` removes the marker and the file and returns 1, on every install. `bundles-3.md`'s E
  bullet and its Left over line, and the bundles-3 plan's E line, say the same. Commits `6b68b7a32f`, `0c3ab46585`. (The
  wave 6 plan has no UTF-8 sentence; the matching sentence was in the bundles-3 plan.)
- **F2, fixed.** C's residual says what a plant can do: a FIFO, or a symlink to one, discloses the values to the planter,
  and a FIFO with no reader hangs the install; the 0600 mode covers only a file this write created. `bundles-3.md`'s C bullet
  says the same. Commits `6b68b7a32f`, `0c3ab46585`.
- **F3, fixed.** The residual names systemd's journal line, which logs the value with its valid bytes in clear. Commits
  `6b68b7a32f`, `0c3ab46585`.
- **F4, fixed.** `bundles-3.md` says "two code lines changed, net 0" (around its line 32), and its Growth bullet agrees.
  Commit `0c3ab46585`.
- **F5, fixed.** The comments and the census row say the values file is also removed when its own write fails, a noclobber
  refusal of a file someone else made included. Commits `6b68b7a32f`, `0c3ab46585`.
- **F6, fixed.** The `/dev/full` case (`_ge_job_env` returns non-zero when a write fails) is `itLinux`, because macOS has
  no `/dev/full`. It cannot be shown red first on Linux, where it runs as before. Commit `6b68b7a32f`.
- **F7, fixed.** The bundles-3 plan's F1 and F2 boxes say where each correction landed: the classifier and
  `guards-fix-1.md` there, with the hook carried and mirrored here. Commit `0c3ab46585`.
- **F8, fixed.** `bundles-2.md`'s G example no longer claims that a unit that never started leaves the values file. Commit
  `0c3ab46585`.
- **F9, recorded only** (the brief: change nothing on #4678). #4678's body says "the merge base's classifier"; for that
  pull request the merge base is c59608fa9d, where the `source -p PATH --` form was already open. The words should be "at
  4a35fe6f48 (guards-fix-1's merge base)", as the note's table already says.
- **F10, fixed.** `PERSONAL_TMUX_CONF_MS`'s doc and the tree test's comment and message call the 20,192 ms the case's
  measured run time, not a floor. Commit `6b68b7a32f`.
- **The hook's twin of guards-fix-2's F1 and F2, fixed (comments only).** The session hook's residual comment above
  `SIZERUN` carries the classifier's four wording changes (from guards-fix-2), and still names only the classifier's
  match-anywhere row. It is outside the generated region, so there is no restamp. Commit `8ee16c165d`.

## Review 5660 (#4680)

- **S6, recorded: no departure.** The sizing-4 plan's rule 2 has named the `systemctl --user show -p ControlGroup` call
  since call 4745. Rule 2 now also names its 10 s bound (`_plat_timeout 10`), and the Notes line says S6 was carried (call
  4763), measured and found to be no departure, so it takes no D-number. Commit `d7fe7ea049`.
- **C4 and S2, fixed (words; the WARN text stays, as plan rule 3 governs it).** The slice paragraph of `ccrc.env.example`
  says the install's `sizing: KEY: from … to …` lines report what moved in `sized.env`, so while a keep holds the drop-in,
  or a `ccrc.env` pin sets the key, the slice does not move with that line. It also says a pin is never held back: it takes
  effect at the next install, update or `sizing apply`, even under use that does not fit. Commit `d7fe7ea049`.
- **C3's narrower mutant, fixed.** A new case pins a lower value through the environment (`KNOB_FROM=environment`). The
  mutant `[ "$KNOB_FROM" = file ] ||` (which guards every pin but a `ccrc.env` one) is red there (the drop-in keeps 109G),
  and the `ccrc.env` case still passes under it. Commit `3e33f75b71`.
- **R4, fixed.** `_slice_bytes` reads `meminfo` under `CCRC_PROC_ROOT`, the seam the doctor and `ccrc-test` already use.
  The step-down cases give each box a fixture `meminfo` (128 GiB unless a case sets one). A new case resolves 50% of a
  4 GiB fixture against a sized 3G and moves without a call; it was red on the old code. Red first `3e33f75b71`, fix
  `6b6791d431`.
- **R5, fixed.** A case writes onto an old `sized.env` that exists but cannot be read: no moved-key lines, and the rename
  replaces it. Shown by mutation: reading every failure as absence (`before = null`) makes it red. Commit `801b7e440c`.
- **R6, fixed.** The `[ "$was" != "$SLICE_LIMIT" ]` short-circuit is no longer an equivalent mutant: an equal percentage
  with no `MemTotal` renders unchanged and quietly only through it. Deleting the short-circuit makes the case red (a WARN).
  Commit `3e33f75b71`.
- **R7, fixed.** A driver calls `_inst_slice_limits` twice in one shell, a keep and then a move, and pins `SLICE_KEPT`
  empty after the second. Deleting the reset makes it red (`second=[109G]`). `ccd/ccrc-sizing`'s own reset stays needed:
  its `set -u` read runs on a box with no unit. Commit `3e33f75b71`.

## Review 5666 (#4680)

- **F1, fixed.** The sizing-4 plan's and note's headers cite calls 4763 and 4764, and 4784, which carried these minors
  here. S6 takes no D-number (above). Commit `d7fe7ea049`.
- **F2, fixed by the coordinator's ruling ("keep the drop-in").** With a sized value the slice does not take (`88gb`) and
  an installed drop-in it refuses, the drop-in still stands. Now ONE WARN says so: `_slice_limit` ends its line with "with no
  usable sized value, the drop-in installed at … is left as it stands; fix or remove it, or pin
  CCRC_SESSION_SLICE_MEMORY_MAX in ~/.ccrc/ccrc.env", in place of "the session slice keeps MemoryMax=24G (the default)". The
  step-down's stand arm is silent when the sized value was not usable. The sizing-4 plan's rule 3 records the ruling. Red
  first `3e33f75b71` (two WARNs), fix `6b6791d431`.
- **The drop-in residual, recorded** in `sizing-4.md`'s Residuals: removing a stood drop-in and then updating while the
  slice's use is above the new cap renders the sized value unguarded, as on a box before sizing-4.
- **A and nit A, fixed.** The refused-drop-in cases are titled "under a sized value", not "sized lower". A `512M` installed
  value (below the floor, so the sized value is the higher one) joins them and stands too. Commit `3e33f75b71`.
- **Nit B, fixed.** `ccrc.env.example`'s swap paragraph says a swap pin waits while the slice's drop-in is left as it
  stands. Commit `d7fe7ea049`.
- **Nit C, fixed.** The stand arm says the drop-in "cannot be read or carries a MemoryMax this renderer does not write (one
  below its floor included), so it is not re-rendered". It no longer says "the two were not compared", which was false for
  a below-floor value. Red first `3e33f75b71`, fix `6b6791d431`.
- **M2, fixed.** `deploy/sizing-op.mjs write` reads the old `sized.env` when `statSync` says it resolves to a regular
  file, so a symlinked `sized.env` prints its moved-key lines; the rename replaces the link and leaves its target alone. A
  link to a FIFO is still not read, and `lstatSync` beside it keeps a dangling link from reading as absence (which would
  print `from none` for every key). The symlink case was red first (`801b7e440c`), fix `9d9b4063b7`. Deleting the dangling
  guard reds the dangling-link case.
- **M3, fixed.** The F2 case pins both sides of the 10 s: at least 9 s, and under 10 s plus a scaled 4 s. The upper bound
  had to tighten from a scaled 6 s, because a 9 s floor alone does not kill `_plat_timeout 15` (16 s allowed). Measured:
  the real bound ran 10.1 s; a `_plat_timeout 15` mutant ran 15.1 s and failed `expected 15109 to be less than 14000`; a
  `_plat_timeout 5` mutant ran 5.1 s and failed the 9 s floor. Commit `3e33f75b71`.
- **M5, fixed (comment).** The step-down file's C1 comment names what catches the pin gate: the two pin cases here, and
  `slice-limits-config.test.ts`'s two cases of a `ccrc.env` pin over a refused installed value. Commit `3e33f75b71`.

## Assessed (the brief's list): each kept as a residual

- **The keep-alive kill with no `wait`: residual.** A `wait` would not close the window: `kill` ends the loop's
  subshell at once (SIGTERM, default action), not a `sudo -n true` child already running, which `wait` cannot reach. The
  window stays negligible.
- **A bound on a stalled private-Node fetch: residual.** It lives in `ccd/lib/private-node.sh`, which this follow-up does
  not touch.
- **`sudo -n` before the grant (the `--yes` privileged calls use `sudo`): residual.** Under `--yes` the grant exists only
  when `sudo -n true` passed, and the keep-alive refreshes it every 50 s. A prompt then needs a lapsed timestamp, or a
  rule that allows `true` without a password and not the package manager. Changing `$SUDO` touches every privileged line
  and the test stub's `-n` arm, which is not small.
- **The profile line on a non-login shell: residual.** Choosing an rc file per shell is a design choice, not a small fix.
- **Root mode and `SUDO_USER`: residual.** Hardening (a warning, or dropping to `SUDO_USER`), which needs its own design.
- **TLS-only trust of the upstream installers, and linger inside the grant:** residuals as they stand (the brief).
- **A3, A11, A13:** stay recorded in `bootstrap-2.md` (the brief).

## Fix round 1 (review 5762): words only

- [x] **F1, ruled words only (no code change, no new test, no D-number).** The F2 keep covers a sized value that parses
  but is refused (`88gb`), not a `sized.env` line the reader refuses (empty, undecidable or unreadable): there the gate
  is skipped and the 24G default is rendered over a refused drop-in. `deploy/ccrc.env.example` now says the drop-in
  stands "whichever way a usable sized value points", and that such a line falls to the default rendered over the
  drop-in. `sizing-4.md` records it as a residual (pre-existing gate, the sizing op never writes an empty key line, no
  test pins it). The sizing-4 plan's rule 3 names the exception in one sentence, under the head commit's `Ledger-Edit:`
  trailer.
- [x] **A1.** Runbook step 12f names its premise: the reinstall asks nothing on a box still signed in after the
  uninstall; on one that is not, the finish's sign-in steps can still ask. The sentence `runbook-holds` pins is
  unchanged.
- **Not changed:** the wave 8 plan's step 8 wording stays for the ledger's fold, as above.

## Guards and growth

- `ccd/ccrc`: net +2 code lines in this follow-up (the `_slice_limit` `keeps` line and its default), under the growth cap
  of 40.
- Shellcheck 0.11.0 (`--norc --shell=bash -S warning -f gcc`), by hand: `install.sh` 0, `ccd/ccrc` 59,
  `ccd/ccrc-doctor-checks` 34 (untouched), each equal to its pin at main.
