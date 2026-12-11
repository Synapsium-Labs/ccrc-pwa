#!/usr/bin/env bash
# ccrc-ci-slot@<n>.service, as the user ccrc-ci: ONE job, then exit; systemd restarts the slot for the next one.
#
# It waits for the controller's grant (/run/ccrc-ci/slot-<n>/grant), reads it into memory and deletes it, checks every
# value, then runs one throwaway rootless container from the local image with every isolation flag below, and removes
# the job's directory when the container exits. Nothing of the host is mounted but that directory. The JIT
# configuration reaches podman through its environment (readable by this user alone), never its command line.
set -euo pipefail
# The slot directory is 2770 ccrc-ci-ctl:ccrc-ci, so these files are readable by the controller and this user alone.
umask 022

readonly RUN_ROOT=/run/ccrc-ci
readonly JOBS_ROOT=/var/lib/ccrc-ci/jobs
readonly IMAGE=localhost/ccrc-ci-runner:current
# The longest a job may hold a slot: every queue job's timeout is at most 60 minutes (oss-metadata.test.ts).
readonly JOB_LIMIT_S=5400

n="${1-}"
if ! [[ "$n" =~ ^[1-9][0-9]?$ ]]; then echo "ccrc-ci slot: bad slot number '$n'" >&2; exit 2; fi
dir="$RUN_ROOT/slot-$n"
if [ ! -d "$dir" ]; then echo "ccrc-ci slot $n: $dir is missing" >&2; exit 1; fi
NAME_RE='^ccrc-ci-[1-9][0-9]*-[0-9a-f]{8}$'

# A job directory a killed slot left behind: remove it before taking another job.
if [ -f "$dir/busy" ]; then
  stale="$(cat "$dir/busy")"
  if [[ "$stale" =~ $NAME_RE ]] && [ -d "$JOBS_ROOT/$stale" ]; then podman unshare rm -rf -- "${JOBS_ROOT:?}/$stale"; fi
  rm -f "$dir/busy"
fi

: > "$dir/ready"
while [ ! -f "$dir/grant" ]; do sleep 1; done
rm -f "$dir/ready"
grant="$(head -c 70000 "$dir/grant")"
rm -f "$dir/grant"

name='' repo_id='' approved='' jit=''
while IFS= read -r line; do
  case "$line" in
    name=*) name="${line#name=}" ;;
    repo_id=*) repo_id="${line#repo_id=}" ;;
    approved_runs=*) approved="${line#approved_runs=}" ;;
    jit=*) jit="${line#jit=}" ;;
    *) echo "ccrc-ci slot $n: refusing a grant with an unknown line" >&2; exit 1 ;;
  esac
done <<< "$grant"
unset grant
if ! [[ "$name" =~ $NAME_RE ]]; then echo "ccrc-ci slot $n: refusing a grant: bad runner name" >&2; exit 1; fi
if ! [[ "$repo_id" =~ ^[1-9][0-9]{0,15}$ ]]; then echo "ccrc-ci slot $n: refusing a grant: bad repository id" >&2; exit 1; fi
if ! [[ "$approved" =~ ^([1-9][0-9]{0,15}(,[1-9][0-9]{0,15})*)?$ ]]; then
  echo "ccrc-ci slot $n: refusing a grant: bad run ids" >&2; exit 1
fi
if ! [[ "$jit" =~ ^[A-Za-z0-9+/=]+$ ]] || [ "${#jit}" -gt 65536 ]; then
  echo "ccrc-ci slot $n: refusing a grant: bad JIT configuration" >&2; exit 1
fi

printf '%s\n' "$name" > "$dir/busy"
job="$JOBS_ROOT/$name"
mkdir -m 0700 "$job"
cleanup() {
  podman unshare rm -rf -- "$job" || true
  rm -f "$dir/busy"
}
trap cleanup EXIT
trap 'exit 143' TERM INT
# The container's `runner` (uid 1000 inside) owns its work directory; nothing else of the host is visible to it.
podman unshare chown 1000:1000 "$job"

export ACTIONS_RUNNER_INPUT_JITCONFIG="$jit"
unset jit
rc=0
timeout --kill-after=60 "$JOB_LIMIT_S" \
  podman --cgroup-manager=cgroupfs --events-backend=file run \
    --rm \
    --pull=never \
    --init \
    --name "$name" \
    --user runner \
    --cap-drop=ALL \
    --security-opt=no-new-privileges \
    --read-only \
    --tmpfs /tmp:rw,size=4g,mode=1777 \
    --shm-size=1g \
    --cpus=2 \
    --memory=8g \
    --memory-swap=8g \
    --pids-limit=4096 \
    --cgroups=split \
    --network=pasta:--no-map-gw \
    -v "$job:/work:rw" \
    -e ACTIONS_RUNNER_INPUT_JITCONFIG \
    -e "CCRC_CI_REPO_ID=$repo_id" \
    -e "CCRC_CI_APPROVED_RUNS=$approved" \
    "$IMAGE" || rc=$?
echo "ccrc-ci slot $n: $name exited $rc"
