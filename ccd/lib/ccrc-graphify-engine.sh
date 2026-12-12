# ccrc-graphify-engine.sh -- the code map's engine venv, built in the background instead of on the install path.
#
# SOURCED by ccd/ccrc (beside lib/private-node.sh), never run. Functions only: no top-level side effect. Bash 3.2 subset.
#
# ONE OWNER: this file decides whether the engine is ready, building, dead or to be started, and it starts the job. The
# job's own work (venv, pip, version check, pin, skill installer) is ccd/graphify-engine-build.sh, which nothing else runs.
#
# WHY A JOB. `python3 -m venv` plus `pip install graphifyy` is the one slow, network-bound step of an install: minutes on a
# cold box, and it died the whole install on a refused index. A venv records its own path in pyvenv.cfg and in every bin/
# script's shebang, so it is built at its FINAL path, never elsewhere and moved.
#
# THE MARKER, `~/.ccrc/graphify-venv.building`, is written BEFORE the job starts and removed by the job as its LAST act. It
# holds `unit=<transient unit>` (Linux, systemd-run --user) or `pid=<n>` (macOS, and a Linux box with no user manager), and
# `log=<path>`, and for a unit `env=<path>`, its 0600 values file (`_ge_job_env`), which the job removes. So four states
# are told apart, and none is folded into another:
#   ready    the engine answers the pin and no marker stands                           -> nothing to do
#   building the marker stands and its job is alive (unit active/activating, or pid)   -> nothing to do
#   dead     the marker stands and its job is gone (the build failed, or its box died) -> remove the venv and the marker, start
#   start    no venv, or a venv whose engine is not the pin                            -> write the marker, start the job
# A pin bump is a `start` over the old venv: the job pip-installs the new pin in place, and the old pin stamp is removed
# first, so ccd-graph-sweep (which refuses a pass with no pin) never runs a new package under an old stamp.

# _ge_field <marker> <key>: the value of the first `<key>=` line of the marker, nothing when there is none.
_ge_field() {
  sed -n "s/^$2=//p" "$1" 2>/dev/null | head -n 1
}

# _ge_engine_ok <venv> <pin>: rc 0 iff the venv's own graphify answers --version with exactly the pin (second word).
_ge_engine_ok() {
  local got
  got="$("$1/bin/graphify" --version 2>/dev/null | awk '{print $2}')"
  [ "$got" = "$2" ]
}

# _ge_job_alive <marker>: rc 0 iff the job the marker names is running. A marker naming neither, or a unit the manager does
# not report active/activating, or a pid that is gone, is a dead job.
_ge_job_alive() {
  local unit pid st
  unit="$(_ge_field "$1" unit)"; pid="$(_ge_field "$1" pid)"
  if [ -n "$unit" ]; then
    : "${XDG_RUNTIME_DIR:=/run/user/$UID}"; export XDG_RUNTIME_DIR
    st="$(systemctl --user is-active "$unit" 2>/dev/null)"
    [ "$st" = active ] || [ "$st" = activating ]
  elif [ -n "$pid" ]; then
    # A pid alone can be reused by an unrelated process after a restart: it must also be the build script.
    kill -0 "$pid" 2>/dev/null && [[ "$(ps -ww -o args= -p "$pid" 2>/dev/null)" == *graphify-engine-build.sh* ]]
  else
    return 1
  fi
}

# _ge_ready <venv> <pin> <marker>: rc 0 iff the engine is built and answers the pin (no marker stands).
_ge_ready() {
  [ ! -e "$3" ] && _ge_engine_ok "$1" "$2"
}

# _ge_building <marker>: rc 0 iff a build job stands and is alive.
_ge_building() {
  [ -e "$1" ] && _ge_job_alive "$1"
}

# _ge_job_env: prints one `NAME='value'` line per SET variable of the network environment pip needs (proxy, index, CA), in
# systemd's EnvironmentFile= syntax. The one list; never the whole environment. The unit reads the lines from a 0600 file
# (`-p EnvironmentFile=`: a transient unit takes it since systemd 228, and a backslash inside quotes reads literally since 241,
# so every byte reads back from 241 on; the install's floor, Ubuntu 22.04, ships 249), so no value (a proxy password) sits in
# any process's argv, and no `--setenv=NAME` is needed, which systemd before 250 refuses. Single quotes keep every byte (`%`,
# `#`, `"`, `\`, a space); a `'` closes the quote and rides in double quotes ('"'"'), which systemd joins as a shell would. The
# detached nohup arm inherits the caller's environment already, so only the transient unit needs this.
# RESIDUAL: a value that is not valid UTF-8 is written unchanged, and systemd refuses an EnvironmentFile holding one
# (`check_utf8ness_and_warn`, src/basic/env-file.c, v249). The manager loads the file before it forks, so the start job
# fails; `systemd-run` (run without `--no-block`) waits for it and exits non-zero, and `_ge_start` removes the marker and the
# values file and returns 1, so every install reports the engine build as not started. A box whose proxy or CA variable holds
# non-UTF-8 bytes never builds the engine through the unit. That check also logs the value in the manager's journal at error
# level, the valid bytes in clear (only the invalid ones escaped), so such a value reaches a log there.
# Read from systemd's source, not run against a real manager (review 5659, F1 and F3).
_ge_job_env() {
  local n v sq="'" q="'\"'\"'"
  for n in http_proxy https_proxy no_proxy all_proxy HTTP_PROXY HTTPS_PROXY NO_PROXY ALL_PROXY REQUESTS_CA_BUNDLE SSL_CERT_FILE \
    SSL_CERT_DIR CURL_CA_BUNDLE $(compgen -e | grep '^PIP_'); do  # rc 0 whether or not a name is set
    [ -n "${!n+x}" ] || continue
    v="${!n}"; printf "%s='%s'\n" "$n" "${v//$sq/$q}" || return 1
  done
}

# _ge_start <venv> <pin> <marker> <log> <script> <spec>: write the marker, start the job. rc 1 (marker removed) when it cannot
# start. <spec> is the pip spec, which ccd/ccrc alone spells (its one home, pinned by the vocabularies census).
# Not `_svc_run_supervised`: a one-shot job, an inherited environment and a quoted values file are each "legitimately
# different" from that function's restarting, `env -i`, plain-envfile contract (D-9473's amendment, wave 6 plan).
_ge_start() {
  local venv="$1" pin="$2" marker="$3" log="$4" script="$5" spec="$6" unit pid envf="$HOME/.ccrc/graphify-venv.env"
  unit="ccrc-graphify-engine-$(date -u +%Y%m%dT%H%M%SZ)"
  rm -f -- "$HOME/.ccrc/graphify.pin" "$envf"   # a values file a dead start left goes too
  if [ "${CCD_OS:-}" != darwin ] && _svc_have_user_manager; then
    # The values file is created 0600, named in the marker so the job removes it once systemd has read it, and removed here
    # when its own write fails, or when the unit or its marker does not start. With `set -C` the `>` refuses a regular file
    # standing at the path (the line above removed one, so a file there now was made by someone else; the write fails, and
    # the failure arm below removes that file and the start returns 1), and a missing file is created exclusively, so the
    # umask's 0600 is its mode from creation; noclobber does not refuse a FIFO or a device standing there. `set +x` first: a
    # trace (`bash -x` of an install) never shows a value.
    # RESIDUAL: `~/.ccrc` follows the caller's umask. No one install step owns its mode (many make it with a plain `mkdir
    # -p`), so setting it here would be a second writer of that fact. A file this write created is 0600, which keeps its
    # bytes from other users. Under a umask that leaves `~/.ccrc` group- or world-writable, another user can plant a FIFO,
    # or a symlink to one, between the `rm` above and the write: noclobber does not refuse it, so the values go to that
    # user's reader (and a FIFO with no reader hangs the install). The same exposure every file in that directory has
    # (review 5659, F2 and F5).
    ( set +x; umask 077; set -C; _ge_job_env > "$envf" ) || { rm -f -- "$envf"; return 1; }
    printf 'unit=%s\nlog=%s\nenv=%s\n' "$unit" "$log" "$envf" > "$marker.tmp" && mv -f -- "$marker.tmp" "$marker" \
      || { rm -f -- "$envf"; return 1; }
    systemctl --user reset-failed "$unit" >/dev/null 2>&1
    systemd-run --user --unit "$unit" --collect --quiet "--setenv=PATH=$PATH" -p "EnvironmentFile=$envf" bash "$script" "$venv" "$pin" "$marker" "$log" "$spec" \
      || { rm -f -- "$marker" "$envf"; return 1; }
    return 0
  fi
  # No user manager (macOS, a container): a detached child; the job waits until the marker names its pid.
  command -v bash >/dev/null 2>&1 || return 1
  nohup bash "$script" "$venv" "$pin" "$marker" "$log" "$spec" >/dev/null 2>&1 </dev/null &
  pid=$!
  disown "$pid" 2>/dev/null
  printf 'pid=%s\nlog=%s\n' "$pid" "$log" > "$marker.tmp" && mv -f -- "$marker.tmp" "$marker" || return 1
}

# _inst_graphify_bg <venv> <pin> <script-dir> <spec>: the venv half of `_inst_graphify_engine`. Decides one of the four states above,
# says which on one line, and never dies for a build's sake. A missing python3 is still refused up front, by name: the
# install must not start a job that cannot run.
_inst_graphify_bg() {
  local venv="$1" pin="$2" spec="$4" marker="$HOME/.ccrc/graphify-venv.building" log="$HOME/.ccrc/graphify-venv.log" script who
  if _ge_ready "$venv" "$pin" "$marker"; then
    printf '%s\n' "$pin" > "$HOME/.ccrc/graphify.pin"
    echo "install: graphify: engine $spec in \$HOME/.ccrc/graphify-venv (pin stamped)"
    return 0
  fi
  if [ -e "$marker" ]; then
    if _ge_job_alive "$marker"; then
      who="$(_ge_field "$marker" unit)"; [ -n "$who" ] || who="pid $(_ge_field "$marker" pid)"
      echo "install: graphify: the engine is building in the background ($who, log $(_ge_field "$marker" log))"
      return 0
    fi
    echo "install: graphify: the engine build's job is gone (marker left, log $log) — removing $venv and starting again"
    rm -rf -- "$venv"; rm -f -- "$marker"
  fi
  command -v python3 >/dev/null 2>&1 \
    || _ccrc_die "python3 not found — the code map's engine needs it (apt: python3 python3-venv); install it and re-run; nothing else was changed"
  script="$(cd "$3" && pwd -P)/graphify-engine-build.sh"
  if _ge_start "$venv" "$pin" "$marker" "$log" "$script" "$spec"; then
    who="$(_ge_field "$marker" unit)"; [ -n "$who" ] || who="pid $(_ge_field "$marker" pid)"
    echo "install: graphify: the engine build started in the background ($who, log $log); the code map waits for it"
  else
    echo "install: graphify: could not start the engine build (script $script) — re-run install; the code map stays off until it builds" >&2
    INST_DEGRADED+=(graphify-engine)
  fi
}

# _ge_here_ready: _ge_ready for this box's venv, the shipped pin and the marker's one path (the steps after the engine ask it).
_ge_here_ready() {
  _ge_ready "$HOME/.ccrc/graphify-venv" "$GRAPHIFY_PIN" "$HOME/.ccrc/graphify-venv.building"
}

# _ge_kit_skip <skill-name>: rc 0 (and a line) iff the kit's graphify skill is to be left out of the ccrc package because the
# engine that places its source tree is not ready (building, or its start degraded the install); the next install adds it.
_ge_kit_skip() {
  [ "$1" = graphify ] && ! _ge_here_ready || return 1
  echo "install: kit: the graphify skill is left out of the ccrc package while the engine is not ready; the next install adds it"
}
