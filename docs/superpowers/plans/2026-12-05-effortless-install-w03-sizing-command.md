# Effortless install wave 3: sizing for installed boxes (`sizing-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** `overlord sizing` shows what sizing would set on this box, and `overlord sizing apply` adopts it; an installed box
is unchanged by any update until its operator applies.

**Spec:** §2.6, §5. **Depends on:** wave 2. **Collides with:** waves 2, 5, 6, 8, 9 and 10 (index, section 2). The pull
request body names `ccd/ccrc` and `ccd/install-session-hooks.sh` as Go core collisions, and `ccd/ccrc` as a Windows port
collision.

## Files

- Modify:
  - `ccd/ccrc`: `cmd_sizing`, the verb table and help;
  - `server/src/coord/approvalguard.ts`: the forbidden row beside `ccrc update, rollback or rollout`;
  - `shared/api.ts`: `childDenyRules`, the same heads as `update`;
  - `ccd/install-session-hooks.sh`: the bash twin of `childDenyRules` gains the same rows;
  - `CLAUDE.md`: the SAFETY list gains `sizing apply`.
- Create: `server/test/ccrc-sizing.test.ts`.
- Tests that change: `approvalguard.test.ts`, `install-session-hooks.test.ts` (it holds the twin equal to the TypeScript
  list), `server/test/fixtures/account-deny/must-allow.json`.

## Interfaces

- `ccrc sizing` (and `overlord sizing`) prints one row per applicable key: the key, the value now, its source, the derived
  value and the term. Exit 0. A `--json` flag prints the same rows as JSON. It is read-only and any session may run it.
- `ccrc sizing apply`:
  - It is operator-only (`_ccrc_operator_only "sizing apply"`), so it refuses without a terminal too.
  - It writes `sized.env` through `"${CCRC_NODE:-node}" deploy/sizing-op.mjs write` and prints each changed key's from,
    to and why.
  - It re-renders only through the existing apply paths: `_inst_slice_limits` and `_inst_graph_service`, then
    `systemctl --user daemon-reload` (Linux).
  - It restarts nothing. Pane scopes take the new values at the cap-scopes timer's next pass, for scopes it has not yet
    capped.

## Steps

- [ ] **Step 1: Red test — an installed box is unchanged by an update.** Install the fixture box from a tree that predates
  `_inst_sizing` (planted `~/.ccrc/installed`, no `sized.env`). Snapshot `ccrc settings --json`. Run the update spine of the
  new tree, and assert the snapshot is byte-identical and `sized.env` is absent.
- [ ] **Step 2: Red test — `sizing apply`.** `sizing apply` refuses without a terminal, so every case drives it through
  node-pty: spawn `bash <tree>/ccd/ccrc sizing apply` with `pty.spawn` under the fixture HOME's environment, read the
  output until the process exits, and assert on that output and the exit code. Wave 3 builds this itself; it depends on no
  helper from another wave.
  - On the same box: the values move to `from sized`, the slice drop-in is re-rendered, `daemon-reload` is called once (the
    `systemctl` recorder), and no `restart` or `try-restart` is recorded.
  - Refused with `CLAUDECODE=1`.
  - A pinned key in `ccrc.env` keeps its value and `from file`.
- [ ] **Step 3: Implement `cmd_sizing`**, the verb row and the forbidden rows.
  - In `approvalguard.test.ts`, add refusal cases for `ccrc sizing apply` and `overlord sizing apply`. Add an allowed case
    for bare `ccrc sizing` there too, and in `server/test/fixtures/account-deny/must-allow.json`.
  - Add the same rows to the bash twin in `ccd/install-session-hooks.sh`; `install-session-hooks.test.ts`'s equality case
    goes red until both sides carry them.
  - Mutation: delete the forbidden row and the refusal cases go red.
- [ ] **Step 4: Run** `ccrc-sizing`, `approvalguard*`, `account-deny`, `install-session-hooks`, and every suite that reads
  `CLAUDE.md` (find them with `grep -l CLAUDE.md server/test/*.ts`). Commit. The pull request body names `ccd/ccrc` and
  `ccd/install-session-hooks.sh` as Go core collisions, and `ccd/ccrc` as a Windows port collision.
