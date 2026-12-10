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
outcome `cleared`. So the rule below moves a binding after a renewal and a `/clear`, and has nothing to do for a compaction.

**A resume keeps the uuid and still mints a generation** (review fix round 1, F2). Every account swap and every wake from
hibernation is a resume: the lane mints the next generation under the same uuid (`continuity-generations-lane.test.ts`
pins `minted: 1` for it). So the stored uuid can begin several ended generations of one identity, and the rule takes the
newest of them (the carry did; the rule below asks each conversation's own card read instead, so a resumed line needs no
newest).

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

## The rule since the consolidation with D-9495

#4542 landed this wave's renewal carry while D-9495 (#4554) was in review for the same bug. The two were two writers of one
fact, so #4554 keeps one: its rebind. `server/src/coord/incarnationRebindPolicy.ts#decideIncarnationRebind` decides, and
`programmeLifecycleStore.ts#rebindIncarnationInTx` writes (a compare-and-set on the bound uuid, the heir rung, the
withdrawal of an unfiled placeholder the new conversation holds, then `bindCoordinatorInTx`). The carry, its decider
(`coord/renewedBinding.ts`), its read (`generationsOfSession`), its lane step and its boot step are deleted. The measurements
above still hold, and so does the scope of the cases this wave set out to fix: whatever start began the conversation (a
renewal, a `/clear`, a crash respawn, a swap or a wake), the binding moves to it when the record proves it. What proves it
is stricter than the carry:

- **The uuid it moves to is the registry's.** The binding moves only to the uuid the registry reads for the session on the
  pass that asks (`RegistryUuidRead`), and only when that is the conversation of the session's live generation. An unlisted
  registry, an unreadable row or another conversation refuses, and nothing moves. The carry read no registry.
- **The row incarnation is the lineage, and another row wins.** The live generation must have recorded a row incarnation; a
  start that recorded none is no lineage (`no-lineage`). The bound uuid must be the conversation of an earlier generation of
  the same session AND the same row incarnation; a conversation that any generation of another row ever recorded never
  counts, even when a start planted under this row names it. The carry let a null row incarnation through (its residual
  below), and judged a chain of rows, not each conversation.
- **A conversation proves itself by its own card read.** A start report is stored as sent, so a minted generation proves
  nothing alone. Both the live conversation and the bound one must have a card read by their own uuid at or after their own
  start (`continuityStore.ts`'s `READ_OWN_CARD_SQL`, one text for both). The carry asked for none. The generation's `proven`
  flag is not asked: a degrade clears it on a generation that read its card, and a shadow walk's clearing sets it with none.
- **The start's class is not asked.** A first review round of #4554 narrowed the rebind to a renewal (the generation it
  replaced ended `renewed`); that narrowing locked #4537's own `/clear`, crash-respawn, swap and wake cases out with no
  item, which #4542 had carried. It is gone: a same-row `/clear`, respawn, swap and wake move by the same proof as a renewal.
- **A binding left behind raises an item.** When the registry measures the session, a binding the rule leaves on another
  conversation for want of proof raises a server item on its programme. Its origin decides which item:
  - shown to be a conversation of the row the registry holds now (the generation's own incarnation, equal to the registry
    row's current one): `unproven` (it never read its card) and `own-card-unread` (the live conversation has not read its
    own). That item's fix is Hand over to the same session, which takes the session's current conversation;
  - anything else: `unrecorded` (no generation records it), `no-incarnation` (the start recorded none) and
    `lineage-unreadable`. That item is neutral: it names the programme and the session, says the server could not check which
    workspace the binding belongs to, and asks the operator to check before changing the coordinator. It never recommends
    Hand over, because the bound conversation may be another workspace's that reused the id (the coordinator's ruling,
    after an automated security review found the previous round recommended it there).

  Before either, every conversation that a generation of another incarnation than the registry row's CURRENT one recorded
  is excluded, read by that current incarnation (`$REG/<id>.generation`, read by the watcher for each bound session with
  a live generation; `continuityStore.ts#registryRowOfSession`), whatever the generation's own incarnation says. A binding
  of another row raises nothing, and while the registry row's incarnation cannot be read nothing is raised. The item is
  raised once the generation's walk has ended on the column the pass reads (`renewalFeed.ts#strandedRaisesAt`), so a
  conversation still inside its walk has its chance to read its card first. Only the server's own item, by its title, in
  any state, stands for it: a later pass, a restart or a dismiss never raises it again. The two kinds have different
  titles, so both can stand for one binding when what the server can show changes between passes (a neutral item while the
  start had no incarnation, then the Hand over item once a later generation shows the binding on the registry's current
  row). The carry left such a binding silent. A coordinator with no generation is not covered (Residuals).

## When it is asked

- **On the live walk:** in the step that makes a generation `active` (`probing` to `active`: its card read and a probe round
  passed), in the same transaction.
- **On the late proof (#4573):** in the step that takes a `degraded` generation back to `active` (its conversation read its
  current card in the stay and passed a start round opened on that read), in that step's transaction
  (`generationMachine.ts#provesConversation`). The settle of its renewal item is not in that transaction: it is a planned act
  (`settle-item`), taken after the pass. The lineage's card reads are still the proof.
- **On every later pass** that lists the registry, for each generation whose `state` is `active` (review A5): a pass whose
  registry was unlisted, or whose move was refused, leaves nothing stuck. The policy answers nothing to do unless a binding
  is stale, so the steady state is quiet.
- **In shadow too.** The card door records a read whatever the continuity row's mode (only the anchor slot that tells a
  session to read its card is gated, by its own Shadow lanes row), so the proof is the same in shadow. A shadow mint leaves
  `state` at `active`, so every live generation is asked on every listed pass, and the move needs no walk to go live: the
  conversation's read is the proof. #4542 carried in shadow for the same reason ("the carry acts on no session and moves
  only a binding the record proves"). What differs is what a shadow box has to show: a session reads its card in shadow
  only when something tells it to, so where the anchor slot is also in shadow a new conversation usually reads none, and
  its binding raises the item when its shadow walk ends (about 45 s after the mint, or `probing`'s 165 s after a read)
  instead of moving.
- **Not at boot.** The boot re-measure has no registry listing to prove a conversation by, so it moves nothing. The lane's
  first pass after a restart that lists the registry asks for every `active` generation, so a restart still clears a
  binding the record proves, one lane period later than #4542's boot carry did.

The watcher's log throttle #4542 added is kept: it throttles the rebind's lines on the later passes, so a refusal that
stands is logged once, and again only after a listed pass no longer answers it and it stands again. It forgets on a shadow
pass too.

## The hand-over door

Its same-heir rule changed with D-9495: the operator's Hand over that names the bound session as its own heir now takes
that session's current conversation, as the registry reads it, so it is the repair for any binding left behind. A session
naming itself, or any other identity path, still keeps the stored uuid, so a new incarnation reusing the name is handed
nothing by a door.

## Residuals

- **A coordinator that claims no open run gets no generation.** When it `/clear`s or respawns, the lane's role facts read
  `undecided` for it, so `startVerdict` skips the start: no generation is minted, nothing is asked, nothing moves and no
  item is raised. Its calls answer `not-your-programme`. When the live generation's conversation is the bound one, later
  passes answer nothing to do and log nothing; when the binding is on an earlier generation's conversation, they refuse
  `registry-names-another-conversation` and log it once while it stands. This predates #4542, whose carry needed a live
  generation too. The repair is the same-id Hand over. Paths to it: a plan put on a new slug, the operator's start door, a
  Hand over to an idle session, and closing wave N before opening wave N+1.
- **An open Hand over item can go stale.** If the workspace is later removed and recreated under the same id while the item
  is open, the same-id Hand over then takes the new row's conversation. The Hand over's step-up and the item's first line
  ("check that it is the coordinator of this programme") are the guard.
- **A swap or a wake before the move lands needs a fresh card read.** It starts a new generation, and the live generation's
  own conversation must read its card at or after its own start, so a read from before the swap or wake does not count.
  Without a new read, the binding raises the Hand over item (`own-card-unread`). #4542 carried it with no read.
- **A bound conversation that never read its card is not moved, whatever else proves it.** A coordinator bound before the
  card existed, or before its sessions were told to read it, has no read under the bound uuid: its first new conversation
  raises the item, and Hand over moves it. From then on its conversations read their cards, where the anchor slot is live.
- **What the registry row's incarnation cannot exclude.** A conversation no generation with an incarnation recorded is in
  no row, so a binding on it raises the neutral item even when it was another workspace's. The operator's check is the guard
  there; the item recommends no Hand over, and nothing moves on its own.
- **On the live walk a conversation that never reads its card ends `degraded`,** and the later-pass ask does not reach a
  degraded generation. There a coordinator, of any start class, gets the degraded renewal's item instead, raised on its
  newest claimed run's programme, and its tick moves that programme's binding only when the bound conversation is a proven
  one of the same row (otherwise it refuses `not-in-lineage` and names the case). A closed run counts as the newest claimed
  one, but only for a generation that already exists: the start mints one only while the session claims an open run (its
  role reads coordinator through `roleOf`'s `claimsOpenRun`), so a run closed before the `/clear` or respawn leaves no
  generation (the first residual above). A conversation that reads its current card in the stay and passes a start round
  opened on that read leaves `degraded` by #4573's late proof: the step moves the binding, and a planned act after the pass settles the item. A stale binding on another programme of the same session is reached by Hand over only.
- **A read after the item does not close it.** A conversation that reads its card after its walk ended moves the binding on
  the next pass, and the item stands until the operator dismisses it.
- **The window.** From the new start until its conversation reads its card and the next listed pass asks (one lane period
  after the read in shadow; the go-live step on the live walk), a run open by the new conversation is refused
  `claimed-by-another` naming its own session id, and the item, call and return doors answer `not-your-programme`. The
  coordinator skill's clause 8 reads that refusal as a stop. The window is older than this change.
- **A refused move stands until the operator acts.** When the new conversation started a second programme first, the writer
  refuses the move `owns-another-programme`, the first programme stays bound to the old conversation, and the lane logs the
  line once while it stands.
- **The join sweep (W4) is not built.** When it is, it should read a moved binding as joined (the binding names the new
  uuid, and the rebind's `coordinator` event names it), and it should not mint a placeholder for a new conversation before
  the move: the rebind withdraws an unfiled placeholder the new conversation holds, but a placeholder is never itself moved
  (#4554's review F2).

## Tests

- `server/test/renewed-coordinator-binding.test.ts`, #4542's file, runs the lane in shadow, the production default, with the
  card reads its rule never asked for. (a) a renewal moves once both conversations read their cards, and the new one opens a
  run and passes the call door; unread, it stays and raises its item once its walk ends. (b) a stuck binding is moved by the
  first listed pass after a restart (a new store over the same database, fresh memos), not by the boot or an unlisted pass;
  one the record cannot prove raises its item. (c) and (d) are the controls. (e) a `/clear`, (f) a resume then a renewal and
  (g) a crash respawn on the same row move; a re-created row does not and raises nothing; a start with no row incarnation, on
  either side, stays and raises the neutral item. (h) a pass that mints nothing moves. (i) a move the writer refuses is logged once
  while it stands, again when it stands again, and a new generation's refusal is its own line.
- `server/test/coordinator-rebind-renewal.test.ts`: the live walk, the retry, the go-live transaction, a `/clear` and a
  crash respawn that move, an `active` generation whose own conversation read no card (a cleared shadow walk) that moves
  only after its read, a `/clear` and a crash respawn on the live walk that end `degraded` unread (their degraded item is
  planned, and its tick moves the binding), the shadow rule, an unreadable lineage, every item case, which item each origin
  raises, and the exclusion by the registry row's current incarnation (a start with no incarnation and an unreadable lineage
  raise nothing for another row's conversation; nothing while that incarnation is unread).
- `server/test/incarnation-rebind-policy.test.ts`: every verdict of the policy, which item each origin raises and that the
  neutral one recommends no Hand over, and `strandedRaisesAt`.
- `server/test/session-generation-watcher.test.ts`: the watcher reads the registry row's incarnation for a bound session
  and hands it to the lane, and reads none for an unbound one.
- Mutants of the consolidation are listed in #4554's body, each red.
