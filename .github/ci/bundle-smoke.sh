#!/usr/bin/env bash
# bundle-smoke.sh <ccrc-<tag>-<platform>.tar.gz> — prove a per-platform bundle works on a machine that has
# Node and nothing else (effortless install, wave 4).
#
# WHY. A bundle ships server/node_modules and agent/node_modules built on the release machine, so the
# installing box never runs npm or a compiler. That promise is only true if the bundle's own modules load, spawn
# a pty, and boot the server and the agent with no help. This script runs the extracted tree with npm, npx, cc,
# gcc, c++, g++, clang, clang++ and make shadowed by stubs that log a call and fail: a bundle that quietly needs
# a rebuild (a fallback `node-gyp rebuild`, a postinstall) trips a stub and fails here, on the runner that built
# it, before the bundle is uploaded.
#
# PORTABLE on purpose: it runs on ubuntu-24.04, ubuntu-24.04-arm and macos-latest, so no `timeout`, no GNU-only
# flags. Every wait is a bounded poll.
#
# BOOT REQUIREMENTS, measured from the source (server/src/config.ts, server/src/index.ts, agent/src/index.ts):
#   server: in local fleet mode (the default) it needs the account roster ~/.ccrc/accounts.json, which an install
#     seeds from deploy/accounts.default.json (measured: without it the server refuses with RosterError), so this
#     script seeds the bundle's own. CCRC_PORT picks the port (default 7788),
#     CCRC_FLEET=local is the default, HOME holds ~/.ccrc (coord.db, mail token, build.json). An ABSENT mail
#     token file is tolerated, a PLACEHOLDER one refuses to boot, so this script seeds a random one the way a
#     real install does. Entry: server/dist/server/src/index.js. Health: GET /health.
#   agent: CCRC_AGENT_TOKEN is required. Without it the agent prints
#     "ccrc-agent: CCRC_AGENT_TOKEN is required" and exits 1. Entry: agent/dist/agent/src/index.js.
set -uo pipefail

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
  echo "usage: bundle-smoke.sh <ccrc-<tag>-<platform>.tar.gz>" >&2
  exit 2
fi
bundle="$1"

# Overridable only so the fixture test (server/test/bundle-smoke.test.ts) can reach the timeout arms in seconds;
# the workflows never set them, so the defaults rule on a runner.
HEALTH_WAIT_S="${BUNDLE_SMOKE_HEALTH_WAIT_S:-60}"
AGENT_WAIT_S="${BUNDLE_SMOKE_AGENT_WAIT_S:-30}"

scratch="$(mktemp -d "${TMPDIR:-/tmp}/bundle-smoke.XXXXXX")" || { echo "bundle-smoke: no scratch directory" >&2; exit 1; }
stubs="$scratch/stubs"
calls="$scratch/stub-calls.log"
tree="$scratch/tree"
server_pid=""
agent_pid=""

# The scratch directory is this script's own mktemp output, so removing it here is the one removal this file makes.
cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" > /dev/null 2>&1
  [ -n "$agent_pid" ] && kill "$agent_pid" > /dev/null 2>&1
  rm -rf "$scratch"
}
trap cleanup EXIT

fail() {
  echo "bundle-smoke: FAIL: $*" >&2
  for f in "$scratch/server.log" "$scratch/agent.log"; do
    if [ -f "$f" ]; then
      echo "--- $(basename "$f") (last 40 lines) ---" >&2
      tail -n 40 "$f" >&2
    fi
  done
  if [ -s "$calls" ]; then
    echo "--- stub calls ---" >&2
    cat "$calls" >&2
  fi
  exit 1
}

# --- 1. stubs ---------------------------------------------------------------------------------------------------
mkdir -p "$stubs" "$tree"
: > "$calls"
stub_names=(npm npx cc gcc c++ g++ clang clang++ make)
for n in "${stub_names[@]}"; do
  {
    echo '#!/bin/sh'
    echo "echo '$n' >> '$calls'"
    echo "echo 'bundle-smoke stub: $n must not run against a bundle' >&2"
    echo 'exit 127'
  } > "$stubs/$n"
  chmod +x "$stubs/$n"
done
export PATH="$stubs:$PATH"
for n in "${stub_names[@]}"; do
  [ "$(command -v "$n")" = "$stubs/$n" ] || fail "$n does not resolve to its stub ($(command -v "$n"))"
done
echo "bundle-smoke: stage 1 ok (stubs shadow ${stub_names[*]})"

# --- 2. extract and identify -----------------------------------------------------------------------------------
tar -xzf "$bundle" -C "$tree" || fail "tar -xzf $bundle"
[ -f "$tree/bundle.json" ] || fail "bundle.json is missing from the extracted tree"
name="$(basename "$bundle")"
base="${name%.tar.gz}"
last="${base##*-}"
rest="${base%-*}"
want_platform="${rest##*-}-$last"
got_platform="$(node -e 'process.stdout.write(String(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).platform))' "$tree/bundle.json")" \
  || fail "bundle.json does not parse"
[ "$got_platform" = "$want_platform" ] || fail "bundle.json says platform '$got_platform', the file name says '$want_platform'"
platform="$got_platform"
echo "bundle-smoke: stage 2 ok (bundle.json platform $platform)"

# --- 3. node-pty from each package, and a real spawn -----------------------------------------------------------
# node-pty is CommonJS, so `require` from `node -e` works even though the packages are ESM.
for pkg in server agent; do
  (cd "$tree/$pkg" && node -e 'require(require.resolve("node-pty", { paths: [process.cwd()] }))') \
    || fail "node-pty does not load from $pkg/"
done
# shellcheck disable=SC2016  # the JavaScript is literal
pty_js='
const pty = require(require.resolve("node-pty", { paths: [process.cwd()] }));
let out = "";
const p = pty.spawn("/bin/sh", ["-c", "echo ok"], { name: "xterm", cols: 80, rows: 24, cwd: process.cwd(), env: { PATH: process.env.PATH } });
p.onData((d) => { out += d; });
const t = setTimeout(() => { console.error("pty spawn timed out"); process.exit(1); }, 15000);
p.onExit(() => { clearTimeout(t); if (/ok/.test(out)) process.exit(0); console.error("pty output was: " + JSON.stringify(out)); process.exit(1); });
'
# Both packages spawn, not only the server: each has its own copy of node-pty, and on macOS its spawn-helper must be
# executable in each copy (the agent's can be missing the bit the server's postinstall sets).
for pkg in server agent; do
  (cd "$tree/$pkg" && node -e "$pty_js") || fail "$pkg's node-pty loads but cannot spawn a pty"
done
echo "bundle-smoke: stage 3 ok (node-pty loads from server and agent, a pty spawns)"

# --- 4. the server boots on a scratch HOME ---------------------------------------------------------------------
port="$(node -e 'const s = require("net").createServer(); s.listen(0, "127.0.0.1", () => { process.stdout.write(String(s.address().port)); s.close(); });')" \
  || fail "no free port"
srv_home="$scratch/home-server"
mkdir -p "$srv_home/.ccrc" "$scratch/tmp-server"
# A random token, never the committed placeholder, in the file the server reads (mode 0600 like a real install).
( umask 077 && node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex") + "\n")' > "$srv_home/.ccrc/mail.token" ) \
  || fail "cannot seed the mail token"
# The account roster the server refuses to boot without (RosterError), the one an install seeds: the bundle's own
# default, copied where the server reads it.
cp "$tree/deploy/accounts.default.json" "$srv_home/.ccrc/accounts.json" || fail "cannot seed the account roster from the bundle's deploy/accounts.default.json"
# env -i: no CCRC_* variable (and nothing else) from the caller reaches the server. TMUX_TMPDIR points at the
# scratch directory too, so a bundle that reached for tmux would find no socket of the machine's own.
(
  cd "$tree/server" || exit 1
  exec env -i PATH="$PATH" HOME="$srv_home" TMPDIR="$scratch/tmp-server" TMUX_TMPDIR="$scratch/tmp-server" \
    CCRC_FLEET=local CCRC_PORT="$port" \
    node dist/server/src/index.js
) > "$scratch/server.log" 2>&1 &
server_pid=$!
healthy=""
for _ in $(seq 1 "$HEALTH_WAIT_S"); do
  kill -0 "$server_pid" > /dev/null 2>&1 || fail "the server exited before /health answered"
  code="$(curl -s -o /dev/null --max-time 2 -w '%{http_code}' "http://127.0.0.1:$port/health" || true)"
  if [ "$code" = "200" ]; then healthy=1; break; fi
  sleep 1
done
[ -n "$healthy" ] || fail "/health did not answer 200 within ${HEALTH_WAIT_S}s"
kill "$server_pid" > /dev/null 2>&1
wait "$server_pid" > /dev/null 2>&1
server_pid=""
echo "bundle-smoke: stage 4 ok (server answered /health on port $port)"

# --- 5. the agent refuses its missing config by name -----------------------------------------------------------
agt_home="$scratch/home-agent"
mkdir -p "$agt_home" "$scratch/tmp-agent"
(
  cd "$tree/agent" || exit 1
  exec env -i PATH="$PATH" HOME="$agt_home" TMPDIR="$scratch/tmp-agent" TMUX_TMPDIR="$scratch/tmp-agent" \
    node dist/agent/src/index.js
) > "$scratch/agent.log" 2>&1 &
agent_pid=$!
exited=""
for _ in $(seq 1 "$AGENT_WAIT_S"); do
  if ! kill -0 "$agent_pid" > /dev/null 2>&1; then exited=1; break; fi
  sleep 1
done
[ -n "$exited" ] || fail "the agent did not exit within ${AGENT_WAIT_S}s with no token (a hang)"
wait "$agent_pid"
agent_rc=$?
agent_pid=""
[ "$agent_rc" -ne 0 ] || fail "the agent exited 0 with no token"
grep -q 'CCRC_AGENT_TOKEN is required' "$scratch/agent.log" || fail "the agent's refusal does not name CCRC_AGENT_TOKEN"
echo "bundle-smoke: stage 5 ok (agent exit $agent_rc, names CCRC_AGENT_TOKEN)"

# --- 6. nothing reached a compiler or npm ----------------------------------------------------------------------
if [ -s "$calls" ]; then fail "a stub was called"; fi
echo "bundle-smoke: stage 6 ok (no stub was called)"
echo "bundle-smoke: ok $platform"
