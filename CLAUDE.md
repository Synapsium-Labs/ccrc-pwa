# Overlord

Overlord was called ccrc until 2026-12. Its commands are `overlord`, `ovd` and `overlord-api`. The old names keep
working: `ccrc`, `ccd` and `ccrc-api` run wherever they are installed, and where `overlord`, `ovd` or `overlord-api` is
placed beside one, the two names run the same installed file. So a prohibition below names both names, and a command for
a box that may predate the new names, or roll back below them, keeps the old one. Paths (`~/.ccrc`) and `CCRC_*` names
keep their spelling until the rebrand renames them (spec `2026-11-29-overlord-rebrand-design.md`).

The operating console for SDD (spec-driven development) at **fleet scale**: a mobile-first PWA that views and
drives a fleet of Claude Code sessions (`--remote-control` or not — per box, `~/.ccrc/remote-control`;
dispatched workers per session, ruling 2026-08-13)
and **follows a session across account/wrapper swaps**
(the thing claude.ai's own app can't do). Weigh every feature by the loop it serves:
spec → plan → subagent execution with per-PR review lenses + whole-branch pass → coordinated multi-wave programs.

**The manual, `docs/manual/README.md`, is the canonical system overview (the root `README.md` is the front page).
This file is only the non-obvious operational rules — read the manual for anything below in depth.** Deep design lives in `docs/superpowers/specs/` (esp.
`2026-08-10-architecture-ddd-clean-solid.md`, `2026-08-07-build7-fleet-coordination-design.md`).

## Architecture: DDD, Clean Architecture, SOLID — all work follows them
Overlord follows **Domain-Driven Design, Clean Architecture and SOLID** (operator directives 2026-08-10 and 2026-11-13).
This binds ALL work, not only refactors: features, fixes, plans, specs and reviews. New code is written to these
rules, and code a change touches is left closer to them, never further:
- **DDD:** each concept lives in one bounded context, with one model and one vocabulary: Fleet Registry & Accounts,
  Fleet Mutation, Session Conversation, Workspace & PR Lifecycle, Coordination, Attention & Notification (the
  consolidation wave adds the update control plane, auth & box token, docs, and context-free shared kernels: clock
  and schedule, switches, redaction, Claude Code grammar). Domain rules, such as state transitions, refusal sets and
  derived lists, are written once, and every caller goes through them. Every invariant and fact has ONE writer: a
  new fact gets an owner, never a second writer.
- **Clean Architecture:** imports point inward: L0 shared kernel (`shared/`, pure vocabulary) → L1 policy (pure
  deciders) → L2 ports → L3 adapters (IO) → L4 delivery (routes, sockets, timers, executors) → L5 composition root
  (`index.ts`). **Decide in L1, act in L4**: policy makes no I/O, and delivery code makes no decisions.
- **Ports and adapters at the edges:** the agent link (FleetIO, the runner); `ccd`, the anti-corruption layer — the
  only component that names tmux, systemd and Claude Code's on-disk layout, reached only through `CcdArgv`; Claude
  Code panes and transcripts; `coord.db` (`CoordStore`, synchronous, no repository over it). The consumer declares
  each port, the port states its failure contract, and an adapter keeps every distinction it receives.
- **SOLID:** small modules with one reason to change; extend through tables and deciders (a row, an edge, a case),
  never by growing a parallel mechanism beside them.
- **Consolidate, don't duplicate:** before adding a lane, poller, predicate, redactor, parser, notifier or switch,
  find the existing owner in the target context and extend it. A second mechanism for the same job needs a recorded
  "legitimately different" reason (a TOCTOU re-check, an opposite safety direction, a security boundary, another
  host or process) in its spec or PR.
- **Characterization tests first when moving code:** pin today's inputs → outputs, green on `main` against the old
  code; a move commit changes only the test's imports, and an intended behaviour change is a commit of its own.

Apply them with common sense:
- **In proportion.** A one-line fix stays one line: fix the defect where it is, add no new violation, and do not grow
  the change into a refactor. A larger change moves what it touches toward the rules, never a big-bang rewrite.
- **No ceremony for its own sake.** No interface with one implementation unless it is a port at an edge, no layer
  that only forwards, no repository over `CoordStore`. Everything on the spec's Rejected list stays rejected.
- **`ccd` (bash) keeps the intent** — one owner per fact, decide before acting, the anti-corruption boundary —
  within what bash can express; `ccd/contexts.tsv` and `ccd/contexts-edges.tsv` are its context map.
- **An emergency may bend a rule** to restore service: say so in the PR and file the follow-up that straightens it.
- **When a rule and the task genuinely conflict, say so** in the plan or PR (which rule, why, and the follow-up),
  never bend it silently. Reviewers treat a silent bend as a defect: a second writer of a fact, a decision in
  delivery code, an import that points outward, or a parallel mechanism beside an existing owner.

The assessment, target design and a Rejected list no PR relitigates are in `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`; its follow-up is
`docs/superpowers/specs/2026-10-19-ccrc-consolidation-wave-design.md` (the "legitimately different" catalogue). The
binding ring rules are the **Rings / bounded contexts** bullet under *Conventions that shape every change* below.

## This repository is public — nothing private goes in it
Everything here is public: code, test fixtures, docs, commit messages, branch names, issues, PRs and comments.
Sessions working in other projects often file Overlord issues and PRs about what they saw on a fleet. Describe the
behaviour, not the deployment. Never include:
- names of other projects, products, clients or programmes, or of workspaces built from them;
- lane, account or login names (new test fixtures use neutral ones, such as `lane-a`);
- hostnames, IP addresses, tailnet names, cloud volume IDs or absolute home paths;
- other private repositories, or their branches, PR numbers or issue numbers;
- links to private trackers, or their ticket IDs (refer to Overlord work by its GitHub `#n`);
- commercial or legal matters of any deployment;
- people's names, emails or secrets.

Use neutral stand-ins instead, such as `project-a`, `lane-a`, `the fleet box` or `<projects-root>`. Check the text before posting:
GitHub keeps every revision of an edited issue, PR or comment, and its API cannot delete them.

## Two-box topology (the single most load-bearing fact)
Two physical boxes; the live server runs `CCRC_FLEET=remote` as standing config. This section speaks ROLES —
real values: `deploy/reference-fleet.md` (gitignored).
- **BOX 1 — the server box (`<server-host>`):** `you@<server-host>`, HTTP :7788 bound to loopback. Runs the
  Fastify server (`server/`), serves the PWA at `/`, owns `~/.ccrc/coord.db` and `~/.ccrc/state-cache.json`.
  **HTTPS is Caddy + DuckDNS (stage 3b), publicly reachable** — `overlord expose [duckdns|byo|ip]` regenerates
  `~/.ccrc/Caddyfile` (REGENERATE class; nothing in this tree reads it back, Caddy does), installs the
  `ccrc-ddns` service/timer for the duckdns arm, and writes `$CCRC_EXPOSURE_FILE` (0600) as the server unit's
  **second** `EnvironmentFile`; Caddy's automatic HTTPS gets the cert (spec D1, HTTP-01) and the operator runs
  the three printed root steps. **Arming is all three or nothing:** `CCRC_AUTH=on` + `CCRC_RP_ID` +
  `CCRC_ORIGIN` land in that file together, or every non-exempt write and every `/ws/*` upgrade is refused with
  **no boot warning**.
- **BOX 2 — the fleet box (`<fleet-host>`):** runs `ccrc-agent` (`agent/`), `ccd`, tmux, and the flat-file
  registries `~/.cc-sessions/`, `~/.cc-limits/`, `.prhistory`, `.cc-clips`. The five wrapper HOMEs live here.
  **~20 live sessions** run here at any time (20 tmux sessions = 20 active `claude-session@*` units,
  2026-08-22) — the figure drifts upward; measure it, don't quote it.
- **Link:** ONE authenticated WebSocket (bearer token, agent :7789). The server **never SSHes the fleet box at
  runtime** — it drives the fleet only through whitelisted agent frames. `local` mode (default, dev) shells out
  to ccd/tmux on the server's own box and never touches the agent.
- **Tailscale is NOT part of the machinery.** No shipped code invokes the `tailscale` binary. The hits in
  `server/src`, `shared/`, `ccd/`, `deploy/` are comments and message strings naming `tailscale serve` as one *example* of a
  TLS-terminating proxy ("`tailscale serve` and Caddy alike"), the `ts.net`/`tailscale.net` entries in `shared/suffixTraps.ts`'s
  `PUBLIC_SUFFIX_TRAPS` (a refusal list, which `webauthn.ts` and the research fetcher's refused suffixes read), and one systemd ORDERING line — `After=… tailscaled.service` in
  `ccd/claude-session@.service`, which nothing `Wants=` or `Requires=`, so the unit starts without it. No doctor check
  requires it. Never add a tailnet dependency,
  and never read a live `tailscale serve` mapping on a box as the product's path — those are operator plumbing
  this tree does not know about. The one place a tailnet is still load-bearing is **outside Overlord**: the
  docs-preview convention in the operator's global `CLAUDE.md` serves `/docs` over the tailnet only, from a
  docserver that is not in this repo and not behind Overlord's auth.

## SAFETY — sacred, never violate
- **NEVER run destructive `ccd` or `ovd` verbs against the live host:** `ws-rm`, `ws-reap`, `ws-gc --prune`,
  `ws-archive`/`ws-restore`. `ws-rm`, `ws-reap`, `ws-gc --prune` delete workspaces/branches/clips;
  `ws-archive`/`ws-restore` delete nothing but cost the tmux pane — scrollback and any in-flight turn
  (`cmd_ws_archive`'s header in `ccd/ccd`). All five forbidden; `ws-reap` is **human-only by contract**.
  **`ws-reclaim` is forbidden to every session too**: it is the SERVER's act on a CHILD workspace only
  (one dispatch minted for a run, marked `$REG/<id>.child` and held by the server as that run's), composed
  after that run closes or binds a different session, with a token re-proved on the box — never a session's verb, and never run against
  the live host from a shell or a test. **`ws-expire` is forbidden to every session too**: it is the SERVER's act on an
  ARCHIVED workspace only, seven days after its archive (never a main checkout; a child only through `--child-of` naming
  the run its marker reads as), with a token that binds that archive and is re-proved on the box (for a child it binds the run too) — never a session's verb, and never run against the live host from a shell or a test.
  **`ws-collect` is forbidden to every session too**: it is the SERVER's act on an ORPHANED, WITNESSED temp root only,
  behind a token re-proved on the box — never a session's verb, and never run against the live host from a shell or a test.
  Its `--newclass-stop` form (`ccd ws-collect --expect <digest> --newclass-stop`, forbidden as `ovd ws-collect` too) is the server's act on a confirmed Live
  of the collector switch only: it removes the temp-root cleanup stop's box latch `$REG/leaf-newclass-stop` and nothing
  else, while the latch's bytes still hash to the digest the server read, behind the same direct entry.
  **`ws-orphan` is forbidden to every session too** (D-6629): it is the SERVER's act on an ORPHANED worktree only (a linked
  worktree no registry row names, under the ccd worktree root or a `.claude`/`.superpowers` worktrees directory), behind a
  token re-proved on the box, never `--force` — never a session's verb, and never run against the live host from a shell or a test.
  **`scratch-rescue` is forbidden to every session too** (D-6632): the temp sweep's act, which only adds attic refs for a session's scratch repository (`ccd scratch-rescue --session <id> <path>`, forbidden as `ovd scratch-rescue` too), behind the installed direct entry — never a session's verb, and never run against the live host from a shell or a test.
  **`ws-shed-deps` is forbidden to every session too** (D-7278): it is the SERVER's act on a SLEEPING worker's or coordinator's git-ignored, untracked dependency directories only (`ccd ws-shed-deps --session <id> --class child|coordinator`, forbidden as `ovd ws-shed-deps` too, composed by the deps-shed arm of the run-done row, shadow until `$REG/deps-shed-live`), behind the installed direct entry, with every rung re-proved on the box — never a session's verb, and never run against the live host from a shell or a test.
  **`ws-lease-mark` is forbidden to every session too**: it is the SERVER's act on a delegation lease's carrier only (`ccd ws-lease-mark --lease <id> …`, forbidden as `ovd ws-lease-mark` too), composed after the server has journalled the generation it writes, behind `lease-mark-v1` and the installed direct entry — never a session's verb, and never run against the live host from a shell or a test.
  **`delegation-adopt` is forbidden to every session too** (D-8112): it is the SERVER's act on the delegation lane's adoption switch only (`ccd delegation-adopt --state on|off`, forbidden as `ovd delegation-adopt` too, the one writer of `$REG/delegation-adopt`), composed by `POST /api/coord/delegation-adopt`, the operator's session-gated door, behind the installed direct entry, past its refusal rule (D-8113), which refuses `on` without a signed-in operator — never a session's verb, coordinators and workers included, and never run against the live host from a shell or a test. The child hook and the child deny file stop a child; for a top-level session it is a convention, as it is for `ws-lease-mark`.
  **`keep-awake` is forbidden to every session too** (Overlord W1 ccd arms): it is the SERVER's act on one session's two sleep markers (`ccd keep-awake --session <id> --state on|off`, forbidden as `ovd keep-awake` too, the one writer of `$REG/<id>.no-hibernate` and `$REG/<id>.no-roll` in the tree), composed by the designation's doors and the start lane, behind the installed direct entry. It removes only markers holding its own stamp, and it stops no session — never a session's verb, and never run against the live host from a shell or a test. The child hook and the child deny file stop a child; for a top-level session it is a convention, as it is for `ws-lease-mark`.
  **`docs-folder` is forbidden to every session too** (X2 P2, spec 2026-11-18 §7): it is the SERVER's act on the Docs reader's outside-folder registry only (`ccd docs-folder --list`, `--add <label> --path <abs>` and `--remove <label>`, forbidden as `ovd docs-folder` too, the one writer of `$REG/docs-folders/<label>`), composed by the docs plugin's folder doors (Add behind the account gate's step-up, so it refuses while sign-in is dark; Remove works dark), behind `docs-folders-v1` and the installed direct entry, in every form, `--list` included — never a session's verb, and never run against the live host from a shell or a test. `docs-folder-read`, the folder read, stays an ordinary verb. The child hook and the child deny file stop a child; for a top-level session it is a convention, as it is for `ws-lease-mark`.
  **`limit-watchdog` and `limit-wait` are no session's verbs either** (D-8123), under either name (`ovd limit-watchdog`, `ovd limit-wait`): `ccd limit-watchdog` is the fleet limit watchdog's one pass, run once a minute by `ccd-limit-watchdog.timer` (its own timer, never a supervisor tick), and `ccd limit-wait <id>` records the operator's "Wait until reset" choice behind the session-gated route beside the swap route. Neither is run by hand against the live host from a shell or a test, and neither ever sends a key: the rescue ends the session and resumes it on another account, and the rate-limit menu ("What do you want to do?") is never typed into, because an Enter or a digit there can pick "Switch to usage credits" (`ccd-limit-no-keys.test.ts` cuts the function bodies out of `ccd/ccd` and refuses a key sender in any of them).
- **Rolling, installing and selecting a Claude Code build are never a session's** (D-5696, spec 2026-10-18 §7.6):
  `ccd roll` and `ovd roll`, every `ccd claude …` or `ovd claude …` verb (the operator's switches) and any write into `~/.local/share/claude/versions/`
  or onto the launcher (`~/.local/bin/claude`) are forbidden on a session's prompt (`FORBIDDEN_CCD_VERBS` and
  `FORBIDDEN_PATTERNS`, `server/src/coord/approvalguard.ts`). `claude install` and `claude update` (under the roster's
  upstream id too) are child deny rules (`childDenyRules`, `shared/api.ts`). A `ccd`-spawned top-level session runs
  with permissions bypassed too (both spawn lines in `ccd/ccd` pass the bypass flag), so these raise no permission
  prompt there and nothing denies them: "forbidden on a session's prompt" never fires for it, and the deny file and
  the hook's deny arm are children's only. A child runs with permissions bypassed, so the session hook's PreToolUse
  deny (`APPROVAL_FORBIDDEN_JQ`'s `build` category) is what stops it: Claude Code's `install`, `update` and `upgrade`
  under a `claude…` name, the upstream id read from the deny file, a `~/.local/bin/<id>` launcher, a `$VAR` or the
  build's own path, after flags but not after a print-mode `-p`/`--print`, and `respawn` right after the head;
  package runners, the official installer and a global package install of `@anthropic-ai/claude-code`; and writes
  to the build directory, the
  launcher and the files the launcher, the roll and the guard trust (`~/.ccrc/claude-*`, the roll's registry files, the
  deny file), in any separator spelling, by redirection and the usual writers, through `find`, a `|` into `xargs`, an
  interpreter naming the path, a `cd` and a variable, and by the edit tools (D-5994, D-6063, D-6064, D-6065, D-6066).
  Still open (D-6064's residuals): a symlink into the build directory, a `$VAR` fragment of the path, case variants,
  `..` in Bash text, nine or more separators or flags, an archive extracted into a parent directory, a script file,
  `eval`, stdin or an interpreter that does not name the path, and what later reviews measured: a `>` with no space
  before a relative operand or after a `cd`; `cd --`, a trailing `/.` on the `cd` directory and a bare `cd` home; a glob
  in the launcher's name, below the build directory's first level or in a parent directory; `find`'s file-writing
  actions; `|&` before `xargs`; a path from a command substitution or a `for` loop, and a variable name of 65 or more
  characters; an ACL change (`setfacl`) of a trusted file; a FIFO for the deny file; and a copy of the build a reader
  makes and runs under another name. The `ovd claude …` switch verbs (`ccd claude …` too) are the operator's, by hand; rolls and installs are Overlord's own
  automatic acts. Account switching and the auto-swap are not touched: `ccd swap` and `ovd swap` are never blocked.
- **Account management is never a session's** (D-6202; accounts spec 2026-10-18 §3.1): no fleet session — top-level,
  coordinator or child — runs the mutating `ccrc account` subs (`add`, `auth-start`, `auth-code`, `auth-cancel`, `set`,
  `check`, `enable`, `disable`, `credential`, `remove`, `seed`), `openrouter-management` with any sub (`ceiling`
  included), `ccd-account-auth`, `ccd account-pane` or `ccrc setup` (the terminal finish, which signs Claude and GitHub in;
  effortless install wave 9); reads `~/.cc-secrets/`, `~/.ccrc/auth-scratch/`,
  `~/.ccrc/codex/*/runtime.env`, `~/.ccrc/agent.env`, the Linear slot store `~/.ccrc/linear/`, the legacy
  `~/.ccrc/linear.key` (D-7675) or the operator's secret slots `~/.ccrc/operator-secrets/` (D-7714), or the Overlord's private store and every copy of it (`~/.ccrc/operator-model.db*`, `~/.ccrc/privacy-journal.log`, `~/.ccrc/privacy-journal.torn/`, `~/ccrc-backups/*/operator-model.db*`, `~/.ccrc/coordination-restore.stage/*/operator-model.db*`, `~/.ccrc/coordination-restore.foreign/*/operator-model.db*`), or a launch's credential value `~/.cc-sessions/kit/cred/` (Kit W4: only `ccrc-mcp` reads it, through `ccrc-api`); writes under `~/.cc-sessions/.auth/` or `~/.cc-sessions/.accounts/`, or under the ccrc package `~/.cc-sessions/kit/`, to a session's kit route file `~/.cc-sessions/*.kit` or pin `~/.cc-sessions/*.kitpin` (Kit W2: the pin decides a live launch) or launch credential record `~/.cc-sessions/*.launchcred` (Kit W4: the digest the gateway checks a call against), or under the package store `~/.ccrc/kit/` (a live launch passes its packages to Claude Code as plugin directories, whose hooks run code), and any copy, move, extraction or `find` deletion that names `~/.cc-sessions` or `~/.ccrc/kit` itself as its destination, which reaches the same files, and a recursive copy, a move or an `rsync` into `~/.ccrc` itself or a recursive removal of it (an `rm` or a writing `find`), each also after a `cd` into it with `.` (Kit W3 PR B); or prints the
  whole environment (bare `env`, `printenv`). They are the operator's, from
  the PWA's Accounts screen or their own shell. `~/.cc-sessions/.door/` is the Overlord's door process directory (its
  tool-server config holds the launch nonce): no session reads or writes it. `~/.ccrc/authority-witness.json` is the agent's held authority witness tuple: no session edits it (a read stays open). `ACCOUNT_DENY_RULES` (`shared/api.ts`) is passed to every session's
  spawn in `~/.cc-sessions/account-deny.settings.json`, the session hook's account arm refuses the path-qualified,
  quoted and `$VAR` forms, and the classifier marks the verbs forbidden, so no approval can rule one. It is an
  accident guard: `bash -c` with an assembled string, another interpreter or a script file runs past it, and so, for the kit
  store, do a name spelled with an ANSI-C escape (an octal or hex escape inside `$'…'`), a glob or brace in the ccrc home's
  own name (`~/.cc[r]c`), `ln` or `install` into `~/.ccrc`, a non-recursive copy of a file named `kit` into it, and, after a
  `cd` into it, an `xargs` that runs its writer through a shell (`xargs sh -c …`), a `-C.` or `-d.` glued to the dot, and an
  option word after a redirection that follows the destination; for the credential value, after a `cd` into `~/.cc-sessions`
  or its `kit` a `grep -r` or `rg` with no path or of a relative directory and a `find`, a `find` of `~/.cc-sessions` with
  a reading `-exec` or piped into `xargs cat` (a `find` of its `kit` with a reading `-exec` is refused by the kit package's
  write arm, not by a credential row; piped into `xargs cat` it is open; a `find` naming `kit/cred` itself is refused, as any
  word naming that path is), `egrep -r`, `fgrep -r`, `ack` and `ag`, a glob or
  brace in the grep root, a recursive `grep` of an ancestor above the registry (`~`, `/`), an archive or copy of the whole
  registry, and a `..` climb; and a hand run (`ccrc run` or `overlord run`) is the person's own session, where the session hook finds no
  fleet session and refuses nothing and no account deny file is passed, so its credential is guarded by its file mode alone.
  The same three
  layers refuse a write of the roster `~/.ccrc/accounts.json` or its mirror `~/.ccrc/accounts.sh` and a direct run of
  `deploy/account-op.mjs` (matched by the script's name, in any path; reads of all three stay open), because they carry the
  billing and continuity facts that relax a serviceability gate; it is an accident guard there too. **Switching
  accounts and the auto-swap are never refused** (the operator's ruling of 2026-10-19): `ccd swap-self`, `ccd prefer`,
  `ccd swap` in every form, `POST /api/sessions/:id/swap`, `ccrc account roster`, `printenv <NAME>` and the reads
  around a move stay open (`server/test/fixtures/account-deny/must-allow.json`). Every verb in this bullet that has a new name holds
  under it too: the mutating `overlord account` subs, `ovd account-pane` and `overlord setup` are refused alike, and `ovd swap-self`,
  `ovd prefer`, `ovd swap` and `overlord account roster` stay open.
- **NEVER touch tmux, `~/.cc-sessions`, `~/.cc-limits`, or `claude-session@*.service` directly.** Each unit is a
  long-lived `ccd supervise`; killing/overwriting one out of band breaks the live fleet. ONE scoped exception
  (operator ruling 2026-08-21, R1): `ccrc update`'s step-4 supervisor sweep (`_upd_sweep`) and deploy.sh's
  existing sweep may `try-restart` `claude-session@*` units — each ONLY behind its mandatory `KillMode=process`
  preflight (which refuses the sweep when the answer is anything else); panes/tmux stay untouched, and every
  other actor remains forbidden. `ccrc rollback` reaches that same `_upd_sweep` through `cmd_update`, or — for a
  rollback by flip to a kept version — directly from `cmd_rollback`; never a copy of it, always behind its own
  preflight, no actor added. So does — UNATTENDED — a `server`/`both` Linux box's `ccrc-update-watchdog.timer`,
  whose `ccrc rollback --from watchdog` sweeps that box's supervisors with no human in the loop, by either route
  (design 2026-09-20 §11: R1 inherited, never re-argued). The gate-failure restore (`--from restore`) never sweeps.
- **In tests, use FIXTURE HOMEs only — never run `ccd` or `ovd` against the live `$HOME`.** `HOME` is the single isolation
  boundary the whole ccd suite relies on. Harness: `makeCcdHarness(prefix)` (`server/test/ccdWsHelpers.ts`);
  cleanup in `tmpHelpers.ts`, inside one per-run `$TMPDIR/ccrc-testrun-*` parent that teardown or a signal removes at once and a later run under
  the same TMPDIR removes, once quiet, after a SIGKILL (`server/test/run-tmp.globalsetup.mjs`, #316; the agent suite wires the same module). Second boundary: `ghContainedEnv()` plants
  a poisoned `gh` on PATH so a stray real `gh` (which carries a `gho_` repo-WRITE token) can't fire — containment is per-test, not structural.
- **NEVER print secret file CONTENTS.** The box/mail token is one shared secret per box
  (`~/.cc-secrets/ccrc-mail.token` on fleet host, `~/.ccrc/mail.token` on server), minted and rotated by
  the server, never shipped by `deploy.sh`. Existence checks by `ls` only. The committed `.example` placeholder is refused at boot
  (`MailTokenPlaceholderUnedited`) — this repo is **public** (AGPL-3.0 since 2026-08-22: `LICENSE`, `CONTRIBUTING.md`,
  `SECURITY.md`): treat everything in it as public.
- **`gh` has NO exec-whitelist entry, deliberately** — the host `gh` token has `repo` WRITE scope and there's no
  cwd sandbox, so one grant is the sole gate between the PWA and `gh pr merge`. Never add one. (See `agent/CLAUDE.md`.)
- **Identity on the fleet is attribution, not authentication:** single UNIX user, ccd has no caller auth. The
  exec whitelist guards ONLY the PWA→server→agent path; the HTTP chokepoint (caps + pause files) is a **contract
  the coordinator skill honors, not an OS wall**. Don't assume server-side checks stop a session acting directly.
- **`ccrc history`'s writing verbs are the OPERATOR's, never a session's** (spec 2026-10-05 §8.4): every writing
  form of `ccrc history` or `overlord history` (`WRITING_FORMS`, `ccd/history/lib.mjs` — read it, this is not the list), including
  `… --apply`, `import --session --file --apply` and `doctor --repair/--adopt/--restore/--rebuild/--migrate/--backup`,
  and their direct form `~/.local/bin/ccd-history-sweep --op …`. Each refuses inside a session
  (`CLAUDECODE` set), and the irreversible ones also refuse without a TTY or inside a `cc-*` pane: **speed bumps, not
  walls** (`env -u CLAUDECODE` defeats the first). Never run one from a session to turn a test or a doctor line
  green: `~/.ccrc/history` holds verbatim session text, secrets sessions printed included, and once Claude Code's
  retention passes it is that text's only copy.
- **Turning the console's sign-in on or off with `ccrc auth on|off` or `overlord auth on|off` is the OPERATOR's, never a session's** (desktop
  polish wave 181): it rewrites the server box's `ccrc.env` and restarts `ccrc.service`, from the operator's own
  terminal. It refuses inside a Claude Code session (`CLAUDECODE` set), without a terminal and inside a `cc-*` pane
  (`_ccrc_operator_only`, `ccd/ccrc`): **speed bumps, not walls** (`env -u CLAUDECODE` defeats the first). Never run
  it from a session, and never against the live host from a test.
- **Adopting the machine's sizing with `ccrc sizing apply` or `overlord sizing apply` is the OPERATOR's, never a
  session's** (effortless install wave 3, spec 2026-12-05 §2.6): it writes `~/.ccrc/sized.env` from the machine,
  re-renders the session slice's drop-in and the graph unit, and reloads systemd, so the box's memory limits move. It
  refuses inside a Claude Code session, without a terminal and inside a `cc-*` pane (`_ccrc_operator_only`): speed
  bumps, not walls. The classifier's forbidden row, the child deny file and its bash twin name it under both names.
  Bare `ccrc sizing`, which only reads, stays open to every session.

## Build / test / deploy
**No root `package.json`, no root runner.** FIVE packages, each `"type":"module"`, run cd'd in:
`server/` `agent/` `pwa/` `ui/` `shared/` (`shared/` is not a real package — its bare `"type":"module"` marker is
load-bearing: without it tsc emits CommonJS into `dist/shared/` and the server dies on startup).
**`ui/` is `@ccrc/ui`, the design system**, consumed by `pwa` as SOURCE (`exports['.']` points at `src/index.ts`),
so pwa's own `tsc --noEmit` typechecks it transitively and pwa's suite is where its tests live — `ui/` has no
vitest and `npm test` there is `tsc --noEmit` over its own tsconfig (which adds `.storybook` and the stories).
It rides the `test (pwa)` CI leg rather than taking a matrix value, because `test (agent)`/`test (pwa)` are
required BY NAME. Its `npm run build` emits `dist/` for ONE reader, the /design-sync converter — nothing in
pwa resolves it. Its palettes are GENERATED: `npm run themes` writes the `[data-theme]` blocks in
`src/styles/tokens.css` from the seeds in `design/make-themes.mjs`, and `npm run themes:check` (CI, and
`pwa/test/theme-catalogue.test.ts`) fails if the committed block is not what those seeds produce — so a
generated value is never hand-edited, and the contrast gate rules on the result either way.

    cd server && npm ci && npm run test    # vitest run — hermetic
    cd agent  && npm ci && npm run test
    cd ui     && npm ci                    # BEFORE pwa: pwa reads ui SOURCE, resolved from ui/node_modules only
    cd pwa    && npm ci && npm run test
- **Single suite: `./node_modules/.bin/vitest run test/foo.test.ts` from inside the package. NEVER bare
  `npx vitest`** — it resolves a global copy with no jsdom and falsely reports "no tests".
- **Run suites in the FOREGROUND, timeout ≥600000ms.** Backgrounding hides a hang; the suites are load-sensitive.
- **Known load flakes** (real suites — re-run IN ISOLATION before calling a real break): `ccd-ws-gc`,
  `pr-sweep`, `session-hook`, `typecheck-tests`, `ccd-session-state`, `ccd-bounded-reads`. CI on the quiet box is
  the arbiter, but only for a file it RAN: a pull request runs its selection, so first check that the PR's `select
  tests` summary lists the file. If it is not listed, the arbiter is the daily run's `test (server)` or a
  `workflow_dispatch` full run (`gh workflow run ci.yml --ref <branch> -f mode=full`). **Dispatch it ONCE per accepted
  tip** — after review, never per push or fix round (D-8266: about 51 such runs in four days cost ~23k
  runner-minutes). First cancel a superseded one on the same branch (`gh run list --workflow ci.yml --branch <branch>
  --event workflow_dispatch --status in_progress`, then `gh run cancel <id>`). A dispatched full run skips the macOS
  legs unless dispatched with `-f macos=true` (D-8396): its `full-suite` reads that skip as deliberate and is named
  `full-suite (macOS skipped)`, which is no green-full-suite evidence for the daily run or the stable gate. With
  `macos=true`, read ONLY its Linux legs as the arbiter: the macOS legs are advisory and off the merge path (operator
  rulings 2026-10-28 and 2026-11-02). A flake that CI ran and passed is a flake. `ccd-session-state`'s window is `the supervisor heartbeat > a swap
  re-stamps while it carries` (`expected ['mid-carry:orphan'] to include 'mid-carry:restarting'`) — measured
  2026-08-16 at 2/4 full runs and 1/3 under concurrent load, but **0/6 on an idle box**, so isolation alone can
  clear it and a single green isolated run is not proof it was the load. `ccd-bounded-reads`' D4 family bounds
  a real ~788ms call at a 5000ms `runBounded` deadline; measured failing once in a 22-file `ccd-[a-f,h]*` batch
  under load and green in isolation and on re-run — the bound is now 15000ms, but the family still shells a
  real `timeout`-wrapped child process, so a badly loaded box can still starve it. The collector suites shell the real
  10 s `/proc` walk (`_ws_path_users`) in `ccd-ws-collect-reprove`, `-order`, `-move` and `-verb` (four walks
  a case at step 5, thirteen in the verb's one-JSON-line case) and, in a few cases each, `ccd-collect-audit-rungs`,
  `-audit-resume`, `-audit` and `-idle-token`, and under load they fail in two shapes: vitest's `Test timed out in
  <n>ms` when a case's ccd calls together outrun it, or an `unmeasured` `in-use` answer (`the walk of /proc did not
  finish within 10s`) when one walk passes its bound; a walk measured about 0.13 s at the median and 1.1 s at the worst
  at load 11, so re-run the file alone. `ccd-ws-collect-resume` walks for real in three cases only (the resume from
  `moved`, the resume from an empty slot then a fresh pass, and the order resumed from `removed`: eight, six and four
  walks) and stubs the walk in the rest. Each case runs under its own measured budget, 12 s per ccd run plus 10 s per
  real walk, and fails when its measured run or walk count leaves its plan. So it no longer times out at the suite's
  20 s beside a fork-heavy file (CI's shard 10 packs it beside `session-hook-append-race`). A red there is a real
  break, or a plan to update after ccd's walk count changed. `ccd-collect-race-spawn-late` (path-identity W2)
  forces a recycled spawn through the real verb and a real `_child_tmpdir` at six late boundaries, Linux with
  `mv --no-copy` only; it stubs
  the in-use probe, so it fails under load in one shape only: vitest's `Test timed out in <n>ms`. Any other red is a
  real break. Re-run the file alone first. `ccd-reclaim-tail-mounts` (path-identity W2) runs the real reclaim and
  expire verbs end to end on git fixtures (its expire cases with the expiry ladder's real `/proc` walk), at about 10 s
  a case at worst, so under load it fails as vitest's `Test timed out in <n>ms`; any other red is a real break, so
  re-run the file alone first. `ccd-tmproot-drop-propagation` (path-identity W2) runs the real reclaim and expire verbs
  end to end on git fixtures, its in-use probe stubbed but its ws-expire case with the expiry ladder's real `/proc`
  walk, at about 10 s a case at worst, so under load it fails as vitest's `Test timed out in <n>ms`; any other red
  is a real break, so re-run the file alone first. `ccd-collect-aside-settle` (path-identity W2) runs the real
  collector, reclaim and expire verbs on git fixtures, its in-use probes stubbed but its ws-expire case with the
  expiry ladder's real `/proc` walk, at about 10 s a case at worst, so under load it fails as vitest's `Test timed out
  in <n>ms`; any other red is a real break, so re-run the file alone first. `ccd-worktree-identity-fence`
  (path-identity W3) runs the real reclaim and expire verbs end to end on git fixtures, their tail's post-kill wait
  walking the real `/proc`, the working-directory probe (`_ws_cwd_users`) walking it too in a reclaim's wait and
  before each of its standing forced removals, and one expiry case's ladder walking it as well, so under load it
  fails as vitest's `Test timed out in <n>ms`, or as a `worktree-remove-failed` whose detail says a walk of `/proc`
  did not finish within its bound or, under process churn, that
  `the processes of this box could not be measured (/proc, exit 3)`; any other red is a real break, so re-run the
  file alone first. `ccd-reclaim-moved-identity` (path-identity W3) runs the real reclaim verb's tail on git fixtures
  in one case, whose post-kill wait walks the real `/proc` twice a pass (`_ws_path_users`, and the working-directory
  probe `_ws_cwd_users`), at about 10 s a case at worst. That case refuses at the tail's first ownership check,
  before any standing forced removal asks the probe, and the wait only waits, so a walk past its bound or an
  unmeasured answer (`the processes of this box could not be measured (/proc, exit 3)`) only lengthens it: under load
  it fails as vitest's `Test timed out in <n>ms`; any other red is a real break, so re-run the file alone first.
  `ccd-cwd-users` (path-identity W3) asks the shared working-directory probe (`_ws_cwd_users`) of real processes on
  the real `/proc` in a few cases (one walk each, bounded at 10 s by `WS_CWD_USERS_SCAN_S`), and its identity arm walks
  the `..` chain of every same-uid process on the box, so under load it fails as a vitest `Test timed out in <n>ms` or
  as an unmeasured answer (`the walk of /proc did not finish within 10s`, or, under process churn,
  `the processes of this box could not be measured (/proc, exit 3)`), and a process anywhere on the box sitting
  in a directory that cannot be searched makes the probe answer unmeasured while it sits there; any other red is a
  real break, so re-run the file alone first.
  `ccd-reclaim-tail-cwd` (path-identity W3) runs the real reclaim and expire verbs end to end on git fixtures with
  real processes standing in their trees, and walks the real `/proc` (`_ws_cwd_users`) at the post-kill wait and
  before every standing forced removal, at about 6 s a case at worst, so under load it fails in three shapes:
  vitest's `Test timed out in <n>ms`, or a `worktree-remove-failed` whose detail says a walk of `/proc` did not
  finish within its bound or, under process churn, that
  `the processes of this box could not be measured (/proc, exit 3)`, or an assertion on how often the post-kill wait
  asked the tree, which counts other asks than its pins expect (B1 counted fewer than its pin, `expected 2 to be
  greater than or equal to 3`, and CONTROL N counted two where it pins one). Any other red is a real break, so re-run
  the file alone first. `ccd-reclaim-tail-window`
  (path-identity W3) runs the real reclaim and expire verbs end to end on git fixtures, with the tail's real `/proc`
  walks (its post-kill wait, and the working-directory probe before every standing forced removal), at about 10 s a
  case at worst, so under load it fails as vitest's `Test timed out in <n>ms`, or as a `worktree-remove-failed` whose
  detail says a walk did not finish within its bound or, under process churn, that
  `the processes of this box could not be measured (/proc, exit 3)`; any other red is a real break, so re-run the
  file alone first. `ccd-ws-expire-consent-branch` (path-identity W3) runs the real ws-expire verb end to end on git
  fixtures. Its ladder walked the real `/proc` before W3 too; W3 moved that walk onto the shared `_ws_cwd_users`
  (thread passes, second reads, and `, exit <rc>` in the detail), so under load a case can fail as an unmeasured
  verdict whose detail says `the processes of this box could not be measured (/proc, exit 3)` (measured once, in a
  full run's shard, on the case that makes a branch between the in-lock recompute and the pin, and green alone); any
  other red is a real break, so re-run the file alone first. `ccd-collect-device-gone` (D-8948)
  runs the real audit and verb end to end on Linux over a copied mount table and a planted block listing; its case C
  audits a present leaf through the fresh rungs with the real in-use probe (`_ws_path_users`, a real `/proc` walk), one
  of them with a real process standing in the leaf, at up to 120 s a case. Under load those cases fail as vitest's
  `Test timed out in <n>ms`, or as an unmeasured `in-use` answer (`the walk of /proc did not finish within 10s`); any
  other red is a real break, so re-run the file alone first.
- **What CI runs** (design `docs/superpowers/specs/2026-09-23-ci-test-selection-design.md`; one pipeline,
  `ci.yml`, whose trigger picks a mode). **A pull request** is the FAST run (operator ruling 2026-10-28, replacing
  2026-10-25's light run: builders run scoped tests before pushing and every PR gets two reviews): every typecheck,
  `build-pwa`, the static checks, the server tests vitest relates to the change from its merge base, the traced map's
  selection for every changed path vitest's import graph cannot follow (select's `untraced`: ccd scripts, Python,
  JSON/SQL fixtures; `vitestFollows` in select-tests.mjs; a test that failed under the trace is judged there by what it
  recorded, not always, D-7780), the guard suites that scan the whole tree or the diff
  (censuses, single-definition, deviation-refs, growth-check, ownership, rings, ccd-contexts, dtbd, `typecheck-tests`,
  `oss-metadata`, the `*-pin` suites less `PIN_MAP_CARRIED`, and every test whose source runs `git ls-files`,
  `git diff` or `git merge-base` itself: `TREE_READER`, less `HEAVY_TREE_READERS`, the shellcheck ratchet, D-7995; and every test that lists a source tree itself — `server/src`,
  `shared`, `pwa/src`, `agent/src` or `ccd` — whose file took at most `SCANNER_MAX_MS` on the last full run, the heavier
  ones named in the summary and left to the queue: the full run RECORDS which tests list a root (a setup file wraps fs's
  listers, `.github/ci/tree-scanners.mjs`, published as the `tree-scanners` artifact beside `testtimes`), unioned with
  the static `scansSourceTree`, which stands alone when no artifact is readable), and every `session-hook*` suite when `ccd/ccd`,
  `ccd/session-hook.sh` or `shared/api.ts` changed, and every server test that imports a package's `manualText` helper
  when the manual (`docs/manual/README.md`) changed, since a test reads it as text and no import relates it (`manualReaders`) (`.github/ci/fast-plan.mjs`, the `fast-plan` job), packed by measured duration behind the
  required summary `test (server)`; and the agent and pwa TESTS only when the change can reach them
  (`.github/ci/reach.mjs`: a package skips only when every changed file is under a directory it never reads, so `agent`
  skips for `pwa/` and `ui/` only, `pwa` for `agent/`, `server/`, `ccd/` and `deploy/` only). The browser suite,
  `node-floor`, the perf legs and the macOS legs do not run on it. Every required check name still reports, over what
  ran. A head branch under **`train/`**, the **`full-ci` label**, or a change to shared infrastructure (under
  `.github/` or `server/scripts/`, any `package.json` or lockfile, `vitest.config.*`, `tsconfig*.json`,
  `.gitattributes` or `.npmrc`: select-tests.mjs `infraTrigger`) runs the full suite instead, server tests chosen from
  the traced dependency map (`.github/ci/select-tests.mjs`) as before (a label starts no run: add it, then push or close and reopen; GitHub's "Re-run jobs" replays the run with the label set it started with, so it does not pick up `full-ci`). On a `pwa` change that is only `.ts`/`.tsx` the pwa shards run what vitest relates to it plus every pwa test that reads the tree from disk (derived in `reach.mjs`); any other change under `pwa/src` or `ui/src` (CSS, JSON, assets) runs them all. A server test the map has no entry for or does not trust, or one that reads a TypeScript file as text without importing it, is left to the merge queue, so a fast PR's `plan fast server tests` summary is the list of what ran. `CCRC_SELECTION` in `ci.yml` reads `enforce` since 2026-09-29 (#211); set back to
  `shadow`, a full-run PR's selection is only reported and every server test runs. **A merge-queue run** (`merge_group`) is the FULL run (operator ruling 2026-10-25, replacing 2026-09-28's "what a pull
  request runs"): every server shard, the agent, pwa and browser tests and the node floor, in a concurrency group of its own, and never the
  macOS legs or `full-suite`; there `test (pwa)` refuses a red browser suite and `test (server)` a red node floor
  (step-level, merge_group-only refusals), so both gate the merge, and the perf legs stay advisory. **One exception**
  (the owner's ruling of 2026-11-02, reversing 2026-10-25's "the queue runs every test" for the browser shards only;
  D-7870, `docs/superpowers/plans/2026-11-02-ci-queue-browser-docs-skip.md`): the browser shards skip their
  tests, by step, when no file in the group can reach them (`reach.mjs` `queueScope`, the browser package's FOREIGN
  list, `docs/` among it), so a docs-only group skips them and `test (pwa)` reads the shards' success. `docs/` stays
  reachable for the pwa suite, which renders it. **A docs-only change** (non-empty, every file under `docs/` and none
  of them infrastructure: `reach.mjs` `docsOnly`; a root `.md` is not one; D-7868, the operator's direction of
  2026-11-03) runs only what can see it: in the queue, the server tests a pull request runs for it (the fast plan, from
  the queue's base), no node floor or agent tests, and the pwa suite whole; on a pull request without `full-ci`, no
  agent tests, pwa typecheck, pwa build or Storybook. The one exception is the manual, `docs/manual/README.md`: an agent
  test reads it (`reach.mjs` `READS.agent`), so a docs-only change to it runs the agent tests, on a pull request and, by
  `queueScope`, whole in the queue. Every skip is by step, so the required checks still report. **A docs-only
  follow-up push** (D-8396, the operator's approval of 2026-11-12) runs none of the heavy pull-request jobs: when every
  file changed since the PR's newest head with a passing `ci.yml` run (an ancestor of this head) is `docs/**` or a root
  `*.md` (`.github/ci/docs-followup.mjs` `FOLLOWUP_DOCS_PATTERNS`, the one list; wider than `docsOnly` because the head
  before already passed and the queue runs everything), `select` answers `docs_followup` from one REST call with the
  job's own token, and the server jobs, the perf legs, the pwa shards and static checks, the node floor and
  `storybook-a11y` skip, while `test (server)`, `test (agent)`, `test (pwa)` and `build-pwa` still report success
  (`test (agent)` and `build-pwa` carry no `needs:`, so they keep their own per-path skip). A first push, any other
  change, a force-push past every passing head, a pipeline change, the `full-ci` label or a `train/` head, and any
  failed lookup run everything; the merge queue never asks. The queue is the
  safety net for everything the fast run leaves out, so nobody bypasses it: an admin merge that skips the queue
  (`gh pr merge --admin`; the ruleset's admin bypass allows it) lands on the fast run only, so never use it; Overlord's admin-merge door (D-8124) refuses any repository with a merge queue, so it never lands here. **The macOS legs** (`test-macos`, `probe-macos`)
  live in `.github/workflows/macos.yml`, off the merge path and off the push to `main` (2026-11-02): the daily run calls them (their nightly run), a called full run
  (release-stable's gate) runs the tests, a dispatched full run only with `-f macos=true` (D-8396), and `gh workflow
  run macos.yml` runs both on demand; a red
  one is a failing run on `main`, never a PR's or a queue entry's. **CodeQL** is an advanced setup (`.github/workflows/codeql.yml`, D-7744), not GitHub's default setup: it scans every pull request to `main` and `main` once a day, never a push to `main` and never the merge queue, and it feeds no required check. **A merge
  to `main`** starts no `ci.yml` run: a `refresh` run **every three hours** (cron plus `workflow_dispatch -f mode=refresh`, one concurrency
  group so runs coalesce; the scheduled one traces nothing when `main` has not moved since the newest map, D-7747) re-traces the tests every merge since the last refresh affected and updates the map, running
  no test legs and reporting newly failing or timed-out tests as a warning and a job summary, never a red job (D-6769).
  **Daily**, on `main`, every leg runs in full, macOS included, and the map is rebuilt — skipped when `main`'s
  head already has a green `full-suite` job from a trusted run (a daily or manual full run on `main`, or a stable
  gate; never a pull request's). **A promotion to `stable`** needs such a green `full-suite` on the commit:
  `release-stable.yml`'s `gate` finds one or runs `ci.yml` in full mode first. So a green PR proves its fast checks,
  not the whole suite; the merge queue runs the whole Linux suite before a merge, and the daily run and the stable gate catch the rest.
- **Node floor `>=22.16.0`, identical across the three engines**, pinned by `server/test/node-floor.test.ts`
  (server-only; CI's `node-floor` job runs it on exactly 22.16.0). Two reasons: `server/src/coord/db.ts` imports
  `node:sqlite` unconditionally (below 22.13 the server fails to boot), and below 22.16 that `node:sqlite` has no
  FTS5 (no history search). If absolute assertion 3 or 4 is red while (1–2) are green, **RAISE engines — never lower them.**
- **Deploy = release + rollout** (design `docs/superpowers/specs/2026-09-18-release-rollout-design.md`). Every merge to
  `main` that changes what ships becomes a GitHub **prerelease** within about a minute
  (`.github/workflows/release-main.yml` → `deploy/release-main.sh prepare` → `build-release.sh` →
  `actions/attest-build-provenance` → `release-main.sh publish`; patch per released merge; a merge that changes only
  `docs/` or the root's Markdown starts no release run (`paths-ignore`), and a merge whose
  build's tarball matches the newest contained release's entry for entry (`release-main.sh compare`; only
  `build.json`'s `sha`, `builtAt` and `version` and MANIFEST's `build.json` line are set aside) cuts none, so
  `stable` promotes a release's own commit, never such an untagged head; a hand-pushed `vX.Y.0` tag for a minor rides
  `release.yml`; both attest the tarball keylessly and publish the bundle beside it, each as two jobs: a `build` job
  with a read-only token and no persisted checkout credential runs every install and build, and a `publish` job that
  installs nothing and never opens the tarball checks the handed-over tarball's digest — re-deriving the tag in
  `release-main.yml`, taking its trigger ref in `release.yml` — and alone holds the write token and the signing
  identity, which `release-job-boundary.test.ts` holds). A prerelease is the `dev` channel; **`stable` is a promotion,
  never a rebuild**: a
  fast-forward push of a released commit to the `stable` branch runs `release-stable.yml` → `deploy/release-stable.sh`
  (only once the commit has a green `full-suite`, above), which flips the existing release's flag and makes it
  latest (design `2026-09-20-centralised-update-management-design.md` §4). Demotion is `gh release edit <tag>
  --prerelease` by hand and moves no box. Moving the fleet
  is ONE act from a machine with ssh to both boxes: `ccrc rollout [--to vX.Y.Z] [--server-first] [--check] [--force]` — it
  preflights each box's recorded `CCRC_ROLE`, pins the version from SHA256SUMS once, runs `ccrc update --to` on the
  fleet box then the server box, stops at the first failure, and re-measures both (`--force` moves a converged fleet
  anyway). An update that completed under a failing doctor exits 3, not 1 — the box IS on the new build, its FAIL lines
  are its health — and `rollout` relays that, continues, and exits 3 itself (D-3114). An update whose post-install
  **health gate** fails (its unit not up or not staying up, or — on a `server`/`both` box — `/health` not answering
  the staged `version`, within `CCRC_UPDATE_HEALTH_S`) restores the previous build itself and exits **4** —
  `~/.ccrc/update.json`, every run's phase report, names the restore arm — and `rollout` STOPS on 4. One update per
  box at a time (`~/.ccrc/update.lock`); `ccrc rollback` is the typed way back. None of `ccrc update`, `rollback` or `rollout` is a session's, under either name (`overlord update`, `overlord rollback`, `overlord rollout`): the classifier's forbidden row, the hook's child deny and the child
  deny file name all three heads, and `--below-cap` (the capability floor's override) refuses inside a Claude Code session
  (`CLAUDECODE` set) — both accident guards, which `env -u`, a script file or another interpreter runs past. A box's tree is the symlink
  `~/ccrc -> ~/ccrc-versions/<tag>` (a real `~/ccrc` is migrated once and kept as `~/ccrc.migrating` until a gate
  passes), so a rollback to a kept version — and the gate-failure restore's arm 1 — is a flip with no download, and
  `overlord versions` lists and prunes the kept trees. A `server`/`both` Linux box's `ccrc-update-watchdog.timer`
  re-measures a self-update that died with its updater and rolls back ONLY a box that fails its health probe —
  a converged or healthy box has its stale report closed or left for the next tick, never reverted. Any single box is `ccrc update`; a converged box (stamp, staged sha and `~/.ccrc/installed` agreeing) is
  left alone — `--force` reinstalls there too. **The first move onto the release lane is by hand, once per box (D-3106):**
  `rollout` asks each box `ccrc update --check`, which a `ccrc` placed before 2026-09-19 does not know, and it refuses a
  box whose `~/.ccrc/ccrc.env` records no `CCRC_ROLE` (`deploy.sh` never writes one; a bare `ccrc update` there would
  install role `both`). Record the role, then `ssh <box> ccrc update --to vX.Y.Z`, fleet box first; from then on it is
  `rollout`. **What is
  running where:** `ccrc version` (with its `install:` line — which also says `unsigned` when the tree was placed
  without a verified bundle), `ccrc update --check`, `/health`'s `version`, the PWA's
  `BuildLine`, and doctor's `skills` check (every home vs the shipped tree; `overlord doctor --fix` cures it, D-3113).
  The control plane's per-node inventory — every node's measured stamp, install state, provenance, caps and
  resolved desired tag, re-measured every minute — is read at `GET /api/updates` (session-gated), and
  `/api/fleet/health`'s `build` word is decided from it (the `builds` pair was retired in wave 33). The PWA's one tap (`POST /api/updates/apply` or
  `POST /api/updates/rollback`) ends in the same `ccrc update --to <tag>` or `ccrc rollback --to <tag>` on the
  node, run `--detach --from pwa` — the fleet node's through the agent's `update` op, the server node's spawned
  locally, one node at a time and fleet first, a `failed`/`reverted` row halting the rest until `ack` — and
  `ccrc rollout` stays the path when the console is down. A
  server-role box converges nothing per account — no wrappers, dirs, hooks, skills or session files — and its doctor
  skips those checks (D-3111). Coordinates live in `~/.ccrc/deploy.env`
  (`CCRC_BOX`, `CCRC_AGENT_BOX` — never defaulted from `CCRC_BOX` — `CCRC_SSH_KEY`, `CCRC_SSH_PORT`; real values:
  `deploy/reference-fleet.md`, gitignored — env vars override that file and `CCRC_DEPLOY_ENV` points at another;
  `CCRC_SW_DENYLIST` for a box with co-tenants; the roster seed defaults to `deploy/accounts.default.json`).
  **`deploy/deploy.sh` is the FALLBACK, not the path:** it pushes a working tree, writes NO `~/.ccrc/installed`
  record — so `ccrc version` reports `install: incomplete` and `update --check` reports `incomplete`, or
  `unversioned` when the stamp carries no `version` at all — ships skills on its agent arm only, and still refuses
  with exit 2 without a target (`server/test/deploy-coordinates.test.ts` pins that refusal). It DOES stamp
  `version`, but only when a release tag points at the built commit (`stamp_build`'s `git tag --points-at HEAD`),
  which holds for a `main` head whose merge released; the PWA shows a box amber for a MISSING `version`, which
  is what an untagged working-tree deploy leaves. A release since W1 of the update-management design is a
  PRERELEASE until promoted, so a bare `ccrc rollout` (which pins from `latest/download`) moves the fleet to the
  newest STABLE; a dev build is `rollout --to vX.Y.Z`. The ordering rule survives as `rollout`'s default: fleet box first
  because the server reads what the hook writes and the agent caches `ccd caps` at boot — `--server-first` when a
  wave's server arm is a reader-widening.

## Conventions that shape every change
- **Rings / bounded contexts** (`docs/…-architecture-ddd-clean-solid.md`): ring membership is a property of a
  file's IMPORTS, not its path — check a file by reading its import block. L0 `shared/*.ts` imports NOTHING (not
  even `node:*`) because the PWA bundles those files. The `.mjs` carve-out: a `shared/*.mjs` file, which the PWA
  never imports, may import `node:crypto`, `node:fs` and `node:url` and no other `node:*` module; a
  `shared/*.ts` file imports no `node:*` module at all. L1 policy = pure decisions, no `fs`/fastify/`reply`; L2 ports
  = interfaces + failure contracts, declared BY THE CONSUMER; L3 adapters — **an adapter may not narrow a
  distinction it received** (highest-yield rule); L4 delivery owns fastify/sockets/schedulers but is NOT allowed to
  DECIDE; L5 = `index.ts` only. A deadline timer inside one adapter call is L3; schedulers and pollers are L4. A
  timer is a deadline inside one adapter call when its handle is a local of that call or is not kept at all; a
  timer whose handle is stored on an object field or at module scope is a scheduler or poller. PWA: `*Words.ts`, policy and pure lib
  modules are L1; `lib/api.ts` is L3; stores, hooks, components and screens are L4. Every `server/src` and
  `pwa/src` file has one ring and one of contexts C1–C9, C11, C12 or K, decided by the spec's "Deciding a file's ring and
  context" rules and table. No account-name list in ANY shipped source file. **No overloaded null at a seam** — two conditions a caller handles differently must not
  collapse to the same value; that's a defect, not style. The server runs `Fastify({ logger: false })`, so `req.log.*` is a silent no-op — a server log line is `console.warn('ccrc-server: …')`, never `req.log`.
- **Single-source-of-truth values are enumerated once and derived:** runtime lists come from the type
  (`PR_REASONS = Object.keys(PR_REASON_MAP)`), not hand-maintained. `server/test/single-definition/*.test.ts`
  text-scans four roots and fails the build on a 2nd copy. **The account roster is runtime DATA** since Stage 2a
  (`b1f54fe`): `~/.ccrc/accounts.json`, parsed by `shared/roster.ts`'s `parseRoster`, carried on
  `CcrcConfig.roster`, shipped as `RosterWire[]`, generated into `~/.ccrc/accounts.sh` for `ccd`. Adding an
  account is a JSON edit plus an agent deploy — NOT eight hand-kept enumerations, which `single-definition` now
  forbids outright (`expect(holders).toEqual([])`). `shared/api.ts` has no `ACCOUNTS`; `Wrapper = string`.
- **Mutation-table discipline:** a new guard ships WITH a test that goes RED when the guard is deleted/mutated
  (measured before/after, not a comment). Doctrine: "A comment is a request; a red suite is a mechanism." TDD
  red-first.
- **Push once per round** (operator ruling 2026-11-12, D-8397): commit as often as useful, and push once when a
  build or a review fix round is complete, with its code, tests and notes (plan, ledger, deviation lines) in the same
  push; a push before that only hands work to another session or comes before a stop that could lose the work. Every
  push re-runs the PR's checks, so a push per commit buys CI runs and nothing else (expected: about 2.8 runs per
  merged PR down to about 2.1). Worker clause 20 and the coordinator's brief sentence carry it to the fleet.
- **Follow the review judge's standard** (the operator's rulings of 2026-11-17). Every PR here carries the `horkos`
  check: Horkos is this repo's review judge, and its name is not secret. We follow its standard: a new spec or plan
  takes its dated layout, directly in `docs/superpowers/specs/` or `docs/superpowers/plans/`, a task note goes under
  `docs/superpowers/programs/<programme>/`, and a spec's images and mockup pages go under
  `docs/design/<spec file name less its extension>/`, linked from the spec by relative path. A blocking reason it posts is fixed in that PR where the PR can fix
  it. It is not a required check, so landing still gates on the required checks. The ledger guard's layout arm
  (`.github/ci/ledger-guard.mjs`, D-8719) mirrors its layout rule in this repo, so CI catches a misplaced file first.
- **Deviation ledger (D-N):** plans carry a `## Deviations found` section of numbered `D-N` entries (global,
  monotonic across project history — not reset per plan; ONE namespace, the old build-scoped `D-B<k>-<m>` ids
  were reconciled into it and survive only as `was D-B4-9` aliases — zero bare legacy refs remain in tracked
  text, measured).
  **You are ISSUED a number — you never look one up.** `POST /api/ledger/deviations` MINTS a contiguous block,
  and those are the only numbers you may define; allocate and DEFINE IN THE SAME ACT. It is box-token gated, so
  a session that cannot reach it writes `D-TBD-<slug>` and reports (worker clause 11) rather than guessing.
  `GET /api/ledger?project=` is the READ, and its `floor` is what the next POST would mint, not a number you
  may take (a brief once said 1243 while the allocator said 1292, D-1293).
  **WHAT THE FLOOR IS.** It is seeded from PROSE — the highest `D-<n>` token anywhere in this project's
  `docs/superpowers/{plans,specs}`, a mere mention counting, plus `LEDGER_SEED_GAP` — and it ONLY EVER RISES
  (`raiseLedgerFloor`'s `WHERE excluded.floor > ledger_floor.floor`; no lowering path exists). So every
  publish-then-sweep burns `LEDGER_SEED_GAP - 1` numbers by design, which costs nothing, and a number WRITTEN
  without being ISSUED seals its own band forever: it never enters the ledger, and it raises this project's
  floor anyway. Measured 2026-09-02: the live floor stood well ABOVE the highest number the allocator has ever
  issued, raised off a plan file that is on no merged ref — every number between is unissuable for good.
  The parallel-branch collision — two branches each measuring a checkout and each taking the same next number —
  is now MEASURED rather than remembered: `git fetch origin main` then `cd server &&
  ./node_modules/.bin/vitest run test/deviation-refs.test.ts`, which compares this branch's entries against
  `origin/main`'s **without merging** and reds on any allocator-era number defined in two plans. It fires before
  the merge that would otherwise decide it; the older one-tree scan could only name the loser afterwards. It
  cannot see the other shape — one plan defining a number NOBODY was issued — which `sweepLedgerReconcile`'s
  orphan warning reports and nothing refuses. Source files carry `D-N` refs in comments; **read them
  as authoritative history, don't delete them.** Anchors in plans are snapshots — trust shipped source's own
  comments over a plan document.
- **Cite code by anchor, not by line:** a `file.ts:123` citation conflicts whenever any PR touches the lines above it, though
  the cited code did not change. Put `// @anchor name` (or `# @anchor name`) on the cited line, or on its own line above it, and
  cite `ccd/session-hook.sh#@emit-context-print` (that form: a path, `#@`, the name); `server/test/anchors.test.ts` fails on a citation whose anchor does not exist and on an anchor
  defined twice in one file. A symbol that already has a name is cited as `file.ts#symbol` (D-5893's ratchet in
  `citations.test.ts` still lets numeric citations only get fewer). New guards go in the area file of
  `server/test/single-definition/`, and a new derived list in `shared/api.ts` goes beside its type, not at the end of the file.
- **Wire discipline — additive-only, absence-permits:** frames are ADDITIVE; do NOT bump `FLEET_PROTO`
  (=1, `FLEET_PROTO_MIN`=1, defined once in `shared/api.ts`) for a new field. A newer peer must tolerate an older
  peer omitting a field, through a SINGLE reader per field. Reading a persisted `FleetSession[]` from an older
  build goes through `reviveFleetSession` (returns a literal, so a new field is a compile error until every path
  computes it). `FLEET_PROTO_MIN` is a dormant kill-switch.
- **Account pools — both sides optional, `ccd` is the authority.** An account carries an optional `pool`
  (`accounts.json`, emitted as `_ccrc_pool` into `accounts.sh`, so a cross-box disagreement is visible);
  a project carries one at `~/.cc-sessions/pools/<project>` — a DOTLESS registry subdirectory, never
  `$REG/<project>.<x>` (ids are `<wrapper>-<project>`, so a project named `acct-a-demo` would write
  session `acct-a-demo`'s own field). Serve iff either side is untagged or the names are equal:
  **untagged = unconstrained, and tagging can only tighten.** `ccd` decides at every placement, tick and
  manual verb; the server REFUSES (409/503), FORECASTS and composes the wire, and **never places a
  session or writes the marker**. `_project_pool_state` is ccd's ONLY reader (`server/src/pools.ts` is
  the server's own) and answers four words — `named <n>`/`untagged`/`unreadable`/`malformed`, always
  rc 0 — and an undecidable tag never folds into `untagged`. `_session_pool_side` is the one reader of a
  SESSION's side: its `$REG/<id>.poolset` set if one stands, else those four words; a set it cannot read
  or parse is `set-unreadable`/`set-malformed`, never the project. `--cross-pool` is NOT `--force` (transcript
  loss); `.crosspool`/`.stranded`/`.strandnotify` purge with the row. Fixtures are `pool-a`/`pool-b`; real
  pool names are operator DATA that NOTHING scans for — `topology-clean` has no pool class — so keep them out by hand.
  **The account side is CENTRAL and LEASED.** An account's pool now lives in `pool_edges` in
  `~/.ccrc/coord.db` (authoritative, journalled to `~/.ccrc/pool-edges.log`) and reaches the fleet as
  `$REG/pool-epoch`, pulled by `ccd-pool-sync.timer`; `accounts.json`'s `pool` is RETAINED as the
  lowest-precedence declared default — retiring it would make an old `ccd` read every account untagged,
  fail-OPEN. **`ccd`'s placement now has a freshness dependency it never had, on a FLEET box only
  (item 5):** `_project_pool_state`'s absent file means "nobody tagged anything"; `_acct_pool_state`'s
  absent file means "I have not synced" and answers `unreadable` → undecidable → refuse into a
  tagged project — `stale` and `unreadable` are two words with two remedies, never folded. A box
  with `ccd-pool-sync.timer` never installed (`--role both`/`--role server`, the single-box
  default) has none of this: absence falls back to the DECLARED tag, exactly as `main` did.
  The server never nudges; convergence is the timer's pull alone, bounded by `OnUnitActiveSec=60s`.
  `GET /api/pools/epoch` answers the RESOLVED pool (central if present, else declared), so `ccd`,
  the server's forecast and its refusal all agree on the CARRIER, not the VERDICT (§5.7).

## Coordination (Build 7) invariants a coder must NOT break
- `~/.ccrc/coord.db`: `node:sqlite` `DatabaseSync`, WAL, `user_version` migrations that **refuse to start rather
  than open empty**. Its synchrony is a stated concurrency invariant — **do not wrap it async** (a repository/async
  interface over `CoordStore` is explicitly rejected). It is a server-side RE-MEASUREMENT of ccd's flat files
  (registry, hold, `.prhistory`), which stay ground truth; a lost coord.db re-measures those from them, but
  what it adds on top — the landing line, mail, claims, asks, central pool edges, update intents, the stall-watch
  settings choice, the collector switch — is gone without the snapshot every `ccrc update` (and `overlord backup`) takes into
  `~/ccrc-backups/<ts>/` (`pool-edges.log` is never replayed). The landing line has an authority-recovery exception:
  `~/.ccrc/landing.log` restores no-run creation evidence, order edges, `fixesMain` and setter attribution before
  service starts. Since landing order wave 5j it also restores the operator's pause of a project's line and the operator's
  withdrawal of an entry (D-9045, D-9046), and a server older than wave 5j-a refuses to start on a journal that holds
  either record, so once either door has been used a rollback below wave 5j-a leaves the server down until it rolls
  forward. Leave it in place when restoring coord.db; no backup copies it or restores an older copy over it.
  The privacy journal, `~/.ccrc/privacy-journal.log` (the Overlord's private store, `operator-model.db`, which every backup
  snapshots and every restore puts back with coord.db as one set), is never copied into a snapshot or restored with one
  either: leave it in place, so a restored store never reissues a message id.
  Replay never fabricates a measured pin, landed state or current run association. Missing projections and
  contradictory surviving binding observations remain visible as unmeasured and hold their project's line;
  identity conflicts hold every affected project without deleting or rekeying either identity. Only a verified
  pin may supply an exact DB-only witness to reconcile contradictory binding evidence; replay never mints it.
  This cannot detect a wholly unjournalled change lost with a snapshot. Invalid or unreadable history refuses
  startup; missing projections or binding mismatches alone do not. An uncertain authoritative append or landing
  database commit, including a pin or retreat with no append, fences every landing read and mutation until
  durable replay succeeds at a clean transaction boundary; an uncertain rollback requires restart. A stale
  episode-head retreat quarantines its pin as unknown, not ejected; only a verified repin with readable retained
  data clears that quarantine. The switch's `collect-lane-generation.log` is never
  copied into a snapshot or restored with one: leave it in place, so a database restored alone never re-arms the
  collector (one from before the switch's last change is safety-stopped). One from before the legacy collector file's
  retirement is repaired only by a confirmed Live, which keeps its unset latch, so a standing or re-created legacy file
  then arms the lane again, on any node, with Off refused, until a coherent, unpaused, same-epoch listing shows the
  file absent and retires it.
- **Zero new ccd verbs for coordination mutation** — mutations ride already-granted `CcdArgv` (a brand built at
  the call site, never table-looked-up). Exec surface is closed: `EXEC_COMMANDS = ['tmux','ccd']`.
  Workspace-lifecycle verbs and flags (`ws-reclaim`, `ws-expire`, `ws-lease-mark`, `ws-lease-audit`) act on workspaces,
  not on coordination state, are server-composed only, and are not covered by that rule (`ws-lease-audit` is read-only:
  it writes nothing to any durable path, so it is not on the SAFETY list; its residuals are its dirt readers' scratch
  files under `$TMPDIR` and a gitattributes clean filter that `git status` and `git hash-object --path` still run).
  `ws-add --base` (a child workspace's start point) is a workspace-lifecycle flag too and not covered by it: the
  server composes it, behind `ws-add-base-v1`, but nothing refuses a top-level session that runs it itself.
  `keep-awake` acts on one session's sleep markers, not on coordination state, so the rule does not cover it either.
- **A dispatched child never runs `ccd ws-add` or `ovd ws-add`, in any form** (D-8978). This is a child-only rule, not a SAFETY verb:
  the operator, a top-level session and the server's dispatch (an agent exec through `CcdArgv`, which no hook sees)
  still run it. A workspace a worker makes itself belongs to no run, so the console lists it under "Not in a
  programme" and its coordinator never sees it; a child that needs another tree asks its coordinator. The child deny
  file (`childDenyRules`, `shared/api.ts`) and the hook's `CCD_WSADD_RE` refuse it, as an accident guard (D-8979),
  and they cannot tell a fixture `HOME` from the live one, so a child's `HOME=<fixture> ./ccd/ccd ws-add` is refused
  too: a worker exercises `ws-add` through the test harness (`makeCcdHarness`), whose calls no hook sees.
- **No session runs `ccd kit-run` or `ccrc run`, nor `ovd kit-run` or `overlord run`** (Kit W3 PR B): the person's hand run with the plain role's kit, from
  their own terminal. Each refuses inside a Claude Code session (`CLAUDECODE` set), `ccrc run` and `overlord run` also without a terminal
  and inside a `cc-*` pane (`_ccrc_operator_only`): speed bumps, not walls. A dispatched child is also refused `ccd
  kit-run` by its deny file (`CHILD_SCOPE_DENY_CCD_VERBS`, `shared/api.ts`) and the hook's `CCD_KITRUN_RE`, with the
  same cannot-tell-a-fixture-`HOME` limit as `ws-add`; the tests stub the launcher (`ccd-kit-run.test.ts`).
- **Box token gates every coordination WRITE** (`/api/mail*`, `/api/runs*`) — header `x-ccrc-mail-token`, `401`
  on missing — **except FOUR deliberately ungated operator doors: `POST /api/coord/pause`, `POST
  /api/runs/:id/abandon`, `POST /api/claims/:id/break` and `POST /api/runs/:id/reclaim`** (D-282 (was D-B4-9),
  extended to the third by build 9 D12 and to the fourth by program-leverage wave 5: the party that would be
  locked out — the coordinator, any session holding a claim, and a program whose coordinator is DEAD and whose
  box token died with it — is the one holding that token, so gating a wedge's release valve behind that key
  leaves the wedge no door. Reclaim's guard is a RE-MEASUREMENT, not a credential: it refuses unless the run's
  current `claimedBy` measures dead or registry-absent, and an unmeasurable registry refuses too — never
  proceeds). `coord-pause-route.test.ts`'s `UNGATED` set pins all four in both directions, and with `CCRC_AUTH`
  armed all four still sit behind the session gate (`auth/gate.ts`'s NOT-EXEMPT note: gating them there
  "strengthens D-282 rather than reversing it"). Those prefixes are the bulk of the box-token surface, not the
  whole of it (D-1148, correcting a "whole box-token surface" claim this file carried for one wave): the
  question door family's claimant pair `POST
  /api/questions/:id/rule` and `POST /api/questions/:id/release` (W3 Q3f, D-7030), `POST /api/claims`, `POST
  /api/claims/:id/release`,
  `POST /api/coordinators/:session/intent`, `POST /api/leases/:lease/retain`, `POST /api/ledger/deviations`, `GET /api/ledger`,
  `POST /api/landing/entries` and `POST /api/landing/order` (setter attribution, not coordinator authorisation), and the approvals lane's
  four (`POST /api/approvals`, `GET /api/approvals/:id/ruling`, `GET /api/approvals/key` and
  `GET /api/approvals/:id`, coordinator-first routing D-5298) and the programme ledgers' coordinator routes (plan PL3; their handlers
  are in `server/src/coord/ledgersRoutes.ts`, a lane source of its own for the census, registered from `registerCoordRoutes`:
  `POST /api/programmes/:slug/items`, `GET /api/programmes/:slug/items`, `POST /api/items/:id/confirm`,
  `POST /api/items/:id/return`, `POST /api/items/:id/withdraw`, `POST /api/items/:id/blocking`,
  `POST /api/programmes/:slug/spec`, `POST /api/programmes/:slug/modifications` and
  `POST /api/programmes/:slug/modifications/merged`; each is attribution-checked, then ownership-checked by
  `claimsProgramme`, and sits in `auth/gate.ts`'s EXEMPT table like the claim lanes) and the coordinator call record's one route
  `POST /api/coord/programmes/:slug/calls` (D-8126; its handler is in `server/src/coord/coordCallsRoute.ts`, a lane source of its own
  for the census, attribution- then ownership-checked the same way, and in the EXEMPT table) and the remaining-work door
  `POST /api/coord/programmes/:slug/remaining` (Overlord W2; its handler is in `server/src/coord/programmeRemainingRoute.ts`,
  a lane source of its own, checked the same way and in the EXEMPT table) and the flow outcome door
  `POST /api/coord/programmes/:slug/flow-outcome` (Flows wave 3b; an attested gate's evidence since 4a; since Kit wave 15 it mails an instruction or skill step's prompt once, through the system-mail writer, while the `flows-engine` Shadow lanes row is Live, and writes no run; its handler is in `server/src/flows/outcomeRoute.ts`,
  a lane source of its own, checked the same way and in the EXEMPT table) and the coordinator's request doors
  `POST /api/requests/:id/ack`, `POST /api/requests/:id/decline`, `POST /api/requests/:id/blocked` and
  `POST /api/requests/:id/failed` (Overlord W2; their handlers are in `server/src/coord/requestRoutes.ts`, a lane source of
  its own for the census, attribution- then ownership-checked by the request's owning programme, and in the EXEMPT table)
  and the programme lifecycle's end proposal
  `POST /api/programmes/:slug/end-proposal` (W2, D-8987: the bound coordinator proposes its programme's end with evidence;
  registered in `server/src/coord/ledgersRoutes.ts`, attribution- then ownership-checked by the binding, and in the EXEMPT
  table) all call
  `requireMailToken` outside both (the intent door, where a session declares its own coordinator
  intent through `ccrc-api`, is attribution-checked and sits in `auth/gate.ts`'s EXEMPT table like the claim lanes: its only
  caller holds the token and has no cookie). The Overlord's inbox doors, `GET /api/overlord/inbox`,
  `GET /api/overlord/messages/:id` and `POST /api/overlord/messages/:id/acknowledge` (Overlord W1 inbox; their handlers are in
  `server/src/coord/overlordInboxRoutes.ts`, a lane source of its own for the census), each check the box token in their own
  `onRequest`, then ask the Overlord gate with their own row's key, and sit in `auth/gate.ts`'s EXEMPT table like the linking
  confirm. So does the Overlord's history door, `POST /api/overlord/history` (Overlord W1 PR B1: a read whose search words ride the
  body; its row not fenced since board B2, so a reader reads it through the door process's read tool and a read is attributed to the
  Overlord, not proven its own; its handler is in `server/src/coord/overlordHistoryRoutes.ts`, a lane source of its own for the census). So does the Overlord's cursor
  read of the sequence, `GET /api/overlord/sequence` (Overlord W1 sequence C: server words and ids only, its row not fenced, so its read
  ceiling counts every attributed served line; its handler is in `server/src/coord/overlordSequenceRoutes.ts`, a lane source of its own for the
  census). So does the Overlord's board, `GET /api/overlord/board` (Overlord W1 PR B2: one composed read of the fleet, ids, counts and
  marked one-liners, its row not fenced, so its read ceiling counts every attributed served line; its handler is in
  `server/src/coord/overlordBoardRoutes.ts`, a lane source of its own for the census). So do the Overlord's reader doors,
  `POST /api/overlord/docs`, `GET /api/overlord/items/:id`, `GET /api/overlord/programmes/:slug/story`, `GET /api/overlord/landing`
  and `GET /api/overlord/feed` (Overlord W2r PR 1, C94: views over readers the console already reads, committed documents only,
  their rows not fenced, so each door's read ceiling counts every attributed served line; their handlers are in
  `server/src/coord/overlordReaderRoutes.ts`, a lane source of its own for the census). So do the name pool's two doors,
  `GET /api/overlord/name-pool/:askId` and `POST /api/overlord/name-pool` (delegated rulings PR 13: the read of one open ask, its
  character, theme line and every name the pool has held, and the batch of names that answers it with counts only; both rows
  fenced; their handlers are in `server/src/coord/overlordNamePoolRoutes.ts`, a lane source of its own for the census). The dual-credential reads, including `GET /api/feed`,
  the programme goals read `GET /api/programmes/:slug/goals` (D-8126: a coordinator reads the pin, its definition of done and
  the open items cookieless through `ccrc-api`, the console with a session), the landing line's read `GET /api/landing`
  (landing order wave 5j, D-9048: a coordinator reads it cookieless through `ccrc-api landing show`, the console with a session),
  the programme lifecycle's two reads
  `GET /api/programmes/:slug/history` and `GET /api/sessions/:id/programme` (W2: a programme's story and a session's one
  programme; the token arm is attributed, and reads the bound coordinator's own programme or the session's own)
  and the update projection read `GET /api/updates/intent/:nodeId` (a fleet node's timer pulls it cookieless from
  update-management W4), call `checkMailToken` only after a session check; `auth/gate.ts`'s EXEMPT reasons — route by route, each
  with its own argument — are the census, not this bullet. The Overlord's act read `GET /api/acts` (Overlord W2 act reads) is the
  exception, by design: it asks the box token FIRST, and a valid token wins over a session, so a caller holding both is answered a
  coordinator's five word-free fields, armed or dark; only a caller with no valid token reaches the console's view, by its session
  (or with none while sign-in is dark). Never put a session check before it: that order would hand the console's view to a caller
  holding both. What does need saying here are the
  coordination WRITES that carry no box token at all: `POST /api/sessions/:id/kickoff` (wave 4),
  `POST /api/coord/caps` (wave 6), `POST /api/coord/reclaim-pause` (child-reclamation wave 4),
  `POST /api/coord/stall-watch` (stall-watch settings wave 1), `POST /api/coord/collect-lane`
  (child-reclamation wave 10, which also refuses `live` while sign-in is dark), `POST /api/coord/review-cap`
  (D-6795, the operator's lift of the review-round cap for one work run), `POST /api/coord/dispatch-abandon` (D-7319, the
  operator's switch on abandoning a dispatch that never came back), `POST /api/coord/run-close` (D-8077, the operator's
  three-state control over the run-close lanes, which also refuses `on` while coordination is paused), `POST /api/coord/scope-sweep` (D-7994, the
  operator's switch on the sweep stopping a dead session's busy processes), `POST /api/coord/roll-idle` (D-7453, the
  operator's Settings row for the automatic roll; every idle session by default since D-8276), `POST /api/coord/plain-auto-memory` (Overlord W1a,
  the operator's Settings row for auto memory in plain sessions, off by default), `POST /api/coord/coordinator-advisor` (D-8967, the
  operator's Settings row for the coordinator advisor and its daily cap, off by default), `POST /api/coord/pane-scope-stop` (D-7902, the operator's
  switch that arms a deliberate stop's pane-scope stop), `POST /api/coord/delegation-adopt` (D-8112, the operator's switch
  on the delegation lane keeping a finished delegated worktree, which also refuses `on` while sign-in is dark), `POST /api/coord/lane-arm` (D-8274,
  the operator's Shadow lanes card, one switch per shadow lane, which also refuses `live` while sign-in is dark), `POST /api/testbox/switch` (test box plan TB9, D-7411,
  the operator's remote switch for test runs; the test box's read and sync take a session or the box token, D-7554), `POST /api/testbox/builds/capture` (D-8289,
  the operator's Capture again on a Claude Code build whose capture failed, which puts it back in the capture queue),
  `POST /api/questions/:id/answer` (W3 Q3f, D-7030, the operator's answer door of the question family),
  `POST /api/landing/pause` and `POST /api/landing/withdraw` (landing order wave 5j, D-9049: the operator's pause and resume
  of one project's landing line, and the operator's withdrawal of one entry from it, with a notice to its coordinator and to
  the coordinator of each direct dependant where one is recorded and reads; neither chooses, reorders or brings forward the
  head, a dependant stays held until a session declares its order again without the withdrawn entry, which the feed records
  whoever does it, or that entry re-enters through its run and then lands or is closed, and the pause, the resume and the
  withdrawal all work while sign-in is dark and record `flag-off` then) and
  `POST /api/leases/:lease/operator-retain` and `POST /api/leases/:lease/resolve` (delegation wave 5 PR8, the operator's
  keep, attach and "not delegated" for a delegated worktree) are session-gated only — armed, they sit behind the auth gate like every other PWA-surface write. The first
  needs prose because no scanner can see it: `coord-pause-route.test.ts` reads
  `server/src/coord/routes.ts` alone, and that route is registered in `server.ts`, so a door opened outside
  that one file is invisible to the set that pins the doors. The other twenty-one are in that file's `SESSION_ONLY`
  set, and `box-token-census.test.ts` checks this sentence against it in both directions (D-1231). The update
  control plane's routes are session-only by design (the box token never writes intent — design 2026-09-20,
  decision 15): `GET /api/updates`, `POST /api/updates/intent`, `POST /api/updates/refresh`, `POST
  /api/updates/ack`, `POST /api/updates/apply` and `POST /api/updates/rollback` consult no box token. They are
  registered from `server/src/update/routes.ts`, a file neither `SESSION_ONLY` nor the kickoff literal can see, so
  `box-token-census.test.ts` reads it as a lane source of its own and keeps their names in a hand-kept
  `UPDATE_DOORS`, checked against that file in both directions.
  `POST /api/sessions/:id/archive` joins that class when its body carries `programme:'end'` (workspace lifecycle
  wave 2): it then ends the coordinator's open runs through the abandon door's own decision, on the coordination
  serialiser, and consults no box token — session-gated when the auth gate is armed, like the abandon door. It is
  registered in `server.ts` for the kickoff route's reason, so `box-token-census.test.ts` names it beside that
  route's literal. So does `POST /api/digest/correct` (coordinator-first routing D-5300): it queues the operator's
  correction of a digest line as durable system mail to that line's coordinator, consults no box token, is
  session-gated when armed, and is registered in `server.ts`, so the census names it beside the kickoff literal too. So does `POST /api/sessions/:id/prompt` (Overlord W1 private store B): for the designated session it records the operator's message in the private store, then queues the nudge as system mail and writes the `@overlord` operator mark in one `coord.db` transaction, and types nothing; it consults no box token, is session-gated when armed, and is registered in `server.ts`, so the census names it beside the kickoff literal as well. The programme ledgers' operator doors (plan PL4), `GET /api/waiting`, `GET /api/items/:id` (one item by its id, whatever its state and age, D-8194), `GET /api/programmes/:slug/goals`,
  `POST /api/items/:id/tick`, `POST /api/items/:id/dismiss`, `POST /api/items/:id/act` and `POST /api/items/:id/decline` (the operator's
  Abandon run and Keep the run on an end-request item: body-less, the act running the abandon arm inside the coordination hold as
  the operator and closing its item, the decline mailing the asker; on a programme end proposal, programme lifecycle W2, the act
  confirms the end behind the step-up and the decline keeps the programme open, working while sign-in is dark and recording
  `flag-off`, and the dismiss refuses it; a refused close's act that also ends the programme takes the step-up; on a switch item, overlord wave 311, the act sets
  the Shadow lanes row the item names through that door's own decision and answers its refusals alike, behind the account
  gate with no step-up, so it refuses while sign-in is dark; the decline ("Not now") closes it and sets nothing, working while
  sign-in is dark as the Keep does, and a tick never closes it), `POST /api/calls/:id/seen` (D-8126: the operator's Seen on a big call a coordinator made in their name), `PUT /api/items/:id/secret` (plan PL6), and
  `GET /api/programmes/:slug/secrets` and `DELETE /api/programmes/:slug/secrets/:slot` (the PL6 follow-up), `GET /api/portfolio`
  and `POST /api/portfolio/rank` (Overlord W1: the operator's portfolio read and the rank door, which works while sign-in is dark
  and records `flag-off` then; Overlord W2 overlaps B: the read also answers the standing programme pairs and their firing rate),
  and `POST /api/programme-pairs/rule` (Overlord W2 overlaps B: the operator's ruling of a goal-conflict pair, which, as the
  rank door, works while sign-in is dark and records `flag-off` then), and `POST /api/answer-marks` (Overlord W1: the operator's answer marks on a Waiting on you row,
  which work while sign-in is dark and record `flag-off` then), and `POST /api/programmes/:slug/goals/ratify` (Overlord W1
  portfolio B: the operator ratifies one goals version, behind the account gate, so it refuses while sign-in is dark), and the
  programme lifecycle's doors (W2, D-8987, D-8992, D-8993) `POST /api/programmes` (the start, behind the account gate),
  `POST /api/programmes/:slug/state` (pause works while sign-in is dark and records `flag-off`; resume, end, reopen and repair
  take the step-up) and `POST /api/programmes/:slug/coordinator` (the hand-over, behind the step-up), and its backfill door
  `POST /api/programmes/decisions` (W3, D-8990: previews the operator's private decisions file, and applies it behind the
  step-up), consult no box token
  either: the tick queues the operator's answer as system mail to the programme's coordinator in the move's own transaction,
  the secret door stores a pasted one-line value in its protected slot and ticks with "set" and when, and the last four
  characters only for a value the masker catches (at its 20-byte floor or longer, as one run), behind a step-up, the read
  answers each stored slot's name, time and asking item and never any part of a value, and the Remove door deletes one slot
  behind a step-up, and every one is session-gated when armed. They are
  registered by `registerLedgerOperatorRoutes` in `server/src/coord/ledgersRoutes.ts`, called from `server.ts`; the census reads
  that file as a lane source of its own and keeps their names in a hand-kept `LEDGER_OPERATOR_DOORS`, checked against it in both
  directions. The operator's read and cancel of a session's timers (Overlord W1a, the timers piece), `GET /api/sessions/:id/timers`
  and `POST /api/sessions/:id/timers/:timerId/cancel`, the operator's daily backstop setting (Overlord W1, the renewal readings),
  `GET` and `POST /api/continuity/renewal-backstop`, the operator's Renew now, `POST /api/sessions/:id/renew`, the Setting
  "when soft renewals happen", `GET`/`POST /api/coord/renewal-mode` (the renewal hand-offs), and the account holds' read and clear
  (Overlord W1, the renewal readings), `GET /api/continuity/account-holds` and `POST /api/continuity/account-holds/:lane/clear`
  (which records who cleared it), consult no box token either and are
  session-gated when armed; they register
  from `server/src/continuity/routes.ts` beside the session's own box-token timer doors, and the census keeps every session-gated
  door of that file in a hand-kept `CONTINUITY_SESSION_DOORS`, checked against it in both directions. The operator's private-name list doors (Overlord W2, private names B),
  `PUT /api/overlord/private-names` (the upload, which replaces the list, behind the account gate's step-up, so it refuses while
  sign-in is dark) and `GET /api/overlord/private-names` (whether a list is stored, never what is in it), consult no box token
  either and are session-gated when armed; they register from `server/src/operatorModel/nameListRoutes.ts`, which the census
  reads as a lane source of its own and checks against a hand-kept `NAME_LIST_DOORS` in both directions. The Overlord's designation doors
  (Overlord W1 designation A), `GET /api/overlord/designation` and `POST` and `DELETE /api/overlord/designate` (Start the Overlord and
  its retire), consult no box token either: each asks the account gate first, the two writes with a step-up, and runs on the
  coordination serialiser, so they are session-gated when armed and refuse `auth-off` dark. So do its two Settings doors (designation C),
  `POST /api/overlord/model` (a step-up for `fable`) and `POST /api/overlord/account-set` (a step-up for a widening). So do
  designation B's `POST /api/overlord/rebind` (a step-up) and `POST /api/overlord/restart` (a recovery, with no step-up). `GET /api/overlord/ladder`, `GET /api/overlord/readiness` (the readiness word), `GET /api/overlord/invariants` (the invariant monitor's last pass, findings and counts), `GET /api/overlord/act-head` (the act journal's signed head, a read that writes nothing),
  `POST /api/overlord/rung`, `POST /api/overlord/pause` and `POST /api/overlord/latches/:cause/clear` consult no box token and are
  session-gated when armed. A rung lowering and Pause work dark, a raise takes the account gate's step-up, and a latch clear always
  takes the step-up. Confirm the restore (authority journal C), `GET /api/overlord/restore` (the guard's state) and
  `POST /api/overlord/restore/confirm` (behind the step-up), consults no box token either and is session-gated when armed, and
  refuses `auth-off` dark. `POST /api/overlord/witness` (the console's authority witness exchange) consults no box token and
  is session-gated when armed with no step-up; it refuses `auth-off` dark. `POST /api/overlord/auto-start` (the start
  consent, §3.2.1 of the Overlord design: on behind the step-up, off and Try again with none) consults no box token either,
  is session-gated when armed, and refuses `auth-off` while sign-in is dark. The operator's reads of the chat, `GET /api/overlord/chat` (the thread) and `GET /api/overlord/chat/earlier` (an
  earlier generation's page; Overlord W1 chat), behind the account gate, consult no box token either and are session-gated when armed;
  each refuses `auth-off` dark, before any read. These doors all register from `server/src/coord/overlordRoutes.ts`
  and the census keeps their names in a hand-kept `OVERLORD_OPERATOR_DOORS`, checked against that file in both directions. The operator's decision-model doors (Overlord W2, decision model B), `GET /api/decision-model`, `POST /api/decision-model/rows/:id/arm`, `POST /api/decision-model/rows/:id/off`, `POST /api/decision-model/rows/:id/ceiling`, and `PUT` and `DELETE /api/decision-model/key`, consult no box token either and are session-gated when armed: the five writes refuse `auth-off` while sign-in is dark and ask the account gate's step-up for a widening only (arming and setting a key always; switching an armed gate off and raising a ceiling; never a narrowing, so an emergency off is one tap), and the read never answers any part of the key; they register from `server/src/coord/decisionModelRoutes.ts`, which the census reads as a lane source of its own and checks against a hand-kept `DECISION_MODEL_DOORS` in both directions. The operator's label card doors (Overlord W2, the label queue), `GET /api/labels` and `POST /api/labels/:id`, consult no box token either and are session-gated when armed: both ask the account gate with no step-up, so both refuse `auth-off` while sign-in is dark, and a label records the gate's actor; they register from `server/src/coord/labelCardRoutes.ts`, which the census reads as a lane source of its own and checks against a hand-kept `LABEL_DOORS` in both directions. The Overlord's Seen door, `POST /api/acts/:id/seen` (Overlord W2 act reads: the operator's Seen on an act, behind the account gate with no step-up, so it refuses while sign-in is dark), consults no box token either and is session-gated when armed; it registers from `server/src/coord/overlordActRoutes.ts`, beside the act read, which the census reads as a lane source of its own and checks against a hand-kept `ACT_DOORS` in both directions. The Models sheet's write door, `POST /api/models/:lane` (Revert of a class only, behind a fresh read that the fleet box ends a revert's hold by itself; the answer re-read, never inferred), consults no box token either and is session-gated when armed, its audit line naming the device; it registers from `server/src/laneModelsRoutes.ts` (the read beside it, `GET /api/models/:lane`, is in `server.ts`), which the census reads as a lane source of its own and checks against a hand-kept `MODELS_DOORS` in both directions. The approval census's read, `GET /api/approvals/census` (approvals PR 1: counts by path, state, class, thread, deny currency, programme and authority, M38 and the redacted rows, never an input), consults no box token either and is session-gated when armed; it registers from `server/src/coord/approvalCensusRoutes.ts`, which the census reads as a lane source of its own and checks against a hand-kept `APPROVAL_CENSUS_DOORS` in both directions. The door of the one-time pass over the delegation broker's unmeasured records (session helpers S2, D-8874), `GET /api/coord/delegation-backfill` (the dry run, which writes nothing) and `POST /api/coord/delegation-backfill` (the pass, which carries the dry run's count and refuses `count-changed` on any other, or its undo), consults no box token either and is session-gated when armed: the pass refuses `sign-in-unarmed` while sign-in is dark or the caller holds no session; it registers from `server/src/coord/delegationBackfillRoutes.ts`, which the census reads as a lane source of its own and checks against a hand-kept `DELEGATION_BACKFILL_DOORS` in both directions. The replay quiz's
rule door (Overlord W1a quiz record), `POST /api/continuity/quiz-runs/:id/rule` (the operator's Confirm or Discard of a recorded
run on the Shadow lanes card, behind the account gate's step-up, so it refuses while sign-in is dark), consults no box token
either and is session-gated when armed; its record door, `POST /api/continuity/quiz-runs`, is a box-token lane whose caller is
the operator's own shell on the fleet box (`overlord quiz-record`, through `ccrc-api`), and it records a run as pending only. The
weekly unattended run (`ccd-quiz-weekly.timer`, `deploy/history-quiz-unattended.mjs`) adds three box-token lanes beside it:
`POST /api/continuity/quiz-runs/:id/confirm` (`ccrc quiz-record --confirm`: the server confirms the recorded run, through the one
ruler, when the single-use key its unattended record was answered and the sha its report printed both match, and refuses, leaving
it pending, otherwise), `POST /api/continuity/quiz-status` (each tick's word and trace, which the Shadow lanes card shows and which
mails the coordinator once per week and stop word) and `POST /api/continuity/quiz-baseline/live` (the programme coordinator's Live
on a W1a lane once a confirmed baseline exists, attributed and ownership-checked). The record, confirm and status rows of
`ccrc-api` (or `overlord-api`) are the timer's, never a session's: the session hook's quiz arm refuses them, and `ccrc quiz-record` or `overlord quiz-record` (its script too),
on every session, an accident guard as the account arm is (a script file, `bash -c` with an assembled string or another
interpreter runs past it); `quiz live` stays open. The operator's
`POST /api/continuity/quiz-runs/:id/withdraw` (a wrong baseline undone, behind the account gate without a step-up, so it refuses
while sign-in is dark) consults no box token and is session-gated when armed. All six register from
`server/src/continuity/quizRoutes.ts`, which the census reads as a lane source of its own and checks against a hand-kept
`QUIZ_SESSION_DOORS` in both directions. The box-token lifecycle's `POST /api/token/claim` (EXEMPT: it authenticates by a single-use code
  the server sent over the agent link, never by the token it hands out) and `POST /api/token/rotate` (session-only,
  the console's "Rotate now") consult no box token either; they register from `server/src/token/routes.ts`, which
  the census reads as a lane source of its own and checks against `CODE_DOORS` and `TOKEN_DOORS` in both directions.
  Kit's reads, `GET /api/kit`, `GET /api/kit/drift` and `GET /api/kit/seed`, are session-gated when armed. Its writes,
  `POST /api/kit/seed`, `PUT /api/kit/layers/:scope/:key` and `PUT /api/kit/sources/:name`, ask the account gate,
  with step-up for applying the seed or widening a layer or source trust. None consults the box token. The hand run's kit
  read, `GET /api/kit/route` (Kit W3 PR B), is the one kit door that does: its one caller is `overlord run`, the operator's own
  shell on the fleet box through `ccrc-api`, so it checks the box token in its own `onRequest` and sits in `auth/gate.ts`'s
  EXEMPT table; it writes nothing. All seven register from `server/src/kit/routes.ts`, which the census checks against
  `KIT_DOOR_KEYS` in both directions, outside the coordination-write counts.
  The console sign-in doors for remote OAuth MCP services (Kit W5), `GET /api/kit/services`,
  `POST /api/kit/services/:service/sign-in`, `GET /api/kit/oauth/callback`, `POST /api/kit/services/:service/sign-in/code`,
  `POST /api/kit/services/:service/check` and `POST /api/kit/services/:service/sign-out`, are session-gated when armed and
  consult no box token. Each asks the account gate, the sign-in with a step-up and the others without one, so every door
  refuses `auth-off` while sign-in is dark; the callback's flow must be the same console session's, and it answers a 303 to
  the Kit page with a word, never its query, a refusal of its account gate included (`signin=auth-off`). None is EXEMPT. They register from `server/src/kit/oauthRoutes.ts`, which the
  census checks against a hand-kept `KIT_OAUTH_DOORS` in both directions, outside the coordination-write counts.
  The credential gateway's two doors (Kit W4), `POST /api/gateway/tools` and `POST /api/gateway/call`, are box-token
  machine lanes: a launch's MCP gateway calls them through `ccrc-api` with the box token and its launch credential, each
  checks the token in its own `onRequest` before any body is read, and both sit in `auth/gate.ts`'s EXEMPT table. A
  call is decided by one verdict (attribution, the credential against the digest ccd recorded, the kit, a hand launch's
  writes refused `hand-write-refused`, the lane, a budget) and a live pass answers through the Linear proxy's own entry,
  which keeps the key, the policy point and the journal; the `kit-gateway` Shadow lanes row keeps it recording only.
  They register from `server/src/kit/gatewayRoutes.ts`, which the census reads as a lane source of its own and counts
  among the box-token lanes.
  The Flows doors (flows design 2026-11-19 §8), the operator's flow definitions, `GET /api/flows`, `GET /api/flows/:id`,
  `GET /api/flows/:id/versions/:version`, `POST /api/flows`, `PUT /api/flows/:id/draft`, `POST /api/flows/:id/publish`
  and `DELETE /api/flows/:id`, wave 2's `PUT /api/flows/default` (the flow new programmes pin), and wave 3a's
  `GET /api/flows/:id/programmes` (the programmes on a flow and where each one is, derived from their runs on the read and
  masked by the one answer hook), are session-gated when
  armed and consult no box token: a session never writes a flow. The four reads ask no account gate, but each of the five
  writes asks it first (Kit wave 15), so every write refuses `auth-off` while sign-in is dark and `unauthenticated` without
  a session. Publish and setting the default to a flow take the step-up, Publish by the Kit ledger's carried constraint and the
  default by D-9305; a new flow, a draft, a delete and clearing the default take none. All nine register from
  `server/src/flows/routes.ts`, which the census checks against `FLOW_DOORS` in both directions, outside the
  coordination-write counts.
  Comments on a document section (native Docs reader SC1 to SC3, spec 2026-11-30 §6 to §10) have two sets of doors.
  The coordinator's three, `GET /api/programmes/:slug/doc-comments`, `POST /api/doc-comments/:id/read` and
  `POST /api/doc-comments/:id/answer`, are box-token lanes: each checks the box token first, then the caller's `byId` and
  `byUuid` against the registry, then `claimsProgramme` on the comment's programme, and a comment that is missing, another
  programme's, or one of a programme the caller no longer leads is refused 404 `comment-not-yours` with one detail. They
  consult no account gate, so they work while sign-in is dark, and each has a row in `auth/gate.ts`'s EXEMPT table. They
  register from `server/src/coord/docCommentsCoordRoutes.ts`, which the census reads as a lane source of its own, and they
  count in the lane totals. The reader's four, `GET /api/doc-comments/destination`, `POST /api/doc-comments`,
  `GET /api/doc-comments` and `POST /api/doc-comments/:id/renotify`, are session-gated behind the account gate with no
  step-up, consult no box token and have no EXEMPT row: while sign-in is dark each is refused `auth-off`, and armed with no
  session `unauthenticated`. The send and Notify write `coord.db` with no box token, one transaction each. They
  register from `server/src/coord/docCommentsRoutes.ts`, whose names the census keeps in a hand-kept
  `DOC_COMMENT_READER_DOORS`, checked against that file in both directions, and they join neither `SESSION_ONLY` nor the
  lane totals. A comment's words reach a coordinator only inside the fenced envelope of the read door, and never a log line,
  a feed row, a notice or a push.
  Pages that remember (Docs interactive pages, M1, spec 2026-12-04 §6.2) have eight doors, `GET /api/docs-page-memory`,
  `GET /api/docs-page-memory/folder`, `PUT /api/docs-page-memory`, `PUT /api/docs-page-memory/folder`,
  `GET /api/docs-page-memory/revision`, `GET /api/docs-page-memory/folder/revision`, `GET /api/docs-page-memory/list` and
  `POST /api/docs-page-memory/clear`. They are session-gated by the dark-allowed form the rank door uses and consult no
  box token: while sign-in is dark the five project doors answer, and a save records `flag-off`, and the three folder twins refuse
  `auth-off`. They register inside the docs plugin's scope, so the docs request and response policies apply to all eight,
  dark included: a navigation, a request from another site and a request without the docs marker are refused
  `foreign-request`. They register from `server/src/coord/pageMemoryRoutes.ts`, whose names the census keeps in a
  hand-kept `PAGE_MEMORY_DOORS`, checked against that file in both directions; the docs-route case admits that file for
  that path prefix only; and they join neither `SESSION_ONLY` nor the lane totals. A page's values never reach a log
  line, a feed row, a notice or a push.
  Don't assume — read the guards.
- **The dispatch cap counts ACTIVE runs** (`ACTIVE_RUN_STATES` in `shared/api.ts`: `dispatched`, `working`,
  `unknown`) — a run at `awaiting-review`/`merging`/`closing`/`planned` holds no slot, and `advance -> working`
  from an idle state is cap-checked (design 2026-09-14 §7). `run-states.test.ts` pins that every `RunState` is
  classified exactly once; never add a state without placing it.
- **Mail delivery is idle-gated, reference-based, never awaited:** what lands in a session is a one-line nudge;
  the body lives in the durable store, fetched over `GET /api/mail/:id`. On mail rows use the DELIVERY id for
  `:id` in ack/fetch — **never the mail row's own id** (two separate autoincrement sequences).
- **The mail gate's idle includes `shell`, and a stall watch backs it** (design
  `docs/superpowers/specs/2026-09-29-worker-stall-watch-design.md`). `mailTurnIdle` (`server/src/turnidle.ts`) delivers
  on live `idle`, and on `shell` — an idle main loop over a background shell — unless `$REG/mail-gate-strict` exists.
  A main-thread turn marker (`$REG/<id>.turn.json`, written by `ccd/session-hook.sh`, read by `server/src/turnmark.ts`)
  changes NO delivery under the default or strict mode — the gate never reads it there. Only under `mail-gate-busy-shadow`
  or `mail-gate-busy` does a current `working` one refuse `shell`, and on `busy` behind a current `done`/`failed` marker
  the shadow logs and `mail-gate-busy` delivers (precedence strict > busy > busy-shadow > shell).
  `sweepStalls` (its verdict the pure `server/src/coord/stall.ts`) mails a silent run worker a `stall-check:`, then its
  coordinator a `stall:`, then pushes the operator; each rung is a `run_events` observation row first — a run-less
  notice (a coordinator's, a registry row's) is keyed on its mail subject instead — so a restart never re-sends mail, and
  it never closes, reclaims or re-dispatches. Its wave-2 arms (dead, frozen, orphaned, failed, coordinator deaf, mail
  stuck, marker unreadable, and D5's `restarted`: a run worker respawned over lost background tasks is mailed a re-check
  notice at once and its coordinator one heads-up, at most one per worker on its run per 10 minutes, with no restart and no push)
  record shadow only until `stall-watch-w2-live` exists, and while `mail-disabled` stands every
  rung that would send mail holds. A provider error (`server_error`, `overloaded`) is not the `failed` arm's: the
  provider-failure ladder (`coord/providerRetry.ts`, armed by its own rule since D-9085, stopped by
  `stall-watch-disabled`, a chosen Off or Log only, and `mail-disabled`) mails any live session itself at 1, 4 and 15 min,
  asks no coordinator, and raises one operator notice per provider outage. `stall-watch-disabled`, `stall-watch-live`, `stall-watch-escalate`,
  `stall-watch-w2-live`, `mail-gate-busy-shadow` and `mail-gate-busy` arm them (no `stall-watch-live`: shadow only) and,
  like `mail-gate-strict`, have **no writer in the tree** — `single-definition/*.test.ts` pins that. A level chosen in
  Settings (`/api/coord/stall-watch`, the operator's control) overrides the arming markers, but never
  `stall-watch-disabled`, `mail-disabled` or `mail-gate-strict`; the markers still have no writer.
- **Done-fingerprint re-measures the WORKSPACE BRANCH** (`handoffCommit === branchTip`). A worker commits on its
  workspace branch, **never a separate feature branch** (a feature branch wedges every close with `stale-tip`).
  Re-measurement reads git ref files + `.prhistory` fresh, never the claim body.
  For a project whose landing conf opts in (`$REG/landing/<project>/enabled`), the fingerprint also accepts a claimed
  tip that the conflict radar's lineage carries to the live tip through clean base merges, and the landing then binds
  that live tip; anything it cannot read answers as before, or `lineage-unmeasured`.
- **One run row per wave; wave N+1 is a NEW `POST /api/runs`, not a reopen. Open wave N+1's run BEFORE closing
  wave N's** — `toId:'coordinator'` mail that carries NO `runId` resolves only over a programme that shows Active
  (`lifecycleOf`: an open run and a run ever dispatched), and the open `planned` run keeps it Active; close-first leaves
  it Idle and such mail unresolvable until the next run is dispatched. Nothing retires a programme any more (programme
  lifecycle W1, D-8983: D-51 is deleted; only a decision ends one). Mail naming a `runId` still resolves
  (`resolveCoordinator(runId)` reads that run's `claimedBy`, no program-state predicate).
- The coordinator is an ordinary fleet session running the `ccrc-coordinator` skill
  (`ccd/coordinator-skill/SKILL.md`); its twenty-five clauses are pinned VERBATIM by
  `server/test/coordinator-skill.test.ts` — a softened clause is a red suite. Pause kill-switches are FILES
  (`$REG/coordinator-paused`, `$REG/mail-disabled`). `mail-disabled` has **no writer in the tree** — touch/rm by
  hand only. `coordinator-paused` does: Build 4's whitelisted `ccd coord-pause --state on|off`, driven by
  `POST /api/coord/pause`, both raises and lowers it, so it is reachable from a phone — `routes.ts` calls the
  boundary what it now is, "convention with a speed bump".
- **The worker has a skill too** (`ccd/worker-skill/SKILL.md`, `ccrc-worker`, twenty-two clauses pinned by
  `server/test/worker-skill.test.ts`; it ships no `references/` and points at the coordinator's).
  `WORKER_KICKOFF_PREFIX` (`server/src/coord/dispatch.ts`) prefixes EVERY brief mail with the sentence that
  invokes it, so a wave brief carries WAVE SPECIFICS — plan path, task range, interfaces, deviations — never the
  standing protocol. The one exception is deliberate: the branch-discipline sentence is said in both, because a
  skill reaches a home only once its installer has run there.
- **So does the reviewer** (`ccd/reviewer-skill/SKILL.md`, `ccrc-reviewer`, eleven clauses pinned by
  `server/test/reviewer-skill.test.ts`; no `references/` of its own). A review run (design 2026-09-14) is
  dispatched by the coordinator on a verified wave-done; the reviewer reads the worker branch at one measured
  tip in its OWN worktree and mails one report; the coordinator rules. `REVIEWER_KICKOFF_PREFIX` prefixes its
  brief exactly as the worker's does. A skill reaches a home through `ccrc update`'s install spine (`_inst_skills`,
  every rostered home) — never assume a server-only deploy carried it; doctor's `skills` check measures every home
  against the shipped tree, and `overlord doctor --fix` cures it from the same tree.
- **So does the Overlord** (`ccd/overlord-skill/SKILL.md`, `ccrc-overlord`, twenty-two clauses pinned by
  `server/test/overlord-skill.test.ts`). It goes in no home: it is staged at `~/.cc-sessions/overlord-skill`, only the
  `overlord` launch profile loads it, and it acts only while the server advertises `overlord-v1`.

## Open on `main` — do NOT assume these are fixed
`MailDeliveryState` terminality: since **D-5997** (#532) `server/src/coord/store.ts` writes `mail_deliveries` in ONE
place, the private `writeDeliveries`, which owns the guard: `OUTSTANDING_STATES_SQL` or `TERMINAL_DELIVERY_SQL`, both
built by `.join` from L0 (`TERMINAL_DELIVERY_STATES` and its derived complement `OUTSTANDING_DELIVERY_STATES`,
`shared/api.ts`). Every writer delegates to it and returns what it decided — `{changed, state}` for one row
(`DeliveryWrite`), `{changed}` for a scoped bulk write (D-5998) — so no delivery-row writer returns `void`, and
`watch.ts`'s `sweepMail` consumes each answer: a refused write is logged and the step that assumed it skipped.
Pinned by `mail-hardening.test.ts`'s one-writer census, `mail-deliveries-writer.test.ts`, and two scans in
`single-definition/*.test.ts`. STILL OPEN, and do not assume otherwise: an out-of-vocabulary `state` token (the
column is described at `server/src/coord/schema.ts#@mailDeliveriesStateVocabulary`; the deploy-rollback that can reach it is argued at `server/src/coord/schema.ts#@deployRollbackOlderServer`) is LIVE to every negative-form guard and to `markAcked`,
while `dueDeliveries` and the positive-form writers treat it as not-outstanding — an asymmetry nothing has
ruled on. D-114's measured read is **LANDED, not open** — corrected 2026-09-04 (D-1441), because the paragraph
this replaces was falsified by wave 8's own commits and still read as live guidance. What is true now:
`readFileMeasured`, `readFileFromMeasured`, `readFileB64Measured` and `statMeasured` (`server/src/io.ts`)
each tell absent from unreadable, and the B64 arm tells a THIRD condition, over-cap, with the measured
size beside it. The four convenience reads — `readFile`, `readFileFrom`, `readFileB64`, `stat` — still
fold every failure to one `null`, DELIBERATELY, so an older caller keeps its exact meaning; each now
names its own collapse in `io.ts` and points at its measured sibling, and each derives from it, so no
adapter narrows a distinction it received. **`readdir` has its measured sibling too:** `readdirMeasured`.
The agent's wire no longer lies either: `absent` is a separate positive marker spread ONLY on a proven
ENOENT (`statPayload`, `agent/src/server.ts`), so EACCES answers a bare `{missing: true}` and a newer
server reads that as UNMEASURED rather than as absence (D-1396) — the sentence here previously said the
opposite. And `ReadFailure` lives in **`shared/agent-protocol.ts`**, not `server/src/io.ts`: D-1438 moved
it there so both sides declare the vocabulary once, and `single-definition/*.test.ts` pins that home
(`expect(holders).toEqual(['shared/agent-protocol.ts'])`). Read the interface, not this paragraph
(D-114, `docs/superpowers/plans/2026-08-20-fleetio-measured-read.md`). **Live build/roadmap state is NOT tracked here** — it lives in the orchestrator
task list and `docs/superpowers/plans/`, so this file never goes stale on it.
