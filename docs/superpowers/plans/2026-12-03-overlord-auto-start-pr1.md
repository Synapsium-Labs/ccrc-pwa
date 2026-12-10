# The Overlord starts by itself, PR 1 of 4: the consent, the actor and their guards (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** The operator's standing consent, "Start the Overlord by itself", exists as a journalled, step-up-confirmed
setting, and the one actor it mints is accepted by exactly the three widenings the amended I11 names and refused
everywhere else. Nothing starts in this PR: no lane acts (PR 3), and no decider chooses to start (PR 2).

**Architecture:** One new authority kind, `authority-consent`, joins the authority journal's closed grammar, its fold,
Confirm the restore's record and the stricter-of table. A singleton `overlord_consent` row in `coord.db` (an authority
table, so boot coherence reads it) holds the confirmed record's values; one writer module writes it, from the operator's
account-gated doors only: the new consent door, Retire, and Confirm the restore. The identity port gains `consent()`,
which the attribution adapter answers with a `server` actor it marks as the consent actor, carrying the record's `opKey`.
The designation writers accept that actor for designate and rebind; a new lane-arm decider accepts it for a ticked, unspent
lane once the replay quiz's baseline exists; every other writer refuses it. A singleton `overlord_autostart` row, the start
lane's own, holds the boot record, the held mark after a rollback, and the lanes' spent marks.

**Tech stack:** TypeScript (server, shared), Fastify, `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.2.1 (C83 to C87), its build list "The build, after
wave 299 (#4072) lands, guards first", item 1, word for word; Table 11.5's rows for the consent (the "consent switch",
`authority-consent`, "The consent actor", `overlord_autostart`); Table 11.2's paragraph on the start lane; Table 11.7a's I11.
Approved by the operator on 2026-12-03 (item 891), merged in #4073. Measured against `main` `d8350f510e`.

**Adds no dependence on the coding harness.** Everything here is the server's own storage, journal, deciders and doors;
nothing reads a Claude Code file, flag or output.

## In short

- **Item 1 is the guards, built first.** It builds the consent, its record, its door, its actor and every refusal of
  that actor, red-first, so that PR 2's decider and PR 3's lane are built on guards already proved.
- **Off, unconfirmed, on.** With no row, the consent reads `unconfirmed` (on by default, effective once confirmed). A
  confirm behind the step-up writes `on` with its class, set and ticked lanes; the switch off and Retire write `off`. A
  roll forward over a build without the boot record reads an `on` record `unconfirmed` (the held mark).
- **The actor is a `server` actor with a mark.** No new actor kind and no migration of any actor column. Writers tell it
  apart by the adapter's private mark, never by its subject text, and each writer that accepts it reads the consent again
  in its own transaction, so it is void the moment the consent is off, held or replaced.
- **One migration, two tables, no seed.** `overlord_consent` (an authority table) and `overlord_autostart` (the lane's).

## What the code says, measured at `d8350f510e`

Each name the brief lists, where it lives, and where the spec and the code disagree. A disagreement that changes what is
built is a deviation below.

| Name in the spec | Where it is | Agrees? |
|---|---|---|
| `authorityDirection` | `server/src/coord/overlordAuthority.ts#authorityDirection`, a switch over `OverlordAuthorityMove` (every kind but the Confirm record) | Yes. The kind's case joins it (`on` widens, `off` narrows). The grammar is closed with exact keys per kind (`KEYS`, `OVERLORD_AUTHORITY_KINDS`), so a build without the kind reads the file `malformed`, as Table 11.5's row says. |
| Confirm the restore's record and its stricter-of table | `overlordAuthority.ts` (`authority-restore-confirmed`, exact keys), `overlordRestore.ts#restoreStricter` (one row per field, `RestoreSide`, `NARROWEST_RESTORE_SIDE`), `overlordRestore.ts#confirmRestorePlan`, `overlordRestoreRows.ts` (the rows' side), `overlordRestoreState.ts` (the door's transaction) | Partly. Exact keys mean a Confirm record written before this PR has no `consent` field and must still read here (D-9290). The spec's "stricter of" for the consent leaves the lanes' spent marks out, and those roll back with `coord.db` (D-9291, open choice 1). |
| Boot coherence's authority tables | `overlordAuthorityJournal.ts#OVERLORD_AUTHORITY_TABLES` (`overlord_designation`, `overlord_ladder`, `overlord_latches`, `decision_rows`), read by `readRows` for Table 7.6a's "missing" | Yes. `overlord_consent` joins the list, never seeded, so a box that upgrades boots coherent. `overlord_autostart` holds no authority value and stays out. |
| `response_boots` | `schema.ts` (`epoch INTEGER PRIMARY KEY, bootedAt, buildSha`), written once per boot by `responsesStore.ts#recordResponseBoot`, called from `index.ts` right after `bootPushOutbox` | Yes. The epoch is the rowid; since the newest row is never deleted, a new epoch is always above every earlier one, so the comparison is by epoch, never by time. |
| `deleteResponsesThroughInTx` | `responsesStore.ts`: `DELETE FROM response_boots WHERE bootedAt <= ? AND epoch < (SELECT MAX(epoch) …)` | Yes: it keeps the newest row. Its caller is the responses lane's retention pass, a timer, which starts after the boot step in `index.ts`. Task 9 pins both. |
| The identity port | `server/src/auth/callerIdentity.ts#CallerIdentity` (`session`, `incarnation`, `operator`, `console`, `server`), adapter `server/src/auth/attributionIdentity.ts` (the ONE minting place: a private `WeakSet`, `isRecordedActor`, `isAccountGateOperator`, `serverActorOf`) | Yes. `consent()` joins the port; its mark is a second private `WeakMap` in the same adapter. |
| The designation writers | `overlordDesignationStore.ts`: `designatePending`, `rebindPending`, `goLive`, `failPending`, `retire`, `applyDesignationRestoreInTx`, `setModelClass`, `setAccountSet`; one actor check, `actorRefused = !isAccountGateOperator` | Yes. `goLive` takes no actor (it copies the pending attempt's), so "accept it for designate and rebind" is `designatePending` and `rebindPending`. |
| `decideLaneArmPost`, `decideLaneArmCoordLive`, `laneArmRowRefusal` | `server/src/coord/laneArm.ts` (L1); `laneArmRowRefusal` is module-private | Yes. This PR exports it, as the spec says. |
| `CoordStore.setLaneArm` | `server/src/coord/store.ts`: one upsert, no check, no actor | Yes, as the spec says. The start lane's arm wraps it with the spent mark in one transaction. |
| The invariant monitor | `server/src/coord/invariants.ts#INVARIANT_MAP`; I11 reads `tables-absent` (no predicate), I7 runs (`i7Authority`, over two `RestoreSide`s) | Partly. "The amended I11 in the invariant monitor" can only be its row: there is no I11 predicate on `main` (D-9298). I7 reads `RestoreSide`, which gains the consent (D-9297). |
| Every other widening | the rung and a latch clear: `overlordLadderStore.ts#ladderActor(…, 'widen')` asks `isAccountGateOperator`; the class and the set: `actorRefused`; a decision-model gate row: `decisionModelStore.ts#moveDecisionRowInTx` takes a string actor; grants and kinds: no writer on `main` | Partly. The decision model's writer has no actor to check, and grants and kinds do not exist yet, so their refusal is by reach (D-9294). |
| A `server` actor and the designation table | the four actor columns read through `shared/overlord-identity.ts#readActorColumns`; kind `server`, issuer `server`, strength `attributed` are all in its maps | Yes: no migration, and an older build reads the row. |

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

| # | Choice | Options | Recommended, and why |
|---|---|---|---|
| 1 | The consent's row in Confirm the restore's stricter-of table | (a) `on` only when both sides read `on` with the same `opKey`, else `off`. (b) Always `off`: the operator confirms again after any Confirm. | **(b).** The lanes' spent marks live in `coord.db` and roll back with it, so under (a) a lane the operator set back to shadow after the snapshot could be armed again under the same consent. Confirm is a rare, step-up act already, and one more confirm is the safe direction. D-9291. |
| 2 | Where "Start now records the consent" is built | (a) PR 4, with the Start form that shows the ticked lanes. (b) PR 3. (c) This PR. | **(a).** Build item 1 does not name it, and the record carries the lanes the form shows ticked, which only PR 4's form draws. D-9292. |
| 3 | Try again on a consent that is not confirmed | (a) refuse `consent-unconfirmed`. (b) store the flag anyway. | **(a).** With no row, storing the flag would create a row of an authority table with no journal record before it, which boot coherence reads as `missing`; and there is nothing to try again. D-9289. |
| 4 | The door's body | `{ "state": "on", "model": "opus"\|"fable", "accountPools": {pools, untagged}, "lanes": [...] }`, `{ "state": "off" }`, `{ "tryAgain": true }`, one of the three and nothing else | **As written.** `on` asks the account gate's step-up; `off` and `tryAgain` ask the gate with no step-up. `lanes` is a sorted, unique subset of the three W1a rows (`continuity/quiz.ts#W1A_ARM_ROWS`). |

## Global constraints

- Fixture HOMEs and in-memory or temp `coord.db` only; no live probe of the fleet; no ccd verb runs.
- Nothing touches `ccd/ccrc`, `ccd/ccd` or the session hook.
- Every guard ships with a mutation row measured red, then restored (`../ccrc-coordinator/references/mutation-run.py`).
- Every test and typecheck runs through `ccrc test --`, each file alone, at most two workers.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Files, rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/overlord-consent.ts` (new) | L0 | C5 | The consent's words: states `on`/`off`, read words `on`/`off`/`unconfirmed`/`unmeasured`, the door body type, the lane list type |
| `shared/refusal.ts` | L0 | K | `consent-off` 409, `consent-unconfirmed` 409 |
| `shared/switches.ts` | L0 | K | The settings row `overlord-auto-start` |
| `server/src/coord/overlordAuthority.ts` | L1 | C5 | The kind: keys, grammar, direction, fold; the Confirm record's optional `consent` |
| `server/src/coord/overlordAuthorityJournal.ts` | L3 | C5 | `overlord_consent` in `OVERLORD_AUTHORITY_TABLES` |
| `server/src/coord/overlordConsent.ts` (new) | L1 | C5 | `consentReadOf`, `consentDoorVerdict`, `parseConsentBody`, `retireConsentVerdict` |
| `server/src/coord/overlordConsentStore.ts` (new) | L3 | C5 | The one writer module of `overlord_consent`, and its reader |
| `server/src/coord/overlordAutoStart.ts` (new) | L1 | C3 | `autoStartBootVerdict` (the boot comparison) and `decideLaneArmStartLane` (the start lane's lane-arm decider, on the shared rule; Table 11.5 places it in C3) |
| `server/src/coord/overlordAutoStartStore.ts` (new) | L3 | C3 | The one writer of `overlord_autostart`: the boot record, the held mark, the spent marks, the arm under the consent |
| `server/src/coord/laneArm.ts` | L1 | unchanged | Export `laneArmRowRefusal`, nothing else |
| `server/src/auth/callerIdentity.ts` | L2 | C8 | `consent()` on the port |
| `server/src/auth/attributionIdentity.ts` | L3 | C8 | The consent mint, `isConsentActor`, `consentRefOf` |
| `server/src/coord/overlordDesignationStore.ts` | L3 | C5 | `designatePending` and `rebindPending` accept the standing consent actor |
| `server/src/coord/overlordRestore.ts`, `overlordRestoreRows.ts`, `overlordRestoreState.ts` | L1, L3, L4 | C5 | The consent's side, its row, its field in the record, its write at Confirm |
| `server/src/coord/overlordRoutes.ts` | L4 | C5 | `POST /api/overlord/auto-start`; Retire turns the consent off |
| `server/src/coord/overlordBoardRead.ts` | L3 | C5 | The board's reader of the new settings row |
| `server/src/coord/invariants.ts` | L1 | C5 | I11's amended row; I7 compares the consent |
| `server/src/coord/schema.ts` | L3 | C5 | The migration |
| `server/src/coord/store.ts` | L3 | C5 | Thin delegations the doors call (`consentRead`, `setConsent`, `armLaneUnderConsent`), as for the ladder |
| `server/src/index.ts` | L5 | — | The boot step's call, right after `recordResponseBoot`; the adapter's consent read wired |
| `CLAUDE.md` | rules | — | The door's sentence in the Overlord doors paragraph |
| Tests (new): `overlord-consent.test.ts`, `overlord-consent-store.test.ts`, `overlord-consent-route.test.ts`, `overlord-consent-retire.test.ts`, `overlord-consent-actor.test.ts`, `overlord-consent-refusals.test.ts`, `overlord-autostart-boot.test.ts`, `overlord-autostart-boot.integration.test.ts`, `lane-arm-start-lane.test.ts`, `overlord-authority-rollback-row.test.ts`, `single-definition/overlord-consent-census.test.ts` | — | — | — |
| Tests (extended): `overlord-authority.test.ts`, `overlord-restore.test.ts`, `overlord-restore-rows.test.ts`, `overlord-restore-route.test.ts`, `caller-identity.test.ts`, `designation-actor.test.ts`, `responses-store.test.ts`, `switches.test.ts`, `overlord-board.test.ts`, `invariants.test.ts`, `box-token-census.test.ts`, `coord-db.test.ts` (the version count) | — | — | — |

## The migration

One entry at the next positional slot (153 on `main` `d8350f510e`; #4090 also holds a positional 153, so whoever lands
later merges `main` and renumbers by position, re-measuring with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`). As landed: 155, after
#4090's 153 and #4161's 154 (main `7a46feff0e`, absorbed by merge on the coordinator's word):

```sql
CREATE TABLE overlord_consent (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL CHECK (state IN ('on', 'off')),
  opKey TEXT NOT NULL,                 -- the authority-consent record this row carries
  model TEXT NOT NULL CHECK (model IN ('opus', 'fable')),
  accountPools TEXT NOT NULL,          -- {pools, untagged}, as overlord_designation's
  lanes TEXT NOT NULL,                 -- a JSON array, sorted, of the ticked W1a rows
  tryAgainAt INTEGER,                  -- the request flag (not an authority field, never journalled)
  actor TEXT NOT NULL, actorKind TEXT NOT NULL, actorIssuer TEXT NOT NULL, actorStrength TEXT NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE TABLE overlord_autostart (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  lastBootEpoch INTEGER,               -- the last response_boots epoch the lane recorded as its own
  heldOpKey TEXT,                      -- the on record held after a foreign boot (reads unconfirmed)
  lanesSpent TEXT NOT NULL DEFAULT '[]',
  lanesSpentFor TEXT,                  -- the opKey the spent marks belong to
  updatedAt INTEGER NOT NULL
);
```

No seed: an absent `overlord_consent` row reads `unconfirmed`, an absent `overlord_autostart` row reads "no boot recorded,
nothing held, nothing spent". An older build at this version takes `db.ts` rule 3 and ignores both tables (Table 11.5).
PR 2 and PR 3 add their own columns to `overlord_autostart` by their own migrations (D-9296).

## Tasks

Each task is red-first: write the test, run it and see it red, build, run it and see it green, then the mutation row
where it names one, then commit. Suites run as `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/<file>`
from `server/`.

### Task 1: The consent's words (L0)

**Files:** create `shared/overlord-consent.ts`; modify `shared/refusal.ts`; test `server/test/overlord-consent.test.ts`.

- [ ] Test: `CONSENT_STATES` is `['on', 'off']`; `CONSENT_READ_WORDS` is `on`, `off`, `unconfirmed`, `unmeasured`;
  `consent-off` and `consent-unconfirmed` are refusals at 409; the module imports nothing.
- [ ] Red, build, green. Rings guard and `single-definition`.

### Task 2: The `authority-consent` record

**Files:** `server/src/coord/overlordAuthority.ts`; test `overlord-authority.test.ts`.

- [ ] Tests: the entry `{kind, opKey, state, modelClass, accountSet, lanes}` reads with exact keys; a missing or extra
  key, a state outside `on`/`off`, a lane outside the W1a rows, unsorted or repeated lanes, each refuse `bad-field`;
  `authorityDirection` reads `on` as `widens` and `off` as `narrows`; the fold's new `consent` field is the last
  record's value, `null` with none; a Confirm record WITH a `consent` field reads, and one WITHOUT reads too and folds
  the consent `off` (D-9290); a Confirm record with a malformed `consent` refuses.
- [ ] Red, build, green.
- [ ] Mutation rows: `on` read as `narrows`; the lanes' W1a check removed; the Confirm record's absent field folded `on`.

### Task 3: Table 11.5's rollback row

**Files:** test `server/test/overlord-authority-rollback-row.test.ts`.

- [ ] Test: a journal file holding an `authority-consent` record, read through the previous release's format (the
  grammar with `main` `d8350f510e`'s kind list, pinned as a literal in the test), reads `malformed`; boot coherence then
  answers `rolled-back`; every widening writer (designate, the rung up, a latch clear, the class to `fable`, a set
  widened, a decision-model gate armed) refuses `authority-rolled-back`; Retire answers `row-only` and its row binds no
  session, so the body is taken off. A CONTROL with the record left out reads `coherent`.
- [ ] Red (the reader of this build reads the record), build the pinned format in the test, green. This task writes no
  production code: it pins today's fail-closed behaviour so that no later PR loosens it.

### Task 4: The two tables

**Files:** `server/src/coord/schema.ts`; `overlordAuthorityJournal.ts`; tests `coord-db.test.ts`,
`overlord-authority-coherence.test.ts`.

- [ ] Tests: the version count rises by one; both tables exist with their CHECKs; `overlord_consent` is in
  `OVERLORD_AUTHORITY_TABLES`, so a row with no journal head reads `missing`; `overlord_autostart` is not, so its row
  alone reads `coherent`.
- [ ] Red, build, green. Mutation row: `overlord_consent` dropped from the list.

### Task 5: The consent's reader and its one writer module

**Files:** create `overlordConsent.ts` (L1), `overlordConsentStore.ts` (L3); `store.ts` delegations; tests
`overlord-consent-store.test.ts`.

- [ ] Tests:
  - `consentReadOf(row, autostart)`: no row reads `unconfirmed` (`never`); `off` reads `off`; `on` with `heldOpKey`
    equal to its `opKey` reads `unconfirmed` (`held`); `on` otherwise reads `on` with the record's values; an unreadable
    column, or an unreadable `overlord_autostart`, reads `unmeasured`, never folded.
  - `setConsent` appends the `authority-consent` record first, then writes the row, in one transaction opened through
    `txWithAuthorityReceipt`; `on` while the guard is not coherent refuses `authority-rolled-back` or
    `authority-unmeasured` and writes nothing; `off` lands `row-only` then; it takes only the account gate's operator
    actor (a console actor, a session actor, `serverActorOf(…)` and the consent actor are each refused `actor`).
  - `requestTryAgain` writes only `tryAgainAt`, appends nothing, and refuses on `off` (`consent-off`) and on
    `unconfirmed` (`consent-unconfirmed`, D-9289).
- [ ] Red, build, green. Mutation rows: the append moved after the row write (the coherence test reds); the actor check
  removed; the `held` comparison removed.

### Task 6: The consent door, `POST /api/overlord/auto-start`

**Files:** `overlordRoutes.ts`; `overlordConsent.ts#parseConsentBody`, `#consentDoorVerdict`; test
`overlord-consent-route.test.ts`.

- [ ] Tests, over the real gate on an in-memory store:
  - while sign-in is dark every form refuses `auth-off`, before any read;
  - `on` asks the step-up (`step-up-required` without one); `off` and `tryAgain` ask none;
  - a body with two forms, an unknown key, a lane outside the W1a rows, or an account set the grammar cannot spell
    answers `bad-request` and writes nothing;
  - `on` writes the row and appends the record with a fresh `opKey`; `on` again appends again with another `opKey`
    (a new confirm), so a held mark no longer matches;
  - `off` over `off` answers `changed: false` and appends nothing;
  - `tryAgain` answers `consent-off`, `consent-unconfirmed`, or `ok` with the flag set;
  - the door runs on the coordination serialiser.
- [ ] Red, build, green. Mutation rows: the step-up asked for `off` (the `off` test reds); not asked for `on`.

### Task 7: Retire turns the consent off in every state

**Files:** `overlordRoutes.ts` (the DELETE door); `overlordConsent.ts#retireConsentVerdict`; test
`overlord-consent-retire.test.ts`.

- [ ] One red-first test per state, each starting from a consent `on`: nothing bound (no row, and a retired row),
  pending, live, failed. Each ends with the consent `off`, one `off` record appended in a transaction of its own before
  the designation's retire, and the designation's answer as today. A fifth: consent `unconfirmed` with nothing bound
  appends `off` (Retire records the operator's no). A sixth: consent already `off` and nothing bound or pending writes
  nothing and appends nothing (the no-op). A seventh: consent `off` with a body bound retires the body and appends no
  consent record.
- [ ] Red, build, green. Mutation row: the consent write skipped when nothing is bound.

### Task 8: The identity port's `consent()`

**Files:** `callerIdentity.ts`, `attributionIdentity.ts`; `index.ts` (the adapter's `consent` dependency); test
`caller-identity.test.ts`.

- [ ] Tests: `consent()` answers a frozen, minted actor of kind `server`, issuer `server`, strength `attributed`, only
  when the consent reads `on` and the authority guard reads `coherent`; it answers `null` for `off`, `unconfirmed`
  (never or held), `unmeasured`, and a guard `rolled-back` or `unmeasured`. `isConsentActor` is true for it and false for
  `serverActorOf('x')`, for a structurally equal literal, and for a copy (spread or JSON round trip);
  `consentRefOf` answers the record's `opKey` for it and `null` for every other actor. `isRecordedActor` is true for it,
  `isAccountGateOperator` false.
- [ ] Red, build, green. Mutation rows: the coherence check removed; `isConsentActor` reading the subject text.

### Task 9: The boot record and the held mark

**Files:** create `overlordAutoStart.ts#autoStartBootVerdict` (L1), `overlordAutoStartStore.ts#recordLaneBootInTx`;
`index.ts`; tests `overlord-autostart-boot.test.ts`, `overlord-autostart-boot.integration.test.ts`,
`responses-store.test.ts`.

The verdict reads: this process's boot epoch (or `unwritten`), the lane's `lastBootEpoch` (or none), the epochs of the
`response_boots` rows above it (or `unreadable`), and the consent's `on` record's `opKey` (or none). It answers the epoch
to record and the `opKey` to hold, or none.

- [ ] One red-first case per arm, each a named row sequence (C84's list):
  - a foreign boot between two recorded lane boots: the console's rollback, the shell's `ccrc rollback`, the watchdog's
    `ccrc rollback --from watchdog`, and the fallback deploy script's push: each holds;
  - the lane build's boot, a failed gate, a restored older boot, then the lane build: holds;
  - two consecutive lane boots: hold nothing; a first lane boot with no recorded boot: holds nothing;
  - no `on` record: holds nothing, whatever the rows;
  - this process's row unwritten, or the rows unreadable: holds (the safe direction), and logs.
- [ ] Integration: one temp `coord.db` and one authority journal, three starts of the boot step: the lane build with
  a consent `on` record (recording its boot), a build without the lane (`recordResponseBoot` alone), the lane build
  again: the consent reads `unconfirmed` (`held`). Then a new confirm reads `on`.
- [ ] Retention: `deleteResponsesThroughInTx` with a cutoff past every row leaves the newest row; and a static test pins
  that `index.ts` calls the lane's boot step after `recordResponseBoot` and before it builds the responses lane, so the
  boot step reads a foreign row before the build's first retention pass.
- [ ] Red, build, green. Mutation rows: the epoch comparison `>` turned `>=` (two consecutive lane boots hold); the
  unreadable arm folded to "hold nothing".

### Task 10: The designation writers accept the consent actor for designate and rebind only

**Files:** `overlordDesignationStore.ts`; tests `designation-actor.test.ts`, `overlord-consent-actor.test.ts`.

- [ ] Tests: `designatePending` and `rebindPending` accept a standing consent actor and record its four columns;
  each refuses it (`actor`, nothing written) once the consent is `off`, after Retire, when held, and when the consent's
  `opKey` is no longer the actor's (a new confirm): the writer reads the consent again in its own transaction (D-9293).
  `retire`, `setModelClass`, `setAccountSet` and `applyDesignationRestoreInTx` refuse it.
- [ ] Red, build, green. Mutation rows: the in-transaction re-read removed (the "after Retire" case reds); the
  acceptance widened to `setModelClass`.
- [ ] Fix round 1 (review 4831 F1, departure `consent-designate-follows-c83`): a designate under the consent actor is
  admitted at exactly C83's values, the consent's class and set on a row never designated (no row, or `designatedTerm` 0)
  and the row's own class and set otherwise; no third value. Cases: a designated row whose class and set differ from the
  consent is admitted at the row's values, refused at the consent's, and refused at any third value; a row whose designate
  never went live takes the consent's values.

### Task 11: The start lane's lane-arm decider and the spent marks

**Files:** `laneArm.ts` (export `laneArmRowRefusal`); `overlordAutoStart.ts#decideLaneArmStartLane`, beside the two deciders
in what it asks and built on their shared rule; `overlordAutoStartStore.ts#armLaneUnderConsentInTx`;
`store.ts#armLaneUnderConsent`; test `lane-arm-start-lane.test.ts`.

`decideLaneArmStartLane({ lane, row, baseline, ticked, spent, gate? })` answers `not-w1a`, `gated`, `unreadable`,
`baseline-missing`, `not-ticked`, `spent`, `mark-spent` (live already: set the mark, write no arm) or `write`. The
writer runs in one transaction: it refuses any actor but a standing consent actor (read again in this transaction),
reads the row, the baseline and the marks, asks the decider, and on `write` calls `setLaneArm` and sets the mark; on
`mark-spent` sets the mark only. Marks whose `lanesSpentFor` is not the consent's `opKey` read cleared.

- [ ] Tests (C85's two, then the refusals):
  - arm, set back to shadow, the next pass does not arm it again; a new confirm (another `opKey`), and it does;
  - another actor arms it, a pass marks it spent, it is set back to shadow, the next pass does not arm it;
  - `baseline-missing` with no baseline, and `unreadable` with an unreadable baseline;
  - a lane the record did not tick; a spent lane; the consent `off`; after Retire; an actor that is not the consent
    actor (the operator's, `serverActorOf`); a row whose gate stands; a non-W1a row.
- [ ] Red, build, green. Mutation rows: the spent check removed; the `ticked` check removed; the baseline rule bypassed.

### Task 12: Every other widening refuses the consent actor

**Files:** test `overlord-consent-refusals.test.ts`.

- [ ] Tests, each with a standing consent actor: the rung up (`setRung`), a latch clear, the class to `fable`, a set
  widened, Confirm the restore's writers, and a lane-arm write through the card's and the coordinator's deciders (which
  take no actor, so the test pins that their doors mint the operator's or attribution's actor and never call
  `consent()`). Each refuses and writes nothing. The decision-model gate rows, grants and kinds are refused by reach,
  Task 14's census (D-9294).
- [ ] Red where a writer accepted it, green. Mutation row: `ladderActor`'s widen arm taking any recorded actor.

### Task 13: A session, a box-token call and a mail cannot start it

**Files:** test `overlord-consent-route.test.ts` (a describe of its own).

- [ ] Tests, sign-in armed: `POST /api/overlord/auto-start` with the box token header and no cookie answers
  `unauthenticated` and writes nothing; with a session's attribution in the body, the same; a mail to the Overlord's
  role and to `coordinator` whose subject and body name the consent writes nothing to `overlord_consent` or
  `overlord_autostart`, and no designation row appears.
- [ ] Red (the door absent first), green.

### Task 14: The censuses

**Files:** `server/test/single-definition/overlord-consent-census.test.ts`; `box-token-census.test.ts`; `CLAUDE.md`.

- [ ] The consent actor is minted only by the consent adapter: the consent mark and its mint appear in
  `attributionIdentity.ts` alone, and `consent(` is called on the identity port from no file under `server/src` but the
  start lane's modules (none in this PR, so the allowed set is empty and PR 3 adds its file, by name).
- [ ] No box-token route and no session-callable route writes the consent or starts the lane: the writer module and
  `overlord_autostart`'s writer are imported only by `overlordRoutes.ts`, `overlordRestoreState.ts`, `store.ts` and
  `index.ts`; every route that calls them asks the account gate (`deps.gate`) before the call,
  none is in `auth/gate.ts`'s EXEMPT table, and none consults the box token.
- [ ] `overlord_consent` and `overlord_autostart` each have one writer module (SQL census over `server/src`).
- [ ] `OVERLORD_OPERATOR_DOORS` gains `/api/overlord/auto-start`, checked against the file both ways.
- [ ] `CLAUDE.md`, the Overlord doors paragraph, gains: "`POST /api/overlord/auto-start` (the start consent, §3.2.1 of
  the Overlord design: on behind the step-up, off and Try again with none) consults no box token either, is
  session-gated when armed, and refuses `auth-off` while sign-in is dark."
- [ ] Each census has a CONTROL that plants a violation and sees it. Mutation row per census: the planted import or call.

### Task 15: The switchboard row and the board

**Files:** `shared/switches.ts`; `overlordBoardRead.ts`; tests `switches.test.ts`, `overlord-board.test.ts`.

- [ ] Tests: the row `overlord-auto-start` (`setting: 'overlord_consent.state'`, default `on, unconfirmed until the
  operator confirms it`, owner C5, writer `POST /api/overlord/auto-start; Retire; Confirm the restore`); the counts
  rise (51 rows, 11 settings); the board's reader answers it (`unconfirmed`, `on`, `off`, or `read-failed`).
- [ ] Red, build, green.

### Task 16: Confirm the restore carries the consent

**Files:** `overlordRestore.ts`, `overlordRestoreRows.ts`, `overlordRestoreState.ts`, `overlordConsentStore.ts#applyConsentRestoreInTx`;
tests `overlord-restore.test.ts`, `overlord-restore-rows.test.ts`, `overlord-restore-route.test.ts`.

- [ ] Tests: `RestoreSide` gains `consent`; the narrowest is `off`; `restoreStricter` answers `off` in every case
  (open choice 1, D-9291); the Confirm record carries `consent: off`; the door writes the consent row `off` through the
  writer module, in Confirm's transaction (D-9295); a restore of the server's store alone, over a journal whose last
  consent record is `off`, never brings `on` back.
- [ ] Red, build, green. Mutation row: the consent row left out of Confirm's writes.

### Task 17: The invariant monitor

**Files:** `invariants.ts`; tests `invariants.test.ts`, `single-definition/invariant-table.test.ts` (unchanged, must
stay green).

- [ ] I11's row reads the amended text ("authority widens only by the operator, or by the consent actor for designate,
  rebind and a ticked, unspent lane"), its tables add `overlord_consent`, `overlord_autostart` and `lane_arm_settings`,
  and it stays `tables-absent`, with `waitsOn` naming the actor columns its predicate needs (D-9298).
- [ ] I7 compares the consent: a row side `on` over a journal side `off` after a restore is a finding (D-9297).
- [ ] Red, build, green. Mutation row: I7's consent comparison removed.

## Claims and contested paths

Taken at go, all-or-nothing, after re-reading the claims list. Held by others at the plan's writing: `server/src/coord/schema.ts`
and `server/src/index.ts` (the Linear programme's run 4498), and `shared/refusal.ts`, `CLAUDE.md`,
`server/test/box-token-census.test.ts`, `server/src/auth/gate.ts`, `server/test/rings/fastify-l4.data.ts` (Kit's run 4711,
whose #4090 is landing). For each still held at go, a peer packet (the unified diff against the holder's named base)
goes to the holder before the edit, and the uncontested tasks go first.

## Suites

Each file alone, at most two workers: every suite above, plus `box-token-census`, `coord-pause-route`, the
`single-definition` directory, `invariants`, `invariant-facts`, `invariant-lane`, `invariant-findings-store`,
`invariant-i12`, the `overlord-authority-*` and `overlord-restore-*` suites, `lane-arm-*`, and the server type check
(`ccrc test -- npx tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`). The shell lint ratchet is never run.

## Not in this wave

`autoStartVerdict`, the back-off, the digest, the ceilings, Try again's consumption and the rest of `overlord_autostart`
(PR 2); the lane acting, go-live's re-check, the readiness cause and the keep-awake SAFETY bullet (PR 3), and PR 3 also
emits the record-only feed row for a lane armed under the consent, as the lane-arm route does (review 4831 A2); the console's
consent row, the one-time confirm, Start now's consent and the Throne Room's line (PR 4); the consent on the designation
read's answer (PR 4, with its reader).

## Deviations found

The ledger allocator issued D-9289 to D-9298 to this plan (run 4783). Each is defined here.

- **D-9289** (auto-start-try-again-unconfirmed): Try again on a consent that reads `unconfirmed` (no row, or held) refuses
  `consent-unconfirmed`; the spec names only `consent-off`. Storing the flag with no row would create a row of an
  authority table with no journal record, which boot coherence reads as `missing`, and there is nothing to try again.
- **D-9290** (auto-start-confirm-consent-optional): the Confirm record's `consent` field is read when present and folds as
  `off` when absent, because Confirm records written before this PR lack it and the grammar's exact keys would otherwise
  refuse every such journal. A Confirm written by this build always carries it.
- **D-9291** (auto-start-restore-consent-off): the consent's row of the stricter-of table is `off` in every case (open
  choice 1, recommended), not the stricter of two sides, because the lanes' spent marks roll back with `coord.db` and
  could let a lane be armed twice under one consent. The operator confirms again after any Confirm the restore.
- **D-9292** (auto-start-start-now-consent-in-pr4): "Start now records the consent too" (C83) is built in PR 4 with the
  Start form, not in this PR; build item 1 does not name it, and the record carries the lanes only that form shows ticked.
- **D-9293** (auto-start-writers-reread-consent): each writer that accepts the consent actor reads the consent again in its
  own transaction and refuses the actor unless the consent reads `on`, not held, with the actor's `opKey`. The spec has the
  adapter read it inside the coordination hold; the writer's read makes the actor void at the write itself.
- **D-9294** (auto-start-refusal-by-reach): the decision model's gate rows (whose writer takes a string actor) and grants and
  kinds (no writer on `main`) refuse the consent actor by reach, not by an actor check: the census holds that no module but
  the start lane's asks `consent()`, and the start lane's modules call none of those writers.
- **D-9295** (auto-start-confirm-writes-consent): Confirm the restore writes the consent row, through the consent's writer
  module, as a fourth caller beside the consent door, Start now and Retire, which the spec's table names alone.
- **D-9296** (auto-start-autostart-pr1-columns): `overlord_autostart` is created with this PR's columns only (the boot
  epoch, the held mark, the spent marks); PR 2 and PR 3 add theirs by their own migrations, so no column stands unused.
- **D-9297** (auto-start-i7-reads-consent): I7 compares the consent field too, because `RestoreSide` gains it; build item 1
  names only I11.
- **D-9298** (auto-start-i11-row-only): "the amended I11 in the invariant monitor" amends I11's row (its text, tables and
  `waitsOn`); I11 has no predicate on `main`, and stays `tables-absent` until one is built with the actor columns it reads.

### Departures recorded in fix round 1 (review 4831), by slug

- **consent-designate-follows-c83** (the coordinator's ruling on F1: follow C83): a designate under the consent actor is
  admitted with exactly the values C83 names, the confirmed consent's class and set on a row never designated (no row, or
  one whose `designatedTerm` is 0, so no designate ever went live) and the row's own class and set otherwise, which the
  operator set. No other value is admitted. The build of the first round admitted only the consent's values on every row.
  The spec's C45 and C46 sentences now say the same, one sentence each.
- **consent-off-row-only-no-row-writes-nothing** (review 4831 F2): when Retire's (or the door's) `off` lands `row-only`
  because the guard is not coherent, and no consent row exists, `setConsent` writes nothing and answers `changed: false`,
  the same as Retire's keep arm, so no authority row stands with no record behind it.
