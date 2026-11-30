# Overlord: the weekly quiz stops at its pilot on the skill check (run 4398)

The note of run 4398 (programme `overlord`, wave 283), for the coordinator to fold into the programme ledger. No D-number
was issued, so departures are named by slug. It reads after the notes of the pilot's checks (`quiz-pilot-checks.md`) and
its stage B (`quiz-pilot-stage-b.md`).

## 1. What was measured (step 0, read only)

Read on the fleet box from the unattended runner's own records under `~/.ccrc/quiz/`: the state file's `last` and week
rows, and each week's step 0b result (`weeks/<week>/quiz/step0b/restricted*.json`). Only checks, words, shas and run
metadata were read; no run's stream is kept (each run record holds its sha only), and nothing was run.

| Week | Build | Pilot | Checks that failed | Fallback probe |
|---|---|---|---|---|
| 2026-W47 | 2.1.330 | 1 | persistence, tools, plugins, skill | not built yet |
| 2026-W48 | 2.1.330 | 1 | persistence, tools, plugins, skill | not built yet |
| 2026-W48 | 2.1.331 | 2 | persistence, plugins, skill | not built yet |
| 2026-W48 | 2.1.331 | 3 (stage B) | plugins, skill | not due (two checks failed) |
| 2026-W49 | 2.1.332 | 1 (stage B) | **skill only**, none unmeasured | **due, ran: skill `listed`** |

*Table 1. Every step 0b result the unattended lane has written.*

- **No pilot has ever passed on this lane**, so there is no passing pilot to compare with. The single-arm quiz skipped the
  W2 pilot acts by agreement (the history ledger, 2026-11-17), so no earlier step 0b result exists on the box either.
- **W49 is the first week whose only failure is the skill.** Stage B's fixes moved every other check to pass: tools (the
  wire's `Task` read as `Agent`), persistence (B4's proof), plugins (B3's map; W49's box run saw no marketplace plugin, so
  the map was empty).
- **The skill is not listed under `--restricted` in any form tried.** W47 and W48's first two pilots had it only in the
  account's user skills folder; W48's third and W49 also had it staged as a project skill in the run's working folder (B1,
  `staged_sha256` equal to the result's `skill_sha256`). Both forms are missing from the init event's skill list under
  restricted, on 2.1.330, 2.1.331 and 2.1.332.
- **Under the fallback mode the staged skill is listed.** W49's B2 probe (`fallback.<build>.r0/skill-probe`) ran to
  `success` in 2 main turns, its skill reading `listed`, its persistence proof passed (an empty project folder, no
  transcript). Only the skill was measured under fallback; tools, MCP and plugins were not, because B2 reads the skill
  alone.
- **The coordinator's guess, that 2.1.330 stopped listing a user skill under restricted, can be neither confirmed nor
  refuted from the record:** every pilot on this lane ran on 2.1.330 or later, so no observation exists from a build
  before it. What the record does show is that restricted lists neither a user skill nor a project skill on every build
  since, while fallback lists the project skill.

## 2. The cause

Step 0b's verdict is restricted's alone (stage B, B2: "the week still runs restricted only; no week-level mode was
built"), and the runner pilots restricted only (`SETTINGS_MODE`, setup frozen at `restricted`). Since Claude Code's
`--restricted` lists no skill the arm can be given, the skill check fails on every pilot, the week closes
`pilot-failed`, and a re-pilot reopens it only on a changed pilot key, which reruns the same restricted pilot to the same
answer. Q26's remedy (re-run step 0b under fallback) exists as a measurement (B2) but nothing acts on it.

## 3. The fix

The coordinator said go on the driver-side fix (call 2374), with the history coordinator's four conditions binding. None of
the four gate-code files is touched: the change is in `deploy/history-quiz-pilot.mjs` (one pure rule),
`deploy/history-quiz-single.mjs` (the single-arm driver) and `deploy/history-quiz-unattended.mjs` (the lane).

**The rule.** When step 0b fails under restricted on the skill check alone, with nothing unmeasured, and stage B's fallback
probe recorded the skill `listed` (`fallbackRoundDueOf`), the same `arms` act runs one full step 0b round under the fallback
mode: all twelve checks, fail-closed, its result at `quiz/step0b/fallback.json` beside restricted's, as the same round
number. If it passes, the week's arms and its judge run under fallback, and the arms summary, `judged.json` and the report
record `settings_mode: fallback`. Anything else stops as it did.

| Condition (the history coordinator's, as mapped by the call) | How it holds |
|---|---|
| 1. Only the exact refusal | The act takes the fallback round only on the pilot word, and only when the restricted result on disk passes `fallbackRoundDueOf`. A probe that read `not-listed` or `unmeasured`, a second failed check, an unmeasured check and any other refusal (a stop included) end on their own word. |
| 2. Once per pilot, never a loop | One round per restricted round. A fallback round that fails ends on its own detail (`step0b fallback: failed …`). A resume with that result standing refuses it again and runs nothing. Only a re-pilot on a new key runs both rounds again; it keeps the failed fallback result as `fallback.failed.r<n>.json`. |
| 3. The mode visible beyond the record | The lane reads the arms summary's mode, by the sha the driver printed, onto the week's row (`settings_mode`). The tick that ends on that week done and ok carries the word `settings-fallback`. That is the tick the status posts, and the Shadow lanes card already prints a tick's word, so the card needs no server or page change. A tick that stops shows its stop's word, as before. |
| 4. No settings mode to the quiz-section acts | The lane passes none: `arms`, `judge` and `report` still take no `--settings-mode`, and each refuses one. The driver chooses the mode from its own step 0b results. |

**Budget and account.** The fallback round spends from the week's own `--budget` and runs behind the same gate as every
other run. A budget that cannot cover it refuses `budget-exhausted` before its first run, and the round does not start.

**Resume.** A passed fallback result is reused as it stands. Before step 0b, the arms read the week's mode from its step 0b
results (`weekModeOnDiskOf`), so a resumed fallback week reads its own arm runs: the driver never reuses a run recorded
under another mode. A re-pilot that passes under restricted runs the week under restricted, even with a failed fallback
result on disk.

**The first baseline.** The coordinator ruled (a) that the first week measured under fallback becomes the first baseline. No
week has produced a report yet. A later move between modes shows in the report's `settings_mode`.

**What happens next on the fleet, by itself.** `deploy/history-quiz-single.mjs` and `deploy/history-quiz-unattended.mjs` are
pilot files (`PILOT_CODE_FILES`), so the release that carries this fix changes the pilot key. The lane's next tick after
that release reopens 2026-W49 (pilot 2 of 3), re-probes restricted, and, if restricted again drops only the skill, runs the
fallback round. No operator act is needed. If W49 has ended by then, 2026-W50 starts fresh under the same rule.

**The design rule.** This moves one remedy from the operator to ccrc. Q26's re-run with the fallback mode, which the pilot
used to ask the operator for, is now the driver's own act. The fix relies on no new behaviour of Claude Code: the fallback
flags are the driver's existing `SETTINGS_ARGV`.

## 4. Tests and mutant rows

Red first: commit `test(quiz): … (red)` added the driver cases, and 7 of the 11 failed on `main` (the other 4 pin what must
not change). The lane cases went red the same way (5 of 5) before the lane change. Rows of earlier work that moved, each
said in its own comment:

- the stage B, B2 `listed` row now runs the fallback round;
- the lane's week row gains `settings_mode`;
- the record-door contract fixture carries the mode on the arms summary, where the report now reads it.

Each mutant was run against a plain copy of the tree in the session's temp root (never the work tree), over the whole test
file or files named:

| Mutant | Killed by |
|---|---|
| D1 the decider does not ask the probe's listing | the decider table; the not-listed and unmeasured probe cases |
| D2 the decider takes a passed result | the decider table |
| D3 the decider does not ask that `unmeasured` is a list | the decider table |
| D4 any refusal sends the pilot to fallback (condition 1) | a stop inside a re-pilot's restricted round |
| D5 the result on disk not asked (condition 1) | 12 cases, the not-listed and stage B ones among them |
| D6 the fallback round may run again (condition 2) | the failed-round case's resume |
| D7 the arms keep the setup's mode after a fallback pass | the end-to-end fallback week |
| D8 the pre-read under the setup's mode | an arms run again on a finished fallback week |
| D9 the pre-read without the due check | a re-pilot passing under restricted, then arms again |
| D10 a fallback result of an earlier round taken as this pilot's | the re-pilot of a failed fallback week |
| D11 a re-pilot keeps no failed fallback result | the same |
| D12 the judge under the setup's mode | the end-to-end fallback week |
| D13 the report's mode from the setup | the end-to-end fallback week, and the record-door contract |
| D14 `arms` takes a settings mode (condition 4) | the settings-mode refusal case |
| L1 the done tick carries no word (condition 3) | the fallback week's done tick |
| L2 the word whatever the mode | the restricted CONTROL and four older lane cases |
| L3 the summary read without its sha | the sha case |
| L4 the summary read without its kind | the kind case |
| L5 the summary's mode not ranged | the same case's unknown mode |
| L6 the mode not recorded on the week row | the first-run pin and the fallback week |
| L7 the lane passes a settings mode to the quiz acts (condition 4) | the first-run argv pin and four more |

*Table 2. 21 mutants, 21 killed.*

## 5. Known limits

- **Nothing here is proven on the fleet box until the lane's next pilot runs it.** The fallback round's other eleven checks
  have never been measured there. W49's probe read only the skill. Any of them can fail; the week then stops on the
  fallback round's own detail.
- **The fallback mode drops the account's user settings source and runs with hooks off** (`--setting-sources
  project,local`, `disableAllHooks`). A fallback week therefore measures the arm in a different setting from restricted's.
  The report records which.
- **A resumed fallback week on a new build re-probes under fallback, not restricted.** Restricted is measured again only by
  a re-pilot.

## Departures

- **fallback-in-the-driver**: the brief sketched the rule in the lane. It lives in the driver: the lane cannot run step 0b
  alone, and the setup's mode is frozen. The coordinator agreed (call 2374).
- **word-on-done-tick**: condition 3 is met by the done tick's word, the tick the status posts. A tick that ends ok
  part-way through is overwritten before the post, and a stop keeps its stop's word, so neither carries it.
- **mode-from-summary**: the judge and the report read the mode the arms recorded, not the setup's.
- **mutants-in-a-copy**: the coordinator skill's mutation runner loads Python modules only. These JS mutants were applied
  by a short script to a `git archive` copy of the tree in the session's temp root, with the work tree untouched.
- **narrow-test-typecheck**: the whole test typecheck was killed at the test slice's 6G memory cap once the agent package's
  types were installed. The three changed test files were typechecked alone, clean. CI runs the whole.
