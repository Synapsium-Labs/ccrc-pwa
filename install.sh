#!/usr/bin/env bash
# install.sh — the bootstrap, two modes, one script (stage 4, spec §3):
#   - CHECKOUT mode: this file is run as a file from a checkout (a
#     `server/package.json` beside it) and `--release` was not given. Build from
#     the checkout, then hand off to `ccrc install` (ccd/ccrc), which owns every
#     converge decision. No survey, no question: the person already has the
#     source and a toolchain.
#   - RELEASE mode: piped (`curl … | bash`), `bash -s`, a file with no
#     `server/package.json` beside it, or an explicit `--release [vX.Y.Z]`.
#     First it SURVEYS the machine (operating system, processor, package
#     manager, memory, cores, free disk, linger and the tools Overlord needs),
#     REFUSES one it does not support (by name, changing nothing), prints the
#     PLAN, and asks once (`/dev/tty`, or `--yes`). Only then does the release
#     arm act. Its privileged work (on Linux the packages and linger; on macOS
#     only Homebrew's installer) runs inside ONE `sudo` grant, asked for once:
#     root runs it directly, a passwordless `sudo` is used as it is, `--yes`
#     never asks for a password, and a terminal is asked once. On macOS
#     `brew install` runs after the grant has ended, as the person (D-9470).
#     With no grant it goes on with everything that needs none and prints the
#     administrator's commands; on Linux with packages missing, or on a Mac
#     without Homebrew, it then exits 5 before `ccrc install`. On Linux with
#     only linger missing it goes on, prints the linger command and can exit 0.
#     On a Mac with Homebrew no grant is asked, and a missing package is
#     installed as the person (when run as root it exits 5). On a Mac with Homebrew and
#     no Command Line Tools it exits
#     5 right after consent, before anything is fetched, printing
#     `xcode-select --install`. The rest: Homebrew's environment and bash on
#     macOS, the SHA256SUMS download from GitHub Releases (latest, or the
#     named tag), the asset pick (this platform's bundle when the release holds
#     exactly one for it, else the platform-free tarball), its check against
#     its own SHA256SUMS line, the extract to a staging dir, the private Node
#     the staged tree pins (~/.ccrc/node, checked against the pin's digest),
#     Claude Code's own installer when ~/.local/bin/claude is absent, one PATH
#     line in the login shell's profile, the STAGED `ccrc install`, then the
#     placed `ccrc setup` and a final `ccrc doctor`, whose exit code is the
#     bootstrap's own. No build step on the box: prebuilt dists ship in the
#     tarball.
# Flags: `-h|--help`; `--yes` (consent, consumed anywhere, never passed on to
# `ccrc install`; passed to `ccrc setup`); `--role <r>` (passed on, both modes);
# `--release [tag]`, after which every other argument passes through to the
# staged verb verbatim. Exit codes: 0 done, 1 declined, refused or a step
# failed, 2 usage error or no terminal without `--yes`, 5 waiting for an
# administrator; once the install has run, the final doctor's exit. 3 is
# `ccrc install`'s own "every step done, the closing doctor failed": CHECKOUT
# mode passes it through, RELEASE mode goes on past it to setup and its final doctor,
# and past any other exit when the staged install wrote its completed-install record
# in this run and its step marker does not name `_inst_installed`, so its spine completed (a release from before
# the exit 3 ends a completed install under a failing doctor with 1, and a closing doctor that dies by its own exit
# or a signal ends one with that code; the record says only that the spine completed).
# CHECKOUT mode touches nothing outside the checkout but what the verb
# installs; a re-run repeats `npm ci` and the builds, and the verb converges.
# RELEASE mode writes more itself: ~/.ccrc/node (the private Node),
# the profile line and ~/projects, and it runs the package manager and Claude
# Code's installer; the staged verb does the rest. Re-running is safe: the
# private Node and Claude Code are reused when already placed, SHA256SUMS and
# the bundle are fetched on every run (D-9568), and the verb converges.
# This file is held to the bash 3.2 subset (macOS /bin/bash runs it before any
# newer bash exists): server/test/bash32Helpers.ts scans it.
set -euo pipefail

# ── The release identity — ONE owner/repo pair, spelled nowhere else.
# Stage 5 de-brands it. `CCRC_RELEASE_BASE_URL` overrides the derived
# `…/releases` prefix — the deliberate test seam, and an escape hatch for a
# mirror.
CCRC_RELEASE_OWNER="Synapsium-Labs"
CCRC_RELEASE_REPO="ccrc-pwa"
# The repository's other name (overlord wave 308, the rename made safe):
# ccd/ccrc passes it to the provenance verifier beside the release source, so
# a release signed under either name verifies, and holds it equal to this
# line. This bootstrap verifies the transport checksum only and runs no
# verifier, so nothing here reads it: it is spelled here so the post-rename
# flip, which swaps it with CCRC_RELEASE_REPO, is the same edit in both files.
# shellcheck disable=SC2034  # read by ccd/ccrc's copy; held equal by the source pin
CCRC_RELEASE_ALSO_REPO="overlord"

# ── The release-host bounds — the updater's five knobs, same names, same values.
# The updater reads these from ccd/ccrc (`: "${CCRC_RELEASE_…:=…}"`); this file
# is the bootstrap and sources nothing, so it holds a COPY. install-sh.test.ts
# reds when any of the five lines differs from ccd/ccrc's. The connect and
# stall bounds ride both fetches; the total-time and size bounds ride only
# SHA256SUMS (small by design — a host that keeps sending forever is not "a
# slow but live download"), as the updater's two fetches do. A tarball gets
# no total bound: a large live transfer must be let finish.
# `--max-filesize` is enforced for a body of UNKNOWN length (no Content-Length)
# only by curl 8.4.0 and later; below that curl ignores it for such a body — its
# manual says so — and only the total bound holds.
: "${CCRC_RELEASE_CONNECT_TIMEOUT:=10}"
: "${CCRC_RELEASE_SPEED_LIMIT:=1024}"
: "${CCRC_RELEASE_SPEED_TIME:=30}"
: "${CCRC_RELEASE_SUMS_MAX_TIME:=20}"
: "${CCRC_RELEASE_SUMS_MAX_FILESIZE:=4096}"

# curl reads 0 (and a negative or non-numeric spelling) for each of these as "no
# limit" or an error, so a value is used only when it is a plain whole number
# from 1 to the updater's own ceiling; anything else falls back to the default
# with one warning line (the updater's `_upd_validate_timeout`, same sentence,
# on stderr here). The release arm's calls repeat its arguments, and
# install-sh.test.ts reds when a default or a ceiling differs from the ones
# ccd/ccrc passes.
# Indirect read and `printf -v`: no eval, and both are bash 3.1+.
_inst_validate_knob() {
  local name="$1" default="$2" what="${3:-a whole number of seconds from 1 to 3600}" max="${4:-3600}" val LC_ALL=C
  val="${!name:-}"
  if [ -z "$val" ]; then return 0; fi
  if [[ "$val" =~ ^[1-9][0-9]{0,9}$ ]] && [ "$val" -le "$max" ]; then return 0; fi
  echo "install.sh: WARN: $name='${val//[![:print:]]/?}' is not $what — using $default" >&2
  printf -v "$name" '%s' "$default"
}

# ── The URL redactor — a COPY of `_upd_redact` (ccd/ccrc), held equal by OUTPUT,
# not by text, under an install.sh-local name. It masks a URL's userinfo, a
# scheme URL's query and fragment (D-8342: what follows the '?' or '#' reads
# `[withheld]`) and the home directory. Why the text differs: this file
# runs `--release` BEFORE its bash version refusal, so the copy can run on
# macOS /bin/bash 3.2, where (as in every bash up to 4.2) a quoted replacement
# string inside "${s/pat/rep}" keeps its quotes and would print `https"://"h/r`;
# ccd/ccrc needs bash 4.4 and never meets that. So each replacement here is a
# first-occurrence cut-and-join (`${s%%"$m"*}$r${s#*"$m"}`) with no pattern
# substitution in it (an unquoted `$r` in a `${s/…/$r}` would also expand a `&`
# under bash 5.2). install-sh.test.ts runs both functions over the same inputs,
# the copy also under BASH_COMPAT=42, 40 and 32, and reds on any byte of difference.
_inst_redact() {
  local s="${1:-}" mode="${2:-}" LC_ALL=C cut="" m="" r=""
  if [ "${#s}" -gt 4096 ]; then
    local head="${s:0:4001}"
    if [[ "$head" =~ ^(.*)[[:space:]] ]]; then head="${BASH_REMATCH[1]}"; else head=""; fi
    cut="${head:+ }[cut: $(( ${#s} - ${#head} )) more bytes withheld, over the redactor's 4096-byte cap]"
    s="$head"
  fi
  local sre=':((\\?/)+)@*[^/@?#[:space:]]+@'; while [[ "$s" =~ $sre ]]; do m="${BASH_REMATCH[0]}"; r=":${BASH_REMATCH[1]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  local kre='(^|[[:space:]"'"'"'<(])(-{0,2}[A-Za-z_][A-Za-z0-9_-]*=)([^:=/?#[:space:]"'"'"'<(][^/?#[:space:]]*(:|%3[Aa])[^/?#[:space:]]*@)'; while [[ "$s" =~ $kre ]]; do m="${BASH_REMATCH[0]}"; r="${BASH_REMATCH[1]}${BASH_REMATCH[2]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  local re='(^|[[:space:]"<`])((@*[^/@?#[:space:]"<`][^/@?#[:space:]]*@)([^/@?#[:space:]]*@)*)([^/@?#[:space:]]+[/?#])'; while [[ "$s" =~ $re ]]; do m="${BASH_REMATCH[0]}"; r="${BASH_REMATCH[1]}${BASH_REMATCH[5]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  local cre='(^|[[:space:]"'"'"'<(])(([^/?#[:space:]"'"'"'<(][^/?#[:space:]]*)?(:|%3[Aa])[^/?#[:space:]]*@)'; while [[ "$s" =~ $cre ]]; do m="${BASH_REMATCH[0]}"; r="${BASH_REMATCH[1]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  local ptre='(^|[[:space:]"'"'"'<(`])((@*[^/@?#[:space:]"'"'"'<(`][^/@?#[:space:]]*@)([^/@?#[:space:]]*@)*)(([^/@?#[:space:]:]*[^/@?#[:space:]:0-9][^/@?#[:space:]:]*|\[[0-9A-Za-z:.%_~-]+\]):[0-9]+([^0-9A-Za-z.!}_~-]|$|[.!}]+([^0-9A-Za-z.!}_~-]|$)))'; while [[ "$s" =~ $ptre ]]; do m="${BASH_REMATCH[0]}"; r="${BASH_REMATCH[1]}${BASH_REMATCH[5]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  if [ "$mode" = bare-host ]; then
    local bre='(^|[[:space:]"<`])((@*[^/@?#[:space:]"<`][^/@?#[:space:]]*@)([^/@?#[:space:]]*@)*)([^/@?#[:space:])]+([/?#)]|$))'
    while [[ "$s" =~ $bre ]]; do m="${BASH_REMATCH[0]}"; r="${BASH_REMATCH[1]}${BASH_REMATCH[5]}"; s="${s%%"$m"*}$r${s#*"$m"}"; done
  fi
  local qre='(^|[^A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:(\\?/)+[^?#[:space:]"<>`]*)([?#])[^[:space:]"<>`]*' qout=""
  while [[ "$s" =~ $qre ]]; do m="${BASH_REMATCH[0]}"; qout+="${s%%"$m"*}${BASH_REMATCH[1]}${BASH_REMATCH[2]}${BASH_REMATCH[4]}[withheld]"; s="${s#*"$m"}"; done
  s="$qout$s"
  local home="${HOME:-}"
  home="${home%/}"
  if [ -n "$home" ]; then
    local seen="" out="" pre="" post="" before="" after="" left=0 right=0
    while [[ "$s" == *"$home"* ]]; do
      pre="${s%%"$home"*}"
      post="${s#*"$home"}"
      seen+="$pre"
      before="${seen: -1}"
      after="${post:0:1}"
      left=0; right=0
      case "$before" in
        ''|' '|$'\t'|$'\n'|'"'|"'"|'`'|'='|':'|'('|'['|'{'|','|';'|'<'|'>'|'|') left=1 ;;
        '/') case "$seen" in *://) left=1 ;; esac ;;
      esac
      case "$after" in
        ''|'/'|' '|$'\t'|$'\n'|'"'|"'"|':'|')') right=1 ;;
      esac
      if [ "$left" -eq 1 ] && [ "$right" -eq 1 ]; then out+="${pre}~"; else out+="${pre}${home}"; fi
      seen+="$home"
      s="$post"
    done
    s="${out}${s}"
  fi
  s+="$cut"
  printf '%s' "$s"
}

# The tarball name SHA256SUMS supplies reaches `curl -o` before any checksum is
# checked, so it is held to a rule where it is read. Prints the rule broken (or
# nothing). The length test runs FIRST so a long value is never pattern-scanned;
# counted and matched under LC_ALL=C so "bytes" and "printable ASCII" mean bytes.
# A refusal built from this names the rule, never the raw name (it may carry a
# terminal escape).
_inst_name_refusal() {
  local n="$1" LC_ALL=C
  if [ "${#n}" -gt 128 ]; then echo "is ${#n} bytes, over the 128-byte limit"; return 0; fi
  if [[ "$n" == *[^[:print:]]* ]]; then echo "is not printable ASCII"; return 0; fi
  case "$n" in
    */*) echo "has a path separator"; return 0 ;;
    *..*) echo 'has a ".."'; return 0 ;;
    ccrc-*.tar.gz) ;;
    *) echo "is no ccrc tarball (names no ccrc-*.tar.gz)"; return 0 ;;
  esac
  return 0
}

# The asset: a COPY of the updater's `_upd_pick_asset` (ccd/lib/ccrc-install-bundle.sh) with the private Node
# always on (a fresh box takes it), held equal to it by OUTPUT in install-sh.test.ts. `_inst_pick_asset <sums-file>
# <version> <line-1 name> <line-1 digest>` takes this platform's bundle `ccrc-<version>-<plat>.tar.gz` when a bundle
# is built for the platform and the sums file holds EXACTLY ONE line for that name with a 64-lowercase-hex digest;
# otherwise it keeps line 1. It sets ASSET_NAME and ASSET_SUM and prints one line either way. The platform is the
# survey's (BS_OS, BS_ARCH: Go's names), the same four `_pn_platform` knows.
_inst_pick_asset() {
  local sums="$1" ver="$2" plat="" why="" want d n cnt=0 sum=""
  ASSET_NAME="$3"; ASSET_SUM="$4"
  case "${BS_OS:-}-${BS_ARCH:-}" in
    linux-amd64|linux-arm64|darwin-arm64|darwin-amd64) plat="$BS_OS-$BS_ARCH" ;;
    *) why="unknown platform" ;;
  esac
  if [ -z "$why" ]; then
    case "$plat" in
      linux-amd64|linux-arm64|darwin-arm64) ;;
      *) why="no bundle is built for $plat" ;;
    esac
  fi
  if [ -z "$why" ]; then
    want="ccrc-$ver-$plat.tar.gz"
    while read -r d n || [ -n "$d" ]; do
      [ "${n#\*}" = "$want" ] || continue
      cnt=$((cnt + 1)); sum="$d"
    done < "$sums"
    if [ "$cnt" -ne 1 ] || ! [[ "$sum" =~ ^[0123456789abcdef]{64}$ ]]; then why="no bundle for $plat in this release"; fi
  fi
  if [ -n "$why" ]; then
    echo "install.sh: asset: $ASSET_NAME (the platform-free tarball: $why)"
    return 0
  fi
  ASSET_NAME="$want"; ASSET_SUM="$sum"
  echo "install.sh: asset: $ASSET_NAME (the $plat bundle; this box runs the private Node)"
}

# The platform's digest shim, the name the staged private-node library (ccd/lib/private-node.sh) hashes through.
# It runs the digest tool the release arm chose for its own checks (`$SUM`, set below), so the choice is made once.
_plat_sha256() { $SUM "$@"; }

usage() {
  printf '%s\n' \
    "usage: bash install.sh [--role <role>] — build this checkout and run 'ccrc install' (checkout mode, single box, localhost)" \
    "       curl -fsSL <install.sh URL> | bash -s -- [--yes] [--role <role>]" \
    "       bash install.sh --release [vX.Y.Z] [--yes] [--role <role>] [<ccrc install argument>...]" \
    "         release mode: survey this machine, print the plan, ask once, then fetch and verify a release, fetch its private Node, run 'ccrc install' and 'ccrc setup', and end with 'ccrc doctor', whose exit is this script's" \
    "  --yes             proceed with the plan without asking (release mode asks once, on the terminal; checkout mode never asks)" \
    "  --release [tag]   release mode: the newest stable release, or that tag" \
    "  --role <role>     the role 'ccrc install' installs (both, server or fleet; default both)"
}

# ── The release-mode survey, plan and consent (effortless install, spec §2.1,
# §2.2, §2.4). A bare machine has only bash, so everything here is a bash
# builtin plus the commands it probes through PATH; nothing is sourced (an
# os-release file is read line by line, never executed). Two seams for tests:
# CCRC_BOOTSTRAP_OS_RELEASE (default /etc/os-release) and CCRC_BOOTSTRAP_ROOT, a
# prefix for the absolute-path probes (proc, Homebrew, Command Line Tools).

# The bash that runs the staged `ccrc install` and the placed `ccrc`: ccd needs 4.4 or newer. The plain
# `bash` of PATH for now; on macOS `_bs_brew_env` and `_bs_brew_install` later point it at Homebrew's (they are the only
# places that change it).
BS_BASH=bash

_bs_have() { command -v "$1" >/dev/null 2>&1; }
# The completed-install record, named once (`BOX_INSTALLED_FILE` in ccd/ccrc). `ccrc install` refuses `--private-node` on a
# box where it stands (the same `-e` or symlink test), so the Node fetch and the flag follow this answer: an installed box
# keeps the Node it runs and opts in with the update verb's `--private-node`.
BS_INSTALLED_FILE="${HOME:-}/.ccrc/installed"
_bs_installed() { [ -e "$BS_INSTALLED_FILE" ] || [ -L "$BS_INSTALLED_FILE" ]; }
# The record's FILE IDENTITY (D-9573): `absent` (neither `-e` nor a symlink), else its inode number, read with `ls -di`
# (first field; the same on Linux and macOS). Every tree that writes the record writes a temp file and `mv`s it into place,
# so each write is a new inode. Absence is `_bs_installed`'s answer, so a record under a directory this user cannot
# search reads `absent`, not unreadable. rc 1 and no output when `ls` cannot read the identity of a record that tests
# present (ls fails, an empty or non-numeric field): the caller then does NOT treat the record as written. This script
# only reads the record, never writes it.
_bs_record_id() {
  local out="" id=""
  if ! _bs_installed; then echo absent; return 0; fi
  out="$(ls -di -- "$BS_INSTALLED_FILE" 2>/dev/null)" || return 1
  id="${out#"${out%%[![:space:]]*}"}"
  id="${id%%[[:space:]]*}"
  case "$id" in ''|*[!0-9]*) return 1 ;; esac
  echo "$id"
}
# Whether the record was written BY THIS RUN, from its identity before the staged install ($1) and after it ($2): present
# now, and absent before or a different inode. An identity `ls` could not read, either time, is never "written".
_bs_record_written() {
  case "$1:$2" in
    unreadable:*|*:unreadable|*:absent) return 1 ;;
  esac
  [ "$1" = absent ] || [ "$1" != "$2" ]
}
# The step marker's first line (`_upd_spine_step` in ccd/ccrc, minus its validation): the step a dead spine was in, or empty.
# `_inst_installed` writes the record first and the floor second, so a marker naming it beside a record is a floor write that died.
BS_STEP_FILE="${HOME:-}/.ccrc/install-step"
_bs_install_step() {
  local s=""
  if [ -e "$BS_STEP_FILE" ]; then { IFS= read -r s < "$BS_STEP_FILE"; } 2>/dev/null || :; fi
  printf '%s\n' "$s"
}
# Whether this process is root: one reader for the grant and for macOS's brew step.
_bs_is_root() {
  local uid=""
  if _bs_have id; then uid="$(id -u </dev/null 2>/dev/null)" || uid=""; fi
  [ "$uid" = 0 ]
}
# `yes` for BS_HAVE_<tool>; an unset or any other word is "not present".
_bs_yes() { local v="BS_HAVE_$1"; [ "${!v:-no}" = yes ]; }
# A quoted os-release value, quotes stripped.
_bs_unq() { local v="$1"; v="${v#\"}"; v="${v%\"}"; v="${v#\'}"; v="${v%\'}"; printf '%s' "$v"; }
# `_bs_ver_ge <have> <major> <minor>`: have (22.04, 9.4, 41) is at least major.minor.
_bs_ver_ge() {
  local v="$1" maj min
  maj="${v%%.*}"; min=0
  if [[ "$v" == *.* ]]; then min="${v#*.}"; min="${min%%.*}"; fi
  [[ "$maj" =~ ^[0-9]+$ ]] || return 1
  [[ "$min" =~ ^[0-9]+$ ]] || min=0
  maj=$((10#$maj)); min=$((10#$min))
  [ "$maj" -gt "$2" ] || { [ "$maj" -eq "$2" ] && [ "$min" -ge "$3" ]; }
}

# THE PACKAGE TABLE: the one place the three package lists are spelled, and the
# one place a package's repository is named when the manager's default ones lack
# it. A tool's key maps to a package per manager; the tool order per manager is
# the order of the full list. On macOS, rsync, curl, python3 and diff are the
# Command Line Tools', not brew's, so brew's list does not name them.
# @anchor bootstrap-package-table
_bs_tools_of() {
  case "$1" in
    brew) echo "git bash tmux flock jq timeout gh" ;;
    *) echo "git tmux jq rsync curl flock python3 venv diff gh" ;;
  esac
}
_bs_pkg() {
  case "$1:$2" in
    apt:flock|dnf:flock) echo util-linux ;;
    apt:venv) echo python3-venv ;;
    dnf:venv) echo python3 ;;
    apt:diff|dnf:diff) echo diffutils ;;
    brew:timeout) echo coreutils ;;
    *) echo "$2" ;;
  esac
}
# `_bs_pkg_repo <pm> <package>`: the repository a package comes from when the
# manager's default repositories lack it on this machine, or nothing. The RHEL
# family's repositories (dnf, an os-release ID other than fedora) carry no gh, so
# it comes from GitHub's own rpm repository; Fedora's carry it.
_bs_pkg_repo() {
  case "$1:$2" in
    dnf:gh) if [ "$BS_OS_ID" != fedora ]; then echo "https://cli.github.com/packages/rpm/gh-cli.repo"; fi ;;
  esac
}
# `_bs_pkg_list <pm> <yes|no>`: the manager's packages, in full-list order and
# without duplicates; with `yes`, only the ones whose tool is missing.
_bs_pkg_list() {
  local pm="$1" only_missing="$2" t p out=""
  for t in $(_bs_tools_of "$pm"); do
    if [ "$only_missing" = yes ] && _bs_yes "$t"; then continue; fi
    p="$(_bs_pkg "$pm" "$t")"
    [[ " $out " == *" $p "* ]] || out="${out:+$out }$p"
  done
  printf '%s' "$out"
}
# `_bs_repo_steps <plan|cmds>`: for each missing package whose repository
# `_bs_pkg_repo` names, the step that adds it before the install line, as a plan
# line or as the administrator's commands. Only dnf has such a row.
_bs_repo_steps() {
  local p r
  for p in $BS_MISSING_PKGS; do
    r="$(_bs_pkg_repo "$BS_PM" "$p")"
    if [ -z "$r" ]; then continue; fi
    case "$BS_PM:$1" in
      dnf:plan) echo "install.sh: plan: add the repository $p comes from: install dnf's config-manager plugin, then add $r" ;;
      dnf:cmds) printf '%s\n' "sudo dnf install -y 'dnf-command(config-manager)'" "sudo dnf config-manager --add-repo $r" ;;
    esac
  done
}

# `_bs_survey` sets plain BS_* variables and prints the one survey line.
# shellcheck disable=SC2034  # BS_HAVE_<tool> are read through indirection by _bs_yes
_bs_survey() {
  local R="${CCRC_BOOTSTRAP_ROOT:-}" f line k v t b out l re i
  local id="" idlike="" name="" ver="" raw_os="" raw_arch=""
  BS_OS=""; BS_OS_ID=""; BS_OS_VERSION=""; BS_OS_NAME=""; BS_OS_IDLIKE=""; BS_ARCH=""; BS_PM="none"
  BS_MEM_KB=0; BS_CORES=0; BS_FREE_KB=""; BS_LINGER="no"
  # A probe that could read stdin reads /dev/null instead. Piped (`curl … |
  # bash`), stdin IS the rest of this script. Today the release arm is one
  # `if … fi` that bash has parsed whole before the survey runs, so a probe
  # reading stdin would eat only the checkout arm, which release mode never
  # reaches; the redirect keeps that true for a probe called from anywhere else
  # (measured: a stub that drains stdin changes no output today, so no test can
  # hold it). `uname` reads no stdin, and shellcheck refuses the redirect there.
  raw_os="$(uname -s 2>/dev/null)" || raw_os=""
  raw_arch="$(uname -m 2>/dev/null)" || raw_arch=""
  case "$raw_os" in
    Linux) BS_OS=linux ;;
    Darwin) BS_OS=darwin ;;
    *) BS_OS="$raw_os" ;;
  esac
  case "$raw_arch" in
    x86_64|amd64) BS_ARCH=amd64 ;;
    aarch64|arm64) BS_ARCH=arm64 ;;
    *) BS_ARCH="$raw_arch" ;;
  esac

  if [ "$BS_OS" = linux ]; then
    f="${CCRC_BOOTSTRAP_OS_RELEASE:-/etc/os-release}"
    if [ -r "$f" ]; then
      while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
          ID=*) id="$(_bs_unq "${line#ID=}")" ;;
          ID_LIKE=*) idlike="$(_bs_unq "${line#ID_LIKE=}")" ;;
          NAME=*) name="$(_bs_unq "${line#NAME=}")" ;;
          PRETTY_NAME=*) [ -n "$name" ] || name="$(_bs_unq "${line#PRETTY_NAME=}")" ;;
          VERSION_ID=*) ver="$(_bs_unq "${line#VERSION_ID=}")" ;;
        esac
      done < "$f"
    fi
    BS_OS_ID="$id"; BS_OS_IDLIKE="$idlike"; BS_OS_VERSION="$ver"; BS_OS_NAME="${name:-${id:-Linux}}"
    for t in apt-get dnf pacman zypper apk; do
      if _bs_have "$t"; then
        if [ "$t" = apt-get ]; then BS_PM=apt; else BS_PM="$t"; fi
        break
      fi
    done
    if [ -r "$R/proc/meminfo" ]; then
      while read -r k v _; do
        if [ "$k" = "MemTotal:" ]; then
          if [[ "$v" =~ ^[0-9]+$ ]]; then BS_MEM_KB="$v"; fi
          break
        fi
      done < "$R/proc/meminfo" || true
    fi
    if [ -r "$R/proc/cpuinfo" ]; then
      BS_CORES=0
      while IFS= read -r l || [ -n "$l" ]; do
        case "$l" in processor*) BS_CORES=$((BS_CORES + 1)) ;; esac
      done < "$R/proc/cpuinfo"
    fi
    local u="${USER:-}"
    if [ -z "$u" ] && _bs_have id; then u="$(id -un </dev/null 2>/dev/null)" || u=""; fi
    BS_USER="$u"
    if [ -n "$u" ] && _bs_have loginctl; then
      out="$(loginctl show-user "$u" -p Linger </dev/null 2>/dev/null)" || out=""
      if [ "$out" = "Linger=yes" ]; then BS_LINGER=yes; fi
    fi
  elif [ "$BS_OS" = darwin ]; then
    BS_OS_ID=macos; BS_OS_NAME=macOS; BS_PM=brew; BS_LINGER="n/a"; BS_USER="${USER:-}"
    out="$(sw_vers -productVersion </dev/null 2>/dev/null)" || out=""
    BS_OS_VERSION="$out"
    out="$(sysctl -n hw.memsize </dev/null 2>/dev/null)" || out=""
    if [[ "$out" =~ ^[0-9]+$ ]]; then BS_MEM_KB=$((out / 1024)); fi
    out="$(sysctl -n hw.ncpu </dev/null 2>/dev/null)" || out=""
    if [[ "$out" =~ ^[0-9]+$ ]]; then BS_CORES="$out"; fi
    BS_HAVE_brew=no
    if _bs_have brew || [ -x "$R/opt/homebrew/bin/brew" ] || [ -x "$R/usr/local/bin/brew" ]; then BS_HAVE_brew=yes; fi
    # A bash 4.4 or newer: Homebrew's, by its two prefixes, then the one on PATH.
    BS_HAVE_bash=no
    re='version ([0-9]+)\.([0-9]+)'
    for b in "$R/opt/homebrew/bin/bash" "$R/usr/local/bin/bash" "$(command -v bash 2>/dev/null || true)"; do
      if [ -z "$b" ] || [ ! -x "$b" ]; then continue; fi
      out="$("$b" --version </dev/null 2>/dev/null)" || out=""
      l="${out%%$'\n'*}"
      if [[ "$l" =~ $re ]]; then
        if [ "${BASH_REMATCH[1]}" -gt 4 ] || { [ "${BASH_REMATCH[1]}" -eq 4 ] && [ "${BASH_REMATCH[2]}" -ge 4 ]; }; then
          BS_HAVE_bash=yes; break
        fi
        BS_HAVE_bash=old
      fi
    done
    BS_HAVE_timeout=no
    if _bs_have timeout || _bs_have gtimeout; then BS_HAVE_timeout=yes; fi
    BS_HAVE_clt=no
    if [ -d "$R/Library/Developer/CommandLineTools" ]; then BS_HAVE_clt=yes; fi
  fi

  # The second line of `df -Pk $HOME`, its fourth field.
  out="$(df -Pk "${HOME:-/}" </dev/null 2>/dev/null)" || out=""
  if [ -n "$out" ]; then
    i=0
    while IFS= read -r l || [ -n "$l" ]; do
      i=$((i + 1))
      if [ "$i" -eq 2 ]; then
        read -r _ _ _ k _ <<< "$l" || true
        if [[ "$k" =~ ^[0-9]+$ ]]; then BS_FREE_KB="$k"; fi
        break
      fi
    done <<< "$out"
  fi

  for t in git tmux jq rsync curl flock python3 diff gh; do
    if _bs_have "$t"; then printf -v "BS_HAVE_$t" '%s' yes; else printf -v "BS_HAVE_$t" '%s' no; fi
  done
  # The venv probe RUNS python3, so it runs on Linux only: on a Mac without the
  # Command Line Tools, /usr/bin/python3 is Apple's shim, and running it opens
  # the "install developer tools" dialog before anyone consented. brew's list
  # has no venv row, so nothing on darwin reads the answer. It runs in isolated
  # mode (-I: no current directory on the import path, no user site, no PYTHON*
  # variables), so a venv.py in the directory the person ran this from is never
  # imported before consent.
  BS_HAVE_venv=no
  if [ "$BS_OS" = linux ] && _bs_have python3 \
    && python3 -I -c 'import venv, ensurepip' </dev/null >/dev/null 2>&1; then BS_HAVE_venv=yes; fi

  BS_MISSING_PKGS=""
  case "$BS_PM" in apt|dnf|brew) BS_MISSING_PKGS="$(_bs_pkg_list "$BS_PM" yes)" ;; esac

  local free_txt=unknown
  if [ -n "$BS_FREE_KB" ]; then free_txt="$((BS_FREE_KB / 1024))"; fi
  echo "install.sh: survey: ${BS_OS_NAME}${BS_OS_VERSION:+ $BS_OS_VERSION} ($BS_OS-$BS_ARCH), package manager $BS_PM, $((BS_MEM_KB / 1024)) MiB memory, $BS_CORES cores, $free_txt MiB free on the home file system, linger $BS_LINGER"
}

# Refuse a machine this installer does not support, by name, changing nothing.
_bs_refuse() {
  local what="" needs="" supported
  supported="supported: Ubuntu 22.04+, Debian 12+, Fedora 40+, RHEL-family 9+ (dnf), macOS 14+ (Apple silicon or Intel)"
  case "$BS_OS" in
    darwin)
      _bs_ver_ge "$BS_OS_VERSION" 14 0 || what="macOS $BS_OS_VERSION" ;;
    linux)
      local want_pm="" min_maj=0 min_min=0 fam=""
      case "$BS_OS_ID" in
        ubuntu) fam=ok; want_pm=apt; min_maj=22; min_min=4 ;;
        debian) fam=ok; want_pm=apt; min_maj=12 ;;
        fedora) fam=ok; want_pm=dnf; min_maj=40 ;;
        rhel|rocky|almalinux|centos) fam=ok; want_pm=dnf; min_maj=9 ;;
        *) if [[ " $BS_OS_IDLIKE " == *" rhel "* ]]; then fam=ok; want_pm=dnf; min_maj=9; fi ;;
      esac
      if [ "$fam" != ok ] || [ "$BS_PM" != "$want_pm" ]; then
        what="$BS_OS_NAME ($BS_OS_ID, package manager $BS_PM)"
      elif ! _bs_ver_ge "$BS_OS_VERSION" "$min_maj" "$min_min"; then
        what="$BS_OS_NAME $BS_OS_VERSION"
      fi ;;
    *) what="the operating system ${BS_OS:-(unknown)}" ;;
  esac
  if [ -z "$what" ]; then
    case "$BS_ARCH" in amd64|arm64) ;; *) what="the processor ${BS_ARCH:-(unknown)}" ;; esac
  fi
  if [ -n "$what" ]; then
    # The package table's full list for this manager; for one it has no column
    # (pacman, zypper, apk, none), the table's tool names.
    needs="$(_bs_pkg_list "$BS_PM" no)"
    echo "install.sh: refused: $what is not supported — $supported" >&2
    echo "install.sh: Overlord needs: $needs" >&2
    exit 1
  fi
  if [ -n "$BS_FREE_KB" ] && [ "$BS_FREE_KB" -lt 3145728 ]; then
    echo "install.sh: refused: $((BS_FREE_KB / 1024)) MiB free on the home file system, and the install needs at least 3072 MiB — nothing on this box was changed" >&2
    exit 1
  fi
}

# The plan: everything that would happen, before any of it does.
_bs_plan() {
  local t present="" who="${BS_USER:-}" ver="${RELEASE_TAG:-latest}"
  if [ "$BS_OS" = darwin ]; then
    if [ "$BS_HAVE_clt" != yes ]; then echo "install.sh: plan: install the Xcode Command Line Tools (xcode-select --install)"; fi
    if [ "$BS_HAVE_brew" != yes ]; then echo "install.sh: plan: install Homebrew with its official installer"; fi
  fi
  if [ -n "$BS_MISSING_PKGS" ]; then
    _bs_repo_steps plan
    echo "install.sh: plan: install with $BS_PM: $BS_MISSING_PKGS"
  fi
  if [ "$BS_LINGER" = no ]; then
    [ -n "$who" ] || who='$(id -un)'
    echo "install.sh: plan: enable linger for $who ($(_bs_linger_cmd "${BS_USER:-}"))"
  fi
  if _bs_installed; then
    echo "install.sh: plan: leave alone: the Node this box runs (an installed box opts in to the private Node with: ccrc update --private-node)"
  else
    echo "install.sh: plan: fetch the private Node the release pins into ~/.ccrc/node"
  fi
  if [ -x "$HOME/.local/bin/claude" ]; then
    echo "install.sh: plan: leave alone: Claude Code (~/.local/bin/claude is already there)"
  else
    echo "install.sh: plan: install Claude Code with its official installer (~/.local/bin/claude is not there)"
  fi
  _bs_profile_file
  if [ -n "$PROFILE_UNREAD" ]; then
    echo "install.sh: plan: add Overlord's PATH to $PROFILE_SHOW ($PROFILE_UNREAD may not read it; add ~/.local/bin to its PATH yourself)"
  else
    echo "install.sh: plan: add Overlord's PATH to $PROFILE_SHOW (a new terminal reads it)"
  fi
  if [ ! -d "$HOME/projects" ]; then echo "install.sh: plan: create ~/projects"; fi
  echo "install.sh: plan: fetch and verify the release ($ver), then run ccrc install, ccrc setup and a final ccrc doctor"
  for t in git tmux jq rsync curl flock python3 diff gh; do
    if _bs_yes "$t"; then present="${present:+$present }$t"; fi
  done
  if [ -n "$present" ]; then
    echo "install.sh: plan: leave alone: $present and any Node already on this machine"
  else
    echo "install.sh: plan: leave alone: any Node already on this machine"
  fi
}

# One question, on the terminal, or `--yes`. A piped run with no terminal and no
# `--yes` stops here, changing nothing.
_bs_consent() {
  local ans=""
  if [ "$YES" = true ]; then
    echo "install.sh: --yes: proceeding with this plan"
    return 0
  fi
  # `true`, not `:`: a failed redirection on a special builtin ends a POSIX-mode
  # shell before the sentence below is printed.
  if ! { true < /dev/tty; } 2>/dev/null; then
    echo "install.sh: no terminal to ask on — run again with --yes to proceed without a terminal" >&2
    exit 2
  fi
  printf 'install.sh: proceed with this plan? [y/N] ' > /dev/tty
  read -r ans < /dev/tty || ans=""
  case "$ans" in
    y|Y|yes|Yes|YES) return 0 ;;
  esac
  echo "install.sh: declined — nothing on this box was changed" >&2
  exit 1
}

# The header of a stop that hands the person commands to run (exit 5): one shape for every such stop.
_bs_stop_header() {
  echo "install.sh: waiting for an administrator to install the packages — run this, then run the install command again:" >&2
}

# F1: a Mac that has Homebrew and not the Command Line Tools stops here, right after consent, before the staging directory
# and before any fetch. Homebrew's own installer installs the Tools when Homebrew is absent (that path is the one below);
# with Homebrew present nothing below does, and `xcode-select --install` opens a dialog only the person can answer. It
# prints that one line and no `brew install`: the re-run installs the missing formulas, as the person. One decision.
_bs_tools_stop() {
  if [ "$BS_OS" != darwin ] || [ "$BS_HAVE_brew" != yes ] || [ "$BS_HAVE_clt" = yes ]; then return 0; fi
  _bs_stop_header
  echo "  xcode-select --install" >&2
  exit 5
}

# A2: the `sudo loginctl enable-linger` command a person pastes (the plan, the administrator stop and the closing line all
# print this one). A real name is ONE word, single-quoted, an embedded single quote written as '\'' (a directory-service name
# can carry a backslash, which an unquoted paste loses). With the user unknown the placeholder `$(id -un)` is double-quoted,
# so it still expands when pasted. Parameter expansion only: bash 3.2, no external tool.
_bs_linger_cmd() {
  local rest="${1:-}" out="" head q="'"
  if [ -z "$rest" ]; then printf '%s' 'sudo loginctl enable-linger "$(id -un)"'; return 0; fi
  while [[ "$rest" == *"$q"* ]]; do
    head="${rest%%"$q"*}"
    out="$out$head$q\\$q$q"
    rest="${rest#*"$q"}"
  done
  printf '%s' "sudo loginctl enable-linger '$out$rest'"
}

# The Homebrew prefix to print in a command the person pastes, never the fixture root: the prefix whose own brew exists
# (`_bs_brew_prefix`'s order, /opt/homebrew first), else the one Homebrew's installer picks for this machine.
_bs_brew_prefix_printed() {
  local R="${CCRC_BOOTSTRAP_ROOT:-}"
  if [ -x "$R/opt/homebrew/bin/brew" ]; then printf '%s' /opt/homebrew
  elif [ -x "$R/usr/local/bin/brew" ]; then printf '%s' /usr/local
  elif [ "$BS_ARCH" = arm64 ]; then printf '%s' /opt/homebrew
  else printf '%s' /usr/local
  fi
}

# Packages need an administrator: print the commands and stop (exit 5), nothing
# changed. The person runs them, then runs the install command again.
_bs_admin_stop() {
  local cmds=()
  if [ "$BS_OS" = darwin ]; then
    if [ "$BS_HAVE_clt" != yes ]; then cmds+=("xcode-select --install"); fi
    if [ "$BS_HAVE_brew" != yes ]; then
      cmds+=('/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"')
    fi
  fi
  if [ -n "$BS_MISSING_PKGS" ]; then
    local steps line
    steps="$(_bs_repo_steps cmds)"
    if [ -n "$steps" ]; then
      while IFS= read -r line; do cmds+=("$line"); done <<< "$steps"
    fi
    case "$BS_PM" in
      apt) cmds+=("sudo apt-get update && sudo apt-get install -y $BS_MISSING_PKGS") ;;
      dnf) cmds+=("sudo dnf install -y $BS_MISSING_PKGS") ;;
      brew)
        # A1: `brew` is not on PATH until Homebrew's own next step runs (on Apple silicon it lives in /opt/homebrew/bin), so
        # a person who pastes these lines as printed needs that step between the installer and `brew install`. Single
        # quotes: the line is printed, never run here, and its `$(` and `)` stay literal.
        if ! _bs_have brew; then cmds+=('eval "$('"$(_bs_brew_prefix_printed)"'/bin/brew shellenv)"'); fi
        cmds+=("brew install $BS_MISSING_PKGS") ;;
    esac
  fi
  if [ "${#cmds[@]}" -eq 0 ]; then return 0; fi
  if [ "$BS_LINGER" = no ]; then cmds+=("$(_bs_linger_cmd "${BS_USER:-}")"); fi
  _bs_stop_header
  local c
  for c in "${cmds[@]}"; do echo "  $c" >&2; done
  exit 5
}

# ── The privilege half (effortless install wave 8). ONE decision, made once: `_bs_grant` sets SUDO_MODE to `root`
# (commands run directly), `sudo` (a passwordless sudo, or one the person just unlocked) or `none`, and SUDO to the
# word that goes before a privileged command (`sudo`, or empty). It is called only when something needs privilege, so
# a run that needs none makes no sudo call of any kind, not even a probe.
SUDO_MODE=none
SUDO=""
SUDO_KEEP=""
# `true` while a `sudo` credential this run created or used may still be cached: `_bs_grant_end` drops it, and the EXIT
# trap runs the same function, so a failed package step or a Ctrl-C ends the grant in that one place.
SUDO_LIVE=false
_bs_grant() {
  local need="the packages and linger need an administrator"
  SUDO_MODE=none; SUDO=""
  if _bs_is_root; then SUDO_MODE=root; return 0; fi
  if ! _bs_have sudo; then return 0; fi
  # What needs the administrator: on macOS only Homebrew's installer does (D-9470), so the grant is asked for only then.
  if [ "$BS_OS" = darwin ]; then need="Homebrew's installer needs an administrator"; fi
  if sudo -n true </dev/null >/dev/null 2>&1; then
    SUDO_MODE=sudo; SUDO=sudo; SUDO_LIVE=true
  elif [ "$YES" != true ] && { true < /dev/tty; } 2>/dev/null; then
    echo "install.sh: $need — sudo asks for your password once"
    if sudo -v < /dev/tty; then
      SUDO_MODE=sudo; SUDO=sudo; SUDO_LIVE=true
    else
      echo "install.sh: sudo gave no grant — going on without one"
    fi
  fi
  # `--yes` stops here with mode none: it uses sudo only without a password (spec §2.4).
  if [ "$SUDO_MODE" = sudo ]; then
    # Keep the grant alive for the run. ALL the loop's stdio goes to /dev/null: a background child that held the
    # script's stdout would keep a caller's pipe open after the script ended. It sleeps first, so a PATH without
    # `sleep` ends it at once; the EXIT trap kills it.
    while kill -0 $$ 2>/dev/null && sleep 50; do sudo -n true; done </dev/null >/dev/null 2>&1 &
    SUDO_KEEP=$!
  fi
}

# The grant ends with the privileged block: the keep-alive is killed (its pid cleared, so the EXIT trap never kills a
# recycled one) and `sudo -k` drops the cached credential. Claude Code's installer, the staged install and everything
# after run with no live grant of ours. A standing passwordless sudo rule is not ours to end: under one those children
# can still run sudo without a prompt (this script makes no sudo call after the packages step). Mode root has no grant
# to end.
_bs_grant_end() {
  if [ -n "$SUDO_KEEP" ]; then
    kill "$SUDO_KEEP" 2>/dev/null || :
    SUDO_KEEP=""
  fi
  if [ "$SUDO_LIVE" = true ]; then
    SUDO_LIVE=false
    sudo -k </dev/null >/dev/null 2>&1 || :
  fi
}

# A package step failed: say which, and stop. Nothing after the package step has run.
_bs_pkg_fail() {
  echo "install.sh: $1 failed (exit $2) — nothing after the package step ran" >&2
  exit 1
}
# `_bs_pkg_run <manager> <command…>`: print it, run it with stdin from /dev/null, stop on a failure.
_bs_pkg_run() {
  local mgr="$1"
  shift
  echo "install.sh: running: $*"
  "$@" </dev/null || _bs_pkg_fail "$mgr" "$?"
}
# One release-host fetch to a file, the release arm's own flags (the knobs are judged before this is called).
_bs_fetch() {
  curl -g -fsSL --connect-timeout "$CCRC_RELEASE_CONNECT_TIMEOUT" \
    --speed-limit "$CCRC_RELEASE_SPEED_LIMIT" --speed-time "$CCRC_RELEASE_SPEED_TIME" \
    -o "$2" "$1" </dev/null
}

# Homebrew's prefix: `brew --prefix` when brew is on PATH, else the prefix whose own brew exists, else the Intel one.
_bs_brew_prefix() {
  local R="${CCRC_BOOTSTRAP_ROOT:-}" p=""
  if _bs_have brew; then p="$(brew --prefix </dev/null 2>/dev/null)" || p=""; fi
  if [ -z "$p" ]; then
    if [ -x "$R/opt/homebrew/bin/brew" ]; then p="$R/opt/homebrew"; else p="$R/usr/local"; fi
  fi
  printf '%s' "$p"
}

# The packages and linger, inside the grant (modes root and sudo only). $SUDO is `sudo` or empty.
_bs_packages() {
  local p r who="" url
  case "$BS_PM" in
    apt)
      if [ -n "$BS_MISSING_PKGS" ]; then
        # shellcheck disable=SC2086  # $SUDO is a word or nothing; the package list is words
        _bs_pkg_run apt-get $SUDO apt-get update
        # No DEBIAN_FRONTEND: `-y` answers apt's own prompt. With no terminal, `-y` and stdin from /dev/null leave debconf
        # nothing to ask on, so each question takes its default and the install does not wait. On a run from a terminal, a
        # package question (debconf's, or Ubuntu's needrestart) would show on that terminal and wait for the person, which
        # the dropped variable used to suppress. Setting the variable costs a command: `sudo NAME=value` is refused by
        # sudoers without SETENV, `sudo env NAME=value` by a command-limited rule that lists apt-get and not env, and a
        # variable set before `sudo` is dropped by its env_reset.
        echo "install.sh: running: ${SUDO:+$SUDO }apt-get install -y $BS_MISSING_PKGS"
        # shellcheck disable=SC2086
        $SUDO apt-get install -y $BS_MISSING_PKGS </dev/null || _bs_pkg_fail apt-get "$?"
      fi ;;
    dnf)
      if [ -n "$BS_MISSING_PKGS" ]; then
        for p in $BS_MISSING_PKGS; do
          r="$(_bs_pkg_repo "$BS_PM" "$p")"
          if [ -z "$r" ]; then continue; fi
          # shellcheck disable=SC2086
          _bs_pkg_run dnf $SUDO dnf install -y 'dnf-command(config-manager)'
          # shellcheck disable=SC2086
          _bs_pkg_run dnf $SUDO dnf config-manager --add-repo "$r"
        done
        # shellcheck disable=SC2086
        _bs_pkg_run dnf $SUDO dnf install -y $BS_MISSING_PKGS
      fi ;;
    brew)
      # Homebrew itself first when it is absent. Its installer needs an administrator (it uses the grant cached above)
      # and installs the Command Line Tools itself; consent was given. It never runs under sudo, and neither does brew.
      if [ "$BS_HAVE_brew" != yes ]; then
        url="${CCRC_BREW_INSTALLER_URL:-https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh}"
        echo "install.sh: fetching Homebrew's installer $(_inst_redact "$url") …"
        _bs_fetch "$url" "$STAGING/brew-install.sh" \
          || { echo "install.sh: download failed: $(_inst_redact "$url") (Homebrew's installer) — nothing after the package step ran" >&2; exit 1; }
        echo "install.sh: running: NONINTERACTIVE=1 bash <Homebrew's installer>"
        NONINTERACTIVE=1 bash "$STAGING/brew-install.sh" </dev/null || _bs_pkg_fail "Homebrew's installer" "$?"
      fi ;;
  esac
  if [ "$BS_LINGER" = no ]; then
    who="${BS_USER:-}"
    if [ -z "$who" ] && _bs_have id; then who="$(id -un </dev/null 2>/dev/null)" || who=""; fi
    if [ -z "$who" ]; then
      echo "install.sh: linger stays off: this box does not say who you are, so no user to enable it for" >&2
    else
      echo "install.sh: running: ${SUDO:+$SUDO }loginctl enable-linger $who"
      # shellcheck disable=SC2086
      $SUDO loginctl enable-linger "$who" </dev/null \
        || echo "install.sh: loginctl enable-linger $who failed — linger stays off; the final doctor shows the command" >&2
    fi
  fi
}

# macOS: Homebrew's environment, needing no privilege. Its `shellenv` puts the prefix's bin first on PATH, and the
# prefix's bash (4.4 or newer; the PATH one is 3.2) runs everything after this. Linux keeps the PATH bash.
_bs_brew_env() {
  local p
  if [ "$BS_OS" != darwin ]; then return 0; fi
  p="$(_bs_brew_prefix)"
  if [ -x "$p/bin/brew" ]; then
    eval "$("$p/bin/brew" shellenv)"
    if [ -x "$p/bin/bash" ]; then BS_BASH="$p/bin/bash"; fi
  fi
}

# D-9470: on macOS `brew install` needs no privilege (brew refuses root), so the sudo grant is asked for only when Homebrew
# itself is absent (its installer needs an administrator; the Tools stop, `_bs_tools_stop`, is kept ahead of it). The
# missing formulas are installed HERE, after the grant has ended and Homebrew's environment is exported, as the person, in
# modes `sudo` and `none`. Run as root it does not run (brew refuses root): the run stops with exit 5 and the line for a
# non-root user. With Homebrew absent and no grant, the no-sudo stop (below) prints the installer line and this line
# later, after the Node, Claude Code and the profile line, so nothing runs here.
_bs_brew_install() {
  local p
  if [ "$BS_OS" != darwin ] || [ -z "$BS_MISSING_PKGS" ]; then return 0; fi
  if [ "$BS_HAVE_brew" != yes ] && [ "$SUDO_MODE" = none ]; then return 0; fi
  if [ "$SUDO_MODE" = root ] || _bs_is_root; then
    echo "install.sh: Homebrew refuses to run as root — run this as a regular user, then run the install command again:" >&2
    echo "  brew install $BS_MISSING_PKGS" >&2
    exit 5
  fi
  p="$(_bs_brew_prefix)"
  # shellcheck disable=SC2086
  _bs_pkg_run brew "$p/bin/brew" install $BS_MISSING_PKGS
  # a bash 4.4 or newer may have just arrived: the prefix's one runs everything after this
  if [ -x "$p/bin/bash" ]; then BS_BASH="$p/bin/bash"; fi
}

# The profile line, written once (a login shell reads it, so a new terminal finds ccrc). The file is the login shell's
# first: zsh, ~/.zprofile; bash, the first of ~/.bash_profile and ~/.bash_login that exists (a login bash reads only
# that one, and ~/.profile never when one exists), else an existing ~/.profile (a new ~/.bash_profile would shadow it),
# else ~/.bash_profile on macOS and ~/.profile on Linux; any other shell ~/.profile. A login shell other than bash, zsh,
# sh, dash or ksh (fish, say) may not read ~/.profile: PROFILE_UNREAD names it, and the plan and the run say so. The
# marker line is looked for first. Only when it is present are the lines it wants matched as whole lines, anywhere in the
# file, so a re-run adds only the wanted lines the file lacks. The lines it wants are the PATH line, and on a Mac with
# Homebrew the `shellenv` line before it. A profile that holds one of them WITHOUT the marker (the PATH line a person
# wrote by hand, say) gets the marker and every line it wants appended, so that line then stands twice; it is harmless.
# Compared with a `read` loop: a bare box may have no grep.
_bs_profile_file() {
  local base="${SHELL:-}" f="" rest
  base="${base##*/}"
  [ -n "$base" ] || base=bash
  PROFILE_UNREAD=""
  case "$base" in
    zsh) f="$HOME/.zprofile" ;;
    bash)
      if [ -f "$HOME/.bash_profile" ]; then f="$HOME/.bash_profile"
      elif [ -f "$HOME/.bash_login" ]; then f="$HOME/.bash_login"
      elif [ -f "$HOME/.profile" ]; then f="$HOME/.profile"
      elif [ "$BS_OS" = darwin ]; then f="$HOME/.bash_profile"
      else f="$HOME/.profile"
      fi ;;
    sh|dash|ksh) f="$HOME/.profile" ;;
    *) f="$HOME/.profile"; PROFILE_UNREAD="$base" ;;
  esac
  rest="${f#"$HOME"/}"
  PROFILE_FILE="$f"
  # shellcheck disable=SC2088  # the literal `~/` is the display form, never expanded
  PROFILE_SHOW="~/$rest"
}
# The one chooser of the file: the plan names it before consent and step 7 writes it.
_bs_profile() {
  local f="" marker="# added by the Overlord installer" bp="" l="" have_marker=false nonl=false
  local want=() add=() one found
  _bs_profile_file
  f="$PROFILE_FILE"
  if [ "$BS_OS" = darwin ]; then
    bp="$(_bs_brew_prefix)"
    if [ -x "$bp/bin/brew" ]; then want+=('eval "$('"$bp"'/bin/brew shellenv)"'); fi
  fi
  want+=('export PATH="$HOME/.local/bin:$PATH"')
  if [ -f "$f" ] && [ -r "$f" ]; then
    while IFS= read -r l || { [ -n "$l" ] && nonl=true; }; do
      if [ "$l" = "$marker" ]; then have_marker=true; fi
    done < "$f"
  fi
  for one in "${want[@]}"; do
    found=false
    if [ "$have_marker" = true ] && [ -f "$f" ]; then
      while IFS= read -r l || [ -n "$l" ]; do
        if [ "$l" = "$one" ]; then found=true; fi
      done < "$f"
    fi
    if [ "$found" = false ]; then add+=("$one"); fi
  done
  if [ -n "$PROFILE_UNREAD" ]; then
    echo "install.sh: $PROFILE_UNREAD may not read $PROFILE_SHOW, so add ~/.local/bin to its PATH yourself"
  fi
  if [ "${#add[@]}" -eq 0 ]; then return 0; fi
  # M4: a profile that cannot be written (read-only, a link into a read-only store) is told about, never an abort. The
  # test is the POSITIVE form of `if`: bash 5.3 reads a failed redirection on a group under `if !` as success.
  if {
    if [ "$nonl" = true ]; then echo; fi
    if [ "$have_marker" = false ]; then echo "$marker"; fi
    printf '%s\n' "${add[@]}"
  } 2>/dev/null >> "$f"; then
    echo "install.sh: added Overlord's PATH to $PROFILE_SHOW (a new terminal reads it)"
  else
    local joined="" w
    for w in "${add[@]}"; do joined="${joined:+$joined; }$w"; done
    echo "install.sh: could not write $PROFILE_SHOW — add these lines to it yourself: $joined"
  fi
}

# `cmd_install`'s argument loop (ccd/ccrc), one layer up: an install that
# half-ran because argument 2 was a typo is worse than one that did not
# start, and install.sh is now the OUTERMOST entry point a new operator
# types — so it must refuse an argument it does not understand rather than
# silently discard it and run a full install anyway. `--release` breaks out:
# every later argument belongs to the staged `ccrc install`, whose own loop
# applies the same discipline one layer down. `--yes` is this file's own word
# and is consumed wherever it stands; PASS is what the verb receives, in order.
# Empty arrays are fatal under `set -u` before bash 4.4, so PASS is only ever
# expanded as ${PASS[@]+"${PASS[@]}"}.
RELEASE_MODE=false
RELEASE_TAG=""
YES=false
PASS=()
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --yes) YES=true; shift ;;
    --role)
      if [ $# -lt 2 ]; then echo "install.sh: --role needs a value" >&2; usage >&2; exit 2; fi
      PASS+=(--role "$2"); shift 2 ;;
    --release)
      RELEASE_MODE=true; shift
      if [ $# -gt 0 ] && [[ "$1" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then RELEASE_TAG="$1"; shift; fi
      while [ $# -gt 0 ]; do
        if [ "$1" = --yes ]; then YES=true; else PASS+=("$1"); fi
        shift
      done ;;
    *) echo "install.sh: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# THE MODE. Checkout only when this is a real file whose directory holds
# `server/package.json` and `--release` was not asked for; a pipe has no
# BASH_SOURCE, and the directory is never entered then.
MODE=release
BS_SRC="${BASH_SOURCE[0]:-}"
if [ "$RELEASE_MODE" != true ] && [ -n "$BS_SRC" ] && [ -f "$BS_SRC" ]; then
  HERE="$BS_SRC"; [[ "$HERE" == */* ]] || HERE="./$HERE"
  ROOT="$(cd "${HERE%/*}" 2>/dev/null && pwd)" || ROOT=""
  if [ -n "$ROOT" ] && [ -f "$ROOT/server/package.json" ]; then MODE=checkout; fi
fi

if [ "$MODE" = release ]; then
  # Survey, refuse, plan, consent: all before a byte is fetched or written.
  _bs_survey
  _bs_refuse
  _bs_plan
  _bs_consent
  _bs_tools_stop

  BASE="${CCRC_RELEASE_BASE_URL:-https://github.com/$CCRC_RELEASE_OWNER/$CCRC_RELEASE_REPO/releases}"
  # The release paths are appended to the base, so a query or a fragment swallows
  # them (the updater's `_upd_base_ok` refuses the same base, D-8342). The sentence
  # names the variable and never the value: a query can carry a token.
  case "$BASE" in
    *'?'*|*'#'*)
      echo "install.sh: CCRC_RELEASE_BASE_URL holds a query or a fragment, so the release paths cannot be appended to it — refusing" >&2
      exit 1 ;;
  esac
  if [ -n "$RELEASE_TAG" ]; then URL_DIR="$BASE/download/$RELEASE_TAG"; else URL_DIR="$BASE/latest/download"; fi

  # Only the two fetches below read a knob, so only this arm judges one, before
  # the first of them, as the updater's `_upd_resolve` does: a bad value is no
  # warning of `--help`'s or a checkout install's.
  _inst_validate_knob CCRC_RELEASE_CONNECT_TIMEOUT 10
  _inst_validate_knob CCRC_RELEASE_SPEED_LIMIT 1024 \
    'a whole number of bytes/second from 1 to 100000000' 100000000
  _inst_validate_knob CCRC_RELEASE_SPEED_TIME 30
  _inst_validate_knob CCRC_RELEASE_SUMS_MAX_TIME 20
  _inst_validate_knob CCRC_RELEASE_SUMS_MAX_FILESIZE 4096 \
    'a whole number of bytes from 1 to 1048576' 1048576

  # AN EXPLICIT TEMPLATE, because BSD `mktemp` IGNORES `$TMPDIR` when given
  # none — measured: macOS answers inside its own per-user Darwin temp dir
  # while GNU honours the variable. This is the directory the vendor installers
  # and a release tarball are downloaded into and extracted from, so an operator
  # who points TMPDIR at a volume with room, or at a directory they control, must
  # not be silently overruled. Made after consent and the refusal of a bad base
  # (nothing is written before them) and before the first fetch of any kind.
  STAGING="$(mktemp -d "${TMPDIR:-/tmp}/ccrc.XXXXXXXXXX")"
  # `|| :` — the fixture harness PATH may lack rm or kill's target; a failed
  # cleanup must never override the exit code (set -e in an EXIT trap does).
  # Every exit below goes through this trap, so a failed or TAMPERED download
  # never lingers in /tmp, the staged tree is removed once `ccrc install` has
  # returned (the run does not exec into it), and the `sudo` keep-alive loop
  # (SUDO_KEEP, set by `_bs_grant`) is ended with the cached `sudo` credential (M2: `_bs_grant_end` is the one place that
  # does both, idempotent, so a failed package step or a Ctrl-C leaves no grant behind).
  trap '_bs_grant_end || :; rm -rf "$STAGING" 2>/dev/null || :' EXIT

  # ── STEPS 1 TO 3: PRIVILEGE. Only a run that needs it asks: missing packages, linger off (Linux), or macOS without
  # Homebrew (its installer needs an administrator). One decision, then the work inside that grant.
  # D-9470: on macOS the grant is needed only when Homebrew is absent (its installer needs an administrator); `brew
  # install` needs none, so it runs below as the person. Linux needs it for missing packages or linger off. The Tools
  # stop is kept: a Mac with Homebrew and no Command Line Tools never gets here, `_bs_tools_stop` ended the run at consent.
  NEED_PRIV=false
  if [ "$BS_OS" = darwin ]; then
    if [ "$BS_HAVE_brew" != yes ]; then NEED_PRIV=true; fi
  elif [ -n "$BS_MISSING_PKGS" ] || [ "$BS_LINGER" = no ]; then
    NEED_PRIV=true
  fi
  if [ "$NEED_PRIV" = true ]; then
    _bs_grant
    if [ "$SUDO_MODE" != none ]; then _bs_packages; fi
    _bs_grant_end
  fi
  _bs_brew_env
  _bs_brew_install

  command -v curl >/dev/null 2>&1 \
    || { _bs_admin_stop; echo "install.sh: curl is not installed — install curl, then re-run" >&2; exit 1; }

  # SHA256SUMS first: under `latest/` the tag is unknown until the sums file
  # names the tarball. A missing release is curl's own failure, surfaced —
  # `-f` turns the 404 into exit 22 and the message below names the URL.
  URL_SAFE="$(_inst_redact "$URL_DIR")"
  # `-g` on every release curl: curl expands `{…}` and `[…]` before it parses a
  # URL, so a base spelled `http:{/}/u:p@h` would authenticate while the line
  # below printed it whole; with globbing off curl refuses it before a byte is
  # sent, and a tarball name is never globbed (the updater's D-6748).
  echo "install.sh: fetching $URL_SAFE/SHA256SUMS …"
  # The updater's sentence at its own fetch (D-8342): `--max-filesize` caps the file only on curl 8.4.0 or later (a body of
  # unknown length passes it below that), so below 8.4.0 the `read` of SHA256SUMS's first line is linear in what curl wrote
  # within its total bound, before the name's 128-byte rule.
  curl -g -fsSL --connect-timeout "$CCRC_RELEASE_CONNECT_TIMEOUT" \
    --max-time "$CCRC_RELEASE_SUMS_MAX_TIME" --max-filesize "$CCRC_RELEASE_SUMS_MAX_FILESIZE" \
    --speed-limit "$CCRC_RELEASE_SPEED_LIMIT" --speed-time "$CCRC_RELEASE_SPEED_TIME" \
    -o "$STAGING/SHA256SUMS" "$URL_DIR/SHA256SUMS" \
    || { echo "install.sh: download failed: $URL_SAFE/SHA256SUMS (is there a release, or did the connection stall — connect ${CCRC_RELEASE_CONNECT_TIMEOUT}s / under ${CCRC_RELEASE_SPEED_LIMIT}B/s for ${CCRC_RELEASE_SPEED_TIME}s — or did it time out after ${CCRC_RELEASE_SUMS_MAX_TIME}s / exceed ${CCRC_RELEASE_SUMS_MAX_FILESIZE} bytes) — nothing on this box was changed" >&2; exit 1; }
  read -r _sum TARNAME < "$STAGING/SHA256SUMS" \
    || { echo "install.sh: SHA256SUMS is empty — refusing" >&2; exit 1; }
  # The sha256sum binary-mode marker (`<digest> *<name>`) is the line format's,
  # not part of the name: it goes FIRST, so the rules below judge (and count)
  # the name itself. It is a one-character prefix strip, cheap on any length.
  TARNAME="${TARNAME#\*}"
  NAME_RULE="$(_inst_name_refusal "$TARNAME")"
  if [ -n "$NAME_RULE" ]; then
    echo "install.sh: SHA256SUMS's tarball name $NAME_RULE — refusing" >&2; exit 1
  fi
  # THE TAG IS BOUND, as the updater's `_upd_resolve` binds it: the name SHA256SUMS
  # gives must BE the tag asked for, tag to tag and un-stripped, before the tarball
  # is fetched. Printing the name is safe here: it has passed the rules above. The
  # sentence is the updater's, word for word (D-8385); install-sh.test.ts reads
  # ccd/ccrc's and reds on any difference.
  V="${TARNAME#ccrc-}"; V="${V%.tar.gz}"
  if [ -n "$RELEASE_TAG" ]; then
    if [ "$V" != "$RELEASE_TAG" ]; then
      echo "install.sh: the release at $RELEASE_TAG names a $TARNAME (version $V, not $RELEASE_TAG) — refusing; nothing on this box was changed" >&2; exit 1
    fi
  fi

  # ── STEP 4: THE ASSET. Line 1 is the platform-free tarball and names the version V; this platform's bundle is taken
  # instead when the release holds exactly one for it (`_inst_pick_asset`, the updater's rule). From here TARNAME and
  # _sum are the chosen asset's own name and digest, and every check below judges THAT line, never line 1's.
  _inst_pick_asset "$STAGING/SHA256SUMS" "$V" "$TARNAME" "$_sum"
  TARNAME="$ASSET_NAME"; _sum="$ASSET_SUM"
  echo "install.sh: fetching $URL_SAFE/$TARNAME …"
  curl -g -fsSL --connect-timeout "$CCRC_RELEASE_CONNECT_TIMEOUT" \
    --speed-limit "$CCRC_RELEASE_SPEED_LIMIT" --speed-time "$CCRC_RELEASE_SPEED_TIME" \
    -o "$STAGING/$TARNAME" "$URL_DIR/$TARNAME" \
    || { echo "install.sh: download failed: $URL_SAFE/$TARNAME (or did the connection stall — connect ${CCRC_RELEASE_CONNECT_TIMEOUT}s / under ${CCRC_RELEASE_SPEED_LIMIT}B/s for ${CCRC_RELEASE_SPEED_TIME}s) — nothing on this box was changed" >&2; exit 1; }

  # Verify BEFORE extracting: a tarball that fails its checksum never gets
  # to put a single file on disk, let alone run one.
  #
  # THE DIGEST TOOL IS CHOSEN BY PLATFORM, the same two-line shim
  # `deploy/build-release.sh` uses (BR_SHA256), because this file is the
  # bootstrap and can source nothing: `_plat_sha256_check` lives inside the
  # tarball that has not been verified yet. `sha256sum` is GNU coreutils and
  # macOS does not ship it — and because the check swallows its own stderr,
  # a missing tool exits the subshell 127 and lands in the `||` arm: the
  # first thing a macOS operator ever saw from ccrc was a FABRICATED
  # supply-chain accusation about an intact download. `shasum -a 256`
  # prints the same `<digest>  <name>` line GNU writes (measured against
  # the published release). Unquoted on use, so the two words split.
  # The updater's rule (D-8390): never `$SUM -c SHA256SUMS`, which opens every
  # path the file names (any file on this box, a FIFO that blocks, /dev/zero).
  # The one file digested is the staged tarball, on stdin, and it must equal
  # the digest on the line TARNAME came from: 64 lowercase hex, as
  # `deploy/build-release.sh` writes it. No other line is read.
  SUM=sha256sum
  [ "$(uname -s 2>/dev/null)" = Darwin ] && SUM="shasum -a 256"
  GOT="$($SUM < "$STAGING/$TARNAME" 2>/dev/null)" || GOT=""
  GOT="${GOT%% *}"
  case "$_sum" in *[!0123456789abcdef]*) _sum="" ;; esac
  if [ "${#_sum}" -ne 64 ] || [ "$GOT" != "$_sum" ]; then
    echo "install.sh: checksum verification FAILED for $TARNAME — refusing to extract or install" >&2; exit 1
  fi

  mkdir "$STAGING/tree"
  tar -xzf "$STAGING/$TARNAME" -C "$STAGING/tree"
  echo "install.sh: verified $TARNAME against its SHA256SUMS line"
  # TRUST ON FIRST USE, said out loud (design 2026-09-20 §5): this bootstrap
  # has no installed verifier to use and must not use the one it just
  # downloaded (self-attestation). The tree it places carries the verifier;
  # every `ccrc update` from here verifies provenance before extracting.
  echo "install.sh: first install trusts the release's transport checksum only; every update from here verifies provenance"

  # ── STEP 5: THE PRIVATE NODE. The staged tree carries the library and the pin; the bootstrap sources the library
  # (it defines functions only), fetches the pinned Node into ~/.ccrc/node against the pin's digest, and points every
  # later step at it (CCRC_NODE and CCRC_NODE_PATH_PREFIX, exported). `_pn_fetch` prints its own `private node: refused: …`
  # line on a failure, so nothing here adds to it. A tree that predates the private Node has neither file.
  # C1: an installed box (`_bs_installed`, the verb's own test) keeps the Node it runs. `ccrc install` refuses
  # `--private-node` there, so a re-run after a finished install fetches no Node and passes no flag; the box opts in with
  # the update verb's `--private-node`.
  PRIVATE_NODE_ARGS=()
  if _bs_installed; then
    echo "install.sh: this box is already installed, so it keeps the Node it runs; it opts in to the private Node with: ccrc update --private-node"
  elif [ -f "$STAGING/tree/ccd/lib/private-node.sh" ] && [ -f "$STAGING/tree/deploy/node-pin.conf" ]; then
    # shellcheck source=/dev/null  # the staged copy, verified above
    . "$STAGING/tree/ccd/lib/private-node.sh"
    PN_VER="$(_pn_fetch "$STAGING/tree/deploy/node-pin.conf" "$HOME/.ccrc/node")" || exit 1
    _pn_use "$PN_VER"
    PRIVATE_NODE_ARGS=(--private-node)
    echo "install.sh: the private Node $PN_VER is in place"
  else
    echo "install.sh: this release predates the private Node, so ccrc install uses this box's own Node"
  fi

  # ── STEP 6: CLAUDE CODE. Its own installer, from the vendor, into ~/.local/bin; an installed one is left alone.
  if [ ! -x "$HOME/.local/bin/claude" ]; then
    CLAUDE_URL="${CCRC_CLAUDE_INSTALLER_URL:-https://claude.ai/install.sh}"
    echo "install.sh: fetching Claude Code's installer $(_inst_redact "$CLAUDE_URL") …"
    _bs_fetch "$CLAUDE_URL" "$STAGING/claude-install.sh" \
      || { echo "install.sh: download failed: $(_inst_redact "$CLAUDE_URL") (the Claude Code installer)" >&2; exit 1; }
    echo "install.sh: running Claude Code's installer"
    RC=0
    bash "$STAGING/claude-install.sh" </dev/null || RC=$?
    if [ "$RC" -ne 0 ]; then
      echo "install.sh: the Claude Code installer failed (exit $RC) — stopping before ccrc install" >&2
      exit 1
    fi
    if [ ! -x "$HOME/.local/bin/claude" ]; then
      echo "install.sh: the Claude Code installer placed no ~/.local/bin/claude — stopping before ccrc install" >&2
      exit 1
    fi
  else
    echo "install.sh: Claude Code is already installed — leaving it alone"
  fi

  # ── STEP 7: THE PROFILE LINE (part of the consent given above), and the projects directory.
  _bs_profile
  mkdir -p "$HOME/projects"

  # ── THE NO-SUDO STOP. With no grant, the install stopped short of what needs an administrator. It has done all that
  # needs none (above); it prints that work's commands and exits 5 before `ccrc install`, which needs the packages.
  # Linger alone does not stop it: sessions only end at log-out, and the doctor says so too.
  if [ "$NEED_PRIV" = true ] && [ "$SUDO_MODE" = none ]; then
    if [ -n "$BS_MISSING_PKGS" ] || { [ "$BS_OS" = darwin ] && [ "$BS_HAVE_brew" != yes ]; }; then
      _bs_admin_stop
    fi
    if [ "$BS_LINGER" = no ]; then
      echo "install.sh: linger is off, so your sessions stop when you log out until an administrator runs: $(_bs_linger_cmd "${BS_USER:-}")"
    fi
  fi

  # ── STEP 8: THE INSTALL. No exec: the EXIT trap above stays armed, so the staging directory goes when the run ends,
  # on every path. A tree that outlives this script is the one `ccrc install` placed, not the staged one.
  # M6 (W1 minor): CCRC_UPDATE_VERIFIED is `cmd_update`'s word to the spine
  # that it VERIFIED this tree's provenance — `_inst_installed` reads it and
  # nothing else to decide the marker's line 2. This bootstrap verified
  # nothing (trust on first use, said above), so an export left in the
  # caller's shell must never reach the verb. A builtin, not `env -u`: this
  # script runs on a bare box and names no tool it does not need.
  unset CCRC_UPDATE_VERIFIED
  # M5: the staged install, the finish verb and the final doctor all read the terminal when there is one, else
  # /dev/null: the bootstrap's own stdin may be the script itself (`curl … | bash`), which a child that reads its stdin
  # would eat. One variable, set once.
  CHILD_IN=/dev/null
  if { true < /dev/tty; } 2>/dev/null; then CHILD_IN=/dev/tty; fi
  echo "install.sh: handing off to the staged 'ccrc install'"
  RECORD_BEFORE="$(_bs_record_id)" || RECORD_BEFORE=unreadable
  RC=0
  "$BS_BASH" "$STAGING/tree/ccd/ccrc" install ${PRIVATE_NODE_ARGS[@]+"${PRIVATE_NODE_ARGS[@]}"} ${PASS[@]+"${PASS[@]}"} < "$CHILD_IN" || RC=$?
  # 0 is done and 3 is done under a failing doctor (the install's own word). Any other exit stops here, as this script's 1,
  # so a usage error (2) of the verb never reads as the bootstrap's own, UNLESS the staged install wrote its completed-install
  # record in this run (a new file identity) and its step marker does not name `_inst_installed`: then its spine completed
  # and only the closing doctor did not pass, which a release from before the exit 3 reports as 1, and a doctor that dies by
  # its own exit or a signal reports with that code (D-9573; `cmd_update` tells them apart the same way, D-3114). The arm
  # proves no more than that: not the tree's age, nor that a doctor verdict was produced. A marker naming `_inst_installed`
  # is the floor write that died after the record: that stops.
  if [ "$RC" -ne 0 ] && [ "$RC" -ne 3 ]; then
    RECORD_AFTER="$(_bs_record_id)" || RECORD_AFTER=unreadable
    if _bs_record_written "$RECORD_BEFORE" "$RECORD_AFTER" && [ "$(_bs_install_step)" != _inst_installed ]; then
      echo "install.sh: ccrc install exited $RC but wrote its completed-install record in this run, so its spine completed — going on to the setup and the final doctor"
    else
      echo "install.sh: ccrc install exited $RC — stopping before the setup and the final doctor" >&2
      exit 1
    fi
  fi

  # ── STEP 9: THE FINISH. The placed `ccrc setup` (with --yes when this run was given it), stdin as above. Its exit never
  # stops the run. M6: a release whose tree has no `ccd/ccrc-setup` predates the step, so it is skipped with one line.
  SETUP_ARGS=()
  if [ "$YES" = true ]; then SETUP_ARGS=(--yes); fi
  if [ -f "$STAGING/tree/ccd/ccrc-setup" ]; then
    RC=0
    "$BS_BASH" "$HOME/.local/bin/ccrc" setup ${SETUP_ARGS[@]+"${SETUP_ARGS[@]}"} < "$CHILD_IN" || RC=$?
    if [ "$RC" -ne 0 ]; then
      echo "install.sh: ccrc setup exited $RC — the final doctor says what is left" >&2
    fi
  else
    echo "install.sh: this release has no setup step (an older release), so going on to the final doctor"
  fi

  # ── STEP 10: THE FINAL DOCTOR. Its exit code is the bootstrap's.
  RC=0
  "$BS_BASH" "$HOME/.local/bin/ccrc" doctor < "$CHILD_IN" || RC=$?
  exit "$RC"
fi

# ── macOS PREFLIGHT, BEFORE THE BUILD ────────────────────────────────────
# `ccrc install` checks these too, and checks them again for a reason — it is
# also reached from `--release`, which never runs this file's build. But this
# script is the documented entry point, and the two minutes of `npm ci` and a
# vite build sit between here and there: a box that cannot run ccd should
# learn it now, not after paying for a bundle it will not use.
#
# AND THIS SCRIPT IS THE ONLY PLACE THE BASH CHECK CAN LIVE AT ALL. macOS
# ships bash 3.2.57 (2007, GPLv2) as /bin/bash, and `ccd` needs 4.4+ — it uses
# `local -A`, `[[ -v arr[k] ]]`, `mapfile`, BASHPID, and (the fact that sets
# the floor at 4.4, not 4.2) empty-array "${a[@]}" expansions under `set -u`,
# which bash treated as a fatal unbound variable until 4.4 relaxed it. A 3.2
# box running `ccd` gets a SYNTAX ERROR at a line number, mid-session, after
# a pane has already been started; a 4.2/4.3 box dies at the first empty
# array instead. install.sh itself is deliberately written to the 3.2
# subset so that this refusal is the thing that runs.
if [ "$(uname -s 2>/dev/null)" = Darwin ]; then
  bmaj="${BASH_VERSINFO[0]:-0}"; bmin="${BASH_VERSINFO[1]:-0}"
  if [ "$bmaj" -lt 4 ] || { [ "$bmaj" -eq 4 ] && [ "$bmin" -lt 4 ]; }; then
    echo "install.sh: bash $bmaj.$bmin is too old — ccd needs 4.4 or newer, and macOS ships 3.2.57 as /bin/bash for licensing reasons." >&2
    echo "install.sh: fix it with:  brew install bash    (then make sure /opt/homebrew/bin comes before /bin on PATH, and re-run this script)" >&2
    exit 1
  fi
  for t in tmux flock; do
    command -v "$t" >/dev/null 2>&1 || {
      echo "install.sh: $t is required by ccrc and macOS does not ship it — install it: brew install $t" >&2
      exit 1
    }
  done
fi

command -v node >/dev/null 2>&1 || { echo "install.sh: node is not installed — install Node (nodesource or nvm), then re-run" >&2; exit 1; }
# The floor is READ from the shipped package.json — never a second copy
# (node-floor.test.ts pins all three identical). Without node:sqlite the server
# will not boot; without its FTS5 ccrc history captures unsearched (fts5-absent; D-4296).
floor="$(node -e 'process.stdout.write(require(process.argv[1]).engines.node)' "$ROOT/server/package.json" 2>/dev/null)" \
  || { echo "install.sh: cannot read engines.node from $ROOT/server/package.json — is this a complete checkout?" >&2; exit 1; }
node -e '
const floor = process.argv[1].replace(/^>=/,"").trim();
const cur = process.versions.node;
const at = s => s.split(".").map(Number);
const [a,b,c] = at(cur), [x,y,z] = at(floor);
const ok = a>x || (a===x && (b>y || (b===y && c>=z)));
if (!ok) { console.error(`install.sh: node ${cur} is below the required ${floor}`); process.exit(1); }
' "$floor" || exit 1

echo "install.sh: building (server deps, PWA bundle, server dist)…"
( cd "$ROOT/server" && npm ci --no-audit --no-fund )
# ui is installed, not built, and before pwa: pwa builds @ccrc/ui from SOURCE
# (`file:../ui`), whose imports resolve from ui/node_modules alone, so a fresh
# checkout fails the PWA build without it (deploy/build-release.sh says why).
( cd "$ROOT/ui" && npm ci --no-audit --no-fund )
( cd "$ROOT/pwa" && npm ci --no-audit --no-fund && npm run build )
( cd "$ROOT/server" && npm run build )
# D-1159: the agent is the FOURTH artifact `ccrc install` refuses without, for
# every role but `server` — `ccrc-agent.service` runs
# `agent/dist/agent/src/index.js`. It is built unconditionally here because this
# script does not know the role: `--role` rides on the staged verb, and for a
# source install it is not passed at all (the verb's own default is `both`,
# which needs an agent). Building it for a server-only box costs one tsc run;
# NOT building it cost a live fleet its agent.
( cd "$ROOT/agent" && npm ci --no-audit --no-fund && npm run build )

# M6: a checkout install verified nothing either — the release arm's rule,
# said there.
unset CCRC_UPDATE_VERIFIED
exec bash "$ROOT/ccd/ccrc" install ${PASS[@]+"${PASS[@]}"}
