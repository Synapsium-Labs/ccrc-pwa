#!/usr/bin/env bash
# Places the stub `claude` beside this script at $HOME/.local/bin/claude, where the roster's first home-able account
# keeps its launcher. A fixture HOME only: it replaces whatever is there and touches nothing else.
# With no `claude` beside it, it fetches the stub from $CCRC_E2E_STUB_CLAUDE_URL instead (the install proof's e2e legs
# serve this script over HTTP), and refuses in one line when that variable is empty.
set -eu
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$HOME/.local/bin"
if [ -f "$here/claude" ]; then
  cp -f "$here/claude" "$HOME/.local/bin/claude"
else
  # Served by the install proof's local release server (effortless install wave 11): the bootstrap fetches this script
  # alone into a staging directory, so no `claude` sits beside it, and the stub is fetched from the URL the driver names.
  url="${CCRC_E2E_STUB_CLAUDE_URL:-}"
  if [ -z "$url" ]; then
    echo "install-claude.sh: no claude beside this script and CCRC_E2E_STUB_CLAUDE_URL is empty" >&2
    exit 1
  fi
  part="$HOME/.local/bin/.claude.part.$$"
  curl -fsSL -o "$part" "$url"
  mv -f "$part" "$HOME/.local/bin/claude"
fi
chmod 0755 "$HOME/.local/bin/claude"
