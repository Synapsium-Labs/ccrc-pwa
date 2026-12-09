# Wave 353, a renewed coordinator keeps its programme (#4537)

Base: main `cc0c81e651`. No deviation number was allocated for this wave; what the ledger should learn is below.

## The defect

A programme's binding names the coordinator's session id and the uuid of the incarnation that was bound
(`programs.coordinatorUuid`). A renewal, and a `/clear`, keep the session id and change the uuid. Nothing moved the
binding, so the live incarnation was refused on its own programme: `claimed-by-another` naming itself on a run open
(`openRunOwnershipOf`'s `sameIncarnation` check), `not-your-programme` on items, calls and returns
(`coordinatesProgramme`). The boot re-measure's step 3 skipped such a programme because its binding already named the
claimant, and the hand-over door's same-heir rule keeps the stored uuid on purpose.

## What was measured first

**The binding's uuid and `continuity_starts.uuid` are the same quantity.** The binding stores the uuid the client
attributes with, which is the registry's `$REG/<id>.uuid`, which ccd's `_sync_uuid` keeps equal to Claude Code's
conversation id. The session hook's start report sends that event's `session_id` as `startedUuid`, and the start door
attributes the sender against the registry before `insertStart` writes it. So a generation's start row records the uuid
the incarnation attributed with, and `continuity_generations` links each generation of a session identity to its start.

**A compaction keeps the uuid; a `/clear` rotates it.** Five transcripts on the fleet box with a compaction boundary each
carry one `sessionId` from first line to last, before and after the boundary. The lane never mints from a `compact` start
(`generationStart.ts#startReadSkip`). A `/clear` starts a new conversation under a new uuid and mints the next generation,
outcome `cleared`. So the rule below carries a renewal and a `/clear`, and has nothing to do for a compaction.

**A resume keeps the uuid and still mints a generation** (review fix round 1, F2). Every account swap and every wake from
hibernation is a resume: the lane mints the next generation under the same uuid (`continuity-generations-lane.test.ts`
pins `minted: 1` for it). So the stored uuid can begin several ended generations of one identity, and the rule takes the
newest of them.

**The registry row incarnation separates a seat from a reused name** (fix round 1, F1). For a coordinator a generation's
identity is its session id, and the lane mints the next generation for any start under that id, so the line alone cannot
tell a renewal from a workspace removed and added again under the same id. ccd mints a row's incarnation once, when the row
is created (`_reg_generation_init`; ccd also calls it from the supervise path and from a workspace restore, and every call
mints only when the file is absent), keeps it in `$REG/<id>.generation` across every respawn, swap and wake, removes it only
when the row is purged, and spawns each session with it as `CCRC_SESSION_GENERATION`. The
hook reports it with every start (`rowIncarnation`, null when the pane has no such variable), and the lane copies it onto
the generation it mints (`continuity_generations.rowIncarnation`). Measured on the fleet box at the fix round: 78 of the 79
registry rows that carry a uuid carry a generation file, and this worker's pane carries the variable. What I could not
measure: how many recorded starts on the server carry one, because the server's database is on the other box. The code
says a start reports null only from a pane spawned without the variable or from a build older than the field. ccd spawns
without it on a contended lock and when no lock tool is installed, and warns then; the resume retry whose lock cannot be
taken again drops it without a warning (fix round 2, R2-F5), and a swap or a wake is such a resume.

## The rule (the coordinator's call)

The binding moves to a new incarnation only when the server's own record proves that incarnation continues the bound
one:
- the stored uuid began one or more ended generations run in the bound session, all of one identity and at most one non-null
  row incarnation, and the carry starts from the newest of them;
- the new uuid is that identity's one live generation in the bound session, later in its line; and
- every generation under the stored uuid, the live one and every generation of the identity between them agree on the
  registry row incarnation. A null row incarnation agrees with any: it is "not recorded", never another row. The stored
  uuid's older generations count too (fix round 2, R2-F1), so a null on the newest of them never hides an older recorded
  row.

Anything else is left as it is, with its reason: `no-uuid` (a migration-seeded binding, which compares by id already),
`unread`, `bound-to-live`, `no-earlier-generation`, `no-live-generation`, `ambiguous` (two live generations, or the stored
uuid under two identities or two non-null row incarnations) and `row-changed` (the session id was reused by a re-created
row). A name match alone never moves it. A crash respawn, a swap and a wake of the same coordinator on the same row keep
their row incarnation, so they carry.

- **Decide in L1:** `server/src/coord/renewedBinding.ts#renewedBindingOf`, pure, imports nothing.
- **Act through the one writer:** `programmeLifecycleStore.ts#carryRenewedBindingsInTx` walks every live bound programme
  (a real one or an unfiled placeholder) with a stored uuid, asks the decider, and moves a `rebind` through
  `bindCoordinatorInTx`, which journals a `coordinator` event: actor `system`, why "renewed: the continuity record shows
  this incarnation continues the bound one", `sessionUuid` the new uuid, detail `{from, to, renewal: {fromUuid, toUuid,
  identity, fromN, toN}}`. It joins `bindCoordinatorInTx`'s closed list and its pin. A rebind the writer refuses (the new
  incarnation owns another live programme, R11 rule 4) is reported by programme and target uuid and left; the lane logs it
  once while it stands (below).
- **The read:** `continuityStore.ts#generationsOfSession`, every generation run in the session with its start's uuid and
  the row incarnation it was minted on, all-or-failure. The lifecycle store declares the port it needs (`SessionGenerationsRead`) and `CoordStore` hands it this
  read, so the lifecycle store reads no continuity table.

## The two triggers

**(a) Without a restart: the generations lane's pass.** `generationsPass` calls `coord.carryRenewedBindings(now)` once a
pass, after step TWO's mints, through `GenerationsCoord`, the port the lane declares onto `CoordStore`; continuity
imports nothing of coord's store. Why there and not on the refusal path's re-check:

- The refusal path is a read. `openRunOwnershipOf` and `coordinatesProgramme` are asked inside many transactions and by
  read doors; making them write would hide a binding change inside an answer.
- Both places need the same fact, the minted live generation, so the refusal path would not carry any sooner. The lane
  carries within one lane period (30 s) of the mint, whether or not the coordinator acts, so the console's coordinator
  line reads `led` again without the coordinator having to be refused first.
- Every pass, not only a pass that minted: a carry a throw stopped is tried again on the next pass, and the steady state
  is one read of the live bound programmes that finds nothing to do.
- In shadow too: the carry acts on no session and moves only a binding the record proves.

**(b) A binding already stuck: the boot re-measure.** `remeasureAtBootInTx` runs the same carry after step 3, and its
report gains `renewed`. The rollout's restart clears today's stuck programmes with no operator act, as long as the
generations lane recorded both incarnations (below).

## The hand-over door

Its same-heir rule stays as it is: naming the bound session as its own heir keeps the stored uuid, so a door never hands
a reused name anything. **No new ticket for the console's Hand over control:** it is the programme lifecycle plan's W6
(`2026-11-24-programme-lifecycle.md`, "controls"), and it would not have cleared this defect anyway, because a self
hand-over keeps the stored uuid; a hand-over to another session and back works through the API today.

## Residuals

- **A binding with no recorded generation under its uuid stays refused.** A coordinator's first generation is minted from
  its newest start (`firstMintOf`), so a coordinator bound and then renewed before the lane ever minted for it (the lane
  read failed throughout, or the binding predates the generations lane) has no generation under the stored uuid. The
  rule leaves it (`no-earlier-generation`), the same answer it gives a reused name. Its way out is the hand-over to another
  session and back, or the W6 control.
- **A re-created row whose starts report no row incarnation is still carried by the line alone.** A null row incarnation
  never blocks a carry, or every generation recorded before the field existed would never carry. So a workspace removed
  and added again under the same id, whose starts arrive with no row incarnation (a pane spawned without the variable),
  is carried as a renewal would be. Where the row incarnation is recorded on both sides, the carry stops (`row-changed`).
  Exactly: the chain the carry compares is every generation of the identity from the stored uuid's first generation to
  the live one, and it carries when its recorded row incarnations are all one value, or all null. (Before wave 357's fix
  D the chain started at the stored uuid's newest generation, so a generation on another row between two resumes of the
  stored uuid was not compared; it is now.) The same residual can be reached in two hops (review 5468's L1-2, refuted and
  kept): generation 1 on R1 is bound, a null renewal (generation 2) is carried, and a re-created row's generation 3 on R2
  is then carried from generation 2, whose own record names no row.
- **The window, and what the renewed incarnation sees in it.** From the renewed start until the next lane pass mints its
  generation and carries the binding (one or two lane periods, up to about a minute), a run open by the renewed
  incarnation is refused `claimed-by-another` naming its own session id, and the item, call and return doors answer
  `not-your-programme`. The coordinator skill's clause 8 reads `claimed-by-another` as a stop, and its open-run reference
  says the refusal does not lapse, with no exception for a refusal naming the caller itself. So a renewed coordinator
  that opens a run in that window stops and waits to be woken, rather than retrying after the pass. The window is
  older than this change (the refusal path is unchanged); this change only shortens it from "until an operator acts" to
  one or two lane periods. The skill and its references are not touched here.
- **A refused carry stands until the operator acts.** When the renewed incarnation started a second programme before the
  carry (a start is allowed: the old incarnation's `coordinator` events name the old uuid, so the new one reads as never
  joined), `bindCoordinatorInTx` refuses the carry `owns-another-programme`, and the first programme stays bound to the old
  incarnation. The lane logs it once per programme and target uuid while it stands (a memo the watcher keeps, so a server
  restart logs a standing one once again), and the boot pass logs no refusal line.
- **The join sweep (W4) is not built.** When it is, it should read a carried binding as joined (it does: the binding
  names the new uuid, and the carry's `coordinator` event names it), and it should not mint a placeholder for a renewed
  incarnation before the carry: the carry's `bindCoordinatorInTx` would then meet the partial unique index and throw. In
  the lane that throw is caught and logged each pass; at boot it rolls back the whole re-measure, steps 1 to 3 included.
  **Deferred** (the coordinator's call in fix round 1): running the boot carry in its own transaction, or counting a
  collision as refused, is recorded for the W4 join sweep's plan, since no writer in the tree can make that placeholder
  today.

## Tests

- `server/test/renewed-coordinator-binding.test.ts` imports nothing this change adds, so it runs on `main` too. The
  coordinator's starts report a row incarnation, as a ccd-spawned pane's do.
  - Red on main and green after: (a) a renewal carried by the lane, then a run open and the call door's gate accepted,
    with one renewal event; (b) a stuck binding carried by the boot re-measure; (e2) a `/clear` carried.
  - The controls, green on both: (c) a reused session id with no recorded generation under the bound uuid is refused and
    the binding is unchanged, by the lane and the boot; (e1) a compaction mints nothing and moves nothing.
  - Fix round 1:
    - (a) records another session's compaction first, so generation ids and start ids differ (F4).
    - (d) puts the stored uuid on an ended Overlord generation inside the bound session, and expects no carry (F3).
    - (f) a resume under the same uuid mints generation 2, the renewal mints 3, and the binding follows (F2).
    - (g) a re-created row under the same id is not carried; a respawn on the same row is, and so is a line whose first
      start reported no row incarnation (F1).
    - (h) a pass that mints nothing still carries (F6).
    - (i) a carry refused because the renewed incarnation owns another programme logs one line over three passes and a
      boot (F5).
  - Fix round 2: (i) also pins the memo's key and its forgetting. A refusal that stops standing (the programme handed to
    another session) and stands again (handed back) logs again, once. A further renewal whose incarnation owns a third
    programme logs its own line for the same programme (R2-F2).
- `server/test/renewed-binding-decider.test.ts`: every verdict of the decider, the resume line, the row-incarnation span,
  a null row incarnation, the leave words and their guard, and the why the behaviour file spells. Fix round 2 adds R1,
  null, then R2 live under the stored uuid (`row-changed`; the same chain on one row carries, R2-F1), and another
  identity's generation on another row inside the span (`rebind`, R2-F3).
- `server/test/continuity-generations-store.test.ts`: `generationsOfSession` read directly over two sessions (M13), after
  a start that mints nothing, so generation ids and start ids differ; and an empty row incarnation fails the whole read
  (R2-F4).
- `server/test/continuity-renewal-readings-wiring.test.ts`: the watcher hands every generations pass its refusal memo
  (R2-F2). The field is optional on the lane's deps, so only this pin sees it dropped.

Mutants, each run at fix round 2's code against the four files above in a scratch clone of the branch. All 20 are killed:

| Mutant | Killed by |
|---|---|
| M1: rebind to any one live generation of the session, whatever the stored uuid | 14 cases: (a), (c), (d), (f), (g), 9 decider cases |
| M2: the lane's pass does not run the carry | (a), (e2), (f), (g), (h), both (i) cases |
| M3: the boot re-measure does not run the carry | (b) |
| MF2: the stored uuid on two generations is `ambiguous` again | (f), the decider's resume and R2-F1 cases |
| MF2b: `from` is the first earlier generation, not the newest | (f), the decider's resume and R2-F1 cases |
| MF1: the row-incarnation check dropped | (g) re-created row, the decider's seat and R2-F1 cases |
| MF1b: the span is only `from` and `to` | the decider's seat case (a generation between on another row) |
| MF1c: a null row incarnation counts as a row | (g) respawn, the decider's null and R2-F1 cases |
| MF1d: the stored uuid under two rows is not `ambiguous` | the decider's ambiguity case |
| MF3: the live generation of any identity | (d), the decider's identity case |
| MF4: the read joins a generation to the start of the same id | (a), the store's direct read case |
| M13: the read drops its session filter | the store's direct read case, (d) |
| MF6: the carry runs only on a pass that minted | (h), both (i) cases |
| MF5: every refusal logged on every pass | both (i) cases |
| X1r: the R2-F1 fix reverted, the span alone compared | the decider's R2-F1 case |
| X2: the span without its identity filter | the decider's R2-F3 case |
| X3: the refusal memo keyed on the programme alone | the second (i) case (a new target uuid) |
| X4: the refusal memo never forgets | the second (i) case (stands again) |
| X5: the read's row-incarnation check dropped | the store's empty row incarnation case |
| X6: the watcher hands the pass no memo | the readings wiring pin |
