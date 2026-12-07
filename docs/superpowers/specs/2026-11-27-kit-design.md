# Kit: ccrc equips every session itself, the same way on every account and lane

**Spec** · 2026-11-27 · Status: Draft, for the operator · Owner: the operator · Linear: none · Related:
`docs/superpowers/specs/2026-11-19-flows-design.md` (§14.2 harness support, §14.3 required plugins),
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (rings, contexts, the Rejected list)

## In short

Today a session's plugins, skills, MCP servers, hooks and agents come from the account home it happens to run in, and
the homes have drifted apart, so a session that swaps accounts can gain or lose tools mid-programme. This design makes
ccrc the one owner of what a session is equipped with, its **kit**: ccrc keeps a **store** of packages, decides each
session's kit from three layers (**role**, then **project**, then the programme's **flow**), and hands it to the
session at launch; the homes keep only their login and their history. Services that need a login (Linear, Figma,
Atlassian…) are reached through one **ccrc MCP gateway** that holds the credentials on the server, so no secret sits in
a home. The operator's goal: "for the user everything becomes ultra easy and centralised while remaining secure". The
reader must check the decisions in §3 and the order of waves in §8. Flows is part of Kit: the operator can build a
flow by chatting with a session, not only in the console editor. The session drafts; the operator reviews and publishes
(Flows design §14.5).

## 1. Context

The operator, 2026-11-26, after the Flows rulings: "the bigger question here is also how Overlord/ccrc manages plugins
for claude code rather than relying on claude code itself, if working across accounts etc.., we need to consider a way
to standardise all lanes", then "overall idea is that for the user everything becomes ultra easy and centralised while
remaining secure". The same day the operator asked that new features rely less on Claude Code's own surfaces, and
ruled, in one conversation:

| # | Question | Ruling |
|---|---|---|
| R1 | Who decides a session's set? | Ruled: a base per role, extras per project, and what the programme's flow requires |
| R2 | Plugins only, or everything a session is equipped with? | Ruled: the whole kit: plugins, skills, MCP servers, hooks, agents |
| R3 | How does a kit item that needs a login get its credential? | Ruled: ccrc holds one credential per service; sessions reach it through ccrc |
| R4 | How is it built? | Ruled: ccrc composes the kit at each launch (approach A, §6); three parts in the order of §8 |
| R5 | Start it as a programme, coordinated by this coordinator | Ruled: "Get the programme started" |
| R6 | Does session identity need strengthening, even for one person? | Ruled (2026-11-29): yes, "it might be useful"; each launch gets its own credential (§5) |
| R7 | Must Claude Code still run by hand beside ccrc? | Ruled (2026-11-29): yes, "people will want to check stuff"; homes are never emptied (§8) |

## 2. Measured today

- **The homes have drifted.** Measured 2026-11-26 on the reference fleet: 17 account homes hold 5 different plugin
  sets, 7 to 31 installed and 5 to 9 enabled per home. Nothing reports the drift; a swap can change a session's tools.
- **ccrc's own skills are copied into every home.** `_inst_skills` (`ccd/ccrc`) copies the coordinator, worker,
  reviewer, history and linear skills into each rostered home's skills directory; graphify's skill is assembled the
  same way; ccrc's session hooks are installed into each home's settings by `install-session-hooks.sh`. Three
  mechanisms, all writing into Claude Code's home layout.
- **ccd already shapes every launch.** Every spawn carries one `--settings` value (D-5391) into which ccd merges the
  account deny rules, the browser MCP servers' denial (D-8121) and the three fleet pins (D-8173). Every wrapper execs
  Claude Code, the GPT lanes' included, so one launch path reaches every lane today.
- **Claude Code can load a kit for one session.** Measured 2026-11-26 on build 2.1.332's `--help`: `--plugin-dir`
  ("Load a plugin from a directory or .zip for this session only", repeatable), `--plugin-url`, `--mcp-config`,
  `--strict-mcp-config`, `--agents` and `--setting-sources`. Whether `--setting-sources` without `user` stops a home's
  own plugins, hooks, skills and MCP servers from loading is **not yet measured** (wave 0).
- **A per-role launch surface already exists, and Kit extends it.** Each role in `FLEET_ROLES` (`shared/fleetRoles.ts`)
  carries a `launchProfile` (env, settings, auto memory, compaction), projected to `ccd/lib/launch-profiles.json` for
  seven roles (auditor, coordinator, Overlord, plain, replay, reviewer, worker), chosen per session by the server
  (`server/src/continuity/profileLane.ts` writes the route's `profile` and `profiledigest`) and drawn by ccd's
  `_profile_*` functions. The Overlord's profile already launches with `--setting-sources project`,
  `--strict-mcp-config`, `--agents` and staged skills, and the Overlord sandbox's wave 0 measured part of what Kit's
  wave 0 needs. Kit adds packages to that surface; it builds no second carrier beside it (§4).
- **A home's settings carry more than plugins.** The lane's model env block (written by `models-op materialise`),
  merges by `ccrc account` and the status line live in each home's `settings.json`, so switching the home's `user`
  settings source off wholesale would drop lane routing too (§8 wave 0).
- **Linear already works centrally.** Sessions use `ccrc-api linear …` with a key the server holds in the Linear slot
  store; no session holds a Linear key and no Linear MCP server runs in a session. That is R3's model, proved once.
- **The Overlord's doctor line only flags.** `overlord-mods` (`ccd/ccrc-doctor-checks`) fails when an account that can
  serve the Overlord carries a plugin or a foreign hook, because a hook can approve what its launch profile denies. It
  reports; it cannot keep a home clean.

## 3. Decisions

Each row is the operator's ruling (R1 to R5) or this design's call, marked as such.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| K1 | The kit belongs to the session, not the account | per home; per session | Per session: a swap or a resume must never change what a session can do | Agreed |
| K2 | Layers | one fleet set; role + project; role + project + flow | Role, then project, then flow (R1). A layer only adds; a deny is a policy, never a layer | Agreed |
| K3 | Scope | plugins only; the whole kit | The whole kit (R2). Logins, memory and the person's own instructions file stay out | Agreed |
| K4 | How a kit reaches a session | compose at launch; a fresh home per launch; sync every home | Compose at launch (R4): the only one that gives each session its own kit without moving where transcripts live | Agreed |
| K5 | Credentials | per-home sign-in; ccrc holds and proxies; ccrc copies into homes | ccrc holds and proxies (R3); per-home sign-in survives only as a visible fallback | Agreed |
| K6 | The gateway's shape | a CLI per service (as `ccrc-api linear`); one MCP gateway | One MCP gateway: MCP is a standard other harnesses speak, so it serves any future lane (design's call) | Proposed |
| K7 | ccrc's own skills and hooks | keep copying into homes; ship as a package | One `ccrc` package in the store, composed like any other: it retires two install paths (design's call) | Proposed |
| K8 | The pin | re-decide at every spawn; pin per session | Pin: a session's kit digest is fixed at its first launch and reused on swap and resume; "Apply now" is a deliberate restart (design's call, after the Flows Q1 ruling) | Proposed |
| K9 | Context | join C1; join C2; a context of its own | A context of its own, C12 Kit: one model (package, layer, kit, pin), one writer, consumed by C1, C2, C5 and the Overlord; see §7 | Proposed |
| K10 | Updates | follow upstream marketplaces live; capture, check, roll | Capture, check on the test box, then roll at each session's next launch, as Claude Code builds are rolled today (design's call) | Proposed |
| K11 | The carrier | a new projection and timer; the launch profiles; the session's route | The session's route, the launch profile's own per-session carrier: the decided kit (role and project layers) rides one mint-only route field beside `profile` and `profiledigest`, and ccd pins it per session (K13). No profile row gains a key, so every profile digest stays as it is. A second carrier is the parallel mechanism the architecture forbids (design's call after the builder check, amended 2026-11-30 by wave 4's plan, because a per-role file cannot carry the project layer, and writing store data into the fleet's profile file would need a second writer) | Proposed |
| K12 | A session whose role is not known at launch | move the pin when it becomes a coordinator; state the role first; one base for all | Every kit holds the `ccrc` package (all of ccrc's skills, loaded on demand), so a plain session that becomes a coordinator needs nothing new and K8's pin holds (design's call) | Proposed |
| K13 | Who writes the pin | the server; ccd | ccd writes it on the fleet box at a session's first launch, beside `profiledigest`; the server re-measures it. A swap, a rescue or a supervisor restart reuses the local pin and never waits for the server (design's call) | Proposed |
| K14 | Where package bytes come from | a ccd download verb; the server over the agent link; the test box | The test box fetches and checks a package, as it captures Claude Code builds, and the existing capture delivery copies it to the fleet box; no new download path on the fleet box (design's call) | Proposed |
| K15 | Trust | signatures only; trust a source once | The operator's Flows ruling of 2026-11-19 governs: trust a source once, on a notice. A package signed by a key the operator trusts is shown as verified. The sources the homes already install from are listed as trusted at the seed, for the operator to review (design's call) | Proposed |
| K16 | Flows §14.3's install verb | build both; Kit's store serves Flows | Kit's store is the one install path; Flows wave 6 shrinks to "a flow's `requires` joins the union", and the Flows spec is amended to say so (design's call) | Proposed |
| K17 | How Atlassian is reached (the operator's steer, 2026-12-04: "use the Teamwork Graph CLI instead of the MCP") | the remote MCP server through passthrough (W5); Atlassian's CLI, `twg`, in each session with its own sign-in; `twg` on the server behind the gateway | `twg` runs on the server, beside the held credential, and a session reaches it through a `twg` command in its kit that forwards to the gateway (§5.1). Running it in the sessions would put Atlassian's refresh token on the fleet box and need one sign-in per account home (§9), and its installer writes into the homes (R7). K6 stands for the other services; Atlassian is the first CLI arm (design's call on the operator's steer) | Proposed |

## 4. The model

A **package** is ccrc's unit, the one Flows §14.3 defines: a manifest (name, version, source, harnesses), and any of
skills, agents, hooks, MCP server definitions and a part per harness. A Claude Code plugin is a package with one
`claude-code` part, so today's plugins need no repackaging.

```mermaid
flowchart LR
  S["Store<br/>packages by name@version"] --> R["Role layer<br/>coordinator, worker,<br/>reviewer, Overlord, plain"]
  R --> P["Project layer<br/>extras for one project"]
  P --> F["Flow layer<br/>the pinned flow's requires"]
  F --> K["Kit<br/>the union, checked<br/>against policy"]
  K --> Pin["Pin<br/>digest recorded for<br/>this session"]
  Pin --> L["Launch<br/>ccd composes the<br/>harness's flags"]
```
*Figure 1. How a session's kit is decided: the store's packages are selected by three layers, the union is checked
against policy, pinned once for the session, and handed to the launch.*

- **Layers only add.** A role layer, a project layer and a flow layer each name packages; the kit is their union. What
  a session must never have (the Overlord's profile, the account deny rules, the browser servers' default) stays a
  **policy** applied after the union, never a layer, so no layer can widen past it.
- **The role layer is keyed by the launch profile's role** (K11). The role layer, read beside that role's
  `launchProfile`, is joined by the project and flow layers. The kit is decided on the server by a pure decider
  (`decideKit(profile, project, flow, policy, store) -> Kit | refusal`) when the session is minted, and reaches ccd as
  one mint-only route field beside the route's `profile` and `profiledigest`. ccd pins it at the session's first
  launch, so the pin does per session what the profile digest does per role. ccd stays the only component that names
  Claude Code's flags.
- **Every kit holds the `ccrc` package** (K12): ccrc's own skills, which load on demand, so a session's role can become
  clear after launch without its kit changing.
- **A pin** is `(sessionId, kitDigest, packages@versions)`, written by ccd on the fleet box at a session's first
  launch and re-measured by the server (K13). A swap, a resume, a rescue or a supervisor restart reuses it without the
  server. Only "Apply now" in the console, or the session's end, moves it.
- **Unmeasured is never empty.** A first launch whose kit cannot be read refuses with its own reason; it never
  launches a session with no kit or with the home's old set. A session that already holds a pin always relaunches on
  it, so a server outage never stops a swap or a rescue.

## 5. The gateway

The gateway is how a kit item that needs a login works without a secret in any home.

```mermaid
flowchart LR
  Sess["Session<br/>on any account"] -- "MCP over stdio" --> G["ccrc-mcp<br/>on the fleet box"]
  G -- "box token,<br/>session attribution" --> Srv["ccrc server<br/>gateway context"]
  Srv -- "held credential" --> Svc["Service<br/>Linear or Figma"]
  Op["Operator<br/>signs in once, in the console"] --> Srv
```
*Figure 2. A session reaches a service through ccrc: the session's MCP client talks to a small local `ccrc-mcp`
process, which calls the server with the box token and the session's identity; only the server holds the credential.*

- **One sign-in per service**, by the operator, in the console. The credential lives in a server-side slot (as the
  Linear key does today) and never reaches the fleet box, a home, a prompt or a transcript.
- **Service adapters.** Figma uses **remote MCP passthrough** with the held OAuth token. Linear keeps its one owner:
  the gateway calls the server's existing Linear proxy, and `ccrc-api linear` stays beside it for scripts. Atlassian
  uses the server-side CLI adapter in §5.1, not MCP passthrough. All three use the same gateway policy boundary.
- **Every call carries the session's own launch credential** (R6): ccd mints one per launch, hands it to that session
  alone, and the server records it beside the session's pin. The gateway checks it, then the session's kit (a session
  whose kit does not name the service is refused), the outbound masker and a per-service rate budget. A Claude Code
  started by hand has no launch credential, so it never reaches the gateway; `ccrc run` (§7) gives it one.
- **What the launch credential is, honestly.** On one box under one Unix user, a process can read another's
  environment, so it is no wall against a session that goes looking. It makes a cross-session use impossible by
  accident, makes every call attributable to one launch rather than to a name any session can type, and is the
  shape the enterprise edition's per-user isolation makes a real boundary. Widening it to mail, claims and approvals is
  later work of its own (§11).
- **Fallback, visible.** Until a service has an adapter, it keeps its per-home sign-in, and the console shows it as
  "signed in on N of M homes".

### 5.1 Atlassian through its own CLI (amended 2026-12-04)

The operator ruled on 2026-12-04 that Atlassian is reached through Atlassian's Teamwork Graph CLI, `twg`, instead of
its remote MCP server (K17). `twg` covers Jira, Confluence and other Atlassian Cloud services and ships skills.
The [W22 measurement note](../programs/kit/w5a-twg-measure.md) separates vendor claims, unsigned observations and
open questions. Atlassian documents organisation-wide permissions that it enforces upstream. Those settings are
separate from the CLI's help labels and the gateway's own permissions; neither a label nor a vendor permission
can grant access through the gateway.

```mermaid
flowchart LR
  Sess["Session<br/>on any account"] -- "twg and its arguments" --> Shim["twg command<br/>from the kit"]
  Shim -- "launch credential,<br/>named operation and typed inputs" --> Srv["ccrc server<br/>gateway context"]
  Srv -- "checked, server-built argv" --> Twg["twg<br/>on the server"]
  Twg -- "held credential" --> Atl["Atlassian Cloud"]
  Op["Operator<br/>signs in once, in the console"] --> Srv
```
*Figure 2a. A session types `twg` as Atlassian's skills expect, but the command in its kit forwards to the gateway;
the real `twg` runs on the server, the only place that holds the credential.*

- **Kit and server delivery are separate.** `ccrc-twg` carries Atlassian's captured skills and a forwarding command,
  delivered through K14. The test box checks the pinned release before capture. The real binary is delivered and
  pinned separately on the server, never in the fleet kit. This path does not run the vendor installer or let the
  live binary update itself. Atlassian can still enforce a minimum version remotely.
- **The gateway denies by default.** L1 checks launch credential, kit, role, the pinned versioned manifest of named
  operations and typed inputs, and the service budget before the server builds argv. Vendor help is evidence for
  writing the manifest, not permission. Sessions cannot call control commands. The first allow-list excludes
  organisation administration, access management, merge, pipeline and delete. Reviewers and hand runs get only
  explicitly granted reads; permitted writes require a named operation and a role grant. Every call is journalled
  with its launch attribution, without raw sensitive output.
- **Files and output are not forwarded verbatim.** File-bearing operations are refused by default. Any explicitly
  approved operation mediates bounded bytes through server-owned scratch for that call; it accepts no caller-supplied
  server path and returns none, including generated output paths. Classify refusals before masking: the measured
  auth codes are distinct from a device-flow timeout, a usage error and a minimum-version refusal. Return only safe
  status and projected data. Sanitise both streams and all fields, including error summaries, details and
  remediation; neither server paths nor instructions to sign in or run an excluded control operation reach a session.
- **Sign-in in the console, OAuth device grant only.** The Services row starts sign-in in a server-owned slot and
  offers the verification address and code to the operator, not to a kit session. The unsigned probe observed the
  PTY prompt and grant initiation, not completed sign-in. W23 must measure completion, granted scope and sites,
  refresh, revocation and signed-in egress and files before relying on them. Test in server-side staging isolated
  from the fleet and production slots, with a scratch site and a test-only identity unable to reach a real site.
  Record sign-out, revocation and cleanup. No fleet sign-in or API-token fallback.
- **Figma keeps W5 passthrough.** Once this arm is live, remove the old Atlassian MCP adapter from the catalog;
  Atlassian has one path, not two.

## 6. Approaches considered

| Approach | What it is | Trade-off | Status |
|---|---|---|---|
| A. Compose at launch | ccd passes each session's kit as launch flags; homes hold only login and history | Needs wave 0's measurement that a home's own items can be switched off | Agreed |
| B. A fresh home per launch | ccrc assembles a throwaway config home with the kit and the account's login | Strongest isolation, but history, resume and swap-follow read transcripts in the account home; moving that is a large risk for little over A | Rejected |
| C. Sync every home | ccrc writes one desired kit into all homes | Cheapest, but a home serves every session on its account, so the role, project and flow layers are impossible; deepens the dependence on Claude Code's layout | Rejected |

## 7. Where it lives

- **C12 Kit** (new, server): the store's index, the project and flow layers, each role's package list, the policy, the
  pins, the gateway's service registry and its credential slots. A role's package list is data the operator edits;
  the rest of its launch profile stays code, pinned by tests as today, and the two are joined when the profile is
  projected. One writer per fact, in `coord.db`'s `CoordStore` for the layers and pins, and the existing secret
  slot store for credentials. It is its own context because none of C1 (accounts), C2 (spawning) or C5 (programmes)
  owns "what a session is equipped with", and each of them consumes it: C1 for the per-home fallback and the drift
  report, C2 for the spawn, C5 for the flow layer, the Overlord for its role's set.
- **ccd** (fleet box): reads the projection and composes the flags, merging hooks and settings into the one
  `--settings` (D-5391), the way the deny rules arrive. It names `--plugin-dir`, `--mcp-config`, `--agents` and
  `--setting-sources`; nothing else does.
- **The store's files** live on the fleet box under `~/.ccrc/kit/` (packages by name and version, immutable once
  written), written only by the store's own `ccd` verb, server-composed, never a session's.
- **`ccrc run`** (fleet box): the hand-run door, `ccrc run [--role plain] [--project <p>]`, which composes a kit the
  same way and starts Claude Code in the person's terminal; plain `claude` stays exactly as it is.
- **The console**: one Kit place: the packages; the layers per role and per project; the services and where each is
  signed in; and per session, the kit it launched with beside what it would get now.

## 8. Waves

```mermaid
flowchart LR
  W0["W0 Measure<br/>in the launch rig"] --> W1["W1 Store, layers,<br/>shadow drift report"]
  W1 --> W2["W2 ccrc package;<br/>live on one lane"]
  W2 --> W3["W3 All lanes live;<br/>homes untouched"]
  W2 --> W4["W4 Gateway:<br/>Linear first"]
  W4 --> W5["W5 OAuth passthrough:<br/>Figma"]
  W5 --> W5a["W5a Atlassian's CLI<br/>behind the gateway"]
  W3 --> W6["W6 Flow layer<br/>(Flows wave 6)"]
```
*Figure 3. The waves and what each waits for: the gateway (W4) starts once one lane runs live (W2), beside W3; the
flow layer (W6) waits for W3 and for the Flows stack to land.*

0. **Measure**, in the launch rig (`server/test/delegation-rig`: a mock API, a fixture home and a private tmux server; never a live home), starting from what the Overlord sandbox's wave 0 already measured:
   whether a home's own plugins, hooks, skills, agents and MCP servers can be switched off **while the home's `user`
   settings still carry the lane's env and status line** (for example by overriding `enabledPlugins` in the launch's
   `--settings`), or only by dropping the `user` source, in which case the lane env moves into the launch's one
   `--settings` with `models-op` still its one writer; whether `--plugin-dir` loads a plugin's hooks and skills; whether
   `--strict-mcp-config` excludes a home's servers; and what a project's own `.claude` settings still bring. A failed
   measurement comes back to the operator as a decision; it never falls back to writing into homes.
1. **Store, layers, shadow.** The model, the decider, the tables and doors; the store seeded from what the homes hold
   today (the packages most homes enable become the starting role layers, for the operator to trim); and a **drift
   report**: per session, the kit it would get beside what it has. Nothing changes any launch.
2. **The `ccrc` package and one lane live.** ccrc's skills and hooks become one package; ccd composes the kit on one
   lane behind a switch (shadow, then live), with the pin.
3. **All lanes live; homes untouched** (R7). Every lane composes its kit and switches the home's own items off at
   launch; the homes themselves are never edited, so Claude Code run by hand in them works as before. `overlord-mods`
   reads what a ccrc launch actually loads, not what a home holds. `ccrc run` starts a hand session with the plain
   role's kit and a launch credential, for when a person wants the kit by hand.
4. **The gateway, Linear first**: `ccrc-mcp`, the server side, attribution, the kit check and the masker, proved on the
   one service whose credential ccrc already holds.
5. **OAuth passthrough**: the console's sign-in for a remote MCP service, then Figma. (Built and proved on Atlassian's
   MCP server before the operator's steer of 2026-12-04; Atlassian moves to 5a.)

   5a. **Atlassian's CLI behind the gateway** (§5.1): W22 (5a.0) measures unsigned `twg` and records the constraints.
   W23 (5a.1) builds the package, server arm and console sign-in behind a Shadow lanes row, and owns isolated
   authenticated staging. Measurement of initiation is not signed-in acceptance.
6. **The flow layer**: a pinned flow's `requires` joins the union (Flows wave 6, after the Flows stack lands).

Later, not in this programme: another harness's last step (Flows §14.2's adapter seam), and an organisation's managed
kit, which is the enterprise edition's.

## 9. Anti-goals

The design has failed, even if it works, if:

- a swap, a resume or a restart changes what a session can do;
- a credential lands in a home, on the fleet box, in a prompt or in a transcript;
- a session can widen its own kit, install a package, trust a source or read a stored credential;
- the server gains a way to run arbitrary commands on the fleet box (the exec surface stays closed);
- the Overlord launches with a hook its profile did not approve;
- a session launches with no kit, or the home's old set, because the kit could not be read;
- Claude Code run by hand in a home stops working or changes, because ccrc edited the home.

## 10. Security

- **Who acts**: installing, trusting, changing a layer, signing in to a service and "Apply now" are the operator's,
  session-gated doors in the console. Each joins the door census. None is a session's: the session hook and the child
  deny file refuse the store's verb and every write under `~/.ccrc/kit/`, as they do for account management.
- **Trust**: the Flows ruling of 2026-11-19 applies: anything may be added; a package from an unknown source shows a
  notice and an offer to trust that source, after which it is not asked again; the confirm screen lists what each
  package brings, and a hook gets a warning line.
- **Hooks are the risk**: a package's hook runs in every session that has it and can approve what a guard denies. The
  Overlord's role layer accepts no package with a hook unless the operator approves that package for the Overlord.
- **The `twg` arm (§5.1)** runs one fixed server binary with server-built argv and no shell. Start with a cleared
  environment and a fixed, explicit set of server-owned values. No session environment or alternative token or user
  inputs are passed; any widening of the noncredential set requires explicit operator approval. The fleet box's exec
  surface stays closed.

## 11. Where things stand

**Agreed**
- R1 to R5 (§1): layers role, project, flow; the whole kit; credentials held by ccrc; compose at launch; a programme.
- R6 (2026-11-29): each session gets its own launch credential, useful on a single-person install too.
- R7 (2026-11-29): running Claude Code by hand beside ccrc stays fully supported; the homes are never emptied.
- The operator's steer (2026-12-04): Atlassian through its Teamwork Graph CLI instead of its MCP server (K17, §5.1).
- The operator's steer (2026-12-04): Flows can be authored in session chat as well as in the console editor
  (Flows design §14.5). Publishing and moving a programme stay separate operator acts.

**Waiting on you**
- K6 to K16 (§3) are this design's calls; approve them with the design, or change any.
- K17's shape, with `twg` on the server behind the gateway and not in the sessions, is this design's call on your
  steer. It keeps the done-condition "no credential on the fleet box". Overturn it if you want `twg` in the sessions
  instead: that means Atlassian's token on the fleet box and one sign-in per account home.
- If wave 0 finds a home's own items cannot be switched off at launch without editing the home, that comes back to you
  as a decision, because R7 rules out emptying the homes.

**Later**
- The launch credential for mail, claims and approvals, beside the gateway.
- Another harness's launch step, once the harness adapter seam exists.
- An organisation's managed kit, in the enterprise edition.
