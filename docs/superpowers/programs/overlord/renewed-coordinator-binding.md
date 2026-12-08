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

## The rule (the coordinator's call)

The binding moves to a new incarnation only when the server's own record proves that incarnation continues the bound
one: the stored uuid is the start uuid of an earlier (ended) generation run in the bound session, and the new uuid is the
same identity's one live generation in that session, later in its line. Anything else is left as it is, with its reason:
`no-uuid` (a migration-seeded binding, which compares by id already), `unread`, `bound-to-live`,
`no-earlier-generation`, `no-live-generation` and `ambiguous`. A name match alone never moves it.

- **Decide in L1:** `server/src/coord/renewedBinding.ts#renewedBindingOf`, pure, imports nothing.
- **Act through the one writer:** `programmeLifecycleStore.ts#carryRenewedBindingsInTx` walks every live bound programme
  (a real one or an unfiled placeholder) with a stored uuid, asks the decider, and moves a `rebind` through
  `bindCoordinatorInTx`, which journals a `coordinator` event: actor `system`, why "renewed: the continuity record shows
  this incarnation continues the bound one", `sessionUuid` the new uuid, detail `{from, to, renewal: {fromUuid, toUuid,
  identity, fromN, toN}}`. It joins `bindCoordinatorInTx`'s closed list and its pin. A rebind the writer refuses (the new
  incarnation owns another live programme, R11 rule 4) is counted `refused` and left.
- **The read:** `continuityStore.ts#generationsOfSession`, every generation run in the session with its start's uuid,
  all-or-failure. The lifecycle store declares the port it needs (`SessionGenerationsRead`) and `CoordStore` hands it this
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
- **The window.** From the renewed start until the next lane pass mints its generation and carries the binding (one or
  two lane periods), the renewed incarnation is still refused once.
- **The join sweep (W4) is not built.** When it is, it should read a carried binding as joined (it does: the binding
  names the new uuid, and the carry's `coordinator` event names it), and it should not mint a placeholder for a renewed
  incarnation before the carry: the carry's `bindCoordinatorInTx` would then meet the partial unique index and throw,
  rolled back and logged each pass.

## Tests

- `server/test/renewed-coordinator-binding.test.ts` imports nothing this change adds, so it runs on `main` too. Red on
  main and green after: (a) a renewal carried by the lane, then a run open and the call door's gate accepted, with one
  renewal event; (b) a stuck binding carried by the boot re-measure; (e2) a `/clear` carried. Green on both, the
  controls: (c) a reused session id with no recorded generation under the bound uuid is refused and the binding is
  unchanged, by the lane and the boot; (d) a stored uuid that is another session's generation is not carried; (e1) a
  compaction mints nothing and moves nothing.
- `server/test/renewed-binding-decider.test.ts`: every verdict of the decider, the Overlord-identity case, and the why the
  behaviour file spells.

Mutants, each run against both files in a scratch clone of the branch:

| Mutant | Killed by |
|---|---|
| M1: rebind to any one live generation of the session, whatever the stored uuid | (c), (d), (a), and four decider cases |
| M2: the lane's pass does not run the carry | (a), (e2) |
| M3: the boot re-measure does not run the carry | (b) |
