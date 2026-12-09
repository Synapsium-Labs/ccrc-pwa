# Linear automation wave 9: rollout follow-ups (D-9492 to D-9494)

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development to implement this plan task
> by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the three findings review 5444 accepted on #3952 without fixing: Put back is drawn only where it can
act (D-9492), the O8 note in `askClass.ts` and the ask-list plan matches the one server item that is O8 (D-9493), and
the spec's 0.2 "edited by hand" bound is built (D-9494).

**Architecture:** No new mechanism. Task 1 is console-only (L4 component, its existing migration read). Task 2 is a
comment and one plan sentence. Task 3 extends the existing L1 decider `rolloutOrder` and the summary's `teamLine` in
`server/src/linear/rolloutPolicy.ts` by a row and a case, as the spec's §3 already says.

**Spec:** `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3 ("Order", "Hand-edited share").
**Plan this follows:** `docs/superpowers/plans/2026-12-01-linear-automation-w9-auto-rollout.md` (P10, P11, P13).
**Deviation block for this wave:** D-9515 to D-9518, for departures met during the build only.

## Constraints

- Public repository: no tracker ids, team keys, workspace names, hostnames or account names in code, tests, commits or
  PR text. Cite D-numbers and GitHub `#n`.
- DDD / Clean Architecture / SOLID as `CLAUDE.md` says: decide in L1, act in L4; extend the decider, add no second one.
- Mutation-table discipline: each behaviour change ships with a test that goes red when the change is reverted.
  Measure it (revert, run, restore) and say so in the wave-done mail.
- Tests and typechecks run only through `ccrc test -- …`, `--maxWorkers=2`.

## Task 1: Put back only on an applied migration (D-9492)

**Files:** `pwa/src/ledgers/LinearItemControls.tsx`, `pwa/src/ledgers/ItemActs.tsx`, `pwa/src/ledgers/ItemView.tsx`,
`pwa/src/ledgers/WaitingRoutes.tsx` (`useMigrationRead`), and their tests under `pwa/test/`.

Today a settled `linear-report` item (Done by the lane) draws Put back whatever its migration's state. P13 says only
while the migration is `applied`. The server refuses otherwise (`putBackVerdict`), so this is a console fix only.

- [ ] Step 1: Write failing tests. On the item page, a settled report whose loaded migration reads `applied` draws Put
  back. One reading `put-back`, `reversing` or any other non-`applied` state draws none. A settled report whose
  migration read failed or is still loading draws none. An **open** report keeps Put back and Done as today,
  whatever the read.
- [ ] Step 2: Carry the migration's `state` (already on `MigrationView`, `shared/plan.ts`) through the `migration`
  prop of `ItemView` to the controls. Gate only the settled-report arm (`settledReport` in `LinearItemControls`, and
  the `linearOf` admission in `ItemActs.tsx` if the row would otherwise render an empty group). Add no request.
- [ ] Step 3: Run the tests and the pwa typecheck. Revert the gate once and see the tests go red, then restore it.
- [ ] Step 4: Commit.

## Task 2: the O8 note (D-9493)

**Files:** `server/src/coord/askClass.ts` (the doc comment above `SERVER_ITEM_CLASS`),
`docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` (the sentence saying no server item is O7 or O8, in
the Q2 paragraph and wherever else it is stated).

- [ ] Step 1: Rewrite the comment. No server item is O7. One server item is O8: the Linear rollout summary
  (`rolloutSummaryInput`, `server/src/linear/rolloutPolicy.ts`). Its proof is a fixed citation of a recorded operator
  ruling (2026-11-30), which the server can write. Every other server item takes its class from this table or its
  builder.
- [ ] Step 2: Amend the plan sentence the same way, as a dated amendment line that cites D-9493 (plans are snapshots;
  do not rewrite history around it).
- [ ] Step 3: Run `server/test/deviation-refs.test.ts` and `server/test/anchors.test.ts`. Commit.

## Task 3: the 0.2 edited-by-hand bound (D-9494)

**Files:** `server/src/linear/rolloutPolicy.ts` (`rolloutOrder`, `RANK`, `TeamOutcome`, `teamLine`), where the lane
builds `TeamOutcome` (find it from `rolloutSummaryInput`'s callers), and the rollout policy and summary tests.

The spec: a team whose measured unmarked share of open issues is **above 20%** is "edited by hand". It waits until
every other team in its workspace is done, and the summary shows it as edited by hand.

- [ ] Step 1: Write failing tests for `rolloutOrder` in one workspace. A measured team at exactly 0.2 ranks with the
  other measured teams by ratio. A measured team above 0.2 is picked after every other ready team in its workspace:
  after `too-many` and after `unmeasured` teams too. Two teams above 0.2 rank by ratio, then by key. The pilot's
  workspace still goes first, and a team above the bound in the first workspace does not let a team in the next
  workspace go before it. A `measure` (no share or due deferred) still comes first, as now.
- [ ] Step 2: Add `export const HAND_EDITED_BOUND = 0.2;` beside `RANK`, and rank a `measured` team whose `ratio` is
  above it after every other ranked word. Keep `RANK` a `Record` over the share words; the bound is a case in the
  comparator, not a new share word or a new table on the wire.
- [ ] Step 3: Write failing tests for the summary. A team ranked as edited by hand gets `edited by hand` in its team
  line. No other team does. Then carry that fact on `TeamOutcome` from the share the lane already holds. Do not read
  the share again.
- [ ] Step 4: Run the rollout policy, rollout lane and summary tests, `single-definition/*` and the server typecheck.
  Revert the bound once and see the order test go red, then restore it. Commit.

## Task 4: the task note and the PR

- [ ] Write `docs/superpowers/programs/linear-hierarchy/w9-rollout-followups.md`. It has a table of each change and the
  test that pins it, then what was measured, with the revert-and-restore runs and their outcomes.
- [ ] Add any departure to this plan's `## Deviations found` as D-9515 to D-9518. Commit.
- [ ] Open one draft PR. The title names D-9492 to D-9494. The body links no tracker. Push once, with code, tests and
  notes together.

## Deviations found

- **D-9515** — `linear-item-policy-module` (Task 1): the plan named `LinearItemControls.tsx` and `ItemActs.tsx` as the
  files to gate. Gating both with one decider made each import the other, so `linearOf`, `ROW_LINEAR_VERBS` and
  `ControlsPlace` moved to a new L1 module, `pwa/src/ledgers/linearItemPolicy.ts`, which imports shared vocabulary only.
  Both files import it, and nothing re-exports it. `linearOf` takes the migration's state as its third argument and admits a
  settled report only on `applied`.
- **D-9516** — `hand-edited-waits-for-deferred-share` (Task 3, from the final review): Step 1 lists `too-many` and
  `unmeasured` as the teams a hand-edited team ranks after. A ready team whose share read is deferred and not yet due is
  also one of "every other ready team in its workspace". So when the best-ranked team of a workspace is edited by hand and
  a ready peer there waits for its share, `rolloutOrder` picks nothing and does not walk on to the next workspace.
  `rolloutStep` answers its existing `waiting-share` hold. An ordinary team is still picked beside a waiting peer, as
  before. The hold is bounded by the share retry ladder (`SHARE_READ_ATTEMPTS`).
