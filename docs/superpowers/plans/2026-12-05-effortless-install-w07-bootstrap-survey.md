# Effortless install wave 7: the bootstrap's survey and consent (`bootstrap-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** `install.sh` works when piped into `bash`, surveys the machine, prints one plan and asks once on the terminal, and
refuses what it cannot support by name, before it changes anything.

**Spec:** §2.1, §2.2, §2.4 (asked once). **Depends on:** wave 1. **Collides with:** wave 8 (sequential). Wave 5 reuses this
wave's bash 3.2 scan.

## Files

- Modify: `install.sh` (restructured).
- Create:
  - `server/test/bash32Helpers.ts`: `bash32Violations(text: string): string[]`, the one scan for bash 4.x-only syntax
    (`declare -A`, `${x,,}`, `${x^^}`, `mapfile`, `readarray`, `|&`, `coproc`, `&>>`), which wave 5 reuses;
  - `server/test/install-bootstrap.test.ts`;
  - `server/test/fixtures/bootstrap/` (`os-release` samples and stub `uname`, `sw_vers`, `apt-get`, `dnf`, `brew`, `sudo`,
    `loginctl` and `df` recorders).
- Modify: `install-sh.test.ts`, only where a sentence it holds equal to `ccd/ccrc` moves.

## Interfaces

- **Pipe safety.** Checkout mode is chosen only when `BASH_SOURCE[0]` is non-empty and its directory holds
  `server/package.json`. Otherwise the script is in release mode, and the default is the newest stable release
  (`latest/download`).
- **Questions.** Every question reads `/dev/tty` (`read -r ans < /dev/tty`), never stdin. When `/dev/tty` cannot be opened:
  - with `--yes`, the script proceeds;
  - without `--yes`, it prints the plan and the sentence "run again with --yes to proceed without a terminal", and exits 2
    with nothing changed.
- **Flags.**
  - `--yes`, `--release [vX.Y.Z]`, `--role <r>` and `-h`.
  - `--role` is now accepted in both modes, and passed to `ccrc install`.
  - Unknown flags exit 2, as today.
- **Survey functions.** `_bs_survey` sets plain variables:
  - `BS_OS`, `BS_OS_ID`, `BS_OS_VERSION`, `BS_ARCH`, `BS_PM`, `BS_MEM_KB`, `BS_CORES`, `BS_FREE_KB`;
  - `BS_HAVE_<tool>` (`yes`, `no` or `old`) for git, tmux, jq, rsync, curl, flock, python3 (and venv), diff and gh, and,
    on darwin, bash 4.4+, `timeout` and the Command Line Tools;
  - `BS_LINGER`: `yes` or `no` on Linux, from `loginctl show-user "$USER" -p Linger` (`no` also when `loginctl` cannot
    answer), and `n/a` on darwin.

  It takes two test seams: `CCRC_BOOTSTRAP_OS_RELEASE` (default `/etc/os-release`) and `CCRC_BOOTSTRAP_ROOT` (a prefix for
  the probes). `_bs_plan` prints the plan from those variables alone, and lists linger only when `BS_LINGER` is `no`.
  `_bs_refuse` names an unsupported OS or package manager, or less than 3 GiB free on `$HOME`'s file system, and prints the
  package list for the person's own manager.
- **Packages per manager**, the only list:
  - apt: `git tmux jq rsync curl util-linux python3 python3-venv diffutils gh`;
  - dnf: `git tmux jq rsync curl util-linux python3 diffutils gh`;
  - brew: `git bash tmux flock jq coreutils gh`.
- **Exit codes**, the only list, which wave 8 keeps:
  - 0: done;
  - 1: the person declined, or a step failed;
  - 2: a usage error, or no terminal without `--yes`;
  - 5: waiting for an administrator to install the packages (nothing past the unprivileged steps was done).
- **What this wave does after consent.** With nothing missing, it continues with today's release fetch and hand-off. With
  a package missing, it prints the exact package command and exits 5, with nothing changed. Wave 8 makes it install them.

## Steps

- [ ] **Step 1: Red tests** (`install-bootstrap.test.ts`, fixture HOME, `PATH` limited to the stubs):
  - **The pipe case.** Each case starts `bash` through Node's `spawn` with `detached: true`, which puts it in a new session
    with no controlling terminal on Linux and macOS alike (no `setsid` binary is needed).
    - `cat install.sh | bash` prints the plan, the `--yes` sentence and exit 2, and changes nothing (the HOME tree is
      identical).
    - The same run with `bash -s -- --yes` proceeds.
    - The same run with stdin closed (`<&-`) behaves the same.
  - **The terminal case.** node-pty runs `bash -c 'cat install.sh | bash'`: the consent question is answered through the pty
    while stdin is the script.
  - **Survey rows.** For Ubuntu 24.04, Debian 12, Fedora 41, Rocky 9, Arch (refused) and macOS 15 arm64 and x86_64:
    - the right manager;
    - exactly the missing packages;
    - the refusal by name with its package list.
  - **Linger.** The `loginctl` stub answering `Linger=yes` leaves linger out of the plan; `Linger=no` lists it; darwin
    reports `n/a`.
  - **Disk.** A `df` stub showing 2 GiB free is refused before any change.
  - **Consent declined.** "n" exits 1 with nothing changed.
  - **A missing package without wave 8.** Exit 5 with the package command.
  - **Bash 3.2 subset.** `bash32Violations(install.sh)` is empty. Mutation: plant `declare -A` in a copy and it is named.
- [ ] **Step 2: Implement** `bash32Helpers.ts`, `_bs_survey`, `_bs_plan`, `_bs_refuse`, the `/dev/tty` reader and the flag
  parse. Keep the `--release` fetch exactly as it is, which `install-sh.test.ts` pins.
- [ ] **Step 3: Run** `install-bootstrap` and `install-sh`. Commit.
