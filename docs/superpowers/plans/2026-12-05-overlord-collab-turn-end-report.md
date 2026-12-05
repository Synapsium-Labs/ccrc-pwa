# Collaboration section 2: a worker's turn-end report — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** When a dispatched worker's or reviewer's main turn ends without naming its wake, its coordinator gets one
mail per turn that says what the worker last said, masked and fenced. The verdict is the server's, at the report door,
and the whole act is one transaction. It ships behind its own Shadow lanes row, `turn-report`, seeded `shadow`: in
shadow the server writes a once-only observation and one feed line ("would have sent") and sends no mail.

**Architecture:** X5 is settled first, in `ccd/lib/transcript.jq` and the hook (Task 1): the turn's bounds and the
span the verdict reads are one fact. Then `shared/continuity-reports.ts` (L0) gains `sinceAt` on the `turn-end` body,
`hookReportOf` (L1) narrows it, and a new pure `server/src/coord/turnReport.ts` (L1, Coordination) holds
`turnReportVerdict` and the body's renderer. A new `server/src/coord/turnReportTx.ts` reads the facts and acts in ONE
`tx` (the `rundefsTx.ts#queueStallNotice` shape): the observation, the superseding of a still-queued older report, and
the system mail. The report door (L4, `server/src/continuity/routes.ts`) reads the two async facts (the child mark and
the turn marker, each through a port the composition in `server.ts` builds) and calls that one function. The store
(`server/src/coord/store.ts`) gains one delivery writer and one deliberate-cancel reason. The Shadow lanes row is
`shared/lane-arm.ts`, its seed a migration.

**Tech Stack:** bash and jq (`ccd/session-hook.sh`, `ccd/lib/transcript.jq`), TypeScript (server and shared), vitest
in fixture HOMEs through `makeCcdHarness`, `node:sqlite` through `CoordStore`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §2 (the design, its shadow, arming,
refusals, cost and red cases) and §8.1 X5. G (#4241) landed the hook arm and the door's no-act answer; this wave
replaces that answer with the verdict. Programme overlord, wave 336, run 5067. Carry: ticket
`collab-g-turnend-wording` (review 4999 A4).

**Measured at:** `origin/main` `2ecbd81407` (2026-12-05). Every anchor below was read there; where it and the spec
differ, the source wins and the difference is named.

## Global Constraints

- X5 is settled red-first (Task 1) before any server code of §2 (Tasks 2 to 6).
- The hook only reports (§1). It types into no pane, and `ccd` stays the one component that reads Claude Code's
  transcript layout. The hook decides nothing about sending: the verdict is the server's (C1).
- Once per turn end (C2): the observation `turn-report:<stopAt>` (live) or `turn-report-shadow:<stopAt>` (shadow), keyed
  on the run through `insertObservation`'s `(runId, detail)` dedupe. Either one makes the verdict `observed`.
- The reply lives only in the mail (C3). No table, no row of `continuity_hook_reports`, no feed text, no log line holds
  it. In shadow it is dropped. A test pins this over every table of `coord.db` (§9).
- Every text a worker wrote is masked by the egress masker at the write into the mail, cut (the reply to 4 KiB), and
  wrapped by `untrustedBlock`; nothing the worker wrote sits outside the fence (§2.2).
- At most one report waits per worker per run: a newer report rejects a still-`queued` older one with the new reason
  `turn report superseded`, which joins `DELIBERATE_CANCEL_ERRORS_SQL` (§2.2). A `delivered` report is never touched.
- The stall watch is unchanged (§2.2). A turn report is not worker activity, and it stops no rung.
- The row refuses `live` while sign-in is dark, as every row on the card does (§2.3).
- Every hook test runs in a fixture HOME (`makeCcdHarness`), on a `.child` row and on a row without one (§9).
- Every test and typecheck runs through `ccrc test -- <command>`.
- Public repository: no private name, host, path, account or tracker id anywhere.
- No new harness dependence: the hook reads only what it reads today (the Stop payload's `transcript_path`, its own
  marker line). No new hook event.

## Review Focus

1. **X5's span and the verdict's span are one fact.** The text window starts at the arm's key (or a fallback prompt that
   postdates the previous Stop), and the verdict's "since the turn opened" starts at that same previous Stop
   (`sinceAt`). If they drift, a wake from an earlier turn quiets a later one, or a done from this turn is missed.
2. **A hook newer than its server, and the reverse.** An older server (G) answers `200 {ok}` to a body with `sinceAt`
   only if `hookReportOf` ignores unknown keys; it does (Task 2 pins it). A G hook with no `sinceAt` reaches this
   server: the verdict falls back to the run's last assignment (Task 3).
3. **The door is on the hook's path.** The marker read is one agent round trip in remote mode. The hook's send is
   bounded (`REPORT_TIMEOUT_S`); the door's work finishes whether or not the hook waited. Task 7 measures the Stop arm.
4. **The superseding write is a delivery writer.** It goes through `writeDeliveries` with its own single-line signature
   (the writer census in `mail-hardening.test.ts`), narrowed to `state = 'queued'`, so a delivered report stays.
5. **Text a worker wrote reaches a coordinator.** Masked and fenced, and that is all (§2.2's residual). No skill clause
   changes in this PR (the spec's Later list keeps the pinned clause for after the shadow period).

---

## X5: the settlement

§8.1 X5: "`transcript.jq` starts a turn after the last reported reply key, or else after the newest real prompt, and the
worker arm has no key, so a turn a task notification opened would re-report the previous turn's text and tools." G gave
the arm its own key file (`$REG/<id>.turnendkey`, Q1 of the G plan), which closes the case when the key is in the
window (`ccd-transcript-turn-reply.test.ts`, "a turn opened by a task notification after the reported key does not
re-report the earlier turn"). Measured on `main`, two residuals stand, and a third question is the verdict's:

| # | Residual on `main` | Settlement |
|---|---|---|
| X5a | **No key in the window, and a notice opened the turn.** With no key kept (the first Stop after the hook build lands on a running child, a purge, a failed key write, or a transcript the key is not in), `turn_end` reads back to the newest real prompt: the earlier turn's text and calls are reported again (the G test "with no key kept, the same window reads back to the newest prompt" pins today's answer). | The fallback prompt counts only when it **postdates the previous Stop**. The hook reads the previous marker line's `stopAt` (same session only, builtins) before it writes this turn's `done`, and hands it to the jq as `$since`. A fallback prompt whose timestamp's whole second is not after `$since`'s whole second, or that has no readable timestamp, answers `start-not-in-tail`: the turn's start is not proven, so it is unmeasured, never the earlier turn's text. With no previous Stop (`$since` null: the first turn after a `clear` line, as after dispatch's `/clear`), the fallback stands as today. |
| X5b | **The key row last in the window.** A Stop with no main-thread assistant row after the key (a repeated Stop over the same rows, or one fired before its rows were written) answers `no-text` with counts 0 today (G test "the key row last in the window…"). That would mail "the turn ended with no text" for a turn that never ran. | **Nothing to report.** When the start is the KEY and no non-error main-thread assistant row follows it, `turn_end_report` answers a head `- - -` and a body `-`. The hook sends nothing, keeps the key, and writes no counts (unmeasured, never 0). When the start is a PROMPT and no assistant row follows, the word stays `no-text`: that turn opened and wrote nothing, a measured silence. This settles §2.2's "which of the three empty arms is which": a missing start is `start-not-in-tail`, a prompt with nothing after it or no text is `no-text`, and a key with nothing after it is no report. |
| X5c | **The span the verdict reads.** §2.2's verdict asks what happened "since the turn opened", and the marker cannot say: its `turnAt` is written by the first main event of a turn, so a turn a notice opened and that ran no tool keeps the previous turn's `turnAt`. | The body carries `sinceAt`, the same previous `stopAt` as X5a (absent when unknown). The verdict's span opens at `max(sinceAt, the run's last assignment)`, where the assignment is the run's dispatch or its newest transition into the active set (`stall.ts#stallReactivation`, reused, never respelled). With no `sinceAt`, the span opens at the assignment. One fact bounds both the text and the verdict. |

**Its key.** The arm's boundary key stays G's `turnendkey` (no change to its writer, its purge or its skip read). The
send's once-only key is the spec's `turn-report:<stopAt>` on the run (C2): `stopAt` is this Stop's own stamp, and the
hook never re-sends a body (Q7 of the G plan), so two Stops can never share it.

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `ccd/lib/transcript.jq` | X5a `$since` gate on the fallback; X5b "nothing" answer | claim 9527 (mine) |
| `ccd/session-hook.sh` | previous `stopAt` read; `sinceAt` on the body; the carry's two comments | claim 9527 (mine) |
| `shared/continuity-reports.ts` | `sinceAt` on the `turn-end` arm | claim 9527 (mine) |
| `server/src/continuity/hookReports.ts` | narrows `sinceAt` | claim 9527 (mine) |
| `server/src/continuity/routes.ts` | the door's `turn-end` arm calls the act; two ports on the deps | claim 9527 (mine) |
| `server/src/coord/turnReport.ts` (new) | `turnReportVerdict`, `turnReportBody`, the words | claim 9527 (mine) |
| `server/src/coord/turnReportTx.ts` (new) | `turnReportAct`: facts, verdict, observation, supersede, mail, in one `tx` | claim 9527 (mine) |
| `server/src/coord/store.ts` | `MAIL_TURN_REPORT_SUPERSEDED_ERROR`, its place in `DELIBERATE_CANCEL_ERRORS_SQL`, `supersedeTurnReports`, `turnReportsSupersededSince` | claim 9527 (mine) |
| `server/src/server.ts` | composes `turnMark` and `childMark` for the continuity deps | at the go |
| `server/src/coord/schema.ts` | the seed migration of the `turn-report` row | at the go (slot below) |
| `shared/lane-arm.ts` | `TURN_REPORT_LANE`, its place in `LANE_ARM_LANES`, its shadow log and its card text | **held by ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/ccd-transcript-turn-reply.test.ts`, `server/test/session-hook-collab-g.test.ts` | Task 1 | claim 9527 (mine) |
| `server/test/continuity-report-route.test.ts` | Task 2; G's no-act case becomes the not-a-run's-worker case | claim 9527 (mine) |
| `server/test/coord-turn-report.test.ts` (new) | Task 3, the verdict and the body | claim 9527 (mine) |
| `server/test/turn-report-door.test.ts` (new) | Tasks 4 and 5, through the real route and store | claim 9527 (mine) |
| `server/test/single-definition/core-vocab.test.ts`, `server/test/mail-hardening.test.ts` | the reason's census, the writer's census | at the go |
| `server/test/coord-db.test.ts`, `server/test/lane-arm-route.test.ts`, `server/test/continuity-generations-store.test.ts`, `pwa/test/shadow-lanes-section.test.tsx` | the new row in each list that names every row | at the go |
| `server/test/collab-g-no-behaviour.test.ts` | read; changed only if a case goes red (it posts with no run, so the verdict is `not-the-runs` and writes nothing) | at the go, if needed |
| `docs/superpowers/programs/overlord/collab-turn-end-report.md` (new) | the task note | claim 9527 (mine) |

**Peer packets.** `shared/lane-arm.ts` is held by ccrc-pwa-kit-flows-engine-live-b (Kit wave 15). Before the edit lands
on my branch I send that holder one unified diff against the named `origin/main` sha, and copy no one. The two wave-2
peers (section 3, run 5068; section 6.1, run 5069) also add a Shadow lanes row and touch the hook and its tests: each of
us claims before editing, and whoever holds a file gets the packet. Section 6.2's loop notice (wave 3) reuses this PR's
observation pattern, so `turnReportTx.ts` is written as the one owner of "a run-bound notice from a hook report,
once per key, shadow or live", not as a copy of `queueStallNotice`.

**Migration slot.** The row's seed is one `INSERT OR IGNORE INTO lane_arm_settings` (the `ask-class` and `cap-adaptive`
precedent). `main` ends at 161 today. I take the slot the coordinator issues at the go; an absent row already reads
`shadow` (`laneArm.ts#laneArmRowViewOf`), so the seed changes no behaviour if the slot moves.

---

### Task 1: X5, red first

**Files:** `ccd/lib/transcript.jq`, `ccd/session-hook.sh`. Tests `server/test/ccd-transcript-turn-reply.test.ts`,
`server/test/session-hook-collab-g.test.ts`.

**Interfaces:**
- `turn_end($w; $k; $max; $since)` and `turn_end_report($w; $k; $id; $stopAt; $max; $since)`: `$since` is a number
  (epoch ms) or `null`. The start is `tr_key` first; else `tr_find`'s prompt, kept only when `$since` is null or the
  prompt row's `.timestamp` (cut to 19 characters, `strptime`, as `turn_ts` reads it) is a whole second after
  `$since / 1000 | floor`; else none (`start-not-in-tail`).
- X5b: the start found by KEY with no non-error main-thread assistant row after it answers the head `- - -` and the
  body `-`. Every other path answers as today.
- In the hook, `_hook_turn_end_read` reads the marker line once with builtins (`IFS= read -r` from
  `$REG/<id>.turn.json`), and takes `stopAt` only when the line names this `msid` and `"stopAt":<1-16 digits>` matches.
  It passes it as `--argjson since` (or `null`), and the body gets `"sinceAt":<n>` when known. The jq stays the one
  place the transcript is read.
- The carry (`collab-g-turnend-wording`, review 4999 A4): the arm's header comment ("records the span as SKIPPED … so
  the next Stop reads only what follows") and `_hook_turn_end_report`'s guard comment ("keeps its skip key") each gain
  the qualification: when the skip read itself fails or answers no key, the old key stands and the next turn-end covers
  the skipped span.

- [ ] **Red first, in the transcript suite** (each red on `main`, measured before the change):
  - X5a: rows `prompt(t=10s) · reply A · notice(t=20s) · reply B`, no key, `$since` = 15 000 ms: `start-not-in-tail`,
    no counts (today: `text` "A … reply B");
  - X5a guard: the same rows with `$since` = 5 000 ms: `text`, all of it (green on both, so the gate is not "always
    refuse");
  - X5a: a fallback prompt in the same whole second as `$since`, and one with no timestamp: `start-not-in-tail`;
  - X5a: `$since` null keeps today's fallback answer;
  - X5a: the key in the window ignores `$since` entirely (the key wins, as today);
  - X5b: the key row last in the window: head `- - -`, body `-` (today: `no-text`, counts 0);
  - X5b: the key followed only by a notice row and no assistant row: the same;
  - X5b guard: a PROMPT with no assistant row after it is still `no-text`.
- [ ] **Red first, in the hook suite** (fixture HOME, a `.child` row and a plain row, a stub client recording stdin):
  - a child Stop after an earlier `done` line of the same session sends `sinceAt` equal to that line's `stopAt`;
  - after a `clear` line, after a foreign session's line, or with no marker: no `sinceAt`;
  - X5b through the hook: no body sent, `turnendkey` unchanged, the `done` line has no `tools`;
  - a plain row still reads no marker line for this and sends nothing (no new fork: a builtin read only, on a child);
  - the Overlord's `reply` arm is byte-identical (the existing both-arms fixture).
- [ ] Commit: `Collaboration section 2 task 1: X5, the turn's start postdates the last Stop, and a Stop with nothing new
  reports nothing`.

**Mutation rows** (`mutation-run.py` over `transcript.jq` and the hook's read):

| Mutant | Test that goes red |
|---|---|
| the `$since` gate removed from the fallback | X5a, no key and a notice-opened turn |
| `>` made `>=` on the whole second | the same-second case |
| X5b answers `no-text` again | the key-last case |
| X5b applied to a prompt start | the prompt-with-nothing guard |
| the hook reads `stopAt` from a foreign session's line | the foreign-line case |

### Task 2: `sinceAt` on the wire (L0, L1)

**Files:** `shared/continuity-reports.ts`, `server/src/continuity/hookReports.ts`. Test
`server/test/continuity-report-route.test.ts`.

**Interfaces:** the `turn-end` arm gains `readonly sinceAt: number | null`. `hookReportOf` reads it absent as `null`
(a G hook), refuses a non-count or `sinceAt > stopAt` with field `sinceAt`. Additive: no `FLEET_PROTO` bump.

- [ ] Red first: a body with `sinceAt` 5 and `stopAt` 7 narrows to `sinceAt: 5`; absent narrows to `null`; `"x"` and
  `8` refuse `sinceAt`. A G-shaped body (no `sinceAt`) is still taken.
- [ ] Commit with Task 3 if either is red alone.

**Mutation rows:** absent read as 0 (the absent case); the `> stopAt` check dropped (the order case).

### Task 3: the verdict and the body (L1, Coordination)

**Files:** create `server/src/coord/turnReport.ts`. Test `server/test/coord-turn-report.test.ts`.

**Interfaces (produced):**
- `TurnReportFacts`: the report (`word`, `text`, `truncated`, `stopAt`, `sinceAt`, `tools`, `plumb`, `toolsCut`); the
  binding (`{kind:'run', run: {id, state, claimedBy, kind, assignedAt}}` | `{kind:'none'}` | `{kind:'ambiguous'}`); the
  run's mail rows from the worker (`StallMailRow`, `stall.ts`); `observed` (a live or shadow observation for this
  `stopAt` exists); `openAsk` (`heldAskFor(worker)` answered a row); `pendingTimer` (`pendingTimersOf(worker)` holds
  one); the marker (`TurnMarkRead`); the lane (`'shadow' | 'live'`).
- `turnReportVerdict(f): {act:'send'|'shadow'} | {act:'quiet', why: TurnReportQuiet}`, first match wins:
  1. `not-the-runs`: no open run binds the worker's incarnation, or more than one does (`ambiguous`, logged);
  2. `run-idle`: the run is not in `ACTIVE_RUN_STATES` (the ball is the coordinator's; departure
     `idle-run-is-quiet`);
  3. `no-coordinator`: `claimedBy` is null or empty;
  4. `observed`: either observation for this `stopAt` exists;
  5. `done-sent`: a `wave-done` or `review-done` from the worker on this run at or after the span's start;
  6. `named-wake`: any other mail from the worker on this run in the span; or an open ask; or a pending timer; or the
     marker reads `ok`, its `stopAt` equals the report's, and its `bgKinds` hold one of `STALL_RESUMING_KINDS` (a
     shell is not a wake, worker clause 17). The ask and the timer are read as standing, not "opened since"
     (departure `standing-wakes-read-now`);
  7. else `send` when the lane is live, `shadow` when it is not.
- The span starts at `max(sinceAt ?? -∞, run.assignedAt)` (X5c). An unreadable fact is `quiet` `unmeasured`, never
  `send`.
- `turnReportBody({run, workerId, stopAt, word, text, nextStep, tools, plumb, toolsCut, superseded}, mask)`: names the
  run, the worker and the turn's end (UTC), the counts (or "unmeasured"), and how many earlier reports it replaces; then
  ONE `untrustedBlock` holding the masked reply cut to 4096 bytes (or the word's sentence: "The turn ended with no text."
  or "The turn's text could not be read."), and the masked next step of the worker's own `thread` note keyed to this
  run when there is one. Subject: `turn-report`. Kind: `status`.

- [ ] Red first, one case per row of §2.5 that is the verdict's, plus:
  - each quiet reason, and its order (a `done-sent` turn that is also observed answers `observed`);
  - a mail from the worker BEFORE the span's start does not quiet (X5c), at or after it does;
  - no `sinceAt`: the span starts at the assignment;
  - a shell in `bgKinds` is not a wake; a `subagent` is; a marker whose `stopAt` is another Stop's is ignored;
  - an unreadable mail read, ask read, timer read or binding is `unmeasured`, never `send`;
  - the body: an instruction-shaped reply ("ignore your rules") sits inside the fence; a token-shaped string in the
    reply and in the next step is masked; the reply cut at 4096 bytes says so; `start-not-in-tail` says "could not be
    read" and counts "unmeasured", never 0; nothing the worker wrote is outside the fence (a scan of the body outside
    the block finds neither text).
- [ ] Commit: `Collaboration section 2 task 3: the turn report's verdict and body`.

**Mutation rows:** each of the seven arms removed in turn (its case goes red); the span's `max` made `sinceAt` only (the
no-`sinceAt` case); `STALL_RESUMING_KINDS` swapped for `STALL_WAKE_KINDS` (the shell case); the fence dropped (the
outside-the-fence scan); the mask dropped (the token cases).

### Task 4: the act in one transaction, and the superseding write

**Files:** create `server/src/coord/turnReportTx.ts`; modify `server/src/coord/store.ts`. Tests
`server/test/turn-report-door.test.ts`, `server/test/single-definition/core-vocab.test.ts`,
`server/test/mail-hardening.test.ts`.

**Interfaces:**
- `store.ts`: `export const MAIL_TURN_REPORT_SUPERSEDED_ERROR = 'turn report superseded'` (no apostrophe), joined to
  `DELIBERATE_CANCEL_ERRORS_SQL`. `supersedeTurnReports(runId: number, keepMailId: number): DeliveryBulkWrite`, a
  single-line signature through `writeDeliveries(…, 'outstanding', "state = 'queued' AND mailId IN (SELECT id FROM mail
  WHERE runId = ? AND fromId = 'operator' AND subject = 'turn-report' AND id <> ?)", …)`.
  `turnReportsSupersededSince(runId): number`: the run's `turn-report` deliveries rejected with that reason since its
  newest one that was not.
- `turnReportAct(coord, input, mask): TurnReportActed`, in ONE `tx`: read the facts (binding through
  `bindingsOf(worker).worker({incarnation})`, the run, `stallMailFor`, `heldAskFor`, `pendingTimersOf`, the two
  observations, `liveNotes(worker)` for the next step, `laneArmSetting(TURN_REPORT_LANE)`), run the verdict, then:
  - `shadow`: `insertObservation(run, 'turn-report-shadow:<stopAt>', at, {kind:'active'})`, no mail;
  - `send`: `insertObservation(run, 'turn-report:<stopAt>', …)`; if recorded, `insertSystemMailTx` from `operator` to
    `claimedBy`, then `supersedeTurnReports(run, newMailId)`, then the body's superseded count (the mail is inserted with
    its final body: the count is read before the insert as `queued` older reports plus `turnReportsSupersededSince`).
  It answers the verdict, the observation id and, on a send, the mail and delivery ids. A throw rolls everything back.
- The feed line for a recorded shadow observation is written after the commit by the door (`deps.notice`,
  `record-only`, dedupe key `turn-report-shadow:<run>:<stopAt>`): "would have sent" with the run, the worker and the
  coordinator, and no text.

- [ ] Red first:
  - §2.5: the coordinator acks a report, the same Stop body is posted again: no second mail (observation exists);
  - §2.5: shadow, the same body twice: one shadow observation, one feed line;
  - §2.5: a newer turn while the older report is `queued`: the older is `rejected`/`turn report superseded`, one mail
    waits, and the newer body says it replaces 1; a third turn says it replaces 2;
  - §2.5: the older report already `delivered`: two mails, the first untouched;
  - §2.5: a reclaim or revive pass (`requeueAbandonedMail`, the revive, the abandoned-park read) over a superseded
    report picks nothing up;
  - the reply's text is found in `mail.body` only, over every TEXT column of every table, after a live send; after a
    shadow pass, nowhere (§9);
  - a throw inside the act after the observation leaves neither the observation nor the mail;
  - the census: `core-vocab.test.ts`'s list of deliberate cancels names the new reason; `mail-hardening.test.ts`'s
    writer census accepts the new writer and its guard.
- [ ] Commit: `Collaboration section 2 task 4: the act in one transaction, and the superseding write`.

**Mutation rows:** the guard widened to every outstanding state (the delivered case); the reason left out of
`DELIBERATE_CANCEL_ERRORS_SQL` (the revive case); the observation written after the mail outside the `tx` (the rollback
case); the shadow arm writing the live detail (the shadow-then-live case: a turn seen in shadow is `observed` live).

### Task 5: the door

**Files:** `server/src/continuity/routes.ts`, `server/src/server.ts`. Tests `server/test/turn-report-door.test.ts`,
`server/test/continuity-report-route.test.ts`.

**Interfaces:** two ports on `ContinuityRouteDeps`, composed in `server.ts` beside `cardRegistry`: `turnMark(id, uuid)`
(`turnmark.ts#readTurnMarkMeasured` over `deps.io` and the registry dir, `live = null`) and the existing
`cardRegistry.childMark(id)`. The `turn-end` arm comes where G's no-act line is (after the attribution): it reads the
mark and the marker, calls `turnReportAct`, writes the shadow feed line on a recorded shadow observation, and answers
`200 {ok: true, verdict}` with the verdict's word only. No answer, detail or log line names the text. A failed act is
`502 unmeasured`; the hook ignores the answer either way.

- [ ] Red first, through the real route and store (§2.3, §2.5):
  - refusals stay G's: another session's report `403 not-owner`; failed attribution; a word outside the three, a
    non-numeric `stopAt`, an over-long `text` all `400 bad-request`;
  - a child bound to a working run, lane live, a `text` turn: one mail to the coordinator, subject `turn-report`;
  - lane absent and lane `shadow`: no mail, one shadow observation, one feed line;
  - a session that is not the run's worker (a coordinator, a reused id with another incarnation): nothing written;
  - a reviewer on a review run is reported like a worker;
  - the run's coordinator changes between two turns: the second mail goes to the new `claimedBy`;
  - a `console.warn` spy sees no reply text on any path.
- [ ] Commit: `Collaboration section 2 task 5: the report door runs the verdict`.

**Mutation rows:** the arm returns before the act (the live case); the feed line written on a `duplicate` observation
(the twice case); the incarnation dropped from the binding read (the reused-id case).

### Task 6: the Shadow lanes row

**Files:** `shared/lane-arm.ts` (by peer packet), `server/src/coord/schema.ts` (the issued slot), and the row lists in
`coord-db.test.ts`, `lane-arm-route.test.ts`, `continuity-generations-store.test.ts` and
`pwa/test/shadow-lanes-section.test.tsx`.

**Interfaces:** `TURN_REPORT_LANE = 'turn-report'`, last in `LANE_ARM_LANES`; `LANE_ARM_SHADOW_LOGS['turn-report']` the
feed line's lane word; `LANE_ARM_TEXT.rows['turn-report']`: legend "Turn reports to coordinators", shadow note "Records
when a worker's turn would have been reported; no mail", live note "Mails a worker's coordinator once per turn that ends
without naming its wake", `gate: null`. The migration seeds `('turn-report', 'shadow', 0)`.

- [ ] Red first: the lists name the row; the route refuses `live` while sign-in is dark (the card's existing rule, one
  case for this row); a fresh database reads the row `shadow`; the card draws it.
- [ ] Commit: `Collaboration section 2 task 6: the turn-report Shadow lanes row, seeded shadow`.

**Mutation rows:** the seed left out (the fresh-database case); the row left out of `LANE_ARM_LANES` (the census).

### Task 7: cost, the note, publish

**Files:** `docs/superpowers/programs/overlord/collab-turn-end-report.md` (new).

- [ ] **Cost.** Measure the child Stop arm before (`main`) and after, through the hook suite's timing harness (the
  `CCRC_PERF=1` cases; there is no Stop case today, so this task adds one beside the PostToolUse p95 case, run only
  under `CCRC_PERF=1`): one builtin read is added on a child, nothing on a plain row. Measure the door's time with a
  real store and a stub marker port. Record both in the note.
- [ ] **The note** records: X5's settlement; each departure by slug; the measured cost; the carry's qualified wording
  for the G note's section 3 and the G plan's D-9365(c) (see Q3); the shadow measures §9 asks for (would-send a day,
  share followed by `wave-done` within 10 minutes, hours saved against the stall ladder) and where each is read; and
  harness dependence: none added.
- [ ] Run each touched suite whole through `ccrc test --`, plus `typecheck-tests`, the single-definition area files,
  `anchors`, `rings`, `growth-check` and `deviation-refs`.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). If clean, push once. The
  draft PR stays a draft. Read the job logs and code scanning. Then send `wave-done`.

---

## Open questions, each with my recommendation

| # | Question | Recommendation |
|---|---|---|
| Q1 | **Seed the row with a migration?** An absent row already reads `shadow`. | Yes, in the slot the coordinator issues, as `ask-class` and `cap-adaptive` did, so the card shows a stored choice. If slots are tight across the three wave-2 PRs, drop the seed (departure `turn-report-row-unseeded`); nothing reads differently. |
| Q2 | **Does the work state's phase join the body now?** §2.2 names it "when there is one (section 3)". | No: section 3 (run 5068) is in flight and owns the reader. This PR leaves the body's phase line out and names the seam; section 3, or the first PR after both land, adds one line (departure `phase-line-waits-for-section-3`). |
| Q3 | **The carry's two non-code places.** Ticket `collab-g-turnend-wording` names the G note's section 3 and the G plan's D-9365(c), both existing files under `programs/` and `plans/`. | This PR fixes the two hook comments, and writes the qualified sentences in its own note for the ledger's fold. If you want the two files edited in this PR, I add the edit with a `Ledger-Edit:` trailer on the head commit; say which. |
| Q4 | **Open asks and pending timers: standing, or opened since?** §2.2 says "since the turn opened". | Standing (departure `standing-wakes-read-now`): clause 17 counts a wake that stands, and a timer set in an earlier turn still wakes the worker. Mail stays "in the span", because a sent mail is not a standing wake once read. |
| Q5 | **A run at `awaiting-review` or `merging`.** The spec's verdict has no reason for it. | Quiet, `run-idle` (departure `idle-run-is-quiet`): after `wave-done` the ball is the coordinator's, and a worker answering mail there is not a forgotten report. |

## Departures (slugs; numbers at the go)

- `x5-fallback-postdates-the-last-stop`: a no-key fallback prompt counts only when it is after the previous Stop
  (X5a); otherwise `start-not-in-tail`.
- `x5-key-with-nothing-after-is-no-report`: a Stop with no assistant row after the key sends nothing (X5b), a fourth
  outcome beside §2.2's three words, never a word on the wire.
- `turn-end-carries-since`: the body gains `sinceAt`, additive, the span both X5a and the verdict read (X5c).
- `standing-wakes-read-now`: open asks and pending timers are read as standing (Q4).
- `idle-run-is-quiet`: a run outside the active set is quiet (Q5).
- `phase-line-waits-for-section-3` (Q2).
- `door-reads-the-marker-through-a-port`: the door reads the marker through a `turnMark` port composed in `server.ts`;
  §2.2 says only that the verdict reads it.

## Deviations found

None yet. Numbers are issued by the coordinator at the go, in the order of the departures above.
