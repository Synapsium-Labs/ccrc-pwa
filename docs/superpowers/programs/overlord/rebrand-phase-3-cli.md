# The rebrand to Overlord, phase 3, the text: C2.4, the `ccrc` CLI's messages, notes for the ledger

Run 4734 builds piece C2.4 of the text phase of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`
(section 4.2, section 5 and section 6). C2.4 moves the text of `ccd/ccrc`'s own messages to the second names that #4008
places, through the decider's `name` verb that #4044 (C2.1) added. It is two pull requests:

- **PR A (this one):** the `account`, `models` and `codex` verbs, and their paragraphs of the help;
- **PR B (a later run, after this one lands):** the `update` and `install` families and `deploy/`.

This note says:

- the rule, and where the CLI asks;
- the helper's move into `ccd/ccrc`, and the characterization test that came first;
- which lines moved and which kept the old name;
- this pull request's share of the expect lines;
- the new guards and the test that goes red when each is removed (measured);
- what ran, and where it was red on `main` too;
- where the build departed from the brief, each by a slug.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: the name is chosen by a script the product ships
(`ccd/ccrc-second-names`), and printed by the product's own CLI.

## The rule, and where the CLI asks

The coordinator's call 2844: CLI text names the new command only where the decider proves it ours on this box (verdict
`ours`); any other verdict, or a decider that does not answer, prints the old name. The CLI reads the decider once per
run, one variable per name, never per line. A line for a box that may predate placement or roll back below it keeps the
old name, as the doctor piece ruled.

- `_ccrc_ask_names` sets `NAME_CCRC` (`overlord` or `ccrc`) and `NAME_CCD` (`ovd` or `ccd`). Sourcing `ccd/ccrc` asks
  nothing: both hold the old names until a verb asks.
- `cmd_account`, `cmd_models` and `cmd_codex` ask on their first line, before `--help` and before any refusal.
- `usage` asks too, because its `models` and `codex` paragraphs name the command and a top-level `--help` reaches it
  before any verb. The ask is idempotent (`NAMES_ASKED`): a second call in the same run keeps the first answer, so
  `ccrc codex --help` asks the decider twice (once per name), not four times.
- A helper of these families that another verb reaches (the codex tier helpers under `install`, `update` and
  `doctor --fix`, the models helpers under `update`) prints whatever that run asked. A doctor run asks (doctor's
  `_dr_ask_names` calls the same ask), so it prints the proved name; an `install` or `update` run does not ask yet, so it
  prints the old names until PR B adds the ask there (`cli-other-verbs-ask-in-pr-b`).

## The helper moved into `ccd/ccrc`

Doctor's `_dr_proved_name` lived in `ccd/ccrc-doctor-checks`, which only `cmd_doctor` sources, so the CLI's verbs could
not reach it. It moved into `ccd/ccrc` as `_ccrc_proved_name`, with the same body, beside the ask. Doctor's
`_dr_ask_names` now calls `_ccrc_ask_names` and copies its two words into `DR_CCRC` and `DR_CCD`, so one helper and one
ask serve both, and doctor's ~260 `$DR_CCRC`/`$DR_CCD` lines are untouched.

Characterization first: `server/test/ccrc-cli-second-names.test.ts`'s first describe pinned the doctor helper's answers
(ours, foreign, absent, no decider, a decider that fails, an answer that is not one plain name) and was green on `main`
(commit 1). The move commit (commit 2) changed only the function the test calls and dropped its sourcing of the doctor
table. The doctor suites ran green unchanged across the move.

## Which lines moved, and which kept the old name

194 of `main`'s lines in `ccd/ccrc` are replaced. 193 are messages that now name the command by the proved name: 190
read `$NAME_CCRC`, and `_models_summary`'s three jq hints read `\($ccrc)`. The 194th is that jq program's argument line
(below). A subagent sweep made them and I reviewed each line; two of its edits were put back (below), and review round
1 found three it had missed, `_acct_remove_usage`'s install and retry hints in `account remove`'s
`usage-refresh-in-flight` refusal, now moved and counted here. The sweep had the same classes as C2.1's doctor sweep:

| Moved to `$NAME_CCRC` | Kept `ccrc` or `ccd` |
|---|---|
| A remedy or hint the reader runs on this box: "run '… install'", "Run: … models X init …", "'… account roster' lists what is there", "'… codex status $id' shows the lane", "'… doctor' names what is missing" | Product nouns: "a bug in ccrc", "older than this ccrc", "a complete ccrc install", "ccrc left it running", "ccd execs it", "ccd will place nothing" |
| A usage error naming the command form the reader typed or should type: "… account add has no argument", "… codex needs a subcommand: … codex {start\|…}" | A line that reports what another process, or an internal call, ran: "another 'ccrc models $id' change", "'ccrc models $ACCT_ID init codex' refused", "another 'ccrc codex' start or stop has held lane …", "'ccrc models' could not render …" |
| The help's quoted examples in the `models` and `codex` paragraphs | A line for another machine or a rolled-back box: "Run 'ccrc codex $sub $id' on the fleet box" (printed on a server-role box), the runtime line that says what "a ccrc from before the runtime became optional" does after a rollback |
| | The program's own prefixes (`$PROG`, `_codex_say`'s `ccrc codex: <code>:`, `printf 'ccrc: models push skipped …'`), paths, unit names, `CCRC_*` names, comments |

The two put back were the sweep's `'$NAME_CCRC models' could not render …` and `another '$NAME_CCRC codex' start or stop
…`: each reports what another process or an internal call ran (`cli-what-ran-keeps-the-name`).

One `jq` program, `_models_summary`'s, names the command inside its single-quoted program, so it gained
`--arg ccrc "$NAME_CCRC"` and reads `\($ccrc)` in its three hints.

No line in these families tells the reader to run `ccd`, and none names `ccrc-api`, so `NAME_CCD` is asked (doctor reads
it) and no CLI line here prints it (`cli-api-name-not-asked`).

## This pull request's share of the expect lines

The plan counted about 780 expect lines across C2.4. In the 28 family suites (`ccrc-account*`, `ccrc-models*`,
`ccrc-codex*`, `models-op*`, `lane-models-op` and `single-definition/models-op`), 231 expect lines name `ccrc`. **None
moved.** Every fixture HOME in those suites places no `overlord` link, so the decider answers `absent` there and every
message keeps `ccrc`: those 231 lines now pin the fallback. The new suite pins the `ours` arm and each fallback, one
message per family under each, plus `account remove`'s refusal hints and the `models show` summary under the `ours`
and `absent` arms.

## The new guards, and their mutation rows

Each row was made with the edit tool, measured red through `ccrc test` with the file run alone, and restored with
`git checkout` of that one file before the next row. Rows 2 and 3 mutate the decider, under a claim taken for them and
released after.

| Row | Mutation | Red cases |
|---|---|---|
| (1) the helper's ours arm | `_ccrc_proved_name` prints the old name for any answer | `ccrc-cli-second-names`: 8 (ours, foreign's untouched names, the three families' ours, the help, once per run, sourcing). `ccrc-doctor-second-names`: 5 |
| (2) foreign read as ours | the decider's `name` verb tests `!= absent` in place of `= ours` | `ccrc-cli-second-names`: 4 (foreign, and each family's foreign) |
| (3) absent read as ours | the decider's `name` verb tests `!= foreign` in place of `= ours` | `ccrc-cli-second-names`: 5 (absent, each family's absent, and the help's absent half) |
| (4) no answer read as the second name | the helper's empty arm prints `overlord`/`ovd` | `ccrc-cli-second-names`: 5 (no decider, the failing and non-plain deciders, and each family's no-answer case) |
| (5) the failure arm deleted | `\|\| n=""` becomes `\|\| true`, so a failing decider's answer is kept | `ccrc-cli-second-names`: 4 (the failing decider, and each family's no-answer case) |
| (6) the plain-name filter deleted | the helper keeps any non-empty answer | `ccrc-cli-second-names`: 1 (the capitalised and two-line answers) |
| (7a) the account verb never asks | `cmd_account`'s ask removed | `ccrc-cli-second-names`: account, ours |
| (7b) the models verb never asks | `cmd_models`'s ask removed | `ccrc-cli-second-names`: models, ours |
| (7c) the codex verb never asks | `cmd_codex`'s ask removed | `ccrc-cli-second-names`: codex, ours |
| (8) the ask runs on every call | the `NAMES_ASKED` guard removed | `ccrc-cli-second-names`: once per run (the decider's log reads four asks) |
| (9) the help never asks | `usage`'s ask removed | `ccrc-cli-second-names`: the help names overlord where it is ours |
| (10a) review round 1: the disabled-timer install hint keeps `ccrc` | `_acct_remove_usage`'s "this run disabled it" clause reads `'ccrc install'` | `ccrc-cli-second-names`: account remove's refusal hints |
| (10b) the not-enabled install hint keeps `ccrc` | its "this run did not disable it" clause reads `'ccrc install'` | `ccrc-cli-second-names`: account remove's refusal hints |
| (10c) the retry hint keeps `ccrc` | the refusal's `Retry 'ccrc account remove --id $1'` | `ccrc-cli-second-names`: account remove's refusal hints |
| (11) the summary's name hard-coded | `_models_summary`'s `--arg ccrc "$NAME_CCRC"` becomes `--arg ccrc ccrc` (the reviewer's mutant) | `ccrc-cli-second-names`: models show's summary. `ccrc-models` stays green (210), as the reviewer measured: its fixtures pin the fallback only |
| (12) the fixture PATH loses its tools | the test's `tools()` makes the directory with no links | `ccrc-cli-second-names`: the fixture PATH case |

The new suite's no-answer case per family now runs five decider shapes, each in a fresh fixture HOME: no decider, one
that cannot be read (mode 000), one that prints `overlord` and then fails, a capitalised answer and a two-line
answer. The no-decider and unreadable shapes go through the helper's failure arm, the other three through its filter.

**The fixture PATH** (review round 1). The suite's PATH had been `/usr/bin:/bin`, which finds node and jq only on a box
that keeps them there. It is now the fixture HOME's own `tools` directory, which holds links to the runner's own node
and jq (found once by the doctor fixture's `realPath`), then `/usr/bin:/bin`. That is the pattern the doctor suites'
stub bin uses. Checked two ways. First, a case runs `command -v node; command -v jq` under the suite's environment and
pins both answers to `<home>/tools/…`. Row 12 shows that case red when the links are missing. On this box node is also
in `/usr/bin`, so a green family case alone would not prove the links are used. Second, the suite runs green through
`ccrc test`, whose slice is not the session's shell.

## What ran

Every suite ran through `ccrc test`, one file at a time with at most two workers, on fixture homes only. The shell lint
ratchet never ran.

- **Before any edit:** ccrc-second-names 14, ccrc-doctor-second-names 22, rebrand-command-names 17 and
  single-definition/offered-commands 18, all green. The characterization describe was green on `main`'s helper (5).
- **After the move:** ccrc-cli-second-names 5, ccrc-doctor-second-names 22, single-definition/kernel-tail-cadence 6 and
  census-w8/cadence 12, all green.
- **First full pass after the sweep, red** (`suite: red`). One break was this change's: `ccrc-codex-launcher`'s
  "the no-node check stands in front of a real requirement" cuts `_codex_deps` out of `ccd/ccrc` into a bare shell under
  `set -u`, and that function's message now reads `$NAME_CCRC`, so the variable was unbound. Its harness now sets both
  names to the old ones, as C2.1 did for the doctor suites that copy functions (`codex-fix`, `codex-direct`). Green on
  re-run: 31. Two other files were red, and red on `main` too (below).
- **Green, each file alone:** ccrc-cli-second-names 20, ccrc-second-names 14, ccrc-doctor-second-names 22,
  rebrand-command-names 17, single-definition/offered-commands 18, ccrc-models 210, ccrc-models-lock 38, ccrc-cli 38,
  ccrc-account 375, ccrc-account-auth-start 18, -backfill 7, -check-seed 7, -codex-add 90, -enable-ready 5, -kill 5,
  -lane-state 19, -lock 8, -method-switch 6, -openrouter-v2 58, -paste 6, -reauth 7, -remove-v2 13, -set 15,
  -signed-out 34 (1 skipped), ccrc-codex-lifecycle 108, ccrc-codex-launcher 31, ccrc-codex-bridge 71,
  ccrc-install-codex 86, single-definition/models-op 10, models-op-shared 67, models-op-hold-ends 27,
  lane-models-op 75, doctor-box-token 286, ccrc-doctor-codex-host 325 (4 skipped), ccrc-doctor-codex-fix 76,
  ccrc-doctor-codex-direct 125 (1 skipped), ccrc-doctor-codex 118, ccrc-doctor-fleet-box 69, ccrc-doctor-exposure 245
  (5 skipped), growth-check 63 (3 skipped), session-hook-rebrand-names 9.
- **Red here and on `main` alike, so not this change's** (`main-red-at-the-workspace-path`): `ccrc-codex`, 2 of 140
  (`_codex_pid_listens`: the connected-socket case times out at 20 s, and the unreadable-fd case reads `1|` where it
  expects `3|/proc/1/fd is unreadable`), and `ccrc-models-advance`, 6 of 182 (stall cases that end at about 85 s
  against a 40 s bound, at a load of about 16 on 16 cores). `main`'s `ccd/ccrc` and doctor table, put into this
  workspace, fail the same cases; this branch's two files, put into a scratch copy of `main` under the session's temp
  root, pass them (13 of 13 `_codex_pid_listens` cases). So the red follows the workspace's path, not the code. CI is the
  arbiter for both.
- **Shellcheck**, on the changed shell files alone, one invocation on both sides (`shellcheck -f gcc <file>` from `ccd/`,
  at `main` and at the tip): `ccd/ccrc` 146 and 146, `ccd/ccrc-doctor-checks` 69 and 69. The first tip read 147: the
  ask's `NAME_CCD` assignment reads as unused inside `ccd/ccrc` (doctor's table reads it), so that assignment is on its
  own line under an SC2034 directive. `bash -n` is clean on both.
- **Growth**, code lines without comments or blanks, `main` to tip: `ccd/ccrc` 15453 to 15469 (+16, against the
  listed file's limit of 40) and the doctor table 7691 to 7686 (−5). growth-check 63 (3 skipped) green at the tip.
- **Review round 1's fix**, each file alone: ccrc-cli-second-names 23, ccrc-models 210, ccrc-account 375 (its
  `usage-refresh-in-flight` cases pin the absent arm's `'ccrc install'` and retry hints, unchanged),
  ccrc-account-remove-v2 13 and ccrc-doctor-second-names 22, all green. Rows 10 to 12 above were measured red and
  restored. Shellcheck on `ccd/ccrc` still reads 146, and `bash -n` is clean. The round also put back three lines the
  sweep had changed in their leading spaces only (a `return 1 ;;` in `_codex_stop_tier` and two `exit 1` in
  `_codex_cmd_switch`), so the diff from `main` has no whitespace-only line.

## Departures

- `cli-names-shared-helper-in-ccrc`: the brief allowed reuse of doctor's helper if `ccd/ccrc` could reach it, else a
  move to one shared place. It could not (the doctor table is sourced only by `cmd_doctor`), so the helper and the ask
  moved into `ccd/ccrc`, and doctor's `_dr_ask_names` derives its two words from the shared ask. Doctor keeps its
  `DR_CCRC`/`DR_CCD` names, so the move removed the helper's five lines from the doctor table, rewrote its ask and one
  comment line, and touched none of its ~260 readers.
- `cli-usage-asks`: `usage` asks too, so the help's `models` and `codex` paragraphs can name the proved command. The
  help is shared with PR B's families; PR B's paragraphs ride the same ask.
- `cli-what-ran-keeps-the-name`: as in C2.1, a line that reports what another process or an internal call ran keeps the
  name that ran. Two of the sweep's edits were put back for it.
- `cli-other-verbs-ask-in-pr-b`: a helper of these families reached from `install` or `update` prints the old names
  until PR B adds the ask to those verbs; a doctor run already asks.
- `cli-api-name-not-asked`: no line in these families names `ccrc-api`, and none tells the reader to run `ccd`, so the
  CLI prints neither second name here. `NAME_CCD` is asked for doctor.
- `deploy-op-messages-in-pr-b`: the node halves of these verbs, `deploy/account-op.mjs` and `deploy/models-op.mjs`, print
  messages that name `ccrc` too (for example "Check it first: ccrc account check --id …"). They are under `deploy/`, so
  they are PR B's.

## Hook refusals met while building

- The graphify gate refused one `grep` of `ccd/ccrc` because this session had not yet asked the knowledge graph. One
  graph query answered it, and the same `grep` then ran. Nothing was refused for the words in a call.
