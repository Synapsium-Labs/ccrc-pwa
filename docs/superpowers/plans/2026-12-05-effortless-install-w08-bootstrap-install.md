# Effortless install wave 8: the bootstrap installs (`bootstrap-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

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
     no prompt.
  2. Install the missing packages with the manager. On Linux with `BS_LINGER=no`, also run
     `loginctl enable-linger "$USER"` inside the same grant. On a Mac with no Homebrew, run Homebrew's official installer
     first (`CCRC_BREW_INSTALLER_URL` is the test seam). It installs the Command Line Tools itself.
  3. On darwin, export Homebrew's environment for the rest of the run (`eval "$("$BREW_PREFIX/bin/brew" shellenv)"`, with
     `BREW_PREFIX` from `brew --prefix`, else `/opt/homebrew`, else `/usr/local`), and name Homebrew's bash as
     `BS_BASH="$BREW_PREFIX/bin/bash"`. On Linux `BS_BASH` is `bash`. The install child and `ccrc setup` both run under
     that environment, so `/usr/bin/env bash` resolves to a 4.4+ bash.
  4. Fetch `SHA256SUMS`. Pick `ccrc-<tag>-<plat>.tar.gz` when the platform has a bundle line, otherwise line 1. A fresh box
     always takes the private Node, so this is the updater's rule with `INST_PRIVATE_NODE` true. Download the asset, verify
     it and extract it into staging.
  5. Source `staging/ccd/lib/private-node.sh`, run `_pn_fetch staging/deploy/node-pin.env ~/.ccrc/node`, and export
     `CCRC_NODE=~/.ccrc/node/<ver>/bin/node` and `CCRC_NODE_PATH_PREFIX=~/.ccrc/node/<ver>/bin:` for every child the
     bootstrap runs from here on. `_pn_resolve` lets a preset `CCRC_NODE` win, so the install child uses it before any tree
     has a `.node`.
  6. When `~/.local/bin/claude` is absent, run Claude Code's official installer (`CCRC_CLAUDE_INSTALLER_URL`, default
     `https://claude.ai/install.sh`).
  7. Write the profile line once. It goes after a marker comment `# added by the Overlord installer`, into the login shell's
     profile: `~/.zprofile` for zsh, `~/.bash_profile` for bash on darwin, `~/.profile` otherwise. Linux gets
     `export PATH="$HOME/.local/bin:$PATH"`. darwin gets Homebrew's `shellenv` line and the same `PATH` line. The script
     prints a sentence naming the file.
  8. Run `"$BS_BASH" staging/ccd/ccrc install --private-node [--role r]` (no longer `exec`). Exit 0 (healthy) or 3 (every
     step done, doctor failed) goes on to step 9. Any other exit stops the bootstrap before setup with exit 1, printing
     the install's own exit: the bootstrap's codes stay wave 7's list, so an install usage error (2) never reads as "no
     terminal without `--yes`".
  9. Run `"$BS_BASH" ~/.local/bin/ccrc setup [--yes]`. Its exit does not stop the bootstrap.
  10. Run `"$BS_BASH" ~/.local/bin/ccrc doctor`. Its exit is the bootstrap's exit, so a clean box whose finish set the git
      identity exits 0 with only the WARNs the person chose, plus `WARN linger` on a box set up without `sudo` (wave 10).
- **No `sudo`** (not root, `sudo -n true` fails, and the person declines the prompt or has no `sudo`):
  - It runs steps 3 to 7 and runs `mkdir -p ~/projects`. That directory is the default projects root, and wave 9's
    `_inst_dirs` creates it idempotently on every converge.
  - When a package is missing, it stops before step 8 with exit 5, printing the exact package command for an
    administrator (and the linger command when `BS_LINGER` is `no`). Re-running the one command finishes the install.
  - When no package is missing, it goes on to step 8. Linger is not a stop: when `BS_LINGER` is `no`, it prints the linger
    command with the sentence that sessions stop at logout until an administrator runs it.
- **`--yes`.** It uses `sudo` only when `sudo -n true` succeeds or the user is root. Otherwise it takes the no-`sudo` path.
  The profile edit is part of the consent.
- **The asset name grammar** is held equal to `_upd_pick_asset`'s by `install-sh.test.ts`'s sentence-parity block (a new
  sentence each side).
- **Exit codes** are wave 7's list (0, 1, 2, 5), and nothing else: 5 replaces the old "waiting for the packages" 3, so
  the bootstrap's 3 never exists, and step 8 maps every install exit other than 0 and 3 to 1.

## Steps

- [ ] **Step 1: Red test — `ccrc install`'s exit codes** (`ccrc-install-tree.test.ts`): a fixture box whose spine completes and
  whose doctor FAILs (no git identity) exits 3; a box whose step fails exits 1; a healthy box exits 0.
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
  - **No `sudo`, a package missing.** Exit 5 with the command. Node, bundle and Claude Code are in place. A re-run with
    `sudo` available finishes.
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
    The re-run finishes. An asset that finished downloading before the kill is not downloaded again; the one the kill cut
    off is downloaded once more.
  - **Hand-off and finish.** `ccrc install`, then `ccrc setup`, then `ccrc doctor`, in that order (recorder), for an install
    exit of 0 and of 3. An install exit of 1, and one of 2, run neither setup nor doctor, and the bootstrap exits 1 in
    both. The bootstrap's exit equals the doctor stub's.
- [x] **Step 3: Implement.** Keep the bash 3.2 subset (`bash32Violations` stays empty), and the EXIT trap that removes
  staging after `ccrc install` returns.
- [ ] **Step 4: Run** `install-bootstrap`, `install-sh`, the `ccrc-install-*` family and `ccrc-doctor-core` (when its
  healthy-box builder moved to a shared helper). Commit.

## Deviations found

- **D-9470** (`darwin-brew-outside-the-grant`) - The Interfaces section asks for the grant whenever a package is missing
  and runs `brew install` inside the privileged block. On a Mac with Homebrew present, `brew install` needs no privilege
  (brew refuses root), so that asked for a password nothing used, and stopped every unattended `--yes` run at exit 5
  telling an administrator to run a command the script could run itself. On macOS the grant is asked only when Homebrew
  is absent, for its installer; `brew install <missing>` runs after the grant has ended and Homebrew's environment is
  exported, as the person, in modes `sudo` and `none`; in mode `root` the bootstrap stops with exit 5 and prints the
  `brew install` line. The no-sudo stop on macOS fires only when Homebrew is absent. Linux is unchanged. Found by the
  whole-branch review; the task note `docs/superpowers/programs/effortless-install/bootstrap-2.md` has the detail.
