# Kit wave 15, PR B: the Flows engine's live arm (`flows-engine-live`)

Plan: `docs/superpowers/plans/2026-12-03-kit-flows-engine-live.md` (Decisions 1 to 4 and 6, tasks B1 to B7).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§5, the engine).

## In short

A coordinator's reported outcome can now enter the next step. While the new Shadow lanes row `flows-engine` reads Live, an
outcome that leads to an instruction or skill block mails that block's prompt once, from `coordinator`, to the session its
role names: the reporter for `coordinator`, the current work run's session for `worker`, the one open review run's for
`reviewer`. The mail and the outcome row are written in one transaction, and a live send needs the report's `key`, so a
repeat answers the first row and sends nothing. While the row is Shadow, which is how it ships, nothing is sent and every
outcome is recorded as before, now with `entered: shadow`. Live is refused `shadow-record-short` until the shadow record
holds 3 distinct reports whose verdict would send. No run is written; a protocol step or a gate stays an observation. The Flows page
says, under each programme's last outcome, what the engine did with it and whether the coordinator went where the flow led
before.

## 1. What changed

| Where | What |
|---|---|
| `server/src/flows/entry.ts` (new, L1) | `decideEntry`: `observe <step>`, `measure <gate>`, `shadow`, `held <why>`, a send, or `key-required`. Targets by role, the role's kickoff prefix, the footer line, `held missing <vars>`. `entersStep` says when the door reads run facts. `shadowVerdictHolds` says whether a recorded shadow verdict names a value Live would hold it for (anything but the run's id, which the entry fills). |
| `server/src/flows/flowsStore.ts` | `recordFlowEntry`: one `BEGIN IMMEDIATE` transaction, the key's row first (repeat or conflict writes nothing), then `insertSystemMailTx`, then `recordFlowOutcome` with the entry naming the mail id. Its port is `FlowEntryMailPort`, the three mail members the system-mail writer uses, so no run writer of the watcher's port reaches it. `flowOutcomeByKey`, `flowEntryFacts`, `countShadowSends` (distinct reports, held verdicts left out); `lastFlowOutcome` also answers the prior outcome's next block. `recordFlowOutcome` stays the table's one INSERT. |
| `server/src/flows/outcome.ts` | the optional `key` (1 to 80 of `A-Z a-z 0-9 . _ : -`) |
| `server/src/flows/outcomeRoute.ts` | reads the row, and the run facts only when Live and entering; hands the decision to the one store write; answers `entered`, and `repeat: true` on a repeat. It holds `FlowOutcomeStore`, a `Pick<>` of the `CoordStore` methods it calls, never the whole store |
| `server/src/coord/rundefsTx.ts` | `insertSystemMailTx` takes the three members it uses (a `Pick<>` of the watcher's port), so the flows port can hand it no more |
| `server/src/flows/routes.ts` | `lastOutcome.entered`, and `prior` when there is one |
| `server/src/coord/schema.ts` | migration 166: `flow_outcomes.entry` (default `shadow`), `flow_outcomes.clientKey`, a unique index on `(program, clientKey)` where set, and the `flows-engine` row seeded `shadow` |
| `shared/lane-arm.ts`, `shared/refusal.ts` | the `flows-engine` row, `LANE_ARM_RECORD_MIN`, the refusal `shadow-record-short` (409) and its words |
| `server/src/coord/laneArm.ts` | `laneArmRowRefusal` takes the record count as a REQUIRED input; an unreadable count refuses as unreadable, a short one `shadow-record-short` (the verdict's kind is the refusal word, as `baseline-missing`'s is) |
| `switchItem.ts`, `overlordAutoStart.ts`, `overlordAutoStartStore.ts`, `continuity/quizRoutes.ts`, `coord/routes.ts`, `coord/ledgersRoutes.ts`, `laneArmAnswer.ts` | every caller of that rule passes the count (`coord.flowShadowSends()`), and every route answers `record-short` as 409 `shadow-record-short` |
| `server/src/coord/store.ts` | the three Flows delegates, the auto-start port's count, and `lastFlowOutcome`'s return type |
| `pwa/src/flows/flowWords.ts`, `FlowsScreen.tsx` | the entry line (`sent to <role>`, `held: <why>`, `recorded, not sent`), the prior line, and review 4868 F-D (Publish stays busy until a superseded re-read settles). "(not acted on yet)" is gone (D-9308). |
| `ccd/coordinator-skill/references/api.md` | `key` on `ccrc-api programme outcome` (a new key per report attempt, read `repeat`; needed to be sent, a held step records without it), the `flow-step` mail, "do not also send the next step yourself" while Live, and a flip to Shadow stops the next report, not mail already queued |
| `CLAUDE.md` | the flow outcome door's sentence says it mails a step while the row is Live |

## 2. Tests, each with the guard it goes red for

Each guard was broken by hand in a scratch copy, its test run, and the copy reset; none of the brief's four was left
standing.

| Test file | What it pins | Measured red when |
|---|---|---|
| `server/test/lane-arm-record-floor.test.ts` (new, 42) | the floor in every decider and both doors: 0 to 2 shadow sends refuse `shadow-record-short`, before the confirm key; an unreadable count refuses; only shadow send rows count; the switch-item act answers as the card. The count (review 4899): legacy outcomes with the migration default (`entry` shadow, an `observe`, `measure` or `nothing:` verdict) count none; three repeats of one report count one; reports differing in programme, block or outcome count apart, however often repeated; a verdict missing a value Live lacks counts none, one missing only the run id counts | **the gate**: the floor's comparison disabled (7 red). **The send clause** (F1): deleted, the legacy-outcome case red. **The distinct count** (F2): rows counted instead, the repeat and distinct cases red. **The held filter** (F2): removed, the missing-value case red |
| `server/test/flows-outcome-live.test.ts` (new, 17) | Shadow sends nothing (the fixture's `mail` table stays empty); an absent, an unknown-word and an unreadable `flows-engine` row read Shadow at the door and send nothing (F5); Live sends to the coordinator, worker and reviewer with each prefix; the repeat; the conflict; the same key with other evidence is a conflict; a key is its programme's own; a restart on the same file; atomicity; the key rule; held; observe and measure; the count | **exactly once**: the key lookup skipped (repeat, conflict and restart red). **The evidence term**: deleted, the evidence case red. **The programme scope** of `flowOutcomeByKey`: dropped, the scope case red. **The transaction**: `recordFlowEntry` without `tx` (atomicity red). **The Shadow boundary**: the row read as always Live (Shadow, key-only-for-a-send and count red) |
| `server/test/flows-entry.test.ts` (new, 33) | every row of Decision 1's table and each held reason, the prefix per role, the footer, missing variables, `key-required` | each branch deleted (the subagent's run) |
| `server/test/flows-engine-boundary.test.ts` (new, 10) | nothing under `server/src/flows/`, at any depth, imports a run writer (a backtick dynamic import too) or `queueSystemMail`, or carries SQL that writes `runs` or `run_events`; `insertSystemMailTx` has one caller there, an aliased import counting as one; planted imports and SQL are seen, a read and a comment are not | the planted controls; **a planted file** in a subfolder writing `UPDATE runs` (red, then removed) |
| `server/test/flows-routes.test.ts` | the programmes read carries `entered`, and `prior` only after a first outcome | `priorNextBlock` read from the newest row |
| `pwa/test/flow-words.test.ts`, `pwa/test/flows-screen.test.tsx`, `pwa/browser/flows-screen.browser.test.ts` | the entry and prior lines, no session or mail id on screen, the old "(not acted on yet)" gone, F-D's busy hold, wrapping at 390 and 1440 | each branch broken (the subagent's run) |
| `server/test/mail-revive.test.ts` | the coordinator voice's census names the step mail (`subject: entry`): a prompt the recipient still owes, so it comes back with its recipient, as the wave brief does | the fast run's own first red, before this line was added |
| the decider callers' tests (`switch-item`, `lane-arm-parity`, `lane-arm-start-lane`, `continuity-quiz-unattended`, `lane-arm-route`) and the migration pins (`coord-db`, `limit-samples-store`, `continuity-generations-store`, `run-close-switch`, `secret-mask`) | the count passed everywhere; the Flows migration and its seed row | |

Earlier feature checks, before the integration on `b0be3c89df`: the flows, lane-arm, migration and guard files above, the box-token census, anchors,
citations, writers-map, mail-hardening and the refusal table all pass; twelve single-definition files that timed out at
20 s under load pass alone with a longer timeout. Server and pwa typecheck clean; the server tests' project was killed
by the test slice's memory cap, so its changed and neighbouring files were checked through a narrower project, clean.
The pull request's first fast run found two scanners this branch had not run: the coordinator voice's census
(`mail-revive.test.ts`) and the rejection table's kebab census (`mail-routes.test.ts`, which refused the floor's first kind
word `record-short`). Both are fixed in the second push.

Review 4899 (fix round 1) read the second push and found no critical finding: nothing is sent in Shadow, and nothing is sent
twice. The round fixes the floor's count (F1, F2), makes "the engine writes no run" a compiler fact with a recursive
SQL scan beside it (F3), corrects stale comments (F4), adds the outcome door's three Shadow-by-doubt cases (F5), corrects
the reference's wording (F8 to F10) and adds tests for the two key-lookup terms. Every mutant above that names review 4899
was measured red on this branch, then restored.

The land-sync after #4219 (the start lane's decider, which landed first) merges main at `93fbc0ce75`. The migration becomes 157,
`coord-db` pins the new count and version, and `limit-samples-store`, `run-close-switch`, `overlord-autostart-store` and
`overlord-consent-store` rewind past it. F7 is done (section 4).

The earlier integration merged main at `74d111841a`, after #4211 (the name pool, 157) and #4222 (the ask list, 158), and put
Flows at 159. The next integration merged main at `b0be3c89df`, after the adaptive cap (159), item effect (160), failed start item
(161), page memory (162), research seed (163), and activity indexes (164). Flows moves to 165 without changing its SQL or Shadow
seed. The rewind fixtures undo 165 first and preserve each older undo; the activity indexes can stay where the fixture already
relies on `IF NOT EXISTS`. The card's adaptive-cap, unseeded turn-report, and research entries keep their order and `flows-engine`
follows them. The research fixture pins Research immediately after Turn report rather than as the last row, and still checks
its seed, gate and refusals. Auto-start keeps the failed-item stop, restart outcome and item clearing, and passes the measured
Flows count through the shared Live rule without folding unreadable into a count.

Checks of this composition: 267 migration and rewind tests, 263 lane and auto-start tests, and 284 neighboring regression
tests passed (one skipped). The coordination and whole-tree guard batches passed 491 tests (three skipped), and both Flows
PWA suites passed 45 tests. Server and PWA source typechecks and the narrower server test typecheck passed. The browser
suite and shellcheck ratchet were not run in that round.

After #4357 landed at `3b793a9179`, it kept 165 (the work state table and its Shadow row). Flows moves to 166 with the
same SQL and Shadow seed. The rewind fixtures undo Flows before the work state table, then keep the older undo order.
The full card expectations preserve Work state after Research and append Flows. Turn report stays unseeded. The Research
fixture carries its measured count unchanged, and the start lane keeps the failed-item stop, restart outcome and item clearing.
The migration and rewind batch passed 267 tests; the lane, auto-start, Research and Work state batch passed 372; the
remaining auto-start cases, Flows outcome and boundary checks, and token census passed 173. The three batches ran on
the test box through `ccrc test`. The whole server test-tree typecheck passed via the wrapper's reported local fallback.

## 3. Deviations

- **D-9307:** the entry decider holds a `next` naming no block and an `operator` role rather than throwing.
- **D-9308:** the page's "Last reported" line drops "(not acted on yet)".

D-9303 and D-9304 (plan) are built here as written.

## 4. Known limits

- **F-B (review 4868):** no test tells `decideDefault`'s `widens` from `flowId !== null`, because the two are the same rule
  today. A test would be a copy of the code.
- **The floor reads the verdict, not the run (review 4899 F2).** It counts distinct reports and leaves out a verdict whose
  missing list names anything but the run's id. A step whose prompt names only `{{run.id}}` counts, because Live fills it
  from the step's run. A coordinator step reported when the programme has no work run would still hold live for it.
- **F6 (review 4899): a Live switch item for `flows-engine` can be raised while the record is short.** Its tap answers
  409 `shadow-record-short` and the item stays open, as a W1a row's does with `baseline-missing`.
- **The coordinator reference is the only guard against a double send by hand.** While Live, the door's answer says what it
  sent; a coordinator that also sends the step itself sends it twice.
- **F7, done at the land-sync after #4219 landed first.** `AutoStartFacts` carries `recorded` (the start pass reads it with
  `flowShadowSends`, as the two doors do), the arming loop hands it to `decideLaneArmStartLane`, and a `shadow-record-short`
  answer waits as `overlord-lanes-unarmed` with the lane's count named, after a missing baseline. No lane the start lane arms
  is floored (the decider answers `not-w1a` first for `flows-engine`), so the case is unreachable today. The case row in
  `overlordAutoStartCases.ts` pins that a short or unreadable record changes no answer. A mutant of the new branch would
  survive by construction, so it has no mutant row.
- **Migration coverage.** The current-version pins and the older database replays cover 166. The legacy-outcome count case
  seeds the post-migration shape; there is no dedicated upgrade assertion starting at version 165 with an existing outcome.

## 5. Where things stand

The row ships Shadow. Turning it Live is the operator's tap on the Shadow lanes card, refused until 3 shadow send verdicts
are on record.
