# Collaboration section 3, a typed work state per session: task note

The task note of plan [`2026-12-05-overlord-collab-work-state.md`](../../plans/2026-12-05-overlord-collab-work-state.md),
Tasks 1 to 12. They build section 3 of the collaboration design
([`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md)). Programme
overlord, wave 337, run 5068, pull request #4357. The coordinator folds this note into the programme ledger. This pull
request edits no ledger. The plan is a file this pull request adds, so its Deviations section needs no trailer.

**Harness dependence: none added.** The hook slot reads SessionStart's `source` and prints context, as it already did.

**What changes for a session or the operator while the row is shadow: nothing a session sees.** The `work-state`
Shadow lanes row is seeded `shadow`.

- **The hook:** the slot prints nothing (`work-state-no-print-in-shadow.test.ts` holds the output byte-identical).
- **The continuity card:** it draws no section, and its facts, snapshot id and text stay `main`'s. The pinned card shas
  are unchanged.
- **The operator:** the console's Work state card shows a stored state in shadow too (D-9398).
- **Sessions:** they may write their state through `ccrc-api work-state set`. Worker clause 21 and the coordinator's
  section in `wave-steps.md` ask them to.

## 1. What is stored, and where

| What | Where | Kept | Read by |
|---|---|---|---|
| One entry per call: only the fields that call set (goal, phase with its reason, tried items, artifacts), masked at write | `work_state_entries` in `coord.db`, keyed by session, registry incarnation and run (NULL when it has none) | not pruned in this wave (D-9399) | the GET door (the console view and the hook text), the continuity card while Live, `phaseOf` (exported for the turn report's follow-up) |
| The switch | `lane_arm_settings`, row `work-state`, seeded `shadow` | as every row | the GET door's hook form, the card's gatherer |
| The shadow size line | the server log: `ccrc-server: work-state shadow: the work state for <id> is N characters, M bytes (text <hash>); not served` | once per session and distinct text, bounded memo | read by hand (D-9405) |

One writer: `appendWorkStateEntry`, called only by the POST door. One fold: `workStateOf` (L1). One render:
`renderWorkState` (L1), with everything a session wrote inside one untrusted block whose fences are counted in its cap.

## 2. The doors, the client and the hook

- **`POST /api/sessions/:id/work-state`** is a box-token lane with attribution. The path's session must be the caller
  (`not-owner`). Refusals: `bad-request`, `bad-phase`, `too-large`, `phase-needs-reason`, `run-closed`, `unmeasured`.
- **`GET`** is exempt but authenticated. The console reads any session's view with a session. The token arm reads only
  its own. `form=hook` answers `dark` while the row is not Live.
- **The word:** `work-state-v1`, on the `continuity-v1` line (D-9401).
- **The client:** `ccrc-api work-state set` and `work-state show [--hook]`. The pane's pair is appended last, a bodyless
  `set` is refused, and both rows refuse `capability-missing` without the word.
- **The hook:** the slot runs after the roster read (F2), on `compact`, `resume` and `clear`.
  - Role rule (D-9404): a coordinator, a row with no `.child`, is not asked on `compact`, because its card carries the
    state there.
  - Size (D-9402): the slot takes the room left under the 10,000-character spill, never more than 2048 characters. A
    clipped slot ends with the cut line. Under 256 characters of room it prints nothing.

## 3. Departures

Defined in the plan's Deviations section under their issued numbers:

- D-9393: the shadow size is logged by the door, not the hook.
- D-9394: the key adds the registry incarnation.
- D-9395: the run is the open binding.
- D-9396: artifacts replace by label.
- D-9397: a worker's note on its run is `thread` only.
- D-9398: the console card.
- D-9399: entries are not pruned.
- D-9400: the doors are in their own routes file.
- D-9401: the cap word rides an existing line.
- D-9402: the hook slot stays under the spill bound.
- D-9403: the read shares the net budget.
- D-9404: the slot is decided by role and source.
- D-9405: the shadow is measured by hand.
- D-9406: a reason needs a phase.
- D-9407: the refusal statuses.
- D-9408: the client rows are not paired.
- D-9409: the phase line is a follow-up.
- D-9410: no plan path.
- D-9432: the coordinator's rule is a section of its steps, not a clause (ruling A).

## 4. Rollback

**An older server.** It opens a `coord.db` at this `user_version` under `db.ts` rule 3: it boots, never reads
`work_state_entries`, and reads the `work-state` row as no lane it knows. The doors answer 404. Its `/health` stops
listing `work-state-v1`, so within 180 s the hook's cap file drops the word and the slot is never asked again. The
client rows refuse `capability-missing` unsent.

**A newer hook against an older server.** If the server is asked through a stale cap file, its 404 carries no `part`,
so nothing prints.

## 5. Shadow measures (§9), read by hand (D-9405)

- **Sessions keeping a state:** the distinct `sessionId` count in `work_state_entries`.
- **What the slot would print:** the size line above.
- **Re-attempted approaches:** read from the turn reports once section 2 lands.

## 6. Cost

`CCRC_PERF=1`, the cost case in `work-state-no-print-in-shadow.test.ts`. It runs the real hook and client against the
real door, 15 interleaved rounds after a warm-up, medians in ms. Measured on the fleet box at load about 7:

| Row | `compact`, word unlisted (main's path) | `compact`, shadow | `compact`, Live | `startup`, unlisted / listed |
|---|---|---|---|---|
| `.child` | 98.6 | 201.6 | 217.9 | 163.6 / 123.1 |
| plain | 180.1 | 198.5 | 179.4 | 163.9 / 165.6 |

**`.child` row:** listing the word costs one client round trip to the door on `compact`, `resume` and `clear`, about
100 ms. It is paid in shadow too, because the door answers `dark` there and logs the size. The cost is per session start
of those three sources, never per tool call.

**Plain row:** `compact` does not ask (the role rule), so it moves only within noise.

**`startup`:** it never asks, and its two medians differ only by noise. That spread was about 40 ms in either
direction on this box.

## 7. The migration slot

The migration is entry 164. It was written as 162, moved to 163 when #4364 landed with page memory's two tables at
162, and moved to 164 when #4276 landed with the research seed at 163. The coordinator ruled that #4276 keeps 163
and this branch takes the next free slot. Each move came from one absorption of main (the first because the probe
conflicted, the second on the coordinator's conflict-sync) and renumbered the entry, its comment and the counts by
position. The rewind hunks were re-packeted to their holders each time (the kit-flows and linear-hierarchy waves asked
for this). The produced clock (run 5069) takes 165 after this branch lands.

The second absorption also took #4359's `turn-report` row on the Shadow lanes card. The card lists the rows in the
order they landed: `turn-report` (unseeded, `absent`), `overlord-research` (seeded `shadow`), then `work-state`
(seeded `shadow`).

## 8. Follow-ups

- **`collab-turn-end-phase-line` (D-9409):** the turn report names the phase through `phaseOf`, after this wave and the
  turn-end wave both land.
- **A prune sweep for `work_state_entries` (D-9399).**
- **Lane-count words:** these were shared with #4276 and with the page-memory doors' wave. Both have landed, and this
  branch recounted from both trees: 406 HTTP routes and 409 in all, 142 exempt and 264 gated, 48 files that register
  routes, 127 box-token machine lanes and 130 in all.
