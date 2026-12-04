# The quiz never places a week on a lane whose plugins it cannot switch off

Overlord wave 324 (run 4937). The unattended replay quiz (`deploy/history-quiz-unattended.mjs`) learns from step 0b's own
result that a lane cannot switch a plugin off, sets that lane aside, and places the week again on another lane in the same
week, without spending an attempt. One PR.

## 1. The cause, as measured

Measured read-only on 2026-12-04 from the fleet box's quiz state (the state file, its journal and the second attempt's step 0b
folder of 2026-W49).

- 2026-W49's second attempt (`2026-W49.a2`) was placed on a different lane from its first, as its week-account record shows.
- Every step 0b arm run on that lane was given the plugins-off map as its settings: `enabledPlugins: {<one plugin>: false}`.
  The map was passed (`map_passed: true`) and refused nothing (`map_refused: []`).
- Yet every arm run's init event still listed that plugin as loaded. `checks.plugins.loaded` holds one `other` entry on each of
  the seven runs, and its source is the very key the map set to false. The plugins check failed.
- The cause: that lane's Claude Code config folder holds the organisation's remote managed settings, which set the same
  plugin to true. Managed settings outrank `--settings`, so no run on that lane can switch the plugin off.
- The lane works for ordinary work, but it can never pass step 0b.
- The skill check failed too. That is the known restricted-mode case (Q26). Because plugins failed as well, the skill was not
  the only failure, so no B2 fallback probe ran (`fallbackProbeDueOf`) and no fallback round was due.
- The runner closed the week `failed` on `pilot-failed`. That was attempt 2 of 2 (`ATTEMPTS_MAX`), so as things stand
  2026-W49 is lost, and 2026-W50 can fail the same way on any tick whose admission picks that lane.

## 2. The rule: (b), learned from the result

The rule uses option (b) alone. The runner learns the fact from step 0b's own result. Admission reads no Claude Code file.

Why not (a): a pre-filter would be a second reader of Claude Code's on-disk layout, and it would predict instead of measure.
It would have to know which settings files Claude Code honours, and their precedence: the remote managed file, the local
managed file, policy locations and any later source. Each build can change that list. Step 0b already measures the one fact
that matters: whether a plugin the map switched off still loaded. One owner per fact, so the fact comes from the result. The
price of (b) is one failed step 0b per lane, and the re-placement (§3) makes that price tokens only, never the week.

**The fact (pure, `deploy/history-quiz-pilot.mjs`, beside B3's map):** `forcedPluginsOf(result)` returns the sources that a
step 0b result's plugins-off map set to false (`plugins_off.off[source] === false`) and that some run made with the map still
reported loaded (a source among `checks.plugins.loaded[i].refused[].source`). It returns them sorted, without repeats. A
result that is not this shape gives `null`, which means unmeasured and never "none". A passed result gives `[]`. The B3 map
owns the vocabulary of "switched off", and the forced list is its counterpart.

**The record (state file, new optional field `lanes_unfit`, written only by the runner):**
`lanes_unfit[<account>] = { build, sources, week, out, at_ms }`, where `build` is the Claude Code `--version` line from the
result's own `batches`. A lane is recorded only when every one of these holds:

- the week's closed word is `pilot-failed`;
- the week's own directory holds a step 0b result (`quiz/step0b/restricted.json` or `fallback.json`, the files the driver
  writes there) that failed, with a non-empty forced list;
- the result's `account` equals the week's recorded account (the week-account record, read through `weekAccountOf`).

Anything unreadable records nothing, and the week stays closed as it does today.

**Admission (`weekAccountInputsOf`):** while a lane's record stands, that lane is not a candidate. It stays in the candidate
list as `{room: false, word: 'plugins-forced'}`, so `weekAccountChoiceOf`, `roomOrderOf` and the `no-room` detail are
unchanged. With every lane set aside, the tick waits `no-room` and names `plugins-forced` at each position. The setup act is
not touched: it runs once, has run, and spawns no step 0b.

**When a record lapses ("until the build or the lane changes"):**

- **Build:** a record lapses when the Claude Code build measured now differs from the record's `build`. The build is measured
  only for a lane that has a standing record, with the `--version` spawn the key measure already uses (`admitAccount` plus
  `measureClaudeVersion`, which spends nothing). An unmeasured build keeps the record standing. That is the safe direction:
  setting a lane aside costs nothing while another lane has room.
- **Lane:** under (b) nothing reads the lane's files, so a lane change cannot be observed directly. The stand-in is age: a
  record lapses `UNFIT_TTL_MS` (7 days) after `at_ms`. The lane then gets one more step 0b, which records it again if the
  plugin is still forced. That costs at most one failed pilot per lane per week, and nothing more. **Ruled (A), the
  coordinator's go:** a new build measured for that lane, or 7 days, as planned.
- **A damaged record** (no record time at or before now, or no build) is dropped, and the lane is admitted. Its next step 0b
  records it again if the plugin is still forced, so the cost is one failed pilot, which re-places. Only the runner writes the
  record. A lapsed or dropped record leaves one journal line: `lane <id> is admitted again: its plugins record lapsed
  (build|age|damaged)`.

## 3. A forced-plugin failure spends no attempt: the week re-places in the same week

When the lane is recorded (§2), the week does not stay closed. The runner moves the row to a fresh **placement** directory of
the same attempt, `<attempt dir>.p<n>`, with n from 2 to `PLACEMENTS_MAX + 1`, and re-opens it `running`:

- `attempts` and `pilots` are unchanged, so `reopenOf`'s attempt count and key count are untouched. The pilot key of a
  re-placement is the same key, on another lane. Not counting it is the point.
- The moved-off directory is kept on the row's new `placements` list: `{ out, account, word, sources, build }`.
- The new directory has no week-account record, so the week counts as having spawned nothing, and `weekAccountChoiceOf`
  chooses among the lanes still admitted. The lane just recorded is not one of them.
- `start_mode` carries over. The prune and `weekOfDirName` learn the `.p<n>` suffix, and `ATTEMPT_DIR_RE` becomes
  `<week>(.a<k>)?(.p<n>)?`.
- `PLACEMENTS_MAX = 3` bounds the extra spend. Each placement spends at most one more pilot allowance (1.0M, the driver's
  `PILOT_ALLOWANCE`) and none of `--budget`, since no arm spawned. So an attempt's step 0b spend is at most 4 allowances
  instead of 1, and a lane is never placed twice while its record stands.

**Rule 2 for arms** ("a week's account is fixed once it has spawned"): every directory keeps the one account it records.
Nothing moves a directory's account, and the driver's `account-moved` refusal still guards each directory. A re-placement
happens only when the closed directory **planned no arm batch** (`readArmManifests` finds none). A throw from that reader
counts as "planned", and the week stays closed. Only step 0b spawned on the set-aside lane. Arms can only be planned after a
passed step 0b, so a week's arms always run on one account in one directory. A week whose arms ran and whose re-probe on a
new build then failed on a forced plugin still records the lane, but stays closed, as today.

**Where it runs:** at the start of every tick, before `reopenWeek`, so a week already closed this way (2026-W49) is re-placed
by the first tick of the build that carries this change, if that tick falls inside the week. It also runs right after an
`arms` stop that closed the week. That tick then ends after it saves the state, so the notice is the tick's last word, and
the next tick (at most six hours later) runs the new placement. **Ruled (B), the coordinator's go:** the re-placing tick
ends, as planned.

The live 2026-W49 folder was checked read-only against the built reader: it holds one forced source, a readable build line,
this setup's sha and no arm batch, and its result's account is the week's record. So the first tick of a build that carries
this change re-places 2026-W49, provided another lane has room.

## 4. The notice

The re-placing tick ends `outcome: 'ok'`, `act: 'arms'`, with the new word `lane-plugins-forced`, posted like every tick. An
ok tick with a word mails no one (`quizStatusMailOf`), and the operator has nothing to do, so it stays a line on the Shadow
lanes card. Its detail, within the post's 200-character bound, reads:

`<lane> keeps <plugin> on though the quiz switches it off (a setting on that lane outranks the quiz's): the lane is set aside and the week moved to another lane; nothing to do`

The detail does not say "managed settings". Under (b) the runner reads no lane file, so it knows only that a setting on that
lane outranks the quiz's, and it says no more than it measured. With more than one source, it names the first and says how
many more there are. The journal gets one line with the week, the placement, the lane, the sources and the build. The
server's words are unchanged, because no blocked word was added. The word joins `OWN_WORDS`, and a test asks the server's
lane verdict to confirm that this tick raises no item.

## 5. Tests, red first, each pinned by a mutation

Fixtures only: `lane-a`, `lane-b`, `plugin-a@market-a`, on a mkTmp HOME with the fake driver, whose `writes` puts the step 0b
result and the week-account record in place.

| # | Case | Mutation that must turn it red |
|---|---|---|
| T1 | `forcedPluginsOf`: a source that is off in the map and still loaded is forced; off and not loaded is not; loaded but not in the map is not (that is the B3 refused case); a passed result gives `[]`; a damaged shape gives `null` | drop the `off[s] === false` test; return `[]` for a damaged shape |
| T2 | the forced-plugin result: a week on lane-a fails `pilot-failed` with plugin-a@market-a forced, so `lanes_unfit['lane-a']` is recorded with the build and the sources | no record written |
| T3 | the re-placement: the same week moves to `<week>.p2`, `running`, with attempts and pilots unchanged and `placements` holding the old directory; the next tick runs arms on lane-b | close the week instead; count the placement as an attempt |
| T4 | the exclusion: with lane-a recorded, a new week chooses lane-b even when lane-a is `previous` or has the lowest `seven`; with only lane-a eligible, the tick waits `no-room` naming `plugins-forced` | drop the admission filter |
| T5 | an unreadable reading: an unreadable or foreign step 0b result, a result whose account is not the week's, or an arm batch present (or its reader throwing) records nothing and re-places nothing; the week stays closed | let an unreadable result read as forced; ignore the account check |
| T6 | a lane that passes: a passed step 0b on lane-b records nothing, and lane-b stays admitted | record on any `pilot-failed` |
| T7 | the record lapses: on a new build (fake `--version`), or after `UNFIT_TTL_MS`, lane-a is admitted again; an unmeasured build keeps it set aside | invert the build comparison; drop the age bound |
| T8 | the bound: after `PLACEMENTS_MAX` placements the week stays closed | drop the bound |
| T9 | the notice: the re-placing tick posts `ok`, `lane-plugins-forced`, and the detail fits in 200 characters | the wrong outcome or word |
| T10 | an already-closed week (the 2026-W49 shape: attempt 2 of 2, closed `pilot-failed`, forced) is re-placed by the tick's opening pass | run the pass only after an arms stop |

The coordinator's mutation script runs Python modules only, and these modules are JavaScript, so the rows were run by hand.
Each mutant was one edit, made with the file tools; the new cases were run with `-t` in the fleet test slice, then the edit
was reverted. Afterwards a search of the diff found none of the mutant edits, and the whole file passed again.

## 6. Mutation rows

Every mutant was killed.

| Row | Mutant | Killed by |
|---|---|---|
| M1a | `forcedPluginsOf`: a map entry counts as switched off whatever its value | T1, a map entry not set to false |
| M1b | `forcedPluginsOf`: any loaded `other` entry counts as forced, map or not | T1, B3's refused case and the not-false entry |
| M2 | `forcedPluginsOf`: a damaged shape answers `[]` instead of null | T1, five damaged shapes |
| M3 | the lane is never written to `lanes_unfit` | T2, T5 (arm batch), T8, T10 |
| M4 | the week stays closed instead of re-placing | T2, T8, T10 |
| M5 | a placement is counted as an attempt | T2, T10 |
| M6 | admission ignores the record | T2, T4 ×2, T7 ×3, T8, T10 |
| M7a | a result of another kind is read | T5, another kind |
| M7b | another setup's result is read | T5, another setup |
| M8 | the result's account is not checked against the week's record | pure `account-mismatch` ×2, T5, another lane |
| M9 | a `pilot-failed` with nothing forced still records | pure `not-forced`, T6 |
| M10 | the build comparison is inverted | pure stands and lapses, T2, T4 ×2, T7 (new build), T8, T10 |
| M11 | the age bound is dropped | pure lapses, T7 (7 days) |
| M12 | the placement bound is dropped | pure `placements-spent`, T8 |
| M13 | a planned arm batch is ignored | pure `arms-planned` ×2, T5 (arm batch) |
| M14 | the opening pass is removed (only the tick that closed the week re-places) | T10 |
| M15 | the notice tick is `refused` instead of `ok` | T2 + T9 |
| M16 | an unmeasured build lets the lane back in | T7 (unmeasured) |
| M17 | the record is re-stamped on every tick | T5 (arm batch: the record keeps its time) |

## 7. Fix round 1 (review 4948, the coordinator's rulings, call 3392)

| Finding | What changed |
|---|---|
| F1: the planned-batch reader was pinned only where it throws | A T5 row writes a batch manifest the reader accepts, so its `.length > 0` arm runs. The reviewer's probe (`armsPlanned = false` inside the try) is now red. |
| F2: the real `laneBuild` was never called | `laneBuild` is exported, and a case runs it on the fake-launcher home: the version line, a directory that is gone, an account the roster refuses, a launcher that fails. The wrong-field probe is now red. |
| F3, ruled: a placement on a moved key went uncounted | A placement that closes on a pilot key other than the directory it replaced now counts toward `pilots` (`placementCountsOf`; anything unreadable counts, which fails closed toward the key cap). A same-key placement stays uncounted. Each placement entry carries the replaced directory's `key`. The re-placement now writes the closed directory's pilot list explicitly, so an older row with no list stays counted from its pin. |
| F4, ruled: the notice could pass 200 characters | `forcedNoticeOf` keeps the shorter fixed words whole and cuts the lane id and the plugin part, each with a visible `...`, so the detail is at most 200 characters and always ends `; nothing to do`. It has a case with a long lane id and a long source. |
| F5: the prune case asserted only its keep half | It now asserts a removal read from placement names alone, so reverting `.p<n>` in `ATTEMPT_DIR_RE` turns it red. |
| F6: T6's second half could never fail | The passed-result case moved into T5's table: a passed result that lists a forced source records nothing (only a failed result is evidence). T6 now checks that the lane that failed on the skill alone runs the next week. |
| F7: the pilots and start-mode carries were unasserted | T2 asserts the pilot list stands exactly as the week closed it, after the move and after the placement passes. T10's row starts under fallback, and the placement keeps `start_mode` and passes `--start-mode fallback`. |
| F8: refusals with no case | Cases for the older build's folder (a pin and no account record), two failed results on two lanes, a damaged map in one of two results, a damaged record dropped at the runner with the word `damaged`, and the `lanes_unfit` clause of the state shape. |

The detail's fixed words changed with F4: `<lane> keeps <plugin> on though the quiz switches it off (a lane setting outranks it): lane set aside, week moved to another lane; nothing to do`.

The rows of this round, each one edit made with the file tools, the new cases run with a name filter in the fleet slice, then reverted. Afterwards a search of the diff found no mutant left, and the whole file passed (352 cases).

| Row | Mutant | Killed by |
|---|---|---|
| M4 | the week stays closed (re-run) | T2, T8, T10, F3 ×2 |
| M5 | a placement counted as an attempt (re-run) | T2, T10 |
| M8 | no account check (re-run) | pure `account-mismatch` ×2, T5 another lane, F8 older folder |
| M13 | the arms-planned refusal removed from the decider (re-run) | pure ×2, T5 both batch rows |
| M16 | an unmeasured build re-admits (re-run) | T7 unmeasured |
| P-F1 | `armsPlanned = false` inside the try, the read kept (the reviewer's probe) | T5, a batch the reader accepts |
| P-F2 | the real `laneBuild` returns a wrong field (the reviewer's probe) | F2 |
| M18a | the pilots carry dropped at re-placement | T2, F3 ×2 |
| M18b | a pilot appended at re-placement | T2, F3 ×2 |
| M19 | the start-mode carry dropped | T10 |
| M20a | a placement on another key not counted | F3, another key |
| M20b | every placement counted, the same key too | F3, the same key; pure `placementCountsOf` |
| M21 | the notice not bounded | F4 |
| M22 | `.p<n>` dropped from `ATTEMPT_DIR_RE` | the placement-directory case, the prune case |
| M23 | a passed result read as evidence | T5, a passed result |
| M24 | the older build's record read as the week's | F8, older folder |
| M25 | two lanes' results read as one | T5, two lanes |
| M26 | a damaged record kept standing | F8, a damaged record |
| M27 | the `lanes_unfit` shape clause dropped | F8, the state shape |
| M28 | a damaged map in one of two results skipped | T5, a damaged map |

## 8. Where things stand

- **Agreed:** rule (b) alone, the re-placement, the notice, and rulings A and B, all as planned (the coordinator's go).
- **Ran:** the runner test file, 340 cases, green in the fleet test slice. The sibling suites (the single-arm module and its
  characterization, the quiz lane, the quiz route, lifecycle) passed, 374 cases. The server test typecheck went over the
  test slice's memory cap here (10G), so CI's typecheck is the arbiter for it.
- **Not touched:** the gate's code files. The pilot key changes, as expected, because the runner, the pilot module and the
  single-arm module are pilot files.
