#!/usr/bin/env bash
# release-artifact.sh — the hand-over between the release workflow's two jobs
# (D-6649, D-6650, D-6657). The build job runs every line of the checkout's
# own code (the installs, the builder, the comparison) and holds NO write
# credential; the publish job holds the write token and runs none of it. What
# crosses between them is one uploaded artifact, the tarball and its
# SHA256SUMS, and one step output, the tarball's digest. This script is both
# ends of that crossing:
#
#   record — the build job, after the build and before the upload. Checks
#            that the tarball in --dir is named after --tag, that SHA256SUMS
#            is exactly its one line, and that the build.json inside it is
#            the builder's one-line shape naming this tag and this HEAD; then
#            prints one line and hands the digest on as `digest=<hex>` in
#            $GITHUB_OUTPUT. The only verb that reads inside the tarball, and
#            it runs where the build already ran (D-6650).
#   verify — the publish job, on the downloaded artifact. Checks that --in
#            holds exactly the tarball and SHA256SUMS, each a regular file,
#            that the tarball hashes to the digest the build job recorded and
#            that SHA256SUMS is byte-identical to the one line that digest
#            makes. It never opens the tarball: it reads it as opaque bytes,
#            for the digest and the copy (D-6657). On the write side the only
#            decoder of what the build sent is the download action's
#            extractor of the hand-over, whose major confines every entry
#            under --in (D-6726). Only once every check has passed does it
#            write into --out — the tarball, copied, and a SHA256SUMS written
#            from the digest — so a refusal leaves --out as it was.
#
# A digest that never reached the publish job (a lost step output) is an empty
# --digest, which verify refuses as not a sha256 digest.
#
# The per-platform bundles (effortless install, wave 4) cross the same way, but
# as nine files, not two: each bundle job runs `record --platform <p>` on its own
# runner and uploads the bundle, its `.sha256` and its `.recorded` (the digest
# line it measured). A matrix job cannot hand per-leg step outputs to the next
# job, so the recorded digests ride their own artifact beside the bundles. The
# publish job downloads the three artifacts BY EXACT NAME, each into its own
# directory, so a fourth artifact, or one carrying another platform's files,
# cannot merge into them unseen:
#
#   record --platform — a bundle job. Checks the one bundle, its `.sha256`, its
#            build.json (as for the tarball) and its bundle.json (the builder's
#            one-line shape, this platform, the pin's Node version and major, a
#            positive integer napi, `core` null); writes <name>.recorded; no
#            step output. Reads inside the tarball, where the build ran.
#   verify --bundles — the publish job. Checks that --in holds exactly the three
#            platform directories (darwin-arm64, linux-amd64, linux-arm64) and
#            nothing else, that each holds exactly its own three files (the
#            bundle, `.sha256`, `.recorded`), each a regular file, that each
#            `.recorded` is one exact line, that each bundle hashes to it and
#            that the `.sha256` agrees; then copies the three bundles into
#            --out. It never opens a bundle. What it proves is the TRANSFER and
#            the record's own checks: the recorded digest is the artifact's own
#            text, so it cannot prove the build.
#   compose — the publish job, after both verifies. Copies the checkout's
#            install.sh into --dir and rewrites SHA256SUMS as five lines: the
#            tarball's own line, byte-identical, then the three bundles
#            (darwin-arm64, linux-amd64, linux-arm64), then install.sh. Refuses
#            a missing, an unexpected or a duplicate one; a refusal leaves
#            SHA256SUMS as it was.
#   check  — the publish job's last word before anything is pushed or uploaded
#            (release-main.sh's publish and the hand-cut workflow's publish both
#            run it). SHA256SUMS in --dir must be exactly the five composed
#            lines, and each of the five files must be a regular file hashing to
#            its line, line 1's tarball included. It never opens a tarball.
#
# The write side (verify, verify --bundles, compose, check) never opens a
# tarball and never calls a helper that does: a source pin follows the call
# graph from each of them (server/test/release-artifact.test.ts, W26-A6).
set -euo pipefail

HERE="${BASH_SOURCE[0]}"; [[ "$HERE" == */* ]] || HERE="./$HERE"
ROOT="$(cd "${HERE%/*}/.." && pwd)"

usage() { echo "usage: bash deploy/release-artifact.sh record --tag <tag> --dir <dir> [--platform <darwin-arm64|linux-amd64|linux-arm64>] | verify --tag <tag> (--digest <hex> | --bundles) --in <dir> --out <dir> | compose --tag <tag> --dir <dir> | check --tag <tag> --dir <dir> — record: in the build job, check ccrc-<tag>.tar.gz, its SHA256SUMS and its build.json, and hand the digest on as a step output; with --platform, check one bundle ccrc-<tag>-<platform>.tar.gz, its .sha256, build.json and bundle.json, and write its .recorded line; verify: in the publish job, check the downloaded artifact against that digest without opening it, then copy it into --out; with --bundles, check that --in holds exactly the three platform directories (darwin-arm64, linux-amd64, linux-arm64), each holding exactly its bundle, .sha256 and .recorded (the transfer and the checks made when each was recorded, not the build), and copy the three bundles into --out; compose: in the publish job, add install.sh and the three bundles' lines to SHA256SUMS; check: in the publish job, before anything is pushed, check that SHA256SUMS is exactly the five composed lines and that the tarball, the three bundles and install.sh each hash to theirs"; }
die() { echo "release-artifact.sh: $*" >&2; exit 1; }
bad_usage() { echo "release-artifact.sh: $*" >&2; usage >&2; exit 2; }

SHAPE='^v[0-9]+\.[0-9]+\.[0-9]+$'

# The temporary file a SHA256SUMS is compared against, outside both
# directories; removed on exit.
SCRATCH=""
# compose's half-written SHA256SUMS, inside --dir so the final mv is one rename.
NEWSUMS=""
cleanup() { [ -z "$SCRATCH" ] || rm -f -- "$SCRATCH"; [ -z "$NEWSUMS" ] || rm -f -- "$NEWSUMS"; }
trap cleanup EXIT

# The digest handed to the publish job. A step output that cannot be written
# never fails the run (release-main.sh's set_output); verify refuses the empty
# --digest that a lost one becomes.
put_output() {
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    { printf 'digest=%s\n' "$1" >> "$GITHUB_OUTPUT"; } 2>/dev/null || :
  fi
}

# The sha256 of <file>, read on stdin so no file name is ever escaped into the
# answer. Returns 1 when the hasher fails or answers anything but 64 hex.
digest_of() {
  local out
  local -a sha=(sha256sum)
  [ "$(uname -s 2>/dev/null)" = Darwin ] && sha=(shasum -a 256)
  out="$("${sha[@]}" < "$1")" || return 1
  out="${out%% *}"
  [[ "$out" =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s\n' "$out"
}

# Writes the one SHA256SUMS line <digest> makes for <name> into $SCRATCH.
expected_sums() {
  [ -n "$SCRATCH" ] || SCRATCH="$(mktemp "${TMPDIR:-/tmp}/release-artifact.XXXXXX")"
  printf '%s  %s\n' "$1" "$2" > "$SCRATCH"
}

# The sha256 of <file> on stdout; ends the run (exit 1) when it cannot be hashed. Call it as a plain assignment.
need_digest() { digest_of "$1" || die "could not hash ${1##*/}"; }

# Names in <dir> matching <glob>, sorted in the C locale and joined by spaces;
# empty when none match. Dot files count.
names_in() {
  local p
  local -a names=()
  shopt -s nullglob dotglob
  for p in "$1"/$2; do names+=("${p##*/}"); done
  shopt -u nullglob dotglob
  [ "${#names[@]}" -gt 0 ] || return 0
  printf '%s\n' "${names[@]}" | LC_ALL=C sort | paste -sd' ' -
}

# The three platforms a release carries bundles for, in the order SHA256SUMS lists them (C-sorted).
PLATFORMS=(darwin-arm64 linux-amd64 linux-arm64)

# The one place the file reads inside a tarball, and only the record side calls it: a member's bytes on stdout.
read_member() {
  tar -xzOf "$1" "$2"
}

# The Node version deploy/node-pin.conf pins, on stdout (a grep of the file, never sourced). Returns 1 with the
# reason on stdout when the pin is unreadable or not exactly one X.Y.Z line.
pin_version() {
  local v
  v="$(sed -n 's/^CCRC_NODE_VERSION=//p' "$ROOT/deploy/node-pin.conf" 2>/dev/null)" || { echo "could not read $ROOT/deploy/node-pin.conf"; return 1; }
  [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line"; return 1; }
  printf '%s\n' "$v"
}

# Checks the build.json inside <tarball> (named <name>) against the builder's one-line shape, <tag> and HEAD; prints
# HEAD's sha on stdout. Shared by both record forms, so a bundle's build.json is held to the tarball's own rule.
check_build_json() {
  local tarball="$1" name="$2" tag="$3" rc json re sha version head
  # build.json in build-release.sh's exact one-line shape (its printf).
  rc=0; json="$(read_member "$tarball" ./build.json)" || rc=$?
  [ "$rc" -eq 0 ] || die "could not read build.json from $name, or it is not the builder's one-line shape"
  # `ccdCaps` (the Overlord W1 pool set, Task 7): the built tree's `ccd caps` tokens, never empty, each on the token grammar.
  re='^\{"sha":"([0-9a-f]{40})","ref":"[^"]*","builtAt":"[^"]*","dirty":false,"version":"([^"]*)","ccdCaps":\["[a-z][a-z0-9-]*"(,"[a-z][a-z0-9-]*")*\]\}$'
  if [[ "$json" == *$'\n'* ]] || ! [[ "$json" =~ $re ]]; then
    die "could not read build.json from $name, or it is not the builder's one-line shape"
  fi
  sha="${BASH_REMATCH[1]}"; version="${BASH_REMATCH[2]}"
  [ "$version" = "$tag" ] || die "build.json says version $version, not $tag"
  rc=0; head="$(git -C "$ROOT" rev-parse HEAD)" || rc=$?
  [ "$rc" -eq 0 ] || die "could not read HEAD in $ROOT"
  [ "$sha" = "$head" ] || die "build.json was built from $sha, not HEAD $head"
  printf '%s\n' "$head"
}

# ── record ───────────────────────────────────────────────────────────────
record() {
  local tag="$1" dir="$2" name tarball others digest rc head
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  name="ccrc-$tag.tar.gz"
  tarball="$dir/$name"

  # The builder names the tarball after the release tag at HEAD; a HEAD that
  # carries another one built that one's (D-6649).
  others="$(names_in "$dir" 'ccrc-*.tar.gz')"
  if [ ! -f "$tarball" ] || [ "$others" != "$name" ]; then
    die "no $name in $dir (it holds ${others:-no ccrc-*.tar.gz}) — the builder named the tarball after another release tag at HEAD"
  fi

  rc=0; digest="$(digest_of "$tarball")" || rc=$?
  [ "$rc" -eq 0 ] || die "could not hash $name"
  expected_sums "$digest" "$name"
  if [ ! -f "$dir/SHA256SUMS" ] || ! cmp -s -- "$SCRATCH" "$dir/SHA256SUMS"; then
    die "SHA256SUMS is not exactly one line for $name at $digest"
  fi

  head="$(check_build_json "$tarball" "$name" "$tag")"

  echo "release-artifact.sh: recorded $name, sha256 $digest (build.json: version $tag, sha $head)"
  put_output "$digest"
}

# ── record --platform ────────────────────────────────────────────────────
record_bundle() {
  local tag="$1" dir="$2" plat="$3" name tarball others digest rc json re pin pmajor head
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  name="ccrc-$tag-$plat.tar.gz"
  tarball="$dir/$name"

  others="$(names_in "$dir" 'ccrc-*.tar.gz')"
  if [ ! -f "$tarball" ] || [ "$others" != "$name" ]; then
    die "no $name in $dir (it holds ${others:-no ccrc-*.tar.gz}) — a bundle job holds exactly its own platform's bundle at this tag"
  fi

  # The builder's .sha256 is exactly one line; a bundle hashed after it was written differs.
  rc=0; digest="$(digest_of "$tarball")" || rc=$?
  [ "$rc" -eq 0 ] || die "could not hash $name"
  expected_sums "$digest" "$name"
  if [ ! -f "$dir/$name.sha256" ] || ! cmp -s -- "$SCRATCH" "$dir/$name.sha256"; then
    die "$name.sha256 is not exactly one line for $name at $digest"
  fi

  head="$(check_build_json "$tarball" "$name" "$tag")"

  # bundle.json in build-release.sh's exact one-line shape: the platform, the pin's Node, the ABI, no core yet.
  rc=0; pin="$(pin_version)" || rc=$?
  [ "$rc" -eq 0 ] || die "$pin"
  pmajor="${pin%%.*}"
  rc=0; json="$(read_member "$tarball" ./bundle.json)" || rc=$?
  [ "$rc" -eq 0 ] || die "could not read bundle.json from $name, or it is not the builder's one-line shape"
  re='^\{"platform":"([a-z0-9-]+)","node":"([0-9.]+)","abi":\{"nodeMajor":([0-9]+),"napi":([1-9][0-9]*)\},"core":null\}$'
  if [[ "$json" == *$'\n'* ]] || ! [[ "$json" =~ $re ]]; then
    die "could not read bundle.json from $name, or it is not the builder's one-line shape"
  fi
  [ "${BASH_REMATCH[1]}" = "$plat" ] || die "bundle.json says platform ${BASH_REMATCH[1]}, not $plat"
  [ "${BASH_REMATCH[2]}" = "$pin" ] || die "bundle.json says Node ${BASH_REMATCH[2]}, not the pin's $pin"
  [ "${BASH_REMATCH[3]}" = "$pmajor" ] || die "bundle.json says nodeMajor ${BASH_REMATCH[3]}, not the pin's $pmajor"

  # The record is the digest line itself; the publish job compares it with the .sha256 and the bundle it receives.
  cp -- "$SCRATCH" "$dir/$name.recorded"
  echo "release-artifact.sh: recorded $name, sha256 $digest (build.json: version $tag, sha $head; bundle.json: $plat, pin $pin)"
}

# ── verify ───────────────────────────────────────────────────────────────
verify() {
  local tag="$1" want="$2" in="$3" out="$4" name names f digest rc
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  [[ "$want" =~ ^[0-9a-f]{64}$ ]] || die "$want is not a sha256 digest"
  name="ccrc-$tag.tar.gz"

  # The attest step signs every tarball in --out; one already there would be
  # signed beside this release's and published by none.
  [ -z "$(names_in "$out" 'ccrc-*.tar.gz')" ] || die "$out already holds a tarball — the attest step would sign an artifact no release publishes"
  # Defence in depth, with no row of its own: whenever it fires, the tarball check above or the file-set and regular-file checks below refuse that call too.
  if [ -e "$out" ] && [ "$out" -ef "$in" ]; then die "$out is the build's artifact directory — the copy needs a directory of its own"; fi

  # Exactly the two names, each a regular file and not a symlink. The two checks together: the set is joined with
  # spaces, so one name holding a space or a newline between the two passes it, and the regular-file check refuses it
  # (W26-V14, R44).
  names="$(names_in "$in" '*')"
  [ "$names" = "SHA256SUMS $name" ] || die "the build's artifact holds ${names:-nothing} — expected exactly $name and SHA256SUMS"
  for f in "$name" SHA256SUMS; do
    [ ! -L "$in/$f" ] || die "$f in the build's artifact is not a regular file"
    [ -f "$in/$f" ] || die "$f in the build's artifact is not a regular file"
  done

  rc=0; digest="$(digest_of "$in/$name")" || rc=$?
  [ "$rc" -eq 0 ] || die "could not hash $name"
  [ "$digest" = "$want" ] || die "$name hashes to $digest, not the $want the build job recorded"
  expected_sums "$digest" "$name"
  cmp -s -- "$SCRATCH" "$in/SHA256SUMS" || die "SHA256SUMS is not exactly one line for $name at $digest"

  # Every check has passed: the first write into --out.
  mkdir -p -- "$out"
  cp -- "$in/$name" "$out/$name"
  printf '%s  %s\n' "$digest" "$name" > "$out/SHA256SUMS"
  echo "release-artifact.sh: verified $name (sha256 $digest): the digest the build job recorded and its SHA256SUMS agree; the tarball was not opened"
}

# ── verify --bundles ─────────────────────────────────────────────────────
verify_bundles() {
  local tag="$1" in="$2" out="$3" p name want names f digest rc line re
  local -a expect=()
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  for p in "${PLATFORMS[@]}"; do
    name="ccrc-$tag-$p.tar.gz"
    # The attest step signs these by exact name; one already in --out would be published by no release.
    [ ! -e "$out/$name" ] && [ ! -L "$out/$name" ] || die "$out already holds $name — the copy needs a directory without it"
  done
  if [ -e "$out" ] && [ "$out" -ef "$in" ]; then die "$out is the bundles' artifact directory — the copy needs a directory of its own"; fi

  # The publish job downloads each platform's artifact by exact name into <in>/<platform>/ (the workflows): --in holds
  # exactly those three directories, so a fourth artifact, or a stray file, is refused here rather than merged. As in
  # verify, the set is space-joined, so the directory and regular-file checks are what refuse a single entry whose name
  # holds a space or a newline, and a symlink for either.
  want="${PLATFORMS[*]}"
  names="$(names_in "$in" '*')"
  [ "$names" = "$want" ] || die "the bundles' artifact holds ${names:-nothing} — expected exactly the three directories $want"
  for p in "${PLATFORMS[@]}"; do
    [ ! -L "$in/$p" ] && [ -d "$in/$p" ] || die "$p in the bundles' artifact is not a directory"
    name="ccrc-$tag-$p.tar.gz"
    expect=("$name" "$name.recorded" "$name.sha256")
    # Exactly its own three files, each a regular file and not a symlink: another platform's file in here is refused.
    want="$(printf '%s\n' "${expect[@]}" | LC_ALL=C sort | paste -sd' ' -)"
    names="$(names_in "$in/$p" '*')"
    [ "$names" = "$want" ] || die "$p/ in the bundles' artifact holds ${names:-nothing} — expected exactly $want"
    for f in "${expect[@]}"; do
      [ ! -L "$in/$p/$f" ] || die "$p/$f in the bundles' artifact is not a regular file"
      [ -f "$in/$p/$f" ] || die "$p/$f in the bundles' artifact is not a regular file"
    done
  done

  for p in "${PLATFORMS[@]}"; do
    name="ccrc-$tag-$p.tar.gz"
    # The record is one exact line; the trailing x keeps the final newline through the command substitution.
    line="$(cat -- "$in/$p/$name.recorded"; printf x)"; line="${line%x}"
    re="^([0-9a-f]{64})  ${name//./\\.}"$'\n''$'
    [[ "$line" =~ $re ]] || die "$name.recorded is not exactly one line for $name"
    rc=0; digest="$(digest_of "$in/$p/$name")" || rc=$?
    [ "$rc" -eq 0 ] || die "could not hash $name"
    [ "$digest" = "${BASH_REMATCH[1]}" ] || die "$name hashes to $digest, not the ${BASH_REMATCH[1]} its bundle job recorded"
    cmp -s -- "$in/$p/$name.recorded" "$in/$p/$name.sha256" || die "$name.sha256 differs from $name.recorded"
  done

  # Every check has passed: the first write into --out.
  mkdir -p -- "$out"
  for p in "${PLATFORMS[@]}"; do cp -- "$in/$p/ccrc-$tag-$p.tar.gz" "$out/ccrc-$tag-$p.tar.gz"; done
  echo "release-artifact.sh: verified ${#PLATFORMS[@]} bundles at $tag: each hashes to its recorded line and its .sha256 agrees (the transfer and the checks made when each was recorded, not the build); the bundles were not opened"
}

# ── compose ──────────────────────────────────────────────────────────────
compose() {
  local tag="$1" dir="$2" tarball p name others want f sums digest n
  local -a names=()
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  tarball="ccrc-$tag.tar.gz"
  names=("$tarball")
  for p in "${PLATFORMS[@]}"; do names+=("ccrc-$tag-$p.tar.gz"); done

  # Each expected tarball by name first, then anything else of the family is unexpected.
  for f in "${names[@]}"; do
    [ -f "$dir/$f" ] && [ ! -L "$dir/$f" ] || die "no $f in $dir — compose needs the tarball and the three bundles"
  done
  want="$(printf '%s\n' "${names[@]}" | LC_ALL=C sort | paste -sd' ' -)"
  others="$(names_in "$dir" 'ccrc-*.tar.gz')"
  if [ "$others" != "$want" ]; then
    for f in $others; do
      case " ${names[*]} " in *" $f "*) ;; *) die "unexpected $f in $dir — expected exactly $want" ;; esac
    done
    die "$dir holds ${others:-no ccrc-*.tar.gz}, expected exactly $want"
  fi

  # SHA256SUMS is the tarball's one line, as verify wrote it; more lines mean compose already ran.
  # Digests are taken as plain assignments, so a failed hash ends the run (a die inside an argument's $() would not).
  digest="$(need_digest "$dir/$tarball")"
  expected_sums "$digest" "$tarball"
  [ -f "$dir/SHA256SUMS" ] && [ ! -L "$dir/SHA256SUMS" ] || die "no SHA256SUMS in $dir"
  if ! cmp -s -- "$SCRATCH" "$dir/SHA256SUMS"; then
    n="$(wc -l < "$dir/SHA256SUMS")"
    if [ "${n// /}" -gt 1 ]; then die "SHA256SUMS already holds more than one line — compose ran twice, or another job wrote it"; fi
    die "SHA256SUMS is not exactly one line for $tarball at $digest"
  fi

  [ -f "$ROOT/install.sh" ] && [ ! -L "$ROOT/install.sh" ] || die "no install.sh in the checkout at $ROOT"
  if [ -e "$dir/install.sh" ] || [ -L "$dir/install.sh" ]; then
    { [ -f "$dir/install.sh" ] && [ ! -L "$dir/install.sh" ] && cmp -s -- "$ROOT/install.sh" "$dir/install.sh"; } \
      || die "install.sh in $dir differs from the checkout's"
  fi

  # Every check has passed: the first write. Line 1 is the existing line, byte for byte.
  sums="$(mktemp "$dir/.SHA256SUMS.XXXXXX")"
  NEWSUMS="$sums"
  cat -- "$dir/SHA256SUMS" > "$sums"
  for p in "${PLATFORMS[@]}"; do
    name="ccrc-$tag-$p.tar.gz"
    digest="$(need_digest "$dir/$name")"
    printf '%s  %s\n' "$digest" "$name" >> "$sums"
  done
  [ -e "$dir/install.sh" ] || cp -- "$ROOT/install.sh" "$dir/install.sh"
  digest="$(need_digest "$dir/install.sh")"
  printf '%s  install.sh\n' "$digest" >> "$sums"
  mv -f -- "$sums" "$dir/SHA256SUMS"
  NEWSUMS=""
  echo "release-artifact.sh: composed SHA256SUMS for $tag: the tarball, ${#PLATFORMS[@]} bundles and install.sh"
}

# ── check ────────────────────────────────────────────────────────────────
# The one final check on what a release will name, run by every publish path just before its first push or upload.
# It reads no tarball: SHA256SUMS as text, and each file as opaque bytes for its digest.
check_release() {
  local tag="$1" dir="$2" p content line digest i=0 f bad
  local -a want=() lines=()
  [[ "$tag" =~ $SHAPE ]] || die "$tag is not a release tag"
  want=("ccrc-$tag.tar.gz")
  for p in "${PLATFORMS[@]}"; do want+=("ccrc-$tag-$p.tar.gz"); done
  want+=(install.sh)
  bad="SHA256SUMS is not the five composed lines in $dir (the platform-free build, three bundles, install.sh) — compose did not run, or ran twice, or a line was changed"

  [ -f "$dir/SHA256SUMS" ] && [ ! -L "$dir/SHA256SUMS" ] || die "no SHA256SUMS in $dir as a regular file"
  # Exactly five lines, in order, each `<64 hex>  <name>`, the last newline-terminated, nothing after it; the trailing x
  # keeps the final newline through the command substitution.
  content="$(cat -- "$dir/SHA256SUMS"; printf x)"; content="${content%x}"
  # A command substitution drops NUL bytes, so a file with one would read as five valid lines: its byte count must be
  # the text's.
  [ "$(wc -c < "$dir/SHA256SUMS" | tr -d ' ')" = "$(printf '%s' "$content" | wc -c | tr -d ' ')" ] || die "$bad"
  [ "${content: -1}" = $'\n' ] || die "$bad"
  while IFS= read -r line; do lines+=("$line"); done <<< "${content%$'\n'}"
  [ "${#lines[@]}" -eq "${#want[@]}" ] || die "$bad"
  for line in "${lines[@]}"; do
    digest="${line:0:64}"
    [[ "$digest" =~ ^[0-9a-f]{64}$ ]] && [ "$line" = "$digest  ${want[$i]}" ] || die "$bad"
    i=$((i + 1))
  done

  # Then every file against its own line, line 1's tarball with the rest: a tarball changed after compose, or a file that
  # compose never left, is a release naming bytes its line does not describe. Digests are plain assignments, so a failed hash ends the run.
  i=0
  for f in "${want[@]}"; do
    [ -f "$dir/$f" ] && [ ! -L "$dir/$f" ] || die "$f is missing from $dir (or is not a regular file) — compose did not leave it"
    digest="$(need_digest "$dir/$f")"
    [ "$digest" = "${lines[$i]:0:64}" ] || die "$f does not match its SHA256SUMS line — a release must not name a file its line does not describe"
    i=$((i + 1))
  done
  echo "release-artifact.sh: checked $tag: SHA256SUMS is the five composed lines and the tarball, ${#PLATFORMS[@]} bundles and install.sh each hash to theirs; no tarball was opened"
}

# ── arguments ────────────────────────────────────────────────────────────
VERB=""
TAG="" DIR="" DIGEST="" IN="" OUT="" PLATFORM=""
BUNDLES=0
HAVE=" "
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    record|verify|compose|check)
      [ -z "$VERB" ] || bad_usage "one verb, not two: $VERB and $1"
      VERB="$1"; shift ;;
    --bundles) BUNDLES=1; HAVE="$HAVE--bundles "; shift ;;
    --tag|--dir|--digest|--in|--out|--platform)
      [ $# -ge 2 ] || bad_usage "$1 needs a value"
      case "$1" in
        --tag) TAG="$2" ;; --dir) DIR="$2" ;; --digest) DIGEST="$2" ;; --in) IN="$2" ;; --out) OUT="$2" ;; --platform) PLATFORM="$2" ;;
      esac
      HAVE="$HAVE$1 "; shift 2 ;;
    *) bad_usage "unknown argument: $1" ;;
  esac
done

# want: the flags a verb needs; may: the flags it allows without needing.
may=()
case "$VERB" in
  record) want=(--tag --dir); may=(--platform) ;;
  verify)
    if [ "$BUNDLES" -eq 1 ]; then
      [[ "$HAVE" != *" --digest "* ]] || bad_usage "--digest is not a flag of verify --bundles: each bundle's digest is read from its own .recorded"
      want=(--tag --in --out); may=(--bundles)
    else
      want=(--tag --digest --in --out)
    fi ;;
  compose|check) want=(--tag --dir) ;;
  *) bad_usage "a verb is required: record, verify, compose or check" ;;
esac
for flag in --tag --dir --digest --in --out --platform --bundles; do
  case " ${want[*]} " in
    *" $flag "*) [[ "$HAVE" == *" $flag "* ]] || bad_usage "$VERB needs $flag" ;;
    *) case " ${may[*]:-} " in
         *" $flag "*) ;;
         *) [[ "$HAVE" != *" $flag "* ]] || bad_usage "$flag is not a flag of $VERB" ;;
       esac ;;
  esac
done
if [ -n "$PLATFORM" ]; then
  case " ${PLATFORMS[*]} " in *" $PLATFORM "*) ;; *) bad_usage "unknown platform: $PLATFORM" ;; esac
elif [[ "$HAVE" == *" --platform "* ]]; then
  bad_usage "unknown platform: (empty)"
fi

case "$VERB" in
  record) if [ -n "$PLATFORM" ]; then record_bundle "$TAG" "$DIR" "$PLATFORM"; else record "$TAG" "$DIR"; fi ;;
  verify) if [ "$BUNDLES" -eq 1 ]; then verify_bundles "$TAG" "$IN" "$OUT"; else verify "$TAG" "$DIGEST" "$IN" "$OUT"; fi ;;
  compose) compose "$TAG" "$DIR" ;;
  check) check_release "$TAG" "$DIR" ;;
esac
