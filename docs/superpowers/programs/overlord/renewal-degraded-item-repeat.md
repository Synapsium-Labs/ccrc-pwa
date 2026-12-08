# Renewal: the degraded item comes back after the operator answers it (overlord wave 352)

Task note for the ledger to fold. Ticket: renewal-degraded-item-repeat. No deviation number was allocated.

## 1. What was wrong

A degraded long-lived generation stays `degraded` until a hard due, a `renew-now` or a start (`generationMachine.ts`,
the `degraded` arm). On every live pass the generations lane plans `standingActs('degraded', itemStandingOf(…))`, so an item
a crash or a throwing raise lost is raised later (review 2149 F3). `itemStandingOf` counted only `itemsFor(…).open`, which
leaves out `done`, `dismissed` and `withdrawn` items and any item still held. The act's check before it raises read the same
open list, plus an in-process memo keyed `raised:<genId>:<stay>:<kind>` (`renewalActs.ts#raiseDegraded`).

The memo is this process's alone. So once the operator ticked the item and the coordinator confirmed it, or the operator
dismissed it, the first pass after a server restart found no open item and raised it again for the same generation and
the same stay. The plan's own departure `degraded-item-deduplicated` (W1a renewal act, `departures.md`) recorded this
("an item the operator dismissed is raised once more after a restart"). It was never meant to undo an operator's answer.

## 2. The fix and why this source

**Source chosen: a store read of the generation's items in any state, decided in L1.** The raise record (the memo key) is
not a durable fact: it is lost on every restart, which is the failure. The items table is the durable record that an item
was raised, with its raise time, so the fact "an item was raised for this stay" is derived from it and has no second writer.

- `renewalFeed.ts#renewalItemStanding` (L1, pure): an item with the generation's title prefix stands when it was raised in
  the current stay (`raisedAt >= enteredAt`), in any state, held or not; or when an item with the prefix from an earlier
  stay is still `open` or `checking` (the old one-open-item-per-generation rule, kept). `ItemStanding`'s `open` word is now
  `stands`.
- `ledgersStore.ts#itemsTitledFrom` (L3 read, delegated by `CoordStore.itemsTitledFrom`): a raiser's items on a programme
  by title prefix, in any state, held or not. It only reads.
- The lane's `itemStandingOf` and the act's `raiseDegraded` both ask the one decider. The lane only plans; the act only
  raises. The memo stays as a same-process short cut.

Kept: F3 (a stay with no item row is still raised on a later pass), and the step raise (a generation that leaves
`degraded` on a hard due, renews, fails and degrades again enters a new stay and raises its own item).

Known edge, unchanged by this wave: `clearShadowWalk` stamps `enteredAt` again when it clears a shadow walk's residue on a
`degraded` row, so that row starts a new stay and raises one more item. The memo key had the same edge.

## 3. Tests, red on main and green after

`server/test/continuity-renewal-acts.test.ts`, describe "the degraded item stands for its stay in any state". Each case
degrades a live coordinator through a wake-failed renewal, then answers its item, then simulates a server restart (the
acts' memo is cleared) and runs passes.

| Case | On main (b1f3a5565c) | On this branch |
|---|---|---|
| (a) item ticked by the operator and confirmed by the coordinator: no raise planned, none raised | red: `pass 0: expected [ Array(1) ] to deeply equal []` | green |
| (b) item dismissed: no raise planned, none raised | red, same | green |
| (b2) item still held from the operator: no raise | red, same | green |
| (c) control, F3: the raise was lost (no item row), a later pass raises it once | green | green |
| (d) control, step raise: a second degradation after a hard retry raises its own new item | green | green |

(c) and (d) are controls: they pin what must not change, so they are green on main by design.

Mutants (`server/test/sim/renewalActSets.ts`, the renewal act's set; its floor stays 1):

| Mutant | Killed by |
|---|---|
| A9 only an open item stands (the open-only reading main had) | the sim case "an item raised in this stay stands in every state…"; the lane cases (a) and (b), measured: 2 failed, 43 passed |
| A10 an earlier stay's open item no longer stands | the sim case |
| A11 an item of any title stands | the sim case |
| A12 an item raised at the stay's entry is an earlier stay's | the sim case |

## 4. How a degraded long-lived generation ends today (measured, not built)

The `degraded` arm leaves on three events only: `due` with class `hard`, `renew-now`, and `started`.

**A hard `due`.** `renewalFeed` feeds a `degraded` generation a `due` only when its class is `hard`. The due is computed for
`active` and `degraded` rows (`generationStart.ts#judgedForDue`) by `renewalDue.ts#renewalDue`. A coordinator's hard rows
(`RENEWAL_ROWS.coordinator`, classes from `TRIGGER_CLASS`):

| Row | Fires when | Reading |
|---|---|---|
| `operator` | the operator's Renew now stands (`renewNow.ts#renewNowStands`: a live press read this pass, or an `operator` due the row already carries) | live only; a shadow press never renews |
| `hard-cap` | context tokens at or above `min(250k, window/2)` (`HARD_CAP_TOKENS`) | statusline sidecar; stale is unmeasured |
| `not-local` | the transcript resolver says the conversation is not on the host that runs it (`renewalReadings.ts#notLocalOf`) | W1 renewal readings |
| `resumed-long` | the generation's start resumed a conversation and context is past half the hard cap (`RESUMED_LONG_FRACTION`) | the start row and the sidecar |

Even when one fires, `renewalFeed.ts#renewalPermit` must let it start: the box must have `hibernate-fresh`, the role must
still read as coordinator, the hold-off must not stand (`HOLD_OFF_MS`, 10 minutes, set on every step into `degraded`; it
holds hard triggers too, review 2149 F1), and a coordinator waits while the Overlord's live generation is neither `active`
nor absent (`renewalOrder.ts#overlordFirst`). A compaction lowers context, so `hard-cap` stops firing after one; a
coordinator that compacts below the cap and is local and not resumed has no hard row left but Renew now.

**`renew-now`.** Nothing on main sends the machine's `renew-now` event: the only matches are the event type and its two
handlers in `generationMachine.ts`. The operator's Renew now reaches the machine another way: as the `operator` row of
`renewalDue`, which is a hard `due` (above).

**`started`.** Any start report the lane does not skip ends the generation and mints the next at `carded`
(`generationStart.ts#startVerdict`). Skipped: `compact`, `fork`, a row the registry does not list or whose uuid it cannot
read or does not name, a start older than the live generation's, an undecided role, a role that is not long-lived. So a
`startup`, a `resume` or a `clear` of the registered conversation counts: a crash restart, a swap landing, a wake from
hibernation, or a typed `/clear`.

**The Overlord design spec and a Renew now door.** §3.3.11 intends one: Table 3.3.11a's text under the table ("The
operator's 'Renew now' and a rebind (§3.1) leave it"), Figure 2's edge from `degraded` ("a hard trigger, or Renew now"),
and Table 11.1e's row "The operator's Renew now". It was built in W1a, the hand-offs piece (plan
`docs/superpowers/plans/2026-11-10-overlord/w1a-renewal-handoffs.md`, #2934): `POST /api/sessions/:id/renew`
(session-gated, `renewDoorVerdict`), and the console's "Renew now" command on a session (`session-renew`). It records a
request; the lane reads it by cursor as the `operator` hard due, never as the `renew-now` event. So today the operator's
way out of a stuck `degraded` coordinator is Renew now, subject to the permit above (it waits out the 10-minute hold-off
and the Overlord-first rule).

For the coordinator to rule: whether the unused `renew-now` event stays (it is the spec's name for what the `operator`
due now carries), and whether a degraded generation should get a way out beyond Renew now.

## 5. Spec and plan text

- Spec amended: Table 3.3.11a's `degraded` row in `2026-11-09-overlord-design.md` now says one item for each stay, an
  answered item stands, and a lost raise is retried.
- For the ledger to fold (not edited here, by the ledger rule): the W1a renewal act's departure `degraded-item-deduplicated`
  still says the lane reads open items and that a dismissed item is raised once more after a restart. That sentence is
  now false.
