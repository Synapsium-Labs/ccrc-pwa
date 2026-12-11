# Wave 357, renewal follow-ups

Nine small fixes to the renewal lane and its panel, each built red first, in one pull request. A to E were the wave's
brief. F to I and the bound on A were added by the coordinator during the wave. This note records each fix, the
mutants measured against it, the departures from the brief's words, and what the ledger and the spec should learn.

## 1. The fixes

| Fix | What was wrong | What changed | Where |
|---|---|---|---|
| A | A first generation started by a resume read its `resumed-long` row as unmeasured: the resumed reading went through the model-class comparison, which is unmeasured whenever either model is null. | The resumed reading (`startResumed`) is measured from the start row alone. The model-class comparison is its own reading (`startOtherClass`). | `renewalDue.ts`, `generationsLane.ts` |
| A2 | With A, every live generation whose start reads resumed can fall due by `resumed-long` at once, after a deploy. | At most one generation newly fed by `resumed-long` per lane pass (`RESUMED_LONG_FEEDS_PER_PASS`). Another waits with `waitFor: 'resumed-long-bound'` and is fed on a later pass. A `hard-cap` due in the same pass is not held. One log line per pass, only when non-zero, counts the judged generations read resumed with the model class unread, and how many of them are past the threshold. | `renewalFeed.ts#renewalPermit`, `generationsLane.ts` |
| B | One session minted twice in one batch (two starts) was typed the first prompt twice. A first prompt planned for a generation that left `carded` before the act was still typed. The Overlord's first generation was prompted twice: by the designation's own start and by the mint. | The batch keeps one first prompt per session, for its newest start. The act re-reads the generation and types nothing unless it is the live `carded` one. The act types nothing for a session the designation's start prompted within the pending window (`designationPrompted`, recorded by a wrapper around the Overlord's host). | `generationsLane.ts`, `renewalActs.ts`, `overlordStartSteps.ts#recordFirstPrompts`, `server.ts`, `watch.ts`, `renewalWiring.ts` |
| C | ccd writes the hibernated marker before it stops the unit. A marker written after the tick's registry listing and before the process read read as "no marker" beside the old process, so the deadline read a kept conversation. | Within one lane period of the `clearing` deadline, or past it, the gather reads the one registry row again after the process start (`GatherPorts.hibernatedAtAgain`). The deadline is judged from that second read. | `generationsLane.ts#nearClearingDeadline`, `watch.ts` |
| D | The renewed binding compared the row incarnations from the stored uuid's newest generation. A generation on another row between two resumes of the stored uuid was not compared. | Superseded by #4554, absorbed in fix round 1. #4554 deleted `renewedBinding.ts` and its decider test. Its rule, `incarnationRebindPolicy.ts`, compares no span: a binding moves only when its uuid is a proven conversation of an earlier generation of the same session and the same row incarnation as the live one, a conversation another row ever recorded never counts, and a null incarnation proves nothing. So the generation this fix compared can no longer carry a binding. This branch no longer changes the binding. | (none) |
| E | The review carries of the session generation row (review 5512's F2 to F9). | F3: the gauge is spoken once, and the disabled Renew now's reason reaches a screen reader as its description. F4: the read-only line carries no id a button points at. F5: the no-threshold scan reads the three shares too. F6 changes no code: a test pin that an unmeasured row is never hidden by a full one. F2, F7, F8 and F9 are words in `session-generation-row.md`. | `generationWords.ts`, `OverviewDoorsSection.tsx`, `renewal-headroom.test.ts`, `session-generation-row.md` |
| F | The handover door kept the first note per generation. A later walk of the same generation could never store its own note, and its seal read the earlier walk's note as outside its window. | The store replaces a stored note older than the generation's current entry into `checkpointed`, and the door answers `fresh: true`. A resend within the same walk keeps the first note (`fresh: false`). | `continuityStore.ts#putHandover`, `store.ts`, `continuity/routes.ts` |
| G | `checkpointed`'s 60 s was too short for a busy session to write its note. | `STATE_DEADLINE_S.checkpointed` is 180. The budget relation (the four states' sum) moves `RENEWAL_BUDGET_S` from 360 to 480. `handoverInRenewal` still refuses an earlier walk's note; fix round 1's F2 changed how (section 8). | `shared/continuity.ts` |
| H | See section 2. | The handover note is fed only while the session is drained again. The gather reads the drain of a `checkpointed` generation. | `renewalFeed.ts#renewalFeed`, `generationsLane.ts` |
| I | Renew now's recorded words said the session renews "once its turn ends", which read as a claim that an idle session was mid-turn. | The words are "Renew now recorded: the renewal starts once the session is drained." See departure 3. | `pwa/src/lib/refusalWords.ts` |

## 2. Fix H: why the walk whose note came mid-turn did not finish

The walk wrote its note within 34 s, inside the turn the handover ask started. Here is what the code did with it:

1. `draining` read the session drained (no reader running, the turn marker idle) and stepped to `checkpointed`, which mails
   the handover ask.
2. The ask woke the session: mail delivery waits for idle, then starts a turn. The session wrote its note in that turn
   and the turn went on.
3. The next lane pass read the note and fed `handover`, so the generation stepped to `clearing` and the act ran `renew`
   at once.
4. ccd's roll re-measures the session at the act and refuses a working one: exit 3, `session-busy`. The host answers
   `refused`, which is `host-failed` before the first half. So the generation went back to `active` with a hold-off, and
   nothing was renewed.

The red case reproduces those steps through the lane and the acts: the note is written mid-turn, the pass after it reads the
drain held, and the host answers `refused` (`busy`). Before the fix the generation went back to `active`. After it, it waits in
`checkpointed` while the turn runs, takes the note on the first pass that reads it drained, and renews. The deadline still
clears a walk whose session never drains (`checkpointed` → `clearing` without the note, as before).

Not measured: the server's log line for that walk (`try 1: refused (busy)`). This session cannot read the live server's
log or store, so the cause is proven in code and in a test, not in the live record.

These paths were read and ruled out:

- **`checkpointed`'s requirements.** It needs a note written in this walk (F's `since`) or its deadline. The note arrived
  inside the window, so the step happened.
- **`renewOwed`'s retry.** It owes a try only in `clearing` when no call was claimed for it. A `refused` answer moves the
  generation out of `clearing`, so no retry was owed, and none could have finished the walk.
- **The renew act's other refusals.** `capability-missing`, a non-registry id, and a claim that could not be written each log
  their own line, and none depends on a turn. Only ccd's `session-busy` matches a session that had just started a turn.

## 3. Departures

The first two are recorded under call 4546. The third is this wave's own, reported in its wave-done for the coordinator
to rule.

1. **The bound (A2), instead of a store count.** The coordinator asked how many live generations A would make due at
   once. No read door answers that from this session, so no count was taken. The bound keeps a deploy from renewing many
   coordinators in one pass. Only `resumed-long` is bounded: a hard due renews at the session's drain, with no fleet-wide
   bound, and is left as it was.
2. **The report line (A2).** It stands in for the missing count, once per pass and only when non-zero. It counts every
   generation the pass judged whose start reads resumed while its model class is unread, and how many of those stand past
   the `resumed-long` threshold. Those below the threshold are counted too, and so are those the bound does not hold. The
   generations the bound holds show only in the pass's `waits['resumed-long-bound']`.
3. **Fix I's words.** The coordinator's words were "once the session is drained and has written its handover note".
   Renew now is a hard renewal (`TRIGGER_CLASS.operator` is `hard`), and a hard walk steps from `draining` straight to
   `clearing`. It skips `checkpointed` and asks no note, so the words say only "drained".

## 4. Mutants

Each mutant was applied by hand with the file tools, run against the named test, and reverted. Every one went red.

| Row | Mutant | Red in |
|---|---|---|
| A | the resumed reading goes through the model class again | `renewal-resumed-reading`: the first generation's gauge; resumed-long fires just past |
| A2 | the lane never counts a resumed-long feed | `continuity-resumed-long-bound`: three due in one pass; the log line |
| B1 | the per-session key removed (one prompt per generation) | `continuity-renewal-acts`: two starts of one session in one batch |
| B2 | the act's `carded` re-read removed | `continuity-renewal-acts`: a later mint ended it; it left `carded` before the act |
| B3 | the designation check removed | `continuity-renewal-acts`: the designation's own start already prompted it |
| C | the second registry read removed | `continuity-renewal-acts`: a marker written between the listing and the process read |
| D | the span starts at `from` (main's code) | `renewed-binding-decider`: the span starts at the stored uuid's first generation. The file and its decider left with #4554, so this row describes the reviewed tip only. |
| E-F4 | the read-only line speaks its bare text | `session-generation-row`: the read-only line, no button |
| E-F5 | `ceilingShare` restates its 0.6 | `renewal-headroom`: no threshold is restated (only the widened scan kills it) |
| E-F6 | an unmeasured row is skipped once a measured row is full | `renewal-headroom`: unmeasured with its reason, never 0 |
| F1 | the store keeps the first note (`DO NOTHING`, main's code) | `continuity-renewal-acts` and `continuity-notes-route`: both fix F cases |
| F2 | the door passes `since: 0` | `continuity-notes-route`: a later walk stores its own note |
| H1 | the feed takes the note without the drain | the feed set's undrained case; `continuity-renewal-acts`: the note written mid-turn |
| H2 | no drain read for `checkpointed` | `continuity-renewal-acts`: the gather reads the drain of a checkpointed generation |
| G6a | G6 credits no act-held span (the widening deleted) | `sim/generation-day`: seed 114 (`carded lasted 90000 ms`) |
| G6b | the credit not capped at the longest hang | `sim/generation-day`: the act-held span control, a 100 s span |
| G6c | a flat allowance of the longest hang, with or without an act | `sim/generation-day`: both G6 controls (a beat skipped with no act) |

G changes a value, so it has no mutant. The pins in section 5 are its tests.

## 5. Tests that pinned the old `checkpointed` deadline (G)

- `continuity-vocabulary`: the two pins of the deadline and the budget (now 180 and 480).
- `sim/generation-day.test.ts`: the G6 control's timeline (210, 330 and 405 s; the ends at 600 000 and 600 001 ms, the
  crash case at 600 001) and the G10 control (600 001 and 600 000).
- `sim/renewalDeciderSets.ts`: the `checkpointed` row's words.
- `continuity-renewal-acts`: one comment, "full 60 s", now "full deadline".

## 6. For the ledger and the spec (the coordinator's pull request)

- §3.3.11's budget of one renewal: 360 s, six minutes, becomes 480 s, eight minutes.
- M23's target "a renewal inside six minutes" follows it.
- Table 3.3.11a's `checkpointed` row: 60 becomes 180. Since fix H, a note is taken only once the session is drained again.
- Table 3.3.11a's `clearing` row: fix C's second read is written into it in this pull request.
- G6's text in the spec names the act-held span (call 4573), on the coordinator's next ledger pull request.

## 7. Found on the way

- **The simulation.** On main with A alone, the generation-day simulation failed G6 on seed 140 ("`carded` lasted
  90 000 ms, past its 45 s and one lane period"). The simulation's rows carry `model: null`, so `resumed-long` never fired
  there on main. With A it fires, and the day changes. A hung Overlord renew (a hang, then a retry) kept one act round
  running across the beat that would judge a `carded` deadline, and the simulation skips a beat while acts run, as the
  lane serialises them. With A2 and G the full run was green, seed 140 included. Fix H shifted the day again, and seed
  114 reached the same window. The window is older than this wave, and main's seeds never reached it.
- **G6 widened (call 4573, option a; call 4620).** The simulation now writes a line when the acts start and one when they
  end. G6 widens a state's bound by the part of each act-held span that lies past its deadline, and counts each span's part
  only up to the host's longest hang (`HANG_MAX_S`, 40 s, the bound the scenario draws its hang from). The parts of several
  spans add up. Fix round 1 (F1) made the credit the part past the deadline: before it, a span that reached past the
  deadline counted whole. Two controls stay red: a beat skipped with
  no act running, and a span longer than the longest hang. There are no known-failing seeds, and the full sweep is green.
  The renewal budget's half of G6 is unchanged. The live lane has the same property: a hung host act delays every deadline
  judged after it. That is the coordinator's follow-up, which measures the live renew call's bound and decides whether
  deadline judgement needs separating from the acts.
- **A slip.** The `putHandover` signature in `server/src/coord/store.ts` was edited with a stream editor, not the file
  tools. The edit is one parameter and is in the diff.
- **An environmental failure.** The mutation-floors baseline fails for `pwa/src/face/mood.ts` with
  `Cannot find package '@overlord/ui'` in the test box's checkout. It is unrelated to this change.

## 8. Fix round 1 (review 5592)

The review found eight things. The coordinator ruled every one a fix. Each code fix below was built red first: its new case
failed on the reviewed code and passes now.

| Finding | What changed | Where |
|---|---|---|
| F1 | G6 credits only the part of an act-held span past the state's deadline, each span's part capped at `HANG_MAX_S` (call 4620). The carded control's bound moves from 115 s to 100 s. A two-span case pins that the capped parts add up, as ruled. | `sim/generationDay.ts`, `sim/generation-day.test.ts` |
| F2 | The seal no longer drops a note written in this walk when the deadline beat that left `checkpointed` came late. Its window opens after the generation's newest earlier renewal episode, not at a fixed span before its own (departure 4). | `renewalFeed.ts#handoverInRenewal`, `renewalActs.ts` (seal), `continuityStore.ts#renewEpisodeBefore`, `store.ts`, `ports.ts` |
| F3 | The doors' first-prompt record is bound to one generation: the first generation that asks after the door's prompt, inside the window. A renewal that ends the door's generation inside 300 s has its first prompt typed. | `overlordStartSteps.ts#recordFirstPrompts`, `renewalActs.ts`, `overlordRoutes.ts` |
| F4 | The act's re-read tells `gone` from `unread`. On an unreadable store the first prompt is skipped, logged with the read's own detail and counted failed. The hold-off act and the renew answer's feed also log the read failure as itself, each counted failed. The degraded item's stay takes both the same on purpose: the stay only keys the process memo, and the item rows are asked anyway. | `renewalActs.ts` |
| F5 | `handoverSince`'s comment says fix F replaces an earlier walk's note, and that a later walk that writes none still holds it. | `renewalFeed.ts` |
| F6 | Fix E's row in section 1 names the labels the code carries. | this note |
| F7 | Departure 2 describes the log line as the code counts it. | this note |
| F8a | A fifth fixture session, resumed and below the threshold, pins the line's second count. | `continuity-resumed-long-bound.test.ts` |
| F8b | Not made red, because it cannot be. See the list after the table. | |
| F8c | Fix H gets an end-to-end case that takes its readings from the real gather, with only the drain port scripted. | `continuity-renewal-acts.test.ts` |
| F8d | `overlordLanePortOf` carries the doors' record to the acts unchanged. The case reaches it without a host harness. The rest of the wiring is checked by reading: `server.ts` builds the record and hands its `prompted` to the port's deps, `watch.ts` passes `lane?.designationPrompted` to `renewalActsOf`, and `renewalWiring.ts` puts it on the acts' deps. | `overlord-lane-port.test.ts` |

- **F8b cannot go red under mutant F1.** Mutant F1 keeps the first note: the store's write becomes `DO NOTHING` on a
  conflict. The case "a later walk that writes no note seals none" writes one note only, in the first walk, so the
  second walk never reaches the write the mutant changes. Both stores hold the same row. The case guards the seal's window,
  and the mutant changes the door's replacement. The fix F wedge case and the notes-route case are red under that mutant.
- **Departure 4 (F2): the window opens at the earlier renewal, not at this walk's `checkpointed` entry.** The ruling
  (call 4621) asked for the window to open at the walk's own entry into `checkpointed`, which is `handoverSince`'s input. A
  generation in `clearing` does not keep that time: `enteredAt` moves on to the `clearing` entry, and no column holds the
  earlier one. The seal runs again before every retry in later passes, so the lane's knowledge at the step does not reach it.
  Storing the time would take a schema slot. So the window opens after the generation's newest earlier renewal episode,
  read from `continuity_renew_calls`. That is the time an earlier walk entered `clearing`. A note can be written only in
  `checkpointed`, so an earlier walk's note is older than its own episode. This walk entered `checkpointed` after that
  episode, so every note it writes is newer than the episode, however late its deadline beat comes. The ruling's property,
  that no note of this walk is dropped, holds without bound.
  The coordinator accepted this form and asked for no column (call 4627).
- **What stands (F2).** An earlier walk that wrote a note and then ended without claiming a renew call leaves no episode.
  It might have been disarmed in `checkpointed`, refused at the Overlord's write-set step on every try, or have reached its
  `clearing` deadline before a claim. If the next walk then writes no note, its seal takes that earlier note. Before this
  round, a fixed window refused such a note when it was older than 210 s. The case "departure 4 (call 4627), the residual
  pinned" in `continuity-renewal-acts` asserts today's answer: a walk disarmed in `checkpointed` after its note, then a
  walk with no note, seals the earlier note. A change to that answer goes red there; mutant F24, which seals no note
  without an earlier episode, turns it red.
- **The residual's measured width (review 5622's F1; call 4671, big, amending call 4627).** The residual is wider than
  "the next walk". A walk that claims no renew call writes no episode, so the seal's earlier episode stays absent, or
  stays at an older one, however many such walks pass. A note from walk 1 that claimed nothing is still sealed by walk 3
  when walk 2 wrote no note and claimed nothing either. Nothing ages the note while the generation lives: before fix
  round 1 a fixed window refused one older than 210 s. The same holds when the earlier episode is not absent but older
  than the note: an unclaimed walk after an older claimed one (only the no-episode shape has a case). A note written
  while the lane is in shadow reaches it too: the notes door accepts one whenever the effective state reads
  `checkpointed`, though the handover ask is never sent in shadow (reachable, improbable, no case). Hard walks are not
  affected: they skip `checkpointed` and the checkpoint drops the handover for a hard trigger. In every shape the seal
  takes the session's own older note; it never drops a note written in this walk. Call 4671 accepted this width as a
  known limit; the stored `checkpointed` entry below closes it.
- **The follow-up that would close it (calls 4627 and 4671; ticket `renewal-checkpointed-entry-column`).** A stored
  `checkpointed` entry: a column on the generation row that the step into `checkpointed` writes and the seal reads as
  its window's start. It takes a schema slot. It closes every shape of the residual above. **Closed by #4687** (overlord
  wave 358, run 5662; note `renewal-checkpointed-entry-column`): the column is `continuity_generations.checkpointedAt`,
  migration 170. A walk that entered `checkpointed` before that migration still reads the episode form above. One walked
  on an older build after a rollback below it writes no entry, so an earlier walk's stored entry, where one stands,
  opens its window, wider than the walk: it can take that walk's note and never drops one of its own (review 5673's A-3,
  accepted as disclosed, call 4802). With no entry standing, it reads the episode form.
- **What stands (F3).** The door cannot name the generation its start mints, because the start is reported later, by the
  hook. So the record binds to the first generation that asks. If the lane's first prompt for the door's generation ran
  before the door's line was sent, the record is bound to the next generation that asks inside the window. That generation
  then goes without its first prompt, and its re-nudge at `carded`'s nudge point remains.
  A second cause leads to the same outcome (review 5622's F4): the record binds to the first generation that asks, and the act
  asks only after its re-read passes. If the door's own generation's act returns early (an unreadable store, a generation
  gone or no longer `carded`), the record stays unbound, and the next generation inside the window binds it. The
  fallback is the same re-nudge. The reverse (an earlier generation binds and the door's own is prompted twice) cannot
  happen: Create makes a new session id and Restart refuses a live body.

- **Main absorbed once (the conflict trigger).** Before the push, the probe of `origin/HEAD` answered a conflict, so main was
  merged once. Main's #4554 had deleted `renewedBinding.ts` and its decider test, which fix D changed, and both deletions were
  taken (fix D's row above). The lane port census took both new members, `renewEpisodeBefore` and main's
  `retryGoLiveRebind`. The watcher's gather call kept fix C's clock argument, followed by main's incarnation reads. The
  binding's task note took main's text, which describes the new rule.

### Mutants of fix round 1

| Row | Mutant | Red in |
|---|---|---|
| R1-F1 | the whole span counted, as before the round | `sim/generation-day`: the carded control at 100 001 ms |
| R1-F1b | the part past the deadline uncapped | `sim/generation-day`: the act-held span control (a 100 s span) |
| R1-F1c | a flat allowance of the longest hang | `sim/generation-day`: both G6 controls |
| R1-F2 | the reviewed seal window (210 s before the episode) | `continuity-renewal-acts`: the F2 case (the note dropped) |
| R1-F2b | F10, F11 and F24 in the feed's decider set: any note, a note at the earlier episode itself, none without an earlier episode | `sim/mutation-floors` (`renewalFeed`), killed by the decider set's window case |
| R1-D4 | no earlier episode seals no note (F24, applied to the source) | `continuity-renewal-acts`: the residual pinned, and the F2 case |
| R1-F3 | the record answers yes for any generation of the session | `continuity-renewal-acts`: the F3 case and the record's case |
| R1-F4 | an unreadable store read as a gone generation | `continuity-renewal-acts`: the F4 case |
| R1-F8a | the past-threshold count incremented for every resumed generation | `continuity-resumed-long-bound`: the below-threshold case |
| R1-F8c | no drain read for `checkpointed` (mutant H2) | `continuity-renewal-acts`: the new end-to-end case and the gather case |
| R1-F8d | the port drops the doors' record | `overlord-lane-port`: the first-prompt case |
