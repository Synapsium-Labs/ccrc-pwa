#!/usr/bin/env bash
# Places the stub `claude` beside this script at $HOME/.local/bin/claude, where the roster's first home-able account
# keeps its launcher. A fixture HOME only: it replaces whatever is there and touches nothing else.
set -eu
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$HOME/.local/bin"
cp -f "$here/claude" "$HOME/.local/bin/claude"
chmod 0755 "$HOME/.local/bin/claude"
