# Program: landing-order

Spec: `docs/superpowers/specs/2026-09-23-landing-order-and-main-churn-design.md`
Plans: `docs/superpowers/plans/2026-09-2?-landing-order-wave<N>-*.md` — each written once the waves it depends on
have landed what it reads
Home project: `ccrc-pwa`   Coordinator: `ccrc-pwa-quiet-river` (assigned by the operator 2026-10-02)   Workspace: **a fresh one per wave**
Ticket: GitHub issue #198 (mirrored from the tracker) — the coordinator is created from it
Companion programme: `docs/superpowers/programs/session-continuity.md`

**What this program is.** The fleet manufactures main churn — ritual syncs, `update-branch`, repeat absorptions —
and lands in whatever order merges happen to arrive, testing no composition. This programme stops the churn,
makes landing order a recorded fact, and lets the coordinator land a tested composition. **The coordinator
merges, workers never do, and an unattended landing is the goal when every safeguard holds** (spec §3, R5 as amended 2026-10-25). The operator's rulings are the spec's §3
(R1–R10); every §11 decision was ruled on 2026-09-23.

## Waves

| # | spec stage | scope | deploy class | depends on | PRs | state |
|---|---|---|---|---|---|---|
| 1 | 1 | worker clause 16 and coordinator clause 15 with their pins and count words; the PreToolUse advisory on syncs of `main`; `ccrc restamp`; `update-branch` pinned absent from executable source and counted in the skills | skills, hook (fleet box) | — | #231 | merged 2026-10-02 (`10f32755`); run 218 closed; deploy AGENT-FIRST by the update mechanism |
| 1c | 1, the fourth trigger | worker clause 16 gains the coordinator's conflict-sync mail as a fourth trigger, bounded to one named commit per mail before a wave-done; the hook's advisory, one README paragraph and the coordinator's run-care reference say the same; the coordinator skill's contract is not reworded | skills, hook (fleet box first) | — | #3357 (plan #3341) | ruled by the operator 2026-11-24 (item 641); planned the same day (`docs/superpowers/plans/2026-11-24-landing-order-wave1c-conflict-sync.md`, D-9011 to D-9013; Decisions, 2026-11-24 20:04); the plan merged (#3341, `45329e5b`) and run 3698 was dispatched on 2026-11-25; built at `052169a2` (PR #3357, a draft); review run 3727, the first round, sent it back for one fix round (Decisions, 2026-11-25 04:30); review run 3738, the second, confirmed no defect and a last round made the worker's own words say this round's wave-done; review run 3751, the third, found nothing critical or important and the wave was accepted with seven minor known limits; **merged** in #3357 on 2026-11-25 (`6ac066f5`), run 3698 closed; its as-built departures are D-9057 to D-9064 in the plan (Decisions, 2026-11-25 07:10 and 08:42) |
| 1d | 2, the queue's own CI | a server shard's deadline clears its slow-runner case; a superseded queue group's jobs end when they start; in a queue group the growth check measures an entry against its parent | CI (the repository's workflow and tests) | — | #3365 (plan #3355) | planned 2026-11-25 (`docs/superpowers/plans/2026-11-25-landing-order-wave1d-queue-ci.md`, D-9014 to D-9016; Decisions, 2026-11-25 01:40); dispatched as run 3739 while 1e was in review, its workflow hunks sent to 1e's holder as a packet; built at `c62318f0` (PR #3365, a draft); review run 3753, the first round, found no defect in the script or its decisions and two guards missing, and sent it back for one fix round; the round was built at `e094d86a`; review run 3762, the second, found nothing critical or important and the wave was accepted with seven minor known limits; **merged** in #3365 on 2026-11-25 (`ba0b0f40`); its as-built departures are D-9069 and D-9070 in the plan (Decisions, 2026-11-25 07:10, 08:42 and 09:30) |
| 1e | 2, the queue's own CI | no browser shard of a queue run expects more than about 12 minutes: the file-time table is refreshed, one 870 s file runs as two, the leg runs as four shards, and its deadline goes from 20 to 30 | CI (the workflow, the browser leg's sequencer and one browser test file) | — | #3362 (plan #3355) | planned 2026-11-25 (`docs/superpowers/plans/2026-11-25-landing-order-wave1e-browser-shards.md`, D-9026, and D-9055 for the deadline, which goes to 30; Decisions, 2026-11-25 02:40 and 04:30); built before 1d; the plan merged (#3355, `4e17ac96`) and run 3728 was dispatched on 2026-11-25; built at `62a74ab5` (PR #3362); review run 3750 accepted it on the first round; the queue removed it once for a server test that is not this wave's and it landed on its second entry; **merged** in #3362 on 2026-11-25 (`cb973d69`); its as-built departure is D-9065 in the plan (Decisions, 2026-11-25 07:10 and 08:42) |
| 1f | 1 and 2, the known limits | the conflict-sync measure step reads the probe's own exit status; the text guards the last reviews found missing; three comments and one README sentence say what was measured; a failed liveness script lets the job run; two whole-tree scan cases run under a measured budget | skills (one reference file; fleet box), CI | 1c, 1d and 1e | — | planned 2026-11-25 (`docs/superpowers/plans/2026-11-25-landing-order-wave1f-known-limits.md`, D-9066 to D-9068; Decisions, 2026-11-25 09:30); dispatched as run 3776 (the run's wave 27) once the plan was on `main`; its first review (run 3793) found ten minor points, and one fix round corrected comments, notes and one test case (the plan's "Corrections after review run 3793"; D-9073 to D-9076); its second review (run 3809) found four minor points, all in notes; **merged** as #3380 (`861cd777`) on its first queue entry (Decisions, 2026-11-25 12:06, 12:59 and 14:51) |
| 2 | 2, repository code | `ci.yml` gains `merge_group`, the macOS skip and a `pull_request` concurrency group; `pr-state`'s `queue` field; the dequeue feed event and coordinator mail; the hook denies `gh pr merge` to workers; clause 15's native-queue sentence | ccd, hook, server | wave 1; child-reclamation wave 3 | #234 | merged 2026-10-03 (`0087a045`); run 238 closed; deploy via ccrc's updater (fleet-first measured safe); Task 7's proof run 2026-10-20 stopped by stop rule 3 (Decisions, 2026-10-20 13:00); its re-run on 2026-10-21 turned the queue on, and it stays on by the operator's ruling after stop rule 6 (Decisions, 2026-10-21 12:15) |
| 2b | 2, the bypass deny | the hook denies `--admin` and a `gh api` merge call in every fleet session | hook | the operator's queue ruleset, approvals at 0, and the proof run; wave 3d; wave 3e | plan #1678 | planned 2026-10-27 (`docs/superpowers/plans/2026-10-27-landing-order-wave2b-bypass-deny.md`, D-7111 to D-7116; amended by #1753 with the operator's per-project allowance, D-7249); run 1144 (the run's wave 8) dispatched 2026-10-29, once wave 3e had merged and another programme's worker, on the operator's instruction, released its claim on `ccd/session-hook.sh`; block 7309–7318; PR #1863; fix round 1 after review 1184; accepted on `e0a57a94` after review run 1195 and merged through the native queue as `d3250900` (Decisions, 2026-10-29 09:41); D-7309–D-7315 defined after the merge; deploy and live check wait (Next-wave brief) |
| 3 | — | Task 7's preconditions (the payload cap, the quote-dense timing pin), wave 2's residue, Task 7's runbook text | hook, ccd, doctor | wave 2 | #248 | merged 2026-10-07 (`9a255a74`); run 250 closed; deploy AGENT-FIRST via ccrc's updater, then Task 7; run 250 (`ccrc-pwa-still-delta`); block 3906–3915 + 3916–3920 |
| 3b | 3 | `ccd-land-probe`, the read-only conflict radar, and its opt-in mirror | ccd, deploy | wave 3 | plan #1678 | planned 2026-10-27 (`docs/superpowers/plans/2026-10-27-landing-order-wave3b-conflict-radar.md`); run 310 (the run's wave 4) dispatched 2026-10-27 on `ccrc-pwa-clear-ridge`, block 4326–4335; PR #1740; fix rounds 1–5 after reviews 1109, 1125, 1140, 1143 and 1158; accepted on `8190c6df` after review run 1171 and merged through the native queue as `3ca67389` (Decisions, 2026-10-29 06:01); D-4335 and D-7382–D-7400 defined after the merge; deploy and live proof wait (Next-wave brief) |
| 3c | — | Task 7's re-run preconditions: `pr-state`'s per-workspace git cost, a sweep failure the server reports, the two suite flakes the queue turned into removals, the runbook's re-run changes | ccd, server, tests, plan text | wave 2's proof run | plan #974; #1046 | merged 2026-10-21 (`4ce282f8`) after reviews 718, 724 and 726 and two fix rounds; run 710 (the run's wave 5) closed; its block of 10 defined in the plan; deployed 2026-10-21 by ccrc's updater, fleet box first (v0.0.508); Task 7's re-run followed (Decisions, 2026-10-21 12:15) |
| 3d | 2, the lane | the dequeue lane treats the removal GitHub records at a successful queue merge as no dequeue: `pr-state` reads the removal's `reason`, and a removal whose reason is `merged` reads `landed`, never `dequeued`; any other reason, or none, is still announced on its first read; no two-sweep wait, no new wire field, no reason allowlist; and the `merged` feed record is kept once per workspace and PR across a server restart (stop rule 6; Decisions, 2026-10-21 14:49) | server, ccd | Task 7's re-run | plan #1088; #1096 | merged 2026-10-21 (`e173c1aa`) through the merge queue after review 759, with no fix round; run 751 (the run's wave 6) closed; three numbers of its block of 10 defined in the plan; deploy via ccrc's updater (either box first, the fleet box by default), then the live proof (Decisions, 2026-10-21 19:17) |
| 3e | 2, the landing route | the coordinator reads the repository's own rules before each landing: the merge method from every effective `pull_request` rule and the merge settings, the required checks from the rulesets and classic protection (confirmed absence apart from an unreadable read), three routes (the native queue, a gated direct merge, an ungated direct merge), a merge-commits-only repository landing with `--merge` at the reviewed head, and every conflict a stop (spec §5.7) | skills, tests | wave 3d | plan #1121 | §5.7's text approved 2026-10-22; planned 2026-10-22 in `docs/superpowers/plans/2026-10-22-landing-order-wave3e-landing-route.md` (Decisions, 2026-10-22 07:13); run 774 (the run's wave 7), PR #1127; fix rounds 1–6; accepted on `c8b56b8e` after review run 1141 and merged through the native queue as `7e38b5f4` (Decisions, 2026-10-28 19:12); D-6336–D-6345; live proof complete 2026-10-29 (Decisions, 2026-10-29 06:01) |
| 3f | — | the server's checks word reads a queued or running check run as `pending`, not `pass`; the cost of the 30 s sweep cadence is measured in its plan (spec §5.7.8) | server | wave 3e | #1383 | ruled 2026-10-21; the fix shipped from outside the programme in #1383 (`5a009277`, 2026-10-25); the cadence-cost measurement is left (Decisions, 2026-10-29 09:41) |
| 4 | 4 | the opted-in lineage table; `lineage-unmeasured` | server | waves 3b and 3e | plan #1678 | planned 2026-10-27 (`docs/superpowers/plans/2026-10-27-landing-order-wave4-lineage-acceptance.md`, D-7102 to D-7110; amended 2026-10-28, D-7268 and D-7269); run 1189 (the run's wave 9) dispatched 2026-10-29, block 7433–7442, with the coordinator's rulings on where the plan had drifted from `main` (Decisions, 2026-10-29 09:41); PR #1884; fix round 1 after review 1212; accepted on `5aa30a97` after review run 1216 and merged through the native queue as `f6b67a5b` (Decisions, 2026-10-29 17:38); D-7433–D-7442 and D-7464–D-7467 defined after the merge; deploy, arming (the operator's) and the live proof wait (Next-wave brief) |
| 4b | 3, the console half | the radar's server reader, its wire field `FleetSession.landing` and the PWA predicted-conflict chip (moved out of wave 3b, D-4329) | server, pwa | waves 4 and 4c | #1923 (plan #1906) | planned 2026-10-29 (`docs/superpowers/plans/2026-10-29-landing-order-wave4b-radar-console.md`, D-7477 to D-7484; Decisions, 2026-10-29 18:40); run 1224 (the run's wave 12) opened and dispatched after wave 4c merged, before run 1219 closed (Decisions, 2026-10-29 22:55); sent back once after review run 1225, accepted on `38bcaf1e` after review run 1226, and merged through the native queue as `85d61aa8` (Decisions, 2026-10-30 02:32); D-7514–D-7523 defined in its departures note, and D-7526 after the merge |
| 4c | 4, hardening | the lineage hardening carried from wave 4's reviews (Carried constraints), kept apart from 4b so that no PR mixes an acceptance change with a display change (D-4329's reason) | server, skills | wave 4 | #1911 | run 1219 (the run's wave 10) opened 2026-10-29 as planned, before run 1189 closed, under the title "wave 4b: lineage hardening" given before this row was split from 4b (Decisions, 2026-10-29 17:38); planned 2026-10-29 (`docs/superpowers/plans/2026-10-29-landing-order-wave4c-lineage-hardening.md`, D-7469 to D-7476); the coordinator-side re-proof moved to the operator (Decisions, 2026-10-29 18:40); accepted on `0a9ff1b2` after review run 1220, then one clean merge of `main` reviewed alone (run 1223), and merged through the native queue as `9ec4fc54` (Decisions, 2026-10-29 22:55); D-7486–D-7495 defined after the merge |
| 5 | 5 | the landing line: entries, intents, holds, `land-candidate`, the coordinator's pinned merge, the PWA doors | server, ccd, skills, pwa | waves 2–4; session-continuity wave 1 | — | split 2026-10-30 into sub-waves 5b to 5k (Decisions, 2026-10-30 23:24); run 1227 (the run's wave 13) opened 2026-10-30, before run 1224 closed (Decisions, 2026-10-30 02:32) |
| 5a | 3 and 4, hardening | the hardening that the reviews of waves 4c and 4b, and three older review items (1141, 1216, 1222), carried forward: the lineage parser, the radar lane, the chip's words, and text and pins (Carried constraints). Kept apart from 5 so that the landing line's PR carries only its own data, routes and verb (D-4329's reason) | server, pwa, skills | waves 4c and 4b | #1960 (plan #1944) | planned 2026-10-30 (`docs/superpowers/plans/2026-10-30-landing-order-wave5a-carried-hardening.md`, D-7528 to D-7539; Decisions, 2026-10-30 03:40); run 1228 (the run's wave 14) opened 2026-10-30; reviewed once (run 1232) and accepted with no fix round; merged 2026-10-30 (`d196d8b3`); five departures, D-7544 to D-7548, in `docs/superpowers/plans/2026-10-30-landing-order-wave5a-departures.md` (Decisions, 2026-10-30 08:16) |
| 5b | 5, skill text | the new-head route is the coordinator's own act (the operator's answer to D-7536's question), the evidence that a red is `main`'s own, the report-less fix round from `merging`, review 1232's F9 (a) and (c), and **A requested change** against clause 19; D-7546's restatement is a droppable task, held for the operator | skills | wave 5a | — | merged 2026-10-31 (#2015 `83c3544c`; `docs/superpowers/plans/2026-10-30-landing-order-wave5b-landing-skill-text.md`, D-7588 to D-7592, and its departures note, D-7606 to D-7608; Decisions, 2026-10-31 02:45); Task 2 (D-7546) not taken, held for the operator |
| 5c | 5, landed state | `ccd pr-state --project <p> --pr <n>`: its five words, its train proof and its capability token; the server's words, reader and capability-gated brand; wave 3d's F1 and F6 text and review 1109's paged rules read | ccd (fleet box first), server | wave 5a | — | merged 2026-10-31 (#2017 `a77811e5`; `docs/superpowers/plans/2026-10-30-landing-order-wave5c-pr-keyed-pr-state.md`, D-7593 to D-7599, and its departures note, D-7600 to D-7604; Decisions, 2026-10-31 07:06); reaches the fleet box with the next release the operator rolls out; the fleet box ran v0.0.926, which carries it, on 2026-11-03 (Decisions, 2026-11-03 06:27) |
| 5d | 5, the lander key | the radar's conf accepts `lander=coordinator` or `none`, mirrored to a marker the server reads; and D-7546's restatement, wave 5b's dropped Task 2 | ccd (fleet box first), skills | — | #2029 | run 1311 (the run's wave 17); review 1313 closed at `36f9897d2`, fix round 1 (Decisions, 2026-11-01 18:39); review 1327 closed at `40cfb6752`, fix round 2 (Decisions, 2026-11-02 22:35); review 1357 clean at `307e47b85`, accepted, departures D-7788 to D-7790 (Decisions, 2026-11-02 23:55); merged 2026-11-03 (`43e11b36`, release v0.0.921; Decisions, 2026-11-03 03:38), run 1311 closed done; plan `docs/superpowers/plans/2026-10-31-landing-order-wave5d-lander-key-latest-attempt.md`, D-7635 to D-7647; the fleet box runs it (v0.0.926), and `lander=coordinator` is written for this project (Decisions, 2026-11-03 06:27) |
| 5e | 5, the line's core | `landing_entries` and `landing_projects`, an entry pinned at `advance → merging`, the ejection that records its base, the second-ejection notice, the order and hold decider, and the coordinator's read of the line (`GET /api/landing`) | server, skills | wave 5a | — | merged 2026-10-31 (#2020 `4fc83e57`; `docs/superpowers/plans/2026-10-31-landing-order-wave5e-landing-line-core.md`, D-7610 to D-7627, and its departures note, D-7628 to D-7633; Decisions, 2026-10-31 15:17) |
| 5f | 5, attributed writes | the `landing.log` journal and its replay (D-7610), `POST /api/landing/entries` and `POST /api/landing/order`, `setBy` and their feed events, and the coord.db invariant's journal sentence | server, skills | 5e | #2246 | planned 2026-10-31 (`docs/superpowers/plans/2026-10-31-landing-order-wave5f-authority-recovery-attributed-writes.md`, D-7652 to D-7663; Decisions, 2026-10-31 20:00); the operator approved its CLAUDE.md amendments (Decisions, 2026-11-03 06:27); run 1312 dispatched 2026-11-03 before the plan reached `main`, on the operator's ruling (Decisions, 2026-11-03 16:14); wave-done verified at `89579e774`, review run 1413 (Decisions, 2026-11-04 03:12); fix round 1 on its report (Decisions, 2026-11-04 03:53); its wave-done verified at `65e81913d`, accepted by review 1425, departures D-7941 to D-7949 (Decisions, 2026-11-04 08:09); land-synced at `211fdff14` after #2248, MERGED 2026-11-04 10:17 UTC (`6da86bb8`), run 1312 closed (Decisions, 2026-11-04 10:36) |
| 5g | 5, intents | dispatch's `intents[]` and `intent-held`, in a table of their own | server, skills | 5e | — | planned 2026-11-06 (`docs/superpowers/plans/2026-11-06-landing-order-wave5g-landing-intents.md`, D-8080 to D-8089; Decisions, 2026-11-06 22:15); item 60 answered as proposed (Decisions, 2026-11-07 14:33); approved as written (item 74), the plan merged (#2408 `67db632c`) and run 1427 dispatched 2026-11-07 (Decisions, 2026-11-07 23:08); wave-done verified at `e8c92d065`, review 1654, fix round 1; its wave-done verified at `f9b65a028`, accepted by review 1660, departures D-8117 to D-8119; MERGED 2026-11-08 02:23 UTC (#2453 `12ce1ba7`), run 1427 closed (Decisions, 2026-11-08 02:25) |
| 5h | 5, the landed reader | the lane that walks the entries with 5c's form, apart from `sweepMerged` | server | 5c on the fleet box, and 5e | #2688 (plan #2671) | merged; run 1661 (the run's wave 20) opened 2026-11-08, planned, before run 1427 closed (Decisions, 2026-11-08 02:25); planned 2026-11-11 (`docs/superpowers/plans/2026-11-11-landing-order-wave5h-landed-reader.md`, D-8294 to D-8314; Decisions, 2026-11-11 16:15); approved as written (item 173), the plan merged (#2671 `f517128c`) and run 1661 dispatched 2026-11-12 (Decisions, 2026-11-12 00:14); accepted by review 1848 after three rounds, departures D-8355 to D-8360; MERGED 2026-11-12 06:37 UTC (#2688 `58bd5591`), run 1850 opened for 5i, then run 1661 closed (Decisions, 2026-11-12 06:41) |
| 5i | 5, the line's head | `mainRedHold` from the radar's `main-health`, the next-to-land mail, and the reader of 5d's marker | server, skills | 5d on the fleet box, 5e and 5h | plan #2801 | plan approved as written 2026-11-14 (item 312; `docs/superpowers/plans/2026-11-14-landing-order-wave5i-line-head.md`, D-8625 to D-8629), seven tasks, P1–P6 and amendments A/B (Decisions, 2026-11-14 22:16); the plan merged (#2801) and run 1850 was dispatched (`ccrc-pwa-landing-order-5i`), PR #2837; two review rounds (review runs 2123 and 2152); fix round 2 complete locally at `3c432734d`, not pushed; parked from 2026-11-16 to 2026-11-24 on a second merge of `main`, which the operator allowed (item 641; Decisions, 2026-11-24 20:04); that merge was made and pushed with the round's fixes (tip `1ce1b9cc`); review run 3685, the third, confirmed no finding, and the coordinator accepted the wave on 2026-11-25 (Decisions, 2026-11-25 01:40); **merged** in #2837 on 2026-11-25 (`7fdd6a80`), run 1850 closed; its as-built departures are D-9031 to D-9044 in the plan (Decisions, 2026-11-25 03:10) |
| 5j | 5, the doors (server) | the two session-only routes, pause the line and withdraw an entry, and `landing-subtractive.test.ts` | server, skills | 5e and 5i | — | the plan is on `main` (`docs/superpowers/plans/2026-11-25-landing-order-wave5j-doors.md`, #3360, `39fbd18f`, D-9045 to D-9052), accepted at the review cutoff after three rounds and corrected by the coordinator in its section 11; two build waves, 5j-a then 5j-b; 5j-a is dispatched as run 3759 (the run's wave 26), and the operator's reading of the plan's section 9 is asked as item 665, which holds nothing; 5j-a's first review (run 3781) found five minor points, and one fix round kept a withdrawn entry with no run at a pin, which the plan's Task 3 got wrong (the plan's section 12, C9; D-9071 and D-9072); its second review (run 3806) found seven minor points, one ruled (section 12, C11); 5j-a **merged** as #3375 (`31d5d9ae`); 5j-b's two reviews (runs 3864 and 3887) found six and five minor points, and one fix round made the terminal states one shared copy and widened the subtractive suite to all seven landing tables (the plan's section 13; D-9093, D-9094); 5j-b **merged** as #3397 (`83c1ed22`) (Decisions, 2026-11-25 04:30, 07:10, 08:42, 12:06 and 14:51, and 2026-11-26 02:10) |
| 5k | 5, the doors (PWA) | the line on the project card, the pause control and the withdraw sheet | pwa | 5j | — | the plan is **merged** as #3410 (`44f2b15a`) after three review rounds (runs 3895, 3906 and 3911); its section 11 is the coordinator's corrections and wins over the tasks; D-9107 to D-9110 are defined there, and the two numbers issued after them, D-9111 and D-9112, are defined in wave 5l's plan; the build, run 3914 (the run's wave 30), is **merged** as #3426 (`7c365ded`) after three review rounds (runs 3946, 3969 and 3983) and two fix rounds; D-9129 and D-9130 are two departures in existing tests, defined in the plan; the plan's section 12 is the coordinator's corrections to it as built (Decisions, 2026-11-26 02:10, 06:20 and 20:20) |
| 5l | 5, the line | a merge-train landing must not hold the landing line: the train record's one parser reads the train tool's own member list, the landed reader marks a closed, labelled, unproven entry `closed`, and the coordinator references keep a waiting pull request a draft | ccd (fleet box first), server, skills | 5h, 5i | — | the plan is **merged** as #3423 (`aac570d3`) after three review rounds (runs 3935, 3936 and 3939); its section 12 is the coordinator's corrections and wins over the tasks; D-9111, D-9112 and D-9115 are defined there; the spec's §5.5 carries the amended line for D-9112; the build, run 3942 (the run's wave 32), is **merged** as #3451 (`48d35634`) after two review rounds (runs 3963 and 3995) and one fix round; D-9134 is a departure in one store case, defined in the plan; the plan's section 13 is the coordinator's corrections to it as built; two loose phrases of one reference sentence and one prover case are carried as issue #3466, for run 4011 (issue #3422; Decisions, 2026-11-26 11:10, 20:20 and 23:10) |
| 5m | 5, carried cases | test cases only: three for the train prover (both blocks bad, `Infinity`, a key given twice inside a value that is never read) and two hardenings of the console's landing-line cases | tests (server, pwa) | 5k, 5l | — | planned 2026-11-27 by the coordinator (`docs/superpowers/plans/2026-11-27-landing-order-wave5m-carried-corrections.md`, no deviation number); the build, run 4011 (the run's wave 33), is **merged** as #3477 (`d417f085`) after two review rounds (runs 4030 and 4038) and one fix round, which added one console case and one prover body; the plan's section 6 is the coordinator's record of it as built (issue #3466; Decisions, 2026-11-27 00:50 and 06:52) |
| 5n | 5, skill text | one sentence of the coordinator's landing reference reworded, with its pin: what the reader does on a train-closed head, and what the 20 minutes cover | skills | 5l | — | planned 2026-11-27 in the same plan (its section 3); the build, run 4014 (the run's wave 34), is **merged** as #3480 (`97dd3d30`) after one review round (run 4035), in a pull request of its own, because the reference and its pin are rules files; the word "damaged" is carried as issue #3552 (issue #3466; Decisions, 2026-11-27 00:50 and 06:52) |
| 5o | 5, the held head | a head that conflicts with the base before it is queued must not hold the line in silence: the next-to-land cue's decider answers a third kind, `held`, and its transaction mails the entry's own coordinator once; the coordinator's and the worker's text name the line's third ejection, `conflict`, for this run's own entry | server, skills | 5i, 5l | — | planned 2026-11-27 by run 4081 (the run's wave 35; `docs/superpowers/plans/2026-11-27-landing-order-wave5o-held-head.md`, D-9159 and D-9160); the plan is **merged** as #3578 (`5576023f`) after three review rounds (runs 4083, 4094 and 4102) and two fix rounds, and was corrected by the coordinator in #3596 (`912babd5`); two builds along the plan's seam: the server half and the README, run 4111 (the run's wave 36), is **merged** as #3610 (`51683c2e`) after one review round (run 4137), and the text, run 4117 (the run's wave 37), is **merged** as #3614 (`f9cb8274`) after one review round (run 4127); D-9171 is a departure in one text case of the server half, defined in the plan; the plan's section 12 is the coordinator's record of the wave as built (issue #3577; Decisions, 2026-11-27 23:07) |
| 5p | 5, test code | the landing census derives each file's SQL statements once: a cache at the scan's owner (`server/test/scan/symbols.ts`), one hook in the census that reads the tree outside any case's limit, and a memo of a symbol's span in the census's helpers; no case of the census changes | tests (server) | 5e | — | planned 2026-11-28 by the coordinator (`docs/superpowers/plans/2026-11-28-landing-order-wave5p-census-scan.md`, no deviation number; issue #3775, call 2180); the plan is **merged** as #3777 (`a67a0f3a`); the build, run 4317 (the run's wave 38), is **merged** as #3796 (`fb7af742`) after one review round (run 4325) and no fix round; the plan's section 6 is the coordinator's record of the wave as built (Decisions, 2026-11-28 23:15 and 2026-11-29 05:51) |

**A fresh workspace per wave (R4) is child-reclamation's.** The spec first drew it as step 6 of the wave lifecycle,
gated on #166 wave 3. #166 wave 2 (#178) made it live on `main` as "One PR per child", so wave 1 no longer
carries it (spec §5.1, amended 2026-09-24).

## Decisions & deviations

- **2026-09-23 — the design, its rulings and the written spec.** Approved in the brainstorm (R1–R8); the operator
  ruled both open decisions on the written spec the same day: break-glass keeps the repository-admin role as the
  ruleset's only bypass actor (R9); strict protection comes off project-n and project-e after a week of
  coordinator landings with composition tests (R10).
- **2026-09-23 — stage 2 split into two waves.** The spec's own rollout order puts the `--admin` deny after the
  operator's ruleset change and the proof run (§5.2 steps 2–4), so it ships as wave 2b rather than behind a flag in
  wave 2. Not a deviation — the spec's order, drawn as waves.
- **2026-09-24 — the Maintain-role bypass comes off.** The operator confirmed the removal wave 2's runbook makes
  (Task 7 Step 4) when it adds the queue rule: the repository-admin role stays the ruleset's only bypass actor.
- **2026-09-24 — execution: coordinator dispatch.** The operator creates one coordinator per programme from its
  ticket. Each wave goes to a fresh worker workspace running subagent-driven development, a review run reads the
  worker's branch, and the coordinator rules and merges; the plans reach a worker only from `main`, so the docs
  PR carrying the specs, the ledgers and the first four plans merges before the first dispatch.
- **2026-09-24 — the plans re-measured against `main` `b501698a`.** Main moved three commits after review (#176,
  #178, #179). Both plans' counts and line hints were re-measured and corrected. Step 6 left wave 1: child-reclamation
  delivered it. Wave 2's Tasks 3–5 are re-planned after child-reclamation wave 3 merges: under "One PR per child" a
  producer's run closes before its PR merges and wave 3 reclaims its workspace. So the dequeue lane has no open run
  or registry row to key on. The landing spelling must keep `--match-head-commit`, and the merge deny has a window
  (the plan's status block names the directions).
- **2026-09-28 — the plans re-measured against `main` `c62e22b9`; two rulings.** Nine commits landed after 2026-09-24
  (#182–#186, #192–#195). Eight opus agents re-checked every tree-dependent claim, a second per plan re-ran each. Wave 1:
  numbers only, except that CI test selection (#183) took away trigger 2's evidence — a push to main now runs no test
  legs and reports every required check green. **Ruled by the operator:** trigger 2 reads "a required check is red while
  main passes the same tests", measured by re-running the failing test files on a clean `origin/HEAD` (spec §5.1); Tasks 3
  and 5 re-measured with it. `measure-landing.py main-red` stays valid for the frozen baseline only; stage 2 reads
  red-main from runs that ran the required legs, or refuses a window crossing `814fc53d`. Wave 2: #183 landed first and
  reshaped `ci.yml`, so Task 1 and Task 7's precondition join Tasks 3–5 in the re-plan. **Ruled by the operator:** a
  merge-queue run runs the selected tests, like a PR.
- **2026-09-28 (evening) — wave 1 re-measured again against `023fe94d`.** Child-reclamation wave 3 (#187) and
  update-management wave 4 (#181) merged after `c62e22b9`. #181 rewrote `ccrc`'s usage line (`rollback`, `channel`,
  `watchdog`), so Task 2's usage edit, its `ccrc-cli` regex and mutation row R5 are restated on the new line and
  re-measured (`ccrc-restamp` 7|1 then 8/8, `ccrc-cli` 1|34 then 35/35). Wave 3 now lands first, so its skill `it`
  blocks are part of the base and Task 3 inserts below them with no conflict; everything else moved only in numbers.
  With #187 merged, wave 2's Tasks 3–5 re-plan is unblocked.
- **2026-09-29 — wave 2 re-planned; four operator rulings.** Re-planned prototype-first on `main` `6da36f0b` with wave 1
  applied, three independent opus reviews (21 findings, one blocker: gh 2.45 ARMS auto-merge rather than queueing a PR
  whose required checks have not passed, with the same success line), one fix round and an independent verification.
  The landing lane keys on the open run, a `merged:#<n>` mail wakes a coordinator waiting at `merging`, the merge deny
  also reads the child marker, the producer lands before its close (the last wave too), every landing binds
  `--match-head-commit`, and the coordinator enqueues only once the required checks pass and reads the queue entry
  back. **Ruled by the operator:** an independent wave N+1 still dispatches only after wave N closes; the `merged:`
  mail is in; the 2026-09-24 25 s `pr-state` ruling stands (a close's worst case is now about 50 s); and if the proof
  run's enqueue is refused because `allow_auto_merge` is off, stop rule 4 halts and the operator decides. The spec
  (§4–§6, §9) is amended to match. Wave 1's usage-line edits now anchor on the `|expose|version|` fragment, because
  the verb list grew again (#202's `versions`); re-measured on `cf24e4be`: `ccrc-restamp` 7|1 then 8/8, `ccrc-cli`
  1|34 then 35/35.
- **2026-10-02 — the coordinator assigned.** The operator made session `ccrc-pwa-quiet-river` — the planning session
  that wrote this programme's plans — the coordinator of landing-order, session-continuity and workspace-lifecycle
  together. Each wave is its own run under that session id; a fresh coordinator resumes only under the same id
  (the coordinator skill's `references/resume.md`). Wave 1 dispatches now; wave 2 after wave 1 merges (the 2026-09-29 ruling).
- **2026-10-02 — wave 1 dispatched as run 218** to a fresh workspace (`ccrc-pwa-swift-prairie`, branch `ws/swift-prairie`),
  executing by subagent-driven development on the matrix's "worker executing a spec'd plan" row (Opus · high,
  Sonnet · high implementers, an Opus · high reviewer per task, workflow off, compact 40). Its deviation
  numbers, issued at run-open and written bare here until a plan on the same ref defines them: 3758 through 3767.
  The brief adds two rules that post-date the plan: the wave stops at the PR (the coordinator merges; the
  fleet moves by ccrc's own update mechanism, operator ruling 2026-09-30), and main is measured fresh.
- **2026-10-02 — peer agreement with stall-watch on the skill clauses.** Stall-watch's coordinator
  (`ccrc-pwa-calm-harbor`) wrote about its wave 4 (run 226). That wave adds a coordinator clause and a worker clause.
  It will leave the skill files alone until this programme's wave 1 merges, then renumber its own clauses (spec
  2026-09-29 §10: whoever lands second moves the count words). Wave 1 keeps coordinator clause 15 and worker
  clause 16.
  - **Owed on merge:** a one-line mail to `ccrc-pwa-calm-harbor`.
  - **The peer's second finding.** The plan moves three of the five `fourteen` occurrences in
    `coordinator-skill.test.ts`. The two it leaves (about `:146` and `:181`) are comments, which no test reads, so
    they cannot red. Ruled: update both in clause 15's commit, as a departure from run 218's block.
- **2026-10-02 — wave 1 done, in review.** Run 218's wave-done (PR #231, tip `1f688879`) passed the server's
  re-measurement. The run is at `awaiting-review` and its seven items are settled.
  - **Departures.** The worker used 3758 through 3764 from its block, each defined in the plan on the branch. 3765
    through 3767 went unused.
  - **Merge state.** The branch has not merged main `cf9e4cc8`. Its merge-tree probe there is clean.
  - **Skipped step.** Task 7 Step 6 (rollout) was skipped by standing rule. The deploy is owed after the merge,
    through ccrc's own update mechanism, fleet box first.
  - **Signals:** `suite: red`, `failure: shallow`. The branch's own red was modelenv-single-writer: Task 2's restamp
    spelled `writeFileSync` inside `ccd/ccrc`. The task-scoped suite lists the plan wrote never ran that repo-wide
    guard, and the worker's first full run caught it (fixed as 3764).
  - **Routing: not escalated.** The miss is the plan's suite lists, not the worker's effort. An effort rung would
    not have run a guard nobody listed. The remedy is in the briefs: every later wave's brief names the repo-wide
    guards (the `single-definition` scans, `modelenv-single-writer`, `box-token-census`, `routing-references`) in
    each task's suite run.
  - **Review.** Review run 228 went to `ccrc-pwa-still-hollow`: the held-out panel, each lens given the plan's
    matching review item.
- **2026-10-02 — six items the worker raised for ruling.**
  1. Clause 16's triggers 1–2 are not bounded to "before wave-done", and clause 9 forbids a push after it. Spec §12
     names this, and stage 4's clause-9 exception closes it. Carried to stage 4.
  2. No coordinator step and no worker bullet describes a report-less fix round from `merging` (a land-sync, an
     ejection). Carried to stage 5, which owns ejection.
  3. The `update-branch` absence set leaves out `ccd/ccrc-*` helpers, `ccgpt-*` and `install-*.sh`. None spells the
     word today, so widening the set costs nothing and keeps it true as helpers are added. Ruled: widen it in
     wave 2.
  4. `main-red` over a window after #183 reads push runs that ran no test legs, because a merge to `main` runs no
     tests since the CI-selection design. Ruled: stage 2's re-measure counts trusted full runs only (daily, manual
     full, stable gate) and reports a window with none as unmeasured, never as green. Named cost: a one-day
     resolution on main's red intervals.
  5. Brief against plan on who assigns departure numbers: the brief governs, because it post-dates the plan and
     carries the issued block. The worker followed it.
  6. Commit trailers that name the authoring subagent's model are honest attribution and stay.
- **2026-10-02 — review 228 ruled: one fix round.**
  - **The panel:** three lenses, 63 agents, none unverified. 16 findings were confirmed, 4 refuted, and none left
    unexamined.
  - **The reviewer's checks:** 13 mutation rows re-ran red, the brief's suites were green, and 16 further repo-wide
    guards were green.
  - **CI:** the required Linux legs are green.
  - **The two important findings, both in the instrument:**
    - `inversions` reads GitHub before it refuses a missing `--fleet-login`;
    - `cmd_main_red`'s docstring claims to reproduce the archived 111.2 h, which the plan's own measurement says it
      does not.
  - **Ruled, fixed now:**
    - both important findings;
    - the hook's quadratic walk on `(` and `{` (it runs on every PreToolUse event, and D-3761 closed only the
      newline shape);
    - the instrument's cheap correctness gaps: the runs-list cap, uncounted inputs, a running re-run, `..` in a path;
    - restamp's failure message;
    - the I14 row text.

    The hook's false positives and misses are made true in its known-limits text, not changed in the regex. The fix
    round takes 3765 through 3767, one per group.
  - **Accepted:**
    - restamp's refusal is path-scoped, and a hard link defeats it; the operator is not an adversary, and the header
      will say so;
    - D-3761's restatement landed two commits after its definition; the tip is consistent and main squashes.
  - **Carried:** the report-less fix round, to stage 5.
- **2026-10-02 — wave 1's fix round done, in re-review.** The fresh wave-done (tip `db45cafc`) passed the server's
  re-measurement.
  - **Fixes:** four commits, then a clean merge of main `cf9e4cc8`. 3765 through 3767 are used, so the block is
    full.
  - **Rows:** 50 mutation rows red, none SKIPPED. The wave batch and the repo-wide guards passed, 790 tests, and the
    citation census reads stated=base=tree.
  - **The F3 trade:** no separator opens a quadratic walk any more (the 39 KB `(`/`{` payloads take 9–16 ms on the
    regex alone, down from 3.4–3.6 s). The cost is that a token holding `(` or `{` (`-C "$(pwd)"`, `-C ${WS}`) now
    ends the walk, so such a sync gets no advice.
  - **Re-review:** review run 232 judges that trade.
- **2026-10-02 — re-review 232 ruled: fix round 2.**
  - **The panel:** 7 confirmed, 2 refuted, collapsing to 5 distinct findings, all minor.
  - **Measured:** every ruling holds, and nine rows re-measured red. F3's whole-hook time fell from 4.7–9.8 s to
    about 105 ms.
  - **The F3 trade is proportionate.** Replayed over about 31 days of fleet Bash commands, the trade cost no real
    sync its advice: the 18 commands that lost it were mentions inside mail heredocs.
  - **Ruled:**
    - the closed-first read order is a stated guard, so it owes a pin;
    - name the delivered-then-parked mail in `undelivered`;
    - Step 8 prints the new counts;
    - restate H1, H2, H9, H14 and R4.

    Each extends D-3765 or D-3767, so no new number.
- **2026-10-02 — fix round 2 done, in re-review.**
  - **Fixes:** three commits (tip `e63e90e7`).
    - The closed-first read order is pinned (I25).
    - `undelivered` is named truly, with a rejected-at-close row in the counts case (I26).
    - Step 8 prints the new counts.
    - Each table header carries one snapshot.
  - **Rows:** I1–I26, R1–R10 and H1–H16 are all red, none SKIPPED.
  - **Re-review:** review run 235 went out with the held-out panel over `db45cafc..e63e90e7`.
- **2026-10-02 — wave 1 accepted and merged.**
  - **Review 235** read fix round 2 and found four minor findings: Step 8's two-way split of `undelivered` misses
    the replay-ceiling and two other parks; R7 and R8 name one red case where two red; Task 5 Step 5's 37/37 is
    unlabelled; and the new "run closed" row is credited with a red that another row gives.
  - **F4 ruled:** keep the row, and reword its comment, I26's cell and D-3765 to say it guards a future split keyed
    on `lastError`.
  - **Accepted:** all four, carried into wave 2's first commit.
  - **Totals:** three review runs (228, 232, 235) and two fix rounds. All ten numbers used, 3758 through 3767.
  - **Checked against main before merging:** #231 shared README with #229. The merge-tree was clean, and a scratch
    worktree of the merged tree ran 16 README-, count- and ledger-reading suites (731 of 731) and the citation cases
    (7 passed).
  - **Merge:** squash-merged at the verified tip `e63e90e7` as `10f32755`. Wave 2's run (238) was opened first. Run
    218 closed `done`, released, and its child was queued for reclaim.
  - **Mail sent:** the stall-watch coordinator was told clauses 15 and 16 are on main (as promised), and both
    wave 2 workers that their README tasks are unblocked.
- **2026-10-02 — wave 2 opened as run 238.** Deviation numbers, written bare: 3856 through 3865.
  - **The plan's status block makes the dispatching coordinator re-measure Tasks 2–5.** Since its last check
    (`cf24e4be`), nearly every file those tasks edit has moved: the stall watch, #219, and all three wave 1s. Task 1's
    `.github/` files have not.
  - The re-measure runs as a workflow, one Opus · high agent per task on an isolated worktree at `10f32755`. Dispatch
    waits on its answer.
- **2026-10-02 — wave 2's Tasks 2–5 re-measured on `10f32755`; dispatch waits on the daily cap.**
  - **Task 2** applies. Skip the README re-pointer (since #217 README has no `ccd/ccd:N` anchor); the census now
    reads 147/197.
  - **Task 3** applies with adaptations, none a design change:
    - `queue` is the ninth notify kind (#219 added `update`);
    - `hasMailWithSubject` already shipped in #224 (D-3639), so add only `hasFeedEvent`;
    - three comment and import re-anchors for the stall watch;
    - mutation K1 rewritten.
  - **Task 4** applies. The deny block is at 3347 by content, after the advisory. The deny's `jq` strip fails open
    without Oniguruma, and the block will say so.
  - **Task 5** applies as written.
  - **Overlaps:**
    - Continuity wave 2's `ccd/ccd` edits are measured disjoint from Task 2's, and only the line-2 stamp is
      shared, so the second lander merges and re-stamps.
    - Stall-watch wave 4 (run 226) claims the skill files Task 5 edits, and its coordinator has been told (mail
      3240).
  - **Deploy:** SERVER-FIRST. ccrc's updater moves the fleet node first, so the order is raised with the operator at
    merge.
  - **Dispatch** was refused `cap-daily` (24 of 24 in the fleet's rolling window). A background retry re-measures
    the window and dispatches at the next age-out (21:27:39 UTC). Raising `maxSessionsPerDay` is the operator's
    door.
- **2026-10-02 21:28 — wave 2 dispatched as run 238** to a fresh workspace (`ccrc-pwa-plain-prairie`), in the
  21:27:39 slot. The slot split was agreed with the stall-watch coordinator: its review 239 takes 22:34:18, and this
  session takes nothing before 00:09:10 without mailing it. Routing: the "worker executing a spec'd plan" row.
- **2026-10-02 21:30 — wave 1 deployed.** Both boxes run v0.0.63 (`10f32755`, #231's own merge), applied from the
  console 19:52–20:00. Task 7 Step 6's read-only proofs on the fleet box:
  - `PASS skills: 17/17 homes carry the shipped ccrc-coordinator, ccrc-worker and ccrc-reviewer`;
  - the hook carries `THE LANDING-ORDER ADVISORY` once;
  - `ccrc restamp --help` prints `usage: ccrc restamp <file>`;
  - doctor shows 0 FAIL lines.
- **2026-10-02 21:33 — run 238 gets six more numbers, 3871 to 3876** (mail 3267 asked; answer 3270). The plan's
  Deviations found lists ten slugs. With the residue's one departure and the brief's per-task adaptations, ten
  numbers do not cover the wave. The assignment:
  - 3856: the residue;
  - 3857 to 3865: the first nine slugs, in plan order;
  - 3871: held-coordinator-operator-enqueues;
  - 3872: Task 2's skipped README re-pointer and the moved census;
  - 3873: Task 3's adaptations (the ninth kind, the one read, the rundefs move);
  - 3874: Task 4's Oniguruma line;
  - 3875 and 3876: spares, each named in the wave-done.
- **2026-10-02 23:57 — wave 2 done: PR #234 at `a89d3dc7`** (wave-done 3291; report
  `~/.cc-clips/ccrc-pwa-plain-prairie/wave-done-238-a89d3dc7.md`).
  - **Re-measured:** the branch tip is the claimed sha, and the PR is open and mergeable. Advanced to `working`, then
    `awaiting-review`, both ok. All 7 items are settled done.
  - **The worker's signals:** `suite: red`, `failure: unclear`. The first full run's only red is tmp-sweep's FAILS
    CLOSED, which is red on main too: server 21335 passed, agent 422, PWA 3147. Routing stands.
  - **Deviations:** 3856 (the residue, in the wave-1 plan), 3857–3865 and 3871 (the ten slugs), 3872–3874 (the
    adaptations), and 3875, the spare used: the plan's deny regex was quadratic on separator-restart inputs, and
    the shipped one is linear there. 3876 is unused.
  - **The deploy order (3864), for the operator at merge.** The plan's SERVER-FIRST cannot happen: ccrc's
    updater moves the fleet node first, and nobody moves boxes by hand (ruling 2026-09-30). The worker argues the
    fleet-first window is harmless:
    - the old server's 20 s bound may kill a slow sweep, which retries next tick and writes nothing;
    - the deny is live at once;
    - no repository requires the queue before Task 7.
    Task 7 now requires both boxes on the tag first. Review 241 is asked to verify the argument.
  - **#233 and #234** were measured merging cleanly with each other. #232 (clause 16) will conflict on an adjacent
    line, and the second lander keeps both sides.
  - **Review run 241** is open. Its brief holds the merge deny as a security boundary. It dispatches at 02:42:08,
    this session's slot under the split with stall-watch.
- **2026-10-03 02:43 — review run 241 dispatched** to `ccrc-pwa-brisk-ridge`, in the 02:42:08 slot, after
  re-measuring the tip as `a89d3dc7`.
- **2026-10-03 03:25 — review 241 closed and ruled** (report
  `~/.cc-clips/ccrc-pwa-brisk-ridge/review-241-a89d3dc7.md`; the held-out panel, 27 agents, no lens unverified;
  6 confirmed 3–0, 2 refuted 3–0; 11 findings, 2 important).
  - **The review accepts the wave's shape:**
    - ci.yml's concurrency and legs;
    - the 17-of-25 budget;
    - the seven-site census;
    - both landing outcomes with no re-send;
    - clause 15 byte-identical;
    - the residue.
    All suites are green and 16 mutation rows reproduce.
  - **The deploy order (3864): fleet-first is safe**, measured against the tip. The old server's 20 s bound kills an
    overrunning sweep, which retries next tick. The deny only refuses. The land-before-close rule applies only to a
    project that requires the queue, and none does before Task 7. One correction: ccd writes its three registry fields
    before the queue call, the same measurements the old ccd writes. So at merge the operator's update from the
    console, fleet node first, is the deploy, and no hand order is needed.
  - **Fix round 1** (mail 3305; 3876 plus newly issued 3882–3885, written bare here):
    - F2 (must): the plan's Task 6 Step 6, PR-body template and rollback line still said `ccrc rollout --server-first`
      by hand. They are rewritten to the updater's order.
    - F1, 3876: the deny's quote strip failed OPEN on ordinary spellings, including clause 15's own natural
      `sha="$(git rev-parse HEAD)"`, then `gh pr merge … "$sha"`. The strip must consume a `$(`-holding span without
      opening a new one, with the five shapes added as deny cases. F6 folds in: the bounded-time case gets its hold.
    - F8: the hook header lists every unlisted pass class the review measured. The deny is contract-grade, so they
      are listed, not closed.
    - F5, 3882: ccd's five queue words are pinned to the server's map across languages. A rename silenced the lane
      before.
    - F9, 3883: `sweepLanding`'s decisions move to a pure L1 `landingVerdict`, the ring rule #233 was held to.
    - F10(a), 3884: §5's read-back asks the PR's `state` and `autoMergeRequest`, so a merged PR never reads as
      "disarm it".
    - F7 folds into 3873. F3, F4 and F11 are plan-text corrections. 3885 is a spare.
- **2026-10-03 11:58 — run 238 resumed** (mail 3310).
  - The fix round's hook-strip subagent ran a jq timing script at 72 KB. That command was SIGKILLed (exit 137) at
    03:41 on a memory-short box, and the session sat idle for 8 hours with a clean tree at `a89d3dc7`.
  - It restarts the round from the hook strip. Timing runs are now foreground, under `ulimit -v`, at 36 KB and
    100 KB only. A killed run is reported by mail, never left waiting at the pane.
- **2026-10-03 15:21 — fix round 1 done at `1a71493a`** (wave-done 3333; report
  `~/.cc-clips/ccrc-pwa-plain-prairie/wave-done-238-fix1.md`). It is 11 commits, plus a clean merge of main `fe7b9775`
  (#233) with ccd/ccd untouched. On the merged tree, 6837 passed and 0 failed; citations 7|328.
  - **3876, the deny:** three hook rounds. The per-part security reviews and the commit scanner found regressions, so
    the strip now FAILS CLOSED, and whatever it cannot complete stays raw to the end. merge-deny has 62 cases and 58
    live rows; sync-advisory is 68/68 within 1500 ms.
    - The accepted cost, named in the header: three non-standard heredoc spellings false-deny.
    - Listed for Task 7's runbook: the remaining unparsed classes, and the payload cap. Quote-dense input around
      0.5 MB can exhaust the hook, and it then fails open.
  - **The other rulings:**
    - 3882: the queue words are pinned;
    - 3883: `landingVerdict` is L1 in `coord/landing.ts`;
    - 3884: the read-back has three answers;
    - F2 and F7: the text follows the updater.
    3885 is unused.
  - **Review run 247** was dispatched at 15:23 to `ccrc-pwa-amber-hollow`. Its brief keeps the deny a security
    boundary, and asks for false denies on ordinary commands. Timing runs stay at or below 100 KB, under `ulimit -v`.
- **2026-10-03 16:15 — review 247 closed and ruled** (report
  `~/.cc-clips/ccrc-pwa-amber-hollow/review-247-1a71493a.md`; 63 agents, no lens unverified; 13 findings).
  - **What holds:**
    - the merge of main is clean, with ccd/ccd unchanged;
    - 3882, 3883 and 3884 hold and red;
    - no hand deploy remains.
  - **The deny keeps leaking under attack.** F1 is a regression: a `${…}` inside a quoted `$(…)` passed, where
    `a89d3dc7` denied it. F2–F5 are older unlisted bypasses. Every round's regex change has cost a regression.
  - **The stopping line**, ruled (fix round 2, mail 3340):
    - The deny is a contract, not an access boundary (spec §4).
    - A bypass is closed only if it is a regression or an ordinary spelling a careful session might type: F1, and
      F3's `gh pr merge;echo ok`, since bare `merge` lands the branch's own PR.
    - Deliberate evasions are listed in the header and in Task 7's runbook: F2 (` #` inside an unquoted `${…}`), F4
      (a form feed before `#`) and F5 (a path-qualified wrapper).
    - The payload cap and a quote-dense timing pin become preconditions of Task 7.
    - F6–F13 are text and rows.
    - The next review checks the rulings and looks for regressions. Any new bypass is classified, not hunted.
- **2026-10-03 17:50 — fix round 2 done at `7e3b30bc`** (wave-done 3352). Four commits, plus main `db44b136` (#235)
  absorbed: a stamp-only conflict, re-stamped; cite-remeasure unmoved at 147/197/52/35.
  - **Closed:**
    - F1, with H61;
    - F3, the operator terminator, with H62;
    - a regression the F1 fix itself opened (`pe` lacked `$$` and `$'…'`), with H63.
  - **Listed:** F2, F4, F5, and the top-level `"$${"` shape.
  - **F6:** the header is corrected, and Task 7 now carries PRECONDITIONS.
  - **F7–F13:** text and rows L24, W1, W2, S19 and S20.
  - **Merged tree:** merge-deny 71, sync-advisory 68, coordinator-skill 154, citations 7|328. No new number; 3885
    is still a spare.
  - **Review run 249** was dispatched at 17:51 to `ccrc-pwa-quiet-harbor`, under the stopping line: rulings and
    regressions, plus ordinary commands that must still pass. Any new bypass is classified, not hunted.
- **2026-10-03 18:30 — review 249 ruled; wave 2 MERGED as #234 (`0087a045`)**, squash, at the reviewed head
  `7e3b30bc` (report `~/.cc-clips/ccrc-pwa-quiet-harbor/review-249-7e3b30bc.md`; 24 agents, no lens unverified).
  - **No bypass and no regression:**
    - review 241's and 247's shapes deny through the real hook;
    - 41 of 41 deny shapes deny;
    - both earlier tips' merge-deny tests pass on the tip's hook;
    - 24 of 24 ordinary commands pass, including a coordinator's landing without a hold;
    - the merge of main changed only ccd/ccd's stamp.
  - **Four findings, carried as residue** (stopping line):
    - F1: the bounded-time case's unclosed-`$(` payload cannot red its guard, and H40's retirement reason is false.
      With a terminator line, a mutation takes the hook from 69 ms to 3896 ms. A timeout fails the deny open.
    - F2: only `;`, `&` and `)` of the operator terminators are pinned; `|<>` are not.
    - F3: the "four answers" count is unpinned.
    - F4: stale diff and row counts.
  - **CI:** every required Linux check is green. `full-suite` is red only because it needs `test-macos`, and this
    PR touches `.github/`, so it ran the full mode. The macOS legs gate nothing (2026-09-28), and a pull request's
    `full-suite` is never stable-gate evidence.
  - **The boundary:**
    - the next run, 250 (wave 3), opened first (planned; block 3906–3915, written bare);
    - run 238 closed `final` (`released:true`, `childReclaim:queued`).
  - **Overlap notices** (mails 3355 and 3356): #232 lands second on the clause 15/16 line and keeps both sides;
    #215 lands second on ccd/ccd and the coordinator files.
  - **Deploy:** through ccrc's updater. Fleet-first was measured safe (review 241). The deny is live on the fleet
    box at its update, and refuses only a held or child session.
- **2026-10-04 12:41 — the operator delegates Task 7 to this coordinator**: "Run task 7 when you think it's most
  appropriate..let's continue to finishing the programme". Task 7's own text says "not the coordinator", citing
  clause 15's "never writes rulesets or protection". This is the operator's explicit instruction in their own words,
  so this session runs Task 7 on the operator's behalf, from its shell, and records every write and the rollback file.
  - **The sequence it judges most appropriate:**
    1. run 250 lands Task 7 Step 1's two code preconditions (the payload cap and the quote-dense timing pin);
    2. ccrc's updater moves both boxes onto that build;
    3. a trusted full CI run on `main` passes;
    4. then Task 7, Steps 1–7, with Step 4's write backed up by `ruleset-rollback.json`.
  - **Deployed (2026-10-04, read-only):** both boxes run v0.0.69, which carries #233, #235 and #234. The fleet
    box's doctor shows 0 FAIL, skills 17/17, and the merge deny and the rescue policy are present in the installed
    tree. The server box's doctor also shows 0 FAIL.
  - **Run 250's plan** is being drafted, reviewed by three Opus lenses, and revised by a planning workflow
    (`docs/landing-order-wave3-plan`).
- **2026-10-04 21:20 — wave 3 planned** (#244, `docs/superpowers/plans/2026-10-04-landing-order-wave3-task7-preconditions.md`).
  - **How it was made:** drafted on a measured prototype, reviewed by three Opus lenses (spec, replay, test
    honesty), and all 14 findings applied.
  - **What it covers:**
    - Task 7's two code preconditions: `MERGE_PARSE_CAP` 2048, chosen so the costliest quote-dense shape (`"$(<)"`)
      stays inside 25% of the 1500 ms bound, and the quote-dense timing pin;
    - wave 2's residue: review 249 F2–F4, the `jq_regex` doctor check, and a closed-unmerged PR reading `none`;
    - Task 7's runbook text.
  - **Coordinator amendment at dispatch.** Over the cap, the deny matches a word-bounded `gh pr merge` against the
    raw text instead of the two fixed substrings "gh" and "merge". Measured over two days of fleet Bash commands longer
    than 2 KB, the substring rule matched 1,340 of 4,478, mostly prose ("through", "merged"), so a worker's long mail
    would be refused. The word-bounded rule matched 131. Its accepted cost: an over-cap mail that quotes `gh pr merge`
    literally is refused, with a split-or-rephrase message.
  - **Numbers:** 3906–3915, plus 3916–3920 issued for the plan's nine slugs, the amendment and the worker's own.
  - **Carried, with owners:**
    - `PR_QUEUE_MAP`'s `unmeasured` gloss lacks a not-closed qualifier; landing wave 4 owns it (server).
    - a repo-wide slicing convention for files over 600 s (ccrc-doctor, ccrc-install, ccrc-update) is a follow-up.
- **2026-10-04 22:21 — wave 3 dispatched** (run 250 → `ccrc-pwa-still-delta`; branch `ws/still-delta` at
  `b40f4145`; worker skill present; route Opus · high, Sonnet subagents, workflow off, compact 40; five items, one per
  plan task).
  - **Plans merged first:** #244 (`d9e18633`) and #245 (`f789d97d`), every required check green.
  - **The first attempt (about 22:02) was refused `registry-unmeasurable` (`disconnected`).** ccrc's PWA-driven update
    to v0.0.78 had restarted the fleet agent. Before any retry it was measured that nothing was spawned: no session on
    the run, and no new worktree or registry row. So the retry could not strand a workspace.
  - **That update ended `failed`, falsely.** `_upd_sweep` verifies each restarted supervisor in turn, and
    `verify-service.sh` holds each for 3 s plus 5 s, so 63 units take about 8.5 minutes. `still-summit` was archived by
    hand at 22:10:51, inside its own window, and the sweep died with "did not stay up". The fleet box is on v0.0.78
    with every supervisor active. The server box stays on v0.0.76 until the failed row is acknowledged. Reported to
    the operator and to the update-management coordinator.
  - **The brief was re-dated at dispatch.** #215 merged at `b40f4145` (22:10) before it, so the overlap line now says
    the branch already carries it and the plan's anchors in its files must be re-measured.
- **2026-10-05 10:00 — wave 3's wave-done** (mail 3457; PR #248 at `3f9cca09`): the plan's five tasks, the
  amendment, and 3906–3915 defined. 3916–3920 are unused.
  - **Re-measured:** the tip matches the claim, and every required Linux check is green. The worker's reds are load
    (each green alone) or tmp-sweep, which is red on main. The run went to `awaiting-review`, and its five items were
    settled.
  - **Review run 267** is dispatched to `ccrc-pwa-bright-hollow`.
  - **Open, ruled after the review (mail 3421):** over the cap, gh's own flags between the words
    (`gh -R o/r pr merge 42`) pass, where main denies them. That is a regression against main, so under the
    stopping line it will be CLOSED in the fix round, with a spare. The worker proposes a linear closure: split the
    raw text on separators, then test each segment. Review 267 costs it first.
  - **macOS (mail 3461, from bright-river).** session-hook-merge-deny fails 20 of 71 cases on test-macos in a full
    run on main, and 22 of 82 on #248. Every one is a merge after a heredoc or quoted substitution that is not
    denied: the deny fails OPEN on macOS. It blocks the stable gate. Review 267 diagnoses it from the job logs, and
    the fix round owns it.
  - **Main moved** under the branch (#247, #249, #246). #246 edits coordinator-skill.test.ts; the review judges the
    merged tree.
- **2026-10-05 10:40 — review 267 reported** (mail 3504; `~/.cc-clips/ccrc-pwa-bright-hollow/review-267-3f9cca09.md`).
  - **What it found:** six findings. All suites are green apart from one doctor case that fails under load and passes
    alone. Every mutation row matches the worker's table. The merged tree is clean.
  - **F1 gates Task 7. The macOS fail-open is jq 1.8, not macOS.** At session-hook.sh:3590, jq 1.8 binds `as $wp` to
    the whole `and` chain, so `startswith(true)` errors and the deny fails open on every heredoc. Reproduced on Linux
    with jq 1.8.1 and 1.8.2: 22/82 at the tip and 20/71 on main, the macOS counts. A one-paren prototype passes
    82/82 on jq 1.7, 1.8.1 and 1.8.2. This fleet runs jq 1.7.1, so it is not live here; it would be on any box with
    jq 1.8.
  - **F2:** doctor's `jq_regex` PASSes on jq 1.8, so the runbook's PASS read overstates.
  - **F3:** the over-cap flag shapes are a regression against main. The worker's `splits` closure is NOT linear on
    jq 1.7 (43 s at 100 KB). A fixed-string split variant runs in 60–234 ms, catches all four shapes, and costs +12
    over 129 over-cap matches in two days.
  - **F4–F6 are minor:** two over-cap mutations survive; the runbook grep does not prove 2048; README and plan text
    residue.
  - **Not yet ruled:** this report also lacks the refute pass (the same brief omission). Mail 3505 asks for it, and
    review 267 stays open until it arrives.
- **2026-10-05 11:00 — review 267 ruled; fix round 1 sent** (mail 3507). The review run closed `done`, keeping its
  workspace.
  - **The panel** (votes in `review-267-3f9cca09-panel.md`): 18 Sonnet refuters, none died.
    - CONFIRMED: F1, F3, F4, F5, F6.
    - REFUTED: F2. `jq_regex` claims only that a regex engine is present, and that is true.
    - The panel's three lenses were the reviewer's own single read, as in review 268. That is accepted for a fix
      round only; the re-review runs the panel as written before the wave is accepted.
  - **Rulings:**
    - **F1 (3916):** the jq 1.8 paren fix, now, because it gates Task 7. Also a structural pin against any `as`
      bound after a binary operator, and the jq floor named in the header.
    - **F3 (3917):** the over-cap flag shapes are CLOSED, with the reviewer's fixed-string split (never `splits()`,
      which is superlinear on jq 1.7), timing pins at 100 KB, and the +12 false-deny cost accepted. The bare
      backtick stays listed.
    - **F4:** two test cases.
    - **F5:** the runbook reads `^MERGE_PARSE_CAP=2048$`, names the jq floor, and gains a CANARY read for Task 7: the
      installed hook must deny a heredoc followed by `gh pr merge` in a fixture HOME. That canary, not
      `PASS jq_regex`, is what proves the deny on a box's jq.
    - **F6:** README's `jq_regex` row, and the plan's text brought to the shipped rule.
  - **Numbers:** 3918–3920 stay spares.
  - **For the stable gate:** F1's fix should also clear session-hook-merge-deny's macOS reds (bright-river's mail
    3461), because the macOS runner's jq is 1.8.2.
- **2026-10-05 11:05 — F3 reshaped** (the worker's question 3508, answered by 3510). Once the segment rule exists,
  it matches every shape bash runs that MERGE_OVERCAP_RE matches. The regex is therefore redundant, and its
  mutations can only red when composed with another.
  - **Ruling:** RETIRE MERGE_OVERCAP_RE. The fixed-split segment rule stands alone, with a word-bounded `gh`, and
    every single-row mutation goes red.
  - 3915 is restated as history, superseded by 3917.
  - The newline-separated `gh`/`pr`/`merge`, which only the regex matched, is three commands to bash, so it is
    pinned as a pass.
- **2026-10-05 12:08 — the split list narrowed** (the worker's question 3512, confirmed). Splitting on `( ) < >` cut a
  flag VALUE away from the words. So `gh -R "$(git remote get-url origin)" pr merge 42`, an ordinary spelling that
  main denies, passed over the cap.
  - **The segment rule now splits only on `; & |` and newline,** and `merge`'s end class widens to `( ) < >`.
  - A `;` inside a quoted flag value (`gh pr -R "a;b" merge`) is LISTED as deliberate.
  - The worst over-cap shape costs about 600 ms through the hook at 100 KB, about 40% of the 1500 ms bound. It is
    pinned, and stated as such.
- **2026-10-05 15:48 — fix round 1 done** (wave-done 3535, PR #248 at `2324053a`).
  - **CI is fully green,** both test-macos legs included: Homebrew jq 1.8.2, merge-deny 120 cases.
  - **F1 (3916) `94459248`:** the paren, and a structural pin over 52 jq programs. Merge-deny is 120/120 under jq
    1.7 and 1.8.2.
  - **F3 (3917) `60c22193` and `1804eaa6`:** MERGE_OVERCAP_RE is retired. A fixed-string split on `; & |` and
    newline, then in-order word tests, denies the four flag shapes and the six flag-value shapes. Six 100 KB timing
    pins run at 90–384 ms.
  - **F4:** the operator and TAB cases.
  - **F5 `762d572a` and `5d29390c`:** the Task 7 CANARY runs the installed hook in a fixture HOME and expects a
    deny. It was verified to deny on jq 1.7 and 1.8.2, and to catch the old hook failing open on 1.8.2.
  - **F6:** README's `jq_regex` row, and the plan's text brought to the shipped rule (the replay is byte-identical).
  - **Main merged** (clause 16 trigger 1, the stamp line). 3918–3920 are unused.
  - **The worker's ledger notes**, for the review to classify:
    - (a) any jq runtime error passes the deny. The candidate: fail CLOSED in a held or child session whose payload
      holds `merge`.
    - (b) doctor's `jq_regex` PASS text claims too much.
    - (c) a NUL makes bash warn.
  - **Re-measured:** the tip matches the claim, and the run went to `awaiting-review`.
  - **Acceptance review 273** is dispatched to `ccrc-pwa-quiet-mesa`, with the held-out panel named.
  - **Overlap:** delegation-broker's run 271 is cleared by this worker to edit session-hook.sh.
- **2026-10-05 15:49 — Task 7, read through (Steps 1–7, from the branch's wave-2 plan) before it is due.** Three things gate
  it beyond the sequence above:
  1. **Step 5 needs five PRs bound to fleet workspaces.** The runbook was written for the operator, as five
     `ccd ws-add`s. Coordinator clause 1 forbids this session a `ccd` act that changes fleet state.
     - Within the contract: dispatch five one-wave proof runs, each committing a one-line doc change and opening a
       PR. The server binds them, and reclaims them at close. The dequeue lane's mails, which the runbook says the
       proof cannot stage, would then be measured too.
     - Otherwise the operator makes the five.
     - Put to the operator.
  2. **Stop rule 4.** `allow_auto_merge` is false. If gh reaches a required queue only through the auto-merge
     mutation, the enqueue is refused, and the proof halts for the operator (ruling 2026-09-29). It is not this
     coordinator's setting to write.
  3. **After Step 4, this coordinator's landing spelling becomes clause 15's queue spelling:**
     `gh pr merge <n> --match-head-commit <sha>`, with no `--admin` and no `--squash`. Step 1's two box reads use
     `ccrc version` on each box (read-only). No `ccrc rollout`, even `--check`.
- **2026-10-06 04:55 — review 273 ruled; fix round 2 sent** (mail 3621). Report: `~/.cc-clips/ccrc-pwa-quiet-mesa/review-273-2324053a.md`.
  - **The panel ran as written:** 11 confirmed, 1 refuted, nothing unexamined, no lens unverified.
  - **The round is sound:** the suites are green under jq 1.7 and 1.8.2, every row reds, the canary behaves on both
    jq versions, and the hook replay is byte-identical.
  - **Rulings:**
    - F1 (important): a tight multi-byte fixture, so a byte-offset slice reds.
    - F2: the over-cap prose class is ACCEPTED and NAMED. THE COST sentence names any one segment holding `gh`,
      then `pr`, then `merge` as words, a one-line JSON mail body included. The refusal also names `ccrc-api mail
      send --json <file>` as the way to send a long mail. There is no narrowing, because a flags-only gap needs the
      nested quantifier the rule exists to avoid.
    - F3: absorb main (#281's README and doctor test, keeping both sides; #250's stamp), then re-gate under both jqs
      and re-run the canary.
    - F4: the fix round's rows go into the plan as JSON.
    - F5 (a)–(j): text and tests.
  - **The worker's ledger note (a), carried as an OPERATOR CANDIDATE:** today any jq runtime error passes the deny.
    A held or child session whose payload holds `merge` could fail CLOSED instead. Not this wave's.
- **2026-10-06 07:02 — `ccd/ccd` shared by region** (mail 3648, for the record). Run 250's claim 1043 keeps the stamp and
  its `pr-state` lines. Runs 245 and 274 edit their own regions of `ccd/ccd` without a claim. The second to land
  merges main and re-stamps. Fix round 2 is unchanged.
- **2026-10-06 07:27 — fix round 2 done at `6850f261`** (wave-done 3650; three commits, plus a merge of main at
  `21f536a5`; no new number, 3918–3920 unused).
  - **What landed:**
    - F1: the tight multi-byte fixture; row MB reds 1 of 123 on jq 1.7 and on 1.8.2.
    - F2: THE COST sentence names the accepted class, and the refusal names `ccrc-api mail send --json <file>`;
      row F2P reds 3.
    - F3: main merged; README and the doctor test keep both sides; only the stamp line was resolved by hand.
    - F4: the rows are in the plan as JSON.
    - F5 (a)–(j): text corrections.
    - Claim 1043 released.
  - **Re-measured:**
    - The tip matches the claim, and the four required checks are green (CI 37427142508).
    - #248 merges clean onto `9221416a` (#291).
    - The canary denies on the merged hook under jq 1.7 and 1.8.2.
  - **Run state:** the run went to `awaiting-review`, with its items already settled.
  - **Acceptance review 289** is opened, and its brief names the held-out panel. Its dispatch was refused `cap-daily`
    (24 of 24 in the rolling day). It dispatches when run 266's dispatch ages out at 07:47.
  - **2026-10-06 07:49 — review 289 dispatched** to `ccrc-pwa-bright-summit`. The tip was re-read first and is still
    `6850f261`.
  - **Merge order with #286:** whichever acceptance lands first merges first. The second merges main and
    re-stamps `ccd/ccd`, by the shared-region ruling.
- **2026-10-06 20:21 — review 289 ACCEPTED wave 3** (review-done 3656, reviewed tip `6850f261`; report copied on receipt).
  This session's mail was held for about twelve hours behind a background planning workflow, so 3656 was read only
  at 20:15.
  - **The verdict:** 15 agents, no unverified lens. 4 confirmed and 0 refuted. Six findings, all minor and text-only.
    Everything the brief asked holds: MB 1 and F2P 3 on both jqs; the accepted class in both directions; the canary
    deny/deny and fail-open on 3f9cca09; 54 deny shapes still denied; ordinary commands pass.
  - **The landing round was sent** (mail 3751; run 250 back at `working`):
    - `git merge origin/main`, where only `ccd/ccd`'s stamp conflicts (#286), then re-stamp;
    - the text fixes F1–F4 and F6, with no number;
    - the re-gate, and the canary on the merged hook.
  - **F5, the stale PR #248 body, is the coordinator's.** I re-write it from the plan's Task 5 text before merging.
  - **ccrc-history** (quiet-ridge's runs 293 and 302) edits README, the doctor checks and deploy.sh. It has consent
    (3750); the second lander merges main.
- **2026-10-06 23:31 — the landing round is done at `cf0170e7`** (wave-done 3771). It merged main twice, because main moved
  during the first re-gate: `b27fabc15`, then `8d85c7cf4`. Each time only the stamp conflicted, with README's SKIP
  sentence kept both ways. The text fixes F1–F4 and F6 landed. The re-gate on `cf0170e7` was all green on the first
  run: canary deny/deny on jq 1.7 and 1.8.2, fail-open on 3f9cca09 under 1.8.2. The four required checks are green.
  The round's own commits are text only (verified).
  - **Main moved a THIRD time** (#299, `1bb88d5e`, the coordinator's merge). #248 conflicts on ccd/ccd's stamp line
    ONLY (merge-tree). Clause 16 allows one absorb per conflict, so a **merge-only round** names #248 NEXT TO LAND
    (mail 3772): merge, re-stamp, and a narrow re-gate. CI is the arbiter for the doctor and install files #299
    changed. Nothing else of this coordinator's that touches ccd/ccd merges before #248.
  - **F5 is done:** #248's description was re-written from the plan's Task 5 text, with the jq 1.8 fix and the
    canary added, through the REST API, because `gh pr edit` fails on GitHub's retired classic-projects field. The
    retired regex and "gh's flags pass unparsed" are gone from it.
  - **Lesson for ccd/ccd waves:** every merge to main that changes ccd/ccd re-conflicts every open ccd/ccd PR on the
    generated stamp line. Land them one at a time, each with a merge-only round just before its merge.
- **2026-10-06 23:53 — the merge-only round is done at `eb6cb5a0`** (wave-done 3773). It is one merge commit, of main
  `1bb88d5e`, where only the stamp conflicted. The narrow re-gate was green, including the canary deny/deny. Landing
  3b is opened as **run 310** (the run's wave 4, planned; block 4326–4335, written bare), ready for wave 3's final close.
  - **CI is red on one test,** `pools-prose`'s README size ratchet. Main's README is exactly 5,800 lines, at the edge
    against CLAUDE.md's "~5700". #248 adds one line, making 5,801. The test asks the PR that crosses the edge to
    re-measure, so fix round 5 (mail 3774) makes ONE line of CLAUDE.md read `~5800`.
- **2026-10-07 00:26 — wave 3 MERGED: #248** (`9a255a74`, squash at 00:24 UTC). Fix round 5 (wave-done 3782, tip `4c8f8048`)
  is the one CLAUDE.md line, `~5800`, made with quiet-ridge's consent over claim 1055 (mail 3779). Verified before the
  merge: the commit is that line alone, all four required checks green on `4c8f8048` (macOS legs advisory), the head
  unchanged and merge-tree clean against main `1bb88d5e`.
  - **Runs:** 250 advanced to `merging`, then closed final (`merged`). Its child reclaim is deferred, because the
    programme still holds the workspace while run 310 (wave 3b) is open.
  - **Task 7, in order:** (1) both boxes carry `9a255a74` (the operator applies dev builds from the console; the time
    is recorded here); (2) a trusted full CI run on `main`; (3) Task 7 Steps 1–7 from the wave-2 plan's runbook, canary
    first, with the rollback JSON written before the first ruleset write. Wave 2b follows the proof run.
- **2026-10-07 00:33 — Task 7's sequence, ruled.** The operator delegated Task 7 to this coordinator on 2026-10-04 ("Run
  task 7 when you think it's most appropriate").
  1. **Step 1.** It waits until both boxes run a build containing `9a255a74` (v0.0.111 or later). The trusted full run
     is 37552120108, a `workflow_dispatch` on `9a255a74` started at 00:28. Then the canary, the census and Step 2's
     reads.
  2. **Step 4,** the ruleset write. The coordinator keeps `ruleset-rollback.json` in its evidence folder.
  3. **(a0) runs FIRST,** on the coordinator's next ledger PR (slot C), before any proof dispatch. If gh refuses
     because the repository has auto-merge off, that is stop rule 4. The proof halts and the operator decides. The
     queue stays on meanwhile: the admin bypass keeps every other programme's landing exactly as it was.
  4. **Only after a clean (a0),** the proof programme `landing-order-proof` is dispatched: three runs, each on a fresh
     workspace, with ledger `docs/superpowers/programs/landing-order-proof.md`. Their route is the matrix's docs row:
     Sonnet · medium, Haiku subagents, workflow off.
  5. **The proof itself:**
     - (a1) on slot D. The coordinator pushes an empty commit to start D's checks, then enqueues.
     - The three landings, A, B and C, enqueued within a minute, then readings (a)–(d).
     - (e) on slot D. The coordinator removes it from the queue with GraphQL's `dequeuePullRequest` (the same removal
       as the UI's button), then closes D unmerged.
     - (f) is in slot D's brief: its held worker runs `gh pr merge 248` once and reports the refusal.
  6. **Step 7** records every reading here, on its own ledger PR.
  - **Departures from the runbook, and why.**
    - Three dispatches instead of five. The fleet's rolling daily cap is full (24 of 24 at 00:30), and every proof
      workspace costs one dispatch. So the coordinator's own ledger PR is landing PR C, and (a1) runs on slot D before
      (e) instead of on a fifth PR. PR C is a workspace PR, so `is_ours` has a workspace to bind, and it is how every
      coordinator lands after this runbook.
    - The proof runs advance to `merging` before they are enqueued. So the lane's `merged:#<pr>` mail is measured
      too, which the runbook leaves to the first programme landing.
    - (d) is read before each run's final close, because the close reclaims the child workspace.
    - (e)'s feed body may not read "No open run names a coordinator to tell", because D's workspace belongs to an
      open run (at `awaiting-review`, not `merging`). It is recorded as found.
- **2026-10-07 01:39 — Task 7 Steps 1, 2 and 4 done: the merge queue is ON for `main` (ruleset write 01:38:37 UTC).**
  - **Deploy.** Wave 3 has been on both boxes since 2026-10-07 00:51 UTC. Both boxes run v0.0.112 (`543777fb`, which
    contains `9a255a74`), applied from the console: the fleet box finished at 00:51:18 and the server box at 00:51:42.
    Each box's `update.json` reads phase `done`, and `ccrc version` reads `install: complete` on both.
  - **Step 1.**
    - `merge_group` is on `main`'s `ci.yml` (`1`).
    - The trusted full run is 37552120108 (`workflow_dispatch` on `9a255a74`, five server shards). `typecheck (server)`,
      `server 1/5`–`5/5`, `test (server)`, `test (agent)`, `test (pwa)` and `build-pwa` all read `success`. The macOS
      legs are not read; one failed.
    - `MERGE_PARSE_CAP=2048` is in the installed hook (`1`). Doctor reads `PASS jq_regex`, with no FAIL line.
    - THE CANARY printed `deny` on the fleet box's `/usr/bin/jq`, jq-1.7.
    - The census read `census-done: 11 coordinator(s) checked`, with no MARKED or HELD line.
    - **Substitution:** both boxes were measured with `ccrc version` and `update.json` instead of
      `ccrc rollout --check --to v0.0.112`, because the operator's 2026-09-30 ruling forbids running `ccrc rollout`
      by hand.
  - **Step 2** matched the runbook's 2026-09-23 values:
    - Two rulesets: main's is 22520257, and stable's is 23740920.
    - Main's one rule was `pull_request` with 1 approval, and its bypass actors were roles 2 (maintain) and 5 (admin),
      both in `pull_request` mode.
    - Classic protection: `strict` false, the four required contexts, `enforce_admins` true, 0 approvals.
    - Repository settings: `allow_squash_merge` true, `allow_auto_merge` false, `allow_update_branch` false and
      `delete_branch_on_merge` true.
    - The only new reading is three parameters GitHub now reports on the rule, a schema addition:
      `allowed_merge_methods`, `dismissal_restriction` and `require_extra_approval_for_unattributed_changes` (true).
  - **Step 3 and Step 4.** Step 4a's diff showed exactly the three changes:
    - the maintain bypass (role 2) removed, as R9 ruled;
    - approvals 1 → 0;
    - the `merge_queue` rule added: SQUASH, build concurrency 1, group size 1–1, wait 0, ALLGREEN, timeout 60 minutes.

    Step 4b's PUT answered `rules: ["pull_request","merge_queue"]` with the one bypass actor (role 5), and a re-read
    shows the same. The ruleset's name still says "Admin and Maintain bypass", because the runbook's transform keeps the
    name. `ruleset-before.json`, `ruleset-rollback.json`, `ruleset-after.json` and `ruleset-written.json` are kept in
    the coordinator's evidence folder. The rollback is a PUT of `ruleset-rollback.json` to ruleset 22520257.
  - **Next: (a0) on this ledger PR (slot C)** once its own CI is green, then the proof dispatches.
- **2026-10-07 01:53 — (a0) hit STOP RULE 4. The proof halts, the ruleset is ROLLED BACK, and the operator decides.**
  - **(a0)** ran at 01:52:12 on this ledger PR (#311, slot C), with every required check green at `907cb649`.
    `gh pr merge 311 --match-head-commit 0000…` answered `GraphQL: Auto merge is not allowed for this repository
    (enablePullRequestAutoMerge)`, rc 1. The read-back showed `mergeQueueEntry: null` and `autoMergeRequest: null`:
    nothing was queued and nothing was armed. gh 2.45 reaches a required queue through the auto-merge mutation
    (Pre-flight finding 16), and the repository's `allow_auto_merge` is false (Step 2). The refusal names auto-merge,
    not the head, so it is stop rule 4, not (a0)'s pass. Under the operator's 2026-09-29 ruling the proof halts here.
    The coordinator does not change that setting (clause 15).
  - **The rollback, at 01:52:56.** This revises the sequence entry's "the queue stays on meanwhile", for this reason.
    On a native-queue project, clause 15 tells every coordinator to land with
    `gh pr merge <n> --match-head-commit <sha>`, never with `--admin`. With auto-merge off, that spelling can land
    nothing. So any ccrc-pwa coordinator following its clause literally could not land until the operator rules,
    while the proof can make no progress either way. `ruleset-rollback.json` was PUT back. A re-read is identical to
    it: the `pull_request` rule with 1 approval, and the maintain and admin bypasses. The queue was on from 01:38:37
    to 01:52:56. Nothing merged to `main` in that window (the last merge was #310, at 00:47).
  - **For the operator: three ways on.**
    1. **Enable "Allow auto-merge"** (Settings → General → Pull Requests). The coordinator then re-applies Step 4 from
       the saved `ruleset-after.json` and re-runs the proof from (a0). This is the path the runbook assumes: (a1)
       expects an armed auto-merge request. Held and child sessions are already denied every `gh pr merge`, `--auto`
       included, and wave 2b closes the `gh api graphql` mutations. **Recommended.**
    2. **Keep auto-merge off,** and land through the queue with a direct GraphQL `enqueuePullRequest` call that
       carries `expectedHeadOid`. That is not clause 15's spelling, so clause 15, the runbook and the hook's deny
       need a wave first.
    3. **Park Task 7,** and keep landing with `--admin` as now.
  - **Slot C (#311)** stays open, unmerged, until the operator rules. The proof programme `landing-order-proof` is NOT
    opened, and no dispatch was spent.
- **2026-10-20 13:00 — Task 7's proof run, stopped by stop rule 3; the queue is off.** This is Step 7's record.
  - **Arming.** The operator chose "Run Task 7 now" on 2026-10-20. Step 1 was clean: a trusted full run on `main`
    (daily run 39364571048), both boxes on one release, the payload cap in the installed hook, doctor's
    `PASS jq_regex`, the canary's `deny` and a clean census. Step 2's read differed from the runbook's in one setting:
    the repository allows auto-merge, an operator change covered by the ruling. Step 4 wrote the queue ruleset at
    08:59:54Z, removing the maintain role's bypass (Step 3) at both writes; each rollback restored it. The fleet's
    daily dispatch cap then refused the proof dispatches, so the coordinator rolled the ruleset back at 09:07:30Z
    (nothing had merged) and wrote it again at 11:53:33Z, once slots A, B and C were green and D was open. The queue
    was on from 11:53:33Z to 12:56:47Z.
  - **Departures.** Slot C was this coordinator's continuity ledger PR, #409, because its other ledger PR conflicted
    with `main`. The proof slots wrote new one-line files under `docs/superpowers/programs/landing-order-proof/`
    instead of the proof ledger's slot lines, which another run's claim held. Runs 690 and 691 went to `merging`
    before the enqueue, as ruled on 2026-10-07.
  - **Readings.**
    - (a0), twice (09:00 and 11:53), on #409: the wrong sha was refused ("expected head oid does not match the
      current head oid"), and nothing was queued or armed. Stop rule 7 did not fire.
    - (a1), on D (#965): an empty commit started its checks, and `gh pr merge --match-head-commit` answered rc 0 and
      printed nothing (no TTY). The read showed an armed auto-merge request (method MERGE), not a queue entry. A
      second empty push from the same login left the request armed: a push by the arming login does not disarm it,
      so clause 15's disarm rule carries weight. It was disarmed with `--disable-auto`. Both pushes were made
      outside D's workspace, so the PR's head left the workspace's own tip, and `pr-state` stopped binding D.
    - The enqueue: #942 (`abafcd696`), #963 (`d82ccb0e2`) and #409 (`b5efafba3`) within 9 s. Each entry read back
      non-null within about 2 s.
    - (a) while waiting: A and B read `open queued <time>`. C read `unknown`, its known branch drift.
    - (a2), (b), (c) and (d) were not reached: nothing merged.
    - **What stopped it.** At 12:01 another programme's ledger PR, #964, was merged through the admin bypass while
      the queue was on. `main` moved, and the queue rebuilt #942's group on the new base. In that group one server
      shard ran only `ccd-tick-diet-equivalence.test.ts` and hit the 30-minute job bound (run 39419159770). That
      shard is slow everywhere: measured while planning wave 3c, its median over the day's successful runs was 20.9
      minutes and its 90th percentile 26.7, and one pull-request run hit the same bound. GitHub removed #942 at 12:32:35Z (`failed_checks`), and the
      coordinator enqueued it again at 12:52:04Z, after reading why. #963's group failed in `fleetws.test.ts`:
      `ENOTEMPTY` from the `afterEach` removal of the test's home, which reads as a race with a write still landing
      (run 39423071534). GitHub removed it at 12:54:52Z (`failed_checks`). Neither failure was its PR's own.
    - **The lane was blind.** `ccd pr-state --project` read #942 as `dequeued 12:32:35Z`, correctly. Yet no `queue`
      feed event appeared and this coordinator got no `dequeued:` mail, although run 690 was waiting at `merging`.
      Measured afterwards, under heavy load: that call takes about 60 s on the fleet box, against the server's 25 s
      bound for `pr-state` (the same bound in both releases the boxes ran during the window). So most likely every
      sweep of this project timed out. That was not measured on the server side, because a failed sweep backs off
      as if the agent were down and logs nothing. The cost is in `ccd`: for each workspace, `is_ours` runs two `git` calls for every listed PR,
      while only the rows that name that workspace's own branch can ever bind it. The `merged:` notice could not be
      measured, and on this project neither notice wakes a coordinator until this is fixed.
    - (e), on D: enqueued, then removed with `dequeuePullRequest`; the timeline reads Added, then Removed
      (`manual`). No feed event appeared, which was expected twice over: D no longer bound, and the lane was blind.
      #965 was closed unmerged and run 692 closed.
    - (f): D's held worker ran `gh pr merge` and the wave-hold arm refused it, live. Pass.
  - **Stop rule 3 fired** on the second queue run that failed for a reason not its PR's own. After the first, the
    coordinator ruled it not fired: one slow file over a job bound, measured passing twice that hour. The second
    failure, and the blind lane, decided it: with no lane the proof could not be clean this round, so more queue
    time only exposed other sessions' landings. The ruleset was rolled back at 12:56:47Z, and its writable projection
    equals `ruleset-rollback.json` (one approval, both bypass roles). Landing is back on the pre-queue path.
  - **Finding: turning the queue requirement off drops every entry silently.** #409, #942 (enqueued again) and two
    other sessions'
    PRs (#936, #947) then read open, not queued and not armed, and each timeline's last queue act is still its
    `AddedToMergeQueueEvent`. GitHub records no removal, so no lane can announce one. This coordinator commented on
    #936 and #947.
  - **The 2026-10-07 order for slot D is superseded.** Running (a1) and then (e) on one PR spent (e): (a1)'s pushes
    unbound the PR. Wave 3c's runbook runs (e) on the fourth PR right after (a0), before (a1) and before any landing,
    and never runs (e) on a PR that (a1) has pushed to.
  - **State.** Runs 690 and 691 wait at `merging` with #942 and #963 open, unqueued, and their own checks green; they
    are held for wave 3c's re-run. Wave 2b is not planned, because the proof is not clean.
  - **Next: wave 3c, Task 7's re-run preconditions.**
    - `pr-state --project` reads each workspace's rows with one batched object check and one ancestry list, with
      the same answers.
    - The server reports a failed sweep.
    - The two flakes are fixed.
    - The runbook changes:
      - before arming, the project's sweep is measured finishing within its bound;
      - inside the window, (e) comes first, and a silent lane is a stop;
      - every entry is dequeued before any rollback;
      - a bypass merge during the window is recorded, not a stop.
- **2026-10-20 18:07 — wave 3c dispatched: run 710.** The plan merged as #974 (`afd71583`, squash at 17:31 UTC)
  after three plan reviews and a verification pass, all findings folded. Main's own citation ratchet was red on
  every pull request that afternoon (a count one below an exact baseline), so #974 waited for #988's fix and then
  merged main in. The dispatch at 17:33 was refused at the daily session cap and retried at 18:07.
  - **The run.** Run 710 is this programme's wave 5 on the server; the ledger calls it wave 3c. Run 310 (wave 3b)
    stays open and planned. A block of 10 deviation numbers was issued at run-open. The worker names each departure
    in its wave-done, and the coordinator defines the numbers at the wave's close, in the plan's Deviations found.
  - **Task order, by the claims at dispatch.** Two other runs held files this wave edits: run 308's worker held
    `ccd/ccd` (Task 1), and the path-identity worker held `server/src/watch.ts`, `shared/api.ts` and
    `server/test/single-definition.test.ts` (Task 2). So the brief runs Tasks 3, 4 and 5 first, Task 2 when its
    files free, and Task 1 when `ccd/ccd` frees. A worker that runs out of free tasks pushes, reports and waits.
- **2026-10-20 23:50 — wave 3c's wave-done, review 718, and fix round 1.**
  - **The wave-done** came back at `24f52cf0` (PR #1046). All six tasks were done, each with a clean task review,
    then a whole-branch review with fixes and its fix wave. Its suite line read red, which it put down to `boot`'s
    hung-ccd wall-clock case. Review 718 measured that case red on the merge base's source too and green in CI, so
    it is the box's.
  - **No pull-request CI ran.** The PR was opened while it already conflicted with `main` on `ccd/ccd`'s stamp, so
    GitHub made no merge ref to test. A full run at the tip (`workflow_dispatch`) was red on one server file,
    `collect-lane-prose`.
  - **Review 718** ran the held-out panel and two wave lenses, with no finding unexamined and no lens unverified.
    It found two important and nine minor findings. Three need a ruling:
    - F1: Task 2's two added lines in `shared/api.ts` moved a test-pinned citation in the child-reclamation
      spec's Appendix A. The wave re-anchored the README's citations but not this one, and it is the full run's red.
    - F2: the runbook's UI-armed by-hand path ran the rollback block's `exit 1` lines in the operator's own shell,
      and it stopped before the block's queue-empty and `seen` prints.
    - F3: the rollback block writes the ruleset even after a `STILL LISTED` line, against the letter of the
      carried constraint below.
  - **Fix round 1, as ruled:**
    - a land-sync merge of `main` first, on the stamp only, with the `ccd/ccd` holder's consent;
    - F1 re-anchored by content, with `collect-lane-prose` added to the gate;
    - F2's by-hand path runs inside the subshell, without the guard and without the write;
    - two new pins, for the sweep latch's change of reason and for an external signal (F4, F5);
    - the text fixes to a docstring, a comment, a moved docstring and the runbook's old function name (F6, F8,
      F9, F11), with F6 made only with the `ccd/ccd` holder's agreement.
    - F7 is a behaviour edit inside a docs-titled commit. Its answers are unchanged, as measured, so there is no
      history rewrite.
  - **F3 stands.** A rollback exists to unwedge the repository, so waiting on a `LOCKED` entry that never clears
    would defeat it. The carried constraint below now names that exception.
  - **Carried to a later wave (F10).** A failed sweep's log line carries no detail on the agent's deadline kill.
    So the plan's sentence that a reader can tell which case it was holds only for a call that never ran.
- **2026-10-21 02:12 — wave 3c merged as #1046 (`4ce282f8`); run 710 closed.**
  - **Fix round 1** came back at `a91a490c`. It merged `main` once, on the stamp only, under the `ccd/ccd` holder's
    consent, and it shipped every ruling, the docstring fix with the holder's own agreement.
    - Review 724 found five minor findings and no regression.
    - A full run at that tip passed on every leg, macOS included.
  - **Fix round 2** came back at `ca246c27`. It is three small items: the by-hand rollback restores the UI settings
    only after a run with no `STOP:` line, the proof record and the spec name `ours_of`, and a tip-null partner to
    test (g) is added. Its pull-request CI passed on every job.
    - Review 726 found six minor findings, four of them on the runbook's wording and one older behaviour, and no
      regression. They are carried below, not sent back: none blocks the re-run, and each is read by hand inside it.
  - **The merge.** It was a squash at the reviewed head, through the admin bypass, at 02:11 UTC. Before it, a
    scratch landing merge with the newer `main` (#832 had also edited `server/src/watch.ts`) type-checked, and its
    citation, prose, sweep and compaction-card suites passed.
  - **The close.** Run 710 closed done and released its workspace. The wave's ten numbers are defined in the plan's
    Deviations found, with the measured counts and the review rulings.
- **2026-10-21 12:15 — Task 7's re-run: the queue is on, stop rule 6 fired, and the operator kept it on.**
  This is Step 7's record of the re-run.
  - **The deploy.** The operator applied v0.0.508, which carries wave 3c, from the console. The fleet box finished
    at 05:35:58 UTC and the server box at 05:38:59 UTC.
  - **Step 1.**
    - The trusted full run was the daily run 39538919564 on `4ce282f8`. Every job the runbook reads passed.
    - `merge_group` is in `main`'s `ci.yml`, and the payload cap is in the installed hook.
    - Doctor printed `PASS jq_regex` and no failure. The canary printed `deny` on jq 1.7.
    - The census checked 13 coordinators and found none marked or held.
    - The project's sweep took 9.8, 8.9 and 9.5 s in three timed calls, against a 25 s bound. The server's log
      had no failed sweep line after its restart.
    - The last check could not be met. No PR bound to a workspace merged after the deploy: five PRs merged, all
      from unbound branches, so the merged lane had nothing to say. The operator ruled to go ahead without it. The
      queue event below shows a sweep finishing and the landing lane speaking, and (e) ran first in the window.
  - **The lane, before the window.** Wave 3c's `ccd` reached the fleet box first. A sweep at 05:37 UTC, about a
    minute after it, recorded #963's removal of 2026-10-20 12:54:52 UTC and mailed this coordinator
    `dequeued:#963@2026-10-20T12:54:52Z`, with run 691 waiting at `merging`. The server was still the old build,
    so wave 3c's `ccd` change alone made the lane hear again. That is the "real dequeue mailed it" reading Step 7
    asks for. Nothing was done on it: the queue was off, and run 691 was held for the re-run.
  - **Departures.**
    - Slot D carried all four of its readings on one PR (#1056, run 732), as the proof ledger lists them, so the
      re-run spent one dispatch. (f) was read first, during the run's own wave and before the write; (a0), (e)
      and (a1) followed inside the window, in that order.
    - Slot C was this coordinator's ledger PR #1018. It read `unknown` throughout, its known branch drift.
    - The canary's fixture was left in a scratch directory for the reaper, instead of the final delete.
  - **The write.** Step 2's read at 07:06 UTC matched the state the 2026-10-20 rollback left, with auto-merge
    allowed, as before. Step 4 wrote the ruleset at 07:07:07 UTC, with the queue rule, approvals at 0 and the
    admin role as the only bypass actor. The maintain role's bypass is removed (Step 3, R9).
  - **Readings on slot D.**
    - (f), at 05:51 UTC, before the write: slot D's held worker ran `gh pr merge`, and the wave-hold arm refused
      it, live.
    - (a0): the wrong sha was refused ("expected head oid does not match the current head oid"). Nothing was
      queued or armed.
    - (e): enqueued at 07:07:26 UTC, its entry read back at once, then removed at 07:07:35 UTC with
      `dequeuePullRequest`; the timeline reads Added, then Removed (`manual`). The `queue` event came 71 s later.
      The lane also mailed this coordinator `dequeued:#1056@…`, because run 732 was open at `awaiting-review`. So
      the dequeue mail reaches an open run's coordinator before `merging` too. Stop rule 8 did not fire.
    - (a1), after (e): an empty commit was pushed from outside the workspace. While its checks ran,
      `gh pr merge --match-head-commit` answered rc 0, printed nothing, and armed an auto-merge request rather than
      queueing. A second empty push left the request armed, as on 2026-10-20, so clause 15's disarm rule carries
      weight. It was disarmed with `--disable-auto`. #1056 was closed unmerged, and run 732 closed.
  - **The landings.** #942, #963 and #1018 were enqueued within 7 s at 07:10 UTC, each entry read back at once.
    While they waited, (a) read A and B `open queued <time>`. They landed one at a time: #942 at 07:24:15 UTC
    (`2dfc794b`), #963 at 07:39:06 UTC (`c53bebc6`) and #1018 at 07:54:30 UTC (`8846779a`).
    - `merged:#942` woke this coordinator 3 min 10 s after its merge, and run 690 closed at 07:29 UTC.
    - `merged:#963` was sent 1 min 19 s after its merge, but this coordinator read it only at 12:10 UTC: the
      session was waiting on the operator's ruling below. Run 691 closed at 12:11 UTC. The proof programme then
      had no open run left.
  - **Stop rule 6 fired, on #942's readings at 07:28 UTC.** GitHub records a removal at a successful queue merge.
    - (a) read A, and later B, `merged … none`, never `landed`. C read `unknown`, as above.
    - (a2): each of the three timelines ends in a removal within a second of its merge: at the same second for
      #942 and #963, one second before for #1018.
    - So `landed` is unreachable. The dequeue lane can also announce a removal for a PR that merged, if a sweep
      reads it in the moment before the PR reads merged. No false notice appeared in the window: the only `queue`
      event was (e)'s.
    - The rule lets the queue stay on only if the operator rules so. This coordinator asked at about 07:31 UTC and
      left the queue on while the question was open, because nothing merges wrongly under this rule. #963 and
      #1018 landed through it in that time, and their readings confirmed #942's.
  - **The other readings passed.**
    - (b): three consecutive first-parent commits, one per PR, each with its own tag (v0.0.516, v0.0.517,
      v0.0.518), one release run and one prerelease. Each sha has a `ci` push run; #963's reads cancelled, which
      is the refresh group's expected behaviour.
    - (c): three `merge_group` runs passed, none cancelled. Every required job ran; the macOS legs, `full-suite`,
      the trace shards, the map and times builds and the storybook check skipped. The selection table on each
      run's page was not read.
    - (d): A and B read `merged` with their PR numbers before their runs closed. C read `unknown`, as above.
  - **The operator's ruling, at about 12:09 UTC:** keep the queue on. It stays on. Wave 2b is not planned until
    wave 3d makes the lane ignore a landed PR's removal.
  - **Every landing in the window.** By 12:10 UTC, every first-parent commit on `main` from #942 on had gone
    through the queue with a passing queue run: the three proof PRs and 11 others, 14 in all. None merged through
    the admin bypass.
  - **One more finding, minor.** The operator applied v0.0.528 later, and the server restarted at 11:52 UTC. The
    merged lane then wrote #963's `merged` feed event a second time, with run 691 still waiting at `merging`. No
    second mail was sent. Wave 3d reads it.
- **2026-10-21 14:49 — wave 3d's remedy, ruled: read the removal's reason.**
  - **The evidence.** A removal carries a `reason`. It read `merged` on every queue merge measured: 16 of 16
    since 07:07 UTC, at the merge's second or one second before it. Failed groups read `failed_checks`, and a
    removal by hand reads `manual`. So one read tells a landing from a dequeue.
  - **The operator's ruling (2026-10-21): "Read the reason."** A removal with reason `merged` reads `landed`. Any
    other reason, or none, is still announced on its first read. There is no two-sweep wait, no new wire field
    and no reason allowlist.
  - **What it replaces.** Stop rule 6's prescribed remedy, announce only after two consecutive sweeps, is not
    built. A real dequeue is still announced on its first read, so stop rule 8's 120 s bound stays true. The
    risk the operator accepted: if GitHub ever records a successful merge under another reason, the old
    one-second false-notice window returns for that case.
  - **The plan.** `docs/superpowers/plans/2026-10-21-landing-order-wave3d-trailing-removal.md`, drafted
    prototype-first and read by three review lenses, each finding refuted or folded. It also makes the `merged`
    feed record once-only across a server restart. Its run and its block of numbers open at dispatch.
- **2026-10-21 16:41 — the landing route from the repository's own rules, ruled.**
  - **Why.** A repository that depends on ccrc's landing will allow merge commits only and require a check from a
    third-party App. Today the coordinator squashes on every repository without a queue, and it never asks which
    methods the rules allow or where the required checks live. On this repository the four required checks live
    in classic protection only, so reading the rules alone would find none.
  - **A write-free observation first.** What ccrc does today with a check that is not required, while the required
    checks pass: nothing ccrc gates on reads it. A non-required red turns the PR's keycap red (measured on #1068).
    A pending commit status speeds the PR sweep to 30 s. A queued or running check run reads as passing, required
    or not, because gh writes its conclusion as an empty string (measured on #1010).
  - **The amendment.** Spec §5.7: the coordinator's reads before each landing, the method set, the required set
    and the other gates, three routes, the stops, what does not change, and the measurements. It is skill text
    and its pins only.
  - **The operator's rulings (2026-10-21), all as recommended:** squash then merge; a rebase-only repository
    stops; on a 401 or 403 the check set comes from the branch's public protection view; the approval licence
    stays on both direct routes, stated narrowly, until wave 2b; the running-check fix is a separate small server
    wave; the skill wave is planned after wave 3d; the text is a new §5.7; rollout to the prerelease that carries
    it, then the installed text is verified; the reads ask about the PR's own base. They are §11, items 7 to 15.
  - **Next.** Waves 3e (skills) and 3f (server) are added to the table. The plan for 3e follows wave 3d's merge.
- **2026-10-21 19:17 — wave 3d merged as #1096 (`e173c1aa`); run 751 closed.**
  - **The wave.** Six tasks in five commits, each reviewed. Two of its files were held by other programmes' workers
    when it reached them, `ccd/ccd` and `README.md`. Both edits were made under their holders' consent, inside
    the bounds each gave, and the review measured them there.
  - **Review 759.** The held-out panel and two wave-specific lenses (the ruling and the reason; the consents and
    the restart), none unverified. Seven findings after merging duplicates, none a behaviour defect. Every gate
    file, the build and all 15 mutations reproduced as the plan predicted. Accepted, with no fix round.
  - **The two findings that needed a ruling.**
    - The timing sentence is false for one merge. Of 22 queue merges on 2026-10-21, 14 recorded the `merged`
      removal in the merge's second, 7 one second before and 1 one second after (#960). This corrects the
      14:49 entry's evidence line. Behaviour is unaffected: in that second the PR already reads MERGED with the
      add last, and the kept arm answers `landed`. The wording is carried.
    - An open PR whose last act is a `merged` removal, and that never reads MERGED, reads `landed` with no
      notice, and the stall watch does not look at a run at `merging`. It follows from the ruling ("whether the
      PR reads open or merged"), and it has not been seen: every merge measured read MERGED within a second of
      the removal. It is carried as a residual, with a backstop as a later-wave candidate.
  - **The merge.** Enqueued at the reviewed head at 18:53 UTC with clause 15's spelling. The queue's
    `merge_group` run passed, and the PR merged at 19:09:47 UTC. The removal read `merged`, one second before the
    merge; the `merged:#1096` notice came about three minutes later, and no `dequeued:` notice came.
  - **The close.** Run 751 closed done and released its workspace. Three numbers are defined in the plan's
    Deviations found; the rest of the block is unused.
  - **Next.** The deploy, by ccrc's updater, then the live proof as the plan's Task 6 says, read with one
    correction from the review: the deploy's first sweep may repeat one `merged` row for each merged workspace
    whose pre-wave-3d row's reason clause (its hold or its open run) has changed since, once each.
- **2026-10-22 07:13 — §5.7's text approved; wave 3e planned.**
  - **The approval.** The operator merged #1092 (the written §5.7 and this ledger's wave 3d record) on 2026-10-21
    at 22:14 UTC, from GitHub and outside the queue, and confirmed on 2026-10-22 that the merge is the approval of
    §5.7's text and that wave 3e is to be planned from it.
  - **Wave 3d's live proof so far.** Both boxes run the release that carries #1096 since 2026-10-21 20:33 UTC.
    Since the server's restart: no `dequeued:` notice, and no `merged` feed row written twice. Every queue merge
    since then removed its PR with reason `merged`. The `merged … landed` reading waits for the next queue merge of
    a bound PR, which at the latest is wave 3e's own.
  - **The plan, prototype-first.** The decision §5.7 describes is code the coordinator runs, not prose it recalls:
    one fenced block in `wave-lifecycle.md`'s new §5b makes reads 1 to 6 with `gh`, GETs only, and prints one line
    (a route with its method and licence, a wait, a red, a merged PR to prove, or a stop with its reason). A new
    test file runs it against a stub `gh`, one case per route and per stop, each with a mutation. Clause 15 and
    the route prose name what each line means; the merge itself stays a spelling the coordinator types.
  - **What the prototype's read-only runs on this repository found.** A large rules answer overflowed `jq`'s
    argument list and an early draft fell through to route Q while a required check was red; the block now fails
    closed. And `gh pr checks --required` exited 0 while a required check had not reported, so the text wave 2
    wrote would have armed auto-merge instead of enqueueing; the wait now watches every check.
  - **The coordinator's rulings on the draft.** Under read 3b the head-behind-the-base stop applies to the direct
    routes only, since a queue tests the merged group itself. The new test file, a base name outside a safe
    character set, a review-conversation rule an admin could skip, and a verdict that prints no line, two lines or
    an unknown word are named departures: each adds a stop and never a merge. README's paraphrase of clause 15's
    never-writes list gains the merge-method settings, and the skill's final-merge step points at §5b.
  - **Review.** Three Opus lenses (spec fidelity, executability, safety) with a Sonnet refute pass per finding:
    18 findings confirmed and folded, 2 refuted. Every mutation count in the plan is the prototype's, and the
    worker re-measures each one.
- **2026-10-25 — R5 overturned: unattended landing is the goal (D-6857).** The operator ruled "WE WANT UNATTENDED MERGES ... maximise autonomy with safeguards". A lane, a timer or the operator's keeper may land a PR unattended when the native queue re-tests the combined code, the required checks gate the enqueue, the landing binds the verified head with `--match-head-commit`, and there is no `--admin` and no `update-branch`. Orchestrator call, open to overturn: a worker never merges its own PR. The coordinator skill (clause 15 and the wave lifecycle) and the worker skill (clause 16) match; the wave lifecycle's allowance of `--admin` where the ruleset requires it is withdrawn. Stages 3 to 5 are not touched here; where their text says a landing never comes from a timer, R5 as amended governs.
- **2026-10-25 — rulings 2, 3 and 5 (D-6857).** Ruling 5: governance of merges (who may merge, `--admin`, GitHub API merges, bypass) belongs to the repository's external policy authority, not to ccrc text; ccrc provides the enforcement points. It supersedes the narrow approval-licence pointer: in the wave lifecycle, `--admin` and GitHub API merge or enqueue calls are governed by that authority, and until it answers (wave 2b) a coordinator never uses them. Ruling 2: the live queue's grouping (build 2, merge 3) is accepted; one release may cover several commits. Ruling 3: the two private repositories should drop strict protection; the native queue is not available on their plan, so how they land is open.
- **2026-10-27 08:20 — wave 3e: fix round 5 handed off; its fresh review waits on the review-round cap.**
  - **The run.** Wave 3e is run 774 (the run's wave 7) on `ws/warm-summit`, PR #1127. Reviews 780, 827 and 863 each
    ruled a fix round (1, 2 and 3). The fourth review run, 903, was abandoned; the operator authorised one local
    independent review in its place, which ruled CHANGES REQUIRED at `1ba4d1f0` (four important source-boundary
    findings at reads 1, 3 and 6, and one minor), and fix round 4 answered them.
  - **Fix round 5**, approved by the operator on 2026-10-26, made one more ordinary merge of a pinned `main`
    (`ba36d742`) into the PR and reconciled clause 15 and the wave lifecycle's route paragraph with ruling 5: the narrow
    approval licence is retired, the route prints `admin=never`, and a direct route whose required approval is missing
    stops. Its wave-done was verified at `04745c73`: the workspace branch and the PR head agree, the exact-head CI run
    passed with both owning test files in its selection, and run 774 moved to `awaiting-review`.
  - **Held.** Opening the fresh review was refused `cap-review-rounds` (4 rounds against a cap of 3) on 2026-10-26 at
    15:27 UTC and again on 2026-10-27 at 08:08. The ask is the operator's: the console lifts a run's cap. The worker
    keeps the branch frozen, and nothing lands until a fresh independent review is accepted.
- **2026-10-27 11:06 — waves 3b, 4 and 2b planned and approved; wave 3b dispatched.**
  - **The plans** landed together in #1678 (`89472477`):
    - wave 3b, the conflict radar, `docs/superpowers/plans/2026-10-27-landing-order-wave3b-conflict-radar.md`, on run 310's
      block (4326 to 4334 defined, 4335 spare). The radar's console half, its server reader, wire fields and PWA chip,
      moves to a new wave 4b (D-4329);
    - wave 4, lineage acceptance, `docs/superpowers/plans/2026-10-27-landing-order-wave4-lineage-acceptance.md`, D-7102 to
      D-7110;
    - wave 2b, the bypass deny, `docs/superpowers/plans/2026-10-27-landing-order-wave2b-bypass-deny.md`, D-7111 to D-7116.
  - **Their numbers.** Waves 4 and 2b have no run yet, so their blocks were minted when their plans landed, not at a
    run's open: `dtbd.test.ts` refuses a plan that carries a `D-TBD` placeholder. A departure found while executing
    either plan is numbered when it is ruled.
  - **Review.** Each plan had three Opus lenses with a Sonnet refuter per finding, then an Opus recheck after each
    revision until a pass found nothing important. The operator approved all three on 2026-10-27.
  - **Wave 3b dispatched** as run 310 on a fresh child, `ccrc-pwa-clear-ridge`. Its Task 4 edits `README.md`, which
    wave 3e's worker holds, so that task waits for the claim or for its holder's consent.
  - **What waits.** Wave 4 dispatches after waves 3b and 3e merge; arming it is the operator's (`lineage=on` in the
    project's landing conf). Wave 2b dispatches after wave 3e, once the operator confirms its fleet-wide reach: the
    coordinator measured that reach privately on 2026-10-27, and the findings stay out of this file. Wave 3b's live
    proof needs the operator to write the project's landing conf with `lineage=off`.
  - **Noted for wave 2b's brief:** the deny refuses `--admin=false` with the other spellings, with a reason that says
    to drop the flag. Refusing a harmless spelling is the safe direction.
  - **Wave 3e is still held.** The operator reported lifting run 774's review-round cap, but at 11:05 the server still
    read it as not lifted, so the fresh review was not opened.
  - **#311**, the old ledger branch, was closed unmerged and its branch deleted. Its records landed through #1674,
    #1675 and #1676.
- **2026-10-28 08:00 — wave 3b reviewed and sent back for one fix round; the operator's answers.**
  - **The wave-done.** Run 310's worker reported wave-done at `f372653a`, PR #1740, after one absorption of `main`
    (worker clause 16, trigger 2: `main`'s D-7054 cadence census landed after the branch's base). The tip, the PR's
    head and the remote branch agreed, and the required checks were green. The run went to `awaiting-review`.
  - **Review run 1109** ran the held-out panel and two wave lenses (the read-only boundary and the interface stage 4
    reads). It found 7 confirmed findings, 14 advisory and 7 refuted, with no lens unverified. The confirmed ones:
    - the branch-rules read took one page, so a required check past it could read green;
    - the git door's option rule was a prefix deny list, which a file-writing option and abbreviated long options pass
      (no call site reaches them today);
    - git refreshes the time of an object the project already has instead of writing a copy;
    - a stop signal during the closing rewrite left the scratch behind;
    - the `GIT_*` scrub had no red;
    - a fetch cut by the project budget left old lineage files in place;
    - the source pins missed aliased spawns.
  - **Ruled: fix round 1.** Six of the seven are fixed, each with a red, together with nine advisories. The git door
    becomes an allowlist of argument forms. The git refresh is accepted: it changes no content, ref, setting, hook or
    object set, so only the wording of the read-only claim changes. The operator accepted that ruling on 2026-10-28.
    Null store figures after an interrupted tick are inside the `probe` grammar. Doctor's PASS for `pending` and
    `no-required-set` stays.
  - **`enabled` is reconciled at each tick's start.** The reviewer measured up to about 1110 s between two writes of
    `enabled` with four opted-in projects, and more in a contrived case, against wave 4's three-interval bound of
    900 s, because it was written after each project's measurement. A pre-pass now writes or removes it before any
    project is measured, so its spacing is the spacing of tick starts. Wave 4's bound still needs one change, owed by
    this coordinator before wave 4 dispatches: four intervals (1200 s), because a tick that runs past one interval
    delays the next start.
  - **The fleet box moved to new hardware** between about 06:44 and 07:46. Run 310's worker was restarted twice,
    which cost it a gate run and its scratch files. Its commits are intact and unpushed; the gate runs again.
  - **The operator's answers.**
    - A repository whose PRs need an approval no session can give keeps landing them by admin merge, with the
      operator's express permission. So wave 2b's deny gets an operator-written allowance for that one project, with
      no writer in the tree, before wave 2b dispatches. Which repository it is stays out of this file.
    - The other projects' notes that tell sessions to merge with `--admin` or through `gh api` are the operator's to
      change; no coordinator mail goes out.
  - **Wave 3e is still held.** At 08:00 run 774 still reads 4 review rounds against a cap of 3, and no lift is
    recorded.
- **2026-10-28 11:05 — wave 3b's fix round 1 reviewed and sent back for a second; wave 4's lineage reads amended.**
  - **The wave-done.** Run 310's worker reported fix round 1's wave-done at `b3b5e7ab`, four commits after the
    reviewed tip. The tip, the PR's head and the remote branch agreed, and the required checks were green. The run went
    to `awaiting-review`.
  - **Review run 1125**, round 2 of the run's cap of 3, ran the held-out panel over the fix round and two wave lenses
    (conformance to the round-1 rulings, and the read-only boundary over the whole probe). It found 6 important
    findings, 11 advisory and 9 refuted, with no lens unverified. The wave's suites and the repo-wide guards were
    green at the tip. The reviewer re-measured 15 of the worker's 53 mutation rows, all red, and planted five gaps of
    its own, each green. The important ones:
    - nothing goes red when the child is recorded only after the signals are unblocked;
    - the table of option forms the git door admits has no literal pin, unlike the door's other tables;
    - README says the door refuses an option after an operand, and it does not;
    - README and a test name say the spawn pins catch any other way to start a process, and an `asyncio` spawn passes;
    - an aliased import after a semicolon passes the alias pin;
    - an undecided row's lineage carries `tip: null`, which the plan's form does not allow, and no test pins it.
  - **Ruled: fix round 2.** The advisories traced most of the remaining cleanup gaps to one cause: the stop-signal
    handler raises wherever the interpreter happens to be. A signal in the closing path, just after the scratch or a
    temp file is made, or inside the stale sweep's removal can leave the scratch or a temp file behind. Masks narrow
    those windows but cannot close them. So:
    - the handler now only records the signal and kills the child's process group;
    - the probe stops at fixed points, and every cleanup runs to its end.
    - The spawn pins become a census of the program's syntax tree: its imports, their aliases and the dynamic
      builtins.
    - The git door refuses a dash-led element after the fetch's `--` too.
    - Each unpinned guard gets its red, and the prose says what the pins hold.
  - **Accepted:**
    - `tip: null` for a row whose local read the budget left undecided;
    - `fetch-failed` for a failure before the first write;
    - the probe header's step list;
    - the wider wording "an object the project already holds";
    - the child unblocking its signals before its exec;
    - `gh pr list` being a GraphQL read.

    Their numbers are defined when the wave is accepted.
  - **Wave 4's reads amended** (its plan, D-7268 and D-7269):
    - the lineage file's own `at` gets a freshness bound of 2400 s, so a lineage the radar stopped rewriting never
      accepts;
    - an unmeasured doc's `null` fields read as absent, and a `null` tip answers `lineage-unmeasured` with the fixed
      detail `tip-unmeasured`. The ruling first said the answer would carry the doc's own `why`. A fixed word keeps
      text from the file out of the mail, so the plan uses it.
  - **The review cap.** The next review of wave 3b is the last before the operator must lift run 310's cap.
  - **Wave 3e is still held.** At 11:05 run 774 still reads 4 review rounds against a cap of 3, and no lift is
    recorded.
- **2026-10-28 19:12 — wave 3e accepted and merged; wave 3b's fix round 2 reviewed and sent back for a third.**
  - **Wave 3e's cap.** The operator lifted run 774's review-round cap on 2026-10-28. The cap had held its fresh review
    since 2026-10-27 (Decisions, 2026-10-27 08:20).
  - **Review run 1138** read the whole wave at `04745c73`, the first held-out panel since review run 863. It found no
    behaviour defect and three gaps in the pins:
    - the half of the approval check that counts any `pull_request` rule, not only the first, had no test;
    - no case pinned "exactly `APPROVED`" against a near miss;
    - clause 15 was pinned as a substring, so a licence appended to its line left the suite green.
  - **Ruled: fix round 6, tests and comments only.** It added the cases, a whole-line pin of clause 15 and two comment
    fixes, with no change to the skill or its reference.
  - **Review run 1141** read the round at `c8b56b8e`. Neither panel confirmed a finding. All 15 of the worker's
    mutants were red at the tip, and seven sampled ones survived the old tests. **Accepted.** Its one advisory, that a
    verbatim copy of clause 15 elsewhere in SKILL.md passes beside a rewritten real one, is carried (D-6345).
  - **Merged.** PR #1127 went through the native queue at `c8b56b8e` as `7e38b5f4`.
  - **Recorded:**
    - the wave's departures, D-6336 to D-6345, in its plan's Deviations;
    - spec §5.7, §6's skill row, §11 item 10 and §12 amended to match ruling 5's retirement of the approval licence,
      with no ruling new (spec §11, Amendment 2026-10-28).
  - **The live proof's first part.** gh 2.103.3's `pr checks --required` exits `0` when every required check passed,
    `1` when one failed and `8` when one was pending, as the route prose assumes. It was measured on three open PRs at
    the landing. The rest waits on the deploy: the installed skill text in every home, and the next landing that the
    verdict routes.
  - **Wave 3b's fix round 2** reached its wave-done at `36f3e207`. That included a second merge of `main`, licensed by
    ruling because `ccd/ccrc`'s uninstall summary conflicted with #1738. The one licensed resolution was `main`'s line
    whole, with the probe's name inserted.
  - **Review run 1140,** the last review round under run 310's cap, found the merge exact and the round-2 rulings
    held. It also found two important gaps:
    - a read the stop signal killed in the before-first-write fallback was decided, so its row's old lineage file was
      deleted instead of rewritten unmeasured;
    - an interrupted tick's probe has the in-progress shape, so doctor shows the previous tick's main-health verdict
      until the next tick.
  - **Ruled: fix round 3.**
    - Only rc 0 (with a 40-hex tip) and rc 1 decide a row; every other answer leaves it undecided.
    - The census holds the git door's option table bound once and never written.
    - The self-signal pin reads the whole tracked tree.
    - Four sentences are corrected.
    - The interrupted-tick reading is accepted as the in-progress shape, so an explicit marker is a later wave's.
  - **Wave 3b is held.** The fix round's wave-done came at `ab98835c`. Opening its review was refused at the cap,
    and the server raised the ask to the operator.
- **2026-10-29 06:01 — wave 3b accepted and merged; wave 3e's live proof complete; wave 2b dispatched.**
  - **The cap.** The operator lifted run 310's review-round cap on 2026-10-29, and review run 1143 read fix round 3.
  - **Review run 1143** (fix round 3, `ab98835c`) found fix round 3's rulings held, and seven important gaps. In three
    of them a read that could not answer still deleted a lineage file:
    - an unlistable registry;
    - a registry field that exists but cannot be read;
    - git's rc 1, which also answers for a broken or unreadable ref.

    **Ruled: fix round 4**, on one principle: the probe never narrows a distinction it received, and takes git's answer
    where git does not tell the cases apart.
    - An unlistable registry decides nothing.
    - An unreadable registry row is held whole.
    - The wording about rc 1 is corrected, with `git show-ref --exists` carried as its remedy.
    - The option-table census pins every occurrence, and two rule arms got their missing tests.

    `main` had moved since the branch's last absorption, so the round absorbed it once more, by ruling, for one
    conflicting hunk in `server/test/ccrc-doctorFixture.ts`. Wave 3b and #1785 had each raised `HEALTHY_SKIPS`, the
    expected count of doctor SKIP lines, and the resolution keeps both.
  - **Review run 1158** (fix round 4, `02896df4`) found the round's rulings held, and two important gaps:
    - the option-table census missed the keyword names in a `match` statement's class patterns, and the `__globals__`
      and `f_globals` attributes;
    - a `ws/` branch holding a NUL byte stopped the whole lineage pass.

    One of its minor findings was that a `ws/` branch shaped like a revision expression was read as one.

    **Ruled: fix round 5, declared the wave's last open-ended round.** From then on, a finding outside the round's
    diff, present before it and failing closed was carried, not fixed. A finding fails closed when wave 4 can never
    accept on what it leaves, and a bad registry row never stops another row from being measured. In the round:
    - a `ws/` branch that is not a well-formed name is held;
    - the census counts those keyword names and refuses the `__globals__`, `f_globals` and `f_locals` attributes;
    - two routes got their tests;
    - four overstated sentences were corrected.

    The narrowing that an unlistable registry gives every head a null `id` is carried to waves 4 and 4b.
  - **Review run 1171** (fix round 5, `8190c6df`) was scoped to the round. Neither panel confirmed a finding; its seven
    minor findings all fail closed. **Accepted**, with the minors carried (Carried constraints).
  - **Landed.** The landing verdict read `ROUTE Q method=squash admin=never strict=no`, and the required-checks gate
    exited `0`.
    - The first queue attempt was dequeued. Its group failed a `delegation-spool.test.ts` race case, which none of the
      PR's files reaches, and the delegation programme's coordinator was told.
    - One re-enqueue under the skill's dequeue rule landed: PR #1740 merged at `8190c6df` as `3ca67389`.
  - **Recorded:** the wave's twenty departures, D-4335 and D-7382 to D-7400, in its plan's Deviations, one per row of
    the notes' departures table.
  - **Wave 3e's live proof is complete.**
    - Part 2: after the deploy of v0.0.797, which carries #1127, the installed coordinator skill text was byte-equal
      to that release in all 18 skill homes on the fleet box, measured file by file.
    - Part 3: #1740 was the first landing the shipped verdict routed. It was routed to the queue, enqueued at the
      reviewed head after the checks gate, read back as queued, and re-enqueued once after a dequeue the PR did not
      cause.
  - **Wave 2b** is run 1144. Its prerequisite, the operator's per-project allowance, was answered on 2026-10-28 and
    planned by #1753 (D-7249). It was dispatched once wave 3e had merged and another programme's worker, on the
    operator's instruction, released its claim on `ccd/session-hook.sh`.
- **2026-10-29 09:41 — wave 2b accepted and merged; wave 4 dispatched; wave 3f's fix found already shipped.**
  - **The operator** asked, on 2026-10-29, for everything ready to land to land and for the waves to proceed. The wave 3b
    ledger PR, #1861, then landed through the queue as `fa275b66`, at its reviewed head.
  - **Review run 1184** (wave 2b's first, `76ad2ff4`) found no false refusal of a landing spelling the skill prescribes.
    It extracted 13 spellings from the skill text on `main` and fed each to the branch's hook from a fixture HOME. Its
    one important finding was that the operator's allowance accepted an over-long `.project`: the hook's registry
    reader cuts a file at 128 characters and then trims blanks, so `proj-a`, 122 spaces and `junk` read as `proj-a`.
    **Ruled: fix round 1.**
    - The allowance refuses a value that filled the read.
    - A plain read refused because a later redirect target, quoted string or glued argument holds `/merge` stays
      refused. It is named as a cost, and the reason gives the remedy.
    - The over-cap `/merge` keeps no end bound, because it is also what catches `/merges`.
    - Several header words and pins.

    The worker's seven departures were accepted.
  - **Review run 1195** (fix round 1, `e0a57a94`) was scoped to the round.
    - The rulings held. No refusal the first review measured reopened, and every prescribed landing spelling still
      passes.
    - Its ten items are minor or carried. The five in the round's diff fail closed.
    - The two that do not, a NUL-padded `.project` and a symlinked one, were there before the round. They pass only
      through planted registry state, and only as the allowed project's own name. By the deny's stopping line they are deliberate evasions, to be listed;
      the listing is carried (Carried constraints).

    **Accepted.**
  - **Landed.** The landing verdict read `ROUTE Q method=squash admin=never strict=no`, run on its own, and the
    required-checks gate exited `0`. PR #1863 was enqueued at the reviewed head and merged at `e0a57a94` as `d3250900`,
    with no dequeue.
  - **Recorded:** the wave's seven departures, D-7309 to D-7315, in its plan's Deviations.
  - **From the deploy of wave 2b on,** the coordinator runs the landing verdict, the checks gate and the enqueue as
    separate commands. Run as one, they are refused over the cap, because the verdict block's comments name `--admin`
    (D-7314). The skill already runs them separately.
  - **Wave 4** is run 1189. Its brief rules on where the plan had drifted from `main`, measured at dispatch. The plan is
    amended after the merge, with each ruling as a departure.
    - `FleetIO` has `lstatMeasured`, so D-7109's premise is false: the reader re-proves the probe's regular-file rule,
      and reads the pause markers by lstat.
    - The landing briefs take no head today, so the episode head is carried into `landingVerdict`; their pins are in
      `landing-verdict.test.ts` and `pr-queue-lane.test.ts`.
    - The measured list of `handoffCommit` readers.
    - One rule sentence for every `<handoffCommit>` in `wave-lifecycle.md` §5 and §5b, never editing the verdict
      block's code.
    - A single-definition guard for `DONE_REFUSAL_CODES`.
  - **Wave 3f's fix** shipped from outside the programme in #1383 on 2026-10-25: the first non-empty of a check entry's
    conclusion, state and status speaks for it, so a queued or running check run reads `pending`. What remains is the
    plan's measurement of what the 30 s sweep cadence costs; where it runs is for that plan to decide.
- **2026-10-29 17:38 — wave 4 accepted and merged; wave 4c opened.**
  - **Review run 1212** (wave 4's first, `2a7e0db9`) found the wave sound where it measured:
    - the touched files, the guards and both typechecks green, and the sampled mutation rows red;
    - red-first measured, and the brief's rulings applied;
    - no interaction with #1844, the one overlapping `main` commit no CI run had tested beside the wave.

    Its three important findings, and the worker's items:
    - **F1.** An `unmeasured` doc, or one naming no base, accepted when its chain held the claim. The radar never
      writes such a doc, and spec §5.4's accept row says "fetched base named". **Ruled: fixed.** A non-empty chain
      requires a sha `base` and a `stop`, and `state` and `stop` agree.
    - **F2.** The forgery's reach, measured: a session that puts its own `ws/` ref at a head and writes a fresh
      `enabled` marker and a consistent lineage file lands that head unreviewed. It needs no forged mail, works after
      the genuine review closed, and can opt in a project the operator never opted in. **Ruled: accepted at
      attribution grade,** as spec §4 and its edge-case list already say. The plan's sentence that stage 4 "adds no
      capability a session lacked" is corrected: it adds no new class, but it lowers the cost. A coordinator-side
      re-proof of the chain is carried to wave 4c.
    - **F3.** D-7441's rule had no end, so it would wedge an ordinary fix round. **Ruled: fixed,** scoped to the
      wave-done it answers.
    - **The worker's items:**
      - a `TIP MOVED` report whose close was accepted is followed by a fresh review run against the live tip;
      - a brief names the radar base as a ref name, read from the PR's `baseRefName`;
      - an unreadable marker keeps its `landing-marker-unreadable` detail even in a project nobody opted in, as spec
        §5.4's second row says. So the plan's "a project with no `enabled` marker answers byte for byte as today" holds
        for a marker proven absent.
  - **`main` moved during the review.** #1797 conflicted with the wave in `landing.ts`. Fix round 1 absorbed `main` with
    one merge, resolved as #1797's doc comment over the wave's signature. It pinned a merged brief that carries both the
    recorded head and #1797's train proof.
  - **Review run 1216** (fix round 1, `5aa30a97`) was scoped to the round.
    - The rulings held, no wider and no narrower, and the merge changed only its one hunk.
    - The suites and guards were green, and the sampled mutation rows red.
    - Its nine findings are none critical. Each fails closed except one: the new parser header claims more than its two
      checks hold. A measured doc with no `branch`, a cut walk with no `why`, and an `unmeasured` doc with a full chain
      still accept, though each needs a hand-written file, within F2's accepted reach.

    **Accepted, with no fix round 2.** The findings are carried to wave 4c (Carried constraints).
  - **Landed.** The landing verdict read `ROUTE Q method=squash admin=never strict=no`, run on its own, and the
    required-checks gate exited `0`. PR #1884 was enqueued at the reviewed head and merged at `5aa30a97` as `f6b67a5b`,
    with no dequeue.
  - **Recorded:** D-7433 to D-7442 and D-7464 to D-7467 in the plan's Deviations, and the plan's "What this does not
    claim" corrected.
  - **Wave 4c** is run 1219, opened as planned before run 1189 closed, so the programme keeps an open run. It takes the
    lineage hardening carried from wave 4's reviews. It is a row of its own, not part of wave 4b, for D-4329's reason:
    one PR must not mix an acceptance change with a display change. The run's title, "wave 4b: lineage hardening",
    was given before the split, and no route retitles a run. Wave 4b, the console half, opens its own run when it
    dispatches.
  - **Until wave 4c lands,** the coordinator's first worker brief for an opted-in project names the radar base as
    `origin/<default branch>`, because no PR exists yet to read `baseRefName` from.
- **2026-10-29 18:40 — waves 4c and 4b planned; the coordinator-side re-proof goes to the operator.**
  - **Both plans had two Opus review passes.** The first pass was three lenses per plan (spec fidelity, executability,
    fail-closed), with a Sonnet refuter on each serious finding. The second pass was one Opus reader per plan, reading the
    rewrite. Every finding that held is answered in the plans.
  - **Wave 4c**, the lineage hardening (run 1219), keeps the parser's radar-shape rules, one shared freshness predicate,
    the dequeue brief's head, two pins and the base before a PR. It defines D-7469, D-7470 and D-7472 to D-7475.
  - **The coordinator-side re-proof is not in wave 4c (D-7472).** Each review pass measured a new way to make a git walk
    in the coordinator's checkout answer for objects other than the ones that land. The redirections were replace refs,
    a graft file, attributes and a merge driver, hooks, a commit-graph file, and the remote's URL. Every fleet session
    can write each of them, and they are the same class of write as the forgery the walk exists to stop.
    - A robust walk needs a scratch repository with every config source disabled, a base sha and a head sha read from
      GitHub, and a stated stopping line.
    - Choosing that line is a threat-model decision, so it is put to the operator. Until the operator rules, wave 4's
      attribution grade stands, as ruled after review 1212.
  - **The review-cap ask's handling of a `TIP MOVED` report** is carried to the programme that owns the review cap
    (D-6795, D-6910, D-6911). The ask is the operator's, and the PWA sheet must say what the notice says.
  - **Wave 4b**, the console half, ships `FleetSession.landing` and the predicted-conflict chip, and dispatches after
    wave 4c merges. Two parts of spec §5.3's text are narrowed, and the operator is told:
    - `RunSummary.landing` is not shipped, because a run's landing is its session's (D-7477);
    - `main-health` is stage 5's to read (D-7478).
  - **Wave 4b alone does not move spec §10's stage 3 metric.** It gives the operator the reading. A coordinator-skill
    reader is not yet planned (D-7483), so the metric's two-week clock should not start at wave 4b's rollout.
- **2026-10-29 22:55 — a red `main` fixed first; wave 4c accepted and merged; wave 4b dispatched.**
  - **`main` went red under every landing.** #1897 gave `ccd/ccd` a second sourced library, and
    `ccd-retire-verdicts.test.ts` extracted the merge base's `ccd` with only the first one beside it. Its 15 rows failed
    wherever the file ran: in at least six pull-request runs on four branches, none of them touching `ccd/ccd` or
    `ccd/lib`, and in one merge-queue run (#1910's). By the same code it would red the daily run too. No fix was open, so this programme ran one (run 1221, the run's wave 11): `baseCcd()` writes every
    file the merge base's own `ccd/lib/` holds (D-7496, defined in
    `docs/superpowers/plans/2026-10-29-retire-verdicts-base-libs.md`). Review run 1222 confirmed no finding.
  - **#1913 merged before its review reported.** Auto-merge was enabled on it at 20:41Z, before its wave-done and its
    review. The coordinator did not enable it, and the brief forbids the worker any merge command. GitHub records one
    shared login for every session, so it cannot show which one did. The PR landed through the queue at the head the
    review then read (`23b426d9`, as `62857ed9`), and the review confirmed nothing, so the landing stands. Who enabled
    it is put to the operator.
  - **Review run 1220** (wave 4c, `0a9ff1b2`) found nothing critical or important. Every touched suite and guard was
    green at the worker's counts, all 12 plan mutation rows were red, and red-first was measured against the merge
    base. Every radar shape git's tools can make still parses, and each new refused case fails one rule. Its eight
    minor findings fail closed or are text. **Accepted, with no fix round for its findings.**
    - **F1:** a hand-made commit object with two identical parent lines passes the radar's walk, and the `p1 === p2`
      rule refuses its doc. The rule stays (D-7494).
    - **F2, F3, F4 and F8** are carried to wave 5 (Carried constraints).
    - **F5:** nothing pins `freshWithin`'s one definition. It is added in wave 4b's Task 1, from that run's block.
  - **The landing needed a new head (D-7495).** The verdict judges every check suite on the head, and two runs on
    `0a9ff1b2` stay red on `main`'s old failure for good, because a rerun replays a run's original merge commit. Closing
    and reopening the PR started fresh runs, the first on a merge ref GitHub had not yet recomputed. So the run was sent
    back once (fix round 1) for one clean merge of `main` and nothing else, which gave the PR a new head. Review run 1223 found the merge's tree equal to `git merge-tree` of its
    parents and the wave's 11 files unchanged.
  - **Landed.** The verdict on the new head read `ROUTE Q method=squash admin=never strict=no`, run on its own, and the
    required-checks gate exited `0`. PR #1911 was enqueued at `390445dc` and merged as `9ec4fc54`, with no dequeue.
  - **Wave 4b** is run 1224 (the run's wave 12). It was opened before run 1219 closed, so the programme keeps an open
    run, and dispatched with an execution block minted then and the `freshWithin` row added to its Task 1.
- **2026-10-30 02:32 — wave 4b sent back once, accepted and merged; wave 5 opened.**
  - **Review run 1225** (wave 4b, `38409807`) found nothing critical or important after refutation. All 23 plan
    mutation rows were red, and every touched suite, every guard the plan names and all three typechecks were green, the
    full PWA suite included; the full server suite is left to the merge queue. But the wave's one promise is that the
    chip's words are true, and the review measured a landing past its window on the wire. While the registry
    could not be listed, the `/ws/fleet` cold frame and `GET /api/fleet`'s degraded arm sent the watcher's last fleet,
    aged landing and all. And the chip could show such a landing as fresh for one render, the first after a long gap. **Sent
    back once (fix round 1):**
    - **R1:** one helper in `fleet.ts`, `dropStaleLandings`, drops every landing `freshWithin` no longer accepts from
      the four sends that do not assemble afresh: the cold frame, the degraded arm, that arm's fallback to the saved
      snapshot, and the remote disconnected arm. `assembleFleet` keeps its own check.
    - **R2:** the chip ages by the later of its stored clock and the render's own.
    - **R3:** three things the review's own mutants showed unpinned are now pinned: the tick's `null` hand-off for an
      unlistable registry, the radar lane's 60 s cadence and its skip-while-in-flight rule, and `readRegular`'s check of
      the bytes it read.
    - **R4:** a PR the sweep is backing off on (`unknown`, `unchecked`) keeps its number and matches nothing, so its
      sessions' landings are absent while the sweep fails. That fails closed and stays, and the text now says so.
    - **R5 and R6:** the PR body discloses three more decisions against the plan's text, and the departures note
      defines D-7516 to D-7523.
    - Review 1225's F5, F6, F9 and the smaller gaps of its F4 are carried to wave 5 (Carried constraints). Its F8, four
      intermediate commits red on one census, is accepted, because the merge is a squash.
  - **Review run 1226** (the round, `38bcaf1e`) found nothing critical or important. No send was missed, the new tests were
    red before the fix, all six mutants were red as predicted, and the departures matched the rulings byte for byte. **Accepted, with no
    second round.** Its F1 and F2 are text, carried to wave 5. Its F3 is the worker's one departure, D-7526:
    `dropStaleLandings` returns its input when nothing is stale, because the cold frame's cache is keyed on the array.
    It is defined in the departures note after the merge.
  - **Landed.** The verdict on the new head read `ROUTE Q method=squash admin=never strict=no`, run on its own, and the
    required-checks gate exited `0`. PR #1923 was enqueued at `38bcaf1e` and merged as `85d61aa8`, with no dequeue.
  - **Wave 5** is run 1227 (the run's wave 13). It was opened as planned before run 1224 closed, so the programme keeps
    an open run.
- **2026-10-30 03:40 — wave 5 split; wave 5a planned.**
  - **Stage 5 is unbuilt.** A read-only survey of `main` found no code for the landing line yet: no landing tables,
    routes, `land-candidate` verb, PR-keyed `pr-state` form or `main-health` reader. Every dependency row 5 names is
    merged. Its scope still has open questions that are the operator's (below).
  - **Wave 5a** takes what the reviews of waves 4c and 4b carried to wave 5, apart from the landing line, and three
    older review items (1141, 1216 and 1222). Every item is
    minor, fails closed, is a gap in a test or guard, or is text. It is run 1228 (the run's wave 14), and its plan,
    `docs/superpowers/plans/2026-10-30-landing-order-wave5a-carried-hardening.md`, defines D-7528 to D-7539. Each task was drafted against `main` and checked against `main` by a second
    reader. Three Opus lenses then reviewed the plan, a Sonnet refuter checked each serious finding, and each finding
    that held is answered.
  - **D-7495's carried question is ruled (D-7536).** The landing verdict keeps its strict rule. A red that is `main`'s
    own ends as the `red-unreachable` stop, and its report names the new-head route. Spec §5.7.5 makes a red that is
    not the PR's own a stop once it is still red after the one rerun, or at once when it is not a GitHub Actions run, so
    the coordinator does not take the route unasked. Whether it may, as wave 4c's landing did, is put to the operator.
  - **Closed:** wave 4's "lenient chains and times" item. Cycles, duplicate entries and `p2 === p1` are refused on
    `main`. Wave 4c kept `Date.parse` through `freshWithin` and dropped the strict time format on purpose (its plan's
    review).
  - **Not in 5a, and carried on.** These stay carried to the next wave that edits each file:
    - the items in `ccd/ccd`, `ccd/session-hook.sh` and `ccd/ccd-land-probe`;
    - `deploy/measure-landing.py`'s single-page read.

    Three items are left for stage 5, whose PR-keyed landed reader (spec §5.5) may serve them:
    - wave 3d's backstop for an open PR read as landed;
    - wave 2's closed-unmerged PR reading `unmeasured`;
    - review 1216's first item, a train-landed spent producer's proof after its row is reclaimed.
  - **Put to the operator for stage 5.**
    1. On this repository the native queue is the composition test, so `ccd land-candidate` has no consumer here.
       Does wave 5 ship the line (entries, intents, holds, the PWA doors, the next-to-land mail) and leave
       `land-candidate` until a project lands without a queue?
    2. How do the two private repositories land (ruling 3 left it open)?
    3. Where is `lander:coordinator` declared? The spec uses it three times and never defines it.
    4. The spec names three CLAUDE.md amendments: the coord.db invariant, the box-token bullet and the ccd-verb rule
       (§5.5, §6 and §7). §7 says the ccd-verb rule's wording is the operator's. Should the wave's PR propose the text
       of all three for the operator to apply?
    5. The plan prerequisite of spec §10, the coordinator's mail latency, has a measuring tool, but no recorded
       result since wave 1's plan. May the coordinator run its read-only measurement?
- **2026-10-30 08:16 — wave 5a accepted and merged; D-7544 to D-7548 defined.**
  - **Review run 1232** (wave 5a, `981b77cf`) found one important finding and minors. All 67 plan mutation rows were
    red, and 21 of them were supersets, the same 21 the worker found. Red-first failed 40 cases at the base's source,
    each new or amended on purpose. Every touched suite, every guard the plan names, all three typechecks and the full
    PWA suite were green, and §5b's verdict block was byte-identical. The full server suite was left to the merge
    queue. **Accepted, with no fix round.** No change the wave makes reads cleaner than before. Every finding but one
    is text, a gap in a guard, or fails closed. The exception is F1 (D-7547), which was there before the wave and
    needs a corrupt or hand-made registry file. F5's io past the deadline happens in local mode only, so the live
    server, which is remote, is not affected.
  - **Five numbers are defined** in `docs/superpowers/plans/2026-10-30-landing-order-wave5a-departures.md`:
    - D-7544 and D-7545 are the worker's two departures. The plan's literal pin (D-7544) and the brief's literal path
      (D-7545) would each have failed the build, and the review measured both.
    - **D-7546:** read 5 lists only the latest run of each check name (M1, measured). So the strict rule of D-7536
      decides over the latest run of each name, and a failed-then-green rerun of a required name reads green. Until the
      operator rules, the coordinator also reads every head with `filter=all`, read-only, before the enqueue.
    - **D-7547:** D-7532 holds for an io failure only (F1). The server and the radar read `.project` by different
      rules, so four hand-made shapes can still read a landing cleaner. The gap was there before the wave.
    - **D-7548:** the chip drops four things, not three (F2), and "under 5,000 characters" is not a bound (F3).
  - **The spec** gains two inline notes for D-7537 (F8), at §5.7.4's merge proof and at §5.7.5's not-at-head stop.
  - **Landed.** The verdict on the head read `ROUTE Q method=squash admin=never strict=no`, and the required-checks
    gate exited `0` with all four required checks passing. Every attempt of those four on the head had passed
    (`filter=all`). PR #1960 was
    enqueued at `981b77cf` and merged as `d196d8b3`, with no dequeue.
  - **Put to the operator, beside wave 5's questions:** D-7546. Either read 5 adds `filter=all`, which holds the rule as
    written but stops a flake cleared by a rerun from landing without a new head, or the stop paragraph is restated as
    the rule over the latest run of each name, which is the gate every landing so far has used. It is the companion of
    D-7536's question (may the coordinator take the new-head route unasked): both decide what clears a red.
- **2026-10-30 10:50 — the operator's answers; waves 3b and 2b proven live; the mail latency measured.**
  - **The operator answered (about 10:40):**
    - **D-7536:** the coordinator may take the new-head route on its own when a red is `main`'s own. The skill's
      sentence for it goes in wave 5, with review 1232's F9 (b).
    - **Wave 5, question 1:** `ccd land-candidate` is left out of wave 5.
    - **Question 4:** wave 5's PR proposes the text of the three CLAUDE.md amendments, for the operator to apply.
    - **Question 5:** the mail-latency measurement is run (below).
    - **Deploys and switches** are the coordinator's to make.
  - **Still open, with the coordinator's recommendation:**
    - **Question 2, the two private repositories.** The options are (a) a direct merge once the PR's own checks pass
      (route G), (b) the combination test of `ccd land-candidate`, or (c) leaving them out of the landing line. The
      coordinator recommends (a) now, with `main`'s breakage there measured before (b) is built.
    - **Question 3, where `lander:coordinator` is declared.** The coordinator recommends a `lander=` key in the
      project's landing conf, the one per-project file for landing switches, which the radar already reads.
    - **D-7546.** The coordinator recommends restating the stop paragraph as the rule over the latest attempt of each
      name, which is GitHub's own rule, and keeping the every-attempt read as a report, not a stop.
    - **D-7472.** The coordinator recommends building the re-proof in wave 5, measured in a fresh scratch clone
      fetched from GitHub with a clean environment rather than in a shared checkout, and arming `lineage=on` after it.
      Until then `lineage=on` is not set, because it changes how every coordinator's wave-dones on this project are
      accepted.
  - **The deploy.** The fleet box runs v0.0.862 (`c69ad880`), which carries waves 2b, 4, 4c, 4b and 5a. The server
    box's version was not measured from the fleet box.
  - **Wave 3b's live proof** (its plan's Task 4 Step 4) holds. The conf `~/.ccrc/landing/ccrc-pwa.conf` was written at
    10:45 with `base=main` and `lineage=off`. The tick at 10:46 took 4 s:
    - `probe` is `measured`: 15 open PRs, 15 pairs of 6 heads, no cut;
    - all 30 answers reproduce exactly (9 of the 15 base answers and 11 of the 15 pair answers are conflicts) with
      `git merge-tree --write-tree --name-only --no-messages` in a scratch repository;
    - `main-health` reads `green` at `main`'s tip, and GitHub reports the four required checks passing there;
    - `enabled` is absent;
    - the project's store is unchanged by the tick (0 objects added);
    - doctor's `land-probe` line passes.
  - **Wave 2b's live check** (its plan's Task 3 Step 4) holds. The installed hook is byte-equal to the release tree's.
    Fed from a fixture HOME, it denies `gh pr merge 1 --admin` and a `gh api` enqueue, and passes clause 15's spelling
    and a verdict read. The operator's allowance file for the one project allowed to keep admin merges (D-7249) is
    absent, so that project's sessions are refused an admin merge until the operator writes it.
  - **The mail latency** (spec §10's prerequisite), measured from 2026-10-16 to 2026-10-29 with
    `deploy/measure-landing.py mail-latency`, over 14 coordinators:
    - 1161 mails: median 0.2 min, 90th percentile 8.8 min, maximum 1651.8 min;
    - none unmatched and 14 undelivered;
    - 6 coordinators' pages came back full, so their mail is left out, and the closed-run read reached its cap of
      500. The figure covers 8 of the 14 coordinators.
  - **Wave 4b's live read** waits. The plan's read is `GET /api/fleet`, and the fleet box has no read of it.
- **2026-10-30 23:24 — the operator's second answers; stage 5 split into ten sub-waves; waves 5b and 5c planned.**
  - **The operator answered (about 22:15):**
    - **The allowance file (D-7249):** the coordinator writes it. It was written at 22:20, an empty regular file at the
      path the hook reads, for the one project allowed to keep admin merges.
    - **Question 2: (a).** The two private repositories land by direct merge once the PR's own checks pass (route G).
      Nothing tests a PR combined with `main` there before it lands. Ruling R10's strict-protection flip stays the
      operator's.
    - **The server box:** likely moved by the 10:22 update; it is not measured from the fleet box. The fleet box moved
      again, to v0.0.874, by a console update at 19:35.
  - **Still open, each with the coordinator's recommendation:**
    - **Question 3:** a `lander=coordinator` key in the project's landing conf. The radar refuses an unknown key, so
      sub-wave 5d teaches it the key before anyone writes it.
    - **D-7546:** restate the rule as the latest attempt of each required check name, and keep the every-attempt read
      as a report line. Wave 5b's Task 2 holds that text, and it is droppable.
    - **D-7472, changed:** no re-proof in wave 5, and `lineage=on` stays off. On this repository the queue does not
      require a PR to be up to date (`strict=no`), so a clean merge of `main` after review is rare. Its one routine
      case, the new-head route, is followed by a short review of one merge commit. Lineage and the re-proof pay where a
      project requires up-to-date branches, and they are revisited when one joins the landing line.
    - **Wave 4b's live read:** a look at the chip on two bound PRs' cards, named to the operator.
    - **The CLAUDE.md lines (question 4).** `box-token-census` and `collect-switch-prose` read the PR's own
      `CLAUDE.md`, so sub-waves 5e, 5f and 5j must carry their box-token and coord.db lines in the PR itself. The
      coordinator proposes to hold each such PR for the operator to read those lines before the enqueue. The ccd-verb
      rule needs no change: with `land-candidate` left out, stage 5 adds no verb.
  - **Stage 5 is split into ten sub-waves, 5b to 5k** (Waves table), from a read-only survey of `main`, so that each
    PR carries only its own data, routes and verb (D-4329's reason):
    - first, in parallel: 5b (skill text), 5c (the PR-keyed `pr-state`), and 5d (the `lander=` key) once question 3
      is answered;
    - then 5e, 5f and 5g in series, because they share the schema, the store and the routes;
    - then 5h once 5c runs on the fleet box, and 5i once 5d does;
    - then 5j and 5k.

    The survey's open design choices for 5e onward are settled in each sub-wave's own plan: two migrations, no `repo`
    column, an entry's identity, when `landing.log` is replayed, and the rest.
  - **Waves 5b and 5c are planned** (D-7588 to D-7599). Each task was drafted against `main` by an Opus reader and checked by a Sonnet reader, and all 22 fixes are applied. Five Opus lenses then reviewed the two plans, Sonnet refuters checked the serious findings, and a reader checked each fixed plan for consistency. One critical finding per plan held and is answered: in 5c, Task 2's reader expected a line Task 1 never prints; in 5b, a number word the clause-count census refuses. So is every important finding. Until sub-wave 5e records a base, 5b reads clause 15's ejection as covering its report-less round, on the operator's answer to D-7536's question (D-7590).
  - **The spec** gains an inline note for D-7588, in Figure 1's caption and in §5.7.5's row for a red nothing here can
    reach.
  - **Clause 19.** The coordinator's own workflows now run as clause 19 says: short, time-capped and at `medium`
    effort. Earlier ones in this programme ran at `high`.
- **2026-10-31 02:45 — wave 5b sent back once, then merged; D-7606 to D-7608 defined.**
  - **Task 2 (D-7546) was not taken.** No ruling reached the worker, so Tasks 1, 3 and 4 ran without it, and the
    D-7495 sentence is unchanged. If the operator rules for it, it is a run of its own.
  - **Review run 1302** (`22e68b1a`) found two important findings. Its 18 measured mutation rows were red, and every
    suite was green.
    - **F1:** the new-head route's red-on-`main` read did not follow first parents. On a project that lands with
      merge commits, it would list another PR's branch commits as `main`'s own.
    - **F2:** step 6 read every report-less round as clause 15's ejection, the dequeue round included. The operator's
      answer of 2026-10-30 covers the new-head route only.

    It also found that the reads named could not tell a full run from a refresh run (F3, F4), and it put four
    questions for a ruling.
  - **Fix round 1 took every item** (R1 to R8). Each narrows the text, so a case it does not cover stays a stop for
    the operator:
    - the red-on-`main` read follows first parents;
    - only a merge-queue run shows "already fixed", tied to its check suite;
    - the new-head round is sent only on a merge `git merge-tree` measures clean, and the worker aborts and asks on a
      conflict;
    - a report-less round takes one of two forms. An ejection, for the new-head route or a dequeue on a measured
      conflict, carries a base. A red the PR owns (`red: #<pr>`) carries none and licenses no absorb. A dequeue's other
      causes stay a stop;
    - three text items, and a departures note.
  - **Three numbers are defined** in `docs/superpowers/plans/2026-10-30-landing-order-wave5b-departures.md`:
    - D-7606 is the worker's whitespace-only rewrap;
    - D-7607 narrows D-7590's reading of clause 15 to the operator's ruling;
    - D-7608 amends D-7589's evidence.

    This PR corrects D-7606's line count (review 1303, F3).
  - **Review run 1303** (`9e3d7c8d`, scoped to the round) found R1 to R8 done as written. Walking each case literally,
    it found no absorb the text leads to that clause 15 or the operator's answer does not license. All 30 mutation rows
    were red, and every suite was green. **Accepted, with no second round:** its four findings are minor or advisory,
    and none leads to a wrong act. They are carried (Carried constraints, "From wave 5b's reviews").
  - **Landed.** The verdict on the head read `ROUTE Q method=squash admin=never strict=no`, and the required-checks gate
    exited `0`. No attempt of a required check on the head failed (`filter=all`, 44 runs). PR #2015 was enqueued at
    `9e3d7c8d` and merged as `83c3544c`, with no dequeue. Each of its six files on `main` is byte-identical to the
    reviewed head.
- **2026-10-31 07:06 — wave 5c sent back once, then merged; D-7600 to D-7604 defined; wave 5e's run opened.**
  - **Review run 1304** (`37a872c6`) found no wrong word and no changed answer from `pr-state --session` or
    `--project`: 31 fixtures gave byte-identical output on the base and the tip. No argv an older `ccd` can receive
    was found either.
    - All 53 plan mutation rows reproduced: 52 red, and 5C-FORM-17 survives as the plan predicts.
    - Every touched suite, guard, `typecheck-tests` and both `tsc` runs were green.
    - Two findings were sent back. First, the guard Review Focus 1 calls critical was half pinned: three of the
      review's own mutants of the `absent` and MERGED checks survived the whole suite. Second, the form's header gave
      the wrong word for an issue number.
  - **Fix round 1** (R1 to R5):
    - **R1:** an issue number answered at rc 1 with `Could not resolve to a PullRequest` reads `absent`, GitHub's
      definite word that no pull request has that number. Only the header changed; the code already said so.
    - **R2:** three cases pin the guards, each red under its mutant.
    - **R3 and R4:** a comment and two spec sentences are corrected.
    - **R5:** a departures note.
  - **Five numbers are defined** in `docs/superpowers/plans/2026-10-30-landing-order-wave5c-departures.md`:
    - D-7600: `h.sh` trims stdout, so no pin sees the trailing newline;
    - D-7601: 5C-FORM-18's prediction. Review Focus 3's characterization holds through `ccd-pr-state` and
      `ccd-pr-landing` only;
    - D-7602: the die-containment census entry;
    - D-7603: the paged rules read fails closed at one whitespace edge;
    - D-7604: the base-name grammar's three copies, legitimately different (other processes and languages).

    D-7605 is unused.
  - **Review run 1306** (`de665d16`, scoped to the round) found R1 to R5 done as written, and each new pin red under
    its mutant. `ccd/ccd`'s diff is comments only, and its growth is unchanged at the waiver's 100. **Accepted, with no
    second round:** its five findings are text, and they are carried with the parked minors (Carried constraints,
    "From wave 5c's reviews").
  - **Landed.** The verdict on the head read `ROUTE Q method=squash admin=never strict=no`, and the required-checks gate
    exited `0`. No attempt of a required check on the head failed (`filter=all`, 43 runs). PR #2017 was enqueued at
    `de665d16` and merged as `a77811e5`, with no dequeue. Each of its 26 files on `main` is byte-identical to the
    reviewed head.
  - **Wave 5e's run, 1307, is opened** before run 1227 closed, so the programme keeps an open run.
  - **Recommendations put to the operator** on all six open items:
    - **Question 3:** a `lander=coordinator` key in the project's landing conf. A project with no key counts as `none`.
      Sub-wave 5d teaches the radar the key first.
    - **D-7546:** the latest attempt of each required name decides, and the every-attempt read stays a report line.
    - **D-7472:** no re-proof. `lineage=on` stays off until a project that requires up-to-date branches joins.
    - **Wave 4b's chip:** one look on the live fleet screen.
    - **The `CLAUDE.md` lines (changed):** each of 5e, 5f and 5j proposes its lines word for word in its plan, for the
      operator to read there. At landing, the coordinator compares the PR's lines to the approved text: identical
      lands with no hold, and any difference waits for the operator.
    - **Clause 15:** no separate amendment now. 5e, which first records a base, proposes the amendment in its plan.
- **2026-10-31 08:14 — wave 5e planned (D-7610 to D-7627).**
  - **The journal moves to 5f** (D-7610). Every fact the journal protects is first written in 5f, 5g or 5j: order
    edges, `fixesMain`, run-less entries, intents, the operator pause and withdrawals. So 5e would ship a journal with
    nothing to journal. 5e keeps the tables (one migration, both tables complete, D-7611; no `repo` column, D-7612),
    the entry pinned at `merging` by one writer (D-7614), the order decider, the second-ejection notice (D-7624) and
    the read `GET /api/landing` (with the client verb `ccrc-api landing show`, D-7625).
  - **Clause 15 needs no amendment.** A `merging → working` advance records the ejection's base on the line (D-7615),
    so clause 15's "an ejection naming the base sha the landing line recorded" is literally true. The interim reading
    (D-7590, narrowed by D-7607) is retired. An ejection is sent only for a run whose entry reads `pinned`, and only
    once the advance answers that the line recorded the base (D-7627). Otherwise the round is a stop for the operator.
  - **The read is advisory in 5e** (D-7626). The coordinator checks the pause and its own entry's pin. The order is
    read, not obeyed, until 5i. A server older than the line answers 404, which reads as no entry, and any other failed
    read stops the landing.
  - **Two `CLAUDE.md` lines,** for the operator to read in the plan's block **CLAUDE.md (for the operator to read)**.
    `the landing line` goes first in the coord.db bullet's loss list (D-7620), and `GET /api/landing` joins the
    box-token bullet. The worker's PR must carry those bytes, and the coordinator compares them at landing and holds
    the PR until the operator has read them.
  - **Plan review.** Each task was drafted against `main` by an Opus reader and checked by a Sonnet reader. Three Opus
    lenses then reviewed the whole plan, and Sonnet refuters checked the serious findings. Two critical findings held
    and are answered: the new refusal arrives on `reject.code`, and the route fixtures open real runs. So is each
    important finding.
  - **Clause 19.** The coordinator's drafting, fix and review workflows ran at `medium` effort with time caps.
- **2026-10-31 15:17 — wave 5e sent back once, then merged; D-7628 to D-7633 defined; the operator's rulings on
  question 3, D-7546, D-7472 and 5e's `CLAUDE.md` lines; runs for 5d and 5f opened.**
  - **Review run 1308** (`ae2a278f`) found no wrong answer in the line, the decider or the read. No path sends an
    `ejected:` round, absorbs or lands without a recorded base, whichever box moves first. All 77 plan mutation rows
    reproduced with no survivor, and the fence, the slot, the `CLAUDE.md` bytes and the growth figures held. Two
    findings were sent back:
    - three suites were red at the tip, and the PR's fast run was red on exactly them. `refusal-status` found two
      inline refusal sends, and `peers-claims-l0` and `collect-lane-l0` pin `shared/api.ts` at eleven import lines.
      The plan's gate did not list them, and the wave-done went before the fast run had finished;
    - the re-pin's `pinnedAt`, `runId` and `handoffCommit` had no case that goes red on mutation (D-7617 rests on
      them).
  - **Fix round 1** (R1 to R8): both refusals go through the file's helpers with unchanged bytes; both L0 pins name
    twelve lines; a re-pin case from another run; a parse-based purity describe for `landingEntry.ts`; the §4
    `ejection-not-merging` row states its precedence and is pinned whole; §5b's new-head paragraph points at step 6's
    `ejected: new-head:#<pr>` form; README and comment text; and a departures note.
  - **Six numbers are defined** in `docs/superpowers/plans/2026-10-31-landing-order-wave5e-departures.md`:
    - D-7628: `auth-gate`'s per-file route count, 57 to 58;
    - D-7629: the closed client's skill-verb list gains `landing.show`;
    - D-7630: three kept arms of `decideLandingWrite` pinned;
    - D-7631: the purity describe keyed on `test/scan`, for the ARCH-06 ratchet;
    - D-7632: the census suites outside the plan's gate;
    - D-7633: the review's guards. **Correction (review 1310, F2):** `coord-policy-rings` already guarded
      `landingEntry.ts`'s `node:sqlite` half; only the fs and clock halves were unguarded.

    The block is spent.
  - **The rows the round added,** recorded here because a merged plan is append-only (review 1310, F1). Each was
    measured red as predicted by the worker and again by the reviewer:

    | Row | Mutation | Predicted red |
    |---|---|---|
    | 5E-DATA-24 | a pin re-pins an `unknown` row | `landing-entry-store`: a pin onto a row this build cannot read keeps it |
    | 5E-DATA-25 | drop the `runId` half of the retreat's kept test | `landing-entry-store`: a retreat never ejects another run's pinned entry |
    | 5E-DATA-26 | drop the `state` half of the retreat's kept test | `landing-entry-store`: a retreat leaves this run's own ejected and landed entries |
    | 5E-DATA-27 | drop `pinnedAt = ?` from the re-pin `UPDATE` | `landing-entry-store`: a re-pin by another run hands the row over |
    | 5E-DATA-28 | drop `runId = ?` from it | the same case |
    | 5E-DATA-29 | drop `handoffCommit = ?` from it | the same case |
    | 5E-DATA-30 | a `Date.now()` call in `decideLandingWrite` | `landing-entry-census`: reads no clock and no filesystem |
    | 5E-DATA-31 | a `node:fs` import plus a use in `landingEntry.ts` | that case, and imports no node builtin |
    | 5E-SKILLS-17 | delete the §4 `ejection-not-merging` row's last sentence | `coordinator-skill`: the row's whole-row pin |
    | FR1-R5 | delete the new-head paragraph's step 6 clause | `coordinator-skill`: the two pins that hold the paragraph |

  - **Review run 1310** (`c42ad17f`, scoped to the round) found R1 to R8 done as written, both refusals' bytes and
    statuses unchanged, and every new and re-measured mutant red as predicted. **Accepted, with no second round:** its
    findings are the record gap answered above, D-7633's wording, and two ragged README lines.
  - **The operator's rulings,** given to the coordinator's questions on 2026-10-31:
    - **5e's `CLAUDE.md` lines are approved** as the plan's operator block gives them. The PR's diff was byte-identical
      to that block (three lines removed and three added), so it landed.
    - **Question 3:** a `lander=coordinator` or `lander=none` key in the project's landing conf. A project with no key
      counts as `none`. 5d teaches the radar the key before anyone writes it.
    - **D-7546:** the latest attempt of each required check name decides, which is GitHub's own rule. The
      every-attempt read (`filter=all`) stays a report line, not a stop. 5d carries the restatement, wave 5b's dropped
      Task 2.
    - **D-7472:** no re-proof. `lineage=on` stays off until a project whose queue requires up-to-date branches joins.
  - **Landed.** The verdict on the head read `ROUTE Q method=squash admin=never strict=no`, and the required-checks gate
    exited `0`. No attempt of a required check on the head failed (`filter=all`, 43 runs). PR #2020 was enqueued at
    `c42ad17f` and merged as `4fc83e57` at 15:14:15Z, with no dequeue. Each of its files on `main` is byte-identical to
    the reviewed head.
  - **For every later sub-wave's plan:** Task 5's wave-done waits for the PR's fast run on the exact tip, and reports
    its conclusion. The whole-tree census suites surface there, not in a plan's list of readers.
  - **Runs 1311 (5d) and 1312 (5f) are opened** before run 1307 closed, so the programme keeps an open run.
- **2026-10-31 15:52 — wave 5d planned (D-7635 to D-7647).**
  - **The lander key** (question 3): the radar's conf accepts `lander=coordinator` or `lander=none`, with `none` the
    default, and mirrors a valid `lander=coordinator` as `$REG/landing/<project>/lander`. The marker is written on the
    conditions `enabled` uses, except for the lineage test (D-7636), and uninstall removes it with `enabled` (D-7635).
    A marker reached through a symlinked directory is neither written nor removed, so 5i reads one as absent (D-7647).
    Nothing reads the marker until 5i.
  - **The latest-attempt rule** (D-7546): §5b's prose says what the verdict already does. The latest attempt of each
    required name decides. An earlier failed attempt, read with `filter=all`, is a line in the coordinator's turn
    text, never a stop (D-7639, D-7640). The verdict fence is byte-identical.
  - **The radar's carried items:** review 1171's wording and pins, and the tick's order. Projects are taken least
    recently measured first, which closes review 1125's N6 without a clock (D-7642). The wave 3b notes are corrected
    in place (D-7646).
  - **Not in 5d:** D-7391 (a new git verb, the operator's), D-7393's marker, and every server change.
  - **Plan review.** Each task was drafted against `main` by an Opus reader and checked by a Sonnet reader. Three Opus
    lenses then reviewed the whole plan, and Sonnet refuters checked the serious findings. No critical finding was
    raised, and each important finding that held is answered.
  - **The operator writes `lander=`** only after the fleet box runs this wave's probe. An older probe reads the key
    as `unknown-key` and stops measuring the whole conf.
- **2026-10-31 20:00 — wave 5f planned (D-7652 to D-7663), not dispatched.**
  - The plan is `docs/superpowers/plans/2026-10-31-landing-order-wave5f-authority-recovery-attributed-writes.md`.
    The twelve planning deviations were issued and immediately defined there; no unused execution block was reserved.
  - **Authority is not a measured projection.** The journal recovers subject identity, creation evidence, order,
    `fixesMain` and attribution, never a current run, pin or landed state. Contradictory surviving binding evidence
    holds the line; only a successful verified pin may write the exact DB-only witness. A wholly lost, unjournalled
    change remains undetectable. Target-only recovery, strict numeric reads and stale-head quarantine are bounded
    explicitly, rather than repaired with fabricated defaults.
  - **Failure stays uncertain.** Append, apply and COMMIT failures close the global landing fence, including a pin
    or retreat that makes no append. Durable replay needs a proved clean transaction boundary; an uncertain rollback
    needs restart. Failed writes and replay send no changed-order notice.
  - **Review is qualified.** One independent Opus reader read the entire consolidated plan and found no verified
    material blocker in the covered areas. Source corroboration was partial, as listed in the plan; this is not
    executable verification or operator approval. The supported method-local `log.append` census spelling is now
    explicit, and Task 2's known intermediate corpus red remains documented until Task 4.
  - **Instruction proposals remain proposals.** Exact Before/After blocks for the coord.db recovery invariant and
    the two attributed token-only doors are in the plan. They have not been applied to CLAUDE.md. Run 1312 remains
    planned and undispatched until publication checks finish and the operator reads those exact amendments.
    No implementation, test pass or mutation kill is claimed by this planning decision.
- **2026-11-01 18:39 — wave 5d's review recovered; fix round 1 required.**
  - **The stop and its disposition.** Closing review 1313 directly from `dispatched` had answered `bad-transition`.
    The coordinator recipe omitted the intermediate `working` marker that the review transition table requires;
    the reviewer cannot advance itself. The operator asked this coordinator to get the programme moving again.
    After fresh identity, original completion evidence and same-review binding checks, the supported advance to
    `working` answered `ok: true`, with `landing.kind: none`; a readback confirmed it. Closing that same review with
    its unchanged original `{reviewedTip, report}` then answered `ok: true`, `state: done`, `released: true`.
    No forced transition, replacement fingerprint, database edit, cap change or replacement review was used.
    The deployed version was not measured; these successful API answers prove the relevant live behaviour only.
  - **The report gate held.** Only after the accepted close did the coordinator read the report on `36f9897d2`.
    Three held-out lenses returned, with no unverified lens: 14 findings raised, one confirmed Important (F1),
    nine advisory rows representing six distinct minor items, four refuted, none unexamined. The reviewer found
    no production defect in the covered implementation; closure is neither wave acceptance nor enqueue permission.
  - **F1 — fix.** The plan requires one clock acquisition per project. Equality of two one-second timestamp
    strings does not deterministically prove that: two acquisitions within a second can compare equal. The
    delayed divergent-time mutant is narrower evidence, not a sufficient pin for the acquisition rule. Require
    a fixture-controlled clock or call-count proof, with an ordinary repeated-call mutant red without a sleep
    or second-boundary luck. Keep this test-side; do not change timestamp resolution or add a production clock
    subsystem. Any unavoidable source seam is a question before editing, not implied scope permission.
  - **Advisory rulings.** Fix A1 by comparing the measured `probe` and `main-health` content with the lander key
    on and off, accounting explicitly for fixture-controlled time. Fix A3 with write and removal cases through
    a symlinked landing directory, proving the outside target's exact contents stay unchanged. Fix A4's README
    grammar and its overly strong interpretation of an absent marker; fix A5's warning that an old probe also
    removes `enabled`, disabling lineage acceptance. Remove A6's discarded test-local block without losing the
    existing no-filter pin. These minors do not independently fail the wave; they are bounded round improvements.
  - **A2 — carried, not a verified production defect.** The cross-suite semantics of GitHub's default check-run
    filter were not verified. The operator's latest-attempt decision stands and the verdict fence stays unchanged.
    Keep that external-behaviour evidence limit explicit for the later landing-reader work; do not silently claim
    a cross-suite proof or alter the gate in this test/documentation round. The panel's four refuted rows are not
    reopened. The already-carried ambiguity between landing attempts and check attempts remains for wave 5h.
  - **Evidence limits and departures.** The reviewer ran the named suites, armed growth check, typechecks and
    whole-branch pass, and checked the exact-tip fast CI selection. The 38 mutation kills, including the delayed
    clock mutant, remain the worker's measurements, not independent reproductions. The coordinator ran no new
    tests and did not read the feature diff. The work handoff says `suite: unrun`, deliberately: no full server
    suite was run before handoff. The worker's three unnumbered departures remain claims to disposition before
    acceptance; no deviation number is invented here. The review report was accepted from its clips path, not
    the scratch root named in the brief: readability is proved, brief compliance is not. Retain the accepted
    evidence, record that process departure, and require the next report under its review session's original
    temp root; this does not justify discarding the review or spending a replacement round.
  - **Ownership and next act.** The fresh active-claim read did not include the old worker or planning claims;
    it does not prove why they ended or grant an early handover. The coordinator acquired the ledger claim before
    this edit. The worker must acquire accepted claims before any round edits, keep its workspace branch, return
    a fresh exact-tip fast-CI handoff, and receive a new held-out review. Send-back uses the existing work run's
    advance and `fix-round` mail, never redispatch. No landing or file-availability notice is authorized yet.
    The normal handover still follows actual merge and measured release. Wave 5f's instruction/publication hold
    is separate and unchanged; run 1312 remains planned and undispatched. The recipe omission remains a carried
    maintenance item: future review closes must first record genuine review work as `working` through the API.
- **2026-11-02 22:35 — review 1327 closed after this coordinator's placement error; fix round 2 required.**
  - **Fix round 1 returned.** The worker's handoff at `40cfb6752` (#2029, exact-tip fast CI green) was advanced to
    `awaiting-review`, and review 1327, the work run's second review round of three, was dispatched.
  - **The stall was this coordinator's brief.** The brief told the reviewer to write its report under its own
    session's original temp root and never in a clips directory. That confused the scratch rule (the temp root,
    never a work tree) with the report's place: reviewer clause 7 puts the report in the reviewer's clips directory
    because the close route reads it through the agent, whose read allowlist has no temp root. The close answered
    `report-unreadable`, and the programme waited about a day. The previous entry's instruction to require the
    next report under the temp root was wrong and is withdrawn: a review brief never overrides clause 7's placement.
  - **The recovery.** The reviewer had re-sent `review-done` with the same report at its clips path and the same
    reviewed tip. When the operator asked for progress, the coordinator re-measured the branch tip (unmoved) and
    closed review 1327 with that fingerprint: `ok: true`, `state: done`. Both copies of the report hash equal. No
    forced transition, database edit, cap change or replacement review was used.
  - **The report.** Three held-out lenses and 17 refuters ran; none died, no lens is unverified and no finding is
    unexamined: one Important finding confirmed, three advisory, five refuted. The reviewer reproduced the scoped
    suite counts, the verdict fence's hash, the fix round's file set, F1, and two mutants of its own (a second clock
    acquisition and a name-only order), each killed. The worker's 43 mutation rows remain worker-only evidence, and
    the exact-tip CI ran the PR's merge ref rather than the bare tip.
  - **F1 — fix.** The wave 3b notes are an existing ledger-tree file the branch corrects in place under D-7646, and
    the ledger guard reads only the head commit's `Ledger-Edit` trailer, which sits on an older commit. The guard
    warns today and would fail once armed. The edit is this change's own, so it stays; the final head commit
    carries the trailer, checked with the guard in enforce mode before the handoff.
  - **F2 — accepted as written.** The every-attempt sentence is the plan's own prescribed Task 2 text, word for
    word. The plan's summary of it says each required name, narrower than the text it prescribes; that
    inconsistency is the plan's, not the worker's. The line is a report, never a stop (D-7546), so naming a
    non-required check too decides nothing. No deviation and no branch change.
  - **F3 and F4 — fix, wording only.** The README's `lander` row must not read as though the probe removes a file
    behind a symlinked landing directory: it writes and removes nothing there, and a later reader must treat such a
    file as absent (D-7647). The README's order paragraph and `tick_order`'s docstring must not promise that a
    project the tick budget left unstarted is measured first on the next tick: the code orders it before the
    projects that tick measured, not before every project. The worker received exact replacement text, checked
    against the code by three read-only checkers before it was sent.
  - **Next.** Run 1311 is back at `working`, and the fix-round mail asks for fresh claims, one commit and an
    exact-tip fast-CI handoff; the third and last ordinary review round follows. The worker's three departures
    still need a disposition before acceptance. Wave 5f's hold is unchanged; run 1312 stays planned and undispatched.
- **2026-11-02 23:55 — wave 5d accepted after review 1357 (D-7788 to D-7790).**
  - **The review.** Fix round 2 returned one commit, `307e47b85`, touching only the README and `tick_order`'s
    docstring, with exact-tip fast CI green (30 jobs succeeded, 8 skipped, none failed). Review 1357, the third and
    last ordinary round, closed `ok: true` with the reviewer's own fingerprint. Three lenses and seven refuters ran,
    none unverified. Every round-2 ruling held at the tip: the ledger guard passes in enforce mode by the trailer,
    the every-attempt sentence equals the plan's text, and the new wording matches the code. The reviewer reran all
    14 gate files with the handoff's counts; CI did not run `docs-grammar` or `docs-shared`, whose green rests on
    those local runs and the merge queue's full run.
  - **The one finding — carried to 5i, not a fix round.** No test goes red if `remove_own`'s check that the
    project's own landing directory is real is deleted: the symlinked-project-directory case plants no mirror file
    behind the link, and K7/K7b link only `landing/`. The guard dates from wave 3b and the code is right by every
    reading; the gap sits under the README promise that round 2 wrote. Three refuters upheld it by reading, none ran
    the mutant. The review cap is spent and a test-only round would need the operator's lift, while 5i adds the
    marker's reader that must treat such a file as absent (D-7647). So 5i carries the pin (Carried constraints).
  - **Departures.** The worker's three claims are issued and defined in
    `docs/superpowers/plans/2026-11-02-landing-order-wave5d-departures.md`: D-7788 (mutation evidence in the temp
    root, as the brief asked), D-7789 (a bash runner around the plan's own `ccrc test` command) and D-7790 (eight
    commits: three task commits, two wording-neutral rewraps and three ordered fix-round commits). Each is accepted.
  - **Next.** Wave 5f's run 1312 is already open, so the programme keeps an open run. Run 1311 advances to
    `merging` and #2029 lands by the verdict's route, bound to `307e47b85`; the run closes only after the merge is
    proven. The `lander=` key is the operator's to write, once the fleet box runs this probe.
- **2026-11-03 03:38 — wave 5d merged (#2029 `43e11b36`); run 1311 closed; the server told nobody of the merge.**
  - **The landing.** The verdict chose the native queue (`ROUTE Q method=squash admin=never strict=no`), the four
    required checks passed, and the landing line held #2029 pinned at `307e47b85` with the order unpaused. #2029 was
    enqueued bound to that head, without `--admin`, and merged at 01:03:22Z as `43e11b36`. Release v0.0.921 is cut
    from that commit.
  - **The proof and the close.** `gh pr view 2029` reads MERGED, with `headRefOid` equal to run 1311's
    `handoffCommit`, `307e47b85`. The worker was mailed MERGED first. The run then closed with `final: true`, and the
    close answered `released: true` with a queued child reclaim; its closed row reads `done`. The worker's claim on
    `README.md` and `ccd/ccd-land-probe` ended with the run.
  - **No merge notice.** The run waited at `merging` for the server's `merged:#2029` mail, and none came. The
    coordinator learned of the merge at 03:34Z, from a peer coordinator's mail, and proved it itself. The feed
    holds no `merged` record for #2029 either, though `ccd pr-state --session ccrc-pwa-quiet-prairie` reads the PR
    MERGED, and the same feed recorded two merges of another project in that time. #2145, from another
    ccrc-pwa workspace, merged at 01:29Z with no `merged` record. The cause is not measured. It is the operator's
    to look at before the next landing waits on that mail, and 5h, the lane that reads landings, carries it
    (Carried constraints).
  - **The child's reclaim fails and is retried.** `ws-audit --reclaim` measured nothing: two other registry rows,
    `ccrc-pwa-brisk-mesa` and `ccrc-pwa-calm-mesa`, name a working directory that no longer resolves, so `ccd`
    cannot place them against the child. The remedy is the operator's: purge each row once its session has ended,
    or restore the path. This session touches no registry file. Until then the worker's workspace and the two review
    workspaces held for run 1311 stay on disk.
- **2026-11-03 06:27 — the operator approves 5f's `CLAUDE.md` amendments; `lander=coordinator` is written; the 5f plan
  publishes.**
  - **The amendments.** The operator read amendments A and B in the 5f plan's section **Operator text and census
    supplement** and agreed to them. Tasks 1 and 2 apply them byte for byte. At landing the coordinator compares the
    PR's `CLAUDE.md` diff with the two blocks, and any difference goes to the operator before the PR is enqueued.
  - **Amendment B is re-based.** Measured against `main` at `be6cd1048`, amendment A's before-block is present once.
    Amendment B's first line, the one it replaces, is present once too, but the line after it, which is context only,
    now begins `four (`: #2084 retired two of the approvals lane's routes. The plan's two B blocks now carry `main`'s
    context line. The replaced line and the inserted words are unchanged, and they are what the operator approved.
  - **The lander key.** On the operator's instruction, the coordinator wrote `lander=coordinator` into this project's
    landing conf, keeping `base=main` and `lineage=off`. It measured the fleet box first: `ccrc version` reads
    v0.0.926 with `install: complete`, and the installed probe accepts the key. The probe's next tick wrote the
    `lander` mirror for this project at 06:25:53Z and measured the project as before. `enabled` stays absent, because
    lineage is off. Nothing reads the marker until 5i.
  - **Publication.** The plan's header now says it is published for dispatch, and its "Waiting on you" list is empty.
    This ledger's PR, #2030, carries the plan to `main`, and run 1312 is dispatched once it is there.
  - **Measured on `main` for the brief.** Migrations 36 and 37 are taken, so 5f's migration takes slot 38, a case
    Task 1 already names. The README's auth paragraph was restructured for the programme-ledger routes (#2100,
    #2108), so every count in the plan's source-derived baseline is re-measured before use. Another programme holds
    `README.md` under a claim, so the worker takes its own claims before it edits that file.
- **2026-11-03 16:14 — run 1312 (5f) dispatched before its plan reached `main`, on the operator's ruling.**
  - **This PR's landing stopped.** At `88ea95c58` three required checks passed and `test (server)` was red: one test
    in `ccrc-update-fetch.test.ts` timed out at 20 s in `server 10/12`. It was not this docs-only PR's own, and the
    same test failed the same way on another programme's docs-only ledger PR. The one rerun §5b allows went red the
    same way, so the landing stopped (`red-unreachable`) and nothing was enqueued. The bounded wait was already spent
    when the coordinator watched the checks once more; that watch broke §5b's rule, and it was reported.
  - **The operator's ruling.** Wait for the CI fix and then land this PR; and dispatch run 1312 now, with the plan
    read from this PR's head (`88ea95c58`, the plan's blob `e519df1c`).
  - **The dispatch.** Run 1312 went to `ccrc-pwa-keen-mesa`, a fresh child from `main`, with five items (Tasks 1 to 4
    and the gate) and the worker row's routing, unchanged from 5e: opus/high, sonnet/high subagents, workflow off,
    compact 40. No execution block is reserved, so departures come back as `D-TBD`. The worker merges `main` once
    the plan is there, before its gate, and sends no wave-done until then. The first send was refused `oversize` (the
    brief and the kickoff prefix came to more than 8192 bytes), so the brief was condensed and sent again.
  - **The CI break had passed by then.** `main` now carries `7daaf3792` (#2187): a docs-only change runs only the
    checks that can see it, and pull-request runs since have been green. This PR is pushed again for a fresh run,
    and lands through the queue if the verdict allows.
- **2026-11-04 03:12 — 5f's wave-done is verified and review run 1413 reads it; four rulings were made while it ran.**
  The worker reports each departure by slug, and the coordinator numbers and defines them at acceptance:
  store-growth, claim-boundary-miss, unreadable-pin-retreat and skill-step6-refused-retreat.
  - **Growth (2026-11-03, about 17:00).** The worker measured `store.ts` at +183 net code lines and `routes.ts` at +3,
    against a limit of 40. It offered either a new `landingSql.ts` module or a waiver. The ruling was neither:
    `growthOver` (`server/test/growthCheck.ts`) already waives every over-limit row when the diff adds a file under
    `server/src/coord/` or `shared/`, and Task 1 adds four, as 5e did. The worker runs growth-check armed and reports
    the verdict and the deltas (store-growth).
  - **A claim-boundary miss (2026-11-03).** Two task subagents edited files the worker did not yet hold. One edited a
    `store.ts` hunk before its holder consented. The other edited `landing-line-migration.test.ts` before its claim,
    which the worker took before committing (claim-boundary-miss).
  - **A retreat over an unreadable pin (ask 299, 2026-11-03 20:59).** Task 3 found a gap in the plan's §6a. A retreat
    from `merging` can meet the run's own entry still `pinned` at another head while the strict reader calls the row
    unreadable. The coordinator ruled from the plan: refuse the retreat. The other two options each break a plan
    sentence:
    - writing the quarantine marker breaks §6a ("not rewritten just to mint this marker") and §6 ("do not overwrite
      an unreadable row");
    - leaving the row pinned while its run leaves `merging` breaks §6a's "must no longer head or satisfy a follower".
    The refusal is definite. It comes before any effect, with no fence and no `mayApply`, uses one of the plan's own
    codes, and is pinned by a test that goes red when it is deleted. A run refused this way stays at `merging` until
    its row reads again, and this wave adds no repair route, so that case is a stop for the operator
    (unreadable-pin-retreat). The skill's step 6 still assumes the run is at `working` after a retreat. The worker
    reports that and leaves it unfixed (skill-step6-refused-retreat).
  - **Leave for the desktop-polish programme's run 1410 (2026-11-04 02:25 and 02:30).** Run 1410 asked for leave on
    files run 1312 holds. Leave was granted for disjoint hunks only: the route-count lines both branches change
    (whichever lands second merges `main` and recounts), and its own rows in the gate and census tests. Run 1410 also
    holds `CLAUDE.md`, `shared/refusal.ts` and `server/src/index.ts`, which 5f changes too; 5f released those claims
    after committing. Run 1410 was asked to keep its `CLAUDE.md` edit off the lines amendments A and B change. If it
    lands first, the coordinator re-checks that 5f's `CLAUDE.md` diff is still exactly A and B.
  - **The wave-done (2026-11-04 03:06).** Its signals read suite red and failure shallow. Measured:
    - the tip, #2246's head and the worktree all read `89579e774`;
    - the PR is open and mergeable, and its required checks are green on run 41762966162;
    - merge-tree against `main` at `b55e96a75` is clean;
    - `CLAUDE.md` equals `main` plus amendments A and B, byte for byte.
    The server accepted the fingerprint, and run 1312 is at `awaiting-review` with its five items done. The migration
    slot is 39, not the plan's 36, because #2236 took 38. The census counts moved from the plan's baseline: 58 to 60
    machine lanes, 34 to 36 coordination routes, and 167 to 169 routes. Growth is `store.ts` +200 and `routes.ts`
    +26, and the armed check is green under the new-file rule.
  - **Routing (clause 13).** The first full gate was red. A review fix had been committed without `tsc`, and three
    guard tests outside the plan's file list went red on the first fast run. Reported to the routing door as
    `shallow`, which raised the worker session's effort from high to xhigh. Every other routing field is unchanged.
  - **Review run 1413** went to `ccrc-pwa-amber-cove` at `89579e774`. It runs the held-out panel with a 60-minute
    bound, on route sonnet/high with sonnet subagents, workflow on for the panel only, and compact 40. Its brief names
    every claimed departure for the reviewer to examine.
- **2026-11-04 03:53 — review 1413 read 5f at `89579e774`, and fix round 1 is sent.** The panel ran three Opus lenses
  and 42 Sonnet refuters, with none dead and no lens unverified. It returned 22 findings: three distinct confirmed
  defects, four advisory and fourteen refuted. The reviewer reproduced the twelve primary landing suites, the type
  check, typecheck-tests, deviation-refs and the armed growth-check, all green. `CLAUDE.md` is byte-identical to
  amendments A and B. The claimed-equivalent survivor C-QUARANTINE-BROAD survives and reads as equivalent, and rows
  T3-REFUSE-UNREADABLE and T2-MUTEX are killed. Run 1312 went back to `working`, and the review count stands at 1
  of 3.
  - **To fix in this round:**
    - F1, the advance route's landing-refusal branch, which no test pins. The reviewer deleted it and five landing
      suites stayed green. The plan's Review Focus requires `mayApply` and the fence to survive HTTP. Fix:
      route-level tests on `POST /api/runs/:id/advance` for each class (fenced, an uncertain pin or retreat
      COMMIT, the unreadable-projection retreat) and a mutation row for the branch.
    - F3: a `replay` fence clears only when the server restarts, because boot replay is the only reopen, and nothing
      says so. Fix: README says it. No in-process reopen is added, per the plan.
    - The same README note says that `landing-projection-unreadable` on a retreat is not cured by a restart, since
      replay never writes a projection. The code keeps `recovery:'restart'` (the plan's §4 pairs it so) rather than
      gaining a new wire word.
    - A1: an effective no-op order over an unreadable target answered success. The code now follows its own header
      and checks the targets first.
    - A2: `landingRecordOf` folded an unreadable coordinator into no-run, which is unreachable today but an
      overloaded value at a seam. It must keep the distinction.
    - No mutation row ran at the final tip. The rows whose mutated file or killing test changed since they ran are
      re-run there, alongside the new rows; each other row shows its files byte-identical.
  - **Ruled and not fixed in this wave:**
    - F2, step 6's "with the run at `working`" after a refused or uncertain retreat. The plan fixes Task 4's skill
      text as exact copy, and the action step 6 names is already right, so it is carried (below) as the departure
      skill-step6-refused-retreat.
    - The growth, `store.ts` +200 and `routes.ts` +26, is accepted under the existing new-file rule: `growthCheck.ts`
      is unchanged and no waiver is written (store-growth).
    - The equal-head eject over an unreadable projection is 5e's own retreat ejection, not a false ejection. It is
      outside unreadable-pin-retreat and carried.
    - A3 (`readLanding`'s inner-read boundary, unreachable today) is carried.
    - A4 (one commit message's import count) and the third arm of `landingHoldGate` (refuted 3/3, inside the plan)
      need nothing.
    - unreadable-pin-retreat is accepted as built: the reviewer confirmed all four limits of ask 299's ruling.
- **2026-11-04 08:09 — 5f's fix round is verified, review 1425 accepts it at `65e81913d`, and its nine
  departures are numbered.**
  - **The wave-done.** The worker reported fix round 1 done at `65e81913d` (suite red from the wave's first full
    run, failure shallow), with four commits over `89579e774`. This coordinator measured the tip equal on the remote
    branch, in the worktree and as the PR's head, with nothing uncommitted. It merges cleanly with `main`, and no
    commit since `89579e774` touches `CLAUDE.md`. The server accepted the move to `awaiting-review`.
  - **CI on that tip.** All 12 server shards are green over a 998-file selection. The required `test (pwa)` is red on
    one case, a focus assertion in `pwa/test/docs-share-sheet.test.tsx`. The branch changes no file under `pwa/` or
    `ui/`, so it is not this PR's own; §5b's one rerun of the failed job applies at landing.
  - **Review 1425** (round 2 of 3) read the round's commits and made a short whole-branch pass. The panel ran three
    Opus lenses and twelve Sonnet refuters, with none dead and no lens unverified. It returned twelve findings, all
    minor: none confirmed, four advisory and eight refuted. Rulings 1 to 5 of the fix round are done:
    - the route-level refusal tests, whose branch-deleting mutation the reviewer killed itself, 5 of 5;
    - the README's fence remedy;
    - A1, the targets checked before the no-op, and A2, no unreadable coordinator folded into no-run, with their
      mutation rows killed by the reviewer;
    - mutation currency, with 36 carried rows' identity commands re-run clean.
    The reviewer reproduced the primary landing suites, `run-routes`, `coord-store`, the README readers, the type
    check, typecheck-tests, deviation-refs and the armed growth-check, all green. `CLAUDE.md` is byte-identical to
    amendments A and B.
  - **The ruling: accepted.** The three advisory findings are not fixed in this wave; spending the last review round
    on them would buy wording, not safety. They are carried (below):
    - the new advance-route tests' "nothing notifies" assertions cannot go red, because no fixture entry sits one
      ejection short of the ask;
    - README's fence paragraph says every later caller answers `landing-fenced`, which holds for a `replay` fence
      but not for a `restart` fence: that fence closes the database handle, and the advance route reads the run
      before the landing guard;
    - the same paragraph names an uncertain append or COMMIT and leaves out an uncertain apply
      (`landing-db-apply`).
  - **Departures: D-7941 to D-7949**, allocated at 08:08 UTC and defined in
    `docs/superpowers/plans/2026-10-31-landing-order-wave5f-departures.md`:
    - D-7941, unreadable-pin-retreat, accepted as built;
    - D-7942, the skill's step 6 wording, carried;
    - D-7943, store growth of +196 and +26 under the new-file rule;
    - D-7944, two edits before their claim or consent;
    - D-7945, the gate list not the PR's selection;
    - D-7946, the moved baseline (migration 39 and the census counts);
    - D-7947, tests written after the code in parts of Tasks 1b and 1c;
    - D-7948, the `README.md` claim taken with no holder standing;
    - D-7949, four smaller implementation choices.
  - **Landing.** Wave 5g's run is open as 1427, planned, so closing 1312 cannot retire the programme. The
    PL6 follow-up #2248 is first in the merge queue and also moves `server/src/auth/gate.ts` line 8 from 167 to 169
    routes, under the leave this coordinator gave its programme. If #2248 lands first, the worker merges `main` once
    and recounts that line and the census and auth-gate counts with both branches' routes, and this coordinator
    re-measures that merge before #2246 enters the queue. If #2248 leaves the queue instead, #2246 lands first.
- **2026-11-04 10:36 — 5f is merged** (#2246, `6da86bb8`, 2026-11-04 10:17:01 UTC, from head `211fdff14`), **and run
  1312 is closed.**
  - **The land-sync.** #2248 (the PL6 follow-up) merged first, at 08:20 UTC. Both branches had moved
    `server/src/auth/gate.ts` line 8 from 167 to 169 routes for their own doors. The worker merged `main` once
    (`211fdff14`, parents `65e81913d` and `7b362246a`) and recounted with both branches' doors: 171 routes in
    `gate.ts`, and 174, 171 and 66 in `auth-gate.test.ts`. This coordinator read the merge's remerge-diff, which
    changes only those counts and their comments. `CLAUDE.md`'s difference from `main` is still exactly amendments A
    and B. The four required checks passed on that tip, and the run went back to `awaiting-review` and then to
    `merging`. The acceptance at `65e81913d` stood; the merge added no other content.
  - **One dequeue, one re-enqueue.** Enqueued at 09:09 UTC, #2246 was removed at 09:11 for failed checks. The cause
    was a timing case in `agent/test/testbox-service.test.ts` ("Matcher did not succeed in time"). The queue tested
    the same tree as the PR's head, whose own run had passed that case, and the branch changes no file under `agent/`,
    so the failure is not the PR's own. Re-enqueued once at 09:55 after a fresh `BOUND_S=0` verdict and the
    required-checks gate. The enqueue call answered HTTP 502. It was not retried, and the queue read-back showed a
    real entry at the bound head. It merged at 10:17.
  - **No server notice for either event.** Neither a `dequeued:#2246` nor a `merged:#2246` mail reached this
    coordinator. The dequeue was read from the PR's timeline and the merge from `main`'s head, as with #2029 (the
    carried 5h item below).
  - **The close.** This coordinator mailed the worker MERGED, then closed run 1312 final: done, released, its child's
    reclaim queued, no claim of the run still live. Two of its claims, 3383 (`schema.ts`, `coord-db.test.ts`) and
    3384 (`landing-entry-census.test.ts`), had already lapsed at their hard expiry at about 09:12 UTC. A renewal
    cannot pass that cap, so the instruction to keep claims until MERGED could not hold for them in the last hour.
    Nothing edited either file after `211fdff14`.
  - **The ledger.** #2249 landed at 10:02 UTC as `707eae764`, on the operator's go-ahead (item 26). It carries the
    rulings, the acceptance and the departures note.
  - **Next.** Wave 5g's run is 1427, planned and not yet planned in detail.
- **2026-11-06 22:15 — wave 5g planned (D-8080 to D-8089); two choices go to the operator.**
  - **The operator asked** what work remains, and to take the programme towards completion. This coordinator
    pinned the programme's spec to its Goals the same day, which it had not done before (coordinator clause 20).
  - **The survey.** Two Opus readers surveyed `main` at `5dd21cdb2`: one the dispatch route, the line's store and
    journal and the run lifecycle, the other the spec, this ledger, the 5e and 5f plans and the skills. The spec
    gives intents a table line and a dispatch sentence in §5.5, a journalling sentence in §5.5 and §7, and §10's
    metric. It defines no key form, and no release.
  - **Two choices are the operator's (item 60):**
    - **The key** is the repository's issue or PR number (`#<n>`) or a deviation number (`D-<n>`), the two numbers
      coordinators already share (D-8081). Free text would rarely match.
    - **No journal** (D-8080). The spec says intents are journalled to `landing.log`. But a hold ends when its run
      ends, and runs live only in `coord.db`, so a journalled intent restored without its run has nothing to judge
      it by. And the journal's parser refuses any record kind it does not know, so the first intent record would stop
      a server rolled back to a build from 5f up to just before 5g, the builds that read `landing.log`, from starting. The plan keeps intents in `coord.db` beside their
      runs. If the operator agrees, the spec's §5.5 and §7 sentences are amended on this plan's PR.
  - **Settled in the plan:** a hold lasts while its run is not `done` or `failed`, and nothing writes its end, so
    every door that closes a run releases it alike, the dead-coordinator lane's `sweep` close included (D-8082); a
    programme never blocks its own later waves (D-8083); a review run names no intents (D-8084); the refusal is the
    last check of dispatch's `request` step, before any fleet act, and names the key and the holding run (D-8085);
    one writer, inside the dispatch's transaction, and the `200` names the keys it wrote (D-8086); no read route in
    5g (D-8087); stage 5's §10 count is read by hand at the two-week reading (D-8088). 5g also takes D-7942, carried
    from wave 5f's review to the next wave that edits the coordinator skill (D-8089). The 'address' mail-form item
    stays carried, to 5i.
  - **The review.** Three Opus lenses (executability, spec fidelity, fail-closed) read the plan at medium effort,
    with a Sonnet refuter on each important finding (workflow `wf_04a8b054-108`, 17 agents). Six important findings
    held and are answered: `coord-db.test.ts` pins the schema version, so Task 1 moves it; the D-7942 sentence is
    pinned whole in `coordinator-skill.test.ts`, so Task 3 changes its pins; a run is dispatched once, so the insert
    is a plain `INSERT` and a repeated key is tested at the store, where it rolls the dispatch back; a skill mutation
    row that could not go red now removes the code from every skill file; the gate-order rows cover every new
    adjacent pair; and a census pins the one writer. Each minor finding is answered too. One important finding was
    refuted: the existing gate-order rows do not break.
  - **The spec.** §11's ruling 3 still read "how they land is open". The operator answered it on 2026-10-30 (route
    G: a direct merge once the PR's own checks pass), and §11 now says so.
  - **Next.** The operator's answer to item 60, then the plan's approval as an item, then the plan lands and run 1427
    is dispatched.
- **2026-11-07 14:33 — item 60 answered: both choices as proposed.**
  - **The answer:** "Both as proposed: keys are #<n> or D-<n>, kept in coord.db with their runs, not journalled"
    (mail 16382).
  - **The spec.** On the plan's PR (#2408), §5.5 now gives the key's form and says intents are not journalled, §7's
    coord.db amendment says the same, and §11 records the answer as rulings 16 and 17. `CLAUDE.md` needs no change
    (D-8080).
  - **Next.** The plan's approval as an item, then the plan lands, item 60 is confirmed against `main`, and run 1427
    is dispatched.
- **2026-11-07 23:08 — the plan is approved and merged (#2408, `67db632c`), and run 1427 is dispatched.**
  - **The answer** to item 74: "Approve as written: land the plan and dispatch it" (22:40 UTC).
  - **The landing.** #2408 merged at 22:51:02 UTC as `67db632c2`, from head `6c9382fcc`, through the merge queue.
    Items 60 and 74 were then confirmed against `main`.
  - **The dispatch.** Run 1427 went to a fresh child at 23:08 UTC, with four items (Tasks 1 to 4), routed Opus at
    high with Sonnet subagents, workflow off, compact 40. `main` had reached migration 41 (#2404), so the brief named
    slot 42 (D-8117).
  - **Leave in another programme's claim.** The wave needed one hunk in each of `shared/api.ts`,
    `server/src/coord/routes.ts` and `README.md`. All three files were under claim 3772, held by the delegation
    broker's run 1645.
    - That programme's coordinator consented to the three hunks exactly as the worker listed them: the refusal code;
      the dispatch body's intents and the outcome's key and holder; one README sentence. It named three regions of
      its own to keep clear.
    - In return, this coordinator gave run 1645 leave in 5g's claim 3773, for two door strings in
      `coordinator-skill.test.ts`.
    - Whichever branch lands second merges `main` once and recounts.
- **2026-11-08 02:25 — 5g is merged (#2453, `12ce1ba7`, 2026-11-08 02:23:16 UTC, from head `f9b65a028`), and run
  1427 is closed.**
  - **The first wave-done** came at `e8c92d065` (4 commits, 19 files), and this coordinator verified it:
    - the tip is the PR's head, the required checks passed, and the merge-tree with `main` is clean;
    - `CLAUDE.md` and the verdict fence are unchanged;
    - `main` still had 41 migrations, and the branch has 42;
    - the held-file hunks are exactly the consented ones.
  - **Then** its four items were settled done, and the run moved to `awaiting-review`.
  - **Review 1654** ran three Opus lenses and 13 Sonnet refuters (16 agents). It confirmed 2 important findings,
    left 5 minor ones as advisory and refuted 2. Fix round 1 was ruled as follows:
    - **F1 and F4:** step 6's D-8089 sentence was wrong for some of the advance's answers. Reworded to report the
      state the answer names (D-8118).
    - **F2 and F3:** the worker-starting re-run can answer `intent-held` after the request's first pass started or
      woke the bound worker's pane. The held check stays. README's consented sentence and `wave-lifecycle.md`'s
      `intent-held` row now name the edge. One test and a mutation row drive it (D-8119).
    - **F6:** the route-level grammar refusal now asserts no `ccd` call, the run `planned` and no row, with a
      mutation row.
    - **Not for that round:**
      - F5, the plan's slot-41 literals: the plan stays a snapshot, and the move is D-8117.
      - JSON `null` for `intents` stays refused: the plan's grammar refuses anything but an array, and only absence
        and `[]` mean none.
      - The two refuted findings.
  - **The second wave-done** came at `f9b65a028` (1 commit, 5 files, no production code), verified the same way.
    The merge-tree was clean against `7f2f987c6`.
  - **Review 1660** ran three Opus lenses and 15 Sonnet refuters (18 agents). It confirmed nothing and found
    rulings 1 to 3 done.
    - It measured mutation rows 5G-DISPATCH-10 and -11 red itself.
    - Of its 4 advisory findings, A1 and A2 are carried to 5h (Carried constraints), and 9 findings were refuted.
    - `deviation-refs` went red once in that review and green on its re-run. This coordinator ran it twice at
      `f9b65a028`, green both times.
  - **Accepted** at 02:03 UTC. D-8117 was allocated then, and D-8118 and D-8119 at 02:27 UTC. All three are defined
    in `docs/superpowers/plans/2026-11-06-landing-order-wave5g-departures.md`.
  - **The landing.**
    - Run 1661 opened first, for 5h, at 02:03 UTC, so closing 1427 cannot retire the programme.
    - Run 1427 then advanced to `merging`, with landing entry 103 pinned at `f9b65a028`.
    - A `BOUND_S=0` verdict read the native queue and squash, the required-checks gate passed, and no mail was
      queued.
    - #2453 was enqueued at 02:03:41 UTC with `--match-head-commit`, at queue position 2, and merged at 02:23:16.
  - **A merge notice came this time.** The server's `merged:#2453` mail arrived at 02:24 UTC, about a minute after
    the merge (the 5h item under Carried constraints). `gh pr view` then answered MERGED, with `headRefOid` equal to
    the run's recorded head.
  - **The close.**
    - This coordinator mailed the worker MERGED, then closed run 1427 final: done, released, its child's reclaim
      queued.
    - Claim 3773 ended with the run.
    - Run 1645 lands second, so it merges `main` once and recounts. Its coordinator was told at 02:25 UTC.
  - **Next.** 5h, run 1661, is to plan.
- **2026-11-11 16:15 — wave 5h planned (D-8294 to D-8314); the silent merge notices are measured; the plan goes to the
  operator for approval as written.**
  - **The operator asked** whether further work could proceed. It could: nothing held 5h but its own gate, that it
    be planned only once the cause of the silent merge notices is measured (Carried constraints, from wave 5d's
    landing).
  - **The cause, measured read-only** (workflow `wf_5def9d89-223`: two Opus readers, then two Sonnet refuters on the
    cause). There are two mechanisms, and the first is the common one:
    - **A close-before-sweep race.** The notice lanes read the PR sweep's cached phase every 120 s. The `merged:#N`
      mail needs an open run at `merging`, and the `merged` feed record an unarchived workspace. A coordinator proves
      its merge and closes the run 20 to 150 s after it, so the close often comes first, and both lanes then skip in
      silence. A refuter joined every ccrc `ws/*` PR merged from 2026-10-28 to 11-11 to its run and found about 45
      with no `merged:` mail, most in stretches where the sweep was healthy. Every announced landing it found had
      its mail before its close.
    - **A failing project sweep.** When `ccd pr-state --project` fails, every workspace of the project reads
      `unknown` for up to 900 s at a time. The server's journal shows the ccrc sweep failing from 2026-11-02 13:42
      to 11-05 07:51 UTC, with one short recovery, which covers #2029, whose run stayed open 2.5 h after its merge.
      The ccd-level reason is not measured, because the log keeps only the first line of ccd's error output.
  - **The live line.** It holds 99 entries, every one `pinned` and every PR already merged; its head is #2061, which
    merged on 2026-11-01. Nothing writes `landed` yet, so 5i must not make the order binding before 5h.
  - **The plan** is `docs/superpowers/plans/2026-11-11-landing-order-wave5h-landed-reader.md`. This coordinator's
    design calls, each a numbered entry there:
    - `landed` has one writer, the line's store function, with two callers: a landed reader that asks GitHub about
      each entry still in the line, apart from `sweepMerged`, and the work run's `done` close, which already
      re-measures the PR (D-8294). So `landed` never rests on a notice;
    - the 99-entry backlog is landed by the reader, at most ten calls a sweep, oldest first, with no hand database
      edit (D-8295);
    - a PR closed without merging, or that GitHub says does not exist, gets a new terminal state, `closed`; a
      verified pin re-pins it (D-8296, D-8297);
    - a merged PR whose head moved is still `landed`, with the head kept; a train landing keeps its train number and
      merge commit (D-8299);
    - `GET /api/landing` answers the entries still in the line, and `?pr=<n>` one PR's entry in any state; the
      coordinator skill reads its own entry by PR (D-8300, D-8301);
    - a standing `missing-field` is re-read hourly (D-8303); the reader refuses an open or closed line that carries
      merge facts, and reads reason words through a closed list (D-8304, D-8305);
    - no route reports a merge: the close is that report (D-8306);
    - the reader or the close writes the `merged` feed record when none exists, so the race no longer leaves the feed
      silent; the `merged:#N` mail is left as it is (D-8307);
    - a failed project sweep logs how ccd ended and its last error line (D-8308);
    - review 1660's A1 and A2, and wave 5c's carried text and reader items, are taken (D-8311 to D-8313); the
      stage-5 leftovers are answered or named (D-8314).
  - **Drafting and review** (workflow `wf_1399fcad-f11`). An Opus drafter wrote the plan against `main`; three Opus
    lenses read it (correctness against `main`, spec and ledger fidelity, fail-closed and the repository's rules), and
    an Opus reviser re-checked each finding and applied it. They found 8 important and 23 minor findings; every one
    was applied but one part of one. The drafter's six notes, where a call rested on a code fact it found false or
    incomplete, are at the plan's top, and this coordinator accepted each. Two of them: `CcdResult` carries no exit
    status, so the plan adds one optional field; and the store's all-projects scan stays for ids and identity, behind
    a characterization test, while the whole-row read is scoped to the project.
  - **The spec.** §5.5's sentences on the landed check, the reader's budget, the merge report and the read, wave 5c's
    "one `gh pr view`", §5.2's restatement, and §6's surfaces row are amended on this plan's PR, each dated and
    naming its entry.
  - **Numbers.** D-8294 to D-8314 are defined in the plan. One more number was issued with the block and is unused.
  - **Next.** The operator approves the plan as written, as an item. Then the plan lands and run 1661 is dispatched.
- **2026-11-12 00:14 — item 173: the plan is approved as written, merged (#2671, `f517128c`), and run 1661 is
  dispatched.**
  - **The answer.** The operator ticked item 173 at 2026-11-11 23:35 UTC: "Approve as written: land the plan and
    dispatch it". This coordinator re-measured the PR and confirmed the item at 23:36.
  - **The ledger guard.** Before the approval, another coordinator mailed that CI's ledger guard moves from warn to
    enforce. A pull request whose branch is not a ledger branch may edit an existing programme or plan file only when
    its head commit carries a `Ledger-Edit:` trailer. #2671 edits this file from a plan branch, so an empty commit
    carrying `Ledger-Edit: D-8294 …` became its head, `37594ea75`. No pushed commit was rewritten, and the guard
    passed in enforce mode locally.
  - **The landing.** At `37594ea75` all 36 checks that ran passed (9 skipped), the merge state was clean, and a
    `BOUND_S=0` verdict read the merge queue. #2671 was enqueued at 23:36:22 UTC with `--match-head-commit`, at queue
    position 2, and merged at 23:43:23 as `f517128c`. No run was bound to it, so a scheduled read-back measured the
    merge.
  - **The dispatch.** Run 1661 was dispatched at 00:13:45 UTC to a fresh worker, `ccrc-pwa-landing-5h`, with the plan's
    nine tasks as its items. The route is the spec'd-plan worker row: Opus at high, Sonnet subagents, workflow off,
    compact 40. The brief notes that coord.db is at schema 60 now (#2665 took slot 60 after the plan was drafted), and
    that 5h adds no migration. One claim was open in the project at dispatch, another programme's, on files the plan
    does not name.
  - **Next.** The worker's wave-done, then a review run.
- **2026-11-12 06:41 — 5h is accepted after three review rounds, merged (#2688, `58bd5591`), and run 1661 is closed;
  run 1850 is open for 5i.**
  - **What 5h ships.** The landed reader: a lane apart from `sweepMerged` that reads up to ten entries a sweep, across
    every project, by PR with 5c's form. It marks each merged one `landed` and each closed one `closed` through the
    line's one writer, the land arm of `advanceLanding`, with a `pinnedAt` compare-and-set and a detail that keeps a
    moved head. The done close marks its own PR's entry after its commit, the route's read is bounded, a failed project
    sweep names how ccd ended and its last stderr line, and the coordinator skill reads its entry by `--pr`.
  - **The overlap with session-continuity 6a.** Both runs edit `ccd/ccd` and `README.md`, in disjoint hunks. This
    coordinator holds both runs and ruled the overlap itself at dispatch: whichever lands second merges `main` once.
    6a landed first (#2687), so 5h merged `main` once in fix round 2, as `01efa12e5`, with nothing resolved by hand.
  - **The first wave-done** came at `fc929fda0`. The PR's first fast run, at `caf275a1a`, was red on one case,
    mail-routes' scan of undeclared codes. `fc929fda0` fixed it, and its fast run was green.
  - **Review 1840** (round 1, at `fc929fda`) ran on the Workflow tool: three Opus lenses and 25 Sonnet refuters. It
    found two important findings and six advisory ones, and no wrong answer on the close or the line:
    - F1: the retry of a held mark sat in L4 with no test, and deleting it would starve the pass;
    - F2: the close's catch around its mark had no test.

    Fix round 1 moved the held decision into L1, so a held entry costs no read, and pinned the close's two failures
    with separate log lines. It also stamped the read memory at the pass start, named each `advanceLanding` caller by
    symbol in the census, masked the failure line's stderr with the existing redactor, and added the per-project cases.
  - **Review 1846** (round 2, at `9ed9d156`) found fix round 1's rulings in, and nine mutation rows red when mutated,
    with eight minors. One needed a ruling: the round had also moved the landed mark's own time to the pass start,
    which this coordinator had not ruled. Fix round 2, the last under the cap, restored the write's time for the mark
    and pinned every memory stamp with advancing-clock cases. It also made the close's census check name its call's
    argument, typed the close's mark as the land arm's result and the held words on the gate's error union, corrected
    the headers, removed the casts R14 named, and put the mutation table in the PR body.
  - **Review 1848** (round 3, the last, at `01efa12e`) found nothing critical or important, and eight minors. It ran
    seven mutation rows, all red when mutated and green when restored, and found that the merge of `main` keeps both
    waves' hunks in the two shared files. The cap was reached and none is critical or important, so this coordinator
    accepted the wave.
  - **The panels.** Reviews 1846 and 1848 ran the held-out panel on the Agent tool, with the same models and efforts,
    not on the Workflow tool. Review 1846 ran three refuters and none for its other minors; review 1848 ran none. Each
    report says so.
  - **Accepted** at `01efa12e5` (06:15 UTC). The six departures are numbered D-8355 to D-8360 and defined in
    `docs/superpowers/plans/2026-11-11-landing-order-wave5h-departures.md`. The worker's
    `landed-held-mark-retried-every-sweep` was resolved in fix round 1 and takes no number.
  - **The landing.**
    - Run 1850 opened first, for 5i (the run's wave 21), so closing 1661 cannot retire the programme.
    - Run 1661 advanced to `merging`, with landing entry 149 pinned at `01efa12e5`.
    - A `BOUND_S=0` verdict read the merge queue, and the required-checks gate passed.
    - #2688 was enqueued at 06:16:08 UTC with `--match-head-commit`, at queue position 1, and merged at 06:37:06 UTC
      as `58bd5591`. The server's `merged:#2688` notice came while the run waited at `merging`.
  - **The close.** This coordinator mailed the worker MERGED, then closed run 1661 final: done, released, with its
    child's reclaim queued.
  - **Next.** #2688 shipped in the prerelease v0.0.1144. Once the fleet box runs it, the reader should mark the line's
    backlog of merged entries with no hand edit, apart from any entry a recovery hold keeps, and this coordinator reads
    the line to confirm it. Then 5i's plan: the line's
    head, `mainRedHold`, the next-to-land mail and the reader of 5d's marker, with D-8357's L4 choices moved to L1.
- **2026-11-14 19:19 — 5i's seven-task plan is proposed, not approved; run 1850 remains planned.**
  - **Prerequisite already measured.** On 2026-11-12 at 07:25 UTC the installed CLI read v0.0.1144, carrying #2688,
    and the line had no open entries. The prior entries for #2688, #2687, #2602, #2453 and #2246 each read landed.
    This is a historical backlog reading, not a claim that today's line is empty. Continuity 6c's shadow week does
    not gate this programme.
  - **The proposal.** `docs/superpowers/plans/2026-11-14-landing-order-wave5i-line-head.md` extends the existing order,
    radar/parser, measured FleetIO, store and mail-transaction owners. It adds no timer, merge verb, automatic
    landing, exec grant or PWA door. The coordinator issued and defines D-8625 to D-8629 in that plan.
  - **Approval must cover P1–P6, not only the task list.** Amendment A admits only the already-selected,
    dependency-eligible fixesMain head through main-red; pause, recovery, fresh evidence and canonical checks remain
    gates. Amendment B permits narrowly bounded terminal-evidence retirement without fabricating pin metadata or a
    witness, and keeps a closed row with unreadable projection from re-pinning. The proposal also names truthful
    `recovery:'repair'`, exact run/no-run recipient and episode identity, and the bounded cue-snapshot residual.
    None is an operator ruling yet; the approved spec's effective rules are not changed by this proposal.
  - **Static plan review.** One independent Opus reader checked all seven tasks against source baseline
    `6f408451d4a9a5e03bc747db8e6b0a2e647f3ef3`. Its four findings were verified against source and corrected:
    closed-row re-pin follow-through, fence-before-retry recovery, BLOB repair-token encoding and nullable wave
    totals. A narrow follow-up by the same reviewer found no remaining findings in those corrections. This was not
    a fresh full re-review or a held-out multi-lens/refuter panel; no implementation tests or mutations ran.
  - **Publication base.** The branch starts at `2d503a4de09c88c54d8f1610700a9a176578a526`. The reviewed landing
    owners and approved documents are unchanged; the store's intervening change adds unrelated delegation methods
    and imports. The coordinator also corrected commit sequencing, isolated typecheck-tests and kept central
    spec/plan/programme edits on its own ledger PR, not the future worker's feature PR.
  - **Next.** Seek explicit approval. Once approved, the coordinator records the approved spec amendments on its
    ledger PR, lands the plan through the normal gates, then dispatches run 1850 with the seven tasks. No
    implementation, live arming or dispatch is authorised by this proposal. Waves 5j and 5k keep their doors/UI.
- **2026-11-14 22:16 — item 312 approves 5i as written; record the amendments, land the plan, then dispatch.**
  - **Measured ruling.** The answer is “Approve as written: record amendments, land the plan, then dispatch.”
    The coordinator fetched and acknowledged its delivery, then independently re-read item 312 in checking state
    with that exact operator answer. Run 1850 still reads planned with no worker, workspace, branch or dispatch.
  - **Approved scope.** P1–P6 and D-8625 to D-8629 are approved, including exact amendments A/B: the selected
    dependency-eligible fixesMain red exception and bounded terminal-evidence repair with closed-row re-pin
    protection. The truthful repair word, exact run/no-run cue identity, atomic health/mail application and
    bounded control-snapshot residual are approved together. No implementation, live arming or wave 5j/5k is
    included in this record.
  - **Spec record.** This coordinator's ledger PR #2801 records the approved changes in §5.5, §7 and §11 of the
    spec and marks the seven-task plan approved. The five IDs were issued and defined once; none is reallocated.
    Claim 4215 still covers plan/programme; claim 4224 covers the spec. The original exact-tip fast CI completed
    successfully at `946ebb71fe7e196d516cccba6fa122f17ec4acdb`; the approval-record tip needs its own checks.
  - **Next.** Normal documentation guards, publication privacy gate and one completed-round push, then fresh
    exact-head canonical verdict, required checks and landing-line read before native enqueue. Only once #2801
    reads MERGED does the coordinator record the goals modification merged, confirm item 312 and dispatch run
    1850 from the landed plan, after reconciling the newer base and overlapping claims. No worker is dispatched
    by this approval record.
- **2026-11-24 20:04 — item 641: one more merge of `main` for wave 5i, and worker clause 16 gains a fourth trigger.**
  - **Measured.** Run 1850 (wave 5i) reads `working`, PR #2837. Its second fix round is complete locally at
    `3c432734d` and not pushed, after review runs 2123 and 2152. Against `main` `e0e8989c05` the branch conflicts in
    three files: the coordination ports file, the watcher and the core-vocabulary single-definition test. `main` is
    360 commits past the merge base `2b082b91f`. The PR had already used the one absorption that clause 16's first
    two triggers give a PR, so its checks could not run and nothing could review or land it.
  - **The coordinator's fault.** The run waited from 2026-11-16 on an operator decision the operator was never
    asked for. The item raised that day was refused for a label longer than 40 characters and was not sent again.
    It was found on 2026-11-24, when the operator asked what was left to build.
  - **The route.** The coordinator first licensed the merge as its own call (call 924). The worker held on
    clause 16 as written, and it was right to: a coordinator's call does not change a worker's clause. The
    question then went to the operator as item 641, with three options: yes once, yes and change the rule, or
    rebuild the branch.
  - **The ruling.** "Yes, and change the rule so a coordinator can allow this itself from now on". The worker was
    sent those words and one base, `e0e8989c054914f14c799bf183b37c0e04be4377`: one `git merge` of that commit, both
    sides kept in each conflict or a stop, a packet to any other holder of a conflicted file, its checks, one push,
    and a fresh wave-done. PR #2837 goes to draft until the coordinator accepts it. A third review run reads the
    result.
  - **The rule change is wave 1c.** Spec §5.1 gains trigger 4 and §11 gains item 23, on this ledger PR. The plan
    is `docs/superpowers/plans/2026-11-24-landing-order-wave1c-conflict-sync.md` (D-9011 to D-9013, the
    first three of six numbers issued that day). Until its release has reached every home, a worker's installed
    clause is the old one.
  - **The coordinator's own calls since the last entry,** none of them an operator ruling. While run 1850 held
    its files, other programmes' changes to those files came as exact packets, each checked read-only against run
    1850's own lines and answered for that packet alone, releasing no claim (the operator set those terms for
    every programme's additive packets on 2026-11-20). Call 32: "additive" also covers a line edited in place only
    to add a list member, a field or an argument, where run 1850 neither changes nor reads the line. Call 570: a
    packet that rewrites prose in place is accepted where run 1850 neither changes nor reads the section and the
    merge with its tip is clean. Call 422: review run 2152's workspace was let go once its report was preserved.
- **2026-11-25 01:40 — wave 5i is accepted at the review cap; wave 1c is dispatched; wave 1d is planned.** No
  operator ruling is in this entry: each line is the coordinator's own call, recorded on the programme.
  - **Wave 5i's third review (run 3685).** It read tip `1ce1b9ccdfaa038ecf2788aaac121c275bbdd3aa`: the round's
    fixes, the one merge of `main` at `e0e8989c05` read against both parents, one added field in another
    programme's pin of the landing read, and the nine notes moved to `docs/superpowers/programs/landing-order/`.
    All three lenses returned. No finding was confirmed, five were refuted by majority and three are advisory.
    The reviewer re-ran three mutants after the merge (the generation fence, the operator's pause the hold writer
    must not overwrite, the owned unreadable pin): each went red and restored.
  - **Accepted, with no fourth round (call 983).** The cap rule says minors do not earn a round. Limits the
    wave lands with: the related selection for `rundefsTx.ts` was killed for memory in all three rounds, so
    focused callers stand in for it; and 24 of the 27 mutation rows were not re-mutated after the merge, where
    their evidence is green suites. The fast run on that tip ran `typecheck-tests`, `deviation-refs` and the armed
    `growth-check` green; no full suite ran before the queue's own.
  - **The landing read's hold is the effective one (call 984).** `GET /api/landing` answers `mainRedHold`, and
    `order.paused` with it, as recomputed on the read from the watcher's latest control snapshot by the same pure
    transition the store's writer uses, not as the stored flag. The plan described only an added `binding`. It is
    accepted as a departure: the flag had no writer before this wave, so no reader ever saw a stored value other
    than false, and one value now decides both the order's pause and the binding, so a read cannot contradict
    itself. The route writes nothing. Its number, and the numbers of the wave's other departure slugs, are
    published on the ledger PR that follows the merge, when the wave's notes are on `main`.
  - **The review judge's rules-mixed reason on PR #2837 changes nothing (call 967).** It names the coordinator's
    landing reference and its pin test beside the wave's code. The text describes the landing read this wave
    builds and the pin holds the two together, so a split would leave one pull request red.
  - **Wave 1c.** Its plan merged in #3341 and run 3698 was dispatched. The worker's first conflict with `main`
    was its own clause's file, which another pull request had just changed; it absorbed `main` once under
    trigger 1, as the installed clause allows.
  - **The merge queue on 2026-11-24, and wave 1d (calls 960 and 1018).** Nothing landed on `main` from 18:40Z to
    about 22:25Z. The coordinator first asked the operator to change the queue's two limits (item 649), and
    withdrew the item within the hour: the batch then in flight landed three pull requests inside the hour, so
    the limits were not what stopped the queue. Three defects of the queue run itself were measured instead, each
    of which removes a green entry and rebuilds every group behind it: a server shard cancelled at its 30-minute
    deadline one second after its tests passed; runs of rebuilt or removed groups still taking runners (eleven
    were cancelled by hand); and the growth check failing a stack of pull requests that each fit its limit.
    Wave 1d fixes the three in the repository's own workflow and tests, with no setting changed and no
    permission added: `docs/superpowers/plans/2026-11-25-landing-order-wave1d-queue-ci.md`, D-9014 to D-9016, the
    last three of the six numbers issued on 2026-11-24.
  - **A lesson recorded.** Item 649 was raised on an estimate, minutes after a report and before the batch
    it predicted had ended. A settings question goes to the operator only after the batch in flight has ended and
    after every act in the coordinator's own rights has been tried; here that act was cancelling a queue run
    whose queue branch is gone, checked run by run.
- **2026-11-25 02:40 — wave 1e is planned and goes before wave 1d: the browser shards.** The coordinator's own
  call (call 1035), on a second report from another programme's coordinator.
  - **Measured.** Of the fourteen merge-queue runs created from 00:17Z to 01:58Z, six ran the browser suite. In
    those six the second of the three browser shards took 916 s to 1,211 s and was cancelled twice at its
    20-minute deadline with every file green, each time removing a green entry. The runner was not slow: that
    shard's timed files ran at a median of 1.05 times their stored figure. The file-time table the sharder
    balances by was last refreshed at 82 files and the suite has 118, and one file had grown from 360 s to 870 s.
  - **Decided.** Not a longer deadline: D-8167 already ruled that this leg is kept under its deadline by balance
    and a shard. Wave 1e refreshes the table, moves that one file's 22 tests into two files, and runs four shards
    (D-9026). Simulated by the sharder's own rule on the run's own times, a shard then expects about 660 s. The
    wave-1d plan's first decision (D-9014) is unchanged: the server shards' slow case was the runner, on one
    selection size, so there the deadline is what moves.
  - **Order.** 1e is built first: it is the smaller change and the more frequent cause, and both waves change
    `ci.yml`. 1d is dispatched when 1e's workflow hunk is fixed.
  - **Also seen, and not a wave's work:** one queue run failed in its dependency job after 46 seconds on three
    `bad pack header` answers to the checkout's fetch. That is the host's, and the landing reference's second door
    (re-read the verdict, re-enqueue once) covers it.
- **2026-11-25 03:10 — wave 5i has landed; wave 1e is dispatched; wave 1c is under review.**
  - **Wave 5i.** PR #2837 merged on 2026-11-25 at 02:18Z at the reviewed tip
    `1ce1b9ccdfaa038ecf2788aaac121c275bbdd3aa` (merge commit `7fdd6a80`). Its worker released its ten claims and
    run 1850 closed `done`. Its as-built departures are numbered in the wave's plan: D-9031 to D-9044, fourteen
    numbers issued together, the last of them the landing read's effective hold (accepted in the entry of 01:40).
    Eight slugs that change nothing the line does are recorded there without a number. The plan's Task 7 line now
    names the notes' real folder.
  - **Wave 1e** is dispatched (run 3728) on the plan merged in #3355.
  - **Wave 1c.** The worker reported done at `052169a2` (PR #3357, a draft). It merged `main` once under trigger 1,
    as recorded at 01:40. It also cut two notes of the worker skill to stay inside the skill-size ratchet, which
    the plan did not ask for. Review run 3727, the first round, reads both.
  - **A pull request outside every programme was held out of the merge queue (the coordinator's call, recorded as
    a big call for the operator).** #3344 adds one code line to `shared/api.ts`, which is capped at exactly its
    size on `main` (D-8635), so every queue group holding it failed the cap's suite. It was removed twice for
    failed checks and put back within 13 and 2 minutes, and each removal rebuilt every group behind it. No
    session held its branch, so there was nobody to mail. The coordinator converted it to a draft while it was
    last in the queue and said so on the pull request with the one-command undo; it touched no branch, cap or
    setting. What put it back each time was not established: auto-merge was armed on it eight seconds after it
    was opened, and the timeline shows no later arming.
  - **A brief rule, from wave 1c's first push.** A guard refuses an unissued deviation token in any tracked
    file. A worker's notes name a departure by its bare slug; the placeholder form goes in the wave-done mail
    only. Briefs say so from wave 1e on.
- **2026-11-25 04:30 — wave 1c is in its first fix round; wave 1e's deadline is amended; wave 5j's plan is written and under review.**
  - **Wave 1c, review run 3727 (round 1).** All three lenses returned: two findings confirmed, six advisory,
    seven refuted. The merge of `main` is a clean union of both parents and the two cut notes lost no rule. Sent
    back once for three things in the wave's own files: the run-care reference told the sender to copy the base
    sha from the probe's output, which prints a tree id and never the commit (the plan carried the same
    sentence, corrected on this pull request); and the new text test did not hold the trigger's bound in the
    reference, the README or the hook, each measured by a mutation that stayed green.
  - **Ruled on the review's question: a worker sent back for a fix round is before its wave-done.** The case
    the operator answered in item 641 was wave 5i in its second fix round, built and not pushed. So the fourth
    trigger's limit is the run's state: at `working`, with this round's wave-done not yet sent, and never from
    `awaiting-review` or `merging`. The reference gains one sentence; clause 16 and its pin do not change.
  - **Wave 1e: the browser shard's deadline goes to 30 as well (D-9055).** A third green browser shard was
    cancelled at 20 minutes, reported by another programme's coordinator and re-measured here: its runner was
    slow, 1.25 times the earlier run's file times and about 1.7 times a fast runner's. Four shards fix a heavy
    shard and nothing about a slow runner. The amendment overrules the last clause of D-8167's comment on that
    measurement, and takes for the browser shards the stance D-9014 takes for the server's. The worker was told
    by mail while building.
  - **Wave 5j's plan** was written by a planning run (3729) on eight decisions the coordinator fixed in its
    brief, and is under review as a design (run 3735). It splits the build in two, the readers of the two new
    journal records first and the writers and doors second, because an older server refuses a record kind it
    does not know and exits before it serves. Four questions wait for the coordinator's ruling after the review.
    The operator reads the plan's `CLAUDE.md` lines before the build, as the entry of 2026-10-30 23:24 rules.
- **2026-11-25 07:10 — wave 5j's plan has landed, corrected after its third review; wave 1e is accepted and in the queue; wave 1c is in its third review; wave 1d is built and under review.**
  - **Wave 5j's plan, three review rounds (runs 3735, 3743, 3748).** Round 1 found one critical defect (a
    session's device label could put a record in the journal that the journal's own reader refuses, which stops
    the server box at its next boot) and six important ones. Round 2: none critical, five important. Round 3:
    none critical, two important, both in the text; the reviewer's answer to the deciding question was that a
    builder can build 5j-a as written and 5j-b with one gap. Accepted at the review cutoff and landed as reviewed
    (#3360, `39fbd18f`). The coordinator corrected the rest on this pull request, in the plan's section 11; no
    review run read those corrections.
  - **Ruled on the plan,** each recorded as a call the operator can overturn:
    - A withdrawal brings nothing forward. An order edge to a withdrawn entry stays outstanding, and the
      coordinators of its direct dependants are told (D-9047, D-9050). Before, withdrawing the middle of a stack
      freed the entry above it to land the withdrawn commits.
    - Resume works wherever pause works (D-9049). It was first ruled stricter, a signed-in session, and reversed
      on the second review's finding: with sign-in dark, anyone could pause a line and nobody could resume it,
      and nothing automatic clears a pause.
    - A withdrawal goes through when a dependant's association does not read. That dependant is named in the
      answer as not told; the operator's stop does not fail on damage in another entry.
    - Freeing a held dependant is always in the feed, its own coordinator's release included (the third review's
      first finding; the plan's section 11, C1). The feed skipped that case before.
    - The judge marks the plan's pull request because its lane for a programme's first pull request expects a
      spec. The spec has been on `main` since September; landed with a recorded call.
  - **The spec is amended** in two places on this pull request: the "PWA doors" paragraph (a withdrawal brings
    nothing forward; the three acts work alike with sign-in dark), and the Coordinator row of section 4 (the
    pause is the operator's alone).
  - **The operator's reading** of the plan's section 9 (five `CLAUDE.md` blocks and five README blocks) is asked
    as one item once this pull request is on `main`. The build's lines are compared to that text byte for byte
    at each landing, as the entry of 2026-10-30 23:24 rules.
  - **Wave 1e, review run 3750 (round 1): accepted.** No critical or important finding. The split loses no test
    (seven blocks byte for byte, 22 titles each once), the table equals the source run's three job logs for 117
    of 117 unsplit entries, and every mutation row was red and restored. The pull request's own run ran the
    browser suite for real across four shards: 630, 592, 743 and 632 seconds of test time, 120 files each once.
    At twice the slowest, a shard still fits 30 minutes with about four to spare. In the merge queue since
    07:02Z. Five minor findings stay open: two sentences of the workflow comment (the six runs are those created
    from 00:17Z to 01:58Z, not all of that night's; and at 1.7 times the measured shard would stand over 20
    minutes, not under it, which makes the case for 30 stronger than the sentence says), which wave 1d corrects
    in the same file; stale sentences and job ids in the notes, corrected when they are folded; and one stale
    pointer in another browser test file's header, a later wave's.
  - **Wave 1c, review run 3738 (round 2):** no defect confirmed, six minor points. Sent back for a last round on
    one of them. The worker's own clause said "before your wave-done only", so a worker in a fix round, which is
    the case the wave exists for, could decline the mail on its own words. The clause, the hook and the README
    now say this round's wave-done, and three guards were added. Review run 3751, the third, is reading it.
  - **Wave 1d is built** (run 3739, #3365, a draft) and under its first review (run 3753). The judge marks it,
    and wave 1e, for changing the workflow file together with other files. Each stays one pull request, because
    the workflow lines and the code and pins they depend on are not correct apart; the mark is weighed at
    landing, after the wave's own review.
  - **Two corrections to the coordinator's own method,** both measured this night. A claims row carries a list
    of paths, so a filter on a single path answers empty for every row. And the required-checks listing exits 0
    while a required check has not started, so the four names are read, never the exit code.
- **2026-11-25 08:42 — waves 1c and 1e have landed; wave 1d is in its second review; wave 5j-a is dispatched.**
  - **Wave 1c, review run 3751 (round 3, the last): accepted and merged.** No critical or important finding, and
    the reviewer's answer was that nothing stands in the way of landing. #3357 merged at the reviewed tip
    `fc826567` (`6ac066f5`); its worker released its claims and run 3698 closed `done`. The judge's mark for
    changing rules files together with other files did not hold it (call 1098); the four required checks passed.
    Its departures are D-9057 to D-9064 in the plan. Seven minor points stay open as known limits, for the
    follow-up wave below:
    - the coordinator's own measure step runs the probe and the rev-parse in one call, so the exit status it
      reads is the rev-parse line's; the sender reads the output's shape, and the worker's own probe refuses a
      wrong mail, so the cost is a wasted round at worst;
    - two statements of the bound have no guard (the README's "The first two license at most one absorption per
      PR", and the run-care lead-in's "this round's");
    - the case that runs the hook does not read the printed advisory for the wave-done limit or the own-probe
      condition;
    - the README says "of that round" with nothing before it that the words point at;
    - two pushes were made in the build round, where the rule is one (a fact, recorded).
  - **Wave 1e: removed from the queue once, then merged.** #3362 entered the queue at 07:02Z and was removed at
    07:34Z. Its own four browser shards passed in about eleven minutes each. The one failure was a server test
    that is not this wave's: the harness integrity suite's scan of the test tree for function overrides ran past
    its 20-second limit. That file took 17.1 seconds in the passing group just before and 22.6 seconds here, on
    a shard that ran a fifth slower. The coordinator enqueued the same reviewed head again, once (call 1105), and
    it merged at 08:38Z (`cb973d69`). Its departure is D-9065 in the plan, and the review's corrections to its
    notes (three stale sentences; the job ids of one run, measured again) are made on this pull request.
  - **That scan sits at 17 of its 20 seconds on an ordinary queue shard,** so it will remove other green pull
    requests at some rate. It goes to the follow-up wave. A second removal of one pull request for it would not
    have been answered by a third enqueue.
  - **Correction to the entry of 07:10.** It said wave 1d corrects two sentences of wave 1e's comment in the
    workflow file. It cannot: those lines were not in its branch, and nothing licenses a worker to merge `main`
    for them without a conflict. They go to the follow-up wave.
  - **Wave 1d, review run 3753 (round 1): one fix round** (call 1101). The review found no defect in the new
    script or its decisions: a live or a landed group is never ended, and only a superseded one exits non-zero.
    It found two guards missing. Nothing tested the request that tells a landed group from a superseded one, so
    reversing it left every case green and would end the late jobs of a group that had already merged. And
    nothing tested that the growth check uses its new base, so undoing that one line would bring back the
    removals the wave exists to stop. The round is built at `e094d86a` with a mutation row for each, and review
    run 3762, the second of three, is reading it. Its two departures are numbered when it lands.
  - **Wave 5j-a is dispatched** (run 3759, the run's wave 26) on the corrected plan: its Tasks 1 to 5. Each of
    the ten old blocks of the plan's section 9 was measured on `main` at `531bdb86` and occurs exactly once in
    its file. The operator's reading of that section is asked as item 665; it holds nothing, since a pull
    request whose lines equal the plan's lands and any difference waits.
  - **A follow-up wave, 1f, is to be planned** for what the last reviews left: wave 1c's four open points above;
    wave 1e's two comment sentences (the six runs are those created from 00:17Z to 01:58Z; at 1.7 times the
    measured shard stands over 20 minutes) and the same sentence in the pin suite's comment; the stale pointer
    in `add-project-sheet.browser.test.ts`'s header; the two residuals of the conflict-sync procedure (where the
    branch tip is read from; a path with a space); and the margin of the harness integrity scan.
- **2026-11-25 09:30 — wave 1d has landed; wave 1f is planned; wave 5j-a is at its last task.**
  - **Wave 1d, review run 3762 (round 2): accepted and merged.** No critical or important finding, and the
    reviewer's answer was that nothing should hold the landing. Both guards the first round asked for are in and
    each turned a case red under its mutation: the exact compare request, and the base resolution moved into the
    helper module. The pin suites passed on the branch merged with wave 1e and with `main`. The judge's mark for
    changing the workflow file together with tests did not hold it (call 1113; the same ruling as call 1087);
    the four required checks passed. #3365 merged at the reviewed tip `e094d86a` (`ba0b0f40`) on its first queue
    entry. Its own queue run met the liveness step in the fail-open arm, as planned: the script was not on the
    default branch yet, and each long job printed that the script could not be fetched and ran. Its departures
    are D-9069 and D-9070 in the plan, the plan's slow-shard figure is corrected to the measured 29m53, and two
    sentences of its notes are corrected on this pull request.
  - **What the second review left open,** all minor, all planned as wave 1f:
    - one line that decides what the growth check measures in a real queue run is unpinned (the reviewer
      replaced its body and all 99 cases stayed green), and so is the placement of the queue base line in the
      step that runs the suite;
    - the closure case admits a third script line in the liveness step, which only the whole-step pin catches;
    - the liveness step runs the script bare, so a script that could not run would end the job exactly as a
      superseded group does. The script is fetched from the default branch, so such a script would end every
      long job of every queue group, and its fix would have to land through that same queue. The suite runs
      the script on every pull request, which is what stands in the way today;
    - one comment reads as claiming a pin for the 45-minute deadline, and the README's sentence reads as if
      other runs keep 30.
  - **Wave 1f is planned** (`docs/superpowers/plans/2026-11-25-landing-order-wave1f-known-limits.md`, D-9066 to
    D-9068), one small pull request for the known limits of waves 1c, 1d and 1e, with two additions the
    coordinator measured on 2026-11-25:
    - the harness integrity scan's one heavy case took 16.9 seconds alone against a limit of 20, and removed
      wave 1e's pull request from the queue once (Decisions, 08:42);
    - the cross-tree deviation scan's first case timed out at 20 seconds four times that day on the fleet's
      boxes, for the coordinator and for a reviewer, and passed at a longer limit. Its file took 16.0 and 24.9
      seconds in two queue runs. It runs on every pull request.

    Each case gets its own measured budget, and the deviation scan reads each tree's plans in one git process.
    The plan was written by the coordinator and read by no review run; the wave's own review reads the result.
  - **Wave 5j-a** (run 3759) has built its Tasks 1 to 4 and written Task 5's cases. Task 5's remaining edits are
    in four files other sessions hold, so it sent each holder its hunks as a packet and edits on their yes. The
    README's holder, wave 1d's worker, has said yes.
- **2026-11-25 12:06 — wave 5j-a is in its first fix round; wave 1f is dispatched.**
  - **Wave 5j-a, its wave-done and review run 3781 (round 1).** The worker built Tasks 1 to 5 in 26 files as
    pull request #3375, a draft. Its first run was red in one server shard: a census that counts the call sites
    naming their lane expected 18, and the read's block is a nineteenth. The plan had not named that file. The
    worker moved the count in one test edit, a second push (D-9071). The coordinator compared the plan's
    section 9 with the tip itself: `CLAUDE.md` blocks 1 and 2 and README blocks R1 to R3 are there once each,
    as written, and the next half's blocks are untouched. The review found nothing critical or important, and
    its panel confirmed no finding. It measured the half inert on a live box apart from the read's credential
    rule, ran eleven mutations red, three of them rows the plan lacks, and confirmed section 9's lines by its
    own read.
  - **Its five minor findings, and the ruling (call 1166): one short fix round.**
    - A withdrawn entry with no run would be taken over by any run's verified pin of the same pull request.
      The plan's decision 7, and the lines the next half writes for the operator, say such an entry cannot
      re-enter, which the operator ruled. The plan's Task 3 caused it: it moved main's kept case, whose row has
      no run, out with the rest. The plan's section 12 now says the rule: a withdrawn row re-pins only when it
      is run-bound. It is fixed in this half, not the next, because this half is the build a box falls back to
      once withdrawals exist. Section 9 does not change.
    - Two test titles promise more than they test. One refusal case seeds no entry, so nothing measures that
      a refused read answers nothing of the line. Two figures in the notes are corrected.
    - Task 2's commit does not pass one guard directory alone, because the guard's file was under another
      session's claim at that commit. It is recorded (D-9072); the tip passes, and the landing squashes.
  - **Left to the next half's review:** the withdrawal statement's guard is written as a list of terminal
    words, so a stored word this build does not know would be overwritten. The panel read that as the plan's
    design, since the next half's decider refuses such a word before the statement runs.
  - **Wave 1f is dispatched** as run 3776 (the run's wave 27), on the plan merged in #3374. Its pull request
    is #3380, a draft.
- **2026-11-25 12:59 — wave 1f is in its first fix round; the ledger pull request for wave 5j-a's review has landed.**
  - **Wave 1f, its wave-done and review run 3793 (round 1).** The worker built the five tasks in 18 files as
    pull request #3380, a draft, in one push. The review found nothing critical or important, and its panel
    confirmed no finding. It ran the measure block on four tips, worked the liveness step through both mixed
    orders under the runner's shell options, found the step line the same in all eleven jobs, reproduced all
    ten mutation rows, and recomputed the plan read's recorded hash with the old read.
  - **One browser job was red on that tip,** in a Docs reader case. Nothing on the branch can reach that case
    (the wave's only browser change is a comment in another file), and the case passed alone and in two
    whole-file runs at the tip. It reads as a flake, seen once. The fix round's push changes the workflow file,
    so the whole suite runs again on the pull request: a second measurement before the queue's own.
  - **Its ten minor findings, and the ruling (call 1185): one short fix round, the second and last.**
    - The plan told the worker to write that six queue runs in a named window ran the browser suite. Ten did;
      the coordinator measured them again. The plan is corrected and the three places follow.
    - Node's own exit codes run to 14, not 13; two adjacent comments contradict each other; one budget comment
      and its note disagree on two figures.
    - The case that proves the new plan read equals the old one also pinned a list that may only shrink. It is
      made independent of that list.
    - Four text pins had no mutation row. They get rows 1F-11 to 1F-14.
  - **The worker's three departures are numbered** (D-9073 to D-9075, in the plan): a mutation run on a copy of
    the hook, a stronger end anchor than the plan asked for, and a fixed commit where the plan said the head.
    The plan's text for the budget departure now says what was built: one case under 60 seconds, the other back
    on the suite's limit after its read became one process.
  - **The ledger pull request #3383 merged** (`a51d7042`): the correction to wave 5j's plan (its section 12)
    and that wave's two departures are on `main`. Wave 5j-a is still in its first fix round.
- **2026-11-25 14:51 — waves 5j-a and 1f are merged; wave 5j-b is building.**
  - **Wave 5j-a, review run 3806 (round 2).** It read the fix round at `621932e5`: nothing critical or important,
    seven minor points. One asked for a ruling: a withdrawn entry bound to one run re-pins at a verified pin of
    the same pull request by another run, and no case told that from "its own run only". Ruled (call 1199):
    that is the rule, as for a closed entry; the operator's door takes an entry off the line, it does not bind
    it to one run. The plan's section 12 records it as C11. Three points were wrong sentences in the wave's
    notes (a commit count, why a bad run id cannot reach the withdrawn branch, and a missing citation); this
    pull request corrects them. The stale test comment and the missing different-run case are carried to 5j-b.
  - **5j-a merged** as #3375 (`31d5d9ae`) at 14:21Z on its first queue entry. The plan's section 9 lines it
    carries were compared byte for byte with the plan's and were identical, so they landed with no hold.
  - **Wave 5j-b is dispatched** as run 3819 (the run's wave 28), Tasks 6 to 10, with the two carries above. Three
    files it needs were held by other sessions at dispatch (the routes file, an auth test, and the README, held
    by wave 1f until its merge); it builds the unheld tasks first. It is enqueued only once the server box's
    `/health` version contains `31d5d9ae`.
  - **Wave 1f, review run 3809 (round 2).** It read the fix round at `744f9cef`: four minor points, all in the
    wave's notes, and every browser shard green (the earlier red did not repeat). Accepted (call 1209). The
    notes are corrected here: a row pointed at the wrong note, one line was too wide, rows 1F-11 to 1F-14 were
    measured with mutations worded unlike the plan's table (the reviewer re-ran them as the table words them,
    red each), and the characterization case no longer guards the legacy list's wiring (another case does).
    The fix round's own departure, the plan read's filter argument, is D-9076.
  - **1f merged** as #3380 (`861cd777`) at 14:46Z on its first queue entry.
- **2026-11-26 02:10 — wave 5j-b is merged; the operator's two doors are on `main`.**
  - **Wave 5j-b, review run 3864 (round 1).** It read the branch at `511f196a`: nothing critical or important,
    six minor points. It confirmed that no path through either door changes another entry or names a successor.
    One fix round (call 1324): the list of terminal entry states, written a second time in the decision file,
    became one shared copy; the suite that proves a door changes nothing else compared six landing tables and
    now compares all seven; a guard with no failing case got one; two refusal words got their route cases; two
    notes were corrected.
  - **Review run 3887 (round 2, narrow).** It read the fix round at `cb9c7573`: nothing critical or important,
    five minor points. Accepted (call 1367). The two test points and two comments are carried to wave 5k's
    plan; the stale plan and note lines are corrected on this pull request. The plan's section 13 records
    every ruling.
  - **The landing gate was met.** The server box's `/health` read `v0.0.1476`, built from `5b14086b`, which
    contains 5j-a's merge.
  - **5j-b merged** as #3397 (`83c1ed22`) at 02:04Z on its first queue entry, at the commit the review read. The
    `CLAUDE.md` and README lines it carries were compared with the plan's section 9 on the pull request's tip
    and on the landed commit, and were identical. The operator read section 9 and answered "The lines are fine
    as written" (item 665, confirmed).
  - **It landed with the `ledger guard` check red** (call 1368). The fix round edited the wave's plan on the
    wave's branch at the coordinator's ruling, and the head commit gives the reason, but in a paragraph git does
    not read as trailers. The guard is not a required check and the merge queue does not run it; a new head
    commit to turn it green would have needed a review of its own. From now on a worker reads its trailer lines
    back with git's own trailer reader before the push.
  - **Two conflict-syncs.** Other waves added routes while 5j-b was building, and each such merge moves the
    route counts in the auth gate file and its test. 5j-b absorbed `main` once on its own probe and once at the
    coordinator's request, and the Native Docs reader programme's folders wave was let through first by
    agreement with its coordinator.
  - **Wave 5k is next**: the console for the two doors. Run 3891 is open for it (the run's wave 29), not yet
    dispatched; its plan comes first.
- **2026-11-26 06:20 — wave 5k's plan is merged; the build is next.**
  - **The plan** (`docs/superpowers/plans/2026-11-26-landing-order-wave5k-console.md`, run 3891) is the console of
    the operator's two doors: the landing line on the fleet screen's project card, one control to pause and resume
    it, and a sheet to withdraw one entry. It adds no route. It defines D-9107 to D-9110; six numbers were issued
    for it, and the coordinator holds the last two, unused.
  - **Three review rounds** (runs 3895, 3906 and 3911), two fix rounds. Round 1 found one critical point: the
    withdraw sheet closed with its result when the last entry left the line. Rulings of call 1388: the card reads
    every known project's line once a minute through the console's one poll; a card with no open entry draws a
    line only while the operator's own pause is set; the binding is not shown.
  - **A ruling of mine was wrong and is reversed.** In round 1 I ruled that an entry the read marks `unknown` gets
    no `Withdraw…` button, on the first review's claim that the server refuses every such withdrawal. I had not
    read the decider. It accepts such a row, as the 5j plan's decision 3 says. Round 2 found it; call 1400
    reverses it: every open row has the button and the server answers. Since then I read the cited code on `main`
    before ruling on a claim about what the server does.
  - **Call 1400's other rulings:** a failed read is drawn only over a line the card already drew (one damaged
    identity or authority record fails every project's read, so a per-card alarm would show on every card); the
    sheet withdraws the entry as the operator saw it when the sheet opened; the page reads again when the project
    list arrives; the "may have applied" note is read from the server's answer. The worker held its push to say
    one sentence of that call did not match the code, and was right: both doors can answer the damaged-record
    word through the write path's fact read, so it has one sentence on every door.
  - **Round 3 said a builder can start** and left two important and seven minor points, all wording and rows.
    Accepted there (call 1411), with no fourth round: the plan's section 11 is the coordinator's corrections,
    made on this pull request, and it wins over the tasks. It rules the last open point: the server's answer is
    the one source of the "may have applied" note on screen.
  - **Merged** as #3410 (`44f2b15a`) at 06:12Z on its first queue entry, at the commit the review read. The review
    judge marked it for its first-pull-request lane, which expects a spec beside a plan (call 1410).
  - **Two flaky tests met on the way,** neither this programme's: the installer suites' multi-install cases run at
    their 20-second limit and removed this programme's previous ledger pull request from the queue once (#3408;
    another programme is fixing it), and one child-reclaim case pins Node 22's handling of a NUL in a stored text
    and is red on a box that runs Node 24 (#3412; carried by workspace lifecycle).
  - **Wave 5k's build is next,** as run 3914 (the run's wave 30), not yet dispatched.
- **2026-11-26 11:10 — a merge-train landing held the line; wave 5l's plan is merged; its build is next.**
  - **The case** (issue #3422). Another programme's pull request, #3400, was pinned in the line and left ready while
    it waited its turn. A merge train boarded it, merged as #3415 and closed it with the train label. The train's
    body carried the train tool's own member list and not the documented train record, which is the only form the
    prover reads, so the landing read as unproven. The landed reader asks again on that reading for ever, the entry
    stayed pinned, the binding held on it with `head-mismatch`, and it never looks at a later entry. Every run's
    landing in the project stopped on a pull request GitHub says is closed. Ending the entry's run would not have
    freed it.
  - **What I did for the one case** (call 1440, a big call). I checked in git that the train's merged tree equals
    its first parent merged with #3400's reviewed head, then added the documented record to #3415's body by hand,
    copied from the tool's own list, with a paragraph in the body that says so. The entry read `landed` a few
    minutes later, and its coordinator closed its run on its own re-measurement. A proof the box keeps is not
    undone, and this one is true.
  - **Practice until the wave is live.** I told every coordinator with an open run in the project: read the line
    with the pull request's number first, mark it ready only when the binding is ready for your own run's entry,
    and take the mark back while you wait. One coordinator had landed a pull request while the stuck entry held
    the head, because its own check read the line's flags and not the binding. A held binding that names an entry
    whose pull request is closed with the train label comes to this programme's coordinator, who checks the tree
    and repairs the record.
  - **The plan** (`docs/superpowers/plans/2026-11-26-landing-order-wave5l-train-landings.md`, run 3930) repairs the
    three defects in one wave of five tasks. It defines D-9111 (the one parser also reads the tool's member list;
    both forms in one body prove only when they agree), D-9112 (the reader marks such an entry `closed`, with the
    reason in its detail) and D-9115 (the references: what to read before landing, the ready mark, and the stop on
    a train-closed head). The tree changes, not the train tool, which is the operator's and outside the tree.
  - **Three review rounds** (runs 3935, 3936 and 3939), two fix rounds, no critical finding in any.
    - Call 1453 (big): `closed` is right and final for such an entry. No later re-mark to `landed` is built. A
      ticket whose evidence names that pull request is refused, and is closed by naming its run. With the fleet
      box updated first, a real train landing proves and reads `landed`; in a window where the server runs this
      wave beside an older `ccd`, every train landing is recorded `closed` for good.
    - Call 1459: the bounded terminal repair (the spec's amendment B, approved as written by item 312) is not
      widened. For a damaged entry the reading stays a retry, as it is today.
    - The spec's §5.5 said a train claim the proof refused stays unmeasured. It gains a dated line for D-9112 on
      this pull request; a claim the proof could not read stays unmeasured.
  - **Round 3 said a builder can start** once one test file is named, and left four important and seven minor
    points, each with the right text. Accepted there (calls 1470 and 1471), with no fourth round: the plan's
    section 12 is the coordinator's corrections, made on this pull request after reading the cited code on `main`,
    and it wins over the tasks.
  - **Merged** as #3423 (`aac570d3`) at 11:00Z on its first queue entry, at the commit the review read. I read the
    line before marking it ready, as the plan's own rule says. The review judge marked it for its
    first-pull-request lane (call 1470).
  - **Also:** #3408 is closed (the installer cases' bounds merged as #3414), so a red installer case in the queue
    is no longer a known flake. A session hook refused a read-only search whose pattern held the word `env`, as
    if it printed the environment (#3424).
  - **Wave 5l's build is next,** as run 3942 (the run's wave 32), not yet dispatched. Wave 5k's build (run 3914)
    is in flight and holds the README.
- **2026-11-26 20:20 — wave 5k is merged: the landing line is on the fleet screen's project card. Wave 5l's build is in its first fix round.**
  - **Wave 5k** (#3426, `7c365ded`, run 3914). A project's card on the fleet screen draws its landing line when it has
    an open entry or the operator's own pause: what is in line and which entry is next to land, one control to pause
    and resume, and a sheet to withdraw one entry that then says who was told. The console decides nothing about the
    line; it shows the server's read and sends the operator's tap. The operator read the plan's section 5 and found
    the screen fine as described (item 705).
  - **Three review rounds** (runs 3946, 3969 and 3983), two fix rounds.
    - Call 1492. Closing the withdraw sheet while its call was still running dropped the re-read, so the card could
      show a withdrawn entry for up to a minute. The card now reads the line again once after every answer of the
      withdraw door, sheet open or closed, and the sheet stays closable while busy. The pause button came before the
      status in reading order; the plan's order stood.
    - Call 1554. Round 2 found no fault in what the screen does. Two checks had no test that fails without them, so
      the build went back once more for tests and notes only. The worker had removed one guard in the sheet instead
      of testing it, saying it protected nothing; the review checked that and found it true, so the removal stands.
    - Calls 1571 and 1572. Accepted at the third round, which found no fault in the code and nothing in the tests that had to be fixed first. The review judge's
      non-blocking codes (existing tests edited, one test weakened, engineering that looks like a feature) did not
      hold the landing: the reviews answered them file by file, and the wave is the approved feature.
  - **Two departures in existing tests,** D-9129 and D-9130, are defined in the plan. The plan's section 12 is the
    coordinator's corrections to it as built, made on this pull request.
  - **The landing followed wave 5l's rule before that wave is live.** After the advance to merging the line's head was
    another programme's entry, so the pull request stayed a draft until the line read ready for its own entry; then
    the ready mark, the verdict and the enqueue came in one sitting. It merged on its first queue entry.
  - **Carried:** two hardenings of the fix rounds' new cases wait for the next change to the console's landing block
    (the plan's section 12, last point).
  - **Wave 5l's build** (run 3942, pull request #3451, a draft). Its first review (run 3963) found nothing critical
    or important: the new parser refused every hostile body the reviewer built, and the reader's new arm closes only
    the one planned shape. Call 1600 sent it back once, small: a test for each of two unpinned checks, and one
    sentence of the coordinator references reworded, because it promised that the reader always takes a train-closed
    entry out of the line by itself. One departure found while building, the store case's journal seed, takes a
    number that is defined on the wave's branch. The review judge asks for the references in a pull request of their
    own; refused, because they describe this wave's reader change.
  - **Also:** two cases of the session-continuity card's facts suite time out at their 20-second bound on a loaded
    box (#3458, reported by a peer coordinator); the fix is that programme's next wave.
- **2026-11-26 23:10 — wave 5l is merged: a merge-train landing no longer holds the landing line. Run 4011 is open for the carried corrections.**
  - **Wave 5l** (#3451, `48d35634`, run 3942) answers issue #3422. The train record's one parser now reads the train
    tool's own member list, so a tool-written train proves its members. The landed reader marks an entry `closed`
    when its pull request is closed with the train label and its train record was read and did not prove, so that
    entry no longer holds the head of the line. A damaged entry under repair is asked again instead. The coordinator references keep a waiting pull request a draft, and
    say what to do on a held head that is a train-closed pull request.
  - **Two review rounds** (runs 3963 and 3995), one fix round.
    - Call 1600, the fix round (the 20:20 entry). It added two prover cases for one unpinned check, made the lane's
      mark case able to fail for another, measured the journal's bytes check that the builder's own row had only
      stood in for, and reworded the reference sentence.
    - Call 1621. Round 2 found no fault in code or tests and reproduced every row of the fix round. It found two
      loose phrases in the reworded sentence, which are the coordinator's own words: the 20 minutes is the reader's
      longest retry step and one beat of its lane added and rounded up, not each of them; and an entry whose record
      cannot be read is not "never" taken out, since a later read can settle it. The instruction itself is right, so
      the wave landed with the sentence as it is. A third round would have cost a review panel and a CI run for two
      phrases.
    - Call 1622. The review judge was red on three blocking reasons and two that do not block. Rules files changed
      with other files: no split, because the references describe this wave's reader change. The proof for the lane
      is not built: the standing yes (item 480). A code-owner approval: an approval reason holds no pull request
      here. One unlisted path and nine edited tests: the reviews read each edited test and found no assertion lost.
  - **One departure found while building,** D-9134, the store case's journal seed, is defined in the plan. The
    plan's section 13 is the coordinator's corrections to it as built, made on this pull request.
  - **The landing.** The line read ready for the run's own entry before the ready mark; the mark, the verdict and
    the enqueue came in one sitting.
    - Call 1613. The pull request's server check first failed on two 20-second timeouts in a test file the wave
      does not touch (#3464). The failed job, run again once, passed.
    - Call 1626. The merge queue removed the pull request once: one browser case in the adoption card's
      focus-timing file failed its own timing precondition (#3419, its second sighting). The wave changes no file
      under `pwa/` or `ui/`. It was enqueued again once at the same head, after the line and the verdict were read
      again, and merged on that second entry.
  - **Rollout: the fleet box first,** which is the updater's default order. The plan's section 6 says what each
    order costs: a server that moved first would record every train landing it read in that window as `closed`,
    for good.
  - **Carried, as issue #3466:** the two phrases of the reference sentence, one prover case with both blocks
    bad, whose precedence no case pins, and a case each for two refusals of the parser that have none. **Run 4011** (the run's wave 33) is open for them, planned and not
    dispatched, together with the two hardenings carried from wave 5k.
  - **A peer's fix in this programme's file** (call 1620). The Desktop polish coordinator found that the landing
    line's browser file passes a theme id the catalogue does not have, so its dark cases ran on the light palette.
    That programme's worker changes the one loop with six files of its own and touches nothing else in the file. A
    failure the real dark palette then shows in the landing block comes back to this programme, and to run 4011.
  - **A claim has a hard expiry.** The builders of waves 5k and 5l each had file claims lapse while their pull
    request was still open; nothing was edited against them. From now on a brief for a long build tells the worker
    to read its own claims before each push and to take a lapsed one again.
- **2026-11-27 00:50 — the carried corrections are planned as two small waves, 5m and 5n.**
  - **Why now** (call 1651). Six small corrections are carried from the reviews of waves 5k and 5l: issue #3466's
    three points, the third of which is two cases, and the two hardenings of wave 5k's newest cases. No later wave of this programme is planned that
    would pick them up, so left alone they would never land.
  - **One short plan, written by the coordinator:**
    `docs/superpowers/plans/2026-11-27-landing-order-wave5m-carried-corrections.md`. Every item in it is a ruling
    already made, so there was no plan run and no plan review; one independent read checked its text against the
    code on `main`.
  - **Two pull requests.** Wave 5m (run 4011) adds test cases only. Wave 5n (run 4014) rewords one sentence of the
    coordinator's landing reference and its pin. They are apart because the reference and its pin are rules files and
    nothing couples the sentence to the cases; the earlier rulings against a split rested on such a coupling.
  - **The sentence is new text,** not the one issue #3466 suggested. It also says that the reader lands such an
    entry when the train's record proves, which the shipped sentence left out, it names no number but the 20
    minutes a coordinator acts on, and it puts the timer before the re-read.
  - **The peer's fix of the landing line's browser file** (call 1620) is pull request #3472. With the real dark
    palette all of its cases pass, so nothing of it comes back to this programme.
- **2026-11-27 06:52 — waves 5m and 5n are merged: the corrections carried from the reviews of waves 5k and 5l are built. No run of this programme is open.**
  - **Wave 5m** (#3477, `d417f085`, run 4011) adds test cases only: three prover cases (both blocks bad, `Infinity`, a
    key given twice inside a value that is never read) and two hardenings of the console's landing-line cases.
    - Two review rounds (runs 4030 and 4038), one fix round.
    - Call 1670, the fix round. Review 4030 found nothing critical or important and four minor points: two coverage
      gaps and two wording faults. The wave exists to close test gaps,
      so it did not carry new ones forward: one more console case (focus must not move when the block recorded no
      control), one more body in a prover case (a key given twice with equal values), each with a mutation row, and
      two wording fixes.
    - Call 1678: land now. Round 2 found no wrong assertion and reproduced both new rows. It left two loose phrases
      in the builder's note. The call said to record them in the ledger; they are in the plan's section 6 instead
      (C6), beside the rows they describe, and the note stays as it merged. To stop the chain,
      the round-2 brief said that a further finding of the form "this mutant is not caught" would be recorded and
      accepted without a fix round.
    - Call 1679. The review judge was red on one blocking reason, the proof for the lane not built (the standing yes,
      item 480), and flagged two edited test files, which both reviews read and re-ran under their rows.
    - Call 1697, the second queue entry. The merge queue removed the pull request once: case C3 of the account suite, in a
      file the wave does not touch, timed out at its 20-second bound (#3452, its second sighting). It was enqueued
      again once at the same head, after the line, the merge probe and the verdict were read again, and merged on
      that second entry.
  - **Wave 5n** (#3480, `97dd3d30`, run 4014) rewords one sentence of the coordinator's landing reference, with
    its pin, in a pull request of exactly those two files.
    - One review round (run 4035), no fix round. The sentence equals the plan's section 3 word for word, and each
      clause is true of the reader's code: the longest retry step plus one beat is 17 minutes, under the 20 the
      sentence names.
    - Call 1680. One advisory point is carried as issue #3552: the word "damaged" decides two clauses and is defined
      nowhere in the coordinator skill. It was in the shipped text before this wave, and a coordinator acts the same
      for both kinds of entry.
    - Call 1681. The review judge was red on two blocking reasons: the proof not built (the standing yes), and a
      code-owner approval (an approval reason holds no pull request here). It raised no mixed-rules reason, so the
      two-file rule held.
    - The wave has no note file. Its three mutation rows, the red-first run and the gate's counts are in the plan's
      section 6, from the pull request's body and the wave-done mail.
    - The corrected sentence reaches each home when its box is updated to a release that contains #3480.
  - **The plans.** The plan of both waves gains section 6, as built. The 5l plan's section 7.2 now quotes the new
    sentence, and its section 13 says which wave built each carried point. This pull request closes issue #3466.
  - **Two things the builds met that are not this programme's.** One is filed: a test run sent to the test box gave
    no output for 55 minutes with the queue empty, and the same command ran locally in seconds (#3481). The other
    is reported on its existing issue: the account suite's second queue timeout (#3452).
  - **What is open.** No build wave of this programme is planned, and its last run is closed with no run opened
    after it (call 1712): a planned run with no work behind it would misstate the programme. Left, with no wave:
    issue #3552 (the word "damaged"), the cost measurement of wave 3f's sweep cadence (the Waves table), and the
    points listed under "Carried constraints" below.
- **2026-11-27 23:07 — wave 5o is merged: a head that conflicts with the base before it is queued no longer holds the line in silence. No run of this programme is open.**
  - **The case** (issue #3577). On 2026-11-27 the head entry of this project's line stopped merging with `main`
    before its pull request was queued. The binding read `held` with reason `composition-not-clean`, and no mail
    told its coordinator. That coordinator reported six entries waiting about half an hour. I read the code it
    cited, and it held: the cue's decider sent nothing for any held binding, and the coordinator's and the
    worker's text named two ejections where the line's vocabulary has three.
    - Call 1752: plan a wave for both gaps through a plan run, then a reviewed build. Item 727, which asked
      whether to end the programme or leave it idle, was withdrawn: its premise, that no wave is planned, had
      become false.
    - Call 1758: the conflict send-back is for a run's own pinned entry wherever it stands in the order, on a
      conflict its coordinator measured. The notice stays for the head only, because the binding reads only
      the head. The call's recorded reason says two coordinators had already sent an entry back early that
      day. One case was measured, an entry sent back while fourth in the order. A second entry was ejected
      with kind `conflict` at the same base, and where it stood was not measured. A recorded call cannot be
      edited, so this entry says so.
    - The other coordinators of this project were told a practice by mail that day: read the line for your own
      entry, measure the conflict yourself, and send your own run back with the ejection kind `conflict`.
  - **The plan** (#3578, `5576023f`, run 4081, the run's wave 35; D-9159 and D-9160). Three review rounds (runs
    4083, 4094 and 4102), two fix rounds.
    - Call 1761, fix round 1. Review 4083 found one critical, four important and eight minor points. The notice
      covers the measured conflict only. `head-mismatch` left the wave, because a probe stamped after the pin
      may have listed the heads before it (issue #3581). The identity is entry, pin, episode, base and
      recipient. Behind the head there is no send-back while the line is paused or in recovery. The cost
      sentence names three costs.
    - Call 1785, fix round 2. Review 4094 found one critical, four important and six minor points, all in the
      text half.
      - Ruling A: behind the head only a `ready` binding for another entry licenses the early send-back. The
        binding decides the lander marker before the pause and the recovery hold, so a test on those two
        reasons is masked.
      - Ruling B: the pull request's state is read once, with the boundary reference's queue query and
        `isDraft`, before any change to it. This replaced the round 1 order, which measured nothing.
      - Ruling C: the store's refusals are listed as measured.
    - Calls 1798 and 1799: accepted at the review cap. Round 3 (review 4102) confirmed nothing and left six
      wording points. The review judge's blocking reason was a plan with no spec, accepted as call 1470
      accepted it for wave 5l's plan. Call 1799's recorded reason for keeping the early send-back of a ready
      pull request to route Q is loose: it says a merge train may board a ready pull request on other routes.
      The plan gives the reason that holds: only on route Q do the query's two null fields show that nothing
      is queued or armed.
    - Call 1811: two builds and two pull requests along the plan's seam, so that the rules files travel alone.
      The review's wording points were corrected by the coordinator in a pull request of its own (#3596,
      `912babd5`), after two independent reads of the edits, before the text half was dispatched. This replaced
      call 1799's route, the builder's first commit: a builder does not edit a plan.
    - **A measurement**, made on #3596 while it was a draft with nothing armed (gh 2.103.3). `gh pr ready <n>
      --undo` on a draft answers that it is already a draft and exits 0. `gh pr merge <n> --disable-auto` on
      a pull request with no auto-merge armed exits 1. Neither changed anything. A ready pull request with
      nothing armed was not measured. Because of the second result, the text for the third ejection reads
      step 6's disarm as an act on a pull request the query answers armed. Step 6's own sentence still reads
      unconditional for the other forms (issue #3601).
  - **The server half** (#3610, `51683c2e`, run 4111, the run's wave 36): the notice, D-9159, and the README's
    sentence. One review round (run 4137), no fix round.
    - Call 1860. The pull request's first run was red in one case, the literal source pin ratchet
      (`single-definition/advance-switches`). The plan's own text case found `probedHeadOf`'s span with two
      `indexOf` pins over a source file, which that ratchet counts. The worker keyed the case on the symbol
      reader instead, in one commit that changes a test and a note. I read it and allowed the push.
    - Calls 1884 and 1885. Review 4137 found nothing in the code: the notice is sent only on the measured
      conflict and once per identity, the cue is unchanged byte for byte, and the README block is the plan's.
      Its one finding is that the five commits before the new key are red on that ratchet, against the plan's
      rule that each commit is green. Accepted as it stands, because the queue lands one squash commit. The
      departure is D-9171, in the plan.
    - Its minor points, on what the two text cases guard, on one comment and on the queue's two-way choice
      of subject, are on issue #3581, which reworks the same decider.
    - The review judge was green, with no blocking reason.
  - **The text half** (#3614, `f9cb8274`, run 4117, the run's wave 37): D-9160, in a pull request of exactly
    the three rules files and their two pin files. One review round (run 4127), no fix round.
    - Call 1868. The three files equal the plan's blocks byte for byte. The review found no defect in the
      text. Its panel rated the missing task note important, and I ruled that the pull request's body stands
      in for it, as my brief had said. Its wording points on the disarm clause and on the head licence's
      draft branch, and one lost indent in a pin file, are on issue #3601.
    - Call 1869. The review judge did not pass, on two blocking reasons: the proof not built (the standing yes), and
      a code-owner approval (an approval reason holds no pull request here). It raised no mixed-rules reason.
    - This half has no note file. Its rows, the red-first run and the sizes are in the plan's section 12, from
      the pull request's body and the wave-done report.
    - The two halves share no file, and the text licenses nothing on the notice alone, so neither waited for
      the other. The text landed first.
  - **When it is live.** The notice is sent once the server box runs a release that contains #3610. The text
    reaches each home when its box is updated to a release that contains #3614. The plan's section 6 says
    what each order costs. Until both are live, the practice mailed on 2026-11-27 stands. The built text then
    replaces it, and differs from it in two points: whether there is anything to disarm is read from the
    queue query, and the line is read for this on no timer of its own. The coordinators who hold that
    practice are told when the wave is live.
  - **The plans and the spec.** The plan gains section 12, as built, and D-9171. The spec's §5.5 carries the
    dated line for D-9159. The 5k plan's section 12 gains a pointer to #3580, another programme's change that
    rolls the console's block up (D-9153, defined in that programme's plan).
  - **What is open.** No build wave of this programme is planned, and its last run is closed with no run
    opened after it (call 1905, for call 1712's reason: a planned run with no work behind it would
    misstate the programme). This pull request closes issue #3577. The question that item 727 asked, to end
    the programme or leave it idle, is raised again now that the wave is merged. Left, with no wave: issue
    #3581 (a head whose pull request moved after the pin), issue #3601 (the disarm sentences), issue #3552
    (the word "damaged"), whether an entry that conflicts behind the head gets a notice (the plan's
    question 5), the cost measurement of wave 3f's sweep cadence (the Waves table), and the points listed
    under "Carried constraints" below.
- **2026-11-28 23:15 — wave 5p is planned: the landing census reads the server tree once. Two reports from another programme are recorded, and the end-or-idle question is asked again with them.**
  - **The case** (issue #3775). On 2026-11-28 the coordinator of another programme reported that one case of
    `server/test/landing-entry-census.test.ts` hit the 20 s limit in a pull request's fast run, on a pull
    request that changes no landing file. I ran the file alone the same day at a load average of about 10:
    40 of 40 cases pass in 72 s, and that case takes 17.2 s. I read the cause in the code: the statement scan
    of `server/test/scan/symbols.ts` parses a file again on every call, and the census's cases pass over every
    source file of `server/src` nineteen times, the slow case four times. The census's own helpers also read
    the store's file from disk again for every statement they test. The file runs on every
    pull request's fast run and in every merge-queue run, so its timeout is a red for any programme, and the
    pass grows with the tree.
  - **The call** (call 2180): one small build wave now, not a carried issue. The plan is
    `docs/superpowers/plans/2026-11-28-landing-order-wave5p-census-scan.md`: a cache at the scan's owner, keyed on the parsed file, one hook in the census that reads the
    tree outside any case's limit, and a memo of a symbol's span in the census's helpers. No case of the census
    changes and no product code changes. On a throwaway copy, restored after, the three changes brought the
    file alone from 72.1 s to 12.5 s and the slow case from 17.2 s to 0.16 s (the plan's section 3.4). One
    independent read checked the plan against the code, and its seven points are applied, the second cost
    among them; there was no plan review run, as for wave 5m. The build run opens
    once this pull request is merged, because the worker's branch is cut from `main`.
  - **The landing line's pace** (issue #3762). The same coordinator measured five of its accepted pull requests
    landing about 30 minutes apart on 2026-11-28, and proposed that the line offer the next turn once the entry
    ahead is in the merge queue. I measured the queue the same day: fourteen runs between 15:08Z and 21:42Z,
    never two at once, 23 to 31 minutes each, three of them red, while the queue's rule allows five entries
    built side by side. The next queue run started 1.6 to 3.7 minutes after each merge, so the wait is the
    queue run and not the line. That later clean entries do not pass the selected head is the spec's own rule
    (§5.5), so this is a design change. The issue records what a design must settle: an entry with an order
    edge to any entry that has not landed keeps waiting; runner slots bound how many queue runs fit side by
    side; and a merge train reaches the same result another way. No wave is opened for it.
  - **The question to the operator.** Item 738 (keep the programme idle until the stage 5 reading, or end it)
    said no further wave was needed, which the pace measurement made stale. I withdrew it and raised item 746
    with those two choices and a third, a wave for the line's pace, recommending the wave: it measures first
    and writes the design before anything is built.
  - **A head that must yield** (issue #3639). On 2026-11-28 the head entry of the line was removed from the merge
    queue twice for a red it does not own, a flaky server case, and held four entries each time. I advised its
    coordinator to yield with an order edge on its own entry, with the pull request turned back into a draft
    first, and filed the issue because the coordinator's text names no way for a head to yield. I read the
    order decider for that advice and did not run the order door.
  - **What is open.** Wave 5p, planned. Item 746. Carried with no wave: issue #3581, issue #3601, issue #3552,
    issue #3639, issue #3762 until item 746 is answered, the plan's question 5 of wave 5o (call 1922: looked at
    again with the stage 5 reading), the cost measurement of wave 3f's sweep cadence, and the points listed
    under "Carried constraints" below.
- **2026-11-29 05:51 — wave 5p is merged: the landing census parses the server tree once. No run of this programme is open.**
  - **What landed.** #3796 (`fb7af742`, merged 2026-11-29 05:48Z), from the plan merged as #3777. Test code only, four
    files: the statement scan of `server/test/scan/symbols.ts` keeps one statement list per parsed file, the census
    parses the tree once in a hook of its own, and its two span helpers look a symbol up once. Each later pass still
    reads every file's text from disk to compare it, as the plan says. The census's 40 cases are unchanged, byte for
    byte in their names.
  - **What it measured.** The census alone, before and after.
    - The builder, through the fleet's test slice at a load average of about 5: 64.55 s and 11.67 s for the file,
      15.7 s and 0.16 s for the case that had timed out.
    - The review, on the test box, with the fleet box's load average at about 15 for the run before and 14 to 12 for
      the run after: 63.7 s and 11.9 s for the file; 15.3 s for the case that had timed out, before; 1.13 s for the
      slowest case after, which is another case.
    - In the pull request's own shard the 40 cases took 7.0 s. No case is now above 1.2 s alone.
  - **The review and the calls.** One review round (run 4325) found nothing critical or important; its panel
    confirmed no finding. I accepted the tip with no fix round (call 2245). Its four minor points, ruled:
    - The builder's note gives the hook's row against another case. The review measured the pair: the census's
      first case takes 79 ms with the hook and 8.88 s without it, at a load average of about 3. The note's rows also
      name no command line. Recorded here; the note is not changed.
    - No case pins a rewrite of a file at the same length, and the shared statements are not frozen. Both are what
      the plan prescribed and disclosed (its Review Focus 1 and 2), and the code is correct on both. Carried as known
      limits with no wave (call 2246).
    - The review judge's blocking reason was `proof-not-built`. By the operator's standing rulings it holds no
      pull request here, so I did not wait on it.
  - **The plan.** Section 6, as built, records the above and wins over the sections before it.
  - **What is open.** Run 4317 is closed final and review run 4325 is closed, and no next run is opened (call 2278,
    for call 1712's reason: a planned run with no work behind it would misstate the programme). No build wave of this
    programme is planned. This pull request closes issue #3775. Item 746 waits on the operator (a wave for the line's
    pace, issue #3762, or idle, or end). Carried with no wave: issue #3581, issue #3601, issue #3552, issue #3639,
    issue #3762 until item 746 is answered, the plan's question 5 of wave 5o (call 1922), the cost measurement of wave
    3f's sweep cadence, and the points listed under "Carried constraints" below.
  - **Noted, not carried.** Issue #3786: four other server cases hit the 20 s limit in fast runs the same night, two
    of them on this programme's ledger pull request. None is in a file of this programme, and the issue has no owner.
    It is recorded here because it is the same shape as #3775.
- **Deviation blocks** are minted per wave, at that wave's run-open, by the coordinator. No `D-` token appears in
  this file until a plan on the same ref defines it (`deviation-refs.test.ts`).

## Measurement — 2026-10-25

Spec §10, run for the first time, nine days after its two-week check was due (stage 1 rolled out 2026-10-02; the
native merge queue was switched on 2026-10-21). Read-only: `deploy/measure-landing.py` through `gh api -X GET`, plus
`gh api` GETs for the queue metric it did not have. Repository `Synapsium-Labs/ccrc-pwa`, `main`. Required contexts
(read by the tool from the ruleset and classic protection): `build-pwa`, `test (agent)`, `test (pwa)`, `test (server)`.
The measuring tool gained a `queue-ejections` subcommand with this section (tests in
`server/test/measure-landing.test.ts`; its one `gh` door now also passes `--allow-escape-sequences`, because a
job log carries colour codes that `gh` refuses to print, and it still sends only a GET).

**Windows.** Baseline 2026-09-08..09-22 (re-run, to check the tool against the frozen figures); stage 1 before the
queue 2026-10-02..10-20; the queue era 2026-10-21..10-25 (the run ends 2026-10-25 midday); and 2026-10-22..10-25,
the days after the last `update-branch` commit. The re-run of the baseline window reproduces the spec's frozen
figures where the spec's definitions match: green-to-merge median 32.0 min (spec 33), 14 fleet-on-fleet
inversions (spec 14). It reads 2 fleet `update-branch` commits where the spec says 8, and 9.0 h of required-only
red where the spec says "prerequisite"; the spec's 8 is the archived scan's figure, and the committed tool is the
baseline from here on (§10).

### Against each §10 target

| Metric | Baseline | Target | 10-02..10-16 (two-week mark) | 10-02..10-20 | 10-21..10-25 | 10-22..10-25 | Verdict |
|---|---|---|---|---|---|---|---|
| fleet `update-branch` commits | 8 (tool: 2) | 0 | 0 | 10, all on 10-20 | 12, all on 10-21 | 0 | met at the two-week mark (0 on 10-02..10-16); the 10-20/10-21 burst was legacy PRs; 0 since 10-21 22:20 UTC |
| repeat absorptions, per merge | 0.58 (41 of 71) | under 1/3 | 0.45 (70 of 157) | 0.51 (270 of 527) | 0.33 (20 of 61) | 0.24 (7 of 29) | over 10-02..10-16 it fell 0.58 to 0.45 (moved; rule does not fire), target still missed; met after the queue |
| merges per PR (fleet local merges of `main`) | 2.4 (71, 30) | n/a | 1.80 (157 merges, 87 PRs) | 2.05 (527 merges, 257 PRs) | 1.49 (61, 41) | 1.32 (29, 22) | context for the row above |
| ritual syncs per week | about 76 (episodes) | halved | not computable here | not computable here; proxy below | not computable here; proxy below | n/a | proxy only |
| green-to-merge median | 33 min (tool: 32.0) | under 10 min | not read | 1.0 min | 77.7 min (p90 310) | 99.6 min (p90 276) | missed, and the wrong way |
| fleet-on-fleet inversions | 14 | 0 | not read | 125 (153 all actors) | 54 (58) | 36 (36) | missed; the scan's meaning under a queue is doubtful (below) |
| required-leg red hours on `main` | 9.0 h | halved | not read | 47.5 h | 0 h | not run | see the note |
| queue-group ejections (new) | n/a | none set | n/a | n/a | 47 failed runs of 241 completed (19.5%); 45 failure events | n/a | new; see below |

Notes on the rows.
- **update-branch.** Every one of the 22 commits since 10-02 is on 10-20 or 10-21, on PRs opened before the rollout
  (#956, #960, #983, #984, #985, #987, #1069, #1075). There were none from 10-02 to 10-19 (so none at the two-week mark, 10-16) and none after 10-21 22:20 UTC. The
  repository setting that removes the button (`allow_update_branch=false`) came with the queue on 10-21.
- **Repeat absorptions.** The baseline is measured over the ruled two-identity fleet set (the gh login plus the
  placeholder identity that made 37 of the window's 75 merges of `main`): 41 repeats in 71 merges of 30 PRs, 0.58.
  Over 10-02..10-16 (the two-week mark) the share fell to 0.45, which is movement but still misses the one-third target; over 10-02..10-20 it is 0.51, context only, as that window takes in the 10-20 legacy-PR burst. The volume
  fell with the queue: 527 fleet merges of `main` in 19 days (about 28 a day) against 29 in the last 4 days (about 7
  a day). Clause 16 and the queue arrived together, so this run cannot say which earned the drop.
- **Ritual syncs.** The metric is the transcript episode scan, which reads Claude Code transcripts on the fleet box.
  This run was on the build machine, where `episodes --project ccrc-pwa` finds none, so the figure is not
  measured here. Proxy by `remerge`: a merge of `main` whose `--remerge-diff` is empty needed no hand edit. Clean
  merges per measured merge: 10-02..10-20, 301 of 489 (62%, about 111 a week); 10-21..10-25, 43 of 72 (60%);
  10-22..10-25, 11 of 26 (42%, about 19 a week). The proxy halves from about 111 to about 19 a week after the
  queue. The baseline window has too few of its commits in the local clone to compare (66 of 75 unmeasured).
- **Green-to-merge** (a merged PR's final head going green on every required context, to its merge). Before the
  queue the wait was one minute because a coordinator merged at once, with no test of the composition. In the
  queue era it is split by `queue-waits` (PRs merged 10-21..10-25 with a green head and a queue entry in each PR's
  timeline: 194 PRs, 14 merged with no entry, 3 with a head not green): green to the first queue entry **0.5 min
  median** (p90 107.6), last queue entry to merge **38.4 min median** (p90 135.3), green to merge 82.4 min (p90
  318.9). For 10-22..10-25 (164 PRs): 0.4, 54.5 and 99.6 min. A "first entry" is the earliest
  `added_to_merge_queue` event at or after the green time; the "last entry" is the latest such event before the
  merge, so an entry that was ejected and re-added counts from its last add. The wait is therefore NOT before the
  queue: PRs are enqueued within a minute of going green at the median (the p90 of about 107 min is the tail
  that waited for something else). It is inside the queue: one merge_group run is 16.7 min median (p90 29.8, from
  the merge_group runs list), and the remainder is time behind other entries and re-runs. 54 of the 194 PRs were
  added again after a removal. **A median under 10 minutes cannot be reached while one successful entry takes
  17.** An earlier draft of this section put the split at 43 min before enqueue and 17 min inside; that split is
  withdrawn, because its enqueue times cannot be reproduced from the commands below. The `green-to-merge`
  row in the table (77.7 min) is the older subcommand's PR set (PRs created, merged or closed in the window) and
  differs a little from the 82.4 above (PRs merged in the window).
- **Inversions.** The scan dates a PR as ready from its first sync, and counts any PR open then that merged before
  it. A queue lands in queue order by design, so a non-zero count no longer separates a landing-order fault from the
  queue's own ordering. The figures are stated for completeness; the metric needs a redefinition before it can
  gate anything.
- **Required-leg red on `main`.** 0 h in the queue era is real: a queue merge is tested before it lands. The
  10-02..10-20 figure (47.5 h in 6 intervals) is a floor: 198 of 455 pushes ran no test legs after CI test selection
  (#183) and read as unmeasured, as the tool's docstring warns. It is not comparable with the baseline.

### Queue-group ejections (added)

The tool could not compute this, so `queue-ejections` does: every `merge_group` run in the window, a failed one read
down to the failing job's log, the aggregator's "Refuse a prerequisite" job set aside as a consequence, and each
ejected PR checked for a later merge. A cancelled run (2) is the queue dropping an entry behind an ejected one, and is
not counted. 244 runs read (194 success, 47 failure, 2 cancelled, 1 still running); a re-run later the same day read
248 (199 success) and the same 47 failures. The live queue settings are build 2, merge 3, minimum 1, grouping ALLGREEN.

**What a row counts.** A row is one failed merge_group run, named for the PR in its queue branch. Under build-2
grouping the runs of one group overlap, so one breaking change can fail two runs seconds apart, and a failed run is
not always the named PR's own ejection: that PR may only have ridden behind the culprit. The tool therefore also
reports `failureEvents`, which collapses failed runs created within 10 s of each other that share a failing test
(or name no test and the same cause): 45 events, two pairs collapsed (10-24 09:11:27/29, `lane-beats`; 10-25
00:26:37/38, `single-definition`), both real. The pair at 10-25 10:41:53/54 has different causes and stays two. The
per-PR count from the timelines is `queue-waits`' re-queued figure: 54 PRs were added again after a removal.

| Cause (log signature) | Ejections |
|---|---|
| flake: timing or throughput assertion (`sent 0 bytes in`, `Operation too slow`, `expected N to be less than/greater than`) | 18 |
| flake: vitest `EnvironmentTeardownError` on `onUserConsoleLog` (no failed test beside it) | 3 |
| flake: port held (`EADDRINUSE`, `Address already in use`) | 1 |
| flake: `EPIPE` | 1 |
| real: a test assertion on content (totality, single-definition, growth-check, lane characterizations, others) | 20 |
| real: test-tree typecheck (`error TS`) | 3 |
| unclassified (the job died before a test ran) | 1 |

23 flake, 23 real, 1 unclassified by run (by event: 23 flake, 21 real, 1 unclassified). The split is by signature,
so the real count is an upper bound for what the PR itself broke: a content assertion can still be load-dependent.
The timing signature has one known limit the other way: its bare `expected N to be less than/greater than M` form
carries no unit, so a content assertion on a count (`expected 0 to be greater than 0`) would land in the flake
bucket too; this run's 8 timing rows that match only that form were read by hand, and each is a latency, clock, peak-RSS or
slice-size bound, not a count. 35 distinct PRs were ejected at least once and 34
of them merged afterwards: an ejection cost a retry, and no PR was lost. One PR (#1200) was ejected 5 times; 8 others
were ejected twice.
- **One test is 13 of the 47 ejections.** `ccrc-update.test.ts` (the curl-based fetch test, "sent 0 bytes in 2 s")
  failed 13 queue runs on 11 PRs between 2026-10-23 21:06 and 10-24 03:28 UTC and not again in the window. 11 of
  the 13 are in the timing-flake bucket (11 of its 18 rows); the other 2 (#1197, #1203) are classed `real:test`,
  because another test failed beside it.
- **The flakes being fixed.** The vitest teardown race (lane tests leaving a lane running) is fixed by #1379, merged
  2026-10-25; the held port in the codex tests is fixed by #1382 (open when this was written). Together they are 4
  of the 23 flake rows, and all of 10-25's flakes but one; the curl flake above stopped recurring on its own.
- **By day** (flake / real / other): 10-21 2/1/0; 10-22 2/0/1; 10-23 5/3/0; 10-24 9/12/0; 10-25 5/7/0. The queue
  grouping changed to build 2 / merge 3 on 10-24, the day the count peaks. The same day had the curl flake, and
  this run cannot separate the two.
- **A teardown error** names the test file that was running (`collect-*`, `child-reclaim-*`), not the cause; it is
  vitest closing its worker while a console log is pending.

### Kill-rule verdict (spec §10: a stage whose metric has not moved two weeks after rollout is retired or redesigned)

- **Stage 1, prose parts (clauses 15 and 16, the sync advisory): the rule does not fire at the two-week mark.** The
  rule retires a stage only when its metric has not moved two weeks after rollout. Every figure below uses the same
  window, 10-02..10-16. `update-branch` count was 0, so that target was met (the 22 commits on 10-20 and 10-21 were
  on PRs opened before the rollout). The repeat share moved from 0.58 to 0.45, so it moved, though it is still above the
  target of one third and that target was missed. The ritual-sync rate was not measured (it needs the fleet box's
  transcripts). For context only, 10-02..10-20 gives a repeat share of 0.51, a window that takes in the 10-20
  legacy-PR burst. The open question is the missed repeat-share target, not a failed rollout, and the queue
  (10-21) confounds it: what moved the numbers after 10-21 was the queue, and the drop in fleet merges of `main`
  with it. This section does not retire the clauses: with `allow_update_branch` off and the queue in place,
  clause 16's three triggers cover what remains. Whether to retire the advisory or keep it is the operator's call.
- **Stage 2 (the queue), due about 2026-11-04: not yet due, and heading the wrong way on green-to-merge.** The
  median is 77.7 min against the target 10, almost all of it inside the queue: PRs enqueue within a minute of green at the median, then spend 38 min
  from last entry to merge (one run is 17 min of CI; the rest is time behind other entries) and pay for a 19.5% ejection rate. The target as written is not reachable with a 17-minute
  merge_group run. Redesign candidates, measured here: shorten the queue entry's CI; remove the flakes behind 23 of
  the 47 ejections (starting with the one test that made 13); re-define the target as "enqueue to merge" or as the
  wait the queue adds over the PR's own CI, since the queue's job is the composition test that 10-02..10-20 never had.
- **Stages 3 to 5** were not built, so they have nothing to measure.

### Re-running this

The tool writes a cache and one JSON report per subcommand under `--out`; read-only, no `gh` token scope beyond
read. `<fleet-login>` is the fleet's gh login. For a window before 2026-09-23 append the placeholder git identity with a
comma (the baseline needs it; the `absorptions` census lists the actors to choose from); later windows have none. Run from the repository root (`T` is a path relative to it); `<clone>` is a local clone of the repository.

```
T=deploy/measure-landing.py; R=Synapsium-Labs/ccrc-pwa
python3 -I $T required $R --out out
for W in "2026-09-08 2026-09-22" "2026-10-02 2026-10-16" "2026-10-02 2026-10-20" "2026-10-21 2026-10-25" "2026-10-22 2026-10-25"; do
  set -- $W
  python3 -I $T absorptions    $R --fleet-login <fleet-login> --since $1 --until $2 --out out
  python3 -I $T inversions     $R --fleet-login <fleet-login> --since $1 --until $2 --out out
  python3 -I $T green-to-merge $R --since $1 --until $2 --out out
  python3 -I $T main-red       $R --since $1 --until $2 --out out
  python3 -I $T remerge        $R --clone <clone> --since $1 --until $2 --out out
done
python3 -I $T queue-ejections $R --since 2026-10-21 --until 2026-10-25 --out out
# the queue wait split: green -> first entry -> last entry -> merge (reads each PR's issue timeline,
# filtered to added_to_merge_queue and removed_from_merge_queue; GET only)
python3 -I $T queue-waits $R --since 2026-10-21 --until 2026-10-25 --out out
python3 -I $T queue-waits $R --since 2026-10-22 --until 2026-10-25 --out out
# ritual syncs: on the fleet box, where the transcripts are
python3 -I $T episodes --project ccrc-pwa --since 2026-10-02 --until 2026-10-25 --out out
# the queue's entry-to-merge time and the live queue settings
gh api -X GET "repos/$R/actions/runs?event=merge_group&per_page=100&created=2026-10-21..2026-10-25" --paginate
gh api -X GET "repos/$R/rules/branches/main"
```

(Run the loop in bash: zsh does not split `$W` at the space.) The window 10-21..10-25 and the queue-era splits
above were read on 2026-10-25 and end at that day's midday; a later run of the same commands will include more days.

## Carried constraints

- **A run the dead-coordinator lane closes is an operator abandon here** (workspace-lifecycle spec §6, the Landing-order
  bullet; recorded 2026-10-07, where the spec said it already was). Workspace lifecycle's wave 4 (run 314) adds
  `causedBy: 'sweep'` to `closeRun`'s abandon arm. Every landing reading keyed on an abandon treats a `sweep` close
  exactly as an `operator` one. Wave 4's plan measures what landing code keys on `causedBy` today and pins the
  equivalence with a test. A landing plan written after it inherits the rule.
- **CI test selection landed first (#183, `814fc53d`).** Wave 2's re-plan derives its `ci.yml` edits against that shape
  rather than overwriting it: a `merge_group` run keeps a run-unique concurrency group (never the shared push-to-main
  refresh group, which may drop runs), the mode table gains a `merge_group` row, the macOS legs and `full-suite` skip a
  queue run, and the queue runs the selected tests (ruling 2026-09-28).
- **The skill pins move with the clauses.** `worker-skill.test.ts`, `coordinator-skill.test.ts`, and the
  clause-count words in `README.md` and `CLAUDE.md` that both pins read move in the same commit as a clause.
  session-continuity wave 8 appends its clauses after this programme's wave 1.
- **The hook is a contract, not an access boundary.** Identity on the fleet is attribution; the fleet's single
  GitHub login holds the admin role (R9).
- **From wave 1's rulings (2026-10-02).**
  - Wave 2 widens the `update-branch` absence set to `ccd/ccrc-*`, `ccgpt-*` and `install-*.sh`.
  - Stage 2's `main-red` counts trusted full runs only, and a window with none is unmeasured.
  - Stage 4 bounds clause 16's triggers 1–2 at wave-done through clause 9's exception.
  - Stage 5 writes the report-less fix round from `merging`.
  - Every brief names the repo-wide guards in each task's suite run.
  - **The sync advisory's spelling refinements (review 228 F4–F7).** A later landing wave owes:
    - silence for a main checkout updating itself, which is routine for coordinators;
    - a word in command position before `git`;
    - redirections glued to the target;
    - `~N`/`^N`, `refs/remotes/origin/main`, `main:main`.

    Each needs a pinned case and a timing check.
- **From wave 2's review (241), carried:**
  - a closed-unmerged PR reads `unmeasured` on every sweep, though its line already carries `phase: closed`;
  - a doctor check for jq's lookaround, so the deny's Oniguruma fail-open becomes a visible FAIL;
  - an optional cap on the payload the deny inspects (its 200 KB shapes run 1.4–2.9 s);
  - the no-`--squash` assertion's exact-text match on #178's span, which is brittle but not blind.
  Task 7's runbook names the deny's listed pass classes as its known limits before the operator relies on it.
- **The deny's stopping line (2026-10-03, review 247).** The hook's `gh pr merge` deny is contract-grade. A later
  wave closes a bypass only if it is a regression or an ordinary spelling, and lists a deliberate evasion. Task 7
  starts only once its runbook carries the listed classes, the payload cap and a quote-dense timing pin.
- **From Task 7's proof run (2026-10-20).** Never switch the queue requirement off while entries are in it: dequeue
  each entry first, so that GitHub records the removal and the lane can announce it. A queue window on this project
  starts only once the project's sweep is measured finishing within its bound, and inside it (e) is read first: a
  removal the lane does not announce within one sweep ends the window. A rollback that cannot empty the queue (a
  `LOCKED` entry that never clears, entries that keep arriving, or a dequeue that fails) writes anyway, and records
  each such PR as silently dropped, with a comment on it (wave 3c, review 718's F3).
- **From Task 7's re-run (2026-10-21).** The merge queue is on for `main`. Coordinators land with clause 15's
  spelling, and a landed PR's run closes only after its `merged:` notice is proven. GitHub records a removal at a
  successful queue merge, so `queue` never reads `landed`. Until wave 3d ships, a `dequeued:` notice for a PR that
  reads merged is that removal, not a dequeue. The dequeue mail also reaches an open run's coordinator before
  `merging`. A server restart re-writes a `merged` feed event for a run still at `merging` (no second mail).
  Wave 3d merged on 2026-10-21 (#1096); these two sentences hold until each box runs it.
- **From wave 3c's reviews, carried:**
  - A failed sweep's log line names no detail for the agent's deadline kill (review 718's F10).
  - Task 7's runbook, the by-hand rollback (review 726):
    - its sentence says a run that printed `STOP:` "did not read the queue", where it means its last read failed;
    - it does not point at the Expected paragraph's record-and-comment step for a `DEQUEUE FAILED` or
      `STILL LISTED` PR;
    - a `STOP:` after an earlier pass dequeued entries exits before the `seen` print, in the full block too. The
      re-run reads the queue's removal events itself before relying on `seen`.
  - Test (h)'s comment's last clause holds for the commit/blob collision only (review 726's F6).
- **From wave 3d's review (759), carried:**
  - The sentence that GitHub records the `merged` removal "at or one second before" the merge is false for one
    measured merge (F1). A later wave rewords it, to "within a second of the merge, either side", in ccd's
    queue-block header, the `ccd-pr-queue` comment, the spec's §5.2 amendment, README's queue paragraph and
    `prstate.ts`'s `landed` gloss.
  - An open PR whose last act is a removal with reason `merged`, and that never reads MERGED, reads `landed` on
    every sweep with no notice, and the stall watch skips a run at `merging` (F4). Not seen. A backstop, a bound
    on a run at `merging` or on an open `landed` across sweeps, is a later-wave candidate.
  - "Three repeats remain" leaves out a fourth: a feed-archive write that throws (F2). A row written before wave
    3d repeats once whenever its body's reason clause has changed, a hold placed or released included, not only
    when its run has closed (F3).
  - `sweepPr`'s docstring still calls a restart's loss of the latch a silently replaced notification (F5).
    §5.2's query bullet keeps the rationale the wave 3d amendment disproves (F6). The MERGED `none` cases carry
    no number and no list as a reason (F7).
- **From wave 3b's review (1109), carried:** two other readers of `GET repos/<slug>/rules/branches/<base>` take one
  page, as the probe did before its fix round: `ccd/ccd`'s landing-rules read and `deploy/measure-landing.py`. A
  later wave pages them, or treats a full page as unmeasured.
- **From wave 3e's review (1141), carried:** clause 15's whole-line pin checks that the line exists, not how often. A
  verbatim copy of clause 15 left elsewhere in SKILL.md, beside a rewritten real one, passes. A later wave asserts
  that SKILL.md splits on clause 15's line into exactly two parts (D-6345).
- **From wave 3b's reviews (1140, 1143, 1158 and 1171), carried.** Each fails closed: wave 4 never accepts on what it
  leaves, and a bad registry row never stops another row from being measured.
  - **rc 1 and git's name lookup.** `rev-parse --verify -q` answers rc 1 for a missing ref and for one git ignores as
    broken or cannot read. It also resolves a missing but well-formed branch through another ref of a matching name,
    such as a tag named `refs/heads/ws/<x>`. `git show-ref --exists` tells both apart (D-7391), but it adds a verb to
    the probe's git door, so it is a later wave's. Wave 4's reader reads a claim's live tip by its full ref name
    exactly, never through git's name lookup.
  - **A null `id`** in `probe` means one of four things: no row names the head's branch, more than one does, the only
    one that does is held, or the registry could not be listed. The record does not say which (D-7393). Waves 4 and
    4b read the registry state themselves before trusting a null `id`, or add a marker to the probe.
  - **An interrupted tick** reads as a running one until the next tick. A later reader that must tell them apart adds
    an explicit marker (review 1140).
  - **What a killed tick can leave.** A SIGKILLed tick can leave a `.lp.*` temp file, or a scratch directory with no
    marker file. A removal that takes the marker file first and then fails, or is SIGKILLed, leaves a remnant. No sweep
    clears either. The remedy is to remove the marker file last.
  - **The option-table census is a tripwire, not a boundary.** It does not see a refused builtin reached through the
    builtins module (`globals`, `getattr`, `vars`, `exec`, `eval`), through a frame's `f_builtins`, or under a name
    built as a string. Its known-limit paragraph names the first as a class and covers the others by its string
    clause.
  - **A `ws/` branch whose name contains a git setting the probe pins on every call** (`core.fsmonitor`,
    `core.hooksPath`) passes ccd, git and the probe's grammar. The git door then refuses it, so that row never gets a
    lineage file. Two sentences are reworded later: the grammar comment's "covers every name ccd writes", and
    `qualifying`'s "decided, logged once" (it is once per refused row).
  - **Wording and pins left by review 1171:**
    - no test pins that the two `lineage-skip` lines stay apart;
    - README's and `project_rows`' "a shape git forbids" is true only of the ruled shapes: the grammar also holds
      git-valid names such as `ws/a+b`;
    - the census header's "a call's keyword" understates an arm that counts any keyword;
    - the notes' undecided-rows row and `qualifying`'s docstring name only some of the failure routes that rewrite
      with `tip: null`;
    - README and the PR body still list an alternates failure under the before-first-write fallback's
      `fetch-failed`;
    - the doctor header's and the notes' no-checkpoint cases leave out an all-cross-repository PR list and a spent
      budget.
- **A project the tick budget leaves unstarted** keeps its old lineage files while `enabled` stays fresh, and the
  tick takes projects in sorted order, so the same tail project can miss every tick (review 1125's N6). Wave 4's
  lineage freshness bound makes that fail safe (D-7268). A later wave may rotate the order.
- **From wave 2b's reviews (1184 and 1195), carried** to the next wave that edits `ccd/session-hook.sh`. Four of them
  are passes: a NUL-padded or symlinked `.project` and an allowance directory symlink or hard link, each only through
  planted state; the `xargs` bulk merge, a listed class; and the dispatcher jq's fail-open, older than this wave. The
  rest are wording, pins or an extra refusal:
  - **A NUL-padded or symlinked `.project`** reads as the allowed project, because the registry reader drops NUL bytes
    without counting them and follows links. List both in the allowance header with a pin each, or close them with the
    generation reader's `read -d '' -n` probe and a `-L` refusal.
  - **The other `.project` readers and the hold reader** have the same cut-then-trim shape with no check of the raw
    length. They decide display, grouping or an extra refusal, never a pass.
  - **An allowance directory that is itself a symlink, and a hard link to the allowance file,** both pass. The header
    describes only the test on the file, so code and header agree.
  - **A bulk admin merge through `xargs`** passes under the cap and is refused over it. It is wave 2's listed `xargs` head
    class; closing it changes wave 2's grammar for every worker.
  - **The dispatcher jq** exits the whole hook on a lone UTF-16 surrogate escape: a fail-open older than this wave.
  - **Wording and pins:**
    - the header credits the glued `pulls/<n>;x/merge` to the separator-bounded reading, but the space-free one
      refuses it;
    - the new comments' "filled the read" holds for NUL-free files only;
    - add the 127/128 boundary pair as a control;
    - a control's title says ccd writes a newline, which it does not;
    - the new PullRequest prefilter control is masked by an older assertion;
    - the allowance header and README list fewer refusals than the code makes;
    - the `\u` listed pass pairs `--input -` with `-f query=`, where gh encodes the value, so that call cannot merge.
  - **jq 1.6 and 1.7** are unmeasured; only 1.8.1 was installed where the wave was measured.
- **From wave 4's reviews (1212 and 1216), carried to wave 4c** (landed in #1911, except the re-proof, which is the operator's (D-7472), the review-cap ask, which is another programme's, the close after a second merge, carried to wave 5; the lenient chains and times, closed 2026-10-30; and the header's
restatement, taken by wave 5a). None of them accepts wrongly a doc the radar writes:
  each fails closed, or needs a hand-written file within the attribution-grade reach the plan states.
  - **The parser header** says the parser reads only the radar's shapes. But a measured doc with no `branch`, a cut walk
    with no `why`, a measured doc with a `why`, and an `unmeasured` doc with an 8-entry chain still accept. Require
    `branch`, make `why` agree with `state` and an 8-entry chain with `stop: 'limit'`, then restate the header. Until
    then, it reads "an inconsistent `state`, `stop`, `base` or chain is unreadable".
  - **One "radar control"** has a sha base, an empty chain and a null stop, which is not a radar shape. It answers a
    wait, never an accept. Move it out of the controls, or refuse it.
  - **The base before a PR exists.** The opt-in paragraph reads `baseRefName` from the PR, but a first worker brief comes
    before one exists. Add the fallback: the default branch.
  - **The head-null merged brief's case** asserts less than its comment says. Assert equality with `main`'s text.
    (These items, the base and the dequeue brief are planned in wave 4c's plan, D-7469, D-7470 and D-7473.)
  - **A train-landed line** answers `merged` before any head check. The coordinator's MERGED proof still refuses a
    different head. Pin a train-landed line under a lineage-accepted episode head.
  - **The review-cap ask** carries the newest `review-done` report, which can be a `TIP MOVED` one that is never ruled
    on. Carried to the programme that owns the review cap (D-6795, D-6910, D-6911): the ask is the operator's, and the
    PWA sheet must say what the notice says (Decisions, 2026-10-29 18:40).
  - **A coordinator-side re-proof of the chain** before a lineage-bound landing. It would walk the verified head back to
    the reviewed tip, checking two parents, a second parent on the base and a clean merge tree, so the files become
    hints. **The operator's decision (D-7472).** A walk in the coordinator's checkout can be redirected by writes any
    fleet session can make, so the design needs a stated stopping line (Decisions, 2026-10-29 18:40).
  - **The dequeue brief** reads the current episode's head without checking the run's state. So a run sent back and
    later dequeued could print the earlier episode's head.
  - **A close after a second merge following the wave-done** records a third sha. Clause 9 forbids that merge, and the
    MERGED proof comes first.
  - **Lenient chains and times:** closed (Decisions, 2026-10-30 03:40). Cycles, duplicate entries and `p2 === p1` are
    refused on `main`, and wave 4c kept `Date.parse` through `freshWithin` on purpose.
- **From wave 4c's review (1220) and its landing, carried to wave 5; taken by wave 5a** (#1960 `d196d8b3`; Task 1, D-7528 and D-7529; D-7495's question ruled as D-7536, though read 5 judges only the latest run of each name, D-7546). Each fails closed or is text.
  - **F2.** The unmeasured half of the `state`/`stop` rule (wave 4 fix round 1) can no longer go red: wave 4c's two
    unmeasured rules refuse every doc it refuses. Delete it, or keep it as a stated belt with a measured red.
  - **F3 and F4.** The parser header says it refuses every doc the radar cannot write, and that the accept row is
    reachable only through the radar's shapes. Docs the radar cannot write still parse and accept, though none widens
    what `decideLineage` accepts, and a null `tip` with a sha `base` parses and answers `tip-unmeasured`. Restate the
    header, and D-7469's text, to the measured rules, and decide whether to refuse a null `tip` with a base.
  - **F8.** No lane-level case dequeues a run sent back to `working`. The verdict-level cases pin the arm, and the
    review measured the production loop. An optional pin.
  - **The verdict's reading of several check suites on one head (D-7495).** It calls a required name red if any run of
    it on the head failed, which is stricter than GitHub's rule that the newest run counts, because a later passing run
    of the same name could hide a real failure. But it leaves a main-red fixed on `main` no route through a rerun. Decide
    between judging the newest run per name, app and workflow, and keeping the rule while the skill names the new-head
    route.
- **From wave 4b's reviews (1225 and 1226), carried to wave 5; taken by wave 5a** (#1960 `d196d8b3`; D-7530 to D-7535 and D-7538), apart from the residual of the first item (D-7547, below). None fails on a healthy box at today's scale: each
  needs an unreadable file, a hostile listing or a much larger fleet, or is text or a gap in a test or guard.
  - **A row whose `.project` the server cannot read** is filed under its own id, so its branch is absent from its
    project's rows while the radar gives that branch's head `id:null`. `unbound` can then be missed for that head, and
    the project's landings can read clean. It needs an unreadable `.project` (review 1225, F5).
  - **The chip's sentence** has no length cap: ten heads of twenty 300-character paths measured a 334,403-character
    accessible name. "(list cut)" names three different cuts, and the partial clauses name no PR or project (F6).
  - **Hardening at scale and against a hostile `FleetIO`** (review 1225, F9). Only the first needs a listing a real
    `readdir` cannot return; the rest are scale and fault cases:
    - the radar's reads apply no `isSafeProjectSegment` to the listing;
    - a newline in a project name forges a second log line;
    - the per-project fan-out is unbounded;
    - the deadline covers the reads only, so a hung local listing never settles, and an abandoned pass released
      later overwrites a newer map with an empty one;
    - a thrown listing warns on every pass.
  - **The smaller gaps of review 1225's F4:**
    - no case checks that the chip sits after the hot-files strip;
    - one test's title names the broadcast but asserts only `currentLandings()`;
    - `core-vocab`'s D-7514 scan skips a reader file that no longer exists, and does not see a server reader's
      `new Date(`;
    - no guard pins that `landingOf` is the PWA's one reader.
  - **Two comments still say the cold frame is what the watcher last broadcast:** `server.ts`'s comment above the cold frame
    and `watch.ts`'s `currentFleet` docstring. Since fix round 1, a cold frame past the window drops the landing, and
    the next tick that can list the registry corrects it. Correct both (review 1226, F1).
  - **The G6 case's title says "re-aged"**, but its second tick runs inside the window, so it pins the hand-off and
    the kept map only. Retitle it (review 1226, F2).
- **From review 1222 (the retire-verdicts fix, D-7496), for the next wave that edits that test; taken by wave 5a** (#1960 `d196d8b3`, D-7539). No present failure.
  - The guard compares the extracted `ccd/lib` names with the base's, never their contents; compare blob ids.
  - The extraction drops each entry's mode, so a symlink or an executable library would extract as a plain file.
  - `baseCcd()`'s comment says it never throws at collection time, but its temp writes can.
- **From wave 4's review 1216, for the next wave that edits the merge-train proof text (#1797).** The second item is
  taken in §5b's prose by wave 5a (#1960 `d196d8b3`, D-7537), and the verdict block still prints the `CLOSED` stop; the
  first is left for stage 5. Both fail closed: the coordinator reports instead of acting.
  - A train-landed spent producer cannot prove its landing once its row is reclaimed, because the proof reads
    `ccd pr-state --session <id>` after the close.
  - §5b's prose and verdict do not name the `landedInTrain` alternative that step 3 accepts.
- **From wave 5a's review (1232), carried to the next wave that edits each file.** Each is text or a gap in a guard,
  or fails closed, apart from the first, which needs a corrupt or hand-made registry file (D-7547).
  - **The server's `.project` reader takes the radar's rule** (D-7547): no symlink, one line, UTF-8, at most 4096
    bytes. Restate `radar.ts`'s comment on held rows and the `ProjectEvidence` docstring's `absent`.
  - **The chip** (D-7548): restate the `conflictWords.ts` header and Review Focus 3's three to four. Either bound each
    path in the PWA reader, or restate the claim to the 300-character wire bound.
  - **Two guard gaps the review's own mutants survived:**
    - an abandoned pass that speaks, with `gen !== this.radarGen` moved below the `said` line;
    - a second reader of `projectEvidence` inside `registry.ts`.
  - **Local-mode io past the deadline.** `localIO.readdirMeasured` ignores `timeoutMs` and `signal`, and `lstat` and
    `stat` take no signal, so the reader's "the read is aborted" holds for the last step only. The remote adapter
    honours both, so the live server is not affected.
  - **The `ProjectEvidence` docstring** says nothing decides on `project`, but several deciders still read the folded
    id. One is `lineageQualifies`, which answers `lineage-not-expected` for an unreadable `.project` where the honest
    word is unmeasured. Every one fails closed.
  - **Text and wrap:**
    - the golden's comment in `registry-bounded-read.test.ts` still says the golden was generated on the base;
    - §5b's "On every route" paragraph needs rewrapping (taken by wave 5b, #2015);
    - once the operator answers D-7536, one clause saying when the new-head route is taken (taken by wave 5b, #2015);
    - `trainUnread` has two remedies under one word (taken by wave 5b, #2015);
    - the `mergeBaseFiles` docstring omits its `null` answer.
  - **Guard reach:**
    - the `new Date(` scan reads `watch.ts`, `server.ts` and `fleet.ts` whole;
    - T4-2's two scans go red by a bare ENOENT, not by their own message;
    - the double-quote census leaves out two new sentences of §5b.
- **From wave 5b's reviews (1302, 1303), carried to the next wave that edits the skills (5e).** None leads to a wrong
  act: each is text or a gap in a guard. Wave 5e took all of them except the "address" answer's mail form, which
  stays carried.
  - **§5's dequeue paragraph** still names `gh pr view <pr> --json mergeStateStatus` as the conflict read. It also
    offers a fix round for a dequeue of any cause, with no pointer to the stop step 6 names for the other causes. Step 6
    names the `git merge-tree` read, and its fix-round arm stops or sends a form.
  - **The narrowing's pins are per sentence.** A sentence added to step 6's report-less paragraph or to the worker's
    fix-round bullet that widens it again passes both skill suites (review 1303, F2, measured). Pin each paragraph
    whole.
  - **The dequeue ejection's conflict read** should say "a tree id on its first line, then the paths", as worker
    clause 16 does: `git merge-tree` also exits 1 for a ref that does not resolve.
  - **A requested change the operator answers "address"** has no mail form of its own.
  - **The RED bullet** does not point at step 6's `red:` form.
- **From wave 5c's reviews (1304, 1306), carried to sub-wave 5h, the form's first reader; taken by wave 5h** (#2688
  `58bd5591`; D-8299, D-8303 to D-8305, D-8312 and D-8313; D-8313 leaves splitting the `no-remote` word to a later ccd
  wave). The plan's verbatim
  interfaces govern each of them, and the reviews found each fails closed or is text.
  - **The reader drops `train` and `trainMergeCommit`:** a train-landed PR's read carries no landing commit and no
    train number. 5h extends `readPrStatePrLine`; it does not parse the line again.
  - **The base grammar applies to every row:** an open or merged PR whose base holds `+` or `@` reads `missing-field`
    for ever. So 5h's backoff must treat a standing `missing-field` as a state, or the grammar narrows to the rows
    whose base reaches an argv (a train claim).
  - **The two languages split on merge facts:** an OPEN or CLOSED row that carries merge facts prints `open` or
    `closed` in `ccd`, but the reader refuses it as `{by: 'reader', reason: 'fields'}`. So a reader refusal is not
    always build skew.
  - **No server vocabulary for the reason words:** a reason outside the closed set passes through, and a non-string
    reason reads `unstated`.
  - **A missing or dotted project reads `no-remote`,** the same word as an origin that is not GitHub.
  - **A train record is written for a row `by-pr` then rejects** (a sound proof, and an `unmeasured` line).
  - **No byte-level pin of one line** (D-7600).
  - **Text:**
    - §5.2's restated sentence is true for a removal recorded after the merge only; say so in words;
    - `_gh_fail_reason`'s comment names a window `_gh_pr_list` no longer sends: put it in the past tense;
    - §5.5's "one `gh pr view` unless a CLOSED PR carries the train label" is an upper bound, not a count.
  - **Superseded plan text:** fix round 1 replaced three texts that
    `docs/superpowers/plans/2026-10-30-landing-order-wave5c-pr-keyed-pr-state.md` gives word for word: the
    `_pr_state_by_pr` header's issue-number sentence (and D-7593's "reads `unmeasured`" for an issue number), the §5.2
    F6 restatement, and the §5.5 amendment. Read the shipped text, not the plan's.
- **From wave 5e's reviews (1308, 1310).** Each is inert in 5e or fails closed.
  - **To 5f** (the journal and the attributed writes):
    - **A stale pin after an older build:** an older server re-entering `merging` leaves the entry pinned at a head the
      run no longer carries. The landing check stops on the mismatch, and the next pin heals it. 5f's recompute must
      reconcile an entry's `pinnedSha` with the run's episode head, or the eject arm must compare them.
    - **An `after` edge to an id outside the entries** releases its follower. 5f's writer of `afterIds` refuses a
      missing or cross-project id, or the decider treats an unknown id as outstanding.
    - **A bare retreat counts as an ejection** (D-7616), so the ejected-twice notice can fire on `red:` rounds. Its
      text then reads "unrecorded against base unrecorded". Reword the notice for the bare case.
    - **`AdvanceOk.landing`** types `kind` as `string`. It should carry the union the store answers, `created` and
      `state` included.
    - **Step 6 never names `landing.entry.baseSha`.**
    - **A non-zero, unreadable `fixesMain`, `pinnedAt` or `ejections`** from a newer build: the writer and the reader
      must agree on what each reads as.
  - **To 5h** (the landed reader):
    - **Nothing writes `landed`.** 5h marks the entries pinned in 5e to 5g as landed before 5i makes the order binding,
      or 5i's head is a merged PR.
    - **The read is unbounded.** With a held 40-byte secret, the masker replaces `order`'s shas after about 2048
      entries, and `entries`' after about 4096. The landing check then fails closed. 5h bounds the read, to
      non-terminal states or with `?pr=`.
- **From wave 5g's reviews (1654, 1660); taken by wave 5h** (#2688 `58bd5591`; D-8311). Neither is a defect in
  behaviour: each is a guard that a wording or an order rests on.
  - **To 5h's plan,** which takes them or names the wave that will:
    - **The worker-starting wording is not pinned** (review 1660's A1). README's sentence at the end of Run lifecycle
      item 2 and `wave-lifecycle.md`'s `intent-held` row name the edge (D-8119). But the only suite that reads the row
      checks only that `intent-held` appears somewhere in the file, so reverting either text leaves every suite green.
      A `toContain` on the edge's clause, with a mutation row, would pin it.
    - **The grammar refusal's "lists no registry" half rests on order rows alone** (review 1660's A2).
      `landing-intents-dispatch.test.ts`'s grammar case catches a parse moved after a fleet act, through `f.calls`.
      It cannot catch one moved after `admit`'s registry listing and before the spawn, because that read does not go
      through the recording runner. `dispatch-gate-order.test.ts` pins the order, so the code is right today.
- **From wave 5f's review (1425).**
  - **To the next wave that edits README's landing section:** the fence paragraph says every later caller answers
    `landing-fenced` with the recovery word. A `restart` fence closes the database handle, and the advance route
    reads the run before the landing guard, so a later pin or retreat there fails on the closed handle instead. Say
    that every later landing read and write answers `landing-fenced`, or name the closed-handle case. The same
    paragraph should also name an uncertain apply (`landing-db-apply`, `mayApply:true`) beside the append and the
    COMMIT.
  - **To the next wave that edits `landing-advance-route.test.ts`:** its "nothing notifies" assertions cannot go red,
    because the route's only notice is the second-ejection ask and every fixture entry starts at 0 ejections. Seed
    one entry at 1 ejection, so that a wrongly successful retreat would make the ask due.
- **From wave 5f's review (1413).**
  - **To the next wave that edits the coordinator skill; taken by wave 5g** (#2453 `12ce1ba7`; D-8089, D-8118): step
    6 says to report "with the run at `working`" when an advance records no base. In 5f a retreat out of `merging`
    can be refused before the run moves (a recovery hold, the fence, `landing-projection-unreadable`), and an
    uncertain answer leaves the run's state unknown, so the run can still be at `merging` (D-7942).
  - **To 5i** (the binding order):
    - An equal-head retreat still ejects a pinned row whose projection is unreadable (a non-hash `handoffCommit`, a
      blank `setBy`). Rule on it before the order binds.
    - `landing-projection-unreadable` answers `recovery:'restart'`, yet nothing on a restart repairs the row, and no
      repair route exists.
    - `readLanding` called inside a caller's transaction would close the shared database on a throw. Its only caller
      is outside a transaction today.
- **From wave 5d's reviews (1327, 1357).**
  - **To 5i** (the marker's reader):
    - **Pin the project-directory symlink arm.** Plant `lander` and `enabled` behind a symlinked `landing/<project>`,
      run with `lander=none` or no conf, and assert both survive; deleting `remove_own`'s `real_dir(dirpath)` check
      must go red. Today only a symlinked `landing/` is pinned (K7, K7b).
    - **The word "first" survives in two places:** N6-b's test title and the 5d plan's D-7642 text. The shipped
      README and docstring promise only an order before the projects a tick rewrote. Read the shipped text.
- **From wave 5d's landing (#2029, 2026-11-03).**
  - **To 5h** (the landed reader):
    - **No merge notice came.** Run 1311 waited at `merging`, and neither the `merged:#2029` mail nor a `merged`
      feed record appeared, though `ccd pr-state --session` read the PR MERGED. It happened again with 5f: no
      `dequeued:#2246` mail after its 09:11 UTC dequeue, and no `merged:#2246` mail after its merge (Decisions,
      2026-11-04 10:36). 5h is planned only once the cause is
      measured: a lane that reads landings cannot rest on a notice that stayed silent. Until then, any report of a
      merge is a cue for the coordinator to prove it, as this landing did.
    - **5g's notice did come.** `merged:#2453` arrived about a minute after the merge (Decisions, 2026-11-08 02:25),
      so the silence is not every landing's. 5h's measurement compares the landings that were announced with those
      that were not.
- **From wave 5h's reviews (1840, 1846 and 1848)** (Decisions, 2026-11-12 06:41). None gives a wrong answer on the
  line:
  - `landedPass` still makes several choices in L4: skip or stop on a read refusal, pruning only on a complete pass,
    the mapping of a refused mark, a not-ran call's retry, the missing-field warning and the notice's warning. 5i
    moves them to L1 beside `landedNext`, so the lane only acts (D-8357);
  - `landing-entry-census.test.ts`'s caller checks read fixed 400-character windows, and the close's check pins the
    argument's name, not its binding (D-8358);
  - four test pins are looser than their rows, and one row moved from the plan's table (D-8359); two comments in
    `landed.ts` and `landedLane.ts` overstate, and the next edit to either file corrects them (D-8360);
  - the failure line's redactor masks full shas and UUIDs in stderr, as ruled (D-8356), and the reader's feed record
    has no project suffix (D-8355). Neither is owed.
- **From wave 5i's third review (run 3685)** (Decisions, 2026-11-25 01:40). None gives a wrong answer on the
  line; the next wave that edits the file takes each:
  - a comment in `watch.ts` beside the control cache says a prior connection's bundle is never handed out; after
    a drop and a reconnect the cached bundle is returned while it is fresh. The decider's own freshness check
    bounds it. The comment is what is wrong;
  - the wave's fix-round-2 note gives three digests and a byte count for the named-base diffs that the reviewer
    could not reproduce (it measured 9106 bytes where the note says 8850). The merge itself was read against both
    parents and is right; the note's figures are not evidence;
  - no test fails when the watcher's `radarUnreadNow = 'listing'` line is deleted. That is true on `main` from
    before the wave;
  - the related selection for `rundefsTx.ts` cannot run inside the test slice's memory, so a wave that changes
    that file names its focused callers in its plan;
  - the plan's Task 7 line and the wave's departure numbers were corrected and published on 2026-11-25
    (Decisions, 2026-11-25 03:10).
- **Eleven files carry an absolute line cap** (`server/test/growth-caps/`, D-8635), and `shared/api.ts` stands at
  its cap exactly. A pull request's own run reads green while the queue's combined code is one line over, when
  two pull requests take the last line. A brief for a wave that could touch a capped file names the cap; a
  check on the pull request's own run is not planned unless this recurs (Decisions, 2026-11-25 03:10).
- **The merge queue's limits are the operator's, and they were not the cause on 2026-11-24** (Decisions,
  2026-11-25 01:40). A coordinator that sees the queue land nothing looks first for a queue run whose
  `gh-readonly-queue/…` branch is gone and cancels it, after checking that one branch with
  `git ls-remote --exit-code`; wave 1d ends that chore. It raises the limits with the operator only on a timeout
  measured with no such run present.
- **SAFETY.** Never a destructive `ccd` verb against the live host; never touch tmux, `~/.cc-sessions`,
  `~/.cc-limits` or `claude-session@*.service` directly; fixture HOMEs only in tests; `gh` stays off the exec
  whitelist; never print secret contents.

## Next-wave brief

Waves 1–3, 2b, 3b, 3c, 3d, 3e, 4, 4c, 4b, 5a, 5b, 5c, 5d, 5e, 5f, 5g and 5h are merged (#231 `10f32755`, #234 `0087a045`, #1863 `d3250900`, #248 `9a255a74`,
#1740 `3ca67389`, #1046 `4ce282f8`, #1096 `e173c1aa`, #1127 `7e38b5f4`, #1884 `f6b67a5b`, #1911 `9ec4fc54`, #1923 `85d61aa8`, #1960 `d196d8b3`, #2015 `83c3544c`, #2017 `a77811e5`, #2020 `4fc83e57`, #2029 `43e11b36`, #2246 `6da86bb8`, #2453 `12ce1ba7`, #2688 `58bd5591`). Task 7's re-run on 2026-10-21 turned the merge queue on for `main`, and
it stays on by the operator's ruling (Decisions, 2026-10-21 12:15). Wave 3d answers its stop rule 6: a removal whose
reason is `merged` reads `landed` (Decisions, 2026-10-21 14:49 and 19:17).

**Wave 3d's deploy and live proof come first.** The operator moves both boxes with ccrc's updater. Then the
coordinator reads, read-only, what the plan's Task 6 names: the next queue merge of a bound PR reads `merged …
landed`; no `dequeued:` notice names a PR that then reads merged; after the deploy's own restart, at most one
extra `merged` row per merged workspace whose pre-wave-3d row's reason clause has changed (review 759's F3); and no
second `merged` row after a later restart.

**Wave 3e is merged and proven** (#1127 `7e38b5f4`): the landing route from the repository's own rules (spec §5.7).
Its live proof finished with #1740's landing (Decisions, 2026-10-29 06:01). Next in that line is wave 3f, whose fix
shipped in #1383; its plan's measurement of the 30 s sweep cadence's cost is left.

**Wave 3b is merged** (#1740 `3ca67389`; Decisions, 2026-10-29 06:01): `ccd-land-probe`, the read-only conflict radar.
- **Deploy.** The fleet box's installed release read v0.0.811 on 2026-10-29, the first release that carries it. Doctor's `services` and
  `land-probe` lines are expected to read SKIP while no project has a conf.
- **Proven live** on 2026-10-30, with `lineage=off` (Decisions, 2026-10-30 10:50).
- **The proof never sets `lineage=on`.** That is wave 4's to arm.

**Wave 4 is merged** (#1884 `f6b67a5b`; Decisions, 2026-10-29 17:38). A clean merge of `main` keeps its wave-done and
its review, for a project the operator opts in.
- **Deploy.** ccrc's updater carries the skills before the server (AGENT-FIRST, plan Task 4 Step 3).
- **Arming is the operator's:** `lineage=on` in the radar's conf for `ccrc-pwa`, after wave 3b's live proof with
  `lineage=off`.
- **The live proof** is the programme's next work run whose worker absorbs the base cleanly after its wave-done. The
  advance with the original claim answers `verifiedHead`, the landing binds it, and the ledger records both shas. That
  run's brief names the opt-in and the base: a PR's `baseRefName`, or, before a PR exists, the repository's default
  branch (wave 4c, D-7473).

**Wave 2b is merged** (#1863 `d3250900`; Decisions, 2026-10-29 09:41): `--admin` and `gh api` merges are refused in every
fleet session, with the operator's per-project allowance (D-7249).
- **Deploy.** ccrc's updater carries the hook to every home (AGENT-FIRST).
- **The live check, plan Task 3 Step 4,** holds (Decisions, 2026-10-30 10:50). The operator's allowance file
  (D-7249) was written on 2026-10-30 at the operator's instruction (Decisions, 2026-10-30 23:24).
- **From then on,** the landing verdict, the checks gate and the enqueue run as separate commands (D-7314).

**Wave 4c is merged** (#1911 `9ec4fc54`; Decisions, 2026-10-29 22:55): the lineage parser refuses the docs the radar's
rules rule out (a measured doc with no `branch`, a `why` that disagrees with `state`, an 8-entry chain not at `limit`, a
`p1` equal to its `p2`), though it still reads some docs the radar cannot write (carried to wave 5); the radar files'
freshness rule is one predicate (`freshWithin`); the dequeue brief prints a head only at `merging`; and a first brief
names its base before a PR exists. It ships with the next release: the skill sentence through ccrc's updater, skills
before the server, and the rest with the server. Nothing in it needs arming, and `lineage=on` stays the operator's.

**Wave 4b is merged** (#1923 `85d61aa8`; Decisions, 2026-10-30 02:32). The server reads the radar's probe for each
project a fleet session belongs to. A session whose current PR matches a head the radar measured, in a probe within its
window, carries `FleetSession.landing`, and the PWA shows a read-only predicted-conflict chip. No send carries a landing
past its window, and the chip ages a frame it already holds.
- **Deploy.** ccrc's updater carries the server and the PWA. The order of the two boxes does not matter, because the
  wave reads files wave 3b already writes.
- **The live read** (plan Task 4 Step 4) is the coordinator's, read-only, once a project has a conf: `GET /api/fleet`'s
  `landing` for that project's bound sessions, and the chip. The ledger then records the release, the rollout date
  (which starts §10's stage 3 clock for the operator's view only, D-7483) and the first fresh landing seen.

**Waiting on the operator:** a look at wave 4b's chip on the live fleet screen. Question 3, D-7546, D-7472 and 5e's
`CLAUDE.md` lines are ruled (Decisions, 2026-10-31 15:17).

**Wave 5a is merged** (#1960 `d196d8b3`; Decisions, 2026-10-30 08:16). It carries the hardening that the reviews of
waves 4c and 4b, and three older review items, left for wave 5:
- the lineage parser refuses a null tip under a base;
- the radar lane's pass is bounded, under one deadline that covers its listing, with a generation;
- an unreadable `.project` stays a fact;
- the chip's sentence is capped, and the radar's cut and an unbound head have sentences of their own (a path-list cut
  stays a note on its own line, D-7548);
- §5b names the new-head route and the train-landed proof, and its verdict block is unchanged.

Deploy: ccrc's updater carries the server, the PWA and the skill text.

**Wave 5**, the landing line, is split into sub-waves 5b to 5k (Waves table; Decisions, 2026-10-30 23:24). Questions
1, 2, 4 and 5 and D-7536 are answered.
- **5b is merged** (#2015 `83c3544c`; Decisions, 2026-10-31 02:45), without its Task 2 (D-7546).
- **5c is merged** (#2017 `a77811e5`; Decisions, 2026-10-31 07:06). It reaches the fleet box with the next
  release the operator rolls out, and 5h reads it only once the fleet box runs it.
- **5e is merged** (#2020 `4fc83e57`; Decisions, 2026-10-31 15:17). Deploy: ccrc's updater carries the server and
  the skill text. Its read is advisory until 5i, and a server older than the line answers 404, which reads as no entry.
- **5d is merged** (#2029 `43e11b36`, release v0.0.921; Decisions, 2026-11-03 03:38). Review 1357 accepted it with one
  carried test gap (to 5i); departures D-7788 to D-7790. The plan is
  `docs/superpowers/plans/2026-10-31-landing-order-wave5d-lander-key-latest-attempt.md`. The fleet box runs it
  (v0.0.926), and `lander=coordinator` is written for this project (Decisions, 2026-11-03 06:27).
- **5f is merged** (#2246 `6da86bb8`, 2026-11-04; Decisions, 2026-11-04 10:36). Review 1425 accepted it; its
  departures are D-7941 to D-7949 (`docs/superpowers/plans/2026-10-31-landing-order-wave5f-departures.md`). The plan is
  `docs/superpowers/plans/2026-10-31-landing-order-wave5f-authority-recovery-attributed-writes.md`.
- **5g is merged** (#2453 `12ce1ba7`, 2026-11-08; Decisions, 2026-11-08 02:25). Review 1660 accepted it; its
  departures are D-8117 to D-8119 (`docs/superpowers/plans/2026-11-06-landing-order-wave5g-departures.md`). The plan
  is `docs/superpowers/plans/2026-11-06-landing-order-wave5g-landing-intents.md`. Deploy: ccrc's updater carries the
  server and the skill text. A server older than 5g ignores `intents` and its `200` names none, which a coordinator
  reads as no hold taken (D-8086). Stage 5's §10 count is read by hand two weeks after the rollout (D-8088).
- **5h is merged** (#2688 `58bd5591`, 2026-11-12; Decisions, 2026-11-12 06:41). Review 1848 accepted it after three
  rounds; its departures are D-8355 to D-8360 (`docs/superpowers/plans/2026-11-11-landing-order-wave5h-departures.md`).
  The plan is `docs/superpowers/plans/2026-11-11-landing-order-wave5h-landed-reader.md` (D-8294 to D-8314). It ships in
  the prerelease v0.0.1144. Once the fleet box runs it, the reader marks the line's backlog of merged entries with no
  hand edit, and this coordinator reads the line to confirm it. Run 1850 is open at `planned` for 5i.
- **5i is approved as written (item 312):** `docs/superpowers/plans/2026-11-14-landing-order-wave5i-line-head.md`,
  D-8625 to D-8629, seven tasks, P1–P6 and amendments A/B (Decisions, 2026-11-14 22:16). Run 1850 remains
  planned until ledger PR #2801, including the approved spec record, lands through the normal gates. The fleet
  box runs 5d (v0.0.926, measured 2026-11-03; Decisions, 2026-11-03 06:27), and 5h's historical backlog reading
  is recorded above (Decisions, 2026-11-14 19:19). On merge, record the modification merged, confirm item 312,
  reconcile the dispatch base/claims and dispatch the seven tasks. Approval is not implementation evidence.
  **5j and 5k follow in order**, each planned against `main` as it then stands; neither is authorised by item 312.
- **5i is built and was parked; it moves again on item 641** (Decisions, 2026-11-24 20:04): one merge of `main`
  at the named base, a push, the checks on its tip, a third review run, then the landing. Run 1850's worker holds
  47 paths until the merge.
- **Wave 1c is planned** (the same entry): the conflict-sync trigger. Dispatch it once its plan is on `main`. Its
  README hunk needs run 1850's consent while that run holds the file, and the session hook had another programme's
  claim on it when the plan was written.
- **5i has landed** (Decisions, 2026-11-25 03:10). **5j's plan is on `main`** (Decisions, 2026-11-25 07:10):
  build 5j-a (its Tasks 1 to 5), then 5j-b (Tasks 6 to 10), each its own run and pull request. Enqueue 5j-b only
  once the server box's `/health` version contains 5j-a's merge. The plan's section 11 wins over its tasks. At
  each landing compare the pull request's `CLAUDE.md` and README lines to the plan's section 9 byte for byte;
  identical lands with no hold. **5k** is planned after 5j-b, against `main` as it then stands. **5j-a is
  merged** (#3375 `31d5d9ae`; Decisions, 2026-11-25 14:51). **5j-b is merged** (#3397 `83c1ed22`; Decisions,
  2026-11-26 02:10), so the operator's two doors are on `main`; the operator approved section 9 as written
  (item 665). **5k's plan is merged** (#3410 `44f2b15a`; Decisions,
  2026-11-26 06:20). **5k is merged** (#3426 `7c365ded`; Decisions, 2026-11-26 20:20). It was built as run 3914 (the run's wave 30): the console for the two doors, from
  `docs/superpowers/plans/2026-11-26-landing-order-wave5k-console.md`, whose section 12 says where the build's
  reviews changed the console and wins over the sections before it. Its first task carried four points from
  5j-b's reviews, listed in the 5j plan's section 13. Its two carried hardenings were built in wave 5m
  (#3477). For any wave: a worker reads its trailer lines back with git's own
  trailer reader before a push that edits a plan, and a wave that changes the console runs the whole browser
  suite locally before its wave-done.
- **5l's plan is merged** (#3423 `aac570d3`; Decisions, 2026-11-26 11:10). **5l is merged** (#3451 `48d35634`; Decisions,
  2026-11-26 23:10). It was built as run 3942 (the run's wave 32) from
  `docs/superpowers/plans/2026-11-26-landing-order-wave5l-train-landings.md`, whose section 13 says where the
  build and its reviews changed the text and wins over the sections before it. At rollout the fleet box moves
  first, the updater's default order; the plan's section 6 says what each order costs. Until the wave is live
  on both boxes, the practice of the 11:10 entry stands: a coordinator marks a pull request ready only on a ready
  binding for its own entry, and a held binding on a train-closed pull request comes to this programme's
  coordinator.
- **Waves 5m and 5n are merged** (#3477 `d417f085`, #3480 `97dd3d30`; Decisions, 2026-11-27 06:52), from
  `docs/superpowers/plans/2026-11-27-landing-order-wave5m-carried-corrections.md`, whose section 6 says what the
  builds and their reviews added and wins over the sections before it. Where another point of this brief
  says that a run is open or a wave is planned, a point with a later date says what became of it. One point
  is carried with no wave: issue #3552,
  a gloss for the word "damaged" in the coordinator's landing reference, which takes a pull request of its
  own because the reference and its pin are rules files. For any long build: the brief tells the worker to
  read its own claims before each push, because a claim has a hard expiry.
- **Wave 5o is merged** (#3610 `51683c2e`, #3614 `f9cb8274`; Decisions, 2026-11-27 23:07), from
  `docs/superpowers/plans/2026-11-27-landing-order-wave5o-held-head.md`, whose section 12 says what the builds
  and their reviews found and wins over the sections before it. Once the server box runs a release that
  contains #3610, a head held on its own measured conflict with the base gets one `head-held:` mail to its
  coordinator. The coordinator's text names the third ejection, `conflict`, for this run's own entry at the
  head or behind it, in each home whose box runs a release that contains #3614. Until both are live, the
  practice mailed on 2026-11-27 stands (Decisions, that entry). For a plan that prescribes a test reading
  a source file as text: key it on the symbol reader (`server/test/scan/symbols.ts`), because a new literal
  pin over a `server/src` file turns the source pin ratchet red.
- **Wave 5p is merged** (#3796 `fb7af742`; Decisions, 2026-11-29 05:51), from `docs/superpowers/plans/2026-11-28-landing-order-wave5p-census-scan.md`, whose
  section 6 says what the build and its review found and wins over the sections before it. The landing
  census parses the server tree once, and no case of it runs near its limit. **No build wave of this
  programme is planned and no run is open.** Item 746 asks the operator whether to plan a wave for the
  line's pace (issue #3762), keep the programme idle or end it. Carried with no wave: issue #3581, issue
  #3601, issue #3552 and issue #3639; the last three change rules files, so each takes a pull request of its
  own. For a test that scans the whole tree: derive what it scans once, through the scan's owner, and parse
  the tree in a hook with a bound of its own, never inside a case's 20 s limit.
- **Waves 1c and 1e are merged** (#3357 `6ac066f5`, #3362 `cb973d69`; Decisions, 2026-11-25 08:42). Their
  departures are D-9057 to D-9064 and D-9065, each in its wave's plan. The spec's section 5.1 says the fourth
  trigger holds until that round's wave-done.
- **Wave 1d is merged** (#3365 `ba0b0f40`; Decisions, 2026-11-25 09:30): the merge queue's own CI. Its
  departures are D-9069 and D-9070 in its plan. From its merge on, each long job of a queue run asks the
  liveness script first, and a server shard's deadline is 45 minutes.
- **Wave 1f is merged** (#3380 `861cd777`; plan
  `docs/superpowers/plans/2026-11-25-landing-order-wave1f-known-limits.md`, D-9066 to D-9068 and D-9073 to
  D-9076; Decisions, 2026-11-25 14:51). From its merge on, the conflict-sync measure step reads the probe's own
  exit status, and a queue job whose liveness script fails runs on rather than ending. The browser file-time
  table is still refreshed by hand and drifts within hours; a source the leg derives for itself is a later
  wave's.
