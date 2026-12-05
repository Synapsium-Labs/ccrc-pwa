# Collaboration 6.1 A: the produced clock — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** The stall watch's quiet clock for a run worker restarts only on what the worker produced: an assignment, a
move of its branch tip, a main turn that did work, or mail it sent that is not a stall-check reply. A nudge, a brief or
any other mail to the worker no longer restarts it, and neither does the turn that only reads that mail. It ships in
shadow behind its own Shadow lanes row, `stall-produced`, which records in the feed where the new clock would have rung
sooner, and live decides r1 from it.

**Architecture:** Two open points are settled first, each red-first (§8.1). **X2**: the plumbing grammar in
`ccd/lib/transcript.jq` (`tt_segs`, `tt_plumb`) learns a heredoc or here-string body, a `printf`/`echo` piped into the
client, and one level of `NAME=$(<plumbing call>)`; a single `&` and every other substitution stay work, now as settled
rules. **X6**: the durable last-produced fact has two writers, one per fact. The turn marker's one writer
(`_hook_turn_mark`'s `TURN_MARK_PROGRAM`) carries `producedAt` on a child's line: a `done` that did work, or whose work
was not measured, and a `failed`, set it; every other kind carries it, across sessions of the same registry row. The tip's
last-moved time is a `coord.db` row, `run_tip_seen`, written by the stall lane alone (`CoordStore.noteRunTip`). The
decision is L1: a new `server/src/coord/producedClock.ts` (C5) answers the produced start and the shadow comparison, and
`stall.ts#stallVerdictInner` asks it at §10 step 10's r1 only, when the row is live. `watch.ts#judgeStall` (L4) reads the
tip when the clock is consulted, writes the row, and writes the feed line. Nothing else in the ladder moves.

**Tech Stack:** bash and jq (`ccd/session-hook.sh`, `ccd/lib/transcript.jq`), TypeScript (server, shared), SQLite
(`coord.db` migration), vitest in fixture HOMEs through `makeCcdHarness`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §6.1, with §6.4's cost and §6.5's A rows,
and §8.1's X2 and X6. Wave 1 has landed: G (#4241), the ask list (#4222) and the adaptive cap (#4244). Programme
overlord, wave 338, run 5069. Measured on `main` at `2ecbd81407`.

## Global Constraints

- One stall watch. The produced clock is a term of the existing verdict (`stall.ts`) and of its lane (`sweepStalls`),
  never a second watch, lane or timer beside them (brief; CLAUDE.md "Consolidate, don't duplicate").
- Shadow changes nothing a session or the operator sees, except the feed lines the row exists to record. Under shadow,
  every verdict is byte-identical to `main`'s for the same input (Task 7 proves it).
- Live moves r1's due time only, and the start r1's body names. r2, r3, the proofs, every hold, every cap, the episode
  key and every other arm keep today's inputs (§6.1, "The rest of the ladder is unchanged").
- The produced clock decides only where the marker ladder decides: `stall-watch-w2-live` armed and a current marker
  (`okMark`). Wave 1's ladder has no tool counts and is untouched.
- **The safe direction** (G's Q3, kept): any input the produced clock cannot measure makes it answer `unmeasured`, and
  the verdict then uses today's clock for that pass. The produced clock can only restart too often; it never rings a
  worker on a fact it did not read.
- `producedAt` is written only on a child's line (`$REG/<id>.child`), so every non-child marker line is byte-identical to
  `main`'s.
- The hook adds no fork and no read: `producedAt` rides the jq program that already runs. No new hook event and no new
  payload field are read (the programme's design rule).
- The plumbing grammar exists only in `transcript.jq`. The server never parses a command; it reads the counts.
- Every hook test runs in a fixture HOME (`makeCcdHarness`), on a `.child` row and on a row without one (§9).
- Every test and typecheck runs through `ccrc test -- <command>`; changed files alone, and a session-hook suite that goes
  red is re-run alone before it is called.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Review Focus

1. **A clock that rings a busy worker.** Every unmeasured path (a tip read that fails, a marker with no `producedAt`, a
   `start-not-in-tail` turn, an interrupted turn, a read cut by `toolsCut`) must restart or fall back, never hold the
   start back. Tasks 3, 4 and 6 pin each.
2. **The grammar hides work.** Each X2 form widens what counts as plumbing. A heredoc whose body runs a substitution, a
   `printf` that writes a file, an assignment whose substitution is not plumbing, or a nested substitution must stay
   work. Task 1's fixture holds a work twin beside every plumbing case.
3. **A marker carried across sessions.** `producedAt` survives a session change of the same registry row, so a renewal
   or a resume does not drop the last work time. It is a time, never a count or a state, so carrying it cannot make the
   reader refuse a line or the mail gate deliver differently. Task 3 pins the reader's other answers unchanged.
4. **An older server, a newer hook.** `producedAt` is additive: `main`'s reader ignores it (`turnmark.ts` reads named
   fields only). A newer reader reads an older line as `null`, and the clock answers `unmeasured`. Task 4 pins both.
5. **The tip row on a rollback.** Migration 162 adds a table and one lane seed row. An older build opening the file takes
   `db.ts` rule 3, boots, never reads the table and reads `stall-produced` as no lane it knows, as `cap-adaptive` did.

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `ccd/lib/transcript.jq` | X2: `tt_segs` heredoc, here-string, pipe and substitution state; `tt_plumb` feeder and assignment rules | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `ccd/session-hook.sh` | X6: `TURN_MARK_PROGRAM` writes and carries `producedAt`; `_hook_turn_mark` passes the child flag | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/src/coord/store.ts` | `noteRunTip`, `runTipSeen` | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/src/coord/schema.ts` | migration 162: `run_tip_seen` and the `stall-produced` seed row | **claim 9512, ccrc-pwa-linear-hier-auto-rollout** |
| `shared/lane-arm.ts` | `STALL_PRODUCED_LANE`, its card row words | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/lane-arm-route.test.ts` | the lane count | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/src/coord/producedClock.ts` (new) | L1: the produced start, the produced mail, the shadow comparison | new |
| `server/src/coord/stall.ts` | `TurnMark.producedAt`; `StallInput.produced?`; step 10's r1 and `stallR1QuietFrom` ask the produced start when live | free |
| `server/src/turnmark.ts` | reads `producedAt`, additive, as `crons` | free |
| `server/src/coord/ports.ts` | `WatcherCoordMember` gains `noteRunTip` and `runTipSeen` (`WatcherCoordPort` is a `Pick` of it) | free |
| `server/src/watch.ts` | `judgeStall`: the tip read, the row write, `input.produced`, the feed line | free |
| `server/test/fixtures/plumbing-grammar/cases.json` (new) | X2's cases, each with its work twin | new |
| `server/test/ccd-plumbing-grammar.test.ts` (new) | runs the jq over the fixture | new |
| `server/test/session-hook-produced-at.test.ts` (new) | X6 in the hook | new |
| `server/test/produced-clock.test.ts` (new) | L1 cases from §6.5 A | new |
| `server/test/stall-produced-lane.test.ts` (new) | the lane: tip row, shadow feed, live r1 | new |
| `server/test/stall-produced-lane-arm.test.ts` (new) | the Shadow lanes row, as `adaptive-cap-lane-arm.test.ts` | new |
| `server/test/turnmark.test.ts` | `producedAt` read and refused shapes | free |
| `server/test/coord-db.test.ts` | the migration count | **claim 9457, ccrc-pwa-linear-hier-auto-rollout** |
| `docs/superpowers/programs/overlord/collab-produced-clock.md` (new) | the task note | new |

**Claims.** Claim 9529 holds the free and new paths above since the plan was written; `ports.ts` joins it at the go. Six
files are held by peers: the turn-end worker (claim 9527) holds the hook, `transcript.jq` and `store.ts`; the Linear
rollout worker (claims 9512 and 9457) holds `schema.ts` and `coord-db.test.ts`; the Kit Flows worker (claim 9475) holds
`shared/lane-arm.ts` and `lane-arm-route.test.ts`. For each, I send
the holder one unified diff for each round, against the named `origin/main` sha, before the edit lands on my branch, and
copy no one else. If a claim is released first, I claim the file and edit it directly. The four history gate-code files
are not touched.

**Migration slot: 162** (main ends at 161). The slot is positional: whoever lands later merges main and renumbers the
entry, its comment and the counts, as #4244's entry says.

**Growth.** `stall.ts`, `watch.ts`, `store.ts`, `schema.ts` and `session-hook.sh` are growth-checked. The decision goes in
the new `producedClock.ts` so each of those grows by a call site and a few fields. Task 8 measures each against the
merge base; a file past the limit gets a waiver in this diff, in the D-7351 shape, with a deviation number asked of the
coordinator then.

---

### Task 1: X2, the plumbing grammar's remaining forms (red first)

**Files:** `server/test/fixtures/plumbing-grammar/cases.json` (new), `server/test/ccd-plumbing-grammar.test.ts` (new),
then `ccd/lib/transcript.jq` (by peer packet).

**The settlement.** Each row is a rule of `turn_tools`; the fixture is the table.

| Form | Plumbing when | Work when |
|---|---|---|
| Heredoc `<<WORD`, `<<-WORD`, `<<'WORD'`, `<<"WORD"` on a segment | the segment is plumbing; the body is every line up to the one equal to the delimiter (tabs stripped for `<<-`); a quoted delimiter makes the body inert; an unquoted one is inert only when the body holds no `$(` and no backtick | the body is unterminated, or an unquoted body holds `$(` or a backtick, or the segment is not plumbing |
| Here-string `<<<word` | the segment is plumbing; the word is an argument, judged by the quote rules that stand (single quotes inert, `$(` or a backtick anywhere is work) | as for any argument |
| `printf` or `echo` piped into the client | the segment's head is exactly `printf` or `echo` (no path, no variable), it has no unquoted `<` or `>`, it is joined by a single `\|` (not `\|&`), and the segment after it is plumbing | any of those fails: a redirection is a write, which is work |
| A single `&` | never | always (settled as G counted it) |
| `$(…)` or a backtick | the segment only assigns, `NAME=$(…)` or `NAME="$(…)"`, the substitution is the whole value, and its text is a plumbing call by these same rules with no substitution of its own (one level) | every other place, and any nesting |

- [ ] **Red first.** The fixture holds `[{name, command, plumb: true|false}]`. Each plumbing row has a work twin that
  differs in the one detail that makes it work. At least:
  - §6.5 A's settled rows (G's, kept): the nudge's `~/.local/bin/ccrc-api mail list --to <id>`; `"$API" mail inbox`
    after `API="$HOME/.local/bin/ccrc-api"`; `ccrc-api mail inbox && npm test` (work); `work-state set` and `note add`.
  - The ack with `--json -` and its JSON by quoted heredoc, by unquoted heredoc, by `<<-`, by here-string, by a piped
    `printf` and by a piped `echo`. Twins: an unquoted body with `$(id)`, a body with a backtick, an unterminated body,
    `printf … > f | ccrc-api …`, `printf … |& ccrc-api …`, `/usr/bin/printf … | ccrc-api …`, `$P … | ccrc-api …`.
  - `who=$("$HOME/.local/bin/ccrc-api" whoami)` and `who="$(ccrc-api whoami)"`. Twins: `x=$(rm -rf y)`,
    `x=$(ccrc-api whoami; npm test)`, `x=$(ccrc-api mail send --json - <<<"$(cat f)")`, `ccrc-api mail inbox $(id)`.
  - The skill's whole `mail send` form: `body=$("$API" mail send --json - <<JSON` … `JSON` `)`.
  - `ccrc-api mail inbox & npm test` and `ccrc-api mail inbox &` (work).
  The test feeds each command to `turn_tools` through a one-turn transcript and expects `{tools, plumb}` to be `{0, 1}`
  or `{1, 0}`. On `main` every plumbing row of the new forms is red (G counts them work).
- [ ] Implement in `tt_segs` and `tt_plumb`, keeping jq 1.6's spelling rule (no `first`, `limit`, `any`, `all`, `IN`,
  `nth` or `label`) and the one `reduce` over code points. The segment record gains the separator that ended it and an
  unquoted-redirection flag; the substitution text is kept for `tt_plumb` to judge with the same two functions. The
  `tt_max` and `tt_budget` bounds stand: a substitution's text counts in the command's length.
- [ ] Run `ccrc test -- ./node_modules/.bin/vitest run test/ccd-plumbing-grammar.test.ts test/ccd-transcript-turn-reply.test.ts test/hook-plumbing-list.test.ts`.
- [ ] Commit: `Collaboration 6.1 A task 1: the plumbing grammar's remaining forms (X2)`.

**Mutation rows** (`mutation-run.py`, over `transcript.jq`):

| Mutant | Test that goes red |
|---|---|
| an unquoted heredoc body is inert whatever it holds | the `$(id)` body twin |
| the delimiter match ignores the `-` tab strip | the `<<-` row |
| the feeder accepts a redirection | the `printf … > f` twin |
| the feeder accepts `\|&` | the `\|&` twin |
| the assignment rule recurses past one level | the nested substitution twin |
| a single `&` is a separator | the `& npm test` row |

### Task 2: X6, the turn marker carries `producedAt` (red first)

**Files:** `server/test/session-hook-produced-at.test.ts` (new), then `ccd/session-hook.sh` (by peer packet).

**Interfaces:**
- `_hook_turn_mark` passes `--arg child "1"` when the row carries `$REG/<id>.child`, the gate G's counts already test, so
  no new read.
- `TURN_MARK_PROGRAM`, on a child line only:
  - `done` with `tools` absent (not measured) or `tools > 0`: `producedAt = $at`. A measured `tools == 0` (a turn of
    plumbing or text only) carries the previous `producedAt`.
  - `failed`: `producedAt = $at` (a turn that failed may have done work; the safe direction).
  - Every other kind, `clear` included, carries it. The carry reads the previous line when it parses and is `v:1`, **for
    any session id**: the fact belongs to the registry row, not to one Claude Code session.
  - A non-child line never gains the field, and never loses one it did not have.

- [ ] **Red first.** In a fixture HOME, on a `.child` row:
  - a work turn's Stop (a transcript with one `npm test` call) writes `producedAt` equal to its `stopAt`;
  - then a plumbing-only turn's Stop (`mail inbox`) keeps the first `producedAt`, its `stopAt` moves (§6.5 A, "a work
    turn, then a turn that only reads a nudge");
  - a text-only turn keeps it; a `start-not-in-tail` turn sets it; a `toolsCut` turn sets it; a StopFailure sets it;
  - `working`, `restart`, `loop`, `loop-reset` and `clear` carry it;
  - a line written by a new session id over the old one carries it;
  - a previous line that does not parse, or is not `v:1`, carries nothing.
  On a plain row, every line is byte-identical to `main`'s for the same events (no `producedAt`).
- [ ] Every line stays under `turnmark.ts`'s 4096 bytes and reads `ok` there (with Task 3's reader).
- [ ] Commit: `Collaboration 6.1 A task 2: the turn marker carries producedAt (X6)`.

**Mutation rows:** set `producedAt` on `tools == 0` (the plumbing-turn case); carry only for `$same` (the new-session
case); write it on a non-child (the plain-row case); drop it on `clear` (the clear case).

### Task 3: The marker's reader reads `producedAt`

**Files:** `server/src/turnmark.ts`, `server/src/coord/stall.ts` (`TurnMark`). Test `server/test/turnmark.test.ts`.

**Interfaces:** `TurnMark` gains `readonly producedAt: number | null`. The reader reads it as `crons` is read: an epoch in
`[0, STALL_EPOCH_MAX]` or `null`; anything else reads `null` and never condemns the line.

- [ ] Red first: a line with `producedAt` reads it; a line without reads `null`; a string, a negative, a float or an
  epoch past the bound reads `null` and the line stays `ok`; every other field and every refusal (`malformed`, `foreign`,
  `stale`) answers exactly as on `main` for the same bytes.
- [ ] Every literal `TurnMark` in the tests gains the field where the compiler asks for it, and nothing else.
- [ ] Commit: `Collaboration 6.1 A task 3: the marker's reader reads producedAt`.

**Mutation rows:** a malformed `producedAt` condemns the line (the stays-ok case); the bound check dropped (the
past-the-bound case).

### Task 4: The produced start (L1)

**Files:** `server/src/coord/producedClock.ts` (new, L1, C5; imports only `stall.ts` types and L0). Test
`server/test/produced-clock.test.ts`.

**Interfaces:**
- `ProducedTip = { kind: 'seen'; at: number } | { kind: 'unmeasured' }`: the time the lane first saw the branch's
  current tip.
- `producedMail(input): StallMailRow | null`: the worker's newest mail on the subject's runs that is neither a watch
  notice nor a stall-check reply (`STALL_REPLY_PREFIX`).
- `producedStart(input, view, tip): number | 'unmeasured'`:
  `max(dispatchedAt, re-activation, tip.at, mark.producedAt, producedMail.at, interrupted ? view.stopAt : 0)`.
  It is `unmeasured` when the tip is unmeasured, the marker carries no `producedAt` (an older hook, or no Stop yet since
  the field shipped), or `dispatchedAt` is null.
- `producedShadow(input, view, tip, today, now)`: `{ wouldRing: boolean; leadMs: number }` — whether r1 is due by the
  produced start (`now - start >= stallBackoff(input).quietMs`) while it is not yet due by today's, and by how much
  earlier the produced clock reaches the threshold.

- [ ] Red first, one case for each §6.5 A row, as pure inputs:
  - a nudge, then plumbing only: produced start unchanged;
  - a nudge, then the worker's mail: restarts at that mail;
  - a `re stall-check: working` reply: produced start unchanged, and `stallBackoff`'s streak still counts it;
  - a fix round (`awaiting-review` to `working`): restarts at the transition (`stallReactivation`'s reading, reused);
  - the tip moved: restarts at the row's `at`;
  - a work turn then a plumbing turn: the marker's `producedAt` holds the work turn;
  - an unmeasured tip, a null `producedAt`, a null `dispatchedAt`: `unmeasured`;
  - an interrupted turn: restarts at the view's `stopAt`;
  - a coordinator's nudge, a landing notice and a brief, each alone: produced start unchanged, today's start moved.
- [ ] Commit: `Collaboration 6.1 A task 4: the produced start`.

**Mutation rows:** the stall reply counted as produced; `unmeasured` folded to `0`; the inbound mail term added back;
the interrupted term dropped.

### Task 5: The tip row and the lane row (migration 162)

**Files:** `server/src/coord/schema.ts` (by peer packet), `server/src/coord/store.ts` (by peer packet),
`server/src/coord/ports.ts`, `shared/lane-arm.ts` (by peer packet), `server/test/lane-arm-route.test.ts` (by peer
packet), `server/test/coord-db.test.ts`, `server/test/stall-produced-lane-arm.test.ts` (new).

**Interfaces:**
- Migration 162: `CREATE TABLE run_tip_seen (runId INTEGER PRIMARY KEY, tip TEXT NOT NULL, seenAt INTEGER NOT NULL)` and
  `INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('stall-produced', 'shadow', 0)`.
- `CoordStore.noteRunTip(runId, tip, now): { changed: boolean; seenAt: number }`, the one writer: no row inserts
  `(tip, now)`; a different tip updates both; the same tip writes nothing and answers the stored `seenAt`.
  `CoordStore.runTipSeen(runId)`, the one reader. The first sighting counts as produced at `now`: once per run, the safe
  direction (Q2).
- `STALL_PRODUCED_LANE = 'stall-produced'`, last in `LANE_ARM_LANES`; no shadow log (its record is the feed); no gate;
  the row's words say what shadow records and what live changes; its Live confirm line says it moves only the first
  check's time.

- [ ] Red first: the store's three cases and a restart (a second `CoordStore` over the same file reads the row); the
  lane row's cases, as `adaptive-cap-lane-arm.test.ts`; the migration count.
- [ ] Commit: `Collaboration 6.1 A task 5: the tip row and the stall-produced row`.

**Mutation rows:** the same tip rewrites `seenAt` (the same-tip case); the seed row `live` (the seeded-shadow case).

### Task 6: The lane and the verdict

**Files:** `server/src/watch.ts` (`judgeStall`), `server/src/coord/stall.ts` (`StallInput.produced?`, step 10,
`stallR1QuietFrom`). Test `server/test/stall-produced-lane.test.ts` (new), over the `stall-sweep.test.ts` fixtures.

**Interfaces:**
- `StallInput.produced?: { readonly tip: ProducedTip; readonly live: boolean }`. Absent reads as today, the `w2?`
  precedent, so every literal that leaves it out keeps its meaning.
- Step 10, the r1 line only: when `produced?.live` and `producedStart` is a number, r1 is due on it; otherwise on
  `quietStart` as today. `stallR1QuietFrom` names the same start, so r1's body and its due time agree.
- `judgeStall`: the tip is read (`readBranchTip`, through `resolveDoneBranch`'s branch) only when the marker ladder will
  consult the quiet clock: `w2Live`, a current marker, a view that is not `working`, and the worker's ball. Otherwise
  `produced` is absent. After the verdict, in shadow, when `producedShadow` says `wouldRing`, one record-only feed line
  through `notify` (the adaptive cap's call), deduped on `stall-produced:<run>:<episode key>`. When a run already has
  that line and the produced start later moves past the would-be ring before today's r1 fell due, one more line, deduped
  on `stall-produced-false:<run>:<episode key>`: the worker went on producing, so the new clock would have rung falsely.
  Neither line names a command, a subject or transcript text: ids, times and spans only (`stallSafe`, `stallSpan`).

- [ ] Red first, through the lane:
  - shadow: a worker nudged at 1 h 50 min, plumbing only, quiet at 2 h by the produced clock: today's verdict is `none`,
    the feed gets one would-ring line with a 1 h 50 min lead, and the verdict and mail are byte-identical to `main`'s;
  - shadow: the worker commits 10 min later: the tip row moves and one false-ring line is written;
  - live: the same worker gets r1 at 2 h from its last production, and r1's body names that start;
  - live: an unmeasured tip read: r1 by today's clock, no feed line;
  - a busy worker, a coordinator's ball, wave 1's ladder: no tip read (the stub IO counts reads), `produced` absent;
  - a restart of the server: no line twice (the archive is asked first, as the adaptive cap does).
- [ ] Commit: `Collaboration 6.1 A task 6: the lane computes both clocks; live decides r1 on what was produced`.

**Mutation rows:** the r1 line reads the produced start in shadow (the byte-identical case); the tip read on a busy
worker (the read count); the feed line without its dedupe (the restart case); the false-ring line on any later move
(the before-today's-r1 bound).

### Task 7: Shadow changes nothing else

**Files:** `server/test/stall-produced-lane.test.ts`.

- [ ] For every fixture of `stall-sweep.test.ts`, `stall-backoff.test.ts` and `stall-timer-hold.test.ts`, the verdict with
  `produced` in shadow equals the verdict without it. `LANE_ARM_LANES` gains exactly `stall-produced`. The mail tables
  and `run_events` are unchanged by a shadow pass. A non-child marker line is byte-identical to `main`'s.
- [ ] Commit: `Collaboration 6.1 A task 7: the proof that shadow changes nothing else`.

### Task 8: Cost, the note, publish

- [ ] **Cost (§6.4).** Measured: the tip read is not cached today; `readBranchTip` is one agent `read` (two with a
  packed ref) per call. The lane reads it only on Task 6's condition, so a busy worker costs nothing. Record the reads
  per pass on the fixture fleet. The hook cost suite (`CCRC_PERF=1` p95 in `session-hook.test.ts`) on Stop, `.child` and
  plain, before and after: no new fork. The grammar's cost on the turn budget: the fixture's longest heredoc form under
  the `tt_budget` bound.
- [ ] **The note**, `docs/superpowers/programs/overlord/collab-produced-clock.md`: X2's table, X6's two writers, each
  departure by slug, the cost numbers, what shadow measures (§9: would-ring lines a day, lead time, false-ring lines),
  and one line on harness dependence: **none added**.
- [ ] Run each touched suite whole through `ccrc test --`, plus `typecheck-tests`, the single-definition area files,
  `anchors`, `growth-check`, `ledger-guard`'s layout arm and the census suites the store and lane rows touch.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). Clean: push once. Not clean:
  stop and mail the file list. The draft PR stays a draft. Read the job logs and code scanning, then send `wave-done`.

---

## Open questions, each with my recommendation

| # | Question | Recommendation |
|---|---|---|
| Q1 | **A turn whose start is not in the tail.** §6.5 A says it restarts nothing, because its count is unmeasured. That rings a worker whose one long turn did real work. | Restart on it (`producedAt = $at`), and on a `toolsCut` turn: only a **measured** plumbing-only or text-only turn leaves the start where it was. This keeps G's safe direction. Departure `unmeasured-turn-restarts-the-clock`. |
| Q2 | **The tip's first sighting.** The lane cannot tell a tip the worker made before the first read from the base it started on. | The first sighting counts as produced at that read, once per run. A run in flight when the row ships restarts once. Departure `first-tip-sighting-counts`. |
| Q3 | **Where the tip's time lives.** A `run_events` observation would need no migration, but every reader of `run_events` (notices, `casesDue`, the run's last move) would have to skip it. | A table of its own, one row per run, one writer, one reader, in the migration that seeds the lane row anyway. Departure `tip-seen-is-its-own-table`. |
| Q4 | **`producedAt` across a session change.** The marker carries most fields only for the same session. | Carry it for any `v:1` line of the registry row: a renewal, a resume or a `/clear` keeps the last work time, and a new dispatch's `dispatchedAt` passes it anyway. Departure `produced-at-carries-across-sessions`. |
| Q5 | **A StopFailure.** | It sets `producedAt`: the turn may have done work before the provider failed, and the provider ladder has its own hold. Departure `failed-turn-restarts-the-clock`. |
| Q6 | **TypeScript parity for the grammar.** §9 asks the grammar's cases to run against the jq and the TypeScript. | Only the jq implements the grammar; the server reads counts and never parses a command. The fixture runs against the jq alone. Departure `plumbing-grammar-jq-only`. |
| Q7 | **What else moves live.** §6.1 says inbound mail no longer restarts "the clock". | Live moves r1's due time and the start its body names only. The delegates hold, the proofs, r2 and r3 keep today's inputs, so arming the row cannot hide a rung that fires today. |
| Q8 | **What the false-ring line counts.** §9 arms the row on "no false rings in a week of runs". | A false ring is a would-ring line followed by the worker producing before today's r1 fell due: the new clock would have rung a worker that was not stuck. One line per episode, so the week's count is the feed's. |

## Departures (slugs; numbers at the go)

- `unmeasured-turn-restarts-the-clock` (Q1)
- `first-tip-sighting-counts` (Q2)
- `tip-seen-is-its-own-table` (Q3)
- `produced-at-carries-across-sessions` (Q4)
- `failed-turn-restarts-the-clock` (Q5)
- `plumbing-grammar-jq-only` (Q6)
- `produced-clock-moves-r1-only` (Q7)
- `x2-forms-settled-as-table` — the grammar's open forms are settled as Task 1's table: a heredoc and a here-string by
  their body, a `printf`/`echo` feeder, one level of an assignment's substitution; a single `&` and every other
  substitution stay work.

## Deviations found

None issued yet. The coordinator issues numbers for the departures above at the go.
