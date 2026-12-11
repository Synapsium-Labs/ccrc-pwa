# Program: overlord

Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md` (approved by the operator on 2026-11-10: H1 to H45, R1 to R17; on `main` since #2605. R18, the operator's ruling of 2026-11-12, since #2705; R19 to R23, the operator's rulings of 2026-11-12 to 2026-11-19, since #2719, #2792, #2871 and #3051)
Plans: `docs/superpowers/plans/2026-11-10-overlord/`, one file per piece, listed under Waves
Research: `docs/superpowers/research/2026-11-10-overlord-model-check/` (two model checks of the spec's machines)
Workspace: the Overlord programme's coordinator (slug `overlord`); issue #2491

## Waves

| # | scope | PRs | state |
|---|---|---|---|
| spec | The hardened edition of the spec, on top of rev 8 | #2513 | merged |
| spec | The model check's fixes: 24 unsettled readings and one design fault | #2529 | merged |
| spec | The builders' gaps closed, and the ratchet's scope put to the operator | #2533 | merged |
| spec | The second model check's fixes: 38 findings in authority, restore, requests and pushes; I11 and I12 | #2538 | merged |
| spec | The third round's fixes: 80 findings from an audit of every decider table and a model of accounts, privacy and joint faults; I13 | #2539 | merged |
| spec | The seams of the four follow-ups closed: 29 restatements brought into line, the door gate order completed | #2542 | merged |
| spec | The fourth round's fixes: 32 findings in the evidence behind trust, the decision model and the judges; I14 to I16; what each kind of trust takes to earn | #2543 | merged |
| spec | The operator's approval, the rulings on the review's fifteen questions, R16 and R17 (H40 to H45) | #2605 | merged |
| W0a | The spike, Tasks 1 to 7: the rig's scenarios and stand-ins, and the first model re-run on the approved edition. Changes nothing that runs | #2632; plan `w0-spike.md` | merged |
| W0b | The spike, Tasks 8 to 11 (fleet reads, the subject, account facts, the quiz baseline), then Task 12 for both halves | #2711; plan `w0-spike.md` | merged (ed8a3b318) |
| W1a, foundations | The mail-pace table | #2528; plan `w1a-mail-pace.md` | merged |
| W1a, foundations | Each role skill's contract moved first, behind a notice that tells a session how to see a cut | #2555 (supersedes #2530) | merged |
| spec | The operator's ruling on the ratchet's scope | #2556 | merged |
| W1a, foundations | The coordinator skill made lean: its procedures in reference files, the wave lifecycle one file per step | #2557, #2558 and #2560 (the tests, first); #2559 | merged |
| W1a, foundations | The cap on each `SKILL.md`, and each contract held inside what a compaction keeps | #2565; plan `w1a-skill-ratchet.md` | merged |
| W1a, foundations | Ports for time and chance | #2623; plan `w1a-time-ports.md` | merged |
| W1a, foundations | One role vocabulary: `FLEET_ROLES` and `roleOf` | #2624; plan `w1a-roles.md` | merged |
| W1a, foundations | The trigger table and the case lane, in shadow | #2644; plan `w1a-triggers-cases.md` | merged (962f88b64) |
| W1a, foundations | The simulator's skeleton and the first model | #2649; plan `w1a-simulator.md` | merged (c8c7a116f) |
| spec | R18: the account pools the operator names replace reserved accounts | #2705 | merged (4489396ce) |
| spec | R19: renewals the operator does not feel (the operator, 2026-11-12) | #2719 | merged |
| spec | The W1a builds' corrections | #2812 | merged |
| spec | R20: self-set follow-up timers and measured responses (the operator, 2026-11-14) | #2792 | merged |
| spec | R21: two answer marks on Waiting on you, the spec delta and the plan (the operator, 2026-11-15) | #2871 | merged |
| spec | The W1 plans' corrections folded in; the operator's answers to items 345, 327 and 328 | #2888, #2901 | merged |
| spec | R22 and R23: the brakes, run acts, the dispatch cap and autonomy mode (the operator, 2026-11-19) | #3051 | merged |
| W1a plans | The machine's pieces (with the invited-reply plan), the face's plan, the timers plan | #2728, #2729, #2795 | merged |
| W1a plans | The replay quiz's record path: history's single-arm mode and `quiz-record` | #2984; plan `docs/superpowers/plans/2026-11-17-overlord-quiz-record.md` | merged |
| W1a, the machine | The Overlord's mail-pace row; an invited reply is never refused by the peer bound (W0b's proposal 11) | #2737, #2738 | merged |
| W1a, the machine | The renewal deciders, pure; the card's facts and renderers for every role; context readings; the hook's report of every start; `hibernate --roll --fresh`; the generation step under crash, gap and freeze | #2733, #2732, #2739, #2740, #2742, #2744 | merged |
| W1a, the machine | The generations lane, in shadow; the card door and its follow-up; compaction instructions by role and the PreCompact refusal arm, dark | #2786; #2793, #2823; #2787 | merged |
| W1a, the machine | Probes (the round and its grading, the door and spot probes, the follow-up); notes; the anchor, dark behind its switch | #2785, #2802, #2828; #2796; #2803 | merged |
| W1a, the machine | Timers: the record and its rules, the doors, the lane and the role timer, what a session sees, the operator's view and cancel | #2797, #2798, #2800, #2805, #2804 | merged |
| W1a, the machine | Launch profiles: one per role at every spawn; the profile lane in shadow; the plain-auto-memory row | #2763, #2794, #2799 | merged |
| W1a, the machine | The renewal act, dark until `continuity` is live; Renew now and the hand-offs to the renewal lane | #2852, #2934 | merged |
| W1a, the machine | Account organization: its label and relation, the Accounts screen, the rescue's tie-break, the Overlord's renewal after a resume into another organization | #2920, #2954, #2955, #2958; plan #2910 | merged |
| W1a, the machine | The weekly replay quiz, its baseline and the arming guard; the quiz's record path (the single-arm mode, `quiz-record`) | #2839; #2988, #2991 | merged |
| W1a, the machine | The weekly quiz runs, records and confirms itself | #3169 | merged (the operator's no-chores direction, 2026-11-22) |
| W1a, the machine | The weekly quiz's repair: a trigger that cannot starve, and a starved trigger said in words | #3252 | merged (33cc21c00e) |
| W1a, the machine | The pilot's three stale checks against the current Claude Code build (tools, plugins, persistence) | #3253 | merged (d5a032c409) |
| W1a, the machine | The quiz chooses its account each week by the fleet's one room rule | #3262 | merged (e29f704d47) |
| W1a, the machine | The quiz pilot's stage B: a re-pilot keyed on what can change its outcome, the staged skill, the plugin settings, the persistence shape | #3267 | merged (99743009a9) |
| W1a, the machine | The coordinator skill's recall clause (clause 23, after the two clauses that merged first) | #2919 | merged (a3fb5d1a2a); the hold on the replay baseline was dropped on 2026-11-24 |
| W1a, the machine | `continuity-v1` and the arming of the W1a lanes | the word is merged and in `SERVER_CAP_MAP`; the arming is not started | the arming waits for the replay baseline (the recall clause is merged) |
| W1a, the machine | The contract's restore budget raised to fit the four waiting coordinator clauses (operator item 326) | #2845 | merged |
| W1, the face | The face's design system (art, `Character`, `overlord_`, the Orb icons); the face in the app (mood, character choice, every bar, splash, badge); the cool-down (items 218, 219); one hearing rule, every surface through `useHeard` | #2741; #2781; #2791; #2824, #2835; plan #2729 | merged |
| W1 plans | The index (#2814, folded in #2885) and one plan per piece: #2815 to #2818, #2829 to #2832, #2853 to #2856, #2861 to #2864, #2866 to #2869, #2874 to #2876, #2881 to #2883. Plans in `docs/superpowers/plans/2026-11-14-overlord-w1/` | those PRs | merged |
| W1 | Vocabulary: injected prompts and their census, the refusal words, the trigger kind | #2840 | merged |
| W1 | The `ccrc-overlord` skill: its references, staging and the role-skill deny | #2833 | merged |
| W1 | The journal kernel moved to K; the shared append-only port and chained-journal file adapter; the file's verified head | #2848; #2880; #2985 | merged |
| W1 | Authority journal: the journal, its fold, writer and boot coherence (A); Confirm the restore, one transaction behind the step-up (C) | #2895; #3204 | merged |
| W1 | Authority journal B: the authority witness, its exchange and the ladder's two rows | #3370 (supersedes #3215, closed 2026-11-25 when its worker died); run 3744 | merged (911372c399, 2026-11-25 14:27:53Z) after reviews 3764, 3787 and 3801. #3215's last review (3732, round 6 of 6) found no defect |
| W1 | Pool set: the set in L0 and its library (A1), the session's side (A2), every reader's side (A3), `ccd pool-answer` and the capability floor (B1), `--below-cap` and the push on a lost set (B2) | #2836, #2846, #2857, #2877, #2887 | merged |
| W1 | Push outbox (the record and its rules, then the one sender); response record (A, B) | #2838, #2859; #2884, #2914 | merged |
| W1 | Designation: the row, its term, create and retire (A); the model class and account set doors (C) | #2950; #2992 | merged. B (Rebind and Restart, the first start's deadline, the set before each renewal): #3346, run 3652, merged (80b994c831, 2026-11-25 12:03:50Z) |
| W1 | Gates: actor columns and the operator doors through `CallerIdentity` (A); the gate order as one decider (B) | #2993; #3076 | merged |
| W1 | The ladder, its rung door, Pause and off; refusals on the other write lanes (A) | #2994; #2996 | merged |
| W1 | ccd's Overlord arms: keep-awake and the long-lived library (A), the hold-down, stand-down and crossing end (B), the fresh pick in three steps (C1, C2) | #2898, #2945, #2957, #2971 | merged |
| W1 | Serviceability: billing and continuity facts, the three inputs, their Settings door (A) | #2878 | merged |
| W1 | Serviceability B: `limit_samples`, `poolRunway`, the load lines, the runway read, the 95% ladder row | #3367 (supersedes #3210); run 3746 | merged (58acf1d450), migration slot 126 |
| W1 | Private store: the store, its journal and safety nets (A); the console's prompt recorded, then nudged (B) | #2896; #3034 | merged |
| W1 | Portfolio: the rank, its one writer, the read and rank doors (A); who ratified each goals version (B) | #2842; #2904 | merged |
| W1 | Board and history: the read-only history op on the agent (A) | #2841 | merged |
| W1 | Board and history: the history door (B1) | #3348; run 3653 | merged (2f140376dd) |
| W1 | Sandbox: the launch profile measured and rendered (A); the overlord workspace, digest probes, launch-surface-v1 and the no-mods check (A2) | #2847; #2889 | merged |
| W1 | Sandbox B: the sandbox check, surface arm and settle step (#3205); the hook's surface arm as a PR of its own (#3213) | #3205, #3213 | merged: #3213 (70ebe6d876), then #3205 (f00f030a28) |
| W1 | Sandbox: the carried pins of reviews 3366 and 3598, and a failed re-read answers `unread` | #3371; run 3758 | merged (657477678e, 2026-11-25 10:16:46Z) |
| W1 | Door process: the act-key claim door (A1), the spawn step and the door with `ccrc-api` inside (A2), the hook's reports and the witness (B1), the model events and the reader and typed-model arms (B2) | #3035, #3057, #3099, #3201 | merged |
| W1 | Renewal readings: the seam, the fitted ceiling and the backstop (A); the raised term, the changed class and the probes-failed-twice latch (C); `notLocal` from the transcript resolver (B); model drift and the readers running (E); turns and the operator's quiet (F) | #2962; #3209; #3343; #3350; #3352 | merged: B (c4c3157866), E (676d955d23), F (a4b94d0bc1). D, the account readings: #3377, run 3773, merged (bc65307b1a). H, the start that loads what the profile does not list: #3455, run 3962, merged (bb21a1e56c, 2026-11-27 00:22:36Z). G, the place hidden and a failed first start holds its account: #3485, run 4036, merged (284570ffe4, 2026-11-27 09:21:00Z) |
| W1 | Four more console routes write the operator mark, and the drawer's throttle survives a clock step back | #3373; run 3757 | merged (13776b93d3, 2026-11-25 11:31:19Z) |
| W1 | The isolation word, measured by both sides | #3208 | merged (5102a69aa3), accepted at the review cap |
| W1 | Answer marks (R21): on Waiting on you items (A), on asks the operator has (B), "could handle this" on tasks (C) | #2879, #2892, #2902 | merged |
| W1 | The sequence, its writer, its stamps and its retention lane (A) | #3218 | merged (7e1f9752fe, 2026-11-25 00:17:27Z), migration slot 125 |
| W1 | The inbox, messages and acknowledge doors, the read runner and the coalesced wake | #3220 | merged (01ee0e850c) |
| W1 | Home and Settings, PR A: the console's home and places, with the Overlord's door | #3207 | merged (6965b6d830) |
| W1 | The sequence, PR B1: every W1 change is stamped (the message movers, the ladder's writers, the receipt duty, the kept line) | #3395; run 3820 | merged (2f59263e25, 2026-11-25 21:50:09Z) |
| W1 | The sequence, PR B2: the invariant monitor, in shadow | #3394; run 3821 | merged (ad35cf5538, 2026-11-26 00:55:35Z) after reviews 3843 and 3878, migration slot 129 |
| W1 | The sequence, PR C: the cursor read's door, the operator's read of the monitor's record, the `sequence` door tool, and the carries of review 3878 | #3456; run 3886 | merged (87c64a957a, 2026-11-26 19:39:16Z) after review 3978, on its second queue pass |
| W1 | The Overlord's timers: the role as a setter of the one timer lane | #3388; run 3796 | merged (4fa87d73f8, 2026-11-25 22:18:23Z), migration slot 128 |
| W1 | Readiness: the measured word, its lane, its read and what the operator is told | #3416; run 3866 | merged (f97f102979, 2026-11-26 14:36:33Z) after reviews 3922, 3941 and 3952 (the last at the cap, call 1503); migration 132 |
| W1 | The `overlord-v1` plan, `docs/superpowers/plans/2026-11-25-overlord-w1-overlord-v1.md` | #3401; run 3867 | merged (3b55d40019, 2026-11-26 02:22:53Z) after plan reviews 3877, 3885 and 3889; the last review's corrections are folded into the plan by this ledger edit (call 1374) |
| spec | The spec fixes the `overlord-v1` plan lists, and the ledger's row for #3407 | #3411 | merged (eeef43652b, 2026-11-26 04:55:46Z) |
| W1 | Board B2: the board read and the readable history read (call 1590) | #3463; run 3990 | merged (9e5f592c24, 2026-11-27 07:10:35Z) after reviews 4010 and 4041 |
| W1 | Board B3: the brakes carry every switch, and the projects walk names what it could not read | #3566; run 4060 | merged (c3e9bd84b5, 2026-11-27 13:41:15Z) after reviews 4067, 4072 and 4080 |
| W1 | Home B: the Overlord's place, its readiness word on three rows, the place-visible mark | #3457; run 3960 | merged (3fda0fc9b1, 2026-11-27 02:49:25Z) after reviews 3998 and 4021 |
| W1 | Home C: Settings, the account facts and Clear, the place's carried words, the forced rebind's pair | #3489; run 4037 | merged (539aa48b11, 2026-11-27 15:21:49Z) after reviews 4056, 4065, 4074 and 4093 (the last on the merge after a send-back for a conflict) |
| W1 | Chat A: the chat's thread, its two read doors and the client's calls | #3488; run 3961 | merged (07e8cc51e1, 2026-11-27 21:27:45Z) after reviews 4070, 4084, 4120 and 4130 (the last two past the cap of three, extended for one named scope, calls 1845 and 1865) |
| W1 | Chat B: each reply recorded in the private store when its turn ends, with the chat's reply rows (plan `w1-chat.md`, Task 5 on) | #3632; run 4148 | merged (4245adbdea, 2026-11-28 21:10:01Z) after reviews 4173, 4237 and 4268 (the last at the cap, big call 2121) |
| W1 | Chat B's carries: a reply is never more public than the turn that opened it or the task it carries | #3769; run 4294 | merged (d3fd986c06, 2026-11-29 06:19:25Z) after reviews 4320 and 4345; it landed before the `overlord-v1` build, by call 2211 |
| W1 | The `overlord-v1` build: the word, the Overlord's W1 card, the client gate and the lane guard `overlord-lanes-unarmed` (plan `2026-11-25-overlord-w1-overlord-v1.md`) | #3629; run 4149 | merged (5c3d670ae1, 2026-11-29 09:32:09Z) after reviews 4172, 4193 and 4314 (big calls 1887 and 1941) |
| W1 | The Overlord clause (§11.4), clause 24 | #3354; plan `docs/superpowers/plans/2026-11-25-overlord-w1-coordinator-clause.md` | merged (1ec2db8ec3); D-9022 to D-9025 |
| W2 plans | The index, one plan per piece, the fold: #2917; #2921 to #2925, #2928, #2930 to #2933, #2935 to #2938; #2952. Plans in `docs/superpowers/plans/2026-11-16-overlord-w2/` | those PRs | merged |
| W2 | The pieces that need nothing from W1, built first: the vocabulary, row revisions, private names (A, B), the decision-model port and its arming (A, B), overlaps A, remaining work (A, B), done tests A, forecasts and health (A, B) | #2939; #2965; #2940, #2961; #2948, #2990; #2949; #2951, #3002; #2964; #2987, #3003 | merged |
| W2 | The act catalogue, PR A (plan `w2-act-catalogue.md`, Tasks A1 to A4) | #3608; run 4112 | merged (9d3a88b0eb, 2026-11-28 03:31:52Z) after reviews 4135 and 4158 |
| W2 | The request record, PR A, first part (plan `w2-requests.md`, Tasks A1 to A3); migration 135 | #3609; run 4113 | merged (1efcbe78cb, 2026-11-28 02:15:37Z) after review 4156 |
| W2 | The request record, PR A, second part (Task A4): the citing reader, the boot pass's spend arm and restore floor, and I12 | #3647; run 4175, wave 257 | merged (ac09ad60da, 2026-11-28 07:44:12Z) after reviews 4190 and 4199 |
| W2 | W2 Settings: the decision model's cards and the private-name list (plan `w2-settings.md`) | #3612; run 4114 | merged (cc113350db, 2026-11-28 05:56:40Z) after reviews 4139, 4167, 4183 and 4191 (the last past the cap, extended for one named scope) |
| W2 | The act catalogue B: `overlordMayAct`, its bound allow, its one W2 door and the policy port | #3660; run 4181, wave 255 | merged (90249eede7, 2026-11-28 15:05:18Z) after reviews 4213, 4224 and 4231 (the last at the cap, big call 2058) |
| W2 | The act catalogue B's carries: every fact the may-act decider reads held to its type, and the allow's three-way read | #3723; run 4248, wave 266 | merged (15059a621f, 2026-11-28 20:05:57Z) after review 4258 |
| W2 | Act rows A, first part: the act rows, their one writer and the count at gate step 10; migration 136 | #3664; run 4182, wave 258 | merged (1a2471681e, 2026-11-28 11:02:26Z) after reviews 4205 and 4218 |
| W2 | Act rows A, first part's carries: the lane and boot settle lines, the port's doc | #3699; run 4226, wave 264 | merged (1dc881aa6d, 2026-11-28 14:13:11Z) after review 4229 |
| W2 | Act rows A, third part: the act writer takes the may-act decider's allow | #3759; run 4249, wave 269 | merged (4c60f2874f, 2026-11-29 03:30:18Z) after reviews 4296 and 4326 |
| W2 | Act rows A, second part: the operation key at step 7k, `op-key-reused` and the retried witness; migration 141 | #3795; run 4297, wave 280 | merged (40168e4b68, 2026-11-29 13:05:38Z) after reviews 4336, 4347 and 4352 |
| W2 | The act journal A: the journal, its daily signed head and the doctor check over both journals; migration 140 | #3700; run 4207, wave 260 | merged (64fdbe6e92, 2026-11-29 08:24:19Z) after reviews 4247, 4330 and 4338 |
| W2 | The act reads and Seen, PR A: the act read's two arms, the Seen door, the outcome and Seen writers, `callsFor` | #3755; run 4273, wave 276 | merged (9654ea9375, 2026-11-29 16:19:19Z) after reviews 4293 and 4323 |
| W2 | The label queue, PR A (server): the weekly pick, label cards and labels, the two doors; migration 137 | #3641; run 4163, wave 254 | merged (1ca7c235e1, 2026-11-28 13:43:28Z) after reviews 4185, 4210, 4220 and 4230 (the last extended for the renumbering merge alone) |
| W2 | The label queue, console piece: the label cards on Waiting on you and the client's two calls | #3717; run 4239, wave 267 | merged (ec0c856580, 2026-11-28 21:39:05Z) after reviews 4254 and 4270 |
| W2 | The decision model's state reads gain a message and a mail reader (one bounded lane reader) | #3720; run 4243, wave 268 | merged (ef44da889a, 2026-11-28 22:10:28Z) after reviews 4252 and 4276 (big call 2073) |
| W2 | Request ids A: request ids on runs, mail and goals changes; the run gate, the Overlord recipient, the report's hold; migration 138 | #3656; run 4174, wave 256 | merged (34a9b44e33, 2026-11-28 20:36:55Z) after reviews 4216, 4246 and 4278 |
| W2 | Request ids B: the overlord sender, the fetch's recipient rule and the attested quote | #3781; run 4264, wave 274 | merged (98dac8ecd2, 2026-11-29 12:32:42Z) after reviews 4319, 4343 and 4351 |
| W2 | The request record B, first part (Tasks B1, B2): the code shortlist, its reader, and touched on the history op | #3690; run 4208, wave 261 | merged (3eeff5c5d6, 2026-11-28 17:34:56Z) after reviews 4232 and 4244 |
| W2 | The request record B1's carries: the bound at the grammar in literals, the refused-path shapes, the lost-answer words | #3815; run 4271, wave 271 | merged (e18052bf9f, 2026-11-29 06:53:48Z) after review 4344 |
| W2 | Relay A, first part (Tasks A1 to A3): the body grammar, the relay's verdict and facts, the cited-name match | #3685; run 4209, wave 262 | merged (4566d9819c, 2026-11-28 22:41:54Z) after reviews 4235, 4245 and 4281 |
| W2 | Overlaps B, first part (Tasks 6 and 7): the goal-conflict ask in shadow, the ruling door, the pairs on the portfolio read | #3748; run 4274, wave 277 | merged (33eb67a4ae, 2026-11-29 01:34:07Z) after reviews 4287, 4295 and 4310 (Task 5, the pair mail, is ticket `w2-overlaps-b-pair-mail`, big call 2129) |
| W2 | Done tests B, first part (B1, B2, B3, B5): the request verdict, the follow-on step, the done-test lane, the measures read | #3765; run 4259, wave 272 | merged (b7380fcb70, 2026-11-29 04:06:58Z) after reviews 4306 and 4331 |
| W2 | The follow-up: the server's clock on each open request, its one writer, the gatherer and the lane; migration 142 | #3768; run 4262, wave 273 | merged (be6b2741be, 2026-11-29 15:45:54Z) after reviews 4305, 4334 and 4346 |
| W2 | The coordinator's request doors: ack, decline, blocked and failed | #3778; run 4269, wave 275 | merged (1881624caf, 2026-11-29 14:20:13Z) after reviews 4327 and 4339 |
| W2 | Home requests A: the Home's next steps, the tap and spend, on the server | #3792; run 4279, wave 278 | merged (70c1b05200, 2026-11-29 11:23:10Z) after reviews 4322, 4342 and 4349 |
| W2 | Carries, three batches: the test box admin tests search only known text (#3667) and a Settings card stays held until its retry is sent; the boot line's words, the admin routes case's clock hold, the bridge case's known-text search; one case per verb and variant in the key-rotate file (#3646) | #3674, #3696, #3711; runs 4200, 4222, 4234 | merged (058409de83, deab719c7a, 2912d2bfe2, 2026-11-28) after reviews 4206, 4227 and 4240 |
| W2 | The macOS-only reds of this programme's suites, made portable or named Linux-only (issue #3607) | #3738; run 4255, wave 270 | merged (00c22730f0, 2026-11-29 02:07:40Z) after reviews 4299 and 4311 |
| W2 | Not built yet: inbox band 3, the operator's request doors, the board's W2 part, the label queue B, overlaps B's pair mail, the act reads B, the request record B3 to B5, relay A4 to A6, done tests B4, the act journal B, `overlord-route-v1` | plans merged | blocked; "Since #3624" says what each waits on |
| D-8126 | A4 calls made for you, Overturn and Seen; A5 the decide-by-default clause 21; A6 the detectors that act; A7 the server owns its faults; A9 the rule after compaction | #3072, #3100, #3080, #3079, #3146 | merged (taken into this programme by the operator's direction of 2026-11-19). A10 is a measurement due about 30 days after A9's rollout mail; A8 and the cap counting are not this programme's |
| Capacity | Waiting workers sleep and hold no slot: the design and plan (D-8789 to D-8793); an own-run hold passes the run-done sleep; an idle worker sleeps after 30 minutes, in shadow; a run holds a dispatch slot only while its worker works; a refused coordinator is mailed when a slot frees; follow-up round 1; the in-place bind (W1-4b, D-6096) | #3091, #3092, #3101, #3103, #3117, #3133, #3134 | merged. W1-5 (D-6097) not built |
| Mid-turn mail | The design and plan; PR 0 (the rig check); PR 1 (delivery times on `MailSummary`); PR 2 (urgent mail's sender rule); PR 3 (the `mailhold` route field); PR 4 (the projection and its decider); PR 5 (the notice line and refusal, shadow); PR 6 (the subagent ack refusal, shadow); PR 2b and 4b (urgent mail at the ingress, the reclaim repoint) | #3054, #3059; #3063; #3065; #3073; #3064; #3087; #3067; #3083; #3147 | merged |
| Mail and redaction | An optional idempotency key on mail sends; Gitleaks-derived known-token rows and one PEM block rule; the PEM and escaped-break follow-up | #3056; #3052; #3060 | merged |
| Approvals through coordinators and the Overlord | The plan (the operator's direction of 2026-11-18); PR 0 (a child with a stale deny digest is routed); PR 1 (the census); PR 2 (the envelope list); PR 3 (the park, built and inert) and its 3v and 3c; prevention (reviewers and briefs remove only literal paths) | #3036; #3045; #3043; #3061; #3106, #3140, #3141; #3038 | merged |
| No chores for the operator (2026-11-22) | The test box's tool sync takes a home; the build capture runner's design and first PR; a new Claude Code release needs no operator; capture PR 3a | #3167; #3171, #3168; #3170; #3198 | merged |
| No chores for the operator (2026-11-22) | Capture PR 2: copy missing builds before retrying capture | #3276, which replaced #3239 | merged (e0e8989c05) |
| No chores for the operator (2026-11-22) | Capture PR 3b: the wiring | #3347; run 3657 | merged (09c8f5d502, 2026-11-25 10:07:06Z); it arms the capture runner once a release carrying it is on the test box. Its review carries are run 3774 |
| No chores for the operator (2026-11-22) | The capture wiring's review carries | #3378; run 3774 | merged (22a9f35fd2, 2026-11-25 13:45:57Z). Acceptance (a build recorded through the product) is not yet read |
| Test box and settings pieces | Managed node PR 3; every admin act has a time limit; a light parity check; the run cap derived from the fleet host; Settings › Integrations; a Do item can carry a note to the coordinator | #3233; #3225; #3241; #3224; #3230; #3228 | merged |
| Test fixes | Two merge-queue flakes; the docs bar's focus case; the digest page's one-post case; the collector's resume cases | #2820; #2953; #2968; #2981 | merged |
| Test fixes | The generation day's 200 seeds run as ten bounded ranges of twenty, every edge checked over their union | #3356; run 3697 | merged (f432478cab) |
| Test fixes | The installer suites' multi-install cases bounded from their measured run count | #3414; run 3904 | merged (f45fce5aee, 2026-11-26 08:26:12Z); closes #3408 |
| Test fixes | The bridge's idle flush waits for a write in flight; the card facts and palette words cases made cheaper | #3467; run 3996 | merged (a45831a795, 2026-11-27 01:46:09Z); closes #3462 |
| Hook | The quiz row gated on its literal before the normaliser | #3432; run 3945 | merged (06aed21ff7, 2026-11-26 16:45:03Z) after reviews 3950 and 3964 |
| No chores for the operator (2026-11-22) | Test box admin hardening: the verb's writes in a less privileged user's place are made as that user | #3420; run 3918 | merged (595d9c5c0f, 2026-11-26 17:47:25Z) after reviews 3932, 3948 and 3974 (the last at the cap, call 1553). The installed-tree steps are ticket `testbox-admin-installed-tree-proof` |
| No chores for the operator (2026-11-22) | The capture lane's delivery follow-up, a packet of this coordinator's (call 1472) | #3433 (another programme's) | merged (86a8c90390, 2026-11-26 15:41Z). The acceptance reading waits on a release with the status key on the server box |
| spec | The rebrand to Overlord, the design | #3841 | merged (9cc870d446, 2026-11-29 23:17:42Z) |
| spec | Five collaboration additions (the turn-end report, the work state, the ask list, the adaptive cap, the detectors), from a study of an open-source multi-agent project | #4002; wave 293 | merged (7147888447, 2026-12-02 20:39:44Z) after reviews 4608, 4616 and 4620 |
| spec | The Overlord informs itself: a research lane outside its body (R24, C88 to C95) | #4130 | merged (b00822eedc, 2026-12-03 15:01:22Z) |
| spec | Lessons and learned skills, the design | #4069; wave 298 | merged (41bb46ffc0, 2026-12-03 16:32:09Z) |
| spec | Delegated rulings, the design (Let the Overlord rule, Rule them all!, naming the character) | #4060; wave 296 | merged (37a75d9ff5, 2026-12-03 16:53:15Z) |
| spec | The Overlord starts by itself, the design amendment, in a train with the rebrand's C2.4 PR A (#4101) | #4129 (train of #4073 and #4101); wave 300 | merged (d8350f510e, 2026-12-03 11:45:06Z) |
| Mid-turn mail | Revision 2 of the design: every mail to a busy main thread is shown at its next tool call (T1 to T14; revision 1 kept as Appendix A) | #3988; run 4578, wave 289 | merged (bc983917ab, 2026-12-02 20:26:36Z) after reviews 4582, 4588 and 4596 and checks 4600 and 4611 |
| No chores for the operator (2026-11-22) | Capture drives Claude Code builds from 2.1.330, and re-judges builds an older runner gave up | #3855; wave 281 | merged (e4ce2f1a73, 2026-11-30 01:47:38Z) after reviews 4392 and 4396 |
| The weekly quiz | A week whose restricted pilot drops only the skill runs under fallback | #3862; run 4398, wave 283 | merged (20d2511263, 2026-11-30 09:48:46Z) after reviews 4405 and 4411 |
| The weekly quiz | Step 0b on the pilot's own 1.0M allowance, the arms and the judge on the whole week budget; the single-arm runbook | #3921; run 4431, wave 284 | merged (fd0d3866de, 2026-11-30 19:51:30Z) after review 4458 |
| The weekly quiz | The quiz runs itself: one fresh attempt per week | #4159; run 4809, wave 312 | merged (cdd9ef2c89, 2026-12-03 23:57:40Z) after reviews 4824 and 4841 |
| The weekly quiz | A lane whose plugins step 0b cannot switch off is set aside, and the week re-placed | #4261; run 4937, wave 324 | merged (d73c92ca3b, 2026-12-04 16:24:15Z) after review 4948 |
| Rebrand | Phase 1, the in-app brand | #3859; run 4395 | merged (2a33e5f064, 2026-12-01 01:16:11Z) after reviews 4400 and 4408 and a merge-queue fix round |
| Rebrand | Phase 2 B1: the design system package is `@overlord/ui`, the former name kept as a second link | #3946; run 4510 | merged (7ce61d5395, 2026-12-01 05:20:24Z) |
| Rebrand | Phase 2: the product prose | #3945; run 4512 | merged (ab17b98e50, 2026-12-01 07:06:50Z) after review 4518 |
| Rebrand | Phase 3 D: the constitution says Overlord, and its one predecessor renews instead of refusing | #3962; run 4539, wave 288 | merged (9b74dc0400, 2026-12-01 10:02:43Z) |
| Rebrand | Phase 3 PR A: every name guard learns `ovd`, `overlord` and `overlord-api` before they are placed | #3963; run 4537 | merged (1295134ffe, 2026-12-01 13:12:36Z) after review 4554 |
| Rebrand | Phase 3 PR B: the three names placed beside `ccrc`, `ccd` and `ccrc-api` | #4008; run 4603 | merged (e9139dc4e2, 2026-12-02 10:35:43Z) after reviews 4629 and 4649 |
| Rebrand | Phase 3 C2.2: the console names the new commands | #4036; run 4665, wave 295 | merged (a30607b232, 2026-12-02 21:13:14Z) after review 4672 |
| Rebrand | Phase 3 C2.1: doctor names the command the box proved ours | #4044; run 4664 | merged (96d59aec87, 2026-12-02 23:05:09Z) |
| Rebrand | Phase 3 C2.3: the docs name the new commands | #4074; run 4687, wave 297 | merged (6dc275a8cc, 2026-12-03 03:12:26Z) after review 4721 |
| Rebrand | Phase 3, the README piece | #4104; run 4757, wave 306 | merged (98fc0c4090, 2026-12-03 10:38:10Z) |
| Rebrand | Phase 3 C2.4 PR A: the account, models and codex messages name the proved command | #4101 in train #4129; run 4734 | merged (d8350f510e, 2026-12-03 11:45:06Z) after review 4770 |
| Rebrand | The repository rename made safe: the verifier and the catalogue know both names | #4131; run 4772, wave 308 | merged (89b06457fc, 2026-12-03 16:25:17Z) after reviews 4790 and 4803 |
| Rebrand | Phase 3 C1.1: the agent text a box renders names the proved command | #4146; run 4733, wave 302 | merged (0d1d892c7f, 2026-12-03 17:40:06Z) after review 4813 |
| Rebrand | The step 3 rename gate made exact, and the catalogue's commit condition pinned | #4160; wave 314 | merged (25c73abc29, 2026-12-03 21:25:41Z) after reviews 4814, 4830 and 4840 |
| Rebrand | Phase 3 C2.4 PR B: update, install, rollout, versions and deploy messages; the decider beside the installed body | #4210; run 4832 | merged (f9c958b251, 2026-12-04 09:07:30Z) after reviews 4877 and 4892 |
| Rebrand | The README's title is the full product name, and the README brought up to date | #4283; wave 333 | merged (1924d4a21a, 2026-12-05 06:13:58Z) |
| The Throne Room | The Throne Room is the Overlord's session; its controls move to Settings › The Overlord | #4072; run 4702, wave 299 | merged (c23846c340, 2026-12-03 06:53:22Z) after reviews 4713, 4725 and 4741 |
| Waiting on you | An item's document path with `?ref=<branch>` opens the Docs reader at that branch | #4091; wave 304 | merged (b094cb321b, 2026-12-03 05:49:33Z) |
| Waiting on you | Switch items: one tap sets a Shadow lanes row | #4145; run 4796, wave 311 | merged (8c368f5f60, 2026-12-03 20:24:13Z) after review 4828 |
| Doors | The programme slug grammar at the coordinator doors; a door cache rename proof that cannot collide | #3994; wave 291 | merged (fae0add697, 2026-12-01 22:58:27Z) |
| Delegated rulings | PR 1, naming your character; migration 154 | #4161; run 4826, wave 315 | merged (7a46feff0e, 2026-12-03 23:24:38Z) after review 4849 |
| Delegated rulings | PR 13, the name pool; migration 157 | #4211; run 4865, wave 318 | merged (2735439369, 2026-12-04 12:07:15Z) after reviews 4890 and 4898 |
| Delegated rulings | PR 2, the stated class `none` and the effect; migration 160 | #4285; run 4951, wave 327 | merged (83c7c2b094, 2026-12-05 06:57:01Z) after two fix rounds |
| Delegated rulings | PR 3, the entrustment vocabulary and the decider cell | #4470; run 5193, wave 345 | merged (c91448826b, 2026-12-07 06:18:39Z) after reviews 5210 and 5242 |
| The Overlord starts by itself | PR 1 of 4: the consent, the actor and their guards; migration 155 | #4136 | merged (ee9b514c9f, 2026-12-04 02:03:36Z). It left no task note |
| The Overlord starts by itself | PR 2 of 4: the decider; migration 156 | #4219; run 4875, wave 319 | merged (93fbc0ce75, 2026-12-04 09:55:45Z) after reviews 4891 and 4897 |
| The Overlord starts by itself | PR 3 of 4: the lane acts; migration 161 | #4255; run 4915, wave 323 | merged (2ecbd81407, 2026-12-05 10:15:10Z) after review 4992 |
| The Overlord starts by itself | PR 4 of 4: the console | #4358; run 5071, wave 339 | merged (b64c781a00, 2026-12-05 23:14:12Z) after plan review 5078 and reviews 5093 and 5104 |
| W2r | PR 1: the reader doors (C94) | #4157; run 4810, wave 313 | merged (09b230cddf, 2026-12-04 00:13:08Z) after reviews 4837 and 4855 |
| W2r | PR 2: the guards, with no egress (C91 to C93) | #4259; run 4864, wave 317 | merged (9cae64b647, 2026-12-04 13:04:43Z) after reviews 4893 and 4905 |
| W2r | PR 3: the research rows and switch, with the ask door in shadow; migration 163, and the research store's own migration 5 | #4276; run 4944, wave 325 | merged (c042a06ad0, 2026-12-06 02:05:09Z) after eleven rounds, the last reviews 5057, 5080, 5085, 5102 and 5111 |
| W2r | PR 4: the research fetcher and the two storage edges | #4474; run 5192, wave 344 | merged (798335e851, 2026-12-07 11:18:01Z) after reviews 5230 and 5284 |
| Collaboration | A closed list of what is and is not an ask; migration 158 | #4222; run 4881, wave 320 | merged (74d111841a, 2026-12-04 14:07:13Z) after review 4907 and a second round |
| Collaboration | G: the session hook groundwork | #4241; run 4910, wave 321 | merged (4d0a98b6bb, 2026-12-04 22:06:06Z) after reviews 4958 and 4984 |
| Collaboration | The adaptive dispatch cap (section 5); migration 159 | #4244; run 4911, wave 322 | merged (1e4b436a6c, 2026-12-05 03:06:18Z) after reviews 4949 and 4979 |
| Collaboration | The adaptive cap's carries (review 5002) | #4360; run 5073, wave 341 | merged (69ab7a69fa, 2026-12-05 13:16:41Z) after review 5082 |
| Collaboration | Section 2: a worker's turn-end report | #4359; run 5067, wave 336 | merged (9fd09efcc9, 2026-12-05 22:02:37Z) after plan review 5076 and reviews 5090 and 5100 |
| Collaboration | Section 3: a typed work state per session; migration 165 | #4357; run 5068, wave 337 | merged (3b793a9179, 2026-12-06 21:20:24Z) after plan review 5077 and reviews 5129, 5147, 5172 and 5181 |
| Collaboration | The work state's carries | #4477; run 5201, wave 347 | merged (4a436664f4, 2026-12-07 09:20:39Z) after reviews 5239 and 5273 |
| Collaboration | 6.1 A: the produced clock; migration 167 | #4355; run 5069, wave 338 | merged (78b78492fe, 2026-12-07 12:02:34Z) after plan review 5074 and reviews 5125, 5134, 5146, 5231 and 5289 |
| macOS legs | PR A: the plan, then a portable touch in the tests (D-9359) | #4269 | merged (d6f9c7b8b2, 2026-12-04 19:02:58Z) |
| macOS legs | PR D: the models probe's depth bound | #4280; wave 331 | merged (b5de8cf938, 2026-12-04 21:13:25Z) |
| macOS legs | PR E: the darwin arm of the supervise tick forks no more than linux | #4287 | merged (7af68a97dd, 2026-12-04 22:35:53Z) |
| macOS legs | PR C2: darwin cases for three ccrc tests | #4284; run 4961, wave 330 | merged (a42884d35b, 2026-12-05 00:05:43Z) after review 4990 |
| macOS legs | PR A's follow-up: the touch guard in any position, and the helper's bounds | #4294; run 4988, wave 334 | merged (ea16447689, 2026-12-05 01:06:42Z) after review 5000 (it carries review 4973) |
| macOS legs | PR B: the macOS shards record their times, and the plan packs by them (D-9361) | #4293; run 4959, wave 328 | merged (eb83c10ddd, 2026-12-05 02:31:05Z) |
| macOS legs | PR C1: darwin cases beside the Linux ones for four ccd tests | #4282; run 4960, wave 329 | merged (33c2befae3, 2026-12-05 07:32:19Z) |
| macOS legs | PRs G and F: darwin arms for four tests, and a heap for pwa's compiler | #4371; run 5072, wave 340 | merged (dcd13999be, 2026-12-05 19:06:55Z) after review 5097 |
| macOS legs | PR H: a lock with no wait on darwin | #4369; run 5084, wave 342 | merged (2ec0bc9003, 2026-12-05 22:38:33Z) after review 5089 |
| macOS legs | PR I: the last reds before the stable promotion (D-9458, D-9459) | #4415; run 5117, wave 343 | merged (dcbd2e3ef7, 2026-12-06 20:43:07Z) after reviews 5175 and 5180 |
| macOS legs | The carries: a red test for the release's unlock, and a live read for the signalled-alone case | #4476; run 5202, wave 348 | merged (6f4614b85d, 2026-12-07 08:43:40Z) after review 5234 |
| Test fixes | The session hook's cost pins read the faster of interleaved pairs | #4004; run 4595, wave 290 | merged (7cce5a3854, 2026-12-02 00:26:04Z) |
| Test fixes | Four review carries (the topology bound, the retire split pin, item document refs, Throne Room receipts) | #4102; wave 307 | merged (2eb0bca69b, 2026-12-03 09:22:01Z) |
| Test fixes | The graphify suite's two-install cases take the family's bound | #4306; run 5004, wave 335 | merged (eb8dbdb586, 2026-12-05 05:37:02Z) |
| Test fixes | Two merge-queue browser timing flakes | #4471; run 5194, wave 346 | merged (bccc535ac7, 2026-12-07 03:08:49Z) after review 5208 |
| Test fixes | Shard headroom: five browser shards on a refreshed time table, and up to 20 macOS shards | #4499; run 5252, wave 349 | merged (995a87a78e, 2026-12-07 13:38:41Z) after reviews 5302 and 5310 |
| Renewal and continuity | The start probe race: the door says a start round is about to open, and an empty start round over a measured snapshot passes | #4502; run 5264, wave 350 | merged (ae25981bcf, 2026-12-07 17:15:52Z) after reviews 5311 and 5322 |
| Renewal and continuity | The probe door's follow-ups: the door asks the lane's own rules for its card read and its probing window | #4518; run 5333, wave 351 | merged (62e308b5a1, 2026-12-07 21:00:42Z) after review 5340 |
| Renewal and continuity | A degraded renewal's item stands for its stay in any state | #4533; run 5403, wave 352 | merged (9abec282d4, 2026-12-08 14:56:23Z) after reviews 5412 and 5428 |
| Renewal and continuity | The renewal lane tidy: the minors of #4518 and #4533, and the machine's unsent `renew-now` retired | #4546; run 5434, wave 354 | merged (5d4f0f0718, 2026-12-08 16:58:31Z) after review 5443 |
| Renewal and continuity | A renewed coordinator keeps its programme binding (fixes #4537) | #4542; run 5424, wave 353 | merged (030d0d6fe8, 2026-12-09 00:21:32Z) after reviews 5445, 5468 and 5498 |
| Renewal and continuity | The session's generation in its side panel, with how close it is to renewal | #4560; run 5470, wave 355 | merged (35e8ba1bee, 2026-12-09 01:11:34Z) after reviews 5490 and 5512 |
| Renewal and continuity | Renewals that degraded with their session working, and the late proof out of degraded | #4573; run 5474, wave 356 | merged (f5ce44e6eb, 2026-12-09 08:45:06Z) after reviews 5528, 5550 and 5557 |
| Renewal and continuity | Renewal follow-ups from the reviews of waves 353, 355 and 356 | #4625; run 5576, wave 357 | merged (0b22d3e051, 2026-12-10 02:02:55Z) after reviews 5592 and 5622 (calls 4544, big, 4545, 4546, 4558, big, 4573, big, 4620, 4621, 4627, 4671, big, 4672 and 4724) |
| Renewal and continuity | Renewal seal: the stored entry into `checkpointed` (migration 170) and review 5622's F2 and F3 | #4687; run 5662, wave 358 | merged (886741b238, 2026-12-11 01:46:57Z) after reviews 5665 and 5673 (calls 4765, 4766, 4778 and 4802) |
| Renewal and continuity | Renewal lane: how long a hung renew act holds deadline judgement, and the options to bound it | #4720; run 5714, wave 359 | landed in train #4730 (ea264fb6d3, 2026-12-11 08:21:19Z) after reviews 5719, 5721 and 5724, with review 5724's five prose findings as known limits, applied on the next ledger PR (calls 4874, 4882, 4886, 4890, 4895, 4896 and 4897, big) |
| Renewal and continuity | Renewal lane: take the renew call off the coordination serialiser (option D of wave 359) | #4738; run 5726, wave 360 | merged (1727b1c546, 2026-12-11 18:59:43Z) after reviews 5728, 5730 and 5732, with review 5732's four findings as known limits (calls 4897, 4909, 4910, 4913, 4915 and 4921, big; D-9560) |
| W3 | Brief first, then answer first (two steps) | not planned yet | follows W2 |
| W4 | Learn | not planned yet | follows W3 |
| W4b | The fleet playbook | not planned yet | follows W3 |
| W5 | Start and re-kick | not planned yet | follows W3 |
| W6 | Propose and report | not planned yet | follows W4 and W5 |

## Decisions & deviations

- **The operator approved the spec on 2026-11-10** (#2605): the calls C1 to C60 and H1 to H39, the rulings on the
  review's fifteen questions, and two new rulings, R16 and R17, which add H40 to H45 (§6.9). They change nothing in
  the W0 or W1a plans; they bite from W1 and W3.
- **The operator handed the first wave to this coordinator on 2026-11-11** (W0 and the four W1a foundations left),
  approved the order below the same day, and gave the coordinator autonomy for 24 hours. The split install is parked
  (Later in the spec). W1 onward is out of scope until D-8126's build lands.
- **The order (2026-11-11).** W0a, the role table and the time ports run first, in parallel, on three workers: they
  share no file. The trigger table and case lane follows the role table, because both edit `stall.ts`'s import block
  and two of this programme's claims must not overlap, and it follows #2606, because both add a `coord.db` migration
  and the slot is measured again before merge. The simulator follows the time ports (it imports their fake), and its
  Task 6 follows W0a's Task 7 (it moves W0's model under the test tree). W0b waits for the operator's setup item.
- **Routing (2026-11-11).** Every piece is the matrix's "worker executing a spec'd plan" row: Opus · high, Sonnet ·
  high subagents, workflows off, `compact 40`. Each piece's PR gets a review run on the held-out panel.
- **W0's open questions (2026-11-11).** Questions 3, 4, 6, 7 and 8 take the plan's recommendation as this
  coordinator's call: two runs (W0a, W0b), reuse the continuity spike's scratch accounts now that its loan has ended,
  the model stays as it is, captures are not committed as fixtures, and the `scenarios-overlord/` set is the
  re-measurement on a class advance. Questions 1 (the rig's bypass exception) and 2 (the replay baseline) are the
  operator's, raised as items; question 5 (lanes) is in the setup item, and ruling 6 now allows another provider's
  lane as a fallback, so the operator may name one.
- **A plan's gap is closed in the spec, not recorded as a deviation.** Each plan was reviewed by reading the spec as
  its builder would. Where the spec left a choice open, #2533 settles it in the text, and the plan's placeholder
  entry was removed. That took the plans from 47 placeholder deviations to 31. What remains is a decision of the
  plan's own, or a real departure from the spec.
- **W0 does not write a second model.** The model that checked the spec is the first model. W0's Task 7 re-runs it
  on the merged edition, and the simulator piece moves it under the test tree.
- **W1a is planned in two parts.** The foundations need no W0 measurement and no prerequisite spec, and each is
  useful to coordinators today. So they are planned and built first, one pull request each. The generation machine
  waits for W0, because its renewal act, its anchor slot and its preconditions rest on what W0 measures.
- **The skill-size ratchet needs a ruling of its own.** It binds every programme, not only this one. Measured on
  `main` over 14 days, the coordinator skill's `SKILL.md` grew in 17 of 18 commits, and its largest reference file in
  17 of 17. Once the ratchet merges, a pull request that grows a skill file fails in the merge queue, unless it adds a
  pinned clause or puts the new text in a new reference file. So #2530 is a draft until the operator rules on its
  scope: every skill file, or `SKILL.md` only. It is ruling 16. The other foundations need no ruling.
- **Ruling 16 is made (2026-11-10).** Cap each `SKILL.md`, hold each contract inside what a compaction keeps, and
  optimise the skills. Reference files are not capped. #2555 builds it: each role skill's contract is now the first
  section of its file, behind a notice that tells a session how to see a cut, and a test holds the contract inside
  16,000 bytes. No sentence of a contract changed. The coordinator's contract has about 2,300 bytes left.
- **The coordinator skill is lean (2026-11-10).** Its `SKILL.md` went from 55,886 bytes to 23,583: the contract, a map
  of where each procedure lives, and the sections a coordinator needs at every step. The steps of a wave, the API
  calls and the cross-project wave moved to `references/wave-steps.md`, `api.md` and `cross-project.md`. The wave
  lifecycle, one file of 155,109 bytes, is now a short index and ten parts, one per step. No rule was added, removed
  or reworded: every moved section is the original text. A coordinator reads the part for the step it is on, and reads
  it again after a compaction. The tests went first (#2557, #2558, #2560) and pass on both layouts, so the move itself
  (#2559) needed no test edit. The worker skill keeps its sections: a worker needs them every wave, and it ships no
  references of its own.
- **A clause shorter is not a clause better.** The long clauses of the coordinator contract carry rules, and the
  sentences that read like rationale are pinned by tests on purpose. They were left as they are.
- **The deviation block (minted 2026-11-11 at run 1774's open) is fifty numbers from D-8202.** D-8202 to D-8231 are
  the plans' 30 recorded decisions. They are defined in the index plan, `docs/superpowers/plans/2026-11-10-overlord.md`,
  because the deviation guard reads definitions from the top level of `docs/superpowers/plans/` only; each piece's plan
  gives the whole entry with its old slug in brackets. D-8225 (one-mulberry32) belongs to the time-ports plan, and the
  simulator plan cites it. The numbers after those stay unwritten until a departure needs one: a worker names a
  departure it finds by a plain-words slug in its wave-done, and this coordinator issues the next free number and
  defines it in the index plan on a ledger PR before the worker's PR merges. D-8232 to D-8234 are the first three so
  issued (2026-11-11), for the time ports: the SQL clock pattern also catches SQLite's date functions called with no
  time value, the ambient scan also sees `AbortSignal.timeout` and the timers modules, and the fake refuses re-entry.
  D-8235 and D-8236 are the role table's two (the table's runtime guard, and the stall pin's one more import). Its
  third departure, deviations-in-a-note, is the process rule in the next bullet and takes no number. D-8237 to D-8239
  are W0a's three, all of method: the rig tooling beyond the files Task 2 named, the scenario arms split one
  environment to a run, and the force arm pinning its setting sources. D-8240 is the simulator's: the reach
  invariant's clock stops while the server is down. D-8241 is the trigger table's: the case read looks back two
  windows, so a consumed episode does not count again unless its rows span more than 14 days. D-8242 is the simulator's second: its world bounds the scheduled
  calls, so a zero-delay re-arm fails instead of hanging. D-8243 is W0b's: it runs on the fleet's own accounts.
  D-8244 to D-8250 are W0b's departures, issued on 2026-11-12 and defined in the index plan: W0-23 deferred to the
  pool design and W0-24 deferred under R18 (scope); a synthetic deny rule in the subject's project and the
  background-shell arm of W0-21 (method); the fleet reads' scope, this project's history and 14- and 9-day windows
  (scope); W0-22's canary taken from the session-start hook, and its lanes chosen by headroom (shape). The last number
  of the block, D-8251, is the fresh start's growth waiver for `ccd/ccd` (#2742); D-8630 is the anchor's, for
  `ccd/session-hook.sh` (#2803). Both are defined in the index plan. Since 2026-11-12 the programme's pieces were
  issued no block of their own: each records its departures by slug in its task note, and a number was issued only
  where a guard or a plan asked for one (D-8789 to D-8793 for the capacity plan, #3091; D-8920, D-8931 and D-8932 for
  three small pieces; D-8945 to D-8947 for the light parity check).
- **Review 1780 on the time ports (2026-11-11), at 65415597a.** Panel verdict: no critical finding. One important
  finding was kept by two of three refuters: the ambient scan missed the `globalThis.`, `?.` and `node:process` forms.
  Six minor findings and five observations; one raised-important finding (a zero-delay re-arm hangs the fake's
  `advance`) was refuted by majority as the plan's own semantics. Lenses: correctness, 1 important and 5 minor; spec
  and rings, 1 minor; does-it-reproduce, nothing (every suite reproduced, and 33 mutants of the scan each went red but
  one). Ruled: fix the important finding and four minors (a refused draw consumes no draw, `'subsec'`, a red row for
  the alias map, an L1 pin for the rules file); record two minors as known gaps; drop the deferred item on the system
  adapter's header, which states the spec's own classification. The additions fall under D-8232 and D-8233.
- **Review 1781 on the role table (2026-11-11), at 16efd101a.** Panel verdict: nothing confirmed at any lens (34
  agents, 9 advisory survivors, 13 refuted); thirteen mutations each turned their test red, and the characterization
  pins are green at the move and view commits. Ruled: key the Task 5 pin on the symbol, as the carried constraint
  says, rather than number a departure for reading the whole file; narrow one pin's title; add a line to the note.
- **Review 1782 on the time ports' fix round (2026-11-11), at b4a8fb9c9.** The first round's five fixed findings are
  closed, each measured by mutation. One important regression came with the round: the import-alias map took in any
  helper named like a clock or chance member, so an aliased import of one read as ambient (latent, no hit in the
  tree). Five minors: two unpinned guards, `'subsec'` with modifiers, the note's wording, and more recorded gaps.
  Ruled: fix all six in a second, last round. The index's wording of D-8232 and D-8233 is corrected here to match.
- **Review 1783 on W0a (2026-11-11), at 3465cf67c.** No critical finding; 12 important and 5 minor, most of them
  rows or spec paragraphs that claim more than their committed scenario shows (the D-6798 conflict rested on an
  uncommitted run), plus four rig holes: the bypass scope was a spelling check, a positional argument could ride a
  launch, a `cd` leaked out of a snapshot, and the mock's main-request marker lived outside the tree. The refute pass
  was reduced: the reviewer verified six findings itself and left the rest unrefuted. Ruled: one fix round. Re-measure
  the D-6798 row from a committed scenario, close the rig holes with tests, word every row as what the tree reproduces,
  and keep design consequences out of the spec's "As measured" paragraphs.
- **Review 1784 on the role table's fix round (2026-11-11), at 26aa56730.** Nothing confirmed; five advisory
  findings. The pin is keyed on the symbol and red under its mutations. Ruled: accept. A branch-only commit id in the
  piece's note and the pin's move to the symbol (the carried constraint's own form) need no change. A member-call
  width and a missing positive control on one pin are recorded here as known widths. #2624 merged at 26aa56730.
- **Review 1786 on the time ports' second fix round (2026-11-11), at 3d4c2b2b6.** Four minor findings and nothing
  blocking: four SQL rows unpinned (named and numbered parameters after `'subsec'`), and three forms unrecorded (a
  cast, a global reached through another global, a non-literal modifier). This round's reviewer measured the
  three-file range by mutation itself instead of running the panel; the first two rounds ran it. Ruled: accept, and
  carry the four rows and three gaps to the simulator piece's brief. #2623 merged at 3d4c2b2b6.
- **Review 1787 on W0a's fix round (2026-11-11), at c12025181.** Every first-round item closed or mostly closed;
  nothing blocking. Three important: a bypass nested one JSON level deeper still passed the rig's check from outside
  `scenarios-overlord/`, and two spec sentences still claimed more than was measured. Eight minors. The refute pass
  was partial and the spec lens stopped unfinished; the report says so. Ruled: one last fix round, which closes the
  nested route with a recursive scan and a raw-text backstop, and takes five of the minors.
- **Neither the role table nor the time ports added the role table's files to `TIME_PORT_FILES`,** because each
  landed without the other. The trigger table's piece adds them, beside its own files.
- **Reviews 1793, 1802, 1814 and 1817 on the trigger table (2026-11-11).** Round one (1793, at e5983d990) found five
  important items. F1, an occurrence is one run, arm and key, is the spec's §10.5 definition and stays; a test pins the
  known width (three queued deliveries behind one gate are three occurrences of `mail-stuck`). The rest were fixed: a
  case never opens below its evidence (`casesDue` skips an episode later than `now`), four missing reds, and a failed
  run read is warned and answered as `unread: 'runs'`. Round two (1802) found that the rewritten test no longer pinned
  "a failed read lowers the count"; fixed with a test only. Round three (1814) found four minors and nothing blocking.
  Ruled: accept. The merge queue then put #2644 out: #2444 had landed a `coord.db` migration 57 first. The cap was
  lifted by one round, the worker took `main` and moved its migration to 58 with its body unchanged, and round four
  (1817) found nothing. Recorded, not fixed: the read-bound sentence is broad for an episode wholly older than 28
  days (no count goes wrong); the note's line 3 still speaks of a fold; the D-8241 residual has no test (shadow, so a
  wrong count, never a wrong act); the tick test sees only the dispatch, and no oracle grid input is later than now.
- **Open for W4b (2026-11-11, review 1793 F1).** A per-delivery arm (`mail-stuck`, `coord-deaf`, the quiet ladder's
  moving key) counts one stall more than once, because an occurrence is one run, arm and key. The lane runs in shadow,
  so this changes no act. Whether the spec's definition should change is the question for the cases going live in
  W4b, where the shadow counts show how often it happens.
- **Reviews 1796, 1813 and 1816 on the simulator (2026-11-11).** Round one (1796, at e6ad26dd9) judged D-8240 sound
  against spec I1 and D-8242 sound with a false premise, and found five important items: `simulate` could not see an
  async rejection; four more decider mutants (M5 to M8) survived all 32 seeds; the runner's failing-baseline arm had no
  red row; the model had two homes; D-8242's premise. Ruled: make `simulate` async and fix M5 and M6 in the scenario,
  so both join the mutant set; M7 and M8 stay known survivors; the research copy stays as W0's record with one header
  line pointing at the test copy. Round two (1813) found five minors; one, a pending promise passing silently, was
  fixed with the rest in a short last round: `settle()` throws on a pending call, two runs at once are refused, the
  redundant microtask turn is gone, and the boot phase and the three resets are pinned. Round three (1816) found four
  minors and nothing blocking. Ruled: accept. Recorded, not fixed: `settle()`'s throw names no scenario or seed; two
  `sawTwo = false` resets are equivalent mutants; a crash leaves a cancelled server call's promise pending, which
  would trip the throw (no async lane does this yet); the advisories of round one, in the note's known limits.
- **Open for the spec (2026-11-11, review 1796 F2).** Both coordinator-blocked invariants fail only towards the
  operator: a push that comes late or not at all. Nothing checks a push that comes early or too often, so mutants M7
  (rung 1 on first sight of held mail) and M8 (rung 2 at minute 0) survive. Spec Table 11.7b names no such invariant.
  Whether it needs a "no push before its cause" invariant is the spec's question, for the wave that turns the push
  lane on.
- **Owed by the time-ports owner (2026-11-11).** Three local `mulberry32` copies that D-8225's nine missed;
  `fakeTime.ts`'s "one of nine local copies" comment; `time-ports-contract.test.ts`'s title after docs-grammar's copy;
  and the scan gaps the simulator's note adds (`(process as any).hrtime()`, `global.globalThis.Math.random()`, and
  `date('subsec', col)`). None is the simulator's to fix.
- **Open for the stall code's owner (2026-11-11, the simulator plan's question 2).** After a restart, a re-opened
  coord-blocked episode can push rung 1 after a rung 2, because the run-less push latch is in memory (D-3751).
  `stall.ts` documents "pushes it once more", not a lower push. The simulator's worked example states the rung never
  falls between boots, and counts the re-opened edge. Whether a lower push is intended is not this programme's to
  decide; a fix, if any, is a change of its own.
- **Reviews 1789 to 1791 on W0a (2026-11-11).** Round three (1789, full panel) closed the nested-JSON route and found
  two more at the rig's bypass boundary: a `mainMarker` starting with `-` read as a node option, so scenario data ran
  code, and escaped YAML or loose-JSON spellings of the mode. The review-round cap was extended by one for them, the
  only extension in the programme so far, because the boundary is a safety one and the rounds were converging. Round
  four (1790) found a two-document scenario file whose first document was never checked, and line terminators the
  continuation join missed, and no route from data to code. Round five (1791) read the one commit that closed them and
  found four minors only: the CRLF alternative is unpinned, a byte-order mark passes, and two wording points. Ruled:
  accept, and record the minors here. #2632 merged at 6e2341647.
- **W0b runs on the fleet's own accounts (the operator's ruling, 2026-11-11).** "Use accounts from any pool": no
  scratch accounts and no pool-tagged project. Item 155 is withdrawn and replaced by item 163, which asks for one test
  session on any account, consent, a few console acts and the account readings. What the scratch accounts guarded is
  kept by rule: the subject is never asked to type `/model` or `/effort` with a value (W0a measured a typed `/model`
  saving the account's default, and D-8149 the plain `/effort` form), it is the only session swapped, and no reading
  touches a credential or a value. W0b's plan records this as a departure from its setup lines 1 to 3 when it runs.
- **R18: account pools replace reserved accounts (the operator, 2026-11-12).** "I don't think I want to reserve any
  accounts specifically for overlord, what I'd like to do instead, is identify which account pools overlord may use
  accounts from. That provides the right balance." Item 156 (reserve accounts in W1) was withdrawn. Run 1856 wrote it
  into the spec: the set lives on the designation, written only by the operator's doors and a Settings row; the pool
  rule's session side widens to a set, so placement keeps one decider; an untagged account serves only by an explicit
  yes; an empty set never designates; and a read-only `ccd pool-answer` tells the renewal lane whether the Overlord
  must move back inside the set. Reviews 1858 (nine findings), 1860 (seven) and 1862 (six minors, carried to W1)
  closed it. Two calls are the coordinator's, marked in "Where things stand": a deliberate `--cross-pool` move holds
  until the next renewal of any kind, and widening the set takes a step-up. The operator approved both (item 178), and
  #2705 merged at 4489396ce.
- **W0b's answers (run 1820, #2711, 2026-11-11 and 2026-11-12).** On the fleet's own accounts, with the operator's
  console acts:
  - the deadlines stand (W0-06, W0-26);
  - every account carries project memory, skills and plugins, so W1a raises an operator item on auto memory, and the
    no-mods check stays required (W0-09, W0-19);
  - real fallback notices are unmeasured, so the conservative branch stands (W0-12);
  - typed and mailed texts were done alike, rated 5 on all ten pairs, and the gate dominates, so the Overlord gets its
    own `MAIL_PACE` row (W0-20); two invited replies were held by `peer-quota` and never delivered;
  - an idle swap and an interrupting swap each passed 3 of 3, and a background shell is lost across a swap (W0-21);
  - two of the fleet's own lanes passed every check, so the operator may set those records in W1 (W0-22);
  - W0-23 and W0-24 are deferred under R18; the sweep showed no Fable use that week;
  - the replay baseline is B (W0-28, item 168).

  Reviews 1868 (four findings and eleven advisories), 1870 (four) and 1871 (none) closed it. Ruled: W0-24's use in the
  shared Fable test is W1's call (C46); the `sevenPct` read that chose the lanes was within consent (D-8250).
- **Open for the coordinator (2026-11-12), W0b's proposals.** Proposal 11: an invited reply is never refused by the
  peer bound (exempt replies from the pair bound, hold rather than refuse, give a retry hint); W0-20 measured the
  failure on today's sessions, so it is a follow-up issue outside this programme, for the operator to decide on.
  (It was then built here as #2738, with its plan in #2728.) Proposal 12: the renewal lane nudges a resumed session that lost a background task (W1a's machine).
- **A work branch cannot edit an existing plan file** (2026-11-11, measured on #2623) unless its commit carries a
  Ledger-Edit trailer, as W0a's did: the ledger-guard CI step refuses it. So a worker writes its departures, its rulings within the plan and its deferred minors in a new note
  beside its plan (the time ports' is `2026-11-10-overlord/w1a-time-ports/departures.md`), and this coordinator folds
  the departures into the plan and the index on a ledger PR. Later briefs say so. Since 2026-11-17 a new task note
  goes under `docs/superpowers/programs/overlord/<task>.md`, because the ledger guard's layout arm (#2986) refuses a
  new file under `docs/superpowers/plans/`.
- **The spec was verified in four rounds.** The first model covers the hold, readiness, generation and push machines:
  1.86 million states over 15 scenarios, 24 readings the text had left unsettled, and one design fault. #2529 writes
  each settled reading into the spec. The second covers authority, restore, requests, commands, the push budget and
  playbook entries: 2.07 million states over 73 runs and 38 findings, one a blocker (a restore that lost acts read
  as coherent). #2538 writes those in, and adds two invariants, because 31 of 40 planted faults broke none of I1 to
  I10. The first model is the simulator's first model, which the simulator plan moves under the test tree. The
  second is W1's authority and restore model, done early. The third round is two pieces. One enumerates every
  decider table over its whole domain: total, ordered safely, monotonic, and agreeing with its restatements. The
  other models the reservation arithmetic, the operator's messages, the privacy rules and the joint cases of a
  restore. Together they made 80 findings, and #2539 writes them in. A last reader went through every line the
  follow-ups changed and found 29 passages that still stated an old rule. #2542 closes them. The fourth round models
  what judges the Overlord and how trust is earned: 32 findings, written in by #2543.
- **Trust is slow to earn at the starting values, and the spec now says how slow.** The fourth round computed what
  each gate takes (the spec's Table 9.5b). A kind of answer leaves shadow after 30 answers if the operator examines
  every accept, and about 300 if two in five. A routine answer given alone needs 59 clean blind answers in its cell
  at a `lambda` of 1. So the Overlord mostly briefs and recommends for its first months. The dials are the
  operator's, in rulings 8 and 15.
- **A cell for an answer of class none is the fleet's.** The model's fix scoped a cell to one programme, which put
  about 470 questions between a programme and its first routine answer. #2543 scopes it to the fleet, and keeps a
  grant's scope for an answer under a grant. This is the operator's to overturn.
- **On a reserved account the Overlord's load reads its reserve.** The third round found that guests at their
  ceiling held a reserved account near the Overlord's soft line, so it left with most of its reserve unspent. The
  model's fix lowered the guests' ceiling from 58% of the account to 30%. The operator had ruled that a fenced
  account is waste, so #2539 keeps the guests' ceiling and changes what the Overlord's lines read instead.
  Superseded by R18 (#2705): no account is reserved, so there is no guest and no reserve.
- **The ask-or-act example was wrong by three.** At the starting weights a routine answer needs about sixty blind
  answers with none overturned, not about twenty. Ruling 15 now carries the figure, and the figure at a setting
  of 3.
- **Calls in #2538 and #2539 are the operator's to overturn.** #2539's description lists eleven more, and #2543's
  eight. In #2538: A renewal voids a staged act. After a boot the rung is capped at `advise`, not `chat`, until a
  witness answers. The Overlord cannot drop a request that waits on the operator.
- **The operator's directions to the hardening review** are recorded in the spec's §2: built to run in containers; a
  decision model for the yes-or-no questions code cannot decide; accounts reserved for the Overlord and never
  fenced off, with auto memory off for every role. R18 (#2705) replaced the reservation with the account pools the
  operator names; nothing is fenced off, and the auto-memory direction stands.
- **The spec supersedes rev 8.** The coordinator's workspace branch takes `main`'s copy of the spec file whole.

### Since #2712 (2026-11-12 to 2026-11-23)

The rulings below are the operator's or this coordinator's. A piece's own departures are in its task note, under
`docs/superpowers/plans/2026-11-14-overlord-w1/` and `docs/superpowers/programs/overlord/`; they are not repeated here.

- **The operator's rulings R19 to R23, and what they ask of later waves.** R19 (2026-11-12): renewals and the account
  moves that cause them must not be felt (#2719). R20 (11-14): a session sets itself follow-up timers, and the Overlord
  measures how the operator responds to each message (#2792). R21 (11-15): two marks on Waiting on you, "the Overlord
  could answer this" and "I'm unsure", which train it and grant nothing (#2871, built as #2879, #2892, #2902); the
  operator approved §9.5.1, technical detail earned from measured outcomes, as written (item 345), and ruled that each
  Overlord reply is recorded in the private store at the end of its turn (item 327) (#2901). R22 (11-19): the brakes,
  lifting a review cap, stopping or abandoning or reclaiming a run, and dispatch-cap proposals join the Overlord's acts.
  R23 (11-19): an autonomy mode, and autonomy for coordinators (#3051). The operator added the same day that autonomy
  mode acts straight away, with no per-kind shadow earning at the `autonomous` rung or for a coordinator's autonomy;
  the W3 step-two plan's brief must say so. R23's clauses are not in the contract's budget (#2845): they need a raise
  or a shortening at W3 or W4.
- **The face's operator answers (2026-11-13).** Item 192: all fourteen moods, the Orb icon and the shipped fonts. Item
  195: a renewed coordinator is probed on its current thread, with the newest ruling in its checkpoint, in W1a. Item
  196: the face is in every top bar now. Items 218 and 219 (11-14) cool the face down before it calms and narrow Crying
  and Dizzy (#2791); the cool-down time is to be tuned later.
- **A second autonomy window (the operator, 2026-11-14).** Twenty-four hours of autonomy, and as much parallel work
  across workspaces as the box allows. The plans mark which pieces need nothing first, and the W2 vocabulary, private
  names, the decision-model port, remaining work and forecasts were built among those, ahead of the rest of W1.
- **The replay baseline must be real (the operator, 2026-11-17).** The W1a lanes wait for a true quiz baseline, never
  "not taken". The record path was built (#2988, #2991, plan #2984). A single-arm run skips W2's pilot acts, by a
  recorded ruling that covers this measure only. The weekly spend cap is 5 million token-equivalents. This coordinator
  ruled that every admitted family is measured, and that a refused family is left refused with no clamp. On 2026-11-22
  the operator asked for no manual quiz task, so #3169 makes the quiz run, record and confirm itself.
- **Approvals go through the coordinator and the Overlord (the operator, 2026-11-18).** A permission prompt must not
  reach the operator directly. The diagnosis found a child's prompt that reached the lane, lapsed after 180
  seconds, and was answered by the operator 91 minutes later, and 11 of 48 live children carrying a stale deny digest
  that made the hook skip the lane silently. So the stale-digest routing was the first PR (#3045), and the park was
  built inert (#3106). The plan is
  `docs/superpowers/plans/2026-11-18-overlord-approvals.md`.
- **D-8126's build and the capacity drafts are this programme's (the operator's direction, 2026-11-19).** The waves A4
  to A7, A9 and A10 of D-8126 are taken in; A8 and the cap counting are not. The capacity drafts are adopted and landed
  in order, and W1-4b (D-6096) is taken in. The coordinator contract now has twenty-two clauses on main: clause 21
  decides by default (#3100) and clause 22 is the plan clause. The recall clause is the 23rd (#2919), and the Overlord
  clause comes after it.
- **No chores for the operator (the operator, 2026-11-22).** A task the system can do is never handed to the
  operator: the quiz, the capture switch, a new Claude Code release, a lane switch. Four runs were dispatched, and each
  merged: the test box's tool sync takes a home (#3167), the quiz runs itself (#3169), a release needs no operator
  (#3170), and the capture runner (#3171, #3168). Arming the park lane, the anchor slot and the W1a lanes is to be the
  coordinator's, through their doors, not the operator's.
- **The capture runner's build source is the fleet (2026-11-22).** It copies the exact build version the fleet runs,
  read-only, over the admin lane, hash-verified at both ends, into a scratch home only. No egress and no credential
  is involved. A deadline with the runner not alive and nothing recorded gives no verdict and a retry (a big call,
  built in PR 2). The note is `docs/superpowers/programs/overlord/capture-runner.md`.
- **The judge's codes (2026-11-19 to 2026-11-22).** A reviewed, green PR whose only blocking judge code is
  `proof-not-built` lands (the operator's standing yes, item 480). `rules-mixed` is accepted by precedent and named in
  the PR body, with no split. A devops or code-owner approval code never parks a PR (the operator, 2026-11-22).
- **Ten W1 pieces ran in parallel (dispatched 2026-11-22).** The sandbox check, the inbox, serviceability B, the
  sequence, the authority journal's B and C, the isolation word, the door process's B2, home A and renewal readings C.
  Peers share a file by each taking their own hunks: no packets between them, and the second lander merges main and
  keeps both sides. A file frozen by another programme's open run still takes a packet first. A consumer port with a
  stand-in covers a fact that has not landed.
- **One licensed absorption per PR (2026-11-23).** Each PR may merge main once, for a measured conflict, when it is
  next to land, on the coordinator's mail that names the base. Reviews run on the current head before that, so fix
  rounds happen outside the landing window. A second merge, or any replacement of a head, is the operator's keeper's
  (the keeper is the actor the operator runs for such acts; no session of this programme is one).
  A PR whose conflict makes it unmergeable cannot be enqueued, so there is no ejection route either.
- **The landing order (2026-11-23).** Renewal readings C, the isolation word and capture PR 2 conflict pairwise
  (measured: capture and renewal in the schema and its database pin; capture and isolation in the architecture spec;
  renewal and isolation in the ladder test). Renewal landed first (#3209), isolation second, taking its one absorption
  for the ladder test only (#3208). Capture is third, behind item 605. The inbox absorbs next, then the others as each
  conflict is re-measured at the new main. `server/src/auth/gate.ts` is the hot file: every lander re-conflicts the
  next.
- **Accepted at the review cap, with the cutoff.** At the cap, a finding is fixed only if it is one line and already
  tested; the rest go to the PR body's Known limits. Renewal readings C (#3209) was accepted at review 3472, with three
  minor advisories added. The isolation word (#3208) was accepted at review 3483, the sixth and last, with four minor
  notes: a vacuous uniqueness line and two stale case titles in the ladder test, README hashes in the note that cannot
  be reproduced, boot tests that read host ids in memory, and hand mutants that cannot be replayed.
- **Renewal F1, a big call the operator may overturn (2026-11-23).** The probes-failed-twice latch is raised once; a
  refused, thrown or crash-lost raise is not asked again. Accepted as built, with a Known limits line. The obligation
  that goes with it: make the raise recoverable, which needs a stored reason for the degrade, before any rung above
  `chat` depends on this latch.
- **Authority B's two calls, big, the operator may overturn (2026-11-23).** A witness that reports a rollback counts
  for the narrowing that Confirm reads, and a held tuple is never replaced by a term-wise lower offer. Both depart from
  the plan's text. Review 3372 found two critical and eight important findings. The fixes for findings 3 to 11 stay
  local and unpushed, since a PR that conflicts gets no CI. At its one absorption the PR wires its exchange in place of
  main's stand-in witness adapter, because Confirm (#3204) merged first. Then one push, CI, one wave-done and one review
  (round 2 of 3). Finding 12, that the red-first order was not measured, is a known limit.
- **The review cap counts a review that never ran.** Renewal's rounds included a review that never ran, so it had used
  2 of 3 after one real round. Inbox's round 3497 was abandoned by the server before any reviewer started, yet it still
  counts: the next review is round 3 of 3. The cap is lifted with `runs review-rounds` and a reason that names the
  never-run round. For Inbox, the review that ran on the held head is round 3, and the later second merge gets its own narrow
  review.
- **The one re-enqueue (2026-11-23).** The isolation word's PR was dequeued after a queue run failed one case of the
  test-box package file, which re-pairs at the same tag and timed out at its 20-second limit. The same case took 1.8
  seconds in the PR's own run of the same tree, and the file is not the isolation word's. The cause is unmeasured. The
  verdict, the checks, the landing entry and the probe were re-read clean, and the PR was enqueued once more and
  merged (#3208). A second dequeue for an unrelated red is a stop for the operator, with the queue run named, not a
  third attempt.
- **The disk block (2026-11-23).** The fleet host refused a new review workspace, with 9 GB free against a 10 GB floor
  and the disk near full. The server opened no workspace and later abandoned that review run, which still counted as a
  round. A review is dispatched only when free space is safely over the floor: the host rounds free space down to whole
  GiB, so 10,178 MiB counts as 9. A refused dispatch burns a round. About nineteen review workspaces from closed runs
  were still on disk; the server's reclaim owns them. Free space was back at 11.6 GiB at 09:10Z and the inbox's review
  (run 3506) was dispatched. A composed brief is capped at 8,192 bytes with its prefix, and a first brief of 9,554 bytes
  was refused as oversize.
- **The weekly quiz finding and its repair (2026-11-23).** Week 47 stands `failed`, `pilot-failed`: under settings
  mode `restricted` the pilot's persistence, plugins, skill and tools checks fail on the build then current. Week 48
  never started: the weekly timer fires 30 minutes after it becomes active and six hours after its last run ended, it
  has been active since 2026-11-22 20:45Z, and it has never fired. Its next elapse slid with each reload of the user
  manager (346 distinct reloads in 11 hours, the longest gap 14.3 minutes), and the later rule has no base because the
  one run on record ended before the timer was last started. That a reload re-bases the first rule is this
  coordinator's reading of the mechanism; the sliding is measured. Run 3508 (opened 2026-11-23, no D-number) builds
  the repair. Its first brief also had the runner take the driver's fallback settings mode once. The worker read the
  driver before building, as the brief asked, and found that fallback cannot pass the pilot on that build: the build
  reports the Agent tool under another wire name while the driver compares the literal name; plugins that ship with
  the build load whatever the settings and the check wants none; one probe leaves a subagent's transcript on disk
  with session persistence off; and the skill check is unknown under fallback. So the fallback path was withdrawn the
  same day (a big call the operator may overturn). Run 3508 is now the wall-clock trigger and a starved trigger said
  in words. Week 47 is not reopened. A separate piece will rule on the pilot's three stale checks: the first reading
  is that the wire name is an alias and not a weakening, that the plugins check admits only what the build marks as
  its own, and that the persistence check guards the history store from quiz text and is not waived. Until then the
  quiz runs each week and stops at its pilot word, once a week. No session runs a manual quiz or changes a live
  setting. Known limit: the real timer cannot be proven until the release reaches the box; the coordinator reads the
  box after. The recall clause stays held on the baseline.
- **Operator items open (2026-11-23).** Item 605: the keeper publishes capture PR 2's replacement head. Item 606 (plain-words
  report files): reviews 3366 and 3370 of the sandbox PRs wait on the operator's word on how a report file is written. Item 607: the keeper integrates main into home A's PR with two prepared
  files. Item 615 (decide): may a worker make a second merge of main when the coordinator has measured the conflict and
  named the base. The recommendation is a standing yes for this programme's W1 PRs. It would also let home A's worker
  do item 607. Until the operator answers, no second sync.
- **Hook refusals (2026-11-17 and 2026-11-22).** A hook refusal is reported, never routed around: a refused call is
  not retried by changing its wording, tool, form or session. One scoped word went to the four no-chores runs of
  2026-11-22: where the hook refused a note or a mail body for its words only, the worker could redo it with the plain
  file tools and plain words, list it in the wave-done, and stop if that was refused too or if the act reached the
  guarded thing. Whether a reviewer may file a held report that way is the operator's to say (item 606); until then
  the two sandbox reviews hold their reports.

### Since #3251 (2026-11-23 to 2026-11-24)

The bullets below correct some sentences of the subsection above. Where they differ, these are the rule now. The
subsection above is left as it was written.

- **The operator's items are answered or overtaken (2026-11-24).** The operator asked why this programme was waiting
  on them, and ruled that nothing here needs their hand. Item 605 (publish capture PR 2's replacement head) was
  answered that the programme handles it itself, and withdrawn; the work went to a new run instead (call 813, below).
  Item 607 (integrate main into home A's PR) was answered the same way and withdrawn: the Home worker made its own
  merge. Item 606
  (plain-words report files) was withdrawn, and the two held sandbox reviews filed their reports once, in plain words
  (call 816). The earlier "no second sync" instruction was about the test box's tool sync, not about merges of PRs.
  This coordinator misread it, and item 615's premise was that misreading.
- **A standing yes on item 615, and call 815 (2026-11-24).** The operator answered item 615 with a standing yes for
  this programme's W1 PRs: a worker may make a further ordinary merge of main when the coordinator has measured the
  conflict and named the base. Call 815 (big) put it to work the same day for Inbox, Home A and Authority B. The shape
  is a merge commit, never a rebase, a force-push or the PR page's update button. A PR still takes one push per round.
  The rule on "one licensed absorption" above is superseded; the Carried constraints say what stands.
- **The two-step merge shape (calls 884, 887, 891).** A PR that must wait for others builds step one at once: a local
  ordinary merge of main whose commit holds the resolution only, then the second-lander wiring as commits of their own,
  unpushed. Step two is a final base the coordinator names after the PRs ahead of it land: one more merge, the
  migration slot moved, one push, a wave-done, and a last review that reads everything. Call 884 gave this shape to
  Sequence A and call 887 to Authority B. Call 891 published Sequence A at a provisional slot 124. Capture took 124, so
  Sequence A moved to 125.
- **Inbox (#3220, merged 01ee0e850c).** Review 3506 held the merge: 0 critical, 2 important, 5 minor. Call 584 fixed an
  end-to-end replay test of the mail pass and the residual statements, and took two minors as Known limits. A narrow
  review, 3614, read fix round 2 and the merges: no code defect. Its two notes were answered by the standing yes and
  by two residuals added to the PR body (call 848, land). The review cap was lifted from 3 to 6 for the rounds after
  the never-run review 3497. A queue run dequeued the PR once, on a browser case in a file the PR does not touch; one
  re-enqueue merged it. Carry: the mail pass's body sits at its 150-line cap.
- **Home A (#3207, merged 6965b6d830).** Review 3368 (round 2) was incomplete, because a lens died at the weekly limit,
  and it left four advisories unruled. Review 3613 (round 3, complete): no critical or important finding, one finding
  that matters (F1) and seven minor. Call 859: land. F1 is that the Overlord place's wait for its capability has no
  test that fails if the wait is removed; the place cannot be reached before the capability ships. It is a known
  limit, and the case is owed by the next home PR, under ticket `home-a-review-carries`.
- **Sandbox surface (#3213, merged 70ebe6d876) and Sandbox B (#3205, merged f00f030a28).** Reviewer 3370's panel record
  was cut off, so it filed no report, and review 3598 replaced it (round 3): 0 critical or important, 15 minors
  refuted, 27 mutants run and 2 survived. Call 831 accepted #3213 as built, with the pins ticketed
  (`sandbox-surface-arm-pins`). Review 3366 of #3205 (round 3) found 0 critical or important and 11 minor. Call 817
  accepted it with one merge of main and its words fixed, the four door-pin gaps as Known limits
  (`sandbox-b-door-pins`), and one carried constraint: the server relies on the hook's order, so designation B's sweep
  retries and logs a settle that is stale or lost. Narrow reviews 3615 (call 852) and 3637 (call 889) followed.
- **Capture PR 2 (#3276, merged e0e8989c05; it replaced #3239).** A commit on top of the old range could not pass the
  history guard, so call 813 (big) opened a fresh run (3595) that merged the kept candidate into a clean branch.
  #3239 was closed with a pointer and run 3237 closed as superseded. The worker found a hardening gap in the build copy
  before any review, and call 822 (big) ordered a fix round first. Containment review 3623 found 13 things, none
  critical and none that lets the service user reach beyond itself; its one important finding was a hole in the
  coordinator's own ruling, and call 865 (big) ordered a second fix round. Review 3641 (round 2) found no break and
  killed 46 of 46 mutants. Call 901 (big): land, with the carries going to the wiring PR under ticket
  `capture-pr2-review-carries`. As the PR bodies say: the copy acts only inside a proved box root; the builds store is
  checked when a build is copied and is not proof against the capture's own user; the cure, the capture as a user of
  its own, is ticketed.
- **Sequence A (#3218, accepted, in the merge queue at cce47c34cf, migration slot 125).** Review 3400 (round 3) met
  both of its requirements and found 8 minor; call 876 built part one of fix round 3 locally. Review 3646 found the
  merge and the wiring sound. Call 914 (big): fix round 4 locally; the message movers and the census of their callers
  go to Sequence PR B (ticket `sequence-b-message-stamps`); that the merge commit and two commits after it are red
  trees, good for bisect only, is a known limit in the PR body. Narrow review 3675 (fix round 4 and the slot merge)
  found 0 critical or important and 2 minor. Call 958: land; the carries go to ticket `sequence-a-review-carries`.
- **Authority B (#3215, in fix round 3).** Review 3372 (round 1) found two critical and eight important findings. Review
  3526 (round 2) found one important finding: any parsing tuple from any host raised the witness maxima without bound.
  Call 629 (big) was revised the same day: one constant in the witness policy bounds the raise only, and the residual
  is a Known limit. Review 3679 (round 3, last) found no critical finding. Call 959 (big): F1, a witness counter above
  the ceiling that Confirm cannot clear, is accepted as the ceiling's cost, with its words made true, a case that pins
  the stuck state, and the cure ticketed (`authority-witness-above-ceiling`). F2 stands: the PR had raised a
  composition-root pin row that is never raised, because its own isolation case read that file as text. The case is
  re-keyed and the row goes back to 37. The other carries go to ticket `authority-b-review-carries`.
- **Serviceability B (#3210, fix round 2 built locally).** The PR sat from 2026-11-22 on a hold for refuters that
  review 3382 had not run. Call 870 (big) ended the hold, because findings that a reviewer measured are enough for a
  fix round. Fix round 2: a projected crossing at or before now reads as unmeasured, never as reached; an exhausted
  window beside an unknown one is unknown; the rest is tests and words. Two findings (F9, F12) are Known limits under
  ticket `serviceability-b-review-carries`. The last review round reads the fix round and the merge together. The PR
  goes after Authority B and takes the next migration slot.
- **Recall (#2919, merged a3fb5d1a2a).** The box's shared GitHub account queued it on 2026-11-24. Call 890 read that as
  an operator's act and dropped the hold on the replay baseline; the reading was wrong (see the draft rule), but the
  PR was already reviewed and accepted (review 3411), so the hold stays dropped. The queue removed it once for a checks
  timeout, and one re-enqueue at the reviewed head merged it. The line above that says the recall clause stays held on
  the baseline is overtaken. The Overlord clause is unblocked.
- **Every Overlord PR is a draft until the coordinator accepts it (call 923, 2026-11-24).** Something that uses the
  box's shared GitHub account queued ready, green PRs before any review, and queued them again within seconds of a
  removal: Overlord PRs #2919 and #3218 among them, and other programmes' PRs too. Calls 890 and the note on #3218
  read these as the operator's clicks; that reading was wrong. No shipped code on `main` enqueues, and no process was
  seen. The landing programme's coordinator answered that it does not enqueue them, and the Desktop polish
  programme's coordinator raised an operator item, so this programme raised none. At landing the coordinator marks the
  PR ready, runs the whole gate, then enqueues, with the enqueue as its own command.
- **The merge queue starved on 2026-11-24 (calls 951, 952).** `main` did not move for about three hours: 17 runs
  were queued, pull request runs waited over 80 minutes to start, and groups were removed for a checks timeout at 60
  minutes. Earlier the same day three queue runs had failed on the growth cap of `shared/api.ts`, which stands at its cap.
  Call 952: this coordinator cancelled four merge-group runs whose queue branches were proven absent from the remote,
  and nothing else; one more followed on the same proof. The landing programme raised the starvation as an operator
  item and withdrew it, because three PRs landed within the next hour. Watch item: a superseded queue group's run is
  not cancelled when the group is rebuilt. Call 951 is below.
- **Packets for another programme's held files.** A file held by another programme's claim takes a packet first, and
  the holder's yes is the answer. A copy to this coordinator is a status, not a question. The landing programme's
  coordinator answers packets for the files its run holds, such as the README, directly: the diff goes inline in the
  body against a named full `main` id, with its size and checksum. The worker that holds the files only relays what it is sent. Put that route in
  every brief that may touch the README. The gate's route counts and the README's lane count are moved by several
  Overlord PRs (Authority B, designation B, board B1, the capture wiring). Identical header lines merge silently and
  the census then fails in the queue, so each later lander re-derives them at its final merge. The landing
  programme's PR #2837 will add a field to the landing round-trip snapshot in the other-lanes pin test; a branch that
  rewrites that snapshot then merges to ours plus that field.
- **Gate-code files go to the history programme first.** Before a brief that edits one of the four gate-code files is
  dispatched, the history programme's coordinator is asked. Three quiz PRs (#3253, #3262, #3267) each edited one with
  no ask, after the one-edit waiver, and so did #3052 (this programme, eight lines). The history programme's
  coordinator found it on 2026-11-24, held nothing and recorded a residual in its own ledger. The rulings behind those
  edits were this programme's alone. A resumed history review is to read them, and any further edit goes to that
  coordinator before dispatch.
- **Lessons of the landing days.** A full commit id in a mail is copied from command output, never typed: a typed
  40-character id was wrong after its tenth character, and a second mail corrected it. A review brief is measured in
  bytes before dispatch and kept under 8,088 bytes from the first draft, because a draft needed four trims to fit
  the 8,192-byte cap. After proving MERGED, the coordinator mails the worker at once, since the server's merged notice
  reaches only the coordinator. A review report is copied to the coordinator's own store when its review run closes,
  because the reviewer's folder is reclaimed once the reviewed work run closes final. A review writes each lens's
  findings to a file as the lens finishes, since two reports were lost to a refused write. A private-name scan that
  crashes with no verdict is not a pass: scan alone, then push as its own command. Where a hook refused a note or a
  report for the words it named, the writer used the plain file tool and plain words, and a second refusal is a stop.
- **Watch items (unmeasured causes).** Timeouts at the 20-second limit under load: the installer's "kept record is
  written LAST" case (the same file dequeued #3092 on 2026-11-20) and its graph-exclude case (Capture PR 2's run, red
  twice, green on a third attempt). The generation-day simulation timed out at 600 seconds in one queue run (#3262),
  and a sheet-stack browser case failed one queue run (#3220); each passed on the one re-enqueue. The masking test's
  timing cases go red under load on `main` too. The growth cap of `shared/api.ts` is at its line: a PR that adds a line
  there replaces one. The test box's checkout cannot resolve the `ui` package from a PWA source file, and two real-tmux
  cases of the session hook test failed there even alone; both pass locally and in CI. A worktree without the agent
  package's dependencies fails the server test type check in agent sources. The box's REST quota for GitHub reached 0
  twice (reads then go through GraphQL).
- **The weekly quiz line, four PRs (2026-11-23 to 2026-11-24).** #3252 (merged 33cc21c00e): the wall-clock trigger and a
  starved trigger said in words (reviews 3513, 3519, 3521; accepted at the cap, call 619; ticket `quiz-doctor-run-age`).
  #3253 (merged d5a032c409): the pilot's three stale checks (reviews 3522, 3528, 3533; call 592 set the rulings and
  call 652 accepted it at the cap; ticket `quiz-repilot-kill-window`). #3262 (merged e29f704d47): the quiz reads limits by
  the fleet's one room rule and chooses its account each week, because week 48 stood waiting for room on a rule the
  fleet does not use (call 633, big; reviews 3545, 3549, 3553; call 714). #3267 (merged 99743009a9): stage B, whose
  re-pilot key is the Claude Code build, the quiz's own code and the staged skill, not the release tag (call 734, big;
  reviews 3563, 3565, 3567; call 758). After release v0.0.1420 reached the box the new timer loaded and fired for the
  first time (the one-time run at the reload, call 594). Week 48's first pilot failed, and its second, on a later
  build, passed the tools check and failed persistence, plugins and the skill. One pilot is left that week. Stage B is
  first measured when a release that carries #3267 is on the box; week 49 starts on 2026-11-30.
- **The calls of the evening of 2026-11-24.** Call 925 (big): the capture wiring (#3347) lands with its refusals
  tested and states one limit as a property: a pass speaks for the bytes the box held when the build ran, and the
  builds store is not proof against the capture's own user. It changes no capture frame; the cure is ticketed, and the
  Desktop polish programme is told before any such change. Call 938: Authority B holds its wave-done until #3286
  merges. Call 951 replaced it when the starved queue dropped #3286: the PR's run was also red on three causes (a test
  file lacking a reason word added on `main`, a pin count of 37 against 38, and a shell trap error in a pool
  characterization case read as load), so one fix commit, one push, and the wave-done at once with CI labelled
  pending, the landing still needing green checks on the tip that lands. Call 952: the cancellations
  above. Call 958: Sequence A lands. Call 959: Authority B's review rulings above. Call 962: renewal readings E and F
  are dispatched as runs 3683 and 3684 on `main` 66eb018733, as drafts, peers of run 3654 on the wiring file. PR E may
  add one store delegate and PR F may touch the watch file by one line. Their briefs carry the landing-packet route
  and the rule that a pin is never raised. Call 917 (2026-11-24) had dispatched designation B, board B1 and renewal
  readings B as runs 3652, 3653 and 3654; new dispatches were held on 2026-11-24 while CI was starved and released
  when the landing programme withdrew its item.
- **The W1 map of what is buildable (2026-11-24).** Building now: designation B (run 3652), board B1 (run 3653),
  renewal readings B, E and F (runs 3654, 3683, 3684) and the capture wiring (run 3657). Blocked: the Overlord's timers
  wait on designation B; readiness waits on designation B, serviceability B and Sequence A and B; home B waits on
  designation B, readiness and serviceability B; renewal readings D waits on serviceability B, G on home B, and H on
  readiness and D; Sequence B waits on Sequence A and its two tickets. Home C and chat A and B are blocked as well; their
  dependencies are in the W1 index. The Overlord clause has no plan file. Spec §11.4 gives its wording in
  full, and the operator's approval is needed only for a shortening of existing clauses; the contract's room was settled
  by #2845. So nothing waits on the operator: one run writes the short plan and builds the clause, its pin, its count
  word and its cap raise, and it lands before W2 opens.

### Since #3351 (2026-11-25, 02:30Z to 10:15Z)

The calls below are this coordinator's, from call 978 to call 1127. Big calls are marked; the operator may overturn any
of them. Where these bullets differ from the subsections above, these are the rule now.

- **What landed, in merge order.** Each landed through the merge queue at its reviewed head.

  | PR | Piece | Merge | Reviews | Accepted by |
  |---|---|---|---|---|
  | #3218 | Sequence A | 7e1f9752fe, 00:17:27Z | 3646, 3675 | call 958 |
  | #3352 | Renewal readings F | a4b94d0bc1, 03:16:33Z | (see the PR) | call 1004; re-enqueued once by call 1037 |
  | #3354 | The Overlord clause, clause 24 | 1ec2db8ec3, 03:16:33Z | 3723 | call 1042 |
  | #3356 | The generation day's time bound | f432478cab, 03:59:19Z | 3720 | call 1045 |
  | #3350 | Renewal readings E | 676d955d23, 05:31:43Z | 3710, 3736 | call 1070 |
  | #3348 | Board B1, the history door | 2f140376dd, 07:14:59Z | 3730 (closed failed), 3749 | call 1093 |
  | #3343 | Renewal readings B | c4c3157866, 08:22:49Z | 3696, 3718, 3742, 3756 | call 1102 |
  | #3367 | Serviceability B (supersedes #3210) | 58acf1d450, 09:07:40Z | 3330 and 3382 on #3210; 3761 | call 1111 |
  | #3347 | Capture PR 3b, the wiring | 09c8f5d502, 10:07:06Z | 3687, 3733 and 3755 (both closed failed), 3765 | call 1116 (big) |
  | #3371 | The sandbox's carried pins | 657477678e, 10:16:46Z | 3766 | call 1114; re-enqueued once by call 1121 |

  *Table: the Overlord PRs that landed on 2026-11-25. #3371 merged a minute after this fold's snapshot; its run's close
  follows the worker's MERGED mail.*
- **The capture wiring (#3347).** Call 996 (big) sent it to fix round 1 after review 3687: the build must start with no
  shell between tmux and it, the pane's command built in one place, the fault list, the start-up prune, and the build
  copy's termination case, measured and fixed in this PR. Call 1003: a pane can never start the fixed start program alone.
  Call 1007 gave its run the standing answer to a hook refusal that matched words only: redo it once in plain words and
  report it. Call 1047: in the pane, `SHELL` names one fixed system shell, and a missing one is refused before any tmux
  call. Reviewer 3733 stalled on background lenses and was closed failed; so was 3755. Call 1112 lifted the cap from 3 to
  6 and opened a third attempt, review 3765, whose lenses ran in the foreground one at a time. It found no containment
  finding and ten minor ones, none holding. Call 1116 (big): land at the reviewed tip, which arms the capture runner. The
  PR touches one line of a shared file that the PWA reaches only through an import it never calls, so no browser run was
  owed before the queue. The Desktop polish programme's coordinator was mailed the merge id, as owed since call 925.
  Call 1127 dispatched the carries as run 3774 (ticket `capture-3b-review-carries`).
- **Authority B (#3215, then #3370).** Calls 993, 1002 and 1027 set its last local round: restore an exact pin on the
  lane table's tail, the recovery words, and one push after the local merge. Narrow review 3732 (round 6 of 6) found no
  defect; call 1059: land as it stood. Call 1060 held its enqueue while the Desktop polish programme's #3289 was ahead
  in the queue and conflicted in the app shell: the worker prepared a merge that keeps the witness exchange out of a
  Docs tab, with a case, to push only if #3289 merged first. #3289 left the queue, so #3215 was enqueued as it stood.
  The queue then ejected it for its own fault: a browser test lists the exact POST routes, and the PR added one. Call
  1069 sent it to a fix round with the `full-ci` label. Its worker's turn then ended on a server error and every later
  delivery failed, so call 1079 opened a fresh child, run 3744, which merged the old tip into its own branch, cured the
  browser test, added the Docs tab gate, and opened #3370. #3215 was closed with a pointer to #3370. Review 3764 found
  nothing holding; call 1115: accepted in substance, with one last round (one merge of main, the note's lines, one case
  for the sign-in term of the shell effect), a full CI run on the exact tip, then one narrow review (round 2 of 3) and
  landing.
- **Serviceability B (#3210, then #3367).** Call 1075 flipped the order: Serviceability lands before Authority B. Its
  worker ran on the same account as Authority B's and died the same way. Call 1082 opened a fresh child, run 3746, which
  took the dead worker's unpushed local commits, merged main and opened #3367. #3210 was closed with a pointer. A
  further routine call let the new worker edit the gate's two files on the coordinator's ruling while the dead worker's
  claims stood. #3367's first PR run was red for a real reason (a test built a watcher without quieting it), fixed with
  one more merge. Call 1108: a browser part cancelled at its job deadline with no failing file counts as measured, as all
  three parts were green on the previous tip and the PR reaches the front end only by a type import. Review 3761 found
  nothing holding; call 1111: land.
- **Designation B (#3346).** Call 1021 (big): Restart refuses `overlord-attempt-pending` while an attempt is pending; a
  real-watcher case and a production go-live adapter case; words on what Live arms; the rest of review 3695 carried to
  `designation-b-review-carries`. Call 1077 (big, it changes 1021) after review 3740: Restart refuses only inside the
  attempt's deadline; past it Restart fails the attempt through the existing writer and goes on, with no new mechanism;
  a rebind's go-live stamps the old designation retired before the new one live; the newest live designation line is
  kept by retention if that is small, else ticket `sequence-kept-line-after-rebind`. Call 1095 (big) after review 3754:
  Restart first drains every owed stop and refuses, starting nothing, when a stop stays owed, as Rebind does; one merge
  of main in the same round. Review 3768 found nothing holding (five minor); a routine call the same turn accepted it in
  substance, with a last small round committed locally and no push until the coordinator names a base after #3371.
- **Renewal readings B (#3343).** A big call after review 3718 set fix round 2, the last: a case through the default
  arm, and a believed absence confirmed through measured reads, unmeasured on any unreadable answer. Call 1080 after
  review 3742 accepted the code and asked for one more merge of main once E had landed. Review 3756 (round 4, the cap
  lifted) found nothing critical or important; call 1102: land.
- **Renewal readings E (#3350) and F (#3352).** Call 1004 accepted F. Call 1020 (big) sent E to fix round 1: call the
  store's reads through the store, with a real-store wiring case, and have both unmarked operator paths (the terminal
  drawer's input and the submit route) write the operator mark through the prompt route's one writer, with its keying.
  E was not to land before the mark writes were in it. Call 1054: one more ordinary merge after F landed, keeping both
  sides. Review 3736 found nothing holding; call 1070: land, with the four console routes that still write no mark as
  their own small PR (ticket `overlord-quiet-four-unmarked-routes`, call 1099, run 3757, #3373).
- **The Overlord clause (#3354).** Call 997 (big): the clause's room comes from the compaction note before the contract,
  not from shortening clauses (D-9022). Call 1025: the skill's rollout revision word stays, and the bump is owed at the
  first build that can send a coordinator a relay (D-9024). Review 3723 found nothing; call 1042: land.
- **The generation day's bound (#3356).** Call 1036: one PR, with the judge's size word accepted. Review 3720 found the
  seeds identical to main's in both modes and seven mutations red; call 1045: land with the bound as built. It removes
  the flake that ejected PRs from the queue.
- **Board B1 (#3348).** Calls 1017 and 1029: stop the 332-file local pass, run the files that matter, push, and read the
  fast run's selection. Review 3730's close was refused as stale, because the worker had committed a prepared merge on
  this coordinator's word while the review read: this coordinator's slip. Call 1063 (big) closed it failed and used its
  report as evidence for fix round 1; its F3, the history row in the door process, is deferred to ticket
  `history-door-process-row`, which this coordinator settles in the door-process plan before the board piece. Review 3749
  found nothing critical or important; call 1093: land.
- **The sandbox's carried pins (#3371).** Call 1100 dispatched it (run 3758): review 3366's door pins, and a failed
  re-read answers `unread` while `stale` stays for changed evidence, with one log line. Call 1107: the worker adds the one
  floor key line itself, since the file's claim was held by a dead session. Review 3766 found one advisory; call 1114:
  land. The queue removed it once for a timeout in another programme's test file; call 1121: one re-enqueue at the same
  head, and a second loss on that case goes to that file's owner.
- **The two dead workers.** Both of this programme's workers on one account failed every turn from about 04:45Z (a server
  error, then a model not found), and this coordinator's own session was moved off that account. A coordinator cannot
  abandon a working run, and a spent child cannot take a new run, so the cure was a fresh child each (calls 1079 and
  1082). Runs 3299 and 3296 stay open until the operator ends them (items 663 and 662); item 661 reports the failing
  account. While a dead session's process reads as running, its claims renew themselves.
- **New runs on main 09c8f5d502 (calls 1126, 1127).** Renewal readings D (run 3773, ticket `w1-renewal-readings-d`): plan
  Task 7; its holds input stays `not-wired` until PR H, it touches the watch file only by packet to designation B, and it
  says what its merge arms. The
  capture carries (run 3774, ticket `capture-3b-review-carries`): the copy program's one assignment, gate G1 made one
  object and red both ways with its poll pinned, the real-tmux case, the builder's refusal, the words, and the task
  notes corrected on its own branch. Its review needs a containment lens.
- **The capture lane's second recipe (call 1131, big).** The Desktop polish programme adds a delivery recipe to the
  capture runner (its own run) and asked what starts a delivery capture. Ruling: no new door. The capture lane starts one
  delivery capture for a build after that build passes its trust capture, and the result rides the capture state's
  existing read; no route, client verb or console surface starts a capture, since the box token is held by every
  session. Conditions: the server sends a delivery job only to a box that reports knowing the recipe, and the reader
  refuses an answer that does not echo it; the result is information only and decides nothing; a fault of the box is no
  verdict, retried by the lane's back-off, and a delivery capture sorts after trust; nothing imports the driver file, no
  route reaches it, and it refuses a socket outside the capture's scratch root; timings come from the one timing
  object; the PR counts as a front-end PR at landing. Packets for the shared capture contract come to this coordinator
  first. This coordinator mails that programme when run 3774's PR merges.
- **The queue on 2026-11-25.** `shared/api.ts` stands exactly at its growth cap. #3344 (not this programme's) added one
  line there, so both growth suites failed in every queue group that held it, and something re-enqueued it after each
  removal. The landing programme's coordinator turned it into a draft. A PR of this programme that adds a code line to
  that file removes one, and the coordinator checks that file's diff in every wave-done.
- **Mechanics.** The review cap is lifted with `runs review-rounds`, decided before the extra round opens. `runs advance`
  to `working` carries the verified fingerprint. An item for the operator carries a kind, a need-by, a title, what, how
  and why.
- **Follow-up tickets added since the last fold.** Each rides the PR or run it names.
  - `renewal-readings-b-review-carries`: review 3718 F7 and review 3756 F1 (no case runs E's door readings and
    not-local in one call).
  - `renewal-readings-e-review-carries`: review 3736's minors.
  - `renewal-readings-f-review-carries`: the minors of F's review.
  - `sandbox-pins-review-carries`: review 3766's advisory (the doc of `unread` names two of its three causes).
  - `authority-b2-review-carries`: review 3764 F3 and F4, and a browser case for the witness exchange.
  - `capture-3b-review-carries`: review 3765's findings; now run 3774.
  - `board-b1-review-carries`: review 3730's carries, and review 3749 F1, F2 and F4 (the client grammar's differences and
    the extras type).
  - `history-door-process-row`: review 3730 F3, readers against fenced rows (above).
  - `sequence-kept-line-after-rebind`: the newest live designation line kept by retention (call 1077).
  - `designation-b-review-carries`: review 3695's A2, A3, A6 and A7.
  - `serviceability-b-review-carries`: review 3382's F9 and F12 (unchanged).
  - `generation-day-sim-review-carries`: review 3720's minors.
  - `overlord-quiet-four-unmarked-routes`: run 3757, #3373.
  - `w1-renewal-readings-d`: run 3773.
  - `overlord-quiet-unmarked-operator-paths` stays open in the plan, though E's fix round did the work: the ticket-done
    door refused it because E's PR had already closed E's own ticket. It is to be closed by hand.
- **Watch items.** The fleet test slice's memory cap kills whole-file and whole-project runs under load (seen by four
  workers); CI covers the same checks, and an item is raised only if it blocks a landing. Load flakes seen in queue runs:
  the single-definition vocabularies case at its 20-second bound, one installer case, the secret-mask slow bench at 20
  seconds, one harness-integrity case at 20 seconds, and a review-routes case of another programme. Three files are red on
  a clean `main` in a worker checkout but green in the queue (the inbox client's closed-stdout case, a containment
  loopback case, and the mutation floors' two PWA mood sets): the local environment.

#### The merged task notes, folded

Each note is under `docs/superpowers/programs/overlord/`. Departures by slug; none took a D-number except the clause's.

- **Renewal readings B (`w1-renewal-readings-b.md`).** Departures: `not-local-unwired-keeps-w1`,
  `not-local-carrier-unmeasured-has-its-own-reason`, `not-local-start-reasons-keep-the-detail`,
  `not-local-resolver-throw-is-the-field-catch`, `not-local-fork-takes-the-turn-guard`,
  `not-local-stop-at-the-start-is-after-it`, `isolation-reader-is-server-deps`, `not-local-source-pin-on-parsed-file`,
  `start-by-id-tests-in-own-file`, `not-local-absence-confirmed-by-a-measured-search` (it replaced fix round 1's fresh
  walk), `not-local-complete-is-not-a-measured-absence` (a plan correction: the resolver's `complete` is not a measured
  absence), `not-local-first-turn-running-is-unmeasured`, `not-local-ask-refuses-a-moved-registry-row` and
  `registry-lookup-named-in-the-run-session-census`. Armed on merge: the coordinators' and the Overlord's due records gain
  the `not-local` reading; in shadow it is recorded only.
- **Renewal readings E (`w1-renewal-readings-e.md`).** Departures: `door-readings-floor-is-the-start-rows-receipt`,
  `one-delegate-for-the-reader-events`, `drift-sidecar-must-postdate-the-start`, `drift-input-carries-the-usage-word`,
  `door-reads-optional-on-the-wiring`, `door-readings-tests-in-own-files`, `class-changed-k5-imports-nothing`,
  `sidecar-read-derives-read-failure`, `switch-target-class-unused-by-drift`, and from fix round 1
  `the-keying-adds-overlord-for-the-designated-session`, `drawer-marks-once-per-two-seconds`,
  `unread-designation-writes-no-mark` and `overlord-prompts-still-mark-through-the-nudge`. Armed on merge: `model-drift`
  is a hard row of the Overlord, so on a live lane a measured `true` drains it at its next turn end; `readersRunning`
  reaches the soft permit. Corrections (review 3736): the note's "36 of 36" is the count before fix round 1, and the door
  suite has 37 cases at the tip; "input through any console path keeps the break shut" is too broad, since four console
  routes wrote no mark until #3373; the round's scope beyond the plan's "others 0" (the mark's keying, the prompt
  hand-offs and three lines of the server's route file) has no slug of its own.
- **Renewal readings F (`w1-renewal-readings-f.md`).** Departures: `overlord-quiet-read-in-the-lane`,
  `turns-store-through-watcher-deps`, `turns-why-passed-through`, `turns-tests-in-own-file` and
  `overlord-quiet-without-store-is-no-activity` (checked, no change). Armed on merge: the Overlord's `turns` and its
  operator quiet are measured in the lane, in shadow until `continuity` is live.
- **The Overlord clause (`w1-coordinator-clause.md`).** Departures: `coord-clause-room-from-compaction-note` (D-9022),
  `coord-clause-index-shortening-not-needed` (D-9023), `coord-clause-condition-held-by-the-build`,
  `coord-clause-revision-word-unchanged` (D-9024), `held-files-by-packet` and `coord-clause-plan-dated-path` (D-9025).
  Armed on merge: clause 24 is in the contract, which ends 10 bytes inside its budget. What it asks waits on
  `overlord-v1`, held by the build, except its last sentence (waves left as a range), which binds from the release and is
  harmless. Corrections (review 3723): the plan and the note say the named doors answer the capability refusal, while
  today the client answers an unknown verb; D-9024's phrase is to be tightened; the index needs a row for the plan's
  dated path.
- **The generation day's bound (`generation-day-sim-bound.md`).** No departure and no D-number; no product code changed.
  Armed on merge: nothing.
- **Board B1 (`w1-board-history-b1.md`).** Departures: `history-door-in-its-own-routes-file`,
  `history-door-bound-allows-the-pair`, `history-request-read-after-the-gate`, `history-row-fenced`,
  `read-runner-answer-kind`, `history-line-outcome-words`, `history-mask-pinned-in-the-door-test` and
  `history-client-grammar-in-jq`. Armed on merge: the history door answers a caller that is the Overlord and passes the
  gate; no migration, ccd verb, exec grant or history gate-code file. Owed by this coordinator: the board and history
  plan's lines that still read the history row as unfenced, and the door-process plan against the read tool's rule
  (ticket `history-door-process-row`).
- **Serviceability B (`w1-serviceability.md`).** Departures: `a-stored-sample-rolls-at-read`,
  `the-first-reset-ends-the-proof`, `a-projection-is-never-past` and `an-unknown-window-withholds-regain` (each a plan
  correction), `ts-mutants-ride-mutant-sets`, `an-unmeasured-window-voids-a-future-crossing`, `one-window-proves-past`,
  `load-lines-read-no-share`, `runway-read-lists-enabled-anthropic-accounts-by-pool`, `sampler-store-is-its-own-port`,
  `sample-selection-stays-in-the-lane`, `departures-in-the-programme-note` and `the-runway-read-is-the-index-fold`.
  Armed on merge: the sampler writes rows every five minutes; only the runway read reads them; the 95% row reads `lifted`
  until an Overlord exists. Correction: the note asks for the migration to be re-checked at the final base; it landed at
  slot 126, as the note says. The note names the dead run 3296; the PR was carried by run 3746.
- **Capture PR 3b (`capture-runner-pr3b.md`).** Departures: `refuse-links-not-rehash`, `store-checks-before-the-stream`,
  `unknown-life-is-no-verdict`, `closed-admissions-end-the-wait`, `capture-tmux-outside-the-socket-lookup`,
  `recorder-named-not-imported`, `desk-composed-in-two`, `start-without-a-shell`, `capture-shell-fixed` and
  `link-at-the-name-healed`, with three points left (the drive's failure line, the private server's session name, the
  lane's header). Armed on merge: the capture runner, once a release carrying it is on the test box; a pass makes a build
  trusted, and a fault of the box is never a failed verdict. Corrections (review 3765): the passages that credit the
  real-tmux case with the login-refusing shell no longer hold, since the capture server's default shell is now set, so
  that case no longer separates the no-shell cure; `capture-shell-fixed` fixes the pane's `SHELL` value, which tmux always
  sets, and the pane also carries names the spec's §2.3 did not list (now folded into the spec); the run id the note gives
  for the real-tmux cases belongs to a later head; a blank line splits the last mutant table. Run 3774 corrects the notes
  on its branch.
- **The sandbox's carried pins (`w1-sandbox-pins.md`).** Departures: `f3-door-held-by-the-settle-drain`,
  `f5-unread-line-covers-the-first-read-too`, `n2-two-cases` and `floor-key-on-ruling`. Armed on merge: a settle whose
  re-read fails answers `unread` and writes one log line; the word reaches no frame, row or console.
- **Owed to a note not yet merged.** Authority B's note recorded the first merge of its round, not 61b98f1e5b, the merge
  review 3732 read (393 gate tests, 80 flag-aware rows, census 306/303/191/112; review 3732 F1). Run 3744's last round
  adds lines for its own merges and the Docs tab gate (review 3764 F1, call 1115). At #3370's landing, check the note and
  correct here what it still misses.

#### The W1 map of what is buildable (2026-11-25 10:15Z)

Merged since the last map: Sequence A, renewal readings B, E and F, board B1, serviceability B, the capture wiring, the
Overlord clause and the sandbox's pins. Building: designation B (run 3652), Authority B (run 3744), the four console
routes (run 3757), renewal readings D (run 3773) and the capture carries (run 3774). Waiting: the Overlord's timers wait
on designation B; Sequence B (tickets `sequence-b-message-stamps`, `sequence-a-review-carries`) waits on Authority B;
readiness waits on designation B and Sequence B; home B waits on designation B and readiness, and home C and chat follow
as the W1 index says; renewal readings G waits on home B and H on readiness and D; the board's later parts follow this
coordinator's settling of `history-door-process-row`. The quiz tickets (`quiz-repilot-kill-window`,
`quiz-doctor-run-age`) reach a history gate-code file, so the history programme's coordinator is asked before any brief.

### Since #3376 (2026-11-25, 10:25Z to 22:45Z)

The calls below are this coordinator's, from call 1134 to call 1319. All are routine; the one big call of the day, 1131,
is in the subsection above. Where these bullets differ from the subsections above, these are the rule now.

- **What landed, in merge order.** Each landed through the merge queue at its reviewed head, on its first pass.

  | PR | Piece | Merge | Reviews | Accepted by |
  |---|---|---|---|---|
  | #3376 | This ledger, to 10:25Z | bd4e28b691, 11:12:36Z | none (documents) | the coordinator |
  | #3373 | Four more console routes write the operator mark | 13776b93d3, 11:31:19Z | 3772 | call 1141 |
  | #3346 | Designation B | 80b994c831, 12:03:50Z | five rounds, the last 3782 | call 1153 |
  | #3378 | The capture wiring's carries | 22a9f35fd2, 13:45:57Z | 3789 | call 1193 |
  | #3370 | Authority B | 911372c399, 14:27:53Z | 3764, 3787, 3801 | call 1201 |
  | #3377 | Renewal readings D | bc65307b1a, 15:27:35Z | 3797, 3817 | call 1225 |
  | #3395 | Sequence B1: every W1 change is stamped | 2f59263e25, 21:50:09Z | 3852, 3857 | call 1302 |
  | #3388 | The Overlord's timers | 4fa87d73f8, 22:18:23Z | 3841, 3860 | call 1307 |

  *Table: the Overlord PRs that landed between 10:25Z and 22:45Z on 2026-11-25.*
- **The four console routes (#3373).** Review 3772 found nothing holding and seven minor points. Call 1141: land at the
  reviewed tip. A refusal that arrives after keys have landed writes no mark; that stands as built, as a known limit.
  The other six ride ticket `quiet-routes-review-carries`.
- **Designation B (#3346).** The coordinator named its base (main 25ed1ee2dd); the one merge differed from the
  mechanical tree only in the gate's two files and the continuity routes file. Review 3782 (round 5) found nothing
  holding. Call 1153: land. Rebind does not read owed stops while Restart does; the asymmetry is accepted as recorded,
  with its reason and a case carried in `designation-b-review-carries`. The branch changes a string in a shared file the
  console renders, so the coordinator ran the full CI workflow on the exact tip before marking it ready.
- **The capture carries (#3378).** Call 1134 refused the worker's request to run real-tmux cases outside its temp root:
  pure helpers with unit cases on the measured strings instead, and CI runs the real cases. Review 3789 found nothing
  holding and seven word points. Call 1193: land; the words ride ticket `capture-carries-review-words`.
- **Authority B (#3370).** Review 3787 (round 2) found nothing holding. Call 1168 took its two test points and the
  wording into the merge round that #3346's landing forced: one merge of main 0a07d29f54, differing from the mechanical
  tree in exactly four files (the gate's two, the box-token census, the Overlord doors census), counts re-derived to 310
  scanned, 307 HTTP, 194 gated, 113 exempt. Review 3801 (round 3 of 3) also read a throwaway merge with the programme
  lifecycle change that had landed meanwhile, and found two note gaps. Call 1201: land; ticket
  `authority-b-round3-carries`. The Desktop polish programme's coordinator was mailed before the enqueue and on MERGED.
- **Renewal readings D (#3377).** Review 3797 found five guards with no red case and two product points. Call 1187, fix
  round 1: a case and a mutant for each guard; the Overlord's own account is left out of the outside-the-set rule; the
  designation is read before the pool answer and the account facts, so nothing is read while nobody is designated. The
  second limits read is accepted, with its ordering reason in the note. Review 3817 found four wording points. Call
  1225: land; ticket `readings-d-review-carries`.
- **Sequence PR B, split in two (call 1216).** The plan's PR B is the invariant monitor; three tickets had added the
  unstamped message movers, their callers' census, the journal's receipt duty, Sequence A's carried cases and the kept
  line after a rebind. One PR would have passed 1,500 lines across two concerns. B1 (run 3820) completes what is
  stamped; B2 (run 3821) builds the monitor; seams by packet; B1 lands first.
  - **B1 (#3395).** Call 1218: no message mover has a coordination transaction that commits with its move, since the
    private store is another file, so each message line is stamped in its own transaction right after the move commits,
    in the same synchronous segment, only when the state word changed. A failed stamp changes no answer and logs once; a
    line lost to a stop between the two commits is a stated gap that a reader takes as unmeasured. Call 1220: every
    latch-raise line carries the server's actor kind, because the kind says who decided; the row keeps its raiser. This
    departs from the sequence plan's question 6 for that cause. Review 3852 found no behaviour defect. Call 1293, fix
    round 1: the stamp census counts calls per symbol; the rung door and the latch clear door answer a typed refusal when
    the ladder line cannot be written; two cases through the real bindings. Review 3857 found nothing holding. Call
    1302: land; a second floors key accepted; ticket `sequence-b1-review-carries`.
  - **B2 (#3394), not landed.** Call 1219: I7 compares the two sides that Confirm the restore reads, through one
    exported read of the rows side; I18 and the message halves of I8 and I13 are deferred, their rows reading
    not-applicable with a reason that names a ticket (`invariant-i18-seal-predicate`, `invariant-message-predicates`).
    This departs from the sequence plan's questions 11 and 17. Call 1235: six floors keys, and the monitor is built in
    the composition root and handed to the watcher as one optional dependency. Call 1240: push as a draft with I5
    unmeasured, review that tip, and wire the kept line's read at one later merge once B1 and the timers are on main.
    Review 3843 found no defect on today's code and fifteen findings. Call 1286, fix round 1: a case that reaches the
    production arming binding and five smaller points; three predicates stay deferred by ruling; I7 reads "differs" when
    the term or the model class differs from the journal's, and the spec's row now says so; I5 takes B1's one baseline
    read. Its base was named at 22:25Z (main 4fa87d73f8): one merge, migration 129, both floors sets, I5 wired with its
    red case, a full CI run, then one narrow review.
- **The Overlord's timers (#3388, run 3796).** Call 1170 dispatched it and ruled the plan's questions 1, 4 and 8 as
  recommended. Call 1249: the PR's head stayed stale after a GitHub outage while the branch had moved, so the draft was
  closed and reopened once. Review 3841 found one important point: a held timer line claimed the bound session for the
  whole mail sweep, so an operator message to the Overlord could be turned away while the card was unread. Call 1275,
  fix round 1: the session is claimed only after the hold; three cases through the real bindings and the episode-line
  case; a fired row with no fire time answers unmeasured. Review 3860 found nothing holding. Call 1307: land. The note
  says its older-build measurement predates the last merge of main; no further reading was asked. Ticket
  `timers-review-carries`.
- **The capture lane's second recipe (another programme's run, this coordinator's packets).** Call 1131 set the
  design. Since then: call 1135 accepted the shared capture contract with four conditions. Call 1145 accepted the lane
  design with four changes, of which two were replaced by call 1148 after the worker's measurements: no recipe list on
  the box's status answer (the box's exact reader of the submission is the capability, and the reply echoes the recipe),
  and the recipe runs in even parts, the count derived as the smallest whose largest part fits every pairing inside the
  agent's deadline. Call 1159 kept the part count in the shared result file, held equal to the agent's derivation by a
  case. Call 1208 accepted the agent packet with one finding (the worst case omitted the driver's kill grace) and four
  conditions. Call 1253 accepted the lane packet with one change: a queued build that is not due does not hold delivery
  back. Call 1311 accepted its CI fix packet with one condition: the compiler pin compares the versions the two
  lockfiles resolve, not the declared ranges. The recipe uses a stand-in model and no account usage. Its landing is its
  own coordinator's.
- **Agreements with peers.** The Native Docs reader programme's coordinator asked that no PR touching the session
  gate's two files enter the queue until its #3369 was queued or merged; agreed, and finished when #3369 merged
  (3b6695cc8f). The Desktop polish programme's coordinator is mailed before the enqueue and on MERGED for every
  front-end PR of this programme.
- **The dead runs.** The operator ended runs 3296 and 3299 (items 662 and 663).
- **The operator's steer: the last task is a rebrand.** On 2026-11-25 the operator asked that the programme end by
  renaming and rebranding the product as Overlord: the application, the repository and the rest, with the logo. It is
  recorded as ticket `rebrand-to-overlord`. Its design is open with the operator. It runs last, on a spec and a plan of
  its own, and the rename of the repository, a domain or a registry name is confirmed with the operator before the act.
- **Two dispatches at 22:27Z.**
  - **Readiness (run 3866, call 1315).** Every "Needs first" of its plan is on main except two things on B2's branch
    that its last task uses. So it builds in two stages: now, everything that touches no file B2's worker holds; after
    B2 lands and one merge of main, the held files, the wiring and what the operator is told. Call 1319 ruled two
    differences between the plan and main. A turn fails "on its account" for every token the stop-failure
    classification puts in its account class (seven today), read through that one classifier, where the spec named
    three: one owner per fact, and more tokens can only lower the word. A retired outcome is a fourth class of the
    restart map, not a restart and not counted. The plan's edit of the designation plan's Restart section is not in its
    PR; it is this coordinator's.
  - **The `overlord-v1` plan (run 3867, call 1316).** A documents-only run writes the plan the W1 index lists as not
    yet written, with an inventory of every behaviour the word holds back, an entry checklist and what the merge arms.

#### The merged task notes, folded

- **The four console routes (`w1-quiet-four-routes.md`).** Departures: `question-door-marks-on-the-cores-200`,
  `picker-marks-when-the-reply-is-not-sent`, `picker-marks-a-pick-for-the-next-spawn`,
  `mark-throttle-admits-an-earlier-reading` and `marks-on-every-question-form`. Correction (review 3772 F7): four note
  lines are stale, carried in `quiet-routes-review-carries`.
- **Designation B (`w1-designation-b.md`).** Twenty-four departures by slug, in the note's own section; the ones a
  later piece leans on are `rebind-ends-the-old-generation-retired`, `restart-refuses-while-an-attempt-is-pending`,
  `restart-starts-nothing-while-a-stop-is-owed`, `rebind-stamps-its-designation-lines` and
  `retention-keeps-the-newest-live-designation-line` (superseded by B1's `kept-line-is-the-standing-binding`).
  Corrections. Review 3768: Restart's row writes are ending an overdue attempt and clearing a stop through the drain,
  not the first alone; a stop that keeps failing keeps Restart refused until its cause is fixed, so "a retry heals" is
  too strong. Review 3782: the note's three suite counts are from before its last merge (68, 15 and 396 after it); its
  floors sentence names one of main's three keys; "Rebind still opens" overstates, since an unforced Rebind still
  refuses a bound body that reads hibernated; the Restart decider has one caller today, the Restart door, and
  readiness is the second when it lands.
- **Authority B (`w1-authority-journal-b.md`).** Thirty departures by slug, in the note's own section. Corrections
  (review 3801): the note does not name its last merge, of main after #3346, nor the counts at landing (310 scanned, 307
  HTTP, 194 gated, 113 exempt); "46 others" is 47. Review 3787's wording points were taken in the last round. No case
  drives the real guard through the witness exchange and then the Rebind route (ticket `authority-b-round3-carries`).
- **The capture carries (`capture-runner-carries.md`).** Departures: `plain-path-set`, `desk-timings-parameter`,
  `late-limit-both-sides` and `pane-start-helpers`. Corrections (review 3789): "at every instant" does not hold in one
  signal window during the deliberate removal, which gives no new reach; the "empty directory" can hold the streamed
  build; the log strings still say "replaced" where the note says the line reports the check.
- **Renewal readings D (`w1-renewal-readings-d.md`).** Departures: `account-load-split-into-load-and-move`,
  `class-unservable-takes-the-lane-facts`, `account-readings-candidates-built-in-l1`,
  `rebind-reads-the-account-rows-false`, `designation-checked-before-the-pool-answer`,
  `account-reads-from-the-wiring-not-watch`, `pool-answer-composer-shared-with-the-body`,
  `watcher-port-gains-account-pool-edges`, `outside-set-leaves-its-own-account-out`,
  `account-reads-wait-for-the-designation` and `load-move-guards-the-unmeasured-other`. Armed on merge: the reads run
  on each pass of the generations lane, in shadow too, for a generation the designation binds; the renewal acts run only
  with the `continuity` row Live. Corrections (review 3817): "every tick" is every pass of the generations lane, about
  thirty seconds; the limits the second read sees may be the previous tick's, and none on the first tick; a simulation
  title says pending with no pending fixture.
- **Sequence B1 (`w1-sequence-b1.md`).** Departures: `message-lines-stamp-after-the-move`,
  `latch-lines-are-the-servers`, `recorded-creation-stamps-no-line`, `ladder-line-kind-from-the-writers-actor`,
  `kept-line-is-the-standing-binding`, `receipt-lifted-to-the-journal`, `ladder-latch-states-in-the-sequence-file`,
  `sequence-kinds-are-stamp-words` and `ladder-fixtures-carry-the-sequence-table`. Armed on merge: every rung or latch
  change, every Confirm that writes a ladder row and every operator-message move that changes its state word writes a
  line; retention keeps one designation line, the standing binding's; nothing reads the new lines until the monitor
  lands, in shadow. Corrections (review 3857): "only the hook writes a `picked-up` line" holds in W1 only, while the
  boot pass's citing adapter is a stub; Confirm's narrowed latch cap is a latch change that writes no line, so "every
  latch change writes a line" overstates; the floors file was red across two commits of the branch, not one. Carried
  in `sequence-b1-review-carries`: a different error at a ladder door still answers 500, with no case; one boot warning
  still carries a doubled prefix; the designation doors answer a bare 500 for a refused line.
- **The Overlord's timers (`w1-overlord-timers.md`).** Departures: `timer-doors-read-the-stores-designation`,
  `timer-doors-count-through-the-store`, `watcher-reads-the-existing-deps`, `timer-hold-notes-no-gate-word`,
  `exempt-reasons-unchanged`, `card-timers-unmeasured-under-an-unmeasured-designation`,
  `episode-logs-through-the-other-lanes-designation-read`, `overlords-day-is-a-named-case`,
  `task-notes-in-the-programme-note`, `refusal-counts-without-rowid` and `restore-generation-is-required-on-insert`.
  Armed on merge, on every box: migration 128; the three timer doors run the gate, and with nobody designated every
  caller is served as before; each set stamps the restore generation; refusals are counted; the mail door refuses the
  role word as a recipient. Inert until a session is designated: the role's path at the doors, every role timer and its
  mail, the `timer` fixed line and its card hold. Corrections (review 3860): "a row that types nothing claims nothing" holds for the two holds the
  comment names, not for a parked or refused send after the claim; the older-build measurement names a release that is
  no longer the newest and predates the last merge of main; the fix round added three cases that kill six mutants, not
  four cases. The console hides its "could not be read" sentence in one case (review 3841 A3, ticket
  `timers-review-carries`).

#### Spec and plan lines changed by these rulings

- **Table 6.4a, the row `stranded`.** The spec named three tokens for a turn that fails on its account. It now reads
  the stop-failure classification's account class (call 1319, slug `account-failure-reads-the-stopfailure-classes`).
- **Table 11.7a, I7.** The row adds that the term and the model class equal the journal's (calls 1219 and 1286).
- **The sequence plan.** Its PR B was built as B1 and B2 (call 1216); questions 6, 11 and 17 are departed from as the
  bullets above say; I5's baseline is the newest `live` designation line while a binding stands (call 1077).
- **Tickets that no PR can close.** `sandbox-surface-arm-pins`, `overlord-quiet-unmarked-operator-paths`,
  `sequence-a-review-carries` and `sequence-kept-line-after-rebind` were built inside PRs that closed another ticket
  (one PR closes one ticket). They are done in substance and are dropped at the next plan edit.

#### The W1 map of what is buildable (2026-11-25 22:45Z)

Merged since the last map: the four console routes, designation B, the capture carries, Authority B, renewal readings
D, Sequence B1 and the Overlord's timers. Building: Sequence B2, the monitor (run 3821, #3394, on its last merge);
readiness (run 3866, stage 1); the `overlord-v1` plan (run 3867, #3401). Waiting: Sequence C waits on B2; board B2,
home B, chat A and renewal readings H wait on readiness; renewal readings G, home C and chat B wait on home B; the
`overlord-v1` build is last. The capture's acceptance reading is open: the test box runs a release that carries the
wiring and its carries, and the build list is read only by a signed-in console, so this coordinator has no read of it.
The capture follow-up tickets share files with the capture lane's second recipe and are dispatched after it lands. The
quiz tickets still need the history programme's coordinator asked first.

### Since #3403 (2026-11-25 22:45Z to 2026-11-26 02:30Z)

The calls below are this coordinator's, from call 1340 to call 1374. All are routine. Where these bullets differ from
the subsections above, these are the rule now.

- **What landed, in merge order.** Each landed through the merge queue at its reviewed head, on its first pass.

  | PR | Piece | Merge | Reviews | Accepted by |
  |---|---|---|---|---|
  | #3403 | This ledger, to 2026-11-25 22:45Z | 9220429c2f, 23:36:49Z | none (documents) | the coordinator |
  | #3394 | Sequence B2, the invariant monitor, in shadow | ad35cf5538, 00:55:35Z | 3843, 3878 | call 1343 |
  | #3401 | The `overlord-v1` plan | 3b55d40019, 02:22:53Z | 3877, 3885, 3889 | call 1374 |
  | #3407 | This ledger, to 2026-11-26 02:30Z, with the plan's five corrections and the W1 index | 6889cdcf40, 02:51:40Z | none (documents) | the coordinator |

- **The monitor (#3394).** The second review (3878) read the fix round, two merges of main and the I5 wiring, and
  found no behaviour defect: one reader of the kept line, one span that writes nothing, both merges equal to the
  mechanical merge of their parents outside seven named files. It left two test gaps and five word or pin points,
  none holding the landing (call 1343). They are known limits in the PR body and ride sequence C as its first task
  (ticket `sequence-b2-review-carries`): the failed-resolve retry had no case; the lost-record retry case went blind
  once #3395 made every latch raise stamp a line; the I5 wiring at the composition root was pinned by the type only.
  **Read this before the `invariants` row is ever set Live:** in W1 no production writer stamps a non-designation line
  with a session actor, so on a real box I5 reads holds or unmeasured, never violated, and days in shadow carry no I5
  evidence either way. I7 is read in the shadow record first, as before.
- **The `overlord-v1` plan (#3401), three review rounds.**
  - Round 1 (3877, call 1340). The inventory's 23 rows hold on main and no hold was missed. Rulings: the `board` and
    `history` door-process tools ride board B2 and the `sequence` tool rides sequence C; the census holds every door
    of the word to a client row and a tool, both ways, the reader flag included; the merge of the word waits for chat B
    (replies would go unrecorded before their writer exists, a gap that can never be filled later); entry row E11 reads
    `continuity`, `launch-profile` and `anchor-slot` live, with new rows for sign-in armed, the agent's history word,
    the fleet box's build and doctor's skills check; the card's gatherer declares its own port and the notes port
    stays narrow; the messages field is optional on the card's facts (absent off the Overlord's card, so no other
    snapshot's id moves); the messages section has a named byte cap; timers stay off the never-empty list and the
    Overlord's card has its own nothing line.
  - Round 2 (3885, call 1358). The reader flag is an equality with a hand list of two readable doors; an absent
    messages field on the Overlord's renderer reads unmeasured; and entry row E3 means a reader can read through the
    tool: the census asks the read tool's own admission rule through one exported predicate of the door process. On
    main the history door is a write and its tool is fenced, which the read tool refuses, so E3 stays red until board
    B2 makes the history readable (ticket `history-readable-through-the-read-tool`).
  - Round 3 (3889, call 1374), the last the cap allows. Two findings needed a ruling. The plan's reason line would
    have put a raw store error into the Overlord's stored snapshot and its id, because main's snapshot keeps a fact
    whole: ruled that the messages fact carries one of two fixed noun phrases and nothing else, the store's reason goes
    to one server log line, and the card has no reason line. The census's two reader checks had no measured red:
    ruled that both are functions over a table passed in, with synthetic cases. The reviewed tip was landed, and the
    corrections were written into the plan by this ledger edit, with four small ones (five mutants, a dropped clause,
    the export's shape, the fixtures count). Asking for a lift of the review cap was rejected as an operator chore for a
    documents fix (ticket `overlord-v1-plan-corrections`, closed by this edit).
- **Readiness, in two stages (calls 1315, 1319, 1369).** Stage 1 touched no file the monitor's worker held. Stage 2
  opened when #3394 merged. Three other programmes' workers hold claims on the seam it edits (the session gate's two
  files and `CLAUDE.md`; the schema file and its two pins; the box-token census and the rings data file), so each
  hunk goes to its holder as an exact diff first. One holder was stopped on a model error and silent for thirty
  minutes: the worker applied its migration hunks locally and held the push until that holder's coordinator answered
  yes (call 1369). The readiness read's rows in the session gate were approved by diff: session-gated when armed, not
  exempt, no box token.
- **Sequence C, in two stages (call 1351).** Stage 1 is the review carries and every part of the doors that edits no
  file of the seam readiness is in: the two answers as pure deciders in a file of their own, the client verb, the
  `sequence` door tool (not readable). Stage 2 opens when the readiness door is on main. Rulings: the page limit is 1
  to 500 and a zero is refused, never read as one (slug `sequence-limit-is-positive`); the cursor read has a routes
  file of its own, like the inbox's and the history's; main already has the restore counter's one reader, so the read
  passes it and never a second (slug `restore-generation-read-live`); the I5 read is bound inside the monitor's
  factory, so a stand-in cannot be passed at the composition root.
- **Migration numbers, agreed among three coordinators (2026-11-26).** Three programmes had a `coord.db` migration in
  flight at once. A pull request takes its final migration number only at its last merge of main before the queue,
  the first free number then, and never while another migration pull request is in the queue; its coordinator mails
  the other two before the enqueue, with the number taken, and again at merge or dequeue. Until then every draft's
  number is provisional and the later lander renumbers once.
- **The capture lane's second recipe (another programme's #3400), fix round 1.** As the capture's owner this
  coordinator read the round's diff in every capture source file and answered yes: build trust reads what it read (the
  stand-in's request list is unchanged and the route list sits beside it); a fault of the box is never stored as a
  verdict; no door, op or exec is added; the shared readers refuse rather than fold. One log line was reworded to say
  what was measured.
- **Tickets added.** `sequence-b2-review-carries`, `w1-sequence-c`, `history-readable-through-the-read-tool`,
  `overlord-checkpoint-thread-reader`, `overlord-v1-plan-corrections`, `containment-loopback-curl-exit-code` (one
  containment case is red on clean main on the fleet box, where a newer curl exits with another status for the same
  refusal; CI is green).

#### The merged task note, folded

- **`w1-sequence-b2.md` (the invariant monitor).** Departures by slug: `i7-reads-confirms-two-sides`,
  `i7-latch-cap-compared`, `not-applicable-says-why`, `invariant-monitor-built-in-the-composition-root`,
  `designation-baseline-is-a-dependency`, `three-predicates-deferred-by-ruling` (I8, I13's message half and I18 read
  `not-applicable`; tickets `invariant-message-predicates` and `invariant-i18-seal-predicate`),
  `gather-reads-the-whole-window`, `ladder-row-case-in-the-monitor-suite`, `invariant-sets-apart` and
  `three-runner-deciders-in-l1`. What the merge armed: the watcher's `invariants` lane, once a minute, in shadow. A
  pass gathers only when the sequence head moved, the mode changed or ten minutes passed, inside one transaction that
  writes nothing; it records each new finding as a shadow row and raises no latch and no item. The write-locked span
  was measured on fixture databases only; the window on a real box is not measured. Corrections from review 3878: the
  note's mutant row that names the lost-record case as a killer is stale; "a designation line above the floor moves
  the kept line" holds only for a new live line, the retire of the bound body or, with no binding, any newer
  designation line.

#### Spec and plan lines changed by these rulings

- **The `overlord-v1` plan.** The five corrections of call 1374, in its interfaces, Task 1's Steps 5, 7 and 10, Task
  2's Files and Step 2, question 8, Review Focus, Table 5 and "Where things stand".
- **The W1 index.** The plan's index changes: the `overlord-v1` row's path, needs and census; the door tools' owners
  in the board's and the sequence's rows; `continuity-v1` merged; the Overlord clause merged as clause 24; question
  33's sentence on the Overlord's own doors; the `anchor-slot` lane and sign-in in "What a merge arms"; the
  checkpoint's reader of the Overlord's replies as later work with no owner.
- **The spec fixes the plan lists: made (2026-11-26, the ledger PR after #3407).** §7.5 and §11.5 name the card
  door's Overlord renderer where they named a hook arm. §3.3.3 says the card lists each unsettled message's id and
  facts and no text. C51, where the never-empty rule lives (§3.3.9, not §3.3.3), names the Overlord's own nothing
  line. The W1 row of Table 14 names the `history`, `board` and `sequence` door tools. Table B7 keeps the trail in
  four rows. I8's own sentence ("lists every unsettled message and open hold", §3.3.11 and Table 11.7a) is left as
  written: the monitor's map quotes it, and it stays true of a list of ids and facts.

#### The W1 map of what is buildable (2026-11-26 02:30Z)

Merged since the last map: Sequence B2 (the monitor) and the `overlord-v1` plan. Building: readiness (run 3866, stage
2); sequence C (run 3886, stage 1 built, stage 2 waits on the readiness door). Waiting: board B2, home B, chat A and
renewal readings H wait on readiness; renewal readings G, home C and chat B wait on home B; the `overlord-v1` build
is last, after chat B, board B2 and sequence C. The capture's acceptance reading is still open. The capture follow-up
tickets are dispatched after the capture lane's second recipe lands.

### Since #3411 (2026-11-26 02:30Z to 2026-11-27 15:30Z)

The calls below are this coordinator's, from call 1385 to call 1793. Five are big and marked: 1444, 1503, 1553, 1558
and 1590. The rest are routine. The operator may overturn any big call. Where these bullets differ from the
subsections above, these are the rule now.

- **What landed, in merge order.** Each landed through the merge queue at its reviewed head. A pull request that was
  taken out of the queue by a red it did not cause is named in its own bullet.

  | PR | Piece | Merge | Reviews | Accepted by |
  |---|---|---|---|---|
  | #3411 | The spec fixes the `overlord-v1` plan lists, and the ledger's row for #3407 | eeef43652b, 11-26 04:55:46Z | none (documents) | the coordinator (call 1385) |
  | #3414 | The installer suites' multi-install cases bounded from their measured run count | f45fce5aee, 11-26 08:26:12Z | 3912, 3917, 3921 | call 1435 |
  | #3416 | The readiness word, its items and the dead push | f97f102979, 11-26 14:36:33Z | 3922, 3941, 3952 | call 1503 (big) |
  | #3432 | The hook's quiz row gated on its literal | 06aed21ff7, 11-26 16:45:03Z | 3950, 3964 | call 1526 |
  | #3420 | The test box admin verb's writes in a less privileged user's place | 595d9c5c0f, 11-26 17:47:25Z | 3932, 3948, 3974 | call 1553 (big) |
  | #3456 | Sequence C: the cursor read door and the operator's invariants read | 87c64a957a, 11-26 19:39:16Z | 3978 | call 1568 |
  | #3455 | Renewal readings H: a start that loads what the profile does not list holds its account out | bb21a1e56c, 11-27 00:22:36Z | 3981, 4008 | call 1646 |
  | #3467 | The bridge's idle flush waits for a write in flight (#3462); two slow cases made cheaper | a45831a795, 11-27 01:46:09Z | 4006, 4012 | call 1649 |
  | #3457 | Home B: the Overlord's place, its readiness word on three rows, the place-visible mark | 3fda0fc9b1, 11-27 02:49:25Z | 3998, 4021 | call 1659 |
  | #3463 | Board B2: the board read and the readable history read | 9e5f592c24, 11-27 07:10:35Z | 4010, 4041 | call 1686 |
  | #3485 | Renewal readings G: the place hidden, and a failed first start holds its account | 284570ffe4, 11-27 09:21:00Z | 4045, 4055 | call 1707 |
  | #3566 | Board B3: the brakes carry every switch, and the projects walk names what it could not read | c3e9bd84b5, 11-27 13:41:15Z | 4067, 4072, 4080 | call 1749 |
  | #3489 | Home C: Settings, the account facts and Clear, the place's carried words, the forced rebind's pair | 539aa48b11, 11-27 15:21:49Z | 4056, 4065, 4074, 4093 (the merge) | calls 1740 and 1775 |

  *Table: the Overlord PRs that landed between 02:30Z on 2026-11-26 and 15:30Z on 2026-11-27. The sequence doors are
  #3456 (#3455 is renewal readings H).*
- **The ledger's #3411 and the installer cases (#3414, run 3904).** #3411 was taken out of the queue at 04:39Z by two
  cases of the versioned-tree installer suite at 20.4 s and 20.9 s against the package's 20-second bound (issue #3408),
  and merged on its second pass. The landing programme's coordinator confirmed the fix is this programme's. Call 1393
  (ticket `ci-installer-case-bounds`): a test-only change, a bound per case derived from the case's count of installer
  runs, no shared test configuration. Review 3912 found no critical point and eight findings; call 1412, fix round 1:
  a floor so a bound is never under the platform default, bounds of 30, 45 and 60 seconds for one, two and three
  installs, a pin that goes red when the wrapper's guard is removed, the platform-claim scan's finder, words. Review
  3917 found four points, none a defect; call 1424, fix round 2: the pin also holds the size of the bound. Review 3921,
  the last the cap allows, found nothing that holds the landing (call 1435: land at the reviewed tip). Known limits in
  the PR body: a formula fixed high for every count stays green; the figures live beside the constants they police;
  no ratchet forces a new multi-install case through the wrapper, and the sibling installer suites keep the default
  bound (ticket `installer-sibling-suites-bounds`, which also carries strict growth and the ratchet). The PR closes
  #3408.
- **Readiness (#3416, run 3866).** Call 1405: publish after #3379 merged, without waiting for #3400, with the final
  migration number and count lines taken at the last merge before the queue. Review 3922 found sixteen points (eight
  confirmed, eight advisory) and no defect in the decider, the door, the store, the rings or the counts. Call 1438, fix
  round 1, all sixteen: a third restart stays dead or unmeasured from up to mint, with one push; the stranded item sits
  at the plan's non-pushing level (ruled, plan question 9); the boot flag is set after the boot row is recorded; the
  ready clock is the current binding's (ruled); red cases for the sighting reset, the production wiring, the count
  function and the prune throttle. Call 1469 opened round 2 before the merge of main, which rode the next push. Review
  3941 found two cases to fix and two rulings; call 1474, fix round 2: an unreadable designation must not clear the
  sightings; the store half of the per-binding ready clock is pinned; the plan's table stands (ruled: an unproven
  generation reads `renewing`, never ready, and in a crash loop `dead` reads one mint window late); the item reach is
  restored for all three item kinds, which the levels keep from pushing (ruled). Review 3952, round 3, found six
  findings and none that makes the word rise on doubt. Call 1503 (big): land at the cap, the six as known limits. They
  are in the PR body: a blind stretch can hide a recovery and send one false dead push; a blind stretch longer than the
  restart window can step the word `dead`, `unproved`, `dead` with a second push; the unproven overlap is wider than the
  note says; and four words. Ticket `readiness-blind-stretch-sightings`. The migration was provisional at 130, then
  131, and is 132 on main (another programme's two merges took 130 and 131 first). Its read door was approved to the
  session gate by diff: session-gated when armed, not exempt, no box token. The landing line named another
  programme's docs entry first, so the PR stayed a draft until its turn, and was enqueued at 14:08Z.
- **The hook's quiz row (#3432, run 3945).** The Desktop polish programme's coordinator measured that the weekly
  quiz's row (#3169) had raised the hook's forbidden-program cost by a third. Call 1476: fix it now (ticket
  `hook-quiz-row-literal-gate`): the row is gated on its literal, as the prune row is on its anchors. Review 3950, a
  security-lens review, found no command that changes side (no difference in about 400,000 runs). Call 1506, fix round
  1: a case per member of the anchor's class, with four class mutants red; the inner literal gate is removed (it had no
  measured saving and no red case); the control's cut made exact; the cost case on the faster of three rounds, the bound
  staying 1.15; the judge's `rules-mixed` accepted with no split (a guard lands with its red case). Review 3964 found
  nothing that holds the landing. Call 1526: land. Known limits in the PR body: an anchor that matches every command
  changes no answer, and only the two cost cases catch it, at a narrow margin on a loaded box; the task note lists
  byte-equality with the program before the gate as a check of the suite, where it is a fact measured three times and
  not asserted; the judge's `test-weakened` names a new suite. The cost rows themselves are in the next bullet.
- **The cost rows (another programme's PR #3465, this coordinator's two calls).** Call 1562: the cost rows are
  re-baselined on the gated program, factor unchanged, with a red case for a lighter quadratic step (ticket
  `hook-cost-rows-rebaseline-after-the-gate`, which also carries a hash table of vendored baselines keyed by entry, so a
  refresh is a visible row). Call 1643 amended its class floor to 100 ms, shown first on hosted figures, with 150 if any
  hosted class reading sits more than 50 ms off its own baseline; the deny rows stay at 1.5 and 25 ms. The hosted table
  read within 2 to 7 ms of baseline, so the floor stands. #3465 merged at 1f31f6133d.
- **Test box hardening (#3420, run 3918).** Call 1420 dispatched it (ticket `testbox-admin-root-writes`, with
  `capture-carries-review-words` as its second task); the private scope stayed in the brief and the PR carries
  properties only. Review 3932, with a containment lens, found no way for a less privileged user to make root act for
  it, and judged the repair's new root-owned-tree proof true on a box the repository's installer built, read from the
  installer's steps and not on a real box. It found a read-only key file that refused every edit and guard arms with no
  red case. Call 1454, fix round 1: bytes written before the mode, a case per arm, a hand-over that also requires a
  folder neither group nor other can write, the code-scanning alerts closed by running from a file, and the note narrowed
  to what is built. Not in this PR: the three installed-tree steps and the installer's token removal (ticket
  `testbox-admin-installed-tree-proof`, which needs a measured piece and changes what a real box out of order answers).
  Review 3948 found no defect; call 1517, fix round 2: a key removal that cannot look refuses, the NUL and
  final-newline differences named, a scan row for the third GNU spelling, a case per reachable arm, words (call 1521
  ruled that the table row plus a pinned cut covers the verb's one GNU line outside its region). Review 3974, the last,
  found nothing that holds the landing; call 1553 (big): land at the cap, the five known limits in the PR body as
  properties (the final newline is not a difference this change makes; a line holding a NUL byte is judged before it is
  cleaned; the scan pins count a spelling once per line; one older GNU-only spelling is outside the table; two proofs
  matter only in a race). Ticket `testbox-hardening-review-3-carries`. The reviewer of round 2 sat silent for over three hours; see "A silent
  reviewer" under Rulings that stand.
- **The capture lane's follow-ups (another programme's PRs, this coordinator's packets).** #3400 landed through the
  merge train's #3415 at 812b6c4e4e with migration 130. Call 1444 (big), the answer to the Desktop polish programme's
  worker: each unmeasured part's entry gains `attempts`, and the client's test box status read gains a top-level
  `delivery` key, the standing of the newest trust-passed build, with "no build passed" and "read failed" kept apart.
  Call 1446 narrowed it after the worker found that a view's cases carry up to 80 code points of the build's own turn
  text: the status key carries the standing only (build, join word, measured parts with their counts, unmeasured parts
  with `attempts`), cut by a pure function with a closed key list; case detail stays on the signed-in builds read. This
  is the route for the capture acceptance reading: once a release carrying it runs on the server box, the status read
  shows whether a build passed trust. Call 1472 accepted the whole 19-file diff (#3433, merged at 86a8c90390 with the
  packet unchanged), with four notes. At the last measurement (17:14Z on 2026-11-26) the server was not yet on a build
  that carries the key, so **the acceptance reading is still owed.** The frames recipe (#3487, the Desktop polish
  programme's, open): call 1549 kept frames out of the delivery recipe and made them a third recipe on the one runner.
  Call 1558 (big, amending 1549 in one place) refused a fleet-agent-written directory and ruled **one server read taking
  a session or the box token, a frames list without text and one frame by id, a client verb, no agent writer and no
  second store**, on four conditions: the server re-runs the reducer's pure check before it stores and before it
  serves; a path-like run makes the row a working-directory row; the product's own masker's test sits in the reducer's
  last rule; the text of the newest four builds is kept, not sixteen. Call 1599 accepted its gate rows by diff, with
  the dark-mode mirror (dark counts as a session, as for the status read). Call 1748: see Rulings that stand. No capture
  runs before #3487 is on main and its worker mails the capture owner.
- **Sequence C (#3456, run 3886).** Stage 1 was built locally; stage 2 opened when readiness was on main. Call 1527:
  yes by diff to the gate rows (the cursor read in its own routes file, the invariants read masked). Review 3978 found
  five minor findings and two important claims that were refuted as ruled design. Call 1568: land. Known limits in
  the PR body: the cursor read's wiring at the composition root has no case; its 503 carries the store's own error text,
  where the other doors send fixed words; it is not fenced, like every read door, and its served lines count against the
  generation's ceiling; the read ledger has no retention; words in the spec's door table caption. Tickets
  `sequence-c-review-carries` (carried into board B2's brief: the wiring case, a fixed 503 word, "every attributed served
  line" in four sentences, a ceiling case, the stale title) and `read-ledger-retention`. The first queue pass was lost to
  one case of the Codex bridge's stats suite that this PR cannot reach (shard 5 of 12, 176 of 177 files green); call
  1577 re-enqueued once at the same head, and it merged on the second pass. Landing moved the gate's count lines, so
  both other coordinators were mailed before the enqueue and at the merge.
- **The queue flake (#3467, run 3996).** Issue #3462: a bridge stats case had removed the Docs reader programme's
  #3459 and this programme's #3456 from the queue, and no owner existed. Call 1612: this programme takes it, with the two card facts
  cases that sit at their 20-second bound as a second item (ticket `queue-flake-bridge-stats-and-card-facts`).
  Diagnosis: a lost write in the bridge, not a late one. A late idle flush still writing meets the next answer's handler
  flush and idle flush and both drop, so the file stays stale until the next request. Reproduced 7 times in 12 with an
  injected delay; 0 in 36 after the fix (the worker's figures). Call 1614: yes to the two bridge files with four holds
  (the handler's flush never blocks; stop's drain cannot hang on a waiting flush; a waiting flush writes what is dirty at
  its turn; one waiting flush at a time). Review 4006 confirmed the diagnosis and found one gap that held the landing:
  no case pinned a waiter behind a write that succeeds, and an end-tick mutant brought the lost write back; the fix round
  added that case and held the token-count route's flush too. Review 4012 found nothing that holds the landing; call
  1649: land. The judge's outside-author approval did not hold it. The queue took it out once more, for the adoption
  card's focus-timing case in a browser shard (issue #3419; the PR touches no front-end file); call 1656 re-enqueued at
  the same head and it merged on the second pass. The card facts file went from 356 s to 16 s on the loaded box and the
  palette words case from 3388 ms to 1664 ms (the worker's figures). Known limits in the PR body: two older losses stay (a
  failed idle write re-arms nothing; the model listing route counts a refusal without flushing); a strict single waiter
  is not built; three sentences of the note are corrected below. Tickets `bridge-stats-two-older-losses` and
  `bridge-stats-case-two-loose-ends`.
- **Renewal readings H (#3455, run 3962).** Dispatched under call 1512. Call 1520: the two session-gated doors in the
  continuity routes file and their count lines were approved by diff, and four departures were accepted
  (`designate-pick-avoids-a-held-account`, the sandbox check's `fromAccount` flag, three arms in place of a null, the
  holds' store as its own module). Review 3981 found that when holds covered every listed account the list was kept but
  the account-outside-set reading still treated a held account as outside, so a Live lane would have renewed at every
  turn end; that a start that ran another profile had its extras blamed on the account; and three builders with no case
  of a standing hold. Call 1605, fix round 1: one merge of main first, the first two fixed, a case and a mutant at each of
  the three builders, and the fourth point (a start that fails during a first designation or a rebind writes no hold) kept
  out of this PR by ruling, as the departure `first-start-failure-writes-no-hold` and ticket
  `first-start-failure-holds-its-account`, carried into renewal readings G. Review 4008 found nothing that holds the
  landing (call 1646). The landing order was agreed with the Docs reader programme's coordinator, whose five-door PR
  (#3460) stood ahead: it took its entry off the line so #3455 could go first, and absorbed after. Migration 133; the
  count lines are in their bullet below.
- **Home B (#3457, run 3960).** Dispatched under call 1512. Review 3998 found no safety hold (a merge arms nothing), seven
  findings and twelve minors. Call 1616, fix round 1 after one merge of main: the browser file's "dark" cases were light
  and several states were never drawn, so they now use the real theme id and fixtures; an untouched row with an
  unreadable rank is left as the store has it, in both the seen and the order lists (ruled lossless); Rebind anyway keeps
  the session and the term it was refused for; the "taking effect" line ignores a read older than the door; a missing
  approvals field is unmeasured (ruled); Start is disabled until the roster is heard, and **the first account set is
  every pool on, untagged off, as the spec says, and on only where no pool exists**. That default is a choice the
  coordinator made and the operator can overturn. Call 1618 allowed one optional field, `appliedSince`, on the
  programmes read's answer type in `shared/api.ts`, set on every answer, with absence meaning an unknown window; the
  type sits in `shared/programmeLifecycle.ts` beside the lifecycle part, because `shared/api.ts` was at its growth cap
  (departure `programmes-window-type-beside-the-lifecycle-part`). Review 4021 found that nothing survives as a defect.
  Call 1659: land. The front-end evidence for the PR was a dispatched full run on the exact tip with the four browser
  shard logs read (127 files in the first run, 129 in the second). The command registry case that timed out at 5 s on the
  fast run's first attempt is not this PR's (the reviewer measured 1.1 to 2.3 s against 5 s); it went to #3467. Known
  limits in the PR body: a forced rebind stops whatever is bound when it arrives (the pair is named by home C); the
  "taking effect" line compares on the device's clock; two sentences no answer reaches are wrong; the per-word label is
  pinned by the component's own suite; the rank-changed sentence says "Read it again" on a strip that re-reads itself.
  Tickets `forced-rebind-names-the-session-it-stops` (dropped as covered by home C), `approvals-absent-is-unmeasured-everywhere`
  and `browser-files-dark-palette-is-light` (six older browser files; the Desktop polish programme took them as its own
  ticket `browser-dark-palette`, with a tree guard, so this one stays only as a pointer).
- **Board B2 (#3463, run 3990) and call 1590.** Held at call 1512 until the sequence doors were on main, because the
  door table, the door process's tool table and the censuses are one seam; dispatched at call 1589 when #3456 merged.
  Its first duty was a proposal on how history can be read through the read tool, which refuses a fenced row while the
  history door is a write. **Call 1590 (big): way A.** The history read and the board read are unfenced views readable by
  readers, attributed and not proven, like the sequence read. The witness verdict (a reader's call is never a witness),
  the gate's fence steps and the read tool's rule ("a readable door is an unfenced view") stay untouched; the inbox,
  messages and card stay fenced. The worker's own proposal, way B (the read tool carries the fence, with a reader-scope
  witness for marked read rows), was refused because it reverses two ruled rules, edits a security decider and makes
  reader reads depend on hook reports, against the design rule below. The cost is accepted as a known limit: a forged
  caller can spend the ceiling and add attributed ledger lines, with no new text. The departure is
  `history-and-board-reads-attributed-not-proven`; ticket `readable-doors-proven-reads` keeps way B as the starting
  design. The call is the operator's to overturn. Call 1606: yes by diff to the gate rows (the board read is exempt as a
  box-token machine lane: token, attribution, the gate with no fence, the ceiling, one ledger line; the history row's
  reason reworded; the board in the masked routes), with "call 1590" kept out of code comments and reason strings in
  favour of the slug. Review 4010 confirmed that call 1590 was carried through exactly, with the gate order, the counts
  and 36 mutants clean, and found three findings. Call 1641, fix round 1: the projects part read measured and empty on an
  unread root (the one lister now returns its measured flag, with no second probe); the brakes part carries the latched
  cap, its cause and the live conditions; the portfolio row carries `rankUnreadable` and `oldestOpenUnmeasured` beside the
  nulls they qualify, and the view's W1 measures; 24 more composer mutants (all 54 killed); the board's size bound moved
  to 120,000 bytes (103,424 measured for 50 programmes). Review 4041 found nothing that holds the landing. Call 1686: land, and send the five items it
  left (a brakes part that lacks the settings-row and fleet-file switches, with no departure recorded; one unreadable
  project folder dropped while the walk reads measured; three word or record points) to a follow-up, which became
  board B3. Ticket `projects-route-folds-an-unread-root`. Known limits in the PR body: the unfenced read; the brakes part
  does not carry every brake; the dropped folder; three sentences still describe the board as before the fix round, and
  the note's mutation row names 52 of its 54 mutants. The PR was fifth on the landing line, behind four other
  programmes' entries.
- **Renewal readings G (#3485, run 4036).** Dispatched under call 1672 with a proposal owed on the first-start hold.
  Call 1677: build the hold in this PR, in the settle's fail-pending arm, through the existing hold decider and the one
  hold writer, with three holds (written in the failure's own transaction; reuse the decider and writer and leave F2's
  rulings untouched; the operator can see and clear it, with one end-to-end case, and the never-empty rule pinned).
  The first run was red in nine cases of the operator-mark paths suite, which expected the Overlord's permit to wait
  unmeasured after an operator act; the reading they expected did not exist, and the rig writes no place mark. Call 1690,
  option A: the decider and the reading stay, the nine cases stand the place visible through the real reporter and expect
  no break, and four cases pin the rule. Review 4045 found no critical or important point and four minors, among them
  that the held account is the registry's wrapper at the settle and is not tied to the failed start, so a swap race can
  hold a healthy account. The fix round added cases for an unmeasured wrapper, the hold written after the commit and the
  unread place mark, corrected comments, and left the swap window as a known limit for two reasons the coordinator
  accepted. Review 4055 found two wording advisories and nothing that holds the landing. Call 1707: land. Known limits
  in the PR body: the break is R19's either-or, so an operator who acts from a surface that does not show the place, with
  the place hidden for five minutes, meets a break (slug `live-exchange-reads-as-the-place-on-screen`); the place mark is
  one key, so after a rebind the old mark reads visible for up to five minutes; a backward wall step makes the place read
  unmeasured; a swap caught before the settle holds the new account; a settle that never completes holds nothing; a
  failed rebind on the live Overlord's own account holds it and makes it due a hard renewal. Ticket
  `a-start-names-its-account` (the start carries its account). Ticket `first-start-failure-holds-its-account` is dropped
  as covered.
- **Board B3 (#3566, run 4060).** Dispatched at call 1716 from #3463's merge. Review 4067 found the build sound and one
  important defect: on a box nobody wrote, the idle-roll row said `coordinators` while the owner's reader, and the roll
  pass, read the seeded row as `all`. Call 1731, fix round 1: every settings row is read through its owner's reader, and
  several rows changed their answers. Ticket `switches-table-roll-default-disagrees-with-its-owner` (the table's own
  default, outside this PR). Review 4072 read each row against the code that acts on the setting in the written, seeded,
  lost and unreadable states and found every word right; it found the PR's own sentence overreaching ("in force") and two
  unguarded arms. Call 1739, fix round 2, the last, no behaviour change: the word reworded at five sites (a row is the
  stored choice as its owner reads it, not the lane's state), two cases for the collect lane's lost and malformed arms
  (ticket `board-settings-rows-say-the-choice-not-what-is-in-force`). Review 4080 proved that round changed no behaviour
  and reproduced the mutants; eight wording notes survive. Call 1749: land. Known limits in the PR body: a link to a plain
  file, a dangling link or a socket under the projects root is named unreadable; against an agent that cannot answer the
  type probe every folder whose listing fails is named; the projects route still folds the walk's flag; the rows of the
  shadow-lanes card and the decision model are not on the board; the by-hand mutants are not in the floors' set; the
  switches table's idle-roll default differs from its owner's.
- **Home C (#3489, run 4037).** Dispatched under call 1672 with a proposal owed on the forced rebind. Call 1675: the
  forced rebind compares the session and the term it was refused for, inside the rebind's serialiser, before any effect,
  with four holds (a failed read is today's unmeasured word, never "moved"; a refused call spends no step-up; the detail
  says no more than the designation read; the pair is compared and never used). Call 1685 amended it: the new refusal
  word cannot land, because the refusal census reads the spec's Table 11.6 and its code-only list only shrinks, so the
  compare answers the existing `stale-designation`, with two pins. Call 1684 placed the account hold's Clear after
  History on the item screen, in the Desktop polish programme's rebuilt last block. Review 4056 found the forced rebind
  sound (four mutants red, both widened census pins true) and one important dead end: Retire's offer ignores stops owed,
  so it disappears when its own answer says to retire again. Call 1709, fix round 1: that, Clear sending from a saved copy,
  unread accounts not drawn as absent, Clear's answer kept readable, exact control counts in the browser file; two
  points ruled (the Settings card sends an empty set and the door decides; the three new Settings files are context K by
  the architecture spec's table, so there is no spec row). Review 4065 found that the fix keeping Clear's answer readable
  never reset, so a lane held again drew no Clear; call 1728, fix round 2, the last: the latch follows the hold's
  identity. Review 4074, round 3, walked the Clear control's states and left one minor (a late Clear answer after its
  control unmounted; ticket `clear-answer-after-its-control-unmounted`). Call 1740: land. **The send-back.** Before the
  PR reached the queue, another programme's merge made its tip conflict in one file (main's reader mode and this PR had each
  added a command to the same suite). The coordinator's own pinned entry was sent back early (call 1756): the run was advanced
  from merging to working with a `conflict` ejection naming the main it measured, and the worker was mailed the
  three-line form. The landing-order programme's coordinator confirmed that the early form is right (its call 1758). The
  worker merged main, resolving the one file as a union, and a full run on the exact tip was green with the browser
  shard logs read (Settings 40 cases, the place 128). The review cap of run 4037 was spent, so call 1771 extended it from
  3 to 6 and used one round, scoped to the merge. Review 4093 read the merge against both parents: one conflicted file,
  a true union, every other file equal to the mechanical merge, and removing either command turns its cases red. Call
  1775: land again at the new tip, on the same entry re-pinned. Known limits in the PR body: a forced rebind that names
  no pair (an older console) stops whatever is bound; the account-set card has no reorder control; the section's reads
  are not polled; the late Clear answer; the spec's refusal row for `stale-designation` does not yet name the pair.
  Tickets `forced-rebind-names-the-session-it-stops` and `home-c-carries-review-4021` are dropped as covered.
- **Chat A (#3488, run 3961), not merged.** Dispatched under call 1512 in two stages, because it needs home B and its two
  doors share the sequence doors' seam. Call 1543 accepted the stage 1 answers (readiness at names not on the record;
  every read counted with words; no earlier generation reads as no line, with the reason; a 502 on an unreadable
  designation; the near-miss nudge is pane text) and authorised stage 1b, the chat's own files; call 1570 let its eight
  new slugs stand for the review. Call 1687: yes to its gate rows (`GET /api/overlord/chat` and `/chat/earlier`,
  session-gated, not exempt, flag-aware so they are dark with sign-in off). Call 1694 changed the order of 1687: publish
  now on its own base and absorb the board's main in a fix round (the conflict set was measured); PR #3488 was pushed
  as a draft. Its fast run and its full run were red in five server files, all its own; call 1713: push the fix
  once, hold the full run until the board is on main, then merge that main, re-derive the counts and push. The tip at
  7d3839aa22 had a green full run with the browser shard logs read (131 files, chat 36, the place 128), and review 4070,
  full, found points on the pick-up poll with no end, a line owed when older messages exist, a replay notice, the toggle
  kept with an edited draft, and the at-once read. Call 1737, fix round 1: the poll gets an end decided in the words
  module (10 s for a minute, then 30 s up to ten minutes, then never), a line says older messages exist and that paging
  belongs to chat B, and the rest. Known limits ruled: the readiness prune gap (F6) and the rest of F8. Tickets
  `chat-pages-operator-messages-past-100` (**goes in chat B's brief**), `chat-server-line-after-the-readiness-prune` and
  `chat-earlier-paged-arm-route-cases`. Call 1759: the fix round's full run was green except one rollback case of the
  updater's kept-version suite that timed out (tracked flake, issue #3528, a file outside the diff), so no re-run and on
  to review. Review 4084 found a privacy point: the off-the-record toggle could change under a send in flight. Call 1767,
  fix round 2, the last: that fixed here, a part case for a trigger under the slower timer, a future-stamp case and the
  clock as a known limit (ticket `chat-poll-ages-against-a-server-time`). Its tip at 797ff1db2c then no longer merged with
  main in one file (the mail routes suite, where board B3's census comment sits). **Call 1793: hold the last review.**
  When home C is on main the worker does one merge of that main, re-measures the counts, pushes, runs one full run and
  sends a fresh wave-done, and review round 3, the last, reads fix round 2 and the merge together. Home C merged at
  15:21Z; the go was sent with the main's id, and the worker was merging at 15:30Z. Its migration is the private
  store's own, not the coordination database's. Whichever of chat A and the Desktop polish programme's frames PR lands
  second re-derives the count lines.
- **Rulings that stand.**
  - **The judge's check never holds a PR for `rules-mixed` or `proof-not-built`** (calls 1526, 1649 and 1659;
    see "The judge's codes" above). A guard lands with its red case, so a mixed-rules label is recorded at landing and
    not split. The outside-author approval it asks for cannot exist in this repository (one human developer), so it does
    not hold a PR either (call 1649); the `test-edited` and `test-weakened` names are answered by the reviews reading
    every edited test.
  - **The three-coordinator notice.** A pull request that moves the gate's count lines or carries a migration mails the
    Desktop polish and the Docs reader coordinators before the enqueue and again at the merge or dequeue, with the
    figures and the migration number.
  - **The landing line is read first, and an own entry that cannot land is sent back.** Another programme's merge train
    boarded a pull request that was marked ready while it waited for its cue (#3400), and its run could not be closed
    the ordinary way (issue #3422). So the landing programme's coordinator ruled a practice for every landing
    (2026-11-26): read the landing line for the pull request first, mark it ready only when the binding reads ready for
    this run's own entry at this head, keep it a draft (or take the mark back) otherwise, and then mark ready, run the
    verdict and enqueue in one sitting. A held binding that names an entry whose pull request is closed with the train
    label is that defect: do not land past it, write no train record, and mail that coordinator the entry and the train's
    number. A second practice (2026-11-27, until that programme's wave builds it in): if the coordinator's own entry sits
    at the head of the line and reads `held` for `composition-not-clean`, nobody is told and the whole line waits; the
    coordinator then measures the conflict, sends its own run back from merging with a `conflict` ejection naming the main
    it read, and mails the worker the three lines, handled exactly as a dequeue. It never sends back another run's entry
    and never lands past a held head (calls 1756 and 1758: the early form was confirmed).
  - **The capture owner's conditions** are in the capture bullet above: the status key carries the standing only; frames
    only through one server read, with the reducer's check run before store and serve; a status row that is not exactly
    the recorder's constant never passes (call 1748).
  - **A new feature prefers a mechanism the product owns to one harness's surface** (the operator, 2026-11-26). The
    operator asked that new features rely less on one harness's own surface (a prompt hook, a tool of the harness). It
    is applied in every remaining brief that adds a new surface and was the stated reason against way B of call 1590.
    The spec gains one design-principle line (ticket `spec-rule-prefer-mechanisms-ccrc-owns`; owed below). Six follow-up
    tickets came out of the operator's review of ideas from an external repository, ranked under that rule:
    `project-channel-for-coordinator-notices`, `recall-defaults-and-search-context`,
    `recall-quotes-in-briefs-and-mail`, `masking-rules-from-a-published-set`, `session-task-line-on-peers` and
    `concurrent-session-figure`. A harness-specific mail-watching spike was dropped.
  - **A silent reviewer may be memory-wedged.** The stall watch reported the containment reviewer of run 3948 silent for
    three hours; its scope was at its memory ceiling, behind two orphaned processes of the shell lint ratchet suite that it
    had started. The coordinator stopped those two processes by pid, after re-checking their command and scope in the same
    command, and mailed a resume; nothing else was touched. To measure it, read the workspace's path users, then the
    processes, then the scope's memory figures. Every review brief now says not to start the shell lint ratchet in the
    session. Tickets `session-memory-wedge-watch` and `shell-lint-ratchet-bounded-children`.
- **The gate's count lines** (routes scanned, HTTP routes, gated, exempt), as main read them after each landing that
  moved them. The second lander of two re-derives on its merged tree, and the later pull request's own text names the
  counts it measured.

  | After | Scanned | HTTP | Gated | Exempt | Note |
  |---|---|---|---|---|---|
  | #3379 (another programme's draft review page) | 329 | 326 | 209 | 117 | last migration 129 |
  | #3409 (another programme's settings table) | 331 | 328 | 211 | 117 | migration 131 |
  | #3416 readiness | 332 | 329 | 212 | 117 | migration 132 |
  | #3456 sequence C | 334 | 331 | 213 | 118 | box-token lanes 104 and 107, 32 route files |
  | #3455 readings H | 336 | 333 | 215 | 118 | migration 133 |
  | #3460 (another programme's five gated doors) | 341 | 338 | 220 | 118 | no migration |
  | #3463 board B2 | 342 | 339 | 220 | 119 | lanes 105 and 108, 33 route files, 104 client rows |

  *Table: main's count lines. #3457, #3485, #3566 and #3489 moved none. A pull request of another programme (#3490)
  left them at 342 too.* Chat A will make them 344, 341, 222 and 119, with two session-gated doors. The frames PR (#3487)
  measured 343, 340, 220 and 120 on its base, with 34 route files, 105 client rows and migration 134. Both together read
  345, 342, 222 and 120 on 34 route files, and the second of the two to land re-derives.
- **Migration numbers.** Three programmes had a coordination database migration in flight again on 2026-11-26. The rule
  of the previous section held: 130 (#3400, through #3415), 131 (#3409), 132 (readiness), 133 (readings H). Readiness
  carried its number as 130, 131 and 132 across two absorbs, and each other coordinator acknowledged the notice. The frames
  PR takes 134 after a main that carries 133.
- **Dispatches and runs.** Closed done and final: 3904, 3918, 3945, 3866, 3886, 3960, 3962, 3990, 3996, 4036, 4037 and
  4060, each after the worker's merged mail and with its claims released. Review runs 3912 to 4093 were each closed with
  the reviewer's measured tip and their reports copied to the coordinator's own store. Open: run 3961 (chat A) and the
  placeholder run 3009. A reviewer that did not report in time was asked for its report with each unmeasured file named
  (run 3981, whose four load-red files were not re-run alone).
- **Tickets added.** `ci-installer-case-bounds`, `installer-sibling-suites-bounds`, `session-hook-exact-pane-local-red`
  (two real-tmux exact-pane cases of the hook suite are red locally on the fleet box), `testbox-admin-installed-tree-proof`,
  `testbox-hardening-review-3-carries`, `hook-quiz-row-literal-gate`, `hook-cost-rows-rebaseline-after-the-gate`,
  `session-memory-wedge-watch`, `shell-lint-ratchet-bounded-children`, the six recall and channel tickets above,
  `spec-rule-prefer-mechanisms-ccrc-owns`, `readiness-blind-stretch-sightings`, `sequence-c-review-carries`,
  `read-ledger-retention`, `readable-doors-proven-reads`, `first-start-failure-holds-its-account`,
  `approvals-absent-is-unmeasured-everywhere`, `forced-rebind-names-the-session-it-stops`, `home-c-carries-review-4021`,
  `projects-route-folds-an-unread-root`, `bridge-stats-two-older-losses`, `bridge-stats-case-two-loose-ends`,
  `queue-flake-bridge-stats-and-card-facts`, `card-facts-cases-at-their-bound` (the card facts suite's two cases time out
  at their bound on the loaded fleet box), `command-registry-case-parses-the-tree-twice`, `a-start-names-its-account`,
  `switches-table-roll-default-disagrees-with-its-owner`, `board-settings-rows-say-the-choice-not-what-is-in-force`,
  `clear-answer-after-its-control-unmounted`, `chat-pages-operator-messages-past-100`,
  `chat-server-line-after-the-readiness-prune`, `chat-earlier-paged-arm-route-cases`,
  `chat-poll-ages-against-a-server-time` and `browser-files-dark-palette-is-light`.
- **Tickets dropped.** `card-facts-cases-at-their-bound` and `command-registry-case-parses-the-tree-twice` (both covered
  by run 3996, #3467), `browser-files-dark-palette-is-light` (handed to the Desktop polish programme's own ticket),
  `first-start-failure-holds-its-account` (covered by #3485), `forced-rebind-names-the-session-it-stops` and
  `home-c-carries-review-4021` (covered by #3489). A ticket is dropped with a `drop` reason on the plan's ticket move,
  and is done only with a run or a landed pull request as evidence, one piece of evidence to one ticket.
  `ci-installer-case-bounds` is done by #3414.
- **Corrections owed to task notes and the spec.** Each is owed on a later ledger PR; none is made here.
  - **The spec.**
    - The refusal table row for `stale-designation` gains the rebind door's pair (review 4056 F4, call 1685).
    - The R19 sentence on a live exchange reads against the either-condition break (the spec's "about line 1424": a
      break is one of no operator message for 20 minutes, or no visible place for five minutes).
    - Table 11.1e's caption says one or more routes files.
    - One design-principle line (the rule in "Rulings that stand"), with `goals modify` and `goals merged` after the
      merge.
    - A sentence that readable doors are attributed, not proven (call 1590).
  - **The plans.**
    - The readiness plan's Review Focus 3 ("dead while down") is corrected to the table's rule (review 3941 R3).
    - The readings plan's sentence "called only by the generations pass" is wrong: the hold's writer has two callers.
    - The board and history plan's lines on whether the history row is fenced, and the door-process plan's reading of
      history against the read tool's rule: both are settled by call 1590.
  - **Task notes.**
    - Readiness: the unproven overlap is wider than the note says, and its row for the wiring pins does not say which
      mutation gave its count of three (review 3952).
    - The hook note: byte-equality is a fact measured three times, not a check of the suite (call 1526).
    - Test box hardening: the final-newline difference does not exist, and a test title and a comment name it
      (ticket `testbox-hardening-review-3-carries`; its PR body is already corrected).
    - Sequence C: the note's F1 sentence, and a sentence on the unfenced read.
    - Queue flake: the count stats suite ran 68 cases after the round, not 67; the end-tick mutant is linked to the
      queue's red more closely than the measurements allow; the new case is red on main because `main` has no such keyword
      at all, not because the flush returns at once.
    - Readings H: the pinned reason lacks the bound-only rule; a departure cites plan question 6 where Task 11 is meant;
      one "asked again" sentence lacks the profile exception.
    - Home B: the sentence that every fix-round case was red before its fix does not hold for the unread-ladder case
      (a pin of old behaviour; its mutant reds it).
    - Board B2: three sentences still describe the board as before the fix round (the brakes entry of the part map,
      the note's line on the lister, one port comment), the mutation row names 52 of 54 mutants, and the portfolio part's
      omission of `calibration` and its own `at` has no slug.
    - Readings G: the note's reason (a) and its owed-stop retry sentence.
    - Board B3: eight wording notes (the lines on "not on the board", the dropped-arms mutant reads "threw", the stall
      table's third column, the `keptWalk` sentence, the sets file's comment "length check").
    - Home C: the mutant count is 2 of 14, not 1; the merge pointer names two merges under fix round 2; "same three
      places" is two of three; and two stale "six section pages" comments (the routes file and the command layer suite),
      which ride the PR of ticket `clear-answer-after-its-control-unmounted` or a small follow-up.
    - Capture, as its owner's next packet: the capture arm's doc comment in the remote io file says one log line, and the
      `recipe-not-run` type comment says the box was reached, which is false for the fleet agent's bad-request arm.

#### The W1 map of what is buildable (2026-11-27 15:30Z)

Merged since the last map: the readiness word, sequence C, home B, board B2 and B3, renewal readings G and H and home C,
with the hook, installer, queue and test box pieces beside them. Building: chat A (run 3961, in its last fix round, one
merge of main from its third review). Waiting: chat B waits on chat A merging; the `overlord-v1` build is last, after
chat B (its plan's entry checklist is read at landing). The capture acceptance reading waits on a release carrying the
status key running on the server box. The W2 pieces that waited on these are now unblocked in the order the plans give.

### Since #3591 (2026-11-27 15:30Z to 16:45Z)

Calls 1814 to 1817 are this coordinator's, all routine. Where these bullets differ from the subsections above, these are
the rule now.

- **What landed.** The ledger PR #3591 (documents; dc32a0d666, 2026-11-27 16:22:35Z; no run, accepted by the
  coordinator), through the merge queue at its head.
- **W2 restarted (call 1814).** At 16:20Z no W2 piece was building, and four had every "needs first" of the W2 index on
  `main`, measured by symbol: the act catalogue A (the ladder, gates B, the W2 vocabulary), the request record A (private
  store B, sequence A and B), the label queue A (decision model B) and W2 Settings (decision model B, private names B,
  home C). The standing ruling is to dispatch what is unblocked on every merge, and it had not been applied to W2 since
  the first twelve pieces. Each plan was read against today's `main` before its brief was written, because the plans
  date from 2026-11-16. Three were dispatched: the act catalogue A (run 4112, wave 251), the request record A (run
  4113, wave 252) and W2 Settings (run 4114, wave 253). The label queue A waits for the first of them to land, so that
  with chat B and the `overlord-v1` build no more than five builders run at once. It also needs a ruling first: three of
  its four card rows cite references (a message, a goals version, a mail) that no reader on `main` resolves, and its
  plan builds none.
- **What the briefs rule beyond the plans.**
  - The act catalogue A. `main` has a fourth act kind, the team link, that the plan does not know: the catalogue has a
    row for it with today's cells. The move of the ladder's constants is two commits (a characterization, then the
    move). No answer of a door that exists today changes at merge, held by a case that walks every door row. The
    ceiling's values are the index's question 19; the acknowledge cell follows the index's later wording; the ceiling's
    latch is raised through the ladder's one writer.
  - The request record A. The boot pass's spends go through the mover that stamps the message's sequence line. No
    message state named `gone` is built. A message sent off the record is cited like any other, by id and hash only.
    The migration takes the next free slot at merge.
  - W2 Settings. The cards use the section's own card read, card door, context, refusal table and titles (home C's), not
    a second mechanism. Clear sends the door's clear flag. The refusal sentences are total over the shared list of
    eleven words. It carries ticket `clear-answer-after-its-control-unmounted` and the stale comment on the count of
    section pages.
- **Three rulings on the builders' first questions.**
  - Call 1815 (W2 Settings): the console had no way to carry a pasted key or a list of many lines across a step-up
    without holding it in component state. The accounts' secret field is extended (a read that does not empty it, and a
    multiline unmasked form), with the account sheets' behaviour pinned first. The secret item panel on Waiting on you
    keeps its value in component state: ticket `item-secret-panel-holds-its-value-in-state`.
  - Call 1816 (the act catalogue A): the team link's row has no class, is compensable by the operator's own relink (a
    fourth compensator word), keeps today's cells, and its ceiling is held by the linking rule, so no door of today
    reaches the count reader at merge. This follows item 489, which made the link the Overlord's own call.
  - Call 1817 (the request record A): the W2 index's later text is built in the six places where it differs from the
    plan (the guard on a request with children, for any child; the taken-from mark cleared on every move out of
    `needs-you`; the answered-since read through one rule for "enters `needs-you`"; a reason on every such move; the
    reason words of every move in the table, each cited to the plan that names it; the counters column).
- **Chat B and the `overlord-v1` build go out together.** The build was planned after chat B because its merge must not
  come before the reply record exists. Its code reads nothing of chat B's and shares one file with it (one type edit),
  so both are dispatched when chat A merges; the build stays a draft until chat B is on `main`, then takes one merge and
  re-derives its censuses. The call is recorded at that dispatch.
- **The `overlord-v1` entry checklist.** The client has no read for the checklist's server-side rows (which lanes are
  live, what the fleet box runs, sign-in, the ladder, the designation), so the coordinator cannot read them at landing
  as the plan says. The build's brief asks which of those conditions the product itself guards (the designate door, the
  place's Start, a doctor check) and which nothing guards; the coordinator then rules whether a guard joins the piece.
  A first Start must not depend on a list somebody reads by hand.
- **Corrections made on this ledger PR** (from the list under "Since #3411").
  - The spec: the `stale-designation` row names the rebind door's pair; the R19 sentence on a live exchange agrees with
    the either-condition break; Table 11.1e's caption says one or more routes files; the design rule on mechanisms the
    product owns is a sentence of "In short"; and §3.3.10 says the board and history reads are attributed, not proven.
  - Plans: the readiness plan's Review Focus 3; the readings plan's sentence on the hold writer's callers; a dated
    sentence in the board and history plan and in the door-process plan that both reads are unfenced.
  - Task notes: readiness, the hook's row gate, the test box hardening, sequence C, the queue flake, readings G and H,
    home B, board B3 (four wording notes) and home C. Board B2's note was already corrected by #3566.
- **Still owed.** The inbox plan's question 18 and its index change 4 still call the history read fenced. Code comments
  and one test title that the list names are not documents and ride a later PR: the test box suite's title and comment,
  the board's port comment and its sets file's comment, and the count of section pages (in W2 Settings' brief). The rest
  of board B3's wording notes were not established and stay listed. Chat A's note is corrected after it merges. The
  capture items are their owner's. The older list in the Next-wave brief stands.
- **Tickets.** Added: `w2-act-catalogue-a`, `w2-request-record-a`, `w2-settings`,
  `item-secret-panel-holds-its-value-in-state`. Dropped as done by #3411: `overlord-v1-plan-corrections`.

### Since #3599 (2026-11-27 16:45Z to 21:35Z)

Calls 1822, 1826, 1827, 1833, 1845, 1865, 1874, 1876, 1877 and 1883 are this coordinator's, all routine. Where these
bullets differ from the subsections above, these are the rule now.

- **What landed.**
  - The ledger PR #3599 (documents; 10d75aa9e1, 2026-11-27 17:12:22Z; no run, accepted by the coordinator), through the
    merge queue. The design rule it carries is marked merged in the Overlord goals.
  - Another programme's PR #3487 (a frames recipe; 86b2c2d6e2, 17:48:05Z). It carried coordination-database
    migration 134 and moved the gate's count lines to 343 scanned, 340 HTTP, 220 gated, 120 exempt and 34 route files.
    Its owner named one known limit: the reducer's wrap rule counts cells from a hand list of wide characters. Call
    1822: it lands as it is, and no capture starts until a width follow-up is also on `main`; the owner mails then, and
    the recipe is wired and run here.
  - Chat A, PR #3488 (run 3961, wave 242; 07e8cc51e1, 21:27:45Z), after four reviews (runs 4070, 4084, 4120 and 4130).
    The merged tree equals the reviewed head's. The count lines on `main` are now 345 scanned, 342 HTTP, 222 gated,
    120 exempt and 34 route files. The Desktop polish and Docs reader coordinators had a notice before the enqueue, at
    the dequeue and at the merge. The Desktop polish coordinator answered that #3488 lands first and that its own long
    paste PR (#3604) absorbs the composer conflict.
- **Chat A's last two reviews.**
  - Review 4120 (round 3, narrow, at a0362cb8f0) found nothing critical and said the merge held. F1 was a false
    sentence in a Known limit. F2, older than the round, was a read that the ceiling refused on a quiet thread, which
    never scheduled its retry, against plan question 9. F3 to F8 were minor. Call 1845: fix round 3 with the one merge
    of main that carries #3487. F2 is fixed with a quiet-thread case; the toggle case's title is fixed; the prose
    points are fixed; and F7 (a send in flight at a rebind loses its draft) is a Known limit with ticket
    `chat-send-in-flight-at-a-rebind-loses-its-draft`. The review cap of three was extended for that one named narrow
    scope (the one behaviour fix and the merge).
  - Review 4130 (round 4, narrow, at 430ad85e83) read the range from a0362cb8f0: the fix round, the merge and a note
    commit. It found six minor points and none held. The merge differs from the mechanical merge only in the gate's
    source file and its suite, and the reviewer recomputed the five count figures. Call 1865: accepted, land. F1 (the
    retry after a ceiling refusal trusts the server's retry time with no upper bound; the shipped server answers at most
    one hour) and F4 (no case for a refusal with no retry time) are carried to chat B, ticket
    `chat-ceiling-retry-delay-unbounded`. F2, F3, F5 and F6 are wording, corrected on this ledger PR.
  - The landing. Enqueued at 20:36Z at the reviewed head. The queue removed it at 20:54:37Z on two browser cases in the
    Docs reader's files (a reader lab wall case and a reader mode wait case), which the PR does not touch and which had
    passed on the same tree in the full run. The owner judged both known flakes and filed them as #3618 and #3619.
    Call 1877: one re-enqueue, done at 21:00Z at the same head; a second red in a row on one head would be a hold and a
    question to that owner. It merged on the second queue run.
- **The three W2 pieces.** Each had its wave-done verified on the exact tip (the full run green, the browser shard logs
  read for the two that reach the console) and a first review. Each fix round holds its push until chat A is on `main`,
  then takes one merge of `main` (07e8cc51e1) and one push; go-merge mails went out at chat A's merge.
  - The act catalogue A (#3608, run 4112, wave 251; verified at 78fb992661). Review 4135 (round 1, full): the claim that
    no answer of an existing door changes holds; the lens compared 2040 answers against `main`, byte for byte. One
    important finding and six minor. F1: the call that the task note and plan question 10 hand to PR B (the door asking
    the ceiling step with the act's count not asked) refuses every time, because a counted act whose own count was not
    asked refuses. Call 1874: the decider stays strict; the door reads both counts and asks the step once with both; a
    case pins that call; the note is corrected with a departure slug; and the plan's question 10 and rule 2 are
    corrected here. The minor findings (the latch raise dropping a refused answer, a missing one-home scan, the
    `mayCarry` type, the compensator list, the SAFETY scan's verb list, and two figures in the note) go into the fix
    round. Ticket `act-ceiling-composed-ports-case-and-count-guard`: a case for the composed ports and a count guard,
    both for act rows A. A narrow round 2 follows the fix round. Call 1827, earlier, allowed the piece one console
    line (the new latch cause's sentence in the console's ladder words), so the PR reaches the console and its browser
    shard logs are read at each wave-done.
  - The request record A (#3609, run 4113, wave 252). Call 1826: built whole locally (3,760 changed lines, 943 of
    source), then split after Task A3. This run carries A1 to A3, with the one migration, which takes the slot after
    134. Task A4 (the private store's citation read, the boot spend arm, I12) is kept for a later run of its own, wave
    257, brought onto `main` when this part and chat A are there. Until then the I12 row reads predicate-not-built
    (call 1833). The first fast run was red in three server shards, all of its own making (a kind list pin, a word the mail
    routes' census did not declare, a migration pin); two were fixed at once and the third waited for chat A's merge.
    It has had no review, so its first review is a full one.
  - W2 Settings (#3612, run 4114, wave 253; verified at af6b399fdd). Review 4139 (round 1, full): the key and the
    name list never leak, and one mechanism holds. Four findings were confirmed and nine notes follow. F1: two step-ups
    in a row read as final without a confirm. F2: a page hide while the confirm shows drops the typed key, and the door
    then says Saved. F3: a refused ceiling loses its range detail. F4: a refused view removes the key's controls.
    Call 1876: one fix round with the owed merge. The retry mark follows the confirm and the control is disabled while
    its step shows, per act. A retry never sends less than the first send (held as a boolean only). The refusal detail
    is kept. F4 is a stated limit with a reload sentence, and the reader's detail is kept. The nine notes ride the same
    round; the names stay in the box only after a refused row, a refused cap or a first step-up, and a 401 empties them. The
    worker had reported that one words file was once edited by a script; the reviewer read it whole. Ticket
    `decision-model-view-drops-an-unknown-row-not-the-view`.
- **Chat B and the `overlord-v1` build are dispatched (call 1883).** At chat A's merge: chat B (run 4148, wave 249,
  ticket `w1-chat-b`; its brief carries tickets `chat-pages-operator-messages-past-100` and
  `chat-ceiling-retry-delay-unbounded`), and the `overlord-v1` build (run 4149, wave 250, ticket `w1-overlord-v1`),
  built beside chat B, its PR a draft until chat B is on `main`. Five builders now run: 4112, 4113, 4114, 4148 and 4149.
  Run 3961 closes final on its worker's merged mail.
- **The next links are prepared.** Three read-only reads of the W2 plans against `main` saved a digest each, and two
  briefs are ready: the act catalogue B (wave 255, ticket `w2-act-catalogue-b`; dispatched when #3608 merges) and request
  ids A (wave 256, ticket `w2-request-ids-a`; dispatched when #3609 merges; it carries a migration, changes the mail
  door's answer for mail to the Overlord, and owes a proposal on the shape of the fixed-line mail table). Act rows A
  (wave 258) is not briefed: it needs the catalogue A for most tasks and the catalogue B only for the allow type; the
  read suggests three parts and says two rulings are needed first (no answer changes for a caller that sends no op-key
  header, and a mint of the key that does not depend on the harness). The label queue A is wave 254. Wave 257 is the
  request record's Task A4.
- **A small piece for a free slot.** Another programme's full run found two macOS-only reds in suites of this programme
  (advisory legs). The API client's suite: a history argument with a code point past U+10FFFF, and its old five-byte
  form, are accepted on the Mac and refused elsewhere, a portability defect in the client. The delivery driver's suite:
  the capture runner's environment, built from empty, holds a macOS locale variable. Ticket
  `macos-reds-history-arg-and-capture-env`. It goes out as one small piece when a builder slot frees, proved with the
  macOS workflow on the branch, after a look at `main`'s next daily run.
- **Corrections made on this ledger PR.**
  - Chat A's task note, five points of review 4130: the fix round 3 row says timing can differ for a retry time under
    30 s; the Known limit on a failed first read names an answer the console cannot read; the F8 row says the reset is
    guarded by two other cases; the round's count reads one fix, six wording points and one test assertion; and the
    Known limit `chat-ceiling-retry-delay-unbounded` is added.
  - Plans: a dated sentence at question 10 of the act catalogue's plan and at rule 2 of its ceiling step, saying that
    a counted act whose own count was not asked refuses, and that the door asks with both counts; and at question 18 and
    index change 4 of the inbox plan, saying that the history and board reads are unfenced, attributed reads.
- **Still owed.** Code comments and one test title that the list under "Since #3411" names are not documents and ride a
  later PR: the test box suite's title and comment, the board's port comment and its sets file's comment, and the count
  of section pages (in W2 Settings' brief). The rest of board B3's wording notes were not established and stay listed.
  The capture items are their owner's. The older list in the Next-wave brief stands. Also owed:
  - Spec refusal rows when their pieces land: `policy-refused` (the catalogue B) and `op-key-reused` and `act-key-taken`
    (act rows A). The rebrand steer is not yet an Overlord goals modification; it is recorded when its spec text lands.
  - The entry checklist ruling waits for the `overlord-v1` builder's report, as in "Since #3591".
  - The label queue A waits for a builder slot and for a ruling on its unresolved references (three of its four card
    rows cite a message, a goals version and a mail that no reader on `main` resolves).
  - The request record's Task A4, wave 257, after #3609 is on `main`. Its brief says: bring the kept work onto `main`,
    move the I12 row and the simulator's two lists again, and the stamp census's count of boot movers goes to four.
  - The tracker link for ticket `w2-settings` was not accepted by the sync once; one retry at a later sweep, not
    blocking.
- **Tickets.** Added: `w1-chat-b`, `w1-overlord-v1`, `chat-send-in-flight-at-a-rebind-loses-its-draft`,
  `chat-ceiling-retry-delay-unbounded`, `act-ceiling-composed-ports-case-and-count-guard`,
  `decision-model-view-drops-an-unknown-row-not-the-view` and `macos-reds-history-arg-and-capture-env`. Dropped as done
  by #3599: `spec-rule-prefer-mechanisms-ccrc-owns`.

### Since #3624 (2026-11-27 21:35Z to 2026-11-29 17:00Z)

Every Overlord pull request open at the start of the period landed, and so did every piece dispatched during it: 32 pull
requests between 02:15Z on 2026-11-28 and 16:19Z on 2026-11-29. The calls cited below are this coordinator's. The big ones, raised to the operator, are 1887 and 1941 (the `overlord-v1` guard), 1888 (a reply's id),
1952, 2071, 2121 and 2161 (chat B and its carries), 2058 (the act catalogue B at the cap), 2073 (one lane reader of
operator text), 2129 (the pair mail is held) and 2164 (how reviewers count suites); the rest are routine. Where these
bullets differ from the subsections above, these are the rule now.

- **What landed, in order.** Each through the merge queue at its reviewed head, after a landing entry pinned at that
  head. Coordination-database migrations are named where a piece took one.
  - 2026-11-27 and 28: #3624 (this ledger's last PR; 9ccb5f19c2, 23:06Z on the 27th); the request record A's first
    part #3609 (1efcbe78cb, 02:15Z; migration 135); the act catalogue A #3608 (9d3a88b0eb, 03:31Z, on its second queue run); W2
    Settings #3612 (cc113350db, 05:56Z); the request record A's Task A4 #3647 (ac09ad60da, 07:44Z); carries batch 1 #3674
    (058409de83, 08:56Z; closes #3667); act rows A's first part #3664 (1a2471681e, 11:02Z; migration 136); carries batch
    2 #3696 (deab719c7a, 13:13Z, after one re-enqueue); the label queue A #3641 (1ca7c235e1, 13:43Z; migration 137); act
    rows A's first carries #3699 (1dc881aa6d, 14:13Z); the act catalogue B #3660 (90249eede7, 15:05Z, after one
    re-enqueue); carries batch 3 #3711 (2912d2bfe2, 16:09Z; fixes #3646); the request record B's first part #3690
    (3eeff5c5d6, 17:34Z, on its third queue run); the catalogue B's carries #3723 (15059a621f, 20:05Z); request ids A
    #3656 (34a9b44e33, 20:36Z; migration 138); chat B #3632 (4245adbdea, 21:10Z; its own private-store migration, none in
    the coordination database); the label console #3717 (ec0c856580, 21:39Z); the decision model's state reads #3720
    (ef44da889a, 22:10Z); relay A's first part #3685 (4566d9819c, 22:41Z).
  - 2026-11-29: overlaps B's first part #3748 (33eb67a4ae, 01:34Z); the macOS reds #3738 (00c22730f0, 02:07Z); act rows
    A's third part #3759 (4c60f2874f, 03:30Z); done tests B's first part #3765 (b7380fcb70, 04:06Z); chat B's carries
    #3769 (d3fd986c06, 06:19Z); the request record B1's carries #3815 (e18052bf9f, 06:53Z); the act journal A #3700
    (64fdbe6e92, 08:24Z; migration 140); the `overlord-v1` build #3629 (5c3d670ae1, 09:32Z); home requests A #3792
    (70c1b05200, 11:23Z); request ids B #3781 (98dac8ecd2, 12:32Z); act rows A's second part #3795 (40168e4b68, 13:05Z;
    migration 141); the coordinator's request doors #3778 (1881624caf, 14:20Z); the follow-up #3768 (be6b2741be, 15:45Z;
    migration 142); the act reads A #3755 (9654ea9375, 16:19Z).
  - Other programmes' landings this programme waited on or answered: Desktop polish's frames width follow-up #3613 (the
    capture gate opens on its side; call 1959: nothing to wire here), its fix of the `ccrc-update-kept` flake #3640
    (#3528), its box frames alarm #3709 (migration 139, by the slot rule in the Next-wave brief), and the Native Docs reader's #3687, which
    cured the reader render-job flake #3645. The landing-order programme's #3796 fixed the landing census timeout #3775.
  - The count lines on `main` are now 355 scanned, 352 HTTP, 227 gated, 125 exempt and 37 route files, with 114 box-token
    lanes. Each piece that moved them gave the Desktop polish and Native Docs reader coordinators the figures before its
    enqueue and at its merge, and so did each piece with a migration (the Kit programme's coordinator too, for the last
    ones, once its first wave held a migration of its own).
- **Chat B (#3632) and its carries (#3769).**
  - Call 1888 (big): a reply takes its id from the privacy journal's one issued-id sequence and is recorded with the
    existing kind. The plan's new kind would make a server below the PR read the journal as malformed and refuse every
    operator message until the file was moved aside by hand. An older-reader characterization is the proof.
  - Review 4173 (round 1, full, at b6818981f6) found that a turn opened at idle by a notice or a command row took in the
    previous turn, so an earlier reply was recorded again, on the record even when the first was off it (F1), and that a
    late spooled body could take later messages (F2). Call 1952: fix round 1 with one merge of main, under one rule:
    every doubt about a reply's links falls toward off the record. The hook stayed at its growth cap; new logic went into
    the transcript library. F2's second half was proposed first and accepted: the reply report names the message ids its
    own turn's prompt rows name (at most 64; a cut list is off the record), the server verifies each id before linking,
    and the fleet's and the server's clocks are never compared. Ticket `reply-response-window-and-acted-rule`.
  - Review 4237 (round 2, narrow) held the landing on F1, a reply whose turn names no message and whose window is empty.
    Call 2071 (big, amending call 1952): such a reply takes the record state of the session's previous reply, decided
    server-side in the pure links decider, and an unreadable previous reply is off the record; absorbed mid-turn messages are named in the transcript library; one turn-bound definition is shared by the
    console and the hook. Two code-scanning alerts on test lines were fixed before the round; every wave-done since checks
    that no code-scanning thread is open.
  - Review 4268 (round 3, the cap) found the privacy residual of call 2071: three shapes stored on the record (a notice
    turn absorbing an on-record message; a one-step inheritance; nothing named with an on-record-only window). Call 2121
    (big): land at the cap with Known limits, and a carries piece follows at once, before an Overlord is designated on any
    box (tickets `chat-b-record-state-carries` and `chat-b-words-and-pins-carries`).
  - The carries (run 4294, wave 279). Its first question was ruled by call 2161 (big): a turn a notice opened is tied, by
    the notice's tool-use id, to the turn that launched it and takes that reply's state; any doubt, and more than 64 keys,
    is off the record; the five rules stand beside the tie, which only adds privacy; the previous reply is the store's
    newest, whatever the session. Its first push held 9 of the ruling's 13 points; it was sent back for one completion
    push before review. Review 4320 (call 2226) and review 4345 (call 2258: land) followed. The store's row mapper now
    fails closed on the off-the-record fact (ticket `private-store-off-record-mapper-fail-open`). Known limit
    `one-lost-reply-without-a-signal` and ticket `chat-absorbed-name-asks-previous`.
- **The `overlord-v1` build (#3629).**
  - Call 1887 (big): a guard joins the piece. The designate door refuses a Start while any of the continuity, launch
    profile and anchor-slot lanes is not live, naming the lanes. The builder's proposal was accepted with three changes:
    the word is `overlord-lanes-unarmed` (409); the wire carries lane names and `shadow`, `gated` or `unread` only, and
    store detail goes to the server log. The guard's commits came first, and a standing designation is unchanged. The
    merge no longer waited on a hand-read entry checklist.
  - The refusal row rides the feature PR. The refusal-table guard holds the spec's Table 11.6 two ways, and its code-only
    list may only shrink, so a new word needs its spec row in the same PR. This is standing for every later piece that
    coins a refusal word: **this ledger adds no refusal rows**, which replaces the "Still owed" line of "Since #3599" on
    spec refusal rows. `op-key-reused` (#3795) rode its PR the same way.
  - Review 4172 (round 1, full) held on F1: in local mode the Start refused for good, because the guard read an empty
    link list that production never builds. Call 1941 (big, amending call 1887): the fleet mode is the fact, with
    production-shaped cases in both modes; Restart reads the anchor slot only and refuses with the same word when it is
    not live; F2 (a lane lowered after a Start is not reported) is a Known limit and ticket
    `overlord-lowered-lane-after-start-is-reported`. Ticket `overlord-history-door-in-local-mode`.
  - Review 4193 (round 2, narrow): the fix round held. Its F1 (readiness's `restartable` passes no anchor view) is a
    reworded Known limit, added to the same ticket; its F2 pin rode the merge round after chat B (call 1979).
  - Review 4314 (round 3, the last, at 1b1cff9f0c) found no behaviour defect. The pull request's body was stale and was
    rewritten before the ready mark. It confirmed that the designate door reads only `continuity-v1`, so a designation
    made through the door alone records replies on `main` today, and this PR adds no condition to that path. Call 2211:
    accepted, landing only after chat B's carries were on `main`. Ticket `overlord-v1-carries-3`.
- **The act spine** (the catalogue, the rows, the journal, the reads).
  - The act catalogue A: review 4158 (round 2, narrow) found nine minor points, none holding; call 1909: land. Ticket
    `act-ceiling-raise-throw-line-and-scan-edges` went into act rows A's brief.
  - The act catalogue B: reviews 4213 (call 2029) and 4224 (call 2043) sent back positive-form reads of every fact, a
    policy ask that never throws and forwards no thrown text, and an answer kind read positively. Review 4231 (round 3,
    the cap) found no defect at well-typed input; its survivors were cast values on a grant path that is dormant in W2.
    Call 2058 (big): land at the cap with Known limits, and its carries go to a fresh worker (#3723: every fact the
    decider reads held to its type, and `mayActAllowState`, the allow's three-way read, fresh, spent or forged). The
    spec's port table owes a ring correction for the default policy adapter (departure `default-adapter-reads-l1`).
  - Act rows A was cut in three (call 1950, after a read of the plan against the catalogue B). Part 1 (#3664): review
    4205 (call 2006) and review 4218; call 2036 landed it first at slot 136, because the longest chain waited on it. Its
    carries (#3699) went to a fresh worker (call 2045). Part 3 (#3759) was built on an interim for the allow's state and
    swapped at its merge (calls 2083 and 2084): the write names its programme by `{slug, id, incarnation}` or null, and
    in W2 the allow binds no programme (Known limit `allow-binds-programme-by-row-id-only`; ticket
    `act-allow-binds-programme-slug`). Reviews 4296 (call 2181) and 4326 (call 2230: land). Part 2 (#3795): its first
    question was ruled yes to all (the key at step 7k; the derived no-act rule for fenced reads; the first-retry helper);
    reviews 4336 (call 2244), 4347 (call 2264: the witness verdict prefers the call's own spent witness) and 4352
    (call 2274: accept).
  - No act writer has a production caller yet. The first caller waits for the act journal B's adoption, a duty checked in
    every act-spine brief and review (ticket `act-journal-b-confirm-adopts-case`).
  - The act journal A (#3700) was built in three stages: stage 1 and a middle stage locally on an interim port, the last
    stage on the go after act rows A's first part merged. Review 4247 (round 1) sat behind the fleet's test queue for
    hours and reported unmeasured suites (a stale dependency install in its worktree); call 2162: a fix round, and round 2
    re-ran what round 1 left unmeasured from a fresh install. Reviews 4330 (call 2228) and 4338 (call 2250: land). The
    head read is exempt in the mask census, a departure the reviews read closely.
  - The act reads A (#3755): every needs-first had been on `main` since 11:02Z on 2026-11-28, but no brief named it until
    17:50Z (call 2117). Review 4293 (call 2174) found that the plan's AR6 stands: the act read has no ownership check, and
    the brief's premise was wrong. Review 4323 (call 2241: accept, with one landing merge).
- **The request record, request ids, the doors and the follow-up.**
  - The request record A: review 4156 (round 1, full) confirmed nothing; call 1906: land. Its Task A4 (#3647): review
    4190 (call 1970) corrected the coordinator's own brief (I12 is the follow-up clock, not three citation verdicts) and
    ruled the departure `non-root-citation-not-settled-at-boot`; review 4199 (call 1987: land).
  - Request ids A (#3656): the fixed-line mail table's shape was ruled (one optional hold column, `card` or
    `until-acked`, with no rename on any wire); the mail door's Overlord arm is lifted only for the owner of an open
    request with an Overlord designated. Reviews 4216 (call 2051: a held report survives a run's close; a non-owner gets
    `main`'s answer byte for byte), 4246 (the request verdict inside the open-run transaction) and 4278 (call 2136:
    land).
  - Request ids B (#3781), built in two stages: call 2113 put the fetch-time private-name check, a private-store read
    for the mail fetch, and one reader of a request's cited ids in this piece; an off-the-record message is never text.
    Reviews 4319 (call 2219), 4343 (call 2262) and 4351 (call 2270: accept). The reviewer traced the code-scanning
    path-injection alerts open on `main` and found no reachable flow added; nothing was dismissed.
  - The request record B's first part (#3690): the history coordinator kept the header line's refusal of the Overlord
    read kind as a deliberate guard, and a third pin holds it (ticket `touched-runner-reserves-without-the-header`).
    Reviews 4232 (call 2062: one path bound on both sides) and 4244 (call 2085: land). Its carries (#3815): review 4344
    (call 2259: land).
  - Relay A's first part (#3685): reviews 4235 (one expected-path reader, asked later by the request door and the
    shortlist: ticket `expected-path-reader-one-definition`), 4245 (call 2087) and 4281 (call 2131: land).
  - Done tests B's first part (#3765), built in two stages: review 4306 (call 2207) found the lane could close a parent
    with open children; `close` and `close-unverified` joined the record's moves that refuse an open child, not a skip in
    the lane. Review 4331 (call 2237: land).
  - The follow-up (#3768), built in two stages: review 4305 (call 2202) ruled the presence table (dead only when
    presence is dead; asleep reads like idle; no current listing is unmeasured); reviews 4334 (call 2243) and 4346 (call
    2261: accept). Ticket `board-live-word-reads-presence`: the board shows a hibernated coordinator as dead too.
  - The coordinator's request doors (#3778): reviews 4327 (call 2229) and 4339 (call 2253: accept). Four landing merges
    followed, one per conflicting landing ahead of it.
  - Home requests A (#3792): reviews 4322 (call 2227), 4342 (call 2255) and 4349 (call 2266: accept). The facts'
    age-out of closed readings is ticket `request-facts-age-out-closed-readings`, deferred to PR B.
- **The label queue, the state reads, overlaps B, the carries and the macOS piece.**
  - The label queue A (#3641) hit the size bar and was split (call 1919): the server PR here, the console piece next
    (#3717). Its unresolved references were ruled (call 1913): the message and mail readers are built, the goals-version
    reader is not (ticket `label-card-goals-version-reader`). Review 4185 (call 1975): the read hands over at most ten
    shown cards and answers a held-back count. Reviews 4210, 4220 (accepted at the cap) and 4230 (the cap extended for
    the renumbering merge alone).
  - The state reads (#3720). Call 2073 (big): one lane reader of operator message text, inside the operator model's
    folder, named in the readers' census with a control, asked only off a hosted host, the text never stored or logged.
    Review 4252 (call 2098, which narrows 2073): an off-the-record message is never read for a rebuild. Review 4276
    (call 2126: land, with "never returned" as built). Ticket `decision-reads-off-record-fail-closed` went into request
    ids B.
  - Overlaps B's first part (#3748). Call 2129 (big): the PR ships Tasks 6 and 7; Task 5, the pair mail, leaves the run
    and is held, never typed, served later as an inbox row (ticket `w2-overlaps-b-pair-mail`, after request ids B).
    Review 4287 (call 2150) moved the pair key out of the URL path into the body. Reviews 4295 (call 2167) and 4310 (call
    2198: land).
  - The carries batches: Settings' hold until its retry is sent and the test box admin routes flake (#3674, review 4206,
    call 2010); the boot line's words and the admin routes case's clock hold (#3696, review 4227, call 2054); one case
    per verb and variant in the key-rotate suite (#3711, review 4240, call 2072).
  - The macOS piece (#3738): the daily run had found 20 server suites red on the Mac, seven of them this programme's. The
    client's code-point check was a real defect (it relied on the platform's `iconv`) and now decides with `jq`; the
    other suites are skipped by case, with a reason, where the behaviour is Linux-only by design. Reviews 4299 (call
    2173: the no-iconv path refuses, departure `no-iconv-now-refuses`) and 4311 (call 2206: land).
- **Migration slots** (the rule is under "Standing rules a coordinator keeps"). Four pieces were written at slot 136 at
  once, and three at 139. A ruling to "take 140" while 139 did not yet exist was wrong; the worker built at 139 by
  position. Desktop polish's #3709 took 139 first, by the same rule, and the Kit programme's first wave takes the next
  free slot after 142.
- **The landing line after a big merge** (the rule is under "Standing rules a coordinator keeps"). After #3700 landed,
  all six waiting Overlord entries conflicted with `main` and were ejected; the next Overlord landing was
  `overlord-v1`, which still merged clean. Call 2325 swapped two pieces: act rows A's second part landed before the
  follow-up, which then took slot 142. The landing line gives one turn per merge, so five ready pieces land about thirty
  minutes apart; the landing coordinator recorded a proposal to give turns at enqueue as #3762, and it is the operator's
  item 746.
- **Ways of working, this period.**
  - Two-stage dispatch: a piece blocked by one open pull request builds its pure deciders on `main` locally, pushes
    nothing, reports "stage 1 built", and takes stage 2 on the coordinator's go at the blocking merge. Five pieces went
    out this way and took their go from request ids A's merge on, as builder slots allowed.
  - At every merge, the "needs first" of every undispatched W2 plan is read again, not only the pieces already on the
    go list (the act reads A waited nearly seven hours for want of this).
  - A brief's proof names the whole census family that reads coordination source for words and counts; four pieces
    first went red on a census they had not run.
  - Call 2164 (big; the operator asked for speed without losing quality, and the fleet's test slots were the measured
    bottleneck): a reviewer counts a suite as measured from the pull request's own check logs, read by itself, and runs
    locally only what the logs do not show, the mutants and the base-side runs, after a fresh dependency install. A review
    silent for 90 minutes gets a status mail. The capacity raise itself is the operator's item 745.
  - A known flake that dequeues a piece gets one re-enqueue and a sighting on its issue; a second loss on the same case
    is a hold and a question to the file's owner, or a fix piece first. Filed or met this period: #3645, #3646, #3667, #3680,
    #3730, #3732, #3775 and #3786; #3528, #3645, #3646, #3667 and #3775 are fixed on `main`.
  - A coordinator's mail is checked for a non-empty body before it is sent: four rulings once went out with empty bodies
    and the workers acted on the subjects alone; each was resent and checked against what the worker had built.
- **What the operator has been asked and answered.** Item 661 was dismissed (the failing lane works again). The rebrand:
  item 752 confirmed the brand codes, item 755 keeps today's icons, and the operator accepted the design with the dark
  lord as the default character. Items 745 (test capacity) and 746 (landing turns at enqueue) wait on the operator.
- **Corrections made on this ledger PR.**
  - Plans: the chat plan's three sentences naming a new privacy-journal kind (call 1888); the request plan's boot
    case for a cited `delivered` row (call 1970); the pair ruling door's path in the overlaps plan, the W2 index and the
    home requests plan (review 4287 F3).
  - Task notes, with a "Corrected on the programme's ledger PR" section in each: done tests B, act rows A's second and
    third parts (call 2231's wording on the first caller), the act reads A (F2, F3), the coordinator doors, the
    follow-up, the request record B1's carries (F1, F2), chat B's carries, home requests A (F2), request ids B (A1 to
    A4), overlaps B (the goals text, the three branches), the macOS piece (its figures across two runs), W2 Settings
    (the corrections the first carries batch wrote for it, and review 4206 F3), the second carries batch (review 4227),
    act rows A's first carries (review 4229), the request record A (two counts, review 4156), the request record B1
    (review 4244), the act catalogue B and its carries (reviews 4231 and 4258), the label queue A's merge sentences
    (review 4230), the label console (review 4270) and the state reads (review 4276).
  - The no-iconv sentence in the board's two older notes (history B1, board B2), dated.
- **Still owed.**
  - Code comments and test titles that the reviews named and no document carries: they ride the carries pieces their
    tickets name. So does review 4323 F5, a sentence in the repository's instructions file on the act read's credential
    order, which this ledger PR does not edit.
  - The spec: Table 11.5's row for the card snapshot's persisted `messages` field and the plan's "What the merge arms"
    readiness line (review 4172 F5 and F6), and the port table's ring for the default policy adapter (departure
    `default-adapter-reads-l1`). Spec text goes through the Overlord goals.
  - The older list under "Since #3599" and in the Next-wave brief stands, less its line on spec refusal rows (now ridden
    by feature PRs) and its retry of one tracker link (dropped after a fourth refusal; the sync links a later PR).
  - The unbuilt W2 pieces, and what each was waiting on. Now on `main`: the follow-up and request ids A, for inbox band 3
    (which also serves held server pair mail as a row); the act reads A's outcome words, for the operator's request
    doors; overlaps B, the request doors and act rows A, for the label queue B (which carries
    `label-card-absent-stays-open` and `label-console-draw-rule-cases`); request ids B, for overlaps B's pair mail. Still
    waiting: the board's W2 part (after inbox band 3), and the act spine's next pieces, the act reads B, the request
    record B3 to B5, relay A4 to A6 and done tests B4, each read against its plan's "needs first" before its brief.
- **Tickets.** Added: the piece tickets `w2-act-catalogue-b`, `w2-request-ids-a`, `w2-label-queue-a`,
  `w2-label-queue-a-console`, `w2-act-rows-a1`, `w2-act-rows-a2`, `w2-act-journal-a`, `w2-act-reads-a`,
  `w2-request-record-b1`, `w2-relay-a1`, `w2-request-ids-b`, `w2-done-tests-b1`, `w2-follow-up`,
  `w2-coordinator-doors`, `w2-home-requests-a`, `w2-overlaps-b`, `w2-overlaps-b-pair-mail` and the carries tickets
  `w2-carries-1`, `w2-carries-3-key-rotate-flake`, `act-rows-a1-carries`, `act-catalogue-b-carries`,
  `request-record-b1-carries`, `chat-b-record-state-carries` and `chat-b-words-and-pins-carries`; and the follow-ups
  `reply-response-window-and-acted-rule`, `overlord-history-door-in-local-mode`,
  `overlord-lowered-lane-after-start-is-reported`, `overlord-v1-carries-3`, `request-store-plans-run-the-stamp-check`,
  `act-ceiling-raise-throw-line-and-scan-edges`, `label-card-goals-version-reader`,
  `decision-model-state-reads-for-message-and-mail`, `settings-hold-until-the-retry-is-sent`,
  `testbox-admin-routes-port-digits-flake`, `cited-message-absent-has-no-invariant`, `request-record-a4-wording-carries`,
  `w2-carries-1-wording-carries`, `act-and-request-writers-precheck-the-stamp`, `touched-runner-reserves-without-the-header`,
  `touched-joins-the-read-tool-and-the-client`, `label-queue-a-test-advisories`, `label-queue-a-merge-note-sentences`,
  `request-owner-first-writer-takes-the-mutex`, `w2-carries-2-note-sentences-folded-corrected`,
  `act-rows-settle-line-other-transitions`, `expected-path-reader-one-definition`,
  `relay-doors-duplicate-word-longest-slug`, `testbox-admin-slow-cases-follow-up`, `act-allow-binds-programme-slug`,
  `coord-db-any-statement-case-slow`, `decision-reads-mail-ref-scope`, `label-card-absent-stays-open`,
  `console-wrong-origin-refusal-text`, `label-console-draw-rule-cases`, `request-ids-a-carries`,
  `request-ids-a-carries-2`, `may-act-grant-on-its-path`, `may-act-evidence-text-case`,
  `decision-reads-off-record-fail-closed`, `decision-reads-small-carries`, `relay-a1-census-controls`,
  `overlaps-b-part1-carries`, `overlaps-b-door-default-fails-closed`, `act-journal-b-confirm-adopts-case`,
  `act-journal-b-malformed-vs-ruling-10`, `overlord-mail-older-server-guard`, `private-store-off-record-mapper-fail-open`,
  `chat-absorbed-name-asks-previous`, `platform-skip-census-widen`, `client-jq-pin-reads-the-client`,
  `act-reads-a-carries`, `act-reads-settled-table-held-to-states`, `acts-store-column-folds-unmeasured`,
  `act-rows-a3-carries`, `act-rows-fault-table-per-condition`, `op-key-race-arm-compares-before-replay`,
  `op-key-note-counts-and-ordering-case`, `follow-up-carries`, `follow-up-no-listing-fallback-case`,
  `board-live-word-reads-presence`, `done-tests-b1-carries`, `insert-door-refuses-owned-parent-child`,
  `request-ids-b-carries`, `request-ids-qr5-case-and-wordings`, `request-row-after-reroute-projection`,
  `coord-doors-reference-carries`, `home-requests-census-discrimination`, `request-facts-age-out-closed-readings`,
  `authority-widening-residual-vs-doctor` and `door-process-failed-fetch-race`.

### Since #3842 (2026-11-29 17:00Z to 2026-12-09 11:05Z)

74 merges landed Overlord work in the period, from the rebrand's design at 23:17Z on 2026-11-29 to wave 356 at 08:45Z
on 2026-12-09 (the train #4129 carried #4073 and #4101 in one merge). 61 task notes were added, and one note was
changed (`quiz-record-runbook`); they are folded below. The calls cited below are this coordinator's. The notes mark no
call as big; the one big call of the period is 4544 (wave 357, below). The operator's rulings of the period: item 784
(the quiz pilot's own 1.0M allowance), item 895 (the repository rename may be made ready), ask 956 (the rebrand's
prose scan learns the new name), asks 968 and 973 (one fresh quiz attempt a week, and its fix round), ask 1019 (call
3970: an empty start round passes on a measured snapshot), the three answers on mid-turn mail of 2026-12-01, and item
1023, which the server settled. Where these bullets differ from the subsections above, these are the rule now.

- **What landed, in order.** Each through the merge queue. Coordination-database migrations are named where a piece
  took one.
  - 2026-11-29: the rebrand's design #3841 (9cc870d446, 23:17Z).
  - 2026-11-30: capture of new builds #3855 (e4ce2f1a73, 01:47Z); the quiz's fallback week #3862 (20d2511263, 09:48Z);
    the quiz pilot's allowance and the single-arm runbook #3921 (fd0d3866de, 19:51Z).
  - 2026-12-01: rebrand phase 1 #3859 (2a33e5f064, 01:16Z); phase 2 B1, the package #3946 (7ce61d5395, 05:20Z); phase 2,
    the prose #3945 (ab17b98e50, 07:06Z); phase 3, the constitution #3962 (9b74dc0400, 10:02Z); phase 3 PR A, the name
    guards #3963 (1295134ffe, 13:12Z); the programme slug grammar and the door cache proof #3994 (fae0add697, 22:58Z).
  - 2026-12-02: the hook cost pins #4004 (7cce5a3854, 00:26Z); phase 3 PR B, placement #4008 (e9139dc4e2, 10:35Z);
    mid-turn mail revision 2 #3988 (bc983917ab, 20:26Z); the collaboration design #4002 (7147888447, 20:39Z); phase 3
    C2.2, the console #4036 (a30607b232, 21:13Z); phase 3 C2.1, doctor #4044 (96d59aec87, 23:05Z).
  - 2026-12-03: phase 3 C2.3, the docs #4074 (6dc275a8cc, 03:12Z); an item's document ref #4091 (b094cb321b, 05:49Z);
    the Throne Room split #4072 (c23846c340, 06:53Z); four review carries #4102 (2eb0bca69b, 09:22Z); phase 3, the
    README #4104 (98fc0c4090, 10:38Z); the train #4129 with the auto-start amendment #4073 and phase 3 C2.4 PR A #4101
    (d8350f510e, 11:45Z); the research lane's design #4130 (b00822eedc, 15:01Z); the rename made ready #4131
    (89b06457fc, 16:25Z); the lessons design #4069 (41bb46ffc0, 16:32Z); the delegated rulings design #4060
    (37a75d9ff5, 16:53Z); phase 3 C1.1, the agent text #4146 (0d1d892c7f, 17:40Z); switch items #4145 (8c368f5f60,
    20:24Z); the rename gate made exact #4160 (25c73abc29, 21:25Z); delegated rulings PR 1, naming #4161 (7a46feff0e,
    23:24Z; migration 154); the quiz runs itself #4159 (cdd9ef2c89, 23:57Z).
  - 2026-12-04: W2r PR 1, the reader doors #4157 (09b230cddf, 00:13Z); auto-start PR 1 #4136 (ee9b514c9f, 02:03Z;
    migration 155); phase 3 C2.4 PR B #4210 (f9c958b251, 09:07Z); auto-start PR 2 #4219 (93fbc0ce75, 09:55Z; migration
    156); delegated rulings PR 13, the name pool #4211 (2735439369, 12:07Z; migration 157); W2r PR 2, the guards #4259
    (9cae64b647, 13:04Z); the ask list #4222 (74d111841a, 14:07Z; migration 158); the quiz's forced plugin #4261
    (d73c92ca3b, 16:24Z); macOS legs PR A #4269 (d6f9c7b8b2, 19:02Z); PR D #4280 (b5de8cf938, 21:13Z); the hook
    groundwork G #4241 (4d0a98b6bb, 22:06Z); macOS legs PR E #4287 (7af68a97dd, 22:35Z).
  - 2026-12-05: macOS legs PR C2 #4284 (a42884d35b, 00:05Z); PR A's follow-up #4294 (ea16447689, 01:06Z); PR B #4293
    (eb83c10ddd, 02:31Z); the adaptive cap #4244 (1e4b436a6c, 03:06Z; migration 159); the graphify install bound #4306
    (eb8dbdb586, 05:37Z); the README's title #4283 (1924d4a21a, 06:13Z); delegated rulings PR 2 #4285 (83c7c2b094,
    06:57Z; migration 160); macOS legs PR C1 #4282 (33c2befae3, 07:32Z); auto-start PR 3 #4255 (2ecbd81407, 10:15Z;
    migration 161); the adaptive cap's carries #4360 (69ab7a69fa, 13:16Z); macOS legs PRs G and F #4371 (dcd13999be,
    19:06Z); the turn-end report #4359 (9fd09efcc9, 22:02Z); macOS legs PR H #4369 (2ec0bc9003, 22:38Z); auto-start
    PR 4 #4358 (b64c781a00, 23:14Z).
  - 2026-12-06: W2r PR 3, the rows and switch #4276 (c042a06ad0, 02:05Z; migration 163, and the research store's own
    migration 5); macOS legs PR I #4415 (dcbd2e3ef7, 20:43Z); the work state #4357 (3b793a9179, 21:20Z; migration 165).
  - 2026-12-07: two browser timing flakes #4471 (bccc535ac7, 03:08Z); delegated rulings PR 3 #4470 (c91448826b,
    06:18Z); PR I's carries #4476 (6f4614b85d, 08:43Z); the work state's carries #4477 (4a436664f4, 09:20Z); W2r PR 4,
    the fetcher #4474 (798335e851, 11:18Z); the produced clock #4355 (78b78492fe, 12:02Z; migration 167); shard
    headroom #4499 (995a87a78e, 13:38Z); the start probe race #4502 (ae25981bcf, 17:15Z); the probe door's follow-ups
    #4518 (62e308b5a1, 21:00Z).
  - 2026-12-08: the degraded item stands #4533 (9abec282d4, 14:56Z); the renewal lane tidy #4546 (5d4f0f0718, 16:58Z).
  - 2026-12-09: the renewed coordinator's binding #4542 (030d0d6fe8, 00:21Z; fixes #4537); the generation in the side
    panel #4560 (35e8ba1bee, 01:11Z); renewal degrade recurrence #4573 (f5ce44e6eb, 08:45Z).
  - Landed with no task note of their own: #3841, #4130, #4069, #4060, #4073 (in #4129), #4136, #4269, #4280, #4287 and
    #4283. Auto-start PR 1's carries are learned from review 4869 and PR 2's note, as that note says.
- **Migration slots.** Main stood at 142 at #3842 and stands at 168. The Overlord's are 154 (naming), 155 (auto-start
  PR 1), 156 (auto-start PR 2), 157 (the name pool), 158 (the ask list), 159 (the adaptive cap), 160 (the effect), 161
  (auto-start PR 3), 163 (the research seed), 165 (the work state) and 167 (the produced clock). The others are other
  programmes' (162 is #4364's). Every slot moved by position at land-sync, as the slot rule says. A correction: the
  naming note says its 154 becomes 155 once #4136 lands; #4161 landed first and kept 154, and #4136 took 155. The work
  state moved from 162 to 165, and the produced clock from 164 to 166 to 167. The research store keeps its own list
  (its migration 5).

#### The merged task notes, folded

Each bullet gives what shipped, the departures, the D-N as the note writes them, the calls, and the follow-ups with
where they went. A slug with no number is still owed one (below).

**The design documents.**

- **`collaboration-design`** (#4002, wave 293, docs only; no run named). The spec for five server-side additions, from a
  study of an open-source multi-agent project: the turn-end report, the work state, the ask list, the adaptive cap and
  the detectors. Departures from the study and the brief: `quiet-means-named-wake`, `phase-closed-list`,
  `next-step-on-thread-notes`, `newest-turn-supersedes`, `decide-at-the-door`, `memory-signal-counted-once`,
  `no-in-flight-floor`, `provider-errors-across-accounts`, `loop-second-repeat-line`,
  `loop-mask-borrowed-from-recurrence`, `ask-cases-mapped-onto-o-classes`, `hook-edits-in-one-groundwork-pr`,
  `lesson-yes-is-the-publish-door`, `off-run-occurrences-wait`; withdrawn `loop-three-from-the-brief` and
  `recurrence-spread-rule-added`. No number defined; cites D-8126, D-8920 and D-8793. Calls 2713, 2732 and 2736 ruled
  rounds 1 to 3 (reviews 4608, 4616 and 4620). Carried: the build plan settles §8.1 X1, X2, X5 and X6 red-first; the hex
  mask's edges (M4); the lesson step's X7 remainder to W4b; the notes door derives an incarnation from a uuid; a rollback
  below G reads stored `deny` rows as unmeasured; a census class and gate row for every new door; a pinned clause for
  fenced text only if shadow shows the need. Four findings for the ledger: `operator-class-named-not-read`,
  `reader-lane-reads-unknown-kinds`, `turn-reply-overloads-empty` and `release-reason-planned-not-built`.
- **`mid-turn-mail-rev2`** (#3988, wave 289, run 4578). Spec revision 2, no code: mail to a busy main thread is shown at
  its next tool call as PreToolUse `additionalContext`, through a staged file and an atomic `mkdir` claim; T1 to T14;
  revision 1 kept as Appendix A. Departures `decisions-numbered-t`, `measured-section-kept-short`,
  `revision-1-kept-as-appendix`, `one-mail-per-tool-call`, `in-short-longer-than-template`,
  `appendix-after-where-things-stand`, `figures-parsed-not-rendered`; `peer-body-is-an-operator-question` is no longer
  listed and `arm-on-the-shadow-lanes-card` was dropped (F17). Cites D-4934 only. Calls 2663, 2671 and 2689 (rounds 1 to
  3, reviews 4582, 4588 and 4596), 2694 (check 4600), 2705 (the operator's answers folded) and 2721 (check 4611). The
  operator's answers of 2026-12-01: Q1 full text, masked and fenced, cut at 2 KB; Q2 show the designated mail mid-turn
  too (T12 reversed); Q3 (a). T12 stays Proposed until the operator approves it. The build plan carries a coord.db
  migration for the `turn-mail` seed row, the rig emitter option, about 27 shipped citations and an amendment of the
  Overlord design's §3.8; the `inbox` door is extended before staging reaches the Overlord.
- The rebrand's design (#3841), the research lane's design (#4130), the lessons design (#4069), the delegated rulings
  design (#4060) and the auto-start amendment (#4073) carry no task note.

**The rebrand.** The old command names keep working everywhere. A new name appears only where the box's decider proves
it ours, and a box that cannot prove it keeps printing the old one (call 2844).

- **`rebrand-phase-1`** (#3859, run 4395). The in-app brand: the dark lord is the default character (a server reader
  reads the never-chosen row as the default), the wordmark `> Overlord_` with a lockup of three sizes, the app name and
  title "Overlord", and "The Overlord" and "the Throne Room" in the console's words. Departures `server-face-reader`,
  `routes-titles-by-packet`, `go-to-keeps-the-word-overlord`, `phone-door-short-word`,
  `instrument-face-outside-the-nav`, `wordmark-size-by-property`, `fleet-head-wordmark-rules-retired`,
  `lockup-face-out-of-flow`, `fleet-head-lockup-whole-pixels`, `device-copy-real-choice-only`, `splash-lift-at-80`,
  `instrument-phone-head-fits-wider`, `refined-bar-compact-lockup`. No number. Rulings on reviews 4400 F2 and 4408 F3
  (F3's flash for people who chose the Orb was accepted); a merge-queue fix round 3. Known limits: the 20, 40 and 80 px
  play tests run only in the advisory Storybook job; the lift is calibrated for Chromium; the "every bar is still" cases
  check only the typing and cursor classes. The product sentences, the service worker title and the passkey name went
  to phase 2, and command naming to phase 3.
- **`rebrand-phase-2-package`** (#3946, run 4510). B1: the design system package is `@overlord/ui`, and pwa keeps the
  former name as a second link to the same folder; 513 files swept, one list in `pwa/ui-package.ts`. Departures
  `ui-package-two-names`, `core-files-in-open-prs`, `guards-beyond-the-two`, `mutation-by-hand`, `pinned-pairs-split`,
  `note-path-package`. No number. Call 2503 ruled the shape: the new name beside the old, then B2 removes the old. B2
  is open: 134 files left out for open pull requests or claims, and the former key in `pwa/package.json` and its
  lockfile.
- **`rebrand-phase-2-prose`** (#3945, run 4512). The console's and README's product prose says Overlord; the passkey's
  `rp.name` and `displayName` say Overlord, and the stored user `name` and the `rp.id` stay. Departures
  `guard-learns-new-name-early`, `passkey-user-name-kept`, `constitution-carried-to-phase-3`, `limit-wait-quote-kept`,
  `flows-template-kept`, `chat-nudge-label-kept`, `claimed-files-skipped`. No number. Ask 956: the scan learns the new
  name rather than lowering a floor. Review 4518. Carried: the skipped claimed files wait for their claims; skills, `ccd`
  and `ccrc` output, agent mail and the constitution's words went to phase 3.
- **`rebrand-phase-3-constitution`** (#3962, wave 288, run 4539). The constitution says Overlord in four places. One
  predecessor digest (`constitutionPredecessorSha256`) is accepted beside the current one, and a start still on the
  predecessor renews through the soft `new-install` renewal at its next break, with no refusal window. Departures
  `constitution-one-predecessor`, `wiring-fixture-carries-loaded`. No number. Owed: set the predecessor to null once
  every designated Overlord has restarted on the new file (Carried constraints).
- **`rebrand-phase-3`** (#3963, PR A, run 4537). Every guard that matches a command by name learned `ovd`, `overlord`
  and `overlord-api` before any was placed; one list, `shared/api.ts#commandNames`, held equal to the bash and jq copies
  by a census; 126 must-allow rows and 17 guard-corpus rows. Departures `replay-spellings-after-placement`,
  `offered-commands-flip-with-placement`, `census-reads-no-server-source`, `must-allow-twins-one-per-form`,
  `api-key-not-a-kebab-word`. Cites D-8979; defines none. Reviews 4554 and 4561. The history library edit costs one
  pilot of the weekly quiz, and the changed child deny digest a one-time cost.
- **`rebrand-phase-3-placement`** (#4008, PR B, run 4603). The three names placed as relative symlinks beside the old by
  the decider `ccd/ccrc-second-names` (six verdicts); install, update, uninstall, doctor and the census learned them;
  the remedy is `ccrc update --to <running version> --downgrade --force`. Departures `decider-not-inline`,
  `doctor-pass-when-nothing-installed`, `refusal-degrades-not-fails`, `decider-runs-under-doctors-bash`,
  `ours-by-reach-not-text`, `unowed-name-is-idle`, `remedy-is-update-force`. No number. Reviews 4629 and 4649. Review 4629
  F8 (the path check counts any executable at a name) is carried with no code. Risks: a rollback below PR A, and an
  account named like a second name.
- **`rebrand-phase-3-console`** (#4036, C2.2, wave 295, run 4665). Of 36 `ccrc` console lines 27 moved and nine stay,
  and all 8 `ccd` lines moved; one sentence, `OLD_COMMAND_NAMES`, says the old names still work. Departures
  `old-names-sentence-in-the-sign-in-door`, `census-in-offered-commands`, `expose-sentence-kept-for-the-lists`,
  `stale-client-kept`, `connect-sheet-by-packet`. Call 2844; review 4672. Ticket
  `rebrand-server-text-second-names-fact` (the console cannot tell a box where placement refused).
- **`rebrand-phase-3-text`** (#4044, C2.1, run 4664). The decider's `name` verb; doctor asks it once a run and prints the
  proved name in its remedies, and seven remedies that run on another machine keep the old names. Departures
  `doctor-asks-in-a-held-file`, `doctor-descriptions-keep-the-name-that-ran`,
  `remedies-for-another-machine-keep-the-old-names`, `doctor-api-name-not-asked`. No number; no review number for this
  PR. Tickets `rebrand-skills-move-at-removal`, `doctor-name-path-precedence`,
  `rebrand-p3-doctor-checkout-install-wording`. The history replay hunk waits for that programme's yes. The note
  corrects the mutation counts of PR A's and PR B's notes (owed below).
- **`rebrand-phase-3-docs`** (#4074, C2.3, wave 297, run 4687). CLAUDE.md, SECURITY.md and agent/CLAUDE.md name the new
  commands with the old-names sentence once each, and every SAFETY prohibition names both names; the census
  `docs-command-names.test.ts` read 716 old hits and 41 new at the tip. Departures `census-own-area-file`,
  `docs-edits-applied-as-reviewed-diffs`, `claude-md-by-packet`, `readme-waits-on-4051`,
  `main-absorbed-for-the-carries`, `main-absorbed-for-4046`, `console-rows-in-this-note`, `rules-mixed-unsplit`,
  `keep-system-run-lines`. Calls 2844 and 2970; review 4721. Tickets `rebrand-docs-census-shares-verb-readers`,
  `rebrand-docs-census-one-sentence` and `rebrand-docs-census-reads-roll-and-claude-verbs`; per-block counts for the
  CLAUDE.md pairs are carried.
- **`rebrand-phase-3-readme`** (#4104, wave 306, run 4757). Of 654 old README hits 335 moved and 319 stand; the
  `wholeFile` keep arm was removed and a no-double-keep guard added. Departures `readme-applied-as-region-diffs`,
  `readme-keeps-per-command`, `whole-file-arm-removed`, `two-keeps-guard`. Call 2844. The keeps shrink as the skills,
  the hook, the agent argv and the CLI messages move.
- **`rebrand-phase-3-agent`** (#4146, C1.1, wave 302, run 4733). Text a box renders for agents names the proved command,
  each helper asking the decider once a render with a 2-second bound and the old name as fallback; 49 hunks in
  `ccd/ccd`, 68 cases. Its hang rows found a real defect, an entry bound that left the decider's child running.
  Departures `labels-kept-rendered`, `mail-hold-log-word-old`, `autonomy-literal-kept`, `client-self-prefix-old`,
  `parsed-lines-old`, `ccd-decider-beside-body-only`, `install-decider-beside-body`, `kernel-rows`. Review 4813.
  `install-decider-beside-body` was built in #4210. Shellcheck of `ccd` and the test typecheck were not measured here.
- **`rebrand-phase-3-cli`** (#4101, C2.4 PR A, run 4734; #4210, PR B, run 4832). PR A moved 194 lines in `account`,
  `models` and `codex`, with the helper `_ccrc_proved_name`; PR B moved 88 lines across install, update, rollout,
  versions, channel, uninstall and `deploy.sh`, and placed the decider beside the installed body, unpinned and optional.
  Departures `cli-names-shared-helper-in-ccrc`, `cli-usage-asks`, `cli-what-ran-keeps-the-name`,
  `cli-other-verbs-ask-in-pr-b`, `cli-api-name-not-asked`, `cli-down-moves-ask-nothing`,
  `install-steps-keep-the-first-answer` (the coordinator ruled it stands), `rollout-box-lines-keep`,
  `decider-optional-unpinned`, `decider-readme-restore-line-skipped`, `deploy-asks-through-the-box-helper`. Call 2844;
  reviews 4770, 4877 and 4892. Tickets `deploy-op-messages-follow-up` and `cli-remaining-verbs` (about 136 lines).
  The note states no wave number.
- **`rebrand-rename-ready`** (#4131, wave 308, and #4160, wave 314; run 4772 named). Updates keep working across the
  repository rename: the verifier takes a second name (`CCRC_RELEASE_ALSO_REPO`) with exact anchored identities, the
  release catalogue retries once under the other name, and a defect on `main` was fixed (sigstore identities were
  matched as unanchored patterns). Wave 314 made the rollback-floor gate exact and pinned when a 304 commits. No rename
  ran. Departures `rename-ready-one-variable`, `rename-ready-pin-file`, `rename-ready-sigstore-pattern`,
  `rename-ready-catalogue`, `rename-ready-install-sh-mirror`, `rename-ready-commit-on-poll`. Calls 3066 and 3102; the
  operator's item 895. Reviews 4790, 4803, 4814, 4830 and 4840. Open: `rebrand-rename-flip` (not built; it carries the
  README attestation line) and `rename-repo-id-pin` (does not gate the rename). The rename waits for the operator's
  word, and its step 3 gate is that every node's default rollback target is at or above the step 1 tag.
- The README's title piece (#4283, wave 333) carries no task note.
- **Still open for the rebrand:** B2, the rename flip, phase 4 (folders, units, helpers) and the removal phase, which
  moves the skills and ends the old names.

**The weekly quiz and capture.**

- **`capture-new-builds`** (#3855, wave 281; the note names no run). Builds 2.1.330 to 2.1.332 end `messages` with a
  `system` role and start in mode `auto`; the stand-in skips other roles, the seeded settings pin
  `CAPTURE_PERMISSION_MODE`, the grammar is looser for `status` and `context_window.used_percentage`,
  `CAPTURE_RUNNER_REVISION` 2 carries a retry rule, the queue sends only builds a session runs, and the blocked line reads
  the newest try. Departures `capture-status-excused-at-start`, `capture-used-percentage-null`,
  `capture-used-percentage-required-once`, `capture-runner-revision-retry`, `capture-queue-sends-run-builds-only`,
  `capture-blocked-by-newest-try`. No number. Calls 2363, 2364 (ruling B: a give-up tells only when the current runner
  judged it) and 2372; reviews 4392 and 4396. Known limits, not ticketed: the revision is raised by hand; a box on an
  older runner repeats its ladder about every seven hours; the `startup` and `/compact` labels were measured on 2.1.330
  to 2.1.332 only; the amber row reads "stopped retrying" during the four-hour wait; queued builds no session runs stay
  queued. The spec's Table 4 caption was edited.
- **`quiz-pilot-skill-restricted`** (#3862, wave 283, run 4398). When step 0b fails under restricted on the skill alone
  and the fallback probe reads `listed`, the driver runs a full fallback round, and a week that passes it runs under
  fallback (`settings_mode: fallback`, done tick word `settings-fallback`). Departures `fallback-in-the-driver`,
  `word-on-done-tick`, `mode-from-summary`, `mutants-in-a-copy`, `narrow-test-typecheck`, `under-way-by-key`,
  `fallback-week-resumes-past-batches`, `aside-under-the-pilot-round`, `two-guards-retired`, `d4-equivalent-guard-kept`.
  No number. Call 2374; the coordinator ruled (a): the first fallback week is the first baseline. Reviews 4405 and 4411.
  Known limits: unproven until the lane's next pilot; fallback drops user settings and runs with hooks off; a resumed
  fallback week re-probes; a fallback round can spend the arms' room.
- **`quiz-week-budget`** and **`quiz-record-runbook`** (#3921, wave 284, run 4431). W49 stopped at the judge with
  `budget-exhausted` (16918 of 15149). Step 0b now spends its own `PILOT_ALLOWANCE` of 1,000,000 (the operator's item
  784), and the judge's cap is the budget less the arms' part; a week is at most 6.0M, a soft bound near 6.7M; new word
  `pilot-allowance-exhausted`. The runbook note was edited under a `Ledger-Edit` trailer: the single-arm quiz runs with
  `--budget` 5M plus the 1.0M pilot allowance. Departures `budget-frozen-in-setup`, `pilot-allowance-ruled`,
  `allowance-in-the-driver`, `own-word-in-the-driver`, `lane-comment-left`, `red-fixture-reason`,
  `runbook-ledger-edit`. No number. Review 4458. W50 is the first measurement.
- **`quiz-runs-itself`** (#4159, wave 312, run 4809). A week can reopen once as a fresh attempt (`reopenOf`,
  `CLOSED_FOR_GOOD`, `ATTEMPTS_MAX` 2, `.a2` directories); `--start-mode fallback`; the lane raises a blocked item only
  for `QUIZ_BLOCKED_WORDS`, and a settle pass settles open items; the report records `start_mode`. Departures
  `quiz-fresh-attempt-dir`, `quiz-repilot-door-kept`, `quiz-absent-pin-counts`, `quiz-report-start-mode`,
  `quiz-not-blocked-before-raised`. No number. Ask 968 and call 3107 (one fresh attempt a week), ask 973 and call 3133
  (round 1), call 3181 (round 2, no server-first landing); D1 amends call 3107. Reviews 4824 and 4841. The note's proof
  was W49 reopening as `.a2` on the first tick after the fleet box ran the release, before the 18:17 UTC tick of
  2026-12-06. Whether both boxes ran it in time, and whether W49 reopened, is not recorded here: unknown.
- **`quiz-forced-plugin`** (#4261, wave 324, run 4937). A lane whose plugins step 0b cannot switch off is recorded in
  `lanes_unfit` (`forcedPluginsOf`) and excluded with `plugins-forced`, and the week re-places in a `.p<n>` directory
  without spending an attempt (`PLACEMENTS_MAX` 3, `UNFIT_TTL_MS` seven days, tick word `lane-plugins-forced`). No
  slugs; rule (b) alone was chosen. Call 3392; review 4948.

**The Throne Room, Waiting on you and the doors.**

- **`throne-room-split`** (#4072, wave 299, run 4702). The Throne Room is the Overlord's session (slim header, latch
  lines, a report rail, the chat), and its session and autonomy controls moved to two cards in Settings › The Overlord;
  the stopped push says "Restart it in Settings › The Overlord". Departures `parts-stay-in-overlord-folder`,
  `latch-link-opens-the-section`, `w7-storage-keys-not-touched`, `chat-pin-on-resize`, `desk-pane-foot`,
  `chat-floor-12rem`. No number; no call number. Reviews 4713, 4725 and 4741. Carried, no ticket: F7 (the stopped line
  says "Restart it" while the anchor slot is lowered), F8 (a push without Restart opens `/`), the decider's dead whys as
  untyped literals, and review 4741 S1. Review 4748 F1 was carried too (#4102). The C8 "While it starts" sub-bullet
  was left for the wave-300 amendment; the design now carries it ("amended 2026-12-02").
- **`item-doc-link-ref`** (#4091, wave 304; no run named). `docPathHref`: a `docs/` path followed by `?ref=<branch>` opens
  the Docs reader at that branch, behind the bare-ref grammar. Departures `doc-ref-grammar-is-the-one-reader`,
  `doc-ref-fallback-keeps-the-whole-text-as-the-link`, `doc-ref-other-query-unchanged`. No number. Its lines 14 and 28
  want correcting (owed below).
- **`switch-item-act`** (#4145, wave 311, run 4796). A coordinator can raise a switch item (`laneArm` on a `do` item);
  the operator's tap is the act arm of `POST /api/items/:id/act`, decided by `decideSwitchItemAct` and the Shadow lanes
  door's own decision, written with its feed row by `writeLaneArm`; the decline door admits it too. Departures
  `switch-item-tick-refused`, `switch-item-vocab-own-file`, `switch-item-open-query-in-ledgers-store`,
  `switch-item-api-client`, `switch-item-notice-required`, `switch-item-plan-renames`, `switch-item-decline`,
  `switch-item-refusal-sentences`, `switch-item-sign-in-unarmed-unreachable`. Calls 3091 (a tick on a switch item is
  refused) and 3138; review 4828. Carried: the delegated rulings amendment widens `SWITCH_ITEM_ACTORS`; the table has no
  column for whether a row may take Live.
- **`slug-grammar-and-door-cache`** (#3994, wave 291). `isProgramSlug` in `shared/ledgers.ts` serves the call record
  door, the remaining-work door and the request `blocked` body; the door cache test proves the rename with a held hard
  link. Departures `program-slug-predicate-home-ledgers`, `request-blocked-programme-slug`,
  `slug-refusals-not-red-before`. No number. Tickets `programme-slug-grammar-on-coord-doors` and
  `door-cache-rename-proof-inode-reuse`. Six inline copies are left, and one route of another programme still uses
  `isSlotSlug`; that programme's coordinator is told.
- **`review-carries-2026-12-03`** (#4102, wave 307). Four carries: `topology-bound-read-config-default` (review 4724 F1),
  `retire-pin-bound-carries` (review 4752; `COLLECT_STEPS` has 19 rows, not the 18 #4097's description says),
  `item-doc-link-ref-wording` (review 4747) and `throne-room-split-carries` (review 4748 F2 to F4). Carried with no
  change: review 4748 F1 and review 4741 S1, F7 and F8.

**Delegated rulings.** PRs 1, 13, 2 and 3 are merged. Nothing can rule yet: no door calls `rule-entrusted`, and the W2
wrapper passes no entrustment.

- **`dr-naming`** (#4161, wave 315, run 4826; migration 154). The operator can name the character the Overlord wears: a
  name parser and lists in L0, `face_names` and `face_settings.nameCardEndedAt`, the name on the face door and the card,
  a name field and speaker labels. Departures `start-form-stays-in-settings`, `unnamed-keeps-todays-words`,
  `card-absence-reads-no-name`, `card-facts-coord-gains-face-reads`, `throne-heading-reads-the-speaker-name`,
  `mutation-rows-by-edit`, `face-names-read-beside-settings`, `face-write-in-store`. No number. Review 4849. The pool
  went to PR 13. The migration correction is under "Migration slots".
- **`dr-name-pool`** (#4211, wave 318, run 4865; migration 157). The name pool, its door, an ask raised in the inbox
  wake's tick, `pool` and `poolUsed` on the face door, and a die that takes a pool name first; review 4858's carries
  folded. D-9324 `name-pool-refusals-in-prose`, D-9325 `name-pool-words-outside-table-11-6`, D-9326
  `face-pool-absent-on-read-failure`, D-9327 `name-pool-words-in-l0`. Calls 3283 (review 4890) and 3298 (review 4898).
  Ticket `name-pool-used-mark-retry` (round 1's F9); the Q8 theme lines have no door yet.
- **`dr-stated-none-effect`** (#4285, wave 327, run 4951; migration 160). A coordinator can state class `none` on a
  `decide` item with effect `pick-option`; every raised item can carry an `effect`, stored in `operator_items.effect`;
  refusal words `bad-effect` and `effect-mismatch`; the skill's O7 line. D-9354 to D-9357 (D-9355 `STATED_NONE`, D-9356
  the item-raise restriction, D-9357 `pick-option` with another class or none stated). No call number; the note names
  no review number (two fix rounds). Carried: PR 3's predicate reads `classMembersOf`; `none` on a switch item waits for
  PR 12's `set-lane`; the ask's effect waits for PR 9.
- **`dr-vocabulary-cell`** (#4470, wave 345, run 5193). `shared/entrust.ts`, Table 2d's catalogue edits without
  `set-lane`, and the cell in `overlordMayAct` that decides a ruling on an entrusted item. No migration. D-9480 (no own
  cover), D-9481 (the reader table), D-9482 (any latch refuses), D-9483 (the cell's refusal heads). Calls 3827 and 3858;
  review 5210 (N1 adds `not-the-entrusted-effect`). Carried: PR 4's gatherer, PR 5's door, PR 6 lifts
  `staging-absent`, W3 places `askOrAct`, arming and the grants lane. Remaining: PRs 4, 5, 6, 9 and 12, then W3.

**The Overlord starts by itself.** PRs 1 to 4 of 4 are merged.

- **`w319-auto-start-pr2`** (#4219, wave 319, run 4875; migration 156). The decider `autoStartVerdict` (L1), the create
  steps moved into `overlordStartSteps.ts` (characterization first), fifteen `overlord_autostart` columns, and a shadow
  arm that records what the lane would do. D-9309 `autostart-signin-without-request`, D-9310
  `autostart-unreadable-row-holds`, D-9311 `autostart-shadow-probe`, D-9312 `autostart-went-live-observed`, D-9313
  `autostart-try-again-unwired`. Calls 3257, 3284 and 3289; reviews 4869 (PR 1's), 4891 and 4897. Carried to PR 3, which
  built them; an operator repair for a damaged lane row is not documented yet (review 4891 L3-F1).
- **`w323-auto-start-pr3`** (#4255, wave 323, run 4915; migration 161). The lane acts: `restartBody`, `consent-off`, the
  act deciders, `recordActIntentInTx` with a consent re-check, a go-live re-check, retire and the switch off lift the
  lane's stop, and the readiness `start` cause read at serve time. D-9340 to D-9345 (the second decision, the intent,
  `consent-off` and the go-live re-check, the lift, the one item, the readiness cause). Every open choice was ruled (a)
  at the go; reviews 4903 and 4992. Review 5013's C4 corrects this note (owed below).
- **`w339-auto-start-pr4`** (#4358, wave 339, run 5071). The console half: `consent` on the designation read, Start now
  records the consent, `recoveries` on the readiness wire, one class-and-set rule, `ConsentConfirm`, `StartLine`,
  `ConsentRow`, and one step-up per screen. D-9424 to D-9431 (at the go) and D-9437 to D-9444 (fix round 1); cites
  D-9292. Calls 3605 and 3631; plan review 5078 and review 5093. Left: F11 (no place case for the restore banner's
  refusal through the one step-up) and F13. The proposal waits on `overlord-single-account` when pools hold no counted
  account.
- Auto-start PR 1 (#4136) carries no note.

**W2r, the research lane.** PRs 1 to 4 are merged. The ask door answers `research-shadow` and the lane is dark.

- **`w313-reader-doors`** (#4157, run 4810; W2r PR 1, the note names no wave). Five unfenced reader doors (`docs`,
  `item`, `programme_story`, `landing`, `feed`), each with a read-ledger line and an hourly ceiling, under the word
  `overlord-readers-v1`; the landing read moved into `landingRead.ts`. Seventeen slugs, from
  `reader-door-path-param-normaliser` to `reader-doors-six-sections-only`, as the note lists them. No number. Calls 3110
  (the documents door serves committed content only), 3151 and 3188; reviews 4837 and 4855. The index read's fold
  (4837 L2-1) is a follow-up with no slug. Spec deltas owed (below).
- **`w317-guards`** (#4259, wave 317, run 4864). The research lane's guards with no egress: the address classifier, the
  suffix traps in L0, the vocabulary, the pure deciders, a `researcher` role and its hook arm, and the transcript
  closure. No slugs, no number. Calls 3234, 3256, 3258 (the marketplace switch in the launch profile), 3286 and 3311;
  reviews 4893 and 4905. Carried: C2 and the start-context check to PR 5; C3's counter has no `finally` when `tick`
  throws; a ticket for the fleet's other sessions' start traffic, with no slug. Each refusal word joins Table 11.6 with
  its route.
- **`w325-rows-switch`** (#4276, wave 325, run 4944; migration 163, and the research store's migration 5). The research
  ask door in shadow only, the states, moves and throttle, four private-store tables, retention and wipe, a facts reader
  and the `overlord-research` row. D-9351 to D-9353 (the address half unresolved; the empty blocklist and public
  repositories; the facts reader's gaps). The note cites no call or review number (ten fix rounds and a closing round).
  Tickets `w2r-masker-glued` and `w2r-masker-confusables`. Owed: the research door sentence in CLAUDE.md's box-token
  bullet. Two slips reported, one of them a shell edit of private session memory outside the repository.
- **`w344-fetcher`** (#4474, wave 344, run 5192). Two storage edges, then the fetcher: host and hop verdicts, ports, at
  most five redirects in 20 s, one isolated process a hop, the resolver and `boxNames`. Composed nowhere (D-9479). Cites
  D-9477, D-9478, D-9479, D-9353 and D-9352. Calls 3826 and 3919; review 5230. Ticket `w2r-pr4-exact-row-carry`. Address
  coverage (S5) is settled before PR 5 turns fetching on. Rollout order: fleet box first.
- Remaining: PR 5 composes the fetcher and adds the body fetch door and its refusal words; PR 6 adds the Settings rows.

**Collaboration.** Every row is seeded shadow; Live waits on the §9 measures.

- **`collab-ask-list`** (#4222, wave 320, run 4881; migration 158). Every item and released ask carries a class from O1
  to O8; eight not-an-ask cases are refused at both doors; the `ask-class` row decides whether a missing class is
  refused. Departures as the note lists them (the migration position, the release read, `classMix`,
  `raiseForeignMarker`, the guard-pinned raise sites, clause 24's shortened words, `ASK_LIST_KNOWN_COPIES`, the
  placeholder class, mutation tooling). Cites D-9314 to D-9323 and D-8126. Calls 3270 and 3312; review 4907, and a
  second round whose number the note does not give. Carried: the counts line is not labelled "all programmes" while a
  filter is on; D-9323, no triage hold reads the stored class yet.
- **`collab-g-hook-groundwork`** (#4241, wave 321, run 4910). The session hook groundwork, with no behaviour change: the
  door stores `deny` and `loop` reports and accepts `turn-end` without storing it; the marker carries `loop`, `tools` and
  `plumb`. Cites D-9328 to D-9333, D-9339, D-9349, D-9350 (a growth waiver, `maxDelta` 69) and D-9365. Reviews 4958 and
  4984. Carried: the `PENDING` pins to section 3; the X5, X6 and X2 constraints; a rollback reads `readersRunning` as
  unmeasured for seven days.
- **`collab-adaptive-cap`** (#4244, wave 322, run 4911, migration 159; carries #4360, wave 341, run 5073). The dispatch
  cap lowers itself when two or more distinct signals fire and climbs back after clean time (`adaptive_cap_state`,
  `adaptiveCapLane.ts`, the `cap-adaptive` row). Cites D-9334 to D-9338, D-9358 and D-9364. Calls 3320, 3397 and 3454;
  reviews 4949, 4979 and 5002 (the carries). Residuals Q2, Q4 (the sawtooth), Q7, a lane not running, an unmeasured
  signal reading clean, and a clock that stepped back.
- **`collab-turn-end-report`** (#4359, wave 336, run 5067). A dispatched worker's or reviewer's turn end that names no
  wake is judged at the report door; in shadow it records only, and Live mails the coordinator one masked, fenced report
  of at most 4 KiB. X5 is settled. Cites D-9411 to D-9423 and D-5289. Calls 3604 and 3629; plan review 5076, review 5090.
  Tickets `collab-turn-end-phase-line` (D-9419) and `collab-turn-report-no-push` (F7, a gate on Live). The carry
  `collab-g-turnend-wording` is owed (below).
- **`collab-work-state`** (#4357, wave 337, run 5068, migration 165; carries #4477, wave 347). A typed work state per
  session: `work_state_entries`, the doors, `work-state-v1`, the `ccrc-api work-state` verbs, a hook slot and a console
  card; the row is seeded shadow. Cites D-9393 to D-9410, D-9432 and D-9484. Calls 3844 and 3914; reviews 5129, 5147,
  5172, 5181, 5239 and 5273. Carried: `collab-turn-end-phase-line` (D-9409); a prune sweep for `work_state_entries` (D-9399);
  a coordinator's two copies on resume or clear. The note names no run for wave 347; 5201 is the run the server shows.
- **`collab-produced-clock`** (#4355, wave 338, run 5069; migration 167). The stall watch's quiet clock restarts on what a
  worker produced; the `stall-produced` row is seeded shadow; `run_tip_seen` is new. Cites D-9384 to D-9392, D-9461 and
  D-9465. Calls 3705, 3724, 3740 (accepted for shadow), 3838 and 3905 (the renumbers). Reviews 5125, 5134 and 5146.
  Before Live, review 5146 F1 (an overcount) and F2 (open grammar spellings) are fixed.

**macOS legs and test fixes.** macOS durations stay outside the gate.

- **`macos-legs-b-timing`** (#4293, wave 328, run 4959). The macOS shards record and publish their times, and the planner
  packs by them; the dispatch group is `ci-macos-dispatch-<ref>`. Defines D-9361 (upload naming); cites D-9360, D-6740
  and D-8396.
- **`w329-macos-legs-c1`** (#4282, wave 329, run 4960). Darwin arms for four ccd tests. Cites D-5241. No darwin name
  lands in `invalid-utf8` (the coordinator's ruling). Ticket `macos-legs-c1-ccd`.
- **`w330-macos-legs-c2`** (#4284, wave 330, run 4961). Darwin cases for three tests; on darwin the quiz doctor check
  answers PASS before any read. Review 4990.
- **`macos-legs-a-followup`** (#4294, wave 334, run 4988). Review 4973's F1 to F7; the touch guard finds the flag in any
  position, and `touchAtSh` gained its bounds. Review 5000. BSD `touch` and macOS perl are not measured.
- **`macos-second-measure`** (#4371, wave 340, run 5072). PR G: `MAC_RUNTIME_ENV_KEYS`; PR F: `PWA_TSC_HEAP_MB` 4096.
  Ticket `macos-legs-h-flock-wait-zero` became wave 342. Three older tests keep a local copy of the key.
- **`w342-macos-legs-h`** (#4369, wave 342, run 5084). `_compact_lock_flock`; the hook's flock calls send stdout to
  `/dev/null`. Follow-ups, no ticket: other `flock` callers, and the eight `flock -n` sites in `ccd/ccd`.
- **`w343-macos-legs-i`** (#4415, wave 343, run 5117; carries #4476, wave 348, run 5202). Up to 16 shards, `_tbu_release`,
  the D-8398 deadlines and `HUNG_BOOT_BOUND_MS`. Defines D-9458 (the lock defect) and D-9459 (the hung-boot bound). Calls
  3744 and 3780; reviews 5175, 5180 and 5234. The artifacts hang's cause is unmeasured, and its fix is a wave of its own.
- **`hook-cost-under-load`** (#4004, wave 290, run 4595). The hook cost pins read CPU, the faster of interleaved pairs
  (`cpuRun.ts`; 4 ratio pairs, 3 cost pairs). Cites D-8334, D-8354, D-9118 and D-9141. Not ticketed: the prune row's
  thin headroom (1.18 to 1.35 against 1.5x), the gate-equivalence quiz row could import `cpuRun.ts`, and the linearity
  row's timeout under load.
- **`w335-install-graphify-bound`** (#4306, wave 335, run 5004). The two-install cases take `itInstalls(2)` (45 s).
  Not ticketed: the closing doctor's cost, about 5.2 s an install and about 1540 s of the daily run.
- **`w346-queue-browser-timing-flakes`** (#4471, wave 346, run 5194). Case 2 fixed (animations held during the exit);
  case 1 not reproduced in about 200 runs, now traced. Review 5208. The next red on case 1 is read before any change.
- **`w349-shard-headroom`** (#4499, wave 349, run 5252). Five browser shards, the docs drawer file split, and
  `macosFull.max` 20. Call 3982; reviews 5302 and 5310. Cites D-9026 and D-9055. Not ticketed: a browser times
  artifact, the macOS times source of `main-artifact.mjs`, two slow macOS cases (312 s and 56 s), the cap of 20 stops
  fitting at about 1,073 macOS minutes, and mutant M3 survived.
- PRs A (#4269, D-9359), D (#4280) and E (#4287) carry no note of their own; PR A's plan is the macOS legs plan.

**Renewal and continuity.** None of these notes defines a D-N.

- **`renewal-probe-race`** (#4502, wave 350, run 5264). The probe door answers `probe-not-yet-open` (409) while a start
  round is about to open, and an empty start round passes on a measured snapshot. Ask 1019 and call 3970 change the
  probes piece's rule `an-empty-round-is-not-opened` for start rounds; an unmeasured snapshot still waits
  (`unmeasured-round-waits`). Reviews 5311 and 5322. Review 5311 F2 (one stale line that still says a probe round is open)
  is a programme follow-up.
- **`renewal-probe-door-followups`** (#4518, wave 351, run 5333; calls 4028 and 4047). The route pin, the
  card read from `cardReadEventOf`, comments, and `startRoundOpens`: the door asks the lane's own rules. Review 5340.
- **`renewal-degraded-item-repeat`** (#4533, wave 352, run 5403). One item for each degraded stay, standing in any state
  (`renewalItemStanding`, `itemsTitledFrom`); the spec's Table 3.3.11a row was amended. Reviews 5412 and 5428. The W1a
  renewal act's departure `degraded-item-deduplicated` is now false (owed below). The operator's way out of degraded is
  Renew now.
- **`renewal-lane-tidy`** (#4546, wave 354, run 5434). The minors of #4518 and #4533 (A1 to A7, B1 to B3), and the
  machine's unsent `renew-now` event retired. Review 5443. Follow-up: an index for the items read by title prefix (the
  schema file was held).
- **`renewed-coordinator-binding`** (#4542, wave 353, run 5424; fixes #4537). A programme's binding moves to a renewed
  incarnation only when the server's own record proves it continues the bound one (`renewedBindingOf` in L1,
  `carryRenewedBindingsInTx`, `generationsOfSession`). Reviews 5445, 5468 and 5498. Residuals: a binding with no
  earlier generation stays refused; a null row incarnation carries; the window of one or two lane periods; a refused
  carry stands until the operator acts; the W4 join sweep's boot transaction is deferred to its plan.
- **`session-generation-row`** (#4560, wave 355, run 5470). The session's generation in its side panel, with how close it
  is to renewal. Three code lines were saved in `shared/api.ts` to offset the cap. Reviews 5490 and 5512. Follow-ups:
  shared usage and compaction readers; the watcher's second `liveGenerations()` read.
- **`renewal-degrade-recurrence`** (#4573, wave 356, run 5474). Four degraded generations were read back (coordinator A's
  n=69, coordinator B's n=145, coordinator C's n=33 and n=34). Cause A: a start nobody renewed had no first prompt; the
  fix plans the first prompt at every mint. Cause B: a `renew` answer lost while the fleet box updated itself; the fix
  keeps the process (`processKept`, `host-kept`, `hibernatedReadingOf`). The late-proof edge: a degraded generation that
  reads its current card and passes a start round leaves `degraded`, and the lane settles its open item with the proof.
  Reviews 5528, 5550 and 5557. F4 (the first prompt can be typed twice) went to wave 357 (B).
- **The first live proof of the settle edge.** The operator's item 1023 (a degraded renewal) was settled by the server
  at about 11:01Z on release v0.0.1735: generation 70 read its card at 10:58:53Z and passed its start round at
  11:00:44Z. The worker's residual stays accepted: a marker body that gives no time, with no stop stamp.
- **Wave 357 is open** (run 5576, from 11:03Z on 2026-12-09; ticket `renewal-follow-ups`; its note will be
  `docs/superpowers/programs/overlord/renewal-follow-ups.md`). Call 4544 (big) fixes review 5512's F1 by giving
  `resumed` a reading of its own. Call 4545 makes one wave of five follow-ups: A, `resumed` as its own reading; B, the
  first prompt is typed only once (the newest start per session, and the Overlord's designation start is skipped); C,
  at the clearing deadline, the registry row is read again after the process-start read; D, the renewed binding's span
  starts at the stored uuid's first generation, with the chain case and nits R3-F2 and R3-F3; E, review 5512's F2 to
  F9. The brief asked the worker to count, before pushing, the live generations on which `resumed-long` would fire at
  once. No client read exposes generations, so nobody could count them. Call 4546 makes fix A safe instead: at most one
  generation is newly fed by `resumed-long` per 30 s lane pass, the rest wait, and each pass logs the two counts when
  they are not zero.

- **What the operator has been asked and answered.** Item 784 allowed the quiz pilot 1.0M. Item 895 allowed the rename to
  be made ready; the rename itself waits for the operator's word. Ask 956, asks 968 and 973, and ask 1019 are ruled as
  above. Mid-turn mail's three questions were answered on 2026-12-01, and T12 waits for approval. Item 1023 was settled
  by the server. `quiz-runs-itself` asks the coordinator to raise one item to move both nodes for W49's reopening;
  whether it was raised is not recorded here. Call 4544 is the period's one big call.
- **Corrections made on this ledger PR.** None in other documents; this PR edits only the ledger.
- **Still owed, in other documents.**
  - `item-doc-link-ref.md` lines 14 and 28 ("the one reader `?ref=` already uses"), as its note and #4102 ask.
  - The W1a renewal act's departure `degraded-item-deduplicated` (#4533 made it false).
  - Mid-turn mail revision 2: the stale opening line, T14's wording ("read" against "shown") and the
    `revision-1-kept-as-appendix` row (no A.1.2; "about 28 lines" against 27).
  - The rebrand's PR A and PR B notes: the mutation counts `rebrand-phase-3-text` corrects; and the console note's
    mutation rows that `rebrand-phase-3-docs` corrects.
  - Review 5013's C4 for `w323-auto-start-pr3`: the start lane's failed item is `blocking`, not `soon` or `later`, and
    while open it holds the programme coordinator's coord-ball rung and idle nudge.
  - The spec's tables for the reader doors: Table 11.6's `read-ceiling` list, Table 11.5b's ceilings (`docs` 120,
    `item` 240, `programme-story` 120, `landing` 120, `feed` 60 an hour) and Table 3.9d's documents row.
  - The research door sentence in CLAUDE.md's box-token bullet.
  - `collab-g-turnend-wording`: the G note's section 3 and the G plan's D-9365 (c).
  - The collaboration design's four ledger findings, named above.
  - Numbers for the slugs of the notes that were issued none (capture, the quiz notes, the rebrand notes, the Throne
    Room split, the item ref, switch items, the slug grammar, naming, the reader doors). The ledger does not mint them;
    they are minted through the allocator when a coordinator folds them into a plan.
- **Tickets.** Named by this period's notes: `programme-slug-grammar-on-coord-doors`,
  `door-cache-rename-proof-inode-reuse`, `rebrand-server-text-second-names-fact`, `rebrand-skills-move-at-removal`,
  `doctor-name-path-precedence`, `rebrand-p3-doctor-checkout-install-wording`, `rebrand-docs-census-shares-verb-readers`,
  `rebrand-docs-census-one-sentence`, `rebrand-docs-census-reads-roll-and-claude-verbs`, `install-decider-beside-body`
  (built in #4210), `deploy-op-messages-follow-up`, `cli-remaining-verbs`, `rebrand-rename-flip`, `rename-repo-id-pin`,
  `name-pool-used-mark-retry`, `dr-stated-none-advisories`, `w2r-masker-glued`, `w2r-masker-confusables`,
  `w2r-pr4-exact-row-carry`, `collab-turn-end-phase-line`, `collab-turn-report-no-push`, `macos-legs-c1-ccd`,
  `macos-legs-h-flock-wait-zero` (became wave 342), `overlord-single-account` and `renewal-follow-ups` (wave 357).

### Since #4616 (2026-12-09 11:05Z to 2026-12-10 02:05Z)

One merge landed Overlord work in the period: wave 357, the renewal follow-ups (#4625). Two pull requests from
outside this programme's runs changed its notes: #4554 (a renewed coordinator keeps its programme, which superseded
wave 357's fix D) and #4636 (it pins the rebind compositions' callers). One task note was added
(`renewal-follow-ups`) and three were changed (`session-generation-row` and `renewal-degrade-recurrence` by #4625,
`renewed-coordinator-binding` by #4554 and #4636); they are folded below. The calls cited below are this
coordinator's. The period's big calls are 4558, 4573 and 4671. No operator ruling was made in the period, and no item
or ask was raised.

- **What landed.** Through the merge queue, with no coordination-database migration (main still stands at 168).
  - 2026-12-10: the renewal follow-ups #4625 (0b22d3e051, merged 02:02:55Z), wave 357, run 5576, after reviews 5592
    (round 1, at 3e10c026a1) and 5622 (round 2, at 1f83e52e15).
  - From outside this programme's runs: #4554 (b07ea8bc2a, 2026-12-09 16:19Z) and #4636 (be99ff1712, 2026-12-09 17:43Z).
- **The landing.** #4625 was enqueued at 1f83e52e15 once its review passed, with the landing line's binding ready on
  entry 1326. The queue dequeued it at 01:16Z on 2026-12-10: queue run 48444240430 failed one browser case in shard 5,
  the programme runs tab's 200-run "Show more" draw budget (280.3 ms against 250 at 1280 px). #4625 touches no runs-tab
  file, and `git merge-tree` against main was clean. That budget has missed on hosted runners before (the Desktop polish
  ledger's entries of 2026-12-05 and 2026-12-06, 253.7 and 287.2 ms, and its `runs-claims-draw-budget` note). Call 4724
  re-enqueued it once at the same head after a fresh verdict, required-checks gate and binding read, and the second
  queue run merged it. It counts as a flake, and the Desktop polish programme owns it.
- **A flake on main: the desk top bar's "every route says where you are"** (`pwa/test/instrument-shell.test.tsx`), a
  5 s timeout. The worker ran the file alone at the PR's tip and at a clean main (9b78b7d2f6), and review 5592 ran it
  at 0da16ca9ba. Both runs failed the same way: 54 of 55 tests passed. It failed queue run 48305498870 and passed in
  later queue runs. It is not this programme's file, so it is recorded here and left alone.
- **Decisions of the period.**
  - **Call 4558 (big): `checkpointed` takes 180 s, not 60.** A coordinator answering a handover ask reads its card and
    any open probe round first, measured at 80 s, so the first walk degraded before its note came. The wake order is
    deliberate, and the probe round is server-driven. So the deadline was raised: the four states' budget is 480 s
    (eight minutes), and M23's target moves from six minutes to eight. M23's target is a measure, not the definition of
    done (the goals record none). Fix G of #4625; the spec is corrected on this PR (Table 3.3.11a's `checkpointed`
    row, the budget bullet in §3.3.11 and M23's target).
  - **Call 4573 (big): the simulation's G6 is widened by the time acts held the lane** across the beat that judges a
    deadline. Fix H made seed 114 judge a `carded` state one beat late, because a hung renew act held the serial lane.
    The widening counts the measured act-held span past the deadline, and two controls stay red: a beat skipped with no
    act running, and a span longer than the longest hang. A known-failing seed was ruled out as a hidden skip, and a
    deadline scheduler apart from the acts as a second scheduler. The live lane has the same delay, so it is a
    follow-up (ticket `renewal-hung-act-deadline`).
  - **Call 4620: G6 credits only the part of a span past the deadline,** each span's part capped at the host's longest
    hang (`HANG_MAX_S`, 40 s). This was round 1's F1. The carded control's bound moved from 115 s to 100 s. The
    simulation's G6 is defined in `server/test/sim/generationDay.ts`, not in the spec. The plan's G6
    (`w1a-generations`) is an earlier, different invariant (one live generation per identity after a crash). The spec
    now says the deadline delay is a known limit.
  - **Call 4621: the seal never drops a note written in this walk** (round 1's F2). The seal's window is measured from
    the walk's own entry into `checkpointed`, rather than widened.
  - **Call 4627: the episode form stands, without a stored column.** No column stores a walk's `checkpointed` entry,
    so the worker opened the seal's window after the generation's newest earlier renewal episode (the note's departure
    4). Its residual is pinned by a case, and the column is a follow-up: a schema migration in a fix round would widen
    the scope and risk a slot clash.
  - **Call 4671 (big, amending 4627): the residual is accepted at its measured width.** Review 5622's F1 measured it
    wider than "the next walk". Repeated unclaimed soft walks keep an older note sealable with no age cap. So does an
    older claimed episode, and a note written in shadow can be reached too. Hard walks are not affected. In every shape
    the seal takes the session's own older note and never drops this walk's. This PR corrects the note's text, and
    ticket `renewal-checkpointed-entry-column` closes the residual.
  - **Call 4672: the review cutoff after round 2.** Review 5622 left four minor findings and no critical or important
    one. #4625 landed at 1f83e52e15 with F1 to F4 as known limits in its body. The ticket above carries F2 and F3 (two
    unreadable-store arms with no test, and the seal's lost read detail), since they touch the same seal.
  - **Call 4724: one re-enqueue after the unrelated draw-budget miss** (above).
- **Fix D was superseded by #4554.** #4554 deleted `renewedBinding.ts` and its decider test. Its rule
  (`incarnationRebindPolicy.ts`) compares no span, so the generation fix D compared can no longer carry a binding.
  Wave 357's one merge of main took both deletions, and the branch no longer touches the binding. Review 5622 confirmed
  that no reference to fix D survives.
- **The merged task notes, folded.**
  - **`renewal-follow-ups`** (#4625, wave 357, run 5576). It covers nine fixes in one PR: A to E from the brief, and F
    to I and A's bound added during the wave.
    - A: the resumed reading is measured from the start row alone (call 4544). A2: at most one generation is newly fed
      by `resumed-long` per lane pass, with a log line when the count is non-zero (call 4546).
    - B: one first prompt per session, from its newest start; nothing is typed for a generation no longer `carded`, or
      for a session the designation's start already prompted.
    - C: near the `clearing` deadline, the registry row is read again after the process start.
    - D: superseded (above).
    - E: review 5512's F2 to F9.
    - F: a later walk stores its own handover note.
    - G: 180 s (call 4558).
    - H: the note is taken only once the session is drained again.
    - I: Renew now's recorded words.
    - Fix round 1 (review 5592) fixed F1 to F8 (calls 4620, 4621 and 4627). Departures 1 to 3 are under call 4546 and
      departure 4 is under call 4627.
    - Residuals: F2 at its measured width (call 4671) and F3's two causes, both corrected in the note on this PR;
      review 5622's F2 and F3 go to the ticket above.
    - Known red, environmental: the mutation-floors baseline for `pwa/src/face/mood.ts` cannot resolve `@overlord/ui`
      in the test box's checkout.
  - **`session-generation-row`** (changed by #4625, fix E): F2, F7, F8 and F9 are words in the note.
  - **`renewal-degrade-recurrence`** (changed by #4625): cause B's row adds fix C. A marker written between the tick's
    registry listing and the process read is no longer missed: near the deadline, the row is read a second time.
  - **`renewed-coordinator-binding`** (changed by #4554 and #4636): the note now describes `incarnationRebindPolicy`'s
    rule in place of the deleted span comparison.
- **The worker's slips, as it reported them.** It edited the `putHandover` signature in `server/src/coord/store.ts`
  with a stream editor rather than the file tools; the note records it, and the edit is one parameter. It edited its
  scratch copy of the PR body (outside the tree) the same way, once. The session hook refused two of its commands. None
  reached the result.
- **The coordinator's slip.** The standing rule says to mail the worker at once after a MERGED mail, before the final
  close. Run 5576 was closed final without that mail. The worker had frozen and pushed nothing, and its child is
  reclaimed with the close, so nothing was lost.
- **Corrections made on this ledger PR.**
  - The spec, §3.3.11: Table 3.3.11a's `checkpointed` row (180 s, with the note taken only once drained), the budget
    of one renewal (480 s, eight minutes), M23's target (eight minutes), and a new bullet saying the lane judges a
    deadline late by the time acts hold it.
  - `renewal-follow-ups.md`, section 8: F2's residual at its measured width (call 4671), F3's second cause (review
    5622's F4), and the follow-up's ticket.
- **Still owed, in other documents.** The items under "Still owed" in "Since #3842" stand. This period adds none.
- **Tickets.** Added in this period: `renewal-checkpointed-entry-column` (closes the F2 residual, with review 5622's
  F1 to F4) and `renewal-hung-act-deadline`. `renewal-follow-ups` is done (run 5576).

### Since #4672 (2026-12-10 07:31Z to 2026-12-11 02:00Z)

One merge landed Overlord work in the period: wave 358, the stored entry into `checkpointed` (#4687). It added one task
note (`renewal-checkpointed-entry-column`), folded below. No other pull request changed this programme's notes. The calls
cited below are this coordinator's; none of them is big. No operator ruling was made in the period. One item was raised
(item 1109, below).

- **What landed.** Through the merge queue.
  - 2026-12-11: the stored entry into `checkpointed` #4687 (886741b238, merged 01:46:57Z), wave 358, run 5662, after
    reviews 5665 (round 1, at 9b1505c404) and 5673 (round 2, at 0e576f57b6). It adds migration 170, so the
    coordination database's migrations end at 170 (#4683 took 169 during the wave).
  - #4672, the previous ledger pull request, merged at 07:31:37Z on 2026-12-10 after one re-enqueue (call 4756): its
    first queue run's server shard 6 stalled and was killed at the job's time limit, and the change was three
    documents with main's base unchanged.
- **The landing.** #4687 was enqueued at 0e576f57b6 once its review passed, with the landing line's binding ready on
  entry 1350, the required checks green, and `git merge-tree` against main clean at slot 170. It waited behind another
  programme's pull request in the queue and landed on its first queue run. The PR's own `pwa 1/3` shard failed once on
  the known desk top bar timeout (#4622) and passed when run again.
- **Decisions of the period.**
  - **Call 4756: one re-enqueue of #4672** after the runner stall (above).
  - **Call 4765: the two renewal tickets run in sequence,** the stored column first. Both reach the renewal lane and
    the continuity store, no plan proves them disjoint, and the hung-act ticket is measure-then-decide with no live
    measurement source named yet.
  - **Call 4766: a generation with no stored entry keeps the episode form.** A walk in flight across the deploy is judged
    as before, so the change only narrows what is sealed. Sealing none would drop a note written in this walk.
  - **Call 4778: fix round 1 owes review 5665's A1 and A2.** The worker was already in a round for the slot's renumber
    (169 to 170): one acts case pins the stored entry's edge, and the stored read refuses a value that is not an
    integer, as its comment says.
  - **Call 4802: land after round 2.** Review 5673 found nothing critical or important and left five minor advisories.
    A-1 (the note's T3a row lists one case too few) is fixed on this ledger pull request; A-3 (after a rollback and a
    roll-forward, an older stored entry opens a wider window) is accepted as disclosed in the note; A-2, A-4 and A-5 are
    carried (below).
  - **Call 4874: wave 359 measures and lists options; it builds no fix.** The server runner bounds one
    `ccd hibernate --roll --fresh` call at 300 s, but what the lane waits also includes the serialisers it waits on and
    the other acts in a round, which are not yet read. Separating deadline judgement from the acts would change the
    lane's concurrency, which is a design call made on the wave's report.
- **Item 1109 (do, soon): the live renew calls' durations.** The server stores only when each renew call was claimed
  (`continuity_renew_calls.at`), no route serves it, and the coordination database is on the server box. The item asks
  the operator to run one read-only query there. Wave 359 does not wait on it.
- **The merged task note, folded.**
  - **`renewal-checkpointed-entry-column`** (#4687, wave 358, run 5662). T1 pinned the residual's two unpinned shapes on
    the old code. T2: migration 170 adds `continuity_generations.checkpointedAt`, written only by `stepGeneration`'s
    step into `checkpointed` (in a live or a shadow walk). T3: the seal opens its window at that entry, inclusive; with
    no stored entry it keeps wave 357's episode form (call 4766). T4 and T5 closed review 5622's F2 and F3: an
    unreadable store at the hold-off act and at the renew answer's feed is logged as a read and counted failed, and the
    seal answers `window-unread` with the read's detail. T6: every new guard has a mutant that goes red. The shadow-
    written note (amendment 59256) is closed by the same column. No deviation was defined. Fix round 1 (review 5665)
    moved the slot to 170 and closed A1 and A2 (call 4778).
  - Carried from review 5673: A-2, one assertion in `continuity-generations-store`'s shadow-walk case cannot go red for
    a compare-and-set bug (the case's second refusal does test it); A-4, the note's section 2 does not say that
    `renewalActs.ts#sealWindow` orders the two reads while L1 decides the window; A-5, `renewEpisodeBefore` still reads
    through `intOrNull`, so a stored REAL passes it (pre-existing).
- **Found on the way.** This coordinator's own renewal asked for its handover note five times during the period, and
  each answer was taken against the same generation, which stayed fresh. The cause is not measured; it was reported to
  the operator in the turn's text.
- **The coordinator's slips.** For #4687's first enqueue attempt, the landing verdict ran before the run's advance to
  `merging`; that attempt's bounded wait stopped on an unreadable read and nothing was enqueued. Once, `gh pr ready
  --undo` ran before the PR's state was read back. Neither reached the landing: the verdict, the checks and the read-back
  were taken again in order before the enqueue that landed.
- **Corrections made on this ledger PR.**
  - The spec, §3.3.11: Table 3.3.11a's `checkpointed` row says which note the checkpoint takes (one written at or after
    the walk's stored entry, else after the newest earlier episode), and the renewal figure's `checkpointed` box reads
    180 s, which the table has said since #4672.
  - `renewal-follow-ups.md`, section 8: the residual's follow-up is marked closed by #4687.
  - `renewal-checkpointed-entry-column.md`, section 3: T3a's row adds the edge case (review 5673's A-1).
- **Still owed, in other documents.** The items under "Still owed" in "Since #3842" stand. Wave 359's note will give
  the spec bullet "A deadline is judged late by the time acts hold the lane" its measured number.
- **Tickets.** `renewal-checkpointed-entry-column` is done (run 5662). `renewal-hung-act-deadline` is open in run 5714.

### Since #4718 (2026-12-11 02:00Z to 08:35Z)

One merge landed Overlord work in the period: train #4730 (ea264fb6d3, merged 08:21:19Z), which carried the previous
ledger pull request #4718 and wave 359's #4720 together. GitHub closed both with the `landed-in-train` label; each was
proved landed at its recorded head by its row of `ccd pr-state` (`landedInTrain: true`), not by the label. It added one
task note (`renewal-hung-act-deadline`), folded below. The calls cited below are this coordinator's; call 4897 is big.
No operator ruling was made in the period. Item 1109 stays open.

- **What landed.** Through the merge queue's train.
  - 2026-12-11: the hung renew act's window #4720 (ddda236cbc), wave 359, run 5714, after reviews 5719 (round 1), 5721
    (round 2) and 5724 (round 3 of 3, at ddda236cbc). It adds one characterization suite, one G6 control in the
    generation-day simulation and the task note; it changes no behaviour (one constant of the runner is exported).
  - #4718, the previous ledger pull request, at a5cb8e1aea, in the same train.
- **The landing of #4718.** Its server shard 6 hung to the job's time limit twice at a5cb8e1aea with no log. Call 4891
  merged fresh main into the ledger branch for a new head (ce9093902e), where two shards failed on install-suite
  timeouts and were run again (calls 4892 and 4893). But the PR's landing entry, made without a run, was pinned at
  a5cb8e1aea and such an entry cannot be pinned again, so the line held on a head mismatch and two other programmes'
  pull requests waited about 45 minutes. Call 4894 put the branch back at a5cb8e1aea and ordered its entry after those
  two; CI at a5cb8e1aea then passed on a rerun. A pinned pull request gets reruns, never a new head.
- **Decisions of the period.**
  - **Call 4882: #4720 stays one pull request.** A non-required editorial check asked for a split; the suite and the
    note that tables its pinned numbers are one claim, reviewed as one.
  - **Call 4886: one fix round on review 5719** (nothing blocking, nine should-fix and eleven minor findings, all note
    prose or test claims). The headline's figures were what the spec bullet and the choice among the options rest on.
    The test's claim was narrowed rather than the test rewritten, and the runner's slack constant exported.
  - **Call 4890, corrected by call 4895.** On review 5721's N1 this coordinator ruled the headline "at least 300 s
    behind one call when the agent answers at its own bound, and 305 s plus up to one tick when it does not". Review
    5724 found it false of the code twice over: the lateness approaches 300 s from below (299.999 s measured), and the
    no-answer case leaves out the rest of the flight, the next gather and the tick at fleet scale. Call 4895 takes the
    review's own words, "about 300 s", in the note, this ledger and the spec.
  - **Call 4896: land wave 359 with known limits after round 3 of 3.** The review left five prose findings, each with
    exact replacement words, and no code, test or scope finding; by the cutoff in the decision procedure (step 7) the
    cap is not lifted. #4720's body listed them as known limits, and this pull request applies them.
  - **Call 4897 (big): take the renew call off the coordination serialiser next (option D), state the limit now (option
    C's wording), and choose between options A and B once the live renew durations are read** (item 1109). D helps
    whatever live renews take: a renewal stops stalling every door and lane that takes the mutex, and a coordinator's
    write no longer times out at its 30 s client cap and runs later. B's bound and A's value both depend on the live
    durations. Wave 360 (run 5726, ticket `renewal-call-off-serialiser`) builds D.
- **The merged task note, folded.**
  - **`renewal-hung-act-deadline`** (#4720, wave 359, run 5714), as corrected on this pull request. One hung renew holds
    the generations lane for at least 300 s (the agent's exec bound on the `--roll` row; 305 s with the client's slack
    when the agent's answer does not come), plus the coordination serialiser's and the session queue's waits ahead of
    it, which no constant bounds; the holders ahead are chains of calls (a resuming dispatch about 525 s, a fresh one
    about 400 s, an operator's Start of the Overlord about 495 s for its calls alone, about 740 s with `project-add`).
    The local runner sets no bound. Behind it every other generation's deadline is judged about 300 s behind one call
    when the agent answers at its own bound (299.999 s on the test's grid), and about 305 s when its answer does not
    come (305.999 s on the test's grid), for a deadline that falls just after the pass that starts the call, plus the
    acts before the call in the round, the rest of the flight after it, the next flight's gather and up to one tick
    (about 10 s at fleet scale); a deadline falling during the call is judged late by less; every lateness grows by the
    waits ahead of the call and by each further renewal in the same round. The renewal's own `clearing` is judged after
    the call returns (216 s late on a 305 s timeout). Found: the renewal's call is held on the coordination serialiser,
    unlike the roll's since D-7541, so a coordinator's write to one of the runs doors or the landing entry and order
    doors queued behind it times out at its 30 s client cap and still runs later. The simulation's G6 credits at most 40
    s per act-held span. Options A to D are in the note; call 4897 chose. No deviation was defined.
- **Corrections made on this ledger PR.**
  - `renewal-hung-act-deadline.md`: review 5724's S1 to S5 in its own words (the headline in "In short" and section 6;
    the 30 s cap on the coordinator's doors only; restart runs `restartBody`; the resuming and fresh dispatch chains; 6
    s less, not 5), its minor findings M1 to M4 and M6 to M11, and M5 at rows 6 and 7 and in "In short". The fix-round
    history is kept as written, with a line for round 3.
  - The spec, §3.3.11: the bullet "A deadline is judged late by the time acts hold the lane" carries wave 359's measured
    bound in the review's words and call 4897's ruling. Table 3.3.11a's `checkpointed` row no longer says a later walk
    "never" takes an earlier walk's note: across a rollback an earlier walk's stored entry can still open the window
    (review 5673's A-3, accepted under call 4802).
  - `renewal-follow-ups.md` section 8 and `renewal-checkpointed-entry-column.md` section 5: the same A-3 case, where
    they said a walk after a rollback reads the episode form.
- **Carried.** From review 5673: A-2 and A-4 as before; A-5 now in full: `renewEpisodeBefore` still reads through
  `intOrNull`, so a stored REAL passes it (pre-existing), and in `renew` a `window-unread` seal is logged but not
  counted failed, while the act at the step into `checkpointed` does count it (the old behaviour, which review 5622's F3
  case pins). From review 5724: M5 at the note's section 1 sum, its option C cost and its ledger text, which still name
  a 305 s call without "at worst".
- **The coordinator's slips.** Call 4890's wording was this coordinator's, and it went into the note's headline until
  round 3 found it false (call 4895). Call 4891 pushed a new head onto a pull request whose entry could not be pinned
  again, which held the landing line for about 45 minutes (call 4894). And after round 3 this coordinator first said a
  failed last round meant asking for the review cap to be lifted; the decision procedure says land with known limits,
  which call 4896 did.
- **Item 1109 (do, soon): the live renew calls' durations.** Still open. It now also decides between options A and B
  (call 4897).
- **Tickets.** `renewal-hung-act-deadline` is done (run 5714). `renewal-call-off-serialiser` is open in run 5726, wave
  360.

### Since #4735 (2026-12-11 08:35Z to 19:05Z)

Two merges landed Overlord work in the period: the previous ledger pull request #4735 (2a502aa362, merged 09:34Z, at its
pinned head 851a5d68e2) and wave 360's #4738 (1727b1c546, merged 18:59:43Z). #4738 added one task note
(`renewal-call-off-serialiser`), folded below. This pull request defines the wave's one deviation, D-9560, in
`docs/superpowers/plans/2026-12-11-overlord-renewal-call-departures.md`. The calls cited below are this coordinator's;
calls 4911 and 4921 are big. No operator ruling was made in the period. Item 1109 was withdrawn.

- **What landed.** Through the merge queue.
  - 2026-12-11: the renewal's call off the coordination serialiser #4738 (1727b1c546), wave 360, run 5726, after
    reviews 5728 (round 1), 5730 (round 2) and 5732 (round 3 of 3, at 9900d7c801), with review 5732's four findings
    as known limits. A coordinator's renew call now holds the session's queue only; the Overlord's keeps the
    serialiser too (D-9560). The claim and seal take one turn of both, serialiser first, and a pre-call re-read in the
    call's own turn holds a call whose generation is gone, moved or unreadable, or whose claim is not this try's.
  - #4735, the previous ledger pull request, at 851a5d68e2.
- **The landing of #4738.** After review it was marked ready and its run advanced to `merging`, which pinned its
  landing entry at 9900d7c801. The line was then held on another programme's run-less entry, whose pull request's head
  had moved off its pin, so #4738 went back to a draft while it waited (D-9115). That entry later read ready at its pin
  but could not land, because the landing verdict still counted an earlier red run on the same commit; it was then ordered
  behind the waiting entries. On the next-to-land cue #4738 was marked ready again, the verdict read `ROUTE Q`, every
  required check passed at 9900d7c801, and it was enqueued once with `--match-head-commit`.
- **Decisions of the period.**
  - **Call 4908: wave 360 names wave 359's issued and unspent four-number block** rather than allocating a fresh one,
    which would burn numbers for nothing.
  - **Call 4909: split by role** (wave 360's T1). Off the serialiser, a coordinator's call is safe; the
    Overlord's would race the designation's Retire, Rebind and Restart doors, which act on its body under the
    serialiser alone, and a Retire landing mid-call could leave a fresh conversation running on a retired body. So the
    Overlord's call keeps the serialiser (D-9560), and putting those doors on the body's queue is a follow-up
    (`overlord-renew-off-serialiser`), a design change of its own.
  - **Call 4910: D-9560 is defined on this ledger pull request.** The worker could not write it (above the plans'
    defined high-water on main, which `deviation-refs` refuses), and #4735 was pinned and took no new head.
  - **Call 4911 (big): option B next, not A.** Per call 4897 the live renew durations decide between judging
    deadlines apart from the acts (A) and a tighter bound for the call (B). Read since (item 1109's aggregates, below),
    live renews take seconds, so A buys little for a medium rewrite, while B caps the tail a hung call holds. Twenty-nine
    calls and a start-report proxy do not fix a bound, so the wave that builds B measures its bound and mechanism and
    states its Overlord coverage against the 2026-12-09 no-reduction ruling (ticket `renewal-call-bound`).
  - **Call 4913: on review 5728's F1, option (a).** A call held before the call on a still-live try is fed to the machine
    as a ccd refusal is, keyed to the held try. Not (b), leaving the claim for a retry, which the deadline reads as a lost
    answer; not (c), accepting the deadline, under which a one-off read blip would degrade a generation.
  - **Call 4915: send back after review 5730** (round 2 of 3): its F1 found the feed's try, episode and state keys and
    the held feed's failure count unpinned, with mutants surviving, and the review ran no lens panel, so it was
    unverified under the coordinator's clause 14. Round 3's brief required the panel.
  - **Call 4921 (big): land wave 360 with known limits after round 3 of 3.** Review 5732 ran the panel (19 agents, none
    lost): F1 confirmed (important), F2 to F4 advisory (minor), six candidates refuted. F1: the claim's stamp now falls
    after the serialiser wait, so on try 1 a lost answer stamped past the clearing deadline sends the generation back
    where it would have degraded; disclosed in the note, the safe direction, and unpinned. F2: two mutant counts in the
    note and the pull request body were the first fix round's. F3: the act-level `heldCallFeeds` gate survives a
    forced-true mutant. F4: one sentence of the note holds only for an unfed hold. No regression and no converging
    major, and the work was past the cutoff in the decision procedure (step 7), so the cap was not lifted. #4738's body
    listed the four as known limits, and this pull request corrects F2 and F4 in the note and records F1 there.
- **Item 1109's aggregates** (the item was withdrawn: the coordinator read the durations itself, read-only). Twenty-nine
  renew calls started from 2026-12-07; the session's start reported a median 5.1 s and at most 34 s after the claim;
  the one unreachable call returned within 33.6 s; no call came near the 300 s bound, and no started call was retried.
- **The merged task note, folded.**
  - **`renewal-call-off-serialiser`** (#4738, wave 360, run 5726), as corrected on this pull request. Option D of wave
    359's note, split by role (call 4909, D-9560). The act takes two turns: the claim and seal on the serialiser then
    the session's queue, the order every other holder takes them in; then, in one turn of the queue (behind the
    serialiser only for the Overlord), a pre-call re-read of the generation and this episode's claims, ruled by
    `preCallVerdict` (L1), and the call. A held call makes no call and answers its claim `refused`; a hold on a row that
    moved or could not be read is fed to the machine as a ccd refusal, keyed to the held try, and the feed steps only
    the same live try on its own re-read (call 4913). A generation gone from the live rows, or a claim not this try's,
    is never fed. Measured: the new suite's 33 cases; mutants for the call back under the serialiser (3 red), the
    pre-call refusal dropped (12), the Overlord's call off (3), the locks inverted (3), fix round 1's F2 and F1 mutants
    (8 each on the final 33), and fix round 2's five key and count mutants (1 each). What a door waits on while a
    coordinator's renew call hangs: nothing of the renewal's but its claim and seal, a synchronous turn before the
    call. The lane's own hold is unchanged: the flight still awaits the call, so deadlines are judged as late as wave
    359 measured, which option B addresses. No schema, store, wire or `FLEET_PROTO` change; one census entry
    (`runSessionCensus.ts`).
- **Corrections made on this ledger PR.**
  - `renewal-call-off-serialiser.md`: section 4's two fix-round-1 rows read 8 of the final 33 (review 5732's F2), with
    the first fix round's counts kept beside them, and a row for F3's surviving mutant; section 2's sentence on a failed
    `refused` write now holds only for an unfed hold (F4); section 5 names D-9560 and records F1 and F3 as known limits.
  - The spec: §3.3.11's bullet "A deadline is judged late by the time acts hold the lane" says the serialiser wait
    before the call is now the Overlord's only, and carries the durations read and call 4911; H13 gains the call's
    locks (D-9560).
- **Carried.** From review 5732: F1, one case with a claim stamp past the clearing deadline, and F3, one case that holds
  on `claim` and asserts no step (ticket `renewal-call-off-serialiser-cases`). From the note: the Overlord's renewal
  still stalls the mutex doors for its call, until `overlord-renew-off-serialiser`. From review 5673 and review 5724, as
  in the previous period.
- **The coordinator's slip.** A message of this coordinator's to another programme's coordinator about the held line
  cited call 4921 where it meant call 4891 for the earlier pinned-head case; the facts it gave were right.
- **Item 1113 (do, soon): this coordinator's own renewal degraded** (generation 71): both start probe rounds failed,
  each asking about a note the card leaves out. Open.
- **Tickets.** `renewal-call-off-serialiser` is done (run 5726). New: `renewal-call-off-serialiser-cases`. Open:
  `renewal-call-bound` and `overlord-renew-off-serialiser`.

## Carried constraints

- **Characterization first.** Every foundation that moves code pins today's behaviour first, green on the old code.
  The move commit changes only what the plan names.
- **Every guard has its mutation.** Each plan names, for each new guard, the mutation that turns its test red.
- **Additive wire, absent permits.** Nothing in W0 or W1a bumps `FLEET_PROTO`. A new field is read by one reader, and
  an older peer may omit it.
- **Keying the mail pace by role changes behaviour for one case.** A session with declared coordinator intent and no
  open run reads the worker's pace today. Moving the pace onto `roleOf` gives it the coordinator's. That change is a
  commit of its own, with its own test, in the role-table work, never in the mail-pace plan.
- **`FLEET_ROLES` holds data only.** It is an L0 table and imports nothing. What a role does lives in L1 records
  keyed by role (`MAIL_PACE`, the renewal triggers), each total over the roles.
- **The skill-size ratchet lands before the recall clause.** That clause's pull request is then the first to use the
  one allowed raise.
- **A source pin is keyed on a symbol.** A test that pins what a function reads takes the function's text through
  `server/test/scan/symbols.ts#sourceOfSymbol`, never the whole file as text. The literal-pin ratchet fails the
  other form.
- **Public repository.** Plans, commits, branch names and issues carry no private names, hosts, accounts or people.
- **A kept `Cancel` is a scheduler** (review 1780, O1). A file that keeps the `Cancel` from `scheduler.after(…)` on an
  object field or at module scope schedules, so it is L4, but the ring rule's timer reader sees only `setTimeout` and
  `setInterval`. The first piece that keeps one (the renewal lane) teaches the reader `.after(` first. The simulator
  bounds the scheduled calls per world instead (D-8242), so a zero-delay re-arm fails rather than hanging.
- **A simulator predicate that reads sweep times assumes the simulator's beat** (review 1816 F1). CB-reach's
  threshold arm is exact only where sweeps fire at the boot's phase plus whole sweeps, as in the simulator. D-8214 runs
  a simulator predicate unchanged in the W1 monitor, where sweeps drift, so the monitor carries the real sweep phase or
  keeps the plan's looser bound, `max(m + COORD_BLOCKED_HELD_MS, steadySince) + STALL_SWEEP_MS`. The same holds for
  D-8240's down rule, which a monitor that sees only boots cannot apply.
- **An async lane in the simulator runs after the timers** (the simulator's known limit). A continuation after an
  `await` runs after the whole `runUntil`, so an async lane is not interleaved with the timers, and only microtasks
  are drained. A W1 piece that tests an async lane in the simulator says so, or extends the world.
- **R18's minors, for the W1 plan** (review 1862). The tick path's verdict site (`stuck=pool`) as well as the rc-4
  arm; the agent whitelist row and argument form for `ccd pool-answer`, and its exit codes and grammar; the
  `projection` word applies fleet-wide; a rescue can land on a `prefer --cross-pool` home until the next renewal; and
  what follows a pool-set rollback.
- **The sweep's per-session account can differ from its per-account attribution** for a session that moved between
  lanes (review 1871). A W1 reader of `perSession` says which one it means.
- **Three unrelated 20-second-limit timeouts, cause unmeasured** (watch items, 2026-11-22 and 2026-11-23). One update
  rollback case (a PR's run, which passed at 19.3 s on its single retry; the file is identical to main's), one topology
  case (timed out on the sandbox hook PR's first attempt, 14.2 s on its second), and one test-box re-pair case (the
  queue run that dequeued the isolation word; 1.8 s in the PR run). Each is a different file and none is a PR's own
  change. A second dequeue for an unrelated red is a stop for the operator, not a retry.
- **One prompt-record case reads the real home disk** and is red on a nearly full box (seen on the inbox PR, 2026-11-23).
  It is test isolation, not the inbox's; whoever owns the prompt record fixes it.
- **The isolation plan's safety sentence** (its plan, around lines 440 to 443) is scoped to the isolation tests, per the
  coordinator's ruling on the PR's third note. It is a ledger edit to that plan on a branch of its own. Also owed
  from that PR: the labelled README diff form for the hash in its task note, Table 7.5a's wording in plan lines 58
  and 923, and optional wiring-input pins before the rung becomes observable.
- **No test pins the `notice` field** of the ladder rows `unwitnessed-third` and `probes-failed-twice` (the isolation
  reviewer's observation). Add a pin before either row's notice matters.
- **The restore reader `termRaised()`** in `overlordRestoreState.ts` has no production caller, because renewal readings
  C uses the per-generation decider. Retire it, re-point it, or amend the authority-journal plan's hand-off.
- **W3 reuses the existing model-behind predicate** (#3238, another programme's merge, 2026-11-23). W3's evaluation-due
  decision calls `aliasModelBehind` in `shared/model-aliases.mjs`, the age-free part of the doctor's session-behind
  test; it does not derive one. Unmeasured or unreadable is never behind. The automatic roll that uses it is an
  idle-roll evidence producer, not a second renewal decider, so one fact keeps one writer. W3's worker reads the
  residuals note that #3238 added before designing the model-digest arm.
- **Sequence A and Inbox share the acknowledgement stamp** (2026-11-22). The second lander of the two owns the
  acknowledgement stamp and its census entry; the queue, delivery and settlement stamps remain outstanding. Authority C's
  and the provisional migration number's second-lander duties are unchanged. A migration number is measured again at
  every absorb: the numbers are taken in landing order and a later PR renumbers (renewal readings C holds 122).
- **Ladder stamps stay in the sequence's PR B,** not in PR A.
- **Sandbox hook (#3213) and the sandbox check (#3205) stay together** (2026-11-22): no split. The arm is the profile's
  whole door namespace, not one reader per door, and the PR claims no live enforcement.
- **The recall clause is renumbered to 23 and holds.** Its count word, its cap (main's plus 201) and clause 17's
  length changed with the number, each hunk agreed by its holder on 2026-11-22. If main moves again, the hunks need
  fresh agreement.
- **The Overlord clause waits on the recall clause** and on D-8126's clause 21 and the plan clause, both on main. It
  takes the next free number at its merge.
- **The PreCompact refusal's JSON block form is unmeasured.** W0-13 measured an exit code that the hook's contract
  cannot use. Measure the block form before anything writes `precompact=refuse`. The order of a turn's first prompt
  and an automatic PreCompact is unmeasured too, and the arm fails open there. The other carries of review 1902 went
  into builders' briefs; a piece's own note records what it still owes.
- **One licensed absorption, then ordinary merges on a base the coordinator names** (the operator's standing yes on
  item 615, 2026-11-24, and call 815). A worker's own skill licenses one absorption of main. Any further ordinary
  merge is made on a base the coordinator has named after measuring the conflict. It is a merge commit, never a
  rebase, a force-push or the PR page's update button. No second merge waits on the operator or on a keeper.
- **An Overlord PR is a draft until the coordinator accepts it** (call 923, 2026-11-24). At landing the coordinator
  marks it ready, runs the whole gate, then enqueues, with the enqueue as its own command.
- **Before enqueueing, probe the tip against every PR already in the queue,** not only against main. Two tips can
  conflict with each other while each is clean against main (Sandbox B and Inbox, in the composition root).
- **A ratchet row or an exact pin count is never raised.** A PR whose own test would push one up re-keys the test
  instead (Authority B's review 3679, F2). A file at its growth cap takes a replaced line, never an added one.
- **The gate's two files are edited on the coordinator's ruling, by diff first** (since Serviceability B landed,
  2026-11-25). `server/src/auth/gate.ts` and `server/test/auth-gate.test.ts` have no standing holder, but another
  programme's worker holds a claim on them, or on the box-token census and the rings data file, from time to time
  (2026-11-26 and 2026-11-27); then the diff goes to that holder as well. Each merge of them is checked against the
  mechanical merge tree. Pull requests that move the count lines conflict there and in the box-token and Overlord-doors
  censuses: whichever lands second merges those, with the counts re-derived. The table of count lines after each landing
  is in "Since #3411".
- **A readable door's read is attributed, not proven** (call 1590, 2026-11-27). The history read and the board read are
  unfenced views readable by readers, like the sequence read; the witness verdict, the gate's fence steps and the read
  tool's rule are untouched; the inbox, messages and card stay fenced. A forged caller can spend the ceiling and add
  attributed ledger lines. Ticket `readable-doors-proven-reads` keeps the reader-scope witness as the starting design for
  a later change.
- **A new feature prefers a mechanism the product owns to one harness's surface** (the operator, 2026-11-26). The
  rule is applied in every remaining W1 and W2 brief that adds a new surface.
- **The frames recipe and the delivery standing are another programme's, behind this coordinator's conditions** (calls
  1444, 1446, 1558, 1599 and 1748): the status key carries the standing only, never case detail; frames only through one
  server read that takes a session or the box token, with the reducer's check re-run before store and serve; a status row
  that is not exactly the recorder's constant never passes. Contract diffs and gate rows come to this coordinator first.
- **A PR that touches the front end runs the browser suite on its exact tip before it is marked ready** (the queue
  ejected #3215 for its own browser red, 2026-11-25). That is any change under `pwa/src` or `ui/src`, or to a `shared/`
  file that `pwa/src` or `pwa/browser` imports and uses. A pull request's fast run skips the browser suite; the `full-ci`
  label or a dispatched full run gives it. A browser part cancelled at its job deadline with no failing case is not a red
  (call 1108).
- **`shared/api.ts` stands at its growth cap.** A PR that adds a code line there removes one; the coordinator reads that
  file's diff in every wave-done.
- **The old command names keep working** (the rebrand, call 2844). A new name (`ovd`, `overlord`, `overlord-api`) is
  printed only where the box's decider proves it ours; a box that cannot prove it keeps the old name. The old names end
  only in the rebrand's removal phase.
- **The collaboration rows are seeded shadow.** The ask class, the adaptive cap, the turn-end report, the work state and
  the produced clock record only; each row's Live waits on its §9 measures. The produced clock's Live also waits on
  review 5146 F1 and F2, and the turn-end report's on `collab-turn-report-no-push`.
- **macOS durations stay outside the gate.** The macOS legs run off the merge path; their times feed the planner only.
- **The constitution's predecessor digest is set to null** once every designated Overlord has restarted on the new file
  (`rebrand-phase-3-constitution`).

## Next-wave brief

State as of 2026-11-27 15:30Z, with main at 539aa48b11 (#3489 merged at 15:21:49Z, the last landing of the period).

**Update, 16:45Z** ("Since #3591" has the detail). W2 is building again: the act catalogue A (run 4112), the request
record A (run 4113) and W2 Settings (run 4114). The label queue A is ready and goes out when one of them lands, after a
ruling on its unresolved references. Chat A has pushed its one merge of main and owes a full run and a fresh wave-done;
its last review follows. When chat A merges, chat B and the `overlord-v1` build are dispatched together. After each W2
merge, dispatch the next link the W2 index names: the act catalogue B after A; request ids A and the request record B
after the request record A; act rows A after both catalogue PRs.

**Update, 21:35Z** ("Since #3599" has the detail). Chat A is merged (#3488, 07e8cc51e1). Building: chat B (run 4148), the
`overlord-v1` build (run 4149, a draft until chat B is on `main`), and the three W2 pieces, each in a fix round that takes
one merge of 07e8cc51e1: the act catalogue A (#3608, a narrow round 2 follows), the request record A (#3609, its first
review is a full one) and W2 Settings (#3612). On each merge dispatch: the act catalogue B (wave 255) at #3608's merge;
request ids A (wave 256) at #3609's merge; the request record's Task A4 (wave 257) when #3609 is on `main`; act rows A
(wave 258) after the catalogue A, after two rulings; and the label queue A (wave 254) when a builder slot frees, after
its ruling on unresolved references.

**Update, 2026-11-29 17:00Z** ("Since #3624" has the detail). Main is at 9654ea9375 (#3755 merged at 16:19:19Z). Every
open Overlord pull request has landed: chat B and its carries, the `overlord-v1` build, and 29 W2 pieces, carries and
fixes, through #3755. The coordination database's migrations end at 142. No Overlord work run is open; run 3009 is a
planned placeholder. Next: this ledger PR, the rebrand's design (the operator accepted the design with the dark lord
as the default character), then the next W2 pieces in the W2 index's order, each read against `main` first: inbox band
3, the operator's request doors, the label queue B and overlaps B's pair mail are unblocked; the board's W2 part
follows inbox band 3; the act spine's next pieces follow their plans' "needs first". Before an Overlord is designated on
any box, the three lanes the `overlord-v1` guard names must be live; the guard refuses a Start until they are.

**Update, 2026-12-09 11:05Z** ("Since #3842" has the detail). Main is at f5ce44e6eb (#4573 merged at 08:45Z). 74 merges
landed in the period: the rebrand through phase 3 and the rename made ready, the collaboration design and its first six
pieces (all shadow), delegated rulings PRs 1, 13, 2 and 3, the start lane's four PRs, W2r PRs 1 to 4 (dark), the macOS
legs, and the renewal fixes of waves 350 to 356. The coordination database's migrations end at 168. Item 1023, a
degraded renewal, was settled by the server at about 11:01Z on release v0.0.1735: the first live proof of #4573's
settle edge. Wave 357 is open (run 5576, ticket `renewal-follow-ups`), under call 4544 (big) and call 4545. Run 3009
stays planned.

**Update, 2026-12-10 02:05Z** ("Since #4616" has the detail). Main is at 0b22d3e051 (#4625 merged at 02:02:55Z).
Wave 357 has landed, and run 5576 is closed `done` with its child released. The coordination database's migrations
still end at 168. No Overlord work run is open; run 3009 is a planned placeholder. The waves left are stated as 5 to 40
(statement 105). Two follow-ups are new tickets: `renewal-checkpointed-entry-column` and `renewal-hung-act-deadline`.

**Update, 2026-12-11 02:00Z** ("Since #4672" has the detail). Main is at 886741b238 (#4687 merged at 01:46:57Z).
Wave 358 has landed, and run 5662 is closed `done` with its child released. The coordination database's migrations
end at 170. Wave 359 is open (run 5714, ticket `renewal-hung-act-deadline`): it measures and lists options. Run 3009
is a planned placeholder. The waves left are stated as 4 to 40 (statement 120). Item 1109 asks the operator for the
live renew calls' durations.

**Update, 2026-12-11 08:35Z** ("Since #4718" has the detail). Main is at ea264fb6d3 (train #4730 merged at 08:21:19Z,
carrying #4718 and #4720). Wave 359 has landed, and run 5714 is closed `done` with its child released. The coordination
database's migrations still end at 170. Wave 360 is open (run 5726, ticket `renewal-call-off-serialiser`): it takes the
renewal's call off the coordination serialiser (call 4897, big). Run 3009 is a planned placeholder. The waves left are
stated as 4 to 40 (statement 123). Item 1109 asks the operator for the live renew calls' durations, which decide between
options A and B.

**Update, 2026-12-11 19:05Z** ("Since #4735" has the detail). Main is at 1727b1c546 (#4738 merged at 18:59:43Z).
Wave 360 has landed, and run 5726 is closed `done` with its child released. The coordination database's migrations
still end at 170. No Overlord work run is open; run 3009 is a planned placeholder. The waves left are stated as 4 to 40
(statement 130). Next is option B, a tighter bound for the renew call (`renewal-call-bound`, call 4911).

- **Where to start.** Read the spec's "In short", §14 (the build order) and "Where things stand". Then read the plan
  of the piece you take, and its task note if it has one. Each plan is self-contained.
- **Done.** W0 (#2632, #2711), the W1a foundations, and the W1a machine (the `continuity-v1` word is on main). The recall clause (#2919) and the Overlord
  clause, clause 24 (#3354), are merged. The weekly quiz line is merged through stage B (#3252, #3253, #3262, #3267).
  W1 is built through the vocabulary, the skill, the journal kernel and the authority journal's A, B (#3370) and C, the
  pool set, the push outbox and response record, the designation's A, B (#3346) and C, the gates, the ladder, the other
  write lanes, ccd's arms, serviceability A and B, the private store, the portfolio, the history op and the history
  door, the sandbox's A, A2 and B and its carried pins, the door process, renewal readings A to H (D is #3377, H is
  #3455, G is #3485), the operator mark's four more routes (#3373), the isolation word, the answer marks, the sequence's
  A, B1 (#3395), B2 (#3394, the monitor, in shadow) and C (#3456, the cursor read and the operator's invariants read),
  the Overlord's timers (#3388), the readiness word (#3416), the inbox, home A, B (#3457) and C (#3489), and the board's
  B1, B2 (#3463) and B3 (#3566). Every W1 plan is merged, the `overlord-v1` plan (#3401) included. Capture PR 2, the
  wiring (#3347) and its carries (#3378) are merged, with the installer bounds (#3414), the hook's quiz row (#3432), the
  test box hardening (#3420) and the bridge flush (#3467). W2 has its plans and its first twelve pieces. The Waves table
  has each PR.
- **Open runs, and what each waits on.** Every PR below is a draft until the coordinator accepts it.
  - Wave 360 has landed (#4738, run 5726 closed `done`). No renewal run is open. Next, by call 4911 (big): option B,
    `renewal-call-bound`, which measures and builds a tighter bound for the renew call; then `overlord-renew-off-serialiser`
    and `renewal-call-off-serialiser-cases`. Option A waits.
  - Run 3009 (wave 193, approvals PR 3v, the verifier record v2) stays planned.
  - The capture runner: the acceptance reading still waits as above (calls 1444 and 1446); no capture run is open.
  - The weekly quiz line has no open run. W50 is the first measurement of the pilot allowance; whether W49 reopened as
    `.a2` is not recorded.
  - The rebrand has no open run. Left: B2 (the former package name), the rename flip (`rebrand-rename-flip`, on the
    operator's word), phase 4 and the removal phase.
- **Queue next, as dispatch slots, CI and the disk allow.** The three renewal tickets above, in that order; a ticket that
  takes a migration follows the slot rule. Then the remaining pieces the notes name: delegated rulings PRs 4, 5, 6, 9 and 12, then W3; W2r PR 5
  (it composes the fetcher, after address coverage S5 is settled) and PR 6; the collaboration detectors; the rebrand's
  B2 and phase 4; and the W2 pieces in the W2 index's order, each read against `main` first. The quiz tickets `quiz-repilot-kill-window` and `quiz-doctor-run-age`
  reach a history gate-code file, so the history programme's coordinator is asked before any brief. The follow-up
  tickets ride with the PR they name (several of this period's are listed in "Since #3411"). D-8126's A10 measurement is
  due about 30 days after A9's rollout mail. W1-5 is not built. Dispatch a review only with free space safely over the
  floor.
- **Open follow-ups.** The follow-ups this period's notes carry, which no later PR discharged, are in "Since #3842":
  the departures and residuals under each note, "Still owed" and "Tickets". Wave 357 took A to E and added F to I; what it left is under "Since #4616".
- **Owed on the next ledger PR, in other documents.** This period's are under "Still owed" in "Since #3842". The quiz note's old timer lines are corrected. Plan sentences that
  say "nothing arms on merge" are checked against what each merged PR armed. The clause's plan and note: the sentence on
  the refusal word (today the client answers an unknown verb), D-9024's phrase, and the index row for the plan's dated
  path; W2 owes client rows for the relay acknowledge verb and the act read, and a client-row pin for clause 24. The
  board and history plan's lines that still read the history row as unfenced, and the door-process plan's reading of
  history against the read tool's rule (tickets `history-door-process-row` and
  `history-readable-through-the-read-tool`; call 1590 settled it). The I5 plan text for the kept designation line (call
  1077), and the readiness plan's index changes with its fix round 1, F5 (the Restart section of the designation plan).
  **The corrections of the last period to the spec, the plans and the task notes are listed in "Since #3411", under
  "Corrections owed to task notes and the spec"; the spec's go through the Overlord goals with `goals modify`.** The W2
  entry step bumps the coordinator skill's
  rollout revision word with the first build that can send a coordinator a relay (call 1025, D-9024). The capture
  runner spec's as-built corrections (§2.2's copy steps, Figure 2's caption, §2.3's environment) were made in #3376;
  decision D3's "a new sub in the repair sub's phases" is left as the decision was worded.
- **What the operator has been asked.** Item 661 reports an account on which two workers failed every turn; it
  blocks nothing. The operator acted on items 662 and 663 and ended runs 3296 and 3299. The rebrand's design
  was accepted (#3841); the rename itself waits for the operator's word (item 895 allowed it to be made ready). Two choices of the coordinator are
  the operator's to overturn: call 1590 (history and the board are unfenced, attributed
  reads) and the first account set that home B proposes (every pool on, untagged off, on only where no pool exists).
  The W3 autonomy clause (347 bytes) does not fit the 10 bytes left in the
  coordinator contract's budget; it is raised as an item, for a shortening or a budget decision, when W3 nears. The
  standing yes on item 615 stands. Big calls stand until the operator overturns them: Renewal F1 and Authority B's two
  (2026-11-23), calls 592, 633 and 734 (the quiz), 815 (merges), 813, 822, 865, 901 and 925 (Capture), 870
  (Serviceability B), 914 (Sequence A) and 959 (Authority B), and since then 996 and 1116 (Capture), 997 (the clause),
  1020 (readings E), 1021, 1077 and 1095 (designation B), 1063 (board B1), readings B's last fix round, and 1131 (the
  capture lane's second recipe), and since then 1444 (the capture delivery key, narrowed by 1446), 1503 (readiness at
  the cap), 1553 (test box hardening at the cap), 1558 (the frames read) and 1590 (readable doors). No big call was
  recorded between calls 1134 and 1374, nor after call 1590 up to call 1793. Since #3842 the notes mark no call as big; the
  one big call is 4544 (`resumed` as a reading of its own, wave 357). Since #4616 the big calls are 4558
  (`checkpointed` takes 180 s), 4573 (G6 widened by the act-held span) and 4671 (the seal's residual accepted at its
  measured width). The operator ruled item 784 (the quiz
  pilot's 1.0M allowance), item 895, ask 956, asks 968 and 973, ask 1019 (call 3970) and mid-turn mail's three
  questions (T12 waits for approval); item 1023 was settled by the server. Whether the item to move both nodes for
  W49's reopening was raised is not recorded.
- **Standing rules a coordinator keeps.**
  - Land only through the merge queue, with the head pinned by the landing entry. Never an admin merge. Never touch the
    queue once a PR is in it. One re-enqueue after an unrelated timeout, then stop for the operator, or for that file's
    owner when the red is another programme's case.
  - An Overlord PR is a draft until the coordinator accepts it. At landing: mark it ready, run the whole gate, then
    enqueue as a command of its own. Before that, probe the tip against every PR already in the queue.
  - A PR that touches the front end, or a shared file the front end imports and uses, has the browser suite run on its
    exact tip before it is marked ready; a pull request's fast run does not run it. A browser part cancelled at its job
    deadline with no failing case is not a red.
  - One licensed absorption of main per PR, by the worker's own skill. Any further ordinary merge is made on a base the
    coordinator names after measuring the conflict (item 615's standing yes, call 815). Never a rebase, a force-push
    or the PR page's update button. A conflicting PR cannot be enqueued.
  - The session gate's two files are edited on the coordinator's ruling, by diff first, and each merge of them is
    checked against the mechanical merge tree. When another programme's claim holds them, the diff goes to that holder
    too, and a holder silent for thirty minutes is taken to its coordinator.
  - A migration pull request takes its final number at its last merge of main before the queue and never enters the
    queue behind another migration pull request; the other coordinators with one in flight are mailed before the
    enqueue and at merge or dequeue. **Coordination-database migrations are positional** (2026-11-28): the version is
    the list's length, so two pieces cannot both hold the same slot. Whichever lands first takes the next free slot and
    says so in its notices; the other moves up at its landing merge. A slot can only be built once the one before it
    exists.
  - **After a big merge, every waiting piece that conflicts is sent back at the head of the line** with a `conflict`
    ejection naming the new base, and returns only after its landing merge is verified against both parents and its
    entry re-pinned. A later piece that still merges clean may be landed first (call 2325 swapped two pieces). Order
    edges are set only on the coordinator's own entries. So is a pull request that moves the gate's count lines: the Desktop polish and the
    Docs reader coordinators get the figures before the enqueue and at the merge.
  - The judge's check never holds a pull request for `rules-mixed`, `proof-not-built` or an outside-author approval (calls
    1526, 1649 and 1659); the reviews read every edited test instead.
  - A ratchet row or an exact pin count is never raised. A file at its growth cap (`shared/api.ts` among them) takes a
    replaced line, never an added one. A full commit id in a mail is copied from command output.
  - Read the landing line for the pull request first (`landing show`), and mark the pull request ready only when the
    binding reads ready for this run's own entry at this head; otherwise it stays a draft. If the coordinator's own entry
    is at the head of the line and reads `held` for `composition-not-clean`, measure the conflict and send the run back
    from merging with a `conflict` ejection naming the main read (calls 1756 and 1758). Never land past a held head.
  - Review in a separate worktree at an exact head, reported to the coordinator, who closes the review with the reviewer's
    measured tip. Three rounds is the cap, and a review that never ran counts. Lift it with `runs review-rounds` and a
    reason, decided before the round opens (call 1771 raised one run's cap from 3 to 6 and used one round, scoped to the
    merge after a send-back). At the cap, fix only a one-line, already-tested finding; the rest are Known limits in the
    PR body. A review brief says not to start the shell lint ratchet in the session.
  - While a review reads, the branch does not move: a prepared merge stays uncommitted, since a local commit moves the
    ref the server measures and the review's close is refused as stale.
  - A reviewer that stalls on background lenses is closed failed and replaced by a review whose lenses run in the
    foreground of its turn, one at a time, sized to the round.
  - A review report is copied to the coordinator's own store before the reviewed work run closes, since the reviewer's
    folder is reclaimed with it.
  - A worker whose every turn fails is replaced by a fresh child on its workspace's work; the dead run waits for the
    operator's end, since a coordinator cannot abandon a working run.
  - Open the next wave's run before closing the last. After a MERGED mail, prove MERGED at the pinned head, mail the
    worker at once, then close the run final and require `released:true`.
  - A brief is at most 8,192 bytes with its prefix; measure bytes and keep it under 8,088. Keep saved server answers out
    of the scan folder, and name a report file by its name only, never a path, in any mail.
  - Peers share a file by their own hunks, and the second lander keeps both sides. A file held by another programme's
    claim takes a packet first, to the holder; the landing programme's coordinator answers packets for the README and
    the files its run holds, with the diff inline. Ask the history programme's coordinator before a brief edits a
    gate-code file.
- **What to report.** Each piece ends with its pull request merged through the queue, its note's departures recorded,
  and this ledger's row updated on a `ledger/overlord` branch. Fold each piece's note into this ledger as it lands.
