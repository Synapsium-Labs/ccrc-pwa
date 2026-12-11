#!/usr/bin/env bash
# As ccrc-ci (ccrc-ci-image.service, or install.sh through systemd-run): build the runner image from the root-owned
# clone, with every pin from pins.env and the apt list from the server-deps action, tag it `current`, and keep the
# previous build one week for a rollback by tag. Nothing from a job's checkout is in the build context.
set -euo pipefail
readonly SRC=/opt/ccrc-ci-src
readonly CTX="$SRC/.github/ci/runner"
readonly REPO_IMAGE=localhost/ccrc-ci-runner
# shellcheck source=.github/ci/runner/lib.sh
. "$CTX/lib.sh"

pins="$CTX/pins.env"
image="$(pool_pin UBUNTU_IMAGE "$pins")"
if ! [[ "$image" =~ @sha256:[0-9a-f]{64}$ ]]; then echo "ccrc-ci image: UBUNTU_IMAGE is not pinned by digest" >&2; exit 1; fi
apt="$(pool_apt_packages "$SRC/.github/actions/server-deps/action.yml")"
sha="$(git -C "$SRC" rev-parse HEAD)"
tag="$(date -u +%Y%m%d%H%M%S)"

args=(--build-arg "UBUNTU_IMAGE=$image" --build-arg "APT_PACKAGES=$apt")
for key in NODE_LTS_VERSION NODE_LTS_SHA256 NODE_FLOOR_VERSION NODE_FLOOR_SHA256 RUNNER_VERSION RUNNER_SHA256 \
  GH_VERSION GH_SHA256; do
  args+=(--build-arg "$key=$(pool_pin "$key" "$pins")")
done

podman --cgroup-manager=cgroupfs --events-backend=file build \
  --pull=missing --no-cache \
  --label "org.ccrc.ci.source=$sha" \
  "${args[@]}" \
  -f "$CTX/Containerfile" -t "$REPO_IMAGE:$tag" "$CTX"
podman tag "$REPO_IMAGE:$tag" "$REPO_IMAGE:current"
# Old builds: keep `current` and anything younger than a week.
podman image prune --all --force --filter until=168h >/dev/null || true
echo "ccrc-ci image: built $REPO_IMAGE:$tag from $sha"
