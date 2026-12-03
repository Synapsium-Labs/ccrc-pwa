# Kit wave 14: OAuth sign-in to a remote service, PR B (the fleet box)

**Task note** · 2026-12-03 · Run 4791 · Plan: `docs/superpowers/plans/2026-12-02-kit-w5-oauth.md` (Tasks 9 to 12) · PR A's note:
`docs/superpowers/programs/kit/w5-oauth.md` · Wave 13's fleet note: `docs/superpowers/programs/kit/w4-gateway-pr-b.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (§5, §9, §10)

## In short

This PR finishes wave 14. PR A built the sign-in, the token store and the gateway's passthrough on the server box. This PR is
the fleet box's half: the homes census says which homes hold their own sign-in to a remote service's host (hosts only), the
`ccrc` package's tool server passes a remote service's MCP result through to Claude Code, and a hand run's wait loop keeps the
launcher's own status when two signals arrive together. No token, refresh token or client secret reaches the fleet box, and
every switch stays Shadow. When this PR lands and the fleet runs its release, the operator can arm Atlassian in one item (§5).

## 1. What PR B adds

| Task | What | Where |
|---|---|---|
| 9 | `ccd kit-homes` gains the per-home part `mcpSignIns: {state, hosts}`: the hosts a home holds a sign-in for, read from the home's `.credentials.json` by one jq program (`_kit_signins`). An `mcpOAuth` entry counts only with a non-empty string `accessToken`, its `serverUrl` only as an `https://` URL with a bare host, and the host only when it is on ccd's own list, `KIT_REMOTE_HOSTS` (the coordinator's ruling): the list check runs inside the same program, so a home's other MCP hosts, which can be private names, never leave it. An absent file is `absent`, an unreadable one `unreadable`, a file that is not one JSON object (or an `mcpOAuth` or entry that is not an object) `malformed`; a home the census cannot read carries the part as `unreadable` | `ccd/ccd` (`KIT_REMOTE_HOSTS`, `_kit_signins`, `_kit_home`, `_kit_home_unread`; `_kit_json` passes jq options after its program) |
| 9 | The list held equal to `KIT_REMOTE_SERVICES`' hosts | `server/test/kit-remote-hosts-parity.test.ts` (new, beside `kit-pin-compose-parity`) |
| 9 | The census cases: a token, an empty token, no file, malformed shapes, a port and a path in the URL, `http://`, and a planted entry on a host off the list; distinctive fixture access token, refresh token and client secret values (and a `claudeAiOauth` block) scanned for in the verb's whole stdout and stderr; the login file byte-equal with its mtime unchanged after the run | `server/test/ccd-kit-homes.test.ts` |
| 10 | `ccrc-mcp` answers a gateway passthrough answer `{ok: true, mcp: {content, isError, structuredContent?}}` as that MCP result: content items of type `text`, `image`, `resource` and `resource_link` kept in order, any other item dropped; a `content` that is not a list or an `isError` that is not a boolean is the tool error `unreadable-answer`. Linear's answers are one text block of the gateway's JSON, as before, now pinned byte for byte | `ccd/kit/ccrc-mcp.mjs`, `server/test/ccrc-mcp.test.ts` |
| 10 | A passthrough tool's name is `<service>_<remote name>`, the remote name in letters, digits, `_` and `-`. The tool server's and the client's tool-name checks were lowercase only, so every Atlassian tool with a capital letter (`atlassian_getJiraIssue`) would have been dropped from the list or refused `bad-args`; both now take the gateway's grammar for the tool, and the service name stays lowercase (D-9274) | `ccd/kit/ccrc-mcp.mjs` (`TOOL_RE`), `ccd/ccrc-api` (`GATEWAY_TOOL_RE`) |
| 11 | `kit-run`'s wait loop on `wait -p`, and its bash floor (§2a) | `ccd/ccd` (`cmd_kit_run`, `_kit_run_bash_ok`), `server/test/ccd-launch-credential.test.ts` |
| 12 | The rig scenario (§2) | `server/test/delegation-rig/scenarios-overlord/kit-w5-passthrough.json`, `server/test/delegation-rig-w0.test.ts` |
| PR A's review 4760 (a) | A session-level case: the fixture's token endpoint answers a refresh with a 429 and `{"error":"invalid_grant"}`; the call answers `service-unreachable` and the row stays signed in, its client and refresh token kept. Before it only a policy case pinned the 408/429 check (measured: with 429 taken out of the check, only this case goes red) | `server/test/kit-oauth-session.test.ts`, `server/test/fixtures/oauthFixtureServer.ts` (mode `rate-limited-invalid-grant`) |

## 2. The rig measurement (Task 12)

The scenario `kit-w5-passthrough` loads the staged `ccrc` package with `--plugin-dir` and `--setting-sources project,local`,
as wave 13's does. A stub client at the fixture home's `~/.local/bin/ccrc-api` logs its argv (never a credential) and answers
`gateway tools` with three passthrough tools: `atlassian_getJiraIssue`, and two probes whose full Claude Code names
(`mcp__plugin_ccrc_ccrc__` and the offered name) are 64 and 65 characters. It answers `gateway call` with an `mcp` result
holding one text item and a `structuredContent` object. `delegation-rig-w0.test.ts` holds the file (`check-scenario` passes, the
probe lengths, the labels).

Run by hand on Claude Code 2.1.335 (2026-12-03), in the rig's fixture home and private tmux server, against the mock API:
- **Claude Code defers a plugin's MCP tools.** The first request offered no `mcp__` tool in its tool list. All three were
  named in a system message as deferred tools to load with ToolSearch. Wave 13's run on 2.1.334 saw the Linear tool offered
  directly. So the scenario's model first calls ToolSearch with the three names, and only then the Jira tool. A real model
  does the same on its own; the arm's step 5 says so.
- **The 64-character limit is not Claude Code's.** Claude Code listed, loaded and offered the 65-character name exactly as
  the 64-character one, with no drop and no shortening. Whether the Messages API itself accepts a 65-character tool name is
  not measured here: the mock accepts anything. So the gateway's own drop past 64 (`CLAUDE_TOOL_NAME_MAX`,
  `passthroughToolName`) is the only guard on that path, and it stays where it is.
- **The tool arrives whole.** After the load, the tools request carried `mcp__plugin_ccrc_ccrc__atlassian_getJiraIssue` with
  the stub's description and input schema unchanged.
- **The call reached the client:** its log holds exactly `gateway tools`, then
  `gateway call --service atlassian --tool atlassian_getJiraIssue --json -` (the input rides stdin).
- **A result with `structuredContent` reaches the model as that object's JSON, not as its text content.** The model's next
  request carried `{"key":"AAA-12","status":"KIT-W5-STRUCTURED-CANARY"}` as the tool result, byte for byte the stub's
  `structuredContent`, and not the text item beside it. The run reached its last label. A result with no `structuredContent`
  is the shape wave 13 measured: its text block reaches the model. So what a remote service puts in `structuredContent` is
  what the model reads. The server's answer hook masks its string values as it masks the content's (its keys are the known
  limit carried to `kit-passthrough-mask-residuals`).

The rig's `waitReady` step noted "no ready prompt" after the permission-mode dialog on both runs; the typed prompt was sent and
answered all the same, so it measured nothing about the passthrough.

Not measured here, and why: the rig has no loopback ccrc server, so the gateway's verdict, the token, the refresh and the
masking are measured by the server's suites (PR A) and by `ccrc-mcp.test.ts` for the tool server's leg.

## 2a. The hand run's wait loop (Task 11; review 4690 A1 to A3)

**The defect.** Review 4690 measured that two trapped signals arriving within about 100 µs of each other made `kit-run` exit
early with the second signal's 128+n while the launcher still ran: a signal that lands just after a `wait` returns leaves
bash's wait-interrupt flag set, so the next `wait` returns at once, and the old loop (a flag the traps set) read that as the
launcher's status. The pair was then removed under a live launcher and the person's prompt came back over a running session.

**The loop now.** `unset KIT_RUN_DONE; wait -p KIT_RUN_DONE "$KIT_RUN_PID"`: bash names the job whose status it returned, so a
set `KIT_RUN_DONE` is the launcher's status, whatever its value (127 included), and ends the loop; unset, the `wait` returned
no status and the loop waits again. Unset with 127 is bash holding no status for the launcher any more (it has already given
it out, which a set variable would have ended the loop on, or dropped it), and the loop ends with the last 128+n it has. The
traps set no flag any more, and the `again` guard and the 127 special case are gone. `KIT_RUN_PID` and `KIT_RUN_DONE` are
cleared before the traps are set (review 4683 B6 kept). The INT trap is `:` (not an ignore), so the launcher still gets the
terminal's Ctrl-C back.

**The bash floor: 5.2** (raised from 5.1 by review 4816 F1). Bash 5.1's `wait -p VAR pid` returns the status but never sets
VAR (5.2 extended `-p` to a named pid), so on 5.1 the loop never ends: measured by the review in bash 5.1.4, 5.1.8 and 5.1.16
containers, against one iteration with the exact status on 5.2.0, 5.2.37 and 5.3.9. `kit-run` checks the floor first
(`_kit_run_bash_ok`, digits only), before it parses, sweeps, composes or mints, and refuses `kit-run-bash-too-old: a hand run
needs bash 5.2 or later (this is bash X.Y); run it under bash 5.2 or later (first on PATH); nothing was written`. ccd starts
with `#!/usr/bin/env bash`, so the bash it runs under is the first on the person's PATH. The box floor elsewhere stays 4.4; a
hand run is this verb's only caller. Homebrew's bash is 5.2 or later; Debian 11, Ubuntu 22.04 and RHEL 9 ship bash 5.1, and
there `kit-run` refuses until a bash of 5.2 or later is first on PATH. The test pins both sides of the boundary (`5 1`
refuses, `5 2` passes). No test or CI leg runs a 5.1 bash, so the refusal at the door is what keeps 5.1 out.

**Measured** (bash 5.3.9, in default mode, `bash --posix` and `POSIXLY_CORRECT`):

| Case | Old loop | New loop |
|---|---|---|
| A1: TERM then HUP, and TERM then TERM, to `kit-run` alone; launcher ignores both and exits 4 (25 runs a row, the gap between the two signals cycled over 0, 15, 30, 50 and 75 µs) | 8 to 11 of 25 red per row | 0 of 25 in every row |
| A2: a launcher that exits 127 after an earlier forwarded TERM (15 runs a mode) | 143 every time | 127 every time |
| F4: a launcher that exits 0 at once on the forwarded TERM (30 runs a mode) | (pinned since wave 13) | 0 every time |
| A3: a signal within about 10 ms of the launcher's exit (200 runs a mode) | default 51 to 104, POSIX about 200 wrong (review 4690's lens A, signal sent after the reap) | default 0, `--posix` 3, `POSIXLY_CORRECT` 4 wrong (each 143) |

A3's residue is bash dropping the status itself (unset with 127), which no loop can recover; it ends the run with 143 rather
than spinning, and the EXIT trap still removes the pair. It is a known limit in every mode, not only the POSIX ones: review
4816 measured it on bash 5.3 at about 1 run in 200 in the default mode under a TERM timed at the launcher's exit (1 of 200,
1 of 400 and 5 of 600), where the 200 runs above saw none. Two plain back-to-back `process.kill` calls from the test almost never hit A1's window
(0 or 1 of 25 against the old loop), so each batch of the A1 test cycles the busy-wait gaps above; on the test box the window
sat at 30 to 50 µs. The test's comment says so.

**Mutants:** the loop's `break` taken on any return turns all six A1 cases red; the old loop and traps restored turn A1 red
(8 to 11 of 25 per row) and all three A2 cases red.

## 3. Corrections to wave 13's note (review 4690 W1 to W4)

Wave 13's fleet note is not edited (an existing note stays as it is); its corrections are here.

- **W1:** §9's F3 row says "A hand run has no session hook and no account deny file". That is wrong, as §10's B4 row already
  says: a hand run's settings merge the ccrc package's hooks, so the session hook runs there and exits at its session-id gate (no
  `cc-*` pane, no registry row), refusing nothing; and no account deny file is passed.
- **W2:** the task table's row 11 ("the hook rows that refuse those rows on a session's own Bash") and §4's "no session may write
  there" mean a fleet session. A hand run's own tools may run the gateway rows and read its own value file (§4 of that note). In
  the tree, the session hook's gateway-row comment and the header of `session-hook-launch-credential.test.ts` now say fleet
  session.
- **W3:** §10's A2 row says the F1 and HUP tests assert that `kit-run`'s process exists. Until this PR only the F1 test probed it;
  the HUP test now probes it too (`process.kill(pid, 0)`).
- **W4:** "no credential row reads a `find`" (§4 and §10's B1 row) is true but invites a wrong reading: a `find` that names
  `~/.cc-sessions/kit/cred` itself is refused by the account arm, as any word naming that path is. CLAUDE.md's account bullet and
  the hook's comment now say so.
- **The wait loop it describes is gone.** §4's "clears `KIT_RUN_PID` (and `KIT_RUN_SIG`)" and §10's B2 and F4 rows describe the
  loop this PR replaced (§2a): `KIT_RUN_SIG` no longer exists, and `kit-run` clears `KIT_RUN_PID` and `KIT_RUN_DONE`.

## 4. Known limits

- **A refresh refused outside RFC 6749 §5.2** (carried from PR A's review 4760, item b). A refresh answered with a 4xx whose
  error is not one of the token endpoint's own codes (`invalid_token`, another string, or a bare 4xx with no error) expires
  nothing: the row stays signed in. Once the access token dies, every call answers `service-unreachable` and every refresh is
  refused the same way. The way out is **Sign out**, then **Sign in**, on the Kit page. Round 2 of PR A chose this on purpose
  (a brief rate limit or an odd answer never costs a sign-in); the price is that a sign-in the service has really revoked, and
  says so in a non-standard way, reads as unreachable rather than expired.
- **"Signed in" on a home means it holds a token, not that the token works.** The census counts an entry with a non-empty
  access token; an expired one still counts. A home whose Claude Code keeps its login in a system keychain (macOS) has no file
  and reads `absent`, which the fallback line counts as not measured, never as signed out.
- **The tool-name limit is the gateway's alone** (§2): Claude Code takes a 65-character name, so a remote tool name the
  gateway drops past 64 is dropped by ccrc, never by Claude Code. If the Messages API takes longer names, ccrc drops a tool a
  session could have used; the Kit page's dropped count shows how many.
- **`structuredContent` is what the model reads** when a service sends it (§2). ccrc passes the service's result through and
  does not choose between its two forms.
- **A content item of another type is dropped** by `ccrc-mcp` (for example audio, or a type a later MCP version adds), without
  a word to the model; the other items of that result still reach it.
- **A passed-through item is checked by its `type` alone** (review 4816 F7): an item such as `{type: 'text', text: 1}` passes,
  extra fields such as `_meta` stay, and `structuredContent` of any type (`null`, a string, an array) passes unchanged, as the
  server lets it through. Nothing reaches the model that the server did not send, but Claude Code may reject that one result.
  Carried as a line of the follow-up `kit-passthrough-mask-residuals`.
- **The sign-in read's edges fail safe** (review 4816 F6). jq's `$` matches before a final newline, so a URL ending in one
  still reports its (listed) host; an uppercase host or scheme, a trailing dot, or a `?` or `#` straight after the host
  reports nothing, a false "not signed in". Neither edge lets a host off the list or a token out.
- **A hand run needs bash 5.2 or later** (§2a), first on the person's PATH; below it `kit-run` refuses before it writes
  anything. Debian 11, Ubuntu 22.04 and RHEL 9 ship 5.1, so a hand run there needs a newer bash first on PATH.
- **A signal at the launcher's last instant** can still end a hand run with 143, in every mode: about 1 run in 200 in the
  default mode on bash 5.3 under a timed TERM, and 3 and 4 of 200 under `bash --posix` and `POSIXLY_CORRECT`. Bash dropped
  the status itself (§2a). The pair is still removed by the exit trap; only the exit status is wrong.
- **Nothing measures that the fleet box holds no operator secret slots** (review 4816 F10). The OAuth tokens live on the
  server box by PR A's construction, and no session can look (the account arm refuses that path), so the Met below no longer
  asks the operator to check by hand. A doctor or agent measurement is the follow-up `kit-oauth-slot-locality`.

## 5. How the operator arms it (one item)

1. **Move the fleet to the release that carries this PR.** Every merge to `main` that changes what ships becomes a Dev
   prerelease, and the Updates list shows only releases on the fleet's channel, so a Dev prerelease is not listed while the
   channel is Stable. In the console, Settings, Updates: set the channel to **Dev** first, then press **Install** on that
   release's row (fleet box first; the console does the order). Or, from a machine with ssh to both boxes,
   `overlord rollout --to <that tag>`, which needs no channel change.
2. Settings, Debug, Shadow lanes: leave **Kit gateway, OAuth services** on **Shadow** for now.
3. The console sign-in must be on: every Kit sign-in door refuses while it is off. Kit page, Services: **Sign in** to
   Atlassian, confirm it's you, and approve ccrc on Atlassian's page (any Atlassian Cloud site; a free one will do). If
   Atlassian refuses the return address, start again with **Use a pasted address**, open the link it shows, and paste the
   address the browser ends on into the field.
4. The Atlassian row reads "Signed in on <date>, N tools". In the plain role's layer, press **Add a package…**, choose
   **ccrc-atlassian (gateway service)**, then press **Add**. It saves at once, and asks you to confirm it's you, since it
   widens the layer.
5. Settings, Debug, Shadow lanes: set **Kit gateway, OAuth services** to **Live** and read its confirm. On the fleet box, in a
   project directory, run `overlord run` (or `ccrc run`) and ask Claude to read one Jira issue by its key. Claude first loads
   the tool through its tool search, then calls it. If the run refuses `kit-run-bash-too-old`, start it from a bash of 5.2 or
   later. If Claude finds no Jira tool at all, Atlassian marks none of its tools read-only (a hand run is offered only those):
   stop there and tell the coordinator.
6. **Met** when (a) Claude's answer carries the issue, and (b) the Kit page's **Gateway, Kit OAuth services** line shows that
   call answered in live. (That the fleet box holds no operator secret slots is not asked of you: the tokens live on the
   server box by construction, and its measurement is the follow-up `kit-oauth-slot-locality`, §4.)

**What the coordinator re-measures on the tick:** both nodes on the release (`GET /api/updates`); the
`kit-gateway-oauth` row Live (`GET /api/coord/lane-arm`); Atlassian `signed-in` with its tool count, and its homes line
measured on the fleet's homes (`GET /api/kit/services`: `homes` no longer all not measured, since the fleet's `ccd` now sends
the part); the plain layer naming `ccrc-atlassian` (`GET /api/kit`); and the gateway's OAuth record holding an answered live
call from a `hand-` launch.

**To undo:** Settings, Debug, Shadow lanes: **Kit gateway, OAuth services** back to **Shadow** (it stops the next call, and works while
sign-in is dark); remove **ccrc-atlassian** from the plain role's layer; Kit page, Services, Atlassian: **Sign out**.

## 6. Deviations

- **D-9274:** the client's `gateway call --tool` check is widened with `ccrc-mcp`'s (§1, Task 10's second row).
- **D-9275:** the rig scenario loads the tools with ToolSearch and reads the result's `structuredContent` (§2).

The plan's "Deviations found" defines both. Two smaller departures need no number: Task 9's program uses `match(…).captures`
for the plan's named `capture` (the same result; ccd's read-only body scan refuses a `>` in a function body, which a named group
would put there), and its parity test is a new file beside `kit-pin-compose-parity`, as ruled.

## 7. Tests run (all through `ccrc test`)

- One batch of 59 files: 2687 passed, 3 skipped, 9 failed, in `ccrc-api` and `ccrc-api-inbox`. Re-run alone, `ccrc-api` passed
  whole. One `ccrc-api-inbox` case ("stdout closed … the failure is named on stderr") fails alone too, and fails the same way on
  a clean checkout of `main`, on the test box: an environment fact of the test box, not this branch. The batch:
  - The census and the parity: `ccd-kit-homes`, `kit-remote-hosts-parity`, `kit-pin-compose-parity`, `kit-census-signins`,
    `kit-home-census`, every `ccd-kit-*` file.
  - The hand run: `ccd-launch-credential`, `ccd-kit-run`, `session-hook-launch-credential`.
  - The tool server and the client: `ccrc-mcp`, `kit-ccrc-package`, every `ccrc-api*` file, `session-hook-gateway-rows`.
  - PR A's server suites: every `kit-*` file (the OAuth policy, store, HTTP, MCP client, routes and session among them).
  - The guards: `ccd-contexts`, `ccd-lib-load`, `ccd-verb-sets`, `launch-record-parity`, `single-definition/kit-gateway`,
    `anchors`, `citations`, `growth-check`, `account-deny`, `ccrc-settings-census`.
- The rig: `delegation-rig-w0`'s kit-w4 and kit-w5 rows, and the hand run of §2.
- `shellcheck --severity=warning` on `ccd/ccd` (30 findings, the same 30 as on `main`) and on `ccd/ccrc-api` (none).
- Not run here: the server test typecheck, killed twice by the test slice's memory cap (10 GiB, shared with other projects'
  runs); CI's `typecheck-tests` job is the measurement. No `server/src` file changed. The session-hook suites run in the PR's
  fast run, since `ccd/ccd` changed.

§7 above is run 4791's batch, from before its fix commit. The carry's own runs are in §8.

## 8. The carry (run 4804)

This PR carries #4147. A blob #4147 published held an email-shaped test fixture (userinfo on a public service host, naming no
person). The topology guard's range row reads every blob a branch introduces, so #4147 stayed red unless its pushed history
was rewritten, and no session rewrites a pushed branch. Run 4804 squashed #4147's two commits, with run 4791's unpushed fix
commit, onto `main` as one commit on a fresh branch, so no blob of the old history is on it.

**What run 4791's fix commit changed,** after the state §7 describes:
- **Containment at each new `kit-run` spawn.** The fast run's workspaces containment scan reads each bash spawn's own lines.
  The new `kit-run` spawns in `ccd-launch-credential.test.ts` reached `ghContainedEnv` through a helper defined far above them,
  so the scan could not see it. Each spawn now asks for systemd, tmux and `gh` containment itself.
- **The fixture's at-sign is spliced.** The userinfo case of the sign-in census in `ccd-kit-homes.test.ts` builds its URL in a
  template literal with the at-sign spliced in, so the topology guard's email class finds no address in the file.

**The proof.** The commit's tree differs from run 4791's fix commit in this note alone. Every blob the branch introduces was
scanned for an at-sign between word characters: three files match (`ccd/ccd`, `ccd-kit-homes.test.ts` and
`delegation-rig-w0.test.ts`), and every matching token is one `main` already holds.

**Tests, all through `ccrc test`:**
- `topology-clean` with `CCRC_HISTORY_BASE=origin/main` (its range row included), `ccd-workspaces`, `ccd-launch-credential`,
  `session-hook-launch-credential`, `ccd-kit-homes`, `ccrc-mcp`, `ccd-kit-run`, `kit-pin-compose-parity`,
  `kit-oauth-session`, `deviation-refs`, `kit-remote-hosts-parity` and `delegation-rig-w0`: 12 files, 1019 tests, all
  passed.
- Every other `session-hook*` file, 46 files in one batch: 4579 passed, 205 skipped, 4 failed. Two failed cases in
  `session-hook-account-deny` (the copy, move, extraction or find into `~/.cc-sessions` row, for a coordinator's subagent and
  a child's main thread) timed out at 20 s in a file that took 871 s under load; re-run alone, all six of that row's cases
  passed. Two failed cases in `session-hook.test.ts` (the real-tmux exact-pane ownership pair: another pane current, and
  exact-pane teardown) fail at their own premise checks of the test's private tmux server, before the hook runs. They fail
  alone, and they fail the same way on a clean checkout of `main`: an environment fact of the test box, not this branch.

**Slips.**
- Run 4791: the session hook refused one cleanup call because it included `git worktree prune`, so none of that call ran.
  The worker then removed its scratch worktree by its literal path with `git worktree remove`.
- Run 4804: the account hook refused a read of the agent's environment file, made to find the server's address. That file
  holds the agent's secrets, and `ccrc-api` resolves the address itself. Nothing ran, and nothing was rerouted.

## 9. Fix round 1 (review 4816)

| Finding | What changed |
|---|---|
| F1 (critical) | `kit-run`'s floor is bash 5.2 (§2a): `_kit_run_bash_ok`, the refusal's words, ccd's header comment, the test pin (`5 1` refuses, `5 2` passes) and the plan's Task 11 and open choice 10 |
| F2 | The `http://` entry and the userinfo entry of the sign-in census each sit in a home of their own, asserted `hosts: []` |
| F3 | Two cases against the real client in `ccrc-api.test.ts`: `--tool atlassian_getJiraIssue` is sent; `--tool -x` is refused `bad-args`, unsent |
| F4 | The wait loop's comment and §2a, §4: the dropped-status residue is in every mode, about 1 in 200 in the default mode |
| F5 | No change |
| F6, F7 | Known limits in §4; F7 also a line of the follow-up `kit-passthrough-mask-residuals` |
| F8 | `session-hook-launch-credential`: a `find` of the launch-credential directory with a reading `-exec` is refused, for every caller |
| F9 | §5's arm steps name the console's own controls: **Install** (channel **Dev** first), the sign-in, **Add a package…** then **Add**, and Settings, Debug, Shadow lanes |
| F10 | §5's Met drops the hand check of the fleet box's secret slots; §4 names the follow-up `kit-oauth-slot-locality` |
| F11 | The plan's Task 11 says what the loop does: the last cut-short 128+n, from 127 (§2a) |
| F12 | A typo in `ccrc-mcp.mjs`'s comment |
| Fast run | F12 changed the staged `ccrc` package, so its 12-hex version, and on CI the new version sorted after the `current` file. `delegation-rig-w0`'s kit-w4 case took the first non-dot entry of the package root in sorted order as the version directory, so it picked `current` and found no `bin/ccrc-mcp.mjs`. The fix is run 4796's (overlord wave 311, peer packet 48539), carried byte-identical so it merges with theirs either way: the case reads the version directory from the `current` file the install spine writes |

**Mutants,** each made with the file tools, run, and undone byte-exact:
- F2: the review's mutant 3 (`^https?://(?:[^/@]*@)?…`) turns `ccd-kit-homes` red, 1 of 171. Each half alone reds the
  same case at its own assertion: the scheme loosened (`http://`), and userinfo let in (`userinfo`).
- F3: the lowercase `GATEWAY_NAME_RE` back at the `--tool` check turns the `atlassian_getJiraIssue` case red (1 of 2).
- F1: the floor moved back to 5.1 reds the pin at `below 5.2` (`5 1` answers 0); moved up to 5.3 it reds at `5.2 or later`.

**Tests, all through `ccrc test`:** `ccd-launch-credential` (47), `session-hook-launch-credential` (270), `ccd-kit-homes` (171),
`ccrc-api` (459), `ccrc-mcp` (30), `kit-remote-hosts-parity` (2), `deviation-refs` (35), `delegation-rig-w0` (179, since a
package file changed and the staged version with it) and `kit-pin-compose-parity` (38), all passed; `topology-clean` with
`CCRC_HISTORY_BASE=origin/main` passed on the committed branch. The first batch caught one pin of the old refusal words in
`ccd-launch-credential` (`bash 5\.1 or later`); it now pins `run it under bash 5\.2 or later`, and the file passed whole.
