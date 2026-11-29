# Overlord W2, act rows A, second part (run 4297, wave 280)

The task note of act rows A's second pull request: the operation key. Plan:
`docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md`, Tasks A4 and A5, Table 3, §5, the rulings F4 and F8 and
questions 4 to 7; part one's note `docs/superpowers/programs/overlord/w2-act-rows-a1.md`. No deviation number was issued; every
departure is named by slug below, for the coordinator to fold into the ledger. This pull request edits no plan or ledger; it edits
the spec (Table 11.6's two rows and the key's place in §11.2) on a commit of its own that carries the ledger trailer.

**The programme's design rule.** The key is minted and retried by the product's own door process and looked up by the server's
gate; the server does not care who minted it, so any client that sends the header gets the same answer.

## 1. Step 0: what `main` held, measured against the plan

Measured on `main` at `ec0c856580`; the coordinator answered the status mail (yes to every proposal below).

| The plan says | `main` holds | What this part did |
|---|---|---|
| `actByOpKey` answers the hit with its door and call hash | It answers the act's projection only | A reader beside it, `actOpKeyHit`, by packet to part three's worker (yes) |
| The witness checks table gains the consuming key in part one's migration | No key column (an always-NULL `witnessKey` only) | One migration, entry 141 on this tree (139 before the second merge, 140 before the landing merge): `continuity_witness_checks.opKey` (§6) |
| A malformed header refuses `bad-request` before the gate | No stage refuses a header before the gate | An arm of the pure key verdict, at step 7k (the coordinator's default) |
| "A read is no-act" | Some fenced reads are catalogue acts of kind `read` with `write` set | One derived rule (§3), no hand list |
| A first call "refused at steps 8 to 11", then retried, meets a used witness | The runner spends the witness only after every step passes and the counter advances; a refusal at 8, 9 or 10 records no witness | The arm is built for the sequences that do reach it (§4), departure `retried-witness-arises-after-the-spend` |
| `GateFacts.opKey`, `GateVerdict`'s replay, `GateRun`'s replay | None of them | Added; `GateFacts.opKey` is optional (absent reads `no-act`), so no existing caller or test literal changed |

## 2. The rules above the plan

1. **No production caller of the act writers.** The writers' census (`overlord-act-writers.test.ts`) passes untouched. In
   production no row exists, so every lookup reads `none`. The hit, reused and taken arms are proved through the runner in
   `overlord-op-key.test.ts`, whose rows are written by the one writer through a journal double from the test file.
2. **No answer changes for a caller that sends no key.** The first commit is the no-header walk
   (`overlord-op-key-no-header.test.ts`): every Overlord door row, five situations each (pass, a retry after a pass with the
   counter one above, a fork, no witness, another session), through the real runner over real fence and witness stores, pinned on
   `main` (18 of 18) and green at the tip with no change of its own. An absent header reads `none` with no store read, so even an
   unreadable store cannot change such a caller's answer (a case binds a lookup that throws). The new answers are a malformed key
   (400) and an unread lookup (502), at act doors only.
3. **A replay runs the counter step and never spends a witness; a stale generation refuses at its own step whatever the key
   reads; the call hash covers door, path parameters and body.** All three are cases through the runner; the witness port is not
   even read when the key decides the call.
4. **The key is never logged, never in a refusal's detail, a thrown value or a test title.** The lookup's throw reads as a fixed
   `unmeasured` text (a case throws an error carrying the key and checks the body); no detail names it; the door process logs fixed
   lines only (a case collects every log line). The door process mints one per write tool call, retries once on the client's
   exit 3 only, never on a refusal, and every other child's environment drops the variable (§5).
5. **Everything counted moves here** (§7).
6. **Part one's settle-line duty** (ticket `act-rows-settle-line-other-transitions`): left to part three, as the coordinator ruled.

## 3. The derived no-act rule

`overlordOpKey.ts#opKeyLooked`: a door looks its key up when it is a write (the fence proves the generation the key is scoped to)
and its row names an act kind whose catalogue row is not of verb class `view`. On today's table that is exactly `notes-write`,
`handover`, `probe-answer`, `link-team` and `acknowledge`; the three timer rows (no act kind) and every door whose act is `read`
(the card, its recording page, the inbox, the messages, the board, the sequence, the history and the two reads) read `no-act` and
ignore any key they are sent, malformed included. `read` is the only catalogue kind of class `view`. Pinned by a case over every
door row and by mutants D1 to D3.

## 4. The retried witness: which call sequences reach it

Measured on `main`: the runner advances the counter, then spends the witness, only when every step of the order has passed. So a
used witness under the call's own key arises only after the spend:

- a write that passed the gate (witness spent under key K), whose answer was lost, retried by the door process with K, the same
  witness key and the counter one above; in W2 no door writes an act row, so the lookup of K reads `none` and the retry meets the
  witness it spent: `retried`;
- a write that passed the gate and was then refused by its door's own checks (step 11), whose answer was lost, retried the same way.

A refusal at steps 8, 9 or 10, or by the counter's compare-and-set, spends nothing, so its retry finds the witness unspent and is
witnessed: the plan's "refused at steps 8 to 11" scenario does not reach the arm for 8 to 10 (departure
`retried-witness-arises-after-the-spend`). The first `retried` check under a key is not counted toward the unwitnessed latch; a
second under the same key is (F17), and a used witness under another key, or for a call with no key, reads `used` as before.
Since fix round 2 the own-key spend is decided before any other witness of the key is weighed (departure
`retry-prefers-its-own-spent-witness`, known limit 1).

## 5. What was built

- **L0, `shared/continuity-door.ts`:** `OP_KEY_HEADER` (`x-ccrc-op-key`) and `OP_KEY_SHAPE` (32 lowercase hex).
- **L1, `server/src/coord/overlordOpKey.ts` (new):** `OpKeyRead`, `OpKeyFact`, `opKeyLooked`, `opCallSha256` (RFC 8785 text of
  the door's row key, the route's path parameters copied to a plain object, and the parsed body or `null`, through
  `canonical.ts`), `opKeyVerdict` (Table 3, first match), `heldKeyAnswer` (F8: `op-key-taken` is the replay, `natural-key-taken`
  refuses `act-key-taken` naming the holder).
- **L1, `overlordGate.ts` (packet, yes):** step 7k after step 7 and before 7a; `GateFacts.opKey` (optional), `GateVerdict`'s
  `replay`, `GateWord` gains `op-key-reused` and `bad-request`, `GateStep` gains `7k`, the witness reasons gain `retried`, the fact
  arms gain `no-act`.
- **L4, `overlordGateRun.ts`:** the `opKey` port (`OpKeyLookup`, stated default `NOT_WIRED_OP_KEY`: a presented key reads
  `unmeasured`), read at `@op-key-slot` only at a door that looks it up; the shape check; the call hash; the replay (the counter's
  compare-and-set, then `{ ok: true, replayed: true, act }`, no witness); `GateRun`'s `replay`; the call's well-formed key handed to
  the witness port and recorded on the check row.
- **L4, `overlordCeilingWiring.ts`:** `opKeyPort`, the act store's `actOpKeyHit` composed into the port; bound in `server.ts`
  (packet, yes) beside the count.
- **L3, the act store (packet, yes):** `actOpKeyHit`.
- **The witness:** `hookReports.ts` (packet, yes) `witnessVerdict`'s optional `opKey` and `usedUnder` inputs and the `retried` arm;
  `uncountedRetries`, the pure first-retry helper. `hookReportStore.ts`: `recordWitnessCheck` writes the key; `witnessesSpentUnder`;
  `unwitnessedCountedSince` (the latch's count: `unwitnessedSince`'s SQL kept, less `uncountedRetries`). `witnessPorts.ts`: the
  retried read only for a keyed call whose witnesses include a used one, and the latch on the counted figure.
- **The act doors' handlers:** the five stop on `replay` as on `refused` (continuity routes by packet, yes; the linking and inbox
  routes mine). `overlord-gate-census.test.ts` now requires that form at every door the derived rule names, with a control.
- **The refusal words (packet, yes):** `op-key-reused` and `act-key-taken`, both 409, in `OVERLORD_REFUSALS`, the refusal table's
  W2 group, and the spec's Table 11.6, with the key's place in §11.2's order and under "After the gates".
- **The client (packet, yes for `ccd/ccrc-api`):** `CCRC_OP_KEY` copied and unset at the top as the fence's variables are; the
  header added to curl's stdin config only for a non-GET method and a well-formed value.
- **The door process, `ccd/door-process.mjs`:** a fresh key per write tool call (a row of class `operate`; a `view` row gets
  none), handed to that call's child only; `childEnv` drops the variable for every other child; one retry after one second on the
  child's exit 3 only, with the same op key and witness key and the counter one above when fenced; any answer is final.

## 6. The migration's slot

Entry 141 on this tree. Main at `ec0c856580` and at `4566d9819c` held 138; #3709 (the box frames alarm) then landed its own entry
139, so main at `a67a0f3ab7` held 139 and this entry moved to 140 in the second merge below. The act journal (#3700) then landed
its entry 140, so main at `64fdbe6e92` holds 140 and this entry moved to 141 in the landing merge, with every pin and both undo
lists: `coord-db` twice (the version and the length to 141, the entry named as `MIGRATIONS[140]`), the run-close undo comment
(undo 141, 140 and 139, replay 54 through 141), and the limit samples undo list (fifteen undone, sixteen replayed, its figure to
`COORD_SCHEMA_VERSION - 16`, the `opKey` drop and the act journal's two drops kept). **The number may change once more:** the
list is positional (`COORD_SCHEMA_VERSION` is `MIGRATIONS.length`), and the W2 follow-up (#3768) builds on 141 too, so if it
lands first this entry moves to 142 in one more small merge, on the coordinator's word.

**The merges.** The probe before the first push conflicted in one file, the floors list's import and spread
(`server/test/sim/mutation-floors.test.ts`), where main had added the relay sets beside this change's operation key sets. On the
coordinator's go, one `git merge` of main at `4566d9819c` kept both sides' lines and dropped nothing. Before the push, on the
coordinator's second word, one more `git merge` of main at `a67a0f3ab7` took #3709's migration 139: the schema's list and the three
pin files conflicted on the same slot, resolved by keeping 139 as main's and adding this entry as 140. A third merge, of main at
`b7380fcb70`, was clean (§11). The landing merge, of main at `64fdbe6e92` on the coordinator's landing GO, conflicted in the same
four files on slot 140, resolved by keeping 140 as main's (the act journal's two tables, its undo drops kept in both lists) and
adding this entry as 141. Every count below is re-derived on the merged tree.

## 7. Counts, before and after

| What | `main` | This tip |
|---|---|---|
| Settings census, per-run rows (`CCRC_OP_KEY`, packet, yes) | 9 | 10 |
| Header constants in `shared/continuity-door.ts`, held equal to the client's by `door-tools-argv.test.ts` | 4 | 5 |
| The door program's digest pin (`__CCD_DOOR_SHA256`) | `stamp-at-install` | unchanged: rendered at install by `ccd/ccd-entry-install.py` from the installed bytes (`REDACT_PINS`), so no committed digest moves |
| Shell lint findings of `ccd/ccrc-api` (`-S warning`, the ratchet's arguments), baseline 0 | 0 | 0 |
| Mutation floors (`mutation-floors.json`, packet, yes) | 461 keys at `ec0c856580`; 494 at `64fdbe6e92` | 499 on the merged tree: main's 494 and this change's five, all five at 1; no floor lowered |
| Coordination database migrations | 138 at `ec0c856580`; 140 at `64fdbe6e92` | 141 |
| Spec Table 11.6 rows (new: `op-key-reused` and `act-key-taken`; `bad-request` existed already and gains no row) | 98 | 100 |
| The refusal table's W2 group (the same two words) | 12 words | 14 |
| The gate's words (`GateWord`: `op-key-reused` and `bad-request` join it) | 15 | 17 |
| Growth against the merge base `64fdbe6e92`: `schema.ts` +18 −0 (3 of code), `server.ts` +3 −1 (2 of code), `store.ts` and `shared/api.ts` 0 | | `growth-check.test.ts` green |

## 8. Mutation rows

| Decider | Before | After |
|---|---|---|
| `server/src/coord/overlordOpKey.ts#opKeyVerdict` | new | 7 of 7 (K1 a hit always replays; K2 the door not compared; K3 the hash not compared; K4 an unread lookup goes on; K5 a malformed key goes on; K6 no row refuses; K7 a no-act door looks up) |
| `server/src/coord/overlordOpKey.ts#opKeyLooked` | new | 3 of 3 |
| `server/src/coord/overlordOpKey.ts#heldKeyAnswer` | new | 2 of 2 |
| `server/src/coord/overlordOpKey.ts#opCallSha256` | new | 5 of 5 (S1 the hash without the path parameters; S2 without the door; S3 without the body; S4 a call outside the domain hashed; S5 the router's parameters object hashed as it is) |
| `server/src/continuity/hookReports.ts#uncountedRetries` | new | 5 of 5 (R1 every retry uncounted; R2 a keyless row uncounted; R3, R4 the window; R5 a first outside the window freeing a later one) |
| `server/src/continuity/hookReports.ts#witnessVerdict` | 15 of 15 | 20 of 20 since fix round 2: W11 and W14 re-anchored on the moved text; **W16 the own-key check removed** (a retry takes another unspent witness, or reads used); W17 a keyless call matching a keyless spend; W18 the own-key check held to the window (a retry past it reads stale); W19 any key matching; W20 a key named for an unspent witness read as a spend |
| `server/src/coord/overlordGate.ts#overlordGate` | 26 of 26 | 30 of 30 with Table 3's cases in gates B's set: O-27 the fact ignored; O-28 a replay read as a pass; O-29 a 7k refusal labelled 7; O-30 the lookup before step 7 |

The plan's hand mutants, each red through a case: the lookup before the generation step (O-30, and the stale-generation case);
a replay spending the witness (the row 4 case reads the witness port's calls and the checks); the hash without path parameters
(S1, and row 5's `:id` case); the scope without the generation (the earlier-generation case: the composed port reads by
`opGenerationId`); a key reused across calls, a retry on a refusal, and the variable left in another child's environment (the door
process suite, each by an edit reverted at once); a retried witness counted the first time (W16, R1, and the latch case).

Review 4336's mutant, **the key handed to the witness at act doors only** (`presentedOpKey` set only where `opKeyLooked(door)`),
survived the first round's suites; fix round 1 kills it through the op key suite's case "at timer-set, a no-act door, a retry
under the same key also reads retried": under the mutant the retry reads `used` and is counted, and its check stores no key.

## 9. Departures, by slug

- **`retried-witness-arises-after-the-spend`**: §4.
- **`op-key-refused-at-7k`**: question 6 refuses a malformed key "before the gate"; it is refused at the gate's own step 7k, as an
  arm of the pure verdict (the coordinator's default), so a stale generation still refuses first.
- **`no-act-by-the-catalogues-verb-class`**: the plan's "the reads read `no-act`" is the derived rule of §3.
- **`witness-gets-the-key-at-every-fenced-write`**: the witness port is handed the call's well-formed key at every fenced write,
  a no-act door's included (the timer doors), so a transport retry of a timer write reads `retried` too and is not counted the
  first time; the lookup itself still ignores the key there. Pinned since fix round 1 by the keyed `timer-set` case (§8).
- **`retry-prefers-its-own-spent-witness`** (fix round 2, review 4347 F1 and A1): the plan's retried arm reads `retried` only when
  no unspent witness stands. The build decides it first: a call whose operation key has already spent a witness of the call's
  key reads `retried`, whatever unspent witness of the key stands and whatever the window or the generation start say of the spent
  one. The plan's form let a retry pass on another call's unspent witness with the same input and apply the act twice (known limit
  1), and let a retry past the window read `stale`, whose row says retry. Both are reachable in the verdict as built, and each has
  a case and a mutant (W16, W18).
- **`first-retry-keyed-on-the-op-key`**: plan question 4 (F17) says a retry is "not counted the first time" of its witness; the
  build leaves out the first `retried` check of each **operation key** (`uncountedRetries`). The two agree on every sequence the
  door process makes, because it sends one witness key per operation key, for the first send and its one retry. The operation key
  is chosen because an `unwitnessed` check row carries no witness id, so the key is the only identity that row has; and the
  difference falls the safe way: a client that presents one spent witness under fresh operation keys reads `used` on each, and
  every one is counted.
- **`gate-facts-op-key-optional`**: `GateFacts.opKey` is optional (absent reads `no-act`) where the plan makes it required, so no
  existing caller or test literal changed.
- **`replay-before-steps-8-to-10`**: a replay returns at step 7k, before the card, the generation state and the rung and ceiling
  steps, as Table 3 places it; a case pins that an unread card does not stop it.
- **`op-key-hit-reader-beside-the-old`**: `actOpKeyHit` answers the stored door and hash beside `actByOpKey`, which stays as it is.
- **`latch-count-in-the-store`**: the count less the first retries is composed in the store (`unwitnessedCountedSince`) over the L1
  helper, so the port's latch reads one figure.

## 10. Known limits

1. **In W2 a door-process retry of a write that passed and lost its answer is refused**, within the witnesses' 24 hour keep (the coordinator's point 1). No door writes
   an act row, so at the five act doors the retry's lookup reads `none` (the two timer doors look no key up at all), and the retry
   meets the witness its own first send spent: the caller sees `409 unwitnessed` with the detail `no matching hook report:
   retried`, though the first try may have succeeded. The first such refusal is not counted toward the unwitnessed latch. The
   doors: every write door the door process sends with a key and retries, `notes-write`, `handover`, `probe-answer`, `link-team`,
   `acknowledge`, `timer-set` and `timer-cancel`. The replay that would answer it arrives when the doors write act rows.

   **What holds since fix round 2** (review 4347, F1; departure `retry-prefers-its-own-spent-witness`): the transport retry never
   applies the act a second time. Two calls with the same input share one witness key (the call's digest), so before fix round 2
   a retry could pass on ANOTHER call's unspent witness: call A refused at step 8, 9 or 10 leaves its witness unspent, call B with
   the same input passes under a fresh key and loses its answer, and B's retry took A's witness and ran the act again. The
   verdict now reads `retried` whenever a witness of the call's key was already spent under the call's own operation key,
   whatever other unspent witness of the key stands, and before the window or the generation start class it. Only a call whose
   own key has spent nothing (a first send) may take an unspent witness, and a caller with no key reads as before. What this
   does not cover: a caller other than the door process that reuses one key across calls with different inputs (another
   witness key) is not refused until the doors write act rows and step 7k's reuse arm can see the first call. Its cases: `overlord-op-key.test.ts`, "the retried witness, with the real witness store", at
   `acknowledge`, at `timer-set`, and the refused-then-passed sequence; and the witness verdict's shared oracle.

   **What can be done twice** (review 4336, A1): an Overlord that meets this refusal and makes the act again as a new call carries
   a new key and a new witness, so that call passes. At `timer-set` it makes a second timer (the door does not dedupe), and at a
   `notes-write` of a new note it writes a second note; the other doors are idempotent on a repeat or refuse it, as the review's
   refuters traced. So the skill's refusal row and spec Table 11.6's `unwitnessed` row give `retried` its own sentence: the first
   send may have been applied and its answer lost, so read what the act would have changed before acting again, and never redo it
   blind.
2. **The whole test project's type check** is killed by the test slice's memory cap on this box (exit 137), as part one measured;
   it was run narrowed to 81 test files, clean, and the server's own type check ran whole, clean. The 81 were counted by a text
   search of `server/test` (less `test/types/`) for an import specifier naming one of nine changed source modules
   (`overlordGate`, `overlordGateRun`, `hookReports`, `hookReportStore`, `witnessPorts`, `shared/refusal`, `continuity-door`,
   `overlordActsStore`, `overlordCeilingWiring`). That set is narrower than every test that imports a changed module: it left out
   the new module, the changed test helpers (the sim sets) and their importers; review 4336 counted 372 test files importing a
   changed file directly. The pull request's whole test type check (`typecheck-tests`) is the measure that covers them, green on
   both pushes. The agent's and the console's type checks are left to the pull request's run (no installed dependencies here); neither
   keeps an exhaustive map over the refusal words (the console's one map is `Partial`).
3. **The shell lint ratchet suite** is killed on the test box (exit 143) both times it ran; its one input this change moves,
   `ccd/ccrc-api`, was measured directly with the ratchet's own arguments: 0 findings before and after.
4. **The mutation floors suite** answers 473 of 475 here before the merge, and 483 of 485 on the merged tree; the two reds are the console's mood sets, which cannot load `@ccrc/ui`
   in the test box's checkout (an environment gap; this change touches neither).
5. **A call outside the canonical encoder's domain** (an unsafe integer, a lone surrogate in its body) with a well-formed key reads
   as an unmeasured lookup (502): its hash cannot be made, and a call with no key is untouched by this.
6. **A lost refusal at step 7a counts twice** (review 4336, M1). A write whose first send was refused `unwitnessed` at step 7a (the
   hook late, reason `none`) and whose refusal answer was lost is retried by the door process with the same keys; while the hook
   is still late the retry is refused at 7a again, and both refusals count toward the unwitnessed latch (three trip it): the
   direction is an overcount, never an undercount, because only `retried` checks are left
   out of the count and the key stored on every unwitnessed check is read by nothing else. No exemption is built (the coordinator's
   ruling): the arm is held to the sequences past the spend, as plan question 4 limits it.
7. **A read sent as a POST would carry a key** (review 4336, M6). The client sends the key on any request that is not a GET, and a
   few reads are POSTs (the history read, so its search words ride the body). That is harmless: the door process mints a key for
   its write (`operate`) rows only and drops the variable from every other child, and an unfenced read door never reads the
   header (review 4347, A2: a fenced no-act write, a timer door, does hand the key to the witness, as the departure
   `witness-gets-the-key-at-every-fenced-write` says). The client's comment now says so.

## 11. Process

- One edit of `server/test/door-process.test.ts` (the stub client's log fields and its exit-code sequence) was made by the
  implementing subagent with an inline script rather than the Edit tool, against the brief's first sentence. It is in the file as
  committed and was read in the diff.
- Two scratch type-check configurations were written outside the work tree with a shell redirect.
- Two hook refusals, each redone once in plain words: a search whose pattern was the bare word for the environment (read with the
  Read tool instead), and a `diff` of relative paths after a `cd` (redone with absolute paths).
- The first fast run (at `6eef0a5814`) was red on two pinned lists of the gate's words that this change had not re-derived: the
  Overlord skill's starting reference had no `op-key-reused` row in its refusal table, which a check holds to the spec's gate
  order, and the inbox deciders' count of the gate's words still read fifteen (now seventeen). Neither was in the file-by-file
  set: the skill check reads the spec as text and imports no changed module, and the inbox deciders import the gate's word list
  from a sim set this change did edit (`overlordInboxSets.ts`), an importer of a changed test helper that the set did not follow
  (review 4336, M8). Both are fixed in the second push, on the coordinator's go. The sweep of the server tests and the skill
  references for the gate's word list and step 7k said "no other such list"; that was wrong (review 4336, M7): the gate run
  suite's scan that the runner spells no gate word as a literal kept a hand list of 11 of the 17 words. Fix round 1 derives it from
  `GATE_WORD_LIST`, less two words the runner spells as other things (`unmeasured`, every read port's fact kind, and
  `registry-unmeasurable`, the identity port's error word), each named.
- Fix round 1 (review 4336): the `retried` sentence in the skill's `unwitnessed` row and in spec Table 11.6 (A1); the keyed
  `timer-set` case (R1); known limits 1, 6 and 7; the departure `first-retry-keyed-on-the-op-key`; the client's comment; and the
  counts above. The spec row and the client's comment are in files another piece holds: they went to their holder as one exact
  packet of two diffs, answered yes, and were applied byte for byte.
- Fix round 2 (review 4347): the witness verdict decides the own-key spend first (F1 and A1, departure
  `retry-prefers-its-own-spent-witness`), with its cases written red first (three cases failed on the old verdict: the retried-decided-first case, the review's sequence and the stale-ordering case; the keyless and fresh-key assertions inside the sequence's case already passed on it and pin what must not change) and W16 to W20; known
  limits 1, 6 and 7 reworded; the client's comment in the review's wording (A2); the gate run test's comment. `hookReports.ts` and
  the client are held by other pieces: each went to its holder as an exact packet, answered yes, and was applied byte for byte.
- Fix round 2's fast run was red on the operation key suite alone, though the probe was clean: main's #3759 made the act writer
  take only an allow the may-act decider minted (`allow-forged` otherwise) and changed the write's type, and the suite's fixture
  built its allow by hand. On the coordinator's word, a third `git merge` of main at `b7380fcb70` (clean; main still ends at
  migration 139, so this entry stays 140), then the fixture mints a fresh allow per write through the act cases' `allowFor`, as
  the act store suite does; its racing test door uses the same fixture. No assertion changed.
- Landing merge (review 4352 accepted the PR; the coordinator's landing GO after #3700 merged): one `git merge` of main at
  `64fdbe6e92`. It conflicted on slot 140 in the schema, `coord-db` and both undo lists, and this entry moved to 141 (§6); the
  GO named 142, for the W2 follow-up (#3768) ahead in the line, but the list is positional and #3768 had not landed, so 141 is
  the only slot this tree can hold, put to the coordinator before the push. The note's floor count and growth base, stale since
  the earlier merges (review 4352, F1), are re-derived on the merged tree.

## Corrected on the programme's ledger PR after review 4352 (2026-11-29)

The third review (round 3, narrow, last, at ee60153de6) accepted the pull request (call 2274). These wording points are
corrected here:

- F4: the "red first" claim of fix round 2 now names the three cases that failed on the old verdict, and says the keyless and
  fresh-key assertions beside them already passed and pin what must not change.
- Note beside F3: known limit 1 now says the refusal holds within the witnesses' 24 hour keep.
