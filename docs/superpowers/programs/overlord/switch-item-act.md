# Overlord wave 311, switch items: build notes

What the ledger should learn from the switch items wave (run 4796), built from
[`2026-12-03-switch-item-act.md`](../../plans/2026-12-03-switch-item-act.md). Departures are by slug; the coordinator
mints the numbers. The plan was cut at `main` 2d3b20f98c; where `main` differs, `main` rules, and the difference is recorded
here.

**No dependence on the coding harness.** The switch item is the server's own record (an item action), its own door (the act
arm of `POST /api/items/:id/act`) and its own decision (`server/src/coord/switchItem.ts`); nothing in it reads or drives
Claude Code.

## What this PR ships

- A coordinator raises a switch item with `laneArm: {lane, target}` on a `do` item. The raise refuses an unknown row or
  target (400), a row that already reads the target (`lane-already`), Live on a gated row (`lane-gated`), an unreadable row
  (`state-unreadable`) and a second open switch item for the same row (`switch-item-open`, naming the first). Its answer
  carries the stored `action`.
- The operator's tap is the act arm. It runs behind the account gate with no step-up, then the L1 decider
  `decideSwitchItemAct`, which refuses every actor but the account-gated operator (`actor-not-entrusted`), closes the item
  with a note when the row already reads the target, and otherwise answers the Shadow lanes door's own decision
  (`decideLaneArmPost`) unchanged. A refusal answers through the same sender as that door (`sendLaneArmRefusal`, moved out of
  `routes.ts` in a move-only commit after a characterization pin), and the item stays raised. A write goes through the same
  store write, records the door's feed row with the actor named "via item N", closes the item with its note and mails the
  raiser in the move's own transaction.
- A tick on a switch item is refused `not-open`, its detail naming the tap (call 3091). The act closes it, and so do the
  operator's decline and the raiser's withdraw; a tick never does.
- The operator can say no (review 4828 A, call 3138): the existing decline door, `POST /api/items/:id/decline`, admits a
  switch item by one row of its admission rule. It closes the item with a note, mails the raiser in the move's own
  transaction and so frees the row for another switch item. It reads and writes no row, and like the Keep it works while
  sign-in is dark. No door is added, so the door census is unchanged.
- The console draws the tap from the action ("Set live" or "Set to shadow" with the row's legend), "Not now" beside it, and
  the row's own words beneath, and Live's 409 opens the Shadow lanes card's own confirm. The account gate's three refusals
  (`auth-off`, `unauthenticated`, `insecure-origin`) are said from a sentence table, never as a code (review 4828 C).
- The write and its feed row are one helper, `laneArmAnswer.ts#writeLaneArm`, which all three writers call: the Shadow lanes
  door, the coordinator's Live door (`quizRoutes.ts`) and the switch item's act (review 4828 D). The door's copy guarded the
  feed row on a feed log; a record-only notice records nothing without one, so the guard is gone with no change, and a
  characterization case in `lane-arm-route.test.ts` (green on the old code first) pins that.
- The confirm key's bound is one constant, `LANE_ARM_CONFIRM_MAX` in `shared/lane-arm.ts`, read by both bodies (review 4828
  F1), and the unreadable row's fallback detail is one constant, `laneArm.ts#LANE_ARM_UNREADABLE_DETAIL` (J).

## Departures (slugs; the coordinator mints the numbers)

- `switch-item-tick-refused`: the plan recommended admitting the tick; call 3091 ruled it refused. `actionAdmits` is
  untouched, so the store refuses it too, and the tick route answers first with the tap in its detail.
- `switch-item-vocab-own-file`: the plan named `ledgers-policy.test.ts` for the vocabulary cases; that file is claimed by
  another run, so they live in `server/test/switch-item-vocab.test.ts`.
- `switch-item-open-query-in-ledgers-store`: the query `openLaneArmItems` lives in `ledgersStore.ts` beside
  `openReleaseReviewItems`, and the route reaches it through a store method, `CoordStore.openLaneArmItems()` (with the
  owner's consent; see the fast-run section), never through the database handle.
- `switch-item-api-client`: the plan expected no client change; the act's answer on a switch item is
  `{ok, switched, item}`, so `api.switchItem` is a typed client of its own beside `releaseReviewItem`.
- `switch-item-notice-required` (replaces the build round's `switch-item-notice-optional`): `LedgerOperatorDeps.notice` is
  required, as `LedgerCoordinatorDeps` has it (review 4828 D). Two rigs that never raise a switch item pass a sink with no
  feed log, which records nothing.
- `switch-item-plan-renames`: the code names four things differently from the plan, which stays as ruled: the decider's
  refusal kind is `unentrusted`, not `actor-refused` (a quoted kebab word in `server/src/coord` must be a declared code);
  the arm's feed dependency is `notice`, not `laneArmFeed`; the tap's words are `LANE_ARM_ITEM_TAP` in `shared/ledgers.ts`,
  not `ITEM_ACT_WORDS.setLive`; and the console draws no Tick on a switch item, where the plan says Tick is still drawn
  (the guard that hides Tick on any item with an action predates this branch).
- `switch-item-decline`: ruled in by call 3138 (review 4828 A); the plan had no decline. One row in the decline door's
  admission rule, its own note and mail in `switchItem.ts`, and "Not now" on the card.
- `switch-item-refusal-sentences`: the plan did not name `pwa/src/lib/refusalWords.ts`; the three new ledger refusal words
  each need a console sentence, because `item-view.test.tsx` holds `LEDGER_REFUSAL_TEXT`'s keys to the routes' own codes.
- `switch-item-sign-in-unarmed-unreachable`: the decider passes `signedIn: true`, because the account gate refuses a dark
  server `auth-off` before the decision runs, so the door's `sign-in-unarmed` verdict cannot reach the act.

## What the first fast run found (at bac050bcef)

The first full run of the server shards after the build was red in five shards. Each was this change's, and each is fixed
in the same round:

- `rings/fastify-l4`: `laneArmAnswer.ts` is a delivery file (it answers on a reply), so it gains its allowlist row.
- `close-refused-items`: `parseItemActBody`'s answer carries `confirm` (null off a switch item), an intended change; the
  three cases that pin the answer exactly gain the field.
- `overlord-other-lanes-pin`: the raise answer carries `action` (choice 4); the inline snapshot gains `"action":null`.
- `mail-routes` (every quoted kebab token in `server/src/coord` is declared): the raise refusal names
  `LEDGER_ROUTE_REFUSALS.laneAlready` rather than quoting it; the decider's refusal kind is `unentrusted`, one word; and
  the actor table names the issuer through `ACCOUNT_GATE_ISSUER`, a constant beside `ACTOR_ISSUER_MAP` in
  `shared/overlord-identity.ts` (inside `server/src/coord` only `schema.ts` may quote an issuer word).
- `single-definition/core-vocab` (only `store.ts`, `rundefsTx.ts` and `routes.ts` hold the database handle): the two
  reads `ledgersRoutes.ts` made off `coord.db` become store methods, `openLaneArmItems()` and `quizBaseline()`.
- `delegation-rig-w0`, the kit-w4-gateway-linear print-launch case: a latent defect, not this change's logic. The case took
  the package's version directory as the first non-dot entry in sorted order, which is the `current` file whenever the
  12-hex version starts with d, e or f; this PR's coordinator-skill paragraph moved the version into that range. The case
  now reads the directory from `current`. Measured on a scratch checkout of main: red with the paragraph and the old
  case, green with the paragraph and the new one.

## Review 4828, fix round 1 (call 3138)

- A, C, D, F1 and J are above under what this PR ships.
- F2: `CLAUDE.md` said "only the act closes it", which was wrong (a withdraw closes it too, and now a decline); it now says
  a tick never closes it. The stale departure bullet above is corrected, and the plan's renames are listed.
- B: the seam is one row of the decider's table, `SWITCH_ITEM_ACTORS`, and nothing wider. The door the entrusted actor
  reaches the act through, that actor's mint, and the `signedIn` value the Shadow lanes decision is handed (`true` today,
  because an operator through the account gate is the one actor) are the delegated-rulings amendment's own work. The table
  has no per-row column for whether a row may take Live, and a row that may not needs one. `switchItem.ts`'s header says so.
- E: `isSwitchItemActor` (L1) matches the actor's three columns against its table and does not call
  `attributionIdentity.ts#isAccountGateOperator`, which proves the actor was minted. That function is L3 (it holds the mint's
  registry), and an L1 decider imports nothing outward, so the decider cannot ask it. The proof stays at the edge: the act's
  one caller passes only the actor the account gate minted (`deps.identity.operator(g.actor)`). Both of
  `attributionIdentity.ts`'s spellings of the issuer word now use `ACCOUNT_GATE_ISSUER` (with its owner's consent), so the
  decider's table and the mint read one constant.

## Process slips

- One tree file was edited with `sed` (a legend string in `server/test/switch-item.test.ts`), against the brief's rule that
  file text goes through the edit tools only. The edit was a one-word correction; every later edit used the edit tools.

## Later

- The delegated-rulings amendment (#4060) widens `SWITCH_ITEM_ACTORS`, the one table the decider reads, with a test per
  new row, and brings its own door, mint and `signedIn` value (see B above).
