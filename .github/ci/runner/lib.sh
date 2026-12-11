#!/usr/bin/env bash
# Shared by install.sh, build-image.sh and doctor.sh (sourced, never run). Two readers, each strict: a value that does
# not match its shape is an error, never a default.

# pool_pin KEY FILE: the value of KEY in pins.env. Refuses a missing key, a duplicate, or a value outside
# [A-Za-z0-9._:/@-].
pool_pin() {
  local key="$1" file="$2" hits
  [[ "$key" =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "pool_pin: bad key '$key'" >&2; return 1; }
  hits="$(grep -E "^${key}=" "$file" || true)"
  if [ -z "$hits" ] || [ "$(printf '%s\n' "$hits" | wc -l | tr -d ' ')" != 1 ]; then
    echo "pool_pin: $key must appear exactly once in $file" >&2
    return 1
  fi
  local value="${hits#"${key}"=}"
  [[ "$value" =~ ^[A-Za-z0-9._:/@-]+$ ]] || { echo "pool_pin: $key has a malformed value" >&2; return 1; }
  printf '%s\n' "$value"
}

# pool_apt_packages ACTION_YML: the apt packages the server-deps action installs, read from its one install line, so
# the image holds what a hosted job would install and the list is never copied by hand.
pool_apt_packages() {
  local file="$1" lines
  lines="$(grep -oE "apt-get install -y [a-z0-9][a-z0-9 +.-]*'" "$file" || true)"
  if [ -z "$lines" ] || [ "$(printf '%s\n' "$lines" | wc -l | tr -d ' ')" != 1 ]; then
    echo "pool_apt_packages: expected exactly one apt-get install line in $file" >&2
    return 1
  fi
  lines="${lines#apt-get install -y }"
  printf '%s\n' "${lines%\'}"
}

# ── measuring (install.sh and doctor.sh) ───────────────────────────────────────────────────────────────────────────
# pool_measure prints one measurement per line (preflight.mjs#parseMeasurements) and changes nothing. It reads the
# caller's globals: fleet_user, fleet_home, extra_paths, slots (empty outside an install), SRC, ETC and POOL_USERS.
# shellcheck disable=SC2154  # fleet_user, fleet_home, extra_paths: set by the sourcing script
pool_fleet_paths() {
  printf '%s\n' "$fleet_home" "$fleet_home/.ccrc" "$fleet_home/.cc-sessions" "$fleet_home/.cc-secrets" \
    "$fleet_home/.cc-limits" "${extra_paths[@]}" "$ETC" "$ETC/app.pem"
  # Every entry of the home (each account's home is one), whatever the roster says.
  find "$fleet_home" -mindepth 1 -maxdepth 1 -print 2>/dev/null || true
}
# shellcheck disable=SC2154  # fleet_user, fleet_home, extra_paths: set by the sourcing script
pool_measure_access() {
  local u p r x
  for u in "${POOL_USERS[@]}"; do
    getent passwd "$u" >/dev/null || continue
    while IFS= read -r p; do
      [ -e "$p" ] || continue
      if [[ "$p" =~ [[:space:]] ]]; then echo "# not measured (a space in the name): $p"; continue; fi
      r=0; x=0
      runuser -u "$u" -- test -r "$p" && r=1
      if [ -d "$p" ]; then runuser -u "$u" -- test -x "$p" && x=1; fi
      echo "readable $u $p r=$r x=$x"
    done < <(pool_fleet_paths | sort -u)
  done
}
pool_measure_users() {
  local u
  for u in "${POOL_USERS[@]}"; do
    if getent passwd "$u" >/dev/null; then
      echo "user $u present uid=$(id -u "$u") shell=$(getent passwd "$u" | cut -d: -f7) groups=$(id -Gn "$u" | tr ' ' ,)"
      echo "subuid $u $(awk -F: -v u="$u" '$1 == u { n += $3 } END { print n + 0 }' /etc/subuid 2>/dev/null || echo 0)"
      echo "subgid $u $(awk -F: -v u="$u" '$1 == u { n += $3 } END { print n + 0 }' /etc/subgid 2>/dev/null || echo 0)"
    else
      echo "user $u absent"
    fi
  done
}
# shellcheck disable=SC2154  # fleet_user, fleet_home, extra_paths: set by the sourcing script
pool_measure() {
  local t v
  echo "os $(uname -s | tr '[:upper:]' '[:lower:]')"
  echo "systemd $(systemctl --version | awk 'NR == 1 { print $2 }')"
  echo "cgroup $(stat -fc %T /sys/fs/cgroup)"
  echo "controllers $(cat /sys/fs/cgroup/cgroup.controllers 2>/dev/null || true)"
  if command -v podman >/dev/null; then echo "podman $(podman --version | awk '{ print $3 }')"; else echo "podman absent"; fi
  for t in pasta nft newuidmap newgidmap; do
    if command -v "$t" >/dev/null; then echo "tool $t present"; else echo "tool $t absent"; fi
  done
  if v="$(sysctl -n kernel.unprivileged_userns_clone 2>/dev/null)"; then echo "userns_clone $v"; fi
  echo "resolver $(awk '/^nameserver[[:space:]]/ { print $2; exit }' /etc/resolv.conf 2>/dev/null)"
  echo "cores $(nproc)"
  echo "ram_gb $(awk '/^MemTotal:/ { print int($2 / 1048576) }' /proc/meminfo)"
  if [ -n "$slots" ]; then echo "slots $slots"; fi
  echo "fleet_user $fleet_user uid=$(id -u "$fleet_user") home=$fleet_home"
  echo "fleet_groups $(id -Gn "$fleet_user")"
  echo "home_mode $fleet_home $(stat -c %a "$fleet_home")"
  pool_measure_users
  pool_measure_access
  echo "src $SRC uid=$(stat -c %u "$SRC") mode=$(stat -c %a "$SRC")"
  if [ -e "$ETC/app.pem" ] || [ -L "$ETC/app.pem" ]; then
    echo "key $ETC/app.pem uid=$(stat -c %u "$ETC/app.pem") mode=$(stat -c %a "$ETC/app.pem") type=$(stat -c %F "$ETC/app.pem" | tr ' ' -  | sed 's/^regular-file$/file/')"
  else
    echo "key $ETC/app.pem absent"
  fi
}
