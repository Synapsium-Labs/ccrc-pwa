#!/usr/bin/env bash
# serve-release.sh build <outdir> [<bundle-platform>]
# serve-release.sh serve <outdir> <env-out>
#
# The release the install proof's legs install, built and served locally (effortless install wave 11, call 5008,
# D-9450). Called by .github/workflows/install-e2e.yml: the `release` job and the macOS legs run `build`, every leg
# runs `serve`.
#
# build: tags HEAD `v999.0.0` locally (never pushed; a version no real release reaches, so nothing on the box reads
#   itself as behind the newest release) unless HEAD already carries a vX.Y.Z tag, then that tag; runs
#   `deploy/build-release.sh --out <outdir>/build`, and with a platform also `--bundle <platform>`; lays out the
#   served tree under <outdir>/site:
#     releases/latest/download/    the tarball, the bundle (if any) and SHA256SUMS: the build's line 1, then the
#                                  bundle's .sha256 line (if any)
#     install.sh                   a copy of the repo's install.sh
#     claude/install-claude.sh     copies of the stub installer and the stub `claude` (wave 9's fixture)
#   and writes <outdir>/release.env holding E2E_TAG=<tag>. Refuses (exit 1, one line) anything it cannot do.
# serve: starts `node .github/e2e/serve.mjs <outdir>/site <port> <outdir>/serve-log` in the background (port
#   ${E2E_PORT:-8765}, bound to 0.0.0.0), waits up to 30 s for http://127.0.0.1:<port>/install.sh to answer 200, and
#   writes <env-out>: E2E_PORT=, E2E_SERVE_LOG= (the log directory) and E2E_SERVE_PID=.
#
# It runs only on a hosted CI runner. Nothing here touches a person's machine: the tag is local and the build is
# under <outdir>.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"

usage() {
  echo "usage: serve-release.sh build <outdir> [<bundle-platform>]" >&2
  echo "       serve-release.sh serve <outdir> <env-out>" >&2
}

die() {
  echo "serve-release.sh: $*" >&2
  exit 1
}

cmd_build() {
  [ "$#" -ge 1 ] && [ "$#" -le 2 ] || { usage; exit 2; }
  local outdir="$1" platform="${2:-}"
  [ -n "$outdir" ] || die "build needs an output directory"
  [ ! -e "$outdir/site" ] || die "$outdir/site already exists; build into a fresh directory"
  git -C "$repo" rev-parse --verify HEAD > /dev/null 2>&1 || die "$repo has no commit to build"

  local tag
  tag="$(git -C "$repo" tag --points-at HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n1 || true)"
  if [ -z "$tag" ]; then
    tag="v999.0.0"
    if git -C "$repo" rev-parse --verify --quiet "refs/tags/$tag" > /dev/null; then
      die "the tag $tag already exists and is not at HEAD; refusing to move it"
    fi
    git -C "$repo" tag "$tag" HEAD || die "cannot tag HEAD $tag"
  fi

  mkdir -p "$outdir/build"
  bash "$repo/deploy/build-release.sh" --out "$outdir/build" || die "deploy/build-release.sh failed for the platform-free tarball"
  if [ -n "$platform" ]; then
    bash "$repo/deploy/build-release.sh" --bundle "$platform" --out "$outdir/build" || die "deploy/build-release.sh failed for the $platform bundle"
  fi

  local dl="$outdir/site/releases/latest/download"
  mkdir -p "$dl" "$outdir/site/claude"
  [ -f "$outdir/build/ccrc-$tag.tar.gz" ] || die "the build wrote no ccrc-$tag.tar.gz"
  [ -f "$outdir/build/SHA256SUMS" ] || die "the build wrote no SHA256SUMS"
  cp -f "$outdir/build/ccrc-$tag.tar.gz" "$dl/"
  head -n 1 "$outdir/build/SHA256SUMS" > "$dl/SHA256SUMS"
  if [ -n "$platform" ]; then
    [ -f "$outdir/build/ccrc-$tag-$platform.tar.gz" ] || die "the build wrote no ccrc-$tag-$platform.tar.gz"
    [ -f "$outdir/build/ccrc-$tag-$platform.tar.gz.sha256" ] || die "the build wrote no ccrc-$tag-$platform.tar.gz.sha256"
    cp -f "$outdir/build/ccrc-$tag-$platform.tar.gz" "$dl/"
    cat "$outdir/build/ccrc-$tag-$platform.tar.gz.sha256" >> "$dl/SHA256SUMS"
  fi

  cp -f "$repo/install.sh" "$outdir/site/install.sh" || die "cannot copy install.sh"
  cp -f "$repo/server/test/fixtures/stub-claude/install-claude.sh" "$outdir/site/claude/install-claude.sh" || die "cannot copy the stub installer"
  cp -f "$repo/server/test/fixtures/stub-claude/claude" "$outdir/site/claude/claude" || die "cannot copy the stub claude"
  printf 'E2E_TAG=%s\n' "$tag" > "$outdir/release.env"
  echo "serve-release.sh: built $tag${platform:+ with the $platform bundle} under $outdir/site"
}

cmd_serve() {
  [ "$#" -eq 2 ] || { usage; exit 2; }
  local outdir="$1" envout="$2"
  [ -d "$outdir/site" ] || die "$outdir/site is not a directory; run build first"
  local port="${E2E_PORT:-8765}"
  case "$port" in
    '' | *[!0-9]*) die "E2E_PORT must be a port number, not '$port'" ;;
  esac
  local logdir="$outdir/serve-log"
  mkdir -p "$logdir"

  local starter=(nohup)
  if command -v setsid > /dev/null 2>&1; then starter=(setsid nohup); fi
  "${starter[@]}" node "$here/serve.mjs" "$outdir/site" "$port" "$logdir" > "$logdir/serve.out" 2>&1 < /dev/null &
  local pid=$!

  local code=""
  for _ in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/install.sh" 2> /dev/null || true)"
    [ "$code" = 200 ] && break
    kill -0 "$pid" 2> /dev/null || die "the file server exited before it answered: $(tr '\n' ' ' < "$logdir/serve.out")"
    sleep 1
  done
  [ "$code" = 200 ] || die "http://127.0.0.1:$port/install.sh did not answer 200 within 30 s (last answer '$code')"
  # A 200 from another server already on the port is no proof: our own server says it is listening.
  grep -q 'listening on' "$logdir/serve.out" || die "port $port answers, but not from this file server: $(tr '\n' ' ' < "$logdir/serve.out")"
  {
    printf 'E2E_PORT=%s\n' "$port"
    printf 'E2E_SERVE_LOG=%s\n' "$logdir"
    printf 'E2E_SERVE_PID=%s\n' "$pid"
  } > "$envout"
  echo "serve-release.sh: serving $outdir/site on 0.0.0.0:$port (pid $pid)"
}

[ "$#" -ge 1 ] || { usage; exit 2; }
sub="$1"
shift
case "$sub" in
  build) cmd_build "$@" ;;
  serve) cmd_serve "$@" ;;
  *) usage; exit 2 ;;
esac
