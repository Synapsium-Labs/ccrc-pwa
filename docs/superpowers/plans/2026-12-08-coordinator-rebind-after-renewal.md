# A renewed coordinator keeps its programme

**Goal:** a programme is bound to its coordinator by session id and conversation uuid. A renewal keeps the session id and
starts a new conversation, so every renewed coordinator lost its programme: each of its calls was refused
`not-your-programme`. After this change the binding follows a renewed coordinator to its new conversation, and the
operator has a repair for any binding left behind. PR #4554 carries the change and its tests.

**Shape:** one policy decides (`server/src/coord/incarnationRebindPolicy.ts`, L1), and one writer moves the binding
(`programmeLifecycleStore.ts#rebindIncarnationInTx`, through `bindCoordinatorInTx` and the heir rung). No new verb, no new
lane and no second writer: main landed #4542 for the same bug (#4537) while this was in review, and this change replaces
its decision with this one and deletes its carry, so one writer moves a renewed binding (see "One writer since #4542"
below). The registry is read fresh for every move, and an unreadable registry refuses. The two compositions of policy and
writer (the go-live rebind and the tick's) live in `server/src/coord/incarnationRebindStore.ts`, beside `CoordStore`, which
owns their transactions; they were cut out of `store.ts` so that file stays within the growth check's per-PR limit.

## In short

- The uuid a binding moves to is always the one the registry reads for that session now, never one a caller names.
- A row incarnation is the lineage. A workspace removed and recreated under the same id is a new incarnation, and it is
  never handed the old one's programme.
- A lineage holds only proven conversations: conversations of the same session and row whose own uuid read the card at or
  after their start. A start report is stored as sent, so a minted generation alone proves nothing. The generation's
  `proven` flag is not asked: a degrade clears it on a generation that read its card. A conversation any generation of
  another row incarnation ever recorded never counts, whatever reads this row has of it. The conversation the binding moves
  to proves itself the same way, by its own card read.
- Which start began the conversation is not asked: a renewal, a `/clear`, a crash respawn, a swap and a wake move by the
  same proof.
- Three paths move a binding: the continuity lane (when a generation goes live, and on later passes, in shadow too), the
  operator's tick of a degraded renewal's item, and the operator's Hand over to the same session. A binding left behind
  for want of proof raises one server item: the Hand over one only when the binding is shown to be of the row the registry
  holds now, a neutral one otherwise.

## What was built

1. **The go-live rebind.** When a generation's walk goes from `probing` to `active`, the binding moves in the same
   transaction, but only when all of these hold, whatever start began the generation:
   - the generation recorded a row incarnation;
   - the generation's own conversation read its card at or after its own start;
   - the registry names this generation's conversation;
   - the binding sits on an earlier proven conversation of the same session and the same incarnation.

   While the generation stays `active`, each later pass with a registry listing asks again. That pass is idempotent, so a
   pass with the registry unread, or a refused rebind, does not leave the coordinator stuck. In shadow no walk goes live,
   and that pass is the one ask: the card door records a read whatever the row's mode, so the proof is the same.
2. **The tick.** When the operator ticks the server-minted item of a degraded renewal, the item's own programme moves to
   the registry's conversation. This happens only while the registry row's incarnation is the incarnation of the
   generation the item is about, and only when the binding is on a proven conversation of that same session and row.
   The generation the item is about can be the first of a recreated row, so the incarnation check alone would pass for
   the old row's binding. Any refusal refuses the whole tick (`rebind-refused`, 409), and the item stays open. The move
   records the signed-in operator's device. The registry's uuid and incarnation are one bracketed reading: a row
   recreated between them reads as unmeasured.
3. **Placeholders are not rebound.** A placeholder's rebinding waits for the join sweep's rule. With a real programme and
   a placeholder both stale in one lineage, the writer's placeholder withdrawal or its heir rung would otherwise decide
   by slug order. So no path moves an unfiled placeholder. The tick of an item whose programme is an unfiled placeholder
   bound to the session refuses `rebind-placeholder` (409). The console says the programme is not filed yet, so it cannot
   be moved, and that Dismiss closes the item once the programme has no open run. Nothing mints an unfiled placeholder
   bound to a session today.
4. **The same-id Hand over.** When the operator hands a programme over to the session it is already bound to, the binding
   takes that session's current conversation.
5. **The Hand over button.** The programme header has a Hand over button. Its sheet starts on the stored binding's
   session (`boundSession`, an additive field of the programmes read), even when the line reads `no-coordinator`. It
   lists only sessions of the programme's project.
6. **A binding left behind raises an item.** When the registry measures the session but a programme stays bound to
   another conversation for want of proof (one of the same row that never read its card, one no generation records, a live
   conversation that has not read its own, a start with no row incarnation, or a lineage that cannot be read), the binding
   is not moved. The lane raises a server-minted item on that programme instead, at most one of each kind per programme
   and bound conversation (the two kinds have different titles, so both can stand for one binding when what the server
   can show changes between passes), once the generation's walk has ended. The item that says Hand over on the programme fixes it is raised
   only for a binding shown to be a conversation of the row the registry holds now (the generation's own incarnation, equal
   to the registry row's current one: `unproven`, `own-card-unread`). Every other binding (`unrecorded`, `no-incarnation`,
   `lineage-unreadable`) raises a neutral item that names the programme and the session, says the server could not check
   which workspace the binding belongs to, and asks the operator to check before changing the coordinator; it recommends no
   Hand over, because the bound conversation may be another workspace's that reused the id (the coordinator's ruling,
   after an automated security review of the previous round). Before either, every conversation that a generation of
   another incarnation than the registry row's CURRENT one recorded is excluded, read by that current incarnation
   (`$REG/<id>.generation`, which the watcher reads for each bound session with a live generation), whatever the
   generation's own incarnation says, and while it cannot be read nothing is raised. Only the server's own item stands for
   either, so a look-alike raised by the coordinator never quiets it. A binding of another row incarnation raises nothing.
   Neither item is a degraded renewal's, so its tick moves nothing. The
   tick's `not-in-lineage` refusal names which case it met: another registry row, an unread conversation of the same
   row, or a conversation no generation records.

   Not covered, so not "never silent": a coordinator that claims no open run when it `/clear`s or respawns gets no generation: the lane's role facts read `undecided` for it, so `startVerdict` skips the start, nothing moves and no item is raised. This predates #4542, whose carry needed a live generation too, and the repair is the same-id Hand over. Paths to it: a plan put on a new slug, the operator's start door, a Hand over to an idle session, and closing wave N before opening wave N+1. An open Hand over item can go stale if the workspace is
   later recreated under the same id: the same-id Hand over then takes the new row's conversation, and the Hand over's
   step-up and the item's check line are the guard. A swap or a wake that starts a new generation before the move lands
   needs the conversation to read its card again after that start, or its binding raises the Hand over item, where #4542
   carried it.

## One writer since #4542

Main landed #4542 for the same bug (#4537) while this change was in review. It carried a binding on the recorded
generations alone (`coord/renewedBinding.ts` deciding, `carryRenewedBindingsInTx` writing), from every generations-lane
pass and from the boot re-measure. That is a second writer of the same fact, and its rule is weaker than this one on the
cases the reviews here closed. This change keeps one mechanism, the go-live rebind above, and deletes the carry: the
decider and its unit tests, the store's carry and its `generationsOfSession` read, the lane's carry step and its port
member, the boot re-measure's `renewed` count, the carry's leave words in the mail-routes scan and its row in the
run-session census. The watcher's log throttle that #4542 added is kept: it now throttles the go-live rebind's retry
lines, so a refusal that stands is logged once, and again only after it stops standing and stands again.

The start's class is not asked. A first review round here narrowed the rebind to renewals (the generation it replaced
ended `renewed`); that locked #4537's own `/clear`, crash-respawn, swap and wake cases out with no item, so the
coordinator's correction dropped it: those cases move by the same proof as a renewal.

What changes against main (#4542's carry), for a binding on an earlier conversation of the same session:

- **Both conversations prove themselves by their own card read.** The carry moved a binding as soon as a later generation
  was minted. The rebind moves it only when the live generation's conversation read its card at or after its own start
  and the bound conversation did the same on the same registry row (reviews F1, G1). A forged start proves nothing.
- **On the live walk, at go-live.** There the move waits for the probes to pass too (`probing` to `active`); an `active`
  generation whose own conversation read no card (a cleared shadow walk) moves nothing until it reads one.
- **In shadow, by the read alone,** on the next pass that lists the registry (#4542 carried in shadow too). Where nothing
  tells a session to read its card (the anchor slot in shadow), the binding raises its item instead of moving.
- **A start recorded with no row incarnation is no lineage**, and a conversation another row recorded never counts (the
  round 4 security ruling). The carry let a null row incarnation through.
- **The registry must be read and agree**: unlisted, unreadable or naming another conversation refuses (A5). The carry
  read no registry.
- **The boot moves nothing.** It has no registry listing to prove the live conversation by; the lane's first pass after a
  restart that lists the registry asks again for every `active` generation (review A5), so a restart still clears a
  binding the record proves, one lane period later.
- **A binding left without proof raises one server item** on its programme, in every start class, once the walk has ended
  (G1 (b), H2). The carry left it silent. The Hand over item is raised only for a binding shown to be of the row the
  registry holds now; any other binding raises a neutral item that recommends no Hand over, and a binding of another row,
  read by the registry row's current incarnation, raises nothing. On the live walk, a conversation that never reads its
  card ends `degraded` instead, which the later-pass ask does not reach: the degraded renewal's item, which the lane plans
  for a coordinator of any start class, asks the operator, and its tick moves the binding only when the bound conversation
  is a proven one of the same row (otherwise it refuses `not-in-lineage` and names the case).

#4542's own tests are kept, with the card reads its rule never asked for, so each case it carried moves again; each case
without the reads pins that the binding stays and, once the walk ends, raises its item. The boot case is now a restart
followed by the first listed pass. The programme lifecycle spec's amendment and the task note that #4542 added are revised
to the consolidated rule.

## Deviations found

- **D-9495** (`coordinator-rebind-after-renewal`) — the programme lifecycle bound a programme to a session id and a
  conversation uuid (R11 rule 2), but no path moved the uuid when a renewal kept the session id and started a new
  conversation. Every renewed coordinator was refused `not-your-programme` from its next call on, whether the renewal
  passed its probes or degraded. The fix adds the rebind policy and the three paths above, and replaces #4542's renewal
carry, which landed for the same bug meanwhile, so one writer moves the binding. It also adds one carried
  constraint: a session id reused by a new registry row incarnation is never handed the old incarnation's programme,
  by any path.
