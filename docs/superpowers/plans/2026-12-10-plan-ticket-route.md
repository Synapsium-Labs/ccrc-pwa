# Plan ticket route: a project's done state, and runs on existing tickets

Two operator rulings of 2026-12-10, relayed by the Manager.

1. **Run close must not set the plan ticket Done on a project on a ticket route.** On such a project, Done means "in
   production" and only its release automation sets it. Its merge automation sets the delivered state. Today the plan sync
   sends a done ticket's issue the team's `completed` state, seconds after the run closes.
2. **A run that names an existing ticket binds to it and files nothing new.** Today `runs open` resolves `ticket` by plan
   key only, and the coordinator reference tells a refused run to open with none, which files a new `run-<id>` ticket and a
   new Linear issue.

## Design

- **One owner of the done write.** The only writer of an issue's state is the plan sync's ticket step
  (`server/src/linear/planSyncPolicy.ts`, `ISSUE_STATE_TYPE`). `plan ticket-done` and run close only set the local
  ticket `done`; the sync turns that into `completed`. The fix is in that one decider.
- **Per project, opt-in.** `project_linking.ticketDone` (migration 169), words `TICKET_DONE_MODES` (`shared/plan.ts`):
  `close` (NULL, the default, today's behaviour) or `leave`. One writer, `planStore.ts#setHierarchySettings`, through the
  existing operator door `POST /api/projects/:project/hierarchy` (optional field, absent keeps the stored word). The PWA's
  Project linking row draws a toggle, "Mark the Linear issue Done when its ticket is done", only when the answer carries the
  word. `measuredTeamRoutes` and `linear/route.ts` route calls to workspaces; they hold no workflow state, so they are not
  the home.
- **What `leave` does.** A done ticket's issue update sends no state and asks no state read; the drift pass owns no
  state for it, so a state the project's automation set is never put back; a done ticket never created is created
  `started`. A dropped ticket and an abandoned programme still cancel.
- **The one ticket lookup.** `planRunFacts.ts#planFactsOf`'s `ticket(key)` also matches the identifier of a Linear issue
  bound to a ticket of this plan, in any letter case; a plan key equal to the text wins. A ticket the plan does not hold is
  refused `ticket-unavailable` with a detail that says how to take an existing issue in (`plan triage` `hand`, `plan take`).
  Nothing in the open path reads Linear.

## Tasks

- [x] Red: `plan-sync-policy.test.ts` (leave: no state, no owned state, create `started`; close unchanged).
- [x] Policy, migration 169, store, door, sync snapshot, PWA toggle; the five migration pins and rewinds.
- [x] Red: `plan-run-attach.test.ts` (an identifier attaches, an unknown one files nothing).
- [x] `planFactsOf` and the refusal detail; coordinator reference (`plan.md`, `api.md`) and the manual.

## Deviations found

- **D-9537** — `ticket-done-per-project`: the done write had no per-project setting, and the per-team routing
  (`measuredTeamRoutes`) holds no workflow state. The setting is a new nullable `project_linking.ticketDone` column beside
  D-9205's `autoTickets`, written through the same door; `leave` sends no state rather than a named "delivered" state,
  because the project's own merge automation already sets that state and a named state would be a second writer of it.
- **D-9538** — `run-names-issue-identifier`: an existing Linear issue that is not in the plan is refused, never taken in at
  open: a take needs a Linear read and the team owner's triage, which `POST /api/runs` must not do. The coordinator
  reference now tells a run on an existing issue to take it in first and name its identifier.
