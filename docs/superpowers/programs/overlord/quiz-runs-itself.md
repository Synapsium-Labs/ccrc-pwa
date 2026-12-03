# The weekly replay quiz runs itself: notes for the ledger

Run 4809 (overlord wave 312) makes the weekly unattended replay quiz finish on its own, with no chore handed to the operator. It is
one pull request. It touches the unattended runner (`deploy/history-quiz-unattended.mjs`), the single-arm driver
(`deploy/history-quiz-single.mjs`), the server's quiz lane (`server/src/continuity/quiz.ts`, `quizLane.ts`, `quizStore.ts`) and one
lifecycle row (`shared/lifecycle.ts`). No gate-code file moved: `deploy/history-gate.mjs`, `deploy/measure-history.py`,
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
   ledger stood at 4,984,851 of 5,000,000 before the judge, and the judge had 15,149 left. #3921 (run 4431) already moved step 0b onto
   its own 1.0M allowance; split that way, the judge has 992,980. W49 stayed dead only because the runner reopened a week on
   `pilot-failed` alone.

## What the build made

| Piece | Where | What it does |
|---|---|---|
| `reopenOf` (was `repilotOf`) | runner | A week closed `failed` on any driver word is reopened when the pilot key measured now differs from every key the week was counted against, unless the word is in `CLOSED_FOR_GOOD` |
| `CLOSED_FOR_GOOD` | runner | The words no code change cures, each with its reason: `week-ended`, `family-recall-off`, `family-unlisted`, `roster-invalid`, `quiz-sha-mismatch`, `input-sha-mismatch` |
| Fresh attempts | runner | A reopen runs in a directory of its own, `weeks/<YYYY-Www>.a2` (`attemptDirOf`), from its arms on, with its own ledger, `--budget` and pilot allowance. The closed attempt is kept on the row's `attempts`. `prune` removes a week's attempt directories with it |
| `ATTEMPTS_MAX` = 2 | runner | One fresh full-budget attempt beyond the first per week (ask 968, call 3107). `PILOTS_MAX` = 3 still caps the keys counted |
| `startModeOf`, `--start-mode fallback` | runner, driver | When the newest kept attempt that started under the setup's mode ran its arms under fallback, a new week or attempt starts step 0b under fallback. The row records `start_mode`. The driver's `step0bStartOf` takes it only while no restricted result stands on `--out`, and only when the setup is restricted |
| The blocked item | `quiz.ts`, `quizLane.ts` | The lane raises a quiz item only when this week's last unattended tick says the runner is physically blocked (`QUIZ_BLOCKED_WORDS`: `no-room`, `no-account-admitted`, `history-store-absent`, `store-unreadable`). The item names what blocks it and that the run resumes by itself, and never says "run it" |
| The settle pass | `quizLane.ts`, `quizStore.ts` | Each pass settles every open quiz item raised by ccrc at or before the newest confirmed run (old and new titles alike), citing the run and its report sha, through the ledger's `settle` act |

## Departures

- **quiz-fresh-attempt-dir.** The brief asked for a reopen on a changed key. A reopen in the same directory cannot finish a week once
  its arms have run, because the driver's `report` refuses `release-moved` when the judge runs on another release than the arms, and
  every merge cuts a release. The coordinator ruled a fresh attempt with its own budget (ask 968, call 3107), bounded at one beyond
  the first. `release-moved` stays as it is.
- **quiz-repilot-door-kept.** The runner no longer passes `arms --repilot`. The flag stays in the driver as a hand-run door; its
  header says so.
- **quiz-absent-pin-counts.** An attempt whose directory holds no pin (the driver refused before it pinned) is counted with
  `pin: 'absent'`: it counts toward the caps and matches no key, so the next key, even the same build, reopens it once. It ran
  nothing, so the fresh attempt spends nothing it already spent.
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

## Proof left to the fleet

No session may run the quiz, the unattended runner or a writing form of `ccrc history`. After landing, the next timer tick on the
fleet box reads the 2026-W49 row (`budget-exhausted`, two keys counted, one attempt). A new pilot key reopens it as
`weeks/2026-W49.a2` under `--start-mode fallback`, with a full budget. The coordinator reads that tick.
