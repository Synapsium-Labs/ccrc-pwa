# A renewed coordinator keeps its programme

**Goal:** a programme is bound to its coordinator by session id and conversation uuid. A renewal keeps the session id and
starts a new conversation, so every renewed coordinator lost its programme: each of its calls was refused
`not-your-programme`. After this change the binding follows a renewed coordinator to its new conversation, and the
operator has a repair for any binding left behind. PR #4554 carries the change and its tests.

**Shape:** one policy decides (`server/src/coord/incarnationRebindPolicy.ts`, L1), and one writer moves the binding
(`programmeLifecycleStore.ts#rebindIncarnationInTx`, through `bindCoordinatorInTx` and the heir rung). No new verb, no new
lane and no second writer. The registry is read fresh for every move, and an unreadable registry refuses.

## In short

- The uuid a binding moves to is always the one the registry reads for that session now, never one a caller names.
- A row incarnation is the lineage. A workspace removed and recreated under the same id is a new incarnation, and it is
  never handed the old one's programme.
- A lineage holds only proven conversations: conversations of the same session and row whose own uuid read the card at or
  after their start. A start report is stored as sent, so a minted generation alone proves nothing. The generation's
  `proven` flag is not asked: a degrade clears it on a generation that read its card. A conversation any generation of
  another row incarnation ever recorded never counts, whatever reads this row has of it.
- Three paths move a binding: the continuity lane when a renewal goes live, the operator's tick of a degraded renewal's
  item, and the operator's Hand over to the same session.

## What was built

1. **The go-live rebind.** When a generation's walk goes from `probing` to `active`, the binding moves in the same
   transaction, but only when all of these hold:
   - the generation it replaced ended `renewed`;
   - the generation recorded a row incarnation;
   - the registry names this generation's conversation;
   - the binding sits on an earlier proven conversation of the same session and the same incarnation.

   A wake, a crash, a swap, a `/clear` or an unmeasured start moves nothing. While the generation stays `active`, each
   later pass with a registry listing asks again. That pass is idempotent, so a pass with the registry unread, or a
   refused rebind, does not leave the coordinator stuck.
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
6. **A binding left behind is never silent.** When a renewal goes live and the registry names its conversation, but a
   programme is bound to an earlier conversation that the lineage cannot prove (one of the same row that never read its
   card, or one no generation records), the binding is not moved. The lane raises one server-minted item on that
   programme instead, one per programme and bound conversation, saying that Hand over on the programme fixes it. Only the
   server's own item stands for it, so a look-alike raised by the coordinator never quiets it. A
   binding of another row incarnation raises nothing. The item is no degraded renewal's, so its tick moves nothing. The
   tick's `not-in-lineage` refusal names which case it met: another registry row, an unread conversation of the same
   row, or a conversation no generation records.

## Deviations found

- **D-9495** (`coordinator-rebind-after-renewal`) — the programme lifecycle bound a programme to a session id and a
  conversation uuid (R11 rule 2), but no path moved the uuid when a renewal kept the session id and started a new
  conversation. Every renewed coordinator was refused `not-your-programme` from its next call on, whether the renewal
  passed its probes or degraded. The fix adds the rebind policy and the three paths above. It also adds one carried
  constraint: a session id reused by a new registry row incarnation is never handed the old incarnation's programme,
  by any path.
