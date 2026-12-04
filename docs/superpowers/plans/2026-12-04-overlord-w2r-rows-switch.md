# Overlord W2r PR 3: the rows and the switch, with the ask door in shadow (C93, C95) (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief.

**Goal:** The research lane gets its rows, its Shadow lanes switch and its first door, with nothing able to leave. The
private store gains `research_questions`, `research_pages` and `research_records`, their one table of moves, retention and
a wipe form. The Shadow lanes card gains the `overlord-research` row, shadow only, behind a static gate text whose Live the
door refuses `lane-gated`, and `sign-in-unarmed` while sign-in is dark. The Overlord's ask door, `POST
/api/overlord/research`, runs every check PR 2 built, counts and throttles its egress refusals, records the question with
each verdict and answers `research-shadow` with the question's id. It has no fetcher, no host and no body: those are PRs 4
and 5.

**Architecture:** L0 vocabulary in `shared/research.ts` (states, moves, causes, the answer word) and one row in
`shared/lane-arm.ts`. Three pure L1 deciders in C5: the shadow ask's verdict, the egress throttle and the retention cutoffs.
One L3 facts reader in C5 that measures what the checks are asked against. One migration of the private store (OM, L3) and
one seed migration of `coord.db`. One L4 routes file in C5, behind the Overlord gate as a fenced row with no act. The
response lane's existing pass (§9.4 rule 10, "the same setting and sweep") gains the research deletions through its port.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.9 (C88 to C95, Tables 3.9a to 3.9e), §9.4 rules 7, 10
and 11, and §14's list "R24's pull requests, guards first", item 3, which is this pull request's scope; items 4 to 6 read for
the seams this pull request leaves. PR 1, the reader doors (C94), merged as #4157. PR 2, the guards, merged as #4259; its
plan is `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md` and its note `docs/superpowers/programs/overlord/w317-guards.md`.

**Harness:** This piece adds no dependence on the coding harness. The door, the rows, the checks, the throttle and the
retention are product code; nothing here starts a session or reads a transcript.

## In short

- **Two migrations, numbered in two separate sequences.** The private store's schema is its own list
  (`OPERATOR_MODEL_MIGRATIONS`, `server/src/operatorModel/schema.ts`), highest 4 on `main`, so its tables are private-store
  migration **5**; no open pull request touches that list. The Shadow lanes row is a seed of `lane_arm_settings` in
  `coord.db` (`MIGRATIONS`, highest 157 on `main`), so its seed is coord.db migration **158, provisional**: #4222 holds 158,
  #4232 159 and #4244 and #4255 160 and above, and I renumber at land-sync on the coordinator's word.
- **The rows.** `research_questions` (the question, every check's verdict, its state through `RESEARCH_MOVES`),
  `research_pages`, `research_records`, and `egress_refusals` (the count the throttle reads, shared with W2's relay), all in the
  private store. In this pull request only the ask door writes, and only `research_questions` (state `recorded` or
  `refused`) and `egress_refusals`. Pages and records get their writers in PRs 4 and 5.
- **Retention and wipe.** Questions and records are deleted past the response rows' retention setting (180 days by
  default), pages past 7 days, on the response lane's existing pass. A wipe form deletes every research row in one
  transaction; W4's "wipe everything" is its caller.
- **The switch.** `overlord-research` on the Shadow lanes card, seeded `shadow`, with a gate text. Live refuses `lane-gated`
  while the text stands, and `sign-in-unarmed` is pinned separately with the gate lifted through the decider's seam. PR 6
  removes the text.
- **The ask door, in shadow.** Fenced (the generation's act key, `others: 'refuse'`), verb class `operate`, no act row,
  refused at rung `off`, a read-ledger line with outcome `research-shadow`. Every check runs; the answer is always
  `research-shadow` and the id, never a check's word (question 4). No DNS lookup, no fetch, no body, no budget spent.
- **Census.** Every new file is placed in the box-token, gate, door, ring and research-caller censuses, and the literal
  `'overlord-research'` gets one named second home, the frozen seed migration.

## Measured on `main` (`9cae64b647a8dd6b257ab83467fe2777330bbadf`)

| Name | Where | What it is today |
|---|---|---|
| `OPERATOR_MODEL_MIGRATIONS` | `server/src/operatorModel/schema.ts` (L3, OM) | four entries: messages and the read ledger, the private-name list, `offRecord`, `overlord_replies`. Pinned at 4 by `operator-model-store.test.ts` and `private-names-store.test.ts` |
| `MIGRATIONS` | `server/src/coord/schema.ts` | 157 entries; lane rows are seeded `INSERT OR IGNORE INTO lane_arm_settings … 'shadow', 0` (152's precedent, #4222's form) |
| the rewind fixtures | `server/test/overlord-consent-store.test.ts`, `server/test/overlord-autostart-store.test.ts` | each undoes every later coord.db entry before it reopens; #4222 undoes its lane row with a `DELETE FROM lane_arm_settings WHERE lane = …` |
| `LANE_ARM_LANES`, `LANE_ARM_TEXT.rows[lane].gate`, `LANE_ARM_SHADOW_LOGS` | `shared/lane-arm.ts` (L0) | fourteen rows; a non-null `gate` disables Live on the card and in the door; `LANE_ARM_SHADOW_LOGS` is total |
| `decideLaneArmPost` | `server/src/coord/laneArm.ts` (L1) | `bad-request`, then `lane-gated` (409, gate text in `detail`), then `sign-in-unarmed` (403), then the row refusals; takes an optional `gate` for tests |
| `laneArmRowViewOf(lane, setting, gate).live` | `server/src/coord/laneArm.ts` | the one reader of "is this lane live"; an absent, unreadable or unknown row reads shadow |
| the response lane's `retain` | `server/src/responses/lane.ts` (L4) | reads `responseRetention()` (coord.db settings, 180 days by default, 14 to 3,650); an unreadable setting deletes nothing (slug `retention-unreadable-deletes-nothing`) |
| a wipe of the private store | nowhere | no wipe or forget door exists; "wipe everything" is W4's (§9.4 rule 11) |
| the egress count and throttle | nowhere | W2's relay has deciders only; whichever lands first builds them (§14). No values in the spec |
| `egress-refused` | `shared/refusal.ts` (403), Table 11.6 | already names "research ask (W2r PR 3)" in its door column (PR 2) |
| the fenced-door form | `server/src/coord/overlordNamePoolRoutes.ts`, `overlordDoors.ts`, `overlordGate*.ts` | box token in `onRequest`, then `deps.gate(…, '<row key>', …)`; a `write: true` row is fenced; `ladderClass: 'other'` refuses `overlord-off` at rung `off`; `act: null` skips the act ceiling |
| `runOverlordRead`, `READ_DOOR_MAP`, `READ_CEILINGS` | `server/src/coord/overlordRead.ts`, `shared/operatorMessages.ts`, `shared/overlordInbox.ts` | the read ledger's one writer; an `answer` outcome is recorded and not counted against the ceiling |
| the operation-key dedupe | `server/src/coord/overlordOpKey.ts` | looked up only for a row with an act; a row with `act: null` is never deduped by it |
| `researchQuestionVerdict`, `fetchUrlVerdict`, `fleetNameHits` | `server/src/coord/research*.ts` (L1, C5) | no caller; `RESEARCH_CALLERS` is empty and pinned (`research-callers.test.ts`) |
| `FetchUrlFacts` | `server/src/coord/researchFetchTarget.ts` | `consoleHosts`, `blocklist`, `fleetNames` each a list or `'unmeasured'` (which refuses); `privateNames`; `publicRepositories`; `maskChanges`; `overlordOnly` |
| the facts' sources | various | private-name list: `readPrivateNameList` (`nameListRead.ts`); masker: `SecretMasker.maskText` plus `redactShapedCount('egress', …)`; console: `cfg.origin`, `cfg.rpId`; fleet names: no reader; blocklist and public repositories: no Settings row; `overlord-only` entries: none until W4 |
| the literal `'overlord-research'` | `research-callers.test.ts` | spelled in one source only, `shared/research.ts` |
| `PRIVATE_TABLES` | `server/test/operator-message-readers.test.ts` | a source scan: no file outside `server/src/operatorModel/` names a private table in a string |

## Files, ring and context

| File | Ring, context | Change | Task |
|---|---|---|---|
| `shared/research.ts` | L0, C5 | `RESEARCH_STATES`, `RESEARCH_MOVES`, `RESEARCH_FAIL_CAUSES`, `RESEARCH_SHADOW`, the retention and throttle starting values | 1 |
| `server/src/coord/researchAsk.ts` (new) | L1, C5 | `researchMoveVerdict`, `researchShadowAskVerdict` | 1, 6 |
| `server/src/coord/egressThrottle.ts` (new) | L1, C5 | `egressThrottleVerdict` (shared with W2's relay) | 4 |
| `server/src/coord/researchRetention.ts` (new) | L1, C5 | `researchRetentionCutoffs` | 3 |
| `server/src/operatorModel/schema.ts` | L3, OM | private-store migration 5 | 2 |
| `server/src/operatorModel/researchStore.ts` (new) | L3, OM | the research tables' one writer: insert, move, the egress count, retention deletes, the wipe form | 2, 3, 4 |
| `server/src/coord/researchFacts.ts` (new) | L3, C5 | measures `FetchUrlFacts`: fleet names, console hosts, the name list, the mask | 5 |
| `shared/lane-arm.ts` | L0 | the `overlord-research` row, its gate text and shadow log | 7 |
| `server/src/coord/schema.ts` | L3, C5 | coord.db migration 158 (provisional): the lane's seed | 7 |
| `server/src/coord/overlordResearchRoutes.ts` (new) | L4, C5 | `POST /api/overlord/research`, shadow only | 8 |
| `server/src/coord/overlordDoors.ts`, `shared/operatorMessages.ts`, `shared/overlordInbox.ts` | L1/L0 | the door's row, its read-door word and its ceiling | 8 |
| `server/src/server.ts` | L5 | registers the routes file | 8 |
| `server/src/auth/gate.ts` | L4, auth | the EXEMPT row (box-token machine lane) and its counted prose | 8 |
| `server/src/responses/lane.ts` and its port wiring | L4, C6 | the pass also deletes research rows past their cutoffs | 3 |
| tests (new): `research-moves.test.ts`, `research-store.test.ts`, `research-retention.test.ts`, `egress-throttle.test.ts`, `research-facts.test.ts`, `research-shadow-ask.test.ts`, `overlord-research-route.test.ts`, `overlord-research-lane-arm.test.ts`; sets in `server/test/sim/researchSets.ts` | test | the cases and mutants | 1 to 8 |
| tests (edited): `operator-model-store.test.ts`, `private-names-store.test.ts`, `operator-message-readers.test.ts`, `coord-db.test.ts`, `continuity-generations-store.test.ts`, `lane-arm-route.test.ts`, the two rewind fixtures, `research-callers.test.ts`, `box-token-census.test.ts`, `auth-gate.test.ts`, `overlord-doors-census.test.ts`, `overlord-gate-census.test.ts`, `overlord-gate-doors.test.ts`, `overlord-inbox-vocab.test.ts`, `rings/fastify-l4.data.ts`, `responses-lane*.test.ts`, `sim/mutation-floors.json` | test | each one a new row, table or door reds | 2 to 8 |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | spec | Table 11.6's `lane-gated` row; the rows of Tables 11.1a to 11.1e for the pieces built here; Table 11.5b's ask ceiling and the throttle's values | 9 |
| `docs/superpowers/programs/overlord/w325-rows-switch.md` (new) | note | what the ledger should learn | 9 |

## Claims (read from the claims list at 2026-12-04, before any edit)

Free now, to take at the go in one claim: every file above except those below.

| Claim | Holder | Path | Plan |
|---|---|---|---|
| 9204 | linear hierarchy rollout | `server/src/coord/schema.ts` | peer packet with the one appended entry before the edit |
| 9134 | linear hierarchy rollout | `server/test/coord-db.test.ts` | peer packet: the two counts and the seed list |
| 9211 | the ask list (#4222) | `shared/lane-arm.ts`, `server/test/lane-arm-route.test.ts` | peer packet: one row, one case; I rebase onto #4222's row order at land-sync |
| 9231 | the ask list (#4222) | the two rewind fixtures | peer packet: one `DELETE` line each |
| 9133 | Flows engine live B (#4232) | `server/test/continuity-generations-store.test.ts` | peer packet: one id in the lane list |
| 9190 | auto-start PR 3 (#4255) | `server/src/server.ts` | peer packet: one registration line |
| 9243 | programme docs B2 (#4233) | `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | peer packet: one EXEMPT row and the counts |

Each packet goes to the holder only (peer protocol); the coordinator is copied only if a holder is silent.

## Tasks, in build order

Each task is red first: its test is written and run against the tree before the code, and must fail for the stated reason.
Each decider's mutation rows join `RESEARCH_MUTANT_SETS` in `server/test/sim/researchSets.ts` with a floor of 1 in
`mutation-floors.json`; a guard outside a decider (a census, the store's SQL, the route's order) is proven with the
coordinator's mutation runner. Every test runs through `ccrc test -- …`.

### Task 1. The vocabulary and the moves

- [ ] `shared/research.ts` gains: `RESEARCH_STATES` (`recorded`, `refused`, `queued`, `running`, `answered`, `failed`,
  `withdrawn`); `RESEARCH_MOVES: Record<ResearchState, readonly ResearchState[]>` (`queued → running | withdrawn`,
  `running → answered | failed | withdrawn`; `recorded`, `refused`, `answered`, `failed`, `withdrawn` are terminal; an ask
  inserts at `recorded` in shadow or `refused`, and at `queued` live); `RESEARCH_FAIL_CAUSES` (`deadline`, `host-unmet`,
  `record-malformed`, the spec's three); `RESEARCH_INSERT_STATES` (`recorded`, `refused`, `queued`); `RESEARCH_SHADOW =
  'research-shadow'`; `RESEARCH_RETENTION.pagesDays = 7`; the throttle's starting values (question 5).
- [ ] Red: `research-moves.test.ts`: every state is placed once (inserted, a source of a move, or terminal), `failed` needs
  a cause and no other state takes one, a move from a terminal state refuses, a move not in the table refuses, and the
  table equals the spec's list of seven states.
- [ ] `researchMoveVerdict(from, to, cause)` in `researchAsk.ts`, pure.
- **Mutation rows (RA-MOVE-1..5):** allow `running → queued`; allow a move from `answered`; accept `failed` without a cause;
  accept a cause on `answered`; drop `withdrawn` from `queued`'s moves → red each.

### Task 2. The private store's tables (migration 5)

- [ ] Red: `research-store.test.ts` and the version pins (`operator-model-store.test.ts`, `private-names-store.test.ts`: 4 →
  5, and the "this build knows" warning case at 6). Cases: a fresh store has the four tables with the columns below; a
  store at 4 reaches 5 with its rows kept; an insert answers the id; a move goes only through `RESEARCH_MOVES` (the SQL's
  `WHERE state IN (…)` built from the table, so a refused move changes no row and answers what it decided, the
  `writeDeliveries` form); a second insert with the same generation and operation key answers the first id and writes
  nothing (question 6).
- [ ] Migration 5, additive, no `CHECK` on a word (a newer build's word must not stop an older build opening the file):
  - `research_questions (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, generation TEXT, opKey TEXT, mode TEXT NOT NULL,
    ask TEXT NOT NULL, fields TEXT NOT NULL, seeds TEXT NOT NULL, verdicts TEXT NOT NULL, state TEXT NOT NULL, cause TEXT,
    settledAt INTEGER, fetches INTEGER NOT NULL DEFAULT 0, searches INTEGER)` with an index on `at` and a unique index on
    `(generation, opKey) WHERE opKey IS NOT NULL`;
  - `research_pages (id INTEGER PRIMARY KEY, questionId INTEGER NOT NULL, at INTEGER NOT NULL, url TEXT NOT NULL, host TEXT
    NOT NULL, status TEXT NOT NULL, reason TEXT, sha256 TEXT, text TEXT, cut INTEGER NOT NULL DEFAULT 0)`, indexed on
    `questionId` and `at`;
  - `research_records (id INTEGER PRIMARY KEY, questionId INTEGER NOT NULL, at INTEGER NOT NULL, attempt INTEGER NOT NULL,
    record TEXT NOT NULL, verdict TEXT NOT NULL)`, indexed on `questionId`;
  - `egress_refusals (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, door TEXT NOT NULL, throttled INTEGER NOT NULL DEFAULT 0)`,
    indexed on `at`; no text, no check word (the count is all it holds).
- [ ] `researchStore.ts`, the one writer: `insertResearchQuestion`, `moveResearchQuestion`, `recordEgressRefusal`,
  `egressRefusalsSince`. `operator-message-readers.test.ts`'s `PRIVATE_TABLES` gains the four names, so no file outside
  `server/src/operatorModel/` spells them (its planted-violation check covers the new alternative).
- **Mutation rows (by the runner):** drop the move's state guard → the refused-move case reds; drop the unique index → the
  retry case reds; drop a table from `PRIVATE_TABLES` → the planted case reds.

### Task 3. Retention and the wipe form

- [ ] Red: `research-retention.test.ts` over `researchRetentionCutoffs(now, retention)`: questions and records before `now
  - days`; pages before `now - 7 days` whatever the setting; an unreadable setting gives no question cutoff and still the
  page cutoff (pages hold web text and never depend on the setting; the slug `retention-unreadable-deletes-nothing` keeps its
  meaning for the rows the setting governs).
- [ ] Red: `research-store.test.ts`: `deleteResearchThrough(cutoffs)` deletes, in one transaction, the pages and records of
  every question older than the question cutoff, then those questions, then every page older than the page cutoff, and the
  egress count older than a day; a newer row stays. `wipeResearchInTx(db)` deletes every row of the four tables, in the
  caller's transaction, and a census case pins that its table list equals the migration's (so a fifth table reds it).
- [ ] Red: the response lane's suite: one pass calls the research deletion with the cutoffs, after its own deletion and in
  its own `try`, so a research failure never stops the response rows' retention, and an unreadable setting deletes no
  question but still deletes old pages. Question 2 decides the place.
- **Mutation rows (RA-RET-1..4):** pages at the setting's age; questions deleted on an unreadable setting; records kept past
  their question; the wipe's table list missing one → red each.

### Task 4. The egress count and throttle

- [ ] Red: `egress-throttle.test.ts` over `egressThrottleVerdict(refusalsInWindow, values)`: under the cap passes; at the cap
  answers `throttled`; the window is rolling (a refusal older than the window does not count); a throttled ask is recorded
  as throttled and does not itself count toward the cap (so a stopped loop clears once the window passes).
- [ ] The decider is the egress doors' one throttle: W2's relay, answer, kickoff and brief doors join it (the note says so;
  nothing of theirs is wired here). Values per question 5.
- **Mutation rows (RA-THR-1..4):** `>` for `>=` at the cap; count throttled rows; a fixed window for the rolling one; ignore
  the window → red each.

### Task 5. The facts reader

- [ ] Red: `research-facts.test.ts` over `researchFactsOf(sources)` (L3, C5), fed fixture sources:
  - `fleetNames`: every session id, project, workspace and branch of the fleet listing; every programme slug; every roster
    account and wrapper name; the server's own host name, user and home; each session's home and working directory, and the
    user named in them; the console's origin host and relying-party name. A source whose read fails makes the whole list
    `'unmeasured'` (fix round 1, C1, of PR 2), never a partial list that looks complete.
  - `consoleHosts`: the origin's host and the relying-party name; `'unmeasured'` when either is unparsable.
  - `privateNames`: `readPrivateNameList`'s state, passed as it is.
  - `maskChanges`: true when `SecretMasker.maskText` changes the text or `redactShapedCount('egress', …)` finds a shape.
  - `blocklist`, `publicRepositories`, `overlordOnly`: question 3.
- [ ] The kinds it cannot measure on this tree, the git remotes' owner and repository and the fleet box's own host name, are
  question 7; the test pins what the reader answers for them under the ruling.
- **Mutation rows (by the runner):** a failed source read answering a partial list; dropping branches; dropping the console's
  relying-party name → red each.

### Task 6. The shadow ask's verdict

- [ ] Red: `research-shadow-ask.test.ts` over `researchShadowAskVerdict(body, facts, throttle)` (L1, C5, in
  `researchAsk.ts`), which answers what to record and what to answer, and does nothing:
  - a body that fails the shape answers `bad-request` and records nothing (a malformed body is the door's body shape, C91);
  - throttled: record state `refused` with the check word `throttled`, answer `research-shadow`;
  - a check refuses: record `refused` with the check's own word (`mask`, `overlord-only`, `private-names`, `fleet-names`,
    `seed` with its reason) and an egress refusal to count, answer `research-shadow`;
  - all pass: record `recorded`, answer `research-shadow`;
  - in every case the answer carries only `research-shadow` and the id, never a check's word (question 4), and no field of
    the verdict is a URL resolution: `fetchTargetVerdict` is not called (question 1).
- **Mutation rows (RA-ASK-1..6):** answer the check's word; record `recorded` for a refused check; skip the throttle; count a
  shape failure as an egress refusal; record a malformed body; call the address half → red each (the last by the census).

### Task 7. The Shadow lanes row

- [ ] Red: `overlord-research-lane-arm.test.ts` (and one case in `lane-arm-route.test.ts`, by packet):
  - `LANE_ARM_LANES` holds the row; `laneArmGate('overlord-research')` is not null; `laneArmLive('live', gate)` is false;
  - `POST /api/coord/lane-arm {lane:'overlord-research', choice:'live'}` answers 409 `lane-gated` with the gate text in
    `detail`, and the row stays `{shadow, 0}`;
  - with the gate lifted through `decideLaneArmPost`'s `gate` seam: auth off answers 403 `sign-in-unarmed`, and armed with no
    session answers 403 `sign-in-unarmed`; the row stays shadow;
  - `shadow` is accepted on a dark sign-in (shadow is the one-tap off);
  - the ask door reads the row through `laneArmRowViewOf` and, while it reads shadow, takes the shadow arm.
- [ ] `shared/lane-arm.ts`: `OVERLORD_RESEARCH_LANE`, defined as `RESEARCH_PROJECT` imported from `./research.js` (the census
  keeps the literal in one source); its `LANE_ARM_TEXT` row and `LANE_ARM_SHADOW_LOGS` entry. Gate text, static: "Live waits
  for the research lane's last pull request, which first proves its bodies' transcripts closed: the history store skips the
  research project, and the history door refuses it. Until then each question is recorded in shadow and nothing leaves."
  (wording open to the coordinator).
- [ ] coord.db migration 158 (provisional), one statement: `INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt)
  VALUES ('overlord-research', 'shadow', 0)`, with #4222's comment form (positional slot, re-measure line). The census of
  `'overlord-research'` (`research-callers.test.ts`) gains `server/src/coord/schema.ts` as the seed's named second home: a
  frozen migration cannot import a constant. `coord-db.test.ts`'s counts and seed list, `continuity-generations-store.test.ts`'s
  lane list, and one `DELETE FROM lane_arm_settings WHERE lane = 'overlord-research'` in each rewind fixture.
- **Mutation rows (by the runner):** the gate text set to null → the `lane-gated` case reds; the seed dropped → the coord-db
  seed list reds; the door reading the row live with the gate standing → the shadow-arm case reds.

### Task 8. The ask door

- [ ] Red: `overlord-research-route.test.ts`, on the fenced-door harness the name-pool door's suite uses:
  - no box token: 401 `unauthenticated`, nothing recorded;
  - a caller that is not the designated session: `not-the-overlord`, nothing recorded, nothing counted;
  - the designated session without a live act key (a forged attribution): refused by the fence before any check, nothing
    recorded, nothing counted, no ledger line;
  - rung `off`: 409 `overlord-off`; rung `chat`, `advise` and `full`: allowed;
  - a malformed body: `bad-request`, nothing recorded;
  - a refused question: 200 `{ok:true, answer:'research-shadow', id}`, the row `refused` with its check word, one egress
    refusal counted, one ledger line (door `research`, outcome `research-shadow`);
  - a passing question: the same answer, the row `recorded`;
  - a retry with the same operation key: the first id, no second row, no second count (question 6);
  - the ledger line cannot be written: `write-failed`, and no question row stands without its ledger line (the test pins
    that outcome; the build picks the order the read runner allows, the insert after the line or the row removed);
  - while the row reads `live` with the gate lifted (a test seam), the door still takes the shadow arm and logs once that
    this build has no lane: there is no live arm in this pull request;
  - nothing leaves: the routes file imports no fetcher, no DNS module, no `SessionHost`, no mail sender (a census over its
    imports and calls, in `research-callers.test.ts`).
- [ ] The routes file, in the name-pool door's form: box token in `onRequest`; `callerOf`; the gate with the row key
  `research`; the facts read (Task 5); the throttle count; `researchShadowAskVerdict`; the runner's ledger line with outcome
  `research-shadow`; the store's insert and count.
- [ ] The door's row in `overlordDoors.ts`: `{ group:'overlord', method:'POST', path:'/api/overlord/research', verbClass:
  'operate', write:true, word:'overlord-v1', others:'refuse', ladderClass:'other', act:null, unmeasuredDesignation:'refuse' }`.
  `READ_DOOR_MAP` gains `research`; `READ_CEILINGS.research` is 20 an hour (the day's budget; an `answer` outcome is not
  counted, so it binds nothing in shadow).
- [ ] The censuses: the `EXEMPT` row in `auth/gate.ts` (a box-token machine lane, as the name pool's) and its counted prose;
  `box-token-census.test.ts` (a lane source of its own, both directions); `auth-gate.test.ts`'s scan and route count;
  `overlord-doors-census.test.ts`, `overlord-gate-census.test.ts`, `overlord-gate-doors.test.ts`; `fastify-l4.data.ts`;
  `RESEARCH_CALLERS` gains the routes file and the facts reader, and `RESEARCH_MODULES` the three new deciders.
- [ ] No row in the door process's table and no `ccrc-api` row: `research_ask` joins the door process in PR 6 (§14 item 6),
  so in this pull request only the tests reach the door (question 8).
- **Mutation rows (by the runner):** move the gate after the body read → the census reds; drop the box token check → the 401
  case reds; record before the gate → the forged case reds; answer the check's word → the refused case reds.

### Task 9. The spec rows and the note

- [ ] Spec: Table 11.6's `lane-gated` row names `overlord-research` (W2r PR 3, until PR 6 removes its gate text) beside
  `continuity`; the rows of Tables 11.1a to 11.1e for the four tables and `RESEARCH_MOVES`, the throttle, the facts reader and
  the ask door in shadow (never a door before its code); Table 11.5b's `research` ceiling and the throttle's starting values;
  Table 3.9c's retention note says where the pass runs (question 2).
- [ ] Note `docs/superpowers/programs/overlord/w325-rows-switch.md`: what was built, the migrations and their provisional
  slot, the mutation rows, the rulings, the residuals, and what PRs 4 to 6 inherit (the facts reader's gaps, the live arm, the
  door process's row, the budget, the log, the removal of the gate text).
- [ ] No refusal word joins `shared/refusal.ts` or Table 11.6: this pull request's door answers `unauthenticated`,
  `not-the-overlord`, `overlord-off`, `bad-request`, `write-failed` and the fence's words, all on `main`, and `research-shadow`
  is an answer. `research-budget`, `research-busy` and `research-unknown` join with PR 6, whose code answers them.

## Refusal words and answers, with their codes (Table 11.6)

| Word | Code | Door | Status |
|---|---|---|---|
| `lane-gated` | 409 | the Shadow lanes door, Live on `overlord-research` | on `main`; the row gains this lane |
| `sign-in-unarmed` | 403 | the Shadow lanes door, Live on a dark sign-in | on `main` |
| `unauthenticated` | 401 | the ask door, no or wrong box token | on `main` |
| `not-the-overlord`, the fence's words | as on `main` | the ask door, a forged or keyless caller | on `main` |
| `overlord-off` | 409 | the ask door at rung `off` | on `main` |
| `bad-request` | 400 | the ask door, a body outside the question's shape | on `main` |
| `write-failed` | as on `main` | the ask door, the ledger line not written | on `main` |
| `research-shadow` | 200 | the ask door: an answer, never a refusal | new answer word in `shared/research.ts` |
| `egress-refused` | 403 | not answered in shadow (question 4); recorded on the row | on `main` |

## Open questions, each with my recommendation

1. **The address half in shadow.** The brief names `fetchTargetVerdict` among the checks that run. It needs the URL's
   resolved addresses, and a DNS query leaves the box (to a resolver, carrying the host the Overlord chose). (a),
   recommended: in shadow every seed passes `fetchUrlVerdict` (inside `researchQuestionVerdict`, all of C93's URL checks), and
   the address half is not run; the row records the seed's address verdict as `unresolved`, and PR 4's fetcher is
   `fetchTargetVerdict`'s first caller. (b): resolve each seed in shadow and run the address half. (a) keeps "nothing leaves"
   literal.
2. **Where retention runs.** §9.4 rule 10 says research rows are kept "under the same setting and sweep" as the response rows;
   C93's lane bullet says "the private store's own pass". (a), recommended: the response lane's existing pass, reading the one
   setting, calls the research deletion through its port, in its own `try`; one setting, one sweep, no new schedule row. (b):
   a new `research-retention` row of `LANE_SCHEDULE` over the private store alone. Either way pages go at 7 days whatever the
   setting.
3. **The facts with no source yet.** `blocklist` and `publicRepositories` are Settings rows the spec names (C91, C93) and no
   pull request of §14 builds; `overlordOnly` is W4's. Passing `'unmeasured'` for the blocklist would refuse every seed. (a),
   recommended: each is a measured empty list now, named as such in the reader (nothing can set it, so empty is the truth),
   and the two Settings rows join PR 6 beside the budget's; the note carries them, and PR 4 cannot fetch before them only if
   you rule so. (b): build the two Settings rows here.
4. **What the door answers in shadow when a check refuses.** C95: "In shadow the ask door runs every check, records the
   question with each verdict, and answers `research-shadow` with the question id". (a), recommended: always
   `research-shadow` and the id; the refusal is recorded and counted, never answered, so shadow is no oracle and the operator
   reads what would have been refused. (b): answer `egress-refused` for a refused question in shadow too.
5. **The throttle's values** (the spec gives none). Recommended: at most 10 egress refusals in a rolling hour across every
   egress door; past it the door answers as refused (in shadow, `research-shadow` with the row `refused`, check `throttled`)
   without running its checks, and a throttled ask does not count toward the cap. A Settings row for it is PR 6's, with the
   budget. Values are starred for the operator to confirm, as Table 3.9c's are.
6. **The retry dedupe.** C91 puts the ask door in the operation-key dedupe, a PR 6 piece, and the gate's dedupe never looks up
   a row with no act. Recommended: the store's own unique key, `(generation, opKey)`, from this pull request, so a retry
   returns the first id and counts nothing twice (the `operator_messages` send-key form); PR 6 then has nothing to add for it.
7. **The fleet names the server does not hold.** The server holds sessions, projects, workspaces, branches, programmes,
   accounts, the console's names and its own host, user and home. It holds no project's git remote (owner and repository)
   and not the fleet box's own host name. (a), recommended: the reader measures what the server holds now; the two gaps are
   named in the note and carried to PR 4, which must close them (an agent read, behind the existing whitelist) before the
   fetcher sends anything, since in shadow nothing leaves and the gate holds Live. (b): build the agent read here.
8. **The door process's row.** §14 puts `research_ask` in the door process's table in PR 6, beside the skill's research case.
   (a), recommended: no door process row now, so only tests reach the door and the shadow log fills from PR 6 on. (b): add the
   row now, so the Overlord could ask in shadow before its skill tells it how; the measurement would start earlier, with no
   clause 9 research case to shape the questions.
9. **A deviation block.** Rulings (a) on questions 1, 3 and 7 each depart from a sentence of the spec or the brief; I ask
   for a block of three numbers to record them in the note's deviation lines, and use only those I need.

## Scope limits

- Nothing leaves: no DNS lookup, no fetch, no body start, no mail, no budget spent. The routes file's imports are pinned.
- No live arm: the row is gated, and the door has only its shadow arm.
- Never the quiz, a history writing form or the live home; fixtures only. No history gate-code file is touched.
- No file under `docs/superpowers/programs/` or `docs/superpowers/plans/` is edited except this plan (new) and the note (new).
- Nothing names the approval files in prose.

## Rulings (the coordinator's go, 2026-12-04)

Questions 1 to 8 were ruled as recommended: (a) on 1, 2, 3, 4, 7 and 8; yes on 5 (10 egress refusals in a rolling hour across
the egress doors, throttled asks not counted, the values starred for the operator in the note) and on 6 (the store's own
unique key). Question 9: three numbers issued, defined below.

## Deviations found

- **D-9351** (ruling 1). The brief names `fetchTargetVerdict` among the checks the shadow ask door runs. It needs a seed's
  resolved addresses, and a DNS lookup leaves the box, so in shadow every seed runs `fetchUrlVerdict` only (inside
  `researchQuestionVerdict`) and the address half is not run; the row records each seed's address verdict as `unresolved`.
  PR 4's fetcher is `fetchTargetVerdict`'s first caller.
- **D-9352** (ruling 3). C91 and C93 name the blocklist and the public repositories as Settings rows the checks read, and no
  pull request of §14 builds them. Until PR 6 builds both beside the budget, the facts reader answers each as a measured empty
  list (nothing can set it, so empty is the truth), and `overlordOnly` stays empty until W4.
- **D-9353** (ruling 7). C93's fleet-name check lists the git remotes' owners and repositories and the fleet box's host name,
  which the server does not hold. The facts reader measures what the server holds now; PR 4 closes both gaps (an agent read,
  behind the existing whitelist) before the fetcher sends anything.

A deviation found in the build beyond these is reported to the coordinator as `D-TBD-<slug>`; I invent no number.
