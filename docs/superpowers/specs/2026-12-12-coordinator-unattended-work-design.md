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

A coordinator can go idle while work it owns sits unattended. One run is parked but still reads `working`. A step of
the same programme is ready, with no owner and no dependency on the parked run. The coordinator handles its mail,
answers a renewal or resumes from a compaction, and ends its turn. Nothing moves the ready step, and the stall watch
cannot see it.

This spec fixes that in two layers:

- **Layer 1** is a turn-close check, written as coordinator skill references and carried into every resume path.
  Before going idle, the coordinator either moves an authorised ready step or leaves evidence of why it is not moving.
- **Layer 2** is a new lane in the stall pass, the **unattended-step lane**. It is shadow-only behind a Shadow lanes
  row of its own, `stall-unattended`.
  - It runs after the existing judges, reading the inputs they built through one named seam.
  - It measures a **ready step** from records the server already keeps. While a run of the programme is moving by its
    worker's own work, the step's episode is suspended, never restarted.
  - It ages the step on a clock that only progress on that step can move.
  - It nudges the coordinator first, and reaches the operator only once the row is Live.

The reader must check §3 (what counts as a ready step), §4 (what moves the age) and the three open points under
"Waiting on you".

## 1. Context

This section says what goes wrong today and why neither the coordinator skill nor the stall watch catches it.

### 1.1 The failure shape

A programme has two threads:

- **Thread A's run is parked.** Its worker waits on another programme, an operator item or a scoped wait, and the run
  still reads `working`.
- **Thread B is a plan ticket that is ready.** Nothing it needs is missing, nobody holds it, and it does not depend on
  thread A.

The coordinator wakes for mail, a renewal handover ask or a compaction resume. It deals with that and ends its turn,
and thread B waits for hours.

Clause 21 of the coordinator contract already forbids this: "A parked thread never parks the programme … and ends its
turn only when none is left or its children hold the work". But nothing makes the coordinator run that test at the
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
`server/src/coord/producedClock.ts`) keeps a nudge to a worker from resetting the worker's quiet time. It went in as a
Shadow lanes row, `stall-produced`, with record-only feed lines and no new stall arm. This spec follows that shape for a
coordinator's ready step.

## 2. Words used here

These terms are used with one meaning throughout.

| Word | Meaning |
|---|---|
| step | one plan ticket of a programme (`plan_tickets`), the unit a work run carries |
| ready step | a step that §3 measures as independent, eligible and unowned |
| owner | a non-terminal run that holds the step's ticket (`runs.ticketId`) |
| moving run | a run of the programme whose worker's own work moved within the last 30 minutes (§3.5) |
| in-place run | a run its claimant works itself, with no worker (`rundefs.ts#actsOnClaimant`, D-6096) |
| failed-retry ticket | a declared ticket that reads `not-started` after its last run failed; the retry path owns it (§3.1) |
| programme-wide hold | a recorded fact that stops every dispatch of the programme (§3.7) |
| suspension | a fact that stops the lane acting for now but keeps the episode and its age (§4.1) |
| scoped fact | a fact about one run or one thread: a `wait:` mail, an item, a block naming a run |
| episode | one stretch in which a step is ready and the programme is not held (§4) |
| progress | an event on the step itself that ends its episode (§4.2) |
| current phase | the first live phase, in order, that has not finished and is not empty (§3.2) |
| the judged inputs | the per-run `StallInput` and per-session `StallSessionInput` the stall pass built this pass (§6.1) |
| not-ready ending | an open episode's end when a measured reading no longer reads its ticket ready (§4.1) |

## 3. The ready step

This is the definition everything else rests on. Each condition names the record that decides it and what makes it
unmeasured. Unmeasured never permits an act, and it is never read as "not ready": it is its own answer.

```mermaid
flowchart TD
  S["Subject: active with a bound coordinator,<br/>or holding an open episode (§3.6)"] --> H{"Programme-wide hold?<br/>(§3.7)"}
  H -- "yes" --> X1["No episode<br/>(an open one ends: held)"]
  H -- "unmeasured" --> U["Unmeasured:<br/>no act, counted"]
  H -- "no" --> M{"Any moving run?<br/>(§3.5)"}
  M -- "yes" --> X7["No new episode;<br/>an open one is suspended"]
  M -- "unmeasured" --> U
  M -- "no" --> T["Each ticket of the plan"]
  X7 --> T
  T --> C{"Work-map status<br/>not-started? (§3.1)"}
  C -- "no" --> X2["Not a candidate"]
  C -- "unmeasured" --> U
  C -- "yes" --> K{"Declared ticket of kind<br/>work, task or bug?"}
  K -- "no" --> X2
  K -- "yes" --> F{"Last run failed?"}
  F -- "yes" --> X6["Not ready: failed-retry,<br/>counted"]
  F -- "no" --> P{"Listed by the current phase,<br/>not carried out? (§3.2)"}
  P -- "later phase or carried" --> X3["Not ready: sequenced"]
  P -- "in no phase" --> X5["Not ready: unsequenced"]
  P -- "plan has no phases" --> Q1["Source 'active-epic':<br/>shadow only (Q1)"]
  P -- "yes" --> D{"A live block names<br/>this ticket? (§3.3, Q2)"}
  D -- "yes" --> X4["Not ready: deferred<br/>with a wake"]
  D -- "no" --> R["Ready step"]
  Q1 --> D
```
*Figure 1. Deciding a ready step, first match down the chart. Every "unmeasured" exit stops the decision for that
programme or ticket and records nothing as ready. A moving run still reads the tickets, so an open episode whose ticket
stopped being ready ends `not-ready` while it is suspended (§4.1).*

### 3.1 The candidate: a declared ticket the work map reads `not-started`

The work map is the one owner of a ticket's status (`server/src/coord/workMap.ts#workMapOf`, "THE one place a
ticket's status … is decided"). A candidate is a ticket whose status is `not-started` (row 14):

- it is not dropped or done;
- no operator item is open on its run or its operator-act checkpoint;
- no non-terminal run holds it.

The `closed` status cannot occur today, because the plan read always passes an empty `closed` map.

Statuses that are never candidates: `waiting-on-you`, `queued` (a `planned` run already holds it, see Later),
`blocked`, `stuck`, `working`, `in-review`, `merging`, `done-unverified` and every terminal status. `state-unknown` is
unmeasured for that ticket.

The candidate must also be:

- **declared**: of kind `work`, `task` or `bug`, and not an automatic ticket (`isAutoTicketKey`). A failed run's
  automatic ticket goes back to `open` and reads `not-started`, but the wave's next run is its retry path, not a step of
  its own. A `follow-up` is "work left for later" by its own definition, so it is never ready by itself;
- **planned by the coordinator**: its `source` is `plan`, or the current phase references it by its own key. A ticket
  can be filed into an epic that a phase references whole, by a worker, a review or the Linear capture. It does not
  become ready until the coordinator names it in the phase;
- **not worked elsewhere**: a ticket whose stored state is `started` with no run (imported as started) is excluded;
- **not a failed retry**: a declared ticket whose work map item carries `lastFailedRunId` is never ready for any rung.
  It stays with the retry path, which reviews and fix rounds own. The lane records it under its own class,
  `failed-retry`, with its count per programme (§6.4), so the shadow observation shows how often it happens;
- **in a live epic**: one whose state is `planned` or `active`, not the upkeep epic and not a fleet ticket
  (`isFleetTicketKey`).

A plan whose work map source is not `plan` (`runs`, `declared-empty`, `ended`) yields no candidates.

*Footing: sourced (`shared/plan.ts`, `server/src/coord/planPolicy.ts#isAutoTicketKey`,
`server/src/coord/planStore.ts#onRunAdvancedInTx`, `workMap.ts`).*

### 3.2 The sequence: the current phase

A plan carries no per-ticket dependency. Measured: `plan_tickets` has no such column, and `PlanTicketBody` has no such
field. What it does carry is the coordinator's declared sequence: ordered **phases** that reference epics and tickets
(work map design §3).

**The current phase** is the first live phase, in phase order, whose `finish` is null and that is not empty. Both words
are the work map's own (`workMap.ts`, the phase loop):

- **empty** means a phase with no counted ticket of its own and nothing carried out of it (`own === 0 && carried ===
  0`). That covers no references, only empty epics, or only dropped or closed tickets. The work map never finishes an
  empty phase, so the lane skips it and counts the skip as `skippedEmpty`;
- **finished** includes a phase whose every ticket was carried out (`own === 0`, `carried > 0`): the work map reads it
  finished, with the carry times as its finish. The lane skips it as finished, not as empty, and counts nothing.

A candidate is ready only when the current phase **lists it and has not carried it out**. A carry (`plan phase-ref`,
`op: 'carry'`) keeps the ticket's reference row in the phase it left, with `carriedTo` set, and adds it to the later
phase. So "the phase references it" is not enough: the item's entry for the current phase must read
`carriedTo === null`. A carried ticket is sequenced, which is exactly what a carry records: "this slipped behind
something".

Two more exits, so no ticket is dropped without a word. A ticket that no live phase references reads `unsequenced`
(counted, never ready). A later-phase ticket reads `sequenced`.

**Plans with no phases.** Such a plan has no declared sequence, and treating every candidate there as ready would make
every backlog ticket an alert. So an unphased plan's candidates in an `active` epic (one some run has already started)
are measured under a second source word, `active-epic`. They are recorded in shadow only, and never nudge until the
operator rules Q1. The phase source is `phase`.

### 3.3 Independence: what a real dependency looks like

Independence is read from what the coordinator declared, never inferred from the parked run. A candidate is not ready
when either:

- it sits in a later phase, or was carried out of the current one (§3.2), or
- a live `block` call names its ticket. This needs Q2: today a block names an optional run and its programme, never a
  ticket.

An open programme edge (`needs-landed`, `needs-decision`) is a forecast of the waves left. It names no step, so it never
makes a step dependent (D7). A `needs-decision` edge does hold the operator rung (§3.8).

### 3.4 Owner

A step is unowned when no non-terminal run holds its ticket. That is part of `not-started` already: rows 7 to 13 read
the holding run's state first. A genuinely working owner therefore makes the step `working`, never a candidate. A
parked owner of a different ticket changes nothing for this one.

### 3.5 Children holding the work: the moving-run hold

Clause 21 lets a coordinator end its turn when "its children hold the work". A coordinator that runs one wave at a
time, behind a review gate, a landing order or shared files, is doing that correctly even though the phase lists more
tickets. So the lane opens no episode while **a run of the programme is moving**, and an episode already open is
**suspended** while one moves: its `startedAt` stays, and the time is suspended time (§4.1). A moving run never ends an
episode, so a parked run's own turns can delay a rung but never reset its age.

A run is never judged by its state word alone (an arbitrary `working` run is exactly the parked case). It is moving only
when a fact that the worker's own work moves is newer than 30 minutes. Each fact is read per run, from the source below.

| Fact | Moves when | Worker run (in `stallSubjects`) | In-place run (`actsOnClaimant`) |
|---|---|---|---|
| the marker `producedAt` | the session's main turn did work (the hook's own reading) | the judged `StallInput.w2.mark` of the run's worker session | the claimant's judged `StallSessionInput.mark` in `sessions`. The hook writes `producedAt` for a child only, so a coordinator's marker carries none: unmeasured |
| the branch tip's first-seen time | the workspace branch tip moved | the produced lane's stored tip row (`run_tip_seen`, written by `noteRunTip`) of the worker's primary run, read only. One worker session has one workspace branch, so every run of that worker reads the primary's row | no source: the produced lane never notes an in-place run, so unmeasured |
| the run's dispatch time | the run was dispatched (once per run) | the run's own `StallRunRow.dispatchedAt`, from the subject's `runs` list, never the primary's | no source: `bindInPlace` never calls `markDispatched`, so `dispatchedAt` is null; unmeasured |
| a run at `merging` or `closing` | always: the landing line holds it | the run's state, the one state-word exception | the same |

*Table 2. What makes a run moving, by run kind. Each fact moves only by its session's own work or by the run's one
dispatch.*

**The reading.** A run is `moving` when any of its facts is newer than 30 minutes; `still` when every fact is measured
and none is; and `unmeasured` otherwise. So an in-place run that is not at `merging` or `closing` reads unmeasured
while it is open, and so does its programme (§3.9): its coordinator works it, and nothing the server keeps measures
that work. The programme's `unmeasured` count and its reason `in-place-run` (§6.4) show how often that hides a step.

**Keyed by run.** The judged inputs are keyed by run id (§6.1). A worker with two runs gives both its one marker and
its one tip row, and each its own dispatch time. The marker cannot tell which run a turn served, so a worker producing
for one run holds every programme it serves: the safe direction, a delay and never a rung.

The same rule applies to a review run (its reviewer's facts), and to a work run at `awaiting-review` through its open
review run.

What never makes a run moving, though the produced clock counts some of it for a different job:

- **a re-advance** (`stallReactivatedAt`), a coordinator act;
- **the r1 floor** (`producedLastCheckAt`, the newest quiet check the watch did), which the produced clock itself calls
  no production;
- **any mail as such**, the worker's ordinary replies included.

So the lane does not call `producedStart`, which mixes those terms in. It reads the facts above from the judged inputs
and the tip row. The produced clock keeps its own meaning, and this lane adds no term to it.

**The known limit: a spurious sighting.** Two paths can still make a parked run read moving for one 30-minute window:

- **the tip row's first consult.** `noteRunTip` writes `now` on its first sighting of a run, or of a changed tip, and
  the produced lane calls it only when it consults the clock. A coordinator mail without `wait:` hands the ball back to
  a parked worker, and the next consulted pass stamps the row at sweep time;
- **a reply that sets `producedAt`.** The hook sets it on a done turn that made one non-plumbing tool call, on a done
  turn whose tool count was not measured, and once on the first prompt after an interrupted turn (D-9385). A parked
  worker that answers a probe with one `git status`, or after an interrupt, reads moving.

Neither ends the episode or moves its `startedAt`: each delays the next rung by at most 30 minutes. A coordinator that
re-probes a parked worker inside every moving window can delay the rungs without bound, but such a coordinator is
turning, not idle, and r1 needs it idle anyway. Cases C20 and C21 pin both paths.

A `planned` run is not moving. A `working` run whose worker has not produced for 30 minutes is not moving either.

A `dispatched` or `working` run with no judged input this pass makes the programme unmeasured (§3.9). That covers a
candidate list that cannot be read (the count-only pass, §6.1), a run whose mail cannot be read, a refused id, a marker
that cannot be read, and an in-place run as above.

### 3.6 Authorised

The coordinator decides by default (clause 21), so a ready step inside the declared plan is authorised to dispatch
unless the dispatch itself would be refused.

| Condition | Owner | Reading |
|---|---|---|
| the programme's stored state is `active`, it is not a placeholder, and it has a bound coordinator | programme lifecycle: `programs.state`, `programs.placeholder` and `programs.coordinator`, listed by a new reader beside `programmeRowOf` in `programmeLifecycleStore.ts` | a read that throws: unmeasured |
| the fleet cap has a free slot | dispatch's own cap reading, `dispatch.ts#capsMeasured` (the configured cap, the operator's override and the adaptive cap through `capNow`, the count through `capsCountedRuns`) | full: suspension `cap-full` (§4.1) |

The subject reader reads the stored `programs.state`, never `lifecycleOf`. `lifecycleOf` answers `active` only for a
programme with an open run that was ever dispatched, so it would drop the programme with no open run that D5 covers.

**The subjects of a pass** are the union of two lists:

- the programmes the lister answers: stored `active`, not a placeholder, with a bound coordinator;
- every programme that holds an open episode (`openUnattendedPrograms`, §6.4), whatever its state now.

The second list is what makes Table 3's state rows reachable. A programme that left `active`, or lost its coordinator
in a hand-over gap, is judged once more, and its open episodes end by the rule of Table 3 or Table 5. They are never
left open to resume later with the paused time in their age. Once no episode is open and the programme is not `active`
with a coordinator, it is no subject.

The cap is read through `capsMeasured`, the reading dispatch itself refuses on, so `cap-full` never disagrees with a
dispatch under an override or the adaptive cap (D-8792, D-8920). No second cap decider is built.

### 3.7 Programme-wide holds, suspensions and scoped facts

Only a fact that stops every dispatch of the programme is a programme-wide hold, and of the facts here only a hold ends
an episode (§4.1 lists every other end). A declared stop that the coordinator can renew (a block), and a moving run,
suspend instead, so neither a call record nor a parked run's own turn can reset the age. Every scoped fact leaves other
steps alone. This follows clause 21: "A parked thread never parks the programme".

| Fact | Owner | Scope | Effect |
|---|---|---|---|
| `$REG/coordinator-paused` | coordination pause | fleet | hold (`held:paused`) |
| programme state `paused`, `done`, `abandoned` | `programs.state` | programme | hold (`held:programme-paused`, `held:programme-done`, `held:programme-abandoned`); `unknown` is unmeasured |
| no bound coordinator (a hand-over gap) | `programs.coordinator` | programme | ends an open episode `coordinator-changed` (Table 5); opens none |
| plan ended (`planEnd`) | plan store | programme | hold (`held:plan-ended`) |
| a moving run (§3.5) | the judged inputs, the tip row | programme | suspension `moving` (§4.1): no new episode, an open one keeps its age |
| `stall-watch-disabled` | stall settings | fleet | the lane does not run |
| a live block with no run on this programme | call record: a new reader `liveProgrammeBlocksOf(program)` beside `coordCallsStore.ts#liveBlocksOf` | programme | suspension `block` (§4.1) |
| `mail-disabled` | registry file | fleet | r1 and r2 mail hold while the row is Live (§6.3); records go on |
| a live block naming a run | call record | that run | none |
| a `wait:` mail | mail | that run | none |
| an operator item, blocking or not | ledgers | its run, checkpoint or thread | none on r1 and r2 (D1); holds r3 (§3.8) |
| an open programme edge | programme facts | forecast | none (D7); a `needs-decision` edge holds r3 |
| a pending coordinator timer | continuity timers | the coordinator | none (A6 follow-up R8 stays open) |

*Table 3. Holds end an episode, suspensions keep it (§4.1), and the last five rows leave other steps alone. The state
rows are reached because a programme with an open episode stays a subject (§3.6).*

The programme block is read by `program`, so a hand-over does not hide the old coordinator's block.
`coordinator_calls.program` is NOT NULL and the call door always stores the programme, so every block names one: there
is no block with neither run nor programme to read.

### 3.8 What the operator owes: the r3 hold

The coordinator rungs (r1, r2) respect scope. The operator rung (r3) respects something else: it never tells the
operator about a step while the operator owes that programme an answer, because the answer may be what the step waits
for.

r3 holds while the programme has any of these open:

- an operator item or an ask;
- an unratified goals version;
- a pending spec modification or end proposal;
- a `needs-decision` edge.

The step stays on the record, and the operator sees the owed item on Waiting on you instead.

### 3.9 Unmeasured inputs

Any of these makes the reading for that programme (or that ticket) unmeasured. Unmeasured opens no episode, ends none,
sends nothing, and is counted on the programme's record (§6.4) so a broken reader is visible.

- the plan, its phases or the work map's inputs cannot be read;
- a run the work map needs cannot be read, or a ticket reads `state-unknown`;
- the current phase holds a `done-unverified` ticket whose reason is a failed read (`the evidence was not read`, or an
  unreadable landing line). The phase's finish is then unknown, not "unfinished";
- the programme state reads `unknown`, or the programme row, the call record, the pause marker, the caps or the tip row
  cannot be read;
- a `dispatched` or `working` run of the programme has no judged input this pass (§3.5);
- a run reads unmeasured by Table 2: an in-place run not at `merging` or `closing` (reason `in-place-run`), or a fact
  whose read failed.

Coordinator-side doubt is not an input to readiness. That covers an absent coordinator (no `sessions` entry, no live
pane) and an unmeasured live word: suspension `coordinator-unmeasured`, a deferring one. A pending dialog and an
account limit have their own suspensions. Each only suspends acting (§4.1).

### 3.10 Cases argued and their answers

| Case | Answer |
|---|---|
| a failed run's declared ticket | not ready; class `failed-retry`, counted (§3.1, F12's ruling) |
| a failed run's automatic ticket | not a candidate (`isAutoTicketKey`) |
| a coordinator doing a ticket itself, with no run | stays measured. While the coordinator is at work it reads busy, a deferring suspension (§4.1). Once it is idle, nothing recorded holds the step, so the nudge is right: a coordinator that implements has become a worker with no run. The answer is to open a run for the ticket, or carry it |
| an undeclared dependency the coordinator knows of | not inferred; the declared sequence is the only reading, and the shadow record measures the noise (the turn-close check's answer is a carry, or Q2's block) |
| a `planned` run holding the ticket | `queued`, never a candidate (Later) |
| a ticket in a later phase whose run is held | sequenced |
| a coordinator probing its parked worker | never progress (Table 5). A reply made of plumbing alone is never moving; one with a tool call, or after an interrupt, can read moving for 30 minutes, which suspends and never resets (§3.5's known limit) |
| an in-place run | its programme reads unmeasured while the run is open and not at `merging` or `closing`, counted as `in-place-run` (§3.5) |
| a worker holding runs of two programmes | each run reads its own dispatch time; the shared marker holds both programmes while the worker produces (§3.5) |
| the coordinator takes a ticket out of the current phase, or into a later one without a carry | its open episode ends `not-ready:<class>` (§4.1) |
| a programme paused, ended or left without a coordinator while an episode is open | judged once more as a subject; the episode ends `held:…` or `coordinator-changed` (§3.6) |

*Table 4. The edge cases the review raised, each with the rule that answers it.*

## 4. The age that housekeeping cannot reset

This section defines the clock. Its rule: **the age belongs to the step, not to the coordinator**. Nothing the
coordinator does that leaves the step as it was can move it.

### 4.1 The episode

An episode opens the first time the lane observes a step ready while the programme is not held. Its start is stored
when it opens (§6.4), so a server restart does not move it. This is the stuck verdict's rule A63: ages come from stored
times. An episode ends on exactly these, each with its end word (§6.4):

- **progress** on the step (§4.2): `progress:<what>`;
- **a programme-wide hold** (§3.7): `held:<word>`;
- **the coordinator changed**, a new session id or none (Table 5's row; a hand-over gap included): `coordinator-changed`;
- **not ready on a measured reading**: the pass read the programme's tickets (readiness `read`), and the episode's
  ticket is not among the ready steps for a reason that is not progress. For example, the coordinator took it out of
  the current phase (`plan phase-ref` remove), or moved it to a later phase without a carry. The end word is
  `not-ready:<class>`, with the class Figure 1 gave the ticket: `sequenced`, `unsequenced`, `failed-retry`, `deferred`,
  or `not-candidate` for a ticket no longer `not-started` or no longer eligible by §3.1. An unmeasured reading ends
  nothing;
- **a gap past the ceiling**: a pass that finds the programme's `lastJudgedAt` more than 24 hours old ends every open
  episode `gap`, before it judges. After days unobserved, a step that was run and abandoned meanwhile must not resume
  its old age; if it is still ready, a new episode opens with a fresh `startedAt`.

Suspensions stop the lane acting without ending the episode. There are two kinds:

| Kind | Members (`Suspension`) | After it clears |
|---|---|---|
| deferring | `busy` (the coordinator's live word is not `idle` under the keystroke reading), `dialog`, `queued-mail`, `coordinator-unmeasured` (no judged input for the coordinator, or its live word unmeasured, §3.9), `moving` (a run of the programme is moving, §3.5) | the next idle pass may act at once: a busy housekeeping turn, or a parked run's own turn, must never buy time |
| blocking | `cap-full`, `limit` (an account limit), `renewing` (a renewal in progress), `block` (a programme block) | a 10-minute grace before a rung, so a coordinator gets one chance to act after the obstacle goes |

*Table 5a. The nine suspensions. None moves `startedAt`, and each adds its time to `suspendedMs`.*

**The suspension ceiling.** Time an episode spends suspended by a programme `block` is also added to its
`blockSuspendedMs` (§6.4). A block lapses a day after it is recorded (`coordCalls.ts#BLOCK_CONDITION_TTL_MS`), but
recording a new one renews it. So once an episode's block-suspended time passes **24 hours**, the block no longer
suspends that episode: it reaches its next rung as if unsuspended, and the rung records `viaCeiling`. As with every
rung, it is recorded in shadow and acted on only while the row is Live. No other suspension counts toward the ceiling:
each clears by itself (a cap, a limit, a renewal), is the coordinator at work, or is a run that really moves, which
should hold every rung for as long as it moves.

**Renewal in progress.** It is read from the continuity generation machine before the binding, and stays a suspension
until the new generation's first turn ends.

**The gap rule.** After an unobserved gap, the lane does no rung until it has judged one full pass. The gap is
measured by the lane's own stamp, the programme row's `lastJudgedAt` (§6.4). It is written by the lane alone, at the
end of each pass that judged the programme. A gap is more than `STALL_CLOCK_GAP_MS` since that stamp, or no stamp at
all (a programme's first pass). Because the stamp is stored, a restart is a gap too. A gap of up to 24 hours keeps
every stored `startedAt` and only delays rungs. A longer one ends the open episodes `gap`, as above.

```mermaid
stateDiagram-v2
  [*] --> Open: step ready, nothing moving, not held
  Open --> Open: housekeeping (mail, acks, renewal, notes, timers, other runs' events)
  Open --> Deferred: coordinator busy or unmeasured, dialog, queued mail, a moving run
  Deferred --> Open: cleared (act at once)
  Open --> Blocked: cap-full, limit, renewing, block
  Blocked --> Open: cleared (10-minute grace)
  Blocked --> Open: block time past 24 h (ceiling)
  Open --> Ended: progress, a hold, coordinator changed, not ready, gap past 24 h
  Deferred --> Ended: progress, a hold, coordinator changed, not ready
  Blocked --> Ended: progress, a hold, coordinator changed, not ready
  Ended --> [*]
```
*Figure 2. An episode's life. It ends on progress, a programme-wide hold, a changed coordinator, a measured not-ready
reading or a gap past 24 hours. A suspension, a moving run included, pauses the lane but keeps the age running, and a
block stops suspending after 24 hours.*

### 4.2 What counts as progress, and what never does

| Counts as progress (ends the episode) | Never counts |
|---|---|
| a run opens holding the ticket (status leaves `not-started`) | any mail to or from the coordinator, acks included |
| the ticket is dropped or done | the renewal handover ask, the handover note, probes, the card |
| the ticket is carried out of the current phase | thread notes, work-state updates, call records of kind `routine` or `big` |
| the ticket's epic is dropped, or the plan ends | timers set or fired |
| a live block names the ticket (once Q2 lands) | `wait:` mail, blocks naming a run, items raised on another thread |
| the bound coordinator's session id changes (a fresh coordinator gets a fresh window) | a rebind of the same session to a new conversation (D-9495), so renewal and `/clear` change nothing |
| a programme-wide hold appears (§3.7) | events on the parked run or any other run: a stall check, a re-advance, a worker's reply |
| | a run reading moving, a spurious sighting included (it suspends, §3.5 and §4.1): at most 30 minutes of delay per sighting, never a new `startedAt` |
| | a `plan put` that leaves this ticket's status and phase unchanged |
| | remaining-work statements and programme edges |
| | the coordinator's own turns, compactions and resumes |
| | programme blocks (they suspend, §4.1) |

*Table 5. Progress, and what never counts. With §4.1's two further ends (a not-ready reading, a gap past 24 hours) the
columns are exhaustive for the lane: an event in neither is treated as "never counts" until a spec
change adds it. The known limit: a coordinator that re-probes a parked worker inside every moving window delays rungs
without bound, but it is turning, not idle (§3.5).*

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
2. Name each open thread as one of:
   - **moving**: §3.5;
   - **parked**: an owner that waits on something named;
   - **ready**: a step §3 would read as ready.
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

### 5.3 Where the text lives, and the departure from "in the shared contract"

The brief asks for layer 1 "in the shared coordinator contract". This spec puts it beside the contract instead, in its
references and resume surfaces, and Q3 asks the operator to confirm that. The reasons:

- **The budget.** The contract sits 5 bytes under its restore budget, by the ratchet's own measure
  (`server/test/skill-size-ratchet.test.ts`, `CONTRACT_BUDGET_BYTES` 16,950 against 16,945, measured 2026-12-12).
  SKILL.md sits at its file cap. A new clause needs a budget raise and a new count word.
- **D-8807.** It is a time-bound deferral, not a standing ban. It records that wave A5 landed clause 21 without the
  rewrites of clauses 4, 11, 19 and 20, because the files that pin the contract were held by another programme's frozen
  run, which took additive packets only. That holder no longer binds this design. But a clause rewrite is still a
  change to pinned text, which the brief excludes from this wave, and a new clause is not needed for the obligation.
- **Clause 21 already states the obligation** in its last sentence. The check is its procedure, and procedure lives in
  the references.

So layer 1 adds new text and rewrites no coordinator-skill text: no clause, no pinned sentence of `SKILL.md` or the
references. Two surfaces outside the skill do change text that a pin holds whole, and the table names their pins: the
coordinator's compact text, whose projection moves, and the renewal first prompt, which gains a row of its own. The
revive kickoff (`programResumeKickoff`) is **not** changed: it is pinned byte for byte by `resume-reclaim-l0.test.ts`
and `coord-kickoff.test.ts`, and `references/resume.md` §4 calls its last two sentences "the load-bearing half", which
an appended sentence would misplace. A revived coordinator is told to load its skill, and the skill's references carry
layer 1.

| Place | Change | Pins that move |
|---|---|---|
| `references/turn-close.md` | new file: §5.1 and §5.2 in full, and how to answer an `unattended:` mail | new; the reference census suites read every reference, so it must pass their scans |
| `references/decision-procedure.md` | a new closing section pointing at it from "End the turn only when …" | none (sentences are pinned; appending is free) |
| `references/wave-steps.md` | a new section after "Keeping your own work state", which stays verbatim (D-9432) | none |
| `references/resume.md` | a new §8, "The check a resumed coordinator owes" | none |
| renewal first prompt | see below | moved: `single-definition/injected-prompts.test.ts`, `injected-prompts-characterization.test.ts`, `continuity-ccd-session-host.test.ts`, `continuity-renewal-acts.test.ts` (its coordinator assertions read the new key), `sim/firstPromptSets.ts` (its expected key by role), `sim/vocabularySets.ts` (its key list), and the hand-written `INJECTED_PROMPT_KEYS` tuple in `shared/injected-prompts.d.mts` (without the new key there, `RenewalPrompt`'s `Extract` is `never`) |
| coordinator compact text (`shared/fleetRoles.ts`, `compactText('coordinator', …)`) | written for the summariser, as a thing to keep: "…, and that the turn-close check is owed before the first turn ends", inside the 600-character cap (496 today) with no quote character | moved: the projection `ccd/lib/launch-profiles.json` and `launch-profiles-file.test.ts` |

*Table 7. Layer 1's text. The skill's own text is additive; the two code surfaces move the pins named. Q3 asks whether
the operator wants a contract clause instead.*

**The renewal first prompt.** It is typed in `server/src/continuity/renewalWiring.ts`: its `send` types
`renewal-first-prompt` for every key except `overlord-first-prompt`. `RenewalPrompt` in
`server/src/continuity/sessionHost.ts` is an `Extract` of exactly those two keys. So the change is four parts:

- a new `exact` row, `coordinator-renewal-first-prompt`, in `shared/injected-prompts.mjs`, and its key in the
  `INJECTED_PROMPT_KEYS` tuple of `shared/injected-prompts.d.mts`;
- `RenewalPrompt` widened to the new key;
- `send` typing the new row's text for it;
- the coordinator's entry in `FIRST_PROMPT_OF_ROLE` pointing at it.

The shared `renewal-first-prompt` row, used by six other roles, does not change. Changing the table alone would change
nothing typed, so the test drives the send and reads the typed text, never the table.

## 6. Layer 2: the unattended-step lane

This section specifies the server side. It adds no stall arm, no scheduler, no poller, no automatic dispatch and no
pause bypass. What it adds:

- a lane called from the stall pass;
- a Shadow lanes row with its floor;
- two tables;
- record-only feed lines.

`stall-produced` already has this shape.

### 6.1 Placement and the seam

- **Not a `StallArm`.** Adding to `STALL_ARM_MAP` would ripple through the total records in `stall.ts`
  (`STALL_ARM_WAVE`, `STALL_RUNG_RECIPIENTS`), the arm census in `stall-vocabulary.test.ts`, the practice triggers, and
  `stallNotifyDelivery`, which reads the stall ladder: the switch D3 rejects. `stall.ts` stands 10 code lines under its
  growth cap (1,503 of 1,513, D-8635, measured 2026-12-12), and the lane adds only one reader there (§6.2). The lane has
  its own vocabulary (D6).
- **Vocabulary (L0):** a new file `shared/unattended.ts` holds the source words, class words, end words, rung numbers
  and mail prefix. A new Shadow lanes row `stall-unattended` goes in `shared/lane-arm.ts`, with its legend, shadow and
  live notes, a `LANE_ARM_SHADOW_LOGS` entry of `null`, and its `LANE_ARM_RECORD_MIN` floor in the same change (§6.6).
- **Decider (L1):** a new file `server/src/coord/unattended.ts`. It decides readiness from the work map's items, the
  moving-run facts and the holds; the episode steps; the rung verdict; and the mail hold. It is pure, with `now` as an
  argument. It reuses `stallSessionHolds` and the keystroke reading of the session's live word, as `coordBall.ts` does.
- **Lane (L4):** a new file `server/src/coord/unattendedLane.ts`. It reads the facts through their owners, calls the
  decider, and writes episode rows, programme rows, feed lines and mail.
- **The seam: one gatherer.** The stall pass already builds a `StallInput` for every judged run worker
  (`watch.ts#judgeStall`) and a `StallSessionInput` for every judged session: worker, coordinator or registry row
  (`judgeStall`, `judgeStallCoordinator`, `judgeStallOrphan`). The lane builds none of its own. The stall pass creates
  one `UnattendedJudged` value per pass, two maps, passed to each judge, which fills them after building its inputs:
  - `runs`: **run id** to `{ input, row }`. `judgeStall` judges one `StallSubject` per worker session, whose `runs`
    list holds every candidate run on that session, its `primary` included. It sets one entry per run of that list:
    `input` is the worker's one `StallInput` (its marker, mail and notices), and `row` is that run's own
    `StallRunRow`, so each run reads its own `dispatchedAt` and state (Table 2). A worker with two runs gives two
    entries sharing one `input`;
  - `sessions`: session id to the judged `StallSessionInput`.
- **The fill for bound coordinators.** The judges build a `StallSessionInput` for every session they judge, but
  `judgeStallOrphan` returns early, before building one, for a registry row with no live pane, or whose marker is no
  orphan-D candidate (a restart cut background tasks short) and owes no provider retry. An ordinary idle coordinator of
  a programme with no open run, D5's own case, is such a row: it would have no `sessions` entry, so its episodes could
  open but never reach r1. So the stall pass fills that gap in the same gatherer:
  - it reads the bound coordinators of the subject programmes once per pass, from the lister of §3.6;
  - in the registry-row loop, for a row that is one of them and has no `sessions` entry yet, it builds the row's
    `StallSessionInput` before `judgeStallOrphan` runs, through the same builder `judgeStallOrphan` uses, and records
    it in `sessions`. The fill builds the input only: it applies no verdict, sends no mail, writes no notice or rung,
    and calls nothing of the orphan arm;
  - the builder is the `si` literal `judgeStallOrphan` builds today, moved into one module-level function in
    `watch.ts`, `registrySessionInput`, which `judgeStallOrphan` then calls. A module function, not a `FleetWatcher`
    method, so the class's method count (`METHOD_COUNT_FILE`) does not move. It lives in `watch.ts`, never in
    `stall.ts`, whose 10 lines of headroom (F9) the fill does not touch;
  - a coordinator with no live pane, no readable identity or no readable mail still gets no entry, and reads
    `coordinator-unmeasured` (§3.9), a suspension.
  A characterisation case, green on `main`, holds the orphan arm's output unchanged across the fill: for a bound
  coordinator that is no orphan candidate it records nothing, and for one that is, the same verdict as today. A mutant
  that removes the fill reds case C22 (§8).
- **Wiring.** One call from `server/src/watch.ts#stallPass`, after the worker, coordinator and registry-row loops, with
  the filled maps, inside the same `try` and with its own `catch`, so a throw in the lane skips no other arm. Every
  early return of the stall pass is named:
  - **`arming.disabled`** (`stall-watch-disabled`, or a chosen Off): the lane does not run and counts nothing (§6.7).
    That is the one return before which the lane never runs;
  - **the candidate read throws**: the stall pass makes one more call before its return, the lane's count-only entry;
  - **the candidate read answers `!candidates.ok`**: the same count-only call before its return.
  On the count-only call there are no judged inputs. Every programme with a `dispatched` or `working` run reads
  unmeasured, and its count rises. That is C4's third arm: no episode opens, none ends, no rung is done, and no
  `lastJudgedAt` is stamped, so the next judged pass is a gap (§4.1).
  - **A run the judges skipped** (a refused id, unreadable mail) has no entry in `runs`, so its programme reads
    unmeasured (§3.5). An in-place run is never in `runs`: it is read by Table 2's in-place column.
- **Subjects.** The union of §3.6: the programmes the new lister answers (stored `active`, not a placeholder, with a
  bound coordinator) and every programme holding an open episode. So a programme with no open run is covered, and one
  that left `active` is judged until its episodes end.
- **The gap constant.** `STALL_CLOCK_GAP_MS` is module-local in `watch.ts`. The stall pass hands it to the lane as an
  argument (`gapMs`), so the lane and the pass read one value and nothing is exported or copied.
- **The work map's inputs.** The plan read gathers `WorkMapInput` in `workOf`, a closure inside
  `server/src/coord/planRoutes.ts`, from a `PlanView` that the route's `viewOf` closure builds. `viewOf` is a two-line
  call of the existing exported pure `planViewOf(stored, doneWhen, bindings, teamKeyOf, phases)`, also called by
  `hierarchyRoutes.ts` and `linear/planSync.ts`. The plan's first wave moves both closures out of the route, together,
  into one reader file, `server/src/coord/workMapFacts.ts`:
  - `readPlanView(plan, coord, slug)`, the body of `viewOf`. It reads `planOf`, `goalsFor`, `bindingsOf`, `linkingOf`
    and `phasesOf`, then calls the existing `planViewOf`, which keeps its name, signature and callers;
  - `workMapFactsOf(plan, coord, slug, view, now, verdicts, warn)`, the body of `workOf`.
  Their port types: `plan: PlanStorePort`, and `coord: WorkMapFactsCoordPort`, a `Pick` of `CoordStore` declared by the
  consumer in `workMapFacts.ts`, naming exactly the members the two bodies read (`goalsFor`, `linkingOf`,
  `programmeWorkRuns`, `itemsFor` and the evidence and landing reads). The route passes its `CoordStore`. The watcher
  holds a `WatcherCoordPort`, which lacks `programmeWorkRuns` and `linkingOf`, so `WatcherCoordMember`
  (`coord/ports.ts`) gains exactly the members `WorkMapFactsCoordPort` names. The plan store reaches the lane as the
  watcher's existing `deps.plan`; with none, the programme reads unmeasured (`no-plan-store`).
  The verdicts: the route passes `opts.runVerdicts`, which `server.ts` wires to the watcher's own `runVerdicts`, so the
  lane passes `this.runVerdicts.all()`, the same object. Characterization tests come first. There is one builder of the
  view and one gatherer of the input, and the route and the lane both call them.

### 6.2 Rungs

| Rung | When | To | Shadow (row Shadow) | Live (row Live) |
|---|---|---|---|---|
| r1 | the episode open 30 minutes, not suspended (or past the ceiling), past any grace and the gap pass, the coordinator idle with nothing queued to it | the coordinator | feed line "would nudge" | one system mail per coordinator per pass (below) |
| r2 | the same episode, 60 minutes after r1, the same conditions | the coordinator | feed line "would nudge again" | in the same per-pass mail |
| r3 | the same episode, 4 hours after r2, and nothing owed by the operator (§3.8) | the operator | feed line "would tell the operator" | push, only when the row is Live and escalation is effective (`stall-watch-escalate`, or a level that sets it) |

*Table 8. Three rungs per episode, never a fourth. Each rung is done once per episode key.*

Two rules keep the lane from piling onto a coordinator:

- **One mail per coordinator per pass.** The mail names every programme for which the coordinator has an r1 or r2 due
  this pass: per programme, its oldest due episode first, with the count of that programme's other due episodes.
  Programmes are ordered by their oldest episode's `startedAt`.
  - Its subject is the oldest named episode's key, `unattended:<program>:<ticketId>:<startedAt>:r<n>`.
  - Every due episode the mail covers, named or counted, has its `rNAt` marked in the same transaction as the mail. A
    counted episode is told by the count, so its rung is done; it does not wait for a mail of its own.
  - In shadow the same digest is one feed line per coordinator per pass, with the same key, and the same marks.
- **No r1 or r2 within 30 minutes of any stall-watch notice to the same coordinator.** That is a `stall:` or
  `stall-check:` mail of any arm. A new reader in `stall.ts`, `stallSelfNoticeAt`, answers it: the newest watch notice
  (`isWatchNotice`) addressed to the session. It sits beside `stallSelfMail`, which matches one exact subject only. It
  is about three lines, inside the file's headroom. So the two lanes cannot race.

The thresholds sit above coord-ball's 20 and 30 minutes. The 4-hour operator rung is far below coord-ball's 30-hour
push, because the step is a measured fact, not an inference from silence. *Footing: judgement; the shadow record
measures whether they fit (§6.6).*

### 6.3 The nudge mail

- **Subject prefix `unattended:`, never `stall:`.** The mail push lane classes any mail from `operator` whose subject
  starts `stall:` as a stall report, and pushes it to the operator's phone (`stall.ts#STALL_REPORT_PREFIX`,
  `stallMailClass`, `watch.ts` `pushNewMail`). The new prefix is added to `pushNewMail`'s record-only predicates, so a
  nudge never reaches the operator. It is also added to `stall-vocabulary.test.ts`'s rule that no class prefix starts
  another.
- **Sender** `operator`, the stall watch's `STALL_SENDER`.
- **Written** by `rundefsTx.ts#queueRunlessNoticeTx` inside the lane's own transaction, with the `rNAt` marks, so the
  marks and the mail commit together (A6 R2). `queueRunlessNotice` itself opens a transaction, and `tx` is not
  re-entrant, so it is not the call. The subject is deduplicated across every delivery state.
- **The mail hold, by the lane's own delivery.** The decider's `unattendedMailHold` holds r1 and r2 as
  `mail-disabled` while `$REG/mail-disabled` stands and the row reads Live. Shadow records go on, and r3's push passes,
  as for every arm. It does not call `stallMailDisabledHold`, which takes a `StallVerdict` with a `StallArm` and asks the
  stall ladder's delivery, a switch this lane does not read.
- **Body:** each programme named, its ticket's key, the phase that lists it, when its episode started, the programme's
  parked runs, the count of its other due episodes, and the four answers of §5.2 step 3. Ticket titles are
  coordinator-written text, so they ride inside the fenced untrusted block (`untrustedBlock`), as the block-wake mail
  does (A6 R6). The coordinator answers by acting; the mail asks for no reply.

### 6.4 The record: two tables and feed lines

| Field | Meaning |
|---|---|
| `program`, `ticketId`, `ticketKey` | the step |
| `source` | `phase` or `active-epic` (§3.2), and the ticket's own `source` (plan, worker, inbound) |
| `coordinator` | the bound coordinator's session id at open |
| `startedAt` | when the episode opened, stored at open |
| `endedAt`, `endedBy` | when and why it ended (§4.1): `progress:<what>`, `held:<word>` (Table 3's words, never `moving`), `coordinator-changed`, `not-ready:<class>`, `gap` |
| `r1At`, `r2At`, `r3At`, `viaCeiling` | when each rung was done, and whether the ceiling let it through |
| `r1Mail` | the digest key (§6.2) under which r1 was done: the would-be mail, or the mail, that covered it |
| `delivery` | `shadow` or `live`, as the row read when the rung was done |
| `parkedRuns` | the programme's `working` runs that were not moving at open: the failure shape |
| `contextAtR1` | at r1: the runs in review or merging, open items and asks; then `carryAfter`, whether a carry followed within 30 minutes |
| `suspendedMs`, `blockSuspendedMs` | time spent under any of Table 5a's nine suspensions while open, a moving run included; and the part a programme block caused (the ceiling's reading, which a moving run never adds to) |

*Table 9. `coord_unattended_episodes`, one row per episode. Its key `(program, ticketId, startedAt)` is also the key of
every rung (§6.5).*

| Field | Meaning |
|---|---|
| `program` | the subject (primary key) |
| `lastJudgedAt` | the end of the last pass that judged it: the gap stamp (§4.1) |
| `unmeasured`, `lastUnmeasuredWhy` | passes read unmeasured, and the newest reason (`in-place-run`, `no-judged-input`, `no-plan-store`, a failed read's name) |
| `skippedEmpty`, `unsequenced`, `failedRetry` | the counts of §3.1 and §3.2's exits, as of the last judged pass |

*Table 9b. `coord_unattended_programmes`, one row per subject programme. It holds what §3 counts when no episode is
open.*

**Writers.** Both tables have one writer, the store methods the lane calls:

- **opening an episode** writes `startedAt`, `coordinator`, `source` and `parkedRuns`;
- **each judged pass** writes, in one transaction per programme:
  - its programme row's `lastJudgedAt` and counts, and `unmeasured` plus one on an unmeasured reading;
  - each open episode's suspended time, from the time since the previous stamp, when the pass reads it suspended;
- **a rung** marks `rNAt` (a compare-and-set), `delivery` and `viaCeiling`, and at r1 writes `r1Mail` and
  `contextAtR1`;
- **the after-r1 write** sets `contextAtR1.carryAfter` on the first pass 30 minutes after r1, or at the episode's end
  if sooner;
- **ending an episode** writes `endedAt` and `endedBy`.

**Why tables and not feed rows.** The produced clock keeps its whole shadow record in the feed, with `hasNotice` and a
`dedupeKey` as its once-only mark. That works for a one-shot line. This lane needs three things feed rows hold none of:

- a stored start that survives a restart;
- a closed state with an end word, and counts with no open episode;
- a durable gap stamp, and a countable set of rungs for the Live floor.

That is the "legitimately different" reason for a new owner.

**Why a second gap stamp.** D-3750 made the stall pass's in-memory `lastStallJudgedAt` "the one gap rule" for the stall
arms. `lastJudgedAt` is a second stamp of "was the watch observing", beside it, and is argued as legitimately
different on two counts: it is durable, so a restart reads as a gap for the lane's stored episodes, where the in-memory
stamp is lost with the process and the arms' clocks with it; and it is per programme, because the lane judges a
programme only on the passes that read it (a count-only pass stamps nothing). The stall arms keep D-3750's rule
unchanged, and the lane reads the pass's `STALL_CLOCK_GAP_MS` (§6.1), so the two rules share one threshold. Both tables and the row's `lane_arm_settings` seed
(`'stall-unattended', 'shadow'`) go in one migration entry, as the produced clock's did.

**Feed lines.** Each shadow digest writes one record-only feed line through `notify(…, 'record-only', { dedupeKey,
lane: 'stall unattended' })`, guarded by `hasNotice`, after the transaction that marks the rungs, as `producedLane.ts`
does. Losing a line to a feed archive failure is the accepted residual: the table still holds the rung. A second line,
"moved anyway", is written when an episode whose r1 was done in shadow ends by progress within 30 minutes of that r1.

### 6.5 Episode key and dedupe

- Key: `(program, ticketId, startedAt)`. A new episode for the same ticket has a new `startedAt`, so a new key and a
  fresh r1. That happens after a hold, or after the ticket reads `not-started` again.
- Each rung is done at most once per key. The row's `rNAt` column is the once-only mark, a compare-and-set.

### 6.6 Enablement: one switch, the existing owner, a real floor from the first merge

The lane is armed by its Shadow lanes row, `stall-unattended`, and by nothing else. The card is the existing owner of
"one switch per shadow lane" (D-8274), and the `stall-produced` row is the precedent for a stall-watch change armed
there. The stall watch's level ladder and its markers keep their meaning for every other arm. That is how the lane
stays in shadow even where `stall-watch-w2-live` or a level has made the existing rungs live (D3).

- Shadow is the default, and the reading under any doubt (`laneArm.ts#laneArmRowViewOf`).
- **The floor lands with the row**, in the same wave, so Live is refused from the first merge: no one, the Overlord's
  switch flow included, can store the row Live before its record holds the floor.
- **The floor is a per-lane count, and the count stays data.** Every door that enforces `LANE_ARM_RECORD_MIN` today
  passes one count, the Flows engine's shadow sends (`coord.flowShadowSends()`), as a `LaneArmRecordCount` value or
  thunk. There are five such doors and one thunk:
  - the lane-arm route (`decideLaneArmPost`, `routes.ts`);
  - the switch-item act (`switchItem.ts#decideSwitchItemAct`, called from `ledgersRoutes.ts`);
  - the Overlord start pass (`overlordStartPass.ts`, whose facts feed `overlordAutoStart.ts#decideLaneArmStartLane`);
  - the quiz routes (`decideLaneArmCoordLive`, `continuity/quizRoutes.ts`);
  - the store's consent arm (`CoordStore.armLaneUnderConsent`, whose `recorded` thunk feeds
    `overlordAutoStartStore.ts#armLaneUnderConsentInTx`).
  The same wave adds one L3 method on the store, `laneRecordCount(lane)`, which dispatches by lane: `flows-engine`
  answers `countShadowSends`, `stall-unattended` answers the episode table's reader, and any other lane answers
  `{ ok: true, value: 0 }`. Each door and the thunk call it with the lane they arm, in place of `flowShadowSends()`.
  `laneArm.ts#laneArmRowRefusal` stays pure and keeps its `recorded` parameter, and no decider's signature changes.
- **What the floor counts: would-be mails.** The count reader answers the number of distinct `r1Mail` digest keys in
  shadow (§6.4), never the number of episodes marked: one digest covering seven episodes counts once. It answers that
  number once those digests span at least 3 programmes and at least 3 calendar days, and 0 before that. Below 20, Live
  is refused `shadow-record-short`.
- **The row is gated until delivery exists.** The row lands with a `gate` (its `LANE_ARM_TEXT` gate words), so
  `laneArmGate` refuses Live `lane-gated` at every door, and `laneArmRowViewOf` reads a gated row as not Live, until the
  live wave (U5) clears the gate in the same change that adds delivery. Without it, a row stored Live after the floor
  is met but before delivery is merged would mark rungs `delivery: live` with nothing sent. Until the gate is lifted,
  the lane records every rung as `shadow`, whatever the stored choice reads.
- **Live also waits on Q2's answer.** Until a coordinator can defer a step cheaply, a nudge it cannot answer without
  rewriting its phases is noise. The plan's live wave depends on Q2.
- r3 additionally needs effective escalation, the gate every other operator push follows.
- `stall-watch-disabled` stops the lane entirely, and `mail-disabled` holds r1 and r2 by the lane's own delivery
  (§6.3).

### 6.7 What it never does, and the guard for each

| Never | Guard |
|---|---|
| dispatches, opens a run, carries a ticket, records a block or edits a plan | an import census on `unattendedLane.ts` and `unattended.ts`: no dispatch, exec, tmux, plan-write or call-record-write module; a mutant that adds one forbidden import must red it |
| types into a pane | the same census: no `sendPrompt`, tmux or FleetIO exec import |
| adds a timer, scheduler or poller | the same census: no `setTimeout`, `setInterval` or scheduler import; it runs only from the stall pass |
| changes what the orphan arm decides | the fill's characterisation case (§6.1), green on `main` and after; a mutant that removes the fill reds C22 |
| lets a moving run end or restart an episode | cases C20 and C21, and a mutant that puts the old "end `held:moving`" back |
| marks a rung Live before delivery exists | the row's gate (§6.6): a case that the gated row reads not Live and every rung records `shadow` |
| counts the floor by episodes | a case with one digest covering several episodes counting one, and a mutant that counts marks |
| bypasses `coordinator-paused` | case C3, and a mutant that drops the pause hold |
| bypasses `stall-watch-disabled` | a mutant that moves the lane's call before the `stall-watch-disabled` return; a case that asserts no row with the watch disabled |
| bypasses `mail-disabled` | a Live case with the marker, and a mutant that drops `unattendedMailHold` |
| reads a run as moving by its state word, or by a reply, a re-advance or the r1 floor | cases C15 and C16, and mutants for each term |
| reads a `wait:`, an item or a run-scoped block as programme-wide | cases C5 and C6, and a mutant for each |
| acts on an unmeasured input, or folds it into "not ready" | case C4, and a mutant |
| moves or reads the clocks of the existing arms, or changes an existing rung | the existing stall suites stay green unchanged; the lane writes no `run_events` row |

*Table 10. Each negative of the lane with the test or mutant that keeps it true.*

## 7. Fit with the existing owners

Every fact the lane needs already has an owner, except the episode and the programme row. This table is the reading
list for the build, and the check for the "one writer per fact" rule.

| Fact | Owner | Read through |
|---|---|---|
| a ticket's status, phases, carries, the current phase | `workMap.ts#workMapOf` | `readPlanView` and `workMapFactsOf`, moved out of `planRoutes.ts`, not copied; `planViewOf` keeps its name and callers |
| ticket kind, source, state, epic state, upkeep, fleet | plan store | the same view |
| the subject programmes: state `active` with a coordinator | programme lifecycle (`programs`) | a new lister beside `programmeRowOf`, and the episode table's open programmes |
| a run's marker `producedAt`, mail, notices; its own dispatch time and state | the stall pass's judged `StallInput` and the subject's `StallRunRow` | the `UnattendedJudged.runs` map, keyed by run id (§6.1) |
| a branch tip's first-seen time | the produced lane's tip row (`noteRunTip`), of the worker's primary run | a read-only store method, never a ref read |
| the coordinator's live word, dialog, limit, queued mail | the stall pass's judged `StallSessionInput`, the fill included (§6.1) | the `UnattendedJudged.sessions` map, `stallSessionHolds`, the keystroke reading |
| programme blocks | call record | `liveProgrammeBlocksOf`, a new reader beside `liveBlocksOf` |
| pause, kill switches | registry markers, stall settings | the stall pass's `paused` and arming, handed to the lane |
| the cap | dispatch's cap reading | `dispatch.ts#capsMeasured`, the one dispatch refuses on |
| a renewal in progress | continuity generation machine | `server/src/continuity/fleetGeneration.ts` |
| what the operator owes | ledgers, asks, goals, modifications, edges | their existing reads (§3.8) |
| stall-watch notices already sent | mail, through the judged session input | `stallSelfNoticeAt`, a new reader beside `stallSelfMail` |
| the row's Live reading and its floor | Shadow lanes card | `laneArmRowViewOf` and `laneArmGate`, `laneArmRowRefusal` with the count from `laneRecordCount(lane)` |
| the gap stamp | **new**: the lane | `coord_unattended_programmes.lastJudgedAt`, one writer |
| the episode and the programme's counts | **new**: the lane | `coord_unattended_episodes`, `coord_unattended_programmes`, one writer |

*Table 11. Two new facts with one writer each. Everything else is read from its owner, and nothing is gathered twice.*

Why a new lane and not a change to `coord-ball`: coord-ball judges the ball on runs that exist, and this lane judges a
step that has no run. Its subjects (programmes, not claimants), its clock (the episode, not the exchange) and its holds
(§3.7, not autonomy §8.3's) all differ, and changing coord-ball is out of scope. The two share the session holds and the
mail writer, and the 30-minute rule of §6.2 keeps them from racing.

## 8. The release gate: the fixture and its controls

The operator's gate becomes the first red test of the layer-2 wave. It runs the real path:

- a fixture `coord.db` opened by the real `CoordStore`;
- the programme made `active` with a bound coordinator through the lifecycle's own writer,
  `programmeLifecycleStore.ts#startOwnedInTx` (it mints the row `active` and binds the session), in a store
  transaction, as the first run or a plan put on a new slug does;
- a plan put through the real plan store;
- runs, mail and notes written through their real writers;
- then the stall pass's public entry, `FleetWatcher.sweepStalls`, the one `stall-sweep.test.ts` drives, with only the
  clock and the session readings faked.

**It is red by behaviour.** Its first assertions read only surfaces that exist on `main` today: the feed archive
(`hasNotice` on the lane's dedupe key) and the mail store. So on `main` the sweep runs, records nothing, and every case
that expects a record fails on its assertion, not on a missing module. The episode table's assertions join the gate in
the wave's own store task, once the table exists.

| Case | Setup | Expected |
|---|---|---|
| F | phase 1 lists tickets A and B. A's run was dispatched, then parked: a `wait:` mail to its worker, state `working`, no production since. B is not started, and the coordinator is idle. Between passes at +10, +20 and +40 minutes: a renewal handover ask and its handover note, two mail acks, a thread note, and a coordinator mail to A's worker with no `wait:` | B's episode opens at the first pass, and its `startedAt` never moves. At +30 there is one shadow "would nudge" line and no mail. On `main` today nothing is recorded (red first) |
| C1 working owner | as F, but B is held by a dispatched run whose worker produces | no episode for B |
| C2 real dependency | as F, but B was carried to phase 2 | no episode for B (the carried row in phase 1 does not count) |
| C3 programme-wide pause | as F, with `coordinator-paused` present | no episode; an open one ends `held:paused` |
| C3a to C3e programme state | as F with B's episode open; then the programme is stored `paused` (C3a), `done` (C3b), `abandoned` (C3c), `unknown` (C3d), or its coordinator is unbound in a hand-over gap (C3e) | C3a to C3c: the episode ends `held:programme-paused`, `held:programme-done`, `held:programme-abandoned` at the next pass (an end also releases the binding, `decideInTx`, so the state hold is read before the coordinator). C3d: unmeasured, counted, the episode stays open. C3e: it ends `coordinator-changed`. In each, a later resume opens a new episode with a fresh `startedAt` |
| C4 unmeasured | as F, three ways: the plan read fails; the programme state reads `unknown`; the candidate list is unreadable for two passes | first two: no episode, no rung, the programme's `unmeasured` count rises. Third: the programme has a `working` run, so it reads unmeasured and its count rises on each such pass; no episode opens or ends; on the next judged pass the gap rule holds rungs one pass |
| C5 scoped wait | as F; the parked run's `wait:` is the only wait | B's episode opens and r1 is done |
| C6 scoped item | as F, plus a blocking operator item on run A | B's episode opens and r1 is done; r3 holds (§3.8) |
| C7 moving sibling | as F, plus a third ticket whose run's worker's marker `producedAt` is 10 minutes old | no episode. Once it stops producing for 30 minutes, an episode opens |
| C8 coordinator busy | as F, the coordinator reads `working` from +25 to +50 | r1 waits until idle, then is done at once, with the first `startedAt` |
| C9 blocking suspension | as F, a programme block from +5 to +45 | the episode keeps its `startedAt`; r1 is done 10 minutes after the block lapses |
| C10 progress | as F; at +35 the coordinator opens B's run | the episode ends `progress:run-opened`, with a "moved anyway" line |
| C11 same-session rebind | as F; at +15 the binding moves to a new conversation of the same session | the episode keeps its `startedAt` |
| C12 empty and carried phases | as F, with phase 1 empty (only a dropped ticket; `closed` cannot occur today, §3.1), phase 2 all carried out, and A and B in phase 3 | phase 3 is current; `skippedEmpty` is 1; the carried-out phase counts nothing |
| C13 gap | as F, with no judged pass between +10 and +50 | no rung at +50; r1 at the next judged pass, with the first `startedAt` |
| C14 Live delivery | as F, with the row seeded Live through the store (the floor guards the door only, so the fixture writes the stored choice directly) | r1 is one system mail with the exact `unattended:` subject, never pushed, and a second pass sends nothing. Until the live wave lifts the row's gate and adds delivery, the row reads not Live and no mail is sent, so the case is held as an expected failure (§10) |
| C15 worker reply | as F; A's worker answers the coordinator's probe every 10 minutes | A is not moving; B's episode keeps its `startedAt` and r1 is done at +30 |
| C16 r1 floor and re-advance | as F; the watch does a quiet r1 on A at +12, and the coordinator re-advances A at +18 | A is not moving; `startedAt` is unchanged |
| C17 failed retry | as F, with B's last run failed | B is not ready; `failedRetry` is 1; no rung |
| C18 suspension ceiling | as F, a programme block re-recorded every 20 hours | past 24 hours of block time the episode reaches r1, with `viaCeiling` set |
| C19 digest | two programmes of one coordinator, three due episodes | one shadow line with the oldest programme first and a count of one; all three episodes' `r1At` marked, all with the one `r1Mail` key; the floor's count rises by one |
| C20 tip first consult | as F; at +20 the coordinator mails A's worker without `wait:`, and the next consulted pass writes A's tip row at sweep time | A reads moving for 30 minutes: B's episode is suspended `moving`, keeps its `startedAt`, and r1 is done when the window ends (at most 30 minutes late). Red against the old rule, where the episode ended `held:moving` and a new one opened |
| C21 producing reply | as F, two ways: A's worker answers the probe with one non-plumbing tool call; A's worker gets its first prompt after an interrupted turn | the same as C20 for each way. Red against the old rule |
| C22 no open run | the programme has no open run: B is ready in phase 1 and the coordinator is an idle registry row, no orphan candidate | the fill gives the coordinator a `sessions` entry; B's episode opens and r1 is done at +30. With the fill removed, r1 never comes (the mutant) |
| C23 one worker, two runs | worker W holds run X of programme P (dispatched 2 hours ago, no production since) and run Y of programme Q (dispatched 10 minutes ago, W's primary) | P reads X by X's own dispatch time: not moving, so P's ready step opens an episode. Reading the primary's dispatch time would hold P |
| C24 in-place run | as F, with A an in-place run of the coordinator | the programme reads unmeasured while A is open, counted with reason `in-place-run`; no episode opens or ends |
| C25 not ready | as F with B's episode open; at +20 the coordinator removes B from phase 1's references | the episode ends `not-ready:unsequenced` at the next pass, with no rung. An unmeasured pass in between ends nothing |
| C26 long gap | as F with B's episode open; then no judged pass for 30 hours | the first pass after the gap ends the episode `gap`; B, still ready, opens a new episode with a fresh `startedAt` and no rung on that pass |

*Table 12. F is the operator's fixture. C1 to C4 are its named controls, and C5 and C6 are the scoped-wait and
scoped-item controls. C3a to C3e reach the programme state rows. C7 to C19 pin the moving-run rule, the suspensions and
their ceiling, the progress rule, the rebind rule, the phase rule, the gap rule, the failed-retry class and the digest.
C14 pins Live delivery. C20 to C26 pin the moving suspension's two paths, the fill, the keying by run, the in-place
run, the not-ready ending and the long gap.*

**C14 sits in the shadow wave's gate.** It is red by behaviour on `main` like F, because nothing is mailed. The shadow
wave cannot make it green: the row is gated and the lane sends nothing. So the shadow wave writes it as an expected
failure (vitest's `it.fails`), which passes only while its assertion fails and so also pins that the shadow lane sends
no mail with the row stored Live. The live wave removes the marker, sees the case red against the shadow lane, then
makes it green.

The release is reported as four separate facts, never one:

- the PR **merged**, with its merge commit;
- the **release** that contains it, with its tag;
- the **rollout**, each box's measured version;
- the **shadow observation**: the floor's counts, the "would nudge" and "moved anyway" counts, the context at r1 and the
  programme counts over the window, read from the tables.

## 9. Decisions

Each decision is marked Agreed when it follows from a ruling or from the code, and Open when it waits on the operator.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Items and waits as holds | any blocking item holds (coord-ball, §8.3); only programme-scoped ones; none | none for r1 and r2: clause 21 says a parked thread never parks the programme, and the brief says a scoped item never holds (D-9588); r3 holds while the operator owes anything | Agreed |
| D2 | The shadow record | `run_events` rows; run-less log lines (A6 R10); feed rows alone; tables plus feed lines | two tables plus record-only feed lines: the lane is run-less, a log line is not countable, and an episode needs a stored start, a closed state and a gap stamp (D-9589) | Agreed |
| D3 | The switch | stall levels and `stall-watch-w2-live` (§8.3's arming); a new marker; a Shadow lanes row | a Shadow lanes row with its floor from the first merge, as `stall-produced` did, gated until delivery exists; it stays shadow while other rungs are live (D-9590) | Agreed (gate: ruling, review round 2) |
| D4 | Where the age lives | the coordinator's exchange or turn clock; the step's episode | the step's episode, stored at open, ended only by §4.1's list: progress, a hold, a changed coordinator, a not-ready reading, a gap past 24 hours | Agreed |
| D5 | Subjects | open-run claimants; programmes with an open run (`lifecycleOf`); stored state `active` with a bound coordinator | the stored state and binding, so a programme with no open run is covered, plus every programme holding an open episode, so the state holds are reached | Agreed (ruling, review round 2) |
| D6 | A stall arm, a change to coord-ball, or a lane | a new `StallArm`; change coord-ball; a lane of its own | a lane: an arm ripples through `stall.ts`'s total records, the arm census and the practice triggers, and reads the stall ladder | Agreed |
| D7 | Programme edges | an open edge holds; ignored | ignored for r1 and r2 (an edge names no step); a `needs-decision` edge holds r3 | Agreed |
| D8 | Moving runs | any `working` run holds (coord-ball); none holds; the produced clock's start; facts only the worker's work moves; a moving run ends the episode or suspends it | the worker's own facts, read per run: marker `producedAt`, tip first-seen, the run's own dispatch. Clause 21's "children hold the work", never a state word, a re-advance or the r1 floor. A moving run suspends an open episode and never ends it, so a spurious sighting costs at most 30 minutes of delay | Agreed (suspend: ruling, review round 2) |
| D9 | Blocks | a programme block ends the episode; suspends it; suspends it up to a ceiling | suspends, with a 10-minute grace after it lapses, and stops suspending after 24 hours of block time per episode | Agreed (ruling, review round 1) |
| D10 | Thresholds and pacing | coord-ball's 20 and 30 minutes; 30, +60, +4 h with one mail per coordinator per pass | 30, +60, +4 h; one digest per coordinator per pass, oldest first, others counted and marked; 30 minutes clear of any watch notice | Agreed (ruling, review round 1) |
| D11 | The Live floor | one shared count; a per-lane count of episodes; a per-lane count of would-be mails across programmes and days | 20 would-be r1 mails (distinct digests) from 3 programmes over 3 days, read per lane through `laneRecordCount`, landed with the row | Agreed |
| D12 | The lane's inputs | the lane gathers its own; the judges hand theirs over through a seam; programmes the judges build nothing for read unmeasured | the seam: the judges fill `UnattendedJudged`, keyed by run id, and the same pass fills a bound coordinator's session input before the orphan arm's early returns; the lane gathers nothing the pass already built | Agreed (rulings, review rounds 1 and 2) |
| D13 | Failed-run tickets | ready for r1; with the retry path | with the retry path, recorded as `failed-retry` with its count | Agreed (ruling, review round 1) |
| D14 | Unphased plans (Q1) | nothing measured; active-epic tickets nudge; active-epic recorded in shadow only | recommend: record `active-epic` in shadow only until the record shows its noise | Open |
| D15 | A step-scoped dependency (Q2) | carry to a later phase only; a block that names a ticket; a new per-ticket `after` field | recommend: a block that names a ticket, one optional column on the call record | Open |
| D16 | Layer 1's home (Q3) | a contract clause (needs a budget raise); references and resume surfaces | recommend: references and resume surfaces, all additive | Open |

## 10. Testing and proof

- The release gate of §8, red by behaviour on `main`, driven through `FleetWatcher.sweepStalls` and run with
  `ccrc test`. C14 is in the gate as an expected failure until the live wave.
- The fill's characterisation case (§6.1), green on `main` before the fill and unchanged after.
- L1 decider tests, one case per condition:
  - every branch of Figure 1;
  - every row of Tables 2 to 5, 5a and 8;
  - every §3.1 eligibility filter: automatic ticket, follow-up, source, started with no run, failed retry, epic state,
    upkeep and fleet;
  - the digest's order and count.
- A mutation for every new guard. TypeScript mutants run by the programme's recorded practice (D-7400; the 2026-11-09
  history plan's "How a mutant runs"): copy the file and take its sha256, make one in-place edit, run the named case
  under `ccrc test --`, then restore from the copy and check it with `cmp` and the sha256. The coordinator references'
  `mutation-run.py` mutates Python only. Required:
  - each hold, and each of the nine suspensions (busy, dialog, queued mail, coordinator-unmeasured, moving, cap-full,
    limit, renewing, block);
  - the moving run made to end the episode again (the old `held:moving`);
  - each end of §4.1 dropped: the not-ready ending, the gap ending; and an unmeasured reading made to end an episode;
  - the fill removed; the runs map keyed by session (each run reading the primary's dispatch time);
  - each "never counts" row: a mutant that lets a handover note, an ack, a same-session rebind or a programme block end
    or restart an episode must go red;
  - each moving term read wrongly: the state word, a reply, a re-advance, the r1 floor;
  - a scoped fact read as programme-wide;
  - the carried-out check, the empty-phase skip and the carried-only phase;
  - each eligibility filter;
  - the once-only rung mark, the digest's order and count, and the ceiling;
  - the `unattended:` prefix's record-only push, and the mail hold;
  - the per-lane floor, the floor counting marks instead of digests, the row's gate dropped, the escalate and
    operator-owed gates on r3;
  - the lane's call moved before the `stall-watch-disabled` return;
  - the census guards: a forbidden import added to the lane, a `flowShadowSends` call put back at a door, and a second
    definition of a vocabulary word.
- §6.7's import census on the lane and the decider.
- Layer 1: pins for the new reference file's key sentences and the added resume sentences. The existing census suites
  (`coordinator-skill`, `coordinator-skill-autonomy`, the size ratchet) stay green with no pinned skill text changed;
  the first-prompt and compact-text pins of Table 7 move with their rows.
- Shadow observation before Live: the floor met; the "moved anyway" share, the context at r1 and the programme counts
  read and reported.

## 11. Promise delta

This repository's review judge requires the block below in every spec (review round 1's template note took it out, and
the judge refused the head that lacked it). This spec ships no behaviour.

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```

## Where things stand

### Agreed

- The two layers and their order (layer 2 in shadow first, layer 1 as an additive packet beside it), with the release
  gate as layer 2's first red test, from the operator's request relayed in the brief.
- D1 to D13, each following from a ruling or from the code as the table says.
  - The design-lens panel (eligibility, false positives, fit with the owners) shaped D6, D8, D10 and D11, and §3.1,
    §3.2, §3.8, §4.1, §6.3 and §6.6.
  - Review round 1's rulings settled D9, D10, D12 and D13, and the failed-retry class, the suspension ceiling, the seam
    and the digest.
  - Review round 2's rulings settled the fill and the keying by run (D12), the moving suspension (D8), the subjects
    (D5), the row's gate (D3), dropping the revive kickoff change (§5.3), and the mutation practice for TypeScript.

### Waiting on you

- **Q1. Unphased plans.** A plan with no phases declares no sequence.
  - **Recommended:** measure its candidates in an `active` epic under the source word `active-epic`, in shadow only.
    Decide whether they may nudge once the record shows how noisy they are.
  - **Against "nothing measured":** it leaves a blind spot in exactly the plans that never adopted phases.
  - **Against "nudge now":** it turns every backlog ticket of an active epic into an alert.
- **Q2. A step-scoped dependency.** Today a coordinator can only say "this step waits" by carrying it to a later phase.
  - **Recommended:** one optional ticket column on the call record's `block`, so "waits on X, wake me at Y" can name a
    step, lapse like every block, and resurface if forgotten.
  - **Against carry-only:** a phase is a stage, not a dependency.
  - **Against a per-ticket `after` field:** it is a second dependency mechanism beside the call record, with no wake and
    no lapse.
  - The lane's Live waits on this answer (§6.6).
- **Q3. Layer 1's home.** The brief says "in the shared coordinator contract".
  - **Recommended:** the references and resume surfaces of Table 7. They carry the check to every generation, and
    clause 21's last sentence already states the obligation.
  - **The alternative:** a new clause 26. It needs a raise of the contract's restore budget (5 bytes are left) and the
    count word. D-8807 does not forbid it: that deferral was about clause rewrites held by another programme's frozen
    run.

### Later

- **Queued runs.** A `planned` run that holds a ticket and is not blocked is also a step nobody moves. But
  open-before-close (wave N+1 opened while wave N is in review) makes most of them dependent. It comes back when the
  shadow record shows how many episodes it would add.
- **A paused landing line** on a ticket's own project, as a suspension. It comes back if the context at r1 shows it.
- **A labelled sample.** A sample of shadow r1 rungs would go through the label queue, so the Live decision reads a
  labelled true-or-false share. It comes back if "moved anyway" and the context at r1 prove too weak.
- **A coordinator's own timer as a hold** (A6 follow-up R8) and **the idle nudge's staleness clock** (A6 follow-up
  R11), unchanged here.

---

*Written by Claude for the coordinator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
