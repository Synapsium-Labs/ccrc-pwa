# Effortless install wave 9: the terminal finish (`finish-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** `overlord setup` signs in Claude, offers GitHub, sets the git identity, adds the first project, starts the first
session and prints the console's address, in the terminal, and records each step for the first-run screen.

**Spec:** §2.5, §2.7 (command). **Depends on:** wave 1. **Collides with:** waves 2, 3, 5, 6, 8 and 10 (index, section 2). The pull
request body names `ccd/ccrc` and `ccd/install-session-hooks.sh` as Go core collisions, and `ccd/ccrc` as a Windows port
collision.

## Files

- Modify:
  - `ccd/ccrc`:
    - `cmd_setup` and its helpers `_setup_claude`, `_setup_github`, `_setup_identity`, `_setup_project`, `_setup_session`,
      `_setup_address` and `_setup_record`;
    - `_ccrc_session_refuse`, the two session tests of `_ccrc_operator_only` (inside a Claude Code session, inside a `cc-*`
      pane) factored out so both use them; `_ccrc_operator_only` keeps its terminal test;
    - the verb table and help;
    - `_inst_dirs` creates `CCRC_PROJECTS_ROOT` when absent.
  - The deny and refusal lists:
    - `shared/api.ts`: `ACCOUNT_DENY_RULES` and `childDenyRules` gain `setup` under both names;
    - `ccd/install-session-hooks.sh`: the bash twins of both lists gain the same rows;
    - `ccd/session-hook.sh`'s account arm;
    - `server/src/coord/approvalguard.ts`;
    - the refusal cases in `account-deny.test.ts`, `session-hook-account-deny.test.ts` and `approvalguard.test.ts` (no
      `must-refuse` fixture file exists; the cases live in the tests);
    - `install-session-hooks.test.ts` and `account-deny.test.ts` hold the twins equal to the TypeScript lists;
    - `CLAUDE.md`'s account bullet names `setup`.
- Create:
  - `server/test/ccrc-setup.test.ts`;
  - `server/test/fixtures/stub-claude/claude`;
  - `server/test/fixtures/stub-claude/install-claude.sh`.

## Interfaces

- `ccrc setup [--claude|--github|--project|--session] [--yes]`. With no step flag it runs every step in order, and a step
  already done is reported and skipped. It refuses through `_ccrc_session_refuse` only: inside a Claude Code session or a
  `cc-*` pane. It does not refuse without a terminal: it then writes `skipped` for each step not done, prints
  `overlord setup` as the remedy, and exits 0.
- **Claude.**
  - The account is the roster's first `homeAble` row (`claude` on a fresh box), with its config home and launcher read from
    the roster.
  - The step measures with `<launcher> auth status --json` under `CLAUDE_CONFIG_DIR=<home>`: `loggedIn` true means
    `already`.
  - Otherwise it runs `env -u CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CONFIG_DIR=<home> <launcher> auth login --claudeai` on the
    terminal, re-measures, and offers one retry.
  - After a sign-in it runs the seed step for the row in a subshell, `( _acct_seed --id <id> )`. The seed op accepts the
    upstream row: `deploy/account-op.mjs`'s `seedPathsOf` maps it to `$HOME/.claude.json` and copies no trust. A refusal is
    printed and does not stop setup.
  - It writes no roster row (D-9449).
- **GitHub.**
  - `gh auth status --hostname github.com` succeeding means `already`.
  - Otherwise it asks "Sign in to GitHub now? [Y/n]". Yes runs `gh auth login --web --hostname github.com --git-protocol
    https`, then `gh auth setup-git`. No records `skipped`.
- **Git identity.** It acts only when `git config --global user.email` is empty. In this order:
  - When `CCRC_SETUP_GIT_NAME` and `CCRC_SETUP_GIT_EMAIL` are both set and non-empty, they are used, with or without a
    terminal. This is the seam for a run with no terminal (the bootstrap's `--yes` path and the proof's fallback legs).
  - With GitHub signed in, the name comes from `gh api user` (`name` or `login`) and the email is
    `<id>+<login>@users.noreply.github.com`.
  - Otherwise, on a terminal, it asks "Your name for git commits:" and then "Your email for git commits:", in that order.
  - Both are written with `git config --global`, and only both together.
  - **An empty answer** to either prompt writes neither: setup prints `git config --global user.name "…"` and
    `git config --global user.email "…"` as the remedy and goes on to the project. With no terminal and no seam, the
    step writes nothing and prints the same remedy. Doctor's `git_email` stays a FAIL until the identity is set, so the
    final doctor names it.
- **Project.**
  - The question is "Repository URL (Enter for an empty project):".
  - A GitHub URL is normalised to one of the two shapes `ccd project-add` accepts, `https://github.com/<o>/<r>.git` or
    `git@github.com:<o>/<r>.git`. A trailing slash is dropped and `.git` is added when missing, for both forms; the
    `git@` form stays `git@` (it is not rewritten to https). The name defaults to `<r>`. An empty answer asks for a name,
    default `first-project`.
  - It runs `ccd project-add`. A non-GitHub URL is explained and asked again.
  - A clone failure while GitHub is `skipped` offers the GitHub step, then asks the question again. A project that already
    exists is offered as the choice.
- **Session.** It runs `ccd enable <wrapper> <project>`, then waits up to `CCRC_SETUP_SESSION_WAIT_S` seconds (default 30,
  the test seam) for the registry row to show a live pane. The record holds the session id.
- **Address.**
  - It prints `Console: http://127.0.0.1:<port>/`, with the port from `ccrc.env`'s `CCRC_PORT` (default 7788).
  - When `SSH_CONNECTION` is set, or on Linux with neither `DISPLAY` nor `WAYLAND_DISPLAY`, it also prints
    `ssh -L <port>:127.0.0.1:<port> <user>@<hostname>` as the command to run on the person's own machine.
  - Otherwise it opens the console with `xdg-open` or `open`.
- **The setup record.** `~/.ccrc/setup.json` has one writer, `_setup_record`, which writes atomically. Its contract, which
  wave 10 reads:

  ```json
  {"version":1,
   "claude":{"state":"signed-in|already|skipped|failed","at":1796000000000},
   "github":{"state":"signed-in|already|skipped|failed","at":1796000000000},
   "project":{"name":"first-project","at":1796000000000} | null,
   "session":{"id":"claude-first-project","at":1796000000000} | null}
  ```

- **The stub `claude`** (bash):
  - `--version` prints `2.0.0 (Claude Code)`.
  - `auth status --json` prints `{"loggedIn":true|false}` from a marker in `$CLAUDE_CONFIG_DIR`.
  - `auth login` prints a stub URL, reads one line from `/dev/tty` and writes the marker.
  - Anything else prints a banner and sleeps, so a pane stays alive.
- **`install-claude.sh`** places the stub at `~/.local/bin/claude`.

## Steps

- [ ] **Step 1: Red tests** (`ccrc-setup.test.ts`, the install fixture's healthy box plus the stub `claude`, a contained `gh`
  stub, real `ccd project-add --empty` in the fixture HOME, the `systemctl` recorder for `enable`, and
  `CCRC_SETUP_SESSION_WAIT_S=1`), driven through node-pty:
  - **Claude.** Already signed in: skipped and recorded `already`. Not signed in: `auth login` on the terminal, recorded
    `signed-in`, and the seed step ran for the row.
  - **GitHub skipped, private repo.** The clone fails; the GitHub step is offered, then the question again.
  - **URL forms.** `https://github.com/o/r` and `https://github.com/o/r/` normalise to `https://github.com/o/r.git`;
    `git@github.com:o/r` and `git@github.com:o/r/` normalise to `git@github.com:o/r.git`. Each normalised form is passed
    to `ccd project-add`, which accepts it (the `ccd` recorder or the real verb in the fixture HOME). `https://gitlab.com/o/r`
    is refused with the reason and asked again.
  - **Empty project.** It is added.
  - **Session.** `ccd enable claude first-project` is recorded. With no live pane, the wait ends after the seam's bound and
    the step is recorded with no session.
  - **Address.** The address is printed. With `SSH_CONNECTION` set, the `ssh -L` line is printed.
  - **Git identity.** Taken from the `gh api user` stub, or asked (name first, then email). It is written only when
    absent. An empty answer to either prompt writes neither and prints the remedy.
  - **The identity seam.** With no terminal and both `CCRC_SETUP_GIT_NAME` and `CCRC_SETUP_GIT_EMAIL` set,
    `git config --global user.email` reads the seam's value afterwards. With one of them empty, nothing is written.
  - **No terminal.** Every step is recorded `skipped`, exit 0, and nothing else changes (the identity seam unset).
  - **Refusal.** `CLAUDECODE=1` refuses.
  - **Interruption.** Ctrl-C after the project step leaves a record with the project. A re-run starts at the session.
  - **Projects root.** `_inst_dirs` creates it.
- [ ] **Step 2: Red tests — the guards.**
  - Refusal cases for `ccrc setup` and `overlord setup`, with and without flags, in:
    - `account-deny.test.ts` (the deny rules);
    - `session-hook-account-deny.test.ts` (the hook's account arm);
    - `approvalguard.test.ts` (the classifier).
  - The twins in `ccd/install-session-hooks.sh` carry the same rows; `install-session-hooks.test.ts` and
    `account-deny.test.ts` go red until they do.
  - `_ccrc_operator_only` still refuses without a terminal (its existing cases stay green after the factoring).
  - Mutation: drop the row and those cases go red.
- [ ] **Step 3: Implement**, run `ccrc-setup`, `account-deny`, `session-hook-account-deny`, `install-session-hooks`,
  `approvalguard*` and the install family. Commit.
