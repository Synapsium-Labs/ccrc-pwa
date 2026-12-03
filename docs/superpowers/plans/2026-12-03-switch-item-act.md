# Switch items: one tap on Waiting on you sets a Shadow lanes row — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in every session and in every subagent's brief.

**Goal:** A coordinator raises a *switch item* instead of a do item that sends the operator to Settings › Debug ›
Shadow lanes. The item names one Shadow lanes row and its target state. On Waiting on you, one tap ("Set live" or "Set
to shadow") performs the switch through the same decision and the same store write as the Shadow lanes door, and the
item closes as done. Items like the Kit launch and the Linear gateway switches stop being chores the operator ticks and
then does by hand.

**Architecture:** One new item action, `lane-arm`, in the existing `ItemAction` union. It is written by the raise route
from one new optional raise field. The existing `POST /api/items/:id/act` gains a `lane-arm` arm beside `end-programme`
and `release-review`: no new door. The arm asks the account gate. A new L1 decider, `decideSwitchItemAct`, takes the
gate's actor and the item, and then asks the Shadow lanes door's own decider, `decideLaneArmPost`, unchanged. Its
refusals are sent through one shared L4 sender, which the lane-arm door uses too, so the two answer identically by
construction. The console draws the tap from the action, and the row's own words from `LANE_ARM_TEXT`.

**Adds no harness dependence:** the switch is a row in `coord.db`, the decision is the server's, and the tap is the
console's; nothing in this wave asks Claude Code for anything.

**Tech stack:** TypeScript (shared, server, pwa), `node:sqlite` through `CoordStore`, Fastify, React, vitest.

**Brief:** run 4796, overlord wave 311, call 3087. **Main measured at:** `2d3b20f98c1f43aeb5efffeb795c03fe2d4287c8`.
**Deviation numbers:** none allocated. None are needed by this plan; if the build finds one, it is `D-TBD-<slug>` in the
task note and a mail to the coordinator, never an invented number.

## 1. What main has today (measured)

| Fact | Where on main |
|---|---|
| The Shadow lanes rows, their order, their words (`legend`, `shadowNote`, `liveNote`, `gate`) | `shared/lane-arm.ts` (`LANE_ARM_LANES`, `LANE_ARM_TEXT.rows`, `laneArmGate`) |
| The door's verdict, in order: `gated`, `sign-in-unarmed`, `unreadable`, `baseline-missing`, `confirm`, `write` | `server/src/coord/laneArm.ts#decideLaneArmPost` (L1, C5) |
| The door: `POST /api/coord/lane-arm`, session-gated when armed, open dark, no box token, no account gate, no step-up. Live asks a confirm key (409 `confirm-required` with the facts), never a step-up | `server/src/coord/routes.ts` (the `app.post('/api/coord/lane-arm'` block) |
| Its answers: 409 `lane-gated` with the reason, 403 `sign-in-unarmed`, 503 `state-unreadable`, 409 `baseline-missing` with `LANE_ARM_TEXT.baselineMissing`, 409 confirm body, 200 with the whole card view | same block |
| The store write and read: `CoordStore.setLaneArm`, `CoordStore.laneArmSetting`; the baseline read `quizBaselineRead(coord.db)` | `server/src/coord/store.ts`, `server/src/continuity/quizStore.ts#quizBaselineRead` |
| The feed line: `laneArmChangeLine(before, after, actor)`, a `record-only` notice titled `LANE_ARM_FEED_TITLE.changed` | `laneArm.ts`, `routes.ts` |
| `ItemAction` is "written by the server alone; `parseRaise` never reads one" | `shared/ledgers.ts` (`ItemAction`, `parseItemAction`, the column's one reader) |
| An item that carries an action refuses tick, confirm and return (`actionAdmits`) | `shared/ledgers.ts#actionAdmits` |
| The raise route: box token, `parseRaise`, the outside-link check, attribution, `claimsProgramme` | `server/src/coord/ledgersRoutes.ts` (`POST /api/programmes/:slug/items`) |
| The act route: `end-programme` (step-up confirm), `release-review` (one synchronous move), else the abandon arm under `withAbandon` | `ledgersRoutes.ts` (`POST /api/items/:id/act`); `parseItemActBody` in `shared/ledgers.ts` is the act body's one reader |
| The account gate: `auth-off` dark, `insecure-origin`, 401 for anything but a console session (a box token is never one), optional step-up; a pass mints the actor | `server/src/accounts/gate.ts`; `LedgerOperatorDeps.gate` is already wired |
| The caller-identity port: `identity.operator(actor)` turns the gate's actor into a `RecordedActor` (`kind: operator`, `issuer: account-gate`, `strength: operator`) | `server/src/auth/callerIdentity.ts`; `LedgerOperatorDeps.identity` is already wired |
| The console's item controls: one place, `ItemControls`, with one component per action (`EndRunControls`, `ReleaseReviewControls`, …) and sheets mounted once | `pwa/src/ledgers/ItemActs.tsx` |
| The console's Live confirm: `QuickConfirm` with `T.confirmLines(legend, shadowLog, extra)`, opened by the 409 and re-posted with the key | `pwa/src/fleet/ShadowLanesSection.tsx`, `pwa/src/fleet/useLaneArmView.ts#laneArmWriteRefusal` |
| `ccrc-api items raise` passes its JSON body through unchanged | `ccd/ccrc-api` (`[items.raise]`), so the client needs no change |
| The coordinator skill's items paragraph | `ccd/coordinator-skill/references/decision-procedure.md` ("What only the operator decides") |

## 2. The design

### 2.1 The action and the raise field (L0, `shared/ledgers.ts`)

- New `ItemAction` member: `{ verb: 'lane-arm'; lane: LaneArmLane; target: LaneArmChoice }`, with `LANE_ARM_ITEM_VERB`,
  `isLaneArmItemAction` and `laneArmItemAction(lane, target)` beside the other verbs. `parseItemAction` reads it, and a
  lane this build does not know reads as no action (the column's existing rule for a newer build's row).
- The raise body gains one optional field, `laneArm: { lane, target }`. **One reader:** `parseRaise`. Absent or null: an
  ordinary item, exactly as today. Present: the item must be `kind: 'do'`, `lane` must be a known Shadow lanes row
  (`isLaneArmLane`), and `target` one of `live` and `shadow`; anything else is 400 `bad-request` with the field named.
  The server then writes the action (`RaiseItemInput.action`), so "the server alone writes the action" still holds: the
  coordinator names a row and a target, never an action object.
- `actionAdmits` is not changed: a `lane-arm` item refuses tick, confirm and return like every action item (choice 1,
  ruled by call 3091). The tick route's refusal names the tap ("use Set live" or "use Set to shadow"). Dismiss stays as
  every action item has it.
- `parseItemActBody`: on a `lane-arm` item the body is absent, or `{confirm}` with a string of 1 to 200 characters (the
  lane door's own bound), and nothing else.
- Wire: additive. An older server ignores `laneArm` (its `parseRaise` reads named fields only), so the raise answer
  gains `action` (the stored action, or null) and the coordinator skill's paragraph says to check it (open choice 4).
  The console is served by the same server, so a stale console only meets the tick's refusal, which names the tap.

### 2.2 The decider (L1, new `server/src/coord/switchItem.ts`, C5)

Pure, no I/O, no clock. It imports `laneArm.ts` (L1) and L0 only.

```ts
/** The actors that may perform a switch item. One row today; the delegated-rulings amendment (#4060) adds the entrusted
 *  Overlord's row here, and nowhere else. */
export const SWITCH_ITEM_ACTORS: readonly { kind: ActorKind; issuer: ActorIssuer; strength: CallerStrength }[] =
  [{ kind: 'operator', issuer: 'account-gate', strength: 'operator' }];

export type SwitchItemVerdict =
  | { kind: 'actor-refused'; detail: string }
  | { kind: 'already'; note: string }        // the row already reads the target
  | LaneArmPostVerdict;                       // decideLaneArmPost's own answer, unchanged

export function decideSwitchItemAct(i: {
  actor: ActorWire; action: LaneArmItemAction; row: LaneArmRowView; baseline: LaneArmBaseline; confirm: string | undefined;
  gate?: string | null;
}): SwitchItemVerdict
```

Order: the actor first (any actor not in `SWITCH_ITEM_ACTORS` is `actor-refused`); then `already` when the row reads
the target (`laneArmReadsTarget`, below); then `decideLaneArmPost({request: {lane, choice: target, confirm}, row,
signedIn: true, baseline, gate})`. `signedIn` is true because only the account-gated operator reaches it; the amendment's
row will carry its own strength, and `signedIn` becomes "the actor's row says so".

`laneArmReadsTarget(row, target)`: the row's stored choice equals the target (`row.stored === target`). An `unknown`,
`absent` or `unreadable` row never reads a target. This is the one definition; the raise route and the act both ask it.

`switchItemRaiseRefusal(row, target, gate)`: `state-unreadable` for an unreadable row; `lane-already` when the row
reads the target; `lane-gated` for `live` on a row whose gate stands (open choice 3); else null.

`switchItemDoneNote(lane, target)`: the done note, from `LANE_ARM_TEXT.rows[lane].legend`: "Kit launch set live" or
"Kit launch set to shadow", and `… already read live` for the `already` close.

### 2.3 The raise (L4, `ledgersRoutes.ts`, `POST /api/programmes/:slug/items`)

After attribution and ownership (unchanged order, so a non-coordinator is refused as every raise is): when `laneArm` is
given, read the row (`laneArmRowViewOf(lane, coord.laneArmSetting(lane))`), ask `switchItemRaiseRefusal`, and refuse:
503 `state-unreadable`, 409 `lane-already`, 409 `lane-gated`; and 409 `switch-item-open` with the open item's id when
an open switch item already names the same row (open choice 2). Then raise with the action.

### 2.4 The act (L4, `ledgersRoutes.ts`, `POST /api/items/:id/act`)

A third early arm, beside `end-programme` and `release-review`, synchronous like `release-review` (no await, so it reads
and writes in one turn of the event loop and takes no coordination hold):

1. The item is open and not held (`nextItemState(…, 'act', 'operator', …)`), as the release arm reads it.
2. `deps.gate(req, reply, { cap: null })`: no step-up, because the lane door asks none (its Live asks the confirm key,
   which step 4 keeps). Dark answers `auth-off`; a box-token caller or a session without a cookie answers 401
   `unauthenticated`. This is the account gate the brief asks for.
3. `parseItemActBody` for the `{confirm}` body.
4. `decideSwitchItemAct({actor: deps.identity.operator(g.actor), action, row, baseline: quizBaselineRead(coord.db), confirm})`.
5. `actor-refused`: 403 `actor-not-entrusted`, the item stays raised (unreachable through this door today; the decider
   test proves it).
   `already`: the item moves `act` with the done note; no write, no feed line.
   A lane refusal (`gated`, `unreadable`, `baseline-missing`, `confirm`): sent by `sendLaneArmRefusal(reply, verdict)`,
   the same sender the lane-arm door now calls, and the item stays raised.
   `write`: `coord.setLaneArm(lane, target, now)`, then the feed line `laneArmChangeLine(before, after, actor)` where
   the actor is the gate actor's subject with ` via item <id>` appended, then the item moves `act` with the done note.
6. The move and its mail: `moveItemWithMail(id, 'act', 'operator', {note}, …)` mails the raiser the done note in the
   move's own transaction, as the decline does (open choice 5). Answer 200 `{ok, switched: true|false, item}`.

A crash between the write and the move leaves the row set and the item open; the next tap reads `already` and closes it.
`sign-in-unarmed` cannot be reached through this arm: the gate refuses a dark server first, with `auth-off`.

### 2.5 The shared sender (L4, new `server/src/coord/laneArmAnswer.ts`, C5)

`sendLaneArmRefusal(reply, verdict)` holds the five refusal answers the lane-arm door spells inline today (`lane-gated`
with the reason, `baseline-missing` with its words, `sign-in-unarmed`, `state-unreadable` with the detail, the 409
confirm body). `routes.ts`'s lane-arm door calls it instead of its inline lines, in a characterization-first move commit
(the lane door's suite green before and after, imports only). One owner of the refusal answers; no second spelling.

### 2.6 The console (L4, `pwa/src/ledgers/ItemActs.tsx`, new `SwitchItemControls`)

- `switchItemOf(item)`: the open `lane-arm` action, or null. `carriesControls` includes it.
- `SwitchItemControls`: a primary button, "Set live" or "Set to shadow" followed by the row's `legend` (for example
  "Set live: Kit launch"); beneath it one line, the row's own `liveNote` or `shadowNote` from `LANE_ARM_TEXT.rows`, never
  the coordinator's text. Tick stays where it is.
- The tap posts `api.actItem(id)` with no body. A 409 `confirm-required` opens the same `QuickConfirm` the Shadow lanes
  card opens, with the same `T.confirmLines`; its confirm re-posts with `{confirm: key}`. Shadow needs no confirm, so it
  is one tap. A refusal is said with its detail through the existing refusal words (`laneArmWriteRefusal` reads the
  answer, as the card does). On success the list re-reads, as the release act does.
- The words: `ITEM_ACT_WORDS.setLive` and `setShadow`, once, in `ItemActs.tsx`.

### 2.7 The coordinator skill reference

One paragraph in `ccd/coordinator-skill/references/decision-procedure.md`, under "What only the operator decides" (not
the pinned clauses): when the operator's step is to set a Shadow lanes row, raise a `do` item with
`"laneArm": {"lane": "<row>", "target": "live"}` instead of a do item that sends them to Settings; the operator's one tap
performs it; the raise is refused when the row already reads the target or is gated; check the raise answer's `action`.

### 2.8 Rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/ledgers.ts` | L0 | C5 | the action member, its guards, `parseItemAction`, `actionAdmits`, `parseItemActBody`, the raise field type |
| `shared/refusal.ts` | L0 | K | `lane-already`, `switch-item-open` (409), `actor-not-entrusted` (403) |
| `server/src/coord/switchItem.ts` (new) | L1 | C5 | `decideSwitchItemAct`, `SWITCH_ITEM_ACTORS`, `laneArmReadsTarget`, `switchItemRaiseRefusal`, `switchItemDoneNote` |
| `server/src/coord/laneArmAnswer.ts` (new) | L4 | C5 | `sendLaneArmRefusal` |
| `server/src/coord/routes.ts` | L4 | C5 | the lane-arm door calls the sender (move only) |
| `server/src/coord/ledgersRoutes.ts` | L4 | C5 | `parseRaise`'s field, the raise refusals, the act's `lane-arm` arm, a `laneArmFeed` dep |
| `server/src/server.ts` | K | K | wires `laneArmFeed` into `registerLedgerOperatorRoutes` |
| `pwa/src/ledgers/ItemActs.tsx` | L4 | C5 | `SwitchItemControls`, the words |
| `pwa/src/lib/api.ts` | L3 | K | `switchItem(itemId, confirm?)`, a typed client beside `releaseReviewItem` (the act's answer here is `{ok, switched, item}`, not a close answer) |
| `pwa/src/lib/refusalWords.ts` | L1 | K | three sentences in `LEDGER_REFUSAL_TEXT` for the three new refusal words; `item-view.test.tsx` holds that table's keys to the routes' codes |
| `server/src/coord/ledgersStore.ts` | L3 | C5 | `openLaneArmItems(db)`, beside `openReleaseReviewItems`, for the one-open-per-row check (`store.ts` is claimed, so the route calls it on `coord.db`) |
| `ccd/coordinator-skill/references/decision-procedure.md` | doc | — | one paragraph |
| `CLAUDE.md` | doc | — | the act door's sentence names the switch item's arm (account gate, no step-up, refuses dark) |

No new door, so `LEDGER_OPERATOR_DOORS`, `SESSION_ONLY` and the EXEMPT table do not change. `laneArm.ts` itself is not
edited (it is claimed; see section 5).

## 3. Choices, as ruled (go at 6906615d9f, call 3091)

1. **Tick on a switch item: REFUSED (ruled, call 3091; I had recommended admitting it).** Item 842 was ticked three times
   and nothing switched, which is the bug this wave fixes, so a tick must never close a switch item without the switch.
   The refusal's detail names the tap. A test pins it, and a mutation row in which a tick closes the item goes red.
2. **One open switch item per row: refused (recommended)** — a second raise for a row with an open switch item answers
   409 `switch-item-open` naming it. Two programmes asking the same switch would otherwise give the operator two taps
   for one act. Alternative: allow it; the second tap closes as `already`.
3. **Live on a gated row at raise: refused `lane-gated` (recommended)** — the act could never succeed, so the item
   would be a dead tap. Alternative: allow, and let the act answer `lane-gated`.
4. **The raise answer carries `action` (recommended)** — `{ok, id, action}`, so a coordinator on an older server sees
   `null` and knows its item is a plain do item. Alternative: a capability word; heavier for one field.
5. **The close mails the raiser (recommended)** — the done note reaches the coordinator in the move's transaction, as
   a tick's answer does, so it needs no poll. Alternative: no mail, the coordinator reads the item.
6. **Account gate without a step-up (recommended)** — the lane door asks no step-up; its Live asks the confirm key,
   which the arm keeps. Alternative: `stepUp: true`, stricter than the door it mirrors.

Choices 2 to 6 were ruled yes as recommended. If the lane door ever gains a step-up, the shared decision carries it.

## 4. Tasks

### Task 1: The lane door's answers, pinned, then the sender moved out (characterization first)

**Files:** test `server/test/lane-arm-route.test.ts` (read; extend only if an answer is not pinned), new
`server/src/coord/laneArmAnswer.ts`, `server/src/coord/routes.ts`.

- [ ] Run the lane-arm route suite on main: each refusal's status, `error` and `detail` pinned. Add any missing pin.
- [ ] Move the five refusal lines into `sendLaneArmRefusal`; the door calls it. Suite green before and after.
- [ ] Commit: the move alone.

### Task 2: The vocabulary (L0)

**Files:** `shared/ledgers.ts`, `shared/refusal.ts`; tests in `server/test/ledgers-policy.test.ts`.

- [ ] Red: `parseItemAction` reads a `lane-arm` action and refuses an unknown lane; `actionAdmits` refuses tick, confirm
  and return on it (call 3091); `parseItemActBody` takes `{confirm}` on it and refuses other keys. These cases live in a
  new `server/test/switch-item-vocab.test.ts`, because `ledgers-policy.test.ts` is claimed by another run.
- [ ] Green: the member, its guards, the three readers, the refusal codes with their statuses.

### Task 3: The decider (L1)

**Files:** new `server/src/coord/switchItem.ts`, new `server/test/switch-item.test.ts`.

- [ ] Red: an operator from the account gate passes; a `session` actor, a `server` actor and an `operator` with issuer
  `session-cookie` are each `actor-refused`. `already` for each target. Each `decideLaneArmPost` verdict comes back
  unchanged (`gated`, `unreadable`, `baseline-missing`, `confirm`, `write`). `switchItemRaiseRefusal`'s three answers.
- [ ] Green.

### Task 4: The raise

**Files:** `ledgersRoutes.ts`; test `server/test/ledgers-coordinator-routes.test.ts`.

- [ ] Red: `laneArm` on a decide item, an unknown lane and a bad target are 400; a row reading the target is 409
  `lane-already`; an unreadable row is 503; a gated row with `live` is 409 `lane-gated`; a second open switch item is
  409 `switch-item-open`; a non-coordinator is refused as every raise is; success stores the action and answers it.
- [ ] Green.

### Task 5: The act

**Files:** `ledgersRoutes.ts`, `server/src/server.ts` (the feed dep); test `server/test/item-act.test.ts`.

- [ ] Red, each against the lane-arm door's own answer in the same fixture (one helper posts both and compares status
  and body): `lane-gated`, `state-unreadable`, `baseline-missing`, `confirm-required` (same key). Success writes the
  row, records the feed line naming the item, closes the item done with the note, and mails the raiser. A row already
  at the target closes done with the `already` note and writes nothing. Dark: `auth-off`, item stays raised. A
  box-token caller with no session: 401, item stays raised. A held or closed item: refused as the release arm refuses.
- [ ] Green.

### Task 6: The console

**Files:** `pwa/src/ledgers/ItemActs.tsx`; tests in `pwa/test/waiting-screen.test.tsx`
or a new `pwa/test/switch-item-controls.test.tsx`.

- [ ] Red: the button's words for each target, the row's note from `LANE_ARM_TEXT` (and not the item's `why`), Tick
  still drawn, a 409 opens the confirm with the card's lines, the confirm re-posts with the key, a refusal is said, a
  saved copy draws it disabled.
- [ ] Green.

### Task 7: Words and notes

**Files:** `ccd/coordinator-skill/references/decision-procedure.md`, `CLAUDE.md`, new task note
`docs/superpowers/programs/overlord/switch-item-act.md`.

- [ ] The coordinator paragraph (2.7). Run the suites that read the reference (`item-text-guidance`,
  `coordinator-skill-autonomy`, `install-coordinator-skill`).
- [ ] The act door's sentence in `CLAUDE.md`. Run the box-token census.
- [ ] The task note: what the ledger should learn, the mutation rows, the Overlord seam.

### Task 8: Mutation rows and the publish

- [ ] With `mutation-run.py`: M1 the account gate call dropped from the arm, red (dark and box-token cases); M2 the
  actor check dropped from the decider, red (the non-operator actors); M3 the arm's lane refusal sent as a 200, red (the
  parity cases); M4 a tick that closes a switch item (the tick route's switch-item refusal dropped and `actionAdmits`
  admitting tick on it), red (call 3091).
- [ ] Suites, each file alone, at most two workers, through `ccrc test`: `item-act`, `ledgers-operator-routes`,
  `ledgers-coordinator-routes`, `ledgers-policy`, `lane-arm-route`, `lane-arm-parity`, `box-token-census`,
  `switch-item`, the pwa Waiting suites and the new pwa file, and `tsc` for server and pwa. Browser files run only in
  the merge queue; the wave-done names them.

## 5. Contested paths (measured from the claims list, 2026-12-03)

| Path | Held by (claim) | What this wave needs | Plan |
|---|---|---|---|
| `shared/ledgers.ts` | a Linear hierarchy worker (8864) | the action member, its readers | peer packet first, edit on its yes |
| `pwa/src/ledgers/ItemActs.tsx` | the same worker (8902) | `SwitchItemControls` | peer packet first, edit on its yes |
| `shared/refusal.ts`, `server/src/server.ts` | the auto-start build worker (8910) | three codes; one dep line | peer packet first, edit on its yes |
| `server/test/box-token-census.test.ts` | the auto-start build worker (8910) | probably nothing (no new door); read only | no edit unless the census asks |
| `server/src/coord/laneArm.ts` | the auto-start build worker (8892) | nothing: the decider lives in a new file | no edit |
| `CLAUDE.md` | the Kit OAuth fleet worker (8907) and a session of another project (8911) | one sentence | peer packet first, or leave the sentence to the task note if refused |

Every other path is unclaimed today and is claimed before its first edit.

## 6. Done when

- A coordinator raises a switch item; the operator taps once (twice for Live: the tap and the confirm); the row reads the
  target, the feed names the item, the item is done with its note and the coordinator has its mail.
- Every refusal of the act answers what the lane-arm door answers, pinned in one suite.
- `decideSwitchItemAct` refuses every actor but the account-gated operator, and the amendment can widen it by one row of
  `SWITCH_ITEM_ACTORS`.
- The three mutation rows are red.

## Deviations found

None yet.
