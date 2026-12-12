# Coordinator unattended work: a turn-close check and a stall-watch lane

**Spec** · 2026-12-12 · Status: Proposed · Owner: the coordinator · Linear: none · Related:
[coordinator autonomy](2026-11-09-coordinator-autonomy-default-design.md),
[worker stall watch](2026-09-29-worker-stall-watch-design.md),
[stall watch settings](2026-10-05-stall-watch-settings-design.md),
[session continuity](2026-09-23-session-continuity-design.md),
[programme work map](2026-11-16-programme-work-map-design.md),
[collaboration (produced clock, §6.1)](2026-12-01-overlord-collaboration-design.md),
plan [`2026-12-12-coordinator-unattended-work.md`](../plans/2026-12-12-coordinator-unattended-work.md)

## In short

A coordinator can go idle while work it owns sits unattended. One run is parked but still reads `working`, a step
of the same programme is ready with no owner and no dependency on it, and the coordinator handles its mail, answers a
renewal or resumes from a compaction, and ends its turn. Nothing moves the ready step, and the stall watch cannot see
it. This spec fixes that in two layers. **Layer 1** is a turn-close check, written as coordinator skill references and
carried into every resume path: before going idle the coordinator either moves an authorised ready step or leaves
evidence of why it is not moving. **Layer 2** is a new lane inside the stall pass, the **unattended-step lane**,
shadow-only behind a Shadow lanes row of its own, `stall-unattended`. It measures a **ready step** from records the
server already keeps, only while none of the programme's other work is moving. It ages the step on a clock that only
progress on that step can move, nudges the coordinator first, and reaches the operator only once the row is Live. The
reader must check §3 (what counts as a ready step), §4 (what moves the age) and the three open points under "Waiting
on you".

## 1. Context

This section says what goes wrong today and why neither the coordinator skill nor the stall watch catches it.

### 1.1 The failure shape

A programme has two threads. Thread A's run is parked: its worker waits on another programme, an operator item or a
scoped wait, and the run still reads `working`. Thread B is a plan ticket that is ready: nothing it needs is missing,
nobody holds it, and it does not depend on thread A. The coordinator wakes for mail, a renewal handover ask or a
compaction resume, deals with that, and ends its turn. Thread B waits for hours.

Clause 21 of the coordinator contract already forbids this ("A parked thread never parks the programme … and ends its
turn only when none is left or its children hold the work"). But nothing makes the coordinator run that test at the
moment it ends a turn, and nothing measures it afterwards.

### 1.2 Why the stall watch misses it

Measured by reading `main` on 2026-12-12.

| Detector | What it reads | Why it stays silent here |
|---|---|---|
| `coord-ball` mail rung | the ball on each claimed run with a worker | no verdict when any claimed run is `dispatched`, `working` or `merging` (`server/src/coord/coordBall.ts#stallCoordBallMailStep`); the parked run is `working` |
| `coord-ball` operator push | the same ball, after 30 hours | same reason, and far later |
| `quiet` ladder | the parked worker's own silence | a coordinator `wait:` hands the ball to the coordinator, so the worker is rightly not chased; the ready step has no worker at all |
| idle nudge | a coordinator's newest `run_events` time | any run event on the parked run keeps it fresh (A6 follow-up R11), and it only fires after an idle compaction |
| every arm | mail exchange or turn times | renewal handover mail, probes, acks and notes are mail or turns, so a clock built on them is reset by housekeeping |

*Table 1. Every existing detector reads a run or a session. None reads a step that has no run yet.*

The worker side already met the same trap. The produced clock (collaboration design §6.1,
`server/src/coord/producedClock.ts`) stops a nudge to a worker from resetting the worker's quiet time. It went in as a
Shadow lanes row, `stall-produced`, with record-only feed lines and no new stall arm. This spec follows that shape for a
coordinator's ready step.

## 2. Words used here

These terms are used with one meaning throughout.

| Word | Meaning |
|---|---|
| step | one plan ticket of a programme (`plan_tickets`), the unit a work run carries |
| ready step | a step that §3 measures as independent, eligible and unowned |
| owner | a non-terminal run that holds the step's ticket (`runs.ticketId`) |
| moving run | a run of the programme measured as making progress now (§3.5) |
| programme-wide hold | a recorded fact that stops every dispatch of the programme (§3.7) |
| suspension | a fact that stops the lane acting for now but keeps the episode and its age (§4.1) |
| scoped fact | a fact about one run or one thread: a `wait:` mail, an item, a block naming a run |
| episode | one stretch in which a step is ready and the programme is not held (§4) |
| progress | an event on the step itself that ends its episode (§4.2) |
| current phase | the first live phase, in order, that has not finished and is not empty (§3.2) |

## 3. The ready step

This is the definition everything else rests on. Each condition names the record that decides it and what makes it
unmeasured. Unmeasured never permits an act, and it is never read as "not ready": it is its own answer.

```mermaid
flowchart TD
  S["Programme: lifecycle active,<br/>bound coordinator read"] --> H{"Programme-wide hold?<br/>(§3.7)"}
  H -- "yes" --> X1["No episode<br/>(an open one ends: held)"]
  H -- "unmeasured" --> U["Unmeasured:<br/>no act, counted"]
  H -- "no" --> M{"Any moving run?<br/>(§3.5)"}
  M -- "yes" --> X1
  M -- "unmeasured" --> U
  M -- "no" --> T["Each ticket of the plan"]
  T --> C{"Work-map status<br/>not-started? (§3.1)"}
  C -- "no" --> X2["Not a candidate"]
  C -- "unmeasured" --> U
  C -- "yes" --> K{"Declared ticket of kind<br/>work, task or bug?"}
  K -- "no" --> X2
  K -- "yes" --> P{"Listed by the current phase,<br/>not carried out? (§3.2)"}
  P -- "later phase or carried" --> X3["Not ready: sequenced"]
  P -- "in no phase" --> X5["Not ready: unsequenced"]
  P -- "plan has no phases" --> Q1["Source 'active-epic':<br/>shadow only (Q1)"]
  P -- "yes" --> D{"A live block names<br/>this ticket? (§3.3, Q2)"}
  D -- "yes" --> X4["Not ready: deferred<br/>with a wake"]
  D -- "no" --> R["Ready step"]
  Q1 --> D
```
*Figure 1. Deciding a ready step, first match down the chart. Every "unmeasured" exit stops the decision for that
programme or ticket and records nothing as ready.*

### 3.1 The candidate: a declared ticket the work map reads `not-started`

The work map is the one owner of a ticket's status (`server/src/coord/workMap.ts#workMapOf`, "THE one place a
ticket's status … is decided"). A candidate is a ticket whose status is `not-started` (Table 6 row 14): not dropped or
done, no open operator item on its run or its operator-act checkpoint, and no non-terminal run holding it. (The
`closed` status cannot occur today: the plan read always passes an empty `closed` map.)

Statuses that are never candidates: `waiting-on-you`, `queued` (a `planned` run already holds it, see Later),
`blocked`, `stuck`, `working`, `in-review`, `merging`, `done-unverified` and every terminal status. `state-unknown` is
unmeasured for that ticket.

The candidate must also be:

- **declared**: of kind `work`, `task` or `bug`, and not an automatic ticket (`isAutoTicketKey`). A failed run's
  automatic ticket goes back to `open` and reads `not-started`, but the wave's next run is its retry path, not a step of
  its own. A `follow-up` is "work left for later" by its own definition, so it is never ready by itself;
- **planned by the coordinator**: its `source` is `plan`, or the current phase references it by its own key. A ticket a
  worker, a review or the Linear capture filed into an epic that a phase references whole does not become ready until
  the coordinator names it in the phase;
- **not worked elsewhere**: a ticket whose stored state is `started` with no run (imported as started) is excluded;
- in an epic whose state is `planned` or `active`, not in the upkeep epic and not a fleet ticket (`isFleetTicketKey`).

A plan whose work map source is not `plan` (`runs`, `declared-empty`, `ended`) yields no candidates.

*Footing: sourced (`shared/plan.ts`, `server/src/coord/planPolicy.ts#isAutoTicketKey`,
`server/src/coord/planStore.ts#onRunAdvancedInTx`, `workMap.ts`).*

### 3.2 The sequence: the current phase

A plan carries no per-ticket dependency (measured: `plan_tickets` has no such column, `PlanTicketBody` has no such
field). What it does carry is the coordinator's declared sequence: ordered **phases** that reference epics and tickets
(work map design §3). The current phase is the first live phase, in phase order, whose `finish` is null and that is not
empty. Empty means nothing counts in it: no references, only empty epics, or only dropped, closed or carried-out
tickets. The work map never finishes an empty phase, so it is skipped, and the skip is counted on the record.

A candidate is ready only when the current phase **lists it and has not carried it out**. A carry
(`plan phase-ref`, `op: 'carry'`) keeps the ticket's reference row in the phase it left, with `carriedTo` set, and adds
it to the later phase. So "the phase references it" is not enough: the item's phase entry for the current phase must
read `carriedTo === null`. A carried ticket is sequenced, which is exactly what a carry records: "this slipped behind
something".

Two more exits, so no ticket is dropped without a word: a ticket that no live phase references reads `unsequenced`
(counted, never ready), and a later-phase ticket reads `sequenced`.

A plan with no phases has no declared sequence. Treating every candidate there as ready would make every backlog
ticket an alert. So an unphased plan's candidates in an `active` epic (one some run has already started) are measured
under a second source word, `active-epic`, and recorded in shadow only. They never nudge until the operator rules Q1.
The phase source is `phase`.

### 3.3 Independence: what a real dependency looks like

Independence is read from what the coordinator declared, never inferred from the parked run. A candidate is not ready
when either:

- it sits in a later phase, or was carried out of the current one (§3.2), or
- a live `block` call names its ticket. This needs Q2: today a block names an optional run and programme, never a
  ticket.

An open programme edge (`needs-landed`, `needs-decision`) is a forecast of the waves left. It names no step, so it never
makes a step dependent (D7). A `needs-decision` edge does hold the operator rung (§3.8).

### 3.4 Owner

A step is unowned when no non-terminal run holds its ticket. That is part of `not-started` already (rows 7 to 13 read
the holding run's state first). A genuinely working owner therefore makes the step `working`, never a candidate. A
parked owner of a different ticket changes nothing for this one.

### 3.5 Children holding the work: the moving-run hold

Clause 21 lets a coordinator end its turn when "its children hold the work". A coordinator that runs one wave at a
time, behind a review gate, a landing order or shared files, is doing that correctly even though the phase lists more
tickets. So the lane opens an episode only when **no run of the programme is moving**. A run is never judged by its
state word alone (an arbitrary `working` run is exactly the parked case); it is moving when one of these is measured:

| Run | Moving when | Read through |
|---|---|---|
| `dispatched` or `working` work run | its worker produced within the last 30 minutes, and no coordinator `wait:` stands after that production | the produced clock (`producedClock.ts#producedStart`), the stall facts' ball |
| review run | `dispatched` or `working`, with its reviewer produced within 30 minutes | the same |
| work run at `awaiting-review` | a review run of it is open and moving | the run's review series |
| work run at `merging` or `closing` | always: the landing line holds it | the run's state |

*Table 2. What makes a run moving. Mail to a worker is not production, so a coordinator nudging its parked worker does
not make that run moving (the produced clock's own rule).*

A moving run is a programme-wide hold: an open episode ends `held:moving`, and a new one opens when nothing moves. A
`planned` run and a `working` run whose worker has not produced for 30 minutes are not moving. An unmeasured produced
clock is unmeasured for the programme.

### 3.6 Authorised

The coordinator decides by default (clause 21), so a ready step inside the declared plan is authorised to dispatch
unless the dispatch itself would be refused.

| Condition | Owner | Reading |
|---|---|---|
| the programme has a bound coordinator | programme lifecycle (`programmeLifecycleStore.ts#programmeRowOf`, `programs.coordinator`) | none: no episode; a read that throws: unmeasured |
| the fleet cap has a free slot | `CoordStore` caps and `capsCountedRuns` | full: suspension `cap-full` (§4.1) |

### 3.7 Programme-wide holds, suspensions and scoped facts

Only a fact that stops every dispatch of the programme is a programme-wide hold, and only a hold ends an episode. A
declared stop that the coordinator can renew (a block) suspends instead, so one call record cannot reset the age.
Every scoped fact leaves other steps alone. This follows clause 21 ("A parked thread never parks the programme").

| Fact | Owner | Scope | Effect |
|---|---|---|---|
| `$REG/coordinator-paused` | coordination pause | fleet | hold |
| programme lifecycle `paused`, `done`, `abandoned` | `programs.state` | programme | hold; `unknown` is unmeasured |
| plan ended (`planEnd`) | plan store | programme | hold |
| a moving run (§3.5) | runs, produced clock | programme | hold |
| `stall-watch-disabled` | stall settings | fleet | the lane does nothing |
| a live block with no run, read by `program` | call record (`coordinator_calls`) | programme | suspension `block` |
| a live block with neither run nor programme, made by the bound coordinator | call record (`liveBlocksOf`) | coordinator | suspension `block` |
| `mail-disabled` | registry file | fleet | mail holds; records go on |
| a live block naming a run | call record | that run | none |
| a `wait:` mail | mail | that run | none |
| an operator item, blocking or not | ledgers | its run, checkpoint or thread | none on r1 and r2 (D1); holds r3 (§3.8) |
| an open programme edge | programme facts | forecast | none (D7); a `needs-decision` edge holds r3 |
| a pending coordinator timer | continuity timers | the coordinator | none (A6 follow-up R8 stays open) |

*Table 3. Holds end an episode; suspensions keep it (§4.1); the last five rows leave other steps alone.*

The block is read by `program` for a programme-scoped block, so a hand-over does not hide the old coordinator's block,
and by `madeBy` only for a block that names no programme.

### 3.8 What the operator owes: the r3 hold

The coordinator rungs (r1, r2) respect scope. The operator rung (r3) respects something else: it never tells the
operator about a step while the operator owes that programme an answer, because the answer may be what the step waits
for. r3 holds while the programme has any open operator item or open ask, an unratified goals version, a pending spec
modification or end proposal, or an open `needs-decision` edge. The step stays on the record, and the operator sees the
owed item on Waiting on you instead.

### 3.9 Unmeasured inputs

Any of these makes the reading for that programme (or that ticket) unmeasured. Unmeasured opens no episode, ends none,
sends nothing, and is counted on the record so a broken reader is visible.

- the plan, its phases or the work map's inputs cannot be read;
- a run the work map needs cannot be read, or a ticket reads `state-unknown`;
- the current phase holds a `done-unverified` ticket whose reason is a failed read (`the evidence was not read`, or an
  unreadable landing line): the phase's finish is then unknown, not "unfinished";
- the programme lifecycle reads `unknown`, or the lifecycle row, the call record, the pause marker, the caps or the
  produced clock cannot be read.

Coordinator-side doubt (absent, unmeasured live word, pending dialog, account limit) is not an input to readiness. It
only suspends acting (§4.1).

## 4. The age that housekeeping cannot reset

This section defines the clock. Its rule: **the age belongs to the step, not to the coordinator**. Nothing the
coordinator does that leaves the step as it was can move it.

### 4.1 The episode

An episode opens the first time the lane observes a step ready while the programme is not held. Its start is stored
when it opens (§6.4), so a server restart does not move it (the stuck verdict's rule A63: ages come from stored
times). It ends when progress happens on the step (§4.2) or a programme-wide hold appears.

Two kinds of suspension stop the lane acting without ending the episode:

| Kind | Facts | After it clears |
|---|---|---|
| deferring | the coordinator busy (its live word is not `idle` under the keystroke reading), a pending dialog, mail queued to it | the next idle pass may act at once: a busy housekeeping turn must never buy time |
| blocking | `cap-full`, an account limit, a renewal in progress, a programme or coordinator `block` | a 10-minute grace before a rung, so a coordinator gets one chance to act after the obstacle goes |

*Table 4. Suspensions. Neither kind moves `startedAt`.*

A renewal in progress is read from the continuity generation machine before the binding, and stays a suspension until
the new generation's first turn ends. An unobserved gap in the stall pass (`STALL_CLOCK_GAP_MS`, the rule that drops
the other arms' clocks, D-3750) keeps every stored `startedAt`, but no rung is done until the lane has judged one full
pass after the gap.

```mermaid
stateDiagram-v2
  [*] --> Open: step ready, nothing moving, not held
  Open --> Open: housekeeping (mail, acks, renewal,<br/>notes, timers, other runs' events)
  Open --> Deferred: coordinator busy, dialog,<br/>queued mail
  Deferred --> Open: idle again (act at once)
  Open --> Blocked: cap-full, limit,<br/>renewing, block
  Blocked --> Open: cleared (10-minute grace)
  Open --> Ended: progress on the step
  Deferred --> Ended: progress, or a hold
  Blocked --> Ended: progress, or a hold
  Open --> Ended: hold (paused, ended, moving run)
  Ended --> [*]
```
*Figure 2. An episode's life. Only progress on the step or a programme-wide hold ends it. A suspension pauses the
lane but keeps the age running.*

### 4.2 What counts as progress, and what never does

| Counts as progress (ends the episode) | Never counts |
|---|---|
| a run opens holding the ticket (status leaves `not-started`) | any mail to or from the coordinator, acks included |
| the ticket is dropped or done | the renewal handover ask, the handover note, probes, the card |
| the ticket is carried out of the current phase | thread notes, work-state updates, call records of kind `routine` or `big` |
| the ticket's epic is dropped, or the plan ends | timers set or fired |
| a live block names the ticket (once Q2 lands) | `wait:` mail, blocks naming a run, items raised on another thread |
| the bound coordinator's session id changes (a fresh coordinator gets a fresh window) | a rebind of the same session to a new conversation (D-9495), so renewal and `/clear` change nothing |
| a programme-wide hold appears, a moving run included | events on the parked run or any other run |
| | a `plan put` that leaves this ticket's status and phase unchanged |
| | remaining-work statements and programme edges |
| | the coordinator's own turns, compactions and resumes |
| | programme or coordinator blocks (they suspend, §4.1) |

*Table 5. The two columns are exhaustive for the lane: an event in neither column is treated as "never counts" until a
spec change adds it.*

## 5. Layer 1: the turn-close check

This section puts the check into the coordinator's own procedure. It is skill text, carried through the references
and every resume path, and it keeps every existing gate: the cap, the pause, review, landing and every SAFETY rule.

### 5.1 Where it sits in a turn

```mermaid
flowchart LR
  W["Wake: mail, renewal card,<br/>compaction resume"] --> M["Ordinary handling:<br/>mail, acks, asks, the probe"]
  M --> R{"Urgent checkpoint<br/>ending this turn?"}
  R -- "yes" --> N["Note: check owed<br/>by the next generation"]
  R -- "no" --> C["Turn-close check (§5.2)"]
  C --> O{"Every ready step<br/>moved or explained?"}
  O -- "no" --> C
  O -- "yes" --> E["End the turn,<br/>naming the next wake"]
  N --> E
```
*Figure 3. The check runs after ordinary handling and before every turn end. An urgent checkpoint (a renewal handover,
a context-limit compaction, an operator's stop) may end the turn early; the resumed generation then runs the check
before its first turn ends.*

### 5.2 The check

For each programme this session coordinates:

1. Read the measured state, not memory: `runs list`, `plan show <slug>` (its work map and phases), the open items,
   this session's live blocks and held mail. Clause 23 already asks for this after a compaction or renewal.
2. Name each open thread as one of: **moving** (§3.5), **parked** (an owner that waits on something named), or
   **ready** (a step §3 would read as ready).
3. For each ready step, do exactly one:
   - **advance it**: open its run with its ticket and dispatch, under the cap and every gate (clause 21 decides by
     default);
   - **sequence it**: if it really depends on something, carry it to a later phase, or (after Q2) record a block that
     names the ticket and its wake;
   - **hand it over**: if only the operator can unblock it, raise the item (clause 20), naming the step.
4. For each parked `working` run, make sure its `wait:` mail stands (clause 16) and record its wake as a block on that
   run.
5. Leave the evidence below, then end the turn.

| Outcome | Evidence it leaves | Who can read it |
|---|---|---|
| advanced | a run holding the ticket, dispatched | the server (work map, runs) |
| moving | a moving run (§3.5) | the server |
| sequenced | a recorded carry, or a block naming the ticket with its wake | the server (plan, call record) |
| handed over | an operator item naming the step | the server (ledgers) |
| parked | a `wait:` mail and a block on the run with its wake; a thread note per run | the server and the next generation |
| nothing left | the turn's text says so; work state reads `waiting` with the wake | the operator and the next generation |

*Table 6. Every outcome leaves something the server or the next generation can read. Prose in the turn alone is never
the evidence, except for "nothing left".*

### 5.3 Where the text lives

The contract has 6 bytes left inside its restore budget (`server/test/skill-size-ratchet.test.ts`,
`CONTRACT_BUDGET_BYTES` 16,950 against 16,944 used, measured 2026-12-12), and SKILL.md sits at its file cap. A new
clause is not possible without a budget ruling, and no pinned clause may be rewritten (D-8807). Clause 21's last
sentence already states the obligation; the check is its procedure. So layer 1 is an additive packet of new text in
places nothing pins whole:

| Place | Change | Pins that move |
|---|---|---|
| `references/turn-close.md` | new file: §5.1 and §5.2 in full, and how to answer an `unattended:` mail | new; the reference census suites read every reference, so it must pass their scans |
| `references/decision-procedure.md` | a new closing section pointing at it from "End the turn only when …" | none (sentences pinned, appending is free) |
| `references/wave-steps.md` | a new section after "Keeping your own work state", which stays verbatim (D-9432) | none |
| `references/resume.md` | a new §8, "The check a resumed coordinator owes" | none |
| renewal first prompt | a new row `coordinator-renewal-first-prompt` in `shared/injected-prompts.mjs` (an `exact` text), and the coordinator's entry in `FIRST_PROMPT_OF_ROLE` pointing at it; the shared `renewal-first-prompt` row, used by six other roles, does not change | `single-definition/injected-prompts.test.ts`, `injected-prompts-characterization.test.ts` |
| coordinator compact text (`shared/fleetRoles.ts`, `compactText('coordinator', …)`) | written for the summariser, as a thing to keep: "…, and that the turn-close check is owed before the first turn ends", inside the 600-character cap (496 today) with no quote character | the projection `ccd/lib/launch-profiles.json` and `launch-profiles-file.test.ts` |
| revive kickoff (`programResumeKickoff`, `shared/api.ts`) | the same sentence after the existing text | `references/resume.md` §4 quotes it, so both move in one commit |

*Table 7. Layer 1's text, all additive. Q3 asks whether the operator wants a contract clause instead.*

## 6. Layer 2: the unattended-step lane

This section specifies the server side. It adds no stall arm, no scheduler, no poller, no automatic dispatch and no
pause bypass: a lane called from the stall pass, a Shadow lanes row, one table, and record-only feed lines, the shape
`stall-produced` already has.

### 6.1 Placement

- **Not a `StallArm`.** Adding to `STALL_ARM_MAP` would ripple through total records in `stall.ts`
  (`STALL_ARM_WAVE`, `STALL_RUNG_RECIPIENTS`), the arm census in `stall-vocabulary.test.ts`, the practice triggers, and
  `stallNotifyDelivery`, which reads the stall ladder: the switch D3 rejects. `stall.ts` is over its growth cap
  (D-8635). So the lane has its own vocabulary (D6).
- **Vocabulary (L0):** a new file `shared/unattended.ts` (its source words, end words, rung numbers and mail prefix),
  and a new Shadow lanes row `stall-unattended` in `shared/lane-arm.ts` (legend, shadow and live notes,
  `LANE_ARM_SHADOW_LOGS` entry `null`, a `LANE_ARM_RECORD_MIN` floor).
- **Decider (L1):** a new file `server/src/coord/unattended.ts`: readiness from the work map's items, the moving-run
  and hold facts, the episode steps and the rung verdict. Pure, `now` as an argument. It reuses `stallSessionHolds`,
  `stallMailDisabledHold` and the session reading's keystroke policy, as `coordBall.ts` does.
- **Lane (L4):** a new file `server/src/coord/unattendedLane.ts`: gathers the facts through their owners, calls the
  decider, writes episode rows, feed lines and mail.
- **Wiring:** one call from `server/src/watch.ts#stallPass`, placed after the `stall-watch-disabled` return and
  **before** the `stallCandidates` read, because its subjects are programme bindings, not runs: an unreadable candidate
  list must not silence it. Its subjects are the programmes whose lifecycle reads `active` and that have a bound
  coordinator, so a programme with no open run is covered too.
- **The work map's inputs:** the plan read gathers `WorkMapInput` in `workOf`, a closure inside
  `server/src/coord/planRoutes.ts`, including the run verdicts reader the stuck and blocked rows need. The lane reads
  the same facts through the same code, never a second gatherer, so the plan's first wave moves `workOf` out of the
  route with characterization tests first.

### 6.2 Rungs

| Rung | When | To | Shadow (row Shadow) | Live (row Live) |
|---|---|---|---|---|
| r1 | the episode open 30 minutes, not suspended, past any grace, the coordinator idle with nothing queued to it | the coordinator | feed line "would nudge" | system mail `unattended:<program>:<ticketId>:<startedAt>:r1` |
| r2 | the same episode, 60 minutes after r1, the same conditions | the coordinator | feed line "would nudge again" | system mail `…:r2` |
| r3 | the same episode, 4 hours after r2, and nothing owed by the operator (§3.8) | the operator | feed line "would tell the operator" | push, only when the row is Live and escalation is effective (`stall-watch-escalate`, or a level that sets it) |

*Table 8. Three rungs per episode, never a fourth. Each rung is done once per episode key.*

Two rules keep the lane from piling onto a coordinator:

- **One mail per coordinator per pass**, naming every programme it holds an r1 or r2 for, oldest episode first, with
  the count of the others.
- **No r1 or r2 within 30 minutes of any stall-watch mail to the same coordinator** (a `stall:` notice of `coord-ball`
  or any other arm, read with the same sent-mail check, `stallSelfMail`). The two lanes cannot race.

The thresholds sit above coord-ball's 20 and 30 minutes, and the 4-hour operator rung is far below coord-ball's
30-hour push because the step is a measured fact, not an inference from silence. *Footing: judgement; the shadow record
measures whether they fit (§6.6).*

### 6.3 The nudge mail

- **Subject prefix `unattended:`, never `stall:`.** The mail push lane classifies any mail from `operator` whose subject
  starts `stall:` as a stall report and pushes it to the operator's phone (`stall.ts#STALL_REPORT_PREFIX`,
  `stallMailClass`, `watch.ts` `pushNewMail`). The new prefix is added to `pushNewMail`'s record-only predicates, so a
  nudge never reaches the operator, and to `stall-vocabulary.test.ts`'s rule that no class prefix starts another.
- **Sender** `operator`, the stall watch's `STALL_SENDER`.
- **Written** by `rundefsTx.ts#queueRunlessNoticeTx` inside the lane's own transaction, with the `rNAt` mark, so the
  mark and the mail commit together (A6 R2). `queueRunlessNotice` itself opens a transaction and `tx` is not
  re-entrant, so it is not the call. The subject is deduplicated across every delivery state.
- **Body:** the programme, the ticket's key, the phase that lists it, when its episode started, the programme's parked
  runs, and the four answers of §5.2 step 3. Ticket titles are coordinator-written text and ride inside the fenced
  untrusted block (`untrustedBlock`), as the block-wake mail does (A6 R6). The coordinator answers by acting; the mail
  asks for no reply.

### 6.4 The record: episode rows and feed lines

| Field | Meaning |
|---|---|
| `program`, `ticketId`, `ticketKey` | the step |
| `source` | `phase` or `active-epic` (§3.2), and the ticket's own `source` (plan, worker, inbound) |
| `coordinator` | the bound coordinator's session id at open |
| `startedAt` | when the episode opened, stored at open |
| `endedAt`, `endedBy` | when and why it ended: `progress:<what>`, `held:<word>`, `coordinator-changed` |
| `r1At`, `r2At`, `r3At` | when each rung was done |
| `delivery` | `shadow` or `live`, as the row read when the rung was done |
| `parkedRuns` | the programme's `working` runs that were not moving at open: the failure shape |
| `contextAtR1` | at r1: the runs in review or merging, open items and asks, and whether a carry followed within 30 minutes |
| `unmeasured`, `suspendedMs` | passes read unmeasured, and time spent suspended, while the episode was open |

*Table 9. One row per episode in a new table, `coord_unattended_episodes`, with one writer, the store method the lane
calls. Its key `(program, ticketId, startedAt)` is also the key of every rung (§6.5).*

**Why a table and not feed rows.** The produced clock keeps its whole shadow record in the feed, with `hasNotice` and
a `dedupeKey` as its once-only mark. That works for a one-shot line. An episode needs a stored start that survives a
restart, a closed state with an end word, and a countable set of closed episodes for the Live floor; feed rows hold
none of the three. That is the "legitimately different" reason for a new owner. The table and the row's
`lane_arm_settings` seed (`'stall-unattended', 'shadow'`) go in one migration entry, as the produced clock's entry did,
and the `coord-db` schema-version pins move with it.

**Feed lines.** Each rung done in shadow writes one record-only feed line through
`notify(…, 'record-only', { dedupeKey, lane: 'stall unattended' })`, guarded by `hasNotice`, after the transaction that
marks `rNAt`, as `producedLane.ts` does. Losing a line on a feed archive failure is the accepted residual; the table
still holds the rung. A second line, "moved anyway", is written when an episode whose r1 was done in shadow ends by
progress within 30 minutes of that r1.

### 6.5 Episode key and dedupe

- Key: `(program, ticketId, startedAt)`. A new episode for the same ticket (after a hold, or after the ticket reads
  `not-started` again) has a new `startedAt`, so a new key and a fresh r1.
- Each rung is done at most once per key: the row's `rNAt` column is the once-only mark, a compare-and-set.

### 6.6 Enablement: one switch, the existing owner, a real floor

The lane is armed by its Shadow lanes row, `stall-unattended`, and by nothing else. The card is the existing owner of
"one switch per shadow lane" (D-8274), and the `stall-produced` row is the precedent for a stall-watch change armed
there. The stall watch's level ladder and its markers keep their meaning for every other arm, which is how the lane
stays in shadow even where `stall-watch-w2-live` or a level has made the existing rungs live (D3).

- Shadow is the default and the reading under any doubt (`laneArm.ts#laneArmRowViewOf`).
- **The floor is a per-lane count.** Every door that enforces `LANE_ARM_RECORD_MIN` today passes one count, the Flows
  engine's shadow sends (`coord.flowShadowSends()`, at the lane-arm route, the switch-item act, the Overlord start pass,
  the store and the quiz routes). The build replaces that argument with one table from lane to count reader, read by
  `laneArm.ts#laneArmRowRefusal` alone: `flows-engine` keeps `countShadowSends`, `stall-unattended` reads the episode
  table.
- **What the floor counts:** shadow r1 rungs (would-be mails, not episodes), at least 20, from at least 3 programmes,
  over at least 3 calendar days. Below that, Live is refused `shadow-record-short`.
- **Live also waits on Q2's answer.** Until a coordinator can defer a step cheaply, a nudge it cannot answer without
  rewriting its phases is noise; the plan's live wave depends on Q2.
- r3 additionally needs effective escalation, the gate every other operator push follows.
- `stall-watch-disabled` stops the lane entirely; `mail-disabled` holds r1 and r2 (the record goes on).

### 6.7 What it never does

- It never dispatches, opens a run, carries a ticket, records a block or edits a plan.
- It never types into a pane. Its only outputs are rows, feed lines, system mail and (r3, Live) one push.
- It never reads a run as moving by its state word alone, and never reads a `wait:` mail, an item or a run-scoped block
  as a programme-wide hold.
- It never acts on an unmeasured input, and never folds unmeasured into "not ready".
- It never moves or reads the clocks of the existing arms, and it changes no existing rung.
- It never bypasses `coordinator-paused`, `stall-watch-disabled` or `mail-disabled`.
- It adds no timer, scheduler or poller: it runs inside the stall pass at the stall pass's cadence.

## 7. Fit with the existing owners

Every fact the lane needs already has an owner, except the episode. This table is the reading list for the build and
the check for the "one writer per fact" rule.

| Fact | Owner | Read through |
|---|---|---|
| a ticket's status, phases, carries, the current phase | `workMap.ts#workMapOf` | `workOf`, moved out of `planRoutes.ts`, not copied |
| ticket kind, source, state, epic state, upkeep, fleet | plan store | `planOf` |
| the programme's coordinator | programme lifecycle | `programmeRowOf` (`programs.coordinator`) |
| programme state | `programs.state` | the lifecycle store |
| a worker's or reviewer's production | the produced clock | `producedStart`, from the same inputs the stall pass builds |
| live blocks | call record | by `program`, and by `madeBy` for a block naming no programme |
| pause, kill switches | registry markers, stall settings | `StallSessionInput.coordinationPaused`, `stallArmingOf` |
| the cap | caps | `capsCountedRuns` and the configured cap |
| the coordinator's live word, dialog, limit | session reading | `stallSessionHolds`, `turnSays('keystroke', …)` |
| a renewal in progress | continuity generation machine | `server/src/continuity/fleetGeneration.ts` |
| what the operator owes | ledgers, asks, goals, modifications, edges | their existing reads (§3.8) |
| stall-watch mail already sent | mail | `stallSelfMail` |
| the row's Live reading and its floor | Shadow lanes card | `laneArmRowViewOf`, `laneArmRowRefusal` with the per-lane count |
| the episode | **new**: the lane itself | `coord_unattended_episodes`, one writer |

*Table 10. One new fact, the episode, with one writer. Everything else is read from its owner.*

Why a new lane and not a change to `coord-ball`: coord-ball judges the ball on runs that exist; this lane judges a step
that has no run. Its subjects (programmes, not claimants), its clock (the episode, not the exchange) and its holds
(§3.7, not §8.3's) all differ, and changing coord-ball is out of scope. The two share the session holds and the mail
writer, and the 30-minute rule of §6.2 keeps them from racing.

## 8. The release gate: the fixture and its controls

The operator's gate becomes the first red test of the layer-2 wave. It runs the real path: a fixture `coord.db` opened
by the real `CoordStore`, a plan put through the real plan store, runs, mail and notes written through their real
writers, then the lane and the decider from the stall pass, with only the clock and the session readings faked.

| Case | Setup | Expected |
|---|---|---|
| F | phase 1 lists tickets A and B; A's run dispatched, then parked: a `wait:` mail to its worker, state `working`, no production since; B not started; the coordinator idle; between passes at +10, +20 and +40 minutes, a renewal handover ask and its handover note, two mail acks, a thread note, and a coordinator mail to A's worker with no `wait:` | an episode for B opens at the first pass; its `startedAt` never moves; r1 is done at +30 in shadow with one "would nudge" line; on `main` today nothing is recorded (red first) |
| C1 working owner | as F, but B is held by a dispatched run whose worker produces | no episode for B |
| C2 real dependency | as F, but B was carried to phase 2 | no episode for B (the carried row in phase 1 does not count) |
| C3 programme-wide pause | as F, with `coordinator-paused` present | no episode; an open one ends `held:paused` |
| C4 unmeasured | as F, with the plan read failing; separately, the lifecycle reading `unknown`; separately, the candidate list unreadable | the first two: no episode, no rung, the unmeasured count rises; the third: the lane still runs |
| C5 scoped wait | as F; the parked run's `wait:` is the only wait | the episode for B opens and r1 is done |
| C6 scoped item | as F, plus a blocking operator item on run A | the episode for B opens and r1 is done; r3 holds (§3.8) |
| C7 moving sibling | as F, plus a third ticket whose run's worker produced 10 minutes ago | no episode; when it stops producing for 30 minutes, an episode opens then |
| C8 coordinator busy | as F, the coordinator reads `working` from +25 to +50 | r1 waits until idle, then is done at once with the first `startedAt` |
| C9 blocking suspension | as F, a programme block from +5 to +45 | the episode keeps its `startedAt`; r1 is done 10 minutes after the block lapses |
| C10 progress | as F; at +35 the coordinator opens B's run | the episode ends `progress:run-opened`, with a "moved anyway" line |
| C11 same-session rebind | as F; at +15 the binding moves to a new conversation of the same session | the episode keeps its `startedAt` |
| C12 empty phase | as F, with phase 1 left empty and A and B in phase 2 | phase 2 is current; the skip is counted |
| C13 gap | as F, with no pass between +10 and +50 | no rung at +50; r1 at the next judged pass |
| C14 Live | as F with the row Live | r1 is one system mail with the exact `unattended:` subject and no push; a second pass sends nothing |

*Table 11. F is the operator's fixture. C1 to C4 are its named controls, and C5 and C6 are the scoped-wait and
scoped-item controls. C7 to C14 pin the moving-run hold, the suspensions, the progress rule, the rebind rule, the phase
rule, the gap rule and the delivery.*

The release is reported as four separate facts, never one: the PR **merged** (its merge commit), the **release** that
contains it (its tag), the **rollout** (each box's measured version), and the **shadow observation** (the floor's
counts, "would nudge" and "moved anyway" counts and the context at r1 over the window, read from the table).

## 9. Decisions

Each decision is marked Agreed when it follows from a ruling or from the code, and Open when it waits on the operator.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Items and waits as holds | any blocking item holds (coord-ball, §8.3); only programme-scoped ones; none | none for r1 and r2: clause 21 says a parked thread never parks the programme, and the brief says a scoped item never holds (D-9588); r3 holds while the operator owes anything | Agreed |
| D2 | The shadow record | `run_events` rows; run-less log lines (A6 R10); feed rows alone; an episode table plus feed lines | the table plus record-only feed lines: the lane is run-less, a log line is not countable, and an episode needs a stored start and a closed state (D-9589) | Agreed |
| D3 | The switch | stall levels and `stall-watch-w2-live` (§8.3's arming); a new marker; a Shadow lanes row | a Shadow lanes row, as `stall-produced` did; it stays shadow while other rungs are live (D-9590) | Agreed |
| D4 | Where the age lives | the coordinator's exchange or turn clock; the step's episode | the step's episode, stored at open, ended only by progress or a hold | Agreed |
| D5 | Subjects | open-run claimants; bound coordinators of active programmes | the binding, so a programme with no open run is covered | Agreed |
| D6 | A stall arm, a change to coord-ball, or a lane | a new `StallArm`; change coord-ball; a lane of its own | a lane: an arm ripples through `stall.ts`'s total records past its growth cap and reads the stall ladder | Agreed |
| D7 | Programme edges | an open edge holds; ignored | ignored for r1 and r2 (an edge names no step); a `needs-decision` edge holds r3 | Agreed |
| D8 | Moving runs | any `working` run holds (coord-ball); none holds; a measured moving run holds | a run measured moving holds the programme: clause 21's "children hold the work", read from the produced clock, never from a state word | Agreed |
| D9 | Blocks | a programme block ends the episode; suspends it | suspends, with a 10-minute grace after it lapses: a renewable call record must not reset the age | Agreed |
| D10 | Thresholds and pacing | coord-ball's 20 and 30 minutes; 30, +60, +4 h with one mail per coordinator per pass | 30, +60, +4 h, one mail per coordinator per pass, 30 minutes clear of any stall mail; the shadow record tests them | Agreed |
| D11 | The Live floor | one shared count; a per-lane count of episodes; a per-lane count of would-be mails across programmes and days | 20 would-be r1 from 3 programmes over 3 days, read per lane | Agreed |
| D12 | Unphased plans (Q1) | nothing measured; active-epic tickets nudge; active-epic recorded in shadow only | recommend: record `active-epic` in shadow only until the record shows its noise | Open |
| D13 | A step-scoped dependency (Q2) | carry to a later phase only; a block that names a ticket; a new per-ticket `after` field | recommend: a block that names a ticket, one optional column on the call record | Open |
| D14 | Layer 1's home (Q3) | a contract clause (needs a budget ruling); references and resume surfaces | recommend: references and resume surfaces, all additive | Open |

## 10. Promise delta

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```

## 11. Testing and proof

- The release-gate fixture and controls of §8, red first on `main`, run through `ccrc test`.
- L1 decider tests for every branch of Figure 1 and every row of Tables 2 to 5 and 8, one case per condition.
- A mutation for every new guard, run with the coordinator references' mutation runner: each hold and each suspension;
  each "never counts" row (a mutant that lets a handover note, an ack, a same-session rebind or a programme block end or
  restart an episode must go red); the moving-run rule read from a state word; a scoped fact read as programme-wide; the
  carried-out check; the empty-phase skip; the once-only rung mark; the `unattended:` prefix's record-only push; the
  per-lane floor; the escalate and operator-owed gates on r3.
- Layer 1: pins for the new reference file's key sentences and the added resume sentences, and the existing census
  suites (`coordinator-skill`, `coordinator-skill-autonomy`, the size ratchet) green with no pinned text changed.
- Shadow observation before Live: the floor met, the "moved anyway" share and the context at r1 read and reported.

## Where things stand

### Agreed

- The two layers, their order (layer 2 in shadow first, layer 1 as an additive packet beside it) and the release gate
  as its first red test, from the operator's request relayed in the brief.
- D1 to D11, each following from a ruling or from the code as the table says. The design-lens panel (eligibility,
  false positives, fit with the owners) shaped D6, D8, D9, D10 and D11, §3.1, §3.2, §3.8, §4.1, §6.3 and §6.6.

### Waiting on you

- **Q1. Unphased plans.** A plan with no phases declares no sequence. Recommended: measure its candidates in an
  `active` epic under the source word `active-epic`, in shadow only, and decide whether they may nudge once the record
  shows how noisy they are. It beats "nothing measured", which leaves a blind spot in exactly the plans that never
  adopted phases, and "nudge now", which turns every backlog ticket of an active epic into an alert.
- **Q2. A step-scoped dependency.** Today a coordinator can only say "this step waits" by carrying it to a later
  phase. Recommended: one optional ticket column on the call record's `block`, so "waits on X, wake me at Y" can name
  a step, lapse like every block and resurface if forgotten. It beats carry-only (a phase is a stage, not a
  dependency) and a per-ticket `after` field (a second dependency mechanism beside the call record, with no wake and no
  lapse). The lane's Live waits on this answer (§6.6).
- **Q3. Layer 1's home.** The contract has 6 bytes left and no pinned clause may be rewritten. Recommended: the
  references and resume surfaces of Table 7, which carry the check to every generation without touching the contract;
  clause 21's last sentence already states the obligation. The alternative is a new clause 26, which needs a raise of
  the contract budget and the count word.

### Later

- **Queued runs.** A `planned` run that holds a ticket and is not blocked is also a step nobody moves, but
  open-before-close (wave N+1 opened while wave N is in review) makes most of them dependent. Brought back when the
  shadow record shows how many episodes would come from it.
- **A paused landing line** on a ticket's own project as a suspension, brought back if the context at r1 shows it.
- **A labelled sample.** Putting a sample of shadow r1 rungs through the label queue, so the Live decision reads a
  labelled true-or-false share, brought back if "moved anyway" and the context at r1 prove too weak.
- **A coordinator's own timer as a hold** (A6 follow-up R8) and **the idle nudge's staleness clock** (A6 follow-up
  R11), unchanged here.

---

*Written by Claude for the coordinator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
