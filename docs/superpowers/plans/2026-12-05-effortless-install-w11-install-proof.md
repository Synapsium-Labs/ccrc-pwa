# Effortless install wave 11: the proof on clean machines (`proof-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the one command is proved end to end on clean Linux containers and a macOS runner, off the pull-request path, and
each promoted release carries its measured install times.

**Spec:** §5. **Depends on:** waves 3, 8 and 10 (and wave 9's stub `claude`, its installer and its identity seam, which
reach it through wave 8). The pull request body names `release-stable.yml` as a release workflow (a
Go core collision).

## Files

- Create:
  - `.github/workflows/install-e2e.yml` (`workflow_call` and `workflow_dispatch`);
  - `.github/e2e/Containerfile.ubuntu-24.04`, `.github/e2e/Containerfile.debian-12` and
    `.github/e2e/Containerfile.fedora`. Each is the official image plus only systemd, `sudo`, `openssh-server`, `curl` and
    one user with `sudo`. A real clean server has these.
  - `.github/e2e/boot-linux.sh`: `docker run --rm --privileged --cgroupns=host`, systemd as PID 1, `tc` shaping the
    container's link to 50 Mbit/s.
  - `.github/e2e/serve-release.sh`: runs on the runner after `setup-node` at the pin's version (`--bundle` refuses any
    other Node). It builds the platform-free tarball and this runner's bundle at a throwaway local tag that is never pushed,
    then serves them over HTTP for `CCRC_RELEASE_BASE_URL`. The same server serves wave 9's stub installer,
    `server/test/fixtures/stub-claude/install-claude.sh`, and the stub `claude` it places, for
    `CCRC_CLAUDE_INSTALLER_URL`.
  - `.github/e2e/drive.mjs`: a node-pty driver over `ssh -t user@container` (Linux) or the fresh user's login shell
    (macOS, below). In order, it answers the consent, the stub sign-in code, "n" to GitHub, the git name and email
    prompts with fixed neutral values (`E2E Runner` and `e2e@example.invalid`), and Enter to the project question. On the
    legs with no terminal (the fallback's `--yes` run and the pipe case) it sets `CCRC_SETUP_GIT_NAME` and
    `CCRC_SETUP_GIT_EMAIL` to the same values instead, wave 9's seam. On every leg it asserts that
    `git config --global user.email` reads `e2e@example.invalid`, that the session row is alive and that the console
    answers, and writes `install-times-<platform>.json`.
- Modify:
  - `.github/workflows/ci.yml`: a job `install-e2e` calling the workflow on the daily run, a dispatched full run and the
    called full run. It joins `full-suite`'s `needs` and `RESULTS` line.
  - `.github/ci/verdict.mjs`: `fullVerdict`.
  - `deploy/release-stable.sh` and `release-stable.yml`: on promotion, upload the gate run's `install-times` artifact as
    `install-times.json`.
  - `server/test/ci-pipeline.test.ts`: the deadlines, the permissions comment, and the job's absence from pull request and
    queue runs.
  - `release-stable.test.ts`.

## What runs

| Leg | Runner | Cases |
|---|---|---|
| Ubuntu 24.04, Debian 12, Fedora | `ubuntu-24.04`, one container each | The one command over SSH (remote, so the tunnel line is checked by opening it from the runner); the fallback (`--yes`, no terminal, then `/api/setup` shows step 1 open, the PWA is served, and `overlord setup` over the pty finishes); the pipe case with stdin closed; doctor exits 0 with only the GitHub WARN |
| macOS | `macos-latest` | The one command in a fresh user's login shell, after `brew uninstall` of every formula the bootstrap installs (D-9450); the same assertions; doctor exits 0 with only the GitHub WARN (linger reads as not applicable, wave 10) |
| macOS on Intel | a hosted Intel runner, only if one exists when this wave is built | The platform-free tarball with the private Node and no Node on `PATH`; the same assertions. Without such a runner, the index's known limit stands and the pull request says so. |

- `install-e2e` always runs on the daily run, a dispatched full run and the called full run. Only its macOS legs follow
  the `macos` input, as ci.yml's own macOS legs do (D-8396), and `verdict.mjs` refuses a `full-suite` whose `install-e2e`
  was skipped on purpose (the coordinator's call 5008).
- Claude Code's installer is the stub installer, through `CCRC_CLAUDE_INSTALLER_URL`. Every other download (distro
  packages, Homebrew formulae, nodejs.org) is real.
- **When doctor is read.** The code map's Python environment builds in the background after install (wave 6), and doctor
  reads `WARN … building` while it runs. Each leg waits for the build to finish, bounded at 15 minutes, by polling until
  `~/.ccrc/graphify-venv` exists and wave 6's `~/.ccrc/graphify-venv.building` marker is gone. Only then does it run
  doctor. A build past the bound fails the leg by name. A `building` WARN is never accepted.
- **The macOS leg's fresh user.** The leg creates a throwaway admin user with
  `sudo sysadminctl -addUser e2e-user -password <random> -admin` and a fresh home, and runs the one command in that
  user's login shell through `sudo -iu e2e-user`, under node-pty. The driver answers the bootstrap's `sudo` prompt with
  the generated password. The runner's own user and its Homebrew are never used by the command under test.
- **Timing.**
  - Linux is measured under the 50 Mbit/s shaping, from the command to the finish's first question. The driver timestamps
    the first prompt string.
  - macOS records the wall time and the bytes fetched, and computes the 50 Mbit/s projection (D-9450).
  - Each JSON is `{platform, seconds, shaped, bytes}`. The job fails when a shaped run exceeds 300 s.

## Steps

- [ ] **Step 1: Red test — the pipeline pins** (`ci-pipeline.test.ts`).
  - `install-e2e` has a deadline of 60 minutes or less.
  - It is absent from `pull_request` and `merge_group` runs.
  - It is in `full-suite`'s `needs`.
  - `verdict.mjs` refuses a `full-suite` whose `install-e2e` was skipped on purpose.
- [ ] **Step 2: Red test — the stable upload** (`release-stable.test.ts`). Promotion uploads `install-times.json` when the
  gate's artifact exists, and names its absence without failing the promotion. The time is recorded, and the job's own red
  is what gates.
- [ ] **Step 3: Build the legs.**
  - `install-e2e.yml` exists only on the branch until merge, so it cannot be dispatched by itself. Run it through `ci.yml`'s
    dispatched full run, whose new `install-e2e` job calls it:
    `gh workflow run ci.yml --ref <branch> -f mode=full`, once per accepted tip, never per push or fix round. First cancel a
    superseded dispatched run on the same branch. Read every leg.
  - A container leg that cannot get a working systemd user manager is not worked around in the test. Report it to the
    coordinator with the measured failure: the fallback is a QEMU VM on the runner's KVM, which needs a ruling.
- [ ] **Step 4: Commit,** with the first measured times in the task note.

## Deviations found

Each wave defines its own issued number here, and the programme's ledger pull request records it afterwards
(coordinator's ruling, call 3835).

- **D-9472** (`macos-user-domain-fallback`). On macOS, ccrc's launchd jobs go to the `user/<uid>` domain when the user has
  no `gui/<uid>` domain. Until now they went only to `gui/<uid>`. The operator ruled it with "product fallback here" (ask
  1130), and the coordinator's mail 60574 set its bounds. The wave's final review found the gap: the macOS leg's fresh
  user is reached through `sudo -iu`, never logs in at the desktop, and so has no `gui/<uid>` domain, so
  `launchctl bootstrap gui/<uid>` refused every job. An ssh-only Mac is in the same position.
  - **Where it is decided:** `_svc_domain`, identical in `ccd/ccd` and `ccd/ccrc`.
    - If this user owns the console, the answer is `gui/<uid>`. The check is a builtin `-O` test, so it costs no fork
      and makes no launchctl call.
    - Otherwise `launchctl print gui/<uid>` is asked once per shell. If the domain answers, the answer is `gui/<uid>`;
      if not, it is `user/<uid>`.
    - A box with a desktop login keeps today's `gui/<uid>` path byte for byte.
    - `server/test/ccrc-svc-domain.test.ts` pins the fallback (it goes red when the fallback is removed), the gui path
      (the console owner makes no launchctl call; a probe that answers gives gui) and the two copies as identical.
    - `CCRC_SVC_CONSOLE`, read once at source time, is a test seam only. It lets a simulated Mac on a Linux runner take
      the console owner's path. Nothing in the product sets it.
  - **What the user domain does not give:**
    - **A GUI session.** A job there can open no window. No ccrc job opens one.
    - **Survival across a reboot without a login.** Nothing in ccrc notices a reboot. These re-bootstrap the jobs:
      `ccrc install`, `ccrc update` (the install spine's enable step) and `ccd start`. The update's supervisor sweep only
      runs `kickstart -k`, which does not load an unloaded job. Doctor prints the bootstrap command as a remedy and does
      not run it.
    - **Known behaviour after a reboot or logout.** It is unmeasured whether launchd loads `~/Library/LaunchAgents` into
      `user/<uid>` at boot, at an ssh login, or only during a GUI session. It is also unmeasured whether the domain's
      jobs outlive the user's last session. Until it is measured, an ssh-only Mac should be expected to need
      `ccd start` or `ccrc update` after a reboot. The proof's macOS legs measure only the bootstrap itself.
