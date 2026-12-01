# Linear automation wave 9, the automatic rollout: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** after the operator marks the proven pilot team's migration report done, a server lane migrates every other
linked Linear team, one at a time, in a fixed order. It records the problems it meets, ends a write that is proved to
have failed with a recorded outcome, and records a team that cannot get its hierarchy as a failed cutover. It raises
one summary when nothing is left to start, and records completion separately, only once a fresh measurement proves
every team migrated.

**Architecture:** one pure decider (`server/src/linear/rolloutPolicy.ts`, L1) answers one step from plain data. One
delivery class (`server/src/linear/rollout.ts`, L4) runs that step at the end of the existing migration lane's tick.
It runs inside the coordination serialiser, with the routes and the owner freshly measured, and it acts through the
migration's own `start` and `act`, the path the console uses. The migration executor gains five things:
- one shared decision of whose turn the executor is (an apply in progress, then a queued Put back, then an approved
  apply);
- one follow-up predicate;
- a terminal outcome per issue, granted only after a fresh read proves the write did not land;
- a failed-cutover outcome for a hierarchy that cannot be built;
- a bounded send budget that ends in an explicit hold.

Each new fact has one writer in `server/src/coord/planStore.ts`. Wire additions are optional fields.

**Tech stack:** TypeScript, `node:sqlite` (`CoordStore`, synchronous), Fastify, React (PWA), vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3 to §5 (approved, with the operator's
no-stop ruling of 2026-11-30), and `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md` §10 (§10.2: the
pilot is the team of ccrc's own repository). Programme `linear-hierarchy`, epic `automation`, ticket
`w9-auto-rollout`, checkpoint `auto-rollout-landed`.

## Global Constraints

- The lane never stops for problems. There is no map bound, no clean-report wait, no observation window and no stop
  item. It records problems and moves to the next eligible team (the operator, 2026-11-30).
- The lane does nothing until the proven pilot's report is done by the operator. The coordinator never marks it
  (clause 22).
- "Migrate the other teams automatically" is On by default. It takes effect only after that. Off starts no new team
  (no share reads, no starts). The team in flight still finishes, and the summary and the completion record still run.
  Reshape, Return and Put back stay the operator's.
- **Order:** the pilot's workspace first, then the others. Within a workspace, the smallest hand-edited share goes
  first. A share above `0.2` marks a team "edited by hand", which orders the team and never excludes it.
- **One physical executor:** at most one migration does Linear writes at a time, whether it is applying or putting
  back. A Put back the operator asks for while another team runs is kept and drained before any new start.
- A failed cutover or a put back team is never retried automatically. It never counts as migrated.
- The coordinator's clause 22 is unchanged.
- `CoordStore` stays synchronous. Decide in L1, act in L4. L0 `shared/*.ts` imports nothing. `rolloutPolicy.ts`
  makes runtime imports only from `shared/*`, `server/src/linear/migrationPolicy.ts` and
  `server/src/linear/planSyncPolicy.ts`, and every other import is `import type`. `server/test/rings/outward-edges.test.ts`
  runs in Task 1's slice.
- Wire additions are optional. `FLEET_PROTO` stays as it is. An absent field never reads as Off, none or complete.
- Public repository: fixtures use `TEAM-A`…`TEAM-D`, `ws-a`, `ws-b`, `coord-a`, `project-a`, and the release source
  `owner-a/repo-a`. No private names, hosts, paths, tracker ids or links anywhere.
- Fixture homes and `server/test/migrationRig.ts` only. No live Linear call, probe, capture or deploy. No real team's
  migration. No new credential.
- Every test and typecheck runs through `ccrc test --` with package-local binaries:
  `./node_modules/.bin/vitest run --maxWorkers=2 <files>` and `./node_modules/.bin/tsc --noEmit -p <tsconfig>`. At most
  twelve files and two workers per slice. The deviation guard runs alone after a fresh `git fetch origin main`.
- Commit subjects name only the deviation numbers issued at the go. No commit carries a placeholder, and nothing is
  committed before the numbers are issued.

## Review Focus

1. **An install whose first Reshape was an unrelated team, already done, or the pilot's key done in another
   workspace.** Neither unlocks the lane. Pinned in Task 1 (`pilotOf`) and at the production seam in Task 5.
2. **A write whose outcome is unknown and whose send budget is spent.** It stays an explicit hold until a read
   reconciles it, and a later definitive refusal never turns it into a failure. Pinned in Task 2 (`issueVerdict`) and
   Task 4 ("uncertain").
3. **A hierarchy object that cannot be built after earlier moves landed.** The team becomes a failed cutover, with no
   managed effects, with Put back for what landed, and the next team starts. Pinned in Task 4 and Task 5.
4. **Put back asked while another team applies, then a restart.** Exactly one reversal runs, after that apply ends and
   before any new start. Pinned in Task 2 (`executorTurn`) and Task 5.
5. **A share read or a summary re-read refused for good, or 429 again and again.** It is bounded, shown and passed:
   other ready teams go on, and the one summary is still raised. Pinned in Task 5.

---

## What exists, read on `origin/main` 8169ea24d397f1e60a265b2d7e6aa6d001ffe5c8

| Fact | Where |
|---|---|
| Start, propose, act (approve, return, put-back, done) and the 30 s lane tick, which runs `applyTick` for every `approved` or `applying` row and `putBackTick` for every `applied` row with Put back asked | `server/src/linear/migration.ts#LinearMigration` |
| `migrationSettled` counts an `applied` row whose report is done as settled even after Put back is asked. `putBackVerdict` checks only for a later row of the same team. The item door accepts `put-back` on a settled report item | `server/src/linear/migrationPolicy.ts`, `server/src/coord/hierarchyRoutes.ts` |
| The follow-up rule is written twice: in `waits` (the map-entry path) and in the tick's mail and shed conditions | `migration.ts#waits`, `#tick` |
| The migration state `failed` has no writer. A close refused for good is retried every tick. An entry whose target object's binding failed waits forever | `migration.ts#closeIssue`, `#applyTick` |
| `managedTeams` selects `state = 'applied'`. `finishApply` raises the report item and calls `setPlanRequired` | `server/src/coord/planStore.ts#managedTeams`, `migration.ts#finishApply` |
| The plan sync's failure table: rate limits and transport words hold; `malformed` and an outside-table `unreachable` count as possibly sent and fail the binding after `PLAN_SYNC_BACKOFF_MS.length` answers; other refusals fail the binding at once. Creates carry a request id: a create that landed before answers `conflict` and is adopted, never failed | `server/src/linear/planSync.ts#onFailure`, `server/src/linear/ccrcCall.ts` (`detail: 'conflict'`) |
| A close's comment carries a request id (`uuidOf(migration:<id>:<issue>:comment)`). A `conflict` answer counts as sent | `migration.ts#closeIssue` |
| The share limiter's refusal and Linear's 429 return the same `rate-limited` | `ccrcCall.ts#run` |
| The page cap and a failed read both answer `unreachable` | `migration.ts#readOpenIn` |
| The release source, `owner/repo`, is read at runtime from the installed tree or the environment (`ReleaseSourceRead`). Each project's repository slug is measured (`linkingOf(p).measured`) | `server/src/config.ts`, `server/src/linking/visibilityLane.ts` |
| The coordination serialiser `coordRoutes.serial` is late-bound by `server.ts` into lanes built earlier | `server/src/server.ts` |
| The drift events of a binding, and an issue's owned fields | `planStore.ts#driftEventsOf`, `server/src/linear/driftPolicy.ts#OWNED_FIELDS` |
| The console draws Linear controls on open items only. A project row links its team's newest migration item | `pwa/src/ledgers/ItemActs.tsx#linearOf`, `migrationPolicy.ts#hierarchyStateOf` |

## Decisions this plan makes

| # | Decision | Chosen, and why |
|---|---|---|
| P1 | The pilot's witness | Two independent measurements must agree. The release source's `owner/repo` (the repository ccrc installs and updates from) is one. A linked project's measured repository slug is the other: equal, ASCII case-insensitive, is "ccrc's own repository" (§10.2). The routing store must resolve that project, or every project so measured, to exactly one workspace and team key. That team must have at least one migration row in that workspace (the corroboration that it was reshaped). Then the lane persists the identity once (`linear_rollout.pilotWorkspaceId`, `pilotTeamKey`, `pilotProject`, `pilotAdoptedAt`), and every later gate reads the persisted identity. A later measurement that names another team holds `pilot-unproven: relinked`; it never silently switches. Evidence absent (no release source, no project measured as ccrc's own, its route unresolved, not reshaped yet) or contradictory (two teams) holds `pilot-unproven` with the reason. There is no row ordering, no hard-coded team or row, and no operator chore when the measurements exist |
| P2 | The pilot is done | The newest row of the persisted team in its workspace is `applied`, `reportDoneAt !== null`, `putBackAskedAt === null`. A repeat Reshape of the pilot is still the pilot and needs its own completed report. A `failed` or put back newest row holds `pilot-reversed` |
| P3 | Whose migration the lane acts on | Only those it started: the new nullable `linear_migrations.startedBy` (`'rollout'`; null or `'operator'` reads as the operator's). It waits behind the operator's (`by-hand`) |
| P4 | The switch's store | The same one-row `linear_rollout`. An absent row or a null choice reads On. An unreadable row holds `unmeasured` |
| P5 | One executor | `executorTurn(rows)`, one L1 decision used by the tick: an `applying` row first (an apply in progress finishes), then the oldest queued Put back (`putBackAskedAt` set, state `applied` or `failed`), then an `approved` row, else idle. The tick runs only that turn's Linear work. `migrationSettled` counts a queued Put back as unsettled, so `startVerdict` refuses every start, manual or automatic, until it drains. `putBackVerdict` takes `applied` or `failed` and keeps its later-row refusal; it no longer cares what else is in flight, because the request is kept and queued. Reshape and the lane both call `start` and `act` inside `coordRoutes.serial`, after a fresh routing read taken inside it |
| P6 | Follow-up maps | One L1 predicate, `awaitsFollowUp(m)`, for `waits` and the tick's mail and shed paths. It is false for a rollout team |
| P7 | A write the executor gives up | An issue's write ends only when the refusal is definitive (`linearFailureClass` is `fail`, `maybeSent: false`) and a fresh read of the issue shows its `before` on the snapshot fields. A fresh read is the operation-specific evidence, so an earlier unknown attempt can never be classed as failed because a later refusal is definitive. The adopted binding is first set aside inside its key's flight (ticket put back, binding retired). Then the issue goes into the durable `report.failed`. A read showing the expected result marks the row applied. A read showing anything else marks it skipped. **Unknown** outcomes (`maybeSent: true`, `timeout`, `unreachable`, `malformed`, outside-table, a `pending` journal row, a crash between the send mark and the answer) are never terminal. Each state or comment send first increments the row's durable `after.sends`. Once `sends` reaches `MIGRATION_SEND_BUDGET` (= `PLAN_SYNC_BACKOFF_MS.length`) with no read reconciling it, nothing more is sent, and the migration holds with the reason `write-uncertain` until a read reconciles. The comment's request id and the `conflict` handling stay as they are. A relation is evidence only, as today: its send is marked before it goes, and it is never resent. An adopted binding the sync failed is treated the same way: read first, then applied, failed or skipped |
| P8 | A hierarchy that cannot be built | A failed cutover happens when an object the apply needs has its binding failed with a definitive word: a programme, epic or checkpoint the map declares, the epic a leaf targets, or the Upkeep epic. Creates carry a request id, so an earlier create that landed answers `conflict` and binds, never fails. A binding failed `malformed` is unknown and holds `write-uncertain`. The cutover is safe to end only when no row has an unreconciled send (the P7 rule) and every unapplied adopted row is set aside in its key's flight. Then, in one transaction, the migration becomes `failed`, with `report.failure = { word, object, at }`, and an open `linear-report` item is raised ("failed cutover", with Put back and Done). There is no `finishApply`: no `planRequired`, and no `managedTeams` entry, since that selects `applied` only. Put back reverses the moves that landed (`putBackTick` from `applied` or `failed`). The lane never marks a failed report done and never restarts the team. The team stays the operator's (Reshape) |
| P9 | Issue failures | A team whose issues failed under P7 but whose hierarchy stands finishes `applied`: "migrated with issue failures", a success, listed in its report and the summary |
| P10 | Ranking reads | Only ready teams are read: route resolved, owner live, not migrated, failed or put back. A read is at most `MIGRATION_CALLS_PER_TICK` pages a tick, only while the lane is not resting. The cursor is kept in memory. A non-rate refusal defers the team (`linear_rollout_shares` with word `deferred`, `attempts`, `retryAt`, backoff `SHARE_RETRY_MS = [5 min, 15 min, 1 h, 6 h]`). Other ready teams go on, and a deferred team is retried when due. After `SHARE_READ_ATTEMPTS = 4` the share is final `unreadable`, and the team is listed unresolved ("its issues could not be read") and never started by the lane. A 429 honours Retry-After and counts no attempt. Before a share is stored, the team is re-proved, under fresh routes, to be the same resolved, remaining team. A final row (`measured`, `too-many`, `unreadable`) is never replaced |
| P11 | The summary | It is raised once, when nothing is in flight, no team is ready or due for a share read, and the bounded re-reads are done. It lists each team as migrated, migrated with issue failures, failed cutover, put back, waiting for an owner, or unresolved, with the five problems. Re-reads: up to `REREAD_ATTEMPTS = 3` per closed issue, each one counted, a 429 included. After that, or on a non-rate refusal, it is `unknown`. A team that becomes ready during collection starts first, because the step order puts start before collect. Before a sample is stored, the row is re-proved (still the team's newest, still `applied`, no Put back asked, key still absent), and only that key is merged into the fresh report |
| P12 | Completion (`teams-migrated`) | `linear_rollout.completedAt` is written once, in the serialiser, from fresh facts. The routing is fully measured. Every linked team, the pilot included, resolves. Every team's newest row is `applied` with its report done. No team is unresolved or waiting. Failed cutovers and put back teams never count. It is written in the summary's transaction when already true, or by a later tick when a team that was waiting or unresolved later migrates. It raises no second summary. Status `complete`. The first post-pilot success (a rollout row `applied` with its report done) is separate, earlier evidence |
| P13 | Put back after the lane's Done | A settled `linear-report` item keeps Put back (not Done) while its migration is `applied`. It is reachable from the project row's link, the item page and the summary. A failed cutover's report stays open |
| P14 | The switch's door | `POST /api/hierarchy/rollout` `{ value }`: session-gated, no box token, no account gate, the `auto-tickets` door's shape |

## Deviations found

The numbers are issued at the go and filled in here. The task note cites them. No commit is made before then.

- **rollout-lane.** The rollout lane, its proven pilot (P1, P2) and `startedBy` (P3). The switch row, the pilot
  witness, the summary and the completion record (P4, P11, P12). The ready-only, deferred and bounded share reads
  (P10). This replaces the spec's pilot ("the oldest applied row with its report done"), which a later or unrelated
  done row could satisfy.
- **rollout-executor.** One executor turn, with Put back queued and drained before a start (P5). One follow-up
  predicate (P6). Terminal issue outcomes proved by a read, and the send budget that ends in an explicit hold (P7). The
  failed-cutover writer, with Put back from `failed` (P8, P9). The plan sync's failure table becomes an L1 function the
  sync and the migration share. Rate-limited says `share` or `linear`.
- **rollout-console.** The switch's door and status. Put back on a settled report (P13, P14).

---

## File structure

| File | Ring | Responsibility |
|---|---|---|
| `shared/plan.ts` | L0 | `MIGRATION_STARTERS`, `ROLLOUT_WORDS`, `ROLLOUT_HOLDS`, `PILOT_UNPROVEN_WHY`, `ROLLOUT_SHARE_WORDS`, `RolloutStatus`, `HierarchyAnswer.rollout?`, the `MigrationView` fields. New `MIGRATION_WAITING_WHY` words `write-uncertain` and `no-state` |
| `server/src/linear/planSyncPolicy.ts` | L1 | `linearFailureClass`, moved from `planSync.ts#onFailure` unchanged |
| `server/src/linear/migrationPolicy.ts` | L1 | `migrationSettled`, `executorTurn`, `putBackVerdict`, `awaitsFollowUp`, `issueVerdict`, `cutoverVerdict`, `failedReportItemInput`, `countsLine` export |
| `server/src/linear/driftPolicy.ts` | L1 | `ISSUE_MOVE_FIELDS` |
| `server/src/linear/rolloutPolicy.ts` (new) | L1 | `pilotOf`, `rolloutOrder`, `rolloutStep`, `rolloutComplete`, `rolloutSummaryInput`, the notes and the feed text |
| `server/src/linear/ops.ts` | as is | `isFleetMarked(description)` |
| `server/src/coord/schema.ts`, `server/src/coord/planStore.ts` | L3 | One migration entry. One writer per fact, on the port |
| `server/src/linear/ccrcCall.ts` | L3 | `from: 'share' \| 'linear'` |
| `server/src/linear/planSync.ts` | L4 | `onFailure` over `linearFailureClass` |
| `server/src/linear/migration.ts` | L4 | `executorTurn` in `tick`, the send budget, read-proved terminals, the failed cutover, Put back from `failed`, `by`, `useSerial`, the rollout hook |
| `server/src/linear/rollout.ts` (new) | L4 | `LinearRollout` |
| `server/src/coord/hierarchyRoutes.ts` | L4 | The switch door, `rollout` on `GET /api/hierarchy`, Reshape's `where` read inside `serial` |
| `server/src/server.ts` | L4 | One line: `deps.linearMigration?.useSerial(coordRoutes.serial)` |
| `server/src/index.ts` | L5 | The rollout deps (`viaFleet`, `notice`, `releaseSource: cfg.releaseSource`) |
| `server/src/auth/gate.ts` | comment | The route count, +1 |
| `pwa/src/fleet/hierarchyWords.ts`, `pwa/src/ledgers/migrationWords.ts` | L1 PWA | `ROLLOUT_TEXT`, `rolloutStatusLine`, the new waiting reasons, the failed-cutover words |
| `pwa/src/screens/settings/RolloutSwitch.tsx` (new), `ProjectLinkingCard.tsx` | L4 PWA | The one switch and the one status line |
| `pwa/src/lib/api.ts` | L3 PWA | `saveRollout` |
| `pwa/src/ledgers/ItemActs.tsx`, `LinearItemControls.tsx` | L4 PWA | Put back on a settled report |
| `docs/superpowers/programs/linear-hierarchy/w9-auto-rollout.md` (new) | doc | The task note, citing this plan's deviation entries |

**Schema and census.** There is one `MIGRATIONS` entry, at the next free slot at the push. `main` holds 146, and the
Flows wave 2 PR is renumbering to 147, so re-measure:
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`. The `auth/gate.ts` header
and `auth-gate.test.ts`'s count go up by one. `box-token-census.test.ts` does not change. `server.ts` gains one line.
`schema.ts` stays under 40 code lines. `watch.ts`, `shared/api.ts` and `shared/ledgers.ts` are untouched.

**Claims measured 2026-12-01.** Claim 8378 (Flows wave 2, in the landing line) holds `server/src/auth/gate.ts`,
`server/test/auth-gate.test.ts`, `server/test/coord-db.test.ts` and `pwa/src/lib/api.ts`. If it still stands before
Tasks 3, 6 and 7, I send its holder a unified diff against a measured `origin/main` sha and wait for consent. Every
other path is claimed by this run at the go.

---

### Task 1: The rollout's words and its decider (L0, L1)

**Files:** modify `shared/plan.ts`; create `server/src/linear/rolloutPolicy.ts` and `server/test/rollout-policy.test.ts`.

**Interfaces (produced):**
- `shared/plan.ts`:
  - `MIGRATION_STARTERS = ['operator', 'rollout']`. `type RolloutChoice = AutoTicketChoice`.
  - `ROLLOUT_WORDS = ['unmeasured', 'pilot-unproven', 'pilot-open', 'pilot-reversed', 'migrating', 'by-hand', 'off', 'measuring', 'waiting-owner', 'waiting-share', 'collecting', 'summarised', 'complete']`.
  - `ROLLOUT_HOLDS = ['map-waiting', 'owner-missing', 'live-wave', 'write-uncertain', 'put-back-queued', 'applying']`.
  - `PILOT_UNPROVEN_WHY = ['no-release-source', 'no-own-project', 'own-route-unresolved', 'contradictory', 'not-reshaped', 'relinked']`.
  - `ROLLOUT_SHARE_WORDS = ['measured', 'too-many', 'deferred', 'unreadable']`.
  - `interface RolloutStatus { word; hold: RolloutHold | null; why: PilotUnprovenWhy | null; team: string | null; next: string | null; waitingOwner: string[]; waitingShare: string[]; unresolved: string[]; summaryItemId: number | null; completedAt: number | null }`.
  - `HierarchyAnswer.rollout?: { value; updatedAt; status: RolloutStatus }`.
  - On `MigrationView`: `startedBy?`, and on its `report`: `failed?: { identifier; word; at }[]`, `failure?: { word; object; at }`, `rateLimited?`, `reread?: Record<string, 'reopened' | 'closed' | 'unknown'>`.
  - Every new word goes into `isPlanKebab`.
- `rolloutPolicy.ts`, over plain data. The L4 caller resolves the routes, owners, slugs and marks:
  - `RolloutRow { id; workspaceId; teamKey; state; startedBy; itemId; reportItemId; reportDoneAt; putBackAskedAt; waitingWhy: MigrationWaitingWhy[] }`.
  - `PilotEvidence { release: { owner: string; repo: string } | null; ownProjects: { project: string; route: { workspaceId: string; teamKey: string } | 'unresolved' }[]; persisted: { workspaceId; teamKey; project } | null }`. `ownProjects` lists the projects whose measured slug equals the release source.
  - `pilotOf(e: PilotEvidence, rows: readonly RolloutRow[]): { kind: 'unproven'; why: PilotUnprovenWhy } | { kind: 'adopt'; pilot: { workspaceId; teamKey; project } } | { kind: 'open' | 'reversed' | 'done'; pilot; rowId: number }`. With a pilot persisted, a measured `ownProjects` route naming another team is `relinked`, and an empty or unresolved list does not unseat it. With none persisted, it adopts only from exactly one distinct resolved team that has a row in its workspace. The newest row of that team in that workspace decides `open`, `reversed` or `done`.
  - `TeamRef { workspaceId; teamKey; project }`. `TeamShare { workspaceId; teamKey; open; unmarked; word; attempts; retryAt: number | null }`.
  - `TeamsRead { ready; noOwner; ownerUnmeasured; unresolved: { teamKey: string; why: 'team-ambiguous' | 'no-slot' | 'share-unreadable' }[] }`, or `{ unmeasurable: true }`.
  - `rolloutOrder(ready, shares, pilotWorkspace, now): { measure: TeamRef | null; pick: TeamRef | null; waitingShare: TeamRef[] }`. Workspaces go in order: the pilot's, then by id. In the first workspace holding a ready team that is measurable or due:
    - `measure` is its first team, by key, with no share, or deferred and due.
    - `pick` is the team with the lowest `unmarked / open` once every non-deferred ready team there is measured. `too-many` comes after `measured`, and ties go by key.
    - Deferred, not-yet-due teams are `waitingShare`, never measured or picked. An `unreadable` share is excluded by the caller and listed unresolved.
  - `rolloutComplete(f): boolean` (P12), over `RolloutFacts`.
  - `rolloutStep(f: RolloutFacts): { step: RolloutStep; ownerItems: TeamRef[]; status: RolloutStatus }`.
  - `RolloutFacts { choice; pilot: ReturnType<typeof pilotOf>; rows; teams; shares; ownerLive(ws, key): boolean | null; summaryItemId; completedAt; collectLeft: number; now }`.
  - `RolloutStep`: `hold`; `adopt-pilot`; `approve` and `done` (`{ migrationId; itemId }`); `measure` and `start` (`{ team }`); `collect`; `summarise`; `complete`.
  - `TeamOutcome { teamKey; workspaceId; migrationId; reportItemId; outcome: 'migrated' | 'migrated-with-failures' | 'failed-cutover' | 'put-back' | 'waiting-owner' | 'unresolved'; startedBy; pilot; failed; failure; reopened; unknown; moved; left; skipped; rateLimited }`. Then `rolloutSummaryInput(teams): RaiseItemInput` (`import type`): kind `do`, `action: null`, under `LINEAR_SYNC_PROGRAMME`, and the title counts each outcome.
  - `rolloutApprovalNote(c)`, `rolloutDoneNote(c)`, `rolloutFeed(act, team, detail)`.

The step order: the first that matches wins.
1. `choice` is `unreadable`, or `teams.unmeasurable`: hold `unmeasured`.
2. `pilot`: `unproven` holds `pilot-unproven` (with `why`). `adopt` adopts (once). `open` holds `pilot-open`, and `reversed` holds `pilot-reversed`.
3. **An unsettled row** (by P5's `migrationSettled`):
   - **A rollout row, `proposed`, with `itemId`:** approve.
   - **A rollout row, `applied`, with `reportDoneAt === null`, `putBackAskedAt === null` and `reportItemId`:** done.
   - **Any other rollout row:** hold `migrating`, with the `hold` reason. Its owner is not live: `owner-missing`; otherwise `map-waiting`. Then, from its waiting reasons, `live-wave` or `write-uncertain`. A queued Put back: `put-back-queued`. Otherwise `applying`.
   - **An operator's row:** hold `by-hand`.
   - The switch does not stop this rule.
4. `remaining` is the resolved teams, less the pilot team, less teams with any `applied`, `failed` or `put-back` row. `ownerItems` is the remaining `noOwner` teams.
5. If `choice === 'on'`: `rolloutOrder(remaining ready)`. `measure` measures (`measuring`), and `pick` starts.
6. If `summaryItemId === null`: when no remaining team is ready or due (`waitingShare` empty) and nothing is in flight, `collectLeft > 0` collects. Otherwise summarise.
7. If `completedAt === null` and `rolloutComplete(f)`: complete.
8. Hold: `complete`, `summarised`, `waiting-owner`, `waiting-share` or `off`, whichever applies.

- [ ] **Step 1: Write the failing table tests.** Each test name is its guard, and each names its red assertion.
  - `pilotOf`:
    - **"an unrelated first done row does not unlock":** TEAM-X has the lowest id and is done; the release source matches project-a on TEAM-A; TEAM-A's newest row has `reportDoneAt: null`. `expect(r.kind).toBe('open')`.
    - **"same key in another workspace does not unlock":** TEAM-A in `ws-b` is applied and done; the pilot is `ws-a`/TEAM-A, with its report open. `open`.
    - **"no release source":** `unproven`, `no-release-source`.
    - **"two own projects on two teams":** `contradictory`.
    - **"own route unresolved":** `own-route-unresolved`.
    - **"not reshaped yet":** `not-reshaped`.
    - **"adopt once, then a relink holds":** persisted TEAM-A, measured TEAM-C, gives `relinked`.
    - **"persisted survives an unlinked project":** the persisted pilot is still read.
    - **"a repeat attempt needs its own done report":** an earlier row is done, then put back, and the newest row is open. `open`. Once the newest row's report is done: `done`.
    - **"reportDoneAt null is open, set is done".**
  - `rolloutOrder`:
    - "pilot workspace first".
    - "share ascending, `too-many` after".
    - "a deferred team not yet due is skipped and another ready team is measured and picked": `expect(o.pick?.teamKey).toBe('TEAM-C'); expect(o.waitingShare.map(k)).toEqual(['TEAM-B'])`.
    - "due again: measured before pick".
    - "ties by key".
  - `rolloutStep`:
    - "nothing before the pilot is done".
    - "off finishes the team in flight".
    - "off starts and measures nothing, but summarises".
    - "no live owner: not measured, not picked, owner item listed, and the next ready team starts".
    - "a team that becomes ready during collection starts before collect".
    - "failed cutover and put back teams are never started".
    - "a queued Put back holds every start": `status.hold === 'put-back-queued'`.
    - "an operator row holds by-hand".
    - "a recorded problem never holds".
    - "the summary is raised once; complete is written once".
    - "complete is false with a failed cutover, a put back team, a waiting owner or an unresolved team, even when unresolved is empty".
  - `rolloutSummaryInput`: a pinned `why` for a six-outcome fixture.
- [ ] **Step 2: Run them and see them fail.** Run `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-policy.test.ts`.
- [ ] **Step 3: Implement**, and export `countsLine` from `migrationPolicy.ts`.
- [ ] **Step 4: Prove each guard red-first** with `mutation-run.py`. Each mutant names the assertion it reddens:
  - pilot = lowest row ("an unrelated first done row…").
  - match on the key only ("same key in another workspace…").
  - re-adopt on a relink ("…a relink holds").
  - use any done row of the team ("a repeat attempt…").
  - measure a deferred, not-yet-due team ("a deferred team…").
  - collect before start ("…starts before collect").
  - count a failed cutover as migrated ("complete is false…").
  - drop the queued Put back check ("a queued Put back…").
- [ ] **Step 5: Run green**, adding `test/single-definition/plan.test.ts` and `test/rings/outward-edges.test.ts`.
- [ ] **Step 6: Commit:** `feat(linear): the rollout's decider and words (D-<rollout-lane as issued>)`.

### Task 2: The executor's shared rules (L1)

**Files:** modify `server/src/linear/migrationPolicy.ts`, `server/src/linear/planSyncPolicy.ts`,
`server/src/linear/planSync.ts` and `server/src/linear/driftPolicy.ts`. Tests: `server/test/migration-policy.test.ts`,
`server/test/plan-sync-policy.test.ts`, and `server/test/plan-sync.test.ts` (characterization).

**Interfaces (produced):**
- `MigrationFacts` gains `putBackAskedAt` and `startedBy`.
- `migrationSettled(m)` is true for `put-back`, or for `failed` or `applied` with no Put back asked, where `applied` also needs `reportDoneAt !== null`.
- `executorTurn(rows): { kind: 'apply' | 'put-back'; id: number } | { kind: 'idle' }`. An `applying` row comes first (the lowest id if, impossibly, there are two). Then the oldest `putBackAskedAt` row in `applied` or `failed`. Then the lowest-id `approved` row.
- `putBackVerdict(m, rows)` admits `applied` or `failed`. The later-row refusal stays.
- `awaitsFollowUp(m)` is false for `startedBy === 'rollout'`.
- `linearFailureClass(out): 'hold' | 'outside-grammar' | 'not-configured' | 'unauthorised' | 'fail'`. It is `onFailure`'s switch, moved as is.
- `issueVerdict(o: { refusal: { word; maybeSent: boolean; outsideTable?: true } | null; sends: number; read: IssueSnapshot | 'gone' | 'unread'; before: IssueSnapshot; expect: Partial<IssueSnapshot> }): 'applied' | 'terminal' | 'skip' | 'resend' | 'hold'`.
  - A read that matches `expect` is `applied`.
  - A read that matches `before` with a definitive refusal (class `fail`, `maybeSent: false`) is `terminal`. It is `resend` when there is no definitive refusal and `sends < MIGRATION_SEND_BUDGET`. Otherwise it is `hold`.
  - `unread` is `hold`.
  - `gone`, or anything else, is `skip`.
  - The read always comes first, so an unknown earlier attempt is never classed as failed by a later definitive refusal.
- `cutoverVerdict(o: { failedObject: { word: string; object: string } | null; unreconciled: number; unfenced: number }): 'fail' | 'hold' | 'go-on'`. It is `fail` only with a definitive failed object and both counts zero. With a failed object otherwise, it is `hold`. With none, it is `go-on`.
- `failedReportItemInput(migrationId, team, counts, failure): RaiseItemInput`: verb `linear-report`, the title `Linear migration failed for team ${team}`, and a `why` naming the object and its word and saying Put back reverses the moves that landed.
- `ISSUE_MOVE_FIELDS = ['teamKey', 'projectId', 'milestoneId', 'parentId']`.

- [ ] **Step 1: Pin `onFailure` per word**, green on the old code. Commit it alone: `test(linear): pin the plan sync's failure table before the move (D-<rollout-executor as issued>)`.
- [ ] **Step 2: Write the failing tests:**
  - "a queued Put back on a settled report holds every start": `expect(startVerdict(rows, 'TEAM-C', 'ws-a')).toMatchObject({ ok: false, word: 'migration-in-flight' })`.
  - **"executorTurn: an applying row finishes before a queued Put back":** `expect(executorTurn([applyingB, askedA])).toEqual({ kind: 'apply', id: B })`.
  - **"then the Put back, before an approved row":** `{ kind: 'put-back', id: A }`.
  - "Put back is accepted while another team applies, and refused once the same team has a later row".
  - "Put back from failed".
  - "awaitsFollowUp is false for a rollout team".
  - **`issueVerdict`, table:** "maybe-sent, budget spent, read shows before: hold, never terminal": `expect(v).toBe('hold')`. "Definitive after an unknown attempt, read shows expect: applied". "Definitive, read shows before: terminal". "Unread: hold".
  - **`cutoverVerdict`:** "an unreconciled send holds": `expect(cutoverVerdict({ failedObject, unreconciled: 1, unfenced: 0 })).toBe('hold')`.
  - "linearFailureClass answers the sync's table".
  - "ISSUE_MOVE_FIELDS ⊂ OWNED_FIELDS.issue".
- [ ] **Step 3: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/migration-policy.test.ts test/plan-sync-policy.test.ts test/plan-sync.test.ts test/migration-putback.test.ts`.
- [ ] **Step 4: Prove red-first.** Mutants:
  - the old `migrationSettled`.
  - a Put back turn before an applying row.
  - `issueVerdict` terminal without the read.
  - `cutoverVerdict` ignoring `unreconciled`.
  - `awaitsFollowUp` without `startedBy`.
- [ ] **Step 5: Commit:** `feat(linear): one executor turn, read-proved terminals, and the shared failure table (D-<rollout-executor>)`.

### Task 3: The stored facts

**Files:** modify `server/src/coord/schema.ts` and `server/src/coord/planStore.ts`. Tests:
`server/test/plan-store-rollout.test.ts` (new) and `server/test/coord-db.test.ts` (claim 8378).

**Interfaces (produced, on `planStorePort`):**
- Schema:
  - `CREATE TABLE linear_rollout (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT, choiceAt INTEGER, choiceBy TEXT, pilotWorkspaceId TEXT, pilotTeamKey TEXT, pilotProject TEXT, pilotAdoptedAt INTEGER, summaryItemId INTEGER, summarisedAt INTEGER, completedAt INTEGER);`
  - `CREATE TABLE linear_rollout_shares (workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL, open INTEGER, unmarked INTEGER, word TEXT NOT NULL, attempts INTEGER NOT NULL, retryAt INTEGER, at INTEGER NOT NULL, PRIMARY KEY (workspaceId, teamKey));`
  - `ALTER TABLE linear_migrations ADD COLUMN startedBy TEXT;`
- `rolloutSetting(): { value; updatedAt; pilot: { workspaceId; teamKey; project } | null; summaryItemId; completedAt } | { unreadable: true }`. A missing row, or a null choice, reads `on`.
- `setRolloutChoice(value, by, at)`.
- `adoptRolloutPilot(p, at)`. It throws if a pilot is already set.
- `recordRolloutSummaryInTx(itemId, at)`. It throws if a summary is already set.
- `recordRolloutCompleteInTx(at)`. It throws if completion is already set.
- `teamSharesOf()` and `writeTeamShare(s)`. The one writer of the shares: it never replaces a final row (`measured`, `too-many` or `unreadable`).
- `insertMigration({ …, startedBy? })`.
- `MigrationReport` gains `failed?`, `failure?`, `rateLimited?`, `reread?` and `rereadTries?`, written by `setMigration` as today.

- [ ] **Step 1: Write the failing tests:**
  - "a missing row reads on".
  - "a bad choice is unreadable".
  - "the pilot is adopted once": the second call throws, and the first stays.
  - "the summary and completion are recorded once".
  - "a final share is never replaced; a deferred share becomes final".
  - "startedBy round-trips".
  - The `coord-db.test.ts` rewind case.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/plan-store-rollout.test.ts test/coord-db.test.ts test/plan-store.test.ts`.
- [ ] **Step 3: Prove red-first.** Mutants: drop each of the three once-throws, and make a final share replaceable.
- [ ] **Step 4: Commit:** `feat(linear): the rollout's stored facts (D-<rollout-lane>)`.

### Task 4: The executor

**Files:** modify `server/src/linear/ccrcCall.ts`, `server/src/linear/migration.ts` and
`server/src/coord/hierarchyRoutes.ts`. Tests: `server/test/linear-ccrc-call.test.ts`,
`server/test/migration-apply.test.ts`, `server/test/migration-putback.test.ts`, `server/test/migration-propose.test.ts`
and `server/test/hierarchy-routes.test.ts`.

**Interfaces:**
- `CcrcOpOutcome`'s rate arm requires `from: 'share' | 'linear'`. Every constructor is updated (about 34).
- `tick()` runs `mailForMap` for proposing rows and follow-ups through `awaitsFollowUp`. Then it runs exactly one `executorTurn`: `applyTick` or `putBackTick`.
- **Sends.** Before each state or comment send, `setMove(row.id, { after: { ...after, sends: sends + 1 } })`. A relation is marked `related: 'sent'` before it is sent and is never resent.
- **Reconcile and terminals.**
  - A row with no `appliedAt`, an earlier send, or a refusal: read it, then `issueVerdict`. `applied` stamps it. `terminal` adds the issue to `report.failed` (`setAsideAdopted` first for an adopted row, inside its key's flight, and the closer's row is `givenUp`). `skip` lists it skipped, as today. `resend` sends again. `hold` sets `waitingWhy[identifier] = 'write-uncertain'` and sends nothing.
  - An adopted row whose binding the sync failed is read first, the same way.
  - A missing directory state holds `no-state`.
- **Cutover.** Each tick computes `failedObject`: the first declared, targeted or Upkeep object whose binding in this workspace is `failed` with a definitive word. A binding failed `malformed` is a hold. It also computes `unreconciled` (rows with `sends > 0` and no `appliedAt`, `givenUp` or set-aside) and `unfenced` (unapplied adopted rows not yet set aside). Entries under the failed object are not written. Before `cutoverVerdict`, the tick sets aside each unapplied adopted row inside its key's flight. `fail`, in one `coord.raiseItemWithMail(failedReportItemInput(...))` transaction, does `setMigration(m.id, ['applying'], { state: 'failed', report: { ...report, failure } })` and sets `reportItemId`. Neither `finishApply` nor `setPlanRequired` runs.
- **Put back.** `putBackTick` runs from `applied` or `failed` and moves to `put-back`. Done accepts `failed`.
- **Counting.** `rateLimited` counts `from === 'linear'` only. `readOpenIn` goes through `callIn`, and its page-cap refusal adds `capped: true`.
- **`start` and `act`.** `start(project, where, by = 'operator')`. `act(itemId, id, act, note, routes = null, by = 'operator')`: with `by === 'rollout'`, only `approve` and `done` on a rollout row are allowed, carrying the rollout's note.
- **`useSerial(serial)`.**
- **`hierarchyRoutes.ts`.** Reshape reads `where` inside `opts.serial`. The `put-back` and `done` act arms are unchanged except for P5 and P8.

**Crash points.** Each write's evidence is in the database before the next step:
- The send mark is written before the call, so a crash after it reads as one more send, which is unknown.
- The outcome then comes from a read, never from memory.
- `setAsideAdopted` is one transaction.
- The failed state, the report and the item are one transaction.
- A put back's `revertedAt` is per row, as today.

The Linear journal's own pending and settled rows stay as they are, as an audit of each call.

- [ ] **Step 1: Write the failing tests:**
  - "share says share, a 429 says linear".
  - **"terminal issue then applied":** a close is refused `linear-invalid` and the read shows `before`. `expect(m.state).toBe('applied'); expect(m.report.failed).toEqual([expect.objectContaining({ identifier: 'TEAM-B-3', word: 'linear-invalid' })])`.
  - **"uncertain exhausts the budget and holds":** every state send times out, and each read shows `before`. `expect(stateSends()).toBe(MIGRATION_SEND_BUDGET); expect(m.state).toBe('applying'); expect(m.report.waitingWhy['TEAM-B-3']).toBe('write-uncertain')`. After one more tick, the count is unchanged.
  - **"a later definitive refusal after an unknown send that landed is applied, not failed":** the read shows `expect`, so `report.failed` is empty.
  - **"an adopted binding failed `malformed` is read first".**
  - **"failed structure after a landed move":** a leaf of epic E1 is applied, then E2's binding is failed `linear-invalid`. Expect:
    - `m.state === 'failed'` and `report.failure.object === 'epic:E2'`;
    - `managedTeams()` does not hold TEAM-B;
    - the `planRequired` spy is not called;
    - an open report item is raised;
    - Put back restores the E1 leaf: `expect(issue('TEAM-B-1').project).toBe(before.project)`.
  - **"failed structure with an unreconciled send holds".**
  - **"Put back asked during an apply runs after it":** the call order shows no put-back call before the apply's last call.
  - "an unsolicited follow-up for a rollout team is refused".
  - "Reshape reads its workspace inside the serial".
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/linear-ccrc-call.test.ts test/migration-apply.test.ts test/migration-putback.test.ts test/migration-propose.test.ts test/hierarchy-routes.test.ts`. Then `ccrc test -- ./node_modules/.bin/tsc --noEmit -p test/tsconfig.tests.json`.
- [ ] **Step 3: Prove red-first.** Mutants:
  - terminal without the read (the "landed" case goes red).
  - no budget stop (the send count goes red).
  - `finishApply` on a failed cutover (`managedTeams` goes red).
  - skip set-aside (`unfenced` holds forever, and the "failed structure" case goes red).
  - run every asked Put back each tick (the call order goes red).
- [ ] **Step 4: Commit:** `feat(linear): the executor ends proved failures, holds unknown writes, records failed cutovers and queues Put back (D-<rollout-executor>)`.

### Task 5: The lane (L4)

**Files:** create `server/src/linear/rollout.ts` and `server/test/migration-rollout.test.ts`. Modify `migration.ts` (the
hook, `whereIn`, public `raiseOwnerItemOnce`, `readTeamOpen` and `readIssueIn`), `ops.ts` (`isFleetMarked`),
`index.ts` and `server.ts`. Characterization: `server/test/migration-workspace.test.ts`.

**Interfaces:**
- `LinearMigrationDeps.rollout?: { viaFleet; notice?: NoticeSink; releaseSource: ReleaseSourceRead }`, all `import type`.
- `tick()` ends with `await this.rollout?.tick()`. Add `rolloutStatus(routes)`.
- `LinearRollout.tick()`:
  - (a) It does nothing while no serial is bound.
  - (b) **Facts**, built synchronously over fresh inputs:
    - `PilotEvidence`: the release source, and each project row with `linkingOf(p).measured` equal to it, routed by `measuredProjectTeam`; the persisted pilot.
    - `TeamsRead`: every project row through `measuredProjectTeam` and `linearOwnerOfTeam`. A final `unreadable` share is listed unresolved.
    - The shares, the setting, and `collectLeft`. `collectLeft` counts the applied closing moves of each team's newest `applied` row without a `reread` entry.
  - (c) **Measure**, when the step is `measure` and the lane is not resting. Outside the serial, read up to `MIGRATION_CALLS_PER_TICK` pages, keeping the cursor in memory. When the read completes, inside the serial, re-prove the team is the same resolved remaining team under fresh routes. Then `writeTeamShare`: `measured` or `too-many` from `isFleetMarked` and chunked `viaFleet`. A non-rate refusal defers per P10. A 429 rests and writes nothing.
  - (d) **Collect**, when the step is `collect`. Outside the serial, up to `MIGRATION_CALLS_PER_TICK` reads by `readIssueIn`. Each attempt adds one to `rereadTries[id]`, 429 included. A result, or reaching `REREAD_ATTEMPTS`, records `reopened`, `closed` or `unknown`. Inside the serial, re-prove the row per P11, and merge only that key into the fresh report.
  - (e) **Every other step**, inside the serial: `routes = await migration.routingFacts()`, then the facts, then `rolloutStep`, then the act:
    - `adopt-pilot`: `adoptRolloutPilot`.
    - `start`: first raise each owner item once, then `migration.start(team.project, migration.whereIn(team.project, routes), 'rollout')`.
    - `approve` and `done`: `migration.act(…, routes, 'rollout')`. A `not-open` answer is a no-op.
    - `summarise`: `raiseItemWithMail(rolloutSummaryInput(outcomes), …, (id) => { plan.recordRolloutSummaryInTx(id, now); if (rolloutComplete(facts)) plan.recordRolloutCompleteInTx(now); })`. Each outcome's `moved` counts its moves whose binding has a drift event since `appliedAt` with a field in `ISSUE_MOVE_FIELDS`.
    - `complete`: `recordRolloutCompleteInTx` and one feed line.
  - (f) After each write, `notice(rolloutFeed(…), 'record-only', { degraded })`.

**Restart boundaries.** Every decision is read from stored rows: the migrations and `startedBy`, `linear_rollout`, the
shares, the move rows' `sends`, `givenUp` and set-aside marks, and the reports. Memory holds only `restUntil`, the
share cursor and the in-process outside-grammar counts. So a restart costs re-reads and never a repeated
non-idempotent write. The summary and its record are one transaction, and so are completion, an `act`, a failed
cutover, and an adoption or set-aside. A feed line written after a transaction can be lost to a crash; the item's note
stays.

- [ ] **Step 1: Pin `workspaceOfProject`'s answers**, green on the old code. Commit it alone: `test(linear): pin workspaceOfProject before the split (D-<rollout-lane>)`.
- [ ] **Step 2: Write the failing lane tests** on `migRig`, with the release source `owner-a/repo-a`. Project-a is measured as that repository and is on `ws-a`/TEAM-A. TEAM-B and TEAM-C are in `ws-a`, and TEAM-D is in `ws-b`. `viaFleet` and `notice` are fakes. Each test names its red assertion on rows or calls:
  - **"unrelated first done row":** TEAM-X has the lowest id and is done, and TEAM-A's report is open. `expect(rolloutRows()).toHaveLength(0)`.
  - **"same key, other workspace":** TEAM-A in `ws-b` is done. No rollout row.
  - **"reportDoneAt null holds, set starts":** `expect(rolloutRows()[0]).toMatchObject({ teamKey: 'TEAM-B', startedBy: 'rollout' })`.
  - **"repeat pilot attempt":** TEAM-A is put back, then Reshaped again; it holds until the new report is done.
  - **"relink holds":** after adoption, project-a is relinked to TEAM-C. `status.why === 'relinked'`, and no start follows.
  - "approves its own map with the rollout note and one feed line; done at once; no follow-up mail".
  - **"terminal issue, then the next team":** TEAM-B is applied with `failed`, and TEAM-C starts on the next tick.
  - **"uncertain":** TEAM-B holds `write-uncertain`, and no TEAM-C row appears.
  - **"failed cutover":** TEAM-B is `failed` (with an earlier landed move). TEAM-C starts. TEAM-B is never started again. It is not in `managedTeams`, and its summary outcome is `failed-cutover`. Its Put back restores the landed move.
  - **"Put back during an apply":** the operator asks Put back on the done TEAM-B while TEAM-C applies, then a restart. Exactly one reversal runs (`putBackCalls(TEAM-B)` counted once per moved issue), after TEAM-C's apply. No TEAM-D start appears before the reversal ends, and a manual Reshape of TEAM-D in that window answers `migration-in-flight`.
  - **"off":** the team in flight finishes, there are no share reads and no starts, and On again resumes.
  - **"no owner":** TEAM-B has no owner, so there is no TEAM-B read and one owner item; TEAM-C is measured and started. When TEAM-B's owner comes live, it is started.
  - **"permanent share refusal":** TEAM-B's read is refused every time. TEAM-C and TEAM-D are measured and started meanwhile. TEAM-B is retried only when due, and after four attempts it is unresolved (`share-unreadable`). The summary is still raised.
  - **"a capped team":** `too-many`, last, and started.
  - **"a team that becomes ready during collection":** collection is under way, and TEAM-B's owner comes live. TEAM-B starts on the next tick, before any further re-read.
  - **"repeated 429 on re-reads":** after `REREAD_ATTEMPTS`, the result is `unknown`, and the summary is raised once.
  - **"unresolved, then resolved after the summary":** the summary lists TEAM-D as unresolved, with no `completedAt`. Then TEAM-D's route is pinned, and TEAM-D is migrated and done. `completedAt` is set once, from fresh facts. The summary items are still one.
  - "the lane never calls return or put-back".
  - **"production interleave"**, one fixture, in order:
    1. The pilot is adopted and done.
    2. TEAM-B's owner leaves after the start, so it holds `owner-missing`.
    3. The owner returns.
    4. A routing change pins TEAM-C's project to `ws-b`.
    5. The operator approves TEAM-B's map first, so the lane's approve is a no-op.
    6. A restart.
    7. The lane marks TEAM-B done. Here, `summaryItemId` is null and `completedAt` is null while TEAM-B's row is applied and done: the first post-pilot evidence is not completion.
    8. Put back is asked for TEAM-B while TEAM-C applies.
    9. A restart.
    10. Every re-read of TEAM-C's closed issues is refused.
    11. TEAM-D migrates.
    12. The summary.

    Assertions: one row per team start; one approval per map; one reversal; `unknown` for the refused re-reads; one summary; `completedAt` stays null, because TEAM-B is put back.
- [ ] **Step 3: Run them and see them fail**, then implement, then run slice A green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/migration-rollout.test.ts test/migration-workspace.test.ts test/migration-apply.test.ts test/migration-propose.test.ts test/migration-putback.test.ts test/migration-policy.test.ts test/migration-slots.test.ts test/migration-map-identifier.test.ts test/rings/outward-edges.test.ts`.
- [ ] **Step 4: Prove red-first.** Mutants:
  - acts outside the serial (the "Put back during an apply" order goes red).
  - routes reused from before the serial (step 4 of the interleave goes red).
  - unknown recorded as closed (the re-read assertion goes red).
  - no share deferral (the "permanent share refusal" starts go red).
  - completion from the summary snapshot ("unresolved, then resolved" goes red).
  - drop the summary's once-record (one summary goes red).
- [ ] **Step 5: Commit:** `feat(linear): the rollout lane migrates each team after the proven pilot (D-<rollout-lane>)`.

### Task 6: The switch's door and the status

**Files:** `server/src/coord/hierarchyRoutes.ts` and `server/src/auth/gate.ts` (claim 8378). Tests:
`server/test/hierarchy-routes.test.ts` and `server/test/auth-gate.test.ts` (claim 8378).

**Interfaces:**
- `POST /api/hierarchy/rollout` `{ value }`. The body is closed, through one parser shared with `auto-tickets`. Inside `serial`, `setRolloutChoice` then a read-back; an unreadable read-back is `write-failed`. Session-gated, no box token, no account gate.
- `GET /api/hierarchy` adds `rollout` only when `rolloutStatus(routes)` is not null.

- [ ] **Step 1: Write the failing tests:**
  - "a body that is not exactly { value } is refused".
  - "on and off persist and are answered".
  - "GET carries rollout.status".
  - "an unreadable setting leaves rollout out": `expect(body).not.toHaveProperty('rollout')`.
  - The gate count goes up by one, and the route is session-gated and not EXEMPT.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/hierarchy-routes.test.ts test/auth-gate.test.ts test/box-token-census.test.ts`.
- [ ] **Step 3: Prove red-first.** Mutant: the parser takes any string.
- [ ] **Step 4: Commit:** `feat(linear): the rollout switch's door and status (D-<rollout-console>)`.

### Task 7: The console

**Files:** create `pwa/src/screens/settings/RolloutSwitch.tsx` and `pwa/test/rollout-switch.test.tsx`. Modify
`hierarchyWords.ts`, `migrationWords.ts`, `ProjectLinkingCard.tsx`, `pwa/src/lib/api.ts` (claim 8378), `ItemActs.tsx`
and `LinearItemControls.tsx`. Tests: `pwa/test/project-linking-card.test.tsx` and
`pwa/test/linear-item-controls.test.tsx`.

**Interfaces:**
- `ROLLOUT_TEXT`.
- `rolloutStatusLine(s): string`: one sentence per word, hold and pilot reason, naming the teams.
- The waiting words `write-uncertain` and `no-state`, and the failed-cutover lines.
- `api.saveRollout(value)`.
- `RolloutSwitch`, drawn only with `answer.rollout`.
- `linearOf` admits a `linear-report` item in state `done` (Put back only).

- [ ] **Step 1: Write the failing tests:**
  - The switch flips and saves.
  - A refusal keeps the old value.
  - There is no switch without `rollout`.
  - Each word renders its line, `relinked` and `complete` included.
  - "a settled report shows Put back and not Done": `expect(screen.queryByText(T.done)).toBeNull()`.
  - "a settled map shows nothing".
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-switch.test.tsx test/project-linking-card.test.tsx test/linear-item-controls.test.tsx test/linear-behaviour.test.tsx`. Then `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json`.
- [ ] **Step 3: Prove red-first.** Mutant: `linearOf` admits every settled Linear item.
- [ ] **Step 4: Commit:** `feat(pwa): the rollout switch, its status, and Put back after the rollout's Done (D-<rollout-console>)`.

### Task 8: Task note and the whole-branch gate

- [ ] **Step 1:** Write the task note, citing the deviation entries by number, the killed-mutant counts and the disagreements below.
- [ ] **Step 2:** Run `git fetch origin main`, then the deviation guard alone: `cd server && ccrc test -- ./node_modules/.bin/vitest run test/deviation-refs.test.ts`.
- [ ] **Step 3:** Run slice B: `test/plan-store.test.ts test/plan-routes.test.ts test/plan-sync.test.ts test/plan-sync-policy.test.ts test/linear-hierarchy-ops.test.ts test/linear-rate.test.ts test/single-definition/plan.test.ts test/typecheck-tests.test.ts`. Then `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json` in `server`.
- [ ] **Step 4:** Re-measure the schema slot, check mail, push once, and open a DRAFT pull request.

## Where the design and the code disagree

1. **The spec's pilot** ("the oldest applied row with its report done") can be met by an unrelated or later row. P1
   proves the pilot by two measurements, corroborates it by its own rows, and persists it.
2. **`failed` has no writer.** P8 gives it one, for a hierarchy that cannot be built, with Put back from `failed` and
   no managed or run-open effect. P9 keeps an issue-level failure a success with failures.
3. **A queued Put back could run beside another apply**, and the tick ran every asked Put back. P5 makes it one turn.
4. **The follow-up rule was written twice.** P6 makes it one.
5. **The sync's failure table counts a malformed answer as maybe-sent and fails it after a budget.** The migration
   cannot treat a spent budget as proof. P7 grants a terminal only after a read, and holds after its own send budget.
6. **The share limiter and Linear's 429 were one word.** Task 4 splits them.
7. **The console hid Put back on a settled report.** P13 shows it there.
8. **The switch's place.** The spec says Settings › Linear, but the shipped Behaviour block is on the Project linking
   card.
9. **`viaFleet` answers empty when its read fails.** That only moves a team later in the order. Noted, not changed.
10. **The spec reads every share at the start.** P10 reads only ready teams, bounded and deferred.

## Live acceptance (not claimed by merge or fixtures)

- **`auto-rollout-landed`:** the first team the lane migrates after the proven pilot. Its row has
  `startedBy = 'rollout'`, `state = 'applied'` and `reportDoneAt` set, and its report item was settled with the
  rollout's note. The team may be empty. A failed cutover never meets it.
- **`teams-migrated`:** `linear_rollout.completedAt`, written once from fresh facts (P12). The summary item alone never
  meets it.
