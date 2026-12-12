# Coordinator unattended work: the plan

Spec: [`docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md`](../specs/2026-12-12-coordinator-unattended-work-design.md).
Its "Waiting on you" box holds Q1 to Q3. Each wave below says which answer it needs and what it does until then.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. File text goes through the Edit and Write tools only.

**Goal:** a coordinator never ends a turn while an authorised, ready, unowned step of its programme waits unexplained
(layer 1: skill references and resume surfaces). The stall pass records, then nudges, then reports every such step it
measures (layer 2: the unattended-step lane behind the `stall-unattended` Shadow lanes row).

**Architecture:** L0 vocabulary (`shared/unattended.ts`, a row in `shared/lane-arm.ts`), one L1 decider
(`server/src/coord/unattended.ts`), one L4 lane (`server/src/coord/unattendedLane.ts`) called from
`server/src/watch.ts#stallPass`, and one new table with one writer. The work map's facts come through `workOf`, moved
out of `server/src/coord/planRoutes.ts`, never copied. No `StallArm` is added (spec D6).

## Global constraints for every task

- The repository is public: no private names, hosts, lane names, session ids or home paths in code, fixtures, docs,
  commits or PRs. Fixtures use neutral names (`project-a`, `lane-a`, `prog-a`).
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file).
- Every test and typecheck runs through `ccrc test -- <command>` from its package, in fixture HOMEs only, with
  `--maxWorkers=2`. Never bare `npx vitest`.
- Red first: every new test is run and seen to fail before the code it pins is written. A new guard ships with a
  mutation, run with `ccd/coordinator-skill/references/mutation-run.py`, that goes red when the guard is removed or
  weakened. Each wave's PR body lists its mutants and their results.
- No existing stall-watch rung changes, and no existing pinned coordinator-skill text changes (D-8807).
- `server/src/coord/stall.ts` gains no lines (growth cap D-8635), and `STALL_ARM_MAP` gains no arm.
- One push per wave (or fix round), with code, tests and notes together. Each PR opens as a draft.
- Every wave states the waves left as a range in its PR body (coordinator clause 24).

## Waves

| Wave | One PR | Needs | Builds |
|---|---|---|---|
| U0 | move `workOf` out of the plan route | nothing | a work-map facts reader the lane can call |
| U1 | the shadow lane, red-first fixture first | U0 | layer 2 in shadow: episode rows and feed lines, no mail |
| U2 | layer 1's references | Q3 (the recommended answer assumed; a clause instead re-scopes this wave) | the turn-close check as additive skill text |
| U3 | layer 1's resume surfaces | U2 | the check on the renewal first prompt, the compact text and the revive kickoff |
| U4 | step-scoped blocks | Q2 answered "a block names a ticket" | the call record's optional ticket, read by the decider |
| U5 | live delivery and the per-lane floor | U1, U2, and Q2 answered (U4 merged, or "carry only" ruled) | r1 and r2 mail, r3 push, behind the row's Live and its floor |
| U6 | rollout and shadow observation | U5 merged | the four facts, the switch item |

*U2 and U4 can run beside U1. U4 is dropped if Q2 is answered "carry only". Q1 changes no wave: the `active-epic`
source is recorded in shadow in U1 either way, and only U5's delivery reads the ruling. Waves left after this design:
6 to 7.*

## Wave U0: the work map's facts, out of the route

**Builds:** a reader that gathers `WorkMapInput` for one programme, used by the plan route and, from U1, by the lane.
**Depends on:** nothing.

### Task U0-1: characterization tests on today's `work`

**Files:** Test create `server/test/work-map-facts-characterization.test.ts`.

- [ ] **Step 1:** Pin the plan read's `work` answer as it is today for: a phased plan with done, working, not-started
  and failed-run tickets; a carried ticket; an empty phase; a ticket held by a run whose read fails; an evidence run
  that cannot be read; a `{ pr }` evidence read through a landing line.
- [ ] **Step 2:** Run green on `main` against the route as it is (a characterization test is green first).
- [ ] **Step 3:** Commit `test(plan): pin the work map's gathered facts before the move`.

### Task U0-2: the move

**Files:** Create `server/src/coord/workMapFacts.ts` (L3 read over the plan store and `CoordStore`, context C5);
Modify `server/src/coord/planRoutes.ts` (calls it).

**Interfaces:**

```ts
export type WorkMapFacts = { ok: true; input: WorkMapInput } | { ok: false; unreadable: WorkUnreadable };
export function workMapFactsOf(plan: PlanStorePort, coord: CoordStore, slug: string, now: number,
  verdicts: WorkMapInput['verdicts'], warn: (line: string) => void): WorkMapFacts;
```

- [ ] **Step 1:** Move the body of `workOf` into `workMapFactsOf`, keeping every read and every refusal word. The
  route keeps its answer shape.
- [ ] **Step 2:** The characterization test changes only its import, and stays green.
- [ ] **Step 3:** Commit `refactor(plan): the work map's facts reader leaves the route`.

**Mutations:** none (a move adds no guard); the characterization test is the proof.

## Wave U1: the unattended-step lane, in shadow

**Builds:** spec §3, §4, §6.1, §6.4, §6.5, §6.7 and the Shadow column of §6.2. No mail, no push.
**Depends on:** U0.

### Task U1-1: the release gate, red first

**Files:** Test create `server/test/stall-unattended-gate.test.ts`.

The operator's gate (spec §8, Table 11), on the real path: a fixture `coord.db` opened by the real `CoordStore`, a plan
put through the real plan store, runs opened and moved through the store, mail and notes written through their real
writers (the system-mail writer for the renewal handover ask, the continuity notes writer for the handover note and the
thread note, the mail ack's store call for the acks), then the lane and the decider as the stall pass calls them, with a
fake clock and fake session readings.

- [ ] **Step 1:** Write case F exactly as Table 11 states it. Assert: one episode row for B opened at the first pass,
  whose `startedAt` never moves through the housekeeping; r1 done at +30 in shadow; one "would nudge" feed line; no
  mail.
- [ ] **Step 2:** Write the controls C1 to C6, each a case of its own. C5 and C6 assert the episode still opens; C6
  also asserts r3 holds.
- [ ] **Step 3:** Write C7 to C13 (moving sibling, coordinator busy, blocking suspension and its grace, progress and
  "moved anyway", same-session rebind, empty phase, unobserved gap).
- [ ] **Step 4:** Run: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/stall-unattended-gate.test.ts`.
  Every case that expects an episode fails on `main` (no lane exists). Record the failing output in the PR body.
- [ ] **Step 5:** Commit `test(stall): the unattended-step gate, red first (D-9588)`.

### Task U1-2: vocabulary

**Files:** Create `shared/unattended.ts` (L0: source words `phase` and `active-epic`, end words, rung numbers 1 to 3,
the mail prefix `unattended:`); Modify `shared/lane-arm.ts` (`STALL_UNATTENDED_LANE = 'stall-unattended'` appended to
`LANE_ARM_LANES`, its `LANE_ARM_SHADOW_LOGS` entry `null`, legend, shadow note and live note).

- [ ] **Step 1:** Run the single-definition, kebab-token, census and lane-arm suites that read these files; fix each one
  a new key reds by adding the row it asks for, never by loosening a census.
- [ ] **Step 2:** Commit `feat(stall): the unattended-step vocabulary and its Shadow lanes row (D-9590)`.

### Task U1-3: the decider

**Files:** Create `server/src/coord/unattended.ts` (L1, C5). Test create `server/test/stall-unattended-decide.test.ts`.

**Interfaces:**

```ts
export type ProgrammeHold = 'paused' | 'lifecycle' | 'plan-ended' | 'moving';
export type Suspension = 'busy' | 'dialog' | 'queued-mail' | 'cap-full' | 'limit' | 'renewing' | 'block';
export type Readiness =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; ready: readonly ReadyStep[]; skipped: { empty: number; unsequenced: number } };
export function readinessOf(f: UnattendedFacts): Readiness;
export function episodeSteps(open: readonly EpisodeRow[], r: Readiness, coordinator: string): readonly EpisodeStep[];
export function unattendedRung(e: EpisodeRow, s: RungFacts, now: number): UnattendedVerdict;
```

- [ ] **Step 1:** Failing tests, one per row: every branch of spec Figure 1; Table 2's moving rule (production within
  30 minutes, a standing `wait:` after it, mail to the worker not counting); every row of Table 3; Table 4's two kinds
  of suspension (deferring acts at once when cleared, blocking waits 10 minutes); every row of Table 5; Table 8's
  thresholds at their boundaries (29:59 none, 30:00 r1); the 30-minute clearance from any `stall:` mail; one rung per
  coordinator per pass; §3.8's operator-owed hold on r3; unmeasured never opening or ending.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement. `unattendedRung` calls `stallSessionHolds` and `turnSays('keystroke', …)` as
  `coordBall.ts` does, and wraps its answer in `stallMailDisabledHold`. The moving rule calls
  `producedClock.ts#producedStart`; it never reads a run's state word as moving except `merging` and `closing`.
- [ ] **Step 4:** Run green.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step decider (D-9588)`.

### Task U1-4: the episode table

**Files:** Modify `server/src/coord/schema.ts`: the next migration entry holds `coord_unattended_episodes` (spec Table
9, unique on `(program, ticketId, startedAt)`) and the seed row `('stall-unattended', 'shadow')` of
`lane_arm_settings`, as the produced clock's entry did. Create the store methods beside the call record's store, one
writer: `openUnattended`, `endUnattended`, `markUnattendedRung` (a compare-and-set), `openUnattendedOf(program)`,
`unattendedShadowRungs()` (the floor's count: r1 rungs, programmes, days). The `coord-db` schema-version pins move with
it.

- [ ] **Step 1:** Failing tests: open is idempotent on the key; end only ends an open row; the rung mark is once-only
  (a second mark returns `changed: false`); a row survives a store reopen with its `startedAt`; the floor count counts
  r1 rungs, distinct programmes and distinct days.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green, including the migration census.
- [ ] **Step 5:** Commit `feat(coord): the unattended episode record, one writer (D-9589)`.

### Task U1-5: the lane and the wiring

**Files:** Create `server/src/coord/unattendedLane.ts` (L4, C5); Modify `server/src/watch.ts` (one call in
`stallPass`, after the `stall-watch-disabled` return and before the `stallCandidates` read).

- [ ] **Step 1:** The lane reads, per programme whose lifecycle reads `active` and that has a bound coordinator
  (`programmeRowOf`): the work map's facts (`workMapFactsOf`), the produced clock of each run, the call record's live
  blocks (by `program`, and by `madeBy` for a block naming no programme), the pause and kill switches, the caps, the
  generation machine's renewal reading, what the operator owes (§3.8), the coordinator's session facts and the row's
  reading (`laneArmRowViewOf`). Any read that fails answers `unmeasured` for that programme, warned once per pass.
- [ ] **Step 2:** It applies `episodeSteps` through the store, then `unattendedRung`. A shadow rung marks `rNAt` in a
  transaction, then writes one record-only feed line (`notify(…, 'record-only', { dedupeKey:
  'unattended:<program>:<ticketId>:<startedAt>:r<n>', lane: 'stall unattended' })`, guarded by `hasNotice`), as
  `producedLane.ts` does. An episode ended by progress within 30 minutes of a shadow r1 writes the "moved anyway" line.
- [ ] **Step 3:** After an unobserved gap (`STALL_CLOCK_GAP_MS`), the lane judges one full pass before any rung.
- [ ] **Step 4:** The gate test of U1-1 goes green, every case.
- [ ] **Step 5:** Commit `feat(stall): the unattended lane records in shadow (D-9589, D-9590)`.

### Task U1-6: mutations

- [ ] Run the mutation runner over `unattended.ts`, `unattendedLane.ts`, the store methods and the vocabulary rows.
  Required kills: each programme-wide hold removed; a run read as moving by its state word; mail to a worker counted as
  production; a `wait:`, an item or a run-scoped block read as programme-wide; a programme block made to end the
  episode; each "never counts" event made to end or restart an episode (handover note, ack, renewal ask, thread note,
  timer, same-session rebind, another run's event); the carried-out check dropped; the empty-phase skip dropped; a
  deferring suspension given the grace; the grace dropped from a blocking one; the rung mark's compare-and-set dropped;
  the 30-minute threshold moved; the stall-mail clearance dropped; unmeasured folded to "not ready"; the row read as
  Live under doubt; the lane placed after the candidates read. List every mutant and its result in the PR body; a
  survivor gets a test or a recorded equivalence argument.

## Wave U2: layer 1's references

**Builds:** spec §5.1, §5.2 and Table 7's reference rows. Text only, plus pins.
**Depends on:** Q3. With the recommended answer this wave edits no pinned text. If the operator chooses a clause
instead, this wave becomes the clause packet and its budget ruling, and Table 7's reference rows shrink to the
procedure.

### Task U2-1: pins first

**Files:** Test create `server/test/coordinator-turn-close.test.ts`.

- [ ] **Step 1:** Failing pins: `references/turn-close.md` exists and carries the check's five steps, the six outcomes
  of spec Table 6 with their evidence, the urgent-checkpoint sentence, and how to answer an `unattended:` mail; the
  appended sections of `decision-procedure.md`, `wave-steps.md` and `resume.md` point at it; the installer ships the new
  file.
- [ ] **Step 2:** red. **Step 3:** write the text (spec §5, in the skill's voice). **Step 4:** green, with
  `coordinator-skill.test.ts`, `coordinator-skill-autonomy.test.ts` and `skill-size-ratchet.test.ts` green, no pinned
  line changed, and SKILL.md's size unchanged.
- [ ] **Step 5:** Commit `docs(coordinator): the turn-close check, as references`.

**Mutations:** each new pin, by deleting the sentence it pins and seeing it red.

## Wave U3: layer 1 on every resume path

**Builds:** Table 7's three code rows.
**Depends on:** U2.

### Task U3-1: the renewal first prompt, the compact text and the revive kickoff

**Files:** Modify `shared/injected-prompts.mjs` (a new `exact` row `coordinator-renewal-first-prompt`; the shared
`renewal-first-prompt` row unchanged), `server/src/continuity/renewalFeed.ts#FIRST_PROMPT_OF_ROLE` (the coordinator
entry points at the new row), `shared/fleetRoles.ts` (the coordinator's `compactText`, written as a thing to keep,
inside its 600-character cap), `ccd/lib/launch-profiles.json` (its projection), and `programResumeKickoff` in
`shared/api.ts` with `references/resume.md` §4's quoted text in the same commit.

- [ ] **Step 1:** Failing tests: the coordinator's first prompt, compact text and revive kickoff each carry the check;
  the other roles' texts do not change; the compact text stays at most 600 characters with no quote character.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green, with `single-definition/injected-prompts.test.ts`,
  `injected-prompts-characterization.test.ts`, `launch-profiles-file.test.ts` and resume.md's §4 pin moved in the same
  commit.
- [ ] **Step 5:** Commit `feat(continuity): a resumed coordinator owes the turn-close check`.

**Mutations:** each sentence removed from each surface reds its pin; the coordinator row pointed back at the shared row
reds; the sentence added to a worker's prompt reds the worker pin.

## Wave U4: a block that names a ticket (only if Q2 is answered so)

**Builds:** spec §3.3's second bullet and Table 5's "a live block names the ticket".
**Depends on:** Q2.

### Task U4-1: the call record's optional ticket

**Files:** Modify `server/src/coord/schema.ts` (a nullable `ticketKey` on `coordinator_calls`), `coordCalls.ts` (the
call body's optional `ticket`, checked against the programme's plan at the door), `coordCallsStore.ts` (live blocks
carry it), `unattended.ts` (a live block naming the ticket makes it not ready and ends an open episode with
`progress:deferred`), the client's `calls record` help text and `references/turn-close.md`.

- [ ] **Step 1:** Failing tests: a block naming a ticket of another programme is refused; one naming a ticket defers
  only that ticket; it lapses like any block and the ticket reads ready again with a new episode.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green. **Step 5:** Commit.

**Mutations:** the programme check at the door; the defer applied to every ticket; the lapse ignored.

## Wave U5: live delivery and the per-lane floor

**Builds:** spec §6.2's Live column, §6.3 and §6.6.
**Depends on:** U1 and U2 merged (the mail points at `references/turn-close.md`), and Q2 answered.

### Task U5-1: the per-lane floor

**Files:** Modify `shared/lane-arm.ts` (`LANE_ARM_RECORD_MIN` gains the row; the floor's shape grows to "count,
programmes, days" where a row needs it), `server/src/coord/laneArm.ts#laneArmRowRefusal` (reads one table from lane to
count reader), and the five call sites that pass `coord.flowShadowSends()` today (the lane-arm route, the switch-item
act, the Overlord start pass, the store and the quiz routes), which pass the table instead.

- [ ] **Step 1:** Failing tests: `stall-unattended` is refused `shadow-record-short` below 20 r1 rungs, below 3
  programmes or below 3 days, whatever the Flows count; `flows-engine` keeps its own count and floor; every call site
  goes through the one table (a census over the five files).
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green. **Step 5:** Commit.

**Mutations:** the Flows count passed to the new row; one call site left on the old argument; each of the three floor
parts.

### Task U5-2: r1 and r2 mail, r3 push

**Files:** Modify `server/src/coord/unattended.ts`, `server/src/coord/unattendedLane.ts`, `server/src/watch.ts`
(`pushNewMail`'s record-only predicates gain the `unattended:` prefix), `server/test/stall-vocabulary.test.ts` (the
prefix joins its no-prefix-starts-another rule). Test modify `server/test/stall-unattended-gate.test.ts` (case C14).

- [ ] **Step 1:** Failing tests: with the row Live, r1 and r2 queue exactly one system mail each per coordinator per
  pass, subject `unattended:<program>:<ticketId>:<startedAt>:r<n>`, from `operator`, written by
  `queueRunlessNoticeTx` inside the lane's transaction with the `rNAt` mark, the ticket title inside the untrusted
  block; the mail is never pushed; a second pass sends nothing; `mail-disabled` holds both; r3 pushes only when the row
  is Live, escalation is effective and the operator owes nothing; the `active-epic` source never mails unless Q1 was
  ruled to let it.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green. **Step 5:** Commit.

**Mutations:** the row's Live reading; the record-only push predicate; the escalate and operator-owed gates on r3; the
once-only subject; the source gate; the mark and the mail split across two transactions.

## Wave U6: rollout and the shadow observation

**Builds:** the release gate's four facts.
**Depends on:** U5 merged.

- [ ] **Merged:** each wave's PR read MERGED, with its merge commit.
- [ ] **Released:** the release tag that contains U5's merge commit (`gh release list`, then the tag's commit).
- [ ] **Rolled out:** each box's measured version (`ccrc version` on each, or `GET /api/updates`).
- [ ] **Shadow observation:** from `coord_unattended_episodes` over at least seven days: episodes opened and closed,
  r1 rungs against the floor (count, programmes, days), "moved anyway" lines and their share, the context at r1,
  unmeasured counts and suspended time, by source.
- [ ] Report the four as four lines in the coordinator's ledger PR, never as one. When the record holds the floor,
  raise the switch item for the `stall-unattended` row with the shadow numbers, so the Overlord or the operator turns it
  Live.

## Deviations found

- **D-9588 (2026-12-12)** — the unattended-step lane treats no operator item and no `wait:` mail as a programme-wide
  hold for its coordinator rungs, where the coordinator-autonomy spec's §8.3 makes a blocking operator item and a
  `wait:` the coordinator sent hold the coordinator-idle detector (`coord-ball`). **Why:** coordinator clause 21 says a
  parked thread never parks the programme, and the operator's request for this work says a scoped wait or item is
  never read as a programme-wide hold. **Meanwhile:** `coord-ball` keeps its §8.3 holds unchanged; the new lane reads
  holds by scope (spec §3.7), and its operator rung holds while the operator owes the programme anything (spec §3.8).
- **D-9589 (2026-12-12)** — the new lane records shadow in a table of its own, `coord_unattended_episodes`, plus
  record-only feed lines, where the stall-watch design records shadow as `run_events` observation rows and A6's
  run-less coord-ball rung records it as a once-per-key log line (A6 notes R10). **Why:** the lane is run-less, a log
  line is not countable for a Live decision, and an episode needs a stored start and a closed state, which feed rows do
  not hold. **Meanwhile:** every existing arm keeps its own record.
- **D-9590 (2026-12-12)** — the new lane is armed by a Shadow lanes row of its own, `stall-unattended`, not by the
  stall watch's level ladder or `stall-watch-w2-live`, which arm `coord-ball`'s mail rungs (coordinator-autonomy spec
  §8.3), and it is not a `StallArm`. **Why:** it must stay shadow even where the existing rungs are already live, the
  Shadow lanes card is the existing owner of one switch per shadow lane (`stall-produced` is the precedent), and an arm
  would ripple through `stall.ts` past its growth cap. **Meanwhile:** the ladder and the markers keep their meaning for
  every other arm; r3's operator push still needs effective escalation.
