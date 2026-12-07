# Kit wave 15: the Flows engine live, behind its own Shadow lanes row

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** when a programme's coordinator reports an outcome whose edge leads into an instruction or skill block, the engine
can send that block's composed prompt to the session the block's role names, once, through the system-mail writer. It does
this only while the operator has set the new `flows-engine` row Live, and only after the Flows writes ask the account gate.

**Architecture:** one pure decider, `server/src/flows/entry.ts` (L1), turns the outcome verdict, the programme's run facts,
the row's state and the variables into one entry: `shadow`, `send` (target, run, subject, body) or `held <why>`. The outcome
door (`outcomeRoute.ts`, L4) asks it and hands the answer to one store method. That method writes the outcome row and, for a
send, the mail through `insertSystemMailTx` (the body of `queueSystemMail`), in ONE transaction. Protocol blocks stay
observations. The engine writes no run, calls no run route and never dispatches.

**Tech Stack:** TypeScript, Fastify, `node:sqlite`, React, vitest.

**Spec:** `docs/superpowers/specs/2026-11-19-flows-design.md` §3 (anti-goals), §4 (the wave skeleton), §5 (approach A:
instruction and skill blocks entered by mail, shadow first), §11 (protocol blocks are observations; no second writer of run
state). Builds on `plans/2026-11-20-flows-w3b.md` (the outcome door, D-8896, D-9215) and `plans/2026-11-20-flows-w4a.md`
(the attested gate). Ledger: `docs/superpowers/programs/kit.md`, "Carried constraints" (the account gate before the engine
acts live; wave 8's pinned-delete refusal).

## Global Constraints

- **R7:** no home is edited. Nothing goes live on the fleet: the new row ships Shadow, and every test uses fixture HOMEs
  through the harness.
- **One writer per fact.** The run routes stay the only writers of run state; `insertSystemMailTx` stays the body of the
  system-mail writer; `flowsStore.ts` stays the only writer of `flow_outcomes`; `POST /api/coord/lane-arm` stays the only
  writer of a Shadow lanes row.
- **Decide in L1, act in L4.** `entry.ts` decides; the door reads, asks and writes through the store.
- **A coord.db migration only as argued below** (Decision 6), positional, with replay and count tests.
- **No new `shared/api.ts` code line.** The new words live in `shared/flows.ts`, `shared/lane-arm.ts` and `shared/refusal.ts`.
  If the build finds it needs one, it mails the coordinator before writing it.
- **Nothing private** in this public repository. No secret is printed or committed.
- Every test and typecheck runs through `ccrc test --`. The shellcheck ratchet is never run locally. No `gh` call runs in a loop.

## 1. The shadow reading (brief item 4)

The brief asks for the engine's shadow record as it stands on the fleet: how many programmes pin a flow, how many shadow
events there are, and where the shadow disagreed with the coordinator.

**What I could read from this session, measured 2026-12-03:**

| Record | Where it lives | Readable from a worker session? |
|---|---|---|
| Programmes that pin a flow, and their outcomes | `GET /api/flows`, `GET /api/flows/:id/programmes` | **No.** Both are the operator's session-gated reads, and `ccrc-api`'s closed table has no Flows verb. |
| `flow-brief:` shadow events at dispatch (wave 2) | `run_events`, read by `GET /api/runs/:id/record` | **No.** That route takes the box token, but `ccrc-api` has no verb for it. The feed (`feed list`, 2000 newest rows) carries no `flow-brief` line. |
| `flow_outcomes` rows (wave 3b) | the same two Flows reads | **No**, as above. |

Reading coord.db directly is ruled out by the brief. **The numbers are therefore unmeasured here.** The coordinator or the
operator can read them on the Flows page: the programmes list of each flow, and each programme's newest outcome.

**What the code says about the record, read on `origin/main` at `8b6222b82f`:**

- A programme pins a flow only when the operator has set a default flow before its programme row was written
  (`programmeLifecycleStore.ts#mintInTx`, `flowPinSql.ts`). With no default set, no programme pins one and the record is
  empty.
- A `send` shadow verdict needs a reported outcome whose edge leads into an instruction or skill block. In `ccrc@1`, the
  only template, no coordinator-reported outcome does that: `brainstorm` leads to the approval gate, `write-plan` to
  `open-wave`, and `build` is the worker's (its outcome is the wave-done, which the run machine reports). `spec-approved`
  leads into `write-plan`, but approval gates are wave 16 (4b). **So a programme on `ccrc@1`, or on an unedited copy of it,
  records no `send` verdict at all.** Only a flow the operator wrote with chained instruction or skill blocks does.
- **Disagreement cannot be read from the record as it stands.** `flow_outcomes` keeps what the engine would do next, but
  nothing records what the coordinator did next beside it. The nearest proxy is the next reported outcome on the same
  programme: did it name the block the previous row predicted? This plan shows that on the Flows page (Task B6) rather than
  inventing a comparison.

**Conclusion: there is almost certainly too little record to arm on today.** The wave still builds the live arm behind the
row, and the row carries a measured gate (Decision 4), so Live is refused until the record holds enough to judge.

## 2. Decisions

Each decision gives the choice and the reason. Open choices for the coordinator are collected in §5.

### Decision 1. What "live" sends, and to whom (brief item 1)

**The entry point is the outcome door only.** The live arm enters a block when an accepted report's edge leads into an
instruction or skill block (`decideOutcome`'s `next`). That is the one place the engine already decides "what entering would
do" (`wouldSendOf`).

**Blocks reached from a protocol step stay the coordinator's.** `dispatch → build` is the wave brief, which the coordinator
writes and the dispatch route sends; `review → findings → build` is the fix round, sent the same way. Making those live means
the composed brief, which wave 2 tied to `ccrc@2` and the skill split (D-8893). This wave does not send them; wave 2's
`flow-brief:` shadow keeps recording them. Deviation **D-9303**.

**The target session, by the block's role:**

| Role | Target | Resolved from | Held when |
|---|---|---|---|
| `coordinator` | the reporting session (`byId`) | the door has already checked it is the programme's bound coordinator, by its current UUID (D-8985) | never: the reporter exists |
| `worker` | the session of the programme's current work run | `position.ts#currentWorkRun`, the same owner the position reads; `run.sessionId` | the run is not in `ACTIVE_RUN_STATES`, or has no session: `held no-session worker` |
| `reviewer` | the session of the programme's one open review run | a store read of the programme's open review runs, beside the one `flowsStore.ts#flowProgrammes` makes for `reviewOpen` | none open: `held no-session reviewer`; more than one: `held ambiguous reviewer` |
| `operator` | none | validator rule 5: only an approval gate has this role, and a gate is never sent | not reachable |

**The one writer the send goes through: the system-mail writer's body, `insertSystemMailTx` (`coord/rundefsTx.ts`).** It is
how the server's own mail (the wave brief, rejections, the kickoff, stall notices) reaches a session: durable, idle-gated,
delivered by the mail sweep. The dispatch route is ruled out: it moves run state, and a block entry is not a dispatch.
`queueSystemMail` itself is not used, because its dedupe (one outstanding mail per sender, run, recipient and subject) would
silently drop a second step sent to the same session. The entry uses the body inside its own transaction, as
`queueStallNotice` does, with its own exactly-once rule (Decision 3).

- **Sender:** the `coordinator` role (`SYSTEM_MAIL_SENDER_MAP`). A flow is the programme's method, which the coordinator
  follows, and a reply then goes to `coordinator` as every brief's does. No new sender is added.
- **Kind and subject:** `status`, subject `flow-step`, spelled once in `shared/flows.ts` beside the model.
- **Body:** the role's kickoff prefix first (`WORKER_KICKOFF_PREFIX`, `REVIEWER_KICKOFF_PREFIX`; none for the coordinator,
  who is the session reporting), then `renderFlowPrompt`'s text, then one footer line naming the flow, the version and the
  block.
- **Run id:** the target run's for a worker or reviewer; the current work run's for the coordinator, or null before wave 1.

**Absent, busy, child, done by hand:**

- **Absent** (no session for the role): no mail. The row records `held <why>`, the door's answer says it, and the
  coordinator does the step by hand. Nothing retries later: an entry is decided once.
- **Busy:** the mail is queued. Delivery is the mail sweep's, idle-gated as for every brief; the engine never types into a pane.
- **A child** (every worker and reviewer is one): mail is how a child already gets its brief; nothing changes.
- **A missing variable** (`renderFlowPrompt`'s `missing` is not empty): `held missing <vars>`. A prompt with an unfilled
  `{{var}}` is never sent. At the door only `programme.slug` and `run.id` are known, so a prompt naming `plan.path`,
  `wave.tasks` or `review.report` holds.
- **Already done by hand:** the entry happens in the same request as the report, so the engine and the coordinator never
  race for it. The door's answer names what was sent (`entered: sent worker <session> mail <id>`), and the coordinator
  reference says: when the row is Live, report the outcome and do not also send the next step yourself.

### Decision 2. Protocol blocks stay observations (brief item 2)

The live arm adds two writes and no other: one `flow_outcomes` row (as today) and, for a send, one system mail with its
delivery. It never calls `dispatchRun`, `closeRun`, the advance route or any run route. A protocol block or a gate as `next`
answers `observe <step>` or `measure <gate>`, as in shadow, and is recorded with entry `observe`. Task B5 adds a text-scan
guard: no file under `server/src/flows/` imports a run writer (`coord/dispatch.ts`, `coord/close.ts`, `coord/advance.ts`, `coord/runClose.ts`) or
calls `queueSystemMail`, and the store's entry method is the one caller of `insertSystemMailTx` in the flows context.

### Decision 3. Exactly once (brief item 7)

- **Across a restart:** the outcome row and the mail are written in ONE `BEGIN IMMEDIATE` transaction. After a crash both are
  there or neither is. There is no sweeper and no later pass, so a restart has nothing to resend.
- **Across a repeat event:** a report may carry `key` (1 to 80 characters, `[A-Za-z0-9._:-]`). `UNIQUE (program, clientKey)`
  makes it the report's identity, as the mail ingress's `clientKey` does (Overlord wave 164). A repeat with the same key and
  the same body answers the first row (`repeat: true`) and writes and sends nothing. The same key with a different body is
  refused 409 `conflict` (`the key names another report`).
- **A live send requires the key.** While the row is Live, a report whose entry would be a send and which carries no `key` is
  refused 400 before any write. A report that would not send (shadow, observe, measure, held) does not need one. Deviation
  **D-9304**: the spec does not say how an entry is made exactly once.
- **Shadow rows never send later.** Each row records the entry decided at report time (`shadow`, `observe`, `measure`,
  `sent …`, `held …`). Arming the row does not replay older rows.
- **The stored entry and the door's answer name the same facts (review 4868 N1).** The row's `entry` is the door's
  `entered`, word for word: `shadow`, `observe <step>`, `measure <gate>`, `held <why>`, or `sent <role> <session> mail <id>`.
  Inside the one transaction the mail is inserted before the row, so the row is written once with the mail id in it and
  never updated. A repeat answers the stored row's `entered`, so the first answer and every repeat say the same thing, and
  no mail lookup is needed.

### Decision 4. The switch (brief item 3)

One new row in `shared/lane-arm.ts`, `FLOWS_ENGINE_LANE = 'flows-engine'`, last in `LANE_ARM_LANES`, seeded `shadow` by the
migration (Decision 6). No marker to import; no shadow log file (its record is the Flows page); confirm line in
`LANE_ARM_CONFIRM_EXTRA`.

- **legend:** `Flows engine`
- **shadowNote:** `When a coordinator reports a step's outcome, the engine records on the Flows page the step it leads to and
  what entering it would send; nothing is sent.`
- **liveNote:** `When a coordinator reports a step's outcome and the next step is an instruction or skill, the engine mails
  that step's prompt to the coordinator, the run's worker or its reviewer, once. Steps after a dispatch or a review stay the
  coordinator's to send.`
- **Confirm line:** `Its shadow record is the Flows page; read each programme's last outcome first. A copy of the ccrc
  template sends its descriptive one-line prompts as they are written; edit them before going live. A step whose prompt
  names a value the engine does not have is held, not sent.`

**A measured gate.** Live is refused while the record holds fewer than `LANE_ARM_RECORD_MIN['flows-engine']` (3) DISTINCT
reports (programme, block, outcome) recorded in shadow whose verdict is a `send` that Live would not hold: a verdict whose
missing list names a value the live entry does not fill (anything but the run's id) is left out, and a report repeated
counts once (review 4899 F2), so the floor stands for three distinct send verdicts the operator has seen. The threshold has that one name (review 4868 N3); there is no second constant. The count is the server's own read of `flow_outcomes` at the door, so the gate is the
measurement and not a number copied into this plan. The refusal is a new word, `shadow-record-short` (409), whose detail
says `<n> of 3`. Why a gate: §1 shows a programme on `ccrc@1` records no `send` verdict at all, so arming on an empty record
would switch on a lane nobody has seen act. Why 3: it is the smallest count that shows more than one step in one programme
or the same step in two, and the operator can read every row on the Flows page.

The gate rides `laneArm.ts`'s shared refusal (`laneArmRowRefusal`) as a per-lane table, `LANE_ARM_RECORD_MIN`, beside the
W1a baseline rule. The shadow-sends count is a REQUIRED input of `laneArmRowRefusal`, never an optional one, and it is a
measured read: the count, or why it could not be read, which refuses as `unreadable` and is never folded into zero. So the
compiler makes every decider over that rule take it as a required input of its own, and every door supply it from the
store's read (`countShadowSends`) (review 4868 N3): `decideLaneArmPost` (the Shadow lanes card's door, `coord/routes.ts`),
`decideSwitchItemAct`'s own input (the switch-item act, `coord/switchItem.ts`, so the act cannot pass a constant),
`decideLaneArmCoordLive` (the coordinator's quiz Live door, `continuity/quizRoutes.ts`) and `decideLaneArmStartLane` (the
Overlord's start lane, `coord/overlordAutoStart.ts`). The last two refuse every row but W1a's before the rule is asked, so
for them the count changes no answer today; it is required so that a row they ever admit cannot skip it. A switch item
therefore cannot set `flows-engine` Live past the gate (review 4863 F2). The row refuses Live while sign-in is dark, as
every row does (`sign-in-unarmed`).

### Decision 5. The Flows writes ask the account gate (brief item 5)

Every Flows write asks `accounts/gate.ts`, with `cap: null` (no ccd verb), as the Kit writes do. Each refuses `auth-off`
while sign-in is dark and `unauthenticated` without a session. The reads keep no account gate (Kit's reads carry none).

| Door | Step-up | Why |
|---|---|---|
| `POST /api/flows` (new, from a template, import) | no | a draft governs nothing |
| `PUT /api/flows/:id/draft` | no | a draft governs nothing |
| `POST /api/flows/:id/publish` | **yes** | a version can be pinned, and with the row Live its prompts are sent |
| `PUT /api/flows/default` with a flow id | **yes** | it decides which version every new programme pins, the same widening as publish |
| `PUT /api/flows/default` with `null` | no | a narrowing: new programmes then pin nothing |
| `DELETE /api/flows/:id` | no | a pinned flow cannot be deleted (wave 8's `flow-pinned`), so a deletion stops nothing that runs |

The default's step-up is an addition to the ledger constraint, which names Publish only. Deviation **D-9305**.

**Publish carries the draft it publishes (D-9306).** A draft save needs no step-up, so without more a session holding no
step-up could swap the stored draft between the editor's read and the operator's fresh check, and Publish would publish
text the operator never saw. So the publish body is `{ doc }`, the draft on screen: `decidePublish` validates that doc, not
the stored one, and the store's existing `stale` arm publishes it only while the stored draft is the same document
(canonical JSON), else 409
`superseded` ("the draft changed since it was shown"). A publish with no doc is refused `bad-request`. The page sends the
draft it shows (saved first when it had changes), and on `superseded` says so and reads the draft again. This changes the
publish call's shape in `pwa/src/lib/api.ts`, which this plan first said would stay (the coordinator's ruling, found by a
security review of the first push). The gate's
actor is recorded nowhere new: the Flows tables have no actor column, and adding one is not this wave's.

**The PWA:** the Flows page's writes go through the card door and its one `ConfirmItsYou`, as the Kit page's do
(`KitScreen.tsx`, `useStepUp`): the page acts first and shows the step on `step-up-required`. While sign-in is dark, the page
shows the `auth-off` words on the refused act: `FLOW_GATE_TEXT` in `flowWords.ts`, read through `refusalText`.

**Censuses:** `box-token-census.test.ts`'s Flows block and CLAUDE.md's Flows sentence change together ("They ask no account
gate yet, so the five writes also work while sign-in is dark" becomes what this table says). `FLOW_DOORS` keeps its nine
doors; none joins EXEMPT, `SESSION_ONLY` or the box-token lanes; the route counts in `auth-gate.test.ts` do not move. The
five writes join that file's `FLAG_AWARE` set (dark they answer `auth-off`, signed in something else), as Kit's writes did.

### Decision 6. One migration, by position

The next entry after main's last (153 today), positional: whoever lands later renumbers. It adds:

- `flow_outcomes.entry TEXT NOT NULL DEFAULT 'shadow'`: the entry decided at report time. Every existing row was recorded in
  shadow, so the default is true of them.
- `flow_outcomes.clientKey TEXT` and a partial `UNIQUE INDEX flow_outcomes_key_once ON flow_outcomes (program, clientKey)
  WHERE clientKey IS NOT NULL`.
- `INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('flows-engine', 'shadow', 0)`.

Why a migration and not `wouldSend`: `wouldSend` says what entering would do; `entry` says what the engine did. Folding the
second into the first is the overloaded seam the rules forbid. An older build opening the file takes `db.ts` rule 3, ignores
two columns it never names and reads the row as a lane it does not know. Tests: `coord-db`'s count and replay,
`run-close-switch`, `writers-map`, and `limit-samples-store` follow the count, as waves 3b and 4a did.

### Decision 7. Wave 8's refusal stands (brief item 6)

Checked on `origin/main` at `8b6222b82f`: `DELETE /api/flows/:id` answers 409 `flow-pinned` ("pinned by N programmes")
through `coord.deleteFlow`'s `refused` arm (`server/src/flows/routes.ts`). Not rebuilt. PR A's delete test keeps a pinned case
under the account gate.

## 3. The live path, as a figure

```mermaid
sequenceDiagram
    participant C as Coordinator
    participant D as Outcome door (L4)
    participant O as decideOutcome (L1)
    participant E as decideEntry (L1)
    participant S as CoordStore (one transaction)
    participant M as Mail sweep
    C->>D: POST flow-outcome {block, outcome, key}
    D->>D: box token, attribution, ownership, pin
    D->>O: the pinned version and the body
    O-->>D: next block and wouldSend
    D->>E: next, run facts, row state, vars
    E-->>D: shadow, observe, measure, held, or send
    D->>S: outcome row, plus the mail when it sends
    S-->>D: row id, mail id
    D-->>C: next, wouldSend, entered
    M->>M: delivers flow-step mail when the target is idle
```

*Figure 1. One report, one decision, one transaction. Nothing touches a run.*

## 4. Tasks

### PR A: the Flows writes ask the account gate (`flows-doors-account-gate`)

**A1. Server.** `registerFlowsRoutes` takes `gate: AccountGate`; `server.ts` passes `accountGate`. Each write asks first,
before any body or store read, with the step-up of Decision 5 (`PUT /api/flows/default` asks the gate once with no step-up,
then again with the step-up only when the body names a flow, as the Kit layer write does). Tests, in a new
`server/test/flows-doors-account-gate.test.ts`:
- each of the five writes refuses `auth-off` dark and `unauthenticated` with no session, and the store is unchanged (red
  when a write loses its gate call);
- publish and set-default refuse `step-up-required` without a fresh step-up and pass with one (red when the step-up is
  dropped);
- create, draft, delete and clear-default pass with a session and no step-up (red when a step-up is added to a narrowing);
- delete of a pinned flow still answers `flow-pinned` behind the gate;
- the four reads answer dark with no session (red when a read gains the gate).

**A2. PWA.** `FlowsScreen.tsx`'s editor holds one `useStepUp` and one `ConfirmItsYou`, as `KitScreen.tsx` does: Publish and
"Use for new programmes" run through `runAct`, and the operator presses the act again after the step (`useStepUp` never
re-sends an act, so the editor does not either; the Settings cards' card door, with its section context, is not borrowed for
one page). `pwa/src/lib/api.ts`'s Flows calls keep their shapes, except Publish, which carries the draft on screen (D-9306,
Decision 5). The gate's refusals read through `refusalText`
with `FLOW_GATE_TEXT` (`flowWords.ts`), and a refused new flow keeps the list on screen instead of reading as a failed list read. Tests: a write
refused `step-up-required` shows the step and sends nothing more until pressed again; `auth-off` shows its words. Browser on
for this task (it changes the Flows page): one real-Chrome case of the step at phone and desk widths.

**A3. Censuses and words.** `box-token-census.test.ts`'s Flows block, CLAUDE.md's Flows sentence, and the doc lines in
`routes.ts`. `kit.md`'s carried constraint is the coordinator's to strike, on its ledger PR; this PR's task note says so.

### PR B: the live arm, behind `flows-engine`

**B1. The decider.** `server/src/flows/entry.ts` (L1): `decideEntry({ verdict, doc, facts, live, vars, hasKey })` returns
`{ entry: 'shadow' | 'observe' | 'measure' }`, `{ entry: 'held', why }`, `{ entry: 'send', role, toId, runId, subject, body }`
or `{ refuse: 'key-required' }`. Cases in `flows-entry.test.ts`, one per row of Decision 1's table and each held reason,
each red when its branch is deleted: the prefix per role, missing variables, the inactive run, no review run, two review
runs, protocol and gate `next`, Shadow never sending.

**B2. The migration and the store.** Decision 6's entry; `flowsStore.recordFlowEntry(row, send | null)` opens one
transaction and inside it calls `recordFlowOutcome`, which stays the one writer of `flow_outcomes` and is extended with
Decision 6's `entry` and `clientKey` columns; for a send it then calls `insertSystemMailTx`, and it returns both ids. No
second inserter of `flow_outcomes` is written (review 4863 F1). The migration updates the two `schema.ts` comments that
name `recordFlowOutcome` as that table's writer, for the new columns. Also `flowOutcomeByKey` and `countShadowSends`. The
coord-db count, replay and writers-map tests follow.

How the store reaches the mail writer, and where the key is looked up (review 4868 N2): `recordFlowEntry` is a
`flowsStore.ts` function that takes the database handle AND the system-mail writer's port, the `WatcherCoordPort` that
`insertSystemMailTx` already takes. `CoordStore` implements that port, so its one-line delegate passes `this`; no new
port is declared. Inside the ONE `BEGIN IMMEDIATE` transaction, in this order: `flowOutcomeByKey` (when the report
carries a key; a row with that key answers `repeat` when its block, outcome and evidence match, else `conflict`, and
nothing is written either way); then, for a send, `insertSystemMailTx` (the mail and its delivery, whose ids come back);
then `recordFlowOutcome`, with the entry naming that mail id (N1). So a racing repeat meets the first row inside the
transaction and answers `repeat: true`, never the unique index's error.

**B3. The door.** `outcomeRoute.ts` reads the row (`laneArmRowViewOf(FLOWS_ENGINE_LANE, …).live`), the programme's run facts
through the store read the position already uses, and the key; asks `decideEntry`; writes through B2; answers
`{ ok, id, next, wouldSend, entered, repeat? }`. Tests in `flows-outcome-live.test.ts` (Opus subagent, Decision 3's proof):
- **Shadow to live boundary:** with the row Shadow, a report into an instruction block writes a row with entry `shadow` and
  the fixture's mail table gains no row (red when the door ignores the row state).
- **One entry live:** with the row Live, the same report writes one row with `sent …` and exactly one `flow-step` mail with
  its delivery to the resolved session, prefix first.
- **Repeat:** the same report with the same key, sent again, answers the first row with `repeat: true`; the mail table
  still holds one (red when the key check is removed).
- **Restart:** close the store and open it again on the same file (the harness's restart), repeat the report: still one mail.
- **Atomicity:** a delivery insert forced to throw leaves neither the row nor the mail.
- **Key required:** Live, a would-send report with no key is refused 400 and writes nothing.
- **Held:** a worker block with no active work run writes `held no-session worker` and no mail.

**B4. The row.** `shared/lane-arm.ts` (Decision 4's words, `LANE_ARM_RECORD_MIN`), `laneArm.ts`'s refusal, the
`shadow-record-short` word in `shared/refusal.ts` and the PWA's refusal words. Tests: Live refused with fewer than 3
recorded sends and passed at 3 (red when the gate is removed), through the card door and through the switch-item act
(Decision 4: the count is a required input of every decider over the shared rule); an unreadable count refused as
unreadable; refused dark; the card renders the row; the lane-order and
lane-text tests follow.

**B5. The boundary guard.** A text scan in `flows-engine-boundary.test.ts`: no file under `server/src/flows/` imports a run
writer or `queueSystemMail`, and `insertSystemMailTx` has one caller in the context. A planted import is seen (the control).

**B6. The Flows page.** `FlowProgrammeRow.lastOutcome.entered` (absence permits) and the page's line: `sent to <role>`,
`held: <why>`, or `recorded, not sent`. A second line, `the coordinator then reported <block>`, when a newer row exists,
shows whether the shadow's `next` was where the coordinator went. Browser on for this task.

**B7. The coordinator reference.** `ccd/coordinator-skill/references/` teaches `key` on `ccrc-api programme outcome` and the
`flow-step` mail. No clause of the pinned SKILL.md changes.

## 5. Open choices for the coordinator

1. **PR split.** Recommended: this draft PR becomes **PR A** (the plan plus the account gate); **PR B** follows from this
   workspace once PR A merges, or from a second workspace in parallel (its files overlap PR A only in `FlowsScreen.tsx`).
2. **A live send requires `key` (Decision 3).** Alternative: `key` stays optional, and an unkeyed retry is a second entry by
   design. Recommended: required, because a lost answer then a retry is the likeliest repeat.
3. **The gate's minimum (Decision 4): 3 recorded `send` verdicts.** Alternative: no gate, and the confirm line alone. Since
   `ccrc@1` records none, the gate keeps the row refused until an operator-written flow has run in shadow.
4. **The default flow's step-up (Decision 5, D-9305).** Alternative: Publish alone, as the ledger names it.
5. **Sender `coordinator` (Decision 1).** Alternative: `operator`, since the operator wrote the prompts. `coordinator` keeps
   replies on the coordinator's lane.
6. **The shadow reading.** I could not read the numbers (§1). Please read them on the Flows page, or tell me a read I am
   allowed, and I will put them in this plan before the build.

## 6. Claims and peers

Read 2026-12-03. Other workers hold paths this wave touches: `server/src/coord/laneArm.ts`, `server/src/coord/store.ts`,
`shared/refusal.ts`, `server/test/box-token-census.test.ts`, `server/test/single-definition/refusal-table.test.ts` (claims
9002, 9017, 9020), `server/test/auth-gate.test.ts` (8931), `shared/api.ts` (8936) and `server/src/coord/schema.ts` (9011).
`pwa/src/session/SessionFlows.tsx` is held (9022) and this plan does not touch it. Each holder gets a peer packet before an
edit to a held file.

## Deviations found

- **D-9303:** the live arm enters only blocks reached from a reported outcome. A block reached from a protocol step (the
  brief at dispatch, the fix round after review) stays the coordinator's to send through the dispatch route; the composed
  brief goes live with `ccrc@2` and the skill split (D-8893), not in this wave. Spec §5 describes instruction and skill
  blocks entered live without that distinction.
- **D-9304:** an entry is made exactly once by one transaction (the outcome row and its mail) and by the report's `key`,
  unique per programme; a live send requires the key. The spec does not say how an entry is made exactly once.
- **D-9305:** setting the default flow takes the account gate's step-up as Publish does; clearing it does not. The ledger's
  carried constraint names Publish only.
- **D-9306:** Publish carries the draft it publishes (`{ doc }`) and the door publishes it only while the stored draft is
  the same document (canonical JSON), else 409 `superseded`; a publish with no doc is refused `bad-request`. The step-up then binds the text the
  operator saw. This plan's A2 first said the Flows calls in `pwa/src/lib/api.ts` keep their shapes; the publish call does not.
- **D-9307:** the entry decider (`flows/entry.ts#decideEntry`) holds, rather than throws, in two cases the table above calls
  unreachable: a `next` that names no block in the pinned version (`held no-block <id>`) and an `operator` role
  (`held no-session operator`). The validator rules both out for a published version; holding keeps the door total.
- **D-9308:** the Flows page's "Last reported" line no longer ends "(not acted on yet)". Task B6 adds the entry line under it
  (`sent to <role>`, `held: <why>`, `recorded, not sent`), which says what the engine did; once the row is Live the old
  words would contradict it.
