# Effortless install wave 8 (`bootstrap-2`): the bootstrap installs

Plan: `docs/superpowers/plans/2026-12-05-effortless-install-w08-bootstrap-install.md` (index
`docs/superpowers/plans/2026-12-05-effortless-install.md`). Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md`
§2.4, §2.5 (doctor) and D13. This note records what was built, where the build departs from the plan and why, and the
measurements behind each new guard. It records nine deviations, D-9470 and D-9566 to D-9573; the wave file's
`## Deviations found` section defines them.

## What was built

Release mode of `install.sh` now goes on past wave 7's consent and installs. In order:

1. **One grant.** `_bs_grant` decides one of three modes once: `root` (`id -u` is 0), `sudo` (`sudo -n true` passes, or
   the person types their password once at `sudo -v < /dev/tty` with a one-line reason), or `none` (`--yes` without
   passwordless sudo, no sudo, or a refused `-v`). A run that needs no privilege makes no sudo call at all. A keep-alive
   holds the grant through the privileged block, and `_bs_grant_end` ends it right after that block (the keep-alive is
   killed and its pid cleared, then `sudo -k`), so Claude Code's installer, the staged install and everything after run
   with no live grant of ours. A standing passwordless sudo rule is not ours to end: under one those children can still
   run sudo without a prompt (the script makes no sudo call after the packages step). The EXIT trap calls the same `_bs_grant_end`, so a failed step or a Ctrl-C clears the timestamp too.
2. **Packages and linger in the grant.** apt runs `sudo apt-get install -y <missing>`, with no
   `env DEBIAN_FRONTEND=noninteractive` before it (`sudo env NAME=value` is refused by a sudoers rule that lists
   `apt-get` and not `env`, and with no terminal apt takes each question's default anyway); dnf runs wave 7's repository
   steps first; root runs the same commands without sudo. `loginctl enable-linger <user>` runs in the same grant on
   Linux. On macOS the grant is asked only for Homebrew's installer (D-9470, below).
3. **Homebrew's environment** (macOS): `brew shellenv` is evaluated, and the bash the install and the finish run under
   becomes the prefix's bash when that file is executable. Then `brew install <missing>` runs as the person (D-9470).
4. **The asset.** `_inst_pick_asset` is `_upd_pick_asset`'s rule (`ccd/lib/ccrc-install-bundle.sh`) in the bootstrap's
   words: the `ccrc-<V>-<plat>.tar.gz` bundle on linux-amd64, linux-arm64 and darwin-arm64 when `SHA256SUMS` has exactly
   one well-formed line for it, else line 1, the platform-free tarball. The chosen asset is checked against its own line
   before anything is extracted. `install-sh.test.ts` holds the two pickers equal by output over 7 sums tables and 5
   platforms.
5. **The private Node.** The staged tree's `ccd/lib/private-node.sh` fetches the Node `deploy/node-pin.conf` pins into
   `~/.ccrc/node/<ver>` (`_pn_fetch`, its own digest check and `.partial` handling), `_pn_use` exports `CCRC_NODE` and its
   prefix, and the install gets `--private-node`. A staged tree from before wave 5 (no library or no pin) gets neither,
   with one line saying so. An installed box (`~/.ccrc/installed` exists or is a symlink, `cmd_install`'s own test) fetches
   no Node and passes no flag: it keeps the Node it runs and opts in through the update verb's `--private-node`.
6. **Claude Code's official installer** runs only when `~/.local/bin/claude` is absent, and the run stops with exit 1 if
   the installer returns 0 but placed no executable `~/.local/bin/claude`.
7. **The profile line**, written once after the marker comment `# added by the Overlord installer`. One chooser
   (`_bs_profile_file`) serves the plan and the write: zsh gets `~/.zprofile`; bash gets the first existing of
   `~/.bash_profile`, `~/.bash_login` and `~/.profile`, else `~/.bash_profile` on macOS and `~/.profile` on Linux; other
   shells get `~/.profile`, and a shell other than bash, zsh, sh, dash or ksh (fish, say) is told it may not read that file
   and should add `~/.local/bin` to its own PATH. The marker is looked for first, and only when it is present are the
   wanted lines matched, anywhere in the file, so a re-run appends only the wanted lines the file lacks (the PATH line,
   and on a Mac with Homebrew the `shellenv` line before it); a profile that holds the PATH line without the marker gets
   the marker and every wanted line appended, and that line then stands twice (harmless). An unwritable profile prints
   the file and the lines to add, and the run goes on. `~/projects` is made when absent.
8. **The no-sudo stop** (exit 5) comes after all that, so the private Node and Claude Code are in place when an
   administrator is needed (the bundle is fetched again on the re-run, D-9568); it prints the package command and the
   linger command. When Homebrew is not on PATH, the macOS stop prints Homebrew's `shellenv` line between its installer
   and `brew install`, with the prefix whose `brew` exists, else `/opt/homebrew` on an arm64 Mac and `/usr/local` on any
   other (`_bs_brew_prefix_printed`). Every printed linger command (the plan line, the stop and the closing line) names
   the user in single quotes, an embedded single quote written `'\''`, and prints `"$(id -un)"` in double quotes when
   the user is unknown (`_bs_linger_cmd`). With nothing missing and linger off, the linger command is printed and the
   run goes on. One stop comes earlier than all of these: on macOS with Homebrew present and no Command Line Tools,
   `_bs_tools_stop` ends the run at exit 5 right after consent, before anything is fetched or written, and lists
   `xcode-select --install` and no other command (D-9470).
9. **The hand-off, without `exec`.** The staged `ccrc install [--private-node]` runs as a child. Exit 0 or 3 goes on; any
   other exit stops the bootstrap with exit 1 before the finish and the doctor, unless the install wrote its
   completed-install record in this run and its step marker, `~/.ccrc/install-step`, does not name `_inst_installed`, so
   its spine completed (D-9573; the arm proves no more: an older release's completed install under a failing doctor
   reaches it, and so does a tree of this wave whose closing doctor dies by its own exit or a signal). A tree from before the step marker cannot tell a
   floor death, and reads as completed, as `cmd_update` does. Then the placed `~/.local/bin/ccrc`'s finish
   verb (wave 9; skipped with one line when the staged tree has no `ccd/ccrc-setup`, an older release), whose failure only
   warns, then the placed `ccrc doctor`, whose exit is the bootstrap's. The three children read `/dev/tty` when it opens,
   else `/dev/null`, never the piped script. The EXIT trap stays armed and removes staging.
10. **The plan lists every act** before consent: the private Node, Claude Code (or that it is left alone), the profile file
    by name, `~/projects` when absent, and the install, finish and final doctor. `--yes` is consent to that plan.

In release mode, the bootstrap's exit codes stay wave 7's: 0 done, 1 declined, refused or a step failed, 2 usage error or no terminal without
`--yes`, 5 waiting for an administrator; after the hand-off, the final doctor's exit.

`ccrc install` itself (Step 1) now exits 0 when every step completed and the doctor passed, 3 when every step completed and
the doctor FAILed, and 1 when a step failed, as `ccrc update` already reads a completed update under a failing doctor
(D-3114). One line in `_inst_doctor_tail` maps the doctor's non-zero exit to 3, so both call sites (the fleet role's early
return and the end) carry it. Every reader of the exit was checked: `ccrc update`, the rollback and restore arms, `rollout`
and the server read the record and the substring "doctor exited", never the number 1, so a box that is already installed
behaves the same under `ccrc update`. The updater's report detail (the update's `done_detail` and the rollback's `done`
phase) says "doctor exited 3" where it said 1; those strings are kept because `rollout` matches them across versions.
The three display lines (update, rollback and flip) say "its trailing doctor failed (the install exited N)" since
commit 3696eb6fa2, so N is the install's exit, not the doctor's. The manual's sentences on install's exit code say 3.
On macOS, when Homebrew's bash is missing, the bash-too-old refusal now names `bash install.sh --release` (only the release
mode installs Homebrew's bash) before the `brew install bash` remedy.

## Where the build departs from the plan

1. **D-9470** (`darwin-brew-outside-the-grant`). The wave file's step 1 asks for the grant whenever a package is missing,
   and runs `brew install` inside the privileged block. On a Mac with Homebrew present, `brew install` needs no privilege
   (brew refuses to run as root), so that rule asked for a password nothing used, and stopped every unattended `--yes` run
   at exit 5 telling an administrator to run a command the script could run itself. On macOS the grant is now asked only
   when Homebrew is absent, for its installer; `brew install <missing>` runs after the grant has ended and Homebrew's
   environment is exported, as the person, in modes `sudo` and `none`. Run as root it does not run: the bootstrap stops
   with exit 5 and prints the `brew install` line for a user who is not root. The no-sudo stop on macOS fires only when
   Homebrew is absent. The Tools stop is kept: on a Mac with Homebrew present and no Command Line Tools, the bootstrap
   still stops with exit 5 right after consent, before anything is fetched or written, printing
   `xcode-select --install` (the restructuring first dropped it; fix round 1 restored it, `_bs_tools_stop`). Linux is
   unchanged. Found by the whole-branch review.
2. **D-9566** (`node-pin-conf`). The Node pin is `deploy/node-pin.conf`, not the wave file's `node-pin.env` (the
   coordinator's correction).
3. **D-9567** (`pn-resolve-drops-preset`). `_pn_resolve` drops a preset `CCRC_NODE` that points into the store when
   `~/ccrc/.node` does not name that version, which is a fresh box's case. So the `CCRC_NODE` the bootstrap exports is
   not what the install child resolves; the install's own `--private-node` preflight then finds the Node already placed
   under `~/.ccrc/node/<ver>` and its fetch is a no-op. The outcome is the one the plan wants (one download, the pinned
   Node used); the export is what setup and the doctor see before `.node` exists. Measured, not changed.
4. **D-9568** (`asset-fetched-every-run`). The release asset is downloaded again on every run. Staging is per run, and
   the coordinator ruled that a re-run reuses only the Node and Claude Code (call 4898). The case
   `rerun after interrupt converges` pins it: the bundle URL is fetched 0, 1, 2 and 3 times over its four runs (the
   first died before the fetch). The wave file's re-run and no-sudo sentences are amended to say so.
5. **D-9569** (`finish-stdin-dev-null`). The finish verb's stdin. The brief says `/dev/tty` when it opens; the staged
   install, the finish verb and the final doctor read `/dev/tty` when it opens and `/dev/null` when it does not (a pipe
   with no terminal, say), never the script's own stdin. At the merge base the script `exec`ed the install with its own
   stdin, which under a pipe is the rest of the script, so the install and the doctor it runs at its end inherited it.
   The wave file has no sentence about it, so the entry alone records it.
6. **D-9570** (`step1-doctor-fail-exposure`). Step 1's failing doctor is an exposure file at mode 0644, not the plan's
   missing git identity: the install-tree harness makes that the one FAIL with the least change, and the case also
   checks that the install printed its `done` line, so the 3 cannot come from a step that died.
7. **D-9571** (`profile-order-setup-skip`). The profile file is chosen in an order, not the plan's fixed files: zsh,
   `~/.zprofile`; bash, the first existing of `~/.bash_profile`, `~/.bash_login` and `~/.profile`, else
   `~/.bash_profile` on macOS and `~/.profile` on Linux; any other shell, `~/.profile`. A login bash reads only the
   first of those that exists, so a fixed file would miss a box that already has an earlier one. The finish is also
   skipped, with one line (`this release has no setup step (an older release), so going on to the final doctor`), when
   the staged tree has no `ccd/ccrc-setup`; the final doctor still runs.
8. **D-9572** (`checkout-mode-exits-3`). In checkout mode `install.sh` `exec`s `ccrc install`, so the script exits 3
   there when every step completed and the doctor failed; only release mode goes on past a 3, to the finish and the
   final doctor. The plan's "the bootstrap's 3 never exists" is amended to say it holds for release mode. The VM-gate
   runbook's step 2 ("Expected result: exit 1", and the "run exits 1 overall" sentence) read the old exit and now say 3;
   a pin in `runbook-holds.test.ts` holds both to the number `_inst_doctor_tail` maps a failing doctor to.
9. **D-9573** (`older-tree-install-record`). Step 8 does not stop on every install exit other than 0 and 3. A release from
   before this wave ends a completed install under a failing doctor with 1 (its doctor's own code), and the documented
   command stages the newest stable, so on a fresh box (which fails the git identity check until the finish verb runs)
   the bootstrap would stop before the finish verb, and every re-run would too. It now tells a completed install from a
   dead one the way `cmd_update` does (D-3114), by the completed-install record the spine writes last. "Written by this
   run" is the record's file identity: the bootstrap reads its inode (`ls -di`, the word `absent` when neither `-e` nor
   a symlink) before the staged install and again after it, and the record counts as written when it is present now and
   was absent before or has a new inode (every tree writes it by temp file and `mv`, checked at v0.0.20, v0.0.100 and the
   tip). It never clears, moves or writes the record. An identity `ls` cannot read, either time, never counts; absence is
   the `-e` or symlink test's answer, so a record under a directory the person cannot search reads `absent`. The step
   marker `~/.ccrc/install-step` then splits the floor write that died (first line exactly `_inst_installed`: stop, exit
   1) from a closing doctor that failed (no marker, or another step: go on, with one line saying so). The test applies to
   every exit other than 0 and 3. Found by review 5731 (F1).

## Parked (not fixed here)

- A Linux box without `loginctl` reads linger as `no` (wave 7's survey, pinned by its test). The reading is wave 7's.
  The password prompt it leads to on an interactive run, for a linger that cannot succeed, is new with this branch (the
  merge base never asked for `sudo`).
- On macOS run as root, Homebrew's installer refuses root, so that run ends in a failed step; Overlord does not run as
  root on macOS.
- A linger line printed while `USER` and `id -un` are both empty carries the double-quoted placeholder `"$(id -un)"` on
  purpose (A2), so it expands when pasted, to whoever pastes it. For the administrator's stop that is the administrator,
  who may not be the user the line is for.

## Residuals (carried to the follow-up)

- On an installed box with no private Node, the asset line's "this box runs the private Node" is false and the larger
  platform bundle is fetched (not a regression; D8 and D12 hold).
- Root mode: `curl … | sudo bash` runs Claude Code's installer, the finish verb and the doctor as root with no warning,
  and nothing reads `SUDO_USER` (hardening, not a defect of this diff).
- The Node download in `ccd/lib/private-node.sh` has no connect or stall bound.
- `--yes` privileged calls use `sudo`, not `sudo -n`.
- A non-login desktop terminal does not read the profile file the bootstrap writes.
- On a Mac with Homebrew, the stop reached through a missing `curl` still lists `brew install <missing>` for formulas
  that `_bs_brew_install` has already installed. That comes with D-9470 (this branch runs `brew install` before the
  curl check; at the merge base that stop ran right after consent, with nothing installed). macOS ships curl, so only
  the test fixtures reach it, not a normal Mac; three test comments name it.
- The `logs` verb's help entry in `ccd/ccrc` carries the install's "Exit 3" sentence (on `origin/main` before this
  wave).
- The runbook's "eleven assets" count in step 12a is not tied to `release.yml`'s provenance copies; `build-release.test.ts`
  pins those separately (A3).
- The runbook's step 12b command fetches from install.sh's built-in repository, so on a fork it needs
  `CCRC_RELEASE_BASE_URL`. And a box already on the private Node still reads the plan line "opts in to the private Node
  with: ccrc update --private-node" (`_bs_installed`'s lines in install.sh), which is true but not needed there (A4).
- The updater's report string "doctor exited 3" is kept on purpose, because `rollout` matches the substring. Any
  rewording keeps "doctor exited" (A11).
- The Parked list above names no finding ids, so its bullets cannot be matched to the reviews by id (A13).
- The grant's keep-alive is killed and `sudo -k` runs with no `wait` between them. A `sudo -n true` already running could
  touch the timestamp just after; the window is negligible.
- Claude Code's installer, Homebrew's installer and the RHEL `gh` repository are trusted on the vendor's TLS alone; no
  vendor publishes a checksum.
- Linger stays inside the grant, as the spec decided; no change.

## Measurements behind the guards

- The earlier rounds' red-first counts (the asset, Node and hand-off cases, the privilege half, its fix round and the
  whole-branch fixes) were measured in the working tree before each commit. They cannot be reproduced from the tree,
  because each round's tests landed in one commit with its code, so no commit holds those tests red. Three guards were
  shown by mutation at the time, for the cases that passed at once (the re-run, the real doctor, a refused `sudo -v`):
  skipping `_pn_fetch`'s stale-partial cleanup leaves a `<ver>.partial.*` entry; breaking the profile's "already there"
  test changes the fourth run's profile; dropping `~/ccrc/.node` makes the real doctor print `FAIL node: not on PATH`.
- Fix round 1 keeps the red commit of each red-first case (the Tools stop, the `shellenv` line, the linger quoting)
  apart from its fix commit, so a reader can check out the red commit and run the case. The other changes either moved
  existing pins or passed at once, and are shown by mutation. Line numbers are the test file's as the reports measured
  them at the commit named; later commits shift them. Every mutation was made in the working tree only and restored.
  - **A Tools-only stop on macOS.** Red 67bdf795ec, the two rows of "present, the Command Line Tools absent, --yes[,
    tmux missing]: exit 5 printing xcode-select --install alone, before anything is fetched or written". First failing
    assertion `:1493`, `expected +0 to be 5` (the run went on and exited 0). Fix 933ba0f46e. The control "absent and
    the Command Line Tools absent, a passwordless sudo: no Tools stop, Homebrew's installer runs and the run finishes"
    passed at once. Dropping `[ "$BS_HAVE_brew" != yes ] ||` from `_bs_tools_stop` turns it red at `:1520`,
    `expected 5 to be +0`.
  - **Homebrew's `shellenv` line in the stop.** Red 9afae0343e: "absent, no grant, tmux missing" for arm64 and amd64,
    and "present at /usr/local only and off PATH on an arm64 Mac". First failing assertions `:1537` for the two
    architectures (`expected [ …(2) ] to deeply equal [ …(3) ]`) and `:1551` for the Intel case
    (`expected [ '  brew install tmux' ] to deeply equal [ …(2) ]`). Fix 36c921bd85. The control "present and on PATH"
    adds no line; printing the line unconditionally turns it red at `:1560`. Deleting the `/usr/local` arm of
    `_bs_brew_prefix_printed` turns the Intel case red at `:1551`. The mirror case "present at /opt/homebrew only and
    off PATH on an amd64 Mac" (6fee366aa3) passed at once; deleting the `/opt/homebrew` arm turns it red at `:1590`.
  - **The linger command quotes the user name.** Red b47e5e17f1: "a user name that needs quoting" for `DOMAIN\user-a`
    and `o'brien`. First failing assertion `:1358`, the plan line (`expected [ …(21) ] to include` the quoted plan
    line). Fix a31cc735c4. The changed pins, each by one mutation: the plan line back to an unquoted name reds `:753`,
    `:758`, `:787` and `:1358`; the stop's line unquoted reds `:1346` and `:1359`; the closing line unquoted reds
    `:1389` and `:1364`; the placeholder single-quoted instead of double-quoted reds `:787`.
  - **apt without `env DEBIAN_FRONTEND=noninteractive`** (1c98551827, three changed pins, no red commit). Putting the
    `env` form back on the echoed line and the command reds all three: `:1213`, `:1246` and `:1280`.
  - **The escape helper** (cd4b245504). Cutting the partial directory's name in `ccd/lib/private-node.sh` from
    `<ver>.partial.$$.$RANDOM` to `<ver>.partial.$$` turns `rerun after interrupt converges` red at `:1848`
    (`expected '22.23.5.partial.<pid>'` fails the pattern for a name ending in two numbers). The test file's `env` link
    (6fee366aa3): with `'env'` taken out of the link list the whole file stayed green (397 of 397), so nothing reads it.
  - **The runbook's step 12a and 12b** (90b3f0ed1f and da88dae875; `runbook-holds.test.ts`, no red commit). In
    install.sh, changing the picker's name `ccrc-$ver-$plat.tar.gz` to `ccrc-$ver.$plat.tar.gz` reds at `:492:81` (the
    picker falls back to line 1, so the quoted bundle name is held to the picker), and changing the asset line's
    "runs the private Node" to "runs its private Node" reds at `:498:15`. In the runbook, the verify line's bundle name
    back to `ccrc-v0.0.1.tar.gz` reds at `:499:15`; "three" fetching lines to "two" reds at `:515:17`; "eleven assets"
    to "exactly two assets" reds at `:545:15`. After the review: deleting the Arm clause from 12b reds at `:505:49`;
    adding "from" to install.sh's Claude Code fetching line reds at `:555:50`; swapping the `verified` and Claude Code
    lines in 12b reds at `:558:92`.
  - **The doctor's display lines** (3696eb6fa2; seven changed pins, a mutation per pin). The update line's three
    positive pins (`ccrc-update-fetch.test.ts:569`, and `ccrc-update-phases.test.ts:2312` and `:2356` for the detached
    log) go red with the update line back to "doctor exited $inst_rc". The rollback line's pin
    (`ccrc-update-kept.test.ts:630`) goes red with that line back to "doctor exited $doctor_rc", and the flip line's
    (`:628`) with it back to "doctor exited $src". The two negative pins (`ccrc-update-fetch.test.ts:616` and
    `ccrc-update-kept.test.ts:646`) now match both wordings (`/trailing doctor (failed|exited)/`), because left on the
    old words alone they would pass against any output; an extra print of either wording where it must not appear
    reds each.
  - The install verb's help entry (081ae4615a) has no pin to mutate: no test reads its words. The manual (1f18241d0c) is
    read by existing tests, and the command-names guard reddened a first draft that used the old names.
  - **Fix round 2: an older tree's completed install under a failing doctor** (D-9573). The stub install gained two
    knobs (`CCRC_TEST_RECORD_MV` writes the record by temp file and `mv` whatever the exit, `CCRC_TEST_INSTALL_STEP`
    writes the step marker) and the fixture bin links `ls`. Red bd432e23b0 (test file only, all eight cases in one
    commit). The line numbers in this bullet and the next are measured on the round's final tree (e52fb6ba24), where the
    test file has grown since the red commit; every mutation was made in the working tree and restored before the commit.
    At the base install.sh (969779cf87) five cases are red: "a fresh box, install exits 1 and writes the record in this
    run" for doctor exits 0 and 4, and the same for install exit 5 with doctor 4, first failing assertion
    `install-bootstrap.test.ts:1227`, `expected 1 to be +0` (and `to be 4`: the run stopped at the install's own 1); "a
    re-run on an installed box, the record written again in this run" `:1240`, `expected 1 to be 4`; and "the record
    written in this run and a step marker naming some other step" `:1249`, `expected 1 to be 4`. Three cases passed at
    once and pin the stop. Replacing the inode comparison in `_bs_record_written` with `true` (any present record reads
    as written) turns "a record from an earlier install stands and this run did not write it" red at `:1310`, `expected
    4 to be 1`. Dropping the `_inst_installed` marker test from the step 8 condition turns "the record written in this
    run and the step marker naming `_inst_installed`" red at `:1321`, `expected 4 to be 1`. Treating an absent record
    as written (the `*:absent` arm returning 0) turns "install exits 1 and no record stands after it" red at `:1297`,
    `expected +0 to be 1`, and the older cases "install exits 1" and "install exits 2: no setup, no doctor" red with it
    at `:1207`, `expected +0 to be 1` (they write no record either). The fix commit follows the red commit and does not
    change the test file.
  - **Fix round 2: the later guards.** Each measured by one mutation on the round's final tree, restored before the
    commit. The two "identity unreadable before the install, readable after, the record written anew" cases (the fixture
    `ls` fails, or prints a non-numeric first field, until the install stub heals it): with `unreadable:*|*:unreadable|`
    deleted from `_bs_record_written`'s pattern (leaving `*:absent) return 1`), both are red at
    `install-bootstrap.test.ts:1269`, `expected 4 to be 1`; the mirror case goes red with them, at `:1287`, since that
    deletion takes `*:unreadable|` too. The mirror case alone (readable before, unreadable after, the record written
    anew): with only `*:unreadable|` deleted, red at `:1287`, `expected 4 to be 1`, and nothing else red.
    A5 (`python3 -I` in the pre-consent venv probe): the argv pin is red at the base install.sh, `:943`, expected
    `["-I -c import venv, ensurepip"]`, received `["-c import venv, ensurepip"]`; the real-interpreter case (a real
    `python3`, a fresh run directory holding a planted `venv.py`) is red at `:969` with the probe back to `python3 -c`
    (and at the base), "the survey imported a venv.py from the run directory". It ran, not skipped, on this box; it is
    skipped on macOS and with no `python3`. The VM-gate runbook's step 2 exit pin (it reads `drc=3` off
    `_inst_doctor_tail`'s mapping line): red at `runbook-holds.test.ts:194` with the headline back to 1, and at `:195`
    with the "exits 1 overall" sentence back to 1. Step 12e now quotes the bundle's name
    (`ccrc-v0.0.2-linux-amd64.tar.gz`), the `update: asset:` line and the verifier's `verified … (sigstore)` line, which
    fixes the residual this note carried on 12e. Its pins in `runbook-holds.test.ts`: the verified name back to the
    platform-free tarball is red at `:633` (the changed old pin) and at the quote check `:720`; the asset line deleted
    and the verifier's line deleted from 12e are red at the same quote check, `:720`; the count word back to "two" at
    `:696`; the verifier's own message template reworded (`as` to `by`, in the verifier's source, not in the runbook)
    at `:710`, which is the call of the helper whose `expect` is `:707` (vitest prints the call's line).
- `rerun after interrupt converges` kills the run with SIGKILL to its process group after the package step, and again in
  the middle of the Node download. The third run finishes with the Node URL fetched twice in all, no `.partial` left, and
  the profile block once; a fourth run fetches no Node, runs no installer and leaves the profile byte-equal.
- The real final doctor case runs on the shared `healthy()` box with no Node on PATH, the private Node placed by the
  bootstrap and named by `.node`, `sized.env` written by the real `deploy/sizing-op.mjs`, linger off and `gh` signed
  out. It asserts: the bootstrap exits 0; the recorded calls are `install --private-node`, `setup --yes` and `doctor`,
  in that order; the doctor's own summary line ends `2 warned, 0 failed`; the only WARN or FAIL lines are `WARN gh_auth`
  and `WARN linger`; there is no FAIL line and no line saying Node is not on PATH. It asserts no count of checks run,
  skipped or passed. The first measurement also showed `WARN second-names`, because the recorder install never places
  the `overlord` link; the fixture places it as `ccrc-second-names place` does (a relative symlink beside `ccrc`), and
  no doctor row changed.
- An appended profile under `if ! { …; } >> "$f"` reads a failed redirection as success on bash 5.3, so the append uses
  the positive `if { …; } >> "$f"; then … else … fi` form, with a comment at the code.
