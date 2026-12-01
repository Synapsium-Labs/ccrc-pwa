# Collaboration design (wave 293): task note

The task note of Overlord wave 293: a design, docs only, for five server-side collaboration additions taken from a study
of the open-source Kiro Crew. The spec is
[`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md). This note
records:

- what was read and what `main` holds;
- every departure from Kiro Crew and from the brief, by slug;
- what fix round 1 changed, finding by finding;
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

## 2. What `main` holds, per addition (measured by reading the code, not a live box)

| Addition | Today on `main` |
|---|---|
| Turn-end report | The turn marker records a turn's state and times, never its text. Only the Overlord's designated session has its reply read at Stop, and that arm excludes children. A worker that ends a turn with no `wave-done` reaches its coordinator only through the stall ladder: about 3 to 5 hours at the default levels. |
| Work state | Coordinators and the Overlord keep continuity notes (a `thread` note carries the next step), a handover note and a checkpoint across renewals. Nothing holds a phase or tried-and-rejected. No role gets a state back after a compaction. A child gets no per-session context and cannot write a run-keyed note: only the run's claimant (its coordinator) can. |
| Ask list | `OVERLORD_CLASSES` O1 to O6 are a typed vocabulary. O1 to O4 are D-8126; O5 and O6 were approved with that spec. Neither asks nor items carry a class, clause 24's `operatorClass` is not read by the item door, and no "not an ask" list exists. |
| Adaptive cap | One fleet-wide cap, your override or derived from the machine's size (D-8920), which no live signal moves. PSI gates wakes only, and provider errors feed nudges only. The server reads each session's last end (cause `oom` included) as `FleetSession.lastEnd`, but not as congestion. The test queue is invisible to the server. Resume exemptions hold only while the `cap-counts-working` row is live, and D-8793 is unconfirmed. |
| Detectors | The quiet clock restarts on any inbound run mail, and a nudge-opened turn that only reads the mail resets it again. No error is fingerprinted. The practice cases lane is in shadow with one writer (stall arms); its `refusal` and `health` rows wait for W4b by plan. Hook denies are not durable. A red check is a word plus a check-set fingerprint, with no per-check name. |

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
- **`hold-newest-turn`.** Kiro Crew keeps one pending report per worker in memory and delivers it once. The spec does the
  same durably: one observation per turn end, one mail waiting per worker, and the newest held turn sent once the waiting
  one is read (C2).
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
- **`recurrence-spread-rule-added`.** The practice cases lane opens a case at 3 occurrences in 14 days or in 2
  programmes. The spec adds Kiro Crew's spread rule (two or more sessions, or two or more UTC days).
- **`ask-cases-mapped-onto-o-classes`.** Kiro Crew's five ask cases (a) to (e) are mapped onto the existing O classes
  rather than kept as a second list: (a) O4, (b) O2, (c) O1 widened, and (d) and (e) as two new classes, O7 and O8, which
  wait on the operator (C7). Kiro Crew's "act on a clear best option" joins the not-an-ask list as N8.

**From the brief:**

- **`hook-edits-in-one-groundwork-pr`.** The brief asks which additions can build in parallel. Every addition except the
  ask list and the adaptive cap edits the session hook, so the spec puts every hook edit in one groundwork pull request
  (G) and runs the two hook-free pieces beside it (C12).
- **`lesson-through-the-playbook`.** The brief asks for a detector that "drafts a lesson for the operator's yes". The
  Overlord spec already owns that path: a case, the Overlord's blameless review, `propose-practice`, and a playbook entry
  with the operator's tick (§9.7, §10.5, W4b). The spec feeds it and adds no drafter. The yes is the playbook's tick, given
  to the operator in either direction for these triggers (C14). Until W4b, cases are shadow only.

The first draft's `loop-three-from-the-brief` was wrong and is withdrawn: Kiro Crew's `taskrunner.md` "Cycle Detection"
already has the three-in-a-row rule.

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

## 5. Findings the ledger may want

- **`operator-class-named-not-read`.** Coordinator clause 24 tells coordinators to raise items "with `operatorClass`",
  and its pin test holds that text, but `ledgersRoutes.ts#parseRaise` does not read the field and `operator_items` has
  no column for it. The ask list design (spec §4) implements it.
- **`reader-lane-reads-unknown-kinds`.** `hookReportStore.ts#readerEventsSince` selects `kind NOT IN ('witness',
  'model-switch')`, so any new stored report kind reaches the readers' lane. Its row-narrowing makes such a read
  unmeasured rather than wrong, but a kind list is safer. Spec §6.3 names it.
- **`release-reason-planned-not-built`.** The Overlord spec's ask released `operator-only` or `cannot-decide` has no
  field in `QuestionReleaseBody`, whose shape is `{kind, fromId, fromUuid}`.

## 6. Proof

- The seven Mermaid blocks parse with an installed copy of the mermaid library (12.1.0) under jsdom.
  - The checker fails a planted broken flowchart and a planted broken state diagram, so a pass means something for both
    kinds.
  - Fix round 1 caught one real error this way: a semicolon in a sequence-diagram message, which ends the line in
    Mermaid. It was replaced with a comma.
  - The figures are unchecked on the rendered page, because the Docs reader is behind sign-in.
- No code changed, so no test was run locally. The pull request's own checks are the proof for a docs-only change.

## 7. Hook refusals during the wave

- **Round 0, `grep`.** A `grep` run after a `cd` into the Kiro Crew clone, with relative file names, was refused: the
  hook could not resolve the `cd` target, and a deny rule names the secrets directory as a place the `grep` might run.
  The act was not the one the rule guards, so it was redone once with absolute paths, which ran.
- **Fix round 1, `grep` on the Overlord spec.** The first `grep` of the Overlord spec was refused by the graph gate
  ("this tree has a knowledge graph ... no answer from it yet"). One `graphify query` was run, its answer was taken only
  as a lead (the graph is not an ancestor of HEAD), and the `grep` then ran.
