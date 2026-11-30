# Linear automation: every piece of work gets a ticket, and the other teams migrate by themselves (design)

**Spec** · 2026-11-30 · Status: draft for the operator · Owner: the linear-hierarchy coordinator · Linear: the
programme's `automation` epic (wave 9) · Related: `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md`
(the hierarchy this extends: §7.6 Upkeep, §10 the migration, §11.1 the per-project setting),
`docs/superpowers/programs/linear-hierarchy.md` (the ledger).

## In short

Two things the operator asked for, built as the `automation` epic of the linear-hierarchy programme:

1. **Every piece of fleet work in a linked team has a Linear ticket, filed by ccrc itself.** Work runs already get
   one. This adds the work that has none today: pull requests landed with no run (ledger updates, hand fixes), and
   pull requests opened by sessions outside any programme. A review run rides the ticket of the run it reviews. A
   Linear setting turns it on or off: one global default (On) in Settings › Linear, and a per-project override
   (Default, On, Off) on the project's row in Project linking.
2. **After the pilot, the other teams migrate without a tap.** A server lane starts the next team, approves its map
   when the team before it reported clean, watches the new team for three days, and marks its report done if none of
   the five problems appear. Any problem stops the rollout and hands that team to the operator. Teams where people
   edit Linear by hand go last. Put back stays.

The operator's rulings: tickets are created automatically, as a Linear integration setting (2026-11-28); automated
migration (2026-11-29). Everything marked **Design call** is the author's, for the operator to check (§6). What to
check: the switch shape (§2.1), the five thresholds (§3.3), and that the pilot report stays the operator's (§3.1).

## 1. Context

What exists today, read on `origin/main` on 2026-11-30. Each line is sourced from the code.

| Fact | Where |
|---|---|
| A work run of a programme with a live epic, opened with no ticket, gets one keyed `run-<run id>` in the epic that lists its wave; a legacy programme with no live epic and no required plan opens its runs with no ticket | `server/src/coord/openRun.ts` (`planGate`), `planPolicy.ts#autoTicketKey`, `planStore.ts#attachTicketInTx` |
| A review run gets no ticket | `planGate` returns early for a review |
| A pull request landed with no run (`POST /api/landing/entries`) touches no plan code; the entry records who set it | `server/src/coord/landingEntry.ts` |
| A session's live pull request is read by `ccd pr-state`, matched by the session's registered branch only; `.prhistory` is only the log of replaced pull requests | `server/src/prstate.ts` (`CcdPrRow`), `server/src/coord/prhistory.ts` |
| Upkeep is one standing epic per project (sync key `upkeep:<project>`); it holds issues filed straight in Linear and the leaves a migration placed there | `planStore.ts#upkeepEpicOf`, `ensureUpkeepEpicInTx`, `placeInboundInUpkeep` |
| Per-project Linear settings sit on the `project_linking` row (`initiatives`, `linearOwner`, `ownsTeam`); there is no stored global Linear setting. The Linear owner's "default" is derived (the newest programme coordinator of the project), not stored, and "one owner for all" writes every row | `schema.ts` migration 59, `hierarchyRoutes.ts` (`POST /api/projects/:project/hierarchy`, `POST /api/hierarchy/owner`), `planPolicy.ts#linearOwnerOf` |
| Settings › Linear holds workspace keys only, no behaviour settings | `pwa/src/screens/LinearSection.tsx` |
| A migration starts only when the operator presses Reshape; nothing picks the next team, and the start does not check that the Linear owner is live | `hierarchyRoutes.ts` (`…/hierarchy/migrate`), `migration.ts#LinearMigration.start`, `migrationPolicy.ts#startVerdict` |
| One migration at a time: a new start is refused while any migration is unsettled; settled means applied with its report marked done, put back, or failed; an applied team is never started again | `startVerdict`, `migrationSettled` |
| A private project's branch may already name a Linear issue, carried into the pull request as `Refs <ID>` | `ticketRefOfBranch` (D-8147) |
| Map and report items are acted on through one session-gated door | `POST /api/items/:id/linear`, `LinearMigration#act` |
| The report counts created, moved, closed, left (unclear) and skipped (changed since the map) | `migrationPolicy.ts#reportCounts`, `shared/plan.ts#MapCounts` |
| Reopened issues, people's moves after the apply, failed writes and rate limits are not in the report | `planStore.ts#MigrationReport`; `movedSince` is filled only during Put back |
| Nothing marks a team as edited by hand | no per-team flag exists |

## 2. Every piece of work gets a ticket

This section says which work gets a ticket, where it goes, and how the setting decides.

### 2.1 The setting

**Ruled by the operator:** a Linear integration setting. **Design call:** both a global default and a per-project
override. It reads like the Linear owner's control (an empty choice that shows what it resolves to), but it is a new
shape: here the global value is stored, where the owner's default is derived.

| Where | Control | Values |
|---|---|---|
| Settings › Linear, a new "Behaviour" block | File a ticket for work that has none | On (default) / Off |
| Settings › Integrations › Project linking, each project's row | Automatic tickets | Default (shows what it resolves to) / On / Off |

The effective value for a project is its override when set, else the global value. One pure decider reads it
(`autoTicketFor(project)` in L1); every filing path asks it and nothing else. A project with no team key is never
filed into, whatever the setting says. The global value lives in one new `coord.db` row with one writer, the
operator's session-gated door; the override is a new `project_linking` column written by the existing hierarchy
route.

### 2.2 Which work, and where its ticket goes

```mermaid
flowchart TD
  W["Fleet work in a project linked to a team"] --> R{"Is it a run?"}
  R -- "work run" --> T1["Its run ticket, as today:<br/>named, or run-N"]
  R -- "review run" --> T2["Rides the ticket of the run it reviews<br/>(no new issue)"]
  R -- "no run" --> P{"Did it open a pull request?"}
  P -- "no" --> N["No ticket: nothing to bind"]
  P -- "yes" --> O{"Opened by a programme's coordinator?"}
  O -- "yes" --> T3["A ticket in that programme,<br/>in the epic of its newest run"]
  O -- "no" --> T4["A ticket in the project's Upkeep epic"]
  T3 --> D["Closed done when the pull request merges,<br/>canceled when it closes unmerged"]
  T4 --> D
```
*Figure 1. Where each kind of work gets its ticket. Only the two bottom paths are new.*

- **Work runs:** unchanged.
- **Review runs:** a review is part of the work it reads, so it files nothing; the reviewed run's ticket carries a
  comment when the review closes (one line: clean, or the count of findings). **Design call.**
- **A pull request with no run:** this is the gap. The unit is the pull request: one ticket per pull request, filed
  when ccrc first sees it, bound to it, and settled with it. It is a `fleet` ticket (a new `source`), started at
  once.
  - From a programme's coordinator (a ledger update, a run-less landing): into that programme's plan, in the epic of
    its newest run. **Design call:** the epic the coordinator was last working in is the best guess at what the
    change belongs to, and the coordinator may move it with `plan ticket-move`. When that epic is done or dropped,
    the programme's newest live epic; when the programme has none (or its plan is closed), the Upkeep path below.
    A new ticket never reopens a done epic.
  - From any other session: into the project's Upkeep epic. **Design call:** this widens Upkeep from "issues no one
    has taken yet" to "work no programme owns", which is the same idea seen from ccrc's side. A coordinator can still
    `plan take` one.
- **Only into a managed team for the Upkeep path.** **Design call:** in a team not migrated yet, a pull request on
  the Upkeep path files nothing, so no Upkeep project appears in a team before its map is drawn and people see no
  new issues ahead of the migration. A programme's tickets already reach every linked team through the plan sync and
  keep doing so. Once the rollout has migrated every team, the gap closes.
- **A pull request that already names a Linear issue** (`Refs <ID>` from its branch): no new ticket, since the work is
  already ticketed. **Design call.**
- **A session that opens no pull request:** no ticket. There is nothing to bind it to, and a ticket per session
  would be noise. **Design call.**

**Where ccrc sees the pull requests.** **Design call:** two sources, because each misses what the other catches.
- **The landing line's run-less entries**, filed when the entry is created, with its setter as the author. This is
  how a coordinator's ledger update arrives: it is opened from a side branch, so the branch match below never sees it.
- **`ccd pr-state` rows of sessions with no open run**, matched by the session's registered branch, for a session
  outside any programme.

**Builder:** a ticket must settle even after its session's workspace is archived: settle from the landing line's
landed or withdrawn record where there is one, else from the last pull request state ccrc read, with one per-pull
request re-read through the existing pull request state verb when the row disappears. A pull request already bound
to a run's ticket is skipped. Filing is idempotent on the pull request (repository and number).

### 2.3 What the ticket says

Title: the pull request's title. Body: one line naming the pull request by its GitHub URL, and the session's
programme when it has one. A public team's text follows the public-repository rules, which the existing
`linear-text-public` check already enforces on plan writes. The plan sync files and settles the Linear issue as it
does for every ticket; a managed team's `plan-owned` refusal is unchanged, since this is ccrc's own write.

## 3. The other teams migrate by themselves

This section says how the rollout lane picks, approves, watches and stops, and what it measures.

### 3.1 What stays the operator's

- **The pilot.** The pilot team's report is read and marked done by the operator, as today. The lane does nothing
  until that report is done. **Design call:** the pilot is the first migration ever applied on the install (the
  oldest row in `applied` with its report done); nothing else marks it. If the operator marks the pilot's report done
  with problems showing, that is their judgement, and the lane starts.
- **A stopped rollout.** A stop raises one `decide` item under `linear-sync`, and its options are acts the item
  carries out. The team's own map or report item stays open beside it.

  | Stopped at | Options on the stop item |
  |---|---|
  | The map gate | Approve this map and resume · Return the map to its owner (the lane waits for the new map) · Stop the rollout |
  | The watch (a problem found) | Mark the report done and resume · Put this team back · Stop the rollout |
  | A failed migration | Stop the rollout (the failed row is the operator's to read; a new start is by Reshape) |
- **The switch.** Settings › Linear gains "Migrate the other teams automatically", On by default, which takes effect
  only after the pilot report is done. Off leaves every team to Reshape by hand, as today.
- **Put back** of any team, at any time, as today.

The coordinator's clause 22 is unchanged: no coordinator approves a map or a report. The lane is the server's own,
decided in L1 and acted on in L4, and it acts through the same `LinearMigration#act` path the console door uses.

### 3.2 The loop

```mermaid
flowchart TD
  S["Pilot report marked done by the operator"] --> P["Pick the next team"]
  P --> Q{"A team left?"}
  Q -- "no" --> E["Rollout finished:<br/>teams-migrated is met"]
  Q -- "yes" --> ST["Start its migration<br/>(the Reshape act)"]
  ST --> M["Its Linear owner proposes the map"]
  M --> G{"Map gate holds?"}
  G -- "no" --> X["Stop: decide item to the operator"]
  G -- "yes" --> A["Approve the map"]
  A --> AP["Apply, waiting for wave boundaries"]
  AP --> W["Watch the team for 72 hours"]
  W --> R{"Any of the five problems?"}
  R -- "yes" --> X
  R -- "no" --> D["Mark the report done"]
  D --> P
```
*Figure 2. The rollout lane, one team at a time. Each arrow out of a box is one tick of the lane; a restart resumes
from the stored migration rows.*

- **Order** (§10.2 of the hierarchy design, unchanged in spirit): the pilot's workspace first, then each other
  workspace; within a workspace, the teams with the smallest hand-edited share first, so teams people edit by hand
  go last.
- **Which teams.** Teams some ccrc project names by its team key, never migrated, and never put back. **Design
  call:** a team that was put back is out of the lane for good; the operator restarts it by Reshape.
- **Hand-edited share.** **Design call:** the share of a team's open issues that carry no fleet mark (no fleet
  footer line, and the proxy journal does not name it as a fleet write). The lane reads every candidate team's open
  issues once, when the rollout starts, at the migration lane's share of the rate budget (a few hundred reads in all),
  and keeps the ranking; it never re-reads. A team above 20% is "edited by hand" and waits until every other team in
  its workspace is done.
- **Map gate.** The lane approves a map only when: the previous team's report was clean; the server's map check
  passed (it always must); the map leaves at most 5% of open issues unclear; and it closes at most 10% of open
  issues as stale. A map over either bound stops the rollout for the operator. **Design call:** stale closes are the
  part that touches people's work, so they get their own bound.
- **No Linear owner live.** The lane starts only a team whose Linear owner is live at the start, since a started
  migration blocks every other start until it settles. A team with no live owner is passed over, the existing "Name a
  Linear owner" item is raised once, and the lane moves to the next team. An owner that goes away after the start
  holds the lane: the same item is raised, and the lane waits on it.
- **Follow-up maps.** When the apply skipped issues (fewer than problem 4's bound), the owner is asked for a
  follow-up map, as today. The lane approves it through the same map gate. The watch does not restart. The lane marks
  the report done only once no follow-up is waiting and the watch has ended clean.
- **Each act is visible.** An approval or a report the lane marks done settles its item with a note ("approved by the
  rollout: the previous team reported clean", with the counts), so it shows in Recently cleared, and writes one feed
  line. Settings › Linear shows one status line: the team migrating, the next team, or why it stopped.

### 3.3 The five problems, measured

The watch starts when the apply finishes, and runs for 72 hours. **Design call:** long enough for a working week's
first reactions, short enough that the rollout finishes in weeks. The report gains the counts it lacks; the pilot's
report shows them too.

| # | Problem | How it is measured | Stops the rollout when |
|---|---|---|---|
| 1 | Live work it closed got reopened | Re-read every issue the migration closed, at the end of the watch | 1 or more reopened |
| 2 | People moved issues it placed | Drift the drift pass finds on the migration's bound issues during the watch (a person's move is drift, and is put back) | 3 or more, whatever the team's size |
| 3 | Many left unclassified | The report's `left` count (unclear) | More than 5% of the team's open issues |
| 4 | Many skipped because people edited them mid-migration | The report's `skipped` count | More than 5% of the team's open issues |
| 5 | Writes failed or hit rate limits | New report counts: writes that failed after their retries, and Linear's own rate-limit refusals (not ccrc's share limiter resting) | 1 or more failed write, or 1 or more rate-limit refusal from Linear |

Problems 3 and 4 are known at apply time, so they stop the lane before the watch. **Design call:** every threshold
is a named constant in one L1 table, so changing one is one row.

## 4. Builds

The epic's tickets, in order. Each is one wave run with its own review.

| Ticket | What it builds | Checkpoint |
|---|---|---|
| `w9-auto-ticket` | §2: the global row and its door, the project override, the decider, filing from the landing line and the pull request state rows, settling after an archive, reviews riding their run's ticket, both settings controls | `auto-ticket-landed` |
| `w9-report-watch` (new) | §3.3: the five counts in the report, the 72-hour watch, shown on the report item (the pilot's report benefits at once) | none of its own; needed by the next |
| `w9-auto-rollout` | §3.1 and §3.2: the switch, the lane, the order and hand-edited share, the map gate, the stop item, the status line | `auto-rollout-landed` |

The wave runs in this repository only. The rollout itself, team by team, is what meets `teams-migrated` in the
migration epic.

## 5. Testing and proof

- **Auto tickets:** a pull request with no run in a linked project gets exactly one ticket, in the right epic, and
  settles with the pull request; a second sweep files nothing; Off at either level files nothing; a review files
  nothing and comments once. Each guard has a test that goes red when the guard is removed.
- **Report watch:** each of the five counts is driven by a fixture (a reopened issue, a drift on a bound issue, an
  unclear entry, a skipped entry, a failed write and a Linear 429), and each threshold is pinned at its edge.
- **Rollout lane:** the decider is pure and table-tested: pick order, hand-edited last, the map gate, the stop on
  each problem, and resume after a restart from stored rows. The lane never acts before the pilot report is done and
  never while the switch is Off.
- **Live proof:** the first team the lane migrates after the pilot is the acceptance; the coordinator reads its
  report against the five problems before the second team starts, then records `auto-rollout-landed`.

## 6. Decisions

How each was settled: **Ruled** by the operator, or **Proposed** as the author's design call.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| A1 | Tickets are created automatically | Auto ticket; refuse unticketed work; leave it | Auto ticket | Ruled |
| A2 | Where the switch lives | Global only; per project only; both | Both, like the Linear owner; global On | Proposed |
| A3 | Unit of unticketed work | Per session; per pull request | Per pull request: it has a start, an end and a link | Proposed |
| A4 | A review run's ticket | Its own; rides the reviewed run's | Rides, with one comment | Proposed |
| A5 | Home of a non-programme pull request | Upkeep; a new epic; none | Upkeep, widened to "work no programme owns" | Proposed |
| A6 | Upkeep-path tickets in a team not migrated yet | File anyway; hold until migrated; file nothing | File nothing: no noise before the map | Proposed |
| A7 | A pull request that already names an issue | New ticket; bind to it; skip | Skip: it is ticketed already | Proposed |
| A8 | Where ccrc sees pull requests | Branch sweep only; landing line only; both | Both: ledger updates come from side branches | Proposed |
| B1 | Migration after the pilot | Operator approves each; ccrc approves on a clean report; split by team kind | ccrc approves on a clean report | Ruled |
| B2 | Who approves | The coordinator; an Overlord act; a server lane | A server lane: clause 22 stays, and the decision is deterministic | Proposed |
| B3 | Watch window | 24 h; 72 h; a week | 72 h | Proposed |
| B4 | Hand-edited bound | 10%; 20%; 30% | 20% of open issues with no fleet mark | Proposed |
| B5 | Map gate bounds | Report checks only; also unclear and stale bounds | Also 5% unclear and 10% stale closes | Proposed |
| B7 | A team that was put back | Retry it; exclude it | Exclude it; the operator restarts it by Reshape | Proposed |
| B8 | A team whose Linear owner is not live | Start and wait; pass over | Pass over at the start; wait if the owner leaves later | Proposed |
| B9 | Follow-up maps | Operator's; the lane's under the map gate | The lane's; report done once none is waiting | Proposed |
| B10 | Problem 2's bound | A share; a count; either | 3 or more, whatever the team's size | Proposed |
| B6 | Where the work is tracked | A new programme; a new epic here | The `automation` epic here: it serves `teams-migrated` | Proposed |

## Where things stand

### Agreed

- Tickets are filed automatically, as a Linear integration setting (the operator, 2026-11-28).
- After the pilot, migrations are automatic on a clean report; teams edited by hand go last; Put back stays (the
  operator, 2026-11-29).
- The work is tracked as a programme: the `automation` epic of linear-hierarchy, run 4388 open (the operator asked
  for it 2026-11-29).

### Waiting on you

- Approve this design, or change any Proposed row in §6. The builds start on your approval.

### Later

- The pilot report itself: the last live ticket of the pilot team's programme settles at that programme's next wave
  boundary, then the report reaches the operator.
- A team with no live Linear owner waits on "Name a Linear owner", which stays an operator item.

---

*Written by Claude for the operator. Diagrams are Mermaid text and are unchecked on the rendered page.*
