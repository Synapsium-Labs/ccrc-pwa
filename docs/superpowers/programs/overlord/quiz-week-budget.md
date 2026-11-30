# Overlord: the weekly quiz stops at its judge on the week's budget (run 4431)

The note of run 4431 (programme `overlord`, wave 284), for the coordinator to fold into the programme ledger. No D-number
was issued, so departures are named by slug. It reads after the note of the pilot's fallback round
(`quiz-pilot-skill-restricted.md`, #3862), whose known limit this week met.

## 1. What happened

Week 2026-W49 stopped at the judge: refused, word `budget-exhausted`, detail `spent 16918 of 15149`. It was the first
week on this lane whose pilot passed, under the fallback mode (#3862), and the first whose arms ran.

## 2. What was measured (step 0, read only)

Read on the fleet box from the unattended runner's own records under `~/.ccrc/quiz/`: the state file, the journal, and the
week's spend ledger (`spend.jsonl`), arms summary, arm batch manifests and judge inputs, for names, words and numbers only.
Nothing was run.

**The unit.** A run's spend is in token-equivalents: input, cache creation, cache read and output tokens added, unweighted,
charged as the larger of the result event's usage and the sum of the assistant messages' usage. The week's budget is
5,000,000, the operator's weekly cap (OQ3). It is a field of the one setup (`setup.1`, made 2026-11-22), which every week
pins by its sha. The lane's `BUDGET` constant is read only when a setup is made, so changing the constant alone changes no
week.

| Phase | Runs | Token-equivalents |
|---|---|---|
| Pilot 1 (release v0.0.1579, before #3862): restricted round r0 | 8 | 309,038 |
| Pilot 1: the skill probe under fallback, r0 | 1 | 16,068 |
| Pilot 2 (release v0.0.1589, #3862, a new key): restricted round r1 | 8 | 309,597 |
| Pilot 2: the skill probe under fallback, r1 | 1 | 16,065 |
| Pilot 2: the full fallback round, p1.r1 (passed) | 8 | 327,063 |
| **Step 0b in all** | 26 | **977,831** |
| Arms batch 1 | 10 | 1,031,047 |
| Arms batch 2 | 10 | 1,023,676 |
| Arms batch 3 | 10 | 986,946 |
| Arms batch 4 | 10 | 947,864 |
| Arms batch 5 | 1 | 17,487 |
| **Arms in all** (41 questions, all answered, no retries, no stop) | 41 | **4,007,020** |
| Spend before the judge | | 4,984,851 |
| The judge's cap (the budget less that) | | 15,149 |
| Judge (6 of 22 jobs) | 6 | 20,338 |
| **The week** | 73 | **5,005,189** |

*Table 1. W49's spend ledger by phase.*

- **The judge needed about 74,600.** The arms left 22 answers that were not correct, one judge job each. Six ran, at
  3,274 to 3,448 (mean 3,390). The gate refused at 16,918, when five had landed; the sixth was in flight and landed after
  it. All 22 would have cost about 72,000 to 75,900 at that range.
- **An arm run** costs 16,502 at least, 87,644 at the median and 308,713 at most.
- **W49 whole would have needed about 5,059,000**, about 59,000 over the budget.
- **The next tick cannot finish W49.** The week is closed `failed`. Only a week closed `pilot-failed` is reopened, so every
  later tick this week records done and refused on `budget-exhausted` and spends nothing. Under the code it ran, the judge
  could not resume in any case: its own rows already exceeded its cap. Week 2026-W50 starts fresh.

## 3. The cause

The week's one budget pays for every step 0b round as well as for the arms and the judge, and the arms take about 4.0M of
the 5.0M, which leaves about 0.92M for pilots. W49 ran one and a half pilots (978k of step 0b, two restricted rounds among
them), because #3862 landed mid-week and the lane piloted the week again on the new key; that left the judge 15k of the
75k it needed.

**A week with one pilot fits, narrowly.** One pilot that runs both rounds, then the arms and the judge, projects to about
4,734,000 (restricted ~309,600, probe ~16,100, fallback round ~327,100, arms ~4,007,000, judge ~74,600), 266,000 (5.3%)
under the budget. So the overrun is not in every week by construction. The margin is thin: any re-pilot or re-probe in a
week adds 325,000 to 653,000, arm spend 6.6% above W49's goes over, and W49's is the only arms measurement there is.

## 4. The options costed

None touches a gate-code file of the history programme.

| Option | What it changes in the measurement | Files | Cost |
|---|---|---|---|
| (a) Raise the week's budget by both rounds (~653k) | Nothing in the arms or the judge. The budget is frozen in `setup.1`, so this needs a new setup (re-sourced, at `setup.1`'s 136,382; a new question list under a new setup sha; a re-setup trigger in the lane) or a driver-side week budget (a change to the driver's flag contract). It raises the weekly cap by 13% to about 5.65M. A week of two full pilots and a probe (2 × 652,725 + 16,065 + arms 4,007,020 + judge ~74,600, about 5.40M) fits; a week of three full pilots (3 × 652,725 + 4,007,020 + ~74,600, about 6.04M) still fails (corrected in fix round 1, review 4458 F6) | the lane, and the driver if done there | medium |
| (b) Skip the restricted round on a build whose restricted round already failed on the skill alone, with the probe listed, in an earlier pilot of the lane | Restricted is no longer measured each week on a build already known to fail it; the week's step 0b holds a fallback result with no restricted one beside it. It saves ~325,700 a week, lowers a one-pilot week to ~4.41M, and would have fitted W49. It bends the history coordinator's condition 1 (the fallback round would run on a recorded refusal, not this pilot's own), and it reworks the pair logic of #3862's fix rounds | the driver and its pilot decider, probably the lane | medium to high |
| (c) Reserve the judge's share before the pilot and the arms spend | The arms' cap drops by the reserve. A week does not finish because of it: W49 would have stopped in the arms instead, with no report either way | the driver | small; not a fix alone |
| (d) Charge step 0b to its own allowance, not the measurement's | The arms' gate and the judge's cap leave out the week's step 0b rows, so the arms and the judge always get the whole 5M; step 0b runs under its own cap. The ledger still records everything. Weekly spend is bounded by 5M plus that cap, so it is a raise of the weekly cap by the cap ruled | the driver only; `history-replay.mjs` untouched | small |

*Table 2. The options, as costed in the step 0 status.*

**Recommended: (d), with a pilot allowance of 1.0M** (one full pilot and a re-pilot's restricted half; W49's 978k fits).
The coordinator chose it. It raises the operator's weekly cap from 5.0M to at most 6.0M, so it went to the operator as an
item.

**Ruled (pilot-allowance-ruled):** the operator said yes on 2026-11-30 (item 784): a separate pilot allowance of 1.0M,
the week at most 6.0M. The coordinator's go named the shape below.

## 5. The fix

All of it is in the single-arm driver, `deploy/history-quiz-single.mjs`. `history-replay.mjs` and the other gate-code files
are untouched. The driver's own batchGate is called as it stands.

- **`PILOT_ALLOWANCE = 1000000`**, named once, beside the driver's other week values, its comment naming the operator's
  ruling of 2026-11-30.
- **`spendPartsOf(rows)`** (pure) splits the week's ledger by its rows' names: `pilot`, every row under `quiz/step0b/` (each
  restricted and fallback round, and the skill probe); `judge`, the judge's rows as `judgeSpentOf` reads them; `arms`, every
  other row; and `total`, every row.
- **Two gates in `arms`** (`phaseGateOf`). Step 0b spawns behind the `pilot` gate, which stops once step 0b's rows reach the
  allowance, on the driver's own word `pilot-allowance-exhausted`, before any arm runs. The arms spawn behind the `arms`
  gate, which stops once every row outside step 0b reaches --budget, on `budget-exhausted`. Each then calls batchGate for its
  limits half, with the room it measured put in whole-ledger terms (the ledger's total, less the phase's spend, plus its
  cap). So batchGate's budget half, reading the ledger again, can only stop a run that landed between the two reads.
- **The judge's cap** (`judgeCapOf`) is --budget less the `arms` part, so step 0b's rows no longer eat the judge's share.
  Its detail text is unchanged.
- **The ledger is unchanged.** It records every row, and the arms summary's and the judged file's `spend` stay the ledger's
  total (`spentSoFar`).
- **The bound is soft** (fix round 1, review 4458 R1; the coordinator kept the stops soft, since a hard stop would cut
  batches or shrink what a week measures). Both stops are soft, as batchGate's always was: step 0b can end up to its batch's
  concurrency in whole runs past 1.0M, and the arms with the judge up to two whole runs past --budget, so a week can end
  near 6.7M at worst.
- **One path ends on another word** (fix round 1, review 4458 F2). When the allowance runs out exactly at stage B's skill
  probe, the probe records the skill `unmeasured` and the act ends `pilot-failed`, not `pilot-allowance-exhausted`. The lane
  may then re-pilot on a new key (it needs a changed key, at most `PILOTS_MAX` pilots), which spends a pilot slot. That
  re-pilot spawns nothing and stops on `pilot-allowance-exhausted`, so the bound holds. The old code had the same shape with
  `budget-exhausted`.

The lane's behaviour is not changed. Its `BUDGET` is still the setup's --budget, the arms' and the judge's 5M. The lane
closes a week `failed` on the new word as on any word it cannot resume (it is not in `RESUMABLE_WORDS`). Fix round 1
(review 4458 F1) corrected the old rule where live text still stated it, comment and doc text only: the driver's re-pilot
line, the lane's header (its week bound and its re-pilot paragraph), the weekly timer unit's comment and the record
runbook's paragraph on what a run spends. Since the driver and the lane are pilot files, the release that carries this
changes the pilot key, as every change to them does.

## 6. Tests and mutant rows

Red first: commit `test(quiz): … (red)` added four cases to `server/test/history-quiz-single.test.ts`, and all four failed
on `main`'s driver:
- the allowance and the ledger's split (`PILOT_ALLOWANCE` is 1,000,000; `spendPartsOf` over a table of rows, two of them
  named like step 0b but not under its prefix);
- W49's measured shape: --budget 1 past W49's spend before the judge, W49's five step 0b rows and its arms' 4,007,020
  planted on the ledger, and the judge runs every job (`judged + judge_failed` equals the job count since fix round 1,
  review 4458 F7), its file's spend the whole ledger;
- a pilot that reaches its 1.0M stops at the pilot on `pilot-allowance-exhausted`, spawning nothing, with no arm batch;
- one pilot and a re-pilot's restricted half (W49's 977,831 of step 0b) under a --budget set to the arms' and the judge's
  measured need, which run whole, with the summary's spend the whole ledger.

Eight earlier cases moved, each saying so in its own comment (fix round 1, review 4458 F5, corrects the count of six
this note first gave; the five bullets always covered all eight):
- the driver's own words gain `pilot-allowance-exhausted`;
- three cases that stop the arms at the budget (`week({ budget: '600' })`) now set `100`, under one arm batch: 600 was
  reached only because step 0b's rows counted;
- the fix round 1 (F3) pair measures the arms' spend without step 0b's rows, and the extra arms-side row it plants is no
  step 0b row;
- run 4398's (b) case now reaches the pilot's allowance, not --budget, before the fallback round, and stops on the
  allowance's word. The rest of the allowance is planted as an earlier ledger row by the recheck stand-in, once the week's
  --out exists and before any fallback run;
- the re-pilot case "both pilots spend on the week's one ledger" is retitled for the allowance. Since fix round 1 (review
  4458 F4) it also asserts the pilot's share through `spendPartsOf`: the first pilot's whole spend is the pilot's, and
  both pilots' rows stay inside the allowance.

Fix round 1 (review 4458) also reworded one stale test comment (F5: a re-probe now spends from the allowance) and added one
case (F3): a passed pilot whose rows are planted up to the 1.0M before the arms' first preflight. The arms then run whole,
and the judge after them. It is green on the fix and red under M11.

Each mutant was run against a plain copy of the tree in the session's temp root, never the work tree. Each replaces one exact
text, which occurs once in `deploy/history-quiz-single.mjs`, and runs `history-quiz-single` whole. The count is the number of
red cases.

- **M1**, the arms' gate counts step 0b's rows: `const spent = phase === 'pilot' ? parts.pilot : parts.total - parts.pilot;`
  → `const spent = phase === 'pilot' ? parts.pilot : parts.total;`. 4 red: the re-pilot inside both caps, F3's pair, the
  ruling 5 out-refused case.
- **M2**, the pilot's stop never takes its own word: `if (spent >= cap && phase === 'pilot') {` → `if (false) {`. 2 red: the
  pilot at its 1.0M, and run 4398's (b).
- **M3**, the pilot capped at --budget: `const cap = phase === 'pilot' ? PILOT_ALLOWANCE : budget;` → `const cap = budget;`.
  7 red.
- **M4**, step 0b behind the arms' gate: `gate: pilotGate, claim, expected,` → `gate, claim, expected,`. 2 red: the pilot at
  its 1.0M, and run 4398's (b).
- **M5**, the judge's cap counts step 0b's rows again: `arms: total - pilot - judge, total };` → `arms: total - judge, total };`.
  5 red: W49's shape, the split's table, the re-pilot inside both caps, F3's pair.
- **M6**, step 0b's rows read by substring: ``if (row.name.startsWith(`${SECTION}/step0b/`)) pilot += row.tokens;`` →
  `if (row.name.includes('step0b')) pilot += row.tokens;`. 1 red: the split's table.
- **M7**, batchGate given the phase's cap, not the room in whole-ledger terms:
  `batchGate({ out, home, accountId, budget: parts.total - spent + cap, limits })();` →
  `batchGate({ out, home, accountId, budget: cap, limits })();`. 4 red: the re-pilot inside both caps among them.
- **M8**, no limits half: the same line → `;`. 20 red: every limits stop on the pilot's and the arms' paths.
- **M9**, the allowance doubled: `export const PILOT_ALLOWANCE = 1000000;` → `export const PILOT_ALLOWANCE = 2000000;`. 1 red:
  the split's table.
- **M10**, the word left out of the driver's own: `'account-moved', 'pilot-allowance-exhausted', ...SKILL_WORDS]` →
  `'account-moved', ...SKILL_WORDS]`. 4 red: the words pin, the pilot at its 1.0M, run 4398's (b), the split's table.
- **M11** (fix round 1, review 4458 F3), the arms' gate also refusing once the pilot's rows reach the allowance:
  `const spent = phase === 'pilot' ? parts.pilot : parts.total - parts.pilot;` →
  `const spent = phase === 'pilot' ? parts.pilot : (parts.pilot >= PILOT_ALLOWANCE ? cap : parts.total - parts.pilot);`.
  1 red: the passed pilot at the 1.0M whose arms run. Before fix round 1 it survived the whole suite.

*Table 3. 11 mutants, 11 killed. M1 to M10 were run at the first round's code; fix round 1 changed no code line they
replace.*

## 7. Where things stand

- **Agreed:** the diagnosis, (d), and the operator's 1.0M allowance.
- **Later:** the first week on this code is the measurement. W50 should run one pilot (~653k of the 1.0M) and the arms and
  the judge inside 5M (~4.08M).

## Departures

- **budget-frozen-in-setup**: the brief named the lane's `BUDGET` as how the week's budget is set. It is read only when the
  setup is made; every week reads the frozen setup's field, so the constant alone moves nothing.
- **pilot-allowance-ruled**: the operator's yes of 2026-11-30 (item 784) to a separate 1.0M pilot allowance, the week at most
  6.0M.
- **allowance-in-the-driver**: the go said "a constant beside the week budget" and "the driver only". The week's budget is a
  setup field and the lane's `BUDGET`, both outside the driver, so `PILOT_ALLOWANCE` sits beside the driver's own words, the
  one place in the driver that names week values, and its comment names the ruling. It is not a setup field, so no new setup
  is needed and every existing week reads it at once.
- **own-word-in-the-driver**: `pilot-allowance-exhausted` is one of the driver's own words (`QUIZ_SINGLE_REASONS`), not a
  `DRIVER_REASONS` word, so `history-replay.mjs` is untouched. The lane closes a week on it as on any word it cannot resume,
  and the status route takes any word of its token shape.
- **lane-comment-left** (retired in fix round 1): the lane's header said the pilot "counts toward the week's one --budget".
  The review found it and three more places stating the old rule (F1), and the coordinator ruled them corrected in this PR
  (section 5).
- **red-fixture-reason**: two new cases are red on `main` for a fixture reason (fix round 1, review 4458 F7, names the
  second). The fourth case is red at its fixture line: the first pilot stops on `budget-exhausted` under a --budget set to
  the arms' and the judge's need, which is the old reading it tests against. The third case ("a pilot that reaches its
  1.0M") is red because `PILOT_ALLOWANCE` does not exist on `main`: the planted amount is not a number, the ledger line is
  malformed, and the act refuses `out-refused`. It fails before and passes after, and its green side asserts the exact word
  and detail; mutants M2, M4 and M10 carry the behaviour.
- **runbook-ledger-edit** (fix round 1): the record runbook is an existing file under `docs/superpowers/programs/`, which a
  feature pull request may not edit, so the head commit carries a `Ledger-Edit` trailer naming the coordinator's ruling.
