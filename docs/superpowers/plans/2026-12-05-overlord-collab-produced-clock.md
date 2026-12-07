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
client, and one level of `NAME=$(<plumbing call>)`; a single `&`, an unquoted `#` and every other substitution stay work,
now as settled rules. **X6**: the durable last-produced fact has two writers, one per fact. The turn marker's one writer
(`_hook_turn_mark`'s `TURN_MARK_PROGRAM`) states `producedAt` on a child's line: a time, or the word `none` (measured, no
work yet); absence means an older hook. The tip's last-moved time is a `coord.db` row, `run_tip_seen`, written by the
produced lane alone (`runTipStore.ts#noteRunTip`). The decision is L1, in a new `server/src/coord/producedClock.ts` (C5),
which imports `stall.ts` one way. The lane, a new `server/src/coord/producedLane.ts` (L4), computes the produced start
and hands it to the one verdict as data, `StallInput.producedFrom?: number`, so `stall.ts` imports nothing new and gains
two fields and two changed lines. In shadow the lane runs the verdict twice, with and without that field, and records a
feed line only when the first is a quiet r1 and the second is not. Live passes it to the verdict, which moves r1's due
time and the start r1's body names. Nothing else in the ladder moves: the timer hold keeps today's start (C6 ruling).

**Tech Stack:** bash and jq (`ccd/session-hook.sh`, `ccd/lib/transcript.jq`), TypeScript (server, shared), SQLite
(`coord.db` migration), vitest; hook tests in fixture HOMEs (`mkTmp`, as `session-hook-collab-g.test.ts` does).

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §6.1, with §6.4's cost and §6.5's A rows,
and §8.1's X2 and X6. Wave 1 has landed: G (#4241), the ask list (#4222) and the adaptive cap (#4244). Programme
overlord, wave 338, run 5069. Measured on `main` at `2ecbd81407`. Plan review 5074 (fourteen findings, four minor) is
folded in below; each fix names its finding (C1 to C14, M1 to M4), and the build review checks that each landed.

## Global Constraints

- One stall watch. The produced clock is a term of the existing verdict (`stall.ts`) and of its lane (`sweepStalls`),
  never a second watch, lane or timer beside them (brief; CLAUDE.md "Consolidate, don't duplicate").
- Shadow changes nothing a session or the operator sees, except the feed lines the row exists to record. Under shadow,
  the verdict the lane acts on is computed from the same input as on `main`, so it is byte-identical (Task 7 proves it).
- Live moves r1's due time and the start r1's body names, and nothing else. The timer hold (its cap, its fired-timer
  filter and its line), r2, r3, the proofs, every other hold, every cap, the episode key and every other arm keep today's
  inputs (§6.1, "The rest of the ladder is unchanged"; C6 ruling, D-9391).
- The produced clock is consulted only where the marker ladder decides r1: one exported gate,
  `producedClock.ts#producedConsulted`, built on `stall.ts`'s own `stallR1MarkQuiet` and the worker's ball (C9). Wave
  1's ladder has no tool counts and is untouched. Shadow's false-ring search alone looks past the gate, while a
  would-ring line waits for its answer (fix round 2, review 5134 F2).
- **The safe direction** (G's Q3, kept): any input the produced clock cannot measure makes it answer `unmeasured`, and
  the verdict then uses today's clock for that pass. The produced clock can only restart too often, with one recorded
  exception: a working turn the plumbing grammar misreads as plumbing (its open feeder spellings, review 5146 F2)
  restarts nothing, so a first check can come sooner, a mail only. It never rings a worker on a fact it did not read.
- **No overloaded null** (C12 ruling): the marker states `producedAt` explicitly, a time or `none`. Absence means only an
  older hook (or an unreadable value), which answers `unmeasured`.
- `producedAt` is written only on a child's line (`$REG/<id>.child`), so every non-child marker line is byte-identical to
  `main`'s.
- The hook adds no fork. `producedAt` rides the jq program that already runs. `_hook_turn_mark` gains one builtin file
  test, the done path's own form (`[[ -f … && ! -L … ]]`, no fork), for every kind it writes: the done path's test sits in
  `_hook_turn_end_read`, which no other kind reaches, and StopFailure had none (M2). No new hook event and no new
  payload field.
- The plumbing grammar exists only in `transcript.jq`. The server never parses a command; it reads the counts.
- `stall.ts` stays inside its growth cap with no exemption (C10 ruling); see **Growth**.
- Every hook test runs in a fixture HOME (`mkTmp`), on a `.child` row and on a row without one (§9).
- Every test and typecheck runs through `ccrc test -- <command>`; changed files alone, and a session-hook suite that goes
  red is re-run alone before it is called.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Review Focus

1. **A clock that rings a busy worker.** Every unmeasured path (a tip read that fails, a marker with no `producedAt`, a
   `start-not-in-tail` turn, a key-last Stop with no counts, an interrupted turn, a read cut by `toolsCut`) must restart
   or fall back, never hold the start back. Tasks 2, 4 and 6 pin each.
2. **The grammar hides work.** Each X2 form widens what counts as plumbing. A heredoc whose body runs a substitution or
   whose opener line goes on to run work, a `#` that bash reads as a comment, a `printf` that writes a file, an
   assignment whose substitution is not plumbing, or a nested substitution must stay work. Task 1's fixture holds a work
   twin beside every plumbing case.
3. **A marker carried across sessions.** `producedAt` survives a session change of the same registry row, so a renewal
   or a resume does not drop the last work time. It is a time or `none`, never a count or a state, so carrying it cannot
   make the reader refuse a line or the mail gate deliver differently. Task 3 pins the reader's other answers unchanged.
4. **An older server, a newer hook.** `producedAt` is additive: `main`'s reader ignores it (`turnmark.ts` reads named
   fields only). A newer reader reads an older line as absent, and the clock answers `unmeasured`. Tasks 3 and 4 pin both.
5. **The tip row on a rollback.** The migration adds a table and one lane seed row. An older build opening the file takes
   `db.ts` rule 3, boots, never reads the table and reads `stall-produced` as no lane it knows, as `cap-adaptive` did.

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `ccd/lib/transcript.jq` | X2: `tt_segs` heredoc, here-string, `#`, pipe and substitution state; `tt_plumb` feeder and assignment rules; the header comment's "open forms" paragraph rewritten (C1) | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/test/ccd-transcript-turn-reply.test.ts` | the six forms X2 now settles as plumbing move out of "every form … counts as work" (C1) | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `ccd/session-hook.sh` | X6: `TURN_MARK_PROGRAM` states and carries `producedAt`; `_hook_turn_mark` passes the child flag | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/src/coord/schema.ts` | migration 167 (at the second land-sync, after #4232): `run_tip_seen` and the `stall-produced` seed row | **claim 9512, ccrc-pwa-linear-hier-auto-rollout** |
| `server/test/coord-db.test.ts` | the migration count | **claim 9457, ccrc-pwa-linear-hier-auto-rollout** |
| `server/test/limit-samples-store.test.ts` | its rewind drops `run_tip_seen`; its offset reads `COORD_SCHEMA_VERSION - 42` at slot 167 (C13) | **claim 9457, ccrc-pwa-linear-hier-auto-rollout** |
| `server/test/run-close-switch.test.ts` | its rewind drops `run_tip_seen` (C13) | **claim 9457, ccrc-pwa-linear-hier-auto-rollout** |
| `server/test/overlord-autostart-store.test.ts` | its rewind drops `run_tip_seen` (C13) | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/overlord-consent-store.test.ts` | its rewind drops `run_tip_seen` (C13) | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/continuity-generations-store.test.ts` | its spelled-out lane list gains `stall-produced` (C13) | **claim 9468, ccrc-pwa-kit-flows-engine-live-b** |
| `shared/lane-arm.ts` | `STALL_PRODUCED_LANE`, its card row words | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/lane-arm-route.test.ts` | the lane count | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `server/test/migration-slots.test.ts` | rows pinning slots 164 to 166 to their SQL (second land-sync, review 5231 F2) | mine, claim 10018 |
| `server/test/lane-arm-record-floor.test.ts` | `flows-engine` is pinned after the work state, no longer last (second land-sync) | mine, claim 10021 |
| `server/src/coord/producedClock.ts` (new) | L1: the produced start, the produced mail, the consult gate, the false-ring predicate, the two feed notices | new |
| `server/src/coord/producedLane.ts` (new) | L4: the tip read, the row write, the two verdicts, the feed lines | new |
| `server/src/coord/runTipStore.ts` (new) | L3: `run_tip_seen`'s one writer and one reader, over `coord.db` (the `limitSamplesStore.ts` idiom) | new |
| `server/src/coord/stall.ts` | `TurnMark.producedAt?`; `StallInput.producedFrom?`; step 10's r1 line and `stallCheckMail`'s start read it; `export` on `stallR1MarkQuiet`, `isWatchNotice`, `stallReactivatedAt`, `rungDoneAt`, `stallInt` | mine, claim 9529 |
| `server/src/coord/fingerprint.ts` | the pure `doneBranchFrom` pulled out of `resolveDoneBranch` (C11) | mine, claim 9532 |
| `server/src/turnmark.ts` | reads `producedAt`: an epoch, `none`, or absent | mine, claim 9529 |
| `server/src/watch.ts` | `judgeStall` asks the produced lane for its verdict and input: one call | mine, claim 9529 |
| `server/test/fixtures/plumbing-grammar/cases.json` (new) | X2's cases, each with its work twin | new |
| `server/test/ccd-plumbing-grammar.test.ts` (new) | runs the jq over the fixture | new |
| `server/test/session-hook-produced-at.test.ts` (new) | X6 in the hook, and the Stop cost case | new |
| `server/test/produced-clock.test.ts` (new) | L1 cases from §6.5 A | new |
| `server/test/run-tip-store.test.ts` (new) | the tip row | new |
| `server/test/done-branch-from.test.ts` (new) | characterization of `resolveDoneBranch`, green on `main` before the extraction | new |
| `server/test/stall-produced-lane.test.ts` (new) | the lane: tip row, shadow feed, live r1, the timer hold unchanged, the shadow proof | new |
| `server/test/stall-produced-lane-arm.test.ts` (new) | the Shadow lanes row, as `adaptive-cap-lane-arm.test.ts` | new |
| `server/test/turnmark.test.ts` | `producedAt` read and refused shapes | mine, claim 9529 |
| `server/test/single-definition/writers-map.test.ts` | the `coord.db` writers map gains `run_tip_seen` and its one writer, `runTipStore.ts#noteRunTip` (fix round 1, review 5125 F10; review 5134 F11) | **claim 9686, ccrc-pwa-kit-flows-engine-live-b**: its holder agreed to the exact two hunks before the edit, and they were applied byte for byte |
| `docs/superpowers/programs/overlord/collab-produced-clock.md` (new) | the task note | new |

**Touched by one line each, as built** (the draft had them untouched): `server/src/coord/store.ts` (claim 9527, packet
sent) gains one delegate, `noteRunTip`, beside the limit-samples delegates, and `server/src/coord/ports.ts` (claim 9561)
adds it to the watcher's member list. The draft had the lane reach the tip row through the port's `db` member; the coord
ring's guard refuses a lane that names the handle on a store receiver (`REACH`), so the lane goes through `CoordStore` as
every store module's callers do. The false-ring check still needs no stored time (Task 4, `producedFalseRing`), so this is
the only `CoordStore` method added (M3). `session-hook-collab-g.test.ts`
(claim 9527) is run, not edited: `producedAt` is written before the counts, so its "last three keys" pin holds (M4).

**Claims.** Claim 9529 holds my free and new paths; claim 9532 holds `fingerprint.ts`, `producedLane.ts`,
`runTipStore.ts` and their two new tests. Twelve files are held by
peers: the turn-end worker (claim 9527) holds the hook, `transcript.jq` and `ccd-transcript-turn-reply.test.ts`; the
Linear rollout worker holds `schema.ts` (claim 9512) and `coord-db.test.ts`, `limit-samples-store.test.ts` and
`run-close-switch.test.ts` (claim 9457); the Kit Flows worker holds `shared/lane-arm.ts`, `lane-arm-route.test.ts`,
`overlord-autostart-store.test.ts` and `overlord-consent-store.test.ts` (claim 9475) and
`continuity-generations-store.test.ts` (claim 9468). For each, I send the holder one unified diff for each round,
against the named `origin/main` sha, before the edit lands on my branch, and copy no one else. If a claim is released
first, I claim the file and edit it directly. The four history gate-code files are not touched.

**Migration slot: 164, provisional.** Measured on main at c042a06ad0 (#4276), which holds 163 entries, so this entry is
the 164th. The coordinator ruled (call 3693) to push at 164 and land after #4357 (work state, slot 164) and #4232: at that
land-sync this entry renumbers to 165, or past whatever then stands before it, on the coordinator's word.
**At that land-sync (call 3838) it took 166:** #4357 landed as 3b793a9179, and main then held 165 entries, #4434's
activity indexes at 164 and the work state at 165.
**At the second land-sync (call 3905) it took 167:** #4232 landed as 4da6609e7d, and main then held 166 entries, the
Flows engine's columns and row at 166. `migration-slots.test.ts` pins slots 164, 165 and 166 (entries 165 to 167) to
their SQL (review 5231 F2).
It is built to move by one edit: the migration is one entry at the end of the list, its SQL in one
named constant, and every test counts from `COORD_SCHEMA_VERSION`, so a merge that puts #4276's entry first needs only the
list order resolved.

**Growth (C10).** `stall.ts` is under a growth cap, 1513 code lines (D-8635), not a per-PR limit, and a waiver in this
diff cannot raise it. Measured with `growthCheck.ts#codeLines` at `2ecbd81407`: **1501**, so 12 lines of headroom, shared
with any PR in flight. This plan's `stall.ts` diff is two added field lines and two changed lines, plus `export` on five
existing functions (no line). It is measured again when Task 3 starts and when Task 6 ends. If it would pass the cap, an
existing pure helper moves out of `stall.ts` first, with characterization tests, in a move commit that changes only
imports (C10 ruling); no exemption is asked. `watch.ts` (no cap; 6782 code lines) grows by the one call, far under the
40-line limit. `session-hook.sh` and `schema.ts` grow by a few lines each. The lane's own logic is in new files.

---

### Task 1: X2, the plumbing grammar's remaining forms (red first)

**Files:** `server/test/fixtures/plumbing-grammar/cases.json` (new), `server/test/ccd-plumbing-grammar.test.ts` (new),
then by peer packet `ccd/lib/transcript.jq` (the grammar and its header comment) and
`server/test/ccd-transcript-turn-reply.test.ts` (C1).

**The settlement.** Each row is a rule of `turn_tools`; the fixture is the table (D-9392).

| Form | Plumbing when | Work when |
|---|---|---|
| Heredoc `<<WORD`, `<<-WORD`, `<<'WORD'`, `<<"WORD"` | the call holds exactly one heredoc; its segment is plumbing; the body is the lines **after the opener's line** up to the first line equal to the delimiter (leading tabs stripped for `<<-`); the rest of the opener's line is read as segments as before (C3); a quoted delimiter makes the body inert; an unquoted one is inert only when it holds no `$(` and no backtick; every line after the delimiter line is read as segments as before | the body is unterminated; an unquoted body holds `$(` or a backtick; the call holds a second heredoc; the segment is not plumbing; any other segment, on the opener's line or after the delimiter, is work |
| Here-string `<<<word` | the segment is plumbing; the word is an argument, judged by the quote rules that stand (single quotes inert, `$(` or a backtick anywhere is work) | as for any argument |
| `printf` or `echo` piped into the client | the segment's head is exactly `printf` or `echo` (no path, no variable), it has no unquoted `<` or `>`, it is joined by a single `\|` (not `\|&`), and the segment after it is plumbing | any of those fails: a redirection is a write, which is work |
| An unquoted `#` at the start of a word | never | always: bash reads the rest of the line as a comment, which the grammar does not model, so the call is work (C2). A `#` inside quotes, inside a word (`a#b`) or in an inert heredoc body is text |
| A single `&` | never | always (settled as G counted it) |
| `$(…)` or a backtick | every word of the segment is an assignment, and each assignment word whose value holds a substitution has exactly `$(…)` or `"$(…)"` as its **whole** value, whose text is a plumbing call by these same rules with no substitution of its own (one level) (C4) | every other place: an argument, a head, a partial value (`x=a$(…)`), two adjacent substitutions, a nested one, a backtick, a process substitution `<(…)` or `>(…)` |

Five more rows close what the build's adversarial review measured (bash ran `make all`, the grammar said plumbing); three of
the holes were new with this grammar, the rest stood on `main`, and one of those also reached through the new carriers:

| Form | Plumbing when | Work when |
|---|---|---|
| A backslash-newline | outside a heredoc body, as today | anywhere in an unquoted heredoc body, the delimiter line included (bash joins the lines, so `$\` newline `(…)` is a substitution and `EO\` newline `F` a delimiter) |
| `<<-` | the `-` stands right after `<<` | `<< -EOF`: the delimiter is the word `-EOF`, with no tab strip |
| A parameter expansion that runs code | `${name}`, `${#name}` and `${name<op>…}` whose text holds no substitution | `$[…]`, `${!…}`, `${name[…]}`, `${#name[…]}` and `${name@…}`, outside single quotes and in an unquoted body or a here-string: each can evaluate a subscript or a prompt string, which runs `$(…)` held in a variable |
| ANSI-C quoting `$'…'` | never | always (its `\'` escape puts the quote count out of step) |
| A redirection on the client's segment | `2>&1`, `>&2`, `>/dev/null`, `2>/dev/null` and `&>/dev/null` (fix round 1's row) | any other unquoted `>` or `>>` (a write) |
| A client variable | assigned a client path by an earlier segment, and not assigned again since | after any later assignment of the same name to anything else |
| A prefix assignment | `NAME=value` before the head, as today | one of thirteen names, as a prefix or in a segment that only assigns: `BASH_ENV`, `ENV`, `PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`, `LD_AUDIT`, `GCONV_PATH`, `HOME`, `CURL_HOME`, `XDG_CONFIG_HOME`, `SHELLOPTS`, `PS4`, `IFS` (the client is a bash script that calls the HTTP tool, and each changes what it sources, loads, runs or reads as config; `LD_AUDIT`, `GCONV_PATH` and `HOME` joined in fix round 1, F8, and `CURL_HOME` and `XDG_CONFIG_HOME` in fix round 2, review 5134 F9); or a word whose name part is quoted (`"x"=1` is a command, not an assignment) |
| A heredoc delimiter (fix round 1) | a plain, quoted or `-` word | a `$` in it (`<<$'EOF'`: bash reads `EOF`, F6), a backslash, or a CR right after it (bash keeps it in the word, F8) |
| A feeder's words (fix rounds 1 and 2) | `printf` or `echo` with no `-v` word and no `$` in its first word | `printf -v …`, whose subscript can run a substitution (F8); a first word holding a `$`, bare, braced or quoted, which bash expands before the builtin reads its options (`o=-v; printf "$o" …`, review 5134 F4). OPEN, to fix before the row is armed Live (review 5146 F2): a brace word that expands to `-v` and a backslash-newline inside the option word still read as plumbing |
| A client variable in an assign-only segment (fix round 1) | not assigned again before the substitution | assigned again before a substitution in the same segment (bash assigns left to right, F5) |

Three rules complete the substitution row (C4, C5):
- **The inner call's variables.** The substitution's text is judged with the client variables assigned by earlier
  segments of the same command, as a segment at that point would be, and it assigns none outward. So the skill's own
  send form, `"$API" mail send` inside `body=$(…)` after `API="$HOME/.local/bin/ccrc-api"`, is plumbing.
- **No client variable from a substitution.** An assignment whose value is a substitution never names a client variable
  (rule 4 is unchanged for literal paths), so `X=$(ccrc-api whoami)` then `"$X" mail inbox` is work.
- **The closing parenthesis.** The scanner finds the substitution's closing `)` with the state it keeps outside: quotes,
  escapes, and a heredoc body opened inside the substitution, where quotes and parentheses are text (an `it's` or a
  `(D-1)` in the body closes nothing). A substitution it cannot close is work.

- [ ] **Red first.** The fixture holds `[{name, command, plumb: true|false}]`. Each plumbing row has a work twin that
  differs in the one detail that makes it work. At least:
  - §6.5 A's settled rows (G's, kept): the nudge's `~/.local/bin/ccrc-api mail list --to <id>`; `"$API" mail inbox`
    after `API="$HOME/.local/bin/ccrc-api"`; `ccrc-api mail inbox && npm test` (work); `work-state set` and `note add`.
  - The ack with `--json -` and its JSON by quoted heredoc, by unquoted heredoc, by `<<-`, by here-string, by a piped
    `printf` and by a piped `echo`. Twins: an unquoted body with `$(id)`, a body with a backtick, an unterminated body,
    `printf … > f | ccrc-api …`, `printf … |& ccrc-api …`, `/usr/bin/printf … | ccrc-api …`, `$P … | ccrc-api …`.
  - The heredoc's edges (C3, C4): `ccrc-api mail ack 7 --json - <<EOF && make all` with a body (work);
    `ccrc-api mail ack 7 --json - <<EOF;make all` with a body (work); `<<A <<B` with two inert bodies (work); a
    heredoc ack whose next line after `EOF` is `npm test` (work); a body holding `it's` and `(D-1)` (plumbing).
  - The comment (C2): `ccrc-api mail inbox   # what's waiting`, then `cd server && make all`, then
    `git commit -am wip   # don't push yet` (work); `ccrc-api mail inbox # see <<EOF`, then `make all`, then `EOF`
    (work); `ccrc-api mail list --to 'a#b'` (plumbing; the `#` is quoted).
  - Assignments: `who=$("$HOME/.local/bin/ccrc-api" whoami)` and `who="$(ccrc-api whoami)"` (plumbing). Twins:
    `x=$(rm -rf y)`, `x=$(ccrc-api whoami; npm test)`, `x=$(ccrc-api whoami & make all)`,
    `x=$(ccrc-api mail fetch "$(ccrc-api whoami)")` (nested, its inner call plumbing), `ccrc-api mail inbox $(id)`,
    `a=$(ccrc-api whoami) b=$(make all)`, `x=$(ccrc-api whoami)$(ccrc-api whoami)`, `x=a$(ccrc-api whoami)`,
    `ccrc-api mail inbox < <(make all)`, a standalone `ccrc-api mail ack 7 --json - <<<"$(rm -rf x)"`,
    `X=$(ccrc-api whoami)` then `"$X" mail inbox`.
  - The skill's whole send form, exactly as `ccd/worker-skill/SKILL.md` prints it, after its `API=` line and with a prose
    body holding an apostrophe and a parenthesis: `body=$("$API" mail send --json - <<JSON` … `JSON` `)` (plumbing); its
    twin without the `API=` line (work: `"$API"` names no client) (C5).
  - `ccrc-api mail inbox & npm test` and `ccrc-api mail inbox &` (work).
  The test feeds each command to `turn_tools` through a one-turn transcript and expects `{tools, plumb}` to be `{0, 1}`
  or `{1, 0}`. On `main` every plumbing row of the new forms is red (G counts them work), and the two `#` rows whose
  apostrophes pair up are red too (G reads them as plumbing).
- [ ] **The suite that pins today's answer (C1).** `ccd-transcript-turn-reply.test.ts`'s "every form §8.1 X2 leaves
  open counts as work (Q3)" asserts six forms this task settles as plumbing: the heredoc, the quoted heredoc, the
  here-string, the piped `printf`, the piped `echo` and `id=$(ccrc-api whoami)`. Those six move, in the same commit as the
  grammar, into a describe "X2's settled plumbing forms" expecting `{tools: 0, plumb: 1}`; the six that stay work (the
  single `&`, `ccrc-api mail fetch "$(cat id)"`, backticks, the subshell, the unterminated quote, the command past the
  bound) stay where they are, under a title that no longer calls X2 open. The header comment in `transcript.jq` (the
  paragraph "THE OPEN FORMS OF §8.1 X2 COUNT AS WORK") is rewritten to state the settled rules above.
- [ ] Implement in `tt_segs` and `tt_plumb`, keeping jq 1.6's spelling rule (no `first`, `limit`, `any`, `all`, `IN`,
  `nth` or `label`) and the one `reduce` over code points. The segment record gains the separator that ended it and an
  unquoted-redirection flag; the scanner gains the heredoc-body and comment states; the substitution text is kept for
  `tt_plumb` to judge with the same two functions. The `tt_max` and `tt_budget` bounds stand: a substitution's text and a
  heredoc body count in the command's length.
- [ ] Run `ccrc test -- ./node_modules/.bin/vitest run test/ccd-plumbing-grammar.test.ts test/ccd-transcript-turn-reply.test.ts test/hook-plumbing-list.test.ts`.
- [ ] Commit: `Collaboration 6.1 A task 1: the plumbing grammar's remaining forms (X2)`.

**Mutation rows** (over `transcript.jq`; every task's rows are measured by hand, a mutant applied with the Edit tool,
its test run red, then reverted, because `mutation-run.py` runs Python modules only):

| Mutant | Test that goes red |
|---|---|
| an unquoted heredoc body is inert whatever it holds | the `$(id)` body twin |
| the delimiter match ignores the `-` tab strip | the `<<-` row |
| the body starts right after the delimiter word, not after the next newline | the `<<EOF && make all` and `<<EOF;make all` twins |
| a second heredoc in a call is accepted | the `<<A <<B` twin |
| lines after the delimiter line are not read | the `npm test` after `EOF` twin |
| an unquoted `#` is read as text | the two comment twins |
| the feeder accepts a redirection | the `printf … > f` twin |
| the feeder accepts `\|&` | the `\|&` twin |
| the assignment rule recurses past one level | none: equivalent (fix round 1, F16). The scanner refuses every nesting before the rule runs (the nest check in `tt_open` and the `)` rule in `tt_segs`, each alone), so the inner call never holds a marker; the nested twins pin the nesting refusal |
| only the first assignment word is judged | the `a=$(ccrc-api whoami) b=$(make all)` twin |
| the inner call sees no client variable | the skill's send form row (plumbing goes red) |
| a substitution-valued assignment names a client variable | the `X=$(ccrc-api whoami)` then `"$X" mail inbox` twin |
| a single `&` is a separator | the `ccrc-api mail inbox &` row (C4: the `& npm test` row stays work under this mutant) |

### Task 2: X6, the turn marker states `producedAt` (red first)

**Files:** `server/test/session-hook-produced-at.test.ts` (new), then `ccd/session-hook.sh` (by peer packet).

**Interfaces:**
- `_hook_turn_mark` passes `--arg child "1"` when the row carries `$REG/<id>.child`, by one builtin test in the done
  path's own form, for every kind (the StopFailure path had none) (M2).
- `TURN_MARK_PROGRAM`, on a child line only, in this order:
  1. **Set**: a `done` with `tools` absent (not measured: `start-not-in-tail`, or a read that failed or did not run) or
     `tools > 0`, and a `failed`: `producedAt = $at`. The one exception is the seam with the turn-end wave (its review 5076
     F4): that wave sets the shell word `tet_word` before the done line, and a done with no counts whose word is `nothing`
     (its X5b: a repeated or early Stop with nothing after the key, no turn ran) **carries**. The hook passes the word as
     `--arg tword "${tet_word:-}"`; the turn-end read (`_hook_turn_end_read`) sets it, and a hook-driven repeated child
     Stop pins the wiring (review 5125 F7). An **interrupted turn** sets too (F3, narrowed by review 5134 F3 and F5): a
     prompt's `working` line written over a same-session `working` line (an interrupt fires no Stop, so that turn never set
     the field, and the hook cannot see the interrupt's moment) sets `producedAt = $at`, the next prompt's start. That time
     is no output: the next prompt is usually a delivered mail nudge. What holds is this: within one session, an interrupt
     restarts the clock at most once, in the safe direction (a later first check), since the nudge's turn ends with a Stop
     that writes `done`. Only a prompt submit writes such a line; a tool event leaves a `working` line alone. Across a
     restart (a restart line over the interrupted turn carries the older value) or a clear (a new session), the start can
     fall back to that older value: an earlier first check, as today's clock gives there.
  2. **Carry**: otherwise, when the previous line parses, is `v:1` and carries `producedAt` (a time or `none`), copy it,
     **for any session id**: the fact belongs to the registry row, not to one Claude Code session (D-9388). A measured
     `tools == 0` (a turn of plumbing or text only) carries. Every other kind, `clear` included, carries.
  3. **State none**: otherwise, when the marker file is absent (a fresh child; `$mabs`, one builtin test, so a file that
     exists but reads empty or cannot be read is no measurement: review 5125 F15), `producedAt = "none"`: measured,
     no work yet. This is spec 6.1's motivating case: a worker that acked its brief and did nothing then runs on its
     dispatch time (C12 ruling).
  4. **Absent**: otherwise (a previous line that does not parse, is not `v:1`, or carries no `producedAt` because an
     older hook wrote it), no field. `none` is never written over an older hook's line, so it cannot erase a work time
     that older hook did not record (C12).
- The field is written before the counts (`tools`, `plumb`, `toolsCut`), so G's pin on the done line's last three keys
  holds (M4). A non-child line never gains the field, and never loses one it did not have.

- [ ] **Red first.** In a fixture HOME (`mkTmp`), on a `.child` row:
  - a fresh child's first line (no marker file) carries `producedAt: "none"`; a plumbing-only Stop then keeps `none`;
  - a work turn's Stop (a transcript with one `npm test` call) writes `producedAt` equal to its `stopAt`;
  - then a plumbing-only turn's Stop (`mail inbox`) keeps the first `producedAt`, its `stopAt` moves (§6.5 A, "a work
    turn, then a turn that only reads a nudge");
  - a reply turn, `mail fetch`, `mail ack` and a `mail send` whose subject is `re stall-check: working`, all in one turn:
    measured `tools == 0`, so `producedAt` is carried, not set (C5);
  - a text-only turn keeps it; a `start-not-in-tail` turn sets it; a `toolsCut` turn sets it; a `done` with no `tools`
    at all (the X5b shape) sets it (C14); a StopFailure sets it;
  - `working`, `restart`, `loop`, `loop-reset` and `clear` carry it;
  - a line written by a new session id over the old one carries it;
  - a previous line that does not parse, or is not `v:1`, or is `v:1` with no `producedAt` (an older hook's), gets no
    field on a plumbing-only Stop, and gets `$at` on a work Stop;
  - the done line's last three keys are still `tools`, `plumb`, `toolsCut`.
  On a plain row, every line is byte-identical to `main`'s for the same events (no `producedAt`).
- [ ] Every line stays under `turnmark.ts`'s 4096 bytes and reads `ok` there (with Task 3's reader).
- [ ] Run the new file and `session-hook-collab-g.test.ts` through `ccrc test --`, each alone if red.
- [ ] Commit: `Collaboration 6.1 A task 2: the turn marker states producedAt (X6)`.

**Mutation rows:** set `producedAt` on `tools == 0` (the plumbing-turn case); carry only for `$same` (the new-session
case); write it on a non-child (the plain-row case); drop it on `clear` (the clear case); `none` written over an older
hook's line (the older-hook case); no `none` on a fresh child (the fresh case); the absent-`tools` done carries (the X5b
case); the StopFailure child test dropped (the StopFailure case).

### Task 3: The marker's reader reads `producedAt`

**Files:** `server/src/turnmark.ts`, `server/src/coord/stall.ts` (`TurnMark`). Test `server/test/turnmark.test.ts`.

**Interfaces:** `TurnMark` gains `readonly producedAt?: number | 'none'`, optional as `failAts?` is (C13), so no other
literal changes. The reader keeps the field when it is an epoch by `isEpoch` (`[0, TURN_MARK_EPOCH_MAX]`) or exactly
`'none'`, and omits it otherwise; like `failAtsOf`, an odd value never condemns the line (M2). Absent therefore means an
older hook or an unreadable value; both answer `unmeasured` downstream, so nothing is folded that a caller tells apart.

- [ ] Measure `stall.ts` against its cap first (**Growth**).
- [ ] Red first: a line with an epoch reads it; a line with `none` reads `none`; a line without reads no field; a string
  other than `none`, a negative, a float or an epoch past the bound reads no field and the line stays `ok`; every other
  field and every refusal (`malformed`, `foreign`, `stale`) answers exactly as on `main` for the same bytes.
- [ ] Commit: `Collaboration 6.1 A task 3: the marker's reader reads producedAt`.

**Mutation rows:** a malformed `producedAt` condemns the line (the stays-ok case); the bound check dropped (the
past-the-bound case); `none` read as absent (the `none` case).

### Task 4: The produced clock (L1)

**Files:** `server/src/coord/producedClock.ts` (new, L1, C5). It imports `stall.ts` (types and the exported helpers) and
L0 only; `stall.ts` imports nothing of it, so there is no cycle (C7). Test `server/test/produced-clock.test.ts`.

**What `stall.ts` exports for it** (the `export` keyword only, no new line): `stallR1MarkQuiet`, `isWatchNotice`,
`stallReactivatedAt` and `rungDoneAt`. `STALL_REPLY_PREFIX`, `stallBackoff`, `stallFacts`, `stallMarkView` and
`stallR1QuietFrom` are exported already, as are `stallUtc` and `stallSpan`; `stallInt` takes `export` too. Nothing is copied (the single-definition pin on `STALL_REPLY_PREFIX` stands).

**Interfaces:**
- `ProducedTip = { kind: 'seen'; at: number } | { kind: 'unmeasured' }`: the time the lane first saw the branch's
  current tip.
- `producedConsulted(input: StallInput, facts: StallFacts): boolean`: `stallR1MarkQuiet(input, facts) !== null &&
  facts.ball === 'worker'`, the one consult gate on the verdict (C9). Live passes no field when it is false. Shadow reads
  no tip when it is false, except while a would-ring line waits for its answer (fix round 2, review 5134 F2: the
  false-ring search runs on every pass after the line, whoever holds the ball, so a worker that resumes with a wave-done
  or a question still gets its line).
- `producedMail(input: StallInput): StallMailRow | null`: the worker's newest mail on the subject's runs that is neither
  a watch notice (`isWatchNotice`) nor a stall-check reply (`STALL_REPLY_PREFIX`).
- `producedStart(input: StallInput, mark: TurnMark, view: ReturnType<typeof stallMarkView>, tip: ProducedTip):
  number | 'unmeasured'`. It is `unmeasured` when the tip is unmeasured, the marker has no `producedAt` (an older hook),
  or `dispatchedAt` is null. Otherwise it is
  `max(dispatchedAt, stallReactivatedAt(input), tip.at, producedAt === 'none' ? 0 : producedAt, producedMail?.at ?? 0,
  view.interrupted ? view.stopAt : 0, producedLastCheckAt(input))`. The last term is fix round 1's (review 5125 F2, call
  3705), D-9465: the newest quiet r1 the watch has DONE, any key, where done is `rungDoneAt`'s, its one owner (a live row,
  or a shadow row while the rung's delivery is still shadow; fix round 2, review 5134 F6). It is a floor, not a
  production. A reply moves the episode key but is no production, so without it a worker that answers every check with a
  plumbing `working` reply would draw r1 on every sweep once its last production is older than the back-off; with it each
  first check waits one back-off from the one before. A shadow r1 sent nothing, so once the watch is armed it floors
  nothing, and both clocks send the pending r1 at once (D-3572).
- `producedRingKeys(input: StallInput): number[]` (fix round 1, review 5125 F1; fix round 2, review 5134 F7): the episode
  keys a would-ring line may stand on, newest first: the current key, then the key before each move of it, distinct, at
  most `PRODUCED_RING_KEYS_MAX` (8). Three things move the key: any mail of the worker's, a coordinator's `wait:` mail and
  the run's re-activation. Each is taken away in turn, newest first, so the false-ring check finds the line by the
  episode it rang in.
- `producedFalseRing(f: { readonly ringed: boolean; readonly r1Sent: boolean; readonly producedFrom: number;
  readonly quietMs: number; readonly now: number }): boolean`: `ringed && !r1Sent && now - producedFrom < quietMs`.
  `ringed` is the would-ring line's presence on this episode key (`hasNotice`); `r1Sent` is
  `rungDoneAt(input, 'quiet', 1, key) !== null`, asked on the line's own key (fix round 2 pins that move, review 5134
  F1). It needs no stored time (C9): every production before the would-ring pass was in that pass's reads, so a produced
  clock no longer due, with r1 not sent, means the worker produced after the line, before today's r1, or that a
  re-activation or a later r1's floor moved the start. Those two are no production, so they are known overcounts, to fix
  before the row is armed Live (review 5146 F1): a re-activation with no worker mail and no tip move since the line (a
  coordinator advancing the run on its own reading, or re-submitting an older claim), and a coordinator's `wait:` mail
  that moved the key, after which today's r1 is done on the new key while the produced start reads unmeasured, and that
  r1's floor makes the old key's clock read not due. Where the start falls back instead (a restart line over an
  interrupted turn, or a clear, which starts a new session; review 5134 F3), the clock reads due and no false ring is
  written: that path undercounts.
- `producedNotices(run: StallRunRow, key: number, now: number, leadMs: number)`: `{ wouldRing, falseRing }`, each
  `{ title, body, dedupeKey }`, keyed `stall-produced:<run>:<key>` and `stall-produced-false:<run>:<key>`. Ids, times and
  spans only (`stallInt`, `stallUtc`, `stallSpan`): never a command, a subject or transcript text (C9).

- [ ] Red first, one case for each §6.5 A row, as pure inputs:
  - a nudge, then plumbing only: produced start unchanged;
  - a nudge, then the worker's mail: restarts at that mail;
  - a `re stall-check: working` reply: produced start unchanged, and `stallBackoff`'s streak still counts it;
  - a watch notice row that would otherwise be the newest: skipped (C14);
  - a fix round (`awaiting-review` to `working`): restarts at the transition (`stallReactivatedAt`);
  - the tip moved: restarts at the row's `at`;
  - a work turn then a plumbing turn: the marker's `producedAt` holds the work turn;
  - `dispatchedAt` alone decides: every other term earlier or absent, `producedAt: 'none'` (C14, C12);
  - the three marker conditions: an epoch is a term, `none` is no term, absent is `unmeasured` (C12);
  - an unmeasured tip, a null `dispatchedAt`: `unmeasured`;
  - an interrupted turn: restarts at the view's `stopAt` (D-9385);
  - a coordinator's nudge, a landing notice and a brief, each alone: produced start unchanged, today's start moved;
  - the consult gate: false for wave 1's ladder, a `working` view, a view with no `stopAt`, a foreign or stale marker,
    and the coordinator's ball; true otherwise;
  - the false-ring predicate: each of its three conditions alone flips it;
  - the notices: ids, times and spans only, and the two keys.
- [ ] Commit: `Collaboration 6.1 A task 4: the produced clock`.

**Mutation rows:** the stall reply counted as produced; the watch-notice exclusion dropped; `unmeasured` folded to `0`;
absent `producedAt` read as `none`; the inbound mail term added back; the interrupted term dropped; the `dispatchedAt`
term dropped; the gate ignoring the ball; the false ring without `r1Sent`.

### Task 5: The tip row and the lane row (migration 167, renumbered from 164 at the land-syncs)

**Files:** `server/src/coord/runTipStore.ts` (new), `server/test/run-tip-store.test.ts` (new),
`server/test/stall-produced-lane-arm.test.ts` (new); by peer packet `server/src/coord/schema.ts`, `shared/lane-arm.ts`,
`server/test/lane-arm-route.test.ts`, `server/test/coord-db.test.ts` and the five fixtures of C13.

**Interfaces:**
- Migration 167 (164 when built): `CREATE TABLE run_tip_seen (runId INTEGER PRIMARY KEY, tip TEXT NOT NULL, seenAt INTEGER NOT NULL)` and
  `INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('stall-produced', 'shadow', 0)`, one entry,
  its SQL in one named constant (**Migration slot**).
- `runTipStore.ts` (L3, C5), in `limitSamplesStore.ts`'s idiom, each function taking `coord.db` (the port's `db`):
  `noteRunTip(db, runId, tip, now): { changed: boolean; seenAt: number }`, the one writer: no row inserts `(tip, now)`;
  a different tip updates both; the same tip writes nothing and answers the stored `seenAt`, so the lane makes no second
  read and the store has no reader of its own (built: a `runTipSeen` reader had no production caller and was dropped;
  the tests read the row with SQL). The first sighting counts as produced at `now`: once per run, the safe direction (D-9386). The table is the
  tip time's only home (D-9387).
- `STALL_PRODUCED_LANE = 'stall-produced'`, last in `LANE_ARM_LANES`; no shadow log (its record is the feed); no gate;
  the row's words say what shadow records and what live changes; its Live confirm line says it moves only the first
  check's time.
- The rewind fixtures (C13): `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
  `overlord-consent-store.test.ts` and `run-close-switch.test.ts` each drop `run_tip_seen` beside the later tables they
  already drop, as commit `82052608c6` did for the adaptive cap; `limit-samples-store.test.ts`'s offset reads
  `COORD_SCHEMA_VERSION - 42` at slot 167; `continuity-generations-store.test.ts`'s lane list gains `stall-produced`.

- [ ] Red first: the store's three cases and a restart (a second open of the same file reads the row); the lane row's
  cases, as `adaptive-cap-lane-arm.test.ts`; the migration count; each rewind fixture red before its drop line.
- [ ] Commit: `Collaboration 6.1 A task 5: the tip row and the stall-produced row`.

**Mutation rows:** the same tip rewrites `seenAt` (the same-tip case); the seed row `live` (the seeded-shadow case); a
rewind fixture without its drop (that fixture's replay).

### Task 6: The lane and the verdict

**Files:** `server/src/coord/fingerprint.ts`, `server/test/done-branch-from.test.ts` (new), then
`server/src/coord/producedLane.ts` (new, L4), `server/src/coord/stall.ts` (`StallInput.producedFrom?`, step 10's r1 line,
`stallCheckMail`'s start), `server/src/watch.ts` (`judgeStall`'s one call). Test `server/test/stall-produced-lane.test.ts`
(new), over `stall-sweep.test.ts`'s fixture idiom, with a counting IO built as that file builds its own `countingIO`.

**Interfaces:**
- **The branch, from this tick's rows (C11).** First, a characterization test pins `resolveDoneBranch`'s answers on
  `main` (in place, a listed row, a row with no branch, no row, an unmeasured identity, an unlisted registry). Then a
  commit pulls the pure part out as `doneBranchFrom(run: DoneRun, read: { listed: boolean; records: readonly
  SessionRecord[] })`, which `resolveDoneBranch` calls after its read, and the test stays green unchanged. The lane calls
  `doneBranchFrom(doneRunOf({ sessionId, project, branch: null }), { listed: true, records: tick.records })`: no
  registry read of its own, and any refusal reads the tip `unmeasured`.
- **The tip read.** `readBranchTip(io, projectsRoot, project, branch)`, up to three reads: the loose ref, a stat when it
  is unreadable, and `packed-refs` (M2). A sha goes through `noteRunTip`; a failure is `unmeasured`.
- `StallInput.producedFrom?: number` (one line in `stall.ts`). Absent reads as today, the `w2?` precedent, so every
  literal that leaves it out keeps its meaning. Only the lane sets it, and only when `producedConsulted` holds.
- **Step 10, the r1 line only:** `now - (input.producedFrom ?? quietStart) >= stallBackoff(input).quietMs`.
  `stallCheckMail`'s start: `input.producedFrom ?? stallR1QuietFrom(input, facts)`, so r1's body and its due time agree.
  `stallTimerHold` keeps `stallR1QuietFrom`, today's start: the cap, the fired-timer filter and the held line do not
  move (C6 ruling).
- **`producedLane.ts#producedPass(deps, store, input, tick, now): { input: StallInput; verdict: StallVerdict }`**, which
  `judgeStall` calls where it calls `stallVerdict` today, and whose `input` it keeps for `applyStall` and the coordinator
  re-measure:
  1. `producedConsulted` is false and the row is live: `{ input, verdict: stallVerdict(input, now) }`, with no tip or
     registry read; the lane row itself is read on every pass over a readable marker, one `coord.db` read. (The row
     has two choices, `shadow` and `live`; a row that is absent or unreadable is not live, `laneArmRowViewOf`, so it runs
     as shadow.) In shadow, first the pending line (fix round 2, review 5134 F2): the newest key of `producedRingKeys`
     that holds a would-ring line, when its false-ring key has no line. An unconsulted run with no pending line, or with
     today's r1 done on its key, answers as in 1, with no tip read.
  2. Read the tip; compute `producedStart`. `unmeasured`: as in 1, after the read.
  3. **Live:** `p = { ...input, producedFrom: start }`; answer `{ input: p, verdict: stallVerdict(p, now) }`.
  4. **Shadow (C8):** `v0 = stallVerdict(input, now)` is the answer, with `input` unchanged. `vP = stallVerdict(p, now)`.
     On a consulted pass, when `vP` is a quiet r1 and `v0` is not, and the would-ring key has no line, one record-only
     feed line through `notify` (the adaptive cap's call), lead `stallR1QuietFrom(input, facts) - start`. Otherwise, on
     any pass with a pending line, when r1 was not sent on its key and `producedFalseRing` holds, one false-ring line on
     that key, naming no lead (its pass cannot measure one: review 5125 F1 and F9). Both ask `hasNotice` first, so a
     restart writes neither twice.

- [ ] Red first, through the lane:
  - shadow: a worker nudged at 1 h 50 min, plumbing only, quiet at 2 h by the produced clock: today's verdict is `none`,
    the feed gets one would-ring line with a 1 h 50 min lead, and the verdict and mail are byte-identical to `main`'s;
  - shadow: both clocks due at once: no would-ring line; the produced clock exactly at the threshold: a line (C14);
  - shadow: the worker commits 10 min later: the tip row moves and one false-ring line is written; r1 sent first: none;
  - live: the same worker gets r1 at 2 h from its last production, and r1's body names that start;
  - live, the timer hold (C6): a pending timer is capped at today's start plus `TIMER_HOLD_CAP_MS`; a timer fired between
    the produced start and today's start holds nothing; the held line is the one `main` writes;
  - live: an unmeasured tip read: r1 by today's clock, no feed line;
  - no tip read (the counting IO): a busy worker, a coordinator's ball, wave 1's ladder, a foreign or a stale marker
    (C14); and no registry read in any case;
  - a restart of the server: no line twice.
- [ ] Measure `stall.ts` against its cap again.
- [ ] Commit the extraction first: `Collaboration 6.1 A task 6a: the done branch's pure resolver, pulled out`. Then:
  `Collaboration 6.1 A task 6b: the lane computes both clocks; live decides r1 on what was produced`.

**Mutation rows:** the shadow answer carries `producedFrom` (the byte-identical case); the tip read before the gate (the
busy worker's read count); the gate ignoring `mark.ok` (the foreign marker case); the feed line without its dedupe (the
restart case); the would-ring line when both are due (the both-due case); the false ring without its predicate (the
r1-sent case); `stallTimerHold` reading `producedFrom` (the timer-hold case); `stallCheckMail` ignoring `producedFrom`
(the body case).

### Task 7: Shadow changes nothing else

**Files:** `server/test/stall-produced-lane.test.ts`.

- [ ] `stall-sweep.test.ts`'s lane scenarios cannot be looped from outside (their inputs are built in local helpers,
  M4), so this proof runs the lane's own scenario set in shadow, through `judgeStall`, and compares the verdict, the mail
  tables, `run_events` and the notices, less the two feed keys, with the same scenario judged by `stallVerdict` alone (the
  path `main` takes). The shared `timerHoldCases` (`server/test/sim/timerSets.ts`,
  which `stall-timer-hold.test.ts` runs) are looped
  through `producedPass` in shadow: each answer equals `stallVerdict` on the same input. `LANE_ARM_LANES` gains exactly
  `stall-produced` against the merge base `2ecbd81407` (M3). A non-child marker line is byte-identical to `main`'s
  (Task 2's plain-row case, named here).
- [ ] Commit: `Collaboration 6.1 A task 7: the proof that shadow changes nothing else`.

### Task 8: Cost, the note, publish

- [ ] **Cost (§6.4).** The lane reads a tip only behind the gate (or, in shadow, while a would-ring line waits for its
  answer: fix round 2, review 5134 F2): up to three reads per such run per pass, and no registry read (C11). Record tip reads and registry reads per pass on the fixture fleet with the counting IO. The hook:
  the new file carries a `CCRC_PERF=1` Stop case on a `.child` and a plain row (no existing case measures Stop, M4),
  run against the merge base's hook (its blob, written to the temp root) and this branch's: no new fork. The grammar's
  cost on the turn budget: the fixture's longest heredoc form under the `tt_budget` bound.
- [ ] **The note**, `docs/superpowers/programs/overlord/collab-produced-clock.md`: X2's table, X6's two writers and the
  `none` word, each departure by number, the cost numbers, what shadow measures (§9: would-ring lines a day, lead time,
  false-ring lines) with its two denominators, runs with a measured produced start and child turns with unmeasured
  counts, so a week with no false ring is not a vacuous pass (C8), and one line on harness dependence: **none added**.
- [ ] Run each touched suite whole through `ccrc test --`, plus `typecheck-tests`, the single-definition area files,
  `anchors`, `growth-check`, `ci-ledger-guard.test.ts` (M4), `deviation-refs` and the census suites the store and lane
  rows touch.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). Clean: push once. Not clean:
  stop and mail the file list. The draft PR stays a draft. Read the exact tip's run and its job logs (GraphQL when REST
  answers 403) and code scanning, then send `wave-done`.

---

## Open questions, each with my recommendation (rulings folded in)

| # | Question | Recommendation |
|---|---|---|
| Q1 | **A turn whose start is not in the tail.** §6.5 A says it restarts nothing, because its count is unmeasured. That rings a worker whose one long turn did real work. | Restart on it (`producedAt = $at`), and on a `toolsCut` turn: only a **measured** plumbing-only or text-only turn, or the turn-end wave's `nothing` Stop (no turn ran), leaves the start where it was. This keeps G's safe direction. D-9384. |
| Q2 | **The tip's first sighting.** The lane cannot tell a tip the worker made before the first read from the base it started on. | The first sighting counts as produced at that read, once per run. A run in flight when the row ships restarts once. D-9386. |
| Q3 | **Where the tip's time lives.** A `run_events` observation would need no migration, but every reader of `run_events` (notices, `casesDue`, the run's last move) would have to skip it. | A table of its own, one row per run, one writer, one reader, in the migration that seeds the lane row anyway. D-9387. |
| Q4 | **`producedAt` across a session change.** The marker carries most fields only for the same session. | Carry it for any `v:1` line of the registry row: a renewal, a resume or a `/clear` keeps the last work time, and a new dispatch's `dispatchedAt` passes it anyway. D-9388. |
| Q5 | **A StopFailure.** | It sets `producedAt`: the turn may have done work before the provider failed, and the provider ladder has its own hold. D-9389. |
| Q6 | **TypeScript parity for the grammar.** §9 asks the grammar's cases to run against the jq and the TypeScript. | Only the jq implements the grammar; the server reads counts and never parses a command. The fixture runs against the jq alone. D-9390. |
| Q7 | **What else moves live.** §6.1 says inbound mail no longer restarts "the clock". | **Ruled (C6):** live moves r1's due time and the start its body names only. The timer hold keeps today's start; the delegates hold, the proofs, r2 and r3 keep today's inputs, so arming the row cannot hide a rung that fires today. D-9391. |
| Q8 | **What the false-ring line counts.** §9 arms the row on "no false rings in a week of runs". | A false ring is a would-ring line followed by the worker producing before today's r1 was sent: the new clock would have rung a worker that was not stuck. One line per episode, so the week's count is the feed's, read beside Task 8's two denominators. |
| Q9 | **An interrupted turn.** No spec section names it. | It restarts the clock at the view's `stopAt` (the moment the interrupt was seen): the turn may have done work, and the marker never got a Stop. The hook cannot see the interrupt's moment, so from fix round 1 the next prompt's start sets `producedAt`; that prompt is usually a delivered mail nudge, so inbound mail restarts the clock here, once. Within one session, an interrupt restarts the clock at most once, in the safe direction; across a restart or a clear the start can fall back. D-9385 (M1; review 5134 F3, F5). |

## Deviations found

Issued by the allocator on 2026-12-05 for this plan's departures; each is defined here, in the act that took it.

- **D-9384** — `unmeasured-turn-restarts-the-clock` (Q1): §6.5 A says a turn whose start is not in the tail restarts
  nothing. Here every turn whose tool count is not measured (start not in the tail, a cut read, a key-last Stop with no
  counts, except the turn-end wave's `nothing` Stop, where no turn ran) sets `producedAt`; only a measured plumbing-only
  or text-only turn, or that `nothing` Stop, leaves it. The safe direction.
- **D-9385** — `interrupted-turn-restarts-the-clock` (Q9, M1): an interrupted turn restarts the produced clock at the
  view's `stopAt`, a term no spec section names. From fix round 1 (review 5125 F3) the hook also sets `producedAt` to the
  next prompt's start when its `working` line replaces a same-session `working` line, because it cannot see the
  interrupt's own moment. That prompt is usually a delivered mail nudge, so here inbound mail restarts the clock, against
  §6.1's "inbound mail no longer restarts the clock", once per interrupt (review 5134 F5). What holds is this: within one
  session, an interrupt restarts the clock at most once, in the safe direction (a later first check; a nudge's turn ends
  with a Stop that writes `done`, so the next nudge sets nothing, and the reset cannot mask silence). Across a restart (a
  restart line over the interrupted turn carries the older value) or a clear (a new session), the start can fall back,
  giving an earlier first check, as today's clock does there (review 5134 F3).
- **D-9386** — `first-tip-sighting-counts` (Q2): the first read of a run's branch tip counts as produced at that read, once
  per run.
- **D-9387** — `tip-seen-is-its-own-table` (Q3): the tip's last-moved time is `run_tip_seen`, a table with one writer and
  one reader, not a `run_events` observation.
- **D-9388** — `produced-at-carries-across-sessions` (Q4): `producedAt` is carried from any `v:1` line of the registry
  row, whatever its session id, unlike the marker's session-scoped fields.
- **D-9389** — `failed-turn-restarts-the-clock` (Q5): a StopFailure sets `producedAt`.
- **D-9390** — `plumbing-grammar-jq-only` (Q6): §9's TypeScript parity is not built; the grammar exists only in
  `transcript.jq` and its fixture runs against the jq alone.
- **D-9391** — `produced-clock-moves-r1-only` (Q7, the C6 ruling): live moves r1's due time and r1's named start only; the
  timer hold keeps today's start, and every other rung, hold and cap keeps today's inputs.
- **D-9392** — `x2-forms-settled-as-table`: the grammar's open forms are settled as Task 1's table: a heredoc (one per
  call, its body after the opener's line) and a here-string by their body, a `printf`/`echo` feeder, one level of an
  assignment's whole-value substitution judged with the command's client variables; a single `&`, an unquoted `#` and
  every other substitution stay work.
- **D-9461** — `spec-9-test-means-departed` (review 5125 F16, issued with fix round 1, call 3705): three of §9's test
  means are replaced. The mutation rows are made by hand (each mutant applied with the Edit tool, seen red, reverted),
  because `mutation-run.py` mutates Python only; the hook tests run in fixture HOMEs made by `mkTmp`, as
  `session-hook-collab-g.test.ts` does, not by `makeCcdHarness`, because they drive the hook script and no `ccd` verb; and
  the cost is measured by this plan's own perf case (the hook and the grammar, base against branch), not by the hook cost
  suite. The one surviving grammar mutant (the assignment rule recursing past one level) is equivalent: no row can kill it
  (Task 1's mutation table).
- **D-9465** — `r1-floors-the-produced-start` (review 5125 F2, call 3705; issued with fix round 2, call 3724): spec 6.1
  restarts the produced clock only on output, and a stall-check reply does not restart it. Here the produced start is also
  floored at the newest quiet r1 the watch has done on the run's stall subject: a live row, or a shadow row only while
  that rung's delivery is still shadow (`rungDoneAt`, D-3572; fix round 2, review 5134 F6). So a check answered only by
  a `re stall-check:` working reply is followed by the next r1 one back-off after that check, as today's clock does from
  the reply. The floor is no production and restarts nothing a later check would not; as a false-ring start it can
  overcount, as `producedFalseRing` records (review 5146 F1).
