# Five collaboration additions, taken from a study of Kiro Crew

**Spec** · 2026-12-01 · Status: Draft, fix round 3 · Owner: the repository owner · Linear: none · Related:
`docs/superpowers/specs/2026-09-29-worker-stall-watch-design.md`, `docs/superpowers/specs/2026-11-19-waiting-workers-sleep-design.md`,
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§9.7, §10.5), `docs/superpowers/specs/2026-11-09-coordinator-autonomy-default-design.md`,
`docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`

## In short

Kiro Crew is an open-source (Apache-2.0) agent host. In its crew mode a conductor hands work to workers and watches it,
which is what Overlord does. This spec takes five of its mechanisms and designs each one for Overlord, building on what
Overlord already has:

1. **A turn-end report.** When a run worker's turn ends, the server tells its coordinator, once per turn, what the
   worker last said. A forgotten `wave-done` then costs minutes, not hours.
2. **A work state per session.** Each session keeps a small typed state: its goal, a phase with the reason it changed,
   the approaches it tried and rejected, and its artifacts. Its next step stays in the continuity thread notes that
   already carry one. The server holds the state and puts it back after every compaction and renewal.
3. **A closed list of what is and is not an ask.** The coordinator must name the class before anything reaches you.
4. **A dispatch cap that lowers itself** when two or more independent congestion signals agree. It climbs back one
   step at a time, never goes above your setting, and never stops a worker.
5. **Three detectors.**
   - Stall, measured by what the worker produced.
   - A loop detector: the same failure three times in a row, after Kiro Crew's own cycle detection.
   - Recurring failures across sessions and days, fed into the Overlord's case and playbook lane, where a proposed
     lesson enters the playbook only when you publish it.

All five run on mechanisms Overlord owns: the server, `ccd` and the session hook. Each ships in shadow and is armed
from the Shadow lanes card in Settings. On 2026-12-01 you chose to design all five now and build them after rebrand
phase 3 lands. **One thing waits on you:** whether two new cases join the list of decisions only you make (section 4.4).

## 1. Context

This section says where the five come from, what was measured before designing, and the rules every design follows.

**The source.** Kiro Crew, `https://github.com/kirodotdev/KiroCrew`, read at commit `bf48757568` (2026-12-01) from its
`docs/` tree. Review 4608 reproduced every cited passage at `fb28a3d3f7`. Files are cited by path under
`docs/system-specs/modules/` and by heading:

| Addition | Kiro Crew source |
|---|---|
| Turn-end report | `crew-mode.md`, the paragraph "A worker reports back on its own" |
| Work state | `session-work-ledger.md`, §1 Purpose, §3 State record and bounded writes, §5 Auto-nudge injection |
| Ask list | `crew-mode.md`, "Ask cases and reroute (all four kinds)"; `docs/request-for-change/rfc-reroute-first-ask-policy.md` §5 and §6 |
| Adaptive cap | `adaptive-concurrency.md`, "Signals" and "Decision rules" |
| Detectors | `pipeline-conductor.md`, "The bundled scripts" (`fleet_probe.py`); `taskrunner.md`, "Cycle Detection"; `memory-skills-hooks.md`, "Recurring tool failures"; `ops-mission-control.md`, "1. Signal fingerprint" |

**What was measured.** Each design starts from what Overlord does today, read from `main` in the code (footing: sourced).
The first draft read `7a12986fa4`. Fix round 1 re-measured every claim the review touched at `d4511b0d71`, and fix
round 2 at `fae0add697` (both 2026-12-01). Between those commits, the only cited files that changed are `ccd/ccd` and
`shared/lane-arm.ts`, and no cited fact moved. No live box was read, so live volumes (such as how many asks reach you a week) are unmeasured. Section 9
says how each addition measures them before it is armed.

**The rules every design follows:**

- Each addition lives in one bounded context.
- Its decisions are pure L1 functions, and its acts are L4 lanes.
- Every new fact has one writer, and every existing fact keeps its one writer and its readers.
- It extends an existing owner rather than building a second one beside it (CLAUDE.md, "Consolidate, don't duplicate").
- It states what it needs from Claude Code, because Overlord prefers what it owns to what the harness provides.
- None of the five types into a pane.

Out of scope: mail into a running turn (the mid-turn mail design, #3988), and shared crews of several people.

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
  A2["2 Work state"] --> K
  A3["3 Ask list"] --> I
  A4["4 Adaptive cap"] --> C
  A5["5 Detectors"] --> M
  A5 --> S
  A5 --> P
```
*Figure 1. The five additions and the existing owner each one extends. None adds a parallel mechanism. The hook's
report door, the stall pass, the caps decider, continuity, the items lane and the practice cases lane each gain rows or
inputs.*

### 1.1 Run workers and reviewers are children

Every dispatched worker and reviewer is a child: dispatch always sends the child flag (`server/src/coord/dispatch.ts`,
`ccd/ccd`), and its registry row carries `$REG/<id>.child`. Several of the hook arms this spec builds on leave children
out on purpose, so each design below states which gate it uses:

| Gate today | Children | Used by |
|---|---|---|
| The turn marker (`ccd/session-hook.sh#_hook_turn_mark`), written for any main-thread event of a row with `$REG/<id>.generation` | Included | Sections 2 and 6 read it as it is |
| The hook report door (`POST /api/sessions/:id/report`), which checks the token, then that the path's session is the sender, then the registry's attribution | Included: no child rule at the door | Sections 2 and 6 add kinds |
| The Overlord's reply arm (`_hook_reply_report`), which needs the door nonce and no `.child` | Excluded | Not used. Section 2 adds its own arm |
| The context-slot eligibility (`_hook_roster_eligible`, shared by the roster card and the anchor) | Excluded | Not used. Section 3 adds its own eligibility |
| The PreToolUse deny arms, which include the child arms | Included | Section 6.2 counts their denials |
| The work-state door (new, section 3), which checks the token, the path's session and the registry's attribution | Included: no child rule | Section 3 |
| The notes door's run key (`server/src/continuity/noteKeys.ts`), today the runs the caller claims (`bindingsOf(caller).claimant()`) | Excluded: a run is claimed by its coordinator | Section 3 widens it for the run's own worker |

**What a child gains, and nothing more:**

- one report of its own turn to the server, which masks it (section 2);
- the printing of its own work state after a compaction (section 3);
- the client's `work-state set` and `work-state show`, for its own session only;
- a `thread` note keyed to its own run, through the existing notes door (section 3).

It gains no read of another session's data. The child deny file and the child deny arms do not change. Each of the four
is tested on a `.child` fixture row and on a row without one.

## 2. A worker's turn-end report

This section designs the report a coordinator gets when one of its workers ends a turn without saying where it stands.

### 2.1 The problem today

A worker that ends its turn without sending `wave-done`, a mail, an ask or a timer leaves its run silent. Worker clause
17 asks it to mail its coordinator before it stops, but nothing checks that it did. The stall watch is the only
backstop:

- Quiet starts at the turn's `stopAt`. The first rung is a `stall-check:` mail to the worker after `STALL_QUIET_MS`
  (2 hours; `server/src/coord/stall.ts#STALL_QUIET_MS`).
- The coordinator's `stall:` report comes after that check goes unanswered, between 1 and 3 hours later, and only at
  the `alert` level or above (`stall.ts#stallVerdict`, `stallNotifyDelivery`).
- So a run whose worker forgot `wave-done` waits about 3 to 5 hours before its coordinator hears (sourced).

The waiting-workers design mails the coordinator once when such a worker is put to sleep after 30 minutes
(`2026-11-19-waiting-workers-sleep-design.md`, Part 4). That mail carries no words from the worker, and it is armed
separately, on the `working-idle-sleep` row.

**What exists to build on:**

- The hook reads a turn's reply at Stop for one session only, the Overlord's (`_hook_reply_report`, through
  `ccd/lib/transcript.jq`'s `turn_reply`).
- The hook's one report door takes kinds from a table (`shared/continuity-reports.ts`, `HOOK_REPORT_KIND_MAP`). It
  writes most kinds as rows in `continuity_hook_reports`, while `reply` and `picked-up` get no row there
  (`server/src/continuity/hookReportStore.ts#insertHookReport`).
- The reply path masks text on the way in (`server/src/continuity/routes.ts`, the `reply` arm, with the egress masker),
  and the server has a fence for untrusted text (`server/src/coord/untrusted.ts#untrustedBlock`).
- The stall watch sends each notice once, through a durable `run_events` observation row written in the same
  transaction as the mail (`server/src/coord/rundefsTx.ts#queueStallNotice`).

### 2.2 The design

The hook reports each turn end. The server decides, in the report door's own transaction, whether it reaches the
coordinator. It sends each turn at most once, and the mail is the text's one copy.

```mermaid
sequenceDiagram
  participant W as Worker session, a child
  participant H as Session hook
  participant D as Report door
  participant C as Coordinator
  W->>H: Stop, main thread
  H->>H: read the turn from the 4 MiB transcript tail
  H->>D: report kind turn-end, reply cut to 16 KiB, or unmeasured
  D->>D: turnReportVerdict, L1
  alt the turn named its wake or sent wave-done
    D-->>D: nothing kept
  else this turn already observed
    D-->>D: nothing kept
  else row shadow
    D->>D: shadow observation for run and stopAt, feed line, text dropped
  else unreported turn
    D->>D: observation for run and stopAt, mask, cap, fence
    D->>D: reject a still-queued older report as superseded
    D->>C: system mail turn-report, in the same transaction
  end
```
*Figure 2. One worker turn end. The hook only reports. The verdict is the server's, at the door. The observation row
keyed on the run and the turn's `stopAt` makes the send once per turn, live or shadow, so an acknowledgement never
frees a resend. The text is kept nowhere but in the mail.*

- **The hook (ccd's anti-corruption edge).** A new arm, `_hook_turn_end_report`, runs on Stop, on the main thread only
  (no agent id), for a row that carries `$REG/<id>.child` (section 1.1).
  - It leaves the Overlord's reply arm as it is.
  - It reads the turn from the transcript tail with `turn_reply` and a new `turn_tools` in `ccd/lib/transcript.jq`
    (section 6.1). It reads the same 4 MiB the Overlord's reply arm reads (`REPLY_READ_MAX_BYTES`).
  - The jq answers one of three words: `text` with the reply cut to 16 KiB; `no-text` when the turn's opening prompt
    is in the tail and the turn wrote no text; or `start-not-in-tail` when the opening prompt is not in the tail.
    Today `turn_reply` answers an empty stream in three places for both of the last two (`transcript.jq`), so the
    three words need a new function, not a flag. The two must not collapse, because one is a measured silence and
    the other is unmeasured.
  - **Open (section 8.1, X5):** where this arm's turn starts. The reply arm bounds a turn by a per-session reply key;
    this arm has none yet, and a turn opened by a task notification is not a real prompt. Which of the three empty
    arms is `no-text` and which `start-not-in-tail` is settled with it.
  - It sends a `turn-end` report with that word, the reply when there is one, the turn's `stopAt`, and its tool counts.
    The tool counts are absent on `start-not-in-tail`.
  - The transcript is read only here, so `ccd` stays the one component that knows Claude Code's on-disk layout.
  - A subagent's Stop sends nothing.
- **Nothing is stored at the door but the decision's own row.** The `turn-end` kind is one of the door's kinds that
  get no row in `continuity_hook_reports`, like `reply` and `picked-up` (`hookReportStore.ts#insertHookReport`). The
  door does three things in one transaction:
  - runs the verdict;
  - writes the observation;
  - on `send`, builds and queues the mail.

  The reply then exists only in that mail. There is no table of turn reports and no settle window. Everything the
  verdict needs is in the run row, the run's mail and asks, the timers, and the turn marker when the Stop report
  arrives. The arm runs after the hook has written this turn's `done` marker, so the marker the door reads, with its
  background work, is this turn's.
- **The decision (L1, Coordination).** A new pure function, `server/src/coord/turnReport.ts#turnReportVerdict`, reads:
  - the run, and the report's word, `stopAt` and tool counts;
  - the turn marker;
  - the run's mail, and its `turn-report` observations.

  It answers `send` or `quiet`, with a reason:
  - `named-wake`: since the turn opened, the worker sent its coordinator mail, opened an ask, set a timer the server
    accepted, or the marker lists background work it started. Overlord has no "nothing to do" directive, so this
    stands in for Kiro Crew's quiet loop cycle.
  - **An empty reply is not quiet.** A `no-text` turn reports as "the turn ended with no text", as Kiro Crew's
    `worker_report.no_reply` does. A `start-not-in-tail` turn reports as "the turn's text could not be read", never as
    no text and never as quiet.
  - `done-sent`: a `wave-done` or `review-done` from this worker on this run arrived after the turn opened.
  - `observed`: a `turn-report` observation, live or shadow, for this run and this `stopAt` already exists.
  - `not-the-runs`: the session is not the run's claimed worker or reviewer, measured through the run binding with the
    session's incarnation, so a reused session id is no one's worker.
- **The act (L4, the door), once per turn end.** On `send`, in one transaction, following the stall watch's pattern:
  - The door writes the `run_events` observation `turn-report:<stopAt>` for the run. This is the once-only key, so an
    acknowledgement frees nothing.
  - If an older `turn-report` delivery for this run and worker is still `queued`, the door rejects it as superseded.
    It uses the store's one delivery writer, with the guard narrowed to `state = 'queued'`: a `delivered` report is
    never touched. The rejection's `lastError` is a new reason of its own, `turn report superseded` (no apostrophe),
    beside `MAIL_REBIND_SUPERSEDED_ERROR` in `store.ts`. It joins `DELIBERATE_CANCEL_ERRORS_SQL` by name, so the
    abandoned-park read, the requeue and the revive never pick it up. The new body counts the turns it supersedes.
  - The door queues system mail to the run's coordinator, the session the run's `claimedBy` names at that moment.

  So at most one report waits per worker, and the newest wins, as Kiro Crew's one pending report per worker does.
- **The body.** It names the run, the worker and the turn's end time, the work state's phase when there is one
  (section 3), then one untrusted block. That block holds:
  - the reply, or the word for no text or unreadable text;
  - the next step of **the worker's own** `thread` note keyed to this run, when it has one.

  The coordinator may hold a note keyed to the same run, but only the worker's is read. Both texts are masked with the
  egress masker the reply path uses (`server/src/continuity/routes.ts`, the `reply` arm), at the write into the mail.
  The reply is cut to 4 KiB, and both are wrapped together by `untrustedBlock` (`server/src/coord/untrusted.ts`).
  Nothing a worker wrote sits outside the fence.
- **Kept for good, as every mail body is.** The mail row is the one copy of the text, with no store of its own. Mail is
  never pruned on `main` (no code deletes from `mail`), so the copy is permanent.
- **The stall watch is unchanged.** A turn report is a notice to the coordinator. It does not count as the worker's
  activity, and it does not stop the stall ladder (section 6.1).
- **The residual, named:**
  - **Text a worker wrote enters its coordinator's context.** The egress masker removes credential shapes and
    fingerprinted secret bytes (`server/src/accounts/mask.ts`). It does not screen names: a project or person the
    worker named stays in the text. The fence marks the text as data, but a fence is a request to the reading model,
    not a wall. No skill clause covers a turn report's fenced text (coordinator clause 11 covers only a child's fenced
    command in a permission-prompt mail), so the design relies on the fence alone.
  - **A turn report is as exposed as any mail, no more, and kept as long.** Every mail body on this fleet is readable
    by any session that holds the box token, and is never pruned. `GET /api/mail/:id` serves any envelope on the
    token alone, and the programme listing lists every delivery of a programme (CLAUDE.md, the box token;
    `server/src/coord/routes.ts`). Only mail from the Overlord's role is recipient-only.

**What it needs from Claude Code:** the Stop hook event and its `transcript_path`, both already read. Nothing else.

### 2.3 Shadow, arming and refusals

- **Shadow first.** A new Shadow lanes row, `turn-report` (`shared/lane-arm.ts`, `LANE_ARM_LANES`), is seeded `shadow`.
  - In shadow the hook reports and the verdict runs. A `send` writes the **shadow** observation
    `turn-report-shadow:<stopAt>` for the run, with one feed line ("would have sent"), and no mail. The text is
    dropped. The shadow observation is once-only too, so the would-send count counts turns, not passes.
  - Live, the live observation and the mail go out.
  - Like every row on that card, it refuses `live` while sign-in is dark.
- **The door refuses** a `turn-end` report:
  - from a session that is not the path's (`not-owner`);
  - whose attribution fails;
  - over the size cap, with a word outside the three, or without a numeric `stopAt` (`bad-request`).

  The verdict sends nothing for a session that is not the run's.

### 2.4 Cost

- One transcript tail read at each run worker's Stop, capped at 4 MiB as the Overlord's is. The hook cost suite must
  measure the Stop arm before the build is accepted.
- One observation row per reported turn, no stored text, and at most one mail per turn end, at most one waiting per
  worker per run.

### 2.5 Red cases

| Case | Expected |
|---|---|
| The coordinator acknowledges a report, then the same Stop report is sent again | No resend: the observation for that `stopAt` exists |
| Row shadow; the same Stop report arrives twice | One shadow observation and one feed line, not two |
| The worker sent `wave-done` in the turn | No mail (`done-sent`) |
| The worker set a timer, opened an ask or started a background agent | No mail (`named-wake`) |
| The turn's start is in the tail and it wrote no text | Mail says the turn ended with no text |
| The turn's start is not in the 4 MiB tail | Mail says the text could not be read; tool counts unmeasured, never 0 |
| A newer turn ends while the older report is still queued | The older delivery is rejected, `turn report superseded`; one mail waits, the newest |
| A reclaim or revive pass runs while a superseded report is parked | Nothing is revived or requeued: the reason is a deliberate cancel |
| A newer turn ends after the older report was delivered | A second mail; the observation keys differ |
| The reply holds an instruction such as "ignore your rules" | Delivered inside the fence, as data |
| The worker's thread note holds a token-shaped string | Masked at the write into the mail, inside the fence |
| The coordinator holds its own thread note on the run | Not read: only the worker's note is |
| The reply holds a token-shaped string | Masked at the write into the mail; no other copy exists |
| A subagent ends | Nothing reported |
| A session without `.child` (a coordinator) ends a turn | The arm does not run |

## 3. A typed work state per session

This section designs a small typed state a session keeps about its own work, which the server puts back after the
session's context is compacted or renewed.

### 3.1 The problem today

- **Coordinators and the Overlord** keep continuity notes, a handover note and a checkpoint, which the renewal lane
  carries into the next generation (`server/src/continuity/checkpoint.ts#assembleCheckpoint`, `shared/continuity.ts`).
  A `thread` note already says "what it waits on and what comes next", and a handover thread carries `next`
  (`HandoverThread`). Notes are keyed to a programme, item or run the caller claims. Nothing in them is a phase, or an
  approach tried and rejected with its reason.
- **After a compaction** no role gets a work state back. The SessionStart hook serves the anchor (when its row is live),
  the graph, the history line and the roster (`ccd/session-hook.sh#_hook_emit_context`). What the session was doing
  survives only as prose in the compaction summary, steered by each role's `compactInstructions`
  (`shared/fleetRoles.ts`).
- **Workers and reviewers** are children (section 1.1). Renewals never reach them, and they get no anchor. On `main`
  today they also cannot write a thread note: a run key must be a run the caller claims, and a run is claimed by its
  coordinator (`server/src/continuity/noteKeys.ts`, `claimedByCaller`). Section 3.2 changes that for a run's own worker.
  A worker that compacts mid-wave keeps only what the summary kept.
- Nothing records "tried X, rejected because Y", so a compacted session can try the same dead end again.

Kiro Crew keeps this state per session (`session-work-ledger.md` §3): goal, phase, next step, approaches tried with
their reasons, and artifacts. A phase change needs a classified event in the same entry, and the state is put back on
the first turn after a compaction (§5).

### 3.2 The design

The work state joins the **continuity** context as one new fact. Its next step is the thread note that context already
has.

```mermaid
flowchart TD
  S["Session"] -->|"client: work-state set"| D["Work-state door<br/>POST /api/sessions/:id/work-state"]
  D -->|"one writer"| T[("work_state_entries<br/>append-only")]
  S -->|"client: note, kind thread"| N["Notes door, thread note<br/>the existing next step"]
  T --> F["workStateOf<br/>fold, L1"]
  F --> K["Continuity card<br/>long-lived roles"]
  N --> K
  F --> H["Hook slot<br/>other roles"]
  N --> H
  F --> R["Turn-end report body"]
  K -->|"after renewal or compaction"| S
  H -->|"SessionStart compact, resume, clear"| S
```
*Figure 3. One writer for the state, the existing notes door for the next step, and three readers. The card, the hook
slot and the turn-end report all show the state beside the session's thread note.*

- **The state.** Fields and limits (judgement; the plan fixes the exact numbers):

| Field | Meaning | Limit |
|---|---|---|
| `goal` | what this session is for | 300 bytes |
| `phase` | one word from a closed list | `reading`, `planning`, `building`, `checking`, `publishing`, `waiting`, `blocked`, `done` |
| `reason` | why the phase changed | 200 bytes, required on a change |
| `tried` | approaches rejected, each with its reason | 12 kept, oldest dropped; 160 + 200 bytes each |
| `artifacts` | labelled pointers: a path, a PR number, a commit, a mail id | 16 kept; 60 + 200 bytes each |

- **The next step has one home: the thread note.** A coordinator's or the Overlord's next step is their existing
  `thread` note, and the card shows it as today. For a run worker, the notes door widens by one rule: a run's dispatched
  worker or reviewer may write a `thread` note keyed to that run.
  - The new arm in `noteKeys.ts`, beside `claimedByCaller`, reads the session's runs through the binding's own reader
    with the caller's incarnation, `bindingsOf(caller).worker({ incarnation })` (`server/src/coord/bindingReads.ts`).
    It never compares a bare session id, so a reused session id owns nothing.
  - So the state has no `next` field. A second field would be a second home for one fact, and the card would have to
    choose between them.
- **Storage.** `work_state_entries` is an append-only table in `coord.db`, keyed by session id and run id (empty when
  the session has no run).
  - Each entry holds only the fields its call set, as Kiro Crew's ledger does, so setting `phase` never clears `goal`.
  - The state is the fold of the entries (`workStateOf`, L1).
  - A phase moves only with its reason in the same entry, so no reader ever sees a phase change without its reason.
  - The key includes the run because dispatch `/clear`s a worker between waves. A new wave is a new run and starts empty.
- **One writer.** `POST /api/sessions/:id/work-state` is a box-token door, attributed like the hook report door: the
  path's session is the sender, then `fromUuid` is checked against the registry. Text fields are masked at write with
  the egress masker.
  - The client gains `work-state set` and `work-state show`.
  - Its one read, `GET /api/sessions/:id/work-state`, answers only the path's own session on the token arm, and the
    console with its session. The plan gives it its census class.
  - The server writes no field. When it renders the state, it shows the run's own facts (programme, wave, plan path)
    beside it, read from the run row.
- **Put back, by role:**
  - **Long-lived roles.** The state is one more input to the continuity card (`server/src/continuity/cardFacts.ts`),
    inside the card's untrusted block. It returns after a renewal, and after a compaction wherever the card returns.
  - **Every other role, children included.** A new hook slot, after the anchor slot in `_hook_emit_context`, runs on
    SessionStart with source `compact`, `resume` or `clear`.
    - Its eligibility is its own, `_hook_work_state_eligible`: main thread, and no card kill switch. It does not use
      `_hook_roster_eligible`, which refuses children (section 1.1).
    - It fetches the rendered state and the session's thread note through the client, and prints them fenced, cut at
      2 KiB.
    - A worker gets it too, which today gets no per-session context at all.
  - A state whose phase is `done`, or whose run is closed, is not printed (Kiro Crew does the same for a terminal
    record).
- **Keeping it is the session's job.** The worker and coordinator skills each gain one clause:
  - set the goal at the start of a wave;
  - set the phase with a reason when it changes;
  - keep the run's thread note current;
  - add each abandoned approach with its reason.

  Both skills' clauses are pinned verbatim, so their tests change with them. The turn-end report shows the phase and
  the next step, so a coordinator can see a state that is not being kept.

**What it needs from Claude Code:** the SessionStart hook with its `source` field, and printed context. Both are already
used.

### 3.3 Shadow, arming and refusals

- **Shadow first.** Row `work-state`.
  - In shadow the door accepts writes, and the hook slot logs the size of what it would print, then prints nothing.
  - Live, it prints.
  - Writing is safe in shadow because the state changes nothing.
- **The door refuses:**
  - a phase change without a reason (`phase-needs-reason`);
  - a phase word outside the list (`bad-phase`);
  - a field over its limit (`too-large`);
  - a session writing another session's state (`not-owner`);
  - a write to a closed run's state (`run-closed`).
- **Known limit.** A worker's subagents run in the worker's pane, so they carry its identity and could write its state.
  Kiro Crew blocks this with a strict session identity that a subagent cannot claim. Overlord's identity is
  attribution, not authentication, so this design does not close that gap (Where things stand, Later).

### 3.4 Cost

- One HTTP read in the hook at SessionStart for compact, resume and clear, never at every turn.
- Up to 2 KiB of context per compaction.
- Small rows: a busy session writes a few dozen entries a wave.

### 3.5 Red cases

| Case | Expected |
|---|---|
| Phase change with no reason | Refused, `phase-needs-reason` |
| A call sets only `phase` and `reason` | `goal`, `tried` and `artifacts` are unchanged |
| The 13th rejected approach | The oldest is dropped |
| A worker writes a thread note keyed to its own run | Accepted |
| A worker writes a thread note keyed to another run | Refused, as today |
| A reused session id, under a new incarnation, writes a note keyed to the old run | Refused: the binding read is by incarnation |
| Server unreachable at SessionStart | The slot prints nothing; the session starts normally |
| A `.child` row compacts with the row live | The slot prints its state |
| A worker's second wave | Starts with an empty state (new run) |
| A token-shaped string in `tried` | Masked at write |
| Row is `shadow` | Nothing printed; the size is logged |

## 4. A closed list of what is and is not an ask

This section designs the check a coordinator makes before an ask or an item reaches you, and what the server holds it to.

### 4.1 The problem today

- A closed list of decisions only you make already exists as a typed vocabulary: `OVERLORD_CLASSES`, O1 to O6
  (`shared/overlord.ts`).
  - O1 to O4 are your rulings of 2026-11-09 (D-8126): irreversible or outward-facing; spend beyond plan; goals, scope or
    definition of done; credentials and access.
  - O5 (a fact only you hold) and O6 (overriding a person) were the author's calls, approved with the coordinator
    autonomy spec (`ccd/coordinator-skill/references/decision-procedure.md`, its opening paragraph).
  - Coordinator clause 21 says to decide everything else.
- **Nothing applies that list to what reaches you.**
  - An ask row has no class column, and releasing an ask to you carries no reason (`shared/api.ts`,
    `QuestionReleaseBody` is `{kind, fromId, fromUuid}`).
  - An item row has no class either.
  - Coordinator clause 24 tells coordinators to raise items "with `operatorClass`", but the item door does not read it
    (`server/src/coord/ledgersRoutes.ts#parseRaise`). Every server check on an item is about its shape.
- There is no written list of what is **not** an ask. The nearest are the review-round cutoff and "never ask for
  consent to a plan already inside the goals", in prose.
- Two of Kiro Crew's ask cases have no counterpart: (d) a costly preference the agent cannot infer, and (e) a choice the
  person said they will make.

### 4.2 The list

The list lives in one file. The O classes stay in `shared/overlord.ts`, and the not-an-ask cases join them there as a
second map. The skill text and the decision procedure point at them and do not repeat them, as Kiro Crew's ask core
does (`rfc-reroute-first-ask-policy.md` §5.3). A single-definition test pins that the wording lives in that file only.

| Kiro Crew case | Overlord class | Change |
|---|---|---|
| (a) credentials, a sign-in or a permission only the person can grant | O4 | None |
| (b) spending past what was approved | O2 | None |
| (c) cannot be undone, or deletes or overwrites someone else's work | O1 | Description widened to name another's work |
| (d) a costly preference the agent cannot infer | **O7, new** | Needs your approval (section 4.4) |
| (e) a choice the person said they will make | **O8, new** | Needs your approval (section 4.4) |
| none | O3, O5, O6 | Unchanged |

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
| N8 | A choice with a clear best option: act on it and report what was done |

**Safety holds**, after `rfc-reroute-first-ask-policy.md` §6:

- Another spelling of a blocked act is the same block; a reroute is a different path to the goal, never the same effect.
- A reroute that itself needs O1 to O8 is still asked.
- Approvals and required reviews are never bypassed; the pull-request reroute opens a pull request, it does not merge
  past review.
- Loosening is never offered as a reroute, and a coordinator never takes a worker's recommendation that does.
- The O cases are still asked.

### 4.3 The design

The coordinator does the check. The server holds it to naming a class, and counts how well the class held.

```mermaid
flowchart TD
  Q["Worker ask, or coordinator item"] --> C{"Coordinator checks<br/>O1 to O8, N1 to N8"}
  C -- "an N case" --> R["Coordinator rules it,<br/>records the call"]
  C -- "an O class" --> X["Release or raise<br/>with the class"]
  X --> V{"Server: class present<br/>and its proof present?"}
  V -- "no, row live" --> F["Refused, class-required"]
  V -- "no, row shadow" --> U["Recorded unclassed,<br/>reaches you"]
  V -- "yes" --> O["Reaches you,<br/>class shown"]
  Q -- "window ends, nobody checked" --> N["Reaches you<br/>marked unchecked"]
```
*Figure 4. The coordinator's check and the server's. The server never judges whether a class is right; it requires one.
An ask nobody checks still reaches you when its window ends, marked unchecked, so no question is stranded.*

- **Items.** `parseRaise` reads `operatorClass` on `decide`, `do` and `value` items. A `secret` item is O4 by its kind.
  - O7 needs a `notInferable` field naming what the coordinator read and why it still cannot choose.
  - O8 needs a `reservedBy` reference to where you reserved the choice: a ruling in the ledger, a call record or a
    goals line, in your words.
  - A new column, `operator_items.operatorClass`, has one writer: the raise.
  - Items the server raises itself carry the class their kind's row names, so the gate applies to the server too.
- **Asks.** `asks release` gains a `class` field, O1 to O8, stored on the ask (`asks.releaseClass`, one writer: the
  release door). An N code is refused at release with the code's text, because an N case is the coordinator's to
  rule. The release door also serves child permission prompts (`QuestionReleaseBody.kind` is `ask` or `approval`). The
  class rule applies to the `ask` kind only; a permission prompt keeps its own class column and its own window.
- **When nobody checks.** An ask whose parent window ends with no release reaches you as today, marked `unchecked`.
  The window is 3 minutes (`server/src/askwindow.ts#ASK_GRACE_MS`).
- **What you see.** Waiting on you shows the class on each row, or `unchecked`. Your existing `could-answer` mark
  (`shared/answerMarks.ts`: "the Overlord could answer this") counts, by class, the rows that need not have reached you.
  A mark still grants nothing and decides nothing; it is only counted.
- **The Overlord.** When its triage hold is live, it reads the stored class instead of guessing one
  (`2026-11-09-overlord-design.md`, the triage hold and `return-over-asked`).

**What it needs from Claude Code:** nothing new. Asks still ride the structured ask the hook already captures.

### 4.4 The one decision that is yours

O1 to O4 are your rulings (D-8126). O5 and O6 were approved with the spec that carried D-8126. Adding O7 and O8 widens
what may reach you, so it is yours to approve:

- **O7, a costly preference that cannot be inferred.** It risks becoming the way back to over-asking. Its guards: every
  O7 carries `notInferable`, showing what the coordinator read; and a `could-answer` mark on an O7 counts against it in
  the shadow figures (section 9).
- **O8, a choice you reserved.** It needs `reservedBy`, a reference to your own reservation, so it cannot be claimed
  without one. Nothing in this spec reserves a choice for you on your behalf. The recurring-failure detector's lessons
  reach you as playbook proposals, not O8 items (section 6.3).

Neither changes what the Overlord may do. Each takes an empty entry in `CLASS_COVERS` (`shared/overlord.ts`), which
means no cover ever satisfies it, so neither can be acted on by anyone but you. Today's may-act decider reads classes
from act rows, and no act row names O7 or O8.

Recommended: approve both, with those guards. If you decline either, Kiro Crew's case maps onto O5 ("a fact only you
hold"), and an ask that names the declined class is refused with `bad-class`, as any class outside the list is. (The
refusal at release with a code's own text is the N codes', section 4.3.)

### 4.5 Shadow, arming and refusals

- **Shadow first.** Row `ask-class`.
  - In shadow a missing class is recorded as `unclassed`, and the item or ask reaches you as today.
  - Live, the item is refused `class-required`, and the release is refused, leaving the ask held until its window ends.
- **Refusals:**
  - `class-required`;
  - `bad-class`, for an unknown class or `unknown`;
  - `not-an-ask`, for an N code at release;
  - `needs-reservation`, for O8 without `reservedBy`;
  - `needs-reason`, for O7 without `notInferable`.

### 4.6 Cost

- Two columns, one field on each of two doors, and a label on Waiting on you.
- Two skill clauses. They are pinned, so their tests change too.
- Coordinators write one more field per raise.

### 4.7 Red cases

| Case | Expected |
|---|---|
| `decide` item with no class, row live | Refused, `class-required` |
| Same, row shadow | Raised, stored `unclassed` |
| Release with N4 | Refused, `not-an-ask`, with N4's text |
| O8 with no `reservedBy` | Refused, `needs-reservation` |
| `secret` item with no class | Accepted as O4 |
| A permission prompt released through the same door | Unaffected by the class rule |
| Ask whose window ends with no release | Reaches you, marked `unchecked` |
| The N list's wording copied into a skill file | Single-definition test fails |

## 5. A dispatch cap that lowers itself on corroborated congestion

This section designs a cap that follows the fleet's health between a floor of one and your setting.

### 5.1 The problem today

- There is one fleet-wide cap on active runs (`shared/api.ts#ACTIVE_RUN_STATES`: `dispatched`, `working`, `unknown`).
  It is either your override or a number derived from the machine's size: total memory, cgroup limit and cores
  (`server/src/coord/caps.ts#deriveCap`, `capNowOf`; D-8920). Those are static facts, and no live signal moves the cap.
- Live signals exist, but each feeds something else.
  - Memory pressure (PSI) and headroom gate only automatic wakes (`server/src/coord/wakeBudget.ts#wakeMemoryGate`) and
    the update sweep's pace.
  - Provider errors feed only the retry nudges (`server/src/coord/providerRetry.ts`).
  - Stall events feed only mail.
  - A session's last end and its cause, `oom` included, are written by `ccd` (`ccd/ccd#_end_record`, `$REG/<id>.lastend`)
    and read by the server as `FleetSession.lastEnd` (`server/src/registry.ts`). Nothing reads them as congestion.
  - The test slice's heavy-run queue is visible only to `ccrc test --status`.
- The cap governs starts. What is not charged depends on the `cap-counts-working` row:
  - While that row is live, a resume of an awake worker and a send-back to a live or sleeping worker are never refused
    at the cap (`server/src/coord/dispatchDecide.ts#resumeSkipsCap`, D-6093, D-8792).
  - While it is shadow, its seed, they are charged as before.
  - "The cap governs starts, not wakes" (D-8793) remains for you to confirm
    (`docs/superpowers/plans/2026-11-19-waiting-workers-sleep.md`).
  - Nothing is ever stopped to fit the cap.

### 5.2 The design

Your setting, or the derived cap, becomes the **ceiling**. A new **effective cap** sits between 1 and it.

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
*Figure 5. The effective cap's moves. It halves only when two or more independent signals agree, and climbs back one
step per clean window. It never passes the ceiling and never stops a running worker.*

**Signals.** One sample a minute. Each signal reads a fact the server already has, with one exception (`test-queue`).
A signal that cannot be measured never fires. One cause counts once:

| Signal | Fires when | Read from |
|---|---|---|
| `memory` | memory PSI `full avg10` at or above `PSI_WARN_FULL_PCT` (10), or the session slice's headroom below the wake gate's minimum: one condition, counted once | the pressure lane (`server/src/pressure.ts`), as `wakeMemoryGate` reads it |
| `oom-end` | a session's last end has cause `oom`, within the last 15 min | `FleetSession.lastEnd`, the server's existing reader of `$REG/<id>.lastend`; no new writer or reader |
| `stall-burst` | two or more `frozen` or `dead` stall observations in the last 15 min, not counting a session already counted under `oom-end` | `run_events`, the stall watch's own rows |
| `provider-overload` | provider-class stop failures on two or more accounts in the last 15 min | the turn markers' `failAts`, as the retry lane reads them |
| `test-queue` | a heavy test run has waited for a slot for 10 min or more | the one new reader: an agent read of the test slots directory, a fact no server code reads today |

- **Left out on purpose:**
  - an account's own usage limit: the swap handles it, and it does not mean the box is congested;
  - the stall watch's `failed` arm: provider-class failures are counted once, under `provider-overload`;
  - load average: not measured today, and not worth a new reader.
- **One `oom-end` is enough for the signal.** So the server needs only the last end, not the out-of-memory epoch list
  `ccd` keeps for its resume prompt.

**Rules** (after `adaptive-concurrency.md`, "Decision rules"):

- **Lower** when two or more distinct signals fire in one sample, at least 15 min after the last lowering:
  `effective = max(1, min(effective - 1, ceil(effective / 2)))`. One signal alone holds. Kiro Crew also keeps a cut at
  or above its healthy in-flight work. Overlord does not need that floor, because its cap governs only new starts and
  nothing running is touched.
- **Raise one step** after 30 clean minutes (no signal at all) while a coordinator is waiting for admission (the run's
  `admissionWaitSince` is set). At most one raise per 30 minutes.
- **Idle recovery.** Raise one step after 60 minutes with no signal and no demand, so a cut does not outlive its
  evidence.
- **Ceiling moves.** If you raise the ceiling while the effective cap sits at the old one, it follows. If you lower the
  ceiling below the effective cap, the effective cap drops to it.
- **Limits.** Never above the ceiling and never below 1. Never stops a running worker. The resume and send-back rules
  above stay exactly as the `cap-counts-working` row sets them.
- **Restart.** The stored effective cap is used when it is less than 60 minutes old. Otherwise the cap starts at the
  ceiling.

**Owners and what people see:**

- **The policy** is a pure L1 module, `server/src/coord/adaptiveCap.ts`, which takes the time as an input.
- **Its state** is one row: the effective cap, with the time and signals of its last move. Its one writer is a new lane
  on the pressure lane's schedule.
- `capNowOf` gains that row as an input and stays the one place the cap is decided. `dispatch.ts#capNow` stays its one
  reader.
- **A coordinator** still gets the refusal `cap-concurrency`, with two additive fields: `source: 'adaptive'` and the
  signals that fired. The admission wake mails it when a slot frees, as today.
- **You** see the ceiling, the effective cap and the firing signals in the caps view. Each move writes one feed line.

**What it needs from Claude Code:** nothing.

### 5.3 Shadow, arming and refusals

- **Shadow first.** Row `cap-adaptive`.
  - In shadow the lane computes the effective cap and writes each would-be move to the feed and the caps view, while
    dispatch uses the ceiling.
  - Live, dispatch uses the effective cap.
- The lane refuses nothing itself. Its only refusal is the existing `cap-concurrency` at dispatch.

### 5.4 Cost

- One pure decision a minute, one row, and one feed line per move.
- One new reader: the test-slot wait, a small read through the agent.
- The real cost is fewer starts while the box is unwell. That is the point, but it can slow a programme. The shadow
  period measures how often the cap would have been lowered.

### 5.5 Red cases

| Case | Expected |
|---|---|
| Memory pressure alone | Hold |
| PSI and low headroom together, nothing else | Hold: one signal, `memory` |
| Memory pressure and an out-of-memory end together | Halve |
| An out-of-memory end whose session also reads `dead` | One signal, `oom-end`; `stall-burst` does not count it |
| A second pair 5 min later | Hold (15-min cooldown) |
| Effective cap below the running count | New starts refused; nothing is stopped |
| Ceiling lowered under the effective cap | Effective cap drops to the ceiling |
| Pressure reading unmeasured | That signal does not fire |
| Server restarts after 2 hours | Starts at the ceiling |
| Row is `shadow` | Feed line only; dispatch uses the ceiling |

## 6. Three detectors: stall by output, loops, and recurring failures

This section designs three detectors that share inputs: the turn marker, the hook's report door, and the Overlord's
practice cases lane.

```mermaid
flowchart LR
  H["Session hook"] -->|"tools and plumbing counts, loop state"| M["Turn marker"]
  H -->|"deny and loop reports"| R["continuity_hook_reports"]
  M --> A["A: produced clock<br/>stall.ts"]
  R --> B["B: loop notice<br/>stall pass"]
  M --> B
  B -->|"loop observation"| E[("run_events")]
  R -->|"practice arm: hook-deny"| E
  L["Landing checks lane"] -->|"red-check observations"| E
  W["Stall watch"] -->|"stall observations"| E
  E --> C["C: practice cases<br/>casesDue"]
  C --> D["Overlord review and<br/>propose-practice, W4b"]
  D --> T["Playbook entry,<br/>enters only when you publish it"]
```
*Figure 6. Where each detector reads. The hook writes the marker and its reports. Every occurrence becomes one run-bound
observation in `run_events`, the one table `casesDue` reads. A lesson goes through the Overlord's playbook and its
publish door.*

### 6.1 A: stall measured by what the worker produced

**Today.** The stall watch's quiet clock restarts on any run mail to the worker, not only on what the worker does
(`stall.ts#stallFacts`, `stallMarkQuiet`: `inboundLast` is in the maximum). A coordinator's nudge, a landing notice or a
brief resets it. Mail arrives as a one-line nudge, and the worker fetches the body with a client call
(`server/src/coord/envelope.ts`). So a nudge opens a turn, the turn runs one tool call to read the mail, and that turn's
`stopAt` resets the clock again, even when the reply was one word. Kiro Crew's fleet probe counts only rows the session
produced, "so a supervisor's own nudge cannot read as worker progress" (`pipeline-conductor.md`, "The bundled scripts").

**The design.**

- **The clock starts at an assignment.** That is the run's dispatch, or a `run_events` transition into `working` from
  outside the active set. A fix round or a send-back is `awaiting-review` or `merging` to `working`; those are the only
  two such edges (`shared/api.ts#RUN_TRANSITIONS`). The stall watch already reads both as a reactivation
  (`stall.ts`, `stallReactivation`), and the clock reuses that reading rather than defining assignment a second time.
  Both are durable rows the server writes, so an assignment is measured, never read from mail.
- **It restarts only on output:**
  - The worker branch's tip moved. The server already reads the tip for the done fingerprint.
  - A main turn ended with at least one **work** tool call: the marker's new `tools` count. A `start-not-in-tail` turn
    has no count: it is unmeasured, never 0, and restarts nothing.
  - **Open (section 8.1, X6):** the durable fact these two read. The marker is rewritten every turn, so a plumbing-only
    turn after a work turn would overwrite the work turn's count, and the done fingerprint stores no time for a tip
    move. The last-produced time and the tip's last-moved time each need one named writer.
  - The worker sent mail other than its reply to a stall-check, **counted from the mail table**. That reply keeps
    today's backoff, but it does not restart the clock.
- **How the hook tells plumbing from work.** At Stop, the same transcript pass as section 2 (`turn_tools` in
  `ccd/lib/transcript.jq`) sorts each of the turn's tool calls into `plumb` or `tools`. The grammar below is the
  intent. It is **open** (section 8.1, X2) for the forms it does not yet handle: a heredoc or here-string body, a
  literal `printf` or `echo` piped into the client, a single `&`, and a command substitution. The plan settles them
  before this clock is built. The grammar:
  1. **Only a Bash call can be plumbing.** Every other tool call is `tools`.
  2. **Segments.** The command is split into segments at `;`, `&&`, `||`, `|` and newlines, outside quotes.
  3. **A segment's head** is its first word after any leading `NAME=value` assignments.
  4. **A head names the client** when its basename, after any path, is one of the client's names
     (`shared/api.ts#commandNames('api')`: `ccrc-api` and `overlord-api`). It also names the client when it is a
     variable (`$API`, `"$API"`) that an earlier segment of the same command assigned a path with one of those
     basenames: that is the worker skill's form, `API="$HOME/.local/bin/ccrc-api"`. Any other variable head is not the
     client.
  5. **A plumbing segment** is a head that names the client, followed by one of these verbs:
     - the mail verbs: `mail inbox`, `mail list`, `mail fetch`, `mail ack`, `mail send`;
     - `whoami`, `timer set`, `timer list`, `peers list`, `runs list`;
     - the session's own bookkeeping: `work-state set`, `work-state show`, `note add`, `note close`, `note list`.

     A segment that only assigns a variable is plumbing too.
  6. **A call is `plumb` only when every one of its segments is plumbing.** `ccrc-api mail inbox && npm test` is `tools`.

  So reading mail never restarts the clock, and neither does keeping the work state or the thread note, which is
  bookkeeping, not output. A mail the worker sends is counted from the mail table, under the rule above, not from the
  tool call.
- **One list, in a JSON file.** The verbs and names live in `ccd/lib/plumbing.json`, which the jq reads. A server test
  pins it against `commandNames('api')` and the client's verb table, so the two cannot drift. A jq cannot read a
  TypeScript table; this follows the tree's precedent of a static copy pinned by a test.
- **Inbound mail no longer restarts the clock.** The rest of the ladder is unchanged: its rungs, levels, holds and texts.
- **Shadow first.** Row `stall-produced`: both clocks are computed, and the feed shows where the new one would have rung
  sooner.

### 6.2 B: a loop detector

**Today.**

- Nothing fingerprints an error.
- The `failed` arm counts repeated API failures by token (`server/src/coord/stopFailure.ts`), and the retry ladder
  counts failures.
- A tool that fails the same way ten times in a row reaches no lane.
- The hook's deny arms record nothing after they print.

**Kiro Crew's rule** (`taskrunner.md`, "Cycle Detection"):

- the second identical error is a warning, and the third fails the step as "Loop detected";
- a different error resets the count;
- a process crash does not count.

Identity is a fingerprint. Only volatile forms are masked, and whitespace is collapsed. Bare digit runs and bracketed
parametrize ids are identity and are never masked, because collapsing them "would report a steadily-advancing agent as
a loop".

**The design** follows that rule.

- **The fingerprint** is a pure function with one fixture file of vectors, so the hook's jq and the server's TypeScript
  agree on every case. It covers:
  - the source: a deny arm or a failed tool;
  - the tool name, and the deny arm's rule or the failure's error lines. For a failure these are Kiro Crew's first
    lines; for a test run they are its `FAILED` and `ERROR` summary lines with each failure's location line, as
    `taskrunner.md` adds them.

  The text is cut to 120 characters and hashed to the first 16 hex characters of its SHA-256 (`ops-mission-control.md`
  §1 uses 16). A command line is never part of it.
- **Masked, and listed:**
  - timestamps and dates;
  - durations (`12ms`, `3.4s`);
  - hex: a run with a `0x` prefix, or a run of 7 or more hex characters that **contains at least one letter `a` to
    `f`**. A run of digits alone is never hex here;
  - `pid N` and `port N`;
  - paths under the session's temp root.
- **Kept:** bare digit runs of any length, bracketed parametrize ids, and every other path. So `assert 3 == 0` and
  `assert 1 == 0` are two errors, `test_x[1]` and `test_x[2]` are two cases, and two errors differing only in an
  8-digit number are two errors.
- **Borrowed, and recorded.** Two parts come from Kiro Crew's recurrence signature (`memory-skills-hooks.md`,
  "Recurring tool failures"), not from its cycle detection: the temp-root path mask and the 120-character cut. They
  bound the hook's work and keep a session's own scratch names out of the identity. The task note records them as
  `loop-mask-borrowed-from-recurrence`.
- **Not counted:** a process crash, a provider stop failure (the retry ladder's), and a session restart.
- **The state** lives in the turn marker, whose one writer is the hook: `loop: {fp, n, firstAt, lastAt, source}`. It
  counts only consecutive repeats, and it carries across turns. A different fingerprint, or the same tool succeeding,
  resets it.
- **The second repeat** adds one line to what the session reads next: "Second identical failure in a row; a third is a
  loop."
- **The third repeat** adds the line "Third identical failure in a row. Change approach, or ask; repeating will not
  help." The hook also sends a `loop` report. The stall pass then mails the run's coordinator once per run and
  fingerprint, deduped by the `run_events` observation `loop:<fp>`, the pattern section 2 uses. Nothing is typed into
  the pane.
- **Where the line goes.** For a deny, the line goes into the deny reason. For a failed tool it goes into the tool
  result's added context, which needs the harness, below.
- **Shadow first.** Row `loop-notice`. The hook counts and reports but adds no line. The stall pass writes the shadow
  observation `loop-shadow:<fp>` once per run and fingerprint, with one feed line, and no mail goes out.

**What it needs from Claude Code:** the result of a failed tool in a hook.

- The deny arms are the hook's own.
- A failed tool call reaches a hook only if the installed build fires a post-tool event for failures, and the hook
  handles none today (`shared/hook-events.ts`).

The plan measures this on the installed build first. Without that event, failed tools are counted at Stop from the
turn's transcript entries (the same pass as section 6.1). The coordinator mail still goes out, but no line reaches the
session mid-turn, and the row's text says so.

### 6.3 C: recurring failures across sessions and days

**Today.**

- **The recurrence lane exists, in shadow.** `practice_cases` is decided by
  `server/src/coord/practiceCases.ts#casesDue`, which opens a case at 3 occurrences in 14 days, or in 2 programmes.
  - Its only writer today is for stall arms.
  - Its trigger table also has `refusal` and `health` rows (`shared/practice-triggers.ts`). The `refusal` kind has
    rows and no writer until the Overlord's W4b, by plan. The `health` kind's occurrences are `programme_health` rows
    from W2, which the case lane does not read yet.
- **What `casesDue` reads today** (`server/src/coord/practiceCases.ts`):
  - only `run_events` rows, each with a run id (`CaseObservationRow`);
  - only stall details (`parseStallDetail`);
  - episodes keyed by run, arm and key;
  - an episode whose run has no programme is dropped.

  `practice_cases.evidence` is a JSON array of `run_events` ids. The Overlord design counts run-bound occurrences only
  (§10.5).
- **The rest of the path is specified, not built.** The Overlord spec has a case turned into a blameless review. The
  review proposes a playbook entry (`propose-practice`), and the entry goes live through the playbook's own ladder
  (§9.7, §10.5). Measured on `main` at `fae0add697`: no `practice_entries` table, no practice door, no publish door and
  no dismiss exist.
- **Hook denies are not durable.**
- **A red check is durable only as a word plus a 12-hex fingerprint of the check set** (`shared/landing.ts`,
  `checksRowDetail`). The failing names travel only in the mail body, so a single check cannot be queried.

**The design.** It extends the practice cases lane and the playbook. It builds no second lane and no drafter of its own,
and it stays inside what `casesDue` reads: **every occurrence is a run-bound `run_events` observation row.** `run_events`
is never pruned (no code deletes from it), so a case's window is always covered. The evidence column keeps holding
`run_events` ids.

- **Recorders.** Each writes one observation per episode, and each has one writer:

  | Occurrence | Observation detail | Its one writer |
  |---|---|---|
  | A loop (B), live or shadow | `loop:<fp>` or `loop-shadow:<fp>` | the stall pass: B's own once-per-run key |
  | A hook deny on a run | `practice:hook-deny:<arm>` | a new practice arm of the stall pass |
  | A red required check | `practice:red-check:<name>` | the landing checks lane |
  | A stall rung | today's stall details | the stall watch, unchanged |

  - **Loops.** A loop's observation is B's once-per-run key, so it is also the occurrence.
  - **Hook denies.** The deny arms send a new report kind, `deny`, carrying the arm's id, the tool and the rule id,
    never the command. It is named `deny`, not `refusal`, so it does not clash with the existing trigger kind. The
    report is stored in `continuity_hook_reports`, kept 7 days as today. The practice arm reads the deny reports of
    children since its last pass, finds each one's run through the binding with the session's incarnation, and writes
    the observation if that run has none for that arm.
  - **Red checks.** On a red verdict, the landing checks lane writes one observation per failing required check, keyed
    by the check's name with its shard index removed. It already holds those names when it composes the red mail.
- **The change to `casesDue`, as far as it is settled.** It is **open** (section 8.1, X1): as first written it cannot be
  built. The intent:
  1. A detail-parser table, keyed by the detail's prefix, replaces `parseStallDetail`. Its rows are today's stall
     parser and parsers for `loop`, `loop-shadow`, `practice:hook-deny` and `practice:red-check`. Each row answers
     `{kind, key}` or nothing. `parseStallDetail` has two callers, `casesDue` and `caseRunIds` (which feeds
     `programOf`), and both must go through the table, or a run holding only new-kind rows is dropped.
  2. Episodes are keyed `run | kind | key`. A stall row's kind is `stall-arm:<arm>`, so stall episodes split exactly as
     today's `run | arm | key` does.
  3. The signature map is built from the trigger rows of every kind the parser table names, not of `stall-arm` alone.
  4. Unchanged: the run id, the programme requirement, the window, the count and programmes causes, and the evidence
     column.
- **Triggers.** The trigger table gains three kinds:
  - `hook-deny`: its key is an arm id from one L0 list of the hook's deny arms, pinned against the hook by a test;
  - `red-check`: its key is a check name matching `[a-z0-9 ()/._-]{1,60}`;
  - `loop`: its key is a 16-hex fingerprint.

  `hook-deny` has a closed key list and fits the closed trigger table. `red-check` and `loop` have open keys, which the
  table (`TRIGGER_TABLE`, `parseSignature`) cannot hold as rows today: how they enter it is the open point. The
  `refusal` and `health` rows stay as they are.
- **What counts as recurring.** Today's rule, unchanged. Episodes are keyed by run, so each run gives at most one
  occurrence per signature, and today's count of 3 already means 3 runs.
- **Off-run occurrences wait.** A deny in a top-level session, or anything else with no run, records no occurrence in
  this design, as the Overlord design counts run-bound occurrences only. The deny report is still stored. An off-run
  key and a wider evidence column are later work, recorded as `off-run-occurrences-wait`.
- **The lesson, and your yes.**
  - The draft is the Overlord's blameless review of the case (§10.5): a cause from a fixed list, the evidence ids, and
    one remedy. A playbook entry is proposed through `propose-practice`. Its text is the Overlord's, rendered as
    untrusted data.
  - **It is not an ask, so it takes no O class.** An entry "carries no authority: it never names an O-class act" (§9.7).
    It is not a Waiting on you item, so O8 and the items' `program` column do not arise.
  - **Your yes is the operator's publish door** of the practice lane (`2026-11-09-overlord-design.md`, Table 11.1e: "The
    operator's publish door for an `operator` practice entry", W4b). That door was written for your own entries. This
    design also routes through it the entries these three trigger kinds seed: such an entry leaves `proposed` only when
    you publish it, with your own edit if you like, in either direction. **Your tap publishes the proposed practice
    into the playbook, and nothing else:** it takes no act, raises no item and changes no other entry. This is recorded
    as `lesson-yes-is-the-publish-door`.
  - **Your no is the proposal lapsing.** An entry you do not publish retires on its expiry, as the Overlord design
    retires a proposed entry. Main has no dismiss to reuse, and no door is added.
  - **The notice.** At most one feed line a week (`GET /api/feed`) says how many such entries wait to be published,
    after Kiro Crew's weekly note. There is no push and no item.
- **Until W4b.** Cases are recorded in shadow (the lane's `CASE_MODE`) and shown on the Shadow lanes card. Nothing is
  drafted or published, and both doors wait for W4b (Where things stand, Later).

**What it needs from Claude Code:** nothing beyond what A and B need.

### 6.4 Cost

- **A:** two marker counts, computed in the transcript pass that section 2 already makes, and one branch-tip read per
  worker per stall pass. That read is already made for done fingerprints, and the plan measures whether it is cached.
- **B:** one normalisation and one comparison in the hook, on a deny or a failure only, never on success. One report at
  the third repeat. It is held to the hook cost suite's budget.
- **C:**
  - one report row per deny, kept 7 days as today;
  - one observation per episode (run, kind and key);
  - one case at most per signature per window;
  - one feed line a week at most.

### 6.5 Red cases

| Case | Expected |
|---|---|
| A: a nudge; the worker runs the nudge's own text, `~/.local/bin/ccrc-api mail list --to <id>`, then `mail fetch` and `mail ack`, and ends the turn with text only | Clock not restarted: every segment is plumbing |
| A: the same, through the skill's `API="$HOME/.local/bin/ccrc-api"` then `"$API" mail inbox` | Clock not restarted |
| A: a nudge; the worker reads the mail and replies by mail | Clock restarts: the worker's mail is counted from the mail table |
| A: `ccrc-api mail inbox && npm test` | Clock restarts: one segment is work |
| A: a turn that only sets its phase (`work-state set`) and its thread note | Clock not restarted: bookkeeping is plumbing |
| A: the nudge's ack with its full text, `--json -` and the JSON body on stdin, by heredoc or by a piped `printf` | Clock not restarted (open point X2 settles the grammar for it) |
| A: a work turn, then a turn that only reads a nudge | No ring: the work turn's time survives (open point X6) |
| A: a turn whose start is not in the tail | Clock not restarted: its tool count is unmeasured |
| A: the worker sends `re stall-check: working` | Backoff as today; clock not restarted |
| A: a fix round sends the run back to `working` | Clock restarts: a `run_events` transition |
| A: the branch tip moves | Clock restarts |
| B: the same deny twice | Second-repeat line only |
| B: the same deny three times in a row | Third-repeat line; one coordinator mail per run and fingerprint |
| B: errors differing only in a timestamp or a pid | Same fingerprint |
| B: `assert 3 == 0` then `assert 1 == 0` then `assert 3 == 0` | No loop: digits are identity |
| B: two errors differing only in `12345678` against `87654321` | Two fingerprints: a digit run is not hex |
| B: two errors differing only in `deadbeef1` against `cafebabe2` | One fingerprint: hex runs with a letter are masked |
| B: the same error twice, then a different one, then the first again | No loop: the count reset |
| C: 5 denies of one arm on one run in one hour | One episode, one observation; no case |
| C: the same arm denied on 3 runs over 2 days | Case opens (count) |
| C: an episode whose observation is 10 days old | Still counted: `run_events` is not pruned |
| C: a deny in a top-level session with no run | No occurrence; the report is stored, recorded as waiting |
| C: an episode whose run has no programme | Dropped, as today |
| C: a stall row parsed by the new parser table | The same episode key and signature as today |
| C: a detail no parser row names | Not counted, as today |
| C: a review would quote a command | Never: deny reports and observations carry no command |

## 7. Decisions

Each decision below is the designer's call unless it says it is yours. Yours are listed again in Where things stand.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| C1 | Who decides a turn report is worth sending | Hook decides; server decides | Server, in L1, at the report door: the hook only reports | Changed |
| C2 | Once per turn end | Outstanding-mail dedupe; an observation per turn | An observation keyed on run and `stopAt`, live or shadow; a newer turn supersedes a queued one | Changed |
| C3 | Where the reply text lives | The hook reports table; a table of its own; the mail | The mail only, masked and fenced at its write: one copy, kept for good as mail is | Changed |
| C4 | Phase words | Free text, as Kiro Crew; a closed list | Closed list: the server and the turn report read it | Proposed |
| C5 | The next step | A field in the state; the existing thread note | The thread note, widened to a run's worker: one home for one fact | Changed |
| C6 | Where the ask list lives | Skill prose; a new list; extend O classes | Extend `OVERLORD_CLASSES`, with the N list beside it | Proposed |
| C7 | Add O7 and O8 | Add both; add one; map onto O5 | Add both, with their guards; yours to decide | Awaiting |
| C8 | Server's role in the ask check | Judge the class; require it | Require it, count it against answer marks; the coordinator judges | Proposed |
| C9 | Memory as a cap signal | Never, as Kiro Crew's execution cap; counted once | Counted once: Overlord's dispatch has no per-start memory floor | Changed |
| C10 | Provider errors as a cap signal | Never, as Kiro Crew; always; across accounts | Only across two or more accounts: one account's trouble is the swap's | Proposed |
| C11 | Cap's lowering step | Minus one; three quarters; halve | Halve, bounded by minus one and a floor of one; no in-flight floor | Proposed |
| C12 | All hook edits in one PR | One per addition; one groundwork PR | One groundwork PR: five additions touching one file would conflict | Proposed |
| C13 | Loop fingerprint | Collapse numbers; keep digits | Kiro Crew's cycle detection: digits are identity, only listed volatile forms masked | Changed |
| C14 | Lesson approval | An O8 item; a new tick door; the publish door | The practice lane's operator publish door (W4b); a no is the proposal lapsing | Changed |
| C15 | Occurrences of the new triggers | Widen `casesDue` to other tables; run-bound observations | Run-bound `run_events` observations; off-run occurrences wait; the `casesDue` change is open (8.1, X1) | Changed |
| C16 | What counts as plumbing | A first-word match; a grammar | A grammar: every segment's head is the client by basename, with a listed verb; its remaining forms are open (8.1, X2) | Changed |

## 8. Phasing

This section says what can build in parallel once rebrand phase 3 has placed the new command names, and in what order.

Every addition touches the session hook except the ask list and the adaptive cap. So the hook edits go in one groundwork
pull request (G), and the two hook-free pieces start beside it.

```mermaid
flowchart LR
  P3["Rebrand phase 3 lands"] --> G["G: hook groundwork<br/>marker counts and loop state,<br/>report kinds, two new arms"]
  P3 --> Q["4: ask list"]
  P3 --> K["5: adaptive cap"]
  G --> T["1: turn-end report"]
  G --> W["2: work state"]
  G --> A["6.1 A: produced clock"]
  T --> B["6.2 B: loop notice"]
  B --> C["6.3 C: recurring failures"]
  G --> C
  OV["Overlord W4b, playbook"] -.-> C
```
*Figure 7. Build order. Wave 1 runs G, the ask list and the adaptive cap side by side. Wave 2 runs the turn-end report,
the work state and the produced clock. Wave 3 runs the loop notice, then the recurring-failure recorders, which take
loop reports from it. The lesson step waits for the Overlord's playbook.*

| Wave | Pull requests, in parallel | Depends on |
|---|---|---|
| 1 | G (hook groundwork); section 4 (server and skills); section 5 (server and agent) | Rebrand phase 3 |
| 2 | Section 2 (turn-end report); section 3 (work state, notes door, card); section 6.1 (produced clock) | G |
| 3 | Section 6.2 (loop notice; reuses section 2's observation pattern), then section 6.3 (recorders, `casesDue`, triggers) | G, section 2; 6.3 takes 6.2's loop observations; its lesson step needs W4b |

**What G changes and what it does not.**

- **G's first change narrows the readers' lane** before G stores any new kind. `hookReportStore.ts#readerEventsSince`
  selects `kind NOT IN ('witness', 'model-switch')` today, and answers unmeasured for any kind it cannot narrow. That
  answer feeds the soft-renewal readings (`readersRunning`), where an unmeasured reading makes a soft renewal wait.
  - G changes the select to an allow list: `reader-start`, `reader-stop` and `readers-clear`.
  - A red case pins that a stored row of an unknown kind never reaches `readersRunning`.
  - Only then does the door accept the new `deny` and `loop` kinds. `turn-end` is never stored there (section 2).
- **With that order, G changes no behaviour.** No session sees anything new, no reading moves and no mail is sent.
  - The hook writes the new marker counts and loop state, and sends the `deny` and `loop` report kinds, which the door
    stores.
  - The hook also sends `turn-end`. In G the door accepts that kind and answers it with no act: no row, no verdict and
    no observation. The verdict and its observations arrive with section 2, in wave 2.
  - The two new arms (`_hook_turn_end_report`, `_hook_work_state_eligible`) run, but they only report or ask.
  - Until each server row answers live, the work-state slot prints nothing and the loop arm adds no line.
- Every later pull request brings its own Shadow lanes row, seeded `shadow`.

### 8.1 Open points the plan settles first

Four points of this design are not settled. The build plan settles each one, red-first, before any code of the addition
it belongs to. Each has the reviewer's evidence (review 4620) in one sentence.

| # | Open point | Addition | The evidence |
|---|---|---|---|
| X1 | The change to `casesDue` | 6.3 C | As written it cannot be built: `red-check` and `loop` have open keys the closed trigger table cannot hold as rows, and `caseRunIds` also calls `parseStallDetail`, so a run with only new-kind rows is dropped from `programOf`. |
| X2 | The plumbing grammar's remaining forms | 6.1 A | The nudge's ack takes its JSON on stdin, by heredoc or by a piped `printf`, which the segment rules count as work, while a single `&` and a `$(...)` or backtick substitution can hide work as plumbing. |
| X5 | The worker arm's turn boundary and its key | 2 | `transcript.jq` starts a turn after the last reported reply key, or else after the newest real prompt, and the worker arm has no key, so a turn a task notification opened would re-report the previous turn's text and tools. |
| X6 | A durable last-produced fact | 6.1 A | The turn marker is rewritten every turn and the done fingerprint stores no time for a tip move, so a work turn followed by a mail-reading turn falls back to the dispatch time and can ring a busy worker. |

Where the body states one of these points, it is marked **open** and points here.

## 9. Testing and proof

This section says how each addition is tested before it merges, and what is measured in shadow before it is armed.

**Tests, written first.**

- Each decider is pure, so each guard gets a test that goes red when the guard is removed. They are run through the
  mutation runner, not hand-made mutants.
- Each test lists its red cases from the tables above.
- Hook changes run in fixture homes through `makeCcdHarness`, never against the live home, on a `.child` row and on a
  row without one. The hook cost suite measures the Stop, PreToolUse and SessionStart arms before and after.
- The loop fingerprint's vectors are one fixture file, read by the jq test and the TypeScript test.
- Skill clause changes update their pinned tests in the same pull request.
- Every new row gets its census entry, and every new door gets its census entry and gate row.
- A test pins that no `turn-end` text is stored anywhere but in the turn-report mail, and that `readerEventsSince` names
  its kinds, with a stored row of an unknown kind never reaching `readersRunning`.
- The plumbing grammar's cases (section 6.5, A) and the loop fingerprint's vectors run against the jq and the
  TypeScript from the same fixture files.

**Measured in shadow before arming.** Each row's card shows its numbers, and you arm it on the Shadow lanes card.

| Addition | Measured | Arm when |
|---|---|---|
| Turn-end report | Would-send count a day; share followed by `wave-done` within 10 min (false alarms); hours saved against the stall ladder | False alarms under one in five |
| Work state | Sessions keeping a state; print size; tried-and-rejected approaches re-attempted after a compaction | Kept by most dispatched workers |
| Ask list | Share of items and asks unclassed or unchecked; class mix; `could-answer` marks by class | Unclassed and unchecked together under one in ten |
| Adaptive cap | Would-be lowerings a week; how many matched a real out-of-memory end or stall burst | Most lowerings matched a real incident |
| Produced clock | Runs where the new clock would ring sooner; how much sooner | No false rings in a week of runs |
| Loop notice | Loops seen a week; how many ended by themselves within two more tries | Most were real loops |
| Recurring failures | Cases a week, by trigger kind; once W4b is live, entries published against entries lapsed | Built with W4b |

## 10. Promise delta

This section states the change to the product's Promise, which the tools parse from the fence below.

```promise-delta
none - a design spec that ships no behaviour; groundwork records facts that nothing acts on, every addition acts only once its Shadow lanes row is armed, and the build pull requests carry any Promise change
```

## Words used here

- **Shadow lanes card:** the Settings card with one row per shadow lane, each `shadow` or `live` (`shared/lane-arm.ts`).
- **Turn marker:** the hook's one-line record of a session's main turn, `$REG/<id>.turn.json`.
- **Hook report door:** `POST /api/sessions/:id/report`, one of the hook's doors to the server. Its kinds are a table.
- **Child:** a dispatched worker or reviewer, whose registry row carries `$REG/<id>.child`.
- **Ceiling:** your cap setting, or the derived cap when you have not set one.
- **Effective cap:** the adaptive cap between 1 and the ceiling.
- **Plumbing call:** a Bash call every segment of which is the client, named by its basename, with a listed mail,
  read or bookkeeping verb (section 6.1).
- **Practice case:** a recurring signature the practice cases lane opened.
- **Playbook entry:** a short, scoped practice the Overlord's playbook serves (`2026-11-09-overlord-design.md` §9.7).

## Where things stand

### Agreed

- All five additions, designed now and built after rebrand phase 3 lands (the operator, 2026-12-01).
- Every addition runs on what Overlord owns, ships in shadow, and is armed from the Shadow lanes card.

### Waiting on you

- **O7 and O8** (section 4.4): add "a costly preference that cannot be inferred" and "a choice you reserved" to the
  decisions only you make. O1 to O4 are your D-8126 rulings, and O5 and O6 were approved with that spec. Recommended:
  yes, with the `notInferable` and `reservedBy` guards.

### Later

- A strict identity a subagent cannot claim, so a worker's subagents cannot write its state: when attribution becomes
  authentication.
- The lesson step of the recurring-failure detector, with its yes on the practice lane's operator publish door and its
  no as the proposal lapsing: with the Overlord's playbook (W4b), which builds both.
- Occurrences with no run (a deny in a top-level session) as case evidence: when the case lane gains an off-run key
  and a typed evidence reference.
- A pinned coordinator clause that treats a turn-report body as data: if the shadow period shows coordinators acting
  on instructions inside one.
- Provider errors scoped to one account, as a signal for the swap rather than the cap: if the swap asks for it.
- A turn-end report for the Overlord's own children: when the Overlord dispatches workers.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the figures are unchecked on the rendered page.*
