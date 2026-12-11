# Effortless install wave 8 (`bootstrap-2`): the bootstrap installs

Plan: `docs/superpowers/plans/2026-12-05-effortless-install-w08-bootstrap-install.md` (index
`docs/superpowers/plans/2026-12-05-effortless-install.md`). Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md`
§2.4, §2.5 (doctor) and D13. This note records what was built, where the build departs from the plan and why, and the
measurements behind each new guard. It defines one deviation, D-9470.

## What was built

Release mode of `install.sh` now goes on past wave 7's consent and installs. In order:

1. **One grant.** `_bs_grant` decides one of three modes once: `root` (`id -u` is 0), `sudo` (`sudo -n true` passes, or
   the person types their password once at `sudo -v < /dev/tty` with a one-line reason), or `none` (`--yes` without
   passwordless sudo, no sudo, or a refused `-v`). A run that needs no privilege makes no sudo call at all. A keep-alive
   holds the grant through the privileged block, and `_bs_grant_end` ends it right after that block (the keep-alive is
   killed and its pid cleared, then `sudo -k`), so Claude Code's installer, the staged install and everything after run
   with no live grant. The EXIT trap calls the same `_bs_grant_end`, so a failed step or a Ctrl-C clears the timestamp too.
2. **Packages and linger in the grant.** apt runs `sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y <missing>`
   (`env`, because sudoers without SETENV refuses `sudo VAR=value cmd`); dnf runs wave 7's repository steps first; root
   runs the same commands without sudo. `loginctl enable-linger <user>` runs in the same grant on Linux. On macOS the grant
   is asked only for Homebrew's installer (D-9470, below).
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
   and should add `~/.local/bin` to its own PATH. Only missing lines are appended. An unwritable profile prints the file and
   the lines to add, and the run goes on. `~/projects` is made when absent.
8. **The no-sudo stop** (exit 5) comes after all that, so the Node, the asset and Claude Code are in place when an
   administrator is needed; it prints the package command and the linger command. With nothing missing and linger off, the
   linger command is printed and the run goes on.
9. **The hand-off, without `exec`.** The staged `ccrc install [--private-node]` runs as a child. Exit 0 or 3 goes on; any
   other exit stops the bootstrap with exit 1 before the finish and the doctor. Then the placed `~/.local/bin/ccrc`'s finish
   verb (wave 9; skipped with one line when the staged tree has no `ccd/ccrc-setup`, an older release), whose failure only
   warns, then the placed `ccrc doctor`, whose exit is the bootstrap's. The three children read `/dev/tty` when it opens,
   else `/dev/null`, never the piped script. The EXIT trap stays armed and removes staging.
10. **The plan lists every act** before consent: the private Node, Claude Code (or that it is left alone), the profile file
    by name, `~/projects` when absent, and the install, finish and final doctor. `--yes` is consent to that plan.

The bootstrap's exit codes stay wave 7's: 0 done, 1 declined, refused or a step failed, 2 usage error or no terminal without
`--yes`, 5 waiting for an administrator; after the hand-off, the final doctor's exit.

`ccrc install` itself (Step 1) now exits 0 when every step completed and the doctor passed, 3 when every step completed and
the doctor FAILed, and 1 when a step failed, as `ccrc update` already reads a completed update under a failing doctor
(D-3114). One line in `_inst_doctor_tail` maps the doctor's non-zero exit to 3, so both call sites (the fleet role's early
return and the end) carry it. Every reader of the exit was checked: `ccrc update`, the rollback and restore arms, `rollout`
and the server read the record and the substring "doctor exited", never the number 1, so a box that is already installed
behaves the same under `ccrc update`. The updater's lines and its report's detail now say "doctor exited 3" where they said
1; the strings are kept because `rollout` matches them across versions. The manual's sentences on install's exit code say 3.
On macOS, when Homebrew's bash is missing, the bash-too-old refusal now names `bash install.sh --release` (only the release
mode installs Homebrew's bash) before the `brew install bash` remedy.

## Where the build departs from the plan

1. **D-9470** (`darwin-brew-outside-the-grant`). The wave file's step 1 asks for the grant whenever a package is missing,
   and runs `brew install` inside the privileged block. On a Mac with Homebrew present, `brew install` needs no privilege
   (brew refuses to run as root), so that rule asked for a password nothing used, and stopped every unattended `--yes` run
   at exit 5 telling an administrator to run a command the script could run itself. On macOS the grant is now asked only
   when Homebrew is absent, for its installer; `brew install <missing>` runs after the grant has ended and Homebrew's
   environment is exported, as the person, in modes `sudo` and `none`. In mode `root` it does not run: the bootstrap stops
   with exit 5 and prints the `brew install` line for a user who is not root. The no-sudo stop on macOS fires only when
   Homebrew is absent. Linux is unchanged. Found by the whole-branch review.
2. **The Node pin is `deploy/node-pin.conf`**, not the wave file's `node-pin.env` (the coordinator's correction).
3. **`_pn_resolve` drops a preset `CCRC_NODE`** that points into the store when `~/ccrc/.node` does not name that version,
   which is a fresh box's case. So the `CCRC_NODE` the bootstrap exports is not what the install child resolves; the
   install's own `--private-node` preflight then finds the Node already placed under `~/.ccrc/node/<ver>` and its fetch is a
   no-op. The outcome is the one the plan wants (one download, the pinned Node used); the export is what setup and the doctor
   see before `.node` exists. Measured, not changed.
4. **The release asset is downloaded again on every run.** Staging is per run, and the coordinator ruled that a re-run
   reuses only the Node and Claude Code. `rerun after interrupt converges` pins it: the bundle URL is fetched 0, 1, 2 and 3
   times over its four runs (the first died before the fetch).
5. **The finish verb's stdin.** The brief says `/dev/tty` when it opens; under a pipe with no terminal it reads `/dev/null`,
   and so do the install and the doctor, which before this wave read the rest of the piped script.
6. **Step 1's failing doctor is an exposure file at mode 0644**, not the plan's missing git identity: the install-tree
   harness makes that the one FAIL with the least change, and the case also checks that the install printed its `done` line,
   so the 3 cannot come from a step that died.

## Parked (not fixed here)

- On a Mac with Homebrew present but no Command Line Tools, the plan prints "install the Xcode Command Line Tools" and
  nothing runs it (wave 7's survey line).
- A Linux box without `loginctl` reads linger as `no` (wave 7's survey, pinned by its test), so an interactive run there
  asks for a password for a linger that cannot succeed.
- On macOS in mode `root`, Homebrew's installer refuses root, so that run ends in a failed step; Overlord does not run as
  root on macOS.
- A linger line printed while `USER` and `id -un` are both empty shows a literal `$(id -un)`.

## Measurements behind the guards

- Every case was written red first. The counts, from the four rounds: the asset, Node and hand-off cases 24 red in
  `install-bootstrap` and 1 in `install-sh`; the privilege half 26; its fix round 11; the whole-branch fixes 19. Each case
  that passed at once (the re-run, the real doctor, a refused `sudo -v`) was shown to go red under a mutation: skipping
  `_pn_fetch`'s stale-partial cleanup leaves a `<ver>.partial.*` entry; breaking the profile's "already there" test changes
  the fourth run's profile; dropping `~/ccrc/.node` makes the real doctor print `FAIL node: not on PATH`.
- `rerun after interrupt converges` kills the run with SIGKILL to its process group after the package step, and again in
  the middle of the Node download. The third run finishes with the Node URL fetched twice in all, no `.partial` left, and
  the profile block once; a fourth run fetches no Node, runs no installer and leaves the profile byte-equal.
- The real final doctor, on the shared `healthy()` box with no Node on PATH, the private Node placed by the bootstrap and
  named by `.node`, `sized.env` written by the real `deploy/sizing-op.mjs`, linger off and `gh` signed out, measured 85
  checks (27 skipped), 58 verdicts: 56 passed, 2 warned (`gh_auth`, `linger`), 0 failed. The first measurement also showed
  `WARN second-names`, because the recorder install never places the `overlord` link; the fixture places it as
  `ccrc-second-names place` does (a relative symlink beside `ccrc`), and no doctor row changed.
- An appended profile under `if ! { …; } >> "$f"` reads a failed redirection as success on bash 5.3, so the append uses
  the positive `if { …; } >> "$f"; then … else … fi` form, with a comment at the code.
