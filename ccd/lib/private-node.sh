# private-node.sh -- the private Node: its pin, its verified fetch, the version a tree should run and the resolver.
#
# SOURCED, never run. ccd loads it as its eighth pinned library (the same read-then-hash load as the other seven), and
# the installer and the update spine source it from the placed tree. It defines functions only: no top-level side effect.
#
# ONE OWNER: this file is the only definition of the resolver (`_pn_resolve`), of the pin reader (`_pn_pin`), of the
# target rule (`_pn_target`) and of the verified fetch (`_pn_fetch`). A second reader of the pin, or a second
# `CCRC_NODE` rule, is a defect: extend this file.
#
# The pin is `deploy/node-pin.conf`: plain KEY=value lines read with grep and sed, never sourced.
# Bash 3.2 subset (macOS): no associative arrays, no namerefs, no mapfile, no case-folding expansions.

# _pn_platform: the release platform of this box in Go's names, from uname. Nothing and rc 1 for any other.
_pn_platform() {
  local s m
  s=$(uname -s 2>/dev/null) || return 1
  m=$(uname -m 2>/dev/null) || return 1
  case "$s/$m" in
    Linux/x86_64) printf '%s\n' linux-amd64 ;;
    Linux/aarch64 | Linux/arm64) printf '%s\n' linux-arm64 ;;
    Darwin/arm64) printf '%s\n' darwin-arm64 ;;
    Darwin/x86_64) printf '%s\n' darwin-amd64 ;;
    *) return 1 ;;
  esac
}

# _pn_node_plat <go-name>: nodejs.org's name for that platform.
_pn_node_plat() {
  case "${1:-}" in
    linux-amd64) printf '%s\n' linux-x64 ;;
    linux-arm64) printf '%s\n' linux-arm64 ;;
    darwin-arm64) printf '%s\n' darwin-arm64 ;;
    darwin-amd64) printf '%s\n' darwin-x64 ;;
    *) return 1 ;;
  esac
}

# _pn_pin <pin-file> <key>: the value of exactly one `<key>=` line. Nothing and rc 1 when the file is unreadable or the
# key has no line or several.
_pn_pin() {
  local f="${1:-}" k="${2:-}" n
  [ -n "$f" ] && [ -n "$k" ] && [ -r "$f" ] || return 1
  n=$(grep -c "^${k}=" "$f" 2>/dev/null) || n=0
  [ "$n" = 1 ] || return 1
  grep "^${k}=" "$f" | sed -e "s/^${k}=//"
}

# _pn_semver <v>: rc 0 when <v> is exactly X.Y.Z of digits.
_pn_semver() {
  case "${1:-}" in
    *[!0-9.]* | '' | .* | *. | *..*) return 1 ;;
  esac
  local dots
  dots=$(printf '%s' "$1" | tr -cd '.' | wc -c)
  [ "$(printf '%s' "$dots" | tr -d ' ')" = 2 ]
}

# _pn_vercmp <a> <b>: lt, eq or gt, numerically per field. rc 1 on a malformed version.
_pn_vercmp() {
  _pn_semver "${1:-}" && _pn_semver "${2:-}" || return 1
  local a="$1" b="$2" i x y
  for i in 1 2 3; do
    x=$(printf '%s' "$a" | cut -d. -f"$i")
    y=$(printf '%s' "$b" | cut -d. -f"$i")
    x=$((10#$x))
    y=$((10#$y))
    if [ "$x" -lt "$y" ]; then printf '%s\n' lt; return 0; fi
    if [ "$x" -gt "$y" ]; then printf '%s\n' gt; return 0; fi
  done
  printf '%s\n' eq
}

# _pn_target <current-ver> <pin-file> <floor>: the version a tree should run. The pin's when current is empty or
# malformed, of another major than the pin, or below <floor> (a plain X.Y.Z, the caller strips `>=`); else current.
# A malformed or unreadable pin or floor: nothing, rc 1. Reads no file but the pin.
_pn_target() {
  local cur="${1:-}" pin="${2:-}" floor="${3:-}" want cmp
  want=$(_pn_pin "$pin" CCRC_NODE_VERSION) || return 1
  _pn_semver "$want" || return 1
  _pn_semver "$floor" || return 1
  if ! _pn_semver "$cur"; then printf '%s\n' "$want"; return 0; fi
  if [ "${cur%%.*}" != "${want%%.*}" ]; then printf '%s\n' "$want"; return 0; fi
  cmp=$(_pn_vercmp "$cur" "$floor") || return 1
  if [ "$cmp" = lt ]; then printf '%s\n' "$want"; return 0; fi
  printf '%s\n' "$cur"
}

# _pn_sha256 <file>: the file's sha256 hex digest.
_pn_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

# _pn_fetch <pin-file> <root>: place the pinned Node at <root>/<ver>, verified against the pin's digest, and print <ver>.
# A placed node is left alone. Every failure is one stderr line starting `private node: `, rc 1, and no <root>/<ver>.
_pn_fetch() {
  local pin="${1:-}" root="${2:-}" v plat nplat want url part got stale
  v=$(_pn_pin "$pin" CCRC_NODE_VERSION) || { echo "private node: refused: no single CCRC_NODE_VERSION in the pin" >&2; return 1; }
  plat=$(_pn_platform) || { echo "private node: refused: this platform has no pinned Node" >&2; return 1; }
  nplat=$(_pn_node_plat "$plat") || { echo "private node: refused: no Node name for $plat" >&2; return 1; }
  want=$(_pn_pin "$pin" "CCRC_NODE_SHA256_$(printf '%s' "$nplat" | tr '-' '_')") \
    || { echo "private node: refused: the pin names no digest for $nplat" >&2; return 1; }
  [ -n "$root" ] || { echo "private node: refused: no install root" >&2; return 1; }
  if [ -x "$root/$v/bin/node" ]; then printf '%s\n' "$v"; return 0; fi
  # Something else at <root>/<ver> (no runnable bin/node): a rename would move the new Node INSIDE it, so refuse by name.
  if [ -e "$root/$v" ] || [ -L "$root/$v" ]; then
    echo "private node: refused: $root/$v exists but holds no runnable bin/node; move it aside and run again" >&2
    return 1
  fi
  mkdir -p "$root" || { echo "private node: refused: cannot make $root" >&2; return 1; }
  for stale in "$root/$v".partial.*; do
    [ -e "$stale" ] && rm -rf "$stale"
  done
  part="$root/$v.partial.$$"
  mkdir "$part" || { echo "private node: refused: cannot make $part" >&2; return 1; }
  url="${CCRC_NODE_DIST_URL:-https://nodejs.org/dist}/v$v/node-v$v-$nplat.tar.gz"
  if ! curl -fsSL "$url" -o "$part/node.tar.gz" 2>/dev/null; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz could not be downloaded; nothing was placed" >&2
    return 1
  fi
  got=$(_pn_sha256 "$part/node.tar.gz")
  if [ "$got" != "$want" ]; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz has sha256 $got, the pin names $want; nothing was placed" >&2
    return 1
  fi
  if ! tar -xzf "$part/node.tar.gz" -C "$part" 2>/dev/null; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz did not unpack; nothing was placed" >&2
    return 1
  fi
  if [ ! -x "$part/node-v$v-$nplat/bin/node" ]; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz holds no bin/node; nothing was placed" >&2
    return 1
  fi
  if ! mv "$part/node-v$v-$nplat" "$root/$v"; then
    rm -rf "$part"
    echo "private node: refused: cannot place $root/$v" >&2
    return 1
  fi
  rm -rf "$part"
  printf '%s\n' "$v"
}

# _pn_resolve: set and export CCRC_NODE and CCRC_NODE_PATH_PREFIX. A non-empty CCRC_NODE in the environment is kept.
# Otherwise the tree's `$HOME/ccrc/.node` names a version, and when $HOME/.ccrc/node/<ver>/bin/node is executable that
# is the node; any other state (no file, empty, malformed, a Node not on disk) is plain `node` and an empty prefix.
_pn_resolve() {
  local v="" d
  if [ -n "${CCRC_NODE:-}" ]; then
    CCRC_NODE_PATH_PREFIX="${CCRC_NODE_PATH_PREFIX:-}"
    export CCRC_NODE CCRC_NODE_PATH_PREFIX
    return 0
  fi
  if [ -r "$HOME/ccrc/.node" ]; then
    IFS= read -r v < "$HOME/ccrc/.node" || true
  fi
  d="$HOME/.ccrc/node/$v/bin"
  if _pn_semver "$v" && [ -x "$d/node" ]; then
    CCRC_NODE="$d/node"
    CCRC_NODE_PATH_PREFIX="$d:"
  else
    CCRC_NODE=node
    CCRC_NODE_PATH_PREFIX=
  fi
  export CCRC_NODE CCRC_NODE_PATH_PREFIX
  return 0
}
