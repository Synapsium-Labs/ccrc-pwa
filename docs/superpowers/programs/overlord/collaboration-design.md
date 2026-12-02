# Collaboration design (wave 293): task note

The task note of Overlord wave 293: a design, docs only, for five server-side collaboration additions taken from a study
of the open-source Kiro Crew. The spec is
[`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md). This note
records:

- what was read and what `main` holds;
- every departure from Kiro Crew and from the brief, by slug;
- what each fix round changed, finding by finding;
- what the build plan must carry;
- what the coordinator may want to fold into the programme ledger.

No deviation number was allocated for this wave, so none is defined here. This pull request adds the spec and this note
and edits nothing else.

## 1. What was read

- **Kiro Crew.** `https://github.com/kirodotdev/KiroCrew`, from a shallow, sparse clone of `docs/` into the session's
  temp root. The clone's HEAD is `bf48757568` (2026-12-01); review 4608 reproduced every cited passage at `fb28a3d3f7`.
  Read in `docs/system-specs/modules/`:
  - `crew-mode.md`: "A worker reports back on its own", and "Ask cases and reroute (all four kinds)";
  - `session-work-ledger.md`: §1 to §6;
  - `adaptive-concurrency.md`: "Signals" and "Decision rules";
  - `subagent.md`: "Idle-Stall Detection";
  - `pipeline-conductor.md`: "The bundled scripts";
  - `taskrunner.md`: "Cycle Detection" (fix round 1);
  - `memory-skills-hooks.md`: "Recurring tool failures";
  - `ops-mission-control.md`: "1. Signal fingerprint".

  Also `docs/request-for-change/rfc-reroute-first-ask-policy.md` §5 and §6, which spell out the five ask cases that
  `crew-mode.md` only names.
- **Overlord `main`.**
  - `7a12986fa4`: read for the first draft by five read-only subagent scouts (Sonnet, high effort), one per addition,
    spot-checked by hand.
  - `d4511b0d71`: re-measured by hand in fix round 1 for every claim the review touched.
  - `fae0add697`: re-measured by hand in fix round 2. Between `7a12986fa4` and `fae0add697` the only cited files that
    changed are `ccd/ccd` (nothing near `_end_record`) and `shared/lane-arm.ts` (three kit rows added), so no cited
    fact moved.
  - `f47f2bc8ce`: re-measured by hand in fix round 3. Between `fae0add697` and `f47f2bc8ce` no cited file changed (the
    change is Flows wave 4a), so no cited fact moved. Read again for this round: the delivery writer and
    `DELIBERATE_CANCEL_ERRORS_SQL` (`store.ts`), the egress masker's two halves (`server/src/accounts/mask.ts`), and
    coordinator clause 11's fenced command.

## 2. What `main` holds, per addition (measured by reading the code, not a live box)

| Addition | Today on `main` |
|---|---|
| Turn-end report | The turn marker records a turn's state and times, never its text. Only the Overlord's designated session has its reply read at Stop, and that arm excludes children. A worker that ends a turn with no `wave-done` reaches its coordinator only through the stall ladder: about 3 to 5 hours at the default levels. |
| Work state | Coordinators and the Overlord keep continuity notes (a `thread` note carries the next step), a handover note and a checkpoint across renewals. Nothing holds a phase or tried-and-rejected. No role gets a state back after a compaction. A child gets no per-session context and cannot write a run-keyed note: only the run's claimant (its coordinator) can. |
| Ask list | `OVERLORD_CLASSES` O1 to O6 are a typed vocabulary. O1 to O4 are D-8126; O5 and O6 were approved with that spec. Neither asks nor items carry a class, clause 24's `operatorClass` is not read by the item door, and no "not an ask" list exists. |
| Adaptive cap | One fleet-wide cap, your override or derived from the machine's size (D-8920), which no live signal moves. PSI gates wakes only, and provider errors feed nudges only. The server reads each session's last end (cause `oom` included) as `FleetSession.lastEnd`, but not as congestion. The test queue is invisible to the server. Resume exemptions hold only while the `cap-counts-working` row is live, and D-8793 is unconfirmed. |
| Detectors | The quiet clock restarts on any inbound run mail, and a nudge-opened turn that only reads the mail resets it again. No error is fingerprinted. The practice cases lane is in shadow with one writer (stall arms) and reads only run-bound `run_events` stall rows. Its `refusal` rows wait for W4b by plan; its `health` occurrences are W2's `programme_health` rows, which the lane does not read yet. No practice door, publish door or dismiss exists. Hook denies are not durable. A red check is a word plus a check-set fingerprint, with no per-check name. |

## 3. Departures, by slug

**From Kiro Crew:**

- **`quiet-means-named-wake`.** Kiro Crew keeps a turn silent only when it ends through an applied "nothing to do"
  directive with no text. An empty reply without that directive still reports (`worker_report.no_reply`). Overlord has
  no such directive, so a turn is quiet when it named its own wake (mail to its coordinator, an ask, a timer, background
  work). An empty reply reports as "the turn ended with no text".
- **`phase-closed-list`.** Kiro Crew's ledger phase is free text with a closed event-kind list. The spec makes the phase a
  closed list of eight words and requires a free-text reason on a change, because the server and the turn-end report
  read the phase (C4).
- **`next-step-on-thread-notes`.** Kiro Crew's ledger has its own `next` field. The spec keeps the next step in the
  continuity `thread` note, which already carries one, and widens the notes door to let a run's worker write that note
  (C5).
- **`newest-turn-supersedes`.** Kiro Crew keeps one pending report per worker in memory and delivers it once. The spec
  does the same durably: one observation per turn end, and a newer turn rejects a still-`queued` older report (never a
  `delivered` one) with the new reason `turn report superseded`, which joins `DELIBERATE_CANCEL_ERRORS_SQL`, so one mail
  waits per worker and the newest wins (C2).
- **`decide-at-the-door`.** The first draft judged a turn report in the stall pass after a 2-minute settle window, which
  needed the text stored meanwhile. The mail is now the one copy, so the door judges it when the Stop report arrives.
  The settle window's case, a worker that resumes by itself, is covered by background work in the marker as a named
  wake, and by supersession (C1, C3).
- **`memory-signal-counted-once`.** Kiro Crew's execution cap does not read memory, because its per-start memory floor
  already prices each start. Overlord's dispatch has no per-start memory floor (only the static derived cap), so memory
  is a cap signal here. PSI and headroom count as one signal (C9).
- **`no-in-flight-floor`.** Kiro Crew keeps a cut at or above its healthy in-flight work. The spec does not, because the
  cap governs only new starts (C11).
- **`provider-errors-across-accounts`.** Kiro Crew never treats a provider's throttling as a host signal. The spec counts
  provider-class failures as a cap signal only when they span two or more accounts (C10).
- **`loop-second-repeat-line`.** Kiro Crew's cycle detection warns at the second identical error and fails the step at
  the third. Overlord fails nothing: the second repeat adds a line, and the third adds a stronger line and one coordinator
  mail (C13).
- **`loop-mask-borrowed-from-recurrence`.** Two parts of the loop fingerprint come from Kiro Crew's recurrence signature,
  not its cycle detection: the temp-root path mask and the 120-character cut. They bound the hook's work and keep a
  session's scratch names out of the identity. The hex mask goes past cycle detection, which masks hex addresses only:
  the spec also masks a run of 7 or more hex characters with a letter `a` to `f` (a hash), and keeps digit runs. A
  test run's failure location lines are kept, as `taskrunner.md` adds them (C13).
- **`ask-cases-mapped-onto-o-classes`.** Kiro Crew's five ask cases (a) to (e) are mapped onto the existing O classes
  rather than kept as a second list: (a) O4, (b) O2, (c) O1 widened, and (d) and (e) as two new classes, O7 and O8, which
  wait on the operator (C7). Kiro Crew's "act on a clear best option" joins the not-an-ask list as N8.

**From the brief:**

- **`hook-edits-in-one-groundwork-pr`.** The brief asks which additions can build in parallel. Every addition except the
  ask list and the adaptive cap edits the session hook, so the spec puts every hook edit in one groundwork pull request
  (G) and runs the two hook-free pieces beside it (C12).
- **`lesson-yes-is-the-publish-door`.** The brief asks for a detector that "drafts a lesson for the operator's yes". The
  Overlord spec already owns that path: a case, the Overlord's blameless review, `propose-practice`, and a playbook entry
  (§9.7, §10.5, W4b). The spec feeds it and adds no drafter and no door. The yes is the practice lane's operator publish
  door (Overlord design Table 11.1e), written for the operator's own entries; this spec also routes entries the three
  new triggers seed through it. The operator's tap publishes the proposed practice into the playbook, and nothing else.
  The no is the proposal lapsing, because `main` has no dismiss to reuse. Both doors are W4b's; until then cases are
  shadow only (C14).
- **`off-run-occurrences-wait`.** The brief asks for recurrence "across sessions and days", including hook refusals.
  `casesDue` reads only run-bound `run_events` rows with a programme, as the Overlord design specifies. The spec keeps
  that: a deny in a top-level session is stored as a report but is not case evidence until the case lane gains an
  off-run key and a typed evidence reference (C15).

The first draft's `loop-three-from-the-brief` was wrong and is withdrawn: Kiro Crew's `taskrunner.md` "Cycle Detection"
already has the three-in-a-row rule. Fix round 2's `recurrence-spread-rule-added` is withdrawn in fix round 3 (M5):
episodes are keyed by run, so today's count of 3 already means 3 runs, and the rule changed nothing.

## 4. Fix round 1 (review 4608, ruled by call 2713)

| Finding | What changed |
|---|---|
| R1, once per turn end | The send is keyed on a `run_events` observation for the run and the turn's `stopAt`, written in the same transaction as the mail (the stall watch's pattern), so an acknowledgement frees no resend. The outstanding-mail check only holds one waiting. Red case added: acknowledge, then the next pass. |
| R2, no raw reply stored | The door masks with the egress masker, caps at 4 KiB and fences before any write, in a table of its own (`turn_reports`), not `continuity_hook_reports`. The read door is gone: the text is read only by the run's coordinator, through its mail, and a test pins that no route reads the table. The residual is named. |
| R3 and R10, existing facts counted once | `oom-end` reads `FleetSession.lastEnd`, the server's existing reader of the last-end fact `ccd` writes, with no new writer or reader. PSI and headroom are one `memory` signal. `stall-burst` excludes a session already counted under `oom-end` and leaves `failed` to `provider-overload`. The one new reader left, the test-slot wait, is stated as such. C9 no longer says "as Kiro Crew"; the departures are recorded. |
| R4, attributions | O1 to O4 are D-8126, and O5 and O6 were approved with that spec. D-8793 is marked unconfirmed. The resume and send-back exemptions hold only while the `cap-counts-working` row is live (`resumeSkipsCap`, armed only). |
| R5, the loop rule | `loop-three-from-the-brief` is withdrawn. The loop detector follows `taskrunner.md` "Cycle Detection": three identical fingerprints in a row, with a warning at the second. Digit runs and parametrize ids are kept. Only listed volatile forms are masked (timestamps, durations, hex addresses and hashes, `pid N`, `port N`, temp-root paths). Crashes and provider stops do not count. The hash is 16 hex characters (A3). |
| R6, 6.3 buildable | Deny and loop rows are kept for the case window, derived from `CASE_WINDOW_MS`, and `landing_check_failures` the same. `readerEventsSince` names its kinds. The lesson is a playbook proposal on the playbook's tick, not an O8 item, and takes no O class: an entry carries no authority (§9.7). With no item there is no item programme. A case's `programmes` array may be empty for an off-run occurrence. "Or are removed" is dropped (the `refusal` and `health` rows are W4b's). The report kind is `deny`, so it does not clash with the `refusal` trigger. |
| R7, the produced clock | The transcript pass at Stop counts `plumb` (the client's mail, whoami and read verbs) apart from `tools`, so a turn that only reads its mail restarts nothing. An assignment is a dispatch or a `run_events` transition into `working`, never mail. Red cases added. |
| R8, children | New section 1.1: the turn marker and the report door include children; the reply arm and the slot eligibility exclude them. So the turn-end report is a new arm for `.child` rows, and the work-state slot has its own eligibility. What a child gains is stated. Tests run on a `.child` row and on one without. |
| R9 and R11 | The quiet-turn attribution is corrected (`quiet-means-named-wake`), and an empty reply now reports. The state has no `next`: the next step is the `thread` note, which a run's worker may now write. |
| A1 to A4 | "Section 10, Later" now points at Where things stand. The glossary calls the report door one of the hook's doors. Section 10 has an intro. The glossary is extended. The red-check wording is corrected (a word plus a check-set fingerprint). The hash is 16 hex. N8 and the fuller safety holds are added. The door's storage wording is corrected (`reply` and `picked-up` get no row). |
| Dropped-finding residue | The ask-list arming metric counts unchecked as well as unclassed. The class rule names only the `ask` kind of the shared release door. "Three hook-free pieces" now reads two. Figure 7 draws the loop notice to the recurring-failure detector. |
| The name | "Work record" is now "work state" (`work_state_entries`, `POST /api/sessions/:id/work-state`), because `GET /api/runs/:id/record` already exists. |

Fix round 1's R2 row is superseded by fix round 2's A below: there is no `turn_reports` table any more. Rows R5, R6 and
R7 are history too: fix round 2's K, I and E replaced the hex hashes, `landing_check_failures` and the first-word
plumbing match they describe.

## 4a. Fix round 2 (review 4616, ruled by call 2732)

| Ruling | What changed |
|---|---|
| A, one copy | The `turn_reports` table is gone. The door judges the turn when the Stop report arrives. On `send` it masks, caps and fences the text at the write into the mail, and the mail is its one copy, kept for good, as mail is never pruned (corrected in fix round 3, X4). The residual now says it plainly: every mail body is readable by any session holding the box token (`GET /api/mail/:id`, the programme listing), so a turn report is as exposed as any mail and no more. Only Overlord-role mail is recipient-only. |
| B, the thread note | The body carries the next step of the worker's own thread note keyed to the run, never the coordinator's. It is masked with the same egress masker at the write into the mail and sits inside the same untrusted block as the reply. |
| C, shadow once-only | A shadow `send` writes its own observation, `turn-report-shadow:<stopAt>`, with one feed line, so the would-send count counts turns. B's shadow does the same with `loop-shadow:<fp>`. A red case covers two passes over one turn. |
| D, G narrows first | G's first change makes `readerEventsSince` an allow list (`reader-start`, `reader-stop`, `readers-clear`), with a red case that an unknown kind never feeds `readersRunning`. Only then does the door store `deny` and `loop`; `turn-end` is never stored there. |
| E, the plumbing grammar | Only Bash can be plumbing. The command splits into segments at `;`, `&&`, `\|\|`, `\|` and newlines. A segment's head is the client when its basename is in `commandNames('api')`, or when it is a variable the same command assigned such a path (the worker skill's `API=` form). A listed verb follows: mail, whoami, timer, peers, runs, `work-state` and `note`. A call is plumbing only when every segment is. A mail read never restarts the clock; a mail send is counted from the mail table. The red cases use the nudge's exact text. The list is `ccd/lib/plumbing.json`, pinned by a server test (advisory F8). |
| F, the tail | The arm reads the same 4 MiB tail as the Overlord's reply arm. The jq answers `text`, `no-text` or `start-not-in-tail`. The last reports "could not be read", never quiet, and its tool count is unmeasured, never 0. Red cases added. |
| G, what a child gains | Section 1.1 lists four things: its turn report, the printing of its work state, `work-state set` and `show` for its own session, and a thread note keyed to its own run. The gate table gains the work-state door and the notes door's run key. The new note rule reads `bindingsOf(caller).worker({ incarnation })`, so a reused session id owns nothing. The "cannot write a thread note" line is marked as `main` today. |
| H, the lesson's yes and no | Measured: `main` has no practice door, no publish door and no dismiss. The yes is the practice lane's operator publish door (Overlord design Table 11.1e, W4b), and the no is the proposal lapsing; no door is added. The weekly notice is one feed line, with no push and no item. Recorded as `lesson-yes-is-the-publish-door`, and listed under Later with W4b. |
| I, 6.3 buildable | Narrowed to what `casesDue` reads. Every occurrence is a run-bound `run_events` observation (`loop:`/`loop-shadow:`, `practice:hook-deny:`, `practice:red-check:`, plus today's stall rows), each with one writer. The exact change to `casesDue` is stated: a parser table keyed by detail prefix, episodes keyed `run \| kind \| key`, and the signature map over every parsed kind. The run id, the programme requirement and the evidence column are unchanged. `run_events` is never pruned, so retention is moot (advisory F5). Off-run occurrences wait (`off-run-occurrences-wait`). `landing_check_failures` is dropped. Red cases added. |
| K, the hex mask | Only `0x` runs and runs of 7 or more hex characters with at least one letter `a` to `f` are masked; digit runs are kept. Red cases: two errors differing only in an 8-digit number stay two; two differing only in letter-bearing hex become one. Test location lines are restored, and the borrowed parts are recorded (`loop-mask-borrowed-from-recurrence`). |
| L, the residual's wording | No skill clause covers fenced text in mail, so the design relies on the fence alone, and a fence is a request to the model, not a wall. A pinned coordinator clause is listed under Later, if the shadow period shows the need. |
| O7 and O8 | Each takes an empty `CLASS_COVERS` entry, so no cover ever satisfies it. The question otherwise stands. |
| Advisories | F5 is moot under I. F7 is moot under A: there is no table. F8 is applied (the JSON list). P6 is applied (`health` occurrences are W2's `programme_health` rows, not W4b's). The C2-8 residue is also fixed: the assignment edges are only `awaiting-review` and `merging` to `working`, read through `stallReactivation`, and `closing` is not named. |

## 4b. Fix round 3 (review 4620, ruled by call 2736; the last round)

| Ruling | What changed |
|---|---|
| 1, X4, the residual | Mail is never pruned on `main`, so the spec says the one copy is kept for good, in the body and in the residual; row A above is corrected. The egress masker removes credential shapes and fingerprinted secret bytes, not names, and the spec now says a name the worker wrote stays in the text. |
| 2, M2 | A declined O7 or O8 is refused with `bad-class`, as any class outside the list is; refusal at release with a code's own text is the N codes'. The fenced-text sentence now reads that no clause covers a turn report's fenced text, since coordinator clause 11 covers a child's fenced command in a permission-prompt mail. The O7 and O8 question is ready. |
| 3, X3 | The supersede touches only a `queued` delivery (the guard narrowed to `state = 'queued'`), with its own reason `turn report superseded`, named as joining `DELIBERATE_CANCEL_ERRORS_SQL`. A red case: a reclaim or revive pass with a superseded report parked revives nothing. |
| 4, X7 | The operator's tap publishes the proposed practice into the playbook, and nothing else: no act, no item, no other entry. In short and Figure 6 now say a proposed lesson enters the playbook only when published, not that it goes live. The expiry is the Overlord design's own. |
| 5, X1, X2, X5, X6 | New spec section 8.1, "Open points the plan settles first", one row each with the reviewer's evidence. The body marks each as open where it states it: the `casesDue` change (6.3, now naming both `parseStallDetail` callers and the open-keyed triggers), the plumbing grammar's heredoc, pipe, `&` and substitution forms (6.1), the worker arm's turn boundary and key (2.2), and the durable last-produced fact (6.1). Two red cases added for X2 and X6. |
| 6, minors | Applied: M1 (in G the door accepts `turn-end` with no act; the G paragraph no longer contradicts itself), M3 (one pointer line for R5 to R7, the finding's section reference), the M4 departure wording (the hex mask goes past cycle detection), M5 (the spread rule and its slug dropped; red case restated), M6 (the shadow red case now describes a Stop report arriving twice), and X5's "empty stream" wording. Carried: the rest of M4, to section 4c. |

## 4c. What the build plan must carry

- **The four open points** of spec section 8.1 (X1, X2, X5, X6), each settled red-first before any code of its addition.
- **The hex mask's edges (M4):** whether a run is a whole word or any maximal substring (`test_deadbeef1` against
  `test_cafebabe2`; `feedback`); uppercase; UUID groups of 4; letter-only words such as `defaced`; letter-bearing values
  such as `abc1234` against `abc1235`; and an epoch-millisecond stamp, which is a bare digit run, so "timestamps masked"
  and "digit runs kept" must be ordered for it.
- **The lesson step (X7 remainder):** where a published seeded entry lands on the playbook's ladder (Table 9.7b), the
  length of a proposed entry's expiry, and the weekly feed line's one writer. All are W4b's.
- **The notes door (G carry):** the notes reader holds a uuid, not an `Incarnation`; the door derives one as
  `runWire.ts` and `heldFor.ts` do.
- **Rollback below G (D carry):** an older server reads stored `deny` rows as unmeasured in its reader lane.
- **Census:** every new door named in the spec takes its census class and gate row.

## 5. Findings the ledger may want

- **`operator-class-named-not-read`.** Coordinator clause 24 tells coordinators to raise items "with `operatorClass`",
  and its pin test holds that text, but `ledgersRoutes.ts#parseRaise` does not read the field and `operator_items` has
  no column for it. The ask list design (spec §4) implements it.
- **`reader-lane-reads-unknown-kinds`.** `hookReportStore.ts#readerEventsSince` selects `kind NOT IN ('witness',
  'model-switch')`, so any new stored report kind reaches the readers' lane. Its row-narrowing makes such a read
  unmeasured rather than wrong, but a kind list is safer. Spec §8 (wave G's first change) narrows it.
- **`turn-reply-overloads-empty`.** `ccd/lib/transcript.jq`'s `turn_reply` answers an empty stream both when a turn
  wrote no text and when the turn's opening prompt is not in the tail. Today's one caller sends nothing on empty, so it
  is harmless there. A caller that reports empties (spec §2) needs the two told apart.
- **`release-reason-planned-not-built`.** The Overlord spec's ask released `operator-only` or `cannot-decide` has no
  field in `QuestionReleaseBody`, whose shape is `{kind, fromId, fromUuid}`.

## 6. Proof

- The seven Mermaid blocks parse with an installed copy of the mermaid library (12.1.0) under jsdom.
  - The checker fails a planted broken flowchart and a planted broken state diagram, so a pass means something for both
    kinds.
  - Fix round 1 caught one real error this way: a semicolon in a sequence-diagram message, which ends the line in
    Mermaid. It was replaced with a comma.
  - Fix round 2 changed Figures 2 and 6; all seven parse again.
  - Fix round 3 changed one node label in Figure 6; all seven parse again.
  - The figures are unchecked on the rendered page, because the Docs reader is behind sign-in.
- No code changed, so no test was run locally. The pull request's own checks are the proof for a docs-only change.

## 7. Hook refusals during the wave

- **Round 0, `grep`.** A `grep` run after a `cd` into the Kiro Crew clone, with relative file names, was refused: the
  hook could not resolve the `cd` target, and a deny rule names the secrets directory as a place the `grep` might run.
  The act was not the one the rule guards, so it was redone once with absolute paths, which ran.
- **Fix round 1, `grep` on the Overlord spec.** The first `grep` of the Overlord spec was refused by the graph gate
  ("this tree has a knowledge graph ... no answer from it yet"). One `graphify query` was run, its answer was taken only
  as a lead (the graph is not an ancestor of HEAD), and the `grep` then ran.
