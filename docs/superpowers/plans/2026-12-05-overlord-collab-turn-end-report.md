# Collaboration section 2: a worker's turn-end report — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** When a dispatched worker's or reviewer's main turn ends without naming its wake, its coordinator gets one
mail per turn that says what the worker last said, masked and fenced. The verdict is the server's, at the report door,
and the whole act is one transaction. It ships behind its own Shadow lanes row, `turn-report`, unseeded, so it reads
`shadow` (an absent row reads `shadow`): in shadow the server writes a once-only observation and one feed line ("would
have sent") and sends no mail.

**Architecture:** X5 is settled first, in `ccd/lib/transcript.jq` and the hook (Task 1): the turn's bounds and the
span the verdict reads come from one fact, with the two exceptions X5c names. Then `shared/continuity-reports.ts` (L0)
gains `sinceAt` on the `turn-end` body and `hookReportOf` (L1) narrows it (Task 2). `shared/lane-arm.ts` gains the
`turn-report` row (Task 3). A new pure `server/src/coord/turnReport.ts` (L1, Coordination) holds `turnReportVerdict`
and the body's renderer (Task 4). A new `server/src/coord/turnReportTx.ts` reads the facts and acts in ONE `tx` (the
`rundefsTx.ts#queueStallNotice` shape): the observation, the superseding of a still-queued older report, and the system
mail (Task 5). The report door (L4, `server/src/continuity/routes.ts`) reads the two async facts (the child mark, which
only builds the worker's incarnation, and the turn marker through a new optional `turnMark` port that `server.ts`
composes) and calls that one function (Task 6). The store (`server/src/coord/store.ts`) gains one delivery writer, one
count read and one deliberate-cancel reason. No migration.

**Tech Stack:** bash and jq (`ccd/session-hook.sh`, `ccd/lib/transcript.jq`), TypeScript (server and shared), vitest
in fixture HOMEs through `makeCcdHarness`, `node:sqlite` through `CoordStore`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §2 (the design, its shadow, arming,
refusals, cost and red cases) and §8.1 X5. G (#4241) landed the hook arm and the door's no-act answer; this wave
replaces that answer with the verdict. Programme overlord, wave 336, run 5067. Carry: ticket
`collab-g-turnend-wording` (review 4999 A4).

**Measured at:** `origin/main` `2ecbd81407` (2026-12-05). Every anchor below was read there; where it and the spec
differ, the source wins and the difference is named.

**Plan review:** review 5076 at `093ce61518` (call 3604). Its surviving findings F1 to F13 are folded in below; each fold
names its finding in brackets, so the build review can check that each one landed.

## Global Constraints

- X5 is settled red-first (Task 1) before any server code of §2 (Tasks 2 to 6).
- Each task needs only what an earlier task built [F1]: the wire (Task 2) and the lane (Task 3) come before the verdict
  (Task 4); the act (Task 5) is tested against `turnReportAct` directly; every case that posts through the door or reads
  its feed line is the door's (Task 6).
- The hook only reports (§1). It types into no pane, and `ccd` stays the one component that reads Claude Code's
  transcript layout. The hook decides nothing about sending: the verdict is the server's (C1).
- Once per turn end (C2): the observation `turn-report:<stopAt>` (live) or `turn-report-shadow:<stopAt>` (shadow), keyed
  on the run through `insertObservation`'s `(runId, detail)` dedupe. Either one makes the verdict `observed`.
- The reply lives only in the mail (C3). No table, no row of `continuity_hook_reports`, no feed text, no log line holds
  it. In shadow it is dropped. A test pins this over every table of `coord.db` (§9). (Built: the mail's delivery envelope,
  `mail_deliveries.envelope`, is the same mail rendered for its delivery and holds it too; the test pins exactly those
  two columns.)
- Every text a worker wrote is masked by the egress masker at the write into the mail, cut (the reply to 4 KiB), and
  wrapped by `untrustedBlock`; nothing the worker wrote sits outside the fence (§2.2).
- At most one report waits per run: a newer report rejects a still-`queued` older one with the new reason
  `turn report superseded`, which joins `DELIBERATE_CANCEL_ERRORS_SQL` (§2.2). A `delivered` report is never touched.
  The key is the run, not the run and the worker (D-9423, F10).
- The stall watch is unchanged (§2.2). A turn report is not worker activity, and it stops no rung.
- **No arm sends on an unmeasured fact** (D-9417, F2): an unreadable binding, run, mail, ask, timer, event, observation
  or lane read, and an unreadable marker, each answer `quiet` `unmeasured`. **The marker rule, stated once:** a marker
  read that is not `ok` (absent, unmeasured, malformed, stale) is unmeasured; an `ok` marker whose `stopAt` is not this
  report's, and a `foreign` one, is a marker for another Stop and is ignored (it names no wake); only an `ok` marker for
  this Stop is read for its `bgKinds`.
- The row refuses `live` while sign-in is dark, as every row on the card does (§2.3).
- Every hook test runs in a fixture HOME (`makeCcdHarness`), on a `.child` row and on a row without one (§9).
- Every test and typecheck runs through `ccrc test -- <command>`. Each changed test file runs alone through the test
  slice; a red session-hook suite is re-run alone before it is called a break.
- The hook stays inside the growth check's 40 net lines for this PR; if it cannot, the coordinator hears first.
- Public repository: no private name, host, path, account or tracker id anywhere.
- No new harness dependence: the hook reads only what it reads today (the Stop payload's `transcript_path`, its own
  marker line). No new hook event.
- No pinned clause promises the work state's phase (D-9419).

## Review Focus

1. **X5's span and the verdict's span are one fact, with two named exceptions.** The text window starts at the arm's
   key (or a fallback prompt that postdates the previous Stop), and the verdict's "since the turn opened" starts at that
   same previous Stop (`sinceAt`). After a StopFailure, and on the carry path, the two differ (X5c); both differences
   err toward sending.
2. **A hook newer than its server, and the reverse.** An older server (G) answers `200 {ok}` to a body with `sinceAt`
   only if `hookReportOf` ignores unknown keys; it does (Task 2 pins it). A G hook with no `sinceAt` reaches this
   server: the verdict falls back to the run's last assignment (Task 4).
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
| X5a | **No key in the window, and a notice opened the turn.** With no key kept (the first Stop after the hook build lands on a running child, a purge, a failed key write, or a transcript the key is not in), `turn_end` reads back to the newest real prompt: the earlier turn's text and calls are reported again (the G test "with no key kept, the same window reads back to the newest prompt" pins today's answer). | The fallback prompt counts only when it **postdates the previous Stop** (D-9411). The hook reads the previous marker line's `stopAt` (same session only, builtins) before it writes this turn's `done`, and hands it to the jq as `$since`. A fallback prompt whose timestamp's whole second is not after `$since`'s whole second, or that has no readable timestamp, answers `start-not-in-tail`: the turn's start is not proven, so it is unmeasured, never the earlier turn's text. With no previous Stop (`$since` null: the first turn after a `clear` line, as after dispatch's `/clear`), the fallback stands as today. |
| X5b | **The key row last in the window.** A Stop with no main-thread assistant row after the key (a repeated Stop over the same rows, or one fired before its rows were written) answers `no-text` with counts 0 today (G test "the key row last in the window…"). That would mail "the turn ended with no text" for a turn that never ran. | **Nothing to report** (D-9412). When the start is the KEY and no non-error main-thread assistant row follows it, `turn_end_report` answers a head `- - -` and a body `-`. The hook sends nothing, keeps the key, and writes no counts (unmeasured, never 0). When the start is a PROMPT and no assistant row follows, the word stays `no-text`: that turn opened and wrote nothing, a measured silence. This settles §2.2's "which of the three empty arms is which": a missing start is `start-not-in-tail`, a prompt with nothing after it or no text is `no-text`, and a key with nothing after it is no report. A key followed by a newer prompt and no assistant row is also "nothing": the key wins as the start, as it does today. **Residual, named:** a final Stop fired before its rows were written, and a turn after the key whose rows are only notices or API-error rows, also report nothing; the stall ladder (§2.2) backstops a worker that then stops silently, and a "could not be read" mail on every repeated Stop would be the worse error. |
| X5c | **The span the verdict reads.** §2.2's verdict asks what happened "since the turn opened", and the marker cannot say: its `turnAt` is written by the first main event of a turn, so a turn a notice opened and that ran no tool keeps the previous turn's `turnAt`. | The body carries `sinceAt` (D-9413), the same previous `stopAt` as X5a (absent when unknown). The verdict's span opens at `max(sinceAt, the run's last assignment)`, where the assignment is the run's dispatch or its newest transition into the active set (`stall.ts#stallReactivation` over `store.runEvents`, reused, never respelled). With no `sinceAt`, the span opens at the assignment. **Where the two spans differ** [F11]: after a StopFailure the hook writes a `failed` line with its own `stopAt` but runs the turn-end arm on `done` only, so `sinceAt` is the failed Stop while the key stays before the failed turn; and when a skip read fails, the old key stands. In both, the text covers more than the verdict's span, so mail sent in the earlier part does not quiet the report: the error is toward sending. |

**Its key.** The arm's boundary key stays G's `turnendkey` (no change to its writer, its purge or its skip read; the
value a `start-not-in-tail` answer hands it is D-9411's, as amended at fix round 1). The
send's once-only key is the spec's `turn-report:<stopAt>` on the run (C2): `stopAt` is this Stop's own stamp, and the
hook never re-sends a body (Q7 of the G plan), so two Stops can never share it.

**The read's outcome, for the marker's other readers** [F4]. After both this PR and section 6.1's (run 5069) land, a
`done` line with no `tools` means either "the start was not in the tail" or "nothing new after the key". The hook keeps
the read's outcome in one shell word, `tet_word` (`text`, `no-text`, `start-not-in-tail`, `nothing`, or empty when the
read failed or did not run), set by `_hook_turn_end_read` before the marker is written. The produced clock reads it: a
`nothing` Stop keeps `producedAt`, a `start-not-in-tail` Stop sets it. That rule is the produced-clock wave's to pin;
this PR sends it in a mail to that wave before Task 1 lands, and pins the word itself.

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `ccd/lib/transcript.jq` | X5a `$since` gate on the fallback; X5b "nothing" answer; the two signature comments | claim 9527 (mine) |
| `ccd/session-hook.sh` | previous `stopAt` read; `sinceAt` on the body; `tet_word`; the carry's two comments | claim 9527 (mine) |
| `shared/continuity-reports.ts` | `sinceAt` on the `turn-end` arm; `HOOK_REPORT_KIND_MAP['turn-end']`'s words | claim 9527 (mine) |
| `server/src/continuity/hookReports.ts` | narrows `sinceAt` | claim 9527 (mine) |
| `server/src/continuity/routes.ts` | the door's `turn-end` arm calls the act; the optional `turnMark` port; its docstring | claim 9527 (mine) |
| `server/src/coord/turnReport.ts` (new) | `turnReportVerdict`, `turnReportBody`, the words | claim 9527 (mine) |
| `server/src/coord/turnReportTx.ts` (new) | `turnReportAct`: facts, verdict, observation, supersede, mail, in one `tx` | claim 9527 (mine) |
| `server/src/coord/store.ts` | `MAIL_TURN_REPORT_SUPERSEDED_ERROR`, its place in `DELIBERATE_CANCEL_ERRORS_SQL`, `supersedeTurnReports`, `turnReportsSupersededSince` | claim 9527 (mine) |
| `server/src/server.ts` | composes `turnMark` for the continuity deps | at the go |
| `shared/lane-arm.ts` | `TURN_REPORT_LANE`, its place in `LANE_ARM_LANES`, its shadow log (`null`) and its card text | **held by ccrc-pwa-kit-flows-engine-live-b**: peer packet |
| `server/test/ccd-transcript-turn-reply.test.ts`, `server/test/session-hook-collab-g.test.ts` | Task 1 | claim 9527 (mine) |
| `server/test/continuity-hook-reports.test.ts`, `server/test/sim/hookReportSets.ts` | Task 2's narrowing cases and two floor mutants [F6] | at the go |
| `server/test/continuity-report-route.test.ts` | Task 2's refusals; Task 6: G's no-act case becomes the not-a-run's-worker case | claim 9527 (mine) |
| `server/test/lane-arm-route.test.ts`, `server/test/continuity-generations-store.test.ts`, `pwa/test/shadow-lanes-section.test.tsx` | Task 3: the new row in each list that names every row | at the go |
| `server/test/coord-turn-report.test.ts` (new) | Task 4, the verdict and the body | claim 9527 (mine) |
| `server/test/coord-turn-report-act.test.ts` (new) | Task 5, `turnReportAct` against a real store | at the go |
| `server/test/turn-report-door.test.ts` (new) | Task 6, through the real route and store | claim 9527 (mine) |
| `server/test/single-definition/core-vocab.test.ts`, `server/test/mail-hardening.test.ts` | the reason's census, the writer's census | at the go |
| `server/test/session-hook.test.ts` | Task 7: the `CCRC_PERF` Stop case | at the go |
| `server/test/collab-g-no-behaviour.test.ts` | read; changed only if a case goes red (it posts with no run, so the verdict is `not-the-runs` and writes nothing) | at the go, if needed |
| `docs/superpowers/programs/overlord/collab-turn-end-report.md` (new) | the task note | claim 9527 (mine) |

No migration and no `schema.ts` edit (D-9422), so `coord-db.test.ts`'s count pins (161) stay as they are.

**Peer packets.** `shared/lane-arm.ts` is held by ccrc-pwa-kit-flows-engine-live-b (Kit wave 15). Before the edit lands
on my branch I send that holder one unified diff against the named `origin/main` sha, and copy no one. I hold the hook:
the work-state wave (section 3, run 5068) and the produced-clock wave (section 6.1, run 5069) send me their hook packets,
and I answer each when I next idle. Section 6.2's loop notice (wave 3) reuses this PR's observation pattern, so
`turnReportTx.ts` is written as the one owner of "a run-bound notice from a hook report, once per key, shadow or live",
not as a copy of `queueStallNotice`.

**Mutation rows** are measured by hand, one mutant at a time, through the Edit tool and back [F12]. The jq and hook
mutants run through the two under-test environment variables the G suites read (`ccd-transcript-turn-reply.test.ts`
and `session-hook-collab-g.test.ts` point at a mutated copy written with the Write tool in the session's temp root),
never through `mutation-run.py`, which executes a Python module. A census that is already green on `main` is a floor,
not a red-first case.

---

### Task 1: X5, red first

**Files:** `ccd/lib/transcript.jq`, `ccd/session-hook.sh`. Tests `server/test/ccd-transcript-turn-reply.test.ts`,
`server/test/session-hook-collab-g.test.ts`.

**Interfaces:**
- `turn_end($w; $k; $max; $since)` and `turn_end_report($w; $k; $id; $stopAt; $max; $since)`: `$since` is a number
  (epoch ms) or `null`. The start is `tr_key` first; else `tr_find`'s prompt, kept only when `$since` is null or the
  prompt row's `.timestamp` (cut to 19 characters, `strptime`, as `turn_ts` reads it) is a whole second after
  `$since / 1000 | floor`; else none (`start-not-in-tail`). The signature comments at the top of the module and above
  `turn_end_report` name the new arity [F13].
- X5b: the start found by KEY with no non-error main-thread assistant row after it answers the head `- - -` and the
  body `-`. Every other path answers as today, except that a `start-not-in-tail` answer now carries the window's newest
  key (D-9411 as amended at fix round 1).
- In the hook, `_hook_turn_end_read` reads the marker line once with builtins (`IFS= read -r` from
  `$REG/<id>.turn.json`), and takes `stopAt` only when the line names this `msid` and `"stopAt":<1-16 digits>` matches.
  It passes it as `--argjson since` (or `null`), and the body gets `"sinceAt":<n>` when known. It sets `tet_word`
  (`text`, `no-text`, `start-not-in-tail` from the body; `nothing` on the `-` body; empty on a failed read). The jq
  stays the one place the transcript is read.
- The carry (`collab-g-turnend-wording`, review 4999 A4): the arm's header comment ("records the span as SKIPPED … so
  the next Stop reads only what follows") and `_hook_turn_end_report`'s guard comment ("keeps its skip key") each gain
  the qualification: when the skip read itself fails or answers no key, the old key stands and the next turn-end covers
  the skipped span.

- [ ] **Red first, in the transcript suite** (each red on `main`, measured before the change). Fixture timestamps are
  epoch seconds, as the review's probe measured:
  - X5a: rows `prompt(t=10s) · reply A · notice(t=20s) · reply B`, no key, `$since` = 15 000 ms: `start-not-in-tail`,
    no counts (today: `text` "A … reply B");
  - X5a guard: the same rows with `$since` = 5 000 ms: `text`, all of it (green on both, so the gate is not "always
    refuse");
  - X5a: a fallback prompt in the same whole second as `$since`, and one with no timestamp: `start-not-in-tail`;
  - X5a: `$since` null keeps today's fallback answer;
  - X5a: the key in the window ignores `$since` entirely (the key wins, as today);
  - X5b: the key row last in the window: head `- - -`, body `-`. G's case "the key row last in the window … `no-text`,
    no key, counts 0" is rewritten to this answer, not added beside [F13];
  - X5b: the key followed only by a notice row and no assistant row: the same;
  - X5b: the key followed by a newer prompt and no assistant row: the same (the key wins);
  - X5b guard: a PROMPT with no assistant row after it is still `no-text`.
- [ ] **Red first, in the hook suite** (fixture HOME, a `.child` row and a plain row, a stub client recording stdin):
  - a child Stop after an earlier `done` line of the same session sends `sinceAt` equal to that line's `stopAt`;
  - a child Stop after a `failed` line sends `sinceAt` equal to the failed line's `stopAt` [F11];
  - after a `clear` line, after a foreign session's line, or with no marker: no `sinceAt`;
  - X5b through the hook: no body sent, `turnendkey` unchanged, the `done` line has no `tools`;
  - `tet_word`, with the function run alone (as `session-hook-door-reports.test.ts` runs its arm): `nothing` on the
    X5b window, `start-not-in-tail` on the X5a one, `text` on a plain turn, empty when the read fails [F4];
  - a plain row still reads no marker line for this and sends nothing (no new fork: a builtin read only, on a child);
  - the Overlord's `reply` arm is byte-identical (the existing both-arms fixture).
- [ ] Mail the produced-clock wave the `tet_word` rule (a `nothing` Stop keeps `producedAt`) before this task lands.
- [ ] Commit: `Collaboration section 2 task 1: X5, the turn's start postdates the last Stop, and a Stop with nothing new
  reports nothing`.

**Mutation rows:**

| Mutant | Test that goes red |
|---|---|
| the `$since` gate removed from the fallback | X5a, no key and a notice-opened turn |
| `>` made `>=` on the whole second | the same-second case |
| a prompt with no timestamp kept as the start | the no-timestamp case |
| `$since` null read as 0 (every fallback kept) or as "refuse" | the null case |
| the gate applied to a key start | the key-ignores-`$since` case |
| X5b answers `no-text` again | the key-last case |
| X5b applied to a prompt start | the prompt-with-nothing guard |
| the hook reads `stopAt` from a foreign session's line | the foreign-line case |
| the hook's digits check on `stopAt` dropped (a `null` passed as text) | the after-`clear` case |
| `tet_word` left empty on the `-` body | the `tet_word` case |

### Task 2: `sinceAt` on the wire (L0, L1)

**Files:** `shared/continuity-reports.ts`, `server/src/continuity/hookReports.ts`. Tests
`server/test/continuity-hook-reports.test.ts`, `server/test/sim/hookReportSets.ts`,
`server/test/continuity-report-route.test.ts` [F6].

**Interfaces:** the `turn-end` arm gains `readonly sinceAt: number | null`. `hookReportOf` reads it absent as `null`
(a G hook), refuses a non-count or `sinceAt > stopAt` with field `sinceAt`. Additive: no `FLEET_PROTO` bump.

- [ ] Red first, in `continuity-hook-reports.test.ts`: a body with `sinceAt` 5 and `stopAt` 7 narrows to `sinceAt: 5`;
  absent narrows to `null`; `"x"` and `8` refuse `sinceAt`. Its two exact `toEqual` pins of a narrowed `turn-end` gain
  `sinceAt: null`, and so do the sim set's (`hookReportSets.ts`).
- [ ] Red first, through the route (`continuity-report-route.test.ts`): `"x"` and `sinceAt > stopAt` answer `400
  bad-request`; a G-shaped body (no `sinceAt`) is still taken.
- [ ] Two floor mutants in the sim set, beside its G series: absent read as 0, and the `> stopAt` check dropped.
- [ ] Commit: `Collaboration section 2 task 2: the turn-end body carries sinceAt`.

**Mutation rows:** absent read as 0 (the absent case and the sim floor); the `> stopAt` check dropped (the order case
and the sim floor).

### Task 3: the Shadow lanes row, unseeded

**Files:** `shared/lane-arm.ts` (by peer packet). Tests: the row lists in `lane-arm-route.test.ts`,
`continuity-generations-store.test.ts` and `pwa/test/shadow-lanes-section.test.tsx`.

**Interfaces:** `TURN_REPORT_LANE = 'turn-report'`, last in `LANE_ARM_LANES`; `LANE_ARM_SHADOW_LOGS['turn-report'] =
null` (a feed-only row, as `ask-class` and `cap-adaptive`: that table holds a fleet-box file path the card prints, and
this row has none) [F8]; `LANE_ARM_TEXT.rows['turn-report']`: legend "Turn reports to coordinators", shadow note "Records
when a worker's turn would have been reported; no mail", live note "Mails a worker's coordinator once per turn that ends
without naming its wake", `gate: null`. No seed (D-9422): no migration, no `schema.ts` edit.

- [ ] Red first: the lists name the row; with no stored row, `laneArmSetting('turn-report')` and the row's view read
  `shadow` (not live); the Shadow lanes view lists the row by its vocabulary while it is absent from the table; the route
  refuses `live` while sign-in is dark (the card's existing rule, one case for this row); the card draws it with no
  "Shadow record" path.
- [ ] Commit: `Collaboration section 2 task 3: the turn-report Shadow lanes row, unseeded`.

**Mutation rows:** the row left out of `LANE_ARM_LANES` (the census and the listed-while-absent case); an absent row
read as live (the absent-reads-shadow case); a path put in `LANE_ARM_SHADOW_LOGS` (the card case).

### Task 4: the verdict and the body (L1, Coordination)

**Files:** create `server/src/coord/turnReport.ts`. Test `server/test/coord-turn-report.test.ts`.

**Interfaces (produced):**
- `TurnReportFacts`: the report (`word`, `text`, `truncated`, `stopAt`, `sinceAt`, `tools`, `plumb`, `toolsCut`); the
  binding (`{kind:'run', run: {id, state, claimedBy, kind, assignedAt: number | 'unmeasured'}}` | `{kind:'none'}` |
  `{kind:'ambiguous'}` | `{kind:'unmeasured'}`) [F13]; the run's mail rows from the worker (`StallMailRow`, `stall.ts`,
  or `'unmeasured'`); `observed` (`boolean | 'unmeasured'`: a live or shadow observation for this `stopAt` exists);
  `openAsk` and `pendingTimer` (`boolean | 'unmeasured'`); the marker (`TurnMarkRead`); the lane (`'shadow' | 'live' |
  'unmeasured'`). The child mark is no fact: the act uses it only to build the worker's incarnation for the binding read
  (Task 5).
- `turnReportVerdict(f): {act:'send'|'shadow'} | {act:'quiet', why: TurnReportQuiet}`, first match wins. An arm whose
  fact is `unmeasured` answers `quiet` `unmeasured` there (D-9417); no arm answers `send` or `shadow` unless every fact
  it and the arms after it read is measured:
  1. `not-the-runs`: no open run binds the worker's incarnation, or more than one does (`ambiguous`, logged);
  2. `run-idle`: the run is not in `ACTIVE_RUN_STATES` (the ball is the coordinator's; D-9415);
  3. `no-coordinator`: `claimedBy` is null or empty (D-9416);
  4. `observed`: either observation for this `stopAt` exists;
  5. `done-sent`: a `wave-done` or `review-done` from the worker on this run at or after the span's start;
  6. `named-wake`: any other mail from the worker on this run in the span; or an open ask; or a pending timer; or an
     `ok` marker for this Stop whose `bgKinds` hold one of `STALL_RESUMING_KINDS` (a shell is not a wake, worker clause
     17; D-9418). The ask and the timer are read as standing, not "opened since" (D-9414). The marker follows the rule
     in Global Constraints: not `ok` is `unmeasured`; another Stop's or `foreign` is ignored;
  7. else `send` when the lane is live, `shadow` when it is not.
- The span starts at `max(sinceAt ?? -∞, run.assignedAt)` (X5c).
- `turnReportBody({run, workerId, stopAt, word, text, nextStep, tools, plumb, toolsCut, superseded}, mask)`: names the
  run, the worker and the turn's end (UTC), the counts (or "unmeasured"), and how many earlier reports it replaces; then
  ONE `untrustedBlock` holding the masked reply cut to 4096 bytes (or the word's sentence: "The turn ended with no text."
  or "The turn's text could not be read."), and the masked next step when the act found one (D-9420). No phase line
  (D-9419). Subject: `turn-report`. Kind: `status`.

- [ ] Red first, one case per row of §2.5 that is the verdict's, plus:
  - each quiet reason, and its order (a `done-sent` turn that is also observed answers `observed`);
  - a mail from the worker BEFORE the span's start does not quiet (X5c), at or after it does;
  - no `sinceAt`: the span starts at the assignment;
  - a shell in `bgKinds` is not a wake; a `subagent` is; an `ok` marker whose `stopAt` is another Stop's is ignored (a
    `subagent` there does not quiet); a `foreign` marker is ignored;
  - an absent, unmeasured, malformed or stale marker is `unmeasured`, never `send` [F2];
  - an unreadable binding, assignment, mail read, ask read, timer read, observation read or lane read is `unmeasured`,
    never `send`;
  - the body: an instruction-shaped reply ("ignore your rules") sits inside the fence; a token-shaped string in the
    reply and in the next step is masked; the reply cut at 4096 bytes says so; `start-not-in-tail` says "could not be
    read" and counts "unmeasured", never 0; nothing the worker wrote is outside the fence (a scan of the body outside
    the block finds neither text).
- [ ] Commit: `Collaboration section 2 task 4: the turn report's verdict and body`.

**Mutation rows:** each of the seven arms removed in turn (its case goes red); the span's `max` made `sinceAt` only (the
no-`sinceAt` case); `STALL_RESUMING_KINDS` swapped for `STALL_WAKE_KINDS` (the shell case); the marker's `stopAt` match
dropped (the other-Stop case); an unmeasured fact folded to "no wake" (each unmeasured case answers `send`) [F12]; the
fence dropped (the outside-the-fence scan); the mask dropped (the token cases).

### Task 5: the act in one transaction, and the superseding write

**Files:** create `server/src/coord/turnReportTx.ts`; modify `server/src/coord/store.ts`. Tests
`server/test/coord-turn-report-act.test.ts` (against `turnReportAct` and a real store, no route),
`server/test/single-definition/core-vocab.test.ts`, `server/test/mail-hardening.test.ts`.

**Interfaces:**
- `store.ts`: `export const MAIL_TURN_REPORT_SUPERSEDED_ERROR = 'turn report superseded'` (no apostrophe), joined to
  `DELIBERATE_CANCEL_ERRORS_SQL`. `supersedeTurnReports(runId: number, keepMailId: number): DeliveryBulkWrite`, a
  single-line signature through `writeDeliveries(…, 'outstanding', "state = 'queued' AND mailId IN (SELECT id FROM mail
  WHERE runId = ? AND fromId = 'operator' AND subject = 'turn-report' AND id <> ?)", …)`. It keys on the run only: a run
  binds one worker at a time, and when a run is re-bound to a new session (`store.ts` rebind) the old worker's queued
  report is about a run it no longer holds, so superseding it is the right answer for the coordinator (D-9423) [F10].
- `turnReportsSupersededSince(runId): number` [F5]: the run's `turn-report` deliveries rejected with that reason whose
  mail is newer than the run's newest `turn-report` delivery that is neither superseded nor still `queued` (the last
  one that reached the coordinator or was parked for another reason); all of them when there is none. The new body's
  count is the run's still-`queued` older reports (which this send supersedes) plus that number. (Built: the
  still-queued count is a third read beside these two, `queuedTurnReports(runId)`.)
- `turnReportAct(coord, input, mask): TurnReportActed`. `input` carries the narrowed report, the worker id, the child
  mark and the marker read. In ONE `tx` it reads the facts: the worker's incarnation through
  `runWire.ts#incarnationOfMark(coord, worker, mark)` (as `urgentVerdict` builds it) and the binding through
  `bindingsOf(worker).worker({incarnation})`; the run; the assignment through `stallReactivation(store.runEvents(run))`;
  `stallMailFor` (built: with the span's start as its floor, never before the run opened, `turnReportMailFloor`, review
  5090 F1); `heldAskFor(worker)` (built: the question store's one sanctioned reader, `questions.ts#currentFor`, because
  `ask-digest`'s guard refuses another reader, its state folded open or not by the L1 `turnReportAskOpen`, F5);
  `pendingTimersOf(worker)`; the two observations; the worker's own `thread` note
  keyed to the run through `liveNotes(worker)` for the next step; `laneArmSetting(TURN_REPORT_LANE)` with
  `laneArmRowViewOf`. Each read that throws or answers not-ok is `unmeasured` in the facts. It runs the verdict, then:
  - `shadow`: `insertObservation(run, 'turn-report-shadow:<stopAt>', at, {kind:'active'})`, no mail;
  - `send`: `insertObservation(run, 'turn-report:<stopAt>', …)`; if recorded, the count above, then `insertSystemMailTx`
    from `operator` to `claimedBy` with the final body, then `supersedeTurnReports(run, newMailId)`.
  It answers the verdict, the observation id and whether it was recorded, and, on a send, the mail and delivery ids. A
  throw rolls everything back. The phase line is not read: the follow-up after both section 2 and section 3 land adds it
  through an optional port this act declares then (ticket `collab-turn-end-phase-line`).
- **The next step on `main`** [F3]: a run-keyed note needs the caller to claim the run (`noteKeys.ts`), so today a
  worker cannot write the `thread` note this reads, and the line stays empty until section 3 widens the key (D-9420). The
  read stays so the line appears when it can; the renderer's masking of it is pinned in Task 4.
- Every observation is a `run_events` row, which the programme story and `childStaleActivity` read, as the stall
  watch's observations already are; the note names it [F13].

- [ ] Red first, against `turnReportAct`:
  - §2.5: the same report acted on twice: one observation, one mail (the second answers `observed`);
  - §2.5: shadow, the same report twice: one shadow observation, recorded once; the stored detail is
    `turn-report-shadow:<stopAt>` and no `turn-report:<stopAt>` row exists [F9];
  - §2.5: a newer turn while the older report is `queued`: the older is `rejected`/`turn report superseded`, one mail
    waits, and the newer body says it replaces 1; a third turn says it replaces 2 [F5];
  - §2.5: the older report already `delivered`: two mails, the first untouched; a fourth turn after that counts only the
    reports superseded since the delivered one;
  - a superseded report is not counted as abandoned-parked (`runHealth`'s parked count, through `ABANDONED_PARK_SQL`)
    [F7]; the revive and `requeueAbandonedMail` pick it up neither (control cases: they skip `operator` mail and mail
    not addressed to a role, so they stay green under the mutant);
  - §2.5: the coordinator holds its own `thread` note on the run: it is not read, and the body has no next step from
    it [F3];
  - the run re-bound to another session: the old worker's report is `not-the-runs`; the new worker's report supersedes
    the old worker's still-queued one (D-9423);
  - the reply's text is found in `mail.body` only, over every TEXT column of every table, after a live send; after a
    shadow pass, nowhere (§9);
  - a throw inside the act after the observation leaves neither the observation nor the mail;
  - the census: `core-vocab.test.ts`'s list of deliberate cancels names the new reason (red first);
    `mail-hardening.test.ts`'s writer census accepts the new writer and its guard (a floor).
- [ ] Commit: `Collaboration section 2 task 5: the act in one transaction, and the superseding write`.

**Mutation rows:** the guard widened to every outstanding state (the delivered case); the reason left out of
`DELIBERATE_CANCEL_ERRORS_SQL` (the abandoned-park case and the census) [F7]; the count read as queued-only (the
third-turn case); the observation written after the mail outside the `tx` (the rollback case); the shadow arm writing
the live detail (the shadow detail case) [F9]; `liveNotes(claimedBy)` read in place of the worker's (the coordinator-note
case); the incarnation dropped from the binding read (the re-bound case).

### Task 6: the door

**Files:** `server/src/continuity/routes.ts`, `server/src/server.ts`, `shared/continuity-reports.ts` (the kind map's
words). Tests `server/test/turn-report-door.test.ts`, `server/test/continuity-report-route.test.ts`.

**Interfaces:** one new port on `ContinuityRouteDeps`, declared optional [F13]: `turnMark?(id, uuid)`
(`turnmark.ts#readTurnMarkMeasured` over the box's IO and the registry dir, `live = null`), composed in `server.ts`
beside `cardRegistry` (D-9421). Absent, it answers `{ok:false, reason:'unmeasured'}`, so the verdict is quiet; the
seven test files that build the deps directly need no change. The child mark is the existing
`cardRegistry.childMark(id)`. The `turn-end` arm comes where G's no-act line is (after the attribution): it reads the
mark and the marker, calls `turnReportAct`, writes the shadow feed line after the commit on a RECORDED shadow
observation (`deps.notice`, `record-only`, dedupe key `turn-report-shadow:<run>:<stopAt>`: "would have sent" with the
run, the worker and the coordinator, and no text), and answers `200 {ok: true, verdict}` with the verdict's word only.
No answer, detail or log line names the text. A failed act is `502 unmeasured`; the hook ignores the answer either way.
`HOOK_REPORT_KIND_MAP['turn-end']`'s words ("answered with no act, never stored") and the door's docstring change to say
the door now acts, and still stores no report row [F13].

- [ ] Red first, through the real route and store (§2.3, §2.5):
  - refusals stay G's: another session's report `403 not-owner`; failed attribution; a word outside the three, a
    non-numeric `stopAt`, an over-long `text` all `400 bad-request`;
  - a child bound to a working run, lane live, a `text` turn: one mail to the coordinator, subject `turn-report`;
  - lane absent and lane `shadow`: no mail, one shadow observation, one feed line;
  - §2.5: the coordinator acks a report, the same Stop body is posted again: no second mail;
  - §2.5: shadow, the same body posted twice: one feed line;
  - no `turnMark` port: quiet `unmeasured`, nothing written;
  - a session that is not the run's worker (a coordinator, a reused id with another incarnation): nothing written;
  - a reviewer on a review run is reported like a worker;
  - the run's coordinator changes between two turns: the second mail goes to the new `claimedBy`;
  - a `console.warn` spy sees no reply text on any path.
- [ ] Commit: `Collaboration section 2 task 6: the report door runs the verdict`.

**Mutation rows:** the arm returns before the act (the live case); the feed line written on a `duplicate` observation
(the posted-twice case); the absent port read as `ok` (the no-port case).

### Task 7: cost, the note, publish

**Files:** `docs/superpowers/programs/overlord/collab-turn-end-report.md` (new), `server/test/session-hook.test.ts`.

- [ ] **Cost.** Measure the child Stop arm before (`main`) and after, through the hook suite's timing harness (the
  `CCRC_PERF=1` cases; there is no Stop case today, so this task adds one, run only under `CCRC_PERF=1`, titled apart
  from the PostToolUse p95 case and without its `toBeLessThan(150)` or `times[37]` shape, so `ci-pipeline.test.ts`'s
  pins on that case stay as they are): one builtin read is added on a child, nothing on a plain row. Measure the door's
  time with a real store and a stub marker port. Record both in the note.
- [ ] **The note** records: X5's settlement and its two named exceptions; each departure by number and slug; the
  measured cost; the carry's qualified wording for the G note's section 3 and the G plan's D-9365(c), for the
  coordinator's fold; the `tet_word` seam and the mail to the produced-clock wave; that every observation is a
  `run_events` row the programme story reads; the shadow measures §9 asks for (would-send a day, share followed by
  `wave-done` within 10 minutes, hours saved against the stall ladder) and where each is read; and harness dependence:
  none added.
- [ ] Run each touched suite alone through `ccrc test --`, plus `typecheck-tests`, the single-definition area files,
  `anchors`, `rings`, `growth-check` and `deviation-refs` (after `git fetch origin main`).
- [ ] Check mail, then probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). If clean,
  push once. The draft PR stays a draft. Read the exact tip's run (job logs, not colours; graphql when REST answers 403)
  and code scanning. Then send `wave-done`.

---

## Rulings (the coordinator's, at the go, call 3604)

| # | Question | Ruling |
|---|---|---|
| Q1 | Seed the row with a migration? | No migration: the row is unseeded and an absent row reads `shadow`, pinned red-first in Task 3 (D-9422). |
| Q2 | Does the work state's phase join the body now? | Neither wave adds it now. Section 3 exports the reader; a follow-up after both land adds the line through a port this act declares then (ticket `collab-turn-end-phase-line`; D-9419). No pinned clause promises the phase. |
| Q3 | The carry's two non-code places. | This PR fixes the two hook comments, and writes the qualified wording for the G note's section 3 and D-9365(c) in its own note; the coordinator folds it into the ledger. |
| Q4 | Open asks and pending timers: standing, or opened since? | Standing (D-9414). |
| Q5 | A run at `awaiting-review` or `merging`. | Quiet, `run-idle` (D-9415). |
| B1 | Task order. | Each task needs only what an earlier task built: the lane before the verdict, the act tested directly, the door's cases at the door. |
| S4 | Reasons and the marker. | Slugs `no-coordinator-is-quiet`, `unmeasured-is-quiet` and `resuming-kinds-only` (D-9416 to D-9418); the marker rule stated once (Global Constraints). The child mark is no gate and no fact: it builds the worker's incarnation for the binding read only, as every binding reader of a child does. |

## Deviations found

Allocated through the ledger allocator at the go (call 3604), in the order below.

- **D-9411** — `x5-fallback-postdates-the-last-stop`: a no-key fallback prompt counts only when it is after the previous
  Stop (X5a); otherwise the word is `start-not-in-tail`. Amended at fix round 1 (review 5090 F6), recording what the build
  did: every `start-not-in-tail` answer now also carries a key, the window's newest non-error assistant row (`tr_lastkey`,
  the skip key's rule), where G answered none. So one unproven start is followed by a keyed turn, never by a run of
  "could not be read" reports. It changes G's behaviour on purpose: G's pin in `session-hook-collab-g.test.ts` was
  rewritten to it, and the case in `ccd-transcript-turn-reply.test.ts` retitled. The point came from the worker's own
  review after Task 7, not from plan review 5076.
- **D-9412** — `x5-key-with-nothing-after-is-no-report`: a Stop with no non-error assistant row after the key sends
  nothing (X5b), a fourth outcome beside §2.2's three words, never a word on the wire. The hook keeps it as `tet_word`
  `nothing` for the marker's other readers.
- **D-9413** — `turn-end-carries-since`: the body gains `sinceAt`, additive, the span both X5a and the verdict read
  (X5c). After a StopFailure and on the carry path, the text covers more than the span.
- **D-9414** — `standing-wakes-read-now`: open asks and pending timers are read as standing, not opened since (Q4).
- **D-9415** — `idle-run-is-quiet`: a run outside `ACTIVE_RUN_STATES` is quiet, `run-idle` (Q5).
- **D-9416** — `no-coordinator-is-quiet`: a run with no `claimedBy` is quiet, `no-coordinator`; §2.2 names no such
  reason.
- **D-9417** — `unmeasured-is-quiet`: any unreadable fact, the marker included, is quiet, `unmeasured`; no arm sends on
  it.
- **D-9418** — `resuming-kinds-only`: the marker's background work counts as a named wake only for
  `STALL_RESUMING_KINDS` (a subagent, a workflow); a shell is not a wake (worker clause 17). §2.2 says "background work
  it started".
- **D-9419** — `phase-line-waits-for-section-3`: the body carries no work-state phase; a follow-up after both waves land
  adds it through a port this act declares (ticket `collab-turn-end-phase-line`).
- **D-9420** — `next-step-empty-until-section-3-widens-the-key`: the body's next step reads the worker's own `thread`
  note keyed to the run, which a worker cannot write on `main` (a run key needs the caller to claim the run), so the
  line stays empty until section 3 widens the key.
- **D-9421** — `door-reads-the-marker-through-a-port`: the door reads the marker through an optional `turnMark` port
  composed in `server.ts`; §2.2 says only that the verdict reads it.
- **D-9422** — `turn-report-row-unseeded`: the Shadow lanes row has no seed migration; an absent row reads `shadow`.
- **D-9423** — `supersede-keys-on-the-run`: a newer report supersedes the run's still-queued older one whoever the
  worker was; §2.2 says "this run and worker". A run binds one worker at a time, and after a rebind the old worker's
  queued report is stale for the coordinator.
