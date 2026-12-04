# Collaboration G, the session hook groundwork: task note

The task note of plan [`2026-12-04-overlord-collab-g-hook-groundwork.md`](../../plans/2026-12-04-overlord-collab-g-hook-groundwork.md),
Tasks 1 to 9, which build section 8 of the collaboration design
([`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md)): programme
overlord, wave 321, run 4910, pull request #4241. The coordinator folds this note into the programme ledger. This pull
request edits no ledger. Its own plan's Deviations section is edited under the head commit's `Ledger-Edit` trailer.

**Harness dependence: none added.** G reads only payload fields the hook already reads (the Stop payload's
`transcript_path`, the PreToolUse and PostToolUse payloads, SessionStart's `source`) and registers no hook event.

**What G changes for a session or the operator: nothing.** No session sees anything new, no reading moves, no mail is
sent and no Shadow lanes row is added. Task 8 (`server/test/collab-g-no-behaviour.test.ts`) holds each surface to `main`
at the plan's base, `f9c958b251` (section 6 below).

## 1. What G stores, and where

| What | Where | Kept | Read by |
|---|---|---|---|
| A `deny` report: the arm's id (`shared/hook-deny-arms.ts`), the tool, the arm's rule word, never the command | `continuity_hook_reports`, kind `deny`, key the arm, detail `{tool, rule}` | 7 days (`REPORT_KEEP_MS`), as every row | nothing yet |
| A `loop` report: the third repeat of one deny fingerprint on the main thread | `continuity_hook_reports`, kind `loop`, key the fingerprint, detail `{n, source, tool, firstAt, lastAt}` | 7 days | nothing yet |
| A `turn-end` report: a dispatched child's main-thread turn ended (word, text cut to 16 KiB, counts) | not stored: the door answers 200 `{ ok }` with no row, verdict, observation or log line | — | nothing |
| The loop state `{fp, n, source, tool, firstAt, lastAt}` | the turn marker `$REG/<id>.turn.json`, key `loop`, present only while a main-thread deny repeats | carried on every kind for the same session; dropped by `clear`, by a foreign line, and by the same tool's PostToolUse | nothing yet (the reader ignores it) |
| The turn's counts `tools` and `plumb` | the turn marker, a child's `done` line only, only when measured (absent, never 0) | until the next line | nothing yet (the reader ignores them) |
| The turn-end arm's own key (the newest entry it reported) | `$REG/<id>.turnendkey`, 0600 | purged with the row by `_reg_purge` (registry field 66) | the arm itself, next Stop |

The readers' lane reads an allow list since Task 1 (`READER_EVENT_KINDS`: `reader-start`, `reader-stop`,
`readers-clear`), so no kind stored for another reader reaches `readersRunning`. That landed before the door stored any
new kind, as section 8 orders.

## 2. Departures

| Number | Slug | What |
|---|---|---|
| D-9328 | `loop-state-keeps-its-tool` | the marker's `loop`, and the `loop` report, carry `tool` beside the spec's five fields: the same-tool reset of §6.2 needs it |
| D-9329 | `loop-failures-wait-for-6-2` | G folds denies only, with the same-tool success reset; failures, their mask list and the post-tool failure event are section 6.2's |
| D-9330 | `loop-fp-text-for-denies` | a deny's fingerprint text is `source`, tool, arm and rule, cut to 120 characters, unmasked; its program is the hook's `LOOP_FP_JQ`; the vectors file is `server/test/fixtures/loop-fp/vectors.json` |
| D-9331 | `door-takes-loop-n-from-two` | `hookReportOf` takes `n ≥ 2` while the hook sends only `n = 3` |
| D-9332 | `work-state-slot-asks-a-cap` | the SessionStart slot asks `work-state-v1`, which no server advertises until section 3; the cap census holds it `PENDING` |
| D-9333 | `no-migration-for-new-kinds` | `continuity_hook_reports.kind` has no CHECK, so G takes no migration slot |
| D-9339 | `g-lib-files-fold-into-shipped-files` | no new lib file: `LOOP_FP_JQ` lives in the hook, `plumbing_list` is a `def` in `ccd/lib/transcript.jq` |
| D-9349 | `plumbing-pin-holds-work-state-pending` | `work-state set` and `work-state show` are on §6.1's list but are not client verbs yet; the pin holds them `PENDING` |
| D-9350 | `g-hook-growth-waiver` | `ccd/session-hook.sh` grows past the 40-line limit; one waiver, section 9 below |
| D-9365 | `turn-end-read-bounded-and-skipped` | fix round 1's bounded read: the `toolsCut` wire field, every call past the budget counted as work, and a failed or overdue read's span skipped through a 256 KiB, 1 s read with no report (section 10) |

One more change, not a departure: **the loop fold bounds its tool name.** Task 8's largest-line case showed that the fold
copied the raw tool name into the marker. A name of about 2,000 characters (Claude Code never sends one) would push a full
line past the reader's 4,096 bytes, and the line would read `malformed`: a behaviour change. The fold now writes nothing
for a name longer than a report's `TOOL_NAME_MAX` (128). `session-hook-collab-g.test.ts` pins it, and Task 8's case
proves the largest line still reads.

## 3. Constraints G places on later sections

- **X5 (the turn boundary), constrained.** The turn-end arm uses its own key file, then the newest real prompt, the reply
  arm's rule (Q1). Section 2's plan may replace it. The door stores nothing, so nothing depends on it, and changing it
  costs one file and its purge line.
- **X6 (a last-produced time), left wholly open.** G carries no time across turns: only per-turn `tools` and `plumb`
  (Q2). Section 6.1 should not read G as having chosen the marker as that fact's home.
- **X2 (the grammar's open forms), constrained in the safe direction only.** Each open form counts as work (`tools`), so
  a clock can restart too often but never ring a busy worker (Q3). Section 6.1 settles X2 by editing `plumbing_list` and
  `turn_tools` in `transcript.jq`, not the hook.
- **Counts may be cut, and a turn may be skipped (D-9365).** A turn's counts may carry `toolsCut: true`: past the budget
  every call counted as work, so `tools` is a floor and `plumb` may be low. A turn whose read failed or passed its deadline
  sends no turn-end and writes no counts, and the next turn-end reports only its own turn. A clock in section 6.1 or a
  verdict in section 2 must read a cut count as work and a missing turn as unmeasured, never as idle.

## 4. The rollback residual (Review Focus 1)

A server rolled back below this pull request still runs the old `readerEventsSince`, which selects
`kind NOT IN ('witness', 'model-switch')`. A stored `deny` or `loop` row does not narrow there, so that server reads
`readersRunning` as unmeasured for the rows' 7 days. A soft renewal then waits (`waitFor: 'unmeasured'`). This fails
toward waiting, never toward a renewal under a running reader. No build of this pull request can fix an older server.
The residual ends when the rows age out or the server rolls forward.

## 5. Cost

Measured with a scratch script (not committed) that runs `main`'s hook (`f9c958b251`) and G's hook interleaved, 40 runs
each after a warm-up, in fixture HOMEs on this box at load 9 to 14. Each cell is p50 / p95 in milliseconds. The client was
a stub that reads the body and answers 200 at once, so the figures leave out a real send's round trip; the door's
`REPORT_TIMEOUT_S` bound caps that at 3 s. Before each Stop the transcript gets a fresh small turn, as a real session's would.
This method differs from the `CCRC_PERF=1` cases of Task 9, which cannot time a denied call or a Stop.

| Event | Child row, `main` | Child row, G | Plain row, `main` | Plain row, G |
|---|---|---|---|---|
| PreToolUse, allowed | 161 / 373 | 168 / 362 | 176 / 220 | 148 / 225 |
| PreToolUse, denied | 112 / 181 | 225 / 318 | 122 / 198 | 220 / 399 |
| PostToolUse | 88 / 103 | 88 / 111 | 78 / 121 | 79 / 111 |
| Stop | 111 / 214 | 202 / 298 | 102 / 208 | 108 / 195 |
| SessionStart, compact | 109 / 205 | 112 / 204 | 185 / 316 | 170 / 298 |

- An allowed PreToolUse, a PostToolUse and a SessionStart do not move: no new fork on those paths. A PostToolUse forks
  only when the marker line already holds a loop, which a builtin test decides.
- A denied call pays about 100 ms at p50 (p95: +137 ms on a child row, +201 ms on a plain row): the deny report's one
  bounded send, the fingerprint's hash and the marker fold. It is paid on a denied call only, which Claude Code does not run.
- A child's main-thread Stop pays about 90 ms at p50 on a fresh small turn: one tail read and one jq (as the Overlord's reply
  arm does), the key write, and one bounded send. A plain row's Stop does not move.
- A large turn costs more, and is bounded (review 4958 F1). The reader's cost grows with the characters of the turn's Bash
  commands, so it reads at most 32768 characters of commands a turn and reports the counts past that as cut (`toolsCut`).
  A turn of 100 commands of 8000 characters, through the hook's own tail and jq on this box at load 11 to 15: 323 ms with
  the budget, 19.6 s without it, far past the 3 s deadline. The review measured 7.0 to 7.9 s for that turn without the
  budget at load 42 to 45. A read that still passes its deadline records its span as skipped, so it is paid once, not on
  every later Stop.
- The `CCRC_PERF=1` budget cases of `session-hook.test.ts`, run on G's tree under that load, each failed once and
  passed on the next run, a different case each time: load. The interleaved measure above is the controlled comparison.

## 6. The proof that G changes no behaviour (Task 8)

`server/test/collab-g-no-behaviour.test.ts` holds one case per surface:

- **Readings.** `deny`, `loop` and an unknown kind stored leave the reader count, the soft-renewal answer, the witnesses
  and the model switches as they were.
- **The marker.** A `working`, `done` or `failed` line with `tools`, `plumb` and `loop` reads deep-equal to the same line
  without them, the largest line the hook can write still reads, and `mailTurnIdle` (every mode) and the stall lane's
  view of the mark agree.
- **The session's view.** The hook's stdout for PreToolUse (allowed, denied, and the third repeat that sends the loop
  report), PostToolUse, Stop, SubagentStop and SessionStart compact, resume and clear, on a child row and a plain row,
  is byte-identical to golden outputs recorded from `main`'s own hook (`server/test/fixtures/collab-g-golden/stdout.json`),
  with `work-state-v1` advertised. Two recordings were byte-identical.
- **Mail.** A turn-end, a deny and a loop through the real door leave `mail`, `mail_deliveries`, `run_events` and
  `feed_events` unchanged. Only the two report rows are stored.
- **No lane row.** No Shadow lanes row names any of it.

Mutation record, counting only what is recorded: the plan's 20 mutation rows (Tasks 1, 3, 4, 5 and 6: 3, 4, 6, 5 and 2
rows) were each killed by the test the row names, measured during the build and not re-run by anything committed. The
`hookReportOf` floor's 23 mutants are committed in `server/test/sim/hookReportSets.ts` (G1 to G23; G21 to G23 added in the
fix round of section 10), and the floor suite kills all of them. Each Task 8 surface went red under a
mutant that changed it: the slot printing, the deny tail printing, the loop report printing, the turn-end body printing,
the readers' query restored to `main`'s deny list, the marker reader refusing a line with `loop`, and the door storing a
turn-end. Fix round 1's four mutants are in section 10.

## 7. Two structural notes

- **`_hook_server_cap` moved.** The hook runs top to bottom, so a function exists only once its definition has run.
  The SessionStart slot calls the capability gate, which was defined below the SessionStart block. It moved, with its
  comment and unchanged, to just after `_hook_work_state_eligible`. A pointer comment stays at its old place.
- **The capability census.** `session-hook-agent-events.test.ts` requires every word the hook asks to be in
  `SERVER_CAPS`. `work-state-v1` is held in a `PENDING` set there, which must be asked and must not be advertised
  (D-9332), so the census goes red the day a server advertises it.

## 8. What section 3 (PR 2) inherits

- **The plumbing pin's `PENDING` pair** (D-9349): `work-state set` and `work-state show` in `hook-plumbing-list.test.ts`.
  The pin goes red when section 3 adds them to the client's verb table; that change empties the set.
- **The capability census's `PENDING` entry** (D-9332): `work-state-v1` in `session-hook-agent-events.test.ts`. Advertising
  the word reds it; that change moves the word into `SERVER_CAPS` and empties the set.
- **The slot itself**: `_hook_work_state_eligible` and the `compact|resume|clear` slot that only asks. Section 3 gives it
  its print. Any print into the session's context goes behind the researcher predicate (`_hook_is_researcher`), as the
  hook's other context prints do. The holder of the hook's claim asked for that.

Other sections inherit the constraints of section 3 above: section 2 the turn-end verdict and X5's key rule; section 6.1
X2 and X6; section 6.2 failures, the mask list and the option to report `n = 2` (D-9331).

## 9. The growth waiver (D-9350)

`ccd/session-hook.sh` grows by 69 net code lines against the merge base (measured with `growthCheck.ts`'s
`codeLines`), over the 40-line limit. `ccd/ccd` grows by 0. The waiver is
`server/test/growth-waivers/D-9350-ccd-session-hook-sh.json`, `maxDelta` 69. The reason is in the waiver: each piece is
a hook event's own act, and the hook loads no library, so it stays in the hook.

## 10. Fix round 1 (review 4958)

- **F1, the turn-end read is bounded in work, and a timeout is not sticky.** `turn_tools` (`ccd/lib/transcript.jq`) reads
  at most `tt_budget` (32768) characters of Bash commands a turn. The first call past it, and every call after it, counts
  as work unread (the safe direction of section 6.1), and the counts carry `toolsCut: true` on the body and on the done
  line. A call that is not a readable Bash command costs nothing from the budget. The door's parser takes `toolsCut` as an
  optional boolean (absent reads false; a cut with no counts is refused). It is a new wire field, additive. When the read
  fails or passes its deadline, the hook sends nothing and writes no counts. It then reads the last 256 KiB under a 1 s
  bound and keeps that window's last assistant row as the key (`turn_end_skip_key`), so the span is recorded as skipped.
  The hook comment no longer says a lost turn-end is healed by the next one. Pins: in `ccd-transcript-turn-reply.test.ts`,
  the large turn (100 commands of 8000 characters) under 1.5 s with its counts cut, the budget's exact edge, and the
  skip key. In `session-hook-collab-g.test.ts`, the cut on the body and the done line, and a forced timeout through a
  `jq` that hangs on the turn-end read only, after which the next Stop reads only what follows. The code-line count is
  unchanged, so D-9350 is not widened.
- **F2, two hooks racing on one marker (the plan's Review Focus 5).** `session-hook-collab-g.test.ts` runs three deny
  folds beside a done write, and beside a reset of the loop's tool, at once, four rounds each. The line is always one
  whole line that the marker reader reads, every deny is still reported, no temp file is left, and a loop present has
  `n` from 1 to 3: a lost fold only lowers `n`.
- **M3, the park's deny report.** `session-hook-approval-park.test.ts`'s client now records `sessions report` bodies. A
  parked answer sends exactly one deny report with the arm `approval-park` and no rule, and a ruled deny and an allow
  send none.
- **A1.** Both comments now say "every deny the hook itself decides", and say that the approval wait's ruled deny is
  deliberately unreported.
- **A2.** (a) `LOOP_FP_RE`'s comment names the hook's `LOOP_FP_JQ`, not the folded library file. (b) The plan's
  Deviations line says D-9349 came from Task 5 and D-9350 from Task 9's measurement. (c) `DENY_RULE_RE`'s comment says
  the reader guard sends no rule. (d) The deny report's rule check spells its class out.
- **Mutants of this round, each killed:** no budget (the four budget cases); no skip read (the forced-timeout case,
  on the key); no cut flag on the done line (the cut case); the park's send deleted (the new park case, which is M3).

## 11. Fix round 2 (review 4984)

- **F1, the budget's charge on work commands is pinned.** Every command the round-1 pins charged to the budget was
  plumbing, so dropping the charge on a work command left them all green. `ccd-transcript-turn-reply.test.ts` adds a
  turn of 100 work commands (`npm test -- a a …`) of 8000 characters, under 1.5 s with its counts cut (100 tools), and
  the budget's edge with work commands: four of 8192 characters carry no flag, and one more call is cut, a plumbing call
  included. With the charge dropped both cases go red (the large turn took 57 s here, uncut).
- **F2, D-9365.** The plan's Deviations section defines it, section 2 above has its row, and section 3 tells a later
  reader that counts may be cut and a turn skipped.
- **The race pin catches a torn write.** In both race cases, a reader in its own process now polls the marker all
  through the race and counts every read that is not one whole JSON line; the case needs more than 100 reads and none
  torn. With `_hook_write_atomic` made a plain redirect onto the marker, both cases went red in two runs out of two, with
  47 to 287 torn reads each (an empty file between the truncation and the write); at the tip, none.
- **A1.** Two hook cases hang the turn-end read and make the skip read hang too, or answer `-`. The Stop ends in
  about 3 to 4 s, sends nothing, and the old key stands. With the skip read's 1 s bound removed the run hung for the stub's
  30 s (red); with any non-empty answer accepted the key became `-` (red).
- **A2 to A4.** The mutation record above names Tasks 1, 3, 4, 5 and 6. `DENY_RULE_RE`'s comment names the classifier's
  category, the test slice's verdict and the fan-out case. The skip key's check spells its class out, and
  `_hook_turn_end_read`'s header names `tet_cut`. Section 2's D-9350 row now points at section 9, where the waiver is.
