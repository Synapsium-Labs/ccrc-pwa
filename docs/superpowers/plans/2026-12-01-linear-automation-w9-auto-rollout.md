# Linear automation wave 9, the automatic rollout: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** after the operator marks the pilot team's migration report done, a server lane migrates every other linked
Linear team by itself, one team at a time, in a fixed order, records the problems it meets, and raises one summary
when the last team is done.

**Architecture:** one pure decider (`server/src/linear/rolloutPolicy.ts`, L1) answers one step per tick from stored
rows. One delivery class (`server/src/linear/rollout.ts`, L4) runs that step inside the existing migration lane's tick,
through the migration's own `start` and `act`, the same validation, snapshot checks, wave boundaries, journal and
write path the console door uses. Every new fact has one writer in `server/src/coord/planStore.ts`. Every new field on
the wire is additive and optional.

**Tech stack:** TypeScript, Node `node:sqlite` (`CoordStore`, synchronous), Fastify, React (PWA), vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3 to §5 (approved, with the operator's
no-stop ruling of 2026-11-30), and `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md` §10 (the
migration). Programme `linear-hierarchy`, epic `automation`, ticket `w9-auto-rollout`, checkpoint
`auto-rollout-landed`.

## Global Constraints

- The lane never stops for problems. It has no map bound, no clean-report wait, no observation window and no stop
  item. It records problems and moves to the next eligible team (the operator, 2026-11-30).
- The lane does nothing until the pilot's report is marked done by the operator (§3.1).
- The switch, "Migrate the other teams automatically", is On by default. It takes effect only after the pilot report
  is done. Off stops the lane from starting new teams, but the team already in flight still finishes. Reshape and
  Put back stay the operator's.
- Order (§3.2, hierarchy design §10.2): the pilot's workspace first, then each other workspace. Within a workspace,
  the teams with the smallest hand-edited share go first. A team above `0.2` (20%) counts as "edited by hand". The
  share orders the teams and never excludes or pauses one.
- One migration in flight at a time (`startVerdict`). The lane starts only a team whose Linear owner is live. It
  passes over a team with no live owner and comes back to it later.
- A failed team and a team that was put back are out of the lane for good. Neither is a success or an automatic
  retry.
- The coordinator's clause 22 is unchanged: no coordinator approves a map or a report.
- `CoordStore` stays synchronous. Decide in L1, act in L4. L0 `shared/*.ts` imports nothing.
- Wire additions are optional fields. `FLEET_PROTO` does not change.
- Public repository: fixtures use `TEAM-A`, `TEAM-B`, `ws-a`, `coord-a`, `project-a`. No private names, hosts, paths,
  tracker ids or links in code, tests, docs, commits or the pull request.
- Tests use fixture homes and `migrationRig` (`server/test/migrationRig.ts`) only. Nothing calls Linear live.
- Heavy commands run only through `ccrc test --` with package-local binaries: at most twelve files and two workers per
  slice.

## Review Focus

1. **A later done row standing in for the pilot.** The pilot's report is open, but a team the operator migrated by hand
   later has its report done. The lane must not start. Pinned in Task 1 (`pilotOf`, case "later done row") and Task 4
   (no start).
2. **A restart between the lane's start and its approval, or between the apply and the done.** The lane must not start
   a second migration or approve twice, and must not leave a team half-handled. Pinned in Task 4 ("restart" cases).
3. **The operator acting on the lane's migration while the lane is mid-flight** (Approve, Return, Done or Put back).
   The lane neither double-acts nor overrides the operator. Pinned in Task 4 ("manual interleaves").
4. **A share read that hits Linear's 429, or a team past the page cap.** A 429 rests the lane and the read is tried
   again later. A capped team is ranked last, never excluded. Pinned in Task 4 ("share read") and Task 1 (`rolloutOrder`).
5. **Put back after the lane's Done.** A settled report item still offers Put back in the console until the team's
   next migration starts. Pinned in Task 6.

---

## What exists, read on `origin/main` 8169ea24d397f1e60a265b2d7e6aa6d001ffe5c8

| Fact | Where |
|---|---|
| The migration's start, propose, act (approve, return, put-back, done) and lane tick. The tick runs every 30 s as the watcher's `linearMigration` lane, `flight: 'skip'` | `server/src/linear/migration.ts#LinearMigration`, `server/src/laneSchedule.ts` (`linearMigration` row), `server/src/watch.ts` |
| One-in-flight rule and "settled" | `server/src/linear/migrationPolicy.ts#startVerdict`, `#migrationSettled` |
| `appliedAt` is written once (`m.appliedAt ?? now` in `finishApply`), and no code deletes a `linear_migrations` row | `migration.ts#finishApply`, `server/src/coord/planStore.ts` (no `DELETE FROM linear_migrations`) |
| Nothing writes the migration state `failed`: the word is in `MIGRATION_STATES`, with no writer in the tree | `shared/plan.ts#MIGRATION_STATES`; grep shows no writer |
| The share limiter and a Linear 429 answer the same `{ ok: false, word: 'rate-limited', retryAfterS }` | `server/src/linear/ccrcCall.ts#run` (three arms) |
| The page cap and a failed read both answer `word: 'unreachable'` | `migration.ts#readOpenIn` |
| A fleet write is marked by `LINEAR_PROVENANCE_LINE` (a session) or `LINEAR_CCRC_PROVENANCE_LINE` (ccrc's plan) at the end of a description, or by the journal (`LinearJournal#viaFleet`). `viaFleet` answers the empty set when its read fails | `server/src/linear/ops.ts`, `server/src/linear/journal.ts#viaFleet` |
| Drift on a bound object since a time | `planStore.ts#driftEventsOf` (on the port) |
| A feed line is a `coord` notice, `'record-only'` | `server/src/coord/coordCallsRoute.ts#announceBigCall`, `server/src/notice.ts#notify` |
| The console shows Linear item controls only on an open item, so a settled report loses Put back. The act door itself accepts `put-back` on a settled report item | `pwa/src/ledgers/ItemActs.tsx#linearOf`, `server/src/coord/hierarchyRoutes.ts` (`POST /api/items/:id/linear`) |
| The Behaviour block (the automatic-ticket switch) sits at the top of the Project linking card. Its door is `POST /api/hierarchy/auto-tickets`, session-gated, with no box token and no account gate | `pwa/src/screens/settings/LinearBehaviour.tsx`, `hierarchyRoutes.ts` |

## Decisions this plan makes (for the coordinator's go)

| # | Decision | Chosen, and why |
|---|---|---|
| P1 | How the pilot is identified | **The first migration ever applied**: the row with the smallest `appliedAt` among rows whose `appliedAt` is set, whatever its report says. This is the spec's own design call with "with its report done" dropped, so a later done row can never stand in for it. Existing rows prove it with no new column: `appliedAt` is written once and no row is deleted. **Ambiguous** (no team starts): two rows share that `appliedAt`, or the first-applied row is not also the lowest id among applied rows, or a lower-id row than the pilot is unsettled and not `failed`. **Put back**: the pilot was put back (or put back was asked): no team starts, and the status line says Reshape by hand. **Open**: its report is not done. **Done**: `state = applied`, `reportDoneAt` set, `putBackAskedAt` null |
| P2 | Which migrations the lane acts on | Only those it started: a new nullable `linear_migrations.startedBy` (`'rollout'`; null and `'operator'` read as the operator's). A team the operator reshapes by hand stays the operator's to approve and close, and the lane waits behind it (`by-hand`) |
| P3 | Where the switch lives | A one-row table, `linear_rollout`. An absent row or a null choice reads On, the spec's default. An unreadable row holds the lane (`unmeasured`) and is never read as On. One writer per column |
| P4 | Ranking reads | Before it picks from a workspace, the lane reads each candidate team of that workspace once (one team per tick, through the migration's open-issue read on lane `migration`). It stores `open` and `unmarked` in `linear_rollout_shares` and never reads a team again. The spec says "reads every candidate when the rollout starts". This reads lazily per workspace, so the first post-pilot start comes sooner. The order is the same |
| P5 | A team past the page cap | Its share is `too-many`, ranked after every measured team of its workspace, never excluded |
| P6 | Put back after the lane's Done | A settled `linear-report` item keeps its Put back button (not Done) while its migration is still `applied`. The server's `putBackVerdict` refuses once the team's next migration starts. The summary names each team's report item. No new item verb, so `shared/ledgers.ts` is untouched |
| P7 | Follow-up maps | A team the lane started gets no follow-up-map mail. The lane marks the report done at once (B9), and the skipped issues reach the owner as inbound |
| P8 | The switch's door | `POST /api/hierarchy/rollout` `{ value }`, session-gated, with no box token and no account gate, the same as its sibling `auto-tickets` door (both work while sign-in is dark) |

---

## File structure

| File | Ring, context | Responsibility |
|---|---|---|
| `shared/plan.ts` (modify) | L0, K | Words and wire: `MIGRATION_STARTERS`, `ROLLOUT_WORDS`, `ROLLOUT_SHARE_WORDS`, `RolloutStatus`, `HierarchyAnswer.rollout?`, `MigrationView` additions, `isPlanKebab` |
| `server/src/linear/rolloutPolicy.ts` (create) | L1, Linear plan context | `pilotOf`, `rolloutTeams`, `isFleetMarked`, `teamShare`, `rolloutOrder`, `rolloutStep`, `teamProblems`, `rolloutSummaryInput`, the notes and feed text |
| `server/src/coord/schema.ts` (modify) | L3 | One migration entry: `linear_rollout`, `linear_rollout_shares`, `linear_migrations.startedBy` |
| `server/src/coord/planStore.ts` (modify) | L3 | The one writer of each new fact. Its readers, and the port |
| `server/src/linear/ccrcCall.ts` (modify) | L3 | `from: 'share' \| 'linear'` on every `rate-limited` outcome |
| `server/src/linear/migration.ts` (modify) | L4 | `start` and `act` take `by`. `whereIn` (sync) is split out of `workspaceOfProject`. The report records failed writes and Linear rate limits. No follow-up mail for a rollout team. Its tick calls the rollout |
| `server/src/linear/rollout.ts` (create) | L4 | `LinearRollout`: reads facts, asks `rolloutStep`, runs the one step, writes the feed line. `status(routes)` for the hierarchy answer |
| `server/src/coord/hierarchyRoutes.ts` (modify) | L4 | `POST /api/hierarchy/rollout`, and `rollout` on `GET /api/hierarchy` |
| `server/src/index.ts` (modify) | L5 | Gives the migration its `rollout` deps (`viaFleet`, `notice`) |
| `server/src/auth/gate.ts` (modify) | comment | The route count in the header, +1 |
| `pwa/src/fleet/hierarchyWords.ts` (modify) | L1 PWA | `ROLLOUT_TEXT`, `rolloutStatusLine` |
| `pwa/src/screens/settings/RolloutSwitch.tsx` (create) | L4 PWA | The one switch and the one status line, inside the Behaviour block |
| `pwa/src/screens/settings/ProjectLinkingCard.tsx` (modify) | L4 PWA | Draws `RolloutSwitch` when the answer carries `rollout` |
| `pwa/src/lib/api.ts` (modify) | L3 PWA | `saveRollout(value)` |
| `pwa/src/ledgers/ItemActs.tsx`, `pwa/src/ledgers/LinearItemControls.tsx` (modify) | L4 PWA | Put back on a settled report |
| `docs/superpowers/programs/linear-hierarchy/w9-auto-rollout.md` (create) | doc | The task note for the ledger |

**Schema and census effects.** One `MIGRATIONS` entry: the slot is the next free one at merge. `main` holds 146 today,
and the Flows wave 2 pull request is renumbering to 147, so re-measure the slot before the push. The `auth/gate.ts`
header count and `auth-gate.test.ts`'s count go up by one (`scanRoutes('coord/hierarchyRoutes.ts')` already reads the
file). `box-token-census.test.ts` is unchanged: no hand-kept list names the hierarchy doors, as `auto-tickets` showed.
Growth-listed files touched: `schema.ts` (one entry, under 40 code lines) and `pwa/src/lib/api.ts` (one method).
`watch.ts`, `shared/api.ts` and `server.ts` are untouched.

**Claims measured 2026-12-01.** The Flows wave 2 run holds `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts`,
`server/test/coord-db.test.ts` and `pwa/src/lib/api.ts` (claim 8378). It is in the landing line. Before Tasks 2, 5 and
6 touch those files: if the claim still stands, send its holder a unified diff against a measured `origin/main` sha and
wait for consent.

---

### Task 1: The rollout's words and its decider (L0 and L1)

**Files:**
- Modify: `shared/plan.ts`
- Create: `server/src/linear/rolloutPolicy.ts`
- Test: `server/test/rollout-policy.test.ts` (create)

**Interfaces:**
- Produces (`shared/plan.ts`):
  - `MIGRATION_STARTERS = ['operator', 'rollout'] as const` and `MigrationStarter`.
  - `RolloutChoice = AutoTicketChoice` (the same `on`/`off` list, not a second one).
  - `ROLLOUT_WORDS = ['unmeasured', 'no-pilot', 'pilot-open', 'pilot-put-back', 'pilot-ambiguous', 'migrating', 'by-hand', 'off', 'measuring', 'waiting-owner', 'collecting', 'finished'] as const` and `RolloutWord`.
  - `ROLLOUT_SHARE_WORDS = ['measured', 'too-many'] as const` and `RolloutShareWord`.
  - `interface RolloutStatus { word: RolloutWord; team: string | null; next: string | null; passedOver: string[]; summaryItemId: number | null }`.
  - `HierarchyAnswer.rollout?: { value: RolloutChoice; updatedAt: number | null; status: RolloutStatus }`.
  - On `MigrationView`: `startedBy?: MigrationStarter`, and on its `report`: `failedWrites?: string[]`, `rateLimited?: number`, `reopened?: string[]`.
  - Every new word goes into `isPlanKebab`.
- Produces (`rolloutPolicy.ts`, imports only `shared/*`, `migrationPolicy.ts`, `route.ts`, `ledgersStore.ts` types and `ops.ts` constants):
  - `HAND_EDITED_SHARE = 0.2`
  - `interface RolloutMigration extends MigrationFacts { putBackAskedAt: number | null; startedBy: MigrationStarter; report: { skipped: string[]; failedWrites?: string[]; rateLimited?: number; reopened?: string[]; reread?: string[] } | null; project: string | null }`
  - `type PilotRead = { kind: 'none' } | { kind: 'ambiguous'; detail: string } | { kind: 'open' | 'put-back' | 'done'; migration: RolloutMigration }`
  - `pilotOf(rows: readonly RolloutMigration[]): PilotRead`
  - `interface TeamRef { workspaceId: string; teamKey: string; project: string }`. The key is upper-cased. `project` is the lowest project name (by code point) whose row routes to this team.
  - `rolloutTeams(rows: readonly { project: string; teamKey: string | null; workspaceId: string | null }[], routes: TeamRoutes | null): { ok: true; teams: TeamRef[]; ambiguous: string[] } | { ok: false }`. Each row goes through `measuredProjectTeam`: `slot` gives a team, `team-ambiguous` is listed, any other word is skipped, and `unmeasured` on any row answers `{ ok: false }`.
  - `isFleetMarked(issue: { identifier: string; description: string }, viaFleet: ReadonlySet<string>): boolean`. True when the description, with trailing whitespace trimmed, equals or ends with `\n` plus either provenance line, or when `viaFleet` holds the identifier.
  - `teamShare(rows: readonly { identifier: string; description: string }[], viaFleet: ReadonlySet<string>): { open: number; unmarked: number }`
  - `interface TeamShare { workspaceId: string; teamKey: string; open: number; unmarked: number; word: RolloutShareWord }`
  - `rolloutOrder(teams: readonly TeamRef[], shares: readonly TeamShare[], pilotWorkspace: string): { ordered: TeamRef[]; toMeasure: TeamRef | null }`. Workspaces in order: the pilot's, then the others by `workspaceId` ascending. Within a workspace: measured shares ascending (`unmarked / open`, and `0` when `open` is `0`), then `too-many`, ties by `teamKey`. `toMeasure` is the first team, in workspace order, of the first workspace that has a team with no share row. Teams of later workspaces stay out of `ordered` until it is measured.
  - `remainingTeams(teams: readonly TeamRef[], rows: readonly RolloutMigration[], pilot: RolloutMigration): TeamRef[]`. Drops the pilot's team and every team (by workspace and key) with any row that is `applied`, `put-back` or `failed`.
  - `type OwnerWord = 'live' | 'not-live' | 'unmeasured'`
  - `interface RolloutFacts { choice: RolloutChoice | 'unreadable'; rows: readonly RolloutMigration[]; teams: ReturnType<typeof rolloutTeams>; shares: readonly TeamShare[]; ownerOf: (t: TeamRef) => OwnerWord; summaryItemId: number | null; collectLeft: number }`
  - `type RolloutStep = { kind: 'hold' } | { kind: 'approve'; migrationId: number; itemId: number } | { kind: 'done'; migrationId: number; itemId: number } | { kind: 'measure'; team: TeamRef } | { kind: 'start'; team: TeamRef; passedOver: TeamRef[] } | { kind: 'collect' } | { kind: 'summarise' }`
  - `rolloutStep(f: RolloutFacts): { step: RolloutStep; status: RolloutStatus }`. The step algorithm is below.
  - `interface TeamProblems { teamKey: string; workspaceId: string; migrationId: number; reportItemId: number | null; outcome: 'migrated' | 'put-back' | 'failed'; startedBy: MigrationStarter; pilot: boolean; reopened: string[]; drifted: string[]; left: number; skipped: string[]; failedWrites: string[]; rateLimited: number }`
  - `rolloutSummaryInput(teams: readonly TeamProblems[]): RaiseItemInput`. Program `LINEAR_SYNC_PROGRAMME`, kind `do`, `action: null`, `raisedBy: 'ccrc'`, title `Linear rollout finished: ${n} teams`. Its `why` gives one line per team: the outcome, the five problem counts, and "Put back: report item #<id>" when there is one.
  - `rolloutApprovalNote(c: MapCounts): string` = `Approved by the rollout: ${countsLine(c)}.` (export `countsLine` from `migrationPolicy.ts`, not a copy). `rolloutDoneNote(c: MapCounts): string` = `Done by the rollout: …`.
  - `rolloutFeed(act: 'start' | 'approve' | 'done' | 'summary', team: string | null, detail: string): { title: string; body: string }`. Title: `Linear rollout · ${act} · team ${team}`.

The step algorithm (`rolloutStep`), first match wins:
1. `choice === 'unreadable'` or `teams.ok === false`: hold `unmeasured`.
2. `pilotOf(rows)`: `none` holds `no-pilot`, `ambiguous` holds `pilot-ambiguous`, `open` holds `pilot-open`, `put-back` holds `pilot-put-back`.
3. An unsettled row (`!migrationSettled`): if it has `startedBy === 'rollout'`, then `proposed` with an `itemId` approves it. `applied` with `reportDoneAt`, `putBackAskedAt` null and a `reportItemId` set is done. Anything else holds `migrating`, with `team` set. An unsettled row of the operator's holds `by-hand`. Off does not stop this step.
4. `remainingTeams` is empty: `summaryItemId !== null` holds `finished`. `collectLeft > 0` collects. Otherwise summarise.
5. `choice === 'off'`: hold `off`.
6. `rolloutOrder(...).toMeasure` is set: measure it (status `measuring`).
7. Walk `ordered`, keeping only remaining teams. A team whose owner is `unmeasured` holds `unmeasured`. A `not-live` team joins `passedOver`. The first `live` team starts, with `passedOver` beside it. If none is live: hold `waiting-owner`, with `passedOver`.

`status.next` is the first remaining team in order other than `status.team`.

- [ ] **Step 1: Write the failing table tests** in `server/test/rollout-policy.test.ts`. Each `it` names its guard:
  - `pilotOf`: none. One applied with its report open gives `open`. One applied and done gives `done`. **"later done row": pilot TEAM-A applied first with its report open, TEAM-B applied later and done, gives `open` with TEAM-A.** The pilot put back gives `put-back`. Put back asked gives `put-back`. Equal `appliedAt` gives `ambiguous`. `appliedAt` order against id order gives `ambiguous`. A lower-id unsettled row gives `ambiguous`. A lower-id `failed` row still gives `done`.
  - `rolloutTeams`: two projects on one team give one `TeamRef` with the lower project name. `team-ambiguous` is listed and not a team. One `unmeasured` row gives `{ ok: false }`.
  - `isFleetMarked` and `teamShare`: either provenance line at the end, trailing spaces, a line mid-text (not marked), the journal hit, and a 0-issue team gives share 0.
  - `rolloutOrder`: the pilot workspace comes first though its id sorts later. Share ascending. `0.25` goes after `0.1`. `too-many` is last but still in `ordered`. `toMeasure` holds back later workspaces. Ties go by key.
  - `rolloutStep`: each of the seven rules, with these named rows: "no step before the pilot report is done", "off finishes the team in flight" (`approve` with choice `off`), "off starts nothing", "one flight: an unsettled rollout row is the only step", "by-hand holds", "owner not live is passed over and the next team starts", "a passed-over team returns once its owner is live", "failed and put-back teams are never started", "a recorded problem never holds: a done team with `skipped`, `failedWrites`, `rateLimited` and `left` set still lets the next team start", "summary once: a summaryItemId holds `finished`".
  - `rolloutSummaryInput`: a pinned `why` for a two-team fixture, which names `#<reportItemId>`.
- [ ] **Step 2: Run and see them fail.** Run `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-policy.test.ts`. Expected: FAIL, because the module is not found.
- [ ] **Step 3: Implement** the `shared/plan.ts` additions and `rolloutPolicy.ts` with the signatures above. `countsLine` becomes an export of `migrationPolicy.ts`.
- [ ] **Step 4: Prove each guard red-first (omission proof).** Run `../ccrc-coordinator/references/mutation-run.py` (installed beside the worker skill) over `rolloutPolicy.ts`, with these mutants: delete rule 2's `open` arm, take the lowest done row as the pilot, delete rule 5, delete rule 3's `startedBy` test, drop the `not-live` skip, drop `remainingTeams`' `put-back`/`failed` filter, and delete rule 4's `summaryItemId` check. Each must turn its named row red. Record the killed-mutant count in the task note.
- [ ] **Step 5: Run green** with the Step 2 command plus `test/single-definition/plan.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(linear): the rollout's decider and words (D-TBD-rollout-lane)`.

### Task 2: The stored facts (schema and plan store)

**Files:**
- Modify: `server/src/coord/schema.ts`, `server/src/coord/planStore.ts`
- Test: `server/test/plan-store-rollout.test.ts` (create), `server/test/coord-db.test.ts` (modify; claim 8378, see above)

**Interfaces:**
- Schema entry SQL:
  `CREATE TABLE linear_rollout (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT, choiceAt INTEGER, choiceBy TEXT, summaryItemId INTEGER, summarisedAt INTEGER);`
  `CREATE TABLE linear_rollout_shares (workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL, open INTEGER NOT NULL, unmarked INTEGER NOT NULL, word TEXT NOT NULL, measuredAt INTEGER NOT NULL, PRIMARY KEY (workspaceId, teamKey));`
  `ALTER TABLE linear_migrations ADD COLUMN startedBy TEXT;`
  The header comment follows entry 146's form: the objects, their one writer, rule 3 for an older build, and the re-measure line.
- Produces in `planStore.ts`, each on `planStorePort`:
  - `rolloutSetting(db): { value: RolloutChoice; updatedAt: number | null; summaryItemId: number | null } | { unreadable: true }`. No row, or a null choice, reads `on`. A choice outside `AUTO_TICKET_CHOICES`, or a throw, reads `unreadable`.
  - `setRolloutChoice(db, value: RolloutChoice, by: string, at: number): void`. An upsert, the only writer of `choice`, `choiceAt` and `choiceBy`.
  - `recordRolloutSummaryInTx(db, itemId: number, at: number): void`. The only writer of `summaryItemId` and `summarisedAt`. It throws when one is set already, so the raise rolls back.
  - `teamSharesOf(db): TeamShare[]`, and `recordTeamShare(db, s: TeamShare & { at: number }): void`. `INSERT OR IGNORE`, the only writer: a share is never re-read or replaced.
  - `insertMigration(db, m: { …; startedBy?: MigrationStarter })` writes `startedBy` (absent writes null). `MigrationRow` gains `startedBy: MigrationStarter | null`.
  - `MigrationReport` gains `failedWrites?: string[]`, `rateLimited?: number`, `reopened?: string[]` and `reread?: string[]`. These are JSON fields in the existing `report` column, so no schema change.

- [ ] **Step 1: Write the failing tests.** In `plan-store-rollout.test.ts`: no row reads `on`; set `off` reads `off` with `updatedAt`; a planted bad choice reads `unreadable`; a second `recordRolloutSummaryInTx` throws and the first item id stays; a second `recordTeamShare` for the same team leaves the first; `insertMigration` with and without `startedBy`. In `coord-db.test.ts`: the new version opens, and a rewind to the previous version drops the two tables and the column (the pattern of the automatic-ticket rewind case).
- [ ] **Step 2: Run them and see them fail.** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/plan-store-rollout.test.ts test/coord-db.test.ts`.
- [ ] **Step 3: Implement** the schema entry and the store functions above.
- [ ] **Step 4: Prove the guards red-first.** Mutants: drop the summary's set-already throw, and make `recordTeamShare` replace. Each turns its case red.
- [ ] **Step 5: Run green** with Step 2's files plus `test/plan-store.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(linear): the rollout's stored facts (D-TBD-rollout-lane)`.

### Task 3: The report records failed writes and Linear's rate limits

**Files:**
- Modify: `server/src/linear/ccrcCall.ts`, `server/src/linear/migration.ts`
- Test: `server/test/linear-ccrc-call.test.ts`, `server/test/migration-apply.test.ts`, `server/test/migration-putback.test.ts`

**Interfaces:**
- `CcrcOpOutcome`'s rate arm becomes `{ ok: false; word: 'rate-limited'; retryAfterS: number; from: 'share' | 'linear' }`. The `deps.rate.take` refusal is `share`. The 429 arm and the `RATELIMITED` body arm are `linear`. Every constructor in `server/src` and `server/test` is updated (about 34 sites, `grep -rn "word: 'rate-limited'"`). The field is required, so the two causes are never folded into one.
- `LinearMigration`'s tick lists gain `failed: Set<string>` and `rateLimited: number`. `callIn` adds 1 to the counter on `from === 'linear'`. A close's comment or state write that answers not-ok, and not rate-limited, adds the identifier to `failed`. A later applied stamp removes it. So does a `putBackStep` answer of `failed`, and an adopted row whose binding reads `state = 'failed'` at reconcile. `saveReport` and `saveMovedSince` write `failedWrites` (when not empty) and `rateLimited` (the stored value plus the tick's). `view()` passes `failedWrites`, `rateLimited`, `reopened` and `startedBy`.
- `readOpenIn` sends through `callIn` (no budget), so a 429 rests the lane. Its page-cap arm adds `capped: true` to the refusal (`OpenRead`'s refusal gains an optional `capped?: true`).

- [ ] **Step 1: Write the failing tests.** "the share limiter's refusal says share" and "a 429 says linear" (`linear-ccrc-call.test.ts`). "a refused close write is listed failed, then cleared when it lands", "a Linear 429 counts once, the share limiter's refusal does not", and "an adopted binding that failed is listed" (`migration-apply.test.ts`, using `migRig`'s `Override`). "a put back write that fails is listed" (`migration-putback.test.ts`).
- [ ] **Step 2: Run them and see them fail.** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/linear-ccrc-call.test.ts test/migration-apply.test.ts test/migration-putback.test.ts`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Prove the guards red-first.** Mutants: `from: 'linear'` on the share arm, counting both sources, and never clearing `failed`.
- [ ] **Step 5: Run green**, adding `npx tsc --noEmit -p test/tsconfig.tests.json` through `ccrc test --` (the fixture constructors).
- [ ] **Step 6: Commit** `feat(linear): the migration report counts failed writes and Linear's rate limits (D-TBD-rollout-report)`.

### Task 4: The lane (L4): start, approve, done, measure, collect, summarise

**Files:**
- Create: `server/src/linear/rollout.ts`
- Modify: `server/src/linear/migration.ts`, `server/src/index.ts`
- Test: `server/test/migration-rollout.test.ts` (create), `server/test/migration-workspace.test.ts` (characterization)

**Interfaces:**
- Consumes: Task 1's `rolloutStep`, `rolloutTeams`, `teamShare`, the `TeamProblems` type, `rolloutSummaryInput`, the notes and `rolloutFeed`. Task 2's store functions. Task 3's report fields.
- Changes in `migration.ts`:
  - `whereIn(project: string, routes: TeamRoutes | null): ProjectWorkspace` (sync), split out of `workspaceOfProject`, which becomes `whereIn(project, (await this.routable()).routes)`. The move commit is characterization-pinned first, with `migration-workspace.test.ts` green before and after.
  - `start(project, where, by: MigrationStarter = 'operator')` passes `startedBy: by` to `insertMigration`.
  - `act(itemId, migrationId, act, note, routes = null, by: MigrationStarter = 'operator')`. With `by === 'rollout'`, only `approve` and `done` are accepted (`return` and `put-back` answer `item-act-mismatch`), and the settle note is `rolloutApprovalNote` or `rolloutDoneNote` of the map's or report's counts.
  - `raiseOwnerItemOnce` becomes public. So do `readTeamOpen(team: string, workspaceId: string, routes: TeamRoutes | null): Promise<OpenRead>` (`readOpen` with the given routes) and `readIssueIn(m: MigrationRow, linearId: string, budget: number): Promise<IssueSnapshot | 'gone' | 'unread'>`.
  - `tick()`: the follow-up `mailForMap` arm is skipped for `startedBy === 'rollout'` (P7). After the per-row loop, `await this.rollout?.tick(routes)`.
  - `LinearMigrationDeps.rollout?: { viaFleet: (ids: readonly string[]) => ReadonlySet<string>; notice?: NoticeSink }`. When it is present, the constructor builds `this.rollout = new LinearRollout(this, deps)`. Absent: no rollout, as for a test or a script.
  - `rolloutStatus(routes: TeamRoutes | null): HierarchyAnswer['rollout'] | null` delegates to the rollout and answers null when there is none.
- `rollout.ts`, `class LinearRollout`:
  - `tick(routes: TeamRoutes | null): Promise<void>`: (a) `facts(routes)` is synchronous: the setting, `migrationsOf` as `RolloutMigration[]`, `rolloutTeams(hierarchyProjectsOf rows, routes)`, `teamSharesOf`, `ownerOf` through `linearOwnerOfTeam` (`owner` and `live` gives `live`, `none` gives `not-live`, `unmeasured` gives `unmeasured`), `summaryItemId`, and `collectLeft`. (b) `rolloutStep(facts)`. (c) It runs that step, and for `start`, `approve`, `done` and `summarise` it re-reads `facts` and asks `rolloutStep` again in the same synchronous block, with no `await` between that re-read and the store write. It acts only if the second answer equals the first. (d) After the write, `notice(rolloutFeed(...), 'record-only', { degraded })`. It sets no timers and makes no new poller.
  - `measure`: `readTeamOpen`. Not ok with `capped` records a share with word `too-many`. Not ok otherwise records nothing (tried again next tick). Ok records `teamShare(rows, viaFleet(identifiers in chunks of LINEAR_VIA_FLEET_MAX_ITEMS))` with word `measured`. It is skipped while the lane rests.
  - `start`: `raiseOwnerItemOnce(t.project, now)` for each `passedOver`, then `migration.start(team.project, migration.whereIn(team.project, routes), 'rollout')`. A refusal writes nothing more, and the next tick decides again.
  - `approve` and `done`: `migration.act(itemId, id, 'approve' | 'done', null, null, 'rollout')`. `not-open` is a no-op (the operator acted first).
  - `collect`: for the newest `applied` row of each team in `rolloutTeams` and of the pilot's team, every applied closing move whose identifier is not in `report.reread`. `readIssueIn` up to `MIGRATION_CALLS_PER_TICK` per tick. An open state adds it to `reopened`. Either way it joins `reread`, written through the existing report writer, `plan.setMigration(m.id, ['applied'], { report }, now)`. `collectLeft` counts the same set.
  - `summarise`: one `TeamProblems` per team (each team of `rolloutTeams` plus the pilot's, its newest row), with `drifted` = identifiers of the migration's moves whose `after.bindingId` has `driftEventsOf(bindingId, appliedAt).length > 0` (local, no Linear read). Then `coord.raiseItemWithMail(rolloutSummaryInput(...), now, 'ccrc', (id) => plan.recordRolloutSummaryInTx(id, now))`.
  - `status(routes): HierarchyAnswer['rollout'] | null` is `facts` plus `rolloutStep(...).status`. It makes no Linear read. An unreadable setting answers null.
- `index.ts`: `linearMigrationFor({ …, rollout: { viaFleet: (ids) => linearJournal.viaFleet(ids), notice } })`, using the notice sink `index.ts` already builds.

**Restart boundaries.** Everything the lane decides from is stored: the migration rows and `startedBy`, the `linear_rollout` row, the shares, and the report lists. Only `restUntil` is held in memory, as before. A crash between the share read and its insert costs one re-read. A crash after an `act` loses at most its feed line: the item note stays as the audit. The summary's raise and its record are one transaction.

- [ ] **Step 1: Pin `workspaceOfProject` first.** Add characterization cases to `migration-workspace.test.ts` for each answer (`slot`, `team-ambiguous`, `unmeasured`, no slot). Run them green on the old code. Commit them alone: `test(linear): pin workspaceOfProject's answers before the split (D-TBD-rollout-lane)`.
- [ ] **Step 2: Write the failing lane tests** in `migration-rollout.test.ts`, on `migRig` with two teams in `ws-a`, one in `ws-b`, and a fake `viaFleet` and `notice`:
  - "nothing before the pilot report is done", including the later-done-row fixture.
  - "after the pilot is done, the lane starts the lowest-share team of the pilot's workspace, `startedBy` rollout".
  - "approves its own map with the rollout note and one feed line".
  - "marks the report done after the apply, though skipped and left are not empty, and sends no follow-up mail".
  - "the next team starts on the next tick; the hand-edited team goes last; then ws-b".
  - "off: the team in flight still finishes; nothing new starts; on again resumes".
  - "owner not live: passed over, one owner item, the next team starts; returns when the owner is live".
  - "one flight: while the rollout's migration is unsettled no start is tried, and while an operator's is unsettled the lane holds `by-hand` and never acts on it".
  - Manual interleaves: the operator approves first; the operator presses Done first; the operator returns the map, and the lane approves the next map; the operator asks put back, so the lane never marks done, the team is put back, the next team starts, and the team is never restarted.
  - "a failed row's team is never started".
  - "restart: a fresh LinearMigration on the same database after the start, after the approve, mid-collect and after the summary repeats no write".
  - "share read: a 429 records nothing and rests; a capped team is ranked last and still started".
  - "the lane never calls return or put-back" (a spy on `act`).
  - "first post-pilot evidence is not the rollout's end": after the first rollout team's report is done, `summaryItemId` is null and the status is not `finished`. The summary comes only after every team. It is raised once, under `linear-sync`, and lists reopened (a fixture read shows an open state), drifted (a planted drift event), left, skipped, failed writes and Linear rate limits.
- [ ] **Step 3: Run them and see them fail.** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/migration-rollout.test.ts`.
- [ ] **Step 4: Implement** the `migration.ts` changes, `rollout.ts` and the `index.ts` wiring.
- [ ] **Step 5: Prove the guards red-first.** Mutants: drop the second `facts` re-read before start, accept `put-back` from `by: 'rollout'`, send the follow-up mail for a rollout team, and drop `recordRolloutSummaryInTx` from the raise.
- [ ] **Step 6: Run green**, slice A: `test/migration-rollout.test.ts test/migration-workspace.test.ts test/migration-apply.test.ts test/migration-propose.test.ts test/migration-putback.test.ts test/migration-policy.test.ts test/migration-slots.test.ts test/migration-map-identifier.test.ts`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(linear): the rollout lane migrates each team after the pilot (D-TBD-rollout-lane)`.

### Task 5: The switch's door and the status on the hierarchy answer

**Files:**
- Modify: `server/src/coord/hierarchyRoutes.ts`, `server/src/auth/gate.ts` (the header count; claim 8378)
- Test: `server/test/hierarchy-routes.test.ts`, `server/test/auth-gate.test.ts` (claim 8378)

**Interfaces:**
- `POST /api/hierarchy/rollout` `{ value }` takes a closed body, exactly `{ value }` with a value in `AUTO_TICKET_CHOICES` (reuse `parseAutoTicketBody`'s rule, named generically: one parser). Inside `serial`: `plan.setRolloutChoice(value, opts.by(req), now())`, then read back. An unreadable read-back is `write-failed`. It answers `{ ok: true, rollout: { value, updatedAt } }`. It is session-gated, takes no box token and has no account gate (P8).
- `GET /api/hierarchy` adds `rollout: opts.migration?.rolloutStatus(routes)` when that is non-null. Otherwise the field is left out, so an older server or an unreadable setting never reads as Off.
- `HierarchyRouteOpts.migration`'s `Pick` gains `'rolloutStatus'`.

- [ ] **Step 1: Write the failing tests.** In `hierarchy-routes.test.ts`: body refusals (`{}`, an extra key, `maybe`); on then off persists and answers; GET carries `rollout` with `status.word`; an unreadable setting leaves the field out. In `auth-gate.test.ts`: the count goes up by one, and the new route is session-gated and not EXEMPT.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/hierarchy-routes.test.ts test/auth-gate.test.ts test/box-token-census.test.ts`.
- [ ] **Step 3: Prove the guard red-first.** Mutant: accept any string value.
- [ ] **Step 4: Commit** `feat(linear): the rollout switch's door and status (D-TBD-rollout-console)`.

### Task 6: The console: one switch, one status line, Put back after the lane's Done

**Files:**
- Create: `pwa/src/screens/settings/RolloutSwitch.tsx`, `pwa/test/rollout-switch.test.tsx`
- Modify: `pwa/src/fleet/hierarchyWords.ts`, `pwa/src/screens/settings/ProjectLinkingCard.tsx`, `pwa/src/lib/api.ts` (claim 8378), `pwa/src/ledgers/ItemActs.tsx`, `pwa/src/ledgers/LinearItemControls.tsx`
- Test: `pwa/test/project-linking-card.test.tsx`, `pwa/test/linear-item-controls.test.tsx`

**Interfaces:**
- `ROLLOUT_TEXT = { row: 'Migrate the other teams automatically', on: 'On', off: 'Off' }`.
- `rolloutStatusLine(s: RolloutStatus): string`: one sentence per word. For example, `migrating` gives `Migrating team TEAM-A; next: TEAM-B.`, `waiting-owner` gives `Waiting for a Linear owner: TEAM-B.`, and `finished` gives `Every team is migrated; the summary is item #N.`. Each passed-over team is named.
- `api.saveRollout(value: RolloutChoice): Promise<{ ok: true; rollout: { value: RolloutChoice; updatedAt: number | null } }>`.
- `RolloutSwitch({ rollout, onSaved })` follows `LinearBehaviour`'s save and refusal handling: an `OptionRow`, then one `settings-note` line with `rolloutStatusLine`. `ProjectLinkingCard` draws it inside the Behaviour block only when `answer.rollout` is present.
- `linearOf(item, place)` also answers a `linear-report` action on an item in state `done`. `LinearItemControls` then draws only Put back for it (no Done). The server refuses it once the team's next migration has started.

- [ ] **Step 1: Write the failing tests:** the switch flips and saves; a refusal keeps the old value and shows the line; there is no switch when `rollout` is absent; each status word renders its line; a settled report shows Put back and no Done; a settled map item shows nothing.
- [ ] **Step 2: Run them and see them fail**, then implement, then run green: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/rollout-switch.test.tsx test/project-linking-card.test.tsx test/linear-item-controls.test.tsx test/linear-behaviour.test.tsx`. Also run `ccrc test -- npx tsc --noEmit`.
- [ ] **Step 3: Prove the guard red-first.** Mutant: `linearOf` admits every settled Linear item (the map case goes red).
- [ ] **Step 4: Commit** `feat(pwa): the rollout switch, its status line, and Put back after the rollout's Done (D-TBD-rollout-console)`.

### Task 7: Task note, deviation lines and the whole-branch gate

**Files:**
- Create: `docs/superpowers/programs/linear-hierarchy/w9-auto-rollout.md`. It holds the deviation entries with the issued numbers, the killed-mutant counts and the discrepancies below.

- [ ] **Step 1:** Replace every `D-TBD-<slug>` in commits since the plan with the numbers the coordinator issues. That is a new commit, never an amend.
- [ ] **Step 2:** `git fetch origin main`, then run the deviation guard alone: `cd server && ccrc test -- ./node_modules/.bin/vitest run test/deviation-refs.test.ts`. Expected: PASS.
- [ ] **Step 3:** Run slice B: `test/plan-store.test.ts test/plan-routes.test.ts test/plan-sync.test.ts test/linear-hierarchy-ops.test.ts test/linear-rate.test.ts test/single-definition/plan.test.ts test/typecheck-tests.test.ts`, plus `server` `tsc --noEmit`.
- [ ] **Step 4:** Re-measure the schema slot, then push once and open a DRAFT pull request.

## Deviations needed (titles; numbers are the coordinator's to issue)

1. `rollout-lane`: the pilot is the first migration ever applied, whatever its report says. Lane-started migrations are marked `startedBy`. The switch row and the share rows.
2. `rollout-report`: a rate-limited outcome says `share` or `linear`. The migration report lists failed writes and counts Linear's rate limits.
3. `rollout-console`: the switch's door and status. A settled report keeps Put back.

## Where the design and the code disagree (for the coordinator)

1. The spec's pilot ("the oldest row in `applied` with its report done") lets a later done row stand in for the pilot.
   P1 drops "with its report done".
2. `failed` has no writer. A migration that never settles holds the lane forever: a close whose status cannot be
   resolved, a write refused on every tick, or a live programme that never reaches a wave boundary. The spec's "a
   failed migration counts as settled" covers a state nothing writes. This plan adds no failure writer, because that
   would be a stop decision. The status line shows the team migrating, and the operator can Put back. Worth a ruling.
3. The share limiter's refusal and Linear's 429 were one word. Task 3 splits them.
4. A report the lane marks done would lose Put back in the console (open items only). P6 keeps it.
5. The spec puts the switch in Settings › Linear. The shipped Behaviour block is on the Project linking card, so the
   switch goes beside it.
6. `viaFleet` answers the empty set when its read fails, so a failed journal read counts a team's issues as unmarked.
   That only moves the team later in the order. It is left as is and noted.
7. The spec reads every team's share at the rollout's start. P4 reads per workspace, just before picking from it.
8. Follow-up maps: the spec moves on without them (B9), and the shipped tick still mails the owner for one. P7 stops
   that mail for the lane's teams.

## Live acceptance (not claimed by merge or fixtures)

- `auto-rollout-landed`: on the live install, the first team the lane migrates after the pilot. Its migration row has
  `startedBy = 'rollout'`, `appliedAt` and `reportDoneAt` set, and its report item was settled with the rollout's
  note.
- `teams-migrated`: every linked team settled, with the summary item raised once (`linear_rollout.summaryItemId`).
  This is separate evidence, later than the first.
