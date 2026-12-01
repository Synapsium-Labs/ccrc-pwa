# Linear automation wave 9, the automatic rollout: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** after the operator marks the pilot team's migration report done, a server lane migrates every other linked
Linear team by itself, one team at a time, in a fixed order. It records the problems it meets, ends each failed write
with a recorded outcome instead of an endless retry, and raises one summary when nothing is left for it to start.

**Architecture:** one pure decider (`server/src/linear/rolloutPolicy.ts`, L1) answers one step from plain data. One
delivery class (`server/src/linear/rollout.ts`, L4) runs that step at the end of the existing migration lane's tick.
It runs inside the coordination serialiser, with the routes and the owner freshly measured. It acts through the
migration's own `start` and `act`, the same path the console uses. The migration executor gains three things: one
shared exclusion (Put back counts as work in flight), one follow-up predicate, and a terminal outcome per issue for a
definitive refusal, decided by the plan sync's existing failure table. Each new fact has one writer in
`server/src/coord/planStore.ts`. Wire additions are optional fields.

**Tech stack:** TypeScript, `node:sqlite` (`CoordStore`, synchronous), Fastify, React (PWA), vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3 to §5 (approved, with the operator's
no-stop ruling of 2026-11-30), and `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md` §10. Programme
`linear-hierarchy`, epic `automation`, ticket `w9-auto-rollout`, checkpoint `auto-rollout-landed`.

## Global Constraints

- The lane never stops for problems. There is no map bound, clean-report wait, observation window or stop item.
  Problems are recorded, and the lane moves to the next eligible team (the operator, 2026-11-30).
- The lane does nothing until the pilot's report is done by the operator (§3.1).
- "Migrate the other teams automatically" is On by default and takes effect only after the pilot report is done. Off
  starts no new team; the team in flight finishes. Reshape, Return and Put back stay the operator's.
- Order: the pilot's workspace first, then the other workspaces. Within a workspace, the smallest hand-edited share
  goes first, and a team above `0.2` is "edited by hand". The share only orders the teams; it never excludes a team or
  pauses the lane.
- One physical executor: at most one migration does Linear work at a time, whether it is applying or putting back.
- A team that failed or was put back is never retried automatically.
- The coordinator's clause 22 is unchanged.
- `CoordStore` stays synchronous. Decide in L1, act in L4. L0 `shared/*.ts` imports nothing. `rolloutPolicy.ts`
  makes runtime imports only from `shared/*`, `server/src/linear/migrationPolicy.ts` and
  `server/src/linear/planSyncPolicy.ts` (all L1). Every other import is `import type`.
  `server/test/rings/outward-edges.test.ts` runs in Task 1's slice.
- Additive wire only: `FLEET_PROTO` stays the same, and an absent field never reads as Off or as none.
- Public repository: fixtures use `TEAM-A`, `TEAM-B`, `TEAM-C`, `ws-a`, `ws-b`, `coord-a`, `project-a`. No private
  names, hosts, paths, tracker ids or links anywhere.
- Fixture homes and `server/test/migrationRig.ts` only. No live Linear call, probe, capture or deploy. No real team's
  migration. No new credential.
- Every test and typecheck runs through `ccrc test --` with package-local binaries: `./node_modules/.bin/vitest run
  --maxWorkers=2 <files>` and `./node_modules/.bin/tsc --noEmit -p <tsconfig>`. A slice is at most twelve files and two
  workers. The deviation guard runs alone, after a fresh `git fetch origin main`.
- Commit subjects name the deviation numbers the coordinator issued at the go. No commit carries a placeholder token,
  and nothing is committed before the numbers are issued.

## Review Focus

1. **A pilot that failed or was reversed, then another team applied and done.** The lane must not start. Pinned in
   Task 1 (`pilotOf`) and at the production seam in Task 5 ("later done row", "reversed pilot").
2. **Put back asked on a settled report while another team's migration is in flight.** The put back must not start,
   and no third migration may start between the two. Pinned in Task 2 (`putBackVerdict`, `migrationSettled`) and
   Task 5 ("one executor").
3. **A write whose outcome is unknown (timeout, `maybeSent`) and whose re-read fails.** Neither a blind retry nor a
   second migration may start, and the hold must be shown with its reason. Pinned in Task 4 and Task 5 ("uncertain").
4. **A team with no live owner while other teams are ready.** It must not be measured or picked. Its owner item is
   raised once, the ready teams go on, and the lane comes back to it. Pinned in Task 1 and Task 5.
5. **A report re-read refused for good at summary time.** It reads "unknown", never "did not reopen", and the one
   summary is still raised. Pinned in Task 5 ("production interleave").

---

## What exists, read on `origin/main` 8169ea24d397f1e60a265b2d7e6aa6d001ffe5c8

| Fact | Where |
|---|---|
| Start, propose, act (approve, return, put-back, done) and the 30 s lane tick | `server/src/linear/migration.ts#LinearMigration`, `server/src/laneSchedule.ts` (`linearMigration`) |
| `migrationSettled` counts `applied` with `reportDoneAt` set as settled even after Put back is asked. `putBackVerdict` checks only for a later row of the same team. The act door accepts `put-back` on a settled report item. So a put back can run beside another team's apply, and a third start can slip in while it runs | `server/src/linear/migrationPolicy.ts#migrationSettled`, `#putBackVerdict`, `#startVerdict`, `server/src/coord/hierarchyRoutes.ts` (`POST /api/items/:id/linear`) |
| The follow-up rule is written twice: the map-entry path (`waits`, which feeds `waitingRow` and `waitingWorkspaces`) and the tick's mail condition are separate expressions | `migration.ts#waits`, `#tick` |
| The migration state `failed` has no writer. A close refused for good is retried every tick. An adopted issue whose binding the sync failed, or a leaf whose epic's binding failed, waits forever. So one bad write holds every later team | `migration.ts#closeIssue`, `#applyTick` |
| The plan sync's failure table: `rate-limited`, `unreachable`, `timeout`, `policy-unavailable`, `journal-unavailable` and `linear-unauthorised` hold. `malformed`, and an `unreachable` reply outside the table, fail after `PLAN_SYNC_BACKOFF_MS.length` consecutive answers. `not-configured` parks the workspace. Every other word fails the binding (`markFailed`), and a failed binding emits nothing until its inputs change | `server/src/linear/planSync.ts#onFailure`, `#fail` |
| The share limiter's refusal and Linear's 429 return the same `{ ok: false, word: 'rate-limited', retryAfterS }` | `server/src/linear/ccrcCall.ts#run` |
| The page cap and a failed read both answer `unreachable` | `migration.ts#readOpenIn` |
| The coordination serialiser is `coordRoutes.serial` (`server/src/coord/routes.ts`). `server.ts` late-binds it into lanes built before it (`watcher.useOverlordLane?.(…serial…)`) | `server/src/server.ts` |
| The manual Reshape reads `where` before the serialiser and starts inside it | `hierarchyRoutes.ts` (`…/hierarchy/migrate`) |
| The fleet marks are `LINEAR_PROVENANCE_LINE`, `LINEAR_CCRC_PROVENANCE_LINE` and the journal's `viaFleet`, which answers the empty set when its read fails | `server/src/linear/ops.ts`, `server/src/linear/journal.ts#viaFleet` |
| The drift events of a binding since a time. An issue's owned fields are `title`, `description`, `teamKey`, `projectId`, `milestoneId`, `parentId` and `stateType` | `planStore.ts#driftEventsOf`, `server/src/linear/driftPolicy.ts#OWNED_FIELDS` |
| The console draws Linear item controls on open items only | `pwa/src/ledgers/ItemActs.tsx#linearOf` |
| A project row links its team's newest migration item (the report item once applied) | `migrationPolicy.ts#hierarchyStateOf`, `pwa/src/screens/settings/ProjectLinkingCard.tsx` |

## Decisions this plan makes

| # | Decision | Chosen, and why |
|---|---|---|
| P1 | Pilot identity | **The pilot team** is the workspace and team of the lowest-id migration row ever written (the install's first Reshape, §10.2), whatever happened to it since. **The pilot attempt** is that team's newest row. **Done** means that row is `applied` with `reportDoneAt !== null` and `putBackAskedAt === null`. Failed, put back, put back asked, or with its report still open (`reportDoneAt === null`) holds the lane (`pilot-reversed`, `pilot-open`). No rows holds it (`no-pilot`). A later team's done report never stands in, because identity never looks at completion. **Witness:** the row's `id`, `workspaceId` and `teamKey` are written at insert, and no code deletes or rewrites a row. A restored older `coord.db` lacks newer rows but has the same lowest id. So the legacy adoption rule is this same rule on today's rows. No new column, no hard-coded row. **Residual:** if an install's first row was not meant as its pilot, the lane holds `pilot-reversed` or `pilot-open` until the operator Reshapes that team and marks its report done. A door to name another pilot is a later decision |
| P2 | Whose migration the lane acts on | Only those it started: the new nullable `linear_migrations.startedBy` (`'rollout'`; null or `'operator'` reads as the operator's). It waits (`by-hand`) behind a migration the operator started |
| P3 | The switch's store | A one-row table, `linear_rollout`. An absent row or a null choice reads On. An unreadable row holds the lane (`unmeasured`) and is never read as On |
| P4 | A terminal failure | Per issue, never per team. A refusal the plan sync's table calls definitive ends that issue's write. That covers a close (comment or state), an adopted issue whose binding the sync failed, a leaf or Upkeep entry whose epic's binding failed, and an object the map declared whose binding failed. The issue is listed in the durable `report.failed` with its word and time. An adopted issue is first set aside inside its key's flight (`setAsideAdopted`: its ticket put back, its binding retired), so no sync write can follow. The apply then finishes `applied`, so Put back covers every move that did land, and the lane advances. Unknown outcomes (`maybeSent`, `timeout`, `unreachable`, a refused re-read) are never terminal. They are reconciled as today, and while they cannot be, the migration holds with the reason `write-uncertain`. A live wave, an owner gone after the start, a put back and an apply are never bypassed. The migration state `failed` keeps no writer: a whole-team failure would strand the moves that landed with no Put back, which the report act refuses on a non-applied row |
| P5 | One executor | `migrationSettled` treats `applied` with Put back asked and not yet done as unsettled. `putBackVerdict` refuses (`migration-in-flight`) while any other row is unsettled. Both Reshape (`start`, through `startVerdict`) and Put back (`act`, through `putBackVerdict`) read the same rule. The manual and automatic paths both call them inside `coordRoutes.serial`, after a fresh routing read taken inside it |
| P6 | Follow-up maps | One L1 predicate, `awaitsFollowUp(m)`, used by `waits` (the map-entry path) and the tick's mail and shed paths. It is false for a rollout team, so no unsolicited follow-up map can reopen that team's apply before the lane's Done (B9) |
| P7 | Which teams it measures and picks | Only ready teams: route resolved, owner live, not yet migrated, put back or failed. One team's pages per tick, at most `MIGRATION_CALLS_PER_TICK` pages, only while the lane is not resting (`restUntil`, `keyBlockedUntil`). The read cursor is kept in memory (a restart reads that team again). The finished share is stored and never re-read. A team past the page cap is `too-many`, ranked last and still started. A team with no live owner is neither measured nor picked: its owner item is raised once, the next ready team goes, and the lane comes back to it. An unresolved team (`team-ambiguous`, or no slot) is listed. The whole routing store being unreadable holds the lane |
| P8 | The summary and completion | The summary is raised once, when no team remains for the lane: every resolved team is settled, and an unresolved team is listed as unresolved. It reports migrated, put back, unresolved, and the issues that failed, separately. Re-reads at summary time are bounded: one attempt per closed issue. A refused re-read records `unknown`, a 429 rests and tries again later, so a refused re-read can never block the summary. Drift evidence counts only moves (`teamKey`, `projectId`, `milestoneId`, `parentId`), not a title edit. The status word is `finished` only with zero unresolved teams. Otherwise it is `finished-unresolved` |
| P9 | Put back after the lane's Done | A settled `linear-report` item keeps its Put back button (not Done) while its migration is `applied`. It is reachable from the project row's item link, the item page and the summary's list. The server refuses it once the team's next migration starts or while another migration is in flight (P5) |
| P10 | The switch's door | `POST /api/hierarchy/rollout` `{ value }`, session-gated, no box token, no account gate: the `auto-tickets` door's shape |

## Deviations found

The coordinator issues the numbers at the go. Each entry below then takes its number in this file. The task note
cites them, and no commit is made before that.

- **rollout-lane.** The rollout lane: the pilot is the team of the first migration row, done only when its newest
  row's report is done (P1). The lane's migrations are marked `startedBy` (P2). The switch row (P3), the share rows and
  the ready-only measuring (P7), and the one summary (P8). The spec's pilot ("the oldest applied row with its report
  done") is replaced, because it lets a later done row stand in.
- **rollout-executor.** One executor and one terminal outcome: Put back counts as work in flight, and a put back
  refuses while another migration is in flight (P5). One follow-up predicate (P6). A definitive refusal ends that
  issue's write with a recorded outcome, through the plan sync's failure table, now an L1 function both use (P4). The
  rate-limited outcome says whether it came from the share limiter or from Linear.
- **rollout-console.** The switch's door and status line, and Put back on a settled report (P9, P10).

---

## File structure

| File | Ring, context | Responsibility |
|---|---|---|
| `shared/plan.ts` | L0 | New words and wire: `MIGRATION_STARTERS`, `ROLLOUT_WORDS`, `ROLLOUT_SHARE_WORDS`, `ROLLOUT_HOLDS`, `RolloutStatus`, `HierarchyAnswer.rollout?`, `MigrationReport`'s wire fields on `MigrationView`. New `MIGRATION_WAITING_WHY` words `write-uncertain` and `no-state` |
| `server/src/linear/planSyncPolicy.ts` | L1 | `linearFailureClass(out)`: the sync's failure table, moved out of `planSync.ts#onFailure` unchanged |
| `server/src/linear/migrationPolicy.ts` | L1 | `migrationSettled` and `putBackVerdict` (P5), `awaitsFollowUp` (P6), `terminalFor` (P4), and `countsLine` exported |
| `server/src/linear/driftPolicy.ts` | L1 | `ISSUE_MOVE_FIELDS`, a subset of `OWNED_FIELDS.issue` |
| `server/src/linear/rolloutPolicy.ts` (new) | L1 | `pilotOf`, `rolloutOrder`, `rolloutStep`, `rolloutSummaryInput`, the notes and feed text, all over plain data |
| `server/src/linear/ops.ts` | as is | `isFleetMarked(description)`, beside `endsWithProvenance` |
| `server/src/coord/schema.ts`, `server/src/coord/planStore.ts` | L3 | One migration entry. One writer per new fact, on the port |
| `server/src/linear/ccrcCall.ts` | L3 | `from: 'share' \| 'linear'` on every `rate-limited` outcome |
| `server/src/linear/planSync.ts` | L4 | `onFailure` switches on `linearFailureClass` (a move, characterization-pinned) |
| `server/src/linear/migration.ts` | L4 | `by` on `start` and `act`. `awaitsFollowUp` wired in. Terminal outcomes and hold reasons in the apply. `useSerial`. The rollout called from `tick` |
| `server/src/linear/rollout.ts` (new) | L4 | `LinearRollout`: measure, start, approve, done, owner items, collect, summarise, status |
| `server/src/coord/hierarchyRoutes.ts` | L4 | The switch door, `rollout` on `GET /api/hierarchy`, and Reshape's `where` read inside `serial` |
| `server/src/server.ts` | L4 | One line: `deps.linearMigration?.useSerial(coordRoutes.serial)` |
| `server/src/index.ts` | L5 | The migration's `rollout` deps (`viaFleet`, `notice`) |
| `server/src/auth/gate.ts` | comment | The route count in the header, +1 |
| `pwa/src/fleet/hierarchyWords.ts`, `pwa/src/ledgers/migrationWords.ts` | L1 PWA | `ROLLOUT_TEXT`, `rolloutStatusLine`, and the two new waiting reasons |
| `pwa/src/screens/settings/RolloutSwitch.tsx` (new), `ProjectLinkingCard.tsx` | L4 PWA | The one switch and the one status line |
| `pwa/src/lib/api.ts` | L3 PWA | `saveRollout(value)` |
| `pwa/src/ledgers/ItemActs.tsx`, `LinearItemControls.tsx` | L4 PWA | Put back on a settled report |
| `docs/superpowers/programs/linear-hierarchy/w9-auto-rollout.md` (new) | doc | The task note, which cites this plan's deviation entries |

**Schema and census.** There is one `MIGRATIONS` entry. Its slot is the next free one at the push: `main` holds 146,
and the Flows wave 2 pull request is renumbering to 147, so re-measure with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`. The `auth/gate.ts` header
and `auth-gate.test.ts`'s count go up by one. `box-token-census.test.ts` is unchanged, since no hand-kept list names
the hierarchy doors. `server.ts` is growth-listed and gains one line; `schema.ts` is under 40 code lines. `watch.ts`,
`shared/api.ts` and `shared/ledgers.ts` are untouched.

**Claims measured 2026-12-01.** Claim 8378 (the Flows wave 2 run, in the landing line) holds `server/src/auth/gate.ts`,
`server/test/auth-gate.test.ts`, `server/test/coord-db.test.ts` and `pwa/src/lib/api.ts`. Before Tasks 3, 6 and 7
touch them, if the claim stands, send its holder a unified diff against a measured `origin/main` sha and wait for
consent. Every other path is claimed by this run at the go.

---

### Task 1: The rollout's words and its decider (L0, L1)

**Files:** modify `shared/plan.ts`; create `server/src/linear/rolloutPolicy.ts`, `server/test/rollout-policy.test.ts`.

**Interfaces (produced):**
- `shared/plan.ts`:
  - `MIGRATION_STARTERS = ['operator', 'rollout'] as const` and `MigrationStarter`.
  - `type RolloutChoice = AutoTicketChoice` (no second on/off list).
  - `ROLLOUT_WORDS = ['unmeasured', 'no-pilot', 'pilot-open', 'pilot-reversed', 'migrating', 'by-hand', 'off', 'measuring', 'waiting-owner', 'collecting', 'finished', 'finished-unresolved'] as const`.
  - `ROLLOUT_HOLDS = ['map-waiting', 'owner-missing', 'live-wave', 'write-uncertain', 'put-back-running', 'applying'] as const` (why the team in flight holds).
  - `ROLLOUT_SHARE_WORDS = ['measured', 'too-many'] as const`.
  - `interface RolloutStatus { word: RolloutWord; hold: RolloutHold | null; team: string | null; next: string | null; passedOver: string[]; unresolved: string[]; summaryItemId: number | null }`.
  - `HierarchyAnswer.rollout?: { value: RolloutChoice; updatedAt: number | null; status: RolloutStatus }`.
  - `MigrationView`: `startedBy?`, and on `report`: `failed?: { identifier: string; word: string; at: number }[]`, `rateLimited?: number`, `reread?: Record<string, 'reopened' | 'closed' | 'unknown'>`.
  - Each new word goes into `isPlanKebab`.
- `rolloutPolicy.ts`, over plain data. The L4 caller resolves routes and owners and counts the marks:
  - `HAND_EDITED_SHARE = 0.2`.
  - `interface RolloutRow { id: number; workspaceId: string; teamKey: string; state: MigrationState; startedBy: MigrationStarter; itemId: number | null; reportItemId: number | null; reportDoneAt: number | null; putBackAskedAt: number | null; waitingWhy: readonly MigrationWaitingWhy[] }`.
  - `type PilotRead = { kind: 'none' } | { kind: 'open' | 'reversed' | 'done'; team: { workspaceId: string; teamKey: string }; rowId: number }`.
  - `pilotOf(rows: readonly RolloutRow[]): PilotRead`: the team of `min(id)`, and the newest row of that team (key compared upper-case, in its own workspace).
  - `interface TeamRef { workspaceId: string; teamKey: string; project: string }`.
  - `interface TeamsRead { ready: TeamRef[]; noOwner: TeamRef[]; ownerUnmeasured: TeamRef[]; unresolved: string[] }`, or `{ unmeasurable: true }`.
  - `interface TeamShare { workspaceId: string; teamKey: string; open: number; unmarked: number; word: RolloutShareWord }`.
  - `rolloutOrder(ready: readonly TeamRef[], shares: readonly TeamShare[], pilotWorkspace: string): { measure: TeamRef | null; pick: TeamRef | null }`. Take the first workspace (the pilot's, then by id ascending) that holds a ready team. `measure` is its first ready team, by key, with no share. Otherwise `pick` is its lowest `unmarked / open` (`0` when `open` is `0`), with `too-many` after every measured team and ties by key.
  - `rolloutStep(f: { choice: RolloutChoice | 'unreadable'; rows: readonly RolloutRow[]; teams: TeamsRead | { unmeasurable: true }; shares: readonly TeamShare[]; ownerLive: (workspaceId: string, teamKey: string) => boolean | null; summaryItemId: number | null; collectLeft: number }): { step: RolloutStep; ownerItems: TeamRef[]; status: RolloutStatus }`.
  - `type RolloutStep = { kind: 'hold' } | { kind: 'approve' | 'done'; migrationId: number; itemId: number } | { kind: 'measure' | 'start'; team: TeamRef } | { kind: 'collect' } | { kind: 'summarise' }`.
  - `interface TeamOutcome { teamKey: string; workspaceId: string; migrationId: number | null; reportItemId: number | null; outcome: 'migrated' | 'put-back' | 'unresolved'; startedBy: MigrationStarter | null; pilot: boolean; failed: { identifier: string; word: string }[]; reopened: string[]; unknown: string[]; moved: string[]; left: number; skipped: string[]; rateLimited: number }`.
  - `rolloutSummaryInput(teams: readonly TeamOutcome[]): RaiseItemInput` (`import type` only). It is raised under `LINEAR_SYNC_PROGRAMME`, kind `do`, `action: null`. The title is `Linear rollout finished: ${migrated} migrated, ${putBack} put back, ${unresolved} unresolved`. It gives one `why` line per team, with its counts and `Put back: report item #<id>` where one is set.
  - `rolloutApprovalNote(c: MapCounts)` = `Approved by the rollout: ${countsLine(c)}.`. `rolloutDoneNote(c: MapCounts)` = `Done by the rollout: …`. `rolloutFeed(act, team, detail): { title; body }`.

The steps, in order; the first that matches wins:
1. `choice` is `unreadable`, or `teams.unmeasurable`: hold `unmeasured`.
2. `pilotOf`: `none` gives `no-pilot`, `open` gives `pilot-open`, `reversed` gives `pilot-reversed`. Each holds.
3. An unsettled row (by the P5 `migrationSettled`):
   - **rollout row, `proposed`, `itemId` set:** approve.
   - **rollout row, `applied`, `reportDoneAt === null`, `putBackAskedAt === null`, `reportItemId` set:** done.
   - **any other rollout row:** hold `migrating`, with `hold` set as follows. `proposing` gives `owner-missing` when `ownerLive(...)` is false, else `map-waiting`. A `live-programme` waiting reason gives `live-wave`. A `write-uncertain` reason gives `write-uncertain`. Put back asked gives `put-back-running`. Otherwise `applying`.
   - **an operator's row:** hold `by-hand`.
   - The switch does not stop this rule.
4. Remaining teams are `ready ∪ noOwner ∪ ownerUnmeasured`, less the pilot team, less any team with an `applied`, `put-back` or `failed` row. When none remain: with `summaryItemId` set, hold `finished` (or `finished-unresolved`); else `collectLeft > 0` collects; else summarise.
5. `choice === 'off'`: hold `off`.
6. `ownerItems` = remaining `noOwner` teams (the lane raises each one once).
7. `rolloutOrder(remaining ready)`. `measure` measures (`measuring`), and `pick` starts. With neither: hold `unmeasured` if `ownerUnmeasured` is not empty, else `waiting-owner`.

- [ ] **Step 1: Write the failing table tests.** Each test name is the guard, and each names its red assertion:
  - `pilotOf`:
    - "later done row does not stand in": pilot TEAM-A has `reportDoneAt: null`, TEAM-B is applied later and done. `expect(read.kind).toBe('open')`.
    - "a set reportDoneAt is done": `expect(read.kind).toBe('done')`.
    - "a failed first row keeps its team the pilot": TEAM-A's only row is `failed`, TEAM-B is applied and done. `expect(read).toMatchObject({ kind: 'reversed', team: { teamKey: 'TEAM-A' } })`.
    - "a put back pilot": `reversed`.
    - "put back asked": `reversed`.
    - "a pilot Reshaped again and done": `done`, with `rowId` the newest.
    - "no rows": `none`.
  - `rolloutOrder`:
    - "pilot workspace first": `ws-b` is the pilot workspace and sorts later by id; `expect(pick.workspaceId).toBe('ws-b')`.
    - "share ascending": `0.1` before `0.25`.
    - "`too-many` last, but picked".
    - "measure before pick within a workspace".
    - "a workspace with no ready team is passed over".
    - "ties by key".
  - `rolloutStep`:
    - "nothing before the pilot is done": `expect(step.kind).toBe('hold')`.
    - "off finishes the team in flight": `approve` with `choice: 'off'`.
    - "off starts nothing".
    - "done only with reportDoneAt null": a rollout row `applied` with `reportDoneAt` set is settled, so it is not chosen for done.
    - "one executor: put back asked on a settled row holds": `expect(step.kind).toBe('hold'); expect(status.hold).toBe('put-back-running')`.
    - "an operator row holds by-hand and is never approved".
    - "no live owner: not measured, not picked; owner item raised; the next ready team starts": `expect(ownerItems.map(k)).toEqual(['TEAM-B']); expect(step).toMatchObject({ kind: 'start', team: { teamKey: 'TEAM-C' } })`.
    - "comes back once the owner is live".
    - "failed and put back teams are never started".
    - "a recorded problem never holds": a done team with `failed`, `skipped`, `rateLimited` and `left` set; the next team starts.
    - "unresolved does not block the summary but is listed": `status.word` is `finished-unresolved` after the summary.
    - "a summary is never raised twice".
  - `rolloutSummaryInput`: a pinned `why` for a three-team fixture: migrated with failures, put back, and unresolved.
- [ ] **Step 2: Run them and see them fail.** Run `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-policy.test.ts`.
- [ ] **Step 3: Implement** the shared words and `rolloutPolicy.ts`, and export `countsLine` from `migrationPolicy.ts`.
- [ ] **Step 4: Prove each guard red-first** with `mutation-run.py` (installed beside the worker skill). Each mutant must turn the assertion named for it red:
  - pilot = lowest applied row ("a failed first row…").
  - pilot ignores `reportDoneAt` ("later done row…").
  - done chosen on a settled row ("done only with…").
  - rule 3 without `startedBy` ("an operator row…").
  - measure a `noOwner` team ("no live owner…").
  - drop the `failed`/`put-back` filter ("…never started").
  - drop rule 5 ("off starts nothing").
  - drop the `summaryItemId` check ("…never raised twice").
- [ ] **Step 5: Run green**, adding `test/single-definition/plan.test.ts` and `test/rings/outward-edges.test.ts`.
- [ ] **Step 6: Commit** `feat(linear): the rollout's decider and words (D-<rollout-lane>)`, with the issued number.

### Task 2: One executor, one follow-up predicate, one failure table (L1)

**Files:** modify `server/src/linear/migrationPolicy.ts`, `server/src/linear/planSyncPolicy.ts`,
`server/src/linear/planSync.ts`, `server/src/linear/driftPolicy.ts`. Tests: `server/test/migration-policy.test.ts`,
`server/test/plan-sync-policy.test.ts`, `server/test/plan-sync.test.ts` (characterization).

**Interfaces (produced):**
- `migrationSettled(m: Pick<MigrationFacts, 'state' | 'reportDoneAt' | 'putBackAskedAt'>): boolean` is `put-back`, or `failed`, or `applied` with `reportDoneAt !== null` and `putBackAskedAt === null`. `MigrationFacts` gains `putBackAskedAt`.
- `putBackVerdict(m, rows)` also refuses `migration-in-flight` ("another team's migration is in flight") when any row other than `m` is unsettled.
- `awaitsFollowUp(m: { state; reportDoneAt; putBackAskedAt; startedBy: MigrationStarter | null; report: { skipped: string[] } | null }): boolean` is `state === 'applied'`, report open, no Put back asked, skipped not empty, and `startedBy !== 'rollout'`.
- `type FailureClass = 'hold' | 'outside-grammar' | 'not-configured' | 'unauthorised' | 'fail'`, and `linearFailureClass(out: { word: string; outsideTable?: true }): FailureClass`. It is `planSync.ts#onFailure`'s switch moved here as is, and `onFailure` switches on its answer.
- `terminalFor(out: CcrcOpOutcome (import type), consecutiveOutsideGrammar: number): { terminal: true; word: string } | { terminal: false }`. It is terminal for `fail`, and for `outside-grammar` once the count passes `PLAN_SYNC_BACKOFF_MS.length` (the sync's own bound). Never for `maybeSent: true`, `hold`, `unauthorised` or `not-configured`.
- `ISSUE_MOVE_FIELDS = ['teamKey', 'projectId', 'milestoneId', 'parentId'] as const`, held to `OWNED_FIELDS.issue` by a test.

- [ ] **Step 1: Pin `onFailure` first.** Add a `plan-sync.test.ts` case per word (each word's binding state and hold) and run it green on the old code. Commit alone: `test(linear): pin the plan sync's failure table before the move (D-<rollout-executor>)`.
- [ ] **Step 2: Write the failing tests:**
  - "put back asked on a settled report holds the executor": `expect(startVerdict(rows, 'TEAM-C', 'ws-a')).toMatchObject({ ok: false, word: 'migration-in-flight' })`.
  - "put back refuses while another team is in flight": `expect(putBackVerdict(done, [done, applying])).toMatchObject({ ok: false, word: 'migration-in-flight' })`.
  - "awaitsFollowUp is false for a rollout team".
  - "linearFailureClass answers the sync's table, word by word".
  - "terminalFor: `linear-invalid` is terminal; `timeout`, `maybeSent`, `rate-limited` and `unreachable` are not; outside grammar is terminal only past the bound".
  - "ISSUE_MOVE_FIELDS ⊂ OWNED_FIELDS.issue".
- [ ] **Step 3: Run them and see them fail.** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/migration-policy.test.ts test/plan-sync-policy.test.ts test/plan-sync.test.ts`.
- [ ] **Step 4: Implement.** `planSync.ts#onFailure` switches on `linearFailureClass`, and Step 1's pins stay green.
- [ ] **Step 5: Prove red-first.** Mutants:
  - restore the old `migrationSettled` (the first case goes red).
  - drop the in-flight arm of `putBackVerdict`.
  - drop `startedBy` from `awaitsFollowUp`.
  - make `timeout` terminal.
- [ ] **Step 6: Run green**, adding `test/migration-putback.test.ts` and `test/migration-propose.test.ts`.
- [ ] **Step 7: Commit** `feat(linear): one migration executor, one follow-up rule, one failure table (D-<rollout-executor>)`.

### Task 3: The stored facts

**Files:** modify `server/src/coord/schema.ts`, `server/src/coord/planStore.ts`. Tests:
`server/test/plan-store-rollout.test.ts` (new), `server/test/coord-db.test.ts` (claim 8378).

**Interfaces (produced, on `planStorePort`):**
- Schema:
  - `CREATE TABLE linear_rollout (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT, choiceAt INTEGER, choiceBy TEXT, summaryItemId INTEGER, summarisedAt INTEGER);`
  - `CREATE TABLE linear_rollout_shares (workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL, open INTEGER NOT NULL, unmarked INTEGER NOT NULL, word TEXT NOT NULL, measuredAt INTEGER NOT NULL, PRIMARY KEY (workspaceId, teamKey));`
  - `ALTER TABLE linear_migrations ADD COLUMN startedBy TEXT;`
  - The header comment follows entry 146's form.
- `rolloutSetting(): { value: RolloutChoice; updatedAt: number | null; summaryItemId: number | null } | { unreadable: true }`.
- `setRolloutChoice(value, by, at)`: an upsert, the one writer of `choice`, `choiceAt` and `choiceBy`.
- `recordRolloutSummaryInTx(itemId, at)`: the one writer of `summaryItemId` and `summarisedAt`. It throws when either is already set.
- `teamSharesOf(): TeamShare[]` and `recordTeamShare(s & { at })`: `INSERT OR IGNORE`, the one writer.
- `insertMigration({ …, startedBy? })`. `MigrationRow.startedBy: MigrationStarter | null`.
- `MigrationReport` gains `failed?`, `rateLimited?` and `reread?` (Task 1's shapes). These are JSON in the existing column. Only `setMigration` writes them, as today.

- [ ] **Step 1: Write the failing tests:**
  - "no row reads on": `expect(rolloutSetting()).toMatchObject({ value: 'on' })`.
  - "a planted bad choice is unreadable".
  - "the summary is recorded once": the second call throws, and `expect(rolloutSetting().summaryItemId).toBe(first)`.
  - "a share is never replaced".
  - "startedBy round-trips; absent is null".
  - In `coord-db.test.ts`: the new version opens, and a rewind drops the two tables and the column.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/plan-store-rollout.test.ts test/coord-db.test.ts test/plan-store.test.ts`.
- [ ] **Step 3: Prove red-first.** Mutants: drop the summary's throw, and make the share insert replace.
- [ ] **Step 4: Commit** `feat(linear): the rollout's stored facts (D-<rollout-lane>)`.

### Task 4: The executor records terminal outcomes and holds with a reason

**Files:** modify `server/src/linear/ccrcCall.ts`, `server/src/linear/migration.ts`,
`server/src/coord/hierarchyRoutes.ts` (Reshape's `where` read inside `serial`). Tests:
`server/test/linear-ccrc-call.test.ts`, `server/test/migration-apply.test.ts`, `server/test/migration-putback.test.ts`,
`server/test/migration-propose.test.ts`, `server/test/hierarchy-routes.test.ts`.

**Interfaces:**
- `CcrcOpOutcome`'s rate arm requires `from: 'share' | 'linear'`: the `rate.take` refusal is `share`, and the 429 and `RATELIMITED` body arms are `linear`. Every constructor in `server/src` and `server/test` is updated (`grep -rn "word: 'rate-limited'"`, about 34).
- In `migration.ts`:
  - `callIn` adds one to the tick's `rateLimited` on `from === 'linear'` only. `readOpenIn` sends through `callIn`, so a 429 rests the lane. Its page-cap refusal adds `capped: true`.
  - A close, on a comment or state answer `terminalFor` calls terminal: `setMove(row.id, { after: { ...after, givenUp: { word, at } } })`, then the identifier goes into `report.failed`. The relation stays evidence only.
  - An adopted row whose binding reads `state = 'failed'`: inside `planSync.withFlight(key)`, `setAsideAdopted`, then `report.failed` takes `binding.failedWord`.
  - An entry whose epic binding, or the Upkeep epic's binding in this workspace, reads `failed`: no write is attempted, and it goes into `report.failed` as `epic:<word>` or `upkeep:<word>`.
  - A created-object move row whose binding failed: `givenUp`. The done condition (`pending` and `unwritten`) and `closerRelation`'s set aside list treat `failed` the same as skipped.
  - An unknown outcome whose re-read answers `unread`: the identifier's `waitingWhy` is `write-uncertain`. A missing directory state: `no-state`. The row stays `applying`, and no write is retried until a re-read proves `before` still holds (`reconcileMove`, as today).
  - The `failed` list is never cleared. `rateLimited` adds to the stored value. `view()` passes `failed`, `rateLimited`, `reread` and `startedBy`.
  - `waits`, the tick's mail and the tick's shed arm all call `awaitsFollowUp`.
  - `start(project, where, by = 'operator')` and `act(itemId, id, act, note, routes = null, by = 'operator')`. With `by === 'rollout'`, only `approve` and `done` are accepted (`return` and `put-back` give `item-act-mismatch`), and the note is the rollout's.
  - `useSerial(serial: <T>(fn: () => Promise<T>) => Promise<T>)`.
- `hierarchyRoutes.ts`: Reshape reads `where = await migration.workspaceOfProject(project)` inside `opts.serial`, so the manual start sees the same fresh routing a rollout start does.

- [ ] **Step 1: Write the failing tests:**
  - "share says share, 429 says linear" (`linear-ccrc-call`).
  - "a close refused `linear-invalid` is listed failed and the apply finishes applied": `expect(m.state).toBe('applied'); expect(m.report.failed).toEqual([expect.objectContaining({ identifier: 'TEAM-A-3', word: 'linear-invalid' })])`.
  - "an adopted issue whose binding failed is set aside: no sync write follows" (count the issue's update calls after it).
  - "a leaf under a failed epic is listed failed with no call".
  - "uncertain: a timed-out state write with an unread re-read sends no second write": `expect(calls.filter(isStateWrite)).toHaveLength(1); expect(m.state).toBe('applying'); expect(m.report.waitingWhy['TEAM-A-3']).toBe('write-uncertain')`.
  - "Linear's 429 counts, the share limiter's does not".
  - "the failed list survives later ticks and the report" (`migration-apply`).
  - "put back refused while another team is in flight" (`migration-putback`).
  - "an unsolicited follow-up for a rollout team is refused: no migration waiting" (`migration-propose`).
  - "Reshape reads its workspace inside the serial section" (`hierarchy-routes`, with an ordered spy).
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/linear-ccrc-call.test.ts test/migration-apply.test.ts test/migration-putback.test.ts test/migration-propose.test.ts test/hierarchy-routes.test.ts`. Also run `ccrc test -- ./node_modules/.bin/tsc --noEmit -p test/tsconfig.tests.json`.
- [ ] **Step 3: Prove red-first.** Mutants:
  - treat `maybeSent` as terminal (the "uncertain" assertion goes red).
  - skip `setAsideAdopted` (the "no sync write" count goes red).
  - clear `failed` on a later tick.
  - count share refusals.
- [ ] **Step 4: Commit** `feat(linear): a definitive refusal ends its write with a recorded outcome, and Linear's rate limits are counted (D-<rollout-executor>)`.

### Task 5: The lane (L4)

**Files:** create `server/src/linear/rollout.ts`, `server/test/migration-rollout.test.ts`. Modify
`server/src/linear/migration.ts` (the rollout hook, `whereIn`, public `raiseOwnerItemOnce`, `readTeamOpen` and
`readIssueIn`), `server/src/linear/ops.ts` (`isFleetMarked`), `server/src/index.ts` and `server/src/server.ts` (one
line). Characterization: `server/test/migration-workspace.test.ts`.

**Interfaces:**
- `migration.ts`:
  - `whereIn(project, routes): ProjectWorkspace` (sync) is split out of `workspaceOfProject`, characterization-pinned first.
  - `LinearMigrationDeps.rollout?: { viaFleet: (ids: readonly string[]) => ReadonlySet<string>; notice?: NoticeSink }` (`import type`).
  - `tick()` ends with `await this.rollout?.tick()`.
  - `rolloutStatus(routes): HierarchyAnswer['rollout'] | null`.
- `ops.ts`: `isFleetMarked(description: string): boolean` is true when the description ends with either provenance line, on its own line. The journal half is the caller's.
- `rollout.ts`, `class LinearRollout`:
  - `tick()`:
    - (a) Without a bound serial it does nothing. Measuring runs outside the serial: when the step is `measure` and the lane is not resting, it reads up to `MIGRATION_CALLS_PER_TICK` pages of that team, keeping the cursor and counts in memory. When the read is complete, `recordTeamShare` stores `teamShare` from `isFleetMarked` plus `viaFleet` (chunked by `LINEAR_VIA_FLEET_MAX_ITEMS`). A `capped` read records `too-many`. Any other refusal records nothing and drops the cursor.
    - (b) Collecting runs outside the serial too. This runs only when the step is `collect`. For the in-scope migrations (each resolved team's newest `applied` row, the pilot's included), up to `MIGRATION_CALLS_PER_TICK` closed issues without a `reread` entry are read by `readIssueIn`. An open state records `reopened`, completed or canceled records `closed`, and `unread` with a non-rate word records `unknown`. A 429 records nothing and rests. Each is written through `setMigration` from `['applied']`.
    - (c) Every other step runs inside `serial`: `routes = await migration.routingFacts()` (fresh), then synchronously the facts (the setting, rows, `TeamsRead` from `measuredProjectTeam` per project row and `linearOwnerOfTeam`, the shares, the summary, `collectLeft`), then `rolloutStep`, then its act. Every owner item is raised with `raiseOwnerItemOnce(project, now)`. `start` calls `migration.start(team.project, migration.whereIn(team.project, routes), 'rollout')`. `approve` and `done` call `migration.act(itemId, id, act, null, routes, 'rollout')`, where `not-open` is a no-op. `summarise` calls `coord.raiseItemWithMail(rolloutSummaryInput(outcomes), now, 'ccrc', (id) => plan.recordRolloutSummaryInTx(id, now))`, where `outcomes[i].moved` counts move rows with a `driftEventsOf(bindingId, appliedAt)` event whose field is in `ISSUE_MOVE_FIELDS`.
    - (d) After each write, `notice(rolloutFeed(...), 'record-only', { degraded })`.
  - `status(routes)` is (c)'s facts with no write and no Linear read. An unreadable setting answers null.
- `server.ts`: `deps.linearMigration?.useSerial(coordRoutes.serial)`, beside the other late bindings. `index.ts`: `rollout: { viaFleet: (ids) => linearJournal.viaFleet(ids), notice }`.

**Restart boundaries.** Every decision is read from stored rows: the migrations and `startedBy`, `linear_rollout`, the
shares, and each report's `failed` and `reread`. In memory are only `restUntil`, the open measuring cursor and the
consecutive outside-grammar counts, so a restart costs re-reads and never a repeated write. The summary's raise and
its record are one transaction. An `act` is one transaction, the item's settle and the row. A feed line written after
it can be lost to a crash; the item's note stays as the audit.

- [ ] **Step 1: Pin `workspaceOfProject`'s answers** (`slot`, `team-ambiguous`, `unmeasured`, no slot) in `migration-workspace.test.ts`, green on the old code. Commit alone: `test(linear): pin workspaceOfProject before the split (D-<rollout-lane>)`.
- [ ] **Step 2: Write the failing lane tests** on `migRig`, with TEAM-A as the pilot in `ws-a`, TEAM-B and TEAM-C in `ws-a`, TEAM-D in `ws-b`, and a fake `viaFleet` and `notice`. Each names its red assertion on rows or calls, never a module-not-found:
  - "no start while the pilot's reportDoneAt is null": `expect(rolloutRows()).toHaveLength(0)`.
  - "start once it is set": `expect(rolloutRows()[0]).toMatchObject({ teamKey: 'TEAM-B', startedBy: 'rollout' })`.
  - "later done row": TEAM-A's report is open and an operator-started TEAM-D is applied and done. No rollout row.
  - "reversed pilot": TEAM-A is put back, then TEAM-D is done by hand. No rollout row.
  - "approves its own map with the rollout note and one feed line".
  - "done at once: no follow-up mail; an unsolicited map-propose is refused".
  - "terminal case then next team": TEAM-B has a close refused `linear-invalid`. TEAM-B is applied with `failed` listed and its report is done; on the next tick TEAM-C starts.
  - "uncertain case": TEAM-B has a state write that timed out and a re-read refused on every tick. `expect(calls.filter(isStateWrite)).toHaveLength(1)`, no rollout row for TEAM-C, and `status.hold === 'write-uncertain'`.
  - "one executor": TEAM-B is done, then the operator asks Put back on TEAM-B's settled report while the lane's TEAM-C is applying. The door answers `migration-in-flight`. After TEAM-C settles, Put back of TEAM-B runs, and no TEAM-D start appears until it ends.
  - "off": the team in flight finishes, nothing new starts, and On again resumes.
  - "no owner": TEAM-B has no live owner. No share read for TEAM-B, one owner item, and TEAM-C is measured and started. When TEAM-B's owner comes live, TEAM-B is started.
  - "share read": a 429 records no share and rests. A capped team is `too-many`, ranked last and still started.
  - "unresolved": a project whose team is ambiguous is listed. The summary lists it as unresolved, and the status is `finished-unresolved`.
  - "the lane never calls return or put-back" (a spy).
  - **"production interleave"**, one fixture, in order:
    1. The pilot is done.
    2. TEAM-B's owner leaves after the start, so it holds `owner-missing`.
    3. The owner returns.
    4. A routing change pins TEAM-C's project to `ws-b`.
    5. The operator approves TEAM-B's map first, so the lane's approve is a no-op.
    6. A restart, as a new `LinearMigration` on the same database.
    7. The lane marks done.
    8. TEAM-C and TEAM-D migrate.
    9. Every re-read of TEAM-B's closed issues is refused for good.
    10. A second restart in the middle of collecting.
    11. The summary.

    Assertions: one row per team; one approval per map; `report.reread` holds `unknown` for each refused issue; one summary item; `summaryItemId` is set once; and, after step 7, `summaryItemId` is null while TEAM-B's row is applied and done (the first post-pilot evidence is distinct from completion).
- [ ] **Step 3: Run them and see them fail**, then implement, then run slice A green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/migration-rollout.test.ts test/migration-workspace.test.ts test/migration-apply.test.ts test/migration-propose.test.ts test/migration-putback.test.ts test/migration-policy.test.ts test/migration-slots.test.ts test/migration-map-identifier.test.ts test/rings/outward-edges.test.ts`.
- [ ] **Step 4: Prove red-first.** Mutants:
  - acts outside `serial` (an ordered spy in "one executor" goes red).
  - routes reused from before the serial ("production interleave" step 4 goes red).
  - `unknown` read as `closed` (the `reread` assertion goes red).
  - the share measured for a `noOwner` team ("no owner" goes red).
  - drop `recordRolloutSummaryInTx` ("one summary item" goes red).
- [ ] **Step 5: Commit** `feat(linear): the rollout lane migrates each team after the pilot (D-<rollout-lane>)`.

### Task 6: The switch's door and the status

**Files:** modify `server/src/coord/hierarchyRoutes.ts`, `server/src/auth/gate.ts` (claim 8378). Tests:
`server/test/hierarchy-routes.test.ts`, `server/test/auth-gate.test.ts` (claim 8378).

**Interfaces:**
- `POST /api/hierarchy/rollout` takes a closed body, `{ value }` in `AUTO_TICKET_CHOICES`, through one renamed parser shared with `auto-tickets`. Inside `serial` it calls `setRolloutChoice` and reads back; unreadable is `write-failed`. It answers `{ ok: true, rollout: { value, updatedAt } }`. Session-gated, no box token, no account gate.
- `GET /api/hierarchy` adds `rollout` only when `rolloutStatus(routes)` is not null.

- [ ] **Step 1: Write the failing tests:**
  - "a body that is not exactly { value } is refused".
  - "on and off persist and are answered".
  - "GET carries rollout.status.word".
  - "an unreadable setting leaves rollout out": `expect(body).not.toHaveProperty('rollout')`.
  - The gate's count goes up by one, and the route is session-gated, not EXEMPT.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/hierarchy-routes.test.ts test/auth-gate.test.ts test/box-token-census.test.ts`.
- [ ] **Step 3: Prove red-first.** Mutant: the parser accepts any string ("not exactly { value }" goes red).
- [ ] **Step 4: Commit** `feat(linear): the rollout switch's door and status (D-<rollout-console>)`.

### Task 7: The console

**Files:** create `pwa/src/screens/settings/RolloutSwitch.tsx` and `pwa/test/rollout-switch.test.tsx`. Modify
`pwa/src/fleet/hierarchyWords.ts`, `pwa/src/ledgers/migrationWords.ts`, `ProjectLinkingCard.tsx`, `pwa/src/lib/api.ts`
(claim 8378), `ItemActs.tsx` and `LinearItemControls.tsx`. Tests: `pwa/test/project-linking-card.test.tsx`,
`pwa/test/linear-item-controls.test.tsx`.

**Interfaces:**
- `ROLLOUT_TEXT`.
- `rolloutStatusLine(s: RolloutStatus): string`: one sentence per word and hold, naming the team, the next team, the passed-over teams and the unresolved teams.
- `WAITING_WHY_WORDS` gains `write-uncertain` and `no-state`.
- `api.saveRollout(value)`.
- `RolloutSwitch({ rollout, onSaved })`: `LinearBehaviour`'s save and refusal pattern, drawn in the Behaviour block only when `answer.rollout` is present.
- `linearOf` also admits a `linear-report` action on an item in state `done`. `LinearItemControls` then draws Put back only.

- [ ] **Step 1: Write the failing tests:**
  - The switch flips and saves.
  - A refusal keeps the old value and shows the line.
  - There is no switch without `rollout`.
  - Each word renders its line.
  - "a settled report shows Put back and not Done": `expect(screen.queryByText(T.done)).toBeNull()`.
  - "a settled map shows nothing".
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-switch.test.tsx test/project-linking-card.test.tsx test/linear-item-controls.test.tsx test/linear-behaviour.test.tsx`. Also run `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json`.
- [ ] **Step 3: Prove red-first.** Mutant: `linearOf` admits every settled Linear item ("a settled map shows nothing" goes red).
- [ ] **Step 4: Commit** `feat(pwa): the rollout switch, its status, and Put back after the rollout's Done (D-<rollout-console>)`.

### Task 8: Task note and the whole-branch gate

- [ ] **Step 1:** Write `docs/superpowers/programs/linear-hierarchy/w9-auto-rollout.md`. It cites this plan's deviation entries by number, the killed-mutant counts, and the "Where the design and the code disagree" list.
- [ ] **Step 2:** Run `git fetch origin main`, then the deviation guard alone: `cd server && ccrc test -- ./node_modules/.bin/vitest run test/deviation-refs.test.ts`.
- [ ] **Step 3:** Run slice B: `test/plan-store.test.ts test/plan-routes.test.ts test/plan-sync.test.ts test/plan-sync-policy.test.ts test/linear-hierarchy-ops.test.ts test/linear-rate.test.ts test/single-definition/plan.test.ts test/typecheck-tests.test.ts`. Also `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json` in `server`.
- [ ] **Step 4:** Re-measure the schema slot. Check mail. Push once, and open a DRAFT pull request.

## Where the design and the code disagree

1. **The spec's pilot** (the oldest applied row with its report done) lets a later done row stand in. P1 replaces it.
2. **`failed` has no writer**, and one bad write held every later team. P4 ends that issue's write with a recorded
   outcome. It keeps the team's state `applied`, so Put back stays.
3. **Put back on a settled report** could run beside another team's apply. P5 adds the shared exclusion.
4. **The follow-up rule was written twice.** P6 makes it one predicate.
5. **The share limiter and Linear's 429 were one word.** Task 4 splits them.
6. **The console hid Put back on a settled report.** P9 keeps it.
7. **The switch's place.** The spec says Settings › Linear, but the shipped Behaviour block is on the Project linking
   card, so the switch goes beside it.
8. **`viaFleet` answers empty on a read failure.** The issues then read as unmarked, which only moves the team later in
   the order. Noted, not changed.
9. **Share reads.** The spec reads every share at the start. P7 reads each ready team just before its workspace is
   picked from, and never reads a team with no owner.

## Live acceptance (not claimed by merge or fixtures)

- **`auto-rollout-landed`:** the first team the lane migrates after the pilot. Its row has `startedBy = 'rollout'`,
  `appliedAt` and `reportDoneAt` set, and its report item was settled with the rollout's note.
- **`teams-migrated`:** the summary item, recorded once in `linear_rollout.summaryItemId`, with zero unresolved teams.
  It is separate, later evidence. The production fixture pins that the first never stands for the second.
