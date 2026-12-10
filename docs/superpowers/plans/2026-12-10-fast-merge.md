# Fast merge: implementation plan

**Plan** · 2026-12-10 · Spec: `docs/superpowers/specs/2026-12-10-fast-merge-design.md` · Status: ruled 2026-12-10 (both tracks built now, auto-revert approved)

**Goal.** Cut last-enqueue-to-merge from a median of 36 minutes to about 6 to 9, and the tail by about 90% (spec §10), in
two parallel tracks. **Track A, hosted**, pays off first and on its own: the queue runs a scoped check; the full suite runs
after the merge, with automatic culprit-finding and a revert; only verified heads are released; flakes are retried once
or quarantined. That alone gives a median of about 18 to 22 minutes. **Track B, the pool**, builds warm self-hosted
runners on the fleet box. They take the queue and the bisect behind one variable, `CI_POOL_EVENTS`, which stays `[]`
until the operator's one session switches it on. The spec has the design, the arithmetic and the risks. This plan has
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
- Nothing here names a host, an address, a login or a private repository. Box-specific values are read on the box at
  install time.
- **Never** run a destructive `ccd` verb, touch `claude-session@*`, tmux, `~/.cc-sessions` or `~/.cc-limits`, or read a
  secret file. The only acts on the fleet box are in the operator session (P2), operator-run, or by the orchestrator
  with the operator's go-ahead for that act.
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
| 9 | Re-measure the hosted track | the 60-merge window; runner wait by stage and hour, before the pool is switched on | no | 8 |

**Track B, the pool**, built at the same time. It needs nothing from track A to merge, because its routing is inert at
`[]`. Its switch (P2's last step) pays off once PR 7 has landed: before that, a full queue run stays hosted (P3.1's
`weight` term).

| # | Pull request | What it changes | Operator | Depends on |
|---|---|---|---|---|
| P1 | The pool's code | `.github/ci/runner/` (policy, controller, hook, slot, units, image, nftables, installer, doctor), `ci-pool-canary.yml` | no (code only) | none |
| P3 | Routing behind `CI_POOL_EVENTS` (default `[]`) | the `runs-on` expression on the queue's jobs and the bisect; `select`'s `weight` output | no (inert until set) | P1 (the canary workflow), and PR 4 for the bisect |
| P2 | **The operator session**: install and switch on | O1 to O4, the canary, the negative test, one full run in containers, O6 | **yes**: one session, presented once P1 and P3 have merged | P1, P3 |
| P4 | Pool-only optimisations | the host-local dependency cache, a reference clone | no | P2 |
| P5 | Re-measure with the pool | the 60-merge window again, against task 9 | no | P4, 9 |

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

- [x] **1.1 The reporter records state.** `file-times-reporter.mjs` adds `state: 'pass'|'fail'|'skip'` per file, from
  `testModule.state()`. Older readers ignore the new field, and `durationsFromVitestJson` is unchanged. Red first: a
  test feeds a failing module to the reporter and expects `state: 'fail'` (red before the field exists).
- [x] **1.2 `retry.mjs`.** Pure exports:
  - `mayRetry(event)`: true for `merge_group`, `push`, `schedule` and `workflow_dispatch`, and false for `pull_request` and
    anything unknown.
  - `retryPlan({ results, quarantine, today })`: returns `{ retry: string[], quarantined: string[], refuse: string | null }`.
    It holds the cap (more than 10 failed files, or more than a quarter of the shard's files, means `refuse`, with no retry),
    and leaves out quarantined files, which are reported and never block. An expired entry counts as not quarantined.
  - `retryVerdict({ firstFailed, retryResults })`: `green-with-flakes` or `red`.

  The CLI reads the reporter's file and writes `retry=<files>` and the flake list to `$GITHUB_OUTPUT`, plus a summary.
  Red-first cases: `pull_request` never retries (red when `mayRetry` returns true for it); the cap refuses at 11 files; an
  expired quarantine entry blocks again.
- [x] **1.3 `quarantine.json`.** Its shape is `[{ file, test?, issue: "#n", added: "YYYY-MM-DD", expires: "YYYY-MM-DD",
  reason }]`. `ci-quarantine.test.ts` checks that every file exists, the issue is `#<digits>`, `expires` is no more than
  14 days after `added`, there are at most 10 entries, and nothing is duplicated. Red-first: a 15-day entry, a missing
  file and an 11th entry each red. Seed it with the two measured flakes, pwa `test/instrument-shell.test.tsx`
  ("every route says where you are") and server `test/ccrc-account-auth-start.test.ts` (the code relay; confirm the file
  name from task 0.3), after filing a public issue for each that describes the failure in neutral terms.
- [x] **1.4 The shard steps.** In `server-shard`, `pwa-shard` and `browser-pwa`, the Test step runs non-quarantined files
  and writes the reporter's file. A `Retry failed files once` step runs when the Test step failed and `retry.mjs` allows a
  retry; it runs `vitest run <files> --maxWorkers=1 --no-file-parallelism`. Quarantined files run in a
  `continue-on-error: true` step. An `Upload flakes` step uploads `flakes-<job>-<shard>`. The job's result is the retry
  verdict. `ci-pipeline.test.ts` pins that each of the three jobs carries the retry step, guarded on the event list from
  `retry.mjs` (one spelling), and that the quarantine step is the only `continue-on-error` in a shard. Red-first: delete
  the retry step's event guard and the pin reds.
- [x] **1.5 The ledger reads the flake artifacts.** `flake-ledger.mjs` gains `--artifacts` (the `flakes-*` of a run) as a
  second source of rows with `signatureSource: 'retry'`. Red-first: a fixture artifact gives one row.
- **Built (PR 1), where this plan was silent.** The Test step records vitest's exit (`exit=<rc>`) and fails nothing;
  `Plan the retry` (`retry.mjs plan`) is the shard's verdict and is red at once on a pull request, past the cap, or on a
  non-zero exit with no failed file recorded. `Judge the retry` runs whenever the plan asked for a retry, so a retry step
  that did not run is red. A quarantine entry holds through its `expires` day; its `test` names the case for the reader
  and the whole file is quarantined. Quarantine `file`s are repo-relative; a `pwa/browser/` file is the browser leg's.
  The server shards' retry and quarantined steps carry `QUEUE_BASE` too (the growth check measures against the same
  parent), so `ci-merge-queue.test.ts` pins it on the three vitest steps, and allows the retry guard's line once in
  each test shard. A quarantined file's time is not in that shard's `times.json`. Artifacts are
  `flakes-server-shard-<n>`, `flakes-pwa-shard-<n>` and `flakes-browser-pwa-<n>`, kept 14 days. The quarantine holds
  pwa `test/instrument-shell.test.tsx` (#4622); the server code-relay flake has no public issue yet, so it is not listed.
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
  runners, and the minutes the plan stage spent on hosted setup. These are what P5 compares the pool against (spec
  §15.10).

## Track B: the CI pool

The design is spec §15. Its deviations: D-TBD-pool-app-key, D-TBD-fork-groups-hosted, D-TBD-pool-workflow-run, and
D-TBD-verify-on-hosted.

### P1: the pool's code (no routing)

Files, all new: `.github/ci/runner/Containerfile`, `.github/ci/runner/pool-policy.mjs`, `.github/ci/runner/pool-ctl.mjs`,
`.github/ci/runner/job-started.sh`, `.github/ci/runner/slot.sh`, `.github/ci/runner/systemd/` (`ccrc-ci.slice`,
`ccrc-ci-ctl.service`, `ccrc-ci-slot@.service`, `ccrc-ci-image.service` and `.timer`, `ccrc-ci-doctor.service` and
`.timer`), `.github/ci/runner/nftables.conf`, `.github/ci/runner/install.sh`, `.github/ci/runner/preflight.mjs`,
`.github/ci/runner/doctor.sh`, `.github/workflows/ci-pool-canary.yml`. Tests: `server/test/ci-pool-policy.test.ts`,
`ci-pool-hook.test.ts`, `ci-pool-units.test.ts`, `ci-pool-preflight.test.ts`, `ci-pool-canary.test.ts`.

- [ ] **P1.1 `pool-policy.mjs`.** Pure `mayRun({ event, ref, workflowRef, repoId, expectedRepoId, groupPrsFromThisRepo })`
  returns `{ ok, why }` and encodes spec §15.1's table. The CLI has two arms: `ctl`, which the controller calls with the
  API's fields, and `hook`, which reads `GITHUB_*` and `GITHUB_EVENT_PATH`. Red-first, one case each: `pull_request`,
  `pull_request_target`, `push` to another branch, `workflow_dispatch` on a feature ref, a workflow file not on the list,
  another repository id, a merge group with a fork's pull request, and `workflow_run` of a file other than `culprit.yml`.
  Every one is refused, and each case goes red when its clause is deleted.
- [ ] **P1.2 `job-started.sh`.** Six lines: `exec node /opt/ccrc-ci/pool-policy.mjs hook`. Its absolute paths are baked
  into the image. `ci-pool-hook.test.ts` runs it with fixture environments and event payloads: exit 0 for each allowed
  row, exit 1 for each refused row, and exit 1 when `GITHUB_EVENT_NAME` is unset.
- [ ] **P1.3 `pool-ctl.mjs`.** A loop every 10 seconds. It signs the App JWT, gets an installation token, lists the queued
  runs and their queued jobs labelled `ccrc-ci`, and calls `mayRun`, the free-slot count and the pressure gate (pure:
  `mayMint({ free, busy, k, psiSomeAvg10, waitedS })`). Then it calls `generate-jitconfig` and writes
  `/run/ccrc-ci/slot-<n>/jit` with mode 0640, group `ccrc-ci`. It logs every refusal once a job. Past 20 refusals an hour
  it stops minting for any job it has not checked, which it already does not do. The CLI stays thin, and the pure parts
  are unit-tested with recorded API fixtures that are anonymised: ids only, no names.
- [ ] **P1.4 `slot.sh` and the units.** `ccrc-ci-slot@.service` (`User=ccrc-ci`, `Slice=ccrc-ci.slice`,
  `Restart=always`, `Nice=10`) waits for its `jit` file. It reads the file into memory, deletes it, and runs `podman run
  --rm --pull=never --user runner --cap-drop=ALL --security-opt=no-new-privileges --read-only --tmpfs /tmp:size=4g
  --cpus=2 --memory=8g --memory-swap=8g --pids-limit=4096 --network=pasta:--no-map-gw -v
  /var/lib/ccrc-ci/jobs/<id>:/work:rw ccrc-ci-runner:current /opt/actions-runner/run.sh --jitconfig "$JIT"`. Afterwards it
  removes the job directory. `ccrc-ci.slice` sets `CPUWeight=20`, `CPUQuota=<50% of cores>`, `MemoryHigh=<30%>`,
  `MemoryMax=<35%>`, `IOWeight=20` and `TasksMax=16384`; `install.sh` writes the measured values. `ci-pool-units.test.ts`
  pins that every unit names `User=ccrc-ci` or `User=ccrc-ci-ctl` and `Slice=ccrc-ci.slice`, that no unit or script names
  `claude-session`, `tmux`, `.cc-sessions`, `.cc-limits`, `.cc-secrets` or `/home/`, that the slice carries all six
  limits, and that the `podman run` line carries every isolation flag above. Red-first: remove `--cap-drop=ALL` and the
  pin reds.
- [ ] **P1.5 The Containerfile.** `FROM ubuntu:24.04@sha256:<digest>`. It holds the apt list that `server-deps` installs,
  read from that action's one list at build time and not copied by hand. It holds Node 22 and 22.16.0 in
  `/opt/hostedtoolcache`, the Actions runner at a pinned version with its sha256 checked, the user `runner` (uid 1000),
  `/opt/ccrc-ci/` (`pool-policy.mjs`, `job-started.sh`) and `ENV ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/ccrc-ci/job-started.sh`.
  `ci-pool-canary.test.ts` pins the digest form, the checksum step and the hook's `ENV`.
- [ ] **P1.6 `nftables.conf`.** A table `ccrc_ci` with an output chain that matches `meta skuid "ccrc-ci"` and drops
  traffic to the RFC 1918 ranges, the RFC 6598 shared address space, the RFC 3927 link-local range, the loopback range except DNS, and `@box_addrs`, a set
  `install.sh` fills from the box's own addresses at install time. The pin checks each range is present.
- [ ] **P1.7 `preflight.mjs` and `install.sh`.** `preflight.mjs` holds a pure `refusals({ readable, users, cgroup,
  podman, subuid })` with inputs the installer measured. `install.sh --check` measures and prints, and changes nothing.
  `install.sh --slots K` creates the users (`useradd --system --shell /usr/sbin/nologin`) and their subuid ranges, the
  directories, `/etc/ccrc-ci/` (0750, root:ccrc-ci-ctl), the units, the nftables table and the image. It enables the
  slice, the controller and K slots, and refuses at the first refusal. It reads the fleet's paths on the box at run time
  (the invoking operator's `$HOME`, `~/.ccrc`, `~/.cc-sessions`, `~/.cc-secrets`, `~/.cc-limits`, and every account home
  that `ccrc account roster` prints) and checks each with `sudo -u ccrc-ci test -r`. Red-first in
  `ci-pool-preflight.test.ts`: a readable path refuses, cgroup v1 refuses, and no subuid range refuses.
- [ ] **P1.8 `doctor.sh`** (daily, and on demand). It repeats the readability checks, reports the free and busy slots,
  the image's age, the controller's last mint and the refusals in the last day, and exits non-zero on a readable fleet
  path. It prints to the journal only.
- [ ] **P1.9 `ci-pool-canary.yml`.** `workflow_dispatch` only, on `runs-on: ccrc-ci`. Its steps assert the isolation
  from inside: `id -u` is not 0; `/home` holds no fleet user; `/proc/1` is the container's init; a TCP connect to each
  private range's gateway and to the host's own address fails within 3 seconds; `github.com:443` connects;
  `capsh --print` shows no capabilities; a write outside `/work` and `/tmp` fails. It then runs `node-floor.test.ts` as a
  smoke test. The pin checks it has no other trigger.

### P3: route the queue and the bisect to the pool, behind `CI_POOL_EVENTS` (default `[]`)

Files: `.github/workflows/ci.yml`, `.github/workflows/culprit.yml`, `.github/ci/select.mjs` (the `weight` output),
`server/test/ci-runner-pin.test.ts`, `server/test/ci-pool-routing.test.ts` (new).

- [ ] **P3.1 The expression.** Spec §15.8's `runs-on` goes on every job that runs under `merge_group`: `select`, `deps`,
  `fast-plan`, `server-shard`, `server-typecheck`, `server`, `test`, `pwa-shard`, `pwa-static`, `pwa`, `build-pwa`,
  `browser-pwa` and `node-floor`. It also goes on `culprit.yml`'s `bisect`. Jobs without a `select` need leave out the
  `weight` term. `select` answers `weight=full` only for a merge-queue group that runs the full suite (infrastructure),
  so such a group stays hosted; a dispatch the operator routes to the pool (P2's full run) runs there whole. With
  `CI_POOL_EVENTS` unset, the expression gives `ubuntu-24.04` for every job: red-first, a test evaluates the expression
  with no variable and expects `ubuntu-24.04` for every event. `ledger-guard`, `storybook-a11y`, `macos`, `macos-probe`, `trace-shard`, `map-build`, `times-build`,
  `full-suite`, the perf legs and every job of the release workflows keep `ubuntu-24.04`.
  `ci-pool-routing.test.ts` checks that every `runs-on:` under `.github/workflows/` is exactly `ubuntu-24.04`, a macOS
  label, or the one expression (or its weight-less form), and that the expression excludes `pull_request` and reads
  `vars.CI_POOL_EVENTS`. It also checks that no job that can run on `pull_request` alone (`ledger-guard`) uses it, and
  that no release workflow uses it. `ci-runner-pin.test.ts`'s count of `ubuntu-24.04` pins counts the expression's
  fallback too. Red-first: a job with a bare `runs-on: ccrc-ci` reds.
- [ ] **P3.2 The docs, in the same pull request.** In `CLAUDE.md`, add one sentence to "What CI runs": a merge-queue
  run's jobs and the culprit's bisect run on the CI pool on the fleet box when `vars.CI_POOL_EVENTS` names their event
  (`[]`, the default, keeps everything hosted), and a pull request never reaches it (spec §15.1). In the SAFETY section,
  add: the `ccrc-ci*` users, units and slice on the fleet box are the CI pool's, installed and stopped by the operator
  (`install.sh`, `systemctl disable --now …`), never by a session, and no session reads `/etc/ccrc-ci/`. Add the same
  facts to the manual's two-box topology paragraph in neutral terms.

### P2: the operator session (install, check, switch on)

Presented to the operator once P1 and P3 have merged, as one session with the exact commands under "The operator
session" below. Before it, the orchestrator opens the negative-test pull request: a draft from a throwaway branch whose
only change is a workflow job with `runs-on: ccrc-ci`. In the session:

- [ ] **P2.1** O1, measure the box: go or no-go, and K.
- [ ] **P2.2** O2, the runner group.
- [ ] **P2.3** O4, the install (`--check`, then `--slots K`). This creates the users O3 needs.
- [ ] **P2.4** O3, the `ci-pool` App and its key.
- [ ] **P2.5 The canary.** `ci-pool-canary.yml`, which must come back green. If it is red, stop everything and fix it in
  a pull request.
- [ ] **P2.6 The negative test.** The controller's journal shows `refused: event pull_request` for the throwaway pull
  request's job, which stays queued. The orchestrator closes it and deletes its branch afterwards.
- [ ] **P2.7 One full run in containers.** `CI_POOL_EVENTS=["workflow_dispatch"]` for one dispatched full run on `main`
  (about 45 minutes). If it is green, go to P2.8. If not, set `[]` and stop: each test that is red only in the container
  gets its own pull request, and P2.7 and P2.8 run again later as two commands.
- [ ] **P2.8** O6, the switch: `CI_POOL_EVENTS=["merge_group","workflow_run"]`. The orchestrator then watches the first
  ten queue runs and the box's CPU pressure (`ccrc-ci-doctor`), and reports. The way back is `[]`.

### P4: pool-only optimisations

- [ ] **P4.1 The host-local dependency cache.** `ccrc-ci-deps.service` runs only on a `push` that is green on `main`, so
  only verified trees are cached. As `ccrc-ci`, in a container, it fills `/var/lib/ccrc-ci/deps/<lockfile-key>/` with the
  four `node_modules` trees, and every job mounts it read-only. `server-deps` checks for it before the Actions cache. The
  pin: the mount is `:ro` in `slot.sh`, and the filler's unit is triggered only by the controller after a green verify.
- [ ] **P4.2 A reference clone.** `/var/lib/ccrc-ci/git/` is a bare mirror fetched by the controller every 5 minutes and
  mounted read-only. Checkout uses `--reference`.

### P5: re-measure with the pool

- [ ] Over the 60 merges after P4, take task 9's numbers again with the pool switched on, plus the box's CPU pressure in
  queue hours against quiet hours. Record them beside spec §10's pool columns. Record any estimate missed by more than
  30% as a deviation with its cause.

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

About an hour and a half, most of it waiting on P2.7's run. In order:

**O1, measure the box (read-only).**
```
nproc; free -g | sed -n 2p; cat /proc/pressure/cpu /proc/pressure/memory
stat -fc %T /sys/fs/cgroup; systemctl --version | head -1
podman --version 2>/dev/null || echo 'no podman'; grep -c . /etc/subuid; sysctl kernel.unprivileged_userns_clone 2>/dev/null
uptime
```
From these, K = min(12, ⌊0.5 × nproc / 2⌋, ⌊0.35 × RAM GB / 8⌋) (spec §15.6). Record K and the caps in the operator's
gitignored reference file, not in the tree. Go or no-go: cgroup v2 (`cgroup2fs`), systemd ≥ 247, and either Podman ≥ 4.4
or the operator's consent to install it. If K < 4, re-read spec §10 at K: the median rises by about 1 to 2 minutes.

**O2, the runner group.**

```
gh auth refresh -h github.com -s admin:org
REPO_ID=$(gh api repos/<owner>/<repo> --jq .id)
gh api -X POST orgs/<org>/actions/runner-groups -f name=ccrc-ci -f visibility=selected \
  -F allows_public_repositories=true -F "selected_repository_ids[]=$REPO_ID" --jq .id
```
Keep the printed group id for O3. Check, in the organisation's Actions settings, that fork pull-request workflows still
"Require approval for all external contributors".

**O4, install the pool.** It comes before O3 because it creates the users that O3's key belongs to.

```
ssh <fleet-box>
sudo git clone --filter=blob:none https://github.com/<owner>/<repo> /opt/ccrc-ci-src
sudo git -C /opt/ccrc-ci-src checkout <the merge sha of P1>
sudo bash /opt/ccrc-ci-src/.github/ci/runner/install.sh --check        # measures, changes nothing
sudo bash /opt/ccrc-ci-src/.github/ci/runner/install.sh --slots <K from O1>
```
The clone is root's, so no session can change the script between the clone and the run. Stop everything with
`sudo systemctl disable --now ccrc-ci-ctl.service 'ccrc-ci-slot@*' ccrc-ci.slice`.

**O3, the `ci-pool` App and its key.** In the organisation's settings, go to Developer settings, then GitHub Apps, then
New GitHub App:
- Name `ci-pool` (any free name).
- Untick Webhook → Active.
- Organisation permission **Self-hosted runners: Read and write**.
- Repository permissions **Actions: Read-only**, **Pull requests: Read-only**, **Metadata: Read-only**.
- "Only on this account".

Create it, and note the App ID. Generate a private key, which downloads a `.pem`. Install the App on the organisation,
choose "Only select repositories" and pick this repository. Note the installation id, the number at the end of the
installation page's URL. On the fleet box, after O4 has created the users:
```
ssh <fleet-box>
sudo install -o ccrc-ci-ctl -g ccrc-ci-ctl -m 0400 /dev/stdin /etc/ccrc-ci/app.pem
#   paste the whole .pem, then press Ctrl-D; it never touches a file your sessions can read
sudo tee /etc/ccrc-ci/pool.env >/dev/null <<'EOF'
CI_POOL_ORG=<org>
CI_POOL_REPO=<owner>/<repo>
CI_POOL_APP_ID=<app id>
CI_POOL_INSTALLATION_ID=<installation id>
CI_POOL_RUNNER_GROUP_ID=<group id from O2>
EOF
sudo systemctl restart ccrc-ci-ctl.service
```
Then delete the downloaded `.pem` from your machine, or keep it in your password manager.

**Canary and the negative test.**
```
gh workflow run ci-pool-canary.yml --repo <owner>/<repo> --ref main
gh run watch --repo <owner>/<repo> $(gh run list --repo <owner>/<repo> --workflow ci-pool-canary.yml --limit 1 --json databaseId --jq '.[0].databaseId')
ssh <fleet-box> 'sudo journalctl -u ccrc-ci-ctl.service --since -30min | grep refused'    # expect: refused: event pull_request
```

**One full run in containers, then O6, the switch.**
```
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '["workflow_dispatch"]'
gh workflow run ci.yml --repo <owner>/<repo> --ref main -f mode=full
gh run watch --repo <owner>/<repo> $(gh run list --repo <owner>/<repo> --workflow ci.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId')
# green:
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '["merge_group","workflow_run"]'
# red, or any time later, the way back:
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '[]'
```

**O3-fallback, a registration token instead of an App** (weaker: persistent runners whose credentials sit inside the
job's container, spec §15.3). For each slot n:
```
ssh <fleet-box>
TOKEN=$(gh api -X POST orgs/<org>/actions/runners/registration-token --jq .token)
sudo -u ccrc-ci /var/lib/ccrc-ci/runner/config.sh --url https://github.com/<org> --token "$TOKEN" \
  --name ccrc-ci-<n> --runnergroup ccrc-ci --labels ccrc-ci --no-default-labels \
  --work /var/lib/ccrc-ci/jobs --unattended --disableupdate
unset TOKEN
```
The token is visible in the process list for the seconds `config.sh` runs. It expires within the hour.

## Deviations found

These numbers are not issued yet. The allocator (`POST /api/ledger/deviations`) mints them, and `dtbd.test.ts` keeps this
pull request red until each placeholder is replaced.

- **D-TBD-queue-scoped** (`queue-scoped`): the operator's ruling of 2026-12-10 reverses 2026-10-25's "the queue runs
  every test", and 2026-11-02's browser exception (D-7870) becomes moot. `QUEUE_SKIPPABLE` and `QUEUE_DOCS_ONLY` are
  retired, and `queueScope` gives the pull request's scope. Recorded so the `ci-merge-queue` pins that are reversed in
  PR 7 cite it.
- **D-TBD-revert-app-secret** (`revert-app-secret`): the first `secrets.` reference in this repository's workflows,
  needed because a pull request opened with `GITHUB_TOKEN` starts no `pull_request` run. It is confined to one job in an
  environment limited to `main`, and pinned as the only one. **Approved by the operator on 2026-12-10**, with the small
  GitHub App (O5).
- **D-TBD-release-after-verify** (`release-after-verify`): `release-main` moves from `push` to `workflow_run` gated on
  `post-merge verify`. A `dev` prerelease arrives about 25 to 45 minutes after a merge, one per verified batch, where
  `release-main.yml`'s header said one per merge within about a minute (spec 2026-09-18 §2, decision 4). **Accepted on
  2026-12-10** (orchestrator, under the operator's "keep it simple"): fleet updates are operator taps, and `stable`
  already needs a verified head.
- **D-TBD-inherited-failure** (`inherited-failure`): a second judgment beside the shard's verdict, legitimately
  different because it measures another tree (the queue's base). It excuses only a failure that tree reproduces.
- **D-TBD-push-verify-mode** (`push-verify-mode`): `decideMode`'s `push → refresh` row, which no trigger reached, becomes
  `push → verify`.
- **D-TBD-pool-app-key** (`pool-app-key`): the operator asked for the registration token's step. A one-job runner needs a
  registration for every job, so the pool's secret is a GitHub App key limited to "Self-hosted runners", placed by the
  operator in the session (O3). The registration token remains as the fallback (O3-fallback).
- **D-TBD-fork-groups-hosted** (`fork-groups-hosted`): a merge group that holds a fork's pull request is never minted a
  pool runner, so its jobs wait. The fork's change lands from a branch of this repository. GitHub's Team plan has no
  documented "Selected workflows" control to rely on instead (spec §15.1).
- **D-TBD-pool-workflow-run** (`pool-workflow-run`): decision 3 lists `merge_group`, `push`, `schedule` and
  `workflow_dispatch` for the pool. The culprit's bisect is a `workflow_run` job of `culprit.yml`, which runs `main`'s
  own definition, and it may use the pool too: it is light and it decides how long `main` stays red (spec §15.1).
- **D-TBD-verify-on-hosted** (`verify-on-hosted`): decision 3 allows the pool for `push`. The full post-merge suite stays
  on hosted runners, at about 31 vCPU-hours a run (spec §15.7). Ruled on 2026-12-10 (orchestrator, under the operator's
  "keep it simple"). `CI_POOL_EVENTS` would move `push` to the pool with one edit.
