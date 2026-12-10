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
#
# Its one region's pointer line, `# @ccd-lib:privatenode`, sits in ccd/ccd just above the resolver's one call, so the
# lint ratchet reads this file as part of ccd's one program.

# @ccd-lib:privatenode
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

# _pn_semver <v>: rc 0 when <v> is exactly X.Y.Z of digits. Shell only, no outside tool: the resolver calls it, and
# doctor runs the resolver on a box whose PATH may be the broken thing.
_pn_semver() {
  case "${1:-}" in
    *[!0-9.]* | '' | .* | *. | *..*) return 1 ;;
  esac
  [ "${1//[0-9]/}" = .. ]
}

# _pn_vercmp <a> <b>: lt, eq or gt, numerically per field. rc 1 on a malformed version. Shell only, as _pn_semver.
_pn_vercmp() {
  _pn_semver "${1:-}" && _pn_semver "${2:-}" || return 1
  local a="$1." b="$2." x y
  for _ in 1 2 3; do
    x=$((10#${a%%.*}))
    y=$((10#${b%%.*}))
    a=${a#*.}
    b=${b#*.}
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

# _pn_sha256 <file>: the file's sha256 hex digest, through the platform block's one hashing shim (`_plat_sha256`), which
# both of this library's fetching callers (ccd/ccd and ccd/ccrc) define. A caller without it gets no digest, and the fetch
# refuses: it never falls back to a tool of its own.
_pn_sha256() {
  local d
  declare -F _plat_sha256 >/dev/null 2>&1 || return 1
  d=$(_plat_sha256 "$1") || return 1
  d=${d%% *}
  [ -n "$d" ] && printf '%s\n' "$d"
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
    # A concurrent fetch may have renamed its Node into place since the check above: that one is placed, not in the way.
    if [ -x "$root/$v/bin/node" ]; then printf '%s\n' "$v"; return 0; fi
    echo "private node: refused: $root/$v exists but holds no runnable bin/node; move it aside and run again" >&2
    return 1
  fi
  mkdir -p "$root" || { echo "private node: refused: cannot make $root" >&2; return 1; }
  # A partial is `<ver>.partial.<pid>.<n>`: one whose pid is alive belongs to a fetch in flight (a concurrent one), and is
  # left alone; only a dead pid's is stale.
  for stale in "$root/$v".partial.*; do
    got=${stale#"$root/$v.partial."}
    got=${got%%.*}
    [ -e "$stale" ] || continue
    case "$got" in '' | *[!0-9]*) ;; *) kill -0 "$got" 2>/dev/null && continue ;; esac
    rm -rf "$stale"
  done
  part="$root/$v.partial.$$.$RANDOM"
  mkdir "$part" || { echo "private node: refused: cannot make $part" >&2; return 1; }
  url="${CCRC_NODE_DIST_URL:-https://nodejs.org/dist}/v$v/node-v$v-$nplat.tar.gz"
  if ! curl -fsSL "$url" -o "$part/node.tar.gz" 2>/dev/null; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz could not be downloaded; nothing was placed" >&2
    return 1
  fi
  got=$(_pn_sha256 "$part/node.tar.gz" 2>/dev/null) || got=
  if [ -z "$got" ]; then
    rm -rf "$part"
    echo "private node: refused: node-v$v-$nplat.tar.gz could not be hashed (no SHA-256 digest from the platform shim); nothing was placed" >&2
    return 1
  fi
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
  # Another fetch of the same Node may have placed it since the check above: then this one's work is redundant, and a
  # rename would move the tree INTO theirs.
  if [ -x "$root/$v/bin/node" ]; then rm -rf "$part"; printf '%s\n' "$v"; return 0; fi
  if ! mv "$part/node-v$v-$nplat" "$root/$v"; then
    rm -rf "$part"
    echo "private node: refused: cannot place $root/$v" >&2
    return 1
  fi
  # The check and the rename are two steps: a winner landing between them makes the rename nest this tree inside theirs.
  # Take the nested copy out again; the winner's Node is the one in place.
  [ ! -d "$root/$v/node-v$v-$nplat" ] || rm -rf "$root/$v/node-v$v-$nplat"
  rm -rf "$part"
  if [ ! -x "$root/$v/bin/node" ]; then
    echo "private node: refused: $root/$v holds no runnable bin/node after placing it" >&2
    return 1
  fi
  printf '%s\n' "$v"
}

# THE STORE. Every private Node lives at `$HOME/.ccrc/node/<ver>/` (a nodejs.org tree: bin/node, bin/npm, …), and the
# only record of which one a tree runs is that tree's `.node` file, one line `X.Y.Z`. `~/ccrc` is the current tree, so
# `~/ccrc/.node` names the Node the box runs now, and a flip of `~/ccrc` changes the Node with the tree.

# _pn_tree_node <tree>: the version <tree>/.node names, when it is one line `X.Y.Z`; nothing and rc 1 otherwise (no
# file, empty, malformed). The one reader of a `.node` file. It does not say whether that Node is on disk.
_pn_tree_node() {
  local v=""
  [ -f "${1:-}/.node" ] && [ -r "$1/.node" ] || return 1
  IFS= read -r v < "$1/.node" || true
  _pn_semver "$v" || return 1
  printf '%s\n' "$v"
}

# _pn_on_disk <ver>: rc 0 when the store holds that version's runnable node.
_pn_on_disk() { _pn_semver "${1:-}" && [ -x "$HOME/.ccrc/node/$1/bin/node" ]; }

# _pn_use <ver>: point CCRC_NODE and CCRC_NODE_PATH_PREFIX at that private Node (exported). The caller checked it is on disk.
_pn_use() {
  CCRC_NODE="$HOME/.ccrc/node/$1/bin/node"
  CCRC_NODE_PATH_PREFIX="$HOME/.ccrc/node/$1/bin:"
  export CCRC_NODE CCRC_NODE_PATH_PREFIX
}

# _pn_resolve: set and export CCRC_NODE and CCRC_NODE_PATH_PREFIX. A non-empty CCRC_NODE in the environment is kept,
# unless it points into the store (`$HOME/.ccrc/node/<ver>/bin/node`) at a version other than the one `$HOME/ccrc/.node`
# names now, or one not on disk: a pane that exported an older private Node must not keep running it after the tree
# moved, so that value is dropped and the tree resolves afresh. A value outside the store is the operator's own choice.
# Otherwise the tree's `$HOME/ccrc/.node` names a version, and when $HOME/.ccrc/node/<ver>/bin/node is executable that
# is the node; any other state (no file, empty, malformed, a Node not on disk) is plain `node` and an empty prefix.
_pn_resolve() {
  local v="" iv
  if [ -n "${CCRC_NODE:-}" ]; then
    iv=${CCRC_NODE#"$HOME/.ccrc/node/"}
    iv=${iv%/bin/node}
    if [ "$iv" = "$CCRC_NODE" ] || [ "${iv#*/}" != "$iv" ] || { _pn_on_disk "$iv" && [ "$(_pn_tree_node "$HOME/ccrc" 2>/dev/null)" = "$iv" ]; }; then
      CCRC_NODE_PATH_PREFIX="${CCRC_NODE_PATH_PREFIX:-}"
      export CCRC_NODE CCRC_NODE_PATH_PREFIX
      return 0
    fi
  fi
  v=$(_pn_tree_node "$HOME/ccrc") || v=""
  if _pn_on_disk "$v"; then
    _pn_use "$v"
  else
    CCRC_NODE=node
    CCRC_NODE_PATH_PREFIX=
    export CCRC_NODE CCRC_NODE_PATH_PREFIX
  fi
  return 0
}

# _pn_floor <package.json>: the Node floor a tree declares (`engines.node`, `>=X.Y.Z`), as plain X.Y.Z. The one reader of
# the floor for the private Node: the caller reads it once and passes it to `_pn_target`. Nothing and rc 1 when it
# cannot be read or is not that shape.
_pn_floor() {
  local f
  f=$(jq -r '.engines.node // empty' "${1:-}" 2>/dev/null) || return 1
  f="${f#>=}"
  _pn_semver "$f" || return 1
  printf '%s\n' "$f"
}

# _pn_write_node <tree> <ver>: write <tree>/.node atomically. The temporary name sits under the `.ccrc-*` names the
# version digest leaves out, so a run that dies between the write and the rename never leaves a digested file; one
# rename then puts it in place. rc 1 (nothing left behind) on any failure, or when something other than a file holds
# the name.
_pn_write_node() {
  local tree="${1:-}" v="${2:-}" tmp
  _pn_semver "$v" && [ -d "$tree" ] || return 1
  if [ -L "$tree/.node" ] || { [ -e "$tree/.node" ] && [ ! -f "$tree/.node" ]; }; then return 1; fi
  tmp="$tree/.ccrc-node.tmp.$$"
  if { printf '%s\n' "$v" > "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$tree/.node"; } 2>/dev/null; then return 0; fi
  rm -f "$tmp" 2>/dev/null
  return 1
}

# _pn_preflight <tree>: for a run that will place the private Node (INST_PRIVATE_NODE=yes), make sure the Node it starts
# with runs, BEFORE the install's first step needs one: when CCRC_NODE does not, fetch <tree>'s pinned Node into the
# store and use it, so a box with no Node on PATH at all installs. Nothing for a box that is not opting in, or whose
# Node runs. PN_WHY and rc 1 on a failed fetch.
_pn_preflight() {
  local pin="${1:-}/deploy/node-pin.conf" v
  PN_WHY=
  [ "${INST_PRIVATE_NODE:-no}" = yes ] || return 0
  if command -v "${CCRC_NODE:-node}" >/dev/null 2>&1; then return 0; fi
  v=$(_pn_fetch "$pin" "$HOME/.ccrc/node") || { PN_WHY="no Node runs on this box and the private Node could not be fetched (the line above says why)"; return 1; }
  _pn_use "$v"
}

# _pn_inst_tree <dest> <kept-rc>: the install's private-Node step, inside `_inst_tree` before its modules are built and
# before the flip (effortless install wave 5). It reads INST_PRIVATE_NODE (decided once by the verb), VER_CURRENT and
# BOX_VERSIONS_ROOT, and is the one writer of INST_PN_FROM and INST_PN_TARGET.
# - A tree `_ver_kept` keeps (<kept-rc> 0) keeps its own `.node`: the Node that tree last ran. Nothing is computed.
# - A box not opting in: a `.node` a copy left behind in <dest> is removed, so the tree runs the system Node as it did.
# - Opting in: INST_PN_FROM is the outgoing tree's Node (empty when there is none, or when it is not on disk), and
#   INST_PN_TARGET is `_pn_target` of it against <dest>'s pin and floor, computed once. The target is fetched when the
#   store lacks it, <dest>/.node is written, and CCRC_NODE and CCRC_NODE_PATH_PREFIX point at it for the rest of the
#   run, so the modules are built on the Node the tree will run.
# PN_WHY and rc 1 on any failure; the caller refuses with it.
_pn_inst_tree() {
  local dest="${1:-}" kept_rc="${2:-9}" floor pin
  INST_PN_FROM=
  INST_PN_TARGET=
  PN_WHY=
  [ "$kept_rc" = 0 ] && return 0
  if [ "${INST_PRIVATE_NODE:-no}" != yes ]; then
    if [ -f "$dest/.node" ] || [ -L "$dest/.node" ]; then
      rm -f -- "$dest/.node" || { PN_WHY="could not remove the stale $dest/.node"; return 1; }
    fi
    return 0
  fi
  pin="$dest/deploy/node-pin.conf"
  if [ -n "${VER_CURRENT:-}" ]; then
    INST_PN_FROM=$(_pn_tree_node "${BOX_VERSIONS_ROOT:-$HOME/ccrc-versions}/$VER_CURRENT") || INST_PN_FROM=
    _pn_on_disk "$INST_PN_FROM" || INST_PN_FROM=
  fi
  floor=$(_pn_floor "$dest/server/package.json") || { PN_WHY="$dest/server/package.json declares no Node floor (engines.node >=X.Y.Z)"; return 1; }
  INST_PN_TARGET=$(_pn_target "$INST_PN_FROM" "$pin" "$floor") || { PN_WHY="$pin pins no Node version this run can read"; return 1; }
  if ! _pn_on_disk "$INST_PN_TARGET"; then
    _pn_fetch "$pin" "$HOME/.ccrc/node" >/dev/null || { PN_WHY="the private Node $INST_PN_TARGET could not be fetched (the line above says why)"; return 1; }
    _pn_on_disk "$INST_PN_TARGET" || { PN_WHY="the private Node $INST_PN_TARGET is not in the store after its fetch"; return 1; }
  fi
  _pn_write_node "$dest" "$INST_PN_TARGET" || { PN_WHY="could not write $dest/.node"; return 1; }
  _pn_use "$INST_PN_TARGET"
}

# _pn_prune <versions-root> [<lead>]: remove each `$HOME/.ccrc/node/<ver>` that no tree under <versions-root> names in
# its `.node`, and never the current tree's (`~/ccrc/.node`). It runs after a pruner removed the trees it removes, so
# what remains is what is kept. Prints one line per Node removed or not removable, each after <lead> when one is given
# (the pruner's own `<verb>: versions:`); rc 1 when one could not be removed.
_pn_prune() {
  local vroot="${1:-}" lead="${2:+$2 }" d v t keep rc=0
  [ -d "$HOME/.ccrc/node" ] || return 0
  for d in "$HOME/.ccrc/node"/*; do
    [ -d "$d" ] && [ ! -L "$d" ] || continue
    v="${d##*/}"
    _pn_semver "$v" || continue
    keep=0
    [ "$(_pn_tree_node "$HOME/ccrc" 2>/dev/null)" = "$v" ] && keep=1
    for t in "$vroot"/*; do
      [ "$keep" = 1 ] && break
      [ "$(_pn_tree_node "$t" 2>/dev/null)" = "$v" ] && keep=1
    done
    [ "$keep" = 1 ] && continue
    if rm -rf -- "$d"; then echo "${lead}private Node $v removed: no kept tree names it"
    else echo "${lead}private Node $v could not be removed from \$HOME/.ccrc/node; the next prune tries again"; rc=1; fi
  done
  return "$rc"
}

# _pn_verdict <tree> <floor>: what doctor says of the Node <tree> runs. Prints `private <ver>` or `system <ver>` (the
# version `node --version` answers, or `unknown`), rc 0; rc 1 with PN_WHY when <tree>'s `.node` names a Node not on disk,
# or a private Node below <floor> or of another major than <tree>'s pin. A `.node` that does not parse fails too.
# shellcheck disable=SC2034  # PN_WHY is this library's refusal reason: its callers print it, and nothing here reads it
_pn_verdict() {
  local tree="${1:-}" floor="${2:-}" v want sv cmp
  PN_WHY=
  if [ -e "$tree/.node" ] || [ -L "$tree/.node" ]; then
    v=$(_pn_tree_node "$tree") || { PN_WHY="$tree/.node does not name a Node version (one line X.Y.Z)"; return 1; }
    _pn_on_disk "$v" || { PN_WHY="$tree/.node names Node $v, which is not on disk at ~/.ccrc/node/$v"; return 1; }
    want=$(_pn_pin "$tree/deploy/node-pin.conf" CCRC_NODE_VERSION) || want=""
    if [ -n "$want" ] && [ "${v%%.*}" != "${want%%.*}" ]; then
      PN_WHY="the private Node $v is of another major than this tree's pin ($want)"; return 1
    fi
    if _pn_semver "$floor"; then
      cmp=$(_pn_vercmp "$v" "$floor") || cmp=""
      [ "$cmp" != lt ] || { PN_WHY="the private Node $v is below this tree's floor ($floor)"; return 1; }
    fi
    printf 'private %s\n' "$v"
    return 0
  fi
  sv=$("${CCRC_NODE:-node}" --version 2>/dev/null) || sv=""
  sv="${sv#v}"
  printf 'system %s\n' "${sv:-unknown}"
}
