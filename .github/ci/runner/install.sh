#!/usr/bin/env bash
# The CI pool's installer (spec 2026-12-10 fast merge, §15.5 and §15.6). The operator runs it as root on the fleet box,
# from a root-owned clone at /opt/ccrc-ci-src, never from a session:
#
#   install.sh --check [--fleet-user NAME] [--extra-path P]...   measures and prints; changes nothing on the box
#   install.sh --slots K [--fleet-user NAME] [--extra-path P]... installs, refusing at the first refusal
#   install.sh --stop                                            stops and disables every pool unit (the way back)
#
# The fleet user defaults to the user who ran sudo. --extra-path names a fleet directory outside that user's home (a
# projects root, say), measured like the home.
#
# FAIL CLOSED. Every fact the pool rests on is measured, and preflight.mjs decides; one refusal stops the install
# before anything is enabled. The rule above all: neither pool user may read or search the fleet user's home, any
# entry in it, the fleet's state directories, or /etc/ccrc-ci, measured as each user with `runuser -u <user> -- test`.
#
# What it installs: two system users with no login shell (ccrc-ci runs the containers, ccrc-ci-ctl mints the
# runners) and ccrc-ci's subordinate id range; /opt/ccrc-ci (the scripts and a pinned Node for the controller, root's);
# /var/lib/ccrc-ci (ccrc-ci's home: podman's storage and the per-job directories); /etc/ccrc-ci (root's, 0700: the
# egress rule, the slot count, and later the App key and pool.env the operator places); the slice, the units and the
# timers; the egress rule; the runner image. It never touches a session, tmux, a claude-session unit, ~/.cc-sessions
# or ~/.cc-limits, and it reads no secret.
set -euo pipefail
umask 022

readonly EXPECTED_SRC=/opt/ccrc-ci-src
readonly OPT=/opt/ccrc-ci
readonly ETC=/etc/ccrc-ci
readonly STATE=/var/lib/ccrc-ci
readonly UNIT_DIR=/etc/systemd/system
# shellcheck disable=SC2034  # read by lib.sh's pool_measure
readonly POOL_USERS=(ccrc-ci ccrc-ci-ctl)
readonly IMAGE=localhost/ccrc-ci-runner:current

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SRC="$(cd "$HERE/../../.." && pwd -P)"
readonly HERE SRC
# shellcheck source=.github/ci/runner/lib.sh
. "$HERE/lib.sh"

die() { echo "ccrc-ci install: $*" >&2; exit 1; }
say() { echo "ccrc-ci install: $*"; }

mode='' slots='' fleet_user='' extra_paths=()
while [ $# -gt 0 ]; do
  case "$1" in
    --check) mode=check ;;
    --stop) mode=stop ;;
    --slots) [ $# -ge 2 ] || die "--slots needs a number"; mode=install; slots="$2"; shift ;;
    --fleet-user) [ $# -ge 2 ] || die "--fleet-user needs a name"; fleet_user="$2"; shift ;;
    --extra-path) [ $# -ge 2 ] || die "--extra-path needs a path"; extra_paths+=("$2"); shift ;;
    *) die "unknown argument '$1' (--check | --slots K | --stop, with --fleet-user NAME and --extra-path P)" ;;
  esac
  shift
done
[ -n "$mode" ] || die "say --check, --slots K or --stop"
[ "$(id -u)" = 0 ] || die "run as root (sudo)"
if [ "$mode" = install ] && ! [[ "$slots" =~ ^[1-9][0-9]?$ ]]; then die "--slots must be a number from 1 to 12"; fi

# ── the way back ───────────────────────────────────────────────────────────────────────────────────────────────────
cmd_stop() {
  local units=(ccrc-ci-ctl.service ccrc-ci-image.timer ccrc-ci-doctor.timer)
  local u
  for u in "$UNIT_DIR"/multi-user.target.wants/ccrc-ci-slot@*.service; do
    [ -e "$u" ] && units+=("$(basename "$u")")
  done
  while read -r u _; do [ -n "$u" ] && units+=("$u"); done < <(systemctl list-units --all --plain --no-legend 'ccrc-ci-slot@*' || true)
  systemctl disable --now "${units[@]}" || true
  systemctl disable --now ccrc-ci-nft.service || true
  say "stopped: the controller, every slot, the timers and the egress rule. Nothing is deleted; --slots K starts it again."
}
if [ "$mode" = stop ]; then cmd_stop; exit 0; fi

# ── what this runs from ────────────────────────────────────────────────────────────────────────────────────────────
[ "$SRC" = "$EXPECTED_SRC" ] || die "run this from the root-owned clone at $EXPECTED_SRC, not $SRC"
fleet_user="${fleet_user:-${SUDO_USER-}}"
[ -n "$fleet_user" ] || die "no fleet user: run through sudo as the fleet user, or say --fleet-user NAME"
[ "$fleet_user" != root ] || die "the fleet user cannot be root"
fleet_home="$(getent passwd "$fleet_user" | cut -d: -f6)"
[ -n "$fleet_home" ] && [ -d "$fleet_home" ] || die "the fleet user '$fleet_user' has no home directory"
for p in "${extra_paths[@]}"; do [[ "$p" == /* ]] || die "--extra-path must be absolute: $p"; done

# ── Node: the controller's and the decider's own, pinned, never the fleet user's ───────────────────────────────────
NODE=''
node_tmp=''
node_pinned() {
  local v
  v="$(pool_pin NODE_LTS_VERSION "$HERE/pins.env")"
  [ -x "$OPT/node/bin/node" ] && [ "$("$OPT/node/bin/node" --version)" = "v$v" ]
}
# A pinned Node in a temporary directory (removed at exit), for --check and for a first install.
node_to_tmp() {
  local v sum
  v="$(pool_pin NODE_LTS_VERSION "$HERE/pins.env")"
  sum="$(pool_pin NODE_LTS_SHA256 "$HERE/pins.env")"
  node_tmp="$(mktemp -d)"
  curl -fsSLo "$node_tmp/node.tar.xz" "https://nodejs.org/dist/v$v/node-v$v-linux-x64.tar.xz"
  echo "$sum  $node_tmp/node.tar.xz" | sha256sum -c - >/dev/null || die "the Node download does not match its pin"
  tar -xJf "$node_tmp/node.tar.xz" -C "$node_tmp" --no-same-owner
  NODE="$node_tmp/node-v$v-linux-x64/bin/node"
}
cleanup_tmp() { if [ -n "$node_tmp" ]; then rm -rf -- "$node_tmp"; fi; }
trap cleanup_tmp EXIT
if node_pinned; then NODE="$OPT/node/bin/node"; else node_to_tmp; fi

# decide PHASE [EXTRA_LINES]: measure, ask preflight.mjs, print both; non-zero on any refusal.
decide() {
  local phase="$1" extra="${2-}" lines
  lines="$(pool_measure; if [ -n "$extra" ]; then printf '%s\n' "$extra"; fi)"
  printf '%s\n' "$lines" | sed 's/^/  measured: /'
  printf '%s\n' "$lines" | "$NODE" "$HERE/preflight.mjs" decide "$phase"
}

cmd_check() {
  local rc=0
  decide check || rc=$?
  read -r cores ram <<< "$(nproc) $(awk '/^MemTotal:/ { print int($2 / 1048576) }' /proc/meminfo)"
  "$NODE" "$HERE/preflight.mjs" limits "$cores" "$ram" | sed 's/^/  /' || true
  if [ "$rc" = 0 ]; then say "check passed; nothing was changed"; else say "check refused; nothing was changed"; fi
  return "$rc"
}
if [ "$mode" = check ]; then cmd_check; exit $?; fi

# ── installing ─────────────────────────────────────────────────────────────────────────────────────────────────────
decide check || die "refused before any change (above); nothing was changed"
read -r cores ram <<< "$(nproc) $(awk '/^MemTotal:/ { print int($2 / 1048576) }' /proc/meminfo)"
limits="$("$NODE" "$HERE/preflight.mjs" limits "$cores" "$ram")" || die "the box is too small for one slot"
k_max="$(sed -n 's/^K_MAX=//p' <<< "$limits")"
cpu_quota="$(sed -n 's/^CPU_QUOTA=//p' <<< "$limits")"
[ "$slots" -le "$k_max" ] || die "--slots $slots is more than this box takes ($k_max)"

say "creating the pool users"
if ! getent passwd ccrc-ci >/dev/null; then
  useradd --system --user-group --home-dir "$STATE" --create-home --shell /usr/sbin/nologin ccrc-ci
fi
if ! getent passwd ccrc-ci-ctl >/dev/null; then
  useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin ccrc-ci-ctl
fi
for f in /etc/subuid /etc/subgid; do touch "$f"; done
if [ "$(awk -F: '$1 == "ccrc-ci" { n += $3 } END { print n + 0 }' /etc/subuid)" -lt 65536 ] \
  || [ "$(awk -F: '$1 == "ccrc-ci" { n += $3 } END { print n + 0 }' /etc/subgid)" -lt 65536 ]; then
  start="$(awk -F: '{ e = $2 + $3; if (e > m) m = e } END { print (m > 100000 ? m : 100000) }' /etc/subuid /etc/subgid)"
  usermod --add-subuids "$start-$((start + 65535))" --add-subgids "$start-$((start + 65535))" ccrc-ci
fi
chown ccrc-ci:ccrc-ci "$STATE"
chmod 0700 "$STATE"

decide install \
  || die "refused after creating the users (above); nothing is enabled. Fix it and re-run, or remove them: userdel ccrc-ci; userdel ccrc-ci-ctl"

say "installing $OPT"
install -d -o root -g root -m 0755 "$OPT"
if ! node_pinned; then
  rm -rf -- "$OPT/node"
  cp -a "$(dirname "$(dirname "$NODE")")" "$OPT/node"
  chown -R root:root "$OPT/node"
fi
NODE="$OPT/node/bin/node"
for f in pool-policy.mjs pool-ctl.mjs preflight.mjs lib.sh pins.env; do install -o root -g root -m 0644 "$HERE/$f" "$OPT/$f"; done
for f in slot.sh doctor.sh build-image.sh refresh-src.sh install.sh; do install -o root -g root -m 0755 "$HERE/$f" "$OPT/$f"; done
install -d -o ccrc-ci -g ccrc-ci -m 0700 "$STATE/jobs"
install -d -o root -g root -m 0700 "$ETC"
printf 'CI_POOL_SLOTS=%s\n' "$slots" > "$ETC/slots.env"
{ printf 'FLEET_USER=%s\n' "$fleet_user"; for p in "${extra_paths[@]}"; do printf 'EXTRA_PATH=%s\n' "$p"; done; } > "$ETC/fleet.env"
chmod 0600 "$ETC/slots.env" "$ETC/fleet.env"

say "slot directories"
{
  echo 'd /run/ccrc-ci 0755 root root -'
  for ((n = 1; n <= slots; n++)); do echo "d /run/ccrc-ci/slot-$n 2770 ccrc-ci-ctl ccrc-ci -"; done
} > /etc/tmpfiles.d/ccrc-ci.conf
systemd-tmpfiles --create /etc/tmpfiles.d/ccrc-ci.conf

say "the egress rule"
nft -c -f "$HERE/nftables.conf" || die "the egress rule does not load (nft -c); nothing is enabled"
install -o root -g root -m 0644 "$HERE/nftables.conf" "$OPT/nftables.conf"

say "units"
sed "s|@CPU_QUOTA@|$cpu_quota|" "$HERE/systemd/ccrc-ci.slice" > "$UNIT_DIR/ccrc-ci.slice"
for f in ccrc-ci-nft.service ccrc-ci-ctl.service ccrc-ci-slot@.service ccrc-ci-image.service ccrc-ci-image.timer \
  ccrc-ci-doctor.service ccrc-ci-doctor.timer; do
  install -o root -g root -m 0644 "$HERE/systemd/$f" "$UNIT_DIR/$f"
done
systemctl daemon-reload
systemctl enable --now ccrc-ci-nft.service

say "building the runner image (several minutes)"
systemd-run --wait --pipe --collect --quiet --uid=ccrc-ci --gid=ccrc-ci --slice=ccrc-ci.slice \
  -p RuntimeDirectory=ccrc-ci-build -p ProtectHome=yes -E XDG_RUNTIME_DIR=/run/ccrc-ci-build \
  "$OPT/build-image.sh" || die "the image did not build; nothing but the egress rule is enabled (--stop removes it)"

say "starting one container with the slot's isolation flags"
smoke=failed
if out="$(systemd-run --wait --pipe --collect --quiet --uid=ccrc-ci --gid=ccrc-ci --slice=ccrc-ci.slice \
  -p RuntimeDirectory=ccrc-ci-smoke -p ProtectHome=yes -p Delegate=yes -E XDG_RUNTIME_DIR=/run/ccrc-ci-smoke \
  podman --cgroup-manager=cgroupfs --events-backend=file run --rm --pull=never --init --user runner --cap-drop=ALL \
  --security-opt=no-new-privileges --read-only --cpus=2 --memory=8g --memory-swap=8g --pids-limit=4096 \
  --cgroups=split --network=pasta:--no-map-gw --entrypoint /usr/bin/id "$IMAGE" -u)" && [ "$out" = 1000 ]; then
  smoke=ok
fi
decide install "smoke $smoke" || die "refused after the image build (above); only the egress rule is enabled (--stop removes it)"

say "enabling $slots slot(s), the controller and the timers"
for u in "$UNIT_DIR"/multi-user.target.wants/ccrc-ci-slot@*.service; do
  [ -e "$u" ] || continue
  n="$(basename "$u" .service)"; n="${n#ccrc-ci-slot@}"
  if [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -gt "$slots" ]; then systemctl disable --now "ccrc-ci-slot@$n.service"; fi
done
for ((n = 1; n <= slots; n++)); do systemctl enable --now "ccrc-ci-slot@$n.service"; done
systemctl enable ccrc-ci-ctl.service
systemctl enable --now ccrc-ci-image.timer ccrc-ci-doctor.timer
systemctl restart ccrc-ci-ctl.service || true

say "installed. The controller starts once the App key and pool.env are in $ETC (the plan's step O3):"
say "  sudo install -o root -g root -m 0400 /dev/stdin $ETC/app.pem      # paste the .pem, then Ctrl-D"
say "  sudo install -o root -g root -m 0600 /dev/stdin $ETC/pool.env     # the five CI_POOL_* lines and CI_POOL_REPO_ID"
say "  sudo systemctl restart ccrc-ci-ctl.service"
say "Stop everything: sudo bash $OPT/install.sh --stop"
