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
| D-9350 | `g-hook-growth-waiver` | `ccd/session-hook.sh` grows past the 40-line limit; one waiver, section 8 below |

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

## 4. The rollback residual (Review Focus 1)

A server rolled back below this pull request still runs the old `readerEventsSince`, which selects
`kind NOT IN ('witness', 'model-switch')`. A stored `deny` or `loop` row does not narrow there, so that server reads
`readersRunning` as unmeasured for the rows' 7 days. A soft renewal then waits (`waitFor: 'unmeasured'`). This fails
toward waiting, never toward a renewal under a running reader. No build of this pull request can fix an older server.
The residual ends when the rows age out or the server rolls forward.

## 5. Cost

Measured with a scratch script that runs `main`'s hook (`f9c958b251`) and G's hook interleaved, 40 runs each after a
warm-up, in fixture HOMEs on this box at load 9 to 14 (milliseconds, p50 / p95). Before each Stop the transcript gets a
fresh turn, as a real session's would.

| Event | Child row, `main` | Child row, G | Plain row, `main` | Plain row, G |
|---|---|---|---|---|
| PreToolUse, allowed | 161 / 373 | 168 / 362 | 176 / 220 | 148 / 225 |
| PreToolUse, denied | 112 / 181 | 225 / 318 | 122 / 198 | 220 / 399 |
| PostToolUse | 88 / 103 | 88 / 111 | 78 / 121 | 79 / 111 |
| Stop | 111 / 214 | 202 / 298 | 102 / 208 | 108 / 195 |
| SessionStart, compact | 109 / 205 | 112 / 204 | 185 / 316 | 170 / 298 |

- An allowed PreToolUse, a PostToolUse and a SessionStart do not move: no new fork on those paths. A PostToolUse forks
  only when the marker line already holds a loop, which a builtin test decides.
- A denied call pays about 100 ms: the deny report's one bounded send, the fingerprint's hash and the marker fold. It is
  paid on a denied call only, which Claude Code does not run.
- A child's main-thread Stop pays about 90 ms: one tail read and one jq (as the Overlord's reply arm does), the key write,
  and one bounded send. A plain row's Stop does not move.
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

Mutation record: 53 mutants over Tasks 1, 4, 5, 6 and 8, 52 killed and 1 equivalent (an unquoted command substitution
in the segment reader, which the parenthesis rule already counts as work; the redundant check was removed). The 20
mutants of the `hookReportOf` floor (`sim/mutation-floors`) were all killed. Each Task 8 surface went red under a mutant
that changed it: the slot printing, the deny tail printing, the loop report printing, the turn-end body printing, the
readers' query restored to `main`'s deny list, the marker reader refusing a line with `loop`, and the door storing a
turn-end.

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
