# ccrc-install-bundle.sh -- the update's choice of asset (a platform bundle or the platform-free tarball), the check of a
# bundle's symlinks, and the install's decision about a bundle's node_modules (effortless install wave 6).
#
# SOURCED by ccd/ccrc beside ccd/lib/private-node.sh, never run. Functions only: no top-level side effect. ccrc-only (never
# sourced by install.sh or ccd), so bash 4.4 is fine here.
#
# ONE OWNER: this file decides which release asset an update takes (`_upd_pick_asset`) and whether a placed bundle's modules
# are kept (`_inst_bundle_modules`). The Node pin, the platform name and the target rule stay in private-node.sh.

# @anchor upd-pick-asset
# _upd_pick_asset: after `_upd_resolve` read line 1 of SHA256SUMS (its name checked, its version bound), choose the asset.
# Takes the platform's bundle (sets UPD_TARNAME and UPD_TARSUM to its line and UPD_ASSET_PLATFORM to <plat>) when this box
# runs the private Node (INST_PRIVATE_NODE=yes), a bundle is built for its platform, and UPD_SUMS_FILE holds exactly one line
# for ccrc-<UPD_VERSION>-<plat>.tar.gz with a 64-hex digest. Otherwise it keeps line 1 and sets UPD_ASSET_PLATFORM="". It
# prints one line either way. It never derives UPD_VERSION from a name, and reads nothing but UPD_SUMS_FILE's lines.
_upd_pick_asset() {
  local plat="" why="" want d n cnt=0 sum=""
  UPD_ASSET_PLATFORM=""
  if [ "${INST_PRIVATE_NODE:-}" != yes ]; then why="this box runs its own Node"
  elif ! plat=$(_pn_platform 2>/dev/null) || [ -z "$plat" ]; then why="unknown platform"
  else
    case "$plat" in
      linux-amd64 | linux-arm64 | darwin-arm64) ;;
      *) why="no bundle is built for $plat" ;;
    esac
  fi
  if [ -z "$why" ]; then
    want="ccrc-$UPD_VERSION-$plat.tar.gz"
    while read -r d n || [ -n "$d" ]; do
      [ "${n#\*}" = "$want" ] || continue
      cnt=$((cnt + 1)); sum="$d"
    done < "$UPD_SUMS_FILE"
    if [ "$cnt" -ne 1 ] || ! [[ "$sum" =~ ^[0123456789abcdef]{64}$ ]]; then why="no bundle for $plat in this release"; fi
  fi
  if [ -n "$why" ]; then
    echo "update: asset: $UPD_TARNAME (the platform-free tarball: $why)"
    return 0
  fi
  # shellcheck disable=SC2034  # UPD_TARSUM is read by ccd/ccrc's `_upd_fetch`, which sources this file
  UPD_TARSUM="$sum"; UPD_TARNAME="$want"; UPD_ASSET_PLATFORM="$plat"
  echo "update: asset: $UPD_TARNAME (the $plat bundle; this box runs the private Node)"
}

# _upd_check_links <tree>: the extracted tree's symlink set (path and readlink target, C-sorted, `<path> -> <target>`, the
# lines deploy/build-release.sh writes to MANIFEST.links) must equal MANIFEST.links. Dies naming the first difference. A tree
# with links and no MANIFEST.links is refused only for a bundle (UPD_ASSET_PLATFORM set); the platform-free tarball has none.
_upd_check_links() {
  local t="$1" have want first
  have=$(cd "$t" && find . -type l | sed 's|^\./||' | LC_ALL=C sort | while IFS= read -r l; do printf '%s -> %s\n' "$l" "$(readlink "$l")"; done | LC_ALL=C sort)
  if [ ! -f "$t/MANIFEST.links" ]; then
    [ -z "$have" ] || [ -z "${UPD_ASSET_PLATFORM:-}" ] \
      || _ccrc_die "the $UPD_TARNAME bundle holds symlinks but ships no MANIFEST.links (first: ${have%%$'\n'*}) — refusing; nothing outside the staging dir was touched"
    return 0
  fi
  want=$(LC_ALL=C sort "$t/MANIFEST.links")
  first=$(LC_ALL=C comm -23 <(printf '%s\n' "$want") <(printf '%s\n' "$have") | head -n 1)
  [ -z "$first" ] || _ccrc_die "the tree's symlinks differ from its MANIFEST.links: one is missing or has another target (expected: $first) — refusing; nothing outside the staging dir was touched"
  first=$(LC_ALL=C comm -13 <(printf '%s\n' "$want") <(printf '%s\n' "$have") | head -n 1)
  [ -z "$first" ] || _ccrc_die "the tree's symlinks differ from its MANIFEST.links: one is extra (found: $first) — refusing; nothing outside the staging dir was touched"
  return 0
}

# @anchor inst-bundle-prep
# _inst_bundle_prep <src>: the copy's node_modules exclude. A bundle tree (<src>/bundle.json is a regular file) carries its
# modules, so the rsync drops `--exclude node_modules`; every other tree keeps it. Sets INST_RSYNC_NM (an array).
# shellcheck disable=SC2034  # INST_RSYNC_NM is read by ccd/ccrc's `_inst_tree`, which sources this file
_inst_bundle_prep() {
  INST_RSYNC_NM=(--exclude node_modules)
  if [ -f "$1/bundle.json" ] && [ ! -L "$1/bundle.json" ]; then INST_RSYNC_NM=(); fi
  return 0
}

# _inst_bundle_json <src> <dest>: bundle.json beside the five subtrees the rsync placed (tmp + mv, 644), so `_ver_kept` and a
# later keep or rollback read it from the version tree. A source with none removes a stale one (a same-name reinstall).
_inst_bundle_json() {
  local src="$1" dest="$2" tmp="$2/.bundle.json.$$"
  if [ -f "$src/bundle.json" ] && [ ! -L "$src/bundle.json" ]; then
    { cp "$src/bundle.json" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$dest/bundle.json"; } 2>/dev/null || { rm -f "$tmp"; return 1; }
  else
    rm -f -- "$dest/bundle.json"
  fi
}

# @anchor inst-bundle-modules
# _inst_bundle_modules <dest> <kept_rc>: after `_pn_inst_tree`, decide whether a bundle tree's own node_modules stay. Sets
# INST_BUNDLE_MODULES=yes|no. A kept tree (<kept_rc> 0) and a tree with no bundle.json decide nothing (no) and print nothing.
# `yes` iff bundle.json names integer abi.nodeMajor and abi.napi, the private Node the tree will run (INST_PN_TARGET) has that
# major and an N-API level of at least abi.napi, and server/node_modules (agent/node_modules too for a fleet role) is there.
# Otherwise the bundle's modules are removed so `npm ci` starts clean. A mismatch never fails the install.
_inst_bundle_modules() {
  local dest="$1" kept_rc="${2:-9}" abi="" major="" napi="" here="" why=""
  INST_BUNDLE_MODULES=no
  [ "$kept_rc" -ne 0 ] && [ -f "$dest/bundle.json" ] || return 0
  abi=$(jq -r 'if (.abi.nodeMajor|type)=="number" and (.abi.napi|type)=="number" then "\(.abi.nodeMajor) \(.abi.napi)" else empty end' "$dest/bundle.json" 2>/dev/null) || abi=""
  if ! [[ "$abi" =~ ^[0-9]+\ [0-9]+$ ]]; then why="bundle.json names no integer abi.nodeMajor and abi.napi"
  elif [ -z "${INST_PN_TARGET:-}" ]; then why="this box runs no private Node"
  else
    major="${abi% *}"; napi="${abi#* }"
    here=$("$CCRC_NODE" -p process.versions.napi 2>/dev/null) || here=""
    if [ "${INST_PN_TARGET%%.*}" != "$major" ]; then why="the bundle was built for Node $major, the tree runs Node ${INST_PN_TARGET%%.*}"
    elif ! [[ "$here" =~ ^[0-9]+$ ]]; then why="the private Node's N-API level could not be read"
    elif [ "$here" -lt "$napi" ]; then why="needs N-API $napi, this Node has $here"
    elif [ ! -d "$dest/server/node_modules" ]; then why="the bundle holds no server/node_modules"
    elif [ "${INST_ROLE:-}" = fleet ] && [ ! -d "$dest/agent/node_modules" ]; then why="the bundle holds no agent/node_modules"
    fi
  fi
  if [ -z "$why" ]; then
    # shellcheck disable=SC2034  # INST_BUNDLE_MODULES is read by ccd/ccrc's `_inst_tree`, which sources this file
    INST_BUNDLE_MODULES=yes
    echo "install: tree: the bundle's modules match the private Node $INST_PN_TARGET (Node $major, N-API $napi needed, $here here) — no npm ci"
    return 0
  fi
  rm -rf -- "$dest/server/node_modules" "$dest/agent/node_modules"
  echo "install: tree: the bundle's modules do not match ($why) — npm ci on the private Node"
}

# _inst_kept_node <dest> <kept_rc>: a kept tree whose npm ci runs anyway (a fleet role missing agent/node_modules) runs it on
# the kept tree's own Node (its .node), not the one this run started with.
_inst_kept_node() {
  local v
  [ "${2:-9}" -eq 0 ] || return 0
  v=$(_pn_tree_node "$1" 2>/dev/null) && _pn_on_disk "$v" && _pn_use "$v"
  return 0
}
