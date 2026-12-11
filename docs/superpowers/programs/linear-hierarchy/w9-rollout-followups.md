# Run 5575 (`w9-rollout-followups`): the three findings review 5444 accepted on #3952

Linear hierarchy wave 9, the rollout's follow-ups. The plan is
`docs/superpowers/plans/2026-12-09-linear-automation-w9-rollout-followups.md`; its Deviations section defines D-9515 to
D-9518. D-9492 to D-9494 are defined in `docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md` and only
cited here. The spec is `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3.

## What changed, and the test that pins it

| Finding | Change | Pinned by |
|---|---|---|
| D-9492 | The console draws Put back on a settled `linear-report` only while its migration reads `applied` or, since review fix round 2, `failed` (D-9518). `linearOf` is the one decider and takes the migration's state; it moved to `pwa/src/ledgers/linearItemPolicy.ts` so the controls and `ItemActs.tsx` do not import each other (D-9515). `ItemView` carries `migration.state` from the read it already makes. No request was added, and the server's `putBackVerdict` is unchanged. A refused read, or one that has not answered, draws no Put back on a settled report; an open report is unchanged. | `pwa/test/linear-item-controls.test.tsx` ("a settled report draws nothing unless its migration reads applied or failed (D-9492, D-9518)", which loops over every state of `MIGRATION_STATES` other than `applied` and `failed` plus the two absent cases; "a settled report with a failed migration shows Put back and not Done, and sends put-back (D-9518)", the D-9518 component case; "linearOf admits a settled report only while its migration is applied or failed…"); `pwa/test/waiting-routes.test.tsx` (a settled report with an applied, a put-back and a pending read; "a settled report whose migration reads failed draws Put back and not Done (D-9518)", a read that succeeds and answers state `failed`; "a settled report whose migration read is refused draws no Put back" and "an open report whose migration read is refused still draws Put back and Done", which are rejected reads (404), not a `failed` migration state) |
| D-9493 | The doc comment above `SERVER_ITEM_CLASS` says no server item is O7, and one is O8: the rollout summary (`rolloutSummaryInput`), whose proof is a fixed citation of the operator's ruling of 2026-11-30. The ask-list plan gets two dated amendment lines; its sentences are left as written. | No behaviour change. `deviation-refs`, `anchors` and `citations` pass. |
| D-9494 | `HAND_EDITED_BOUND = 0.2` and one predicate, `handEdited`, beside `RANK` in `rolloutPolicy.ts`. In `rolloutOrder`, a measured team above the bound ranks after every other ready team in its workspace (too-many and unmeasured included). While a ready peer there still waits for a deferred share read, that workspace yields no pick (D-9516) and is passed over, so later workspaces go on (D-9517). At exactly 0.2 a team is ordinary. `TeamOutcome.handEdited` is set by the lane from the shares it already holds, and the summary line says `edited by hand`. | `server/test/rollout-policy.test.ts` (exactly 0.2; after too-many and unmeasured; two above by ratio then key; pilot workspace first; measure first; the hold and the next workspace; the predicate); `server/test/migration-rollout.test.ts` (the summary names only the team above 0.2) |

## What was measured

Every run went through the fleet test slice with `--maxWorkers=2`.

| Run | Result |
|---|---|
| Task 1 red, tests first (3 pwa files) | 5 failed, 227 passed |
| Task 1 green | 232 passed; pwa `tsc --noEmit` exit 0 |
| Task 1 revert: the `applied` condition removed from `linearOf` | the same 5 tests red, 227 passed; restored, 232 passed |
| Task 1 after the move to `linearItemPolicy.ts` | 232 passed; server `rings/pwa-rings`, `totality`, `pwa-one-owner` 66 passed; revert 5 red, restore 232 |
| Task 2 (`deviation-refs`, `anchors`, `citations`) | 48 passed |
| Task 3 red, tests first (`rollout-policy`, `migration-rollout`) | 5 failed, 114 passed |
| Task 3 green (with `plan-store-rollout`) | 130 passed; server typecheck clean |
| Task 3 revert: `handEdited` forced false | 3 red (the order case, the predicate case, the lane summary case); restored, 130 passed |
| `single-definition` under box load | 11 files timed out on their whole-tree scans; the same 11 passed alone with a longer timeout (821 tests); the other 52 files passed |
| Final-review fix: the hold removed | 2 of 85 red in `rollout-policy` (the hold and the next-workspace cases); restored |
| Final-review fix: `>` changed to `>=` | 3 of 85 red in `rollout-policy` plus 1 of 38 in `migration-rollout` (the summary case), 4 in all; the exactly-0.2 order case is among them; restored (corrected in review fix round 1, F4) |
| After the fix (server three files / pwa three files) | 134 passed / 232 passed |
| Review fix round 1 (D-9517): `continue` turned back into returning the hold | 2 of 87 red in `rollout-policy`: (a) "a workspace whose hand-edited head waits on a deferred peer is passed over, and the next workspace starts" and (b2) "the same hold lets an ordinary team in the next workspace start"; restored |
| Review fix round 1: the hand-edited/wait check deleted | 5 of 87 red: the D-9494 hold case, (a), (b1) "a non-pilot hand-edited team beside a deferred peer is the waiting-share hold, not a start" (F1: its hand-edited team is not the pilot), (b2), and (c); restored |
| Review fix round 1: `waiting.length === 0` dropped from the summary gate | 3 of 87 red: "a deferred team waits and the summary waits with it", (b1), and (c) "no summary is raised while a hand-edited team is held by a deferred peer"; restored |
| Review fix round 1: `>` changed to `>=` | 3 of 87 red in `rollout-policy` plus 1 of 38 in `migration-rollout`; restored |
| After review fix round 1 | server `rollout-policy`, `migration-rollout`, `plan-store-rollout` 136 passed; pwa `linear-item-controls`, `waiting-routes` 116 passed; server, server test tree and pwa compiles exit 0 |
| Review fix round 2 (D-9518): `failed` dropped from `linearOf`'s admission | 2 of 117 red in `linear-item-controls`: "a settled report with a failed migration shows Put back and not Done, and sends put-back (D-9518)" and the `linearOf` admission case; restored |
| After #4697 (review 5687, measured by the reviewer): `failed` dropped from `linearOf`'s admission | the `waiting-routes` case "a settled report whose migration reads failed draws Put back and not Done (D-9518)" goes red too, so that pin is real; restored |
| After review fix round 2 | server `rollout-policy`, `migration-rollout` 125 passed; pwa `linear-item-controls`, `waiting-routes`, `item-view` 233 passed; server test tree and pwa compiles exit 0. Rollout order cases renamed or given explicit counts under the bound (F5), with no assertion changed |

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## Fixtures changed in existing tests

`share()` in `rollout-policy.test.ts` defaults to 5 of 10 open issues unmarked, which is above the bound. Six `rolloutOrder`
cases used that default for teams they read as ordinary measured teams. The first two to change were "an
unmeasured share ranks last and is still picked" and "a deferred team not yet due is skipped…"; review fix round 2 gave
four more the same fixture: "pilot workspace first", "due again: measured before pick", "a workspace whose only ready team
waits for its share does not hold the next" and "ties by key". Each now gives its ordinary measured teams `unmarked: 1`
(in "pilot workspace first" and "ties by key" both teams, and in "due again: measured before pick" no team is picked: it
expects a measure). No assertion changed. Put back to the default, four of the six go red; "due again" and "ties by key"
still pass (review 5687, measured on a scratch copy), so the default was load-bearing for four.

## For the ledger

- Built as ruled (calls 4598 and the brief's rulings). The coordinator's ruling says "after every other ready team in its
  workspace". A team whose share read is deferred and not yet due is a ready team. The lane therefore holds a hand-edited
  team for it (D-9516) rather than pick it early. D-9516 names its departure from the parent plan's P10: within its own
  workspace, a deferred peer's share read gates a hand-edited team.
- Review fix round 1 (coordinator call 4622): the held workspace is passed over, as a deferred-only workspace is, so teams in
  later workspaces are measured and started meanwhile (D-9517). Task 3 Step 1 carries a dated amendment. The one summary at
  the end still waits while the hold stands.
- The share retry ladder bounds the attempts for one deferred peer, not the hold's clock time. `shareRefusalVerdict` makes
  the fourth attempt a final `unmeasured` before it reads the fourth rung, so only the 5, 15 and 60 minute rungs wait. That
  is about 80 minutes by default, and at most about 180 minutes when each refusal carries a Retry-After at its 3600-second
  cap. The 6-hour rung in `SHARE_RETRY_MS` is never read. It predates this range, so no code changes here. The clock time can
  run longer, for two reasons (review fix round 2, F2). Since D-9517 the held team also waits while later workspaces'
  migrations run, because a running migration makes `rolloutStep` return before it re-reads a due share. And a peer that
  becomes ready later starts a fresh ladder and can hold the team again.
- "Ready" narrows spec §3's "every other team in its workspace is done": a peer with no live owner, or whose owner is
  unmeasured, does not hold a hand-edited team (D-9516). D-9516 and D-9517 name the parent plan's Order constraint and the
  spec's "the pilot's workspace first, then each other workspace", which D-9517 bends.
- While nothing in any workspace can be measured or picked, `rolloutStep` rests. It shows `waiting-owner` first when a team
  with no live owner stands, and otherwise `waiting-share`.
- Possible follow-up (not built; review finding F5, status half overruled): the rollout status names no held hand-edited
  team. Showing one would take a new status word outside this range, and since D-9517 the hold affects only its own
  workspace.
- A settled report on a `failed` migration draws Put back too (D-9518, review fix round 2). As first built, only `applied`
  drew it, on the reading that a failed cutover's report never settles. The operator's Done does settle it (P8), and
  `putBackVerdict` admits it. P13 carries a dated amendment.
- Known limit (review 5611 F6, ruled): the console reads only the report's own migration. When a later migration of the
  same team stands, the server refuses Put back as `migration-in-flight`, and that verdict is the authority.
- The summary reads `handEdited` from the shares the lane holds when it writes the summary. Share rows are never deleted,
  so a migrated team keeps its word.
