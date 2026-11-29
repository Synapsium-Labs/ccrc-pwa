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

Step 0 again, for stage 2, on the merged tree at `ec0c856580`:

| Question | Plan said | `main` holds |
|---|---|---|
| A request's runs | `runs.requestId` | `CoordStore#runsForRequest(requestId, programme)` (#3656), through `run()`'s row mapper; it throws on an unreadable run. A run row carries no `requestId` field, so "the run carries the request" is read as "the run is among that list". |
| The request row | `requestById` | `overlordRequestStore.ts#requestById(db, id)`. The store's one delegate is `requestOwner` (owner and open), which drops the state word the tap's refusal set reads. So the tap's port reads `requestById` itself, as the mail door reads `stampRequestNewsInTx` through `coord.db`. |
| The news writer | `stampRequestNewsInTx` | As planned: bookkeeping, no revision, `'stamped' \| 'closed' \| 'absent' \| 'not-in-transaction'`. Its one caller was the mail door. |
| The review facts | the runs behind `reviewedBy` | `CoordStore#runsReviewing(id)` and `CoordStore#runEvents(id)`. |
| The owner's coordinator | `programmeCoordinator` | As planned: the lowest open claimed run's `claimedBy`, or null. |
| The PR reading at the tap | the watcher's | `FleetWatcher#currentPrStates()` carries the number. The queue word is kept in a private map with no accessor (only the landing sweep reads it), so the facts reader takes it through a port. |
| The live spend rows | forecasts B's usage port | Read inline in `portfolioStore.ts#w2Facts`, with the terminal-states SQL list that only `store.ts` spells. So the facts reader takes them through a port. |
| The refusal table | the prompt route's group | The designated session's groups are held against the spec's Table 11.6, which lacks the tap's words (`tap-words-in-their-own-group`). |
| The pair ruling door | — | Now `POST /api/programme-pairs/rule` with the key in the body (#3748). Nothing in this piece calls it or names the old form. |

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

Stage 2's departures, measured against `main` at `ec0c856580`:

- **`request-facts-reads-through-declared-ports`**: `requestFacts(ports, requests, now)` takes the request rows the requests
  read already holds (id, stored state, owner), not bare ids, and reads everything else through `RequestFactsPorts`, which it
  declares: the store's `runsForRequest`, `runEvents` and `runsReviewing`, the watcher's pull-request reading with its queue
  word, and the spend rows with their live readings. PR A wires no production caller, because its one consumer is PR B's
  requests read. That read wires two reads `main` does not expose yet:
  - the watcher's queue word per session: `prQueues` is private, and a copy accessor beside `currentPrStates()` serves it;
  - the live spend rows: they are read inline in `portfolioStore.ts#w2Facts`, and PR B moves that read out to share it.

  Building either here would have been an adapter with no caller.
- **`next-step-reads-work-runs-with-a-session-and-open-terminal-prs`** (was `next-step-reads-open-work-runs-with-a-session`;
  fix round 1, review 4322 F2, option b):
  - **Which runs the decider sees.** Every work run of the request that has a session, with two kinds of closed run left
    out:
    - a closed (`done` or `failed`) run with no measured reading;
    - a closed run whose pull request reads merged, closed or absent.
    So a closed run whose reading is measured and reads open or draft stays in.
  - **What is left out entirely.** Review runs have no pull request, and a run with no session has opened none.
  - **What it keeps, and why.** Table 1 says "any linked run" and "more than one linked run". A failed run whose pull
    request is still open, beside a working run with failing checks, is two open pull requests: `several-prs` (row 4),
    never `fix-checks`.
  - **What it drops, and why.** Row 2 read over a closed run with no reading would hold the request at `pr-unmeasured`
    for good, because a closed run's session is often gone. A closed run with a merged pull request is history.
  - **Spend** still sums every linked run, as `spendOfRuns` decides.
  - **Known limit** (corrected in fix round 2, review 4342 C):
    - The watcher sets a session's reading on each sweep and never forgets one: nothing deletes from its map. A sweep
      reads only the registry rows that are listed and have a workspace.
    - So a closed run whose registry row is gone keeps its last reading for the server's lifetime, not only until the
      next sweep.
    - A stale `open` reading of such a run counts as open. Beside another open pull request it reads `several-prs`.
      When it is the request's only open one and its checks read `fail`, it reads `fix-checks`, offered on a pull
      request that has since merged or closed.
    - Nothing calls the reader yet. The age-out of closed readings is ticketed as `request-facts-age-out-closed-readings`
      and deferred to PR B, the wave that adds the reader's first caller. The watcher is not changed here.
  - **The keep rule sits in the reader** (fix round 2, review 4342 D):
    - Which closed runs reach the decider is decided in this L3 reader, not in `nextStepFor`, because the plan's ports
      put the decider's inputs, "a request's linked runs", in the reader (Task 2's interface). The decider stays a
      function of what it is given.
    - The reader's header now says it applies this one rule and decides no next step.
    - Its open phases are the decider's one list: `nextStep.ts#OPEN_PHASES`, exported and imported, not a second copy.
- **`tap-words-in-their-own-group`**: `no-owner` and `no-coordinator` live in a group of their own,
  `shared/refusal.ts#NEXT_STEP_TAP_REFUSALS` (409 each), spread into `REFUSAL_STATUS`. They are not in the designated
  session's groups, which the refusal-table suite holds against the spec's Table 11.6: a tap is the operator's prompt
  (§3.8), and the table does not list the words. So `refusal-table.data.json` is untouched. Their sentences are
  `pwa/src/lib/refusalWords.ts#NEXT_STEP_TAP_REFUSAL_TEXT`, keyed by the L0 words, in the Renew now table's idiom.
- **`tap-unreadable-is-unmeasured`**: a store read the tap cannot make (the request, its programme's coordinator, its
  runs) answers the existing `unmeasured` (502), never `no-owner` or `no-coordinator`. So no owner, no coordinator,
  unmeasured and a bad body stay four answers.
- **`tap-stale-run-has-its-own-detail`** (fix round 1, review 4322 F3): a `runId` that carries the request for the
  programme that owned it before is a tap built from an earlier read. It is still `bad-request`, with its own sentence:
  "run R carries request N for the programme that owned it before; read the request again". It is told from a body that
  names a run the request never had ("run R does not carry request N") by one read of the run's own programme and its
  runs for the request. A read that fails there is `unmeasured`.
  - The choice between the two sentences is made in the tap, L4 (review 4342 H). Only the detail text varies; the word,
    its status and the fact that nothing is sent are the same either way. HQ4 puts the "run does not carry the request"
    check in the route's branch.
  - `runProgramme` answers `{ programme }` or `absent`, so a programme whose slug is the word `absent` is still a
    programme (review 4342 G).
- **`owned-parent-taps-its-owner`** (review 4322 F4): `tapTargetOf` answers `no-owner` only for a request with no owner (a
  root not yet routed) and for an ended one. The plan also lists "a parent" in three places: HQ5's refusal set, Task 1's
  test line for `tapTargetOf`, and Task 3 Step 4's refusal cases. The oracle case's title now says the same as this
  departure.
  - Nothing makes a parent ownerless: a root routed before its first child keeps its owner. So an owned, open parent is
    tapped to its owning programme's coordinator.
  - That is safe: the coordinator owns the parent's programme, so it is a real addressee for the operator's own prompt.
  - The tap still sends only one of three fixed sentences, and the coordinator still re-measures and rules as its skill
    says.
- **`spend-cases-in-overlord-spend-test`** (review 4322 F7): Task 2 named `request-spend.test.ts`. The spend cases live in
  `overlord-spend.test.ts`, with their builders in `spendCases.ts`, and a request's spend is tested in
  `request-facts.test.ts`.
- **`readiness-wire-checked-against-a-local-stub`** (review 4322 F7): the readiness route case in `overlord-spend.test.ts`
  checks that `spend` sits beside an unchanged wire, using a local stub of `ReadinessWire`. The wire's own W1 fields stay
  pinned by `overlord-readiness-route.test.ts`, which this piece does not touch. No single case runs the real readiness
  lane with `liveSpend` wired.
- **`tap-ports-beside-the-tap`**: the store adapter of the tap's ports, `nextStepTapPorts`, lives in `nextStepTap.ts`, so
  `server.ts` gains four lines: the import, the ports beside `promptDeps`, the branch and its comment. The tap module sits
  under `coord/**`, C5, so the architecture spec's path table needs no edit.
- **`news-stamp-has-two-callers`**: `stampRequestNewsInTx`'s doc said the mail door is its one caller. The tap is the
  second, and it reads the answer as `newsStamped`, so the comment names both.

- **`land-it-line-inside-the-no-admin-pin`**: HQ19's sentence is its own paragraph in
  `wave-lifecycle-5b-landing.md`, right after the **No `--admin`** paragraph, not in the section's opening.
  - `coordinator-skill.test.ts` pins §5b word for word, from its heading to the file's end, in spans that meet end to
    end. So any line there changes a pin.
  - The sentence sits where the reference already says no route bypasses review. The no-admin pin gains the sentence,
    and nothing else in it changes.
  - The sentence is exactly the one in the brief, and `next-step-tap.test.ts` pins it as one line of the file.
- **`next-step-words-through-their-modules-guards`**: the coordination directory's kebab census
  (`mail-routes.test.ts`) admits the words `coord/nextStep.ts`, `coord/nextStepTap.ts` and `coord/spend.ts` spell,
  through two guards derived from L0's maps. `nextStep.ts#isNextStepKebab` covers the steps, the none reasons and the
  tap's two words, and `spend.ts#isSpendKebab` covers the Overlord's spend reasons. No word goes on `NOT_CODES`.
  Stage 1's `state-unmeasured` and `designation-unmeasured` were the census's first finds: stage 1 had not run it.
- **`tap-imports-the-reply-type`**: `nextStepTap.ts` answers on the route's reply, so it takes Fastify's reply type and an
  entry on the ring suite's Fastify allowlist (`rings/fastify-l4.data.ts`), as every L4 route module does.
- **`tap-census-on-the-shared-parse`**: the tap's source pins (no refusal-set literal, one text send, the stamp from
  the step table) read `scan/symbols.ts#parsedFile` and the TypeScript syntax tree, never the module's text, as
  `single-definition/advance-switches.test.ts` requires of any new pin over a `server/src` file.

## 3. Stage 1: what was built

Seven local commits on `ws/overlord-w2-home-requests-a`, nothing pushed:

1. The portfolio's spend answers pinned (`portfolio-spend-characterize.test.ts`, 45 cases, green on `main`'s code).
2. The move: `portfolio.ts#spendEntry`'s summation to `spend.ts#spendOfRuns`, unchanged; the 45 cases and the portfolio
   suite (80) pass unchanged.
3. The prompt route's answers pinned (`prompt-session-characterize.test.ts`, 42 cases through HTTP alone (41 `it` lines, one of them a loop), green on `main`'s
   code).
4. Task 1: `shared/nextSteps.ts` (the three texts, `nextStepPrompt`, the none reasons) and `coord/nextStep.ts`
   (`nextStepFor`, `tapTargetOf`). The cases (`next-step-cases.ts`: 118 for the decider, 14 for the tap target, with an
   independent reader of the table over every combination) were written by a subagent that never opened the decider.
5. The move: the prompt route's tail to `inject/promptSession.ts#promptSession`; the 42 cases and every prompt route suite
   pass unchanged. `server.ts`: 9 lines in, 10 out against `main`, the readiness wiring included.
6. Task 2's spend half: `overlordSpendOf`, `shared/overlordSpend.ts` (the wire type, the unmeasured words, the one reader),
   and `spend` beside the readiness wire on `GET /api/overlord/readiness`, additive: with no usage read wired the answer is
   the readiness wire alone. The four deciders join the mutation floors.
7. The twelve moved mutants leave `portfolioSets.ts`.

No new route, no migration, no `shared/api.ts` line. What a running box gains at merge, stage 1 alone: the readiness read
carries the Overlord's spend; nothing else a session or the console sees changes.

## 4. Stage 2: what was built

One merge of `main` at `ec0c856580`, which brought in #3656, #3632 and #3717 with no conflict, then:

1. The facts reader, `coord/requestFacts.ts#requestFacts`, over `RequestFactsPorts`, with `RequestSpend` in
   `shared/overlordSpend.ts`. `request-facts.test.ts` has 41 cases, five of them over a real coordination store (36 at the first push, plus fix round
   1's five closed-run cases).
2. The tap, `coord/nextStepTap.ts`:
   - It is a body branch of the prompt route: a body that carries `nextStep` goes to `tapNextStep`, before the typed
     path's known-id check.
   - Its two refusal words, `no-owner` and `no-coordinator`, are 409 each. Their sentences are in `refusalWords.ts`.
   - It sends one of the three fixed texts through `promptSession`, then stamps the step's news line.
   - `next-step-tap.test.ts` has 77 cases (73 at the first push; fix round 1 adds the stale-run case and splits the case that
     built two servers into one case per server, review 4322 F5; fix round 2 adds the earlier-owner read's two failure
     cases, review 4342 E). 59 are on the module with stub ports. 18 go through the real server: the
     send, the moved owner, `renewing`, the draft refusal, the mark, no message row, and today's path.
   - The prompt route's characterization changes two pinned answers in the same commit, as an intended change (HQ4).
     A body with `nextStep` beside `text`, or a `nextStep` that is no tap, is now the tap's `bad-request`, where the
     route used to read the field as unrelated.
3. HQ19's line in the coordinator skill's landing reference.
4. The censuses that learned the new words, the tap's import and the line (the departures above).

`server.ts` gains four lines against stage 1: the import, the ports, the branch and its comment.

**Step 8's red checks**, each applied by hand to the module or the route, run against `next-step-tap.test.ts`, then
reverted byte for byte:

| Red check | Cases red |
|---|---|
| Re-run a decider at the tap (refuse a run with no PR reading) | 16, "sends anyway" among them |
| Send to `:id` instead of the owner's coordinator | 11 |
| Take a body's `text` beside the tap | 3 |
| Pass `promptSession` no coordination store (no `renewing`, no mark) | 4 |
| Decide `no-owner` in the tap instead of `tapTargetOf` | 2, the refusal-set census among them |

**Fix round 1's red checks** (review 4322), each applied by hand to the real tree, run against its suite, then reverted
byte for byte:

| Red check | Suite | Cases red |
|---|---|---|
| The tap's send closure passes a template string to `promptSession` | `single-definition/injected-prompts` | 1 (the census) |
| A third caller of `promptSession` with a template string, in `server.ts` | `single-definition/injected-prompts` | 1 (the census) |
| The old filter: every closed run out, whatever it reads | `request-facts` | 2 |
| Every closed run in, whatever it reads | `request-facts` | 4 |
| No earlier-owner detail for a stale `runId` (the one edit `earlier = false` before the sentence's choice; reverting the file whole to `73a372d34b` reds 3) | `next-step-tap` | 1 |

The census's planted control for a third caller is named "a third caller with a template string", and it goes red on its
own.

**Fix round 2's red checks** (review 4342):

| Mutant | Where it is killed | How |
|---|---|---|
| M3: a template-string `tapPorts.send` call in `server.ts` | `single-definition/injected-prompts` | The planted control "M3: a template-string tapPorts.send call"; the real tree's closure census. |
| M4: `promptSession` imported under another name and called through it | `single-definition/injected-prompts` | The planted control "M4: …", the alias rule. |
| The earlier-owner read with `earlier` forced false (the programme read kept) | `next-step-tap` | 2 red: "the earlier-owner read, its second runsForRequest throwing …" (it answers `bad-request`, not `unmeasured`) and the stale-run case. |
| The earlier-owner read's try and catch removed | `next-step-tap` | 2 red: both earlier-owner read cases (each answers a 500, not `unmeasured`). |

**The tap's text and the injected-prompts census**, written down before the build. *Superseded in part by fix rounds 1
and 2 (the next two paragraphs and the two below them): the entry's count and comment changed, and `promptSession`'s
callers and the tap's closure are now counted. What stands is the reason the text stays out of `INJECTED_PROMPTS`.*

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

**The move made the operator site a wrapper (fix rounds 1 and 2, review 4322 F1 and review 4342 A and B; slug
`prompt-tail-callers-are-counted`).**
- Before the move, the census counted the operator's text where the route called `sendPrompt` with `body.text`. A new
  sender of composed text needed a new `sendPrompt` call, which went red.
- After the move, the counted site is `promptSession`'s own parameter, so a new caller of `promptSession` added nothing
  the census counted.
- Fix round 1 makes `promptSession` a counted callee of the same census. It is in `TYPER_NAMES`, so an alias of it is a
  finding. It also has two `OPERATOR_TEXT_SITES` entries in `server.ts`, each pinned by what it passes and counted once:
  - the typed path's `body.text`;
  - the tap's send closure's `text`, which must sit inside the `nextStepTapPorts(...)` call. Only `nextStepPrompt` feeds
    it, as `next-step-tap.test.ts` pins.
- Fix round 2 closes the two gaps review 4342 found one step further out:
  - **The tap's closure.** The closure is kept as `tapPorts.send`, so a caller of `tapPorts.send` would reach a session
    without a counted `promptSession` call. The census's `CLOSURE_SITES` now pins `tapPorts` in `server.ts` to its two
    uses: built by `nextStepTapPorts(...)`, and handed to `tapNextStep(...)` as its first argument. A third reference,
    or either use missing, is a finding.
  - **Renamed specifiers.** A renamed import or re-export of a typer name (`{ promptSession as tail }`) is an alias
    finding. The rule covers all five typer names, so the four older ones (`sendPrompt`, `sendLiteral`, `sendKey`,
    `answerDialogText`) are now held against a rename too. The file's header says five names.
- What now holds the operator path, all three together:
  - the two counted `promptSession` sites;
  - the closure census;
  - the alias rule, renames included.
- Planted controls go red for:
  - a third caller with a template string;
  - a caller in a file no site names, which now plants `body.text` so that only the file condition can red it
    (review 4342 I);
  - the tap's `text` passed outside `nextStepTapPorts`;
  - a second typed caller;
  - a value alias;
  - M3, a `tapPorts.send` call;
  - the closure built twice;
  - M4, a renamed import;
  - a renamed re-export.

**What a running box gains at merge, both stages.**
- The readiness read carries the Overlord's spend.
- The prompt route takes a next-step tap: a `{ nextStep }` body reaches the owning programme's coordinator as one fixed
  sentence and stamps the request's news.
- No console sends a tap until PR B draws the controls, so nothing a session sees changes until then. The facts reader
  has no production caller until PR B's requests read wires it.
- No new route, no migration, no `shared/api.ts` line, and no moved count line in this piece.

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

## Corrected on the programme's ledger PR after review 4349 (2026-11-29)

The third review (round 3, narrow, last, at c2c32afd87) found nothing that held the landing (call 2266). This wording point
is corrected here:

- F2: the note said the closed readings' age-out was "ticketed for the wave that adds its first caller" and named no ticket. It
  now says the age-out is ticketed as `request-facts-age-out-closed-readings` and deferred to PR B.
