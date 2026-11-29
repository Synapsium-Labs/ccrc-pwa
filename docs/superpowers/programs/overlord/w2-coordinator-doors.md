# W2 coordinator request doors: task note

The task note of the W2 piece "Coordinator request doors": plan
[`w2-coordinator-doors.md`](../../plans/2026-11-16-overlord-w2/w2-coordinator-doors.md) Tasks 1 to 5, built in two stages.
It records what Step 0 measured on `main`, what was built, every departure by slug, and the mutation rows. The coordinator
folds it into the programme ledger; this pull request edits no plan, spec or ledger.

The design rule of the programme: these doors are the server's own, reached through the product's client, so the piece adds
no dependence on the coding harness.

## 1. Stage 1: Task 1, the vocabulary and the deciders

### 1.1 Step 0: what `main` held

Measured at `2912d2bfe2` (2026-11-28). The plan is a snapshot of 2026-11-16; where `main` differs, `main` rules.

| The plan's Task 1 item | On `main` |
|---|---|
| The four decline words and `two-counters` in `REQUEST_MOVE_REASONS` | Already there: request record A (#3609) added them as rows of `REQUEST_MOVE_REASON_MAP`. Nothing added. |
| `REQUEST_MOVE_FIELDS.counter` gains `counters` | Already there (#3609). Nothing added. |
| `dependency-cycle` (409) and `request-not-yours` (403) | Already in `shared/refusal.ts#OVERLORD_REFUSALS`. Nothing added. |
| `parseDoneTest` and `DoneTest` | Done tests A's, in `server/src/coord/doneTests.ts` and `shared/doneTests.ts`. Called, never restated. |
| `DECLINE_REASONS`, `READBACK_BOUNDS`, `FIRST_NEWS_MAX_MS` | Absent. Added. |
| `server/src/coord/requestAnswers.ts` | Absent. Created. |
| The time-port census | `server/src/coord/**` is not a time-port family, so the new file joins `TIME_PORT_FILES` (`shared/overlord*.ts` already matches a family). |

### 1.2 What was built

- **L0, `shared/overlordRequests.ts`**, one contiguous block at the end of the file and no new import: `DeclineReason` and
  `DECLINE_REASONS`, derived from the reason rows that `decline` may carry (`reasonsOfMove('decline')`), so the reason map stays
  their one key map; `isDeclineReason`; `FIRST_NEWS_MAX_MS` (seven days); `READBACK_BOUNDS` (outcome 200 characters, why and
  note 600, a proposal 2,048 UTF-8 bytes, first news in whole minutes, derived from `FIRST_NEWS_MAX_MS`).
- **L1, `server/src/coord/requestAnswers.ts`**, pure, with no clock and no I/O: `ackBodyOf`, `declineBodyOf`, `blockedBodyOf`,
  `failedBodyOf`, `counterVerdict` and `dependencyCycle`, plus `isRequestAnswerKebab`, the kebab census's guard derived from the
  file's declared lists. A counter's proposal is sized, then parsed by `parseDoneTest`, and the body carries the parse's test.
- **Tests:** `server/test/requestAnswerCases.ts` (the cases, shared with the mutation harness), `server/test/request-answers.test.ts`,
  and a new block in `server/test/overlord-requests-transitions.test.ts` (the decline reasons, the bounds, every move into
  `needs-you` carrying a reason, the counter's field).
- **Oracle discipline:** the cases' expected answers were written by a subagent from the plan and an interface note, without
  opening the decider, while the decider was written in parallel. Its first run against the decider was 128 of 128 green. The one
  disagreement, `counterVerdict(Infinity)`, was found in the subagent's report before that run and fixed in the decider, which
  answered `needs-you` where the interface says a count that is not finite reads as none.
- **The censuses:** the time-port census's `TIME_PORT_FILES` row; the coordination directory's kebab-token census (in the mail
  routes suite) admits the file's words through `isRequestAnswerKebab`; the floors file gains six keys at floor 1.

### 1.3 Departures, by slug

- **`own-sets-file`.** The plan puts the mutant sets in `server/test/sim/requestSets.ts`; they are in a new
  `server/test/sim/requestAnswerSets.ts`, spread into `MUTANT_SETS` beside the others, as each piece's sets file is.
- **`answer-detail-words`.** The plan gives each refusal's word only. Each refusal's detail is a kebab word: the field it names
  (`revision`, `outcome`, `done-test`, `first-news-in`, `why`, `proposed`, `reason`, `duplicate-of`, `note`, `depends-on`), `body`
  for a body that is not an object, `<field>-not-allowed` for a field the answer does not take, and `done-test-<why>` for a
  proposal the parser refused (RD6).
- **`text-bounds-are-too-large`.** A text past its character bound and a proposal past its byte bound answer `too-large`; every
  other fault, a number out of its range included, answers `bad-request`.
- **`blank-text-is-bad-request`.** An outcome, why or note that is empty or only white space is `bad-request`, as a missing one is.
- **`ack-takes-one-answer`.** An accept that also carries a top-level `proposed` is `bad-request` `proposed-not-allowed`, and a
  counter that also carries `firstNewsIn` is `bad-request` `first-news-in-not-allowed`: the read-back accepts or counters, and a
  counter carries no promise (RD5).
- **`cycle-path-is-shortest`.** RD11 says the answer carries the path. It is the blocking request, then the shortest walk from the
  dependency back to it (breadth first, the block's two added edges read first).
- **`bounded-visited-mutant`.** The plan's "drop the visited set: the planted cycle case times out or reds" cannot time out: the
  harness imports each mutant into the same process as the floors run, so an endless walk would hang the floors run. The mutant drops the set and caps the
  queue at 5,000 instead, and a diamond ladder case (20 layers, 2^20 walks, the start reached only at the end) reds it.
- **`counter-entries-in-stage-2`.** RD6's stored entry (`at`, `owner`, `proposed`, `why`) and the count of the current owner's
  entries are built with the `ack` door, in stage 2.

### 1.4 Three departures argued against the plan's words

The coordinator asked for these three to be settled before a door or a client verb spells their words.

- **`ack-takes-one-answer`.** The plan's table makes `firstNewsIn` required "with `accept`", says a counter "moves `counter` and
  carries no promise: the next step is the Overlord's re-relay" (RD5), and lists "an accept with a `proposed`" as a case of its
  own in Task 1 Step 1, so the plan already treats the two answers as exclusive. A body that carries both is ambiguous: accepting
  it would silently drop half of what the coordinator sent, either a promise that no counter can keep or a proposal that an
  accept never stores. The `-not-allowed` detail tells the coordinator which half to remove, under the plan's one word,
  `bad-request`.
- **`text-bounds-are-too-large`.** RD6 gives the one explicit rule: a proposal "of at most 2,048 bytes (`too-large` past it)",
  and `too-large` is the generic 413 (`shared/refusal.ts`), a payload-size answer. The plan's signatures agree:
  `blockedBodyOf`, which has no text, answers `bad-request` only, while the three deciders that carry a text may also answer
  `too-large`. So the outcome's 200, the why's and the notes' 600 characters, and the proposal's 2,048 bytes answer `too-large`
  past their bound, and a value out of range, such as a first news of 10,081 minutes (RD5's "1 to 10,080"), is a wrong value,
  not a large payload, so it is `bad-request`.
- **`blank-text-is-bad-request`.** The plan bounds each text as "1 to 200 characters" or "1 to 600 characters" (RD5, RD6, RD9), so
  an empty one is already out. A text of white space alone meets the plan's letter but none of its purposes: the outcome is "the
  outcome in the owner's words" and "becomes the request's news line", a `why` is what the Overlord reads to re-relay, and
  `failed`'s note becomes the close note. A blank one would write a news line or close note that says nothing. This is stricter
  than the plan's letter, but nothing the plan admits is refused for any other reason, and the text is stored exactly as sent,
  never trimmed.

### 1.5 Mutation rows

Every mutant is killed. Each set's key is `server/src/coord/requestAnswers.ts#<decider>`, at floor 1.

| Decider | Mutants | Killed | The plan's mutant, and the case that reds it |
|---|---|---|---|
| `ackBodyOf` | 18 | 18 | A2, a first news of 10,081 minutes: "firstNewsIn of 10080 passes and 10081 is bad-request first-news-in". A1, the proposal not parsed: the `done-test-<why>` cases |
| `declineBodyOf` | 6 | 6 | |
| `blockedBodyOf` | 4 | 4 | |
| `failedBodyOf` | 3 | 3 | |
| `counterVerdict` | 3 | 3 | C1, `counterVerdict(1)` answers `stay`: "one earlier counter from the owner moves the request to needs-you" |
| `dependencyCycle` | 5 | 5 | Y1, the owner edge dropped: the own-programme case, then the R1 and R2 case. Y2, the visited set dropped: the diamond ladder |

### 1.6 Held files, edited on their holders' yes

Each hunk went to its holder as a diff against `main` before the file was touched, and was applied as sent.

| File | Holder's yes | What the hunk adds |
|---|---|---|
| `shared/overlordRequests.ts` | request ids A (#3656) | The L0 block at the end. #3656 also appends at the end, so the absorb keeps both blocks, theirs first. |
| `server/test/single-definition/time-ports.test.ts` | done tests B1 | One `TIME_PORT_FILES` entry at the end. |
| `server/test/mail-routes.test.ts` | done tests B1 | One import and one guard line after the request record's. |
| `server/test/sim/mutation-floors.test.ts`, `mutation-floors.json` | chat B | One import, one spread, six keys at the end. |

The W2 follow-up piece has a yes for the same places in the time-port, mail routes and floors files; whichever lands second
keeps every side's lines.

### 1.7 What ran

Each file alone through the fleet test wrapper, two workers, fixture homes only: the new suite (128), the transitions suite
(32 at stage 1; 36 since the second merge brought the relay's four), the request record's policy (79) and store (34) suites, the done test parser's policy (45) and vocabulary (6) suites, the
mail routes suite (62), the time-port census (94), the single-definition directory (51 files, 1,689), the rings directory
(12 files, 135, wire totality and shared imports among them), growth (63), and the floors' six new keys (6 of 460, the rest
skipped by the filter). The server source type check is clean. The whole tests project was killed by the test slice's memory
cap, so a project narrowed to the seven changed test files was checked instead, and it is clean.

## 2. Stage 2: Tasks 2 to 5, the four doors

Built on the coordinator's GO, after one merge of `main` at `4245adbdea` (request ids A, #3656, and chat B, #3632, on it). The
merge met two keep-both conflicts at the end of two files: `shared/overlordRequests.ts` (request ids A's two constants first, this
piece's block after) and the time-port census (the request shortlist's two entries first, this piece's after).

### 2.1 Step 0 again, on the merged tree

| The plan names | On the merged tree |
|---|---|
| `stampRequestNewsInTx`, `requestOwnerOf`, `requestById` | Request ids A's, in `overlordRequestStore.ts`; the owner rule is `requestMail.ts#requestOwnerReadOf`, with its one detail `requestNotYoursDetail` and `REQUEST_UNREAD_DETAIL`. Used as they are. |
| `planRequestMoveInTx`, `applyRequestMoveInTx(db, plan, actId)` | As the plan says. |
| `gatherDecisions(deps, { rows, fields, refs })` | Decision model A's, in `decisionModelAsk.ts`; it throws inside a transaction, and it decides off, hosted and shadow itself. Its deps reach `registerCoordRoutes` as `deps.decisions.ask`, so `index.ts` is not touched. |
| `requestRoutes.ts` | Absent: this piece creates it, with every census site. |
| `dependencyEdges` | Absent: added to the request store, on its holder's yes. |
| `claimsProgramme` | It reads the programme's stored binding (programme lifecycle W1, D-8983), not an open run. |
| `overlord-route-v1` | Not a server capability yet, so every door answers `capability-missing` today. |

### 2.2 What was built

- **L4, `server/src/coord/requestRoutes.ts`:** `registerRequestRoutes` and the four doors, `POST /api/requests/:id/ack`, `decline`,
  `blocked` and `failed`, in the order of RD1: the box token as each handler's first statement; `overlord-route-v1` in the
  server's words (501 `capability-missing`); not configured; the path's id and the pair; the masked body through its decider;
  attribution; for `ack`, the read-back's ask; then one `tx()` that reads the request, holds the caller to its owner, decides
  and writes. A read that throws inside it is `run-unreadable`; any other throw rolls it back and answers 500 `internal`, logged
  with ids alone. Registered by one line in `registerCoordRoutes`.
- **L1, more of `requestAnswers.ts`:** `maskAnswerBody`, `readbackAsk`, `ownerCounterCount`, `declineNewsOf`, `dependsOnNode` and
  `ownerMoveAnswer` (the one decider of a refused plan's word), so the doors decide nothing.
- **L3:** `dependencyEdges` in the request store.
- **The client:** four rows in `ccd/ccrc-api`, `request ack|decline|blocked|failed <id> --json -`, the pane's pair appended last
  by the `calls.record` rule, and a gate after the timers' gate that refuses them unsent while a current cap file omits
  `overlord-route-v1`.
- **The coordinator skill's references:** one paragraph in `ccd/coordinator-skill/references/api.md`, "**Answering a request.**",
  placed before "**Landing writes.**" (the landing block is pinned whole up to the next heading). No clause of the skill changes.
  The Overlord skill's references name none of these doors, so nothing there changes.
- **Tests:** `request-ack-door.test.ts` (48), `request-owner-moves.test.ts` (108) over `requestDoorHarness.ts`, a real
  `coord.db`; `ccrc-api-request-doors.test.ts` (14), the client's gate and splice.

### 2.3 Departures, by slug

- **`report-before-the-programme-ends`** (RD13). `claimsProgramme` now reads the programme's stored binding, so a run's close no
  longer ends the coordinator's hold: the doors answer `request-not-yours` once the programme has ended, not after its last run
  closes. The tests pin both, and the references' line says "before your programme ends".
- **`cycle-answer-names-no-path`.** RD11 says the cycle is found with its path. The door's answer names no path: a cycle can run
  through another programme's requests, and a door never says what another programme holds (H23). The decider still returns it.
- **`readback-reads-citations-through-the-boot-reader`.** The read-back's `request` field is the request's cited message ids, and
  the catalogue requires it in the fields as well as the refs (an empty list is an empty field). The ids are read through the
  store's existing reader of every citation, `citedMessagesForBoot`, filtered to the request, because request ids B's one reader of
  a request's citations, `requestCitationsOf`, is not on `main` yet and its holder asked for no second reader. When it lands, the
  door's one line swaps to it. An unmeasured read asks nothing and is logged.
- **`request-doors-hold-the-handle`.** The doors run the request record's in-transaction writers inside one `tx()` over
  `coord.db`, as the mail door in `routes.ts` does, so `requestRoutes.ts` joins the core vocabulary's handle holders.
- **`server-caps-defaulted`.** RD2's `serverCaps` is optional and defaults to `SERVER_CAPS`, so the registration in `routes.ts`
  is one line; a test widens it.
- **`decline-carve-out-in-the-closed-client`.** The closed-client suite forbids the client text from spelling `/decline` (the
  operator's item decline, D-8076). The coordinator's own `/api/requests/{id}/decline` is another door, taken out by its whole
  path before that check.
- **`own-client-test`.** The client's gate and splice are held by a new suite of their own; the shared client suite gains only
  its rows, its counts and the paned list.

### 2.4 The mutation rows of the doors

Each mutant on a scratch copy of the tree, against its door suite. Every one is killed.

| Mutant | Cases red |
|---|---|
| The owner check removed (Task 2) | 3 |
| An unknown id answers `not-found` (Task 2) | 1 |
| The revision not compared (Task 2) | 7 |
| The decision model asked inside the transaction (Task 2) | 4 |
| A mark in the answer (Task 2) | 9 |
| The second counter stays routed | 5 |
| The cycle not checked | 8 |
| An unknown dependency accepted | 2 |
| The dependency edges read before attribution, outside the transaction (Task 3) | 3, the race cases |
| A second `'server'` move in the doors' file (Task 4) | the move-callers census, 2 |

### 2.5 The second merge, the held files and the counts

- **The second merge** (the coordinator's order): the probe against `main` at `4566d9819c` (the relay's first part, #3685) was not
  clean, so `main` was merged once more. Two keep-both conflicts: the request transitions suite (this piece's describe block,
  then the relay's) and the floors runner (this piece's import and spread, then the relay's).
- **Held files**, each edited only on its holder's yes, as sent: the request store and `coord/routes.ts` (request ids B), the
  client suite (the macOS reds piece), the gate, the auth gate suite and the box-token census (overlaps B), the l4 ring row,
  `README.md` and the closed-client suite (act reads A), `ccd/ccrc-api`, `CLAUDE.md` and the claimant census (overlord-v1), the
  request-move callers and the core vocabulary (the follow-up). Request ids B declined a second reader of a request's
  citations, so none was added.
- **Counts, before and after:** routes 347 to 351 (the HTTP half 344 to 348, exempt-HTTP 120 to 124, gated 224 unchanged); files
  that register routes 35 to 36; box-token lanes 109 to 113 (machine lanes 106 to 110); client rows 105 to 109; cap-reader calls
  in the client 7 to 8. #3748 and #3755 move the same route and lane lines and the client count, and the overlord-v1 piece the
  claimant census's guard line: whichever lands second re-derives them.
- **Process:** one edit of this note in stage 1 was made by a script (renumbering its headings), against the brief's first
  sentence. A census subagent edited a scratch copy of the box-token census with `sed`; the file in this tree was edited with the
  Edit tool from that copy. One mail of mine was refused by the test-slice hook for a word in its text, and was sent again in
  plain words.
- **No dependence on the harness:** these doors are the server's own, reached through the product's client.

### 2.6 The fast run's two reds, the closed-client suite and the judge

- **Two census suites not run before the first push**, both red on its fast run and both this piece's defects:
  `overlord-other-lanes-census` (every write door in exactly one class: the four doors gain `programme-ownership` rows) and
  `token-shared` (the seven-day holders: `FIRST_NEWS_MAX_MS` joins as the twenty-third separate quantity, ruled separate by the
  coordinator, on its holder's yes). Both are fixed in the second push, and every census and single-definition file was run
  alone before it.
- **The closed-client suite, exactly:** two edits. The route count moves 105 to 109, with one sentence naming the four rows. The
  check that the client text never spells `/decline` now reads the text with the one whole path `/api/requests/{id}/decline`
  taken out first: that path is the coordinator's own decline of a request it owns, not the operator's item decline (D-8076).
  No assertion was removed or loosened: the row check (no client row reaches `/api/items/:id/act` or `/decline`) is unchanged,
  and the text check still refuses `/decline` and `/act` anywhere else in the client.
- **The judge's `rules-mixed`:** the doors, the instructions file's sentence the box-token census checks against them, and the
  reference that tells a coordinator how to call them are one change, so this pull request is not split (the coordinator's
  ruling).

## 3. Fix round 1 (review 4327, ruled)

- **F1:** the coordinator skill reference's "Answering a request" paragraph names `revision` for the decline door, and was read
  again against the four body deciders: every field of each door, required or optional, its bound, and each refusal word a body or a
  transition can cause (`too-large`, `bad-request`, `bad-transition`, `request-not-yours`, `reference-unknown`, `dependency-cycle`,
  `capability-missing`). It now says `capability-missing` comes from the client, unsent, on a current cap file, and otherwise
  from the server, which writes nothing.
- **A1:** the failed door's note is bounded by the store's own `REQUEST_BOUNDS.closeNoteChars`, no second literal; a door case
  sends a note of exactly that bound (it passes) and one character longer (`too-large`, never 500). The failed decider's mutant
  F2 now mutates that bound.
- **A2:** three stale lines: the request store's news writer names both its callers (header and doc); the gate's exempt reason
  for the ack door says an accept records it and a counter records the proposal and leaves the request `routed`, and the owner's second counter moves it to `needs-you`; the client's
  header names the request rows among the cap-gated families.
- **A3:** the two figures of this note corrected above (the transitions suite's count, and how the floors harness loads a
  mutant).
- **The landing merge:** `main` at `33eb67a4ae` (#3748), keep-both on the count lines of the gate and the auth gate suite, every
  count re-derived and confirmed by its census on the merged tree: routes 348 to 352, the HTTP half 345 to 349, exempt-HTTP 120 to
  124, gated 225 unchanged; box-token lanes 109 to 113; client rows 105 to 109.

### 3.1 Known limits

- **A new owner sees the earlier owner's entries** (N1). A door answers the whole request row, as the plan specifies, so after a
  route elsewhere the new owner's answers carry the earlier owner's counter entries (each with its owner, its masked why and its
  proposed test) and, until the new owner's own news replaces it, the earlier owner's news line. The counter rule counts only the
  current owner's entries (a case pins both). Whether a projection is wanted is the coordinator's ticket.
- **A read-back ask can precede a refusal** (N2). The ack door asks the read-back before its transaction, as the plan orders, and
  checks the revision and the state inside it, so a stale ack, or one on a request that is not `routed`, still asks the
  read-back when a row is armed in shadow (a reservation and a record, then 409). Every row ships off.
- **A decline's note is cut in the news** (N3). A decline note may hold 600 characters (RD9), and the one news writer cuts the
  line at `REQUEST_NEWS_CHARS` (200); a decline that names `duplicateOf` with no note writes "duplicate of request <id>" alone.
  This piece reads RD9's "led by" as covering that bare line.
- **The ack's ownership read before the read-back** (N8, slug `readback-asks-only-for-an-owned-request`): the ack door reads the
  request's owner once outside its transaction to ask the read-back only for a request the caller owns, and the transaction
  holds the caller to its owner again (a TOCTOU re-check, not a second rule).

## 4. The landing merge (the coordinator's GO, after #3700)

- **One merge** of `main` at `64fdbe6e92` (#3700, the act journal, and done tests B before it): five keep-both conflicts. The gate's
  count lines, re-derived and confirmed by the censuses on the merged tree: routes 349 to 353, the HTTP half 346 to 350, exempt-HTTP
  120 to 124, gated 226 unchanged. The seven-day census: done tests B's request measures window is the twenty-third, the
  first-news bound the twenty-fourth. The move callers: done tests B's lane row beside the doors' row and carve-out. The core
  vocabulary: the act journal's three files beside `requestRoutes.ts`.
- **Done tests B under the doors:** the move writer now runs its follow-on step after each move, so a block on a dependency that
  has already ended is carried on by the server in the same transaction (a request that ended badly takes it to `needs-you` with
  `dependency-ended`), as RD10 left to done tests. The owner-moves case for an ended dependency now asserts that. A door's answer
  lists its own moves; the row it returns is read after the follow-on, so it shows the state the request reached.

## Corrected on the programme's ledger PR after review 4339 (2026-11-29)

The second review (round 2, narrow, at 6c85db8deb) found nothing that held the landing (call 2253). These wording points
are corrected here:

- F1: the fix-round A2 line no longer says a counter moves the request to `counter`; a counter leaves it `routed`, and the
  owner's second counter moves it to `needs-you`.
- F3: the fix-round F1 line no longer claims every refusal word a door answers; it says the words a body or a transition can
  cause. The doors can also answer `run-unreadable` (nothing written), which the skill reference does not yet explain.
