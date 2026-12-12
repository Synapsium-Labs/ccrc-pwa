#!/usr/bin/env bash
# boot-linux.sh <distro> <env-out>
#
# Boots the fresh Linux machine one install-proof leg installs onto (effortless install wave 11, call 5008).
# <distro> is ubuntu-24.04, debian-12 or fedora. Called by .github/workflows/install-e2e.yml's `linux` job
# on a hosted Ubuntu runner, never anywhere else: it builds and runs a privileged container and shapes its link with
# `tc`, so it must never run on a person's machine or a shared host.
#
# What it does, in order:
#   1. builds .github/e2e/Containerfile.<distro> as ccrc-e2e-<distro>, and makes an ed25519 key $RUNNER_TEMP/e2e-key;
#   2. runs the container `ccrc-e2e` (hostname e2e-box) with systemd as PID 1: --privileged, --cgroupns=host, the host's
#      cgroup tree and tmpfs on /run and /run/lock; asks `systemctl is-system-running` every 2 s, for up to 120 s,
#      until it says `running` or `degraded` (it passes no `--wait`: right after the container starts systemctl may answer
#      `offline` at once), and prints the image's PRETTY_NAME;
#   3. installs the public key as e2e-user's authorized_keys, reads the container's address and the bridge gateway, writes
#      $RUNNER_TEMP/e2e-ssh-config and waits up to 60 s for `ssh e2e-box true`;
#   4. CHECKS THE USER MANAGER: `systemctl --user show-environment` over ssh must exit 0 within 30 s. When it does not,
#      it prints `::error::no systemd user manager for e2e-user in the <distro> container: <the measured output>` and
#      exits 1. It is never worked around: a container without a user manager is not the machine the proof is about,
#      and what to do instead (a virtual machine) is the coordinator's ruling;
#   5. shapes the container's link to 50 Mbit/s: the host-side veth is the link whose ifindex is the container's
#      /sys/class/net/eth0/iflink, and `sudo tc qdisc replace dev <veth> root tbf rate 50mbit burst 256kb latency 400ms`;
#   6. writes <env-out>: E2E_SSH_CONFIG=, E2E_SSH_HOST=e2e-box, E2E_HOST_ADDR= (the bridge gateway, where the release
#      server is reached), E2E_VETH= and E2E_CONTAINER=ccrc-e2e.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

fail() {
  echo "::error::boot-linux.sh: $*"
  exit 1
}

[ "$#" -eq 2 ] || { echo "usage: boot-linux.sh <ubuntu-24.04|debian-12|fedora> <env-out>" >&2; exit 2; }
distro="$1"
envout="$2"
case "$distro" in
  ubuntu-24.04 | debian-12 | fedora) ;;
  *) echo "boot-linux.sh: unknown distro '$distro' (ubuntu-24.04, debian-12 or fedora)" >&2; exit 2 ;;
esac
[ -n "${RUNNER_TEMP:-}" ] || fail "RUNNER_TEMP is not set; this script runs on a CI runner only"

container=ccrc-e2e
host=e2e-box
image="ccrc-e2e-$distro"
key="$RUNNER_TEMP/e2e-key"
cfg="$RUNNER_TEMP/e2e-ssh-config"

docker build -t "$image" -f "$here/Containerfile.$distro" "$here"
[ -e "$key" ] || ssh-keygen -q -t ed25519 -N '' -C e2e -f "$key"

docker run -d --rm --name "$container" --hostname "$host" --privileged --cgroupns=host \
  -v /sys/fs/cgroup:/sys/fs/cgroup:rw --tmpfs /run --tmpfs /run/lock "$image" > /dev/null

# Asked again until the deadline: right after `docker run -d` systemctl may answer `offline` at once, before systemd is up.
deadline=$((SECONDS + 120))
state=""
while [ "$SECONDS" -lt "$deadline" ]; do
  state="$(timeout 20 docker exec "$container" systemctl is-system-running 2>&1 || true)"
  case "$state" in running | degraded) break ;; esac
  sleep 2
done
case "$state" in
  running | degraded) echo "boot-linux.sh: systemd is $state" ;;
  *) fail "systemd did not come up within 120 s in the $distro container (is-system-running said: $(printf '%s' "$state" | tr '\n' ' '))" ;;
esac
docker exec "$container" sh -c '. /etc/os-release && echo "boot-linux.sh: image is $PRETTY_NAME"'

docker exec -i "$container" sh -c 'mkdir -p /home/e2e-user/.ssh && chmod 0700 /home/e2e-user/.ssh && cat > /home/e2e-user/.ssh/authorized_keys && chmod 0600 /home/e2e-user/.ssh/authorized_keys && chown -R e2e-user: /home/e2e-user/.ssh' < "$key.pub"

# The networks list, not `.NetworkSettings.IPAddress`: Docker has deprecated that field and newer versions leave it out.
addr="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$container")"
gateway="$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')"
[ -n "$addr" ] || fail "the container has no address on the default bridge"
[ -n "$gateway" ] || fail "the default bridge has no gateway"

{
  echo "Host $host"
  echo "  HostName $addr"
  echo "  User e2e-user"
  echo "  IdentityFile $key"
  echo "  StrictHostKeyChecking no"
  echo "  UserKnownHostsFile /dev/null"
  echo "  LogLevel ERROR"
} > "$cfg"

deadline=$((SECONDS + 60))
ready=""
while [ "$SECONDS" -lt "$deadline" ]; do
  if ssh -F "$cfg" -o BatchMode=yes -o ConnectTimeout=3 "$host" true 2> /dev/null; then ready=yes; break; fi
  sleep 1
done
[ -n "$ready" ] || fail "ssh to the $distro container did not answer within 60 s"

managed=""
measured=""
deadline=$((SECONDS + 30))
while [ "$SECONDS" -lt "$deadline" ]; do
  if measured="$(timeout 10 ssh -F "$cfg" -o BatchMode=yes "$host" 'systemctl --user show-environment' 2>&1)"; then managed=yes; break; fi
  sleep 2
done
if [ -z "$managed" ]; then
  echo "::error::no systemd user manager for e2e-user in the $distro container: $(printf '%s' "$measured" | tr '\n' ' ')"
  exit 1
fi

iflink="$(docker exec "$container" cat /sys/class/net/eth0/iflink)"
veth=""
for dev in /sys/class/net/*; do
  if [ "$(cat "$dev/ifindex" 2> /dev/null || true)" = "$iflink" ]; then veth="$(basename "$dev")"; break; fi
done
[ -n "$veth" ] || fail "no host-side link has the container's peer index $iflink"
sudo tc qdisc replace dev "$veth" root tbf rate 50mbit burst 256kb latency 400ms
shaper="$(sudo tc qdisc show dev "$veth")"
case "$shaper" in *tbf*) ;; *) fail "the 50 Mbit/s shaper did not take on $veth (tc said: $(printf '%s' "$shaper" | tr '\n' ' '))" ;; esac
echo "boot-linux.sh: link $veth shaped to 50 Mbit/s"

{
  echo "E2E_SSH_CONFIG=$cfg"
  echo "E2E_SSH_HOST=$host"
  echo "E2E_HOST_ADDR=$gateway"
  echo "E2E_VETH=$veth"
  echo "E2E_CONTAINER=$container"
} > "$envout"
