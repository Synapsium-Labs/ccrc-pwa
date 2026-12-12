# Effortless install wave 8: the bootstrap installs (`bootstrap-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). The programme's
deviations live in the index; those found while building this wave are defined in this file's `## Deviations found`
(the coordinator's ruling, call 4898).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** after the one consent, the bootstrap installs what is missing under one `sudo`, brings the private Node and the
bundle, installs Claude Code, hands off to `ccrc install`, runs the terminal finish, and ends with a doctor whose exit is
its own.

**Spec:** §2.4, §2.5 (doctor), D13. **Depends on:** waves 5, 6, 7, 9 and 10 (wave 10's doctor rows decide the final
doctor's exit). **Collides with:** waves 2, 3, 5, 6, 7, 9 and 10 (index, section 2). The pull request body names `ccd/ccrc` as a Go core and Windows port collision.

## Files

- Modify:
  - `install.sh`;
  - `server/test/install-bootstrap.test.ts`;
  - `ccd/ccrc`:
    - `cmd_install` exits 3 when every spine step completed and doctor failed, as `cmd_update` already does (D-3114). A
      failed step stays exit 1.
    - `cmd_install`'s darwin preflight tells "run the one command" before "brew install …" when Homebrew bash is missing.
  - Every reader of `ccrc install`'s exit code (search `ccrc install` and `cmd_install` in `install.sh`, `deploy/`, `ccd/`
    and the tests), so none reads 3 as a step failure.
  - Tests: `ccrc-install-tree.test.ts` (the exit codes) and `install-sh.test.ts`; `ccrc-doctor-core.test.ts` only if
    its healthy-box builder moves to a shared helper for the final doctor case.

## Interfaces

- **Order after consent:**
  1. When a package is missing or `BS_LINGER` is `no`, ask for `sudo` once: `sudo -v`, kept alive for the run. Root needs
     no prompt. (D-9470: on macOS the grant is asked only when Homebrew is absent, for its installer.)
  2. Install the missing packages with the manager. On Linux with `BS_LINGER=no`, also run
     `loginctl enable-linger "$USER"` inside the same grant. On a Mac with no Homebrew, run Homebrew's official installer
     first (`CCRC_BREW_INSTALLER_URL` is the test seam). It installs the Command Line Tools itself. (D-9470: on macOS
     `brew install <missing>` runs as the person after the grant has ended, not inside it.)
  3. On darwin, export Homebrew's environment for the rest of the run (`eval "$("$BREW_PREFIX/bin/brew" shellenv)"`, with
     `BREW_PREFIX` from `brew --prefix`, else `/opt/homebrew`, else `/usr/local`), and name Homebrew's bash as
     `BS_BASH="$BREW_PREFIX/bin/bash"`. On Linux `BS_BASH` is `bash`. The install child and `ccrc setup` both run under
     that environment, so `/usr/bin/env bash` resolves to a 4.4+ bash.
  4. Fetch `SHA256SUMS`. Pick `ccrc-<tag>-<plat>.tar.gz` when the platform has a bundle line, otherwise line 1. A fresh box
     always takes the private Node, so this is the updater's rule with `INST_PRIVATE_NODE` true. Download the asset, verify
     it and extract it into staging.
  5. Source `staging/ccd/lib/private-node.sh`, run `_pn_fetch staging/deploy/node-pin.conf ~/.ccrc/node` (the pin is
     `node-pin.conf`, D-9566), and export `CCRC_NODE=~/.ccrc/node/<ver>/bin/node` and
     `CCRC_NODE_PATH_PREFIX=~/.ccrc/node/<ver>/bin:` for every child the bootstrap runs from here on. `_pn_resolve`
     drops a preset `CCRC_NODE` that points into the store when `~/ccrc/.node` does not name that version, which is a
     fresh box's case; the install child's own `--private-node` preflight then finds the Node already placed and its
     fetch is a no-op (D-9567).
  6. When `~/.local/bin/claude` is absent, run Claude Code's official installer (`CCRC_CLAUDE_INSTALLER_URL`, default
     `https://claude.ai/install.sh`).
  7. Write the profile line once. It goes after a marker comment `# added by the Overlord installer`, into the login
     shell's profile, chosen in an order (D-9571): `~/.zprofile` for zsh; for bash the first of `~/.bash_profile`,
     `~/.bash_login` and `~/.profile` that exists, else `~/.bash_profile` on darwin and `~/.profile` on Linux;
     `~/.profile` for any other shell. Linux gets `export PATH="$HOME/.local/bin:$PATH"`. darwin gets Homebrew's
     `shellenv` line and the same `PATH` line. The script prints a sentence naming the file.
  8. Run `"$BS_BASH" staging/ccd/ccrc install --private-node [--role r]` (no longer `exec`). Exit 0 (healthy) or 3 (every
     step done, doctor failed) goes on to step 9. Any other exit stops the bootstrap before setup with exit 1, printing
     the install's own exit: the bootstrap's codes stay wave 7's list, so an install usage error (2) never reads as "no
     terminal without `--yes`". The one exception (D-9573): the staged install wrote its completed-install record in
     this run and its step marker does not name `_inst_installed`; the arm proves that the install's spine completed in
     this run, not the tree's age (a release from before the exit 3 is the case it was written for); that goes on to
     step 9 too.
  9. Run `"$BS_BASH" ~/.local/bin/ccrc setup [--yes]`. Its exit does not stop the bootstrap. When the staged tree has
     no `ccd/ccrc-setup` (an older release) the finish is skipped with one printed line and the run goes on to step 10
     (D-9571).
  10. Run `"$BS_BASH" ~/.local/bin/ccrc doctor`. Its exit is the bootstrap's exit, so a clean box whose finish set the git
      identity exits 0 with only the WARNs the person chose, plus `WARN linger` on a box set up without `sudo` (wave 10).
- **No `sudo`** (not root, `sudo -n true` fails, and the person declines the prompt or has no `sudo`):
  - It runs steps 3 to 7 and runs `mkdir -p ~/projects`. That directory is the default projects root, and wave 9's
    `_inst_dirs` creates it idempotently on every converge.
  - When a package is missing, it stops before step 8 with exit 5, printing the exact package command for an
    administrator (and the linger command when `BS_LINGER` is `no`). Re-running the one command finishes the install.
    (D-9470: on macOS with Homebrew present a missing package is installed as the person, not an exit 5; when run as root
    the run stops with exit 5 and prints the `brew install` line, and with Homebrew absent the stop prints its
    installer line.)
  - When no package is missing, it goes on to step 8. Linger is not a stop: when `BS_LINGER` is `no`, it prints the linger
    command with the sentence that sessions stop at logout until an administrator runs it.
- **`--yes`.** It uses `sudo` only when `sudo -n true` succeeds or the user is root. Otherwise it takes the no-`sudo` path.
  The profile edit is part of the consent.
- **The asset name grammar** is held equal to `_upd_pick_asset`'s by `install-sh.test.ts`'s sentence-parity block (a new
  sentence each side).
- **Exit codes** in release mode are wave 7's list (0, 1, 2, 5), and nothing else: 5 replaces the old "waiting for the
  packages" 3, so the release-mode bootstrap's 3 never exists, and step 8 maps every install exit other than 0 and 3 to
  1, unless the install wrote its completed-install record in this run, on the condition D-9573 states. In checkout
  mode `install.sh` `exec`s `ccrc install`, so the verb's own 3 (every step done, the doctor failed) is the script's
  exit there (D-9572).

## Steps

- [x] **Step 1: Red test — `ccrc install`'s exit codes** (`ccrc-install-tree.test.ts`): a fixture box whose spine
  completes and whose doctor FAILs (an exposure file at mode 0644, D-9570) exits 3; a box whose step fails exits 1; a
  healthy box exits 0.
- [x] **Step 2: Red tests** (`install-bootstrap.test.ts`, with stub recorders for `sudo`, `apt-get`, `dnf`, `brew`,
  `loginctl`, the Claude installer, the Node dist, `ccrc install`, `ccrc setup` and `ccrc doctor`, and a local release
  directory served through `CCRC_RELEASE_BASE_URL`):
  - **One grant.** `sudo` is asked once. The package command lists exactly the missing packages, and linger runs in the same
    grant. With nothing missing and linger on, `sudo` is never asked.
  - **The bundle.** It is picked on `linux-amd64`. Line 1 is used on `darwin-amd64`, and when the bundle line is missing.
  - **A tampered download.** A bundle whose bytes do not match its `SHA256SUMS` line is refused by name: the bootstrap
    exits 1 before extracting anything, staging holds no tree, and `ccrc install` never runs. The same for a Node tarball
    whose digest does not match the pin.
  - **Node.** It is fetched against the pin, and the install child and setup see `CCRC_NODE` and its prefix.
  - **Homebrew's bash.** On a darwin fixture whose `/bin/bash`-like stub is 3.2 and whose brew prefix holds a 5.x stub,
    the install child and setup run under the prefix's bash, and `PATH` starts with the prefix's `bin`.
  - **Claude installer.** It runs only when `claude` is absent.
  - **Profile.** The line is written once. A second run adds nothing, and a fresh `bash -l` resolves `ccrc`.
  - **No `sudo`, a package missing.** Exit 5 with the command. The private Node and Claude Code are in place; the bundle
    is not kept, a re-run downloads it again (D-9568). A re-run with `sudo` available finishes.
  - **No `sudo`, nothing missing, linger off.** The install, setup and doctor run, the linger command is printed, and the
    bootstrap exits 0.
  - **The final doctor is the real one** (one case; the others keep the doctor stub). The fixture box is a healthy
    installed box, built the way `ccrc-doctor-core.test.ts` builds its healthy box (move that builder into a shared test
    helper if it is local to that file). Its `PATH` holds no Node; the private Node sits at `~/.ccrc/node/<ver>` and the
    tree's `.node` names it. It has no `sudo`, nothing missing, `fixture-linger` reading `no`, a git identity set and `gh`
    not signed in. The bootstrap runs the real `ccrc doctor` last and exits 0. The output has exactly two WARNs,
    `gh_auth` and `linger`, and no line saying Node is not on `PATH`. If the measured box shows any other WARN or FAIL,
    do not widen the assertion or change the row: put the measured line to the coordinator as a structured ask, as wave
    10's step 4 does.
  - **`--yes` without passwordless `sudo`.** It takes the no-`sudo` path.
  - **`rerun after interrupt converges`.** Kill the run after the package step and again after a `.partial` Node download.
    The re-run finishes. The private Node a finished run placed is not downloaded again, and Claude Code's installer
    does not run again; the Node download the kill cut off is downloaded once more. The release's `SHA256SUMS` and
    bundle are downloaded again on every run that reaches step 4 (D-9568).
  - **Hand-off and finish.** `ccrc install`, then `ccrc setup`, then `ccrc doctor`, in that order (recorder), for an install
    exit of 0 and of 3. An install exit of 1, and one of 2, run neither setup nor doctor, and the bootstrap exits 1 in
    both, except an older tree's exit that wrote its record in this run, on the condition D-9573 states (it goes on).
    The bootstrap's exit equals the doctor stub's.
- [x] **Step 3: Implement.** Keep the bash 3.2 subset (`bash32Violations` stays empty), and the EXIT trap that removes
  staging after `ccrc install` returns.
- [x] **Step 4: Run** `install-bootstrap`, `install-sh`, the `ccrc-install-*` family and `ccrc-doctor-core` (when its
  healthy-box builder moved to a shared helper). Commit.

## Deviations found

- **D-9470** (`darwin-brew-outside-the-grant`) - The Interfaces section asks for the grant whenever a package is missing
  and runs `brew install` inside the privileged block. On a Mac with Homebrew present, `brew install` needs no privilege
  (brew refuses root), so that asked for a password nothing used, and stopped every unattended `--yes` run at exit 5
  telling an administrator to run a command the script could run itself. On macOS the grant is asked only when Homebrew
  is absent, for its installer; `brew install <missing>` runs after the grant has ended and Homebrew's environment is
  exported, as the person, in modes `sudo` and `none`; when run as root the bootstrap stops with exit 5 and prints the
  `brew install` line. The no-sudo stop on macOS fires only when Homebrew is absent. The restructuring keeps the Tools
  stop: on a Mac with Homebrew present and no Command Line Tools, the bootstrap still stops with exit 5 right after
  consent, before anything is fetched or written, printing `xcode-select --install` and no other command. Linux is
  unchanged. Found by the whole-branch review; the task note
  `docs/superpowers/programs/effortless-install/bootstrap-2.md` has the detail.
- **D-9566** (`node-pin-conf`) - The Interfaces section's step 5 fetches the Node against `staging/deploy/node-pin.env`.
  The pin the tree carries, and the one `_pn_fetch` and the doctor's node check read, is `deploy/node-pin.conf`, so the
  bootstrap names that file. The plan's name is amended in place (the coordinator's correction).
- **D-9567** (`pn-resolve-drops-preset`) - The Interfaces section's step 5 says `_pn_resolve` lets a preset `CCRC_NODE`
  win, so the install child uses the bootstrap's export before any tree has a `.node`. `_pn_resolve` keeps a preset that
  points into the store only when `~/ccrc/.node` names that version, and a fresh box has no `.node` yet, so it drops
  the preset and resolves afresh. The install's own `--private-node` preflight then finds the pinned Node already
  placed under `~/.ccrc/node/<ver>` and its fetch is a no-op, so the outcome is the plan's (one download, the pinned
  Node used). Measured, not changed.
- **D-9568** (`asset-fetched-every-run`) - The plan says an asset that finished downloading before a kill is not
  downloaded again, and that after the no-sudo stop the Node, the bundle and Claude Code are in place. Staging is per
  run and the EXIT trap removes it, so nothing of it is reused: `SHA256SUMS` and the bundle are downloaded again on
  every run that reaches step 4, and only the private Node (`~/.ccrc/node/<ver>`) and Claude Code
  (`~/.local/bin/claude`) are reused. The coordinator accepted this (call 4898), and `rerun after interrupt converges`
  pins it: the bundle URL is fetched 0, 1, 2 and 3 times over its four runs.
- **D-9569** (`finish-stdin-dev-null`) - The coordinator's brief for this wave has the finish verb read `/dev/tty` when
  it opens, and the wave file says nothing of the staged install's or the doctor's stdin. The staged install, the finish
  verb and the final doctor read `/dev/tty` when it opens and `/dev/null` when it does not (a pipe with no terminal,
  say), never the script's own stdin. At the merge base the script `exec`ed the install with its own stdin, which under
  a pipe is the rest of the script, so the install and the doctor it runs at its end inherited it, and a child that
  reads its stdin would eat it. The plan has no sentence to amend, so this entry records it.
- **D-9570** (`step1-doctor-fail-exposure`) - Step 1 makes the failing doctor a missing git identity. The install-tree
  harness makes a different row the one FAIL with the least change: an exposure file at mode 0644, which doctor's
  exposure check refuses. The case also checks that the install printed its `done` line, so the 3 cannot come from a
  step that died. Step 1's text is amended to say so.
- **D-9571** (`profile-order-setup-skip`) - The plan fixes the profile file by shell (`~/.zprofile`, `~/.bash_profile`
  on darwin, `~/.profile` otherwise). A login bash reads only the first of `~/.bash_profile`, `~/.bash_login` and
  `~/.profile` that exists, so the build chooses in an order: zsh, `~/.zprofile`; bash, the first of those that exists,
  else `~/.bash_profile` on macOS and `~/.profile` on Linux; any other shell, `~/.profile`. The finish is also skipped,
  with one printed line (`install.sh: this release has no setup step (an older release), so going on to the final
  doctor`), when the staged tree has no `ccd/ccrc-setup`; the final doctor still runs. Interfaces steps 7 and 9 are
  amended.
- **D-9572** (`checkout-mode-exits-3`) - The Exit codes line says the bootstrap's 3 never exists. In checkout mode
  `install.sh` `exec`s `ccrc install`, so the script exits 3 there when every step completed and the doctor failed; only
  release mode goes on past that 3, to the finish and the final doctor. The line is amended to say it holds for release
  mode, and `install.sh`'s header says the same. The VM-gate runbook (its step 2) is an amended reader: it now expects
  exit 3, and a runbook-holds pin reads the number off `_inst_doctor_tail`.
- **D-9573** (`older-tree-install-record`) - The plan's step 8, its Exit codes line and Step 2's hand-off test say every
  install exit other than 0 and 3 stops the bootstrap with exit 1. A release from before this wave ends a completed
  install under a failing doctor with 1 (its doctor's own code), so the documented command, which stages the newest
  stable, would stop before the finish verb on every fresh box. The bootstrap goes on when the staged install wrote its
  completed-install record in this run (a new file identity; every tree writes it by temp file and `mv`) and the step
  marker does not name `_inst_installed`, as `cmd_update` tells them apart (D-3114). The arm proves only that the install wrote its completed-install
  record in this run, not the tree's age (review 5760's N1, fixed by #4765). Found by review 5731 (F1); the task
  note has the detail. The three plan sentences are amended.
