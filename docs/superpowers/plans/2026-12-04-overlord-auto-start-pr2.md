# The Overlord starts by itself, PR 2 of 4: the decider (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** The start lane can decide. One pure decider, `autoStartVerdict`, reads every input C83 lists and answers
what the lane would do: nothing, wait on a named gate, ask the probe, arm the ticked lanes, start, restart, rebind,
back off until a time, or stop as `failed`. The back-off, the two ceilings, the stable digest, the 2-hour rule and Try
again are its sub-deciders. The lane runs as one shadow arm of the renewal lane: it records what it would do in
`overlord_autostart` and acts on nothing. Starting, restarting, rebinding and arming are PR 3's.

**Architecture:** The create's steps (the facts a start reads, the create after the pending row, the pending deadline)
leave `overlordRoutes.ts`'s closure for one module the doors and the lane share, `overlordStartSteps.ts` (L4, C5),
with characterization tests first. `overlordDesignation.ts#createSteps` is exported, so the lane decides through the
designate door's own steps. The decider and its sub-deciders join `overlordAutoStart.ts` (L1, C3). One migration
(positional: 156 on this branch, renumbered by whoever lands later)
adds the lane's columns to `overlord_autostart`; its one writer, `overlordAutoStartStore.ts`, gains the pass's
record. The renewal lane's port (`OverlordLanePort`) gains one method, `startPass`, which the generations sweep calls
once a pass on the coordination serialiser.

**Tech stack:** TypeScript (server, shared), `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.2.1 (C83 to C87), build item 2, word for word;
Table 3.2a; Figure 14; Table 11.1f's rows for `autoStartVerdict` and `overlord_autostart`. Approved on item 891.
Measured against `main` `ee9b514c9f` (PR 1 merged as #4136).

**Adds no dependence on the coding harness.** The decider reads the server's own facts. The one fleet read, the
pool-answer probe, is the one the operator's Start already asks (open choice 1), and nothing reads a Claude Code
file, flag or output.

## In short

- **One decider, one shadow arm.** `autoStartVerdict` answers one of thirteen words, and the shadow arm records the
  word, its cause and its gate in `overlord_autostart`. It calls no writer of the designation, no lane arm and no
  acting method of the body.
- **The door's own steps.** Rows 4 to 9 of Table 3.2a are decided by the designate door's `createSteps`, exported
  as it stands. The lane adds no second copy of a gate.
- **The probe is optional.** With every other gate passing and no fresh answer, the verdict is `probe-due`. The
  shadow arm asks at most once a minute, and records when it last asked (open choice 1).
- **The counts live in the row.** It holds the failed-start times, the restart and rebind times, the next try, the
  digest, the went-live mark and the last Try again consumed. A server restart resumes them.
- **The next positional migration.** `main` ends at 155, and the name-pool run (#4211) plans 156. #3952 holds a
  positional slot too. The array is positional, so this branch writes 156 (157 or later once one of those lands
  first), and whoever lands later renumbers by position.

## What the code says, measured at `ee9b514c9f`

| Name in the spec | Where it is | Agrees? |
|---|---|---|
| `createSteps` | `server/src/coord/overlordDesignation.ts#createSteps`, module-private; `designateVerdict` and `rebindVerdict` call it | Yes. Exported unchanged; the decider calls it with the consent's or the row's class and set (C83). |
| The create's steps | `overlordRoutes.ts`: `readAccountFacts`, `startFactsOf`, `laneViewOf`, `createBody`, `PENDING_DEADLINE_MS`, inside `registerOverlordRoutes`' closure | Yes. They move to `overlordStartSteps.ts`; the doors call them from there. |
| The probe | `OverlordBody.poolAnswer(id)`, parsed by `poolrule.ts#parsePoolAnswer`; `createSteps` reads `not-run` as a missing `pool-set` | Yes. The decider reads `not-run` under its own arm first (`probe-due`) and never as `capability-missing`. |
| Sign-in's state | `accounts/gate.ts#createAccountGate`: `deps.enabled`, then `accountOriginClass(origin)` | Partly. The lane has no request, so row 1 reads what a request cannot change: `armed`, `off` or `insecure-origin`. "Signed in" is the operator's, at the consent's confirm (departure `autostart-signin-without-request`). |
| The authority guard | `OverlordRouteDeps.facts.authority` (`AuthorityState`: `coherent`, `rolled-back`, `unmeasured`) | Yes. |
| The lanes and the baseline | `laneArm.ts#laneArmRowViewOf`, `continuity/quizStore.ts#quizBaselineRead`, `overlordAutoStart.ts#decideLaneArmStartLane` | Yes. Row 7's wait asks PR 1's start-lane decider for each lane that is not live. |
| The body | `overlordDesignation.ts#overlordBodyOf` (`up`, `down`, `asleep`, `gone` with a cause, `unmeasured`), read by Restart through `facts.body` | Yes. C87's restart and rebind read it. |
| The attempt's outcome | `DesignationView.lastAttempt` (`sessionId`, `outcome`, `at`) | Yes. The lane counts a failed start by an attempt it started (its `attemptId` column), never by another door's. |
| `overlord_autostart` | migration 155: `lastBootEpoch`, `heldOpKey`, `lanesSpent`, `lanesSpentFor`, `updatedAt`; reader `overlordConsentStore.ts#autoStartRowRead`, writer `overlordAutoStartStore.ts` | Yes. PR 1 left PR 2's columns to its own migration (D-9296). |
| The renewal lane's port | `continuity/renewalActs.ts#OverlordLanePort`, built by `overlordRoutes.ts#overlordLanePortOf`, called from `watch.ts#sweepGenerations` | Yes. `startPass` joins it, so no new poller (C83). |

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

| # | Choice | Options | Recommended, and why |
|---|---|---|---|
| 1 | Does the shadow arm ask the probe? | (a) Yes, at most once a minute (the column bounds it), and only when every other gate passes. (b) No: the shadow record stops at `probe-due`. | **(a).** `ccd pool-answer` is a read, the one the operator's Start asks today. Without it the shadow can never record "would start", which is the record PR 3 needs before it lets the lane act. |
| 2 | Does the shadow arm consume Try again? | (a) No: it records that it would; the writer is built and tested, and PR 3 wires the call. (b) Yes. | **(a).** Consuming the flag while nothing acts would spend the operator's tap on a lane that took no act. In PR 2 no start fails, so the counts move only when a body dies within 2 hours of going live (fix round 1, review 4891 F3). |
| 3 | What does the shadow arm write? | (a) The verdict word, its cause, its gate and the went-live mark, only on a change, plus one log line on a change. (b) Only a log line. | **(a).** PR 3's readiness cause reads these columns. A row written in shadow lets PR 3 build its reader on real rows. Writing only on a change keeps a quiet row quiet. The log line comes on a change of the stored word, stop or gate (`autoStartRecordLine`, review 4897 A2), so a `ceiling` stored over a `third` logs; a write of the probe's time alone, or of the counts alone, logs nothing. |
| 4 | What form does the digest take? | (a) A canonical string built by the L1 decider and stored as text, compared by equality. (b) A sha256 of that string. | **(a).** It stays pure (no `node:crypto` in L1) and readable in a row dump. It is a few hundred bytes. |
| 5 | What does "went live" mean, as the lane can see it? | (a) The first pass that reads a live binding whose session and generation differ from the recorded ones; the lane records them and the time. (b) A go-live hook in the settle step. | **(a).** One writer: the settle step stays untouched, and the lane observes. The pass runs every 30 s, so the mark is at most 30 s late, which the 2-hour rule absorbs. |
| 6 | Where does `startPass` run? | (a) In `watch.ts#sweepGenerations`, after the attempt facts, on the coordination serialiser. (b) A timer of its own. | **(a).** C83 makes it one new arm of the renewal lane, so no new poller. |

## Global constraints

- Nothing acts: no designation writer, no `setLaneArm`, no body method except `poolAnswer` (open choice 1), and a
  census pins it (Task 10).
- Fixture HOMEs and in-memory or temp `coord.db` only; no live probe of the fleet; no ccd verb runs.
- Nothing touches `ccd/ccrc`, `ccd/ccd` or the session hook.
- Every guard ships with a mutation row measured red, then restored (`../ccrc-coordinator/references/mutation-run.py`).
- Every test and typecheck runs through `ccrc test --`, each file alone, at most two workers.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Files, rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/overlord-autostart.ts` (new) | L0 | C3 | The verdict words, the cause words (`consent-off`, `unconfirmed`, `waiting`, `probe-due`, `recovering`, `backing-off`, `failed`, `unmeasured`, `live`, `pending`), the stop reasons, the constants (5 min, 30 min, 2 h, 24 h, three, six, one minute) |
| `server/src/coord/overlordStartSteps.ts` (new) | L4 | C5 | The moved create steps: `readAccountFacts`, `startFactsOf`, `laneViewOf`, `createBody`, `PENDING_DEADLINE_MS` |
| `server/src/coord/overlordRoutes.ts` | L4 | C5 | Calls the moved steps; `overlordLanePortOf` gains `startPass`; review 4869 A1 |
| `server/src/coord/overlordDesignation.ts` | L1 | C5 | Export `createSteps` |
| `server/src/coord/overlordAutoStart.ts` | L1 | C3 | `autoStartDigestOf`, `autoStartCounts`, `autoStartVerdict`, `autoStartRecordOf` |
| `server/src/coord/overlordAutoStartStore.ts` | L3 | C3 | `recordStartPassInTx`, `consumeTryAgainInTx` (built, not wired: open choice 2) |
| `server/src/coord/overlordConsentStore.ts` | L3 | C5 | `autoStartRowRead` reads the new columns; `clearTryAgainInTx`, called only by the start lane's store; review 4869 A2's header comment |
| `server/src/coord/overlordConsent.ts` | L1 | C5 | `AutoStartRowSeen` gains the columns; review 4869 A2's comment |
| `server/src/coord/schema.ts` | L3 | C5 | The next positional migration (156 here); review 4869 A8's comment |
| `server/src/coord/store.ts` | L3 | C5 | Thin delegations (`autoStartRow`, `recordStartPass`) |
| `server/src/continuity/renewalActs.ts` | L2 | C3 | `OverlordLanePort.startPass` |
| `server/src/watch.ts` | L4 | — | One call of `lane.startPass()` per pass |
| `server/src/server.ts` | L5 wiring | — | The port's new facts (sign-in's state, the baseline, the body read) |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | spec | — | Review 4869 A2: Retire's "always" names the no-row arm |
| Tests (new): `overlord-start-steps.characterization.test.ts`, `overlord-autostart-digest.test.ts`, `overlord-autostart-counts.test.ts`, `overlord-autostart-verdict.test.ts`, `overlord-autostart-store.test.ts`, `overlord-autostart-shadow.test.ts`, `single-definition/overlord-autostart-census.test.ts` | — | — | — |
| Tests (extended): `overlord-consent-route.test.ts` (A1), `overlord-consent-retire.test.ts` (A4), `overlord-consent-store.test.ts` (A9), `coord-db.test.ts` (the version count), `mail-routes.test.ts` (the kebab census, if a new word lands in `coord/`) | — | — | — |

## The migration

One entry at the next free positional slot. `main` `ee9b514c9f` ends at 155. The name-pool run (#4211) plans 156, and
#3952 holds a positional entry too. A positional array has no gap, so this branch writes 156, and the number is 157 or
later once either lands first (the go's "157 by position"). Whoever lands later merges `main` and renumbers by
position, re-measuring with `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.

```sql
ALTER TABLE overlord_autostart ADD COLUMN failedStarts TEXT NOT NULL DEFAULT '[]';   -- times, ms, newest last
ALTER TABLE overlord_autostart ADD COLUMN recoveries TEXT NOT NULL DEFAULT '[]';     -- restart and rebind times, ms
ALTER TABLE overlord_autostart ADD COLUMN backoffCount INTEGER NOT NULL DEFAULT 0;   -- failed starts on this digest
ALTER TABLE overlord_autostart ADD COLUMN nextTryAt INTEGER;
ALTER TABLE overlord_autostart ADD COLUMN digest TEXT;
ALTER TABLE overlord_autostart ADD COLUMN stopped TEXT;              -- null, or third | ceiling | recoveries
ALTER TABLE overlord_autostart ADD COLUMN lastOutcome TEXT;          -- the verdict word of the last pass
ALTER TABLE overlord_autostart ADD COLUMN cause TEXT;                -- the readiness cause it carries (PR 3 reads it)
ALTER TABLE overlord_autostart ADD COLUMN gate TEXT;                 -- the gate's word on a wait, else null
ALTER TABLE overlord_autostart ADD COLUMN probeAskedAt INTEGER;
ALTER TABLE overlord_autostart ADD COLUMN attemptId TEXT;            -- the session id of the attempt the lane started
ALTER TABLE overlord_autostart ADD COLUMN liveSessionId TEXT;        -- the binding last seen live, and when
ALTER TABLE overlord_autostart ADD COLUMN liveGeneration TEXT;
ALTER TABLE overlord_autostart ADD COLUMN wentLiveAt INTEGER;
ALTER TABLE overlord_autostart ADD COLUMN tryAgainConsumedAt INTEGER;
```

Every column has a default or allows null, so a row PR 1 wrote reads as "nothing counted". An older build at 155
ignores the columns (`db.ts` rule 3). A newer reader of a row with a malformed column reads `unreadable`, and the
verdict answers `unmeasured`, never a fresh count (departure `autostart-unreadable-row-holds`).

## The verdict

`autoStartVerdict(f)` reads, in this order, first answer wins (Figure 14's states, Table 3.2a's door order):

1. **The consent.** `off` → `consent-off`; `unconfirmed` → `unconfirmed`; `unmeasured` → `unmeasured`. Nothing more is read.
2. **The row.** `overlord_autostart` unreadable → `unmeasured`.
3. **Sign-in** (row 1). `off` → `waiting`, gate `auth-off`; `insecure-origin` → `waiting`, gate `insecure-origin`.
4. **The journal** (row 3). `rolled-back` → `waiting`, gate `authority-rolled-back`; `unmeasured` → `waiting`, gate `journal-unreadable`.
5. **The designation** (row 4). An unmeasured read → `unmeasured`. A pending attempt → `pending`.
6. **The stop.** A stored `stopped` with no unconsumed Try again → `failed`. A changed digest lifts `third` and never
   `ceiling` or `recoveries`. An unconsumed Try again → `try-again` is recorded on the answer (the counts restart from it).
7. **A bound body** (C87). `up` → `live`; `down` → `live` (the supervisor's restart bound); `unmeasured` → `unmeasured`.
   `asleep`, or `gone` with a cause other than `absent` → `restart`, after the anchor slot's check (`restartVerdict`).
   `gone` with cause `absent` → `rebind`, through `createSteps` with the row's class and set, never forced. Each one
   is first checked against the six-a-day count (the seventh is `failed`, stop `recoveries`) and the back-off (`backing-off`
   until `nextTryAt`). A death within 2 hours of `wentLiveAt` is counted as a failed start by the record, not here.
8. **Nothing bound.** The back-off, then `createSteps` with the consent's class and set on a row never designated
   (no row, or `designatedTerm` 0) and the row's otherwise (PR 1's ruling on review 4831 F1):
   - a refusal on rows 5, 6, 8 or 9 → `waiting` with the refusal word;
   - row 7 (`overlord-lanes-unarmed`) → for each lane that is not live, PR 1's start-lane decider: any `write` →
     `arm` with those lanes; otherwise `waiting`, gate `baseline-missing` (with `blockedBy` naming a live lane when the
     baseline cannot form because a lane is not in shadow, C85) or `overlord-lanes-unarmed` (a lane not ticked, or spent);
   - a missing or stale probe (older than one minute) with every other gate passing → `probe-due`;
   - otherwise → `start` with the create's wrapper, list and spelling.

The record, `autoStartRecordOf(row, verdict, facts)`, reads the digest first: a changed digest starts a fresh count, so
the pass that first sees it resets `backoffCount`, `nextTryAt` and a stored `third` together with the digest it writes,
and keeps a stored `ceiling` or `recoveries`, the two lists and the went-live mark (fix round 1, review 4891 F2). It
then folds the attempt's outcome. When `lastAttempt` names `attemptId` with a failing outcome, it appends a failed start,
raises `backoffCount`, and sets `nextTryAt` to plus 5 min after the first and plus 30 min after the second. The third in
24 hours sets `stopped` to `ceiling`, which is permanent, even when the same failure is also the third on the digest;
otherwise the third on the same digest sets `third`; a stored `ceiling` or `recoveries` is never lowered (review 4891
F1). A go-live outcome is never failing. A `consent-off` outcome counts nowhere (C83). The binding last seen live, read
`asleep` or `gone` less than 2 hours after its went-live mark, is a failed start at that pass's time, counted once
(C86; review 4891 F3, the coordinator's ruling: in PR 2, for the record and its one writer are PR 2's); `down` and an
unmeasured body are not deaths. It clears `backoffCount` once the live body has stood 2 hours, and records the went-live
mark. The shadow arm calls it with no attempt of its own, so in PR 2 the counts move only on an early death, and the
went-live mark and the verdict columns move as before.

## Tasks

Each task is red-first: write the test, run it and see it red, build, run it and see it green, then the mutation row,
then commit. Suites run as `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/<file>` from `server/`.

### Task 1: Characterization of the create's steps (before any move)

**Files:** test `server/test/overlord-start-steps.characterization.test.ts`.

- [ ] Over the real routes with a recording fake body, pin today's inputs and outputs. The designate door's call
  order: `poolAnswer`, `designatePending`, `ensureProject`, `create` with the route fields, `bindPendingGeneration`,
  `writeSet`, `keepAwake`, `deliver`. Pin each failure's answer and drain: the project, the create (`yes`, `no` and
  `unknown`), the bind, the set and keep-awake. Pin a foreign marker's item, `prompted: false`, and the pending
  deadline's value. Pin rebind's forced stop before the pending row and its answer.
- [ ] Green on `main` `ee9b514c9f` against the old code, as written; committed alone.
- [ ] Mutation rows: `writeSet` and `keepAwake` swapped (the order case reds); `PENDING_DEADLINE_MS` short by one state.

### Task 2: The move to `overlordStartSteps.ts`

**Files:** create `server/src/coord/overlordStartSteps.ts`; `overlordRoutes.ts`.

- [ ] Move `readAccountFacts`, `startFactsOf`, `laneViewOf`, `logUnreadLanes`, `createBody` and its `fail`, and
  `PENDING_DEADLINE_MS`, out of the closure into functions that take their dependencies (`StartStepsDeps`, a `Pick`
  of `OverlordRouteDeps`). The doors call them. The commit changes only those imports in Task 1's test, and Task 1
  stays green unchanged. `createBody` answers its failure as `{ ok: false, detail, sessionId }`, and the door turns
  that into its 502 (the reply stays the door's).
- [ ] The existing designate, rebind, restart, start-refusals and fleet-mode suites stay green.
- [ ] Rings: the new file's imports are L0 to L3 and the door's are L4; `rings` and the outward-edges suite stay green.

### Task 3: The lane's words (L0)

**Files:** create `shared/overlord-autostart.ts`; test `overlord-autostart-verdict.test.ts` (a describe of its own).

- [ ] Tests: `AUTOSTART_VERDICTS` is the thirteen words (`consent-off`, `unconfirmed`, `unmeasured`, `waiting`,
  `pending`, `live`, `failed`, `backing-off`, `probe-due`, `arm`, `start`, `restart`, `rebind`; the list is derived from
  its map); `AUTOSTART_STOPS` is `third`, `ceiling`, `recoveries`; the constants are 300 000, 1 800 000, 7 200 000 and
  86 400 000 ms, three, six and 60 000 ms; the module imports only `shared/`.
- [ ] Red, build, green. `single-definition` and the rings guard stay green.

### Task 4: The digest

**Files:** `overlordAutoStart.ts#autoStartDigestOf`; test `overlord-autostart-digest.test.ts`.

- [ ] Tests: the digest covers the build pair, the launch profile digest, the set's membership, the three lanes'
  stored choices and the consent record's `opKey`. Membership is the roster's enabled, home-able Anthropic accounts the
  set admits, sorted, never their servability. Each input changed alone changes it. An account that goes unservable,
  signs out or comes back does not change it (C86, "a flapping account never resets the count"). A reorder of the set's
  pools does not change it, and the roster's order does not change it.
- [ ] Red, build, green. Mutation rows: servability folded into membership (the flapping case reds); the `opKey`
  left out.

### Task 5: The counts, the back-off and the two ceilings

**Files:** `overlordAutoStart.ts#autoStartCounts`; test `overlord-autostart-counts.test.ts`.

- [ ] Tests, each over a row and a clock:
  - one failed start → `backing-off` until plus 5 min; two → plus 30 min; a third on the same digest → stop `third`;
  - three failed starts in 24 hours across three digests → stop `ceiling`; a changed digest lifts `third` and never
    `ceiling`;
  - six restarts and rebinds in 24 hours, counted or not, a restart after a body that lived 2 hours included: the
    seventh is refused, stop `recoveries`; a first start from waiting is not one of the six;
  - the window slides: a failed start 24 hours and one millisecond ago no longer counts;
  - a body live for 2 hours clears `backoffCount`, and never the 24-hour lists;
  - an unconsumed Try again restarts the back-off, the count and both ceilings from its tap, once; a Try again
    already consumed lifts nothing; the lane's own retries never lift a stop.
- [ ] Red, build, green. Mutation rows: `>= 3` turned `> 3` (the third reds); the window `>` turned `>=`; the digest
  allowed to lift `ceiling`; the 2-hour rule clearing the 24-hour list.
- A side effect of the digest reset (review 4891 F2), named here because the plan governs (review 4897 A3): a pass with
  no digest, which is every early verdict, keeps the stored digest, count, wait and `third`, so a failed start folded on
  such a pass counts on the stored digest, where before the reset it restarted the count at one.

### Task 6: `autoStartVerdict`, one red-first case per row of Table 3.2a

**Files:** `overlordDesignation.ts` (export `createSteps`); `overlordAutoStart.ts#autoStartVerdict`; test
`overlord-autostart-verdict.test.ts`.

- [ ] One case per row, each from a base where every gate passes and the verdict is `start`, with one input changed:
  - row 1: sign-in `off` → `waiting` `auth-off`, and `insecure-origin`; row 2: no step-up is an input (a case pins that
    the verdict's facts carry none);
  - row 3: `rolled-back` and `unmeasured`;
  - row 4: bound → never `start`; pending → `pending`;
  - row 5: a ccd word missing, a server word missing, the history op unserved in remote mode → `waiting`
    `capability-missing`; a probe `not-run` with every gate passing → `probe-due`, never `capability-missing`; a probe
    older than one minute → `probe-due`; a probe `refused` with another code → `waiting` `capability-missing`;
  - row 6: `skewed` and `unmeasured` builds → `waiting` `launch-profile-unmet`;
  - row 7: no baseline, all three in shadow → `waiting` `baseline-missing`; no baseline, one lane live → `waiting`
    `baseline-missing` with `blockedBy` naming it; a baseline, the lanes ticked and unspent → `arm` naming them; a
    lane not ticked, or spent → `waiting` `overlord-lanes-unarmed`;
  - row 8: an unspellable set → `waiting` `bad-request`; an empty set → row 9's word;
  - row 9: one counted account → `waiting` `overlord-single-account`; an unmeasured count → the same word;
  - row 10: a sandbox failure, seen as a failed start, → `backing-off` (Task 5's rule through the record).
- [ ] The consent's four reads, the row unreadable, and the class and set rule: a row never designated takes the
  consent's, a designated row its own.
- [ ] C87: `asleep`, `gone` stopped and `gone` dead → `restart`; `gone` absent → `rebind` (never forced); `up` and
  `down` → `live`; `unmeasured` → `unmeasured`, never an act; the anchor slot in shadow on a restart → `waiting`
  `overlord-lanes-unarmed`; the seventh restart → `failed` `recoveries`.
- [ ] Red, build, green. Mutation rows: the probe arm removed (`probe-due` cases read `capability-missing`); the
  consent read moved after sign-in; `unmeasured` body folded into `restart`; the row's class used on a row never
  designated.

### Task 7: The migration and the row's reader

**Files:** `schema.ts`; `overlordConsent.ts#AutoStartRowSeen`; `overlordConsentStore.ts#autoStartRowRead`; tests
`coord-db.test.ts`, `overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts`.

- [ ] Tests: the version count rises by one. A database at 155 with a PR 1 row migrates and reads "nothing counted".
  A database at 154, the `face_names` one (#4161), migrates through 155 to the new head and has both consent tables and the
  new columns (review 4869 A9). Each malformed column reads `unreadable`, naming it.
- [ ] Red, build, green. Mutation row: one column's malformed arm removed.
- [ ] Review 4869 A8: migration 154's comment no longer predicts 155's number.

### Task 8: The record and its one writer

**Files:** `overlordAutoStart.ts#autoStartRecordOf`; `overlordAutoStartStore.ts#recordStartPassInTx`,
`#consumeTryAgainInTx`; `overlordConsentStore.ts#clearTryAgainInTx`; `store.ts`; test
`overlord-autostart-store.test.ts`.

- [ ] Tests: the record folds a failing outcome of the lane's own attempt once and ignores another door's. A go-live
  sets the went-live mark. A pass with no change writes nothing (`updatedAt` unchanged). The writer runs in one
  transaction, re-reads the row and the consent, and refuses to record over a consent that changed since the pass
  read it. `consumeTryAgainInTx` sets `tryAgainConsumedAt` and clears the flag through `clearTryAgainInTx` in the same
  transaction. `clearTryAgainInTx` writes only `tryAgainAt`.
- [ ] Red, build, green. Mutation rows: the attempt-id check removed (another door's failure counts); the
  no-change skip removed (`updatedAt` moves).

### Task 9: The shadow arm

**Files:** `renewalActs.ts` (`startPass` on the port); `overlordRoutes.ts#overlordLanePortOf`; `watch.ts`;
`server.ts`; test `overlord-autostart-shadow.test.ts`.

- [ ] Tests, over the real store, with a fake body whose every method but `poolAnswer` throws:
  - with every gate passing and a fresh probe, the pass records `start` and calls no other body method, no
    designation writer and no lane arm;
  - the probe is asked at most once a minute across passes and across a store reopened (a restart), and only when every
    other gate passes;
  - a waiting gate records its word, and an unchanged second pass writes nothing;
  - the pass runs on the coordination serialiser: a door holding the serialiser delays it;
  - a pass that throws logs one line and does not stop the generations sweep;
  - an unconsumed Try again stays unconsumed (open choice 2).
- [ ] Red, build, green. Mutation rows: the serialiser bypassed; the probe bound removed.

### Task 10: The censuses

**Files:** `server/test/single-definition/overlord-autostart-census.test.ts`; `mail-routes.test.ts` if needed.

- [ ] `overlord_autostart` has one writer module (an SQL census over `server/src`), and the Try again flag's clear is
  called only from `overlordAutoStartStore.ts`.
- [ ] Nothing acts: `startPass`'s module and the decider call no `designatePending`, `rebindPending`, `setLaneArm`,
  `armLaneUnderConsent`, `ensure`, `create`, `stop` or `keepAwake`; `consent()` on the identity port is still called
  from no file (PR 3 adds its own, by name).
- [ ] `createSteps` has one caller outside its file, `overlordAutoStart.ts`.
- [ ] Each census has a CONTROL that plants a violation and sees it. Mutation row per census: the planted call.

### Task 11: Review 4869's carries in this PR's files

**Files:** `overlordRoutes.ts`, `overlordConsentStore.ts`, `overlordConsent.ts`, the spec;
tests `overlord-consent-route.test.ts`, `overlord-consent-retire.test.ts`.

- [ ] A1: the consent door's no-row `off` answers `{ ok: true, changed: false, state: 'unconfirmed', recorded: false }`,
  not `state: 'off'`. A route case pins it, using the row-only override already used in the retire test.
- [ ] A2: the spec's Retire sentences (about lines 483, 835 to 837 and 1044) name the no-row arm. The header comments
  of `overlordConsentStore.ts`, `overlordConsent.ts` and the retire test say the same.
- [ ] A4: the retire route case runs on the fresh box too: nothing bound and no row, row-only, `{ ok: true, changed:
  false }`, no consent field and no row.
- [ ] Red where a test is new (A1, A4), green.

## Claims and contested paths

Taken at go, all-or-nothing, after re-reading the claims list. Held by others when this plan was written:

| Path | Holder (run) | What goes there |
|---|---|---|
| `server/src/coord/schema.ts`, `server/src/index.ts` | #3952's run (4498) | the migration; `index.ts` is not needed |
| `server/test/coord-db.test.ts` | the same | the version count |
| `server/src/watch.ts`, `server/src/server.ts`, `shared/refusal.ts`, `server/test/face-names-store.test.ts` | the name-pool run (4865, #4211) | `watch.ts`: one call; `server.ts`: the port's facts. `refusal.ts` is not needed, because the verdict's words are no wire refusals. The A8 test title is left to that run |

For each path still held at go, a peer packet goes to the holder before the edit: the unified diff against the
holder's named base. The tasks that touch no held path go first: Tasks 1 to 6, 8, 10 and 11.

## Suites

Each file alone, at most two workers: every suite above. Also the existing designate, rebind, restart, fleet-mode,
start-refusals and designation-verdicts suites, `overlord-consent-*`, `overlord-autostart-boot*`, `lane-arm-start-lane`,
`generations-*` (the sweep's call), the `single-definition` directory, `rings` and the outward-edges suite, and the
server type check (`ccrc test -- npx tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`). The shell
lint ratchet is never run.

## Not in this wave

- **PR 3:** starting, restarting, rebinding and arming under the consent actor; go-live's consent re-check; the
  wired Try again consumption, re-read through `consentRead` when it is wired (review 4891 L3-F3's residual); the
  `recoveries` stop stored on the seventh restart or rebind, when PR 3 first appends a recovery (review 4891 L1-F2's
  residual); the one item on `failed`; the readiness lane's cause on every word and C23's push held
  while recovering; the keep-awake SAFETY bullet; the feed row for a lane armed under the consent (review 4831 A2).
- **PR 3, from review 4897 (the coordinator's ruling on F3):** C86's lift of a stored `ceiling` (and `recoveries`) by
  Retire and by the switch off, in those doors' own transaction, through the record's one writer. It is acting, so it
  is not PR 2's: in PR 2 only Try again lifts a stored `ceiling`. And A1: the pass that counts an early death records
  `restart` with no back-off on that pass (the verdict is decided before the record counts the death), so PR 3 reads the
  stored `nextTryAt` before it acts on a `restart`.
- **PR 3, from review 4869:** A5 (the never-designated case asserts each mixed pair), A6 (the consent-actor
  designate writes the admitted source's set in its own order), A7 (C45 and C46 worded by `designatedTerm`, with a case
  on a row Confirm inserted). Each lands with the consent-actor designate it tests.
- **PR 4:** the consent row and the one-time confirm; review 4869 R1 (the confirm shows the class and set that will
  start) and its carry (a confirm after a Retire shows the row's values); A3's carry (a box whose Retire landed
  row-only reads `never`, so the first visit's prompt asks again).
- **Left to its run:** review 4869 A8's test title in `face-names-store.test.ts` (the name-pool run holds the file).
- **PR 1's note:** no note under `docs/superpowers/programs/overlord/` names #4136. This PR's note says so.

## Deviations found

### Departures

The coordinator issued D-9309 to D-9313 at the go (call 3257), one per slug.

- **D-9309** (autostart-signin-without-request): row 1 under the lane reads sign-in's state without a request
  (`armed`, `off`, `insecure-origin`). "Signed in" needs a person, and the person was signed in at the consent's
  confirm.
- **D-9310** (autostart-unreadable-row-holds): an `overlord_autostart` row with a malformed count column reads
  `unreadable`, and the verdict answers `unmeasured` (no act), never a fresh count. A fresh count would let a lane
  that keeps failing loop.
- **D-9311** (autostart-shadow-probe): the shadow arm asks the pool-answer probe (open choice 1), a read, in a PR
  that acts on nothing.
- **D-9312** (autostart-went-live-observed): the went-live mark is the lane's own observation of a new live binding
  (open choice 5), not a write by the settle step, so `overlord_autostart` keeps its one writer.
- **D-9313** (autostart-try-again-unwired): Try again's consumption is built and tested here and called from PR 3
  (open choice 2).
