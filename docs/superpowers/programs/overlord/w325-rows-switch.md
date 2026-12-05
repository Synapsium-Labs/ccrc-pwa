# Overlord W2r PR 3: the rows and the switch, with the ask door in shadow (wave 325, run 4944)

Plan: `docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md`. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
§3.9 (C91 to C95) and §14's R24 item 3. Questions 1 to 9 ruled by the programme's coordinator in the go (every question as
recommended; question 5 and question 9 answered with values and numbers). Deviations D-9351, D-9352 and D-9353 are defined in
the plan's ledger.

**Harness dependence.** None added. The ask door, the store, the moves, the throttle, the facts reader and the Shadow lanes row
are product code. Nothing in this pull request starts a body, calls the harness or reaches the network.

## What was built

- **The vocabulary and the moves** (`shared/research.ts`): seven states, `RESEARCH_MOVES` (`queued` to `running` or
  `withdrawn`; `running` to `answered`, `failed` or `withdrawn`; the rest terminal), the three fail causes, the insert states,
  the answer word `research-shadow`, the check word `throttled`, the pages' 7-day retention and the throttle's starting values.
  `researchMoveVerdict` is the one decider of a move (L1, C5).
- **The private store's tables** (its migration 5): `research_questions`, `research_pages`, `research_records` and
  `egress_refusals`. `researchStore.ts` is their one writer. A move's `UPDATE` re-checks the state with a `WHERE state IN`
  built from the same table, so a raced move changes nothing and answers what it decided. A second ask with the same
  generation and operation key answers the first id and writes nothing (the store's own unique index, question 6). The four
  names are in `PRIVATE_TABLES`, so no file outside the store spells them.
- **Retention and the wipe.** `researchRetentionCutoffs` (L1) gives the question cutoff from the operator's retention setting
  and the page cutoff at 7 days whatever the setting; an unreadable setting gives no question cutoff and still the page
  cutoff. `deleteResearchThrough` runs in one transaction, inside the responses lane's pass, after its own deletion and in its
  own `try` (question 2), so a research failure never stops the response rows' retention. The wipe form deletes all four
  tables, each by a literal `DELETE`, which the writers map reads.
- **The egress throttle** (`egressThrottleVerdict`, L1): the egress doors' one throttle. Only the ask door counts toward it
  in this pull request; W2's relay, answer, kickoff and brief doors join it when they land (nothing of theirs is wired here).
- **The facts reader** (`researchFacts.ts`, L3): see "Gaps" below for what it cannot measure yet.
- **The shadow ask's verdict** (`researchShadowAskVerdict`, L1): every check of PR 2 except the address half (D-9351). The
  answer is `research-shadow` and the id, never a check's word (question 4).
- **The Shadow lanes row** `overlord-research`, seeded `shadow` by a `coord.db` migration, with a static gate text: "Live
  waits for the research lane's last pull request, which first proves its bodies' transcripts closed: the history store skips
  the research project, and the history door refuses it. Until then each question is recorded in shadow and nothing leaves."
  Live refuses `lane-gated`; with the gate lifted through the decider's seam, a dark sign-in refuses `sign-in-unarmed`; shadow
  is accepted dark.
- **The ask door**, `POST /api/overlord/research`, fenced, in the name pool door's form: the box token in `onRequest`, the
  caller, the gate's `research` row (`act:null`, so the route reads and checks the operation key header itself), the shape,
  the throttle, the verdict, then one transaction holding the ledger line and the question row (the read runner's new `write`
  kind hands the composed line to the door's closure, and a failed write answers `write-failed` with no row left). The door
  reads the row through the gated view: while the row reads live with the gate lifted, it still records in shadow and logs once
  that this build has no live arm. Its file imports no fetcher, resolver, session host or mail sender (a census in
  `research-callers.test.ts`, with planted controls).
- **The censuses:** the gate's `EXEMPT` row and its counted prose, the box-token census (a lane source of its own), the auth
  gate's scan and counts, the doors, gate and gate-doors censuses, the rings table, `RESEARCH_CALLERS` and `RESEARCH_MODULES`,
  the writers map, and the `'overlord-research'` literal's homes (`shared/research.ts`, and `server/src/coord/schema.ts` as
  the seed's named second home: a frozen migration cannot import a constant).

## Migrations and their slots

- The private store: migration 5 (its own list; 4 on `main`).
- `coord.db`: migration 163, one unchanged statement seeding the research row. The land-sync follows #4244 at 159,
  #4285 at 160, #4255 at 161 and #4364 at 162. It updates the migration marker, count pins and affected rewind fixtures together.
  The Shadow lanes lists keep landing order, with the adaptive cap first.

## Starting values, starred for the operator

| Value | What | Where it lives |
|---|---|---|
| 10* egress refusals | The throttle's cap, across the egress doors | `EGRESS_THROTTLE.refusals`, `shared/research.ts` |
| A rolling hour* | The throttle's window; a throttled ask is recorded and does not itself count, so a stopped loop clears once the window passes | `EGRESS_THROTTLE.windowMs` |
| 20 an hour | The ask door's read ceiling (Table 3.9c's day budget as an hour's ceiling; binds nothing in shadow) | `READ_CEILINGS.research` |
| 7 days | Pages, whatever the retention setting | `RESEARCH_RETENTION.pagesDays` |

The starred values are the operator's to confirm; a Settings row for them is PR 6's, beside the budget.

## Mutation rows

The pure deciders' rows (RA-MOVE, RA-RET, RA-THR, RA-ASK) are mutant sets in `server/test/sim/researchSets.ts` with floors in
`mutation-floors.json`. The rows run by hand, each one mutation at a time on a scratch copy, then reverted:

| Row | Mutation | Suite | Result |
|---|---|---|---|
| S1 | The move's verdict check and its `WHERE state IN` both dropped | `research-store` | red (a refused move and a raced move) |
| S2 | The unique index on the generation and operation key made plain | `research-store` | **survived** on the first pass (the writer's own lookup dedupes a retry); a case inserting two rows under the writer now reds it |
| S3 | One research table dropped from `PRIVATE_TABLES` | `operator-message-readers` | red (the planted control) |
| F1 | A failing programmes read skipped, so the list is partial | `research-facts` | red |
| F2 | Branch names dropped | `research-facts` | red |
| F3 | The relying-party name dropped | `research-facts` | red |
| L1 | The row's gate text set to null | `overlord-research-lane-arm` | red (four cases) |
| L2 | The seed statement replaced with `SELECT 1` | `coord-db`, `overlord-research-lane-arm` | red (six cases) |
| L3 | The door reads the raw stored choice instead of the gated view | `overlord-research-route` | red (the gated row) |
| D1 | The operation key and the question's shape checked before the gate | `overlord-research-route`, the three door censuses | **survived** on the first pass (no case sent a malformed body from a refused caller); a case doing so now reds it |
| D2 | The box token check never refuses | `overlord-research-route` | red (401) |
| D3 | A question recorded before the gate | `overlord-research-route` | red (fourteen cases) |
| D4 | The refusing check's word answered instead of `research-shadow` | `overlord-research-route` | red (refused and throttled) |

The two survivors' new cases were measured red against their mutants and green with the code restored.

### Fix round 1: five door censuses

PR CI found five missing census updates. Task 8(a) still stands: the shadow ask has `act: null`, is the sole server-only
`overlord-v1` row, and has no client route, client capability entry or door tool until PR 6. The existing client-facing
rows still require all three in both directions. No production code changed in this round.

| Mutation, restored before verification | Measured red |
|---|---|
| Research row's word changed to `timers-v1` | The production-word census no longer found research. |
| Research row's act changed to `read` | The act-kind pin and exact catalogue null set failed; the rung walk answered `rung-below@10` at Off instead of passing. |
| Research row's fence dropped | The no-header walk stopped consuming the fence and let retry and fork cases pass. |
| Research client route, capability key and tool inserted into the census's input data only | Each absence check failed, and the reverse gated-row census rejected the extra key. |

### Fix round 2: privacy, no egress, and wiring

The server now hands the refusal check and the recorded copy the same masker. It applies the egress profile before the
credential masker. The URL check and the seed's stored form also share the decoded URL spellings: if masking changes only
one of those spellings, the store replaces the entire seed rather than retaining the original encoding. The write transaction
sets the line's scope to `question:<id>` after inserting the question or locating the existing one on replay. The response and
address verdict remain `research-shadow` and `unresolved`, respectively. The lane has no new capability, act or live path.

| Control, restored before verification | Measured red |
|---|---|
| Old stored-copy masker | The real server route refused URL userinfo, a secret assignment, Authorization and Cookie values, and an encoded seed secret, but the private-store rows still contained them. |
| Old constant ledger scope | The passing ask, refused ask and two replay lines lacked the returned question id. |
| An outbound call planted in the facts adapter | The runtime guard recorded `fetch` without opening a connection, and the static census flagged the call. The static guard also checks the shadow decider, route and research registration closures. |
| Call the address-half decider and discard its result | The spy recorded one call, even though the row still said `unresolved`. |
| Omit the private store in the response watcher's retention call | The response deletion still ran; the research deletion spy saw no call. |
| Omit the coordination store from the research facts source | The real route recorded `fleet-names-unmeasured` instead of matching the fixture's programme name. |
| Plain question primary key | Retention emptied the table and the next ask was issued the first id again. The fixed test also checks reuse after a wipe. |
| RA-RET-3: omit linked-record deletion during retention | The store case counted no record deleted alongside the expired question. |
| RA-RET-4: omit the records table from the wipe | The wipe case found a surviving record. |

RA-RET-3 and RA-RET-4 are store-level controls, not pure cutoff-decider mutants. The URL extraction moved three existing
mask mutation anchors; their drop, raw-only and skip-host controls were updated to exercise the same behaviors. The migration's
`generation` column is `INTEGER`, not the plan's `TEXT`: both the gate and the ledger use the generation number, and the dedupe
key uses that same number. Slot 159 remains provisional; this round changed the stale prose, not the slot.

**Peer permissions.** The holders approved the exact packets before the following edits:

| Held files | Consent and limits |
|---|---|
| `shared/lane-arm.ts`, `lane-arm-route.test.ts`, `overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` | The #4222 holder approved all four hunks, with the landed lane kept first and both undo sequences preserved. |
| `continuity-generations-store.test.ts`, `single-definition/writers-map.test.ts` | The #4232 holder approved both hunks; lane rows stay in landing order. |
| `server.ts` | The #4255 holder approved the registration packet, then separately approved the one-line switch to the coordination store. Fix round 2 claimed the file before editing. |
| `watch.ts` | The #4244 holder approved forwarding the private store, and separately approved the one-run omission mutant in fix round 2. That mutant was restored; there is no watcher diff in this round. |
| `auth/gate.ts`, `auth-gate.test.ts` | The #4233 holder approved the route and count hunk with the three prose pins; the coordinator later authorized the merge and combined counts. |
| `coord/schema.ts`, `coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts` | The schema holder approved the refreshed four-file packet against the exact base carrying #4222. The approval covered those hunks, not a reservation of slot 159. |
| `overlord-act-catalogue.test.ts` | The #4285 holder approved the two-line census packet in fix round 1. |

The initial `mail-routes.test.ts` claim was taken after its edit, not before. A shell text edit to the private session memory
index also occurred outside the repository. Both slips were reported in the initial handoff.

## Fix round 3 — seed spellings, masker order and the egress row

- **Seed storage fails closed.** A seed that does not parse, does not decode, or still contains escapes after decoding is stored
  as one mask. The URL check and the stored copy both inspect the decoded original as well as the parsed spellings: path
  normalization can remove a segment, and form-encoded queries can spell spaces with `+`. For a parsed seed, storage also uses
  the URL check's userinfo and credential-parameter predicates. This covers authorities without `://` and credential parameter
  names written with escapes. None of these checks resolve a name or call the address half.
- **Credentials are masked first.** The registered-secret masker reads the original. If the egress profile also matches the
  original, store one mask for the whole field: either rewrite could otherwise destroy a boundary needed by the other. The
  same masker still supplies the refusal check and the stored copy.
- **The shadow verdict owns the egress-row decision.** A passing ask supplies no egress row, a refused check supplies a counted
  row, and a throttled ask supplies a row marked throttled without adding to the count. The route passes the decision through
  to the existing atomic write. The answer remains `research-shadow` with the question ID only.

The red-first run found 17 failing cases (11 stored seed spellings, one masker-order case, five missing verdict fields).
The review's swapped-order control left a registered fixture secret's tail in clear text and failed; a plain credential-first
composition without the overlap check also failed, leaving a header value. Both controls were restored. The scoped test-box
run passed 104 tests across five files. All four selected research mutation sets passed, including the control that omits the
throttled egress row. The whole suite was not run.

## Fix round 4 — one storage masker for every question field

The ask, field names, choices and seeds all pass through one storage function. For free text, the refusal and the stored copy
check the same percent-decoded spellings and use the URL parser's userinfo predicate on HTTP and HTTPS candidates in prose.
A matching alternate spelling blanks the whole field; ordinary text keeps its original spelling. Seeds keep their stricter
parse and decode checks, and an unsupported scheme with apparent userinfo in its path is masked without changing its refusal.
The host spelling's strip is shared: it removes NUL and default-ignorable code points from spellings inspected by the masker.
The stored shape, response word, no-network path, ledger transaction and egress decision are unchanged.

Eleven new cases failed first on the actual stored rows. The final slice passed 116 tests across five files. All five affected
research mutation sets passed. The first mutation pass found that whole-URL normalization hid the loss of the host-only
strip; an exact whole-host assertion now pins that check. No new test file or full-suite run.

## Fix round 5 — fail closed on unsafe tokens

The storage rule no longer scans for URL schemes or asks whether a prose candidate parses. It checks NFKC spellings with
NUL and default-ignorable code points stripped, then checks whitespace- and punctuation-delimited tokens. A colon before an
at sign is enough to mask a token; if the markers straddle punctuation within one whitespace run, that whole run is unsafe.
Both rules also read percent-decoded spellings. A token is replaced if decoding fails, if the fourth decode still leaves an
escape, or if any inspected spelling matches the shared masker or the userinfo rule. A plain numeric percentage is not an
escape attempt. Safe tokens retain their original spelling; normalized and decoded forms are never written.

Ask text, field names, choices and seeds all use this rule. The shared masker also reads the original and the normalized
spelling; if independent rewrites might hide each other's match, storage still masks the whole field. Seeds keep their
URL-only storage checks, and the URL and address verdicts themselves are unchanged. The shadow answer, egress-row decision,
atomic ledger scope and no-network path are unchanged.

B1–B7 and the compatibility-fold cases failed on real stored rows before the fix. A separate red-first case pins userinfo
whose decoded markers straddle a quote. The stored-row tests also check the decoding bound on both sides, a plain percentage,
untouched surrounding prose and options, and the shared strip at a byte-order mark. The scoped slice passed 130 tests across
five files; all five selected research mutation sets passed. No new test file or full-suite run.

**Carry for `w2r-masker-glued` (N1):** the shared credential matcher still needs a token boundary to recognize a registered
value. A value joined directly to other letters or digits can survive; this round does not change the shared matcher.

## Fix round 6 — registered substrings and control-joined userinfo

The stored copy now checks registered fingerprints at every character boundary, using the fingerprint owner's existing
byte lengths, generation keys and hash routine. Only match offsets reach the research policy. At this round it checked
original and normalized spellings across the field, and bounded decodes of the normalized tokens. A match masks the original token; a match
across tokens, one that cannot be mapped safely, or an unfinished fingerprint lookup masks the field. The lookup caps
both hash count and hashed bytes. The shared transcript masker's boundary rule is unchanged: `w2r-masker-glued` covers that
shared behaviour only, not the research storage path. The lookup was storage-only in round 6; the closing round makes refusal
consume the same storage assessment.

At round 6, the userinfo rule inspected runs with controls removed; a match masked the original pieces across tab, CR,
LF and CRLF. The closing round superseded this with whole-run opacity. A seed with literal whitespace or a control is
masked, and the non-HTTP decoded-path check for `@` was restored. Round 6's
storage rule decoded up to four times and kept some original spellings at that bound. The closing round supersedes that
rule: storage masks opaque runs without decoding them. The seed URL and address verdicts themselves, the shadow response,
the ledger transaction and the no-network path did not change in round 6.

Nineteen stored-row assertions failed on the preceding implementation before the fix. The final slice passed 152 tests across
five files. All six selected mutation sets passed, including rows for the whole-field and normalized cross-run fallbacks, cross-token
registered matches, uninspected spellings, control-joined runs and the seed checks. No new test file or full-suite run.

### Base absorption with fix round 6

After #4244 took slot 159, the coordinator authorized merging the base at `1e4b436a6c` and placing the research seed after
it at provisional slot 160. Both holders approved their exact patches against that base before the merge. The adaptive-cap
entry remains unchanged, the lane lists put it before research, and the fixtures rewind both migrations. The merged slice
passed 562 tests across 18 files, covering schema counts and rewinds, both switches, the composed mailbox and retention
paths, and the research regressions. The full suite was not run.

### Blind-egress census correction in fix round 6

The first fast run after the merge failed the masker census: it listed 25 of the 26 prototype members. The missing
`researchSubstringSpans` belongs in `NOT_EGRESS`: its offsets stay in the server process. They affected only the stored
copy in round 6; since the closing round, that storage assessment also informs the recorded refusal and its count. The
route returns the fixed shadow answer and question id, not the offsets or the stored text.
The census failed in isolation before the change, and all 96 tests in the secret-ledger file passed after it.
No production code changed.

## Closing round — refuse and mask opaque storage tokens

Storage now masks a whole run when its NFKC spelling contains a percent escape or a character outside printable ASCII.
It checks that class before splitting on punctuation; it does not decode tokens to decide what to store. Controls stay in
runs, so a control does not become a boundary that leaves pieces readable. This deliberately masks ordinary encoded paths,
words outside the accepted alphabet, and words joined by line controls. Space-delimited English prose and plain seeds still
pass. Field names already reject characters outside their closed grammar; valid ASCII names still pass the registered lookup.
The fingerprint lookup still checks the original and normalized spellings. Unmeasured, cross-token, and incompatible
rewrites still fail closed. It remains distinct from the transcript masker because storage checks any character boundary.

The refusal uses the very same storage assessment, not a second pass over its budget. A changed text part refuses as `mask`;
a changed seed that would otherwise pass its URL check refuses as `secret` at that seed's index. Existing URL refusal reasons
keep precedence. An ordinary ask whose line controls, accented letters, or percent escapes trigger storage masking also
writes a counted refusal. Ten counted refusals in a rolling hour can throttle the next ask, even plain prose. The throttle
rule itself, the shadow answer, the ledger transaction, and the absence of an outbound fetch are unchanged. The
blind-egress census now describes lookups that affect only this box's writes.

The URL spelling helper trims the same control and space range with one scan from each end, then removes tab and line
breaks as before. This replaces the superlinear trim without changing the address verdict. A 64 KiB synthetic normalization
case checks the output and a generous time bound on the repaired helper. It does not replay the scanner's adversarial input.
The other scanner alert is fixture-only: the fixture is built with exactly one percent sign, so its first-occurrence replace
changes every percent sign it contains. The flagged expression was not changed.

Before the fix, four new stored-row cases failed (three opacity classes and the refusal for an embedded registered value).
The 294 passes came from this six-file slice (it included the 45-test caller census, not the research-facts adapter). The
narrow review's separate six-file slice substituted the 14-test adapter for that census and passed 263 tests.

```sh
ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/overlord-research-route.test.ts test/research-shadow-ask.test.ts test/research-question.test.ts test/research-fetch-target.test.ts test/ledgers-secrets.test.ts test/single-definition/research-callers.test.ts
```

All six selected mutation sets passed. The normalized registered lookup and the two-rewrite fallback are pinned by
mutation rows; the budget test failed against a temporary partial-return mutant and passed after restoration. No new test
file or full-suite run. This round did not edit either migration.

## Fix round 8 — collapse whitespace in the storage lookup

The NFKC lookup spelling now collapses each Unicode `White_Space` run to one ASCII space before both the shared-mask and
registered-span checks. The registered check still inspects the original spelling too. Normalization is for inspection only;
if neither check needs a mask, the original text is kept. Four cases with harmless labels at the lookup ports failed before
the change on the real stored rows and passed after, with the counted refusal checked in each case.

The composed seed test and the shadow-policy case both failed with the seed-change producer forced false and passed after
restoration. The missing-generation-key test asks the lookup about unrelated text and distinguishes unmeasured from no
matches; it failed with the guard removed and passed after restoration. Removing the malformed-percent fallback or the
folded-span delimiter check separately also made its case fail. Both storage guards are now pinned in the mutation table.
The scoped slice passed 211 tests in three files; both selected mutation sets and the tests-inclusive server typecheck
passed. No new test file, migration change, or full-suite run.

**Carry for `w2r-masker-confusables`:** visual lookalikes and deliberate ASCII respellings, such as using underscores or
plus signs for spaces, are outside this storage rule. No code change for that ticket is included here.

## Round 8 land-sync

After #4255 landed, both file holders approved the exact six-file resolution against that base before the merge. The
resolved files match both approved packets. Against the branch's change, the merge moved the seed in the schema and five
tests and updated this note and the plan's slot references. Git shows those edits; the approvals and the run result below
come from the holder replies and the captured test output, respectively. The landed coordination migrations through 161
are byte-for-byte unchanged, and the former slot 160's research seed SQL is unchanged at 162. Private-store migration 5 did
not move. The limit-samples rewind now replays 37 entries, the auto-start rewind replays 156–162, and the run-close rewind
replays 54–162. The fixtures that keep the lane table remove the seed explicitly; the run-close fixture drops the table.

The focused run passed 458 tests in nine files. The ninth is `test/migration-slots.test.ts` (two tests). From `server/`:

```sh
ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/coord-db.test.ts test/limit-samples-store.test.ts test/run-close-switch.test.ts test/overlord-autostart-store.test.ts test/overlord-consent-store.test.ts test/migration-slots.test.ts test/overlord-research-route.test.ts test/research-shadow-ask.test.ts test/ledgers-secrets.test.ts
```

The tests-inclusive server typecheck passed. No full-suite run.

## Fix round 9 — one spelling on both sides of the lookup

The research lookup uses one function for saved operator values and submitted text: NFKC, strip mask ignorables, collapse
Unicode whitespace to ASCII spaces, then trim the edges. The fingerprint owner keeps the exact fingerprint and, when the
spelling differs, a tagged keyed fingerprint for the folded spelling on the same lane and generation. Only the research
lookup reads the tagged spelling; the transcript matcher and box fingerprint wire are unchanged. The storage policy still
checks the original text as well, and uses the trimmed spelling only for lookup. It projects a token match back onto the
original text; a cross-token or unmappable match still masks the whole field.

Before listening, the server reuses the operator slot reader and re-key write to add folded fingerprints for values saved
before this change. The file holder approved the two composition hunks against the measured main. If the startup read or
write does not complete, research storage fails closed for that process; transcript masking is unchanged. The startup check
has no retry loop, so restoring research lookup after an incomplete refresh requires a successful restart.

The existing budget still bounds both passes together. A field changed only by normalization can need the second pass (even
plain ASCII with doubled or edge spaces), and a folded fingerprint can add another byte length to check. Exhaustion can mask
an otherwise ordinary ask or seed and write a counted refusal; ten counted refusals in a rolling hour can throttle a later
plain ask. This round does not add a third pass or raise the budget.

Six composed write cases and the fingerprint reload case failed before the fix. The composed cases cover doubled spaces,
edge spaces, tabs, no-break spaces and copies with changed spacing. A separate space–ignorable–space case passes through
the real masker and write. With the startup wiring in place, the two test files passed 200 cases. The two selected mutation
sets killed all five other orders of the three spelling steps, the no-trim variant and the trimmed-offset projection variant.
The first final tests-inclusive server typecheck exited 137 under the shared test-slice memory cap; the isolated retry
exited 0, though the wrapper still reported a kill in the shared slice. No full-suite run.

The claim on the fingerprint test file reached its hard cap before the round 9 mail could be acted on. Claim history and
Git showed no intervening holder or tracked edit. The file was claimed again before editing; that was a new claim, not a
continuous re-chain. The other due claims were re-chained while live.

## Fix round 10 — page memory lands first and the fixture encodes every percent sign

#4364 landed on main at `6e248e6187` with page memory at migration 162. The research seed is now 163, with its SQL unchanged;
private-store migration 5 did not move. The limit-samples rewind replays 38 migrations, the auto-start rewind replays 156–163,
and the run-close rewind replays 54–163. The combined gate census keeps page memory's eight session-gated routes and the
research box-token route: 404 HTTP routes, 264 gated and 140 exempt, plus three websocket upgrades.

CodeQL alert 349 flagged a single-occurrence replacement in the escaped-seed test fixture. It now replaces every percent sign.
The existing fixture has one percent sign, so its bytes and assertions are unchanged. The earlier redaction bypass was not
replayed against the vulnerable base. The scoped migration and rewind suites passed 248 cases; the route census and
research route suites passed 720 cases. The tests-inclusive server typecheck passed. No full-suite run.

## Gaps and residuals, and what PRs 4 to 6 inherit

- **The facts reader's gaps (D-9353):** the git remotes' owners and repositories and the fleet box's own host name are not held
  by the server. PR 4 closes both (an agent read behind the existing whitelist) before its fetcher sends anything.
- **Measured empty lists (D-9352):** the blocklist and the public repositories, until PR 6 builds their Settings rows;
  `overlordOnly` until W4.
- **The address half (D-9351):** no seed is resolved in shadow; each seed's address verdict is recorded `unresolved`. PR 4's
  fetcher is `fetchTargetVerdict`'s first caller.
- **No live arm.** The row is gated and the door has only its shadow arm. PR 6 removes the gate text, adds the budget, the
  research log, the door process's `research_ask` row and the `ccrc-api` row, and the refusal words `research-budget`,
  `research-busy` and `research-unknown` with the code that answers them.
- **Question ids survive deletion, not a snapshot rollback.** `research_questions.id` is an `INTEGER PRIMARY KEY AUTOINCREMENT`.
  Retention and wipes do not reuse ids in the same database. Restoring an older snapshot can restore an older allocator state,
  so PR 6 must not treat a bare question id as unique across restores. No page, record or egress-refusal row id is cited outside
  its own table in this pull request.
- **CLAUDE.md is not updated here.** Its box-token bullet lists the Overlord's fenced doors one by one, and this pull request
  adds one (`POST /api/overlord/research`, a box-token lane in the EXEMPT table, its handler in
  `server/src/coord/overlordResearchRoutes.ts`, a lane source of its own for the census). The file was held by another run's
  claim while this one built, so the sentence is owed as a follow-up.
- **Second-lander counts.** The auth gate's route counts in `auth/gate.ts` and its test were moved by one here; a sibling pull
  request moves them too, and whoever lands second sums them. The three prose pins its holder asked for are applied.
