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
| 1. Only the exact refusal | The act takes the fallback round only on the pilot word, and only when the restricted result on disk passes `fallbackRoundDueOf`. A probe that read `not-listed` or `unmeasured`, a second failed check, an unmeasured check and any other refusal (a stop included) end on their own word. A week that already planned an arm batch never falls back (fix round 1, F3): a restricted re-probe that fails there stops on restricted's own word. |
| 2. Once per pilot, never a loop | One fallback round per pilot, across stops too (fix round 1, below). A fallback round that fails ends on its own detail (`step0b fallback: failed …`). A resume with that result standing refuses it again and runs nothing. A stop inside a fallback round resumes that round. Only a re-pilot on a new key runs both rounds again; it moves the failed fallback result aside as `fallback.failed.r<the pilot's round>.json`. |
| 3. The mode visible beyond the record | The lane reads the arms summary's mode, by the sha the driver printed, onto the week's row (`settings_mode`). The tick that ends on that week done and ok carries the word `settings-fallback`. That is the tick the status posts, and the Shadow lanes card already prints a tick's word, so the card needs no server or page change. A tick that stops shows its stop's word, as before. |
| 4. No settings mode to the quiz-section acts | The lane passes none: `arms`, `judge` and `report` still take no `--settings-mode`, and each refuses one. The driver chooses the mode from its own step 0b results. |

**Budget and account.** The fallback round spends from the week's own `--budget` and runs behind the same gate as every
other run, with no estimate of what it will cost (fix round 1, F5, ruled). This is the driver's own soft stop: once the
spend has reached the budget, no batch starts, so the round refuses `budget-exhausted` before its first run. A budget with
some room left starts the round, and the round can stop part-way on the same word (a known limit, §5).

**Resume.** A passed fallback result is reused as it stands. Before step 0b, the arms read the week's mode from its step 0b
results (`weekModeOnDiskOf`: fallback while a fallback result stands), so a resumed fallback week reads its own arm runs:
the driver never reuses a run recorded under another mode. A re-pilot that passes under restricted runs the week under
restricted; the last pilot's failed fallback result was moved aside before its round.

**A pilot is the pair of its rounds (fix round 1, the coordinator's ruling on review 4405).** A pilot is its restricted round
N and, when that round falls due one, its fallback round N. The re-pilot, the resume and the pin read the pair, never the
restricted result alone: one pure decider, `repilotPairOf` (`deploy/history-quiz-pilot.mjs`), answers what `arms --repilot`
does with a failed restricted result, the fallback result beside it and the pin, and `repilotPrepare` acts on its answer.

| The pair on disk | What a re-pilot does | Review finding |
|---|---|---|
| The fallback round passed | A passed pilot, as a pass under restricted is: nothing is moved, and the week carries on, its arm batches included | F1 |
| The fallback round has no result, the pin names this pilot's round on the key it was written on | That round under way: resumed as it stands under the same pin on its own release, `repilot-release-moved` on another; never a new restricted round on the same key | F2 |
| The fallback round failed, or the key is new, or no fallback round was due | The pilot is closed: its restricted result is kept, its fallback result is moved aside with it (`fallback.failed.r<N>.json`, then removed from its place), and the pin moves to round N+1 | F4 |

*Table 3. What a re-pilot does with a week whose restricted round failed.*

The fallback result stands only while it is the current pilot's: a re-pilot moves it aside before the next round runs, after
the pin is written, so a stop between the two is finished by the next re-pilot, which finds that round under way. So its
presence alone says the week's pilot reached its fallback round, which is all `weekModeOnDiskOf` reads. The flag reaches
step 0b only when the re-pilot runs the next restricted round. A passed fallback result is kept and read, never overwritten,
by a re-pilot. A fallback re-probe on a newer build still replaces it, as a restricted re-probe replaces a passed restricted
result (§5).

**The pair on every path, the flag or not (fix round 2, the coordinator's ruling on review 4411).** The lane drops the flag on a
moved build (the key changes), on a key it cannot measure and after a hard stop. So an act can meet the state a re-pilot
leaves between closing pilot N and writing round N+1's restricted result: the pin names N+1, the restricted result is still
pilot N's, and its fallback result is moved aside. No act runs a fallback round for a pilot a re-pilot has closed. The one
reader on the flagless path, `fallbackRoundOf`, now reads the pin, and a pin above the restricted result's round answers
no fallback round. The act fails closed on restricted's own word (`… records a failed step 0b`), spawning nothing. The next
re-pilot finds its restricted round under way and finishes it, as before (F1). No two pilots ever share a run name either.
A fallback round's runs are named `fallback.<build>.p<pilot>.r<round>/<run>`, the pilot being the pin's round, so a new
pilot never takes a closed fallback re-probe's finished runs on the same build as its own (F2). The name is built in the
driver (`step0bRoundName`); the gate code's run-name rule already allows it, unchanged. Restricted rounds and the B2 probe
keep their names: a restricted round's number already moves with every pilot.

**The first baseline.** The coordinator ruled (a) that the first week measured under fallback becomes the first baseline. No
week has produced a report yet. A later move between modes shows in the report's `settings_mode`.

**What happens next on the fleet, by itself.** `deploy/history-quiz-single.mjs` and `deploy/history-quiz-unattended.mjs` are
pilot files (`PILOT_CODE_FILES`), so the release that carries this fix changes the pilot key. The lane's next tick after
that release reopens 2026-W49 (pilot 2 of 3), re-probes restricted, and, if restricted again drops only the skill, runs the
fallback round. No operator act is needed. If W49 has ended by then, 2026-W50 starts fresh under the same rule. W49's round
0 fell due a fallback round that never ran, because the driver had none then. Its re-pilot comes on a new key, so it is a new
pilot that runs both rounds as round 1, not a resume of round 0 (a case holds this shape). The re-pilot's later ticks then
meet F1 and F2's paths, which fix round 1 closes. Fix round 2 closes the same window for a tick that comes without the flag.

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

Fix round 1 added nine driver cases: the pair's decider table, one case for each of F1, F3 and F4, three for F2, the shape
W49 is in, and a re-pilot of a week whose setup is fallback. One earlier row moved: a re-pilot that passes under restricted now
finds the last pilot's failed fallback result moved aside, not standing (F4). Eight cases were red on `df45bba0e6`: seven new
ones and the moved row. The W49 shape and the fallback setup pin what must not change. Two more edits changed no outcome. The
budget case was retitled for F5, its assertions unchanged. The decider table gained two rows for review A2, each a field
shaped like a list that only the list checks refuse. One case gained an assertion for mutant D4. Fix round 1 corrects this
paragraph's earlier count (review 4411, F4).

Fix round 2 added four driver cases, all red on `7d5a479311`:
- the name composer's pilot;
- two cases with a flagless act between a re-pilot's close and its first restricted result, one on a moved build and one on
  the same build (the shape after a hard stop, or a key the lane could not measure);
- the review's F2 sequence: a closed fallback re-probe's finished runs on the same build, never taken by the next pilot.

Each mutant below was run at fix round 2's code against a plain copy of the tree in the session's temp root, never the work
tree. Each replaces one exact text, which occurs once in its file, with another, and runs whole test files. A `D`, `P`, `R` or
`F` mutant runs `history-quiz-single` and `continuity-quiz-route`; an `L` mutant runs `history-quiz-unattended`. "Removed"
means the whole line is deleted. The count is the number of red cases. Pipes inside the code are part of the text, so this is
a list and not a table.

Driver: the decider (`deploy/history-quiz-pilot.mjs`)
- **D1**, the probe's listing not asked: `&& plainObject(r.skill_fallback) && r.skill_fallback.skill === 'listed';` with the
  space before it → `;`.
  8 red: the stage B rows for not-listed and unmeasured, and the decider table.
- **D2**, a passed result taken: `return plainObject(r) && r.passed === false && Array.isArray(r.failed)` →
  `return plainObject(r) && Array.isArray(r.failed)`. 1 red: the decider table.
- **D3**, `unmeasured` not asked to be a list: `Array.isArray(r.failed) && Array.isArray(r.unmeasured)` →
  `Array.isArray(r.failed)`. 1 red: the decider table (A2's row).
- **D3b**, `failed` not asked to be a list (A2): `r.passed === false && Array.isArray(r.failed) && Array.isArray(r.unmeasured)` →
  `r.passed === false && Array.isArray(r.unmeasured)`. 1 red: the decider table (A2's row).
- **P1**, the pair without the due check: the line `if (!fallbackRoundDueOf(r)) return 'next';` removed. 8 red: the older
  re-pilot cases among them.
- **P2**, any fallback result read as passed: `return plainObject(fb) && fb.passed === true ? 'passed' : 'next';` →
  `return 'passed';`. 12 red: the re-pilot of a failed fallback week, F4 and the decider table among them.
- **P3**, the key not asked: `return pinRound === round && keySame === true ? 'under-way' : 'next';` →
  `return pinRound === round ? 'under-way' : 'next';`. 2 red: the decider table, and the shape W49 is in.
- **P4**, the pin's round not asked: the same text → `return keySame === true ? 'under-way' : 'next';`. 1 red: the decider
  table.

Driver: the act (`deploy/history-quiz-single.mjs`)
- **D4**, any refusal sent to fallback (condition 1): `if (!(e instanceof DriverRefusal) || e.word !== 'pilot-failed') return null;`
  → `if (!(e instanceof DriverRefusal)) return null;`. **Equivalent at fix round 2's code: no case can kill it.** At fix
  round 1 it was killed by a stop inside a re-pilot's restricted round. That case was strengthened then to ask that the stop
  never reaches the fallback arm, and the assertion stands. Since fix round 2, every refusal other than the pilot word that
  `step0bInModeOf(restricted)` can throw over a due restricted result comes from a re-pilot's new restricted round. That
  round's pin already names the next round, so the pin rule (G1) answers null first. Every other refusal comes with no due
  restricted result. The guard stays: it is condition 1's own statement, "only the exact refusal".
- **D5**, the result on disk not asked (condition 1): `if (have.state !== 'value' || !fallbackRoundDueOf(have.value)) return null;`
  → `if (have.state !== 'value') return null;`. 11 red: the stage B rows among them.
- **D6**, the fallback round run as a re-pilot (condition 2): `settingsMode: 'fallback', repilot: false, pilot: fb.pilot }, fb.round)`
  → `settingsMode: 'fallback', repilot: true, pilot: fb.pilot }, fb.round)`. 1 red: condition 2's resume.
- **D7**, the arms keep the setup's mode: the line `ctx.settingsMode = step0b.mode;` removed. 5 red: the end-to-end fallback
  week among them.
- **D8**, the pre-read under the setup's mode: `settingsMode: weekModeOnDiskOf(out, setup.sha256, s.settings_mode), lang` →
  `settingsMode: s.settings_mode, lang`. 2 red: an arms run again on a finished fallback week, and F1.
- **D12**, the judge under the setup's mode: `const mode = summary.value.settings_mode;` → `const mode = s.settings_mode;`.
  1 red: the end-to-end fallback week.
- **D13**, the report's mode from the setup: `settings_mode: o.summary.settings_mode, frozen_sha256` →
  `settings_mode: o.setup.settings_mode, frozen_sha256`. 2 red: the end-to-end fallback week, and the record door's
  contract.
- **D14**, `arms` takes a settings mode (condition 4): `optional: ['repilot', 'account'] },` →
  `optional: ['repilot', 'account', 'settings-mode'] },`. 1 red: condition 4.
- **R1**, a passed fallback round not read as a passed pilot (F1): the line `if (pair === 'passed') return false;` (its
  comment with it) removed. 2 red: F1, and F2's stop after the round passed.
- **R2**, no fallback round under way (F2): `} else if (pair === 'under-way') {` → `} else if (false) {`. 2 red: F2's two
  under-way cases.
- **R3**, that round resumed on any release (F2): `if (pin.value.ccrc_release === c.release) return false;` →
  `return false;`. 1 red: F2's release-moved case.
- **R4**, nothing moved aside (F4): the line `if (fallbackRoundDueOf(have.value)) moveFallbackAside(c.out, c.setupSha256, round);`
  removed. 10 red: F4, fix round 2's F2 and the re-pilots of a failed fallback week among them.
- **R5**, moved aside whatever the setup: the same line → `moveFallbackAside(c.out, c.setupSha256, round);`. 1 red: the
  fallback setup's re-pilot.
- **R6**, copied but never removed (F4): `rmSync(path.join(out, rel), { force: true });` → `;`. 10 red, as R4.
- **R7**, the flag reaches step 0b whatever the pair says:
  `reprobe: open.some((st) => st.next.length > 0), repilot, skill });` →
  `reprobe: open.some((st) => st.next.length > 0), repilot: flags.repilot === true, skill });`. 3 red: F1 and both F2
  resumes.
- **F3a**, a week with arm batches may fall back (F3): the line
  `if (step0bResultOf(c.out, step0bRel('fallback'), c.setupSha256).state === 'absent' && readArmManifests(c.out, SECTION).length > 0) return null;`
  removed. 1 red: F3.
- **F3b**, arm batches refuse even a fallback week's own resume: in that line,
  `if (step0bResultOf(c.out, step0bRel('fallback'), c.setupSha256).state === 'absent' && readArmManifests` →
  `if (readArmManifests`. 2 red: an arms run again on a finished fallback week, and F1.
- **G1**, the pin not read on the flagless path (fix round 2, F1): the line `if (pilot > roundOf(have.value)) return null;`
  removed. 2 red: both flagless cases, on a moved build and on the same build.
- **G2**, the fallback round's runs named without their pilot (fix round 2, F2):
  `repilot: false, pilot: fb.pilot }, fb.round)` → `repilot: false }, fb.round)`. 1 red: the closed re-probe's runs case.
- **G3**, the composer takes a pilot that is no round: the line
  ``if (pilot !== undefined && (!Number.isSafeInteger(pilot) || pilot < 0)) throw new TypeError(`step0bRoundName: pilot ${String(pilot)}`);``
  removed. 1 red: the composer case.
- **G4**, the composer drops the pilot from the name: ``${pilot === undefined ? '' : `.p${pilot}`}`` → nothing. 2 red: the
  composer case and the closed re-probe's runs case.

The lane (`deploy/history-quiz-unattended.mjs`)
- **L1**, the done tick carries no word (condition 3): `word: failed ? (w.word ?? 'failed') : weekModeWordOf(w),` →
  `word: failed ? (w.word ?? 'failed') : null,`. 1 red: the fallback week's done tick.
- **L2**, the word whatever the mode: `return plainObject(w) && w.settings_mode === 'fallback' ? FALLBACK_WORD : null;` →
  `return FALLBACK_WORD;`. 5 red: the restricted CONTROL and older lane cases.
- **L3**, the summary read without its sha: the line `if (sha256Of(bytes) !== sha) return null;` removed. 1 red: the sha
  case.
- **L4**, the summary read without its kind: `return plainObject(v) && v.kind === SUMMARY_KIND && SETTINGS_MODES` →
  `return plainObject(v) && SETTINGS_MODES`. 1 red: the kind case.
- **L5**, the summary's mode not ranged: `&& SETTINGS_MODES.includes(v.settings_mode) ? v.settings_mode : null;` →
  `? v.settings_mode : null;`. 1 red: the same case's unknown mode.
- **L6**, the mode not recorded on the week row: the line `if (act === 'arms') w.settings_mode = summaryModeOf(p.summary, r.sha);`
  removed. 5 red: the first-run pin and the fallback week among them.
- **L7**, the lane passes a settings mode to the quiz-section acts (condition 4): `const baseFlags = (ctx, p) => ({ out: p.out,` →
  `const baseFlags = (ctx, p) => ({ 'settings-mode': SETTINGS_MODE, out: p.out,`. 5 red: the first-run argv pin among them.

*Table 2. 36 mutants at fix round 2, 35 killed. D4 is equivalent at this code, for the reason given at its row. Round 0's D9
and D10 are retired (departure two-guards-retired). Its D11 is now R4 to R6.*

## 5. Known limits

- **Nothing here is proven on the fleet box until the lane's next pilot runs it.** The fallback round's other eleven checks
  have never been measured there. W49's probe read only the skill. Any of them can fail; the week then stops on the
  fallback round's own detail.
- **The fallback mode drops the account's user settings source and runs with hooks off** (`--setting-sources
  project,local`, `disableAllHooks`). A fallback week therefore measures the arm in a different setting from restricted's.
  The report records which.
- **A resumed fallback week on a new build re-probes under fallback, not restricted.** Restricted is measured again only by
  a re-pilot. Such a re-probe replaces the passed fallback result, as a restricted re-probe replaces a passed restricted
  one. If it fails, the week stops `pilot-failed`. A re-pilot on a new key starts a new pilot only when no arm batch was ever
  planned on the week. Otherwise the re-pilot refuses `out-refused`, as before (fix round 2, review 4411's F3). A re-probe
  runs only while questions are open, which usually means arm batches exist.
- **A fallback round can spend the room the arms needed** (fix round 1, F5, ruled). The round is not checked against an
  estimate of its cost before it starts. A week with little room left can pass its fallback pilot, then stop short on
  `budget-exhausted` with no report.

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
- **under-way-by-key** (fix round 1, F2): a fallback round with no result counts as under way only while the pin names its
  pilot's round on the key the pin was written on. On a new key the re-pilot is a new pilot. That is the shape 2026-W49 is
  in: its round 0 fell due a fallback round that never ran, and its re-pilot comes on the release that carries this fix. Read
  by release alone, as a restricted round under way is, that re-pilot would refuse `repilot-release-moved`. Fix round 2: the
  pin also rules the flagless path. A pin above the restricted result's round (a pilot a re-pilot closed) answers no fallback
  round whatever the key, so an act without the flag fails closed there. A pin on the restricted result's round (a first
  pilot, or a re-pilot's own round) lets the act run, or resume, that pilot's fallback round, and the key is not asked there:
  the lane passes the flag only on the permit's key, and an act without it may resume only its own pilot's round.
- **fallback-week-resumes-past-batches** (fix round 1, F3): "null when any arm manifest exists" is read as "never falls back
  once an arm batch exists". A fallback week's own resume, with arm batches and its pilot's fallback result standing, still
  reads that result. Otherwise every fallback week would stop `pilot-failed` at its first resume.
- **aside-under-the-pilot-round** (fix round 1, F4): a moved-aside fallback result is named by its pilot's round, the
  restricted round's, not its own, so a fallback re-probe's round can never collide with the next pilot's kept copy. Fix
  round 2 makes that hold on every path: since no act runs a closed pilot's fallback round (the pin rule), a second fallback
  result for pilot N can no longer be written and then moved over its kept copy. What it does not cover: the kept copy is the
  last fallback result of its pilot. A pilot whose fallback round passed and then failed its re-probe keeps only the failed
  re-probe, as before. The run folders are not moved; it is the pilot in their names that keeps two pilots' runs apart (F2).
- **two-guards-retired** (fix round 1): round 0's guards D9 (the pre-read's due check) and D10 (a fallback result of an
  earlier round run again) are gone. Since a re-pilot moves the last pilot's fallback result aside, no such result can stand,
  so no case could make either guard matter. The move itself is guarded (R4 to R6).
- **d4-equivalent-guard-kept** (fix round 2): the pilot-word check in `fallbackRoundOf` (mutant D4) became unkillable once
  the pin rule (G1) answered first in the one state where it mattered. Unlike D9 and D10 it is kept, because it states
  condition 1 itself and a later change to the pin rule would make it bite again. Table 2 gives the reason at its row.
