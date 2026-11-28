# W2 home requests, PR A: task note

The task note of the W2 piece "Home: requests and next steps", PR A: plan
[`w2-home-requests.md`](../../plans/2026-11-16-overlord-w2/w2-home-requests.md) Tasks 1 to 3, with its open questions that
touch PR A and its sections 3, 4 and 5. It records what Step 0 measured on `main`, what was built, every departure by slug,
the mutation rows and the characterization counts. The coordinator folds it into the programme ledger; this pull request
edits no plan, spec or ledger. No deviation number was allocated, so none is defined here.

**Built in two stages.** Stage 1 (Task 1 whole, the spend half of Task 2, the move half of Task 3) needs only `main`. Stage 2
(the request facts reader and the tap) needs request ids A (#3656) on `main` and starts from one merge of it.

**Design rule.** A next step is decided by the server from its own rows (the run rows, the watcher's pull-request reading and
the request record), and the tap goes through the product's own prompt route: the piece adds no dependence on the coding
harness.

## 1. Step 0: what `main` held

Measured at `aca53aa3c4` (2026-11-28), against the plan's snapshot of `fe887521f`.

| Question | Plan said | `main` holds |
|---|---|---|
| The request's state | `RequestState` | `overlordRequestStore.ts#RequestRow.state` is the stored word, a `string`: a word this build lacks is carried as it is. |
| The merge-queue word | read through `prstate.ts#PrQueueRead` | `PrQueue` is a type of `server/src/prstate.ts`; `coord/landing.ts` (L1) already takes it as a type-only import, which `nextStep.ts` copies. |
| The run's state | `RunState` | `RunState` holds `unknown`, the word a newer build's state reads as. |
| The spend summation | "forecasts B's summation", exported or inline | Inline: `server/src/coord/portfolio.ts#spendEntry`, private, with the per-wave median beside it. Task 2 moves the summation (not the per-wave median) to `server/src/coord/spend.ts#spendOfRuns`. |
| The live readings | "forecasts B's usage port" | `portfolioStore.ts#SpendUsageRead`, adapted by the watcher's `liveSpendReading`: `reading`, `none`, `unreadable` and `not-ready`. |
| The run's spend verdict | — | `programmeMeasures.ts#runSpendVerdict`, the one owner of a reading's window, freshness and conversation tests. |
| The Overlord's bound session | "the bound session" | `CoordStore#designationRead`: `designated` with its session, `not-designated`, `unmeasured`. No bind time is stored. |
| The readiness answer | `ReadinessWire` | Unchanged since the plan. Served by `overlordRoutes.ts`'s readiness handler from `deps.readiness()`. |
| The prompt route's tail | known id, `renewing`, the draft rule, `sendPrompt`, the W1a mark | The same, plus what the Overlord's private store B put in: the designated session's prompt is recorded, not typed (`promptTargetVerdict`, `recordOperatorPrompt`), and `sendPrompt` carries a `recheck` whose `target-moved` answer returns to the route before the refusal log and the mark. |
| `unmeasured` in the refusal table | — | Already a word (502). The tap's two new words stay `no-owner` and `no-coordinator`. |

## 2. Departures, by slug

- **`next-step-reads-stored-state-words`**: `nextStepFor` and `tapTargetOf` take the request's state as the stored word. A
  word this build lacks answers `state-unmeasured` (a seventh none reason, above Table 1's row 1) in the decider, and the
  existing `unmeasured` refusal in `tapTargetOf`: never "not in progress", never "no owner". A run whose state is `unknown` or
  a word this build lacks answers `state-unmeasured` where rows 10 and 11 would read it.
  *Why a seventh reason.* The plan's six reasons cannot carry this case honestly. Row 1's `not-in-progress` is a measured
  fact, and it would misreport a word from a newer build that may well mean "in progress". `pr-unmeasured` would blame a
  pull request whose state was read fine. Folding "we could not read the state" into either is the overloaded null the
  plan's §3 forbids, because the operator does something different for each: nothing for "not in progress", and wait or
  upgrade for an unreadable word. *What the operator sees:* no next-step button, and the row's reason line reads "the
  request or its run carries a state this build cannot read" (`NEXT_STEP_NONE_MAP['state-unmeasured']`), which PR B
  draws as it draws the other six.
- **`queue-unmeasured-is-pr-unmeasured`**: Table 1's row 8 names the queue word `absent`; `unmeasured` (asked, and GitHub did
  not answer) is the same "no evidence" to the landing lane, so row 8 answers `pr-unmeasured` for both. Without it an
  unmeasured queue fell through to `none-obvious`.
- **`open-pr-without-a-number-is-unmeasured`**: the one open or draft pull request with no number cannot be named in the tap's
  text, so it answers `pr-unmeasured`.
- **`review-unmeasured-reads-in-table-order`**: row 9 runs before row 10, as the table orders them, so a `merging` run whose
  review facts are `unmeasured` answers `pr-unmeasured`. The plan's test line "merging answers land-it whatever the review
  facts" is read as "whatever the measured review facts". An `awaiting-review` run with no measured entry time reads as
  unmeasured review facts.
- **`next-step-queue-type-from-prstate`**: `nextStep.ts` imports the type `PrQueue` from `../prstate.js`, type only, as
  `coord/landing.ts` does; the plan said "imports `shared/` only".
- **`spend-types-in-their-own-shared-file`**: `RequestSpend`, the Overlord's spend and the readiness answer's one reader live
  in a new `shared/overlordSpend.ts`, not in `shared/overlordRequests.ts` and the readiness piece's shared file, which other
  pieces in flight hold.
- **`overlord-spend-through-the-run-verdict`**: `overlordSpendOf` judges the bound session's reading through
  `runSpendVerdict` (no window, the registry's current conversation), so freshness keeps one owner. Its unmeasured reasons
  are `unbound`, `designation-unmeasured`, `absent`, `unreadable`, `not-ready` and `stale`: the plan's three, plus one per
  arm the reading and the designation already tell apart.
  *What the run verdict is.* `programmeMeasures.ts#runSpendVerdict` is forecasts B's single judge of whether a usage
  reading is a session's cost. A reading counts only when all of these hold: it sits in the run's window; no turn
  started after it was rendered and no background work was live (freshness); the session was not dispatched again; it
  was taken in the registry's current conversation and the run's own; and a resumed run's `/clear` went through.
  *Why the Overlord's figure goes through it.* HQ9 names `stale` but does not define it. The verdict is the definition
  the programme and request spend already use. The bound session has no run window, so it is judged with
  `dispatchedAt: 0` and `closedAt` set to the reading's own time, so only freshness and the conversation test can fail
  it. A second freshness test written beside the verdict would give one rule two writers, against the plan's
  "Consolidate".
- **`prompt-session-under-inject`**: the prompt route's tail lives at `server/src/inject/promptSession.ts`, not
  `server/src/promptSession.ts`: the `inject/**` row of the architecture spec's path table already places it in C3, so the
  piece needs no edit of that table. `nextStep.ts` and `spend.ts` sit under `coord/**`, C5, for the same reason.
- **`prompt-tail-move-updates-three-censuses`**: the move commit also changes three census tests, because they record
  where `sendPrompt` is called: `injected-prompts-characterization.test.ts` and `lane-draft-never-blocks.test.ts` name
  `inject/promptSession.ts#promptSession` where they named the route, and `single-definition/injected-prompts.test.ts`'s
  operator-text site is `promptSession`'s `text` (its control case plants there too). The prompt route's characterization
  changes no line.
- **`moved-summation-carries-its-mutants`**: twelve `PORTFOLIO_FOR_SET` mutants targeted the summation's text (`P-FOR-W2`
  to `W9`, `W12`, `W15`, `W16`, `W18`); they moved to `spendSets.ts` under the same ids and run against `spend.ts`. The plan's
  S1 is `P-FOR-W3`, S2 `P-FOR-W4`, and S3 ("sum the coordinator's session") reads as `P-FOR-W12`, a run outside the work and
  review kinds summed: the summation sees runs, never a coordinator.
- **`readiness-spend-reader-reuses-read-failure`**: `readinessSpendOf` answers `OverlordSpend | ReadFailure`, the one
  absent-or-unreadable vocabulary of `shared/agent-protocol.ts`, as the vocabularies census requires.

## 3. Stage 1: what was built

Seven local commits on `ws/overlord-w2-home-requests-a`, nothing pushed:

1. The portfolio's spend answers pinned (`portfolio-spend-characterize.test.ts`, 45 cases, green on `main`'s code).
2. The move: `portfolio.ts#spendEntry`'s summation to `spend.ts#spendOfRuns`, unchanged; the 45 cases and the portfolio
   suite (80) pass unchanged.
3. The prompt route's answers pinned (`prompt-session-characterize.test.ts`, 41 cases through HTTP alone, green on `main`'s
   code).
4. Task 1: `shared/nextSteps.ts` (the three texts, `nextStepPrompt`, the none reasons) and `coord/nextStep.ts`
   (`nextStepFor`, `tapTargetOf`). The cases (`next-step-cases.ts`: 118 for the decider, 14 for the tap target, with an
   independent reader of the table over every combination) were written by a subagent that never opened the decider.
5. The move: the prompt route's tail to `inject/promptSession.ts#promptSession`; the 41 cases and every prompt route suite
   pass unchanged. `server.ts`: 9 lines in, 10 out against `main`, the readiness wiring included.
6. Task 2's spend half: `overlordSpendOf`, `shared/overlordSpend.ts` (the wire type, the unmeasured words, the one reader),
   and `spend` beside the readiness wire on `GET /api/overlord/readiness`, additive: with no usage read wired the answer is
   the readiness wire alone. The four deciders join the mutation floors.
7. The twelve moved mutants leave `portfolioSets.ts`.

No new route, no migration, no `shared/api.ts` line. What a running box gains at merge, stage 1 alone: the readiness read
carries the Overlord's spend; nothing else a session or the console sees changes.

## 4. Stage 2: the tap's text and the injected-prompts census (written ahead of the build)

The census (`single-definition/injected-prompts.test.ts`) checks every `sendPrompt` call site. Each site's text must
either reference `INJECTED_PROMPTS` or be one of the `OPERATOR_TEXT_SITES`. The tap adds no call site: `nextStepTap.ts`
passes `nextStepPrompt(step, …)` as `promptSession`'s `text`. So the census names it under the existing site,
`inject/promptSession.ts`'s `sendPrompt(text)`, and that entry's count stays 1. Stage 2 widens only the entry's comment,
to say both callers: the typed body and the tap.

The text is not free operator text: the operator does not write it. It is always one of three fixed sentences from
`shared/nextSteps.ts`, which `next-step.test.ts` pins in one home. The server fills in only the request, run and PR
numbers. Even so, it is the operator's prompt, and so it does not go into `INJECTED_PROMPTS`:

- That list holds what ccrc types into a pane on its own initiative.
- Its readers sort a pane line by it. The chat's `turnOrigin` (`pwa/src/overlord/chatWords.ts`) reads a match as
  `ccrc`'s, not the operator's.
- The spec's §3.8 says a tap is the operator's own prompt to a coordinator, and it carries W1a's
  `operator-at-programme` mark (HQ7). A row in the list would make the coordinator's transcript and the console show the tap
  as a system line.

To keep the census from losing the distinction, stage 2 adds one pin: the only text `nextStepTap.ts` passes to
`promptSession` is a `nextStepPrompt(...)` call. With it, the tap cannot send free text through the operator site.

## 5. Mutation rows

| Key | Mutants | Killed | Floor |
|---|---|---|---|
| `server/src/coord/nextStep.ts#nextStepFor` | 26 (N1 to N10, N12 to N27) | 26 | 1 |
| `server/src/coord/nextStep.ts#tapTargetOf` | 6 (N11, T1 to T5) | 6 | 1 |
| `server/src/coord/spend.ts#spendOfRuns` | 15 (twelve moved `P-FOR-W` rows, S4, S7, S8) | 15 | 1 |
| `server/src/coord/spend.ts#overlordSpendOf` | 10 (O1 to O10) | 10 | 1 |
| `server/src/coord/portfolio.ts#portfolioFor` | twelve fewer, the rest unchanged | all | 1 (unchanged) |

One spend mutant was left out as equivalent: widening the rows' filter to every run changes nothing, because a row is only
looked up by a listed run's id. In this workspace the floors test's two `pwa/src/face/mood.ts` keys fail their baseline
with `Cannot find package '@ccrc/ui'` (the pwa and ui packages are not installed here or on the test box's checkout); they
do not touch this piece.
