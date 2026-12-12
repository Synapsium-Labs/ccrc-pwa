# Program: effortless-install

Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md` (accepted by the operator 2026-12-05, when they
asked for this programme)
Plan: `docs/superpowers/plans/2026-12-05-effortless-install.md` (the index: global constraints, review focus, order,
collision table, deviations) and one file per build wave beside it, `2026-12-05-effortless-install-w02-…` to `-w11-…`
(landed in #4409)
Coordinator: `ccrc-pwa-installation-and-speed` (workspace-resident, branch `ws/installation-and-speed`)
Home project: `ccrc-pwa`
Ledger branch: `ledger/effortless-install`
Deviation block: ten numbers of the deviation series, 9446 to 9455, issued by the allocator on 2026-12-05 for this
programme's plans (written here without their prefix, because this ledger defines none of them). A plan defines a
number from this block when it records a deviation; a wave that needs more asks the coordinator, never the allocator.
A second block, 9467 to 9476, was issued on 2026-12-06 for waves 3, 5, 6, 8, 10 and 11. Wave 8 defines 9470, and wave
11 may define 9472, which is still free; wave 6 defines 9469 and 9473, and the wave 3 follow-up defines 9476. A third block,
9529 to 9532, was issued on 2026-12-09 once the second had no number left for wave 12: wave 12 defines 9529 (ask 1080,
call 4713). The follow-up `bundles-3` was issued 9530 and found no deviation, so its plan and note define none and 9530
is unused; 9531 is the follow-up sizing-4's; 9532 is follow-up `bootstrap-4`'s (call 4990). Wave 8's review round 1
numbered its departures 9566 to 9573, and wave 8 defines all eight (call 4898). A wave that needs another number asks the
coordinator.

## Goals and definition of done

Goal: one command on Linux or macOS takes a newcomer from nothing to their first Claude session running on a project.
The installer asks once, installs what is missing, brings a private Node, installs a prebuilt per-platform bundle,
sizes Overlord's limits to the machine, and finishes in the terminal (Claude sign-in, optional GitHub sign-in, the first
project, the first session, the console's address). The console's first-run screen is only a fallback.

Definition of done (spec §5, copied verbatim in meaning):

1. On each of a clean Ubuntu 24.04 LTS, Debian 12, Fedora (current) and macOS (current, Apple silicon), the one command,
   one consent and the terminal finish's answers end with a session running on a project, with no other command typed.
2. On a remote box reached by SSH the same holds, and the printed tunnel line opens the console.
3. Doctor exits green apart from any WARN the person chose (for example, skipping GitHub).
4. From the command to the terminal finish's first question in under 5 minutes on a 50 Mbit/s link, not counting the
   time the person spends answering, measured on each platform above and recorded with the release.
5. The sizing decider's table test passes (4, 16, 64 and 128 GiB machines and the large box today's numbers were tuned
   on); an installed box's effective values do not change until `overlord sizing apply`; an installed box keeps its Node.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | Implementation plan: split the spec into build waves, with interfaces, files and tests per wave; no code (run 5110, ticket `plan-1`) | #4409 | done: merged 2026-12-06 at 501a2078f7 after three review rounds (runs 5115, 5118, 5119) and two fix rounds | plan |
| 2 | The sizing decider, `sized.env`, the `sized` layer, the pane-scope keys, doctor's view (run 5120, ticket `sizing-1`) | #4430 | done: merged 2026-12-06 at 3da719edab | sizing |
| 3 | `overlord sizing` and `sizing apply`; installed boxes unchanged until apply (ticket `sizing-2`) | #4468, #4529 | done: merged 2026-12-07 at c242965dd0; follow-up `guards-fix-1` (run 5327: the session hook and the guard corpus learn the two operator-only verbs this programme added) merged 2026-12-09 at 0da16ca9ba (head 8bc92a7cd3) after review runs 5564, 5574 and 5587; its carry, follow-up `guards-fix-2` (run 5621, #4657), merged 2026-12-09 at 1cd7979a6c (head cf3c04e1d9) after review run 5633, whose minor points ride follow-up `bundles-3` (below) | sizing |
| 4 | The release builds, checksums and attests the three bundles; the Node pin (run 5121, ticket `bundles-1`) | #4424 | done: merged 2026-12-06 at b0be3c89df | bundles |
| 5 | The private Node: fetcher, resolver, shim, every call site, `update --private-node` (ticket `bootstrap-3`) | #4469 | done: merged 2026-12-07 at 97f1deb57d | bootstrap |
| 6 | The updater picks its own bundle; the code-map venv off the install path (ticket `bundles-2`) | #4522, #4678 | done: merged 2026-12-09 at dc0acc8d64 (head 423a73fc37) after review runs 5563, 5580 and 5596 and two fix rounds (run 5320), and four merge-queue ejections on unrelated timing bounds; ticket `defaults-1` rode it; review 5596's minor points rode follow-up `bundles-3` (run 5649, #4678), merged 2026-12-10 at 1a844f87c5 (head 5ba2f2730d) after review run 5659 and three queue removals | bundles |
| 7 | The pipe-safe bootstrap, the survey, the one plan, the one consent, `--yes`; the bash 3.2 scan (run 5122, ticket `bootstrap-1`) | #4426 | done: merged 2026-12-06 at 83dc5c50fc | bootstrap |
| 8 | Packages, linger, profile line, Node and bundle fetch, Claude Code, the hand-off and the final doctor (run 5657, ticket `bootstrap-2`) | #4724 | done: merged 2026-12-12 at f180db85e8 (head c29139230b) after review runs 5723, 5731 and 5760 and two fix rounds; its carried points and those of reviews 5659, 5660 and 5666 ride follow-up `bootstrap-4` (run 5761, dispatched 2026-12-12) | bootstrap |
| 9 | `overlord setup`: Claude, GitHub, git identity, the first project, the first session, the address (run 5123, ticket `finish-1`) | #4429 | done: merged 2026-12-06 at 92eb934af1 | finish |
| 10 | The first-run screen and its server read; doctor's first-session WARNs and linger (ticket `finish-2`) | #4473 | done: merged 2026-12-07 at 4a35fe6f48 | finish |
| 11 | The end-to-end install jobs and the timed runs recorded with the release (ticket `proof-1`) | | planned, after 3, 8 and 10 | proof |
| 12 | Rightsizing derives the test slice's memory cap and CPU quota, `CCRC_TEST_SLICE_MEMORY_MAX` and `CCRC_TEST_SLICE_CPU_QUOTA` (ticket `sizing-3`, plan `2026-12-08-effortless-install-w12-test-slice-sizing.md`) | #4668, #4680 | done: #4668 merged 2026-12-10 at c59608fa9d (head 364cecd5be) after review run 5651; follow-up sizing-4 (run 5656, #4680) merged 2026-12-10 at d27afb298c (head 8edef9d901) after review runs 5660 and 5666 | sizing |

## Decisions & deviations

- 2026-12-05, the operator: approach A (grow `install.sh`), install what is missing after one ask, success is the first
  running session, rightsizing derives and keeps pinned values, and the terminal finish (option 1 of 3). Recorded in
  the spec's §3 as D1 to D4 and D14.
- 2026-12-05, the operator asked for this to become a programme. I read that as accepting my calls D5 to D13 and D15
  and the §5 speed target; each stays open to correction.
- 2026-12-05, my call: the Go core (`feat/go-core`, not on `main`) is not waited for. This programme stays compatible
  with it (spec §2.9): `<goos>-<goarch>` bundle names, a place in each bundle for `ccrc-core`, a pure sizing decider
  with a table test, and new bash kept to the bootstrap and the converge path.
- 2026-12-06, wave 1, review round 1 (20 findings, one critical: npm children found no Node on a box without one). My
  rulings: the number 9446 of the block is withdrawn and the spec's floor rule stands (the bundle picker matches the
  bundle's Node major and N-API level against the private Node, not its exact version); the plan's five open choices
  all yes; macOS linger reads as not applicable; every npm and npx child reaches the private Node through
  `CCRC_NODE`; each version tree records its own Node in `.node`; wave 5 waits for waves 4 and 7; the plan splits
  into an index and one file per wave; tickets `bundles-2` and `bootstrap-3` added. Calls 3679 and 3680 (big),
  3681 to 3683 (routine).
- 2026-12-06, the worker's question on doctor's Linux linger check, which FAILed: it becomes a WARN with its command,
  as spec §2.4 says (call 3687).
- 2026-12-06, wave 1, review round 2 (11 findings). My rulings: both Linux linger FAIL arms become a WARN (wave 10);
  `ccd/lib/private-node.sh` is `ccd`'s eighth pinned library, one resolver with one owner; `.node` is written into the
  version directory before the flip, with no exclude (amends round 1's placement); the Node target is computed once
  before the flip and `--private-node` rides the staged spine's argv; `spine_env` and the tmux spawn scrub
  `CCRC_NODE`; doctor's Node probes use `command -v "${CCRC_NODE:-node}"`; the code-map venv is built at its final
  path; setup takes a git identity seam (call 3690).
- 2026-12-06, wave 1, review round 3 (the cap): the plan can land; ten findings, each inside one wave, so no fourth
  round. My rulings (call 3695): the Node pin file is renamed off `.env` (`deploy/node-pin.conf`), because the placed
  tree's copy excludes `*.env` to keep tokens out; the `ccrc install --private-node` route is dropped (only
  `ccrc update --private-node` stays, as the spec says); the re-run-after-interrupt case reuses only the Node and
  Claude Code. The rest ride the wave briefs (below).
- 2026-12-06, wave 9's brief: `overlord setup` reads every question from `/dev/tty`, never stdin, and "has a
  terminal" means `/dev/tty` opens, so setup asks its questions inside `curl | bash` (call 3696).
- 2026-12-06, the deviation block for side-by-side waves: wave 2 may define 9451, wave 4 9452, wave 7 9453, wave 9
  9454; 9455 is kept back (call 3697). They are written here without their prefix until a plan defines one.
- 2026-12-06, plan record: `bundles-1` retitled "Build, checksum and attest the per-platform bundles"; checkpoint
  `plan-landed` met by #4409.

- 2026-12-06, wave 7 review: on the RHEL family (dnf, not Fedora) the plan and the exit-5 stop add GitHub's own rpm
  repository before the dnf line that installs gh; Fedora is unchanged (call 3712).
- 2026-12-06, wave 2 review: memory is read to the nearest GiB; pane keys are never sized below the built-ins; a slice
  under 3G stays unsized; pane high stays below pane max (call 3753). Slice swap follows the pane rule and is never
  sized below the 6G built-in (call 3778).
- 2026-12-06, a review panel run as Agent-tool subagents counts as the panel when three Opus lenses and a Sonnet
  refuter per finding ran with model and effort literal (call 3758).
- 2026-12-07, wave 5: two historical test-fixture blobs that the topology guard's range row reads as addresses get a
  narrow exemption keyed on their git object ids, never on a token or a path, red-first (deviation 9475, call 3836).
- 2026-12-07, the operator's ruling that every setting Overlord reads is created by install with defaults: ticket
  `defaults-1` rides wave 6. Install writes commented templates with no change in behaviour, readers are audited so an
  absent file never errors or WARNs, and opt-in records keep their meaning (call 3900).
- 2026-12-07, wave 10 review round 2 found nothing but ran no panel; accepted and landed, its two minor points carried
  to wave 6 (call 3976).
- 2026-12-07, wave 6: doctor's snapshot-posture WARN stands as a security question, but install writes a commented
  template, an all-commented file reads as not stated (WARN, never FAIL), and the remedy names the line to uncomment
  (call 4037). Its two new libraries take growth waivers under one deviation, 9473 (call 4514).
- 2026-12-08, the operator: rightsizing also derives the test slice's memory cap ("Yes, add test run mem cap") and its
  CPU quota ("Yes it should"). Both join wave 12, ticket `sizing-3`; a pinned value still wins and an installed box
  still opts in by applying its sizing (goals modifications 200 and 201).
- 2026-12-08, the graph sweep's full-build backoff on two repositories counts only real failed full builds, as its
  spec says; the failures were CPU starvation in the shared test slice, which wave 12's CPU quota addresses. No code
  fix (call 4513).
- 2026-12-08 to 2026-12-09, the programme's coordinator binding still named this session's identity from before its
  renewal, so every write on the programme was refused. #4537 was filed and fixed by #4542 (released v0.0.1729);
  writes resumed on v0.0.1731 on 2026-12-09, and the two review runs opened then.
- 2026-12-09, the wave 3 follow-up, review round 2 (run 5574): sent back for a second fix round; round 3 is the last
  (call 4555). Its first round's ruling was call 4527: the setup and sizing-apply refusals anchor to command position,
  with no match-anywhere fallback and no split.
- 2026-12-09, wave 12 waits for #4522, which changes `ccd/ccrc`, `ccd/ccrc-sizing` and the sizing-layer and
  slice-limits tests that wave 12 also changes; it is dispatched onto that base once wave 6 merges (call 4556).
- 2026-12-09, the operator approved the settings-file spec (`docs/superpowers/specs/2026-12-08-settings-file-design.md`,
  #4618, merged 2026-12-09): the console may write a fixed list of box settings, and the work is a programme of its own,
  not part of this one (item 1067); the spec landed on its own PR, not this ledger's (call 4563). Its fifth wave, the bootstrap's `--settings <file>`, touches `install.sh` after
  wave 8, so the two coordinate when it starts.
- 2026-12-09, wave 6: Horkos's `rules-mixed` on `deploy/build-release.sh` (the I1 and I2 carry, with its test) is not
  split out; #4472 drew the same reason on the same builder and landed (call 4564).
- 2026-12-09, wave 6, review round 2 (run 5580): one blocker, F1'. `systemd-run --setenv=NAME` with no value exists only
  from systemd 250, and Ubuntu 22.04 (systemd 249) is on the install's floor. The job's proxy, CA and `PIP_*` variables
  reach the unit through a 0600 EnvironmentFile instead, one path on every systemd and never in argv; it amends
  D-9473. F2' to F5' ride the same round; F6', F7' and the minors are carried (call 4578).
- 2026-12-09, wave 6, fix round 2 came back at 423a73fc37: the job's variables reach the unit through a 0600
  EnvironmentFile, a census row covers that file, D-9473 is amended and the engine waiver's `maxDelta` moved from 86 to
  88. F6' and F7' stand in its task note's left-over list. Review round 3 (run 5596) is the last under the cap.
- 2026-12-09, the wave 3 follow-up, review round 3 (run 5587, the last): it can land. F1 is documentation only (the note
  and both guard comments call the residual list "complete by construction", and it is not), and F2 is narrow (`source --`
  and `. --` before the sizing script became allowed in round 2), both behind the verbs' own refusal inside a session.
  Landed at 8bc92a7cd3 and carried as `guards-fix-2` rather than lifting the cap for a fourth review (call 4604).
- 2026-12-09, #4529 left the merge queue twice on pwa tests its files cannot reach (a 5000 ms timeout in
  `pwa/test/instrument-shell.test.tsx`, then an animation-timing assertion in
  `pwa/browser/sheet-stack-hide.browser.test.ts`); re-queued at the same head each time (calls 4609 and 4613), and it
  merged on the third group. A third ejection on pwa would have meant reading the base, not re-queuing.
- 2026-12-09, wave 6, review round 3 (run 5596, the last): it can land. Twelve minor points, A to L (comments, tests,
  and one disk-full return path), are carried as follow-up `bundles-3` rather than a fix round (call 4656).
- 2026-12-09, the wave 3 follow-up `guards-fix-2` opened as run 5621 on its own workspace; its hook edits raise D-9476's
  growth waiver to the measured delta rather than take a new number (call 4658). Its first fast run was red on one
  CPU-ratio case of a known load-flake family, which its one regex change cannot reach; it went to review and the shard
  was re-run once (call 4693). Review run 5633 found it can land, with seven wording points, F1 to F7, carried into
  `bundles-3` (call 4708).
- 2026-12-09, #4522 left the merge queue four times, each time on a different timing or geometry bound in a file it does
  not change: a tap target of 43.99998 px against 44, `ccrc-install-tree`'s personal-tmux.conf case at its 20 s budget,
  `instrument-shell`'s "every route says where you are" at its 5 s budget, and a 249 ms long task against 200 ms. None
  repeated, so each time it went back in at the same head (calls 4684, 4694, 4700, 4704); a local A/B timed the
  instrument-shell case alike on `main` and the branch, so the tight budget is `main`'s. The rule kept: a repeat of any
  one case gets a local A/B before a decision. Both near-limit budgets ride `bundles-3`.
- 2026-12-09, wave 12 dispatched once #4522 merged (run 5566, call 4712). The worker asked (ask 1080) what a 5 to
  10 GiB Linux machine gets, where the joint cap with the test key's built-in 6G leaves the session slice under its
  3 GiB floor. Ruled: there the test key stays unsized and the session slice keeps today's derived value, because
  unsizing it would apply its built-in 24G and leave those boxes worse than today. The joint cap holds only above that
  size, recorded as D-9529 (call 4713).
- 2026-12-10, wave 12, the plateau (call 4729, big): the session slice never shrinks as memory grows, so a bigger machine
  never gets a smaller slice; the joint cap with the test key holds from 16 GiB, and D-9529 is amended. Fix round 1 came
  back at 364cecd5be and went to review run 5651 (call 4732).
- 2026-12-10, wave 12, review 5651: it can land, so #4668 merged and its five important findings F1 to F5 and minors m1
  to m8 are carried into follow-up sizing-4 (call 4735). F3: a 1 to 6 GiB smaller session slice on an opted-in box of 11
  to 16 GiB is intended by call 4729; "no box worse than today" holds on the excess only, and sizing-4 rewords it
  (call 4736).
- 2026-12-10, follow-up `bundles-3` dispatched now, with the held files last, each once its claim frees; D-9530 was
  issued to it in case it found a deviation (call 4730). It waited for the claim on `ccrc-install-tree.test.ts` only and
  carried the session hook's comment twin of `guards-fix-2`'s F1 and F2, because another programme's run held that file
  (call 4737). Wave-done at 5ba2f2730d went to review run 5659 (call 4749).
- 2026-12-10, follow-up `bundles-3`, review 5659: it can land. The classifier change is comment-only (1100 of 1100 corpus
  rows unchanged) and the ten findings F1 to F10 are comment, note or test-gate wording that changes no behaviour, so they
  are carried (call 4768). It found no deviation, so D-9530 is unused.
- 2026-12-10, #4678 left the merge queue three times before it merged, and went back in at the same head each time: at
  12:02Z and 13:04Z on `checks_timed_out`, when the server shards got runners 28 and then 37 to 53 minutes late and
  nothing failed, and at 15:00Z on a browser long-task budget (201 ms against 200 ms) in a Runs tab test it does not
  touch (calls 4782, 4794, 4815). Merged 2026-12-10 at 1a844f87c5.
- 2026-12-10, item 1097 (decide, open): the operator is asked to raise the merge queue's status-check timeout from 60 to
  120 minutes. It waits on them; no run is re-queued in a loop on its account.
- 2026-12-10, wave 8 opened and dispatched now, `install.sh` first and the held files last once their claims free;
  D-9470 is its (call 4744). It is built except Step 1, whose files `ccd/ccrc` (held by sizing-4) and
  `ccrc-install-tree.test.ts` (held by `bundles-3`) it waits for: the install half must not land alone, because a fresh
  box would stop before the finish (call 4751). `bundles-3` has landed; sizing-4 has not.
- 2026-12-10, follow-up sizing-4 (run 5656, #4680), the guard's rules: guard only a lower sized value, keep it when the
  slice's use plus the larger of 1G and a tenth exceeds it or the use is unmeasured, and never guard a pin (call 4743).
  The use is anonymous plus shared memory from the slice's `memory.stat`, never `MemoryCurrent`, whose page cache is
  reclaimable; the guard covers install, update, deploy and `sizing apply`, and a pin always moves. This supersedes the
  use reader of call 4743 (call 4745).
- 2026-12-10, sizing-4, review 5660 (head b4b3419083): sent back for fix round 1 (call 4763). In scope: F1, a FIFO hang
  regression in `deploy/sizing-op.mjs`; F2 and F3, guards without red tests; C1; and the words S1, C5, S4, S5, S7, R3 and
  S3. Carried: S6, C4, S2, C3's narrower mutant and R4 to R7. C1 (call 4764): "every unmeasured shape keeps" covers the
  installed value too, so an unparseable installed `MemoryMax` under a sized value keeps and WARNs, within `ccd/ccrc`'s
  growth cap. One extra test-only push was allowed in that round, because its own new test driver tripped the
  spawn-group pin (call 4774).
- 2026-12-10, sizing-4's fix round came back at 8edef9d901 and its wave-done named the one red fast leg, `pwa`'s
  "every route says where you are" at 5103 ms against 5000, the main-red issue #4622 (call 4779). Review 5666: it can
  land, and no important finding survived the refute pass; its minors are carried (call 4784).
- 2026-12-11, the ledger PR #4706 left the merge queue when a runner was shut down mid-shard with no failing test; it went
  back in at the same head and merged 2026-12-11 at c6d6e10b83 (call 4883). The carried follow-up waits for wave 8's
  claims, because most of its points edit files wave 8 holds (call 4885).
- 2026-12-11, wave 8, review round 1 (run 5723, head ea9b58afa3): one closed-scope fix round (call 4898). F1 was a macOS
  regression: a Mac with Homebrew and no Command Line Tools no longer stopped at exit 5 before any write; F3 was a
  runbook test that did not derive what it claimed; plus F2's words, one new CodeQL alert and chosen advisories. The
  worker's routing effort was raised from high to xhigh for the round. Departure 4, the bundle and `SHA256SUMS`
  downloaded again on every run, was accepted, and the departures were numbered 9566 to 9573.
- 2026-12-11, wave 8, review round 2 (run 5731, head 969779cf87): fix round 2 (call 4918). F1: the manual's command
  stages an older stable tree whose install exits 1 under a failing doctor, so setup never ran; the bootstrap now goes on
  when the install wrote its completed-install record in this run (D-9573). F2: runbook step 2 expected exit 1, a
  missed reader of the new exit 3. Round 3 is the last.
- 2026-12-12, wave 8's fix round 2 edits `docs/manual/README.md`, which another programme's claim held: landed as is,
  because the hunks are disjoint and the merge-tree was clean (call 4988).
- 2026-12-12, wave 8, review round 3 (run 5760, head c29139230b, the last): it can land. No critical or important
  finding; six wording points, N1 to N6 (call 4989). N3, the index's review focus 1 still saying a finished asset is
  not downloaded again (against D-9568), is amended on this ledger PR. N4 is the reason given in #4724's body, which is
  merged, so nothing changes there. N1, N2, N5 and N6 ride `bootstrap-4`. The `horkos` check read ACTION_REQUIRED with
  `proof-not-built` only, which this PR cannot fix and which is not a required check. #4724 merged through the queue
  2026-12-12 at f180db85e8.
- 2026-12-12, follow-up `bootstrap-4` (run 5761) opened once wave 8 merged and its claims freed: the minor points of
  reviews 5659, 5660, 5666 and 5760, wave 8's A4, and five install points to fix if small or keep as residuals; D-9532 is
  its (call 4990).

## Carried constraints

- The repository is public: no private names, hosts or paths in code, docs, commits or PRs.
- The console's account gate is not changed by this programme (D14): Claude sign-in happens in the terminal.
- An installed box sees no change from an update until its operator opts in (D8, D12).
- The `feat/go-core` and `feat/windows-port` branches touch `deploy/build-release.sh`, the release workflows,
  `install-session-hooks.sh` and `deploy/deploy.sh`. A wave that edits those files says so in its PR body, so the merge
  with the Go core is visible.

- Landed: follow-up `bundles-3` (#4678, merged 2026-12-10): it carried the minor points of reviews 5596 (A to L) and 5633
  (F1 to F7) and the two test budgets of #4522's queue ejections (`ccrc-install-tree`'s personal-tmux case and
  `instrument-shell`'s route case), and found no deviation (D-9530 unused).
- Landed: follow-up `guards-fix-2` (#4657, merged 2026-12-09), which carried review 5587's points on #4529 (call 4604):
  - F1: drop "complete by construction" from the task note and both copies' comment blocks (the hook's and the
    classifier's), and name the open classes alike in all three (a redirection word between a wrapper and the program
    or before an assignment, a here-string, `>|`, `{fd}>` or one glued to the program name, a sourced sizing script
    taking its verb from positional parameters, a non-numeric duration, a glob in the program name, five `{` groups);
  - F2: accept an optional `--` after `source` and `.` in the sizing script's rows (`SIZERUN` in the hook,
    `SIZING_SCRIPT_RUN` in the classifier), with a corpus row for each and a mutant that reds it;
  - M1 to M5: wording in the task note and in two test comments (account mode answers nothing for the sizing rows,
    six callers not two, the kit-find cost comment, CPU time not wall time, the 64 KB account ratio);
  - the trade that a wrapper followed by a redirection now reads differently from `main`, named in the residual list
    beside `ssh -t` and `runuser`.
- Landed: follow-up sizing-4 (#4680, merged 2026-12-10), which carried review 5651's F1 to F5 and m1 to m8.
- Riding follow-up `bootstrap-4` (run 5761, call 4990), building:
  - review 5659 on #4678 (call 4768), comment, note, test-gate and PR-body wording only, no behaviour: F1, the non-UTF-8
    residual's mechanism: the start fails each install and `_ge_start` removes the marker and the values file (comment,
    note and plan sentence); F2, the `~/.ccrc` residual is understated: under a group- or world-writable `~/.ccrc` another
    user can plant a FIFO or a symlink to one between the `rm` and the write, and noclobber does not refuse it, so the
    reader gets the values; F3, systemd's journal logs such a value in clear (one clause in the same residual comment);
    F4, "net two code lines" is a miscount, it is two code lines changed and net 0; F5, the values file is also removed
    when its write fails, the noclobber refusal included, which the comments and the census row do not say; F6, the
    `/dev/full` case needs `itLinux`, as macOS has no `/dev/full`; F7, the plan's F1 and F2 boxes are ticked "alike in the
    hook" while the hook is carried; F8, `bundles-2.md`'s "a unit that never started" example leaves the file only on an
    interrupted install or an overtaking rollback; F9, #4678's body says "the merge base's classifier" where it means
    4a35fe6f48, guards-fix-1's merge base; F10, the 20,192 ms is the case's whole run time in that shard, not a "floor";
    and the session hook's comment twin of `guards-fix-2`'s F1 and F2, which `bundles-3` left because another programme's
    run held the file (call 4737; the task note `bundles-3.md` lists the four word changes to mirror from the classifier);
  - review 5660 on #4680 (call 4763), carried in sizing-4's note: S6, the bounded `systemctl show` is the plan's guard,
    with no D-number; C4, a moved-key line prints while a keep holds and for a pinned key (words); S2, plan rule 3 rules
    that wording; C3's narrower mutant (`!= file`); R4, the percentage case reads the real `/proc/meminfo`; R5 to R7,
    minors;
  - review 5666 on #4680 (call 4784), minors: F1, call 4764 is cited in neither the plan's nor the note's header, and S6's
    ruling is unnumbered; F2, with a malformed sized value and a refused installed drop-in, the existing "keeps 24G" WARN
    and the new "left as it stands" WARN disagree; the drop-in residual, removing the drop-in and then updating while the
    slice's use is above the new cap renders the sized value unguarded; nit A, the brief and test names say "lower" where
    the C1 arm keeps in either direction; nit B, `ccrc.env.example`'s swap paragraph does not say a swap pin waits behind a
    stood drop-in; nit C, "so the two were not compared" is loose for a below-floor value; M2, `lstatSync` reads a
    symlinked `sized.env` as no before, so no moved-key lines (`statSync` is polish); M3, the F2 case has only an upper
    bound, so a `timeout 15` mutant passes (add a 9 s lower bound); M5, the C1 comment should point at
    `slice-limits-config.test.ts`'s two pin cases;
  - review 5760 on #4724 (call 4989), wording: N1, the go-on line at the install's record arm, and its sentence in the
    note and the manual, claim "a release from before" where the arm proves only that the install wrote its record in
    this run; N2, runbook step 12f says it converges with no prompts, but the consent question is asked, and step 12c
    does not name it; N5, "no live grant" does not hold under a standing passwordless sudo rule; N6, `_bs_record_id`'s
    comment and the note are wider than what its absent arm decides;
  - wave 8's residual A4: runbook step 12b's command fetches from the built-in owner and repo, not a fork's;
  - to fix if small, otherwise kept as residuals with a reason: the keep-alive kill with no `wait`, a bound on a stalled
    private-Node fetch, `sudo -n` before the grant, the profile line on a non-login shell, and root mode with
    `SUDO_USER`.
- Kept as residuals in `bootstrap-2.md` (wave 8): A3 (the runbook's eleven-asset count is not tied to the release
  workflow), A11 (the "doctor exited 3" report string, kept because `rollout` matches it), A13, the TLS-only trust of
  Claude Code's and Homebrew's installers, and linger inside the grant.

## Next-wave brief

State on 2026-12-12: wave 8 merged (#4724). Follow-up `bootstrap-4` (run 5761) is building. Wave 11, the proof on clean
machines, is next: waves 3, 8 and 10, which it needs, have landed. The merge-queue timeout (item 1097, 60 to 120 minutes)
waits on the operator. The two settings-defaults follow-ups (`defaults-1`, `defaults-2`) are still open in the plan; the
settings-file programme (item 1075) may take them.

Waves 2, 4, 7 and 9 were dispatched together on 2026-12-06, each on a fresh workspace, routed as the matrix's
"worker executing a spec'd plan" row (Opus · high, Sonnet · high subagents, no workflow, compact at 40). Each brief
points at the index and its own wave file, and carries:

- wave 2: wave 9 shares `ccd/ccrc` and `shared/api.ts` in other hunks (the second to land merges `main`); say what
  `ccd-cap-scopes` does when the installed settings library is absent, with a case.
- wave 4: the pin file is `deploy/node-pin.conf`, with a test that runs the real `_inst_tree` and finds the pin in the
  placed tree; the bundle smoke runs under a scratch HOME with no agent token in its environment.
- wave 7: the bash 3.2 scan takes the file to check, so wave 5 can hold `ccd/lib/private-node.sh` with it; every
  question reads `/dev/tty`.
- wave 9: setup's questions from `/dev/tty` (call 3696), a pty case with a pipe on stdin; doctor has no `git_name`
  check.

What the later briefs carry from the plan's last review:

- wave 3: compare only the `settings` array, read by the same tree's `ccrc` before and after; a characterization
  test, not red-first.
- wave 5: no `ccrc install --private-node` route; pass `--private-node` only to a staged `ccd/ccrc` that knows it, with
  a red case on an older staged tree; the flip-back scrub test records the Node of a spine step that always runs; every
  file that lists `ccd`'s libraries (`git grep -n model-aliases`); a doctor case against the placed tree's own pin;
  doctor's Node probes named by their real checks; the minor points on `CCRC_NODE`, an empty current version,
  `--detach`, a stale `.node`, the atomic write's temporary name and the floor passed in.
- wave 6: implied after wave 4 through wave 5; the code-map build's `building` WARN on a fresh box.
- wave 8: run setup with stdin from `/dev/tty` when it opens; the re-run case reuses only the Node and Claude Code;
  in the real-doctor case `ccrc` is a recorder for `setup` and `install` and real for `doctor`, and one `loginctl`
  stub serves the bootstrap and the doctor fixture; read `deploy/node-pin.conf`.
- wave 10: the linger change also turns `ccrc-install-landing`, `ccrc-install-units`, the doctor fixture's healthy
  skips and the fleet doctor test; sweep `git grep -n -i linger -- server`.
- wave 11: the pipe case gets its own assertions (exit 0, git identity set, console served, steps skipped) or a
  following `overlord setup`; the container user's `sudo` is passwordless; `CCRC_*` values ride inside the remote
  command; whether the fresh user can use the runner's Homebrew.
