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
| D | The renewed binding compared the row incarnations from the stored uuid's newest generation. A generation on another row between two resumes of the stored uuid was not compared. | The compared span starts at the stored uuid's first generation. | `renewedBinding.ts` |
| E | The review carries of the session generation row (review 5512's F2, F4 to F9). | F4: the read-only line speaks the gauge once. F5: the no-threshold scan reads the three shares too. F6: an unmeasured row is never hidden by a full one. The disabled Renew now's reason reaches a screen reader. F2, F7, F8 and F9 are words in `session-generation-row.md`. | `generationWords.ts`, `OverviewDoorsSection.tsx`, `renewal-headroom.test.ts`, `session-generation-row.md` |
| F | The handover door kept the first note per generation. A later walk of the same generation could never store its own note, and its seal read the earlier walk's note as outside its window. | The store replaces a stored note older than the generation's current entry into `checkpointed`, and the door answers `fresh: true`. A resend within the same walk keeps the first note (`fresh: false`). | `continuityStore.ts#putHandover`, `store.ts`, `continuity/routes.ts` |
| G | `checkpointed`'s 60 s was too short for a busy session to write its note. | `STATE_DEADLINE_S.checkpointed` is 180. The budget relation (the four states' sum) moves `RENEWAL_BUDGET_S` from 360 to 480. `handoverInRenewal` still refuses an earlier walk's note: its window is `checkpointed` and one lane period. | `shared/continuity.ts` |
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
2. **The report line (A2).** It stands in for the missing count. It counts what the bound would otherwise hide, once per
   pass and only when non-zero.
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
| D | the span starts at `from` (main's code) | `renewed-binding-decider`: the span starts at the stored uuid's first generation |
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
- **G6 widened (call 4573, option a).** The simulation now writes a line when the acts start and one when they end. G6
  widens a state's bound by each act-held span that reaches past its deadline, and counts each span only up to the host's
  longest hang (`HANG_MAX_S`, 40 s, the bound the scenario draws its hang from). Two controls stay red: a beat skipped with
  no act running, and a span longer than the longest hang. There are no known-failing seeds, and the full sweep is green.
  The renewal budget's half of G6 is unchanged. The live lane has the same property: a hung host act delays every deadline
  judged after it. That is the coordinator's follow-up, which measures the live renew call's bound and decides whether
  deadline judgement needs separating from the acts.
- **A slip.** The `putHandover` signature in `server/src/coord/store.ts` was edited with a stream editor, not the file
  tools. The edit is one parameter and is in the diff.
- **An environmental failure.** The mutation-floors baseline fails for `pwa/src/face/mood.ts` with
  `Cannot find package '@overlord/ui'` in the test box's checkout. It is unrelated to this change.
