#!/usr/bin/env bash
# Root, before each image build (ccrc-ci-image.service's ExecStartPre=+): bring the root-owned clone the image is built
# from to the head of main, fast-forward only. A head that is not a descendant of the one checked out is refused, and
# the build then runs from the commit already there.
set -euo pipefail
readonly SRC=/opt/ccrc-ci-src
if [ "$(stat -c %u "$SRC")" != 0 ]; then echo "ccrc-ci refresh: $SRC is not root's; refusing" >&2; exit 1; fi
old="$(git -C "$SRC" rev-parse HEAD)"
git -C "$SRC" fetch --quiet origin main
new="$(git -C "$SRC" rev-parse FETCH_HEAD)"
if [ "$old" = "$new" ]; then echo "ccrc-ci refresh: already at $new"; exit 0; fi
if ! git -C "$SRC" merge-base --is-ancestor "$old" "$new"; then
  echo "ccrc-ci refresh: main's head $new does not descend from $old; building from $old" >&2
  exit 0
fi
git -C "$SRC" checkout --quiet --detach "$new"
echo "ccrc-ci refresh: $old -> $new"
