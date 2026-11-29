# W2 act journal, PR A: task note

The task note of plan [`w2-act-journal.md`](../../plans/2026-11-16-overlord-w2/w2-act-journal.md), PR A (Tasks A1 to A4): the act
journal's grammar, its fold and its census rows; the writer, its head row, the torn-tail heal and the snapshot pin; the daily
signed head, its table, its lane, the digest line, the head read and the console's line; and one doctor check over both Overlord
journals. The coordinator folds this note into the programme ledger; this pull request edits no plan, spec or ledger. No
deviation number was issued: every departure is named by slug (§4).

The work ran in three stages, by the coordinator's brief and its calls 2007 and 2023: stage 1 on `main` alone (Task A1, Task A4
and Task A3's pure parts); a middle stage, still on `main` (the guard's second argument, Task A2's writer against an interim copy
of the act store's port, the rest of Task A3, the migration); and the last stage after act rows A's first pull request (#3664)
landed: one merge of `main`, the interim block replaced by imports, and the push. Everything before the last stage was committed
locally and pushed with it.

## 1. Step 0: what `main` held, measured against the plan

The plan is a snapshot of 2026-11-16 (`main` at `b779a9c20`). The first two stages measured `main` at `ac09ad60da`; the last stage
re-measured each row at `1a2471681e` (#3664 merged), and only the first and the `MIGRATIONS` rows moved:

| The plan says | `main` holds | What this PR did |
|---|---|---|
| The record type and the port are act rows A's (`ActJournalRecord`, `ActJournalPort`) | Not on `main` before the last stage: #3664's (`server/src/coord/overlordActs.ts`, `overlordActsStore.ts`), with the act states, the natural key's target kinds and the target list's kinds in its own L0 file (`shared/overlordActs.ts`) | The first stages wrote against one typed interim block in `overlordActRecords.ts` (the type, its three word lists and the port with its answer; call 2007, Q2; call 2023). The port's ok answer carries a sequence number, as the plan declares (#3664's fix round, the coordinator's 41354). Last stage: the block is gone. The record type, its body and natural key come from `overlordActs.ts`, the three lists and the target reference from `shared/overlordActs.ts`, the port and its answer from `overlordActsStore.ts`; `OverlordActRecord` is an alias of `ActJournalRecord`; a single-definition area file (`act-record-one-shape.test.ts`) holds each name to its one home; the grammar file leaves the coordination handle list. #3664's two fix-round cases run against the real writer (§3) |
| The verified-head cache ships first, in the adapter (F16) | On `main` (`chainedJournalFile.ts`, `verifiedHeadHolds`) | Used as it is, and measured (Task A2 Step 1, Table 1a below) |
| `shared-user` is the isolation piece's word, not built | Built: `shared/isolation.ts` (`ISOLATION_WORDS`, `IsolationRead`), read through `deps.isolation` | The grammar's `isolation` field and the sign verdict read it |
| The shipped tree carries `server/dist/` beside `deploy/` (question 9, Task A4 Step 1) | Yes: `deploy/build-release.sh` stages `server/dist` with the tracked `deploy/` | The helper stays in `deploy/`, importing `../server/dist/server/src/` |
| `ApprovalSigner` has `signRuling` and `publicKeyPem` | As written; the signer is loaded lazily in the coordination routes | Gains `signActHead` (question 7); the lane loads the same key through the same module, once, on first use |
| `CCRC_DOCTOR_CHECKS` and the doctor's verdict helpers | As written; the array's lines are cited by number elsewhere | The check's name joins an existing array line, so no cited line moves |
| `MIGRATIONS` | 135 entries; 136 at the last stage (#3664's act rows) | One migration at the next free slot: 136 when written, 137 after the merge of `main`, 139 after the landing merge, 140 after the second landing merge (§2, point 6; §3) |
| `DigestAnswer` and the digest view | In `shared/api.ts`, which the brief keeps out of this PR | The digest's head line rides `DigestAnswer & DigestActHead`, declared in `shared/actJournalHead.ts` |

**The plan's measurement (Task A2 Step 1, question 10, F16; review 4247 S2).** One append (the writer's `appendInTx` inside a
transaction: the read, the coherence check over the head row, the line written and fsynced, the head row) and one head read (the
writer's `readVerified`, which the head-signing pass and the head read's `at` take), on a fixture directory whose act journal holds
10,000 or 100,000 settle records (about 813 bytes each: 8.1 MB and 81.5 MB) with a coherent head row. "No cache" is a fresh writer
over the file, so its read verifies every record; "cache" is a writer that has read the file once, so its read verifies only what
follows the held head (and still hashes the held prefix for the cache's key). Each figure is the median of five, in milliseconds,
run once through the fleet test wrapper on the loaded local box (the test box cannot see a scratch file), Node 24.22.1, on
2026-11-28; the bench was a scratch file and is not committed. The step gates nothing.

| Records | Append, no cache | Append, cache | Head read, no cache | Head read, cache |
|---|---|---|---|---|
| 10,000 | 612 | 127 | 502 | 7.4 |
| 100,000 | 5,656 | 1,064 | 4,296 | 350 |

*Table 1a. One act journal append and one head read, with and without the verified-head cache (median of five, ms).*

The cache takes a head read at 100,000 records from about 4.3 s to about 0.35 s, and an append from about 5.7 s to about 1.1 s; the
append keeps a cost the read does not (the fsync of the line and the head row's write), and both still grow with the file, because
the cache's key is the SHA-256 of the held prefix.

## 2. The coordinator's nine points

1. **One writer of the journal file and of each head row.** The file: `OverlordActJournal`, one instance, built once in
   `server/src/index.ts` (the callers census's `CHAINED_BINDERS` names its module, and `CUT_CALLS` its one heal). The head row:
   `overlordActJournal.ts#writeActHeadRow`, the append step's after the last record and before the caller's apply (act journal B
   adds Confirm's adopt). The signed heads: `overlordActHeadStore.ts#recordActHeadInTx`. Both are in `writers-map.test.ts`.
   **The order** is the authority journal's (`appendThenApply`): decide (the guard, then Table 7.6a over the file and the head row,
   then each settle's `from` against the fold), append and fsync every record, write the head row, run the caller's apply (the act
   row and its line), and the caller commits. **What a crash between them leaves:** one or two records past the head row and no act
   row, since the transaction never committed. No reader takes them for an act. A torn partial line is cut aside at the next boot
   (`healTornTail`, only behind a sound prefix whose last record is the head row). The complete records read `trailing` (or
   `ahead`) to boot coherence, which act journal B's boot arm refuses on and Confirm the restore heals by adopting the file's
   verified head (F3). A failure at or after the first append inside the call (a port that fails at open, write or fsync; a
   record past the first that finds the file moved; a throw from the apply) tells the guard `trailing` for the act journal at once.
   **The port's second `journal-append` arm** (the review of #3699): the writer appended, wrote the head row, ran the apply and
   answered ok, then the act store's read-back of its row failed, so the store answers `journal-append` itself and the door rolls
   back. The writer is never told, and implementing the port, it does not re-check or fence in that call: it cannot see a rollback
   that happens after it answered. The record stays in the file past the head row, which the rollback took back, with no act row.
   Two fences find it, both through Table 7.6a over the file and the head row: **the next append**'s own check before its first
   record, which refuses `authority-rolled-back` and tells the guard `trailing` for the act journal at once, so every later write
   is fenced; and **boot coherence** (`measure`), which reads `rolled-back` `trailing`, where act journal B's boot arm refuses and
   Confirm the restore adopts the file's head. Pinned by `overlord-act-journal-store.test.ts`'s case "the port's second
   journal-append arm", over the store's real read-back; skipping the first append's coherence check turns it red.
2. **Ids, words, hashes and times only.** The grammar admits only ids, counts, words of closed lists and hex; the one text a
   record holds is the actor's subject, as the row and the sequence line carry it (call 2007). No refusal the grammar or the writer
   throws or answers echoes a value: a kind or a key is named only when it is a kebab word, and the writer's details name verdict
   words and counts. Planted-marker cases: every string field of every kind, the kind and an unknown key's name refuse the marker
   without echoing it; a marker in an operator subject is in the record's actor field and nowhere else in its bytes; the doctor
   helper's lines and the doctor's lines never carry it, on a verified journal and on a broken one. The head holds a day, a sequence,
   a journal id and a digest; its digest line, its read and the lane's warn line hold those, a signature, a closed unsigned word and
   a verdict word.
3. **Three answers, never folded.** `actJournalHighest` answers `measured`, `absent` or `unmeasured`; the helper answers `absent`,
   `ok`, `torn-tail`, `malformed` or `unreadable` per journal and the doctor grades a missing build or an unreadable answer as
   unmeasured, never PASS; `digestAtSequence` answers a digest, `absent` or `unmeasured`; the head read answers 503 when its table
   cannot be read; the digest's `actHead` is a head, absent, or `unmeasured`; `headExtends` and the console's check answer
   `unmeasured` for an unreadable record or an input out of shape.
4. **The guard's failure call gains a second argument.** Characterised first, green on `main`'s code (`dc530f35e7`: today's
   `writerFailed(cause)` from every state as exact objects, and the restore latch's detail), then changed in a commit of its own
   (`78d1d9f03c`): `writerFailed(cause, journal?: 'acts')`, an optional `journal` on the guard's non-coherent states, and the gate's
   step 3 and the restore latch naming the act journal through `journalNameOf`. A call without it moves to exactly the state it
   always did.
5. **The head read is one new route**, `GET /api/overlord/act-head?at=<sequence>`, in `coord/overlordRoutes.ts`, session-gated,
   no box token, no step-up. Its census lines, derived on `main` at `ac09ad60da`: the auth gate's scanned routes 345 -> 346, its
   HTTP half 342 -> 343, the gated count 222 -> 223, the exempt count stays 120 (the suite and `gate.ts`'s docstring); the box-token
   census's `OVERLORD_OPERATOR_DOORS` gains it and its count 18 -> 19; the mask census lists it EXEMPT with its reason (slug
   `act-head-read-is-exempt`); `CLAUDE.md`'s sentence of session-gated Overlord reads names it. The gate's lines moved again
   with each landing merge (§3). As they stand after the third, of `main` at `33eb67a4ae` (overlaps B's ruling door landed first),
   the gate's census on the merged tree reads 349 scanned, 346 HTTP, 226 gated and 120 exempt, and the box-token count of the
   Overlord doors file stays 19. **What the answer holds:** the act journal's newest head and nothing else: a version, the head (a day, a
   sequence, the journal id, a hex digest, and a base64 signature or a closed unsigned word) or absent, the server key's PEM
   public half or null, and the asked sequence with its hex digest or a closed word. No session-written text and no other field
   rides that answer. The console checks the signature against the head and the key byte for byte, so a mask that rewrote any
   run of them would break that check. The mask census row's reason says the same.
6. **One coordination-database migration**, both tables, at slot 136 when written and **137 in the pushed tree** (after the merge
   of `main`, where #3664's act rows hold 136): `overlord_act_journal_head` and `overlord_act_heads`. Its pins: the coordination
   database's two version pins and their comments, and the two undo lists (the run-close switch's, and the limit samples store's,
   whose count was then `COORD_SCHEMA_VERSION - 12`). **This PR carries a migration.** The label queue (137) and request ids A
   (138) landed before it; the landing merge (§3) renumbered this entry to **139** and re-derived those pins. The box frames
   alarm (#3709) then took 139, and the second landing merge (§3) renumbered this entry to **140** and re-derived them again.
7. **The lane rides the lane schedule's table:** `actHeadSign` (hourly, `startsDue`, monotonic, `ACT_HEAD_SIGN_BEAT_MS` beside the
   digest's beat), run by the watcher's `sweepActHeadSign` beside `sweepDigest`; no timer of its own. With no act written (every box
   at merge) a pass reads today's row, finds no record, writes nothing and logs nothing; the head read answers `head: 'absent'`; the
   digest has no `actHead` field and draws no line. Pinned: the lane plan's `no-record` case, the lane pass's "no record writes
   nothing and logs nothing" case, the head read's "before any head" case and the digest line's "no field" case.
8. **The doctor file's growth:** +31 code lines by the repo's own counter (7513 to 7544, as review 4330 counted it three ways;
   an earlier count here said +30), within 40. Fix round 3 changes no line count there. The other growth-checked files: `schema.ts`
   +10, `server.ts` +4, `watch.ts` +5, `pwa/src/lib/api.ts` +3.
9. **The programme's design rule.** Everything here is the product's own: its journal file, its kernel, its server build's file
   adapter run by a Node helper, its doctor, its signing key, its lane table and its console. Nothing depends on a surface one agent
   harness has.

## 3. What was built

- **L1, `server/src/coord/overlordActRecords.ts` (Task A1).** `OVERLORD_ACTS_BASENAME`, `OVERLORD_ACTS_TORN_DIR`, the three
  record kinds, `OverlordActRecordError` and `OverlordActJsonError`, `OVERLORD_ACTS_FORMAT`, `actRecordEntry` (the grammar),
  `canonicalActRecord`, `actJournalFold`, `actJournalHighest` and `isOverlordActsKebab`.
- **L3, `server/src/coord/overlordActJournal.ts` (Task A2).** `overlordActsFileAt`, `OverlordActJournal` (`appendInTx` on Table 2,
  `readVerified`, `readHighest`, `readHeadRow`, `measure`, `healTornTail`), reusing `authorityCoherence` and `authorityTailHeal`
  (generic over the entry) rather than a second decider.
- **The guard** (`overlordAuthorityGuard.ts`, `overlordAuthorityJournal.ts`'s port, `overlordAuthorityCoherence.ts`): point 4.
- **Task A3.** `shared/actJournalHead.ts` (L0): `ACT_HEAD_DOMAIN`, `actHeadPreimage`, `isActHead`, `headExtends`, and the wire
  types `ActHeadReadWire`, `ActHeadRecorded`, `DigestActHead`. `overlordActHead.ts` (L1): `actHeadSignVerdict`, `actHeadLanePlan`,
  `digestAtSequence`. `overlordActHeadStore.ts` (L3): the signed heads' one writer and reads. `overlordActHeadLane.ts` (L4): the lane's
  pass and the head read's answer. `ApprovalSigner.signActHead`. The route, the lane row, the watcher's sweep, `deps.actHead`, the
  digest's field and the root's wiring. The console: `actHeadWords.ts` (L1, the line and the digest's line), `actHeadCheck.ts` (L1,
  the check over ports), `useActHead.ts` (L4, the ports bound to the API, `lib/storage.ts` and WebCrypto), `ActHeadLine.tsx` in the
  Overlord place beside the readiness part, and one line in the digest screen.
- **Task A4.** `deploy/overlord-journals-verify.mjs`; `_check_overlord-journals`; `HEALTHY_SKIPS` raised by one and
  `FLEET_BOX_CLASSES` gains its row, each measured.
- **Censuses.** The kinds census's fifth row; `isOverlordActsKebab` and `isActHeadKebab` in the kebab census; six mutant sets at
  floor 1; the callers census; the snapshot pin (the act journal's file, torn directory and stem in `NAMES`, planted in both
  fixtures); the writers map; the coordination handle list; the gate, box-token, mask and lane censuses (point 5, point 7). Every
  file another worker held was changed only after its holder answered yes to the exact diff (§6).
- **The last stage.** One merge of `main` at `1a2471681e` (conflicts in the schema, its three pin suites, the handle list and the
  writers map, each resolved keeping both sides whole, `main`'s first); the interim block replaced by imports (§1);
  `server/test/single-definition/act-record-one-shape.test.ts`; and `server/test/overlord-act-journal-store.test.ts`, which runs
  #3664's two fix-round cases (a fact changed between the append and the apply: the highest id for a write, the row's state for a
  settle) against the real writer over a real coordination database. Each answers `journal-append`; inside the caller's
  transaction only the apply's savepoint is undone (no act row, no act line, the head row still written); the guard is told
  `trailing` for the acts journal; and a door that rolls back, as the port's door contract says, takes the head row back while the
  record stays in the file. A third case passes the journal's highest act id, as the writer's caller does: a dropped row then moves
  no id, and a row raised above the journal's highest still throws. A fourth case pins the port's second `journal-append` arm
  (§2, point 1).
- **The fast run's fix round.** The first push's fast run went red on three breaks of this branch's own, in suites not run
  before that push: the Overlord doors census (the new read had no row in the door table: it gains an operator view row, as
  readiness and invariants have, with the census's pinned list and the rung characterization's list); the shell lint ratchet
  (the doctor file counted 40 findings against its 34: the check's local `words` read as the file's array of that name, renamed
  `journal_words`); and the model-advance doctor suite (`main`'s newer `model-release-lookup` stays the last function: the check
  moved, unchanged but for the rename, to just before `_check_overlord-mods`). The doctor file's change went to its holder first.
  The holder's pane took no mail, so the packet went to its run owner as well, which said yes to the exact diff. Before the
  second push, run here: the three doctor suites, the doors census and the rung characterization (189 cases, green), and the
  file's shell lint count with the ratchet's own arguments (34, its pin). The ratchet suite itself did not finish here: the test
  slice's memory cap killed shellcheck on another file (`ccd/ccrc`), so the fast run's ratchet leg is the measure of record.
- **Fix round 2 (review 4247, ruled at call 2162).** C1: the doctor's remedy names Confirm the restore for a broken authority
  journal only, and for a broken act journal says acts are refused until act journal B (§4 `act-fail-remedy-waits-for-b`, §8
  limit 7); `ccrc-doctor-overlord-journals.test.ts` pins both remedies and the two together. S1: the head read's exempt answer is
  held to exact key sets at its top level, in the recorded head and in `at` (`overlord-act-head-route.test.ts`, "the exempt answer
  carries exactly these keys…"), with the line that a new field needs a mask ruling first, and its mutants (§5). S2: the plan's
  measurement, Table 1a (§1). M-A and M-B: two cases in `overlord-act-journal.test.ts`, each red on its mutant (§5). S4: step 3's
  refusal detail names the journal (`overlord-gate.test.ts`). S5: the digest's `actHead` field, no key, the recorded shape and
  `unmeasured` (`digest-routes.test.ts`). S6: the doctor check array's comment says where the check sits.
- **The landing merge (the coordinator's GO, call 2171).** One merge of `main` at `4566d9819c` (#3685, measured just before the
  merge; #3709 had not landed, so the slot is 139). Each held file's resolution went to its holder as an exact diff against
  `ef44da889a` (none of the nine files moved between that commit and `4566d9819c`) and was answered yes first; the files in the
  tree were checked byte for byte against the diffs sent. Before and after, each re-derived on the merged tree:

  | File | Before (this branch / `main`) | After |
  |---|---|---|
  | `server/src/coord/schema.ts` | entry 137 here; `main` 137 (label queue), 138 (request ids) | `main`'s 137 and 138 kept whole, this entry 139 after them: banner `139: user_version 138 -> 139`, its slot sentence, must-print 138 |
  | `server/test/coord-db.test.ts`, both version pins | 137 / 138 | 139, each comment naming `MIGRATIONS[138]` |
  | `server/test/limit-samples-store.test.ts` | `- 12` / `- 13` | `- 14`; undoes 139, 138 and 137, "thirteen later, fourteen replayed" |
  | `server/test/run-close-switch.test.ts`, both undo lists | 137 / 138, 137 | 139, 138, 137 in the comment and the drops |
  | `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | 346 scanned, 343 HTTP, 223 gated / 347, 344, 224 | 348 scanned, 345 HTTP, 225 gated, 120 exempt; both door comments |
  | `server/test/box-token-census.test.ts` | the Overlord doors file's routes: 19 here (the head read) / 18 on `main` | 19, merged without conflict: `main`'s label doors sit in a list of their own (`LABEL_DOORS`, their own routes file), not in that count |
  | `server/src/laneSchedule.ts`, `server/test/lane-schedule.test.ts` | 67 of 67 / 67 of 67 | the union line holds `labelQueue` and `actHeadSign`; 68 of 68 monotonic, title and `toHaveLength` |
  | `server/test/single-definition/writers-map.test.ts` | the table list, two tables each side | both: `label_cards`, `decision_labels`, then the act journal's two |

  Whoever lands after this keeps both sides: #3709's migration also targets 139 (the coordinators agreed the first to land keeps
  it), follow-up's lane makes 69 of 69, and overlaps B's door makes 349 scanned, 346 HTTP, 226 gated.
- **The second landing merge (the coordinator's GO after #3709 landed).** #3709 reached `main` first (`f1980c5c51`) and kept
  position 139 for the box frames alarm's shape column. One merge of `main` at `a67a0f3ab7` moved this entry to 140. Only the
  four files of the position conflicted; their holder's claim had ended with #3709's merge, and this run claimed them before the
  edit. Lines both branches had written the same way (the three version pins at 139, the offset `- 14`) merged without a
  conflict and were corrected by hand. Before and after, each re-derived on the merged tree:

  | File | Before (this branch / `main`) | After |
  |---|---|---|
  | `server/src/coord/schema.ts` | entry 139 here; `main` 139 (the box frames alarm's shape column) | `main`'s 139 kept whole, this entry 140 after it: banner `140: user_version 139 -> 140`, its slot sentence (137, 138 and 139 taken first), must-print 139 |
  | `server/test/coord-db.test.ts`, the three version pins in two cases | 139 / 139 | 140, each comment naming `MIGRATIONS[138]` (the shape column) and `MIGRATIONS[139]` (this entry) |
  | `server/test/limit-samples-store.test.ts` | `- 14` / `- 14` | `- 15`; undoes 140 (this entry's two tables, dropped) and 139 (the shape column, gone with the box frames table), "fourteen later, fifteen replayed" |
  | `server/test/run-close-switch.test.ts`, both undo lists | 139, 138 / 139, 138 | 140, 139, 138 in the comment and "54 through 140"; this entry's drop kept |
  | `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | 348 scanned, 345 HTTP, 225 gated, 120 exempt | unchanged: #3709 adds no route |
  | `server/test/box-token-census.test.ts` | the Overlord doors file's routes: 19 | unchanged |
  | `server/src/laneSchedule.ts`, `server/test/lane-schedule.test.ts` | 68 of 68 | unchanged: #3709 adds no lane row |
  | `server/test/single-definition/writers-map.test.ts` | the table list as after the first landing merge | unchanged, merged without conflict |
- **Fix round 3 (review 4330, ruled at call 2228).** F1: the doctor's remedy for a broken authority journal no longer names
  Confirm the restore as a cure (§4 `authority-malformed-has-no-confirm-cure`); the malformed and both-broken cases of
  `ccrc-doctor-overlord-journals.test.ts` pin the new words and refuse the old ones, and the old wording put back turns both red.
  The act line is unchanged and still true. m2: known limit 7 names the two act writers, limit 8 names the direct append, and the
  act writers test's header says what its replacement census must carry. m3: point 8's count is +31, and point 5 gives the gate's
  lines as they stand now. m5: §6 records the holder's answer for each doctor edit and where the lint count is read.
- **The third landing merge (the coordinator's word, call 2228).** One merge of `main` at `33eb67a4ae`, which carries overlaps B
  (#3748) and its one new route. One file conflicted, `server/test/auth-gate.test.ts`, in its count comment; no run held the
  gate's files, and this run claimed them before the edit. The gate's lines were read from the gate's census on the merged tree
  (with the old numbers left in place, the census named the ones it derives), not added up:

  | File | Before (this branch / `main`) | After |
  |---|---|---|
  | `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | 348 scanned, 345 HTTP, 225 gated, 120 exempt / the same (overlaps B's door in place of the head read) | 349 scanned, 346 HTTP, 226 gated, 120 exempt: `ROUTES.length`, the scanner-meta comment, the property loop, the third probe and the docstring; both doors' comments kept, main's first |
  | `server/test/box-token-census.test.ts` | this branch's head read in the Overlord doors list / overlaps B's door in the ledger operator doors list | merged without conflict, both kept; the census, green on the merged tree (93 cases), checks each list against its routes file in both directions |
  | The migration and its pins | 140 | unchanged: overlaps B adds no migration |
- **The fourth landing merge (the coordinator's GO after #3759 landed, call 2250, the wording call 2231).** One merge of `main`
  at `4c60f2874f`, which carries act rows A's third part (#3759). One file conflicted, `server/test/overlord-act-writers.test.ts`:
  #3759 rewrote the pin whole into the census of Task A6. Its census is kept as written, with no assertion changed; this run's
  sentence moved into it: the header's "no production caller" bullet and the case name now say the first caller waits for act
  journal B, and so does `overlordActsStore.ts`'s header comment. Both files' holder had released at #3759's merge, and this run
  claimed them first. #3759 adds no route and no migration: the gate's census still reads 349 / 346 / 226 / 120, the box-token
  census is green, and the migration stays at 140.
- **The fifth landing merge (main moved to `b7380fcb70`, #3765, before the fourth was pushed).** A second merge commit on top
  of the fourth, so this round ends at `b7380fcb70`. Two files conflicted, `server/src/laneSchedule.ts` and
  `server/test/lane-schedule.test.ts`, only on the lane rows: #3765 added the done-test lane and this branch the act journal's
  head-signing lane. Both sides are kept, as a diff the files' holder read and said yes to under its claim: the union names
  `doneTests` then `actHeadSign`, and the monotonic case reads 69 of 69, the count read from the merged file (69 rows on the
  monotonic clock, none on the wall clock). #3765 adds no route and no migration: the gate's census still reads
  349 / 346 / 226 / 120, and the migration stays at 140.

## 4. Departures, by slug

- **`act-record-kinds-are-prefixed`** (the plan's own, question 1): `act-intent`, `act-settle`, `act-open-request`.
- **`actor-subject-as-the-row-carries-it`**: call 2007, correcting the brief's point 2; checked by `readActorColumns` and each
  kind's shape (a session id by `isSessionIdShape`, the server's lane form, an operator's opaque text within `ACTOR_SUBJECT_MAX`).
- **`authority-checked-by-shape`**: `authority` is a word or a word and an id (`own`, `delegated`, `ruling:R<n>`,
  `operator-request:<n>`, `operator-command:<n>`, `grant:<n>`, `autonomy:<n>`, `entry:<n>`).
- **`isolation-held-as-word-or-reason`**: a measured word, `unmeasured`, or `unmeasured:<reason>`.
- **`request-floor-reads-every-request-id`**: the fold's highest request id reads every request id a record names.
- **`highest-act-id-reader`**: `actJournalHighest`, for the writer's journal-highest argument on every write (the review of #3664).
- **`head-preimage-in-l0`**: one builder in `shared/actJournalHead.ts`, read by the signer and the console, checked against
  `rfc8785Json`.
- **`approvals-disabled-asked-first`**, and **`key-unavailable-word`**: the sign verdict asks the operator's switch first, then the
  isolation word, then whether the key loaded; a key that cannot be loaded records the head unsigned with `key-unavailable`, a
  fourth word beside the plan's three.
- **`head-verdict-and-store-in-two-modules`**, and **`head-lane-runner-in-its-own-module`**: the verdict and the lane plan (L1)
  in `overlordActHead.ts`, the table's SQL in `overlordActHeadStore.ts` (L3), the pass and the read's gathering in
  `overlordActHeadLane.ts` (L4).
- **`act-head-read-is-exempt`**: the plan has the head read masked; its answer is a signature, a public key and hashes the console
  checks byte for byte and holds no session-written text, so it is EXEMPT with that reason in the mask census, not in
  `MASKED_GET_ROUTES`.
- **`digest-field-rides-an-intersection`**: the digest's head line is `DigestAnswer & DigestActHead`, so `shared/api.ts` is not
  touched (the brief's seam), and the route composes it rather than `buildDigest`.
- **`console-check-over-ports`**: the plan's `pwa/src/lib/actHead.ts` is `overlord/actHeadCheck.ts` (L1, over ports) and
  `overlord/useActHead.ts` (L4), the kept head going through `lib/storage.ts`, the page storage's one owner.
- **`boot-verdict-journal-with-pr-b`**: the guard's `bootVerdict` gains its journal in act journal B, whose Task B2 keeps a verdict
  per journal; PR A adds it to `writerFailed` only.
- **`port-open-failure-is-trailing`**: a port that fails to open the file for its append counts as past the append, as the authority
  journal's row 8 treats it (the adapter's `mayApply`), so it fences as `trailing`.
- **`bad-records-answer-journal-append`**: records the grammar refuses, or none, answer `journal-append` before anything is read or
  written, and the guard is not told; the port has no word for a caller's error.
- **`no-helper-skips`**: a tree that ships no doctor helper SKIPs, as `sigstore-root` does with no verifier.
- **`act-fail-remedy-waits-for-b`** (review 4247 C1, ruled at call 2162): the plan's Table 3 has one remedy for a malformed
  journal, "open the console and Confirm the restore". At PR A that is true of the authority journal only: Confirm reads the
  authority journal alone (the restore state is wired to it), so after an act fence it finds that file coherent, raises the
  generation, applies the stricter restore and sets the guard coherent, and the next act append fences again on the same file.
  Fix round 2 made the doctor's remedy name Confirm for a broken authority journal only (fix round 3 took that out too, next
  slug); for a broken act journal it says the Overlord's acts are refused, that this build cannot set the journal aside because
  that adoption comes with act journal B, and that Confirm does not clear it. Act journal B's adoption (`adoptHeadInTx`, Task B3) brings back the plan's words for the act
  journal; its red-first case "Confirm after an act fence, then the next act append succeeds" is B's (ticket
  `act-journal-b-confirm-adopts-case`), not built here.
- **`authority-malformed-has-no-confirm-cure`** (review 4330 F1, ruled at call 2228): the plan's Table 3 gives "open the console
  and Confirm the restore" for a malformed journal, and fix round 2 kept those words for the authority journal. They are not true
  of this build. Confirm refuses a malformed authority journal and writes nothing (`overlordRestore.ts#confirmRestorePlan`, row
  4), the journal's own comment says Confirm never sets the whole file aside, and W1's ruling 10 keeps a malformed journal's bytes
  where they are. No backup copies the file, and no step of the product sets it aside or replaces it. The guard holds
  `rolled-back` with cause `malformed`, so every widening of the Overlord's authority refuses. The doctor now says: "every
  widening of the Overlord's authority is refused while the authority journal is broken; Confirm the restore refuses a malformed
  authority journal and writes nothing, and this build has no step that sets it aside or replaces it: its bytes stay where they
  are, and no backup holds a copy". The unreadable-file advice after it is unchanged.
- **`doctor-suite-sources-the-check`**: the doctor suite sources `ccd/ccrc` and the checks file in a fixture HOME, as
  `approvals-doctor.test.ts` does, rather than through `makeCcdHarness`; it runs no `ccd`.
- **Process.** Two slips against the brief, both corrected: an edit of the doctor file before its holder answered (reverted at
  once and redone as a packet, applied only on the yes), and one rename in `overlordActHeadLane.ts` made with a stream edit rather
  than the Edit tool (its content is as committed and was reviewed in the diff).

## 5. Mutation rows

| Decider | Before (`main`) | After |
|---|---|---|
| `server/src/coord/overlordActRecords.ts#actRecordEntry` | new | 21 of 21 killed |
| `server/src/coord/overlordActRecords.ts#actJournalFold` | new | 9 of 9 (one survivor found and killed by a new case) |
| `server/src/coord/overlordActRecords.ts#actJournalHighest` | new | 4 of 4 |
| `server/src/coord/overlordActHead.ts#actHeadSignVerdict` | new | 7 of 7 |
| `server/src/coord/overlordActHead.ts#actHeadLanePlan` | new | 5 of 5 |
| `shared/actJournalHead.ts#headExtends` | new | 9 of 9 |

By hand, each run against its suite and reverted (in a scratch copy, never the tree): the writer's head row before the append
(17 cases red), the append outside a transaction (1), the heal's cut without the sound-prefix check (1), the `from` check skipped
(2), the apply before the head row (3), a failure after the append not told to the guard (1); the doctor check's six (torn tail
PASS 3, fleet skip dropped 1, malformed WARN 5, line count dropped 1 after a new case, unmeasured PASS 1, missing helper arm 1),
one more removed as redundant. In the last stage, in the tree and reverted: a throw from the apply not told to the guard (the three
fix-round cases red), the apply run before the head row (the same three red), and a planted second `ActJournalAppend` in the
grammar file (the one-shape case red), and the first append's coherence check skipped (the second-arm case red). The six rows above, and #3664's six act rows, were re-run on the merged tree: every mutant
killed.

Fix round 2 (review 4247), each in the tree, run against its suite and reverted by the Edit tool:

| Mutant | Case that goes red |
|---|---|
| The writer's catch fences only when the phase reached apply, not when the append was entered (the review's M4) | `overlord-act-journal.test.ts`, "a clock that throws after the first check passed…" (1 red of 29 with the store suite) |
| The later-record tip check ignores the digest (the review's M7) | `overlord-act-journal.test.ts`, "a second record whose check finds the tip at the same sequence with another digest…" (1 red of 29) |
| The recorded head's projection gains a key (`actHeadRecordedOf`) | `overlord-act-head-route.test.ts`, "the exempt answer carries exactly these keys…" (1 red of 5) |
| The head read's answer gains a top-level key and a key in `at` | the same case, and "before any head" (2 red of 5); the `at` key alone, the same case (1 red of 5) |

## 6. Held files

Each was changed only after its holder answered yes to the exact diff, by size and SHA-256: the kinds census and the floors pair
(chat B's worker), the kebab census (label queue A's), the doctor file (docs artifacts follow-up's, twice), and in the middle stage
the migration and its pins (request ids A's), the coordination handle list and the server file (act rows A's), the Overlord routes,
the root and the floors (chat B's), the lane schedule, the watcher, the deps, `gate.ts` and the gate, box-token, mask and lane
censuses (label queue A's), and `CLAUDE.md` (overlord-v1's). In the last stage: the handle list's interim entry dropped (act rows
A's yes) and the mask census row's stronger reason (label queue A's yes); after the fast run, the doctor file once more (the
check moved and its variable renamed, the docs reader run owner's yes for its holder). The merge's resolution of the schema and its pins
followed request ids A's keep-both note and the coordinator's GO, and request ids A was sent the resolved diff.

What the holders measured for whoever lands second: the migration's slot, its pins and the limit store's undo count meet request
ids A's (with its three columns and an index) and the label queue's, act rows A's being on `main` at 136 now; the gate's counts with the label
queue's two doors and one lane read 348 scanned, 345 HTTP, 225 gated, 120 exempt and 68 monotonic; the coordination handle list
keeps act rows A's entries and comment beside these, closed once; the root keeps chat B's reply boot block after
`deps.responseStamp`, with the act head block before that line. Each lander keeps every side's added lines and removes none.
The doctor file's run owner adds one: its holder's own hunks there (the cert and name checks) do not touch this branch's, but
both move lines under the file's shell lint pin of 34, so whoever lands second measures that count on the merged tree before
the push that absorbs `main`.

Fix round 2's edit of the doctor file (the remedy split and the comment) and fix round 3's (the authority remedy's words and the
check's header comment) were made under this run's own claim on the file (8005). The earlier holder's claim had ended by then and
no other run held the file, so neither needed a packet. The doctor file's lint count on the tree of the third landing merge is
read through that push's fast run, whose ratchet leg holds the pin of 34; the ratchet was not started locally. The wave-done
gives what that leg showed.

## 7. What PR B and the request doors read

- **Act journal B:** `OverlordActJournal.measure` (Table 7.6a over the head row) for its boot arm; `readVerified` and
  `actJournalFold` for the reconciliation pass; `readHighest` and `requestFloor` (the head row's column, written by nobody in PR A);
  the guard's `journal` for `bootVerdict`; `digestAtSequence` and the signed heads for the witness.
- **Act rows A's store:** the port this writer implements, and `readHighest().act` as `nextActId`'s second argument on every write.
- **The request doors (request record B):** the writer's records for `opens`, and the request floor through the journal.

## 8. Known limits

1. **The record holds the operator's device label**, as the row and the sequence line do (call 2007).
2. **No production caller appends yet**: the writer is wired at the root (the boot heal, the lane, the head read), and its first
   appender is act rows A's store when its writers gain a caller.
3. **The doctor helper needs the server build** beside `deploy/`; a tree without it answers unmeasured (WARN).
4. **The scratch runs of this branch's held-file changes** fell back to the loaded local box (the test box serves the worktree), so
   some long cases timed out there (two coordination database cases, two drawer cases); the same cases were run in the worktree
   once each holder answered.
5. **The fleet-box class case** could not arbitrate on this box (an environmental `browser-mcp` WARN, the same on `main`); the new
   row was measured with that one key set aside, scratch only.
6. **The pwa type check of the last stage** was killed by the test slice's shared memory cap on the local fallback, twice; the last
   stage changes no pwa file, the pwa's act-head suites passed on the merged tree, and the pull request's type check is the judge.
7. **Until act journal B, Confirm the restore does not clear an act fence** (slug `act-fail-remedy-waits-for-b`, review 4247 C1).
   An act writer's failure moves the one shared guard and raises the restore latch, but Confirm reads the authority journal
   alone: it spends a restore generation and the stricter restore, sets the guard coherent, and leaves the act file as it was, so
   the next act append fences again. The act file's adoption is B's (`adoptHeadInTx`, Task B3). So no act writer, neither
   `writeActInTx` nor `settleActInTx` (act rows A's store), may get a production caller before act journal B's adoption is on
   `main`. Today neither has one (limit 2), so the loop is latent. `overlord-act-writers.test.ts`, act rows A's census since #3759,
   reds on a production caller of either; its header, its "no production caller" case and the store's header comment say the
   first caller waits for act journal B.
8. **A direct call of the journal's append bypasses the store.** `OverlordActJournal.appendInTx` has one caller, the act store
   (`overlordActsStore.ts`), which asks its door's allow first. A new `server/src` file calling the journal's `appendInTx`
   directly would pass the writers test above (it names the two writers, not the append) and skip that allow. Nothing does so
   today; no test pins it.
