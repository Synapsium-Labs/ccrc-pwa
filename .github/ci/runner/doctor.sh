#!/usr/bin/env bash
# The CI pool's doctor (spec 2026-12-10 fast merge, §15.5): daily from ccrc-ci-doctor.timer, and on demand
# (`sudo systemctl start ccrc-ci-doctor.service`, then `journalctl -u ccrc-ci-doctor.service`). As root, because it
# measures what the pool users can read. It prints to the journal only.
#
# It repeats the installer's measurements (lib.sh#pool_measure) and asks preflight.mjs; it reports the slots, the
# image's age and source, the controller's mints and refusals in the last day, the box's CPU pressure, and whether the
# installed scripts are behind the clone. When a pool user can reach a fleet path it STOPS the controller and every
# slot, and exits non-zero either way on any refusal.
set -euo pipefail
readonly OPT=/opt/ccrc-ci
readonly ETC=/etc/ccrc-ci
readonly SRC=/opt/ccrc-ci-src
# shellcheck disable=SC2034  # read by lib.sh's pool_measure
readonly POOL_USERS=(ccrc-ci ccrc-ci-ctl)
# shellcheck source=.github/ci/runner/lib.sh
. "$OPT/lib.sh"

# shellcheck disable=SC2034  # slots: empty outside an install, read by lib.sh's pool_measure
fleet_user='' extra_paths=() slots=''
while IFS= read -r line; do
  case "$line" in
    FLEET_USER=*) fleet_user="${line#FLEET_USER=}" ;;
    EXTRA_PATH=*) extra_paths+=("${line#EXTRA_PATH=}") ;;
    '') ;;
    *) echo "ccrc-ci doctor: unknown line in $ETC/fleet.env" >&2; exit 1 ;;
  esac
done < "$ETC/fleet.env"
k="$(sed -n 's/^CI_POOL_SLOTS=\([0-9][0-9]*\)$/\1/p' "$ETC/slots.env")"
if [ -z "$fleet_user" ] || [ -z "$k" ]; then echo "ccrc-ci doctor: $ETC/fleet.env or slots.env is incomplete" >&2; exit 1; fi
# shellcheck disable=SC2034  # read by lib.sh's pool_measure
fleet_home="$(getent passwd "$fleet_user" | cut -d: -f6)"

rc=0
lines="$(pool_measure)"
verdict="$(printf '%s\n' "$lines" | "$OPT/node/bin/node" "$OPT/preflight.mjs" decide doctor)" || rc=1
printf '%s\n' "$verdict"
if grep -q '^stop: ' <<< "$verdict"; then
  systemctl stop ccrc-ci-ctl.service 'ccrc-ci-slot@*.service' || true
  echo "ccrc-ci doctor: stopped the controller and every slot"
  rc=1
fi

for ((n = 1; n <= k; n++)); do
  d="/run/ccrc-ci/slot-$n"
  state=down
  if [ -f "$d/busy" ]; then state="busy ($(cat "$d/busy"))"; elif [ -f "$d/grant" ]; then state=granted
  elif [ -f "$d/ready" ]; then state=free; fi
  echo "slot $n: $state"
done
echo "image: $(systemd-run --wait --pipe --collect --quiet --uid=ccrc-ci --gid=ccrc-ci \
  -p RuntimeDirectory=ccrc-ci-doctor -E XDG_RUNTIME_DIR=/run/ccrc-ci-doctor \
  podman image inspect --format '{{.Created}} from {{index .Labels "org.ccrc.ci.source"}}' \
  localhost/ccrc-ci-runner:current 2>/dev/null || echo 'none')"
journal="$(journalctl -u ccrc-ci-ctl.service --since -1day -o cat 2>/dev/null || true)"
echo "controller, last day: $(grep -c ': minted ' <<< "$journal" || true) mint(s), $(grep -c ': refused: ' <<< "$journal" || true) refused run(s)"
echo "controller, last mint: $(grep ': minted ' <<< "$journal" | tail -1 || true)"
echo "cpu pressure: $(head -1 /proc/pressure/cpu 2>/dev/null || echo unmeasured)"
for f in pool-policy.mjs pool-ctl.mjs preflight.mjs slot.sh lib.sh; do
  if ! cmp -s "$OPT/$f" "$SRC/.github/ci/runner/$f"; then echo "installed $f differs from the clone: re-run install.sh --slots $k"; fi
done
exit "$rc"
