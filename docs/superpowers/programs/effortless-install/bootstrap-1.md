# Effortless install, wave 7: the bootstrap's survey and consent (`bootstrap-1`)

Plan: `docs/superpowers/plans/2026-12-05-effortless-install-w07-bootstrap-survey.md`. Spec: §2.1, §2.2, §2.4 (asked once).
This note records what was built, where the build departs from the plan and why, and what wave 8 inherits. It defines
one deviation, D-9453.

## What was built

- **`install.sh` works when piped** (`curl … | bash`). The mode is chosen once: checkout only when the script is a real
  file whose directory holds `server/package.json` and `--release` was not given; otherwise release mode. A pipe has no
  `BASH_SOURCE`, and the script no longer `cd`s into its own directory then (today's pipe run died on
  `BASH_SOURCE[0]: unbound variable`).
- **Release mode surveys, refuses, plans and asks, before anything is fetched or written.** `_bs_survey` sets the plan's
  `BS_*` variables and prints one survey line; `_bs_refuse` refuses an unsupported OS, processor or package manager by
  name with the person's package list, and less than 3 GiB free on `$HOME`'s file system; `_bs_plan` prints the plan;
  `_bs_consent` asks once on `/dev/tty`, never stdin; `_bs_admin_stop` prints the exact package command and exits 5 when
  a package is missing.
- **The package lists live in one table** (`install.sh#@bootstrap-package-table`: `_bs_tools_of` and `_bs_pkg`).
- **Flags.** `--yes` is consumed anywhere and never passed on. `--role <r>` reaches `ccrc install` in both modes. After
  `--release [tag]`, any other argument still passes through to the staged verb verbatim, as today (for example
  `--cleanup=shadow`). Before `--release`, an unknown argument exits 2, as today.
- **Exit codes**, the plan's list: 0 done; 1 declined, refused or a step failed; 2 usage error or no terminal without
  `--yes`; 5 waiting for an administrator.
- **The bash 3.2 scan**, `server/test/bash32Helpers.ts#bash32Violations`, takes the text to check, so wave 5 can hold
  `ccd/lib/private-node.sh` with it. It skips comments and single-quoted text. Each construct has a mutation row that
  plants it and expects it named, and a row that plants it in a comment and expects nothing.
- **Tests.** `server/test/install-bootstrap.test.ts` covers every case in Step 1: the pipe three ways, the terminal
  through node-pty (`y` proceeds, `n` declines), seven survey rows, and Arch, Ubuntu 20.04, Fedora 39, macOS 13 and
  riscv64 refused by name (each with its manager's list). It also covers linger three ways plus darwin, the disk refusal,
  exit 5 for a missing package, and the flags: `--role` before `--release`, `--yes` after it, `--role` with no value.
  Every spawn outside the pty is
  `detached: true`. The fixture HOME, the recorders and TMPDIR are separate trees, so "the HOME tree is identical" is a
  real claim. The file collects on a macOS host too: the digest tool is chosen by platform.

## Where the build departs from the plan

1. **D-9453** (`release-harness-plants-a-machine`). The wave file allows `install-sh.test.ts` edits "only where a sentence
   it holds equal to `ccd/ccrc` moves". That cannot hold: an explicit `--release` is release mode, so it now surveys and
   asks. The release harness there ran with a PATH holding only curl, tar and the digest tool, so the survey found git,
   tmux and the rest missing and stopped at exit 5. Its spawns were also not detached, so inside a terminal a `/dev/tty`
   read would block. The harness (`plantReleaseTools`, `runRelease`, and the `uname` of `bsdUserland`) now plants a
   complete machine, passes `--yes` first, and spawns detached. No case body changed. Checkout mode does not survey, so
   the checkout cases are untouched. The coordinator was told when the build started.
2. **The survey runs in release mode only.** The plan does not name the mode. Checkout mode is the contributor's path
   (`git clone`, then `bash install.sh`): it already needs a toolchain and a Node to build, and it keeps today's preflight.
3. **A survey refusal exits 1.** The plan's exit-code list has no word for a refusal, and "a step failed" is the nearest.
4. **The survey line's name** is os-release `NAME` plus `VERSION_ID` (`Ubuntu 24.04`), falling back to `PRETTY_NAME`,
   which alone would print the version twice.
5. **macOS tools the Command Line Tools supply** (rsync, curl, python3, diff) are not on brew's list, as the plan's brew
   list says. When one is missing and the Command Line Tools are present, the plan installs nothing for it.

## What wave 8 inherits

- **The hand-off's stdin.** Piped, `exec bash <staged>/ccd/ccrc install` inherits the pipe, whose rest is the checkout
  arm's text. Nothing in `ccrc install` reads stdin today; wave 8 adds prompts and steps after the hand-off, so it should
  give the verb `/dev/tty` (or `/dev/null` without a terminal) rather than the pipe.
- **The survey probes read `/dev/null`**, except `uname`, which reads no stdin (shellcheck refuses the redirect there).
  This is a precaution: the release arm is one `if … fi` that bash parses whole before it runs, so a probe that drained
  stdin would change nothing today. A stub that drains stdin measured green with and without the redirect, so no test
  holds it.
- **`--yes` with `sudo` needing a password** (spec §2.4) is wave 8's: this wave stops at exit 5 whenever a package is
  missing, `--yes` or not.

## The per-task review

A spec-compliance review of the build found no blocker. Two of its findings changed the code, each with a row measured
red against its mutant:
- **The venv probe runs `python3` on Linux only.** On a Mac without the Command Line Tools, `/usr/bin/python3` is Apple's
  shim, and running it opens the "install developer tools" dialog before anyone has consented. brew's list has no venv
  row, so nothing on darwin reads the answer.
- **A `MemTotal` value that is not a number reads as 0.** Under `set -u`, a word in arithmetic is an unbound variable and
  killed the script. An empty value was already 0, so the row plants a word.

Its test gaps were closed too: the dnf and brew refusal lists, the flags above, and a `declare -A` planted in a copy of
`install.sh`. Left as is: the release arm's "curl is not installed" line is now reachable only on darwin, because on
Linux a missing curl is a missing package and stops at exit 5 first.

## Checks run

- `install-bootstrap.test.ts` (57) and `install-sh.test.ts` (58): green through the test slice.
- `deviation-refs`, `anchors` and `citations`, the ledger guard, and the tree guards and `install.sh` readers (`dtbd`,
  `growth-check`, `oss-metadata`, `public-text`, `topology-clean`, `private-names`, `build-release`, `license`,
  `ccd-harness-integrity`, `ccrc-update-fetch` and `ci-reach`): green.
- `shellcheck --norc --shell=bash -S warning install.sh`: 0 findings, the baseline's pin.
- `bash32Violations(install.sh)`: empty.
- The pull request's first run was red on one guard I had not run locally, `spawn-group-pin` (#896): the new test's
  timed `bash` spawn did not go through `spawnSyncGroup`. It does now (the helper spawns detached too), and the pin, both
  suites and the guards above are green again.
