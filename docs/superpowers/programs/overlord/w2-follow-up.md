# W2 follow-up: task note

The task note of the W2 piece "Follow-up": plan
[`w2-follow-up.md`](../../plans/2026-11-16-overlord-w2/w2-follow-up.md) Tasks 1 to 6, one pull request built in two stages.
It records what Step 0 measured on `main`, what was built, every departure by slug, the mutation rows, and the known limits.
The coordinator folds it into the programme ledger; this pull request edits no plan, spec or ledger.

This is the server's own clock on its own requests, kept in the coordination database and read by a server lane: it adds no
dependence on the coding harness.

## 1. Step 0: what `main` held

### 1.1 Stage 1 (Tasks 1 and 2), measured at `2912d2bfe2` (2026-11-28)

| Plan says | `main` holds | What this piece does |
|---|---|---|
| `REQUEST_MOVE_REASONS` gains `two-silent-nudges` and `due-unarmed` (Task 1) | Both are rows of `REQUEST_MOVE_REASON_MAP` already, on the move `needs-you` (request record A copied them from this plan) | Nothing to add; the vocabulary test pins them |
| `FOLLOW_UP_REASON_MAP`, `FollowUpReason`, `FOLLOW_UP_REASONS` and the five constants | None of them | Added beside `REQUEST_MOVE_REASONS` and `REQUEST_NEXT_MOVE_MS` |
| `server/src/coord/followUp.ts` | Absent; no `followUpDue`, `followUpStreak`, `nextFollowUpAt` or `spreadAfterBoot` anywhere | New file |
| The rung's four words | `shared/overlord-ladder.ts#Rung` (`off`, `chat`, `advise`, `full`) | The decider takes its rung as `Rung`, not a restated union |
| `LadderRead` | `server/src/coord/overlordLadderRead.ts#LadderRead`, `measured` with `effective` or `unmeasured` with `why` | The decider reads its own narrow `Read<Rung>`; the gatherer (stage 2) maps the ladder read onto it |
| The time-port census | `coord/followUp.ts` is not in a family (`coord/` is not one, and the name does not start with `overlord`) | Joins `TIME_PORT_FILES` by name (a packet: the file is held) |
| The floors registry | `REQUEST_MUTANT_SETS` and its eight deciders at floor 1 | `FOLLOW_UP_MUTANT_SETS` and its keys at floor 1, four at stage 1 and five since fix round 1 added `rungStampFrom` (a packet each time: both files are held) |

### 1.2 For stage 2, as seen at `2912d2bfe2` (re-measured after the merge of `main`)

| Plan says | `main` holds |
|---|---|
| The lane table, 46 rows (Table 2) | 67 rows, every one `mono` (`lane-schedule.test.ts`, "67 of 67") |
| The migration slot | 137 migrations; this piece takes the first free slot measured on the merged tree |
| `CoordStore.runsForRequest` (request ids A, #3656) | Not on `main` yet |
| `lastNewsAt` | A column of `overlord_requests` already (request record A); its writer is request ids A's |
| The act rule | `server/src/coord/store.ts`, the private `lastActReader`, behind `driftOpenRuns` and `runLastMoves` |

### 1.3 Stage 2 (Tasks 3 to 6), re-measured after stage 2's merge of `main` at `34a9b44e33` (fix round 1 merged `main` again, at `a67a0f3ab7`)

| Plan says | The merged tree holds | What this piece does |
|---|---|---|
| The migration slot | 138 migrations (`MIGRATIONS.length`, positional) | Entry 139 at stage 2; fix round 1's one merge of `main` at `a67a0f3ab7`, after #3709 took 139, moved it to 140 (`main` holds 139 migrations there) |
| The lane table | 67 rows, every one `mono` | One row, `followUps` (a minute, `mono`), after the quiz row: 68 |
| `CoordStore.runsForRequest` | On `main` (request ids A, #3656); it throws on a run it cannot read | The gatherer reads it, once per input |
| The act rule | Still private (`lastActReader`) | One public delegate, `runLastActAt`, beside it |
| The ladder's condition inputs | Composed in `server.ts`, behind `deps.ladderInputs ?? …` | Composed once in `index.ts` into `deps.ladderInputs`, read by the doors and the lane alike |

## 2. What was built

### 2.1 Stage 1: Tasks 1 and 2

- **L0, `shared/overlordRequests.ts` (Task 1).** `FOLLOW_UP_REASON_MAP` (each reason with a line of what it means), its type,
  list and guard `isFollowUpReason`, in Table 3's order; `REQUEST_NEWS_EVERY_MS`, `FOLLOW_UP_BOOT_GRACE_MS`,
  `FOLLOW_UP_BOOT_STEP_MS`, `FOLLOW_UP_SILENT_LIMIT` and `FOLLOW_UP_RUNG_HOLD_PASSES`. It still imports nothing new. The
  file is request ids A's (#3656) until its merge: a packet went first and its holder said yes; it merges with that pull
  request's own change without a hand (its holder measured the three-way merge).
- **L1, `server/src/coord/followUp.ts` (Task 2).** `followUpDue` (Table 3, first match, total), `followUpStreak` (FU6),
  `nextFollowUpAt` (FU5) and `spreadAfterBoot` (FU9). Pure: no `node:*`, no clock; the pass's wall time and the boot's are
  arguments. It joins the time-port census by name.
- **The oracle discipline.** `server/test/followUpCases.ts` and `follow-up-policy.test.ts` were written by a subagent that was
  given the plan and a contract written from its tables, and did not open the decider. Its oracle spells Table 3 row by row;
  the sweep is 97,200 combinations (the plan's list, plus an open run that never acted), and the four properties of §4 run
  over the same sweep. All 102 cases passed on the decider's first run.
- **The census line.** The coordination directory's kebab-token census reds on the decider's words (measured: `not-routed`).
  `isFollowUpKebab` admits the four action kinds and L0's seven reasons, and the census gains one guard line, by a packet to
  its holder (done tests B1) and its yes, placed where that holder asked.

### 2.2 Stage 2: Tasks 3 to 6

- **Task 3, the migration and the writer.** `server/src/coord/schema.ts` entry 142 (139 until fix round 1's merge, 140 until the first landing merge, 141 until
  #3795 landed first): `followedUpAt`, `followUpReason`,
  `newsResets`, `newsSeenAt`, `movedAt` and `rungUnmeasuredSince` on `overlord_requests`, all nullable, nothing else. The
  version pins (`coord-db.test.ts`) read 142 and both undo lists (`run-close-switch.test.ts`, `limit-samples-store.test.ts`)
  drop the six columns first, then the witness checks' operation key (141), then the act journal's two tables (140). `recordFollowUpInTx` in `coord/overlordRequestStore.ts` is the one bookkeeping writer: one
  fixed `UPDATE` of the eight columns it owns, each from the caller's value or the stored one, keyed on the row as read
  (`WHERE id = ? AND followUpAt IS ? AND nudges = ? AND revision = ?`). It raises no `revision` and stamps no sequence line.
  It refuses to unclock a clocked state (`unclocks-a-clocked-state`, I12), and it never clears `followedUpAt`, which travels
  with its reason. Cases: `follow-up-store.test.ts`, among them "recordFollowUpInTx: followedUpAt is written on every
  follow-up and never reset" (red if a follow-up leaves it unwritten or any input clears it) and the three restart-key terms.
  The writers map (`writers-map.test.ts`, the follow-up columns case) and the row-revisions census (a bookkeeping row and a
  raise case) name it.
- **Task 4, the gatherer.** `server/src/coord/followUpFacts.ts`: every open request with a clock, with its decider inputs.
  Each input is read in its own `try`, so a throw is that input's `unmeasured` with its reason. A run is passed with its
  newest act, or its `openedAt` when it has none (`follow-up-facts.test.ts`, "an open run with no act is sent with its
  opening time, never null"). Movement is a state- or owner-changing move by any actor, or a linked run's newest act through
  `runLastActAt`, never a raw `run_events` row, so a stall rung the watch records never resets the streak it escalates.
- **Task 5, the lane.** `server/src/coord/followUpLane.ts`: one transaction per request; a follow-up, a hold and a re-time
  go through `recordFollowUpInTx`, and the move to `needs-you` through `planRequestMoveInTx` then `applyRequestMoveInTx`, with
  no act. It sends no mail and raises no item. Its row in `LANE_SCHEDULE`, `followUps`, is its own (a minute, `mono`), never
  the timers row. The lane's runner, `followUpRunner`, which `watch.ts` holds, runs the boot pass once (FU9), marked done only
  after that pass returns (fix round 1, F5), then the pass. The coordinator's live word is its row's standing in the current
  listing, read through `rowStanding` (fix rounds 1 and 2, below). The port is the typed
  `followUps` field in `deps.ts`, composed in `index.ts`. Cases: `follow-up-lane.test.ts` and `lane-schedule.test.ts` (68 rows at stage 2; 70 since the landing merge, with act journal A's and done tests B's lanes).
- **Task 6, the words.** One paragraph, "Follow-ups", in `ccd/overlord-skill/references/routing.md`, and one row of the
  spec's Table 11.5b for `REQUEST_NEWS_EVERY_MS` (by a packet to its holder and its yes). No other spec line.
- **Packets.** Eight holders were sent a unified diff, and each said yes before its edit: the migration's four files, the
  request store and `store.ts`, the writers map, `watch.ts`, `index.ts`, the time-port list, the spec, and (after the census
  run measured it red) the sequence stamp census, where `recordFollowUpInTx` joins the request kind's writers that stamp
  nothing. Each was applied with the Edit tool and compared byte for byte with its packet.
- **The coord ring's handle holders.** `core-vocab.test.ts` lists the files of `server/src/coord/` that may name the database
  handle; the lane joins it in the invariant lane's idiom (`import type`, the handle carried by its port from the root).

### 2.3 Fix round 1 (review 4305, ruled by the coordinator)

- **F1.** Stands as built; ledgered below as `movement-counts-a-move-that-may-set-the-owner`.
- **F2.** `follow-up-store.test.ts`, "a child that opened between the read and the write cleared ONLY the parent's clock: the
  write answers moved (the clock term)": the parent-clock setter's path, so the restart key's clock term has a case of its own.
- **F3, F8.** The owner coordinator reads dead only when its presence is `dead`. An asleep coordinator is woken by mail and reads
  as an alive one does; a presence of `unknown`, one the listing does not say, a tick with no current listing and an id with no
  row are the input's unmeasured word. `watch.ts` hands the lane `liveWordOfListing(currentFleetListing())`, the accessor the
  board's route hands over, never the kept last fleet. No new reason word. Cases in `follow-up-facts.test.ts`, by name: "dead",
  "asleep", "unknown", "no current listing", the unsaid presence and the missing row. The listing's type declares the presence
  property rather than picking it by its quoted name, so the W7 census of carried presence words stays at 20 (measured red at 21
  first, on the census run). The compare with `dead` was a new reader for the hibernation census, which gained its row
  (`consults`: the presence word already reads a hibernated row `asleep`); the pull request's fast run measured it red first.
  Fix round 2 replaced the compare with `rowStanding`, and the row went with it (section 2.4).
- **F4, F6.** The stamp rule is `rungStampFrom` in `followUp.ts` (L1): a measured rung clears the unreadable ladder's stamp, and
  so does movement that reset the streak; otherwise it stays. The lane reads it once per request and writes only what changed, so
  its header sentence is true again. Cases: `follow-up-policy.test.ts`'s `rungStampFrom` block, and the lane's "F4: parked on an
  unreadable ladder, moved back out" (the stamp stays while parked, the movement clears it, and a new hold counts from its own
  pass). One mutant set at floor 1, three mutants.
- **F5.** `followUpRunner` in the lane marks the boot done only after the boot pass returns; `watch.ts` holds the runner. Case:
  "F5: the runner marks the boot done only after its pass returns".
- **F7.** The lane's header says the move to `needs-you` re-checks the revision only, and why one synchronous pass makes that
  enough today. The move input is not widened.
- **F9.** The Task 4 interface departures are ledgered below. Both comments that called the follow-up writer the third writer of
  the clock now say one of four (a packet to the store's holder).
- **F10.** Section 2.2 now says eight columns.
- **Not built, by ruling:** the list of skipped inputs and the evidence text on the move to `needs-you`. No column can carry
  them; a ticket carries them for the band that shows follow-ups.
- **Packets.** `watch.ts` (overlaps B), the store's two comments (request ids B) and the floors key (done tests B), each with a
  yes before the edit, each applied with the Edit tool and checked against its packet.

### 2.4 Fix round 2 (review 4334, ruled by the coordinator)

- **F1.** The coordinator-dead input reads `rowStanding` (`sessionReading.ts`), never the presence itself. The live word port hands
  over the facts that rule reads, the row's presence, lifecycle and unmeasured identity fields, and the listing's type declares
  them through `RowStandingFacts`. Gone reads dead, here and asleep read not dead, and doubt reads this input's unmeasured word,
  with a reason in words and counts (the row's presence, its lifecycle and how many identity fields are unmeasured). New cases
  in `follow-up-facts.test.ts`:
  - presence dead with an unmeasured identity field reads unmeasured;
  - alive with lifecycle restarting reads unmeasured;
  - unknown over an unmeasurable lifecycle reads dead, because `rowStanding` rules that row gone.
  The six cases from fix round 1 keep their answers. The `unknown` and unsaid cases keep `unmeasured`, but with the doubt
  reason now, and the unsaid case asserts that reason, not only its kind (F4). The departure is renamed
  `the-live-word-is-the-standing`.
- **The hibernation census.** Its fix round 1 row for `followUpFacts.ts` is gone. With no compare against `dead` left, the
  derived list counts nothing in that file, and the census file is as `main` has it. `rowStanding`'s own switch is not one of
  the census's sources.
- **F2.** The watcher's wiring has a red test. The watcher case opens a run for its request, so the live port is asked of its
  coordinator. The watcher's current listing says dead while the fleet it keeps from an older tick says alive. A second case
  lists the coordinator alive. Section 4 has the mutants.
- **F3.** The gatherer's header says what the file still does: the reads and their `unmeasured` words, which moves are movement,
  which runs are open, the stall count, and the mapping of the standing onto the dead input. The rule itself is `rowStanding`'s.
- **F4.** The stale lines above are fixed: five floor keys, two merges of `main`, and the lane's runner runs the boot pass.
  The pull request's body is fixed too.
- **The merge.** None. The probe against `main` at `00c22730f0` was clean, and `main` holds 139 migrations, so this piece's
  entry stays 140.

### 2.5 The landing merge (the coordinator's GO, after #3765 and #3700)

- **One merge** of `main` at `64fdbe6e92`. Eleven files conflicted, all keep-both. The migration moves to 141, after the act
  journal's 140. The pins and both undo lists are re-derived from the merged tree: version 141, fifteen later migrations and
  sixteen replayed, and 54 through 141. The lanes are 70 of 70 `mono`.
- **The writers map** names `applyMoveRowInTx`, done tests B's row writer, for the move's `followUpAt`.
- **The held files**, by one packet to their holder (Kit W1) and its yes: `schema.ts`, `watch.ts`, `coord-db.test.ts`,
  `limit-samples-store.test.ts` and `run-close-switch.test.ts`. Each was applied with the Edit tool and checked byte-equal to
  the packet's resolution.

### 2.6 The ejections and the merges after them

- **Ejected at `70c1b05200`** (#3792, home requests A): one merge. The mail routes census keeps the next-step and spend guards
  beside the follow-up's, and the floors keep every key of both sides. The migration stayed 141.
- **Ejected at `98dac8ecd2`** (#3781, request ids B), then a change of order: act rows A part two (#3795) landed first, at 141.
- **One merge** of `main` at `40168e4b68`. Six files conflicted, all keep-both. The migration moves to 142, after #3795's
  141. The pins and both undo lists are re-derived from the merged tree: version 142, sixteen later migrations and seventeen
  replayed, and 54 through 142. The lanes stay 70 of 70 `mono`. The mail routes census keeps #3781's mail-fetch guard and
  words, and the floors runner keeps #3795's op-key set beside the follow-up's.
- **The held files**, by one packet to Kit W1 and its yes: `schema.ts`, `coord-db.test.ts`, `limit-samples-store.test.ts`
  and `run-close-switch.test.ts`, each applied with the Edit tool and checked byte-equal to the packet's resolution.
- **One merge** of `main` at `1881624caf`, after the coordinator's request doors (#3778) landed. Six files conflicted, all
  keep-both: the request store's header (#3778's words, then the follow-up writer's sentence), the mail routes census (the
  request-answer guard beside the follow-up's), the floors' keys and sets, request-move-callers (the follow-up lane's row beside
  the doors' row and carve-out) and time-ports. The migration stays 142 and the lanes 70: #3778 adds neither.

## 3. Departures

Each is a departure from the plan's text, by slug.

- **`next-follow-up-at-is-null-off-the-clock`.** The plan types `nextFollowUpAt` as `number`. It answers `number | null`:
  null for an unclocked or terminal state, as request record A's `followUpAfterMove` answers there, so a caller can never
  stamp a clock on a state I12 keeps unclocked.
- **`follow-up-skipped-is-what-was-reached`.** Table 3 says rows 8, 9, 11 and 12 "skip when their input is unmeasured, and
  the follow-up lists the skipped inputs". The decider lists, in reading order, each unmeasured owner input it reached before
  the matching row (first match: a row after the match is never read), each input once. `skipped` is typed as the three input
  names, not `string`.
- **`an-open-run-that-never-acted-is-quiet`.** Row 11 reads "a linked run is open and its newest act is older than the state's
  interval", and the store's act rule answers null for a run with no act (`lastActReader`: "or null when there is none"). A
  run with no act has done nothing inside any window, so the decider reads it as quiet. Reading it as active would let a run
  opened and never touched hide the specific reason behind `no-news`. Either way only the reason changes, never the action's
  kind (row 13 is a follow-up too), so the first property of §4 holds. One limit, measured on `main`: opening a run writes no
  `run_events` row (the insert in `CoordStore`'s open path writes none), so a run opened a minute ago also has no act. So in
  stage 2 the gatherer passes a run's newest act, or its `openedAt` when it has none. That gives the plan's reading, "older
  than the interval" measured from the run's start, and the decider's null arm is left as the closed direction for totality
  only. The interval is the state's own (`nextFollowUpAt`), and older means strictly older.
- **`news-never-pulls-the-clock-in`.** FU6 says news pushes the clock to `nextFollowUpAt(state, news)` and does not repeat
  movement's "if that is later". But "pushed" already names a move later, and Task 2's own case list says the clock is
  pushed, "never pulls it in". FU5 says "the read-back's promise still sets the first clock of `in-progress`". Table 11.5b
  gives that promise up to seven days, so news on day one that pulled the clock to day two would bring a follow-up five days
  before the date the owner promised. §5.4 says news "resets" the clock, which is meant to buy the owner time, not to bring
  the next nudge nearer. The two-news limit also only makes sense if each news can add time and never take it away.
- **`news-reset-limit-is-the-deciders`.** §5.4's "at most twice" is a constant of the decider (`NEWS_RESET_LIMIT`, 2), not a
  sixth L0 constant: no operator setting or other reader names it.
- **`spread-filters-the-rows-due-at-boot`.** `spreadAfterBoot` itself keeps only the rows due at or before the boot, so the
  rule that a row not yet due keeps its time is the decider's and is tested there (review focus 5).
- **`follow-up-reasons-carry-a-line`.** The plan's reason map holds `true`; each reason holds one line of what it means, as
  the request states do, for the skill's reference and band 3.
- **`ladder-inputs-composed-once`.** The lane needs the Overlord's effective rung, which `ladderRead` answers from a
  composition of condition inputs that `server.ts` built for itself. Building it a second time for the lane would have been
  a second copy of one composition. `index.ts` now composes it once into `deps.ladderInputs`, which `server.ts` already reads
  before its own fallback (kept for tests that build no root), and the lane reads the same object.
- **`bookkeeping-check-reads-the-set-list`.** The row-revisions census refused any bookkeeping statement that named
  `revision` anywhere. The follow-up writer reads it in its `WHERE` (the restart key: a move that re-stamped an equal clock is
  still seen) and never sets it. The check now reads the `SET` list only, with a CONTROL case for both directions.
- **`runs-for-request-read-per-input`.** The linked runs, the stall observations and the movement each call
  `runsForRequest` in their own `try`, so one input never reads another's answer. A read that throws therefore makes all
  three unmeasured, each with its own reason, rather than one.
- **`stall-key-is-arm-and-rung`.** "The same stall rung twice" is keyed `<arm>:<rung>` per linked run, parsed by the watch's
  own `parseStallDetail`, never a second parser.
- **`gatherer-whys-are-sentences`.** The gatherer's reasons for an unmeasured input are plain sentences ("the request has no
  owner"), so the coordination directory's kebab-token census gains no new words.
- **`movement-counts-a-move-that-may-set-the-owner`** (review 4305 F1, ruled). FU6 and F6 count a move that changes the state
  or the owner. The move row has no owner column, so the gatherer counts a move whose field list may set the owner (a route, a
  re-relay, a route elsewhere); a re-relay with the same owner therefore counts. A re-relay is a fresh instruction from the
  Overlord, and the escalation bound still holds (two counters escalate by their own rule). No column is added.
- **`gatherer-takes-the-cadence-and-a-rung`** (F9). The plan's `followUpFactsOf(read, live, rung: LadderRead, now)` takes the
  lane's cadence and the narrower `FollowUpRead<Rung>` instead: the deciders need the cadence for the 30-pass hold, the rung read
  is mapped once in the lane's port, and the gatherer needs no time.
- **`the-read-port-names-the-coordinator`** (F9). `FollowUpReadPort` adds `programmeCoordinator`, the store's reader that the
  coordinator's live word starts from.
- **`open-requests-filtered-in-the-gatherer`** (F9). The plan's `clockedOpenRequests()` is the request store's `openRequests()`,
  with the clock filter in the gatherer's loop, so the store gains no second reader of the same rows.
- **`due-is-a-partial-record`** (F9). The gatherer hands `due` without `nudges`, `followUpAt` and `stallRepeated`: those three
  follow from the streak's stamps, which the lane asks for first.
- **`one-rung-twice-is-counted-in-the-lane`** (F9). The gatherer hands the stall observations; `stallRepeatedSince`, called by
  the lane, counts them since the streak's stamped movement mark, which exists only after `followUpStreak` has answered.
- **`the-live-word-is-the-standing`** (review 4305 F3 and F8, review 4334 F1, ruled; fix round 1 named it
  `the-live-word-is-presence`). The plan's live word is the fleet's status (`idle`, `busy`, `shell`, `dead`), as the board
  reads it. That status is `dead` for a sleeping coordinator too, so the port carries the current listing's row instead, and
  the input reads that row's standing through `rowStanding` (`sessionReading.ts`): gone is dead, here and asleep are not, and
  doubt is unmeasured. Fix round 1 compared the presence with `dead` itself. That was a second copy of a rule `rowStanding`
  already owns, and it missed two of that rule's doubts: a row whose identity field is unmeasured reads doubt whatever its
  presence says, and `alive` with lifecycle `restarting` reads doubt too. One owner per rule, so the input reads the standing.
  Round 2 changed one answer the other way: presence `unknown` over lifecycle `unmeasurable` reads dead (it read unmeasured),
  because `rowStanding` rules that row gone. Only the recorded reason word and the skipped list move with it.

### 3.1 Process notes (stage 2)

- The stage 2 implementer, a subagent, made one edit of `laneSchedule.ts` with a short script, then redid it with the Edit
  tool, and copied the held files into scratch with `cp` to cut the packets from. Every file text in the repository went in
  through the Edit and Write tools.
- One mail body to a peer was written into a scratch file through a script rather than the Write tool; every later one went
  through Write.

## 4. Mutation rows

Every decider registered at floor 1 through `FOLLOW_UP_MUTANT_SETS`; each set was run through the floors' own runner, and
every mutant was killed. The plan's seven named mutants are in the sets (F3, F4, F5, F6, S8, S4, X1).

| Decider | Mutants | Before | After |
|---|---|---|---|
| `followUpDue` | 35 | not registered | 1 |
| `followUpStreak` | 14 | not registered | 1 |
| `nextFollowUpAt` | 5 | not registered | 1 |
| `spreadAfterBoot` | 7 | not registered | 1 |
| `rungStampFrom` (fix round 1, F6) | 3 | not registered: the rule was one line of the lane, which no set reached | 1, all three killed |

Two are left out on purpose, each equivalent: dropping `f.state === 'in-progress' &&` from row 12 (only an in-progress request
reaches it), and sorting `due` in place (it is the filter's own new array).

Stage 2's hand mutations, each made with the Edit tool, run against its suite, and restored byte for byte (a hash of the three
sources taken before matched after):

| Task | Mutation | Killed by |
|---|---|---|
| 3 | Drop the `nudges` term of the restart key | Survived the first run; a new case, "a write that changed nudges ALONE … answers moved", kills it |
| 3 | Drop the `revision` term | "a move that re-stamped an EQUAL clock … answers moved (the revision term)" |
| 3 | Drop the unclock guard | "setting followUpAt to null on routed answers unclocks-a-clocked-state and writes nothing" |
| 4 | Read movement from raw `run_events` | Three facts cases, the stall observation case first |
| 4 | Count only owner and server moves | Five facts cases, "movement by ANY actor" among them |
| 5 | A hold moves the request | Three lane cases, the unreadable ladder's hold first |
| 5 | Skip the streak reset on a hand-back | The facts case "movement by ANY actor" (the lane's F6 case survives it: the `take` before the hand-back is movement too) |
| 5 | Never reset the streak in the lane | Three lane F6 cases |
| FR1, F2 | Drop the `followUpAt` term of the restart key | Before: nothing reds (the store suite with the new case left out: 18 pass, 1 skipped; review 4305 measured the same over four suites). After: the new clock-term case reds |
| FR2, F2 | The watcher's wiring, four ways: a null listing, the kept last fleet, a constant dead, a constant alive | Before: nothing reds (review 4334 measured the null listing: the lane suite stayed at 26 of 26). After: each reds the lane suite. The null listing, the kept fleet and the alive constant red "sweepFollowUps runs the boot pass once…"; the dead constant reds "the lane reads the coordinator from the current listing the watcher holds…". Measured in a scratch worktree, so the held `watch.ts` was never edited here |

## 5. Known limits

- **The migration's slot.** Entry 142 is this piece's by position on `main` at `40168e4b68` (141 migrations), by the
  coordinator's change of order: act rows A part two (#3795) landed first at 141. Kit W1 moves to the next free slot at its
  own landing (its yes to this piece's packet says so).
- **Landing points promised to peers** (whoever lands second keeps both sides): act reads A's floor keys, floors set and
  request store read (#3755), still to come. The coordinator doors' (#3778) are kept since its landing.
- **Kept at the landing merges.** Act journal A's lane and its three core-vocab files, done tests B's lane and request move row,
  and the request measures' kebab guard. The writers map now names `applyMoveRowInTx`, done tests B's rename, as the move's
  writer of `followUpAt`. Home requests A's next-step and spend guards and floor keys, request ids B's mail-fetch guard and
  words, and act rows A part two's migration 141 and op-key floors set.

## Corrected on the programme's ledger PR after review 4346 (2026-11-29)

The third review (round 3, narrow, last, at 45de6ff7fc) found nothing that held the landing (call 2261). These wording points
are corrected here:

- F2: the departure `the-live-word-is-the-standing` now records the one answer that moved the other way (unknown over an
  unmeasurable lifecycle reads dead). The inline comment in `followUpFacts.ts` that lists a pane that says nothing among the
  unmeasured doubts is code, so it is not edited here.
