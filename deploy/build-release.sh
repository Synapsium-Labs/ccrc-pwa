#!/usr/bin/env bash
# build-release.sh — the release pipeline's testable core (stage 4, spec §2).
#
# Builds ONE tarball, `ccrc-<version>.tar.gz`, holding the matched set a box
# installs from — prebuilt dists, the three package.json+lock pairs and each
# package's tracked `scripts/` (for `npm ci --omit=dev` on the box, whose
# install-time hooks name them — D-3105), `shared/`, `ccd/`, `deploy/`'s units
# and helpers, `install.sh` — plus a MANIFEST (per-file sha256, verified by
# `ccrc update` after extraction) inside it and `SHA256SUMS` (sha256sum -c
# compatible, guards transport) beside it. CI (`release.yml`) merely invokes
# this script: no logic lives in YAML that the script doesn't own, and every
# promise the artifact makes is testable locally (build-release.test.ts).
#
# `--bundle <linux-amd64|linux-arm64|darwin-arm64>` builds the per-platform
# variant instead: the same set plus `server/node_modules` and `agent/node_modules`
# (`npm ci --omit=dev` in the staged packages) and a one-line `bundle.json`, named
# `ccrc-<version>-<platform>.tar.gz` with a `.sha256` beside it (no SHA256SUMS).
# The modules are built ON the release machine with the Node `deploy/node-pin.conf`
# pins: node-pty is N-API, so the build needs a box with the same Node major and
# N-API level (the wave-6 match) and, on Linux, a glibc at or above the runner's
# floor (the platforms the install supports all meet it; bundle.json carries no
# libc field). The platform must be the machine's own.
#
# Two refusals, both BEFORE anything is written or built:
#   - a dirty tree (`git status --porcelain` non-empty): a release is built
#     from a commit, not from whatever the working tree holds this afternoon.
#     This is where deploy.sh:78's "stage 4's release pipeline will [forbid
#     it]" promise lands.
#   - an untagged HEAD, unless --untagged: the version IS the tag (`vX.Y.Z`,
#     the same shape both build.json stampers recognise — deploy.sh:90,
#     ccd/ccrc's `_inst_stamp`). `--untagged` names the artifact
#     `untagged-<shortsha>` instead; CI never passes it.
#
# The tracked set is staged via `git archive HEAD` — tracked content ONLY, so
# a gitignored secret (deploy/ccrc-mail.token lives in this very directory on
# a live box) can never ride into a release, no matter what the working tree
# holds. The dists are build output, not tracked files, so they are copied in
# after the archive. The tar flags (--sort=name --mtime=@0 --owner=0
# --group=0, gzip -n) make the bytes reproducible-ish — same commit, same
# artifact — and are pinned by a test so a casual edit cannot silently make
# artifacts unstable.
set -euo pipefail

HERE="${BASH_SOURCE[0]}"; [[ "$HERE" == */* ]] || HERE="./$HERE"
ROOT="$(cd "${HERE%/*}/.." && pwd)"

usage() { echo "usage: bash deploy/build-release.sh [--untagged] [--bundle <linux-amd64|linux-arm64|darwin-arm64>] [--out <dir>] — build ccrc-<version>.tar.gz + SHA256SUMS from a clean, tagged checkout; with --bundle, build ccrc-<version>-<platform>.tar.gz + .sha256 instead"; }
die() { echo "build-release.sh: $*" >&2; exit 1; }

# install.sh's argument discipline, one release up: this is an entry point an
# operator types, so an argument it does not understand is a refusal, never a
# silent discard followed by a full build.
ALLOW_UNTAGGED=false
OUT_DIR=""
BUNDLE=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --untagged) ALLOW_UNTAGGED=true; shift ;;
    --out)
      [ $# -ge 2 ] || { echo "build-release.sh: --out needs a directory" >&2; usage >&2; exit 2; }
      OUT_DIR="$2"; shift 2 ;;
    --bundle)
      [ $# -ge 2 ] || { echo "build-release.sh: --bundle needs a platform (linux-amd64, linux-arm64 or darwin-arm64)" >&2; usage >&2; exit 2; }
      case "$2" in
        linux-amd64|linux-arm64|darwin-arm64) BUNDLE="$2" ;;
        *) echo "build-release.sh: unknown bundle platform: $2 (one of linux-amd64, linux-arm64, darwin-arm64)" >&2; usage >&2; exit 2 ;;
      esac
      shift 2 ;;
    *) echo "build-release.sh: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# ── The two refusals, before anything is written ──────────────────────────
# `--porcelain` includes UNTRACKED files deliberately: an untracked straggler
# is exactly the thing that must not decide what a release contains — and
# `git archive` below would silently omit it, shipping a tarball that differs
# from what the builder was looking at.
[ -z "$(git -C "$ROOT" status --porcelain)" ] \
  || die "refusing a dirty tree — a release is built from a commit; commit or stash, then re-run (git status --porcelain is non-empty)"

# The tag derivation is deploy.sh:90's, verbatim: only the release shape
# qualifies (a `wip` tag at HEAD is not an identity claim), and grep exiting
# 1 on no match is the ordinary case — hence the `|| TAG=""` keeping
# `set -e` out of it.
TAG="$(git -C "$ROOT" tag --points-at HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n1)" || TAG=""
if [ -n "$TAG" ]; then
  VERSION="$TAG"
elif [ "$ALLOW_UNTAGGED" = true ]; then
  VERSION="untagged-$(git -C "$ROOT" rev-parse --short HEAD)"
else
  die "HEAD carries no vX.Y.Z tag — tag the release (git tag vX.Y.Z), or pass --untagged for a dev artifact"
fi

[ -n "$OUT_DIR" ] || OUT_DIR="$ROOT/release-out"

# ── Bundle mode's two refusals: this machine, and the pinned Node ─────────
# A bundle carries compiled modules (node-pty), so it can only be built ON the
# platform it is for, with the Node the pin names; both are measured here, before
# anything is built or written, and each refusal names what it measured.
BR_BUNDLE_NODE=""
if [ -n "$BUNDLE" ]; then
  case "$(uname -s 2>/dev/null)" in Linux) BR_OS=linux ;; Darwin) BR_OS=darwin ;; *) BR_OS="$(uname -s 2>/dev/null)" ;; esac
  case "$(uname -m 2>/dev/null)" in x86_64|amd64) BR_ARCH=amd64 ;; aarch64|arm64) BR_ARCH=arm64 ;; *) BR_ARCH="$(uname -m 2>/dev/null)" ;; esac
  [ "$BR_OS-$BR_ARCH" = "$BUNDLE" ] \
    || die "refusing --bundle $BUNDLE on a $BR_OS-$BR_ARCH machine — a bundle holds compiled modules, so it is built on its own platform"
  # The pin is KEY=value lines, read by grep/sed and never sourced; exactly one
  # CCRC_NODE_VERSION line, shaped like a version.
  BR_PIN="$ROOT/deploy/node-pin.conf"
  [ -f "$BR_PIN" ] || die "refusing --bundle: no Node pin at $BR_PIN"
  [ "$(grep -c '^CCRC_NODE_VERSION=' "$BR_PIN")" = 1 ] \
    || die "refusing --bundle: $BR_PIN must hold exactly one CCRC_NODE_VERSION line"
  BR_BUNDLE_NODE="$(sed -n 's/^CCRC_NODE_VERSION=//p' "$BR_PIN")"
  [[ "$BR_BUNDLE_NODE" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] \
    || die "refusing --bundle: the pin's CCRC_NODE_VERSION is not X.Y.Z: '$BR_BUNDLE_NODE'"
  BR_NODE_NOW="$(node --version 2>/dev/null)" || BR_NODE_NOW=""
  [ "$BR_NODE_NOW" = "v$BR_BUNDLE_NODE" ] \
    || die "refusing --bundle: this machine runs Node ${BR_NODE_NOW:-<none>} but the pin names v$BR_BUNDLE_NODE (deploy/node-pin.conf) — node-pty's binary must be built with the pinned Node"
fi

# ── Build all three packages — the RELEASE machine builds, boxes don't ────
# (E2: a box's install/update lane is `npm ci --omit=dev`, no compiler.)
# The pwa build lands in server/dist-pwa (vite outDir), same as deploy.sh's
# lane; the artifact checks after the builds refuse BY ARTIFACT, because a
# green npm exit is a promise and the file on disk is a fact.
#
# ui/ IS INSTALLED, NEVER BUILT, AND ALWAYS BEFORE pwa. pwa consumes
# `@overlord/ui` as SOURCE (`"file:../ui"`, `exports['.']` → `src/index.ts`), so
# both halves of pwa's `npm run build` (`tsc --noEmit && vite build`) read
# `../ui/src/**` — and a bare import there resolves from ui's OWN directory,
# never from pwa/node_modules. npm does not install the dependencies of a
# `file:` link outside the package root; pwa's lockfile holds only the link.
# Without this line a clean release machine fails pwa's `tsc --noEmit` with
# "Cannot find module" for react, class-variance-authority, vaul and every
# other ui import (measured on a clean clone: exit 2, no bundle) — and every
# merge's prerelease would stall. ui ships nothing of its own: the bundle in server/dist-pwa is
# the whole of it, which is why ui is absent from the tarball's set below.
#
# A BUNDLE BUILDS THE PWA WITH VITE ALONE (bundles-fix-1). pwa's `tsc --noEmit`
# ran the darwin-arm64 bundle leg out of heap on every merge after the bundle job
# landed (exit 134, "JavaScript heap out of memory"): Node sizes its default heap
# from the machine's memory, and the macOS runner has much less than the Linux
# one. Measured on a Linux box: the typecheck peaks at 3.3 GB resident and dies
# under a 1792 MB old-space limit; `vite build` alone builds under a 512 MB one.
# The typecheck buys a bundle nothing: the release workflow's build job runs this
# script WITHOUT --bundle on the same commit, so pwa's full `npm run build`,
# typecheck included, has already passed before any bundle leg starts (each needs
# it). `npm exec --no` runs pwa's own vite and never installs one. The platform-free
# tarball keeps the full `npm run build`.
echo "build-release.sh: building $VERSION (server, PWA, agent)…"
( cd "$ROOT/server" && npm ci --no-audit --no-fund && npm run build )
( cd "$ROOT/ui"     && npm ci --no-audit --no-fund )
BR_PWA_BUILD=(npm run build)
[ -z "$BUNDLE" ] || BR_PWA_BUILD=(npm exec --no -- vite build)
( cd "$ROOT/pwa"    && npm ci --no-audit --no-fund && "${BR_PWA_BUILD[@]}" )
( cd "$ROOT/agent"  && npm ci --no-audit --no-fund && npm run build )
[ -f "$ROOT/server/dist/server/src/index.js" ] \
  || die "no server build at $ROOT/server/dist after npm run build"
[ -f "$ROOT/server/dist-pwa/index.html" ] \
  || die "no PWA bundle at $ROOT/server/dist-pwa after npm run build"
[ -d "$ROOT/agent/dist" ] \
  || die "no agent build at $ROOT/agent/dist after npm run build"

# ── Stage the matched set ─────────────────────────────────────────────────
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/ccrc-rel.XXXXXXXXXX")"
trap 'rm -rf "$STAGE"' EXIT
TOP="$STAGE/tree"
mkdir -p "$TOP"

# Tracked content only (see header). The pathspec is spec §2's layout: a path
# missing from HEAD makes git archive fail loudly, which is an incomplete
# checkout refusing rather than a thinner tarball shipping.
PATHSPEC=(install.sh shared ccd deploy
  server/package.json server/package-lock.json
  agent/package.json agent/package-lock.json
  pwa/package.json pwa/package-lock.json)
# A package's tracked scripts/ rides beside its package.json (D-3105): the
# box's `npm ci --omit=dev` runs every install-time hook that file declares,
# and v0.0.2 shipped server's `postinstall` (node scripts/fix-node-pty-helper.mjs)
# WITHOUT the file — so the staged install died on every box and every
# contributor HOME, after the new tree was already placed. Tracked content
# only, like everything else here; a package with no scripts/ adds nothing.
for pkg in server agent pwa; do
  if [ -n "$(git -C "$ROOT" ls-tree -d HEAD -- "$pkg/scripts")" ]; then PATHSPEC+=("$pkg/scripts"); fi
done
# THROUGH A FILE, NEVER A PIPE (D-8391). macOS's tar (bsdtar) may stop reading
# once it has read the archive's end marker, before `git archive` has written
# the rest of its last record: git then dies of SIGPIPE, `pipefail` fails the
# stage with 141, and `set -e` ends the build with nothing on stderr, since
# bash reports no SIGPIPE. Measured intermittently on hosted macOS runners;
# GNU tar reads to the end of its input, so Linux never showed it. A file has
# no reader to outlive. It sits in $STAGE, beside the tree, never inside it.
git -C "$ROOT" archive --format=tar -o "$STAGE/tracked.tar" HEAD -- "${PATHSPEC[@]}"
tar -x -f "$STAGE/tracked.tar" -C "$TOP"
rm -f "$STAGE/tracked.tar"

cp -a "$ROOT/server/dist"     "$TOP/server/dist"
cp -a "$ROOT/server/dist-pwa" "$TOP/server/dist-pwa"
cp -a "$ROOT/agent/dist"      "$TOP/agent/dist"

# ── Every install-time hook must find what it names (D-3105) ─────────────
# The other half of the same defect: a hook that names a file the release set
# does not hold is a refusal HERE, on the release machine, never an npm error
# on a box. Tokens shaped like a path (a `/`; not a flag, not a URL) resolve
# inside the packed package. `node` is on PATH because npm just ran.
for pkg in server agent pwa; do
  while IFS=$'\t' read -r hook cmd; do
    [ -n "$hook" ] || continue
    for tok in $cmd; do
      case "$tok" in
        -*|*://*) ;;
        */*) [ -e "$TOP/$pkg/$tok" ] \
          || die "$pkg/package.json's $hook runs '$cmd', but $pkg/$tok is not in the release set — npm ci on a box would fail after the tree is placed; ship it (a tracked $pkg/scripts/ rides the tarball) or drop the hook" ;;
      esac
    done
  done < <(node -e '
    const s = require(process.argv[1]).scripts || {};
    for (const h of ["preinstall", "install", "postinstall", "prepare", "prepublish"])
      if (s[h]) process.stdout.write(h + "\t" + s[h] + "\n");
  ' "$TOP/$pkg/package.json")
done

# ── build.json: the artifact carries its own identity (stage 4, Task 6) ───
# An extracted release tree is not a git repository, so the box-side stamper
# (`ccd/ccrc`'s `_inst_stamp`) cannot measure it — it installs THIS file
# instead (its shipped-stamp arm), and `ccrc update` reports from → to off
# the same fields. sha/ref are measured here, on the release machine, from
# the same HEAD `git archive` just shipped; `dirty` is false BY THE REFUSAL
# at the top (a dirty tree never reaches this line); `version` is the
# artifact's own name. Written before the MANIFEST, so the per-file digests
# cover it like everything else in the set. The field shape is the two
# stampers' exact shape (deploy.sh `stamp_build`, `_inst_stamp`), which
# `shared/buildinfo.ts` and `_box_build_fields` both validate.
# THE TREE'S `ccd caps`, stamped as `ccdCaps` (the Overlord W1 pool set, plan Task 7, slug `ccd-caps-ride-build-json`):
# the whole list the BUILT tree's ccd prints, verbs and capability tokens together, because membership is all a reader
# asks (`ccd/ccrc#_upd_cap_floor_check`, before an update or a rollback moves a box below a word a standing fact needs).
# ccd needs bash 4.4 or later and has no general floor of its own, so this script tests it first (`br_bash_floor`), and
# ccd caps needs a roster, so it runs in a scratch HOME seeded with the generated default one; nothing outside that HOME
# is written. A non-zero exit, an empty list or a line off the token grammar fails the build: the field is never written
# empty, partial, or with a byte that needs escaping.
br_bash_floor() {   # <major> <minor> <version> -> 0 iff bash 4.4 or later; else "too old" on stdout, rc 1
  if [ "$1" -gt 4 ] || { [ "$1" -eq 4 ] && [ "$2" -ge 4 ]; }; then return 0; fi
  echo "too old: bash $3 cannot run ccd (it needs bash 4.4 or later; macOS ships 3.2 as /bin/bash) - run this script with a newer bash"
  return 1
}
BR_FLOOR="$(br_bash_floor "${BASH_VERSINFO[0]}" "${BASH_VERSINFO[1]}" "$BASH_VERSION")" || die "$BR_FLOOR"
CAPS_HOME="$STAGE/caps-home"
mkdir -p "$CAPS_HOME/.ccrc" || die "cannot create the scratch HOME $CAPS_HOME for ccd caps"
( cd "$TOP" && node deploy/gen-accounts.mjs deploy/accounts.default.json ) > "$CAPS_HOME/.ccrc/accounts.sh" \
  || die "the default roster could not be generated for ccd caps (node deploy/gen-accounts.mjs deploy/accounts.default.json)"
CCD_CAPS="$(cd "$CAPS_HOME" && HOME="$CAPS_HOME" bash "$TOP/ccd/ccd" caps)" || die "the built tree's ccd caps exited non-zero, so build.json cannot name its ccdCaps"
[ -n "$CCD_CAPS" ] || die "the built tree's ccd caps printed nothing, so build.json cannot name its ccdCaps"
CCD_CAPS_JSON=""
while IFS= read -r tok; do
  [[ "$tok" =~ ^[a-z][a-z0-9-]*$ ]] || die "the built tree's ccd caps printed a line that is not a capability token: '$tok'"
  CCD_CAPS_JSON+="${CCD_CAPS_JSON:+,}\"$tok\""
done <<< "$CCD_CAPS"

printf '{"sha":"%s","ref":"%s","builtAt":"%s","dirty":false,"version":"%s","ccdCaps":[%s]}\n' \
  "$(git -C "$ROOT" rev-parse HEAD)" \
  "$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)" \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$VERSION" "$CCD_CAPS_JSON" > "$TOP/build.json"

# ── Bundle mode only: the runtime modules, built here with the pinned Node ─
# The modules are built HERE and ride the tarball (what a box needs to run them is
# in the header: the Node major and N-API level that bundle.json records). The
# install runs in the STAGED packages, never the build checkout, so the tarball
# holds exactly the production tree, and it is refused unless node-pty is there:
# a green npm exit is a promise, the directory is the fact.
#
# node-pty's `build/` is then PRUNED to what the module loads at run time. Its
# `lib/utils.js` (`loadNativeModule`) tries `build/Release`, `build/Debug`, then
# `prebuilds/<platform>-<arch>`, and `lib/unixTerminal.js` takes `spawn-helper`
# from the same directory as the `pty.node` it loaded. So the only files it needs
# under `build/` are `Release/pty.node` and, where a build makes one (macOS; the
# darwin legs normally use the shipped `prebuilds/` and have no `build/` at all),
# `Release/spawn-helper`. Everything else a node-gyp build leaves (`config.gypi`,
# the Makefiles, `*.mk`, `obj.target/`, `.deps/`, the gyp tool scripts) records
# paths of the build box (node-gyp cache, npm cache and config, the stage path) and
# is never read by a running box; none of it rides the tarball.
br_prune_pty_build() {   # <node-pty dir>
  local b="$1/build"
  [ -d "$b" ] || return 0
  # From INSIDE build/, with relative keep-patterns: `-path` is a glob, so the
  # stage path ($TMPDIR may hold `*`, `?` or `[`) must never be part of one. The
  # subshell keeps the script's own cwd.
  ( cd "$b" \
    && find . -mindepth 1 \( -type f -o -type l \) \
      ! -path ./Release/pty.node ! -path ./Release/spawn-helper -delete \
    && find . -mindepth 1 -depth -type d -empty -delete )
}

# node-pty 1.1.0 ships `spawn-helper` WITHOUT its execute bit, and on macOS every
# pty.spawn then fails with `posix_spawnp failed.`. The server's postinstall
# (`server/scripts/fix-node-pty-helper.mjs`) sets the bit for the server only, and the
# agent has no postinstall, so the bundle's agent would carry a helper that cannot run.
# This sets the bit on the AGENT's helper for the bundle's platform (the server's bit
# stays the postinstall's own: it is never chmodded here), then checks that every helper
# node-pty can LOAD on that platform is executable, in both packages: the shipped
# `prebuilds/<platform>/spawn-helper` (the bundle platform names equal node-pty's
# prebuild directory names for darwin) and `build/Release/spawn-helper` where a build
# left one. It is NOT "every darwin helper in the tree": node-pty also ships the other
# darwin arch's helper, and the server's postinstall fixes only the runner's own arch, so
# that reading would refuse every bundle. A Linux bundle loads no helper (node-pty uses
# one only on macOS), so there it changes and checks nothing. Prints the refusal on
# stderr and returns 1; the caller ends the build.
br_pty_helpers() {   # <tree> <platform> -> 0 iff every helper this platform loads can run
  local tree="$1" platform="$2" pkg f d
  case "$platform" in darwin-*) ;; *) return 0 ;; esac
  f="$tree/agent/node_modules/node-pty/prebuilds/$platform/spawn-helper"
  if [ -f "$f" ]; then chmod 755 "$f" || return 1; fi
  for pkg in server agent; do
    d="$tree/$pkg/node_modules/node-pty"
    for f in "$d/prebuilds/$platform/spawn-helper" "$d/build/Release/spawn-helper"; do
      if [ -e "$f" ] && [ ! -x "$f" ]; then
        echo "build-release.sh: refusing the $platform bundle: node-pty's spawn-helper is not executable: $pkg/node_modules/node-pty/${f#"$d/"} — a pty would fail to spawn with posix_spawnp failed" >&2
        return 1
      fi
    done
  done
  return 0
}

if [ -n "$BUNDLE" ]; then
  for pkg in server agent; do
    ( cd "$TOP/$pkg" && npm ci --omit=dev --no-audit --no-fund )
    [ -d "$TOP/$pkg/node_modules/node-pty" ] \
      || die "no node-pty in $pkg/node_modules after npm ci --omit=dev — a bundle without it cannot run a session"
    br_prune_pty_build "$TOP/$pkg/node_modules/node-pty"
  done
  br_pty_helpers "$TOP" "$BUNDLE" || exit 1
  BR_NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  BR_NAPI="$(node -p 'process.versions.napi')"
  [[ "$BR_NODE_MAJOR" =~ ^[0-9]+$ && "$BR_NAPI" =~ ^[0-9]+$ ]] \
    || die "cannot read the building Node's major ('$BR_NODE_MAJOR') or N-API level ('$BR_NAPI') as integers"
  # `core` is reserved for the Go core: null until it ships, and no core/ directory
  # is written. The core's place in a bundle is `core/bin/<goos>-<goarch>/ccrc-core`
  # (the plan index's global constraint); `"core"` then names it.
  printf '{"platform":"%s","node":"%s","abi":{"nodeMajor":%s,"napi":%s},"core":null}\n' \
    "$BUNDLE" "$BR_BUNDLE_NODE" "$BR_NODE_MAJOR" "$BR_NAPI" > "$TOP/bundle.json"
fi

# ── MANIFEST: every file, per-file sha256 ─────────────────────────────────
# Generated OUTSIDE the tree then moved in, so `find` can never race its own
# output; `LC_ALL=C sort` so the line order is a property of the set, not of
# the builder's locale. The outer checksum (SHA256SUMS) guards transport; this
# guards the set after extraction (`ccrc update` runs `sha256sum -c MANIFEST`
# in the staging dir).
# `xargs -r -d` AND `sha256sum` ARE BOTH GNU, and this line used neither
# portably: BSD xargs has no `-d` at all (it rejects the option outright, so
# the MANIFEST came out EMPTY on a macOS builder) and BSD ships `shasum`
# rather than `sha256sum`. `-0` is in both, so the separator is switched to
# NUL via `tr`; `-r` becomes an explicit emptiness guard, because BSD xargs
# runs its utility once even with no input where GNU's `-r` skips it.
#
# Both tools print the SAME "<digest>  <name>" line, so a MANIFEST written on
# either platform verifies on either — which is the property that matters
# here, since `ccrc update` checks this file on the box, not on the builder.
# A COMMAND, not a shell function: `xargs` execs a binary and cannot call
# one. Unquoted on use, so `shasum -a 256` splits into its two words.
BR_SHA256=sha256sum
[ "$(uname -s 2>/dev/null)" = Darwin ] && BR_SHA256="shasum -a 256"
#
# SYMLINKS ARE COVERED TOO (a bundle's `node_modules/.bin` holds them), two ways, and
# both keep every MANIFEST line a plain `<sha256>  <path>` line, which is all
# `sha256sum -c`, `shasum -a 256 -c` and release-main.sh's fingerprint read:
#   - a link that resolves to a regular file gets an ordinary line (the digest
#     tools follow it), so a missing link, or one that now points at other
#     content, fails the box's `sha256sum -c MANIFEST`;
#   - the link SET, each with its target, is written to `MANIFEST.links`
#     (`<path> -> <target>`, C-sorted) BEFORE the MANIFEST, so the MANIFEST hashes
#     it: a link retargeted to a file with the same bytes, or a link to a
#     directory (which has no digest), is visible there. It is written only when
#     the tree holds at least one link, so a tree with none (the platform-free
#     tarball today) yields the same MANIFEST as before this file existed.
#   - A link whose target is absolute, or climbs out of the tree, is REFUSED: the
#     digest tools would follow it to a file of the build box and its MANIFEST
#     line would carry that file's digest, which no box could verify. The test is
#     PHYSICAL, not lexical: a lexical walk of `q/../x` is blind to a link `q`
#     in the middle (`q -> .` and `p -> q/../outside` pass it, and `p` then
#     resolves to a file beside the tree). So each target is resolved the way the
#     kernel would: from the link's own directory, `cd -P` into the target's
#     directory part and take `pwd -P`; a final component that is itself a link
#     is followed the same way (at most 40 hops, then refused, as a loop is).
#     The result must be the tree root (also `pwd -P`) or below it. The tools are
#     `cd -P` and `pwd -P` only: no `readlink -f` or `realpath -m`, which the
#     macOS leg does not have. A dangling link is judged by its directory, so one
#     whose directory exists passes, and one whose directory does not exist
#     cannot be shown to stay inside and is refused.
# Runs with the tree root as the working directory; the link path is below it.
br_link_inside() {   # <link path below the tree root> <target> -> 0 iff the target stays inside the tree
  local target="$2" ldir=. root phys base dirpart hops=0 next rel depth c
  local -a parts
  case "$target" in /*) return 1 ;; esac
  if [[ "$1" == */* ]]; then ldir="${1%/*}"; fi   # the link's own directory
  root="$(CDPATH='' cd -P . 2>/dev/null && pwd -P)" || return 1
  while :; do
    # LEXICAL rule, in addition to the physical one below: the target's own text must never
    # leave the root, at any point of its walk. A target that climbs out and re-enters by the
    # root directory's name (`../../tree/x`) stays inside physically here, but names a place
    # that a box unpacking the tarball under another directory name resolves elsewhere.
    rel="$ldir"; case "$ldir" in /*) rel="${ldir#"$root"}"; rel="${rel#/}" ;; esac
    depth=0; IFS=/ read -ra parts <<< "$rel"
    for c in "${parts[@]}"; do case "$c" in ''|.) ;; *) depth=$((depth + 1)) ;; esac; done
    IFS=/ read -ra parts <<< "$target"
    for c in "${parts[@]}"; do
      case "$c" in
        ''|.) ;;
        ..) depth=$((depth - 1)); [ "$depth" -ge 0 ] || return 1 ;;
        *) depth=$((depth + 1)) ;;
      esac
    done
    # A trailing run of slashes names the directory itself.
    while [[ "$target" == */ && "$target" != / ]]; do target="${target%/}"; done
    [ -n "$target" ] || return 1
    # Split the target into the directory to enter and the final name to test.
    base="${target##*/}"; dirpart=.
    if [[ "$target" == */* ]]; then dirpart="${target%/*}"; fi
    case "$base" in .|..) dirpart="$target"; base="" ;; esac
    phys="$(CDPATH='' cd -P -- "$ldir" 2>/dev/null && CDPATH='' cd -P -- "$dirpart" 2>/dev/null && pwd -P)" || return 1
    case "$phys" in "$root"|"$root"/*) ;; *) return 1 ;; esac
    [ -n "$base" ] || return 0                    # the target is a directory, and it is inside
    [ -L "$phys/$base" ] || return 0              # a file, or nothing there yet, in a directory inside
    hops=$((hops + 1)); [ "$hops" -le 40 ] || return 1
    next="$(readlink "$phys/$base")" || return 1
    case "$next" in /*) return 1 ;; esac
    ldir="$phys"; target="$next"
  done
}
# A newline in a link's own name (or any directory of it) would split its line in the
# `.link-names` list and in MANIFEST.links, which are read line by line: refused by name,
# as the version digest refuses a newline in a name.
BR_NL="$(printf '\n_')"; BR_NL="${BR_NL%_}"
BR_NLNAME="$( cd "$TOP" && find . -type l -path "*${BR_NL}*" -print -quit | tr '\n' '?' )"
[ -z "$BR_NLNAME" ] || die "newline in a path name: the release tree holds a symlink whose name holds a newline ($BR_NLNAME) — MANIFEST.links is read line by line and would split it"
( cd "$TOP" && find . -type l | sed 's|^\./||' | LC_ALL=C sort > "$STAGE/.link-names"
  if [ -s "$STAGE/.link-names" ]; then
    while IFS= read -r lnk; do
      br_link_inside "$lnk" "$(readlink "$lnk")" \
        || die "the release tree holds a symlink that points outside it: $lnk -> $(readlink "$lnk") — its MANIFEST line would carry a build-box file's digest"
      printf '%s -> %s\n' "$lnk" "$(readlink "$lnk")"
    done < "$STAGE/.link-names" > "$STAGE/MANIFEST.links"
    mv "$STAGE/MANIFEST.links" "$TOP/MANIFEST.links"
  fi )
( cd "$TOP" && { find . -type f
    find . -type l | while IFS= read -r lnk; do if [ -f "$lnk" ]; then printf '%s\n' "$lnk"; fi; done
  } | sed 's|^\./||' | LC_ALL=C sort > "$STAGE/.manifest-names"
  if [ -s "$STAGE/.manifest-names" ]; then
    # shellcheck disable=SC2086  # deliberate word split: see BR_SHA256 above
    tr '\n' '\0' < "$STAGE/.manifest-names" | xargs -0 $BR_SHA256
  fi
  rm -f "$STAGE/.manifest-names" ) > "$STAGE/MANIFEST"
mv "$STAGE/MANIFEST" "$TOP/MANIFEST"

# ── The artifact pair ─────────────────────────────────────────────────────
mkdir -p "$OUT_DIR"
ASSET="ccrc-$VERSION.tar.gz"
[ -z "$BUNDLE" ] || ASSET="ccrc-$VERSION-$BUNDLE.tar.gz"
TARBALL="$OUT_DIR/$ASSET"
# ── THE TARBALL MUST BE REPRODUCIBLE, and that is why this needs GNU tar ──
# `--sort=name --mtime=@0 --owner=0 --group=0` is what makes two builds of the
# same tree produce the same BYTES, which is the whole basis of `SHA256SUMS`
# being a statement about the tree rather than about the builder. BSD tar
# (libarchive, macOS's `tar`) has none of those four options — it rejects
# `--sort` outright — so a macOS builder would silently emit a DIFFERENT
# tarball for identical input: same contents, different digest, and a checksum
# that no longer means what it says.
#
# So this REFUSES rather than degrading. Downloading and verifying a release
# is a `curl` plus a platform-chosen digest check on the box (install.sh and
# `_plat_sha256_check` both switch to `shasum -a 256` on Darwin, exactly as
# BR_SHA256 above does — the earlier draft of this sentence claimed the
# verify side "stays platform-neutral", which was false twelve lines below
# the file's own Darwin switch); BUILDING
# one is a maintainer's job, and requiring the tool that makes the output
# deterministic is the honest price. `gtar` is what Homebrew's `gnu-tar`
# installs.
BR_TAR=""
if tar --version 2>/dev/null | grep -qi 'gnu tar'; then BR_TAR=tar
elif command -v gtar >/dev/null 2>&1; then BR_TAR=gtar
fi
[ -n "$BR_TAR" ] || {
  echo "build-release.sh: GNU tar is required to build a release — the archive is made reproducible with --sort/--mtime/--owner/--group, and BSD tar (macOS's) has none of them, so it would emit a different tarball for identical input. Install it: brew install gnu-tar" >&2
  exit 1
}
"$BR_TAR" --sort=name --mtime=@0 --owner=0 --group=0 -C "$TOP" -cf - . | gzip -n > "$TARBALL"
# A bundle's digest line sits beside it as `<name>.sha256` (one `sha256sum` line);
# there is no SHA256SUMS in bundle mode: that file belongs to the platform-free
# tarball and the publish job composes it.
if [ -n "$BUNDLE" ]; then
  # shellcheck disable=SC2086  # deliberate word split: see BR_SHA256 above
  ( cd "$OUT_DIR" && $BR_SHA256 "$ASSET" > "$ASSET.sha256" )
  echo "build-release.sh: wrote $TARBALL"
  echo "build-release.sh: wrote $TARBALL.sha256"
else
  # shellcheck disable=SC2086  # deliberate word split: see BR_SHA256 above
  ( cd "$OUT_DIR" && $BR_SHA256 "ccrc-$VERSION.tar.gz" > SHA256SUMS )

  echo "build-release.sh: wrote $TARBALL"
  echo "build-release.sh: wrote $OUT_DIR/SHA256SUMS"
fi
