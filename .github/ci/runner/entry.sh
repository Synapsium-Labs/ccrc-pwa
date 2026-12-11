#!/bin/bash
# The container's entrypoint: one Actions runner, for one job, as the unprivileged user `runner`.
#
# The root filesystem is read-only, and the runner writes its configuration, logs and work tree beside its own binaries,
# so it runs from a copy in /work (the slot's per-job directory, deleted after the job). The JIT configuration arrives
# in ACTIONS_RUNNER_INPUT_JITCONFIG, never on a command line (which every user of the box can read): the runner takes
# it from the environment and removes it there before any job process starts.
set -euo pipefail
umask 022
if [ "$(id -u)" = 0 ]; then echo 'ccrc-ci entry: refusing to run a runner as root' >&2; exit 1; fi
if [ -z "${ACTIONS_RUNNER_INPUT_JITCONFIG-}" ]; then echo 'ccrc-ci entry: no runner configuration' >&2; exit 1; fi
export HOME=/work/home
mkdir -p "$HOME"
cp -a /opt/actions-runner /work/runner
cd /work/runner
exec ./run.sh
