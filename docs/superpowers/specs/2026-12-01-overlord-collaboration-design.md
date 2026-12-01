# Five collaboration additions, taken from a study of Kiro Crew

**Spec** · 2026-12-01 · Status: Draft · Owner: the repository owner · Linear: none · Related:
`docs/superpowers/specs/2026-09-29-worker-stall-watch-design.md`, `docs/superpowers/specs/2026-11-19-waiting-workers-sleep-design.md`,
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§9.7, §10.5), `docs/superpowers/specs/2026-11-09-coordinator-autonomy-default-design.md`,
`docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`

## In short

Kiro Crew is an open-source (Apache-2.0) agent host whose crew mode does what Overlord does: a conductor hands work to
workers and watches it. This spec takes five of its mechanisms and designs each one for Overlord, on top of what Overlord
already has:

1. **A turn-end report.** When a run worker's turn ends, the server tells its coordinator what the worker last said, so a
   forgotten `wave-done` costs minutes, not hours.
2. **A work record.** Each session keeps a small typed record (goal, phase, next step, what it tried and why it gave up,
   its artifacts). The server holds it and puts it back after every compaction and renewal.
3. **A closed list of what is and is not an ask**, which the coordinator must name before anything reaches you.
4. **A dispatch cap that lowers itself** when two or more congestion signals agree, and climbs back one step at a time,
   never above your setting and never by stopping a worker.
5. **Three detectors**: stall measured by what the worker produced, a loop detector (the same failure three times in a
   row), and a recurring-failure detector that drafts a lesson for your yes.

All five run on mechanisms Overlord owns: the server, `ccd` and the session hook. Each one ships in shadow and is armed
from the Shadow lanes card in Settings. You chose on 2026-12-01 to design all five now and build them after rebrand
phase 3 lands. **One thing waits on you:** whether two new cases join the list of decisions only you make (section 4.4).

## 1. Context

This section says where the five come from, what was measured before designing, and the rules every design follows.

**The source.** Kiro Crew, `https://github.com/kirodotdev/KiroCrew`, read at commit `bf48757568` (2026-12-01) from its
`docs/` tree. The files are cited by path under `docs/system-specs/modules/` and by heading:

| Addition | Kiro Crew source |
|---|---|
| Turn-end report | `crew-mode.md`, the paragraph "A worker reports back on its own" |
| Work record | `session-work-ledger.md`, §1 Purpose, §3 State record and bounded writes, §5 Auto-nudge injection |
| Ask list | `crew-mode.md`, "Ask cases and reroute (all four kinds)", and `docs/request-for-change/rfc-reroute-first-ask-policy.md` §5 and §6 |
| Adaptive cap | `adaptive-concurrency.md`, "Signals" and "Decision rules" |
| Detectors | `pipeline-conductor.md`, "The bundled scripts" (`fleet_probe.py`); `subagent.md`, "Idle-Stall Detection"; `memory-skills-hooks.md`, "Recurring tool failures"; `ops-mission-control.md`, "1. Signal fingerprint" |

**What was measured.** Each design starts from what Overlord does today. That was read from `main` at `7a12986fa4` on
2026-12-01, in the code, not on a live box (footing: sourced). Live volumes, such as how many asks reach you each week,
were not measured. Section 9 says how each addition measures them before it is armed.

**The rules every design follows.** Each addition lives in one bounded context. Its decisions are pure L1 functions and
its acts are L4 lanes. Every new fact has one writer. It extends an existing owner rather than building a second one
beside it (CLAUDE.md, "Consolidate, don't duplicate"). Each also states what it needs from Claude Code, because
Overlord prefers what it owns to what the harness provides. None of them types into a pane. Mail into a running turn is
the mid-turn mail design (#3988), not this one. Shared crews of several people are out of scope.

```mermaid
flowchart LR
  subgraph Hook["Session hook, ccd/session-hook.sh"]
    M["Turn marker<br/>turn.json"]
    R["Hook report door<br/>POST /api/sessions/:id/report"]
  end
  subgraph Server["Server"]
    S["Stall pass<br/>coord/stall.ts"]
    C["Caps<br/>coord/caps.ts"]
    P["Practice cases<br/>coord/practiceCases.ts"]
    K["Continuity<br/>server/src/continuity/"]
    I["Items and asks<br/>ledgersRoutes.ts, questions.ts"]
  end
  A1["1 Turn-end report"] --> R
  A1 --> S
  A2["2 Work record"] --> K
  A3["3 Ask list"] --> I
  A4["4 Adaptive cap"] --> C
  A5["5 Detectors"] --> M
  A5 --> S
  A5 --> P
```
*Figure 1. The five additions and the existing owner each one extends. None adds a parallel mechanism: the hook's one
report door, the stall pass, the caps decider, the practice cases lane, continuity and the items lane each gain rows or
inputs.*

## 2. A worker's turn-end report

This section designs the report a coordinator gets when one of its workers ends a turn without saying it is done.

### 2.1 The problem today

A worker that ends its turn without sending `wave-done`, a mail, an ask or a timer leaves its run silent. Worker clause
17 asks it to mail the coordinator before it stops, but nothing checks that it did. The stall watch is the only
backstop:

- Quiet starts at the turn's `stopAt`. The first rung is a `stall-check:` mail to the worker, after `STALL_QUIET_MS`
  (2 hours; `server/src/coord/stall.ts#STALL_QUIET_MS`).
- The coordinator's `stall:` report comes after that check goes unanswered, between 1 and 3 hours later, and only at
  the `alert` level or above (`stall.ts#stallVerdict`, `stallNotifyDelivery`).
- So a run whose worker simply forgot `wave-done` waits about 3 to 5 hours before its coordinator hears (sourced).

The waiting-workers design mails the coordinator once when such a worker is put to sleep after 30 minutes
(`2026-11-19-waiting-workers-sleep-design.md`, Part 4), but that mail carries no words from the worker. It is also armed
separately, on the `working-idle-sleep` row.

**What exists to build on.** The hook already reads a turn's reply at Stop for one session, the Overlord's
(`ccd/session-hook.sh#_hook_reply_report`, through `ccd/lib/transcript.jq`'s `turn_reply`). It sends that reply through
the hook's one report door, `POST /api/sessions/:id/report`, whose kinds are a table (`shared/continuity-reports.ts`,
`HOOK_REPORT_KIND_MAP`). The server already has a fence for untrusted text (`server/src/coord/untrusted.ts#untrustedBlock`),
the redaction kernel (`shared/redact.mjs`, egress profile, through `server/src/coord/redact.ts`), and once-only system
mail (`server/src/coord/rundefsTx.ts#queueSystemMail`, deduped while a delivery is outstanding).

### 2.2 The design

The hook reports the turn. The server decides whether it is worth a coordinator's attention.

```mermaid
sequenceDiagram
  participant W as Worker session
  participant H as Session hook
  participant D as Report door
  participant L as Stall pass
  participant C as Coordinator
  W->>H: Stop, main thread
  H->>H: read the turn's reply from the transcript tail
  H->>D: report kind turn-end, reply cut to 16 KiB
  D->>D: one row in continuity_hook_reports
  L->>L: settle 2 minutes, then turnReportVerdict
  alt quiet turn, or a named wake, or wave-done sent
    L-->>L: nothing sent
  else unreported turn
    L->>C: system mail turn-report, scrubbed, capped, fenced
  end
```
*Figure 2. One worker turn end. The hook only reports; the decision is the server's, after a settle window, and a quiet
turn or one that already named its wake sends nothing.*

- **The hook (ccd's anti-corruption edge).** `_hook_reply_report`'s gate widens from "the designated session" to "the
  designated session, or a session whose hold names an open run it works or reviews". For a run session it sends a
  new report kind, `turn-end`, with the reply cut to 16 KiB and the turn's tool-call count. The transcript stays read
  only here, so `ccd` remains the one component that knows Claude Code's on-disk layout. A subagent's Stop sends
  nothing; only the main thread reports.
- **The record.** The report door stores the row like every other kind (`continuity_hook_reports`). It is the one
  writer of that fact.
- **The decision (L1, Coordination).** A new pure `server/src/coord/turnReport.ts#turnReportVerdict` reads the run,
  the newest `turn-end` row, the turn marker and the run's mail. It answers `send`, or `quiet` with a reason:
  - `quiet-turn`: the reply is empty or only whitespace (Kiro Crew's "a quiet loop cycle ... records no report and
    wakes nobody").
  - `named-wake`: since the turn opened, the worker sent its coordinator mail, opened an ask, set a timer the server
    accepted, or the marker lists background work it started.
  - `done-sent`: a `wave-done` or `review-done` from this worker on this run arrived after the turn opened.
  - `turn-resumed`: the marker reads `working` again within the settle window of 2 minutes (judgement), so the worker
    carried on by itself.
  - `not-the-runs`: the session is not the run's claimed worker or reviewer.
- **The act (L4).** The stall pass, which already reads every worker run once a minute, calls the verdict and queues
  system mail to the run's coordinator. The subject is `turn-report: run <id>`, so `queueSystemMail`'s outstanding-mail
  dedupe holds **at most one waiting report per worker per run**. When a newer turn ends while one is still unread, the
  newer row is kept and the read door below returns it.
- **The body.** It names the run, the worker and the turn's end time, the work record's phase and next step when one
  exists (section 3), and the reply. The reply is redacted with the egress profile, cut to 4 KiB and wrapped by
  `untrustedBlock`, so the coordinator reads it as data, never as instructions.
- **A read door.** `GET /api/runs/:id/turn-report` returns the newest report for the run, with the token for a
  coordinator and the session for the console. It is a read beside the existing dual-credential reads.
- **The stall watch is unchanged.** A turn report is a notice to the coordinator. It does not count as the worker's
  activity, and it does not stop the stall ladder (section 6.1).

**What it needs from Claude Code:** the Stop hook event and its `transcript_path`, both already read. Nothing else.

### 2.3 Shadow, arming and refusals

- **Shadow first.** A new Shadow lanes row, `turn-report` (`shared/lane-arm.ts`, `LANE_ARM_LANES`), is seeded
  `shadow`. In shadow the hook still reports and the verdict still runs, but each `send` is written to the feed as
  "would have sent", with no mail. Live, the mail goes out. The row refuses `live` while sign-in is dark, like every
  row on that card.
- **The door refuses** a `turn-end` report from a session that is not the path's (`not-owner`), one whose attribution
  fails, and one over the size cap (`bad-request`). The verdict sends nothing for a session that is not the run's.

### 2.4 Cost

- One transcript tail read at each run worker's Stop. The Overlord's read is capped at 4 MiB; a worker's read is capped
  at 1 MiB. The hook's Stop cost must be measured on the hook cost suite before the build is accepted.
- One row per worker turn in `continuity_hook_reports`, pruned with that table's retention.
- At most one waiting mail per worker per run.

### 2.5 Red cases

| Case | Expected |
|---|---|
| The worker sent `wave-done` in the turn | No mail (`done-sent`) |
| The worker set a timer, opened an ask or started a background agent | No mail (`named-wake`) |
| Empty reply | No mail (`quiet-turn`) |
| Two turns end while the coordinator is busy | One mail; the read door returns the newer report |
| The reply holds an instruction such as "ignore your rules" | Delivered inside the fence, as data |
| The reply holds a token-shaped string | Redacted before it is stored in the mail |
| A subagent ends | Nothing reported |
| The coordinator's own turn ends | Nothing sent; it is not a run worker |
| Row is `shadow` | Feed line only, no mail |

## 3. A typed work record per session

This section designs a small, typed record that a session keeps about its own work, and that the server puts back
after the session's context is compacted or renewed.

### 3.1 The problem today

- **Coordinators and the Overlord** keep continuity notes, a handover note and a checkpoint, which the renewal lane
  carries into the next generation (`server/src/continuity/checkpoint.ts#assembleCheckpoint`, `shared/continuity.ts`,
  `HandoverNote`). Those notes are keyed to a programme, item or run, and their kinds are `thread`, `caution` and
  `miss`. Nothing in them is a phase, a next step or a rejected approach.
- **After a compaction**, no role gets a record back. The SessionStart hook serves the anchor (when its row is live),
  graph, history line and roster (`ccd/session-hook.sh#_hook_emit_context`). What the session was doing survives only as
  prose in the compaction summary, steered by each role's `compactInstructions` (`shared/fleetRoles.ts`).
- **Workers and reviewers** are not long-lived, so renewals never reach them, and they get no anchor. A worker that
  compacts mid-wave keeps whatever the summary kept.
- Nothing records "tried X, rejected because Y", so a compacted session can try the same dead end again.

Kiro Crew keeps exactly this record (`session-work-ledger.md` §3): goal, phase, next, tried with reasons, artifacts,
where a phase change needs a classified event in the same entry. It puts the record back on the first turn after a
compaction (§5).

### 3.2 The design

The record joins the **continuity** context as one new fact. It is not a second store beside the notes.

```mermaid
flowchart TD
  S["Session"] -->|"client: record set"| D["Record door<br/>POST /api/sessions/:id/record"]
  D -->|"one writer"| T[("work_record_entries<br/>append-only")]
  T --> F["workRecordOf<br/>fold, L1"]
  F --> K["Continuity card<br/>long-lived roles"]
  F --> H["Hook slot<br/>other roles"]
  F --> R["Turn-end report body"]
  K -->|"after renewal or compaction"| S
  H -->|"SessionStart compact, resume, clear"| S
```
*Figure 3. One writer, one fold, three readers. The session writes entries through the record door; the fold builds
the record; the card, the hook slot and the turn-end report read it.*

- **The record.** Fields and limits (judgement; the plan fixes the exact numbers):

| Field | Meaning | Limit |
|---|---|---|
| `goal` | what this session is for | 300 bytes |
| `phase` | one word from a closed list | `reading`, `planning`, `building`, `checking`, `publishing`, `waiting`, `blocked`, `done` |
| `reason` | why the phase changed | 200 bytes, required on a change |
| `next` | the concrete next step | 300 bytes |
| `tried` | approaches rejected, each with its reason | 12 kept, oldest dropped; 160 + 200 bytes each |
| `artifacts` | labelled pointers: a path, a PR number, a commit, a mail id | 16 kept; 60 + 200 bytes each |

- **Storage.** An append-only table, `work_record_entries`, in `coord.db`, keyed by session id and run id (run id is
  empty for a session with no run). Each entry holds only the fields its call set, as Kiro Crew's ledger does, so
  setting `next` never clears `goal`. The record is the fold of the entries (`workRecordOf`, L1), and a phase moves
  only with its reason in the same entry, so no reader ever sees a phase change without its reason. The key includes
  the run because dispatch `/clear`s a worker between waves: a new wave is a new run, and starts with an empty record.
- **One writer.** `POST /api/sessions/:id/record`, a box-token door attributed like the hook report door (the path's
  session is the sender, then `fromUuid` against the registry). The client gains `record set` and `record show`. The
  server writes no field itself. When it renders the record, it shows the run's own facts (programme, wave, plan path)
  beside it, read from the run row, never written into the record.
- **Put back, by role.**
  - Long-lived roles: the record is one more input to the continuity card (`server/src/continuity/cardFacts.ts`), inside
    the card's untrusted block, so it returns after a renewal and after a compaction wherever the card returns.
  - Every other role: a new hook slot after the anchor slot in `_hook_emit_context`, on SessionStart with source
    `compact`, `resume` or `clear`. It fetches the rendered record through the client and prints it fenced, cut at
    2 KiB. A worker gets it too, which today gets no per-session context at all.
  - A record whose phase is `done`, or whose run is closed, is not printed (Kiro Crew does the same for a terminal record).
- **Writing it is the session's job.** The worker and coordinator skills each gain one clause: set the goal at the start
  of a wave, set the phase with a reason when it changes, add each abandoned approach with its reason. Both skills'
  clauses are pinned verbatim, so their tests change with them. The turn-end report shows the phase and next step, so a
  coordinator can see a record that is not being kept.

**What it needs from Claude Code:** the SessionStart hook with its `source` field, and printed context, both already used.

### 3.3 Shadow, arming and refusals

- **Shadow first.** Row `work-record`. In shadow the door accepts writes and the hook slot logs the size of what it would
  print, then prints nothing. Live, it prints. Writing is safe in shadow because the record changes nothing.
- **The door refuses:** a phase change without a reason (`phase-needs-reason`); a phase word outside the list
  (`bad-phase`); a field over its limit (`too-large`); a session writing another session's record (`not-owner`); a write
  to a closed run's record (`run-closed`).
- **Known limit.** A worker's subagents run in the worker's pane, so they carry its identity and could write its record.
  Kiro Crew blocks this with a strict session identity that a subagent cannot claim. Overlord's identity is attribution,
  not authentication, so this design does not close that gap (section 10, Later).

### 3.4 Cost

- One HTTP read in the hook at SessionStart for compact, resume and clear: not at every turn.
- Up to 2 KiB of context per compaction.
- Small rows: a busy session writes a few dozen entries a wave.

### 3.5 Red cases

| Case | Expected |
|---|---|
| Phase change with no reason | Refused, `phase-needs-reason` |
| A call sets only `next` | `goal`, `phase` and `tried` are unchanged |
| The 13th rejected approach | The oldest is dropped |
| Server unreachable at SessionStart | The slot prints nothing; the session starts normally |
| A worker's second wave | Starts with an empty record (new run) |
| A token-shaped string in `tried` | Redacted at write |
| Row is `shadow` | Nothing printed; size logged |

## 4. A closed list of what is and is not an ask

This section designs the check a coordinator makes before an ask or an item reaches you, and what the server holds it to.

### 4.1 The problem today

- A closed list of decisions only you make already exists, as a typed vocabulary: `OVERLORD_CLASSES`, O1 to O6
  (`shared/overlord.ts`: irreversible or outward-facing; spend beyond plan; goals, scope or definition of done;
  credentials and access; a fact only you hold; overriding a person). The coordinator's decision procedure lists the
  same six (`ccd/coordinator-skill/references/decision-procedure.md`, your rulings D-8126), and coordinator clause 21
  says to decide everything else.
- **Nothing applies that list to what reaches you.** An ask row has no class column, and releasing an ask to you carries
  no reason (`shared/api.ts`, `QuestionReleaseBody` is `{kind, fromId, fromUuid}`). An item row has no class either.
  Coordinator clause 24 tells coordinators to raise items "with `operatorClass`", but the item door does not read it
  (`server/src/coord/ledgersRoutes.ts#parseRaise`). Every server check on an item is about its shape.
- There is no written list of what is **not** an ask. The nearest are the review-round cutoff and "never ask for
  consent to a plan already inside the goals", in prose.
- Two of Kiro Crew's ask cases have no counterpart: (d) a costly preference the agent cannot infer, and (e) a choice the
  person said they will make.

### 4.2 The list

One list, in one file: the O classes stay in `shared/overlord.ts`, and the not-an-ask cases join them there as a second
map. The skill text and the decision procedure point at them and do not repeat them, as Kiro Crew's ask core does
(`rfc-reroute-first-ask-policy.md` §5.3). A single-definition test pins that the wording lives in that file only.

| Kiro Crew case | Overlord class | Change |
|---|---|---|
| (a) credentials, a sign-in or a permission only the person can grant | O4 | None |
| (b) spending past what was approved | O2 | None |
| (c) cannot be undone, or deletes or overwrites someone else's work | O1 | Description widened to name another's work |
| (d) a costly preference the agent cannot infer | **O7, new** | Needs your approval (section 4.4) |
| (e) a choice the person said they will make | **O8, new** | Needs your approval (section 4.4) |
| none | O3, O5, O6 | Unchanged, Overlord's own |

**Not an ask.** The coordinator decides these itself, records the call, and carries on:

| Code | Not an ask |
|---|---|
| N1 | The session's own time, round or retry limits |
| N2 | A rerun inside a count already approved, or one replacing runs that its own bug voided |
| N3 | Confirming a plan, design or step already inside the goals |
| N4 | A question you already ruled on (the ledger, the calls record or the digest has it) |
| N5 | A report of done work, even when the next step is yours; it is a statement, with no options |
| N6 | A blocked step with an allowed path, such as a refused push that a branch and a pull request can take |
| N7 | A request to loosen a rule, the sandbox or an approval: never asked, never offered as a reroute |

N6 and N7 carry Kiro Crew's two safety holds: another spelling of a blocked act is the same block, and a reroute that
itself needs O1 to O8 is still asked.

### 4.3 The design

The coordinator does the check. The server holds it to naming the class and measures how well the class held.

```mermaid
flowchart TD
  Q["Worker ask, or coordinator item"] --> C{"Coordinator checks<br/>O1 to O8, N1 to N7"}
  C -- "an N case" --> R["Coordinator rules it,<br/>records the call"]
  C -- "an O class" --> X["Release or raise<br/>with the class"]
  X --> V{"Server: class present<br/>and its proof present?"}
  V -- "no, row live" --> F["Refused, class-required"]
  V -- "no, row shadow" --> U["Recorded unclassed,<br/>reaches you"]
  V -- "yes" --> O["Reaches you,<br/>class shown"]
  Q -- "window ends, nobody checked" --> N["Reaches you<br/>marked unchecked"]
```
*Figure 4. The coordinator's check and the server's. The server never judges whether a class is right; it requires one,
and an ask nobody checks still reaches you when its window ends, marked unchecked, so no question is stranded.*

- **Items.** `parseRaise` reads `operatorClass` on `decide`, `do` and `value` items. A `secret` item is O4 by its kind.
  O7 needs a `notInferable` field naming what the coordinator read and why it still cannot choose. O8 needs a
  `reservedBy` reference to where you reserved the choice (a ledger ruling, a call record or a goals line). A new
  column, `operator_items.operatorClass`, has one writer: the raise.
- **Asks.** `asks release` gains a `class` field, O1 to O8, stored on the ask (`asks.releaseClass`, one writer: the
  release door). An N code is refused at release with the code's text, because an N case is the coordinator's to rule.
- **When nobody checks.** An ask whose 3-minute parent window (`server/src/askwindow.ts#ASK_GRACE_MS`) ends with no
  release reaches you as today, marked `unchecked`.
- **What you see.** Waiting on you shows the class on each row, or `unchecked`. Your existing `could-answer` mark
  (`shared/answerMarks.ts`: "the Overlord could answer this") becomes the measure of a row that need not have reached
  you, counted by class. A mark still grants nothing and decides nothing; it is only counted.
- **The Overlord.** When its triage hold is live, it reads the stored class instead of guessing one
  (`2026-11-09-overlord-design.md`, the triage hold and `return-over-asked`).
- **Server-raised items** carry the class their own kind table names, so the gate applies to the server too.

**What it needs from Claude Code:** nothing new. Asks still ride the structured ask the hook already captures.

### 4.4 The one decision that is yours

O1 to O6 are your ruling (D-8126). Adding O7 and O8 widens what may reach you, so it is yours to approve:

- **O7, a costly preference that cannot be inferred**, risks becoming the way back to over-asking. The `notInferable`
  field and your answer marks are its guard: every O7 shows what the coordinator read, and a `could-answer` mark on an
  O7 counts against it.
- **O8, a choice you reserved**, needs a reference to the reservation, so it cannot be claimed without one.

Recommended: approve both, with those guards. If you decline either, Kiro Crew's case maps onto O5 ("a fact only you
hold") and that class is refused at release.

### 4.5 Shadow, arming and refusals

- **Shadow first.** Row `ask-class`. In shadow a missing class is recorded as `unclassed` and the item or ask reaches
  you as today. Live, the item is refused `class-required` and the release is refused, leaving the ask held until its
  window ends.
- **Refusals:** `class-required`; `bad-class` (unknown or `unknown`); `not-an-ask` (an N code at release);
  `needs-reservation` (O8 without `reservedBy`); `needs-reason` (O7 without `notInferable`).

### 4.6 Cost

Two columns, one field on each of two doors, two skill clauses (pinned, so their tests change too), and a label on
Waiting on you. Coordinators write one more field per raise.

### 4.7 Red cases

| Case | Expected |
|---|---|
| `decide` item with no class, row live | Refused, `class-required` |
| Same, row shadow | Raised, stored `unclassed` |
| Release with N4 | Refused, `not-an-ask`, with N4's text |
| O8 with no `reservedBy` | Refused, `needs-reservation` |
| `secret` item with no class | Accepted as O4 |
| Ask whose window ends with no release | Reaches you, marked `unchecked` |
| The N list's wording copied into a skill file | Single-definition test fails |

## 5. A dispatch cap that lowers itself on corroborated congestion

This section designs a cap that follows the fleet's health between a floor of one and your setting.

### 5.1 The problem today

- There is one fleet-wide cap on active runs (`shared/api.ts#ACTIVE_RUN_STATES`: `dispatched`, `working`, `unknown`).
  It is either your override or a number derived from the machine's size: total memory, cgroup limit and cores
  (`server/src/coord/caps.ts#deriveCap`, `capNowOf`; D-8920). Those are static facts; no live signal moves the cap.
- Live signals exist, but each feeds something else. Memory pressure (PSI) and headroom gate only automatic wakes
  (`server/src/coord/wakeBudget.ts#wakeMemoryGate`) and the update sweep's pace. Provider errors feed only the retry
  nudges (`server/src/coord/providerRetry.ts`). Stall events feed only mail. An out-of-memory end of a worker's pane is
  read only by `ccd` (`ccd/ccd#_end_cause`). The test slice's heavy-run queue is visible only to `ccrc test --status`.
- The cap already governs starts only. A busy worker may run past it, and nothing is stopped to fit (D-8793). A resume
  is not charged.

### 5.2 The design

The cap you set, or the derived one, becomes the **ceiling**. A new **effective cap** sits between 1 and it.

```mermaid
stateDiagram-v2
  [*] --> AtCeiling: start, or stored state older than 60 min
  AtCeiling --> Lowered: two or more signals in one sample
  Lowered --> Lowered: two or more signals, cooldown passed, halve
  Lowered --> Lowered: clean 30 min with demand, plus one
  Lowered --> Lowered: idle 60 min, no signal, plus one
  Lowered --> AtCeiling: climbs back to the ceiling
  AtCeiling --> AtCeiling: one signal alone, hold
```
*Figure 5. The effective cap's moves. It halves only when two or more signals agree, and climbs back one step per clean
window; it never passes the ceiling and never stops a running worker.*

- **Signals.** One sample a minute. A signal that cannot be measured never fires.

| Signal | Fires when | Read from |
|---|---|---|
| `memory-pressure` | memory PSI `full avg10` at or above `PSI_WARN_FULL_PCT` (10) | the pressure lane (`server/src/pressure.ts`) |
| `headroom` | the session slice's headroom is below the wake gate's minimum | the pressure lane |
| `oom-end` | a session's pane was ended by the out-of-memory killer in the last 15 min | a new registry field that `ccd` writes from `_end_cause`, read through the agent |
| `stall-burst` | two or more `frozen`, `dead` or `failed` stall observations across the fleet in the last 15 min | `run_events` |
| `provider-overload` | provider-class stop failures on two or more accounts in the last 15 min | the turn markers' `failAts`, as the retry lane reads them |
| `test-queue` | a heavy test run has waited for a slot for 10 min or more | a new agent read of the test slots directory |

Excluded on purpose: an account's own usage limit (the swap handles it, and it does not mean the box is congested),
and load average (not measured today, and not worth a new reader).

- **Rules** (in the spirit of `adaptive-concurrency.md`, "Decision rules"):
  - **Lower** when two or more distinct signals fire in one sample, at least 15 min after the last lowering:
    `effective = max(1, min(effective - 1, ceil(effective / 2)))`. One signal alone holds.
  - **Raise one step** after 30 clean minutes (no signal at all) while a coordinator is waiting for admission
    (`admissionWaitSince` is set), at most once per 30 minutes.
  - **Idle recovery:** one step after 60 minutes with no signal and no demand, so a cut does not outlive its evidence.
  - **Ceiling moves:** if you raise the ceiling while the effective cap sits at the old one, it follows. If you lower the
    ceiling below the effective cap, the effective cap drops to it.
  - **Never** above the ceiling, never below 1, never stops a running worker, never refuses a resume or a send-back
    to a sleeping worker (D-8792, D-8793 stand).
  - **Restart:** the stored effective cap is used when it is less than 60 minutes old. Otherwise the cap starts at the
    ceiling.
- **Owners.** The policy is a pure L1 module, `server/src/coord/adaptiveCap.ts`. It takes the time as an input. Its
  state, the effective cap with the time and signals of its last move, is one row with one writer: a new lane on the
  pressure lane's schedule. `capNowOf` gains that row as an input and stays the one place the cap is decided, and
  `dispatch.ts#capNow` stays its one reader.
- **What a coordinator sees.** The refusal stays `cap-concurrency`, with two additive fields: `source: 'adaptive'` and
  the signals that fired. The admission wake mails it when a slot frees, as today.
- **What you see.** The caps view shows the ceiling, the effective cap and the firing signals. Each move writes one feed
  line.

**What it needs from Claude Code:** nothing.

### 5.3 Shadow, arming and refusals

- **Shadow first.** Row `cap-adaptive`. In shadow the lane computes the effective cap and writes each would-be move to
  the feed and the caps view, while dispatch uses the ceiling. Live, dispatch uses the effective cap.
- The lane refuses nothing itself. Its only refusal is the existing `cap-concurrency` at dispatch.

### 5.4 Cost

One pure decision a minute, two new readers (the out-of-memory end and the test-slot wait, each one small read through
the agent), one row, and a feed line per move. The real cost is fewer starts while the box is unwell. That is the point,
but it can slow a programme. The shadow period measures how often it would have lowered the cap.

### 5.5 Red cases

| Case | Expected |
|---|---|
| Memory pressure alone | Hold |
| Memory pressure and an out-of-memory end together | Halve |
| A second pair 5 min later | Hold (15-min cooldown) |
| Effective cap below the running count | New starts refused; nothing is stopped |
| Ceiling lowered under the effective cap | Effective cap drops to the ceiling |
| Pressure reading unmeasured | That signal does not fire |
| Server restarts after 2 hours | Starts at the ceiling |
| Row is `shadow` | Feed line only; dispatch uses the ceiling |

## 6. Three detectors: stall by output, loops, and recurring failures

This section designs three detectors that share inputs: the turn marker, the hook's report door and the practice cases
lane.

```mermaid
flowchart LR
  H["Session hook"] -->|"tools count, loop state"| M["Turn marker"]
  H -->|"refusal, loop reports"| R["continuity_hook_reports"]
  L["Landing checks lane"] -->|"red check names"| X["landing_check_failures"]
  M --> A["A: produced clock<br/>stall.ts"]
  M --> B["B: loop notice<br/>stall pass"]
  R --> C["C: practice cases<br/>casesDue"]
  X --> C
  S["run_events<br/>stall observations"] --> C
  C --> D["Weekly lesson draft<br/>for your yes"]
```
*Figure 6. Where each detector reads. The hook writes the marker and its reports; the landing checks lane records which
checks failed; the stall pass and the practice cases lane decide.*

### 6.1 A: stall measured by what the worker produced

**Today.** The stall watch's quiet clock restarts on any run mail to the worker, not only on what the worker does
(`stall.ts#stallFacts`, `stallMarkQuiet`: `inboundLast` is in the maximum). A coordinator's nudge, a landing notice or a
brief resets it. A nudge also opens a turn, and that turn's `stopAt` resets it again, even when the reply was one word.
Kiro Crew's fleet probe counts only rows the session produced, "so a supervisor's own nudge cannot read as worker
progress" (`pipeline-conductor.md`, "The bundled scripts").

**The design.**

- The clock starts at the run's assignment: dispatch, a fix-round brief or a send-back. It restarts only on output:
  - the worker branch's tip moved, which the server already reads for the done fingerprint;
  - a main turn ended that made at least one tool call (the marker gains `tools`, the turn's count);
  - the worker sent mail, other than its reply to a stall-check, which keeps today's backoff but does not restart the clock.
- Inbound mail no longer restarts the clock, except an assignment.
- The rest of the ladder is unchanged: its rungs, levels, holds and texts.
- Shadow first, row `stall-produced`: both clocks are computed, and the feed shows where the new one would have rung
  sooner.

### 6.2 B: a loop detector

**Today.** Nothing fingerprints an error. The `failed` arm counts repeated API failures by token
(`server/src/coord/stopFailure.ts`), and the retry ladder counts failures. A tool that fails the same way ten times in a
row reaches no lane, and the hook's deny arms record nothing after they print.

**The design.**

- **Fingerprint (L1, a pure function in `shared/`, so the hook's jq and the server agree on the vectors in one fixture
  file).** It covers the source (a deny arm, a failed tool or a stop failure), the tool name, the deny arm's rule or the
  exit class, and the error text. The text has paths, long hex ids and numbers collapsed and is cut to 120 characters,
  after `ops-mission-control.md` §1 and `memory-skills-hooks.md` "Recurring tool failures". The fingerprint is the first
  12 hex characters of its SHA-256. A command line is never part of it.
- **State in the turn marker** (its one writer is the hook): `loop: {fp, n, firstAt, lastAt, source}`. It counts only
  consecutive repeats. A different fingerprint, or the same tool succeeding, resets it.
- **At the third repeat**, the hook does two things:
  - It adds one line to what the session reads next: the deny reason for a deny, or the tool result's added context
    for a failure. The line says: "Third identical failure in a row. Change approach, or ask; repeating will not help."
    Nothing is typed into the pane.
  - It sends a `loop` report. The stall pass mails the run's coordinator once per run and fingerprint, deduped by a
    `run_events` observation.
- Shadow first, row `loop-notice`: the hook reports but adds no line, and no mail goes out.

**What it needs from Claude Code:** a failed tool's result in a hook. The deny arms are the hook's own. A failed tool
call reaches the hook only if the installed build fires a post-tool event for failures, and the hook does not handle one
today (`shared/hook-events.ts`). The plan measures this on the installed build first. Without it, B covers deny arms and
stop failures only, and says so in its row's text.

### 6.3 C: recurring failures across sessions and days, drafted as a lesson

**Today.** A recurrence lane exists, in shadow: `practice_cases`, decided by `server/src/coord/practiceCases.ts#casesDue`.
It opens a case at 3 occurrences in 14 days, or in 2 programmes, and its only writer today is for stall arms. Its
trigger table also has `refusal` and `health` rows, which nothing writes (`shared/practice-triggers.ts`). Hook denies
are not durable. Red checks are durable only as a word, with no check names (`shared/landing.ts#checksRowDetail`).
Nothing drafts a lesson. The Overlord spec specifies the playbook a lesson would go into (`2026-11-09-overlord-design.md`
§9.7, §10.5, `propose-practice`), and it is not built.

**The design.** It extends the practice cases lane and builds no second one.

- **Recorders, one writer each:**
  - The hook's deny arms send a `refusal` report: the arm's id, the tool and the rule id. They never send the command.
  - The landing checks lane writes each red check's normalised job name (shard index removed) to
    `landing_check_failures`.
  - Loop reports come from B.
  - Stall observations already exist.
- **Triggers.** The trigger table gains three kinds: `hook-refusal`, `red-check` and `loop`. The existing `refusal` and
  `health` rows get their writers or are removed. A trigger row with no writer is a defect the plan closes.
- **What counts as recurring.** Today's rule, plus Kiro Crew's spread rule: the occurrences come from two or more
  sessions, or two or more UTC days. One burst in one session on one day is not a recurrence (`memory-skills-hooks.md`,
  "Recurring tool failures").
- **The draft.** At most one item a week, batching every new case, so you are not asked once per case. The server
  composes each draft from the case's own words only (its kind, key, counts, programmes and days), with a template per
  trigger kind, and never quotes transcript text. The item is a `decide` item of class O8: this design reserves the
  lesson for your yes. If you decline O8 (section 4.4), it carries O3 instead, because a lesson changes how the
  programme's work is done. Its options are Save or Discard, and you can edit the draft first.
- **Where a saved lesson goes:** into the Overlord's playbook (§9.7). Until that is built, cases and drafts stay in
  shadow and are visible on the Shadow lanes card.

**What it needs from Claude Code:** nothing beyond what A and B need.

### 6.4 Cost

- A: one more marker field, and one branch-tip read per worker per stall pass. That read is already made for done
  fingerprints. The plan measures whether it is cached.
- B: one normalisation and one comparison in the hook on a deny or a failure (not on success), and one report at the
  third repeat. It is held to the hook cost suite's budget.
- C: one report row per deny, one row per red check, one item a week at most.

### 6.5 Red cases

| Case | Expected |
|---|---|
| A: the coordinator nudges, the worker answers "ok" with no tool call | Clock not restarted |
| A: a fix-round brief arrives | Clock restarts (it is an assignment) |
| A: the branch tip moves | Clock restarts |
| B: the same deny three times in a row | One line added; one coordinator mail per run and fingerprint |
| B: the same deny twice, then a different failure, then the first again | No loop (count resets) |
| B: two errors that differ only in a path or a number | Same fingerprint |
| C: 5 refusals by one session in one hour | No case (one session, one day) |
| C: 3 refusals over 2 days in 2 sessions | Case opens |
| C: four new cases in one week | One item, four drafts |
| C: a draft would quote a command | Never: drafts use the case's words only |

## 7. Decisions

Each decision below is the designer's call unless it says the operator's; the operator's are listed again in Where things
stand.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| C1 | Who decides a turn report is worth sending | Hook decides; server decides | Server: the hook only reports, so a decision is not made in delivery code | Proposed |
| C2 | One waiting report per worker | Replace the unread mail; dedupe plus a read door | Dedupe plus a read door: mail rows stay immutable | Proposed |
| C3 | Work record store | New store; continuity notes; a new continuity fact | A new fact in continuity, append-only, one writer | Proposed |
| C4 | Phase words | Free text, as Kiro Crew; a closed list | Closed list: the server and the turn report can read it | Proposed |
| C5 | Where the ask list lives | Skill prose; a new list; extend O classes | Extend `OVERLORD_CLASSES`, with the N list beside it | Proposed |
| C6 | Add O7 and O8 | Add both; add one; map onto O5 | Add both, with their guards; the operator's call | Awaiting |
| C7 | Server's role in the ask check | Judge the class; require it | Require it, count it against answer marks; the coordinator judges | Proposed |
| C8 | Provider errors as a cap signal | Never, as Kiro Crew; always; only across accounts | Only across two or more accounts: one account's trouble is the swap's | Proposed |
| C9 | Cap's lowering step | Minus one; three quarters; halve | Halve, bounded by minus one and a floor of one, as Kiro Crew | Proposed |
| C10 | All hook edits in one PR | One per addition; one groundwork PR | One groundwork PR: five additions touching one file would conflict | Proposed |
| C11 | Loop threshold | Two; three; configurable | Three in a row: fixed, from the brief | Proposed |
| C12 | Lesson item cadence | Per case; weekly batch | Weekly batch, after Kiro Crew's weekly note | Proposed |

## 8. Phasing

This section says what can build in parallel once rebrand phase 3 has placed the new command names, and in what order.

Every addition touches the session hook except the ask list and the adaptive cap. So the hook edits go in one groundwork
pull request (G), and the three hook-free pieces start at once.

```mermaid
flowchart LR
  P3["Rebrand phase 3 lands"] --> G["G: hook groundwork<br/>marker tools and loop,<br/>report kinds, record slot"]
  P3 --> Q["4: ask list"]
  P3 --> K["5: adaptive cap"]
  G --> T["1: turn-end report"]
  G --> W["2: work record"]
  G --> A["6.1 A: produced clock"]
  T --> B["6.2 B: loop notice"]
  G --> C["6.3 C: recurring failures"]
  OV["Overlord playbook built"] -.-> C
```
*Figure 7. Build order. Wave 1 runs G, the ask list and the adaptive cap side by side; wave 2 runs the turn-end report,
the work record and the produced clock; wave 3 runs the loop notice and the recurring-failure detector, whose lesson
step waits for the Overlord's playbook.*

| Wave | Pull requests, in parallel | Depends on |
|---|---|---|
| 1 | G (hook groundwork, all dark); section 4 (server and skills); section 5 (server and agent) | Rebrand phase 3 |
| 2 | Section 2 (turn-end report); section 3 (work record server and card); section 6.1 (produced clock) | G |
| 3 | Section 6.2 (loop notice; reuses section 2's mail pattern); section 6.3 (recorders, triggers, weekly draft) | G, section 2; the lesson step also needs the Overlord playbook (§9.7) |

G changes no behaviour on its own: the new marker fields, report kinds and the record slot are written and stored, and
nothing reads them until a later wave's row is armed. Each later pull request brings its own Shadow lanes row, seeded
`shadow`.

## 9. Testing and proof

This section says how each addition is tested before it merges, and what is measured in shadow before it is armed.

**Tests, written first.** Each decider is pure, so each guard gets a test that goes red when the guard is removed, run
through the mutation runner rather than hand-made mutants. Each test lists its red cases from the tables above. Hook
changes run in fixture homes through `makeCcdHarness`, never against the live home, and the hook cost suite measures
the Stop, PostToolUse and SessionStart arms before and after. Skill clause changes update their pinned tests in the
same pull request. Every new row gets its census entry, and every new door gets its census entry and gate row.

**Measured in shadow before arming** (each row's card shows its numbers; you arm it on the Shadow lanes card):

| Addition | Measured | Arm when |
|---|---|---|
| Turn-end report | Would-send count a day; share followed by `wave-done` within 10 min (false alarms); hours saved against the stall ladder | False alarms under one in five |
| Work record | Sessions keeping a record; print size; tried-and-rejected approaches re-attempted after a compaction | Records kept by most dispatched workers |
| Ask list | Share of items and asks unclassed; class mix; `could-answer` marks by class | Unclassed under one in ten |
| Adaptive cap | Would-be lowerings a week; how many matched a real out-of-memory end or stall burst | Most lowerings matched a real incident |
| Produced clock | Runs where the new clock would ring sooner; how much sooner | No false rings on a week of runs |
| Loop notice | Loops seen a week; how many ended by themselves within two more tries | Most were real loops |
| Recurring failures | Cases a week; your Save and Discard ratio once live | Built after the playbook |

## 10. Promise delta

```promise-delta
none - a design spec that ships no behaviour; every addition is off until its Shadow lanes row is armed, and the build pull requests carry any Promise change
```

## Words used here

- **Shadow lanes card:** the Settings card with one row per shadow lane, each `shadow` or `live` (`shared/lane-arm.ts`).
- **Turn marker:** the hook's one-line record of a session's main turn, `$REG/<id>.turn.json`.
- **Hook report door:** `POST /api/sessions/:id/report`, the hook's one door to the server, whose kinds are a table.
- **Practice case:** a recurring signature the practice cases lane opened, waiting to become a lesson.
- **Ceiling:** the cap you set, or the derived cap when you have not set one.

## Where things stand

### Agreed

- All five additions, designed now and built after rebrand phase 3 lands (the operator, 2026-12-01).
- Every addition runs on what Overlord owns, ships in shadow, and is armed from the Shadow lanes card.

### Waiting on you

- **O7 and O8** (section 4.4): add "a costly preference that cannot be inferred" and "a choice you reserved" to the
  decisions only you make. Recommended: yes, with the `notInferable` and `reservedBy` guards.

### Later

- A strict identity a subagent cannot claim, so a worker's subagents cannot write its record: when attribution becomes
  authentication.
- Applying a saved lesson: when the Overlord's playbook (§9.7) is built.
- Provider errors scoped to one account as a separate signal for the swap, not the cap: if the swap asks for it.
- A turn-end report for the Overlord's own children: when the Overlord dispatches workers.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the figures are unchecked on the rendered page.*
