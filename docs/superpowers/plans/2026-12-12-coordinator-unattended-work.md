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
- **Seam:** the lane reads the judges' own inputs through `UnattendedJudged`, keyed by run id, with the stall pass's
  fill for bound coordinators (spec §6.1).
- **Store:** two new tables, each with one writer, and one L3 `laneRecordCount(lane)` for the floor.
- **Work map:** its view and facts come through one reader file moved out of `server/src/coord/planRoutes.ts`
  (`readPlanView`, `workMapFactsOf`), never copied. The existing pure `planViewOf` keeps its name and callers.

No `StallArm` is added (spec D6).

## Global constraints for every task

- **Public repository.** No private names, hosts, lane names, session ids or home paths in code, fixtures, docs,
  commits or PRs. Fixtures use neutral names (`project-a`, `lane-a`, `prog-a`).
- **File tools only.** File text goes through the Edit and Write tools: no `sed -i`, no script rewriting a tracked
  file.
- **Tests through `ccrc test`.** Every test and typecheck runs through `ccrc test -- <command>` from its package, in
  fixture HOMEs only, with `--maxWorkers=2`. Never bare `npx vitest`.
- **Red first.** Every new test is run and seen to fail before the code it pins is written. A new guard ships with a
  mutation that goes red when the guard is removed or weakened. Each wave's PR body lists its mutants and their
  results, and a survivor gets a test or a recorded equivalence argument.
- **How a mutant runs** (the programme's recorded practice for TypeScript, D-7400, as the 2026-11-09 history plan's
  "How a mutant runs" states it). `ccd/coordinator-skill/references/mutation-run.py` mutates Python only, so it is not
  used for this plan's `.ts` and `.mjs` mutants. Run one mutant at a time:
  1. Save a copy of the file under the session's temp root, and record its sha256.
  2. Make one in-place edit.
  3. Run the named vitest case through `ccrc test --`, and record it red.
  4. Restore from the saved copy, never with `git checkout`. Check the result byte for byte against the copy with
     `cmp`, and its sha256 against the recorded one.
  Each task's "Mutants" list names the edit and the case that kills it. A mutant is never committed.
- **Nothing pinned in the skill changes.** No existing stall-watch rung changes, and no existing pinned
  coordinator-skill text changes. D-8807 deferred four clause rewrites, and this design adds none. U3 changes two code
  surfaces whose pins move with them, named in U3-1; the revive kickoff (`programResumeKickoff`) is not changed.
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
  - `server/src/watch.ts` is also the `METHOD_COUNT_FILE` for `FleetWatcher`: a new helper there is a module-level
    function, never a method, so the method count does not move.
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
| U3 | layer 1's resume surfaces | U2 | the check on the coordinator's renewal first prompt and its compact text |
| U4 | step-scoped blocks | Q2 answered "a block names a ticket", and U1 and U2 merged | the call record's optional ticket, read by the decider and the reference |
| U5 | live delivery | U1 and U2 merged, and Q2 answered (U4 merged, or "carry only" ruled) | the row's gate lifted; r1 and r2 digest mail, r3 push, behind the row's Live |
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
- Create `server/src/coord/workMapFacts.ts` (L3 read over the plan store and a `CoordStore` port, context C5).
- Modify `server/src/coord/planRoutes.ts`: it calls the new reader, and the `viewOf` and `workOf` closures leave it
  together.

**What exists, and stays.** `planRoutes.ts` already exports a pure `planViewOf(stored, doneWhen, bindings, teamKeyOf,
phases): PlanView`, imported by `hierarchyRoutes.ts`, `linear/planSync.ts`, `plan-sync.test.ts` and
`plan-sync-lifecycle.test.ts`. The `viewOf` closure is a two-line call of it. `planViewOf` is not moved, renamed or
duplicated, and its callers do not change.

**Interfaces:**

```ts
/** The consumer's port: exactly the CoordStore members the two bodies read (measured on main, 2026-12-12), plus the
 *  members of the port `withLastMoves` itself declares, which `workOf` passes `coord` to. */
export type WorkMapFactsCoordPort = Pick<CoordStore, 'goalsFor' | 'linkingOf' | 'programmeWorkRuns' | 'itemsFor'
  | 'readLanding' | 'run'> & Parameters<typeof withLastMoves>[0];
/** The body of `viewOf`: reads the stores, then calls the existing pure `planViewOf`. */
export function readPlanView(plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string): PlanView;
export type WorkMapFacts = { ok: true; input: WorkMapInput } | { ok: false; unreadable: WorkUnreadable };
/** The body of `workOf`. `verdicts` is what `verdictsReadOf(runVerdicts.all())` answers today. */
export function workMapFactsOf(plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string, view: PlanView,
  now: number, verdicts: WorkMapInput['verdicts'], warn: (line: string) => void): WorkMapFacts;
```

The plan store reads of the two bodies are `planOf`, `bindingsOf`, `phasesOf`, `doneFactsOf` and `ticketOfRun`, all on
`PlanStorePort`. The build re-reads both bodies at the move, and the port names no member they do not read.

- [ ] **Step 1:** Move the body of the `viewOf` closure into `readPlanView`, and the body of `workOf` into
  `workMapFactsOf`. Keep every read and every refusal word. `readPlanView` reads `planOf`, `goalsFor`, `bindingsOf`,
  `linkingOf` and `phasesOf`, then calls `planViewOf`. Each route call becomes a call of the moved function, so one view
  builder stays. The route passes its `CoordStore`, which satisfies the port, and its `opts.runVerdicts` reading as
  `verdicts`.
- [ ] **Step 2:** The characterization test changes only its import, and stays green.
- [ ] **Step 3:** Commit `refactor(plan): the plan view and the work map's facts leave the route`.

**Where U1 gets the other arguments** (stated here so U1-7 needs no guess):
- the plan store: the watcher's existing `deps.plan` (`WatcherDeps` inherits `plan?: PlanStorePort` from `Deps`);
- the coord port: `deps.coord`, a `WatcherCoordPort`, which lacks `programmeWorkRuns` and `linkingOf` today. U1-7 adds
  to `WatcherCoordMember` in `server/src/coord/ports.ts` exactly the members of `WorkMapFactsCoordPort` it lacks;
- the verdicts: `server.ts` wires the route's `runVerdicts` to the watcher's own `runVerdicts`, so the lane passes
  `verdictsReadOf(this.runVerdicts.all())`, the same object the route reads.

**Mutants:** none, because a move adds no guard; the characterization test is the proof.

## Wave U1: the unattended-step lane, in shadow

**Builds:** spec §3, §4, §6.1, §6.4 to §6.7, and the Shadow column of §6.2. No mail, no push.
**Depends on:** U0.

**Watched files in this wave:**
- `watch.ts`: about 30 net lines: the seam's maps, one fill line per judge, the bound-coordinator read and the fill
  (the `registrySessionInput` function is `judgeStallOrphan`'s existing `si` literal moved, so mostly replaced lines),
  the lane call and the two count-only calls. Inside its 40; the build measures it before the push, and if it is over,
  the PR records why before the push, never after.
- `store.ts`: about 20 net lines: one-line delegates, and `laneRecordCount(lane)`, about 5 lines. The consent arm's
  thunk is a replaced line.
- `schema.ts`: one migration entry under 40 net lines, columns grouped several to a line.
- `routes.ts`: one replaced argument, 0 net.
- `stall.ts`: one reader of about 3 lines, inside its 10.

### Task U1-1: the release gate, red by behaviour

**Files:** Test create `server/test/stall-unattended-gate.test.ts`.

The operator's gate (spec §8, Table 12) runs on the real path:
- a fixture `coord.db` opened by the real `CoordStore`;
- the programme made `active` with its coordinator bound through `programmeLifecycleStore.ts#startOwnedInTx`, inside a
  store transaction (it mints the row `active` and binds the session), as the first run or a plan put on a new slug
  does. C3a to C3e then move the stored state or the binding through the lifecycle's own writers (`decideInTx`,
  `bindCoordinatorInTx` with no session);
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
  also asserts no "would tell the operator" line after r3's time. C4's third arm drives two sweeps, once with the
  candidate read throwing and once answering not ok. C3a to C3e are siblings of C3, one per state and one for the lost
  coordinator.
- [ ] **Step 3:** Write C7 to C13 and C15 to C26 with feed and mail assertions:
  - C7 moving sibling, C8 coordinator busy, C9 blocking suspension and its grace;
  - C10 progress and "moved anyway", C11 same-session rebind, C12 empty and carried phases (phase 1 holds only a
    dropped ticket), C13 unobserved gap;
  - C15 worker reply, C16 r1 floor and re-advance, C17 failed retry, C18 suspension ceiling, C19 digest;
  - C20 tip first consult and C21 producing reply (each red against the old "end `held:moving`" rule as well as on
    `main`), C22 no open run (the fill), C23 one worker with two runs, C24 in-place run, C25 not ready, C26 long gap.
- [ ] **Step 4:** Write C14, Live delivery, with the row seeded Live through the store's setting writer (the floor and
  the gate guard the doors only). Mark it vitest's `it.fails`: it passes only while its assertion fails. On `main` it
  fails because nothing is mailed. Through U1 it keeps failing because the row is gated and the lane sends no mail, so
  the marker also pins that U1 mails nothing with the row stored Live. U5-1 removes the marker.
- [ ] **Step 5:** Run: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/stall-unattended-gate.test.ts`.
  Every case that expects a line fails on its assertion. Every case that expects no line passes, and that is recorded:
  those become live controls once the lane exists. C14 passes as an expected failure. Paste the output in the PR body.
- [ ] **Step 6:** Write the fill's characterisation case in `server/test/stall-orphan-fill-characterization.test.ts`,
  through `sweepStalls` as `stall-sweep.test.ts` drives it: a bound coordinator of an `active` programme with no open
  run, as a registry row, (a) no orphan candidate: no feed line, no mail, no run event; (b) an orphan-D candidate: the
  orphan arm's verdict, notice and mail exactly as today. It is green on `main`, and must stay green, unchanged, after
  U1-7's fill.
- [ ] **Step 7:** Commit `test(stall): the unattended-step gate, red by behaviour (D-9588)`.

**Pins that move:** none; both files are new. The episode and programme row assertions join the gate in Task U1-5,
Step 4.

### Task U1-2: vocabulary, the row and its floor

**Files:**
- Create `shared/unattended.ts` (L0): source words `phase` and `active-epic`; class words (`failed-retry`,
  `unsequenced`, `sequenced`, `deferred`, `not-candidate`); end words (`progress:<what>`, `held:<word>` with Table 3's
  words, `coordinator-changed`, `not-ready:<class>`, `gap`); the nine suspension words; the unmeasured reasons
  (`in-place-run`, `no-judged-input`, `no-plan-store`); rung numbers 1 to 3; the mail prefix `unattended:`.
- Modify `shared/lane-arm.ts`:
  - `STALL_UNATTENDED_LANE = 'stall-unattended'` appended to `LANE_ARM_LANES`;
  - its `LANE_ARM_SHADOW_LOGS` entry `null`, its legend, shadow note and live note;
  - its `gate` words in `LANE_ARM_TEXT`, so `laneArmGate` refuses Live `lane-gated` until U5 lifts them (spec §6.6),
    for example "This lane goes live once its delivery wave lands; until then it records in shadow.";
  - its `LANE_ARM_RECORD_MIN` entry of 20, in this same change, so Live is refused from this wave's merge (spec §6.6).

- [ ] **Step 1:** Failing test (`server/test/stall-unattended-lane-arm.test.ts`, beside
  `stall-produced-lane-arm.test.ts`):
  - the row is listed, reads shadow with no stored choice, and its `LANE_ARM_RECORD_MIN` entry is 20;
  - the row is gated: `laneArmGate` answers its words, Live through the lane-arm door is refused `lane-gated`, and a
    stored `live` choice reads not Live through `laneArmRowViewOf`;
  - the vocabulary's words are each defined once.
  The floor's refusal itself is pinned in Task U1-6, with the count it reads. No commit in this wave reaches `main`
  before U1-6, because the wave is one PR.
- [ ] **Step 2:** Red. **Step 3:** Implement the vocabulary and the row.
- [ ] **Step 4:** Run the suites that read these files, and fix each one that the new key reds by adding the row it
  asks for, never by loosening a census.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step vocabulary, its Shadow lanes row and its floor (D-9590)`.

**Pins that move with the row:**
- moved: the exact `LANE_ARM_LANES` lists in `continuity-generations-store.test.ts` (the list and the lanes view);
- moved: the row list in `lane-arm-route.test.ts`;
- moved: the census suites over `shared/` (single-definition, kebab tokens), each by one row;
- **re-keyed:** `lane-arm-record-floor.test.ts`'s case "LANE_ARM_RECORD_MIN names flows-engine at 3 and no other row"
  (`expect(LANE_ARM_RECORD_MIN).toEqual({ [LANE]: FLOOR })`) is red the moment this task adds a second entry. Its
  name and its expected map change to both rows, flows-engine at 3 and stall-unattended at 20, in this commit.

**Mutants** (by the global practice):
- the row's `LANE_ARM_RECORD_MIN` entry removed: reds the floor case of Step 1 and U1-6's refusal;
- the gate words removed: reds the gate case;
- a second definition of one vocabulary word (for example `'not-ready'` spelled again in `unattended.ts`): reds the
  "defined once" case.

### Task U1-3: readers beside their owners

**Files:**
- `server/src/coord/coordCallsStore.ts`: `liveProgrammeBlocksOf(db, program, now)`, beside `liveBlocksOf`. It uses
  the same live predicate, with `program = ? AND runId IS NULL`.
- `server/src/coord/programmeLifecycleStore.ts`: `activeBoundProgrammesOf(db)`, the programmes whose stored `state` is
  `active`, whose `placeholder` is null and whose `coordinator` is not null, with that coordinator, beside
  `programmeRowOf`. The stall pass reads it once per pass for the fill (U1-7), and the lane for its subjects.
- `server/src/coord/stall.ts`: `stallSelfNoticeAt(input: StallSessionInput): number | null`, the newest watch notice
  (`isWatchNotice`) addressed to the session, beside `stallSelfMail`. It is about 3 lines, inside the file's 10.
- `server/src/coord/runTipStore.ts`: a read-only `runTipSeenAt(db, runId)` beside `noteRunTip`, answering the stored
  `seenAt` or none, and never writing. Its header today says `noteRunTip` is the one door and the produced lane its only
  caller; the header gains one sentence naming the new read and its one caller, the unattended lane, and keeps "one
  writer". A one-line delegate on `CoordStore`, beside `noteRunTip`'s.

- [ ] **Step 1:** Failing tests, one per reader:
  - a programme block is read whoever made it, and a run-scoped block is not;
  - a programme in `paused`, a placeholder, or one with no coordinator is not listed;
  - a `stall:` and a `stall-check:` notice both count, and a coordinator's own mail does not;
  - the tip reader answers the stored first-seen time, or none, and writes nothing (the row and its `seenAt` are
    unchanged after a read).
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green.
- [ ] **Step 5:** Commit `feat(coord): the readers the unattended lane needs, beside their owners`.

**Pins that move:** `stall.ts`'s growth cap reading moves by the reader's lines, inside the cap; it is not raised.
`single-definition/writers-map.test.ts` keeps `run_tip_seen`'s one writer, `runTipStore.ts#noteRunTip`: the new read
writes nothing, so no entry moves.

**Mutants:** the lister's `placeholder` or `coordinator` filter dropped; the block reader's `runId IS NULL` dropped;
`stallSelfNoticeAt` matching one subject only; `runTipSeenAt` written as a call of `noteRunTip` (a read that writes).

### Task U1-4: the decider

**Files:** Create `server/src/coord/unattended.ts` (L1, C5). Test create `server/test/stall-unattended-decide.test.ts`.

**Interfaces:**

```ts
export type ProgrammeHold = 'paused' | 'programme-paused' | 'programme-done' | 'programme-abandoned' | 'plan-ended';
export type Suspension =
  | 'busy' | 'dialog' | 'queued-mail' | 'coordinator-unmeasured' | 'moving'   // deferring
  | 'cap-full' | 'limit' | 'renewing' | 'block';                              // blocking
/** Table 2, per run. A worker run's facts come from its `UnattendedJudged.runs` entry (the worker's marker, its own
 *  `StallRunRow.dispatchedAt` and state) and the primary's tip row; an in-place run's from the claimant's session input,
 *  with tip and dispatch `unmeasured` (no source). */
export type RunFacts = { state: RunState; producedAt: Fact; tipSeenAt: Fact; dispatchedAt: Fact };
export type Fact = { kind: 'at'; at: number } | { kind: 'none' } | { kind: 'unmeasured'; why: string };
export type Readiness =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; moving: boolean; ready: readonly ReadyStep[]; notReady: ReadonlyMap<string, NotReadyClass>;
      counts: { skippedEmpty: number; unsequenced: number; failedRetry: number } };
export function movingOf(run: RunFacts, now: number): 'moving' | 'still' | 'unmeasured';
export function readinessOf(f: UnattendedFacts, now: number): Readiness;
/** Opens, suspends and ends episodes: §4.1's ends (progress, a hold, a changed coordinator, not-ready on a `read`
 *  reading, a gap past 24 hours), never on `unmeasured`; opens none while `moving`. */
export function episodeSteps(open: readonly EpisodeRow[], r: Readiness, coordinator: string | null,
  lastJudgedAt: number | null, now: number): readonly EpisodeStep[];
export function unattendedRung(e: EpisodeRow, s: RungFacts, now: number): UnattendedVerdict;
export function unattendedDigest(due: readonly DueRung[]): readonly DigestMail[];
export function unattendedMailHold(v: UnattendedVerdict, mailDisabled: boolean, live: boolean): UnattendedVerdict;
```

- [ ] **Step 1:** Failing tests, one per row:
  - every branch of spec Figure 1;
  - every §3.1 eligibility filter: automatic ticket, follow-up, source, started with no run, failed retry (counted),
    epic state, upkeep and fleet;
  - the current phase: an empty phase skipped and counted, and a carried-only phase read as finished and not counted;
  - Table 2's moving rule, per run kind. `producedAt`, a tip first-seen or the run's own dispatch inside 30 minutes is
    moving. A re-advance, the r1 floor and mail as such are not. `merging` and `closing` are moving. Every fact measured
    and stale is still; otherwise unmeasured. A worker run with no `runs` entry is unmeasured. An in-place run not at
    `merging` or `closing` is unmeasured (tip and dispatch have no source). Two runs of one worker each read their own
    dispatch time, and share the marker and the primary's tip row;
  - every row of Table 3, the programme state rows and the lost coordinator included, with the state read before the
    coordinator;
  - Table 5a's nine suspensions: each deferring one (busy, dialog, queued mail, coordinator unmeasured, moving) acts at
    once when cleared, and each blocking one waits 10 minutes;
  - a moving run suspends an open episode, keeps its `startedAt`, adds to `suspendedMs` and never to
    `blockSuspendedMs`, and opens no new episode;
  - the 24-hour block ceiling, with `viaCeiling`;
  - every row of Table 5, and §4.1's two further ends: `not-ready:<class>` on a `read` reading for each class, never on
    `unmeasured`; and `gap` when `lastJudgedAt` is more than 24 hours old;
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
  - The coordinator's suspension reads its `sessions` entry: none, or an unmeasured live word, is
    `coordinator-unmeasured`.
- [ ] **Step 4:** Run green.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step decider (D-9588)`.

**Pins that move:** none.

**Mutants** (listed in full in U1-8): among them, `episodeSteps` ending an episode `held:moving` again (C20 and C21 red
it), the not-ready ending dropped (C25), the gap ending dropped (C26), and `not-ready` applied on an `unmeasured`
reading.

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
  - `markUnattendedRungs(keys, rung, delivery, viaCeiling, mailKey, contextAtR1)`: a compare-and-set on each `rNAt`,
    in the caller's transaction. At r1 it writes `r1Mail`, the digest key, on every covered episode.
  - `noteCarryAfter(key, carried)`: the after-r1 write.
  - `endUnattended(key, endedBy)`.
  - `openUnattendedOf(program)`, `openUnattendedPrograms()` (the programmes holding an open episode, the second half of
    the lane's subjects), `unattendedProgrammeOf(program)` and `unattendedShadowR1Count()`: the floor's reader. It
    answers the number of **distinct** `r1Mail` keys among shadow r1 rungs once those digests span 3 programmes and 3
    calendar days, and 0 before.
  - `laneRecordCount(lane)` on `CoordStore` (U1-6) calls `unattendedShadowR1Count` for `stall-unattended`.

- [ ] **Step 1:** Failing tests:
  - open is idempotent on the key, and end only ends an open row;
  - a rung mark is once-only: a second mark returns `changed: false`;
  - a row survives a store reopen with its `startedAt`;
  - the programme pass writes its counts and stamp, and the count-only pass adds one to `unmeasured` and stamps
    nothing;
  - `openUnattendedPrograms` lists a programme with an open episode, and not one whose episodes all ended;
  - the floor reader answers 0 below 3 programmes or 3 days, and the count once both are met;
  - one digest covering seven episodes counts one, never seven.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, including the migration census.
  - The gate file gains its table assertions: C4's `unmeasured` count, C12's `skippedEmpty`, C17's `failedRetry`,
    C18's `viaCeiling`, C19's three `r1At` marks under one `r1Mail`, C20 and C21's unchanged `startedAt` and
    `suspendedMs`, C24's `in-place-run` reason, C25's `not-ready:unsequenced`, C26's `gap`, C3a to C3c's `held:…`
    words, and F's unchanged `startedAt`.
  - Run them red against the lane-less tree, then leave them for U1-7.
- [ ] **Step 5:** Commit `feat(coord): the unattended episode and programme records, one writer (D-9589)`.

**Pins that move with the migration and the new store file** (the set the `stall-produced` commit, 78b78492fe, moved
for one table, read from its stat; each moved, none re-keyed):
- moved: `coord-db.test.ts`, the schema version and the `lane_arm_settings` row list;
- moved: the newest-first migration undo chains in `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
  `overlord-consent-store.test.ts` and `run-close-switch.test.ts`. Each gains the new entry where it undoes past it;
  read each before the edit;
- moved: `migration-slots.test.ts`, whose `NEWEST_SLOTS` gains the new slot with a fragment of each `CREATE TABLE`;
- moved: `single-definition/writers-map.test.ts`, its table-name list gains both tables, and its writer map one entry
  per table naming the `unattendedStore.ts` methods that write it;
- moved: `single-definition/core-vocab.test.ts`, whose store-file allow-list gains `'unattendedStore.ts'` with its
  reason, as `runTipStore.ts` joined it.

**Mutants:** the rung mark's compare-and-set dropped; the floor reader counting marks instead of distinct `r1Mail`
keys (the seven-episode case reds it); the 3-programme or the 3-day span dropped; the count-only pass stamping
`lastJudgedAt`.

`schema.ts` grows by one entry under 40 net lines.

### Task U1-6: the per-lane floor count

`laneArm.ts` is L1, "pure and clock-free, no I/O and no store", so it gains no count reader. `recorded` stays data
(`LaneArmRecordCount`), and the per-lane dispatch is one L3 method on the store.

**Files:**
- Modify `server/src/coord/store.ts`: `laneRecordCount(lane: LaneArmLane): LaneArmRecordCount`, about 5 lines.
  `flows-engine` answers `flowShadowSends()` (`flowsStore.ts#countShadowSends`), `stall-unattended` answers
  `unattendedShadowR1Count()`, and any other lane `{ ok: true, value: 0 }`. A throw in either reader answers
  `{ ok: false, detail }`, as `flowShadowSends` does today.
- Modify the five doors and the one thunk that pass `coord.flowShadowSends()` today, to pass
  `coord.laneRecordCount(<the lane they arm>)`:
  - the lane-arm route (`routes.ts`), into `laneArm.ts#decideLaneArmPost`'s `recorded`: a replaced argument, 0 net;
  - the switch-item act (`ledgersRoutes.ts`), into `switchItem.ts#decideSwitchItemAct`'s `recorded`: a replaced
    argument;
  - the Overlord start pass (`overlordStartPass.ts`), into the facts `overlordAutoStart.ts#decideLaneArmStartLane`
    reads as `f.recorded`: a replaced argument;
  - the quiz routes (`continuity/quizRoutes.ts`), into `laneArm.ts#decideLaneArmCoordLive`'s `recorded`: a replaced
    argument;
  - the store's consent arm (`CoordStore.armLaneUnderConsent`), whose `recorded: () => this.flowShadowSends()` thunk
    feeds `overlordAutoStartStore.ts#armLaneUnderConsentInTx` through `LaneArmPorts.recorded`: a replaced line.
- No decider changes: `laneArmRowRefusal`, `decideLaneArmPost`, `decideLaneArmCoordLive`, `decideSwitchItemAct`,
  `decideLaneArmStartLane` and `armLaneUnderConsentInTx` keep their signatures and bodies.

`routes.ts` is 0 net. `store.ts` grows by `laneRecordCount` (about 5 lines) plus a replaced line; the U1 budget above
counts it. Nothing here is "0 net" in `store.ts`.

- [ ] **Step 1:** Failing tests (`server/test/lane-record-count.test.ts`):
  - `laneRecordCount('flows-engine')` answers the Flows count, `laneRecordCount('stall-unattended')` the episode
    table's digest count, and another lane 0; a throwing reader answers `ok: false`;
  - `laneArmRowRefusal` for `stall-unattended`, fed `coord.laneRecordCount('stall-unattended')` from a real store,
    answers `shadow-record-short` while the table holds fewer than 20 digests from 3 programmes over 3 days, whatever
    the Flows count. Through the door the gate answers `lane-gated` first until U5; U5-2 adds the door case once the
    gate is lifted;
  - `flows-engine` keeps its own count and floor at every door;
  - a census over the five doors and the thunk: each enclosing function's source, read through `sourceOfSymbol`, names
    `laneRecordCount` and does not name `flowShadowSends`.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with U1-2's floor entry now enforced.
- [ ] **Step 5:** Commit `feat(lane-arm): the record floor reads a count per lane`.

**Tests that change:** none of the thirteen files that pass `recorded` to a decider today (`lane-arm-record-floor`,
`lane-arm-start-lane`, `continuity-quiz-unattended`, `switch-item`, `lane-arm-parity`, `lane-arm-route`,
`single-definition/overlord-autostart-census`, `overlord-research-lane-arm`, `overlord-autostart-shadow`,
`single-definition/overlord-consent-census`, `overlord-autostart-from-below`, `overlord-autostart-verdict`,
`overlordAutoStartCases.ts`) changes for this task, because the deciders keep `recorded` as data. The build greps for
a test that stubs `flowShadowSends` on a fake store at one of the five doors; each such stub becomes a
`laneRecordCount` stub, moved and listed in the PR body. The one re-key of this wave is U1-2's
`lane-arm-record-floor` case.

**Mutants:** a `flowShadowSends()` call put back at one door (the census reds it); `laneRecordCount` answering the
Flows count for `stall-unattended` (the second case reds it).

### Task U1-7: the lane, the seam and the wiring

**Files:**
- Create `server/src/coord/unattendedLane.ts` (L4, C5).
- Modify `server/src/coord/ports.ts`: `WatcherCoordMember` gains exactly the `WorkMapFactsCoordPort` members it lacks
  (`programmeWorkRuns`, `linkingOf`, and any other U0-2 named), and the unattended store's delegates and
  `laneRecordCount` the lane calls. A port census that lists the members moves with them.
- Modify `server/src/watch.ts`:
  - `stallPass` creates one `UnattendedJudged` per pass:
    - `runs`: run id to `{ input: StallInput; row: StallRunRow }`. `judgeStall` sets one entry per run of its
      subject's `runs` list, `primary` included, each with the worker's one `input` and that run's own `row`;
    - `sessions`: session id to `StallSessionInput`;
  - each judge fills them after building its input: `judgeStall` with its `input` (after `producedPass`) and its `si`,
    `judgeStallCoordinator` and `judgeStallOrphan` with their `si`;
  - **the fill** (spec §6.1): `judgeStallOrphan`'s inline `si` literal moves into one module-level function,
    `registrySessionInput(…)`, never a `FleetWatcher` method, and `judgeStallOrphan` calls it. Before the registry-row
    loop, the pass reads the bound coordinators once (`activeBoundProgrammesOf`). In the loop, for a row that is one of
    them with no `sessions` entry, it builds the row's input through `registrySessionInput` (identity, live pane, marker,
    live read, mail read, each as `judgeStallOrphan` reads them) and records it, then calls `judgeStallOrphan` as
    today. The fill applies no verdict and calls nothing of the orphan arm; a row with no live pane, no readable
    identity or no readable mail gets no entry;
  - after the three loops, one call to `unattendedPass(deps, store, judged, { paused, arming, now, gapMs:
    STALL_CLOCK_GAP_MS, verdicts })` in its own `catch`. `STALL_CLOCK_GAP_MS` stays module-local and is handed over as
    an argument; `verdicts` is `verdictsReadOf(this.runVerdicts.all())`;
  - before each of the two candidate returns, the `catch` of a throwing `stallCandidates()` and the `!candidates.ok`
    return, one call to `unattendedCountOnly(store, why, now)`. The `arming.disabled` return makes no call.

- [ ] **Step 1:** The lane's subjects are the union of `activeBoundProgrammesOf` and `openUnattendedPrograms()` (spec
  §3.6). Per subject it reads:
  - the programme row (`programmeRowOf`), for Table 3's state rows and the coordinator, the state first;
  - the plan view and facts (`readPlanView`, `workMapFactsOf`), with `deps.plan` (none: unmeasured `no-plan-store`);
  - each open run's facts by Table 2: a worker run from `judged.runs` (its `row` for state and dispatch time, its
    `input.w2.mark` for `producedAt`) and its worker's primary run's tip through `runTipSeenAt`; an in-place run
    (`actsOnClaimant`) from the claimant's `judged.sessions` entry, with tip and dispatch unmeasured;
  - the coordinator's judged input from `judged.sessions` (none: `coordinator-unmeasured`);
  - `liveProgrammeBlocksOf`, the cap through `dispatch.ts#capsMeasured` (the reading dispatch refuses on), the
    generation machine's renewal reading, what the operator owes (spec §3.8), and the row's reading
    (`laneArmRowViewOf` with its gate).
  Any read that fails answers `unmeasured` for that programme, warned once per pass. A `dispatched` or `working` worker
  run with no `runs` entry is unmeasured (`no-judged-input`).
- [ ] **Step 2:** It applies `episodeSteps` and `judgeUnattendedProgramme` through the store. Then it builds the due
  rungs, `unattendedDigest` per coordinator, and in one transaction per digest marks the covered episodes'
  `rNAt`.
  - In shadow it then writes one record-only feed line per digest, `notify(…, 'record-only', { dedupeKey:
    '<the digest subject>', lane: 'stall unattended' })`, guarded by `hasNotice`, as `producedLane.ts` does.
  - An episode ended by progress within 30 minutes of a shadow r1 writes the "moved anyway" line.
  - While the row's gate stands (all of U1), every rung records `delivery: shadow`, whatever the stored choice reads.
- [ ] **Step 3:** The gap rule. For a programme whose stored `lastJudgedAt` is more than 24 hours old, the pass ends
  its open episodes `gap` first. For one whose `lastJudgedAt` is null or older than `gapMs`, the pass judges and stamps
  but does no rung.
- [ ] **Step 4:** The gate of U1-1 goes green, every case and every table assertion; C14 still passes as an expected
  failure. The fill's characterisation case stays green, unchanged.
- [ ] **Step 5:** Commit `feat(stall): the unattended lane records in shadow (D-9589, D-9590)`.

**Pins that move:** the watcher port's member list, where a census lists it. `watch.ts` grows about 30 net lines,
inside its 40, and its `FleetWatcher` method count does not move; the build measures both before the push.

**Mutants:** the fill removed (C22 reds); the runs map keyed by session, each run reading the primary's `row` (C23
reds); the count-only call removed from either candidate return (C4's third arm reds, once per return); a count-only
call added before the `arming.disabled` return (the disabled case of U1-8 reds); the subjects' open-episode half
dropped (C3a to C3e red).

### Task U1-8: the negatives' guards and the mutations

**Files:** Test create `server/test/stall-unattended-census.test.ts`.

- [ ] **Step 1:** An import census on `unattendedLane.ts` and `unattended.ts`, read through the scan parser's import
  list. Neither imports a dispatch, exec, tmux, `sendPrompt`, plan-write or call-record-write module, nor a scheduler.
  Neither file's source calls `setTimeout` or `setInterval`.
- [ ] **Step 2:** A behavioural case: with `stall-watch-disabled` standing, a sweep writes no programme row and no line,
  and no count rises.
- [ ] **Step 3:** Run the mutants, one at a time, by the global "How a mutant runs" practice (never `mutation-run.py`,
  which mutates Python only), over `unattended.ts`, `unattendedLane.ts`, `unattendedStore.ts`, the four readers of
  U1-3 (`liveProgrammeBlocksOf`, `activeBoundProgrammesOf`, `stallSelfNoticeAt`, `runTipSeenAt`), `laneRecordCount`,
  the fill and the vocabulary rows. Required kills:
  - **the census guards:** a forbidden import (a dispatch module) added to `unattendedLane.ts` reds Step 1; a
    `setTimeout` call added reds Step 1;
  - **holds:** each programme-wide hold removed, the programme state rows included;
  - **suspensions:** each of the nine removed: busy, dialog, queued mail, coordinator unmeasured, moving, cap-full,
    limit, renewing, block;
  - **the moving suspension:** made to end the episode `held:moving` again (C20 and C21 red); made to add to
    `blockSuspendedMs` (the ceiling case reds);
  - **the grace:** a deferring suspension given it, and a blocking one losing it;
  - **the ceiling:** removed, and moved off 24 hours;
  - **§4.1's ends:** the not-ready ending dropped (C25), applied on an `unmeasured` reading, and the gap ending dropped
    (C26);
  - **moving terms:** a run read as moving by its state word, by a reply, by a re-advance and by the r1 floor, each a
    mutant of its own; an in-place run read as `still` instead of unmeasured (C24);
  - **scope:** a `wait:`, an item and a run-scoped block each read as programme-wide;
  - **a programme block made to end the episode;**
  - **never-counts events:** each made to end or restart an episode: handover note, ack, renewal ask, thread note,
    timer, same-session rebind, another run's event;
  - **phases:** the carried-out check dropped; the empty-phase skip dropped; a carried-only phase counted as empty;
  - **eligibility:** each filter dropped, failed retry included;
  - **rungs:** the rung mark's compare-and-set dropped; the 30-minute threshold moved; the notice clearance dropped;
  - **the digest:** its order reversed, its count off by one, and a covered episode left unmarked;
  - **unmeasured:** folded to "not ready", and the count-only pass made to open or end an episode;
  - **the switch:** the row read as Live under doubt; the row's gate words dropped (U1-2's gate case reds); the lane
    recording a rung `live` while the row is gated (a gate case with the row stored Live reds);
    `laneRecordCount` handing the Flows count to the new row; the floor counting marks, not digests;
  - **the seam:** the fill removed (C22); the runs map keyed by session (C23); the subjects' open-episode half dropped
    (C3a to C3e);
  - **placement:** the lane's call moved before the `stall-watch-disabled` return; a count-only call removed from
    either candidate return; the gap rule dropped.
  The mutants U1-2, U1-3, U1-5 and U1-6 name are run here too. List every mutant and its result in the PR body. A
  survivor gets a test or a recorded equivalence argument.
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
**Mutants** (by the global practice): each new pin, by deleting the sentence it pins and seeing it red.

## Wave U3: layer 1 on every resume path

**Builds:** Table 7's two code rows: the renewal first prompt's four parts and the compact text (spec §5.3). The
revive kickoff (`programResumeKickoff`) is not changed: it is pinned byte for byte by `resume-reclaim-l0.test.ts` and
`coord-kickoff.test.ts`, and `references/resume.md` §4 calls its last two sentences "the load-bearing half".
**Depends on:** U2.

### Task U3-1: the renewal first prompt and the compact text

**Files:**
- `shared/injected-prompts.mjs`: a new `exact` row, `coordinator-renewal-first-prompt`. The shared
  `renewal-first-prompt` row is unchanged.
- `shared/injected-prompts.d.mts`: the new key appended to the hand-written `INJECTED_PROMPT_KEYS` tuple. Without it,
  `Extract<InjectedPromptKey, …>` in `sessionHost.ts#RenewalPrompt` is `never` for the new key.
- `server/src/continuity/sessionHost.ts`: `RenewalPrompt` widened to the new key.
- `server/src/continuity/renewalWiring.ts`: `send` types the new row's text for that key.
- `server/src/continuity/renewalFeed.ts#FIRST_PROMPT_OF_ROLE`: the coordinator entry points at the new row.
- `shared/fleetRoles.ts`: the coordinator's `compactText` (its `COORDINATOR_KEEPS`), written as a thing to keep,
  inside its 600-character cap.
- `ccd/lib/launch-profiles.json`: its projection, the coordinator's `compactText` entry.

- [ ] **Step 1:** Failing tests:
  - Drive `renewalWiring`'s `send` with a fake tmux. For the coordinator's key the typed text is the new row's text,
    and it carries the check. For a worker's key the typed text is the shared row's, unchanged. The test reads the
    typed text, never the table.
  - The compact text carries the check, stays at most 600 characters, and has no quote character.
- [ ] **Step 2:** Red. **Step 3:** Implement.
- [ ] **Step 4:** Green, with these pins in the same commit, each **moved** with its row (none re-keyed):
  - `single-definition/injected-prompts.test.ts` and `injected-prompts-characterization.test.ts`: one row each;
  - `continuity-ccd-session-host.test.ts`: one case for the new key;
  - `continuity-renewal-acts.test.ts`: its assertions that the coordinator's first prompt is `renewal-first-prompt`
    (about ten lines) read the new key for the coordinator; the other roles' assertions are unchanged;
  - `sim/firstPromptSets.ts`: its expected key by role gains the coordinator's (today
    `role === 'overlord' ? 'overlord-first-prompt' : 'renewal-first-prompt'`), and its mutants with it;
  - `sim/vocabularySets.ts`: its exact key list gains `coordinator-renewal-first-prompt`;
  - `launch-profiles-file.test.ts`: the projection's `compactText` for the coordinator.
  Not moved: `resume-reclaim-l0.test.ts`, `coord-kickoff.test.ts` and `references/resume.md` §4, because the revive
  kickoff does not change.
- [ ] **Step 5:** Commit `feat(continuity): a resumed coordinator owes the turn-close check`.

**Mutants** (by the global practice):
- the sentence removed from the new row, and from the compact text: each reds its pin;
- `send` typing the shared row for the coordinator reds the typed-text case;
- the sentence added to a worker's prompt reds the worker case;
- the new key dropped from `INJECTED_PROMPT_KEYS` reds the typecheck (`ccrc test -- npx tsc --noEmit`), recorded as
  the kill.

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
**Mutants** (by the global practice): the programme check at the door; the defer applied to every ticket; the lapse
ignored.

## Wave U5: live delivery

**Builds:** spec §6.2's Live column and §6.3.
**Depends on:** U1 and U2 merged (the mail points at `references/turn-close.md`), and Q2 answered.

### Task U5-1: C14, red first

**Files:** Test modify `server/test/stall-unattended-gate.test.ts`.

- [ ] **Step 1:** Remove C14's `it.fails` marker (U1-1 wrote the case). Add Live cases for C19's digest, mailed as one.
- [ ] **Step 2:** Run them red against U1's shadow-only lane: by behaviour, since the lane exists, the row is gated and
  nothing is sent.
- [ ] **Step 3:** Commit `test(stall): live delivery of the unattended digest, red first`.

### Task U5-2: the gate lifted; r1 and r2 digest mail, r3 push

**Files:**
- `shared/lane-arm.ts`: the `stall-unattended` row's gate words removed, in the same commit as delivery, so the row
  can be stored Live (behind its floor) only once delivery exists.
- `server/src/coord/unattended.ts` and `server/src/coord/unattendedLane.ts`.
- `server/src/watch.ts`: `pushNewMail`'s record-only predicates gain the `unattended:` prefix, about 2 net lines.
- `server/test/stall-vocabulary.test.ts`: the prefix joins its rule that no class prefix starts another. It moves with
  the prefix, not re-keyed.

- [ ] **Step 1:** Failing tests, with the row Live:
  - the door: with the gate lifted, storing the row Live through the lane-arm door is refused `shadow-record-short`
    below the floor and accepted at it; U1-2's gate case is re-keyed to "not gated" in this commit;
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

**Mutants** (by the global practice):
- the row's Live reading;
- the gate left in place (C14 reds);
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
  from the first merge and its gate until the delivery wave, and it is not a `StallArm`.
  - **Against:** the stall watch's level ladder and `stall-watch-w2-live`, which arm `coord-ball`'s mail rungs
    (coordinator-autonomy spec §8.3).
  - **Why:** it must stay shadow even where the existing rungs are already live, and the Shadow lanes card is the
    existing owner of one switch per shadow lane (`stall-produced` is the precedent). An arm would ripple through
    `stall.ts`'s total records, the arm census and the practice triggers.
  - **Meanwhile:** the ladder and the markers keep their meaning for every other arm, and r3's operator push still needs
    effective escalation.
