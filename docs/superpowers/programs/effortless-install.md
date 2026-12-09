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
A second block, 9467 to 9476, was issued on 2026-12-06 for waves 3, 5, 6, 8, 10 and 11. Waves 8 and 11 may define 9470
and 9472, which are still free; wave 6 defines 9469 and 9473, and the wave 3 follow-up defines 9476. A wave that needs
another number asks the coordinator.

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
| 3 | `overlord sizing` and `sizing apply`; installed boxes unchanged until apply (ticket `sizing-2`) | #4468, #4529 | done: merged 2026-12-07 at c242965dd0; follow-up `guards-fix-1` (run 5327: the session hook and the guard corpus learn the two operator-only verbs this programme added) merged 2026-12-09 at 0da16ca9ba (head 8bc92a7cd3) after review runs 5564, 5574 and 5587; its carry is follow-up `guards-fix-2` (below) | sizing |
| 4 | The release builds, checksums and attests the three bundles; the Node pin (run 5121, ticket `bundles-1`) | #4424 | done: merged 2026-12-06 at b0be3c89df | bundles |
| 5 | The private Node: fetcher, resolver, shim, every call site, `update --private-node` (ticket `bootstrap-3`) | #4469 | done: merged 2026-12-07 at 97f1deb57d | bootstrap |
| 6 | The updater picks its own bundle; the code-map venv off the install path (ticket `bundles-2`) | #4522 | in review round 3, the last (run 5596, at 423a73fc37), after review runs 5563 and 5580 and two fix rounds (run 5320); ticket `defaults-1` rides it | bundles |
| 7 | The pipe-safe bootstrap, the survey, the one plan, the one consent, `--yes`; the bash 3.2 scan (run 5122, ticket `bootstrap-1`) | #4426 | done: merged 2026-12-06 at 83dc5c50fc | bootstrap |
| 8 | Packages, linger, profile line, Node and bundle fetch, Claude Code, the hand-off and the final doctor (ticket `bootstrap-2`) | | planned, after 5, 6, 7, 9 and 10 | bootstrap |
| 9 | `overlord setup`: Claude, GitHub, git identity, the first project, the first session, the address (run 5123, ticket `finish-1`) | #4429 | done: merged 2026-12-06 at 92eb934af1 | finish |
| 10 | The first-run screen and its server read; doctor's first-session WARNs and linger (ticket `finish-2`) | #4473 | done: merged 2026-12-07 at 4a35fe6f48 | finish |
| 11 | The end-to-end install jobs and the timed runs recorded with the release (ticket `proof-1`) | | planned, after 3, 8 and 10 | proof |
| 12 | Rightsizing derives the test slice's memory cap and CPU quota, `CCRC_TEST_SLICE_MEMORY_MAX` and `CCRC_TEST_SLICE_CPU_QUOTA` (ticket `sizing-3`, plan `2026-12-08-effortless-install-w12-test-slice-sizing.md`) | | planned (run 5566), dispatched once #4522 merges | sizing |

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

## Carried constraints

- The repository is public: no private names, hosts or paths in code, docs, commits or PRs.
- The console's account gate is not changed by this programme (D14): Claude sign-in happens in the terminal.
- An installed box sees no change from an update until its operator opts in (D8, D12).
- The `feat/go-core` and `feat/windows-port` branches touch `deploy/build-release.sh`, the release workflows,
  `install-session-hooks.sh` and `deploy/deploy.sh`. A wave that edits those files says so in its PR body, so the merge
  with the Go core is visible.

- Follow-up `guards-fix-2` (epic `sizing`), owned by this programme's coordinator, who opens it as its own run once
  this ledger lands; it touches `ccd/session-hook.sh`, `server/src/coord/approvalguard.ts`, the guard corpus and their
  tests, which no planned wave changes. It carries review 5587's points on #4529 (call 4604):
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

## Next-wave brief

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
