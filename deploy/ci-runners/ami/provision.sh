#!/usr/bin/env bash
# provision.sh — builds the spot runner image, as root, on the Packer build instance (runner.pkr.hcl). Never run it on
# any other machine: it creates users, rewrites the firewall and installs into /opt.
#
# What a job finds on the instance, and what it does not:
#   - the user `runner`, which runs the job: no sudo, in no group but its own, no docker (no workflow here uses a
#     container), and no route to the instance metadata service, so no step can borrow the instance role;
#   - tmux, jq, strace, python3 and git, so server-deps installs no apt package; build tools for node-pty;
#   - Node 22.24.0 and 22.16.0 in the toolcache, where setup-node looks first;
#   - Chromium and its libraries for the browser tests, in /opt/ms-playwright;
#   - a warm npm cache for server, agent, ui and pwa, so an `npm ci` on a cache miss downloads little;
#   - the Actions runner at a pinned version and checksum, and the pre-job policy hook (job-policy.mjs).
set -euo pipefail

: "${RUNNER_VERSION:?}" "${RUNNER_SHA256:?}" "${NODE_PRIMARY_VERSION:?}" "${NODE_PRIMARY_SHA256:?}"
: "${NODE_FLOOR_VERSION:?}" "${NODE_FLOOR_SHA256:?}" "${GITHUB_REPOSITORY_BAKED:?}"
build=/tmp/ccrc-build
toolcache=/opt/hostedtoolcache

cloud-init status --wait >/dev/null || true

# --- packages -------------------------------------------------------------------------------------------------------
apt-get update
apt-get -y upgrade
apt-get -y install --no-install-recommends \
  ca-certificates curl git jq tmux strace python3 python3-venv unzip xz-utils zstd build-essential nftables
snap install aws-cli --classic
ln -sf /snap/bin/aws /usr/local/bin/aws

# --- the job user: no sudo, no docker -------------------------------------------------------------------------------
useradd --create-home --shell /bin/bash --user-group runner
install -d -o root -g root -m 0755 /opt/ccrc-ci

# --- Node, in the toolcache layout setup-node reads (<version>/arm64 plus arm64.complete) ---------------------------
install_node() {
  local version="$1" sha="$2" tarball="node-v$1-linux-arm64.tar.xz"
  local dest="$toolcache/node/$version/arm64"
  curl --fail --location --silent --show-error --max-time 300 -o "$build/$tarball" "https://nodejs.org/dist/v$version/$tarball"
  (cd "$build" && printf '%s  %s\n' "$sha" "$tarball" | sha256sum -c -)
  mkdir -p "$dest"
  tar -xJf "$build/$tarball" -C "$dest" --strip-components=1
  touch "$toolcache/node/$version/arm64.complete"
  rm -f "$build/$tarball"
}
install_node "$NODE_PRIMARY_VERSION" "$NODE_PRIMARY_SHA256"
install_node "$NODE_FLOOR_VERSION" "$NODE_FLOOR_SHA256"
ln -sfn "$toolcache/node/$NODE_PRIMARY_VERSION/arm64" /opt/ccrc-ci/node
node_bin="/opt/ccrc-ci/node/bin"

# --- the Actions runner ---------------------------------------------------------------------------------------------
runner_tar="actions-runner-linux-arm64-$RUNNER_VERSION.tar.gz"
curl --fail --location --silent --show-error --max-time 300 -o "$build/$runner_tar" \
  "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/$runner_tar"
(cd "$build" && printf '%s  %s\n' "$RUNNER_SHA256" "$runner_tar" | sha256sum -c -)
mkdir -p /opt/actions-runner
tar -xzf "$build/$runner_tar" -C /opt/actions-runner
rm -f "$build/$runner_tar"
/opt/actions-runner/bin/installdependencies.sh

# --- the pre-job policy hook, root-owned, read-only to the job ------------------------------------------------------
install -o root -g root -m 0644 "$build/job-policy.mjs" /opt/ccrc-ci/job-policy.mjs
install -o root -g root -m 0755 "$build/job-started.sh" /opt/ccrc-ci/job-started.sh
printf '%s\n' "$GITHUB_REPOSITORY_BAKED" > /opt/ccrc-ci/expected-repository
chmod 0644 /opt/ccrc-ci/expected-repository

# The runner reads .env at start: the toolcache, the browser path, the image's name, and the hook.
cat > /opt/actions-runner/.env <<EOF
LANG=C.UTF-8
ImageOS=ubuntu24
RUNNER_TOOL_CACHE=$toolcache
AGENT_TOOLSDIRECTORY=$toolcache
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
CCRC_RUNNER_IMAGE=spot-arm64
ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/ccrc-ci/job-started.sh
EOF
chown -R runner:runner /opt/actions-runner "$toolcache"

# --- the warm npm cache (tarballs only: --ignore-scripts, the trees are thrown away) --------------------------------
chown -R runner:runner "$build/warm"
for pkg in server agent ui pwa; do
  sudo -u runner -H env PATH="$node_bin:$PATH" bash -c \
    "cd '$build/warm/$pkg' && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error"
done

# --- Chromium and its libraries for the browser tests, at the version pwa's lockfile pins --------------------------
mkdir -p /opt/ms-playwright
(cd "$build/warm/pwa" && PATH="$node_bin:$PATH" PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
  ./node_modules/.bin/playwright install --with-deps chromium)
chmod -R a+rX /opt/ms-playwright
rm -rf "$build/warm"

# --- no route from the job user to the instance metadata service ----------------------------------------------------
# The hop limit of 1 keeps containers off it; this keeps the job user's own processes off it. The start script, which
# runs as root before the job, still reads its config and token; the job inherits no AWS credential.
install -d -m 0755 /etc/ccrc-ci
cat > /etc/ccrc-ci/imds-guard.nft <<'EOF'
table inet ccrc_imds_guard {
  chain output {
    type filter hook output priority 0; policy accept;
    meta skuid "runner" ip daddr 169.254.169.254 reject
    meta skuid "runner" ip6 daddr fd00:ec2::254 reject
  }
}
EOF
cat > /etc/systemd/system/ccrc-imds-guard.service <<'EOF'
[Unit]
Description=Drop the job user's traffic to the instance metadata service
DefaultDependencies=no
Before=network-pre.target cloud-final.service
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/ccrc-ci/imds-guard.nft

[Install]
WantedBy=multi-user.target
EOF
systemctl enable ccrc-imds-guard.service

# --- the module's start script, once per boot -----------------------------------------------------------------------
install -D -o root -g root -m 0755 "$build/start-runner.sh" /var/lib/cloud/scripts/per-boot/start-runner.sh

# --- leave nothing of the build behind ------------------------------------------------------------------------------
rm -rf "$build"
apt-get clean
rm -rf /var/lib/apt/lists/*
cloud-init clean --logs --seed
