# Coordinator unattended work: the plan

Spec: [`docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md`](../specs/2026-12-12-coordinator-unattended-work-design.md).
Its "Waiting on you" box holds Q1 to Q3. Each wave below says which answer it needs and what it does until then.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. File text goes through the Edit and Write tools only.

**Goal:** a coordinator never ends a turn while an authorised, ready, unowned step of its programme waits unexplained.
- **Layer 1** is skill references and resume surfaces.
- **Layer 2** is the unattended-step lane behind the `stall-unattended` Shadow lanes row. The stall pass records, then
  nudges, then reports every such step it measures.

**Architecture:**
- **L0 vocabulary:** `shared/unattended.ts`, and a row with its floor in `shared/lane-arm.ts`.
- **L1 decider:** `server/src/coord/unattended.ts`.
- **L4 lane:** `server/src/coord/unattendedLane.ts`, called from `server/src/watch.ts#stallPass` after the judges.
- **Seam:** the lane reads the judges' own inputs through `UnattendedJudged` (spec §6.1).
- **Store:** two new tables, each with one writer.
- **Work map:** its view and facts come through one reader moved out of `server/src/coord/planRoutes.ts`, never copied.

No `StallArm` is added (spec D6).

## Global constraints for every task

- **Public repository.** No private names, hosts, lane names, session ids or home paths in code, fixtures, docs,
  commits or PRs. Fixtures use neutral names (`project-a`, `lane-a`, `prog-a`).
- **File tools only.** File text goes through the Edit and Write tools: no `sed -i`, no script rewriting a tracked
  file.
- **Tests through `ccrc test`.** Every test and typecheck runs through `ccrc test -- <command>` from its package, in
  fixture HOMEs only, with `--maxWorkers=2`. Never bare `npx vitest`.
- **Red first.** Every new test is run and seen to fail before the code it pins is written. A new guard ships with a
  mutation that goes red when the guard is removed or weakened, run with
  `ccd/coordinator-skill/references/mutation-run.py`. Each wave's PR body lists its mutants and their results.
- **Nothing pinned changes.** No existing stall-watch rung changes, and no existing pinned coordinator-skill text
  changes. D-8807 deferred four clause rewrites, and this design adds none.
- **Exact list pins.** A new row in an exact list pin, or a count that moves with the row it lists, is not "raised":
  the `stall-produced` precedent. Each task names the pins that move with its row and any that are re-keyed. No ratchet
  is raised.
- **Source pins are keyed on a symbol.** Every pin of what a function reads goes through
  `server/test/scan/symbols.ts#sourceOfSymbol`, never a line number or a whole-file text match.
- **Capped and watched files.**
  - `shared/api.ts` has an absolute cap (`growth-caps/shared-api-ts.json`).
  - `server/src/watch.ts`, `server/src/coord/store.ts`, `server/src/coord/schema.ts` and `server/src/coord/routes.ts`
    are listed in `growthCheck.ts#GROWTH_FILES`: at most 40 net code lines each per PR.
  - `server/src/coord/stall.ts` stands 10 code lines under its cap (1,503 of 1,513, D-8635, measured 2026-12-12).
  - Each task that edits one of these says whether the edit replaces lines or fits measured headroom. The build
    re-measures with `growth-caps.test.ts` and `growth-check.test.ts` before its push.
- **One push per wave** (or fix round), with code, tests and notes together. Each PR opens as a draft.
- **Waves left.** Every wave states the waves left as a range in its PR body (coordinator clause 24).

## Waves

| Wave | One PR | Needs | Builds |
|---|---|---|---|
| U0 | move the plan view and the work map's facts out of the route | nothing | one reader the route and the lane share |
| U1 | the shadow lane, red-first gate first | U0 | layer 2 in shadow: tables, row and floor, readers, decider, lane; no mail |
| U2 | layer 1's references | Q3 (the recommended answer assumed; a clause instead re-scopes this wave) | the turn-close check as additive skill text |
| U3 | layer 1's resume surfaces | U2 | the check on the renewal first prompt, the compact text and the revive kickoff |
| U4 | step-scoped blocks | Q2 answered "a block names a ticket", and U1 and U2 merged | the call record's optional ticket, read by the decider and the reference |
| U5 | live delivery | U1 and U2 merged, and Q2 answered (U4 merged, or "carry only" ruled) | r1 and r2 digest mail, r3 push, behind the row's Live |
| U6 | rollout and shadow observation | U5 merged | the four facts and the switch item |

*U2 can run beside U1. U4 edits `unattended.ts` (U1) and `references/turn-close.md` (U2), so it waits for both, and it
is dropped if Q2 is answered "carry only". Q1 changes no wave: U1 records the `active-epic` source in shadow either
way, and only U5's delivery reads the ruling. Waves left after this design: 6 to 7.*

## Wave U0: the plan view and the work map's facts, out of the route

**Builds:** one reader that builds the `PlanView` and gathers `WorkMapInput` for one programme, used by the plan route
and, from U1, by the lane.
**Depends on:** nothing.

### Task U0-1: characterization tests on today's `plan` and `work`

**Files:** Test create `server/test/work-map-facts-characterization.test.ts`.

- [ ] **Step 1:** Through the plan read route, pin today's `plan` view and `work` answer for each of these:
  - a phased plan with done, working, not-started and failed-run tickets;
  - a carried ticket;
  - an empty phase, and a phase whose every ticket was carried out;
  - a ticket held by a run whose read fails;
  - an evidence run that cannot be read;
  - a `{ pr }` evidence read through a landing line.
- [ ] **Step 2:** Run green on `main` against the route as it is. A characterization test is green first.
- [ ] **Step 3:** Commit `test(plan): pin the plan view and the work map's gathered facts before the move`.

**Pins that move:** none; the file is new.

### Task U0-2: the move

**Files:**
- Create `server/src/coord/workMapFacts.ts` (L3 read over the plan store and `CoordStore`, context C5).
- Modify `server/src/coord/planRoutes.ts`: it calls the new reader, and `viewOf` and `workOf` leave it together.

**Interfaces:**

```ts
export function planViewOf(plan: PlanStorePort, coord: CoordStore, slug: string): PlanView;
export type WorkMapFacts = { ok: true; input: WorkMapInput } | { ok: false; unreadable: WorkUnreadable };
export function workMapFactsOf(plan: PlanStorePort, coord: CoordStore, slug: string, view: PlanView, now: number,
  verdicts: WorkMapInput['verdicts'], warn: (line: string) => void): WorkMapFacts;
```

- [ ] **Step 1:** Move the body of `viewOf` into `planViewOf`, and the body of `workOf` into `workMapFactsOf`. Keep
  every read and every refusal word. `viewOf` builds from `planOf`, `goalsFor`, `bindingsOf`, `linkingOf` and
  `phasesOf`. Each route call becomes a call of the moved function, so one view builder stays.
- [ ] **Step 2:** The characterization test changes only its import, and stays green.
- [ ] **Step 3:** Commit `refactor(plan): the plan view and the work map's facts leave the route`.

**Mutations:** none, because a move adds no guard; the characterization test is the proof.

## Wave U1: the unattended-step lane, in shadow

**Builds:** spec §3, §4, §6.1, §6.4 to §6.7, and the Shadow column of §6.2. No mail, no push.
**Depends on:** U0.

**Watched files in this wave:**
- `watch.ts`: about 20 net lines (the seam's map, one fill line per judge, the lane call and the count-only call).
- `store.ts`: about 15 net lines (one-line delegates), plus one replaced argument at the floor call site.
- `schema.ts`: one migration entry under 40 net lines, columns grouped several to a line.
- `routes.ts`: one replaced argument, 0 net.
- `stall.ts`: one reader of about 3 lines, inside its 10.

### Task U1-1: the release gate, red by behaviour

**Files:** Test create `server/test/stall-unattended-gate.test.ts`.

The operator's gate (spec §8, Table 12) runs on the real path:
- a fixture `coord.db` opened by the real `CoordStore`;
- a plan put through the real plan store;
- runs opened and moved through the store;
- mail and notes written through their real writers: the system-mail writer for the renewal handover ask, the
  continuity notes writer for the handover note and the thread note, and the mail ack's store call for the acks;
- then the stall pass's public entry, `FleetWatcher.sweepStalls`, as `stall-sweep.test.ts` builds and drives it, with
  a fake clock and fake session readings.

The test imports nothing that does not exist on `main`, and its assertions read only the feed archive (`hasNotice` on
the lane's dedupe key) and the mail store. So on `main` the sweep runs, records nothing, and each case that expects a
record fails on its assertion, not on a missing module.

- [ ] **Step 1:** Write case F exactly as Table 12 states it. Assert one "would nudge" feed line on B's key at +30, at
  the `startedAt` of the first pass, and no mail.
- [ ] **Step 2:** Write the controls C1 to C6, each a case of its own. C5 and C6 assert the line is still written. C6
  also asserts no "would tell the operator" line after r3's time. C4's third arm drives two sweeps with the candidate
  read failing.
- [ ] **Step 3:** Write C7 to C13 and C15 to C19 with feed and mail assertions:
  - C7 moving sibling, C8 coordinator busy, C9 blocking suspension and its grace;
  - C10 progress and "moved anyway", C11 same-session rebind, C12 empty and carried phases, C13 unobserved gap;
  - C15 worker reply, C16 r1 floor and re-advance, C17 failed retry, C18 suspension ceiling, C19 digest.
- [ ] **Step 4:** Run: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/stall-unattended-gate.test.ts`.
  Every case that expects a line fails on its assertion. Every case that expects no line passes, and that is recorded:
  those become live controls once the lane exists. Paste the failing output in the PR body.
- [ ] **Step 5:** Commit `test(stall): the unattended-step gate, red by behaviour (D-9588)`.

**Pins that move:** none; the file is new. The episode and programme row assertions join this file in Task U1-5,
Step 4.

### Task U1-2: vocabulary, the row and its floor

**Files:**
- Create `shared/unattended.ts` (L0): source words `phase` and `active-epic`, class words (`failed-retry`,
  `unsequenced`, `sequenced`), end words, rung numbers 1 to 3, the mail prefix `unattended:`.
- Modify `shared/lane-arm.ts`:
  - `STALL_UNATTENDED_LANE = 'stall-unattended'` appended to `LANE_ARM_LANES`;
  - its `LANE_ARM_SHADOW_LOGS` entry `null`, its legend, shadow note and live note;
  - its `LANE_ARM_RECORD_MIN` entry of 20, in this same change, so Live is refused from this wave's merge (spec §6.6).

- [ ] **Step 1:** Failing test (`server/test/stall-unattended-lane-arm.test.ts`, beside
  `stall-produced-lane-arm.test.ts`):
  - the row is listed, reads shadow with no stored choice, and its `LANE_ARM_RECORD_MIN` entry is 20;
  - the vocabulary's words are each defined once.
  The Live refusal itself is pinned in Task U1-6, with the count it reads. No commit in this wave reaches `main` before
  U1-6, because the wave is one PR.
- [ ] **Step 2:** Red. **Step 3:** Implement the vocabulary and the row.
- [ ] **Step 4:** Run the suites that read these files, and fix each one that the new key reds by adding the row it
  asks for, never by loosening a census.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step vocabulary, its Shadow lanes row and its floor (D-9590)`.

**Pins that move with the row (none re-keyed):**
- the exact `LANE_ARM_LANES` lists in `continuity-generations-store.test.ts` (the list and the lanes view);
- the row list in `lane-arm-route.test.ts`;
- the census suites over `shared/` (single-definition, kebab tokens), each by one row.

### Task U1-3: readers beside their owners

**Files:**
- `server/src/coord/coordCallsStore.ts`: `liveProgrammeBlocksOf(db, program, now)`, beside `liveBlocksOf`. It uses
  the same live predicate, with `program = ? AND runId IS NULL`.
- `server/src/coord/programmeLifecycleStore.ts`: `activeBoundProgrammesOf(db)`, the programmes whose stored `state` is
  `active` and whose `coordinator` is not null, beside `programmeRowOf`.
- `server/src/coord/stall.ts`: `stallSelfNoticeAt(input: StallSessionInput): number | null`, the newest watch notice
  (`isWatchNotice`) addressed to the session, beside `stallSelfMail`. It is about 3 lines, inside the file's 10.
- The produced lane's tip row: a read-only `runTipSeenAt(runId)` on the store, beside `noteRunTip`. It is a one-line
  delegate in `store.ts`.

- [ ] **Step 1:** Failing tests, one per reader:
  - a programme block is read whoever made it, and a run-scoped block is not;
  - a programme in `paused` or with no coordinator is not listed;
  - a `stall:` and a `stall-check:` notice both count, and a coordinator's own mail does not;
  - the tip reader answers the stored first-seen time, or none.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green.
- [ ] **Step 5:** Commit `feat(coord): the readers the unattended lane needs, beside their owners`.

**Pins that move:** `stall.ts`'s growth cap reading moves by the reader's lines, inside the cap; it is not raised.

### Task U1-4: the decider

**Files:** Create `server/src/coord/unattended.ts` (L1, C5). Test create `server/test/stall-unattended-decide.test.ts`.

**Interfaces:**

```ts
export type ProgrammeHold = 'paused' | 'lifecycle' | 'plan-ended' | 'moving';
export type Suspension = 'busy' | 'dialog' | 'queued-mail' | 'cap-full' | 'limit' | 'renewing' | 'block';
export type Readiness =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; ready: readonly ReadyStep[];
      counts: { skippedEmpty: number; unsequenced: number; failedRetry: number } };
export function movingOf(run: RunFacts, now: number): 'moving' | 'still' | 'unmeasured';
export function readinessOf(f: UnattendedFacts, now: number): Readiness;
export function episodeSteps(open: readonly EpisodeRow[], r: Readiness, coordinator: string): readonly EpisodeStep[];
export function unattendedRung(e: EpisodeRow, s: RungFacts, now: number): UnattendedVerdict;
export function unattendedDigest(due: readonly DueRung[]): readonly DigestMail[];
export function unattendedMailHold(v: UnattendedVerdict, mailDisabled: boolean, live: boolean): UnattendedVerdict;
```

- [ ] **Step 1:** Failing tests, one per row:
  - every branch of spec Figure 1;
  - every §3.1 eligibility filter: automatic ticket, follow-up, source, started with no run, failed retry (counted),
    epic state, upkeep and fleet;
  - the current phase: an empty phase skipped and counted, and a carried-only phase read as finished and not counted;
  - Table 2's moving rule. `producedAt`, a tip first-seen or a dispatch inside 30 minutes is moving. A re-advance, the
    r1 floor and any worker mail, replies included, are not. `merging` is moving. A run with no judged input is
    unmeasured;
  - every row of Table 3;
  - Table 5a's suspensions: a deferring one acts at once when cleared, and a blocking one waits 10 minutes;
  - the 24-hour block ceiling, with `viaCeiling`;
  - every row of Table 5;
  - Table 8's thresholds at their boundaries: 29:59 gives none, 30:00 gives r1;
  - the 30-minute clearance from any watch notice (`stallSelfNoticeAt`);
  - the digest: one per coordinator per pass, programmes ordered by their oldest episode, each programme's oldest
    episode named with the count of the others, every covered episode marked;
  - §3.8's operator-owed hold on r3;
  - unmeasured never opening or ending an episode;
  - the mail hold: held only while `mail-disabled` stands and the row is Live; shadow and r3 pass.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement.
  - `unattendedRung` calls `stallSessionHolds` and the keystroke reading as `coordBall.ts` does, and wraps its answer
    in `unattendedMailHold`, never `stallMailDisabledHold`.
  - `movingOf` reads only the three facts of Table 2 and the `merging` and `closing` states. It never calls
    `producedStart`, `stallReactivatedAt` or `producedLastCheckAt`.
- [ ] **Step 4:** Run green.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step decider (D-9588)`.

**Pins that move:** none.

### Task U1-5: the two tables and their one writer

**Files:**
- Modify `server/src/coord/schema.ts`. The next migration entry holds:
  - `coord_unattended_episodes` (spec Table 9, unique on `(program, ticketId, startedAt)`);
  - `coord_unattended_programmes` (spec Table 9b, keyed on `program`);
  - the seed row `('stall-unattended', 'shadow')` of `lane_arm_settings`, as the produced clock's entry did.
- Create the store methods in a new `server/src/coord/unattendedStore.ts`, with one-line delegates on `CoordStore`.
  Together they are the one writer of both tables:
  - `openUnattended(row)`: `startedAt`, `coordinator`, `source`, `parkedRuns`.
  - `judgeUnattendedProgramme(program, pass)`, one transaction per programme per judged pass:
    - the programme row's `lastJudgedAt`, `skippedEmpty`, `unsequenced` and `failedRetry`;
    - `unmeasured` plus one and `lastUnmeasuredWhy` on an unmeasured reading;
    - each open episode's `suspendedMs` and `blockSuspendedMs`, from the time since the previous stamp.
  - `countUnmeasured(program, why)`: the count-only pass. It writes `unmeasured` and `lastUnmeasuredWhy` and stamps no
    `lastJudgedAt`.
  - `markUnattendedRungs(keys, rung, delivery, viaCeiling, contextAtR1)`: a compare-and-set on each `rNAt`, in the
    caller's transaction.
  - `noteCarryAfter(key, carried)`: the after-r1 write.
  - `endUnattended(key, endedBy)`.
  - `openUnattendedOf(program)`, `unattendedProgrammeOf(program)` and `unattendedShadowR1Count()`: the floor's reader.
    It answers the number of shadow r1 rungs once they span 3 programmes and 3 calendar days, and 0 before.

- [ ] **Step 1:** Failing tests:
  - open is idempotent on the key, and end only ends an open row;
  - a rung mark is once-only: a second mark returns `changed: false`;
  - a row survives a store reopen with its `startedAt`;
  - the programme pass writes its counts and stamp, and the count-only pass adds one to `unmeasured` and stamps
    nothing;
  - the floor reader answers 0 below 3 programmes or 3 days, and the count once both are met.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, including the migration census.
  - The gate file gains its table assertions: C4's `unmeasured` count, C12's `skippedEmpty`, C17's `failedRetry`,
    C18's `viaCeiling`, C19's three `r1At` marks, and F's unchanged `startedAt`.
  - Run them red against the lane-less tree, then leave them for U1-7.
- [ ] **Step 5:** Commit `feat(coord): the unattended episode and programme records, one writer (D-9589)`.

**Pins that move with the migration (none re-keyed):**
- `coord-db.test.ts`: the schema version and the `lane_arm_settings` row list;
- the newest-first migration undo chains in `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
  `overlord-consent-store.test.ts` and `run-close-switch.test.ts`. Each gains the new entry where it undoes past it;
  read each before the edit.

`schema.ts` grows by one entry under 40 net lines.

### Task U1-6: the per-lane floor count

**Files:**
- Modify `server/src/coord/laneArm.ts`. `laneArmRowRefusal` reads one table from lane to count reader,
  `LANE_ARM_COUNTS`, in place of its `recorded` argument: `flows-engine` keeps `countShadowSends`, and
  `stall-unattended` reads `unattendedShadowR1Count`.
- Modify the five call sites that pass `coord.flowShadowSends()` today, to pass the table:
  - the lane-arm route (`server/src/coord/routes.ts`);
  - the switch-item act (`server/src/coord/ledgersRoutes.ts`);
  - the Overlord start pass (`server/src/coord/overlordStartPass.ts`);
  - the store (`server/src/coord/store.ts`);
  - the quiz routes (`server/src/continuity/quizRoutes.ts`).
  Each is a replaced argument, 0 net lines in the watched files.

- [ ] **Step 1:** Failing tests:
  - storing `stall-unattended` Live through the lane-arm door is refused `shadow-record-short` while the episode table
    holds fewer than 20 r1 rungs from 3 programmes over 3 days, whatever the Flows count;
  - `flows-engine` keeps its own count and floor;
  - a census over the five call sites. Each enclosing function's source is read through `sourceOfSymbol` and must
    not name `flowShadowSends`.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with U1-2's Live refusal test now green too.
- [ ] **Step 5:** Commit `feat(lane-arm): the record floor reads a count per lane`.

**Pins that move:** the lane-arm route and switch-item suites that pass a `recorded` value. Each is re-keyed from the
argument to the table; that is the one re-key of this plan.

### Task U1-7: the lane, the seam and the wiring

**Files:**
- Create `server/src/coord/unattendedLane.ts` (L4, C5).
- Modify `server/src/watch.ts`:
  - `stallPass` creates one `UnattendedJudged` per pass: `runs`, run id to `StallInput`; `sessions`, session id to
    `StallSessionInput`;
  - each judge fills them after building its input: `judgeStall` with its `input` (after `producedPass`) and its `si`,
    `judgeStallCoordinator` and `judgeStallOrphan` with their `si`;
  - after the three loops, one call to `unattendedPass(deps, store, judged, { paused, arming, now })` in its own
    `catch`;
  - on the unreadable-candidates branch, one call to `unattendedCountOnly(store, why, now)` before its return.

- [ ] **Step 1:** The lane reads, per subject from `activeBoundProgrammesOf`:
  - the plan view and facts (`planViewOf`, `workMapFactsOf`);
  - each open run's judged input from `judged.runs`, and its tip through `runTipSeenAt`;
  - the coordinator's judged input from `judged.sessions`;
  - `liveProgrammeBlocksOf`, the caps, the generation machine's renewal reading, what the operator owes (spec §3.8),
    and the row's reading (`laneArmRowViewOf`).
  Any read that fails answers `unmeasured` for that programme, warned once per pass. A `dispatched` or `working` run
  with no judged input is unmeasured.
- [ ] **Step 2:** It applies `episodeSteps` and `judgeUnattendedProgramme` through the store. Then it builds the due
  rungs, `unattendedDigest` per coordinator, and in one transaction per digest marks the covered episodes'
  `rNAt`.
  - In shadow it then writes one record-only feed line per digest, `notify(…, 'record-only', { dedupeKey:
    '<the digest subject>', lane: 'stall unattended' })`, guarded by `hasNotice`, as `producedLane.ts` does.
  - An episode ended by progress within 30 minutes of a shadow r1 writes the "moved anyway" line.
- [ ] **Step 3:** The gap rule. For a programme whose stored `lastJudgedAt` is null or older than `STALL_CLOCK_GAP_MS`,
  the pass judges and stamps but does no rung.
- [ ] **Step 4:** The gate of U1-1 goes green, every case and every table assertion.
- [ ] **Step 5:** Commit `feat(stall): the unattended lane records in shadow (D-9589, D-9590)`.

**Pins that move:** none. `watch.ts` grows about 20 net lines, inside its 40; the build measures it before the push.

### Task U1-8: the negatives' guards and the mutations

**Files:** Test create `server/test/stall-unattended-census.test.ts`.

- [ ] **Step 1:** An import census on `unattendedLane.ts` and `unattended.ts`, read through the scan parser's import
  list. Neither imports a dispatch, exec, tmux, `sendPrompt`, plan-write or call-record-write module, nor a scheduler.
  Neither file's source calls `setTimeout` or `setInterval`.
- [ ] **Step 2:** A behavioural case: with `stall-watch-disabled` standing, a sweep writes no programme row and no line.
- [ ] **Step 3:** Run the mutation runner over `unattended.ts`, `unattendedLane.ts`, `unattendedStore.ts`, the three
  readers, the floor table and the vocabulary rows. Required kills:
  - **holds:** each programme-wide hold removed;
  - **suspensions:** each one removed: busy, dialog, queued mail, cap-full, limit, renewing, block;
  - **the grace:** a deferring suspension given it, and a blocking one losing it;
  - **the ceiling:** removed, and moved off 24 hours;
  - **moving terms:** a run read as moving by its state word, by a reply, by a re-advance and by the r1 floor, each a
    mutant of its own;
  - **scope:** a `wait:`, an item and a run-scoped block each read as programme-wide;
  - **a programme block made to end the episode;**
  - **never-counts events:** each made to end or restart an episode: handover note, ack, renewal ask, thread note,
    timer, same-session rebind, another run's event;
  - **phases:** the carried-out check dropped; the empty-phase skip dropped; a carried-only phase counted as empty;
  - **eligibility:** each filter dropped, failed retry included;
  - **rungs:** the rung mark's compare-and-set dropped; the 30-minute threshold moved; the notice clearance dropped;
  - **the digest:** its order reversed, its count off by one, and a covered episode left unmarked;
  - **unmeasured:** folded to "not ready", and the count-only pass made to open or end an episode;
  - **the switch:** the row read as Live under doubt; the floor table handing the Flows count to the new row;
  - **placement:** the lane's call moved before the `stall-watch-disabled` return; the gap rule dropped.
  List every mutant and its result in the PR body. A survivor gets a test or a recorded equivalence argument.
- [ ] **Step 4:** Commit `test(stall): the unattended lane's negatives and mutants`.

## Wave U2: layer 1's references

**Builds:** spec §5.1, §5.2 and Table 7's reference rows: text only, plus pins.
**Depends on:** Q3. With the recommended answer this wave edits no pinned text. If the operator chooses a clause
instead, this wave becomes the clause packet and its budget raise, and Table 7's reference rows shrink to the
procedure.

### Task U2-1: pins first

**Files:** Test create `server/test/coordinator-turn-close.test.ts`.

- [ ] **Step 1:** Failing pins:
  - `references/turn-close.md` exists and carries the check's five steps, the six outcomes of spec Table 6 with their
    evidence, the urgent-checkpoint sentence, and how to answer an `unattended:` mail;
  - the appended sections of `decision-procedure.md`, `wave-steps.md` and `resume.md` point at it;
  - the installer ships the new file.
- [ ] **Step 2:** Red. **Step 3:** Write the text: spec §5, in the skill's voice.
- [ ] **Step 4:** Green, and these stay unchanged:
  - `coordinator-skill.test.ts`, `coordinator-skill-autonomy.test.ts` and `skill-size-ratchet.test.ts` green;
  - no pinned line changed;
  - SKILL.md's size the same.
- [ ] **Step 5:** Commit `docs(coordinator): the turn-close check, as references`.

**Pins that move:** the reference census suites read the new file and gain nothing by count. No pinned line moves.
**Mutations:** each new pin, by deleting the sentence it pins and seeing it red.

## Wave U3: layer 1 on every resume path

**Builds:** Table 7's three code rows, and the renewal first prompt's four parts (spec §5.3).
**Depends on:** U2.

### Task U3-1: the renewal first prompt, the compact text and the revive kickoff

**Files:**
- `shared/injected-prompts.mjs`: a new `exact` row, `coordinator-renewal-first-prompt`. The shared
  `renewal-first-prompt` row is unchanged.
- `server/src/continuity/sessionHost.ts`: `RenewalPrompt` widened to the new key.
- `server/src/continuity/renewalWiring.ts`: `send` types the new row's text for that key.
- `server/src/continuity/renewalFeed.ts#FIRST_PROMPT_OF_ROLE`: the coordinator entry points at the new row.
- `shared/fleetRoles.ts`: the coordinator's `compactText`, written as a thing to keep, inside its 600-character cap.
- `ccd/lib/launch-profiles.json`: its projection.
- `shared/api.ts`: `programResumeKickoff`, the sentence appended to its last literal line. That is a replaced line, 0
  net, inside the file's absolute cap.
- `references/resume.md` §4: its quoted text, in the same commit.

- [ ] **Step 1:** Failing tests:
  - Drive `renewalWiring`'s `send` with a fake tmux. For the coordinator's key the typed text is the new row's text,
    and it carries the check. For a worker's key the typed text is the shared row's, unchanged. The test reads the
    typed text, never the table.
  - The compact text and the revive kickoff carry the check. The compact text stays at most 600 characters, with no
    quote character.
- [ ] **Step 2:** Red. **Step 3:** Implement.
- [ ] **Step 4:** Green, with these moved in the same commit:
  - `single-definition/injected-prompts.test.ts` and `injected-prompts-characterization.test.ts`: one row each, moving
    with the row, not re-keyed;
  - `continuity-ccd-session-host.test.ts`: one case for the new key;
  - `launch-profiles-file.test.ts` and resume.md's §4 pin.
- [ ] **Step 5:** Commit `feat(continuity): a resumed coordinator owes the turn-close check`.

**Mutations:**
- each sentence removed from each surface reds its pin;
- `send` typing the shared row for the coordinator reds the typed-text case;
- the sentence added to a worker's prompt reds the worker case.

## Wave U4: a block that names a ticket (only if Q2 is answered so)

**Builds:** spec §3.3's second bullet, and Table 5's "a live block names the ticket".
**Depends on:** Q2, and U1 and U2 merged.

### Task U4-1: the call record's optional ticket

**Files:**
- `server/src/coord/schema.ts`: a nullable `ticketKey` on `coordinator_calls`, one migration entry.
- `coordCalls.ts`: the call body's optional `ticket`, checked against the programme's plan at the door.
- `coordCallsStore.ts`: live blocks carry it.
- `unattended.ts`: a live block naming the ticket makes it not ready, and ends an open episode with `progress:deferred`.
- The client's `calls record` help text, and `references/turn-close.md`.

- [ ] **Step 1:** Failing tests:
  - a block naming a ticket of another programme is refused;
  - one naming a ticket defers only that ticket;
  - it lapses like any block, and the ticket reads ready again with a new episode.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green. **Step 5:** Commit.

**Pins that move:** `coord-db.test.ts`'s schema version and the migration undo chains of U1-5, each by one entry.
**Mutations:** the programme check at the door; the defer applied to every ticket; the lapse ignored.

## Wave U5: live delivery

**Builds:** spec §6.2's Live column and §6.3.
**Depends on:** U1 and U2 merged (the mail points at `references/turn-close.md`), and Q2 answered.

### Task U5-1: C14, red first

**Files:** Test modify `server/test/stall-unattended-gate.test.ts`.

- [ ] **Step 1:** Add case C14: with the row Live, r1 is one system mail with the exact `unattended:` subject, never
  pushed, and a second pass sends nothing. Add Live cases for C19's digest, mailed as one.
- [ ] **Step 2:** Run it red against U1's shadow-only lane: by behaviour, since the lane exists and sends nothing.
- [ ] **Step 3:** Commit `test(stall): live delivery of the unattended digest, red first`.

### Task U5-2: r1 and r2 digest mail, r3 push

**Files:**
- `server/src/coord/unattended.ts` and `server/src/coord/unattendedLane.ts`.
- `server/src/watch.ts`: `pushNewMail`'s record-only predicates gain the `unattended:` prefix, about 2 net lines.
- `server/test/stall-vocabulary.test.ts`: the prefix joins its rule that no class prefix starts another. It moves with
  the prefix, not re-keyed.

- [ ] **Step 1:** Failing tests, with the row Live:
  - per coordinator per pass, exactly one system mail covers every due r1 and r2. Programmes are ordered by their oldest
    episode, each names its oldest episode with the count of the others, and every covered episode's `rNAt` is marked
    in the mail's transaction;
  - the subject is the oldest named episode's key, the sender is `operator`, and the mail is written by
    `queueRunlessNoticeTx` inside the lane's transaction with the marks;
  - the ticket titles sit inside the untrusted block;
  - the mail is never pushed, and a second pass sends nothing;
  - `mail-disabled` holds both rungs through `unattendedMailHold`;
  - r3 pushes only when the row is Live, escalation is effective and the operator owes nothing;
  - the `active-epic` source never mails unless Q1 was ruled to let it.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, C14 included. **Step 5:** Commit.

**Mutations:**
- the row's Live reading;
- the record-only push predicate;
- the escalate and operator-owed gates on r3;
- the once-only subject;
- the digest's order and count;
- the source gate;
- the marks and the mail split across two transactions;
- `unattendedMailHold` dropped.

## Wave U6: rollout and the shadow observation

**Builds:** the release gate's four facts.
**Depends on:** U5 merged.

- [ ] **Merged:** each wave's PR read MERGED, with its merge commit.
- [ ] **Released:** the release tag that contains U5's merge commit (`gh release list`, then the tag's commit).
- [ ] **Rolled out:** each box's measured version (`ccrc version` on each, or `GET /api/updates`).
- [ ] **Shadow observation**, read from both tables over at least seven days:
  - episodes opened and closed;
  - r1 rungs against the floor (count, programmes, days), and the `viaCeiling` rungs;
  - "moved anyway" lines and their share, and the context at r1 with `carryAfter`;
  - the programme counts: `unmeasured`, `skippedEmpty`, `unsequenced` and `failedRetry`;
  - suspended time, by source.
- [ ] Report the four as four lines in the coordinator's ledger PR, never as one. When the record holds the floor,
  raise the switch item for the `stall-unattended` row with the shadow numbers, so the Overlord or the operator turns it
  Live.

## Deviations found

- **D-9588 (2026-12-12):** the unattended-step lane treats no operator item and no `wait:` mail as a programme-wide hold
  for its coordinator rungs.
  - **Against:** the coordinator-autonomy spec's §8.3, where a blocking operator item and a `wait:` the coordinator sent
    hold the coordinator-idle detector (`coord-ball`).
  - **Why:** coordinator clause 21 says a parked thread never parks the programme, and the operator's request for this
    work says a scoped wait or item is never read as a programme-wide hold.
  - **Meanwhile:** `coord-ball` keeps its §8.3 holds unchanged. The new lane reads holds by scope (spec §3.7), and its
    operator rung holds while the operator owes the programme anything (spec §3.8).
- **D-9589 (2026-12-12):** the new lane records shadow in two tables of its own, `coord_unattended_episodes` and
  `coord_unattended_programmes`, plus record-only feed lines.
  - **Against:** the stall-watch design, which records shadow as `run_events` observation rows, and A6's run-less
    coord-ball rung, which records it as a once-per-key log line (A6 notes R10).
  - **Why:** the lane is run-less, and a log line is not countable for a Live decision. An episode needs a stored start,
    a closed state and a durable gap stamp, and the programme's counts must stand with no episode open. Feed rows hold
    none of these.
  - **Meanwhile:** every existing arm keeps its own record.
- **D-9590 (2026-12-12):** the new lane is armed by a Shadow lanes row of its own, `stall-unattended`, with its floor
  from the first merge, and it is not a `StallArm`.
  - **Against:** the stall watch's level ladder and `stall-watch-w2-live`, which arm `coord-ball`'s mail rungs
    (coordinator-autonomy spec §8.3).
  - **Why:** it must stay shadow even where the existing rungs are already live, and the Shadow lanes card is the
    existing owner of one switch per shadow lane (`stall-produced` is the precedent). An arm would ripple through
    `stall.ts`'s total records, the arm census and the practice triggers.
  - **Meanwhile:** the ladder and the markers keep their meaning for every other arm, and r3's operator push still needs
    effective escalation.
