# Collaboration G: the session hook groundwork — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** Lay the session hook's groundwork for the collaboration design: the report door learns three kinds, the turn
marker learns per-turn tool counts and a loop state, and the hook gains its two new arms. Nothing acts on any of it, so
no session sees anything new, no reading moves and no mail is sent.

**Architecture:** The readers' lane is narrowed to an allow list first, so a new stored kind can never reach
`readersRunning`. Then `shared/continuity-reports.ts` (L0) names `deny`, `loop` and `turn-end`. `hookReportOf` (L1)
narrows them, and the report door (L4) stores the first two through the table's one writer and answers `turn-end` with
no act. In `ccd/session-hook.sh`, the turn marker's one writer (`_hook_turn_mark`) gains the counts and the loop state.
Every deny arm names its id from one L0 list, and two arms are added that only report or ask:
`_hook_turn_end_report` and `_hook_work_state_eligible`.

**Tech Stack:** bash and jq (`ccd/session-hook.sh`, `ccd/lib/transcript.jq`), TypeScript (server and shared), vitest
in fixture HOMEs through `makeCcdHarness`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md`. This wave builds §8, "What G changes and
what it does not", and the hook parts of §2.2, §3.2, §6.1 and §6.2 that G carries. Programme overlord, wave 321,
run 4910.

## Global Constraints

- G changes no behaviour (§8). No session sees anything new, no reading moves and no mail is sent. Task 8 proves it
  for each surface.
- Order (§8): `readerEventsSince` is narrowed to `reader-start`, `reader-stop` and `readers-clear` (Task 1) before the
  door stores any new kind (Task 3).
- `turn-end` is never stored. The door answers it with no row, no verdict and no observation (§2.2, §8).
- The hook only reports or asks (§1). It types into no pane. `ccd` stays the one component that reads Claude Code's
  transcript layout (§2.2).
- The turn-end arm runs on Stop, on the main thread (no agent id), for a row carrying `$REG/<id>.child`. A subagent's
  Stop sends nothing (§2.2).
- The turn-end text is cut to 16 KiB in the hook (§2.2). The read is the transcript tail, capped at 4 MiB
  (`REPLY_READ_MAX_BYTES`).
- The three turn-end words are `text`, `no-text` and `start-not-in-tail`. The tool counts are absent on
  `start-not-in-tail`: unmeasured, never 0 (§2.2, §6.1).
- The loop state lives in the turn marker as `loop: {fp, n, firstAt, lastAt, source}`. It counts consecutive repeats
  only and carries across turns. A different fingerprint, or the same tool succeeding, resets it (§6.2).
- The loop fingerprint is the first 16 hex characters of a SHA-256 over text cut to 120 characters. A command line is
  never part of it (§6.2).
- `deny` reports carry the arm's id, the tool and the rule id, never the command (§6.3). They are kept 7 days
  (`REPORT_KEEP_MS`), as today.
- Every hook test runs in a fixture HOME (`makeCcdHarness`), on a `.child` row and on a row without one (§9).
- Every test and typecheck runs through `ccrc test -- <command>`.
- Public repository: no private name, host, path, account or tracker id anywhere.
- No new harness dependence (the programme's design rule). G reads only what the hook already reads: the Stop
  payload's `transcript_path`, the PreToolUse and PostToolUse payloads, and SessionStart's `source`. It registers no
  new hook event (open question Q4).

## Review Focus

1. **A rolled-back server meets G's rows.** An older server's `readerEventsSince` still selects
   `kind NOT IN ('witness','model-switch')`, so a stored `deny` or `loop` row makes its `readersRunning` unmeasured for
   up to 7 days. That fails toward waiting: a soft renewal holds. Task 8 records it. Task 1 cannot fix an older build.
2. **A hook newer than its server.** An older server answers `400 bad-request` (`kind`) to the three new kinds. The
   send must stay silent and spool nothing. This is pinned in Task 4 and Task 5.
3. **A deny on the hot path.** The report adds one bounded send (`REPORT_TIMEOUT_S`, under the invocation's
   `_hook_net_bound`) to a denied call only, never to an allowed one. Task 9 measures it.
4. **A transcript that is not ours to trust.** The tail may be torn, huge or hold a forged prompt row. The jq must
   answer one of the three words or nothing, and never throw past `|| true`. Pinned in Task 5.
5. **Two hooks racing on one marker.** A PreToolUse deny writes the loop state while a PostToolUse reset or a Stop
   rewrites the line. The atomic write (`_hook_write_atomic`) keeps each line whole. A lost loop update counts one
   repeat fewer, which is the safe direction. Pinned in Task 4.

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `server/src/continuity/hookReportStore.ts` | allow list; `columnsOf` for `deny` and `loop` | free |
| `server/src/continuity/hookReports.ts` | `hookReportOf` narrows the three kinds | free |
| `server/src/continuity/routes.ts` | the door's `turn-end` arm: 200, no act | free |
| `shared/continuity-reports.ts` | three kinds, their `HookReport` arms, bounds, `TURN_END_WORDS` | free |
| `shared/hook-deny-arms.ts` (new) | `HOOK_DENY_ARMS`, the L0 list of the hook's deny arms | new |
| `ccd/session-hook.sh` | marker counts and loop state; `deny_arm` at each deny; three senders; two arms | **claim 9148, ccrc-pwa-overlord-w2r-guards** |
| `ccd/lib/transcript.jq` | `turn_end` and `turn_tools` | **claim 9148, ccrc-pwa-overlord-w2r-guards** |
| ~~`ccd/lib/plumbing.json` (new)~~ | folded into `transcript.jq` as a `def` (D-9339) | — |
| ~~`ccd/lib/loop-fp.jq` (new)~~ | folded into `session-hook.sh` as `LOOP_FP_JQ` (D-9339) | — |
| `ccd/ccd` | `_reg_purge` takes `turnendkey`, and its registry field count | free |
| `server/test/continuity-hook-reports.test.ts`, `continuity-report-route.test.ts` | Tasks 1 and 3 | free |
| `server/test/session-hook-turnmark.test.ts`, `session-hook-door-reports.test.ts`, `ccd-transcript-turn-reply.test.ts`, `ccd-lifecycle-purge.test.ts` | Tasks 4 to 6 | free |
| `server/test/session-hook-collab-g.test.ts` (new) | the deny census, loop, turn-end, work-state slot | new |
| `server/test/hook-plumbing-list.test.ts` (new), `server/test/fixtures/loop-fp/vectors.json` (new) | pins | new |
| `server/test/collab-g-no-behaviour.test.ts` (new) | Task 8 | new |
| `docs/superpowers/programs/overlord/collab-g-hook-groundwork.md` (new) | the task note | new |

**Peer packets.** `ccd/session-hook.sh` and `ccd/lib/transcript.jq` are held by ccrc-pwa-overlord-w2r-guards
(claim 9148; its PR is #4212, which its coordinator is repacking). At the go I claim every free path above in one
call. For the two held files, I send that holder one unified diff for each round, against the named `origin/main`
sha, before the edit lands on my branch, and I copy no one else on it. If the claim is released first, I claim the
files and edit directly. No other claim names a G path. The four history gate-code files are not touched.

**Migration slot: none.** `continuity_hook_reports.kind` is `TEXT NOT NULL` with no CHECK (`schema.ts`, the entry for
that table), so new kinds need no migration. G takes no slot. Main ends at 155, the queue fills 156 to 158, and 159
stays free for the next PR that needs one.

---

### Task 1: The readers' lane reads an allow list

**Files:** Modify `server/src/continuity/hookReportStore.ts#readerEventsSince`. Test
`server/test/continuity-hook-reports.test.ts`.

**Interfaces:** Produces `READER_EVENT_KINDS: readonly ['reader-start','reader-stop','readers-clear']`, exported from
`hookReportStore.ts` and spelled once. The SQL is built from it.

- [ ] **Red first.** Add `it('a stored row of a kind outside the readers never reaches readersRunning')`. Insert raw
  rows `('deny', …)`, `('loop', …)` and `('zz-unknown', …)` beside one `reader-start` and one `reader-stop` for the
  session. Expect `readerEventsSince(...)` to be `{ ok: true, value: [start, stop] }`, and expect
  `readersRunningReadingOf(readerEventsSinceStart(...), now)` to be measured, never unmeasured. On `main` it is red:
  `zz-unknown` makes the read `ok: false`.
- [ ] **Keep the real narrowing.** Add `it('a readers row that does not narrow is still unmeasured')`: a
  `reader-start` row with a null `key` still answers `ok: false`, so the allow list does not turn a bad row into
  silence.
- [ ] Change the select to `kind IN (…READER_EVENT_KINDS…)` and keep the per-row narrowing. Run
  `ccrc test -- ./node_modules/.bin/vitest run test/continuity-hook-reports.test.ts`. Expected: green.
- [ ] Commit: `Collaboration G task 1: the readers' lane reads an allow list`.

**Mutation rows** (`mutation-run.py`, over `hookReportStore.ts`):

| Mutant | Test that goes red |
|---|---|
| select back to `NOT IN ('witness','model-switch')` | a stored row of a kind outside the readers… |
| drop `'readers-clear'` from `READER_EVENT_KINDS` | the existing clear case of `readersRunning` |
| per-row `else return { ok:false … }` replaced by `continue` | a readers row that does not narrow… |

### Task 2: The vocabulary (L0)

**Files:** Modify `shared/continuity-reports.ts`. Create `shared/hook-deny-arms.ts`. Tests: extend
`server/test/continuity-hook-reports.test.ts`; `server/test/single-definition/*` gets one row for each new list, in
its area file.

**Interfaces (produced):**
- `HOOK_REPORT_KIND_MAP` gains `deny`, `loop` and `turn-end`. `HOOK_REPORT_KINDS` stays derived.
- `HookReport` gains three arms:
  - `{kind:'deny'; arm: HookDenyArm; tool: string; rule: string | null; at}`
  - `{kind:'loop'; fp: string; n: number; source: LoopSource; tool: string; firstAt: number; lastAt: number; at}`
  - `{kind:'turn-end'; word: TurnEndWord; text: string | null; truncated: boolean; stopAt: number; tools: number | null; plumb: number | null; at}`
- `TURN_END_WORDS = ['text','no-text','start-not-in-tail']`, from a `*_MAP`. `LOOP_SOURCES = ['deny','failure']`.
- `TURN_END_TEXT_MAX_BYTES = 16384`. `LOOP_FP_RE = /^[0-9a-f]{16}$/`. `DENY_RULE_RE = /^[a-z0-9-]{1,40}$/`.
  `LOOP_THIRD = 3`. `TOOL_NAME_MAX = 128`.
- `shared/hook-deny-arms.ts`: `HOOK_DENY_ARM_MAP` (id to one line on what it denies), `HOOK_DENY_ARMS` and
  `isHookDenyArm`. It imports nothing. The ids are the census of Task 4, step 1, in kebab case. Today's sites are mail
  hold A, the graph gate, worker ready, the workspace add, kit run, the role skill, the merge deny, the surface arm, the
  prune row, Fable agents, the scope and model guards, the reader arms, fan-out routing and the approval park. Task 4
  pins the exact list against the hook.

- [ ] Red first: `it('every kind is one the door narrows')` iterates `HOOK_REPORT_KINDS` through `hookReportOf` with a
  minimal valid body for each. It is red until Task 3. Commit Task 2 and Task 3 together, because neither is green
  alone.

### Task 3: The door stores `deny` and `loop`, and answers `turn-end` with no act

**Files:** Modify `server/src/continuity/hookReports.ts#hookReportOf`,
`server/src/continuity/hookReportStore.ts#columnsOf` and `server/src/continuity/routes.ts` (the `/report` handler).
Test `server/test/continuity-report-route.test.ts`.

**Interfaces:**
- Columns: `deny` goes to `key = arm`, `agentId = null`, `detail = JSON {tool, rule}`. `loop` goes to `key = fp`,
  `agentId = null`, `detail = JSON {n, source, tool, firstAt, lastAt}`. `turn-end` goes to `null`, never a row, like
  `reply`.
- The door's `turn-end` arm comes after the attribution and before `deps.coord`, as the `reply` arm does. It answers
  `200 { ok: true }`, writes nothing, logs nothing and reads no store.

- [ ] Red cases, from the spec's tables and Task 2's bounds. A refusal is `400 bad-request` with the field in `detail`:
  - `deny`: an arm outside the list gives `arm`; an empty or over-long `tool` gives `tool`; a `rule` off
    `DENY_RULE_RE` gives `rule`. A valid body gives `200 {ok, id}` and one row with exactly the mapped columns. It never
    has a `command` field: an extra `command` key is ignored and not stored.
  - `loop`: `fp` off `LOOP_FP_RE`, `n < 2` (the hook sends at n = 3; the door takes n ≥ 2 for 6.2's own use), a
    `source` outside the list, or `firstAt > lastAt` each refuse.
  - `turn-end`: a word outside the three gives `word`. A non-numeric `stopAt` gives `stopAt`. `text` over
    `TURN_END_TEXT_MAX_BYTES` gives `text`. `text` present with a word other than `text` gives `text`. `tools` or
    `plumb` present on `start-not-in-tail` gives `tools`, and a negative count gives `tools` or `plumb`.
  - `turn-end` valid: `200 {ok:true}`. `continuity_hook_reports`, `run_events`, `mail` and `mail_deliveries` row
    counts are unchanged.
  - `turn-end` from another session: `403 not-owner`, as every kind.
  - Size: the body cap is the route's existing one. A `turn-end` at 16 KiB of text passes, and the test measures it.
  - The door's `detail` and `console.warn` lines never contain the reply text. A spy on `console.warn` asserts none
    fired with the text.
- [ ] Implement, then run the route and store suites through `ccrc test --`. Commit: `Collaboration G tasks 2-3: the
  door stores deny and loop and answers turn-end with no act`.

**Mutation rows:** the `turn-end` arm falls through to `insertHookReport` (the counts test goes red). `columnsOf` stores
`deny`'s tool in `key` (the columns test). `hookReportOf` accepts `tools` on `start-not-in-tail` (the unmeasured case).
A `deny` arm check widened to any string (the arm refusal).

### Task 4: Every deny names its arm; the deny report; the loop state from denies

**Files:** `ccd/session-hook.sh` (by peer packet; it holds `LOOP_FP_JQ`, D-9339),
`server/test/fixtures/loop-fp/vectors.json` (new) and `server/test/session-hook-collab-g.test.ts` (new).

**Interfaces:**
- Each deny site sets `deny_arm=<id>`, and `deny_rule=<word>` where the arm already holds one (the prune row's
  category, the classifier category), next to its `_hook_deny_json` call.
- One tail block runs after the last deny arm, at the existing print (`[ -z "$pre_json" ] || printf …`). If `pre_json`
  is a deny and `deny_arm` is set, it sends one `deny` report through `_hook_door_report` with
  `{kind, arm, tool, rule?, fromId, fromUuid, at}`. It then folds the loop state, on the main thread only
  (open question Q5).
- The approval park's deny (`_apr_park_print`) sends its own `deny` report with arm `approval-park` from its own site.
- `_hook_turn_mark` gains the kinds `loop` (a fold that keeps every other field) and `loop-reset`.
  `TURN_MARK_PROGRAM` carries `loop` across turns when the session is the same (`$same`), like `failAts`. `clear`
  drops it.
- The fingerprint text is `source + "\n" + tool + "\n" + arm + ":" + (rule // "")`, cut to 120 characters, then
  `_apr_sha256` (the hook's existing helper) cut to 16 hex. The hook's `LOOP_FP_JQ` holds `loop_fp_text` (D-9339). The vectors
  file holds `[{source, tool, arm, rule, text, fp}]`.
- The fold: the same `fp` gives `n+1` and `lastAt = now`. A different `fp`, or no state, gives `n = 1` and
  `firstAt = lastAt = now`. When `n` reaches `LOOP_THIRD`, one `loop` report is sent. A fourth repeat sends none
  (§6.2: the third repeat reports; 6.2's own key dedupes server-side). Q6 covers it.
- The reset: a main-thread PostToolUse whose `tool_name` equals `loop.tool` writes `loop-reset`, which drops `loop`.
  Builtins decide first: no `"loop":{` in the line read means no fork.

- [ ] **Step 1, the census, red first.** `it('every deny site names one arm of HOOK_DENY_ARMS, both directions')`
  scans `ccd/session-hook.sh` for every `_hook_deny_json` call and `_apr_park_print`. For each, it requires a
  `deny_arm=<id>` assignment in the same arm, and it requires the set of ids to equal `HOOK_DENY_ARMS`.
- [ ] **Step 2, the report.** Fixture HOME, a `.child` row and a plain row, a stub client that records its stdin. A
  denied `Bash` call sends exactly one `deny` body whose keys are exactly `kind, arm, tool, rule, fromId, fromUuid, at`
  (a subagent's deny too). An allowed call sends none. The hook's stdout is byte-identical to `main`'s for
  the same payload (proof shared with Task 8). A stub answering `400` leaves no spool file and the same stdout.
- [ ] **Step 3, the loop.** The same deny twice gives `loop.n = 2` and no `loop` report. Three times gives `n = 3` and
  exactly one `loop` report. A different deny between them resets to 1. A PostToolUse of the same tool drops `loop`. A
  PostToolUse of another tool keeps it. A subagent's deny sends its `deny` report and leaves `loop` untouched (Q5). The
  marker stays valid for `server/src/turnmark.ts`'s reader at every step (`ok: true`). A `clear` drops `loop`.
  `loop` survives a `done` and a `working` of the same session.
- [ ] **Step 4, the vectors.** The jq gives every vector's `text`, and the hook's hash gives its `fp`. Include the
  120-character cut, and two rules that differ only past character 120, which give one fp.
- [ ] **Step 5, no line.** Across steps 2 to 4 no `additionalContext` and no reason text changes. The deny reason is
  byte-identical to `main`'s (§8: "the loop arm adds no line").
- [ ] Commit: `Collaboration G task 4: every deny names its arm, the deny report, the loop state from denies`.

**Mutation rows:** remove one `deny_arm=` (census red). Send on an allowed call (step 2 red). Drop `$same` from the
loop carry (the carries-across-turns case). Reset on any PostToolUse (the other-tool case). Report at `n >= 3`
instead of `n == 3` (the fourth-repeat case). Fingerprint over the reason text instead of the arm (vectors red).

### Task 5: The turn's tool counts and the turn-end report

**Files:** `ccd/lib/transcript.jq` (by peer packet; it holds the plumbing list as a `def`, D-9339), `ccd/session-hook.sh`
(by peer packet) and `ccd/ccd` (`_reg_purge`, the field count). Tests: `server/test/ccd-transcript-turn-reply.test.ts`
(extend), `server/test/hook-plumbing-list.test.ts` (new), `session-hook-collab-g.test.ts` and
`ccd-lifecycle-purge.test.ts`.

**Interfaces:**
- `turn_end($w; $k; $max)` in `transcript.jq` gives
  `{word, entryUuid?, text?, truncated?, tools?, plumb?}`:
  - `start-not-in-tail` when neither the key row nor a real prompt row is in the tail. No counts.
  - `no-text` when the turn is found and has no non-blank text.
  - `text` otherwise, cut by `reply_cut($max)`.

  The turn is bounded as `tr_turn` bounds it, by the key `$k` first, else the newest real prompt (Q1). A new function
  is needed, not a flag on `turn_reply`, because `tr_turn` folds both empty cases into `empty` (§2.2).
- `turn_tools($rows; $p; $plumbing)` gives `{tools, plumb}` over the turn's `tool_use` entries, by the §6.1 grammar,
  rules 1 to 6. Every form §8.1 X2 leaves open counts as work (`tools`): a heredoc or here-string, a `printf`/`echo`
  piped into the client, a single `&`, and `$(…)` or backticks (Q3).
- `def plumbing_list: {names: [...commandNames('api')], verbs: ["mail inbox", …]};` in `transcript.jq`, exactly the
  §6.1 list. It ships with `transcript.jq`, so no installer line changes (D-9339).
- In the hook, on Stop, main thread, a `.child` row with `generation`: one `tail -c REPLY_READ_MAX_BYTES` through
  `turn_end`, run before the marker write. `tools` and `plumb` join the `done` line (absent when unmeasured).
  `_hook_turn_end_report` sends the `turn-end` body after the marker is written, beside `_hook_reply_report`, with the
  word, text, `stopAt` (the marker's `$hts`) and counts. It keeps the last entry key in `$REG/<id>.turnendkey`, written
  as `replykey` is written, and `_reg_purge` takes it. It spools nothing (Q7).
- A non-child row pays nothing: no read, no counts, no send.

- [ ] Red first, in the transcript suite:
  - three fixtures give the three words;
  - a turn opened by a task notification after a reported key does not re-report the earlier turn (X5's evidence);
  - the §6.5 A cases whose grammar is settled give the spec's counts;
  - each open X2 form counts `tools`;
  - a torn last line, a 4 MiB-plus file and a forged prompt row in a tool result each give one of the three words or
    nothing, never an error.
- [ ] Red first, in the plumbing pin: `plumbing_list`'s names equal `commandNames('api')`, and every verb is a row of
  the client's verb table. Both directions are checked for the names.
- [ ] Red first, in the hook suite:
  - a `.child` Stop writes `tools` and `plumb` in the `done` line and sends one `turn-end`;
  - a plain row's Stop writes neither and sends nothing;
  - a SubagentStop sends nothing;
  - `start-not-in-tail` sends no counts and the marker has none;
  - the Overlord's `reply` arm's body and spool are unchanged in a fixture that runs both arms;
  - the hook's stdout on Stop is unchanged;
  - a `400` answer leaves no spool;
  - the purge removes `turnendkey`.
- [ ] Commit: `Collaboration G task 5: the turn's tool counts and the turn-end report`.

**Mutation rows:**
- `turn_end` returns `no-text` for a missing start (the unmeasured case goes red);
- `turn_tools` treats a heredoc as plumbing (the X2 conservative case);
- the arm runs on a non-child (the plain-row case);
- the counts are written as 0 on `start-not-in-tail` (the marker case);
- the key file is not updated (the re-report case).

### Task 6: `_hook_work_state_eligible` and the slot that asks

**Files:** `ccd/session-hook.sh` (by peer packet). Test `session-hook-collab-g.test.ts`.

**Interfaces:**
- `_hook_work_state_eligible` gives 0 iff `-z "$paid"`, no `$CCRC_CARD_OFF`, and `$REG/$id.generation` stands. It
  does not test `.child`: children are eligible (§3.2).
- The slot runs in `_hook_emit_context`'s caller on SessionStart with `source` `compact`, `resume` or `clear`, after
  the anchor slot. It asks `_hook_server_cap work-state-v1` (builtins only) and, in G, does nothing else. Section 3
  adds the fetch and the print behind the same word, so no server advertises it yet and the slot stays dark.

- [ ] Red first: eligible on a `.child` main row and on a plain main row; not on a subagent event, with the card kill
  switch, or with no `generation`. With a fixture `server-caps` file that lists `work-state-v1`, the SessionStart
  stdout is still byte-identical to `main`'s (G prints nothing), and no client process is started (the stub client
  records no call).
- [ ] Commit: `Collaboration G task 6: the work-state slot's eligibility, which only asks`.

**Mutation rows:** eligibility refuses `.child` (the child case). The slot runs on `startup` (the source case).

### Task 7: The task note

**Files:** `docs/superpowers/programs/overlord/collab-g-hook-groundwork.md` (new; the ledger itself is not edited).

- [ ] The note records:
  - what G stores and where;
  - each departure by slug;
  - each X5, X6 and X2 constraint (below);
  - the rollback consequence from Review Focus 1;
  - the cost measurements of Task 9;
  - one line on harness dependence: **none added**. G reads only payload fields the hook already reads, and
    registers no event.

### Task 8: The proof that G changes no behaviour

**Files:** `server/test/collab-g-no-behaviour.test.ts` (new). It holds one case for each surface, and each case is
measured against `main`'s behaviour.

- [ ] **Readings.** A generation with `deny`, `loop` and unknown-kind rows stored gives the same `readersRunning`
  reading, and the same soft-renewal decision (`softRenewal.ts`), as the same generation without them.
- [ ] **Other readers of the table.** `witnessesFor` and `modelSwitchesSince` give the same answers with `deny` and
  `loop` rows present.
- [ ] **The marker's readers.** A `done` line with `tools`, `plumb` and `loop` reads `ok` in `turnmark.ts`, and
  `mailTurnIdle` and `stallVerdict` decide exactly as they do for the same line without the fields.
- [ ] **The session's view.** For PreToolUse (allowed and denied), PostToolUse, Stop, SubagentStop and SessionStart
  (`compact`, `resume`, `clear`), on a `.child` row and a plain row, the hook's stdout is byte-identical to golden
  outputs recorded from `main`'s hook at this plan's base (`f9c958b251`) and committed as fixtures. The test runs no
  git. Only the reports and the marker differ.
- [ ] **Mail.** After a `turn-end`, a `deny` and a `loop` report through the real route, the `mail`,
  `mail_deliveries` and `run_events` tables are unchanged, and no feed row is written.
- [ ] **No lane row.** `LANE_ARM_LANES` is unchanged. G adds no Shadow lanes row (§8: each later PR brings its own).
- [ ] Commit: `Collaboration G task 8: the proof that G changes no behaviour`.

### Task 9: Cost, publish

- [ ] **Cost.** Run the hook cost measurement (the `CCRC_PERF=1` p95 cases in `session-hook.test.ts`) for Stop,
  PreToolUse (allowed and denied) and SessionStart, before (`main`) and after, on a `.child` row and a plain row.
  Record the numbers in the note. An allowed PreToolUse must not move (no new fork). The child Stop pays one tail read
  and one jq, as the Overlord's reply arm does today.
- [ ] Run each touched suite whole through `ccrc test --`, plus `typecheck-tests`, the single-definition area files
  and `anchors`.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). If clean, push once. The
  draft PR stays a draft. Read the job logs. Then send `wave-done`.

---

## Open questions, each with my recommendation

| # | Question | Recommendation |
|---|---|---|
| Q1 | **X5 constraint.** The turn-end arm needs a turn boundary now, and section 2 owns it. | Use the reply arm's own rule: its key file (`$REG/<id>.turnendkey`), then the newest real prompt. That stops the re-report X5's evidence names. **This constrains X5**: section 2's plan may replace it. The door stores nothing in G, so nothing depends on it, and the cost of changing it is one file and its purge line. |
| Q2 | **X6 constraint.** Does G carry a last-produced time? | No. G writes per-turn `tools` and `plumb` only and carries nothing across turns, so X6 (where the durable fact lives, and its one writer) stays wholly open. Named so section 6.1 does not read G as having chosen the marker. |
| Q3 | **X2 constraint.** How does G count the grammar's open forms? | Count each open form as work (`tools`), the safe direction: the clock can only restart too often, never ring a busy worker. Section 6.1 settles X2 by editing `plumbing_list` and `turn_tools` in `transcript.jq` (D-9339), not `session-hook.sh`. **This constrains X2 only in that direction.** |
| Q4 | **Failed tools in the loop state.** Should G fold failed tools as well as denies? A failure reaches a hook only through a post-tool failure event the hook does not register (§6.2: "the plan measures this on the installed build first"). | G folds denies only, and the same-tool success reset. Failures, the mask list and the measurement of that event go to section 6.2, which owns the event's fallback (Stop-time folding) and its text. Registering a new harness event in G would add harness dependence that nothing uses yet. Departure `loop-failures-wait-for-6-2`. |
| Q5 | **Whose loop is it?** A subagent's deny and the main loop. | The marker is the main turn's record, so only main-thread denies fold into `loop`. Every deny, a subagent's included, still sends its `deny` report. |
| Q6 | **The fourth and later repeats.** | The hook reports once, at `n == 3`. A later repeat keeps counting with no report, because 6.2's once-per-run-and-fingerprint key is server-side. If the fingerprint changes and repeats again, that is a new run of three and a new report. |
| Q7 | **Does `turn-end` spool, as `reply` does?** | No. A lost turn-end is healed by the next one (section 2's verdict reads the run's own state), and the spool rule is the reply's alone. One send, silent on failure. |
| Q8 | **Which sessions send `deny`?** | Every session, children and top-level alike, as §6.3 says ("the deny report is still stored"). The door has no child rule. |

## Departures (slugs; numbers at the go)

- `loop-state-keeps-its-tool`: the marker's `loop` adds `tool` to the spec's five fields, because the same-tool reset
  (§6.2) cannot be decided without it.
- `loop-failures-wait-for-6-2`: G folds denies only (Q4).
- `loop-fp-text-for-denies`: a deny's fingerprint text is `source`, tool, arm and rule, with no masking. A deny
  carries no volatile text, so the §6.2 mask list arrives with failures in 6.2. The vectors file and the 120-character
  cut ship now.
- `door-takes-loop-n-from-two`: the door accepts `n ≥ 2` while the hook sends only `n = 3`, so 6.2 can report the
  second repeat if it chooses to, without a door change.
- `work-state-slot-asks-a-cap`: G's slot asks `work-state-v1`, which no server advertises until section 3. The spec
  says only that the slot "only asks".
- `no-migration-for-new-kinds`: the kind column has no CHECK, so G takes no migration slot.

## Deviations found

Issued by the coordinator at the go (call 3318), in the order of the departures above.

- **D-9328** — `loop-state-keeps-its-tool`: the marker's `loop` carries `tool` beside the spec's five fields (`fp`, `n`,
  `firstAt`, `lastAt`, `source`), because the same-tool reset of §6.2 cannot be decided without it. The `loop` report
  carries it too.
- **D-9329** — `loop-failures-wait-for-6-2`: G folds denies only, and the same-tool success reset. Failed tools, the mask
  list and the post-tool failure event belong to section 6.2, so G registers no new harness event (Q4).
- **D-9330** — `loop-fp-text-for-denies`: a deny's fingerprint text is `source`, `tool`, `arm` and `rule` joined by
  newlines (`arm:rule` on the last line), with no masking, cut to 120 characters. A deny carries no volatile text; the
  §6.2 mask list arrives with failures. The vectors file ships now; the text's program is the hook's `LOOP_FP_JQ`
  (D-9339).
- **D-9331** — `door-takes-loop-n-from-two`: `hookReportOf` takes a `loop` with `n ≥ 2` while the hook sends only
  `n = 3`, so section 6.2 can report the second repeat without a door change.
- **D-9332** — `work-state-slot-asks-a-cap`: G's SessionStart slot asks `_hook_server_cap work-state-v1`, which no server
  advertises until section 3; the spec says only that the slot "only asks".
- **D-9333** — `no-migration-for-new-kinds`: `continuity_hook_reports.kind` has no CHECK, so `deny` and `loop` need no
  migration and G takes no slot.

Issued by the coordinator during the build (delivery 49732), after the departure was found in Task 4.

- **D-9339** — `g-lib-files-fold-into-shipped-files`: the plan's two new lib files are folded into files that already
  ship. The fingerprint's text is `LOOP_FP_JQ`, a jq `def` held in `ccd/session-hook.sh` beside the door's one sender,
  not `ccd/lib/loop-fp.jq`; the plumbing list is a `def` in `ccd/lib/transcript.jq`, not `ccd/lib/plumbing.json`. A
  new lib file must be named in the five installer places `transcript-jq-ship.test.ts` pins, so two new files would
  pull G into both installers for nothing they need; the rule is to extend the existing owner. The vectors file and the
  plumbing pin still hold each to its list.

Issued by the coordinator during the build (deliveries 49780 and 49796): D-9349 after its departure was found in Task 5,
and D-9350 for the hook's growth, which Task 9 measures at the end of the build.

- **D-9349** — `plumbing-pin-holds-work-state-pending`: two verbs of §6.1's list, `work-state set` and `work-state show`, are not
  rows of the client's verb table yet: section 3 adds them with the work-state door. The list stays §6.1's, whole. The pin
  (`hook-plumbing-list.test.ts`) holds the pair in a `PENDING` set that must not be rows today, so it goes red the day
  section 3 adds them, and that change empties the set. Every other verb must be a row, or the client's `whoami` builtin.
- **D-9350** — `g-hook-growth-waiver`: `ccd/session-hook.sh` is a growth-checked file, and G's hook work is past the 40 net
  code line limit. G adds one waiver in its own diff, `server/test/growth-waivers/D-9350-ccd-session-hook-sh.json`, in the
  D-7351 shape, with `maxDelta` the net delta measured at the end of Task 9 against the merge base. Each piece is a hook
  event's own act, and the hook loads no library, so it stays in the hook.
- **D-9365** — `turn-end-read-bounded-and-skipped`: fix round 1 (review 4958 F1) bounded the turn-end read, and three of its
  parts depart from Tasks 2 and 5 and from Q3 and Q7. (a) A new wire field, `toolsCut`, optional on the `turn-end` body and on
  the done line, additive: `hookReportOf` reads it absent as false and refuses a cut with no counts. (b) A new grammar rule:
  past `tt_budget` (32,768 characters of commands a turn) every Bash call counts as work (`tools`) unread, a plumbing call
  included, the safe direction of Q3. (c) A read that fails or passes its deadline runs a second read, of the transcript's last
  256 KiB under a 1 s bound, whose key (`turn_end_skip_key`) moves `turnendkey` past the span with no report, so a skipped turn
  sends no turn-end. Q7's "healed by the next one" holds in the server's sense only: the next turn-end reports its own turn.
