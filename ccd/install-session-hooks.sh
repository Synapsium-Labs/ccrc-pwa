#!/usr/bin/env bash
# install-session-hooks.sh — converges each wrapper home's settings.json on
# two things: session-hook.sh registered under every handled event, and the
# statusLine pointer seeded if absent. Idempotent and provably
# non-destructive: existing entries survive byte-identical, managed hook
# entries are recognized by their command containing /session-hook.sh (so
# re-runs sweep stale paths and converge), jq validates before every swap,
# and each rewritten file is backed up first. A settings.json this script
# broke would break every future session of that home — hence the paranoia.
#
# statusLine is load-bearing, not cosmetic: statusline-command.sh writes the
# ~/.cc-limits telemetry ccd's auto-swap and server placement decisions
# consume, and ccd parses its ctx segment to drive auto-compact — but
# nothing else in this repo has ever WRITTEN this settings.json key; the
# reference fleet's entries are hand-made history. Seeding is set-if-absent
# ONLY: an operator's customized statusLine is user-owned and must survive
# every re-run untouched — converge, don't damage.
#
# Deploy-time only (not the hook hot path): no timing budget here.
set -euo pipefail
# THE BOX'S NODE (effortless install wave 5): the private Node the current tree names, else PATH's, by the one resolver
# (`_pn_resolve`, ccd/lib/private-node.sh); a box placed before that library runs PATH's, as before.
_pn_lib="${BASH_SOURCE[0]%/*}/lib/private-node.sh"; [ -f "$_pn_lib" ] || _pn_lib="$HOME/.local/libexec/ccrc/lib/private-node.sh"
{ . "$_pn_lib" && _pn_resolve; } 2>/dev/null || : "${CCRC_NODE:=node}"

# The DEPLOYED path — deploy.sh ships session-hook.sh to ~/.cc-sessions on
# the fleet host; $HOME is left unexpanded (single-quoted) so it resolves
# per-session at hook-run time, not to this installer's own $HOME.
HOOK_CMD='bash "$HOME/.cc-sessions/session-hook.sh"'
# HOOK_TIMEOUT_S bounds every managed hook run but SessionEnd's (D-4418, review 316 F24).
# One open(2) no builtin can make non-blocking remains in the hook: the history spool
# append, if a FIFO is swapped in between its regular-file test and its `>>`. Claude Code
# kills a command hook at its entry's `timeout`; 600 s is its own default (measured, history
# spec §4.1), so writing it changes nothing today and keeps the bound this tree's. A shorter
# bound would move every managed path's fail-open point (the merge deny, the compaction
# card): an operator decision, not this fix's. SessionEnd's entry carries NONE: Claude Code
# runs SessionEnd hooks under its own 1.5 s budget (CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS,
# measured on 2.1.292), which a configured `timeout` RAISES, to min(timeout, 60 s), on every
# exit and /clear; and the history spool append never runs on SessionEnd. The delegation spool's append does (delegation broker
# wave 3): one `printf` to a regular file the hook has just tested, in builtins, so it fits that budget, and the FIFO hazard
# above applies to it the same way (a SessionEnd killed at 1.5 s loses one hint, which the census backstops).
HOOK_TIMEOUT_S=600
# Same discipline as HOOK_CMD: $HOME left unexpanded, resolved per-session.
STATUSLINE_CMD='bash "$HOME/.claude/statusline-command.sh"'
# Events that get a matcher-less managed entry. PreToolUse is handled
# separately below because it alone carries matcher "*", which reaches every tool: Agent, Task, Workflow and Bash for the
# delegation spool (the hook decides what to record; ToolSearch is a tool name, not an event, and records nothing).
# The delegation spool records SessionStart, PreToolUse, PostToolUse, SubagentStart, SubagentStop, UserPromptSubmit and
# SessionEnd, every one of which is below. WorktreeCreate and WorktreeRemove are NEVER registered: a registered hook for
# either REPLACES Claude Code's own worktree handling (spec 2026-10-04 §3.1), and creation and removal are measured by the
# census instead. `install-session-hooks.test.ts` pins both halves.
#
# This list and session-hook.sh's `case "$event"` arms are the same set written
# twice, and they DRIFTED: the hook grew a SessionStart arm (F1) that was never
# added here, so it was dead code on the fleet for months (D-306 (was D-B8-10); found
# independently as this branch's Task 5). The pairing is now a mechanism, not a
# convention — install-session-hooks.test.ts derives the expected set from the
# hook's own case block and fails on any divergence.
EVENTS_JSON='["UserPromptSubmit","PostToolUse","PermissionRequest","Stop","StopFailure","SubagentStart","SubagentStop","PreCompact","PostCompact","SessionStart","SessionEnd","PreModelSwitch","PostModelSwitch"]'
TS=$(date +%Y%m%d-%H%M%S)
BACKUPS="$HOME/ccrc-backups/$TS"

# The default home list is the ROSTER's config dirs, read at run time from the
# same generated file ccd sources — not a literal array kept in step with it by
# hand and pinned by a fixture test. `_ccrc_cfg_dir` resolves $HOME per process,
# so this installer's own $HOME is what the paths land under, which is what lets
# the test harness point the whole run at a fixture home.
#
# EVERY account, not a hooks-able subset: there is no such concept. A box that
# does not have some of the roster's wrappers is ordinary, and the loop below
# already `continue`s past a directory that is not there.
#
# `--remove` (stage 4, Task 8 — `ccrc uninstall`) runs the SWEEP half of the
# converge and never the insert half: managed entries go, unmanaged entries
# survive byte-identically, and the statusLine is not touched in either
# direction (seed-if-absent on install, operator-owned always — removal has
# no more business inspecting it than installation does). It lives HERE, not
# in `ccrc`, because the `unmanaged` predicate below is the ONE definition of
# "which settings.json entries are ccrc's" and a second spelling in the
# uninstaller is exactly how the two would come to disagree about whose entry
# a file holds. Parsed BEFORE --homes, which consumes the rest of argv.
MODE=install
if [[ "${1:-}" == --remove ]]; then MODE=remove; shift; fi
homes=()
if [[ "${1:-}" == --homes ]]; then shift; homes=("$@")
else
  # shellcheck source=/dev/null
  source "$HOME/.ccrc/accounts.sh" \
    || { echo "install-session-hooks: no account roster at $HOME/.ccrc/accounts.sh — generate it from ~/.ccrc/accounts.json first" >&2; exit 1; }
  for _a in "${CCRC_ACCOUNTS[@]}"; do homes+=("$(_ccrc_cfg_dir "$_a")"); done
fi

# Sweep every managed entry (filename match, so stale paths get replaced
# too), then insert exactly one managed entry per event — PreToolUse with
# matcher "*", the rest matcher-less — and drop any event array left empty
# by the sweep. Built with --argjson over a fixed events array rather than
# shell string interpolation into the jq program: same behavior, no
# quoting-through-quoting to get wrong.
#
# One write cycle, two convergers: after the .hooks assignment, seed
# statusLine only when the key is entirely absent — has("statusLine") is
# true for ANY existing value, custom or not, so an operator's own statusLine
# is never inspected let alone replaced. This keeps the byte-level converge
# check below intact (a single "next" computed per run, compared once).
# The predicate is spelled ONCE and shared by both modes — `ccrc uninstall`
# rides `--remove` precisely so that this line stays the single definition of
# ccrc's entry.
#
# PER HOOK, NOT PER ENTRY (option B, 2026-10-15): `own` is ccrc's hook command
# (filename match). A group holding one is rewritten without it, keeping its
# `matcher`, its other keys and every foreign hook in order, and dropped only
# when the sweep emptied it; a group holding none (a foreign group with an empty
# `hooks` list included) is untouched. A non-object hook is foreign and kept.
JQ_UNMANAGED='def own: type == "object" and ((.command // "") | tostring | contains("/session-hook.sh"));
def unmanaged: map(if type == "object" and any((.hooks // [])[]?; own)
                   then (.hooks |= map(select(own | not))) | select((.hooks | length) > 0)
                   else . end);'
JQ_PROGRAM="$JQ_UNMANAGED"'
.hooks = ((.hooks // {})
  | with_entries(.value |= unmanaged)
  | reduce $events[] as $ev (.; .[$ev] = ((.[$ev] // []) + [{hooks:[{type:"command", command:$cmd} + (if $ev == "SessionEnd" then {} else {timeout:$tmo} end)]}]))
  | .PreToolUse = ((.PreToolUse // []) + [{matcher:"*", hooks:[{type:"command", command:$cmd, timeout:$tmo}]}])
  | with_entries(select(.value != [])))
| if has("statusLine") then . else .statusLine = {type:"command", command:$sl} end
'
# The sweep alone. An empty `.hooks` left behind is DELETED rather than kept
# as `{}` — a file that never had the key must not gain one from a removal,
# or the byte-level converge check below would rewrite a file this mode has
# no changes for.
JQ_REMOVE="$JQ_UNMANAGED"'
.hooks = ((.hooks // {}) | with_entries(.value |= unmanaged) | with_entries(select(.value != [])))
| if .hooks == {} then del(.hooks) else . end
'

rc=0
for dir in "${homes[@]}"; do
  [[ -d "$dir" ]] || continue
  f="$dir/settings.json"
  if [[ -f "$f" ]]; then
    jq empty "$f" 2>/dev/null || { echo "install-session-hooks: $f is not valid JSON — refusing" >&2; rc=1; continue; }
    cur=$(cat "$f")
  else
    # Nothing to remove FROM: a home with no settings.json must not gain one
    # from an uninstall.
    [[ "$MODE" == remove ]] && continue
    cur='{}'
  fi

  prog="$JQ_PROGRAM"
  [[ "$MODE" == remove ]] && prog="$JQ_REMOVE"
  next=$(jq --arg cmd "$HOOK_CMD" --argjson events "$EVENTS_JSON" --argjson tmo "$HOOK_TIMEOUT_S" --arg sl "$STATUSLINE_CMD" "$prog" <<<"$cur") \
    || { echo "install-session-hooks: merge failed for $f" >&2; rc=1; continue; }

  # Converged already? Do not touch the file (idempotence is byte-level: the
  # next run's re-derived JSON compares equal under key-sorted normalization,
  # so we skip the write and the file's bytes stay exactly what they were).
  if [[ -f "$f" ]] && [[ "$(jq -S . <<<"$next")" == "$(jq -S . "$f")" ]]; then continue; fi

  jq empty <<<"$next" || { rc=1; continue; }
  if [[ -f "$f" ]]; then mkdir -p "$BACKUPS"; cp -a "$f" "$BACKUPS/$(basename "$dir").settings.json"; fi
  tmp="$f.tmp.$$"
  jq . <<<"$next" > "$tmp" && mv -f "$tmp" "$f" || { rm -f "$tmp"; rc=1; }
done

# THE CHILDREN'S DENY FILE (spec §6.6, plan Task 15, D-5299). ONE managed file per box,
# `~/.cc-sessions/child-deny.settings.json`, whose `permissions.deny` is `CHILD_DENY_RULES`
# (`shared/api.ts`); `ccd` passes it with `--settings` only when it spawns a row with
# `.child`, so no home's own settings.json is touched and top-level sessions keep today's
# settings ("Children only"). This is the documented second copy, held equal to the
# TypeScript list by iteration in `install-session-hooks.test.ts`. The path-qualified
# forms (`Bash(*/ccd ws-rm:*)` and the like) wait on plan Task 13's rig result:
# CHILD_DENY_PATH_QUALIFIED is the bash twin of the TypeScript constant: turning them on is
# two flips (the iteration test holds them equal) and one test update (the `false` pin).
CHILD_DENY_PATH_QUALIFIED=0
CHILD_DENY_FILE="$HOME/.cc-sessions/child-deny.settings.json"
# D-5696 (spec §7.6): Claude Code's own `install` and `update` are denied under its name and, when the roster names
# its upstream account otherwise, under that id too (`childDenyRules` in shared/api.ts). The id is read from the
# generated roster in a subshell, on `--homes` runs as on roster-wide ones, and admitted only in the roster id's shape
# (`ID_RE`, shared/roster.ts); no roster, or an id that is not one, is the `claude` name alone.
_child_deny_upstream() {
  local u=""
  [[ -f "$HOME/.ccrc/accounts.sh" ]] \
    && u=$( source "$HOME/.ccrc/accounts.sh" >/dev/null 2>&1; printf '%s' "${CCRC_UPSTREAM:-}" )
  if [[ "$u" =~ ^[a-z][a-z0-9-]{0,31}$ && "$u" != claude ]]; then printf '%s' "$u"; fi
  return 0
}
_child_deny_json() {
  local heads_ccd=() heads_ccrc=() claudes=(claude) up v h p n rules=()
  # Each command by both its names (rebrand phase 3, `commandNames` in shared/api.ts), each name with its forms.
  for n in ccd ovd; do heads_ccd+=("$n"); if (( CHILD_DENY_PATH_QUALIFIED )); then heads_ccd+=("*/$n" "~/.local/bin/$n"); fi; done
  for n in ccrc overlord; do heads_ccrc+=("$n"); if (( CHILD_DENY_PATH_QUALIFIED )); then heads_ccrc+=("*/$n" "~/.local/bin/$n"); fi; done
  up=$(_child_deny_upstream); [[ -z "$up" ]] || claudes+=("$up")
  for v in ws-rm ws-reap 'ws-gc --prune' ws-archive ws-restore ws-reclaim ws-expire ws-collect ws-orphan scratch-rescue ws-shed-deps keep-awake ws-lease-mark delegation-adopt docs-folder roll claude; do
    for h in "${heads_ccd[@]}"; do rules+=("Bash($h $v:*)"); done
  done
  # The child-scope verbs (D-8978, `CHILD_SCOPE_DENY_CCD_VERBS` in shared/api.ts): no SAFETY verb, but no child's either.
  for v in ws-add kit-run; do   # kit-run: Kit W3 PR B, the person's hand run (`ccrc run`)
    for h in "${heads_ccd[@]}"; do rules+=("Bash($h $v:*)"); done
  done
  for v in update rollback rollout setup 'sizing apply'; do   # setup: the terminal finish (wave 9); sizing apply (wave 3)
    for h in "${heads_ccrc[@]}"; do rules+=("Bash($h $v:*)"); done
  done
  for p in "${claudes[@]}"; do
    for v in install update; do
      rules+=("Bash($p $v:*)")
      if (( CHILD_DENY_PATH_QUALIFIED )); then rules+=("Bash(*/$p $v:*)" "Bash(~/.local/bin/$p $v:*)"); fi
    done
  done
  printf '%s\n' "${rules[@]}" | jq -R . | jq -s '{permissions:{deny:.}}'
}
# THE DENY FILE'S DIGEST HISTORY (Overlord approvals PR 0, plan 2026-11-18-overlord-approvals.md §3.2.1). Every child
# records the digest of the deny file it was spawned with (`$REG/<id>.deny-settings`), and a running Claude Code pins a
# `--settings` file's content at start, so a child spawned before a changed list carries the older digest for life. This
# file lists every digest the managed file has had, one `<digest> <epoch ms>` line each, newest last, at most
# CHILD_DENY_DIGESTS_MAX lines (`server/src/coord/approvalDenyFloor.ts` holds the reader's copy of both names). The hook
# routes a child whose digest the history names, and the server holds its prompt and refuses its allow.
# THIS IS ITS ONE WRITER. A run that rewrites the deny file first records the OUTGOING file's digest (a regular file,
# never a symlink's target), then the incoming one; any run records the current file's digest. Each is added only when it
# is not the last line already (the coordinator's plan-review ruling F1, 2026-11-18), so an unchanged file whose digest is
# last writes nothing, and a box whose file predates the history records it once. Children spawned under a deny file
# older than the first run that kept this history are not named, and route only once respawned, renewed or rolled.
# Lines not of the shape are dropped when it rewrites. Written to a temporary file and
# renamed over, so a symlink at the name is replaced, never followed. With no sha256 tool, no line is written: those
# children are refused as before, the safe direction. `--remove` leaves it, as it leaves the deny file (D-5392).
CHILD_DENY_DIGESTS="$HOME/.cc-sessions/child-deny.digests"
CHILD_DENY_DIGESTS_MAX=32
# The tools are the hook's own `_apr_sha256`'s, in its order: `shasum -a 256` ships on macOS and with perl on Linux,
# and node is the fallback. This file cannot source ccd's platform block, so it spells no GNU-only tool.
_child_deny_sha256() {   # <file> -> 64 lowercase hex on stdout; rc 1 with no tool or an unreadable file
  local s=""
  if command -v shasum >/dev/null 2>&1; then s=$(shasum -a 256 < "$1" 2>/dev/null) || return 1
  elif command -v "$CCRC_NODE" >/dev/null 2>&1; then
    s=$("$CCRC_NODE" -e 'process.stdout.write(require("crypto").createHash("sha256").update(require("fs").readFileSync(0)).digest("hex"))' < "$1" 2>/dev/null) || return 1
  else return 1; fi
  s="${s%% *}"; [[ "$s" =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s' "$s"
}
_child_deny_epoch_ms() {
  local e="${EPOCHREALTIME:-}" s f
  if [[ -n "$e" ]]; then s="${e%%[.,]*}" f="${e#*[.,]}000"; printf '%s%s' "$s" "${f:0:3}"; else printf '%s000' "$(date +%s)"; fi
}
# --remove leaves the file alone (D-5392): it is the BOX's, and `ccrc account remove`
# runs `--remove --homes <one home>`, so deleting it here stripped every other account's
# children of the deny layer. `ccrc uninstall`'s `_uninst_cc_sessions` is its one remover.
deny_out=""
if [[ "$MODE" != remove ]]; then
  # The parent by expansion, never `dirname`: `ccrc doctor --fix` re-runs this script on the
  # doctor's own PATH, which carries no `dirname` (its delegation-hooks --fix fixture holds it).
  mkdir -p -- "${CHILD_DENY_FILE%/*}" 2>/dev/null || :
  if ! deny_next=$(_child_deny_json) || ! jq empty <<<"$deny_next"; then
    echo "install-session-hooks: could not build $CHILD_DENY_FILE" >&2; rc=1
  # Byte-level converge, as the homes above: an unchanged file keeps its bytes (and so
  # its digest, which every child's `.deny-settings` was recorded against).
  elif [[ -L "$CHILD_DENY_FILE" || ! -f "$CHILD_DENY_FILE" || "$(cat "$CHILD_DENY_FILE")" != "$deny_next" ]]; then
    # The outgoing file's digest, taken before the rename: the history below records it ahead of the incoming one.
    if [[ -f "$CHILD_DENY_FILE" && ! -L "$CHILD_DENY_FILE" ]]; then deny_out=$(_child_deny_sha256 "$CHILD_DENY_FILE") || deny_out=""; fi
    deny_tmp="$CHILD_DENY_FILE.tmp.$$"
    printf '%s\n' "$deny_next" > "$deny_tmp" && mv -f "$deny_tmp" "$CHILD_DENY_FILE" \
      || { rm -f "$deny_tmp"; echo "install-session-hooks: could not write $CHILD_DENY_FILE" >&2; rc=1; }
  fi
fi

if [[ "$MODE" != remove && -f "$CHILD_DENY_FILE" && ! -L "$CHILD_DENY_FILE" ]]; then
  if ! deny_sum=$(_child_deny_sha256 "$CHILD_DENY_FILE"); then
    echo "install-session-hooks: could not take the sha256 of $CHILD_DENY_FILE; $CHILD_DENY_DIGESTS is not updated" >&2
  else
    deny_hist=() deny_line=""
    if [[ -f "$CHILD_DENY_DIGESTS" && ! -L "$CHILD_DENY_DIGESTS" ]]; then
      while IFS= read -r deny_line || [[ -n "$deny_line" ]]; do
        [[ "$deny_line" =~ ^[0-9a-f]{64}\ [0-9]{1,16}$ ]] && deny_hist+=("$deny_line")
      done < "$CHILD_DENY_DIGESTS"
    fi
    deny_added=0
    for deny_d in "$deny_out" "$deny_sum"; do
      [[ -n "$deny_d" ]] || continue
      deny_last=""; (( ${#deny_hist[@]} == 0 )) || deny_last="${deny_hist[${#deny_hist[@]}-1]}"
      [[ "${deny_last%% *}" != "$deny_d" ]] || continue
      deny_hist+=("$deny_d $(_child_deny_epoch_ms)"); deny_added=1
    done
    if (( deny_added )); then
      (( ${#deny_hist[@]} <= CHILD_DENY_DIGESTS_MAX )) || deny_hist=("${deny_hist[@]: -CHILD_DENY_DIGESTS_MAX}")
      deny_hist_tmp="$CHILD_DENY_DIGESTS.tmp.$$"
      printf '%s\n' "${deny_hist[@]}" > "$deny_hist_tmp" && mv -f "$deny_hist_tmp" "$CHILD_DENY_DIGESTS" \
        || { rm -f "$deny_hist_tmp"; echo "install-session-hooks: could not write $CHILD_DENY_DIGESTS" >&2; rc=1; }
    fi
  fi
fi

# THE ACCOUNT DENY FILE (D-6202; accounts plan Task A9, spec §3.1). The box's second managed file,
# `~/.cc-sessions/account-deny.settings.json`, whose `permissions.deny` is `ACCOUNT_DENY_RULES`
# (`shared/api.ts`): the mutating `ccrc account` subs, `seed`, `openrouter-management` with every sub,
# `ccd-account-auth`, `ccd account-pane`, `ccrc setup`, Read of the secret and scratch paths and `agent.env`, and
# writes under `.auth/` and `.accounts/`, writes of the roster and its mirror, direct runs of `deploy/account-op.mjs`, and the claude.ai Linear connector's tools (`LINEAR_MCP_DENY`). `ccd` passes it to EVERY session's spawn in its one
# `--settings`. It never names a swap path (the operator's Q8 ruling of 2026-10-19): no `ccd` or `ovd` rule but
# `account-pane`, no bare `ccrc account` or `overlord account`, no `env`/`printenv` rule (the hook refuses only their bare forms).
# The documented second copy, held equal to the TypeScript list by iteration in `account-deny.test.ts`.
# Written as the children's file is (byte-level converge; `--remove` leaves it, as D-5392 rules).
ACCOUNT_DENY_FILE="$HOME/.cc-sessions/account-deny.settings.json"
_account_deny_json() {
  local w n p rules=()
  for w in add auth-start auth-code auth-cancel set check enable disable credential remove seed \
           openrouter-management 'openrouter-management ceiling'; do
    for n in ccrc overlord; do rules+=("Bash($n account $w:*)"); done
  done
  rules+=('Bash(ccd-account-auth:*)' 'Bash(ccd account-pane:*)' 'Bash(ovd account-pane:*)')
  rules+=('Bash(ccrc setup:*)' 'Bash(overlord setup:*)')   # the operator's terminal finish (effortless install wave 9)
  for p in 'bash ccd/ccrc-setup' 'bash ./ccd/ccrc-setup' './ccd/ccrc-setup'; do rules+=("Bash($p:*)"); done   # its script run directly (D-9454)
  # shellcheck disable=SC2088  # a deny rule's path keeps its literal tilde: Claude Code expands it, not bash
  for p in '~/.cc-secrets/**' '~/.ccrc/auth-scratch/**' '~/.ccrc/codex/*/runtime.env' '~/.ccrc/agent.env' \
           '~/.ccrc/linear/**' '~/.ccrc/linear.key' '~/.ccrc/operator-secrets/**' \
           '~/.ccrc/operator-model.db*' '~/.ccrc/privacy-journal.log' '~/.ccrc/privacy-journal.torn/**' '~/ccrc-backups/*/operator-model.db*' \
           '~/.ccrc/coordination-restore.stage/*/operator-model.db*' '~/.ccrc/coordination-restore.foreign/*/operator-model.db*' '~/.cc-sessions/.door/**' '~/.cc-sessions/kit/cred/**'; do
    rules+=("Read($p)")
  done
  # shellcheck disable=SC2088  # a deny rule's path keeps its literal tilde: Claude Code expands it, not bash
  for p in '~/.cc-sessions/.auth/**' '~/.cc-sessions/.accounts/**' '~/.cc-sessions/.door/**' '~/.ccrc/authority-witness.json' \
           '~/.cc-sessions/kit/**' '~/.cc-sessions/*.kit' '~/.cc-sessions/*.kitpin' '~/.cc-sessions/*.launchcred' '~/.ccrc/kit/**'; do rules+=("Edit($p)"); done
  # shellcheck disable=SC2088  # a deny rule's path keeps its literal tilde: Claude Code expands it, not bash
  for p in '~/.ccrc/accounts.json' '~/.ccrc/accounts.sh'; do rules+=("Edit($p)"); done   # ACCOUNT_ROSTER_FILES
  for p in 'node deploy/account-op.mjs' 'node ./deploy/account-op.mjs' './deploy/account-op.mjs'; do rules+=("Bash($p:*)"); done   # ACCOUNT_OP_RUNS
  rules+=('mcp__claude_ai_Linear')   # LINEAR_MCP_DENY (D-7674): the claude.ai Linear connector's tools
  printf '%s\n' "${rules[@]}" | jq -R . | jq -s '{permissions:{deny:.}}'
}
if [[ "$MODE" != remove ]]; then
  mkdir -p -- "${ACCOUNT_DENY_FILE%/*}" 2>/dev/null || :
  if ! acct_next=$(_account_deny_json) || ! jq empty <<<"$acct_next"; then
    echo "install-session-hooks: could not build $ACCOUNT_DENY_FILE" >&2; rc=1
  elif [[ -L "$ACCOUNT_DENY_FILE" || ! -f "$ACCOUNT_DENY_FILE" || "$(cat "$ACCOUNT_DENY_FILE")" != "$acct_next" ]]; then
    acct_tmp="$ACCOUNT_DENY_FILE.tmp.$$"
    printf '%s\n' "$acct_next" > "$acct_tmp" && mv -f "$acct_tmp" "$ACCOUNT_DENY_FILE" \
      || { rm -f "$acct_tmp"; echo "install-session-hooks: could not write $ACCOUNT_DENY_FILE" >&2; rc=1; }
  fi
fi
exit "$rc"
