# effortless-install, wave 11 (`proof-1`): the proof on clean machines

What the ledger should learn from wave 11 (run 5766). The coordinator folds it into the ledger on its own ledger branch.
Besides this note, the wave's only plan edits are the "What runs" line and the Deviations entry in its own plan.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w11-install-proof.md`, with the index's global
  constraint 5, its Known limits, D-9450 and D-9449. Spec: §5.
- **Settled interfaces kept:** `CCRC_RELEASE_BASE_URL` and `CCRC_CLAUDE_INSTALLER_URL`; `--bundle` refusing any Node but
  the pin; wave 6's `~/.ccrc/graphify-venv` and its `.building` marker; wave 10's doctor WARNs.

## Steps and their commits

- **Step 1, the pipeline pins** (`df6475603a`):
  - `.github/workflows/install-e2e.yml`, with jobs `release` (30 min), `linux` (45 min), `macos` (60 min) and `times`
    (10 min).
  - `ci.yml`'s `install-e2e` job, in `full-suite`'s `needs` and `RESULTS`.
  - `verdict.mjs` refuses a `full-suite` whose `install-e2e` was skipped on purpose (`NEVER_SKIPPED`).
  - Pins in `ci-pipeline.test.ts` and `ci-verdict.test.ts`.
  - The D-7689 bounded-install census now accepts `../ci/bounded.sh`. Its 300 s cap is unchanged.
- **Step 2, the stable upload** (`7ff6df0c3f`, fix rounds `e707f801ec` and `f9f4c13463`):
  - `main-artifact.mjs green-full-suite --run-out` names the gate's run, and `release-stable.sh --install-times <file>`
    uploads `install-times.json`.
  - A read-only `install-times` job downloads the gate run's artifact and re-uploads it as `install-times-handover`,
    kept 30 days so a promote re-run can still read it. It holds `actions: read` only.
  - `promote` stays `contents: write` and downloads only that handover into `${{ runner.temp }}/release-in`. It makes no
    cross-run read and holds no token beyond its own.
  - The release-job-boundary allowlist for `promote` grew by those steps.
  - An absent artifact is named as a WARN and does not fail the promotion. An empty `--install-times ""` exits 2.
- **Step 3, the legs** (`0d013cff14`, `a3aa265db3`, `101bdccf8a`, `9dbcbddd61`):
  - `.github/e2e/` holds:
    - the three Containerfiles. Each adds systemd, `sudo`, `openssh-server`, `curl`, `libpam-systemd`/`dbus` and one
      sudo user.
    - `boot-linux.sh`: a privileged systemd container. It waits up to 120 s for systemd, reads the address from the
      networks list and shapes the host veth at 50 Mbit/s with `tc tbf`.
    - `serve-release.sh` and `serve.mjs`: the throwaway-tag release and the stub installer, served over HTTP.
    - `macos-user.sh`: the fresh `sysadminctl` admin user and the chown of the brew prefix.
    - `times.mjs`.
    - `drive.mjs` and `lib.mjs`: the node-pty driver, with its own package and lockfile. The pure rules have unit
      tests in `server/test/install-e2e.test.ts`.
  - The stub installer takes `CCRC_E2E_STUB_CLAUDE_URL` as a fallback.
  - The shellcheck ratchet's ROOTS gained `.github/e2e`.
- **Final review's fix wave** (`326989d359`, `e62d16d6e1`, `ddaaec7a96`, `070df7cc88`, `edcc0127d8`):
  - the launchd domain fallback (D-9472, below);
  - a time limit on each leg's "Drive the install" step (Linux 35 min, macOS 45), so a slow leg still uploads its
    transcript and times;
  - the venv wait stops after two readings that the build's job is gone, and keeps the build's log;
  - the `install-times` job drops an unused `contents: read`;
  - stale comments.
- **Step 4, the measured times.** The coordinator's rulings allow one dispatched full run
  (`ci.yml --ref ws/effortless-install-proof-1 -f mode=full -f macos=true`), on the exact tip this wave claims. This note
  is part of that tip, so it cannot carry that run's numbers. The first measured times for each platform (seconds,
  shaped, bytes), every leg's result and the run's link are in the pull request body and in the wave-done mail. The
  ledger fold records them from there.

## What runs

- `install-e2e` always runs on the daily run, a dispatched full run and the called full run (release-stable's gate).
  Only its macOS legs follow the `macos` input (the coordinator's call 5008). It never runs on a pull request or in the
  merge queue.
- Linux: Ubuntu 24.04, Debian 12 and Fedora, each with three cases: the one command over SSH, the fallback (`--yes`, then
  `overlord setup` over the pty) and the pipe case.
- macOS: `darwin-arm64` on `macos-latest`, and `darwin-amd64` on `macos-15-intel`.
- Times come from the one-command case only. Linux is measured under 50 Mbit/s shaping. For macOS the projection is
  `wall + bytes·8/50e6`, an upper bound (residual below). The job fails when a shaped run exceeds 300 s.

## The Intel answer

GitHub has a hosted Intel macOS runner, `macos-15-intel`, so the Intel leg is built. It installs the platform-free
tarball with the private Node and with no Node on `PATH`. Once that leg passes, its result answers the index's Known
limit for Intel Macs; the leg's result is in the pull request body.

## Deviation

- **D-9472** (`macos-user-domain-fallback`) is the wave's one deviation. It is defined in the wave plan's "Deviations
  found":
  - On macOS, `_svc_domain` answers `user/<uid>` when the user has no `gui/<uid>` domain. The operator ruled it (ask
    1130), within the coordinator's bounds (mail 60574).
  - A box with a desktop login keeps `gui/<uid>` byte for byte.
  - What the user domain does not give: a GUI session, and survival across a reboot without a login. Nothing
    re-bootstraps the jobs except `ccrc install`, `ccrc update` or `ccd start`. Launchd's behaviour there is unmeasured.

## Rulings made in the wave

- The Intel leg is built, on `macos-15-intel`.
- Task 3 was split into 3a (machinery) and 3b (the driver).
- The cross-run read moved into a read-only handover job, so the write job keeps its boundary.
- `serve.mjs` binds 0.0.0.0 on purpose, so the containers can reach the runner.
- The fallback and pipe cases log the bootstrap's exit code instead of asserting it. The case's own gate judges them.
- A fourth password prompt fails the leg at once.
- macOS legs follow `macos`, and the Linux matrix is distro × case.
- On macOS, the brew prefix is chowned to the fresh user. The Containerfiles add `libpam-systemd` and `dbus`.
- `CCRC_SVC_CONSOLE` is a test seam for `_svc_domain`, read once at source time. It lets a simulated Mac on a Linux
  runner take the console owner's path. Nothing in the product sets it.

## Residuals

- The release job does not check the size of the assets it serves.
- A failed `--run-out` write is reported only on stderr.
- If the repository's or organization's artifact retention is below 30 days, it silently clamps the handover's 30.
- The stub installer leaves a `.claude.part` file behind.
- A nonzero `tc` exit in `boot-linux.sh` is not raised as `::error::`.
- The served-bytes count includes retried requests, so it can overcount.
- The macOS bytes window takes in more than the install's own downloads, so the 50 Mbit/s projection is an upper bound.
- Possible doctor WARNs on hosted runners beyond `gh_auth`: `filevault` on macOS, `disk` at 85%. Each is named in the
  uploaded doctor log if it fires.
- `ccrc-containment`'s "loopback curl front" case fails on the fleet's test box on this branch's base as well. The cause
  is that box's curl, not this wave. CI decides it.
