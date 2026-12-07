# effortless-install, wave 9 (`finish-1`): the terminal finish

What the ledger should learn from wave 9 (run 5123). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w09-terminal-finish.md`, with the index's Global
  constraints. Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md` §2.1, §2.5 and §2.7.
- **Built:** `ccrc setup` and `overlord setup`, the terminal finish. It signs Claude in, signs GitHub in when asked, sets
  the git identity, adds the first project, starts the first session and prints the console's address. It records each
  step in `~/.ccrc/setup.json` through one writer, `_setup_record`, atomically (a temp file, then a move). A re-run
  reports a step already done and skips it. The record shape and the exit codes match the plan's Interfaces, because wave
  10 reads the record and wave 8 calls the verb.
- **Where it lives:** the body is a new sibling script, `ccd/ccrc-setup`, which sources `ccd/ccrc` for its helpers.
  `ccd/ccrc` gains only four things:
  - the verb row, which runs the script;
  - two help lines;
  - `_ccrc_session_refuse`, the two session tests factored out of `_ccrc_operator_only`, which still calls it;
  - `_inst_dirs` creating the projects root named by `ccrc.env` when it is absent. A root that is a dangling link, or a
    path that is not absolute (relative or `~`), gets one WARN naming it, and nothing is created (review round 1, F2
    and m8). The first build skipped a dangling link silently; its commit message's claim of a warning did not hold.
- **Terminal:** every question reads `/dev/tty`, never stdin. "Has a terminal" means `/dev/tty` opens and is a terminal,
  not a test of stdin. A pty case with a pipe on stdin proves that setup consumes nothing from stdin. Without a terminal,
  setup records `skipped` for each sign-in step not done, prints `overlord setup` as the remedy and exits 0. The two
  refusals stay: inside a Claude Code session and inside a `cc-*` pane.
- **Stdin closed:** once its refusals and the terminal probe have run, setup closes its own stdin, so no command it runs
  can read the rest of a piped bootstrap (final review).
- **End of input:** end of input at a question stops that step. Setup prints the remedy and goes on; it never loops and
  never takes end of input as yes (fix round 1 of the task review).
- **Guards:** `ccrc setup` and `overlord setup` are the operator's, like the account verbs:
  - the approval classifier marks them forbidden;
  - both deny lists carry them, with their bash twins in `ccd/install-session-hooks.sh`, so the child and account lists
    now overlap by exactly these two rules, and the account-deny suite pins that overlap;
  - the session hook's account arm refuses the verb (plain, flagged, quoted, path-qualified and `$VAR` forms);
  - the classifier and the hook also refuse a direct run of the script by its name, in any path or after a shell; the
    account deny list carries its three literal forms (`bash ccd/ccrc-setup`, `bash ./ccd/ccrc-setup`,
    `./ccd/ccrc-setup`).
- **Refusal order:** factoring `_ccrc_session_refuse` out of `_ccrc_operator_only` moved its pane test before its stdin
  test. A piped run inside a `cc-*` pane now gets the pane message, and a run with no terminal asks tmux (bounded at
  2 s) before it refuses. Both still refuse.
- **Guard rows refuse prose too:** like the account rows, the new rows refuse any Bash text that names `ccrc setup` or
  `overlord setup`, a commit message or a mail body included. The coordinator accepted this breadth as the account
  family's (review round 1, F5, call 3729), and must-allow cases pin the forms that stay open (`npm run setup`,
  `cd ccrc && npm run setup`, `cat docs/foo-setup.md`, `git log --grep setup`). Waves 8 and 10 write such text through a
  file.
- **The setup record's null:** `null` on `claude` or `github` means "this step has not run", which is not `skipped` (the
  person chose to skip). `--project` or `--session` on a fresh box writes them so, and a case pins it. The coordinator
  amends the wave file's Interfaces to `{state, at} | null` on both, on the ledger pull request (call 3728).
- **The session step reads `ccd ls`:** `ccd` has no machine-readable read of one session's state, so setup parses the
  `ccd ls` table (the STATE column and its `running` word). A case beside `cmd_ls` pins both, and `cmd_ls`'s comment
  names the parse. One setup case runs the real `ccd enable` and `ccd ls` with the systemctl recorder. The other session
  cases use a front that answers `enable` and `ls` itself, which departs from the wave file's Step 1 test method.

  Mutants were measured red for each guard row and then restored.
- **Deviation defined here**, for the coordinator's ledger pull request to copy into the index's "Deviations found"
  section (the coordinator's ruling of 2026-12-06: a feature branch does not edit the index):

  - **D-9454** (`setup-body-in-a-sibling-script`) — the setup body lives in a new sibling script, `ccd/ccrc-setup`,
    which sources `ccd/ccrc`, because in `ccd/ccrc` it would pass the growth check's per-change limit; `ccd/ccrc` keeps
    only the verb row, two help lines, the factored session refusal and the projects root in `_inst_dirs`, and the guards
    also refuse a direct run of the script by its name (coordinator's ruling of 2026-12-06).
- **Known limits:**
  - the direct-run rows do not see the script run through `source` or `.`, or behind a wrapper such as `timeout`, `sudo`
    or `xargs`. They are accident guards, as the account rows are. The script's own session refusal (a Claude Code
    session, a `cc-*` pane) stops every launch form;
  - the choice of an existing project and `--yes` have no case of their own;
  - the guard rows refuse these prose forms on every fleet session: a recursive grep naming the verb, an inline commit
    message or PR body naming it, a `$VAR setup` beside either command name (`make -C ccrc && $MAKE setup`), and a syntax
    check of the script (`bash -n ccd/ccrc-setup`);
  - the Claude launcher is taken as `~/.local/bin/<id>` for the roster's first home-able row (`ccd`'s own launcher
    rule), not read from the row's `exec`, which departs from the plan's "launcher read from the roster";
  - the existing-project list reads `CCRC_PROJECTS_ROOT` from `ccrc.env`, as the server does, while `ccd`'s root is
    `$HOME/projects`; they agree on a default box.
- **Follow-ups** (review round 1, not this wave's):
  - m6: a typed URL or name that collides with an existing project gets `project exists` and is asked again, without
    the existing project offered at that point (the up-front list offers it);
  - m9: `--session` alone trusts the record. An empty Claude record runs `ccd enable` unmeasured, and a recorded
    `skipped` refuses even after the person has signed in since;
  - m12: the graphify idempotency case (`ccrc-install-graphify.test.ts`, "is idempotent: a second run finds nothing left
    to remove") runs at about 19.4 s against the 20 s default, on `main` too. It should open with `itInstalls(2)` and
    join the converted list in `ccrc-install-tree.test.ts`, which another wave held during this round.
- **For wave 8's brief** (the coordinator carries them): setup refuses with exit 1 when the Node it calls is not on PATH
  (m3, the Node resolver), and `ccd project-add` always adds under `$HOME/projects`, while setup lists under
  `CCRC_PROJECTS_ROOT` (m8's first half).
- **Hook refusals during the build:** four, each reported to the coordinator and never rerouted:
  - a search naming the release verbs;
  - a search naming the replay quiz's record script, which happened twice: once in the main session and once in the
    implementing subagent;
  - a listing of a fixture home's session registry, by the test-writing subagent. That subagent then took the same
    measurement through a throwaway probe test. This was reported as a slip; the probe read the fixture home only and was
    deleted;
  - a search by the final reviewer naming the replay quiz's record script.
- **Go core and Windows collisions to name:** `ccd/ccrc` (also the Windows port), `ccd/ccrc-setup` beside it, and
  `ccd/install-session-hooks.sh` (the deny twins).
