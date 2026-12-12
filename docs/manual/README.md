<div align="center">

# The Overlord manual

**The ultimate tool for an agentic solo developer.**
Self-hosted remote control for a fleet of Claude Code sessions.
Run it on your own box. Drive twenty agents from your phone.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](#license)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.16-339933.svg?logo=node.js&logoColor=white)](#requirements)
[![Self-hosted](https://img.shields.io/badge/self--hosted-one%20box-8b5cf6.svg)](#quickstart)
[![No telemetry](https://img.shields.io/badge/telemetry-none-64748b.svg)](#privacy)
[![PWA](https://img.shields.io/badge/PWA-installable-f59e0b.svg)](#quickstart)

</div>

> Claude Code runs in a terminal, on a box, in a tmux pane. That is fine for one session.
> It stops being fine at twenty — when you are away from the desk, when a session is
> blocked on a question you could answer in four seconds, and when the account it runs on
> hits its limit and the work has to move somewhere else.
>
> **Overlord is the console for that.** One installable web app, served by your own machine,
> that sees every session, answers their questions, and moves a running conversation
> between accounts without losing it.

Overlord was called ccrc until 2026-12. Its commands are `overlord`, `ovd` and `overlord-api`.
The old names keep working: `ccrc`, `ccd` and `ccrc-api` run wherever they are installed, and
where `overlord`, `ovd` or `overlord-api` is placed beside one, the two names run the same
installed file. So this README keeps the old name where a box older than the new names may run
the command (an update, a rollback or a rollout, or asking a box its version), and where it names
what the system itself runs, or what a session runs because its skill says so.

## Why

The official claude.ai app cannot follow a session across an account swap. Overlord can — and
that is the feature the whole design is bent around.

When a session's account runs out, Overlord relocates the **conversation itself**. The
transcript is found **by uuid**, globally unique, across every project directory under the
source account, rather than by one guessed path. A swap that finds nothing to carry
**refuses** rather than completing and quietly losing your history. The PWA also finds
history that an older, buggier swap stranded on another account — and the chat that had to
look elsewhere says so, under a banner naming where it came from.

Everything else in Overlord exists to serve one loop:

```
spec  →  plan  →  waves of subagents  →  per-PR review lenses  →  whole-branch pass
```

## What you get

| | |
|---|---|
| **Follow a session across accounts** | The swap carries the conversation, located by uuid, and refuses rather than losing it. |
| **The Overlord** | One session you designate to run the fleet for you, in its own place, the Throne Room: a chat recorded before it is delivered, a ladder of how far it acts alone (Chat today) with Pause one tap away, and your programmes ranked by priority. |
| **Programmes and Waiting on you** | Each programme's goals, plan and runs on one page, and everything any programme needs from you on one list: answer, paste a secret behind a step-up (the console's *Confirm it's you*: your passkey, or the passphrase on a box with none, asked again on the same signed-in session before a sensitive act, and good for five minutes), see the calls coordinators made in your name and overturn one. |
| **Multi-wave programs** | Open a run, dispatch a wave, and the server tracks it — not a human holding state in their head. |
| **Review runs and a stall watch** | A finished wave is read by a separate reviewer session at one measured tip, and the coordinator rules on its report. A silent worker is asked, then its coordinator told, then you — each rung recorded before it is sent, and nothing sent until you arm it. |
| **Claims are re-measured, never believed** | A worker reporting "wave done" is checked against the workspace branch tip and `.prhistory`, from the git refs on disk. |
| **Mail between sessions** | Delivered only into an idle turn boundary, so a nudge never lands mid-thought. The body lives in a durable store; what arrives is one line. |
| **Sessions that stay out of each other's way** | A session claims the paths it is about to edit, all or nothing, and a conflict names the holder to mail. A dispatched worker is denied `gh pr merge` — the coordinator lands work — and deviation numbers are issued by the server, never guessed. |
| **Hook-first session state** | Each session reports its own state through a Claude Code hook; scraping the tmux pane is the ranked fallback, not the source. |
| **A code graph for every tree** | graphify keeps an AST-derived knowledge graph fresh per git tree on the fleet host, and an Overlord session that searches a freshly graphed tree before querying it is turned back, at most three times (`touch ~/.ccrc/graph-gate-off` lifts the gate). |
| **Answer from the lock screen** | A session asks a question; your phone gets a push and you answer it from the notification, without opening a terminal. A worker's question goes to its coordinator first, and reaches you when the coordinator passes on it or three minutes go by. |
| **A terminal, a transcript and a PR in the browser** | The transcript streams as it is written, agent mail rendered as cards; a terminal drawer attaches to the real tmux pane; type, interrupt or attach a screenshot from the phone, and open a PR or a draft — there is no merge button, by design. |
| **Every project's docs, rendered** | Specs, plans and notes from each project's default branch, Mermaid figures drawn, any branch one `?ref=` away, and a session's own documents in a drawer beside it. |
| **Flows and Kit** | Draw the method a programme follows as a flow and publish it as a version (recorded in shadow for now), and choose the plugins each kind of session launches with, with a drift report of every live session against its kit. |
| **New behaviour starts in shadow** | A lane that would act on the fleet by itself first records what it would do, until you set it live from Settings. |
| **Two skins, twelve palettes** | Refined or Instrument, picked for the device or by you, and a palette that follows the system or one you choose. |
| **Workspace holds** | A program declares a claim on a worktree. No timeout, no expiry — the reason string *is* the display, and the verbs that delete, rename or reclaim the workspace refuse or defer while it stands. |
| **Two-phase workspace destruction** | Nothing irreversible happens on one tap, and every precondition is re-proved at the moment it matters. |
| **Branch names the model already wrote** | The branch takes the name from the work, instead of asking you to invent one. |
| **Accounts are runtime data** | A roster in `~/.ccrc/accounts.json`, edited by `overlord account` — Claude subscriptions, an OpenRouter key, any Anthropic-compatible endpoint, or a ChatGPT/Codex lane Overlord runs end to end. A lane `overlord account` connects starts switched off; usage and placement are projected *before* you tap, not discovered after. |
| **One memory store per project** | Claude Code keeps durable memory per account; `overlord memory --apply` converges every home's copy into one store per project, so a swap stops leaving what a session learned behind. |
| **Model class and effort per session** | Pick them from the phone; ccd applies them at the next idle turn boundary, and placement routes by class. Nothing escalates a session above Opus on its own — the class above it, `fable`, is only ever a human's choice. |
| **Account pools** | Tag projects and accounts into pools; placement, swaps and rescues stay inside one, and a blocked session with no room left in its pool strands, loudly, instead of crossing. |
| **An optional session gate** | Passkeys or a passphrase, off by default, and it fails shut on every ambiguity rather than open. `overlord expose` arms it. |
| **One whitelisted socket** | Split across two boxes, the server never SSHes the fleet host. It drives it through a closed set of whitelisted operations, and nothing else. |
| **Signed releases, updates that undo themselves** | Every merge to `main` that changes what ships becomes a provenance-attested `dev` release (a merge that changes only `docs/` or the root's Markdown starts no release run, and one whose build comes out identical, a tests-only merge for one, cuts none), and `stable` is a promotion behind a full-suite gate. A box moves with one verb or one tap in Settings, behind a health gate that restores the previous build when it fails. |
| **Public in one verb** | `overlord expose` writes the Caddy config for a DuckDNS name, your own domain or a bare IP, arms the session gate, and prints the root steps instead of running them. |
| **A doctor that names the fix** | `overlord doctor` prints one verdict per check, with a remedy under every WARN and FAIL, and `overlord install` ends with it: exit 0 when it passes, 3 when it FAILs. |

## Quickstart

One box, no TLS, no exposure — the default install:

```bash
git clone https://github.com/Synapsium-Labs/overlord.git && cd overlord
bash install.sh
```

That builds the server, the PWA (installing `ui/`, the design system the PWA is built from, first)
and the agent, then hands off to `ccrc install`, which
seeds `~/.ccrc` (the roster, `ccrc.env`, a node id), places the tree under
`~/ccrc-versions/` with `~/ccrc` a symlink to it, puts `ccrc` and `ccd` in
`~/.local/bin`, installs and starts the systemd user units and timers (on macOS, one
LaunchAgent) — one timer, the telemetry keepalive, spends a little account usage on
purpose ([Privacy](#privacy)) —
registers the session hook and Overlord's skills in every account home the roster names,
and ends by running `ccrc doctor`: the install exits 0 when it passes and 3 when it FAILs (every
step ran, so the box is installed and the FAIL lines are its health). A step that failed exits 1. The server comes up
on `127.0.0.1:7788`. Keep the checkout out of `~/ccrc`: that is where the installed tree's
link goes, and a real directory there is moved aside and removed after a green install.

A checkout of a `main` head that no release names (a merge that changed nothing that ships)
installs with no `version` in its stamp, so it raises no update floor, and a later bare
`ccrc update` may move it to an older stable release. For a versioned build, check out a release
tag before `bash install.sh` (`git checkout vX.Y.Z`), or install with `--release`.

Then:

```bash
overlord doctor      # one PASS/WARN/FAIL/SKIP line per check, a remedy under each WARN and FAIL; --fix cures what it can
overlord status      # what is running, where
```

Open `http://127.0.0.1:7788/` in a browser on that box — loopback counts as a secure
context, so the app installs there. A phone needs the box reachable over HTTPS first
(below), and lock-screen notifications need a VAPID key pair (`CCRC_VAPID_PUBLIC`,
`CCRC_VAPID_PRIVATE` in `~/.ccrc/ccrc.env`) that the default install does not create —
see [Attention, notifications and answering](#attention-notifications-and-answering). From another
machine before exposing the box, tunnel instead — `ssh -L 7788:127.0.0.1:7788 <box>`, then open
`http://127.0.0.1:7788/` locally; the box stays on loopback.

Sessions run on git checkouts under `~/projects/<name>` — `ccd` uses that path, and `~/worktrees`
for workspaces, with no override, and the app lists the directories under `~/projects` — so clone
the repositories you want to drive there, or make `~/projects` a symlink to where they live; the
install does not create it. In the app, the floating **+** starts a session
([Using the console](#using-the-console)).

> **Reaching it from your phone.** Overlord binds loopback and speaks plain HTTP on purpose —
> a PWA needs a *secure context* to install, so something in front has to terminate TLS.
> Bring your own reverse proxy, or let Overlord configure one:
>
> ```bash
> overlord expose duckdns   # a dynamic-DNS name + Caddy + an automatic certificate
> overlord expose byo       # your own domain: DNS stays yours, ccrc writes the Caddyfile for it
> overlord expose ip        # no name at all: the box's bare IPv4 + a locally-trusted certificate
> overlord expose status    # what is configured right now
> ```
>
> Exposing the box to the internet without arming the session gate is the one mistake
> worth being loud about. `overlord expose` arms it for you, so set the passphrase first
> (`overlord passwd`): an armed gate with none refuses every request, yours included. See
> [The session gate](#the-session-gate-ccrc_auth-off-by-default).

<details>
<summary><b>Installing from a release artifact instead of a checkout</b></summary>

Release mode skips the clone and the build of Overlord itself — the dists ship prebuilt — and, on a
box with no install yet, the box's own Node: `install.sh` places the private Node the release pins in
`~/.ccrc/node` (an installed box keeps the Node it runs). The runtime is not skipped: the staged
`ccrc install` it hands off to runs `npm ci --omit=dev` for the server's runtime dependencies (and
the agent's on a fleet box), and on every role but `server` builds the graph engine's venv from PyPI.
So the box needs network access to the npm registry and PyPI, and the tools in "Requirements" below,
most of which `install.sh` installs (on Linux its packages and linger go behind one administrator
grant; on macOS only Homebrew's own installer needs one). It surveys the box, prints a
plan and asks once ("Install from a release", below). It then fetches `SHA256SUMS` first, then this
platform's tarball, and verifies it against the digest on the tarball's own `SHA256SUMS` line
(`sha256sum`; `shasum -a 256` on macOS; never `-c`, which would open every path the file names,
D-8390) **before extracting a single file** — that checksum, from the same origin as the tarball,
is the whole of the first install's verification; every `ccrc update` after it also verifies the
provenance attestation ("Releases"):

```bash
curl -fsSLO https://raw.githubusercontent.com/Synapsium-Labs/overlord/main/install.sh
bash install.sh --release              # the newest stable release
bash install.sh --release vX.Y.Z       # one tag — a dev prerelease needs its tag
```

Anything after `--release [vX.Y.Z]` passes through to `ccrc install`, which is how `--role`
rides:

```bash
bash install.sh --release [vX.Y.Z] --role fleet
```

**Which release you get.** Every merge to `main` that changes what ships publishes a release, born a
prerelease — the `dev` channel. A merge that changes only `docs/` or the root's Markdown starts no
release run; any other merge builds, and it releases unless its tarball matches the newest published
release it contains. A merge that publishes none is in the next release. `stable` moves only by promotion, so it can trail `dev` by many
releases. A bare `--release` installs the newest **stable** release (`latest/download`
never serves a prerelease); name a tag to take any published build, a `dev` one included.
The repository's Releases page, or `gh release list -R Synapsium-Labs/overlord`, lists both
channels. This README describes `main`, so a stable install can predate parts of it —
`ccrc version` names what a box runs. To build an artifact yourself:
`bash deploy/build-release.sh --untagged --out release-out`.

Piping the script into a shell works too, as release mode: `curl -fsSL … | bash -s -- [--yes] [--role <role>]`.
Read from stdin, `BASH_SOURCE` is unset, so there is no checkout beside the script and it takes release
mode. It asks its one question on the terminal (`/dev/tty`); with no terminal and no `--yes` it exits 2,
having changed nothing.

</details>

## Requirements

- **Node ≥ 22.16.0** — not negotiable, and not a style choice: the coordination database
  is `node:sqlite` (flagged below 22.13), and ccrc history needs its FTS5 (absent below 22.16).
  All three packages declare the same floor and a test pins it.
- **git**, **tmux**, **bash**, **curl**, **rsync**, **diff** — `overlord install` refuses by
  name without `rsync` (it places the tree) or `diff` (every skill installer compares
  with it). **`openssl`** only mints the agent token by hand (`openssl rand -hex 32`).
- **`gh`** (the GitHub CLI, authenticated with `repo` scope: `gh auth login --scopes repo`)
  — PR state, opening a PR and the merges your sessions make go through it. Doctor's `gh`
  check FAILs without it, so the install then exits 3; a `gh` that is not signed in, or whose
  token lacks `repo`, is only a `gh_auth` WARN, and the install exits 0.
- **`jq`**, **`python3`**, **`flock`** — `jq` reads the box's small JSON files and is what
  the session hook parses its events with; `python3` is what `~/.local/bin/ccd` itself
  starts under — a standard-library launcher in front of the Bash body, which
  `overlord install` will not place without a `python3` that runs in isolated mode (`-IS`)
  (D-3696) — and, on every role but `server`, the venv for the pinned graph engine
  (`python3 -m venv`; Debian/Ubuntu: `python3-venv`); `flock` is registry locking.
- **Claude Code at `~/.local/bin/claude`**, installed and authenticated for at least one
  account. The seeded roster's one account is the upstream `claude`, and that path is
  literally what `ccd` execs: the native installer puts the binary there; installed
  anywhere else, symlink it. Doctor's `wrappers` check FAILs until it exists.
- **A git identity** — `git config --global user.email` (or `user.useConfigOnly=true` with
  an identity per repository): sessions commit in their workspaces, and doctor's
  `git_email` check FAILs without one.
- **`~/.local/bin` on your `PATH`** — `ccrc`, `ccd` and every remedy doctor prints live
  there (a WARN, not a FAIL).
- **Room on `$HOME`'s filesystem** — doctor FAILs under 2 GiB free and WARNs under 10 GiB:
  each workspace is a full checkout of its project (a git worktree, plus whatever its build
  leaves), and each update keeps the build it replaced.
- **Linux or macOS.** The session layer is tmux plus the box's service manager — systemd
  on Linux, launchd on macOS.

**On Linux**, additionally:

- **systemd user units**, with lingering enabled — without it your sessions die with your
  last login. `overlord install` runs `loginctl enable-linger` itself and, where that needs a
  privilege it lacks, prints the `sudo` command and carries on.
- **Node on the user manager's `PATH`, not only your shell's.** `ccrc.service` and
  `ccrc-agent.service` start `/usr/bin/env node` in the systemd user manager's
  environment: a distro or NodeSource package (`/usr/bin`, `/usr/local/bin`) is found; a
  Node installed only through nvm is not, until its `bin` directory is on the manager's
  `PATH` (an `~/.config/environment.d/*.conf` fragment).
  `systemctl --user show-environment` shows what the units see; an install whose service
  cannot find `node` fails at the step that waits for it to stay up.
- **A C/C++ build toolchain and the npm registry.** An install that places a new tree,
  and so every update, runs `npm ci --omit=dev` on the box — release mode included — and
  `node-pty` ships no Linux prebuilt binary, so it compiles there through `node-gyp`
  (`make`, a C++ compiler, `python3`; Debian/Ubuntu: `sudo apt install build-essential`).
  A box that cannot reach the registry, or has no compiler, fails the install at that
  step; PyPI is needed too, for the graph engine. macOS uses node-pty's prebuilt binaries.

**On macOS**, additionally:

```bash
xcode-select --install          # a real python3 — /usr/bin/python3 is only a stub until these are installed
brew install bash tmux flock gh jq coreutils
```

- **The Xcode Command Line Tools** (Homebrew's own prerequisite): `overlord install` refuses
  without a `python3` that runs — `ccd`'s launcher is Python, and the `~/ccrc` flip is one
  `os.replace`.
- **bash ≥ 4.4.** Not optional and not a preference: `ccd` uses associative arrays,
  `[[ -v arr[k] ]]`, `mapfile`, `BASHPID` — and empty-array `"${a[@]}"` expansions under
  `set -u`, which bash treated as fatal until 4.4 — and macOS ships **3.2.57** as `/bin/bash`
  for licensing reasons. Make sure Homebrew's `bin` comes before `/bin` on your `PATH`.
  In checkout mode `install.sh` refuses by version before it builds anything; in `--release`
  mode it installs Homebrew's bash for you.
- **tmux** and **flock**, neither of which macOS ships. Homebrew's `flock` formula is the
  portable implementation and takes the flags ccd passes.
- **GNU coreutils** (`gtimeout`). macOS ships no `timeout`, and the session hook and the status
  line bound their one `tmux` call with `timeout` or `gtimeout`: with neither on `PATH` the hook
  does nothing at all — no session state, no turn marker, no search-gate or worker-merge deny —
  and the per-session usage sidecar is never written, with no error anywhere; the board falls back
  to reading the pane. Doctor's `timeout` check FAILs on exactly this.
- **Only if you BUILD a release** (`deploy/build-release.sh`, a maintainer's job — not
  something a box needs to install or update): `brew install gnu-tar`. The artifact is made
  reproducible with `--sort/--mtime/--owner/--group`, BSD tar has none of them, and the
  script refuses rather than emitting a tarball whose digest depends on who built it.

Two things a macOS box does **not** get, both stated by `overlord doctor` rather than left to
be discovered:

- **No linger.** A LaunchAgent runs in your login session: the server and every session
  stop at logout and start again at login. The only thing on macOS that survives a logout
  is a root-owned LaunchDaemon, which would run your fleet as a different user with a
  different keychain — a posture `overlord install` will not choose for you. For an always-on
  box, stay logged in and turn off sleep.
- **No memory ceiling.** The per-session and fleet-wide caps are cgroup limits
  (`MemoryHigh`/`MemoryMax` on the session unit, per-pane `MemoryHigh`/`MemoryMax`, and the
  aggregate `MemoryMax` on `app-claude\x2dsession.slice`), and launchd has no equivalent of
  any kind. `ccd-cap-scopes` is not installed there either — it caps cgroup scopes, and
  there are none.

**The launchd class of the jobs.** The server's (or agent's) job and every session's job carry
`ProcessType`, `Background` by default — launchd's lowest CPU and I/O class. On a box busy with
other work a Background job is starved, not merely slowed: the server can take minutes to reach
`listen`, every `ccrc update` health gate then fails and restores, and the sessions run behind
everything else. The first word of `~/.ccrc/launchd-class` — `Standard`, `Adaptive` or
`Interactive` — changes the class (an operator-owned file, like `~/.ccrc/remote-control`; nothing
writes it). It is read when `overlord install` (and so every `ccrc update`) writes the server's (or agent's) job;
session jobs still carry `Background` until their writers adopt the same helper. launchd keeps a loaded job's old
definition until that job is reloaded, so a running session takes the new class when its job is
next loaded. An unknown word reads as `Background`; `overlord install` names it on stderr, while
session callers discard stderr, so check the file itself when a session's class surprises you.

`overlord doctor` checks all of this and tells you which one is missing, rather than failing
somewhere further in.

A macOS box also gets none of the **periodic jobs**. `overlord install` places one LaunchAgent —
`app.ccrc.ccrc` (`app.ccrc.ccrc-agent` on a fleet box), its plist under
`~/Library/LaunchAgents` and its log at `~/.ccrc/logs/<label>.log`, which
`overlord logs [-f] [-n N]` tails — plus one per session, and none of the Linux timers: no graph
sweep, temp-dir reaper, account-health probe, telemetry keepalive, model refresh, usage
sweep, Codex usage poller, update watchdog or control-plane pullers (`overlord expose duckdns` does place its own refresh job
there, `app.ccrc.ccrc-ddns`). A macOS node is not
centrally managed either: `ccrc update` follows `stable` there, and the console offers it
no move.

## How it works

The default install is **one box**. The server is a single Fastify process that serves the
PWA, reads the fleet's flat files directly, and shells out to `ccd` and `tmux`.

```mermaid
flowchart TB
    B["Browser / installed PWA"]

    subgraph BOX["one box — the default install"]
      P["TLS-terminating reverse proxy<br/>optional; 'overlord expose' configures Caddy"]
      S["ccrc-server — Fastify, systemd user unit<br/>binds 127.0.0.1:7788, plain HTTP"]
      D[("~/.ccrc/coord.db — node:sqlite, WAL<br/>~/.ccrc/state-cache.json")]
      C["ccd + tmux"]
      U["claude-session@ID.service<br/>ExecStart: ccd supervise ID"]
      T["tmux session cc-ID<br/>Claude Code process"]
      R[("~/.cc-sessions · ~/.cc-limits<br/>.prhistory · ~/.cc-clips")]
    end

    B -->|"HTTPS"| P
    P -->|"HTTP to 127.0.0.1:7788"| S
    B -.->|"plain HTTP on a loopback/dev box"| S
    S -->|"serves the PWA bundle at / ; /api/* ; /ws/fleet, /ws/session, /ws/pty"| B
    S -->|"child_process execFile — local fleet mode"| C
    S -->|"node:fs reads"| R
    S ---|"local disk"| D
    C -->|"systemctl --user"| U
    U -->|"supervises"| T
    T -->|"session-hook.sh writes hookstate.json"| R
```

Sessions are not children of the server. Each one is its own systemd user unit (a
LaunchAgent on macOS) running `ccd supervise`, which owns a tmux session — so the server
can restart, or be replaced mid-deploy, without touching a running turn.

<details>
<summary><b>The optional two-box split</b></summary>

Set `CCRC_FLEET=remote` and the same seams are backed by a WebSocket to an agent on the
fleet host instead of local `execFile`. The server never SSHes that box.

```mermaid
flowchart LR
    B["Browser / installed PWA"]

    subgraph SH["server host — CCRC_FLEET=remote"]
      S["ccrc-server<br/>127.0.0.1:7788"]
      D[("~/.ccrc/coord.db<br/>~/.ccrc/state-cache.json")]
    end

    subgraph FH["fleet host"]
      A["ccrc-agent<br/>listens on 7789 — CCRC_AGENT_HOST, a private address"]
      C["ccd · tmux · claude-session@ID units"]
      R[("~/.cc-sessions · ~/.cc-limits<br/>.prhistory · ~/.cc-clips")]
    end

    B -->|"HTTPS via a TLS-terminating proxy"| S
    S ---|"local disk"| D
    S -->|"ONE WebSocket — bearer token in the first frame"| A
    A -->|"exec: only tmux and ccd, by argv prefix"| C
    A -->|"reads whitelisted paths; writes ~/.cc-clips only"| R
    C -->|"writes"| R
```

The agent's exec surface is a closed two-name set — `tmux` and `ccd` — matched on the bare
command name and an argv **prefix**. There is no shell, and no way to add a third name from
the server side. The one spawn outside it is the `update` op, which runs
`ccrc update --to <tag> --detach` or its `rollback` twin — two fixed argv templates, the
release tag their only variable. The agent refuses to bind `0.0.0.0` or `::`; `CCRC_AGENT_HOST`
(default `127.0.0.1`) must name the private address the server reaches it on.

</details>

### The pieces

| Path | What it is |
|---|---|
| `server/` | Fastify (TS ESM), one systemd user unit. Owns `~/.ccrc/coord.db` — programs and runs, mail, claims and asks, the deviation ledger, a mirror of ccd's lifecycle journal, central pool edges and the update control plane — via `node:sqlite` with WAL and migrations that refuse to start rather than open empty. |
| `pwa/` | React + Vite installable PWA. Builds into `server/dist-pwa`, which the server serves at `/`. |
| `ui/` | `@overlord/ui`, the design system the PWA is built from: its primitives, components, icons, the characters, the two skins and the generated palettes, with a Storybook. The PWA reads it as source, so it ships inside the PWA's build. |
| `agent/` | A small whitelisted exec/file/tail/pty surface over a bearer-token WebSocket. Needed only for the two-box split; local mode never touches it. |
| `ccd/` | The bash layer: `ccd` (the fleet host's sessions), `ccrc` (install, update, doctor and every box's other lifecycle verbs), the Claude Code hook that reports each session's state and its installer, the five skills (coordinator, worker, reviewer, history and linear) and the Overlord's own skill, and the helpers the timers run. |
| `shared/` | The wire vocabulary — server↔agent and server↔PWA types — imported by the server, the agent and the PWA alike. |
| `deploy/` | systemd units and env templates, the release builders (`build-release.sh`, `release-main.sh`, `release-stable.sh`), the provenance verifier with its vendored Sigstore root, the read-only program instruments (`measure-*.py`), and `deploy.sh`, the fallback that pushes a working tree onto an already-installed box. |
| `install.sh` | The bootstrap: build a checkout, or survey the box, fetch and verify a release and prepare the box (packages, private Node, Claude Code, `PATH`), then hand off to `ccrc install`. |

ccd's flat files stay the fleet's own authority for sessions, workspaces and PRs: the
database re-measures them and holds what coordination adds *on top*, never replacing them.
It is not a cache, though — nothing rebuilds its mail, claims, asks, central pool edges or
update intents on its own — so every `ccrc update` (and `overlord backup`, on demand)
snapshots it into `~/ccrc-backups/<ts>/` first. Without a snapshot, the lifecycle mirror
re-measures itself from ccd's journal and a program's history can be reconstructed by hand
from its markdown ledger, the registry and `.prhistory`; the rest is gone.

## Privacy

Overlord has no telemetry and no analytics, and nothing in it reports to its authors: your
sessions, your fleet and your transcripts are not sent anywhere Overlord chose. Transcripts are
read on the box that holds them and served only to your own browser — in the two-box split,
through your own server. What does leave the box, all of it on your behalf:

- **GitHub.** A `server` or `both` box lists this repository's releases every 30 minutes,
  unauthenticated, for the update screen — `CCRC_RELEASE_API_URL` points it at a mirror
  ("Releases"). `install.sh --release`, `ccrc update`, `ccrc rollback` and `ccrc rollout`
  download release assets from the same repository (`CCRC_RELEASE_BASE_URL` points them
  elsewhere), and `gh`, with your own token, reads PR state and opens the PRs you ask for.
- **Package registries, at install and update** — npm (`npm ci --omit=dev`) and, on every
  role but `server`, PyPI for the pinned graph engine.
- **Your model providers, as each of your accounts.** The Claude Code sessions themselves
  talk to Anthropic — or, on an OpenRouter, Anthropic-compatible or ChatGPT/Codex lane you
  connected, to that provider. And on Linux, on every role but `server`, two timers:
  `ccd-account-health` asks Anthropic's OAuth usage endpoint every 15 minutes whether each
  `telemetry: "anthropic"` account's setup token still authenticates — the token file its
  `exec.secretsFile` declares or, for an `upstream` account that declares none, the legacy
  `~/.cc-secrets/<id>-oauth.env`; an account with no readable token file is refused before
  anything is sent, and a `login`, API-key, `external` or Codex lane is never a subject. It spends
  no tokens (`touch ~/.ccrc/account-health-paused` stops it). And `ccd-telemetry-keepalive` takes one
  minimal turn (the cheapest model, a one-line prompt) on a measured account whose usage
  reading is more than 30 minutes old and that no session is sitting on, so that its limits
  stay known. That turn is paid from the account's own window, and the "telemetry" in the
  name is the account's own usage reading, not a report to anyone
  (`touch ~/.ccrc/keepalive-paused` stops it). The seeded `claude` account is a measured one.
  A ChatGPT/Codex lane adds a third, `ccrc-codex-usage@<id>.timer`: every 15 minutes it sends
  the Codex backend one minimal request ("reply ok", to the lane's haiku-class model) with that
  lane's own token, to read the usage headers on the answer. And `ccrc-models.timer` (or a hand `overlord models refresh`)
  sends the Codex backend, through the lane's own shim and LiteLLM tier and on the lane's own sign-in, one fixed
  request for each class it would move to a new model, and again on each run while that request is refused: a user
  turn that reads "Reply with the single word OK." (at most 512 tokens, streamed, at the lowest effort level the model
  lists), with no session data (see "Turning the step off" in
  [Model classes per lane](#model-classes-per-lane-overlord-models) for where to set `CCRC_MODELS_ADVANCE_BUDGET_S=0` (a `~/.ccrc/ccrc.env` line)).
- **Only if you set them up** — DuckDNS and an ACME CA, as `overlord expose` uses them (DuckDNS
  for its `duckdns` arm, the CA for `duckdns` and `byo`, neither for `ip`); your browser's
  push service once VAPID keys are set (each notification is encrypted to the
  subscription's own keys); the model catalogue of any lane you gave a model registry
  (`ccrc-models.timer`, hourly); the Hetzner Cloud API for the degraded-mode reboot
  (`CCRC_HETZNER_TOKEN`); Linear's API, with a key you added in Settings › Integrations, for each
  Linear call a session asks the server for and for the plans and tickets it keeps there ("Linear
  plans and automatic tickets"); a remote MCP service you signed the console in to from Kit, for
  the sign-in and its list of tools; and the decision model's host once you set one in Settings ›
  The Overlord, for the rows you switch on.

---

The rest of this README is the reference, ordered for an outside reader: install and
expose first, operating the fleet in the middle, and — below a second fold — the
internals, written for someone changing the code: how each mechanism actually works,
what the guarantees are, and where they stop.

## Install (single box)

From a **release artifact** — Overlord itself is not built on the box (its runtime dependencies are
still fetched and, on Linux, `node-pty` compiled — below); the clone is only a way of having
`install.sh`:

```bash
git clone https://github.com/Synapsium-Labs/overlord.git && cd overlord && bash install.sh --release
```

or from the **checkout** — builds the server, the PWA and the agent here, then installs
the same way:

```bash
git clone https://github.com/Synapsium-Labs/overlord.git && cd overlord
bash install.sh
```

Keep the checkout out of `~/ccrc` — that name is the installed tree's link ("Quickstart", above).
Check out a release tag first if the box should carry a version and an update floor ("Quickstart", above).

The owner in that URL is `CCRC_RELEASE_OWNER`'s value — defined once in
`install.sh` and matched by `ccd/ccrc`, so `ccrc update` later downloads from
the same place; `CCRC_RELEASE_BASE_URL` is the documented override that points
both download lanes — `install.sh --release` and `ccrc update`/`rollback`/`rollout` — at a mirror
instead (the server's own release catalogue reads the GitHub API at `CCRC_RELEASE_API_URL`). A bare
`--release` installs the newest **stable** release; `bash install.sh --release vX.Y.Z` installs that
tag, which is how a `dev` prerelease is taken ("Channels", below). To build an artifact yourself:
`bash deploy/build-release.sh --untagged --out release-out`, or take the checkout lane.

**What the box needs first.** Three layers refuse, in order. In checkout mode `install.sh` refuses
when `node` is missing or below the floor `server/package.json`'s `engines.node` declares (naming
both versions) and, on macOS, before any build, on a bash older than 4.4 or no `tmux` or `flock`.
In `--release` mode it installs what is missing instead (on Linux the packages and linger behind one
administrator grant, on macOS only Homebrew's own installer; with no grant it prints the
administrator's commands and exits 5), and refuses by name a machine it does not support
or one with under 3 GiB free, and a download or checksum it cannot verify.
`overlord install` then refuses, before it writes anything, without `node`, without `systemctl` (Linux)
or `launchctl` (macOS), and without a `python3` that runs in isolated mode (`-IS`) —
`~/.local/bin/ccd` is a standard-library Python launcher (D-3696); on macOS it repeats the bash,
`tmux` and `flock` checks and wants a `python3` that actually runs (the Xcode Command Line Tools).
Mid-install it dies by name on `rsync` (placing the tree), on `npm ci --omit=dev` (no registry, or
on Linux no compiler for `node-pty`) and — on every role but `server` — on `python3 -m venv`/`pip`
for the pinned graph engine and on `diff`, which all seven skill installers need. Everything else is
measured by the `ccrc doctor` run the install ends with: a FAIL there makes the install exit 3, the
box is installed and the FAIL lines are its health. The full
list, with the macOS additions, is "Requirements", above.

Past those refusals `install.sh` builds the server, the PWA and the agent (checkout mode; `--release`
skips the build and hands off to the staged tree — "Releases" below) and hands off to `ccrc install`
(`ccd/ccrc install`), which seeds the roster and `ccrc.env`, places the tree in a version directory,
`~/ccrc-versions/<name>/`, and points the `~/ccrc` symlink at it ("Versioned installs", below),
installs the systemd user units, converges the wrappers your roster declares (the seeded default
roster declares one `upstream`-kind account, so a fresh install writes none), and ends by running
`ccrc doctor`. The install exits 0 when doctor passes, 3 when every step ran and doctor FAILs (the box
is installed; the FAIL lines are its health, as `overlord update` reads it), and 1 when a step failed.
**Green means the box is ready**; the PWA
answers at `http://127.0.0.1:7788/`. Re-running either script converges rather than damaging an
existing install. `rsync` and `diff` are hard by-name dependencies of `overlord install` — `rsync` places
the tree, and `diff` is what all seven skill installers (coordinator, worker, reviewer, history, linear,
graphify and the Overlord's) compare their copy against — with **no doctor check of their own** (`skills` only WARNs that it
could not compare without `diff`); absent, each refuses naming the package rather than failing
opaquely mid-copy, and a refused skill install is fatal to the whole verb. `cmp` is the third of the
class and the mildest: its two call sites — `_inst_atomic` and `_inst_keep_aside` — leave the
comparison unguarded on purpose, so a box without it rewrites identical bytes rather than refusing,
the safe direction. (`_inst_tree_copy` compares with `diff -r -q`, not `cmp`, and degrades the same
way; the refusal on a missing `diff` comes from the skill installers it then runs.)

**What the install leaves running** (Linux, by role — `both` is the default):

| unit | roles | runs | what it does | pause file |
|---|---|---|---|---|
| `ccrc.service` | server, both | always on | the server, on `127.0.0.1:7788` unless `ccrc.env` says otherwise | — |
| `ccrc-agent.service` | fleet | always on | the agent the server box drives — port 7789, loopback until `CCRC_AGENT_HOST` names another address | — |
| `claude-session@<id>.service` | fleet, both | per session | `ccd supervise <id>`, one per session `ccd` starts | — |
| `ccd-cap-scopes.timer` | all | 60 s | caps each new tmux pane scope's memory | — |
| `ccd-pool-sync.timer`, `ccd-update-sync.timer` | fleet | 60 s | pull the account-pool and update projections from the server | — |
| `ccrc-update-watchdog.timer` | server, both | 60 s | re-measures a self-update that died with its updater ("Releases") | — |
| `ccrc-settings.timer` | all | 5 min | `ccrc settings --write --from timer`: records what Overlord's settings resolve to, with the backups and free disk, for the console's Box settings card ("Seeing a box's settings", below) | — |
| `ccd-history-sweep.timer` | fleet, both | 2 min | copies every rostered home's transcripts verbatim, secrets a session printed included, into the store `overlord history` reads ("Session history", below) | `~/.ccrc/history-off` |
| `ccd-land-probe.timer` | fleet, both | 5 min | measures, for each project opted in by `~/.ccrc/landing/<project>.conf`, which open PRs conflict with the base and each other, the base's required checks, and each workspace branch's lineage of clean base merges, read-only ("Conflict radar", below) | `~/.cc-sessions/land-probe-paused`; per project `~/.cc-sessions/landing/<project>/paused` |
| `ccd-graph-sweep.timer` | fleet, both | 15 min (`CCRC_GRAPH_REFRESH_SECS`) | refreshes one code graph per repository, built from its main line in the graph store and linked into each of its trees ("Graph layer", below) | `~/.ccrc/graph-sweep-paused` |
| `ccd-account-health.timer` | fleet, both | 15 min | probes each setup-token account's credential, spending no tokens | `~/.ccrc/account-health-paused` |
| `ccd-telemetry-keepalive.timer` | fleet, both | 15 min | one minimal turn on an idle measured account (below) | `~/.ccrc/keepalive-paused` |
| `ccrc-models.timer` | fleet, both | 1 h | `ccrc models refresh --all`: every lane's model catalogue, and on a Codex lane the advance step ("Model classes per lane") | — |
| `ccd-tmp-sweep.timer` | fleet, both | 1 h | reaps Claude Code's per-uid temp dir | `~/.ccrc/tmp-sweep-paused` |
| `ccd-scope-sweep.timer` | fleet, both | 60 s | records every dead ccd pane scope; stops an inert one only when armed, and a busy one of a provably dead session only when its own switch is on too (below) | `~/.cc-sessions/scope-sweep-paused` |
| `ccd-usage-sweep.timer` | fleet, both | 4 h | per-account usage totals from transcripts | `~/.ccrc/usage-sweep-paused` |
| `ccd-carry-dedupe.timer` | fleet, both | 24 h | runs `ccd carry-dedupe --identical-only` and records what it would reclaim in `~/.cc-sessions/carry-dedupe-record`; a dry run until the operator arms it ("Swap-carry copies and the dedupe sweep", below) | — |
| `ccd-testbox-times.timer` | fleet, both | 24 h | fetches CI's per-file test durations into `CCRC_TESTBOX_TIMES` with the box's `gh`, for the test box's budget estimate; fetches nothing with no test box configured ("The test box", below) | — |
| `ccrc-codex-usage@<id>.timer` | fleet, both | 15 min | one per `codex` lane: that lane's Codex usage into `~/.cc-limits` | — |

The role's service and `ccd-cap-scopes.timer` must enable or the install fails; any other timer that
will not enable prints the `systemctl --user enable --now` line to run, is named by its unit among the
closing line's degraded steps (`install: done — converged with N degraded steps (…)`), and the install
carries on. A `stable` build can predate some of these units; `ccrc version` says what a box runs. A rollback to a build with no `ccd/history/` leaves `ccd-history-sweep.timer` enabled and failing every 2 minutes (the store is untouched): run `systemctl --user disable --now ccd-history-sweep.timer` on that box, as the timer unit's header says; the next install of a build with history re-enables it.
`overlord expose duckdns` adds `ccrc-ddns.timer` (every five minutes; on macOS the launchd job
`app.ccrc.ccrc-ddns`). `deploy.sh agent` arms the fleet set minus `ccd-update-sync` and the
`ccrc-codex-usage@<id>.timer` instances — it places that template and enables none; `overlord install` does,
per lane. macOS gets the role's one LaunchAgent, a launchd job per session, and none of the timers above
("Requirements").

**One of those timers spends account usage, on purpose.** `ccd-telemetry-keepalive` takes one
minimal turn on an idle `telemetry: "anthropic"` account — the seeded default account is one — so its
usage reading stays fresh, at most once per `CCRC_KEEPALIVE_FRESH` (1800 s; a `~/.ccrc/ccrc.env` line, or the
environment) per account.
`touch ~/.ccrc/keepalive-paused` stops it and `rm` resumes it; that file survives an update, which
re-enables the timer. What it costs and what it never touches: "Account health and the telemetry
keepalive", below.

**A first install arms the cleanup lanes.** Each cleanup lane ships in shadow, recording what it would do, until its
file stands. On a first install (no `~/.ccrc/installed` and nothing in `~/.cc-sessions`), on a `fleet` or `both` box,
`overlord install` creates all sixteen: in `~/.cc-sessions/`, `child-stale-reclaim-live`, `child-superseded-reclaim-live`,
`nested-rescue-live`, `expire-lane-live`, `expire-child-live`, `stale-archive-live`, `collect-lane-live`,
`collect-loose-live`, `orphan-tree-live`, `orphan-tree-rescue-live`, `deps-shed-live`, `hibernate-live`,
`pane-scope-stop-live`, `scope-sweep-live` and `scope-sweep-busy-live`, and `~/.ccrc/tmp-sweep-live-arm`.
`--cleanup=shadow` (`bash install.sh --release --cleanup=shadow` passes it through) leaves them all in shadow; a
re-install or an update never creates or removes one, and `rm` disarms a lane. `expire-lane-live` is not the only lane
that deletes worktrees: the expiry lane takes an archived workspace seven days after its archive (`expire-child-live`
adds archived children), the two child-reclaim arms take a finished worker's workspace (its work pinned to the attic
first), and the orphan lane takes a clean worktree no registry row names whose commits are on a remote
(`orphan-tree-rescue-live` pins an unpushed one to the attic first). The rest archive a workspace with no pane for 14 days, remove orphaned and loose temp entries,
scratch entries and a sleeping session's ignored dependency directories, put a long-idle session to sleep, and stop the
processes a dead or stopped pane left running. `overlord doctor`'s `cleanup-lanes` check WARNs with the path of each one
still in shadow.

**Two files in your own namespace.** On a `fleet` or `both` box, `overlord install` (and every update)
replaces `~/.tmux.conf` with Overlord's `ccd/tmux.conf` — two settings, truecolor passthrough for the
PWA's terminal drawer — and `~/.claude/statusline-command.sh` with Overlord's statusline, which writes the
`~/.cc-limits` telemetry placement and swaps read; a differing original is first copied aside as
`<file>.pre-ccrc-<UTC>`, so a personal one is never lost. `deploy.sh agent` overwrites both without
that copy. The hook installer points each rostered home's `statusLine` at that script only where
none is set; a home with a status line of its own keeps it, and reports no `~/.cc-limits` telemetry
unless that line runs Overlord's script. Beyond those two files, every rostered home gets Overlord's managed
hook entries in its `settings.json`, Overlord's five skills (`ccrc-coordinator`, `ccrc-worker`, `ccrc-reviewer`,
`ccrc-history` and `ccrc-linear`) and graphify's (the Overlord's `ccrc-overlord` is staged once on the box instead, in no home) — on a fresh box that home is your own `~/.claude`, so the skills are listed in every
Claude Code session you start there, while the hook entries act only inside a `ccd` session's
`cc-<id>` tmux session and exit at once anywhere else.

**What the install does not place.** Coordination — runs, mail, claims, asks, and a fleet box's pool
and update pulls — needs one thing the install leaves to you, once per box; without it the
console still drives sessions, but the clients refuse before they call:

- **`CCRC_SERVER_URL`** in `~/.ccrc/agent.env` — the server's address, which the skills' client,
  `ccd-pool-sync` and `ccd-update-sync` read and never guess. `overlord install --role fleet` prompts
  for it; a single (`both`) box gets no `agent.env` at all.

`~/.local/bin/ccrc-api`, the closed client every skill calls instead of `curl` ("Programs, runs and
mail"), is not on this list: `overlord install` and `ccrc update` place it, a byte copy out of the placed
tree, on every role except `server`, whose box hosts no sessions, and `overlord uninstall` removes it. A box
that already carries the old link into the tree keeps it, and `deploy.sh agent` still places it too, as
the fallback.

**The box token needs nothing from you.** The server mints `~/.ccrc/mail.token` (mode `0600`;
`CCRC_MAIL_TOKEN_PATH` moves it) at its first boot and rotates it. On two boxes it hands the fleet
box its copy at `~/.cc-secrets/ccrc-mail.token` over the agent link (`ccrc token sync`, run by the
agent); on a single box whose role is recorded as `CCRC_ROLE=both` in `~/.ccrc/ccrc.env` it writes
that copy itself. Never mint, copy or edit either file by hand: a value found at boot is adopted
once and retired by the first rotation. Check them with `ls -l`, never `cat`; `overlord doctor`'s
`box-token` check and the console's Settings card report both. What the server does when a mint
fails: "The mail bus and its token", under "Fleet coordination" below. One case is the exception: a
single box whose role is only derived as `both` (placed by `deploy.sh`, or a dev launch with
`CCRC_FLEET` unset and no `CCRC_ROLE` recorded) never gets the fleet copy written, so `notify.sh` sends
nothing and `ccrc-api` answers `no-token`; the server warns at boot, and the remedy is to record
`CCRC_ROLE=both` in `~/.ccrc/ccrc.env` and then restart `ccrc.service` (the role is read only at boot).
A `deploy.sh` box re-ships a local `deploy/ccrc.env` over that file, so record the role there too.
A two-box fleet placed by `deploy.sh` alone has no `~/.ccrc/node-id` on the fleet box, so the rotation gate holds
`node-id-unmeasured` and no rotation runs; `overlord install` (or `ccrc update`) on that fleet box mints it.

The block below is the single-box form of that step:

```bash
# single box only (a fleet box's install wrote its agent.env):
( umask 077; [ -e ~/.ccrc/agent.env ] || echo 'CCRC_SERVER_URL=http://127.0.0.1:7788' > ~/.ccrc/agent.env )
```

`~/.cc-secrets` has one side effect on `overlord doctor`: its `credentials` check SKIPs while that
directory is absent, and once it exists (the box token's first write creates it) FAILs for the
seeded account — the roster marks it
`"telemetry": "anthropic"`, so the health probe measures it — until its setup token is at
`~/.cc-secrets/<id>-oauth.env` (`<id>` is `claude` in the seed): mode `0600`, one
`export CLAUDE_CODE_OAUTH_TOKEN=…` line holding what `claude setup-token` prints. "Connecting an
account: `overlord account`", below, names the helper that mints and writes it.

Push notifications need a VAPID key pair the install does not create either — "Turning push on",
under "Attention, notifications and answering" below.

**What `overlord doctor` measures.** Each check prints a verdict line — `PASS`, `WARN`, `FAIL`, or
`SKIP` when there is nothing to measure — every WARN and FAIL followed by its `remedy:`, then one
summary line; it exits 1 when anything FAILs (a WARN does not). `overlord install` ends with it and exits 3
on that FAIL, 0 on a pass. A `server`-role box SKIPs the checks that measure per-account or per-session state — `wrappers`,
`skills`, `accounts`, `pools`, `memory`, `routing`, `codex`, `graphify`, `graphify-path` (D-3111), `playwright`,
`timeout`, `model-default`, `history`, `transcripts`, `transcript_work`, `auto-memory`, `model-advance-held-back`,
`model-held-behind`, `model-sessions-behind`, `model-advance-blocked`, and `jq_regex` (no session hook runs there).

| checks | what they measure |
|---|---|
| `node`, `tmux`, `git`, `gh`, `jq`, `python3`, `flock` | on `PATH`; `node` also against the `engines.node` floor |
| `timeout` | `timeout` or `gtimeout` on `PATH`: the session hook and the status line bound their one `tmux` call with it and skip the call without it — the hook then does nothing at all, and the status line writes no usage sidecar |
| `model-default` | each Anthropic lane's `settings.json` default model (`env.ANTHROPIC_MODEL`, else `model`, else `env.ANTHROPIC_DEFAULT_MODEL`), read as Claude Code reads it — trimmed, any case, `[1m]` in any case: a WARN when it is Fable (`fable`, `fable[1m]`, `best` — Fable where the account is entitled to it — an id carrying `-fable-`, or an alias the lane's own `env.ANTHROPIC_DEFAULT_<ALIAS>_MODEL` points at such an id), because a session there with no routing record, or class `default`, starts on Fable; a file it cannot read or parse, a reader (node) that fails, or a lane with no config dir is a WARN, unmeasured (never a FAIL, no `--fix`: Overlord does not own the key). Not measured: the remap of the account's implicit default when no key names a model |
| `model-advance-held-back`, `model-held-behind`, `model-sessions-behind`, `model-advance-blocked` | the automatic model advance ("Classes follow new releases", under `overlord models`), read through `deploy/models-op.mjs advance-health`, which writes nothing and never takes or opens a lane's lock: a class whose last advance failed its canary or its move (it clears on a later advance, or when the candidate leaves the catalogue); a held class whose hold has come due to end by the evidence (a model newer than the one its Revert left, or its held pin gone from the catalogue past the retirement grace, or on an Anthropic lane the alias, seen after the hold began, naming a third id) and which still stands 90 minutes after the refresh that saw it, while a hold still waiting for something newer PASSes; a running session that still renders a model a move replaced a day or more ago, in a turn begun after the move, named with the time of its last reply, the time its turn began and how long ago the move was (a running session does not always pick up a re-pin by itself: once it is idle, `ovd stop <id>` then `ovd start <id>` relaunches it and resumes its conversation, though one with no class in its routing record may come back on its old model), with a count, on the same line, of the sessions it could not measure and why (a session on a lane whose registry or advance file cannot be read among them); and a lane or class that cannot advance, by cause, with one remedy per cause (an Anthropic lane's four are `alias-source-absent`, `alias-cache-stale`, `aliases-file-unreadable` and `aliases-file-invalid`, read from its aliases file, and a class waiting out the retirement grace names `pin-missing`): its advance file, registry, catalogue or windows file present and unreadable (the advance file's remedy is a repair, never `rm`: removing it loses its holds and history, and the next hourly refresh refills every emptied class), a pin outside `<vendor>-<version>-<family>`, two classes on one family, a lane that is not `exec.kind: "codex"`, or a lane-files lock path or lock directory this account cannot use (a symlink, a FIFO or anything else standing where the lock belongs, a lock file it cannot write, or a lock directory another account owns). Each is a WARN, never a FAIL; each SKIPs on a `server`-role box, without `jq`, when the op gives no answer within `CCRC_DOCTOR_GH_TIMEOUT`, and when no lane has a model registry |
| `tmux_skew` | the tmux client on disk against the running tmux server (a WARN: restart that server at a quiet moment) |
| `jq_regex` | jq's regex engine can match a lookbehind, which the session hook's merge deny needs to read a command (a jq without Oniguruma leaves the deny failing open); a SKIP with no jq on `PATH`, which `jq`'s own row owns |
| `gh_auth`, `git_email` | `gh` logged in with the `repo` scope; a commit identity |
| `linger`, `path`, `disk` | linger enabled; `~/.local/bin` on `PATH`; free space on `$HOME`'s filesystem |
| `services`, `scopes` | Overlord's installed services and timers active (the graph sweep is judged by its census instead, under `graphify`; the Codex usage timers under `codex`; the usage sweep by neither); no pane scope throttled at its memory cap |
| `config`, `auth`, `rc` | `ccrc.env` coherent for its fleet mode; the session gate and its passphrase file; this box's `--remote-control` setting |
| `exposure`, `update-exposure`, `caddy`, `caddyfile`, `cert`, `name` | the exposure pieces ("Exposure", below) |
| `wrappers`, `skills`, `accounts`, `credentials` | the roster against `~/.local/bin` (Claude Code's binary included); Overlord's skills in every home; declared credential files and provider env blocks (a Codex lane's may omit `ANTHROPIC_BASE_URL`, which its launcher exports, but may not name an endpoint other than its loopback shim); a token file for every account the health probe measures |
| `codex` | for each `exec.kind: "codex"` lane: the five GPT-lane executables in `~/.local/bin` against the shipped tree; the isolated runtime (`ccgpt-runtime check`, which trusts the build's stamp and compares the installed LiteLLM patch with `patch-source`), asked only when a lane of the roster runs in `litellm` mode (with none, the line reads `runtime not needed`); the roster row and its ports; `exec.authDir`, then its `auth.json` through the auth library's non-secret status (signed in or not, `needs-signin`, `config-error`, another family's or an unreadable file) and the file's owner and mode; `lane.json` against the roster row and the class registry; a `codex` class registry and its haiku-class probe model; the rendered LiteLLM config against the catalogue; the two tiers (half up, foreign, unmeasurable, down under a live session, or running and not proven to run the installed bytes); and its usage timer and `~/.cc-limits` row. Lane state left under `~/.ccrc/codex/` for an id no longer `codex` is a WARN |
| `pools`, `memory`, `routing`, `models` | project pool tags; one memory store per project; lane routing; model-catalogue freshness |
| `transcripts` | every registry row's uuid against its transcript, read by the one `continued-in` rule `ccd` and the server share: a WARN names the sessions reading a transcript Claude Code has superseded (a supervised one clears on its next supervise tick; a stopped or archived one is followed when it is next resumed) and, apart, a session whose marker names a successor never written (it clears at that job's first line, or at the first prompt the session answers on its own transcript; the row's wrapper is named, because `<wrapper> agents` lists only that account's jobs); rows it could not measure (at neither direct spelling, unreadable, or a registry row it cannot read) are counted apart inside the PASS, never claimed clean; a FAIL when `~/.cc-sessions` is not a readable, searchable directory |
| `transcript_work` | work kept inside Claude Code's transcript folders: every roster config dir's `projects/<slug>/` entries, and each session directory's, that are not the shapes Claude Code writes (a `<uuid>.jsonl` transcript, a `<uuid>/` session directory, `memory`; inside a session directory `subagents/`, `tool-results/`, `workflows/`), counted and sized as `du -sb` sizes them; a WARN over 1 GiB in all or 256 MiB in one entry names the five largest, and a walk past its 20 s bound, or one that cannot read a directory, is unmeasured, never a PASS. It deletes nothing. `GET /api/fleet/health`'s `disk.transcriptWork` carries the agent's count of the same tree, shown in Settings › Automation (D-7898) |
| `auto-memory` | every roster config dir's auto-memory directories (`projects/<slug>/memory/`) that hold a file, named by account and slug and never opened or deleted (scratch slugs skipped, as `memory` skips them): a WARN gives the count and the first three, because once the launch-profile lane is live a session's next launch loads none of it, except a plain session whose Settings row keeps auto memory on. A directory it cannot list, or a walk past its 20 s bound, is unmeasured, never a PASS. SKIP on a server-role box |
| `pool-sync`, `update-sync` | a fleet box's two pulled projections, present and in lease |
| `graphify`, `graphify-path` | the pinned graph engine, its skill and the sweep's last census; `graphify` resolving to that engine on the `PATH` sessions get (read from each live session's environment, else the user manager's; `path` asks the same of `ccrc`, `ccd` and `ccrc-api`) |
| `playwright` | every cached Playwright browser build, really launched offline with a throwaway profile: a build the loader refuses or one left incomplete is a WARN naming it, never a FAIL. SKIP with nothing cached or on a server box |
| `browser-mcp` | the Claude Code processes running a browser MCP server that `CCRC_BROWSER_MCP_SERVERS` names (the distinct parents of each server's process tree, matched by the server key and `mcp` on the command line) against the sessions whose last spawn recorded `browser on` (`~/.cc-sessions/<id>.browsermcp`); a WARN when more run one than asked for, with the remedy: restart the idle sessions, arm Stop leftovers, or add the server's name to the list (D-8121). SKIP on a server-role box or with no session registry |
| `history` | on a `fleet` or `both` box with the history sweep installed (SKIP elsewhere): the last tick and the index lag, the cap and free space, the journal, the export's due and overdue counts and a recovery in progress, each WARN and FAIL with its remedy, all read from `ccrc history status --json` |
| `build`, `provenance`, `fleet` | the running server's build against the stamp; whether this install was verified (never a FAIL); in remote mode, whether the two boxes agree |
| `test-slice`, `testbox` | the test slice's live memory, limits and heavy-run queue; the test box as the server decided it: its state and its switch, named separately, the box's queue depth and the tool versions that differ ("The test box", below) |
| `carry-copies` | the bytes swap carries copied in the last 7 days (swap.log's `(copy: …)` and `, copy: …` forms) and what the dedupe sweep's latest record says it could reclaim, each against `CCRC_CARRY_COPY_WARN_BYTES`; a WARN names how to read the record and arm the sweep ("Swap-carry copies and the dedupe sweep", below) |
| `box-token` | the box token's lifecycle on each box (the server's token and state files; the fleet's copy and its last sync). The FAIL and WARN arms are on: a FAIL counts in doctor's exit code and a WARN does not. A fresh box that was never handed a value (no fleet generation file and no sync report that records a value written or carries the generation the box held, or no server state file and none of the server's traces of a value: its retired list, its previous value, a set-aside copy, or, on a box whose server writes the fleet file itself, that file or its generation file) has that finding read PASS with its sentence, never WARN or FAIL: the server mints at its first boot, and its next rotation hands the fleet one. A box that once held a value and lost it is a FAIL |

`overlord doctor --fix` cures the failing checks that know how — `skills`, `wrappers` and `codex`, each by
the shipped tree's own installer — and measures them again; the second verdict is the one that counts (D-3113). Without the flag
doctor writes nothing. Only a FAIL reaches a fixer, never a WARN. `wrappers` re-runs `ccrc wrappers` with no flag,
which overwrites only a launcher whose ccrc marker still verifies. `codex` re-places a GPT-lane executable that is
missing or differs, rebuilds a runtime its check refuses (only when a lane runs in `litellm` mode), re-renders a
lane's stale `lane.json` or `litellm.yaml`
under the lane's lock, and — only when it replaced the shim, the auth library or the runtime — re-runs the install step that
restarts a stale ccrc-owned tier; it never edits the roster, chooses a port, signs a lane in or enables a unit,
so a usage timer that is not enabled is a WARN whose remedy is `overlord install`.

**Adding accounts.** The seeded roster holds one `upstream`-kind account (id `claude`) — the Claude
Code you already signed in. Further lanes are connected on the box with `overlord account`, and every lane
it connects starts switched off until `overlord account check --id <id>` and
`overlord account enable --id <id>` — "Connecting an account: `overlord account`", below.

This is the **single-box** shape only: local fleet mode, localhost, no TLS, no
agent (`ccrc-agent.service` is deliberately not installed — local mode never
touches it). The two-box shape — a fleet box installed with `--role fleet`,
the server box flipped to `CCRC_FLEET=remote` — is "Releases" below plus
"Remote fleet mode"; runbook step 12 is its worked, boxed proof. Checkout mode takes `--role`
(`bash install.sh --role fleet`) and installs the default role, `both`, without it; it asks no
question, so `--yes` changes nothing there. Release mode (piped, or `bash install.sh --release
[vX.Y.Z]`) takes `--role` and `--yes`: it asks once on the terminal before it changes anything, and
`--yes` answers for a run with no terminal (`… | bash -s -- --yes --role fleet`). From an already
built checkout, `bash ccd/ccrc install --role fleet` works directly.

The steps above are proven hermetically (fixture `$HOME`s, every suite in "Develop" below); the
real-VM proof — an actual fresh box, a stopwatch, RC verifiably off — is the operator's stage gate
and remains pending. `docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md` is its runbook.

## Exposure: a public name and a real certificate (`overlord expose`)

A box goes public the same way its session gate arms ("The session gate"
below): dark by default, one operator verb, and nothing privileged ever run
by Overlord. Three arms, one decision — how much of the outside world you want
involved:

| mode | you bring | name | certificate | passkeys | third parties |
|---|---|---|---|---|---|
| `overlord expose duckdns` | a free DuckDNS account | `<sub>.duckdns.org`, zero-cost — an Overlord timer keeps it pointed here | public ACME (automatic) | yes | DuckDNS + the ACME CA |
| `overlord expose byo` | your own domain | yours — DNS stays yours by contract | public ACME (automatic) | yes | your DNS host + the ACME CA |
| `overlord expose ip` | nothing | none — the box's bare global IPv4, measured by the verb itself | caddy's internal CA (`tls internal`) — each device trusts the printed root once | no — passkeys need a domain, so the gate runs on passphrase login only | **none at all** |

`duckdns` prompts for a subdomain and token (tty-only, echo off, never argv);
`byo` prompts for your own origin and passkey rp id; `ip` prompts for nothing
but the caddy bind — the address is measured (`hostname -I`, first global
IPv4), and a NAT'd box is refused rather than certified for an address it
does not carry (a changed box IP is a re-run of the verb). Whichever arm, the
verb writes two ccrc-owned files and prints the rest:

- **`~/.ccrc/exposure.env`** (0600 — the DuckDNS token lives here, and is
  never printed: `overlord expose status` and doctor report it as SET/NOT SET
  only). It carries `CCRC_ORIGIN`, `CCRC_RP_ID` (omitted on the `ip` arm — an rp id must be a
  domain) and **`CCRC_AUTH=on`**: the verb arms the session gate itself, because a box answering
  from the public internet with the gate off is a published fleet (D-162). The `ip` arm adds
  `CCRC_EXPOSE_MODE` and `CCRC_EXPOSE_ADDR`, a chosen bind adds `CCRC_CADDY_BIND`, and the DuckDNS
  arm its trio. It is read by `ccrc.service` as a **second `EnvironmentFile` after `ccrc.env`** —
  systemd's later-file-wins — and to keep the two files from ever disagreeing the verb refuses to
  run while `ccrc.env` still sets any of `CCRC_ORIGIN`, `CCRC_RP_ID` or `CCRC_AUTH`, naming both
  files. **Set the passphrase first** (`overlord passwd`): an armed gate with no `~/.ccrc/auth.scrypt`
  refuses every request, yours included, and the verb prints `expose: DEGRADED` when it finds none.
  To take the box dark again, clear everything that serves the box. Stop and disable Caddy first
  (`sudo systemctl disable --now caddy`), because the restart at the end disarms the gate the verb armed, and a Caddy
  that is only stopped starts again at the next boot. Delete the system copy the root steps made
  (`sudo rm /etc/caddy/Caddyfile`), then `~/.ccrc/exposure.env` and `~/.ccrc/Caddyfile`. On the DuckDNS arm,
  also run `systemctl --user disable --now ccrc-ddns.timer` and delete
  `ccrc-ddns.service` and `ccrc-ddns.timer` from `~/.config/systemd/user` (on macOS, boot out and delete its one
  launchd job, `app.ccrc.ccrc-ddns`). If `ccrc.env` binds `CCRC_HOST` to an address other than loopback, set it back
  to `127.0.0.1` too: the server binds it with the gate dark, and `overlord auth`'s reach check counts it as a box reached
  from elsewhere. Then restart `ccrc.service`. `overlord auth`'s reach check neither asks whether Caddy is enabled nor
  looks for the system copy of the Caddyfile; on Linux, doctor's `caddy` check asks both once `exposure.env` is gone,
  and WARNs while either is left and the gate is dark. Deleting `exposure.env` alone leaves the
  Caddyfile and its site blocks behind, and `overlord auth` and doctor's `update-exposure` check read that file, and a
  `ccrc-ddns` unit, as a box reached from elsewhere.
- **`~/.ccrc/Caddyfile`**, regenerated whole on every run: the host, the
  chosen `bind` if any, and `reverse_proxy 127.0.0.1:<CCRC_PORT>`, nothing else. It needs no `encode` line: the
  PWA's build writes a Brotli and a gzip copy beside each script, stylesheet and SVG under `/assets/`, and the server
  sends whichever the browser's `Accept-Encoding` takes. Stock Caddy's automatic
  HTTPS does the certificate through the standard ACME challenges
  (HTTP-01/TLS-ALPN-01) — which is why **a router forwarding ports 80 and 443
  to the box is a prerequisite** the verb states loudly and nothing on the box
  can verify for you. On the `ip` arm the block is
  `https://<ip> { tls internal; reverse_proxy 127.0.0.1:<port> }` instead: no
  ACME and no ports forwarded for issuance — caddy mints the certificate from
  its own root, and the verb prints the **trust ceremony** (`sudo caddy trust`
  on the box; installing
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt` on each
  phone, iOS and Android steps included). Doctor's `cert` check holds a
  standing WARN on this arm — the chain is not publicly trusted, by design —
  and names that same ceremony as the remedy.

Everything root-side is a printed three-step ceremony — install caddy from the
distro, copy the Caddyfile to `/etc/caddy/Caddyfile` (a copy, never a symlink:
caddy runs as its own user and cannot read inside your home — D-165),
`sudo systemctl enable --now caddy` — that Overlord never executes: the same
degraded-step doctrine as the installer's linger step, at verb scale. On the
DuckDNS arm the verb also installs a user timer (`ccrc-ddns.timer`; a launchd job on macOS) that
re-points the record at this box every five minutes, reading the token from
`exposure.env` at run time so the world-readable unit file never carries the
0600 secret. Five doctor checks — `exposure`, `caddy`, `caddyfile`, `cert`, `name` — measure each
piece, and all five SKIP on a box that never ran the verb: not-configured is a valid end state, not
a fault. `caddyfile` is the one a re-run trips (D-166): `overlord expose` regenerates only
`~/.ccrc/Caddyfile`, so the check FAILs while `/etc/caddy/Caddyfile` is missing, is a symlink, or is
older than Overlord's copy — copy it across again
(`sudo install -m 0644 ~/.ccrc/Caddyfile /etc/caddy/Caddyfile`) and `sudo systemctl reload caddy`.
A sixth, `update-exposure`, needs no verb run: on a box that serves Overlord it FAILs while the box is
reachable — `CCRC_HOST` off loopback, `~/.ccrc/exposure.env`, a Caddyfile or a `ccrc-ddns` unit
present — and `CCRC_AUTH` is not
`on` (read from `exposure.env` over `ccrc.env`, the order the unit reads them in), because an
unarmed gate lets whoever reaches the box drive every write route, the update control plane's
included. It WARNs, measuring nothing, when `exposure.env` is there but cannot be read; when `CCRC_AUTH` cannot be
decided from `ccrc.env` or `exposure.env` as its feeder reads each file (the `auth` check's reader, below) and the
box is reachable or its `CCRC_HOST` cannot be decided either — a box provably loopback-only keeps its PASS whatever
the flag says; and when `CCRC_AUTH` is decided and not `on` but an undecided `CCRC_HOST` is the only thing that could
make the box reachable. It SKIPs on a fleet box, which serves none.

Users with their own proxy skip the Caddy step; the documented contract is
"terminate TLS, forward to `localhost:$CCRC_PORT`" (set in ccrc.env at
install; default 7788). Overlord itself never speaks TLS and
listens on loopback unless `CCRC_HOST` says otherwise.

After exposing: restart the server so it reads the new origin, and **re-enrol
every passkey** — passkeys are origin-bound, and a key enrolled at the old
name fails loudly, with the login screen naming the old rp id. (On the `ip`
arm there is nothing to re-enrol: passkeys need a domain — on a bare IP the
gate runs on passphrase login only; **Add a passkey on this device** is still drawn wherever the
browser supports WebAuthn, and its ceremony answers `501` ("The session gate", below).) Then
add the exposed origin to a phone's home screen — Android Chrome / iOS
Safari — for the standalone, installable app. The full
choreography — prerequisites, the sudo ceremony, the expected doctor
transcript, the phone proof — is step 11 of
[`docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md`](../superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md).

## Releases — install from an artifact, update, uninstall

Design: `docs/superpowers/specs/2026-08-21-stage4-release-design.md`. Runbook step 12
(`docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md`) is the two-box worked proof of the
install and update verbs in this section.

**The pipeline.** Every push to `main` that changes anything outside `docs/` and the root's Markdown runs
`.github/workflows/release-main.yml` (a push of only those starts no run), thin like its
siblings: `deploy/release-main.sh prepare` derives the next patch tag from the highest `vX.Y.Z`, tags
it LOCALLY and runs `deploy/build-release.sh` (the one builder — refuses a dirty tree and an untagged
HEAD) into a candidate directory. `release-main.sh compare` then downloads the newest release HEAD
contains, checks it against its own `SHA256SUMS`, and compares the two tarballs entry by entry: path,
type, mode, size, content and link target, setting aside only `build.json`'s `sha`, `builtAt` and
`version` and MANIFEST's line for `build.json`. When every entry matches, the merge cuts no release:
the local tag is dropped, nothing is attested, pushed or published, and one line in the log and the
job summary reads `built unchanged: <N> entries identical to vX.Y.Z`. Anything else releases, and the
line names the first entry that differs, or why it could not compare; a merge that changes
`release-main.yml` or `release-main.sh` always releases, so the comparer never approves its own change.
The run is two jobs, and only the second holds a write credential. Everything above runs in a `build` job whose token can only read, whose checkout keeps no credential and which cannot mint the workflow's signing identity; where compare releases, it checks that the tarball's `build.json` names this tag and this commit, then hands the tarball and `SHA256SUMS` on as an artifact, with the tarball's digest; a decision the build job's step output loses fails the run, while a value dropped at the job boundary skips the `publish` job, an availability effect a hostile build already has. A `publish` job that installs nothing, runs no build script and never opens the tarball (the download action, at a major, `actions/download-artifact@v8`, extracts the hand-over with an extractor that confines every entry under its directory, or writes a hand-over that is not a zip as one file in that directory, and `verify` refuses any extra entry) then re-derives the tag from its own checkout and refuses unless it matches the build's, the handed-over files are exactly those two, the tarball hashes to the recorded digest, and `SHA256SUMS` is exactly that one line (`release-main.sh receive`). Only then does `actions/attest-build-provenance` sign the tarball's digest with the workflow's own OIDC identity (keyless — the repo holds no signing secret), and `release-main.sh publish` push the tag and publish the tarball, `SHA256SUMS` and the bundle `ccrc-<tag>.tar.gz.sigstore.json` with `gh release create --verify-tag --prerelease`, deleting the tag again if the publish never completes (nothing reaches origin before that push). A merge whose build is unchanged never starts the `publish` job. A hand-pushed `vX.Y.0`/`vX.0.0` tag rides `release.yml` instead — the same two jobs and the same attest step, its identity at the tag — and the next merge derives past it. The tarball is the
matched set — prebuilt dists, the three `package.json`+lock pairs, `shared/`, `ccd/`, the deploy units
and helpers, `install.sh` — with a `MANIFEST` of per-file sha256 digests and a shipped `build.json`
that carries the tag as `version` (`ccrc version` prints it; `/health` emits a sibling `version`;
`buildAgreement` still compares sha+dirty only — the sha is the truth, the tag is the label). Designs:
`2026-09-18-release-rollout-design.md`, `2026-09-20-centralised-update-management-design.md`.

**Channels: every release is born `dev`; `stable` is a promotion.** A release's `prerelease` flag IS
its channel — `dev` while set, `stable` once cleared — and its bytes never change. Promotion is a
fast-forward push of a released commit to the `stable` branch (`git push origin <tag>^{commit}:refs/heads/stable`
from any checkout with the tag fetched; the branch's ruleset refuses force pushes and deletion, and
the script refuses a HEAD that carries no release tag or more than one — a merge commit carries none,
and neither does a `main` merge that changed nothing that ships, so neither can be promoted; D-3130 says
why there is no linear-history rule), which runs `release-stable.yml`. `main`'s head often carries no
release now, so push a release's own commit (`git push origin vX.Y.Z^{commit}:refs/heads/stable`), not
`main`'s head. When that commit is not the head the daily run tested, the gate runs the full suite on it
first. A push of an untagged head is refused after its gate, and the refusal names the newest release it
contains; it says when that head's merge changed only `docs/` or the root's Markdown, so no release-main run
started for it, and otherwise points at the release-main run for that head, which says `built unchanged` or
what differed, or was cancelled before it started because a later merge's run replaced it, and then that
later run's line covers this head; `stable` then stays on that head until a release cut from a descendant of
it is pushed. Its
`gate` job first looks for a green `full-suite` job on that commit from a trusted run — `ci.yml`'s daily or manual
full run on `main`, or an earlier stable gate, never a pull request's — and, finding none, runs `ci.yml` in full
mode; only then does `deploy/release-stable.sh` run (a red gate leaves the branch moved and no flag flipped, which
moves no box — `ccrc rollout` follows the flags, not the branch): `gh release edit <tag>
--prerelease=false`, then `--latest`, then a read-back of `releases/latest` — an already-stable release
still gets that read-back, and one more `--latest`, when latest names another tag. Never a build — a
rebuild would be a different `build.json`, a different digest, bytes nobody ran. Demotion is `gh
release edit <tag> --prerelease` by hand, and moves no box by itself: a node keeps what it runs until
someone runs `ccrc update` — and that update refuses a step backwards on its own, below the per-box
version floor (design §9), unless `--downgrade` is typed.

**Install from a release.** `bash install.sh --release [vX.Y.Z]` (default: the newest stable release —
`latest/download` never serves a prerelease, so a `dev` build needs its tag) surveys the box, prints a
plan and asks once; `--yes` skips the question, with or without a terminal, and never asks for a
password. The missing packages and linger go behind one administrator grant (on macOS only Homebrew's
own installer needs it; `brew install` runs as you). With no grant it does what needs none, prints the
administrator's commands and exits 5; a missing linger alone only prints its command and goes on. It
fetches the release and checks it **before extracting a single file** ("Quickstart", above, has the
checks), places the private Node the release pins in `~/.ccrc/node` on a box with no install yet (an
installed box keeps its Node), installs Claude Code with its official installer when
`~/.local/bin/claude` is absent, and writes the `PATH` line in the login shell's profile (on macOS,
Homebrew's line too). Then it hands off to the STAGED `ccrc install`: no build of Overlord on the box,
and the runtime dependencies it still fetches are in "What the box needs first", above. An install
that exits 3 (every step ran, doctor FAILed) does not stop the run, nor does any other failing
exit when its install wrote its completed-install record in this run, unless its step marker shows it
died writing its floor; any other failure does, as exit 1.
After it come the terminal finish (`overlord setup`) and a final `overlord doctor`, whose exit is the
script's. The first install trusts the transport checksum only and says so; every update from then on
verifies provenance. Everything after `--release [tag]` passes through to that verb; `--role` rides
here. Checkout mode (`bash install.sh` from a clone, as in "Install" above) is unchanged.

**Roles.** `overlord install --role server|fleet|both` (default `both` = the single-box shape above;
the role is recorded as `CCRC_ROLE` in `ccrc.env`'s first write). `--role fleet` is the fleet
box's installer path: it prompts — tty-only, the token is never echoed — for the server's WS URL
and the agent bearer token, writes `~/.ccrc/agent.env` (0600, seed-once), and installs and enables
`ccrc-agent.service` instead of `ccrc.service`. Wiring the server box to it (`CCRC_FLEET=remote`,
`CCRC_AGENT_URL`, `CCRC_AGENT_TOKEN`) is "Remote fleet mode" below. `--role server` installs `ccrc.service`
and the update watchdog and converges nothing per account — no wrappers, account config dirs, hooks, skills,
session files, graph engine or Codex runtime, and none of the fleet's timers except `ccd-cap-scopes.timer`,
which runs on every role (Linux; "What the install leaves running", above) — because a server box hosts no
sessions; its `overlord doctor` SKIPs those checks and says why (D-3111). Every role's first `ccrc.env` reads `CCRC_FLEET=local`; a two-box server is flipped to `remote`
by hand (below). The role is recorded only on that first write, so re-running `overlord install` with another
`--role` installs that role's units but leaves the recorded role — the one `ccrc update`, `overlord logs` and
`ccrc rollout` read — as it was.

**Two boxes from releases, end to end.** On the server box,
`bash install.sh --release [vX.Y.Z] --role server`. On the fleet box, from a terminal,
`bash install.sh --release [vX.Y.Z] --role fleet`, answering with a server URL the fleet box can reach — the
server's exposed origin ("Exposure", above), or a private address once the server box's `CCRC_HOST` names it
(`ccrc.service` binds loopback by default, and doctor's `update-exposure` check then wants the session gate
armed) — and a fresh agent token (`openssl rand -hex 32`). Then set `CCRC_AGENT_HOST` in the fleet box's
`~/.ccrc/agent.env` and restart `ccrc-agent.service` ("Config", under "Remote fleet mode", below);
`ccrc-api` needs no hand step, because the install placed it on the fleet box, and the box token needs
none, because the server hands the fleet box its copy over the agent link once the link is up.
Finally set `CCRC_FLEET=remote`,
`CCRC_AGENT_URL=ws://<fleet address>:7789/agent` and the same `CCRC_AGENT_TOKEN` in the server box's
`~/.ccrc/ccrc.env`, restart `ccrc.service`, and check the link as "Verifying a remote-mode deploy" (below)
shows.

**Update and rollout.** `ccrc update [--to vX.Y.Z] [--check] [--force] [--allow-unsigned] [--downgrade]` (with `--channel`, `--no-gate`, `--detach`
and `--from`, below) — per box, explicit; unattended only under `auto` (below). `--check` prints where this box stands against its target (`--to`, the control plane's projection on a managed box, or stable) (a fixed-shape
`check:` line, then a sentence; exit 0 only when current) and writes nothing. A box already
running the target whose install COMPLETED — stamp sha, staged sha and `~/.ccrc/installed` (the spine's
last write) all agreeing — is left alone; `--force` reinstalls. Otherwise the spine, each step refusing
loudly: resolve (`SHA256SUMS`; with `--to`, the tarball it names must BE that tag), the floor
(`~/.ccrc/floor`, the highest version this box ever completed an install of — a target below it is refused
whichever way it was resolved, and `--downgrade` is the typed way down); fetch + verify (transport
checksum, then the release's provenance bundle `ccrc-<tag>.tar.gz.sigstore.json` checked by the INSTALLED
tree's `deploy/verify-provenance.mjs` against the vendored Sigstore root and exactly the two release
workflows' identities — `--allow-unsigned` admits a release with NO bundle, never one that fails, and the
box records the install as unsigned, which `ccrc version` says); extract, check the per-file `MANIFEST`
(the cheaper refusal, so it runs first — D-3149), then bind the extracted `build.json` to the resolved
version; back up to `~/ccrc-backups/<ts>/` (coord.db via
`VACUUM INTO`, dists, ccd, units, `~/.ccrc/memory`) before any install write; re-run the install spine from
the staged tree (role-aware, atomic, seed-once files untouched, every rostered home's skills converged; it places the
tree in a version directory of its own and flips `~/ccrc` to it — Versioned installs, below; it mints `~/.ccrc/node-id`
once, rewrites `~/.ccrc/ccrc-caps` with what this install can do, and raises the floor last); the health gate (below);
the supervisor sweep behind its mandatory `KillMode=process` preflight, each restarted supervisor then held to the
stay-up check (`deploy/verify-service.sh` on Linux), all of them in one shared window (on Linux: for up to
`CCRC_SWEEP_VERIFY_JOBS` units, default 128, given a scratch directory; more take one window per chunk, and with no
scratch directory each unit is verified alone, in turn) — a unit that was active before the restart and that the
post-restart listing shows `activating` or `failed` is verified too, while one already `activating` or `failed` BEFORE
the restart (crash-looping or failed before the update; on macOS, a job carrying its start-limit stamp) is never
verified and never fails the run, whatever it reads after: a `failed` one is skipped by the restart, the run names
each on stderr with its remedy (an `activating` one only when the post-restart listing was read), a sweep that is
neither refused nor dies, and that re-lists what it restarted, records them in `~/.ccrc/update.json`'s `sweep` key as
`down: <n>: <ids>` (`ok` when there are none), and doctor's `update-sweep` check WARNs, never FAILs, while one is
still not active or (on Linux) has been restarted by its manager since — and a crash-like first failure gets ONE
re-check, alone: it fails the
run (exit 1, reported `failed` unless a newer update owns the report) only if that fails too, and the re-checks stop at
the first that fails; macOS runs the same window and re-check in-process, with no stop-on-purpose classifier. On Linux a
session stopped on purpose while the sweep walks (its unit settled `inactive` with ccd's
`~/.cc-sessions/<id>.stopped` stamp present or its registry row purged; a stop with neither still fails) passes on a
line of its own, as it does in `deploy.sh agent`'s sweep (a serial loop with no re-check); then the from→to report, and, after a passed gate and a
finished sweep, the `~/ccrc-backups` prune (`CCRC_BACKUP_KEEP`, default 10) and the coordination
data set thinned out of every backup past the newest `CCRC_BACKUP_DATA_KEEP` (default 3, at least 2)
that carry one, by an update or `overlord backup`, never a rollback by flip (a rollback by re-install
thins as the update it runs).
Rolling back is `ccrc rollback` (below), which, like any move below the floor, prints the coord.db restore commands rather than
auto-restoring. **Across a two-box fleet, `ccrc rollout [--to] [--server-first] [--check] [--force]`** (with `--channel`,
`--downgrade` and `--allow-unsigned`, below) from a machine holding `~/.ccrc/deploy.env`
does it in order — roles preflighted, version pinned once from SHA256SUMS, fleet box then server
box, stop on the first failure (a box's exit 3 is relayed and the rollout goes on; its exit 4 stops it),
both boxes re-measured. `overlord doctor`'s `build` check compares the
running server against the stamp, `skills` every home against the shipped tree (`overlord doctor --fix` cures it,
D-3113), `fleet` names `ccrc rollout`,
and `update-exposure` FAILs a reachable server box whose session gate is unarmed (Exposure, above).

**Before the first `ccrc rollout`.** Rollout runs from a machine whose `~/.ccrc/deploy.env` (or environment)
sets `CCRC_BOX` (the server box), `CCRC_AGENT_BOX` (the fleet box — never defaulted from `CCRC_BOX`; on a
single box set both to the same `user@host`) and `CCRC_SSH_KEY` (`CCRC_SSH_PORT` optional); it needs `ssh`,
`curl` and `jq` there, key-based ssh (it runs `ssh -o BatchMode=yes`), and a bare `ccrc` on each box's
non-interactive ssh `PATH` — `ssh <box> ccrc version` must answer, and `~/.local/bin` is often missing from that
`PATH`. Its closing re-measure asks the server box for `http://127.0.0.1:7788/health`, so a server not
listening there (another `CCRC_PORT`, or a `CCRC_HOST` off loopback) ends the rollout `NOT agreed`, exit 1,
after both boxes moved. It reads `CCRC_ROLE` from each box's `~/.ccrc/ccrc.env` and refuses unless the
fleet box records `fleet` and the server box `server` (one box: `both`), and it refuses a box whose `ccrc`
predates `update --check`. `deploy.sh` never writes a role, so **the first move onto the release lane is by
hand, once per box (D-3106):** add the `CCRC_ROLE=` line to that box's `~/.ccrc/ccrc.env`, then
`ssh <box> ccrc update --to vX.Y.Z`, fleet box first. Every release after that is `ccrc rollout`.

**The server's capability words (D-5232's mechanism).** Some fleet-side changes alter what an existing hookstate
field means and are safe only behind a server that reads the new meaning. No rollout form can hold that order for
every mover (the one-tap and the `auto` dispatcher move fleet nodes first, `deploy.sh` and a hand-run `ccrc update`
follow no order, and a server can be rolled back or restore itself after a failed health gate), so the hook gates
itself on its server instead. The server advertises words in `GET /health`'s additive `caps` (`SERVER_CAPS`,
`shared/api.ts`; a word is added by the change that builds what it names and never reused for another promise;
the first is `dispatch-live-gate-v1`, D-5238's dispatch gate). The fleet box records them in `~/.ccrc/server-caps`
(`SERVER_CAPS_FILE`): three lines, `at <unix seconds>`, `caps` and the words, `end`, whole by rename at mode 0600.
On a `fleet` node `ccd-update-sync` writes it every minute from a second request of its own to `/health` (no token;
placed before its node-id and box-token checks, and its failures write nothing and never stop the intent pull); on a
`server` or `both` node the server process writes it at its first tick and then on a minute beat of its own, which
does not need a coordination database. A hook arm that changes a field's meaning engages only while the file is
whole, at most `SERVER_CAPS_LEASE_S` (180 s) old by the hook's clock, not in the future, and lists the arm's word;
otherwise it writes exactly what it wrote before, which every server reads correctly. So no rollout order is needed
for such an arm: a fleet that moves first runs with the arm off until its server lists the word, and a server rolled
back below the word turns the arm off within a minute on a fleet node and within the 180 s lease on a `server` or
`both` node, whose file the older server never rewrites. `overlord doctor`'s `server-caps` check reads the file on a
`fleet` or `both` node and WARNs, naming the writer, when it is absent, torn, malformed, stale or in the future.

**Control plane (update-management W2).** The server now measures and records the fleet's update state; what moves
a node is the one-tap, below. `coord.db` (migration 14) holds a **release catalogue** — the repo's GitHub releases
listing, read every 30 minutes with `If-None-Match` and no token (owner and repo come from the installed tree's
`ccd/ccrc`, or from `CCRC_RELEASE_OWNER` and `CCRC_RELEASE_REPO` when both are set — a pair that is not two
plain names stops the poll rather than falling back; the API root is `https://api.github.com` unless
`CCRC_RELEASE_API_URL` names a mirror — https anywhere, or http to loopback only, with no query, fragment or
userinfo; a refused value stops the poll and says why at boot); a release that vanishes from the listing is marked
yanked, never deleted — a **node inventory** re-measured every 60 seconds (each node's `~/.ccrc` stamp,
install record, `ccrc-caps`, floor, previous version, `node-id` and update report; every file lstat-gated,
capped at 64 KiB and validated; the fleet node's read through an exact-basename read set on the agent, never a
prefix of `~/.ccrc`), and one **desired-state intent** per scope (`*`, or a node id: channel, pin, auto,
notify), each write journalled to `~/.ccrc/update-intent.log` under a rising epoch. The catalogue and the
inventory keep their cadence when the fleet registry cannot be listed. After every inventory sweep the server
resolves each node's desired tag — the newest eligible release on its channel, never below the node's floor
(the higher of its recorded floor and the version it runs), pinned or not — and on a `server` or `both` box
writes its own projection, `~/.ccrc/update-intent` (whole, by rename; mode 0600; times in unix seconds). The
role is `CCRC_ROLE` from the environment; absent or invalid, it is derived from `CCRC_FLEET` and the boot log
says so. `GET /api/updates` (session-gated) reads all of it; `POST /api/updates/intent`, `/api/updates/refresh`
(rate-limited to at most once every few minutes, derived from the catalogue's own request budget) and
`/api/updates/ack` are session-only — the box token never writes intent — and
`GET /api/updates/intent/:nodeId` serves a node its projection as plain text under a session or the box token.
`/api/fleet/health` no longer carries `builds` (retired in #2079); its `build` word is still derived from the inventory rows. An `auto`
other than `off` is refused (`409`) until every node the intent covers lists `update-gate` in its `ccrc-caps`
(an install of the W4 node side writes it); the dispatcher checks the same word again at every auto move.

**One update at a time, reported, gated, and undone.** An installing `ccrc update` holds `~/.ccrc/update.lock`
(`flock`; macOS needs `brew install flock`) from just after its arguments are checked until just before the supervisor
sweep, so a second run is refused and told the holder's pid and target (only `flock`'s own contention, rc 1, reads as a live
holder; any other `flock` failure refuses as unmeasured, never as busy). Every phase is reported to
`~/.ccrc/update.json` — one line of JSON (`target`, `phase`, `startedAt`, `updatedAt`, `detail`, `from`, `pid`, and,
once the supervisor sweep has run, `sweep`: `ok`, `down: <n>: <ids>`, `refused: <why>`, `unverified: relist` or
`died: sweep`, or the watchdog's `died: abandoned`; absent, it was not measured; the
two times in unix seconds), placed by rename; a write that fails is a WARN, never a failed update — from `queued` or
`resolving` through `done`, or `failed`, `restoring` and `reverted`, and it is what the console reads. `--from` names
who asked: one of `cli` (the default), `pwa`, `restore`, `rollback`, `watchdog` or `rollout` — `restore` is the automatic
restore's own word, spoken only as arm 2's own child and refused (exit 2) if typed by hand without its parent's lock;
any other word is a usage error. Before the staged install the run records the build it replaces in `~/.ccrc/previous` (its tag and sha,
`untagged` for an unversioned build) — except when `--from` is `restore`, `rollback` or `watchdog`: that run returns
to a known build and is no new baseline. Nor is a `--force` reinstall of the running tag, or a box whose last update
never completed: a `previous` already recorded is kept. After the install and before the sweep comes
**the health gate**, bounded by `CCRC_UPDATE_HEALTH_S` (default 90 seconds): on a `server` or `both` box
`ccrc.service` is active and its `/health` (at the configured server address, loopback by default) answers the staged
`version`; on a fleet box `ccrc-agent.service` is active and stays up (on macOS, launchd's view of the same jobs). A
gate that passes under a failing doctor is still exit 3. A gate that fails restores the box, and the run exits **4**:
arm 1 flips `~/ccrc` back to a kept previous version (Versioned installs, below); failing that, arm 2 re-installs
`previous`'s tag through a child `ccrc update --to <previous> --no-gate --from restore` that runs
under the parent's lock, passing `--allow-unsigned` only when the replaced install was itself unsigned (a verified box
whose previous release ships no bundle refuses arm 2 and prints the command to run by hand); the child exiting **3** (its
own spine completed but ITS doctor FAILed) still counts as arm 2 restored, never a fall to arm 3 — arm 3 runs only when
arm 2 cannot run or its child fails outright, copying the pre-update backup back and restarting the unit — usually a MIXED tree, whose remedy is `deploy.sh`. Arm 2 never re-installs the tag whose install just failed, and it is skipped, with a line saying why, in two cases: `previous` names that tag, or the run is a same-tag rerun over a completed install of that tag — the second even when `previous` names a different, restorable release. Arm 3 then runs. The staged sha decides whether arm 3's tree is MIXED: a staged sha that differs from the running stamp's is MIXED, whatever the completed-install record says, remedy `deploy.sh`; on a same-tag run with the same sha, arm 3's backup is that same version's pre-update tree, and arm 3 says "same build, not mixed" only when that tree was a completed install, while a same-sha run with no completed record is a pre-update tree that may itself be MIXED, remedy `ccrc update --to <tag> --force` once the box is healthy.
`update.json` ends `reverted`, naming the arm; neither `coord.db` nor `~/.ccrc/memory` is ever restored, and the
restore does not sweep. A spine that dies before it replaces the tree changed nothing and exits 1
(`~/.ccrc/install-step` names the step it died in; a spine older than W4 writes none, and counts as after the tree
once the box's stamp has moved, else it exits 1 saying the tree's state is unknown); one that dies after is gated — a
failing gate restores it (exit 4), a passing one exits 1 and names the rerun. `--no-gate` skips the gate — the restore
child passes it — and `--detach` (Linux only, and it needs `--to`) re-runs `ccrc update --to <tag> --from <who>`, with
the flags typed beside it, as a transient `systemd --user` unit and returns at once, so a server box's update outlives
the `ccrc.service` restart it causes; `update.json` is its progress.

**Rolling back, and the watchdog.** `ccrc rollback [--to vX.Y.Z] [--detach] [--from <who>]` takes the lock and
re-installs `previous`'s tag, or the one named — a version kept under `~/ccrc-versions` is flipped back to with no
download (Versioned installs, below); any other must be a published release (a `SHA256SUMS` that answers
404 is exit 2) — as a downgrade that leaves the floor where it is, then runs the gate, then the supervisor
sweep behind the same `KillMode=process` preflight. A rollback whose gate fails is left for the operator at
exit 1, never restored over, and an `untagged` previous build is refused by name (`--to` names one). On a
`server` or `both` Linux box, `ccrc-update-watchdog.timer` runs `ccrc watchdog` every minute, for the one update
nothing else can watch — the server's own, whose updater can die with the unit it restarts. An in-flight report
older than `CCRC_UPDATE_DEADLINE_MS` (default 15 minutes) with no live lock holder is re-measured, the report
re-read under the lock so a run that moved since is left for the next tick rather than acted on stale: a box
that answers healthy and on its target has its report closed as abandoned, with what was measured, and nothing
is reverted — one healthy but off its target past `backing-up` instead has its report LEFT open, re-measured
each tick. Only a box that fails three probe samples (`CCRC_WATCHDOG_PROBE_GAP_S` apart, default 5 seconds),
whose report is past `backing-up` (the tree has moved) and whose running stamp carries a version, gets
`ccrc rollback --from watchdog`; a failing box whose tree never moved, or an unversioned one, has its report
closed as abandoned too, never rolled back. A live holder is left alone until its report is twice the
deadline old, and is then named wedged; a lock the watchdog cannot measure, it does not act on.

**Following the control plane.** With no `--to`, `ccrc update` asks one reader for this node's projection,
`~/.ccrc/update-intent` — nine lines ending `end`, times in unix seconds, its lease 15 minutes. On a fleet box
`ccd-update-sync.timer` (installed with the fleet role, Linux only) pulls it every minute from
`GET /api/updates/intent/:nodeId` with the box token and places it (mode 0600, by rename) only when the whole
document parses, carries no NUL byte and no epoch wider than 18 digits, its `desired` line agrees with its
`desired-<channel>` line, its body is under 64 KiB, and its times are seconds within a day of now; on a
`server` or `both` box the server writes it itself. The reader answers by role, and exactly one of its answers is a fallback: a box with no control
plane — macOS, or a fleet box (or one with no recorded role) whose puller timer is not installed, such as a
`deploy.sh` install — follows `stable` through `latest/download` and says so. A readable, in-lease projection
is followed (`desired`, or `desired-<ch>` with `--channel stable|dev`) and the run says that instead. Every
other answer refuses and names its remedy: an unreadable, stale or malformed projection
(`systemctl --user start ccd-update-sync.service` on a fleet box, a `ccrc.service` restart on a server box),
a `none` target (its reason is on the console's update screen), and `--channel` off the control plane. The
floor applies whichever way the target was chosen. `overlord channel` prints the projection and changes nothing —
the channel is set from the console. `update --check`'s machine line carries `caps=` (what this `ccrc` can
do) and `floor=` ahead of `state=`, and a target below the floor on a box not already `current` reads
`state=below-floor` (a `current` box keeps `state=current` — it has nothing to move).
`rollout --channel stable|dev` reads each box's own projection over ssh and pins the one tag they name (a box whose projection names none must already run that tag, or nothing moves); a box
whose floor tag sits ABOVE the pinned target — whatever its `--check` state, a box rolled back below its own
floor and reading `current` on the older tag included — stops a rollout before anything moves unless
`--downgrade` is passed, and a box whose floor file is unreadable or malformed stops it either way
(`--downgrade` and `--allow-unsigned` reach each box's update only when typed); `--from rollout` reaches only a box whose `--check` line lists `update-json` in
`caps=`, so a box still on an older `ccrc` is never handed a flag it does not know.

**Two trust roots, both named.** Everything above verifies against two things nothing on the box verifies: the
Sigstore trusted root vendored in the INSTALLED tree at `deploy/sigstore-trusted-root.jsonl` — a snapshot taken
when it was vendored, so an upstream key rotation it outlives makes it
refuse every newer bundle until refreshed (the override below, for one update; for good, `gh attestation trusted-root`
written over that file in a release PR). Doctor's `sigstore-root` check reads the newest validity start of any key in it
and WARNs `stale` past 270 days (`unreadable` when the file cannot be read; D-8388) — and a box's first
`install.sh --release`, which trusts the transport checksum alone — trust on first use — and places the verifier
every later update runs. Whoever controls the environment can substitute the vendored root through
`CCRC_SIGSTORE_TRUSTED_ROOT` — including a value set in the user manager's environment, which reaches a
`--detach` unit and the watchdog, though a value exported only in a shell does not. A separate supply-chain fact,
not a third root: the verifier's own npm dependencies are fetched from the registry, pinned by the attested
tarball's own lockfile integrity hashes, never installed from the tarball's bytes directly. Nor is the release build a root: the jobs that install dependencies and build hold a read-only token and cannot mint the signing identity, and the jobs that hold the write token and the signing identity install nothing (`server/test/release-job-boundary.test.ts`). The attested bytes are still the build's — the bundle says which run of which commit made them, not that every dependency was benign. Doctor's `provenance`
check PASSes, naming the next step, while `~/.ccrc/installed` says `unsigned`, whatever made it so (a checkout
install, that first install, or `--allow-unsigned`); the next `ccrc update` that installs a release (a newer one, or `--force` on this one) verifies it and clears the mark.
To narrow the first-install gap by hand, verify the artifact before running `install.sh`: fetch the release's
assets (with a logged-in `gh`: `gh release download vX.Y.Z --repo Synapsium-Labs/overlord`; or save the same
three files from the release page — `ccrc-vX.Y.Z.tar.gz`, its
`.sigstore.json` bundle and `SHA256SUMS`), run
`gh attestation verify ccrc-vX.Y.Z.tar.gz --bundle ccrc-vX.Y.Z.tar.gz.sigstore.json --repo Synapsium-Labs/overlord`
(gh ≥ 2.49; for a release cut before the 2026-12-07 rename, use `--owner Synapsium-Labs` in place of `--repo Synapsium-Labs/overlord`, which the certificate of an older release does not name; the box's own verifier is stricter, also pinning the signing workflow —
`release-main.yml@refs/heads/main`, or `release.yml@refs/tags/<tag>` for a hand-cut tag), check the tarball
against its own line of `SHA256SUMS` (compare `sha256sum ccrc-vX.Y.Z.tar.gz`, or `shasum -a 256` on macOS, with
that line's digest; `sha256sum -c` opens every path the file names), then install that tag —
`install.sh --release vX.Y.Z` fetches and checks its own copy against the release's `SHA256SUMS` again, so
this narrows the first-install gap rather than closing it.

**Settings, the update line and release pushes (update-management W3).** The fleet header's **Settings**
door opens `/settings`, which reads `GET /api/updates` once a minute and whenever the page is shown again.
Updates: the fleet's channel (stable or dev); auto-install (off; stable releases only and every release on
my channel — the latter two disabled, naming the nodes, until every node lists `update-gate`); **Check
now** (`POST /api/updates/refresh`); and the catalogue line — how long ago GitHub was last reached, amber
with the reason when it could not be, `never checked` until the server's first poll since it started, and
never "up to date" while nothing was reached. Then the release list (newest first by version; `verified`
only when a node runs that tag and its bundle verified — a listed bundle alone reads `bundle listed`;
notes as plain text, never markup) and the node inventory (what each node runs and should run, its request
and its state; **Ack** returns a settled node to idle and clears its request and refusals). Every control
that would move a node — Install, Roll back, Update, Update all — opens one confirm sheet
(below); while a node halts the fleet, Install and Update are disabled under a line naming the nodes
to Ack first, as Update all is.
A red banner warns when the sign-in gate is off and the page was reached over a non-loopback
address. A **Box token** card follows, read from the same answer's `boxToken` field: the current value's
generation and age, the last rotation, the state (idle, rotating, grace, held with the server's reason,
failed with its word), whether a rotation is owed and why, whether the fleet confirmed the current
generation, its transport (`http` said as unencrypted), the previous and retired values still presented, the
proof that the retired value is refused, a boot recovery, a token-file finding from the last re-read, an
alert after three failures in a row or a stall (a failed mint, a rotation owed for a day), and **Rotate now**
(`POST /api/token/rotate`, session-only). The services Overlord works with have a section of their own,
**Integrations** (`/settings/integrations`), with three cards. **Linear** (#1444): the Linear keys Overlord holds, one per
workspace, each row with its workspace's name, teams, key tail and last check, **Add a workspace** to add a key, and
the older single key as a legacy row; every session reaches Linear through these keys alone, by way of `ccrc-api
linear` (below), and never signs in to Linear itself. **Project linking** ("Linking PRs to Linear", below). **GitHub**, which
is read-only: Overlord holds no GitHub key and reaches GitHub through the GitHub CLI signed in on the fleet box, and the
card says when GitHub last answered that box, or that it refused its sign-in, from the visibility readings the project
list already carries. Settings then has
a further section, **Notifications**: the push bell for this browser (the same
toggle as the fleet header's) and **Release notifications** — `on my channel`, `stable only` or `off`, written
as the fleet intent's `notify` through `POST /api/updates/intent`. Settings' **Automation** section carries a
**Stall watch** card (stall-watch-settings W2), read and written through `/api/coord/stall-watch` by a poll of its own, once a minute and
whenever the page is shown again. It shows the watch's level now, what it does and where it comes from (following
the fleet box's files, chosen here, or chosen but held back by the fleet box's kill switch or strict mail gate), the
next step and what it waits on, and the notice counts for the last 48 h, sent and shadow, on runs only. Its two
controls are the **Level** — `Follow the fleet box's files` (the default, today's behaviour) or one of six levels,
each including the ones below it: `Off`, `Log only`, `Check silent workers`, `Alert coordinator and you`,
`Deliver mail to busy sessions`, `Everything` — and the **Quiet time before a worker check** (built-in 2 h; 30 min
to 12 h in 30 min steps), which also times the pushes about a dialog left open. The checked option is the stored
answer, never the tap. The server answers 409, with what the write would do, to any write that would turn something
on, leave the further checks, or move the quiet time below what it was, and to every write
while the fleet box's files cannot be read; the card opens one confirm sheet from that answer, and **Set**
re-sends the write with the server's key, so nothing is written until the operator has confirmed what the server
will do. The choice is one row in `coord.db` and applies to the whole fleet. It never overrides
`stall-watch-disabled`, `mail-disabled` or `mail-gate-strict`; a lost row, or a field of it that cannot be read,
means the files and the built-in quiet time.
A server without the route shows the card as not available. Automation also carries a **Temp root
collector** card (child-reclamation wave 10), read and written through `/api/coord/collect-lane` by a poll of its own. It
shows only what the server decided and counts nothing itself: the collector's state now (live, shadowed, stopped by
the cleanup pause, safety-stopped, not running, or unknown fleet), what armed it (Settings, the fleet box's legacy
file, both during the handoff, or neither), whether that file's retirement is recorded, and the would-collect and held
counts. Live opens a confirm sheet from the server's 409, naming the fleet node, how fresh its measurement is and both
capabilities, and **Set Live** re-sends the write with the server's key; a stored Live for another node, or a database and
journal that disagree, offers **Confirm Live again**. Off stays disabled until the file's retirement is recorded, and
Automation's **Cleanup pause** card offers **Pause all cleanup**, which stops child reclamation, archived-workspace
expiry, the dead-coordinator lane and this collector; Resume stays on `/runs`. A server without the route shows "Not available on this server."
In remote mode the foot of the fleet screen always
carries `BuildLine`: `fleet <version> · server <version>`, read from the node inventory. A side reads
`unversioned (<sha>)` for a stamp with no tag and adds `dirty` for a dirty tree; it is amber unless the side
is a clean versioned release, and `—` when that node's stamp cannot be stated (never measured, unread, or the
node unreachable). On every screen at a desk, and on the fleet screen below 900 px, one quiet update line
(`↑ vX available`, a door to Settings › Updates,
its title `vX is out on <channel> — …`) and a `→ vX` on that node's side of `BuildLine` appear while a measured
node with a channel, whose stamp was read, that is not a macOS node, has a newer desired tag; the line also waits
until GitHub has answered since the server started. Refined shows it as a row under its bar at a desk, Instrument
in its status bar, and both as a row below 900 px. Its × hides the line on that device until a newer release waits;
Settings › Updates, `BuildLine`'s arrow, the push and the halt banner never read that dismissal. While a node
halts the fleet (below), a halt banner names each halting node — `<label>: <state> (last tried <target>) —
<detail>` — with that node's own **Ack** in place, the same Ack as its row in Settings, which reads **Acked**
after a clean ack until a poll shows a new lease; Update all, in Settings › Updates, is disabled meanwhile, under
a line naming the nodes to Ack first. The amber banner for
two boxes on different builds names its remedy from the same rows: while a halt stands, the halt banner's
Ack first, then whichever of the next two would apply; when auto-install is on and would move every lagging
box, so that every node ends on one release tag, the console's own move, followed in Settings; otherwise —
no inventory answer, a lease that cannot be read, or a poll that failed since the last answer —
`ccrc rollout` from the deploying machine, or `ccrc update` on the lagging box, fleet box first. A `server`
or `both` box sends at most one Web Push per release tag,
for the newest tag its release-notification setting (on my channel, stable only, off) selects, recorded in
`coord.db` before it is sent: a restart never repeats it, a failed send is not retried, and a tag every
measured node already runs is recorded without a push. It has no session, so an open app does not suppress
it; tapping it opens `/settings`.

**Moving a node from the console (update-management W4, server side).** Install and Roll back on a release, Update and Roll
back on a node, and Update all in Settings › Updates each open one confirm sheet that names the nodes the move takes,
fleet first, and sends `POST /api/updates/apply` (`{nodeId}` or `{all: true}`, with an optional `tag` — without one, the node's
desired tag) or `POST /api/updates/rollback` (`{nodeId}`, with an optional `to` — without one, the node's previous version).
Both are session-only: the box token never moves a node. A single-node move the dispatcher would refuse answers `409` with its
word in the same request (not newer, an unread stamp or floor, halted, the node's own lease busy, a missing capability, an
agent that predates the op, an unknown or refused tag, a rollback to a release the catalogue lists no provenance bundle for on
a verified node, no previous version, no desired tag); `{all: true}` always answers `202`, writing a request only for a node
the tag takes forward and the dispatcher could move, and naming every other live node as skipped, with its word. A node whose
own lease is still running gets its request beside that lease, listed in the answer's `queued`, when the tag is not older
than that lease's target: the settle keeps a request written after the lease started for an update newer than the lease's
target, and the node moves to it next (D-7678, D-7688). A request for the lease's own target is queued too and cleared by
the settle, so a fleet move that auto started still makes the server follow (D-7690). A tag older than the running lease's
target is skipped `not-newer`. A node that is itself halting is
skipped. While a fleet node is busy or halting, every server-role node is skipped `waiting-for-fleet`; a halt caused by another
row still writes the request, and the sheet says each `halted`
skip, even of a node it did not list, in the `halted` sentence, which names both places the Ack is. What is written
is a **request** on the
node's row, never a command. On a `server` or `both` box the dispatcher reads the rows after every inventory sweep, every
intent write and every request write, and moves at most one node at a time across the fleet: fleet-role nodes before
server-role ones, and the server node waits while any fleet node's request is outstanding. When a fleet node's requested
update lands (its lease settles from `done` with the stamp at the tag — a failed doctor still moved the box), every idle
server-role node with no request and a floor below that tag is requested the same tag, so the server follows the fleet as
`ccrc rollout` does; one the dispatcher would refuse is noted on its row instead, and each is a move-feed row (D-7679). A
`failed` or `reverted` fleet move never follows. With the fleet ahead and nothing standing on the server, the skew banner offers
**Update the server to <tag>**, a single-node move through the same sheet (D-7680). An `apply` naming a tag the catalogue
does not list yet runs one catalogue poll first, inside the refresh route's own interval (D-7681). A fleet node is moved over the agent
link by the `update` op, which only an agent that advertises it in its ready frame is ever sent (an older agent's node is
refused `agent-predates-update-op` until that box is updated by hand). The agent answers `busy` while a run is in flight (its
report's writer alive, or no readable pid) or the lock is held; otherwise it runs `~/.local/bin/ccrc update --to <tag> --detach
--from pwa`, or `rollback` in place of `update` — two fixed argument lists with the tag the only word that varies, outside the
exec whitelist — and answers `accepted` once the detaching parent has exited 0 (killed at its bound it answers `accepted` too
if it queued or cannot be attributed). The server node is spawned the same way on its own box, after the same `busy` check.
`accepted` only holds the lease (the row reads `pending`): it settles on the node's own report naming the tag, confirmed by a sweep that
measures the target, and a request for the tag a node already runs is settled without a move. A refusal releases the lease in
the same turn and never consumes the request — `busy`, or a link that was down before the op left the server, returns the row
to `idle`; a link that fails after the op was handed to it holds the lease until the node's own report of the run settles it or
the deadline fails it, because the node may already have started the run — while a spawn that fails, a tag or kind the agent
refuses, or a `bad-request` from an agent that advertised the op fails it; a capability refusal takes no lease, is noted on the
row and waits. A `failed` or `reverted` row **halts** every further move until **Ack** (`POST /api/updates/ack`) returns it to
idle and clears its request and refusals; a `provenance:` verdict on a release does not halt (the row keeps `failed` and that
detail), and the node moves on to the next release eligible for it. A lease is failed `deadline` once `CCRC_UPDATE_DEADLINE_MS`
(default 15 minutes) has passed since the later of the dispatch and the node's last report, and at all events four deadlines
after the dispatch; that halts too. With `auto` on (`stable` only for a node on the stable channel), the dispatcher moves a
node to its desired tag with no request, and refuses a node whose `ccrc-caps` lacks `update-gate` at that moment, whatever the
intent route admitted. A macOS node lists no `detach` capability (`--detach` is Linux-only), so the console offers it no move
and the dispatcher refuses one; `ccrc rollout` stays the path when the console itself is down.

**Versioned installs, and rollback by flip.** A box keeps each release it installs as a tree of its own under
`~/ccrc-versions/<name>/` — the release tag; `untagged-<the first twelve hex digits of its sha>` for a checkout that
is its own repository's top level, or an unversioned build; `unstamped-<twelve random hex digits>` for a tree whose
identity cannot be measured — and `~/ccrc` is a symlink to the one that runs, so the launcher, the units, the plist
and doctor all resolve through it unchanged. An install places the new tree beside the running one, runs `npm ci`
there, and only then points `~/ccrc` at it in one rename (GNU `ln -sfn` then `mv -fT`; on macOS python3's
`os.replace`, so `overlord install` there needs the Xcode Command Line Tools). A reinstall of the name already running
writes in place, and a kept version (its record present and its digest matching) run from its own directory
copies nothing and runs no `npm ci`. A
symlink or a non-directory standing at a version's name is refused before anything is written. Every completed
install keeps a copy of the box's stamp and install record inside its version directory, and a digest of the
version's bytes (`.ccrc-digest`, written before the record; `node_modules` excluded, because `npm ci`'s output is not
stable bytes); a flip back restores the stamp and the record. "Kept" means the record is there AND the digest still
re-measures equal: `deploy.sh`, a pre-W6 `ccrc` run from a kept version, or a restore copy that changes the bytes
makes the version read written through, so no flip returns to it and the install that would have trusted it runs
`npm ci` in place instead.
A box whose `~/ccrc` is a real directory is migrated once: the new tree is placed fully, the old one is moved to
`~/ccrc.migrating`, the link is placed, and `~/ccrc.migrating` is removed only after a gate passes — `ccrc update`'s
or `ccrc rollback`'s health gate, or a plain `overlord install`'s own doctor when that install can take
`~/.ccrc/update.lock` itself (an update's staged install cannot, and leaves it to the update's gate). A staged spine
of this layout that dies while `~/ccrc` is still the real directory replaced nothing: the run exits 1 and runs no
restore arm. The first move onto this layout is made by a box's older updater: one that holds that lock has a gate
that knows nothing of the migration, so the old tree outlives that run and goes at the next one, while one older
than the lock leaves it to the staged install's own doctor; `--no-gate` keeps it too. A crash between the move and
the link leaves `~/ccrc.migrating` and no `~/ccrc`, where the launcher cannot run: the placed version's own
`bash ~/ccrc-versions/<name>/ccd/ccrc install` completes the link from `~/.ccrc/migrating-to` before it does
anything else, and refuses, naming both by-hand remedies, when that record is missing or names no placed version.
With the previous version kept, a failed gate's restore tries arm 1 first: it flips `~/ccrc` back, restores that
version's stamp and record, re-runs its own install spine (the executables, hooks and units, with no download) and
runs the gate once more, falling to arm 2 only when there is no kept version or that fails. `ccrc rollback` to a
kept version makes the same flip, spine and gate, and asks the release host nothing: below the floor if need be, the
floor itself never lowered, and exit 3 when the kept spine's doctor fails after the gate passes; a bare one checks
`previous` against the layout before it trusts it, and admits the one disagreement a killed update leaves (the link on
the new version, the stamp on the old build, no install record, the old build kept) to a flip and nothing else
(D-3466). A staged release older than this layout is first given a
directory named for its own tag to write into, and `~/ccrc` goes back to the version it named when that spine dies
before replacing anything. A staged spine that dies having replaced nothing, of any age, has the run put back what
it cleared before it: the caps file, and the install record only when it was a completed install of the running
build's own sha, provided `~/ccrc` names the tree it named before (D-3462); neither comes back for a marker-less
spine whose stamp did not move, or when a legacy flip-back failed. Arm 3's MIXED tree loses its kept record, so no
flip returns to it. `overlord versions` lists the kept trees (`*` marks the one `~/ccrc` points at; `written-through` marks one whose
bytes are no longer the kept ones, and `unmeasured` one `ccrc` cannot show to be complete — for example kept before digests existed, its tree or digest unmeasurable, its
`ccd/ccrc` or its role's build missing, or its kept stamp missing, unparseable or naming another tag; neither changes a prune verdict). After an install or update whose
gate passes, and by `overlord versions --prune`, the trees nothing needs are removed, each by a rename to a dot-name first: never the one `~/ccrc` points at, `previous`, a
tag this node's projection names, or a version a running unit's command resolves to, and beyond those the newest `CCRC_VERSIONS_KEEP` (default 3) complete trees
stay. An input that cannot be read prunes nothing (a `CCRC_VERSIONS_KEEP` that is not a whole number from 0 to 9999, or that `ccrc.env` names on a line the reader cannot take, is one), a dead process's `.pruning-`/`.incoming.` leftover is swept once per prune, and only `--prune` removes an incomplete tree. `deploy.sh` still
pushes its tree through `~/ccrc`, into whichever version directory that points at.

**The `ccrc` verbs at a glance** (`ccrc --help` has each one's full text; exit 0 is success, 1 the tool ran
and the answer was bad, 2 a usage error — `update` adds 3 and 4, and `rollback` and `rollout` add 3, above):

| verb | does |
|---|---|
| `install [--role server\|fleet\|both]` | converge this box from the shipped tree, then run doctor (above) |
| `doctor [--fix]` | one PASS/WARN/FAIL/SKIP line per check, each non-pass followed by its remedy; `--fix` cures the checks that know how |
| `status`, `version` | what this box is (its build, role, services, sessions and whether the two boxes agree); the build it runs — both read-only |
| `update`, `rollback`, `versions`, `channel`, `rollout`, `watchdog` | this section |
| `backup`, `logs`, `uninstall` | the maintenance verbs, below |
| `settings [--json] [--write]` | what each of the 70 settings a fleet or server node reads resolves to on this box (the test box's own 28 are left out), shown by display class, with the backups and free disk; read-only ("Seeing a box's settings", below) |
| `coordination-snapshot validate\|restore\|recover` | classify a backup's coordination snapshot, restore it as one set, finish an interrupted restore; exits 0 (`v1`, `legacy`), 1 (`none`, `thinned`), 2 (`invalid`), 70 (usage or a helper that cannot run), below |
| `expose duckdns\|byo\|ip\|status` | a public name and a certificate ("Exposure", above) |
| `passwd` | set or rotate the PWA passphrase ("The session gate", below) |
| `auth on\|off` | turn the console's sign-in on or off on a box used only at localhost: writes or removes the four localhost lines in `ccrc.env`, restarts `ccrc.service` and proves the result ("The session gate", below) |
| `adopt`, `wrappers` | rediscover the roster from `~/.local/bin`; write the wrappers the roster marks generated ("Accounts", below) |
| `account <subcommand>` | connect, check and remove account lanes: `add`, `candidates`, `check`, `credential`, `declare`, `disable`, `enable`, `remove`, `roster` |
| `memory [--apply]` | census each project's memory, then converge it into one store ("One memory store per project", below) |
| `models <id> <subcommand>`, `models refresh <id>\|--all`, `models litellm <id>` | a lane's model-class registry, and the provider catalogue it is classified against |
| `codex start\|stop\|status\|login <id>`, `codex switch <id> litellm\|direct` | a Codex lane's tiers: its LiteLLM gateway and shim in `litellm` mode, its bridge alone in `direct` mode; `switch` moves the lane between the two ("A ChatGPT/Codex lane", below); refused on a server-role box |
| `token sync\|probe` | the box token's fleet side: `sync --from agent` is ccrc-agent's token-sync op (a one-time code on stdin, trade for the new value, write `~/.cc-secrets/ccrc-mail.token`, prove it with one call); `probe --file <path> [--url <base>]` presents a file's value once and prints only the HTTP status and accepted, refused or unmeasured |
| `restamp <file>` | re-stamp a file carrying a `ccrc:generated` marker after its body changed; for `ccd/session-hook.sh`, regenerate its generated helpers region from `ccd/ccd`; `ccd/ccd` itself is refused (its stamp is written at install time) |

**The maintenance verbs.** `overlord backup` runs update's backup step standalone (same set, same directory shape, pruned
to the newest `CCRC_BACKUP_KEEP` (0 to 9999) timestamped dirs, default 10 — never the backup it just made, a dir named
at or after the second it began, or the newest earlier tree backup, the newest earlier valid coordination snapshot and the
newest earlier one that holds data (each chosen on its own, so a newer snapshot of an empty box never evicts the last one
with data; `deploy/coordination-snapshot.mjs` decides what is valid, and a classifier that cannot run or answers out of
its table prunes nothing and says why), and nothing at all, exit 0 (1 after a setting refusal, D-6590), while another ccrc run holds `~/.ccrc/update.lock`, `flock` is missing or
the lock cannot be measured; hand-made siblings are never touched), as update and rollback do after a passed gate.
After its prune, and only an update or `overlord backup` (never a rollback by flip, which takes no backup; a rollback by re-install thins as the update it runs), the run thins the coordination
data set (D-6346): of the backups that carry one, the newest `CCRC_BACKUP_DATA_KEEP` keep it, counting this run's own first, and
every older one loses its `coord.db`, delegation journal, checkpoint and manifest and keeps the rest (its code, `memory/`, the
units). The knob is a whole number from 2 to 9999, default 3, read as every Overlord setting is (below); `0` and `1` are
refused, and an invalid value, or a line naming the knob that the reader does not take, stops the thinning only, while the
count prune still runs (D-6590). A `ccrc.env` that is there but cannot be read at all stops each keep it is read for
(a keep set in the environment is never read from the file), and each says so. Read as bytes, after its leading spaces and
tabs, a line is skipped when it is a comment (`#` or `;`) or another key's `[export ]NAME=`, read when it begins
`CCRC_BACKUP_DATA_KEEP=`, its value taken as systemd's `EnvironmentFile=` takes it (spaces and tabs around it trimmed), and
refused when it names the knob as a whole word any other way, `export CCRC_BACKUP_DATA_KEEP=` included; a line holding a CR
past its lead is never skipped, a file holding a NUL byte cannot be scanned, and a file that names the knob on a line that could
assign it (a comment line counts only when a CR sits inside it, D-6604), but that the box's model of systemd cannot decide (a value a quote or a backslash carries across lines, a CR that leads
a line or sits inside one, a non-ASCII byte in an assignment, the last two on any line of the file, not only the knob's own) refuses too: unmeasured is not unset (D-6365). On Linux a `ccrc.env`
that names the knob only on comment lines with no CR inside them, or not at all, reads as the default, whatever else it holds
but a NUL byte, since systemd cannot set it from that file; on macOS,
whose launchd job sources the file with bash, one the model cannot decide still refuses (this knob alone; every other setting reads the Linux rule there). A data set that reads as damaged is never thinned, and its bytes stay as evidence (D-6364); past the count
a dir is read on presence and size (a `coord.db` with no manifest is also opened for its header and tables), so damage of the
same length there is not seen (D-6350, D-6364). On an update, `thin` also works to a time budget inside the console's deadline:
it starts no full verification that could not finish in time, leaves the rest for the next update and exits 0 unless a dir was refused (D-6464). The newest data set from
before a schema migration (a `coord.db` `user_version` lower than the newest kept set's) is kept as well, one at most, so the
snapshot an older build's by-hand restore needs survives a failed migrating update (D-6358). A thinned dir holds
`coordination-thinned.json`, written before anything is deleted, which says when, by which verb and by which rule;
`overlord coordination-snapshot validate` calls it `thinned`, not damaged. The update that first installs this retention cannot thin (it
runs the previous tree's prune), so a box's first thinning is its next completed update or `overlord backup`.
Each backup dir also holds the delegation journal and checkpoint (`delegation-events.log`, `delegation-checkpoint.json`)
and the manifest that describes them with the `coord.db` snapshot (`coordination-snapshot.json`), written last, after
every member is durable. `overlord coordination-snapshot validate|restore|recover` classifies such a dir, replaces the live
journal, checkpoint and `coord.db` (with its WAL and SHM) from a valid one as a single set — only with `ccrc.service`
measured inactive, asked again once its marker is durable — and finishes an interrupted restore from that marker; delegation
recovery refuses to run while the marker stands, and so does the server's boot (it exits 1 naming `recover`). Its exits are
`validate` 0 for `v1` and `legacy`, 1 for `none` and for `thinned` (a backup whose data set the retention dropped, D-6346), 2 for `invalid`, and 70 for a usage error or a helper that cannot run (SQLite included); `restore` refuses a `thinned` source as `source-thinned` (exit 2); `restore` and `recover` 0 done, 1 failed, 2 refused before any live change (an invalid source, a pending earlier restore, an unreadable marker, a missing `~/.ccrc`, a running or unmeasured service, a held update lock), 70 usage or a helper that cannot run. A restore that is rolled back puts the old set back whole: any file it did not place and that is not old is moved, never deleted, into `~/.ccrc/coordination-restore.foreign/<id>/`, and the report names it (exit 1, or 70 when the failure was the helper's own); a rollback that cannot finish says so and keeps the marker and stage for `recover` (`recover` exits 1; `restore` exits with its original failure's code, 1, or 70 when that failure was the helper's own).
Rollback arm 3 never copies the sidecars back: they are authority a running server wrote since the backup. Capture refuses a
journal or checkpoint that does not validate, so `overlord backup`, `ccrc update` and the fallback deploy stop on a damaged journal. A torn tail is not damage: the server cuts it off its own journal, keeping the bytes in `~/.ccrc/delegation-events.torn/` and saying so in its log and in `/api/fleet/health`'s `delegation.lastTailHeal`;
capture, which never writes the journal, leaves it out of the snapshot (`delegation.journalTailOmitted` in the manifest, one warning line) and succeeds.
`overlord logs [-f] [-n N]` is `journalctl --user` against this box's own unit (`ccrc.service`, or `ccrc-agent.service`
when the recorded role is `fleet`) — on macOS it tails the LaunchAgent's `~/.ccrc/logs/<label>.log`, with `-f`/`-n`
passed through. `overlord uninstall` takes the box off Overlord and leaves reinstall safe: it refuses while live sessions
exist, and while an update holds `~/.ccrc/update.lock` or that lock cannot be measured (`--force` passes both;
D-3453), removes the units (every enabled `ccrc-codex-usage@<id>.timer` disabled first, while its template is still on
disk; another tool's `ccgpt-usage@` units are never touched), Overlord's own hook command from settings.json (per-file
backup; each entry keeps its matcher and every other hook), marker-verified wrappers only, Overlord's own artifacts inside
`~/.cc-sessions` file-by-file, `~/ccrc`, a staged `~/ccrc.new` link (D-3452), every kept tree under `~/ccrc-versions`
and a leftover `~/ccrc.migrating`, and the installed executables — and preserves `~/.ccrc` (less the node's
install-state files — `installed`, `node-id`, `ccrc-caps`, `floor`, `previous`, `install-step`, `update.json`,
`update.lock`, `update-intent`, `migrating-to`, `box-token-generation`, `token-sync.json` — which leave with the
tree), `~/.cc-secrets/ccrc-mail.token` (never touched), the registry rows and operator switches,
worktrees and `~/ccrc-backups`, printing (never running) the keep-aside restore commands. `--purge` additionally
removes `~/.ccrc`'s config (roster, identity, `ccrc.env`, `build.json`, …) and `~/ccrc-backups` — but **preserves
`~/.ccrc/memory`** (every project's durable memory, the sole live copy since `overlord memory --apply`;
a session's prose is not configuration) unless `--purge-memory` is also given, which extends `--purge`
to remove it too; it likewise preserves `~/.ccrc/history` (the session-history store: verbatim session text, which Claude Code's retention may already have deleted elsewhere) and the `~/.ccrc/history-*` operator files, which only `--purge-history` (refused without `--purge`) removes, and `--purge-memory` never reaches them; never worktrees, never tmux state. It also removes graphify's skill from every rostered home,
Overlord's `~/.local/bin/graphify` link and the Codex runtime under `~/.ccrc/runtime/codex`, and stops any Codex lane
tier it can prove is that lane's own. It leaves, for you to remove by hand, Overlord's five skills — `skills/ccrc-coordinator`,
`skills/ccrc-worker`, `skills/ccrc-reviewer`, `skills/ccrc-history`, `skills/ccrc-linear` — in each account home, and
the `ccrc-ddns` units `overlord expose duckdns` installed, whose timer keeps re-pointing the DNS record (after
`--purge` removes `~/.ccrc/exposure.env` it fails every five minutes instead —
`systemctl --user disable --now ccrc-ddns.timer` first).

**Overlord's own settings.** Nine values decide what Overlord keeps or removes, how long it waits before judging an update, where
it fetches a release from, whether a step runs at all, and how much memory and swap the box's sessions may hold together:
`CCRC_BACKUP_KEEP`, `CCRC_BACKUP_DATA_KEEP`, `CCRC_VERSIONS_KEEP`, `CCRC_UPDATE_HEALTH_S`, `CCRC_UPDATE_DEADLINE_MS`,
`CCRC_RELEASE_BASE_URL`, `CCRC_MODELS_ADVANCE_BUDGET_S`, `CCRC_SESSION_SLICE_MEMORY_MAX` and
`CCRC_SESSION_SLICE_SWAP_MAX` (the last two are the session slice's limits, see
[Memory guardrails](#memory-guardrails-linux)). `deploy/ccrc.env.example` documents each, with its default and range. Overlord takes each
from its process environment, else from `~/.ccrc/ccrc.env`, read by name as systemd's `EnvironmentFile=` reads a line and
never sourced, else the default. A console-driven update, the update watchdog and the models timer run with no shell of
yours, so the file is where a lasting setting goes. A line Overlord cannot read stops only the act that reads it: the backup
keep stops the count prune and the data keep the thinning (D-6590), the deadline lets no verification start this run past
the keep-set's first (D-6591, D-6592), the health gate waits its default 90 seconds (D-6593), the release base stops the
update before anything on the box changes (D-6594), the models budget turns the advance step off for that run (D-6595),
the versions keep stops the versions prune while `overlord versions` still lists (D-6596), and a slice limit keeps the
value its installed `limits.conf` already carries (its default, 24G or 6G, only when nothing is installed yet) with a
WARN while the install or deploy goes on, so one typo never shrinks a box tuned above the default
(D-7296). The pane scope's three limits, `CCRC_PANE_SCOPE_MEMORY_HIGH`, `CCRC_PANE_SCOPE_MEMORY_MAX` and `CCRC_PANE_SCOPE_SWAP_MAX`
(each session's own cap, which a new pane's scope takes at the cap timer's next pass, since that timer caps only scopes still
uncapped, and read below `ccrc.env` from the file sizing derives from the machine, which `overlord sizing` shows and
`overlord sizing apply` adopts), keep their built-in values when a line cannot be used. When `ccrc.env` cannot be
read at all (unreadable, or holding a NUL byte), every act that reads a setting from it refuses, or falls back as its
own text says (the health gate waits its 90 seconds; the watchdog uses the largest reading it could decide), and each
says so. Two causes are model-wide too: a non-ASCII (UTF-8) `NAME=value` line, and a line with an inner CR. Each refuses
every setting the file names on an assignment-capable line, whichever line the fault sits on, while a setting the file
does not name may still read its default. The thinning's time bound takes the smallest reading of
`CCRC_UPDATE_DEADLINE_MS` the server may hold (the environment, `ccrc.env`, and `~/.ccrc/exposure.env`, which the server
reads too), and the watchdog the largest (D-6591, D-6602). On macOS a file the box's model of systemd cannot decide
refuses only the settings it names, and `CCRC_BACKUP_DATA_KEEP` always (D-6587). `overlord doctor`'s `box-settings` check
reads `ccrc.env` alone and names a line the reader refuses (D-6599); it prints a setting's value only when the setting's check passes
and the value fits the Box settings view's envelope, and otherwise `KEY (refused: <words>)` or `KEY (wider than this view
records)` (D-7909, D-7918). Eight more are `ccrc test`'s (see **Test
containment**): `CCRC_TEST_SLICE_MEMORY_MAX`, `CCRC_TEST_SLICE_SWAP_MAX`, `CCRC_TEST_SLICE_CPU_WEIGHT`,
`CCRC_TEST_SLICE_CPU_QUOTA`, `CCRC_TEST_SLICE_IO_WEIGHT`, `CCRC_TEST_HEAVY_SLOTS` and `CCRC_TEST_WIDE_FILES` hold for
the whole box, so they are read from `ccrc.env` alone (the reader's `file` mode), and `CCRC_TEST_PRESSURE_MAX` the same
way as the rest; a value that is not its shape keeps its default and warns.
Twenty-three are the graph sweep's (graph revision 2, D-7348; see **The sweep** under "Graph layer"): `CCRC_GRAPH_STORE`,
`CCRC_GRAPH_SOURCE_REF`, `CCRC_GRAPH_REPOS_EXCLUDE`, `CCRC_GRAPH_REFRESH_SECS`, `CCRC_GRAPH_FETCH_SECS`,
`CCRC_GRAPH_FULL_REBUILD_SECS`, `CCRC_GRAPH_INCREMENTAL_MAX_FILES` (box-wide default 0: every refresh is a full build,
OA-GR2, D-7634), `CCRC_GRAPH_FULL_FAIL_MAX`, `CCRC_GRAPH_FAIL_BACKOFF_SECS`, `CCRC_GRAPH_BUDGET`,
`CCRC_GRAPH_BUILD_TIMEOUT`, `CCRC_GRAPH_SLOT_WAIT_SECS`, `CCRC_GRAPH_BUILD_NICE`, `CCRC_GRAPH_MAX_WORKERS`,
`CCRC_GRAPH_MAX_SHRINK_PCT`, `CCRC_GRAPH_KEEP_BUILDS`, `CCRC_GRAPH_BUILD_GRACE_SECS`, `CCRC_GRAPH_MIGRATE_BUDGET`,
`CCRC_GRAPH_HOOKSTATE_FRESH_SECS`, `CCRC_GRAPH_GATE_MAX_DIFF_PCT`, `CCRC_GRAPH_GATE_MAX_DENIALS`,
`CCRC_GRAPH_CARD_DIFF_LIST_MAX` and `CCRC_GRAPH_PRESSURE_MAX` (default 60, 0 off: the host pressure above which a pass
is deferred, D-7876). `_graph_knobs` reads them and `ccd/graph-resolve` checks each against its shape; a
value that is not its shape keeps its default and warns with the key, the value and where it came from, so a typo never
removes a bound. The sweep's unit sets no environment, so on the fleet box `ccrc.env` is where they go. Four are
rendered into the sweep's units by `overlord install`/`ccrc update` and `deploy.sh agent` (`CCRC_GRAPH_REFRESH_SECS` into the
timer's period, and `CCRC_GRAPH_BUDGET`, `CCRC_GRAPH_SLOT_WAIT_SECS` and `CCRC_GRAPH_BUILD_TIMEOUT` into the service's
start timeout, D-7354), so a change to them takes effect at the next update; the three read-side values reach sessions
through the store's `settings.json`, and every other key at the next pass.
Two of the fleet box's ccd-* sweeps read their settings the same way (wave 29, D-6981): `CCRC_KEEPALIVE_MODEL`,
`CCRC_KEEPALIVE_PROMPT` and `CCRC_KEEPALIVE_FRESH` (`ccd-telemetry-keepalive`) and `CCRC_USAGE_SWEEP_DAYS`
(`ccd-usage-sweep`). Their units have no shell and no `EnvironmentFile=`, so each sweep sources
`ccd/lib/ccrc-settings.sh`, Overlord's own reader generated from `ccd/ccrc` and placed at `~/.local/libexec/ccrc`, and a line
in `ccrc.env` survives a reboot. A line that reader refuses, or a value a sweep cannot use, stops that sweep's pass with a
line naming the setting, where it came from and what was refused; a server-role box runs none of these sweeps.
The test box's 44 settings (D-7403, D-7451; see **The test box**) are box-wide, so each is read in `file` mode only
(an environment value is ignored, with a warning), checked against its shape, and kept at its default with a warning
naming the file when it is not that shape. Sixteen are the fleet host's, read from `~/.ccrc/ccrc.env`: `CCRC_TESTBOX_URL`, `CCRC_TESTBOX_TOKEN_FILE`, `CCRC_TESTBOX_GIT_URL_BASE`, `CCRC_TESTBOX_GIT_KEY`, `CCRC_TESTBOX_UNTRACKED_FILE_MAX`, `CCRC_TESTBOX_SNAPSHOT_MAX`, `CCRC_TESTBOX_STATUS_DEADLINE`, `CCRC_TESTBOX_RECONNECT_DEADLINE`, `CCRC_TESTBOX_LOST_RUN`, `CCRC_TESTBOX_QUEUE_LIMIT`, `CCRC_TESTBOX_QUEUE_WAIT`, `CCRC_TESTBOX_BUDGET`, `CCRC_TESTBOX_DENY_GLOBS`, `CCRC_TESTBOX_POLL`, `CCRC_TESTBOX_FALLBACK_INSTALL` and `CCRC_TESTBOX_TIMES`. The Test box card may also write these sixteen, and these
alone, into `~/.ccrc/testbox.env` (D-8166), which Overlord's one reader reads after `ccrc.env` and only for a key `ccrc.env` does not name;
its lines are read by the same rules as `ccrc.env`'s, so a line it cannot decide refuses that key alone, and a value from it
reads as `file`. The other
thirty-two are the test box's own, read on the box from its root-owned `/etc/ccrc-testbox/ccrc.env` alone
(`deploy/testbox/ccrc.env.example` documents them): `CCRC_TESTBOX_RUNS`, `CCRC_TESTBOX_WORKERS`, `CCRC_TESTBOX_RUN_TMPDIR`, `CCRC_TESTBOX_RUN_MEMORY_MAX`, `CCRC_TESTBOX_RUN_SWAP_MAX`, `CCRC_TESTBOX_RUN_CPU_QUOTA`, `CCRC_TESTBOX_ROOT`, `CCRC_TESTBOX_REPOS`, `CCRC_TESTBOX_FETCH_EVERY`, `CCRC_TESTBOX_RETENTION`, `CCRC_TESTBOX_PRISTINE_KEEP`, `CCRC_TESTBOX_PRISTINE_RETRY`, `CCRC_TESTBOX_REPORT_MAX`, `CCRC_TESTBOX_TOOLS_DIR`, `CCRC_TESTBOX_OS_MIRROR`, `CCRC_TESTBOX_EGRESS_ALLOW`, `CCRC_TESTBOX_PUSH_USER`, `CCRC_TESTBOX_ENV_FORWARD`, `CCRC_TESTBOX_RUN_USER_PREFIX`, `CCRC_TESTBOX_REGISTRY_PROXY`, `CCRC_TESTBOX_REGISTRY_UPSTREAM`, `CCRC_TESTBOX_TMPFS`, `CCRC_TESTBOX_LOG_TAIL`, `CCRC_TESTBOX_SESSION_RUNS`, `CCRC_TESTBOX_SERVICE_USER`, `CCRC_TESTBOX_LISTEN`, `CCRC_TESTBOX_SERVICE_TOKEN_FILE`, `CCRC_TESTBOX_UNIT_MAX`, and the live probes' three (D-8290): `CCRC_TESTBOX_PROBE_CONFIG_DIR`, `CCRC_TESTBOX_PROBE_SOCKET` and `CCRC_TESTBOX_PROBES_PER_DAY`, and the registry proxy cache's keep time (D-9007): `CCRC_TESTBOX_REGISTRY_KEEP`. `ccrc test --testbox-knobs host|box` prints either table, one
line per key, and is how every other reader (the fleet agent's `testbox` op, the test service) gets them.
One more is read by `overlord doctor` alone, in `file` mode: `CCRC_CARRY_COPY_WARN_BYTES`, the `carry-copies` check's warn
bound in bytes (default 10737418240, 10 GiB; see **Swap-carry copies and the dedupe sweep**).
Two are read by `ccd` at every spawn, through the same generated library (D-8121; see **Browser MCP servers, off by
default**): `CCRC_BROWSER_MCP_DEFAULT` (`on` or `off`, default `off`) decides whether a session with no `browser` route
field starts the browser MCP servers, and `CCRC_BROWSER_MCP_SERVERS` names them (default
`plugin:playwright:playwright,plugin:chrome-devtools-mcp:chrome-devtools`). A value ccd cannot use reads as its default,
with a warning on the spawn's stderr; a running session keeps what it has until its next spawn.
Four are the memory gate's (D-8122): `CCRC_WAKE_PRESSURE_GATE` (warn, critical or off; default warn) and
`CCRC_WAKE_HEADROOM_MIN_GIB` (default 3) hold the automatic wakes while the box is under memory pressure, and
`CCRC_SWEEP_BATCH` (default 5) and `CCRC_SWEEP_PRESSURE_WAIT_S` (default 300) pace the update sweep's restarts. The server
reads the first two from its own environment; `ccrc update` reads the gate level and the last two through the reader.
Two are the limit rescue's (D-8123): `CCRC_RESCUE_SOLO_JITTER_S` (0 to 120; default 15) caps the random wait before a rescue
that is the only swap in flight, and `CCRC_LIMIT_WATCHDOG_MIN` (0 to 1440; default 5, 0 turns it off) is how many minutes a
live session may show a limit sign with no swap before the fleet limit watchdog forces the rescue. `ccd` reads both in its
own process, through the settings library.
One is the admin-merge door's switch (D-8124): `CCRC_ADMIN_MERGE` (`auto` or `off`, default `auto`), read by `ccd` at each
`ccd pr-admin-merge` call; `off` closes the door fleet-wide.
When no account has measured room for a stopped session, the watchdog records that, and the console's Waiting on you page shows a
row for the session with its own two controls: Swap to… (the accounts that have room, updating as limits arrive) and Wait until
reset at the time the limit ends. Neither sends a key to the terminal.


**Seeing a box's settings.** `overlord settings` prints what each of the 70 settings a fleet or server node reads resolves to on this
box, one row each, with where it came from (the environment, `ccrc.env`, an empty `ccrc.env` line, or the default) and
whether the act that reads it would use it, refuse it or could not decide (D-6914, D-7861). The test box's own 28 settings
are left out. Every row has a display class, written once in the class table: `value` prints the value, `origin` prints a
URL's scheme and host only (the release base shows as `default`, or `custom <scheme://host>`, or `custom` alone when the
value does not reduce to one or its text has no `http://` or `https://` scheme, D-7923), `is-set` (the spec's `presence`, D12) prints only that it is set (the test-box URL, D19), and `omit` is not shown. A
refused row records its source and its check's words and never the value, wave 1's seven included (D14, D22). Every wave-2
setting is read from `ccrc.env` alone; only the backups and the updates settings keep the environment-first read (D20). The
session slice's two limits and the four graph settings that the installed units render take effect at the next
update, and that update installs a value from its own shell's environment when the shell sets one, so the card shows what ccrc.env says, which can differ from what is installed. A value that passes its check but is wider than
the view records reads as not measured (D-7909). It also counts the timestamped backups, those that still hold a
`coord.db`, their size, and the home filesystem's free space. It is read-only: it never prunes, takes no lock and
changes no setting. `--json` prints the record, and `--write` writes it to `~/.ccrc/box-settings.json` (0600), every
string redacted of userinfo and `$HOME` and cut to 480 printable-ASCII characters, a not-measured sentence in the JSON record to 240. The record is version 2; the server
also reads version 1, checks its values and origin against the same envelope (one outside it reads as not measured), drops a refused
version-1 row's value and its sentence, and bounds a not-measured sentence at 240 (D-7911). On every Linux box
`ccrc-settings.timer` runs `ccrc settings --write --from timer` every five minutes under the user manager (D-6915), so
the record shows the environment a console-driven update's detached child reads, not your shell's: a value you export
only in a shell shows in that shell's `overlord settings` and not on the card, which says which environment it read. The
server reads the record inside the inventory sweep, as an eleventh node file, and Settings › Updates shows it per node
in a read-only **Box settings** card (D-6916, D-6917): a node whose build has no `settings` cap word says so, and a
record older than 15 minutes shows its age in the warning tone. The card groups the rows by family, folds a family whose rows
are all `ok` and keeps one with a refused or not-measured row open (D17); a server-role node shows one line per fleet family,
"not used on this role", with its refused and not-measured counts (D21, D-7916). A console tab open on an older build shows a
version-2 node, or a version-1 node with a refused row, as a form it does not read until it reloads (D15, D-7912). Nothing acts on the record; every act re-reads its
setting when it runs. `overlord doctor`'s `box-settings` check still names a `ccrc.env` line the reader refuses, prints a value only when its check
passes and it fits the view's envelope (otherwise `KEY (refused: <words>)` or `KEY (wider than this view records)`), prints a
`is-set` setting as set, reads the test box's own settings without printing them, prints the release base as its origin, and
its carry-copies warning no longer quotes the value (D18, D-7918, D-7919). Its `services` check names a stopped
`ccrc-settings.timer`.

## The session gate: `CCRC_AUTH` (off by default)

The PWA and its API can be put behind a **passphrase**, with optional
**passkeys** on top. It is **off in the shipped default**, and that is the whole
deploy story: with the flag off the gate's one `onRequest` hook is a
passthrough, nothing reads a passphrase file, and the box behaves exactly as it
did before the gate existed — so the mechanism ships to a live fleet before
anyone decides to turn it on. A box that never arms it is a box anyone who can
reach it can drive, which is the pre-existing posture, stated rather than
implied.

**A passphrase on its own changes nothing; the flag on its own locks the console.**
Armed with no passphrase file, the gate fails shut — every non-exempt route answers
401 (a write or socket upgrade from a foreign origin is refused 403 first) and no
login can succeed, with one boot line saying so — until `overlord passwd` writes one
(the gate re-reads the file per request, so no restart). Arming is one
operator act with two halves, and the order is: set the passphrase, then arm the flag.

```bash
overlord passwd                   # prompts twice, echo off, 12-char floor,
                                  # writes ~/.ccrc/auth.scrypt at 0600
$EDITOR ~/.ccrc/ccrc.env          # CCRC_AUTH=on  +  CCRC_RP_ID  +  CCRC_ORIGIN
systemctl --user restart ccrc.service   # macOS: launchctl kickstart -k gui/$UID/app.ccrc.ccrc
```

At `http://localhost`, put `CCRC_COOKIE_INSECURE=on` in the same edit: Safari (WebKit) does not keep a `Secure` cookie
on a plain-http localhost origin, and the session cookie is `Secure` unless that key says otherwise, so without it a
Safari login answers 204 and the login screen comes straight back (Chromium keeps the cookie either way).

**On a box used only at localhost, one verb does all of it: `overlord passwd`, then `overlord auth on`.** It refuses unless the
passphrase file is usable, writes `CCRC_AUTH=on`, `CCRC_RP_ID=localhost`, `CCRC_ORIGIN=http://localhost:<port>` and
`CCRC_COOKIE_INSECURE=on` into `ccrc.env` (every other line byte for byte as it was, the file's mode kept), restarts
`ccrc.service`, and proves that the server answers with sign-in on; if it does not, or the run is interrupted, the file
goes back as it was and the unit is restarted again. Open `http://localhost:<port>/` exactly: `http://127.0.0.1:<port>`
is a different origin, where the console signs in and loads but every change is refused. `overlord auth off` removes those
lines (a cookie line it did not write stays, named) and proves sign-in off. Both refuse, changing nothing, on a box
reached from elsewhere (an exposure file, a Caddyfile or the ddns unit: that box arms with `overlord expose duckdns`,
`overlord expose byo` or `overlord expose ip`; a `CCRC_HOST` bind beyond loopback: bind it back to `127.0.0.1`, or arm it by
hand), on a box whose `ccrc.service` can take its bind or a sign-in key from anywhere but `ccrc.env` and the exposure
file (a drop-in, an `Environment=` line, another environment file, the service manager's own environment), on a box
whose `ccrc.service` is not, byte for byte, the unit file Overlord installs (any hand edit of it, an `ExecStart=` one
included: `overlord install --role <the role ccrc.env records>` puts the shipped file back and reloads systemd, which an
update does not do on a box already on its version; name the role, since a bare install takes role `both`), or is a
link or anything but a regular file, or is not the file systemd loaded (a unit of the same name earlier on its search
path), or has not been reloaded since it changed, while an update or rollback holds `~/.ccrc/update.lock`, and inside
a Claude Code session, without a terminal or in a fleet session's pane. Those last three are speed bumps, not walls:
`env -u CLAUDECODE` runs past the session refusal, a terminal made with `script` past the terminal refusal and an unset
`TMUX_PANE` past the pane refusal, so they stop a session that arms or disarms the gate by accident, never one that sets
out to. The hand edit above stays the route for a box behind a TLS-terminating proxy of your own, and `overlord auth off`
refuses a box whose `CCRC_ORIGIN` or `CCRC_RP_ID` holds a value it did not write: that box looks armed for another
address, and turning sign-in off there is a hand edit too. Such a box that has not yet set `CCRC_ORIGIN` looks
loopback-only to the verb; armed for localhost, it signs in through the proxy but cannot act, so run `overlord auth off`
there and use the hand edit. On a Mac (issue #3475) the verb acts on the console's launchd job when the job file is what
`overlord install` writes for this home, but for the two fields the install takes from its own moment: its `PATH` must be
plain absolute directories in printable ASCII only (no `<`, `>`, `&`, quote or backslash, no empty or relative entry)
and its `ProcessType` one of launchd's four classes. An edited job, a link, a re-saved or binary plist and a job an
older install wrote all refuse, naming the file, with `overlord install --role <the recorded role>` as the way on; a `PATH`
the verb does not read refuses with the way on that cures it, an install from a shell whose `PATH` is plain, in
printable ASCII only. launchd must hold that file as it is (`launchctl print`: its path, program, arguments and
environment). In the job's own environment block and in the lines read once, a shape the verb does not read (a key
printed twice among them, a block of a name no real print held, or a second block of one name) refuses as not measured.
Of the print's other blocks only the inherited environment is read, and only to refuse: a key of the verb's there whose
value is not the one the verb proved refuses. Every shape a held newline would make rests on whether a real print
escapes a newline in a value, which nobody has measured. The caller's launchd domain must set none of the verb's keys
and no `BASH_ENV`, and `ccrc.env` must be plain `NAME=value` lines, since the job sources it with bash. That domain read
answers for the domain of the shell the verb runs in, while the job and its restart are the desktop session's: from a
login session other than the desktop's (an SSH login, say) a value set in the desktop's domain may read as unset, which
is unmeasured. The one key that is dangerous there is `CCRC_HOST`, on `off`. These limits (the caller's domain, whether
the inherited section shows a value set in the desktop's domain, the unmeasured escaping and the arguments block) are
issue #3654. A home whose path holds a character outside letters, digits and `._/@:+,%=~-[]` refuses before anything is
read.
Anywhere else on a Mac the hand edit above is the route. It cannot see a drop-in placed outside the user unit
directory that systemd has not loaded yet, or anything that changes what node runs before the server reads its keys: a
node option such as `NODE_OPTIONS`, or a `PATH` that finds another `node` first (the unit starts node through
`/usr/bin/env`; on a Mac the job's own `PATH`, which the install writes, is that `PATH`), set in `ccrc.env`, in the
exposure file or in the service manager's own environment, of which the verb reads only its own keys. The Mac path is
measured on a GitHub-hosted macOS runner, not on a Mac in use (the task note says what that leaves unmeasured).

**On a box exposed with `overlord expose`, skip the edit.** The verb writes `CCRC_AUTH=on` and
`CCRC_ORIGIN` into `~/.ccrc/exposure.env` itself — and `CCRC_RP_ID` too, on every arm but
`ip`, where an address cannot be an rp id and the gate runs on the passphrase alone — and
refuses to run while `ccrc.env` sets any of the three, so there the order is `overlord passwd`,
then `overlord expose …`, then the restart. The `ccrc.env` edit above is for a box Overlord did not
expose: one behind a TLS-terminating proxy of your own.

> **`CCRC_RP_ID` and `CCRC_ORIGIN` must be set in the same edit that arms
> `CCRC_AUTH`.** Their defaults are `localhost` and `http://localhost:<port>`;
> armed with those on a box actually reached under a real name, **every
> non-exempt write and every `/ws/*` upgrade is refused** — a console that
> loads, reads and cannot act — **and nothing warns at boot.** The pair is
> internally coherent, so the boot check that catches a *disagreeing* pair
> passes it, and a self-check that could catch it is not implementable behind a
> TLS-terminating proxy at all: the server never sees the hostname it was
> reached under, the proxy is the only party that knows it, and a check that
> tried to guess would have to fail shut on correctly-configured boxes too.
> The only signals are one journal line per refusal and a `foreign-origin`
> failure on every write.

`CCRC_RP_ID` is the **registrable domain** the box is reached at — `example.com`
for `ccrc.example.com` — never a bare public suffix, and never derived by
stripping labels off the hostname. The trap is the normal case for a self-hosted
box, not an exotic one: the dynamic-DNS and tunnel providers people reach a home
server through are themselves on the Public Suffix List, so under a name like
`<you>.duckdns.org` the registrable domain is the **whole** name — strip one more
label and you have a suffix shared with every other tenant of that provider,
which browsers refuse outright. Nothing here carries a PSL to know which is
which, so the operator states the value rather than the server deriving it;
`PUBLIC_SUFFIX_TRAPS` (`shared/suffixTraps.ts`, which `server/src/auth/webauthn.ts` imports) rejects the short list of
traps it can actually hit, and that list is not a PSL and must not become one. A credential records the rpId it was enrolled under, so
changing it makes existing passkeys fail **loudly** ("re-enrol"), which is the
intended way for a rename to behave. Full key-by-key documentation, including
the path overrides and the `Secure`-cookie opt-out, is in
[`deploy/ccrc.env.example`](../../deploy/ccrc.env.example); the step-by-step arming
procedure and the operator runbooks (lost device, corrupt secret, disarming) are
step 10 of
[`docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md`](../superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md).

<!-- ORDER-PINNED PASSAGE. `server/test/box-token-census.test.ts` reads the number
     words in the paragraph below and asserts them IN SEQUENCE, so this paragraph
     states the TOTAL first and the breakdown second. Rewriting it the other way
     round is a correct sentence and a red suite: move the expectation in that file
     in the same change. It also asserts that every exempt-but-authenticated GET is
     named here, derived from `gate.ts`'s own EXEMPT reasons (D-1233/D-1234). -->

What is gated, and what is not: **everything except** `/health` (deploy's own
liveness gate reads the shipped sha out of it), the one hundred and thirty-one machine lanes the
fleet host reaches (thirty-nine box-token-consulting coordination routes plus
the Linear proxy's routes under `/api/linear/proxy/`, which a session's `ccrc-api linear`
verbs call and which refuse any call without the token whatever `CCRC_AUTH` says,
the credential gateway's doors (`POST /api/gateway/tools` and `POST /api/gateway/call`), which a launch's
MCP gateway calls with its launch credential beside the box token,
the programme ledgers' item and goal routes (`/api/programmes/:slug/{items,spec,modifications,modifications/merged}`
and `/api/items/:id/{confirm,return,withdraw,blocking}`),
the programme doors (`POST /api/coord/programmes/:slug/calls`, the coordinator's call record, and
`POST /api/coord/programmes/:slug/remaining`, what a programme says is left, the coordinator's request doors,
`POST /api/requests/:id/{ack,decline,blocked,failed}`, and `POST /api/coord/programmes/:slug/flow-outcome`, a flow
outcome recorded in shadow, attributed and owned),
the programme lifecycle's end proposal (`POST /api/programmes/:slug/end-proposal`, the bound coordinator's, attributed and owned)
and its reads (`GET /api/programmes/:slug/history` and `GET /api/sessions/:id/programme`),
the plan verbs' routes (`POST /api/programmes/:slug/plan` and `/api/programmes/:slug/plan/{met,tickets,tickets/move,tickets/done,phases/refs,epics/drop,close,take}`, and the inbound triage `POST /api/teams/:team/plan/triage`),
the hook's start report (`POST /api/sessions/:id/start`) and its loads report (`POST /api/sessions/:id/start/loads`), the door process's act-key claim (`POST /api/sessions/:id/act-key`), the hook's report door (`POST /api/sessions/:id/report`: the witness, readers and picked-up reports), the card door (`GET /api/sessions/:id/card`), the note door
(`POST /api/sessions/:id/notes`, `GET /api/sessions/:id/notes`, `POST /api/sessions/:id/handover`), the timer doors
(`POST /api/timers`, `GET /api/timers`, `POST /api/timers/:id/cancel`), the probe door
(`GET /api/sessions/:id/probe`, `POST /api/sessions/:id/probe`), the replay quiz's record door
(`POST /api/continuity/quiz-runs`, which the operator's `overlord quiz-record` reaches through `ccrc-api` and which records a run
as pending only; its rule door, `POST /api/continuity/quiz-runs/:id/rule`, is gated, behind a session and a step-up), the weekly
unattended run's confirmation (`POST /api/continuity/quiz-runs/:id/confirm`, which `ccrc quiz-record --confirm` reaches through
`ccrc-api` and which confirms a recorded run when its record's single-use key and the sha its report printed match, and
refuses otherwise) and its tick report
(`POST /api/continuity/quiz-status`, which the Shadow lanes card shows), the coordinator's Live on the quiz's baseline
(`POST /api/continuity/quiz-baseline/live`, attributed and owned, W1a lanes only),
the Overlord's inbox doors (`GET /api/overlord/inbox`, `GET /api/overlord/messages/:id` and
`POST /api/overlord/messages/:id/acknowledge`, attributed, then behind the Overlord gate and its fence), the Overlord's
history door (`POST /api/overlord/history`, a read whose search words ride the body, behind the same gate, its row not fenced
since board B2, so a read is attributed to the Overlord, not proven its own), the
Overlord's cursor read of the sequence (`GET /api/overlord/sequence`, server words and ids only, behind the same gate, its row not
fenced), the Overlord's board (`GET /api/overlord/board`, one composed read of the fleet, ids, counts and marked one-liners, behind
the same gate, its row not fenced), the Overlord's act read (`GET /api/acts`, a coordinator's few word-free fields with the token, asked first, the
console's view of each row with a session; its Seen door, `POST /api/acts/:id/seen`, is gated, behind a session), the coordinator's
section comment doors (`GET /api/programmes/:slug/doc-comments`, `POST /api/doc-comments/:id/read` and
`POST /api/doc-comments/:id/answer`, attributed and owned; a comment's words reach the coordinator only inside the read's fenced
envelope, and the reader's own doors, Notify among them, are gated, behind a session), the test box's frames read (`GET /api/testbox/frames`, a session or the token, reduced
frames only; its route is in a file of its own and its box-token check is composed in the coordination routes),
the work state's doors (`POST` and `GET /api/sessions/:id/work-state`, in a file of their own: a session's own typed state,
attributed, the token arm reading the caller's own state only, and the GET also read by the console with a session),
`/api/notify`, which refuses an absent token like every lane,
`/api/pools/epoch` and `/api/updates/intent/:nodeId` — the callers are `curl` inside a
Claude Code session, `ccd-pool-sync.timer` and, from update-management W4, `ccd-update-sync.timer`, none with a cookie jar, though the
exempt-but-authenticated GETs among them (`/api/runs`, `/api/runs/:id/items`,
`/api/runs/:id`, `/api/runs/:id/record`, `/api/runs/:id/signals`, `/api/feed`, `/api/lifecycle`, `/api/peers`, `/api/claims`,
`/api/asks`, `/api/pools/epoch`, `/api/updates/intent/:nodeId`, `/api/testbox`, `/api/testbox/frames`, `/api/programmes/:slug/goals`, `/api/programmes/:slug/plan`, `/api/landing`,
`/api/programmes/:slug/history`, `/api/sessions/:id/programme`, `/api/acts`, `/api/sessions/:id/work-state`, and the
one POST of the kind, `/api/testbox/tools-sync`) take a live session
cookie **or** the token, which is how a coordinator reads its own wave ledger from
the fleet host), `POST /api/token/claim` (the box token's claim door, which
authenticates by a single-use code the server issued over the agent link), the
login and passkey-assertion doors themselves,
`GET /api/auth/status` (with a minimized anonymous body), the reader lab's probe
`/api/reader-lab/probe/:nonce/:name` (a sandboxed frame's request: its answer never depends on whether
a run exists, and it only counts arrivals for a lab run someone opened, a signed-in session on an armed box and
anyone who reaches the port on a dark one), the draft review's read door `POST /api/review/open` (gate reason 9:
the token in its body is the credential, so it reads no session and no box token, and every token it cannot serve gets
the same 404), and `GET /*`, the
static bundle a browser has to
download before it can show a login screen. Enrolling a passkey is **not**
exempt — it requires already being signed in, which is what makes
`attestation: 'none'` safe. Nor are the label cards' read and answer (`GET /api/labels`, `POST /api/labels/:id`,
Overlord W2): they ask the account gate and answer `auth-off` while sign-in is off, so a label always comes from an act under
the sign-in cookie.

**The review cap (D-8125).** A work run takes three review runs; the fourth is refused with `cap-review-rounds` and one
operator ask. Two doors extend it. The operator's lift (`POST /api/coord/review-cap`, session-gated, no box token) removes
the cap for that run. The run's coordinator may instead extend it with `POST /api/runs/:id/review-rounds` (box token,
`ccrc-api runs review-rounds`; the caller is the run's claiming coordinator or its programme's live coordinator, attributed by the
session's id and uuid, re-measured against the registry): a one-line `reason` is required, and each call adds three more
rounds, only at a reached cap, so the coordinator re-judges every three rounds. A coordinator lift is journalled in the
run's record with its reason and the rounds before and after, sends a record-only feed notice, closes the operator's ask
as handled by the coordinator, and shows on the run page as "cap lifted by its coordinator". The coordinator's door is always on and has
no setting (D-8165); the operator's lift is unaffected. The grant is stored as a granted-rounds
count (schema migration 48).

**Adding a passkey** is Settings › Security → **Your sign-in** → **Add a passkey on this device**, shown
only where the browser can create one (WebAuthn Level 2, which needs a secure context). On an
armed box with no passkey yet, the fleet screen shows such a browser a line reading *Passphrase
only — add a passkey* that links there; it cannot be dismissed, and it retires the moment a
passkey exists. Both are drawn from the browser's capability alone, not from the box's
relying-party config: on a box whose `CCRC_RP_ID`/`CCRC_ORIGIN` pair the server will not run a
ceremony under — an `ip`-arm box, whose origin is an address, is the usual one — the button and
the line still appear and the ceremony answers 501; the first boot warning below names that pair.

**Ending a session** is Settings › Security → **This session** → **Sign out**: it revokes
this browser's session server-side and leaves other devices signed in. Enrolled
passkeys survive it, which is why it is not the lost-device procedure.

**How long a sign-in lasts.** A session is good for 30 days from sign-in and lapses sooner
after 4 days unused. The store, `~/.ccrc/sessions.json` (`CCRC_SESSIONS_PATH`), holds sha256
hashes of live tokens, never the tokens, and is read once at boot: lost or unreadable, the
server starts with nobody signed in and the cost is a fresh sign-in. Deleting it under a
running server signs nobody out — `overlord passwd`, below, is the way to end every session at
once. The passphrase door counts failures box-wide, not per address: after 8 inside its
one-minute window it answers 429 with a `Retry-After` until the window ends, and a correct
passphrase resets the count. The passkey door keeps its own, looser budget of 60 per window,
which every challenge it issues also spends.

**`overlord passwd` invalidates sessions, not passkeys.** A rotation bumps the
file's generation and every logged-in browser is expired at once with no
restart; every enrolled authenticator keeps working, deliberately. For a lost
device the order is therefore **revoke the passkey in the PWA (Settings › Security →
Your sign-in → Passkeys → Revoke) first, then rotate the passphrase**.
`rm ~/.ccrc/passkeys.json` on a running server revokes nothing — the store is
loaded once at boot and rewritten from memory on the next accepted assertion.

**Two boot warnings worth knowing**, because each catches a misconfiguration
that is otherwise silent: an `rpId`/`origin` pair that disagrees, is malformed,
or is an IP literal (passkeys go 501, the passphrase door keeps working); and a
cookie policy that contradicts the origin's scheme — an `http:` `CCRC_ORIGIN`
with a `Secure` cookie, which produces a login that answers 204 and bounces
straight back to the login screen with nothing failing anywhere, or an `https:`
one with the dev opt-out left on.

**`overlord doctor`'s `auth` check** reports where a box actually stands: a PASS on an un-armed box (that is the
shipped default, and a doctor that warned about it would train an operator to skim), a FAIL on an armed box
with no passphrase file, and a FAIL on a passphrase file the server would refuse to boot on. It SKIPs on a
fleet box (`ccrc-agent.service` and no `ccrc.service`), where nothing reads a passphrase file, and WARNs,
measuring nothing, when `exposure.env` is there but cannot be read. The flag is read exactly as
`ccrc.service` gets it — `ccrc.env`, then the exposure file, the later one winning, each as its feeder reads
it (systemd; on macOS the launchd job's shell) — never from the shell doctor runs in; what it cannot decide
is not measured. It prints no byte of the file's contents, and neither does the server's own boot refusal.

## The box decides `--remote-control`: `~/.ccrc/remote-control`

Per-box runtime config, under the same ownership rule as the account roster
`~/.ccrc/accounts.json` ("Accounts" below): **one line**, `on` or `off`,
created once by whichever lane installed the box and never rewritten after.

| Lane | Seeds | Why that value |
|---|---|---|
| `overlord install` (`_inst_rc`, every `--role`; `ccrc update` runs the same seed-once step) | `off` | `--remote-control` publishes a session to claude.ai; a fresh install — a fleet box placed from a release included — has made no such claim and must not start because an installer defaulted it |
| `deploy/deploy.sh agent` | `on` | a box that was already running every session with the flag; seeding `on` **describes** that box rather than deciding something new about it |

`ccd`'s `_rc_enabled` is the only reader and the authority: first line,
whitespace stripped, must be exactly `on`; **absent, unreadable, empty or
anything else is off**, because a garbled file must not half-enable a mode. That
strictness includes a missing trailing newline (bash's `read` returns non-zero
at EOF-before-delimiter), so `printf 'on' > ~/.ccrc/remote-control` reads as
**off** — both writers end the line, and `overlord doctor`'s **`rc`** check names
that case as `PASS rc: off (unparseable …)` rather than reporting it as a
deliberate `off`. To turn it on, `printf 'on\n' > ~/.ccrc/remote-control` on the box that
runs the sessions (the fleet box, in the two-box shape); the flag is read at spawn, so each
session takes it at its next spawn and a running pane keeps the one it was spawned with.

The box decides for **ordinary** sessions only. A dispatched program worker is
declared `--no-rc` at `ws-add` by the server's dispatch path (the 2026-08-13
ruling, orchestrator task #37): `ccd ws-add --no-rc` stamps the per-session
registry field `rc` as `off`, and `_spawn_start`'s consult then strips
`--remote-control` from that session's every spawn — across swap and every
`Restart=always` cycle — no matter what the box flag says. Absent, or anything
but the exact string `off`, follows the box: the field can only ever suppress,
never enable, and it dies with the row at reap. The PWA's ordinary
workspace-add composes no flag and stays box-default, and the doctor's `rc`
check keeps reporting the box flag alone.

The LANE is the third suppressor (2026-09-07): a session spawns with
`--remote-control` only on an account whose roster `telemetry` is `"anthropic"`
(`CCRC_ANTHROPIC_BACKEND` in `accounts.sh`, read by ccd's `_is_anthropic_backend`).
A lane on any other backend — a ChatGPT/Codex lane, which holds no claude.ai OAuth
and runs Claude Code in token mode against a local proxy, or any lane declared
`telemetry: "codex"`, `"openrouter"` or `"none"` — spawns without it whatever the box flag and the
row say, because Remote Control needs a claude.ai token with the inference scope
and that lane cannot present one. The backend decides, not placement: an Anthropic
account held out of placement with `homeAble: false` keeps the flag, a home-able
Codex lane is suppressed, and `homeAble` is consulted only on a box whose
`accounts.sh` predates the backend array. The flag returns on the next spawn back
on an Anthropic lane. So a session that is not driveable from claude.ai while it
sits on such a lane is behaving as designed, not misconfigured — the PWA, which
drives panes through `ccd` and tmux rather than Remote Control, reaches it either way.

`rc` is a check of its own, deliberately: it reads the flag file and nothing
else — no `ccrc.env`, no unit files, no box role — so it answers on a **fleet
host**, which runs no server (one placed by `deploy.sh` has no `ccrc.env` at all)
and is where `ccd` reads the flag at every spawn. It is always a PASS:
the state is a fact about how the box is configured, not a defect, and this
doctor's rule is that a WARN owes a remedy.

**Ordering, on a fleet host:** the flag must be seeded *before* a new `ccd`
lands, because absent reads off and the gap between the two is a window in which
a respawn strips `--remote-control` from a live session. `deploy.sh` seeds it in
the same run, above its own installs, and `agent/test/deploy-verify.test.ts`
pins that order.

## Accounts: roster, connection, usage and placement

### The roster is runtime data: `~/.ccrc/accounts.json`

**The account list is not in the code.** It is a JSON file on each box, and
without it neither half of Overlord runs:

| File | Owner | Read by | Missing ⇒ |
|---|---|---|---|
| `~/.ccrc/accounts.json` | **you** — Overlord seeds it once and never overwrites it on its own; `overlord account` edits it only when you run it | the server, at boot (`loadConfig` → `loadRoster`, `server/src/config.ts`) | the server **refuses to boot** (`RosterError`, naming the remedy) rather than run against a roster that is not the box's |
| `~/.ccrc/accounts.sh` | **Overlord** — regenerated and replaced wholesale by every `overlord install` (and so every `ccrc update`), every roster change `overlord account` makes, and every agent deploy | `ccd` on **every invocation**; also the agent (its roster fingerprint, below), the statusline hook, the `ccrc-codex` launcher, `ccd-account-auth`, the usage, temp-dir, graph and history sweeps, the telemetry keepalive, `overlord account`, doctor, and every installer (`install-session-hooks.sh`, `install-coordinator-skill.sh`, the worker, reviewer, history, linear and graphify skill installers) | `ccd` dies (`ccd: no account roster at …`) and every installer `exit 1`s |

`accounts.sh` is a pure projection of `accounts.json` — `deploy/gen-accounts.mjs`
produces it (`CCRC_ACCOUNTS`, `CCRC_HOME_ABLE`, `CCRC_MEASURED`,
`CCRC_ANTHROPIC_BACKEND`, `CCRC_SUBAGENT_CLASSES`, `CCRC_CODEX_BACKEND`,
`CCRC_UPSTREAM`, `CCRC_PAY_PER_USE`, `_ccrc_cfg_dir`, `_ccrc_id_wrapper`, `_ccrc_dir_id`,
`_ccrc_label`, `_ccrc_hue`, `_ccrc_pool`, `_ccrc_fable_billing`, `_ccrc_continuity`, `_ccrc_org`, `_ccrc_secrets_file`, `_ccrc_auth_dir` — the whole emitted surface, because a
field the projection drops is a field no drift detector can see). `overlord install` generates it from the box's
own installed roster, and the deploy fallback from the
roster **read back off the box**, never from the local file, so ccd's routing
can never disagree with what the server serves from that same box's copy.
Nothing hand-edits it; a torn one would take out every live session at once,
which is why both write it to a temp file and `mv` it into place — the deploy via the same atomic
scp-to-temp + `mv` as `ccd` itself, landing it **before** `ccd` and before every installer.

An account entry is `{id, label, configDirSuffix, exec, homeAble, hue, telemetry,
hidden, pool, fableBilling, continuity, org}` — validated by `shared/roster.ts` (`parseRoster`), whose errors all
carry a remedy. `id` is `^[a-z][a-z0-9-]{0,31}$` because it becomes a filename
under `~/.local/bin/`, a bash `case` pattern and a session-id prefix; `label` is
what the PWA renders; `homeAble: false` holds an account out of automatic
placement and out of being any session's default home, while leaving it in the
auto-swap rotation as an **overflow lane** — a LAST RESORT, chosen only when no
home-able account survives the rotation's whole filter, never merely because it
scored better — for as long as it is installed and not kill-switched. A
pay-per-use lane (an OpenRouter or compatible key) is the exception: it joins the
rotation only when a pool names it, the project's pool or a session's registry
`pool` list (D-8098).
`touch ~/.cc-sessions/<id>-disabled` is the per-lane brake, and a session that
overflowed onto it returns home when home has headroom again *and* home is still
servable for the project's pool;
`telemetry` is `'anthropic'`, `'codex'`, `'openrouter'` or `'none'`: `'anthropic'` means the statusline publishes this
account's 5h/7d windows and ccd treats the lane as speaking Claude Code's own protocol
(`CCRC_ANTHROPIC_BACKEND` — `--remote-control`, the 429 exclusion writer and Fable eligibility key on it, and the
spawn-time effort keys on it or on `'codex'`); `'codex'` means usage is published in Codex's weekly shape by the lane's own
publisher, never the statusline; `'openrouter'` marks an OpenRouter key lane, which has no
`~/.cc-limits` writer, is not an Anthropic backend and carries a class registry (D-5521);
`'none'` says the account will never report rate limits,
so its permanent unknown is not read as permanent emptiness; `hidden: true`
declares the entry to be roster PLUMBING rather than one of your accounts — the
`upstream` entry naming the binary every generated wrapper `exec`s — so no
surface presents it as an account you hold; and `pool` is an optional pool name
carrying `id`'s own grammar, which is the account half of the rule "Account
pools" below states in full. The two keys this section adds are optional, and
both default to the old behaviour when absent: `hidden` to `false`, `pool` to
untagged, which means unconstrained. (`hue` is the roster's third optional key —
left out, `assignHues` picks one.)

Both clauses above were unconditional until account pools shipped, and neither is
any more (D-1911; the ruled behaviour named below is D-1908, and the section D-1918 said this file owed is
"Account pools" below). The rotation's filter is the pool rule, then the kill-switch, then
headroom — so the home-able bracket can empty with every account perfectly
healthy, simply because they are in another pool; and the return home is
pool-gated, so a session whose home is in the wrong pool is re-homed rather than
returned. One consequence is worth stating plainly because it looks like a bug:
an account with **no** pool tag is servable for every pool, so an untagged
overflow lane can be chosen while healthy tagged accounts sit refused. That is
ruled behaviour, and such a move is deliberately **not** recorded as a pool
crossing — nothing was overridden, because nothing constrained it.

`exec` says how Overlord reaches the account's binary, and it carries the account's
connection: `{kind: 'upstream' | 'generated' | 'external' | 'codex', secretsFile?, provider?, baseUrl?,
models?, proxyPort?, litellmPort?, authDir?}`. `secretsFile` is legal on every kind — on a
`generated` account it is the 0600 file Overlord writes and the wrapper sources; on
`upstream` and `external` it is DECLARATIVE, naming the file somebody else's launcher
sources so `overlord doctor` can say whether it exists without ever opening it.
`codex` is a ChatGPT/Codex subscription lane Overlord owns end to end ("A ChatGPT/Codex lane" below), and it
alone takes three topology fields, none of which has a default — a defaulted port is how one lane binds
another lane's: `proxyPort` and `litellmPort`, two different unprivileged loopback ports that no other
`codex` lane in the roster uses, and `authDir`, the `$HOME`-relative directory holding the lane's OAuth,
which the parser refuses under `~/.ccrc`.
`provider` is one of `anthropic`, `openrouter`, `compatible`, `openai`
(`shared/providers.ts`, the only file that enumerates them); it is required on
`generated` and defaults to `anthropic` there with one warning per parse, required on `codex` where it must
be `openai`, optional on `external` where absent means *undeclared*, and not spelled on `upstream`.
`baseUrl` is the endpoint the lane talks to — `https:`, or `http:` on
`127.0.0.1`, `[::1]` or `localhost`, with no `user:password`, no query string
and no fragment — required when `provider` is `compatible`, which ships no
default. `models` is the api-key lane's four-alias routing map plus an optional
`selectable` allowlist, and is legal only where the provider table says a lane
has one.

**Two validators, one roster, and neither may be laxer.** `shared/roster.ts`'s
`parseRoster` runs in the server, which refuses to boot on a roster it rejects.
`shared/roster-json.mjs`'s `rosterFromJson` runs under a bare `node` in the
deploy path, which cannot import TypeScript — so it re-implements the same
checks, with ONE exception it now imports instead (`BASE_URL_OK`, from
`shared/base-url.mjs`, because a stricter endpoint gate on the deploy side
refuses a roster the server boots on), and its header states the asymmetry the
rest live by: they may be STRICTER, never laxer. A roster it wrongly rejects
fails a deploy loudly; a roster it wrongly accepts regenerates a box's
`accounts.sh` and wrappers and then leaves the server unable to start.
`server/test/gen-accounts.test.ts` is the mechanism: one direction compares the
two implementations' generated bash byte for byte, the other asserts that every
roster `parseRoster` throws on is refused by the CLI too.

#### What the parser and the mirror each check

| field | parser rule | mirror line | `gen-accounts.test.ts` CASES row |
|---|---|---|---|
| `hidden` | `non-boolean hidden` — optional, but a present value must be a boolean | `non-boolean hidden` | “a non-boolean hidden” |
| `exec.secretsFile` | `SECRETS_SAFE_RE`, no leading `/`, no `..`, no trailing `/` — on every kind | `SECRETS_SAFE_RE` | “an absolute EXTERNAL secretsFile” |
| `exec.provider` | `isProviderId`, defaulted to `anthropic` on `generated` | `PROVIDER_IDS` | “an unknown exec.provider on a generated account” |
| `exec.baseUrl` | `BASE_URL_OK`, and `base-url-required` where the provider ships no default | imported — `BASE_URL_OK` from `./base-url.mjs`, the one rule this file does not re-spell | “an unparseable exec.baseUrl” |
| `exec.models` | `MODEL_ID_RE` over four required aliases, plus `selectable` containment | `MODEL_ID_RE` | “exec.models missing the subagent alias” |
| `exec.bridge` | `CODEX_BRIDGE_MODES` on a `codex` lane, absent reading its first word, `litellm`; rendered into `lane.json` | `CODEX_BRIDGE_MODES` | “a codex lane with an unknown exec.bridge” |
| `exec.upstream` | `CODEX_UPSTREAMS` on a `codex` lane, absent reading its first word, `backend`; rendered into `lane.json` | `CODEX_UPSTREAMS` | “a codex lane with an unknown exec.upstream” |
| `fableBilling` | `FABLE_BILLINGS` (included or credits), optional; a written `null` is refused; emitted into accounts.sh | `FABLE_BILLINGS` | “a fableBilling outside the set” |
| `continuity` | an object whose one key is `recordedAt`, non-negative integer epoch seconds, optional; a written `null` is refused; emitted into accounts.sh | `recordedAt` | “a continuity with an extra key” |
| `org` | `orgLabelVerdict`: `POOL_NAME_RE`'s shape, never `ORG_CLEAR_WORD` or one of `ORG_ID_SHAPES` (an organization id), optional; a written `null` is refused; emitted into accounts.sh | `orgLabelVerdict` | “an org shaped like an organization id” |

Each row is resolved against the three files it names by
`server/test/readme-roster-mirror.test.ts`, so a gate deleted from either
validator reds this table as well as the suite that owns it — the same treatment
`readme-holds.test.ts` gives the holds paragraph, and for the reason its header
records: prose that was true when written is the kind an operator acts on after
it stops being true.

**Getting the file onto a box.** `overlord install` seeds it, create-if-missing, and the deploy fallback does the
same on both targets:

```bash
overlord install                     # seeds ~/.ccrc/accounts.json if absent, then regenerates accounts.sh from it
bash deploy/deploy.sh agent <host>   # the fallback: seeds if absent, then generates + ships accounts.sh
CCRC_ACCOUNTS_JSON=path/to/roster.json bash deploy/deploy.sh agent <host>   # seed your own roster, not the default
bash ccd/ccrc-adopt                  # a HAND-BUILT box: rediscover its accounts from ~/.local/bin and write accounts.json
overlord wrappers                    # the other direction: roster → ~/.local/bin/<id>, writing only what ccrc marked as its own
overlord account add …               # connect a lane by verb rather than by hand ("Connecting an account" below)
```

- `deploy/accounts.default.json` is the roster a fresh install starts from: a
  single account, no generated wrappers. `CCRC_ACCOUNTS_JSON` points the deploy
  at a roster of your own — and the deploy validates that file
  **locally, before seeding it**, because a seeded roster is never overwritten
  again and a bad one would have to be deleted by hand over ssh.
- `ccd/ccrc-adopt` goes the other direction — disk → roster — for a box built
  before this file existed as a concept. It reads `~/.local/bin`, classifies
  each wrapper (`upstream` / `generated` / `external`, every uncertain call
  landing on `external`), and writes `~/.ccrc/accounts.json` only if absent
  (`--force` to overwrite, `--out` to write elsewhere). It writes nothing else:
  no wrappers, no units, no hooks. On a box that has never run `overlord install`
  there is no installed `ccrc` binary yet, so it runs from the checkout, as
  `bash ccd/ccrc-adopt`; on an installed box it is reachable as `overlord adopt`.

  **The upstream account may be a launcher script (D-155).** Adopt elects the
  upstream by counting which binary the generated wrappers `exec`, and it used
  to refuse the winner if the file started with `#!`. That was a proxy for the
  hazard it actually meant to catch — electing an *account wrapper*, which would
  leave those wrappers exec'ing a wrapper — and the proxy stopped tracking the
  hazard the day a box's `~/.local/bin/claude` became a version-picking,
  token-injecting launcher instead of the installer's symlink. It now asks the
  real question: the elected upstream is refused if it sets its own
  `CLAUDE_CONFIG_DIR`. This is not one box's quirk — an npm- or mise-installed
  Claude Code lands a `#!` shim at the same path.
- `overlord wrappers` goes roster → disk for every `generated` and `codex` account — a `codex` wrapper execs
  `ccrc-codex` rather than the upstream binary — and is the reason `accounts.json` now
  PRODUCES `~/.local/bin/<id>` rather than merely describing it. **It writes
  only the wrappers Overlord marked as its own** (`shared/mark.mjs`'s provenance
  marker) **and refuses everything else, with a remedy** — a hand-edited
  wrapper, somebody's bespoke launcher, a file it could not read. It backs up
  before every overwrite (`<id>.pre-ccrc-<UTC>`, a name no account id can
  match; a symlink is backed up as the link itself, never as a copy of what it
  points at) and writes atomically. `upstream` and `external` accounts are never
  written, backed up, moved or removed, under any flag. `--dry-run` reports
  without touching anything; `--adopt` takes over a hand-written wrapper that
  already says exactly what the roster says; `--force` overwrites Overlord's own
  edited files and, after a backup, any foreign file **that this reader can
  parse as a wrapper** under a generated id. Orphans — a marked wrapper the
  roster no longer names — are reported and never removed.

  **Four things no flag overrides:** `unreadable`; `oversize` (D-81); a foreign
  file this reader cannot parse as a wrapper at all (D-155); and any id that
  another file already on disk `exec`s as its upstream binary (D-156, "lock 5").
  The last two exist because the sentence above about `upstream` accounts is
  conditional on the ROSTER, not on the path: it holds while the roster says
  which id is upstream, and a mis-edited roster is internally consistent, so
  every other lock believes it. Measured on the reference box — where
  `~/.local/bin/claude` is a launcher script rather than the installer's symlink
  — flipping that id to `generated` and running `overlord wrappers --force`
  overwrote the launcher and exited 0, closing an exec loop across every lane at
  once. And `--force` was never the only route: obeying Overlord's own "move it
  aside and re-run" remedy makes the path `absent`, which the absent arm writes
  with no flag at all. Lock 5 is keyed on the OTHER files precisely so that
  moving the subject file away does not defeat it.
- `CCRC_ACCOUNTS` (in `~/.ccrc/ccrc.env`) overrides where the **server** reads
  the roster from. `ccd` has no such override on purpose: it derives the path
  from `HOME` alone, so a stray `Environment=` cannot run a live box against
  someone else's account list.
- **The two boxes are checked against each other, continuously.** `accounts.json`
  is user-owned and never overwritten, and the boxes are installed and updated
  separately (`ccrc update` on each, or two runs of `deploy.sh`) — so an account
  added to one and not the other is
  one hand-edit away, and the symptom (a session attributed to the wrong
  account, a swap target ccd rejects) names nothing. The agent reports a
  fingerprint of its **installed `~/.ccrc/accounts.sh`** on the `ready` frame;
  the server compares it against the fingerprint of the projection its own
  roster produces, and `GET /api/fleet/health` answers
  `roster: 'agreed' | 'divergent' | 'unknown'`. The PWA shows an amber banner on
  `divergent` and nothing on `unknown` — an older agent sends no fingerprint,
  and absence of evidence must not render as evidence of absence.

  It compares the **projections**, not the two JSON files, which catches
  strictly more: a fleet host whose `accounts.json` was hand-edited but never
  redeployed has two files that agree and a `ccd` that behaves like neither,
  because `ccd` sources the generated `accounts.sh` and nothing reads
  `accounts.json` at runtime. On a box whose server is in remote mode and whose
  session gate is off, `overlord status` prints the same answer on its `fleet:` line
  (`fleet: <overall> — build <b>, roster <agreed|divergent|unknown>`); with the
  gate armed it prints `not measured`, because `/api/fleet/health` sits behind
  the gate. Each `deploy.sh` run also prints
  `roster fingerprint on <box>: <sha256>`, which is the same value — that line
  is the only signal in the agent-only and single-box cases, where there is no
  server on the other end of a socket to disagree with.

  Digesting the PROJECTION rather than the JSON also decides, per key, whether a
  cross-box disagreement is visible at all, and the two optional keys fall on
  opposite sides. `pool` is **inside** the digest: `_ccrc_pool` is emitted for
  every tagged account, so two boxes whose pools disagree read `divergent` and
  the banner's existing remedy is the right one. `hidden` is **outside** it:
  nothing in `accounts.sh` carries that key, so two copies that disagree about
  `hidden` project byte-identical bash and report `agreed` — the same gap a
  `generated`/`external`/`codex` `exec.kind` sits in, and a codex lane's
  `proxyPort`, `litellmPort` and `authDir` with it (an `upstream` flip is visible,
  because it moves `CCRC_UPSTREAM`), and the reason `overlord doctor`'s wrapper check
  rather than the fingerprint is what catches that. `exec.secretsFile` left that
  gap with D-3524: `_ccrc_secrets_file` is emitted for every account that declares
  one, so it is **inside** the digest, like `pool`. Between the
  two lanes of one agent-first deploy that changes pools, `divergent` is
  EXPECTED for the minutes in between, and the deploy says so as it runs.

- **Limit telemetry is roster-driven too**, which is what makes free-form ids
  real rather than half-delivered. `ccd/statusline-command.sh` is a Claude Code
  statusline hook — it is handed a `CLAUDE_CONFIG_DIR` and nothing else — so it
  sources `~/.ccrc/accounts.sh` and asks it four questions: `_ccrc_dir_id`
  (which account owns this config dir), `_ccrc_label` and `_ccrc_hue` (how to
  name and colour it), and `CCRC_MEASURED` (whether the statusline should publish this account's rate
  limits at all — only `telemetry: "anthropic"` accounts are in it: a `telemetry: "none"` lane's
  `~/.cc-limits/<id>.json` would be indistinguishable from a measured zero, and a `telemetry: "codex"` lane's
  file already has its own writer, `ccgpt-usage.py`, which a second writer would race). One copy of the script
  serves every account, because `$HOME` is shared and only `CLAUDE_CONFIG_DIR` differs — and the upstream
  account, which runs with none, is found through a fifth, `_ccrc_cfg_dir` on `CCRC_UPSTREAM`.
  A box with no roster still renders a status bar; it just falls back to the
  config dir's own name and writes no telemetry.

  This was the last hand-written roster copy in the tree, and it mattered:
  an account its four `case` arms did not name was **never measured**, and
  since an unmeasured account ranks below every measured one for placement
  (stage 2a's "unknown is not zero" fix in `projectHome`,
  `server/src/limits.ts` — an account nobody could see used to score 0 and
  beat every real one), such an account would never receive a workspace,
  silently and permanently. `server/test/statusline-script.test.ts` runs the
  real script against a fixture `HOME` with a free-form account and goes red
  if the map ever comes back.

**`/accounts`** (one of the app's top-level routes, reached from the labelled **Account** button in the fleet
header, or from the `AccountsStrip` — a row of lane cards below the bar on a wide screen in either skin, on a phone
in Refined's fleet header or Instrument's fleet list: each card opens the screen at its account, and **All accounts**
opens the full screen) shows every account ccd knows about, not just the ones with headroom.
It rides the existing `GET /api/accounts` pipeline — no new route, no new
whitelist grant — with its own 20 s poller. Per account:

- Both windows (5h / 7d) as bars, each read through the one reading the
  strip uses (`windowReading`): a measured window shows its percentage; a
  window that rolled over shows `0%`, *inferred* from the reset timestamp
  and said so to a screen reader (its bar left empty); a measured `0%` is
  plain, since something ran and the account really is empty; `—` means
  nothing has ever been measured.
- A freshness line, **"last reported *age*"**. Telemetry is a byproduct of a
  session rendering its statusline, so an idle account simply stops
  reporting — the screen reads as "last known", never as live. There is no
  refresh button. On a Linux box that hosts sessions `ccd-telemetry-keepalive.timer` keeps an idle
  `telemetry: "anthropic"` account's reading recent at the cost of one minimal turn ("Account health and the
  telemetry keepalive" below).
- A disabled lane (`~/.cc-sessions/<wrapper>-disabled` present) renders
  **greyed with "disabled on the fleet host" — shown as switched off, never
  hidden.** The `AccountsStrip` still hides a disabled lane entirely (right
  for an always-on row of cards), though it keeps a lane whose sign-in expired,
  last in the row with its fills greyed; the screen's whole job is "show me my
  accounts", so hiding one here would be the wrong call in the other direction.
- A lane whose credential the health probe measured dead (`~/.cc-sessions/<wrapper>-authdead`) renders
  greyed with **"sign-in expired on the fleet host"** — both notes when it is also disabled, because the two
  are cleared by different acts. `GET /api/accounts` carries them as two flags, `disabled` and `authDead`,
  never folded.
- Each rostered account carries a **pool chip** that opens the account-pool editor ("Account pools"
  below). It reads the pool's name or `no pool` (and has words of its own — `pool malformed`,
  `pool unreadable`, `pool stale` — for a tag nobody can decide), records which carrier decided
  (`data-origin`: `central` or `declared`), and dims with "fleet ccd predates account pools" when the fleet
  host's ccd cannot enforce them.
- Live sessions whose `wrapper` matches the account, each tapping through to
  `/s/<id>`.
- A projection line naming ccd's own placement rule ("next workspace lands
  here — least-loaded"), including the all-disabled case below.

The passkey list and **Sign out** are not on this screen: they are in Settings › Security, on a box with the session
gate armed ("The session gate" above).

Band coloring uses one writer (`limitBand` from `LimitBar.tsx`) everywhere,
including the strip: `crit` is `> 75`, matching `pwa/design/DIRECTION.md`, not `>= 75` —
the strip used to carry its own copy of the threshold and disagreed with the
limits bar at exactly 75.

### Connecting an account: `overlord account`

**A verb connects, checks and removes lanes; the roster stays yours to edit.** `overlord account` is that verb, for
the lanes a box runs sessions on. It is built to be driven by a program: every subcommand prints **exactly one JSON object on
stdout** — a refusal included, as `{ok: false, error, detail}`, with the same sentence on stderr — and exits
`0`, `1` (the request was legal and the box said no: an id already rostered, a config dir another account
holds) or `2` (malformed on its face). It needs `node` and `jq`; a missing `node` is the one refusal it cannot
phrase as JSON. There is no PWA surface for it in this build: run it on the box whose sessions the lane will serve
(the fleet host, in remote mode).

```bash
overlord account roster                    # the roster, as JSON
overlord account candidates                # launchers in ~/.local/bin that look like accounts and are not rostered
overlord account add --id <id> --provider <anthropic|openai|openrouter|compatible> --label <text> --hue <hue> \
    [--suffix .claude-<id>] [--method <m>] [--base-url <url>] [--models <json>] [--placement overflow|full] \
    [--credential -] [--adopt]
overlord account declare --id <id> --label <text> --hue <hue> [--provider <p>] [--base-url <url>] [--suffix <s>]
overlord account check --id <id>           # is this lane's credential alive? (may spend one minimal turn), then the seed
overlord account seed --id <id>            # the first-run seed on its own: onboarding, theme, trust flags; no turn
overlord account enable --id <id> [--force]    # remove the -disabled marker, under the placement lock, once the lane is ready
overlord account disable --id <id>         # write it; refused for the last placeable home-able lane
overlord account credential --id <id> --credential -   # replace a token lane's 0600 key file, validated first
overlord account set --id <id> [--stated -] [--placement overflow|full] [--fable-billing included|credits] [--continuity on|off] [--org <label>|none]   # a token lane's stated account; placement; its billing and continuity facts; its organization label
overlord account remove --id <id> [--mode remove|discard] [--dry-run] [--rehome-sleeping] [--keep-credential] \
    [--keep-codex-auth | --delete-codex-auth]
```

- **`add`** creates a ccrc-written lane (`exec.kind: "generated"`, `homeAble: true`, `telemetry: "anthropic"`; an
  OpenRouter lane is `telemetry: "openrouter"` and a compatible lane `"none"`) in a fixed order: the credential (token lanes only), the `-disabled` marker, the roster entry, then the
  converge — `accounts.sh`, the wrapper, and the config dir `$HOME/<suffix>` (default `.claude-<id>`, or
  `.<id>` for an id that already starts `claude-`; it must start `.claude`, the only place the agent may read) with, for a key lane, an endpoint and model `env` block
  in its `settings.json`, then the session-hook and skill installers run against that one home. Nothing after
  the roster entry rolls back; the cure for a failure there is `overlord install`, which converges the same home.
  `--hue` is one of `cyan`, `violet`, `blue`, `magenta`, `amber`, `green`. `--method` says how the credential
  arrives: an `anthropic` lane defaults to `setup-token` (Mint, the long-lived token, since the accounts plan's
  Task A20) — a token lane whose `~/.cc-secrets/<id>-oauth.env` is minted afterwards by `auth-start --method
  setup-token`, or piped in at once with `--credential -` — and also takes `login` — no key file; the credential
  is the `.credentials.json` Claude Code writes in the config dir — or `paste`, a token piped in. `openrouter` and `compatible` are key lanes, the key kept in
  `~/.cc-secrets/<id>-<provider>.env`; `compatible` requires `--base-url`, and `openrouter` defaults to its own
  endpoint. An `openrouter` key is validated before anything is written, by `add` and `credential` alike: the byte
  check, then `GET https://openrouter.ai/api/v1/key` with `curl -H @-`, the bearer header on stdin as one line. A 401
  refuses `key-rejected`, a key whose `is_management_key` or `is_provisioning_key` is true `wrong-key-kind`, and anything
  else `key-unverified`, so the answer has to prove the key's kind: `is_management_key` false, and `is_provisioning_key`,
  the deprecated name, false or absent. The refusal says which it was: an answer that proved nothing names its HTTP
  status, and only no answer at all says to try again. A box that cannot read the answer refuses `no-answer`. There is no "save anyway". The lane state keeps the key hint, how the key came, its label,
  limit, reset and credit, a new key's facts replacing the old key's whole, and `check` reads the credit again. The
  Accounts card draws the hint, the validation's age and the credit's state words. `--placement overflow` (the default) writes `homeAble:
  false`: placement never picks the lane and it is no session's default home, and being enabled does not put it in the
  auto-swap rotation (D-8098). It joins as an overflow lane, the last resort above, only when a pool names it: tag it
  into a project's pool, or list it in a session's registry `pool`. Nothing bills the key until then. `overlord account
  disable` keeps it out either way. `full` writes `homeAble: true`; no other provider takes the flag. Without `--models`, `add` reads the public catalogue first and takes the newest
  `anthropic/claude-<class>-<version>` of each class, refusing `catalogue-unreachable` with nothing written when the
  catalogue cannot be read or names none for opus, sonnet or haiku; after the converge it writes the class registry from
  the same catalogue (`overlord models <id> init openrouter --suggested`). `--models` is a key lane's four-alias map — `opus`, `sonnet`, `haiku` and `subagent`, all four
  required, and refused on an `anthropic` lane. `add` refuses a `selectable` list: add the account first, then
  put `selectable` on its `exec.models` in `~/.ccrc/accounts.json` and run `overlord install`.
- **`add --provider openai`** makes a ChatGPT lane instead, the `codex` roster row (below): `exec.kind: "codex"`,
  `homeAble: true`, `telemetry: "codex"`, switched off. It takes `--id`, `--label`, `--hue`, `--suffix` and `--adopt`,
  and refuses `--credential`, `--base-url`, `--models` and `--method` by name. It picks two ports that no roster lane
  names and nothing answers on, from `CCRC_ACCOUNT_CODEX_PORT_BASE` (default 14100), refusing `no-free-port`, and names
  a fresh folder, `exec.authDir: ".local/share/ccrc/codex/<id>-<six random hex digits>"`, refusing `authdir-occupied` if
  anything stands there. So a re-added id never meets an old lane's sign-in. The folder is only a name until the first
  sign-in makes it. The row carries `exec.bridge: "direct"`: a new lane runs on Overlord's own bridge under the system
  `python3`, and an add neither needs nor builds a LiteLLM runtime. It refuses `codex-python-absent`, with nothing
  written, on a box with no `python3` at 3.9 or later. After the converge it runs `ccrc models <id> init codex`, and says in `operator-steps` that
  the next `ccrc install` or `ccrc update` enables `ccrc-codex-usage@<id>.timer`. The next step is `auth-start --method
  openai-login`, then `check` and `enable`.
  **The PWA runs the same steps** from Add account › OpenAI, with the sign-in page's link, its host and the device code on
  one card, and Sign in again on the lane's fold. Until a box run measures the sign-in's host, `AUTH_URL_HOSTS` has none
  for `openai-login` and `auth/start` refuses `method-unmeasured`, so `connect.caps` holds back `account-codex-v1`: the
  row reads "Not available on this fleet yet" and no sheet adds a lane it can't sign in. Adding the measured host and
  the code's shape to `shared/accounts.ts` opens it.
- **A credential only ever arrives on a pipe.** `--credential -` is the only spelling — a literal would sit in
  world-readable argv — and a terminal on stdin is refused rather than prompted:
  `overlord account add … --credential - < keyfile`. A `login` lane takes no `--credential`. The whole of stdin is
  the credential (one trailing newline dropped); a control byte anywhere in it, or more than 8 KiB, refuses
  `key-charset`. **An Anthropic token is validated first:** before anything is written, one turn runs through the
  upstream launcher with the candidate in its environment and a throwaway config dir under
  `~/.ccrc/auth-scratch`. A 401 refuses `key-rejected` and an unreachable provider `token-unverified`, both with
  nothing written; `credential` keeps the old file, and its check, until the new token passes.
- **Re-adding an id** finds the old lane's config dir still there (remove keeps it for its transcripts):
  `add` refuses `config-dir-exists`, saying whether it is signed in and as whom, unless `--adopt` takes it over.
- **`set`** records the account a token lane approves, `--stated -` (1 to 120 printable characters on stdin, never
  argv; a sign-in lane's account is measured by `check` instead), and `--placement full|overflow` (`homeAble`),
  refused for the last placeable lane. Answers that write a secret, and `roster`, carry `fleetIdentity` and the
  lane-secret fingerprints the server masks with.
- **Every lane a connect verb creates starts switched off**, so nothing is placed on a credential nobody has
  measured. `check` measures it: on an `anthropic` lane it first asks Claude Code's own `auth status`; when
  that does not settle it — and on every other provider — it runs one minimal turn through the lane's own
  launcher in `~/.ccrc/probe` (`CCRC_ACCOUNT_PROBE_TIMEOUT`, default 60 s), so a check can spend a few
  tokens. A sign-in lane's check records the account `auth status` names. After the turn, still inside the
  verb, it **seeds** the lane's `.claude.json` (creating it if absent): `hasCompletedOnboarding` and a theme,
  and only the trust flags (`hasTrustDialogAccepted`, `hasClaudeMdExternalIncludes*`) the upstream lane's
  `$HOME/.claude.json` already holds as `true`, project by project. It then reads them back and records
  `seedVerifiedAt` after the run's `lastRunAt` in the lane state. `overlord install` and `ccrc update` seed every lane
  whose existing `.claude.json` lacks the flag. Then `enable`, which refuses `not-ready` (with a `reason`) unless
  the lane state records a passing last check, a credential (a token lane's key file present, or a sign-in lane's
  identity from that check) and a seed verified after the last run. `--force` skips that question, on the
  command line only; no route sends it.
- **Signing a lane in.** A `login` lane's credential is Claude Code's own: run the lane's wrapper
  `~/.local/bin/<id>` and `/login`, and Claude Code writes `.credentials.json` into that lane's config dir. A
  `paste` or `setup-token` lane's credential is a long-lived OAuth token — the one Claude Code's `setup-token`
  prints — piped to `--credential -`, and `credential` replaces it later. **Without a terminal**, the server's
  sign-in runs `auth-start --id <id> --method login|setup-token|openai-login --attempt <32 hex>`: it launches
  `ccd-account-auth <id> <method> --attempt <a>` as a transient user service (`ccrc-auth-<id>-<first 8 of a>`,
  `RuntimeMaxSec=660`, `MemoryMax=512M`; never a scope, so the helper outlives its caller) and returns as soon as
  the helper's status file `~/.cc-sessions/.auth/<id>.json` names that attempt. The helper publishes its state, the
  sign-in URL and the attempt id there — never the credential. The pty methods take a pane on the lane's own
  tmux server, `tmux -L ccrc-auth-<id>`, inside that unit, which the agent's tmux grant cannot reach.
  `auth-code --id --attempt` writes the code from stdin, once (`code-already-sent` after), into the FIFO
  `~/.cc-sessions/.auth/<id>.run/in` and never onto an argv; `auth-cancel --id --attempt` stops the unit, or refuses `auth-cancel-failed` and leaves everything when the
  user manager cannot stop it. Both verbs default `XDG_RUNTIME_DIR` and `DBUS_SESSION_BUS_ADDRESS` before they ask
  the manager, since the agent spawns them with only `HOME`, `PATH` and `LANG`. A lane
  that already holds a credential signs in, or mints, into `~/.ccrc/auth-scratch/<id>` (outside every agent read
  root), and the helper hands it to `set --method setup-token|login|openai-login --attempt <a>`, which probes it and, only once
  it passes, installs it under the lane lock: a re-mint into `<id>-oauth.env`, a Sign in again into the config
  dir, and a switch also sets or clears the roster's `exec.secretsFile` and rewrites the wrapper and `accounts.sh`.
  A Codex lane's attempt, a first sign-in included, signs in to `~/.ccrc/auth-scratch/<id>/codex` (`ccrc codex login
  <id> --scratch`), and the helper hands it to `set --method openai-login --attempt <a>`. That runs the check, a real
  request on the new credential for the lane's model catalogue, and the auth library then writes the credential into
  `exec.authDir`, under its own lock. A first sign-in also runs `ccrc models refresh <id>`, so `check` can start the
  gateway; a lane that has its `litellm.yaml` restarts no tier. Only the refusal's code reaches the status file, so each
  says what happened: `no-credential` (the sign-in is absent, expired, barred, unreadable or not private to this user;
  nothing was sent, or the library would not install it), `token-unverified` (a request went, and the provider refused
  it or did not answer), `codex-answer-unreadable` (the provider answered, but not with a model list this box can
  read), `codex-runtime-absent` (a `litellm` lane on a box with no runtime: run `ccrc install`, then sign in again),
  `codex-check-unrun` (the check could not
  run here, which says nothing of the sign-in; `ccrc doctor` names what is missing) and `lane-credential-refused` (the
  lane's own `auth.json` is unreadable or another family's, so no sign-in can land on it; `ccrc doctor` names it). That
  last one is read before the device flow, so the operator approves no code, and again at the install. It means that
  file and nothing else: a lane folder or lock the library could not make, or a lane folder it cannot see into (that
  one also before the code), is `credential-write`, and a scratch folder that fails after the code ends the attempt as a
  failed sign-in, each with the library's own line. A refused, cancelled or expired
  attempt leaves the lane as it was, and every attempt's end kills its tmux server and deletes its scratch. Every mint records `mintedAt` in the lane state; a paste clears it. `credential --id <id>
  --sign-out` runs `claude auth logout` in that lane's config dir and removes its `.credentials.json` (whether that
  ends the sign-in at Anthropic is unmeasured). A macOS node refuses `auth-start` with `auth-unsupported-here`
  (reason `darwin-arm-absent`) until its launchd arm ships. `ovd account-pane --id <id> --method setup-token`, the
  wave-1 path, runs the same helper on the same private socket (`--cancel` stops it) and writes the token straight to
  `~/.cc-secrets/<id>-oauth.env`.
- **`declare`** records a launcher somebody else wrote — `candidates` lists them — as an `external` entry with
  `homeAble: false` and `telemetry: "none"` (default suffix `.<id>`), also switched off. Overlord never writes,
  moves or removes that launcher.
- **`credential`** replaces a token lane's key file in place. It refuses an `external` lane (its launcher owns
  its credential), a `codex` lane (`overlord codex login`) and a `login` lane.
- **`remove`** refuses the upstream account, a lane with a live pane (or one whose pane liveness it cannot
  measure), and the last placeable home-able lane. Otherwise it rehomes every registry field that names the
  account onto the upstream account — and names those rows in its answer — stops a Codex lane's tiers, drops
  the roster entry, regenerates `accounts.sh`, and removes what Overlord put there: its wrapper (an `external`
  launcher, or a wrapper edited since Overlord wrote it, is kept), Overlord's own `ccrc-codex-usage@<id>.timer` if
  this box has it enabled, whatever the lane's kind (when systemd will not disable it, the command is one of
  the answer's `operator-steps`), the `-disabled` marker, the limits file and the ccrc-managed settings,
  hooks and skills in the config dir. The config dir and its transcripts stay; the key
  file is removed, and a `login` lane signed out, unless `--keep-credential`; the lane's model-class files
  stay until `overlord models <id> rm`. A `codex` lane's `exec.authDir` is deleted too, unless `--keep-codex-auth` or
  `--keep-credential` keeps it (`--delete-codex-auth` spells the default, and refuses beside `--keep-codex-auth`). The
  test is the path, not who made the folder, because nothing records that: a folder under
  `.local/share/ccrc/codex/` goes, a hand-written lane's included, so pass `--keep-codex-auth` to keep a sign-in you
  placed there yourself. Three folders stay whatever was asked, each reported in `kept` and named in `operator-steps`:
  one outside that home; one another lane's row reaches, whether the row names it in another spelling (`codex//<x>`),
  through a link, or names a folder inside it or around it; and one whose fate could not be read. It also refuses `auth-in-progress` while a sign-in for the lane runs, and
  `sleeping-sessions` (with their ids) for hibernated rows, which a removal would move to upstream to wake there;
  `--rehome-sleeping` moves them anyway. `~/.ccrc/auth-scratch/<id>` is deleted, and the answer's `atProvider`
  says, per credential kind, what is still valid at the provider: deleting a Codex folder ends nothing there, so a
  lane that held a sign-in lists it, and one whose folder holds none (the auth library reads `absent` and nothing stands at its checkpoint path, `auth.pending.json`) lists nothing. `--mode discard` is the same removal for a lane
  `add` made that was never switched on and has no session; anything else refuses `not-discardable`.
  `--dry-run` takes no lock, writes nothing and answers what a removal would meet: live, sleeping and archived
  sessions, upstream, the other placeable lanes, a sign-in in progress, and whether Discard applies.

`add`'s answer also carries `operator-steps`: box tooling outside Overlord that enumerates accounts by hand and
may need the new id.

### Model classes per lane: `overlord models`

**A session asks for a class; a lane says what the class means there.** Sessions route by four classes —
`haiku`, `sonnet`, `opus`, `fable`. On a lane whose roster `telemetry` is `"anthropic"` those are Claude
Code's own aliases and there is no registry to classify: `show` answers, and `set-class`, `set-subagent`,
`set-effort`, `set-window`, `discovery` and `init` are refused. What Overlord keeps there is an aliases file, below, and
the Revert, `hold` and `release` verbs.
That includes every lane `overlord account add` creates, whose key lanes route through their own `--models` map
(`exec.models`) instead. A lane whose `telemetry` is `"codex"`, `"openrouter"` or `"none"` — a Codex lane, an OpenRouter
lane, or an Anthropic-compatible endpoint rostered that way by hand — carries a **class registry**,
`~/.ccrc/models/<id>.classes.json`, naming the concrete model each class means on that lane, which class
subagents run as, and a default effort per class. Every accepted change is re-validated and then materialised
into that lane's own `settings.json` `env` block — the four alias defaults, the primary and small models, the
subagent model, and a context-window key (below; set from `<id>.windows.json`) — plus
`<id>.classes.tsv`, `<id>.effort.json` and, on a Codex lane, `~/.ccrc/codex/<id>/lane.json`, so nothing reads
a registry the lane's settings disagree with.

A Codex lane's block carries one more key, `ENABLE_CODE_SECURITY_REVIEW=0` (operator ruling 2026-11-12). On that
lane the official `security-guidance` plugin's LLM reviews would POST Claude model ids to the local bridge, which
answers each with a 404, so every Stop, commit and push review would fail open. The key is the plugin's master
switch (plugin 2.0.19): it turns every LLM review off and keeps the pattern warnings. No other kind of lane is
given it (external, OpenRouter and compatible lanes keep the reviews, and `materialise` refuses an Anthropic lane).
It reaches a lane at that lane's next materialise (any `overlord models <id>` change, or the hourly `ccrc models
refresh` after a probe that succeeds) and a session at its next launch, because Claude Code reads the file at
launch. Overlord owns the key on every lane that carries a registry, as it owns the model keys: a hand-set value on a
Codex lane is reverted to `0`, and a hand-set copy on any other kind of lane is removed, at the next materialise,
and `show` lists either under settings drift until then. `rm` clears it from any rostered lane, an Anthropic lane
included, since `rm` runs before that refusal.

```bash
overlord models <id> init <codex|openrouter|compatible> [--base-url <url> | --suggested]   # seed a registry; --suggested is openrouter's, from its catalogue
overlord models <id> show [--json]         # classes, subagent class, catalogue, context window, settings drift
overlord models <id> set-class <haiku|sonnet|opus|fable> <modelId|none>
overlord models <id> set-subagent <haiku|sonnet>
overlord models <id> set-effort <class> <level|default>
overlord models <id> set-window <modelId> <tokens>   # record a measured context window, 1000 to 1000000
overlord models <id> clear-window <modelId>          # drop one
overlord models <id> hold <class>          # no automatic advance moves this class
overlord models <id> release <class>       # it may move again, canary first
overlord models <id> revert <class>        # back to its model before its last advance, and held there
overlord models <id> discovery add <modelId> | rm <modelId> | catalogue
overlord models <id> rm                    # reap the lane's model files
overlord models refresh <id> | --all       # re-probe the provider catalogues; a Codex lane may also move classes
overlord models litellm <id>               # re-render a Codex lane's LiteLLM model list
```

`set-subagent` takes `haiku` or `sonnet` only: measured on Claude Code 2.1.267, a subagent set to `opus` or
`fable` runs on the sonnet slot regardless. The catalogue each registry is classified against is
`~/.ccrc/models/<id>.json`, written by `ccrc-models-probe` and refreshed hourly by `ccrc-models.timer`
(`ccrc models refresh --all`, installed on a Linux box of any role but `server`). A failed probe never deletes
a catalogue: it rewrites the last one with `stale: true` and the error in `lastError`. A model that has left
the catalogue shows as `RETIRED` and is unavailable for routing. A new model is listed as unclassified until a class
names it. On a Codex lane, a newer model of a family some class follows can move that class on its own, canary first
(below); a model that moves no class stays unclassified until you assign it one. OpenRouter starts with an empty
discovery list — its public catalogue is large, so you
`discovery add` the ones you want (`discovery catalogue` is refused on an OpenRouter lane) — while `codex` and
`compatible` start from the whole catalogue. `init codex` is refused (`codex-registry-needs-codex-lane`) on a
lane whose `exec.kind` is not `codex`: only a codex lane declares the `authDir` its probe reads, so a codex
registry anywhere else fails its probe (`no-token-dir`, or `runtime-absent` when its secrets file sets
`CHATGPT_TOKEN_DIR`) on every hourly refresh (a registry that already exists is left as it is). On a codex lane
`ccrc-models-probe` runs with that lane's own `exec.authDir` and no default, under the isolated runtime's
interpreter on a `litellm` lane and under the system `python3` (3.9 or later, the one its bridge runs under) on a
`direct` lane, which therefore needs no runtime for its catalogue. It reads the credential through the auth
library and never refreshes it, and it
refuses with the remedy first — `ccrc install` when a `litellm` lane has no current runtime, a newer `python3` when
a `direct` lane has none it can use (`python-absent`, `python-too-old`), `ccrc update` when the library is
missing (`auth-library-absent`), `ccrc codex login <id>` when the authDir holds no credential or one that needs a
sign-in, and `ccrc doctor` for a file it cannot use (`credential-unusable`; after a `config-error`, `ccrc update`
and then the login). An expired token is `token-expired`: no request is made and the catalogue is kept, because
the lane's own tier refreshes it on its next request. It never starts a device-code sign-in. `show` says when no class on a lane is available, and a Codex
lane's launcher refuses to start on such a lane. Doctor's `models` check WARNs on a catalogue that is stale,
unrewritten for three hours, or never probed. Every subcommand prints one JSON object on stdout; `show` adds a human summary on stderr unless `--json`. An
account whose id is `refresh` or `litellm` cannot be addressed here — `overlord models refresh …` refuses rather
than guess which was meant. `overlord models` needs `node` and `jq`. The console's Models sheet (a lane card's fold, in the account sheet) shows each
lane's classes, pins and advance state, and offers Revert on a class that has something to put back, through
`POST /api/models/:lane` (body `{action: 'revert', class}`, session-gated). The route reads the lane fresh first and
writes only when the fleet box says, as the literal `true`, that it ends a revert's hold by itself; otherwise it refuses
with nothing written, and the sheet says Revert is not offered until the fleet box is updated. A Codex lane's confirm
names the model it puts back. An Anthropic lane's names none, because the fleet box picks it from its own record, and
the sheet shows the result of the fresh read made after the act.

**The context window.** The eighth key, `CLAUDE_CODE_MAX_CONTEXT_TOKENS`, follows one rule. A lane may record a
measured window per model in `~/.ccrc/models/<id>.windows.json`, a sibling of the registry, never a key in it (an
older Overlord refuses registry keys it does not know): `set-window` writes one, a whole number
from 1,000 to 1,000,000 that you measured — a catalogue number never sets it — and `clear-window` drops one. When
every model the lane's classes name has a window, the key is the smallest of them, capped at 1,000,000 (a measured window is
rounded down to 1,000; an advertised one is used as listed), because Claude Code applies one value to every model in the session, subagents included.
A model's window is, in order, its measured one; else the window its fresh catalogue advertises (the provider's
promise, operator ruling 2026-11-13); else unknown. So a class moved to a model with no measurement takes the
catalogue's window and no longer halves the lane. An unknown model counts at Claude Code's own default,
200,000, so the key never rises above it while any class model is unknown, and is left out when every class model is
unknown. `set-window` refuses a model that is neither in the lane's catalogue nor one of its class
models. A windows file that cannot be read counts as no measured windows: refresh, materialise and the drift check
carry on as if no window were measured, on the catalogue's window or else Claude Code's own default (a measured key left in `settings.json` shows as drift until the next materialise
replaces or removes it), `show` names the reason, and both verbs refuse until the file is fixed or deleted.
`show` reports each measured window, the effective window, the rule that chose it and the models still unmeasured;
`rm` reaps the file with the rest. A stale catalogue's advertised windows are not read, so on a lane where one class
model has a measured window and another has none, the key falls to Claude Code's own default window whenever that is
below the smallest measured one; `show`, `lanes` and doctor's `models` check name that lane, with a refresh
(`overlord models refresh <id>`) or a `set-window` for the unmeasured model as the remedies. A class that moved to a
model with no measurement, and so lowered the window below the old model's measured one, is named the same way, with
`set-window` as the remedy. A new window reaches sessions
started after it; whether a session already running re-reads `settings.json` has not been measured.
A rollback to an Overlord from before measured windows is safe on a lane whose catalogue is fresh: its next successful
refresh materialises and writes the default. With a stale or absent catalogue a measured key stays until the next
successful probe, so before rolling back across this change on a lane with windows set, run
`overlord models <id> clear-window <model>` for each measured model: each one re-materialises, and clearing the last
leaves the lane with no measured window, on the catalogue's window or else Claude Code's own default.

**A refusal lowers the window (`direct` Codex lanes).** On a lane in `direct` mode ("A `direct` lane: the bridge",
below) the bridge records each context refusal in its stats file: the model, the prompt size it estimated, and when.
The hourly `ccrc models refresh`, in a pass of its own before any probe (so a failed probe never skips it) and under
the lane-files lock, lowers that model's measured window to 90% of the refused size, rounded down to 1,000, and
re-materialises, so the new window reaches the lane's `settings.json` in the same run. It never raises a window: a
model with no entry gets one capped at the lane's current window, and an entry is lowered only by a refusal later than
its `setAt` and only to a smaller number, so a `set-window` made after a refusal is never undone. Because the refused
size is an estimate, the new window is never below the largest prompt the model accepted on the lane, rounded up to
1,000; a refusal that would set less than 1,000 is skipped. Only a refusal on the lane's own route (`exec.upstream`)
counts, and only for a model a class names or the catalogue lists. Each refusal is read once: the windows file records
it under `refusalsApplied`, whether it lowered the window or was skipped (a refusal entry the build cannot read, one
that is not an object or has no positive integer `tokens`, no ISO `at`, or a key whose model part is not a model id, is
skipped `refusal-invalid` and not recorded, so each pass reads it again). The entry it writes carries `source:
"refusal"` and `refusedTokensEstimate`, the refused size; `show --json` lists its tokens and `setAt`, and those two
fields when the entry carries them, and the
refresh's JSON row for the lane carries `lowered` (each `model`, `from`, `to`, `refused`), or `lowerFailed` with the
reason when the pass could not run. To undo a lowering, `overlord models <id> clear-window <model>`: the same refusal
never lowers it again, because `refusalsApplied` survives the clear, though a later refusal can. A lowered window
reaches sessions started after it, like any new window (above).

**Holds, revert and the advance file.** Each lane may carry `~/.ccrc/models/<id>.advance.json`, a sibling of the
registry and never a key in it, so an older Overlord keeps reading the registry after a rollback. Per class it records
the family the class follows (the last part of a `<vendor>-<version>-<family>` model id), an optional hold, the
model the class had before its last automatic advance, and its last ten moves. `init codex` writes it, with a
family for every class, an empty one included. `set-class` records the move and takes the family from the new pin,
and clears it when you set `none` or a model id outside that shape, so a class you emptied by hand stays empty.
`revert <class>` puts back the model the class had before its last automatic advance, with its effort level, and
holds it there until a newer model appears (below); with no advance on record it refuses `no-previous`. Classes
always advance, so the Models sheet offers Revert alone. `hold <class>` and `release <class>`, which keep a class where
it is and let it move again, remain shell and agent verbs only: the sheet and its write endpoint never send them. Every write to a lane's model files — every per-lane verb but `show`, and
the hourly refresh's re-materialise — runs under one per-lane lock, `~/.ccrc/locks/models-<id>.lock`. A verb that
finds it held waits up to 20 seconds and then refuses `lock-busy`, writing nothing; on a box without `flock`, or
before the first lock on a box whose PATH has no `mkdir`, the verbs run unserialised, as before. The catalogue is
the one lane model file written outside the lock: the probe replaces it whole, by a rename, so a writer under the
lock always reads one complete catalogue. `rm` reaps the advance file with the lane's other model files, and never
the lock.

**Classes follow new releases (Codex lanes).** `overlord models refresh`, hourly from its timer or run by hand, can move each
class of a Codex lane (`exec.kind: "codex"`, probe `codex`) to the newest eligible model of its own family: a model the
catalogue lists as visible and the lane's discovery scope includes, whose id is shaped `<vendor>-<version>-<family>` (the
family is its last part), with versions compared part by part as integers. A class follows the family of the model it
names or, when it is empty, the family stored for it. The model must be newer than the one the class names; two ids of
one version are never chosen, nor is a model another class already names; and when the newest model of the family is one
another class already names, the class does not move at all, not even to the next one down. A normal advance goes strictly forward, to a version above the class's pin, and never waits. The one step that can
choose an older model is the retirement of a pin the catalogue no longer lists: the class moves to the newest eligible model its family
still lists only after six hours of continuous fresh catalogue sightings of that absence, timed by the catalogue's own
fetch times and never by the wall clock, and after a passing canary like any move; a gap of more than 90 minutes
between sightings, or a stale catalogue (a failed probe), restarts the count, and on a stale catalogue nothing advances. The same retirement
ends a hold on that pin. Before it moves a class the step sends one "reply OK" request (the canary) for the new model
through the lane's own shim (the loopback listener Claude Code talks to, on its `proxyPort`; see "A ChatGPT/Codex lane",
below), at the lowest effort level the model offers, and only after the shim has answered a probe as that lane: a
listener that answers as another lane, as no lane, or with more than 4 KiB gets no key, and the canary reports
`unavailable`. The request is authenticated with the lane's key, which the canary's own process reads and never puts in
an argument list or the environment, and only a 200 that carries text moves the class. Then the lane's files are
re-materialised, the model the class had is kept for `revert`, and one push says so (`<id>: <class> <old> → <new>`).
The class keeps its effort level when the new model offers it, and otherwise takes the highest level the new model
offers below it, or its lowest when none is below. A held class does not move while its hold stands, and a
Revert made while a canary is out wins. A Revert's hold records the model it moved the class away from, and the refresh
ends it, in the same write as the move, once a model newer than that one appears (a newer version of the same
family); the class then advances to it, canary first. A hand hold records no such model: it ends at the first model
newer than the one it holds. A Revert an older build wrote has no recorded model either: the refresh reads the newest
successful Revert in the class's history for it (a Revert to the same model, or one that changed only the effort,
does not count), and with none usable it records the class's current candidate as that model, which does not end the
hold on that pass; the hold then waits for a model newer than that one. A class you emptied by hand stays empty. A candidate the step cannot carry safely (a malformed row, or an effort level that begins with
`--`) is skipped for that run and never blocks the lane.

**When the step runs.** It runs after the refresh has probed, re-materialised and re-rendered every lane, so it never
delays another lane's refresh, and it spends only what is left of the invocation. Its deadline is the smaller of
`CCRC_MODELS_ADVANCE_BUDGET_S` (250 seconds by default) from then and 282 seconds after the invocation began (the refresh
unit's 300 seconds less room for the final output; a hand run is clipped the same way), and before each phase it checks
again that the phase still fits. A whole candidate (the canary, the locked registry write, reading its answer, and its
pushes) needs 221 seconds by default. A backfill (creating a lane's advance file, or settling a move a stopped run left
half done) needs 95, and it starts only if a readiness question (98 seconds by default) would also still fit. Work that
does not fit waits for the next run. Each catalogue request has a 30-second timeout (per socket operation on a Codex
lane, whose probe may refresh its token first), nothing times a probe as a whole, and the unit ends a run that outlasts
its 300 seconds; so the probe and render pass has no budget of its own, and a slow one leaves the step less time,
possibly none.

**Turning the step off.** `CCRC_MODELS_ADVANCE_BUDGET_S=0` turns it off. So does any value that is not a whole number
(`off`, `false`, `-1`, `1.5`, a space): the step is off for that run, and the refresh says so in one line on standard
error, which names the variable but not its value. The budget is read from the environment, else `~/.ccrc/ccrc.env`,
else the default, 250 (an empty value is the default too); a whole number is read in base 10 (`0250` is 250), and one over
3600 is read as 3600. The lasting place is a `CCRC_MODELS_ADVANCE_BUDGET_S=0` line in `~/.ccrc/ccrc.env`: the hourly
timer and a hand `overlord models refresh` (the one `overlord doctor`'s remedies name included) both honour it. A drop-in
(`systemctl --user edit ccrc-models.service`, then `[Service]` and `Environment=CCRC_MODELS_ADVANCE_BUDGET_S=0`; without
the `[Service]` line systemd ignores the assignment) still works as an override for that one unit, because a set
environment wins. A `ccrc.env` line Overlord cannot read turns the step off for that run and says why on standard error. A hand hold
keeps a class still only until a newer model appears. The
step also does nothing where there is no `flock`, where the lock directory is absent and `mkdir` is not to be had, or
where `timeout` cannot escalate to KILL.

**When a new model moves a class.** A run that finds a new model re-renders the lane's LiteLLM list and restarts a
running tier, and does not wait for it to come up. The step runs after every lane's probe and render, and moves a class
only when that lane's LiteLLM tier and shim answer as the lane's own, its list is fresh, the budget fits and no hold
stands. So a move can come in the same run, if the restarted tier already answers when the step reaches the lane, and
otherwise it waits for a later run. The step waits silently (no history entry, no push) while the lane's LiteLLM tier or
its shim is down, still starting, not provably this lane's or cannot be asked, while the lane's LiteLLM list is stale (a
check-only render would still change it), and while the shim is waiting out a restarting gateway. `overlord doctor`'s
`codex` check reports most of what the step waits on, though not the waiting itself: a LiteLLM list that is stale
against the catalogue (FAIL), a tier that is not provably the lane's (FAIL, or WARN while its unit is unproven), a lane
with one tier up and one down (FAIL), a tier it cannot measure (WARN), and a LiteLLM tier that is down while a session
runs on the lane (WARN). A lane with both tiers down and no live session passes, and a starting tier shows only in the
check's tier words. `overlord models <id> show` lists a model that is still unclassified and any held class, `show --json`
carries each class's recent moves, and `overlord codex status <id>` shows each tier's state; a newer model still listed as
unclassified, with no recent move, is the sign of a lane that keeps waiting. A hold keeps a class where it is only until a newer
model arrives.

**On a `direct` lane** the step asks the bridge instead of the two tiers: it moves a class only when the lane's bridge
answers as the lane's own (its `direct`-shaped `/ccgpt/lane` answer and the pid its command line proves), and runs no
LiteLLM check. The canary goes through the bridge on the same port and accepts only that answer naming this lane;
anything else, a `litellm`-shaped answer included, is `unavailable` with no keyed request. A move is the registry and
the lane's `settings.json` env block re-rendered, with no tier restart: the bridge reads no class and checks each
request's model against the lane catalogue. The refresh still renders the lane's `litellm.yaml`, so a switch back to
`litellm` finds it current, and on a `direct` lane that render never stops, restarts or starts a tier. A `direct`
lane's catalogue probe runs under the system `python3`, as its bridge does, so its auto-advance needs no LiteLLM
runtime.

**Refusals, waits and a cut-short move.** A canary that the lane answers with an error (except the shim's 502 below), or
with a 200 that ends, or passes its read cap, without text, is refused: the class stays where it is, the failure is
recorded in the advance file, and one push says so, not one a run; the refresh unit stays green and the next run
retries. A canary that cannot tell yet is not a refusal, and the class waits with no history entry and no push: the
lane's shim does not answer its probe in time, its port refuses the connection, it answers 502 after waiting out a
refused connection to the gateway, the request gets no answer before the canary's deadline (90 seconds by default), a
200 is still streaming without text when that deadline passes, or the canary refuses an argument it cannot carry
(`unavailable`, as above). A move whose re-materialise fails is recorded as a failure and pushed the same way, and the
step writes the old registry back and re-materialises it. If that re-materialise fails too, the lane's files may no
longer match its registry; if the old registry cannot be written back at all, it still names the new model and the step
keeps its intent. In both of those cases that lane's entry in the refresh's JSON answer is `ok: false` and the run exits
1. In the first, fix what the failure named. The next refresh whose probe succeeds re-materialises the lane, as does any
models verb that writes the registry or a window (`set-class`, `set-effort`, `set-subagent`, `set-window`,
`clear-window`, `discovery`, `revert`), but not `hold`, `release` or `show`. Until then, each refresh's entry for the
lane stays `ok: false` with the reason, and `show --json` carries the failed move; `show` names a settings drift only
when `settings.json` is the file left behind. In the second, the failure has been recorded and pushed while `show` lists
the new model: the next refresh whose step reaches its backfill, or the lane's next `hold`, `release`, `revert` or
`set-class`, records the move as landed; `revert <class>` records it itself and then puts the old model back and holds
it (a plain `hold` would hold the new one). A move that a stopped refresh cut short is recorded, and pushed, by
whichever comes first: the next refresh whose step reaches that lane's backfill, or the lane's next `hold`, `release`,
`revert` or `set-class`. A `set-class` stopped after it wrote the registry is recorded the same way, as the hand change
it was, and sends no push.

**Classes follow the alias (Anthropic lanes).** An Anthropic lane's sessions already launch on whatever Claude Code's own
`opus`, `sonnet` and `haiku` aliases resolve to, so Overlord never re-pins a class there. It reads which id each alias
resolves to, from Claude Code's model catalogue cache in the lane's home or from a fresh launch ccd marked, and the
hourly `ccrc models refresh` records the answer in `~/.ccrc/models/<id>.aliases.json`, under the lane lock, beside the
advance file. From it come the class labels, the effort levels each model offers and the Models sheet. A class whose id
changes gets a history entry and a `previous`, so Revert has something to put back, and one push. There is no canary:
the first launch on the new id is the proof. A class's first id is not a move. A session's effort stays keyed by its class, so it
keeps its level when the id moves, and ccd carries a level the home saved under an older id to the new one at launch,
for that session only, when the session's routing record says the lane decides. The model id each launch used is kept in the session's record. A Revert holds the class by
launching its sessions with the held id in their environment, the one case where Overlord puts a concrete model id on an
Anthropic lane, and a hold ends when the alias, seen after the hold began, names a third id. A session already running
on a replaced id is not given a typed command: the existing automatic roll relaunches it when it is idle, resuming the
same conversation, and a session whose model is not behind is left alone. This is the roll's own behaviour; Overlord claims
nothing about it beyond that. Doctor's four model-advance checks read the aliases file too: the blocked causes on
an Anthropic lane are `alias-source-absent` (no class has an id; a WARN only once the box's ccd marks alias launches,
a note before), `alias-cache-stale`, `aliases-file-unreadable` and `aliases-file-invalid`. A refusal writes nothing and
the refresh never writes over a file it cannot read: move it aside to start again.

**The push.** It is requested through the box's `notify.sh` hook, called with `--push`, which asks the server for a phone
push as well as the banner in an open console. A phone push also needs the push setup the console already needs
("Turning push on", in [Attention, notifications and answering](#attention-notifications-and-answering)); with no VAPID
keys the banner is all there is. The server grants it only for a model-class line from a lane that is codex-kind or anthropic-kind in the
roster the server itself holds, and tags it `models-advance:<lane>:<class>`, so one class's notice does not replace
another's on the phone. A line over 300 characters (a failure line with long model ids) gets the banner only, so
delivery is not promised. So does a line from a lane that is unknown to the server's roster, or neither codex-kind nor anthropic-kind there, and
the server then logs a warning that names the lane and the remedy, in its own log (`overlord logs` on the server box, which
tails `ccrc.service`). That roster is the server box's roster file, `~/.ccrc/accounts.json` or the file `CCRC_ACCOUNTS`
(in `~/.ccrc/ccrc.env`) names, read when the server starts. Nothing re-reads it for an `exec.kind`-only change: the
comparison the two boxes make of their rosters leaves `exec.kind` out, the only other re-read follows a box-token
rotation, and in this release no account route changes it. So the server box's roster must hold the lane's complete
codex row (in remote mode, copy the fleet box's whole accounts.json over this server box's accounts.json), and the server
must be restarted afterwards. A complete codex
row has `exec.kind: "codex"`, `exec.provider: "openai"`, an `exec.authDir` and two ports of its own, `exec.proxyPort` and
`exec.litellmPort`, and a codex row without them stops the server at start. In remote mode that file is a copy of the
fleet box's roster, which a later roster answer from the fleet box replaces wholesale.

A running session may keep the old model until it picks the new one up by itself or is relaunched, and nothing is typed
into one. `overlord doctor`'s `model-sessions-behind` WARNs on a running session still on the old model a day after the
move, in a turn begun after it; once the session is idle, relaunch it with `ovd stop <id>` then `ovd start <id>`, which
resumes its conversation.

### A ChatGPT/Codex lane: `exec.kind: "codex"` and `overlord codex`

**Overlord can run a ChatGPT/Codex subscription as a lane, end to end, in one of two modes**, the roster's `exec.bridge`:
`litellm`, the default and the mode a row without the key reads, and `direct` ("A `direct` lane: the bridge", below).
In `litellm` mode Claude Code talks to a loopback **shim**
(`ccgpt-proxy.py`) on the lane's `proxyPort`, which forwards to the lane's own **LiteLLM gateway** on
`litellmPort`, which speaks to the Codex backend with the lane's OAuth. The shim exists because Codex refuses
a mid-conversation `role: "system"` entry, which Claude Code sends: it turns each such entry into a user turn,
in place. The top-level `system` field is kept as the system prompt — one plain string behind a lead line
telling the model it runs inside Claude Code, not the Codex CLI — so LiteLLM carries it in Codex's
`instructions`, after the Codex CLI prompt LiteLLM always puts there. The shim also sets `reasoning.effort`
per request (the client's own, else the lane's `set-effort` default for that model), and answers `400` or
`415` for a body it cannot parse or an encoding it does not implement rather than forward it unexamined. When its
connection to the gateway is refused, as while a release restarts the gateway, it sends the same request again
every half second for up to 60 seconds before answering `502`; the optional `CCGPT_UPSTREAM_WAIT_S` (a whole
number of seconds from 0 to 600, `0` for no waiting) sets that bound, and any other connection failure (a reset, a
timeout, a connection dropped mid-request) is an immediate `502`, and an upstream HTTP error status is relayed as
it is; neither is retried, since the request may already have reached the gateway. A request is held only while its
client is still connected: once the client has closed its connection, the shim stops waiting, sends nothing upstream
and answers the old `502` (which a client that only half-closed still reads). A client with a further request already
queued behind this one (HTTP pipelining) cannot be seen to leave, so its old request is still sent when the gateway
returns; the shim's one real client does not pipeline.

**Adding one** is `overlord account add --provider openai` ("Connecting an account"), then `auth-start --method
openai-login`, `check` and `enable`. A lane can also be a roster edit. Add an entry to
`~/.ccrc/accounts.json` (`homeAble: false` keeps it an overflow lane, as above; `true` lets placement pick it;
the two ports are examples — any two free ports above 1023 that no other `codex` lane uses; `overlord account remove`
deletes an `authDir` under `.local/share/ccrc/codex/` unless told to keep it, a hand-written lane's included):

```json
{
  "id": "<id>", "label": "<label>", "configDirSuffix": ".claude-<id>", "hue": "green",
  "homeAble": false, "telemetry": "codex",
  "exec": { "kind": "codex", "provider": "openai", "proxyPort": 18001, "litellmPort": 18002,
            "authDir": ".local/share/ccrc/codex/<id>" }
}
```

```bash
overlord install                  # accounts.sh, the wrapper, the lane's usage timer, and the LiteLLM runtime for a litellm lane
overlord codex login <id>         # device-code sign-in through ccrc's auth library, into exec.authDir
overlord models <id> init codex   # seed the class registry — the launcher refuses a lane with no model class
overlord codex status <id> [--json]   # each tier: running, starting, stopped, foreign or unknown
overlord codex start <id>         # optional: the lane's wrapper runs it on every session start
overlord codex stop <id>          # every tier of the lane, in either mode
overlord codex switch <id> litellm|direct   # move the lane to the other mode (below)
```

The wrapper `overlord wrappers` writes for a `codex` row execs `ccrc-codex`, which runs `ccrc codex start`, refuses
a lane whose `settings.json` names no model, and then execs the roster's upstream Claude Code against the shim.
`start` is idempotent: it adopts a tier already answering as this lane, starts what is missing as a transient
user service (under `nohup` on a box with no user manager), refuses a port or unit it cannot identify, and
waits until the lane's tiers answer (both in `litellm` mode, the bridge in `direct` mode); `stop` stops only what it
proves is this lane's and names anything else it leaves running. The runtime is an isolated LiteLLM venv under
`~/.ccrc/runtime/codex/`, built by `overlord install` when a `codex` lane of the roster runs in `litellm` mode
(`ccgpt-runtime build`, which needs
`python3` with `venv`; pip installs the `litellm[proxy]` range `ccgpt-runtime` pins, which can take minutes) and made
current only after a behaviour probe passes; a failed build keeps the previous generation. Only a `litellm` lane runs
on it. A `direct` lane's bridge, catalogue probe, usage poll and sign-in all run under the system `python3`, so a box
whose lanes all run `direct` needs none: the install builds none there and leaves one that is there alone, the doctor
asks for none, and `overlord codex runtime remove` takes it off the box. That verb is refused, with nothing removed, while
the roster records a lane in `litellm` mode, while it cannot tell, and while a LiteLLM or shim tier of any lane still
runs. To run a lane in `litellm` mode again, build the runtime first, then switch the lane. Each generation also carries
Overlord's one patch to LiteLLM (`ccgpt-runtime patch-source` prints it): when Codex streams no delta events for a
tool call or a reply, it hands the finished arguments or text on, so parallel tool calls keep their input. The
probe is its acceptance test, and `ccgpt-runtime check` reads `mutated` for a generation that has lost it.
Per-lane state lives in
`~/.ccrc/codex/<id>/` — `lane.json`, `litellm.yaml` (re-rendered by `overlord models litellm <id>`; it carries no
`reasoning` keys because the shim owns effort) and `runtime.env`, which holds the gateway key — and logs in
`~/.ccrc/logs/codex/<id>/`. The verbs need `jq` (and every one but `login` needs `node`) and are refused on a
`server`-role box.

**One library owns the credential.** Exactly one Overlord program reads and writes `auth.json` in `exec.authDir`:
the auth library `ccgpt-auth.py`, placed beside the shim. `overlord codex login` is its device-code sign-in and needs
no Codex runtime. The check of a sign-in made through `auth-start` needs one on a `litellm` lane only: a `direct`
lane's is checked under the system `python3`. It writes nothing until the sign-in completes, so an abandoned one leaves the authDir as it was,
and it never writes over another tool's credential file. The lane has one refresher, through the library's lock:
its LiteLLM tier in `litellm` mode, its bridge in `direct` mode; every other reader only reads. Beside the
credential the library keeps `auth.json.lock`,
the checkpoint `auth.pending.json` and the non-secret `auth.status.json`, each 0600; a refresh token the token
endpoint refuses is the state `needs-signin` there, which the tier answers with a 401 at once and `ccrc codex
start` and doctor name with `ccrc codex login <id>` as the remedy. History's redaction loads the credential as a
secret source. `overlord account remove` deletes the authDir of any lane under `.local/share/ccrc/codex/`, whoever made it,
unless told to keep it ("Connecting an account"). Nothing else moves or removes one: not `overlord uninstall` (which stops the lane's proven tiers, removes the
runtime, and keeps the lane directory and logs), and not `--purge`, because the parser refuses an `authDir` under
`~/.ccrc`.

**Usage.** `ccgpt-usage.py` publishes a lane's Codex usage into `~/.cc-limits/<id>.json` — the weekly window
as `seven`, a 5h-style window as `five` only while it is active — so the swapper and the accounts screen see
real headroom instead of guessing from 429s. Each poll sends one minimal request — the lane's haiku-class
model, read from `lane.json` — with the lane's own token, and publishes what the answer's usage headers say. On a
Linux `fleet` or `both` box `overlord install` (and every update) places Overlord's own
`ccrc-codex-usage@.{service,timer}` pair and converges its enabled instances to exactly the roster's `codex`
lanes: `ccrc-codex-usage@<id>.timer` (every 15 minutes) is enabled for each, and one still enabled for an id
that is no longer a `codex` lane is disabled. A lane's instance is withheld — and disabled if Overlord had enabled
it — while another tool's `ccgpt-usage@<id>.timer` is enabled for that lane, because two publishers would race
its `~/.cc-limits` row (the install names the unit to disable, and never disables it for you; Overlord's own poll adds
no credential race, because it only reads through the auth library and never refreshes, but that other timer
refreshes outside the library's lock, so it can still race the tier's refresh); a roster it cannot read converges
nothing, and each of those is a degraded step. macOS places none. The publisher reads the lane's credential
through the auth library and never refreshes it or starts a
sign-in: an expired token fails the poll `token-expired`, and nothing is published until the lane's tier refreshes
it on its next request; a credential that needs a sign-in fails it naming `ccrc codex login <id>`, and one it
cannot use (`credential-unusable`) names `ccrc doctor`, or `ccrc update` and then `ccrc codex login <id>` after a
`config-error`; with a library it cannot load (`auth-library-absent`) it names `ccrc update`. The unit is bounded at 300 s.
On a `direct` lane the poll first reads the usage headers the bridge kept from its last upstream reply (the stats
file's `usageHeaders`, below): when they are at most 15 minutes old and carry the primary figure, the row is built
from them and published with no request and no credential read; otherwise the poll makes its one request, sending
`originator: ccrc` (a `litellm` lane's sends `codex_cli_rs`, as before). Doctor's `codex`
check WARNs when a lane's timer is not enabled, when another tool's is, and when the lane's row is missing or
stale: on a `litellm` lane (and on one whose mode cannot be read), older than three polls (45 minutes, the row's
time being when its poll wrote it); on a `direct` lane, last measured more than an hour ago (three polls plus the
bridge's 15-minute freshness window, because its row carries the time the bridge measured it). A timer enabled
longer than that bound with no row published is a WARN too. `overlord account remove` disables the removed lane's instance and `overlord uninstall` every
one, each found through systemd's own enablement links rather than the roster. Because the lane's `telemetry` is
not `anthropic`, its sessions never get `--remote-control`, placement never sends it `fable`-class work, and
the rescue never chain-waits it.

**A `direct` lane: the bridge.** In `direct` mode one process answers Claude Code, the **bridge**: the same
`ccgpt-proxy.py` started in its direct mode, which imports Overlord's standard-library package `ccd/codexbridge/` from the
box's installed tree and speaks the ChatGPT backend's Responses route itself, with no LiteLLM gateway and no LiteLLM
prompt. It listens on the lane's `proxyPort`, takes the lane's gateway key (read in its own process, never put in its
environment) and runs under the shim's unit name, so the launcher and Claude Code's settings do not change and the shim
and the bridge can never both serve the lane's port (the LiteLLM tier has its own port and unit, so it can still run
beside a bridge, for example a LiteLLM tier started by hand; `start` then refuses the lane `retired-tier-running` and doctor FAILs
it, below).
It runs on the system `python3`, 3.9 or later (below that `ccrc codex start` refuses `python-too-old`), and its tier
needs no LiteLLM runtime. It sends `originator: ccrc` and a ccrc user agent, never presenting itself as Codex. Claude
Code's top-level system prompt travels as the first developer message, with no `instructions` field and no prompt of the
bridge's own; a lane directory holding the marker file `bridge-instructions` (no Overlord code writes it) sends it as
`instructions` instead. Four more marker files, `bridge-reasoning-all-turns`, `bridge-verbosity`, `bridge-turn-state`
and `bridge-service-tier-fast`, each add one part of native Codex's request (below). A
mid-conversation `role: "system"` entry becomes a developer message in its place, and effort follows the shim's own rule
(above). Each reply's blocks are built from the upstream's finished items, except that a message's first text part
streams live as it arrives (so a long compaction summary shows as it is written), and each reply streams zero usage in
`message_start` and the real figures in `message_delta`, where the three input fields Claude Code adds up sum to the
upstream's `input_tokens`: so Claude Code's own proactive compaction fires at the lane's window less 33,000 tokens (the
window less `min(max_tokens, 20000)` less 13,000, measured on Claude Code 2.1.308). A silent upstream gets a `ping`
every 15 seconds, and the upstream idle bound is 300 seconds, as in Codex. A context overflow is answered as Claude
Code's own `prompt is too long: N tokens > M maximum`, so it compacts; N is the bridge's estimate, because the backend's
overflow message carries no counts. A usage limit is a 429 `billing_error` and a policy refusal a 400 `policy_blocked`,
each with `x-should-retry: false`. Retries are Claude Code's, except three: the bridge sends an upstream request again
once after it refreshed a token the upstream answered 401, once without the request markers' additions after a 400
(below), and, for a short provider failure, as the next paragraph says (a reply the upstream marks unfinished is
continued inside the same message, at most three times).
`count_tokens` is answered locally, from an estimate seeded at 3.5 bytes per token and
calibrated on the lane's own replies, for any model. A `/v1/messages` request for a model the lane's catalogue does not
list is answered 404 locally and never sent upstream.
**A short provider failure is absorbed** (D-9078). The lane's launcher gives Claude Code two retries, because a
retry of a request that timed out costs 870 seconds, so without this a provider overloaded for a few seconds ended the
turn. While nothing of the message has reached Claude Code, the bridge tries again itself when the upstream answered
overloaded (529) or unavailable (503), or could not be reached: after about 1 second, then doubling to 20, each wait
spread by a quarter, until 120 seconds after the message's first attempt. An upstream `retry-after` is waited out when it
fits in that time; one that does not, and any attempt that itself took 30 seconds or more, is answered at once, so a slow
request is never sent again. Rate limits, plan limits, policy refusals, overflows, ineligible plans, refused tokens and
every other 4xx are answered at once as before, and so is a response that reached its end. When the time is spent, the
client gets the error it always got. The wait ends as soon as the client closes or the bridge is stopped. Only a request
carrying Claude Code's beta is held, so another caller of the lane (the models canary) keeps its own deadline. An absorbed
failure is no `5xx` outcome and is not written to the credential's status file; the stats file's `parity` row counts it in
`absorbed`, by `overloaded`, `unavailable` and `transport`.
The credential's refresher is the bridge: it checks every minute and refreshes at about half the token's lifetime,
through the library's lock.

**Moving a lane: `overlord codex switch <id> litellm|direct`.** The switch holds the lane's lock from start to end (and the
roster writers' lock while it writes the roster). It stops the outgoing tiers (the shim, then LiteLLM; or the bridge),
measures every tier of the lane down, records the mode in `~/.ccrc/accounts.json` (`exec.bridge: "direct"`; a switch
back deletes the key, so the row reads as it did before), re-renders `lane.json`, reads the new mode back from it, and
then starts the incoming tiers through `ccrc codex start`. Between the stop and the start nothing refreshes the
credential, so it changes hands without a race. A lane already in that mode with its tiers up answers `already`. A tier
that will not stop, or a port or unit the switch cannot identify, ends it with nothing written; a failure after the
roster was written leaves the lane down and named, with the way back, `ccrc codex switch <id> <old mode>`, and nothing
the switch stopped is restarted behind your back. A hand edit of `exec.bridge` is not a switch: the next render writes
it into `lane.json`, and `ccrc codex start` then refuses `retired-tier-running` while the other mode's tiers run, as it
does whenever they run beside the lane's own (two refreshers on one credential); `overlord codex stop <id>` stops every
tier of the lane, in either mode. `exec.upstream` names the route: `backend`, the default, is the only one this build
runs, and `siwc` is refused `upstream-unsupported` by `start` on a `direct` lane and by a switch to `direct`. To cure
it, set `exec.upstream` back to `backend` (or remove it) in `~/.ccrc/accounts.json`, then run `overlord doctor --fix`
(it re-renders `lane.json` from the roster: `start` reads the upstream from `lane.json`, which a roster edit alone
does not change), then re-run.

**What a `direct` lane writes.** Beside `lane.json`, whose `bridgeFiles` names them, the bridge keeps two files in the
lane directory, each 0600: `bridge.stats.json`, its one non-secret output, and `reasoning.sqlite`, the reasoning store
(and, only behind its marker, the per-request record below).
The stats file holds counts, sizes, names and request ids: requests and the largest prompt accepted per route and
model, each context refusal with the size it estimated and when, outcome counters, the protocol names it met (bounded,
else `unrecognised`) and those it does not know, the upstream request id of its last error, and the `x-codex-` usage
values of the last reply, kept only in the numeric shape the usage poll reads. It never holds a request or reply body,
a token, any message content, or any other header value (the reply's media type is counted as a name,
`content-type:<type>`). The store holds the upstream's encrypted reasoning items under
hashed keys, nothing else, for 14 days and at most 256 MB, the oldest evicted first. At each start the bridge runs
sqlite's `integrity_check` on the store: a damaged one is renamed `reasoning.sqlite.damaged-<UTC stamp>`, its `-wal`
and `-shm` beside it, only the newest such copy is kept, and a fresh store is made, so only the model's earlier
reasoning is lost. A store that cannot be used otherwise (a failure while the bridge runs, or a locked file at the
start) is switched off for the rest of that process: every request is answered without earlier reasoning replayed,
until the next start checks it again. The stats file's `store` entry says which, for the process that wrote it: `ok`,
`set-aside` or `disabled`, with the reason and time (a file with no entry is from a bridge that predates it, never
`ok`); `overlord codex status <id> --json` shows it under `bridge.store` (`null`: the bridge predates it). On a `direct` lane doctor's `codex` check WARNs on `disabled` until a restart (`overlord codex stop <id>`, then
`start`) writes a fresh entry (for `store:newer-version`, a store a newer build wrote, a restart changes nothing: run
that build, or move the store aside by hand), and on a set-aside copy for as long as it is in the lane directory: the
WARN is read off the directory, so it survives a restart, until you delete the copy with its `-wal` and `-shm` (it says
the bridge serves from a fresh store only while the entry is `set-aside` and names that copy; otherwise it only names
the copy, and under `disabled` the line above it names the repair). `overlord codex status <id> --json`
adds `mode`, `upstream`, `tiers.bridge` and `bridge` (the stats file's time, last upstream request id, refusals,
outcomes and unknown names; `null` when there is none). Doctor's `codex` check reads the lane by its mode: on a
`direct` lane the bridge tier's running, stale (a WARN, cured by `ccrc update` (`--force` on a box already converged),
which restarts a running, proven, stale bridge, or by `overlord codex stop` then `start`; `overlord doctor --fix` restarts it
only when the same run re-placed the shim, the runtime or the auth library for another finding, and neither starts a
stopped one), foreign and unmeasured
rows; a FAIL, `runs a retired refresher`, when the lane's LiteLLM tier or shim runs beside it; a FAIL for the `siwc`
route; no half-up row and no `litellm.yaml` row. On a lane in either mode, a stats file, store, request record or its
older generation that is not a regular file of mode 0600 is a FAIL. Removing the lane reaps both files, the store's
set-aside copy, the recordings directory, the request record with its older generation, and the marker files, the four
request markers and `record-requests` below among them, with the rest of its state.

**The stats file's `parity` section** measures what parity with native Codex hinges on, per route and model, from what
the bridge already receives and sends, so nothing new goes on the wire (D-8618). Each row counts the upstream responses
that reached `response.completed` or `response.incomplete` and their input, cached, output and reasoning tokens; the
`reasoning.effort` each request carried (`none` when it carried none); whether the model that answered is the one asked
for; the service tier the response named (`servedTier`: `priority`, `default` and so on, `absent` when it named none, at
most 16 tiers, then `overflow`); the backend's `input_transformations` by type, action and reason, so `reasoning:removed:turn_boundary` counts the
earlier reasoning the backend dropped; each reasoning-store lookup by what it found (per lookup, so a long conversation
counts its old turns again); and the milliseconds to the first output and to the end, in fixed buckets, and beside the
first output's, for a response that finished a reasoning item before its first output, the milliseconds to the last such
item (`reasoningMs`, the same buckets), so a slow first output reads as reasoning or as waiting (D-8633). Every name in
it is bounded like the others. It is not drift: nothing in it reaches doctor's WARN or the watch's drift check, and
`overlord codex status` does not show it. The stats file is written at most every 10 seconds while answers come, and again
once the bridge has been idle for 10 seconds after its last answer, so a run's figures are on disk soon after the run
ends rather than at the next request (D-8624).

**The request markers** close four gaps between the bridge's request and native Codex's (D-8622, D-8623, D-8632). Each
is off until an operator touches its file in the lane directory (no Overlord code writes them), and each is read at every
request:
- `bridge-reasoning-all-turns` adds `reasoning.context: "all_turns"`, after the effort, for a model whose catalogue row
  says `useResponsesLite: true`;
- `bridge-verbosity` adds `text.verbosity`, the row's `defaultVerbosity`, for a row that says `supportVerbosity: true`,
  in one `text` object with an output format;
- `bridge-turn-state` sends back the `x-codex-turn-state` header the backend set at the start of a Claude Code turn, on
  every later request of that turn. A turn is the requests that share their latest user message holding no tool
  result: the same message at the same place in the conversation, so two turns that open on the same words are two.
  The value is kept in memory only, for at most 256 turns, and is cleared when the credential's account changes.
- `bridge-service-tier-fast` sends `service_tier: "priority"`, native Codex's Fast mode, right after `stream` in every
  request, compaction requests included, for any model: nothing in the catalogue gates it. The `parity` row's
  `servedTier` shows which tier the backend answered with, so whether it honoured the request can be read there.

The bridge never sends Codex's internal Lite header, or the routing hint Codex sends beside a service tier. When the backend answers 400 to a request that carried any of
these, the bridge sends it once more without them, and sends none of them for the rest of that message; it does not
for a context overflow or a policy refusal, which no removed field cures. The client sees only the second answer, and
the first is not written to the credential's status file. The `parity` row counts the requests that carried each
marker (`markers`), each marker a fallback dropped (`fallbacks`), and the turn-state values captured and sent back
(`turnState`), never a value.

**The per-request record** (D-8619) is one JSON line per upstream answer, for the parity eval, which joins a run's rows by
its Claude Code session id and a time window. It is off until an operator touches `record-requests` in the lane
directory (no Overlord code writes it), and it is read at every answer; with no marker nothing is written, and the marker
changes nothing on the wire or in the client's answer. The file is `lane.json`'s `bridgeFiles.requests`,
`bridge.requests.jsonl`, mode 0600, appended one whole line at a time and never through a symlink; at 16 MiB it is
renamed to `bridge.requests.jsonl.1`, replacing the older one, so at most two generations (32 MiB) are kept. A
`lane.json` rendered before the record existed names no file: the bridge, the live probe and lane removal accept it,
and the bridge then writes no record and says so once in its log. Overlord reads such a `lane.json` as stale, as one from
before the bridge, so `ccrc update` re-renders it (its codex-lanes step), as do a lane start and `overlord doctor --fix`;
until then doctor FAILs it as a `lane.json` that disagrees with its roster row, never as a record file.
Each row holds, in order: `v` (1), `at` and `postAt` (UTC milliseconds when the answer ended and when the request
started), `session` (the session id when it has the shape of one, at most 128 characters, else null), `subagent` (true
for a subagent's request, never its id), `message` and `post` (the client message's number in this process, and the
request's index within it: continuations and retries count on), `route` and `model` (the `parity` row's), `status`
(null when no answer came), `outcome` (the word the stats file counts for what the bridge did with the answer: `2xx`,
`continuations`, `continuation-cap`, `refresh-after-401`, `4xx`, `5xx`, `client-gone`, `drain-cut`, `fallback` for the
400 that started a fallback, or `absorbed` for a failure the bridge tried again), `served`, `servedTier` (the `parity` row's word for the tier the response named, or
`absent`), `effort`, the four token counts, `firstOutputMs`, `reasoningMs` (null when no reasoning item finished before
the first output) and `totalMs` (whole milliseconds, from the same instants the `parity` histograms bucket), `inputTransformations`, `replay` (the message's
reasoning-store lookups, on its first request only), `markers`, `fallback` and, when set, `turnState`. A field the
answer did not reach is null, and so are `served`, `servedTier`, the token counts, `inputTransformations`,
`firstOutputMs`, `reasoningMs` and `totalMs` of every answer the `parity` row counted no response for (a non-2xx, a stream that broke, even one that
released output first), so the `parity` histograms rebuilt from the rows are the stats file's own. It never holds conversation text, a tool name, the
prompt cache key, a turn-state value, a header value other than the session id, an account id or a token. A row that
cannot be written (a full disk, a directory in the file's place) never fails the request: the stats file counts it as
the outcome `requests:write-failed` every time, and the log says so once per bridge process, whatever the cause,
naming the first one's (`record-requests write-failed eisdir`, say).

**A restart cuts long streams.** The bridge runs under the shim's unit, so a restart (a rollout's install restarts a
running bridge whose bytes are stale; a switch stops it) is a stop, then a start. On the stop the bridge closes its
listener, a stream that finishes within 5 seconds (`DRAIN_S`) ends normally, and every stream still open then gets one
`api_error` event, so Claude Code sends it again. Overlord's stop waits 10 seconds before a KILL under `nohup`, and the
user manager's stop timeout under systemd (90 seconds by systemd's default; a box that sets it below 10 cuts the drain
short). Between the close and the new process's bind nothing listens: Claude Code retries a lane's request twice, at
about 0.6 and 1.1 seconds (measured on a 429; a refused connection is assumed to follow the same schedule), so a
request, or a cut stream's re-send, that lands more than about 1.7 seconds before the new bind fails its turn.

**Switch a `direct` lane back before a rollback** to a build from before the bridge: `overlord codex switch <id> litellm`
for every `direct` lane first. An older build reads the bridge's lane answer, `{"lane": <id>, "mode": "direct"}`, as a
listener it cannot identify, so its `ccrc codex start`, which every session launch on the lane runs, refuses and starts
nothing, and its `stop` leaves the bridge running. The running bridge keeps serving the sessions already open, but no
new session on the lane starts. An unattended rollback (the update watchdog's) lands there with nobody to switch first;
the way out is `ccrc update --to <a build with the bridge>`, then `overlord codex switch <id> litellm`. LiteLLM is never
started beside the bridge, so the credential still has one refresher.

### Placement honors the disabled marker

`~/.cc-sessions/<wrapper>-disabled` used to be a **UI-only** kill-switch:
`server/src/limits.ts` parsed it for every lane, but ccd itself honored it
for exactly one (`gpt`, via `_gpt_enabled`) — `touch`ing it for any other
wrapper hid the account from every picker and changed nothing about where
ccd actually placed sessions. ccd now generalizes the check:

- `_lane_enabled <w>` — true iff `~/.cc-sessions/<w>-disabled` is absent.
- `_account_ok <w>` — true iff the wrapper is executable **and** its lane is
  enabled. `_gpt_enabled` is now just `_account_ok gpt`, same file, same
  semantics, one definition.

Both of ccd's automatic pickers gate on `_account_ok`: `_ws_least_loaded`
(`ws-add`'s placement rule) skips a disabled or missing lane outright, and
`_swap_target`'s candidate loop does the same, as does its "home recovered,
go back" branch — a session never auto-rotates back onto a home that has
since been disabled. **The two "stay put" branches are unchanged on
purpose**: disabled excludes a lane as a *destination*; it never evacuates a
session already sitting there. Manual placement (`ovd start`, `ovd swap`,
`ovd prefer`) overrides the **disabled** gate — naming a wrapper by hand is an
operator override by construction — but it is not a blanket override of every
placement rule, because all three verbs refuse a target whose pool disagrees
with the project's unless you pass `--cross-pool` (see "Account pools" below).
One correction to that override: `ovd
start` no longer **rewrites** an existing row's account. For an id that
already has a registry entry, the registry's own `wrapper` wins and a
differing argument is only a warning naming the verb that would actually move
it (`ccd swap`); `ovd swap` stays the only verb that moves a session between
accounts. `ovd start <id>` and `ovd enable <id>` also take a one-argument
form now, for exactly the reason this matters: a session keeps the id it was
born with across every swap, so an operator reading the account off the board
and typing it back into the two-argument form used to mint a *second* id for
a session that already existed — the one-argument form takes the existing
row's id whole and starts it under whichever account the registry says it is
actually on.

**Pressure alone still never refuses a class-less placement** — a fully pinned account is
still the least-bad choice, and the headroom display is the warning, not a
refusal. A session placed *with a model class* (`ovd ws-add --route class=<c>`) is where pressure counts: a
lane whose seven-day figure stands at the swap ceiling (`SWAP_CEILING`, 98%) — or, for `fable`, whose Fable
share is at its ceiling or whose backend is not Anthropic — cannot serve that class, so placement takes the
least-loaded lane that can, steps one class down when none can (which helps for `fable` only — the other three
classes read one seven-day figure against one ceiling), and refuses an explicit `--route class=`
rather than land it where it cannot run. If *every* home-able lane is excluded — missing, disabled, outside
the project's pool, or (for an explicit class) unable to serve it — `ws-add` refuses **before creating
anything** — no worktree, no branch, no registry entry — naming each lane and why (`missing`, `disabled`, a
pool or projection mismatch, or `class=<c>-unservable`): `die "no account available for placement — … —
nothing was touched"`.

That refusal only covers the *declared* case; the undeclared one is handled by the score, and since stage 2a's
"unknown is not zero" fix the quiet account ranks **last**, not first. `_limit_field` prints nothing for a
sample its own window has outlived — a `five` older than 18000s, a `seven` older than 604800s, or either past
its own `resetAt` — and `_limit_score` answers `""` unless both windows are measured (a limits row that
declares `fiveWindowMinutes: 0` is scored on `seven` alone). `_ws_least_loaded` skips an account with no
score, and falls back only when nothing was scored: to the first eligible account the roster says can report
(`telemetry: "anthropic"`), then to the first eligible account at all, and — only when the health probe has
condemned every eligible lane — to the first auth-dead one. A lane whose provider is failing
(`~/.cc-sessions/<id>-provfail`, below) is left out of all of that until no unmarked lane with a live credential is
eligible; then the same rule runs over the marked ones, so it is tried last and never refused. `_swap_target` ranks an unscored candidate at
`100`, below every scored one, a lane whose provider is failing at `101`, and an
auth-dead one at `102`, below that. So an account nobody has heard from
in a week takes work only when nothing measured can, and the server's `projectHome` forecasts the same
tiers (with one difference: it scores a `telemetry: "codex"` lane, which ccd's placement leaves out of its
measured tier). The accounts screen's "last reported *age*" line still tells you which case a pick was, and
`touch`ing `-disabled` is still how an operator excludes a lane outright.

The server mirrors only the half it can honestly see. `projectHome` filters
`disabled` lanes before scoring, and returns `null` when every home-able
lane is excluded — `ProjectedHome | null` on the wire (`GET /api/accounts`'s
`projected` field), rather than inventing a target. It cannot see `-x`: the
server has no filesystem authority over `~/.local/bin`, so a projection can
still name an account whose binary is gone. **ccd's refusal at `ws-add` is
the authority; the server's projection is a best-effort forecast of it.**
Kept in lockstep with the bash by the shared fixture harness
(`server/test/fixtures/leastLoaded.ts`, run against both implementations).

Sign-in is **measured, never declared**, and the two facts are kept apart. The `-disabled` marker is
operator intent: `touch`/`rm` by hand, or `overlord account disable --id <id>` / `enable --id <id>`, which take
the placement lock — and `disable` refuses to switch off the last placeable home-able lane
(`last-enabled-home`); `overlord account add` and `declare` write it for every lane they create. A dead
credential is a different file, `~/.cc-sessions/<id>-authdead`, written by the health probe or by a rescue
off a 401; it costs a lane preference, never eligibility, and `_account_ok` never reads it. A lane whose provider answers
turns with errors is a third file, `~/.cc-sessions/<id>-provfail` (`"<epoch> <word>"`), written once a minute by the fleet
limit watchdog's pass when three consecutive provider failures of one session, or a fresh owed one of each of two, stand on
that lane with no newer good Stop there. It ends at a newer good Stop and means nothing 30 minutes after it was written. An
automatic move does not return a session to a home that is marked and ranks a marked lane behind every other but an auth-dead
one, never ineligible, and a new workspace is placed on one only when no other lane can take it; `ovd swap`, `ccd swap-self` and `ovd prefer` never read it. The probe is
described under "Account health and the telemetry keepalive" below; `overlord account check` is how you measure a
`login` lane.

### Account pools: tagging a project to a set of accounts

**The rule, once.** An account carries an optional pool name; a project carries
an optional pool name; an account may serve a project when either side is
untagged or the two names are equal. That is the whole policy. An account is
tagged centrally (from the Accounts screen) or by a declared default in
`~/.ccrc/accounts.json` (`"pool": "pool-a"`, carrying `id`'s grammar); a project
is tagged by a one-token file at `~/.cc-sessions/pools/<project>` on the fleet
host. **Untagged means unconstrained** — every account and every project starts
untagged, and tagging only ever tightens, so nothing on the box behaves
differently until you tag something.

**`ccd` decides; the server refuses and forecasts.** Every place ccd chooses an
account applies the rule: `ws-add`'s placement, the 5 s auto-swap tick, and the
manual verbs. The server reads the same file through the agent and uses it for
three things — refusing a swap or a create it can already see is wrong
(`409 pool-mismatch`, or `503` when the tag cannot be read), forecasting where
the next workspace would land, and composing the pool state every PWA surface
renders. It never places a session and it never writes the marker itself — the
phone's tap runs `ccd project-pool` on the fleet box, and the agent's write root
is unchanged.

**The account side is central and leased.** The pool chip on each rostered
account's row of the Accounts screen (`/accounts`, above) opens an editor: the
pools accounts already carry, **no pool**, and a field for a new name.
`POST /api/pools/accounts/:id` (`{"pools": ["pool-a"]}`, or `[]` to clear; one
pool per account, `multi-pool-not-supported` otherwise; session-gated when the
auth gate is armed, no box token) records it in `pool_edges` in the server's
`~/.ccrc/coord.db`, journalled to `~/.ccrc/pool-edges.log` under an epoch that
only rises. A central tag wins; the `pool` key in `accounts.json` stays as the
lowest-precedence default, so clearing a central tag lets a declared one take
over — the editor says when a tag is the roster default.

**The fleet places from a leased projection.** The fleet host never asks the
server at placement time. `ccd-pool-sync.timer` — installed on a Linux
`--role fleet` box and by `deploy.sh agent`, firing every 60 s — pulls
`GET /api/pools/epoch` with the box token: the RESOLVED pool per account
(central, else declared in the server box's own `accounts.json`), written to
`~/.cc-sessions/pool-epoch` only when the whole answer arrived. On that box ccd
places from that file alone. The document carries a lease (`CCRC_POOL_LEASE_MS`
in the server's environment, default 15 minutes) that every pull renews. On a
box running the timer, a projection never pulled reads `unreadable` and one not
renewed within its lease reads `stale` — two words, two remedies (the file
versus the control-plane link), never folded into untagged — and either refuses
placement into a **tagged** project; untagged projects place as before. A box
with no `ccd-pool-sync.timer` — `--role both` or `--role server`, the
single-box default, or any macOS box — has none of this: with no projection on
disk it reads the declared tag, as before, so there a central tag is the
server's refusal and forecast while ccd's own placement still follows
`accounts.json`. The PWA says so: `ccd caps` prints `pool-sync-absent` there,
and the account pool chip dims with "not applied on this install — no pool-sync
timer", and the editor says ccd places by the roster's declared pool while the
server's forecast and swap check use the tag (D-8283). The server never nudges; convergence is the timer's pull
alone, so a central change reaches the fleet within about a minute. On a fleet
box running the timer, the fleet header shows `epoch N / observed M` (or
`observed never synced`) while the fleet's projection lags the server's epoch;
on a box with no timer there is no projection to lag, and the same header reads
`epoch N / observed never synced` for good (`epoch 0` until a central tag is
set) without meaning anything. `overlord doctor`'s `pool-sync` check FAILs a fleet
box whose projection was never written (after a two-minute grace from install)
or is past its lease, and skips a box with no timer.

**Tagging.** From the phone: tap a project card and pick a pool. The list is
derived from the pools your accounts actually carry, central or declared, and
the project sheet never takes a brand-new name — deliberately, because a pool
with no account in it is the shortest path to a stranded session. A pool is
created on the **account** side: the pool chip on an Accounts-screen row takes a
new name (above). The shell verb still accepts any legal name, and warns
`no rostered account is in pool <name>` when no declared tag carries it. From a
shell on the fleet host:

```bash
ovd project-pool --project demo --pool pool-a   # tag
ovd project-pool --project demo --clear         # untag; always allowed, even for a deleted project
echo pool-a > ~/.cc-sessions/pools/demo         # the 2 am idiom; the trailing newline is stripped
ls ~/.cc-sessions/pools/                        # every tag on the box, in one listing
```

The file holds one token matching `^[a-z][a-z0-9-]{0,31}$`, and the reader
answers one of four words — `named <n>` for a usable tag, `untagged` when there
is no file at all, `malformed` for a file whose contents are not one legal token,
and `unreadable` when the reader cannot decide at all. Read that last one
carefully: four of its six arms are DIRECTORY-level — an unsearchable `$REG`, a
`pools/` that is a dangling symlink, not a directory, or not searchable — and
they fire while the project's own tag file is perfectly good, so `chmod 0600
~/.cc-sessions/pools` reads `unreadable` for every project on the box. The remedy
is on the directory, not on the file.
Anything but that token — two words, an uppercase letter, a directory in its
place, a file the reader cannot open — is `malformed` or `unreadable`, and
**neither is ever quietly downgraded to untagged**: on a tag nobody can read,
nobody decides. Creation refuses naming
the path, the auto-swapper holds where it is, and the server answers 503. A
typo strands one project, which is the point of one file per project.

**Why the tag lives there.** `~/.cc-sessions/pools/<project>` is a dotless
subdirectory of the registry, beside the switches you already touch by hand
(`<wrapper>-disabled`, `coordinator-paused`). Two other homes were designed in
full and rejected. Inside the project's own checkout (`<project>/.ccrc/pool`)
puts policy in the tree every session runs in: one `git clean -fdx` deletes it
and the project silently reverts to unconstrained, and one `git add -A` commits
a pool name into a public repository. One JSON document for every project
(`~/.ccrc/projects.json`) makes a single hand-typed trailing comma unreadable
for *every* project at once — no placement and no rescue anywhere on the box
until somebody fixes it. `$REG/<project>.pool` was not an option either: session
ids are `<wrapper>-<project>`, so tagging a project named `acct-a-demo` would be
writing session `acct-a-demo`'s own registry field.

**What the tag outlives.** Nothing that cleans up a workspace touches it —
`ws-rm`, `ws-reap`, `ws-gc`, `ws-archive`/`ws-restore` and `forget` never name
`pools/` — so a project's tag survives every one of its sessions and workspaces.
It is operator intent, not session state. `overlord uninstall` leaves it too, like
the `-disabled` markers and the rest of the registry's operator switches. And
like every other marker it is **not backed up**: the backup set is ccd, the
units, the served dists, coord.db, `~/.ccrc/memory` and three `~/.cc-sessions`
files (`session-hook.sh`, `compact-card.mjs`, `notify.sh`) — never
`~/.cc-sessions` markers. A box rebuilt from a backup comes back untagged, which
is to say unconstrained, and nothing says which: the PWA shows the same
`no pool` chip it shows a project that was never tagged. The account side's
central tags live in coord.db, so they are in that set.

**Retagging a running project, and when it takes effect.** A retag is not a
restart. Within one 5 s tick, every session of that project whose *home* account
is out of pool is re-seeded to an in-pool home (a `rehome` line in `swap.log`
and a `rehome` act in the lifecycle journal), and every session whose *current*
account is out of pool becomes a must-leave. When it actually moves is the part
worth knowing: the move goes through the same two gates every auto-swap does —
`SWAP_COOLDOWN`, 900 s since that session's last landed swap, and
`SWAPBLOCK_COOLDOWN`, 1800 s since a refused one — so a session that swapped in
the last quarter hour keeps running on the wrong-pool account until its gate
opens, and then goes with an `auto-pool` line. Two sessions do not wait:
a hard-blocked one takes the rescue arm immediately, and a session under a
program hold does not move *at all* until it is released — a retag never breaks
a hold. The visible waiting state is the `off-pool` marker on the session row
(`data-marker="off-pool"`, its sentence in the title and in the session
header's details): this session is running in one pool while its project is in
another, which is exactly true, and reads as "queued", not "stuck". Retagging
deliberately does not bypass `SWAP_COOLDOWN`; that gate exists to stop a swap
storm and a retag is not a good reason to reopen one.

**An empty pool strands, loudly.** When a session is hard-blocked and no account
in its pool can take it, ccd **stays in the pool** and makes the state visible
rather than crossing out of it: a `stranded` line in `swap.log` naming each
candidate and the first reason it failed (`pool=…`, `disabled`, `missing`,
`limit`; when nobody can decide, one token naming the file instead,
`tag:<state>` or `projection:<state>`; when the only in-pool accounts with room
are ones this session left blocked inside the hour, one sentence naming the best
of them, stage 4's do-not-bounce), a marker on the row, one notify banner
(`cc swap STRANDED: …`, floored to one per 1800 s so a scrolling limit banner
cannot storm it), a stranded cell on the session row and an `N stranded` count
on the project card. Three remedies, all yours: enable a lane in that pool (`rm
~/.cc-sessions/<wrapper>-disabled`), tag another account into the pool (its pool
chip on the Accounts screen), or untag the project
(`ovd project-pool --project <p> --clear`). Nothing stamps a cooldown, so
recovery needs no further action — the first tick on which an in-pool account
has room rescues the session and writes `unstranded`; a do-not-bounce strand
waits instead for an account it did not just leave, or for the skip on the one
it left to lapse (`RESCUE_CHAIN_WINDOW`, or sooner at that rescue's logged
`reset=`). This also
made an **older** silence loud: a hard-blocked session with every account at
ceiling used to retry every 5 s forever with no marker and no log line, and it
does not any more, tagged project or not.

**Crossing on purpose: `--cross-pool`, which is not `--force`.** `--force` means
one thing and still means only that — accept the transcript loss a swap costs. A
crossing is a different decision, so it takes its own flag on `ovd swap`, `ovd
start`, `ovd enable` and `ovd prefer`, and the two compose. From the PWA the
mismatched accounts sit behind a **show other pools** disclosure in the swap
sheet, and picking one there is what sets the flag; a plain pick posts the body
it always did, and a mismatch comes back `409` with the sentence naming both
pools. The new-session sheet does the same for a project in another pool. Every
crossing writes a per-session marker, and that marker is what stops the pool
machinery undoing the crossing on the next tick. What each verb ADDS to
that marker differs, which matters if you audit crossings from one record rather
than the other: `swap --cross-pool` writes BOTH a `cross-pool` line in `swap.log`
and a `dec.crosspool` act in the lifecycle journal; `prefer --cross-pool` writes
the journal act and no log line; `start --cross-pool` writes the marker alone. It is deliberately narrow. `swap --cross-pool` moves the session and
leaves its home alone, so when home recovers the session returns home exactly as
it does after any manual swap today — and that return is a move off the crossed
account, which ends the crossing (`crosspool-ended`). To stay crossed through a
home recovery, move the home: `ovd prefer --cross-pool`. **Automatic moves never
cross**, marker or no marker: the candidate loop stays pool-filtered in every
case.

**Deploy order, and what half-deployed looks like.** Pools touch `ccd/`, so the
fleet host goes first — `ccrc rollout`'s default order; on the fallback lane,
`bash deploy/deploy.sh agent <host>`, then `bash deploy/deploy.sh`.

| State | What you see |
|---|---|
| New server, old `ccd` | Tags display but nothing on the fleet enforces them: the chips dim, the fleet banner says the fleet host's ccd does not honour project pools yet, the tag route answers `501` and so does a cross-pool tap. The server's own refusal still stands — a mismatched swap gets `409`, so this state produces refusals, never wrong placements. An account's pool chip dims the same way (`fleet ccd predates account pools`): a central tag is still recorded, and nothing on the fleet reads it yet. |
| New `ccd`, old server | The fleet enforces everywhere and strands loudly; the PWA has no override yet, so a mismatched swap dies inside ccd and surfaces as a `502` carrying ccd's own sentence. |
| New `ccd`, old `accounts.sh` | On a box with no `ccd-pool-sync.timer`, every account reads untagged — the pre-pools behaviour, no noise. A fleet box running the timer places from its pulled projection, so the old file does not decide its account side. |
| A fleet box whose `ccd-pool-sync.timer` has not pulled yet, or whose last pull is past its lease | Placement into every **tagged** project refuses (`unreadable` / `stale`) until a pull lands; untagged projects place as before. The fleet header's `epoch N / observed never synced` is the tell for the first; `overlord doctor`'s `pool-sync` check names both. |
| Mid-deploy, one deploy long | New placements and manual verbs bind the rule at once; each running session's auto-swapper is still the pre-deploy code until its unit restarts, and a refusal inside a dispatch from the NEW ccd marks a strand; one dispatched by a still-running pre-deploy supervisor refuses silently until the `claude-session@*` unit sweep restarts it. |
| The two `accounts.json` copies disagree | `roster: 'divergent'` and the amber banner. On a box with no `ccd-pool-sync.timer`, ccd obeys the fleet host's copy and the server refuses by its own, so a disagreement is loud in both directions rather than silently permissive; a fleet box running the timer places from the projection, whose declared tags come from the server box's copy. The project tag has one copy and cannot skew at all. |

**Rolling it out.** Nothing changes until something is tagged, and every step is
reversible by untagging.

1. **Ship the code with nothing tagged.** Agent lane first, then the server. Zero
   behaviour change: every account untagged, `pools/` absent. Expect
   `roster: 'divergent'` between the two lanes; it clears on the second deploy.
2. **Tag accounts.** On the Accounts screen, tap an account's pool chip and name
   its pool; the server records it and a fleet host running
   `ccd-pool-sync.timer` converges within a minute (a box without the timer
   places by the declared key alone, above). Or declare it as a `pool` key in
   `~/.ccrc/accounts.json` on both boxes and redeploy both lanes — a central
   tag overrides a declared one. Still
   no behaviour change — no project is tagged yet, so the rule permits
   everything.
3. **Check the pools exist.** On the fleet host `overlord doctor`'s `pools` check
   passes (and `pool-sync`, where that timer runs), `GET /api/accounts` shows
   each account's `resolvedPool` (the declared `pool` beside it), and the pool
   sheet lists the names you expect. The `pools` check reads the declared tags
   only, so a pool that exists only centrally can draw a `pools-orphan-pool`
   warning once a project is tagged into it.
4. **Tag projects one at a time**, starting with one whose pool has headroom.
   Watch `swap.log` for `rehome`, `auto-pool` and `auto-rescue`, and the cards
   for `N stranded`.
5. **Expect strands where a pool is thin.** A pool of one or two accounts, both
   at ceiling, strands its hard-blocked sessions instead of crossing. That is
   the design working, not a fault; the banner names the three remedies.
6. **Rollback** is `ovd project-pool --project <p> --clear` — nothing moves,
   because untagged is unconstrained. For the account side, set each central
   tag to **no pool** on the Accounts screen (`POST /api/pools/accounts/<id>`
   with `{"pools": []}`), which leaves any declared `pool` key in force; remove
   those keys and redeploy agent-first. The per-session pool fields purge with
   their registry rows and are harmless if left behind.

### Login screens get no keystrokes, and lost auth joins the rescue lane

A session spawned onto a broken account used to spin its full ~15-minute
startup window, return with no diagnostic, and then type `/effort ultracode`
+ Enter **into the login screen** — an unreviewed keystroke into an auth
flow. `_accept_first_run_prompts` now recognizes a login screen (`Select
login method`, `Invalid API key`, `Please run /login`) only **after** every
ready-marker and startup gate — the hard-block check (`5`, below) is the one
test after it — and returns a distinct code instead of a silent success;
`_spawn_settle` (the blocking half of `_spawn`) skips the `/effort` injection on
that code, so no synthesized keystroke reaches an auth prompt. Instead it
warns, naming the session **and** the account (`_accept_first_run_prompts`
only ever sees the tmux name, so `_spawn_settle` is what emits this, once it has
both back): `<id> is waiting for login on <wrapper> — attach and run
/login`.

The startup verdict is six-valued now, not the one non-zero code above: `0`
a live marker appeared, `2` a login screen (unchanged, above), `3` the tmux
session vanished mid-poll, `4` the window expired with no marker, `5` a hard block (a limit/spend banner or lost auth), `6` a live pane too narrow to read (or of unreadable width), so the startup gates stood down. `3` ends
the wait **immediately** — a debounced second probe, not the ~15-minute wait
a vanished pane used to cost. Every verdict, success included, is recorded in
`$REG/<id>.spawn` as `<epoch> <rc>`, which is the one channel from a spawn
that happened inside the supervisor unit to a `ovd start` polling from
another process. The unit's `StartLimitIntervalSec`/`StartLimitBurst` turn an
instant-death restart loop into a **failed** unit rather than a silent
crash-loop — a failed unit heartbeats nothing, so it reads as `orphan` on the
row, and `ovd start <id>` (which runs `reset-failed` before it re-enables the
unit) is what revives it.

Mid-session auth loss joins the same rescue lane a 429 uses: the
hard-blocked pane grep that drives `_auto_swap_check`'s emergency swap now
also matches `Invalid API key` and `Please run /login` — a session that
*was* working and lost auth evacuates immediately, exactly like a rate
limit. **`Select login method` deliberately stays out of that grep** — that
screen appears during an intentional operator login, and evacuating a
session out from under someone mid-login would be wrong; that screen is the
one case `_accept_first_run_prompts`'s login check owns instead, by warning
and stopping rather than swapping.

### A restart re-drives the turn it interrupted (D-2226)

A usage-limit rescue is a `ccd swap`: the unit stops, the transcript is carried, the destination
runs `<wrapper> --resume '<uuid>'`. Claude Code's own recovery for a limit — "Usage limit reached ·
continuing automatically at HH:MM" — is an in-memory timer and dies with the old process. On the
resume, Claude Code writes a META "Continue from where you left off." and a synthetic "No response
requested." and submits the prompt **only** when `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` is set.
Before 2026-09-09 ccd never set it, so every rescue landed idle until a human typed (spec
`docs/superpowers/specs/2026-09-09-post-swap-redrive-design.md`, four of four sessions measured).

Now, on every spawn, `_spawn_start` exports that flag plus a ccd-authored `CLAUDE_CODE_RESUME_PROMPT`
(`RESUME_PROMPT`, telling the model its previous process and every background task it owned are
gone). Because the flag is a third-party default, `_spawn_settle` **measures** the landing:
`_transcript_stalled_pair` reads the transcript tail, and if the newest real turn is still that
unsubmitted pair after `REDRIVE_WAIT_S`, `_redrive_after_spawn` types the prompt itself and writes
`redrive <id>: …` to `swap.log` (`redrive-skip` when the box holds a draft, the pane is
hard-blocked or too narrow to read, or an auto-continue is armed). Hookstate is not the
measurement: `working` proves tool calls, not that the re-drive took.

The one thing ccd must never do is cancel Claude Code's armed auto-continue with a keystroke.
`_pane_auto_continue_armed` ("continuing automatically" / "continuing shortly") gates the compactor
(`compact-skip <id>: auto-continue`), the `/effort` injection, and the fallback re-drive. The rescue
arm is not gated on it either — a swap that re-drives beats waiting out the window — except within
ten minutes of the account's own five-hour reset, where it now waits (next section but one). On the PWA the
pair renders as two system lines, the second reading "interrupted turn not re-driven — send a
message to resume"; the server parser keys on the structural markers — `isMeta` for the prompt
line, `message.model === '<synthetic>'` for the padding — each narrowed by the exact sentence
(`RESUME_PROMPT_PREFIX` / `NO_RESPONSE_TEXT`, `shared/api.ts`); ccd's `RESUME_PROMPT` must keep
starting with that prefix, which `server/test/ccd-resume-flag.test.ts` pins (D-2228).

**Every process end is recorded, and the prompt names it (D-5237).** `_spawn_start` reads the pane's
scope unit once, after the pane exists, into `$REG/<id>.panescope` (one `/proc` read per spawn,
none per supervise tick). When tmux pronounces the session `gone`, the supervise loop classifies the
end: `oom` when that scope's journal names an OOM kill in the last 120 s (`journalctl --user -u
<scope>`, bounded by `timeout 5`), `tmux-server` when `tmux list-sessions` fails, `exited`
otherwise, and `unknown` when the journal read fails or no scope was recorded on Linux. `cmd_swap`
records `swap-manual`, `swap-auto-home`, `swap-auto-rescue`, `swap-auto-provider` or `swap-auto` after its
act-time gates and before it stops the unit, so a refused swap records no end. Each goes to `$REG/<id>.lastend`
(`<epoch> <cause>`; an `oom` also appends to `$REG/<id>.oomends`, kept to the last 10 minutes) and
to `swap.log` as `ended <id>: <cause>`. `_resume_prompt_for` composes the prompt per spawn: a
`lastend` at most 10 minutes old replaces RESUME_PROMPT's "an account swap or a supervisor revival"
with the cause, and for `oom` adds how many out-of-memory restarts the last 10 minutes held and that
the step that was running must not be re-run at the same parallelism. `_resume_env <id>` carries it
and `_redrive_after_spawn` types the same text; no clause holds a single quote. The server reads
`lastend` only when the registry listing names it, into `FleetSession.lastEnd` (`parseLastEnd`;
an unknown cause reads `unknown`), and the card and the session header show "restarted · out of
memory · 3m ago" for an hour. `_route_escape` writes `route-escape <id>` to `swap.log` before each
Escape it sends.

### A limit is measured on the transcript, and Claude Code's own recovery is left alone (D-2360–D-2370)

The follow-ups to the restart re-drive, measured on 2026-09-10 after 53 landings
(`docs/superpowers/specs/2026-09-10-limit-recovery-followups-design.md`):

- **A stale auto-continue gets its Enter.** When Claude Code slept through its own reset
  (`Your usage limit has reset · press enter to continue`), `_auto_stale_check` presses Enter
  once per `STALE_PRESS_COOLDOWN` — never with a running turn, never over a non-empty box —
  and logs `stale-resume` / `stale-skip` in `swap.log`. An armed auto-continue is never
  touched (D-2229).
- **The transcript is a second limit detector.** `_transcript_limit_banner` reads the row
  Claude Code appends on a 429 (`isApiErrorMessage:true`, `error:"rate_limit"`, `resetsAt`).
  `_session_hard_blocked` always asks the pane first; only its transcript arm stands down for a
  running turn, a non-empty input box, or a fresh `$REG/<id>.stalepress` stamp inside
  `STALE_RESUME_GRACE=30` (D-2443). Its positive or negative transcript verdict is cached in
  `$REG/<id>.tscan` for `TRANSCRIPT_ARM_INTERVAL=30` seconds (D-2444), while the draft guard is
  still re-measured on every positive verdict. The rescue arm and the strand verdict both use
  this classifier; a blank pane no longer blinds the rescue, and the `auto-rescue` line says
  ` via=transcript` when the pane alone would not have fired. The pane regex is deliberately not
  widened (D-2364).
- **Auth loss is stuck too (D-3522).** Claude Code 2.1.280 renders every final banner four rows
  above the prompt box, out of the rescue's pane window, so a 401 (`Invalid API key`, `Please run
  /login`) reached no detector at all. The transcript arm now reads it in `stuck` mode:
  `error:"authentication_failed"` with `apiErrorStatus:401`, written at or after the pane's tmux
  `session_created` — a swap carries the transcript, so an earlier process's 401 is not evidence about
  this account. Same stand-downs, same cache. A rescue off such a 401 writes the account's auth-dead
  marker (`rescue-401`) unless one stands, and `_swap_target`'s "home recovered" arm no longer sends a
  session back to an auth-dead home; the candidate loop still ranks one last rather than never, so a
  rescue always has somewhere to go. `ccd-account-health` clears the marker on a live answer; the next
  point says what else ends it. A 403, exhausted credit (`billing_error`) and a 529 are
  not read. No pane reader was widened: `--resume` re-renders old API-error rows, which is what D-2364
  feared.
- **The auth-dead marker lasts until the credential changes (D-3524).** A clean spawn is no evidence:
  Claude Code 2.1.280 shows its prompt on a dead OAuth token, so the old rc-0 clear wiped a rescue's
  fresh marker and the home arm sent the session back into the 401. The account's credential FILE
  decides instead — the roster's `exec.secretsFile` (projected into `accounts.sh` as
  `_ccrc_secrets_file`), else the upstream's `.cc-secrets/<id>-oauth.env`. Once its ctime is at or
  after the marker's epoch, any ccd reader expires the marker, so a re-login revives the account at
  the next placement or home decision with no spawn. A clean spawn clears the marker only then, or on
  a lane whose credential ccd cannot name — any lane that declares no `secretsFile` (a login lane, an
  external lane) or an older `accounts.sh`; a config dir's `.credentials.json` is never read, because
  it changes without a re-login. A rescue writes none when the named file changed after the pane was
  born. `ccd-account-health` measures only what its timer reaches (Linux, not a `server`-role box) whose
  `telemetry: "anthropic"` credential identity is an OAuth setup token: an upstream lane's declared
  `exec.secretsFile` (or its legacy `.cc-secrets/<id>-oauth.env`) and a generated Anthropic lane with a
  declared setup-token file. API-key and login lanes are refused before a stale guessed OAuth file can
  answer for them. On a lane it cannot measure but ccd can name (an API-key lane's
  `<id>-<provider>.env`, any lane on macOS) the marker stands until that file is rewritten or an operator
  `rm`; a probed account revived
  with no local trace (a transient 401) keeps its marker until the probe's next live answer.
- **A carried-in banner is not a block (D-3526).** A swap carries the transcript with every row's own
  timestamp, so the old account's rate-limit row lands on the new account unchanged, and it stays the
  newest real row when the new process writes nothing. Once `SWAP_COOLDOWN` lapsed the rescue read it
  as a block on the new account and moved the session again (26 of 259 rescues from 2026-09-08). The
  rate limit is now dated against the same clock as the 401, the pane's tmux `session_created`: a
  `rate_limit` row provably older than it answers rc 3 in `stuck` mode, with the row's epoch. It is
  carried in only if a swap also came after it — `$REG/<id>.lastswap` (stamped by the rescue and
  affinity dispatches and by the landing, deleted by a refused swap) later than the row — so a
  same-account restart (an OOM kill, a revival, stop/start) keeps its own account's block: the strand
  stays, and the session moves when a target frees. A carried-in row is not a block on any rung — the
  pane rungs ask the same read before they fire, unless the pane shows an auth failure, and cache its
  answer in `$REG/<id>.tdate` on the pane's birth and the transcript's path, mtime and size, so a
  stranded pane re-reads nothing until the file changes. The one exception is a process that never came
  up (`$REG/<id>.spawn` records rc 4 at or after its birth): that session is still moved. Each process
  logs one `carried-in <id>: via=<transcript|pane|banner> rate-limit row at <epoch> predates this pane's
  process (born <epoch>) — not a block [wrapper=<w>] [spawn=<rc>]` line in `swap.log`, floored by
  `$REG/<id>.carriednote`. A pane positive is dated by the transcript's newest real row, so once the
  process has written a real row nothing is suppressed. Carried: the 30-second `tscan` cache is not
  keyed on the process, and a dispatch that neither lands nor is refused leaves its `lastswap` stamp.
- **The banner is a system line in the PWA** — `usage limit · resets HH:MM` in your clock,
  Claude Code's sentence as the tooltip (`origin: 'limit'`, `resetsAt` in epoch seconds).
- **The mail nudge holds while an auto-continue is armed.** `sendPrompt` refuses
  `auto-continue-armed` for the mail lane only; the sweep holds the delivery five minutes
  without counting an attempt and tells the sender once. Your own send from the PWA is not
  held: typing is Claude Code's documented cancel and the pane is on your screen.
- Both transcript readers pair `-f` with `-r` (D-2370, closing D-2347).

### The rescue waits near a reset, and spreads (session-continuity stage 4)

Rules 2–3 of `docs/superpowers/specs/2026-09-23-session-continuity-design.md` §5.4; rule 1 is the carried-in
banner above (D-3526). Before them no rescue read the reset its transcript row already carried, and four sessions
were rescued four times inside an hour (2026-09-08..09-23).

- **The dated row.** The verdict keeps a rate-limit row's `resetsAt`, `rateLimitType` and own epoch only when the
  dated read — `_transcript_limit_banner`'s `dated` mode, `stuck` mode plus the row's epoch — answered rc 0 on a
  row this pane's process wrote. `$REG/<id>.tdate` caches that row beside the answer, so the pane rungs, and the
  transcript rung on a tick its `tscan` cache answers, read it with no second pass. Four inputs date nothing and
  so take no wait of any kind: lost auth (an auth-failure pane, or a 401 newer than the rate-limit row, whoever
  wrote it); a pane whose process tmux cannot place; a carried-in row, even one D-3526 keeps a block; and — for
  its reset — a row written at or after its own `resetsAt`, which proves that reset did not turn the account.
- **Near a five-hour reset the rescue waits.** A `five_hour` block on an Anthropic lane whose kept reset is within
  `RESCUE_WAIT_BOUND=600` seconds, with Claude Code's auto-continue armed on the pane, leaves that auto-continue
  alone and types nothing. Armed means Claude Code's own footer — below the prompt box, on its `·`-separated
  line — never a draft in the box or a line of prose that says the words, because a false "armed" parks a stalled
  session. The wait ends at the reset (Claude Code's own timer, or the stale-phase Enter), or
  `RESCUE_WAIT_GRACE=120` seconds after it: in a swap if a newer rate-limit row exists; otherwise, while the pane
  is still armed, in place, and never in a swap away from an account that has just reset — for a wait that was
  open before that grace ran out; one first taken after it never saw the account turn and is rescued as before.
  That hold in place lasts until `RESCUE_CHAIN_WAIT=1800` seconds past the reset: an armed footer that far past
  it, with the 429 still the newest row, says Claude Code is not continuing, and the session is rescued as before.
  `0` turns the near wait off; a wait of another kind still ends in place at its reset. A stalled session
  (nothing armed), a `seven_day` or Codex-lane block, or a row with no kept reset swaps as before; `~/.cc-limits`
  is not a fallback, because it cannot say which window blocked.
- **No room is a wait too.** The `stranded` path also records `kind=noroom` when its block is dated; every
  line it logged before is unchanged. It ends in a swap the moment a target gains room — for a stalled pane
  inside the grace after its reset too. At its reset an armed session ends it in place, held there up to that
  same bound; a stalled one stays in it and swaps once a target has room, whose `--resume` spawn re-drives the
  turn. When its own account is the only one with room it idles there as before; `--stage 4` counts those waits
  and the seconds each spent past its reset (spec §11 item 6). A rate-limit row written at or after that reset
  proves it did not turn the account: the wait ends `stale` (the strand stands, as before), and the count leaves
  it out.
- **Spread, do not bounce, chain-wait.** A rescue skips every account this session left blocked in the last hour
  (until that rescue's logged `reset=` passes), and prefers a target no session's rescue was dispatched to in the
  last `RESCUE_SPREAD_WINDOW=600` seconds (every dispatch counts, landed or not: a move still carrying is the
  herd) when another has room — never at the price of a class degrade, never by turning a rescue with a target
  into an undecidable one, and never by passing over the session's own recovered home (the affinity path would
  only move it back). After three landed rescues within the hour, a fourth on an Anthropic lane, on a
  dated block not already past its five-hour reset's grace, first waits up to `RESCUE_CHAIN_WAIT=1800`
  seconds (`kind=chain`), then swaps; with no room it becomes the no-room wait; at its account's reset it ends in
  place if armed and is rescued if stalled. A Codex-lane session is never chain-waited, so the lane's "pool is
  full" signal is written at once. Rule 3 reads the tail of `swap.log` (`RESCUE_LOG_TAIL_BYTES`) only when a
  decision needs it — not on the ticks a genuine no-room strand waits through (a do-not-bounce strand reads it).
  A rescue counts, and marks the account it left, only once `cmd_swap`'s landing line follows it: a refused swap
  never left.
- **Where to look.** `$REG/<id>.rescuewait` holds the one current or last wait (`state= kind= since= reset=
  wrapper=`, plus `until= end=` once it ends) and purges with the row. `swap.log` says `rescuewait <id>: …` once
  on entry and `rescuewait-end <id>: … end=<word>` once on exit — never the word `hold`, which is the
  workspace-reap hold. The `auto-rescue` line appends ` reset= type= row=` when the verdict kept them (`row=`
  alone for a carried row D-3526 kept a block). `python3 deploy/measure-continuity.py --stage 4` reads it all
  back, read-only.

### The operator's own `/model` and `/effort` survive a restart (session-continuity stage 7)

`docs/superpowers/specs/2026-09-23-session-continuity-design.md` §5.7. A `/model` or `/effort` typed in a session
changes the running process only, and every spawn rebuilds its command line from the route record, so an
operator's switch was undone by the next swap (§1.4: Opus typed by hand, Fable again after an auto-home).

- **Before a stop that a spawn follows** — `cmd_swap` (every rescue, auto-home, manual, PWA or `swap-self` move),
  `ccd stop` (a later `start`/`enable` respawns from the record) and `ccd ws-archive` (`ws-restore` does) —
  `_operator_choice_keep` reads the transcript for the newest acknowledged `/model` and `/effort` that no journal
  row explains and writes an operator's value through `cmd_route`'s own writer: `route <id>: class fable -> opus
  [actor=operator-session]` in `swap.log`. A spawn that follows no ccd stop (a supervisor revival, most often after
  a pane-scope OOM kill or an `/exit`; the unsupervised fallbacks of `_supervised_start`) keeps the
  choice too, because `_spawn_start`, the one choke point of every spawn, runs the keep before its own journal-floor
  write. Each keep leaves a one-shot `$REG/<id>.choicekept` marker that `_spawn_start` honours and then clears, so a
  restart reads once and logs at most once per kind (one `/model` line, one `/effort` line). The marker means Claude
  Code is not running: a stop whose pane kill failed on a session not proven gone removes it, so that session's next
  revival reads.

  Before a pane-observed UUID rotation (a `/clear`), `_sync_uuid` promotes the outgoing transcript's acknowledged
  operator `/model` and `/effort` through the same parser and one combined route operation, BEFORE replacing the
  registry UUID. `/clear` starts a new transcript; compaction keeps the existing transcript. Background-follow and
  continuation-chain UUID writes do not promote. It also reads the incoming transcript, and each kind takes the
  newest acknowledged command in either, by time (a tie goes to the incoming one): a `/model` or `/effort` typed after
  the `/clear`, before the tick saw it, wins; an in-pane `/resume` into an older conversation does not overwrite a newer
  outgoing command; a newer command that no acknowledgement confirms is treated as changing nothing and is logged once.
  The fields the promotion writes are recorded applied, so it never types a field it wrote into the live pane; but that
  stamp rewrites `routeapplied`, so a class that was already pending and that the pane already runs can no longer be
  confirmed by a sidecar reading from before the rotation, and the applier may type that pending `/model` once, until
  the next render. The live promotion neither creates nor removes `choicekept`: that marker still means a dead session
  was read before its next spawn. A command ccd journalled is excluded, a newer route-field write wins, and unavailable
  or unrecognised input is logged without blocking UUID synchronisation. Non-Anthropic operator-choice semantics
  remain skipped; this is not the applicability rule for the pressure-reap environment variable.
- **ccd's own keystrokes are not the operator's.** The settle's `/effort` and `route --apply` journal what they
  type in `$REG/<id>.typed` (`<epoch> <model|effort> <value>`, the last `TYPED_KEEP_ROWS=16`, purged with the
  row); a command with the same value within `TYPED_MATCH_WINDOW=60` seconds of a row is ccd's and is left alone.
  The journal's first row is its floor (`<epoch> since`, written at this ccd's first spawn of the row): no command
  older than it is read, since an older ccd typed without journalling, and a stop that finds no floor opens one and
  promotes nothing that time.
- **The value** is the command's argument, or — for the picker and the slider, which take none — the one Claude
  Code's acknowledgement names (``Set model to `Opus 5.5` …``, ANSI bold on older builds; a `(default)` row is the
  `default` class). A `/model` maps through the class vocabulary itself (`opus`, `sonnet`, `haiku`, `fable`,
  `default`, each also with `[1m]`, which the record cannot hold), then a full model id through
  `_model_family_class`, the bash port of `familyClassOf`'s dash-token rule, pinned to it.
- **It never fails a stop, and loses a choice silently only in the cases listed below.** A value outside the
  vocabulary, or one the record's own checks refuse (`haiku` with an effort level), is logged as
  `operator-choice <id>: …` and leaves the record unchanged. A `/model` and an `/effort` are written by ONE
  `cmd_route` call, so a pair the record refuses is refused whole (`/model haiku` beside `/effort high` keeps
  neither, and two lines say so). A stop that cannot read at all, or whose newest `/model` or `/effort` has no
  acknowledgement in the wording this ccd recognises (Claude Code's own wording drifted, Claude Code itself
  refused the command — `/effort`'s `Invalid argument …`, 18 rows in the 6,794 fleet transcripts counted on
  2026-10-05; a dismissed `/effort` slider wrote no row there, no `Kept effort level as …` at all), logs `operator-choice <id>: unmeasured (…)`, once per keep. A field written after the keystroke (the PWA picker, a coordinator's
  route, this step's last write) is the later choice and wins, and is asked first, so an older command is not logged either. `python3 deploy/measure-continuity.py --stage 7`
  counts promotion writes and logged model refusals, not measured restarts. The existing
  `restarts_that_reverted_an_operator_model` key is retained: it sums outside-vocabulary and route-refused
  `/model` lines from dead-session keeps AND live UUID promotions. A refusal may repeat on a later promotion,
  and a live rotation need not be followed by a stop or restart. `stops_that_could_not_read_the_transcript`
  likewise retains its name but counts `unmeasured` lines from both paths. These are conservative observation
  counters, not distinct commands, sessions, stops or restarts; non-Anthropic choices still produce no line.
- **Skipped, and the known costs.** A session on a non-Anthropic lane is skipped, silently (`_is_anthropic_backend`,
  as the settle is), and a swap that crosses lanes moves the journal floor to the landing, so nothing typed on the
  other lane is read. `/model opus[1m]` is kept as `opus` and loses its 1M context (the record has no context
  field). The floor costs twice, once each: a `/model` typed in a session already running at the deploy, before its
  first post-deploy stop or respawn, is not kept at that stop (the first such stop logs `unmeasured` once when the
  transcript exists; but if a `route --apply` keystroke opened the journal first, an earlier operator `/model` is
  dropped with no line); and after a rollback and a roll-forward, keystrokes the older ccd typed after a floor was
  opened are unjournalled and newer than it, so they could read as the operator's.
- **Known silent costs**, each a choice lost with no line (a command whose acknowledgement drifted is not one: it
  is logged `unmeasured`):
  - an operator command typed within `TYPED_MATCH_WINDOW` after a ccd keystroke that rotated out of the journal,
    and never through a stop since;
  - an Anthropic-lane command typed before a round trip through a non-Anthropic lane, and never through a stop
    since (nearly empty: the outbound move is itself a swap whose keep runs on the Anthropic side);
  - a UUID the background follow or a continuation chain moves (neither promotes; a pane-observed `/clear` does):
    later keeps read only the new UUID's transcript, so a choice held only by the old one and not yet kept is lost;
  - a session whose source account is not on the roster: `cmd_swap` dies at its "no config-dir mapping" check
    before the keep, and at a stop or revival the wrapper reads as non-Anthropic (`_is_anthropic_backend`), so the keep
    returns before it reads: nothing is kept (deferred);
  - a route field whose mtime cannot be read: the keep does not overwrite what it cannot date;
  - a deploy-transition `/model` whose journal a `route --apply` keystroke opened first (above);
  - an interrupted stop: if a stop dies between its keep (which writes the marker) and its kill, the pane survives marked, and
    a later stop or revival skips its read, so a choice typed in between is lost (narrow; closing it needs the marker bound
    to a pane instance).

### The stop's grace is measured before it is armed (session-continuity stage 3, wave 6a)

A stop that kills a session's process at once can cut off a turn's last writes. Wave 6a measures how long the
process takes to leave before anything waits for it. Three stop sites carry the measurement: the swap, the
limit-resume and the hibernate. By default each runs in **shadow**: `ccd/ccd#_graceful_stop_note` appends one
`graceful-stop <id>: site=<site> mode=<mode> <outcome>` line to `swap.log` per stop and sends no new signal. The
outcome is `exited=<ms>`, `alive=<ms>` (the process outlived the wait: a censored reading), `no-pid`,
`gone-before-signal` or `unmeasured=<why>`. `$REG/graceful-stop-live` arms the live mode (SIGTERM first, with a
provisional 10 s wait); it is the operator's, made by hand, and has no writer in the tree.
`python3 deploy/measure-continuity.py --stage 3` reads the lines by site and mode (`deploy/measure-continuity.py#stage3`),
reporting exit times by nearest rank and setting no target, as the bound is the operator's. A restart after a failed
turn now also records the background tasks it ended as lost.

### What was in flight at a restart is recorded, and read by nothing yet (session-continuity stage 3, wave 6b)

Before a restart can hand a session its unfinished background work, Overlord has to know what that work was. Wave 6b records
it, in shadow. **The launch record** is `$REG/<id>.deleg`, written by the session hook beside its delegation spool: four
row kinds (a launch, a resume, a send, and a counted `drop`), kept under a byte budget with a reserve for the drops, and
compacted by the manifest. **The manifest** is `$REG/<id>.inflight`, written by `ccd/ccd#_inflight_write` at the three
sites Overlord restarts a session itself: the swap, the limit-resume and a supervisor revival. The hibernate has none: it
refuses unless the turn marker reads no background work, and its wake is a spawn. Each file holds a header (its verdict
`listed`, `none`, `unread`, `not-applicable` or `unmeasured`, and the counts) and its items. Every restart a site reaches
rewrites the file, except a directory standing at its path, which is kept (the log line still says `why=error`), so the
file never shows an earlier site-reached restart's items. A restart no site reaches (a reboot or `_svc_stop`, a stop then
`ensure`, a hibernate's wake, an archive restore) leaves the previous file standing, so a reader compares its header's
`at=` and `gen=` with the session's latest spawn before trusting its items. The manifest takes a slot of its own,
`$REG/.inflight.lock`, never the carry's `$REG/.carry.lock`, so it never holds up a carry (`ccd/ccd#_inflight_slot_take`).
Each write ends in one `manifest <id>: site=<site> verdict=… wait=… items=…` line in `swap.log`. Nothing reads either file
before wave 6c: no prompt, route or stall-watch arm. `python3 deploy/measure-continuity.py --stage 3` reads the lines, and
its `manifest` section is the shadow week's reading: restarts by cause, verdicts by site, restarts with items by site and
class, the restarts that never wrote one, and waits of a day or more. It reports and sets no target. An unreadable
`swap.log` is `unmeasured` in every section that reads it.

### A return visit merges the session's sidecar (session-continuity stage 1)

A swap carries more than the transcript: beside it sits the session's sidecar directory — every subagent
transcript, workflow journal and tool result it wrote. A first carry onto an account copies that tree whole
(`cp -al`, then the link route below, falling back to `cp -a`; `swap.log` says `(link)`, `(link: via-mount)` or
`(copy: <cause> <bytes> bytes)`). A return visit — a session carried back
onto an account it once left — used to find the directory already there and log `(kept)`, leaving everything
written since on the source: 774 of 1,310 carries in the measured window, and every "journal not on disk" resume
refusal measured came after `(kept)` carries only. Now the carry walks the source file by file and deletes
nothing. A file the destination lacks is linked or copied (`+N`); one equal by inode, by size and mtime, or by
bytes is left alone; a `.jsonl` log whose destination is a strict prefix of the source, or a rewritten record
(`workflows/<runId>.json`, `workflows/scripts/*`, `agent-*.meta.json`) whose source is newer, is replaced by
temp-and-rename (`~R`); a destination log the source prefixes is kept as further along, and anything else that
differs is kept and counted (`!D`, each with its own `sidecar <uuid> diverged …` line).

Two bounds, neither of which waits, because the unit is already stopped: one box-wide non-blocking slot,
`$REG/.carry.lock` (never unlinked; contended, the carry logs `(kept: busy)`), and `CARRY_MERGE_BUDGET` (512 MiB
per visit), spent as a priority fill — rewritten records, then the runs' journals, then other logs, then the
rest, newest first within each — so what does not fit is deferred whole to the next visit. The
`sidecar <uuid> -> <dst>` line says `(merged +N ~R !D)`, `(merged +N ~R !D, deferred K)`, `(kept: budget)` when
the first action alone overruns the budget, or `(kept: error)` — no `flock`, no `python3`, a destination that is
not a real directory, or the walker's own failure. `python3 deploy/measure-continuity.py --stage 1` reads it back,
read-only.

**A link that the mounts refuse goes through a common mount, and a copy says why (issue #317).** `link(2)` answers
`EXDEV` between two mounts even when both are one filesystem, so on a box where each `~/.claude-*` is its own bind
mount every carry used to copy. When a direct link fails — a first carry's `cp -al`, or the walk's link of an absent
file, and then only for `EXDEV` — ccd reads the kernel's mount table (`/proc/self/mountinfo`), looks for a read-write
mount of the same filesystem under which both trees appear, and links through it only when each alias is provably the
same directory (equal device and inode). A mount stacked over the alias, or one inside either tree, rules it out, and
a read-only destination mount is never routed around. Nothing is asked while linking works. A wrong table costs a copy,
never a link into another tree: the inode proof covers both roots, and beneath them the alias shows the same files
only if the table lists every mount inside the trees — the kernel's own table always does. A first carry that
linked this way logs `(link: via-mount)`; a merge adds `, via-mount V`. Every copy that remains names its cause and
its bytes — `(copy: <cause> <bytes> bytes)` (`?` when the tree could not be sized), and on a merge one
`, copy: <cause> <F> files <B> bytes` per cause — with the same sentence on stderr. A bare `(copy)` is a line written
before this change.

| cause | what it means | the fix |
|---|---|---|
| `exdev-other-fs` | the two roots are on different filesystems (by `stat`, or their mounts name different devices) | put both roots on one filesystem |
| `exdev-no-root` | separate mounts, and no read-write mount of that filesystem exposes both | mount the filesystem, or a directory above every account root, read-write at a second path |
| `root-unreachable` | the alias could not be stat'ed | give the fleet user search permission along the common mount's path |
| `root-mismatch` | the alias is another directory, or a mount sits inside a tree (also when one mount holds both trees) | inspect `findmnt`: a mount inside an account tree makes every carry of it copy; nothing was written through the alias |
| `root-failed` | the link failed through a proved alias | check the filesystem is writable, and for EMLINK, ENOSPC or a quota |
| `mounts-absent` | no mount table: expected on macOS; on Linux, no `/proc` | nothing on macOS; on Linux, mount `/proc` |
| `mounts-unreadable` | the table could not be read, no line in it parses, or no mount in it holds a tree | check that the fleet user can read `/proc/self/mountinfo`; otherwise report it |
| `link-failed` | the link failed on one mount for a reason other than `EXDEV` (EMLINK, ENOSPC, EPERM), or the destination's own mount is read-only | check the disk and the link counts, and whether the destination account root is mounted read-only |
| `route-error` | `python3` is missing, the route program crashed, or it answered outside its shape | read the swap's stderr: `ccd: carry route failed:` or a traceback names a crash; with neither, install `python3` if the box has none, else report it (a malformed answer is a defect) |

Transcripts still copy (they are appended to, so a shared inode would grow a conversation the other account never
had). `--stage 1` counts the new forms: `link_via_mount`, `merged_via_mount`, `copy_by_cause` (first carries, merged
files and bytes per cause), `copied_bytes`, `copy_legacy` for a bare `(copy)` and `copy_unsized` for `?`.

### Account health and the telemetry keepalive

**A dead sign-in is measured every fifteen minutes, without spending a token.** `ccd-account-health`
(`ccd-account-health.timer`: seven minutes after boot, then every 15 minutes; installed on a Linux box of any role
but `server`) asks Anthropic's OAuth usage endpoint about each `telemetry: "anthropic"` account whose
credential is an Anthropic setup token (the files the D-3524 point above names). The endpoint authenticates
before it checks scope, so a `401` writes `~/.cc-sessions/<id>-authdead` (`"<epoch> <reason>"`) and a `403`
naming `oauth_scope_insufficient` clears it; a `429`, any other status, a timeout or a network failure writes and
clears nothing, so a standing verdict survives a pass that could not measure. The token is sourced in a subshell
and reaches `curl` on stdin — never argv, never a log. `touch ~/.ccrc/account-health-paused` stops it; doctor's
`credentials` check says whether every probed account has a non-empty token file, by existence only.

**The marker costs a lane preference, never eligibility.** It is a measurement, and a measurement can be wrong,
so it never joins `_account_ok` and never refuses a manual verb. `ws-add` places on an auth-dead lane only when
every eligible lane is condemned; the swapper ranks it below even an unmeasured candidate; the server's placement
forecast leaves it out of scoring; the home-recovered arm will not send a session back to it. The Accounts screen
greys the lane with *sign-in expired on the fleet host*. A re-login ends it (the credential file's change expires
the marker, D-3524 above), as does the probe's next live answer or an `rm`.

**An idle account is kept measured, and that costs a turn.** Limits are a byproduct of a session rendering its
status line, so an account nobody is using stops reporting. `ccd-telemetry-keepalive`
(`ccd-telemetry-keepalive.timer`: every 15 minutes, on the same boxes) takes **one minimal turn** —
`CCRC_KEEPALIVE_MODEL` (default `haiku`), the prompt `Reply with the single word: ok`, in the empty directory
`~/.ccrc/keepalive-cwd` — on each `telemetry: "anthropic"` account whose `~/.cc-limits` row is older than
`CCRC_KEEPALIVE_FRESH` (1800 s). That turn is paid from the very window it refreshes: at most 48 turns per account
per day, throttled on the attempt rather than the success. It never touches an auth-dead account or one a
registered session is sitting on (a live pane or a fresh supervisor heartbeat; unmeasurable reads as occupied),
and after `CCRC_KEEPALIVE_BACKOFF_AFTER` (3) failures in a row it waits a window that doubles from 1 h to 24 h.
The last ten passes' rows land in `~/.ccrc/keepalive.json`, with `fiveBefore`/`fiveAfter` so the cost is a
measurement rather than an estimate. Raise it with a `CCRC_KEEPALIVE_FRESH=` line in `~/.ccrc/ccrc.env` to spend less
(a drop-in or an `environment.d` line that sets it still wins over the file); `touch ~/.ccrc/keepalive-paused` stops it
entirely, and `rm` resumes it.

### ccd compacts an idle session before Claude Code has to

At a clean idle turn boundary — the session quiet for 60 s (`COMPACT_QUIET`), its prompt box empty, no
auto-continue armed — ccd types `/compact` into a session whose own context reading has reached 50%
(`COMPACT_THRESHOLD`, or the routing record's `compact` field, below), at most once per 30 minutes per session
(`COMPACT_COOLDOWN`), and never again before a real turn has followed the last compaction. Within half an hour of
a swap it holds off unless the reading is 80% or more (`COMPACT_LANDING_WALL`), measuring the landing's
compaction rather than assuming one. The reading is the `ctx … NN%` segment of the session's own status line; it
rides the fleet wire as `ctxPct`, and from 80% the row shows a `ctx NN%` chip, with `· stalled <age>` when no turn
boundary has come for a while — the shape of a session wedged in Claude Code's own blocking compaction. `swap.log`
records a send as `auto-compact <id>: ctx N% >= T%`, and every refusal past the cheap gates at most once per
30 minutes per session as `compact-skip <id>: <reason>` — `pane-narrow`, `no-ctx-segment` (the status line carried
no context reading), `post-swap` and `no-turns-since-compact` among them.
`touch ~/.cc-sessions/autocompact-disabled` stops it fleet-wide; while it stands, Settings › Automation › Overrides in
force names it (D-8382).

### One memory store per project: `overlord memory`

**A project's durable memory is per-ACCOUNT, and Overlord exists to move sessions between
accounts.** Claude Code keeps it at `<config dir>/projects/<slug>/memory` — inside the
*account's* home, not the project's — so the swap this whole design is bent around carries
the conversation across and leaves the memory behind. Each home a box carries accumulates its
own copy of what sessions learned about the same repo, and they drift apart.

The answer is one store per **project**, shared by every home on the box:
`~/.ccrc/memory/<slug>`, with each home's `projects/<slug>/memory` a symlink into it.
Nothing has to move on a swap, because nothing was ever the account's to hold.

```bash
overlord memory        # the census: one line per (home, project) pair, then a count
overlord memory --apply    # the union — the only step in any of this that moves a byte
```

**The census is read-only.** A pair is a home's `projects/<slug>/memory` that exists at all —
a project a home has never held is not a pair and is not listed — and it reads either
`converged` (the link *resolves* to the store and the store is a directory: resolution, never
the link's spelling) or `forked` (a real directory, or any link that does not resolve to a
store directory — pointing at another home, dangling, or landing on a plain file).
**Homes are enumerated from the FILESYSTEM (`~/.claude*/`), never from the roster** — the
roster describes the accounts Overlord places work on and was never a census of homes, and a box
can carry config dirs no roster entry names. **Scratch slugs are skipped**, because the harness
mints one for every throwaway directory a session was started in — four prefixes, because the OS
scratch root is not spelled alike on the two platforms Overlord ships to: `-tmp*` (Linux `/tmp`),
`-private-tmp*` and `-var-folders*`/`-private-var-folders*` (macOS `/tmp` resolves through
`/private`, and `$TMPDIR` is a per-user `/var/folders/<x>/<y>/T`) — and one infix, `*--cc-tmp-*`,
a marked child's own temp root (`$HOME/.cc-tmp/<id>`, which is its `TMPDIR`), wherever that home
lives. `/var/tmp` is **not** scratch by the prefixes — POSIX makes it persistent — so a project kept
there is censused like any other, unless its path runs through a `.cc-tmp` directory. The
summary line names what the rule dropped (`N pairs, M forked, K scratch skipped`), counting only
slugs that would otherwise have been pairs, so the three numbers reconcile against one unit.

**`--apply` keeps both sides of a conflict rather than choosing one.** A file unique to one
home is copied across; a byte-identical collision stays one file; a same-named file whose
content *differs* keeps **both** copies, the incoming one suffixed with the home it came
from, for a human to reconcile. `MEMORY.md` is the exception — an index of one line per file,
derived from each file's own `name`/`description` frontmatter where it has one. A file that
does not (measured: a small minority fleet-wide) is dropped from the index — there is nothing
to derive a line from — but never silently: the run counts what it dropped and names the
count and the store in its own `NOTE:` line, the same discipline a suffixed conflict copy
already gets. It is therefore rebuilt rather than merged. Sub-directories and non-`.md` files
are not memory files: they are counted, not copied, and the run names how many stayed behind
and where — a backup path on the plain-directory arm, the resolved source itself on the
symlink arm, whichever ran. Only a **real directory** is backed up — beside itself as
`memory.pre-ccrc-<UTC>`, with the path printed on that pair's line; the symlink arms take no
backup, because a link holds no data. And it **refuses rather than reporting a success it did
not achieve**: a union that cannot read a source or land a copy stops the *whole run* at that
pair — the operator sees the failing pair's own diagnostic (or, on the symlink arm, the
resolved target that could not be read, which names neither home nor project slug), but every
home not yet processed is simply never reached and never mentioned, converged or not. Only the
plain-directory arm's own source is guaranteed left exactly where it stood; nothing else is,
once one pair fails. It also normalises a converged link whose own text is not the store — a
relative spelling, or a *chain* through another home's link, which would quietly make one
account's home load-bearing for every other, reintroducing one level up the very failure this
replaces.

`--apply` is a one-time operator act; two mechanisms keep it honest afterwards. The
SessionStart hook converges one `(home, project)` pair per start and **never merges data** —
it acts only where there is nothing to lose (an absent link, or a plain directory that is
empty, tested by `rmdir`'s own failure so there is no check-then-act window across a live
fleet), leaving a non-empty directory or a link pointing elsewhere exactly as found.
`overlord doctor`'s `memory` check then reports what the hook declined to touch, in three
conditions it never collapses into one, each its own severity: **forked** pairs are a
**WARN** (remedy: `overlord memory --apply`) — a fork is the expected state of every multi-home
box before its one-time migration, not a misconfiguration, and FAILing it would end every
`overlord install` and every `ccrc update` that installs at exit 3 (D-3114), coercing an
unrelated verb into demanding that migration; homes the hook **cannot reach at all** are a **FAIL**, because
`install-session-hooks.sh` builds its default list from the roster (remedy: add the account to
the roster, or register `session-hook.sh` in that home's `settings.json` by hand) — nothing
repairs that on its own; and a `settings.json` that exists but **cannot be read** earns its own
**WARN** and remedy — "I could not measure it" is not "it is definitely not wired".

### A session's model class is a record, and placement honours it

**Every session can carry a routing record** — registry fields `class` (`haiku`, `sonnet`, `opus`, `fable`, or
`default`: the lane's own settings decide), `effort` (`auto`, `low` … `max`, `ultracode`), `subagent` (`haiku` or
`sonnet`), `workflow` (`on`/`off`) and `compact` (its own auto-compact threshold, 10–100), plus `degraded` and
`inert`, which only ccd writes. ccd is the one writer —
`ovd route --session <id> --set <field>=<value>… [--apply]`, or `--route <field>=<value>` at creation — and it
validates every value before it writes anything. Without `--apply` the verb writes the record and types nothing
itself: the supervise tick (about every five seconds on a live session) types a changed `class` or `effort` — the
session-only `/model` or `/effort` — once the pane is idle, not drafting and not sitting out a limit, while
`workflow` and `subagent` take effect at the next spawn and `compact` at the compactor's next tick. With `--apply`
ccd tries those keystrokes at once, under the same test; a pane that fails it has the refusal recorded, the verb
answers `queued`, and the tick retries. The `/model` keystrokes find the picker anywhere on the pane by its title,
taking only a picker that was not already on screen before `/model` was typed, so a picker quoted in the
conversation is never driven. They answer the cache form of Claude Code's `Switch model?` confirmation (raised
whenever the conversation has turns), and only when it names the row chosen; a PreModelSwitch hook's confirmation
is never answered, and that apply ends `apply-unconfirmed`. A switch counts only on the pane's newest `Set model to
… for this session only` line naming the row chosen, whole: the Default row's name is the model in its own
`(currently …)` plus ` (default)`. A class the pane already runs needs no keystroke: when the session's usage
sidecar (below) is under 30 minutes old, was written after `routeapplied` was last stamped (a spawn, an apply, a
read-back, the seed, a live UUID rotation's promotion of the operator's own choice), belongs to the session's own
`uuid`, and names a model of the pending class, the tick records the class applied, clears its retry count and
refusal note, and writes one `route-readback` line to swap.log. When the sidecar
cannot answer, an idle pane's case, the session's transcript is asked instead, and only when it has changed: its
newest `/model`, acknowledged after both this pane's tmux session was created and the stamp, naming a model of the
pending class that no later sidecar reading contradicts, is recorded the same way, and a fresh sidecar is overruled
only by a newer `/model` there naming another class. A conclusive refusal is kept in `$REG/<id>.readbackseen`
(purged with the row) so an unchanged transcript is not read again, and `apply-gave-up` names it (`; transcript:
before-spawn`). Clearing the retry count re-opens an effort still pending, which the same tick may type. An effort level
never reads back, since the status line shows a model's default level the same way as one that was set, and the
tick types it. `default` never reads back either, since no model id names it. `haiku` takes no effort level, and
the pair is refused whichever order it arrives in. A session
with no record spawns as it always did.
A Codex lane (`telemetry: 'codex'`) takes the effort level for level with an Anthropic lane (D-8631): the record's
level, else the box's spawn default, rides its spawn as `--effort`, and a live change is typed into its pane. There
`ultracode` is rendered as `xhigh`, and `workflow` and `subagent` are stamped `inert`, unless the operator has placed
`$REG/codex-lane-workflows` by hand (it has no writer in the tree): then a Codex spawn composes the workflow
`--settings` and the record's own effort word as an Anthropic spawn does, while a live move to `ultracode` is still
typed as `xhigh` and takes its workflows only at the next spawn. `subagent` stays inert on a Codex lane either way. A
lane that is neither Anthropic nor Codex stamps `effort` inert too.

**From the phone**, the session header's model and effort chips (or **Change model** / **Change effort** in its
menu) write one field each through `POST /api/sessions/:id/route`, which runs `ccd route … --apply` (`501` from a
fleet `ccd` that does not advertise `route-apply-v1`); the chip wears `queued` until the pane reads the change
back (on a session whose row carries no routing record yet, a toast says so after 60 s without a read-back). The
new-session sheet seeds `class`, `effort` and `workflow` at creation. An operator spawn always gets
the coordinator row, `class=opus effort=high subagent=sonnet workflow=on` (workflows enabled for a short clause-19
review, never standing `ultracode` orchestration, ruling 2026-10-25), and any field the operator picks is laid over it
rather than replacing it (D-8142); a dispatched worker gets a record
only when its run names one. **Fable runs only when the operator selects it** (D-6790, ruling 2026-10-24). Neither automatic ladder
(`shared/routing-ladder.ts`) reaches it — both stop at `opus`, and a reversal of a demotion off `fable` answers `ceiling`
rather than restoring it — and every box-token route write refuses it with `409 fable-operator-only`: a coordinator's
manual `field`/`value` write or ladder result through `POST /api/runs/:id/route`, and the `route` a dispatch sends. Only
the operator's own paths remain: the picker's Fable row, the new-session sheet's class and a new workspace's route (all
behind the cookie session), or the operator's own `/model fable` typed in the session, which the next
stop or spawn keeps in the record (`[actor=operator-session]`, stage 7 above).

**Placement and swaps route by class.** A lane serves `fable` only on an Anthropic backend whose **Fable share** —
the part of the account's API-priced usage over the sweep window that was Fable's, a proxy — is under 40%
(`FABLE_SHARE_CEILING_PCT`), and any other class only while the account's seven-day figure is under the swapper's
98% ceiling (`SWAP_CEILING`). Placement applies the pool rule first, then this. A lane that cannot be measured —
for `fable` no sweep, no row for the account or a pass older than eight hours; for another class no seven-day
figure — is neither servable nor unservable: placement does not skip it and never degrades on it. When at least
one in-pool lane measured unable to serve the requested class, placement tries one rung down
(`fable → opus → sonnet → haiku`), stamps the session `degraded` (the picker shows the served class beside the
intended one) with a `route` row in the lifecycle journal, and restores it when a lane can serve it again. When
nothing places even then, an explicit `--route class=` refuses rather than land on a class its own record forbids;
the coordinator row's class, which nobody typed, falls back to class-blind placement.

**The usage sweep** (`ccd-usage-sweep.timer`, every four hours on a Linux box of any role but `server`) is what
measures the Fable share: it reads every rostered account's transcripts for the last `CCRC_USAGE_SWEEP_DAYS` (7; a
`~/.ccrc/ccrc.env` line, or the environment),
read-only, de-duplicates the records by message id and writes `~/.cc-sessions/usage/sweep/latest.json`, which ccd
and the server (`server/src/shares.ts`) both read as each account's share; a census of its last ten passes goes to
`~/.ccrc/usage-sweep.json`. `touch ~/.ccrc/usage-sweep-paused` stops it, and an empty roster projection is a
refusal, not a pass of nothing. Beside it, the status-line hook writes a per-session usage sidecar on every render,
`~/.cc-sessions/usage/<ccd-id>.json` (`model`, `effort`, `ctxPct`, `cost`, `ts`; a subagent's render goes to
`<ccd-id>.agents/`), which the fleet row reads and calls stale after 30 minutes. Doctor's `routing` check FAILs an
Anthropic lane whose `settings.json` sets `CLAUDE_CODE_EFFORT_LEVEL`, or pins `CLAUDE_CODE_SUBAGENT_MODEL` while
every live session carries a record (a WARN while any does not) — either key would silently override the record.
Its `model-default` check WARNs an Anthropic lane whose `settings.json` defaults the model to Fable: Claude Code's
`/model <name>` saves that default (`s` in the `/model` picker, which ccd presses, is session-only), and a session
there with no record, or class `default` — a dispatched worker whose run names no class included — starts on Fable.

## Using the console

The PWA is one installable page with a handful of **places**, each with its own path:

| Place | Path | What it is for |
|---|---|---|
| **Throne Room** | `/overlord` | The Overlord, the one session that runs the fleet on your behalf (below). Drawn only on a server that advertises `overlord-v1`. |
| **Fleet** | `/fleet` | Every session, by project; a session opens at `/s/<id>`. |
| **Waiting on you** | `/waiting` | Everything a programme or a session needs from you, one item each (below). |
| **Inbox** | `/mail` | The durable feed of everything recorded: mail, questions, finished turns, merges and run moves. |
| **Runs** | `/runs` | The run board, by programme ("Programs, runs and mail", below); a programme opens at `/programmes/<slug>`. |
| **Flows** | `/flows` | The methods a programme can follow (below). A desk place: a phone reaches it through search. |
| **Accounts** | `/accounts` | Every lane's usage and state, its pool and models, and adding an account. |
| **Docs** | `/docs` | Every project's specs, plans and notes, rendered (below). |
| **Archive** | `/archive` | Archived workspaces across all projects, with what removing each would free. |
| **Settings** | `/settings` | Eight sections: Updates, Appearance, Notifications, Automation, Security, Integrations, The Overlord and Debug; your passkeys and **Sign out** are in Security. **Kit** (`/kit`) opens from its index. |

**Sign-in comes first for many controls below.** A control that takes the step-up or needs a signed-in operator works
only on a box with the session gate armed ("The session gate: `CCRC_AUTH`", above); on the default, with the gate off,
it is refused and does nothing: `auth-off`, or `sign-in-unarmed` for a switch set Live or turned on.

`/` is not a place of its own: it opens the Throne Room while an Overlord is designated and not switched off, and the
Fleet otherwise. **Search** (the command palette) goes to any place, section or session by name.

**A phone** shows one place at a time, with a bar of places along the bottom (the Throne Room first while it is drawn;
the bar hides on an open session, where the composer owns the bottom). **A desk**, from 900 px, keeps the sessions in a
column beside every page. The layout is one of two **skins**, chosen in Settings › Appearance: **Refined** (a bar of
tabs across the top) and **Instrument** (a dense top bar with a command field). The default, "Match this device", picks
Instrument at a desk with a mouse and Refined on a touch screen. The same section picks the **theme**, one of twelve
palettes, or "Follow system" (the default), which is Phosphor & Ink after dark and Phosphor Daylight otherwise, and the
**character** the Overlord speaks as, with its name.

**Offline**, the service worker serves the cached app shell (`/api/` and `/ws/` are never cached), and the last
fleet snapshot is kept in this browser's `localStorage`, so a cold start with no network renders the fleet at once
under *Last known state — connecting…* instead of a blank page; nothing on it is current until the socket opens.
**A new build** reaches an open tab by itself: the service worker looks for one every 15 minutes, whenever the app
returns to the foreground, and reloads onto it (a block by the fleet socket's protocol handshake would check at once,
but that handshake is dormant — "The PWA↔server protocol handshake", below).

### The fleet board (`/fleet`)

**The header**, on a phone, is the wordmark and the **Settings** door, a one-line count of the sessions and how many
are waiting, and the **accounts strip**: a card per lane with a meter and the reset countdown for each of its windows,
each card a door to that lane on Accounts (at a desk the strip sits under the top bar). The other places are the bar's
(above), and push for this browser is switched on in Settings › Notifications (below). **Banners** under it are about the box, not one
session: the fleet host unreachable (remote mode; **Reboot**, which needs the Hetzner token "Remote fleet mode"
describes, behind a confirm that names the collateral), the two boxes projecting different rosters or running
different builds, a fleet `ccd` too old for project pools, tmux unreachable on every watched row ("How a
session's state is known"), an update halt (each halting node with its own **Ack**), a release out, the
socket reconnecting, a dismissible swap notice and — on an armed box with no passkey — *Passphrase only —
add a passkey*. `Runs · N active` opens `/runs`, beside the **Class**
chooser (next section), in Refined at every width and in Instrument below 900. At Instrument's desk the column
draws no runs line (the top bar holds the Runs door), and the chooser sits on the list's status/project toggle row in
project mode. A **Hot files** strip appears only while some session holds a file claim (read-only;
"Fleet coordination" says what a claim is).

**Bucket chips** count every session by bucket — `Attention`, `Working`, `Done`, `Idle`, `Cleanup`, `Archived`,
`Dead` — and the three that want a human add this device's unseen count and **Mark all seen**. **Each project gets
one card**; tap its name to fold it (remembered per browser). Its head shows the account the project is pinned
to, a dot while anything on it waits on you, `N working` while folded, `N stranded`, the project's pool chip (tap
to tag the project) and a **+** that adds a workspace. **Each row is one session, at a glance** (D-5545): its
name (a long one shortened by whole tokens, never cut mid-word), a dot and a state word (`waiting`, `working`,
`done`, `idle`, `merged`, `archived`, `exited`), at most ONE attention marker — the most urgent of an unreachable
pane, a gone coordinator, a failed spawn, `needs you`, `with coordinator`, a lifecycle qualifier, a stranded or
refused swap, a wedge, `limit N%` (its account's 5h or 7d window over 75%), context at 80% or more, a hibernated
coordinator, a recent restart, an unreadable registry, `off-pool` — and ONE context line: a child's `<programme> ·
wave N of M`, otherwise its PR or branch; a coordinator's row also says `coordinator`, as one plain cell first on that line (D-8142, which overturns this rule's old "role only in the header"; a child's row never shows it). A row working on another project's code carries that project's chip.
Everything else the row knows — its account, role, task tally, subagents, hold reason, question, graph reads and
every marker, not only the first — is in the **session header**, a superset of the row (its details row folds
behind one door on a phone). A coordinator's workers sit bracketed under it (`└─`); `Released (N)` and
`Archived (N)` fold at the card's foot.

**A row's `···`** opens its actions sheet, which says in a sentence what is wrong with the row when something is,
and what would revive it: **Restart session**; **Swap account** — every other account you have not switched off,
with gauges, the least loaded by measured numbers tagged `suggested`, a lane whose sign-in expired listed and
marked but never suggested, other pools behind **show other pools**; **Archive** or **Restore**; **Hold** with a
reason, or **Release** (workspaces); **Clean up workspace…** on an archived workspace ("Workspace holds &
programs"); and **Forget session…** on a dead session that is not a workspace — its registry row goes, while the
transcript, pasted images and git are untouched. Below the cards, `Archived on disk · N · <size>` opens
`/archive`: every archived workspace across all projects with what removing it would free, as `ws-archive`
measured it. In remote mode a build line at the foot says which build each box runs.

### Starting sessions and workspaces

The floating **+** opens **Start a session**: pick the account (each with its 5h/7d gauges; a lane you switched
off is not offered), then the project, optionally **Class**, **Effort** and **Workflows** (the routing record,
above), and confirm `Start <project> on <account>` — `POST /api/sessions`, which runs `ccd enable` (an alias of
`start`) on the project's checkout and leaves a session already running there as it is. The project list is every
directory directly under `CCRC_PROJECTS_ROOT` (`~/projects` unless `ccrc.env` says otherwise; linked worktrees
skipped) plus every project the registry already knows; projects tagged to a pool the chosen account is not in
sit behind **show other pools**, and picking one sends `--cross-pool`. A project card's own **+** adds a workspace
instead — `POST /api/projects/<project>/workspaces` → `ccd ws-add` — and its tooltip says, before you tap, where it
would land (`New workspace on <project> — <account>, N% free`) or why nothing can take it. The **Class** chooser
beside `Runs ·` re-forecasts every card for one model class, and each card's **+** then asks for that class;
**Coordinator row**, the default, is the request that names no class.

**New project**, on the runs line just above the project list and in the first-run panel, creates a project there:
**From GitHub** (`owner/repo` or a github.com URL; the name defaults to the repo's) or **Empty**. The **Start a
session** sheet adds one in place too: its list opens with a **New project** row, and a search that is a GitHub
repository (or a new name nothing matches) offers **Clone owner/repo** (or **Create empty project**), which adds it
and picks it in one tap. The fleet door's success toast carries **Start session**, which opens that sheet on the new
project. It is
`POST /api/projects` → `ccd project-add`, which clones a NEW directory under `~/projects` on the fleet box, never
replacing an existing name; a private repository needs the fleet box user's own git credentials. An **Empty** project
is born ready (D-8193): ccd makes a local bare origin, `<origins>/<name>.git`, seeds it with one empty commit on
`main` and clones the project from it, so `origin/HEAD` is set and it takes sessions and workspaces at once.
`<origins>` is `~/.cc-sessions/origins` unless the first line of `~/.ccrc/project-origins` names another absolute path
(a file that names none is refused, never read as the default). A re-run adopts an origin of ccd's (a bare repository
whose config says `ccd.emptyorigin = <name>`), and anything else at that path is refused before anything is touched.
The origin lives on the fleet box, so a pull request needs a GitHub remote added later.

### A session (`/s/<id>`)

**The header** names the session (a branch name the model writes types itself in — "The branch takes the name
the model already wrote"), its state word with a running clock while it works, its account and repository, and
two chips that are also controls — the model and the effort. `>_` opens the terminal drawer; `⋯` opens **Change
model**, **Change effort**, **History**, **Move to another account** and **Archive** or **Restore**; **esc** interrupts a running turn (a keycap on a touch screen; the
Escape key with a physical keyboard, ignored while you type in a field). **Banners** say when the socket is
reconnecting, when the transcript on screen was read from another account's directory (*Stranded history — read
from …*), when the transcript cannot be found or the fleet host cannot be read (with **Open terminal**),
and when the session is not running — the chat is then read-only, with **Restart session**.

**The transcript** renders assistant turns as Markdown with highlighted code, each tool call as a one-line card
(result dot, tool, input summary, duration) that expands to its input and output, an `AskUserQuestion` as its
questions and the answers given, and agent mail and harness task reports as cards of their own; a gap of ten
minutes or more gets a timestamp divider, and scrolling up stops the auto-follow until **Jump to latest**. Above
the composer sit the session's outstanding mail and its plan (the TUI's task list, collapsed to the running task).
Between the two, while the session runs any dynamic workflow, sits the **workflow strip** (D-5560): one line per
workflow (three collapsed, running ones first, the head counting all) with Claude Code's own facts — its name, a bar, agents done of those scheduled so far, the time since it
started and `↓ N tokens` (the agents' current context, as Claude Code sums it) — and, opened, each workflow's phases
and every agent's label and state. A finished workflow stays 30 s with its last word (`done`, `failed`,
`stopped`), as in the terminal. It is read-only, read on the session socket's 2 s tick from the files Claude Code
keeps under the session's transcript directory (`server/src/workflows/`, D-5561: the journal incrementally, each
agent's transcript as one 64 KB tail), and a fact it could not read is said, never drawn as a zero.

**The composer**: on a touch screen Enter is a newline and Cmd/Ctrl+Enter sends; with a physical keyboard Enter
sends and any modifier with Enter is a newline. `/` completes Claude Code's built-in commands and the skills this
session can see. Up to four PNG, JPEG or WebP images attach by the picker, by paste or by drag — downscaled to
2048 px on the long edge — and are staged under `~/.cc-clips/<id>/` on the box that runs the session, where they
stay as the transcript's thumbnails. A send shows `sending` until the transcript carries it (a message the session
takes mid-turn, and a slash command's own echo, count), and retires on its own after ten minutes when no echo ever
reaches the screen: a command that echoes nothing, or an echo written while the screen was not connected and then
pushed out of the fifty events a reconnect or a fork follow replays. One that fails keeps
its text and offers **Retry** and **Discard**; one that finds half-typed text already in the pane's input box
does not type over it, and offers **Replace draft**, **Append anyway** or **Cancel**.

**History** (the session menu) opens the session's lifecycle journal (`GET /api/lifecycle?session=<id>`), oldest
first with absolute times: every act ccd recorded for the row with its outcome, what was observed and what was
declared side by side and never merged into one *who*, a disagreement marked as one, and a gap in the journal
shown as a gap. It re-reads on every open and needs the coordination database.

### The terminal drawer

`>_` opens a real terminal on the session's own tmux pane — xterm.js over `/ws/pty/<id>` — and keystrokes go
straight to the pane. The server pins the window at 220×50 before attaching, so no client can reflow the pane's
history, and puts it back to that canonical size when the drawer closes; the drawer itself attaches a client
exactly the window's size, 220×51 with tmux's status row, at every screen width, so tmux never pans it or fills
it and the drawer never sends a resize (spec `docs/superpowers/specs/2026-10-14-terminal-drawer-every-width-design.md`).
The screen width chooses the view. Where 220 columns fit at 11px or more (about 1482 CSS px and up) the drawer
shows the **grid**, the terminal itself, at the largest type up to 14px; on anything narrower — every phone and
tablet, and most laptop screens — it shows the **wrapped** view, the same screen re-wrapped to the width as text, with
Claude Code's rules, tables and hanging indents kept, a wide table scrolling sideways on its own, and tmux's
status row dropped. A chip in the header names the view and flips it, remembered per device; a grid forced onto
a screen it does not fit scrolls sideways and its chip reads `grid · scrolls`. Typing is live on every device: a
tap on the wrapped view focuses the terminal, which it keeps off-screen, so a phone keyboard (autocorrect, swipe
and dictation included) or a physical one types straight into the session, and a word still being composed shows
at the caret. A key bar supplies what a phone keyboard lacks — `esc ↑ ↓ ⏎ ^C ⌫` and, behind `⋯`, `← →`, `tab`,
`⇧tab`, `space`, `PgUp`/`PgDn`, `^U ^O ^R ^T ^B` and a one-shot `ctrl` for the next letter typed (the grid keeps
its strip of `esc`, the arrows, `tab`, `⇧tab`, `⏎` and `^C`) — and its `^C` and `^D` ask first while Claude Code
shows *Press Ctrl-C again to exit*; a physical Escape, while the terminal has focus, goes to Claude Code and does
not close the drawer. A paste, in either view, is taken before xterm sees it and sent with every control
character but tab and newline removed, so a clipboard cannot end its own bracketed paste; text a keyboard
inserts (a clipboard chip, a suggestion, an input method's commit) is sent the same way unless it is one key's
bytes, so it cannot end a bracketed paste or submit a line either. Scrolling up in the
grid — the wheel, or a drag — and the bar's `hist` key in either view never send arrow keys: they page through
the pane's own history, read with `tmux capture-pane` over `GET /api/sessions/:id/pane/history`, which changes
nothing on the box (tmux's copy mode would wedge every injected prompt for as long as it lasted); scrolling back
to the bottom, or **Back to live**, returns to the pane.

### Pull requests from the phone

A workspace's PR opens in the PR sheet from search's **Open the pull request**. The overview card's PR section, where
`#N` once a PR existed was a door that only ever opened the sheet, went in desktop polish wave 232, and the session
header carries no PR door (desktop polish wave 229). With no PR yet the sheet shows an editable title and a read-only body Overlord composed without a model
call: the title is the single commit's subject, else the oldest non-fixup commit's, else the branch name; the
body is the repository's PR template if it has one, else the first real commit's opening paragraph, then the
session's plan as a `## Plan` checklist, `## Commits`, and a line naming the workspace and `branch → base`. It
states the commit count and warns about uncommitted files (they will not be in the PR) or a worktree it could not
read. **Open pull request** and **Open as draft** each ask for confirmation and run `ccd pr-open`, which pushes the
branch with an upstream and opens the PR; both are disabled while the session works. For an open PR the sheet
shows its title and checks with **Open on GitHub**, **Copy link** and **Refresh**; for a merged one it offers
**Archive now** — Overlord never archives on merge — and, once archived, **Restore** or **Clean up…**. There is no
merge button in any state: merging is a review decision, and the diff is on GitHub.

### The Throne Room: the Overlord (`/overlord`)

**The Overlord** is one session you designate to run the fleet on your behalf, under a character and a name you choose.
It loads its own skill, `ccrc-overlord` (below), and acts only while the server advertises `overlord-v1`; without that
word nothing of it is drawn, and `/` opens the Fleet. You start it from **Settings › The Overlord** with **Start The
Overlord**, after choosing the accounts it may use (pools, and untagged accounts). The same section opens, rebinds,
restarts or retires it, and holds its model class (Opus by default; choosing Fable takes the step-up), its renewal backstop, how long
its response records are kept, the facts it reads about each account, the decision model and the private-name list.

**The Throne Room** is its place: the character, its name and a state word, a readiness chip, **Pause** and a door to
its Settings. Under **Reports** sit what changed since you were last here, **Programmes by priority** (the portfolio:
each programme in a class, Expedite, Fixed date, Standard or Background, moved up and down within it and kept with
**Save order**) and a line on the fleet's capacity. Below them is **the chat**: a message you send is recorded first and
reaches the Overlord as mail at its next idle turn boundary, and each message shows how far it got (recorded, delivered,
picked up, settled). Anything typed straight into its pane is marked as not from the console.

**How far it acts alone** is the **autonomy ladder**: Off, Chat, Advise and Full. Chat is the default, and today it is
the highest rung the server allows: Advise and Full stay disabled until the capabilities they need ship. Going down a
rung and **Pause** take one tap; going up takes the step-up. A **latch** (probes that failed twice, a detected restore,
an invariant the monitor found broken, an act ceiling reached) holds the rung down until you clear it, behind the
step-up, and a rollback of its authority shows **Authority rolled back** with **Confirm the
restore**.

**The private-name list** is the names that must never leave the fleet in anything the Overlord sends out: you upload
it as one name per line, each with how it matches, it replaces the stored list, and the server keeps only keyed
hashes of it, so it cannot be shown back. While a stored list cannot be read, the relay refuses outgoing text.
**The decision model** is an optional model host (hosted, local or zero-retention, with its key kept on the server) that
a handful of the Overlord's decisions may consult; every row starts Off, can be set to Shadow (asked and recorded) or Armed,
and has a daily ceiling. Widening any of it takes the step-up; narrowing never does.

The Overlord starting by itself, ruling on your behalf, and more of the collaboration around it are in progress.

### Programmes (`/programmes/<slug>`)

A programme's page opens from the run board. **Goals** shows the spec the programme pins, its "In short", what changed
since you approved it, its definition of done and **Open the spec in Docs**, with **Ratify** beside a pin or a
modification you have not ratified yet. **The work card** shows its tickets, phases, epics and checkpoints as the
programme's plan records them; an epic opens at `/programmes/<slug>/epics/<key>` and a project's standing upkeep epic at
`/projects/<project>/upkeep`. Beside them sit the count of what the programme is waiting on you for, its **stored
secrets** (each slot's name, when it was saved and which item asked for it, never a value, with **Remove** behind the
step-up) and its runs.

**Ending a programme** has two controls in the console. **End programme** on the archive sheet of its coordinator's
session abandons every run and cleans up its workers (below). **Close and end the programme**, on a Waiting on you item
that says a run could not be closed, offered only when that run is the programme's last live one and its coordinator's
session is gone, opens the close-run sheet with **End it: its work is done** and **End it:
abandoned**; the server asks the step-up for either. A coordinator can also propose its programme's end with evidence: the proposal reaches
Waiting on you as an item, and confirming it (behind the step-up) or keeping the programme open are server doors
(`POST /api/items/:id/act` and `POST /api/items/:id/decline`) with no console button yet. Starting, pausing, resuming,
reopening and handing over a programme are server doors only (`POST /api/programmes`,
`POST /api/programmes/:slug/state` and `POST /api/programmes/:slug/coordinator`), with no console control yet.

### Waiting on you (`/waiting`)

Every question, value, secret and chore a programme needs from you is one **item**, `/waiting/<id>`, kept until it is
settled. **Mark done** answers it (a decision or a value carries your answer, a chore an optional note) and queues the
answer to the programme's coordinator as mail, which confirms the item or returns it to you; **Dismiss** closes an item
of a programme with no open run; a secret is pasted into **Save secret**, behind the step-up, and stored in its slot,
never shown again. Some items carry their own controls: abandon or keep a run, lift a review cap, release a workspace,
open a PR, hand a run to a coordinator, close a run, or close it and end the programme. A **switch item** asks you to
set one shadow lane live (or back to shadow), with **Not now** beside it. Each item says which of eight **ask classes**
brought it to you (irreversible or outward-facing, spend beyond plan, goals or scope, credentials, a fact only you hold,
overriding a person, a costly preference, a choice you reserved).

Below the items are **Calls made for you**, the decisions coordinators took in your name, each with **Seen** and
**Overturn…**; the permission prompts parked with a coordinator, with **Allow** and **Deny**; and **Help The Overlord
learn**, at most ten short cards you label Yes, No, None of these or Not sure. On an item, your marks ("The Overlord
could answer this", "I'm not sure of my answer") teach it what it could take off you; a mark gives it no authority. A
daily **digest** (`/digest`), opened from its push, lists what coordinators decided in your name that day, each line with
a field to correct it.

### Flows (`/flows`)

**A flow** is the method a programme follows: its steps, the gates between them and the prompt each step gives a
session. **Templates** holds the one shipped flow, Overlord's own (`ccrc` v1, from brainstorm to end), which never
changes; **Use template** makes your own copy, and **Import a file** reads a flow from JSON, shows every
prompt before anything is saved, and saves it as a draft. A flow opens on a **diagram** with its steps outlined beside
it: drag a step, or move it with the arrow keys, and edit a step's title, kind (an instruction, a skill to invoke or a
gate), role and prompt, and where each of its outcomes leads. A gate checks that the operator approves, that a PR
reaches a state, or that a session attests with evidence. Overlord's own protocol steps are locked except for where
they sit and where they lead, and **Problems** lists what must be fixed before a publish.

**Save draft** keeps your work; **Publish** (the button names the next version) makes a version that never changes,
behind the step-up, and **Use for
new programmes** makes the flow the default: a new programme pins the default flow's newest version once, when it is
created. **Programmes on this flow** shows each programme that pinned it and the step its runs have reached. For now a
flow is a definition, recorded in shadow: a coordinator reports each outcome and the server records where the flow
would lead and what it would send, and sends nothing. The flow engine acting on it, and moving a running programme to
a new version, are in progress.

### Kit (`/kit`)

**The kit** is the set of packages (Claude Code plugins today: their skills, agents, MCP servers and hooks) that
Overlord composes for one session when it launches: a layer per role (the Overlord, coordinators and the sessions you
create, workers and reviewers), plus a layer per project, added together. The page, opened from Settings' index,
shows **Drift** (each live session against the kit it would be given today: Same, Differs with what is missing and
extra, or Unmeasured), the **Layers** with **Add** and **Remove** per package, every **package and source** with
**Trust** or **Stop trusting** (a session given a package from a source you do not trust is refused its kit), and,
until the store is seeded, **Apply the seed**, which starts it from what the account homes hold today. Applying the
seed, adding a package and trusting a source take the step-up.

**Kit at launch** is one shadow lane per role: in shadow the fleet box records what each launch would carry and the
session starts as before, with its account home's own plugins; live, it starts with the kit alone. **`overlord run`**
is the hand run: from your own terminal on the fleet box it starts a session in the project you are in, with the kit
of the sessions you create, always live, and its credential gateway calls may only read. **Services** signs the
console in to a remote MCP service (Atlassian and Figma are listed; the gateway can use Atlassian only so far) behind
the step-up, and the **credential gateway** that lets a launched session call Linear or a signed-in service
through the server, without holding the key, ships in shadow: each call is checked and its verdict recorded on the Kit
page, and no service is called.

### Shadow lanes: new behaviour records first

A new lane that acts on the fleet by itself ships **in shadow**: it records what it would do and does nothing. The
**Shadow lanes** card, in Settings › Debug, lists every one with its own note and a Shadow or Live choice; **Live** asks
you to confirm (naming the lane's record where it keeps one) and needs a signed-in operator, and **Shadow** sets it back
at any time. A coordinator can also put one switch to you as an item on Waiting on you. Today's rows include the roster
card, renewing long-lived sessions, launch profiles, sleeping waiting workers, the invariant monitor, the kit at launch
for each role and the two kit gateway rows.

### The Docs reader (`/docs`)

**Docs** renders every project's documents in the console, from the project's default branch: specs and plans (newest
first), design, conventions, vision, promise and programmes (ledgers and task notes; the last three where the fleet
box's `ccd` offers them). The index lists projects with documents first and says in words why another has none (not a
git repository, a partial clone, no default branch, unreadable). A page renders Markdown with its Mermaid figures, text,
images, SVG and PDF (inline up to 4 MiB); an `.html` page runs in a sandbox, static until you choose **Run scripts**
or **Load external**. Its head offers **Share**, **Export** (one file), **Page details** (with a choice of layout),
**Reader mode**, history and **Changes since**, versions and the page on GitHub. Above 2 MiB a file is read in parts, up
to 64 MiB: Markdown and text are shown in parts and an image is still shown (one over 16384 pixels a side or 64
megapixels is offered as **Download**), while an `.html` page or an SVG above
2 MiB, or a PDF above 4 MiB, is offered as **Download**. A file above 64 MiB is not read at all, and the page says so.

`?ref=<branch>` shows one branch, and a page that is not on the default branch opens on a branch that has it, saying
so. **A session's documents** open in a drawer over the session, from its menu's **Docs** or search's **Open this
session's docs**, and a docs link inside the session opens there. Folders outside the projects are added in Settings ›
Integrations › **Docs folders**, by a label and an absolute path, behind the step-up.

### Linking PRs to Linear

Every project's pull requests reach their Linear ticket by one of two rules, chosen from the repository's GitHub
visibility. A **private** repository (or one the operator marks private) carries the ticket id: in the branch name
(`ws/key-123-…`), in the PR body (`Closes KEY-123` when the merge meets the ticket's acceptance, `Refs KEY-123` when a
live check is still owed) and in commits (`Related: KEY-123`); Linear's GitHub integration links and closes from those.
A **public** repository never carries a tracker id anywhere: the PR is linked from the Linear side with `ccrc-api
linear link <REF> --url …`, and its body cites the ticket's GitHub mirror issue (`Closes #n` or `Refs #n`). The PR sheet
refuses a public project's title or body that names the project's own team key, and says which id to remove.

The inputs are set in the console. **Settings → Integrations → Project linking** lists every project, and says the
counts once at its head. A project that waits for a decision comes first, open: a suggested team, a key two workspaces
hold, a key two projects share in one workspace with no owning project, a map waiting, or inbound issues with no live
owner. Each reason is said in words with the one control that settles it under it; the rest of the row is behind "More
settings". A linked project is one line: its name, its team (key and name), how it was linked, who owns the team now,
where its migration stands, and a few words where it differs from a quiet row (inbound issues waiting, a public
repository, no PR template). Projects with no team sit behind one line, "N projects not linked to Linear". A row opens
to its controls: its **Team key**
(the Linear team's key, such as `KEY`; empty clears it), the repository's **visibility** as Overlord last read it ("Private,
read 3h ago", "Not read yet", "Couldn't read: …") with an **override** (Automatic, Private or Public) that wins over the
reading, and whether the repository has `.github/pull_request_template.md`. For a private project with a key and no
template the row offers **Open a template PR**: after a confirmation that names the repository and the file, Overlord opens
a pull request on a branch of its own that adds the template. It is only ever the operator's tap, and nothing is pushed
to the default branch. The **Add a project** sheet takes the same two things when a project is made: an optional team key
and, for a clone, an unchecked **Open a PR adding the linking template**; a repository Overlord has not read yet says to
open the template from the Settings row a few minutes later.

Overlord reads visibility itself (`ccd repo-visibility`, one `gh api` call a project, on the PR sweep, at most one project a
pass) and keeps a reading for a day. A repository nothing has measured is treated as public for every act that would
write a tracker id, so a wrong guess never leaks one. Sessions read the answer with `ccrc-api linking show` (mode, team
key, override and the reading); the worker and coordinator skills and `ccrc-linear` state the rule by that mode.

The team link will one day also weigh which Linear issues are attached to a repository's merged pull requests. That read
waits for one live capture of Linear's answer, which the operator allowed once: a coordinator takes it with
`overlord-api linking capture` (a body of `project` and `programme`; the caller must be the coordinator of that programme,
and the programme must be homed in that project). The server asks every connected workspace about the project's recent merged pull
requests (the PR sweep's own list, at most ten), keeps each answer or failure word, and replaces every workspace id, issue
id, issue identifier and team key with a stand-in (`workspace-1`, `issue-1`, `TEAM-A-1`, `TEAM-A`) before it stores or
answers anything. The project and the session that took it are stand-ins too (`project-1`, `session-1`), and a repository
not measured public gets stand-ins for its URLs (an override of `public` does not count). No free text is kept: a failure
keeps its word, the HTTP status and Linear's error codes, never Linear's message. The capture is taken once, even when
every call failed: a second call answers `capture-taken` with when and by whom, and a coordinator of the same project also
gets the stored capture, which is how a caller whose own call timed out reads it. Every call is granted from the Linear
rate limits before the capture is taken: when a workspace is closed by Linear's own rate limit, or has fewer calls left
than the capture needs, the answer is `rate-limited` with the wait, nothing is taken, and a later call can take it. It is
kept in `~/.ccrc/linking-attached-capture.json` and changes no team link.

### Linear plans and automatic tickets

Settings › Integrations › **Linear** holds one key per Linear workspace (adding, replacing or removing one takes the
step-up), and the server makes every Linear call with it, so no session holds a key. A programme's plan is kept in
Linear as a hierarchy, with the plan as the source of truth: a product is a team, a programme an initiative, an epic a
project, a checkpoint a project milestone and a ticket an issue. Nothing is deleted there, and a drift pass puts back
what someone changed by hand, with a comment saying so. A team is reshaped once, by **Reshape in Linear** on its
project's row: its Linear owner proposes a map, which waits on Waiting on you, nothing moves until you **Approve** it,
and **Put back** restores every issue that moved and has not changed since. Issues filed straight into Linear are routed
to the team's owner. **File a ticket for work that has none**, in the same section, is on by default, with a per-project
Default, On or Off: work outside a programme (a PR landed with no run, or from a session in no programme) gets a
ticket, a programme's runs ride their epic's, and a project with no team key never gets one. A run that works an issue
already in its plan names that issue's identifier when it opens, and files no new ticket. **Mark the Linear issue Done
when its ticket is done**, on each project's Project linking row, is on by default. Turn it off for a project whose own
automation moves its issues on merge and release: a done ticket then sends its issue no state, a migration's finished
close only comments, and the drift pass puts none back.

### Commenting on a document section

A signed-in reader can send a comment on one section of a project's Markdown document to the coordinator of the programme
that owns the document. **Comment** is in the page reader's Page details, which opens from the title of the reader's one bar
on a phone; before the reader is ready, the compact row opens Page details from its own button. It is offered only on a Markdown file the reader renders whole: not on an outside docs folder, another
file type, a file above the render limit, or the text, raw or plain views. Before anything is sent, the composer says who
receives the comment ("coordinator of programme-a (session lane-a)"). It opens on the section the page was opened at (its
`#fragment`), or on "Choose a section", and never guesses one. The text is plain, at most 2000 characters, and is shown as typed,
never as Markdown. A document no programme owns says so, and Comment stays off.

A sent comment is listed under **Comments from this console** in the same panel, as Queued, then Read when the coordinator
reads it, then Answered with the answer beside it. A Queued comment of a programme that has not ended offers **Notify the
coordinator now**. If the owner or its coordinator changed between the composer's question and the send, nothing is sent,
the text is kept, and the composer asks again, with Send off until it has the answer. The text is kept in this tab as it is
typed, with its section, per version of the document. It comes back when the composer is opened again on that version, and its
section wins over the page's place, which the composer says. On a new commit of the branch it comes back only where its
section's own source is unchanged and the headings above it are the same, at the section's new lines if they moved; a change inside the section opens it empty. An accepted send clears it; a send the
server refused keeps it. When no answer came back, or one that could not be read, the composer says it is not known whether the comment was
sent and keeps the text: sending it unchanged cannot make a second comment, and an edit first is warned that it may; the warning
holds across a later refusal and across closing and reopening the composer, until a send is accepted, and across a new commit
too, where the warning always shows and a send takes a new id. A send counts as one whose answer is not known from the moment it leaves, so closing the composer or reloading the
page while it is out, then opening it again, gives the same choice: unchanged reuses that send, edited is warned. The
composer stays open, with its text and section, while the document is listed again. With the composer open, the browser's Back
closes the composer and nothing else, on the page and in the drawer; the next Back does what it did before. After a reload the
composer is closed and one Back leaves the page as before; the text comes back when Comment is opened. If the composer asks
who receives comments again and that fails, it offers **Check again**. The coordinator reads and
answers through `ccrc-api comments …`; a comment's words reach the coordinator only inside a fenced envelope.

At every width the reader has Page details. On the desk it is the last icon of the head's row, and it opens a panel under the
row with Print, Layout, Comment and the document's artifacts. A reader opened on a phone and then widened keeps its one bar and
its Comment.

## Attention, notifications and answering

**Turning push on.** Push is the one notification channel that needs configuration, and `overlord install` writes
none of it: with no VAPID key pair the server builds no push service, `GET /api/push/key` answers `501`, a tap on
the bell says *Push isn't set up on the server*, and `overlord doctor` does not check for it. The `/mail` feed and the
catch-up below work without keys; only the phone ping needs them. Generate a pair once — `web-push` is a server
dependency, so from the installed tree's `server/` directory (`~/ccrc/server`) run
`npx web-push generate-vapid-keys` — put `CCRC_VAPID_PUBLIC` and `CCRC_VAPID_PRIVATE` in `~/.ccrc/ccrc.env` on the
server box, set `CCRC_VAPID_SUBJECT` to a `mailto:` or `https:` contact you control — leaving the key out uses
`mailto:ccrc@localhost`, which parses but names nobody, and a bare `CCRC_VAPID_SUBJECT=` line is an empty subject
that, with both keys set, stops the server at boot — and `systemctl --user restart ccrc.service`. Then, in each
browser, use **Settings › Notifications** (or the bell, in the top bar at a desk and in Instrument's phone header;
Refined's phone header has none) and allow notifications; the
subscription is kept on the server box in `~/.ccrc/push-subs.json`, and pruned when a push service reports it
gone. The browser needs a secure context ("Exposure"); a browser with no Web Push gets no bell, and one that
grants permission but has no push transport (Brave with *Use Google services for push messaging* off) is told
which setting to change.

**What pushes:** a question (`❓ Question`, with up to two answer buttons, below), a finished turn (`✓ Finished`),
a merged PR (`✓ merged › <workspace>`), mail between sessions (`✉ <kind> › <workspace>`), a run's state change
(`▸ <state> › <workspace>`), the stall watch's reports and its operator pushes (r3, the caps and wave 2's arms), a
Codex lane's model class that moved, or stayed put after a refused canary or a failed move (titled `Model classes`,
tagged `models-advance:<lane>:<class>`, opening `/accounts`; "Model classes per lane" says when), and a new release
when Settings' release-notification choice selects it. Ask nudges to a coordinator, stall checks and
replies, the watch's `orphaned:` and `failed:` self-wake mail, and a run's move to `closing` are recorded in `/mail`
and never pushed. Nothing is pushed for a session a client has on screen;
mail and run records still land in the feed.

**Every push is recorded** (the push outbox, `push-outbox-v1`). Each push the server sends is first a row of
`push_outbox` in `coord.db`, and one sender sends it and records each subscription's answer. A push that every
subscription refused for a reason that can pass (a 429, a 5xx, a network error before the request left the box) is
retried, 30 s and then doubling, for the push's own ten-minute lifetime; one the push service may have taken (a reset or
a timeout after the request was written) is never sent again, so no device shows it twice. A push still unsent when the
server stopped is sent at its next boot if it is inside those ten minutes. A question or a Waiting on you item that
reaches you also gets the time it reached you (`reachedOperatorAt`), with or without push keys.

A `✓ Finished` push means a main turn ended inside the busy stretch that just went idle (D-5233): the session's turn
marker records a Stop at or after the stretch began (2 s of slack), with no newer turn opened after it. A stretch of
compaction only, a restart, an overload tick, and a turn ended by Escape or a kill push nothing. A session whose hook
writes no turn marker falls back to its hook state (`done` from a `Stop` inside the stretch); with neither file, the
edge pushes as before. Delegated background work keeps its push for the moment that work ends (D-5231).

- **Unseen watermark** (`pwa/src/lib/seen.ts`): a session is unseen when it
  entered a human-wanting bucket (`attention`, `done`, `cleanup`) after this
  device last acknowledged it. Per-device in `localStorage` on purpose — Overlord
  has no user accounts, so "seen" belongs to the person holding the phone.
- **Push copy discipline** (`server/src/watch.ts`): project context appears in a
  title only when more than one project is active, and nothing fires for a
  session a client reports on screen. The PWA states that claim on every socket
  open and refreshes it every 15 s; the server expires a claim it has not heard
  for 45 s, so a phone that loses signal without a close frame goes back to
  being notified rather than silently muted.
- **Answering from the notification**: an ask push carries the question's first
  two option labels as notification actions, and `pwa/public/push-sw.js` POSTs
  the answer without opening the app. A button is offered *only* where the
  answer route would accept it — an action that can only be refused costs a tap
  and a wait to learn what the server already knew.
- **A parent answers first** (the ask pre-emption lane). When the worker of an open run blocks on a
  single-question, single-select `AskUserQuestion`, the server does not push to you at once: it records the ask,
  mails the run's coordinator (the newest open run's `claimedBy`) an `ask:<id>` nudge through the ordinary
  idle-gated lane, and holds **only your notification** for up to 180 s (`ASK_GRACE_MS`, `server/src/askwindow.ts`).
  The coordinator may answer from what it can read — `POST /api/questions/ask-<n>/rule`, the question door
  family's claimant door (`ccrc-api asks answer`), box token plus registry attribution, accepted only from that worker's own parent, which re-proves the question is still the live one
  before it presses one digit; its body is the operator's own (`readAskAnswer`, D-5293), so an `askKey` it sends must
  be the row's (`409 ask-mismatch`, D-5368), and what it may hold is what your route answers (`answerableAsk`) — or decline anything that would be a new decision with
  `POST /api/questions/ask-<n>/release` (`ccrc-api asks release`), which fires your push at once (coordinator clause 11). Your own answer from the
  lock screen takes the same ask row, so the record names whoever ruled. A multi-select or multi-question ask, a
  session with no parent, a run this box could not read, or `$REG/asks-disabled` (touched by hand on the fleet
  host; an unlistable registry counts as present, and an ask already held still waits out its window) means the
  push goes out at once, as before. While the parent holds the question the session leaves the attention bucket
  and reads `with coordinator · <parent>` in a calm tone, on its card and its header, until the parent answers,
  hands it over or the window ends (`FleetSession.withCoordinator`, D-5296); its dialog stays answerable from the
  session screen. Afterwards the row says what happened: `ruled by <parent>` or `answered by you`. An answer taken but never settled is given up, and your push sent,
  60 s after it was first seen (`ASK_ANSWERING_MAX_MS`); the hold lives in memory, so a server restart mid-hold
  loses that one push. `GET /api/asks?parent=<id>` lists a parent's asks.
- **Catch-up watermark**: `{epoch, seq}` as one atomic JSON value on both sides
  (`server/src/notifylog.ts`, `pwa/src/lib/notifymark.ts`). A seq is meaningless
  without the lifetime of the counter that produced it — written separately, a
  death between the two writes forges a valid-looking pair and silently drops
  real notifications. When the server cannot *prove* the client saw everything
  it says `resync`, and the client then surfaces nothing retroactively.

**Answering inside the app.** A pending question raises a bottom sheet on the session screen and puts a waiting
dot on its row and card. A menu Claude Code drew becomes large tappable rows carrying the digits the TUI answers
to, the preselected one marked `❯`; a permission prompt shows **Allow** and **Deny** (Deny sends Escape); a menu
the server could not parse is shown raw beside **Open terminal to answer**. A tap shows `answering…`, and the
sheet closes only when the server reports the menu gone; a refused answer says why, by the route's code. After a
stale-question refusal the sheet drawn from the pane redraws from the current menu, while the one drawn from the
hook's envelope, which the refusal does not change, says the answer didn't land. Dismissing it only hides it — the
row keeps saying `waiting`, and **Answer** in the transcript raises it again.

An `AskUserQuestion` shows the full question, its header and the option descriptions, and the sheet follows the
pane through the whole ask (D-5089): the tappable question is the one the pane is painting, matched by its labels
and, where two questions share them, by the pane's title; the sheet says which of N it is, lists the others
read-only, and ends on the pane's review screen with **Submit answers** and a **Cancel** that says first that it
declines every answer. Own words go through the question's own free-text row (the answer with `text`, D-5090): the text
stays in the field until the terminal shows the answer taken, a refusal says why and keeps it, a row left holding
the whole text is submitted without typing it again, a paste over the 1000-character limit is counted and held
rather than cut, a tab or another control character holds **Send** with a line saying why, and **Chat about this**
is a row of its own that says it declines the ask. A multiSelect question is a set of checkboxes, committed whole
with **Next** (the answer with `multi: true`, D-5091). One send is under way at a time, and the rows that decline the whole ask
wait for it. The hook's envelope stays on the session stream past thirty minutes while the pane shows that ask's own
menu, or its review screen listing at least one answered question and none but its own (D-6324); it ages out when no
corresponding menu is up, a review with nothing answered included, and the sheet then carries on from the pane alone
with the same rows, field and boxes.

Five answers act on what the pane already shows, each with its own named refusals. Since W7 C7p the first four are
the one operator door, `POST /api/questions/session-<id>/answer`, whose body's `kind` (and `text` or `multi`) picks the
answer; the session routes they replaced are retired:

| Route | What it does | Gate |
| --- | --- | --- |
| `POST /api/questions/session-<id>/answer` with `{kind: 'dialog', dialogId, optionIndex}` (the retired `POST /api/sessions/:id/dialog`'s answer, W7 C7p) | answers a **pane** menu by walking the `❯` marker | refuses a stale dialog id; never presses Enter unless the re-captured pane proves the marker landed; refuses an AskUserQuestion's free-text row (`free-text-row`) before any key, and again on the screen the walk lands on, before Enter, because Enter on the empty row rejects the whole ask (D-5045) |
| `POST /api/questions/session-<id>/answer` with `{kind: 'dialog', dialogId, optionIndex, text}` (the retired `POST /api/sessions/:id/dialog/text`'s answer, W7 C7p) | answers an **AskUserQuestion** in your own words: walks to its free-text row, types the text after tmux's `--`, then presses Enter (D-5047) | `400 bad-text` for a blank, multi-line, control-character or over-1000-character text, before any capture; refuses a stale dialog id and any row but the free-text one (`not-free-text`, also for a row holding other text); types nothing until a capture shows the same title, the cursor on the still-empty row and the footer's `to edit in` hint (`focus-failed`); presses Enter only once a capture shows the cursor still on the row and the row holding exactly the text (`echo-failed`, no Enter). Typing changes the dialog id. A retry with the same text onto a row that already holds it types nothing and submits it |
| `POST /api/questions/session-<id>/answer` with `{kind: 'dialog', multi: true, dialogId, optionIndexes}` (the retired `POST /api/sessions/:id/dialog/multi`'s answer, W7 C7p) | answers a **multiSelect** AskUserQuestion question: `optionIndexes` is the whole set of boxes to leave ticked; it sends a digit only for each box whose tick differs, then Tab (D-5048) | `400 bad-indexes` for an empty, repeated or out-of-1..9 set, before any capture; refuses a stale dialog id, a menu that is not a multiSelect question it can read (`not-multiselect`), an index that is not one of the question's options, the free-text row included (`not-an-option`), a ticked free-text box (`free-text-ticked`), and a cursor off the option rows or an edit hint in the footer (`cursor-not-on-option`: a digit on the free-text row is typed into it), all before any key; presses Tab only once a capture shows exactly the wanted ticks with the cursor where it was (`ticks-failed`, no Tab), and answers ok only once a capture shows the next question or the review screen (`commit-failed`) |
| `POST /api/questions/session-<id>/answer` with `{kind: 'ask', askKey, optionIndexes}` (the retired `POST /api/sessions/:id/ask`'s answer, W7 C7p) | answers a **hook-reported** question by option index | re-reads the current envelope and refuses unless a content digest still matches, the pane still shows that exact menu, and the question is single and single-select: a multiSelect question is refused `multiselect` before any key, because on Claude Code 2.1.280 and later Enter toggles the cursor row instead of committing (D-5048) |
| `POST /api/sessions/:id/submit` | presses **one** Enter on a box that already holds text | refuses unless the box matches the text the caller expected; one Enter, never a retry loop |

Ordinary input has routes of its own: `POST /api/sessions/:id/prompt` types a message one line at a time, each
line after tmux's `--` so a line that starts with `-` is typed as text, and refuses `409 type-failed` before Enter
when tmux refuses a line, rather than submitting the message without it (D-5046); any images are first staged by
`POST /api/sessions/:id/upload` (PNG, JPEG or WebP, at most 12 MiB, under `~/.cc-clips/<id>/`);
`POST /api/sessions/:id/interrupt` sends Escape and refuses (`409`) a session that is not alive or not busy;
`GET /api/sessions/:id/commands` lists the slash commands the composer offers; the terminal drawer is
`/ws/pty/:id` and its scrollback `GET /api/sessions/:id/pane/history`.

## Remote fleet mode

By default (`CCRC_FLEET=local`, unset) the server reads ccd's flat files and
shells out to `ccd`/`tmux` directly on its own box. `CCRC_FLEET=remote`
instead drives the fleet through `ccrc-agent` running on a separate fleet
host, over a single authenticated WebSocket — the server never SSHes into
the fleet box at runtime.

**`remote` is not a hypothetical** — the reference deployment runs it as
standing config, and `GET /api/fleet/health` answers `{"mode":"remote"}`
there, not `local`. The consequence this whole build rests on: **the server and the
fleet host are different boxes**, and the link between them is read-only for
files except `.cc-clips` (every other mutation crosses it as a whitelisted
`ccd`/`tmux` verb, the pty attach, or the agent's one fixed `update` op below,
never a raw write). The coordinator's dispatch/close
routes and the mail delivery lane all reach ccd through this same seam —
see "Fleet coordination" below.

### Config

| Var | Where | Meaning |
| --- | --- | --- |
| `CCRC_FLEET` | server | `local` (default) or `remote`. |
| `CCRC_WAKE_PRESSURE_GATE` | server + fleet | `warn` (default), `critical` or `off`: an automatic wake (the roll's, the mail lane's) waits for a later pass while the node's memory pressure is at or above this level (warn is PSI full at or above 10%, critical at or above 50%), and the update sweep waits on it between batches. Wakes you start yourself are never held (D-8122). |
| `CCRC_WAKE_HEADROOM_MIN_GIB` | server | Whole GiB, default 3 (spec decision 6), 0 off: an automatic wake waits while the session slice's headroom (its `memory.max` minus its use, no more than `MemAvailable`) is below this. A node that sends no reading admits, and the journal says so (D-8122). |
| `CCRC_SWEEP_BATCH` | fleet | Default 5: how many `claude-session@` supervisors `ccrc update` and `deploy.sh` restart at once, each batch verified before the next (D-8122). |
| `CCRC_SWEEP_PRESSURE_WAIT_S` | fleet | Default 300: the most the update sweep waits, over the whole sweep, between batches while memory pressure is at the gate level; past it the sweep warns and goes on (D-8122). |
| `CCRC_RESCUE_SOLO_JITTER_S` | fleet | Whole seconds from 0 to 120, default 15: the most a rescue waits (a random 0 to this) before it runs when no other session's swap was dispatched in the last `SWAP_JITTER` + 60 seconds. With another dispatch in flight the full 0 to 120 second spread stays, so a fleet-wide event is still not a herd. 0 sends a lone rescue at once; `swap.log`'s dispatch line ends ` max=<n>` with the spread that applied (D-8123). |
| `CCRC_LIMIT_WATCHDOG_MIN` | fleet | Whole minutes from 0 to 1440, default 5, 0 off: how long a live session may show a limit sign with no swap before the fleet limit watchdog forces the rescue past the cooldown, draft and stale-press holds. It never sends a key to Claude Code's rate-limit menu (D-8123). |
| `CCRC_ADMIN_MERGE` | fleet box, read by `ccd pr-admin-merge` at each call | `auto` (default) or `off`: whether a coordinator may land an approval-missing PR through the admin-merge door in a repository the fleet's GitHub identity administers and that has no merge queue (D-8124; "The admin-merge door", below). A refused or unreadable value reads as `off`. |
| `CCRC_AGENT_URL` | server | `ws://`/`wss://` URL of `ccrc-agent` on the fleet host, including its path, e.g. `ws://<fleet address>:7789/agent`. |
| `CCRC_AGENT_TOKEN` | server + agent | Bearer token; must match on both sides. Generate with `openssl rand -hex 32`. |
| `CCRC_HETZNER_TOKEN` | server | Hetzner Cloud API token — only used by the degraded-mode reboot action. Unset leaves that route disabled (`501`), and the unreachable banner says so before the tap, with **Reboot** disabled (D-8382). |
| `CCRC_FLEET_SERVER_ID` | server | Hetzner Cloud server ID of the fleet host — only used by the reboot action. |
| `CCRC_AGENT_HOST` | agent | Bind interface, default `127.0.0.1`. Never `0.0.0.0` (the agent refuses it, and `::`, at boot) — name the private-network address the server reaches it on, explicitly. |
| `CCRC_AGENT_PORT` | agent | Listen port, default `7789`. |
| `CCRC_SERVER_URL` | fleet box (`~/.ccrc/agent.env`) | Where this fleet's server answers (`http(s)://` or `ws(s)://`; its readers map `ws` to `http`). Not read by the agent process: `ccrc-api` (which the coordination skills call), `ccd-pool-sync`, `ccd-update-sync` and `notify.sh` read it, and none of them guesses an address: the first three refuse when it is absent; `notify.sh` takes `CCRC_ADDR` first, this key second and `ccrc.env`'s `CCRC_HOST`/`CCRC_PORT` last, and sends nothing if none resolves. `overlord install --role fleet` writes it. |
| `CCRC_PROJECTS_ROOT` | server + agent | Where project checkouts live, default `$HOME/projects` when the key is absent. The agent reads a bare `CCRC_PROJECTS_ROOT=` line (as both example files ship it) as absent too; the server does not — there it is an empty root, so delete the line or give it a value (`overlord install` writes `$HOME/projects` into the `ccrc.env` it creates). In remote mode the server's value names a path on the **fleet** box. The agent's read whitelist admits this root, and the agent refuses to boot on a relative path, on `$HOME` or on an ancestor of it. `ccd` itself always uses `~/projects` and `~/worktrees`, with no override — on a box that keeps checkouts elsewhere, make `~/projects` a symlink to them. |
| `CCRC_BROWSER_MCP_DEFAULT` | fleet box (`~/.ccrc/ccrc.env`), read by `ccd` at every spawn | `on` or `off`, default `off`: whether a session with no `browser` route field starts the browser MCP servers (D-8121; "Browser MCP servers, off by default", below). |
| `CCRC_BROWSER_MCP_SERVERS` | fleet box (`~/.ccrc/ccrc.env`), read by `ccd` at every spawn | The Claude Code server names the `off` default denies, comma-separated; default `plugin:playwright:playwright,plugin:chrome-devtools-mcp:chrome-devtools`. |

Server keys live in `~/.ccrc/ccrc.env`, agent keys in `~/.ccrc/agent.env` (the agent unit's
`EnvironmentFile`); `overlord install --role fleet` seeds only the agent token and `CCRC_SERVER_URL`,
once, so a two-box fleet must also set `CCRC_AGENT_HOST` ("Two boxes from releases, end to end",
above).

**Both boxes must agree on `$HOME`.** The server addresses the fleet box's files by the absolute
paths it derives from its own home — `~/.cc-sessions`, `~/.cc-limits`, `~/.cc-clips`, `~/.claude*`,
the `~/.ccrc` node files — and the agent admits those only under its own user's home. Run both
under a user whose home directory is the same path on both boxes. A mismatch refuses nothing at
boot: most reads fold a refused path into the same "no data" an absent file gives, so it shows up
as an empty fleet.

See `deploy/ccrc.env.example` and `deploy/ccrc-agent.env.example` for
copy-paste templates.

### Agent security model

`ccrc-agent` (`agent/`) is deliberately narrow — it is not a
general remote-shell:

- **Network**: binds a single interface (a private network between the two boxes, by convention; default
  `127.0.0.1`), never `0.0.0.0`. Every connection must send a valid `hello`
  frame with the bearer token within 3 s, or the socket is closed; a wrong
  token closes with code `4401`.
- **Host report** (Overlord W1, the isolation word, spec 2026-11-09 §7.4): every `ready` frame carries the agent's
  uid and two digests of its host ids, HMAC-SHA-256 under the bearer of the machine id and of the kernel's boot id,
  never the ids themselves. The server reads it beside its own measurement of the link (whether the peer is on this
  host, and the kernel's uid for the peer's socket) to decide the `server-isolation` word: either side narrows it, and
  only the two together widen it. An older agent sends no report, so it cannot prove isolation: its link reads
  `unmeasured`, or `shared-user` when another measured fact already shows it.
- **Exec whitelist**: only `tmux` (`has-session`, `list-panes`,
  `capture-pane`, `send-keys`, `resize-window`) and `ccd`, matched against the
  exact bare command name (no path components) and an argv **prefix** — a
  handful of `ccd` verbs are still a bare first token (`start`, `enable`,
  `ensure`, `stop`, `swap`, `ws-add`, `forget`) — a bare-token grant leaves
  everything after the verb unconstrained, which is what lets `ccd stop --surface <word> <id>`
  cross this seam with no widening: `stop`'s validated `--surface` flag is
  the single enrolment the swap-transcript design costs, and it rides as an
  argv flag rather than an env var because the exec seam is `Runner = (cmd,
  args) => …` with no env, and the agent's wire `ExecReq` carries `{cmd,
  args, timeoutMs}` and nothing else — a `CCD_SURFACE` variable would report
  the *server process's own* environment identically for every caller, not
  the caller's identity. The flag records a **declaration, not an
  authentication**: ccd validates it against the closed set (`cli`, `pwa`,
  `agent`, `ccd`) and normalizes anything else to `unknown`, but nothing
  proves the caller is who the flag says. The PWA's own stop controls —
  `POST /api/sessions/:id/stop`, and the archive door (`POST
  /api/sessions/:id/archive`) when it stops a main checkout or a session
  the operator chose to interrupt, the two callers of the one stop argv
  (`stopArgvFor`) — pass `--surface pwa` when the deployed ccd is
  known to understand it (the conditional half is below), so a stop the
  operator taps from the PWA records `pwa` in that case, not ccd's own
  `cli` default. That default is
  not exclusive to it, though: `cli` is whatever an ORDINARY flagless
  invocation records, which is also what a session shelling `ccd stop`
  from its own Bash tool gets, among other callers. And `pwa` is not what
  EVERY API-reachable path to a stopped session records — the several OTHER
  routes and lanes that reach `_ws_unsupervise` directly (`ws-archive`,
  `ws-reap`, `forget`, and `ws-rm`, which runs only when invoked on the box
  itself because the agent grants it to no one) hand it no surface and record
  `_ws_unsupervise`'s own default, `ccd` — an operator archiving a
  workspace from the PWA sees "stopped by ccd" on that row, correctly,
  because ccd itself did the unsupervising there, not the stop route. Two
  UNATTENDED lanes are on that list, with no tap behind either: a run closed
  `failed` with `archive:true` archives its workspace (`ccd`, as above) at a
  coordinator's run close, and a finished child workspace is removed through
  `ws-reclaim`, at its run's close or by the server's once-a-minute reclaim
  sweep; the server composes it, and it stamps the surface the server
  declares — `agent`, or `ccd` from a ccd that does not advertise
  `actor-flags-v1`. `FleetWatcher.archiveMerged`
  was a third, and `sweepMerged`, the lane that replaced it, pushes a
  notification and unsupervises nothing.
  The capability is also conditional, not assumed — and its no-evidence
  default is the OPPOSITE of every other gated verb's. `stopSurfaceSupported`
  reads the same `ccdVerbs` channel `verbSupported`
  (`pr-state`/`ws-reap`/etc.) already uses — `ccd caps` prints `stop-surface`
  as one more verb-shaped line, so nothing new has to parse, carry or cache
  it — but where no evidence PERMITS an ordinary verb (guessing wrong there
  is loud: ccd's own usage refusal, a 502, never a lie), no evidence REFUSES
  `--surface`, because guessing wrong there is a *silent success*: an old
  ccd parses the trailing order the server sent before path identity W1a, `stop <id> --surface pwa`, as a two-argument stop of a session
  literally named `<id>---surface`, exits 0, and the real session is never
  touched. Evidence comes from measuring the actual deployed ccd on
  whichever box runs it — the remote agent at handshake and every 60s
  thereafter, and, so the inverted default does not simply kill the feature
  in local mode (the documented default, `CCRC_FLEET=local`), the local
  server too, which now execs its own `ccd caps` once at boot — bounded
  (10s, matching the remote agent's own exec ceiling for the identical
  operation) and never on the boot path itself: the server starts
  answering requests immediately, with "not yet known" read as no
  evidence (the same safe default a genuinely absent probe gives) until
  the read resolves in the background. With
  evidence either way, an older ccd still gets a stop it fully understands,
  just recorded under `cli` rather than `pwa` — never a call that silently
  does nothing.
  Two honest edges the inversion narrows but does not close, and they are
  NOT the same size. On the fleet host, a **rollback** to an older
  `~/ccrc-backups/<ts>/ccd` leaves the cached verb list still advertising
  `stop-surface` for up to 60 seconds — bounded, because the SERVER's own
  fleet watcher re-asks on a timer (`CAPS_REFRESH_MS`) regardless of any
  signal from ccd itself; the agent has no timer of its own; it answers
  when asked and re-execs only when ccd's mtime/size on disk has changed.
  **In local mode there is no such timer.** The probe
  runs exactly once, at boot; swapping `~/.local/bin/ccd` for an older
  copy under a still-running server **reopens the exact silent-success
  hazard the capability check exists to close, with no bound at all**, because
  nothing about a `stop` succeeding tells the server its evidence has gone
  stale — an old ccd exits 0 on the argv it cannot parse, which is the
  same silence that makes the underlying defect possible in the first
  place. It stays open until the server process is restarted; there is no
  other trigger.
  The local probe hangs it might meet are handled — a hung process is
  bounded (10s) and, if it ignores that first SIGTERM (real ccd does
  not), an unmaskable SIGKILL follows two seconds later, to the whole
  process group, not just the direct child. Two narrower residuals of
  that same detached design are stated rather than fixed: a **terminal
  Ctrl-C or a group-directed supervisor stop** kills the server but not
  the (differently-grouped) probe — covered in production regardless,
  since `deploy/ccrc.service` sets no `KillMode` and systemd's own
  default still reaps the whole cgroup on `systemctl stop`; and a server
  that **exits mid-probe** (a crash, not a graceful stop) orphans that one
  probe permanently, since its own timeout timer dies with the parent.
  Both are bounded to one process, once, per server lifetime; neither gets
  a shutdown hook.
  `stop`'s grant is still a bare one-token
  prefix — adding `--surface` widened nothing — because the flag rides
  entirely inside the "everything after the verb" territory that prefix
  already covered.
  Every granted verb outside that bare-token handful, unlike `stop`, requires a longer prefix before
  anything after it is unconstrained: `pr-state` needs `--session` or
  `--project`; `pr-open`/`ws-archive`/`ws-restore`/`ws-audit`/`ws-attic`/
  `ws-hold`/`ws-release`/`ws-rename`/`ws-title`/`route`/`win-size`/`keep-awake` need `--session`;
  `coord-pause`, `reclaim-pause`, `scope-sweep-busy` and `delegation-adopt` need `--state`, `project-pool` needs `--project` and `project-add` needs `--name`; and
  `ws-reap` and `ws-reclaim` need `--expect` — a load-bearing confirmation
  token, so an unconfirmed reap or reclaim can never cross the wire at all.
  `ws-rename`'s flag guards a different hazard: the verb destroys nothing, but it is the first whose argv the server builds
  from model output (`FleetWatcher`'s naming sweep) and sends with no human
  anywhere in the path — a bare `['ws-rename']` would still permit the whole
  positional argv surface the verb used to have, so naming the flag is what
  keeps the grant two tokens wide. `clip` and the legacy, unguarded `ws-rm`
  are gone; `ws-gc` (which would permit `--prune`) was never granted. Nor
  can either come back, or a gated verb lose its flag, by accident:
  `UNGRANTABLE_VERBS` and `REQUIRED_VERB_FLAG` (`agent/src/whitelist.ts`)
  make a grant of `ws-rm` or `ws-gc`, an empty prefix, or a gated verb
  (`ws-reap`, `ws-reclaim`, `ws-rename`, `coord-pause`, `reclaim-pause`, `scope-sweep-busy`, `delegation-adopt`,
  `project-pool`, `project-add`, `route`, `win-size`, `keep-awake`) without its flag a type error, and
  `auditExecWhitelist` re-checks the same rules when the agent loads —
  together with any command key other than `tmux` and `ccd`, such as one of
  `FORBIDDEN_COMMANDS` (`gh`, `git`, the shells and interpreters, `ssh`,
  `curl`, `rm`, `systemctl`, …) — and refuses to start on any of them.
  `ccd account-pane` (the verb that opens an account's sign-in pane) has no
  grant at all: signing an account in is an on-box act.
  `gh` has no entry, deliberately: the host token carries the `repo` write scope
  and there is no read-only credential or cwd sandbox, so any `gh` grant
  would make this list the sole control between the PWA and `gh pr merge` —
  the one PR write goes through a `ccd` verb instead. Anything else comes
  back `{ok:false, err:'forbidden'}`.
- **Path whitelist**: every file op resolves the target through `realpath`
  and checks it's still under an allowed canonical prefix — closing the
  classic symlink-escape hole. Reads: `$HOME/.cc-sessions/`,
  `$HOME/.cc-limits/`, `$HOME/.cc-clips/`, `$HOME/.claude*/` (glob), the
  fleet's projects root, and exactly the eleven `$HOME/.ccrc` node files by
  name (`NODE_FILES`, `shared/agent-protocol.ts`; the ninth,
  `box-token-generation`, holds a generation id, never a token; the tenth, `tmp-sweep.json`, is the tmp sweep's
  census, which the server's census lane reads and mails from, D-6624; the eleventh, `box-settings.json`, is the box settings record, redacted and ASCII by its writer; the server's parse checks each value and origin against its setting's display class and each refused row's words against the closed set, and bounds a not-measured sentence (printable ASCII, at most 240 bytes) without checking its words; the server's box-settings lane reads it inside the inventory run, D-6916) — a live symlink inside
  `$HOME/.ccrc` carrying one is refused, or admitted through another prefix's own arm with `lstat` reporting `symlink`, which the update inventory refuses to read as that file; never `$HOME/.ccrc` itself. Writes: `$HOME/.cc-clips/` only. **This
  list did not widen for the transcript resolver or the supervisor
  heartbeat**: the resolver's uuid search (rungs 5 and 6 of its ladder)
  rides the existing `$HOME/.claude*` grant, and the heartbeat exists so the
  server never asks systemd anything — nothing under `~/.config/systemd`.
- **pty**: `ptyOpen` only ever spawns `tmux attach -t =cc-<sessionId>:` — the EXACT target, since a bare
  name is a tmux prefix search (D-3525) — with `sessionId` sanitized to `[A-Za-z0-9_-]+`, never an arbitrary command.
- **Update op**: `update` only ever spawns `~/.local/bin/ccrc update` or `rollback`, as
  `--to <tag> --detach --from pwa`, with the tag checked by the one release-tag guard
  first — never through the exec whitelist, never an arbitrary command. The agent
  names it in its ready frame, and the server sends it to no agent that does not.
- **Token-sync op**: `token-sync` only ever spawns `~/.local/bin/ccrc token sync --from agent`,
  with the one-time claim code (checked by the one code guard first) on the child's stdin, never
  argv, and an environment of exactly `HOME`, `PATH` and `LANG`, so the agent's own bearer never
  reaches the verb. The verb, not the agent, claims and writes the token; the agent reads and
  writes no secret file. It is named in the ready frame beside `update`.

### Degraded mode

While the fleet host is unreachable in remote mode, the server keeps serving
the last-known-good fleet snapshot instead of going blank:

- On every successful full fleet poll while the agent is connected, the
  snapshot is written atomically to `~/.ccrc/state-cache.json` on the
  **server's** box (this file never goes through the agent — it's local
  housekeeping, same as the PWA dist-check). A poll that assembled a row with
  an unmeasured identity field, or fewer sessions than the snapshot holds
  without the registry confirming the missing ones gone, keeps the prior
  snapshot instead.
- When the agent connection drops, `GET /api/fleet` keeps serving that cached
  snapshot with `stale: true` and `downSince: <epoch ms>`; the PWA's banner
  ("Fleet host unreachable since …", with **Reboot**) comes from `GET /api/fleet/health`, which it
  polls every 15 s, and appears on `connected: false`.
- The server bounds every attempt to reach the agent. An attempt with no `ready` within a fixed deadline of its
  socket being created (a connect or an upgrade never answered, a hello never answered) is terminated and retried
  after a delay that grows on each failure and resets once a link is ready, and a ready link that stops answering
  the server's periodic ping is terminated and retried the same way. The server's log says so, once per kind per
  stretch without a link, each line starting `ccrc-server: agent link:`: when a ready link is lost (or, in its
  place, when an unanswered ping ends it), when an attempt times out (with the deadline, and whether the attempt was
  still connecting or upgrading or had sent its hello), when an attempt closes, or its socket cannot be created,
  before the first ready since the server started and no other line has opened the stretch, when the agent refuses
  the hello (with its close code and a printable cut of its reason, withheld if it repeats the token), and when
  the link is ready again, with the time since that stretch's first line. None of these values is an operator
  setting.
- `GET /api/fleet/health` → `{mode, connected, downSince, roster, build, projectPools}`, plus
  a `lifecycle` block (the journal mirror's state, `unknown` until its first sweep) on a box running
  the coordination database —
  poll `connected` for remote-mode connectivity (`mode: 'local'` always reports `connected: true`,
  with `roster` and `build` `unknown`). `roster` (does the fleet host's installed roster match the
  server's) reads `agreed`/`divergent`/`unknown`; `build` (do both boxes run the same build)
  `agreed`/`skewed`/`unknown`; `projectPools` (does the fleet host's `ccd` honour project pools)
  `enforced`/`unavailable`/`unknown`. While the link is
  up, `divergent`, `skewed` and `unavailable` each raise an amber banner naming the remedy (one at a
  time, in that order); `unknown` is a real answer the PWA stays silent on. On a box with
  `CCRC_AUTH=on` this is a gated read like any other — a cookieless `curl` gets `401
  unauthenticated`; `/health` is the ungated probe, and it reports the build, not the link.
  A `backup` block (D-7858) joins once the fleet box's backup state files have been read once (the agent's
  `backup` op, once a minute): `status` is `stale`, `failed`, `warning`, `ok`, `unreadable` or
  `not-configured`, judged at the read of the route against `CCRC_BACKUP_STALE_HOURS` (default 36), with the
  last success, failure, skip and warning. The directory is `CCRC_BACKUP_STATE_DIR` in the reading process's
  environment: the fleet box's `~/.ccrc/agent.env`, or a local-mode server's `ccrc.env` (D-7859). `failed` and
  `stale` raise a banner; Settings › Automation › Backups shows the quiet line for every status, and an unset
  directory reads "Backups not configured", never an alarm.
- `POST /api/fleet/reboot` fires a Hetzner Cloud reboot of the fleet host —
  the PWA's confirm dialog names the collateral, because a reboot takes down
  everything else running on that box, not just the fleet. Guards: `409` if
  `mode !== 'remote'`,
  `501` if `CCRC_HETZNER_TOKEN`/`CCRC_FLEET_SERVER_ID` aren't set, `502` on a
  Hetzner API error, `202` on success. The `501` is said before the tap (D-8382): in remote mode the health answer
  carries `rebootConfigured` (a boolean, never the token or the id, from the one function the route asks), and while it
  is `false` the unreachable banner disables **Reboot** and names the remedy: set both keys in the server's
  `~/.ccrc/ccrc.env`, then restart the server. An older server omits the field and the button stays as it was.
- `GET /api/fleet/overrides` (D-8382) is read only, session-gated when armed, no box token: every emergency override
  the switchboard declares (`overrideSwitchNames`, `shared/switches.ts`: each registry marker or fleet-host `~/.ccrc` file
  whose writer is `hand-only`) with `set`, `clear` or `unmeasurable`, each read where it lives (a registry marker off the
  registry listing through `readSwitches`, a `~/.ccrc` file through the agent's `stat`, which admits exactly the
  switchboard's `~/.ccrc` names and nothing else there), and the server box's approvals topology (`boxes` one or two,
  whether `~/.ccrc/approvals-single-box` stands there). Settings › Automation › Overrides in force lists the overrides that
  stand, each with what it does, what its absence means and the file to remove at a terminal; Settings › Security ›
  Approvals is one line on the topology. Neither has a control: every override is placed and lifted at a terminal.

### Verifying a remote-mode deploy

After the fleet box runs `ccrc-agent` (`overlord install --role fleet`, or the fallback
`deploy.sh agent <host>`) and the server is flipped to `CCRC_FLEET=remote`:

```bash
# from the server box, where 7788 is loopback-bound:
curl -fsS http://127.0.0.1:7788/api/fleet/health
# {"mode":"remote","connected":true,"downSince":null,"roster":"agreed",…}
# with CCRC_AUTH=on a cookieless curl answers 401; there, read the console's fleet banner (it appears on connected:false)
```

Then kill/stop `ccrc-agent` on the fleet host and re-poll — `connected`
should flip to `false`, `/api/fleet` should keep returning the last snapshot
with `stale: true`, and the PWA banner should appear; restart `ccrc-agent`
to restore `connected: true`. `CCRC_FLEET=remote` is not a hypothetical
cutover — `remote` is the two-box shape this section describes, so this drill
exercises the degraded-mode path a real
agent restart or network blip already produces, not a one-time migration.

## Programs, runs and mail — the operator's view

A **program** is a long-horizon effort with a slug and a markdown ledger
(`docs/superpowers/programs/<slug>.md`, in the project's own repo, committed,
and parsed by nothing). A **run** is one wave of it in one workspace. A
**coordinator** is an ordinary fleet session running the `ccrc-coordinator`
skill, placed by `_ws_least_loaded` like any other session, acting through the
server's HTTP API (by way of `ccrc-api`, below) and never raw `ccd`. A session the
operator creates is a coordinator from its first turn: its start card tells it to
load the skill now and to read its programme's goals when it has one, and a revived
session (resume or fork) is reminded in a shorter line (D-8142, which overturns the
earlier "no eager skill load" and the silence on revival). See "Fleet
coordination" below for the skill's contract, the run lifecycle, the mail bus
and its box token, caps and pause, why `ws-reap` stays human-only, and the
honest boundary — this section covers only what that one does not: the install
lane and the skills' client, the PWA surfaces, the disaster-recovery drill, the
pre-flight before a programme's first run, cross-repo programmes, and workspace holds.

**All five skills ship to every rostered account's config dir, and `ccrc-overlord` is staged once per box (below).** The
coordinator's protocol is now a trio: its worker counterpart is the
`ccrc-worker` skill (`ccd/worker-skill/SKILL.md`, twenty-two clauses pinned by
`server/test/worker-skill.test.ts`), and its reviewer counterpart is the
`ccrc-reviewer` skill (`ccd/reviewer-skill/SKILL.md`, eleven clauses pinned by
`server/test/reviewer-skill.test.ts`), which reads a finished wave in its own
workspace and reports — it never rules. Neither carries a `references/` of
its own — both point at the coordinator's — so each must land *beside* it,
never instead of it, and never first. Skills resolve per `CLAUDE_CONFIG_DIR`,
and a session's account drifts on swap — so `ccd/install-coordinator-skill.sh`,
`ccd/install-worker-skill.sh` and `ccd/install-reviewer-skill.sh` each install into *every* config dir the roster names, in that
order — coordinator, then worker, then reviewer — the same list
`install-session-hooks.sh` uses; the fourth, `ccd/install-history-skill.sh`, installs into the same dirs and has no place in
that order (below). There is no hooks-able subset — that concept
existed only while the hooks installer and the first three skill installers
carried a hand-typed `homes=(…)` array; all five of these now `source` the generated
`~/.ccrc/accounts.sh` and `continue` past any config dir that is absent, which is what makes
"every account" the safe answer rather than a broader one. No list is trusted: `install-session-hooks.test.ts`,
`install-coordinator-skill.test.ts`, `install-worker-skill.test.ts`,
`install-reviewer-skill.test.ts` and `install-history-skill.test.ts` each RUN their installer with no
`--homes` argv against a fixture home holding a config dir per rostered
account, and assert every one of them was touched (the older source-text pin in
`wrapper-roster-fixture.test.ts` went away with the array it was reading).
Installation happens on every agent deploy AND inside the `_inst_skills` step
that `overlord install` and every `ccrc update` that installs run (a server-role
box, which hosts no sessions, skips it), idempotently, backing up anything it
replaces; doctor's `skills` check measures every home against the shipped tree,
and `overlord doctor --fix` re-runs the same installers. That lane is what makes
"place the coordinator — or a worker — like any other session" safe.
A fourth skill, `ccrc-history` (`ccd/history-skill/`, installed by `ccd/install-history-skill.sh`),
rides the same two lanes into the same homes and teaches a session the `ccrc history` recall verbs
("Session history", below). It points into no other skill's tree, so it has no place in that order,
and its MIT notice, `LICENSE.lossless-claw`, is copied into every home beside its `SKILL.md`.
A fifth, `ccrc-linear` (`ccd/linear-skill/`, installed by `ccd/install-linear-skill.sh`, #1444), rides the same lanes
into the same homes and teaches every session the `ccrc-api linear` verbs (below); like the history skill it points
into no other skill's tree, and doctor's `skills` check and `overlord doctor --fix` cover it too.
The Overlord's skill, `ccrc-overlord` (`ccd/overlord-skill/SKILL.md`, twenty-two clauses pinned by
`server/test/overlord-skill.test.ts`, with four references), goes in no home: `ccd/install-overlord-skill.sh`, its one
writer, stages it once at `~/.cc-sessions/overlord-skill` on every box `_inst_skills` serves, and deploy's agent arm,
doctor's `skills` check and `overlord doctor --fix` stage and measure that copy. It acts only under `overlord-v1`, only
the `overlord` launch profile loads it, and a subagent cannot load it (below).

**None of the four role skills (`ccrc-coordinator`, `ccrc-worker`, `ccrc-reviewer` and `ccrc-overlord`; not `ccrc-history`) is a subagent's to load, and the hook now enforces it (D-4934).** Each skill's
description says "Never use it inside a subagent": a session started by another session's Agent tool or a
workflow `agent()` call returns its report to its parent, and loading one of these makes it act as the
session instead (ack mail, take claims, send wave-done or review-done, open or dispatch runs, all under
the session's identity). Wording alone did not hold, since a subagent on a Codex lane loaded the reviewer
skill as its first action after that wording shipped. So `ccd/session-hook.sh`'s `PreToolUse` arm denies the
`Skill` call itself when its payload carries a non-empty `agent_id` and names one of the four, on every
lane; the deny is listed under "What replaced it" (R1's stdout paragraph) and pinned by
`server/test/session-hook-role-skill-deny.test.ts`, which also pins the four names against the skills'
`name:` frontmatter. Every other skill stays open to a subagent, and the main thread is never asked.

**The skills' one client is `~/.local/bin/ccrc-api`** (`ccd/ccrc-api`), a closed
client for the coordination API — and the reason a repository that denies
`Bash(curl:*)` does not cut its worker off from its mail. No argument is a URL,
host or path: the address comes from `~/.ccrc/agent.env`'s `CCRC_SERVER_URL`
(absent, it refuses `no-agent-env` or `no-server-url` rather than guess), the box
token from `~/.cc-secrets/ccrc-mail.token` (absent, `no-token`), and the route
from a fixed table (`ROUTES`, pinned closed by `ccrc-api-closed.test.ts`):
`runs list|open|dispatch|advance|close|items|items-list|signals|route`,
`mail list|send|fetch|ack|inbox`, `peers list`, `lifecycle list`,
`claims list|take|release`, `ledger list|allocate`, `landing show|entries|order`,
`asks list|answer|release`, `goals show` and `feed list` — plus `whoami`, which reads this session's `{id, uuid}` from its
tmux pane and the registry and refuses rather than name another session. The
four operator doors that carry no box token (`POST /api/coord/pause`,
`POST /api/runs/:id/abandon`, `POST /api/claims/:id/break`,
`POST /api/runs/:id/reclaim`) have no verb in it, by decision.

**`ccrc-api mail inbox` reads a session's mail in one call** (D-6780). It takes no argument: the identity is the
pane's, as `whoami` derives it. It reads `GET /api/mail/inbox` once, prints each unacked delivery addressed to this
session (oldest first, rendered and masked by the server, with no `ack:` lines), and acks each entry through
`POST /api/mail/:id/ack` only after its write succeeded, so a failed write leaves that entry and every later one
unacked. Its stdout is plain text, not JSON, it writes no `http <code>` line, and it needs `jq`. Run it bare: no pipe,
no redirect, no `head` or `tail`. When stdout is a pipe or `/dev/null` it prints everything, acks nothing and says to
run it bare on its first and last lines; a redirect to a file still acks, because it looks like the Claude Code Bash
tool's own capture, and the footer names every acked delivery for `mail fetch <delivery>`. A failed ack is that entry's
`NOT acked` line and the next entry is still acked. It exits 0 when the read answered and 3 when it got no response;
an older server's answer prints a hint to read with `mail list`, `fetch` and `ack`, which stay the fallback.

**`goals show <slug>` reads a programme's goals** (`GET /api/programmes/:slug/goals`, behind the
`goals-read-v1` server capability). The route takes either credential: a live console session or the box token, so a
coordinator reads it cookieless through `ccrc-api` and the console reads the same route with its session; with
`CCRC_AUTH` off it answers as it always did. The answer is `{ ok, goals, openItems }`. `goals` is the pin
(`specPath`, `inShort`, `inShortAt`), the modifications and `doneWhen`, the stored definition of done: a list of 1 to 12
statements of 2,000 characters or fewer, or `null` for a programme with none. `goals pin` stores it with the pin and
`goals modify` with a modification; a pin that omits it keeps the stored list. `openItems` is each open item cut to
`id`, `kind`, `title` and `neededBy`, with no reason, answer or secret. Any coordinator may read any programme's pin.
**The `linear` group** (`linear workspaces|teams|issue|comments|search|statuses|projects|labels|users|create|update|comment`,
#1444) is how every session works with Linear, in every workspace the operator has added a key for in Settings → Integrations → Linear:
the server holds the keys and calls Linear through its proxy routes, so no session signs in to Linear, holds a key or
uses a Linear MCP tool, a connector or `curl` for it. Each verb carries the pane's identity in its query, free text
travels only in a `--json` body, `<REF>` must be an identifier such as `AAA-12` before anything is sent, and every verb
but `workspaces` takes `--workspace`. The fifth installed skill, `ccrc-linear` (`ccd/linear-skill/`, installed by
`ccd/install-linear-skill.sh` into every rostered home whatever the session's role, on the same two lanes as the other
four), is its reference: the verbs, the bodies, the answers with Linear's own text fenced under `untrusted`, and every
refusal with its remedy. The coordinator, worker and reviewer skills each point at it, and every fleet session's
account deny file refuses the claude.ai Linear connector's tools.
`overlord install` and `ccrc update` place it on every role except `server`,
whose box hosts no sessions, and `deploy/deploy.sh`'s agent arm installs it
beside `ccd`, as the fallback. The token it reads is the server's to place:
minted at boot, handed to the fleet box over the agent link (or written by
the server itself on a box recorded as `CCRC_ROLE=both`), never shipped by
`deploy.sh`.

**Three surfaces.** `/runs` is the board — runs grouped by program, with their
own status words (a run is a lifecycle position, not an attention state, so it
borrows none of the bucket vocabulary and nothing on it glows). `/mail` is the
durable feed, the **Inbox** place (the bar's or the tabs' Inbox door, whose badge
counts the sessions waiting for you). The feed holds every recorded
event, not only mail — questions, finished turns, merges, run transitions, cap
changes, update moves the control plane has leased and landing-queue notices,
each with its own glyph, newest first. A record this device has not seen is
marked on its row (an interrupt record, one per Escape, never is), and opening
`/mail` marks them all seen (one watermark per
device, in `localStorage`). Every session's own outstanding mail sits above the
composer, one row above the task strip.
Records land in the feed whether or not you were watching — only the *push*
is presence-gated; a record of an agent-to-agent message is a fact about the
fleet, and it is kept either way.

**If the database is lost**, a program is reconstructible from its ledger
(committed to the project's own repo) plus the registry and `.prhistory` on
the **fleet host** — `server/test/reconstruction-drill.test.ts` is that
procedure, executed against fixtures, naming by name what it recovers and
what it cannot.

### The board's controls, and the transcript that stops lying (Build 4)

**Controls and signals on `/runs`, all reached from a phone.**

1. **Pause / resume the fleet.** The banner at the top of `/runs` reads
   `$REG/coordinator-paused` on the **fleet host** — the same file
   `dispatchRun` refuses on — and its toggle writes it through
   `POST /api/coord/pause` → `ccd coord-pause --state on|off`. Four states,
   and it is never optimistic: a tap shows `pausing…`/`resuming…` and settles
   only on the next `{type:'coord'}` frame, rendering `unconfirmed — check
   /runs` if none arrives. Before the first frame it renders **nothing** —
   an unmeasured marker must not read as "running". The cleanup row beneath it
   keeps the same discipline for `$REG/reclaim-paused`, the fleet's one cleanup
   switch (`POST /api/coord/reclaim-pause`), and lists the children reclamation
   could not clean up (**The reclaim sweep, and how to stop it**, below), the
   archived workspaces the expiry lane reports (the expiry lane, further
   below) and the coordinators the dead-coordinator lane reports (just after it).
2. **Abandon a wedged run.** Two taps, naming the run and its workspace.
   It **releases** the hold; it never archives, and there is no archive
   control anywhere on the sheet. A CHILD goes further: an abandon finishes
   it, so once no other open run names it the server reclaims it after the
   release — pinned, then removed — unless the reclaim is deferred (someone
   viewing the child, a pause, a hold, a busy tree; the feed names which); a
   review child is kept while the run it reviewed is open. The reclaim sweep
   retries a deferred reclaim on a later pass and reaches a review child once
   the run it reviewed is terminal (**A child is not a reap** and **The reclaim
   sweep, and how to stop it**, below; `wave-lifecycle.md` §6). An abandon
   asserts nothing about PR
   lineage — no fingerprint, no `.prhistory` fold, no `verifyDone` — because
   the case it exists for is a run whose claim can no longer be measured.
3. **Start a program.** Composition over existing routes, not a new spawn path.
   Name the program with a slug and a title — the sheet shows the ledger it
   expects, `docs/superpowers/programs/<slug>.md` — then pick the project; each
   project row carries a readiness badge (`✓ program-ready`, `✕ not ready`,
   `? readiness unknown`, or `· checking` before the server's first sweep), and
   under any verdict but ready it names the preconditions that do not hold —
   the worker or coordinator skill, the deviation-ledger floor, the box token,
   the coordination database. The projected account is named *before* the tap:
   the project's own measured `placement` from `GET /api/projects`, which applies
   its pool tag, or, from an older server, `useProjectedHome` (which carries the
   server's own mirror of `_ws_least_loaded`). Confirming runs
   `POST /api/sessions`, then — once the new session appears in a `/ws/fleet`
   frame — `POST /api/sessions/:id/kickoff` (`{slug, title}`; the server composes
   the sentence), which queues the kickoff as durable **mail** through the same
   idle-gated lane as a wave brief, never as keystrokes into a pane still clearing
   its cold-start prompts; a box with no coordination database answers `501`. If
   the kickoff cannot be queued the sheet says so and offers **Queue the kickoff
   again** or **Open it without a brief**; a paused fleet is named before you
   start. It never opens a run — the coordinator does that itself — and it
   refuses outright when a live main checkout of that project already exists
   (`ccd start` is idempotent, so the kickoff would be addressed to a session
   started for something else) or when the project already has an open run.
4. **Resume a program whose coordinator died.** **Resume** appears on a run
   whose coordinator this box measures dead, when the run is open or its
   program has nothing open; an unmeasured coordinator hides it, because
   offering a live program to someone else costs more than a refresh. It opens
   *The coordinator is gone* — three doors, cheapest first. **Revive** runs
   `ccd ensure` on the claimant — right whenever only the pane died; no ledger
   changes. **Re-kickoff** queues durable mail carrying the RESUME sentence
   through `POST /api/sessions/:id/kickoff` with `{slug, title, runId, wave}`;
   its text tells the coordinator the run is already open and not to open it
   again (a second open of a working wave would write a second row).
   **Reclaim** is revealed only after Revive was tried, or behind **That id
   cannot be revived**: `POST /api/runs/:id/reclaim` with `{claimedBy: <heir>}`
   rewrites `claimedBy` across every run of the program, terminal ones
   included, so the one-coordinator guard and coordinator mail that names a
   `runId` follow the living session (run-less
   `toId:'coordinator'` mail to a program with nothing open still resolves to
   no one, D-1147). It is an operator door — no box token, because that token's
   holder is the session that died; session-gated when `CCRC_AUTH` is armed — its
   recorded attribution is always the literal `operator`, and its guard is a
   re-measurement, never a credential: `409 claimant-alive` (with `by` and how it
   was measured) while the old claimant reads alive, `409 no-claimant`,
   `502 registry-unmeasurable` when the registry cannot be read (doubt never
   proceeds), `404 unknown-session` for an heir this box has no row for, and
   `409 heir-is-a-worker` (below).
5. **The caps dial.** Beside the pause banner, `CapsControl` reads
   `GET /api/coord/caps` and shows the concurrency cap beside its current use,
   the running workers. The cap is automatic: the server derives it from the
   fleet host's memory and cores, and the control says so (`Automatic: 16 (from
   64 GB and 16 cores)`), so nobody has to set a number. When the host has not
   been measured it says why, and which number is used meanwhile. The number
   box is your override: a save (`POST /api/coord/caps`) sends the number you
   typed (while the cap is automatic, the number on screen included), afterwards
   the dial shows what the server answered, not what you typed, and
   `use automatic` clears the override. There is no daily dial: the daily
   dispatch brake is retired (operator ruling 2026-10-26).
6. **What a run warns about.** Under an open run's row, one line names trouble
   the server measured: mail to the run that gave up retrying (`N parked`), a
   delivery replayed many times (`replayed N×`), a dispatch that queued no brief
   (`no brief`), done-claims the re-measurement refused (`N rejected`), and an
   open run whose coordinator never acked its kickoff and never dispatched
   (`never briefed`). A review run wears `reviews #<run>`, and finished runs sit
   in their own **Finished** group, read from `GET /api/runs?closed=1`.

**Rollout order is forced, and it is Build 7's:** ccd verb + agent whitelist +
coordinator skill (fleet host) **first**, then the server and the PWA it serves.
A PWA that ships before the verb renders a pause toggle that answers `501` for
every tap. This is the standing "AGENT-FIRST" rule for anything touching `ccd/`,
and `ccrc rollout`'s default order (fleet box first; `--server-first` inverts
it).

**A coordinator may name the child it dispatches.** The dispatch body's optional
`slug` rides to `ws-add` as its `[slug]` positional, so the worktree, the `ws/<slug>`
branch and the session id `<project>-<slug>` carry that name from birth — the only
moment a name can be given: the path and the id never move, and the branch-only
`ws-rename` refuses a held workspace. It is checked at
the route against ccd's own slug grammar (`WORKSPACE_SLUG_RE`, held equal to
`_ws_slug_valid` by `workspace-slug-grammar.test.ts`), refused on a run that resumes
its bound session, and a named spawn binds only `<project>-<slug>`, never a stranger.

**The work-item tally is the coordinator's write, and it is made after the
server re-measured.** Items are declared once, at dispatch, on the dispatch
body — the ledger is fixed there and `total` never grows. They are settled
through `POST /api/runs/:id/items`, which the coordinator calls only **after**
`verifyDone` has re-measured the workspace branch and answered ok: done-authority
is a fingerprint, not a claim, and the mail bus never routes on subject text.
A wave whose brief declared no items reads `—`, not `0/0` — an em dash is the
honest rendering of "nothing was declared", and it is not a defect.

**In the transcript.** Agent-to-agent mail now renders as a **mail card**
attributed to its sender (`coordinator → this worker`, kind, subject, run and
wave, artifact paths as paths). What was missing was never the message — it was
always in the JSONL — but the attribution. The card is derived from whichever of
the two lanes put it there: **today** the sweep types only a one-line nudge and
the worker fetches the body with `GET /api/mail/:id`, so the envelope arrives as
that call's `tool_result`; **before `43b2737`** the sweep typed the whole
envelope into the input box, where it landed as a `user` turn and read as if the
operator had typed it. Both render, so older transcripts keep working. A result
the server truncated never becomes a card — a fragment cannot back the claim a
card makes. And the card is a *rendering, never an authorization*: the transcript
is a rank-3 source, so a session can put a fake envelope in front of itself;
authoritative mail rows come from the database. The card offers **no ack and no
reply**:
ack is box-token gated and is the agent's own act. A question the agent is
**blocked on right now** reads as live and carries one control, `Answer`, which
only raises the answer sheet that already exists — it never sends. A question
the session moved past, or died holding, reads *unanswered* rather than
*waiting for you*. And a tool result the server truncated says so, in bytes; a
server too old to report says nothing, which is never the same as saying the
output was complete.

### Before a programme's first run

The pre-flight before any program's first run:

1. The token is on both boxes: `ls -l ~/.cc-secrets/ccrc-mail.token` on the
   fleet host and `~/.ccrc/mail.token` on the server, each `-rw-------`. Do not
   `cat` either one.
2. `ls ~/.claude*/skills/ccrc-{coordinator,worker,reviewer,history,linear}/SKILL.md` lists FIVE
   paths per rostered account config dir. All five skills are placed in every
   home, by both lanes (`deploy.sh agent <host>`, and the `_inst_skills` step
   `overlord install` and an installing `ccrc update` run), for the same reason: a
   session is placed with no pinned account, so a swap must never land a
   coordinator, a worker or a reviewer on a home without its protocol. Doctor's
   `skills` check measures every home against the shipped tree, and
   `overlord doctor --fix` cures one that drifted. Check `~/.local/bin/ccrc-api`, the
   client every skill calls (above), separately: no doctor check reads it.
   `overlord install` and `ccrc update` place it on every role except `server`, and
   `deploy.sh agent` places it too.
3. `~/.cc-sessions/coordinator-paused` does **not** exist, on the **fleet
   host** — a dispatch reads it there and refuses `409 {refused:'paused'}`.
   The `/runs` banner reads the same fleet-host file; checking the server box's
   own `~/.cc-sessions` is a silent no-op.
4. The ledger exists and is committed: copy `docs/superpowers/programs/TEMPLATE.md`
   to `docs/superpowers/programs/<slug>.md`, fill the header and wave 1, commit.
5. Open the run, then dispatch. Watch `/runs`; read `/mail`.

The first program run through the coordinator was Build 4, the transcript surface
(its ledger is `docs/superpowers/programs/build4.md`).

### Cross-repo programmes: one home, waves anywhere

A programme is **initiated in one project and stays there**: its current spec,
its plan, its ledger (`docs/superpowers/programs/<slug>.md`) and its coordinator
session all live in that one repo. For cross-repo programmes, the current build
spec is `docs/superpowers/specs/2026-09-08-crossrepo-programmes-design.md`; it
points back to `docs/superpowers/specs/2026-08-11-crossrepo-programmes-design.md`,
whose historical operator rulings stand. That repo is the programme's **home
project**, and it is *declared*, never inferred — the canonical `POST /api/runs`
body takes `homeProject` on every wave and stores it on the programme row at first
insert. It is not guessed from wave 1's project and not derived from the registry
or from whoever claims the run: a fact a programme carries for its whole life
must not depend on a live read that can degrade.

**A wave, though, may run anywhere.** `runs.project` has always been per-row, so
a wave dispatches its run into whatever repo the work is in — that repo's
checkout, that repo's PRs, that repo's git for every re-measurement. A wave whose
`project` differs from its programme's `homeProject` is a **crossing**.

**Two refusals guard the seam, and they are two on purpose.**

- `project-mismatch` — **409**, body
  `{"ok":false,"refused":"project-mismatch","by":"<the project that session belongs to>"}`.
  It fires at two sites: at `POST /api/runs`, when the body reuses a `sessionId`
  whose earlier runs belong to a different project — checked *before* the row is
  opened, so a refusal leaves no `planned` orphan; and at
  `POST /api/runs/:id/dispatch`, when the resume arm finds a registry record
  whose project is not the run's — checked before the hold, the `/clear` and the
  transition, so a mismatch costs nothing. A session no run has ever named
  refuses nothing: absence permits.
- `home-mismatch` — **409**, body
  `{"ok":false,"refused":"home-mismatch","by":"<the stored home>"}`, when a later
  open of the same programme names a different `homeProject`. A stored home that
  is still null is *backfilled* from the body instead — first writer wins.

Two codes rather than one because the caller does different things with them:
the first says "you reused the wrong workspace", the second says "you are
opening someone else's programme".

**The plan adds its own refusals at the same door** (design 2026-11-10 §4.4): a
work run attaches to one ticket of its programme's plan, in the epic that lists
its wave. `wave-epic-mismatch` — **409**, no `by` — answers a wave no live epic
lists, or a named `ticket` that sits in another epic; `plan-missing`,
`plan-closed`, `ticket-unavailable` and `reserved-programme` are its siblings,
each a bare **409**. Like the two above, all five are decided before the row is
opened. A programme that existed before the plan model opens as it always did.

**A third refusal guards the tree's depth.** `claimant-is-a-worker` — **409**,
`{"ok":false,"refused":"claimant-is-a-worker","by":"<that worker's coordinator>"}`
— fires at `POST /api/runs` when `claimedBy` is itself the worker of an open
run, and `heir-is-a-worker` fires the same way at `POST /api/runs/:id/reclaim`
for a successor. A session that is another coordinator's worker on any open run
may not open or inherit a programme: the board brackets ONE level, and a real
chain would render its middle session detached from the coordinator above it.
EVERY open run naming that session is read, not just the newest one — a session
can be the worker of several at once, because the coordinator protocol opens
wave N+1 before closing wave N. Three admissions, not two. A finished worker is
not a worker; a self-claimed run is admitted (the plan's ruling D-3012; spec
2026-09-16 §12 for the door itself); and at the RECLAIM door only, an heir every
one of whose open runs is claimed by the claimant being replaced may inherit —
the programme's own live worker is the likeliest successor to a dead coordinator,
and the run it takes over is self-claimed, which the board never brackets, so the
one level stays honest. An heir a THIRD coordinator's open run still binds is
refused however new the dying coordinator's own binding is, and a claimant that
measures alive is still refused ahead of any of this. A session so refused is
released by closing or abandoning the run that binds it (`POST
/api/runs/:id/abandon` is one of the ungated operator doors).

**The open response says where the ledger really is.** Beside the relative
`ledgerPath` it has always returned, `POST /api/runs` answers `ledgerRepo` (the
home project) and `ledgerAbsPath` (that project's checkout plus
`docs/superpowers/programs/<slug>.md`). Both are `null` while the stored home is
null. `ledgerAbsPath` names only the programme ledger; it is neither the home
repository root nor a plan path.

**Foreign-repo waves read named Git objects, never mutable files.** Every foreign-plan wave's
brief carries `homeRepoRoot` (the absolute home-repository root), `planRepoPath` (the
tracked repository-relative plan path with no leading slash), and `planSha` (the
full 40-hex plan commit SHA), then the worker reads exactly
`git -C "$homeRepoRoot" show "$planSha:$planRepoPath"`. Only a consumer that
depends on a producer interface also carries `producerRepoRoot` (the absolute producer-
repository root), `producerSourceRepoPath` (the producer repository-relative source-file
path), `producerSha` (the exact full 40-hex merged producer SHA), and the contract excerpt
inlined verbatim. The worker then reads exactly
`git -C "$producerRepoRoot" show "$producerSha:$producerSourceRepoPath"`. A foreign-plan
wave with no producer-interface dependency carries no producer tuple and no invented
excerpt. If a required immutable blob cannot be resolved, report and stop: no `HEAD`
substitution, direct mutable-checkout read, fetch, checkout, or repository mutation. When
present, the inline contract excerpt is the dispatched interface-shape authority and the
producer blob proves its provenance; the plan blob at `planSha` is always the requirements
authority for wave scope. The current checkout's plan and source files are not authoritative
for that dispatched wave. When that dependency exists, before dispatch the coordinator
separately and independently proves the producer interface PR merged at that same
`producerSha`; a closed run in `done` proves fingerprint and close, not merge. The worker
commits only on its own workspace branch in its own repository. Paths, not payloads; the
8 KiB body cap stands.

**Mail finds a role, not a session.** `toId: 'worker'` joins `toId: 'coordinator'`
as a recipient, resolved at send time — `worker` to that run's own session. A
`worker` mail **must** carry its `runId`, because a worker is per run and there
is nothing to fall back to; one that resolves to no session is refused
`unknown-recipient`, naming the run. Carry the `runId` on coordinator mail too:
the runId-less form resolves only while exactly one programme is active, and
fails shut the moment a second is. Raw session-id addressing stays for ad-hoc
mail. When a run's session is replaced, the replacement inherits every
outstanding role-addressed (`toId:'worker'`) delivery on that run — queued
*and* delivered-but-unacked — as a **new** delivery row, freshly rendered, and
the predecessor's row is parked — an envelope that names the corpse may
not be replayed.

**Finding a programme's traffic.** `GET /api/mail?program=<slug>` answers the
**outstanding** mail on that programme's runs — queued, delivered-but-unacked,
and any `rejected` delivery this build gave up retrying, unless it was a
deliberate cancel or its run is already `done`/`failed`; add `&all=1` —
exactly `GET /api/mail?program=<slug>&all=1` — for full mail history. `to` and `program`
are mutually exclusive — exactly one, never both and never neither; a request
naming both is refused `400 bad-request`, because a mailbox and a programme
thread are two different questions. `GET /api/feed?program=<slug>` is always the
full feed archive and has no outstanding/history split. An event with no run
behind it is **programless** and appears only unfiltered. `/mail` groups the
feed by programme, with a filter chip; programless rows sit under their own
header.

**The board says which repo.** Every row on `/runs` carries a project badge
(`run-project`), and a row whose project differs from its programme's home gains
a crossing marker — a glyph *and* the word, because nothing on the board is read
out by colour alone, and while a programme's `homeProject` is null the marker
never shows. On the fleet board a coordinated workspace renders on its COORDINATOR's card,
bracketed under it, whatever repo it works in (spec 2026-09-16, restoring the
Aug-11 rule the Sep-08 spec had silently reversed): the placement is a server
decision (`FleetSession.boardProject`, keyed on the newest run naming the
session and walked to the root coordinator, held while the workspace is
held), and the run follows the row so the bracket, the orphan marker and the
held cell's `/runs` door all stay on the card the row is on. A row whose repo
differs from its card's carries the repo slug inside its name; the session
view shows the slug whenever it is known. The project's own card stays on the
board with nothing on it and says `N workspaces under <project>` — text, never
a link. When a coordinator is NOT on the card (archived, or on another
card the placement could not reach), the row stays flat with the marker
`<program> wave n/N`, `· home <project>` appended only when the measured home
differs, and the marker says when the coordinator is measured gone. The home
project's card gains an `abroad` line, one sentence per wave working
elsewhere ("`<program>` wave 2/3 in `<other project>`"), minus any wave whose
worker already renders on that card.

**Released workspaces** (workspace lifecycle spec §5.1). When a programme is done with a workspace — its newest
run closed, no open run naming it as worker or as coordinator, no hold, not archived — the server says so on the
row (`FleetSession.releasedFrom`: the run, the programme and its title, the coordinator, the close time, and
whether it is a child), and its card folds it into `Released (N)`, collapsed, directly above `Archived (N)`.
Inside, rows sit under their programme, newest close first. A released row that needs you — waiting, working or
stranded — stays at the top level until it no longer does. **Archive all (N)** confirms once, then sends a plain
archive (never `force`) for each folded row that is not a child, one at a time, re-reading each row from the
newest frame before its turn, and reports archived, skipped and refused in one toast, each refusal with the
server's reason; a toast that carries a refusal stays up until dismissed. Children are skipped. A `coord.db`
read that fails folds nothing that tick. The bucket chips above the cards still count released rows under
`Idle`, `Done` and `Dead`: folded, not removed. Placement is unchanged: a released row renders on its own
project's card, since board placement lasts while the workspace is held.

**One Archive** (workspace lifecycle spec §5.2). Stop and archive are one feature. Every session's menu and its
actions sheet offer **Archive**, and a session already put away offers **Restore** in its place. The confirm reads by
case: an idle workspace goes offline and folds into Archived; a busy session asks first, because the turn in progress
is lost; a main checkout is stopped and folds into Archived, and is never deleted; a coordinator with open runs lists
them and asks what happens to them (D-8199): **Release runs** (they stay open and unclaimed, the programme goes on, and
the next coordinator to open a run of it takes it), **Hand over** to a live coordinator of its project picked in the
sheet, or **End programme** (every run abandoned). One tap picks, a second confirms, and nothing is ended unless the
operator picks End programme. A programme has its own paused state, set by its pause door
(`POST /api/programmes/:slug/state`, "Programmes" above), and the coordinator pause switch stops every dispatch.
`POST /api/sessions/:id/archive` runs every check it can make before anything it cannot undo: a turn in progress
(`409 session-busy` unless `{interrupt:true}`; a main checkout's, whose stop refuses nothing, is read fail-closed —
tmux unreachable or no readable live file is `409 status-unknown`, whatever the consents — and read again at the stop;
a workspace's too when the programme is to end or `{interrupt:true}` is sent, before that end or stop), a worktree it
can prove gone, a run naming the workspace as its worker (`409 run-open` unless `{force:true}`), a run it coordinates
(`409 coordinator-has-open-runs`, naming them, unless `{programme:'end'}` or a claims choice, `{runs:'release'}` or
`{runs:'handover', heir}`), a store it cannot read (refused, fail-shut), and a run the abandon cannot move (one already
`closing`: `409 programme-partly-ended`, nothing ended). A claims choice moves the claims instead of ending anything,
after every check and before the stop and the archive: a release leaves every claimed row of the programme unclaimed
and journals `release:<from>` on each; a hand-over goes through the reclaim writer (`reclaim:<from> -> <heir>`) once
the heir is proved live and is not the session itself. A move that is refused answers `409 claims-not-moved`
(`moved`, `notMoved`, `refusal`), with nothing stopped or archived, and every answer after a move, refusals and the
`502` included, carries `moved: {to, runs}`, which the sheet says first, as it says `ended`.
Then it ends the programme through the abandon door's own decision, stops (a main checkout, or with `interrupt`) and
archives (a workspace). An abandon that still refuses at the act stops the door there, naming what it ended, with
nothing stopped or archived. What only `ccd` can measure — its status read, the archive manifest and, in remote mode,
the worktree itself — refuses inside `ws-archive`, before it touches anything, so such a refusal can follow a
programme the door already ended; the answer then names those runs (`ended`). A stop followed by a refused archive
answers `200 {archived:false, stopped:true, refusal}`, and the row stays visible with Archive offered again. After a
refusal the phone cannot fix (the worktree is gone, the status unreadable, the manifest unbuildable, the coordination
store unreadable, a programme only partly ended, a box whose ccd has no `ws-archive`) the actions sheet offers **Stop
only**, disabled while tmux cannot be reached. Restore, in the actions sheet and the session header's menu, is
`ws-restore` for a workspace (a merged-and-archived one included) and `ensure` for a main checkout, so a substrate
fault disables a main checkout's. `Archived (N)` holds archived workspaces and stopped main checkouts
(`inArchivedFold`), newest first; the Dead chip still counts a stopped main checkout, and the footer's archive list is
still workspaces only. `ccd stop` is unchanged. `POST /api/sessions/:id/stop` asks the same question (D-8199): a
session that claims open runs and sent no choice is refused `409 coordinator-has-open-runs` naming them, and the sheet
asks Release or Hand over (never End programme) and repeats the stop with the choice; `claims-not-moved` returns it to
the question with the reason, and a stop that fails otherwise stays on the sheet in the server's words. `{restart:true}`,
the stop half of a restart (the session id is kept), asks nothing and moves nothing, and the swap route never asks. A
coordination store the stop cannot read never blocks it: the stop is the escape hatch, so it goes through, moving
nothing, and answers `{ok:true, claimsUnreadable}`. The refusal codes are
`ARCHIVE_REFUSALS`, declared once in `shared/api.ts`. On the server box,
`python3 deploy/measure-workspace-lifecycle.py [--db PATH] [--cache PATH] [--days N]` measures the Released and
Archived rules from `coord.db` and `state-cache.json`, read-only: the rows it finds released (computed independently
of the server, and set against what the wire marked), archived workspaces older than seven days, returns from
archive, and archive acts per day.

**Archived workspaces are cleaned up after seven days** (workspace lifecycle spec §5.3). An archived workspace that no
open run names, as worker or as coordinator, that no open review still needs, that carries no child marker and no hold,
is cleaned up by the server seven days after its archive once the operator has armed the lane with
`$REG/expire-lane-live`; until then the lane only records what it would expire. The cleanup is
`ccd ws-audit --session <id> --expire`, then `ccd ws-expire` with that audit's token, which pins everything git knows
under `refs/ccrc/attic/<id>/` (`ovd ws-attic --session <id>` lists it), keeps the transcripts, records every dropped
ignored or secret-shaped file and every clip, and removes the unit, pane, worktree, branch, clips and registry row. The
seven days are ccd's own `WS_EXPIRE_AFTER_S`: the audit's document carries `expiresAt`, and the server never types the
threshold. Restore, start, ensure, swap and Revive all bring an archived workspace back before then, and a workspace
archived again starts a new week. **The lane ships shadowed**: until the operator touches `$REG/expire-lane-live` on the
fleet box by hand (nothing in this tree writes it), each due workspace is audited and recorded — a feed row and an
entry in the cleanup row on `/runs` saying it would expire, with what would be dropped — and `ws-expire` is never
composed. Armed, at most one expiry runs per sweep pass, fleet-wide. `$REG/reclaim-paused` is the fleet’s one cleanup switch: raised (the cleanup row's toggle on
`/runs`, or `ovd reclaim-pause --state on`), it stops child reclamation and this lane alike, shadow included. A
workspace someone is viewing is left alone for as long as they are; one a process is working in (a forgotten dev
server, a tmux or fsmonitor daemon) is refused `in-use` each time it is asked and, after a few, listed with the
process's id, command and path. The lane never kills: find out what the process is first — the fleet's own tmux server is
also a `tmux: server`. A workspace held past its seven days is listed, never touched. A cleanup that completed but kept
the workspace's clips or temp root (ccd's removal refused it, could not measure it, or a process still used it) is
listed, saying what was kept and why, until the server restarts; a fleet box whose ccd predates that report says so in
the feed row only. A cleanup the box keeps failing in a way it says it can resume is listed after an hour (a box answer at
once) and retried, backing off; after a day it becomes a standing entry, with the first failure, the attempts and the last
error, asked again four hours after each failed attempt (sooner after an answer that ends no attempt), never stopping. The
entry stays through a hold, a shadow audit or any other answer that ends no attempt, until an attempt completes, finds that
none had begun or stops for good, or the workspace is archived again (a server restart drops it too). One that met
`containment-refuted` is listed at once on that cadence, and ccd's stopping before an attempt began does not end it (an
attempt completing, a verdict stopping it, or a fresh archive does, and a server restart drops it, as it drops every
entry); one ccd stopped before it began is audited afresh, and listed after an hour if that recurs; a box with no `flock` gets no cleanup at all until the server restarts. The spec's §12 lists what to know before arming this lane or the next.

**A coordinator that crashed is ended after an hour** (workspace lifecycle spec §5.4). A coordinator whose pane is
gone with nothing bringing it back (`orphan`, `never-started`), or whose registry row is gone, with no deliberate act
journaled since its last successful spawn — a stop, an archive, a reap, a destroy, a purge, a forget, a reclaim, an
expiry, or an unsupervise somebody declared — and that has stayed so for an hour on two passes in a row, has its open
runs closed `failed` by the server once the operator has armed the lane with `$REG/dead-coordinator-lane-live`; until
then the lane only records what it would end. The hour counts from the first pass that measured the crash, kept in
`coord.db` across a clean restart (after an unclean exit every crashed claimant's hour starts afresh: D-4916) and
raised, never lowered, by a later supervisor heartbeat. A lane gap of more than ten minutes (a restart, a pause, a stale
mirror) starts the hour afresh, and trips the breaker when two or more coordinators were crashed, since each re-anchors
on the same pass. A stopped coordinator is never
ended, nor one a supervisor is bringing back, nor one the server cannot measure. A coordinator whose journal the
server cannot trust to hold every deliberate act — the lifecycle mirror `unavailable` (the fleet's ccd does not journal), a gap it recorded since the
coordinator's last start, a journal line ccd could not write — is listed and never acted on, and so are one with no
registry row and no journal history, one that never started, and one whose journal holds a failed spawn and no successful one; while the mirror has not swept since a restart, or has
gone stale, a pass decides nothing at all. The act runs on the coordination serialiser: it re-measures the coordinator
immediately before each run's fleet act and again before its commit, and commits only while the run still names it, so
a successor is never failed and a coordinator revived meanwhile keeps its programme — all but a revive that lands
inside that last round trip.
Each closed run's event says the sweep did it (`causedBy: sweep`), #166 reclaims each marked worker whose run closed
(a worker mid-turn loses its turn; its work is pinned in the attic), an unmarked worker is released, and one feed row
per programme says so. **The lane ships shadowed**: until the operator touches `$REG/dead-coordinator-lane-live` by
hand in the registry the server reads (the fleet box's, through the agent, when the server runs `CCRC_FLEET=remote`;
nothing in this tree writes it), a due coordinator is recorded — a feed row and an entry in the cleanup row on `/runs`
naming the programmes it would end — and no run is closed. Two or more coordinators first seen crashed within ten
minutes of each other trip a circuit breaker: the lane ends nothing at all, lists them once, and resumes when fewer
than two remain — revive them, reclaim their programmes or abandon their runs. A coordinator it holds stays held
through a pass that cannot measure it, and a pass on which tmux does not answer trips it too. Armed, at most one
coordinator is ended per pass; in shadow every due one is recorded. `$REG/reclaim-paused` stops this lane too, shadow
included. It never pushes: the stall watch's pushes about a dead coordinator's stalled workers — one per worker, each
naming the coordinator — are the notifications, and this lane's rows (each with the instant the coordinator was first
seen dead, and one when the breaker trips) are records of the same incident. A mirror that goes stale between the pass
and the act stops the act and keeps the hour, and every act that fails writes a feed row, whatever it had done. A mirror
gone stale, or a gap recorded, while the act measures the coordinator stops it too: the act reads both again after it.

**A dispatch that never came back is abandoned by the server** (D-7319, the operator's ruling of 2026-10-29). The fleet
card draws "spawn never completed" for a `planned` run whose dispatch stamp is older than `SPAWN_STALL_MS` and that
bound no session. The same lane pass, before any of the crash's own gates, abandons such a run once it is proven dead:
the stamp is at least `CCRC_DISPATCH_ABANDON_MS` old (default 15 minutes; a value under `SPAWN_STALL_MS` is refused for
the default, so the `ws-add` started at that stamp has returned or been killed), no registry row's `.child` marker names
the run, no row of its project has an unreadable marker or the shape a cut-short `ws-add` leaves (a workspace with no
marker, no hold and no spawn), the box marks its workspaces (no `child-omitted:` on the run), the registry was read
whole, the run is still claimed, and `$REG/reclaim-paused` is clear. The act is the operator's own abandon arm, reached
through the coordination serialiser like the dead-coordinator lane's (`causedBy: sweep`): it re-reads all of that
immediately before its commit, inside the serialiser every dispatch holds, so a retry that restamped the run, a child
that appeared or a switch turned off meanwhile stops it. After the commit the run's events carry
`dispatch-abandoned:never-came-back` and the coordinator is mailed `dispatch-abandoned` so it can dispatch again. A
`ws-add` that somehow finished later leaves a child of a closed run: the run stays `failed`, and child reclamation takes
that workspace under its usual rule. **Settings › Automation › Dispatches that never came back** turns it off (stored in
`coord.db`, seeded On; `/api/coord/dispatch-abandon`); only an exact stored On arms it.

**What a crossing costs.** Caps stay global: one row, whole box, no per-project
and no per-programme cap. Running-worker concurrency counts dispatched runs in
an ACTIVE state — `dispatched`, `working`, `unknown` — and not merely
non-terminal ones, so a run parked IDLE at `awaiting-review`, `merging` or
`closing` gives its slot back without closing; it does not count held
workspaces. A terminal producer whose
workspace remains retained uses no running-worker slot, and a planned,
undispatched consumer uses no running-worker slot. There is no daily dispatch
count: each producer or consumer dispatch costs its running-worker slot and
nothing more (the daily brake is retired, operator ruling 2026-10-26). A
`cap-concurrency` refusal remains authoritative when that measured counter is
exhausted; it is not inferred from the number of live workspaces.
`$REG/coordinator-paused` is global but narrow: it refuses every dispatch on
that box and stops nothing else — mail keeps flowing, and `$REG/mail-disabled`
is the mail switch. The hold reason still names programme, wave and run id and
never a project, because the run row is what carries the project.

### Workspace holds & programs

A **hold** is a program's declared claim on a workspace — `ccd ws-hold
--session <id> --reason <text>` writes `$REG/<id>.hold`, and `ccd ws-release
--session <id>` removes it. No timeout, no expiry, ever: the claim lasts as
long as the reason is true, and the reason string *is* the whole display —
verbatim on the fleet chip, the actions sheet, and the held-merged push,
parsed nowhere. Workspace-only (a main checkout has nothing to protect) and an
archived workspace refuses (restore first). An empty *or whitespace-only*
reason refuses in all three layers — the composer and `ccd ws-hold` share one
sentence (`empty reason — say which program holds this`), while the route
answers a bare 400 `bad-request`, which is what a non-PWA client sees.

A hold has more consumers than any one paragraph used to admit. **In ccd**,
`ws-rm`, `ws-reap` and `forget` refuse; `ws-rename` refuses too
(`{"refused":"held"}` — a rename mid-wave would leave the ledger, the brief and
the fleet screen disagreeing about which worker is which); `ws-reclaim` defers a
held child; the supervisor's affinity arm (returning home, or leaving at the rate
ceiling) leaves a held session where it is, though a limit still evacuates it;
and `ws-release` removes it. Then there is the merged sweep, which reads the hold
to pick which notice it pushes; the reclaim sweep, which skips a held child and
runs `ws-release` only on a hold whose text is exactly what one of that child's own
finished runs wrote, once that run's programme has no open run and the child is
otherwise eligible; and every place the PWA renders the reason.
Every ccd reader tests `-e`, so an *unreadable* hold counts as held.

**The affinity arm also waits for background work.** A session idle at its prompt can still have
subagents or shells running in the background, and the restart a move makes kills them, so
`_swap_idle_gate` (the tick's decision and `cmd_swap`'s re-run at the act, one gate) declines while the
session's turn marker (`$REG/<id>.turn.json`) reads `done` with `bg` above 0 (`-1`, a Stop that listed
nothing or a `/clear`, counts as unknown and waits too) and its last Stop is under `SWAP_BG_HOLD_MAX`
(7200 s) old; past it, today's behaviour returns, so a count that never clears cannot keep a session off
its home account for ever. A marker for another conversation's id, a `working` or `failed` marker, and no
marker at all (an older hook) do not wait; a marker that is present and cannot be read, or is not the
hook's line, waits the same bounded time counted from the file's mtime. `swap.log` says it once per
episode, `swap-defer <id>: background work (bg=N kinds=…)`, and once more as `swap-defer-end` if the
bound ran out. A limit, spend banner or lost sign-in is not an affinity move and still evacuates at once,
and a manual swap is never held.

`sweepMerged`, the lane that watches for a merged PR, ANNOUNCES and never acts:
nothing in this server archives a workspace unasked. The hold therefore no
longer gates a destruction — it picks the SENTENCE. A workspace that is
*merged **and unheld*** — `held === null` is the conjunct — gets the plain
`PR #N merged; nothing archived.`, while one idle between two waves of the
same program reads as claimed, not finished, and gets `PR #N merged —
<reason>; nothing archived.` instead. One push per (workspace, PR) — the
number is in the latch key, because a workspace survives its own merge now and
can land a second PR. The hold is taken
from the snapshot the sweep opened with, not re-read at the push: the fresh
registry read this used to take was there because the decision was destructive,
and the cost of a stale one is a notice that does not name a hold placed thirty
seconds ago — which the next PR's notice gets right. **An absent hold is still
not the whole question**: since Build 8 the sweep also asks the server's
`coord.db` whether an OPEN RUN still names the session, and names that run as
the reason when one does, so release-then-crash (hold gone, run still open) does
not read as finished — the sweep asks the authoritative question, not a file
that cannot answer it. The reason string is still display-only and parsed back
nowhere; it merely gained a `run:<id>` so a human reading `~/.cc-sessions` can
tell whose claim it is.

Destroying a workspace a program declared mid-flight takes two deliberate acts,
never one — `ws-rm` dies with `held: <reason> — release first`, `ws-reap`
answers `{"refused":"held"}`, and the cleanup sheet renders that as "A program
has this workspace held — it is mid-flight, so nothing was removed." Release
first, then clean up.

**Cleaning up is the second act, and it re-proves everything.** An archived
workspace offers **Clean up workspace…** in its actions sheet, and **Clean up…**
on the PR sheet once its PR has merged. The sheet first runs
`GET /api/sessions/:id/workspace/audit` (`ccd ws-audit`) and shows what removal
would destroy — uncommitted files, git-ignored files with secret-looking ones
named, stashes, pasted images, nested checkouts, the worktree's size, and the
proof that the merged PR's work is in the base branch; a figure nobody measured
reads *not scanned* or *unknown*, never `0`. The audit returns a token for that
exact state, and confirming sends it back as `expect` to
`POST /api/sessions/:id/workspace/reap`: `ccd ws-reap` re-proves the whole state
against it at the moment of deletion, so a stale sheet, a second tab or a
replayed request is refused `state-changed` rather than deleting anything. Among
other refusals it refuses a workspace that is unarchived, held, busy, dirty,
carrying stashes or unpushed commits, or whose PR has not provably merged — and
no refusal has an override: no flag, no **Remove anyway**. Move the files, or use
a terminal.

Unchanged: the bucket ladder and `ws-archive` itself. **Manual archive still
works, and still means yes** — a merged-but-held workspace can be archived by
hand from the PR sheet, which is why that sheet names the hold instead of
promising a sweep that will never come. What changed is that the route now
answers `409 run-open`, naming the runs, when a run still claims the workspace;
the sheet renders that and offers **Archive anyway**, which sends `force`. The
operator's own hands stay able to do it; they just have to mean it. See
[`docs/superpowers/programs/TEMPLATE.md`](../superpowers/programs/TEMPLATE.md)
for the wave-handoff ledger a program keeps beside its hold.

## Fleet coordination

Build 7 turns a program into a live, server-observed thing: `~/.ccrc/coord.db`
holds programs, runs, work items, mail and coordinator state (SQLite, opened
with `node:sqlite`'s `DatabaseSync`, WAL mode, `user_version` migrations that
refuse to start rather than open empty — a bad migration errors loudly
instead of silently starting a program's history over). ccd's flat files —
the registry, the hold, `.prhistory` — stay the fleet's own ground truth; the
database is a server-side re-measurement of what they already say, never a
replacement for them, and a lost `coord.db` reconstructs from them.

**The skill's contract.** A coordinator is an ordinary fleet session running
the `ccrc-coordinator` skill (`ccd/coordinator-skill/SKILL.md`), and its twenty-five
clauses are pinned verbatim by `server/test/coordinator-skill.test.ts` — a
softened clause is a red suite, not a silent drift. **A worker is the same
shape:** the `ccrc-worker` skill (`ccd/worker-skill/SKILL.md`), twenty-two clauses,
pinned the same way by `server/test/worker-skill.test.ts`, and it is what a
dispatched session is told to run by the kickoff sentence dispatch composes
onto every brief mail. That is why a wave brief is short: the standing
protocol loads mechanically, so the brief carries the wave's own specifics —
plan path, task range, interfaces earlier waves settled, deviations already
ledgered. The one protocol sentence a brief still repeats is the
branch-discipline line ("commit on this workspace's own branch"), said twice
on purpose, because a skill reaches a config dir only once its installer has
run against that home. One of the coordinator's clauses is
that **`ws-reap` stays human-only, by convention plus a speed bump, named as
exactly that**: the skill's contract excludes the verb outright (the same
test asserts it is named only inside the clause that forbids it), the
coordinator holds every non-child workspace it owns so a reap needs a
deliberate release first, and reap consent stays the PWA's own ceremony
either way.
Nothing server-side makes reap mechanically impossible for a process with a
shell — see "The honest boundary" below for what a contract does and does not
buy. **A child is not a reap.** Since child reclamation (spec
`docs/superpowers/specs/2026-09-22-child-workspace-reclamation-design.md`) the
server itself removes one kind of workspace: a CHILD — one dispatch minted for
a run, marked `$REG/<id>.child` — once the coordinator has finished with it,
through `ccd ws-reclaim`. That is not `ws-reap` delegated. It is a separate
verb that refuses anything but a child whose marker names the run the server
holds as having minted it, pins every uncommitted change, commit and stash —
except a secret-shaped file, which is never committed and is deleted with the
tree — before it deletes anything, and re-proves its token on the box inside
the reap lock; the server composes it and no session runs it. The
coordinator's clause 3 still excludes every reap, and a coordinator's own
workspace is still cleaned up by a human — or, when it carries no child marker, by the server seven days after it is
archived, once the operator has armed the expiry lane with `$REG/expire-lane-live` (until then the lane only records
what it would expire). Before anything is deleted the
server re-reads the marker and asks that no open run still names the workspace,
that its session has never coordinated a run, that `$REG/reclaim-paused` is not
raised and that nobody is viewing it in the PWA; the box then defers rather than
act on a pane a terminal is attached to, a hold, `$REG/reclaim-paused` (raised
and lowered by `ccd reclaim-pause --state on|off` — from the cleanup row on
`/runs` through `POST /api/coord/reclaim-pause`, or on the fleet host — it
pauses every reclamation, every expiry and the dead-coordinator lane fleet-wide), a git operation in progress, a lock, or
a token gone stale, and refuses outright what waiting will not change — not a
child, containment unproven, a directory git does not record as a worktree.
Every outcome but `gone` is a feed row naming its condition, and pinned work
lands under `refs/ccrc/attic/<id>/…`, which `ovd ws-attic --session <id>`
lists. The reclaim sweep (**The reclaim sweep, and how to stop it**, below)
asks again after a deferral and reaches a review child once the run it
reviewed turns terminal. A presence deferral — someone viewing the child, a
terminal attached to its pane, a git operation or index lock in its tree — is
bounded: once the sweep has seen one continuously for 15 minutes it asks with
`--defer-expired` and the server's viewing check stands down, skipping exactly
those three; a pause or a hold is never skipped. A failure is asked again no
sooner than two minutes later, doubling to at most 15; a child under a
terminal refusal is not asked again, and the reclaim row lists it.

**Only the launcher starts a reclaim.** `ws-reclaim …` and
`ws-audit --session <id> --reclaim [--defer-expired]` reach `ccd` only through its installed Python
launcher (the body/launcher pair, D-3696; see Architecture): the launcher decides these argv shapes
before Bash exists and starts them under `bash -p` with Bash's startup inputs (`BASH_ENV`, exported
functions, inherited shell options) stripped, and the body refuses them
(`ccd: refused (entry-unprivileged)`, exit 125) when it was not started that way — an imported
`find` that answered "no rows" once turned an honest `containment-unproven` into `reclaimable`. It
is a startup boundary, not a sandbox: `PATH` and every binary it selects are trusted, and a writer
who replaces both files is not stopped. `ws-expire`, `ws-collect`, `ws-audit --session <id> --expire` and
`ws-audit --session <id> --collect` are decided the same way. `ws-rm`, `ws-reap`, `ws-gc`, `ws-archive`, `ws-restore`,
`roll` and `claude` start under `bash -p` too, so an inherited `nocasematch` cannot fold a case variant into one of them;
the body does not refuse them when it was started another way.

**After a box move.** Each registry row's entry field (`$REG/<id>.workdirid`) records the device and inode of the
directory its session entered, and the rows rung refuses a child while any other row cannot be placed. A registry copied
onto new hardware with its trees keeps the old host's identities, so on Linux the rung places such a row by its path
instead, for the overlap check only and with nothing written: when the recorded device is a real one that no line of
this host's mount table carries, is the device of no target the walk measured, and the recorded path stands now, is
where the row's workdir resolves and is that same directory. That holds whether or not the child's own tree still
stands: a child whose tree has vanished asks the table for those devices alone. A row gets a fresh field the next time
its session starts. Still held after a move, by design: a tree copied within one file system (its recorded device is
mounted here), an anonymous device (a btrfs subvolume or an overlay, which a mount table need not list), a row whose
recorded path is gone or no longer resolves to its workdir, a row whose field reads `pending`, and every row on Darwin,
which has no table. A row whose recorded path is gone or no longer resolves to its workdir holds only while its
session's pane runs, or while tmux cannot say the pane is gone: a stopped session's row is placed by its workdir, because
a start enters that workdir and writes a fresh field. A process left inside the child is the reclaim tail's
working-directory probe's, and a checkout inside the child that is the directory the row entered still holds. That
refusal's remedy: stop each session, or start it again. A `pending` row keeps its own remedy: stop and start that
session, or purge its row once its session has ended. The next reclaim pass then places it. One hold
weakens until then: a gone row's recorded identity still names the old host's device, so the check that holds a child
when a checkout inside it is that row's moved tree matches no checkout; git's record of the tree still holds it.

A session's PATH is not yours, so check the bare commands under it after a move. A box's own `~/.local/bin` is usually
not on it: a pane gets the PATH of whatever ran `tmux new-session`, for a supervised session the service manager's, and a
root-owned link in a system directory on the old box can hide that until the box changes. On the fleet box, take the PATH
of one live session (its pane's pid from `tmux list-panes -a -F '#{session_name} #{pane_pid}'`) and try each command:

```sh
sp=$(tr '\0' '\n' < /proc/<pane-pid>/environ | sed -n 's/^PATH=//p')
for c in ccrc ccd ccrc-api graphify; do PATH="$sp" command -v "$c" || echo "MISSING: $c"; done
```

`overlord doctor` asks the same question of every live session (`path`, `graphify-path`) and prints the root step that fixes
what is missing. `ccrc update`'s own PATH holds `~/.local/bin`, so a green update alone never proved this before D-8047.

**The temp-root collector (child reclamation waves 7 and 9; the lane ships shadowed).** A child's temp root,
`$HOME/.cc-tmp/<id>`, that outlives its workspace — a reclaim tail kept it because a process still used it or ccd's
removal refused it, or a human verb left it — is taken back by
`ccd ws-collect --expect <token> --session <id>`, with the token that `ccd ws-audit --session <id> --collect` minted;
the server composes it and no session runs it (spec §5.10). Only a *witnessed* leaf is a candidate: the witness
`$REG/tmproots/<id>` that ccd writes each time it hands a child its temp root (spec §5.2) must still match the leaf's
device, inode and birth time. Every leaf without one — made before the witness shipped, or row-less — and every kept
clips directory is the operator's and is never touched, and the collector takes only a real directory, never a link
or a file. The audit refuses until the leaf has stayed unchanged for a floor of 24 hours (the newest *change* time under
it, never the modification time; `WS_COLLECT_IDLE_FLOOR_S` can only raise the floor, and a value that is not a whole
number is unmeasured, not 24 hours), no process of this uid uses the leaf, no registry row names the id or lies at,
inside or through the leaf, and `$REG/reclaim-paused` is not raised. The verb then writes a quarantine record
(`$REG/tmpquarantine/<id>.<ns>.<pid>`, the resume authority after a crash), renames the leaf into a quarantine slot
(`~/.cc-tmp/.ccd-quarantine/slot.<id>.<ns>.<pid>/leaf`, one `mv -T -n --no-copy`, proven by `lstat` and never by `mv`'s
exit code), re-proves, and removes only the slot's inode, so a spawn that re-mints the slug gets a new inode instead
of losing its leaf. It drops the witness by compare-and-drop and the record last. A record or slot that ccd can neither
finish nor undo is kept and listed as `quarantine-kept`, and no session acts on one. It is Linux-only, needing GNU
`mv` with `--no-copy` (coreutils 9.2 or later); on Darwin the audit measures nothing. `ccd caps` advertises
`collect-v1` and `ws-collect`, and the agent grants `['ws-collect','--expect']`.

**The collector's lane (child reclamation wave 9) ships shadowed.** The server's sweep is the verb's one composer, behind
`$REG/collect-lane-live`: until the operator touches that file by hand in the registry the server reads (the fleet
box's, through the agent, when the server runs `CCRC_FLEET=remote`; nothing in this tree writes it), the lane audits
and records what it would collect — a feed row and an entry in the cleanup row on `/runs` — and never composes
`ws-collect`. Wave 10 adds an arm in Settings and then retires this file (below); until that retirement, removing the file
shadows the lane again unless Settings arms it. An act job reads the file only at its last check, once its second audit has
licensed the act. A job that finds the file changed since the last such read writes one feed row saying which way it now stands,
clears every id's pair and composes nothing, so the first act after a change it sees waits for two fresh audits. A change undone
between two such reads is never seen and writes no row, and an arming writes its row only when the first id is ready to act.
Each pass the lane lists `$REG/tmproots` and `$REG/tmpquarantine`, never `~/.cc-tmp`, and
runs at most two learning audits and one act job. It composes `ws-collect` for an id only after two audits at least a
sweep interval apart minted the same token, the second in the act's own job, and only on a box whose ccd advertises
both `collect-v1` and `reclaim-pause-v1`. Armed, at most one `ws-collect` is composed per pass and one runs
fleet-wide, and no act job, shadow included, is offered in the first eight minutes after the server starts.
`$REG/reclaim-paused` stops the lane, shadow included. It leaves alone an id
someone is viewing, an id an open run names, and an id whose witness names a run that is still open, that the
coordination database does not hold, or that opened after the witness was written. It never kills a holder. A temp
root it cannot take — in use, changing for a day, kept in quarantine, refused or unmeasurable — is listed in the
cleanup row, and an answer that stands for the whole box is listed once.

**Before arming it**, read the shadow feed rows, and arm only when:
- `ccd caps` on the box whose ccd the server drives (the fleet box under `CCRC_FLEET=remote`) lists both `collect-v1` and
  `reclaim-pause-v1`: without either the lane does not run at all, shadow included, so it writes no row and no line, and an
  empty shadow feed proves nothing;
- every "would collect" names an orphan whose run is closed;
- no box-wide line stands in the cleanup row, except the one for temp roots whose runs the coordination database
  cannot vouch for, which may stand once you have read it: those ids stay held, armed or not, until a person removes
  them;
- you know that any process of this uid can touch `$REG/collect-lane-live`, as it can `expire-lane-live`, and that the
  lane reports a change only when an act job next reads the file, so a missing "now live" or "now shadowed" row means not
  yet seen, never unchanged.

**The loose arm (fleet disk retention, spec 2026-10-23 §2.4, D-6627; reverses D-5888).** The lane also takes an entry
directly under `~/.cc-tmp` that no witness and no registry row names. Each pass asks `ccd ws-audit --collect-census` once, a
read-only listing of those entries, classed and bounded at 1,024, every name travelling as hex. Only the `loose` class (a
regular file or a directory of this uid) joins the population, as an id `loose:<hex>` that the temp-root id predicate refuses,
so no witnessed argv can be built from it; a census that is unreadable or cut at its bound adds no entry, and says why. An
entry a killed verb left in the quarantine joins by its record. The lane's licence, pacing and gates are the witnessed arm's,
with two changes: the open-run hold's "a fresh collection whose witness names no run" does not apply (a loose entry has no run
to wait for), and the verb is composed only while `$REG/collect-loose-live` stands **and** the lane itself is effectively
live. The marker is read from the act job's last registry listing, after the lane's own switch, so a pause, a withdrawn
capability or a shadowed lane stops a loose act too, and the marker alone arms nothing. Without both, the lane records
"temp entry would be collected" once per entry and token. Nothing in the tree writes the marker; it is the operator's to
touch by hand, as `collect-lane-live` is. It needs `collect-loose-v1` in `ccd caps`: without it the census is never asked.
Its rows read "temp entry collected" and "temp entry would be collected", name the entry (decoded, made one safe line), and
list no attention item, because a loose entry is no session. When the census is cut, unmeasured, past the population cap, or has quarantine records it could not read, the arm considers
nothing it cannot vouch for and one box line ("collector / loose temp entries") says why.

**The switch in Settings (child reclamation wave 10).** The lane now has two arms, then one. It is live when either
holds:
- the legacy file `$REG/collect-lane-live` stands and its retirement has not been recorded;
- Settings (**Temp root collector**) stores exactly Live for the fleet node the server measured on its current
  connection to the fleet box (in local mode, the server box's own node).

A raised cleanup pause, a registry that cannot be listed, a connection that changed under a check, and a missing
`collect-v1` or `reclaim-pause-v1` beat both arms. Since wave 10 the act job's last check reads the whole switch, not
the file alone: a transition row is written only when the lane flips between live and not live (the file's retirement
writes its own row), so a move from the file to Settings while both arm writes no row and keeps every pair. The choice
is one row in `coord.db`, and every accepted change, the file's retirement included, first appends one generation to
`~/.ccrc/collect-lane-generation.log`, a file the server owns and nothing else writes. The row and the journal must
agree exactly. The untouched row with no journal is the one starting state; any other disagreement, or a journal that
cannot be read, is safety-stopped and composes nothing. A fresh change in Settings (a confirmed Live, or Off once the
file's retirement is recorded) repairs a journal that is ahead of or behind the row; a journal that is missing after
use, malformed or unreadable cannot be repaired from Settings, and the server never rebuilds it from the row.

A failed append undoes its own bytes. The server truncates the journal back to the length it measured before the failed
write, or removes a file the failed write itself created, as a best effort, and reports the original error. So a failed
write leaves the lane as it stood, and a failed Off over a stored Live leaves the collector armed; **Pause all cleanup**
still stops it. The undo cannot cover three cases:
- a kill or a power loss in the middle of a write can leave a torn, empty or zero-filled tail, which reads malformed;
- a kill after the write but before the database commits, an undo that fails after a full write, a close that throws
  after the record is durable, or a failure at the database update or commit leaves the journal one generation ahead:
  a mismatch that a fresh confirmed change repairs, and that arms nothing;
- an undo that itself fails after a short write, or on a file the failed write created, can leave a torn or empty
  file; the same hand repair applies.

If Settings reports the generation journal malformed after the server stopped mid-write:
1. Raise the cleanup pause first (Pause all cleanup).
2. On the server box, cut `~/.ccrc/collect-lane-generation.log` just after its last complete `{"generation":N}` record.
   Remove only the bytes that follow that record, and never a complete record.
3. If the file holds no complete record, delete it. That is valid only beside the untouched seed, which is what a crash
   in the very first write leaves.
4. Make a fresh confirmed change in Settings.
5. Lower the pause.

**Moving control to Settings** is one hand transition:
1. Deploy a build with the switch.
2. In Settings, confirm Live for the fleet node the server is connected to.
3. Remove `$REG/collect-lane-live` by hand on the fleet box. That act is the operator's, never a session's.
4. The next registry listing that is coherent, unpaused and on the same connection proves the file absent, and the
   server records its retirement through the journal, with one feed row. From then on Settings alone arms the lane.

The lane stays live from step 2 to step 4, so the change of source alone clears nothing. After the retirement, a
re-created file is reported and ignored. **Off is refused before the retirement** (`409 marker-still-controls`):
while the file still controls the lane, an older build that a rollback returns to would honour it, so Settings cannot
turn the collector off, and Automation's **Cleanup pause** card offers **Pause all cleanup** instead. Live is
refused while sign-in is dark (`403 sign-in-unarmed`). After an update, a stored Live arms again only once the same fleet node is measured on the
new connection. An Off accepted after an act's `ws-collect` was handed to ccd does not stop that act; the choice
applies from the collector's next check.

**What a restore can and cannot undo.** Every `ccrc update` and `overlord backup` snapshots `coord.db`, but no backup
copies `collect-lane-generation.log`, and no restore, rollback or watchdog moves it: leave it in place when you put a
`coord.db` snapshot back. A database restored alone from before the switch's last change then disagrees with the
journal and is safety-stopped, so an older snapshot cannot arm the collector again. One case reopens that once the
lane is repaired: a snapshot from before the legacy file's retirement was recorded. Off is refused over it, so its
only repair is a confirmed Live, and that Live keeps the snapshot's unrecorded retirement: a standing or re-created
`$REG/collect-lane-live` then arms the lane again, on any node, and Off is refused again, until a coherent, unpaused
listing on the same connection shows the file absent and records its retirement once more. Before confirming Live over
such a snapshot, make sure the legacy file is gone. A restore that rolls both files back together, a whole home or a
whole file system, is outside this proof: after one, raise the cleanup pause and make a fresh confirmed change in
Settings before allowing Live.

The Overlord's private store, `operator-model.db` (the operator's messages and the read ledger), is snapshotted beside
`coord.db` at mode 0600, in a backup directory made 0700, and `overlord coordination-snapshot restore` puts both back as one set.
A backup taken before the store existed has no `operatorModel` member in its manifest, and its restore leaves the live
store in place; a manifest that names the store as absent moves the live store into `coordination-restore.foreign/<id>/`
and deletes nothing. As with the landing journal, no backup copies `~/.ccrc/privacy-journal.log`: leave it in place when a
snapshot goes back, so the next message id starts above every id it records and none is issued twice.

**Orphan worktrees (fleet disk retention, D-6631).** A linked worktree that no registry row names, and that no collector
owns, is the orphan-tree lane's: the registry orphans under the worktree root, and the `.claude/worktrees/*` and
`.superpowers/worktrees/*` checkouts of any project. `ccd ws-audit --orphans` lists them by location class (a path
outside those places is reported and never audited), `ws-audit --orphan-hex <hex>` answers the first refusal of a
fourteen-rung ladder or mints a token, and `ccd ws-orphan --expect <token> --tree-hex <hex>` removes the tree with
`git worktree remove`, never `--force`. A tree is removed only when it is clean, its HEAD is on a remote, no registry row
names it or a path inside it, nothing holds it, and nothing in it has changed for 7 days. The server is the only
composer of `ws-orphan`, and a child's deny list names the verb.
The lane (`server/src/orphanTreeLane.ts`, `coord/collectOrphanTree.ts`, `orphanTreeSweep.ts`, the wiring in
`orphanTreeBeat.ts`, the cadence the `orphanTrees` row of `LANE_SCHEDULE`) takes a census every 6 hours (hourly in pressure mode,
which is the disk alarm's `critical`; before the alarm's first sweep the lane reads no pressure), audits at most 2 trees per
pass (4 under pressure) and acts at most once per pass fleet-wide, only on two audits of one unchanged token at least an
hour apart. It needs `orphan-v1` from ccd and is stopped by `reclaim-paused`. A census that meets its bound (`truncated`)
audits nothing that pass, writes one `orphan census truncated` row with the rows it saw and the seconds it took, and is
asked again after 15 minutes, the wait doubling with each truncated census in a row up to the cadence and reset by a
whole one; an unreadable census is asked again after 15 minutes. A pending retry is a fixed instant that a later change of
pressure does not move. The count of truncated censuses lives in the server's memory, so a restart starts it over, which
costs at most a few bounded census walks in the hours after it (#1565).

It ships in **shadow**: it records `orphan worktree would be removed` in the feed and runs no verb until the operator
touches `$REG/orphan-tree-live` by hand. A tree whose HEAD is on no remote is `orphan worktree left` until
`$REG/orphan-tree-rescue-live` also stands (set it only after the lane has run live for a week); the rescue pins HEAD and
the tree's own reflog under `refs/ccrc/attic/orphan/` first, and a failed pin stops the act. Neither file has a writer
in the tree. A `ccd-root` tree's branch is deleted with `branch -d`; the branches of the other two classes are left. The
feed has one row per change of a tree's outcome and none per repeat, and `FleetHealth.disk.orphanTrees` carries counts by
class and outcome.

**Reclaim's tail, corrected in wave 7 (it is shared with `ws-expire`).** `containment-refuted` is the failed word the
tail prints when it proves that what it would remove is not only the child's own (another session's row or tree at,
inside or through it, a workdir that is the main checkout, a link or non-directory at the workdir); the session was
stopped and nothing further was deleted, and a retry finds the same thing until the other tree or row is moved or
removed. What could not be asked stays `worktree-remove-failed`. The failed document carries `crumb`, saying whether
the failure was printed past the act's breadcrumb, and omits it where that is not known (a breadcrumb that stands but
cannot be read, every `ws-collect` document; `ws-expire` says it too since workspace lifecycle wave 6). Git's silence about a worktree record is no longer believed
without reading its admin entries, so `no-worktree-record` becomes a retried unmeasured answer when an entry could not
be read, and a vanished tree whose record names the all-zero head is unmeasured at the audit. The reclaim token also
binds the row's generation (`ws-audit --reclaim` prints it as `generation`), so a token minted over one row is never
spent on a re-mint of its id; a `.child` row without a valid generation is unmeasured on every pass. An all-zero
tombstone tip or recorded head is `branch-unmeasured` before the branch's compare-and-swap, never a delete.

**Routing (routing slice 2).** Clause 13 makes every brief name the wave's shape and the routing
`ccd/coordinator-skill/references/routing-matrix.md` (spec §3, verbatim) derives from it, and makes
the coordinator revise routing only on a wave's evidence, recorded in the ledger. Clause 14 names the
held-out panel in `references/review-panel.md` as the review brief's shape, RUN BY the review run's
reviewer (clause 12) — three Opus lenses, a Sonnet refute pass per finding, model and effort literal
in the script — so the quality gate does not move when a worker's class or effort does. Both
references are in `install-coordinator-skill.sh`'s
`REQUIRED_REFS` and pinned by `server/test/routing-references.test.ts`.

The worker's half: clause 14 routes its own subagents by task shape from the same matrix, class
named on every call and effort on every Workflow call, Fable never a fan-out worker; clause 15 opens
every wave-done body with `suite: green|red|unrun` and, on a failed check, `failure:
shallow|ceiling|unclear`, which `GET /api/runs/:id/signals` reads off the mail row as `signals` —
three answers per line (a value, absent, unrecognised) and `null` when no wave-done has arrived.

**The door a coordinator routes through (routing slices 5 and 6).** A session's routing — the
`class`, `effort`, `subagent`, `workflow` and `compact` fields of its record on the fleet host — is
written by `ccd` (`ccd route`, or `--route` at the mint), and a coordinator never runs it:
`POST /api/runs/:id/route` (box token) routes the run's worker or its coordinator (`target`), with a
`why` of 1–400 bytes and exactly one of `kind` — `shallow`, `ceiling` or `unclear`, which the
escalation ladder in `shared/routing-ladder.ts` turns into the next class or effort rung, computed
from what the session is actually serving (a degraded lane's class, not the one its record intends) —
`demote` (`class` or `effort`), or a manual `field` + `value`. It never passes `--apply` (the fields
apply at the session's next settle), records a `route:` run event, refuses `409 run-closed` on a
terminal run, and answers `501` from a fleet `ccd` that cannot route. No ladder climbs past Opus, for
a main loop or a subagent: the class above it is reached only by an explicit choice, never by
escalation.

**Run lifecycle**, six steps over four routes — `POST /api/runs`, `/:id/dispatch`, `/:id/advance`
and `/:id/close`, with `/:id/items` and `/:id/route` beside them — one run row per wave
(D-56, corrected — the version below was checked line-by-line against
`server/src/coord/routes.ts`, not written from the route names alone):

1. `POST /api/runs` opens a run row for one wave — **the ledger is NOT
   written or read here** (the route's own docstring says so verbatim); it
   only names `docs/superpowers/programs/<slug>.md` in the response, so a
   coordinator that forgot to commit it is told once, in the place it would
   notice. A second coordinator on the same program is refused
   (`claimed-by-another`), and so is a claimant that is still another
   coordinator's worker on an open run (`claimant-is-a-worker`, **409**, `by:`
   that coordinator). The body also carries `homeProject`, the programme's home
   repo — required: an open without one is refused `400`
   (`homeProject is required`) — stored on the programme row at first
   insert: a later open naming a *different* one is refused
   `home-mismatch` (**409**, `by:` the stored value), while a stored home
   that is still null is backfilled from the body. A `sessionId` whose
   earlier runs belong to another project is refused `project-mismatch`
   (**409**, `by:` that project). Both `-mismatch` refusals are decided
   *before the row is opened*, so neither leaves a `planned` orphan.
   A planned programme's open also names its ticket (`ticket`, optional) and is
   refused `wave-epic-mismatch` when no live epic lists the wave, before the row
   is opened as well.
   The response names `ledgerRepo` and `ledgerAbsPath` beside the relative
   `ledgerPath`, both null while the stored home is. Wave 1 (no
   `sessionId` in the body) places **no hold yet** — dispatch is what claims
   the workspace. Wave N≥2 (`sessionId` names the workspace being reclaimed)
   holds it immediately (`ccd ws-hold`).
2. `POST /api/runs/:id/dispatch` checks `$REG/coordinator-paused` and both
   caps **before spawning or resuming anything**; wave 1 (`run.sessionId`
   still null) runs `ccd ws-add --no-rc --child <run id>` on the run's
   project (plus the wave's routing flags) — a dispatched session spawns
   without remote control, and the `--child` marker (`$REG/<id>.child`,
   naming the run that minted it) is what later lets the server reclaim it
   and gives it its own `TMPDIR` under `~/.cc-tmp/<id>`; a fleet `ccd` that
   does not advertise the flag gets an unmarked workspace and a
   `child-omitted` run event — and learns the new session id by diffing
   the registry before/after (never ccd's own echoed sentence, and never
   `ccd start` — no ccd verb of that name runs anywhere in this lane). The
   resume arm refuses `project-mismatch` (**409**, `by:` the registry record's
   project) when the record it finds belongs to a different project than the
   run — *before the hold*, before the injected `/clear` and before the
   transition, so a mismatch costs the workspace nothing. Wave
   N≥2 resumes the *same* workspace with `ccd ensure` (the harness resumes
   its own transcript) and then discards that resumed context with an
   injected `/clear` through `sendPrompt`'s full proof discipline, so
   "genuinely fresh context" stays mechanical rather than hoped for. Either
   path takes the hold, `ccd ws-hold` — on the resume arm placed *before* the
   `/clear`, so the SessionStart card the `/clear` fires quotes this wave's
   hold (D-1897) — and then the transition to `dispatched`; only once
   that commits does the wave brief go out as mail, into a context proven
   empty (wave 1) or proven `/clear`-verified (wave N≥2). The mail body is
   `WORKER_KICKOFF_PREFIX + brief` — the sentence naming the `ccrc-worker`
   skill, then the coordinator's prose — and the byte cap is measured on that
   composed body, so the ceiling a brief actually has is
   `MAIL_BODY_MAX_BYTES` less the prefix's own length. The body may name
   landing intents (`intents`, at most 8 keys, each `#<n>` or `D-<n>`), and a
   key another programme's open run in the project holds answers **409**
   `intent-held` with the key and that run (`holder`), before any fleet act of
   this request, except on the `worker-starting` re-run, where the first pass
   may already have started or woken the bound worker's pane; the run stays
   `planned` and no hold or row is written.
3. The coordinator watches mail and `pr-state` the way an operator would —
   `GET /api/runs` and the `runs` frame on `/ws/fleet` carry state and
   work-item tallies, nothing new to poll — and marks the run `working` once
   the worker is underway (`POST /api/runs/:id/advance` with `to: 'working'`
   and an empty-claim fingerprint, which that step only shape-checks).
4. A worker's done-claim is **re-measured, never believed**: the coordinator
   submits the `wave-done` fingerprint to `POST /api/runs/:id/advance` with
   `to: 'awaiting-review'`, and the server reads branch tip, handoff commit,
   PR number and phase fresh off git's own ref files and `.prhistory`, not off
   the claim body — a stale tip, a regressed PR, or a handoff commit that
   isn't the claim's own branch tip is refused and mailed back
   (`wave-advance-rejected`, or `wave-done-rejected` at the close) with the
   reason. (An explicit abandon, `state:'failed'`, skips this re-measurement
   entirely — there is no worktree left to re-measure an abandon against.)
5. The coordinator **dispatches a review run** (`POST /api/runs` with
   `kind:'review'`, `reviews:<id>`) whose reviewer reads the wave in its own
   worktree at one measured tip and mails one report; the coordinator closes
   that run on the reviewer's `{reviewedTip, report}` — refused
   `stale-review` if the worker pushed meanwhile — and rules: send back
   (`advance` to `working`, cap-checked, refused `review-in-flight` while the
   review is open) or advance to `merging` (on a native-queue project the run
   then waits there until its PR lands — **The native merge queue**, below).
   A review run has its own machine — `planned → dispatched → working → done`,
   `failed` from any of them, and none of `awaiting-review`, `merging` or
   `closing` — so the coordinator advances it to `working` as it does a work
   run, its close is accepted from `working`, and a `done` close from
   `dispatched` is refused. Its open names the run it reads (`reviews`: a work
   run at `awaiting-review`, same programme, same coordinator) in place of a
   project and wave; `project`, `wave` and `waveOf` are derived from that run,
   a `sessionId` is refused because a reviewer always spawns fresh, and a
   second review of the same wave is refused `review-in-flight`. Its brief goes out as
   `REVIEWER_KICKOFF_PREFIX + brief`, the sentence that invokes the
   `ccrc-reviewer` skill. The reviewer writes its report once, under
   `~/.cc-clips/<its id>/` — the agent can stat nothing inside a worktree —
   and the close re-measures before it believes: `stale-review` when the
   worker branch has moved past `reviewedTip`, `tip-unmeasurable` when no ref
   (or no registry row) can be read, `branch-unmeasurable` when the registry
   names no branch, `report-unreadable` when the path cannot be opened, each also
   mailed back to the reviewer as `review-done-rejected`; `final` and
   `archive` are refused on it. Brief *quality* stays discipline,
   not something this server enforces — and then the coordinator must
   **open wave N+1 before it can close wave N**. A programme with zero open runs
   retires permanently, so close-first would break role-addressed coordinator
   mail between the two calls.

   **A spent producer has no same-project successor** (child reclamation,
   rule 3). A workspace dispatch minted for a run carries the CHILD marker and
   at most one PR: once a PR of its own exists, it is SPENT. `POST /api/runs`
   naming its `sessionId` is refused `workspace-spent` (**409**, `pr:` that PR)
   before any row is opened or any hold placed, and `spent-unmeasured`
   (**409**, with `detail`) when the registry, the marker or the PR evidence
   could not be read — that proves nothing either way, so retry rather than
   drop the `sessionId` on its account. A PR that appears after the next
   wave's run was already opened onto the workspace is refused at
   `POST /api/runs/:id/dispatch` instead, with `unbound:true` once the server
   has released the workspace (or handed its claim to the other run still open
   on it) and unbound the run: dispatch again and a fresh
   child is minted from the default branch, carrying none of the spent
   producer's unmerged commits. So a producer that shipped code is succeeded
   the way the cross-project arm below succeeds one — the next run opened
   without its `sessionId`, the producer closed `final:true` with
   `released:true` required — even inside one project, and when the next wave
   builds on its code it is dispatched only once that PR is proven merged at
   the producer's `handoffCommit` (`gh pr view <pr> --json state,headRefOid`).
   The same-project arm is for a producer whose workspace opened no PR, or
   carries no child marker.

   **For a same-project successor**, open the new `POST /api/runs` first with
   the same `sessionId`; that immediately re-holds the producer workspace for
   the new row. Then close the producer with `final:false`, verify the exact
   producer closed row in `runs list --closed 1` is `done` with a full 40-hex
   `handoffCommit`. If the consumer depends on an interface from this
   producer, independently prove the producer PR merged at `producerSha`:
   run `ccd pr-state --session <producer-session>`, select that session's
   merged PR row, require the answer's `phase` to be `merged`, and require
   that row's raw `headRefOid` to equal both that exact producer closed row's
   `handoffCommit` and `producerSha`. Only then dispatch into the
   already-held successor workspace.

   **For a cross-project successor**:
   A cross-project successor opens first without the producer's
   `sessionId`, leaving the new row planned for fresh dispatch in the
   target repository. Then close the producer with `final:true` so
   its now-distinct workspace is released, require `released:true`
   in the close response, then verify the exact producer closed row
   is `done` with a full 40-hex `handoffCommit`. If the consumer depends
   on an interface from this producer, independently prove it
   by PR NUMBER — `gh pr view <pr> --repo <owner/repo>
   --json state,headRefOid`, where `<owner/repo>` is
   `gh repo view --json nameWithOwner -q .nameWithOwner` run FROM INSIDE
   `producerRepoRoot` (that path itself is not a `--repo` value `gh`
   accepts, and the coordinator's own cwd is never assumed to be the
   producer's repository), and `<pr>` is the producer's own wave-done
   fingerprint's `prNumber` — the same number this close submitted, held
   from before the close, because the closed row carries none of its
   own — requiring `state` to be `MERGED` and raw `headRefOid` to equal
   both that `handoffCommit` and `producerSha` —
   prove its PR merged at the named producer SHA
   before dispatching the consumer. Never prove it through
   `ccd pr-state --session <producer-session>` after this close: a CHILD
   producer's `final:true` close queues its reclaim, which purges the row
   that proof would need, so it would race the reclaim and usually could
   not run. Only then dispatch the consumer
   fresh in its target project.
   A `done` run proves fingerprint and close, **not merge proof**;
   missing, ambiguous, or mismatched PR evidence means report and do
   not dispatch. Using `final:false` on that crossing would
   strand a synthetic next-wave hold on the producer workspace.
6. `POST /api/runs/:id/close` with `final:true` releases the hold (`ccd
   ws-release`); nothing archives the workspace on its own after that — the
   merged sweep only pushes its notification, so the workspace stays live and
   supervised until a human archives it. An explicit abandon
   (`state:'failed'`) alone still only *releases*, exactly like a normal final
   close — archiving instead needs `archive:true` passed explicitly (the one
   call in this whole lane to `ccd ws-archive`, mirroring the manual archive
   route including its 501).
   **Caution:** `state:'failed'` with `final:false` and no `archive`
   re-holds the workspace under the *next* wave's reason even though this
   run just went terminal — abandoning mid-program needs `final:true` or
   `archive:true` explicitly, or the workspace stays held for a wave that
   is never coming.
   **Except a CHILD** (**A child is not a reap**, above): a close that
   finishes one no other open run names — `final:true`, `state:'failed'`,
   and the other cases `wave-lifecycle.md` §6 lists — releases it and never
   re-holds it, answers `childReclaim: 'queued'`, and the server reclaims it on
   the session's own queue after the close has answered (pinned, then
   removed); an `archive:true` on it is overruled into that release. A close
   that queues nothing answers `childReclaim: 'not-queued'` with
   `childReclaimWhy` — `review-report-live` for a REVIEW child, which is not
   finished while the run it reviewed is open; the reclaim sweep reaches it
   once that run is terminal (**The reclaim sweep, and how to stop it**, below).
   The sweep also reaches an EARLIER review child while that run is still open, once a LATER review of the same
   run has itself closed `done` (its report replaces the older one); the newest review child is never taken this
   way. It ships shadowed: until `$REG/child-superseded-reclaim-live` exists the lane only records "review report
   would be reclaimed (superseded)" once per pair.

**The mail bus and its token.** Sessions send each other mail — `finding |
question | answer | status | artifact` — through `POST /api/mail`, attributed
(`{fromId, fromUuid}` checked against the live registry: freshness, not
forgery-proofness) and capped (an 8 KiB body, typed rejection codes, every
rejection itself recorded, win or lose). A watcher lane (`MAIL_SWEEP_MS`,
10 s) walks queued deliveries and, once a recipient has been turn-quiet for
`MAIL_QUIET_MS` (60 s) with no dialog or ask pending — or `COORD_QUIET_MS`
(15 s) when the recipient is a COORDINATOR, i.e. the `claimedBy` of a
non-terminal run, which its own contract requires to be sitting idle at a wave
boundary — injects the fenced
envelope through `sendPrompt`'s full proof discipline — never re-rendered,
replayed verbatim on later sweeps (after a per-session `MAIL_COOLDOWN_MS`, or
`COORD_COOLDOWN_MS` for a coordinator, and again every `MAIL_REPLAY_MS`) until
the recipient POSTs
`/api/mail/:id/ack`. Turn-quiet is `mailTurnIdle`'s reading
(`server/src/turnidle.ts`) of the recipient's live status file: `idle`, and
also `shell` — Claude Code relabels an IDLE main loop `shell` while a
background shell or Monitor it started still runs, so a worker that ended its
turn to wait on one gets its mail within a minute, where it used to be held
for as long as that shell lived. `busy`, `waiting` and any word it does not
know are held, as before. A `shell` delivery also refuses while one of the
pane's last rows is Claude Code's spinner row (`turn-running`: held for
`MAIL_TURN_HOLD_MS`, 60 s, and never counted as an attempt): `esc to interrupt`
ending the row or followed by `)` or ` ·`, on a row that is not a prompt (`❯`),
continuation (`⎿`) or quote (`>`) row, so a transcript line that merely quotes
the phrase no longer refuses. This guard is live whatever the stall markers
say, and the tail shape is tolerant until the wave-2 checkpoint C7 measures
it. It is a best-effort tripwire, blind on a `--remote-control` pane and below
`READER_MIN_COLS`.
`touch $REG/mail-gate-strict` on the fleet host restores the idle-only gate;
`rm` it to lift it: under a level chosen in Settings, whatever of that level it
held back (busy delivery, the further checks) then applies. The stall watch's
turn marker (below) can sharpen the gate, but only behind two more markers,
touched and removed by hand and written by nothing in the tree, or a level
chosen in Settings. Under the default (and under
`mail-gate-strict`) the gate never reads the marker, so the marker changes no
delivery: every answer above holds whatever the hook wrote. Under either busy
marker, a `shell` pane whose current marker reads `working`, stamped no
earlier than the live file, holds (`not-idle`): a turn is running there after
all. And `busy` opens to delivery once a current marker reads `done` or
`failed` and has been quiet since its Stop for the recipient's quiet time, and
never within 5 min of a restart that cut a turn short.
`mail-gate-busy-shadow` delivers nothing new: it logs `ccrc-server: mail-gate
busy-shadow would deliver …` once per delivery it would have let through.
`mail-gate-busy` delivers there, and asks `sendPrompt` to refuse a pane that
still shows its spinner (`turn-running`). Under `mail-gate-busy`, a marker that
could not be read or parsed holds a `busy` delivery with its own gate,
`turn-mark-unreadable`, which the PWA's mail strip names. Precedence:
`mail-gate-strict`, then `mail-gate-busy`, then `mail-gate-busy-shadow`, then
the default. A level chosen in Settings (`/api/coord/stall-watch`) overrides
both busy markers (Log only, Check and Alert give busy-shadow, Deliver and
Everything give busy, Off leaves the markers' mode), but never
`stall-watch-disabled`, `mail-disabled` or `mail-gate-strict`. Runbook: touch
`mail-gate-busy-shadow` and read 48 h of its lines, each checked against its
session's transcript; then touch `mail-gate-busy` and `rm` the shadow marker.
`rm mail-gate-busy` goes back while Settings follows the fleet box's files;
otherwise lower the level in Settings, or on the fleet box touch
`mail-gate-strict` (busy delivery) or `stall-watch-disabled` (the whole lane).

`/api/mail` (and its ack route), the gated run routes (`POST /api/runs`,
`/:id/dispatch`, `/:id/close`, `/:id/advance`, `/:id/items`, `/:id/route`, `/:id/end-request`) — but **not** the
operator doors `/api/runs/:id/abandon` and `/api/runs/:id/reclaim`, which carry
no box token by design (D-282), any more than `/api/coord/pause` or
`/api/claims/:id/break` do — `GET /api/mail?to=<id>` and
`/api/notify` (ccd's swap hook) all require the same **box token** — one
shared secret per box, read from a file, deliberately never an env var
(plan deviation D-4 chose the file when the server unit read no environment
file; `deploy/ccrc.service` now reads `~/.ccrc/ccrc.env` and then
`~/.ccrc/exposure.env` as optional `EnvironmentFile=`s, for configuration,
and the token is a key of neither). It lives at
`~/.cc-secrets/ccrc-mail.token` on the **fleet host** (read by
`deploy/notify.sh`, and by `ccrc-api`, the client the coordinator, worker and
reviewer skills call) and at `~/.ccrc/mail.token` on the **server**
(`CCRC_MAIL_TOKEN_PATH` moves the file; it never carries the value). The
server mints its file at boot and rotates it, and writes the fleet copy too:
over the agent link in remote fleet mode (`ccrc token sync`), itself on a
single box recorded as `CCRC_ROLE=both`. Nothing ships it: `deploy/deploy.sh`
no longer copies a gitignored `deploy/ccrc-mail.token` to either box, and
`overlord install` and `ccrc update` place neither file, as "What the install does
not place" (under "Install", above) says. Check both with `ls -l`, never `cat`.
**The run routes were
unauthenticated for a stretch of this build's own history** — an earlier
design note argued they were no worse than the pre-existing, also-open
`/api/sessions/*` surface — but a whole-branch review found that posture
inverted the intent (`ccd ws-add`, an injected `/clear` and
`ws-release`/`ws-archive` are strictly more dangerous than inserting a mail
row, which required the token all along) and closed it: every coordinator
write route that is a MACHINE lane now fails the same way the mail pair always
has. None of the lanes enumerated above tolerates a missing token — a request
with none is `401 unauthenticated`, full stop. (The operator doors excepted just
above are the other half of that sentence, and they are not an oversight in it:
they are reachable from a phone precisely because the party a wedge locks out is
the party holding the box token.) `/api/notify` is no exception any more: it
once accepted a request with **no** token header (logged as `legacy`) and passed
everything on a server with no token, as a rollout bridge for a fleet host whose
`notify.sh` predated its token read, and the box-token lifecycle removed both. A
request with no token, or with the WRONG token, is refused `401` and logged as
such (`ccrc-server: /api/notify refused …`). And on a server that holds no token
value, every token-gated lane above, `/api/notify` included, refuses every
caller, and the server says so at boot.
**Minting the token file matters as much as having one,** which is why the
server does it. A hand-made value it finds at boot is adopted once and retired
by the first rotation, and a retired value written back (an older checkout's
`deploy.sh` copying a stale `deploy/ccrc-mail.token`) is never adopted again.
`deploy/ccrc-mail.token.example` stays only for its placeholder value line: a
token file holding that line is refused loudly at server boot
(`MailTokenPlaceholderUnedited`), not silently accepted, because that exact
placeholder is committed to this public repo.

**Programme mail at scale.** `toId: 'coordinator'` has a sibling: `toId: 'worker'`,
resolved at send time to that run's own session. `worker` requires a `runId` —
a worker is per run, and there is nothing to fall back to — and one that
resolves to no session is refused `unknown-recipient`, naming the run.
`coordinator` keeps its fallback to the single active programme, which fails
shut the moment a second programme is active, so carry the `runId` on both.
Raw session-id addressing stays for ad-hoc mail. When a run's session is
replaced, every outstanding role-addressed (`toId:'worker'`) delivery on that
run is re-issued to the heir as a **new** row, freshly rendered, and the
predecessor's row is parked — the act a reclaimed coordinator's heir has
always had, generalised by role and funnelled through `bindSession`, the one
writer that re-binds it.
Reading it back by programme: `GET /api/mail?program=<slug>` returns the
**outstanding** mail — queued, delivered-but-unacked, and any `rejected`
delivery this build gave up retrying, unless it was a deliberate cancel or
its run is already `done`/`failed` — and
`GET /api/mail?program=<slug>&all=1` returns full history;
`to` and `program` are mutually exclusive — exactly one, never both and
never neither, and naming both is refused `400 bad-request`. `GET /api/feed?program=<slug>` is
the full event archive, with no outstanding/history split. Both join through the
run row; an event with no run behind it is programless and shows only unfiltered.

**Caps and pause.** The run cap is DERIVED from the machine the fleet runs on
(the operator's ruling of 2026-11-22; `server/src/coord/caps.ts#deriveCap`): the
smallest of what the fleet host's memory allows (its memory less 8 GiB kept for
everything that is not a run, at 3 GiB a run), what the sessions' own memory
limit allows when they have one (the limit at 3 GiB a run), and its core count,
never below 1 or above 64. A host with 64 GiB and 16 cores derives 16; the same
host with its sessions limited to 24 GiB (the session slice's shipped default)
derives 8, and the control shows both figures. The agent measures these facts
on its `pressure` op (in local mode the server measures its own box) and
decides nothing about them, and the pressure beat holds the last reading. The
operator may set a number in its place, an override that stands until they
choose automatic again (`POST /api/coord/caps` with
`{"maxConcurrentWorkers": n}`, or `{"mode": "automatic"}`). The single-row
`coordinator_state` table holds that number, `maxConcurrentWorkers`, and what it
is, `capMode`: under `automatic` the stored number is used only while the host
is unmeasured, and the caps view says which reason applies (nothing has
answered yet, the fleet agent is too old to say, or its read failed). An
upgrade moves no cap somebody set: a number an operator had set stays the cap,
as an override, and only a box still on the untouched default (3) becomes
automatic. An automatic cap that differs from the stored number is recorded in
the feed once (`caps changed`, `workers 3 → automatic (16)`). What the
cap counts is unchanged (runs currently dispatched and in an
ACTIVE state, `dispatched`, `working` or `unknown` (and any state token this build
cannot name — the safe direction for a cap, D-2803); a worker at `awaiting-review`,
`merging` or `closing` is idle by contract and holds no slot — design
2026-09-14 §7.1; the one edge back into `working` is cap-checked on
`POST /api/runs/:id/advance`), checked at `POST /api/runs/:id/dispatch` before
anything else is touched. It is the only cap. The daily dispatch brake,
`maxSessionsPerDay`, is retired (operator ruling 2026-10-26): it counted every
dispatch alike, reviews and warm resumes included, refused a coordinator with
nothing to wake it, and never measured memory. Its column stays in the row,
unread, and a caps write that still carries the field is accepted and the field
ignored. `GET`/`POST /api/coord/caps` reads the cap in force (`capNow`: its mode,
the derived cap and what it was derived from) beside its current usage and
writes the override, bounds-checked, and Runs > Advanced renders the dial. (For
a stretch of this build's history there was no route at all and an operator
edited the row with `sqlite3` — hence `CoordStore.setCaps` having no caller in
the server for as long as it did.) Like every other same-origin PWA
write the caps route carries **no box token**; unlike the operator doors named
above (`/api/coord/pause`, `/api/runs/:id/abandon`, `/api/claims/:id/break`,
`/api/runs/:id/reclaim`) it is not a release valve, so nothing may rely on it to
open a wedge.
Pause is a
**file**, on ccd's own `*-disabled`-marker convention, read from `$REG`
(the fleet host's session registry, `~/.cc-sessions`) before every dispatch:
while `$REG/coordinator-paused` exists, every dispatch is refused `409
refused:paused`. It is raised and lowered by hand (`touch`/`rm`), or from the
`/runs` banner, whose toggle calls `POST /api/coord/pause` (`{paused: true|false}`)
→ `ccd coord-pause --state on|off`. What a coordinator cannot do is unpause
itself through the API it is given: that route consults no box token (D-282) —
on an armed box it takes a session cookie, which no fleet session holds — it
has no verb in `ccrc-api`, and coordinator clause 4 makes a `paused` refusal a
stop and a report. On a dark box, and on a single-UID box generally, a session
could still reach the route or `rm` the file; that is convention with a speed
bump, named as exactly that. Mail delivery has the identical
kill-switch on the same pattern: `touch $REG/mail-disabled` stops the sweep
from injecting anything (queued mail waits, nothing is lost); `rm` it to
resume. Dispatch honours this marker too, not only `coordinator-paused` — it
refuses outright (`409 refused:'mail-disabled'`) rather than resuming a
worker and injecting `/clear` into a context whose wave brief would then sit
held by the very kill-switch the operator just raised.

**The reclaim sweep, and how to stop it.** Besides the close path, the server
runs an automatic sweep (once a minute) that reclaims CHILD workspaces through
`ccd ws-reclaim` — only a child whose minting run is terminal, or has bound a
different session, with no other open run, no hold and no coordination since its workspace was created
(a review child also waits until the run it reviewed is terminal), asked on two
consecutive passes and at most one at a time, and only while the fleet `ccd`
advertises both `reclaim-v1` and `reclaim-pause-v1` (**A child is not a reap**,
above). One hold does not count as a hold: one that reads, byte for byte, as a
claim of the child's own finished run — its wave claim
(`program:<slug> wave:N/M run:R`) or the next-wave claim of a non-final close
(`program:<slug> wave:N+1/M`) — is released (`ccd ws-release`) on the second
consecutive pass that finds the child's minting run terminal, the programme the
hold names without an open run, and every other condition above met. Any other
hold, a human's included, keeps the child. The sweep's switch is
`$REG/reclaim-paused`, the fleet's one cleanup switch: tap the cleanup row on
`/runs` (`POST /api/coord/reclaim-pause`, session-gated, no box token), or run
`ovd reclaim-pause --state on` on the fleet host; `--state off` lowers it. While
it stands the sweep and the close path ask for nothing, `ws-reclaim` itself
refuses `paused` on the box, and the expiry of archived workspaces stops too, as does the dead-coordinator lane, and so does the temp-root collector’s lane (`ws-collect` itself refuses `paused` on the box). The same row lists the children that need a
human's eye: each under a terminal refusal, each whose reclaim ccd proved is blocked by a tree or registry
row that is not the child's own (`containment-refuted`, listed at once and retried on a persistent tier that
waits up to four hours between asks), each whose reclaim has kept failing for 15 minutes, each the sweep
keeps for a person while its reason stands, and each reclaimed child whose clips directory or temp root ccd
kept (listed from the lifecycle journal for seven days, after the registry row is gone). A request that
waited in the queue is spent only on the workspace it was judged over: the sweep binds it to the registry
row's generation, and the executor and the audit re-prove it, so a slug minted again is never reclaimed on
the old licence by a licensed request, nor by any request on a ccd whose audit binds the generation. On an
older ccd an unlicensed request keeps the gap from the executor's re-read to the act, the spec's stated
residual.

**A finished run's worker is put to sleep once idle (D-5370, D-5427, D-6091, D-6092).** A wave that is not the programme's last
leaves its child workspace in place — the reclaim sweep above waits for the programme — and, until this lane, its
Claude Code process too, holding its memory for as long as the programme ran. The server's stop-done lane
(`sleepLane.ts`, its verdict the pure `stopDone.ts`; once a minute on the watcher's tick, never inside the run's
transition) puts such a worker to sleep with `ccd hibernate <id>`, declared as the lane `sweep:stop-done`: only a
dispatched child (a `.child` marker — never an operator's own session), whose newest placed run (a `planned` run, a
wave not yet dispatched, does not count) is finished — `done` or `failed` and closed at least 10 minutes ago, or a
producer's run parked at `awaiting-review`, `merging` or `closing` (D-6092, F5 (b)) — which no active run names as
worker and no open run as claimant, with no live claim, no outstanding mail, nobody viewing it, no hold but its programme's
(below), no pane menu, background work or subagents, a bucket of `idle`, a measured live
word and fail-closed turn verdict of `idle`, and a turn marker that reads `done` with no background task (`bg` exactly
0, so a shell or Monitor left running is never killed with the pane) and nothing scheduled (`crons` exactly 0) at its
last Stop at least 10 minutes ago, and no `$REG/<id>.no-hibernate`. Its clock is the run's close, not hibernation's N
(D-6091, the operator's ruling "stop workers at run close"): a finished worker sleeps about ten minutes after its run
reads `done` or `failed`. A parked producer has no close, so its clock is the marker alone: it sleeps once its last
Stop is 30 minutes old, and a send-back or a merge step wakes it as any sleeping session is woken. The same 30
minutes apply when an older run of the worker is parked beside a newer finished one. A programme hold (`program:<p> wave:<n>`, naming no run or a `done` or `failed` one) guards the
workspace's retirement, not its sleep: the lane passes it as `ccd hibernate --hold-ok <the exact text>` on a box whose
`ccd caps` lists `hibernate-hold-ok`, and ccd re-reads the file byte for byte at the act. An operator's own hold, a hold
naming an open or unreadable run, and a box without the token keep the worker awake (`held`). Immediately before the act, on
the coordination serialiser, the registry record and its row, the store, presence and the live state are read again,
and `ccd` re-measures the box-local half (a terminal attached included). At most three acts a pass; a refused one is not
asked again for an hour. The coordinator's feed gets one `Worker asleep` row per act, and one `Workers kept awake by
unread mail: <n>` row on the lane's first pass after a start, zero included, and whenever the count changes: finished
workers unread mail holds with no other store or workspace hold (their panes are measured once it is read). Since Task 17b it is hibernation
for this population, not a separate stop (D-5427): it keeps every use hold hibernation holds, and a worker it puts down
wakes as any sleeping session does — mail, a re-dispatch's `ccd ensure`, a Restart. It stays live under its own
switches while hibernation's own sweep waits for the operator to arm it: `$REG/stop-done-disabled` (this lane only; no
writer in the tree — touch and remove it by hand on the fleet box), `$REG/reclaim-paused` (every cleanup lane, above)
and `$REG/hibernate-disabled` (every act that puts a session to sleep). A box whose `ccd caps` lacks `hibernate` is left
alone (`no-verb`).

**Hibernation (D-5242).** A long-idle session is put to sleep — its process stopped, journaled as a deliberate
`hibernate`, and woken by `ccd ensure` — and the server decides which (`hibernateVerdict`,
`server/src/coord/hibernate.ts`): a live pane whose raw live word is `idle`, bucket `idle` (a `done` row is badged and
stays awake), no pane menu, background work or subagents, a turn marker that reads `done` with no background task (`bg`
exactly 0) and nothing scheduled (`crons` exactly 0; an older hook's marker, with no `crons`, holds) whose latest main
event is more than N ago (6 h; `$REG/hibernate-after-hours`, 1 to 168, overrides), no hold, no open run naming it as
worker or claimant in any non-terminal state, no claim, no outstanding mail, nobody with it open, not stranded,
swap-blocked, under a substrate fault or archived, and no `$REG/<id>.no-hibernate` (written by hand, or by `ccd keep-awake` on
the Overlord's body, its one writer in the tree). The sweep (`sleepLane.ts`,
every 5 minutes) logs a `ccrc-server: hibernate-shadow <id> idle=<h>h` line, at most once per session an hour, until the
operator ARMS it with `$REG/hibernate-live`; armed, on a box whose `ccd caps` lists `hibernate`, it composes `ccd
hibernate <id>` for at most three sessions a sweep, each on the coordination serialiser and the session's queue after
everything is read again there (D-5428); ccd's `session-busy` refusal is a quiet skip, one line per session an hour.
`$REG/hibernate-disabled` wins over everything. None of these markers has a writer in the tree. **Waking.** A sleeping
session's row carries `hibernatedAt` and stays bucket `dead`. Mail to it is gated `hibernated` (never `session-dead`,
and never counted toward a park): the mail lane wakes it with `ccd ensure`, at most once per session per 10 minutes,
oldest delivery first, and a kickoff, which is system mail, wakes its coordinator the same way. **Automatic wakes are
bounded fleet-wide** (`server/src/coord/wakeBudget.ts`): at most two in any 60 s; the rest stay outstanding under the
same gate. A wake somebody asked for — `POST /api/sessions/:id/ensure`, a dispatch resuming its worker — is never
refused but counts in the window. A manual swap refuses a sleeping row `409 hibernated`; `GET /api/peers` answers it
deliverable, with `hibernatedAt`; the reclaim door treats a sleeping claimant as alive; a sleeping main checkout stays
out of the archived fold. **The presence contract:** beside the visible claim that suppresses pushes, every
`/ws/session/:id` connection holds an *open* claim, stamped at connect and by every frame, visible or hidden, believed
for `VIEWER_OPEN_TTL_MS` (10 minutes) and dropped at close; the PWA's heartbeat now beats while hidden too
(`visible:false`, which leaves notifications as they were), and for that long after a server start every session counts
as viewed.

**The automatic roll (D-7452 to D-7454; D-8276).** An idle session is restarted onto the node's current Overlord
release and the newest Claude Code build its lane reaches, its conversation resumed, so a new release, new skill text
or a new build reaches it. Since the operator's ruling of 2026-11-10 (D-8276, reversing the 2026-10-29 coordinators-only rule) that
is every idle session, whatever its role. It is **behind** when its Claude Code process started (the live file's
`startedAt`) before the node's current install completed (`~/.ccrc/installed`'s modification time), or when a restart
would move it onto a newer Claude Code build: it runs an older build than the fleet's newest AND than the newest an
awake session on its own lane runs (`claudeBuildOf`'s `reach`, `shared/claudeVersion.ts`). A restart does not reach
the fleet's newest build: the launcher picks the lane's own recorded build first (binary-lifecycle spec §2.2), so a
session whose lane runs nothing newer is never rolled for the build, and a session already rolled for its lane's
reach is not rolled for it again (in this server process). It is rolled when it passes hibernation's gate at a 90-minute quiet window (`autoRollVerdict`,
`server/src/coord/rollTarget.ts`). It is skipped, by name, when hibernation is armed and will take it within 30 minutes
(the wake brings the release), when its live status moved in the last 10 minutes (`compacting`), or when it carries
`$REG/<id>.no-roll` (`.no-hibernate` does not stop a roll; it only means hibernation is never due). `ccd keep-awake` is
the one writer of both markers in the tree, on the Overlord's body: it writes the stamp `keep-awake v1`, and `off` removes
only a marker holding exactly that stamp. The renewal's fresh start (`ccd hibernate --roll --fresh`) passes a `.no-roll`
holding exactly that stamp, and nothing else; a plain `--roll` refuses every `.no-roll`, a dangling link included. When
its route record carries an ordered account list (`acctorder`, written only for the Overlord), that fresh start also
picks the account it wakes on, last in its re-measure (`_fresh_pick_to`, `ccd/lib/long-lived.sh`): the first listed
account under 70% load that serves its class, then for a Fable class the same on Opus, then the least loaded, else its
current account; when none can take it, it refuses at exit 3 with `unplaced` and stops nothing, and a proven move writes
one `swap` journal row (reason `fresh-pick`) and never `home`. A
`touch` keeps the stamp, so an operator opts the Overlord's body out by writing other bytes into the marker. Under the
`Coordinators only` setting a session that is not a coordinator (an unreadable `.child` counts as a child) is never
rolled, and picks the release up when it next starts for another reason. The act is a row of the
sleep executor (`server/src/rollLane.ts`) and ONE ccd verb, `ccd hibernate --roll` (D-7458): ccd re-measures, sleeps
the session and wakes it at once, for at most one session a sweep, on the serialiser and the session's queue, behind
the wake budget as an automatic wake, and only on a box whose `ccd caps` lists `hibernate-roll`. ccd's refusal (a draft
in the input, `esc to interrupt`, an attached terminal, `.no-roll`) is a skip, and nothing is woken; a failed wake
exits 4 (`roll-wake-failed`) after ccd puts the session back to sleep (hibernated, unit stopped, the wake's `.woke`
stamp put back), so mail or an open screen wakes it; a failed wake ccd cannot put back to sleep (its `.hibernated`
could not be written again) exits 5 (`roll-wake-unrestored`) and journals `not restored` with the session to check; a
call cut short, never answered or with an unmeasured ending journals `outcome unknown` and names the session to check. Every skip is a `ccrc-server:
roll-skip <id>: <reason>` line. **Settings › Automation › Roll idle sessions** (`GET`/`POST /api/coord/roll-idle`, one
`roll_settings` row) is `Every idle session` (`all`, the default; the migration's seed, never written by an operator,
reads as it), `Coordinators only` or `Off`, and the card counts the sessions behind the fleet's newest build,
separating the ones a roll can move from the ones their lane holds. Each fleet card wears a quiet `cc .296 behind`
marker while its session is behind (its title says whether a roll reaches a newer build), and the session header
names every measured build. `$REG/hibernate-disabled` stops it too. `ccrc update`'s supervisor sweep is unchanged: it
restarts supervisors, never Claude Code.

**Landing order (landing-order wave 1).** Every merge of `main` into a branch restarts that branch's
CI, so a session absorbs `main` only on a licence. Worker clause 16 names four, each read after one
`git fetch origin`: the branch conflicts —
`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD` exits 1 with a tree id on its
first line (exit 0 is clean; any other answer is unmeasured and licenses nothing); a required check on
its PR is red while `main` passes the same tests, measured by re-running the failing test files on a
clean checkout of `origin/HEAD` in scratch (a red that `main` shows too is reported once as `main-red`
and left alone); a `fix-round` mail from the coordinator names the PR ejected from the landing line,
or next to land in a strict-protection repository; or a `conflict-sync:` mail from the coordinator
names the PR and a base commit for a conflict the coordinator measured, and the worker's own probe of
that commit agrees. The first two license at most one absorption per PR. The fourth licenses one
absorption of exactly the named commit per mail, before the wave-done of the round the worker is in. An
absorption is `git merge` and nothing else — never a rebase, a force-push, or GitHub's branch
update by any route (its button, `gh pr update-branch`, the API) — and a conflict in a
`# ccrc:generated` stamp line (the session hook's generated region carries one; `ccd/ccd` does not) is never hand-resolved:
take either side of that one line, resolve every other hunk as the source it is, then run
`~/.local/bin/ccrc restamp <file>`. `ccrc restamp` re-stamps a stamped file and refuses, file
untouched, one with no marker, a symlink, a generator's own output, or `ccd/ccd` (its stamp is written at install time; see Contributing). Coordinator
clause 15 is the other half: the coordinator never calls `update-branch` by any route, never writes a
repository's rulesets, branch protection, merge-method settings, auto-merge setting or `allow_update_branch`, sends a
rebase-check only on a conflict it has measured, and commits programme-ledger documents on its own
ledger PR, never inside a feature PR. The session hook carries the rule to every session, and is the
only place a session that loads no Overlord skill sees it: a `Bash` call that merges, pulls or rebases
`main`, `origin/main` or `origin/HEAD` into the current branch, or names GitHub's branch update
(`gh pr update-branch`, its REST route, its GraphQL mutation), draws the **landing advisory** as
`additionalContext` — advice, never a deny; the call runs either way, and the pattern's known misses
are listed in the hook's own header (`server/test/session-hook-sync-advisory.test.ts`).
`python3 deploy/measure-landing.py <subcommand>` is the programme's read-only instrument.

**Ledger documents are edited on a ledger branch only (D-6926).** Shared files under
`docs/superpowers/programs/` and `docs/superpowers/plans/` were the largest single cause of sync
conflicts, so `.github/ci/ledger-guard.mjs` (its own `ledger guard` job, so an error there never skips the
test jobs; tested in
`server/test/ci-ledger-guard.test.ts`) fails a pull request that MODIFIES, DELETES or RENAMES AWAY an existing
file there unless its head branch is `ledger/<programme>` (the name is this guard's own convention: no earlier
ledger-branch name existed). A pull request ADDS a per-task note instead,
`docs/superpowers/programs/<programme>/<task-or-pr>.md`, and the coordinator folds the notes into the ledger in one
ledger pull request per wave. There is no `merge=union` driver: it silently corrupts a row edited in place. The
escape is a `Ledger-Edit: <D-TBD reason>` trailer on the pull request's HEAD commit (only the head commit's
trailers count, read with `git log -1 --format=%(trailers:key=Ledger-Edit,valueonly)`; a trailer on an earlier
commit does not), which passes and is written to the step summary. Its layout arm (D-8719) holds every branch,
ledger branches included, with no trailer escape, to the repo's review judge's layout: a file added, copied or
renamed in under `docs/superpowers/specs/` or `docs/superpowers/plans/` is a dated spec
(`YYYY-MM-DD-<slug>-design.md`, or its `-design.promise-ids.json`) or a dated plan (`YYYY-MM-DD-<slug>.md`),
directly in that directory. The
guard skips with a notice on a shallow checkout and on a merge-queue run. It runs in enforce mode
(`LEDGER_GUARD_MODE: enforce` in `ci.yml`), so a violation of either arm fails the check.

**The native merge queue (landing-order wave 2).** On a project whose `main` ruleset requires
GitHub's merge queue — measured before each landing, never remembered — a producer lands before its
run closes. Once its review is clean, the coordinator advances the run to `merging`, waits for
`gh pr checks <pr> --required` to pass (gh arms auto-merge, rather than queueing, a PR whose required
checks have not), enqueues from its own session with
`gh pr merge <pr> --match-head-commit <handoffCommit>` — never `--squash`, never `--admin`, a queue being the case the admin-merge door (below) refuses — and reads
the queue entry back. The run waits at `merging`, holding its child, so a PR still in the queue is
never reclaimed out from under it, and closes only once the PR reads MERGED at `handoffCommit`. The
server reports how the queue answered: `ccd pr-state --project` makes one GraphQL read per repository
per sweep (the newest open PRs and the most recently merged, under its own 4 s timeout) and stamps
each line with an additive `queue` word — `queued`, `dequeued`, `landed`, `none`, or `unmeasured`
when the read failed or the PR is outside its windows, which costs no row — and `queueAt`. GitHub
records a removal with reason `merged` at every successful queue merge, within a second of the merge,
either side; that removal reads `landed`, never `dequeued`, and, while the PR is open, a removal for
any other reason, or none, reads `dequeued` on the first sweep that sees it (landing-order wave 3d). The
landing lane, `sweepLanding` (every decision in the pure `server/src/coord/landing.ts`), mails the
coordinator of the open run naming that workspace a `status` mail from `operator`: `merged:#<n>` when
the PR merges while its run waits at `merging`, asking for the merge proof before the close; or
`dequeued:#<n>@<time>` when the queue removed it without landing — GitHub does not re-enqueue —
naming the queue's own `merge_group` CI run as the place to read why, plus a `⤺ dequeued` feed
record. Each notice goes out once; a restart repeats neither, and since wave 3d it does not repeat
the merged lane's `✓ merged` feed record either while that record is still in the archive (one written
before wave 3d whose run has closed since is repeated once, at the deploy). Beside it runs the checks
lane, `sweepLandingChecks` (stage 1 of PR landing in Overlord; its own beat, never inside the PR sweep, and every
decision in `server/src/coord/landing.ts`): for each run at `merging` whose advance recorded an episode
(`merging-at:<head>:<pr>:<mode>`), it reads the PR's required checks with `ccd pr-landing` (one read-only call
per project, at most 16 sessions each, every 30 s while a check is unsettled or red and every 120 s
otherwise) and, in `live` mode, mails the coordinator `checks:#<pr>:<episode>.<generation>:<word>@<head7>`
once per edge — `green`, `red`, `stuck` (still unsettled, or red with nothing after it, 45 minutes on),
`moved` (the PR head changed) or `left` (closed, draft or no longer bound) — each a `run_events` row written
with its mail in one transaction, so a restart repeats none. In `shadow` mode, the default until an operator
creates `landing-checks-live`, it writes the same rows as `landing-shadow:` and mails nothing;
`landing-disabled` stops every read and edge, and only a live episode's stuck bound still goes. The lane
merges nothing, writes no branch and touches no merge queue. `ci.yml` answers
`merge_group` and runs
what a pull request runs. **Workers never merge**: the session hook denies `gh pr merge` — `--auto`,
`--squash` and `--admin` included — at any command head it can parse (the admin-merge door, `ccd pr-admin-merge`, among them), after stripping quoted text,
comments and heredoc bodies the way bash reads them, to any session whose hold names a programme wave
or whose workspace carries the child marker; a coordinator whose own workspace carries either is
refused like a worker and is sent to the operator's shell. The deny is a contract, not a wall: what it
cannot parse (`bash -c "…"`, a quoted command word, a variable or alias, a path-spelled wrapper, and
the rest) is listed in the hook's header, and a jq failure or a hook timeout fails it open
(`server/test/session-hook-merge-deny.test.ts`). This tree changes no repository setting: requiring
the queue is the operator's act.

**The landing line (landing-order stage 5).** `GET /api/landing?project=<p>` (a session or the box token since wave 5j-a, D-9048, and open
while sign-in is dark, like every dual-credential read; `ccrc-api landing show --project <p>`) is the coordinator's read of one project's
line before it enqueues, and the console's: the entries still in the line (`pinned`, `ejected`,
`unknown`) — the PR, its `pinnedSha` (the head the line
pinned when the run entered `merging`, which the coordinator requires to equal the head it binds and passes to
`--match-head-commit`), its `handoffCommit`, its state and its ejections — and, with `&pr=<n>` (`--pr <n>`), that PR's entry in any
state, `entriesScope` saying which of the two the answer is; beside them the
operator pause (the stored flag) and the main-red hold (`mainRedHold`, and `order.paused`), which the read recomputes from the stored flag and the
watcher's latest control snapshot, with the same pure transition the radar lane applies and without writing it, and the order the server's decider computes on that read; the line is paused
while either flag is set, except that a dependency-eligible `fixesMain` head already selected is not paused by the main-red hold alone (D-8625). An entry leaves the line `landed` when GitHub reads its PR merged (a merge train's proved landing included), with a head other than
the pinned one kept in its `detail`, or `closed` when GitHub reads it closed unmerged, reads it closed with the train label while its train record was read and did not prove the landing (`train-unproven`, D-9112), or says no such PR exists. The landed reader
(at most ten entries a sweep, oldest first) marks it, and a work run's `done` close marks it `landed` when GitHub reads the PR
MERGED (a merge train's landing is left to the landed reader, which carries the train facts); a verified pin re-pins a `closed`
entry only when its projection is readable and carries no quarantine marker (D-8626). A project the line has never seen answers no entries and both flags off. The line's authority (no-run creation evidence,
order edges, `fixesMain`, setter attribution, and since wave 5j the operator's pause of the line and withdrawals of entries) is
journalled in `~/.ccrc/landing.log`, which a restored `coord.db` leaves in
place (no backup copies it) and which the server replays before it serves anything. Replay never fabricates a measured pin or a
current run association: a project whose projection is missing or whose binding evidence contradicts is reported as unmeasured
and held, and invalid history refuses startup. An uncertain journal append or landing database commit fences every landing read
and write, an advance's pin and its retreat from `merging` and a landing's mark included: the failing call answers 503 with
`mayApply: true` (the write may or may not have reached the line) and a `recovery` word, and every later one answers
`landing-fenced` with that word. An uncertain apply is named beside the append and the commit (`landing-db-apply`, as
`landing-db-commit`, with `mayApply: true`), because the land arm answers the same words. After a `restart` fence the database
handle is closed, so a later call that reads the database before the landing guard (the advance route reads the run first) fails
on the closed handle instead of answering `landing-fenced`. That closed handle is why a `restart` fence can leave later non-landing route reads failing too. Landing reads and writes are all fenced alike, and the
read answers a `binding` (`inert`, `held` with a reason, or `ready` for the selected head), decided on that read, never stored. A `replay`
fence and a `restart` fence alike clear only when the server restarts: the replay is the only thing that reopens the line, and only
the boot calls it, so there is no retry timer and nothing reopens the line while the server runs; a restart whose replay refuses
does not start. A retreat refused `landing-projection-unreadable` (its projection does not read, whether its pin names the
episode's head or another) answers `recovery: 'repair'` (D-8627) and is not cured by a restart, because replay writes no projection other than
the operator's withdrawal (D-9046) and so repairs none: the run
stays at `merging` and goes to the operator, and this build has no repair route for it. `POST /api/landing/entries` and `POST /api/landing/order` (box token and measured
`byId`/`byUuid` attribution, `ccrc-api landing entries|order --json -`) record an entry and its order edges; the attributed `byId` is
the setter, and an omitted `afterIds` or `fixesMain` keeps its value while an explicit `[]` or `false` clears it. Since wave 5j the
operator has two session-only doors on the line (D-9049), with no box token and no `ccrc-api` verb: `POST /api/landing/pause`
(`{project, paused}`) pauses or resumes one project's line, and `POST /api/landing/withdraw` (`{project, pr, pinnedAt}`, the pin
time the console read) withdraws one entry that is not terminal, with a notice to its coordinator and to the coordinator of each
entry whose order names it directly, where one is recorded and reads; the answer names anyone who could not be told. Both are
journalled, and both work while sign-in is dark, recording `flag-off`. Neither chooses, reorders or brings forward the head: an
order edge to a withdrawn entry stays outstanding, so its dependant waits, named in the read's `order.waits` with each target's
entry id and PR, until a session declares its order again without that entry, which the feed records whoever does it, or the
entry re-enters at its run's next verified pin and then lands or is closed; a run-less entry cannot re-enter (D-9047). Since wave 5k
the console draws the line on the fleet screen's project card, only for a project whose line has an open entry or the operator's
pause: each open entry by pull request in the read's order, which one is next to land, what waits and on which withdrawn entry, and
why the line is paused. It reads `GET /api/landing` for every known project, at once when the list of projects changes, every 60
seconds, when the page is shown again and after each door's answer (D-9108). A read that fails is shown only over a line already
drawn, as not read again (D-9109). Pause and resume are one tap; a withdrawal is a sheet that sends the pin time of the entry it
shows, and then names who was told and who could not be.

The main-red hold has one writer: a fresh, same-base `main-health` measurement applied through the radar lane. A next-to-land mail
is sent once per exact episode, base and recipient; it tells a coordinator to re-read the line and is not merge permission. A
held-head mail (D-9159) is sent once per entry, pin, episode, base and recipient when the binding holds on the head entry's own
conflict with the base, as the radar measured it; it tells that entry's coordinator to re-read the line and measure; the server
ejects nothing. The landed reader retires bounded damaged rows on fresh terminal evidence. One trap: a project that opts out (its `lander` removed)
while main is red keeps the stored `mainRedHold` set, and the read keeps showing it (an absent marker is no evidence, so the recomputation
keeps the stored value, and `order.paused` stays set for main-red while the `binding` reads `inert`), until it opts back in and a green
measurement clears it.

**The bypass deny (landing-order wave 2b).** The deny stands whole after D-8124, which adds one gated door beside it ("The admin-merge door", below). A second question, asked of every session after the worker
deny's and with its text unchanged, closes the two ways past the queue that the worker deny leaves open:
the hook refuses `gh pr merge … --admin`, and a `gh api` call that reaches a merge (the pulls merge
endpoint, the repository `merges` endpoint, and the `mergePullRequest`, `enqueuePullRequest`,
`enablePullRequestAutoMerge` and `mergeBranch` mutations), in any session, held or not, coordinator
included. It is the same arm, the same single `jq` and the same strip: once the stripped text holds a real
`gh … pr … merge` head or `gh … api` head (the second head grammar is derived from the first's text, so the
two cannot drift), the verdict is read from the raw command, quotes included. That wide reading is on purpose
and its cost is named in the reason: a command that holds a real head beside an unrelated `--admin` or
mutation word (a merge, then a `git commit -m "never --admin"`, in one command) is refused, so run them as
separate commands. For the `gh api` half the raw text is first read quote-free (`'`, `"` and `\` removed), so
`merge""PullRequest` and `pulls/"$n"/merge` are words and paths, and a merge path counts under either of two
segment readings, one up to the next blank or `/` and one up to the next `/` or separator; the second reads
`pulls/$(…)/merge` and `pulls/$((42|0))/merge` as paths, at the cost that `gh api repos/o/r/pulls/42 -f
body=docs/merge` is refused too (pass the body as a file). Any method is refused, a `GET` of a merge path
included, because a text-read exemption is defeated by a later `-X PUT`; `gh pr view <n> --json
state,mergedAt` answers the same question. Text with no such head passes, so a commit message, a PR body or a
mail that names these words is untouched, and so does everything the coordinator runs to land: the
`--match-head-commit <sha>` enqueue, `--disable-auto` and every read of the landing verdict. Over the
2048-byte parse cap the hook cannot parse, so an over-cap command whose raw text reads as an admin merge or a
`gh api` merge is refused in every session, prose included, with a reason that gives both byte counts; send a
long body as a file (`--body-file`) or split the command. What it does not read is listed, not closed, in the
hook header's `WHAT PASSES UNPARSED` list, each class pinned by a LISTED-pass case: a query or body read from
a file, a word or path assembled at run time, a variable or quoted command word, a `gh alias`, the head
grammar's own classes (`xargs`, `bash -c`, `eval`, a leading redirection, a path-spelled wrapper), an
encoded, doubled-slash or case-variant merge path, a mutation word written with JSON `\u` escapes, a word
broken by quotes before the prefilter sees it, a quoted or backticked `api` word, a `.` or `..` path
segment, another HTTP client handed gh's credential (`curl` with `gh auth token`), a write of the base
branch's rules or protection that removes the queue, and the ways to move `main` that are not merges (a ref
`PATCH`, the `updateRef` family of mutations, `git push` to a protected branch), which are out of scope. It is
a contract the fleet honours, not a wall, and a jq failure or a hook timeout fails it open.

One narrow allowance exists (D-7249). The operator may create, by hand, a regular file at
`$REG/admin-merge-allowed/<project>` (a dotless registry subdirectory, so no registry glob sees it; nothing in
this tree writes it, and its content is never read). For a session of that project, read from its own
`$REG/<id>.project` with no fallback to the session id, a `.project` that is absent, unreadable, empty or
off-class, and an allowance that is a symlink or not a regular file, each read as not allowed, and the
allowance lifts only the admin half, only for a command in a fixed grammar and only under the
cap: exactly one admin merge of a PR named by number, optionally with `--match-head-commit <40 hex>`,
`--squash`, `--merge`, `--rebase`, `--delete-branch` or `-d`, single-spaced, with nothing before or after it. It
never lifts the `gh api` half, the over-cap reading or the worker deny. A repository `gh` resolves from
ambient state (a working directory left by an earlier call's `cd`, the checkout's remotes, the inherited
environment) is a listed pass under it. The break-glass door for everyone else is the operator's own shell,
which runs no hook, or GitHub's UI (R9).

**The admin-merge door (D-8124).** The hook above refuses every raw `gh pr merge … --admin` and `gh api` merge in every
session, and it still does. The operator ruled on 2026-11-09 that this blanket rule has one exception, for a case the
hook's text match cannot carry: a coordinator landing a PR in a repository where the fleet's GitHub identity is an
admin, when the only thing in the way is an approval the fleet cannot give (the landing verdict's `STOP
approval-missing`). Whether the identity is an admin, whether the base has a merge queue, whether the required checks
are green on this exact head, and whether a review requests changes are answers from GitHub that a regular expression
over a command line cannot read, so loosening the hook's match to let `--admin` through would trade a refusal for a
guess. The door is a `ccd` verb instead: `ccd pr-admin-merge --repo <owner/repo> --pr <n> --head <40-hex sha>`, run by
a coordinator from its own session. It runs `gh` itself, which no hook sees, and it makes every check before the one
merge it can make, cheapest and local first, refusing at the first that fails: the argument shapes; the setting
(`CCRC_ADMIN_MERGE`, below); that the caller is a coordinator (named by its tmux pane, with no child marker and no hold
that names a programme wave, read as the hook reads a hold). The caller and the switch come from the process, never from
the environment the command line sets: the pane is asked of the fleet's default tmux socket by path (`TMUX` and
`TMUX_TMPDIR` are ignored), the pane's own process must be this process or one of its ancestors (so a coordinator's pane id
typed on a worker's command line names a pane the worker is not in), the registry, the journal and `ccrc.env` are read
under the account's home from the password database (never `$HOME`), and `tmux`, `ps`, `id` and `getent` are found on a
fixed system `PATH`; that the fleet's GitHub identity holds admin on the
repository (`permissions.admin` of the repository read); that the PR is open, not a draft, and at the head named; that
it is a PR the fleet itself opened, from a branch of the repository: a fork PR (`isCrossRepository`) is `cross-repo`, and a
PR whose author is not the login the fleet's token belongs to (`GET /user`, compared without regard to case) is
`not-fleet-pr`, because the approval the door stands in for is the human gate against code nobody here wrote and an
outside contributor's PR with green CI must never reach it (no login is printed); that
the base branch has no merge queue, whether set by a ruleset's `merge_queue` rule, by GitHub's `mergeQueue` read for
the branch; that no review is in the changes-requested state; that every required check
(from rulesets and classic protection alike) passes on that head, a skipped or neutral conclusion counting as passing
exactly as GitHub and the landing verdict count it (the journal keeps the word, `lint:skipped`); that the base carries
none of the rules `--admin` would get past and the door cannot judge for itself. This fails closed: of a ruleset's
rule types only `pull_request`, `required_status_checks`, `required_linear_history`, `merge_queue` (refused earlier) and
the harmless `creation`, `deletion` and `non_fast_forward` pass, and any other (`workflows`, `code_scanning`,
`required_deployments`, `required_signatures`, `update`, the commit message and email patterns, the file path, extension
and size limits, or a type GitHub adds later) is named and refuses; so do classic signed commits, classic `lock_branch`
(a frozen branch) and conversation resolution in either; and, where strict up-to-date applies (a ruleset's `strict_required_status_checks_policy` or classic
`required_status_checks.strict`), that the head is not behind the base (a compare read); and that the repository allows
a merge method the door will use, a merge commit preferred and a squash only where the repository allows nothing else
(a rebase-only repository is refused, and so is one that allows a squash and a rebase but no merge commit). Just before the merge it reads the PR again (head, base, draft, state and decision; a base that is no longer the one the checks were judged against is `base-moved`, because the head pin does not pin the base), and runs `gh pr merge <n> -R <owner/repo> --admin
--<method> --match-head-commit <sha>`, so a push that lands after the checks cannot slip in; then it reads the PR back.
Its stdout is exactly one line. `MERGED <owner/repo>#<n> head=<sha> method=<m> merge=<oid> checks=<…>` (rc 0), or
`REFUSED <reason>: <detail>` (rc 2) with `<reason>` one of `setting-off`, `setting-unread`, `caller-unknown`,
`not-coordinator`, `unreadable`, `not-admin`, `not-open`, `draft`, `not-at-head`, `cross-repo`, `not-fleet-pr`, `merge-queue`,
`protection-unreadable`, `unenforced-rules`, `behind-base`, `changes-requested`, `checks-not-green`, `method-none`,
`rebase-only`, `squash-not-only`, `head-moved`, `base-moved`, `github-refused` or `unproven`; `unproven` means `gh` answered but the read-back does not show the merge at that head,
so it is reported and never retried. Every call that got past the argument shapes leaves one line in `$REG/swap.log`:
`admin-merge <who>: <owner/repo>#<n> head=<sha> method=<m> checks=<…> result=merged merge=<oid>`, or
`admin-merge-refused <who or ?>: <owner/repo>#<n> head=<sha> reason=<reason>`. The hook's worker deny covers the door as
it covers `gh pr merge`, so a worker is refused twice, by the hook and by the door's own caller check; a worker never
merges, as before. The bypass deny's reason now names the door, so a coordinator refused for a raw `--admin` is told
where the one allowed path is. **`CCRC_ADMIN_MERGE`** (`auto` or `off`, default `auto`; a value `ccd` cannot read or
use reads as `off`) is the fleet-wide switch, set in `ccrc.env` and shown by `overlord settings` and the console; no
per-repository list exists, since the identity's own admin permission is the list. **A repository with a merge queue
is never admin-merged**: the queue decides, so this repository, which lands through its queue, is never landed by the
door, and the CI paragraph's reasoning below (an admin merge skips the queue and lands on the fast run only) still
holds for it. The server never calls the door; it is a session verb, and `ccd pr-admin-merge` names no server argv.
The door does not tie the named repository, or the PR, to the caller's project or run (no per-PR record of what a
coordinator opened exists to tie it to), and does not read the landing line; the
coordinator skill reads the line first, as before every direct merge, and sends only `STOP approval-missing` to the
door. The older D-7249 allowance above is unchanged.

**Peers and claims (build 9).** Sessions that share a repository find each other and stake out paths
through the server — `ccd` never sees a claim. `GET /api/peers?of=<id>` (or `?project=<slug>`,
exactly one) lists the other fleet rows on that project, each with its lifecycle, deliverability,
hold and live claim (`intent`, `claimedPaths`), and returns `PEER_ETIQUETTE`, the peer rules, as
`etiquette`; `GET /api/lifecycle?session=<id>` is the history — the lifecycle journal, append-only
`$REG/.lifecycle/journal-*.ndjson` that `ccd` writes and its own purge cannot reach, mirrored into
`coord.db`, so it still answers after the workspace is gone. On an armed box these reads take a
session cookie or the box token. `POST /api/claims` (box token;
`{byId, byUuid, project, intent, paths, runId?}`) is advisory and all-or-nothing: at most 32
repo-relative paths (`.`, absolute and `..` paths are refused `bad-path`, because claiming the whole
repo is the wedge), overlap is an exact match or directory containment in either direction, and a
loss is `409 claim-conflict` naming every conflicting path, its holder, and a `mailHint` addressed to
that holder (`null` when the holder measures unable to take mail — escalate to the operator) — the
conflict is the address, not an obstacle. Re-posting the same paths renews the claim and restates
its `intent`, the line that stands in for a held workspace's frozen title. A claim writes nothing to
the registry: no hold, no verb. Its lease is 45 minutes, renewed on the watcher's tick while the holder
measures running (an unmeasurable registry reads as held), and no renewal moves its 8-hour hard cap. The one
exception (D-8395): a holder measured running that re-posts its paths in the last 45 minutes before the cap gets a new
claim with a fresh lease and cap, and the old row ends `rechained`. The new row's `chainedFrom` names the old one,
and the answer says `rechained: [{from, to}]`; a holder that is not running still lapses at the cap.
The holder ends it with `POST /api/claims/:id/release` (`403 not-owner` for anyone else); the
operator breaks one with `POST /api/claims/:id/break`, an ungated door, and the row survives as
`broken`. `GET /api/claims?project=<p>` reads the table — live rows by default, history with
`all=1` — and the fleet screen's Hot files strip renders live claims, read-only. Coordinator
clause 10 reads it before splitting a wave across workers; worker clause 11 claims before editing.
Peer mail (`runId: null`) is bounded at ingress: a repeat of an outstanding
`(fromId, toId, subject)` is `409 duplicate`, and a send past 3 outstanding per pair, or past 12
accepted sends per sender per hour, is `429 peer-quota`, whose `retry` says when it can go (`ack`: when the
recipient acks one; `time`: when the oldest leaves the hour). An invited reply is outside all three (#2726): a
`kind: answer` whose `inReplyTo` names the delivery of an unasked mail the recipient sent to the sender (never an
invited reply, never a mail to oneself), one per mail, recorded in `mail.answersMail` and holding no slot.

**The deviation ledger's allocator.** Plans record their departures as numbered `D-N` entries in one
global, monotonic namespace, and the numbers are ISSUED, never looked up. `POST /api/ledger/deviations`
(box token; `{project, count, title, byId?}`, `count` 1–100) mints a contiguous block — appended to
`~/.ccrc/ledger-alloc.log` before it is committed to `coord.db`, so a crash can skip a number but
never reissue one — and answers `201 {numbers, floor}`, `floor` being the next free number. The
coordinator allocates its programme's block once, at run-open, and names it in every brief
(coordinator clause 10); a worker never calls the allocator, and a session that cannot reach it
writes `D-TBD-<slug>` and reports — `server/test/dtbd.test.ts` reds any tracked file that carries a
concrete `D-TBD-` placeholder (the `<slug>` meta-form is exempt). A project's floor is seeded from
prose — the highest `D-<n>` anywhere in its `docs/superpowers/{plans,specs}`, plus `LEDGER_SEED_GAP`
(50) — by the watcher's sweep or on the first allocation, and only ever rises, so a number written
without being issued still raises the floor and seals its band (`409 not-seeded` when there is
nothing to seed from: the docs could not be read, or name no `D-<n>` at all).
`GET /api/ledger?project=<p>` (box token) is the read: the floor (`null` means not seeded, never 0) —
what the next allocation would mint, not a number anyone may take — and every allocation, one never
landed after seven days marked `stale`. A number defined on two branches is caught before the
merge: `git fetch origin main`, then
`cd server && ./node_modules/.bin/vitest run test/deviation-refs.test.ts`.

**The stall watch.** A watcher lane, `sweepStalls` (every 60 s, its verdict the
pure `server/src/coord/stall.ts`), looks at the worker of every active run. It
reads whose turn it is from the newest mail between the worker and anyone but
itself: the coordinator's after the worker's `question`, its `wave-done` or
`review-done` claim, or a `re stall-check: waiting` reply, and after a
coordinator mail whose subject begins `wait:`; the worker's otherwise. When the
ball is the worker's and its main loop has sat `idle` or `shell` for the quiet
time (2 h unless Settings sets another, 30 min to 12 h) with no mail either way, it mails the worker a `stall-check:` from `operator` (r1:
recorded, not pushed), whose body carries its own reply protocol and says who
is told next — no one, while escalation is unarmed; an hour on, with still no
worker mail, a `stall:` mail to the coordinator (r2, pushed `⚠ stall`); an hour
after that, one operator push, `⚠ stalled` (r3), which states when the check
and the report went out and whether the coordinator has mailed the worker
since. Each hour runs from the rung before. A worker that reads `busy` when a
rung falls due defers it, and that rung's hour then runs again from the live
file's next stamp; a restamp inside the hour (the worker's own turn after a
notice) does not re-time it, and neither does mail — worker mail opens a new
episode instead. r2 and r3 measure the silence from the episode's start: the
worker's own last mail on the run, a later coordinator `wait:`, dispatch, or
the run's latest return to an active state, none of which the watch's own
notices can move. A paused coordinator, a dead
one or none at all skips r2, and r3 says which. It holds — sends nothing — on
anything it could not measure (a live file with no timestamp included), a dead or restarting
worker, an open question, a harness dialog (one `⚠ stalled … (dialog)` push per dialog
after the quiet time), a usage limit (one `⚠ limit` push after 12.5 h) and a `busy`
worker. When the ball is the coordinator's it waits, and pushes `⚠ waiting`
once after 30 h with no mail on the run and no send-back. Every rung is written as a
`run_events` observation row before it is sent, so a restart never sends one
twice, and a run that has left the active states by then gets neither; the
watch never closes, reclaims or re-dispatches anything. Three markers in
`$REG` arm it, each touched and removed by hand on the fleet host and written
by nothing in the tree: `stall-watch-disabled` stops the lane; with no
`stall-watch-live` every rung is SHADOW (a `stall-shadow:` row and a
`ccrc-server: stall-watch shadow` log line, nothing sent); `stall-watch-live`
sends the notices addressed to the worker; `stall-watch-escalate` sends the
coordinator mails and the operator pushes too. A level chosen in Settings
(`/api/coord/stall-watch`) overrides the arming markers (`stall-watch-live`,
`stall-watch-escalate`, the wave-2 one below and the mail gate's busy pair), but
never `stall-watch-disabled`, `mail-disabled` or `mail-gate-strict`; the markers
still have no writer, and the choice lives in `coord.db`. The quiet clock restarts on ANY
mail to the worker on the run that is not the watch's own, so a session that
mails the worker there at least once per quiet time keeps r1 from ever falling due. Time
the run spends outside the active states is never charged to the worker: when
the coordinator moves it back into one (a send-back from `awaiting-review` to
`working`, say), the quiet clock, the episode and the coordinator's 30 h start
again from that move; the dialog and limit caps keep their clocks, which measure
the pane and the account, not the worker. The
guarantee that no box-token holder can keep a mail off the phone covers the
`re stall-check:` prefix only (a reply is kept off the phone only when it is
bound to a check); nothing limits who may mail the worker and so hold off the
ladder. Each `re stall-check: working` reply is worker mail, so it opens a new
episode: a worker in a long legitimate wait draws a check about once per quiet time, and
each one costs a worker turn and a coordinator turn. With
`stall-watch-w2-live` and a current turn marker (below), the threshold backs
off instead: each consecutive check answered only by `working` replies doubles
it, then doubles it again, never past 16 h, and any other mail from the worker resets it.
Shadow cannot show that cost, because in shadow no check is sent and no reply
comes back; once `stall-watch-live` is touched, the armed r1 rate per worker
per day is the number to watch. While `mail-disabled` stands, the lane holds
every rung that would send MAIL (hold `mail-disabled`): no check, no report
and no self-mail is queued. So the quiet ladder is silent while `mail-disabled`
stands: r1 never goes out, and nothing follows it. The lane's pushes (the caps
and wave 2's operator pushes) still fire, and shadow rows still count. When
`mail-disabled` is removed, the held rungs go out on the next sweep. Runbook:
to silence the lane's pushes as well, touch `stall-watch-disabled` beside
`mail-disabled`.

**What the skills do with the watch's mail.** The `ccrc-coordinator` skill's clause 16: a mail from
`operator` whose subject begins `stall:` is the watch reporting the worker, not the worker itself; it
wakes the coordinator, and answering it is not polling. The coordinator acks it, re-measures the run
and the worker's last mail, then acts once: it mails the worker a resume that names the worker's last
mail and what the worker owes; or, when the silence is its own because it told the worker to wait, it
mails the worker a subject beginning `wait:` that names what it waits for; or, when the worker is
dead or cannot be woken, it re-dispatches only a dead one and says in its turn's text for the
operator which case it found. A stall mail never licenses re-dispatching a live worker. It sends that
`wait:` unasked too, whenever it tells a `working` worker to wait, behind another run or programme or
until a time. The ball that `wait:` passes (above) is the coordinator's only until the next mail to
or from the worker: any but another coordinator `wait:`, or the worker's `question`, exact done claim
or waiting reply, hands it back. r2's own body carries the act-once instruction (a resume, a `wait:`, or a
re-dispatch of a dead worker only), as r1's carries the reply protocol, so neither waits on a skill reaching a
home. The unasked `wait:` and the ball rule are the clause's alone: they reach a coordinator only once the
skill's installer has run against its home. The `ccrc-worker` skill's clause 17: a
worker ends a turn only on a wake it can name — a mail it sent that asks for an
answer, a background agent or workflow its own main thread launched that has not
yet reported, or a structured ask. A background shell or Monitor is never that
wake, because it has no deadline and may never report; nor is an agent whose
completion says it may resume on its own, because a task a subagent started
reports to that subagent. A restart kills every background task. With none of
those standing, the worker mails the coordinator what it did and what wakes it
next before the turn ends.

**The stall watch, wave 2.** The session hook also keeps a turn marker per
session, `$REG/<id>.turn.json`, written on the main thread only: an event that
carries a subagent's `agent_id` never touches it. It reads `working` from a
turn's first event, `done` at its Stop (with the Stop's background-task count,
kinds and ids), and `failed` at a `StopFailure` (with the API error's token),
and it keeps the times of the last consecutive provider failures (`failAts`).
Every SessionStart but a `clear` or `compact` records the restart, and its lost
lists name only what that restart cut short: the background tasks the last
`done` turn left running. The lane reads the marker, the raw hookstate and the
live file. That is at most three agent reads per worker per sweep, because the
pane pid and the registry uuid are the ones the tick already measured. A marker
older than the live process reads stale and counts for nothing. A fourth stall
marker, `stall-watch-w2-live`, touched and removed by hand and written by
nothing in the tree, lets the wave-2 arms send. It does not arm them alone: as
in wave 1, a notice to the session itself also needs `stall-watch-live`, and a
mail to a coordinator or a push to the operator needs `stall-watch-escalate`
as well; without those, an arm still records only shadow. Without
`stall-watch-w2-live`, each arm records only a
`stall-shadow:` row (for a session on no run, one `ccrc-server: stall-watch
shadow` line), and the ladder above stays wave 1's, with one cost: an arm that
fires in shadow takes that sweep while it records its row. Three arms can so
defer a wave-1 rung by one sweep, once per the arm's own key: marker
unreadable (ahead of every wave-1 rung and cap), coordinator deaf (ahead of the
`⚠ waiting` cap) and frozen (ahead of that cap too). The arms:
- **dead**: a worker whose lifecycle reads `orphan` or `never-started`, or whose
  registry row is gone, for 10 min. It draws a `stall: … dead:` mail to its
  coordinator, or a push when coordination is paused or no one claims the run.
  A deliberate stop (`stopped`) holds.
- **frozen**: the marker reads `working`, the live word `busy`, and there has
  been no hook event for 60 min. A `stall: … frozen:` mail, sent the same way.
- **coordinator deaf**: the worker's `question`, `wave-done` or `review-done` to
  its coordinator is still unacked 1 h after its first delivery (once the mail sweep has replayed it, 1 h after its estimated first delivery, `deliveredAt` less one replay interval per replay, never before it was queued), or 5 h after it was queued while it is still queued behind the gate (a row parked before delivery counts from its queue). One `⚠ coordinator deaf` push.
- **mail stuck**: a delivery still queued 1.2 h after its recipient went idle
  (a live word of `idle` or `shell`, or a current marker reading `done` or `failed`; under a live `busy`
  the gate holds mail by design unless `mail-gate-busy` is armed and `mail-gate-strict` is absent (strict wins over busy), so that clock then starts 4 h after the Stop),
  or refused `registry-unmeasurable` for 1.2 h. One `⚠ mail stuck` push per delivery.
- **marker unreadable**: a worker's or coordinator's marker that could not be
  read or parsed for 1 h. One `⚠ marker` push.
- **orphaned**, on any registry row, a run coordinator's included, not only run
  workers: a restart that lost background tasks, with the session `idle` or
  `shell` for 15 min and the restart within 24 h. One `orphaned:` mail to the
  session itself, then a `⚠ orphaned` push if that mail is still unacked 30 min
  later.
- **orphaned**, on run workers and coordinators: a background subagent,
  workflow or shell that ended without waking the session, now idle 10 min. One
  `orphaned:` mail to it.
- **failed**: a turn that ended on an API error at least 10 min ago, the pane
  reading `idle` or `shell`, and no more than about 22 h ago (the 24 h mail
  read less the 2 h repeat window), so a repeat is never re-read as a first
  failure.
  - A provider error (`server_error`, `overloaded`) is not this arm's: the
    provider-failure ladder below owns it, and no coordinator is told.
  - A retry-class error (`max_output_tokens`, `unknown`) draws a `failed:` mail
    to the session, and a second within 2 h goes to the coordinator.
  - A request-class error (`invalid_request`, `model_not_found`) goes to the
    coordinator at once.
  - Those two reach the operator as a `⚠ failed` push instead when the failing
    session is itself a coordinator, the run has no claimant, or coordination
    is paused.
  - An account-class error holds, because the limit and swap machinery owns it.
  - A token this build does not know holds with one `ccrc-server: stall-watch
    unknown StopFailure` line. It is never guessed into a self-wake.

**A session on a failing provider moves by itself**, the last rung of the
provider-failure ladder below (`ccd/ccd#_watchdog_provider`, in the fleet limit
watchdog's pass). On the third counted failure since its last move, still owed,
it goes to another lane by itself: the limit rescue's act, with the
arm `provider`, and no key is sent. Every gate of a rescue stands (the pool side,
the class, `<lane>-disabled`, measured room, the 15 minutes after a move, do not
bounce, three moves a pass), never one class down, and never a lane that is marked
failing, one of a provider with two marked lanes, or one the session's measured
context does not fit. A lane with a good turn since the first failure comes first,
then another provider, then an unproved lane of its own. It waits for a running
turn, background work, a dialog, a question and unsent text in the box, at the
decision and again at the act. With no lane it stays, the nudges go on, and
`~/.cc-sessions/<id>.provwait` (an epoch) says since when, until a good turn or a
move. It raises no notice. `ovd swap`, `ccd swap-self` and `ovd prefer` are never
held by any of it, and `CCRC_LIMIT_WATCHDOG_MIN=0` stops it.

**The provider-failure ladder** (`server/src/coord/providerRetry.ts`, run inside
the stall watch's pass by `server/src/providerRetryLane.ts`). Any live session
whose turn ended on a provider error is told to continue by itself: a worker, a
reviewer, a coordinator, the designated Overlord, or a session of the
operator's own. One mail to the session, typed as one line (`Your turn ended on
a provider error; continue where you stopped.`), falls due 1 minute after the
first consecutive failure, 4 after the second and 15 after the third and every
later one. One that started no turn is repeated 15 minutes after it landed, and
two are never out at once. What is owed is the marker's `failAts`, which a real
Stop and a `clear` empty and a restart carries, so a restart that relabels the
marker `done` silences nothing; the 22 h cutoff does not apply. It does not
nudge a running turn, an open dialog or question, a session with no pane, one
that is stopped, hibernated or archived, one held by a usage limit, or anything
it could not measure. A person's unsent text in the box is refused, not stashed:
nothing is typed, and the mail waits for the box. A queued nudge the session has
moved past is taken back. No coordinator is asked to mend a provider, and a
worker that owes a retry holds the quiet ladder, so none is mailed `stall:`
about it. When three sessions owe a retry on one provider (the Anthropic lanes,
the Codex lanes, or any other lane by itself) within 10 minutes, or one session has
got past none of its failures for an hour, one notice with
no session goes to the operator, and one record-only row says when none has owed
one for 10 minutes; the standing outages are kept in
`~/.ccrc/provider-outages.json`, so a restart repeats no notice. It ships armed
and has no marker of its own: `stall-watch-disabled`, a level of Off or Log only
chosen in Settings, and `mail-disabled` each stop it.

While a session owes a retry the console says so (`FleetSession.providerRetry`,
optional; computed by the same pass, off the ladder's own schedule, and left out
of a row whose turn runs now): `Provider overloaded, retrying 14:52` or `Provider
error, retrying 14:52` by the token, in the viewer's own time, `retrying now` past
the due time, and `retry waiting`, with no time, while a question, a dialog, a
usage limit or a nudge the mail lane has not typed (unsent text in the box) holds
it. The words (`pwa/src/fleet/providerRetryWords.ts`) take the place of the row's
and the session header's status word, of the `stalled` marker, and of `turn
failed` and `quiet` on a run; a row that waits on you keeps its word, and its
header says both.

The `orphaned:` and `failed:` mails are class `self-wake`: recorded, never
pushed, and they move neither the quiet clock nor the episode. With a current
marker, r2 no longer waits a flat hour. It follows at the first of:
- the worker's next turn ends after the check was delivered, with no background
  subagent or workflow still running and no mail from it;
- two of its background tasks end without waking it;
- the check sits undelivered for 2 h;
- 3 h after r1, which the check's own body now names.

r3 follows r2 by an hour. The new holds are:
- 5 min after a restart that cut a turn short;
- while delegated work still produces hook events (within 30 min, for 4 h at
  most);
- for the orphaned and failed arms, a harness dialog on the session's pane
  (`dialogPending`), which no self-mail gets past (mail stuck still reports);
- the ones named above.

A coordinator's notices are run-less: they are keyed on the mail's own subject
and on in-memory latches, never on the run it claims, so they can never stand
in for its worker's. Three things live in memory only, so a server restart
re-times or repeats them:
- the 10 min before a worker counts as dead;
- the hour before a marker counts as unreadable;
- the run-less operator pushes' latch: `⚠ orphaned` from any session but a run
  worker, and a coordinator's `⚠ mail stuck`, `⚠ marker` and `⚠ failed`. Every
  server restart, and every time its row leaves the registry and returns, while one still stands pushes it again (`⚠ orphaned` up to 24 h after its restart, `⚠ failed` up to
  22 h, `⚠ mail stuck` while its delivery stays queued, up to 24 h, `⚠ marker` re-keyed each time); the tag keeps one tray
  entry, but the phone alerts again, and each repeat is one more feed row.

The two clocks above also restart when more than two and a half sweeps (150 s)
pass with no judged sweep: a `stall-watch-disabled` window, unreadable
candidates or an unlistable tick. So a duration nobody watched is never counted.
One missed sweep keeps them, and so does a slow sweep: the gap runs from one
judged sweep's end to the next one's start.

The lane reads a session's mail from the last 24 h only, except a run worker's
mail on its own runs, which it reads whatever its age (a coordinator's read
names no run). So a delivery to a coordinator, or a worker's non-run delivery,
queued more than 24 h ago is outside mail-stuck's read: it was reported inside
that window, and after a server restart it is not reported again. Runbook:
hand-classify 48 h of wave-2 `stall-shadow:` rows and `stall-watch shadow`
lines before touching `stall-watch-w2-live` (a run-less line ends `key <n>`, and a restart or a registry flap repeats it, so count one per session, arm, rung and key; `⚠ marker`'s key re-times); `rm` it to go back to wave 1's
ladder while Settings follows the fleet box's files; otherwise lower the level
in Settings, or on the fleet box touch `mail-gate-strict` (busy delivery) or
`stall-watch-disabled` (the whole lane).
`overlord uninstall` leaves `stall-watch-w2-live`, `mail-gate-busy` and
`mail-gate-busy-shadow` in place, as it leaves every other operator switch.

**The stall watch, coordinator blocked.** The mail gate holds mail for a session
that cannot take it now, so a held coordinator holds every child's question,
status and done claim. A coordinator (a claimant of an active run with no child
marker) with mail the server still holds for 30 min (a delivery still `queued`,
timed from its queue time; a delivered mail's gated replay never counts),
whatever word it reads, draws one `⚠ coordinator blocked` push per episode
(D-6942). The push names the reason in
plain words: waiting on you (an open question: a `waiting` word or a pending
dialog), with the child mails queued behind it; held behind a background
workflow (`busy` over a finished turn); its own long busy stretch (`busy` with a
turn); busy with its turn state unreadable; or idle but not receiving mail
(input text or an account limit). A word it cannot name still flags, worded as
unreadable, so no word silences it. It names how many items are held, the oldest
and its age, and which of its run workers sent them. A busy or waiting stretch
of 60 min, or a held mail 2 h old, raises one `(escalated)` push in the same
episode. An episode runs while any mail to the coordinator stays held, so once
everything goes through, new held mail is a new episode. It is a wave-1 arm, so
it follows the Stall watch level with no marker of its own: Alert and above
push, Log only and Check record one run-less `stall-watch shadow` line. It only
reports: it never types into the pane, interrupts, kills or reroutes. The
episode and the push latch are in memory like the other run-less pushes, so a
server restart while the episode stands pushes it once more. The thresholds and
their measured basis are in `COORD_BLOCKED_HELD_MS`'s comment in
`server/src/coord/stall.ts`.

**The honest boundary.** The coordinator acts through this server's HTTP
API — one recorded chokepoint for every irreversible act (dispatch, close,
mail) — and that chokepoint is what makes the caps and the pause file real
controls rather than suggestions. But raw ccd remains physically possible:
every session on the fleet host shares one UNIX user, ccd has no caller
auth, and any session can already run any verb directly. Nothing
server-side stops that. The single recorded chokepoint is a contract the
coordinator's skill honors, not a wall the OS enforces — the same "identity
is attribution, not authentication" stance the mail bus already states for
who a message claims to be from.

### Graph layer (graphify)

**graphify** keeps one AST-derived knowledge graph fresh per **repository** on the fleet host (graph revision 2):
built from the repository's main line in Overlord's graph store and shared by every tree of the repository through one
ignored link, `<tree>/graphify-out`.
`overlord install`/`update` provision it in six role-gated steps (a server box has no rostered wrapper
homes to graph, so all six skip there): an **engine**, a ccrc-owned venv at
`~/.ccrc/graphify-venv` (`pip install graphifyy==$GRAPHIFY_PIN`, the single-definition pin in
`ccd/ccrc`, resolved everywhere by absolute path rather than `command -v` — a shared box's
`/usr/local/bin/graphify` can be a root-owned symlink an unprivileged install can neither update nor
remove); a **skill**, assembled from the *installed package* — unlike the coordinator/worker
skills, it has no vendored tree — into every rostered account's skills directory; the **read-rule
removal** (below), which takes back what D-1243 wrote into each rostered home's `CLAUDE.md`; the
**default noise list**, Overlord's own footprint converged to
`~/.ccrc/graph-noise/_default.list`; **excludes**, `graphify-out/`, `graphify-out` (no slash: the slash-only line
does not ignore a symlink, so without it `git status` lists the link and `git worktree remove` refuses the tree) and
`.graphifyignore` converged into each tree's common-dir `info/exclude` through `_graph_exclude_common`, the one writer
the sweep calls too, after which the step creates the graph store's root and its `.ccrc-graph-store` marker through
`_gr_store_init` (D-7360; a root it refuses, such as a non-empty directory without the marker, is a WARN, never a failed
install); and **legacy hooks off** — the old per-repo graphify git
hooks are removed if wholly graphify-generated, left in place and reported if they chain other
content. (`server/test/ccrc-install-*.test.ts` pins that sequence, and
`ccrc-install-graphify.test.ts` pins this paragraph's count against it — the enumeration went stale
for two deviations before that guard existed.)

**Reading the graph, which is a separate problem from keeping it fresh.** Everything above serves
the WRITE path, and for three deviations nothing served the read path at all: measured across the
five rostered homes, the rule "for codebase questions, run `graphify query` first" appeared in
**none** of them. D-1243's answer was graphify's own packaged block, `always_on/claude-md.md`,
appended to every rostered home's config-dir `CLAUDE.md` between ccrc's markers — and **D-1245
retired it**, because it was wrong on two counts. That block is written for a PROJECT file ("This
project has a knowledge graph at graphify-out/"), so account-wide it asserted that of every project
the account opens, including the trees the sweep refuses; and the file is the *operator's*, not
Overlord's, which is the sole reason every one of D-1244's six data-loss classes existed at all.
Measured over the one day since it was deployed (2026-09-01, measured 2026-09-02): 109
`query`/`path`/`explain` calls across 4 corpora, 103 of them in the one repository whose *project*
`CLAUDE.md` had carried graphify's block since July, and zero in ccrc-pwa — the busiest project on
the fleet, with five fresh graphs. (The block's own week-shaped window is a different row of the
spec's table — 265 calls across 11 corpora over the last 7 days, ccrc-pwa **zero** in both.)
`_inst_graph_always_on_off` now takes the block back, reusing D-1244's own hardened census:
whole-line markers, exactly one well-ordered pair or the file is left alone, symlinks resolved (and
SKIPPED when they cannot be), the file's own mode preserved, backed up before every write. Anything
else is *left in place; remove by hand*, counted, and reported as a degraded step. It is
`_inst_graph_hooks_off`'s shape and stays in the tree the same way. What replaced it — starting with
the `SessionStart` card that tells a session to run `graphify query` before it greps — is below.

**What replaced it: four mechanisms, each in an artifact Overlord owns outright.** The rule D-1245 states
is that the read side lives only where Overlord owns the file it is written in, and that its effect is
*measured* rather than asserted.

- **The graph card (R1).** On `SessionStart` — every source, `compact` included, because compaction is
  exactly when a session loses what it knew — `ccd/session-hook.sh` prints one JSON object on stdout:
  `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"…"}}`. The card is
  measured for *that session's tree* (`cwd` from the payload, `$REG/<id>.workdir` as the fallback):
  node count, the commit the graph was built at, how that commit stands to `HEAD`, and the
  engine/pin pair — sessions were measured querying 0.9.9 graphs with an unversioned July build, and
  that drift is otherwise invisible until a query fails strangely. Every clause is omitted rather than
  guessed when its read does not answer. Freshness is **content first, then ancestry** (D-1368,
  D-1353). CONTENT decides first: a graph whose `built^{tree}` equals `HEAD^{tree}` describes this
  tree exactly, so it is `fresh` however its commit stands to `HEAD` — a squash merge rewrites the
  commit and keeps every byte — and that is printed as `fresh — same content as HEAD` when the
  built commit is not `HEAD` itself, a qualifier on the state rather than a state of its own, so a
  reader can tell "built here" from "built elsewhere, same bytes" while still branching on the one
  word. Only when the trees DIFFER does ancestry decide, and there it is **ancestry, not
  distance**: the card says `fresh`, `N commits behind HEAD`, `not an ancestor of HEAD` — the graph
  was built on a tree this session cannot reach, so it describes code the session does not have —
  or `freshness unmeasured`, which is said out loud rather than left silent, because a card that
  names a sha and then says nothing about it reads as neutral. That is the card of a tree whose `graphify-out` is
  still a real per-tree directory. A **linked tree** (graph revision 2, D-7351) is measured off the published
  build's `meta.json`, read through its link: the card says the graph is *the graph of this repository's main at*
  its commit, how long ago it was refreshed, how many commits main has moved since (`GM_MAIN_MOVED`), and how many
  files this tree differs from it in, naming this branch's own changed files first (at most
  `CCRC_GRAPH_CARD_DIFF_LIST_MAX`, the rest as a count) so the session reads those directly; the gate's thresholds
  come from the store's `settings.json`, which the sweep rewrites every pass, since a session never reads
  `ccrc.env`. No `graph.json` prints **nothing**, except that when `~/.ccrc/graph-sweep.json`'s last pass carries a
  `repos[]` row for this tree's repository (matched by the realpath of its git common dir, so every worktree and the
  main checkout share it) with a reason, the sweep's own outcome and reason are printed instead, clipped to 400
  characters (it is repo-controlled text off an engine's stderr).
  `built_at_commit` is the last key of an 8 MB `graph.json`, so it is read with `tail -c 4096`, never
  by parsing the file; the node count comes off `GRAPH_REPORT.md`'s summary line with `head -c 4096`,
  because neither the census nor `manifest.json` carries one (D-1246); the freshness pair are git ref
  reads. **Stdout is this card on `SessionStart` — with the compaction card appended
  to it on the `compact` source alone (R8, below) — and on a `PreToolUse` at most one of: the search
  gate's deny on a gated call (R5, below), the worker merge deny on a `gh pr merge` from a session whose
  hold names a programme wave or whose workspace carries the child marker (the landing-order rule, "The native merge queue" above: the
  coordinator merges, workers never do; a speed bump on that one verb, not a wall — the bypass deny
  (landing-order wave 2b, "The native merge queue" above) answers every session's `--admin` merge and `gh api`
  merge in the same reason slot, with the worker deny's reason first), the role-skill deny on a `Skill` call from a subagent (a payload with a non-empty
  `agent_id`) that names `ccrc-worker`, `ccrc-reviewer`, `ccrc-coordinator` or `ccrc-overlord`, exactly or behind one
  `<namespace>:` prefix, with the name read as Claude Code reads it (trimmed of JavaScript's `trim` set,
  then ONE leading `/` stripped, so ` ccrc-worker` and `/ccrc-worker` are the worker skill) (D-4934: those
  four skills make whoever loads them act as the session, and a
  subagent cannot be the session; any other skill, and the main thread, pass; a speed bump, since the
  `SKILL.md` files stay readable), the Read nudge's `additionalContext` on a nudged call (R6,
  below), or the landing advisory's on a sync of main — a deny supersedes any advice built for the same
  call, and neither the merge deny nor the role-skill deny replaces another deny — and empty on every other event**, because
  a stdout JSON on `PreToolUse` is read as this hook having something to say about the call, and it
  says nothing there unless it does. The card, the search deny and the nudge are pinned in both
  directions by `server/test/session-hook.test.ts`, the advisory by
  `server/test/session-hook-sync-advisory.test.ts`, the merge deny by
  `server/test/session-hook-merge-deny.test.ts`, the role-skill deny by
  `server/test/session-hook-role-skill-deny.test.ts`.
- **Worker clause 12 (R2).** `ccd/worker-skill/SKILL.md` now carries twenty-two clauses (thirteen at R2; routing slice 2 added 14 and 15, landing-order wave 1 added 16, the stall watch added 17, the temp-root clause added 18, the workflow rule added 19, the push-once rule added 20, the work-state rule added 21, the container rule added 22), pinned verbatim: a
  workspace with a `graphify-out/graph.json` takes a codebase question to `graphify query` before
  `grep`, **weighted by the card's freshness word** — only `fresh` licenses taking an answer as read,
  and every other word makes a query answer a lead to verify by opening the file it names — and never
  runs `graphify update` or any build in the workspace, because a session-side build holds the worker
  at `working` for minutes and wedges the next dispatch `worker-busy`.
- **The engine on `PATH` (R3).** `_inst_graphify_engine` converges `~/.local/bin/graphify` onto
  `~/.ccrc/graphify-venv/bin/graphify`: written when absent, left alone when it already resolves into
  the venv, and backed up (`.pre-ccrc-<UTC>`, `cmd_wrappers`' own discipline) and repointed by an
  atomic rename when what is there is a pip console-script shim — matched **by content**, through a
  symlink as readily as directly, so the `pipx` layout is a shim like any other (D-1351). Anything
  else is **refused with a remedy** and counted as a degraded step: a hand-written launcher is the
  operator's, and a link this box cannot resolve is *unmeasured*, never *unequal* (D-1348, D-1352).
  `/usr/local/bin/graphify` is never touched. Doctor's own `graphify-path` check owns the same
  question from the other side and **FAILs** (it does not warn) when nothing on `PATH` answers
  `graphify`, when there is no pinned engine to compare against, or when `command -v graphify`
  resolves anywhere but the venv — the wrong build's answers are indistinguishable from the right
  build's. A box with no usable `realpath` **SKIPs**: the two halves must agree that an unresolvable
  pair is unmeasured, or a box neither of them could measure gets two different verdicts (D-1350).
- **The number (R4).** The hook increments `graphQueries` in the hookstate it already writes, on a
  `PostToolUse` whose `Bash` command runs `graphify query`/`path`/`explain`, by name or by path, and
  whose output is a real answer (D-8046): a line that starts as graphify starts one. A failed call
  that still exits 0 (`graphify query x | head` with no engine on `PATH`, `No matching nodes found.`)
  counts for nothing and opens nothing. Builds do not count — this measures reads. It is carried the way `subagents` is, reset on any `SessionStart` that is not a
  `resume` (D-1248) and kept across `resume` and `compact`. `server/src/hookstate.ts` is its one reader
  on the server side and keeps **`null` (no field — an older hook) apart from `0` (measured none)**; it
  rides `FleetSession.graphQueries` additively (no `FLEET_PROTO` bump) and renders as a `graph N` chip
  on the fleet card and on the run board's worker row, both reading it through the single tolerant
  reader `graphReadCount` in `shared/api.ts` — an older server omits the field, and a row that reported
  nothing must not paint as one that reported (D-1251). The server never reads
  `~/.cache/graphify-queries.log`: it is not under the agent whitelist and this design adds no read
  root.

**The search gate (R5).** The `PreToolUse` speed bump — one deny on a session's first `Grep` in a
tree with a fresh graph and a `graphQueries` of 0 — was **declined** on 2026-09-02 and **built** on
2026-09-05 by operator ruling, on R4's own number (**D-1613**). The decline stands as the history
that ruling reversed, and its three grounds were good ones: `PreToolUse` fires for subagents, which
never saw the card; a deny path would be the first thing in the hook that can wedge a turn; and R4
is what makes adoption measurable, so a gate belongs *after* the number says the card and the clause
did not move it, not before there is a number. The number was taken two days after the read side
deployed and recorded as D-1613 in
`docs/superpowers/plans/2026-09-02-graphify-read-side-ccrc-level.md`'s `## Deviations found`: 4
graph queries fleet-wide over 3 corpora, and of 18 live sessions 10 carried `graphQueries` 0, two
carried 1, one carried 2 and five carried nothing at all. The card and clause 12 had moved nothing
the counter could see, so the ask became a deny — and each of the three grounds is answered by the
mechanism rather than by prose.

**What it gates:** `Grep`, `Glob`, and a `Bash` command that *heads* with a search — `rg`, `grep`,
`egrep`, `fgrep`, `ugrep`, `ag`, `ack`, `find`, `fd` or `git grep`, after at most one `cd … &&`
prefix and any run of `FOO=bar` assignments. A search at the *tail* of a pipeline
(`vitest run | grep Tests`) filters output this session already produced and is not a codebase
question, so it is not gated; `Read` is not gated either, because a named file is not a question;
and `graphify` itself is never gated — the gate must not stand between a session and the one command
that opens it.

**When it is armed — all five, or the hook prints nothing and the call proceeds:** the operator's
kill-switch `~/.ccrc/graph-gate-off` is absent; the session's tree carries a `graphify-out/graph.json`
whose stamp the card's own `tail` read accepts; that graph reads `fresh`, `fresh — same content as
HEAD`, or at most 10 commits behind `HEAD` (further behind, `not an ancestor of HEAD` and `freshness
unmeasured` do **not** gate — the card has already told that session its graph is stale, and gating
on it would be enforcing a bad answer); `graphQueries` is 0; and `graphGateDenials` is under 3. The
`SessionStart` card says which of the two it will be, and says it only where the gate is really
armed: a card promising a deny that never comes teaches the session to ignore the card.

The deny is the one shape `PreToolUse` defines — a `permissionDecision` of `deny` with a reason —
and the reason is the card's own vocabulary plus the act: this tree has a knowledge graph (node
count and freshness word), this session has no answer from it yet, search opens after one graph
query that answers (`query`, `path` and `explain` each spelled out, each carrying
`PATH="$HOME/.local/bin:$PATH"` so the line runs whatever `PATH` the session has; the source-read nudge
says it the same way, D-8046), and *Denial k of 3; after 3 the gate opens anyway.* **Everything else fails open, and so does the bound.** An unreadable hookstate, a
missing `jq`, an unresolvable tree, an unparseable stamp, a graph that is not there: no stdout, and
the call proceeds. Three denials without a query and the fourth search passes — a session that
cannot run `Bash` at all is never wedged by a hook it has no way to satisfy — and a denial is
counted only when its JSON could be built, and *said* only once it is counted: the envelope is built
in the arm and printed after the hookstate write lands, because a deny the next event cannot see
reads `Denial 1 of 3` forever on a registry that will not take the write, and the one query that
would open the gate is lost by the same failed write (D-1689, measured before the fix). What the gate
cannot tell is bounded and recorded rather than fixed (D-1690): it measures the tree named by the
call's `cwd`, not the directory a `cd` inside a `Bash` command will land in; `find … -delete` heads
with `find`; and two subagents denied in the same instant can each count the same denial once. All
three stop at three. Nothing but a gated call in an armed session pays for any of it: every other
event, and every other tool call, costs the two integers the hook already had in hand.

`graphGateDenials` rides beside `graphQueries` in the same hookstate and through its own single
tolerant reader (`null`, an older hook, is never folded into `0`), resets with it on any
`SessionStart` that is not a `resume` — so a dispatched worker meets the gate once per wave, and a
`/clear` by hand re-arms it — and reaches the board additively on `FleetSession`: the `graph N` chip
reads `graph N · gated k` when k > 0, and only then, because a measured `gated 0` is the ordinary
state of a session that queried first and a suffix on every healthy row would bury the rows where
the gate actually fired. `overlord doctor`'s `graphify` line carries `gate on` or `gate off (operator
file $HOME/.ccrc/graph-gate-off)`, whatever else that check has to report. The kill-switch is the
operator's, nothing in this tree writes it, and it needs neither a deploy nor a token:
`touch ~/.ccrc/graph-gate-off` opens every search on the box, `rm` closes them again —
`$REG/coordinator-paused`'s own shape, a convention with a speed bump. The gate's own reading —
denials beside queries — was taken on 2026-09-08 and is recorded under D-1613 in the same ledger: 17
denials across 9 sessions, all 9 of which queried afterwards, and none of D-1690's recorded cases
observed to have cost anything (the series carries counters, not commands, so that is an absence of
observation, not a proof).

**The Read nudge (R6).** The gate leaves `Read` alone — a named file is not a question — so a session
can navigate file by file and never meet it, and the operator's ruling of 2026-09-06 (**D-1745**)
closes that hole fleet-wide as a **nudge, not a deny**: a `Read` is never denied, in any state the
gate can be in, because `Edit` requires a prior `Read` and denying one would charge every session
told to fix a named file one denial before its first edit. What made the hole worth closing is
D-1746's measurement of what graphify itself ships: its own project hooks nudge on `Read`, and 330 of
the 345 queries in the week before the read side shipped came from the seven projects where someone
had run its installer — four of them in untracked files a fresh clone or worktree does not carry —
while ccrc-pwa, with five fresh graphs and no such file, sat at zero.

**What is nudged:** a `Read` whose `file_path` ends in one of the 28 source and doc extensions
graphify 0.9.9 itself nudges on (`_HOOK_SOURCE_EXTS`, spelled once in the hook as
`GRAPH_NUDGE_READ_RE` and harvested by the suite rather than retyped, end-anchored and dot-prefixed
so `.json` can never match `.js`), and whose path carries no `graphify-out/` segment at any depth —
the card already sends that session to `GRAPH_REPORT.md` by name, and nudging the read it asked for
would have the two halves of one mechanism contradict each other. **When it is armed:** the gate's
own conditions 1–4, shared with it rather than copied — the kill-switch `~/.ccrc/graph-gate-off` is
absent, the tree carries a datable `graphify-out/graph.json`, freshness reads `fresh`, same-content
or at most 10 commits behind, and `graphQueries` is 0 — and *not* the fifth: there is **no bound and
no counter**, because advice spends no denial and stops the moment the session queries, so the
reading that measures it is R4's own, how soon `graphQueries` leaves 0 in a session that reads first.
The envelope is an `additionalContext` with no `permissionDecision`, so the call proceeds, and it
reads: *graphify: this tree has a knowledge graph (N nodes, <freshness>) and this session has not
queried it yet. Before reading files to orient, run: `graphify query "<your question in plain
words>"` (`graphify explain "<concept>"` for one concept). Reading a named file to edit it needs no
query.* It is printed from the deny's own print site, after the hookstate write lands (D-1689), so at
most one line ever leaves a `PreToolUse` — a `Read` is never gated and a `Grep`/`Glob`/`Bash` never
gets the Read nudge — and everything the gate fails open on, the nudge fails open on too. The card's armed
sentence now says both halves (*search tools … are gated, and source-file reads are nudged, until
this session's first graph query*), and the off-sentence and the doctor's `gate on` / `gate off` need
no second form, because `graph-gate-off` is one kill-switch for both.

graphify's own hooks are left exactly where they are and **coexist** (D-1746): `graphify hook-guard
search` and `graphify hook-guard read`, written into a project's `.claude/settings.json` by its
installer, nudge on every matching call, never block, never look at freshness, and reach only the
projects where someone ran that installer — vanishing from a fresh clone or worktree wherever that
file is untracked. Overlord's half is the fleet-wide one: it reaches every tree on the box with no
per-project act, it weighs the graph's freshness before it says anything, and it stops the moment the
session queries — until then the nudge rides every matching read and the deny at most three searches,
where graphify's keeps nudging for the life of the session (D-1797 corrected an earlier "once per
session" here that the mechanism never had).

**The two ccrc subjects (R7).** Two more subjects share the same `SessionStart` card, both fleet-registry
reads rather than graph reads: the co-tenant subject and the program subject. Neither narrates — each
says only what it measured — and both sit behind the same kill-switch and the same total clip, described
below.

The **co-tenant subject** counts other rows in `~/.cc-sessions` whose `.project` names this session's own
and whose `.supervised` heartbeat is inside `CCRC_FRESH_S` (120 s — a third copy of `SUPERVISED_FRESH_MS`,
outside every `single-definition` root because `ccd/` is not one of them). The rung is the heartbeat, never
`.archived` — the same ruling `server/src/coord/peers.ts` already made for the peers route (D9): one row
on this box has carried `.archived` for 33 days beside a 4-second-old heartbeat while the server still
calls it `deliverable:"yes"`, and a main checkout can never be archived at all, so an `.archived` filter
would both over- and under-count. It says *"ccrc: 2 other supervised rows name project `alpha`;
`~/.local/bin/ccrc-api peers list --of <id>` names them and returns the five peer rules"* (singular "row
names" at one), and it deliberately never says "live" — `_swap_beat` re-stamps `.supervised` through a
whole `cp -a` swap carry on purpose, and 6 of 16 rows have gone silent for 5 h while the server still reads
them `deliverable:"yes"` — or "share" — the 7 ccrc-pwa rows on this box resolve to 7 distinct workdirs on 6
distinct branches, sharing a registry string and not a byte on disk. A row whose own `.project` could not
be read still counts toward the total (fleet-scoped, not project-scoped: an unmeasurable row could belong
to any project and cannot be ruled out) and turns the count into "at least N" rather than dropping the
row or reporting an exact one; a lone row (`CT_N` of 0) is silence, never a "0 co-tenants" sentence. It
prescribes the client verb `peers list`, never the route — the 200 that route returns carries
`PEER_ETIQUETTE` verbatim, whose rule 0 is "claim before you edit" — so the card points at the authority
instead of paraphrasing it, and `claims-advisory.test.ts`'s FORBIDDEN scan stays green.

The **program subject** quotes `$REG/<id>.hold` bytes verbatim and never narrates: the server parses
the hold reason back nowhere (`run-routes.test.ts` scans `server/src` and `pwa/src` for a parser and
reds on one), `wave-lifecycle.md` forbids inferring a wave from it,
and the coordinator skill's own ban on inferring a role is pinned verbatim by its test — one program on
this box revised its own wave count four times (1/5 → 2/6 → 3/6 → 4/6 → 5/7 → 6/7 → 7/8 → 8/9), so "wave 3
of 6" would have been wrong four times over. The shape gate is the sanitiser too: a hold that fails its
own bounded form (`program:<slug> wave:N[/M][ run:R]`, capped at `CCRC_HOLD_MAX` = 127 — one under the
128-byte read cap, so refusing at 127 means every value this subject ever quotes was captured whole and
never a silently truncated prefix that could lose its ` run:` suffix in the cut) is unspeakable and the
subject is silent, same as an absent hold. Five distinct sentences cover what a **present** `.hold` can
mean — the first two are what the file's presence alone can say, the last three what its bytes say:

- **Unreadable** (exists, not a readable file): *"ccrc-program: this workspace is held and the hold's
  reason could not be read — `~/.cc-sessions/<id>.hold` exists but is not a readable file. Every other
  reader on this box treats that as HELD. If a program wave is running here,
  `~/.local/bin/ccrc-api runs list` is the only thing that can say so."*
- **Present and empty** (readable, and carrying no reason — `ccd ws-hold` refuses to write one that way, so
  a `touch` or a hand-edit did; this is the same shape `registry.ts` calls `HOLD_NO_REASON` and renders
  `<hold file is empty — no program named>`, and the same one `ws-rm`/`ws-reap` refuse on without reading a
  byte): *"ccrc-program: this workspace is held and the hold names no program — `~/.cc-sessions/<id>.hold`
  is present, readable, and carries no reason. … Every other reader on this box treats a present `.hold` as
  HELD."* It gets its own sentence rather than the unreadable one, whose "is not a readable file" would
  itself be false here, and rather than the silence it fell to before.
- **Archived but still held** (`cmd_ws_archive` does no registry `rm`, and the failed+archive close path
  releases nothing, so the bytes outlive the workspace): *"ccrc-program: this workspace is stamped ARCHIVED
  and still carries a claim — `~/.cc-sessions/<id>.hold` reads `<h>`. An archive does not clear a hold, so
  those bytes are the residue of a claim, not an assignment. Take that to the operator rather than starting
  a wave on it."*
- **Names no run** (no ` run:` suffix — a close claimed the workspace for its next wave, or a human wrote it
  by hand, no dispatch placed it): quotes the hold, says the bytes *"name a program and a wave — what the
  `ccrc-worker` skill is for"*, says *"It names NO run"*, and sends the session to
  `~/.local/bin/ccrc-api runs list` before acting on it.
- **Names a run**: quotes the hold, recommends the same skill, and adds where a brief would be listed
  (`~/.local/bin/ccrc-api mail list --to <id>`, noting an already-acked brief is not listed again) and the
  caveat that the hold can outlive the run that wrote it — whether that run is still open is answered only
  by `runs list`, never by this file.

  Neither sentence describes the skill's *internals*, and that is deliberate (D-1922): they used to call the
  hold the skill's "declared trigger" and to name the skill's "first read", and both were false — the
  declared trigger is `program:<slug> wave:N/M` **and** "you are not the session that opened the run", while
  the hook's gate accepts the `wave:N` shape `holdReason` writes when `waveOf === null` and cannot measure
  the second condition at all; and the skill's first read is `ccrc-api whoami`, with `mail list` appearing
  nowhere in it. A card that recommends a skill can be honest; one that describes it goes stale the moment
  the skill is edited.

One emitted string, two referents: the graphify subject measures the payload's `cwd`; the program subject
measures the tmux session id. A session that `cd`'d, or a second window opened on the same held id, makes
"this workspace" and "this tree" different subjects with no way for the reader to tell — so on
disagreement, or when the cwd could not be measured at all, the card drops the demonstrative and names the
workspace by path instead: *"the workspace `<id>` (`<workdir>`)"*. That path is gated exactly as the hold
bytes are, and for the same reason: `$REG/<id>.workdir` is registry text landing verbatim in a model's
context, in a file any session on this box can write, so it carries both a path-shaped `case` class
(`CCRC_WD_CLASS`, derived from `CCRC_PROJ_CLASS` with `/` prepended) and a length bound one under the
128-byte read cap (`CCRC_WD_MAX`, derived from `CCRC_ID_MAX` so the off-by-one is a mechanism and not a
number kept in step by hand). A path failing either is **unspeakable**: `wd` becomes empty, which restores
the plain demonstrative rather than asserting a disagreement the hook cannot measure. Without the length
bound a workdir longer than 128 characters that the cwd **equals exactly** came back truncated, compared
unequal, and made the card claim a directory disagreement that did not exist beside a path that did not
exist.

**One emit.** The three builders — `_hook_graph_card`, `_hook_hold_card`, `_hook_ccrc_card` — only set
text; nothing prints until the `SessionStart` arm joins whatever they set with one space
(`${CARD:+$CARD }`, appended only when a prior subject already put text in `$CARD`, so a lone subject
carries no leading or trailing space) and calls `_hook_emit_context` exactly once. A second
`additionalContext` envelope on the same event makes the harness's stdout parser throw — the caller returns
`{answer:{}}`, deleting every card fleet-wide, graphify's included, with a warning that blames a quoting
bug that does not exist. `_hook_emit_context` is also the one site that clips the assembled total:
`CARD_MAX_CHARS` (2400) is a different bound for a different job than the `<600` assertion elsewhere in the
suite, which taints one repo-controlled field alone (the graph sweep's refusal reason) and stays exactly as
it is; `CARD_MAX_CHARS` is the ceiling on graphify + hold + co-tenant + their two one-space joins together.
Since the compaction card landed (R8, below) it is the FIRST of two clips rather than the only one, and the
arithmetic below is untouched by that: `_hook_emit_context` takes an optional SECOND argument, clips the
standing subjects to `CARD_MAX_CHARS` exactly as before, clips that second subject to its own
`COMPACT_CARD_MAX_CHARS` (4000), and bounds the joined envelope by `CARD_TOTAL_MAX_CHARS` — DERIVED as
`CARD_MAX_CHARS + 1 + COMPACT_CARD_MAX_CHARS` (6401) and never a third budget kept in step by hand.
`CARD_MAX_CHARS` is still the only defence the ungated node count has, which is why it does not move.
It is argued from the **structural** worst case, not the live one: the worst combination measured on this
fleet is 593 + 592 + 176 + 2 = 1363, but the worst the code can produce with every gated field at its own
cap, re-measured end-to-end against a fixture HOME rather than hand-counted (2026-09-08, correcting the fix
wave's own arithmetic), is graphify 719 (a 12-digit node count, engine and pin each at their 64-byte
`head -c` cap, the longest freshness phrasing the code can produce — `fresh — same content as HEAD` — and
the armed-gate sentence present) + held case A **860** (a 127-character workdir, a 127-character hold whose
reason names a run — the longer of the two case-A sentences the code can emit — and a 40-character id,
**modelled**: `$id` carries a shape gate but no length bound and appears more than once across these
sentences, so this is an assumption and not a ceiling; the longest id live on this fleet on 2026-09-08 was 29,
`project-h-id-pad-keen-prairie`) + co-tenant 245 (a 64-character project and a two-digit count — `$CT_N`
is interpolated un-padded and the singular and plural halves are the same length, so the count's digits are
the whole of the difference: 244 / 245 / 246 at one, two and three digits, and the fleet's live shape is
two) + two joins = **1826**, not the fix wave's 1768 — its own 801 for held case A undercounted the true 860
by 59. Against 1800 that is **not** headroom: 1826 exceeds it by **26 characters**, and re-running the same
combination against a copy of this file with `CARD_MAX_CHARS=1800` clips the assembled card mid-word inside
the co-tenant sentence (`… returns the five peer rules.` cut to `… re`) — exactly the mid-word loss the join
order (graphify → hold → ccrc) was already named as risking. 1800 did not comfortably clear its own
structural worst case; it carried **negative** headroom against it, so the raise to 2400 closed a
silent-truncation risk rather than widening a comfortable margin. 2400 clears 1826 by **574 characters**
(about 31%) and is still under 10% of the neighboring `~/.cc-handoff/restore.sh` hook's own 24576-byte
`additionalContext` cap on this same compact event. It is a ceiling and never a budget to spend up to: the
node count is ungated (`grep -oE '[0-9]+ nodes'` is
unbounded repetition inside a 4096-byte head) and can exceed any bound on its own, which is why the clip
exists at all and why the number above only has to cover the fields that **are** gated. It is also what stands between an operator-controlled field and `jq`'s own `MAX_ARG_STRLEN`
(measured 131072 on the fleet host): past it the `jq -cn` exec fails, `_hook_emit_context` returns 1 having
printed nothing, and the hook prints nothing at all — deleting the graphify card too.

**The kill-switch.** `~/.ccrc/ccrc-card-off` is the operator's own file, the same shape as
`~/.ccrc/graph-gate-off`: touched by hand, in a directory Overlord owns and nothing in this tree writes,
releasable without a deploy and without a token. `_hook_hold_card` and
`_hook_ccrc_card` each check it first and return early; `_hook_graph_card` never consults it, so it
silences the two ccrc subjects only — the graphify card (and its own `graph-gate-off`-governed gate
sentence) is unaffected. (`$REG/coordinator-paused` is the same idea with one writer, `ccd coord-pause`,
behind the banner on `/runs`.)

**The two counters.** `ccrcPeerReads` and `ccrcClaims` ride in the same hookstate write the graph counters
use, carried the same way — reset on any `SessionStart` whose source is not `resume`, kept across `resume`
and `compact` — and read back by the same guarded jq fork, each behind its own `^[0-9]+$` degrade. Each
counts an act, not a client: `ccrcPeerReads` increments on a `PostToolUse` `Bash` command matching
`peers[[:space:]]+list`, `ccrcClaims` on one matching `claims[[:space:]]+take`, both anchored on the
**verb pair** and never on `ccrc-api` — the coordinator and worker skills set
`API="$HOME/.local/bin/ccrc-api"` and then call `"$API" peers list`, so a counter anchored on the client
name would score 0 against the exact spelling the fleet uses, and the hook reads the unexpanded command
text. `ccrcPeerReads` is the proximate act
the co-tenant card prescribes; `ccrcClaims` is the distal one that answer's own rule 0 prescribes next, and the one with
a durable server-side arbiter — counted apart because each answers a different question about adoption.
Unlike `graphQueries`/`graphGateDenials`, neither reaches `FleetSession` or any wire field:
`server/src/hookstate.ts` needs no change, because its reader validates named keys and returns an
object literal built from those names, with no key census — an unknown key is simply never looked at.
Both counters live only in the raw `~/.cc-sessions/<id>.hookstate.json` file on the fleet box:
hookstate-only, no server change, no PWA-visible chip.

**The compaction card and its journal (R8).** Compaction is the one moment a session loses what it knew,
which is why the graph card above is served on the `compact` source like any other. Since
`docs/superpowers/specs/2026-09-09-graphify-compaction-card-design.md` (Plan A) the hook does two more
things at that moment: it builds a SECOND card — the files this context was working in, with their symbols,
community and dependents read out of the same graph — and it MEASURES the compaction, writing one line to a
per-session journal. Three arms of `ccd/session-hook.sh` do it, and **none of them opens a new output
channel**: the card rides the one `additionalContext` envelope `SessionStart` already prints — the compact
arm calls `_hook_emit_context "$CARD" "$CARD_COMPACT"` (`ccd/session-hook.sh#@compact-arm-emit-call`), which appends the second
subject under its own `COMPACT_CARD_MAX_CHARS` ceiling (`ccd/session-hook.sh#@emit-context-compact-ceiling`) before the single `jq -cn` print (`ccd/session-hook.sh#@emit-context-print`) — and `PreCompact` and
`PostCompact` print nothing at all unless armed and scope main (only `PreCompact` can, and only with the steer print). `PreCompact` decides whose transcript is compacting and publishes the
working set, `SessionStart(compact)` serves the card once beside the graph card in that one envelope, and
`PostCompact` measures the summary and commits the journal line. No compaction MEASUREMENT reaches the server, the wire or
the PWA: there is no compaction field on `FleetSession`, no chip, and no hookstate cache. The one thing that
does cross is ccd's purge refusal vocabulary — `purge-refused`, `purge-incomplete` and
`purge-mechanism-absent` (`shared/api.ts#@purge-refusal-union`), each with an operator sentence of its own at `shared/api.ts#@lc-word-purge-refused`,
`shared/api.ts#@lc-word-purge-incomplete` and `shared/api.ts#@lc-word-purge-mechanism-absent`, which the session History tab renders through `lcRefusalWord`
(`pwa/src/session/HistoryTab.tsx#@history-refusal-import`, rendered at `pwa/src/session/HistoryTab.tsx#@history-refusal-render`). The journal is the whole deliverable, and reading it is a later
plan's job.

- **What lands on the fleet box.** Four dot-free registry files per session id, beside the
  `hookstate.json` above, and one dot-leading mutex: `~/.cc-sessions/<id>.compactset` (the working set
  `PreCompact` publishes, consumed by `PostCompact`), `<id>.compactcard` (the card itself — served ONCE and
  deleted), `<id>.compactions` (the journal `PostCompact` appends — it copies the existing file into a
  private stage, re-validates every line it already held and commits by rename, but it never interprets a
  record or derives state from one), `<id>.generation` (the row's authorization, below) and
  `.<id>.compactions.lock` (one permanent mutex per row, deliberately not slug residue). The helper that
  builds the card is plain node beside the hook,
  `~/.cc-sessions/compact-card.mjs`, installed by `deploy.sh`'s agent lane and by `overlord install`, backed up
  by `ccrc update` and removed by `overlord uninstall` — all four doors, so a box an operator believes is off
  Overlord really is.
- **Reading the journal.** It is JSONL: one complete JSON object per physical line, appended in order.
  Each record carries exactly SIXTEEN keys and no ordinal — a reader derives which compaction a line was
  from its physical position in the file, because a persisted counter under concurrent writers is derived
  state with a race of its own. The keys are the measurement (`at`, `chars`, `filesChars`, `fences`,
  `cited`, `setSize`), the verdict (`trigger`, `scope`, `served`, `steered`) and six provenance fields
  (`cwd`, `built`, `agent`, `transcript`, `parentLive`, `liveAgents`). `scope` is `main`, `subagent`,
  `ambiguous` or null: the hook answers `ambiguous` where it cannot tell whose transcript compacted rather
  than guessing, and a record it cannot vouch for carries ALL six provenance fields null rather than some
  of them — a partial list is refused outright and the line is never written. Every field is a fact about
  the transcript, so a journal can be audited offline against the transcripts themselves. Nothing in
  `server/src`, `agent/src`, `pwa/src` or `shared/` reads a `.compactions` file — measured — so `jq` over
  `~/.cc-sessions/<id>.compactions` on the fleet box is the whole reading interface there is today. The
  scope is SHIPPED SOURCE and the narrowing is the measurement, not a hedge: five files under `server/test`
  do read or name the artifact, so the wider claim is false where this one is true.
- **The lock and the generation.** Every compaction-lifecycle mutation runs under that one per-row mutex,
  which is published by a private `mktemp` source plus a POSIX hard link and is NEVER opened at its
  canonical pathname — each holder opens a verified private alias and re-checks the descriptor against the
  canonical inode before it mutates anything. `<id>.generation` is an immutable UUID minted when the row is
  created and exported into the pane's environment as `CCRC_SESSION_GENERATION`; an arm whose copy does not
  match the row's refuses. THREE states leave a pane without that copy — a row created before this shipped
  has no generation at all, a `_spawn_start` that loses the lock fails OPEN and spawns without exporting one
  rather than wedging a swap, and a box where `flock`, `mktemp` or `link` is off `PATH` cannot take the lock
  to read one. Any of the three leaves that pane's compaction lifecycle simply INERT until its next respawn.
  THE FIRST IS NOW REPAIRED BY THAT RESPAWN RATHER THAN MERELY OUTLIVED BY IT: `cmd_ensure` mints a missing generation before it spawns (`_reg_generation_init "$id"`, `ccd/ccd`), best effort and never fatal, because this is the supervisor's path and a verb that dies here leaves the session down. It had to be that verb — of the other three minting sites, `cmd_ws_add` and `cmd_start` are row CREATION, and the unit runs `ccd supervise`, which calls `cmd_ensure`; the third, `ws-restore`, mints for the archived row no supervisor reaches (D-2994). Measured before the fix, hours after the card first shipped here: 31 of 34 live rows carried no generation and no automatic path could give them one, so the sentence above promised a repair nothing performed.
  AND ALL THREE NOW SAY SO ON STDERR — the contended arm (`genrc == 1`) sits between an absent-or-invalid-generation arm and a mechanism-absent one. The silence this file recorded as a deferred `ccd/ccd` change is closed; the absence of the artifacts is still a signal, and no longer the only one.
- **What a purge does now.** `_reg_purge` takes the same mutex, so a row cannot be destroyed underneath a
  hook that is mid-transaction. It answers with THREE distinct statuses rather than a boolean — a pre-emit
  lock refusal (nothing deleted, no purge fact), a mechanism-absent refusal on a row that still holds a
  generation, and a post-emit removal failure, where the row IS destroyed, the purge fact IS journaled and
  the pathname that would not go is named. All five callers — `ws-rm`, `ws-reap`'s tail, `ws-gc --prune`'s
  dead-registry arm, `forget` and `ws-reclaim`'s tail — branch on the value. In practice: on a box with no
  usable `flock(1)`, `ws-rm`, `forget` and `ws-gc --prune` refuse a row that still holds a generation instead
  of racing it — the remedy is to re-run from a `PATH` where `flock` resolves — while a row with NO generation
  purges exactly as it did before, because no hook on it ever held one. `ws-reclaim`, a server-composed verb,
  reaches `_reg_purge` only as its last step, so every refusal it gets back — `purge-mechanism-absent` among
  them — is reported once the worktree and branch are gone and the clips and temp root gone or kept, never as an up-front
  refusal. `ws-add`, `ws-restore` and `ws-reap` keep the fail-closed refusals they already shipped.
- **Silence, and the kill-switch.** Every arm is silent by contract: a missing `flock`, an absent helper,
  an expired eight-second helper deadline or lock contention is a MISSED MEASUREMENT — no journal line —
  never a failed hook and never a word on stdout or stderr. `PreCompact` and `PostCompact` print nothing at
  all unless armed and scope main (only `PreCompact` can, and only with the steer print). The operator's off switch is `~/.ccrc/compact-card-off`, the same shape as `~/.ccrc/graph-gate-off`
  and `~/.ccrc/ccrc-card-off`: touched by hand, honoured by all three arms, no deploy and no token.

**The reading's instrument.** `~/.local/bin/graph-gate-snapshot` is the operator's own hourly carrier —
outside every checkout, no repo lane, no vitest — that reads the registry and every session's hookstate
file on the fleet host and rolls them into `~/.ccrc/graph-gate-readings.jsonl`: the graph gate's own
queries/denials, `nullPeerRead` (every row carrying no `ccrcPeerReads` field at all — its fall is what
proves the hook shipped), `heldN` and `coTenantN` among the roll-ups. It is the instrument the R4 and R7
adoption readings are taken from; nothing in this repository writes it, ships it, or tests it.

**The sweep.** `ccd-graph-sweep`, driven by `ccd-graph-sweep.timer` (`OnBootSec=5min`, `OnUnitInactiveSec=` rendered
from `CCRC_GRAPH_REFRESH_SECS`, default `15min`: the period is counted from the END of the previous pass, so passes
never run back to back, D-7876), builds **one graph per repository** (graph revision 2, D-7350). A
pass takes its own flock (a second entrant is `pass-locked`), then reads the pause file:
`touch ~/.ccrc/graph-sweep-paused` makes every pass `paused` before any fetch, store write or build, and nothing in
Overlord removes it — not the sweep, not `overlord install`/`update`, not `deploy.sh agent`, though those enable and start the
timer (D-7365); only you do, with `rm`. The pass then loads its library from the shipped tree (`ccd/ccrc`'s body and
`ccd/graph-resolve`, which owns the store, the repository key and the source ref) and reads the host's pressure (PSI
memory and cpu, `some avg10`, the reading `ccrc test` queues on): above `CCRC_GRAPH_PRESSURE_MAX` (default 60; 0 turns
it off) the pass ends `deferred-pressure` with the reading as its reason, in the census and the journal, before any
fetch, store write or build, and the timer tries again one period later; a run of deferred passes is one census entry
whose `deferrals` counts them, so the earlier passes' rows (and every repository's backoff) stay in the census. The
pause file is read first and wins. The pass then creates or checks the store
(`CCRC_GRAPH_STORE`, default `~/.ccrc/graphs`, always used as its realpath and refused inside `~/projects` or
`~/worktrees`), and groups every tree under `~/projects` and `~/worktrees` by the realpath of its git common dir: one
repository each, keyed `<basename of the main checkout>-<8 hex of the common dir's digest>`. Per repository it keeps a
ccrc-owned checkout of the main line (`CCRC_GRAPH_SOURCE_REF`, default `origin/HEAD`, then `origin/main`,
`origin/master` and the local default branch) inside the store, fetched at most every `CCRC_GRAPH_FETCH_SECS`, and
builds there when main has moved: up to `CCRC_GRAPH_BUDGET` builds a pass, repositories with no published build
first. Every build is a **full** build on this fleet (`CCRC_GRAPH_INCREMENTAL_MAX_FILES=0`, the box-wide default the
operator ruled after the measured one-day incremental gap of 10.26%, OA-GR2, D-7634), plus the safety-net rebuild every
`CCRC_GRAPH_FULL_REBUILD_SECS`; a repository whose full builds fail `CCRC_GRAPH_FULL_FAIL_MAX` times in a row waits
`CCRC_GRAPH_FAIL_BACKOFF_SECS` between attempts. A build runs through `ccd/graph-build`, the only caller of the engine,
inside `ccrc test --local --heavy` (the tests slice and its heavy queue: it waits at most `CCRC_GRAPH_SLOT_WAIT_SECS`
for a slot, runs at `nice` `CCRC_GRAPH_BUILD_NICE` with `CCRC_GRAPH_MAX_WORKERS` workers, and is stopped after
`CCRC_GRAPH_BUILD_TIMEOUT`), so the sweep's unit no longer carries the build's memory; the unit's own
`MemorySwapMax=512M` (D-7876) makes a sweep that reaches its `MemoryMax=6G` fail rather than swap without limit. A build is staged in
`<repo-key>/staging/`, checked (the corpus guard, and a graph that shrank by more than `CCRC_GRAPH_MAX_SHRINK_PCT` is
refused), and published read-only as `<repo-key>/builds/<commit12>-<pin>-<UTC time>/`; `current` then names it in one
rename, so a session never reads a half-written graph. The unit's `TimeoutStartSec=` is rendered as
`CCRC_GRAPH_BUDGET × (CCRC_GRAPH_SLOT_WAIT_SECS + CCRC_GRAPH_BUILD_TIMEOUT) + 600` (default 5400). After the builds,
each repository with a published build gets its exclude lines and one link per tree whose `graphify-out` is absent and
ignored (`git check-ignore -q graphify-out`): `<tree>/graphify-out -> <store>/<repo-key>/current`, absolute. That link,
and removing a stray `.graphifyignore` an old per-tree sweep generated, are the only writes the sweep makes under a
tree; `graphify update .` run through the link fails with `EACCES` and changes nothing shared, while
`graphify save-result` writes to `graphify-out/memory/`, which links to the repository's writable `memory/`. A
repository named in `CCRC_GRAPH_REPOS_EXCLUDE` gets no graph. The census, `~/.ccrc/graph-sweep.json`, keeps the last 10
passes; a pass status is one of `ok · paused · failed · probed-zero · no-trees-configured · pass-locked ·
deferred-pressure`, and `overlord doctor`'s graphify line names the last pass's status and duration, and the reason a
deferred one gives (D-7876); each pass
holds one `repos[]` row per repository with its outcome (`fresh · refreshed · rebuilt · skipped-budget ·
skipped-slots · skipped-backoff · refused-by-guard · refused-shrink · timed-out · oom-killed · failed · no-source ·
excluded`; `failed` names its `fail` class), the build's duration, peak memory and CPU, and each row is also printed
to the unit's journal as one `graph-sweep: row {json}` line (D-7357). At the end of the pass the sweep writes the
store's `settings.json` with the three read-side values (`CCRC_GRAPH_GATE_MAX_DIFF_PCT`, `CCRC_GRAPH_GATE_MAX_DENIALS`,
`CCRC_GRAPH_CARD_DIFF_LIST_MAX`) for the session hook. A change to `CCRC_GRAPH_REFRESH_SECS` or to a value in the
service's start timeout takes effect at the next `ccrc update` (or `deploy.sh agent`), which re-renders both units;
every other graph setting takes effect at the next pass.

**Noise lists.** Two sources, unioned, and they are not the same kind of thing.
`~/.ccrc/graph-noise/_default.list` is **Overlord's own**, converged by `overlord install` and shipped on
the agent deploy lane; it carries only Overlord's own footprint (`.claude/`, `.remember/`,
`.superpowers/`, `CLAUDE.local.md`), because the artifacts Overlord's skills write into every repo a
session touches were otherwise held against that repo by the corpus guard and refused its build for
ever. `~/.ccrc/graph-noise/<repo>.list` beside it is the **operator's**, and Overlord never writes it.
One path-glob per line; together they become the `.graphifyignore` the sweep generates in a repository's
checkout in the store, for its own builds.

The distinction between them decides every case where they would act differently: **a `<repo>.list`
is an instruction about one repo; the default is hygiene applied to repos that never asked.** So —

- A `!` (negation) line in **either** refuses the build outright. It would re-include something the
  real `.gitignore` excludes, and the sweep skips the tree rather than silently building past it.
  This one rule is symmetric: a negation is not an instruction anyone is entitled to.
- A tree that **commits its own `.graphifyignore`** refuses only when a `<repo>.list` exists (an
  instruction that cannot be honoured). With just the default in play the sweep stands down and
  measures anyway — otherwise shipping a default to every box would make that refusal universal.
- A **default** pattern is **withheld** when git says it would hide tracked content
  (`git ls-files -c -i -X`), and what was withheld is logged with the remedy named. `.graphifyignore`
  is a pure path filter that knows nothing about git, so without this a repo that commits `.claude/`
  or `.superpowers/` content would lose tracked nodes from its corpus — invisibly to the corpus
  guard, which measures corpus *minus* tracked — and graphify's shrink guard would then refuse the
  write, wedging the tree at `refused-shrink` on every pass. An **operator** pattern is honoured as
  written, tracked content included: that is the escape hatch, and the only one.
- **What git ignores AND the corpus actually picked up is derived into the same generated file**
  (D-1451, narrowed by D-1458). detect() reads `.gitignore` only along the ancestor chain from the
  VCS root **down to** the scan root, so a **nested** `.gitignore` below the root is never applied
  and its build artifacts entered the corpus untracked — refusing that tree for ever, with no remedy
  on the box (measured: project-k over `frontend/site-k/.astro/`, swift-harbor
  over `.husky/_/`). So the guard runs in two steps: write the noise patterns, run detect() **once**,
  and compute the breach (corpus ∖ tracked) it would refuse on. Then ask git whether each **breach**
  path is ignored (`git check-ignore --no-index -z --stdin`, one call, NUL-framed so a non-ASCII or
  backslash-bearing name round-trips raw; `--no-index` because git otherwise drops an input the index
  matches **as a pathspec**, i.e. a filename carrying a metacharacter), and derive one entry per
  ignored one — the path itself, anchored at the tree root with a leading `/`, or the **collapsed
  directory** containing it when git's `--directory` census names one, so a whole ignored tree costs
  one line. Only if something was derived is it appended and detect() run a **second** time.
  D-1451..D-1453 derived git's WHOLE ignored census instead, and the cost was measured and then
  accepted rather than removed: 308 entries on project-d, of which 22 covered a file detect would
  ingest at all — and on a 2000-file scratch fixture, 300 derived entries cost detect **43.3 s**
  against **1.4 s** with none, which is 1.4 s for a tree with no ignored files at all (D-1458). The
  second detect() is the one cost this shape ADDS, and it is measured too: on a tree that DOES derive
  the first run sees the ignored subtree unfiltered, so a 2000-file tree with a nested `.gitignore`
  over a 5000-file ignored subtree pays **4.4 s + 1.4 s** where the old shape paid one **1.4 s** run.
  That is **~+3 s**, paid exactly on the trees the derivation serves — a tree that derives nothing
  still runs detect() once — and bounded by the size of the nested-ignored subtree, not the corpus
  (the same subtree at 1000 files: 1.9 s).
  Uncapped, with the entry count logged in the pass output; every derived entry goes through the same
  `ls-files -c -i -X` probe as a default pattern, and a tree that owns a foreign `.graphifyignore`
  derives nothing — that file is not the sweep's to write. A filename carrying a glob metacharacter
  reads as a path to git and as a pattern to everyone else, and that seam is **three-way** (D-1453):
  the probe is `git ls-files -X`, i.e. wildmatch, where `*` does not cross a `/`; detect is
  `fnmatch`, where it does. So the probe alone cannot stand in for detect — a derived entry is made
  literal in BOTH dialects first (`*` → `[*]`, `?` → `[?]`, `[` → `[[]`), and the probe is the belt
  behind it; since D-1458 a withheld entry always means the tree is then refused over that path in
  the open, because it is only ever derived from something already in the corpus.

`overlord doctor`'s `graphify` check (SKIP on a server box) reads the engine version against the pin,
per-home skill drift, per-tree excludes, the census's last pass, and free space on the
graph root (`~/worktrees`, falling back to `~/projects`) — the same 2 GiB FAIL / 10 GiB WARN floors
`disk` uses over `$HOME`.

**Reclaiming space (O7).** A graph is regenerable and disposable. The store holds one checkout and at most
`CCRC_GRAPH_KEEP_BUILDS` published builds per repository; the sweep collects at the end of every pass, under
`ionice -c3`: a superseded build once it is beyond the keep count and older than `CCRC_GRAPH_BUILD_GRACE_SECS`, a
staging directory a crashed build left, `.trash/` entries older than the grace, and a repository's whole directory
(checkout, builds and saved results) once its source common dir is gone or it is excluded, for the grace. A tree's old
per-tree `graphify-out` directory is migrated, at most `CCRC_GRAPH_MIGRATE_BUDGET` trees a pass and only in a
repository with a published build: it must be ignored, its session idle (`CCRC_GRAPH_HOOKSTATE_FRESH_SECS` decides how
recent a hook state counts as busy), and hold only entries graphify writes; its `memory/` is kept under
`<repo-key>/memory/migrated-<tree-key>/`, the directory is moved to the store's `.trash/` (or removed in place on
another filesystem), and the link takes its place. Anything else is left alone and named in the row's
`migrate.refused`. `shared/lifecycle.ts` declares the six classes: `graph-repo-build`, `graph-repo-checkout`,
`graph-repo-memory`, `graph-staging`, `graph-tree-link` and `graph-sweep-census` (D-7354). `overlord uninstall` resolves the
store through the same settings and removes it **only** when it carries the `.ccrc-graph-store` marker, with the
`graphify-out` links under `~/projects` and `~/worktrees` that point into it; a store root without the marker is left
in place and named, and a link it cannot find dangles harmlessly, since it is ignored.

**Bumping the pin.** Edit `GRAPHIFY_PIN` in `ccd/ccrc`, run `overlord install` (or `update`) on the fleet
box, and expect every repository to rebuild on the next sweep passes — the pin is part of each build's id, so a
full-fleet rebuild takes the repository count divided by `CCRC_GRAPH_BUDGET` (default 4 builds a pass) passes. Re-verify the
shrink-refusal literal the build discriminator greps for (the comment at its check in
`ccd/ccd-graph-sweep`) against the new version's installed `watch.py`/`export.py` before shipping —
the message has already moved once between minor versions.

### Conflict radar (ccd-land-probe)

`ccd-land-probe` runs from `ccd-land-probe.timer` every five minutes on a `fleet` or `both` box (Linux). It measures
each project the operator has opted in, and nothing else. A project is opted in by a hand-written
`~/.ccrc/landing/<project>.conf`, and nothing in the tree writes one. Per opted-in project, each tick measures three
things:

- **Conflicts.** Which open pull requests conflict with the base, and which pairs of them conflict with each other.
  This uses `git merge-tree` on the head shas gh reports. Only heads whose branch is a registered workspace's are
  paired, at most ten of them, highest PR number first. A head's `id` names the registry row whose branch it is;
  `id` null means no row names the head's branch, or more than one row does, or the registry could not be listed;
  the record does not say which.
- **Base health.** Whether the base tip's required checks are green. The required set is the union of the
  branch's rulesets (every page of them) and its protection. Each name is judged by its newest check run, pinned to its App where the rule
  names one. A combined status counts only for a name no App is pinned to.
- **Lineage.** For each workspace branch in the registry, the chain of clean base merges from its tip: each step
  is a two-parent merge whose second parent is on the base, and whose tree equals what `merge-tree` gives for its
  parents. The walk stops at the first step that is not such a merge, after at most eight steps.

It writes five JSON files, each `"v": 1`, under `~/.cc-sessions/landing/<project>/`:

| file | what it holds |
|---|---|
| `probe` | the heads, the pairs and each one's verdict (`clean`, `conflict` with its paths, or `unmeasured` with a why) |
| `main-health` | `green`, `red` or `unmeasured`, with the required names, the failing ones and those not yet proven |
| `<id>.lineage` | one registry row's branch tip and its proven chain of clean base merges |
| `enabled` | the mirror of the conf's `lineage=on`, with its own time |
| `lander` | the mirror of the conf's `lander=coordinator`, with its own time. The probe removes it on a project's pause, for an invalid conf, a conf whose `lander` is not `coordinator`, a project that is not a main checkout and a landing directory with no conf. When `landing/` or the project's directory under it is a symlink, the probe writes and removes nothing there, so a file already behind the symlink stays; wave 5i's landing control reads it, and a file behind such a symlinked ancestor reads as absent (D-7647) |

Anything the probe cannot measure is written as `unmeasured` with a why, and never as clean or green. That covers a
failed fetch or gh call, a git child past its deadline (`timeout`), and an error before the first write. A child the
project budget cut says `why: budget`, and so does a step the spent budget kept from starting. That happens at each of
these: the scratch's `init`, the fetch URL's `ls-remote --get-url`, the fetch itself and the fetched base's
`rev-parse` (in `probe` and `main-health`); every `merge-tree` of a head or a pair (in `probe`); the forge reads
behind the base's checks (the rules, the branch view, the check runs and the status, in `main-health`); and the
lineage walk, which checks the budget before each step and says `budget` for its `rev-list`, `merge-base`,
`merge-tree` and tree reads (in a lineage file). A budget cut on the first read of `remote.origin.url`, whether the
read itself was cut or `store.before`'s count had already spent the budget, writes `probe` `repo-unreadable`,
`main-health` `fetch-failed`, and the lineage files `repo-unreadable` as the lineage pass decides them (below).
`fetch-failed` also covers an error before the first write (a scratch that cannot be made, or a refspec the git door
refuses), since the probe's set has no closer word; a failure to write the scratch's alternates file is the failed
fetch's own `fetch-failed`. A failed or cut fetch, or an error before the first write, rewrites `probe`, `main-health`
and the project's lineage files, so none of them keeps an older measurement, with three exceptions. When the registry
cannot be listed, no lineage file is written or removed. A row is held, and its file left as it was, when its registry
`.project` or `.branch` exists but cannot be read, or when its `.branch` starts with `ws/` but does not name a
well-formed branch after it (corrupt registry content, such as a NUL byte, `ws/a~0` or `ws/a.lock`, or a name git
allows but the probe's narrower grammar does not, such as `ws/a+b`); each case logs its own `lineage-skip:` line. And
a signal leaves the lineage files as they were only when it is recorded before the last read checkpoint the tick's
route passes through. Recorded later on a failed or cut fetch, or when no GitHub repository could be read from the
origin URL, it lets the rewrite and the removal of stale files finish. On a measured base, rows rewritten before a
later row's walk checkpoint raises stay rewritten. The before-first-write fallback raises at no checkpoint, so it
always finishes. On every route, `probe` and `main-health` are this tick's by the time the lineage files are written;
a signal at the fetch's own checkpoint, before any write, leaves the old ones standing and runs no fallback. On a
measured base, a row the tick could not decide keeps its last lineage file, with that file's own `at`: when the budget
ran out after the fetch, or when one row's read timed out, was killed or answered anything but a sha (rc 0) or rc 1.
On a failed or cut fetch, when no GitHub repository could be read from the origin URL, or in the before-first-write
fallback, such a row with an old file is rewritten unmeasured with `tip: null`. The last file also stands when the
tick never reached the project, when the registry could not be listed, and, on every route, when the row is held. rc 1
is git's answer that the ref is not there: a missing ref, and also one git itself ignores as broken or cannot read.
That row is decided, its file is removed, and stage 4 reads the absence as `lineage-unmeasured`. For a kept file,
stage 4 compares its tip with the live tip. In `probe`, a null `store.after` or `scratch.sizeKiB` means that figure
was not measured on that tick, for example because the tick was interrupted or the count failed.

**The order.** Each tick measures the projects least recently measured first: it orders them by the modification time
of each one's `probe`, a project with none first and ties by name. So a project the tick budget left unstarted (the
journal's `tick-budget: <project> not started`), which keeps its older `probe` or still has none, is ordered on the
next tick before every project whose `probe` that tick rewrote. It is not promised to be first: a project with an
older `probe` or none, including a paused one the tick then skips, sorts ahead of it.

The two mirrors, `enabled` and `lander`, are reconciled in one pass at the start of every tick that runs, before any
project is measured. `enabled` is written for a valid conf with `lineage=on`, and `lander` for a valid conf with
`lander=coordinator` whatever `lineage` says, each only for an unpaused project with a real main checkout, and each is
removed in every other case. Their writes are therefore as far apart as the tick starts, whatever the order or budgets
of the projects. Every removal first checks that `~/.cc-sessions/landing/` and the project's directory are real, owned
directories.

**The conf.** UTF-8 `key=value` lines, with no spaces around `=`; blank lines and `#` lines are ignored. There are
three keys: `base`, a branch name that defaults to `main`; `lineage`, `on` or `off`, which defaults to `off`; and
`lander`, `coordinator` or `none`, which defaults to `none` and says who lands the project's PRs. A probe older than
this key reads a conf that names it as `unknown-key` and stops measuring that project. That same conf-invalid answer
also makes it remove `enabled`, so writing `lander=` early turns off the project's lineage acceptance too. Write
`lander=` only once the box runs this probe. An empty conf turns the radar on with lineage off. A repeated or unknown
key, a bad value, or a conf that is not a regular UTF-8 file makes the project `conf-invalid`, and so does a `base`
the git door would refuse. That project is not measured, its `enabled` and `lander` are removed, and the journal names
the reason (never the bytes).

**The pauses.** The operator writes both by hand, and the tree has no writer for either:
- `~/.cc-sessions/land-probe-paused` stops the whole tick before its lock.
- `~/.cc-sessions/landing/<project>/paused` stops one project.

A paused project is not measured, and its `enabled` and `lander` are removed, so a pause stops acceptance and the
landing line's declaration as well as measurement.
`overlord uninstall` removes the units, the binary and every `enabled` and `lander` file.

**Read-only, by code.** The fetch and every `merge-tree` object go into a per-tick bare scratch repository under
the temp root. That repository borrows the project's object store as an alternate. It is removed on every exit path,
SIGTERM included, and no child is left running: a SIGTERM or SIGINT never raises where it lands. The handler records
the signal and SIGKILLs the process group of the child in flight; no child is started after it, and the interruption
is raised only at fixed checkpoints (after each measuring child, before the pre-pass, before each project and after
the last). So the scratch's removal, the stale sweep and every file write run to their end, and the tick exits with
128 plus the signal's number. The probe changes no content, ref, config, hook or object set of a
project repository. The one thing it does touch is modification times: when `merge-tree` produces an object the
project already has, git freshens that object's loose file or pack mtime instead of writing a copy. Every such object
is one the project already holds. Three layers hold this:
1. **The git door.** Every git call goes through `git_ro`, which owns a fixed hardening prefix. It allows only the
   subcommands in its two allowlists, and each of them accepts only the exact options the probe's own call sites
   pass. Any other option is refused, which covers a file-writing `--output=`, an abbreviated long option and
   `cat-file --textconv`. An option form is checked wherever its element stands, before an operand or after one, so
   an allowed form after an operand is allowed and an unlisted one there is refused. `--end-of-options` is refused.
   Only the fetch takes a `--`, and after it the door refuses every element that starts with `-`; the elements
   there are its URL and refspecs, which the call site builds. The fetch child keeps five `GIT_*` variables (its
   `FETCH_KEEP` set: `GIT_SSH`, `GIT_SSH_COMMAND`, `GIT_ASKPASS`, `GIT_SSL_CAINFO` and `GIT_SSL_CAPATH`). The first
   three name commands that git runs for the fetch's own transport, like its credential helper.
2. **Two gh call sites.** gh is reached through `gh api` with `GET` and through `gh pr list`, and each names the
   repository. `gh pr list` is a GraphQL query, which `gh` sends as a POST, and it is a read. Every other child's
   environment drops the `GIT_*` variables that could re-point or reconfigure it (the fetch child keeps the five
   above), and the gh child also drops `GH_REPO` and `GH_HOST`.
3. **Literal source pins** in `server/test/ccd-land-probe-readonly.test.ts`. They forbid `push`, a PR merge,
   `update-branch`, any gh method but `GET`, a third call site, and the spawn names (`os.system`, `pty.spawn`, an
   aliased import of `subprocess` or `os`, and the rest of the banned list) by their literal spellings. A syntax-tree
   census of the embedded program holds its imports to a pinned list, module names and aliases both and wherever the
   statement stands, and holds out the dynamic builtins (`__import__`, `eval`, `exec`, `compile`, `getattr`,
   `setattr`, `vars`, `globals`, `locals`, `__builtins__`) as bare names, and `__dict__`, `__import__`,
   `__builtins__`, `__globals__`, `f_globals` and `f_locals` as attributes. The known limit, measured by planting each
   route: a pin cannot see what names a value only as a string, through an object's own `__getattribute__` (the name
   whole or built from pieces), or a refused builtin reached as an attribute of the builtins module. The planting
   evidence for every layer is the wave's measured mutation rows, not that test file.

One git child runs outside `git_ro`. With the project as an alternate, `git fetch` itself starts a `for-each-ref`
against the project repository to read the alternate's refs. Git starts it inside the fetch, with the project's config
and without the probe's `-c` settings, and it reads refs only. The other children git starts during the fetch run in
the scratch, under the prefix. A `core.alternateRefsCommand` in the operator's own config is one of the fetch's own
config-driven commands, like its credential helper and its ssh command.

`overlord doctor`'s `land-probe` check reads these files, and so does a person. Wave 4 of the landing-order programme's
lineage acceptance reads `enabled` and the `.lineage` files. Wave 4b's server reader and the fleet screen's
predicted-conflict chip read `probe`; doctor and a person read the rest.

### Temp-dir reaper (ccd-tmp-sweep)

Claude Code keeps each session's scratchpad and background-task output under
`${TMPDIR:-/tmp}/claude-<uid>/<project-slug>/<session-uuid>/`, agents write loose files straight
into that root, and nothing ever collected any of it: on 2026-09-22 the fleet host's
`/tmp/claude-1000` had reached 138G and put `/` at 94%. `ccd-tmp-sweep`, driven by
`ccd-tmp-sweep.timer` (`OnActiveSec=10min`, `OnUnitActiveSec=1h`, idle CPU/IO), removes a session
dir or a loose top-level entry only when **all** of these hold, and re-checks all three immediately
before each `rm`:

- **not live** — no live session id is in its path, read from every config dir's
  `sessions/<pid>.json` whose pid is running (roster config dirs from `~/.ccrc/accounts.sh`, plus
  `~/.claude*/`, plus each running claude's own `CLAUDE_CONFIG_DIR`); if claude is running and no
  sessions dir is readable at all, the pass refuses rather than treat everything as dead;
- **not in use** — no process has its cwd or an open fd at or under it (`/proc/*/cwd`, `/proc/*/fd`);
- **not recent** — nothing at or under it has an mtime newer than `CCD_TMP_SWEEP_MAX_AGE_DAYS`
  (default 7). Every entry is checked, not the dir's own mtime, which was measured to lie.

It never follows a symlink out of the root, never crosses a filesystem, refuses a root that does not
resolve inside `/tmp` or `$TMPDIR` or that another uid owns, and prints one summary line per pass to
the journal (`journalctl --user -u ccd-tmp-sweep.service`). `ccd-tmp-sweep --dry-run` prints what a
pass would remove and removes nothing; `touch ~/.ccrc/tmp-sweep-paused` short-circuits every pass
until removed. `overlord doctor`'s `services` check warns when the timer is installed and stopped.

**The live arm and the size budget** (fleet disk retention, D-6620). The rules above spare every unit a
running or hibernated session owns, however old its contents. After the dead pass, under the same lock and
pause file, the live arm reaches into those units' `scratchpad/` and `tasks/` (never the two directories, never
the unit) and takes a top-level entry in two cases. **Age:** every entry under it has an mtime and ctime older
than 14 days (3 under pressure) and every regular file an atime older too, unless its mount is `noatime`
(then atime is not read, and the census says so; a directory's own atime never is). **Budget:** a session's
scratch, summed over every root and unit of its uuid, is over `CCD_TMP_BUDGET_GB` (20); the first pass that
sees it records `overSince` and gives 24 hours of grace (none under pressure), and after that the sweep takes
entries oldest first until the total is under `CCD_TMP_BUDGET_TARGET_GB` (15), skipping any entry touched in
the last 48 hours (a floor pressure never lowers), any entry a process holds, and any entry holding a
repository with work on no remote (`git-work-unrescued`). Both knobs can only be raised. The roots walked are
today's, `/tmp/claude-<uid>` when it differs, and each witnessed child leaf's `claude-<uid>`. "Held" is the one
holder probe, `ccd path-users --json`: a cwd, an open fd, a file mapping or a `TMPDIR` at or under the entry,
and any doubt (the probe failing, a walk running out of time) keeps the entry.

A taken entry is renamed into `<root>/.ccd-tmp-quarantine/<uuid>/<ns>.<name>`; a pass 24 hours later (1 hour
under pressure) asks the holder probe again and deletes it, so the session has a working day to move it back.
**Finished task output is capped, not moved.** A `tasks/*.output` regular file over 1 GiB, unheld, with no mtime or
ctime in the last hour, is rewritten as its first 64 MiB, one marker line (`[ccd-tmp-sweep: <n> bytes cut at <ts>]`)
and its last 64 MiB. The new file is written beside it and renamed over, so a failed write leaves the original
byte-identical, and the holder probe is asked last, just before the rename. The census records it as a `moved` row
of kind `output-capped` (counted `capped`, or `wouldCap` in shadow).

**It ships in shadow:** without `~/.ccrc/tmp-sweep-live-arm` it records what it would take and touches
nothing (no code in the tree creates that file; arming is the operator's). Pressure is the sweep's own
measure of its filesystem (92% of bytes or inodes used, the same figure `shared/disk.ts` holds; `disk-twins.test.ts`
pins them equal) and also shortens the dead arm to 2 days. The live arm scans at most every 6 hours, or every
pass under pressure. Its census, `~/.ccrc/tmp-sweep.json` (`v`, `at`, `liveAt`, `pressure`, `arm`, `seq`,
`roots`, `sessions` with each one's `budget`, `moved` rows kept 7 days or 1,000, `counts`), is replaced whole
by a rename at the end of every pass, shadow or live. The sweep is its only writer.

**The test-run arm** (D-6622) rides the same switch and rows. A server test run keeps its fixtures in one
`ccrc-testrun-XXXXXX` directory under its `TMPDIR`; a later run under the same `TMPDIR` collects one whose
owner died, but a root no later run visits (a child workspace's own `TMPDIR`, a box nobody tests on any more)
stays. In the box's `TMPDIR` and in each witnessed child leaf that still has a registry row, the sweep takes a
top-level directory named exactly `ccrc-testrun-` and six letters or digits (or that name with `.dead`) when no
socket is bound at its `live.sock` in the kernel's table (the run's own liveness test), nothing under it has
changed (ctime, not mtime) for 6 hours (1 under pressure), and the holder probe answers nobody. It renames the
root to its `.dead` twin and then removes it, as the run's own cleanup does, so there is no quarantine and
the census row (kind `test-run`) carries none. A leaf whose row is gone is not this arm's: `ws-collect` takes
the whole leaf. Any doubt (a walk that cannot finish, an unreadable socket table, a failing probe) keeps the root.

### Pane-scope sweep (ccd-scope-sweep)

Every ccd pane runs in its own transient `tmux-spawn-<uuid>.scope` under the session slice, and its
processes stay there after the pane is gone: on 2026-09-23 twelve such scopes held 32 processes and
1.32 GB, a 27-day-old DynamoDB Local server among them. `ccd-scope-sweep`, driven by its own
`ccd-scope-sweep.timer` (`OnUnitActiveSec=60s`, beside `ccd-cap-scopes.timer` and never inside it), reads
only `tmux-spawn-*.scope` units in the session slice whose `Description` parses as `tmux child pane <pid>
launched by process <pid>` — ccd's own `ccrc-tmux-server.scope` and every other scope are outside it — and
takes every value from `systemctl --user show`, never from a built cgroup path. A scope is **dead** when none
of its processes is a live pane of the server its `Description` names, and **ccd's** when that server is
ccd's current one or no longer runs (checked by pid, `comm` and a start earlier than the scope's, so a
recycled pid is reported, never trusted). A scope of another live tmux server is never touched.

A dead ccd scope passes as **inert** only when it was first seen dead six hours ago or more, its CPU has not
moved since, no process in it started in the last six hours, none holds a TCP or UDP socket or a listening
Unix socket, and none is the parent of a process in another cgroup (and no live handoff record names one of
its processes: none exists yet). A value it cannot measure — a process in another network namespace, a
process on the box whose parent cannot be read, a tmux that does not answer for a scope whose server still
runs — skips the scope for that tick.
So is a scope whose cgroup holds any child cgroup or whose cgroup directory cannot be read and searched: a stop
kills the whole cgroup subtree and the predicates read only the scope's own `cgroup.procs`, so such a scope is
carried, never stopped (`scope-sweep-child-cgroups-are-unmeasurable`); a record's `first=` or `cpu0=` outside the
bounds the sweep writes is not believed, and the clock starts again.

An unmeasurable predicate writes a `carry` row with its reason and `state=dead|live|unknown`, plus a bounded
prior `first`/`cpu0` pair if there is one (`none`/`none` otherwise). It is not a newly measured dead verdict
and cannot authorize a stop this tick. A clock carried through uncertainty is reusable only after a later
tick measures EVERY predicate again; an implausible clock starts again. Child-cgroup uncertainty is
`unknown` because it is checked before liveness; a known-live parent-walk cap is `live`. Measured live
scopes otherwise reset the dead clock. A zombie outside child with at most one thread does not block; any
other outside child does. The clock is boot-relative (`/proc/uptime`), so a wall-clock step moves no stop.
**The stop ships shadowed:** an inert scope is recorded `would-stop`, and `systemctl --user stop --no-block`
is issued only while `~/.cc-sessions/scope-sweep-live` exists — nothing writes that file; the operator
touches it after reading the shadow verdicts. Armed, one tick stops at most three scopes and records the
rest `held`. `~/.cc-sessions/scope-sweep-paused` stops everything, the shadow record included.

**The busy arm** (D-7993). A dead session's busy orphans (a `while true` monitor, a mock server, a `tail -f`) move
CPU, start children or hold a socket, so the inert path only reports them. A dead scope that fails on those reasons
is judged a second way, beside its `dead` line and never in its place: is its SESSION provably dead? A dead scope
alone does not say so, because an account swap kills a pane while the session goes on in a new one. The sweep
reads each process's own `CCRC_SESSION_GENERATION` (never `$REG/<id>.panescope`, which names only a session's last
pane) and looks that generation up in `$REG/*.generation`: no row, or a row with `$REG/<id>.stopped`, is dead, a row
with `$REG/<id>.hibernated` is `session-asleep` (every sleeping row reads stopped too, and it wakes expecting its scope:
asleep is not dead, D-5242), and any other row is `session-live`. Beside that, no live pane may carry the generation, no process in the scope may be
Claude Code (by `argv[0]` or `comm`: a build's `comm` is its version number), the `Description`'s pane must be gone,
no process may be the parent of one in another cgroup, and nothing outside may be connected to it (`peer`: a loopback
TCP connection whose far end is no socket of this scope, or an accepted connection on a named Unix socket). The grace
is the session's: six hours from when the sweep first saw it provably dead, so a stop and a restart cost nothing and a
session seen live or asleep drops the clock. Any of those it cannot measure is a `verdict=carry`, never a stop, and the clock
survives a carry. **It ships shadowed behind its own switch:** a collectable scope reads `would-stop (busy)` with its
process list until BOTH `scope-sweep-live` and `~/.cc-sessions/scope-sweep-busy-live` stand, and an armed busy stop spends
the same three a tick as an inert one. **Settings › Automation › Leftover processes** shows both switches and sets the busy one (D-7994), through
`GET`/`POST /api/coord/scope-sweep` and `ccd scope-sweep-busy --state on|off`, its one writer: a door for signed-in operators only. Limits: a connection between two dead scopes holds both, and a client
of a Unix socket a process did not accept on a named path is not seen.

Its verdicts live in `$XDG_RUNTIME_DIR/ccd-scope-sweep.state`, rewritten every tick (a reboot empties it,
which restarts every clock): one `dead` line per dead ccd scope, one `carry` line per scope the tick could not
measure, one `old` line per process older than a day in a live pane scope, other than the pane's own and
its Claude Code's MCP servers, one `busy` line per busy scope the arm judged, and `busy-mode live` under the header
while both switches stand. `overlord doctor`'s
`scope-sweep` check reads that record and never re-derives it: it lists every dead scope — how long dead,
the scope's own age and its oldest process's, its pids, memory, sockets and verdict — and every such
long-lived process, says the busy-orphan count and the busy mode (each orphan with its process list), warns when the
record is stale, and SKIPs while the sweep is paused.

Doctor validates the whole body before giving ordinary scope advice. Malformed, future or stale records
warn and ask for a new measurement, not a stop. Dead/unknown carries warn without destructive advice;
a carry-only live record has a qualified PASS excluding the unmeasured scopes. Mixed records limit stop
advice to measured dead rows. While the sweep is paused it writes nothing (doctor reports SKIP). The sweep checks temporary open, header, body and
rename results, preserving the previous complete record if replacement fails; that is not rollback of a
stop already accepted by an armed manager. The stop remains shadowed until the operator arms it.

`deploy/measure-continuity.py --stage 6` reports three DIFFERENT measurements: direct background-shell
pressure-kill notifications in `direct_pressure_kills` (target 0 after the spawn variable), kernel
pane-scope OOM stops in `reap_class_oom`, and NOW's fresh sweep record in `inert_scopes`. Direct kills are
unique transcript-UUID/task-ID pairs, deduplicated across selected copies. The default reads the largest
discovered main transcript per UUID; `--all-copies` includes divergent smaller copies but still counts
one task once. Notifications are read from user text rows, from queued-command attachment prompts (a
string or text parts) and from queue enqueue contents (a string); queue remove and dequeue rows are not
read, and a queued payload of any other shape that holds a notification is unmeasured, never skipped,
except a payload that cannot be dumped, which counts in `malformed_rows` instead.
An unmeasured notification counts per transcript UUID and text (the readable text, or an unreadable payload's
dump), across sources and copies; the same notice in different payload shapes, or with different trailing
text, can count again.
Discovery can miss unreadable roots/stat failures and excludes subagent transcripts;
partial reads and absent input are reported, never claimed as a clean zero. Each row is timed by its own
stamp: user and attachment rows are observations at delivery, enqueue rows at queue time, not exact kill
instants, so a notice queued before a window's end and delivered after it counts in both windows.
`notification_sources` counts what each source contributed.

The frozen baseline B is the pane-OOM reap-class count with the reap still enabled. A read-only
`--reap-baseline B` comparison requires stage 6 alone and an explicit interval of seven elapsed days,
7 × 86400 s (`--since`/`--until` are read in the local zone, so a local calendar week across a DST change is
refused; Task 5 of `docs/superpowers/plans/2026-10-13-session-continuity-wave4b-pressure-reap-and-clear.md`
runs it with `TZ=UTC`): observed reap-class OOMs ABOVE B + 2 means withdraw the spawn assignment through a
follow-up release. At B + 2 it is `not-triggered`, not a health verdict; raw pane stops, unmapped and
unmeasured classifications remain beside it. Direct pressure kills do not feed that comparison. The variable
is `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1` in ccd's child spawn environment, primary AND
resume-retry, including an external-provider wrapper that execs Claude Code. Deploying it does not retrofit
existing panes. Assignment and any subsequent removal take effect at each session's NEXT ordinary start; no
forced fleet restart is part of this change. An aggregate slice `MemoryHigh` must never return.

### A deliberate stop's pane scope (D-7902)

The sweep above collects what a dead pane left behind hours later; a stop ccd makes ON PURPOSE takes it down at once.
`ccd stop`, and `ccd hibernate` (which the stop-done lane and the coordinator roll compose), read the session's pane and
its scope from the live pane's `/proc/<pid>/cgroup` before the kill, after the stop's stamp and the unit's disable so
that a wedged tmux server holds neither (the read is bounded, and one that runs out of time is logged `held`), and hand
the rest to a job in its own transient unit, so the verb never waits: once the main process has exited and a ten-second grace has passed, that job runs
`systemctl --user stop --no-block <unit>` — only for a `tmux-spawn-*.scope` whose parent
is the session slice, only while something is still in it, and never while another live tmux pane has its process in it
or below it. Every outcome is one `pane-scope <id>: …` line in `~/.cc-sessions/swap.log` (`stopped`, `would stop`,
`held … : <why>`, `nothing left in …`). The auto-swap's restart is not a stop and never reaches it, and
`KillMode=process` is unchanged. **It ships shadowed:** without `~/.cc-sessions/pane-scope-stop-live` each stop only
logs `would stop <unit> (<n> processes)`. The operator arms it in Settings › Automation › Stop leftovers
(`POST /api/coord/pane-scope-stop`, session-only, which runs `ccd pane-scope-stop --state live|shadow`, the marker's
one writer); `overlord doctor`'s `pane-scope-stop` check names the mode.

### Browser MCP servers, off by default

Overlord manages one MCP decision for fleet sessions (D-8121): whether a session starts the browser MCP servers its
account's config dir enables (the `playwright` and `chrome-devtools-mcp` plugins). Each costs a handful of processes per
session whether or not it ever opens a browser, so the box default is **off**:

- **The effective value** is the session's own `browser` routing field (`on` or `off`) when it has one, else
  `CCRC_BROWSER_MCP_DEFAULT` (default `off`). It is written by `ccd route --session <id> --set browser=on` (a session may
  turn its own on), by a dispatch's route (a coordinator passes `browser=on` for a worker that needs a browser), by the
  Browser tools switch in the session's overview card, and by the New session sheet's Browser field.
- **At every spawn** (start, ensure, a swap's restart, a roll's wake), `ccd` merges
  `{"deniedMcpServers":[{"serverName":…}]}` for the names in `CCRC_BROWSER_MCP_SERVERS` into the session's one
  `--settings` when the value is `off`. Claude Code then starts none of those servers; the plugins' skills stay. Every
  wrapper execs Claude Code, so this applies on every lane. `ccd` records what it applied in
  `~/.cc-sessions/<id>.browsermcp`, which the console shows beside what the session asked for.
- **A running session keeps what it has** until its next spawn: a change waits for a restart, and nothing restarts a
  session for it. Hibernation ends the pane; with **Stop leftovers** on (Settings › Automation), it also stops the server
  processes a pane leaves behind.

Three more keys ride the same one `--settings` at every spawn, on every lane, as fixed values with no setting (D-8173):
`autoContinueAtUsageLimit` off (Claude Code never waits out a usage limit by itself, so `ccd` swaps the session to an
account with room), `crossSessionInbound` refuse (a stray inbox message never opens an approval dialog; nudges stay
typed) and `idleCompaction` on (no account or session setting can switch it off).
With auto-continue off, Claude Code does not resume a session by itself at a usage limit's reset, so the limit watchdog
does: when a stopped session has no account with room and its limit states a reset, `ccd` chooses Wait until reset
itself (the record reads `choice=wait by=auto`) and restarts the session in place on its own account once the reset has
passed and that account reads room again. A reset the transcript's limit row states counts even when it has already passed
by the time the watchdog first finds no room: the same pass then restarts the session, if its own account reads room. An
automatic wait is not a pin: if another account gets room first, the watchdog moves the session there. The Waiting on you
row says "ccrc is waiting until HH:MM (or moves it if an account gets room)" and keeps its Wait until reset control. The
operator's own Wait until reset (that control, or `ccd limit-wait`) is a pin, including a tap on an automatic wait, which
then loses `by=auto`: nothing moves the session until the reset. The supervisor tick's rescue holds on that pin as the
watchdog does, and a watchdog move already on its way backs off when the tap lands before it acts. A wait whose reset has
passed while its account is still full reads "until <account> has room", never a past time. A limit with no stated
reset stays the operator's to decide until a later watchdog pass finds its reset, which the open record then takes. The
five-hour near-reset wait never opens any more, so every near-reset block swaps.
- **Settings › Automation › Browser tools** shows the box default, the server list and how many running sessions use a
  browser. `overlord doctor`'s `browser-mcp` check counts the Claude Code processes that run a configured browser server
  against the sessions whose last spawn applied `on`, and warns when more run one than asked for.
- A server name is Claude Code's own, `plugin:<plugin name>:<server key>`, read from `claude -p`'s init event
  (`mcp_servers`). The plugin name is the plugin's (`chrome-devtools-mcp`), not its manifest's display name.

### Swap-carry copies and the dedupe sweep

A swap carry copies the session's transcript to the destination account and never removes the source, and a sidecar
carry that cannot hardlink (a bind-mounted account root answers `EXDEV`, and no read-write mount of that filesystem
exposes both trees) copies too, so every account a session passed through can keep a full stale copy (#317).
`ccd carry-dedupe` collects them one uuid at a time behind its keeper rule and its proofs (its header in `ccd/ccd`).

`ccd-carry-dedupe-sweep`, driven by `ccd-carry-dedupe.timer` (an hour after the timer is armed, then daily, spread by up
to an hour), runs `ccd carry-dedupe --identical-only`: only copies byte-identical to the
keeper's are candidates. **It ships shadowed:** the verb runs as a dry run and changes nothing, and `--apply` is added
only while `~/.cc-sessions/carry-dedupe-live` exists. Nothing writes that file; the operator touches it after reading a
week of shadow lines. Each pass appends one line to `~/.cc-sessions/carry-dedupe-record` (its last 400 lines are kept):

    <YYYY-MM-DD HH:MM:SS> mode=<shadow|live> rc=<n> uuids=<n> copies=<n> <reclaimable|reclaimed>=<bytes> refused=<n> by=<word:n,…|->

taken from the verb's own `total:` line, with its refusals counted by word (`tie`, `diverged`, `recent`, `locked`,
`keeperless`, `error`). A pass whose output has no total records `unmeasured=no-total` and fails the unit.

`overlord doctor`'s `carry-copies` check reads two figures and derives neither: the bytes swap carries copied in the last
7 days, from swap.log's `sidecar … (copy: <cause> <bytes> bytes)` and `, copy: <cause> <F> files <B> bytes` lines, and
the latest record line's reclaimable bytes. It WARNs when either is over `CCRC_CARRY_COPY_WARN_BYTES` (default
10737418240, 10 GiB), or when the latest pass did not measure or exited non-zero, and PASSes with both figures
otherwise. Its remedy for a shadow sweep is to read the record and then arm the sweep; once armed, it points at the
swap.log lines that name why each carry copied.

### Memory guardrails (Linux)

Three cgroup layers, shipped as drop-ins under `deploy/systemd/` plus the `ccd-cap-scopes` enforcer (Linux
only — launchd has no equivalent, see [Requirements](#requirements)). Every `claude-session@<id>` unit
runs with `MemoryHigh=6G`, `MemoryMax=10G`, `MemorySwapMax=2G`, `TasksMax=4096` (`claude-session@.service.d/limits.conf`) — a backstop, since that unit
holds only the `ccd supervise` loop and the session itself runs in its tmux pane's own scope. Every pane
scope (`tmux-spawn-*.scope`) is capped at `MemoryHigh=8G`, `MemoryMax=12G`, `MemorySwapMax=2G`,
`TasksMax=4096` by `ccd-cap-scopes` (`ccd-cap-scopes.timer`, every 60 s) within about a minute of birth, because
tmux offers no way to set them at creation. And `app-claude\x2dsession.slice`, which holds the panes, has an
aggregate `MemoryMax` (default `24G`), `MemorySwapMax` (default `6G`) and `MemoryHigh=infinity` — the two limits are
the box's own, `CCRC_SESSION_SLICE_MEMORY_MAX` and `CCRC_SESSION_SLICE_SWAP_MAX` in `~/.ccrc/ccrc.env`
(`deploy/ccrc.env.example`), which `overlord install`, `ccrc update` and `deploy.sh agent` render into the slice's
`limits.conf` on the box, so a box with memory to spare sets them to fit and a box that sets neither keeps the
shipped file byte for byte; an aggregate `MemoryHigh`
throttles every allocation in the slice, and it froze the whole fleet four times in two days with nothing
killed and nothing logged.

`deploy.sh agent` also lands `zz-no-memoryhigh.conf` (it sorts last, so neither a stale `limits.conf` nor a
runtime `set-property` drop-in can reinstate one), checks the value systemd actually enforces with
`deploy/assert-slice-policy.sh` after `daemon-reload`, and gives `ccrc-agent.service` `MemoryMin=512M`,
`MemoryLow=768M`, `MemorySwapMax=0`, `IOWeight=1000`, `CPUWeight=5000` (`ccrc-agent.service.d/protect.conf`) so
the control plane still answers under pressure. `IOWeight` acts only with the io controller delegated (the root-owned
`user@<uid>.service` drop-in adds `Delegate=… io`) and a device on io.cost or BFQ; the gate below reads the enforced
`io.weight` and says `enforced` or `inert`. That protection holds only when every ancestor declares at least as
much (#1170: under `memory_recursiveprot` a parent's protection caps its child's), so it also lands
`app.slice.d/50-ccrc-agent-protect.conf`, and after the restart `deploy/assert-protect-chain.sh` reads the enforced
`memory.min` along the agent's cgroup chain. The three ancestors above `app.slice` (`user.slice`,
`user-<uid>.slice`, `user@<uid>.service`) are root-owned: their drop-ins ship in `deploy/systemd-root/`, the gate
prints the exact root step to place them, and every agent deploy says `PENDING ROOT STEP` until it is done. The
agent's `OOMScoreAdjust` stays at the user manager's (a user manager can only raise it). `overlord install` and `ccrc update` place only the two `limits.conf` files (and the two
victim-policy drop-ins below) — none of the three above. The defaults were sized for a small fleet host: set the slice's
two limits in `ccrc.env` as above; for the session unit's values use a drop-in of your
own that sorts after `limits.conf` (an install or update rewrites `limits.conf` itself); leave the slice's
`MemoryHigh` at `infinity`, which `deploy.sh agent` refuses to deploy over; the pane values are literals in
`ccd-cap-scopes`. Doctor's `scopes` check warns when a pane scope has a process parked in memory reclaim
across two samples (a throttled scope, not merely one over its `MemoryHigh`), and its `services` check
warns when `ccd-cap-scopes.timer` is installed and stopped.

**The victim policy** (D-5241). Under the user manager's default `OOMPolicy=stop`, one OOM kill of any
process in a scope makes systemd stop the whole scope: a test run that outgrew memory took its session
with it, and one kill inside the tmux server's scope stopped every pane on the box. So `overlord install`,
`ccrc update` and `deploy.sh agent` place two `OOMPolicy=continue` drop-ins:
`tmux-spawn-.scope.d/50-oom-continue.conf` (systemd's prefix form, trailing hyphen and all, which reaches
every `tmux-spawn-<uuid>.scope`) and `ccrc-tmux-server.scope.d/50-oom-continue.conf`. A `daemon-reload`
applies them to running scopes as well as new ones. And on Linux `ccd` spawns each session with
`CLAUDE_CODE_SHELL_PREFIX` naming `ccd-tool-adj`, which runs every Bash tool command (and what it starts) at
`oom_score_adj` 800 while Claude Code stays at 200, so the kernel picks the tool that outgrew memory rather
than the session. Hooks, the statusline and MCP servers also run through the prefix, but unraised: at 800 a
tiny hook would be killed first and free nothing. The trade: a test run that outgrows memory now fails as a
test run, and the session stays and sees why; a half-killed pane (a dead MCP server, say) can linger.
Doctor's `oom-policy` check warns when either drop-in is missing or a live scope does not read `continue`.
**Rolling back** below this release is by hand, because an older installer never deletes a file it does not
know: remove `~/.config/systemd/user/tmux-spawn-.scope.d/50-oom-continue.conf` (and, only if you want the
old tmux-server behaviour, `~/.config/systemd/user/ccrc-tmux-server.scope.d/50-oom-continue.conf`), run
`systemctl --user daemon-reload`, then roll `ccd` back; a session drops the prefix at its next respawn, and
`ccd-tool-adj` left in `~/.local/bin` is inert. `overlord uninstall` removes both files.

**Test containment** (D-7298). `ccrc test [--heavy|--light] -- <command>` (`ccd/ccrc-test`) runs one
test or typecheck as a transient scope in `ccrctests.slice` (`deploy/systemd/ccrctests.slice`, placed by `overlord
install`, `ccrc update` and `deploy.sh agent`), with the session's environment, working directory and terminal. The
slice has a hard `MemoryMax` (default 6G), a bounded `MemorySwapMax` (1G), `CPUWeight` and `IOWeight` of 20 against
app.slice's 100 (the slice is top-level, its name dashless, so that is every session, pane scope and ccrc-agent at once), and a `CPUQuota` (400%), and no `MemoryHigh`: a session always wins the CPU, and a run past the cap is
killed inside the slice, never pushing the session slice into reclaim. Each value is a setting (see **Overlord's own
settings**), read from `~/.ccrc/ccrc.env` alone because the slice is the whole box's (a session's environment that sets
one is ignored, with a warning), applied with `systemctl --user set-property --runtime` before every run; the unit file holds the
defaults. A slice the user manager has not loaded is never asked for, since `systemd-run --slice=` would make an unlimited
one; instead the run degrades, never refuses: it runs uncontained, says so in one WARN line, and still queues, so a
session the hook sends to `ccrc test` always has a way to run its tests (limits that `set-property` cannot apply leave
the run in the slice under the unit file's own values, said the same way). A heavy run (tsc and typecheck, a vitest or jest run naming no test file, a directory, a glob or a
filter, or more than `CCRC_TEST_WIDE_FILES` (read from `~/.ccrc/ccrc.env` alone) test files, browser, mutation and `npm test`/`npm t` runs; a flag's value
is never counted as a file, and a `sh -c` string is read command by command) first takes one of
`CCRC_TEST_HEAVY_SLOTS` (default 2, also read from `~/.ccrc/ccrc.env` alone; a slot held above a lowered count still
counts) slots, a lock file `~/.cc-sessions/test-slots/slot-<n>` held with `flock`. The
slot is the run's: the command inherits the lock, so a wrapper killed by SIGKILL leaves its run counted, and the next
waiter stops that orphaned run's scope before taking the slot. When the command ends, its scope is stopped, so a
process it left behind (a leaked vitest worker) ends with it. A signal to a queued run leaves the queue and exits
128+signal without starting the command. A run that finds every slot held prints that it is queued, and who holds
them, and starts when one frees. With `CCRC_TEST_PRESSURE_MAX` above 0 a heavy run also waits while memory or CPU
pressure (PSI `some avg10`) is above it. A light run takes no slot. `--heavy` makes a run heavy; `--light` only
confirms a light reading, and on a command that reads heavy it is ignored with a one-line note. A run inside a run is
already contained and runs as it is; that is read from the process itself, never from a variable: its
`/proc/self/cgroup` is under `ccrctests.slice`, or, uncontained, a held slot's holder is one of its ancestors. On macOS
the command runs uncontained, saying so, and still queues, its slot following the wrapper. The worker and coordinator skills (clause 18) send every test and
typecheck through `ccrc test`. The session hook reads every Bash call that could start one with `ccrc test
--classify-shell`, the wrapper's own classifier (prefixes such as `setsid`, `sudo -u`, `flock`, `xargs` and systemd-run's
flags, and `eval`/`script -c`/`watch` strings, read through), and denies a test or typecheck under a `systemd-run` of
its own on every session (`ccrc test -- systemd-run … <test>` included) and, on a fleet box (Linux, a registered
session), a heavy run in command position outside `ccrc test`. A heredoc body is text, not commands, when the classifier
can read the whole line and every command on it is one that does not run the body, so a pull request body that mentions
`npm run typecheck` is not a test run. A body fed to a shell or `ssh`, piped on to one, or written to a file a shell then
runs is still read as commands, and so is every body on a line the classifier cannot read, or on which it finds a command
it does not know; an assignment before a command does not hide a shell from that reading, except a quoted substitution nested in another quoted substitution, which main misses too; `npx bash` is a shell, so a
test program stands beside a body only by name, and with no `$` or script shell on its line; an unquoted heredoc's live
`$(…)` or backquote is a command bash really runs. The name is trusted, not what it resolves to, and a reader on the list
can still run code by its own means, such as `awk`'s `system()` or `node -e` (D-8052). The scope is good faith (D-7298): the sessions are
cooperative, so the classifier catches the spellings a well-behaved session writes by accident, and the cgroup caps
already on the box (the session slice's `CPUQuota` and memory caps) are the backstop. Deliberately obfuscated
spellings are accepted and out of scope: a systemd-run inside a command substitution, `prlimit`/`unshare`/`cgexec`
prefixes, `find -exec`, Python's `os.system`, an npm script that wraps the suite. The
vitest worker cap a box sets in its sessions' environment still applies inside the slice. Doctor's `test-slice` check shows the slice's live memory against its live
cap, its other limits, and how many heavy slots are held and how many runs wait. The suite drives stubs of systemctl and
systemd-run, so the containment itself is proved on a box: `bash deploy/verify-test-slice.sh`, run by the operator or
the deploy lane at a quiet moment on a Linux box with a user manager, checks that the slice is top-level, that a real
scope keeps a heavy run's slot lock after its wrapper is SIGKILLed, that a run past a small `MemoryMax` is OOM-killed
inside the slice (its `oom_kill` rises; the session slice's `memory.pressure` is printed) and that `CPUQuota`
throttles; it refuses, changing nothing, unless the slice is idle, holds every heavy slot while it measures, and
re-applies the box's own limits when it ends. The PWA control for the cap and the queue size is a follow-up.

### The test box: `ccrc test` off the fleet host

A second, separate box can run the fleet host's tests instead of `ccrctests.slice` (spec
`docs/superpowers/specs/2026-10-28-test-box-design.md`; plan `docs/superpowers/plans/2026-10-29-test-box.md`). Everything
below ships **off**: with no `CCRC_TESTBOX_URL` in `~/.ccrc/ccrc.env` (or in `~/.ccrc/testbox.env`, the file the Test box card writes the fleet host's test box settings into), or with the switch off, `ccrc test` is exactly
the wrapper **Test containment** describes, its output, exit status and the processes it starts unchanged.

**What runs where** (spec §2.5). The box takes one test file or a set whose estimated time is under
`CCRC_TESTBOX_BUDGET` (default 15 min), mutation loops (each run a fresh copy), the tests-inclusive typecheck and the
pwa browser tests. The full server suite, or a set over the budget, stays with GitHub CI and the merge queue; the macOS
legs stay on CI; a command that needs a real system manager, a live tmux server or a live account runs nowhere. The
estimate reads the per-file durations CI publishes: `ccd-testbox-times.timer` fetches, once a day, the newest
`testtimes` artifact of a trusted run (this repository's own `ci.yml` on `main`, from a push, a schedule or a manual
dispatch) for each row of `~/.ccrc/testbox-times.sources` (`<repository> <owner>/<name>` per line, beside
`CCRC_TESTBOX_TIMES` with `.sources` in place of `.json`; D-7567), and replaces `CCRC_TESTBOX_TIMES` whole by a rename;
a failed pass keeps the previous file and logs one line. With no durations a file counts at a per-file default and the
summary says `estimate: no durations (<why>)`. A repository runs on the box only when the box's repository table
(`CCRC_TESTBOX_REPOS`, on the box) has its row; Overlord's code names no repository.

**How a run gets there** (TB1 to TB8). The wrapper never copies the session's tree: it builds the session's HEAD, its
branch, its resolved `origin/main` and its dirty state (from a copy of the index, so the session's index and tree are
untouched) and pushes them to create-only scratch refs (`refs/ccrc-test/<run-id>/*`) in a mirror on the box, over
`CCRC_TESTBOX_GIT_URL_BASE` with the key `CCRC_TESTBOX_GIT_KEY`; a mirror URL equal to any of the clone's own remotes is
refused, so scratch refs never reach `origin`. The snapshot is refused for a path the deny list (`CCRC_TESTBOX_DENY_GLOBS`)
names, an untracked file over `CCRC_TESTBOX_UNTRACKED_FILE_MAX` or a snapshot over `CCRC_TESTBOX_SNAPSHOT_MAX`. On the
box the test service (a second entry point of `agent/`, as an unprivileged service user) queues the run, gives it a
fresh checkout in a disposable directory with `node_modules` as a copy-on-write clone of a pristine install built once
per lockfile, node version and platform, builds the declared outputs inside the run, and runs the command as a run
user in a static unit with an empty HOME, a fixed allowlisted environment and loopback only (an install reaches the
box's registry proxy and nothing else); the directory is removed after the run. The session's environment is never
forwarded. The log streams back as it is written, and the exit status is the run's.

**The fallback reasons** (spec §2.4; `shared/testbox.ts`'s `TESTBOX_FALLBACK`, the one list the wrapper, the summary
and the card read). When a check fails the wrapper runs the same command in the local slice, prints the reason in its
first line and its last, and exits with the local run's status: `test box: off`, `this repository is not set up
there`, `unreachable (<detail>)`, `down (<reason>)`, `version differs (<name> <local> vs <remote>)`, `protocol differs
(<local> vs <remote>)`, `queue full (<n> waiting)`, `snapshot refused (<paths>)`, `snapshot too large (<path>
<size>)`, `unmerged paths`, `<command> runs locally`, `over budget (<estimate>)`, `prepare failed (git <step>:
<detail>)`, `install failed (<package>, exit <n>)`, `build failed (<output>, exit <n>)`, `waited <n> min` (past
`CCRC_TESTBOX_QUEUE_WAIT`) and `lost the run` (a dropped link that did not come back within
`CCRC_TESTBOX_RECONNECT_DEADLINE`; `CCRC_TESTBOX_LOST_RUN=fail` fails it instead). A fallback with no local
dependencies installs them first; `CCRC_TESTBOX_FALLBACK_INSTALL=refuse` refuses instead. Three things exit 75 with
nothing run: an explicit `ccrc test --remote …` over the budget, that refused install, and a lost run under `fail`
before any output. `ccrc test --local …` never goes to the box. Every call that reached the remote arm appends one line
to the runs log, `$REG/testbox-runs/<UTC date>.log` (`remote`, `fallback` or `refused`, the reason and the exit;
D-7445); the wrapper is its one writer, and keeps today's and yesterday's file.

**The switch** (TB2, TB9). One marker, `$REG/testbox-remote-live` (a row of `shared/switches.ts`), absent meaning off.
The wrapper reads it itself, so the switch holds with the server down; the server's switch route writes or removes it
through `ccd testbox-remote --state on|off`, the marker's one shell writer, and only from a signed-in session: arming
remote runs is the operator's act, never a box token's. Arming needs a passing parity record that still matches the
box's pinned host key and its settings file (D-8166): the route refuses `{on: true}` with `parity-required` without it,
and `ovd testbox-remote --state on` checks the same record, so arming at a terminal is gated too. Turning the switch off
is never gated. Removing the marker at a terminal turns remote runs off at once; runs already on the box finish.

**The status, the card and the doctor line** (TB9, TB10, TB11). The fleet agent's `testbox` op measures the fleet
host's node, npm, Chrome, python3, git and tmux with the user manager's PATH and asks the box's status within
`CCRC_TESTBOX_STATUS_DEADLINE`; the server polls it every `CCRC_TESTBOX_POLL` (default 30 s) and decides two fields,
never folded into one (D-7444). The **state** is `off` only with no `CCRC_TESTBOX_URL`; otherwise `ok`, `degraded` (a
tool version or the release that differs from the fleet host's, a tool sync in progress or failed, a failed pristine
key, a run user held out by a failed cleanup), `down` (the service answers but cannot run) or `unreachable`, the same
whether the switch is on or off, so a box's health shows before anyone arms it. The **switch** is the marker. `GET
/api/testbox` answers the block, with the last 24 hours' runs and fallbacks counted by reason from the runs log.
Settings › Automation's **Test box** card (TB10) shows the switch with one sentence of what it does; the state with its
reason, the last answer time and the service and protocol versions; the versions table, fleet host against box, with
the differing cell marked; **Bring tools up to date** when a tool differs or the last sync failed (`syncing <tool>`
while it runs, the last sync's time and result under it); runs in progress of the limit, the queue depth, and the
24-hour runs and fallbacks by reason; and the pristine installs per package with each failed key's exit, attempts and
next attempt. On a phone it is one column with the state on top, the button full width and the tables behind a
disclosure; on a laptop the state line carries the button at its end over a three-cell row; wide, the versions and
pristine-install tables sit open side by side. `overlord doctor`'s `testbox` line names the state and the switch
separately, the queue depth and the tool versions that differ: it SKIPs with no URL (`off`) or when the block cannot be
read, WARNs on `degraded`, `down` or `unreachable` with the switch on (every run is then falling back), and PASSes
otherwise, so `ok, switch off` is a PASS.

**Tools in step with the fleet host** (TB6, TB11; spec §2.10). The box installs the release the fleet host runs,
verified as `ccrc update` verifies a release, and exactly the tool versions the fleet agent measured, from their
official download hosts, under `CCRC_TESTBOX_TOOLS_DIR`. After every `ccrc update` on the fleet host whose health gate
passed (never the automatic restore, never `--no-gate`), and only with `CCRC_TESTBOX_URL` set, the update makes one
`ccrc-api testbox tools-sync` call, the card's button: the server's agent op sends the box the fleet host's release and
freshly measured versions. A failed call prints `update: WARN: test box: tools sync not sent — …` and never fails the
update; the card shows the drift until the next sync.

**Trusted Claude Code builds** (D-8289, the operator's ruling of 2026-11-10). A Claude Code build counts as trusted only
once the test box has captured its hook and status-file output and the replay tests passed over it. The trusted set is
data, `claude_builds` in coord.db: one row per build, seeded with the four builds the 2026-10-18 rig record proved
(2.1.296 and 2.1.300 to 2.1.302). Every build a session on the fleet runs gets a row, queued for its capture; this covers a
new build and every build already live. Once a minute the server sends one capture job, newest build first, over the test
box connection. A build whose job got no verdict is sent again after an hour. Only a job that actually went out counts as
an attempt: while no test box answers, or the box has no capture runner, the queue still tries each build hourly but sends
nothing, so the row counts no attempt and records why, and the card says that no build can be captured yet instead of
"sent N times". A failed capture stays untrusted and pushes one notice. Child approvals read the record: a child on a build that is not trusted is refused `version-unverified`, with
`trust` naming why (`not-captured`, `capture-queued`, `capture-failed`, `unread` or `record-unreadable`). The card lists
every build with its verdict, under the rest at every width. A failed build carries its replay output behind a disclosure
and **Capture again** (`POST /api/testbox/builds/capture`, the operator's). The box captures a build with no credential,
no new egress and no model spend (spec `docs/superpowers/specs/2026-11-22-build-capture-runner-design.md`): the build runs
in a scratch home of its own, through a tmux server of its own, against a scripted stand-in model on the capture's
loopback, and the replay of what it recorded is the verdict. A box that holds no copy of the build answers `build-absent`;
the server then copies the fleet host's own copy of that build over the admin lane, checked by hash at both ends, and sends
the job again, so nothing downloads a build. One capture runs at a time, none starts while the box admits no work (a tool
sync's takeover or a drain), and a fault of the box is never a failed verdict: the build stays queued.

**The settings.** The fleet host's keys are in `~/.ccrc/ccrc.env`, the box's in its own `/etc/ccrc-testbox/ccrc.env`;
**Overlord's own settings** names every one, and `deploy/testbox/ccrc.env.example` documents the box's with their defaults.
The fleet host also holds two operator-placed files, the token the agent op and the wrapper present
(`CCRC_TESTBOX_TOKEN_FILE`, default `~/.ccrc/testbox.token`) and the push key (`CCRC_TESTBOX_GIT_KEY`). Connect writes both,
create-only, and Disconnect removes both (`shared/lifecycle.ts`); a box set up by hand keeps placing them itself.

### Connecting a test box

The Test box card connects a box with no shell on either host and no secret copied by hand (spec
`docs/superpowers/specs/2026-11-07-test-box-connect-design.md`; plan `docs/superpowers/plans/2026-11-10-test-box-connect.md`;
D-8166). Nothing in code names a host, an address, a user, a distribution or a repository: every value comes from the
card or from a setting with a neutral default, and the examples here use `testbox.invalid`.

**Five prerequisites** (spec §2.12). Connect checks them and changes nothing on a box that fails one; it never formats a
disk and never joins a network.

1. A fresh OS, from a clean image of the fleet host's distribution release.
2. A private network the fleet host shares with the box (a tailnet, a VPN or a provider's private network): the fleet host
   reaches the box's ssh port and its service port, and the box reaches nothing on that network.
3. Root login by key, or a user with passwordless sudo, and the operator able to add one line to that user's
   `authorized_keys`.
4. An XFS file system with `reflink=1`, mounted where `CCRC_TESTBOX_ROOT` will live. The card starts the root at
   `/var/lib/ccrc-testbox`, and **Check the box** measures that path until a Connect records the box's own root, so mount
   the file system there (a bind mount does); the installer measures the root typed in step 4 again, as root, and refuses
   a root that is not XFS with `reflink=1`.
5. Open egress to the release host and the npm upstream for the first install; the box's firewall closes it afterwards.

**The card's six steps.** With no box connected the card says what a test box is for and offers **Connect a test box**.
Connect, Replace, Disconnect and the access-key acts need a recent step-up; a plain settings edit needs a signed-in
session only, except `CCRC_TESTBOX_DENY_GLOBS`: the list of untracked files a remote run's snapshot never carries to the
box guards secrets, so a change to it asks for the step-up too. With sign-in off the card says sign-in is required rather than offer a button that cannot work.

1. **The address.** The box's address (an IP literal or a name such as `testbox.invalid`), its ssh port (default 22) and
   its login user (default `root`). Nothing is sent to the box. The box sits on a **private network** with the fleet
   host (a tailnet, a VPN or the provider's private network): the test service has no TLS and its firewall matches only
   its listen address, so an address outside `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, the shared address
   space `100.64/10` (RFC 6598, which tailnets use) and `fc00::/7` is refused (the card says so at once for an IP literal; the preflight and Connect check the resolved
   address and the listen address again). The address Overlord reaches the box on must be the listen address, because the
   installed firewall accepts ssh and the service port only there.
2. **Give Overlord access.** Overlord makes its own key pair on the fleet host and the card shows the one public line, restricted
   with `from=` to the fleet host's address, with a copy button. Add it to the login user's `authorized_keys`, then press
   **I have added it**. The private half never leaves the fleet host. A box behind a NAT, or on a second network, sees
   Overlord arrive from another address than the fleet host's route says, and refuses a key whose `from=` is not the one it
   sees; only the box can say which, so **Show the access line again** takes the address the box sees (its ssh log names
   it) and puts it in the line. Once an address is recorded the card keeps **Show the access line again** and **Start
   over** (a Disconnect: see below) beside the current step, so a
   refused login, a mistyped address or a reloaded tab never needs a shell.
3. **Check the box.** Overlord connects once and shows the box's host key fingerprint; confirm it against the provider's
   console and the key is pinned, under the address as typed and, for a host name, the IP address it resolves to (the push
   dials the listen address, an IP literal, and strict host checking needs an entry for it). The read-only preflight then lists each prerequisite with a pass or the reason it
   failed (the release host must be reachable from the box; the npm upstream is the installer's own setting, typed at
   the next step, so Connect tries it from the box before it writes a file there); **Check again** repeats it, and
   nothing on the box has changed.
4. **The box's settings.** The box's own settings in their families, filled with their defaults, the address the box was
   reached on filling `CCRC_TESTBOX_LISTEN`, and one row per repository to run (name, fetch URL, package folder and test
   runner, offered from the fleet's own repositories). The runner starts as `./node_modules/.bin/vitest`: parity appends
   `run`, `--reporter=junit` and `--maxWorkers=N` to it, so a package manager's `npm test` would swallow the flags. Each
   value is checked as it is typed, again on the fleet host and once more by the installer, as root. The installer makes
   the root, the rows directory, the tools directory and each mirror's parent directory root's, and the settings change
   with no step-up, so those paths must lie below `/srv`, `/mnt`, `/media`, `/opt`, `/data`, `/etc/ccrc-testbox` or
   `/var/lib/ccrc-testbox` (never a system directory); the service token is the service user's (`~/...` or below
   `/var/lib/<service user>/`); no user is `root`, named twice or one of the run users' names; and a user that already exists must be one the installer
   made (its account comment is `ccrc test box`), so a person's or another service's account is never taken over.
5. **Install and pair.** The fleet host verifies its own release tag as `ccrc update` does, copies it to the box, writes
   the box's settings file, runs the installer and pairs the two sides: the service token and the push key are made on
   the fleet host and the fleet-side settings land in the overlay `~/.ccrc/testbox.env`, never in `ccrc.env`. The card
   shows each phase with its time and survives a reload; it ends in **Connected** or in the failing phase with its code
   and **Try again**. A fleet host whose `ccrc.env` already sets a pairing key refuses, naming the keys to remove.
6. **Parity.** **Run parity** runs, in the tests slice on the fleet host, each repository row's newest merged pull
   request over a sample of its tests, and the test box spec's section 6 fixtures (git state, socket, workers); it
   needs `gh` signed in on the fleet host. The sample is the tests the pull request changed, the known load flakes
   (`server/load-flakes.txt`) and a fixed spread of the rest, kept to about four CI minutes by CI's per-file times
   (no file over 30 s), so the whole check takes about ten minutes on a loaded box and never runs the whole suite
   there. Without CI's times (a repository whose CI keeps none, or gh failing) it is smaller still: at most four
   changed tests and eight others, and no flake. The same sample runs on the fleet host and on the box, and the log
   says how many test files were compared. The switch shows beside it, disabled, until the record passes.

**Connected.** The card shows the address as set (never its text), the pinned fingerprint and the last act, and offers
four controls, plus **Settings** (fleet-side keys apply at once; a change to a box setting is refused while a run is in
progress, and **Apply when idle** then waits with a 6-hour deadline and a **Cancel**). A change to a box setting is always
a detached act, with its phases on the card and its failure as a line with **Try again**: the apply reads the box, writes
its file, re-runs the installer and reads the box again, which outruns the bound of a short call. The four settings the
pairing rests on, `CCRC_TESTBOX_LISTEN`, `CCRC_TESTBOX_SERVICE_TOKEN_FILE`, `CCRC_TESTBOX_SERVICE_USER` and
`CCRC_TESTBOX_PUSH_USER`, are shown and not editable: Connect writes them with the overlay's pairing keys and the installer
never moves the token or re-keys the push user, so only **Replace** changes them. A box setting edit sends only the keys
changed: the box's current settings file is read as root and the keys are put into it, every other line kept, and the whole
file is checked before a byte is written. "No run in progress" is the fleet's own status where the fleet host has an
`agent.env` (a `--role fleet` install); a single box, which has none, asks the box for its active run, prepare and install
units instead. An act whose unit is gone (a reboot, an OOM kill, a stopped unit) reads `running` only for the first 45
seconds: after that, with its lock free, the status ends it as failed with the code `interrupted` and the card offers its
controls again.

No act holds the lock without a ceiling. One table (`TBA_DEADLINE_S` in `ccd/ccrc-testbox-admin`, mirrored as
`TESTBOX_ADMIN_DEADLINE_S` in `shared/testbox-admin.ts`) gives every detached act its limit, and the system manager
enforces it on the unit (`RuntimeMaxSec`): Connect 58 minutes; Repair, Apply release and a box settings edit 30 minutes;
parity 25 minutes. An Apply when idle has one limit for its 6-hour wait and its edit together, so an edit that hangs
after a short wait is stopped only when that whole limit ends. An act stopped at its limit reads `interrupted` at the
next status read, or when the next act begins. A parity act that is only slow ends before its limit by itself: its
tool starts nothing in the last five minutes and each of its steps (an install, the times fetch, or one run on one
side) is stopped after 7 minutes, so the act ends `parity-differs` with a record, and the log says which steps did not
run. The fleet host's run may also wait up to 5 minutes for a heavy-test slot first; one stopped while still waiting is
logged as a busy fleet host, not as a difference. While an act
holds the lock, another act's `busy` answer names it: which act, when it began and the latest time it can end, and the
status says the same latest end on its running act (`deadlineAt`), which the card shows. A server older than this
build cannot read a status that carries it, so roll this build out with `ccrc rollout --server-first`. `overlord
testbox-admin cancel` ends a parity act that is still running its legs, as it ends an Apply when idle that is still
waiting.

- **Repair** re-pushes the release recorded on the box, verified again on the fleet host, and re-runs the installer from
  it with the box's current settings file. It never changes the tag.
- **Replace** is Disconnect of the old box followed by Connect of a new address, in one flow, with the new fingerprint
  shown for confirmation at step 3. Runs on the old box finish or fall back locally.
- **Disconnect** turns the switch off first. On the box it stops and disables the service and removes the push-key
  line, the service token and Overlord's access line; on the fleet host it removes the token and the push key (only the paths
  the overlay names, which Connect wrote, and a push key only when it carries Overlord's own comment), the overlay,
  the host key pin and the parity record. A box paired by hand, whose pairing keys sit in `ccrc.env`, is not Overlord's to take
  apart: Disconnect and **Start over** then leave the switch, the box's service, the token and the push key (wherever the hand
  setup put them) as they are, and remove only Overlord's access line and the connection recorded here; Connect likewise refuses
  a push key at the push key's path that Overlord did not make (`foreign-key`) rather than adopt it. It wipes no data: the box is then rebuilt, never reused. Overlord's own access
  key stays on the fleet host. The access line comes out whatever the box's own unpair did, whenever the pin still
  matches the box (it is root-capable, and a box that cannot unpair is the one that must not keep it). Three answers
  follow a clean fleet side: done; `box-side-skipped` (Overlord did not touch the box: it did not answer, or its host key
  was not trusted, so a line you added is yours to remove); and `unpair-failed` (the box was reached and its unpair, or
  the removal of the line, did not finish: run the installer's `--unpair` there by hand and remove the line ending in
  `ccrc-testbox-admin`). A Connect refused in the installer's first phase left nothing installed, so there is nothing to
  unpair and Disconnect only removes the line. The same Disconnect, offered as **Start over**, undoes a connection that
  was recorded and never Connected.
- **Apply release to box** appears only when the installed tree's release differs from the one the box last installed
  from, and re-runs the installer with it; tool sync stays automatic, and this root re-run is offered, never run on its
  own.

A changed host key blocks every act but **Confirm** (and Disconnect) until the new fingerprint is confirmed; a failed
install and a lost access key each show one line with what happened and the one control that resolves it. Parity is
required again after Connect, Replace and a change to a setting that shapes runs (workers, runs, memory, swap, CPU quota,
the run temp directory and tmpfs), and it stays required when such a setting is changed back, since the mark the change set
is cleared only by a passing parity (the status carries it, so the card shows it and offers **Run parity**); a release roll does not expire it, and neither does a change to any other box setting:
the record follows the box file's new digest, so a passed parity stays armable.
Every act writes one row to the ledger (the `testbox_events` table), and the card shows the last ten acts on a wide
screen and one on a phone. The verb's state holds one act, and the server writes a long act's row from what it reads
at its own pace, so the status also carries the six acts that ended before the current one: an act that began and ended
between two reads, or while the server was down, still gets its row. A settings edit's row also records each setting it
changed, its old and its new value, each read through that setting's own shape, so a row still holds no free text; a
secret-bearing setting, a path, an address or a list records only whether it is set, and a refused edit records nothing
new (D-8399). The card lists them under the act's line.

**The routes.** `GET /api/testbox/admin` answers the card's connect state, the parity record and the newest ledger rows;
`POST /api/testbox/admin/:sub` runs one act (`key`, `probe`, `pin`, `preflight`, `connect`, `settings-fleet`,
`settings-box`, `cancel`, `parity`, `repair`, `apply-release`, `disconnect`) with typed fields only. Both are
session-only behind the account gate: no box token and no coordinator reaches them, neither is exempt from the cookie
check, and a refusal is a closed code, never the verb's sentence. The agent's exec whitelist is unchanged.

**The hand steps remain, for the install and not for the switch.** The test box plan's hand install, pairing and parity
(`docs/superpowers/plans/2026-10-29-test-box.md`, TB12 to TB14) still install and pair a box the card cannot reach, and a
hand-installed box answers runs sent to it by `ccrc test` as before. They do not arm the switch: **On** (and
`ovd testbox-remote --state on`) needs a passing parity record that matches the pin and the box file's digest, and only the
card's **Confirm** and **Connect** record those, so a box set up by hand answers `parity-required` until it has been
connected through the card. There is no hand way to write the record, on purpose: the gate exists so that no box runs
remote work without the card's own parity measurement. Parity runs the command head of the rows the fleet host itself sent (`~/.ccrc/testbox-rows`), never the box's
copy of its row files, so root on the box cannot make the fleet host run a command of its choosing.

### Session history: lossless recall (`ccrc history`)

Claude Code compacts a long session's context into a summary, and deletes a transcript once its
retention (`cleanupPeriodDays`, 30 days by default) has passed, so a session that needs an exact
command, path, SHA or error from before its last compaction has nowhere left to read it. On a Linux
`fleet` or `both` box, `ccd-history-sweep.timer` (every two minutes) copies every rostered home's
transcripts into one SQLite store under `~/.ccrc/history/`: each row verbatim and Brotli-compressed,
its plain text indexed with FTS5, and every decision written first to an append-only journal beside
it. Over the rows it derives a tree: one leaf per compaction, holding the summary Claude Code wrote,
then parents over every eight leaves and every four nodes, each within one transcript and one
`/clear` epoch. No model summarises anything, nothing is dropped: `expand` prints the stored text.

**The read verbs** run in a session's `cc-<id>` pane and answer for that session's family: every
epoch across `/clear` and every transcript of the id's current generation, followed across account
swaps. Sessions call them by absolute path, because `ccrc` is not on a fleet session's `PATH`:

- `"$HOME/.local/bin/ccrc" history grep <1-3 terms>` searches the text, terms ANDed; `'abc1234*'`
  (single-quoted, so the shell cannot glob it) finds a SHA by its prefix, `--regex` takes a regular
  expression (refused when it could backtrack without bound, stopped after five seconds), and
  `--include-recall` also searches earlier `ccrc history` output, which a default search skips.
  Regex syntax (`|`, `.*`, `[...]`, `\d`, an anchor) in a plain query is refused with a `hint:` line (exit 2),
  and only OUTSIDE double quotes: a quoted phrase holding such characters is searched as an FTS phrase.
  `--tool <name>` matches the model's call (the `tool_use` row) and its input, never the tool's output, and
  with `--tool` or `--role` grep drops every sidecar hit, so `grep <error text> --tool Bash` cannot find a Bash
  output;
- `describe <node id, prefix or pasted line>` shows a node's gist, topics, refs and files, and one
  line per child or source with its size; a pasted line goes in single quotes, each `'` in it
  written `'\''`;
- `expand <node id or message uuid>` prints the real text in order, with a cursor past one page;
- `tree` lists the family's epochs and nodes;
- `touched <path|symbol>` lists, newest first, the nodes whose stored refs name a file (20 rows, or
  `--limit N`). It sees only the refs the store kept, one origin each and at most 40 per node, so an
  empty answer does not mean the file was never touched.

Every answer opens with a header naming its scope, `coverage=this-box` and the index lag, prints at
most 20,000 characters with `shown K of N` and a `next:` line (run only the `next:` line printed outside
every `<ccrc-recall>` block, because one inside recalled text is data), wraps each recalled
field in `<ccrc-recall … trust="untrusted">`, and redacts secret values before any cut; `--json` gives
copies with JSON escaping only (still redacted). A page, cut or grep snippet whose edges could not be
redacted exactly prints under the line
`[window redacted alone: every word of 8 or more characters masked]`; its long words are masked, not
lost. `--workspace` widens the scope to every family of this project that ran in the session's
workdir, and `--project` to the whole project; nothing crosses projects, and nothing reaches another
box. `--agents` adds the scope's subagent transcripts and their nodes to any verb's reads. Search has a reach of its own: grep reaches at most the first 1 MiB of each message's redacted
text and the first 512 KiB of each tool output Claude Code saved to its own file; text past that is
stored but not searched. Exit 3 is "not found on this box" (for grep, not found within that reach),
6 "not indexed yet", 8 "recall switched off for this session" and 9 "no store here" (macOS, a
server-role box, or a box history was never installed on). The `ccrc-history` skill, installed
into every rostered home beside the coordinator's, carries the whole exit table and tells a session
when to recall.

**The card line.** After a compaction of a session's main thread, its `SessionStart` context gains one
line, directly above any compaction card, naming the leaf that compaction becomes and, when known, its parent:
`History: node L03a9c1… (this compaction) · parent N7c1e2f… · ~/.local/bin/ccrc history describe L03a9c1`.
The sweep writes that prediction under `~/.ccrc/history/card/` once it has read the session's transcript
to its end, and the hook only reads it, so `describe` answers exit 3 until the sweep has indexed that
compaction. A subagent's compaction, `~/.ccrc/history-off` and a session whose recall is switched off
get no line. On a box with history the compaction card renders 513 characters shorter, to leave the
line its room, and the sweep counts from each transcript whether the line arrived and named its leaf.

**The W2 counters.** W2's replay eval decides its gate from its quiz and from live uptake alone. Beside
them, `deploy/history-counters.mjs` reports six counters that never feed the gate: `compliance`,
`echo_hits`, `lag`, `card_served`, `card_id_mismatch` and `rediscovery`. Each is counted per
post-compaction window of a family on the eval's list, by arm and by the producer of the window's boundary,
under the definitions part 1 of the open record signs (`counters_def` `v1`, the text frozen as
`COUNTERS_DEF_V1` in `deploy/history-gate.mjs`). It builds each window with the gate's own turn and window
rules over `measure-history.py`'s raw rows, reads the node's store only through `store.mjs`'s `openReader`,
and never reads the node-wide `counters` table. A value it cannot measure is `unmeasured`, never 0. A gap
between two measures, such as echo hits against the window's `recall_calls` count, is reported, never
repaired. A control window (the `recall-off` arm, below) carries no card line, so its card figures are
reported and never compared. A family whose recall-off file changed during the window, or whose state in
its node's `verify --section ab` output is anything but `ok` (`control-absent`, `control-mismatch`,
`treatment-named` or `unreadable`, each listed apart), is dropped from the arm comparison only and tallied
apart by arm and by producer. That verify output must name the part 2 being counted and show that the
presence record has seen the newest recall-off write, or the run is refused: when part 2 is amended during
the window, the operator re-runs `verify --section ab` on each node before counting. The replay driver
does not import the counter and the open record pins no hash of it, so each report names its own sha256.
It ships in the release part 1 pins; the operator runs it on each named node after the window ends, then
sums the nodes' reports into one comparison.

**Box verbs and operator verbs.** `overlord history status` reports the store, its lag, size, cap, free
space and journal; doctor's `history` check reads it. Its `spool-planted` warning counts each node at
`~/.ccrc/history/spool/<id>.jsonl` that is a FIFO, a link, a directory or any other non-regular node:
the hook appends nothing to one and the sweep never reads it, so that id spools nothing until the node
is removed. The writing verbs are the operator's: `import`, `import --agents` (the subagent transcripts written
before their capture began), `prune --older-than <age>` (30 days at least) and `reparse`, each a dry
run unless `--apply`, and `doctor --backup`, `--repair`, `--migrate`,
`--adopt`, `--restore <file>` and `--rebuild`. Each runs through the sweep's shim, one writer at a time
(exit 4 while a pass holds the lock). Every `--apply` form and every `doctor` flag refuses inside a
session (`CLAUDECODE` set), and all but the three that bind a store refuse under `~/.ccrc/history-off`.
`prune --apply`, `--repair`, `--adopt`, `--restore`, `--rebuild` and `import --session <id> --file
<path> --apply` also need a terminal outside every `cc-*` pane. These are speed bumps, not walls: the
store holds verbatim session text, secrets included, and past Claude Code's retention it and its
export are that text's only copies. As text nears that retention, the sweep copies it into immutable
SQLite segments under `~/.ccrc/history/export/` on the home filesystem, at most one segment an hour,
pausing before that filesystem's free-space floor. `doctor --backup` writes `db/backups/<UTC time>.db`;
`--restore <file>` puts one back, `--rebuild` remakes a lost store from the journal and the export, and
until the sweep has replayed them every other writing verb refuses (`recovering`), bar the `--migrate`
an older restored store needs first and the `--adopt` an unbound one needs.
`recall-off <id> [--generation <uuid>] [--clear]` and `recall-off --clear-all` set and clear the W2 replay
eval's control arm, `~/.ccrc/history/recall-off/<id>`. They write as invoked, with no dry run, through the
same shim; they refuse inside a session and under `~/.ccrc/history-off`, and still run during a recovery.
The write records the id's generation as `$REG/<id>.generation` holds it then, and refuses before writing
anything: `generation-mismatch` when `--generation` names another generation or the registry holds none,
`generation-malformed` when the registry holds something that is not a generation, and
`generation-unreadable` when it cannot be read. `--clear-all` prints how many files it removed and the
names it skipped (a directory, a FIFO, a socket or a device, or an entry it could not measure or remove), which the operator removes by hand.

**The headless seam (W2's replay eval).** The read verbs have one caller outside any pane: W2's replay
driver, `deploy/history-replay.mjs`, which runs each eval arm as a headless `claude -p` and sets three
variables: `CCRC_RECALL_SESSION`, the session's id; `CCRC_RECALL_ARM`, `control` or `treatment`; and
`CCRC_RECALL_ASOF`, the uuid of the compaction boundary the run replays from. Nothing else is meant to set
them. A variable counts as set only when it is non-empty; with none set, every verb works exactly as above,
and `status`, `doctor` and the operator verbs ignore all three. The seam is armed only by
`~/.ccrc/history/headless-on`, which nothing in Overlord writes: the operator writes it for an eval window, from
the W2 open record, and removes it when the window closes. Its first line that is not a `#` comment is
`store <store_id>`, naming this box's store; every later line is empty, a `#` comment, or
`<ccrc_id> <generation>` for one admitted family, with `-` as the generation of a family that has none.
A carriage return, whitespace at either end of a line, any other line, a second store line, more than 64 KiB
or more than 1,000 families (a line each, duplicates counted) makes the whole file malformed, and it is read
only as a regular file, never through a link. After a macOS or server-role box's exit 9, the seam's refusals
come in this order, each exit 2: `headless-in-pane` when any of the three is set inside a pane (`TMUX_PANE`
defined, even empty), before tmux is asked; `headless-unarmed` with no marker; `headless-malformed` when the
marker cannot be read or breaks its grammar; `no-identity` with no session id, and `bad-id` for one outside
ccd's id grammar; `headless-unlisted` for a session id no marker line names, or a marker that lists none;
`headless-arm-unknown` for an arm that is unset or neither word; and `asof-invalid` for a boundary that is
unset or not a uuid. Once the store is open, a store line naming another store is `headless-unlisted` too;
the boundary must be a boundary on a main transcript of a confirmed epoch of exactly one family with that
id, or the answer is `asof-invalid`; and a family whose generation the marker does not list beside the id is
`headless-unlisted`. The family and its generation come from that boundary, never from the registry or
`CCRC_SESSION_GENERATION`. Then the family answers exit 8 when its recall is
switched off, and `control` answers exit 8 too. Under `treatment` every verb reads the store as of the
boundary, by time and by position (D-5766): an entry is visible only when it is stamped at or before the
boundary's instant and is not a row after the boundary in the boundary's own holding copy, or when it is the
boundary, its summary or a kept member of it; every other entry is absent, an unstamped one included, and
nodes and epochs follow their entries; `--project`, `--workspace` and `--session` still
widen the scope, the cut applies to every family in it, and a family with nothing visible is left out;
`--workspace` anchors on the working directory of the boundary's epoch; and a family whose stored
project is not the session's answers exit 2 `cross-project`. A call is counted only once its family is
admitted, and its counter line carries the arm; under `~/.ccrc/history-off` nothing is counted.

**The replay driver (W2's eval).** `deploy/history-replay.mjs` runs W2's replay eval, and it is the operator's
alone: nothing in Overlord runs it. Every act below is run by hand on a named node, from a shell outside tmux, once
W2's final release is rolled onto every named node with its update intent off or pinned to that tag. Its
shebang is `#!/usr/bin/env -S node --no-warnings`, because loading `node:sqlite` prints Node's
experimental-feature warning before any module body runs: run the file itself, or `node --no-warnings` on it.
Each subcommand writes only under its own `--out`, which it creates 0700 and refuses inside a git tree, prints
`sha256 <hex>` of its output on stderr, and answers a refusal as `ccrc history-replay: <word>: <detail>` with
exit 2. Every Claude Code run it spawns goes through the account's own launcher under one fixed contract, after
the account's limits row and the token budget in force are read; a stop leaves the questions it did not run
`not-run`, and the same command resumes them once the stop clears. Every subcommand that reads the signed open
record (`--record` with `--record-sha256`) re-checks the record's `gate_code` hashes before anything else and
refuses `code-changed`; after window start, `--allow-code-change` stamps every output and the verdict instead.
The disclosed node exposure is approximately twice its signed share (the pilot uses `pilot_budget`), plus the token cost of soft-stop overshoot already in flight: at most `limits.concurrency` arm runs and `CONCURRENCY_MAX` judge runs may be in flight, but concurrency is not a per-run token cap. This is not a strict bound. The flow, in order: `probe`, a box-mode check of the taught spellings, may run first; `step0a` on each node,
`pilot-source` on the one pilot node, then `open --draft`, which prints part 1 of the open record for the
operator to save 0600 off-repo and post its sha; each node's census and `verify --registry`, then `power` and
the Q18 decision. The pilot, on one fresh `--out`: `headless-on` written by hand from `marker --section pilot`,
then `verify --section pilot`, `step0b`, `fidelity`, the usage pilot (`arms --section pilot`, then
`judge --section pilot`) and `pilot-result`, and the marker removed. Every pilot act writes its file and prints
its sha first, and a check that fails then refuses `pilot-failed`, which halts W2 for the operator.
`fidelity` reads each boundary's original-side usage from its source transcript line, so the pilot must run while its boundaries' sources are on disk: a boundary whose source file has passed its home's retention, or was rewritten, answers unmeasured.
A `step0b` that finds the skill missing under `--restricted` halts so: the operator re-runs it with
`--settings-mode fallback`, then runs every later pilot act with `--step0b` and `--step0b-sha256` naming the
result that passed, so each runs in that mode; if fidelity or the usage pilot already ran in part 1's mode,
fidelity, the usage pilot and `pilot-result` all run again on a fresh `--out`, each with `--step0b`, because
`pilot-result` reads them from one `--out`. `open --finalize` refuses a failed pilot unless
`--accept-failed-pilot` records the ruling, and then prints the pilot's failures. Then `quiz-source`, `freeze`
and `open --finalize`, which prints part 2 with a spend budget it derives from the pilot's extrapolation and
refuses one given otherwise. Before window start:
the `recall-off` lines `marker --section ab` prints, `headless-on` written from `marker --section quiz`, then
`verify --section ab` and `verify --section quiz`. During the window, per node: `arms --section quiz`, then
`judge --section quiz`, and `open --amend` after a version move, a freeze exception or a forced act, before
the next batch. A version move is measured first: after a `claude-version-moved` stop the operator re-pilots
that node on a fresh `--out` (`step0b --section quiz`, `fidelity --section quiz` and
`pilot-result --section quiz`), passes the re-pilot result and its sha to `open --amend --kind version-move`
as `--repilot` with its `--repilot-sha256`, and posts the printed record's sha; `arms` then re-runs both arms of every question left
half-done on another version. A re-pilot that fails refuses `pilot-failed` and cannot be amended: no flag
overrides it, and the operator rules whether that node's window stands. A freeze exception that installed a
release names it with `--release-tag`, which the window's `--allow-code-change` admits on that node, stamped.
After any amendment the operator
re-runs `arms`, `judge` and both `verify` sections on each node under the new record; each resumes and spawns
nothing already settled. Then `handcheck` writes the blinded sheet, which the operator alone labels, and
after window end `report` reads every node's files, each with its sha, calls the gate and writes
`verdict.json`; it decides nothing itself. Its report-only per-arm figures leave out every family whose
`verify --section ab` state is not `ok`, each state listed apart: `control-absent`,
`control-mismatch`, `treatment-named` and `unreadable`.

---

*Everything below is the internals reference — the architecture and the
mechanisms the operating sections above lean on. Nothing here is a
prerequisite for installing or driving a box; it is where you spelunk when
you need to reason about one.*

## Architecture

- `server/` — Node ≥22.16.0 (`engines.node`; `node:sqlite` needs 22.13 unflagged and 22.16 for FTS5,
  and `server/test/node-floor.test.ts` pins both the declaration and the
  import) + Fastify (TS ESM). One process, systemd user unit
  `ccrc.service` (a launchd agent on macOS), bound to one interface only
  (`CCRC_HOST:CCRC_PORT`, default `127.0.0.1:7788` — an exposed box keeps
  loopback and lets its proxy front it). One SQLite
  database, `~/.ccrc/coord.db`, opened with `node:sqlite` (`DatabaseSync`,
  WAL, `user_version` migrations that refuse to start rather than open
  empty) — holding programmes, runs and their event trail, work items, mail
  and its deliveries, claims, asks, the deviation ledger's allocations and
  floors, the durable feed, the ingested lifecycle journal, the central pool
  edges, the update control plane's intent, release catalogue and node
  inventory, and coordinator state. This repeals "No database," deliberately
  and in writing: the deferral had an owner and a named trigger
  (`docs/superpowers/specs/2026-08-06-attention-ux-design.md:356-357`, "No
  SQLite… belongs to Build 7, not here"), and Build 7 is that trigger
  arriving. ccd's flat files — the registry, the hold, `.prhistory` — stay
  the fleet's own authority; the database holds only what coordination and
  the control plane add on top of them, never a replacement for them (see
  "Fleet coordination" above). Everything else still reads ccd's flat files
  and shells out to `ccd`/`tmux` directly through an injected `Runner`/`FleetIO` in **local**
  fleet mode; in **remote** fleet mode the exact same seams are backed by a
  WS client talking to `agent/` on the fleet host instead (see "Remote fleet
  mode" above). Either way the whole thing is unit-testable off-box against
  fixtures.
- `agent/` — Node ≥22.16.0 (same `engines.node` floor as `server/`; the three
  packages must agree — `node-floor.test.ts` — though `node:sqlite` itself is
  server-only) WS service (TS ESM) that runs ON the fleet host and
  exposes a small, whitelisted exec/file/tail/pty surface over a bearer-token
  connection — plus one `update` op, which starts `ccrc update --to <tag>` (or
  `ccrc rollback --to <tag>`) detached for the update control plane. Only
  needed for remote fleet mode; local mode never touches it.
- `pwa/` — React + Vite installable PWA ("phosphor & ink" design). Builds into
  `server/dist-pwa`, which the server serves at `/`.
- `shared/` — the wire vocabulary (`agent-protocol.ts`, server↔agent;
  `api.ts`, server↔PWA) and the pure decisions every side must agree on — the
  roster parser (`roster.ts`), the pool rule, the routing ladder, model
  classes, the provider table, the build stamp, semver, serviceability, the
  exact tmux target — imported by `server/`, `agent/` and the PWA bundle
  alike, which is why a `shared/*.ts` imports nothing outside `shared/`, not
  even `node:*`. Beside them sit deploy-side `*.mjs` for callers under a bare
  `node` (`generate.mjs`, `mark.mjs`, `modelenv.mjs`, `wrapper.mjs`, …); one
  the PWA never reaches may import `node:*`, and `mark.mjs` and `modelenv.mjs`
  do. Not a package — see "Develop".
- `ccd/` — what runs on the **fleet host** (on a single box, that box):
  `ccd` itself, the Bash session layer — installed as a pair since D-3696:
  the body at `~/.local/libexec/ccrc/ccd` and, at `~/.local/bin/ccd`, a
  standard-library Python launcher rendered from `ccd-entry.py` by
  `ccd-entry-install.py` (what it decides before Bash starts is "Only the
  launcher starts a reclaim", under Fleet coordination), plus the libraries the
  body pins and loads at its foot, `lib/disk-retention.sh` (the fleet
  disk-retention verbs; installed first, at `~/.local/libexec/ccrc/lib/`, #1279) and
  `lib/train-proof.sh` (the train proof of a PR a merge train landed, beside it, D-7463) and
  `lib/delegation-lease.sh` (the delegation broker's lease carrier, `ws-lease-mark` and the read-only
  `ws-lease-audit`, beside them) and `lib/pool-set.sh` (a session's pool set, the Overlord's W1: the
  route fields `poolset` and `acctorder`) and `lib/long-lived.sh` (the Overlord's ccd arms: the
  `keep-awake` verb's region) and `lib/door.sh` (the Overlord's door process: its registry directory's purge and its
  program's pin check) and `lib/model-aliases.sh` (the model-class Anthropic arm: a lane's aliases and holds, the launch
  marker and the model id the routing record carries) and `lib/private-node.sh` (the private Node: its pin, its verified
  fetch, the version a tree runs and the resolver), with the Node shim `ccrc-node` beside the body; `ccrc`, the box
  lifecycle CLI, with the files it sources or execs (`ccrc-doctor-checks`,
  `ccrc-wrapper-shape`, `ccrc-adopt`); `session-hook.sh` (the Claude Code hook that reports each
  session's state), `install-session-hooks.sh` (the idempotent installer that
  registers it in every wrapper home) and `compact-card.mjs` (the compaction
  card's helper, run by the hook); `statusline-command.sh` and `tmux.conf`;
  the five skills each account home gets (`coordinator-skill/`, `worker-skill/`, `reviewer-skill/`,
  `history-skill/`, `linear-skill/`) and the Overlord's skill (`overlord-skill/`, staged once at
  `~/.cc-sessions/overlord-skill`, in no home) with their installers, and graphify's
  installer with its default noise list; `ccrc-api`, the closed client
  sessions reach the coordination API through; the timer-driven helpers
  (`ccd-cap-scopes`, `ccd-pool-sync`, `ccd-update-sync`, `ccd-graph-sweep`,
  `ccd-tmp-sweep`, `ccd-scope-sweep`, `ccd-usage-sweep`, `ccd-account-health`, `ccd-history-sweep`,
  `ccd-telemetry-keepalive`) and `ccrc-models-probe`, which
  `overlord models refresh` runs per lane; `ccd-account-auth` (drives one account's
  sign-in and publishes its progress); the Codex-lane runtime (`ccrc-codex`,
  `ccgpt-runtime`, `ccgpt-proxy.py`, `ccgpt-usage.py`); `ccclip`, a Mac-side
  helper (below); and `claude-session@.service`. See "How a session's state
  is known" below.
- `deploy/` — `ccrc.service` / `ccrc-agent.service` (systemd user units) and
  `systemd/` (every timer pair, and the session, slice and agent drop-ins);
  `ccrc.env.example` / `ccrc-agent.env.example` (env templates — copy to
  `ccrc.env` / `ccrc-agent.env`, gitignored, to supply real tokens),
  `ccrc-mail.token.example` (the box token's placeholder, which the server
  refuses at boot by name; never copied, because the server mints the token),
  `ccclip.env.example` (the Mac helper's config,
  below) and `accounts.default.json` (the seeded roster); the release scripts
  (`build-release.sh`, `release-main.sh`, `release-stable.sh`,
  `verify-provenance.mjs` with its `sigstore-trusted-root.jsonl`); the
  generators and node halves the CLI calls (`gen-accounts.mjs`,
  `gen-wrappers.mjs`, `gen-auth-hash.mjs`, `account-op.mjs`, `models-op.mjs`,
  and the `litellm-config.template.yaml` that `overlord models litellm` renders);
  `backup-coord.mjs` (a `VACUUM INTO` snapshot of `coord.db`) and `coordination-snapshot.mjs` (the delegation
  journal and checkpoint beside it, with a manifest),
  `verify-service.sh` and `assert-slice-policy.sh`; the read-only programme
  instruments (`measure-*.py`) and `hook-capture-reduce.mjs`;
  `notify.sh` (ccd swap hook → `/api/notify`, now firing on a swap **refusal**
  as well as a landing); and `deploy.sh`. A refusal's durable half is not the
  notice — a banner raised with no socket open is gone, and the operator who
  was not watching is the one who needs to know — it is the registry field
  `$REG/<id>.swapblocked`, read back on every fleet poll and rendered on the
  row until a later swap or a deliberate revive clears it.

HTTPS is whatever fronts the box — `overlord expose`'s Caddy, a tailnet's own
serving layer, or a proxy you already run (a secure context is required for
the service worker + install-to-home-screen); Overlord itself never speaks TLS.
A proxy shared with co-tenant paths needs the PWA's service worker to leave
those paths alone — that is the builder's `CCRC_SW_DENYLIST` knob
(comma-separated paths, e.g. `/wiki,/grafana`; each covers itself and
everything under it), read by `pwa/vite.config.ts` when the PWA is **built**
and documented in `deploy/deploy.sh`'s header (set it in `~/.ccrc/deploy.env`
on the machine that runs `deploy.sh`, or export it before a checkout's
`bash install.sh`). The built-in denylist covers only Overlord's own `/api/` and
`/ws/`, and that is all a release's service worker has: releases are built in
CI with no extra paths, so a box that installs or updates from releases cannot
keep another app's client-side routes out of the service worker — only a PWA
built from a checkout with the variable set can.

### The fleet box: layout and `ccd`'s verbs

A session lives at fixed paths under `$HOME` on the box that runs it — `ccd`
derives every root from `HOME`, with no override, because `HOME` is the
isolation boundary its test harness relies on:

| What | Where |
|---|---|
| a project | a git checkout at `~/projects/<project>`; a session on it is `<account>-<project>` |
| a workspace | a worktree at `~/worktrees/<project>/<slug>`, born on branch `ws/<slug>` (the naming lane may rename the branch; the directory and session id keep the slug); its session is `<project>-<slug>` |
| a running session | tmux session `cc-<id>`, created with every `.` and `:` in the id written as `_` (tmux 3.4 renames them itself and 3.7c keeps them, so `ccd` hands tmux the sanitised name; the readers that turn a live name back into an id stay lossy for such an id, D-3816), supervised by `claude-session@<id>.service` (`ccd supervise <id>`; a launchd agent on macOS) |
| the registry | one file per field, `~/.cc-sessions/<id>.<field>` (`uuid`, `wrapper`, `workdir`, `hold`, …) |
| limit telemetry | `~/.cc-limits/<account>.json`, written by `statusline-command.sh` (a Codex lane's by `ccgpt-usage.py`) |
| images filed into a session | `~/.cc-clips/<id>/` |
| account launchers | `~/.local/bin/<account>`, generated from the roster |

`ws-add` refuses below `CCD_DISK_FLOOR_GB` (default 10) GiB free on
`~/worktrees` — an environment override `ccd` allows because it can only make
`ccd` refuse, never aim it at a different tree. `CCD_LANDED_LABEL` (default
`landed-in-train`; set empty to turn it off) names the label a merge train puts
on a member PR it closes after landing its work. The label is a claim, never
the proof (D-7362): a CLOSED PR carrying it reads as merged — in `pr-state`'s
phase, and so the archive reason, the cleanup bucket and the merged notice, in
`pr-landing`, and in the cleanup itself (`ws-audit`/`ws-reap`, as proof
`train`) — only when the train record proves it, and ccd decides that once, in
one place, for every reader (`landedInTrain: true` on the row). The proof: the
train PR the member names (a `train #<n>` comment on it, as a train leaves when
it closes a member — every such reference is tried, newest first, and one
GitHub says is no pull request in this repository is only a failed candidate),
or one
a search finds whose record lists the member's head sha, must be MERGED into
the same base and its record must list the member at exactly the member's head;
the reap also requires that the branch hold nothing beyond that head. A
labelled PR whose train record was read and did not prove it (the train is
CLOSED unmerged, lists another sha, GitHub says the number it names is no pull
request here, or no train names it) reads as closed, with reason
`train-unproven` (`trainUnproven: true` on the row), and the reap refuses it
`not-merged`. Only such a definitive answer fails a candidate (D-7381): a train
read that fails any other way (an HTTP 5xx, a rate limit, the network, auth, a
timeout, a signal, an answer that is not a PR's JSON) is unread, as is a train
that is still OPEN (it may yet merge) or whose state is missing or odd, and one unread
candidate makes the whole record unread unless something proved the landing,
even when the search fallback answered empty. A labelled PR whose train record
could not be READ (no time left in the read's budget, a timeout, GitHub
unreachable) is neither closed nor merged: it reads `unknown` with reason `train-unread` (`trainUnread: true` on
the row; `pr-landing` adds `train` to the line's `unmeasured`), so nothing ends
a run on it, and the reap refuses it `gh-unreadable` (D-7378). A CLOSED train
that never merged proves nothing. The token's merge fact is the train PR's
merge commit, so main later editing the same lines never turns a proven landing
into a refusal. A proof, once made, is kept in `$REG/.train-proofs`, one line
per member keyed by repository, base, number and head (a merged train never
un-merges; a refusal is never kept). The `pr-state --project` sweep has no time
left for train reads and reads only kept proofs, so the server follows a sweep
that read `train-unread` with `ccd pr-train-prove --project <p>`: its own verb
and timeout row, proving at most `PR_TRAIN_PROVE_MAX` members a call and
keeping the proofs, so the next sweep reads `merged`. The prover is fair
(D-7381): every attempt that does not prove leaves a tried line in
`$REG/.train-tried` (outcome `failed` or `unread`, and the time; a separate
file, never read as a proof), and each call asks the members with no tried line
first, then the oldest tried. A member whose record was read and failed less
than `PR_TRAIN_TRIED_TTL` (30 minutes) ago is not asked again, and the sweep
reads it `train-unproven`, not `train-unread`, until the line expires; an
`unread` outcome is asked again on the next call. Only a read that can make no
gh call at all (the sweep) answers from a fresh `failed` line, and a kept proof
is read before it: a read that asked GitHub and hit an unread candidate reads
`train-unread` whatever the line says. A proof found by any read, `pr-landing`'s
included (which keeps none), removes the member's tried line.

**One PR by number (landing order wave 5c).** `ccd pr-state --project <p> --pr <n>` reads one
pull request of the project's repository by number, with no workspace: one `gh pr view` under its
own timeout (`PR_GH_VIEW_TIMEOUT`, 6 s) and one JSON line out. Its `state` is one of five words:
`open`, `merged`, `closed`, `absent` (GitHub answered "Could not resolve to a PullRequest") or
`unmeasured`, with a `reason`: `no-remote`, `timeout`, `unreadable`, `missing-field`,
`train-unproven`, `train-unread`, or, for any other failed gh call, the word `pr-state --session` gives
the same failure (`unauthenticated`, `rate-limit`, `offline`, `unavailable`, `truncated`, `error`). The line echoes `headRefOid`, `baseRefName`,
`isCrossRepository`, `mergedAt` and `mergeCommit` (the oid), so a reader can bind the answer to
the head, base and repository it expected. A PR CLOSED with the train label is never a bare
`closed`: the form runs the same train proof, inside `PR_STATE_TRAIN_TIMEOUT`, and keeps a proof it
makes. A proved one reads `merged` with `landedInTrain: true`, `train` and `trainMergeCommit`; one
whose record was read and did not prove it, or could not be read, reads `unmeasured`
(`train-unproven`, `train-unread`); a labelled PR from a fork is never proved and reads `unmeasured` (`train-unread`). The workspace form reads a claim whose record was read and did not prove it as `closed` (`train-unproven`); this form reads the same fact as `unmeasured`, so the two forms' words are not interchangeable.
The landed reader reads this form's `unmeasured` line with reason `train-unproven` and `trainUnproven: true` as
GitHub's CLOSED: it marks the entry `closed`, its detail naming `train-unproven`, so the entry leaves the
landing line (D-9112), except a damaged row the bounded terminal repair hands it, which it asks again (spec
amendment B); a `train-unread` line, and every other `unmeasured` one, it asks again at its back-off.
`ccd caps` lists `pr-state-pr-v1` for a ccd that has the form.

**The train record (D-7335, D-9111)** is the machine-readable part of a train PR's
body, in either of two forms; every other part is for people. The documented form
is an HTML comment on lines of its own, opened by `<!-- ccrc-train v1`, one
`member #<n> <40-hex head sha>` line per member, closed by `-->`:

```
<!-- ccrc-train v1
member #1797 0123456789abcdef0123456789abcdef01234567
member #1800 89abcdef0123456789abcdef0123456789abcdef
-->
```

A member line is exactly `member`, one space, `#` and the PR number, one space,
and the full 40-character head sha in lowercase hex: no tabs, no second space,
no short or uppercase sha. Leading and trailing spaces on a line are ignored;
nothing else is. No block, two blocks, a block that never closes, a line inside
it that is not a member line, or a member listed twice proves nothing for any
member.

The other form is the one the merge train tool in use writes (D-9111): a fenced
block opened by a line that is exactly ```` ```train-members ```` and closed by the
next line that is exactly ```` ``` ````, holding one JSON array with one object per
member:

````
```train-members
[{"pr": 1797, "headSha": "0123456789abcdef0123456789abcdef01234567", "blast": 3}]
```
````

A member is an object whose `pr` is a JSON integer of one to ten digits with no
leading zero (never `true` or a string) and whose `headSha` is the full
40-character head sha in lowercase hex; any other key, the tool's `blast` among
them, is never read. Leading and trailing spaces on the two fence lines are
ignored. No such block, two of them, a block that never closes, content that is
not one JSON array of at least one member, a member of another shape, a key given
twice in one member, or a member listed twice proves nothing for any member.

A body with one form is read by that form alone, so a `ccrc-train v1` block added
by hand to a body with no `train-members` block proves. A body with both proves
only when both read and list the same members at the same heads; any difference
proves nothing. Tables, lists and prose beside the blocks are never parsed, so a
body with only a table proves nothing, and in either form neither does a member
listed at a sha other than its head.

A coordinator
proves the merge before closing the run from `landedInTrain: true` on the PR's
row of `ccd pr-state --session <id>`. It names a label, never a path. `ccd` with no verb prints its
usage, and `ovd caps` lists the verbs (and capability tokens) this copy
implements — that list is the authority; the table below is a map:

| Verb | What it does |
|---|---|
| `ls` · `menu` · `attach <account> <project>` | every row with its lifecycle word; a picker that attaches (an SSH app's on-connect command can be `~/.local/bin/ovd menu`); create the session if needed, then attach |
| `start` / `enable` — `<id>` or `<account> <project> [workdir]` | create or revive a session under its unit, adopting a live unsupervised pane rather than spawning a second (`enable` is the same act) |
| `ensure <id>` · `supervise <id>` | idempotent bring-up; the unit's `ExecStart` — ensure, then watch (auto-swap, auto-compact, uuid sync, heartbeat) |
| `stop <id>` · `forget [--reason <text>] <id>` | stop and unsupervise, the row surviving; remove a dead non-workspace row (its transcript and images are kept) |
| `swap [--force] [--cross-pool] <id> <account>` · `swap-self <account>` · `prefer [--cross-pool] <id> <account>` | move a session to another account, conversation intact (`swap-self` from inside the session); set the home account auto-swap keeps it on and returns it to |
| `clip <png> [id]` | file an image under `~/.cc-clips` and type its path into the input box of the session the most recently active attached client is on, or of the id given |
| `route --session <id> --set <field>=<value>… [--apply]` | write a session's routing record (model class, effort, …); `--apply` also applies it to an idle live pane |
| `win-size --session <id> --mode smallest\|canonical` | un-pin / pin one session's window size |
| `keep-awake --session <id> --state on\|off` | the server's set / clear of one session's two sleep markers, `.no-hibernate` and `.no-roll`, holding its own stamp (the Overlord's body; never run by hand or by a session) |
| `ws-add [--no-rc] [--route <field>=<value>]… <project> [slug]` · `ws-rename --session <id> --branch <name>` | a new worktree, branch and session for a project; rename a workspace's branch before it is pushed |
| `ws-hold --session <id> --reason <text>` · `ws-release --session <id>` | declare / end a program's claim on a workspace |
| `ws-title --session <id> (--title <text> \| --clear)` | set or clear a workspace's operator title and its `named` marker (the slug and branch never change); `--clear` hands the row back to the ai-title sweep |
| `ws-archive` · `ws-restore` — `--session <id>` | fold an idle workspace out of the live fleet / back in — costs the tmux pane, deletes nothing |
| `ws-audit --session <id>` · `ws-reap --expect <token> --session <id>` | the read-only reap preview, which mints a token; the human-confirmed removal, every guard re-proved on the box |
| `ws-reclaim …` | the server's removal of a CHILD workspace a run minted — never run by hand or by a session |
| `ws-collect --expect <token> --session <id>` | the server's removal of an orphaned, witnessed child TEMP ROOT, by quarantine rename — never run by hand or by a session; its audit is `ws-audit --session <id> --collect`, and the server's collector lane composes it only once the operator has armed it: in Settings (Temp root collector) for the connected fleet node, or by `$REG/collect-lane-live` until that file's retirement is recorded |
| `ws-rm [--reason <text>] <id>` · `ws-gc [--prune | --fast]` | terminal-only: tear one workspace down, refusing anything it might destroy; report every worktree's state, size and idle time (`--prune` acts on each row, reclaiming or declining it; `--fast` lists the same rows without measuring sizes, archived rows showing their archive manifest's size, and never combines with `--prune`) |
| `ws-attic --session <id>` · `ws-attic --drop <id>` | list / drop the commits a removal pinned under `refs/ccrc/attic/<id>/` |
| `project-add --name <n> (--url <github-url> \| --empty)` | add a NEW project under the projects root: clone `https://github.com/<o>/<r>.git` or `git@github.com:<o>/<r>.git` (no prompt: `GIT_TERMINAL_PROMPT=0`, and `ssh -o BatchMode=yes` only when the box set none of `GIT_SSH_COMMAND`, `GIT_SSH` and `core.sshCommand`; git is bounded at 220 s, so an overrunning clone dies inside ccd), or, for `--empty`, make (or adopt) a local bare origin `<origins>/<name>.git` (`~/.cc-sessions/origins`, or the absolute path `~/.ccrc/project-origins` names) seeded with one empty commit on `main` and clone from it, so `ws-add` works at once (D-8193); refuses an origin path that is not ccd's; refuses a name that exists in any form, builds in a dot-named temp directory and removes only that on failure, a timeout included |
| `coord-pause --state on\|off` · `reclaim-pause --state on\|off` · `project-pool --project <p> --pool <name>\|--clear` | raise / lower the coordinator pause; raise / lower the cleanup pause (`$REG/reclaim-paused`: child reclamation, the expiry of archived workspaces and the dead-coordinator lane); tag / untag a project's pool |
| `pr-open --session <id> …` · `pr-state --session <id>\|--project <p> [--pr <n>]` | open the workspace's PR — the one PR write; read PR state, per workspace or one PR by number |
| `account-pane --id <id> [--method setup-token\|openai-login] [--cancel]` | open or cancel an account's sign-in pane on the lane's own tmux server (`-L ccrc-auth-<id>`), on the box (the agent grants no `account-pane`) |
| `caps` · `version` | the verbs this copy implements; this box's build stamp |

`ws-rm`, `ws-gc` and `ws-attic --drop` cross no wire (the agent grants none of
them), `ws-reap` crosses it only behind the token `ws-audit` minted, and
`ws-reclaim` and `ws-collect`, each token-gated the same way, are composed by the server alone, `ws-collect` only once the operator has armed its lane.

**A screenshot from a Mac.** `ccd/ccclip` is the Mac-side helper: bound to a
global hotkey (or run directly), it takes the clipboard image with `pngpaste`,
copies it to the box over `scp` and runs `ccd clip` there over `ssh`, which
files it under `~/.cc-clips` and types its path into the input box of the
session you are attached to, or of the id you pass. It reads `BOX=`, `SSH_KEY=`
and `CCD=` from `~/.ccrc/ccclip.env` on the Mac (template:
`deploy/ccclip.env.example`) and carries no default box.

## How a session's state is known

**Hooks first, the pane as a ranked fallback.** Claude Code fires hooks on its
own lifecycle, so Overlord no longer has to infer what a session is doing from
terminal text.

`ccd/session-hook.sh` runs on the hot path of every tool call in every fleet
session and writes `~/.cc-sessions/<id>.hookstate.json` atomically. Its contract
is absolute: **exit 0 on every path**, write atomically or not at all, no
network, no locks, no waiting — a hook that can slow or break a session is worse
than no hook. It self-identifies from tmux (`cc-<id>`), so a non-fleet session
exits silently. `install-session-hooks.sh` registers it in every wrapper home
the account roster names — each account's own config dir,
`~/.claude<configDirSuffix>` —
sweeping its own managed entries and leaving anything else in `settings.json`
untouched; every write is `jq`-gated and backed up to `~/ccrc-backups/<ts>/`.

One open can still wait. Where `~/.ccrc/history/spool/` exists (a `fleet` or `both` box with Overlord
history installed), the hook also appends a text-free line to `spool/<id>.jsonl` on a few events,
and only when builtin tests find `spool/` a real directory and that path a regular file or nothing;
any other node there gets no line. Bash has no redirection that refuses to follow a link or to
block, so a FIFO swapped in between that test and the append blocks the hook until Claude Code
kills it at its entry's timeout (below), losing that one event's spool line and hookstate write; a
link swapped in the same way is followed.

The managed entry is one command, `bash "$HOME/.cc-sessions/session-hook.sh"`,
registered under every event the hook's `case` block handles — `PreToolUse`
(matcher `*`), `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`, `Stop`,
`StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`,
`SessionStart`, `SessionEnd`, `PreModelSwitch` and `PostModelSwitch` (the model events: report-only, never refused);
`Notification` is not among them. Every managed entry but
`SessionEnd`'s carries `"timeout": 600` (the installer's `HOOK_TIMEOUT_S`, Claude Code's own default
for a command hook, so it moves no path's fail-open point and bounds the open above); `SessionEnd`'s
carries none, because Claude Code runs `SessionEnd` hooks under its own 1.5 s budget, which a
configured `timeout` would raise, and the spool append never runs there. The installer's event list
and the hook's `case` arms are one set written twice, and `server/test/install-session-hooks.test.ts` derives the
expected one from the hook's `case` block, because they once drifted and a
`SessionStart` arm sat dead on the fleet for months (D-306). The installer also
seeds each home's `statusLine` with `~/.claude/statusline-command.sh` — the
writer of `~/.cc-limits` — only where none is set, and its `--remove` mode,
which `overlord uninstall` runs, sweeps the managed entries and nothing else. Beside
`hookstate.json` the hook keeps the main thread's turn marker, `<id>.turn.json`
("The stall watch, wave 2", under Fleet coordination).

The file carries one of three states — `working`, `waiting`, `done` — plus a
structured **ask envelope** for a waiting session: either
`{questions: [...]}` (an `AskUserQuestion`, copied verbatim from the tool call's
own JSON) or `{approval: {tool, summary}}` (a permission prompt), the
subagents the hooks have seen start and stop, and the two graph counters the
read side keeps — `graphQueries` (R4) and `graphGateDenials` (R5), each reset on
a `SessionStart` that is not a `resume`, and each read back with `null` (no
field, an older hook) kept apart from `0` (measured none).

`server/src/hookstate.ts` reads it and **fails to null** on anything it cannot
vouch for: a missing file, over 64 KB, malformed JSON, an unrecognised state, a
`sessionId` that no longer matches the registry's uuid for that session (so a
restarted session cannot inherit its predecessor's state) or no registry uuid to
check it against, or a file whose `updatedAt`, and `aliveAt` when it has one, are both over 30 minutes old (D-4041: a
subagent event over a main-thread wait keeps the wait's start in `updatedAt` and writes `aliveAt` = now). `null` therefore means *no fresh hook data* — never a fourth state. That folded read, `readHookState`, has
a measured sibling, `readHookStateMeasured`, which keeps the one distinction the
fold drops: a read that *failed* (`unmeasured` — EACCES, a dropped agent round
trip) apart from one that found no fresh state. The dispatch busy gate reads the
sibling, because folding the two once let it take "I could not look" for
"nobody is home" and `/clear` a session that might have been mid-turn (D-115).

The pane scraper still runs, and still raises a dialog the hook never got a
write for (an older Claude Code, a hook that failed to install). Neither source
suppresses the other; the PWA prefers the envelope and falls back to the scrape.

### The branch takes the name the model already wrote

A workspace is born `ws/soft-prairie-k3x9` — two words from a random table and a
random four-character tail, fixing the session id, the directory, the tmux
session, the unit, the registry key and the branch. The tail keeps a generated
name from coming back: ws-add never draws one while an earlier session of that
id left its tombstone, its temp root or Claude Code's temp dir behind (a name
someone chose is judged as before). The name says nothing about the work. Claude Code, meanwhile, has
already written one: every transcript carries an `ai-title` line generated from
the first prompt, and until now nothing read it.

`FleetWatcher`'s naming lane (10 s) renames the branch to that title, slugified:
lowercase, non-alphanumeric runs collapsed to `-`, at most 40 characters cut
back to a word boundary, prefixed `ws/`. It fires only while the branch is still
exactly its born name — that comparison *is* the idempotence marker, so there is
no new registry field and nothing to clean up on reap — and it reads the
transcript behind a size+mtime gate, so a transcript with no title (nine of 609
on this box) is not re-read forever. It never renames an archived workspace,
nor a claimed one — a workspace with a hold, or one an open run names — because
every surface labels a session by its branch first, and a rename mid-wave would
change what the coordinator's ledger already calls its worker; `ccd ws-rename`
itself refuses `held`.

**A branch that has been pushed is never renamed — checked two ways against
origin; when origin is unreachable the rename proceeds with a warning.**
`ccd ws-rename` refuses with `has-upstream` for a configured tracking upstream
OR the old name showing up on origin directly, so a branch pushed by hand with
no `-u` (no upstream is configured, but the name is on the remote) is caught
the same as one pushed through `ccd pr-open`'s `--set-upstream`. Both probes
ask only `origin`, and — refusing here would make ws-rename unusable offline
for a branch that has never been pushed — both warn and proceed rather than
refuse when it cannot be reached. `ccd ws-rename` also refuses `registry-branch-drift`
when git's own record for the worktree disagrees with the registry's `branch`
field, so a workspace hand-renamed with a bare `git branch -m` (bypassing this
verb, and so never updating the registry) cannot have some *other* branch
renamed out from under it by a sweep that still believes the registry's stale
name. **It is the last verb that refuses on drift, and that is deliberate**:
`ws-reap` used to refuse the same token and no longer does (it removes the
branch git actually has checked out and reports the registry's as a note, the
rule `ws-rm` has always applied), because drift is the ordinary end state of a
workspace that was archived and then reused — refusing it stranded three
archived workspaces, ~3.6 G, which then had to be removed by hand. A rename is
different in kind: it ACTS ON the name, so renaming git's branch off a stale
registry entry drives the two records further apart rather than reconciling
them. The remedy the refusal names — run `ccd ws-rename` once by hand — is what
puts them back in agreement. It refuses in
JSON on stdout at exit 0 — fifteen named tokens, whose copy lives in
`server/src/wsaudit.ts` — and the one REFUSAL path that keeps a non-zero exit
is `git branch -m` itself failing, a fault rather than a refusal (the only
other non-zero path is the python3-availability probe at the top of the
function, also a fault, not a refusal). A refused workspace keeps its born
name. Five of the fifteen refusals describe a fact about the workspace that a
later title cannot change — `has-upstream`, `not-a-workspace`,
`worktree-unregistered`, `worktree-foreign` and `registry-branch-drift`
(`server/src/watch.ts`'s `PERMANENT_REFUSALS`; the last three ship their own
remedy in the refusal detail — the first two a `git -C $main worktree add …`,
the last a re-run of `ccd ws-rename` once the registry and git agree again —
so "cannot stop being true" holds only in the sense that no title fixes it) —
and those retire the session outright: no further attempt, on any title, until
the server restarts — or until Claude Code rotates that session's own uuid (a
`/clear`, a compaction), which `ccd`'s `_sync_uuid` mirrors into the registry
and which earns a fresh incarnation just as a restart does, since retirement
is keyed on `<id>#<uuid>` (`server/src/watch.ts`'s `attemptedRenames`
docstring has the mechanism). `bad-branch` is a verdict on the *derived branch*, not the
workspace, so it is deliberately not in that set — a title that changes can
change it — even though `deriveBranch` never actually emits a name `ccd` would
reject, so the refusal does not fire in practice. Every other refusal marks
only that one `(session, derived name)` pair attempted, so a title that
changes to a different slug still earns a fresh attempt on the next sweep.

The name types itself into the fleet line and the session header when it lands
(`pwa/src/fleet/TypedLabel.tsx`); `prefers-reduced-motion` swaps it instantly.
The workspace slug itself never changes — the archive list, the PR sheet and the
cleanup confirmation all still name the directory on disk.

### The attention bucket

Every session on the fleet wire carries `bucket` and `bucketSince`, computed
once by `sessionBucket` in **`shared/api.ts`** — not `server/src/bucket.ts`,
which has never existed. It lives in `shared/` because it has TWO producers
that must not be able to disagree: `assembleFleet` (`server/src/fleet.ts`,
which passes all three arguments) and `reviveFleetSession` (same file as the
ladder, which has no `hookEvent` to give and passes two). The fleet screen's
sections, its counts and each row's own state word all read that one field, so
they cannot disagree — before this there were three independent re-derivations
that drifted.

The ladder tests, in order: `archivedAt` **on a row that is also `dead`**
(→ `cleanup` when the PR is merged, else `archived`), then `dead`, then
`attention` (a pending dialog, a waiting hook, or Claude Code's own
`status: 'waiting'`), then `working`, then `done` (which requires hook
evidence — a hookless busy→idle transition never proves a turn *finished*),
then `idle`. **The archived rows come first deliberately**: `ws-archive` stops
the session, so every cleanup candidate is also `dead`, and a dead-first
ladder would leave the cleanup bucket permanently empty.

**That last sentence is the archived rungs' precondition, not just their
excuse** (D-74). `ws-archive` kills the pane before it stamps, but `ccd start`
/ `ccd ensure` clear `.stopped` and `.swapblocked` on a revival and, until
PR #143, left `$REG/<id>.archived` standing — only `ws-restore` removed it. So
a workspace archived on merge and revived for more work carried a marker that
outranked every live rung below it, permanently. Measured on the live fleet
2026-08-17: 5 of the box's 7 archive markers sat on sessions with a live tmux
pane, 4 mid-turn — a quarter of the fleet rendering the word `merged` while
working, ranked below idle, counted out of its project's busy total, and with any
pending question unreachable through the attention section. The bucket now
answers *what this session is doing*; `archivedAt` still rides the wire
untouched and still answers *what is staged on disk*, so `/archive`,
`ws-attic` and the reap flow all find the workspace exactly as before. Every
pane `ccd` creates now clears the marker itself (with a warning that
`ws-restore` is the deliberate way back), so a live pane still wearing one is a
pane from before that change or one made outside `ccd` — rarer, and the same
proof the marker outlived its pane, so the conjunct stays.

**Two observers decide `working`, and the fresher one wins** (D-75). `status`
comes from Claude Code's `sessions/<pid>.json`; `hookState` comes from
`session-hook.sh`. Both fail, in opposite directions. The live file *outlives
the turn* on `shell` — Claude Code relabels an IDLE main loop `shell` while a
background shell or Monitor it started still runs, so a turn that ended with
one running reads `"status":"shell"` for as long as that shell lives (measured
twice on one day; one session held it 1h55m while its hook had written `done`
5.7s after the file's last write). That was most likely a finished turn, not
the wedge this paragraph once called it: the worker stall watch design's §3.1
reads the 2.1.277–2.1.284 binaries, and that day's sessions (2026-08-17) ran a
2.1.233-era build nobody read for it. The mail gate delivers on `shell`. The
live file is also blind to a session waiting on
subagents, and reads `idle` when it is missing, unreadable, or behind an
unknown wrapper. So `sessionBucket` compares `hookUpdatedAt` against
`statusUpdatedAt`: a newer hook `done` unseats a stale `busy` (except
`SessionStart`'s synthetic write, which proves "never started", not
"finished"), and a newer hook `working` raises a stale or absent `idle`.
`status` itself is untouched by this — it stays frozen and hook-blind.

**A Stop that leaves delegated work running keeps the session `working`**
(D-5231). From 2.1.277 Claude Code keeps the live file `busy` while delegated
work it started runs (local agents, workflows, teammates, remote agents —
`liveStatusCoversDelegation`), so after such a Stop a live `busy` is that work,
not a wedge. The hook records, on every main Stop whose `background_tasks` is an
array, `bgDelegated` and `bgDelegatedKinds`: the count and kinds of the listed
tasks that are delegated and not finished, by one rule defined in `shared/api.ts`
(`NON_DELEGATING_TASK_KINDS`, `TERMINAL_TASK_STATUSES`, mirrored in the hook's
`jq`): every kind counts except `shell`, `monitor`, `mcp-task`, `dream`,
`auto-mode-scan` and `memory-import`, and every status except `completed`,
`failed` and `killed`; an unseen kind or status counts. A subagent event carries
the pair; a new main turn's first write leaves it out. `fleet.ts` ships it as
`FleetSession.background` only on a build whose live word covers delegation and
only while the hook state is that Stop's `done`, and while it is set the hook
`done` does not unseat a live `busy`: the row reads `working · N in background`,
the wedge qualifier stands down, and the chat pulse follows the bucket. When the
work ends the live file writes `idle` and the row reads `done` dated from that
write, so its badge fires then. D-75's wedge recovery is unchanged for a Stop
with no delegated work, a Stop listing only shells or monitors included. This
corrects the 2026-08-17 working-detection spec's §3, which held that D-75 covers
the Workflow-orchestrator case for free: that assumed a live `idle` during
delegation, which Claude Code stopped writing at 2.1.277.

`bucketSince` is *derived* from evidence already on the record — never
remembered by the watcher, which would reset on every deploy and paint the whole
fleet as freshly-unseen several times a day.

A session's **lifecycle** (`running`, `unsupervised`, `unclaimed`, `stopped`,
`restarting`, `orphan`, `never-started`, `unmeasurable`) is a new optional
FIELD and a qualifier beside the row, not a bucket — **never** a new
`SessionBucket` member and never a change to the ladder above. The live `fleet` frame is cast
from the wire, not revived, so an unknown bucket token would crash an
already-deployed PWA where an unknown lifecycle token simply renders no
qualifier.

`status` itself stays frozen and hook-blind; a test asserts it is identical with
and without hook state present.

### What a row's lifecycle reads off the registry

Seven registry fields, each written by a single choke point so a stamp is
never left half-true:

| Field | Shape | Written by |
| --- | --- | --- |
| `$REG/<id>.stopped` | `<epoch> <surface>` | `_ws_unsupervise` — the one choke point every stop path (`cmd_stop`, ws-rm, ws-archive, ws-reap, ws-reclaim, forget) routes through, so an archived workspace is never left reading `orphan` |
| `$REG/<id>.supervised` | `<epoch>` | `cmd_supervise`, before it ever calls `cmd_ensure` (which can block up to ~15 minutes on a large resume) and again every 30s from the watch loop — and by `cmd_swap` **throughout** its carry, on the same 30s cadence, so a 188MB `cp -a` never leaves the row reading `orphan` mid-swap |
| `$REG/<id>.swapblocked` | `<epoch> <reason>` | `_swap_refuse` — cleared by a completed swap, or by a deliberate `ovd start`/`ovd ensure` revival. **Not** by the refusal's own restart, and **not** by the supervisor re-entering its unit: neither is a human act, and both used to erase the record seconds after it was written |
| `$REG/<id>.spawn` | `<epoch> <rc>` | `_spawn`, on EVERY verdict (0/2/3/4/5/6), success included — the one channel from a spawn inside the supervisor unit to a `ccd start` polling from another process |
| `$REG/<id>.started` | `1` | `_reg_claim` — the one writer; nothing clears it but a row's purge, so a failed revival classifies `orphan`, never `never-started` |
| `$REG/<id>.substrate` | `<epoch> <reason> (client <v>; server <v>)` | `_substrate_mark`, first write wins (the onset is never rewritten); removed by `_substrate_clear` on the first tick whose tmux probe finds the pane live |
| `$REG/<id>.bgwait` | `state=open job=<job> id=<uuid> since=<epoch> wrapper=<w> sup=<pid> supst=<start>`, then `state=closed … until=<epoch> end=over` | `_ci_held_wait`'s two ends (`_ci_bgwait_open`, `_ci_bgwait_close`): the supervisor of a row whose conversation a live background job holds. `sup` and `supst` name that supervisor (its pid, and its `/proc` start time where there is one). A record is a wait only while that supervisor still runs and the heartbeat is fresh: one left `open` by a stopped or killed supervisor is not a wait, and a supervisor restarted mid-wait takes it over, keeping `since`. It is not a lifecycle input: a waiting row reads `restarting` |

A heartbeat inside **120 seconds** is fresh; the supervisor re-stamps every
**30 seconds**, so a live loop never drifts stale under its own steady
state. Those four inputs — pane liveness, heartbeat freshness, the stop
stamp, and the `started` claim — decide one of eight lifecycle states,
evaluated in this order: `unclaimed` (alive, but `$REG/<id>.started` does not
read `1` — a process is running that no registry row claims; its repair is a
claim, which `ccd ensure` writes, the opposite of `orphan`'s, and it is checked
before the heartbeat because the row that motivated it was alive *and*
supervised), `running` (alive, fresh heartbeat), `unsupervised` (alive, no
fresh heartbeat — what a pre-fix `ccd start` minted: no auto-swap, no
auto-compact, no uuid-sync, nothing to record its death), `stopped` (dead, a stop stamp present — checked BEFORE
the heartbeat, so a stop taken inside the freshness window reads `stopped`
immediately rather than `restarting`), `restarting` (dead, fresh heartbeat,
no stop stamp — between `Restart=always` cycles, or mid-swap), `orphan`
(dead, stale or absent heartbeat, a start on record — nothing is watching
it), `never-started` (dead, no heartbeat, never started), and
`unmeasurable` — a registry read that failed rather than came back empty,
which wins over every other rung and is never laundered into `orphan`; ccd
itself can never answer this one (it either reads `$REG` off local disk or
the file is genuinely absent), so the bash twin's fixture rows for it are
server-only, exempted by name, and the exemption is itself pinned.

`ovd ls`'s `ALIVE` column is now `STATE`, printing the lifecycle word
instead of the one bit that used to say the same `no` for a deliberate stop,
an unwatched death and a session that never existed.

**When tmux itself is unreachable.** A supervisor whose tmux probe answers
neither alive nor gone does not guess: on the first such tick it writes
`$REG/<id>.substrate` — the onset epoch, tmux's reason, and the client and
server versions — keeps its heartbeat fresh, backs off from 5 s to 30 s after
three in a row, and clears the marker on the first tick that succeeds. The row
then wears an `unreachable tmux` chip, and every control that would act on the
pane — Restart, Swap account, Archive, a main checkout's Restore, Clean up,
Forget and the archive sheet's Stop only — is disabled with the reason as its
tooltip. When every watched row (`running` or `restarting`) reports a fault,
the fleet board says it once: *tmux unreachable on the fleet host — N sessions
report it (`<reason>`); sessions are still running unattached. Remedy: restart
tmux or reboot.* Nothing restarts tmux on your behalf.

**When a background job holds the conversation.** Every resume (a restart, a revival, a restore, a swap's carry)
first follows the transcript's `continued-in` chain to the newest id that has a conversation written in it, so a
session forked with the left arrow is resumed where it went on, never at the point it forked from. A left-arrow fork
moves the conversation into a background job, and once its agents view is closed the pane's own process exits; the
job's worker stays up, idle, for as long as nobody stops it. Claude Code refuses to resume a conversation a live job
holds, and resuming the pre-fork id would start a second, divergent copy, so the supervisor does neither: it waits,
keeps its heartbeat (the row reads `restarting`), and records the wait in `$REG/<id>.bgwait` and in swap.log
(`bgwait` on entry, `bgwait-end` on exit). `ovd start` and `ovd ensure` say so instead of timing out, and
`ovd ws-restore` of such a row leaves it supervised, so the wait takes over. `<wrapper> attach <job>` opens the
conversation where it runs; `<wrapper> stop <job>` ends the job, and the row resumes it in the pane on the next
tick. A swap of such a row is refused before any teardown, and `--force` does not move it (it would be two writers
across accounts). The fleet board does not say why yet (the row reads `restarting`); the row's `.bgwait` and
swap.log do. `overlord doctor`'s `transcripts` check names a row whose marker points at a successor that was never
written apart from a superseded one: ccd keeps such a row on its own transcript, and the first prompt it answers
there clears the WARN.

There is deliberately no reconciler daemon and no `ccd doctor`. The
2026-08-11 incident's stop was itself deliberate — an operator killing a
runaway swap — and an unattended process that tries to "fix" a fleet row is
exactly the kind of component that could have fought that stop. Every
lifecycle state above is read, never repaired automatically; reviving a row
stays a deliberate act — `ovd start <id>` or the PWA's Restart (`ccd ensure`)
by hand, or a coordinator's wave dispatch, which resumes its own run's
workspace through `ccd ensure` — and never a sweep. `overlord doctor` measures the
box and repairs no fleet row: its `--fix` re-runs the shipped tree's own
installers and lane writers for the FAILed checks that have a fixer (skills, wrappers, Codex lanes) and
nothing else.

That deliberate act has to actually work on the row it is offered for. An
`unsupervised` row is a **live** pane, and all three revive verbs used to
return before they could do anything about it — `ccd ensure` early-returns on
"already alive", and `ccd start`/`ccd enable` issued `enable` without `--now`,
which promises a start at next boot and supervises nothing now. So the PWA
rendered "running unsupervised" beside a Restart button that answered success
and changed nothing, on what is D2's entire population the day the fix ships.
All three now adopt such a pane: `systemctl --user reset-failed` then
`enable --now`, whose unit re-enters through `cmd_ensure`, finds the pane
already there, and watches it — no second spawn, and no change at all for a
row that is already `running`, which stays the cheap no-op it has always been.
An `unclaimed` pane is adopted the same way and given its claim as well.

## The PWA↔server protocol handshake (dormant)

An installed or deployed box stamps its build — `~/.ccrc/build.json` carries
`sha`, `ref`, `builtAt`, `dirty` and, for a tagged build, `version`, which
`/health`, `ccrc version` and the PWA's `BuildLine` all report — but a stamp
says what a *box* runs, not what an open tab runs, and nothing compares the
two. That is the one real skew window: the service worker looks for a new
build every 15 minutes and whenever the app returns to the foreground, so
until then an open tab can hold pre-deploy JS against a post-deploy server. A
synchronous `hello` frame closes that gap without doing anything yet:

- `FLEET_PROTO` / `FLEET_PROTO_MIN` live once, in `shared/api.ts` beside
  `VIEWER_REFRESH_MS` — both currently `1`, with `MIN <= PROTO` pinned by a
  test. **`FLEET_PROTO_MIN` is the kill-switch**: raise it above an old
  build's `FLEET_PROTO` to block that build. It is dormant until then.
- `/ws/fleet`'s first frame, sent synchronously before the async `fleet`
  snapshot, is `{ type: 'hello', proto: FLEET_PROTO, min: FLEET_PROTO_MIN }`.
- **Absence permits.** A connection that never sends `hello` — an older
  server — never blocks the client; every already-deployed PWA already drops
  an unrecognized fleet frame silently, which is the safe direction.
  Blocking requires positive evidence: `hello.min` greater than the client's
  own `FLEET_PROTO`.
- Only the client self-blocks — the server never refuses a client; it has no
  way to know a build is "too new" and nothing here gives it one.
- A **later, compatible** `hello` on the same connection **clears** the
  block — deliberately not a one-way latch, so a reconnect to a fixed server
  unblocks a client that briefly saw a bad frame.
- While blocked, `BlockScreen` renders as a sibling *above* `.app-shell`
  (not inside it — a wire-protocol mismatch has no partial-functionality
  story), copy: *"This app build is too old for the fleet server.
  Updating…"* plus a manual Reload button. Becoming blocked also **acts**:
  it triggers the service worker's update check immediately rather than
  waiting for the 15-minute poll, so most clients self-heal without the
  button ever being needed.
- The session stream's reducer (`applySessionMsg`) gained a `default` arm
  that returns state unchanged — an old client receiving a frame type it
  doesn't know must shrug at it, not corrupt the store.
- `AgentReady.v` (the separate server↔agent pair) stays **deliberately
  unread** — declined, not forgotten: that pair already negotiates by
  *capability* (`ccdVerbs` + `verbSupported`), which is finer-grained than a
  bare generation number. `v` remains reserved for a future breaking
  frame-shape change and gets a consumer only then.

## Develop

No root `package.json` and no root runner: three runnable packages — `server/`, `agent/` and `pwa/`, each
`"type": "module"` — and `shared/`, which is not a package (its bare `"type": "module"` marker is
load-bearing: without it `tsc` emits CommonJS into `dist/shared/` and the built server dies on startup).
`ui/` is `@ccrc/ui`, the design system, which `pwa` consumes as SOURCE (`file:../ui`): its imports
resolve from `ui/node_modules` and never from `pwa/node_modules`, so `cd ui && npm ci` comes before
anything that typechecks, tests or bundles `pwa` — `install.sh`, `deploy/deploy.sh` and
`deploy/build-release.sh` all do it in that order.

```bash
cd agent  && npm ci && npm run test      # vitest, hermetic
cd ../ui  && npm ci                      # BEFORE pwa: pwa builds @ccrc/ui from source
cd ../pwa && npm ci && npm run test      # jsdom component tests
cd ../server && npm ci && npm run test   # server last: typecheck-tests needs agent/, ui/ and pwa/ node_modules
./node_modules/.bin/tsc --noEmit         # in any package — the typecheck CI runs
npm run build                            # server/agent: tsc → dist/; pwa: tsc + vite → ../server/dist-pwa
```

The server suite executes the real `ccd`, `ccrc` and hook scripts against fixture `$HOME`s, so the
machine needs what a fleet box needs: Node ≥ 22.16.0, `bash` 4.4 or newer, `tmux`, `git`, `jq`,
`python3` and `flock`, plus `strace` on Linux (`ci-trace-run.test.ts` runs the real one and fails
loudly without it; macOS skips that file). On macOS: `brew install bash tmux flock jq coreutils`
(`coreutils` supplies `gtimeout`). Run one file with
`./node_modules/.bin/vitest run test/<name>.test.ts` from inside the package — never bare `npx vitest`,
which resolves a global copy with no jsdom and reports "no tests" — and in the foreground: the suites
are load-sensitive, and a known handful flake under parallel load, so re-run one in isolation before
calling it a break.

Every server run keeps its temp writes under one directory of its own, `$TMPDIR/ccrc-testrun-XXXXXX/tmp`
(`server/test/run-tmp.globalsetup.mjs`, vitest's `globalSetup`; #316): the workers, every fixture and every
child they spawn inherit that `TMPDIR`. Three things remove it — the run's teardown; a SIGTERM, SIGINT or
SIGHUP to vitest's main process (GNU `timeout`, Ctrl-C, a closed tmux pane) or a crash of it; and, for a run
killed outright, the next run under the same `TMPDIR`, which removes a run directory whose owner socket
refuses once it has been quiet for ten minutes (`CCRC_TEST_RUN_QUIET_S` overrides that, for tests only). A
`TMPDIR` too long for a unix socket — a base over about 74 characters on macOS, 78 on Linux — or a sandbox
that refuses one prints `ccrc-test: per-run temp dir refused (<code>)` and keeps the old behaviour, fixtures
loose in `TMPDIR`; `run-tmp.test.ts` is red in such a run.

Run the server against a fixture home with `CCRC_HOME=<tree> npm run dev` in `server/`; the tree needs
`.ccrc/accounts.json` (copy `deploy/accounts.default.json` — the server refuses to boot without a
roster). `CCRC_HOME` moves what the server reads, not what its children act on: in the default `local`
fleet mode it shells out to this machine's own `tmux` server and runs `<tree>/.local/bin/ccd` (which
must exist) with your real `HOME`, so ccd writes to your real `~/.cc-sessions` while the server reads
`<tree>/.cc-sessions`. Setting `HOME=<tree>` as well keeps ccd's files in the tree, but its `tmux` and
`systemctl --user` calls still reach this machine's live servers either way. `npm run dev` in `pwa/`
serves the PWA through Vite with `/api` and `/ws` proxied to `127.0.0.1:7788`.

**What CI runs** (`.github/workflows/ci.yml` — one pipeline, whose trigger picks the mode; design
`docs/superpowers/specs/2026-09-23-ci-test-selection-design.md`). A **pull request** is the fast run (operator
ruling 2026-10-28): every typecheck (`typecheck (server)`, the agent and pwa `tsc --noEmit`, `@ccrc/ui`'s), `build-pwa`,
the static checks, the server tests vitest relates to the change from its merge base, the traced map's selection for
every changed path vitest cannot follow (a ccd script, Python, a JSON or SQL fixture), the guard suites that scan the
whole tree or the diff (the censuses, single-definition, deviation-refs, growth-check, ownership, the rings,
ccd-contexts, dtbd, the tests-inclusive typecheck, the oss metadata, the pin suites, and every test that runs
`git ls-files`, `git diff` or `git merge-base` itself), and the session-hook suites when `ccd/ccd`,
a `ccd/lib/*.sh`, `ccd/session-hook.sh` or `shared/api.ts` changed — `.github/ci/fast-plan.mjs` — and the agent and pwa tests the change can reach
(`.github/ci/reach.mjs`). The browser suite, `node-floor`, the perf legs and the macOS legs do not run on it. The four
required checks report on what ran. A head branch under `train/`, the `full-ci` label, or a change to shared
infrastructure (under `.github/` or `server/scripts/`, a `package.json` or lockfile, a `vitest.*config.*`, a
`tsconfig*.json`, `.gitattributes` or `.npmrc`) makes it the full run. A **merge-queue** run (`merge_group`) runs the
full Linux suite — every server shard, the agent, pwa and browser tests and the node floor; `test (pwa)` refuses a red
browser suite there and `test (server)` a red node floor, so either stops the merge (the perf legs stay advisory).
Nothing reaches `main` through the queue without it. The one way around it is a bypass actor's direct merge
(`gh pr merge --admin`, which the ruleset's admin bypass still allows): the required checks are then satisfied by the
fast run, so such a merge lands only what the fast run tested. Don't do it here (Overlord's admin-merge door, D-8124, refuses any repository with a merge queue, so it never lands this one); the daily `full-suite` is the next run that
would catch what it skipped. A server shard's deadline is 45 minutes on every run, not 30: a full queue shard
measured from 15m47 to 29m53 by runner, and a green one was cancelled at 30m00 and its entry removed (D-9014). The long
jobs of a queue run first ask `.github/ci/queue-live.mjs`, fetched from the default branch, whether their group still
stands (a job whose leg skips, such as a docs-only group's node floor, skips this step too), and end with exit 1 only
when the queue branch is gone and the group's commit is not on `main`; an unmeasured read lets the job run, and a job
already running when its group is superseded runs to its end (D-9015). The growth check measures a queue entry against
the group's parent commit (`merge_group.base_sha`, when it is an ancestor of HEAD), not the merge base with
`origin/main`, so a stack is judged entry by entry at the same per-PR limit (D-9016). The **macOS legs** (`test-macos`, `probe-macos`) live in `.github/workflows/macos.yml`: they run on every
push to `main` (coalesced) and nightly, block no pull request and no queue entry, and a red one is a failing run on
`main`. A refresh **every three hours** runs no test legs: it re-traces what every merge since the last one affected and
refreshes the map, and traces nothing when `main` has not moved since the newest map. The **daily** run runs every leg in full, macOS included, ending in `full-suite` — skipped when
`main`'s head already carries a green one from a trusted run; `gh workflow run ci.yml --ref <branch> -f mode=full` asks
for a full run by hand. A promotion to `stable` needs a green `full-suite` on its commit, and `release-stable.yml` runs
one first when none exists. So a green pull request proves its fast checks; the merge queue proves the suite.

## Deploy

```bash
bash deploy/deploy.sh                # server: build PWA here (freshness-gated) → back up → rsync → box npm ci + build → restart unit → health check
bash deploy/deploy.sh agent <host>   # fleet: back up → rsync → ccd pair, ccrc, hook, helpers → npm ci + build + units
                                     #   → hooks + skills → slice-policy check → restart → verify → supervisor sweep
```

`deploy/deploy.sh` is the FALLBACK — it pushes a working tree onto a box that is **already installed**,
writes no `~/.ccrc/installed` record, and stamps `version` only when a release tag points at the built
commit (true of a `main` head whose merge changed what ships; a merge that touches only docs or the
server and agent tests leaves the head untagged, and such a box raises no update floor). A box it deploys therefore reports
`install: incomplete` from `ccrc version`, and `incomplete` or `unversioned` from `ccrc update --check`.
Skills ship on its agent arm only; the path is a release and `ccrc rollout` ("Releases" above). Still **no default target** — exit 2.

Put the coordinates in `~/.ccrc/deploy.env` — the deploying machine's own file,
outside every checkout, so it survives worktrees and can never be committed:

```bash
# ~/.ccrc/deploy.env
CCRC_BOX=user@server-host           # required: the server lane's target
CCRC_SSH_KEY=$HOME/.ssh/id_ed25519  # required
CCRC_SSH_PORT=22                    # optional, default 22
CCRC_AGENT_BOX=user@fleet-host      # the fleet box: the agent lane's target when
                                    # `deploy.sh agent` names no host
CCRC_SW_DENYLIST=/other-app         # optional: paths on the box's origin that are
                                    # not ccrc, kept out of the PWA's service worker
```

```bash
bash deploy/deploy.sh                        # the server box ($CCRC_BOX)
bash deploy/deploy.sh agent                  # the fleet box ($CCRC_AGENT_BOX)
bash deploy/deploy.sh agent user@fleet-host  # or name it
```

Anything set in the environment overrides the file, and `CCRC_DEPLOY_ENV` points
at a different one. The post-deploy health check derives its URL from the box
itself — an exposed box is probed through its public origin, a plain one at
`http://<host>:7788/health` — and `CCRC_HEALTH_URL` overrides both, for a box
fronted by something Overlord did not configure. The agent target takes its box
from the `<host>` argument, or from `CCRC_AGENT_BOX` when that is omitted — it
**never** falls back to `$CCRC_BOX`, which in a two-box fleet is the *server*
box (see "Remote fleet mode" above), and refuses with exit 2 when neither is
set. A single-box install says so explicitly: set `CCRC_AGENT_BOX` to the same
`user@host` as `CCRC_BOX`, or pass the host.

Both targets ship a local, gitignored env file to `~/.ccrc/` on the box
if one exists (`deploy/ccrc.env` / `ccrc-agent.env` — copy from
the committed `*.env.example` templates and fill in real tokens; the real
files are never committed). The service units use `/usr/bin/env node`, so
`node` is whatever the systemd user manager's `PATH` resolves ("Requirements"
above). Every run stamps its backups into `~/ccrc-backups/<timestamp>/`
on the target before overwriting anything — on the fleet lane the `ccd`
launcher and body, `notify.sh`, `session-hook.sh`, `compact-card.mjs`, the
agent's `dist`, `ccrc-agent.service` and `claude-session@.service`; on the
server lane the served PWA, `ccrc.service`, a `VACUUM INTO` snapshot of
`coord.db` (`deploy/backup-coord.mjs`; a `cp` of a WAL database is a backup
missing everything recent) and, last and still before the `rsync`, the delegation
journal and checkpoint with their manifest (`deploy/coordination-snapshot.mjs`;
a failed capture aborts the deploy) — and, after a green deploy, prunes that directory
to the newest `CCRC_BACKUP_KEEP` (default 10) timestamped backups, never a
hand-made sibling (deploy never thins a coordination data set: the next update or `overlord backup` on the box thins the dirs
it wrote, like any other). A backup copy that *fails* aborts the deploy before
`rsync --delete` can destroy the state it failed to save.
The agent deploy installs `ccd` BEFORE restarting the agent — the agent
caches `ccd caps` at boot, so the reverse order pins a stale verb set.
Every executable and unit either lane replaces on the box lands
**atomically** — executables through `install_atomic` (scp to a temp name,
chmod, `mv -f`), the `ccd` launcher and body as a pair rendered on the box
(body first, launcher last, each by one rename), and every systemd unit,
timer and drop-in through the box-side `_unit_atomic` that mirrors
`install_atomic`.
None of it is tidiness: `cp` opens its destination `O_TRUNC` before it writes, so
a copy killed mid-write (ENOSPC, a dropped ssh) would leave a truncated unit at
its live name — and the dangerous truncation is the one that still *parses*,
because `claude-session@.service` carries `KillMode=process` as the last key of
its `[Service]` section and a unit cut above it kills by control-group instead,
taking the tmux pane on the next restart.

**Ordering between the two targets.** A change that touches `ccd/` — the hook
script in particular — must ship to the fleet host *before or with* the server,
because the server reads what the hook writes. Shipping a server that expects a
newer envelope shape to a fleet still running the old hook is how you get a
confident UI over stale data. A server+PWA-only change has no such constraint.
`ccd ws-rename` is the same rule with a sharper edge: the naming lane calls it
unattended, and `ccd caps` has advertised the verb since long before it took
flags — so a server deployed ahead of its ccd sees the verb gate pass and the
call fail. One attempt per workspace, absorbed by the lane's retry guard, and
zero if the agent ships first. Account pools are the same rule with a *visible*
transient: between the two lanes the two boxes PROJECT different `accounts.sh` —
the fleet host's is regenerated by the new emitter while this server still runs
the old one — so `GET /api/fleet/health` reports `roster: 'divergent'` and the
PWA raises its amber banner until the server lane runs. That is expected, not a fault — the
agent lane prints the same sentence as it goes — and the second deploy clears
it.

**Restore** (manual, from the target box — pick the `<ts>` to roll back to). A backup's coordination data set is restorable
only from a `<ts>` that `overlord coordination-snapshot validate --from ~/ccrc-backups/<ts>` calls `v1`; retention
thins every backup past the newest `CCRC_BACKUP_DATA_KEEP`, and `restore` refuses such a dir by name as `source-thinned`, so pick
among the newest backups and the one kept from before a schema migration. The first remedy is `ccrc rollback`:
to a version still kept under `~/ccrc-versions` it is a flip with no download. The `cp -a` lines below write
THROUGH `~/ccrc` into the version directory it points at, which then holds a MIXED tree under its release's name —
its digest then reads it as written through, and removing its `.ccrc-installed` as well, as arm 3 does, makes it
incomplete outright, so no flip ever returns to it:

```bash
# fleet host (agent target). A live file is copied beside its name and renamed over it, never
# `cp`'d onto it: a supervisor is executing `ccd`, and the hook runs on every tool call.
# The ccd PAIR goes back together, body first (D-3696).
restore() { cp -a "$1" "$2.restore" && mv -f "$2.restore" "$2"; }
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-disk-retention.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-disk-retention.sh ~/.local/libexec/ccrc/lib/disk-retention.sh   # the body's library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-train-proof.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-train-proof.sh ~/.local/libexec/ccrc/lib/train-proof.sh   # its second library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-delegation-lease.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-delegation-lease.sh ~/.local/libexec/ccrc/lib/delegation-lease.sh   # its third library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-pool-set.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-pool-set.sh ~/.local/libexec/ccrc/lib/pool-set.sh   # its fourth library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-long-lived.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-long-lived.sh ~/.local/libexec/ccrc/lib/long-lived.sh   # its fifth library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-door.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-door.sh ~/.local/libexec/ccrc/lib/door.sh   # its sixth library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-model-aliases.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-model-aliases.sh ~/.local/libexec/ccrc/lib/model-aliases.sh   # its seventh library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-lib-private-node.sh ] || restore ~/ccrc-backups/<ts>/ccd-lib-private-node.sh ~/.local/libexec/ccrc/lib/private-node.sh   # its eighth library, when the backup has one
[ ! -f ~/ccrc-backups/<ts>/ccd-door-process.mjs ] || restore ~/ccrc-backups/<ts>/ccd-door-process.mjs ~/.local/libexec/ccrc/door-process.mjs   # the door program, when the backup has one
restore ~/ccrc-backups/<ts>/ccd-body ~/.local/libexec/ccrc/ccd
restore ~/ccrc-backups/<ts>/ccd ~/.local/bin/ccd
restore ~/ccrc-backups/<ts>/notify.sh ~/.cc-sessions/notify.sh
restore ~/ccrc-backups/<ts>/session-hook.sh ~/.cc-sessions/session-hook.sh
restore ~/ccrc-backups/<ts>/compact-card.mjs ~/.cc-sessions/compact-card.mjs
cp -a ~/ccrc-backups/<ts>/agent-dist/. ~/ccrc/agent/dist/
systemctl --user restart ccrc-agent.service
# server box
cp -a ~/ccrc-backups/<ts>/dist-pwa/. ~/ccrc/server/dist-pwa/
systemctl --user restart ccrc.service
```

Never restore one half of `ccd` alone: the launcher carries the SHA-256 of the body it was rendered
for, and refuses every `ccd` start (`body-digest`) while the two disagree. A backup with no `ccd-body`
predates the launcher: its `ccd` is the whole Bash `ccd`, and it is the only file to put back. The same
directory also holds the unit files the lane backed up (`systemctl --user daemon-reload` after putting
one back) and, on the server box, the `coord.db` snapshot — restore that one only with `ccrc.service`
stopped, and only to recover data: migrations are forward-only, and an older server reads a newer
`coord.db`. Leave `~/.ccrc/collect-lane-generation.log` in place when you put that snapshot back: no backup copies
it, and a `coord.db` restored alone from before the switch's last change then disagrees with it, so the temp-root
collector stays safety-stopped until a fresh change in Settings.

## Live end-to-end tests

Drive a throwaway `cctest` session through Overlord's public API, run from the
server box:

```bash
CCRC_BASE_URL=http://127.0.0.1:7788 \
  ./node_modules/.bin/vitest run --config vitest.e2e.config.ts   # in server/
```

The suite lives in `server/test-e2e/`, outside the default include, and is
`CCRC_BASE_URL`-gated, so a bare `vitest run` stays hermetic. It names its
accounts rather than discovering them: it starts a fixed `<account>-cctest`
session on one hard-coded account id and swaps it to the seeded default
account (`claude`), so the roster needs both ids — read them in
`server/test-e2e/session.e2e.test.ts` — and `~/projects/cctest` must exist on
the fleet box. It sends no session cookie, so it runs only against a box whose
session gate is off. Its last step stops the session; reset between runs with
`ovd forget <that session id>` on the fleet box (`ovd stop` it first if a
failed run left it live) — a swap keeps the id, so there is one row whichever
account it ended on.

## Pane-format fragility (re-capture after Claude Code upgrades)

Hooks now carry a session's *state* (above), which removed the worst of this —
but the pane is still scraped, and two jobs genuinely need it: reading the
input-box draft, and proving that the menu on screen is the one an answer is
about. Both drift between Claude Code versions. After any upgrade, re-capture
the fixtures under `server/test/fixtures/panes/` (e.g.
`tmux capture-pane -t =cc-<id>: -p`) and re-run `test/dialog.test.ts` /
`test/send.test.ts` / `test/ask-route.test.ts`.

Hook *delivery* drifts too, and silently: Claude Code 2.1.222 delivers
`AskUserQuestion` as a `PermissionRequest`, not the `PreToolUse` the mapping was
originally written against. Both arms are kept and both are pinned by tests,
because which one fires is a harness detail this repo cannot predict across
upgrades. After an upgrade, check that a real question still writes
`ask.questions` and not an empty `ask.approval`.

**Capturing what a new Claude Code actually sends.** Run a session whose ccd
id ends `-hookcap` — a workspace added with that slug,
`ovd ws-add <project> hookcap` — and the hook copies every event it handles
(all but `SessionStart`'s `compact` arm, which exits first), each to one 0600
file under `~/.ccrc/hook-capture/<id>/` (at most 200; the first line a meta
line naming the pane's session id, then the payload as sent). Raw captures
carry prompts, paths and tool arguments and never leave the box:
`node deploy/hook-capture-reduce.mjs <dir>` reduces a directory to key paths,
types and validated tokens, and only that is fit to commit. `SessionEnd` is
registered for the delegation broker's measurement (spec 2026-10-04 §5.3): it is
captured in a `-hookcap` session and otherwise writes nothing. The reducer's
`delegation` block (`--root <label>=<path>` classifies `cwd`) reports tool names
from a fixed set, Agent/Workflow key names, isolation as a token and ordinals in
place of ids — still no value, id or path. Every other session pays one string
test for the arm. `deploy/delegation-census.mjs` is a read-only, path-free
census of one repository's leftover Agent/Workflow worktrees and their subagent
metadata (delegation broker wave 1).

Known real-format subtleties already encoded:

- The **input box** is the LAST `❯` line (history turns render `❯ ` above it),
  and the empty box uses `❯` + a **U+00A0 non-breaking space**, not a plain one.
- A `--remote-control` pane **never renders `esc to interrupt`**, so busy-ness is
  taken from the live status file (`sessions/<pid>.json`), not the pane. Whether
  a box's panes are RC panes at all is per-box config (`~/.ccrc/remote-control`,
  read by `ccd`'s `_rc_enabled`; `overlord doctor`'s `rc` line names the state it
  measured), so an RC-off box DOES render that marker — the status file is the
  reading that is correct either way, which is why it stays the source.
- **The live status file's vocabulary drifts too, and silently.** It is at least
  four words now, not the three Overlord was written against: `idle`, `busy`,
  `shell`, and — measured in the 2.1.229–2.1.233 bundles — `waiting`, which
  Claude Code writes with `working: false` and a `waitingFor` reason beside it
  (`'sandbox request'`, `'input needed'`, `'dialog open'`, or the top dialog's
  own label). `liveSessionStatus` still collapses everything but `idle` to
  `busy` on purpose — the fleet card and the session socket must never paint a
  human-blocked session as at rest — and `waiting` reaches the attention bucket
  through `dialogPending` instead. The interrupt route no longer reads that
  collapse (D-5236: `shell` is `409 background-only`). Nor does the mail gate:
  `mailTurnIdle` (`server/src/turnidle.ts`) takes the raw word and, by default,
  delivers on `idle` and on `shell` (an idle main loop over a background shell),
  and holds `waiting`, `busy` and any word it does not know; `mail-gate-strict`
  holds `shell` too, and `mail-gate-busy` can deliver on a `busy` pane whose turn
  marker reads `done` or `failed` (the mail gate, under "Fleet coordination"). On a `shell` delivery its
  `turnRunning` pane guard looks for the spinner row anyway — `esc to interrupt`
  ending a row or followed by `)` or ` ·`, never on a prompt, continuation or
  quote row, tolerant of the tail until C7 measures it — a tripwire that is
  blind on exactly the RC panes the bullet above names. After an
  upgrade, re-grep the bundle for `status:"` and check that no fifth word has
  appeared: a new one costs nothing to read as `busy`, but a new *rest*-like
  word read as work would wedge every affected row in `working`.
- Real **AskUserQuestion** menus put a description line under each option and can
  split the list across a `───` rule — options are not adjacent.
- **Width is part of the format.** A pane narrower than `READER_MIN_COLS` (120
  columns, twinned in `shared/api.ts` and `ccd/ccd` and held equal by
  `reader-min-cols.test.ts`) wraps Claude Code's status and prompt rows, so
  every ccd reader that acts on a phrase match stands down below it
  (`_pane_auto_continue_armed` answers *armed* when it cannot measure — the one
  direction that cannot cancel a continuation), the spawn gate answers rc 6,
  and the row shows `narrow`, then `was narrow` once the pane measures wide
  again (`FleetSession.paneCols`). ccd pins every new window to 220x50 before
  `window-size latest`, and the terminal drawer's `/ws/pty` attach issues the
  pin again (`resize-window`, which latches `manual`) before it attaches, so a
  phone's narrow attach leaves the window, and its stored history, at 220
  columns — a bias rather than a barrier, since the two race for
  milliseconds; `ovd win-size --session <id> --mode smallest|canonical`, typed
  on the box, un-pins or re-pins one window.

Anything the parser can't handle degrades to `parsed:false` / the terminal
drawer rather than crashing.

## Delegation observation (the broker's wave 3: report-only)

The delegation broker is built in waves. Wave 3 only **observes**: it measures how much of the fleet's `Agent`, `Workflow` and raw
`git worktree` use it can see, and reports it. It leaves delegation as free as before, forces no isolation, starts no run, and writes no
carrier, adoption, retention, promotion or cleanup. This section records what the shipped build measures and where an operator reads it.

**The path of one fact.** `ccd` creates `~/.cc-sessions/delegation/spool/<id>/` when it spawns a session and lists `delegation-events-v1`
in `ccd caps`. `session-hook.sh` appends one line per delegation-relevant hook event to that directory's hourly bucket
`<YYYYMMDDHH>.spool` (a strict UTF-8 JSON line plus LF, under 4096 bytes where bash is built for glibc Linux and OSTYPE reads `linux-gnu*`, else 1008, D-5436; a
`listing` of git admin-record names rides a Bash call that names a worktree, and is the first field dropped to fit). The hook never makes the directory, never
prunes outside its own, and keeps its own buckets for about 24 hours. The directory of a session that is removed is pruned at a later
spawn of any session (`_delegation_spool_prune_absent` in `ccd`, after `_delegation_spool_dir`; operator ruling 2026-10-14), at most
eight directories a spawn: only when no `~/.cc-sessions/<id>.*` entry of any type stands and the directory holds nothing but regular
`<YYYYMMDDHH>.spool` buckets, each older than 24 hours by name and by mtime (an empty directory needs its own mtime 24 hours old). It is renamed aside, checked again, and moved back if the
owner reappeared or a bucket arrived; a session respawned in that instant skips the events of that instant, which the census backstops.
No verb, timer or server delete exists for it. On the server the watcher's delegation lane, once per census cadence and never awaited by the poll, lists each live session's
directory, reads the buckets as bounded byte ranges (the existing `readFrom` request with an optional `maxBytes` of at most 262144; an
agent that answers without `dataB64` is unmeasured, never rebuilt from text) and applies them durably in this order: the journal
`~/.ccrc/delegation-events.log` is appended and fsynced, then `~/.ccrc/delegation-checkpoint.json` is replaced atomically, then
`coord.db` is repaired from the pair. The journal and the checkpoint are the authority; the six `delegation_*` tables in `coord.db` are
repairable output, and a lost `coord.db` is rebuilt from the pair with the same activity, lease and lineage IDs. The lane correlates
the worktree census against that evidence and reports: a session's own raw `git worktree add` can become a journaled lease **identity**
(`lease-created`), a ccd workspace or a run's child never does, and nothing in this wave transitions a lease, writes a carrier or
starts a cleanup clock. An old fleet (no `delegation-events-v1`), an old peer (no `dataB64`), a session whose directory does not exist
yet or whose registry incarnation cannot be read, an unreadable bucket and a malformed line each make that session-hour `unmeasured`,
and an unmeasured hour is final: it is never read later as empty.

**Where it is read.**
- **`/api/fleet/health`'s `delegation` member** (absent until the lane has tried to open its applier, and an absent member means unknown,
  never healthy and never zero). `mode` is always `report-only`. `windowStartedAt` and `windowEndedAt` bound the rolling window of 168
  complete UTC hours that ends at the start of the current hour; `measuredSessionHours` and `unmeasuredSessionHours` count its
  session-hours (a session-hour is unmeasured if any interval for it is); `unmeasuredRate` is a number only when `stageGate` has an
  answer and is `null` otherwise; `stageGate` is `eligible`, `ineligible` or `unmeasured`. `circuitBreaker` is `clear`, `suspended`
  (the registry could not be listed, or two or more parents were first measured dead within ten minutes, a deliberate stop or an archive
  not being a death (D-5433), so the pass makes no ownership claim) or `unmeasured`, and `unresolved`, `conflicting` and `unmeasured` are
  the last reconciliation's verdict counts, which read 0 and must be taken as unknown while the breaker is `unmeasured`.
  `lastJournalSequence`, `lastCheckpointRevision` and `lastIngestedAt` are the checkpoint's own anchors. `lastTailHeal` (`at`, `bytes`,
  `quarantinePath`) appears after this server process has healed a torn journal tail, and also at EVERY boot, with `foundAtBoot: true`
  and the kept file's own time, for the newest tail an earlier process left in the quarantine (below), until an operator removes that
  file. `tailQuarantineUnmeasured: true` appears when the quarantine, or a tail in it, could not be read (a time no instant can spell
  included), so whether a heal went unreported is unknown; recovery still proceeds. Nothing in the PWA reads any of it.
- **A `ccrc-server:` warning line, once per UTC hour** while a project's dropped-evidence keys are held back or lost, the global flag is
  up, a mark held a verdict back, or lost evidence held a link back: it names the held-back and lost projects (names and counts, never a
  path), the number of marks held, and, per kind of mark (path, id, project, lossy, prefix, and the unknown-repository window), how many trees were held at `unmeasured` since the
  last line, and, apart from the marks, how many trees lost evidence held there (a shed listing, an unmeasured hour, a lost creator;
  below). Marks live in the lane's memory only and last until the server restarts, because this wave never compacts the journal.
- **`overlord doctor`'s `delegation-hooks` check** (skipped on a box recording `CCRC_ROLE=server`). Per rostered home it reads
  `settings.json` and requires the shipped session hook under every event `install-session-hooks.sh` writes; it FAILs a missing or
  unreadable registration, a home or roster it cannot read, a spool root that is a symlink or unsearchable, and a directory that exists
  but is unreadable; it WARNs for a running session whose own directory does not exist yet (the session is not observed until its next
  spawn: nothing is lost by waiting, and `ovd stop` then `ovd start` observes it now at the cost of an in-flight turn) and for a
  `WorktreeCreate` or `WorktreeRemove` hook that is not Overlord's (Overlord never registers either); and it WARNs for a home whose
  `settings.json` `env` sets `BASH_MAX_TIMEOUT_MS` or `BASH_DEFAULT_TIMEOUT_MS`, naming the home and the key, never the value: the
  delegation broker's twenty-minute rung-4 margin assumes Claude Code's ten-minute Bash ceiling, and changing the margin is a code change
  (it does not read a project's own `.claude/settings.json` or the environment ccd spawns sessions with). The check writes nothing.
  `overlord doctor --fix` runs only the shipped `install-session-hooks.sh`, which removes only Overlord's own hook command from an entry,
  keeping the entry's matcher and every other hook (an entry that mixes Overlord's hook with another command keeps the other command),
  and backs up the file first; it leaves every foreign registration byte for byte, and makes no spool directory.
- **`overlord coordination-snapshot`** (above, under "The maintenance verbs") is how the journal and checkpoint are backed up, validated
  and restored as one set with `coord.db`.
- **The torn-tail heal.** A crash in the middle of an append leaves at most one partial line after the journal's last newline. At
  start the server, and only the server, keeps those bytes under `~/.ccrc/delegation-events.torn/<offset>-<sha256>.tail`, cuts the
  journal back to the end of its last complete validated record, and says so in its log and in `lastTailHeal`; the next pass reads the
  same spool line again. Every later boot reports the kept file again (a warning line, and `lastTailHeal` with `foundAtBoot`) until an
  operator removes it: nothing marks it reported. Any other damage (a record that does not validate, a broken chain, a checkpoint that names the torn record
  or a record the journal lacks) is not healed: recovery fails, the lane applies and reads nothing, pruning stays off, the health is
  `unmeasured`, and the lane tries again every five minutes.
- **`ccrc-api coordinators intent set|clear --session <this session's id>`** lets a session say that it is about to delegate, or that it
  has stopped. It is an identity declaration, not adoption: with the box token and the registry's proof that the caller holds the
  session, it writes only that session's `explicitIntentAt` (and the map derived from it) in the checkpoint, changes no lease and
  creates no run, hold or capacity slot, and `Agent` and `Workflow` use needs no declaration.

**The gate.** The gate is eligible only after a complete seven-day window with `unmeasuredSessionHours / totalSessionHours < 0.01`;
0.99% passes, 1.00% does not. Zero denominator or any incomplete/unavailable basis is unmeasured. The build computes it in integers
(`unmeasuredSessionHours * 100 < total`), from the checkpoint alone, so a lost `coord.db` does not change it, and an hour in the
window with no interval at all (a lane that did not run) makes the window incomplete rather than quiet. An unreadable registry, a
fleet that lacks the capability or never answered, and a recovery that is not ready each make the gate `unmeasured`.

**Rolling it out.** Fleet first, then the server, then doctor on every rostered home. Old servers ignore the spools, and a hook retains
only its own 24-hour buckets and creates no authority and no cleanup. Run `overlord doctor` on every rostered home: hook registration and
the spool directory are measured separately from the capability, and a missing registration is unavailable, not healthy. After the
server rolls, take a fresh coordination snapshot and restore it into a fixture before starting the clock: the seven-day window starts
only when the capability, doctor registration, server recovery and health reporting are all measured. That order is what makes the
count safe, because the health does not consult doctor: a home with NO session hook registered still has its sessions' spool
directories (ccd makes them at spawn), so its hours read as MEASURED-EMPTY, not unmeasured, exactly like a quiet session's, and never
`directory-absent`: the rung-4 carve-out below does not reach such a home. A session
the lane never saw live (born and gone while the server was down) counts in neither the measured nor the unmeasured hours. During it, read the malformed
lines, vanished buckets, the unresolved, conflicting and unmeasured counts, the breaker, the snapshot validation and the retention
daily. Eligibility activates nothing: Project, Adopt, Clean-shadow and Clean-live (waves 4 to 7) are each separately planned,
approved, opened, reviewed and gated. `server/test/delegation-wave3.integration.test.ts` holds the closed scope census, which turns
red if a door of those waves opens in this tree.

**Rung 4: lost evidence, what it cannot see, and how its leases are listed.** Rung 4 links a raw tree to the one Bash call whose
before- and after-listings differ by exactly that admin record, so what the lane does not hold is negative evidence. Lost evidence
makes such a link `unmeasured` (retried, counted on the warning line), never made: a Bash call of any session (the creator's too) whose
listing the hook shed to fit its line (`truncated: true`, no `listing`) and whose window overlaps the creator's; a session-hour
recorded `unmeasured`, or whose bucket ends in a torn line, read as a window on every repository from the hour's start to 20 minutes after
its end, and still after the checkpoint prunes the hour; until a listed session is read, each hour it was listed in, and each measured hour
not yet closed, alike; after a restart, recovery or outage, a creator that began by the lane's ready instant plus the clock skew; and, when
rung 4 has no candidate, an eviction or a lost window reaching back to the census that first listed the tree, keeping that tree's rung-3
link `unmeasured`. After a restart that first sighting is unknown: a tree listed before it links at rung 3 only once a measured census
shows it gone and it is listed anew. A call counts for its session's project and the repository its working directory lists (the nearest
tree the census lists or the lane remembers, else the resolved projects root); a directory neither names counts for every repository, and
while the root does not resolve (remote mode) that includes every main checkout, because the census lists linked worktrees only.

- **What rung 4 cannot see**, carried to the operator: a `run_in_background` Bash call or a Monitor (its window closes before the job
  adds the tree); a child process a foreground call leaves running (`&`, `nohup`, `setsid`); a foreground call whose text lacks the
  `worktree` token (a script, a make or npm target, a git alias); a tool that is not Bash (`EnterWorktree`); a session with no spool
  (not a ccd session, or no hook); a creator whose window is filed under another repository or under none (`git -C`, `cd <other> &&`);
  anything outside Claude Code. A Bash line with neither `listing` nor `truncated` cannot be told from a command without the token. The
  no-spool class includes the lost-hour rule's one carve-out: an hour recorded `directory-absent` for a session the lane never read a
  spool of (no cursor row, no measured hour), and any `capability-absent` hour, vetoes nothing, so rung 4 links across both.
  A session born and gone between two census passes (one census interval, which a loaded box or a stalled tick stretches) is never
  listed or read, so rung 4 links across it; the operator placed closing that, by listing the spool root, in wave 4.
- **Three more limits the soak reader must know.**
  - *An owner with no generation file* (`$REG/<id>.generation` absent) writes no spool, because the hook needs that file, but the
    carve-out does not reach it: its hours read `incarnation-unmeasured` with the reason `absent`, so each one vetoes every repository.
    They are the checkpoint's observation-interval rows under the stand-in incarnation `unmeasured` whose detail ends `is absent`:
    `jq '[.observationIntervals[] | select(.parentIncarnation == "unmeasured" and ((.detail // "") | startswith("incarnation-unmeasured") and endswith(" absent"))) | .sessionId] | unique | length' ~/.ccrc/delegation-checkpoint.json`
    counts the owners. At the deploy measurement on 2026-10-16 no live pane lacked its file (0).
  - *The installer does not register `PostToolUseFailure`*, so a Bash call that fails never closes its window: it keeps every later
    rung-4 candidate it may overlap unresolved until it leaves the slice, and holds a rung-3 link of a tree first listed within the
    margin after it began. Registering it is a wave-4 installer item.
  - *Shedding.* The hook drops the WHOLE listing past 256 names, or when the line would reach its cap: 4096 bytes on a bash built for glibc
    Linux whose OSTYPE reads `linux-gnu*`, 1008 otherwise, where a listing has room for about 15 to 20 names (D-5436). On 2026-10-16 the largest
    repository under the projects root had 124 linked worktrees, about 2,082 bytes as the quoted list. On the 4096 cap the name-list budget left
    is about 2,603 bytes at the hook's own path bounds (cwd and transcript path at 512 bytes each, a subagent's PostToolUse), and about 3,390 to
    3,550 bytes at typical paths, so that repository's listings do not shed today; at today's average name length (about 16.8 bytes with quotes
    and comma) they would start to shed past about 155 names at the path bounds, or about 200 at typical paths. The live shed rate is
    unmeasured. Shedding and the census's missing main checkouts are the two reasons rung 4 may read mostly unmeasured live; both are wave 4's.
- **Two closures contain it.** A tree named `agent-*` or `wf_*` is decided at rung 2 or not at all, and a tree a registry row or a
  `.child` names is a ccd workspace (rung 1), never a lease.
- **Named honestly.** Spec §5.3 says a lost event can delay or prevent a link, never create one, and §5.1 that a parent that is not a
  ccd session is unmeasured by construction; rung 4 links across the classes above, so both cannot hold for it. A tree removed and
  re-added under the same admin name between two census passes keeps the earlier lease. A rung-4 lease rests on one witness (its
  creator's two listings), so the soak's rung-4 counts are not evidence that those links are correct. By the operator's ruling of
  2026-10-16, rung-4 links are journaled during the soak, and the operator rules on their treatment before wave 4 displays them.
- **Listing them.** In this wave a `lease-created` journal entry with `sourceKind: "raw"` is a rung-4 lease (nothing else writes `raw`).
  Its `correlationJournalIds` name the creator's PreToolUse and PostToolUse records, which carry the call's `toolUseId` and both
  listings verbatim:

  ```sh
  jq -s '(map(select(.entry.kind == "evidence-accepted")) | map({key: .journalId, value: .entry.event}) | from_entries) as $ev
    | map(select(.entry.kind == "lease-created" and .entry.sourceKind == "raw"))
    | map(.entry as $l | ($l.correlationJournalIds | map($ev[.] // {missing: .})) as $p
      | {sequence, acceptedAt, leaseId: $l.leaseId, adminRecord: $l.adminRecord,
         toolUseIds: ([$p[].toolUseId | select(. != null)] | unique),
         before: [$p[] | select(.eventKind == "PreToolUse") | .listing],
         after: [$p[] | select(.eventKind == "PostToolUse") | .listing],
         missing: [$p[] | select(has("missing")) | .missing]})' ~/.ccrc/delegation-events.log
  ```

  Missing: the journal records no rung (`raw` means rung 4 in this wave only) and the lease no `toolUseId`; the negative evidence that
  allowed the link is not kept with it (other sessions' calls around it are not held by the lease, unmeasured hours live only in the
  checkpoint for 192 hours and torn-tail notes in its cursors for 48, the lane's horizon and dropped index are memory, and drops in the
  hook and sessions with no spool leave no trace); the repository the listing was taken in is never recorded; and `firstObservedAt` is
  the linking pass's time, not the creation's.
- **No lease transition in wave 3.** A later answer that disagrees with a rung-4 lease (a rung-3 link to another parent, or a registry
  row or `.child` naming the tree) files one final `conflicting` attempt (`rungs-disagree`) in the checkpoint only, and nothing
  re-links the tree; the lease stays `linked`, and a leased tree is outside the health's verdict counts.

## The adoption switch (the delegation broker's wave 5)

The delegation lane keeps a changed worktree whose delegated work has ended, and mails its owner, only while
`~/.cc-sessions/delegation-adopt` exists; without it the lane only records what it would keep (D-8112..D-8114). That file has one
writer in the tree, `ccd delegation-adopt --state on|off`, which the server runs through the agent's whitelist and the installed
direct entry (it starts under `bash -p`, as `ws-lease-mark` does) from `GET`/`POST /api/coord/delegation-adopt`, the operator's
door: session-only, no box token, and never a session's verb (the child hook and the child deny file stop a child; for a top-level
session it is a convention). The verb is the tree's one writer; a session that writes the file directly is not stopped, as for
every `$REG` marker, and never touching `~/.cc-sessions` is the rule that holds.

The GET answers the switch (`set`, `clear` or `unmeasurable`), whether the fleet box's `ccd caps` lists the verb and
`lease-audit-v1`, what turning it on or off would be refused with for the caller that asks, and the lane's last pass (null when that
pass counted nothing) with the worktrees it would keep, or kept: at most 50 named and the rest counted, each with its project,
worktree and parent session, and what the change check measured when its answer was definite. Lane memory only: a restart empties
the list until the next pass. The POST takes `{on: boolean}`. `on` is refused with `sign-in-unarmed` (403) unless sign-in is armed
and the caller holds a session, before anything is read; then with `fleet-caps-unmeasured` (503) when the caps did not read,
`fleet-switch-missing` (501) when the fleet box's ccd has no verb, and `fleet-audit-missing` (409) when it lacks `lease-audit-v1`.
`off` is refused only with `fleet-switch-missing`. A refusal runs nothing. A change is one record-only feed row.

Two hand steps. Before rolling the fleet box below the release that ships the verb, switch adoption off at the door: once the verb is
gone the door refuses `off` too, and the lane keeps adopting while the file stands. If the door or the verb is already gone, remove
`~/.cc-sessions/delegation-adopt` on the fleet box by hand. And a directory standing in the switch's place reads `set` while neither
arm can clear it (the verb says so, as `scope-sweep-busy` does): remove it by hand on the fleet box.

### The switch's card: Settings › Automation › Worktrees left behind

The operator reads and sets the switch in the console, not in a file (D-8114). **Settings › Automation › Worktrees left behind**,
after Leftover processes, shows what the door's GET serves and nothing it decides itself: whether the server keeps worktrees now
(the marker; neither choice is checked when it could not be read), the lane's mode at its last pass (keeping, not keeping yet and
only recording, paused, or not read) with every count (but for the would-keep figure after a pass that could not read
everything it needs, where it says the card cannot say how many until the next pass), whether the fleet box's keep switch
and its change check are available,
missing or not read, and the worktrees the last pass would keep, or kept: project, worktree and the session that started the agent,
each with what the change check measured or that none was read, at most 50 and then "and N more". A list it cannot read is
dropped and the card says no list was served; the switch stays drawn. It polls once a minute.

**Keep them** asks first: when the last pass ran in shadow, a confirmation names how many worktrees it would keep (the counts
line's figure) and, when the list leaves some off, how many of them the card lists and how many it does not. After a pass with
keeping on, or one that was paused, it says the card cannot tell until the next pass; after a pass that could not read everything
it needs, it says that, and that the card cannot tell until the next pass; when no pass has counted, or the last pass counted
nothing, it says the card cannot say how many this would keep. It always says that the session that started each agent is mailed.
Nothing is sent before it is confirmed, one confirmation sends one write however often its button is pressed while it leaves, and
nothing is sent when the card's latest reading refuses Keep them by then. Once a write settles (its answer, or a reading that
shows the choice, whichever comes first; after a rejected write or an answer the card cannot read, the view its re-read
returns), the focus returns once to the choice the card then shows, or to a line of the card's that holds text and stays on
screen, after the confirmation has gone, unless the operator has moved it elsewhere; it never moves after the write's bound has
given up on it, or once another reading has replaced the one the write settled on. **Do not keep** goes at once; its note says
that worktrees already kept stay held back from the disk sweep until their hold ends. A choice the GET says would be refused is
disabled, with the refusal in the card's own words, `sign-in-unarmed` included (turning it on needs sign-in armed and a signed-in
operator), and a refused write says the same and re-reads. On a server without the door the card says it is not available there.
The switch ships off, and the lane stays in shadow until the operator turns it on here.

## Contributing

There is no root runner — `cd` into the package you are changing; "Develop" above has the
commands, the tools the suites need, and what CI runs. Run a single suite with
`./node_modules/.bin/vitest run test/<name>.test.ts` from inside the package; a bare
`npx vitest` resolves a global copy with no jsdom and will falsely report that there are no
tests.

These conventions carry more weight here than style:

- **A new guard ships with a test that goes red when the guard is deleted.** Measured before
  and after, not asserted in a comment. A comment is a request; a red suite is a mechanism.
- **No overloaded null at a seam.** Two conditions a caller handles differently must not
  collapse to the same value — that is a defect, not a matter of taste.
- **`ccd/ccd` is stamped when it is installed, not in the repository.** Its line 2 is one fixed
  placeholder, `# ccrc:stamp-at-install …`; `ccd/ccd-entry-install.py` swaps it, in place, for the
  `# ccrc:generated 1 sha256=…` marker in the INSTALLED copy and renders the launcher with the
  digest of those stamped bytes, so the chain is the one it was (the launcher refuses a body it
  was not rendered for; the marker tells a hand edit from Overlord's own). Editing `ccd/ccd` needs no
  restamp, and a merge in which both sides edited it has no stamp line to conflict on.
  `server/test/ownership.test.ts` reds if the INSTALLED copy does not carry exactly one marker
  that verifies; `ccrc restamp ccd/ccd` is refused. `restamp` also refuses a file with no
  marker, a symlink, and any generator's output under `~/.local/bin` or `~/.ccrc` — regenerate
  those with `overlord wrappers` or `overlord install`.
  `ccd/ccd` also pins the SHA-256 of `ccd/lib/disk-retention.sh`, which it loads at its foot and
  refuses to start without (D-6913). That pin gets the same install-time treatment: the committed
  line is the fixed placeholder `__CCD_LIB_SHA256=stamp-at-install`, and `ccd-entry-install.py`
  renders the digest of the library it publishes into the installed body BEFORE it stamps it, so
  the stamp covers the pin. Editing the library needs no restamp. The library must end in exactly
  one newline and carry no NUL byte (the body hashes it as bash reads it), or the install refuses.
  `ccd/lib/train-proof.sh` (the train proof, D-7463) is the second library and
  `ccd/lib/delegation-lease.sh` (the delegation lease carrier, wave 5) the third, and `ccd/lib/pool-set.sh`
  (a session's pool set, the Overlord's W1) the fourth, and `ccd/lib/long-lived.sh` (the Overlord's ccd arms) the fifth, and `ccd/lib/door.sh` (the Overlord's door process) the sixth, and `ccd/lib/model-aliases.sh` (the model-class Anthropic arm) the seventh, and `ccd/lib/private-node.sh` (the private Node) the eighth;
  each is treated the same way, their pins `__CCD_LIB_TRAIN_SHA256=stamp-at-install`,
  `__CCD_LIB_LEASE_SHA256=stamp-at-install`, `__CCD_LIB_POOLSET_SHA256=stamp-at-install` and
  `__CCD_LIB_LONGLIVED_SHA256=stamp-at-install` and `__CCD_LIB_DOOR_SHA256=stamp-at-install` and `__CCD_LIB_ALIASES_SHA256=stamp-at-install` and `__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install`; the body reads and checks all eight before it evaluates any.
  `ccd/door-process.mjs` (the Overlord's door program, a Node program: not a library, not a launcher) is installed beside the body at
  `~/.local/libexec/ccrc/door-process.mjs` (mode 644, not on `PATH`) and pinned the same way (`__CCD_DOOR_SHA256=stamp-at-install`, rendered from the
  installed bytes in the same run, like the redactor's two files); the updater's backup carries it as `ccd-door-process.mjs`.
  `ccd/session-hook.sh` carries a generated helpers region (`shared/hook-helpers.mjs`);
  after editing `ccd/ccd`'s epoch helper, or on a conflict in the region's stamp line, run
  `bash ccd/ccrc restamp ccd/session-hook.sh`; `hook-helpers-generated.test.ts` reds when the
  region has gone stale. `ccd/ccd-account-health` carries the same module's second region, the
  auth-dead writers copied from `ccd/ccd`: after editing `_authdead_mark`, `_authdead_clear` or
  `_authdead_sweep_staged`, run `bash ccd/ccrc restamp ccd/ccd-account-health`.
  `ccd/ccd-update-sync` carries the module's log-line region, `_upd_redact` copied from
  `ccd/ccrc`; after editing it, run `bash ccd/ccrc restamp ccd/ccd-update-sync`.
- **A feature pull request does not edit the shared ledgers.** An existing file under
  `docs/superpowers/programs/` or `docs/superpowers/plans/` changes only on a `ledger/<programme>` branch;
  add a new `docs/superpowers/programs/<programme>/<task-or-pr>.md` note instead, or put a `Ledger-Edit: <reason>`
  trailer on the head commit. `.github/ci/ledger-guard.mjs` checks it (D-6926).

Design records live in `docs/superpowers/specs/`; the architecture rules the code is held to
are in `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`.

`CONTRIBUTING.md` covers the rest — the layout, the hermetic-test rule, the node floor and
why raising it is the only safe direction. `CODE_OF_CONDUCT.md` and `SECURITY.md` state the
conduct standard and the private channel for a vulnerability; a security problem is not an
issue to open in public.

## License

Copyright (C) 2026 Synapsium Labs.

Overlord is free software: you can redistribute it and/or modify it under the terms of the
**GNU Affero General Public License, version 3**, as published by the Free Software
Foundation. The full text is in [`LICENSE`](../../LICENSE).

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY;
without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See the GNU Affero General Public License for more details.

**Why AGPL, and what §13 means for you.** Overlord is a server you reach over a network, and
that is exactly the case an ordinary GPL does not cover: someone could run a modified Overlord
as a service for others and never publish the changes. AGPL §13 closes that — if you run a
modified version and let other people interact with it remotely, those users are entitled to
the source of *your* version. Running unmodified Overlord for yourself or your own fleet
triggers nothing; you owe source only when you both modify it and expose it to others.

Source files carry no per-file licence headers. Every file in this repository opens with a
comment explaining the reasoning behind its design, and a boilerplate header on top of that
would compete with the thing the reader is actually there for. This section is the notice.

**Third-party code.** A few helpers under `ccd/history/`, and the recall-policy sentences of the
`ccrc-history` skill in `ccd/history-skill/`, are derived from lossless-claw (Martian Engineering,
MIT-licensed; Copyright (c) 2026 Josh Lehman / Martian Engineering), at upstream commit `e05d8d3`.
MIT material may be combined into this AGPL-3.0 program as long as its notice travels with every
copy, so the upstream licence sits byte for byte in `ccd/history/LICENSE.lossless-claw` and in
`ccd/history-skill/LICENSE.lossless-claw`, beside the material it covers, and ships in every release
tarball. `ccd/history/PROVENANCE` names each copied item, its upstream file and what changed, and
each copied item carries a one-line comment saying where it came from: not a licence header.

`ui/src/styles/reset.css` is derived from Tailwind CSS's preflight (Tailwind Labs, Inc.,
MIT-licensed; Copyright (c) Tailwind Labs, Inc.), at tailwindcss `v4.3.3`, on the same terms:
the upstream licence sits byte for byte beside it in `ui/src/styles/LICENSE.tailwindcss`, and
the file's opening comment says what changed.
