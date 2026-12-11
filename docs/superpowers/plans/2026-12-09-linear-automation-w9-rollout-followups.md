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
Amended 2026-12-09 (D-9518, review fix round 2): a settled report also keeps Put back while its migration is `failed`,
as `putBackVerdict` and P8 allow. Read "`applied`" in the steps below as "`applied` or `failed`".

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
  Amended 2026-12-09 (D-9517, review fix round 1): this holds while nothing in the first workspace waits. When its
  best-ranked team is edited by hand and a ready peer there waits for a deferred share read, the first workspace is passed
  over, as a deferred-only workspace is, and teams in the next workspace are measured and started meanwhile.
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
  settled report only on `applied`, or `failed` since D-9518.
- **D-9516** — `hand-edited-waits-for-deferred-share` (Task 3, from the final review): Step 1 lists `too-many` and
  `unmeasured` as the teams a hand-edited team ranks after. A ready team whose share read is deferred and not yet due is
  also one of "every other ready team in its workspace". So when the best-ranked team of a workspace is edited by hand and
  a ready peer there waits for its share, that workspace yields no pick. An ordinary team is still picked beside a waiting
  peer, as before.
  **This departs from the parent plan's P10** (`2026-12-01-linear-automation-w9-auto-rollout.md`, "a share only ranks; it
  never gates") **and from its Order constraint** ("ranking is never an eligibility gate"; a share above `0.2` "orders the
  team and never excludes it"). Within its own workspace, a deferred peer's share read now gates a hand-edited team, because
  the spec (§3, "Hand-edited share") requires that team to wait until every other team in its workspace is done. With D-9517
  it gates no other workspace.
  "Ready" narrows the spec's "every other team in its workspace is done". Only ready peers hold a hand-edited team, because
  `rolloutOrder` sees only ready teams. A peer with no live owner, or whose owner is unmeasured, does not hold it, so a
  hand-edited team can start before such a peer. Six `rolloutOrder` cases in `server/test/rollout-policy.test.ts` used the `share()` default of 5 of 10 unmarked
  for teams they read as ordinary measured teams; that default is now edited by hand. Each now gives its ordinary measured
  teams `unmarked: 1` (0.1), with its assertions unchanged: in "pilot workspace first" and "ties by key" both teams, and in
  "due again: measured before pick" no team is picked (it expects a measure). Two P10 cases changed first: "an unmeasured
  share ranks last and is still picked" and "a deferred team not yet due is skipped and another ready team is measured and
  picked"; review fix round 2 gave four more the same fixture: "pilot workspace first", "due again: measured before pick", "a
  workspace whose only ready team waits for its share does not hold the next" and "ties by key". Put back to the default,
  four of the six go red; "due again" and "ties by key" still pass (review 5687, measured on a scratch copy), so the default
  was load-bearing for four.
  When nothing in any workspace can be measured or picked, `rolloutStep` rests. It shows `waiting-owner` first when a team
  with no live owner stands, and otherwise `waiting-share`. The status names no held team; that would take a new status word,
  and it is recorded in the task note as a possible follow-up.
  The share retry ladder bounds the attempts for one deferred peer, not the hold's clock time. The fourth attempt is a final
  `unmeasured`, so only the 5, 15 and 60 minute rungs wait: about 80 minutes by default, and at most about 180 minutes with
  a Retry-After at its cap. Since D-9517, though, the held team also waits while later workspaces' migrations run, because a
  running migration makes `rolloutStep` return before it re-reads a due share. And a peer that becomes ready later starts a
  fresh ladder and can hold the team again.
- **D-9517** — `hand-edited-hold-passes-the-workspace-over` (review fix round 1, coordinator call 4622): D-9516 as first
  built held the whole walk, so a hand-edited team waiting on a deferred peer also stopped every later workspace. Now
  `rolloutOrder` passes such a workspace over, as it already passes over a workspace whose only ready teams are deferred and
  not yet due. The hand-edited team still does not start before every other team in its own workspace is done (spec §3, the
  2026-11-29 ruling). Teams in later workspaces are measured and started meanwhile (P10, the 2026-11-30 ruling). The single
  summary at the end still waits while the hold stands, because step 7 summarises only when no share read is waiting. Task 3
  Step 1's sentence on the next workspace carries a dated amendment naming this entry.
  This bends the spec's §3 order, "the pilot's workspace first, then each other workspace": a later workspace can now go
  before a held team in the pilot's workspace. It keeps the parent plan's Order constraint: no team is excluded, it only
  waits, and only for its own workspace's deferred peers.
- **D-9518** — `put-back-on-a-failed-cutover` (review fix round 2, coordinator call 4640): Task 1 and P13 drew Put back on
  a settled report only while its migration is `applied`. That assumed a failed cutover's report never settles. But the
  operator's Done settles it (P8), the server's `putBackVerdict` admits `applied` and `failed`, and the summary then names the
  item as "Put back from item N". So `linearOf` admits a settled report on `applied` or `failed`. Every other state, an
  unread or refused read (a read the server rejected), and a read still loading draw none. P13 carries a dated amendment
  naming this entry. The console reads only the report's own migration. If a later migration of the same team stands, the
  server refuses Put back as `migration-in-flight`, and that verdict stays the authority (review 5611 F6, ruled a known
  limit).
  Corrected 2026-12-11, after review (#4697): this entry said "an unread or failed read" where a refused read is meant, and
  the D-9516 entry said all six `rolloutOrder` cases used `unmarked: 1` for the team they expect picked, and implied the
  default mattered for all six. Both sentences now say what review 5687 measured.
