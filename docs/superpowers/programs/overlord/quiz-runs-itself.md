# The weekly replay quiz runs itself: notes for the ledger

Run 4809 (overlord wave 312) makes the weekly unattended replay quiz finish on its own, with no chore handed to the operator. It is
one pull request. It touches the unattended runner (`deploy/history-quiz-unattended.mjs`), the single-arm driver
(`deploy/history-quiz-single.mjs`), the server's quiz lane (`server/src/continuity/quiz.ts`, `quizLane.ts`, `quizStore.ts`), one
lifecycle row (`shared/lifecycle.ts`) and doctor's quiz line (`ccd/ccrc-doctor-checks`). No gate-code file moved: `deploy/history-gate.mjs`, `deploy/measure-history.py`,
`deploy/history-replay.mjs` and `ccd/history/lib.mjs` are untouched. No deviation number was allocated, so each departure below has a
slug, and the coordinator mints its number when it folds this note into the ledger.

## The root cause, as measured

The state file's week rows, read only:

| Week | Closed on | What that word meant |
|---|---|---|
| 2026-W47, 2026-W48 | `pilot-failed` | step 0b under the setup's `restricted` mode failed on the skill alone |
| 2026-W49 | `budget-exhausted`, at the judge | the arms ran (under fallback), and the judge found the week's `--budget` spent |

Two causes, one behind the other:

1. **Restricted cannot list the skill.** Claude Code's `--restricted` ignores the user, project and local settings sources, and the quiz
   stages the history skill as a project skill. A restricted step 0b therefore never lists it, and every week paid for a failed
   restricted round before run 4398's fallback route could start. That route works, but only after the failure, every week.
2. **W49's budget.** Step 0b's rows were charged to `--budget`. W49's step 0b spent 977,831 tokens and its arms 4,007,020, so the
   ledger stood at 4,984,851 of 5,000,000 before the judge, and the judge had 15,149 left. #3921 (run 4431) moved step 0b onto its
   own 1.0M allowance; split that way, the judge has 992,980. W49's judge ran on a driver installed before #3921 (fd0d3866de,
   2026-11-30), so that week was charged the old way. W49 stayed dead only because the runner reopened a week on `pilot-failed`
   alone.

## What the build made

| Piece | Where | What it does |
|---|---|---|
| `reopenOf` (was `repilotOf`) | runner | A week closed `failed` on any driver word not in `CLOSED_FOR_GOOD`, with fewer than `ATTEMPTS_MAX` attempts, is reopened as a fresh attempt: with no key compared when its attempt ran nothing (fix round 1, F1) or closed on `release-moved` (D1), and otherwise when the pilot key measured now differs from every key the week was counted against |
| `CLOSED_FOR_GOOD` | runner | The words no code change cures, each with its reason: `week-ended`, `family-recall-off`, `family-unlisted`, `roster-invalid`, `quiz-sha-mismatch`, `input-sha-mismatch` |
| Fresh attempts | runner | A reopen runs in a directory of its own, `weeks/<YYYY-Www>.a2` (`attemptDirOf`), from its arms on, with its own ledger, `--budget` and pilot allowance. The closed attempt is kept on the row's `attempts`. `prune` removes a week's attempt directories with it |
| `ATTEMPTS_MAX` = 2 | runner | One fresh full-budget attempt beyond the first per week (ask 968, call 3107). `PILOTS_MAX` = 3 still caps the keys counted |
| `startModeOf`, `--start-mode fallback` | runner, driver | When the newest kept attempt that started under the setup's mode ran its arms under fallback, on the Claude Code build installed now, a new week or attempt starts step 0b under fallback. The row records `start_mode`, and `build` once its arms finish. The driver's `step0bStartOf` takes it only while no restricted result stands on `--out`, and only when the setup is restricted |
| The blocked item | `quiz.ts`, `quizLane.ts` | The lane raises a quiz item only when this week's last unattended tick says the runner is physically blocked (`QUIZ_BLOCKED_WORDS`: `no-room`, `no-account-admitted`, `history-store-absent`, `store-unreadable`). A setup act's tick, which carries no week, counts when it was posted inside this week. The item names what blocks it and what happens next on the path that tick took, and never says "run it" |
| The settle pass | `quizLane.ts`, `quizStore.ts` | Each pass settles every open quiz item raised by ccrc at or before the newest confirmed run, of that run's week or earlier (old and new titles alike), citing the run and its report sha; and every open blocked item of a week that has ended, saying so. Both go through the ledger's `settle` act |

## Fix round 1 (review 4824, call 3133, ask 973)

| Finding | What changed |
|---|---|
| F1 | An attempt that ran nothing (its directory holds neither the release pin nor the week's account record: the driver refused before its first spawn) reopens once with no key compared and no key measured (`reopenOf`'s `ranNothing`, `keyless`). `ATTEMPTS_MAX` still caps it. Before, the real measure read such a week's account as `none` and kept it closed for good |
| F2 | The lane counts a setup act's tick (no week) posted inside this week, so `history-store-absent` and a setup-time `no-account-admitted` raise. A refused setup tick is latched for the week, and its item says the week is closed and the next starts by itself once this clears. A waiting one (`no-room` before the setup has an account) keeps the retry words. A runner test drives one real path per blocked word and holds the lane's verdict on the tick it posts. `QUIZ_SETUP_ACTS` is pinned to the runner's `SETUP_ACTS`. "Inside this week" is the tick's own UTC ISO week (`utcIsoWeek`), not a seven-day sum: the first push wrote one, and the token census, which counts every seven-day quantity, went red on it |
| F3, ask 973 | No new field and no migration. Each item is worded true for both cases: `no-room` names a started week (waits for its own account) and an unstarted one (starts on another with room); the store words name both of F1's paths (one more try only for a first attempt that ran nothing, otherwise closed until a new build or release). No prefix match on the detail anywhere |
| M1 | The driver's arms summary and report record `start_mode`, the mode step 0b started in. The record door accepts it as an optional field (a report from before it carries none). The fallback-start evidence counts only when its build (the row's `build`, or for an older row its pin's key) equals the build measured now; otherwise the journal says why it starts under the setup's mode |
| M2 | A resumed arms that probes step 0b again on a new build rewrites the release pin's key to that build before the round spawns, release and round kept, so a failed attempt is counted against the build it failed on |
| M3 | A confirmed run settles only items of its own ISO week (the week it was recorded in) or earlier |
| M6 | A blocked item of a week that has ended is settled with a note saying the week ended, with or without a confirmed run |
| M7 | Doctor's stopped-timer line says the coordinator is told |
| D1 (amends call 3107) | An attempt closed on `release-moved` opens the week's one fresh attempt even on an unchanged key, with no key compared, since the fresh attempt runs every act on the release installed now. `ATTEMPTS_MAX` still caps it. Its own commit moves the two pins that held the old behaviour |

## Fix round 2 (review 4841, call 3181)

| Finding | What changed |
|---|---|
| F1 | M2's re-key moved to the re-probe's verdict: `step0bRound` writes the new build's key beside its result, passed or failed, before `pilot-failed` is thrown or the pass returns. A refusal before the verdict (a stop, a spent pilot allowance) keeps the old key, so the next tick reopens the week on the new build. `pilot-allowance-exhausted` stays keyed. The mid-round re-key assertion moved as an intended change; a driver case pins the spent allowance on a new build (the pin keeps the old key), and a runner case pins the next tick opening `.a2` on the new build |
| F2 | The store words promise no retry: at most one fresh attempt a week, after an attempt that ran nothing or on a new build or release; once that is spent, this week stays closed, and the next week starts by itself once the store reads again. A runner case ticks past the keyless reopen with the store still unreadable and pins the item the lane raises from the closed week's done tick |
| F3 | The `no-room` reason names every path that posts it (a started week's own account with no room it can measure; before a week starts, no account with room, or each one with room refused it), and so does `no-account-admitted` (the roster unreadable, or no account eligible and admitting the run). Both reasons are pinned as text |
| F4 | The departure `quiz-report-start-mode` is rewritten (below): every report carries the field, and a server left older past the week's end loses that week. No server-first landing (ruled) |
| F5 | The W49 proof paragraph says when both boxes must run this release |
| A1 | The mutation rows were measured again at this round's tip, and D1 has a row of its own |
| A2 | The driver's summary comment says what the runner reads: its own row's `start_mode`, and only `settings_mode` from the summary |
| A3 | The file list names `ccd/ccrc-doctor-checks`; the `reopenOf` row reads as the amended rule |

## Departures

- **quiz-fresh-attempt-dir.** The brief asked for a reopen on a changed key. A reopen in the same directory cannot finish a week once
  its arms have run, because the driver's `report` refuses `release-moved` when the judge runs on another release than the arms, and
  every merge cuts a release. The coordinator ruled a fresh attempt with its own budget (ask 968, call 3107), bounded at one beyond
  the first. `release-moved` stays as it is.
- **quiz-repilot-door-kept.** The runner no longer passes `arms --repilot`. The flag stays in the driver as a hand-run door; its
  header says so.
- **quiz-absent-pin-counts.** An attempt whose directory holds no pin (the driver refused before it pinned) is counted with
  `pin: 'absent'`: it counts toward the caps and matches no key. Since fix round 1's F1, when it recorded no account either, it
  reopens once with no key compared at all. It ran nothing, so the fresh attempt spends nothing it already spent.
- **quiz-report-start-mode.** M1 adds a report field, `start_mode`, so the record door's field list grows by one optional field.
  Every report this release's driver writes carries it. A server older than this release refuses every such report (the field
  is not on its list) until the server node moves to this release. Meanwhile the runner keeps the week running and retries only
  the record step on each tick, spending nothing more. A server still older when the week ends loses that week: the next week's
  first tick closes it `week-ended`. The landing is not moved server-first (call 3181). The console's Apply moves the fleet node
  first and then the server node, and the coordinator raises one operator item to move both nodes in the same sitting.
- **quiz-not-blocked-before-raised.** `quizLaneVerdict` answers `not-blocked` before `raised`, so a week whose item was raised and whose
  tick is no longer blocked logs `not-blocked`.

## Mutation rows

Each was applied by hand, run, and restored. The file was then checked green again.

| Mutation | Suite | Result |
|---|---|---|
| `reopenOf`'s key comparison dropped | `history-quiz-unattended` | red, 10 cases |
| `reopenOf`'s attempts cap dropped (a second fresh budget in one week) | `history-quiz-unattended` | red, 4 cases |
| The phase gate reads the whole ledger against `--budget` again (#3921's cap fix reverted) | `history-quiz-single` | red, 1 case |
| `spendPartsOf` stops splitting out step 0b (the budget unit reverted) | `history-quiz-single` | red, 5 cases, among them W49's own numbers |
| `quizLaneVerdict`'s blocked-word check dropped | `continuity-quiz-lane` | red, 2 cases |
| The quiz lane's mutant set, rebuilt for the new verdict (L1 to L17) | `sim/mutation-floors` | every mutant killed, at its floor of 1 |

Fix round 1 added these:

| Mutation | Suite | Result |
|---|---|---|
| F1: `reopenOf`'s keyless branch never taken | `history-quiz-unattended` | red, 6 cases: the pure case and the five runner cases through the real measure (an empty folder, the store unreadable, step 0b's card, the skill's pin, the pilot files) |
| The attempts cap dropped again, after F1 | `history-quiz-unattended` | red, 5 cases |
| M1: `startModeOf`'s build comparison dropped | `history-quiz-unattended` | red, 2 cases |
| M2: the driver's pin re-key on a re-probe dropped | `history-quiz-single` | red, 2 cases |
| F2: the lane's "setup tick inside this week" check dropped | `continuity-quiz-lane` | red, 3 cases |
| M3: the lane's "item's week at or before the run's week" check dropped | `continuity-quiz-lane` | red, 2 cases |
| The quiz lane's mutant set, grown by L18 to L24 (the setup tick, its week bounds, the latch) and S1 to S6 (the settle rules) | `sim/mutation-floors` | every mutant killed, at its floor |

The fix-round-1 rows above were measured before D1 shared their `if`. Fix round 2 (A1) measured them again at commit `ea712ba5f6`,
each against its whole file, alone through the fleet test wrapper, with D1's and the new F1 rows beside them:

| Mutation, at `ea712ba5f6` | Suite | Result |
|---|---|---|
| `reopenOf`'s keyless branch never taken (neither F1 nor D1 reopens) | `history-quiz-unattended` | red, 9 cases: D1's pure and integration cases, F1's pure case, the five runner cases through the real measure, and fix round 2's store case. A tenth red in that run, the prune case, was vitest's 20 s case timeout under load, and it was green in the next mutation's run |
| D1: only the `release-moved` operand dropped | `history-quiz-unattended` | red, 2 cases |
| The attempts cap dropped | `history-quiz-unattended` | red, 6 cases |
| M1: `startModeOf`'s build comparison dropped | `history-quiz-unattended` | red, 2 cases |
| Fix round 2, F1: the re-key moved back before the round spawns | `history-quiz-single` (the re-probe block) | red, 2 cases: the spent pilot allowance on a new build, and the probe stopped part-way |
| F2: the lane's "setup tick inside this week" check dropped | `continuity-quiz-lane` | red, 3 cases |
| M3: the lane's "item's week at or before the run's week" check dropped | `continuity-quiz-lane` | red, 2 cases |

## Proof left to the fleet

No session may run the quiz, the unattended runner or a writing form of `ccrc history`. The 2026-W49 row (`budget-exhausted`, two
keys counted, one attempt) reopens on the first tick after the fleet box runs this release, and only while its ISO week lasts: a
tick on 2026-12-06 (UTC) is still in W49, and from 2026-12-07 `week-ended` closes it for good. Both quiz files are pilot files, so this release moves the key. It
reopens as `weeks/2026-W49.a2` with a full budget. It starts under `--start-mode fallback` only if the fleet box still runs the
Claude Code build W49's pin names; on a newer build it starts under restricted and the journal says why. Both boxes must run
this release early enough that the reopened attempt starts at or before the 18:17 UTC tick on 2026-12-06 and its record lands;
a record still refused at the first 2026-W50 tick closes the week for good. The coordinator reads that tick.
