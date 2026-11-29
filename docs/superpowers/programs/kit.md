# Program: kit

Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`   Plan (wave 0): `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md`
Workspace: `ccrc-pwa-flows-helper` (coordinator)

## Goals and definition of done

ccrc becomes the one owner of what a session is equipped with: plugins, skills, MCP servers, hooks and agents come from
ccrc's store by role, then project, then the programme's flow, pinned per session and composed at launch on every lane,
extending the launch profiles. Logins stay on the server, reached through one ccrc MCP gateway, each launch carrying its
own credential. The homes are never edited, so Claude Code run by hand beside ccrc keeps working. The operator's goal:
"for the user everything becomes ultra easy and centralised while remaining secure". Pinned 2026-11-29 from the spec
the operator approved that day.

**Definition of done** (the operator approved this draft as written on 2026-11-29; recorded on the goals pin):

1. Every lane launches every ccrc session with the kit its role, project and flow decide, and the console shows it.
2. A swap, a resume, a rescue or a supervisor restart relaunches a session on its pinned kit, measured on the fleet.
3. A session's kit no longer depends on which account home it runs in: the drift report reads zero differences that a
   home causes.
4. Claude Code run by hand in a home behaves as before Kit; `ccrc run` starts a hand session with the plain kit.
5. Linear and at least one remote OAuth service work through the gateway with no credential on the fleet box.
6. A pinned flow's required packages reach its sessions' kits.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | W0: measure what a launch can switch off and add, in the launch rig | #3805 | done (merged 2026-11-29) | launch-kit |
| 2 | W1, PR A: model, decider, store, doors, read-only census of the homes | #3823 | done (merged 2026-11-29) | launch-kit |
| 3 | W1, PR B: the console Kit place and its drift report | — | opened (run 4383) | launch-kit |
| 4 | W2: the `ccrc` package and one lane live, with the pin | — | planned | launch-kit |
| 5 | W3: all lanes live, `ccrc run`, doctor reads what a launch loads | — | planned | launch-kit |
| 6 | W4: the gateway and the launch credential, Linear first | — | planned | gateway |
| 7 | W5: OAuth passthrough and the console sign-in | — | planned | gateway |
| 8 | W6: a flow's requires joins the kit | — | planned | flow-layer |

## Decisions & deviations

- Rulings R1 to R7 are in the spec's §1 table; decisions K1 to K16 in its §3 (the operator approved the spec, with
  K6 to K16, on 2026-11-29).
- Wave 0 measures in the launch rig (fixture home, mock API, private tmux), not on the test box: the rig already
  measures ccd's launch without a real account, and the test box carries no account to launch with. The spec's §8 says so.
- Deviation numbers come from blocks the coordinator was issued on 2026-11-29 and names in each brief; tracked text names only numbers a plan defines (the allocator floor guard).
- Wave 2's plan (`docs/superpowers/plans/2026-11-29-kit-w1-store.md`, approved 2026-11-29) splits the spec's W1 into
  PR A (this run) and PR B (the console, a new run and the new wave 3), because a dispatched child carries one PR;
  the programme plan gained the wave and its ticket, so the later waves moved up by one (8 in all). Wave 0 used D-9187, D-9188 and D-9189 (defined in its plan).
- Wave 0's wave-done (2026-11-29): Route B on both measured builds (2.1.332, 2.1.330): a home's own skill, agent and
  hook stay on in every measured launch that keeps the `user` source, so a launch uses `--setting-sources project`.
  That source also drops the lane env, the status line and ccrc's own hook, so the later waves must move each into the
  launch's one `--settings` and measure that it arrives (not measured here). `--plugin-dir` loads a kit package's
  skill, agent and hook; `--strict-mcp-config` drops the home's server and keeps the one `--mcp-config` names (the
  package's own `.mcp.json`, so a `--plugin-dir` package's own server under strict mode is not shown). A plugin's own
  tool server is unmeasured (the rig loads none); under Route B it is inferred off. No home needed editing (R7 holds).
- Review 4337, round 2 (2026-11-29): every ruled fix holds. Landed with known limits (routine call): the settings-file
  guard misses a path reached through a symbolic link (no kit scenario has one); one bare "wave 3" in the note; one
  table for both builds.
- Review 4333 (2026-11-29): every one of the 180 table cells reproduces; fix round 1 for wording (F1 to F3, F5, A1 to
  A3) and one guard (F4). Big call, 2026-11-29: Route B is accepted although the plan's rule, as written, lands on
  Neither, because the one unmeasured row (a home plugin's own tool server) is inferred off and no launch changes
  before wave 3, which owes that measurement. Wave 0 also used D-9190.

- Review 4367 (2026-11-29, round 1 of wave 2): 0 critical, 4 important, 9 minor; one fix round. The census reads a
  wrong-shaped home file as malformed, never as empty; the seed apply binds to a digest of the plan the preview showed
  (big call, 2026-11-29); the Overlord's drift row reads `same` for an unread home, kept as D-9192.
- Review 4374 (2026-11-29, round 2 of wave 2): 0 critical, 0 important, 8 minor; every round-1 ruling holds but one,
  partly (a local path in a non-directory marketplace location). Accepted (routine call): the minors and advisories
  go to wave 3 as carried work, because none is a secret or a launch risk and the census verb's growth waiver has no
  headroom left in PR A. Big call, 2026-11-29: a package whose marketplace no read home lists is left out of the seeded
  layers and shown in the preview as not seeded, never seeded only to read refused.
- Wave 2 landing (2026-11-29): three landing merges of `main` (other programmes' migrations 141 and 142 and route
  count lines); Kit's migration landed as 143. The first merge had a review of its own (run 4378, no finding); the
  review cap of three rounds was then reached, and the last two merges landed without a fourth review (routine call:
  each differs from a plain merge of its parents only in its conflicted files, and the fast run on the exact head
  passed). Merged as #3823 through the merge queue.

## Carried constraints

- R7: no wave edits a home. A finding that something cannot be switched off without editing a home stops at the
  coordinator and goes to the operator.
- Flows wave 6 shrinks to Kit's wave 7 (K16); the Flows spec owes an amendment saying so.
- Before wave 4 (the spec's W2) launches anything live, each of these is built or measured (wave 0's results note):
  a home plugin's own tool server stays off under Route B, on a setup where a plugin's server loads at all (the rig
  loads none); a `--plugin-dir` package's own server stays on under `--strict-mcp-config`; and the lane env (by value),
  the status line and ccrc's own hook each arrive through the launch's one `--settings`. Waves 2 and 3 need no live launch.
- Wave 0's PR stays one PR although the review judge reads its diff over its editorial bound (routine call,
  2026-11-29: the judge is not a required check, and the wave's parts only make sense together).

## Next-wave brief

Wave 3 (the spec's W1, PR B): the console's Kit place and its drift report, plan Tasks B1 to B3, plus review 4374's
carried work first (its report is the reviewer's; the coordinator's brief lists each item): every local path in a
marketplace location blanked (name only); the seed leaves out a package whose source no read home lists and the
preview names it; a manifest that declares skills, agents or commands paths reads those parts unmeasured; a seed
refuses when a role layer already exists; a non-boolean `enabledPlugins` value reads that settings file malformed;
the untested fail-closed arms, the `description` key of a hooks file and ccd's own source-kind list each get a test
that goes red; the slash-in-project-name pin; the stale migration and task text; the plan's open choice 4 worded as
Task A3 is. A new growth waiver if the census verb grows again.
