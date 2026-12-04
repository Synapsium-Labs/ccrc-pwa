# The Overlord starts by itself, PR 3 of 4: the lane acts (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** The start lane acts on what PR 2's decider answers. Under the operator's standing consent it starts the Overlord,
restarts a lost body and rebinds an absent one, arms the lanes the operator ticked, backs off and stops as C86 says, and raises
one item when it stops. Go-live re-reads the consent and fails the attempt when it is off. The readiness word carries the
lane's cause on every word, and C23's dead-body push is held while the lane recovers the body.

**Architecture:** The shadow pass (`overlordStartPass.ts`, L4, C5) stops being a shadow. Once a generations sweep, on the
coordination serialiser, it reads the facts, consumes a standing Try again (after re-reading the consent), decides, records the
pass and the act's intent in one lane transaction, decides again over the row it just wrote, and only then acts, through the
designation's existing writers and the create, restart and rebind steps the doors already run. The Restart door's steps and
the rebind's create steps leave the route closure for `overlordStartSteps.ts`, characterization tests first, as PR 2 did for
the create. Every decision is an L1 function in `overlordAutoStart.ts` (C3); the pass only reads, asks and acts.

**Tech stack:** TypeScript (server, shared), `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.2.1 (C83 to C87), build item 3, word for word: "Start,
restart and rebind, go-live's consent re-check, arming the ticked lanes, the back-off, and the one item on `failed`. The
readiness lane carries the cause on every word, and holds C23's dead-body push while the lane recovers. The repository's
SAFETY bullet for the keep-awake verb, which says the designation's doors compose it, names the start lane too." Table 3.2a,
Figure 14. Approved on item 891. Carries: PR 2's note (`docs/superpowers/programs/overlord/w319-auto-start-pr2.md`, "For PR 3",
whole) and review 4903's advisories (ticket `auto-start-pr2-r3-advisories`). Measured against `main` `93fbc0ce75` (PR 2
merged as #4219, migration 156).

**Adds no dependence on the coding harness.** Every act composes what the operator's doors already compose: the session create
ccd owns, `ccd ensure` for a restart, keep-awake, and the first prompt the doors deliver today. The one Claude Code fact it
rides is the sandbox check's start report, which the operator's Start rides today. No new ccd verb, no new exec entry.

## In short

- **Decide, record, decide again, act.** The pass records the verdict and the act's intent (the lane's `attemptId` for a
  start or rebind, a recovery's time for a restart or rebind) in one lane transaction that re-reads the consent, then decides
  again over the row it wrote, and acts only on that second verdict (review 4897 A1: a death folded on this pass sets a
  back-off that the first verdict could not see).
- **Through the existing writers only.** A start is `designatePending` and `createBody`; a rebind is `rebindPending` and
  `createBody` (never forced); a restart is the Restart door's own steps, moved; an arm is `armLaneUnderConsent`. Designate,
  rebind and arm take the consent actor, minted once a pass by the identity port's `consent()` (PR 1's census names this call).
- **Consent off between the verdict and the act refuses the act in its own transaction.** The lane's intent write refuses
  `consent-changed`; `designatePending`, `rebindPending` and the arm writer each re-read the consent in their own transaction
  (PR 1). Go-live re-reads it too: a lane attempt that reaches go-live with the consent not `on` fails as `consent-off`, appends
  no widening record, owes its stop and counts nowhere.
- **The stops lift where C86 says.** Try again (consumed by the lane), Retire and the switch off lift a stored stop; Retire and
  the switch off do it in their own transaction through the lane's one writer (review 4897 F3).
- **One item on `failed`, one cause on every word.** The lane raises one `do` item in the same transaction that stores a stop,
  and settles it in the transaction that records its own go-live. The readiness wire gains the lane's cause, read from the
  lane's row when it is served; the dead push and its Restart action are held while the lane is recovering the body.
- **One migration** (one column, the item's id). Positional slot 160 on this branch's plan (`main` ends at 156; #4211 plans
  157, #4222 158, the adaptive cap 159); whoever lands later renumbers by position.

## What the code says, measured at `93fbc0ce75`

| Name in the spec or the carry | Where it is | Agrees? |
|---|---|---|
| The pass | `server/src/coord/overlordStartPass.ts#startPassOf`, called by `watch.ts#sweepGenerations` through `OverlordLanePort.startPass` | Yes. It records and acts on nothing; PR 3 makes it act. The port and the sweep's call do not change. |
| The verdict words | `shared/overlord-autostart.ts#AUTOSTART_VERDICT_MAP` (thirteen), `overlordAutoStart.ts#autoStartVerdict` | Yes. `start`, `rebind`, `restart` and `arm` carry what the act needs (wrapper, acctorder, poolset, class, set; the restart's `endAttempt`; the lanes). |
| The lane's one writer | `overlordAutoStartStore.ts`: `recordLaneBoot`, `armLaneUnderConsentInTx`, `recordStartPassInTx`, `consumeTryAgainInTx` | Yes. `consumeTryAgainInTx` has no production caller (D-9313). |
| The consent actor | `auth/attributionIdentity.ts` `consent()`, `isConsentActor`, `consentRefOf`; port `auth/callerIdentity.ts#CallerIdentity.consent` | Yes. `single-definition/overlord-consent-census.test.ts` pins zero callers under `server/src` and says PR 3 adds the lane's one. |
| Designate and rebind under the consent | `overlordDesignationStore.ts#designatePending`, `#rebindPending`, both accept the consent actor and re-read the consent in their transaction (`consentActorStands`) | Yes. |
| Go-live | `overlordDesignationStore.ts#goLive`, called by the settle step (`continuity/routes.ts`, `port.goLive`) through `server.ts`'s port and `CoordStore.goLive` | **No re-check yet.** It appends `authority-designate` or `authority-rebind` whoever started the attempt. Task 6 adds the re-check for a lane attempt. |
| The attempt outcomes | `shared/overlord-designation.ts#ATTEMPT_OUTCOME_MAP` (five) | Needs `consent-off` (Task 6). `overlordAutoStart.ts`'s `FAILING_OUTCOMES` already leaves it out by name. |
| Restart's steps | `overlordRoutes.ts`, the Restart door's closure: end an overdue attempt, drain owed stops, `body.ensure`, `body.keepAwake`, foreign-marker item, first prompt | They move to `overlordStartSteps.ts` (Task 2), characterization first. |
| The lane's go-live and the stop | `overlordAutoStart.ts#autoStartRecordOf` step 4 clears any stored stop on the lane's own go-live | PR 2's note: clear only `third`, and clear `attemptId` (Task 4). |
| Recoveries | `AutoStartCountsRow.recoveries`, read by `autoStartCounts`; nothing appends it | PR 3 appends at the act's intent and stores `stopped: 'recoveries'` on the seventh (Task 4). |
| Retire and the switch off | `overlordRoutes.ts` Retire door (`retireConsentVerdict`, `setConsent`), consent door (`consentDoorVerdict`, `setConsent`); `overlordConsentStore.ts#setConsent` is one `txWithAuthorityReceipt` | Yes. The lift joins `setConsent`'s transaction on an `off` write (Task 7). |
| The readiness word | `overlordReadiness.ts` (L1: `overlordReadiness`, `readinessNotices`, `servedReadiness`), `overlordReadinessLane.ts` (L4), wire `shared/overlord-readiness.ts#ReadinessWire` | Yes. The wire is additive; the dead push is `readinessNotices`' `dead-push` with `withRestart`. |
| Items | `ledgersStore.ts#raiseItemCheckedInTx`, `#settleItemCheckedInTx` | Yes. Both run inside a caller's transaction, so the lane's record and its item commit together. |
| The keep-awake SAFETY bullet | `CLAUDE.md`, "`keep-awake` is forbidden to every session too": "composed by the designation's doors" | Task 10 names the start lane. |

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

| # | Choice | Options | Recommended, and why |
|---|---|---|---|
| 1 | Which attempts does go-live's consent re-check cover? | (a) Only an attempt the lane started: the pending actor's columns read the server kind with the consent lane's subject (`ccrc server: overlord-start`), which only the consent actor records. (b) Every attempt, the operator's Start too. | **(a).** C83 puts the re-check on the lane's two points ("both under the consent actor, and both re-read the consent first"). The operator's Start stands on its own step-up; failing it because the switch is off would make "Start now" depend on the standing consent, which C84 says it records but does not need. |
| 2 | What consent state lets a lane attempt go live? | (a) `on`, under any record: off, unconfirmed (held) and unmeasured all fail it as `consent-off`. (b) `on` under the same record the attempt was started under (a re-confirm between fails it too). | **(a).** A re-confirm is the operator saying yes again. The attempt's class and set were checked against the record at the pending write, and a re-confirm that changes them is a narrowing or a widening the next renewal's write-set step applies. (b) needs the record's key on the designation row, a migration of a table this PR otherwise leaves alone. |
| 3 | How do Retire and the switch off lift a stored stop? | (a) They clear the stop, the count, the wait and both 24-hour lists in the lane's row. (b) They set a fence time (a new column) that the counts read beside Try again's. | **(a).** No column, and the lists only count. Try again keeps its fence because the lane consumes it under a standing consent and the lists stay readable for the board; after Retire or the switch off nothing runs until a new confirm, so the history has no reader. |
| 4 | Where does the one `failed` item live? | (a) The lane raises it with `raiseItemCheckedInTx` in the transaction that stores the stop, and keeps its id in one new column of its own row; its own go-live settles it with `settleItemCheckedInTx` in the same transaction. (b) A fourth readiness item kind. | **(a).** One writer, one transaction. (b) rebuilds `overlord_readiness_items` (its kind is a CHECK list) and edits the readiness store, which #4222 holds. |
| 5 | Where does the readiness wire read the lane's cause? | (a) At serve time, from the lane's row (`autoStartRowRead`), beside the stored word. (b) A column of `overlord_readiness`, written each pass. | **(a).** The lane's row is the cause's one home; a copy would be a second writer of the same fact, and (b) is a migration of a table #4222 holds. An unreadable row serves `unmeasured`, never a wait. |
| 6 | When does a restart or rebind count toward the six? | (a) At the intent, before the act, in the lane's transaction. (b) After the act answers. | **(a).** C86: "every restart attempt and every rebind counts, a retry after a failed restart included". An act that crashes the server after it began still counts, so a crash loop is bounded by the six. |
| 7 | What is the operator's repair for a damaged lane row (PR 2's note, review 4891 L3-F1)? | (a) Retire, or the switch off and on again: Task 7's lift writes every count column fresh, even over a row the reader cannot parse, and the warning line names that repair. (b) A doctor line. | **(a).** It is a door the operator already has, and the lift is already the one writer's. A doctor line would read a table the doctor does not read today. |

## Global constraints

- Every act through an existing writer or step: `designatePending`, `rebindPending`, `goLive`, `failPending`, `createBody`, the
  moved restart steps, `armLaneUnderConsentInTx`. No new ccd verb, no new exec entry, no `CcdArgv` built anywhere new.
- No session, box-token route or mail can start the Overlord; red-first cases prove it (Task 9).
- A consent turned off or held between the verdict and the act refuses the act in its own transaction; red-first cases prove
  each act's arm (Task 9).
- Fixture HOMEs and in-memory or temp `coord.db` only; no live probe of the fleet; no ccd verb runs against a real home.
- Every guard ships with a mutation row measured red, then restored (`../ccrc-coordinator/references/mutation-run.py`); every new
  L1 decider adds a `MUTANT_SETS` entry and a floor (D-8217), in a set file of its own if the floors file is held.
- Every test and typecheck runs through `ccrc test --`, each file alone, at most two workers.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Files, rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/overlord-designation.ts` | L0 | C5 | `consent-off` joins `ATTEMPT_OUTCOME_MAP` |
| `shared/overlord-readiness.ts` | L0 | C5 | `ReadinessWire.start` (additive): the lane's cause, gate, until and stop |
| `server/src/coord/overlordAutoStart.ts` | L1 | C3 | `autoStartActOf` (the second verdict to an act), `autoStartIntentOf` (the intent's columns), `goLiveConsentVerdict`, the record's own-go-live and `recoveries` rules, the line's tail (review 4903 A1, A3, A5), the failed item's raise and settle decision |
| `server/src/coord/overlordAutoStartStore.ts` | L3 | C3 | `recordActIntentInTx`, `liftStopsInTx`, the item in `recordStartPassInTx`; `consumeTryAgainInTx` wired |
| `server/src/coord/overlordStartPass.ts` | L4 | C5 | Acts; Try again consumed; `consent()` called once a pass |
| `server/src/coord/overlordStartSteps.ts` | L4 | C5 | The moved restart steps (`restartBody`) and the rebind's create steps |
| `server/src/coord/overlordRoutes.ts` | L4 | C5 | Restart and Rebind call the moved steps; Retire lifts when it writes no consent row; `overlordLanePortOf`'s `start` deps widen |
| `server/src/coord/overlordDesignationStore.ts` | L3 | C5 | `goLive`'s consent re-check for a lane attempt |
| `server/src/coord/overlordConsentStore.ts` | L3 | C5 | `setConsent` runs the lift hook in its own transaction on an `off` write |
| `server/src/coord/overlordConsent.ts` | L1 | C5 | `AutoStartRowSeen` gains `failedItemId` |
| `server/src/coord/overlordReadiness.ts` | L1 | C5 | `servedReadiness` carries the lane's cause; `readinessNotices` holds the dead push while recovering |
| `server/src/coord/overlordReadinessLane.ts`, `overlordReadinessWiring.ts` | L4, L5 wiring | C5 | The port reads the lane's row |
| `server/src/coord/schema.ts` | L3 | C5 | Migration 160 (positional) |
| `server/src/coord/store.ts` | L3 | C5 | Thin delegations (`recordActIntent`, the lift hook into `setConsent`, `liftStops`) |
| `server/src/continuity/routes.ts` | L4 | C3 | The settle drains a lane attempt that go-live failed `consent-off` |
| `server/src/server.ts` | L5 wiring | — | The pass's acting deps (identity, journal, host, kit route, the body's acts) |
| `CLAUDE.md` | doc | — | The keep-awake SAFETY bullet names the start lane |
| `docs/superpowers/programs/overlord/w323-auto-start-pr3.md` (new) | note | — | What the ledger learns |
| Tests (new): `overlord-restart-steps.characterization.test.ts`, `overlord-autostart-acts.test.ts`, `overlord-autostart-go-live.test.ts`, `overlord-autostart-lift.test.ts`, `overlord-autostart-item.test.ts`, `overlord-readiness-start-cause.test.ts`, `overlord-autostart-from-below.test.ts`, `server/test/sim/autoStartActSets.ts` | — | — | — |
| Tests (extended): `overlordAutoStartCases.ts` (line rows), `overlord-autostart-shadow.test.ts` (becomes the pass's acting test; its name stays), `single-definition/overlord-consent-census.test.ts` (one caller), `single-definition/overlord-autostart-census.test.ts` (the acts' homes), `coord-db.test.ts` (the version count) | — | — | — |

## The migration

One entry at the next free positional slot. `main` `93fbc0ce75` ends at 156 (PR 2's). #4211 plans 157, #4222 158 and the
adaptive cap 159, so this branch's plan is 160; it writes the next free position on its own base when it builds, and whoever
lands later merges `main` and renumbers by position, re-measuring with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.

```sql
ALTER TABLE overlord_autostart ADD COLUMN failedItemId INTEGER;   -- the open item the lane raised on its stop, else null
```

A row PR 2 wrote reads it null ("no item open"). An older build ignores the column (`db.ts` rule 3).

## The pass, after this PR

On the coordination serialiser, once a generations sweep:

1. Read the facts as PR 2 does. Mint the consent actor once: `identity.consent()` (null when the consent is not `on` or the
   journal is not coherent; the verdict then never asks for an act that needs it).
2. **Try again.** When the consent read carries `tryAgainAt`, re-read the consent through `consentRead` inside the lane's
   transaction and consume it there (`consumeTryAgainInTx`) only while it reads `on` under the same key the pass read; a consent
   that moved consumes nothing (PR 2's note, review 4891 L3-F3).
3. Decide (`autoStartVerdict`), asking the probe as PR 2 does.
4. **Record and intend, one transaction** (`recordActIntentInTx`): the consent key re-read (`consent-changed` refuses and the
   pass acts on nothing), the pass's record (`autoStartRecordOf`), and the act's intent (`autoStartIntentOf`): a `start` or
   `rebind` sets `attemptId` to the id the pass minted for the new body; a `restart` or `rebind` appends `now` to `recoveries`;
   a seventh refused stores `stopped: 'recoveries'`. A stop newly stored raises the one item in the same transaction.
5. **Decide again** over the row the transaction answered (`autoStartActOf(verdict, row, now)`): `none`, or the act. A stored
   `nextTryAt` after `now`, a stop, or a changed word answers `none` (review 4897 A1).
6. **Act**, then return. `start`: `designatePending` under the consent actor, then `createBody`. `rebind`: `rebindPending`
   under the consent actor, then the rebind's create steps (never forced: C87). `restart`: the moved restart steps for the bound
   id. `arm`: `armLaneUnderConsent` for each lane, then mark the live ticked lanes spent. A writer's refusal ends the act and
   is logged once; the next pass decides again.

Go-live happens later, in the settle step, as for every attempt; the lane observes it on a later pass (D-9312).

## Tasks

### Task 1: Review 4903's line advisories (L1, cases only)

- [ ] Red first: rows in `overlordAutoStartCases.ts` for a `waiting` record over a stored stop (A1: expect the gate, then the
  stop), a non-`failed` word over a stop (A3: `live (ceiling)`, `restart (third)`, `consent-off (ceiling)`), and a `failed`
  verdict over a null stored stop (A5: the record stores the verdict's stop, so the line is never a bare `failed`).
- [ ] `autoStartRecordLine`'s tail names the gate, then the stop (`waiting (auth-off; third)`); `autoStartRecordOf` stores a
  `failed` verdict's stop when none is stored.
- [ ] A2: a shadow-level row whose pass stores a `ceiling` over a `third` and expects the pass's printed `recorded failed
  (ceiling)` line (a spy on `console.warn`).
- Mutation rows: the tail's order swapped (A1's row kills it); the stop dropped from the tail (A3's rows); the verdict's stop
  not stored (A5's row); the pass printing the verdict's word and gate instead of `r.line` (A2's row). The floors-key placement
  stays as it is (the brief).

### Task 2: Characterization of the Restart and Rebind steps, then the move

- [ ] Red first is not the shape here: characterization. Pin the Restart door's answers and acts for every arm (not found,
  attempt pending, lanes unarmed, body alive, an overdue attempt ended, an owed stop that fails, ensure fails, keep-awake fails,
  the first prompt) and the non-forced Rebind's steps after its pending write, green on `main` against the old code
  (`overlord-restart-steps.characterization.test.ts`).
- [ ] Move them to `overlordStartSteps.ts` (`restartBody`, and the rebind's create path beside `createBody`); the move commit
  changes only the test's imports.
- Mutation rows: none new (a move); the characterization file is the guard.

### Task 3: `consent-off` as an attempt outcome (L0)

- [ ] Red first: `ATTEMPT_OUTCOMES` includes `consent-off`; `FAILING_OUTCOMES` does not (a case in the counts suite: a lane
  attempt failed `consent-off` folds nothing).
- [ ] Add the word with its sentence. The console's words for an outcome are PR 4's.
- Mutation row: `consent-off` added to `FAILING_OUTCOMES` (killed by the fold case).

### Task 4: The act deciders (L1)

- [ ] Red first, `overlord-autostart-acts.test.ts` and a new set `server/test/sim/autoStartActSets.ts` with one floor each:
  - `autoStartIntentOf(verdict, row, i)`: `start` sets `attemptId`; `rebind` sets it and appends a recovery; `restart` appends
    a recovery; a verdict `failed` with stop `recoveries` stores it; nothing else changes the intent columns.
  - `autoStartActOf(verdict, row, now)`: acts only when the second verdict's word is an act and the row holds no stop and no
    `nextTryAt` after `now`; a restart over a back-off the same pass stored answers `none` (review 4897 A1).
  - `autoStartRecordOf`'s own go-live clears only `third` (never `ceiling` or `recoveries`) and clears `attemptId` (PR 2's
    note); another door's go-live clears neither.
  - The failed item: a stop newly stored answers `raise`; the lane's own go-live with an item open answers `settle`; nothing
    else touches it.
- [ ] Write them.
- Mutation rows: each decider's comparisons and arms (expected about 20 mutants over the four), every one killed.

### Task 5: The lane's writer (L3) and the migration

- [ ] Peer packet to the holder of `schema.ts` and the db version test before the edit (below).
- [ ] Red first, `overlord-autostart-acts.test.ts` (store half) and `overlord-autostart-item.test.ts`: `recordActIntentInTx`
  refuses `consent-changed` and writes nothing when the consent moved; writes the record and the intent together; raises the
  item with `raiseItemCheckedInTx` and stores its id in the same transaction (a raise that throws rolls the record back); its
  own go-live settles the item and clears the id. `consumeTryAgainInTx` consumes only under the key the pass read.
- [ ] Migration 160 (positional), `autoStartRowRead` reads `failedItemId` (malformed reads `unreadable`, D-9310).
- Mutation rows: the consent key check dropped; the item raised outside the record's transaction (a thrown raise leaves the row
  written); the item settled on another door's go-live.

### Task 6: Go-live's consent re-check

- [ ] Peer packet to the holder of `continuity/routes.ts` before its edit (below).
- [ ] Red first, `overlord-autostart-go-live.test.ts`: a lane attempt (the consent actor's pending columns) with the consent
  `off`, held (`unconfirmed`) or `unmeasured` at go-live fails `consent-off`, appends no `authority-designate` or
  `authority-rebind` record, owes its stop, raises no term, and the settle drains it; with the consent `on` it goes live as
  today; the operator's attempt goes live whatever the consent reads (open choice 1). The lane's next pass folds nothing for it.
- [ ] `goLiveConsentVerdict` (L1) over the pending actor's columns and the consent read; `goLive` asks it inside its
  transaction and, on `fail`, does what `failPending` does (one shared private step, no second writer of the row); `GoLiveResult`
  gains `{ ok: true, changed: true, failed: 'consent-off' }`; the settle answers `consent-off` and drains the stop.
- Mutation rows: the re-check skipped; the operator's attempt re-checked too; the record appended before the check; the stop not
  owed.

### Task 7: C86's lift by Retire and the switch off

- [ ] Red first, `overlord-autostart-lift.test.ts`: a stored `ceiling`, `recoveries` or `third`, with counts and lists, is
  lifted (open choice 3) in the same transaction as the `off` record (a refused `off` write lifts nothing); Retire over a consent
  already off lifts in its own transaction; Try again's consumption is unchanged; a row the reader cannot parse is rewritten
  whole by the lift (open choice 7) and reads `row` after it.
- [ ] `liftStopsInTx` in the lane's writer; `setConsent` takes the hook (handed by `CoordStore`, so the consent store imports no
  lane module) and runs it on an `off` write; the Retire door calls `liftStops` when it wrote no consent row. The pass's
  unreadable warning names the repair.
- Mutation rows: the lift outside the transaction; the lists kept (the ceiling comes straight back); Retire's own-transaction
  arm dropped.

### Task 8: The pass acts (L4)

- [ ] Peer packets to the holders of `server.ts` and of #4232's lane files before the edits (below).
- [ ] Red first, `overlord-autostart-shadow.test.ts` becomes the acting test (its name kept for the census that reads it):
  `start` writes the pending row under the consent actor and creates the body; `rebind` writes the pending rebind (never
  forced) over an absent body; `restart` ensures the bound id and never stops a live or unmeasured body (C87); `arm` arms each
  ticked, unspent lane and marks it spent; a Try again is consumed once; sign-in dark acts on nothing; the second verdict's
  `none` acts on nothing; a writer's refusal acts on nothing further. The consent census's count moves from zero to one,
  `overlordStartPass.ts`.
- [ ] Wire the acts; widen `StartPassDeps` with the identity port, the journal, the host, the kit route and the body's acts;
  `server.ts` hands them.
- Mutation rows: the act on the first verdict instead of the second; the consent actor replaced by `server('overlord-start')`
  (every writer refuses it: killed); `force: true` on the lane's rebind; the restart over an `up` body.

### Task 9: Nothing from below, and the consent moving under the act

- [ ] Red first, `overlord-autostart-from-below.test.ts`: a session's call and a box-token call of `designate`, `rebind`,
  `restart` and `auto-start` are refused before any writer; a mail to the Overlord's programme or to `coordinator` starts
  nothing; no route under `server/src` reaches `startPass` (census: its one caller is the sweep); and, for each act, the
  consent turned off, then held, between the verdict and the act refuses it in its own transaction (the intent write for a
  restart; `designatePending`, `rebindPending` and the arm writer for theirs), with no body created.
- [ ] Nothing to write if the cases pass on Task 8's code; each case was measured red against a planted bypass.
- Mutation rows: the intent's consent check dropped (the restart case kills it); the writers' `consentActorStands` dropped (PR
  1's guard, re-measured here through the lane).

### Task 10: The readiness cause and C23's hold

- [ ] Red first, `overlord-readiness-start-cause.test.ts`: the served wire carries `start` with the lane's cause on every word
  (one row per readiness word, all fourteen, not only `absent`): `consent-off`, `unconfirmed`, `waiting` with its gate, `recovering`,
  `backing-off` with `until`, `failed` with its stop, and `unmeasured` for a row that cannot be read (never folded into a
  wait); `null` before the lane has a row. While the lane's cause is `recovering` (or `backing-off` with a body bound),
  `readinessNotices` answers no `dead-push` and the wire's `restartable` is false, so the Restart control is not offered.
- [ ] The port reads the lane's row at serve time and on each pass (open choice 5).
- Mutation rows: the dead push not held; the cause read only on `absent`; an unreadable row served as a wait.

### Task 11: The SAFETY bullet, the censuses and the note

- [ ] Peer packet to the holder of `CLAUDE.md` (below). The keep-awake bullet: "composed by the designation's doors and the
  start lane". The CLAUDE.md census tests that read that bullet, if any, re-read.
- [ ] `overlord-autostart-census.test.ts`: the acts' homes (designate, rebind, restart, arm called only from the doors, the
  moved steps and the pass); no act in an L1 file.
- [ ] The note `docs/superpowers/programs/overlord/w323-auto-start-pr3.md`: what landed, the departures, the slips, the
  dependence line.

## Claims and contested paths

Measured from the claims list on 2026-12-04. Each holder gets an exact diff, checked with `git apply --cached --check` on the
base, before the edit; a holder's objection stops that edit.

| Path | Held by | Packet |
|---|---|---|
| `server/src/coord/schema.ts` | #3952's run (claim 9098) | Migration 160 and the db version test |
| `server/src/server.ts` | #4211's run (claim 9079) | The pass's acting deps |
| `server/src/continuity/routes.ts` | #4241's run (claim 9163) | The settle drains a `consent-off` go-live |
| `server/src/watch.ts` | the adaptive cap's run (claim 9166) | None planned: the sweep's call does not change |
| `CLAUDE.md` | #4232's run (claim 9131) | The keep-awake bullet |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | #4212's run (claim 9171) | None planned |
| `server/test/overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts` | #4211's run (claims 9183, 9184) | None planned: new cases go in new files |
| `server/src/coord/overlordAutoStart.ts`, `overlordAutoStartStore.ts` (unclaimed; in #4232's diff, which threads `recorded` into `decideLaneArmStartLane` and `LaneArmPorts`) | #4232's run | A packet before the first edit; the second to land threads `recorded` through every caller, the pass's arm included |
| `server/src/coord/overlordReadinessStore.ts` | #4222's run (claim 9105) | None planned: open choices 4 and 5 keep out of it |

Unheld paths this PR claims at the go, all-or-nothing: the plan and the note, `shared/overlord-designation.ts`,
`shared/overlord-readiness.ts`, `overlordAutoStart.ts`, `overlordAutoStartStore.ts`, `overlordStartPass.ts`,
`overlordStartSteps.ts`, `overlordRoutes.ts`, `overlordDesignationStore.ts`, `overlordConsentStore.ts`, `overlordConsent.ts`,
`overlordReadiness.ts`, `overlordReadinessLane.ts`, `overlordReadinessWiring.ts`, `store.ts`, and the test files above.

## Suites

Each file alone through `ccrc test --`, at most two workers: the new and extended files above; the auto-start, consent,
designation, readiness and restart suites already on `main`; `coord-db`; the single-definition censuses; the mutation floors
filtered to the auto-start sets; `tsc --noEmit` over `server` and its test project. Then one full server run, whose first result
is the wave-done's `suite:` line. The text-reader tests the fast run skips (they run only in the merge queue) are run locally
for every changed `server/src` and `shared` file.

## Not in this wave

- The console: the consent row, the one-time confirm, the class and set the confirm shows (review 4869 R1), and the console's
  words for the new outcome and the readiness `start` field. PR 4's.
- The floors-key placement of `autoStartRecordLine` (review 4903 A4): left as it is, by the brief.

## Departures (slugs; the coordinator issues the numbers at the go)

| Slug | What |
|---|---|
| `autostart-decide-twice` | The pass acts on a second verdict over the row it just recorded, not on the first (review 4897 A1's fix, generalised to every act). |
| `autostart-intent-before-act` | The lane's `attemptId` and a recovery's time are recorded in the lane's transaction before the act, so a crash after the act began still counts. |
| `autostart-go-live-consent-outcome` | A new attempt outcome, `consent-off`, for a lane attempt go-live fails; it counts nowhere. |
| `autostart-lift-clears-lists` | Retire and the switch off clear the lane's stop, count, wait and both lists, where Try again fences them. |
| `autostart-failed-item-column` | The one `failed` item's id lives in the lane's row (migration 160), raised and settled in the lane's own transactions. |
| `autostart-readiness-cause-at-serve` | The readiness wire reads the lane's cause from the lane's row when it is served; no copy is stored. |
| `autostart-repair-by-retire` | The operator's repair for a damaged lane row is Retire or the switch off, whose lift rewrites the row whole. |

## Deviations found

Issued at the go (call 3336), one per departure above, in its order. Every open choice was ruled (a).

- **D-9340** (slug `autostart-decide-twice`): the pass acts only on a second decision made inside the record's own transaction,
  over the counts it just recorded (`overlordAutoStart.ts#autoStartActOf`): a stop, a wait or a spent recovery ceiling that the
  pass's own fold set answers `none`, so an act the first verdict asked for is not run (review 4897 A1's fix, for every act).
- **D-9341** (slug `autostart-intent-before-act`): the act's intent is written in that same transaction before the act
  (`overlordAutoStart.ts#autoStartIntentOf`): a start or rebind names the new body's id as the lane's `attemptId`, and a restart or
  rebind appends its time to the recoveries, so an act that dies half way still counts toward the six (open choice 6).
- **D-9342** (slug `autostart-go-live-consent-outcome`): a new attempt outcome, `consent-off`, for a lane attempt that go-live
  refuses because the consent is no longer `on`; it appends no widening record, owes its stop, and counts nowhere (open choices 1
  and 2).
- **D-9343** (slug `autostart-lift-clears-lists`): Retire and the switch off clear the lane's stop, count, wait and both 24-hour
  lists, in the consent write's own transaction (or Retire's own when it writes no consent row), where Try again fences them by its
  consumed time (open choice 3).
- **D-9344** (slug `autostart-failed-item-column`): the one `failed` item's id lives in a new column of the lane's row (migration
  160, positional), raised in the transaction that stores a stop and settled in the one that finds no stop stored with an item open
  (`overlordAutoStart.ts#autoStartItemOf`): the lane's own go-live lifting a `third`, a consumed Try again, or the lift (open
  choice 4).
- **D-9345** (slug `autostart-readiness-cause-at-serve`): the readiness wire reads the lane's cause from the lane's row when it
  is served; no copy is stored (open choice 5).
- **D-9346** (slug `autostart-repair-by-retire`): the operator's repair for a damaged lane row is Retire or the switch off, whose
  lift rewrites the row's count columns whole (open choice 7).
