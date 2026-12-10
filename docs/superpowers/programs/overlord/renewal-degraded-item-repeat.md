# Renewal: the degraded item comes back after the operator answers it (overlord wave 352)

Task note for the ledger to fold. Ticket: renewal-degraded-item-repeat. No deviation number was allocated.

## 1. What was wrong

A degraded long-lived generation stays `degraded` until a hard due or a start (`generationMachine.ts`, the `degraded`
arm; its unsent `renew-now` event was retired in wave 354). On every live pass the generations lane plans `standingActs('degraded', itemStandingOf(…))`, so an item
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
  the current stay (`raisedAt >= enteredAt`), in any state. An item with the prefix from an earlier stay stands for this
  one while it waits (`open` or `checking`; the old one-open-item-per-generation rule, kept), and once it is closed
  (answered, dismissed or withdrawn) during this stay (`closedAt >= enteredAt`): an answer covers the stay that is still degraded when it is given (fix round 1, F1,
  ruled yes by the coordinator). `ItemStanding`'s `open` word is now `stands`. A held item is not a separate case: it stands
  by its raise time like any other, since the read does not tell the decider about holds.
- `ledgersStore.ts#itemsTitledFrom` (L3 read, delegated by `CoordStore.itemsTitledFrom`): a raiser's items on a programme
  by title prefix, in any state, held or not, with their raise and close times. It only reads. It is not
  `itemRaisedWithTitle` (the replay quiz's exact-title read): a renewal item's title carries its reason after the prefix,
  and whether one stands turns on when it was raised and closed.
- The lane's `itemStandingOf` and the act's `raiseDegraded` both ask the one decider. The lane only plans; the act only
  raises. The memo stays as a same-process short cut.

Kept: F3 (a stay with no item row is still raised on a later pass), and the step raise (a generation whose item was
answered, that then leaves `degraded` on a hard due, renews, fails and degrades again, enters a new stay and raises its own
item).

Exit 6 keeps its two items (ruled in fix round 1, F4): a renewal that ends on `kill-failed` raises the "stopped its unit"
item of a generation that is not proven, from the renew answer's own act (`answerActs`), and the lane then plans the
"degraded" item for the same stay. They ask for different acts (stop the
unit by hand; check the session works), so neither stands in for the other. Main did the same.

Known edges, unchanged by this wave: `enteredAt` is stamped again, so a new stay begins, when `clearShadowWalk` clears a
shadow walk's residue on a `degraded` row, and when a shadow walk's step enters a state on the row (`stepGeneration` stamps
`enteredAt` for a shadow step too). The new stay raises one more item only if the earlier item was answered before the
re-stamp: an item still open then stands, and one answered after it stands too (F1). The memo key had the same edge.
And `closedAt` and `enteredAt` are both unclamped wall clocks, so a clock that steps back past an earlier item's close makes
that item stand, and the new stay raises none (wave 354, B2; no code change).

## 3. Tests, red on main and green after

`server/test/continuity-renewal-acts.test.ts`, describe "the degraded item stands for its stay in any state". Each case
degrades a live coordinator through a wake-failed renewal, then answers its item, then simulates a server restart (the
acts' memo is cleared) and runs passes.

| Case | On main (b1f3a5565c) | On this branch |
|---|---|---|
| (a) item ticked by the operator and confirmed by the coordinator: no raise planned, none raised | red: `pass 0: expected [ Array(1) ] to deeply equal []` | green |
| (b) item dismissed: no raise planned, none raised | red, same | green |
| (b2) item held from the operator (the hold is set by hand in the test, a state production does not reach this way): no raise | red, same | green |
| (c) control, F3: the raise was lost (no item row), a later pass raises it once; items with the same title from another raiser, and from this raiser on another programme, do not stand (fix round 1, F5) | green | green |
| (d) control, step raise: a second degradation after a hard retry raises its own new item | green | green |

(c) and (d) are controls: they pin what must not change, so they are green on main by design.

Fix round 1 (review 5412) added three cases, each measured red first against the round's starting tip (2921a7332b) or
against the mutation it guards:

| Case | Red when | On this branch |
|---|---|---|
| (d2) control, F3 for every stay: a second stay whose raise was lost (every raise throws while it degrades again) is raised on a later pass | the lane's stay argument to `renewalItemStanding` is 0: `expected [] to deeply equal [ { kind: 'raise-item', … } ]` | green |
| (e) F1: the first item is still open when the generation degrades again; it is then confirmed; no raise on the next passes, a restart included | on 2921a7332b: `pass 0: expected [ Array(1) ] to deeply equal []` | green |
| (f) F2: a raise planned while no item stood is acted on, its item confirmed, the process restarted, and the same planned raise acted on again: no second row | the act's own check is removed (`false && renewalItemStanding(…)`): two rows | green |
| (c)'s new rows, F5 | `itemsTitledFrom` drops its `raisedBy` filter, or its `program` filter: (c) red either way | green |

Mutants (`server/test/sim/renewalActSets.ts`; every floor stays 1):

| Mutant | Killed by |
|---|---|
| A9 only an open item stands (main's reading on the states; main also left out a held item, which (b2) alone pins) | the sim case "an item raised in this stay stands in every state…"; the lane cases (a) and (b), measured: 2 failed, 43 passed |
| A10 an earlier stay's open item no longer stands | the sim case |
| A11 an item of any title stands | the sim case |
| A12 an item raised at the stay's entry is an earlier stay's | the sim case's "at the entry, closed before it by the clock" line (fix round 1: once the close-time clause landed, an item raised at the entry is also closed at or after it, so only a wall clock that stepped back between the raise and the close, review 5412 F7, tells the two clauses apart; A12 survived until that line was added) |
| A13 an answer in a later stay does not cover it (fix round 1, F1) | the sim case's "earlier, closed at the entry / in the stay" lines; lane case (e) |
| A14 an answer at the stay's entry is an earlier stay's | the sim case's "earlier, closed at the entry" line |
| R1 the act raises without asking the store (a new set, `renewalActs.ts#raiseDegraded`, floor 1; fix round 1, F2) | the set's case "a raise planned before the stay's item was answered raises no second one, with no memo of the first", run on a real store; lane cases (e) and (f) |

Not in this round, by the coordinator's ruling: an index on `(program, raisedBy)` for `itemsTitledFrom` (F6) goes to the
programme ledger as a follow-up; F7 (the wall clock stepping back between a step and its raise) and F8 (f) need no change.

## 4. How a degraded long-lived generation ends today (measured, not built)

The `degraded` arm leaves on two events only: `due` with class `hard`, and `started`. (A third, `renew-now`, which nothing
sent, was retired in wave 354.)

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
still read as coordinator, the hold-off must not stand (`HOLD_OFF_MS`, 10 minutes of observed time, the identity's accumulated `observed.ms`, not
wall time; set on every step into `degraded`; it
holds hard triggers too, review 2149 F1), and a coordinator waits while the Overlord's live generation is neither `active`
nor absent (`renewalOrder.ts#overlordFirst`). A compaction lowers context, so `hard-cap` stops firing after one; a
coordinator that compacts below the cap and is local and not resumed has no hard row left but Renew now.

**`renew-now` (retired in wave 354).** Nothing on main sent the machine's `renew-now` event: the only matches were the
event type and its two handlers in `generationMachine.ts`, and wave 354 removed all three. The operator's Renew now reaches
the machine another way: as the `operator` row of `renewalDue`, which is a hard `due` (above).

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
request; the lane reads it by cursor as the `operator` hard due, never as a machine event of its own. So today the operator's
way out of a stuck `degraded` coordinator is Renew now, subject to the permit above (it waits out the hold-off's 10 minutes of observed time
and the Overlord-first rule).

For the coordinator to rule: whether the unused `renew-now` event stays (it is the spec's name for what the `operator`
due now carries), and whether a degraded generation should get a way out beyond Renew now. Ruled on the first: the event
is retired (wave 354).

## 5. Spec and plan text

- Spec amended: Table 3.3.11a's `degraded` row in `2026-11-09-overlord-design.md` now says one item for each stay, an
  answered item stands, an earlier stay's item stands for a later one while it waits (open or checking) and once it is
  closed (answered, dismissed or withdrawn) during it, a lost raise is retried, and exit 6 of a generation that is not proven
  raises a second item beside it (fix round 1, F4; wording of wave 354).
- For the ledger to fold (not edited here, by the ledger rule): the W1a renewal act's departure `degraded-item-deduplicated`
  still says the lane reads open items and that a dismissed item is raised once more after a restart. That sentence is
  now false.
