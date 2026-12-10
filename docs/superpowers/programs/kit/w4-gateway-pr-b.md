# Kit wave 13: the credential gateway, PR B (the fleet side)

**Task note** · 2026-12-02 · Run 4658 · Plan: `docs/superpowers/plans/2026-12-02-kit-w4-gateway.md` (Tasks 8 to 12, PR B's
decisions, D-9250 to D-9253) · PR A's note: `docs/superpowers/programs/kit/w4-gateway.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (§5, §9, §10)

## In short

A session launched with a live kit, or a person's `ccrc run`, can now reach Linear through ccrc's gateway with no Linear key on
the fleet box. ccd mints one random launch credential at each live launch and records its sha256 beside the pin. The `ccrc`
package carries a small MCP server, `ccrc-mcp`, which lists and calls the gateway's tools through `ccrc-api`. The client reads
the launch's value and sends it only as the credential header. No fleet session's own tools may read the value, write the record
or run the client's gateway rows. A hand run (`ccrc run`) is the person's own session: the session hook runs there but finds no
fleet session and refuses nothing, and no account deny file is passed, so its value is guarded by its file mode alone (§4). A kit names Linear by adding the built-in package `ccrc-linear` to a layer.

What a launch credential is, plainly: attribution and an accident guard on one Unix user. Any process of that user can read
another's files and environment, so it is no wall against a session that goes looking. It makes a cross-session use impossible
by accident, ties every gateway call to one launch rather than to a name any session can type, and is the shape the enterprise
edition's per-user isolation makes a real boundary.

Every switch stays Shadow: the **Kit gateway** row (PR A) is Shadow, so a call is recorded and never answered until the
operator sets it Live (§6).

## 1. What was built

| Task | What | Where |
|---|---|---|
| 8 | The mint: 32 random bytes, base64url, to `kit/cred/<id>` under the registry (0700/0600, temp file then rename), and `v=1 digest=<sha256> at=<epoch>` to `<id>.launchcred` beside the pin; a hand run's record in `kit/run/hand-<12 hex>.launchcred` with the route's `entries=`. A failed write refuses `launch-credential-unwritten`. `_reg_purge` and `kit-run`'s sweep take stale pairs | `ccd/ccd` (`_kit_cred_mint`, `_kit_spawn_compose`, `cmd_kit_run`, `_reg_purge`), `shared/kit.ts`, `pwa/src/kit/kitWords.ts` |
| 8 | The record parity: ccd's record lines and hand id held to `parseLaunchRecordLine` and `HAND_LAUNCH_ID_RE` | `server/test/launch-record-parity.test.ts` |
| 9 | No fleet session reads the value or writes the record: the deny file's Read and Edit rules, the installer's copy, the hook's account arm for every fleet caller (a hand run is the person's own session, §4) | `shared/api.ts` (two strings in existing lines), `ccd/install-session-hooks.sh`, `ccd/session-hook.sh`, `CLAUDE.md` |
| 10 | The built-in service package `ccrc-linear` in a role or project layer; ccd composes no directory for it; the Overlord takes it; the layer picker offers it as a gateway service | `server/src/kit/decideKit.ts`, `driftOf.ts`, `shared/gateway.ts`, `ccd/ccd` (`KIT_SERVICE_ENTRIES`), `pwa/src/kit/` |
| 11 | `ccrc-mcp` (MCP over stdio, no dependency), the package's `.mcp.json`, the client's `gateway tools` and `gateway call` rows, and the hook rows that refuse those rows on a session's own Bash | `ccd/kit/ccrc-mcp.mjs`, `ccd/lib/kit-ccrc.json`, `ccd/ccrc`, `ccd/ccrc-api`, `ccd/session-hook.sh` |
| 12 | The rig measurement of Claude Code's leg (§5) | `server/test/delegation-rig/scenarios-overlord/kit-w4-gateway-linear.json` |

## 2. The carried items

| Item | Decided or done | Held by |
|---|---|---|
| A1 (review 4650) | The gateway reads a fleet pin as naming the service only when the pin is `live` and its record is `ok` or a bare lane word; else `kit-lacks-service`. A shadow, kit-less or refused launch writes no credential | `gateway-verdict.test.ts`, `gateway-routes.test.ts`, `ccd-launch-credential.test.ts` (each measured red with its check removed) |
| m5 (review 4650) | ccd removes a hand run's value and record when the run ends (`kit-run` runs the launcher as a child with an exit trap); the sweep takes what a killed run left after 8 days; the server does not age by `at`. The terminal behaves as before (the coordinator's condition) | `ccd-launch-credential.test.ts`: a SIGTERM to `kit-run` alone reaches the launcher, the exit status is the launcher's (7 gives 7), a launcher killed by SIGKILL still has its pair removed, the launcher's process group is `kit-run`'s, its input is the terminal's, SIGINT is not ignored in it (Linux only) |
| m-a (review 4657) | The single-definition control plants a real file and runs the holder scan on it | `single-definition/kit-gateway.test.ts` |
| m-b | The unknown-service call sends no credential, so the title's order claim is tested | `gateway-routes.test.ts` |
| m-c | The confirm-lines length tautology is replaced by a check that fails when the extra line is dropped | `shadow-lanes-section.test.tsx` |
| m-d | The budget is charged on the gateway's own pass, before the Linear entry answers, so a call the entry then refuses (`bad-field`, `linear-unavailable`, a Linear rate refusal) still costs one. The test title reads "a call the gateway refused charges no budget", and the doors' limiter comment says so. PR A's note §3 (the "charges only a pass" row) should read the same; this note carries the correction, since PR B does not edit PR A's note | `gateway-routes.test.ts`, `gatewayRoutes.ts` |
| m-e | `shared/kit.ts`'s header and the grammar comment name `parseKitEntries` | words |
| m-f | ccd's hand id class and its mint expression are tied to `HAND_LAUNCH_ID_RE`, and the one-owner guard matches either spelling of the class | `launch-record-parity.test.ts`, `single-definition/kit-gateway.test.ts` |
| m-g | The shadow verdict's `would` is `'pass' \| CheckedWord`, which cannot hold `gateway-budget` or `gateway-shadow` | the type check |
| F1 (review 4641) | Closed: after a `cd` into `~/.ccrc`, a `find` with no path (`find -delete`, `find -mindepth 1 -delete`) | `session-hook-kit-store-parent.test.ts`, 3 rows per caller |
| F2 | Closed: an `xargs` writer after a `find .` (`| xargs rm -rf`, `-print0 | xargs -0`, `xargs -a`) | 5 rows per caller |
| F3 | Closed: `tar -x … -C .` and `unzip … -d .`, and the forms with no target | 4 rows per caller |
| F4 | Closed, for `~/.ccrc` and `~/.cc-sessions`: `cd -- <dir>` and `cd <dir>/.` | 6 rows per caller |
| F5 | Closed: an option word after the destination (`cp /srv/pkg . -r`, `rsync /srv/empty/ . -a --delete`) | 3 rows per caller |
| F6 | Pinned: the registry's `&>` row (`cp x ~/.cc-sessions &> log`) | 1 row per caller |
| F7 | Correction to wave 6's note (`w3-launch-reads.md` §6): the A8 `TOKEN_DETAIL` follow-up list has six private copies, not five; the sixth is `server/src/coord/docCommentsCoordRoutes.ts` | this note |
| F8 | Correction to wave 6's note (the F3 row): "4 `&>` rows per caller" is 3 `&>` rows, plus one among the cd rows | this note |
| F9 | The `kit-run` under-HOME row runs ccd from outside the fixture home, so it goes red with the workdir read reverted on any bash, whether an empty `cd` fails or is a no-op; the comment says exactly that | `ccd-kit-run.test.ts` |

Every refusing row above is run for four callers (a top-level session, its subagent, a child, a child's subagent); the
credential rows for six (a coordinator and its subagent too). Each group was measured red with its piece reverted, and the
must-allow corpus (`server/test/fixtures/account-deny/must-allow.json`, eight new open rows) stays open.

## 3. Departures from the plan

| D | Plan said | Built | Why |
|---|---|---|---|
| D-9250 | `launch-credential-unwritten` joins the launch and record words | It is also a lane word | A failed write is a fact of the box at that moment: the next spawn tries again instead of the pin refusing for good |
| D-9250 | — | At a first launch the mint sits after the compose and before the pin; a pin that cannot be written takes the pair back | One record word path for every failure |
| D-9250 | — | A live pin's spawn removes the last pair before any check | A relaunch refused before the mint would otherwise leave the old credential valid (measured red without it) |
| D-9251 | `kit-run` execs the launcher | It runs it as a child, with an exit trap and forwarded SIGTERM and SIGHUP | m5: the credential ends with the run; the terminal's behaviour is pinned by tests |
| D-9252 | One string in `shared/api.ts` | Two, each inside an existing line | The record's write rule (the coordinator's yes): a session could overwrite a peer's record |
| D-9252 | Refuse reads naming the value file | Also reads that reach it without naming it | A recursive `grep`/`rg` and the Grep tool on the registry or its `kit` directory; one open test row moved to `kit/ccrc` |
| D-9253 | — | The service entry carries `builtin: false`; ccd holds `KIT_SERVICE_ENTRIES`, held equal to `GATEWAY_SERVICES` | The digest flag stays `ccrc`'s alone on every reader; ccd cannot import the table |
| D-9253 | `ccrc-mcp` learns its launch from `ccrc-api whoami` | The client resolves the launch and reads the value; `ccrc-mcp` never touches it | One reader of the value |
| D-9253 | The rig runs the whole chain and scans the fleet tree for the key | The rig measures Claude Code's leg with a stub client; the server leg is `ccrc-mcp.test.ts`'s and the gateway tests'; the key scan is `ccrc-mcp.test.ts`'s (§5, fix round 1) | The rig has no loopback ccrc server, and its run holds no Linear key to scan for; see §5 |

## 4. What stays open (the accident guard's named limits)

After a `cd` into `~/.ccrc`: an `xargs` that runs its writer through a shell (`xargs sh -c …`), a `-C.` or `-d.` glued to the
dot, and an option word after a redirection that follows the destination are not read as writes into it. For the credential
value (corrected in fix round 1, review 4677 F8): after a `cd` into `~/.cc-sessions` or its `kit`, a `grep -r` or `rg` with no
path or of a relative directory such as `kit`, and a `find`; a `find` of `~/.cc-sessions` itself with any reading `-exec`
(`cat`, `head`) or piped into `xargs cat`, which recurses into `kit/cred` (corrected again in fix round 2, review 4683 B1: no
credential row reads a `find`; a `find` of `~/.cc-sessions/kit` with a reading `-exec` is refused, but by the kit package's write
arm, as a find naming the package, and piped into `xargs cat` it is open); `egrep -r`, `fgrep -r`, `ack` and `ag`; a glob or brace in the grep root (`ki?`,
`{kit,run}`); a recursive `grep` of an ancestor above the registry (`~`, the home path, `/`); an archive or copy of the whole
registry; and a `..` climb. As everywhere in the account arm: `bash -c` with an assembled string, another interpreter or a script
file runs past it. CLAUDE.md's account bullet names these.

**A hand run is not a fleet session** (review 4677 F3, 4683 B4). `ccrc run` starts the person's own Claude Code in their
terminal. Its settings file merges the ccrc package's hooks, so the session hook does run, but it finds no `cc-*` pane and no
registry row, so it exits at its session-id gate and refuses nothing; and no account deny file is passed, before this wave and
after it. So nothing refuses its tools a read of its own value or a `ccrc-api gateway` row. Its value is guarded by its file mode alone (0600, the person's own Unix user): attribution
and an accident guard, as everywhere here. What bounds it: the model runs without the bypass flag, so the person answers its
prompts; a hand launch's gateway calls may only read (`hand-write-refused`); and the pair is removed when the run ends.

A `kit-run` killed by SIGKILL leaves its pair until the next hand run's sweep takes it after 8 days. A `kit/cred` that is itself a
link is followed by the mint's `mkdir -p`, as the composer's writes already are; no session may write there.

Two more, named rather than changed (review 4677 F5 and F6). F5, as review 4683 B6 measured it: `kit-run` sets its TERM and HUP
traps before it enters the workdir and starts the launcher, so a TERM or HUP in that span is forwarded to nothing and `kit-run`
then starts the launcher as though no signal came (under the old `exec` the signal ended the run before any launcher started).
The traps read `KIT_RUN_PID`, so since fix round 2 `kit-run` clears it (and `KIT_RUN_SIG`) before setting them: a value
exported in the person's environment can no longer aim a signal in that span at an unrelated process. F6: the 8-day sweep keys on the value file's age, set
once at the mint, and nothing tells a killed run from a live one, so a hand run still open after 8 days loses its value and
record the next time any `ccrc run` starts, and its gateway calls are then refused `launch-credential-missing` until it is
started again. Touching the value file while `kit-run` lives would need a timer in its wait loop, which wakes only on signals,
so both stay named limits.

## 5. The rig measurement (Task 12)

The scenario `kit-w4-gateway-linear` (held by `delegation-rig-w0.test.ts`: `check-scenario` passes, and its staged launch holds
`bin/ccrc-mcp.mjs` and the `.mcp.json` entry) loads the staged `ccrc` package with `--plugin-dir` and `--setting-sources
project,local`, as ccd's live arm does. A stub client stands at the fixture home's `~/.local/bin/ccrc-api`, ccrc-mcp's default
path, and logs its argv, never a credential. The scripted model calls the Linear issue tool, then ends.

Run once by hand on Claude Code 2.1.334 (2026-12-02), in the rig's fixture home and private tmux server, against the mock API:
- Claude Code connected the package's tool server `plugin:ccrc:ccrc` over stdio, with tools.
- The model's tools request offered `mcp__plugin_ccrc_ccrc__linear_issue`: that is how Claude Code names a tool of a
  `--plugin-dir` package's server.
- The tool call completed, and the stub's log holds exactly `gateway tools`, then `gateway call --service linear --tool
  linear_issue --json -` (the input rides stdin).
- The model's next request carried the stub's mock issue in its tool result, and the run reached its last label.

Not measured here, and why: the rig has no loopback ccrc server, so the credential's check, the kit check, the refusal words,
the absence of the value from every frame and a second launch's refusal of the first credential are measured by
`ccrc-mcp.test.ts` (a real `ccrc-mcp` process, the real `ccrc-api` and a real loopback server with a mock Linear fetch) and the
gateway's own tests.

**The key scan** (fix round 1, review 4677 F2; tightened in fix round 2, review 4683 A3 to A5; `ccrc-mcp.test.ts`, "Task 12: …
the fleet side holds no copy of the Linear key"). Its fixture HOME stands for both boxes. After a fleet call and a hand call that
both reached the Linear stand-in, each with the fixture key in its recorded authorization, the test searches for the whole key,
as text, in every regular file present in that HOME after the run outside the server's slot store (`~/.ccrc/linear/`, the one
place the key may be): the registry with its credential values, digest records and pins, the rest of `~/.ccrc`, the client's
home and its logs (curl's argv log). It also searches every MCP frame and the tool server's stderr. It first proves the slot
store itself holds the key, so the scan can see it, and a control plants copies in the registry, beside the client and under
`~/.ccrc` outside the slot store, and finds all three. What it does not see: a truncated, base64 or hex copy, a file behind a
link, the client's per-call temp file under TMPDIR (outside the HOME, removed by its own exit trap), and a Claude Code
transcript. No Claude Code runs in that test, and the rig's run, which has transcripts, holds no Linear key
anywhere (its client is a stub), so a scan there would be vacuous. On a real fleet box the operator's §6 check (c) is the same
question asked of the box itself.

## 6. How the operator arms it (one item)

1. Open the Kit page. In the plain role's layer, add **ccrc-linear (gateway service)** and save.
2. Open Settings, Shadow lanes, and set **Kit gateway** to **Live**. Read its confirm: the gateway line on the Kit page is the
   shadow record to read first, and the credential sentence says what the credential is and is not.
3. On the fleet box, in a project directory, run `ccrc run` and ask Claude to read one Linear issue by its id.
4. The checkpoint is met when (a) Claude's answer carries the issue, (b) the Kit page's gateway line shows that call passed, in
   live, for the hand launch's id (`hand-` and 12 hex), and (c) the fleet box holds no `~/.ccrc/linear/` and no Linear key file. A
   read writes no Linear journal row (the journal records writes only, and a hand launch may only read). To undo: set **Kit
   gateway** back to **Shadow**, and remove `ccrc-linear` from the layer.

## 7. Tests run (all through `ccrc test`)

- The credential and record: `ccd-launch-credential` (22), `launch-record-parity`, `kit-pin-compose-parity`, `ccd-kit-run`,
  `ccd-kit-roles`, `ccd-kit-live`, `ccd-workspaces`.
- The client and the tool server: `ccrc-mcp` (18), `ccrc-api` (457), `ccrc-api-closed` (53), `kit-ccrc-package` (12).
- The hook and deny rows: every `session-hook*` file (47), `account-deny` (22). `session-hook-account-deny` failed 3 cases in a
  loaded batch (896 s) and passed 283 of 283 alone. Two real-tmux cases in `session-hook.test.ts` fail on the test box before the
  hook runs; this branch does not touch that file.
- The server and pwa: the gateway suites, `kit-decide`, `single-definition`, the pwa kit and shadow-lanes suites; a full server
  run of the changed areas (2381 passed); server and pwa typechecks.
- The guards: `box-token-census`, `auth-gate`, `ccd-contexts`, `ccd-verb-sets`, `growth-check`, `deviation-refs`, `dtbd`,
  `anchors`, `citations`, `build-release`, `oss-metadata`, `ccd-harness-integrity`.
- The rig: `delegation-rig-w0` and `kit-live-argv-scenario`. `delegation-rig.test.ts`'s symlinked-HOME case fails on the test box
  (`ENOENT` reading a gone process's `/proc/<pid>/exe`); this branch does not touch that file.

The PR's first fast run (tip `249aaf684e`) was red in two guards this branch had missed: `ccd-lib-load` (the record parity read
ccd bare, not through `ccdSource()`) and `ccrc-settings-census` (`CCRC_LAUNCH_ID`, which the client reads, had no class). Both
are fixed in the next push and pass alone.

## 8. Process notes

- One implementer subagent appended a test block to `server/test/kit-pin-compose-parity.test.ts` with a shell heredoc, against the
  rule that file text goes through the Edit and Write tools; the content is as intended. The same subagent edited PR A's note for
  m-d; that edit was reverted and the correction is carried here (§2). Another wrote the new rig scenario file once with a
  `node -e` one-off rather than the Write tool; it was read back whole.
- One mail of mine was refused by the session hook's account arm because its body spelt a registry glob path in prose; it was
  reported, and sent with the paths worded instead.

## 9. Fix round 1 (review 4677 at `e86197cc5a`)

The review found nothing critical. The coordinator's rulings, item by item:

| Item | Done | Held by |
|---|---|---|
| F1 (blocks) | A test sends SIGINT to `kit-run`'s whole process group, as a terminal's Ctrl-C does: `kit-run` and the launcher both keep running, the value and the record stand, and the status is the launcher's own (5). Measured red with `kit-run`'s INT trap deleted: the pair was gone while the launcher ran | `ccd-launch-credential.test.ts`, "review 4677 F1" |
| F2 (blocks) | The key scan Task 12 asked for, built in `ccrc-mcp.test.ts`, with a control that finds planted copies; D-9253 and §5 now say exactly what it covers and what it does not (a transcript) | `ccrc-mcp.test.ts`, "Task 12: … no byte of the Linear key" |
| F3 | A hand run has no session hook and no account deny file; the note's "In short", a §4 paragraph, the plan's expected-behaviour item 6, CLAUDE.md's sentence and `cmd_run`'s header now say so, a known limit | words |
| F4 | After its wait loop `kit-run` takes the launcher's saved status with one more `wait`, so a forwarded signal's 128+n never replaces it. The test (a launcher that exits 0 at once on the forwarded SIGTERM) passes, but **it does not go red with the fix removed** on this box's bash 5.3.9 (3 of 3 runs green, and 20 of 20 in a standalone copy): the launcher is still running (its TERM trap not yet run) when the loop's `kill -0` asks, so the loop waits again (review 4683 B3 measured it 40 of 40; this row first gave a wrong reason, an unreaped zombie). Round 2 replaced the loop (§10), and the test now goes red on its mutant | `ccd-launch-credential.test.ts`, "review 4677 F4" |
| F5, F6 | Named in §4, not changed: touching the value while `kit-run` lives would need a timer in a wait loop that wakes only on signals | words |
| F7 | `cmd_run`'s header in `ccd/ccrc` says what `kit-run` writes and that it runs the launcher as a child | words |
| F8 | The credential row's open shapes are corrected in the hook's comment, CLAUDE.md and §4: a `find … -exec cat` is refused for an absolute root (wrong for the registry root, corrected in §10, B1); `find … \| xargs cat`, a `find`, `grep -r` or `rg` after a `cd`, `egrep -r`, `fgrep -r`, `ack`, `ag` and a glob or brace in the grep root are open | words |
| F9 | One sentence in the test file's header: a child's deny-mode prefilter already wakes on any `.cc-sessions` payload, so no child row can go red when the account-mode prefilter's `grep`/`rg`/Grep wake is removed | `session-hook-launch-credential.test.ts` |

## 10. Fix round 2 (review 4683 at `b720c09d90`)

The review found nothing critical; F1 and F2 held (its own INT-trap mutant went red, and the planted-copy control found both
copies). The coordinator's rulings, item by item:

| Item | Done | Held by |
|---|---|---|
| B2 (blocks) | Round 1's final `wait` returned 127 under POSIX mode (`POSIXLY_CORRECT` set, or `bash --posix`), turning every normal hand-run exit into 127. `kit-run`'s wait loop is rewritten: the forwarding traps set `KIT_RUN_SIG`; a `wait` that returns with no signal is the launcher's status and ends the loop; one a trapped signal cut short is followed by another `wait`, which returns the status bash saved if the launcher has ended meanwhile; only a repeat `wait` can meet a launcher already waited for, and its 127 then keeps the first status. No `kill -0`, so the round-1 race is gone. Measured red with round 1's two lines restored (the stray "not a child" line and 127) | `ccd-launch-credential.test.ts`, "review 4683 B2" |
| F4, again (B3) | The F4 test now goes red when the loop stops after its first `wait` (2 of 2 runs: 143), since a SIGTERM to `kit-run` always cuts that `wait` short. Round 1's note gave the wrong reason why its test could not go red (§9 corrected) | `ccd-launch-credential.test.ts`, "review 4677 F4" |
| B1 (blocks) | Chosen: say it, not close it. No credential row reads a `find`. A `find` of `~/.cc-sessions` with any reading `-exec`, or piped into `xargs cat`, recurses into `kit/cred` and is open; a `find` of `~/.cc-sessions/kit` with a reading `-exec` is refused, by the kit package's write arm (a find naming the package), and piped into `xargs cat` it is open. The hook comment, CLAUDE.md and §4 say so | words |
| HUP | A test sends SIGHUP to `kit-run` alone: the launcher gets it, `kit-run` keeps running (no exit, no signal), the pair stands while the launcher lives, and the status is the launcher's own (6). Measured red with the HUP trap deleted. §3's D-9251 row ("pinned by tests" for TERM and HUP) is now true | `ccd-launch-credential.test.ts`, "review 4683: a SIGHUP" |
| A2 | The F1 and HUP tests assert no signal ended `kit-run` (`signalCode` null) and that its process exists, beside the null exit code | `ccd-launch-credential.test.ts` |
| B4 | "No session hook" was wrong: the hand run's settings merge the ccrc package's hooks, so the session hook runs and exits at its session-id gate (no `cc-*` pane, no registry row) and refuses nothing. The note's "In short" and §4, the plan's item 6, CLAUDE.md (which also says "no account deny file" now) and `cmd_run`'s header say that | words |
| B5 | The two missed unqualified claims: the note's task row 9 and `ccrc-api`'s header now say fleet session, and point at the hand run | words |
| B6 | F5's window as measured, in §4: a TERM or HUP before the fork is forwarded to nothing and `kit-run` then starts the launcher. `kit-run` now clears `KIT_RUN_PID` and `KIT_RUN_SIG` before it sets the traps that read them, so an exported value cannot aim a signal at an unrelated process | `ccd/ccd`, words |
| B7 | `cmd_run`'s header names the instructions copy (`<hid>.instructions.md`, for a lane with its own CLAUDE.md) and says the settings file and that copy stay for the 8-day sweep, which also takes a pair a killed run left | words |
| A3 | The scan's positive check asks the slot store itself, and the control plants a third copy under `~/.ccrc` outside the slot store (found) | `ccrc-mcp.test.ts` |
| A4 | Each recorded Linear call's authorization holds the fixture key: "reached Linear with the key" is measured, not inferred | `ccrc-mcp.test.ts` |
| A5 | "No byte of the key" now reads "the whole key, as text, in files present after the run", and the test header, D-9253 and §5 name what the scan does not see (a truncated, base64 or hex copy, a file behind a link, the client's temp file outside the HOME) | words |
| A6 | D-9253's "which holds the registry …" clause now describes the fixture HOME, not the slot store | words |
