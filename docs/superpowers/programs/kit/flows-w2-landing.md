# Kit wave 8: Flows wave 2 landed on main

**Task note** · 2026-11-30 · Run 4480 · Plan: `docs/superpowers/plans/2026-11-19-flows-w2.md` ·
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§4 Pin, §7, §8, §10 item 2)

## In short

The built Flows wave 2 (draft #3112, branch `flows-w2`, stacked on `flows-w1`) is brought onto main's tip by cherry-pick,
on top of main's wave 1 (#3904, with its review fix round), which is authoritative. A programme now pins the operator's
default flow at its newest version, once, when its row is first written; every work dispatch whose brief is queued records,
beside the brief it sent, the brief the pinned flow would compose (since fix round 1's F7, §10, a dispatch that queues no
brief records none; corrected by kit wave 9). Nothing executes a flow and nothing a pin chooses changes a dispatch: the
shadow is one `run_events` row and the mail is byte for byte what it was. coord.db takes migration **147** (146 when first measured, §4). Deleting a
pinned flow is refused with its own word, `flow-pinned`. Wave 7's two carried findings are fixed. This PR supersedes #3112;
`flows-w2`, #3112 and the PRs stacked on it (#3113 to #3116) are untouched.

## 1. What was brought over, and how

`origin/flows-w1..origin/flows-w2` lists 15 commits, because `flows-w1` was rebased after `flows-w2` was cut; the wave 2
commits are the last eight, from the plan (`4a9227d983`) to the ledger commit (`85dd170be6`). Each was cherry-picked in
order onto this branch, which starts at main `8e426171ab`:

| Commit on `flows-w2` | What | How it came over |
|---|---|---|
| `4a9227d983` the wave 2 plan | the plan | clean |
| `6c23a5e005` Task 1 | `briefBlockFor`, `renderFlowPrompt` (`shared/flows.ts`) | clean |
| `3cb295f634` Tasks 2 and 3 | migration, store, default door, census | conflicts below; `coord/store.ts` and `coord/planStore.ts` held back |
| `5352f34561` Task 4 | the shadow brief | clean but for `coord/dispatch.ts`, held back |
| `0984654cb9` Task 5 | the PWA, spec and plan notes | one conflict below |
| `20894338b7`, `bbd7c9f973` | plan renumbering and ledger | clean |
| `85dd170be6` | ledger numbers | the wave 2 plan's half only; its `flows-w1.md` half is already on main in a newer form |

The held-back hunks in claimed files went to their holders as peer packets first (§6) and were applied after each yes, in
one commit (`feat(flows): the held hunks…`). The landing's own work follows in two commits (the refusal word, the carried
findings and the plan; the browser case).

## 2. Conflicts and how each was resolved

| File | Main's side | Wave 2's side | Resolution |
|---|---|---|---|
| `server/src/auth/gate.ts` | 365 routes | 304 | **366** (365 and the default door). |
| `server/test/auth-gate.test.ts` | 368 scanned, HTTP 365, gated 240 | 307, 304, 196 | Main's history kept, one paragraph added: **369** scanned, HTTP 365 -> 366, gated 240 -> 241, exempt-HTTP stays 125; `flows/routes.ts` registers 8. |
| `server/test/box-token-census.test.ts` | wave 1's describe brought up to Kit's (CLAUDE.md both ways, the directory listing) | "eight doors", the old "owes no sentence" header | Main's describe and header, with wave 2's eighth door in `FLOW_DOORS` and the title "eight session-only doors". |
| `server/test/coord-db.test.ts` | 145, entries to `MIGRATIONS[144]` | 124 | **146**, and `MIGRATIONS[145]` (flow settings and the programme flow pin) after main's list, in both count blocks. |
| `server/test/run-close-switch.test.ts` | the reopen replays 54 through 145 | "seventy-one (54 through 124)" | Main's drops kept, wave 2's drop line kept; the comment names 146. |
| `server/test/single-definition/writers-map.test.ts` | the Overlord tables to `overlord_act_heads`, then `flows`, `flow_versions` | `flow_settings` after `flow_versions` | Main's list and `flow_settings` last; its writers are the migration and `flowsStore.ts` (`deleteFlow`, `setDefaultFlow`). |
| `server/test/flows-routes.test.ts` | the D-9210 canvas case | the default door and the pinned delete cases | All three cases. |
| `pwa/src/flows/FlowsScreen.tsx` | Versions: "deleting the flow deletes its versions with it. Programmes will pin one." | "A programme pins one when it starts." | Both facts, and the refusal (below). |
| `server/src/coord/store.ts`, `coord/planStore.ts` | **the `programs` INSERTs are gone**: programme lifecycle W1 moved every row creation into `coord/programmeLifecycleStore.ts#mintInTx` | the pin in both INSERTs | Re-applied on main's shape (§3); `planStore.ts` needs no change now. |

Auto-merged and checked by the suites below: `schema.ts` (the migration appended after 145), `flows/doors.ts`,
`flows/flowsStore.ts`, `flows/routes.ts`, `shared/flows.ts`, `pwa/src/lib/api.ts`, `pwa/test/flows-screen.test.tsx`,
`run-routes.test.ts`, `coord-decide.test.ts`, `dispatch-skillstate.test.ts`, the spec.

## 3. The pin on main: one row creator (D-9212)

Wave 2's Decision 1 measured two `programs` inserters. Main now has one, the lifecycle store's `mintInTx`, called by a run's
first open and a plan put on a new slug (both through `startOwnedInTx`), the Linear backlog's paused row, the operator's
start door (`startNamedInTx`, new since the build), and `CoordStore.reconstruct`. The pin goes there:
`MintInput.flowPin?: 'none'`. Absent, the INSERT takes `flows/flowPinSql.ts`'s two expressions (the default's newest
version, evaluated inside the statement, so `ON CONFLICT(slug) DO NOTHING` keeps it write-once); `'none'`, it writes NULL.
Only `reconstruct` passes `'none'`: a programme rebuilt from its ledger is not a start. `flowPinSql.ts` stays the one
spelling, so the flow tables' shape stays in the Flows context; `single-definition/programme-lifecycle.test.ts` still
finds one row creator. `flows-pin.test.ts` covers each path: a run's first open (write-once across a changed default and a
new version), the plan put, the operator's start door, the row creator with and without `'none'`, and reconstruct.

## 4. The migration number

**146.** Main's `server/src/coord/schema.ts` at `8e426171ab` counts 145 entries (`grep -c '^  // ── [0-9]*: user_version'`),
the last Flows wave 1's. The linear-hierarchy wave (#3917) also adds one and has not renumbered past 145 yet; the
coordinator ruled (mail 45047): write 146 now, re-measure before the push, and renumber to 147 in the same push if #3917
lands first. The re-measure before the push is in §9.

**Fix round 2: now 147.** #3917 merged as `8169ea24d3` with migration 146, so this branch merged main and its migration is
147 (the schema header, the drops and counts in `coord-db`, `run-close-switch`, `limit-samples-store`, `ledgers-migration`
and `writers-map`); with #3917's door counted too, the auth gate scans 370 routes, HTTP 367, gated 242, and the plan's 146
and 369/366/241 are superseded.

## 5. Rules the branch was brought up to

- **The auth gate's table.** `PUT /api/flows/default` is session-gated and NOT EXEMPT, so `gate.ts`'s EXEMPT table owes it no
  row; the counts are re-derived (§2). Its 401 while armed is a case in `flows-routes.test.ts`.
- **The box-token census and CLAUDE.md, both directions.** `FLOW_DOORS` is eight; CLAUDE.md's Flows sentence names
  `PUT /api/flows/default` and says "five writes" and "All eight" (run 4428's yes, §6). The census's CLAUDE.md case is red
  without the sentence and with a door on one side only (wave 1's mechanism, unchanged).
- **Single definition and the writers map.** `flow_settings` is in `TABLES`, written by the migration and `flowsStore.ts`
  alone; the pin columns are written only inside `mintInTx`'s INSERT.
- **Refusal words.** The pinned delete's word is declared once, `shared/refusal.ts#FLOW_DOOR_REFUSALS`, spread into
  `REFUSAL_STATUS` (the frames read's idiom); `refusal-status`, `refusal-table` and the mail routes' code-word census pass.
  `shared/api.ts` is not touched.
- **Rings, contexts, anchors, growth.** `flows/flowPinSql.ts` and `flows/briefShadow.ts` are L1 by their imports (none, and
  `shared/` only); `programmeLifecycleStore.ts` (L3) imports the L1 fragment, inward. `flows/**` is already C5 in the
  context map. `rings/*`, `anchors`, `citations`, `growth-check`, `growth-caps`, `ownership`, `topology-clean`, `dtbd`,
  `deviation-refs` and `single-definition/*` are green.
- **A guard that goes red when deleted.** Measured with eight mutants built in a scratch worktree outside this tree (removed
  after): the role options widened back to every role (unit and screen case), the pin never written, `'none'` ignored,
  reconstruct without `'none'`, the refusal word put back to `conflict`, the refusal removed from the store, and the
  console's words for it. Each was killed by its named test file; the unmutated tree passes.
- **No silent bend found.** `dispatch.ts`'s `flowBriefShadowOf` reads the pin and the version and asks the L1 decider; it
  decides nothing itself. Nothing in this wave executes a flow or changes a dispatch.

## 6. Peers

Packets went to two holders before any edit of their files, each a unified diff against main `8e426171ab`: run 4395
(`coord/store.ts`, claim 8325: four one-line delegates and `flowPin: 'none'` on reconstruct) and run 4428
(`coord/dispatch.ts`, claim 8358: the shadow's import, its one event and its helper; `CLAUDE.md`, claim 8373: the Flows
sentence). Both answered: carry the hunks as sent. Run 4395 noted that the second hunk header in its packet file counted one
line too many; the text was right and was applied by hand with the edit tool. `coord/planStore.ts` (run 4388) needed no
change once the pin moved into `mintInTx`, so no packet went there.

## 7. The two carried findings and the delete refusal

1. **The Role select** offers the operator only on an approval gate: `roleOptionsFor` (`pwa/src/flows/flowEdits.ts`, L1)
   answers `['operator']` for an approval gate and every other role for every other block, so no offered role is snapped
   back by `setBlock`. `flow-edits.test.ts` checks the options for four shapes and that each offered role stays as chosen;
   `flows-screen.test.tsx` checks the select's options on an added step.
2. **The import door's rule 5 cases** (`flows-routes.test.ts`): the operator's role on an instruction, and a prompt on an
   approval gate, each a 409 `conflict` whose whole problem list is that one rule 5 problem, by message and block, and no
   flow made. A control checks that each block without its fault is accepted by the rules.
3. **The delete** of a flow a programme pins is refused `flow-pinned` (409, "pinned by N programmes"; D-9211) and deletes
   nothing (the version still reads afterwards). The console says "Not deleted: it is pinned by 1 programme, and a pinned
   flow is kept". The Versions words say a pinned flow cannot be deleted and that deleting any other flow deletes its
   versions; spec §7 and §8 say the same, and name `flow_settings` and the pin columns.

## 8. The console in a real browser

`pwa/browser/flows-screen.browser.test.ts` gains a wave 2 case at 390 and 1440: Use for new programmes sends one
`PUT /api/flows/default` with `{"flowId":1}`, the editor then offers Stop using and says new programmes pin the flow, the pin
chip shows, Delete is refused in words and stays on the flow, and the list marks the default and the pin, with nothing
scrolling sideways. **It found a defect:** at 390 a list row with all four chips was 34 px too wide; the chips now wrap below
a title that keeps at least 8rem. Screenshots (390 and 1440 each): `flows-list`, `flows-editor`, `flows-editor-default`,
`flows-list-default`.

## 9. Proof run on this branch

Every run through `ccrc test`. Server: `tsc --noEmit` on the source and on `test/tsconfig.tests.json` (both clean; agent's
dependencies installed for the second); the Flows suites (`flows-model`, `flows-routes`, `flows-pin`, `flows-brief-shadow`),
`auth-gate`, `box-token-census`, `coord-db`, `run-close-switch`, `writers-map`, `coord-decide`, `dispatch-skillstate`,
`run-routes`, `limit-samples-store` (its rewind now drops 146 too), `refusal-status`, `refusal-table`, `mail-routes`, the
lifecycle suites, `plan-store`, and the guards in §5. `sqlite-file` timed out twice at 20 s in a 98-file batch and passed
alone: a load flake. pwa: `tsc --noEmit`, the Flows tests and the censuses (14 files). Browser: `flows-screen` (9 cases).

The first pull request run (`f83c040cba`) was red in one test my local runs had not covered: `ledgers-migration.test.ts`
pins four `programs` columns by their place from the table's end, and migration 146's two columns moved them. The slice now
counts them (`-21, -17`), with the reason beside it; every other server shard was green on that run.

## 10. Fix round 1 (review 4492, the coordinator's rulings)

Review run 4492 read `8d088a0ba9` with a panel and found nothing critical and nothing blocking; the coordinator ruled every
finding fixed now. What was done for each:

1. **F1, the default's toggle keeps the draft.** `setDefault` reads the flow again through `refresh()`, which keeps the
   document being edited and sets only `saved` (the save path's own idiom, review 4445 F4); `refresh` now names the act in
   its failure note. `flows-screen.test.tsx`: edit the title, toggle the default, and the text and the unsaved mark stay.
2. **F2, the plan's own guard.** `dispatch-skillstate.test.ts`: a dispatch of a programme that pinned ccrc@1's copy
   records `flow-brief:composed` and queues a wave-brief mail whose body equals the unpinned dispatch's, byte for byte.
3. **F3, the backlog's row.** `flows-pin.test.ts` mints the Linear backlog's paused row through `declareMapStructure`, the
   path that reaches that branch of `planStore.ts`; the direct `mintInTx` case stays for `flowPin: 'none'`.
4. **F6, D-9213.** The fifth word, `flow-brief:unreadable programme`, is decided in `flows/briefShadow.ts`: its `pin`
   input is a pin, `null` or `'unreadable'`. `dispatch.ts` only passes a failed read in (the pin `'unreadable'`, the
   version `null`). A case in `flows-brief-shadow.test.ts`. D-9213 is defined in the plan beside the plan's four words.
5. **F7.** The shadow row is written only when the brief is queued, so `today=` always measures a brief sent. The refused
   `/clear` case in `run-routes.test.ts` pins its exact event list, now without a `flow-brief:` row.
6. **F8, the plan's two Review Focus cases.** A pinned version whose stored document no longer parses records
   `flow-brief:unreadable <id>@1` through the real dispatch and the real version read (`dispatch-skillstate.test.ts`); a
   mint while `flow_settings` names a flow with no version leaves both pin columns NULL, never a flow beside a NULL version
   (`flows-pin.test.ts`, the default planted by SQL because the door refuses one).
7. **F5.** The delete confirm of the default flow adds "New programmes stop using it, and pin no flow until you choose
   another.", and the Versions words say new programmes stop using a deleted flow; a screen case for each arm.
8. **F4 and F9, words.** Spec §6 gains the "as built" note after D-8893; the census banner reads "waves 1 and 2"; the
   plan's and FlowsScreen's example text name `flow-pinned`; the plan's Outcome marks its build bullets as pre-landing
   history and points at the live numbers (146; 369, 366, 241), with a fix round line.
9. **The bare count above the sections** is wave 1's `Section` scope, left as it is (design, as wave 7's review said).

**Peers.** `coord/dispatch.ts` went to run 4428 as a second packet first (the guard, the helper and a type import, all
inside the hunks of packet 1); it answered yes, and the change was made with the edit tool.

**Measured.** Eight mutants in a scratch worktree (removed after): the toggle through `load()` (F1), a pinned dispatch's
body changed by one byte (F2), the backlog branch passing `flowPin: 'none'` (F3), the decider's fifth word removed (F6),
the shadow recorded on every dispatch (F7), an unparsed version folded into another word (F8), the pin's `IS NOT NULL`
guard removed (F8), the confirm's default line removed (F5). Each was killed by its named test file.

**Proof.** Through `ccrc test`: the server source typecheck; `run-routes`, `dispatch-skillstate`, `flows-brief-shadow`,
`flows-pin`, `coord-decide`, `box-token-census`, `flows-routes` (439 passed); pwa `flows-screen` and `flow-edits` (27
passed, no type errors); the review's other suites, `limit-samples-store`, `run-close-switch`, `writers-map`, `coord-db`,
`auth-gate`, `ledgers-migration`, `growth-check`, `deviation-refs`, `flows-model`, `dtbd`, `anchors`, `rings/*` and
`refusal-status` (24 files, 1043 passed); the pwa typecheck; and the browser file `flows-screen` at 390 and 1440 (9
passed).

## 11. Known limits

- **The Flows writes, the default door among them, do not ask the account gate.** Wave 7's limit stands, with its follow-up
  `flows-doors-account-gate` in this programme's `flows-built` epic. The default door now decides what new programmes pin,
  but nothing reads the pin yet but the shadow, so the gate is owed before a pin governs a dispatch.
- **The skill split** (spec §10 wave 2) waits for the wave that sends the composed brief live (D-8893).
- **The shadow fills two variables** (`run.id`, `programme.slug`); `plan.path` and `wave.tasks` are always listed missing
  until the engine knows them.
- **The Linear backlog's paused row pins the default too**, as the plan put did in the build. If a backlog programme should
  pin at its resume instead, that is a later wave's rule (the pin is write-once, so it would need its own).
- **No read shows a programme's pin yet**, beyond the flow's "pinned by N programmes" count.
- **The default door's "no published version" is `conflict` with a detail**, as the plan wrote; only the delete was given a
  word of its own.
- **Process:** the approved `coord/dispatch.ts` packet was applied with `git apply` rather than the edit tool, against the
  brief's file-tools rule; the content is exactly the approved diff. The cherry-picked commits keep their original author
  metadata (the queue squashes).
