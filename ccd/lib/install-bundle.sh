# install-bundle.sh -- the update's choice of asset (a platform bundle or the platform-free tarball), the check of a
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
  UPD_TARNAME="$want"; UPD_TARSUM="$sum"; UPD_ASSET_PLATFORM="$plat"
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
