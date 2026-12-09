#!/usr/bin/env bash
set -euo pipefail
# Everything below is repo-relative: resolve the repo root from this script's
# own location, so the deploy behaves the same from any cwd.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# ── WHERE THIS DEPLOY IS GOING ───────────────────────────────────────────────
# The coordinates are per-WORKSTATION, not per-fleet: the same repo gets
# deployed from a laptop and from the fleet host itself, which reach the target
# on different keys and sometimes different ports. So there are no literals
# here and NO DEFAULTS to inherit by accident — a deploy that guessed its
# target would ship this working tree to whoever the last committer deployed
# to, which is exactly the bug a public repo makes into everyone's bug.
#
# Set them once per machine in ~/.ccrc/deploy.env — the deploying machine's own
# file, outside every checkout, so it survives worktrees and can never be
# committed — or pass them in the environment:
#
#     CCRC_BOX=user@host                 # required: the target
#     CCRC_SSH_KEY=$HOME/.ssh/id_ed25519 # required: identity file
#     CCRC_SSH_PORT=22                   # optional, default 22
#     CCRC_AGENT_BOX=user@fleet-host     # optional: the agent lane's target
#                                        # when `deploy.sh agent` names no host
#                                        # — NEVER defaulted from CCRC_BOX; a
#                                        # single-box install sets it to the
#                                        # same user@host as CCRC_BOX
#     CCRC_SW_DENYLIST=/wiki,/fleet      # optional: paths on the box's origin
#                                        # that are NOT ccrc (see below)
#
CCRC_DEPLOY_ENV="${CCRC_DEPLOY_ENV:-$HOME/.ccrc/deploy.env}"
# shellcheck source=/dev/null
[ -r "$CCRC_DEPLOY_ENV" ] && . "$CCRC_DEPLOY_ENV"

# EXPORTED, and that is the whole point of the line. The PWA is built HERE, on
# the deploying workstation (see the server lane's `cd pwa && npm run build`),
# and `vite.config.ts` reads this out of `process.env` to decide which
# navigations the service worker must leave alone. Sourcing deploy.env makes it
# a shell variable; only exporting it reaches the build. Without the export an
# operator sets the knob, sees no error, ships a worker that has never heard of
# it, and their co-tenant at /wiki starts answering with the ccrc shell on
# client-side navigations only — which reads as an intermittent fault in the
# OTHER application. `deploy-coordinates.test.ts` pins the export for that
# reason.
export CCRC_SW_DENYLIST="${CCRC_SW_DENYLIST:-}"

# Refuse, with the fix in the message, rather than guessing. Exit 2 = usage
# error, the same contract `ccrc` states for its own verbs.
# Takes the RESOLVED VALUE, not a variable name: the target can come from
# `$CCRC_BOX` or from `deploy.sh agent <host>`, and only the resolution knows
# which. Exit 2 = usage error, the contract `ccrc` states for its own verbs.
_deploy_need() {
  local value="$1" name="$2" what="$3" example="$4"
  [ -n "$value" ] && return 0
  echo "deploy: FAILED — \$$name is not set ($what)." >&2
  echo "  Set it in $CCRC_DEPLOY_ENV, or pass it in the environment:" >&2
  echo "      $name=$example bash deploy/deploy.sh" >&2
  echo "  There is deliberately no default: a deploy that guessed its target" >&2
  echo "  would ship this tree to someone else's box." >&2
  exit 2
}

# Usage: deploy.sh [server|agent] [host]
#   deploy.sh                 -> deploy server to $CCRC_BOX
#   deploy.sh agent <host>    -> deploy ccrc-agent to <host> ($CCRC_AGENT_BOX
#                                when omitted; NEVER $CCRC_BOX)
#
# The target is RESOLVED BEFORE it is required, because `agent <host>` names
# its box on the command line and must not also demand $CCRC_BOX — requiring
# the file for a target the caller just typed is a refusal with nothing to fix.
TARGET="${1:-server}"
BOX="${CCRC_BOX:-}"
# THE AGENT LANE NEVER FALLS BACK TO $CCRC_BOX. On a two-box fleet $CCRC_BOX
# is the SERVER box, and the `${2:-$BOX}` fallback this replaces committed
# exactly the guess the refusal below forbids: `deploy.sh agent` with no host
# rsynced the agent tree onto the server box and enabled ccrc-agent.service
# there (measured live, 2026-08-25). The agent's target is $2, or
# $CCRC_AGENT_BOX — a key an operator set with the agent in mind — or exit 2.
#
# REVERSED operands (the literal first), on purpose, and this comment
# deliberately does not spell the test either way: agent/test/deploy-verify
# locates both this override and the agent BRANCH far below by the FIRST
# occurrence of each one's exact spelling, so neither form may appear in prose
# before its code — a shadowed probe "proves" orderings the shell never runs,
# the trap this file records twice already.
if [ agent = "$TARGET" ]; then
  BOX="${2:-${CCRC_AGENT_BOX:-}}"
  if [ -z "$BOX" ]; then
    echo "deploy: FAILED — \$CCRC_AGENT_BOX is not set and no <host> was given (the agent lane's target)." >&2
    echo "  Name the fleet host on the command line, or set it in $CCRC_DEPLOY_ENV or the environment:" >&2
    echo "      bash deploy/deploy.sh agent user@fleet-host" >&2
    echo "      CCRC_AGENT_BOX=user@fleet-host" >&2
    echo "  There is deliberately no default, and NO fallback to \$CCRC_BOX — on a two-box" >&2
    echo "  fleet that is the SERVER box: a deploy that guessed its target" >&2
    echo "  would ship this tree to someone else's box. A single-box install (server and" >&2
    echo "  fleet on one machine) says so explicitly: set CCRC_AGENT_BOX to the same user@host, or pass it." >&2
    exit 2
  fi
fi

_deploy_need "$BOX"               CCRC_BOX     "the deploy target, user@host"           "user@fleet-host"
_deploy_need "${CCRC_SSH_KEY:-}"  CCRC_SSH_KEY "the ssh identity file used to reach it" "\$HOME/.ssh/id_ed25519"

CCRC_SSH_PORT="${CCRC_SSH_PORT:-22}"
SSH=(ssh -p "$CCRC_SSH_PORT" -i "$CCRC_SSH_KEY")
SCP=(scp -P "$CCRC_SSH_PORT" -i "$CCRC_SSH_KEY")

# Derived from the RESOLVED $BOX — i.e. AFTER the agent-target override just
# above, so it tracks $2 — never a literal. A literal here meant
# `CCRC_BOX=newbox bash deploy/deploy.sh` still curled the OLD box: if both
# boxes happened to sit at the same sha (a re-deploy, a rollback), the sha
# grep at the bottom of the server branch would pass WITHOUT EVER CONTACTING
# THE TARGET (I4, final review). `${BOX#*@}` strips the `user@` prefix BOX
# always carries. CCRC_HEALTH_URL remains the explicit override for a box
# whose health route isn't at the `<host>:7788` shape.
# ── D-169: the default probes an address an EXPOSED box stops answering on ─
# The `<host>:7788` shape is right for a plain box and wrong for every box
# behind caddy: exposure means the server binds LOOPBACK and the public name
# is the only way in. Measured 2026-08-22, and the failure is worse than a
# false alarm — the deploy that broke the public path PASSED this gate,
# because the same bad ccrc.env that caused the outage also re-bound the
# server onto the address the gate probes. The gate agreed with the breakage
# it had just shipped.
#
# So it is derived from the box, not from this workstation: if the box has an
# exposure file naming an origin, that origin's /health IS this box's front
# door, and probing it measures the whole path — caddy, the proxy hop, and
# the server — instead of one hop of it. Read over the same ssh the rest of
# the script uses; falls back to the old shape for a box with no exposure.
# CCRC_HEALTH_URL still overrides both (a box fronted by something ccrc did
# not configure).
# THE TWO CURLS ASK DIFFERENT QUESTIONS AND NEED DIFFERENT URLS. Until now
# they shared one, which is why this went unnoticed. The curl inside
# REMOTE_CMD runs ON THE BOX and means "is Fastify listening?" — it must
# target whatever the server actually binds, and pointing it at the public
# name would make it depend on NAT hairpin, i.e. on a thing that has nothing
# to do with the question. The curl at the bottom runs HERE and means "does
# the box serve the build I just shipped, through the door its users use?"
# — that one is the public origin, and its whole value is that it traverses
# caddy and the proxy hop.
#
# Both are read from the box rather than assumed, in the order systemd reads
# them: ccrc.env, then exposure.env, last line wins (the unit's two
# EnvironmentFile lines). One ssh, both answers.
derive_health_urls() {
  local raw host port origin
  # The remote snippet is a SECOND READER of files `ccd/ccrc`'s
  # `_box_env_value` already reads, and single-definition.test.ts names
  # deploy.sh as a holder because of it. It therefore copies that reader's
  # rules deliberately — skip leading whitespace, require a bare `KEY=` (never
  # `export KEY=`, which systemd does not accept either), take the LAST
  # occurrence across both files in the unit's own order, strip a trailing CR
  # and one layer of surrounding quotes — and a test feeds both readers the
  # same awkward lines and asserts they agree. Sent on stdin (`bash -s`) so
  # the quoting is the remote shell's problem and not a nest of escapes.
  raw="$("${SSH[@]}" "$BOX" bash -s <<'EOSH' 2>/dev/null || true
v() {
  sed -n "s/^[[:space:]]*$1=//p" ~/.ccrc/ccrc.env ~/.ccrc/exposure.env 2>/dev/null \
    | tail -n1 \
    | sed -e 's/\r$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
for k in CCRC_HOST CCRC_PORT CCRC_ORIGIN; do printf '%s=%s\n' "$k" "$(v "$k")"; done
EOSH
  )"
  host="$(printf '%s\n' "$raw" | sed -n 's/^CCRC_HOST=//p' | tail -n1)"
  port="$(printf '%s\n' "$raw" | sed -n 's/^CCRC_PORT=//p' | tail -n1)"
  origin="$(printf '%s\n' "$raw" | sed -n 's/^CCRC_ORIGIN=//p' | tail -n1)"
  # config.ts's own defaults, restated here because a box with no ccrc.env at
  # all is a legal (if rare) shape and must not produce `http://:/health`.
  [ -n "$port" ] || port=7788
  case "$host" in
    ''|0.0.0.0|'::'|'[::]') host=127.0.0.1 ;;   # wildcards answer on loopback
  esac
  BOX_HEALTH_URL="http://$host:$port/health"
  origin="${origin%/}"
  case "$origin" in
    https://?*|http://?*) HEALTH_URL="$origin/health" ;;
    # No exposure: the box's own address IS the front door, which is the
    # shape this gate has always had.
    *) HEALTH_URL="http://${BOX#*@}:$port/health" ;;
  esac
}
BOX_HEALTH_URL=""
HEALTH_URL=""
derive_health_urls
[ -z "${CCRC_HEALTH_URL:-}" ] || HEALTH_URL="$CCRC_HEALTH_URL"
echo "deploy: health gates — on the box: $BOX_HEALTH_URL; from here: $HEALTH_URL" >&2

# One timestamp per run: every backup this run takes lands under the same
# ~/ccrc-backups/<ts>/ on the target, so a rollback is one directory, not a hunt.
TS="$(date +%Y%m%d-%H%M%S)"

# scp writes the destination INODE in place, and bash executes scripts lazily
# from a saved byte offset — so overwriting a script that a process is
# executing makes that process resume inside the NEW bytes at the OLD offset.
# Measured on ccd: a verb prints its correct result, then exits 2 on a syntax
# error, which lifecycle.ts maps to ok:false — a 409 for a destructive action
# that already completed. And ccd is never idle here: every claude-session@
# supervisor IS a long-running invocation of it.
#
# `mv -f` replaces the DIRECTORY ENTRY instead (rename(2), atomic): running
# readers keep the old inode to EOF, new invocations get the new file. chmod
# runs before the mv so the file is never live at its final name without its
# final mode — a supervisor exec'ing ccd in that window would get EACCES and
# systemd's Restart=always would turn it into a crash loop.
install_atomic() {   # <local src> <HOME-relative dest> <mode>
  local src="$1" dest="$2" mode="$3"
  "${SCP[@]}" "$src" "$BOX:$dest.incoming-$TS"
  # The trailing rm sweeps strays that ABORTED runs left (deploy died between
  # scp and mv): by the time it runs, THIS run's temp has already been renamed
  # away, so the glob can only match leftovers — which are executable (scp
  # copies source mode) and, for ccd, sit on PATH. Review finding, reproduced.
  "${SSH[@]}" "$BOX" "chmod $mode $dest.incoming-$TS && mv -f $dest.incoming-$TS $dest && rm -f $dest.incoming-*"
}

# THE DIRECT-ENTRY PAIR (D-3696): the Bash body at ~/.local/libexec/ccrc/ccd and
# the Python launcher at ~/.local/bin/ccd, rendered, self-tested through the
# kernel and published ON THE BOX by the shipped tree's
# ccd/ccd-entry-install.py — the one program `ccrc install`/`ccrc update` run
# too — under the BOX's own canonical python3 in isolated mode, so no path from
# this machine's interpreter is ever rendered into a fleet box's shebang. Body
# first, launcher last, each by one rename; a destination that is a directory
# or a link to one refuses, and nothing is scp'd over either active inode (the
# hazard `install_atomic` above exists for). It reads the RSYNCED ~/ccrc/ccd,
# so it must run after that rsync, and before the agent restart for
# `install_atomic`'s own reason. Exit 1: nothing moved. Exit 2: a half moved and
# no verified pair was reported — a moved half is unverified, the body moved and a launcher not proved current stands
# in front of it, or only the report failed and the pair stands as staged — until a re-run converges. Either aborts (set -e).
install_ccd_pair() {
  "${SSH[@]}" "$BOX" 'py="$(python3 -IS -c "import os,sys;sys.stdout.write(os.path.realpath(sys.executable))")" && [ -n "$py" ] && "$py" -IS ~/ccrc/ccd/ccd-entry-install.py install ~/ccrc "$HOME"'
}

# ~/ccrc-backups grows without bound otherwise (18MB/13 dirs measured on the
# server box before this existed), and it sits OUTSIDE the only disk guard,
# which watches WORKTREES_ROOT alone. Timestamped dirs only: the directory
# also holds hand-made siblings (a real `pre-flip-agent-dist` exists on the
# fleet host today) that a bare `ls | head` sweep would silently destroy.
# Callers append `|| echo …` rather than letting set -e abort: by the time
# this runs the deploy has verifiably succeeded, and a nonzero exit here
# would report failure for services that are live and green.
prune_backups() {   # keep the newest $CCRC_BACKUP_KEEP (default 10) timestamped backups
  local keep="${CCRC_BACKUP_KEEP:-10}" v; [[ "$keep" =~ ^[0123456789]{1,4}$ ]] || { v="${keep:0:32}"; [ "${#keep}" -le 32 ] || v="$v..."; echo "deploy: warning: CCRC_BACKUP_KEEP='${v//[![:print:]]/?}' is not a whole number from 0 to 9999 — nothing pruned" >&2; return 1; }; ! [[ "$keep" =~ ^0+$ ]] || { echo "deploy: warning: CCRC_BACKUP_KEEP='$keep' keeps no backup, so the prune would remove every one — nothing pruned" >&2; return 1; }   # D-5142: ccd/ccrc's _keep_ok and _keep_why, spelled again (this file never sources ccd/ccrc); D-5144: an all-zeros KEEP is refused too, a separate test on this same line (lines keep their places)
  "${SSH[@]}" "$BOX" "cd ~/ccrc-backups 2>/dev/null || exit 0
    for d in [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]; do [ -d \"\$d\" ] && [ ! -L \"\$d\" ] && printf '%s\n' \"\$d\"; done \
      | sort | head -n -$keep | grep -vxF -- '$TS' | xargs -r rm -rf --"
}

# The build stamp: what a box is RUNNING, stated by the box itself. Computed
# from the LOCAL checkout — the rsynced ~/ccrc tree on the target is not a git
# repository, so `git rev-parse` must run here, before anything ships. A dirty
# tree deploys (stage 1 does not forbid it; stage 4's release pipeline will)
# but the stamp SAYS so: sha + "-dirty" is a fact, a clean sha nobody measured
# is the forgery class this repo bans by name. Shipped via install_atomic so
# no reader ever sees a torn stamp.
BUILD_SHA="$(git rev-parse HEAD)"
git diff --quiet && git diff --cached --quiet && BUILD_DIRTY=false || BUILD_DIRTY=true
BUILD_REF="$(git rev-parse --abbrev-ref HEAD)"
# Stage 4, Task 1: the release tag rides as an ADDITIVE fifth field, present
# iff a vX.Y.Z tag points at the built commit — MEASURED, like every other
# field in this stamp. Only the release shape qualifies (a `wip` tag at HEAD is not
# an identity claim), and the grep exiting 1 on no match is the ordinary case,
# hence the `|| BUILD_VERSION=""` that keeps set -e out of it.
BUILD_VERSION="$(git tag --points-at HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n1)" || BUILD_VERSION=""
stamp_build() {
  local stamp
  stamp="$(mktemp)"
  # `vfield` is deliberately NOT `local`: server/test/buildinfo.test.ts runs
  # the lines between the mktemp above and the ssh below verbatim, at top
  # level, in a fixture repo — the one way this derivation stays measured.
  vfield=""
  if [ -n "$BUILD_VERSION" ]; then vfield=",\"version\":\"$BUILD_VERSION\""; fi
  printf '{"sha":"%s","ref":"%s","builtAt":"%s","dirty":%s%s}\n' \
    "$BUILD_SHA" "$BUILD_REF" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$BUILD_DIRTY" "$vfield" > "$stamp"
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.ccrc'
  install_atomic "$stamp" .ccrc/build.json 644
  rm -f "$stamp"
}

# `ccrc` ON PATH — A SHIM INTO THE SHIPPED TREE, NEVER A COPY OF THE SCRIPT.
#
# `ccd/ccrc` is the lifecycle CLI (version/doctor/status/adopt) and until this
# task no deploy installed it, so it existed on neither box. Installing it is
# NOT one `install_atomic ccd/ccrc .local/bin/ccrc 755` by imitation of the
# `ccd` line above, and the two reasons are structural:
#
#   1. `ccrc` is not self-contained. It sources `ccrc-doctor-checks`, which
#      sources `ccrc-wrapper-shape`, and `cmd_adopt` execs `ccrc-adopt` — all
#      resolved through `${BASH_SOURCE[0]}`. bash does NOT resolve that through
#      a symlink, so a lone copy (or a symlink) at ~/.local/bin/ccrc leaves
#      `ccrc doctor` dead on every box: "doctor's check table is missing".
#   2. Installing all four files into ~/.local/bin fixes (1) and BREAKS the
#      node check instead: `_dr_pkg_candidates` reads the shipped node floor at
#      `$CCRC_HERE/../{server,agent}/package.json`, which would become
#      `~/.local/{server,agent}/package.json` — neither of which exists.
#
# Both constraints point at the same place: `ccrc` has to RUN from inside the
# shipped tree at ~/ccrc/ccd/, which is what its own code already assumes (that
# path is the remedy `_check_node` prints). So PATH gets a launcher and the
# rsync above does the shipping. That also settles versioning: all four files
# arrive in ONE rsync of ONE tree and can never come from two different
# deploys, where four independent install_atomic calls plus one aborted run
# would leave a new `ccrc` beside a stale `ccrc-doctor-checks` for good.
#
# The shim itself carries no version and no logic, so it is not backed up
# before it is replaced (unlike ccd, the unit files and dist-pwa, whose
# previous bytes are a restore path): every deploy regenerates these same
# lines, and the thing worth rolling back is the tree it points at.
#
# The mkdir lives HERE, not at the two call sites: `install_atomic` does not
# create its destination directory and the SERVER lane never creates
# ~/.local/bin at all — the agent lane only does so incidentally, in its backup
# step. Same discipline as `stamp_build`'s own `mkdir -p ~/.ccrc`.
install_ccrc_shim() {
  local shim
  shim="$(mktemp)"
  # QUOTED heredoc: every expansion below must happen on the BOX, at run time,
  # against the box's own $HOME — not here, against the deploying machine's.
  cat > "$shim" <<'CCRC_SHIM'
#!/usr/bin/env bash
# GENERATED — by deploy/deploy.sh's install_ccrc_shim or ccrc install's
# _inst_shim; the two emit identical bytes and a test pins it. Do not edit on
# the box. Edit ccd/ccrc or deploy/deploy.sh in the repo and re-run whichever
# generator made this file; this file is only a launcher.
#
# `ccrc` finds its check table, its wrapper-shape library, its adopt script and
# the shipped package.json RELATIVE TO ITSELF, so it has to be run from inside
# the tree the deploy rsyncs. That is why this is an exec into ~/ccrc/ccd and
# not a copy of the script: bash does not resolve ${BASH_SOURCE[0]} through a
# symlink, and a copy on PATH would resolve every one of those to ~/.local.
#
# `if`, not `|| { … }`: a `}` in column 1 would end the enclosing shell
# function as far as every `/name\(\) \{([\s\S]*?)\n\}/` probe in
# agent/test/deploy-verify.test.ts is concerned — that is the idiom this file's
# helpers are all read with, and a heredoc that quietly truncates the body
# those tests see is worse than a slightly longer refusal.
CCRC_SHIPPED="$HOME/ccrc/ccd/ccrc"
if [ ! -x "$CCRC_SHIPPED" ]; then
  echo "ccrc: $CCRC_SHIPPED is missing or not executable — this box's shipped ccrc tree is gone, so there is nothing for this launcher to run. Re-install: run 'bash install.sh' from a ccrc checkout on this box, or (on a fleet-deployed box) re-run deploy/deploy.sh against it." >&2
  exit 1
fi
exec "$CCRC_SHIPPED" "$@"
CCRC_SHIM
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.local/bin'
  install_atomic "$shim" .local/bin/ccrc 755
  rm -f "$shim"
  # THE SECOND NAMES (rebrand phase 3 PR B): `overlord`, `ovd` and `overlord-api` as relative links to the names this
  # lane placed, by the one decider `ccrc install` runs too, from the rsynced tree, on both lanes and last, after the
  # launcher above. A file it did not place is refused and left, and that refusal warns rather than aborting a deploy
  # whose old names are untouched; doctor's `second-names` check names it. Exit 3 is the decider's refusal, which it
  # explains on the line above; any other failure (ssh, or a tree without the decider) printed no such line, so the
  # warning says so itself. agent/test/deploy-verify.test.ts pins this run after the ccd pair and ccrc-api.
  local sn_rc=0
  "${SSH[@]}" "$BOX" 'bash ~/ccrc/ccd/ccrc-second-names place "$HOME/.local/bin"' || sn_rc=$?
  case "$sn_rc" in
    0) ;;
    3) echo "deploy: warning: a second command name was not placed (the decider's line above says which and why); the old names are untouched" >&2 ;;
    *) echo "deploy: warning: the second command names were not placed: running ~/ccrc/ccd/ccrc-second-names on $BOX failed with exit $sn_rc (ssh, or the rsynced tree); the old names are untouched, and the next deploy places them" >&2 ;;
  esac
}

# THE NAMES A MESSAGE PRINTS FOR ccrc AND ccd ON THE BOX (the rebrand to Overlord, phase 3, the text; spec 2026-11-29
# §5): a hint this file prints for the person to run on $BOX names `overlord` or `ovd` only where the box's own decider
# proves that name there. It is asked once a run, on the box, through the shipped tree's one helper (`_ccrc_ask_names`
# in ~/ccrc/ccd/ccrc, never a second copy here), after this lane has rsynced the tree and placed the names. This file runs
# before any install, so a box with no tree, a tree too old to have the helper, an ssh that fails, or an answer that is
# not two plain `[a-z-]` words leaves the old names. A box-side command reads the answer as `$DN_CCRC`/`$DN_CCD`, set in
# front of it, and a command that runs without them (`${DN_CCD:-ccd}`) prints the old name.
DN_CCRC=ccrc DN_CCD=ccd DN_ASKED=0
deploy_ask_names() {   # once a run: a second call keeps the first answer
  [ "$DN_ASKED" = 1 ] && return 0
  DN_ASKED=1
  local out re='^[a-z-]+ [a-z-]+$'
  # shellcheck disable=SC2016  # the single-quoted text is the box's: $HOME, $1 and the names expand there, not here
  out="$("${SSH[@]}" "$BOX" 'f="$HOME/ccrc/ccd/ccrc"; [ -f "$f" ] || exit 0; bash -c '"'"'. "$1" >/dev/null 2>&1 || exit 0; _ccrc_ask_names && printf "%s %s\n" "$NAME_CCRC" "$NAME_CCD"'"'"' names "$f"' 2>/dev/null)" || out=""
  [[ "$out" =~ $re ]] || return 0
  DN_CCRC="${out%% *}" DN_CCD="${out#* }"
}

# Ship a local, gitignored, real-token env file to the box if one exists.
# Only the committed *.env.example templates are ever in git.
ship_env() {
  local local_file="deploy/$1" remote_path="$2"
  if [ -f "$local_file" ]; then
    env_drop_guard "$local_file" "$remote_path"
    echo "shipping $local_file -> $BOX:$remote_path"
    "${SSH[@]}" "$BOX" 'mkdir -p ~/.ccrc'
    "${SCP[@]}" "$local_file" "$BOX:$remote_path"
  fi
}

# ── env_drop_guard — a deploy may change a value, never silently un-set one ─
# D-168, and the whole reason this function exists is one measured incident
# (2026-08-22). These env files are LOCAL and GITIGNORED — one per
# workstation, shared with nobody, and therefore quietly divergent. A deploy
# from a checkout whose copy predated the box being armed shipped a ccrc.env
# with no CCRC_AUTH line at all. scp does not merge; the key did not change
# value, it CEASED TO EXIST, and a publicly-reachable box came back up
# unauthenticated. Nothing in the pipeline noticed: the unit was active, the
# process was stable, and the sha gate at the bottom of this script passed.
#
# The rule is narrow on purpose. Shipping config is FOR changing values, so a
# differing value is never questioned. Dropping a key the box is currently
# running with is a different act — it hands the box back to a default it was
# deliberately moved off — so it stops the deploy before anything is touched.
#
# KEY NAMES ONLY, both ends. These files are the tokens; a guard that printed
# a value to explain itself would put secrets in every CI log that ever runs
# a deploy.
env_drop_guard() {
  local local_file="$1" remote_path="$2" remote_keys="" local_keys="" dropped=""
  # `|| true`: no file on the box (a first deploy) is not a drop — there is
  # nothing yet for this shipment to take away.
  remote_keys="$("${SSH[@]}" "$BOX" "sed -n 's/^[[:space:]]*\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' $remote_path 2>/dev/null | sort -u" 2>/dev/null || true)"
  [ -n "$remote_keys" ] || return 0
  local_keys="$(sed -n 's/^[[:space:]]*\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' "$local_file" | sort -u)"
  dropped="$(comm -23 <(printf '%s\n' "$remote_keys") <(printf '%s\n' "$local_keys") | tr '\n' ' ')"
  dropped="${dropped% }"
  [ -n "$dropped" ] || return 0
  echo "deploy: FAILED — $local_file would un-set keys that $BOX:$remote_path currently sets: $dropped" >&2
  echo "deploy: shipping this file REPLACES the box's copy, so those keys would revert to their built-in defaults. That is how a public box silently went dark on 2026-08-22 (CCRC_AUTH)." >&2
  echo "deploy: add them to $local_file (it is gitignored and per-workstation, so it drifts from the box by design), or remove them from the box if they are genuinely obsolete. Nothing was shipped." >&2
  exit 1
}

# THE BOX TOKEN IS NOT SHIPPED (box-token lifecycle wave 1, spec 4.9). The
# server mints `~/.ccrc/mail.token` at boot and rotates it, and hands the fleet
# box its copy at `~/.cc-secrets/ccrc-mail.token` over the agent link (`ccrc
# token sync`). A gitignored `deploy/ccrc-mail.token` left in a checkout holds
# the hand-made value the first rotation retired: copying it to either box
# would put that value back, which the server now refuses at boot by its
# retired digest. Both rsyncs below still exclude the file, so it never rides
# `deploy/` to a box either.

# The roster a box that has none gets SEEDED with. `~/.ccrc/accounts.json` is
# USER-OWNED config (stage-2a design §5): ccrc creates it once and never
# overwrites it, so an operator's edit on the box survives every later deploy.
# That is the exact opposite rule to `install_atomic`, which is for ccrc-OWNED
# files a deploy replaces wholesale — `~/.ccrc/accounts.sh`, the generated bash
# projection of this file, goes through that path instead.
#   deploy/accounts.default.json — the seed a box with no roster starts from,
#     and the DEFAULT here on purpose. Seeding is permanent (never overwritten),
#     so the default has to be the roster that is right for a box we know
#     nothing about; anything else silently installs one operator's account
#     list onto a stranger's machine on their first deploy.
# Point CCRC_ACCOUNTS_JSON at a roster of your own to seed something else — a
# box that already has ~/.ccrc/accounts.json keeps it either way.
ACCOUNTS_JSON="${CCRC_ACCOUNTS_JSON:-deploy/accounts.default.json}"

# `node` ON THE DEPLOYING MACHINE is NEW as of this branch — no earlier deploy
# needed a local interpreter at all (the remote build runs node on the BOX).
# Both branches below now run `deploy/gen-accounts.mjs` locally, and both
# report any nonzero exit from it as "the roster is not one ccrc can use" —
# including 127, `node: command not found`. That sends an operator to debug a
# roster file that is perfectly fine, on a machine whose actual problem is a
# missing interpreter (F2, final review). Ask the question separately, with
# its own answer, and ask it BEFORE the first ssh so a workstation that cannot
# run the deploy at all learns it without touching the box.
require_node() {
  command -v node >/dev/null 2>&1 || {
    echo "deploy: FAILED — no \`node\` on PATH on THIS machine (the one running deploy.sh)." >&2
    echo "  deploy/gen-accounts.mjs projects the roster into bash and needs node locally;" >&2
    echo "  this is NOT a problem with $ACCOUNTS_JSON or with the roster on $BOX. Install node and re-run." >&2
    exit 1
  }
}
require_node

# The roster `ship_roster` may be about to SEED, proven usable BEFORE it is
# seeded (F1, final review). `~/.ccrc/accounts.json` is USER-OWNED and
# create-if-missing (see the block above), so ccrc never overwrites a seed it
# already placed: seeding an unusable roster onto a box that had none poisons
# that box PERMANENTLY. The deploy would abort loudly at the read-back a few
# lines further down — and so would every later deploy, until a human ssh'd in
# and deleted the file by hand. Validate the LOCAL bytes here, where the only
# cost of being wrong is an exit code.
#
# Callers guard on `[ -f "$ACCOUNTS_JSON" ]`: an absent local roster is a
# legitimate deploy (the box already has one, which is what the guard beside
# each call site allows), and it is the BOX's copy — read back over ssh — that
# gets validated in that case.
check_local_roster() {
  node deploy/gen-accounts.mjs "$ACCOUNTS_JSON" >/dev/null \
    || { echo "deploy: FAILED — local $ACCOUNTS_JSON is not a roster ccrc can use (see above); refusing to seed it onto $BOX, where it would be permanent" >&2; exit 1; }
}

# Prints the fingerprint of a generated accounts.sh — the digest of its BODY,
# which is exactly what `markGenerated` (shared/mark.mjs) already wrote into
# the file's own line 2. Extracted rather than recomputed: no second node
# invocation, and no second definition of which bytes get hashed.
#
# Why it is printed at all, given the server and agent now compare these
# continuously over the WS link (`rosterAgreement`, server/src/fleetstate.ts):
# the two boxes are deployed by two separate runs of this script, minutes or
# days apart, and this is the operator's read on whether the run they just did
# agrees with the run they did last time — before the fleet is up to say so.
# It is also the ONLY signal in the single-box and agent-only cases, where
# there is no server on the other end of a socket to disagree with.
roster_fp() {
  sed -n '2s/^# ccrc:generated 1 sha256=//p' "$1"
}

ship_roster() {
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.ccrc'
  if ! "${SSH[@]}" "$BOX" '[ -f ~/.ccrc/accounts.json ]'; then
    echo "seeding $ACCOUNTS_JSON -> $BOX:~/.ccrc/accounts.json (first install only; never overwritten again)"
    "${SCP[@]}" "$ACCOUNTS_JSON" "$BOX:.ccrc/accounts.json"
  fi
}

if [ "$TARGET" = "agent" ]; then
  # THE ROSTER COMES FIRST, before this branch's first mutation — the same
  # posture, for the same reason, as the server branch's ccrc.env guard far
  # below. From the moment the new ccd lands it runs `[[ -r
  # ~/.ccrc/accounts.sh ]] || die` on EVERY invocation, and the supervisor
  # sweep at the bottom of this branch restarts every live claude-session@
  # unit, each of which IS a long-running ccd. A roster problem discovered
  # halfway down would be discovered with `rsync --delete` already run, the
  # new ccd already installed, and no rollback path.
  [ -f "$ACCOUNTS_JSON" ] || "${SSH[@]}" "$BOX" '[ -f ~/.ccrc/accounts.json ]' \
    || { echo "deploy: FAILED — no roster at $ACCOUNTS_JSON locally and no ~/.ccrc/accounts.json already on $BOX; ccd dies on every invocation without one" >&2; exit 1; }
  # …and if there IS a local roster, it is the one `ship_roster` may seed onto
  # a box that has none — permanently, since ccrc never overwrites it. Prove
  # it parses before it can land. `[ ! -f X ] || …` (the file's own
  # absent-source-is-the-only-skippable-case idiom): an absent local roster is
  # handled by the guard above, a present-but-broken one must abort here.
  [ ! -f "$ACCOUNTS_JSON" ] || check_local_roster
  ship_roster
  # Generated from the roster THE BOX WILL BOOT WITH — read back over ssh,
  # never from the local file — so that the generated file's own first claim
  # ("Generated from ~/.ccrc/accounts.json") is true on a box whose operator
  # has since edited that file, and so ccd's routing can never disagree with
  # what the server serves from that same box's copy. `ship_roster` above has
  # just guaranteed the file exists. Generation runs HERE rather than beside
  # the install below so that an unusable roster fails the deploy before
  # anything is replaced; the resulting temp file is what gets installed.
  BOX_ROSTER="$(mktemp)"
  ACCOUNTS_SH="$(mktemp)"
  "${SSH[@]}" "$BOX" 'cat ~/.ccrc/accounts.json' > "$BOX_ROSTER"
  node deploy/gen-accounts.mjs "$BOX_ROSTER" > "$ACCOUNTS_SH" \
    || { echo "deploy: FAILED — the roster at $BOX:~/.ccrc/accounts.json is not one ccrc can use (see above); refusing to ship a ccd that cannot read it" >&2; exit 1; }
  echo "roster fingerprint on $BOX: $(roster_fp "$ACCOUNTS_SH")"
  # The banner this lane is about to raise, said out loud so it is not reported
  # as a fault. `rosterAgreement` compares the fleet host's INSTALLED accounts.sh
  # against the projection the running server generates from its OWN roster at
  # boot, so an emitter change and a one-box roster edit both land here. The
  # server lane clears it by restarting the server on this build against this
  # box's own accounts.json — it never OVERWRITES a roster, so a pool added on
  # one box only must be added on the other by hand (`ship_roster` runs in both
  # lanes and scps accounts.json only when the box has none).
  echo "  until the server lane restarts the server on this build, /api/fleet/health reports roster: divergent and the PWA shows the amber banner — expected between the two lanes; 'bash deploy/deploy.sh' clears an emitter skew, but a roster edit must be made on BOTH boxes"
  # ── THE SECOND SEED-ONCE FACT, AND WHY IT HAS TO BE HERE ─────────────────
  # `~/.ccrc/remote-control` is what the ccd installed further down asks, on
  # EVERY spawn, to decide whether a session comes up with `--remote-control`
  # (claude.ai discoverability) or as a plain pane. Absent means off. Same
  # ownership rule as the roster above — created when the box has none, NEVER
  # overwritten, because it is the operator's switch — and one ssh, guarded, in
  # that helper's shape.
  #
  # `on`, WHICH IS THE OPPOSITE OF WHAT `ccrc install` SEEDS, deliberately.
  # This lane ships to the reference fleet host, which has run every one of its
  # ~11 live sessions with `--remote-control` since long before there was a
  # flag: here the file DESCRIBES the box rather than deciding something new
  # about it. Seeding `off` would silently strip the flag from every one of
  # those sessions at its next respawn — an outage with a config-shaped
  # trigger. A fresh single-box install has no such history and no claim on
  # claude.ai, which is why the other lane defaults the other way.
  #
  # BEFORE EVERY INSTALL BELOW, and that is the whole reason it sits up here
  # rather than beside the other file steps. The gap between a new ccd landing
  # and the flag being written IS the strip: the supervisor sweep at the bottom
  # of this branch restarts every live session, and a respawn inside that gap
  # would see new-ccd on an unseeded box. deploy-verify pins the order.
  #
  # THE TRAILING NEWLINE IS THE CONTRACT, not formatting. ccd reads the first
  # line with `IFS= read -r`, and bash's `read` returns NON-ZERO at
  # EOF-before-delimiter, so a file holding `on` with no newline reads as OFF —
  # the exact strip this block exists to prevent, dressed as a green deploy.
  # deploy-verify extracts the format string below and asserts the newline.
  #
  # ONE LINE AND ONE ssh: the guard, the write and the transcript line all run
  # on the box, so the deploy reports what it actually did rather than what it
  # would have done — and a box that already had the file is silent, which is
  # what "seed once" looks like from here. `mkdir -p` OF ITS OWN, inside the
  # guard, rather than leaning on the roster helper's: the directory has to
  # exist for the redirect, and the ordering note further down records what
  # happens when a step depends on a mkdir that belongs to something that
  # could move.
  "${SSH[@]}" "$BOX" '[ -e ~/.ccrc/remote-control ] || { mkdir -p ~/.ccrc && printf "on\n" > ~/.ccrc/remote-control && echo "seeded ~/.ccrc/remote-control = on (first install only; never overwritten again)"; }'
  # Back up what the previous deploy left before rsync --delete rewrites it,
  # and before ccd/notify.sh/session-hook.sh are overwritten. cp -a keeps
  # modes and mtimes.
  # `[ ! -e X ] || cp` and NOT `[ -e X ] && cp || true`: absent-source is the
  # only skippable case — a cp that FAILS must abort the deploy before
  # --delete destroys the very state it failed to save.
  # The two unit files join the set here (I2, final review): AGENT_CMD below
  # `cp`s straight over ~/.config/systemd/user/{ccrc-agent,claude-session@}.service
  # with no backup ever taken, so a bad unit had no on-box restore path —
  # unlike agent-dist/ccd/notify.sh/session-hook.sh, which always did.
  "${SSH[@]}" "$BOX" "mkdir -p ~/ccrc-backups/$TS ~/.local/bin ~/.cc-sessions \
    && { [ ! -d ~/ccrc/agent/dist ] || cp -a ~/ccrc/agent/dist ~/ccrc-backups/$TS/agent-dist; } \
    && { [ ! -f ~/.local/bin/ccd ] || cp -a ~/.local/bin/ccd ~/ccrc-backups/$TS/ccd; } \
    && { [ ! -f ~/.local/libexec/ccrc/shared/redact.mjs ] || cp -a ~/.local/libexec/ccrc/shared/redact.mjs ~/ccrc-backups/$TS/ccd-shared-redact.mjs; } && { [ ! -f ~/.local/libexec/ccrc/shared/redact-cli.mjs ] || cp -a ~/.local/libexec/ccrc/shared/redact-cli.mjs ~/ccrc-backups/$TS/ccd-shared-redact-cli.mjs; } && { [ ! -f ~/.local/libexec/ccrc/door-process.mjs ] || cp -a ~/.local/libexec/ccrc/door-process.mjs ~/ccrc-backups/$TS/ccd-door-process.mjs; } && { [ ! -f ~/.local/libexec/ccrc/ccrc-second-names ] || cp -a ~/.local/libexec/ccrc/ccrc-second-names ~/ccrc-backups/$TS/ccd-second-names; } \
    && { [ ! -f ~/.local/libexec/ccrc/lib/disk-retention.sh ] || cp -a ~/.local/libexec/ccrc/lib/disk-retention.sh ~/ccrc-backups/$TS/ccd-lib-disk-retention.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/train-proof.sh ] || cp -a ~/.local/libexec/ccrc/lib/train-proof.sh ~/ccrc-backups/$TS/ccd-lib-train-proof.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/delegation-lease.sh ] || cp -a ~/.local/libexec/ccrc/lib/delegation-lease.sh ~/ccrc-backups/$TS/ccd-lib-delegation-lease.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/pool-set.sh ] || cp -a ~/.local/libexec/ccrc/lib/pool-set.sh ~/ccrc-backups/$TS/ccd-lib-pool-set.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/long-lived.sh ] || cp -a ~/.local/libexec/ccrc/lib/long-lived.sh ~/ccrc-backups/$TS/ccd-lib-long-lived.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/door.sh ] || cp -a ~/.local/libexec/ccrc/lib/door.sh ~/ccrc-backups/$TS/ccd-lib-door.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/model-aliases.sh ] || cp -a ~/.local/libexec/ccrc/lib/model-aliases.sh ~/ccrc-backups/$TS/ccd-lib-model-aliases.sh; } && { [ ! -f ~/.local/libexec/ccrc/lib/private-node.sh ] || cp -a ~/.local/libexec/ccrc/lib/private-node.sh ~/ccrc-backups/$TS/ccd-lib-private-node.sh; } && { [ ! -f ~/.local/libexec/ccrc/ccd ] || cp -a ~/.local/libexec/ccrc/ccd ~/ccrc-backups/$TS/ccd-body; } \
    && { [ ! -f ~/.cc-sessions/notify.sh ] || cp -a ~/.cc-sessions/notify.sh ~/ccrc-backups/$TS/notify.sh; } \
    && { [ ! -f ~/.cc-sessions/lib/launch-profiles.json ] || cp -a ~/.cc-sessions/lib/launch-profiles.json ~/ccrc-backups/$TS/launch-profiles.json; } \
    && { [ ! -f ~/.cc-sessions/lib/overlord-constitution.md ] || cp -a ~/.cc-sessions/lib/overlord-constitution.md ~/ccrc-backups/$TS/overlord-constitution.md; } \
    && { [ ! -f ~/.cc-sessions/lib/mail-hold.jq ] || cp -a ~/.cc-sessions/lib/mail-hold.jq ~/ccrc-backups/$TS/mail-hold.jq; } \
    && { [ ! -f ~/.cc-sessions/session-hook.sh ] || cp -a ~/.cc-sessions/session-hook.sh ~/ccrc-backups/$TS/session-hook.sh; } \
    && { [ ! -f ~/.cc-sessions/compact-card.mjs ] || cp -a ~/.cc-sessions/compact-card.mjs ~/ccrc-backups/$TS/compact-card.mjs; } && { [ ! -f ~/.cc-sessions/approval-verify.mjs ] || cp -a ~/.cc-sessions/approval-verify.mjs ~/ccrc-backups/$TS/approval-verify.mjs; } && { [ ! -f ~/.cc-sessions/lib/transcript.jq ] || cp -a ~/.cc-sessions/lib/transcript.jq ~/ccrc-backups/$TS/transcript.jq; } && { [ ! -f ~/.cc-sessions/lib/roster-card.jq ] || cp -a ~/.cc-sessions/lib/roster-card.jq ~/ccrc-backups/$TS/roster-card.jq; } && { [ ! -f ~/.cc-sessions/lib/carry-dedupe.py ] || cp -a ~/.cc-sessions/lib/carry-dedupe.py ~/ccrc-backups/$TS/carry-dedupe.py; } && { [ ! -f ~/.cc-sessions/lib/inflight-manifest.py ] || cp -a ~/.cc-sessions/lib/inflight-manifest.py ~/ccrc-backups/$TS/inflight-manifest.py; } \
    && { [ ! -f ~/.config/systemd/user/ccrc-agent.service ] || cp -a ~/.config/systemd/user/ccrc-agent.service ~/ccrc-backups/$TS/ccrc-agent.service; } \
    && { [ ! -f ~/.config/systemd/user/claude-session@.service ] || cp -a ~/.config/systemd/user/claude-session@.service ~/ccrc-backups/$TS/claude-session@.service; }"
  # `--exclude 'ccrc-mail.token'`: a checkout may still hold a gitignored
  # `deploy/ccrc-mail.token` (the hand-made value, retired by the first
  # rotation; "THE BOX TOKEN IS NOT SHIPPED", above), and this rsync ships the
  # whole `deploy/` directory.
  # `--exclude '*.env'` is here for `ship_env`'s secrets — without a matching
  # exclude, `-a` would carry the file over at whatever mode it has on THIS
  # machine (0644 under a plain umask), a second, unmanaged copy beside the one
  # `ship_env` lands, re-shipped on every `--delete` run.
  # `ccd` joins the source list here: AGENT_BUILD_CMD below `cp`s
  # `~/ccrc/ccd/claude-session@.service` into place, and until this line that
  # directory never reached the box at all — confirmed live, `ls ~/ccrc/` on
  # the fleet host showed only `agent deploy shared`, so `AGENT_BUILD_CMD`
  # failed at that exact `cp` with "No such file or directory" (deploy-verify's
  # general ~/ccrc/<dir> reachability test, this task). This is a SEPARATE
  # tree from the coordinator skill rsync below, whose destination sits under
  # `.cc-sessions`, not under `~/ccrc/ccd` — the two `--delete` runs cannot
  # step on each other.
  #
  # That sentence deliberately does NOT spell the skill's directory name with
  # a trailing slash. install-coordinator-skill.test.ts locates its rsync by
  # scanning this file for the FIRST line containing that exact spelling, so
  # any COMMENT carrying it shadows the real invocation and fails the suite.
  # Measured twice: once when CI caught this fix's first push, and again when
  # this very note quoted the token while trying to explain it.
  rsync -az --delete -e "${SSH[*]}" --exclude node_modules --exclude dist --exclude '*.env' \
    --exclude 'ccrc-mail.token' \
    agent shared deploy ccd "$BOX":ccrc/
  ship_env ccrc-agent.env .ccrc/agent.env
  # THE ROSTER LANDS BEFORE ccd, and that ordering is the whole point of this
  # block. The ccd installed on the next line refuses to run AT ALL without
  # ~/.ccrc/accounts.sh (its own `|| die`, naming the remedy), so shipping ccd
  # first would kill every ccd invocation in the gap — including the ones the
  # supervisor sweep at the bottom of this branch makes, across every live
  # session on the box.
  # `install_atomic` does NOT create its destination directory, and the only
  # unconditional `mkdir -p ~/.ccrc` on this path lives inside the build-stamp
  # helper, which runs AFTER ccd. The mkdir here is what this call depends on
  # — not `ship_roster`'s earlier one, which belongs to a step that could move.
  #
  # agent/test/deploy-verify.test.ts pins the order by comparing these two
  # `install_atomic` invocations, and this comment deliberately does NOT
  # spell the build-stamp helper's name: two assertions there locate that
  # helper's CALL with `indexOf(<name>, agentBranchStart)`, so any earlier
  # mention of it in prose shadows the real invocation and fails the suite.
  # Measured, on this exact comment, on this task's first run.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.ccrc'
  install_atomic "$ACCOUNTS_SH" .ccrc/accounts.sh 644
  rm -f "$ACCOUNTS_SH" "$BOX_ROSTER"
  # ccd installs BEFORE the agent restart, never after: the agent caches
  # `ccd caps` at boot (the 113-second lesson), so an agent restarted against
  # yesterday's ccd pins yesterday's verb set until someone restarts it again.
  # notify.sh is the ccd swap hook and lives outside the rsync tree.
  # All executables go through install_atomic — see its comment for why a
  # plain scp over these exact files is a live correctness bug — save ccd
  # itself, which is a PAIR rendered on the box (the pair helper's header, above).
  # The transcript reader ccd and the doctor load with `jq -L` (ARCH-65), 644:
  # data for jq. BEFORE the ccd it serves, so a partial deploy never leaves a
  # new ccd without it (a missing file only makes a read answer NOT MEASURED).
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/lib'
  install_atomic ccd/lib/transcript.jq .cc-sessions/lib/transcript.jq 644
  # The roster card's one builder (D4; its wake arm R-5a, D-8201), 644: data for jq, loaded by the hook with `jq -L`.
  # BEFORE the hook that loads it; a missing file only costs the card.
  install_atomic ccd/lib/roster-card.jq .cc-sessions/lib/roster-card.jq 644
  # The mail hold's matcher, texts and log decision (mid-turn mail, plan Task 5.2), 644: data for jq, loaded by the hook
  # with `jq -L`. BEFORE the hook that loads it; a missing file holds nothing (fail open, D3).
  install_atomic ccd/lib/mail-hold.jq .cc-sessions/lib/mail-hold.jq 644
  # The launch profiles ccd renders at every spawn whose route names one (Overlord W1a), 644: data for jq.
  install_atomic ccd/lib/launch-profiles.json .cc-sessions/lib/launch-profiles.json 644
  # The Overlord's constitution (W1 sandbox), 644: ccd links it into the Overlord's workspace as its CLAUDE.md.
  install_atomic ccd/lib/overlord-constitution.md .cc-sessions/lib/overlord-constitution.md 644
  # `ccd carry-dedupe`'s program (#317), 644: a script python3 runs, never executed directly.
  install_atomic ccd/lib/carry-dedupe.py .cc-sessions/lib/carry-dedupe.py 644
  # the in-flight manifest's program (session-continuity 6b, D-8368), 644.
  install_atomic ccd/lib/inflight-manifest.py .cc-sessions/lib/inflight-manifest.py 644
  install_ccd_pair
  # The settings reader the ccd-* sweeps source (wave 29, D-6980), beside ccd's body: after the pair, whose
  # installer creates ~/.local/libexec/ccrc, and before the sweeps below.
  install_atomic ccd/lib/ccrc-settings.sh .local/libexec/ccrc/ccrc-settings.sh 644
  # The coordination client, beside ccd because the fleet host is where sessions
  # run and a session-side client on the server box is a copy nobody invokes. A
  # plain install_atomic and NOT a shim: it sources nothing, so one file is the
  # whole program (pinned — `ccrc-api-ship.test.ts`, and the shim's own header
  # above for what changes the day that stops being true).
  install_atomic ccd/ccrc-api .local/bin/ccrc-api 755
  # The private Node's shim (effortless install wave 5), 755, beside ccd's body: a unit's ExecStart names it, and it runs the
  # private Node when `.node` names one on disk, else the PATH node. After the pair, whose installer creates the directory,
  # and after ccrc-api, which installs within two lines of the pair (pinned).
  install_atomic ccd/ccrc-node .local/libexec/ccrc/ccrc-node 755
  install_atomic deploy/notify.sh .cc-sessions/notify.sh 755; install_atomic ccd/approval-verify.mjs .cc-sessions/approval-verify.mjs 644   # the approval wait's verifier (plan Task 14), on this line so no cited anchor below moves
  # The compaction card's helper (compaction-card spec §2): plain node, no npm,
  # read by the hook's PreCompact and PostCompact arms under `_hook_timeout`.
  # 644 — `node` runs it; nothing executes it directly.
  #
  # BEFORE the hook, not after. The hook's guard for this file is SILENT and
  # total, so the window between the two installs decides which way a partial
  # deploy fails: helper-then-hook leaves a file no old hook calls, hook-then-
  # helper leaves every live session on the box compacting with no set, no card
  # and no journal line, and saying nothing about it. This comment deliberately
  # does NOT spell the install line itself — the ship test locates that call by
  # scanning for it, and a comment carrying the same spelling shadows the real
  # invocation, the trap this file's other notes record springing twice.
  install_atomic ccd/compact-card.mjs .cc-sessions/compact-card.mjs 644
  # session-hook.sh + its installer ship every deploy too — the installer is
  # idempotent (it backs up settings.json itself before touching it) and
  # safe to re-run against homes it already converged.
  install_atomic ccd/session-hook.sh .cc-sessions/session-hook.sh 755
  install_atomic ccd/install-session-hooks.sh .cc-sessions/install-session-hooks.sh 755
  # Stage 1: the artifacts the fleet host runs but no deploy ever shipped.
  # The cap-scopes enforcer is the OOM guardrail (see its own header for the
  # 13-days-silently-broken postmortem); tmux.conf is how truecolor survives
  # to the attaching client; statusline is what writes ~/.cc-limits telemetry.
  install_atomic ccd/ccd-cap-scopes .local/bin/ccd-cap-scopes 755
  # account-pool-membership wave 1, Task 4: the leased-projection puller,
  # unconditional here on the same terms as its sibling above — the agent
  # lane only ever ships to a fleet host, so there is no server-role branch
  # to gate it against.
  install_atomic ccd/ccd-pool-sync .local/bin/ccd-pool-sync 755
  # graphify Task 10 (O3/O6b): the per-tree AST sweep executable, unconditional
  # here exactly as its sibling above — the agent lane only ever ships to a
  # fleet host, so there is no server-role branch to gate it against the way
  # `ccd/ccrc`'s own `_inst_bins` has to.
  install_atomic ccd/ccd-graph-sweep .local/bin/ccd-graph-sweep 755
  # NO ~/.local/bin COPY OF THE MODEL-CLASS CATALOGUE PROBE (Plan 3a Task 7,
  # ruling R-C11). ccrc runs its own tree's copy, which the rsync of `ccd/`
  # above lands at ~/ccrc/ccd/. `ccrc update` never refreshes a PATH copy, and
  # a stale one reads lane one's OAuth directory for a codex lane too. An old
  # copy was removed by hand at the box cleanup (Plan 4). This note is as long
  # as the lines it replaced, so no line this file's readers cite moves.
  # D-1160: the sweep's DEFAULT noise list — ccrc's own footprint, kept out of
  # every corpus. Shipped on this lane and not only by `ccrc install`, because a
  # fleet host is DEPLOYED day to day and installed rarely; without it the box
  # keeps refusing builds over `.remember/` and `.superpowers/` files that ccrc
  # itself wrote there. 644, not 755: it is data the sweep reads, never run.
  # Kept ADJACENT to the sweep install above (D-1160/D-1161's own guard,
  # `graph-noise-ship.test.ts`, allows at most 3 executable lines of drift) —
  # the two later installs below (account-health, telemetry-keepalive) sit
  # AFTER this pair rather than between them for exactly that reason
  # (D-1945).
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.ccrc/graph-noise'
  install_atomic ccd/graph-noise.default.list .ccrc/graph-noise/_default.list 644
  # The account-connection helper `ccd account-pane` execs. Unconditional, on
  # the same terms as its siblings above, and BEFORE the agent restart below,
  # because the agent caches `ccd caps` at boot and this deploy is what makes
  # `account-v1` true.
  #
  # PLACED BELOW THE NOISE LIST, NOT BESIDE THE OTHER EXECUTABLES (D-2600), and
  # that is a
  # constraint rather than a preference: `graph-noise-ship.test.ts` pins the
  # sweep and the list it feeds as NEIGHBOURS — "if the sweep moves, this
  # follows it" — with three code lines of slack, and `ccrc-models-probe` spent
  # one of them until Plan 3a stopped placing it. Inserting here costs nothing:
  # both sites are inside the agent block and both precede the restart.
  install_atomic ccd/ccd-account-auth .local/bin/ccd-account-auth 755
  # The account-health probe (spec 2026-09-07 §A). Ships beside the sweep and on
  # the same terms — a sibling executable, so `ccd` itself stays network-free.
  install_atomic ccd/ccd-account-health .local/bin/ccd-account-health 755
  # spec 2026-09-07 §C: the telemetry keepalive, unconditional here exactly as
  # its two siblings above — the agent lane only ever ships to a fleet host, so
  # there is no server-role branch to gate it against the way `ccd/ccrc`'s own
  # `_inst_bins` has to.
  install_atomic ccd/ccd-telemetry-keepalive .local/bin/ccd-telemetry-keepalive 755
  # Routing slice 0 (spec 2026-09-14 §6): the usage accounting sweep and its
  # scanner, unconditional here exactly as its siblings above. PLACED BELOW THE
  # NOISE LIST, NOT BESIDE ccd-graph-sweep, for the same D-2600 reason
  # ccd-account-auth gives above: `graph-noise-ship.test.ts` pins the sweep and
  # the noise list as neighbours with three code lines of slack, of which
  # `ccrc-models-probe` spent one until Plan 3a stopped placing it.
  install_atomic ccd/ccd-usage-sweep .local/bin/ccd-usage-sweep 755
  install_atomic ccd/ccd-usage-sweep.py .local/bin/ccd-usage-sweep.py 755
  # The per-uid temp-dir reaper (Claude Code's /tmp/claude-<uid>, 138G on the
  # fleet host on 2026-09-22), unconditional here exactly as its siblings above
  # and placed below the noise list for the same D-2600 reason the usage sweep
  # gives: `graph-noise-ship.test.ts` has no slack left beside ccd-graph-sweep.
  install_atomic ccd/ccd-tmp-sweep .local/bin/ccd-tmp-sweep 755
  # The history sweep's shim (history spec 2026-10-05 §9.5), placed below the
  # noise list for the tmp sweep's reason above. Unconditional, unlike
  # `_inst_bins`' role-gated copy: this agent lane IS a session host, so the
  # gate has nothing to exclude here D-4254.
  install_atomic ccd/ccd-history-sweep .local/bin/ccd-history-sweep 755
  # The pane-scope sweep (session-continuity wave 4), beside the reaper and on
  # its terms; its stop is shadowed until ~/.cc-sessions/scope-sweep-live exists.
  install_atomic ccd/ccd-scope-sweep .local/bin/ccd-scope-sweep 755
  # The read-only conflict radar (landing-order spec stage 3), beside the sweeps and on their terms; it measures
  # nothing until the operator opts a project in with a conf under ~/.ccrc/landing/.
  install_atomic ccd/ccd-land-probe .local/bin/ccd-land-probe 755
  # The test box's daily durations fetch (D-7413), on the radar's terms; with no test box configured it fetches nothing.
  install_atomic ccd/ccd-testbox-times .local/bin/ccd-testbox-times 755
  # The daily carry dedupe (D-7857), on the radar's terms; a dry run until ~/.cc-sessions/carry-dedupe-live exists.
  install_atomic ccd/ccd-carry-dedupe-sweep .local/bin/ccd-carry-dedupe-sweep 755
  # D-5241: the tool-child priority's shell prefix, which `ccd` names in
  # CLAUDE_CODE_SHELL_PREFIX on Linux. Unconditional here: this lane IS a
  # session host.
  install_atomic ccd/ccd-tool-adj .local/bin/ccd-tool-adj 755
  install_atomic ccd/tmux.conf .tmux.conf 644
  install_atomic ccd/statusline-command.sh .claude/statusline-command.sh 755
  # `ccrc` joins ccd on PATH, in the same ordering class: after the roster it
  # reads, after the rsync that lands the tree it launches, and before the
  # restart chain that can abort the deploy. See the helper's own header for
  # why this is a launcher rather than another install_atomic of a script.
  #
  # THIS COMMENT DELIBERATELY SPELLS NO HELPER NAME AT ALL — not this
  # launcher's, and not the build-stamp helper's either: deploy-verify locates
  # both calls with `indexOf(<name>)` from the top of this branch, so any
  # earlier prose mention shadows the real invocation and the test then
  # "proves" an ordering the shell never runs. Measured twice on this task —
  # once naming this helper here, and again in the note that explained it,
  # which shadowed the STAMP assertion instead. Same trap the roster note below
  # records.
  install_ccrc_shim
  # The supervisor unit and every drop-in land BEFORE daemon-reload so the
  # sweep below restarts supervisors under the new unit set. The slice
  # drop-in's target dir carries systemd's \x2d escape — the repo source dir
  # is plainly named, the DESTINATION must be the escaped name or systemd
  # never reads it. Inside this single-quoted block, "\x2d" sits in remote
  # double quotes, where bash preserves the backslash.
  #
  # `_unit_atomic` (D-1982), AND WHY THE UNIT FILES ARE NOT ALLOWED A PLAIN `cp`.
  # Every executable on this lane goes through `install_atomic`; until this
  # helper existed the unit files were the ONE part of the agent deploy that
  # did not, and they are the higher-stakes half. `cp` opens its destination
  # `O_TRUNC` and then writes, so a copy that dies mid-write — ENOSPC (a real
  # condition on this box, which is why `ccd` carries CCD_DISK_FLOOR_GB) or an
  # ssh that drops — leaves a TRUNCATED unit at its live name. `set -euo
  # pipefail` then aborts the deploy before AGENT_CMD's `daemon-reload`, which
  # sounds like containment and is not: `ccd`'s own `_svc_enable_now`/
  # `_svc_disable_now` reload on the next session start or stop, and on a box
  # with ~20 live sessions that is minutes away.
  #
  # THE HAZARD IS THE TRUNCATION THAT STILL PARSES, not the one that fails
  # loudly. `ccd/claude-session@.service` carries `KillMode=process` as the LAST
  # key of its `[Service]` section, six lines below `ExecStart=`. A file cut
  # anywhere in that gap is a valid unit that starts fine and kills by
  # `control-group` — so the next `try-restart` takes the tmux pane and every
  # in-flight turn with it, which is the one outcome this repo's safety rules
  # exist to prevent, arrived at without anyone touching tmux. `ccrc update`'s
  # sweep preflight would refuse (it reads KillMode first); nothing else on the
  # box does.
  #
  # THE SHAPE IS `_inst_atomic`'s, NOT `install_atomic`'s, deliberately. These
  # are local copies on the box out of the tree rsync already landed there, so
  # the fix is the box-side idiom `ccrc install` has always used for these same
  # unit files (`ccd/ccrc`'s `_inst_atomic`: temp, chmod, `mv -f` = rename(2)) —
  # one ssh, no extra round trips, and the two lanes stop disagreeing about the
  # same unit files. A stray `<unit>.incoming.<pid>` from a dead run is
  # inert to systemd (it ends in neither a unit suffix nor `.conf`) and the next
  # successful copy of that file sweeps it, exactly as `install_atomic`'s own
  # trailing `rm -f` does. The mode is stated (644) rather than inherited: `cp`
  # over an existing file KEEPS whatever mode the box had, so a unit that ever
  # landed at the wrong mode stayed there for ever.
  #
  # NO `&&` INSIDE THE HELPER BODY, and that is not style: deploy-verify reads
  # this block by splitting it on `&&`, so a body spelled with `&&` would be
  # torn across the links it scans. `|| return 1` says the same thing.
  #
  # 2026-09-10: a SECOND slice drop-in (`zz-no-memoryhigh.conf`) sorts LAST
  # among the slice's drop-ins (systemd applies them in filename order, last
  # wins), overriding MemoryHigh from limits.conf and from runtime
  # set-property drop-ins (50-MemoryHigh.conf). An aggregate MemoryHigh froze
  # the fleet three times today — stale-branch deploys kept reinstalling
  # MemoryHigh=20G. The last-sorting file is the one old copies of deploy.sh
  # never overwrite. After daemon-reload, AGENT_CMD runs assert-slice-policy.sh
  # to read the enforced value and fail the deploy unless it is `infinity`.
  # D-5241 (spec 2026-10-16 §5.10): the two OOMPolicy=continue scope drop-ins,
  # `tmux-spawn-.scope.d` (systemd's PREFIX form, trailing hyphen and all, so
  # it reaches every pane scope) and `ccrc-tmux-server.scope.d`, the same pair
  # `ccrc install`'s `_inst_units` places. Nothing ever deletes them on a
  # redeploy of an older tree; rolling back is removing them by hand.
  #
  # THE SLICE DROP-IN IS RENDERED, NOT COPIED (D-7296). Its `MemoryMax=` and `MemorySwapMax=` are the
  # BOX's: `_slice_limits_unit` sources the shipped `~/ccrc/ccd/ccrc` in a child bash (its dispatch is guarded, so
  # sourcing runs no verb) and calls the function `ccrc install` calls, `_inst_slice_limits`, which reads
  # CCRC_SESSION_SLICE_MEMORY_MAX and CCRC_SESSION_SLICE_SWAP_MAX from the box's environment, else the box's
  # ~/.ccrc/ccrc.env, else the template's 24G and 6G — on the box, never from this machine's config. A value it cannot
  # use keeps the one the installed drop-in carries, so a typo never shrinks a tuned box. Paths reach the
  # child as arguments; the `-c` string is fixed. A box that sets neither key gets the template byte for byte.
  # The graph sweep's two units are rendered the same way (D-7354): `_graph_units service|timer <template> <dest>` calls
  # `_inst_graph_service` or `_inst_graph_timer`, which read the period and the start timeout from the box's graph
  # settings; a box that sets none gets the templates byte for byte.
  AGENT_BUILD_CMD='_unit_atomic() { cp -- "$1" "$2.incoming.$$" || return 1; chmod 644 "$2.incoming.$$" || return 1; mv -f -- "$2.incoming.$$" "$2" || return 1; rm -f -- "$2.incoming."*; }
_slice_limits_unit() { bash -c ". \"\$1\" || exit 1; _inst_slice_limits \"\$2\" \"\$3\"" slice-limits ~/ccrc/ccd/ccrc "$1" "$2"; }
_graph_units() { bash -c ". \"\$1\" || exit 1; _inst_graph_\$2 \"\$3\" \"\$4\"" graph-units ~/ccrc/ccd/ccrc "$1" "$2" "$3"; }
cd ~/ccrc/agent && npm ci && npm run build \
    && mkdir -p ~/.config/systemd/user \
    && _unit_atomic ~/ccrc/deploy/ccrc-agent.service ~/.config/systemd/user/ccrc-agent.service \
    && _unit_atomic ~/ccrc/ccd/claude-session@.service ~/.config/systemd/user/claude-session@.service \
    && mkdir -p ~/.config/systemd/user/claude-session@.service.d "$HOME/.config/systemd/user/app-claude\x2dsession.slice.d" ~/.config/systemd/user/ccrc-agent.service.d \
    && _unit_atomic ~/ccrc/deploy/systemd/claude-session@.service.d/limits.conf ~/.config/systemd/user/claude-session@.service.d/limits.conf \
    && _slice_limits_unit ~/ccrc/deploy/systemd/app-claude-session.slice.d/limits.conf "$HOME/.config/systemd/user/app-claude\x2dsession.slice.d/limits.conf" \
    && _unit_atomic ~/ccrc/deploy/systemd/app-claude-session.slice.d/zz-no-memoryhigh.conf "$HOME/.config/systemd/user/app-claude\x2dsession.slice.d/zz-no-memoryhigh.conf" \
    && mkdir -p ~/.config/systemd/user/tmux-spawn-.scope.d ~/.config/systemd/user/ccrc-tmux-server.scope.d \
    && _unit_atomic ~/ccrc/deploy/systemd/tmux-spawn-.scope.d/50-oom-continue.conf ~/.config/systemd/user/tmux-spawn-.scope.d/50-oom-continue.conf \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-tmux-server.scope.d/50-oom-continue.conf ~/.config/systemd/user/ccrc-tmux-server.scope.d/50-oom-continue.conf \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-agent.service.d/protect.conf ~/.config/systemd/user/ccrc-agent.service.d/protect.conf \
    && mkdir -p ~/.config/systemd/user/app.slice.d \
    && _unit_atomic ~/ccrc/deploy/systemd/app.slice.d/50-ccrc-agent-protect.conf ~/.config/systemd/user/app.slice.d/50-ccrc-agent-protect.conf \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrctests.slice ~/.config/systemd/user/ccrctests.slice \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-cap-scopes.service ~/.config/systemd/user/ccd-cap-scopes.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-cap-scopes.timer ~/.config/systemd/user/ccd-cap-scopes.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-pool-sync.service ~/.config/systemd/user/ccd-pool-sync.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-pool-sync.timer ~/.config/systemd/user/ccd-pool-sync.timer \
    && _graph_units service ~/ccrc/deploy/systemd/ccd-graph-sweep.service ~/.config/systemd/user/ccd-graph-sweep.service \
    && _graph_units timer ~/ccrc/deploy/systemd/ccd-graph-sweep.timer ~/.config/systemd/user/ccd-graph-sweep.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-account-health.service ~/.config/systemd/user/ccd-account-health.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-account-health.timer ~/.config/systemd/user/ccd-account-health.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-telemetry-keepalive.service ~/.config/systemd/user/ccd-telemetry-keepalive.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-telemetry-keepalive.timer ~/.config/systemd/user/ccd-telemetry-keepalive.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-models.service ~/.config/systemd/user/ccrc-models.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-models.timer ~/.config/systemd/user/ccrc-models.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-usage-sweep.service ~/.config/systemd/user/ccd-usage-sweep.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-usage-sweep.timer ~/.config/systemd/user/ccd-usage-sweep.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-tmp-sweep.service ~/.config/systemd/user/ccd-tmp-sweep.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-tmp-sweep.timer ~/.config/systemd/user/ccd-tmp-sweep.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-history-sweep.service ~/.config/systemd/user/ccd-history-sweep.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-history-sweep.timer ~/.config/systemd/user/ccd-history-sweep.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-scope-sweep.service ~/.config/systemd/user/ccd-scope-sweep.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-scope-sweep.timer ~/.config/systemd/user/ccd-scope-sweep.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-limit-watchdog.service ~/.config/systemd/user/ccd-limit-watchdog.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-limit-watchdog.timer ~/.config/systemd/user/ccd-limit-watchdog.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-land-probe.service ~/.config/systemd/user/ccd-land-probe.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-land-probe.timer ~/.config/systemd/user/ccd-land-probe.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-quiz-weekly.service ~/.config/systemd/user/ccd-quiz-weekly.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-quiz-weekly.timer ~/.config/systemd/user/ccd-quiz-weekly.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-testbox-times.service ~/.config/systemd/user/ccd-testbox-times.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-testbox-times.timer ~/.config/systemd/user/ccd-testbox-times.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-carry-dedupe.service ~/.config/systemd/user/ccd-carry-dedupe.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccd-carry-dedupe.timer ~/.config/systemd/user/ccd-carry-dedupe.timer \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-codex-usage@.service ~/.config/systemd/user/ccrc-codex-usage@.service \
    && _unit_atomic ~/ccrc/deploy/systemd/ccrc-codex-usage@.timer ~/.config/systemd/user/ccrc-codex-usage@.timer'
  "${SSH[@]}" "$BOX" "$AGENT_BUILD_CMD"
  # Plan 2b-1 Task 7: the GPT-lane files. They sit HERE, not beside the
  # ccd-usage-sweep pair they belong with: a citation corpus this plan may not
  # edit cites this file's lines by number above this point, and an insert
  # above them would move what they cite.
  #
  # The chain above places ccrc's OWN usage pair, `ccrc-codex-usage@`, never
  # `ccgpt-usage@` (another repo's), and arms none: `ccrc install` does, per lane.
  #
  # The GPT lane's five executables, on this agent lane only: `ccd/ccrc`'s
  # `_inst_bins` places them on every role but server. The rsync above already
  # lands them at ~/ccrc/ccd/; without these lines a fallback deploy never put
  # them on PATH. After the build and before the stamp, so a failed copy aborts
  # the lane before this box's build record can claim it. Each joined this lane
  # NO EARLIER than the commit that wrote its source, because this helper on a
  # missing source aborts the lane mid-chain; the runtime builder and the
  # launcher joined in the commit that placed them in `_inst_bins`.
  # Dependencies first and the launcher last, as `_inst_bins` orders them. The
  # launcher is `ccrc-codex`, never `ccgpt`: a box may still carry another
  # repository's `.local/bin/ccgpt` (the fleet box's copy was removed by
  # Plan 4), and this helper replaces whatever sits at its destination (D-3478).
  #
  # `server/test/install-census.test.ts` reds when a binary or unit file
  # `ccrc install` places is placed by NEITHER lane of this file (it reads the
  # union of the two, so a name placed only in the wrong lane passes there),
  # when anything in this file enables a template or an instance of one, and
  # when a source either helper here copies is not tracked in the repository.
  install_atomic ccd/ccgpt-auth.py .local/bin/ccgpt-auth.py 755
  install_atomic ccd/ccgpt-proxy.py .local/bin/ccgpt-proxy.py 755
  install_atomic ccd/ccgpt-usage.py .local/bin/ccgpt-usage.py 755
  install_atomic ccd/ccgpt-runtime .local/bin/ccgpt-runtime 755
  install_atomic ccd/ccrc-codex .local/bin/ccrc-codex 755
  # STAMP HERE — after the build that can fail, before the restart that makes
  # it live (I1, final review). Stamping earlier (this chain's shape until
  # now) let a failed remote `npm ci && npm run build` — a registry hiccup,
  # the common case — abort the deploy with build.json already claiming the
  # NEW sha while the box's dist/ was never rebuilt to match: the box's own
  # version read (checked below, against the box's own ccd) lies
  # immediately, and /health lies the moment Restart=always next cycles the
  # unit onto that untouched dist/. That is exactly the measurement-forgery
  # class stamp_build's own header above bans by name. Do not "simplify"
  # this back to before the build chain — the whole point of splitting
  # AGENT_BUILD_CMD from AGENT_CMD is to give the stamp a place to sit that
  # only a SUCCESSFUL build reaches. `set -euo pipefail` plus the ssh above
  # means this line is never reached if the build failed.
  stamp_build
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-session-hooks.sh'
  # The four SKILLS are the FIFTH to the EIGHTH artifacts ccrc ships to
  # the fleet host (ccd, notify.sh, session-hook.sh + its installer, and now
  # these four). Each rides the same four lines for the same reasons. The
  # TREE rides rsync --delete so a reference file deleted in git is deleted
  # on the box too — a stale reference is prose a model will still follow,
  # and prose is read whole on the next open, so tree-level atomicity is not
  # load-bearing for it. The INSTALLER is different: it gets EXECUTED, which
  # is exactly the class install_atomic exists for — a deploy dying between
  # scp and chmod must not leave a half-written script that the next deploy
  # (or a curious operator) runs.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/coordinator-skill'
  rsync -az --delete -e "${SSH[*]}" ccd/coordinator-skill/ "$BOX":.cc-sessions/coordinator-skill/
  install_atomic ccd/install-coordinator-skill.sh .cc-sessions/install-coordinator-skill.sh 755
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-coordinator-skill.sh'
  # THE WORKER SKILL SHIPS SECOND, AND THE ORDER IS LOAD-BEARING, not a
  # grouping: its SKILL.md carries no references/ of its own and points a live
  # worker at the coordinator's installed tree by relative path
  # (`../ccrc-coordinator/references/…`, both skills sitting side by side under
  # one config dir). Landing it first would put a skill on the box naming
  # reference files nothing there provides yet — for the width of one ssh round
  # trip on a good deploy, and permanently on one that dies in between.
  # server/test/install-worker-skill.test.ts pins that ordering against the
  # coordinator's RUN line.
  #
  # Like the note above this branch's tree rsync, this comment deliberately
  # does NOT spell this skill's directory name with a trailing slash: that test
  # locates the rsync by scanning the agent arm for the FIRST line containing
  # that exact spelling, so any COMMENT carrying it shadows the real invocation
  # and fails the suite. That note records the two times the trap was measured.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/worker-skill'
  rsync -az --delete -e "${SSH[*]}" ccd/worker-skill/ "$BOX":.cc-sessions/worker-skill/
  install_atomic ccd/install-worker-skill.sh .cc-sessions/install-worker-skill.sh 755
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-worker-skill.sh'
  # THE REVIEWER SKILL SHIPS THIRD (design 2026-09-14 §8). Like the worker's,
  # its SKILL.md carries no references of its own and points a live reviewer at
  # the coordinator's installed tree by relative path, so it lands after that
  # lane for the worker's reason. server/test/install-reviewer-skill.test.ts
  # pins the order against both run lines above.
  #
  # Like the notes above, this comment deliberately does NOT spell this
  # skill's directory name with a trailing slash:
  # `server/test/install-reviewer-skill.test.ts` locates the rsync by the
  # FIRST line in the arm containing that spelling, and a comment that did
  # would shadow the real invocation.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/reviewer-skill'
  rsync -az --delete -e "${SSH[*]}" ccd/reviewer-skill/ "$BOX":.cc-sessions/reviewer-skill/
  install_atomic ccd/install-reviewer-skill.sh .cc-sessions/install-reviewer-skill.sh 755
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-reviewer-skill.sh'
  # THE HISTORY SKILL SHIPS FOURTH (ccrc history spec 2026-10-05 §8.5). Unlike
  # the worker's and the reviewer's, its SKILL.md points into no other skill's
  # tree, so this place is a grouping, not an ordering rule: it needs only the
  # roster its installer sources, which lands above. Its tree carries the
  # lossless-claw MIT notice beside SKILL.md, and rsync --delete keeps the
  # box's copy exactly the shipped tree. Like the notes above, this comment
  # deliberately does NOT spell this skill's directory name with a trailing
  # slash: install-history-skill.test.ts locates the rsync by the FIRST line in
  # the arm that contains that spelling.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/history-skill'
  rsync -az --delete -e "${SSH[*]}" ccd/history-skill/ "$BOX":.cc-sessions/history-skill/
  install_atomic ccd/install-history-skill.sh .cc-sessions/install-history-skill.sh 755
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-history-skill.sh'
  # THE LINEAR SKILL SHIPS FIFTH (#1444, spec 2026-10-31 §11). Every session's,
  # whatever its role, as the history skill is, and like it the skill points
  # into no other skill's tree, so this place is a grouping, not an ordering
  # rule: it needs only the roster its installer sources, which lands above.
  # Like the notes above, this comment deliberately does NOT spell this skill's
  # directory name with a trailing slash: install-linear-skill.test.ts locates
  # the rsync by the FIRST line in the arm that contains that spelling.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.cc-sessions/linear-skill'
  rsync -az --delete -e "${SSH[*]}" ccd/linear-skill/ "$BOX":.cc-sessions/linear-skill/
  install_atomic ccd/install-linear-skill.sh .cc-sessions/install-linear-skill.sh 755
  "${SSH[@]}" "$BOX" 'bash ~/.cc-sessions/install-linear-skill.sh'
  # The Overlord's skill is staged once on the box, outside every home, from the tree rsynced to ~/ccrc above: its
  # installer is the one writer of the staged copy, which `_inst_skills` and doctor's fix run as well (Overlord W1).
  "${SSH[@]}" "$BOX" 'bash ~/ccrc/ccd/install-overlord-skill.sh'
  # graphify Task 10 (O3/O6b): the assembled-SRC skill installer, AFTER all
  # five roster-reading skill arms above (spec §B: its SRC is the INSTALLED
  # package, never vendored, which is what makes it a plain `install_atomic` +
  # remote run rather than the rsync-a-tree-then-run shape its five
  # neighbours need).
  #
  # R-8 (fix round, F1): GATED on ~/.ccrc/graphify.pin existing on the box —
  # `install-graphify-skill.sh` exits 1 with "no pin" when the venv engine
  # step (`ccrc install`'s `_inst_graphify_engine`) has never run there, and
  # this file runs under `set -euo pipefail`: an ungated call would ABORT the
  # entire agent lane before AGENT_CMD's daemon-reload/enables ever run, on
  # any box whose only provisioning has ever been `deploy.sh agent`. The
  # `install_atomic` line above stays unconditional — shipping the installer
  # file is harmless; only RUNNING it without its precondition is not.
  install_atomic ccd/install-graphify-skill.sh .cc-sessions/install-graphify-skill.sh 755
  deploy_ask_names   # the tree is rsynced and the names placed by now; the hint below and the sweep's read the answer
  # shellcheck disable=SC2016  # $DN_CCRC in the single-quoted half expands on the box, from the assignment sent before it
  "${SSH[@]}" "$BOX" "DN_CCRC=$DN_CCRC; "'[ -f ~/.ccrc/graphify.pin ] && bash ~/.cc-sessions/install-graphify-skill.sh || echo "graphify: no pin on box — run $DN_CCRC install once; skill deferred"'
  # `systemctl restart` returns success the moment systemd FORKS, so without a
  # post-restart check an agent that throws during ESM evaluation — which
  # `whitelist.ts` does BY DESIGN via `refuseToBoot`, and which is the one
  # residual class no type can catch at build time — crash-loops every 3
  # seconds behind a deploy that exited 0 (final review round 2, gates finding
  # 5). `verify-service.sh` closes that: it samples `is-active`/MainPID across
  # a window longer than `RestartSec` and fails loudly with the journal tail.
  # The server chain below (build7-core Task 1) runs the SAME script, then
  # ALSO curls `$HEALTH_URL` — the two answer different questions
  # (verify-service.sh proves the process stayed up; the curl proves Fastify
  # is actually listening), and the server is the only unit with an HTTP
  # route to curl. The agent has none, so this is its only post-restart
  # check. Because it is the last link of an `&&` chain, its exit status is
  # the ssh exit status, and `set -e` at the top of this file aborts the
  # deploy on it.
  # #1170: after the restart, assert-protect-chain.sh reads the enforced
  # memory.min along the agent's cgroup chain. A short agent or app.slice
  # (exit 1) fails the deploy: this lane installs both. Short root-owned
  # ancestors (exit 2) print the exact root step and let the lane finish,
  # so the user-manager half still lands; the gate keeps printing the step on
  # every deploy until the operator has applied it. It never runs sudo.
  AGENT_CMD='export XDG_RUNTIME_DIR=/run/user/$(id -u) \
    && systemctl --user daemon-reload && bash ~/ccrc/deploy/assert-slice-policy.sh && systemctl --user enable --now ccrc-agent.service \
    && systemctl --user enable --now ccd-cap-scopes.timer \
    && systemctl --user enable --now ccd-pool-sync.timer \
    && systemctl --user enable --now ccd-graph-sweep.timer \
    && systemctl --user enable --now ccd-account-health.timer \
    && systemctl --user enable --now ccd-telemetry-keepalive.timer \
    && systemctl --user enable --now ccrc-models.timer \
    && systemctl --user enable --now ccd-usage-sweep.timer \
    && systemctl --user enable --now ccd-tmp-sweep.timer \
    && systemctl --user enable --now ccd-history-sweep.timer \
    && systemctl --user enable --now ccd-scope-sweep.timer \
    && systemctl --user enable --now ccd-limit-watchdog.timer \
    && systemctl --user enable --now ccd-land-probe.timer \
    && systemctl --user enable --now ccd-quiz-weekly.timer \
    && systemctl --user enable --now ccd-testbox-times.timer \
    && systemctl --user enable --now ccd-carry-dedupe.timer \
    && systemctl --user restart ccrc-agent.service \
    && { bash ~/ccrc/deploy/assert-protect-chain.sh || [ $? -eq 2 ]; } \
    && bash ~/ccrc/deploy/verify-service.sh ccrc-agent.service'
  "${SSH[@]}" "$BOX" "$AGENT_CMD"
  # THE SUPERVISOR SWEEP. Every claude-session@ unit is a LONG-LIVED `ccd
  # supervise` — even after the atomic install above, each live supervisor
  # keeps executing the PRE-deploy ccd (the old inode) until restarted, so
  # auto-swap, auto-compact and uuid-sync run yesterday's logic for days, and
  # the agent's `ccd caps` cache (which stats the file on disk) is
  # structurally blind to it. The unit is built for exactly this:
  # KillMode=process keeps the tmux substrate — the sessions themselves —
  # alive across the restart, and `cmd_supervise` re-enters via `cmd_ensure`,
  # which ATTACHES to a live session rather than spawning a second one.
  # try-restart touches only units that are already active (a fresh box with
  # zero sessions is a no-op), and each restarted supervisor is then held to
  # verify-service.sh, per unit, as the agent is (a session also passes stopped on purpose, D-3947) —
  # after the agent chain, so a broken agent fails the deploy before any
  # supervisor is touched.
  # The export is NOT decorative: this is a FRESH ssh session (AGENT_CMD's own
  # export died with its shell), and `systemctl --user` without
  # XDG_RUNTIME_DIR fails "Failed to connect to bus" on any box where
  # pam_systemd doesn't populate it — the same contingency both sibling
  # chains carry the export for. Review finding.
  #
  # THE VERIFY LOOP IS FILTERED TO `--state=active`, AND THAT FILTER IS LOAD-
  # BEARING (final review, finding 6). `ccd/claude-session@.service` gained
  # StartLimitIntervalSec=120/StartLimitBurst=5, which made `failed` a state a
  # session unit can actually reach — before it, every unit ran the 10s default
  # window against RestartUSec=3s, so the limit was unreachable and a
  # crash-looping session looped invisibly for ever. `systemctl list-units`
  # INCLUDES failed units (per its own man page), and `try-restart` is a no-op
  # on one, so the unfiltered loop below handed verify-service.sh a unit that
  # was never restarted and could not be active: reproduced with a stubbed
  # systemctl — `DEPLOY FAILED — claude-session@boom.service did not come up
  # clean after restart`, exit 1, and `set -e` aborting the agent target AFTER
  # ccd, the units, the hooks and the agent are installed but BEFORE the
  # `ccd version` sha check. Every subsequent deploy then failed identically
  # until somebody cleared the unit by hand. A pre-existing failed session is
  # not this deploy's doing and must not fail it — but it must not be silent
  # either, so it is named first, with the remedy, on stderr.
  #
  # PRE-FLIGHT, AND IT IS THE POINT OF THE WHOLE BLOCK. This script copied the
  # unit file and daemon-reloaded a few lines up, in THIS run — so a bad edit is
  # already live and the next line would exercise it against every supervisor on
  # the box. systemd's DEFAULT KillMode is control-group, all 21 sessions are
  # children of ONE tmux server, and that server sits inside whichever
  # claude-session@ unit happened to create it: without KillMode=process the
  # sweep below is a fleet kill, not a restart.
  #
  # Same ordering principle the sweep's own placement already encodes ("after
  # the agent chain, so a broken agent fails the deploy before any supervisor is
  # touched") — one step earlier. `set -e` at the top of this file turns the
  # non-zero exit into an aborted deploy.
  #
  # IT ASKS SYSTEMD, IT DOES NOT GREP THE UNIT FILE (review finding). The first
  # cut of this guard ran `grep -qE "^KillMode=process$"` over
  # ~/.config/systemd/user/claude-session@.service — the BASE unit, which is a
  # PROXY for the effective value and not the value. systemd merges
  # `claude-session@.service.d/*.conf` on top of the base unit, THIS DEPLOY
  # copies such a drop-in (`limits.conf`, twenty lines up), and that drop-in
  # already carries a `[Service]` section: one `KillMode=control-group` line
  # added there passes a base-file grep untouched and still turns the sweep into
  # a fleet kill. `systemctl show` resolves the whole override chain — base,
  # drop-ins, lexical order, last wins — so it answers the question the guard is
  # actually asking. Comparing the full `KillMode=process` line (not `--value`,
  # which is systemd >=230 and needless here) makes an empty answer from a
  # failed call a refusal rather than a pass.
  #
  # EVERY UNIT THE SWEEP WOULD TOUCH, plus an uninstantiated instance of the
  # template. Drop-ins can be per-instance (`claude-session@<id>.service.d/`),
  # so the effective value is a property of each unit, not of the template; and
  # on a fresh box with no active session the loop would otherwise be empty and
  # check nothing at all, which is when a broken unit file is most likely.
  #
  # THE PRE-FLIGHT'S LISTING IS UNFILTERED, and that is the opposite decision
  # from the VERIFY loop's `--state=active` two lines below — deliberately, and
  # for the reason each loop exists. `--state=active` matches the ActiveState
  # `active` EXACTLY: `activating` and `deactivating` are their own values and
  # are absent from that listing. `try-restart` is not filtered that way — it
  # acts on any unit that is not inactive/failed, a unit still starting up
  # included. So a filtered pre-flight left a gap that neither half covered: the
  # loop could not see a unit in that state, and the trailing template probe
  # resolves the TEMPLATE and so cannot see a PER-INSTANCE drop-in on it. One
  # unit in that gap is enough — the tmux server every session on this box is a
  # child of sits in whichever claude-session@ cgroup created it.
  # This loop is a CONFIG gate, not a liveness check, so over-listing is the
  # cheap direction: the worst a `failed` unit (which try-restart skips) can do
  # here is refuse a deploy on a box whose unit config is already wrong, while
  # under-listing costs the fleet. The verify loop cannot be widened the same
  # way — handing verify-service.sh a unit that was never restarted is exactly
  # final review finding 6, above.
  # `claude-session@ccrc-deploy-preflight.service` is a CONFIG probe, not a
  # liveness probe — `systemctl show` reporting `LoadState=loaded` for an id
  # with no unit is exactly the trap the build4 ledger's F8 correction records,
  # and the reason this reads a property value and never infers existence from
  # it. Showing a template instance loads the unit read-only; it starts nothing.
  #
  # The cgroup print is INFORMATIONAL and non-fatal (`2>/dev/null`, and the echo
  # succeeds even when `pgrep` finds nothing): a box with no tmux server yet is
  # an ordinary fresh box, and refusing there would break the first deploy to a
  # new fleet host. What it buys is that the operator reading an abort — or a
  # successful sweep — sees the blast radius instead of inferring it.
  #
  # DOUBLE quotes around the pgrep pattern and no apostrophes in the refusal
  # message: this is a single-quoted assignment and bash has no escape for a
  # single quote inside one, so either would end SWEEP_CMD early and ship the
  # remainder as shell code in the deploy script itself.
  #
  # `pgrep -x`, NOT `pgrep -x -f`, and the difference is the whole line working
  # or silently printing nothing. `-f` matches the FULL COMMAND LINE, which for
  # the tmux server is `tmux start-server`; `-x` demands an exact match. Together
  # they ask for a command line exactly equal to `tmux: server`, which nothing
  # has. `-x` alone matches `comm`, which IS `tmux: server`. Measured both ways
  # on the fleet host 2026-08-18: `-x -f` returns empty, `-x` returns the server.
  # It shipped broken because the print is deliberately non-fatal, so an empty
  # answer looks the same as a fresh box with no server — the one case this
  # was written to tolerate hid the bug for the case it was written to serve.
  #
  # THE KillMode GUARD SURVIVES THE PLACEMENT FIX, and a reader who checks the
  # box will need this. Since D-303 (was D-B8-7) the server normally sits in
  # `ccrc-tmux-server.scope`, not in any `claude-session@` cgroup, so the
  # refusal above reads stale — but `_tmux_new_session` places the server only
  # when `systemd-run` is available and accepts, and its documented degraded
  # mode is a bare create in the caller's cgroup (a missing session is worse
  # than a misplaced one). That fallback is exactly the state this guard is
  # written for, and it is unobservable from here. Do not delete it because a
  # healthy box makes it look unnecessary.
  #
  # A LISTING THAT FAILS REFUSES THE SWEEP (wave 16, R10c(3); D-5143), as `ccrc update`'s sweep refuses (D-3599): the
  # loop below would otherwise see only the template probe, and try-restart would run over units nobody listed.
  #
  # THE BATCHES (D-8122), as `ccrc update`'s `_upd_sweep` restarts them: the units the listing shows running are
  # restarted CCRC_SWEEP_BATCH at a time (default 5), each batch verified before the next, and between batches the
  # sweep waits while /proc/pressure/memory `full avg10` is at or above the CCRC_WAKE_PRESSURE_GATE level (warn 10,
  # critical 50, off none), for at most CCRC_SWEEP_PRESSURE_WAIT_S over the sweep (default 300), then goes on with a
  # warning. The three are read on the box through ccrc's own reader (`~/.local/libexec/ccrc/ccrc-settings.sh`, bash only)
  # and checked by its `_mg_ok`, the check `ccrc settings` and `_upd_sweep_knobs` use; a box without it, or a login shell
  # that is not bash, uses the defaults. A batch is a space-separated string, handed to try-restart through
  # `$(printf ... $chunk)`: a command substitution is split by every POSIX shell and by zsh, where a bare `$chunk` is not. A unit FAILED before the sweep is in no batch and is warned about after the last.
  SWEEP_CMD='export XDG_RUNTIME_DIR=/run/user/$(id -u) \
    && { listing=$(systemctl --user list-units "claude-session@*" --plain --no-legend) \
         || { echo "deploy: FAILED — systemctl --user list-units claude-session@* failed, so the supervisors to be checked could not be listed. REFUSING to sweep." >&2; exit 1; }; } \
    && for u in $(printf "%s\n" "$listing" | awk "{print \$1}") claude-session@ccrc-deploy-preflight.service; do \
         km=$(systemctl --user show -p KillMode "$u" 2>/dev/null); \
         [ "$km" = "KillMode=process" ] \
           || { echo "deploy: FAILED — $u resolves to ${km:-no answer from systemd}, and the sweep needs KillMode=process. systemds default is control-group, and whenever the tmux server placement falls back to a bare create — no systemd-run, no D-Bus, or a scope name not yet collected — every session on this box is a child of ONE tmux server sitting in a claude-session@ cgroup, so try-restart would kill the lot. A drop-in under ~/.config/systemd/user/claude-session@.service.d/ can set this without the base unit changing a byte. REFUSING to sweep." >&2; exit 1; }; \
       done \
    && echo "deploy: the tmux server currently lives in: $(cat /proc/$(pgrep -x "tmux: server")/cgroup 2>/dev/null | tr "\n" " ")" >&2 \
    && batch=5 && waitmax=300 && gate=10 \
    && if [ -n "${BASH_VERSION:-}" ] && [ -r ~/.local/libexec/ccrc/ccrc-settings.sh ] && . ~/.local/libexec/ccrc/ccrc-settings.sh && type _mg_ok >/dev/null 2>&1; then \
         if ! _ccrc_knob CCRC_SWEEP_BATCH 5; then echo "deploy: warning: $KNOB_WHY — restarting 5 at a time" >&2; \
         elif _mg_ok CCRC_SWEEP_BATCH "$KNOB"; then batch=$KNOB; \
         else echo "deploy: warning: CCRC_SWEEP_BATCH must be $(_mg_says CCRC_SWEEP_BATCH) (from $KNOB_FROM) — restarting 5 at a time" >&2; fi; \
         if ! _ccrc_knob CCRC_SWEEP_PRESSURE_WAIT_S 300; then echo "deploy: warning: $KNOB_WHY — waiting at most 300s on memory pressure" >&2; \
         elif _mg_ok CCRC_SWEEP_PRESSURE_WAIT_S "$KNOB"; then waitmax=$KNOB; \
         else echo "deploy: warning: CCRC_SWEEP_PRESSURE_WAIT_S must be $(_mg_says CCRC_SWEEP_PRESSURE_WAIT_S) (from $KNOB_FROM) — waiting at most 300s on memory pressure" >&2; fi; \
         if ! _ccrc_knob CCRC_WAKE_PRESSURE_GATE warn; then echo "deploy: warning: $KNOB_WHY — waiting on the warn level" >&2; \
         elif _mg_ok CCRC_WAKE_PRESSURE_GATE "$KNOB"; then case "$KNOB" in critical) gate=50 ;; off) gate="" ;; esac; \
         else echo "deploy: warning: CCRC_WAKE_PRESSURE_GATE must be $(_mg_says CCRC_WAKE_PRESSURE_GATE) (from $KNOB_FROM) — waiting on the warn level" >&2; fi; \
       fi \
    && set -- $(printf "%s\n" "$listing" | awk "\$3 == \"active\" || \$3 == \"activating\" || \$3 == \"reloading\" {print \$1}") \
    && waited=0 && n=0 \
    && while [ $# -gt 0 ]; do \
         chunk=""; i=0; while [ $# -gt 0 ] && [ $i -lt $batch ]; do chunk="$chunk $1"; shift; i=$((i + 1)); done; \
         if [ $n -gt 0 ] && [ -n "$gate" ] && [ -r /proc/pressure/memory ]; then \
           while awk -v t="$gate" "\$1 == \"full\" { split(\$2, a, \"=\"); f = 1; exit !(a[2] + 0 >= t + 0) } END { if (!f) exit 1 }" /proc/pressure/memory; do \
             if [ $waited -ge $waitmax ]; then echo "deploy: warning: memory pressure (full avg10) is still at or above $gate% after ${waited}s (CCRC_SWEEP_PRESSURE_WAIT_S) — restarting the remaining batches without waiting" >&2; gate=""; break; fi; \
             [ $waited -gt 0 ] || echo "deploy: memory pressure (full avg10) is at or above $gate% — waiting before the next batch, at most ${waitmax}s over the sweep" >&2; \
             sleep 5; waited=$((waited + 5)); \
           done; \
         fi; \
         systemctl --user try-restart $(printf "%s\n" $chunk) \
           || { echo "deploy: FAILED — systemctl --user try-restart failed for the batch:$chunk. The supervisors state is now mixed; read: systemctl --user list-units claude-session@*" >&2; exit 1; }; \
         for u in $(systemctl --user list-units "claude-session@*" --state=active --plain --no-legend | awk "{print \$1}"); do \
           case " $chunk " in *" $u "*) bash ~/ccrc/deploy/verify-service.sh "$u" || exit 1 ;; esac; done; \
         n=$((n + 1)); \
       done \
    && for u in $(systemctl --user list-units "claude-session@*" --state=failed --plain --no-legend | awk "{print \$1}"); do \
         echo "deploy: warning: $u is FAILED — try-restart skipped it and this sweep did not verify it. On the box: systemctl --user reset-failed $u, then ${DN_CCD:-ccd} start the session" >&2; done'
  "${SSH[@]}" "$BOX" "DN_CCD=$DN_CCD; $SWEEP_CMD"
  # The box's own statement of what it now runs, compared to what this run
  # shipped. `ccd version` reads ~/.ccrc/build.json (stamp_build, above);
  # a mismatch means the atomic install or the stamp itself went sideways —
  # fail the deploy, loudly, with both values in view.
  # Capture, THEN test — no pipe (I7, final review): `tee /dev/stderr | grep
  # -qF` races `grep -q`'s early exit on a match against `tee`'s write of the
  # REMAINING lines, and under `set -o pipefail` a `tee` killed by SIGPIPE
  # after `grep` already matched turns a successful deploy into a reported
  # FAILURE. Measured on this exact shape: 0/1500 false failures at 1 output
  # line, climbing with line count. `ccd version` is one line today, so this
  # was latent, not live — but spec §3 plans to grow this surface, and a
  # failing ssh inside `$( )` still aborts the script under `set -e`, which is
  # the behaviour we want.
  ccd_version_out="$("${SSH[@]}" "$BOX" '~/.local/bin/ccd version')"
  printf '%s\n' "$ccd_version_out" >&2
  printf '%s' "$ccd_version_out" | grep -qF "$BUILD_SHA" \
    || { echo "deploy: FAILED — the box's ccd version does not carry the shipped sha $BUILD_SHA" >&2; exit 1; }
  prune_backups || echo "deploy: warning: backup prune failed on $BOX (the deploy itself succeeded)" >&2
else
  # `ship_env` below silently no-ops when deploy/ccrc.env is absent, and the
  # unit's `EnvironmentFile=-%h/.ccrc/ccrc.env` tolerates a missing file too
  # — so nothing stopped a deploy with neither from landing a unit with
  # NOTHING to configure it, and config.ts's `host` then defaults to
  # 127.0.0.1. A reverse proxy in front is configured to forward to one
  # address and forwards there LITERALLY, so when that address is the box's
  # own rather than loopback, a loopback bind takes the PWA dark on every
  # device — and
  # verify-service.sh still passes (the PROCESS is up) — only the health curl
  # at the bottom of this branch would catch it, AFTER the unit is already
  # replaced and restarted. Refuse before touching anything (I2, final
  # review): a config already on the box is fine, an absent one on both ends
  # is not.
  if [ ! -f deploy/ccrc.env ]; then
    "${SSH[@]}" "$BOX" '[ -f ~/.ccrc/ccrc.env ]' \
      || { echo "deploy: FAILED — no deploy/ccrc.env locally and no ~/.ccrc/ccrc.env already on $BOX; refusing to ship a config-less unit" >&2; exit 1; }
  fi
  # The same refusal for the roster, and a sharper one. `loadConfig`
  # (server/src/config.ts) REFUSES TO BOOT without ~/.ccrc/accounts.json — by
  # design, so a fleet never runs against a roster that is not the box's — and
  # ccrc.service is Restart=always with RestartSec=3 and NO StartLimit. A
  # post-restart health check would come too late BY CONSTRUCTION: this branch
  # replaces dist/ and stamps build.json before the curl at the bottom runs,
  # with no rollback, so a late failure leaves the box mutated and crash-looping
  # every three seconds. Refuse first, seed second, and only then prove the
  # roster the box will actually boot with parses — all before the PWA build
  # and every mutation below it.
  [ -f "$ACCOUNTS_JSON" ] || "${SSH[@]}" "$BOX" '[ -f ~/.ccrc/accounts.json ]' \
    || { echo "deploy: FAILED — no roster at $ACCOUNTS_JSON locally and no ~/.ccrc/accounts.json already on $BOX; the server refuses to boot without one" >&2; exit 1; }
  # Same seed-time proof as the agent branch, for the same reason: a bad local
  # roster seeded onto a fresh box is never overwritten again, so it has to be
  # rejected while it is still only a local file (F1, final review).
  [ ! -f "$ACCOUNTS_JSON" ] || check_local_roster
  ship_roster
  BOX_ROSTER="$(mktemp)"
  SERVER_ACCOUNTS_SH="$(mktemp)"
  "${SSH[@]}" "$BOX" 'cat ~/.ccrc/accounts.json' > "$BOX_ROSTER"
  # Generated to a FILE rather than /dev/null. The server never installs an
  # accounts.sh — it reads accounts.json directly — so this projection exists
  # only to be validated and fingerprinted. The fingerprint is the point: it is
  # the same value the agent lane prints for the fleet host, so two deploy runs
  # print two lines an operator can compare, and it is what the running server
  # computes for itself to compare against the agent's over the WS link.
  node deploy/gen-accounts.mjs "$BOX_ROSTER" > "$SERVER_ACCOUNTS_SH" \
    || { echo "deploy: FAILED — the roster at $BOX:~/.ccrc/accounts.json is not one ccrc can use (see above); the server would crash-loop on it" >&2; exit 1; }
  echo "roster fingerprint on $BOX: $(roster_fp "$SERVER_ACCOUNTS_SH")"
  rm -f "$BOX_ROSTER" "$SERVER_ACCOUNTS_SH"
  # The server serves whatever server/dist-pwa holds, and rsync's
  # `--exclude dist` never matched dist-pwa — which is how a green deploy
  # shipped a stale bundle twice. Build the PWA HERE, in this run, and refuse
  # to ship a bundle this run did not produce.
  RUN_START="$(date +%s)"
  # ui FIRST: pwa builds @ccrc/ui from SOURCE (`file:../ui`), and ui's imports
  # resolve from ui/node_modules alone — a fresh clone without it fails the
  # build below (build-release.sh says why at length).
  (cd ui && npm ci --no-audit --no-fund)
  (cd pwa && npm ci && npm run build)
  [ -f server/dist-pwa/index.html ] \
    || { echo "deploy: PWA build produced no server/dist-pwa/index.html" >&2; exit 1; }
  IDX_MTIME="$(stat -c %Y server/dist-pwa/index.html)"
  [ "$IDX_MTIME" -ge "$RUN_START" ] \
    || { echo "deploy: server/dist-pwa/index.html predates this run — refusing to ship a stale bundle" >&2; exit 1; }
  # Back up the served bundle before rsync --delete replaces it. Same rule as
  # the agent path: only an ABSENT source is skippable, a failed cp aborts.
  #
  # coord.db joins the set — it is the one artifact on either box whose loss
  # is not free, and it was the one file no deploy ever backed up. The
  # snapshot is VACUUM INTO via backup-coord.mjs (see its header for why cp
  # of a WAL database is worse than nothing), shipped fresh THIS run — the
  # backup cannot depend on a previous deploy having landed the tool — and
  # guarded the same way as dist-pwa: only a MISSING coord.db is skippable, a
  # failed snapshot aborts before rsync touches anything.
  # The unit file joins the set here too (I2, final review): REMOTE_CMD below
  # `cp`s straight over ~/.config/systemd/user/ccrc.service with no backup
  # ever taken, unlike dist-pwa and coord.db beside it.
  # 0700, and the private store's snapshot beside coord.db's (Overlord W1 private store A): the same script at 0600, guarded the
  # same way (only a MISSING store is skippable), and named by the capture's manifest below.
  "${SSH[@]}" "$BOX" "mkdir -p ~/ccrc-backups/$TS && chmod 700 ~/ccrc-backups/$TS"
  "${SCP[@]}" deploy/backup-coord.mjs "$BOX":ccrc-backups/backup-coord.mjs
  "${SCP[@]}" deploy/coordination-snapshot.mjs "$BOX":ccrc-backups/coordination-snapshot.mjs
  "${SSH[@]}" "$BOX" "{ [ ! -d ~/ccrc/server/dist-pwa ] || cp -a ~/ccrc/server/dist-pwa ~/ccrc-backups/$TS/dist-pwa; } \
    && { [ ! -f ~/.config/systemd/user/ccrc.service ] || cp -a ~/.config/systemd/user/ccrc.service ~/ccrc-backups/$TS/ccrc.service; } \
    && { [ ! -f ~/.ccrc/coord.db ] || node --no-warnings ~/ccrc-backups/backup-coord.mjs ~/.ccrc/coord.db ~/ccrc-backups/$TS/coord.db; } \
    && { [ ! -f ~/.ccrc/operator-model.db ] || node --no-warnings ~/ccrc-backups/backup-coord.mjs ~/.ccrc/operator-model.db ~/ccrc-backups/$TS/operator-model.db; }"
  # The coordination snapshot (delegation broker wave 3, O3) is the LAST member of this set and is taken BEFORE the rsync below:
  # the delegation journal and checkpoint are authority a running server wrote, and the rsync is the first step that can touch
  # a box's tree. The helper (shipped fresh above, like backup-coord.mjs; it imports nothing from this tree) describes the SQLite
  # snapshot just taken, copies both sidecars from one stable view, validates them, and writes its manifest only when every
  # member is durable. A failure here aborts the deploy (`set -e` through ssh) before anything on the box has changed. A torn journal
  # tail (D-4655) is NOT a failure: the helper leaves it out, exits 0 and prints one warning line on its stderr, which ssh passes
  # through to this terminal (no redirect and no `-q` here, on purpose; a test pins both).
  "${SSH[@]}" "$BOX" "node --no-warnings ~/ccrc-backups/coordination-snapshot.mjs capture --dir ~/ccrc-backups/$TS"
  # See the agent path's identical exclude, above, for why: this rsync also
  # ships `deploy/` whole, and without the exclude a stale, retired token left
  # in the checkout would ride along to the box, unhardened.
  # `ccd` joins the SERVER lane's source list here, and it is not symmetry for
  # its own sake: `ccrc doctor` has to answer on this box too — it is how the
  # server reports its own fitness — and the ccrc launcher installed below runs
  # ~/ccrc/ccd/ccrc, which does not exist unless that tree ships. Nothing on
  # the server INSTALLS anything out of it (no ccd, no session hooks; those are
  # the agent lane's); it is the four ccrc files' home, shipped whole so they
  # can never be half a version apart.
  rsync -az --delete -e "${SSH[*]}" --exclude node_modules --exclude dist --exclude '*.env' \
    --exclude 'ccrc-mail.token' \
    server shared deploy ccd "$BOX":ccrc/
  ship_env ccrc.env .ccrc/ccrc.env
  # Same ordering class as the agent lane's: after the roster (`ship_roster`,
  # above), after the rsync that lands the tree it launches, and before the
  # build/restart chain that can abort the deploy. The helper is not named in
  # this comment for the reason the agent lane's twin records.
  install_ccrc_shim
  # The private Node's shim (effortless install wave 5, review 5250 F1): the unit installed below starts
  # %h/.local/libexec/ccrc/ccrc-node, so it lands first, as in the agent lane. `install_atomic` makes no directory and this
  # lane runs no ccd pair installer (the agent lane's maker of it), so the directory is made here.
  "${SSH[@]}" "$BOX" 'mkdir -p ~/.local/libexec/ccrc'
  install_atomic ccd/ccrc-node .local/libexec/ccrc/ccrc-node 755
  # The server lane's one unit file, through the SAME `_unit_atomic` the agent
  # lane defines — see that block's header for why a plain `cp` over a live unit
  # is a correctness bug rather than a tidiness one. The stakes are smaller here
  # (one unit, no sessions on this box), the mechanism is identical, and the two
  # spellings of the helper are held byte-equal by `deploy-verify.test.ts` so
  # this copy cannot drift into being a second, weaker idea.
  REMOTE_BUILD_CMD='_unit_atomic() { cp -- "$1" "$2.incoming.$$" || return 1; chmod 644 "$2.incoming.$$" || return 1; mv -f -- "$2.incoming.$$" "$2" || return 1; rm -f -- "$2.incoming."*; }
cd ~/ccrc/server && npm ci && npm run build \
    && mkdir -p ~/.config/systemd/user \
    && _unit_atomic ~/ccrc/deploy/ccrc.service ~/.config/systemd/user/ccrc.service'
  "${SSH[@]}" "$BOX" "$REMOTE_BUILD_CMD"
  # STAMP HERE — after the build that can fail, before the restart that makes
  # it live (I1, final review; see the agent chain's identical comment above
  # for the full failure mode). Stamping before a remote `npm ci && npm run
  # build` that can fail let build.json claim a sha the box's dist/ was never
  # rebuilt to run — /health then lies the moment Restart=always next cycles
  # ccrc.service onto the untouched dist/, the exact measurement-forgery
  # class stamp_build's own header bans by name. Do not "simplify" this back
  # to before REMOTE_BUILD_CMD: the split exists so only a successful build
  # reaches this line. `set -euo pipefail` plus the ssh above means this line
  # is never reached if the build failed.
  stamp_build
  # verify-service.sh here closes the same crash-loop gap it closes on the
  # agent path above (see that chain's comment) — a restart that "succeeds"
  # the moment systemd forks, then dies every RestartSec. The curl AFTER it
  # is not redundant: verify-service.sh proves the process survived the
  # window, the curl proves Fastify is actually listening — different
  # questions, both cheap here because (unlike the agent) this unit has an
  # HTTP route to ask. agent/test/deploy-verify.test.ts pins both the
  # ordering (restart -> verify -> curl) and that neither call is dropped.
  REMOTE_CMD='export XDG_RUNTIME_DIR=/run/user/$(id -u) \
    && systemctl --user daemon-reload && systemctl --user enable --now ccrc.service \
    && systemctl --user restart ccrc.service \
    && bash ~/ccrc/deploy/verify-service.sh ccrc.service \
    && curl -fsS '"$BOX_HEALTH_URL"
  "${SSH[@]}" "$BOX" "$REMOTE_CMD"
  # /health's build stamp must equal what this run shipped. The curl inside
  # REMOTE_CMD proved "something answers"; this proves it answers AS the
  # build we deployed — the assertion the 2026-08-10 stale-binary afternoon
  # was missing. -f on a fresh curl: a dead server here is also a failure.
  # Capture, THEN test — same shape as the agent branch's ccd-version
  # assertion above, for the same reason (I7, final review): a bare `curl |
  # grep -qF` pipe can report failure after a successful deploy if `grep -q`
  # exits on an early match while `curl` is still writing. `set -e` still
  # aborts on a failing curl inside `$( )`.
  health_out="$(curl -fsS "$HEALTH_URL")"
  printf '%s\n' "$health_out" >&2
  printf '%s' "$health_out" | grep -qF "\"sha\":\"$BUILD_SHA\"" \
    || { echo "deploy: FAILED — /health does not report the shipped sha $BUILD_SHA" >&2; exit 1; }
  prune_backups || echo "deploy: warning: backup prune failed on $BOX (the deploy itself succeeded)" >&2
fi
