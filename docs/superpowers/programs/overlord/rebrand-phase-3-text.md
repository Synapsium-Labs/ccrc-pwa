# The rebrand to Overlord, phase 3, the text: C2.1, doctor names the proved command, notes for the ledger

Run 4664 builds the first piece of the text phase of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`
(section 4.2, section 5 and section 6). The text phase moves the text that names a command, for agents (C1) and for
people (C2), to the second names `overlord`, `ovd` and `overlord-api` that PR B (#4008) places. This pull request is
C2.1:

- the second names' one decider gains a read verb, `ccrc-second-names name <old> <bin>`;
- doctor's verdicts and remedies name `ccrc` and `ccd` by the name that verb proves on the box;
- the wording carries from PR B's reviews (`rebrand-p3-placement-wording-carries`) and the test comment carry from PR A's
  review (`rebrand-p3a-carries`).

This note says:

- the rule that decides where a new name may appear, and why;
- what stays true on a box whose second names are not ours;
- how the rest of the phase is split, and what each piece waits for;
- the history replay hunk, which is held;
- the two follow-ups, the skill caps, the dead labels, and corrections to the earlier notes;
- the new guards and the test that goes red when each is removed (measured);
- where the build departed from the brief, each by a slug.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: the name is chosen by a script the product ships, and printed by
the product's own doctor.

## The rule, and why

**A new command name appears only where the box's own decider proved it ours.** A text that an agent runs word for word,
or that the operator pastes, is safe only when it names a file that is ours on the box where it runs. The old names are
ours on every box, because the install spine places them. A second name is ours only where the decider answers `ours`.
Measured on a fixture bin directory (never the live HOME):

| What stands at `overlord-api` | The decider's verdict | What a reader following the text runs |
|---|---|---|
| Our link | `ours` | The real client |
| Another program | `foreign`; `place` exits 3 and the install degrades | **That program.** `overlord-api mail ack 1 --json -` handed it the argument list and a standard input holding the session's id and uuid. A `mail send` would hand it the mail body too |
| Nothing (a box below #4008, or a placement that failed) | `absent` | Exit 127. The mail loop breaks, and the delivery parks after its replays |

The server has no reading of the second names: no cap names them, and nothing in `server/src`, `shared` or `agent/src`
asks about them. So the text splits four ways:

| Text | Which name it prints |
|---|---|
| Box-rendered: hook reasons and cards, the `ccd/lib` jq labels, the client's and `ccd`'s hints, doctor's and `ccrc`'s remedies | Asks the decider through `name`, once per run, and prints the second name only on `ours`, else the old one. No renderer judges a name itself. A remedy run on another machine keeps the old names (`remedies-for-another-machine-keep-the-old-names`) |
| Server-rendered: the mail nudge, mail and brief bodies, the continuity card, renewal prompts, `detail` strings | Keeps today's names (follow-up `rebrand-server-text-second-names-fact`) |
| The skills, one static text in every home | Keep today's names (follow-up `rebrand-skills-move-at-removal`). No skill grows |
| People text: README, docs, CLAUDE.md, the console | Names the new commands, with one sentence that the old names work on every box. A CLAUDE.md prohibition names both names; a console line for a lagging or rolled-back box keeps the old name |

## What stays true on a degraded box

On a box where `overlord-api` (or `overlord`, or `ovd`) is foreign or absent:

| Reader | What they read |
|---|---|
| A session reading the nudge, a mail body, a brief or its card | The old path, exactly as today. Always ours |
| A session reading a hook refusal or card (C1.1) | The name the decider proved on that box: the old one there |
| A session following a skill | The old names, which every box has |
| The operator reading doctor's output (this PR) or `ccrc`'s (C2.4) | The proved name, except in a remedy run on another machine, which keeps the old names (`remedies-for-another-machine-keep-the-old-names`). On that box doctor's `second-names` line warns and names the remedy |
| The operator reading README or the console | `overlord …`, beside the sentence that `ccrc …` works on every box. A person sees doctor's warning; an agent does not |

## How doctor asks

`cmd_doctor` asks the decider once per run, after the check table loads and before the first check, through the table's
`_dr_ask_names` (one call each for `ccrc` and `ccd`, by `_dr_proved_name`): `DR_CCRC` then holds `overlord` or `ccrc`, and
`DR_CCD` holds `ovd` or `ccd`. Every check's subshell and every fixer reads the same two words. A tree with no decider, a
decider that fails, or an answer that is not a plain name leaves the old name.

Sourcing the table runs nothing: its top level sets the old names as plain assignments, so a row that sources it alone
keeps them. The first build asked at source time, and the doctor source-time guards (`kernel-tail-cadence`'s "nothing
runs at source time" and the cadence census's `doctorSourceTimeCalls: none`) went red on the pull request's first run.
The ask moved into `cmd_doctor`. `ccd/ccrc` is held by run 4658 (claim 8697); its holder agreed to this one line in
delivery 47202, and the coordinator ruled it in delivery 47201. A test that copies single doctor functions into its own
shell never runs the table's top level, so it sets the two names itself (the codex fix and direct-lane suites). Two remedy
texts several checks share (the caps reader's and the session-PATH one) were top-level strings, which expanded at source
time with the old names; fix round 1 made each a function that builds its text when a check prints it, after the ask.
Fix round 2 added a case that runs a whole check through its print site (the docs check over a `ccd` whose caps fail,
with `overlord` ours) and asserts the printed remedy names `overlord` (row (m)).

The ask proves a name for this box only. A remedy the reader runs on **another machine** (each box, the deploying
machine, the lagging box, the fleet host, the fleet box, the other of two boxes) prints the literal old names, by the
lagging-box rule above (`remedies-for-another-machine-keep-the-old-names`, under Departures). Seven lines, each marked
`# another machine` in the table:

- the `fleet` check's armed skip ("compare by hand with 'ccrc version' on each"), its build-skew remedy and its soft
  warning ("run 'ccrc update' on the fleet host … check 'ccrc version' there");
- the box-token check's two server arms, "run ccrc doctor on the fleet box";
- the codex reasoning store's "ccrc rollout --to <its version> across the fleet" (its "update --to" and the lane's
  stop and start run here and keep the proved name);
- the approval key's "(ccrc install --role server / --role fleet)": one name has to work on both boxes.

A remedy that addresses this box keeps the proved name. Each of those checks has a case with `overlord` ours that shows
its line keeps the old names (rows (j) and (n) to (q)). The table header says the rule too.

`ours` proves the file in `$HOME/.local/bin`, not which file the reader's PATH runs first. A foreign `overlord` earlier
on PATH (a package's, say) still reads `ours`, and doctor would then print `overlord …`. That is a known residual, carried
as `doctor-name-path-precedence`, not built now; the decider's header says so.

Some remedies join text composed in `ccd/ccrc` (which still says `ccrc` and `ccd`) to a swept `$DR_CCRC`, so one line can
carry both names until C2.4 moves `ccd/ccrc`'s text: the exposure fix, the auth fix and the capability-floor rows. Both
names work, so the line is safe.

A command the reader is told to run on this box is written `$DR_CCRC <verb>` or `$DR_CCD <verb>`: a remedy, a "run:", a "re-run", a
quoted command to type, and a sentence about what such a command does ("`ccrc expose` writes all three"). Each of these
keeps the name that actually ran:

- a line that reports what doctor itself, a timer or an event ran ("ccd caps did not answer", "'ccrc models' refused",
  "the last ccrc token sync", "ccrc history status --json exited", "a deliberate stop (ccd stop, …)", the sweep that
  "runs ccd carry-dedupe", "ran the shipped tree's 'ccrc wrappers'", the agent that "caches 'ccd caps' at boot" (the
  agent runs `ccd`, never `ovd`), and the past-tense `ccrc expose` lines of the caddyfile and artifacts checks);
- comments, the commands doctor runs, patterns, path forms (`$HOME/.local/bin/ccd`), product nouns ("a bug in ccrc",
  "every ccd session") and `ccd`'s parsed output prefixes.

`ccrc-api` appears in doctor's text only as a path or a noun, so doctor asks no name for it. The edit was a sweep of
about 260 lines by a subagent, reviewed line by line for quoting; the first suite run showed it had also renamed
descriptions, and those 20 occurrences were put back.

The healthy doctor fixture places `ccd` and an `ovd` link, and no `overlord`. So on it the `ccd` remedies read `ovd` and
the `ccrc` remedies read `ccrc`, and the suites that pin a `ccd` remedy changed with it (listed under "What ran").

## The split and its gates

| Piece | Scope | Waits for |
|---|---|---|
| **C2.1** (this PR) | The decider's `name` verb; doctor's remedies; the carries | Nothing. No landing gate on the fleet update: on a box below #4008 the verb is absent, `_dr_proved_name` reads no answer, and doctor prints the old names |
| **C2.2** the console | About 30 copy and remedy lines; the lagging-box and rollback lines keep the old name | A second worker, now |
| **C1.1** agent text, box-rendered | Hook reasons and cards; `mail-hold.jq` and `roster-card.jq`; the client's and `ccd`'s hints; `ccd-entry.py`'s two lines; the label anchors in `rebrand-command-names` | Kit wave 13 PR B (run 4658), which holds the hook, `ccd/ccd`, `ccd/ccrc-api` and `shared/api.ts` |
| **C2.4** the `ccrc` CLI's messages and `deploy/` | About 436 and 55 lines, through `name` | The same run, which holds `ccd/ccrc` |
| **C2.3** the docs | README, CLAUDE.md, agent/CLAUDE.md, SECURITY.md, CONTRIBUTING.md, and their six pins | #4020, #4021 and the fleet box running a release with #4008 |
| **H** the history replay hunk | Below | Held |

## The held hunk

`deploy/history-replay.mjs` is gate code, and under the rule above nothing teaches `overlord history` yet (the history
skill, the card and coordinator clause 23 keep `ccrc history`), so the replay's new arms are not owed. The patch is kept
ready for whichever piece first moves one of those:

- `TAUGHT_NAMES = ['ccrc', 'overlord']`, with `allowedToolSpellings` built from it: six spellings, the old name's three
  first, so `spelling-1` to `spelling-3` keep their meaning and index;
- `STEP0B_PROBES` and `STEP0B_CHECKS` gain `spelling-4` to `spelling-6`;
- the `card = taught[2]` comment says it still picks the card's old-name spelling, because the card still prints it;
- a stale comment ("the three spellings") is corrected.

What it costs when it goes in: the `probe` subcommand grows from 3 to 6 paid jobs, and step 0b's treatment probes from 7
to 10 (still one batch at `BATCH_MAX` 10, repeated weekly by the unattended quiz). The next weekly quiz reads
`code-changed` and pilots again. The tests that move with it are in `history-replay.test.ts` (the spellings list, the
independently spelled commands, the probe rows and file list, and the step 0b check order), and one census row in
`rebrand-command-names.test.ts` holds `TAUGHT_NAMES` equal to `commandNames('ccrc')`. The history coordinator says yes
before any edit of the file.

## Follow-ups, by slug

- `rebrand-server-text-second-names-fact`: a measured per-node fact (for example, the agent reports the decider's verdicts
  as an additive field) so that server-rendered text can name a proved second name. It is a new fact with a new owner, so
  it is a wave of its own.
- `rebrand-skills-move-at-removal`: the skills' command lines move at the removal phase (spec section 5, rule 5), which
  already requires every box to be proven first.
- `doctor-name-path-precedence`: `ours` proves the file in the bin directory, not the reader's PATH order. Whether doctor
  should also ask `command -v overlord` (or the spec say a sentence) is open; nothing is built for it in C2.1.
- `rebrand-p3-doctor-checkout-install-wording` (carried by the coordinator, not this PR): the "install from a checkout"
  remedies name `$DR_CCRC install`, a program a checkout may not have.

## Findings recorded

- **The skill caps cannot rise for a rename.** `server/test/skill-size-ratchet.test.ts`, rules R4 and R5, lets a cap rise
  and a file grow only by the bytes of a newly appended clause. `ccrc` to `overlord` and `ccrc-api` to `overlord-api` add
  4 bytes each (`ccd` to `ovd` adds none). Moving every command form would add about 100 bytes to the coordinator skill
  (2 bytes of headroom, 10 in its contract), 64 to the worker's (37), 24 to the reviewer's (0) and 48 to the history
  skill's (8). Moving the skills therefore needs a trim of the same bytes, or an amendment of R4 and R5.
- **The classifier's `why` labels are dead text.** `server/src/coord/approvalguard.ts` carries five labels naming old
  commands, and no production code reads them: only the patterns are tested. Nothing is spent on them.
- **Correction to PR A's note** (`rebrand-phase-3.md`, the history card row): the card's `describe` line is written by
  `ccd/history/lib.mjs#CARD_DESCRIBE_CMD`, not by the hook; the hook only checks the card against `HISTORY_CARD_RE`.
- **Correction to PR A's note** (row (a), the child prefilter's `*ovd*` and `*overlord*` dropped): case 1 fails on seven
  new-name rows, not six (review 4561, C1). The failing-test count stays 1.
- **Corrections to PR B's note** (`rebrand-phase-3-placement.md`), from review 4656 F1: the four mutation rows went stale
  in its second fix round, because new cases there also go red. Row D1 fails 2 cases, F3a 3, F3b 2 and F1 2. This PR adds
  cases to the same suites, so its own rows below are counted afresh.

## The carries

`rebrand-p3-placement-wording-carries` (review 4656):

| Finding | Carried in |
|---|---|
| F2: the update case was managed but not converged | `ccrc-update-phases.test.ts`: the release is packed with `selfConvergedTree`, a control run of `--to` without `--force` stops at "nothing to do" and runs no staged install, and the title and comment say managed (`desired none`) and converged; the false "at its floor" claim is gone |
| F3: the unmeasured exception to idle | The decider's rule 4 paragraph and its `foreign` verdict line; the two suites' headers |
| F4: the rollback sentence was too general | The decider's header: the next install puts back the old names its role installs, and a link whose old name stays gone is removed by `place`. The same sentence in `ccd/ccrc` goes to C2.4, which holds that file |
| F5: `--downgrade` matters on more than a restored update | Doctor's comment above `_check_second-names`: after a rollback, a hand downgrade or a restored update; the floor is never lowered |
| F6: the placeholder version | Where the stamp carries no `vX.Y.Z`, both remedies end by saying so and pointing at `<proved name> version` for the build. `--downgrade` stays in the placeholder form |

`rebrand-p3a-carries` (review 4561): the comment above the client's tie in `rebrand-command-names.test.ts` names only QZP
and the mail-hold acknowledgement as spelling the client from ccrc's name; the prefilter glob meets it only as a
substring. The assertion is kept.

## The new guards, and their mutation rows

Each row was made with the edit tool, measured red through `ccrc test` with the file run alone, and restored with
`git checkout` of that one file before the next row.

| Row | Mutation | Red cases |
|---|---|---|
| (a) the verb's ours arm | `name` prints the old name on `ours` | `ccrc-second-names`: ours. `ccrc-doctor-second-names`: ours, and the placed-names half of the no-decider case |
| (b) the verb's other arm | `name` prints the second name on every verdict that is not `ours` | `ccrc-second-names`: foreign; absent, idle, stale and unmeasured. `ccrc-doctor-second-names`: 5 cases, foreign and absent, and PR B's "WARN, first, on a FOREIGN file", "WARN when a second name is owed … or stale" and "the remedy names the version … from its build stamp" (the review re-measured this; the first record said 2) |
| (c) absent read as ours | the verb's test is `!= foreign` in place of `= ours` | `ccrc-second-names`: absent, idle, stale and unmeasured. `ccrc-doctor-second-names`: 4 cases, absent among them (the review re-measured this; the first record said 1) |
| (d) doctor's fallback | `_dr_proved_name` prints nothing, not the old name, when the decider gives no answer | `ccrc-doctor-second-names`: 3 cases, the no-decider case and the two planted-decider cases (re-counted in fix round 2; the first record said 1) |
| (e) doctor judges a name itself | `_dr_ask_names` sets `DR_CCRC=overlord`, the decider never asked | `ccrc-doctor-second-names`: 8 cases, the foreign, owed and stamped WARNs of PR B's describe, foreign, absent, the no-decider case and the two planted-decider cases (re-counted in fix round 2; the first record said 6) |
| (f) the placeholder sentence (F6) | the remedy's tag sentence is dropped where the stamp names no version | `ccrc-doctor-second-names`: the foreign and the owed WARN, and the ours case |
| (g) `cmd_doctor` never asks | the one `_dr_ask_names` line in `cmd_doctor` removed | `ccrc-doctor-fleet-box` (pools): 2 cases; `ccrc-doctor-exposure` (docs): 2 cases. Each pins an `ovd` remedy through a whole `ccrc doctor` run |
| (h) the ask at source time | the table's defaults replaced by a top-level ask | Three suites: `ccrc-doctor-second-names`, the no-decider case (its sourcing-asks-nothing half); `single-definition/kernel-tail-cadence`, "nothing runs at source time"; `census-w8/cadence`, "doctorSourceTimeCalls: none" (the third measured by the review) |
| (i) a shared remedy text built at source time (fix round 1, F1) | the caps reader's remedy back as a top-level string, which the function prints | `ccrc-doctor-second-names`: "the remedy texts several checks share are built after the ask" |
| (j) a remedy for another machine on the proved name (F2) | the skew remedy's `'ccrc rollout'` back to `'$DR_CCRC rollout'` | `ccrc-doctor-second-names`: "a remedy run on another machine names the old commands even where overlord is ours here" |
| (k) the plain-name filter deleted (F4) | `_dr_proved_name` keeps any non-empty answer | `ccrc-doctor-second-names`: "an answer that is not one plain name leaves the old names" |
| (l) the failure arm deleted (F4) | `_dr_proved_name` keeps the answer of a decider that exits non-zero | `ccrc-doctor-second-names`: "a decider that prints a name and then fails leaves the old names" |
| (m) a shared remedy text read at a print site from a top-level string (fix round 2, F2) | a top-level `DR_CCD_CAPS_FIX` holding `$DR_CCRC`, read by the docs check in place of `_dr_ccd_caps_fix` | `ccrc-doctor-second-names`: "a check that prints a shared remedy text prints the proved name" |
| (n) the `fleet` check's soft warning on the proved name (F3) | `'ccrc update' on the fleet host` back to `'$DR_CCRC update'` | `ccrc-doctor-second-names`: "… the fleet check's skip and soft warning" |
| (o) a box-token server arm on the proved name (F3) | the proof-unmeasured arm's `run ccrc doctor` back to `run $DR_CCRC doctor` | `doctor-box-token`: "server: proof-unmeasured" |
| (p) the approval key on the proved name (F1) | `(ccrc install --role …` back to `($DR_CCRC install --role …` | `ccrc-doctor-second-names`: "… the approval key beside sessions" |
| (q) the reasoning store's rollout on the proved name (F1) | `or ccrc rollout --to` back to `or $DR_CCRC rollout --to` | `ccrc-doctor-codex-direct`: "where overlord is ours, the newer store's remedy names it for this box and the old name for the rollout" |
| (r) the runbook's paragraph deleted (F4) | the paragraph after the quote removed | `runbook-holds`: "Step 2's FAIL wrappers remedy is the real remedy, not a paraphrase" |

Rows (a) to (c) and (f) were measured on the first shape, which asked at source time. The verb's rows do not depend on
where doctor asks; doctor's half of them runs through the suite's `check`, which now asks as `cmd_doctor` does. Rows (g)
and (h) were measured on the final shape, rows (i) to (l) in fix round 1, and rows (d), (e) and (m) to (r) in fix
round 2.

## What ran

Every suite ran through `ccrc test`, one file at a time with at most two workers, on fixture homes only. The shell lint
ratchet never ran.

- **First full pass, red.** The first sweep also renamed lines that describe a command doctor or a timer ran. Seven
  suites went red on that: caps-reader, pane-scope-stop, carry-copies, kit-launch, exposure, fleet-box and codex-host.
  Those lines were put back (`doctor-descriptions-keep-the-name-that-ran`). The remedies in exposure, fleet-box and
  codex-host that tell the reader to run `ccd` were re-pinned to `ovd`, which the healthy fixture places. Green on re-run:
  caps-reader 13, pane-scope-stop 4, carry-copies 18, kit-launch 12, exposure 34, fleet-box 23 and codex-host 60, the
  last three filtered to the describes that hold those pins. Also green: model-advance 112.
- **Second pass, the rest of the doctor suites and the readers named in the plan.** Green: artifacts 24, auto-memory 13,
  browser-mcp 7, cap-floor 17, codex 118, core-auth 98 (12 skipped), core 118 (3 skipped), fleet-wrappers 74, fleet 115,
  graphify 72, overlord-journals 23, overlord-mods 32, quiz 15, session-path 40, sigstore-root 14, test-slice 5, testbox 12,
  pool-name-parity 22, doctor-cadence 49, doctor-box-token 284, approvals-doctor 9, ccd-land-probe-doctor 5,
  ccrc-install-landing 59, ccrc-update-phases 257 (8 skipped), rebrand-command-names 17, growth-check 63,
  ccrc-second-names 14, ccrc-doctor-second-names 15.
  Three files were red. Two of them, codex-fix (11) and codex-direct (1), copy doctor functions into a shell of their own
  without sourcing the file, so `DR_CCRC` was unbound under `set -u`. Their harnesses now set both names to the old ones,
  and they re-ran green: codex-fix 76 and codex-direct 124. The third, core-state, timed out once under load and re-ran
  green alone: 74.
- **Third pass, the readers of doctor's text outside the doctor suites.** Green: ccrc-cli 38, ccrc-models 210,
  ccrc-settings-census 22, ccrc-token-sync 93, ccrc-codex-lifecycle 108, census-w8/cadence 12, ccrc-account 375.
- **The pull request's first run, red** (tip 6202979018). Three server shards failed:
  - the two doctor source-time guards (see "How doctor asks");
  - `runbook-holds`, whose dated stage-2 runbook quotes the wrappers remedy from the table. It now reads the template with
    `$DR_CCRC` replaced by `ccrc`, the name the runbook quotes. In fix round 1 the runbook gained a line beside the quote:
    a fresh install on this tree places `overlord` and prints `overlord doctor`. The pin was not loosened. In fix round 2
    the paragraph says where the other spelling sits (the re-run clause in the middle of the remedy; the line still ends
    with the symlink sentence), the "exactly this" sentence says either spelling is right, and the pin holds the
    paragraph: it reads the re-run clause from the template and finds it in the runbook with each name (row (r)).

  After the ask moved into `cmd_doctor`, these were green: ccrc-doctor-second-names 15,
  single-definition/kernel-tail-cadence 6, census-w8/cadence 12, codex-fix 76, codex-direct 124, growth-check 63,
  exposure 34 and fleet-box 23 (filtered as above), codex-host 60 (filtered, after its two direct runners asked as
  `cmd_doctor` does), ccrc-doctor-core 118, runbook-holds 23 and ccrc-cli 38.
- **Shellcheck**, on the changed shell files alone, with one invocation on both sides (`shellcheck -f gcc <file>` from
  `ccd/`, at the merge base and at the tip): `ccd/ccrc-second-names` 0 and 0; `ccd/ccrc-doctor-checks` 69 and 69; `ccd/ccrc`
  146 and 146. The change adds and removes no finding. (The first record said 68 against 69; that compared two
  invocations.) `bash -n` is clean on all three.
- **Growth**, by `netGrowth` in `server/test/growthCheck.ts`, merge base to tip: the doctor table 7683 to 7691 lines (+8)
  and `ccd/ccrc` +1, each as CI counts it, against a limit of 40; the decider 90 to 99 (+9), which CI's growth list does
  not include, so no limit applies to it there. Fix round 2 adds none.
- **Fix round 1.** Green, each file alone: ccrc-doctor-second-names 19 (four new cases), ccrc-second-names 14,
  ccrc-doctor-fleet 115, doctor-box-token 284, ccrc-doctor-caps-reader 13, ccrc-doctor-session-path 40,
  ccrc-doctor-graphify 72, ccrc-doctor-artifacts 24, single-definition/kernel-tail-cadence 6, census-w8/cadence 12,
  growth-check 63 (3 skipped), runbook-holds 23, rebrand-command-names 17, codex-fix 76, codex-direct 124 (1 skipped),
  ccrc-doctor-fleet-box 69 and ccrc-doctor-core 118 (3 skipped).
- **Fix round 2.** Green, each file alone: ccrc-doctor-second-names 22 (three new cases), doctor-box-token 286 (two new),
  ccrc-doctor-codex-direct 125 (1 skipped; one new), runbook-holds 23, approvals-doctor 9, ccrc-doctor-core 118
  (3 skipped), ccrc-doctor-fleet 115, ccrc-doctor-caps-reader 13, ccrc-doctor-cap-floor 17,
  single-definition/kernel-tail-cadence 6, census-w8/cadence 12, growth-check 63 (3 skipped), codex-fix 76, codex-host 325
  (4 skipped; the full file, where the first record's 60 was the two describes that hold its pins), session-path 40,
  graphify 72, rebrand-command-names 17 and ccrc-second-names 14. Shellcheck on the doctor table: 69, as at the merge
  base; `bash -n` clean.

## Departures

- `doctor-asks-in-a-held-file`: the one line that asks, in `cmd_doctor`, is in `ccd/ccrc`, which run 4658 holds. It rides
  this pull request with that holder's yes (delivery 47202) and the coordinator's ruling (delivery 47201); the holder
  changes no line near it. Under "How doctor asks" is why the ask cannot sit in the table.
- `doctor-descriptions-keep-the-name-that-ran`: the ruling says remedies print the proved name. A verdict that reports
  a command doctor or a timer ran keeps the name that ran, because naming `ovd` for a call made as `ccd` would misstate
  what happened. Only commands the reader is to run on this box move (the next departure).
- `remedies-for-another-machine-keep-the-old-names` (fix round 1, F2, and fix round 2, F1): the ask proves a name for
  this box only, so a remedy the reader runs on another machine prints the literal old names, which every box has. The
  seven lines are listed under "How doctor asks", each marked `# another machine` in the table.
- `doctor-api-name-not-asked`: doctor asks no name for `ccrc-api`. Its two mentions in printed text are a path and a
  noun, so there is nothing to print by a proved name.

## Hook refusals met while building

- The session hook refused a read-only `diff` run after a `cd` into a directory held in a variable, because it could not
  resolve the directory and a deny rule names files under one it might be. Nothing ran. It was redone once with literal
  absolute paths, as a read.
- The same refusal, for the same reason, met a `grep` of test logs after a `cd` into a directory held in a variable. It
  was redone once with a literal path, as a read.
