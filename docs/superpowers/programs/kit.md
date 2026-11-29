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

**Definition of done: DRAFT, awaiting the operator** (the spec states none; this draft guides routine calls only):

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
| 2 | W1, PR A: model, decider, store, doors, read-only census of the homes | #3823 | building (run 4354), plan approved | launch-kit |
| 3 | W1, PR B: the console Kit place and its drift report | — | planned | launch-kit |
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

Wave 2 (the spec's W1), run 4354: the worker writes `docs/superpowers/plans/2026-11-29-kit-w1-store.md` first and
waits for the coordinator's yes; then builds it with `superpowers:subagent-driven-development`. Scope: the spec's
§8 wave 1, the Carried constraints above, and wave 0's results note (`docs/superpowers/programs/kit/w0-launch-measurements.md`).
