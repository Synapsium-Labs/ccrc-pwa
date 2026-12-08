# Programme limits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Every task is red first, then green (superpowers:test-driven-development).

**Goal:** the server enforces four rules on every planned programme: review rounds (soft 3, hard 5), follow-up
placement (no review leftover outside the plan), parallel epics (3 in flight) and idle runs (warn 5 days, abandon 7).
All of them ship in shadow.

**Architecture:**
- **L0.** One kernel file (`shared/programme-limits.ts`) holds the types, defaults, ranges and refusal words.
- **L1.** One decider file (`server/src/coord/programmeLimits.ts`) holds every verdict as a pure function. The lane's
  E6 verdict lives in `runClose.ts` beside its siblings.
- **Store.** One migration adds the limits record, the mode setting, the shadow journal, `plan_tickets.fromRun`,
  `review_cap.extensions`, `run_close_settings.idle` and the idle warnings table. A new `programmeLimitsStore.ts`
  holds the SQL, with one-line `CoordStore` delegates.
- **Doors.** Each existing door (review open, `runs review-rounds`, ticket-add, plan put, the `runs open` plan gate,
  the run-close lane) asks its decider. When the mode reads `on`, it refuses. When the mode reads `shadow`, it
  records "would refuse" and behaves as today.
- **Operator.** Two new session-only operator doors write the limits and the mode.
- **Console.** The PWA gets a Limits panel and a mode control.

**Tech Stack:** TypeScript, Fastify, `node:sqlite` (server); bash (`ccd/ccrc-api`); React, `@ccrc/ui`, vitest + jsdom
(PWA).

**Spec:** `docs/superpowers/specs/2026-12-07-programme-limits-design.md` (approved 2026-12-07). Read it with this plan.
Anchors below are symbols on `origin/main` at `995a87a78e`; re-ground each by its symbol before editing, as the
repository's CLAUDE.md requires (cite `file#symbol`, never a line).

## Global Constraints

- The repository is **public**: no private names, hosts, paths or ticket ids in code, tests, commits or the PR.
- Defaults are verbatim from the spec: `reviewSoft` 3, `reviewHard` 5, `parallelEpics` 3, `idleWarnDays` 5,
  `idleCloseDays` 7.
- Allowed ranges: `reviewSoft` 1 to `reviewHard`; `reviewHard` `reviewSoft` to 10; `parallelEpics` 1 to 10;
  `idleWarnDays` 1 to `idleCloseDays` − 1; `idleCloseDays` 2 to 30.
- Mode: `off`, `shadow` or `on`. The default is `shadow`. A row that cannot be read, or an unknown token, reads
  `shadow`. Nothing ever reads `on` by accident.
- **Mode `off`** is today's behaviour exactly, with nothing recorded. **`shadow`** is today's behaviour plus a "would
  refuse" record. **`on`** is the new behaviour.
- New refusal words, exactly:
  - `review-ceiling`
  - `review-extension-needed`
  - `review-lift-retired` (the operator's lift while the mode is `on`)
  - `follow-up-needs-run`
  - `follow-up-epic`
  - `epic-parallel-limit`
- The idle close detail is `expired:idle`. The idle warning subject prefix is `run idle:`.
- Rings (CLAUDE.md): L0 `shared/` imports nothing. L1 deciders do no I/O. Decide in L1, act in L4. Every fact has one
  writer. New code goes in new modules, because `routes.ts`, `store.ts` and `schema.ts` are growth-checked.
- Migration slot: the next is 168. Re-measure it with
  `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'` before committing, and
  again at merge. The migration may only add tables, or nullable or defaulted columns.
- Tests: from `server/` or `pwa/`, run `./node_modules/.bin/vitest run test/<file>`. Never run bare `npx vitest`.
  Run the typecheck with `./node_modules/.bin/tsc --noEmit -p .` in each package.

## Review Focus

- **A retried, idempotent open** of a review run or a work run is never refused by a new check: the `dup` arm answers
  first (Task 4, Task 6).
- **Lowering a limit below where a programme already stands:**
  - `reviewHard` below a run's current rounds refuses the next open with `review-ceiling` and touches nothing else.
  - `parallelEpics` below the epics in flight leaves every open run untouched and refuses only a new epic (Task 4,
    Task 6).
- **An unreadable mode or limits row** reads `shadow` and the defaults. It never refuses, and the door still answers
  (Task 2).
- **`fromRun` naming a review run, a closed work run, or another programme's run** is refused
  `follow-up-needs-run`, with a detail saying which. A closed work run of the same programme is allowed: findings are
  often filed at landing (Task 5).
- **After a server restart** the worker-turn board is empty. E6 must read "not measured" and hold that pass. It must
  not treat the turn as idle and close (Task 8).

---

### Task 1: The kernel and the deciders

**Files:**
- Create: `shared/programme-limits.ts`
- Create: `server/src/coord/programmeLimits.ts`
- Test: `server/test/programme-limits-policy.test.ts`

**Interfaces:**
- Produces (L0, `shared/programme-limits.ts`):
  - `type LimitsMode = 'off' | 'shadow' | 'on'`, `LIMITS_MODES`, `limitsModeOf(raw: unknown): LimitsMode` (anything
    unknown reads `'shadow'`).
  - `interface ProgrammeLimits { reviewSoft: number; reviewHard: number; parallelEpics: number; idleWarnDays: number; idleCloseDays: number }`
  - `DEFAULT_LIMITS: ProgrammeLimits`
  - `LIMIT_REFUSALS = { reviewCeiling: 'review-ceiling', reviewExtensionNeeded: 'review-extension-needed', reviewLiftRetired: 'review-lift-retired', followUpNeedsRun: 'follow-up-needs-run', followUpEpic: 'follow-up-epic', epicParallelLimit: 'epic-parallel-limit' } as const`,
    and `type LimitRefusal`.
  - `interface LimitWould { program: string; door: 'review-open' | 'review-extend' | 'ticket-add' | 'plan-put' | 'run-open'; code: LimitRefusal; subject: string; at: number }`
- Produces (L1, `server/src/coord/programmeLimits.ts`):
  - `limitsOf(row: Partial<ProgrammeLimits> | null): ProgrammeLimits`: missing fields take the defaults.
  - `parseLimits(body: unknown): { ok: true; limits: ProgrammeLimits } | { ok: false; detail: string }`. The body has
    exactly the five keys, each a safe integer within its range.
  - `reviewOpenVerdict(i: { rounds: number; extensions: number; limits: ProgrammeLimits }): { ok: true } | { ok: false; refused: 'review-ceiling' | 'review-extension-needed' }`.
    The round being opened is `n = rounds + 1`. It is ok when `n ≤ reviewSoft`. It is `review-ceiling` when
    `n > reviewHard`. Otherwise it is ok only when `extensions ≥ n − reviewSoft`, else `review-extension-needed`.
  - `reviewExtendVerdict(i: same): { ok: true; extensionsAfter: number } | { ok: false; refused: 'cap-not-reached' | 'review-ceiling' }`.
    `n = rounds + 1`. It is `cap-not-reached` when `n ≤ reviewSoft` or `extensions ≥ n − reviewSoft`. It is
    `review-ceiling` when `n > reviewHard`. Otherwise `extensionsAfter = extensions + 1`.
  - `followUpVerdict(i: { slug: string; fromRun: { program: string; kind: 'work' | 'review'; epicId: number | null } | null | 'absent'; namedEpic: { id: number; program: string | null; state: EpicState } | null }): { ok: true; epicId: number } | { ok: false; refused: 'follow-up-needs-run' | 'follow-up-epic'; detail: string }`.
    `'absent'` means no `fromRun` was sent, and `null` means the run was not found. Both are needs-run, as are a review
    run and a run of another programme. With no `namedEpic` it uses `fromRun.epicId`, and a null there is
    needs-run with the detail "the run has no epic; name one". A named epic is refused `follow-up-epic` when its
    programme is null (Upkeep) or another programme's, or when its state is `'dropped'`.
  - `epicParallelVerdict(i: { epicId: number; inFlight: readonly number[]; limit: number }): { ok: true } | { ok: false; refused: 'epic-parallel-limit'; inFlight: readonly number[] }`.
    It is ok when `epicId` is already in flight or `inFlight.length < limit`.
  - `modeActs(mode: LimitsMode): { refuse: boolean; record: boolean }`: off gives `{false,false}`, shadow
    `{false,true}`, on `{true,true}`.

- [ ] **Step 1: Write the failing table tests** in `programme-limits-policy.test.ts`:
  - `reviewOpenVerdict`, with soft 3 and hard 5. Rounds 0..2 are ok. Rounds 3 and 4 are extension-needed with 0
    extensions. Round 3 with 1 extension is ok. Round 4 needs 2 extensions. Round 5 is `review-ceiling` even with 9
    extensions.
  - `reviewExtendVerdict`:
    - rounds 2 gives cap-not-reached;
    - rounds 3 with ext 0 gives `{ok, extensionsAfter:1}`;
    - rounds 3 with ext 1 gives cap-not-reached;
    - rounds 4 with ext 1 gives `{ok, 2}`;
    - rounds 5 gives review-ceiling.
  - `followUpVerdict`:
    - `'absent'`, `null`, a review run, and another programme's run are each needs-run;
    - the default placement takes the run's epic;
    - a null run epic with no epic named is needs-run;
    - a named epic of the same programme is ok;
    - an Upkeep, foreign or dropped epic is `follow-up-epic`;
    - a named `done` epic is ok.
  - `epicParallelVerdict`: limit 3 with 2 in flight is ok. With 3 in flight, a new epic is refused and its `inFlight`
    is echoed, while a member epic is ok. Limit 1 with 0 in flight is ok.
  - `parseLimits`: the defaults pass. Each of these fails: `reviewSoft` 0, `reviewSoft` 6 with `reviewHard` 5,
    `reviewHard` 11, `idleWarnDays` equal to `idleCloseDays`, `idleCloseDays` 31, an extra key, a missing key, 2.5,
    and `"3"`.
  - `limitsModeOf('on') === 'on'`, `limitsModeOf('bogus') === 'shadow'`, `limitsModeOf(undefined) === 'shadow'`.
  - `modeActs` for all three modes.
- [ ] **Step 2: Run it and see it fail.** Run `cd server && ./node_modules/.bin/vitest run test/programme-limits-policy.test.ts`;
  it fails with "Cannot find module".
- [ ] **Step 3: Implement both files** to the interfaces above. `EpicState` is imported from `shared/plan.ts`.
- [ ] **Step 4: Run the tests and the typecheck.** Run the same vitest command and
  `./node_modules/.bin/tsc --noEmit -p .`; both pass.
- [ ] **Step 5: Commit.** `feat(limits): the programme-limits kernel and pure deciders`

### Task 2: Storage, the mode and the operator doors

**Files:**
- Modify: `server/src/coord/schema.ts` (`MIGRATIONS`, new slot)
- Create: `server/src/coord/programmeLimitsStore.ts`
- Modify: `server/src/coord/store.ts` (delegates only)
- Modify: `server/src/coord/invariants.ts` (table ownership)
- Create: `server/src/coord/programmeLimitsRoutes.ts`; register it where `registerReviewRoundsRoute` is registered
- Modify: `shared/switches.ts` (a `programme-limits-choice` row), `server/src/coord/overlordBoardRead.ts` (its board row)
- Modify: `ccd/ccrc-api` (a `limits.show` row)
- Test: `server/test/programme-limits-store.test.ts`, `server/test/programme-limits-routes.test.ts`;
  update `server/test/switches.test.ts`, `server/test/overlord-board.test.ts`, `server/test/sim/overlordBoardSets.ts`
  and the `ccrc-api` table test

**Interfaces:**
- Consumes: Task 1's types, `limitsOf`, `parseLimits` and `limitsModeOf`.
- The migration (one slot) adds:
  - `programme_limits (program TEXT PRIMARY KEY, reviewSoft INTEGER, reviewHard INTEGER, parallelEpics INTEGER, idleWarnDays INTEGER, idleCloseDays INTEGER, updatedAt INTEGER NOT NULL, updatedBy TEXT NOT NULL)`;
  - `programme_limits_settings (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT NOT NULL DEFAULT 'shadow', updatedAt INTEGER NOT NULL DEFAULT 0)`,
    seeded with `INSERT OR IGNORE (1,'shadow',0)`;
  - `programme_limit_would (program TEXT NOT NULL, door TEXT NOT NULL, code TEXT NOT NULL, subject TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(program, door, code, subject))`;
  - `ALTER TABLE plan_tickets ADD COLUMN fromRun INTEGER`;
  - `ALTER TABLE review_cap ADD COLUMN extensions INTEGER NOT NULL DEFAULT 0`;
  - `ALTER TABLE run_close_settings ADD COLUMN idle TEXT NOT NULL DEFAULT 'shadow'`;
  - `run_close_idle_warnings (runId INTEGER PRIMARY KEY, stretchFrom INTEGER NOT NULL, warnedAt INTEGER NOT NULL, deliveryId INTEGER)`.

  Each table's header comment names its one writer.
- Produces (`CoordStore` delegates to `programmeLimitsStore.ts`):
  - `programmeLimits(program: string): ProgrammeLimits`: it reads through `limitsOf`, and a read failure gives the
    defaults.
  - `setProgrammeLimits(program, limits: ProgrammeLimits, by: string, now: number): void`
  - `limitsMode(): LimitsMode`: a read failure gives `'shadow'`.
  - `setLimitsMode(mode: LimitsMode, now: number): void`
  - `recordLimitWould(w: LimitWould): void`: upserts the `at`.
  - `limitWouldCounts(program: string, sinceMs: number): Record<LimitRefusal, number>`
- Produces (doors, all in `programmeLimitsRoutes.ts`):
  - `GET /api/programmes/:slug/limits` answers `{ ok: true, limits, mode, isDefault, wouldLast7d }`. It is readable
    with the box token or a session.
  - `POST /api/programmes/:slug/limits` takes a body of exactly the five keys. It is **operator only**: refused unless
    `cfg.authEnabled && sessionAuth(req).reason === 'session'`, never with the box token. The audit actor is
    `deviceActor(...)`, the same as `POST /api/coord/run-close`. It writes one record-only feed row titled
    `programme limits changed`.
  - `GET /api/coord/programme-limits` and `POST /api/coord/programme-limits`, with a body `{ choice }`. The POST is
    operator only on the same rule and writes a feed row titled `programme limits mode changed`.
  - `ccd/ccrc-api`: `[limits.show]='GET|/api/programmes/{id}/limits|no|'`. No verb is added for the two writes.

- [ ] **Step 1: Write the failing store tests:**
  - a fresh database reads the defaults and `shadow`;
  - a set then read round-trips;
  - a corrupt mode token reads `shadow`;
  - `recordLimitWould` twice with the same key keeps one row with the newer `at`;
  - the counts are bounded by `sinceMs`;
  - after the migration, `plan_tickets.fromRun`, `review_cap.extensions` and `run_close_settings.idle` exist with their
    defaults.
- [ ] **Step 2: Write the failing route tests**, using `run-close-switch.test.ts`'s rig pattern:
  - a POST of the limits with the box token gives 403;
  - a POST with a session and auth on gives 200, and the next GET reflects it;
  - a POST with auth off refuses `sign-in-unarmed`;
  - an out-of-range body gives 400 `bad-request` naming the field;
  - a GET with the box token gives 200;
  - the mode POST follows the same gate, and `choice: 'bogus'` gives 400;
  - each change writes exactly one feed row.
- [ ] **Step 3: Run both and see them fail.**
- [ ] **Step 4: Implement** the migration, the store module, the delegates, the routes, the switch row (`storage: { setting: 'programme_limits_settings.choice' }, default: 'shadow', writer: 'POST /api/coord/programme-limits'`),
  the board row and the `ccrc-api` row. Update the pinned switch, board and ccrc-api tests to list them.
- [ ] **Step 5: Run** the two new files, `switches.test.ts`, `overlord-board.test.ts`, the ccrc-api tests and `tsc`.
  All pass.
- [ ] **Step 6: Commit.** `feat(limits): limits record, mode and the operator's doors`

### Task 3: Register the refusal words

**Files:**
- Modify: `shared/api.ts` (`RunRefuseCode`, `RUN_REFUSE_CODE_MAP`), `shared/refusal.ts` (`OpenRunConflict`,
  `RUN_REFUSAL_STATUS`, `REVIEW_ROUNDS_REFUSALS` and its status map, the plan refusal status map),
  `shared/plan.ts` (`PLAN_REFUSALS`), `server/src/coord/openRun.ts` (`OpenRunConflictCode`),
  `server/src/coord/store.ts` (the `OpenRunResult` union)
- Modify: `pwa/src/lib/refusalWords.ts` (one plain sentence each)
- Test: the existing census tests: `server/test/coordinator-skill.test.ts`, `continuity-timers-vocab.test.ts`,
  `collect-lane-l0.test.ts`, `mail-routes.test.ts` (kebab-word census), and the PWA refusal-words test

**Interfaces:**
- Statuses:
  - `review-ceiling`, `review-extension-needed` and `epic-parallel-limit` are 409 on `POST /api/runs`.
  - `review-ceiling` is also 409 on `runs review-rounds`.
  - `review-lift-retired` is 409 on `POST /api/coord/review-cap`.
  - `follow-up-needs-run` is 400 and `follow-up-epic` is 409 on the plan doors.
- This task adds words only; no door returns them yet.

- [ ] **Step 1:** Run `git grep -n "isRunRefuseCode\|RUN_REFUSAL_STATUS\|PLAN_REFUSALS" origin/main -- server/test pwa/test`
  to list every census, then run them. They pass before the change.
- [ ] **Step 2:** Add the words to every registry above. So that `coordinator-skill.test.ts` (every run refusal code is
  named in the skill) stays green, add one stub row for each new run code to the refusal table in
  `wave-lifecycle-4-advance.md`. Each row reads "see Task 9" in substance, as a single plain sentence. Task 9 writes
  them in full. Run the censuses; all pass.
- [ ] **Step 3:** Run `tsc` in `server/` and `pwa/`; both pass.
- [ ] **Step 4: Commit.** `feat(limits): register the six refusal words`

### Task 4: Review rounds

**Files:**
- Modify: `server/src/coord/store.ts` (`openRun`, the review block that refuses `cap-review-rounds`)
- Modify: `server/src/coord/reviewCapStore.ts` (`liftReviewCapByCoordinator`), `server/src/coord/reviewRoundsRoute.ts`
- Modify: `server/src/coord/routes.ts` (the `cap-review-rounds` arm that raises the ask; `POST /api/coord/review-cap`)
- Modify: `server/src/coord/reviewcap.ts` (`reviewCapStatus` carries `hard` and `extensions` when the mode is `on`)
- Test: `server/test/review-limits.test.ts` (new); update `review-cap-store.test.ts`, `review-rounds-route.test.ts`
  and `run-routes.test.ts` only where the mode is `on`

**Interfaces:**
- Consumes: `reviewOpenVerdict`, `reviewExtendVerdict`, `modeActs`, `programmeLimits(program)`, `limitsMode()`,
  `recordLimitWould`.
- The work run's programme is read with `SELECT program FROM runs WHERE id = ?` (the review's `reviews` id), inside the
  same transaction.
- Behaviour by mode:
  - `off`: unchanged.
  - `shadow`: unchanged, plus `recordLimitWould({door:'review-open'|'review-extend', code, subject: String(workRunId), …})`
    whenever the new verdict would refuse where today's does not.
  - `on`:
    - Open uses only `reviewOpenVerdict` with `review_cap.extensions`. `granted` and `liftedAt` are ignored, and no
      ask is raised.
    - `runs review-rounds` uses `reviewExtendVerdict` and writes `extensions = extensionsAfter`. It keeps the journal
      row in `review_cap_lifts`, with `capBefore` and `capAfter` set to `reviewSoft + extensions` before and after.
    - `POST /api/coord/review-cap` refuses `review-lift-retired`.
- `ReviewCapStatus` gains optional `hard: number` and `extensions: number`, present only when the mode is `on`.

- [ ] **Step 1: Write the failing tests** in `review-limits.test.ts`, building on `review-cap-store.test.ts`'s
  `workRun` and `round` helpers. With the mode `on` and the defaults:
  - rounds 1 to 3 open;
  - round 4 is refused `review-extension-needed`;
  - after one extension round 4 opens and round 5 is refused `review-extension-needed`;
  - after a second extension round 5 opens;
  - a third extension is `review-ceiling`;
  - round 6 is `review-ceiling`;
  - no operator ask is raised at any point (assert `raiseReviewCapAsk` wrote nothing);
  - the operator lift route gives 409 `review-lift-retired`;
  - with the programme's limits set to soft 2 and hard 2, round 3 is `review-ceiling`;
  - with `reviewHard` lowered to 3 on a run at 4 rounds, the next open is `review-ceiling`;
  - a run with a legacy `granted = 30` and the mode `on` is still capped at 5;
  - a retried open of an already-open review run answers the dup, not a refusal.

  With the mode `shadow`:
  - round 4 is refused `cap-review-rounds` exactly as today;
  - a would-row `review-extension-needed` exists for the run;
  - a coordinator lift still grants 3.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement** the mode branch in the open block, the extend door and the operator lift route. Keep the
  `cap-review-rounds` arm intact for `off` and `shadow`.
- [ ] **Step 4: Run** the new file and the three existing cap test files. All pass with no edits to their `off` and
  `shadow` expectations.
- [ ] **Step 5: Commit.** `feat(limits): review rounds soft 3, hard 5`

### Task 5: Follow-up placement

**Files:**
- Modify: `shared/plan.ts` (`PlanTicketBody` gains optional `fromRun?: number`; `parsePlanTicketAdd`'s body gains
  optional `fromRun`, and its `epic` becomes optional when `kind === 'follow-up'` and `fromRun` is present)
- Modify: `server/src/coord/planPolicy.ts` (`parsePlanTicketAdd`; the put ticket validator's closed field list adds
  `fromRun`; `diffPlan` carries `fromRun` into the insert)
- Modify: `server/src/coord/planStore.ts` (`NewTicket` gains `fromRun: number | null`; `insertTicketInTx` writes it,
  and for a `follow-up` with `fromRun` reopens a `done` epic in the same transaction with the `reopenEpic` statement from
  `attachTicketInTx`; a new reader `runPlanFacts(db, runId): { program: string; kind: 'work' | 'review'; epicId: number | null } | null`;
  a new reader `epicFacts(db, epicId): { id; program: string | null; state: EpicState } | null`; both exposed on
  `PlanStorePort`)
- Modify: `server/src/coord/planRoutes.ts` (`plan ticket-add` and `plan put`)
- Test: `server/test/follow-up-placement.test.ts` (new), using `plan-routes.test.ts`'s `put`, `send` and `FIRST` helpers

**Interfaces:**
- Consumes: `followUpVerdict`, `modeActs`, `limitsMode()`, `recordLimitWould`.
- Ticket-add order: parse → resolve `fromRun` (`runPlanFacts`, or `'absent'`) and the named epic (`epicFacts` by key
  among **all** this programme's epics, plus the Upkeep and foreign cases by id when a key misses) →
  `followUpVerdict` → by mode: refuse (`on`), record and fall through to today's checks (`shadow`), or skip (`off`) →
  today's checks (`planCallerVerdict` against the resolved epic id, and so on) → insert with `fromRun`.
- In every mode, a follow-up with `fromRun` and no `epic` is placed in the run's epic. This is additive: today such a
  body is a `plan-bad-body`.
- `plan put`: only a new ticket of kind `follow-up` is checked. Its epic is the nesting epic, so only `fromRun` checks
  apply (the epic rules cannot fail there).

- [ ] **Step 1: Write the failing tests.** With the mode `on`:
  - a coordinator files `{kind:'follow-up', fromRun:<work run of e1>, key, title}` with no epic, and it lands in `e1`;
  - the same naming `epic:'e2'` lands in `e2`;
  - with no `fromRun` it gives 400 `follow-up-needs-run`;
  - a review run id gives `follow-up-needs-run` with a detail naming "review run";
  - another programme's run gives `follow-up-needs-run`;
  - a closed work run of the same programme is accepted;
  - a dropped epic, and an Upkeep epic named by key, give `follow-up-epic`;
  - `e1` set `done`, then a follow-up into it, leaves `e1` `active` and the ticket open;
  - a worker filing into its own run's epic is accepted, and into another epic is `not-plan-owner` as today;
  - a `plan put` adding a `follow-up` with a foreign `fromRun` gives `follow-up-needs-run`;
  - a `work` ticket with no `fromRun` is accepted unchanged.

  With the mode `shadow`, a follow-up with no `fromRun` but a named epic is accepted, and a would-row exists.
  With the mode `off`, nothing is recorded.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement** to the order above.
- [ ] **Step 4: Run** the new file, `plan-routes.test.ts`, `plan-policy.test.ts` and `tsc`. All pass.
- [ ] **Step 5: Commit.** `feat(limits): follow-ups land in an existing epic of their programme`

### Task 6: Parallel epics

**Files:**
- Modify: `server/src/coord/planRunFacts.ts` (`planFactsOf` gains `inFlight(): readonly number[]`)
- Modify: `server/src/coord/openRun.ts` (`OpenRunPlanFacts` gains `inFlight`, `parallelLimit: number` and
  `limitsMode: LimitsMode`; the `planGate`)
- Modify: `server/src/coord/planStore.ts` (a reader `epicsInFlight(db, program): number[]`)
- Modify: the `runs open` route, so a gate's would-record reaches `recordLimitWould`
- Test: `server/test/epic-parallel.test.ts` (new), using `plan-run-attach.test.ts`'s `world()`

**Interfaces:**
- `epicsInFlight` SQL:
  `SELECT DISTINCT t.epicId FROM runs r JOIN plan_tickets t ON t.id = r.ticketId WHERE r.program = ? AND r.kind = 'work' AND r.state NOT IN ('done','failed') AND t.putBackAt IS NULL`.
- In `planGate`, right after `epicId` is resolved (`openRun.ts#planGate`, after `epicForOpen`), call
  `epicParallelVerdict({ epicId, inFlight: p.inFlight(), limit: p.parallelLimit })`.
  - On a refusal with `on`, return `{ refused: 'epic-parallel-limit' }`. The route's detail lists the in-flight epic
    keys.
  - With `shadow`, append to the gate result's `would` list and continue. With `off`, ignore it.
- The gate result type gains an optional `would: readonly LimitWould[]`, which the route records after the open
  commits. A refused open records nothing extra.

- [ ] **Step 1: Write the failing tests.** With the mode `on` and limit 3, with runs open in `e1`, `e2` and `e3`:
  - a run in `e4` is refused `epic-parallel-limit`, and the detail names `e1`, `e2` and `e3`;
  - a second run in `e2` opens;
  - after `e3`'s run closes `failed`, `e4` opens;
  - a `started` ticket in `e5` with no open run does not count;
  - a retried open of an existing run answers the dup;
  - with the limit set to 1 while 3 are in flight, the open runs are untouched and a new run in `e1` opens;
  - a programme with no plan is never refused.

  With the mode `shadow`, `e4` opens and one would-row exists. With `off`, nothing is recorded.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the new file, `plan-run-attach.test.ts`, `open-run-preconditions.test.ts` and `tsc`. All pass.
- [ ] **Step 5: Commit.** `feat(limits): at most three epics in flight`

### Task 7: The E6 decider

**Files:**
- Modify: `shared/run-close.ts` (`RUN_CLOSE_GROUPS` gains `'idle'`; `RUN_CLOSE_WHY` gains `idle: 'idle'`)
- Modify: `server/src/coord/runClose.ts` (`RUN_CLOSE_ROWS` gains `'idle'`, and every `Record<RunCloseRow, …>` gains
  its entry: `RUN_CLOSE_ROW_SWITCH`, `RUN_CLOSE_ROW_GROUP`, `RUN_CLOSE_GRACE_MS` (0, since the day thresholds come from
  the limits), plus a new `idleVerdict`)
- Modify: `server/src/coord/runCloseSwitch.ts` (`runCloseGroupOfDetail` maps `expired:idle` to `'idle'`;
  `closedByGroup` gains `idle`)
- Test: `server/test/run-close-idle-policy.test.ts` (new); update `run-close-policy.test.ts` and
  `run-close-switch.test.ts` where they enumerate the groups

**Interfaces:**
- `idleVerdict(i: { state: string; lastMoveAt: number | null; openedAt: number; turn: 'running' | 'idle' | 'unmeasured'; warning: { stretchFrom: number; warnedAt: number } | null; limits: Pick<ProgrammeLimits,'idleWarnDays'|'idleCloseDays'>; armed: boolean }, nowMs: number): RunCloseVerdict`
  - The move is `m = lastMoveAt ?? openedAt`.
  - `state === 'merging'` gives `{kind:'wait'}`.
  - A `turn` of `'running'` gives `{kind:'hold', word:'turn-running'}`, and `'unmeasured'` gives
    `{kind:'hold', word:'unmeasured'}`.
  - When `now − m ≥ idleCloseDays` days, the verdict is `close` if armed, else `would-close`.
  - When `now − m ≥ idleWarnDays` days and there is no warning with `stretchFrom === m`, the verdict is `warn` if
    armed, else `would-warn`.
  - Otherwise it is `wait`.

- [ ] **Step 1: Write the failing table tests:**
  - merging waits;
  - a running turn holds;
  - an unmeasured turn holds;
  - at warn − 1 ms the verdict is wait;
  - at warn with no warning: warn when armed, would-warn in shadow;
  - at warn with a warning for the same stretch: wait;
  - at warn with a warning for an older stretch: warn;
  - at close − 1 ms the verdict is wait (when already warned);
  - at close: close when armed, would-close in shadow;
  - a null `lastMoveAt` falls back to `openedAt`.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement**, adding the `idle` entries to every row-keyed record. `tsc` finds any record that was
  missed.
- [ ] **Step 4: Run** the new file, the run-close policy and switch tests, and `tsc`. All pass.
- [ ] **Step 5: Commit.** `feat(limits): the idle row's decider`

### Task 8: E6 in the lane

**Files:**
- Modify: `server/src/coord/runCloseLane.ts` (`RunCloseLaneDeps` gains `workerTurn(runId: number): RunWorkerTurn | null | 'unmeasured'`;
  an `idleRows` step after `claimantGoneRows`; `candidateOf` skips its `live-session` hold and R6 for row `'idle'`;
  `stillStuck` gains an `'idle'` branch that re-reads the run's state (still open, not merging) and its `lastMoveAt`
  (unchanged since the verdict); warning and close words)
- Modify: `server/src/watch.ts` (`sweepRunClose`: wire `workerTurn` from the `WorkerSeenBoard`. An empty board after
  a restart, or a stall watch that is off, gives `'unmeasured'`. Also wire the lane's `claimantBusyAt` into the
  coordinator's turn reading for E6)
- Modify: `server/src/coord/store.ts` and the run-close store (`runCloseSetting`'s return type, `setRunCloseChoice`
  and `RUN_CLOSE_GROUP_FIELD` gain `idle`; idle warning read and write on `run_close_idle_warnings`)
- Modify: `server/src/coord/routes.ts` (the run-close door's choices object and its bad-request detail list `idle`)
- Test: `server/test/run-close-idle-lane.test.ts` (new), on `run-close-lane.test.ts`'s `rig`

**Interfaces:**
- The turn reading for `idleVerdict`:
  - For the run's own session (worker or reviewer): `workerTurn` gives `'unmeasured'`, giving `'unmeasured'`;
    `null` (no turn on record) gives `'idle'`; `state === 'working'` gives `'running'`; anything else gives `'idle'`.
  - The coordinator: `claimantBusyAt(claimedBy)` `'unread'` gives `'unmeasured'`; a time newer than the previous lane
    pass gives `'running'`; anything else gives `'idle'`.
  - Either one reading `'running'` makes `'running'`; otherwise either `'unmeasured'` makes `'unmeasured'`.
- Consumes: `idleVerdict`, `coord.runLastMoves(ids)` (copy `runStuckPass.ts`'s call), `coord.programmeLimits(program)`,
  `coord.runCloseChoice('idle')`.
- Candidates: every open run, work or review, that no earlier row in this pass took.
- Warning: one mail per run per stretch to `claimedBy`, through `insertSystemMailTx` with
  `subject: "run idle: <run id> <program>"` and a body naming the last move, the close date and any open PR. It is
  recorded in `run_close_idle_warnings` (`runId`, `stretchFrom`, `warnedAt`, `deliveryId`). Warnings are not limited
  by `RUN_CLOSE_WARNINGS_PER_PASS`, because they are per run, not per programme.
- Close:
  - through the existing `abandon(runId, claimedBy, guard, {fleetAct, detail: 'expired:idle'})`;
  - within `RUN_CLOSE_PROGRAMMES_PER_PASS`;
  - then one mail to `claimedBy` naming the run, and the PR number and branch when `branchOpenPr` or the branch facts
    read open or unpushed;
  - no operator item is raised for E6, so it is kept out of `routeClosesRefused`.
- Shadow: `record(...)` with words "Overlord would warn/close idle run <id>". No mail is sent.

- [ ] **Step 1: Write the failing tests**, with the group armed unless stated:
  - a run quiet for 5 days gets one warning mail, and a second pass sends none;
  - a mail from the worker resets the stretch, and 5 days later there is a new warning;
  - at 7 days the run closes `failed` with detail `expired:idle` and its ticket reads `open`;
  - a run with an open PR closes, and the close mail names the PR;
  - a live, alive session with an idle turn still closes;
  - a running turn holds;
  - `workerTurn` returning `'unmeasured'` holds;
  - a `merging` run is never a candidate;
  - a run another row takes (a never-started run) is not double-counted;
  - a programme with `idleCloseDays` 10 does not close at 7;
  - in shadow, would-warn and would-close feed rows appear and no mail is sent;
  - with the group off, nothing happens;
  - no branch-delete act appears in the fake `ccd` log.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the new file, every `server/test/run-close-*.test.ts`, `run-stuck-closes.test.ts` and `tsc`. All
  pass.
- [ ] **Step 5: Commit.** `feat(limits): the run-close lane closes idle runs`

### Task 9: The skills

**Files:**
- Modify:
  - `ccd/coordinator-skill/references/decision-procedure.md`: step 7, retitled "Review rounds: extend, or rule and
    land".
  - `ccd/coordinator-skill/references/wave-lifecycle-4-advance.md`: the `cap-review-rounds` row, new rows for
    `review-extension-needed`, `review-ceiling` and `epic-parallel-limit`, and the Extending rules with the "2 rounds,
    3 for security work" cutoff line removed.
  - `ccd/coordinator-skill/references/wave-steps.md`: the "land with known limits" lines.
  - `ccd/coordinator-skill/references/ledger-template.md`: Carried constraints, where each entry names its ticket key
    or "dropped".
  - `ccd/coordinator-skill/references/plan.md`: `runs open` refusals; `plan ticket-add` with `fromRun`, the default
    epic and the two new refusals; `limits show`.
  - `ccd/worker-skill/SKILL.md`: the follow-up clause names `fromRun`.
- Test: `server/test/coordinator-skill.test.ts`, `coordinator-plan-reference.test.ts`, `coordinator-plan-examples.test.ts`,
  and the worker skill's pin test (`git grep -ln "worker-skill" origin/main -- server/test`)

**Interfaces:**
- Each changed rule is written for both modes in one sentence: "While `limits show` reads mode `on`: …; otherwise
  today's rule holds." The shadow wording is removed by the clean-up task in §2.6 of the spec, which is not part of
  this plan.
- The finding rule, verbatim in both the coordinator's step 7 and wave-steps:
  > Every finding ends fixed in the PR, dropped with a one-line reason, or as a follow-up ticket naming `fromRun`. A
  > known limit in a PR body or the ledger names that ticket's key or says dropped. Never file a finding as a `work`
  > or `task` ticket, as a Linear or GitHub issue, or into a repository's Upkeep epic.

- [ ] **Step 1:** Run the skill tests; they pass, or are red from Task 3's `coordinator-skill.test.ts`.
- [ ] **Step 2:** Edit the text. Update any pinned clause hash or word list the tests hold, following the test's own
  instructions for re-pinning.
- [ ] **Step 3:** Run the skill tests; all pass, including Task 3's census.
- [ ] **Step 4: Commit.** `docs(skills): review rounds, follow-up placement, parallel epics, idle runs`

### Task 10: The console

**Files:**
- Create: `pwa/src/ledgers/programmeLimitsWords.ts` (L1: `asLimitsView`, words), `pwa/src/ledgers/ProgrammeLimitsPanel.tsx`
- Create: `pwa/src/screens/ProgrammeLimitsModeSection.tsx` (pattern: `RunCloseSection.tsx`, with injected `read` and
  `write`)
- Modify: `pwa/src/lib/api.ts` (`programmeLimits(slug)`, `setProgrammeLimits(slug, limits)`, `limitsMode()`,
  `setLimitsMode(choice)`, using `postJsonOr` like `setRunClose`)
- Modify:
  - `pwa/src/ledgers/ProgrammeScreen.tsx`: mount the panel on the Goals tab.
  - `pwa/src/screens/RunsAdvancedScreen.tsx`: mount the mode section beside `RunCloseSection`.
  - `pwa/src/fleet/reviewCapWords.ts`: "round n of hard" when `hard` is present.
  - `pwa/src/fleet/LiftCapSheet.tsx` and its three mounts: hide Lift when `hard` is present.
  - `pwa/src/ledgers/WorkMapTab.tsx`: a follow-up shows "from run #n".
- Test: `pwa/test/programme-limits-panel.test.tsx`, `pwa/test/programme-limits-words.test.ts`,
  `pwa/test/programme-limits-mode.test.tsx`; update `review-cap-words.test.ts` and `lift-cap-sheet.test.tsx`

**Interfaces:**
- Consumes: the Task 2 doors. The `GET /api/coord/review-cap/:id` view carries the Task 4 `hard` and `extensions`.
- The panel shows the five numbers, "default" when `isDefault`, the mode, and last week's would-refuse counts by
  word. Edit opens a sheet with five number fields. A save that the server refuses shows the server's `detail`
  verbatim. A 403 reads "Only the operator can change limits".
- The run-close idle group appears through `RunCloseSection`'s existing group list once `RUN_CLOSE_GROUPS` has `idle`.
  Check the section's words module has an `idle` label: "Idle runs".

- [ ] **Step 1: Write the failing tests:**
  - the words parse a view, and an unreadable body reads `null`;
  - the panel renders the defaults with "default";
  - an edit posts exactly the five keys once;
  - a 400 shows its detail;
  - a 403 shows the operator line;
  - the mode section posts `{choice}`;
  - the cap words read "round 4 of 5";
  - the Lift button is absent when `hard` is present.
- [ ] **Step 2: Run them and see them fail.** Run `cd pwa && ./node_modules/.bin/vitest run test/programme-limits-*.test.* test/review-cap-words.test.ts test/lift-cap-sheet.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and `./node_modules/.bin/tsc --noEmit -p .`. All pass.
- [ ] **Step 5: Commit.** `feat(console): programme limits panel and mode`

### Task 11: Whole-branch check and the PR

**Files:** none new.

- [ ] **Step 1:** Run `cd server && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vitest run`, and the
  same in `pwa/`. Expect 0 failures. Any red from the machine's load gets re-run alone before it is called a flake
  (CLAUDE.md test rules).
- [ ] **Step 2:** Run the repository checks CLAUDE.md lists (censuses, single-definition, growth-check, rings,
  typecheck-tests) by their test files; all pass. If `routes.ts`, `store.ts` or `schema.ts` grew past their baseline,
  move the code to the new modules, or add a growth waiver only for `schema.ts`'s migration.
- [ ] **Step 3:** Re-measure the migration slot against `origin/main` and renumber it if main moved.
- [ ] **Step 4:** Grep the diff for private names. Run
  `git diff origin/main... | grep -n -i -E 'tail[0-9a-f]+|/home/|/mnt/'`, plus a read for any private project, lane or host name; expect nothing.
- [ ] **Step 5:** Open the PR with this plan and the spec linked, the mode defaults (`shadow`), and the operator's
  post-merge steps: read the would-counts after 3 days, then switch `programme-limits-choice` and the `idle` run-close
  group to `on` separately.
