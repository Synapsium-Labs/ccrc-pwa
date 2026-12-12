# Fast merge: a scoped merge queue, the full suite after the merge, and spot runners on AWS

**Spec** · 2026-12-10 · Status: Ruled 2026-12-10 (§14: both tracks built now, auto-revert approved); track B revised 2026-12-11 to spot runners on AWS (§14, ruling 6) · Plan: `docs/superpowers/plans/2026-12-10-fast-merge.md` ·
Related: `docs/superpowers/specs/2026-09-23-ci-test-selection-design.md` (modes, the map, the stable gate),
`docs/superpowers/specs/2026-09-18-release-rollout-design.md`, `docs/superpowers/specs/2026-09-20-centralised-update-management-design.md`

## In short

A pull request takes about 36 minutes from its last enqueue to its merge, and a third of them are thrown out of the queue
at least once, mostly by flakes. The design lands in two parallel tracks (§14, ruling 5). The **hosted track** runs on
GitHub-hosted runners and pays off first: a median of about 18 to 22 minutes, the mean down about 60% and the tail
(first enqueue to merge, p90 156) down about 70%. The **spot track** adds ephemeral self-hosted runners on AWS: one
Graviton spot instance per job, booted from a pre-built image and terminated after it, with nothing kept warm. They
remove the hosted runner wait and most of the setup that remain: a median of about 10 to 14 minutes, about 72 to 77% off
the mean and close to 90% off the tail (§10, §15.10). The parts, from the operator's decisions of 2026-12-10 and
2026-12-11:

- **The merge queue runs a scoped check.** A queue group runs what a pull request's fast run runs (the tests its change
  can reach, plus the tree-wide guard suites), on the group's merged tree: about 4 minutes of tests instead of 21. A change to shared
  infrastructure still runs the full suite, because everything can reach it.
- **The full suite runs after the merge.** A coalesced run on `main` verifies every merge since the last verified head.
  When it fails, a culprit job re-runs the failing tests on each merge of the batch, names the merge that broke them, and
  opens a revert pull request, which lands through the scoped queue.
- **Only verified heads are released.** `release-main` cuts a prerelease for a head whose post-merge run is green, not
  for every merge, so the `dev` channel, auto-install and `stable` never see an unverified build. The server's update
  code does not change.
- **The queue runs on spot runners on AWS** (the spot track, §15), switched on by one variable, `CI_POOL_EVENTS`,
  which starts at `[]` (everything hosted). Each job gets its own throwaway virtual machine in a VPC of its own, with no
  ingress, as a user with no sudo and no route to the instance's credentials. A pre-job hook checks every job against
  the trusted rows before any step runs, so no pull request's code runs there. A budget alarms at 80% of 300 USD a month
  and stops new instances at 100%. The full post-merge suite stays on hosted runners: about 31 vCPU-hours a run would
  cost more than the ceiling allows.
- **Flakes stop ejecting entries.** A failed test file is retried once in the queue and after the merge, a short
  quarantine list keeps known flakes from blocking, and the full server suite is packed into 24 shards.

## 1. The measured problem

Measured 2026-12-10 over the last 60 merged pull requests, and on one full merge-queue run (run 48531095960):

| Fact | Measurement |
|---|---|
| Merge rate | 0.9 merges an hour |
| Last enqueue to merge | median 36 min, p90 45 |
| First enqueue to merge | median 37 min, p90 156 (ejections) |
| Queue removals for failed checks | 31 across 60 merges (0.52 a merge) |
| Queue depth | usually 1 or 2 entries: the queue is bound by latency, not throughput |
| Queue settings | `maximumEntriesToBuild` 5, `maximumEntriesToMerge` 5, `minimumEntriesToMerge` 1, ALLGREEN, SQUASH, `checkResponseTimeout` 3600 s |
| One full queue run | 79 min wall: `select`, `deps` and `fast-plan` done by +11; the 12 server shards ready at +11 but started at +27 to +35 (waiting for a hosted runner, whose concurrency every run in the organisation shares); server shards 22 to 35 min each, unbalanced; browser shards 15 to 19; pwa shards 6 to 8; node floor 10 |
| Frequent flakes today | pwa `instrument-shell.test.tsx` "every route says where you are" (its 5 s timeout); server `ccrc-account-auth-start` (the code relay); and the "known load flakes" list in `CLAUDE.md` |
| Organisation plan | Team: 60 concurrent standard hosted jobs, shared by every run in the organisation |
| Fork pull-request approval | `all_external_contributors` (measured with the repository's Actions permissions API) |

Where the median 36 minutes goes, as a model that fits the numbers above: about 1 minute for the queue to build the group
and start the run, 11 to plan and install, a few minutes of runner wait on a quiet day (16 to 24 on a busy one), about 21
for the slowest server shard, and about 1 for the summaries and the merge. The full server suite is about 531 minutes of
file time (`shards.mjs#PROFILES`, D-9360's measurement): at 12 shards of 2 workers, a shard cannot finish in much under 22
minutes, however fast the runner.

The tail comes from ejections. Each costs the time until the failing shard reports (about 30 minutes, because shards fail
late), the time until the entry is enqueued again, and a fresh cycle. Most were flakes: on one measured day, five of six
ejections were timing flakes in tests the change did not touch.

## 2. The operator's decisions (2026-12-10, binding)

1. **The merge queue runs a scoped check**, about 5 to 10 minutes of it (§10: about 4 minutes of tests; hosted setup
   and runner wait come on top), not the full suite. This reverses the operator's ruling
   of 2026-10-25 ("the queue runs every test"), and the owner's browser exception of 2026-11-02 becomes moot.
2. **The full suite moves after the merge**: batched verification on `main` that covers every merge since the last
   verified head. When it fails, it finds the culprit merge by re-running the failing tests on the batch's merge commits,
   and opens a revert pull request automatically, which lands through the scoped queue. Releases and the update control
   plane must never promote or auto-apply an unverified head, with minimal change.
3. **Runners are self-hosted on the fleet box**, chosen over paid larger runners or a new box. The repository is public,
   so untrusted code must never reach those runners: they serve only `merge_group`, `push` to `main`, `schedule` and
   `workflow_dispatch`, never `pull_request` or `pull_request_target`. On the box, jobs run as a dedicated unprivileged
   user that cannot read the fleet's homes, ideally each in a throwaway container, under CPU and memory caps, so CI never
   starves the live sessions. The operator alone handles the runner's registration secret.
4. **Re-shard the server suite** (for example 24 shards packed by the measured `testtimes`), **retry a failed shard's
   failed files once** in the queue and post-merge runs before failing, and keep a **quarantine list** of known flakes,
   so flakes stop ejecting entries and stop causing reverts.

Decision 3 is built as a parallel track (§14, ruling 5, which supersedes the same day's deferral). The hosted track
lands independently and does not wait for it. **Where the runners live was changed on 2026-12-11** (§14, ruling 6,
D-TBD-spot-runners): ephemeral spot instances on AWS, one per job, instead of the fleet box. Decision 3's trust rule
(which events may reach them, and that the operator alone handles their secret) stands. The design is §15. Three places read decision 3 narrowly, each a
deviation: the full post-merge suite stays hosted (§15.7); the pool's secret is a GitHub App key rather than a
registration token, because a one-job runner needs a fresh registration for every job (§15.3); and the culprit's bisect,
a `workflow_run` job, may use the pool, an event the decision does not list (§15.1).

## 3. The pipeline after this change

```
pull request ── fast run (hosted, unchanged) ──► enqueue
merge queue  ── scoped run (hosted; spot runners once CI_POOL_EVENTS names it) ─► merge to main   ≈ 18–22 min hosted, ≈ 10–14 spot
main         ── post-merge verify (hosted, coalesced, full Linux suite)
                 ├─ green ─► release-main cuts a prerelease for that head ─► dev channel, stable gate as today
                 └─ red   ─► culprit.yml: re-run the failing files per merge (hosted, or spot runners)
                              └─ one culprit ─► revert pull request ─► fast run ─► scoped queue
daily        ── full run with macOS and the map rebuild (unchanged)
```

| Trigger | Mode today | Mode after |
|---|---|---|
| `pull_request` | the fast run, `fast-plan` | unchanged |
| `merge_group` | full (fast for a docs-only group) | **scoped**: the fast run's selection on the group's tree; full when the group touches infrastructure |
| `push` to `main` | no `ci.yml` run | **verify**: the full Linux suite, coalesced, no macOS, no trace |
| `schedule` 3-hourly | map refresh | unchanged |
| `schedule` daily | full with macOS and rebuild | unchanged |
| `workflow_dispatch`, `workflow_call` | as asked | unchanged |

## 4. The scoped queue run

### 4.1 What runs

A queue group asks the questions a pull request asks, of the group's whole change (`merge_group.base_sha` to the group's
head), and runs what a fast pull request would run for that change:

| Leg | Queue today | Queue after |
|---|---|---|
| server | every test, 12 shards (`select`'s full matrix) | `fast-plan`'s plan: tests vitest relates to the change, the map's selection for untraced paths, the guard suites, the session-hook suites when the hook's inputs changed, and the manual's readers (`fast-plan.mjs#fastSelection`) |
| server typecheck | yes | yes |
| agent | every test | `reach.mjs#skipsTests`: skipped when no changed file can reach them |
| pwa | every test, 3 shards | `reach.mjs#scopeOf`: the related tests plus `alwaysRunPwaTests`, or all of them for a non-TypeScript change |
| pwa static checks, `build-pwa` | yes | yes, with the pull request's docs-only skip |
| browser | every test, 5 shards, unless the group cannot reach them (D-7870) | **the related browser tests** (`vitest --changed <base>` under `vitest.browser.config.ts`), 3 shards; skipped when the group cannot reach them. The whole browser suite runs after the merge |
| node floor | yes, required through `test (server)` | when its inputs changed (D-6771's pull-request rule); otherwise skipped by step |
| perf legs | advisory | not in the queue; after the merge, still advisory |

So a group's run is a pull request's fast run, repeated on the merged tree. It is not redundant: `main` moves under an
open pull request (protection is `strict: false`), and the queue run is what catches a semantic conflict between two
changes that were each green on their own base.

### 4.2 Where the decision is made

One decider per question, each extended by a case rather than given a sibling:

- `select.mjs#decideMode`: `merge_group` answers `selected`, and `full` only when the pipeline step or the infrastructure
  trigger says so. The refusal that "a merge-queue run is never a selection" (ruling T2's merge-queue half) is retired with
  its pin.
- `reach.mjs#askFast` answers for `merge_group` exactly as for `pull_request` (`fastRun` of the group's change), without
  the `full-ci` label (a queue run has no labels). `QUEUE_DOCS_ONLY` becomes unnecessary: a docs-only change is fast
  everywhere, so the table and its special case go.
- `reach.mjs#queueScope` returns the pull request's scope (`prScope` less the fast run's browser skip): `changed` for
  browser and pwa where `scopeOf` allows it, `skip` when the change cannot reach a leg, `all` otherwise.
- `ci.yml`'s `node-floor` leg switch reads `select`'s `floor` output in the queue as it does on a pull request.

### 4.3 Infrastructure still runs everything

A group that changes `.github/`, a manifest or lockfile, a vitest or tsconfig, `.gitattributes` or `.npmrc`
(`select-tests.mjs#infraTrigger`, the one list) runs the full suite in the queue, as it does on a pull request. Its scope
is everything, so the full suite is its scoped check. They keep today's shape, on 24 shards (§5). The plan's first measurement counts how many recent merges were
of this kind.

### 4.4 A failure the group inherited from `main`

With the full suite after the merge, `main` can be red for an hour while a revert lands (§7.4). A test that is red on
`main` would then eject every group whose scope includes it, and the guard suites are in every scope. So a queue shard
whose file still fails after its retry runs that file once more at the group's base (`merge_group.base_sha`, in a second
worktree that shares `node_modules`, since the lockfiles are unchanged in a scoped run). If it also fails there, the
failure is the base's, not the group's: the shard passes with a warning annotation that names the file and the base. If
it passes at the base, the group broke it, and the shard fails.

This is legitimately a second judgment beside the shard's own verdict: it measures a different tree (the base), and it
excuses only a failure that tree reproduces. The residual is named in §11: a group can add a second break inside a file
that was already red, and that break is caught after the merge.

### 4.5 Required checks

The four required checks keep their names (`test (server)`, `test (agent)`, `test (pwa)`, `build-pwa`), and every one
still reports in the queue. `test (server)` keeps its merge-queue refusal of a node floor that did not succeed, and
`test (pwa)` keeps its refusal of a browser leg that did not succeed: a step-level skip reports success, as today.

### 4.6 The switch

`ci.yml` carries one line, `CCRC_QUEUE_SCOPE: scoped`, beside `CCRC_SELECTION`. Set to `full`, the queue runs the full
suite again, with no other edit. It is a pipeline change, so the pull request that flips it runs the full suite itself.

## 5. Flakes: one retry, and a quarantine list

**One retry, of failed files only.** In `merge_group`, `push`, `schedule` and `workflow_dispatch` runs (never on a pull
request, where the author should see the flake), each server, pwa and browser shard records which files failed. The file
times reporter gains each file's state, so one reporter writes both. A shard with failures runs those files once more,
with one worker and no file parallelism. If every one passes, the shard is green, with an annotation and a `flakes-<shard>`
artifact that names each file. If any fails again, the shard is red, after the inherited-failure check in the queue (§4.4).
One module, `.github/ci/retry.mjs`, decides whether a run may retry and which files; the workflow only calls it. A
cap applies: when more than 10 files, or more than a quarter of the shard's files, failed, the shard does not retry,
because that is a break, not a flake.

**A quarantine list.** `.github/ci/quarantine.json` holds at most 10 entries. Each names a test file, an optional test-name
pattern, a GitHub issue (`#n`), the day it was added and an expiry of at most 14 days later. A quarantined file runs in
its shard as usual, in a second step that cannot fail the job. Its result goes to the summary and to the flake artifact.
An entry past its expiry is ignored, so the test blocks again, and nothing turns red on a calendar date. The first
entries are the two flakes measured today, each with an issue filed first.

**The ledger.** `flake-ledger.mjs` already pairs a failure with a later pass on the same sha. It gains a second source,
the `flakes-*` artifacts. A file retried green three times in seven days is a candidate for the list, which a person adds.

**Twenty-four shards for the full suite.** A new profile, `linuxFull` in `shards.mjs`, packs the full server suite from
`testtimes` into up to 24 shards (`targetMs` 600 000, 2 workers): about 531 / 2 / 24 ≈ 11 minutes of tests a shard, and
about 14 with setup, against 22 to 35 today. It serves the post-merge run, the daily run, the stable gate and a full
queue run. The packer's lower bound is its longest file, and the plan's re-shard task measures that bound first. The
fast run's `linuxFast` and the trace profiles are unchanged.

## 6. The full suite after the merge

### 6.1 Trigger and coalescing

`ci.yml` gains `push: branches: [main]`, with `paths-ignore: ['docs/**', '*.md']`, the two patterns `release-main.yml`
uses today. `decideMode` maps a `push` to a new mode, `verify`. It runs every test, traces nothing and skips the macOS
call. (Today a bare `push` maps to `refresh`, a mapping no trigger reaches.) Its concurrency group is
`ci-ci-verify-main` with `cancel-in-progress: false`. GitHub keeps one run going and at most one pending in a group,
and a newer pending run replaces an older one. So the next run to start covers every merge since the run in progress
started: coalescing, with no code. A pending run that was replaced shows as cancelled on its commit, and nothing reads
that.

A docs-only merge starts no run. A docs-only merge's tree is checked in the queue, where the docs-only group already runs
the pwa suite in full and the guard suites, and the next code merge's run covers it.

### 6.2 What it runs and what it reports

The full Linux suite: every server test in `linuxFull` shards, the server typecheck, the agent tests, the pwa shards and
static checks, `build-pwa`, the whole browser suite, the node floor and the two perf legs (still advisory). No macOS leg:
the macOS legs stay daily, off the merge path. One summary job, **`post-merge verify`**, is green when every leg but the
perf legs succeeded. It is written like `full-suite`: a script-free first step that can only add red, then `verdict.mjs
verify`. It is not a required check. The run uploads a `verify-report` artifact holding the head sha, the base it
verified from and the files that still failed after their retry.

`full-suite` and its name are unchanged and still need the macOS call, so a post-merge run is never the stable gate's
evidence.

### 6.3 The verified head

"The last verified head" is a fact with one writer, a green `post-merge verify` job in a trusted `push` run of `ci.yml`
on `main`, and one reader, `main-artifact.mjs`. Two subcommands and their pure parts are added:

- `verified --sha <s>`: does this sha carry a green `post-merge verify` from such a run? Answered like
  `green-full-suite`: any failure prints no answer and exits 1.
- `last-verified --head <s>`: the newest sha that is an ancestor of `<s>` and carries one, found by listing those runs
  newest first and asking git `merge-base --is-ancestor`. `verify` reads it as the start of its batch, and `culprit.yml`
  reads the same answer. With no answer (the first run ever, or a failed listing), the batch is the head alone. The culprit
  job then has no green parent to compare against, and it reports instead of reverting (§7.2).

The `post-merge verify` job's name is spelled once, in `main-artifact.mjs`, and `ci-pipeline.test.ts` holds `ci.yml` to it.

## 7. Finding the culprit and reverting it

### 7.1 `culprit.yml`

A new workflow on `workflow_run` (`workflows: [ci]`, `types: [completed]`). It runs the definition on `main`, never a
branch's. Four jobs:

1. **`triage`** (hosted, `contents: read`, `actions: read`) runs only when the triggering run is a `push` on `main` of this
   repository and its `post-merge verify` job failed. A cancelled or skipped verify is no evidence. It downloads
   `verify-report` and lists the batch, the first-parent commits from the last verified head (exclusive) to the failing
   head (inclusive). `main` takes squash merges, so each commit is one pull request. Its output is a matrix of at most 8
   commits. A longer batch is bisected in rounds of 8 (log₈ n rounds).
2. **`bisect`** (hosted, or a spot runner once `CI_POOL_EVENTS` names `workflow_run`; `contents: read`). For each commit in the matrix, it checks the commit out, installs, and
   runs only the failing files, each up to twice. A file counts as failing at a commit only when it fails both times.
3. **`decide`** (hosted, read-only) passes the per-commit answers to `.github/ci/culprit.mjs`, a pure decider with a thin
   CLI (§7.2). It writes the verdict to the job summary and as an artifact.
4. **`revert`** (hosted) runs only on a single-culprit verdict while the switch is on (§7.3).

### 7.2 The decider

| Answers | Verdict | Act |
|---|---|---|
| Every failing file passes at the batch's parent and fails from one commit `c` onward | `culprit c` | revert `c` |
| Different files first fail at different commits, each monotone | one culprit per file group | one revert per culprit, newest first, at most 2 per batch |
| No file fails at any commit, the head included | `flake` | none; the files are listed as quarantine candidates, and the next verify decides |
| A file already fails at the batch's parent, or no verified parent exists | `pre-existing` | none; the summary and an issue say so |
| A file fails, then passes, then fails again within the batch | `ambiguous` | none; reported |
| The culprit is itself a revert (`Revert "…"` subject, or the `auto-revert` label), or changes `.github/` | `culprit c, held` | none; reported, for a person |

The decider reads values the jobs measured and decides nothing else. Every row is a unit-test case.

### 7.3 The revert pull request

Behind the repository variable `AUTO_REVERT` (`on` or `off`; any other value, or none, reads as off), the `revert` job:

1. Approved by the operator on 2026-12-10 (§14). Mints a token for a small GitHub App that holds only `contents: write` and `pull_requests: write` on this repository,
   using `actions/create-github-app-token`, pinned by sha. The App's key is an environment secret in an `auto-revert`
   environment whose deployment branches are `main` alone. A GitHub App is needed because a pull request opened with the
   job's own `GITHUB_TOKEN` starts no `pull_request` run, so its required checks never report and it can never enter the
   queue. This is the first `secrets.` reference in a workflow here, and `oss-metadata.test.ts` names this one file and job
   as its only exception.
2. Checks there is no open pull request labelled `auto-revert` for this commit.
3. Runs `git revert --no-edit <c>` onto `main` on a branch `auto-revert/<sha7>`. If the revert does not apply cleanly, it
   opens an issue instead.
4. Opens the pull request with the label `auto-revert`. Its body names the failing files, the verify run, the culprit's
   pull request and this verdict. It then turns on auto-merge, so the pull request enters the queue once its fast run is
   green.
5. Comments on the culprit's pull request with the same facts.

The job installs nothing and runs no code from the tree. The only git operations are a checkout and a revert. It never
pushes to `main`: the revert lands through the same fast run and scoped queue as any change.

### 7.4 How long `main` stays red

A break is on `main` for the time verify takes (25 to 45 minutes on hosted runners, up to twice that when it waits behind
a running verify), plus culprit about 10 to 15, plus the revert's fast run 8 to 20, plus its queue run about 22: roughly 65
to 100 minutes, longer on a busy hour. In that window no release is cut (§8), merges continue, and an inherited failure does not eject an
innocent group (§4.4).

## 8. Releases and the update control plane

The rule: **a release exists only for a verified head.** The catalogue, the resolver, auto-install and `ccrc rollout` all
act only on releases, so this one rule covers every path and the server code does not change.

- **`release-main.yml`** changes trigger from `push` to `workflow_run` on `ci` `completed`, `branches: [main]`. A first
  `gate` job (read-only) continues only when the triggering run is a `push` of this repository on `main` and
  `main-artifact.mjs verified` answers `found=true` for its head sha. The build job checks out
  `github.event.workflow_run.head_sha`, and refuses one that is not an ancestor of `origin/main`. The four arms of
  `deploy/release-main.sh`, the build and publish boundary and the attestation are unchanged. The coalesced verify gives
  one prerelease per verified batch, not per merge. `release-main.sh compare` still cuts nothing for a head whose build
  equals the newest release's. The `paths-ignore` pair moves to `ci.yml`'s push trigger, and W25-T8's tie to
  `deploy/release-stable.sh`'s case arms reads it there.
- **The cost:** a `dev` prerelease arrives about 25 to 45 minutes after a merge rather than about one.
- **`stable`** is unchanged. `release-stable.yml`'s gate still needs a green `full-suite` (macOS included), from the daily
  run, a manual full run or its own call. Every release it can promote is now verified on Linux first.
- **The update control plane** (`server/src/update/`) is unchanged. A node on the `dev` channel with `auto: 'channel'`
  can only resolve a tag that exists, and an unverified head has none. A culprit merge is never released, so a revert
  needs no rollback anywhere. `deploy/deploy.sh`, the operator's fallback that pushes a working tree, stays the
  operator's.

## 9. Runners: hosted first, spot runners beside them

Two tracks, built at the same time (§14, ruling 5). The hosted track (plan PRs 1 to 9) changes no `runs-on:` and needs no
cloud resources. The spot track (plan P1 to P5) builds the spot runners on AWS, the operator applies them, and it adds
the routing expression to the queue's jobs behind `vars.CI_POOL_EVENTS`, which starts at `[]`. Until the operator sets
it, every job stays on GitHub-hosted runners. So the hosted track pays off first and on its own, and the spot runners
switch on with one variable once they have passed their canary.

**What runner wait the hosted track leaves.** The organisation's Team plan allows 60 concurrent standard jobs, shared by
every run in the organisation: the fleet's pull-request runs, the queue, the daily run and now the post-merge verify. On
the measured run, the 12 server shards were ready at +11 and started at +27 to +35. That wait, 16 to 24 minutes on a busy
hour and about 2 on a quiet one, is not removed by the hosted track. It shrinks in two ways and grows in one:

- A scoped queue run is about 20 short jobs, about 60 to 100 runner-minutes, against about 470 for today's full run.
  Fewer ejections mean fewer reruns.
- The post-merge verify adds a full run of about 36 jobs and 470 runner-minutes. It coalesces, so there is at most one
  run going and one waiting, but its jobs queue against the same 60.
- Each stage of a queue run waits for a runner again: the plan jobs, the shards and the summaries. So a busy hour costs
  more than one wait.

Spot runners remove that wait for the queue and the bisect: no hosted runner is involved, and a pickup is a cold boot
from the image, about 1 to 1.5 minutes on any hour (§15.10). They also take the queue's jobs off the organisation's cap,
which leaves more hosted capacity for the verify and for pull requests. Plan task 9 measures the hosted track's wait (by
stage and by hour) before the spot runners are switched on, so P5 can show what they saved.

## 10. Latency: hosted, and with spot runners

### 10.1 Per phase, a scoped queue run

Today's column is the model in §1. The plan stage keeps today's measured 11 minutes (`select` and `deps` on hosted runners:
full-depth checkout, artifact downloads and cache restores), plus about 2 for `fast-plan`'s real work in a scoped run.
Today's full queue run skips most of it.

| Phase | Today (median model) | Hosted, PRs 1 to 7, quiet hour | Hosted, PRs 1 to 7, busy hour | Hosted, with PR 8, quiet hour | Spot (P3 switched on) | Spot, with PR 8 |
|---|---|---|---|---|---|---|
| Queue builds the group, run starts | 1.0 | 1.0 | 1.0 | 1.0 | 0.5 | 0.5 |
| Runner pickup for the first jobs | (in the plan) | (in the plan) | (in the plan) | (in the plan) | 1.2 (webhook, scale-up, spot launch, boot from the image) | 1.2 |
| Plan: `select`, `deps`, `fast-plan` | 11 | 13 | 13 to 15 (a wait before `fast-plan`) | 10 (one `plan` job in the queue: one pickup, one restore) | 6 (three jobs, two more cold pickups, setup from the image) | 3 (one `plan` job) |
| Runner wait before the test shards | 2 (16 to 24 on a busy hour) | 2 | 16 to 24 | 2 | 1.2 (a cold pickup; busy hours do not apply) | 1.2 |
| Slowest test shard, with setup | 21 | 4.3 (`linuxFast`'s 120 s target, plus about 2 for checkout and cache restore) | 4.3 | 3.8 (`linuxQueue`'s 90 s target) | 3.2 (120 s target, about 1 for setup on the image) | 2.8 (90 s target) |
| Summary jobs | 0.5 | 1.0 | 1 to 3 | 1.0 | 1.5 (a cold pickup each) | 1.5 |
| Merge | 0.5 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 |
| **Total** | **36** | **≈ 22** | **≈ 36 to 48** | **≈ 18** | **≈ 14** | **≈ 10.5** |

The spot columns are §15.10's model. Their pickups are estimates until plan step P2 measures them; the concurrency cap
(§15.6, 20 instances) is above a scoped run's widest stage, so no job waits for a slot.

A group that reaches the browser tests adds about 3 minutes (3 shards of related browser tests, with their own install).
A group that touches infrastructure runs the full suite. With 24 shards that takes about 30 to 45 minutes on a quiet
hour, against 36 to 79 today.

### 10.2 The arithmetic

- **Median, last enqueue to merge:** 36 → about 22, **−39%**. With PR 8, about 18, **−50%**.
- **Mean, first enqueue to merge, estimated.** Today there are E = 31/60 = 0.52 ejections a merge. Each costs about 30
  minutes until the failing shard reports, plus about 30 to enqueue again. That figure is the one that fits the p90: two
  ejections give 2 × 60 + 36 = 156. So the mean is about 36 + 0.52 × 60 ≈ 67 minutes. After: assume 80% of removals were
  flakes, which matches the one measured day, and that the retry and the quarantine remove nine in ten of them. A real
  break that only the full suite catches is now found after the merge. That leaves E′ ≈ 0.12, each costing about one cycle
  plus 30. The mean is then about 22 + 0.12 × 52 ≈ 28 minutes, **−58%**. With PR 8, about 18 + 0.12 × 48 ≈ 24, **−64%**.
- **p90, first enqueue to merge:** 156 → about 40 to 48, the clean runs of a busy hour: **−69 to −74%**. Today's tail is
  ejections. After, it is runner wait.
- **The worst case is a busy hour:** today's 79-minute run becomes about 36 to 48 minutes, −40 to −55%.
- **With spot runners** (§15.10): median 36 → about 14, **−61%**, and with PR 8 about 10.5, **−71%**. Mean 67 →
  about 19, **−72%**, and with PR 8 about 15, **−77%**. p90 156 → about 16 to 20, **−87 to −90%**, the slowest clean
  runs: a browser-reaching group, or a spot launch that retried in another AZ.

**Plainly:** the hosted track alone does not reach "about 90%". It removes most of the test time (21 → about 4 minutes)
and most of the ejections, which is where the tail came from. What remains is overhead the spot runners remove most of:

- the plan stage's 10 to 13 minutes, which is mostly hosted setup (full-depth checkouts, artifact downloads, cache
  restores, cold starts);
- the runner wait, about 2 minutes on a quiet hour and 16 to 24 on a busy one, paid once before the shards and in part
  again before each later stage.

Together they are about 70% of the remaining median and almost all of the busy-hour time. Spot runners remove the busy
hour entirely and most of the setup, but each stage pays a cold pickup, because nothing is kept warm (§14, ruling 6).
With them, "about 90%" holds for the tail, the mean gets about 72 to 77%, and the median about 61 to 71%. Plan task 9
measures the hosted remainders, and P5 measures the spot runners against them. The 60-second shard target is deferred
until then (§14).

## 11. Risks and mitigations

| Risk | How likely, how bad | Mitigation |
|---|---|---|
| A break the scoped run misses lands on `main` | The fast run's selection has carried pull requests since 2026-10-28, and the queue's full run has been its safety net. How many queue failures the scoped run would miss is measured before the switch (plan task 7.1, a replay of the last 60 queue failures). Each miss leaves `main` red for about 65 to 100 minutes | Post-merge verify; the culprit and revert; no release in the window; inherited failures excused in the queue; `CCRC_QUEUE_SCOPE: full` as a one-line way back |
| The inherited-failure check hides a second break in a file already red on `main` | Rare: it needs a new break in the same file during the red window | Verify after the merge still runs that file; a file excused in more than 3 groups in a day is reported |
| The culprit is wrong (non-monotone or flaky) | A wrong revert costs one pull request's merge | One verdict per file group, two runs per file, `ambiguous`, `flake` and `pre-existing` never revert, at most two reverts a batch, a revert is never reverted, and `AUTO_REVERT: off` |
| Releases pause while `main` is red | `dev` does not move for about one to two hours | By design; the next green verify releases the batch |
| Hosted runner wait stays (the organisation's 60 concurrent jobs, shared with every pull request) | On a busy hour a queue run still waits 16 to 24 minutes before its shards, and the post-merge verify adds about 36 jobs a run to the same cap | A scoped run holds about a fifth of today's queue runner-minutes and few ejection reruns; the verify coalesces; the spot track (§15) removes it for the queue and the bisect; plan task 9 measures what remains before the spot runners are switched on |
| The spot runners' own risks: a job reaching the account, spend, spot interruptions, arm64 drift, a stale image | See §15.11 | See §15.11; `CI_POOL_EVENTS: []` is the one-variable way back |
| `paths-ignore` skips a real change in a very large push | GitHub's documented limits, already accepted for `release-main` (D-6512) | Unchanged: the next run covers it |

## 12. How this follows the architecture rules

- **One owner per fact.** The verified head: written by the `post-merge verify` job alone and read through
  `main-artifact.mjs` alone. Whether a run may retry, and which files: `retry.mjs`. Who may run on a spot runner:
  `deploy/ci-runners/ami/job-policy.mjs`, which the pre-job hook calls. The quarantine: one file. A culprit verdict:
  `culprit.mjs`.
- **Decide, then act.** Every new module exports pure deciders with unit tests (`mayRun`, `retryPlan`, `inheritedVerdict`, `culpritVerdict`,
  `lastVerified`, `isVerifyJobGreen`). The CLIs and workflows only read inputs, call them, and act on the answer.
- **Extend, do not duplicate.** The queue's scope is `decideMode`, `askFast` and `queueScope` answering a new case.
  Shard counts are a new `shards.mjs` profile. The flake record is a second source for `flake-ledger.mjs`. The runner
  routing is one expression in one place.
- **Legitimately different, recorded:** the inherited-failure check (§4.4, another tree). The fleet-box design's second
  check, a controller beside the hook, is gone with the fleet box: the runner module's webhook filters by repository and
  label only, and the hook is the one place the rule is checked (§15.4).
- **Public-repository rule.** Every file the plan adds is generic; nothing names a host, an address or a login. The
  spot runners' Terraform root takes every account-specific value (region, repository, alert addresses, the state
  bucket) from the operator's private variable and backend files outside the tree, and
  `ci-runners-isolation.test.ts` pins that no tracked file there names an account.

## 13. Alternatives rejected

- **The full suite in the queue on more or bigger runners.** The floor is 531 file-minutes over the shards, plus planning.
  Even 48 hosted shards leave about 20 minutes, and larger runners cost money, which the operator declined.
- **Merging without a queue, and verifying after.** That loses the check on the merged tree that catches semantic
  conflicts, and today that check is the only one between two independently green changes.
- **Gating auto-install on a "verified" flag in the catalogue instead of gating the release.** It needs a new fact in the
  catalogue, the resolver and the PWA, and it still lets `ccrc rollout --to` name an unverified tag. Gating the release
  changes one workflow.

## 14. Rulings on the open questions (2026-12-10)

Relayed by the coordinator on #4698:

1. **The self-hosted pool was deferred** (the operator), with everything else to ship on hosted runners first.
   **Superseded the same day by ruling 5.**
2. **Auto-revert is approved** (the operator), with the small GitHub App and the first `secrets.` reference in this
   repository's workflows (D-9575). The App, its environment and its variables (plan step O5) are the
   one operator step.
3. Ruled by the orchestrator under the operator's "keep it simple" direction:
   - The full post-merge suite stays on hosted runners (D-9581).
   - Fork groups: ruled moot while the pool was deferred. With the pool back, §15.1's rule stands
     (D-9580): a merge group holding a fork's pull request is never minted a pool runner, so its jobs
     wait. Such a change lands from a branch of this repository.
   - A 25 to 45 minute delay for `dev` prereleases is accepted (D-9576). Fleet updates are operator
     taps, and `stable` already needs a verified head.
   - A 60-second shard target is deferred until measured.
4. **The replay gate stays** (plan task 7.1): at least 95% of genuine failing files caught, before the scoped queue
   lands.
5. **Build both now** (the operator, superseding ruling 1): the about-90% target needs warm runners. The pool is a
   parallel track beside the hosted pull requests: P1 the pool's code, P2 the install, P3 the routing behind
   `CI_POOL_EVENTS` (default `[]`), P4 the pool-only optimisations. The operator's steps for it (O1 to O4 and O6) are
   batched into one operator session, presented once the pool's code has merged. O5, the auto-revert App, stays. The
   hosted track lands on its own and pays off first. The pool's deviations are restored (D-9579,
   D-9580, D-9582).
6. **Spot runners on AWS, not the fleet box** (the operator, 2026-12-11, superseding where ruling 5 put the runners;
   D-TBD-spot-runners). Ephemeral EC2 spot instances, Graviton (arm64), one virtual machine per job, terminated after
   it, and no warm runners: the stack scales to zero. They live in an existing AWS account that runs other workloads,
   so everything they need is isolated (its own VPC, a security group with no ingress, an instance role with only what
   the runner needs, IMDSv2 with a hop limit of 1, a permissions boundary on every role, every resource tagged
   `ci-runners`, nothing that can touch the account's other resources). The spend ceiling is 300 USD a month, with a
   budget alarm at 80% and a hard cap on concurrent instances. The build uses the maintained
   `github-aws-runners/terraform-aws-github-runner` module, pinned, in ephemeral JIT mode, with an image built by
   Packer. The trust rule of §15.1 and the routing switch `CI_POOL_EVENTS` are unchanged.

## 15. Spot runners on AWS (the parallel track)

Revised 2026-12-11 (§14, ruling 6, D-TBD-spot-runners). This section first described a pool on the fleet box (closed
as #4742); it now describes ephemeral spot instances on AWS, one virtual machine per job. Built beside the hosted track,
which depends on nothing here. The routing (§15.8) is inert until the operator sets `CI_POOL_EVENTS`, so the spot
track's pull requests can merge before anything is applied. The code is `deploy/ci-runners/`: a Terraform root over the
maintained `github-aws-runners/terraform-aws-github-runner` module, pinned to one version, a Packer image, and the
pre-job hook. Its README holds the operator's steps.

What it buys over the hosted track, by §15.10's model: no wait for the organisation's 60 hosted jobs (16 to 24 minutes
on a busy hour), and most of each job's setup done in the image. What it costs: a cold pickup per job, about 1 to 1.5
minutes, because nothing is kept warm.

### 15.1 The trust boundary, and what GitHub can and cannot enforce

What the documentation says, measured 2026-12-10 (docs.github.com, *Managing access to self-hosted runners using
groups*, *Secure use reference*, *Running scripts before or after a job*, *Self-hosted runners* REST reference):

- GitHub recommends against self-hosted runners for public repositories: "forks of your public repository can potentially
  run dangerous code on your self-hosted runner machine by creating a pull request that executes the code in a workflow".
- A runner group's **Selected workflows** restriction, which pins a group to named workflow files at named refs, is
  documented only for Enterprise Cloud and Server. This organisation is on Team. The docs also do not say whether it can
  match a merge-queue ref, `refs/heads/gh-readonly-queue/main/…`.
- **Allow public repositories** is off by default. A public repository cannot use a group without it.
- Labels route jobs and grant nothing. A pull request can edit a workflow's `runs-on` and its `if:`. **So nothing on
  GitHub's side keeps a pull request's job off a runner it can name.**
- A just-in-time (JIT) runner "perform[s] at most one job before being automatically removed". Its configuration comes
  from `POST /orgs/{org}/actions/runners/generate-jitconfig`, which needs the organisation permission "Self-hosted
  runners: write" and nothing broader.
- A pre-job script set in `ACTIONS_RUNNER_HOOK_JOB_STARTED` runs after a job is assigned and before it starts. With a
  non-zero exit, "the job will not run and will be marked as failed". It reads the default `GITHUB_*` variables and
  `GITHUB_EVENT_PATH`, which a workflow cannot override.
- The `workflow_job` webhook, which starts a spot runner, does not carry the event that triggered the run, so the
  runner module cannot tell a pull request's job from a merge group's before it starts an instance.

So the guarantee comes from the runner. **No runner is ever idle**: one is registered just in time for one queued job,
the pre-job hook checks that job against the rule below before any step runs, and the instance is thrown away when the
job ends. What may reach a spot runner:

| May run on a spot runner | Ref | Workflow file |
|---|---|---|
| `merge_group` | `refs/heads/gh-readonly-queue/main/*` | `ci.yml` |
| `push` | `refs/heads/main` | `ci.yml` |
| `schedule`, `workflow_dispatch` | `refs/heads/main` | `ci.yml`, `ci-pool-canary.yml` |
| `workflow_run` | `refs/heads/main` (the default branch) | `culprit.yml` (D-9582: decision 3 lists the other four events; the bisect is light, latency-critical and runs `main`'s own definition) |

Never: `pull_request`, `pull_request_target`, any other event, any other ref, a workflow file of another repository or
another ref, another repository, or a merge group whose pull request comes from a fork (D-9580). The hook reads that
pull request once from the public API, with no token (each instance has its own address and makes one call), and an
unreadable answer refuses. Code in a merge group has already been reviewed and enqueued by someone with write access,
and it is minutes from running on the fleet as a release anyway. The isolation (§15.5) is what bounds a mistake there.

A pull request whose workflow names the spot label gets an instance that refuses its job before the first step, and
terminates. That costs a minute or two of spot time, under a cent (§15.11).

### 15.2 GitHub-side settings (operator-run)

- An organisation runner group `ccrc-spot`, with repository access set to this repository only and **Allow public
  repositories** on, accepting GitHub's warning for the reasons in §15.1.
- Fork pull-request approval stays at **Require approval for all external contributors** (measured as set).
- A GitHub App with one organisation permission, **Self-hosted runners: Read and write**, and repository permissions
  **Actions: read**, **Checks: read** and **Metadata: read** (the module's documented set for organisation runners). Its
  webhook is the module's endpoint, signed with a secret, subscribed to **Workflow job** only. It is installed on this
  repository alone, and it has its own REST budget, apart from the fleet's shared login. Organisation runners are chosen
  over repository runners because a repository runner would need the App to hold **Administration: write** on the
  repository.
- Repository variable `CI_POOL_EVENTS`, a JSON list (§15.8), and `AUTO_REVERT` (§7.3).

### 15.3 How a job gets a runner

1. GitHub sends the App's `workflow_job` webhook to an API Gateway HTTP API. The webhook function checks its signature,
   drops every repository but this one, and drops a job unless all its labels are the runners' labels
   (`self-hosted`, `linux`, `arm64`, `ccrc-spot`). A queued job goes on a queue.
2. The scale-up function, if fewer than the cap (20) are running, asks GitHub for a JIT configuration in the runner group,
   stores it as a SecureString parameter tagged with the new instance's id, and starts one spot instance from the image
   with EC2 Fleet (`price-capacity-optimized` over `c7g`, `c8g`, `m7g` and `m8g` `xlarge`, 4 vCPU like the hosted
   standard runner, in every AZ of the VPC).
3. The instance boots the image. The module's start script, running as root, reads its config and its one-job token,
   deletes the token, and runs the runner once as the user `runner`. GitHub assigns it one job, the hook checks it, the
   job runs, and the start script terminates the instance.
4. Every 5 minutes the scale-down function removes a runner that never got a job (another runner took it).

**Why an App key and not a registration token.** A JIT runner needs a new registration for every job, and a
registration token expires in an hour. Persistent runners registered once with a token would do without a stored
secret, but their credentials would sit on a machine a job runs on, and a job could steal them and impersonate the
runner for later jobs, including `main`'s. The App key never reaches an instance: it is an SSM parameter only the
scale-up and scale-down functions can read, and it can only manage self-hosted runners (D-9579).

### 15.4 The pre-job hook

The image sets `ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/ccrc-ci/job-started.sh` in the runner's `.env`. The script runs
`node /opt/ccrc-ci/job-policy.mjs hook`, baked into the image from a commit of `main`, never from the job's checkout,
with the repository name it serves baked beside it. It reads `GITHUB_EVENT_NAME`, `GITHUB_REF`, `GITHUB_WORKFLOW_REF`
and `GITHUB_REPOSITORY`, and for a merge group the pull request's head repository, and exits 1 unless the rule in §15.1
holds. GitHub gives a new runner to any queued job whose labels match, so a pull request's job that names the label can
take a runner started for a trusted job. The hook refuses it before any step runs, the instance terminates, and the
trusted job takes the runner its own webhook started. The rule is written once, in `job-policy.mjs`, and checked once,
here (`ci-runners-job-policy.test.ts`).

### 15.5 Isolation in the account

The runners live in an AWS account that also runs other workloads, so nothing they are made of can reach those. All of
it is pinned by `ci-runners-isolation.test.ts`.

- **Their own VPC.** Three public subnets, an internet gateway, the default security group emptied, no peering, no
  transit attachment, no lookup of an existing network. The read-only plan of 2026-12-11 creates every resource and
  changes or destroys none; the only account-wide object is EC2 Spot's service-linked role, which the account did not
  have.
- **No NAT gateway.** Each runner has a public IPv4 address and a security group with **no ingress** and egress to TCP
  443 and 80 only (DNS and time go to the VPC's resolver and time service, which security groups do not filter). A NAT
  gateway would cost about 35 USD a month per AZ before traffic (0.048 USD an hour plus 0.048 USD a GB) and buy a
  private address that the empty ingress list makes unnecessary. VPC endpoints for SSM and EC2 would cost about 8 USD a
  month each per AZ, to carry the start script's few calls.
- **No credential for a job.** IMDSv2 only, with a hop limit of 1, on the image and the launch template, so no
  container reaches the metadata service. The image drops the job user's own traffic to it (an nftables rule on the
  `runner` user), and that user has no sudo and no docker group, so no step can undo the rule or borrow the instance
  role.
- **A minimal instance role.** It may read its config parameters, read and delete its own one-job token, and terminate
  its own instance. No `DescribeTags`, no CloudWatch, no SSM session.
- **A permissions boundary on every role**, the module's functions and the runner's: a ceiling of EC2, SSM, SQS,
  CloudWatch Logs, `iam:PassRole` and KMS through SSM and SQS, then explicit denies of any parameter outside the stack's
  root, any instance not tagged with its environment, any launch outside its VPC, any role but the runner's, and any
  queue or log group not named for it. The module's stock policies are written for an account of their own
  (`ssm:PutParameter` and `ec2:CreateTags` on `*`); the boundary is what keeps a module upgrade from widening them.
- **Every resource tagged `ci-runners`.**

### 15.6 Capacity and the spend ceiling

- **At most 20 instances at once** (`max_concurrent_instances`, validated at 40 or fewer). A scoped run's widest stage
  is about 12 to 15 jobs, so no job waits for a slot. Nothing is kept warm: the stack costs almost nothing when idle.
- **A budget of 300 USD a month.** It mails at 80% of actual spend and at 100% of forecast spend. At 100% of actual
  spend, a budget action attaches a deny of `RunInstances` and `CreateFleet` to the scale-up function's role, so no new
  instance starts until the operator reverses it. Billing data lags by hours, so the stop lands late by at most a few
  hours of the capped burn (about 1.9 USD an hour).
- **What the budget measures** (D-TBD-spot-budget-filter): spot usage of the runner types, by usage type. The account is
  a member of an organisation and cannot activate a cost-allocation tag itself (measured: "Linked account doesn't have
  access to cost allocation tags"), and filtering by service would count the account's other workloads (two NAT
  gateways today). Spot instance-hours are about nine tenths of the stack's cost; the rest is below.

**Cost** (prices measured 2026-12-11 for eu-west-1: spot from EC2's spot price history, everything else from the AWS
Price List API; spot moves hourly):

| Item | Price | Per month |
|---|---|---|
| NAT gateway | none (a NAT would be 0.048 USD an hour per AZ) | 0 |
| VPC, subnets, internet gateway, security groups, launch template, IAM | free | 0 |
| API Gateway HTTP API (about 3 webhook calls per job of the repository) | 1.11 USD a million requests | under 0.50 |
| Lambda (arm64; the webhook per call, scale-down every 5 minutes, the token housekeeper daily) | 0.0000133 USD a GB-second | under 1 |
| SQS, SSM standard parameters, KMS through the managed key | free tier or fractions of a cent | under 0.20 |
| CloudWatch Logs, 14 days | 0.57 USD a GB ingested | under 1 |
| The image's snapshot (about 8 GB used, two kept) | 0.05 USD a GB-month | about 0.80 |
| The budget with one action (free if it is the account's first or second action-enabled budget) | 0.10 USD a day otherwise | 0 to 3.10 |
| State bucket and lock table | | under 0.10 |
| **Fixed, idle** | | **about 2 to 6** |

| Per instance-hour (4 vCPU) | Price |
|---|---|
| Spot, by type and AZ: `c7g.xlarge` 0.072 to 0.076, `m7g.xlarge` 0.091 to 0.093, `m8g.xlarge` 0.097 to 0.100, `c8g.xlarge` 0.099 to 0.116 (on-demand: 0.155 to 0.200) | about 0.085, blended |
| Public IPv4 address | 0.005 |
| 40 GB gp3 root volume (0.088 USD a GB-month) | 0.005 |
| **Total** | **about 0.095 USD an instance-hour, about 0.024 a vCPU-hour** |

| Run | Instance-hours | Cost |
|---|---|---|
| (a) A scoped queue run: about 20 jobs, 60 to 100 runner-minutes of work (§9) plus about 1.5 minutes of boot and teardown each | about 1.5 to 2.2 | **about 0.14 to 0.21 USD** |
| (b) The full suite: about 470 runner-minutes, 31 vCPU-hours, on 4-vCPU instances, plus about 36 boots | about 8.7 | **about 0.80 to 0.85 USD** |
| A month of the queue at 0.9 merges an hour (about 650 merges, about 730 scoped runs with reruns) | about 1,100 to 1,600 | **about 100 to 155 USD** |
| The same month with the post-merge verify on spot too (about one coalesced full run an hour) | about 4,000 to 6,000 more | about 400 to 600 USD more: past the ceiling |

### 15.7 Capacity: why the full suite after the merge stays on hosted runners

From the baseline run, a full run is about 470 runner-minutes, or about 31 vCPU-hours. On spot that is about 0.80 to
0.85 USD a run. At 0.9 merges an hour, a coalesced verify may start about every hour, which comes to about 400 to 600
USD a month on its own, past the 300 USD ceiling. Hosted runners cost nothing for a public repository, and the verify is
not on the merge path. So the spot runners take the latency-critical, light work: the queue and the culprit's bisect.
The heavy work stays hosted (D-9581, which still holds, now for cost rather than for a box's cores). Moving the queue off
hosted runners also frees the organisation's 60 hosted job slots for the verify and for pull requests. The routing
variable (§15.8) would put `push` on spot runners with one edit, if the ceiling is raised.

### 15.8 Routing, and the way back

Every job that can run in the queue chooses its runner with one expression, written once (a YAML anchor in `ci.yml`, or
a copy per job that `ci-pipeline.test.ts` holds identical, whichever the workflow pins can read; `culprit.yml`'s bisect
has its own copy):

```yaml
runs-on: ${{ github.event_name != 'pull_request' && contains(fromJSON(vars.CI_POOL_EVENTS || '[]'), github.event_name) && needs.select.outputs.weight != 'full' && 'ccrc-spot' || 'ubuntu-24.04' }}
```

Jobs with no `select` need leave out the `weight` term. They are light, so they can run on spot even in a full queue
run. `CI_POOL_EVENTS` starts unset, which reads as `[]`: every job hosted, so the routing can merge before anything is
applied. The operator's session sets it to `["merge_group","workflow_run"]` after the canary. Setting it to `[]` sends
everything back to hosted runners within the next run, which is the way back when AWS has no spot capacity, the budget
has stopped new instances, or anything else is wrong. A job stuck waiting for a spot runner otherwise ejects its entry at
the queue's 60-minute timeout; the scale-up function's log names why it started no instance.

The `pull_request` term is hygiene, not the boundary. A pull request's own copy of `ci.yml` could drop it, and §15.4's
hook is what refuses such a job.

Two steps on a hosted runner assume sudo, which the job user does not have: `apt-bounded.sh` (only on a miss, and the
image carries every package `server-deps` checks for) and the browser job's `playwright install-deps chromium`, which
always runs. The routing pull request (plan P3) skips the latter when `CCRC_RUNNER_IMAGE` is set, because the image
carries Chromium's libraries and Chromium itself (D-TBD-spot-no-sudo).

### 15.9 The secrets, and who touches them

| Secret | Where | Who handles it |
|---|---|---|
| The spot runners' App private key | SSM SecureString `/github-action-runners/ci-runners/app/github_app_key_base64` in the runners' account | the operator generates it and writes it straight into SSM from their own shell (README step 5); the scale-up and scale-down functions read it; it is in no Terraform variable or state, no instance, and no session |
| The App's webhook secret | SSM SecureString beside it, and the App's webhook settings | the operator generates it and places both |
| `auto-revert` App private key | environment secret `AUTO_REVERT_APP_KEY` in the `auto-revert` environment (branches: `main`) | the operator generates and stores it |
| JIT configs | minted per instance into an SSM parameter tagged with its instance id; the start script reads it once and deletes it; void after one job | nobody |

### 15.10 Latency on spot runners

#### Per phase

| Phase | Today (median model) | On spot runners | On spot runners, with PR 8 |
|---|---|---|---|
| Queue builds the group, run starts | 1.0 | 0.5 | 0.5 |
| Runner pickup | 2 (16 to 24 on a busy day) | 1.2 per stage: the webhook and the scale-up function (a few seconds), the spot launch (about 15 s), the boot from the image and the runner's registration (about 45 to 60 s) | 1.2 per stage |
| `select`, `deps` and `fast-plan` | 11 | 6: three jobs, two of them after another cold pickup, each with its setup in the image | 3, as one `plan` job |
| Slowest test shard, with setup | 21 | 4.4 (`linuxFast`'s 120 s target, plus about 1 minute of checkout and cache restore, plus the pickup) | 4.0 (a 90 s target) |
| Summary jobs | 0.5 | 1.5 (a cold pickup each) | 1.5 |
| Merge | 0.5 | 0.3 | 0.3 |
| **Total** | **36** | **≈ 14** | **≈ 10.5** |

A group that reaches the browser tests adds about 2 minutes (3 shards of related browser tests, Chromium in the image).
The pickup figures are estimates until P2 measures them (D-TBD-spot-pickup). Keeping one runner warm would remove about
one pickup a stage; the operator ruled warm runners out (§14, ruling 6).

#### The arithmetic on spot runners

- **Median, last enqueue to merge:** 36 → about 14 is −61%. With PR 8, 36 → about 10.5 is −71%.
- **Mean, first enqueue to merge, estimated.** Today there are E = 31/60 = 0.52 ejections a merge, and the mean is about
  36 + 0.52 × 60 ≈ 67 minutes (§10.2). After, E′ ≈ 0.12, each costing about one cycle plus 30. The mean is then about
  14 + 0.12 × 44 ≈ 19 minutes, **−72%**, and with PR 8 about 10.5 + 0.12 × 40.5 ≈ 15, **−77%**.
- **p90, first enqueue to merge:** 156 → about 16 to 20 (the slowest clean runs: a browser-reaching group, or a spot
  launch that retried in another AZ). That is **−87 to −90%**. If more than 10% of entries are still ejected, p90 lands
  on one ejection, about 45. So the retry and the quarantine carry this number.
- **Throughput:** a group cycle falls from 36 to about 10 to 14 minutes. The queue is not the bottleneck today, so this
  is headroom, not speed.

### 15.11 Risks of the spot runners

| Risk | How likely, how bad | Mitigation |
|---|---|---|
| A job reaches the account | Code that reaches a spot runner was enqueued by a maintainer, and a pull request's job is refused by the hook before any step | Its own VPC, no ingress, IMDSv2 with hop limit 1, the job user blocked from the metadata service with no sudo, a minimal instance role, a boundary on every role, one job per instance |
| A pull request burns money by naming the label (a collaborator only; forks need approval) | Each costs one boot, about 1 to 2 minutes of spot, under a cent | The hook refuses it; the cap of 20 bounds the burn at about 1.9 USD an hour; the budget alarms at 80% and stops at 100%; `CI_POOL_EVENTS: []` |
| A spot interruption kills a job | The job fails and its queue entry is ejected; interruptions are rarer the more types and AZs a request may draw from | Four types in every AZ with `price-capacity-optimized`; jobs of a few minutes; P5 measures the interruption rate; on-demand failover is deliberately off, for cost |
| arm64 differs from the hosted x64 image | A test or a tool goes red only on spot. Known now: `shellcheck-install.sh` downloads an x86_64 build (D-TBD-spot-arm64) | The canary runs the full suite once on spot before the switch (plan P2.7); the shellcheck pin gains an aarch64 build and digest in P3 |
| The job user has no sudo | A step that runs `sudo` fails | The image carries what those steps install; P3 skips the browser job's `install-deps` on the image (D-TBD-spot-no-sudo) |
| The image goes stale | GitHub stops sending jobs to a runner 30 days behind its latest release (the runner's self-update is off) | Rebuild the image at least monthly (README step 6); P4 adds a scheduled reminder |
| The budget stop lands late | Billing data lags by hours | The cap bounds the burn between the line and the stop |
| The module changes under us | An upgrade changes the functions, the IAM and the start script at once | One exact version, the Lambda bundles by pinned digest, the boundary caps any widening, and an upgrade is a reviewed edit with a fresh image |
| No spot capacity | Jobs wait until the queue's timeout | Four types in three AZs; the scale-up function's log; `CI_POOL_EVENTS: []` |

### 15.12 Alternatives rejected for the spot runners

- **The fleet-box pool** (this section as first ruled, closed as #4742): superseded by the operator on 2026-12-11. CI on
  the box competes with the live sessions for its cores and needs rootless Podman, nftables and a controller on a box
  the fleet depends on.
- **Warm runners** (the module's pool): ruled out by the operator; the stack scales to zero.
- **A NAT gateway and private subnets**, or **VPC endpoints**: cost without isolation the empty ingress list does not
  already give (§15.5).
- **x86_64 spot**: the operator chose Graviton, which is cheaper per vCPU-hour for the same work.
- **Repository-level runners**: the App would need Administration write on the repository.
- **A job user with sudo, as on hosted runners**: a step could then lift the metadata block and use the instance role.
- **Persistent runners with a registration token**: the runner's long-lived credentials would sit where jobs run (§15.3).
