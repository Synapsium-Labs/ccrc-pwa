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
- A tick on a switch item is refused `not-open`, its detail naming the tap (call 3091).
- The console draws the tap from the action ("Set live" or "Set to shadow" with the row's legend) and the row's own words
  beneath it, and Live's 409 opens the Shadow lanes card's own confirm.

## Departures (slugs; the coordinator mints the numbers)

- `switch-item-tick-refused`: the plan recommended admitting the tick; call 3091 ruled it refused. `actionAdmits` is
  untouched, so the store refuses it too, and the tick route answers first with the tap in its detail.
- `switch-item-vocab-own-file`: the plan named `ledgers-policy.test.ts` for the vocabulary cases; that file is claimed by
  another run, so they live in `server/test/switch-item-vocab.test.ts`.
- `switch-item-open-query-in-ledgers-store`: `openLaneArmItems` lives in `ledgersStore.ts` beside
  `openReleaseReviewItems` and is called on `coord.db`, because `store.ts` is claimed.
- `switch-item-api-client`: the plan expected no client change; the act's answer on a switch item is
  `{ok, switched, item}`, so `api.switchItem` is a typed client of its own beside `releaseReviewItem`.
- `switch-item-notice-optional`: `LedgerOperatorDeps.notice` is optional, so a test rig without a notice sink still
  builds; `server.ts` passes the real one, and a missing sink writes no feed row.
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

## Process slips

- One tree file was edited with `sed` (a legend string in `server/test/switch-item.test.ts`), against the brief's rule that
  file text goes through the edit tools only. The edit was a one-word correction; every later edit used the edit tools.

## Later

- The delegated-rulings amendment (#4060) widens `SWITCH_ITEM_ACTORS`, the one table the decider reads, with a test per
  new row.
