# Program: kit

Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`   Plan (wave 0): `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md`
Flows spec (part of this programme since 2026-11-30): `docs/superpowers/specs/2026-11-19-flows-design.md` (lands with wave 7)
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
7. The operator can create and refine a flow draft by chatting with a session, without rebuilding it in Settings,
   or edit it directly in the console. The operator publishes immutable versions; ccrc ships its own template, and a
   plugin can ship more.
8. Every programme follows one pinned flow version and moves only by the operator's Move to vN; the fleet protocol's
   blocks cannot be edited, removed or reordered.
9. The server enforces every gate it can measure, and the console shows where each programme is on its flow.

**Flows joins Kit (the operator's ruling, 2026-11-30).** The operator asked this coordinator to coordinate Flows too, and to
fold Flows' requirements and goals into this programme rather than start a second one (a coordinator owns one live
programme). The Flows design, with the operator's §13 rulings on Q1 to Q3, is part of Kit. Its built stack (#3082,
#3112 to #3116) lands as Kit waves 7 to 12, and its later waves follow. Conditions 7 to 9 come from that design's goals.
The operator approved them as written the same day (goals modification 135). The goals change itself is modification 132.
The operator added chat-based authoring on 2026-12-04 (goals modification 188; Flows design §14.5). This is authoring
work, separate from the live-engine integration and its gate reviews. The build plan will place it in the Kit sequence.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | W0: measure what a launch can switch off and add, in the launch rig | #3805 | done (merged 2026-11-29) | launch-kit |
| 2 | W1, PR A: model, decider, store, doors, read-only census of the homes | #3823 | done (merged 2026-11-29) | launch-kit |
| 3 | W1, PR B: the console Kit place and its drift report | #3848 | done (merged 2026-11-30) | launch-kit |
| 4 | W2, PR A: the `ccrc` package, the route's `kit` field and the pin, in shadow | #3875 | done (merged 2026-11-30) | launch-kit |
| 5 | W2, PR B: the live arm for one lane (the reviewer role) | — | opened (run 4428) | launch-kit |
| 6 | W3: all lanes live, `ccrc run`, doctor reads what a launch loads | — | planned | launch-kit |
| 7 | Flows W1 and 1b: definitions, store, doors, editor and sharing (supersedes #3082) | #3904 | in fix round 1 (run 4434) | flows-built |
| 8 | Flows W2: a programme pins a flow; the brief measured in shadow | #3112 | planned | flows-built |
| 9 | Flows W3a: the programmes on a flow and where each one is | #3113 | planned | flows-built |
| 10 | Flows W3b: the outcome door, recorded in shadow | #3114 | planned | flows-built |
| 11 | Flows W4a: an attested gate reported with its evidence | #3115 | planned | flows-built |
| 12 | Flows W5a: move a step on the diagram by pointer or keyboard | #3116 | planned | flows-built |
| 13 | W4: the gateway and the launch credential, Linear first | — | planned | gateway |
| 14 | W5: OAuth passthrough and the console sign-in | — | planned | gateway |
| 15 | Flows: the engine live, after its shadow reading | — | planned | flows-live |
| 16 | Flows W4b: the approval and PR-state gates | — | planned | flows-live |
| 17 | Flows: Move a programme to a newer flow version (Q1) | — | planned | flows-live |
| 18 | Flows W5b: the canvas finished, and Hide a template (Q2) | — | planned | flows-live |
| 19 | W6 with Flows W6: a flow's requires joins the kit; plugin templates (K16) | — | planned | flow-layer |
| 20 | Flows W7: harness support levels and the policy hook | — | planned | flows-reach |
| 21 | Flows W8: managed flows | — | planned | flows-reach |

Waves 7 to 12 land PRs already built for Flows. Each is brought onto today's main in a new PR from its own workspace.
The stacked PR it supersedes is closed once it lands. Waves 1 to 6 and 7 onward run side by side, because they touch
different files.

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
- Wave 3 (2026-11-29 to 30, the spec's W1 PR B): five review rounds, the cap of three extended once (routine call: a
  secrets finding was still open and the rounds were converging). The coordinator's rulings:
  - During the build: the layer door refuses a role-scope write while the store is unseeded (`seed-first`, decided in
    L1). An empty stored role list stays a deliberate trim.
  - Round 1 (4 important): a marketplace location keeps a scheme URL only for a named list of schemes (https, http,
    ssh, git, git+https, git+ssh) and is blanked otherwise. A path field is blanked whatever the source kind. Every
    untrusted package is marked in the layer lists and the picker (W1 scope, routine call). A drift row draws its
    home-only items, so it never reads "Same" over them.
  - Round 2 (3 important): a kept scheme URL needs a real host. Every write row, Apply and every Trust toggle are held
    while a store read is in flight. Big call: ccrc's own skills leave the home-only list on the server, in `driftOf`,
    reported by the census from the trees the installer staged (no second list of names).
  - Round 3 (3 important): text after a `?` or `#` is never read as userinfo or host. The hold on the Trust toggle and
    Apply each gets a test. graphify is ccrc's own skill (spec section 2), but no rule can name it yet without a second
    list, so it stays home-only until wave 4's `ccrc` package names it (routine call).
  - Round 4 (2 important): one rule blanks any scheme URL whose text holds an `@` after the end of its authority
    (routine call: the census promises never to print userinfo, and the rule fails toward blank).
  - Round 5: no finding blocks the merge.
  Landed with known limits:
  - A URL with an `@` in its path is blank (its source is still listed by name).
  - An scp source with a user keeps its remote path, and the scp arm's greedy strip can show a later host.
  - Control characters pass the host class (jq escapes them).
  - Several censuses can run at once after rapid writes.
  - "Applying…" stays shown while reads settle after a refused Apply.
  - Two devices writing one layer at once (the door replaces the whole list).
  - `ccrc-overlord` is counted as ccrc's own.
  No deviation number was used. Merged as #3848 through the merge queue.
- Wave 4 (2026-11-30, the spec's W2 PR A): the plan (`docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md`) splits
  the spec's W2 into PR A (shadow) and PR B (the live arm, a new run and the new wave 5). So the later waves moved up
  by one (9 in all). The coordinator's rulings:
  - On the plan: big call, K11's carrier is the route field `kit` (spec amended). A lane's switch to live is the
    operator's. The pin write refusal is deferred to PR B as a gate (routine call). Migration 144 seeds `kit-launch`
    as shadow.
  - During the build: the pin stays off the fleet wire, because `shared/api.ts` sits at its code-line cap and only
    the Kit place reads the pin (routine call). The drift route reads it through its own port, which keeps
    unmeasured, no pin, unreadable and malformed apart.
  - Review 4421, round 1 (0 critical, 2 important): each of the route's two byte bounds gets a case that goes red
    without it. A pin read that failed is never cached as clean. The Kit lane's card line gets its test.
    `kitRouteFor` becomes the one owner of the lane and row gates, fed by lazy readers. The departures from the plan
    are defined as D-9195 (routine call).
  - Review 4427, round 2: no finding blocks the merge. Landed with known limits (routine call):
    - ccd's check of the kit value is not yet held equal to `parseKitRoute`'s grammar, and D-9195 does not name it
      (carried to PR B);
    - `kitRouteFor`'s lazy-reader signature, and its live mint when the row reads live, are recorded in the task note
      but not in a Deviations entry;
    - the Live confirm's shadow-log table does not name `kit-launch` (latent while the gate stands; carried to PR B);
    - two card assertions check the fixture's own order and the same text constant;
    - one plan line still calls `shared/kit.ts` type-only.
  Deviations D-9193 (the kit rides the route and the pin), D-9194 (the ccd/ccd growth waiver) and D-9195 are defined
  in the wave's plan. Task note: `docs/superpowers/programs/kit/w2-one-lane-pr-a.md`.
  Merged as #3875 through the merge queue.
- Wave 5 (2026-11-30, the spec's W2 PR B, building): the plan (`docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md`)
  was approved with its six open choices answered. Its Task 1 stopped as the plan said it would:
  - M4: the bare skill name resolves, so no second prefix is built.
  - M6: the dialog is answered by ccd's existing settle loop. A test pins it, and no settings key is added.
  - M5: `--setting-sources project,local` drops a lane home's own `CLAUDE.md` (user memory). Wave 0's Route B missed
    this file, because its rig placed no instructions file.
  - The coordinator ruled (big call 2417) to measure M7 first. M7: the ancestor `<home>/.claude/CLAUDE.md` still
    arrives as project instructions on both builds, loaded once. On a lane without its own file, the operator's
    instructions reach a kit-launched session the way they reach every session today.
  - So the live arm refuses with `home-instructions-dropped` only on a lane whose home holds its own different
    instructions file. It measures that at every live spawn. Carrying that file by value is owed to wave 6.
  - The wave's deviations are defined in its plan and named here once it lands.
- Flows joins Kit (2026-11-30, the operator's ruling; goals modifications 132 and 135):
  - The plan grew to 21 waves in six epics: launch-kit, flows-built, gateway, flows-live, flow-layer and flows-reach.
    Flows' own wave 6 merges into Kit's flow-layer wave (K16).
  - A deviation block is issued to the Flows waves. The built stack's plans keep the block the operator issued for
    them. Each number is named in this ledger once the plan that defines it is on main.
  - The separate-programme start item was withdrawn.
- Wave 7 (2026-11-30, Flows W1 and 1b): the worker merged `flows-w1` and main into a new draft PR, #3904. It
  resolved eleven conflicts as source and took migration 145.
  - The review judge's structural reasons (one spec per PR, rules files apart) are not acted on (routine call 2432):
    the census pins CLAUDE.md's Flows sentence against the doors in both directions, so they land together, and the
    judge is not a required check.
  - Review 4445, round 1 (0 critical, 5 important): every flow-validation check gets a case that goes red without
    it. Save keeps text typed during the request. The check rules follow the spec (only an approval gate is the
    operator's; a gate carries no prompt).
  - Flows stays off Refined's desk bar below 1200 px in both arms and is reached through the palette, so the five-tab
    bar is never crowded (routine call 2436). A block's diagram position is bounded to 0 to 10000. The wave's plan
    defines both as deviations.
  - Known limits:
    - Deleting a flow deletes its versions while nothing pins one; wave 8 adds the refusal.
    - The Flows writes do not ask the account gate yet; follow-up `flows-doors-account-gate` lands before the engine
      goes live.
    - The writes work while sign-in is dark, as CLAUDE.md now says.

## Carried constraints

- R7: no wave edits a home. A finding that something cannot be switched off without editing a home stops at the
  coordinator and goes to the operator.
- Flows wave 6 merges into Kit's flow-layer wave (the spec's W6, now wave 19) (K16); the Flows spec owes an amendment
  saying so, once it is on main (wave 7).
- Wave 6 owes carrying a lane home's own instructions file by value (wave 5's M5 and M7). Until then a live launch on
  such a lane refuses `home-instructions-dropped`.
- Before the Flows engine acts live (wave 15), the Flows writes ask the account gate and Publish takes a step-up
  (follow-up `flows-doors-account-gate`). Wave 8 refuses deleting a flow that a programme pins.
- Closing a superseded stacked PR (#3082, then #3112 to #3116) is the coordinator's act, once the wave that carries
  it lands. Workers never touch those PRs or their branches.
- Before anything launches live, each of these is built or measured (wave 0's results note; measured in wave 4's
  Task 1, below):
  a home plugin's own tool server stays off under Route B, on a setup where a plugin's server loads at all (the rig
  loads none); a `--plugin-dir` package's own server stays on under `--strict-mcp-config`; and the lane env (by value),
  the status line and ccrc's own hook each arrive through the launch's one `--settings`. Waves 2 and 3 need no live launch.
- Wave 4's `ccrc` package names every skill ccrc installs, graphify included, and the census reads ccrc's own skills
  from it (wave 3's known limit). The staged-tree rule then has one owner, not two.
- A lane's switch from shadow to live is the operator's act from the console, never a session's.
- Wave 4 puts only the `ccrc` package's bytes on the fleet box. A kit naming any other package reads `package-absent`,
  and the live arm refuses it. So the reviewer lane goes live only after one of two steps: the operator trims the
  reviewer role layer to the `ccrc` package alone, or a later wave delivers package bytes through the test box's
  capture (K14).
- Wave 4's Task 1 measured on two builds (2.1.332 and 2.1.330):
  - A home plugin's own tool server reads off under `--setting-sources project,local`.
  - `--strict-mcp-config` drops a `--plugin-dir` package's own server, so the composition uses no strict flag; Route B
    alone switches the home's servers off.
  - The lane env, the status line and ccrc's hook arrive through the one `--settings`.
  - A package's skills are listed as `<package>:<skill>`, for example `ccrc:ccrc-reviewer`. PR B must measure that a
    brief's "Run the ccrc-reviewer skill" resolves to that name before any reviewer launches on its kit.
- PR B's live arm also gates on a deny rule refusing a session's or a child's writes under `~/.cc-sessions/kit/` and
  to a session's kit route file and pin. It ships as one deny-file change with its hook arm, the installer's copy and a
  test that goes red when the rule is deleted. It was deferred from PR A (routine call): in shadow a pin changes no
  launch, and a deny-file change leaves every running child's deny rules not in force until it respawns.
- PR B (wave 5) also owes, from wave 4's reviews (each in the task note's "What PR B owes"):
  - the gate on `kit-launch` lifts only in the same PR as ccd's live arm, because `kitRouteFor` mints `live` whenever
    the row reads live;
  - the drift row carries the `ccrc` package's state, so an unreadable or absent package is never read as "every
    ccrc skill is home-only";
  - ccd's check of the kit value and `parseKitRoute`'s grammar are held equal by a test, order and uniqueness
    included, or ccd's check uses the same grammar;
  - the Live confirm's shadow-log table names `kit-launch`, from the one table the card reads.
- Wave 0's PR stays one PR although the review judge reads its diff over its editorial bound (routine call,
  2026-11-29: the judge is not a required check, and the wave's parts only make sense together).

## Next-wave brief

Wave 5 (the spec's W2, PR B): the live arm for one lane, the reviewer role.
- **Plan first.** The worker reads PR A's plan and task note, writes PR B's plan as a new plan file
  (`docs/superpowers/plans/<date>-kit-w2-live-arm.md`), and mails it for the coordinator's yes before any code.
- **The live arm:** with `kit-launch` live, ccd launches a reviewer on its pinned kit. It uses
  `--setting-sources project,local`, each package by `--plugin-dir`, and the lane env, the status line and ccrc's
  hook in the one `--settings`. There is no strict flag (wave 4's Task 1). The pin decides the launch. A swap, a
  resume, a rescue or a supervisor restart relaunches on the same pin.
- **Gates for the live arm, none optional** (Carried constraints): the pin write refusal (deny rule, hook arm,
  installer copy, a red test, one deny-file change); the `ccrc:<skill>` name measured to resolve from a brief's words;
  the gate lifting in the same PR as ccd's live arm; the drift row's package state; ccd's grammar held equal to the
  server's; the Live confirm's shadow-log line.
- **Unmeasured is never empty.** A launch whose pin, package or route cannot be read refuses with its own reason,
  and never launches on a home's own setup.
- **The switch stays the operator's.** PR B lands with the lane still shadow. A kit naming a package whose bytes are
  not on the fleet box reads `package-absent` and refuses. So the reviewer lane goes live only after the operator
  trims the reviewer role layer to the `ccrc` package, or a later wave delivers package bytes (K14). The coordinator
  raises that choice as an item when PR B lands.
- **Guards:** R7 (no home is edited) and the anti-goals of spec section 9.
