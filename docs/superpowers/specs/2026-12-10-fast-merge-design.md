# Fast merge: a scoped merge queue, the full suite after the merge, and a CI pool on the fleet box

**Spec** · 2026-12-10 · Status: Ruled 2026-12-10 (§14: both tracks built now, auto-revert approved) · Plan: `docs/superpowers/plans/2026-12-10-fast-merge.md` ·
Related: `docs/superpowers/specs/2026-09-23-ci-test-selection-design.md` (modes, the map, the stable gate),
`docs/superpowers/specs/2026-09-18-release-rollout-design.md`, `docs/superpowers/specs/2026-09-20-centralised-update-management-design.md`

## In short

A pull request takes about 36 minutes from its last enqueue to its merge, and a third of them are thrown out of the queue
at least once, mostly by flakes. The design lands in two parallel tracks (§14, ruling 5). The **hosted track** runs on
GitHub-hosted runners and pays off first: a median of about 18 to 22 minutes, the mean down about 60% and the tail
(first enqueue to merge, p90 156) down about 70%. The **pool track** adds warm self-hosted runners on the fleet box,
which remove the hosted setup and the runner wait that remain: a median of about 6 to 9 minutes, and about 85 to 90% off
the mean and the tail (§10). The parts, from the operator's decisions of 2026-12-10:

- **The merge queue runs a scoped check.** A queue group runs what a pull request's fast run runs (the tests its change
  can reach, plus the tree-wide guard suites), on the group's merged tree: about 4 minutes of tests instead of 21. A change to shared
  infrastructure still runs the full suite, because everything can reach it.
- **The full suite runs after the merge.** A coalesced run on `main` verifies every merge since the last verified head.
  When it fails, a culprit job re-runs the failing tests on each merge of the batch, names the merge that broke them, and
  opens a revert pull request, which lands through the scoped queue.
- **Only verified heads are released.** `release-main` cuts a prerelease for a head whose post-merge run is green, not
  for every merge, so the `dev` channel, auto-install and `stable` never see an unverified build. The server's update
  code does not change.
- **The queue runs on a CI pool on the fleet box** (the pool track, §15), switched on by one variable,
  `CI_POOL_EVENTS`, which starts at `[]` (everything hosted). Each job runs in a throwaway rootless container, as an
  unprivileged user that cannot read the fleet's homes, in a CPU and memory slice weighted below the live sessions. A
  runner exists only for a job a controller has checked, and a pre-job hook checks it again, so no pull request's code
  can reach the pool. The full post-merge suite stays on hosted runners, because it costs about 31 vCPU-hours a run.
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
lands independently and does not wait for it. The pool's design is §15. Three places read decision 3 narrowly, each a
deviation: the full post-merge suite stays hosted (§15.7); the pool's secret is a GitHub App key rather than a
registration token, because a one-job runner needs a fresh registration for every job (§15.3); and the culprit's bisect,
a `workflow_run` job, may use the pool, an event the decision does not list (§15.1).

## 3. The pipeline after this change

```
pull request ── fast run (hosted, unchanged) ──► enqueue
merge queue  ── scoped run (hosted; the pool once CI_POOL_EVENTS names it) ─► merge to main   ≈ 18–22 min hosted, ≈ 6–9 pool
main         ── post-merge verify (hosted, coalesced, full Linux suite)
                 ├─ green ─► release-main cuts a prerelease for that head ─► dev channel, stable gate as today
                 └─ red   ─► culprit.yml: re-run the failing files per merge (hosted, or the pool)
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
2. **`bisect`** (hosted, or the pool once `CI_POOL_EVENTS` names `workflow_run`; `contents: read`). For each commit in the matrix, it checks the commit out, installs, and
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

## 9. Runners: hosted first, the pool beside it

Two tracks, built at the same time (§14, ruling 5). The hosted track (plan PRs 1 to 9) changes no `runs-on:` and needs no
box install. The pool track (plan P1 to P5) builds the pool, installs it, and adds the routing expression to the queue's
jobs behind `vars.CI_POOL_EVENTS`, which starts at `[]`. Until the operator sets it, every job stays on GitHub-hosted
runners. So the hosted track pays off first and on its own, and the pool switches on with one variable once it has
passed its canary.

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

The pool removes that wait for the queue and the bisect: no hosted runner is involved, and a pickup takes about half a
minute. It also takes the queue's jobs off the organisation's cap, which leaves more hosted capacity for the verify and
for pull requests. Plan task 9 measures the hosted track's wait (by stage and by hour) before the pool is switched on,
so P5 can show what the pool saved.

## 10. Latency: hosted, and with the pool

### 10.1 Per phase, a scoped queue run

Today's column is the model in §1. The plan stage keeps today's measured 11 minutes (`select` and `deps` on hosted runners:
full-depth checkout, artifact downloads and cache restores), plus about 2 for `fast-plan`'s real work in a scoped run.
Today's full queue run skips most of it.

| Phase | Today (median model) | Hosted, PRs 1 to 7, quiet hour | Hosted, PRs 1 to 7, busy hour | Hosted, with PR 8, quiet hour | Pool (P3 switched on) | Pool, with P4 |
|---|---|---|---|---|---|---|
| Queue builds the group, run starts | 1.0 | 1.0 | 1.0 | 1.0 | 0.5 | 0.5 |
| Runner pickup for the first jobs | (in the plan) | (in the plan) | (in the plan) | (in the plan) | 0.5 (controller poll, container start) | 0.5 |
| Plan: `select`, `deps`, `fast-plan` | 11 | 13 | 13 to 15 (a wait before `fast-plan`) | 10 (one `plan` job in the queue: one pickup, one restore) | 3.5 | 1.5 (one `plan` job, the host-local trees) |
| Runner wait before the test shards | 2 (16 to 24 on a busy hour) | 2 | 16 to 24 | 2 | 0.5 (a pickup; busy hours do not apply) | 0.5 |
| Slowest test shard, with setup | 21 | 4.3 (`linuxFast`'s 120 s target, plus about 2 for checkout and cache restore) | 4.3 | 3.8 (`linuxQueue`'s 90 s target) | 3.2 (120 s target, about 1 for setup on the box) | 2.0 (90 s target, read-only local trees, a reference clone) |
| Summary jobs | 0.5 | 1.0 | 1 to 3 | 1.0 | 0.8 | 0.6 |
| Merge | 0.5 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 |
| **Total** | **36** | **≈ 22** | **≈ 36 to 48** | **≈ 18** | **≈ 9.3** | **≈ 5.9** |

The pool columns are §15.10's model, and they assume K = 12 slots (§15.6). With fewer slots, some jobs wait for a slot
and the pool median rises by about 1 to 2 minutes. A pool busy hour is a box busy hour: the pressure gate (§15.6) can
delay a mint by up to 5 minutes, which shows in the p90, not the median.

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
- **With the pool** (§15.10): median 36 → about 9.3, **−74%**, and with P4 about 5.9, **−84%**. Mean 67 → about 14,
  **−79%**, and with P4 about 10, **−85%**. p90 156 → about 10 to 15, **−90 to −94%**, the slowest clean runs: a
  browser-reaching group, or a mint the pressure gate delayed.

**Plainly:** the hosted track alone does not reach "about 90%". It removes most of the test time (21 → about 4 minutes)
and most of the ejections, which is where the tail came from. What remains is overhead the pool was designed to remove:

- the plan stage's 10 to 13 minutes, which is mostly hosted setup (full-depth checkouts, artifact downloads, cache
  restores, cold starts);
- the runner wait, about 2 minutes on a quiet hour and 16 to 24 on a busy one, paid once before the shards and in part
  again before each later stage.

Together they are about 70% of the remaining median and almost all of the busy-hour time, and they are what the pool
track removes. With the pool, "about 90%" holds for the tail and close to it for the mean, and the median gets about 75 to
84%. Plan task 9 measures the hosted remainders, and P5 measures the pool against them. The 60-second shard target is
deferred until then (§14).

## 11. Risks and mitigations

| Risk | How likely, how bad | Mitigation |
|---|---|---|
| A break the scoped run misses lands on `main` | The fast run's selection has carried pull requests since 2026-10-28, and the queue's full run has been its safety net. How many queue failures the scoped run would miss is measured before the switch (plan task 7.1, a replay of the last 60 queue failures). Each miss leaves `main` red for about 65 to 100 minutes | Post-merge verify; the culprit and revert; no release in the window; inherited failures excused in the queue; `CCRC_QUEUE_SCOPE: full` as a one-line way back |
| The inherited-failure check hides a second break in a file already red on `main` | Rare: it needs a new break in the same file during the red window | Verify after the merge still runs that file; a file excused in more than 3 groups in a day is reported |
| The culprit is wrong (non-monotone or flaky) | A wrong revert costs one pull request's merge | One verdict per file group, two runs per file, `ambiguous`, `flake` and `pre-existing` never revert, at most two reverts a batch, a revert is never reverted, and `AUTO_REVERT: off` |
| Releases pause while `main` is red | `dev` does not move for about one to two hours | By design; the next green verify releases the batch |
| Hosted runner wait stays (the organisation's 60 concurrent jobs, shared with every pull request) | On a busy hour a queue run still waits 16 to 24 minutes before its shards, and the post-merge verify adds about 36 jobs a run to the same cap | A scoped run holds about a fifth of today's queue runner-minutes and few ejection reruns; the verify coalesces; the pool track (§15) removes it for the queue and the bisect; plan task 9 measures what remains before the pool is switched on |
| The pool's own risks: compromise, a pull request starving it, the live sessions starved, the box down, image drift | See §15.11 | See §15.11; `CI_POOL_EVENTS: []` is the one-variable way back |
| `paths-ignore` skips a real change in a very large push | GitHub's documented limits, already accepted for `release-main` (D-6512) | Unchanged: the next run covers it |

## 12. How this follows the architecture rules

- **One owner per fact.** The verified head: written by the `post-merge verify` job alone and read through
  `main-artifact.mjs` alone. Whether a run may retry, and which files: `retry.mjs`. Who may run on the pool:
  `pool-policy.mjs`, called by both the controller and the hook. The quarantine: one file. A culprit verdict:
  `culprit.mjs`.
- **Decide, then act.** Every new module exports pure deciders with unit tests (`mayRun`, `retryPlan`, `inheritedVerdict`, `culpritVerdict`,
  `lastVerified`, `isVerifyJobGreen`). The CLIs and workflows only read inputs, call them, and act on the answer.
- **Extend, do not duplicate.** The queue's scope is `decideMode`, `askFast` and `queueScope` answering a new case.
  Shard counts are a new `shards.mjs` profile. The flake record is a second source for `flake-ledger.mjs`. The runner
  routing is one expression in one place.
- **Legitimately different, recorded:** the inherited-failure check (§4.4, another tree); the pre-job hook beside the
  controller (§15.4, a security boundary and another process).
- **Public-repository rule.** Every file the plan adds is generic; nothing names a host, an address or a login. The
  pool's installer reads box-specific values (the fleet user, the account homes) on the box at install time and writes
  none of them into the tree.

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
   repository's workflows (D-TBD-revert-app-secret). The App, its environment and its variables (plan step O5) are the
   one operator step.
3. Ruled by the orchestrator under the operator's "keep it simple" direction:
   - The full post-merge suite stays on hosted runners (D-TBD-verify-on-hosted).
   - Fork groups: ruled moot while the pool was deferred. With the pool back, §15.1's rule stands
     (D-TBD-fork-groups-hosted): a merge group holding a fork's pull request is never minted a pool runner, so its jobs
     wait. Such a change lands from a branch of this repository.
   - A 25 to 45 minute delay for `dev` prereleases is accepted (D-TBD-release-after-verify). Fleet updates are operator
     taps, and `stable` already needs a verified head.
   - A 60-second shard target is deferred until measured.
4. **The replay gate stays** (plan task 7.1): at least 95% of genuine failing files caught, before the scoped queue
   lands.
5. **Build both now** (the operator, superseding ruling 1): the about-90% target needs warm runners. The pool is a
   parallel track beside the hosted pull requests: P1 the pool's code, P2 the install, P3 the routing behind
   `CI_POOL_EVENTS` (default `[]`), P4 the pool-only optimisations. The operator's steps for it (O1 to O4 and O6) are
   batched into one operator session, presented once the pool's code has merged. O5, the auto-revert App, stays. The
   hosted track lands on its own and pays off first. The pool's deviations are restored (D-TBD-pool-app-key,
   D-TBD-fork-groups-hosted, D-TBD-pool-workflow-run).

## 15. The self-hosted pool (the parallel track)

Built now, beside the hosted track (§14, ruling 5). Nothing on the hosted track depends on it. The routing (§15.8) is
inert until the operator sets `CI_POOL_EVENTS`, so the pool's pull requests can merge before the box is installed. What
it buys over the hosted track, by §10's model: the plan stage on warm local trees (about 3.5 minutes, not 10 to 13), no
runner wait (about 0.5 minutes for a pickup, not 2 on a quiet hour or 16 to 24 on a busy one), and a median of about 9
minutes, or about 6 with P4 (§15.10).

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

So the guarantee comes from the pool. It is built so that **no runner is ever idle**. A runner is created for one job that
a host-side controller has checked, the hook checks the same rule again inside the runner before any step runs, and the
job runs in a throwaway container as a user that can reach nothing of the fleet. What may reach the pool:

| May run on the pool | Ref | Workflow file |
|---|---|---|
| `merge_group` | `refs/heads/gh-readonly-queue/main/*` | `ci.yml` |
| `push` | `refs/heads/main` | `ci.yml` |
| `schedule`, `workflow_dispatch` | `refs/heads/main` | `ci.yml`, `ci-pool-canary.yml` |
| `workflow_run` | `refs/heads/main` (the default branch) | `culprit.yml` (D-TBD-pool-workflow-run: decision 3 lists the other four events; the bisect is light, latency-critical and runs `main`'s own definition) |

Never: `pull_request`, `pull_request_target`, any other event, any other ref, a fork's repository, or a merge group that
holds a pull request from a fork. The last rule exists because queue code is code a maintainer enqueued. A fork's pull
request lands by pushing its reviewed commits to a branch of this repository. Code in a merge group has already been
reviewed and enqueued by someone with write access, and it is minutes from running on the fleet as a release anyway. The
container (§15.5) is what bounds a mistake there.

A pull request whose workflow names the pool's label waits for a runner that never comes, and the run is cancelled at its
timeout.

### 15.2 GitHub-side settings (operator-run)

- An organisation runner group `ccrc-ci`, with repository access set to this repository only and **Allow public
  repositories** on, accepting GitHub's warning for the reasons in §15.1.
- Fork pull-request approval stays at **Require approval for all external contributors** (measured as set).
- A GitHub App, `ci-pool`, with exactly one organisation permission, **Self-hosted runners: Read and write**. It has
  repository permissions **Actions: read**, **Pull requests: read** and **Metadata: read**, no webhook, and is installed on
  this repository alone. It has its own REST budget, apart from the fleet's shared login.
- Repository variable `CI_POOL_EVENTS`, a JSON list (§15.8), and `AUTO_REVERT` (§7.3).

### 15.3 The controller

`ccrc-ci-ctl.service` runs `.github/ci/runner/pool-ctl.mjs` as the user `ccrc-ci-ctl`, the only user that can read the
App key. Every 10 seconds it lists the repository's queued workflow runs and their queued jobs that carry the pool's
label. For each job it asks the pure decider `.github/ci/runner/pool-policy.mjs#mayRun` with the run's event, ref,
workflow path, repository ids, and for `merge_group`, whether each pull request in the group is from this repository
(one read). It also asks the free slot count and the box's CPU pressure. When the answer is yes, it mints one JIT config
(labels `ccrc-ci`, runner group `ccrc-ci`, a name with the job id in it) and hands it to a free slot through a file only
that slot's user can read. When the answer is no, it logs the refusal once and leaves the job queued.

**Why an App key and not a registration token.** A JIT or ephemeral runner needs a new registration for every job, and a
registration token expires in an hour. Persistent runners registered once with a token would do without a stored secret.
But their credentials would sit in every job's container, and a job could steal them and impersonate the runner for
later jobs, including `main`'s. The App key never enters a container. It sits in `/etc/ccrc-ci/` with mode 0400, and it
can only manage self-hosted runners. The operator would place it (the plan's operator session, step O3). A registration-token fallback is
described there too, with its risk named.

### 15.4 The pre-job hook

The image sets `ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/ccrc-ci/job-started.sh`. The script runs `node
/opt/ccrc-ci/pool-policy.mjs hook`, the same module the controller asks, baked into the image when it was built from
`main`, never from the job's checkout. It reads `GITHUB_EVENT_NAME`, `GITHUB_REF`, `GITHUB_WORKFLOW_REF`,
`GITHUB_REPOSITORY_ID` and the event payload, and exits 1 unless the rule in §15.1 holds. This covers the one race the
controller cannot close: GitHub gives a new runner to any queued job whose labels match, so a pull request's job that
names `ccrc-ci` can take a runner minted for a trusted job. The hook refuses it before any step runs, the container is
destroyed, and the controller mints again for the trusted job, which is still queued.

Two checks of one rule is legitimately different here: they run on opposite sides of a security boundary (the host and
the container) and at different times (before assignment and after it). Both call one module, so the rule is written
once.

### 15.5 Isolation on the box

- **Users.** `ccrc-ci` runs the containers, and `ccrc-ci-ctl` mints the runners. Both are system users with no login
  shell and no sudo, in no group of the fleet's user. The installer refuses to finish unless `sudo -u ccrc-ci test -r`
  fails for the fleet user's home, `~/.ccrc`, `~/.cc-sessions`, `~/.cc-secrets`, `~/.cc-limits` and every account home
  in the roster. It measures each, and the doctor script repeats the check daily.
- **One rootless container per job.** Podman runs rootless under `ccrc-ci`, never Docker, because membership of the
  Docker group is root on the host. Each job starts a fresh container from a local image (`--pull=never`) and removes it
  at exit (`--rm`). It runs as a non-root user inside, with `--cap-drop=ALL`, `--security-opt=no-new-privileges` and a
  read-only root filesystem. The work directory is a per-job directory under `/var/lib/ccrc-ci/jobs/`, deleted after
  the job, and `/tmp` is a capped tmpfs. Nothing of the host is mounted, except a read-only npm download cache that only
  a job on a `main` push may refill (the plan's later optimisation). The runner process lives inside the container, so
  the job's own `container:` key cannot loosen this.
- **The image** is `.github/ci/runner/Containerfile`: Ubuntu 24.04 pinned by digest (the hosted image's release, so tests
  that depend on curl's exit codes or the locale behave the same), the apt packages `server-deps` installs, Node 22 and
  the floor's 22.16.0 in the tool cache, the Actions runner at a pinned version and checksum, and the hook. The installer
  builds it from a commit of `main`, and a weekly timer rebuilds it, because GitHub refuses runners that are too old.
- **Network.** Containers use pasta with no route to the host's loopback. An nftables table that matches the `ccrc-ci`
  uid drops traffic to the box's own addresses, the RFC 1918 ranges, the shared address space of RFC 6598 and the
  link-local range of RFC 3927 (where cloud metadata services answer). GitHub, npm and the browser download stay reachable. The fleet agent's port, every
  local service and every overlay-network peer are unreachable from a job.
- **Why the container matters for this repository in particular.** Running these suites on the fleet box outside a
  container would put one mistyped fixture `HOME` between a test and the live `~/.cc-sessions`, which `CLAUDE.md`'s SAFETY
  section forbids touching. Inside the container, the live fleet does not exist.

### 15.6 Resource caps, so CI never starves the sessions

- **A slice of its own.** `ccrc-ci.slice` has `CPUWeight=20` against the default 100, so under contention the sessions
  get about five times CI's share, while CI uses idle cores freely. It also has `CPUQuota` at half of the box's cores,
  `MemoryHigh` and `MemoryMax` at 30 and 35% of RAM, `IOWeight=20`, a `TasksMax`, and `Nice=10` on its units.
- **Per container:** `--cpus=2`, `--memory=8g` with swap off, and `--pids-limit=4096`.
- **K slots.** K = min(12, ⌊0.5 × cores / 2⌋, ⌊0.35 × RAM in GB / 8⌋), from the box measured at install. For example, a
  box with 64 cores and 288 GB gets 12 slots, and one with 32 cores and 128 GB gets 5.
- **A pressure gate.** The controller mints nothing new while the box's CPU pressure (`/proc/pressure/cpu`, `some avg10`)
  stays above 40 and at least half the slots are busy. It waits up to 5 minutes, then mints anyway, so the queue's
  timeout is never the thing that gives way. The gate delays CI and never a session.
- None of this touches a `claude-session@*` unit, tmux, `~/.cc-sessions` or `~/.cc-limits`.

### 15.7 Capacity: why the full suite after the merge stays on hosted runners

From the baseline run: 12 server shards of 22 to 35 minutes, 5 browser shards of 15 to 19, 3 pwa shards of 6 to 8, a node
floor of 10 and about 20 minutes of small jobs come to about 470 runner-minutes. On 4-vCPU hosted runners that is about
31 vCPU-hours a run. At 0.9 merges an hour, a coalesced verify may start about every hour or so, which would need about
20 to 30 cores held continuously, against the box's live sessions. A scoped queue run is about 20 jobs of 2 vCPU for a
few minutes each, about 100 vCPU-minutes, or 2 to 3 cores on average. So the pool takes the latency-critical, light
work, the queue and the culprit's bisect. The heavy work, which is not on the merge path, runs where capacity is free and
elastic. Moving the queue off hosted runners also frees the organisation's 60 hosted job slots for the verify and for
pull requests.

This reads decision 3 narrowly, and the operator has since ruled that the post-merge suite stays hosted. The routing variable (§15.8)
would put `push` on the pool with one edit if the box proved to have headroom.

### 15.8 Routing, and the way back

Every job that can run in the queue chooses its runner with one expression, written once (a YAML anchor in `ci.yml`, or
a copy per job that `ci-pipeline.test.ts` holds identical, whichever the workflow pins can read; `culprit.yml`'s bisect
has its own copy):

```yaml
runs-on: ${{ github.event_name != 'pull_request' && contains(fromJSON(vars.CI_POOL_EVENTS || '[]'), github.event_name) && needs.select.outputs.weight != 'full' && 'ccrc-ci' || 'ubuntu-24.04' }}
```

Jobs with no `select` need leave out the `weight` term. They are light, so they can run on the pool even in a full queue
run. `CI_POOL_EVENTS` starts unset, which reads as `[]`: every job hosted, so the routing can merge before the box is
installed. The operator's session sets it to `["merge_group","workflow_run"]` after the canary. Setting it to `[]` sends everything
back to hosted runners within the next run, which is the way back when the box is down or busy. A job stuck waiting for
the pool otherwise ejects its entry at the queue's 60-minute timeout. The doctor script on the box and the controller's
journal show a pool with no free slot.

The `pull_request` term is hygiene, not the boundary. A pull request's own copy of `ci.yml` could drop it, and §15.1's
controller and hook are what refuse such a job.

### 15.9 The secrets, and who touches them

| Secret | Where | Who handles it |
|---|---|---|
| `ci-pool` App private key | `/etc/ccrc-ci/app.pem`, 0400, owner `ccrc-ci-ctl`, on the fleet box | the operator generates and places it; no session reads it |
| `auto-revert` App private key | environment secret `AUTO_REVERT_APP_KEY` in the `auto-revert` environment (branches: `main`) | the operator generates and stores it |
| JIT configs | minted per job; a slot reads its config, deletes it, and passes it to the container's runner; one job, then it is void | nobody |

The fallback, a registration token for persistent runners, is a one-hour secret. If it is used, the operator runs that
step, and the plan gives the exact command.

### 15.10 Latency on the pool

#### Per phase

| Phase | Today (median model) | On the pool | On the pool, with its optimisations |
|---|---|---|---|
| Queue builds the group, run starts | 1.0 | 0.5 | 0.5 |
| Runner pickup | 2 (16 to 24 on a busy day) | 0.5 (controller poll and container start) | 0.5 |
| `select` and `deps` | 11, these two plus `fast-plan` | 2.0 | 1.5, as one `plan` job |
| `fast-plan` | (in the 11) | 1.5 | (in the 1.5) |
| Slowest test shard, with setup | 21 | 3.7 (`linuxFast`'s 120 s target, plus 1 min checkout and cache restore, plus pickup) | 2.5 (a 90 s target, the host-local dependency cache, a reference clone) |
| Summary jobs | 0.5 | 0.8 | 0.6 |
| Merge | 0.5 | 0.3 | 0.3 |
| **Total** | **36** | **≈ 9.3** | **≈ 5.9** |

A group that reaches the browser tests adds about 2 minutes (3 shards of related browser tests).

#### The arithmetic on the pool

- **Median, last enqueue to merge:** 36 → 9.3 is −74%. With the pool's optimisations, 36 → 5.9 is −84%.
- **Mean, first enqueue to merge, estimated.** Today there are E = 31/60 = 0.52 ejections a merge. Each costs about 30
  minutes until the failing shard reports, plus about 30 to enqueue again. That figure is the one that fits the p90: two
  ejections give 2 × 60 + 36 = 156. So the mean is about 36 + 0.52 × 60 ≈ 67 minutes. After: assume 80% of removals were
  flakes, which matches the one measured day, and that the retry and the quarantine remove nine in ten of them. A real
  break that only the full suite catches is now found after the merge, not in the queue. That leaves E′ ≈ 0.12 (0.04
  residual flakes, 0.08 real breaks the scoped run catches), each costing about 6 + 30. The mean is then about 5.9 + 0.12
  × 36 ≈ 10.2 minutes: **−85%**. Without them, 9.3 + 0.12 × 39 ≈ 14: −79%.
- **p90, first enqueue to merge:** 156 → about 10 to 15 (the slowest clean runs: a browser-reaching group under pool
  contention). That is **−90 to −94%**. If more than 10% of entries are still ejected, p90 lands on one ejection, about 40.
  So the retry and the quarantine are what carry this number.
- **Throughput:** a group cycle falls from 36 to about 6 to 9 minutes, so the queue can merge about 5 times as many
  groups an hour. The queue is not the bottleneck today, so this is headroom, not speed.

So "about 90%" holds for the tail and close to it for the mean. The median gets about 75 to 84%. A further lever exists,
a 60-second shard target with more slots, which gives about 4.5 minutes (−88%) for more parallel CPU on the box. It is a
tunable (`linuxQueue.targetMs`), not part of this design.

### 15.11 Risks of the pool

| Risk | How likely, how bad | Mitigation |
|---|---|---|
| The pool is compromised | Code that reaches it was enqueued by a maintainer. A pull request's job is refused twice, and a fork's group is never minted | Rootless container, non-root user, no capabilities, no host mounts, no secrets in any job, egress blocked to the box and private ranges, one job per runner, a weekly image rebuild. The App key can only manage runners. Escaping the container lands as `ccrc-ci`, which the installer measures cannot read the fleet's files |
| A pull request starves the pool by naming its label (a collaborator only; forks need approval) | Each refused job costs one container start | The controller logs refusals; past 20 an hour it stops minting for jobs it has not checked, and `CI_POOL_EVENTS: []` is the way back |
| CI starves the live sessions | A scoped run is about 2 to 3 cores on average, with peaks of about 24 vCPU for a few minutes | `CPUWeight=20`, `CPUQuota` at half the cores, `MemoryMax`, `Nice=10`, the pressure gate, K from the measured box, and the heavy suite on hosted runners |
| The box is down or busy, and the queue stalls | Queue entries wait until they are ejected at 60 minutes | `CI_POOL_EVENTS: []` sends work to hosted runners; the doctor check; the controller's journal |
| Test drift in the container image | A test that depends on the image goes red only on the pool | Ubuntu 24.04 by digest, matching the hosted image; the canary runs the full suite once in the container before the switch (plan task P3.2) |

### 15.12 Alternatives rejected for the pool

- **Persistent self-hosted runners with a registration token as the primary design.** The runner's long-lived
  credentials would be inside every job (§15.3).
- **Docker instead of rootless Podman.** The Docker group is root-equivalent on the host.
- **Running the queue on the pool through a `workflow_run` relay that posts statuses**, to keep the workflow definition
  on `main`. That is more machinery for the same boundary, which the controller and the hook already enforce.
- **A per-run label (`run-<id>`) to bind a runner to its job.** The run ids are public and guessable while a run is
  live, so it adds nothing the hook does not already give.
