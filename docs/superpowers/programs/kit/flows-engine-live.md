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
holds 3 outcomes whose verdict would send. No run is written; a protocol step or a gate stays an observation. The Flows page
says, under each programme's last outcome, what the engine did with it and whether the coordinator went where the flow led
before.

## 1. What changed

| Where | What |
|---|---|
| `server/src/flows/entry.ts` (new, L1) | `decideEntry`: `observe <step>`, `measure <gate>`, `shadow`, `held <why>`, a send, or `key-required`. Targets by role, the role's kickoff prefix, the footer line, `held missing <vars>`. `entersStep` says when the door reads run facts. |
| `server/src/flows/flowsStore.ts` | `recordFlowEntry`: one `BEGIN IMMEDIATE` transaction, the key's row first (repeat or conflict writes nothing), then `insertSystemMailTx`, then `recordFlowOutcome` with the entry naming the mail id. `flowOutcomeByKey`, `flowEntryFacts`, `countShadowSends`; `lastFlowOutcome` also answers the prior outcome's next block. `recordFlowOutcome` stays the table's one INSERT. |
| `server/src/flows/outcome.ts` | the optional `key` (1 to 80 of `A-Z a-z 0-9 . _ : -`) |
| `server/src/flows/outcomeRoute.ts` | reads the row, and the run facts only when Live and entering; hands the decision to the one store write; answers `entered`, and `repeat: true` on a repeat |
| `server/src/flows/routes.ts` | `lastOutcome.entered`, and `prior` when there is one |
| `server/src/coord/schema.ts` | migration 156: `flow_outcomes.entry` (default `shadow`), `flow_outcomes.clientKey`, a unique index on `(program, clientKey)` where set, and the `flows-engine` row seeded `shadow` |
| `shared/lane-arm.ts`, `shared/refusal.ts` | the `flows-engine` row, `LANE_ARM_RECORD_MIN`, the refusal `shadow-record-short` (409) and its words |
| `server/src/coord/laneArm.ts` | `laneArmRowRefusal` takes the record count as a REQUIRED input; an unreadable count refuses as unreadable, a short one `shadow-record-short` (the verdict's kind is the refusal word, as `baseline-missing`'s is) |
| `switchItem.ts`, `overlordAutoStart.ts`, `overlordAutoStartStore.ts`, `continuity/quizRoutes.ts`, `coord/routes.ts`, `coord/ledgersRoutes.ts`, `laneArmAnswer.ts` | every caller of that rule passes the count (`coord.flowShadowSends()`), and every route answers `record-short` as 409 `shadow-record-short` |
| `server/src/coord/store.ts` | the three Flows delegates, the auto-start port's count, and `lastFlowOutcome`'s return type |
| `pwa/src/flows/flowWords.ts`, `FlowsScreen.tsx` | the entry line (`sent to <role>`, `held: <why>`, `recorded, not sent`), the prior line, and review 4868 F-D (Publish stays busy until a superseded re-read settles). "(not acted on yet)" is gone (D-9308). |
| `ccd/coordinator-skill/references/api.md` | `key` on `ccrc-api programme outcome`, the `flow-step` mail, and "do not also send the next step yourself" while Live |
| `CLAUDE.md` | the flow outcome door's sentence says it mails a step while the row is Live |

## 2. Tests, each with the guard it goes red for

Each guard was broken by hand in a scratch copy, its test run, and the copy reset; none of the brief's four was left
standing.

| Test file | What it pins | Measured red when |
|---|---|---|
| `server/test/lane-arm-record-floor.test.ts` (new, 38) | the floor in every decider and both doors: 0 to 2 shadow sends refuse `shadow-record-short`, before the confirm key; an unreadable count refuses; only shadow send rows count; the switch-item act answers as the card | **the gate**: the floor's comparison disabled (7 red) |
| `server/test/flows-outcome-live.test.ts` (new, 14) | Shadow sends nothing (the fixture's `mail` table stays empty); Live sends to the coordinator, worker and reviewer with each prefix; the repeat; the conflict; a restart on the same file; atomicity; the key rule; held; observe and measure; the count | **exactly once**: the key lookup skipped (repeat, conflict and restart red). **The transaction**: `recordFlowEntry` without `tx` (atomicity red). **The Shadow boundary**: the row read as always Live (Shadow, key-only-for-a-send and count red) |
| `server/test/flows-entry.test.ts` (new, 27) | every row of Decision 1's table and each held reason, the prefix per role, the footer, missing variables, `key-required` | each branch deleted (the subagent's run) |
| `server/test/flows-engine-boundary.test.ts` (new, 8) | nothing under `server/src/flows/` imports a run writer or `queueSystemMail`, and `insertSystemMailTx` has one caller there; a planted import is seen | the planted controls |
| `server/test/flows-routes.test.ts` | the programmes read carries `entered`, and `prior` only after a first outcome | `priorNextBlock` read from the newest row |
| `pwa/test/flow-words.test.ts`, `pwa/test/flows-screen.test.tsx`, `pwa/browser/flows-screen.browser.test.ts` | the entry and prior lines, no session or mail id on screen, the old "(not acted on yet)" gone, F-D's busy hold, wrapping at 390 and 1440 | each branch broken (the subagent's run) |
| `server/test/mail-revive.test.ts` | the coordinator voice's census names the step mail (`subject: entry`): a prompt the recipient still owes, so it comes back with its recipient, as the wave brief does | the fast run's own first red, before this line was added |
| the decider callers' tests (`switch-item`, `lane-arm-parity`, `lane-arm-start-lane`, `continuity-quiz-unattended`, `lane-arm-route`) and the migration pins (`coord-db`, `limit-samples-store`, `continuity-generations-store`, `run-close-switch`, `secret-mask`) | the count passed everywhere; migration 156 and its seed row | |

Measured on this branch's tree: the flows, lane-arm, migration and guard files above, the box-token census, anchors,
citations, writers-map, mail-hardening and the refusal table all pass; twelve single-definition files that timed out at
20 s under load pass alone with a longer timeout. Server and pwa typecheck clean; the server tests' project was killed
by the test slice's memory cap, so its changed and neighbouring files were checked through a narrower project, clean.
The pull request's first fast run found two scanners this branch had not run: the coordinator voice's census
(`mail-revive.test.ts`) and the rejection table's kebab census (`mail-routes.test.ts`, which refused the floor's first kind
word `record-short`). Both are fixed in the second push.

## 3. Deviations

- **D-9307:** the entry decider holds a `next` naming no block and an `operator` role rather than throwing.
- **D-9308:** the page's "Last reported" line drops "(not acted on yet)".

D-9303 and D-9304 (plan) are built here as written.

## 4. Known limits

- **F-B (review 4868):** no test tells `decideDefault`'s `widens` from `flowId !== null`, because the two are the same rule
  today. A test would be a copy of the code.
- **The floor counts shadow verdicts that would hold live.** `countShadowSends` counts shadow rows whose `wouldSend` begins
  `send `. The shadow verdict knows only `programme.slug`, so a worker step naming `{{run.id}}` reads `send … missing=run.id`
  and counts, though Live fills `run.id` in; a prompt naming `plan.path` counts too and would hold live. The floor proves
  that the record has outcomes to read, not that each would have sent.
- **The coordinator reference is the only guard against a double send by hand.** While Live, the door's answer says what it
  sent; a coordinator that also sends the step itself sends it twice.
- **Whichever of this PR and #4219 lands second** makes #4219's `autoStartVerdict` arming loop handle the start lane's new
  `shadow-record-short` kind, most likely as a wait as `baseline-missing` is, with its case and mutant row, beside the
  `recorded` count that loop now has to pass (the holder's note on the packet).

## 5. Where things stand

The row ships Shadow. Turning it Live is the operator's tap on the Shadow lanes card, refused until 3 shadow send verdicts
are on record.
