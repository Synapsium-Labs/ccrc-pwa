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
- **The package lists live in one table** (`install.sh#@bootstrap-package-table`: `_bs_tools_of` and `_bs_pkg`). The
  table also names a package's repository when the manager's default ones lack it (`_bs_pkg_repo`): on the RHEL family
  (dnf, an os-release `ID` other than `fedora`) `gh` comes from GitHub's own rpm repository. When `gh` is missing there,
  the plan and the exit-5 stop print that step right before the dnf line: install dnf's config-manager plugin, then add
  `https://cli.github.com/packages/rpm/gh-cli.repo`. The plan names the repository, so the one consent covers it.
  Fedora's repositories carry `gh`, so Fedora prints no such step, and neither does a RHEL machine that already has
  `gh`. The refusal's list for a manager the table has no column for (pacman, zypper, apk, none) is built from the
  table too: its tool names.
- **Flags.** `--yes` is consumed anywhere and never passed on. `--role <r>` reaches `ccrc install` in both modes. After
  `--release [tag]`, any other argument still passes through to the staged verb verbatim, as today (for example
  `--cleanup=shadow`). Before `--release`, an unknown argument exits 2, as today. `-h` describes both modes and lists
  `--yes`, `--release` and `--role`.
- **Exit codes**, the plan's list: 0 done; 1 declined, refused or a step failed; 2 usage error or no terminal without
  `--yes`; 5 waiting for an administrator.
- **The bash 3.2 scan**, `server/test/bash32Helpers.ts#bash32Violations`, takes the text to check, so wave 5 can hold
  `ccd/lib/private-node.sh` with it. It skips comments and single-quoted text. A command word counts in command
  position: the line's start, after `; & | ( {` or an opening backtick, after a keyword that starts a command, and after
  a one-line case arm's head (`in a)`, `;; a|b)`, `a)` at the line's start), each optionally followed by `!` and
  `time [-p]`; the `)` that closes `$(…)` and a closing backtick are not command starts. Each construct has a mutation
  row that plants it alone and expects it named, a row that plants it in a comment and expects nothing, and eleven rows
  that plant it on one line with a case arm, a `!`, a `time` or a backtick. Its header says what it does not handle and
  what each does: a multi-line single-quoted string, double-quoted text and heredocs (false findings, which fail safe,
  or text that is not scanned), and a case arm whose pattern holds a parenthesis (not read as an arm).
- **Tests.** `server/test/install-bootstrap.test.ts` covers every case in Step 1: the pipe three ways, the terminal
  through node-pty (`y` proceeds, `n` declines), nine survey rows, and Arch, Ubuntu 20.04, Fedora 39, macOS 13, riscv64
  and an operating system that is neither Linux nor macOS refused by name (each with its manager's list). It also covers
  linger three ways plus darwin and the `id -un` fallback, the disk refusal and its 3 GiB boundary, unreadable `df`
  output, exit 5 for a missing package (and the RHEL repository step there), the flags, the usage text, POSIX mode with
  no terminal, and a truncated download cut at eight points. Every spawn outside the pty is `detached: true`.
  "Nothing changed" compares the fixture HOME and the script's TMPDIR before and after; a copy of install.sh that runs
  `mktemp -d`, or writes into HOME, before the survey reds all seven such rows that reach the survey. The file collects
  on a macOS host too:
  the digest tool is chosen by platform.

## Where the build departs from the plan

1. **D-9453** (`release-harness-plants-a-machine`). The wave file allows `install-sh.test.ts` edits "only where a sentence
   it holds equal to `ccd/ccrc` moves". That cannot hold: an explicit `--release` is release mode, so it now surveys and
   asks. The release harness there ran with a PATH holding only curl, tar and the digest tool, so the survey found git,
   tmux and the rest missing and stopped at exit 5. The harness (`plantMachine`, `plantReleaseTools`, `runRelease`, and
   the `uname` of `bsdUserland`) now plants a complete machine, a bash stub that answers 5.2 to `--version` among it
   (so a host whose PATH bash is 3.2 does not stop at exit 5), and passes `--yes` first, so the consent returns before
   its `/dev/tty` probe. It does not spawn detached: since fix round 1 it spawns through `spawnSyncGroup`, whose
   timeout kills the whole group, and the file's `spawn-group-pin` allowlist row is gone. No release case body changed.
   Checkout mode does not survey, so the checkout cases are untouched, except that three of them read the new usage
   text (fix round 1, A3, not part of this deviation). The coordinator was told when the build started.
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
- **The RHEL repository step.** When wave 8 installs the packages itself, it runs the repository step the plan printed
  (`_bs_repo_steps cmds`: dnf's config-manager plugin, then GitHub's rpm repository) before the dnf line, from the same
  table, never a second list.
- **macOS's `/usr/bin` shims** (review 5132's A5, which the coordinator moved to wave 8's brief): on a Mac without the
  Command Line Tools, `command -v git` and `command -v python3` find Apple's shims, so the survey counts them present;
  and a Mac with only Xcode.app is told to install the Command Line Tools.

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

## Fix round 1 (review 5132)

The review found the order, the `/dev/tty` rule, `--yes`, the exit codes and nothing-before-consent sound, and allowed
the five departures. What changed, each measured red against a mutant where it adds a check:
- **F1.** The release harness in `install-sh.test.ts` spawns through `spawnSyncGroup`, not a detached plain
  `spawnSync` behind a cast. Its allowlist row is removed and `SPAWN_GROUP_CEILING` lowered from 150 to 149. D-9453's
  text above is corrected.
- **F2.** The bash 3.2 scan finds a listed construct as a one-line case arm's first command, after `!`, after
  `time [-p]` and inside a backtick, and its header says what it does not handle. The old pattern reds 99 of the new
  position rows (nine command constructs, eleven positions); counting every `)` as a command start, or keeping a closing
  backtick as one, reds the look-alike row.
- **F3** (the coordinator's call 3712). The RHEL family's repository step for `gh`, as described above. Dropping the
  Fedora check reds the two Fedora rows; dropping the row reds the two Rocky rows.
- **A1.** The refusal's fallback list comes from the table; a hand-spelled list reds the Arch and unknown-OS rows.
- **A2.** README's install section (checkout mode takes `--role`; release mode takes `--release`, `--role` and `--yes`)
  is corrected here, the hunk sent first as a peer packet to the wave 2 worker, whose claim holds README.md, and
  applied on its yes.
- **A3.** `usage()` describes both modes and the three flags; the three checkout cases that read it compare the whole
  text, and a bootstrap row reads it from the checkout and piped.
- **A4.** The no-terminal probe is `true < /dev/tty`. With `:`, the POSIX-mode row exits 1 without the sentence.
- **A6.** "Nothing changed" compares HOME and TMPDIR (both mutants above). A truncated download cut at eight points runs
  no stub, fetches nothing and changes neither tree; a survey call placed before the release arm reds the five cuts
  that include it, and a traced run of the whole script is the control. The release harness's `plantMachine` plants a
  bash 4.4+ stub (one answering 3.2 reds the two BSD-userland cases). `Row.missing` is removed. New rows: the
  unknown-OS refusal, unreadable `df` output three ways (free space reads unknown and the disk refusal does not fire;
  starting from 0 instead reds them), the 3 GiB boundary (`-le` reds it), and the `id -un` fallback (dropping it reds
  it), with its no-`id` case.
- **A5** rides wave 8's brief (above).

## Fix round 2 (CodeQL's incomplete-escaping alert)

CodeQL raised a high alert, "Incomplete string escaping or encoding", on the `-h` case in `install-bootstrap.test.ts`: it
escaped only the brackets of each flag before building a pattern from it. The case now finds each flag's line by
plain-text comparison, which needs no escaping. The only other instance of the pattern in the files this branch changes,
the node floor case in `install-sh.test.ts` (it escaped only the floor's dots), matches its whole line the same way. Both
split on the line ends a multiline `^` uses, so the same inputs pass and fail as before: 115 crafted outputs give the
same verdict under the old and new checks. A usage text with no description after `--release [tag]` reds the `-h` case,
and a changed floor sentence reds the floor case, before and after the change.
