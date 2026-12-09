#!/usr/bin/env bash
# graphify-engine-build.sh <venv> <pin> <marker> <log> <spec> -- the background job that builds the code map's engine.
#
# Started by `_inst_graphify_bg` (ccd/lib/ccrc-graphify-engine.sh, which owns the marker and the four states) from the PLACED
# tree's physical path, as a transient user unit or a detached child. Never run by hand against a live box.
#
# It builds the venv at its FINAL path (a venv records its own path, so it is never built elsewhere and moved), installs
# <spec> (the pip spec of <pin>, which ccd/ccrc alone spells) with whatever index pip is configured with, checks `graphify --version` answers the pin, stamps
# ~/.ccrc/graphify.pin (tmp + mv), runs the installed skill installer when there is one (it assembles the graphify skill
# from the venv's package into each home), and removes <marker> LAST. Any failure: one line naming it in <log>, exit 1, the
# marker LEFT, so the next install sees a dead build and starts again.
set -u
venv="${1:?venv}" pin="${2:?pin}" marker="${3:?marker}" log="${4:?log}" spec="${5:?spec}"
exec >>"$log" 2>&1
fail() { echo "graphify-engine-build: $(date -u +%FT%TZ) FAILED: $1"; exit 1; }

# A detached child is named in the marker after it forks: wait (at most 10 s) until the marker names this job.
i=0
while [ "$i" -lt 50 ]; do
  if [ -f "$marker" ] && { grep -q '^unit=' "$marker" || grep -qx "pid=$$" "$marker"; }; then break; fi
  sleep 0.2; i=$((i + 1))
done
# The values file a unit's EnvironmentFile= named (the marker's env= line): systemd read it before this script started, so
# it goes now, before any step can fail. The detached arm's marker names none.
envf="$(sed -n 's/^env=//p' "$marker" 2>/dev/null | head -n 1)"
[ -z "$envf" ] || rm -f -- "$envf"

echo "graphify-engine-build: $(date -u +%FT%TZ) building $spec in $venv"
if [ ! -x "$venv/bin/python" ]; then
  python3 -m venv "$venv" \
    || fail "python3 -m venv failed for $venv — install python3-venv (apt: python3-venv) and re-run ccrc install"
fi
"$venv/bin/python" -m pip install --quiet "$spec" \
  || fail "pip install $spec failed in $venv — the package index is unreachable or has no such version"
got="$("$venv/bin/graphify" --version 2>/dev/null | awk '{print $2}')"
[ "$got" = "$pin" ] || fail "graphify --version reports '${got:-nothing}' but the pin is $pin — the venv at $venv did not converge"
tmp="$HOME/.ccrc/graphify.pin.tmp.$$"
printf '%s\n' "$pin" > "$tmp" || fail "cannot write $tmp"
mv -f -- "$tmp" "$HOME/.ccrc/graphify.pin" || fail "cannot place $HOME/.ccrc/graphify.pin"
if [ -f "$HOME/.cc-sessions/install-graphify-skill.sh" ]; then
  bash "$HOME/.cc-sessions/install-graphify-skill.sh" \
    || fail "install-graphify-skill.sh refused — read its lines above"
fi
rm -f -- "$marker"
echo "graphify-engine-build: $(date -u +%FT%TZ) engine $spec ready in $venv"
