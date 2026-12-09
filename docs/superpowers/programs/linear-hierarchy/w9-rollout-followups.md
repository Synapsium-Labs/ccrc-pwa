# Run 5575 (`w9-rollout-followups`): the three findings review 5444 accepted on #3952

Linear hierarchy wave 9, the rollout's follow-ups. The plan is
`docs/superpowers/plans/2026-12-09-linear-automation-w9-rollout-followups.md`; its Deviations section defines D-9515 and
D-9516. D-9492 to D-9494 are defined in `docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md` and only
cited here. The spec is `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3.

## What changed, and the test that pins it

| Finding | Change | Pinned by |
|---|---|---|
| D-9492 | The console draws Put back on a settled `linear-report` only while its migration reads `applied`. `linearOf` is the one decider and takes the migration's state; it moved to `pwa/src/ledgers/linearItemPolicy.ts` so the controls and `ItemActs.tsx` do not import each other (D-9515). `ItemView` carries `migration.state` from the read it already makes. No request was added, and the server's `putBackVerdict` is unchanged. A read that failed or has not answered draws no Put back on a settled report; an open report is unchanged. | `pwa/test/linear-item-controls.test.tsx` ("a settled report draws nothing unless its migration reads applied", "linearOf admits a settled report only while its migration is applied…"); `pwa/test/waiting-routes.test.tsx` (settled report with an applied, put-back, failed and pending read; an open report with a failed read) |
| D-9493 | The doc comment above `SERVER_ITEM_CLASS` says no server item is O7, and one is O8: the rollout summary (`rolloutSummaryInput`), whose proof is a fixed citation of the operator's ruling of 2026-11-30. The ask-list plan gets two dated amendment lines; its sentences are left as written. | No behaviour change. `deviation-refs`, `anchors` and `citations` pass. |
| D-9494 | `HAND_EDITED_BOUND = 0.2` and one predicate, `handEdited`, beside `RANK` in `rolloutPolicy.ts`. In `rolloutOrder`, a measured team above the bound ranks after every other ready team in its workspace (too-many and unmeasured included). While a ready peer there still waits for a deferred share read, the walk holds rather than pick it or move to the next workspace (D-9516). At exactly 0.2 a team is ordinary. `TeamOutcome.handEdited` is set by the lane from the shares it already holds, and the summary line says `edited by hand`. | `server/test/rollout-policy.test.ts` (exactly 0.2; after too-many and unmeasured; two above by ratio then key; pilot workspace first; measure first; the hold and the next workspace; the predicate); `server/test/migration-rollout.test.ts` (the summary names only the team above 0.2) |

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
| Final-review fix: `>` changed to `>=` | 4 of 85 red, the exactly-0.2 order case among them; restored |
| After the fix (server three files / pwa three files) | 134 passed / 232 passed |

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## Fixtures changed in existing tests

`share()` in `rollout-policy.test.ts` defaults to 5 of 10 open issues unmarked, which is above the bound. Two existing
order cases used that default for the team they expect picked as an ordinary measured team: "an unmeasured share ranks
last and is still picked" and "a deferred team not yet due is skipped…". Each now gives that team `unmarked: 1`, and
neither assertion changed.

## For the ledger

- Built as ruled (calls 4598 and the brief's rulings). The coordinator's ruling says "after every other ready team in its
  workspace". A team whose share read is deferred and not yet due is a ready team. The lane therefore holds a hand-edited
  team for it (D-9516) rather than pick it early. The hold is bounded by the share retry ladder: the fourth attempt ends
  as a final `unmeasured`, about seven hours after the first under rate refusals. While it lasts, `rolloutStep` answers
  its existing `waiting-share` hold.
- A settled report on a `failed` migration draws no Put back, though `putBackVerdict` admits one there. P13 keeps a failed
  cutover's report open, where Put back stays, so the lane never settles such a report.
- The summary reads `handEdited` from the shares the lane holds when it writes the summary. Share rows are never deleted,
  so a migrated team keeps its word.
