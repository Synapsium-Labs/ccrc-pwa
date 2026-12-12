# Fast merge: implementation plan

**Plan** · 2026-12-10 · Spec: `docs/superpowers/specs/2026-12-10-fast-merge-design.md` · Status: ruled 2026-12-10 (both tracks built now, auto-revert approved); track B revised 2026-12-11 to spot runners on AWS

**Goal.** Cut last-enqueue-to-merge from a median of 36 minutes to about 10 to 14, and the tail by about 90% (spec §10), in
two parallel tracks. **Track A, hosted**, pays off first and on its own: the queue runs a scoped check; the full suite runs
after the merge, with automatic culprit-finding and a revert; only verified heads are released; flakes are retried once
or quarantined. That alone gives a median of about 18 to 22 minutes. **Track B, spot runners**, builds ephemeral
Graviton spot runners on AWS, one instance per job, nothing kept warm (revised 2026-12-11; it replaces the fleet-box
pool). They take the queue and the bisect behind one variable, `CI_POOL_EVENTS`, which stays `[]` until the operator's
one session switches it on. The spec has the design, the arithmetic and the risks. This plan has
the order, the tests and the operator's steps.

**Conventions for every pull request below.**
- Each one changes `.github/`, so its own pull-request run is the full suite (`infraTrigger`). Dispatch the full run
  `gh workflow run ci.yml --ref <branch> -f mode=full` once per accepted tip, after review, never per push.
- Every new guard ships with a test that is red first, measured before and after: run the test against the unguarded
  code, see it fail, then add the guard. Each task names its red-first case.
- Push once per round. Code, tests and this plan's notes for a round go in one push.
- New logic goes in pure exports of a `.github/ci/*.mjs` module, unit-tested offline, with a thin CLI. A workflow only
  calls the CLI. Every existing pin a task changes (`ci-pipeline`, `ci-merge-queue`, `oss-metadata`, `build-release`,
  `release-job-boundary`, `ci-runner-pin`, `ci-main-artifact`, `ci-reach`, `ci-select-cli`) is edited in the same commit
  as the behaviour, never loosened silently. The commit message names the ruling or deviation.
- Nothing here names a host, an address, a login, an account or a private repository. The spot runners' account-specific
  values live in the operator's private variable and backend files, outside the tree.
- **Never** run a destructive `ccd` verb, touch `claude-session@*`, tmux, `~/.cc-sessions` or `~/.cc-limits`, or read a
  secret file. Nothing in the cloud account is created, changed or destroyed except in the operator session (P2),
  operator-run; a session may run `terraform plan` and `packer validate` read-only, never `apply`, `build` or
  `destroy`.
- **The two tracks touch one file together**, `ci.yml`. Whichever of PR 8 (one `plan` job) and P3 (routing) lands
  second puts the routing expression on the `plan` job too. Rebase; do not wait for the other track.

## Landing order: two tracks

**Track A, hosted.** It lands in this order whatever track B does. The one operator step is O5, before PR 5.

| # | Pull request | What it changes | Operator | Depends on |
|---|---|---|---|---|
| 0 | (measurements, no PR) | the share of infrastructure merges; the current flake set; the runner-wait baseline | no | none |
| 1 | Flakes: retry once, quarantine | `retry.mjs`, reporter state, `quarantine.json`, the shard steps | no | none |
| 2 | 24 shards for the full suite | `shards.mjs` `linuxFull` | no | none |
| 3 | Post-merge verify (shadow) | `push` trigger, `verify` mode, the `post-merge verify` job, `main-artifact` `verified` and `last-verified` | no | 1, 2 |
| 4 | Culprit finder (report only) | `culprit.yml`, `culprit.mjs` | no | 3 |
| 5 | Auto-revert | the `revert` job, the App token, `AUTO_REVERT` (approved 2026-12-10) | **yes**: O5, the App, its secret and variables | 4 |
| 6 | Release only verified heads | `release-main.yml` on `workflow_run`, its gate | no (accepted 2026-12-10) | 3 |
| 7 | The scoped queue | `decideMode`, `askFast`, `queueScope`, the inherited-failure check, `CCRC_QUEUE_SCOPE`, and the docs (the operator's reversal) | no; lands only past 7.1's replay gate | 3, 4, 5, 6 |
| 8 | Hosted optimisations | one `plan` job in the queue; `linuxQueue` (90 s) | no | 7 |
| 9 | Re-measure the hosted track | the 60-merge window; runner wait by stage and hour, before the spot runners are switched on | no | 8 |

**Track B, spot runners on AWS**, built at the same time. It needs nothing from track A to merge, because its routing is inert at
`[]`. Its switch (P2's last step) pays off once PR 7 has landed: before that, a full queue run stays hosted (P3.1's
`weight` term).

| # | Pull request | What it changes | Operator | Depends on |
|---|---|---|---|---|
| P1 | The spot runners' code | `deploy/ci-runners/` (Terraform root over the pinned module, budget, Packer image, pre-job hook), `ci-pool-canary.yml` | no (code only; the plan is read-only) | none |
| P3 | Routing behind `CI_POOL_EVENTS` (default `[]`) | the `runs-on` expression on the queue's jobs and the bisect; `select`'s `weight` output | no (inert until set) | P1 (the canary workflow), and PR 4 for the bisect |
| P2 | **The operator session**: apply and switch on | the README's steps, the canary, the negative test, one full run on spot, O6 | **yes**: one session, presented once P1 and P3 have merged | P1, P3 |
| P4 | Spot-only optimisations | an image-rebuild reminder, volume initialisation, one plan job | no | P2 |
| P5 | Re-measure with spot runners | the 60-merge window again, against task 9 | no | P4, 9 |

P2 is numbered for its place in the design and runs after P3, because it ends by setting the variable P3 reads.

## Task 0: measurements (no pull request)

- [ ] **0.1 The runner-wait baseline.** For the last 60 merged pull requests' final `merge_group` runs, record each job's
  `created_at` to `started_at` gap: one `gh api .../actions/runs/<id>/jobs` listing per run, read once into a scratch
  file. Watch the REST budget, which is shared with the fleet. Split it by stage (plan jobs, shards, summaries) and by UTC
  hour. Task 9 compares against it.
- [ ] **0.2 Infrastructure merges.** Over the last 60 merged pull requests, count those whose files hit
  `select-tests.mjs#infraTrigger`, with one `node -e` over `gh pr view --json files`, GraphQL. Those keep a full queue run
  (spec §4.3). Record the share here.
- [ ] **0.3 The current flakes.** Run `node .github/ci/flake-ledger.mjs --days 14 --event merge_group --exclude 'test ('
  --top 15` once and keep its summary. It seeds the quarantine (task 1.3) and is the baseline for task 9.

## PR 1: flakes, retry once and quarantine

Files: `.github/ci/retry.mjs` (new), `.github/ci/file-times-reporter.mjs`, `.github/ci/quarantine.json` (new),
`.github/workflows/ci.yml` (server-shard, pwa-shard, browser-pwa), `.github/ci/flake-ledger.mjs`,
`server/test/ci-retry.test.ts` (new), `server/test/ci-quarantine.test.ts` (new), `server/test/ci-pipeline.test.ts`,
`server/test/ci-flake-ledger.test.ts`.

- [ ] **1.1 The reporter records state.** `file-times-reporter.mjs` adds `state: 'pass'|'fail'|'skip'` per file, from
  `testModule.state()`. Older readers ignore the new field, and `durationsFromVitestJson` is unchanged. Red first: a
  test feeds a failing module to the reporter and expects `state: 'fail'` (red before the field exists).
- [ ] **1.2 `retry.mjs`.** Pure exports:
  - `mayRetry(event)`: true for `merge_group`, `push`, `schedule` and `workflow_dispatch`, and false for `pull_request` and
    anything unknown.
  - `retryPlan({ results, quarantine, today })`: returns `{ retry: string[], quarantined: string[], refuse: string | null }`.
    It holds the cap (more than 10 failed files, or more than a quarter of the shard's files, means `refuse`, with no retry),
    and leaves out quarantined files, which are reported and never block. An expired entry counts as not quarantined.
  - `retryVerdict({ firstFailed, retryResults })`: `green-with-flakes` or `red`.

  The CLI reads the reporter's file and writes `retry=<files>` and the flake list to `$GITHUB_OUTPUT`, plus a summary.
  Red-first cases: `pull_request` never retries (red when `mayRetry` returns true for it); the cap refuses at 11 files; an
  expired quarantine entry blocks again.
- [ ] **1.3 `quarantine.json`.** Its shape is `[{ file, test?, issue: "#n", added: "YYYY-MM-DD", expires: "YYYY-MM-DD",
  reason }]`. `ci-quarantine.test.ts` checks that every file exists, the issue is `#<digits>`, `expires` is no more than
  14 days after `added`, there are at most 10 entries, and nothing is duplicated. Red-first: a 15-day entry, a missing
  file and an 11th entry each red. Seed it with the two measured flakes, pwa `test/instrument-shell.test.tsx`
  ("every route says where you are") and server `test/ccrc-account-auth-start.test.ts` (the code relay; confirm the file
  name from task 0.3), after filing a public issue for each that describes the failure in neutral terms.
- [ ] **1.4 The shard steps.** In `server-shard`, `pwa-shard` and `browser-pwa`, the Test step runs non-quarantined files
  and writes the reporter's file. A `Retry failed files once` step runs when the Test step failed and `retry.mjs` allows a
  retry; it runs `vitest run <files> --maxWorkers=1 --no-file-parallelism`. Quarantined files run in a
  `continue-on-error: true` step. An `Upload flakes` step uploads `flakes-<job>-<shard>`. The job's result is the retry
  verdict. `ci-pipeline.test.ts` pins that each of the three jobs carries the retry step, guarded on the event list from
  `retry.mjs` (one spelling), and that the quarantine step is the only `continue-on-error` in a shard. Red-first: delete
  the retry step's event guard and the pin reds.
- [ ] **1.5 The ledger reads the flake artifacts.** `flake-ledger.mjs` gains `--artifacts` (the `flakes-*` of a run) as a
  second source of rows with `signatureSource: 'retry'`. Red-first: a fixture artifact gives one row.
- [ ] **1.6 Measure.** After merge, count `failed_checks` removals over the next 30 merges against the baseline of 0.52 a
  merge.

## PR 2: 24 shards for the full suite

Files: `.github/ci/shards.mjs`, `.github/ci/select.mjs`, `server/test/ci-shards.test.ts`.

- [ ] **2.1** Add `PROFILES.linuxFull = { targetMs: 600_000, min: 1, max: 24, workers: 2, defaultMs: 5000 }`.
  `serverProfile` returns it for every `full` and `verify` plan. Dispatches with `workers: 4` scale it as today, to a cap
  of `max · workers / 4`. `linux` stays for any caller that still names it. Red-first: a plan of the current `testtimes`
  fixture at 531 file-minutes gives 24 shards, and the old cap gives 12.
- [ ] **2.2** `planShards` reports its lower bound, the longest file, in the summary. A test pins that the summary names
  it.
- [ ] **2.3 Measure** on one dispatched full run: each shard's Test step against about 11 minutes. If the longest file
  holds a shard over 15 minutes, split that file in its own pull request first. The browser suite did the same with the
  Docs drawer.

## PR 3: post-merge verify (shadow: nothing reads it yet)

Files: `.github/workflows/ci.yml`, `.github/ci/select.mjs`, `.github/ci/verdict.mjs`, `.github/ci/main-artifact.mjs`,
`server/test/ci-select-cli.test.ts`, `ci-pipeline.test.ts`, `ci-verdict.test.ts`, `ci-main-artifact.test.ts`,
`ci-merge-queue.test.ts`, `oss-metadata.test.ts`.

- [ ] **3.1 The trigger.** Add `push: branches: [main]` with `paths-ignore: ['docs/**', '*.md']` to `ci.yml`.
  `ci-pipeline.test.ts` pins that this pair equals `release-main.yml`'s today. PR 6 moves the authority here.
- [ ] **3.2 The mode.** `decideMode({ event: 'push' })` returns `{ tests: 'full', trace: 'none', skip: false, verify: true }`.
  `refresh` is reached only by its cron and by `inputMode`. The `select` job gains a `verify` output. The macOS call,
  `storybook-a11y` and `trace-shard` skip on `verify`. Red-first: the old `push → refresh` row in `ci-select-cli` turns red
  and is rewritten. The new row reads `push → verify`.
- [ ] **3.3 Concurrency.** The group expression gains `github.event_name == 'push' && 'verify-main'` before the
  fallthrough, with `cancel-in-progress` unchanged (pull requests only). Pin: a `push` never shares a group with the
  queue, the refresh or a dispatch.
- [ ] **3.4 `post-merge verify`.** A summary job that needs `select`, `server`, `server-shard`, `server-typecheck`,
  `test`, `pwa`, `build-pwa`, `node-floor` and `browser-pwa` (not the perf legs, not `macos`). `if: always() &&
  needs.select.outputs.verify == 'true'`. It has a script-free first step that can only add red, then `node
  .github/ci/verdict.mjs verify`. `verdict.mjs` gains the `verify` arm, which refuses any skipped, failed or cancelled leg.
  Red-first: a `RESULTS` fixture with a skipped `browser-pwa` reds `verify`. The job uploads `verify-report`
  (`{ head, base, failedFiles }`), merged from the shards' retry outputs.
- [ ] **3.5 The verified head.** `main-artifact.mjs` adds `VERIFY_JOB = 'post-merge verify'` (the one spelling), and these
  pure exports: `isTrustedVerifyRun(run, repoId)` (`ci.yml`, a `push` on `main`, this repository, head repository the
  same), `isVerifyJobGreen(job)`, and `lastVerified({ runs, jobsByRun, isAncestor, head })`. It adds the subcommands
  `verified --sha` (`found=true|false`; any failure prints nothing and exits 1) and `last-verified --head`
  (`sha=<s>|none`). Red-first cases: a `pull_request` run with a green job of that name is not evidence; a `merge_group`
  run is not; a green job on a sha that is not an ancestor is skipped. `ci-pipeline.test.ts` holds the job's `name:` equal
  to `VERIFY_JOB`.
- [ ] **3.6 Shadow.** Nothing reads the verdict yet, and releases still follow `push`. Watch ten verify runs: duration
  (aim for 25 to 45 minutes), coalescing (count the cancelled pending runs), and green on a green `main`.

## PR 4: culprit finder, report only

Files: `.github/workflows/culprit.yml` (new), `.github/ci/culprit.mjs` (new), `server/test/ci-culprit.test.ts` (new),
`server/test/ci-culprit-workflow.test.ts` (new), `oss-metadata.test.ts` (adds `culprit.yml` to the timeout census and the
no-secrets census).

- [ ] **4.1 `culprit.mjs`**, pure exports:
  - `batchCommits({ lastVerified, head, firstParents })`: the ordered list, capped at 8 a round.
  - `culpritVerdict({ parentGreen, answers })`: one of `culprit`, `flake`, `pre-existing`, `ambiguous` or `held`, with the
    file groups (every row of spec §7.2).
  - `mayRevert({ verdict, commit, openAutoReverts })`: refuses a revert of a revert, a culprit that touches `.github/`, an
    open auto-revert for the same sha, and more than 2 a batch.

  Red-first: one test per table row. The decisive one: a file that fails at the parent is `pre-existing` and never
  `culprit`, which is red when that check is removed.
- [ ] **4.2 `culprit.yml`.** It triggers on `workflow_run: { workflows: [ci], types: [completed] }`. Its top-level
  `permissions: contents: read`, and every job has `timeout-minutes`. The jobs:
  - `triage` (hosted, plus `actions: read`). Its job `if:` requires the triggering run's event to be `push`, its
    `head_branch` to be `main` and its repository id to be this one. Its step checks `verified --sha` gives `found=false`
    and downloads `verify-report`.
  - `bisect` (hosted until P3 routes it). A matrix over `batchCommits`. Each runs the failed files
    twice with `vitest.select.config.ts` and uploads `answer-<sha>`.
  - `decide` (hosted, read-only). It writes the verdict to the summary and as an artifact.

  `ci-culprit-workflow.test.ts` pins the trigger, that no job asks for any `write`, that there is no `secrets.`, and the
  triage guard's three conditions. Red-first: drop the `head_branch` condition and the pin reds.
- [ ] **4.3 Exercise it.** Merge a pull request that turns one test red on purpose (a test that asserts a constant), and
  see `decide` name it. Then revert it by hand. This is the end-to-end proof; do it once, at a quiet hour.

## PR 5: auto-revert (approved by the operator 2026-12-10; O5 first)

**Operator-run first** (exact commands under "Operator steps", O5): create the `auto-revert` App, create the
`auto-revert` environment limited to `main`, store `AUTO_REVERT_APP_KEY` in it, and set the variables `AUTO_REVERT_APP_ID`
and `AUTO_REVERT=off`.

Files: `.github/workflows/culprit.yml`, `.github/ci/culprit.mjs`, `server/test/ci-culprit-workflow.test.ts`,
`oss-metadata.test.ts`.

- [ ] **5.1 The `revert` job.** `needs: decide`. `if:` a single-culprit verdict, `vars.AUTO_REVERT == 'on'`, and
  `mayRevert` true. `environment: auto-revert`. The steps are `actions/create-github-app-token` (pinned by full sha) with
  `app-id: ${{ vars.AUTO_REVERT_APP_ID }}` and `private-key: ${{ secrets.AUTO_REVERT_APP_KEY }}`; a checkout with that
  token; then `git revert --no-edit <sha>` on `auto-revert/<sha7>`; then `gh pr create --label auto-revert`; then
  `gh pr merge --auto --squash`; and finally a comment on the culprit's pull request. A revert that does not apply opens an
  issue instead. No `npm`, no `node` from the tree, and no `run:` that executes a repository file.
- [ ] **5.2 Pins.** `oss-metadata.test.ts`'s no-secrets census allows exactly one `secrets.` reference in the whole
  `.github/` tree, in `culprit.yml`'s `revert` job, inside the token step. A second reference anywhere reds. The revert
  job is the only job in `culprit.yml` with `contents: write` (it in fact uses the App token, so the job's own token stays
  `contents: read`). Red-first: add a `secrets.` line to `triage` and the census reds.
- [ ] **5.3 Arm it.** After one more exercise like 4.3 with `AUTO_REVERT=on` on a deliberate break, the operator leaves it
  `on`.

## PR 6: release only verified heads

Files: `.github/workflows/release-main.yml`, `.github/workflows/ci.yml` (the comment that says the pair lives here now),
`server/test/build-release.test.ts` (W25-F1's exact trigger block, W25-T8's reader), `server/test/release-job-boundary.test.ts`,
`server/test/release-main.test.ts`, `server/test/oss-metadata.test.ts`.

- [ ] **6.1 The trigger.** `on: workflow_run: { workflows: [ci], types: [completed], branches: [main] }`. A first job,
  `gate` (`contents: read`, `actions: read`), proceeds only when the triggering run is a `push` of this repository and
  `main-artifact.mjs verified --sha ${{ github.event.workflow_run.head_sha }}` gives `found=true`. `build` checks out
  that sha with `persist-credentials: false` and refuses it unless `git merge-base --is-ancestor <sha> origin/main`.
  Everything after that is unchanged: the four arms, the bundle jobs, the publish boundary, the attestation.
- [ ] **6.2 Pins.** W25-F1 now pins the `workflow_run` block exactly. W25-T8 reads the `paths-ignore` pair from
  `ci.yml`'s `push` trigger and ties each pattern to `release-stable.sh`'s case arms as before. `release-job-boundary`
  holds that `gate` has no write token. Red-first: a `gate` that accepts `conclusion == 'success'` without `verified` is
  refused by a test that feeds a run whose `post-merge verify` failed while the run concluded `success`.
- [ ] **6.3 The header.** Rewrite `release-main.yml`'s header paragraph "Deliberately NOT gated on ci.yml". The release is
  now gated on the post-merge verify of its head, and it is cut per verified batch.
- [ ] **6.4 Watch.** The first release after the merge carries the verified head's sha. Check `GET /api/updates` on the
  console: a `dev` node with `auto: channel` resolves only that tag.

## PR 7: the scoped queue (the operator's reversal of 2026-10-25)

- [ ] **7.1 The acceptance number, before any code.** Take the last 60 `merge_group` runs that failed. For each, take the
  failing test files from its job logs, read once into a scratch file (REST budget: one log read a run), and drop the
  files the flake ledger pairs with a later pass. For each remaining case, check out the group's head and compute the fast
  selection with `vitest list --changed <base>`, `select`'s untraced half from the map of that day, and `guardTests`
  (`fast-plan.mjs` run locally with `--related`). Then count how many of the genuine failing files it holds. Record the
  number here. If it is below 95%, stop and put the misses to the operator. Each miss is a test that would first fail on
  `main`.
- [ ] **7.2 The deciders.** Files: `.github/ci/select.mjs`, `.github/ci/reach.mjs`, `.github/ci/retry.mjs`,
  `.github/workflows/ci.yml`.
  - `decideMode`: `merge_group` gives `selected`, or `full` when `inputMode` is `full` (pipeline or infrastructure). The
    merge-queue half of ruling T2's refusal is removed with its test.
  - `askFast`: `merge_group` gives `fastRun(changed)`.
  - `queueScope(pkg, changed)` returns `scopeOf(pkg, changed)`. `QUEUE_SKIPPABLE`, `QUEUE_DOCS_ONLY` and `docsOnly`'s
    queue use are removed (`docsOnly` stays for the pull request's `pwa-build` and agent skips). `QUEUE_ONLY` keeps the
    fast pull request's browser skip.
  - The `browser-pwa` step reads `scope=changed` in the queue and runs `vitest run --config vitest.browser.config.ts
    --changed "$QUEUE_BASE" --shard=…/3 --passWithNoTests`. Its matrix becomes `[1,2,3]` for a scoped run and stays 5 for a
    full or verify run, chosen by `select`.
  - The `node-floor` leg switch: `merge_group` reads `select`'s `floor` output as `pull_request` does.
  - `server-perf` and `mask-perf` do not run in the queue (`verify`, `schedule` and `workflow_dispatch` only).
  - The one-line switch `CCRC_QUEUE_SCOPE: scoped` sits beside `CCRC_SELECTION`. At `full`, `decideMode` gives `full`
    for `merge_group`. It is pinned like `CCRC_SELECTION` (one line, defined once).
- [ ] **7.3 The inherited-failure check.** `retry.mjs` adds `inheritedVerdict({ failedAtHead, failedAtBase })`: a file
  red at both is `inherited`, and red at the head alone is `broken`. In `server-shard` and `pwa-shard`, after a red retry
  in `merge_group`, a step runs `git worktree add "$RUNNER_TEMP/base" "$QUEUE_BASE"`, links `node_modules`, and runs the
  still-failing files there once. The shard passes only when every such file is `inherited`, with a `::warning::` that
  names each one and the base. Red-first: a file that is red at the head and green at the base must fail the shard (red
  if the verdict ignores the base). A second test: a file excused in more than 3 groups in one UTC day is listed in the
  summary (counted from the run's own warnings by `flake-ledger.mjs --excused`, report only).
- [ ] **7.4 The pins.** Rewrite `ci-merge-queue.test.ts`'s "runs the full suite where a pull request runs the light one"
  and "keeps the full shard matrix on the queue path" as their opposites: the queue runs the selection, and
  infrastructure runs the full matrix. Every other pin there stands: the concurrency group, no macOS, the queue-live
  step, the node floor and browser refusals in `test (server)` and `test (pwa)`. `ci-reach.test.ts` gives `queueScope`
  equal to `scopeOf` for every fixture. `ci-select-cli.test.ts` covers the `decideMode` table with `CCRC_QUEUE_SCOPE` at
  both values.
- [ ] **7.5 The docs, in the same pull request.**
  - The `ci.yml` header's mode table: the `merge_group` row becomes the scoped run, a `push` row is added for verify, and
    "push to main: nothing" goes.
  - `reach.mjs`'s header: "THE QUEUE'S BROWSER SKIP" and the docs-only queue paragraph are replaced by one sentence: the
    queue asks what a pull request asks, of the group's change.
  - `docs/superpowers/specs/2026-09-23-ci-test-selection-design.md` gets an amendment section, "Amendment 2026-12-10: the
    queue is scoped, the full suite runs after the merge", pointing at this spec.
  - The manual (`docs/manual/README.md`, its "native merge queue" paragraph) already says the queue "runs what a pull
    request runs". Add the post-merge verify and the auto-revert in two sentences.
  - **`CLAUDE.md`, "What CI runs".** Replace everything from "**A merge-queue run** (`merge_group`) is the FULL run" up to
    "**A docs-only change**" with the text below, and adjust the docs-only sentences that name the queue:

    > **A merge-queue run** (`merge_group`) is the SCOPED run (operator ruling 2026-12-10, reversing 2026-10-25's "the
    > queue runs every test", which makes 2026-11-02's browser exception moot): the group's whole change, from the
    > queue's base, gets what a pull request's fast run gets (`fast-plan`'s server plan, the agent and pwa tests it can
    > reach, the related browser tests, the node floor when its inputs changed), every typecheck, `build-pwa` and the
    > guard suites. A group that touches infrastructure (`infraTrigger`) runs the full suite. A failed test file is retried once; a file
    > still red that is also red at the queue's base is excused with a warning (`retry.mjs#inheritedVerdict`); a file on
    > `.github/ci/quarantine.json` never blocks. `CCRC_QUEUE_SCOPE: full` in `ci.yml` is the one-line way back.
    > **A merge to `main`** starts the post-merge verify (`push`, `paths-ignore` docs and root Markdown): the full Linux
    > suite in 24 server shards, no macOS, in one coalescing group, so a run covers every merge since the last verified
    > head; its `post-merge verify` job is the fact `release-main` and `culprit.yml` read (`main-artifact.mjs verified`).
    > When it is red, `culprit.yml` re-runs the failing files on each merge of the batch and, with `AUTO_REVERT=on`, opens
    > an `auto-revert` pull request for a single culprit, which lands through the queue like any change; a revert is
    > never reverted. So a green queue proves the change's scope on the merged tree, not the whole suite: the post-merge
    > verify, the daily run and the stable gate catch the rest, and no release is cut until the verify is green.

    In "Deploy = release + rollout", change "Every merge to `main` that changes what ships becomes a GitHub
    **prerelease** within about a minute" to "Every verified head of `main` (a green post-merge verify) that changes
    what ships becomes a GitHub **prerelease**, about 25 to 45 minutes after its merge". Update the `release-main.yml`
    chain that follows to begin with "`workflow_run` of `ci`, gated on `post-merge verify`". In "Known load flakes", add
    one sentence: in the queue and after the merge, a failed file is retried once, so a load flake shows as a warning
    there, not a red.
- [ ] **7.6 Merge once 7.1's number passes the gate (at least 95%), with the number in the pull request.** Below it, the
  misses go to the operator first. Watch the first ten queue runs: each one's duration, against spec §10's 22 minutes on a
  quiet hour and 36 to 48 on a busy one.

## PR 8: hosted optimisations (spec §10.1's "Hosted, with PR 8" column)

- [ ] **8.1 One `plan` job in the queue.** Under `merge_group`, `select`, `deps` (node 22) and `fast-plan` run as one
  job, because one runner pickup and one restore serve all three. The pull request keeps the three jobs. The
  `node-floor`'s 22.16.0 tree still restores in its own job. The pin: in the queue, `fast-plan`'s outputs are read from
  `plan`, and the server summary's refusals read the right job. Red-first: a queue run whose `plan` failed must red
  `test (server)`.
- [ ] **8.2 `linuxQueue`.** `targetMs: 90_000, max: 12` for `merge_group` plans, with `linuxFast` kept for pull requests.
  Red-first in `ci-shards.test.ts`: a queue plan uses the queue profile.
- [ ] **8.3 Measure** ten queue runs against spec §10's 18 minutes on a quiet hour.

## Task 9: re-measure the hosted track

- [ ] Over the 60 merges after PR 8: last-enqueue to merge (median, p90), first-enqueue to merge (median, p90),
  `failed_checks` removals, verify duration, the time `main` stayed red per break, reverts opened and landed, and the
  runner wait by stage and UTC hour against task 0.1's baseline. Record them here beside spec §10's estimates. Record any
  estimate missed by more than 30% as a deviation with its cause.

- [ ] **The hosted remainder.** Write, in one paragraph: the median and busy-hour minutes a queue run spent waiting for
  runners, and the minutes the plan stage spent on hosted setup. These are what P5 compares the spot runners against (spec
  §15.10).

## Track B: spot runners on AWS

The design is spec §15, as revised on 2026-12-11 (spec §14, ruling 6, D-TBD-spot-runners): ephemeral Graviton spot
instances, one per job, in an AWS account that also runs other workloads, built with the maintained
`github-aws-runners/terraform-aws-github-runner` module. It replaces the fleet-box pool (#4742, closed). Its deviations:
D-9579, D-9580, D-9582 and D-9581 (still standing), and D-TBD-spot-runners, D-TBD-spot-budget-filter,
D-TBD-spot-no-sudo, D-TBD-spot-arm64 and D-TBD-spot-pickup.

### P1: the spot runners' code (no routing)

Files, all new: `deploy/ci-runners/` (the Terraform root: `main.tf`, `variables.tf`, `network.tf`, `iam.tf`,
`runners.tf`, `spot.tf`, `budget.tf`, `outputs.tf`, `versions.tf`, `backend.tf`, `.terraform.lock.hcl`,
`terraform.tfvars.example`, `fetch-lambdas.sh`, `README.md`; the image: `ami/runner.pkr.hcl`, `ami/provision.sh`; the
hook: `ami/job-policy.mjs`, `ami/job-started.sh`). Tests: `server/test/ci-runners-isolation.test.ts`,
`server/test/ci-runners-job-policy.test.ts`. The account-specific values (region, repository, alert addresses, the
state bucket and lock table) live in the operator's private directory, never in the tree.

- [x] **P1.1 `job-policy.mjs`.** Pure `mayRun({ event, ref, workflowRef, repository, expectedRepository, groupFromFork })`
  returns `{ ok, why }` and encodes spec §15.1's table; `decideHook` gathers the inputs, reading a merge group's pull
  request once through an injected reader and failing closed. The CLI has one arm, `hook`. Red-first, one case each:
  `pull_request`, `pull_request_target`, a push to another branch, a dispatch on a feature ref, a workflow file not on the
  list, a workflow ref of another ref or repository, another repository, no baked repository, a merge group with a
  fork's pull request or an unmeasured one, a merge group of another base, and `workflow_run` of a file other than
  `culprit.yml`. Each goes red when its clause is deleted (measured).
- [x] **P1.2 `job-started.sh`.** Unsets the test override and `exec`s the baked Node on the baked policy. The hook CLI is
  run with fixture environments: exit 0 for a push to `main`, 1 for a pull request, 1 with `GITHUB_EVENT_NAME` unset, 1
  with no baked repository, 2 for an unknown arm.
- [x] **P1.3 The Terraform root.** The module at one exact version, ephemeral with JIT config, arm64 spot over four
  Graviton types, `price-capacity-optimized`, a cap of 20 (validated at 40 or fewer), no warm runners, organisation
  runners in a group limited to the repository, the App from operator-created SSM parameters only, IMDSv2 with hop limit
  1, a security group with no ingress and egress to 443 and 80, its own VPC with no NAT, a permissions boundary on every
  role, the runner's own minimal role, the Spot service-linked role, every resource tagged `ci-runners`.
  `ci-runners-isolation.test.ts` pins each; red-first, and each mutation row (hop limit 2, on-demand, not ephemeral, an
  open port, a budget action at 150%, an alarm at 95%, a boundary statement turned to Allow, the image's hop limit, the
  job user's metadata rule removed, the tag renamed, the cap's bound removed) was measured red.
- [x] **P1.4 The budget.** 300 USD a month, mails at 80% actual and 100% forecast, and an action that attaches a deny of
  `RunInstances` and `CreateFleet` to the scale-up role at 100% actual. It measures spot usage by usage type, because
  the account cannot activate a cost-allocation tag (D-TBD-spot-budget-filter).
- [x] **P1.5 The image.** Ubuntu 24.04 arm64 from Canonical, the Packer plugin pinned, the runner and both Node versions
  by pinned sha256, tmux, jq, strace, python3, git and build tools, Chromium and its libraries in `/opt/ms-playwright`,
  a warm npm cache from the four lockfiles, the hook, an nftables rule that drops the job user's traffic to the metadata
  service, no sudo and no docker for that user, IMDSv2 required on the image, an encrypted root volume. The module's own
  start script, from the module directory `terraform init` downloaded, so it is the pinned version's.
- [x] **P1.6 The read-only plan and `packer validate`** (2026-12-11, against the account, local backend): the network,
  boundary and budget first (19 to add), then the whole stack previewed against Canonical's public image (71 to add),
  0 to change and 0 to destroy in both. `packer validate` passes.
- [ ] **P1.7 `ci-pool-canary.yml`.** `workflow_dispatch` only, on `runs-on: ccrc-spot`. Its steps assert the isolation
  from inside: `id -u` is not 0; `sudo -n true` fails; a request to the metadata service fails within 3 seconds; a TCP
  connect to a port other than 80 and 443 fails; `github.com:443` connects; `/opt/ccrc-ci/job-policy.mjs` is not
  writable. It then runs `node-floor.test.ts` as a smoke test. The pin checks it has no other trigger. (A pull request of
  its own, beside P3.)

### P3: route the queue and the bisect to spot runners, behind `CI_POOL_EVENTS` (default `[]`)

Files: `.github/workflows/ci.yml`, `.github/workflows/culprit.yml`, `.github/ci/select.mjs` (the `weight` output),
`.github/ci/shellcheck-install.sh` and `server/test/shellcheck-baseline.json` (an aarch64 build and digest),
`server/test/ci-runner-pin.test.ts`, `server/test/ci-pool-routing.test.ts` (new).

- [ ] **P3.1 The expression.** Spec §15.8's `runs-on` (label `ccrc-spot`) goes on every job that runs under
  `merge_group`: `select`, `deps`, `fast-plan`, `server-shard`, `server-typecheck`, `server`, `test`, `pwa-shard`,
  `pwa-static`, `pwa`, `build-pwa`, `browser-pwa` and `node-floor`. It also goes on `culprit.yml`'s `bisect`. Jobs
  without a `select` need leave out the `weight` term. `select` answers `weight=full` only for a merge-queue group that
  runs the full suite (infrastructure), so such a group stays hosted; a dispatch the operator routes to spot (P2's full
  run) runs there whole. With `CI_POOL_EVENTS` unset, the expression gives `ubuntu-24.04` for every job: red-first, a
  test evaluates the expression with no variable and expects `ubuntu-24.04` for every event. `ledger-guard`,
  `storybook-a11y`, `macos`, `macos-probe`, `trace-shard`, `map-build`, `times-build`, `full-suite`, the perf legs and
  every job of the release workflows keep `ubuntu-24.04`. `ci-pool-routing.test.ts` checks that every `runs-on:` under
  `.github/workflows/` is exactly `ubuntu-24.04`, a macOS label, or the one expression (or its weight-less form), and
  that the expression excludes `pull_request` and reads `vars.CI_POOL_EVENTS`. It also checks that no job that can run
  on `pull_request` alone (`ledger-guard`) uses it, and that no release workflow uses it. `ci-runner-pin.test.ts`'s
  count of `ubuntu-24.04` pins counts the expression's fallback too. Red-first: a job with a bare `runs-on: ccrc-spot`
  reds.
- [ ] **P3.2 No sudo on the image** (D-TBD-spot-no-sudo). The browser job's `playwright install-deps chromium` step
  skips when `CCRC_RUNNER_IMAGE` is set (the image's `.env` sets it; Chromium and its libraries are in the image).
  `server-deps` needs no change: it runs apt only for a missing binary, and the image has them all. Red-first: a pin that
  the step carries the condition.
- [ ] **P3.3 arm64** (D-TBD-spot-arm64). `shellcheck-install.sh` picks `linux.aarch64` on `RUNNER_ARCH=ARM64`, with its
  own pinned digest in `shellcheck-baseline.json`. Any other test that is red only on arm64 in P2.7's run gets its own
  pull request.
- [ ] **P3.4 The docs, in the same pull request.** In `CLAUDE.md`, add one sentence to "What CI runs": a merge-queue
  run's jobs and the culprit's bisect run on ephemeral spot runners on AWS when `vars.CI_POOL_EVENTS` names their event
  (`[]`, the default, keeps everything hosted), and a pull request's job is refused there before its first step (spec
  §15.1). In the SAFETY section, add: `deploy/ci-runners/` is applied, rebuilt and destroyed by the operator only, from
  their own shell, never by a session, and no session reads the runners' SSM parameters.

### P2: the operator session (apply, check, switch on)

Presented to the operator once P1 and P3 have merged, as one session with the exact commands in
`deploy/ci-runners/README.md`. Before it, the orchestrator opens the negative-test pull request: a draft from a
throwaway branch whose only change is a workflow job with `runs-on: ccrc-spot`. In the session:

- [ ] **P2.1** README steps 1 and 2: the runner group and the App.
- [ ] **P2.2** README steps 3 and 4: the state bucket, then the network, the boundary and the budget.
- [ ] **P2.3** README step 5: the App's three SSM parameters, by the operator only.
- [ ] **P2.4** README steps 6 and 7: the image, the runners, the webhook.
- [ ] **P2.5 The canary.** `ci-pool-canary.yml`, which must come back green. If it is red, stop everything and fix it in
  a pull request.
- [ ] **P2.6 The negative test.** The throwaway pull request's job starts an instance whose hook prints
  `refused: event pull_request` and fails the job before its first step; the instance terminates. The orchestrator
  closes the pull request and deletes its branch afterwards.
- [ ] **P2.7 One full run on spot.** `CI_POOL_EVENTS=["workflow_dispatch"]` for one dispatched full run on `main`
  (about 45 minutes, about 0.85 USD). If it is green, go to P2.8. If not, set `[]` and stop: each test that is red only
  on spot gets its own pull request, and P2.7 and P2.8 run again later as two commands. Record the measured pickup per
  stage (D-TBD-spot-pickup).
- [ ] **P2.8** O6, the switch: `CI_POOL_EVENTS=["merge_group","workflow_run"]`. The orchestrator then watches the first
  ten queue runs, the scale-up function's log and the month's spend, and reports. The way back is `[]`.

### P4: spot-only optimisations

- [ ] **P4.1 A monthly image rebuild reminder.** The runner's self-update is off, and GitHub stops sending jobs to a
  runner 30 days behind its release: a scheduled workflow opens an issue when the newest `actions/runner` release is
  more than 21 days newer than the image's (its tag `ci-runners:runner`).
- [ ] **P4.2 Volume initialisation.** Measure the first-read cost of the warm npm cache on a fresh volume; if it is more
  than 20 seconds a job, set the launch template's volume initialisation rate.
- [ ] **P4.3 One plan job on spot.** With PR 8 landed, the single `plan` job saves two cold pickups (spec §15.10).

### P5: re-measure with spot runners

- [ ] Over the 60 merges after P4, take task 9's numbers again with the spot runners switched on, plus the measured
  pickup per stage, spot interruptions and the month's spend. Record them beside spec §10's spot columns. Record any
  estimate missed by more than 30% as a deviation with its cause.

## Operator steps (exact commands)

Run these from a shell of your own, never from a session. Replace `<org>`, `<owner>/<repo>` and `<fleet-box>` with your
values. None of the values goes into the repository. There are two moments: O5 for track A, and the one operator
session for track B.

### Track A: O5, before PR 5

**O5, the auto-revert App, its environment and its variables** (the one operator step; approved 2026-12-10). In the
organisation's settings, go to Developer settings, then GitHub Apps, then New GitHub App: name `auto-revert` (any free
name), untick Webhook → Active, "Only on this account", with repository permissions **Contents: Read and write**, **Pull requests: Read and write**, **Issues: Read and write**
and **Metadata: Read-only**, and no organisation permission. Create it, note the App ID and generate a private key (a `.pem` download). Install it
on this repository alone. Then:
```
gh api -X PUT repos/<owner>/<repo>/environments/auto-revert \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/<owner>/<repo>/environments/auto-revert/deployment-branch-policies -f name=main
gh secret set AUTO_REVERT_APP_KEY --env auto-revert --repo <owner>/<repo> < <path to the auto-revert .pem>
gh variable set AUTO_REVERT_APP_ID --repo <owner>/<repo> --body <app id>
gh variable set AUTO_REVERT --repo <owner>/<repo> --body off
```
`AUTO_REVERT` becomes `on` at task 5.3. Delete the downloaded `.pem` afterwards, or keep it in your password manager.

### Track B: the operator session (P2), once P1 and P3 have merged

The exact commands are `deploy/ci-runners/README.md`'s "Operator steps", in order: the runner group, the App, the state
bucket, the network and budget, the App's three SSM parameters (the key goes from the `.pem` into SSM through a file
only the operator can read, never through a command line, a Terraform value or a session), the image, the runners and
the webhook. Then, from the operator's shell:

**Canary and the negative test.**
```
gh workflow run ci-pool-canary.yml --repo <owner>/<repo> --ref main
gh run watch --repo <owner>/<repo> $(gh run list --repo <owner>/<repo> --workflow ci-pool-canary.yml --limit 1 --json databaseId --jq '.[0].databaseId')
```

**One full run on spot, then O6, the switch.**
```
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '["workflow_dispatch"]'
gh workflow run ci.yml --repo <owner>/<repo> --ref main -f mode=full
gh run watch --repo <owner>/<repo> $(gh run list --repo <owner>/<repo> --workflow ci.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId')
# green:
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '["merge_group","workflow_run"]'
# red, or any time later, the way back:
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '[]'
```

There is no registration-token fallback: a JIT runner needs a registration per job (spec §15.3).

## Deviations found

These numbers are not issued yet. The allocator (`POST /api/ledger/deviations`) mints them, and `dtbd.test.ts` keeps this
pull request red until each placeholder is replaced.

- **D-9574** (`queue-scoped`): the operator's ruling of 2026-12-10 reverses 2026-10-25's "the queue runs
  every test", and 2026-11-02's browser exception (D-7870) becomes moot. `QUEUE_SKIPPABLE` and `QUEUE_DOCS_ONLY` are
  retired, and `queueScope` gives the pull request's scope. Recorded so the `ci-merge-queue` pins that are reversed in
  PR 7 cite it.
- **D-9575** (`revert-app-secret`): the first `secrets.` reference in this repository's workflows,
  needed because a pull request opened with `GITHUB_TOKEN` starts no `pull_request` run. It is confined to one job in an
  environment limited to `main`, and pinned as the only one. **Approved by the operator on 2026-12-10**, with the small
  GitHub App (O5).
- **D-9576** (`release-after-verify`): `release-main` moves from `push` to `workflow_run` gated on
  `post-merge verify`. A `dev` prerelease arrives about 25 to 45 minutes after a merge, one per verified batch, where
  `release-main.yml`'s header said one per merge within about a minute (spec 2026-09-18 §2, decision 4). **Accepted on
  2026-12-10** (orchestrator, under the operator's "keep it simple"): fleet updates are operator taps, and `stable`
  already needs a verified head.
- **D-9577** (`inherited-failure`): a second judgment beside the shard's verdict, legitimately
  different because it measures another tree (the queue's base). It excuses only a failure that tree reproduces.
- **D-9578** (`push-verify-mode`): `decideMode`'s `push → refresh` row, which no trigger reached, becomes
  `push → verify`.
- **D-9579** (`pool-app-key`): the operator asked for the registration token's step. A one-job runner needs a
  registration for every job, so the pool's secret is a GitHub App key limited to "Self-hosted runners", placed by the
  operator in the session (O3). The registration token remains as the fallback (O3-fallback).
- **D-9580** (`fork-groups-hosted`): a merge group that holds a fork's pull request is never minted a
  pool runner, so its jobs wait. The fork's change lands from a branch of this repository. GitHub's Team plan has no
  documented "Selected workflows" control to rely on instead (spec §15.1).
- **D-9582** (`pool-workflow-run`): decision 3 lists `merge_group`, `push`, `schedule` and
  `workflow_dispatch` for the pool. The culprit's bisect is a `workflow_run` job of `culprit.yml`, which runs `main`'s
  own definition, and it may use the pool too: it is light and it decides how long `main` stays red (spec §15.1).
- **D-9581** (`verify-on-hosted`): decision 3 allows the pool for `push`. The full post-merge suite stays
  on hosted runners, at about 31 vCPU-hours a run (spec §15.7). Ruled on 2026-12-10 (orchestrator, under the operator's
  "keep it simple"). `CI_POOL_EVENTS` would move `push` to the pool with one edit.
- **D-TBD-spot-runners** (`spot-runners`): the operator's decision of 2026-12-11 moves track B from the fleet box to
  ephemeral Graviton spot instances on AWS, one per job, no warm runners, in an existing account isolated by its own VPC,
  a security group with no ingress, IMDSv2 with a hop limit of 1, a minimal instance role and a permissions boundary on
  every role, with a 300 USD monthly ceiling (spec §14, ruling 6; §15). Decision 3's trust rule stands; its "on the fleet
  box" does not. The fleet-box pool (#4742) is closed, and P1 to P5 are rewritten for AWS.
- **D-TBD-spot-budget-filter** (`spot-budget-filter`): the ceiling's budget measures spot usage of the runner types by
  usage type, not the `ci-runners` tag the operator asked every resource to carry, because the account is a member of an
  organisation and cannot activate a cost-allocation tag (measured 2026-12-11). The tag is still on every resource; the
  small fixed costs, about a tenth, sit outside the budget's filter (spec §15.6).
- **D-TBD-spot-no-sudo** (`spot-no-sudo`): the job user has no sudo, unlike a hosted runner's, so no step can lift the
  metadata block and borrow the instance role. The browser job's `playwright install-deps` step must skip on the image
  (P3.2).
- **D-TBD-spot-arm64** (`spot-arm64`): the runners are arm64 where the hosted image is x64. `shellcheck-install.sh`
  downloads an x86_64 build today (P3.3); P2.7's full run on spot finds any other difference before the switch.
- **D-TBD-spot-pickup** (`spot-pickup`): with nothing kept warm, every stage of a queue run pays a cold pickup of about 1
  to 1.5 minutes, so spec §10's spot median is about 10 to 14 minutes, not the fleet-box pool's 6 to 9. An estimate
  until P2.7 measures it.
