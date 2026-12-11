#!/usr/bin/env bash
# fetch-lambdas.sh — download the runner module's two Lambda bundles for the pinned module version into lambdas/,
# and refuse unless each matches its pinned sha256 (the digests GitHub records for the release's assets).
# Run from anywhere; it writes beside itself. A module upgrade changes MODULE_VERSION, both digests and runners.tf's
# `version` in one reviewed edit (server/test/ci-runners-isolation.test.ts pins that they agree).
#
# Optional, and stronger: `gh attestation verify lambdas/<zip> -R github-aws-runners/terraform-aws-github-runner`
# checks the release's build provenance as well.
set -euo pipefail

MODULE_VERSION=8.1.2
DIGESTS='
webhook.zip 7b572bd5c13158f103decf6d2df7e9db3cfa44be5734905d87552f906b479427
runners.zip 4520c85c42473e6d42a124817af0ab526eab4e9782938b5bedc16a12c6d16fc1
'

here="$(cd "$(dirname "$0")" && pwd)"
dir="$here/lambdas"
mkdir -p "$dir"

sum() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c -; else shasum -a 256 -c -; fi
}

while read -r zip digest; do
  [ -n "$zip" ] || continue
  url="https://github.com/github-aws-runners/terraform-aws-github-runner/releases/download/v$MODULE_VERSION/$zip"
  tmp="$dir/.$zip.part"
  curl --fail --location --silent --show-error --max-time 120 -o "$tmp" "$url"
  if ! (cd "$dir" && printf '%s  %s\n' "$digest" ".$zip.part" | sum >/dev/null); then
    rm -f "$tmp"
    echo "fetch-lambdas: $zip does not match its pinned sha256; refusing" >&2
    exit 1
  fi
  mv "$tmp" "$dir/$zip"
  echo "fetch-lambdas: $zip v$MODULE_VERSION verified"
done <<< "$DIGESTS"
