# Linear automation wave 9: every piece of work gets a ticket (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ccrc files one Linear ticket for every pull request that has no run, in a project linked to a team, settles it
with the pull request, and comments a closed review's result on the reviewed run's ticket, under a Linear setting with a
global default and a per-project override.

**Architecture:** One new L1 policy file decides everything (the effective setting, which pull request gets a ticket,
where it goes, when it settles); `planStore.ts` (L3) is the one writer of the new rows; one new L4 lane gathers the facts
(the landing line, the `pr` lane's cached states, the plan, the migration state), asks the policy and acts through the
store; the plan sync files and settles the Linear issue as it does for every ticket, and gains one comment step. The
console gets a Behaviour block in Settings › Linear and an override on each Project linking row.

**Tech Stack:** TypeScript, Fastify, `node:sqlite` (`coord.db`), vitest, React (pwa).

**Spec:** `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §1, §2, §4 (`w9-auto-ticket`), §5 (draft PR
#3887 until it merges). Parent: `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md` §7.6 (Upkeep), §11.1 (the
per-project setting). §3 of the spec (the rollout) is NOT this wave.

## Global Constraints

- **Public repository.** No tracker ids, workspace or team names, hosts, account or session names, emails or private
  repository names in code, tests, fixtures, commits or docs. Examples use `KEY-123`, `AAA`/`BBB` team keys,
  `ws-a`/`ws-b`, `project-a`, `owner/repo`, `lane-a`. `topology-clean.test.ts` stays green.
- **DDD / Clean Architecture / SOLID** (CLAUDE.md): decide in L1, act in L4; one writer per fact; consolidate, don't
  duplicate; wire additive-only (every new answer field is optional to a reader; an older console sending the old body
  keeps working).
- **No live Linear call** from this session or any test: fixtures only.
- **Migrations.** This wave adds ONE migration entry, written at the next free slot (**145** on `main` at 1d089beb23).
  Re-measure before the push and before merge:
  `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'` (must print 144 before this
  entry is counted); write the header comment in the file's idiom (what it adds, why an older build is safe, the
  re-measure command).
- **Censuses kept green:** single-definition (`server/test/single-definition/plan.test.ts` gets the new lists);
  mail-routes kebab census (every new quoted kebab word in `server/src/coord` is in a `shared/plan.ts` list joined to
  `isPlanKebab`); secret-mask (this wave adds NO new GET route: the global value rides `GET /api/hierarchy`, which is in
  `MASKED_GET_ROUTES`); watcher-quiet census (a test that builds a `FleetWatcher` ends with `quietAtTestEnd`);
  consolidation census (the one new `runCcd` site, the per-pull-request re-read, handles `state.ran === false`);
  growth check (`server/src/watch.ts`, `server/src/server.ts`, `pwa/src/lib/api.ts` grow at most +40 net code lines;
  logic lives in new files); handle holders (`planStore.ts` is the only new SQL holder touched).
- **Held files this wave does NOT touch** (claims at plan time): `server/src/coord/routes.ts`, `server/src/coord/store.ts`,
  `shared/api.ts`, `CLAUDE.md`, `pwa/src/fleet/settingsText.ts`, `pwa/test/settings-integrations.test.tsx`. The plan is
  shaped so none is needed; if one turns out to be, the task stops and the peer packet goes to its holder first.
- **Suites** run only through `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>` from inside the
  package, at most 12 files per slice; a timeout is re-run alone before it counts.
- **Commits** on `ws/linear-hier-auto-ticket` only, one per task, named files only, each ending
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push until Task 9.

## Bounded contexts and rings of the new files

| File | Context | Ring | Why |
|---|---|---|---|
| `server/src/coord/fleetTicketPolicy.ts` (new) | Coordination (plan) | L1 | pure deciders: imports `shared/plan.ts`, `linking/policy.ts` (L1), `measuredProjectTeam` from `linear/route.ts` (L1, the one workspace resolver) and types only |
| `server/src/coord/fleetTicketLane.ts` (new) | Coordination (plan) | L4 | the lane's pass: gathers facts through ports, calls the policy, acts through the store |
| `pwa/src/screens/settings/LinearBehaviour.tsx` (new) | Attention & console (Linear settings) | L4 | a component: reads `api.hierarchy()`, writes `api.saveAutoTickets()` |

Every other change extends an existing owner: `planStore.ts` (L3, the plan tables' one writer), `planPolicy.ts` (L1),
`hierarchyRoutes.ts` (L4), `planSync.ts` (L4) / `planSyncPolicy.ts` (L1), `prstate.ts` (L3 reader),
`laneSchedule.ts` (the lane table), `watch.ts` (the dispatch line), `index.ts` (L5 wiring).

**Census sets a new door joins: none.** The two writes are on routes `hierarchyRoutes.ts` already owns, which
`box-token-census.test.ts` does not read as a lane source and `auth/gate.ts` does not list as EXEMPT (the precedent is
`POST /api/hierarchy/owner`): they are session-gated by the global gate, carry no box token, and need no `SESSION_ONLY`
row and no CLAUDE.md sentence. The new door is `POST /api/hierarchy/auto-tickets`; the override rides the existing
`POST /api/projects/:project/hierarchy`.

**Consolidation record.** The new lane is a second consumer of the `pr` lane's in-memory states, not a second poller: it
runs no `pr-state --project` of its own, and its one ccd call is the existing per-pull-request verb (`prStatePr`, the
landed lane's), bounded per pass. It is a lane of its own rather than a step of the `pr` lane because it also reads the
landing line, the plan and the migration state and writes `coord.db`; `prPass` is a pure reader of `gh` (recorded
"legitimately different": another source set and a write side).

## Review Focus

1. **A flood at install.** The first pass after deploy must not file a ticket for every open pull request and every
   past review. Expected: only pull requests first seen open, and reviews closed, after the setting row's `since`
   (the migration's time). Pinned in Task 4 (`since` cases) and Task 7.
2. **A private word reaching a public team.** A pull request title or a programme slug that fails the public-text check
   must never sit in a public team's ticket (the sync would fail the binding `text-public` forever). Expected: the
   title falls back to `Pull request #<n>`, the programme line is left out. Pinned in Task 4.
3. **A pull request that settles while nobody watches it** (the session archived, the line withdrawn). Expected: the
   last read state settles it; an open one is re-read once on disappearance, then at most every 6 hours. Pinned in
   Task 4 and Task 6.
4. **The same pull request seen twice** (the landing line and a session's branch, or two passes). Expected: one row,
   one ticket, the landing line's setter as author. Pinned in Task 4 (dedupe) and Task 4's store test (the unique key
   inside the transaction).
5. **Off flipped after filing.** Expected: Off stops new filing only; a ticket already filed still settles with its pull
   request. Pinned in Task 4.

---

### Task 1: The setting: one global row, one override column, one decider (D-9205)

**Files:**
- Modify: `server/src/coord/schema.ts` (append entry 145, all of this wave's DDL: see Interfaces)
- Modify: `shared/plan.ts` (vocabulary, wire fields)
- Modify: `server/src/coord/planStore.ts` (reader and writers)
- Create: `server/src/coord/fleetTicketPolicy.ts` (the decider)
- Test: `server/test/fleet-ticket-policy.test.ts` (new), `server/test/plan-store.test.ts`, `server/test/coord-db.test.ts`,
  `server/test/single-definition/plan.test.ts`

**Interfaces:**
- Produces (`shared/plan.ts`):
  - `AUTO_TICKET_CHOICES = ['on', 'off'] as const`, `type AutoTicketChoice`; `AUTO_TICKET_OVERRIDES = ['default', 'on',
    'off'] as const`, `type AutoTicketOverride`; both spread into `isPlanKebab`'s set.
  - `TICKET_SOURCES` gains `'fleet'` (last).
  - `FLEET_TICKET_PREFIX = 'fleet-pr-'`, `fleetTicketKey(rowId: number): string`, `isFleetTicketKey(key: string): boolean`.
  - `HierarchyProjectRow` gains optional `autoTickets?: AutoTicketOverride` and `autoTicketsNow?: AutoTicketChoice`;
    `HierarchyAnswer` gains optional `autoTickets?: { value: AutoTicketChoice; updatedAt: number | null }`.
- Produces (migration 145 DDL, one entry):
  - `CREATE TABLE linear_auto_ticket_settings (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT NOT NULL, since INTEGER
    NOT NULL, updatedAt INTEGER, updatedBy TEXT)`, seeded at boot (not by the migration: no SQL reads the clock) by
    `seedAutoTicketSetting(at)` as `(1, 'on', <app clock>)`; `since` is written by that seed only.
  - `ALTER TABLE project_linking ADD COLUMN autoTickets TEXT` (NULL = `default`).
  - `CREATE TABLE fleet_pr_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, project TEXT NOT NULL, pr INTEGER NOT NULL,
    ticketId INTEGER REFERENCES plan_tickets(id), author TEXT NOT NULL, sessionId TEXT, lastPhase TEXT NOT NULL,
    observedAt INTEGER NOT NULL, rereadAt INTEGER, settledAt INTEGER, UNIQUE (project, pr))`.
  - `CREATE TABLE plan_ticket_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, ticketId INTEGER NOT NULL REFERENCES
    plan_tickets(id), reviewRunId INTEGER NOT NULL UNIQUE, body TEXT NOT NULL, queuedAt INTEGER NOT NULL, sentAt
    INTEGER, givenUpWord TEXT, givenUpAt INTEGER)` (a comment Linear refuses is given up once, never retried for good).
- Produces (`planStore.ts`, each also on `PlanStorePort`):
  - `autoTicketSetting(db): { value: AutoTicketChoice; since: number; updatedAt: number | null } | { unreadable: true }`
    (a missing row or an unknown word reads `unreadable`, never a default).
  - `setAutoTicketDefault(db, value: AutoTicketChoice, by: string, at: number): void` — the ONE writer of the row.
  - `HierarchySettingsBody` gains optional `autoTickets?: AutoTicketOverride`; `setHierarchySettings` writes the column
    only when the field is present (absent keeps the stored value); `hierarchySettingsOf` and `HierarchyProjectFacts`
    carry `autoTickets: AutoTicketOverride` (NULL and any unknown word read `default`).
- Produces (`fleetTicketPolicy.ts`):
  - `autoTicketFor(project: { teamKey: string | null; autoTickets: AutoTicketOverride }, global: AutoTicketChoice):
    boolean` — false with no team key, whatever the setting; else the override when not `default`, else the global.
  - `autoTicketResolved(override: AutoTicketOverride, global: AutoTicketChoice): AutoTicketChoice` (what Default shows).

- [ ] **Step 1: Write the failing tests.** `fleet-ticket-policy.test.ts`: a table over `autoTicketFor` — `(null key,
  'on', 'on') → false`, `('AAA', 'default', 'on') → true`, `('AAA', 'default', 'off') → false`, `('AAA', 'off', 'on') →
  false`, `('AAA', 'on', 'off') → true`. `plan-store.test.ts`: a fresh db reads `{ value: 'on', since: >0, updatedAt:
  null }`; `setAutoTicketDefault('off', 'device-a', 5)` reads back `off`/5; a row deleted by hand reads `unreadable`;
  `setHierarchySettings` with `autoTickets: 'off'` stores it, a later call without the field keeps `off`.
  `coord-db.test.ts`: the entry count and order pins move to 145. `single-definition/plan.test.ts`: add
  `AUTO_TICKET_CHOICES`, `AUTO_TICKET_OVERRIDES` and `FLEET_TICKET_PREFIX` to its loop.
- [ ] **Step 2:** `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/fleet-ticket-policy.test.ts
  test/plan-store.test.ts test/coord-db.test.ts test/single-definition/plan.test.ts` — expect FAIL (missing exports, 144).
- [ ] **Step 3:** Implement the vocabulary, the migration entry, the store functions and the decider as the Interfaces
  say. The migration's header names its four objects and says an older build takes rule 3 (new tables, one nullable
  column, one seed row).
- [ ] **Step 4:** Re-run Step 2's command — expect PASS. Mutation proof: delete the `teamKey === null` arm of
  `autoTicketFor` and see the first table row go red (record the red line in the task note).
- [ ] **Step 5:** Commit `feat(linear): the automatic-ticket setting, its global row and project override (D-9205)`.

### Task 2: The setting's doors (D-9205)

**Files:**
- Modify: `server/src/coord/hierarchyRoutes.ts`
- Test: `server/test/hierarchy-routes.test.ts`

**Interfaces:**
- Consumes: Task 1's store functions and `autoTicketFor`/`autoTicketResolved`.
- Produces:
  - `POST /api/hierarchy/auto-tickets` body `{ value: 'on' | 'off' }` (closed: any other key or word is `bad-request`),
    run inside `opts.serial`, writes `plan.setAutoTicketDefault(value, opts.by(req), now())`, answers
    `{ ok: true, autoTickets: { value, updatedAt } }`; `plan` undefined → `unavailable`; the setting unreadable after the
    write → `write-failed`.
  - `parseSettings` accepts an optional `autoTickets` in `AUTO_TICKET_OVERRIDES` (absent: passed on absent).
  - `GET /api/hierarchy` adds `autoTickets` to the answer (omitted when the row is unreadable) and per row
    `autoTickets` and `autoTicketsNow` (`autoTicketFor`'s answer as a word; omitted when the global row is unreadable).

- [ ] **Step 1: Write the failing tests** in `hierarchy-routes.test.ts`: POST `{value:'off'}` answers ok and the next
  GET shows `autoTickets.value === 'off'` and a linked row's `autoTicketsNow === 'off'`; POST `{value:'maybe'}` and
  `{value:'on', extra:1}` answer 400 `bad-request`; a project POST with `autoTickets:'on'` makes that row's
  `autoTicketsNow` `on` while the global is `off`; an old-shape project POST (no `autoTickets`) keeps the stored override;
  a row with no team key reads `autoTicketsNow: 'off'`.
- [ ] **Step 2:** Run `test/hierarchy-routes.test.ts` — expect FAIL (404 on the new path).
- [ ] **Step 3:** Implement as the Interfaces say; the route decides nothing beyond parsing (the word comes from
  `autoTicketFor`).
- [ ] **Step 4:** Re-run — expect PASS; also run `test/auth-gate.test.ts` and `test/box-token-census.test.ts` to show
  the new door needs no census row.
- [ ] **Step 5:** Commit `feat(linear): the operator's door for automatic tickets (D-9205)`.

### Task 3: Fleet tickets in the plan verbs (D-9207)

**Files:**
- Modify: `server/src/coord/planPolicy.ts`, `server/src/coord/planRoutes.ts`
- Test: `server/test/plan-policy.test.ts`, `server/test/plan-routes.test.ts`

**Interfaces:**
- Produces:
  - The two reserved-key refusals (`planPolicy.ts`, the ticket verb's and the put's: today `isAutoTicketKey`) also refuse
    `isFleetTicketKey`, with the detail "a key starting fleet-pr- is ccrc's own (a pull request's ticket)".
  - `ticketIsHeld(t)` keeps today's rule (`started`, or `open` with a run) for every ticket whose source is not `fleet`,
    and answers `false` for a fleet ticket, which no run holds. (The first build keyed the rule on the run instead; the
    whole-branch review found that a ticket the migration adopts as `started` has no run, so that rule let an epic drop
    cancel a person's in-progress issue. Restored, with the `{started, runId: null}` shapes pinned first.)
  - `plan ticket-move` (`planRoutes.ts`) moves a `started` ticket whose source is `fleet` to another epic or checkpoint
    (the spec's "the coordinator may move it"); its `drop` is still refused `plan-bad-body` for any ticket not `open`
    (a fleet ticket settles with its pull request, never by hand).
  - `dropEpicInto` drops a `started` `fleet` ticket with the epic (its pull request then settles nothing: Task 4 settles
    only a `started` ticket).

- [ ] **Step 0: Characterization first (coordinator's ruling on plan-ready).** Before `ticketIsHeld` changes, add a
  `plan-policy.test.ts` case that pins today's answer for every run ticket shape: `{open, runId:null}` false,
  `{open, runId:7}` true, `{started, runId:7}` true, `{done, runId:7}` false, `{dropped, runId:7}` false,
  `{dropped, runId:null}` false, and `{started, runId:null}` true for a `plan` or `inbound` source. It is green on `main` (run it at 1d089beb23's code before Step 3) and is committed
  in its own commit `test(plan): pin ticketIsHeld for every run ticket (D-9207)`.
- [ ] **Step 1: Write the failing tests.** `plan-policy.test.ts`: a put naming ticket key `fleet-pr-3` is refused
  `plan-bad-body`; `ticketIsHeld({state:'started', runId:null, source:'fleet'})` is false and `({state:'started',
  runId:null, source:'plan'})` and `({state:'started', runId:7})` true;
  `dropEpicInto` over an epic with a `started` fleet ticket lists it in `changes.tickets.drop`. `plan-routes.test.ts`:
  `plan ticket-move` of a started fleet ticket to another live epic answers ok and the plan view shows it there; a
  `drop` of it answers `plan-bad-body`; a started run ticket's move still answers `plan-runs-open`.
- [ ] **Step 2:** Run both files — expect FAIL.
- [ ] **Step 3:** Implement as the Interfaces say.
- [ ] **Step 4:** Re-run both, plus `test/plan-ticket-done.test.ts` and `test/plan-epic-waves.test.ts` (callers of
  `ticketIsHeld`) — expect PASS.
- [ ] **Step 5:** Commit `feat(linear): a pull request's ticket in the plan verbs (D-9207)`.

### Task 4: Which pull request gets a ticket, where, and when it settles (D-9205, D-9206, D-9208)

**Files:**
- Modify: `server/src/coord/fleetTicketPolicy.ts`, `server/src/coord/planStore.ts`
- Test: `server/test/fleet-ticket-policy.test.ts`, `server/test/plan-store-fleet.test.ts` (new)

**Interfaces:**
- Produces (`fleetTicketPolicy.ts`), the facts the lane gathers and the one decider:

```ts
export type FleetPrPhase = 'open' | 'merged' | 'closed';
export interface FleetSight {          // a pull request ccrc sees this pass, from one source
  project: string; pr: number; source: 'landing' | 'session'; author: string;   // the setter, or the session id
  sessionId: string | null; title: string | null; branch: string | null;
  read: 'measured' | 'unmeasured';              // only a measured sight files (D-9206)
  phase: FleetPrPhase | 'unmeasured'; firstSeenAt: number;   // landing: pinnedAt; session: GitHub's createdAt (D-9208)
}
export interface FleetProject {
  project: string; teamKey: string | null; mode: LinkingMode; slug: string | null;  // measured repo, or null
  on: boolean;                                   // autoTicketFor's answer
  managed: 'yes' | 'no' | 'unmeasured';          // the team's newest migration is applied
  workspaceId: string | null;                    // the project's resolved Linear workspace; null when unmeasured
}
export interface FleetEpic { id: number; state: EpicState; project: string; workspaceId: string | null }
export interface FleetHome {                     // per author that is a programme's coordinator
  program: string; ended: boolean; newestRunEpic: FleetEpic | null; liveEpics: FleetEpic[];
}
export type FleetHomeRead = FleetHome | null | { unreadable: true };   // unreadable waits, never Upkeep
export interface FleetRow {
  id: number; project: string; pr: number; ticketState: TicketState; lastPhase: FleetPrPhase;
  rereadAt: number | null; settledAt: number | null;
}
export interface FleetLanding { project: string; pr: number; runId: number | null; state: string }
export interface FleetTicketFacts {
  now: number; since: number; sights: FleetSight[]; landing: FleetLanding[]; landingUnread: string[]; // projects
  projects: FleetProject[]; homes: Record<string, FleetHomeRead>; rows: FleetRow[]; privateTrackerKeys: string[];
}
export type FleetTicketStep =
  | { kind: 'file'; project: string; pr: number; author: string; sessionId: string | null;
      home: { kind: 'epic'; program: string; epicId: number; epicProject: string } | { kind: 'upkeep' };
      title: string; body: string }
  | { kind: 'observe'; rowId: number; phase: FleetPrPhase }
  | { kind: 'settle'; rowId: number; to: 'done' | 'dropped' }
  | { kind: 'reread'; rowId: number; project: string; pr: number };
export const FLEET_REREAD_MS = 6 * 60 * 60 * 1000;
export const FLEET_READ_FRESH_MS = 10 * 60 * 1000;     // a cached read files only while fresh: fleetReadFresh(readAt, now)
export function fleetTicketSteps(f: FleetTicketFacts): FleetTicketStep[];
export function rereadOutcome(read, now): { kind: 'observe'; phase: FleetPrPhase; rereadAt: number } | { kind: 'none' };
```

- The rules `fleetTicketSteps` holds (each is a table row in the test):
  - **File** a `(project, pr)` with no row when: some sight of it is `open` with `firstSeenAt >= since` (D-9208); its
    project is in `projects` with `on`; no landing entry for it carries a `runId`; it is not a private project's
    pull request whose branch names an issue (`ticketRefOfBranch(branch, teamKey) !== null` with `mode === 'private'`).
    Two sights of one pull request file once, the landing sight's author winning.
  - **Home:** the author's `FleetHome` when it is not `ended`: the newest run's epic when it is `planned` or `active`,
    else the `active` epic with the highest id, else the `planned` epic with the lowest id (the next one, never the
    furthest: D-9206); a `done` or `dropped` epic is never chosen, nor one whose project sits in another Linear workspace
    than the pull request's (that waits: D-9206). No home, an ended programme, or no live epic: Upkeep, filed only when
    `managed === 'yes'` (`'unmeasured'` waits a pass, `'no'` files nothing: spec A6). A sight whose read is not measured
    (or older than the fresh window), or whose author's programme cannot be read, waits (D-9206).
  - **Text:** the title is the pull request's title when it passes `publicTextVerdict(title, teamKey, mode,
    privateTrackerKeys)`, else `Pull request #<n>`; the body is `Pull request: https://github.com/<slug>/pull/<n>` (or
    `Pull request #<n>` with no measured slug), plus a second line `Programme: <program>` only on an epic home and only
    when that line passes the same check.
  - **Settle** a row whose ticket is `started`: from its landing entry first (`landed` → `done`, `closed` → `dropped`),
    else from a sight's phase (`merged` → `done`, `closed` → `dropped`; `open` → `observe` when it differs from
    `lastPhase`), else, unseen, from `lastPhase` (`merged`/`closed` settle; `open` → `reread` when `rereadAt` is null or
    older than `FLEET_REREAD_MS`). A `withdrawn` entry settles nothing: it re-reads like an unseen row (D-9206). A
    project in `landingUnread` settles nothing from the line that pass. Off at either level never stops a settle.
- Produces (`planStore.ts`, each on `PlanStorePort`):
  - `fileFleetTicket(db, s: Extract<FleetTicketStep, {kind:'file'}>, now): { ok: true; rowId: number; ticketId: number }
    | { ok: false; refused: FleetFileRefusal }` (`FLEET_FILE_REFUSALS` in `shared/plan.ts`: `exists`, `epic-not-live`,
    `plan-closed`, `ticket-workspace-mismatch`) — ONE transaction: re-checks the unique key, the epic's state, the
    programme's end and that the epic's project is still the one the decision chose (`epicProject`; a project-identity
    defence, not a workspace measurement: the lane re-measures the workspace at the filing seam, D-9206), inserts the row
    (`lastPhase 'open'`), then the ticket (`key
    fleetTicketKey(rowId)`, `kind 'work'`, `source 'fleet'`, `state 'started'`, `runId NULL`, the step's title and
    body), sets the row's `ticketId`, activates a `planned` epic (`openedAt`), ensures the Upkeep epic for an upkeep home,
    and marks the epic's due key.
  - `observeFleetPr(db, rowId, phase, rereadAt: number | null, now)`; `settleFleetTicket(db, rowId, to, now)` — `done`
    writes `doneAt` and `doneEvidence {pr}`, `dropped` writes `droppedWhy 'closed unmerged'`, only from `started`;
    stamps `settledAt`, settles the epic (`settleEpicInTx`, whose `epicIsDone` never counts a done fleet ticket as an
    epic's done evidence, for every writer: D-9206), marks the due key.
  - `fleetPrRows(db): FleetRow[]` (unsettled rows), `newestRunEpicOf(db, program): number | null` (the epic of the
    newest work run of the programme that holds a ticket), `sessionsWithOpenRun(db): Set<string>` (every non-null
    `runs.sessionId` whose state is not in `TERMINAL_RUN_STATES`) and `sessionsOfTicketedRuns(db)` (every session of a
    work run that holds or held a ticket, in any state: no fleet ticket for its pull request, D-9206).

- [ ] **Step 1: Write the failing tests.** `fleet-ticket-policy.test.ts`: one table case per rule above, including
  Review Focus 1, 2, 4 and 5 (a sight before `since` files nothing; a failing title falls back; two sights file once
  with the setter as author; Off with an unsettled row still settles). `plan-store-fleet.test.ts`: `fileFleetTicket`
  twice for one key answers `exists` the second time and leaves one ticket; an upkeep home creates the Upkeep epic once;
  a home whose epic went `done` between decide and act answers `epic-not-live`; `settleFleetTicket('done')` closes the
  ticket with `{pr}` evidence and settles the epic; `settleFleetTicket` on a `dropped` ticket changes nothing.
- [ ] **Step 2:** Run both files — expect FAIL.
- [ ] **Step 3:** Implement as the Interfaces say.
- [ ] **Step 4:** Re-run — expect PASS. Mutation proof (with `mutation-run.py`): drop the `since` comparison, the
  `runId` skip, the `managed === 'yes'` gate, the epic-state filter and the transaction's unique re-check, one at a time;
  each must turn a named case red. Record the survivors, if any, in the task note.
- [ ] **Step 5:** Commit `feat(linear): the decider and the store of a pull request's ticket (D-9206)`.

### Task 5: The per-pull-request read keeps the title and branch (D-9206)

**Files:**
- Modify: `server/src/prstate.ts`
- Test: `server/test/prstate-pr-line.test.ts`

**Interfaces:**
- Produces: `readPrStatePrRow(stdout: string, pr: number): { kind: 'row'; phase: FleetPrPhase; title: string | null;
  branch: string | null } | { kind: 'unmeasured' } | { kind: 'absent' }`; `readPrStatePrLine` derives its word from it
  (its answers unchanged: a characterization test first). As built, the row also carries `createdAt: number | null`
  (D-9208), and `boundPrCreatedAt(line)` reads it from a `--project` line's bound row; both readers share one parse.

- [ ] **Step 1:** Characterization test of `readPrStatePrLine` over the existing fixtures (green on `main`), then the
  failing tests for `readPrStatePrRow` (a merged row with title and `headRefName`; an id-less failure line →
  `unmeasured`; no such pr → `absent`).
- [ ] **Step 2:** Run `test/prstate-pr-line.test.ts` — the new cases FAIL, the characterization passes.
- [ ] **Step 3:** Implement; `readPrStatePrLine` becomes a fold of the row reader.
- [ ] **Step 4:** Re-run — PASS, characterization unchanged.
- [ ] **Step 5:** Commit `refactor(prstate): one per-pull-request row reader (D-9206)`.

### Task 6: The lane (D-9206, D-9208)

**Files:**
- Create: `server/src/coord/fleetTicketLane.ts`
- Modify: `server/src/laneSchedule.ts` (row `fleetTickets`), `server/src/watch.ts` (`sweepFleetTickets`, called beside
  `sweepLanded`), `server/src/index.ts` (wiring)
- Test: `server/test/fleet-ticket-lane.test.ts` (new), `server/test/lane-schedule.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 4, 5.
- Produces:
  - `LaneName` gains `'fleetTickets'`; its row: `cadenceMs: PR_SWEEP_MS`, `clock: 'mono'`, `flight: 'skip'`,
    `staleAfterMs: PR_SWEEP_STUCK_MS`, `warnKey: 'ccrc-server: the fleet ticket lane failed'`, `derivedFrom` as the
    `landed` row's.
  - `fleetTicketPass(d: FleetTicketLaneDeps): Promise<void>`, where `FleetTicketLaneDeps` = `{ plan: PlanStorePort;
    coord: Pick<CoordStore, 'readLanding' | 'linkingOf' | 'programmeOf'>; sessions: () =>
    { id: string; project: string; branch: string | null; pr: PrState | null }[]; runCcd; fleetState?;
    teamRoutes: () => Promise<TeamRoutes | null>;   // the local Linear store's routes (null: unreadable), as built; the
    // migrated-team verdict is measured in the filing span with `hierarchyStateOfRow` over the plan port (no projectState port)
    privateTrackerKeys: readonly string[]; now: () => number;
    warn: (line: string) => void }`. `sessions` is the watcher's `prStates` joined to its fleet records (a session whose
    `PrState.phase` is `draft` reads `open`). Reads at most `FLEET_READS_PER_PASS = 5` per-pull-request rows a pass
    (titles of new run-less entries first, then re-reads); a read with `state.ran === false` or a refused cap
    (`ccdCan(fleetState, 'prStatePr')`) is `unmeasured` and retried next pass.
  - (As built, D-9206 and D-9208: each session entry also carries `createdAt`, the bound row's from the `pr` sweep's own
    `--project` read, which the watcher keeps beside `prStates`; session sights spend no read, so the budget goes to
    run-less landing entries and re-reads; a cached read is fresh for `FLEET_READ_FRESH_MS`.)
  - The pass: setting unreadable → nothing at all (warn once); sessions in `plan.sessionsWithOpenRun()` or
    `plan.sessionsOfTicketedRuns()` are not sights;
    the span's `hierarchyStateOfRow` measures `managed` for Upkeep from the current plan rows and the last routes read.
    The lane acts each step through the store; a refused `fileFleetTicket` is skipped silently (the next pass decides again).
  - The watcher test files gain `quietAtTestEnd` where they build a `FleetWatcher`.

- [ ] **Step 1: Write the failing tests** in `fleet-ticket-lane.test.ts` over a real `coord.db` in a temp dir and stub
  ports (no `FleetWatcher`): a run-less landing entry in a linked, migrated project files one Upkeep ticket, `source
  fleet`, `started`; the same pass again files nothing; the entry `landed` settles it `done`; a coordinator's entry files
  into its newest run's epic; a session with an open run files nothing; a session's open pull request in an unmigrated
  team files nothing (A6); the session gone and `lastPhase 'open'` triggers exactly one re-read, whose `merged` answer
  settles on the next pass (Review Focus 3); a `ran === false` re-read leaves the row and warns nothing.
  `lane-schedule.test.ts`: the row exists with the `landed` row's shape.
- [ ] **Step 2:** Run both — FAIL.
- [ ] **Step 3:** Implement the pass, the row, the watcher's one dispatch line and the wiring.
- [ ] **Step 4:** Re-run both, plus `test/landed-lane.test.ts` and `test/watcher-quiet-census.test.ts` (or the census's
  file name) — PASS. Run the growth check file on `watch.ts`/`index.ts`.
- [ ] **Step 5:** Commit `feat(linear): the lane that files and settles a pull request's ticket (D-9206)`.

### Task 7: A review rides its run's ticket (D-9208)

**Coordinator's ruling on plan-ready (point 6):** no report file is read and no findings are counted (report files
vanish with the reviewer's workspace, and a bullet count is not a findings count). The comment is one line naming the
review round and the tip it read, for a review run that closed `done`; a `failed` or abandoned review comments nothing.
The tip comes from the review run's own `review-done` mail in `coord.db` (its first line is the `{"reviewedTip", …}`
fingerprint the close route verified), so the note survives the reviewer's workspace and needs no change to the close
route's wiring (`routes.ts` is held): the lane writes it within one pass of the close.

**Files:**
- Modify: `server/src/coord/fleetTicketPolicy.ts`, `server/src/coord/planStore.ts`, `server/src/coord/fleetTicketLane.ts`,
  `server/src/linear/planSyncPolicy.ts`, `server/src/linear/planSync.ts`
- Test: `server/test/fleet-ticket-policy.test.ts`, `server/test/plan-store-fleet.test.ts`,
  `server/test/plan-sync-policy.test.ts`, `server/test/plan-sync.test.ts`, `server/test/fleet-ticket-lane.test.ts`

**Interfaces:**
- Produces:
  - `fleetTicketPolicy.ts`: `reviewedTipOf(mailBody: string | null): string | null` — the first line parsed as JSON,
    its `reviewedTip` when it is 40 lowercase hex, else null; `reviewNoteBody(round: number, tip: string | null): string`
    — `Review round <round> read <first 12 of tip> and closed done.`, or `Review round <round> closed done.` with no tip.
  - `planStore.ts`: `reviewsAwaitingNote(db, since, limit): { reviewRunId; workRunId; ticketId; round; doneMail: string |
    null }[]` (a `review` run in state `done` with `closedAt >= since`, whose reviewed run holds a ticket, with no note;
    `round` = the count of `kind = 'review'` runs with the same `reviews` and `id <=` this one, the review cap's own
    count bounded at this run; `doneMail` the body of this review run's newest `review-done` mail),
    `queueReviewNote(db, n, now)` (insert, `ON CONFLICT(reviewRunId) DO NOTHING`, marks the ticket's due key),
    `unsentNotesOf(db, ticketIds): Record<number, { id: number; body: string }[]>`, `markNoteSent(db, id, now)`.
  - The lane queues at most 10 notes a pass, each `reviewNoteBody(round, reviewedTipOf(doneMail))`.
  - The sync: `SyncSnapshot` gains optional `ticketNotes`; for a ticket whose binding is `bound` with a `linearId`, each
    unsent note is one step `{ kind: 'note', op: 'issueComment', local, workspaceId, teamKey, bindingId, noteId, input:
    { requestId: requestIdOf('ticket', t.id, wsId, 'note-<noteId>'), issueId, body: withCcrcProvenance(body) } }`,
    after the ticket's own step; `planSync.ts` executes it through the same `call` path as the cancel comment and
    `markNoteSent` on success. `ticketPrsOf` also links a fleet ticket to its pull request (from `fleet_pr_tickets`).

- [ ] **Step 1: Write the failing tests:** `reviewedTipOf` over a well-formed line, a short sha, a non-JSON first line
  and null; `reviewNoteBody` with and without a tip; `reviewsAwaitingNote` skips a review closed before `since`, a
  `failed` review and a reviewed run with no ticket, and numbers a second round 2; `planSyncSteps` emits one note step for a bound ticket
  with an unsent note and none once sent or while unbound; `plan-sync.test.ts`: the step sends `issueComment` through
  the fake call and marks the note sent; the lane queues a note once for a closed review.
- [ ] **Step 2:** Run the five files — FAIL.
- [ ] **Step 3:** Implement as the Interfaces say.
- [ ] **Step 4:** Re-run, plus `test/plan-sync-description.test.ts` and `test/plan-sync-journal-fields.test.ts` — PASS.
- [ ] **Step 5:** Commit `feat(linear): a closed review comments on its run's ticket (D-9208)`.

### Task 8: The console controls (D-9205)

**Files:**
- Create: `pwa/src/screens/settings/LinearBehaviour.tsx`
- Modify: `pwa/src/screens/LinearSection.tsx` (render the block), `pwa/src/screens/settings/ProjectLinkingCard.tsx`
  (the override select), `pwa/src/fleet/hierarchyWords.ts` (the words), `pwa/src/lib/api.ts` (`saveAutoTickets`;
  `saveHierarchy` passes `autoTickets` when given)
- Test: `pwa/test/linear-behaviour.test.tsx` (new), `pwa/test/project-linking-card.test.tsx`,
  `pwa/test/linear-section.test.tsx`, `pwa/test/hierarchy-item-words.test.ts`

**Interfaces:**
- Produces:
  - `api.saveAutoTickets(value: AutoTicketChoice): Promise<{ ok: true; autoTickets: … }>` → `POST
    /api/hierarchy/auto-tickets`.
  - `LinearBehaviour()`: heading `Behaviour`; one switch row `File a ticket for work that has none`, On/Off, read from
    `api.hierarchy().autoTickets`; hidden when the answer has no `autoTickets` (an older server); a refused save shows the
    refusal and restores the previous value.
  - `hierarchyWords.ts`: `autoTicketDefaultWords(global: AutoTicketChoice | undefined): string` → `Default (On)` /
    `Default (Off)` / `Default`.
  - The Project linking row: a select labelled `Automatic tickets` with options `''` (the default words), `on` (`On`),
    `off` (`Off`), shown only when the row carries `autoTickets`; a pick saves through `saveHierarchy` with
    `autoTickets: 'default' | 'on' | 'off'`.

- [ ] **Step 1: Write the failing tests:** the block renders On from a fixture answer and a toggle posts `{value:'off'}`;
  the block is absent for an answer without `autoTickets`; the row's select shows `Default (On)` and choosing `Off` posts
  `autoTickets:'off'` beside the existing three fields; `autoTicketDefaultWords` table.
- [ ] **Step 2:** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/linear-behaviour.test.tsx
  test/project-linking-card.test.tsx test/linear-section.test.tsx test/hierarchy-item-words.test.ts` — FAIL.
- [ ] **Step 3:** Implement with the `ui` primitives the card already uses.
- [ ] **Step 4:** Re-run — PASS; `ccrc test -- npx tsc --noEmit` in `pwa`.
- [ ] **Step 5:** Commit `feat(pwa): automatic tickets in Settings › Linear and on each Project linking row (D-9205)`.

### Task 9: Whole-branch gate and the pull request

**Files:**
- Create: `docs/superpowers/programs/linear-hierarchy/w9-auto-ticket.md` (the task note: what the ledger should learn,
  the mutation results, the D-number lines)

- [ ] **Step 1:** Server slices (≤12 files each): every test file named above, plus `plan-routes`, `plan-store`,
  `plan-sync*`, `hierarchy-routes`, `landed-lane`, `box-token-census`, `coord-pause-route`, `auth-gate`,
  `secret-mask`, `mail-routes`, `single-definition/*`, `topology-clean`, `growth-check`. Then `git fetch origin main`
  and `test/deviation-refs.test.ts` alone. pwa: the four Task 8 files and `tsc --noEmit`. Typechecks of `server` and
  `server/test`.
- [ ] **Step 2:** Re-measure the migration slot; fetch, probe `git merge-tree --write-tree --name-only --no-messages
  HEAD origin/HEAD`; check mail; scan the diff, commits and PR text for private names.
- [ ] **Step 3:** Commit the note; push once; open the draft PR citing D-9205 to D-9208 with the red-first evidence; run
  the ledger guard on the exact head; wait for the fast CI on the exact tip; send `wave-done`.

## Deviations found

- **D-9205** — The setting is stored as the spec says (one global row, one override column), with one addition: the
  global row also holds `since`, the time the server first booted with this build, which no door writes (see D-9208's
  use). The migration seeds no row, because no SQL in `server/src` reads the clock (the time-ports census): the server
  seeds the row at boot (`seedAutoTicketSetting`, insert-if-absent, the app clock), and a missing row reads as unreadable
  (nothing is filed) until it does. The console's "File a ticket for work that has none" switch sits at the top of the
  Project linking card, not in its own block beside the Linear keys: the Integrations section reads the hierarchy once
  (its pin), and the card's one read feeds the switch and every row's "Default (On/Off)" word, which follow a change at
  once. The global
  value rides the existing `GET /api/hierarchy` (no new GET route, so no new masked-route row), and its door sits in
  `hierarchyRoutes.ts` beside `POST /api/hierarchy/owner`: no census set, no CLAUDE.md sentence.
- **D-9206** — A pull request is identified by `(project, pr)`, not by repository and number: the landing line, the
  ticket's `{pr}` evidence and the sync's PR link are all keyed by project, and a project is one repository. A
  `withdrawn` landing record does not settle the ticket (a withdrawal takes the entry out of the line; its pull request
  may still merge): it re-reads the pull request instead. An open pull request no source shows any more is re-read once
  when it disappears and then at most every 6 hours, so a ticket never stays started for good on one stale read; a
  re-read that finds no such pull request reads as `closed` (the landing line's own reading of absence), so the ticket
  is dropped (canceled) on the next pass rather than re-read for good.
  **Where a ticket goes.** A coordinator's pull request goes to the newest run's epic when it is live, else the
  `active` epic with the highest id, else the `planned` epic with the lowest id (the next one: the furthest future epic
  is never opened by a ledger update), never an epic in another Linear workspace than the pull request's project (the
  plan verbs refuse that `ticket-workspace-mismatch`). The order is walked by rank: an epic whose workspace cannot be
  measured makes the pull request wait only when it ranks before a matching one.
  **Freshness at the filing seam (reviews 4467 and 4478).** After the pass's last per-pull-request read the lane reads the
  local Linear store's routes again (the same read, twice a pass), and then, with no await before the insert, re-reads the
  local inputs (the linking rows, the setting and overrides, the programmes and epics, the landing lines of every project On
  under the span's own setting or holding a fleet row, the sessions bound to runs, and the team migration and owner rows),
  recomputes `on`, the workspaces and the migrated-team verdict (the production decision, `hierarchyStateOfRow`, over those
  rows and the routes just read), runs the L1 policy and inserts: one synchronous span. A project whose link (team key or
  workspace pin) or whose resolved route differs from what its earlier measurements used, or whose routes or landing line no
  longer read, waits a pass. So a switch to Off, a switch to On across a read (its landing line is then read in the span, a
  run-bound entry still blocks and an unreadable line still waits), an unlink, a route move, or a run binding the pull
  request during a pass prevents a stale insert. A relink to an unmigrated team, a put-back or a newer migration prevents
  a stale Upkeep insert. The managed-team requirement does not gate an otherwise eligible programme epic home.
  Limits: local inputs are fresh as of that span and the routes as of the read just before it; nothing is atomic with
  Linear itself; team keys compare as stored, so a change of case alone waits one pass; a throwing landing read can warn
  twice a pass (it is read before the awaits to choose the pass's reads, and again in the span). The store's check that the
  epic's project is the one decided is a separate defence. While the Linear store cannot be read, every filing waits: a coordinator's pull
  request (no workspace to compare) and an Upkeep one alike (the team's migration state is then unmeasured).
  **When an epic closes.** A done fleet ticket is never an epic's done evidence: `epicIsDone`, which `settleEpicInTx` (the
  one writer of an epic's done) asks for every writer, closes an epic only on a met checkpoint or a done ticket that is
  not `fleet`. A fleet ticket alone neither closes an epic it was filed into nor, with every other ticket dropped, one
  it shares.
  **Which pull requests.** A session that worked any ticketed run (in any state) gives no sight, so a failed run's pull
  request never gets a second ticket. A sight files only from a measured read (a read missing, older than the fresh
  window, or unreadable waits) and only with its author's programme readable.
  **Limits, until ccd's per-pull-request line carries `title`, `headRefName` and `createdAt`** (ccd's `PR_VIEW_FIELDS`;
  the coordinator files the follow-up and amends spec §2.2 and §2.3): a landing-line ticket is titled `Pull request #<n>`,
  and a private project's run-less landing entries file nothing, because the "branch names an issue" check cannot run
  without the head branch. A session's pull request takes its title and creation time from the `pr` sweep's own row.
- **D-9207** — The spec has a fleet ticket `started` at once AND movable with `plan ticket-move`, which today moves only
  an `open` ticket no run holds. A fleet ticket is never held (`ticketIsHeld` answers `false` for source `fleet`; every
  other ticket keeps today's rule, a started ticket with no run included), so it moves while `started`; it is never
  dropped by hand, and an epic drop drops it with the epic (a put's phase check agrees: a phase reference to it is
  `unknown-ref` once its epic drops).
- **D-9208** — Nothing is back-filled: a pull request opened before the setting row's `since` (a session's by GitHub's
  `createdAt`, from the `pr` sweep's own row; a landing entry by its pin time), and a review closed before it, get
  nothing, so the first pass after deploy does not flood every team. A review's comment (the
  spec's "clean, or the count of findings") is, by the coordinator's ruling on plan-ready, one line naming the review
  round and the tip it read, written by the lane within one pass of a `done` close, from the review run's own
  `review-done` mail; no report file is read and nothing is counted, and a `failed` review comments nothing. A comment
  Linear refuses is given up once (its word recorded on the note, its programme's coordinator told once, as a refused
  pull-request link is): a comment never fails its ticket's binding, so it never stops the ticket's own sync.
- **D-9492** — Review 5444 of #3952 at `17a34661b4`, finding F1, accepted as a departure (the coordinator, 2026-12-08).
  The console draws Put back on every settled `linear-report` item, whatever its migration's state, where the worker
  plan's P13 says only while the migration is `applied` (`LinearItemControls.tsx`, `ItemActs.tsx`). It fails safe: the
  server's `putBackVerdict` refuses with a fixed sentence (`item-act-mismatch` unless the migration is `applied` or
  `failed`, `migration-in-flight` when a later row stands for the team), and nothing is written. It is not fixed in
  #3952 because item 825 allowed one repair round only. A follow-up ticket gates the control on the loaded migration's
  state (`ItemView.tsx` already loads it).
- **D-9493** — Review 5444, finding F2, accepted (the coordinator, 2026-12-08; the class was chosen by call 4272). The
  rollout summary is a server item raised as O8, its `reservedBy` citing the operator's ruling of 2026-11-30 (rollout
  problems are dealt with after the rollout). `askClass.ts`'s note says no server item is O7 or O8 because the server
  cannot write their proof, and the ask-list plan says the same; here the proof is a fixed citation of a recorded
  ruling, which the server can write. Main's checks accept it. A follow-up amends that note and the plan sentence after
  #3952 merges.
- **D-9494** — Review 5444, advisory A6, accepted (the coordinator, 2026-12-08). The spec's 0.2 "edited by hand" bound is
  not built: `rolloutOrder` ranks measured teams by their unmarked share of open issues, so a team people edit more by
  hand still goes later (the ruling of 2026-11-29 holds as an order), but a team above 20% is not held behind the
  `too-many` teams and is not shown as "edited by hand". The follow-up ticket of D-9492 carries it.
